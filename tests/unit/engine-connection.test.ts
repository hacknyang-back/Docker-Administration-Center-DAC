// Slow, silent and broken Engine connections (v0.3.1). A fake Engine on a temp Unix socket; nothing here touches a real Docker.
// The waits are longer than 5 s on purpose: Node's http.globalAgent has a 5 s idle timeout that used to end these calls.
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import Fastify, { type FastifyInstance } from 'fastify';
import fastifyWs from '@fastify/websocket';

const SILENT = 6000;
const tmp = mkdtempSync(join(tmpdir(), 'dac-conn-'));
const sock = join(tmp, 'engine.sock');
const seen: string[] = [];
let engine: http.Server, app: FastifyInstance, base = '';
let docker: typeof import('../../apps/server/adapters/docker.ts');
let actions: typeof import('../../apps/server/actions.ts');
let jobs: typeof import('../../apps/server/lib/jobs.ts');

const frame = (s: string) => { const b = Buffer.from(s), h = Buffer.alloc(8); h[0] = 1; h.writeUInt32BE(b.length, 4); return Buffer.concat([h, b]); };
const ctx = () => ({ id: 't', log: () => {}, step: () => {}, fail: () => {}, signal: new AbortController().signal });
const later = (ms: number, f: () => void) => { setTimeout(f, ms); };
const job = (id: string) => jobs.getJob(id) as { status: string; error: string | null };

/** The name in the path picks the behaviour, so every test can run at the same time. */
function answer(req: http.IncomingMessage, res: http.ServerResponse, body: string) {
  const path = req.url!.replace(/^\/v[\d.]+/, '').split('?')[0];
  seen.push(`${req.method} ${path}`);
  const json = (o: unknown, code = 200) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
  const cut = (first: string | Buffer) => { res.writeHead(200, { 'Content-Length': 5000 }); res.write(first); later(50, () => res.destroy()); };
  if (path === '/version') return json({ ApiVersion: '1.47', MinAPIVersion: '1.24', Version: 'fake' });
  if (/\/stall/.test(path)) { res.writeHead(200); res.write('{"partial":'); return; } // headers and a first piece, then silence
  if (/\/never/.test(path)) return; // the Engine accepted the request and stays silent
  if (/\/containers\/slow\/(stop|restart)$/.test(path)) return later(SILENT, () => { res.writeHead(204); res.end(); });
  if (path === '/networks') return cut('[{"Name":"br');
  if (path === '/images/create') { res.writeHead(200); res.write('{"status":"Pulling"}\n'); return later(SILENT, () => res.end('{"status":"Download complete"}\n')); }
  if (path === '/events') { res.writeHead(200); res.write('{"Type":"container","Action":"start","time":1}\n'); return later(SILENT, () => res.write('{"Type":"container","Action":"die","time":2}\n')); }
  // exec: create returns the container name as the exec id
  let m = /^\/containers\/([\w-]+)\/exec$/.exec(path); if (m) return json({ Id: m[1] }, 201);
  m = /^\/exec\/([\w-]+)\/(start|json)$/.exec(path);
  if (m) {
    if (m[2] === 'json') return json(m[1] === 'ex-slow' ? { Running: false, ExitCode: 3 } : m[1] === 'ex-ok' ? { Running: false, ExitCode: 0 } : { Running: true, ExitCode: null });
    if (m[1] === 'ex-paused') return json({ message: 'container is paused' }, 409);
    if (m[1] === 'ex-cut') return cut(frame('partial\n'));
    res.writeHead(200); res.flushHeaders();
    return later(m[1] === 'ex-slow' ? SILENT : 10, () => res.end(frame('done\n')));
  }
  m = /^\/containers\/([\w-]+)\/logs$/.exec(path);
  if (m) {
    if (m[1] === 'log-none') return json({ message: 'configured logging driver does not support reading' }, 501);
    if (m[1] === 'log-cut' || m[1] === 'cut-helper') return cut(frame('one\n'));
    res.writeHead(200); res.write(frame('one\n'));
    if (m[1] === 'log-quiet') return later(SILENT, () => res.write(frame('two\n')));
    return later(50, () => res.end());
  }
  m = /^\/containers\/([\w-]+)\/json$/.exec(path); if (m) return json({ Config: { Tty: false }, State: { Running: m[1] === 'log-quiet', Status: m[1] === 'log-quiet' ? 'running' : 'exited' } });
  if (/\/cut-helper\/wait$/.test(path)) return json({ StatusCode: 0 });
  if (/\/wait$/.test(path)) return; // a helper container that is still working
  if (path === '/containers/create') return json({ Id: /"cut-me"/.test(body) ? 'cut-helper' : 'helper' }, 201);
  json({});
}

