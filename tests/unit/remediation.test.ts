// Regression tests for defects found by the real-Engine functional audit (docs/verification/REMEDIATION_REPORT.md).
// A tiny fake Engine on a temp Unix socket stands in for Docker; the real-Engine evidence is tests/e2e/functional-audit.ts.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import http from 'node:http';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const tmp = mkdtempSync(join(tmpdir(), 'dac-unit-'));
const sock = join(tmp, 'engine.sock');
let server: http.Server;
let last: { url?: string; body: any } = { body: null };
let m: typeof import('../../apps/server/actions.ts');
let jobs: typeof import('../../apps/server/lib/jobs.ts');
const ctx = () => ({ id: 't', log: () => {}, step: () => {}, fail: () => {}, signal: new AbortController().signal });
const decode = (h: string) => JSON.parse(Buffer.from(h.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString());

beforeAll(async () => {
  Object.assign(process.env, { DAC_DB: ':memory:', DAC_DATA_DIR: join(tmp, 'data'), DAC_WORKSPACE: join(tmp, 'ws'), DAC_DOCKER_SOCK: sock, DOCKER_CONFIG: join(tmp, 'dockercfg') });
  server = http.createServer((req, res) => {
    let b = '';
    req.on('data', (d) => (b += d));
    req.on('end', () => {
      if (req.url === '/version') return res.end(JSON.stringify({ ApiVersion: '1.47', MinAPIVersion: '1.24', Version: 'fake' }));
      // what the Engine really sends when a registry refuses a push: progress lines, then an error object, HTTP 200
      if (req.url?.includes('/push')) return res.end('{"status":"The push refers to repository [x]"}\n{"status":"Unavailable","id":"abc"}\n{"error":"push access denied","errorDetail":{"message":"push access denied"}}\n');
      last = { url: req.url, body: b ? JSON.parse(b) : null };
      res.end('{}');
    });
  });
  await new Promise<void>((r) => server.listen(sock, r));
  m = await import('../../apps/server/actions.ts');
  jobs = await import('../../apps/server/lib/jobs.ts');
});
afterAll(() => { server.close(); rmSync(tmp, { recursive: true, force: true }); });

describe('remediation regressions', () => {
  it('container.update sends restart policy "no" (was dropped → reported success, policy unchanged)', async () => {
    await m.handlers['container.update']({ id: 'c1', restart: 'no' }, ctx());
    expect(last.url).toContain('/containers/c1/update');
    expect(last.body.RestartPolicy).toEqual({ Name: 'no', MaximumRetryCount: 0 });
    await m.handlers['container.update']({ id: 'c1', restart: 'on-failure:3' }, ctx());
    expect(last.body.RestartPolicy).toEqual({ Name: 'on-failure', MaximumRetryCount: 3 });
    await m.handlers['container.update']({ id: 'c1', memory: '64m' }, ctx());
    expect(last.body.RestartPolicy).toBeUndefined();
  });

  it('an {"error"} event inside a push stream fails the action (was swallowed → job success)', async () => {
    await expect(m.handlers['image.push']({ image: '127.0.0.1:5000/x:1' }, ctx())).rejects.toThrow('push access denied');
  });

  it('registryAuth sends what docker login stored, as padded base64url', async () => {
    mkdirSync(process.env.DOCKER_CONFIG!, { recursive: true });
    writeFileSync(join(process.env.DOCKER_CONFIG!, 'config.json'), JSON.stringify({ auths: {
      '127.0.0.1:5000': { auth: Buffer.from('u:p:w').toString('base64') }, 'https://index.docker.io/v1/': { auth: Buffer.from('hub:pw').toString('base64') } } }));
    const h = await m.registryAuth('127.0.0.1:5000/team/app:1');
    expect(h.length % 4).toBe(0); // the Engine ignores an unpadded header and goes anonymous
    expect(h).not.toMatch(/[+/]/);
    expect(decode(h)).toEqual({ username: 'u', password: 'p:w', serveraddress: '127.0.0.1:5000' });
    expect(decode(await m.registryAuth('nginx:alpine')).serveraddress).toBe('https://index.docker.io/v1/');
    expect(decode(await m.registryAuth('docker.io/library/nginx')).username).toBe('hub');
    expect(decode(await m.registryAuth('ghcr.io/x/y'))).toEqual({});
    // a credential helper that is not installed fails like the CLI ("error getting credentials"), not as an anonymous push
    writeFileSync(join(process.env.DOCKER_CONFIG!, 'config.json'), JSON.stringify({ credsStore: 'dac-test-missing' }));
    await expect(m.registryAuth('nginx:alpine')).rejects.toThrow('error getting credentials');
  });

  it('volume names that are host paths are refused before reaching the Engine', async () => {
    for (const bad of ['/etc', '../x', '/', 'a', 'x:/data']) await expect(m.existingVolume(bad)).rejects.toThrow('invalid volume name');
    await expect(m.existingVolume('ok-vol')).resolves.toBe('ok-vol');
    expect(last.url).toContain('/volumes/ok-vol');
  });

  it('ctx.fail records a returned-but-non-zero command as failed with its exit code', async () => {
    const j = jobs.startJob({ action: 'build.check', title: 't' }, async (c) => { c.fail(1, 'warnings'); return { code: 1 }; });
    expect(await j.done).toEqual({ code: 1 });
    expect(jobs.getJob(j.id)).toMatchObject({ status: 'failed', exit_code: 1, error: 'warnings' });
  });

  it('capabilities are stored the way the CLI stores them', () => {
    expect(m.createBody({ image: 'x', capDrop: ['net_raw', 'ALL', 'CAP_CHOWN'] }).HostConfig.CapDrop).toEqual(['CAP_NET_RAW', 'ALL', 'CAP_CHOWN']);
  });
});

describe('registry ↔ handlers ↔ helper consistency', () => {
  it('every registry action has a handler, and the CLI preview carries the lab labels', async () => {
    const { ACTIONS, INSTALL_STEPS, runCli } = await import('../../packages/actions/registry.ts');
    expect(Object.keys(ACTIONS).filter((id) => !m.handlers[id])).toEqual([]);
    const helper = readFileSync(join(import.meta.dirname, '../../privileged/dac-helper.sh'), 'utf8');
    const cases = new Set([...helper.matchAll(/^\s+([\w.|-]+)\)\s*$/gm)].flatMap((x) => x[1].split('|')));
    const rootIds = Object.values(ACTIONS).filter((a) => a.privilege === 'root' && a.id !== 'install.apt').map((a) => a.id);
    expect([...rootIds, ...INSTALL_STEPS.flatMap((s) => (s.helper ? [s.helper] : []))].filter((id) => !cases.has(id))).toEqual([]);
    const cli = runCli({ image: 'nginx', lab: 'easy', step: '04' });
    expect(cli).toContain('--label com.hacknyang.dac.managed=true');
    expect(cli).toContain('--label com.hacknyang.dac.lab=easy');
  });

  it('troubleshooting: auth denial and containerd "not found" map to the right entry (first match wins)', async () => {
    const { troubleshooting } = await import('../../apps/server/lib/content.ts');
    const first = (msg: string) => (troubleshooting() as any[]).find((t) => t.match?.some((x: string) => new RegExp(x, 'i').test(msg)))?.id;
    // what docker 29 prints (measured: course unit 14)
    expect(first('failed to connect to the docker API at unix:///var/run/docker.sock; check if the path is correct and if the daemon is running: dial unix /var/run/docker.sock: connect: no such file or directory')).toBe('daemon-down');
    expect(first('permission denied while trying to connect to the docker API at unix:///var/run/docker.sock')).toBe('socket-permission');
    expect(first('push access denied, repository does not exist or may require authorization: authorization failed: no basic auth credentials')).toBe('registry-unauthorized');
    expect(first('failed to resolve reference "docker.io/library/busybox:nope": docker.io/library/busybox:nope: not found')).toBe('pull-not-found');
    // classic (graphdriver) image store wording of a typo'd image: must stay "not found", not "log in"
    expect(first('pull access denied for nosuchimage, repository does not exist or may require \'docker login\': denied: requested access to the resource is denied')).toBe('pull-not-found');
    expect(first('denied: requested access to the resource is denied')).toBe('registry-unauthorized');
  });
});
