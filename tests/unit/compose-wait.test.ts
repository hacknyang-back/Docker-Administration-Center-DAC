// `up --wait` (v0.4.1): a container that did its work and ended with 0 is no failure; a real failure stays one. Compose itself ends with an error as soon as
// one container has ended, also with 0, and calls a container that keeps restarting ready. Fake Engine, fake `docker`, the messages of Compose 5.8.1.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const tmp = mkdtempSync(join(tmpdir(), 'dac-wait-')), sock = join(tmp, 'engine.sock');
let engine: http.Server, m: typeof import('../../apps/server/actions.ts');
/** What the Engine says about each container, one entry per question; the last one stays. */
let says: Record<string, object[]> = {};
const c = (Status: string, more: { code?: number; policy?: string; restarts?: number; health?: string; started?: string; oneoff?: string } = {}) => ({ Name: '/p-x-1', RestartCount: more.restarts ?? 0, HostConfig: { RestartPolicy: { Name: more.policy ?? 'no' } },
  Config: { Labels: { 'com.docker.compose.service': 'x', 'com.docker.compose.oneoff': more.oneoff ?? 'False' } }, State: { Status, ExitCode: more.code ?? 0, StartedAt: more.started ?? 'a', ...(more.health ? { Health: { Status: more.health } } : {}) } });
const up = async (a: object = { wait: true }) => {
  const ac = new AbortController(); let log = '';
  await m.handlers['compose.up']({ dir: 'p', ...a }, { id: 't', log: (s: string) => { log += s; }, step: () => {}, fail: () => {}, signal: ac.signal } as any);
  return log;
};
const compose = (code: number, text = '') => writeFileSync(join(tmp, 'bin/docker'), `#!/bin/sh\ncase "$*" in *' ps '*) printf '%s\\n' ${Object.keys(says).join(' ')}; exit;; *' config '*) echo '{}'; exit;; esac\necho '${text}' >&2; exit ${code}\n`, { mode: 0o755 });

beforeAll(async () => {
  mkdirSync(join(tmp, 'bin')); mkdirSync(join(tmp, 'ws/p'), { recursive: true }); writeFileSync(join(tmp, 'ws/p/compose.yaml'), 'services: {}\n');
  Object.assign(process.env, { PATH: `${join(tmp, 'bin')}:${process.env.PATH}`, DAC_DB: ':memory:', DAC_DATA_DIR: join(tmp, 'data'), DAC_WORKSPACE: join(tmp, 'ws'), DAC_DOCKER_SOCK: sock, DOCKER_CONFIG: join(tmp, 'cfg') });
  engine = http.createServer((req, res) => {
    const id = /\/containers\/(\w+)\/json/.exec(req.url!)?.[1], list = id ? says[id] : undefined;
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(list ? (list.length > 1 ? list.shift() : list[0]) : { ApiVersion: '1.47', MinAPIVersion: '1.24' }));
  });
  await new Promise<void>((r) => engine.listen(sock, r));
  m = await import('../../apps/server/actions.ts');
});
beforeEach(() => { says = {}; });
afterAll(() => { engine.closeAllConnections(); engine.close(); rmSync(tmp, { recursive: true, force: true }); });

describe('compose up --wait', () => {
  it('a container that ended with 0 has done its work: success, and the log says so', async () => {
    says = { aa: [c('exited')] }; compose(1, 'container p-x-1 exited (0)');
    expect(await up()).toMatch(/정상 종료/);
  });
  it('and the others are still waited for', async () => {
    says = { aa: [c('exited')], bb: [c('running', { health: 'starting' }), c('running', { health: 'starting' }), c('running', { health: 'healthy' })] }; compose(1, 'container p-x-1 exited (0)');
    await up(); expect(says.bb).toHaveLength(1);
  });
  it.each<[string, object[], RegExp]>([
    ['ended with another code', [c('running', { started: 'a' }), c('exited', { code: 3 })], /3/],
    ['unhealthy', [c('running', { health: 'starting' }), c('running', { health: 'unhealthy' })], /unhealthy/],
    ['never started', [c('created')], /created/],
    ['ends with 0 but is started again and again', [c('restarting', { policy: 'always' }), c('running', { policy: 'always', restarts: 2, started: 'b' }), c('restarting', { policy: 'always', restarts: 4 })], /다시 시작/],
  ])('another one %s: failed', async (_n, list, why) => {
    says = { aa: [c('exited')], bb: list }; compose(1, 'container p-x-1 exited (0)'); await expect(up()).rejects.toThrow(why);
  });
  it('Compose says ready, but the container keeps restarting: failed', async () => {
    says = { aa: [c('running', { policy: 'always' }), c('restarting', { policy: 'always', restarts: 1, code: 1 }), c('running', { policy: 'always', restarts: 2, started: 'b' }), c('restarting', { policy: 'always', restarts: 3, code: 1 })] }; compose(0);
    await expect(up()).rejects.toThrow(/다시 시작/);
  });
  it('one that restarted once and then stays up is no failure', async () => {
    says = { aa: [c('restarting', { policy: 'always', restarts: 0, code: 1 }), c('running', { policy: 'always', restarts: 1, started: 'b' })] }; compose(0); await up();
  });
  it('any other error of Compose stays as it is', async () => {
    says = { aa: [c('exited')] };
    for (const e of ['container p-x-1 exited (3)', 'container p-x-1 is unhealthy', 'port is already allocated']) { compose(1, e); await expect(up()).rejects.toThrow(e); }
  });
  it('what an earlier `docker compose run` left behind is no part of this up', async () => {
    says = { aa: [c('running')], bb: [c('exited', { code: 1, oneoff: 'True' })] }; compose(0); expect(await up()).not.toMatch(/코드 1/);
  });
  it('without --wait nothing is waited for', async () => { says = { aa: [c('restarting', { policy: 'always' })] }; compose(0); await up({ wait: false }); expect(says.aa).toHaveLength(1); });
});