beforeAll(async () => {
  const bin = join(tmp, 'bin'); mkdirSync(bin);
  const stub = (name: string, sh: string) => { writeFileSync(join(bin, name), `#!/bin/sh\n${sh}\n`); chmodSync(join(bin, name), 0o755); };
  stub('docker', 'exec sleep 20');                                      // a CLI that hangs on a hung daemon
  stub('ss', 'echo "ss: cannot open netlink socket" >&2; exit 1');
  stub('systemctl', '[ "$1" = is-active ] && { echo inactive; exit 3; }; exit 1'); // what systemctl prints for a stopped unit
  Object.assign(process.env, { PATH: `${bin}:${process.env.PATH}`, DAC_DB: ':memory:', DAC_DATA_DIR: join(tmp, 'data'), DAC_WORKSPACE: join(tmp, 'ws'), DAC_DOCKER_SOCK: sock, DOCKER_CONFIG: join(tmp, 'dockercfg') });
  engine = http.createServer((req, res) => { let b = ''; req.on('data', (d) => (b += d)); req.on('end', () => answer(req, res, b)); });
  await new Promise<void>((r) => engine.listen(sock, r));
  docker = await import('../../apps/server/adapters/docker.ts');
  actions = await import('../../apps/server/actions.ts');
  jobs = await import('../../apps/server/lib/jobs.ts');
  app = Fastify(); await app.register(fastifyWs);
  await app.register((await import('../../apps/server/routes/api.ts')).apiRoutes, { prefix: '/api' });
  await app.register((await import('../../apps/server/routes/ws.ts')).wsRoutes, { prefix: '/ws' });
  await app.listen({ port: 0, host: '127.0.0.1' });
  base = `127.0.0.1:${(app.server.address() as AddressInfo).port}`;
});
afterAll(async () => { engine.closeAllConnections(); engine.close(); app.server.closeAllConnections(); await app.close(); rmSync(tmp, { recursive: true, force: true }); });

/** Messages of a DAC WebSocket until `until` matches or `ms` passed. */
const wsMessages = (path: string, until: (m: any) => boolean, ms = 9000) => new Promise<any[]>((resolve) => {
  const got: any[] = []; const ws = new WebSocket(`ws://${base}/ws${path}`);
  const done = () => { clearTimeout(t); ws.close(); resolve(got); };
  const t = setTimeout(done, ms);
  ws.onmessage = (e) => { const m = JSON.parse(String(e.data)); got.push(m); if (until(m)) done(); };
});

describe.concurrent('an Engine that is silent for longer than 5 s is still working', () => {
  it('container.stop waits for the grace period instead of failing', { timeout: 15000 }, async ({ expect }) => {
    await expect(actions.handlers['container.stop']({ name: 'slow' }, ctx())).resolves.not.toThrow();
  });
  it('container.restart waits too', { timeout: 15000 }, async ({ expect }) => {
    await expect(actions.handlers['container.restart']({ name: 'slow' }, ctx())).resolves.not.toThrow();
  });
  it('a pull with a silent stretch succeeds', { timeout: 15000 }, async ({ expect }) => {
    const log: string[] = [];
    await actions.pull('nginx:alpine', { ...ctx(), log: (s) => log.push(s) });
    expect(log.join('')).toContain('Download complete');
  });
  it('exec reports the real exit code and output of a slow command', { timeout: 15000 }, async ({ expect }) => {
    expect(await docker.execCollect('ex-slow', ['sh', '-c', 'x'])).toEqual({ code: 3, out: 'done\n' });
  });
  it('a quiet log stream delivers the next line', { timeout: 15000 }, async ({ expect }) => {
    const got = await wsMessages('/logs/log-quiet', (m) => /two/.test(m.d ?? ''));
    expect(got.map((m) => m.d).filter(Boolean)).toEqual(['one\n', 'two\n']);
  });
  it('an idle event stream stays connected', { timeout: 15000 }, async ({ expect }) => {
    const got = await wsMessages('/events', (m) => m.Action === 'die' || m.error);
    expect(got.filter((m) => m.error)).toEqual([]);
    expect(got.at(-1)).toMatchObject({ Action: 'die' });
  });
});

