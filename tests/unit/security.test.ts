// Security assurance regressions (docs/SECURITY_ASSURANCE_REPORT.md): input validation, ReDoS budgets, and the
// failure paths that were only code-reviewed before (DEF-13/26/27/29/32/33/35), run against a fake Engine and a fake sudo.
// Real-Engine / real-root evidence: tests/e2e/security-check.ts, tests/e2e/helper-root-check.sh.
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { copyFileSync, mkdtempSync, mkdirSync, writeFileSync, rmSync, symlinkSync, chmodSync, renameSync, existsSync, lstatSync, readFileSync } from 'node:fs';
import http from 'node:http';
import { dirname, join } from 'node:path';
import { homedir, tmpdir } from 'node:os';

const tmp = mkdtempSync(join(tmpdir(), 'dac-sec-'));
const sock = join(tmp, 'engine.sock');
const ws = join(tmp, 'ws');
let server: http.Server;
const calls: { method: string; url: string; body: any }[] = [];
let fault: ((req: http.IncomingMessage, res: http.ServerResponse) => boolean) | null = null;
let m: typeof import('../../apps/server/actions.ts');
const ctx = () => ({ id: 't', log: () => {}, step: () => {}, fail: () => {}, signal: new AbortController().signal });
const LISTS: Record<string, string> = { '/containers/json': '[]', '/networks': '[]', '/images/json': '[]', '/volumes': '{"Volumes":[]}' };

/** A fake `sudo` that prints `say` on stderr and exits `code` (the helper itself never runs). */
const fakeSudo = (say: string, code: number) => writeFileSync(join(tmp, 'bin/sudo'), `#!/bin/sh\necho '${say}' >&2\nexit ${code}\n`, { mode: 0o755 });

beforeAll(async () => {
  mkdirSync(join(tmp, 'bin'), { recursive: true });
  mkdirSync(join(ws, 'proj'), { recursive: true });
  Object.assign(process.env, { DAC_DB: ':memory:', DAC_DATA_DIR: join(tmp, 'data'), DAC_WORKSPACE: ws, DAC_DOCKER_SOCK: sock, DOCKER_CONFIG: join(tmp, 'dockercfg'), PATH: `${join(tmp, 'bin')}:${process.env.PATH}` });
  const { HELPER } = await import('../../apps/server/lib/privileged.ts'); copyFileSync(HELPER.local, join(tmp, 'helper.sh')); HELPER.local = join(tmp, 'helper.sh'); // the folder this checkout is in may belong to anyone: DAC refuses that
  server = http.createServer((req, res) => {
    let b = '';
    req.on('data', (d) => (b += d));
    req.on('end', () => {
      const url = (req.url ?? '').replace(/^\/v[\d.]+/, '').split('?')[0];
      calls.push({ method: req.method!, url, body: b ? JSON.parse(b) : null });
      if (fault?.(req, res)) return;
      if (url === '/version') return res.end(JSON.stringify({ ApiVersion: '1.47', MinAPIVersion: '1.24', Version: 'fake' }));
      if (LISTS[url]) return res.end(LISTS[url]);
      if (url === '/containers/create') return res.end(JSON.stringify({ Id: 'c' + calls.length }));
      if (url.endsWith('/wait')) return res.end('{"StatusCode":0}');
      if (url.endsWith('/logs')) return res.end();
      res.end('{}');
    });
  });
  await new Promise<void>((r) => server.listen(sock, r));
  m = await import('../../apps/server/actions.ts');
});
afterAll(() => { server.close(); rmSync(tmp, { recursive: true, force: true }); });