describe.concurrent('a command is a success only with a known exit code', () => {
  it('normal exec still works', async ({ expect }) => {
    expect(await docker.execCollect('ex-ok', ['true'])).toEqual({ code: 0, out: 'done\n' });
  });
  it('exec without an exit code fails (was: code 0)', { timeout: 10000 }, async ({ expect }) => {
    await expect(docker.execCollect('ex-unknown', ['x'])).rejects.toThrow(/exit code/);
  });
  it('exec whose output stream was cut fails (was: code 0)', async ({ expect }) => {
    await expect(docker.execCollect('ex-cut', ['x'])).rejects.toThrow(/connection lost/);
  });
  it('exec the Engine refuses to start fails with its message (was: code 0 with the error as output)', async ({ expect }) => {
    await expect(docker.execCollect('ex-paused', ['x'])).rejects.toThrow('container is paused');
  });
});

describe.concurrent('a broken or hung Engine ends in an error, not in an endless wait', () => {
  it('a reply cut half-way is an error (was: never settled)', async ({ expect }) => {
    await expect(docker.api('GET', '/networks')).rejects.toThrow(/connection lost/);
  });
  it('a read has a limit and says so', async ({ expect }) => {
    await expect(docker.api('GET', '/never', { timeoutMs: 300 })).rejects.toMatchObject({ code: 'engine_timeout', status: 504 });
  });
  it('the limit also names itself when the reply had already started', async ({ expect }) => {
    await expect(docker.api('GET', '/stall', { timeoutMs: 300 })).rejects.toMatchObject({ code: 'engine_timeout' });
  });
  it('a cancel also names itself when the reply had already started', async ({ expect }) => {
    const ac = new AbortController(); later(200, () => ac.abort());
    await expect(docker.api('GET', '/stall', { signal: ac.signal, timeoutMs: 0 })).rejects.toMatchObject({ code: 'cancelled' });
  });
  it('a helper container whose output was cut is an error, not a short result', async ({ expect }) => {
    await expect(actions.oneShot('busybox', ['cut-me'])).rejects.toThrow(/connection lost/);
  });
  it('every plain read has a finite limit, a disk-usage scan a longer one; changes have none', async ({ expect }) => {
    expect(docker.idleLimit('GET', '/containers/json')).toBeGreaterThan(5000);
    expect(docker.idleLimit('GET', '/containers/json')).toBeLessThanOrEqual(30000);
    expect(docker.idleLimit('GET', '/system/df')).toBeGreaterThan(docker.idleLimit('GET', '/containers/json'));
    expect(docker.idleLimit('POST', '/containers/x/stop')).toBe(0);
  });
  it('cancelling a job stops waiting for the Engine', async ({ expect }) => {
    const j = jobs.startJob({ action: 'container.stop', title: 't' }, (c) => actions.handlers['container.stop']({ name: 'never' }, c));
    await new Promise((r) => setTimeout(r, 100));
    jobs.cancelJob(j.id);
    await expect(Promise.race([j.done, new Promise((_, no) => setTimeout(() => no(new Error('still waiting')), 1500))])).rejects.toThrow(/stopped waiting/);
    expect(job(j.id).status).toBe('cancelled');
  });
  it('a docker CLI read that hangs is ended and reported', { timeout: 10000 }, async ({ expect }) => {
    const r = await actions.dockerCli(['compose', 'ls'], undefined, { allowFail: true, timeoutMs: 300 });
    expect(r.code).not.toBe(0);
    expect(r.stderr).toMatch(/did not finish/);
  });
});