describe('input validation', () => {
  it('action ids are own registry entries only: prototype names are 404, not a 500 from a half-found "action"', async () => {
    for (const id of ['constructor', '__proto__', 'toString', 'hasOwnProperty', 'nope']) {
      await expect(m.execute(id, {})).rejects.toMatchObject({ statusCode: 404, message: `unknown action: ${id}` });
    }
  });

  it('build context and Dockerfile stay inside the project folder (a secret elsewhere must not end up in an image)', async () => {
    const log = join(tmp, 'docker.log'); writeFileSync(join(tmp, 'bin/docker'), `#!/bin/sh\necho "$*" >> ${log}\n`, { mode: 0o755 });
    mkdirSync(join(ws, 'ctx/app'), { recursive: true }); mkdirSync(join(tmp, 'secret'), { recursive: true }); symlinkSync(join(tmp, 'secret'), join(ws, 'ctx/link'));
    for (const a of [{ context: '/etc' }, { context: '..' }, { context: 'link' }, { context: 'https://example.com/x.git' }, { context: '-' }, { file: '../../x' }, { file: '/etc/passwd' }])
      await expect(m.handlers['build.run']({ dir: 'ctx', ...a }, ctx()), JSON.stringify(a)).rejects.toMatchObject({ statusCode: 400 });
    await expect(m.handlers['build.check']({ dir: 'ctx', file: '/etc/passwd' }, ctx())).rejects.toMatchObject({ statusCode: 400 });
    expect(existsSync(log)).toBe(false);
    for (const a of [{}, { context: '.' }, { context: './app', file: 'app/Dockerfile' }]) await m.handlers['build.run']({ dir: 'ctx', ...a }, ctx()); // what the page and the course use
  });

  it('Compose files are existing files of the project: no address, nothing from elsewhere (the name may come from an image label)', async () => {
    const log = join(tmp, 'compose.log'); rmSync(log, { force: true }); writeFileSync(join(tmp, 'bin/docker'), `#!/bin/sh\necho "$*" >> ${log}\necho '{}'\n`, { mode: 0o755 });
    mkdirSync(join(ws, 'shop'), { recursive: true }); writeFileSync(join(ws, 'shop/compose.yaml'), 'services: {}\n'); writeFileSync(join(tmp, 'outside.yaml'), 'services: {}\n');
    for (const file of ['oci://registry.example/evil:1', 'https://example.com/x.git', 'git@example.com:a/b.git', '-', '', join(tmp, 'outside.yaml'), '../../outside.yaml', 'missing.yaml'])
      for (const id of ['compose.config', 'compose.up', 'compose.down']) await expect(m.handlers[id]({ dir: 'shop', file: ['compose.yaml', file] }, ctx()), `${id} ${file}`).rejects.toMatchObject({ statusCode: 400 });
    expect(existsSync(log)).toBe(false);
    await m.handlers['compose.up']({ dir: 'shop', file: 'compose.yaml', project: 'shop' }, ctx());
    expect(readFileSync(log, 'utf8')).toContain(`compose -p shop -f ${join(ws, 'shop/compose.yaml')} up -d`);
  });

  it('a project label of the root or of a folder above the home folder opens nothing', async () => {
    const was = LISTS['/containers/json']; const label = (d: string, files?: string) => { LISTS['/containers/json'] = JSON.stringify([{ Labels: { 'com.docker.compose.project.working_dir': d, 'com.docker.compose.project.config_files': files } }]); };
    try {
      for (const d of ['/', '//', '/.', homedir(), `${homedir()}/`, dirname(homedir())]) { label(d); await expect(m.projectPath('/etc/passwd'), d).rejects.toMatchObject({ statusCode: 400 }); await expect(m.projectPath(join(homedir(), 'x')), d).rejects.toMatchObject({ statusCode: 400 }); }
      // /proc/self/root is another spelling of '/'; /etc is a folder an image's label may name, but no Compose project
      for (const d of ['/proc/self/root', '/proc/self/root/etc', '/etc']) for (const f of [undefined, '/etc/passwd', `${d}/passwd`]) { label(d, f); await expect(m.projectPath('/etc/passwd'), `${d} ${f}`).rejects.toMatchObject({ statusCode: 400 }); }
      const file = join(tmp, 'secret/compose.yaml'); label(join(tmp, 'secret'), file); await expect(m.projectPath(file)).rejects.toMatchObject({ statusCode: 400 }); // the file is not there
      writeFileSync(file, 'hello: world\n'); await expect(m.projectPath(file)).rejects.toMatchObject({ statusCode: 400 });
      writeFileSync(file, 'services:\n  web: { image: nginx }\n'); expect(await m.projectPath(file)).toBe(file); // a real project elsewhere still opens
      label(join(tmp, 'secret'), join(ws, 'shop/compose.yaml')); expect(await m.projectPath(file)).toBe(file); // the file it was started with is gone or elsewhere, but this is a project
      rmSync(file); await expect(m.projectPath(file)).rejects.toMatchObject({ statusCode: 400 }); // a Compose file of somewhere else proves nothing
    } finally { LISTS['/containers/json'] = was; }
  });

  it('workspace paths: traversal, absolute paths, symlinks out of it (dangling too) and link loops are refused', async () => {
    const out = join(tmp, 'outside'); mkdirSync(out, { recursive: true });
    symlinkSync(out, join(ws, 'link-out'));
    symlinkSync(join(out, 'not-yet.txt'), join(ws, 'proj', 'Dockerfile.link'));
    symlinkSync(join(ws, 'loop-b'), join(ws, 'loop-a')); symlinkSync(join(ws, 'loop-a'), join(ws, 'loop-b'));
    for (const p of ['../outside/x', '/etc/passwd', 'link-out/authorized_keys', 'proj/Dockerfile.link', 'proj/../../outside']) expect(() => m.wsPath(p), p).toThrow('path outside workspace');
    expect(() => m.wsPath('loop-a/x')).toThrow();
    expect(m.wsPath('proj/Dockerfile')).toBe(join(ws, 'proj/Dockerfile'));
    await expect(m.projectPath('/etc/passwd')).rejects.toThrow('outside the workspace and every known Compose project');
  });

  it('ReDoS: 100 KB adversarial inputs finish fast (mask used to block the event loop for seconds)', async () => {
    const { mask } = await import('../../apps/server/lib/jobs.ts');
    const { lintCompose } = await import('../../packages/lint/compose.ts');
    const { lintDockerfile } = await import('../../packages/lint/dockerfile.ts');
    const N = 100_000;
    const cases: [string, () => unknown][] = [
      ['mask token-run', () => mask('token'.repeat(N / 5))], ['mask password-run', () => mask('password-'.repeat(N / 9))],
      ['mask key = unterminated quote', () => mask('secret="' + 'a'.repeat(N))],
      ['lintCompose tab + spaces', () => lintCompose('\t' + ' '.repeat(N) + 'x')], ['lintDockerfile backslash runs', () => lintDockerfile('RUN ' + '\\ '.repeat(N / 2) + 'x')],
      ['network.test target', () => m.handlers['network.test']({ network: 'n', target: 'a.'.repeat(N / 2) + '!' }, ctx() as any).catch(() => {})],
      ['cookie regex (main.ts)', () => /(?:^|;\s*)dac_token=([a-f0-9]+)/.exec('; '.repeat(N / 2))],
    ];
    for (const [name, f] of cases) { const t0 = performance.now(); await f(); expect(performance.now() - t0, name).toBeLessThan(250); }
  });
});