describe.concurrent('"could not read" is never shown as "none", "free" or "stopped"', () => {
  it('log stream end says whether the container is still running', async ({ expect }) => {
    const got = await wsMessages('/logs/log-end', (m) => m.end || m.error);
    expect(got.at(-1)).toMatchObject({ end: true, running: false, state: 'exited' });
  });
  it('an open log stream carries the host clock, so a reconnect can ask for what came after', async ({ expect }) => {
    const got = await wsMessages('/logs/log-end', (m) => m.open);
    expect(Math.abs(got[0].now - Date.now())).toBeLessThan(5000);
  });
  it('a cut log stream is reported as lost (was: silence)', async ({ expect }) => {
    const got = await wsMessages('/logs/log-cut', (m) => m.end || m.error, 3000);
    expect(got.at(-1)).toMatchObject({ error: expect.stringMatching(/connection lost/), lost: true });
  });
  it('a log driver that cannot be read is an error, not a log line', async ({ expect }) => {
    const got = await wsMessages('/logs/log-none', (m) => m.end || m.error, 3000);
    expect(got.at(-1)).toMatchObject({ error: 'configured logging driver does not support reading' });
    expect(got.at(-1).lost).toBeFalsy();
  });
  it('/ports/free fails when the listening ports cannot be read (was: every port free)', async ({ expect }) => {
    const r = await app.inject('/api/ports/free?from=8080');
    expect(r.statusCode).toBe(503);
    expect(r.json().port).toBeUndefined();
  });
  it('a stopped systemd unit is "inactive" (was: "")', async ({ expect }) => {
    expect((await app.inject('/api/install/state')).json().service).toMatchObject({ docker: 'inactive', containerd: 'inactive', socket: 'inactive' });
  });
});

// not concurrent: these look at global state (http.request, the socket path)
describe('one at a time', () => {
  it('a volume restore is never cut off by a limit (was: helper killed after 120 s, half-written volume); cancelling it removes the helper', async () => {
    const req = vi.spyOn(http, 'request');
    const j = jobs.startJob({ action: 'volume.restore', title: 't' }, (c) => actions.handlers['volume.restore']({ name: 'vol', file: 'a.tar.gz' }, c));
    await vi.waitFor(() => expect(seen).toContain('POST /containers/helper/wait'));
    const wait = req.mock.calls.map((c) => c[0] as unknown as http.RequestOptions).find((o) => o.path?.endsWith('/containers/helper/wait'));
    req.mockRestore();
    expect(wait?.timeout).toBe(0);
    expect(seen).not.toContain('DELETE /containers/helper');
    jobs.cancelJob(j.id);
    await expect(j.done).rejects.toThrow(/stopped waiting/);
    expect(seen).toContain('DELETE /containers/helper');
  });
  it('slow /version = unresponsive; nothing listening = stopped', { timeout: 15000 }, async () => {
    const slow = http.createServer(() => {}); const s2 = join(tmp, 'slow.sock');
    await new Promise<void>((r) => slow.listen(s2, r));
    const state = async (path: string) => {
      const { execFile } = await import('node:child_process');
      return new Promise<string>((r) => execFile(process.execPath, ['--input-type=module', '-e', `const m = await import(${JSON.stringify(join(import.meta.dirname, '../../apps/server/adapters/docker.ts'))}); const s = await m.engineState(); console.log(s.state); process.exit()`],
        { env: { ...process.env, DAC_DOCKER_SOCK: path } }, (_e, out) => r(out.trim())));
    };
    expect(await Promise.all([state(s2), state(join(tmp, 'missing.sock'))])).toEqual(['unresponsive', 'stopped']);
    slow.closeAllConnections(); slow.close();
  });
});