describe('failure paths that were code-reviewed only (functional audit PARTIAL), now executed', () => {
  it('DEF-33: Engine connection cut mid-stream fails the pull as "connection lost" (not success, not a bare abort)', async () => {
    fault = (req, res) => { if (!req.url?.includes('/images/create')) return false; res.writeHead(200); res.write('{"status":"Pulling fs layer","id":"a1"}\n'); setTimeout(() => res.socket?.destroy(), 20); return true; };
    try { await expect(m.pull('busybox:1')).rejects.toThrow(/connection lost/); } finally { fault = null; }
  });

  it('DEF-29: system.prune fails when the build-cache prune fails (was swallowed)', async () => {
    fault = (req, res) => { if (!req.url?.includes('/build/prune')) return false; res.statusCode = 500; res.end('{"message":"build cache is locked"}'); return true; };
    try { await expect(m.handlers['system.prune']({}, ctx() as any)).rejects.toThrow('build cache is locked'); } finally { fault = null; }
  });

  it('DEF-26: an inspect error other than 404 surfaces instead of silently dropping the container', async () => {
    const { topology } = await import('../../apps/server/lib/topology.ts');
    let status = 500;
    fault = (req, res) => {
      if (req.url?.endsWith('/containers/json?all=1')) { res.end('[{"Id":"c1","Names":["/a"],"Labels":{}}]'); return true; }
      if (req.url?.endsWith('/containers/c1/json')) { res.statusCode = status; res.end('{"message":"engine busy"}'); return true; }
      return false;
    };
    try {
      await expect(topology()).rejects.toThrow('engine busy');
      status = 404; // removed between list and inspect: that one is simply gone
      await expect(topology()).resolves.toBeTruthy();
    } finally { fault = null; }
  });

  it('DEF-27: a failed backup removes its partial archive and fails', async () => {
    let waits = 0;
    fault = (req, res) => { if (!req.url?.endsWith('/wait') || waits++) return false; res.end('{"StatusCode":2}'); return true; };
    calls.length = 0;
    try {
      await expect(m.handlers['volume.backup']({ name: 'vol1' }, ctx() as any)).rejects.toThrow('backup failed (tar exited 2)');
      const cmds = calls.filter((c) => c.url === '/containers/create').map((c) => c.body.Cmd);
      expect(cmds[0].slice(0, 2)).toEqual(['sh', '-c']); expect(cmds[0][2]).toMatch(/^umask 077; exec tar czf /); // readable by its owner from the first byte on
      expect(cmds[1].slice(0, 2)).toEqual(['rm', '-f']);
      expect(cmds[1][2]).toBe(cmds[0][3]); // the very file tar was writing
    } finally { fault = null; }
  });

  it('DEF-32: a helper failure other than a rejected password is reported as itself', async () => {
    const { checkPassword } = await import('../../apps/server/lib/privileged.ts');
    fakeSudo('Sorry, try again.', 1);
    await expect(checkPassword('wrong')).resolves.toBe(false);
    fakeSudo('dacuser is not in the sudoers file.', 1);
    await expect(checkPassword('pw')).rejects.toThrow(/dacuser is not in the sudoers file.*(exit 1)/);
  });

  it('DEF-13: after the packages step, a dead daemon fails the install; only a socket permission error asks for re-login', async () => {
    fakeSudo('[fake sudo] ok', 0);
    const moved = sock + '.away';
    renameSync(sock, moved); server.closeAllConnections(); // daemon down: no socket, and no kept-alive connection either
    try { await expect(m.handlers['install.apt']({}, ctx() as any, 'pw')).rejects.toThrow('Cannot connect to the Docker daemon'); }
    finally { renameSync(moved, sock); }
    chmodSync(sock, 0o000); server.closeAllConnections(); // group not active yet: EACCES on the socket
    try { await expect(m.handlers['install.apt']({}, ctx() as any, 'pw')).resolves.toEqual({ needsRelogin: true }); }
    finally { chmodSync(sock, 0o755); }
  });

  it('DEF-35: the daemon.json temp file is never written through something already at its path', async () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(4242);
    const planted = `/tmp/dac-daemon-${process.pid}-4242.json`;
    const target = join(tmp, 'written-as-root.json');
    symlinkSync(target, planted);
    fakeSudo('[fake sudo] ok', 0);
    try {
      await expect(m.handlers['daemon.apply']({ json: '{"log-level":"warn"}' }, ctx() as any, 'pw')).rejects.toThrow('EEXIST');
      expect(existsSync(target)).toBe(false);
      expect(lstatSync(planted).isSymbolicLink()).toBe(true);
    } finally { rmSync(planted, { force: true }); now.mockRestore(); }
  });
});
