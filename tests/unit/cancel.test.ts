// What "cancel" may claim (v0.3.1, stage 2): a job is only called ended when its process really ended, and the text says what stays behind.
// Fake Engine socket, fake `docker` and fake `sudo`; nothing here touches a real Docker or root.
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { ChildProcess } from 'node:child_process';
import { copyFileSync, chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import Fastify, { type FastifyInstance } from 'fastify';
import { ACTIONS, cancelInfo } from '../../packages/actions/registry.ts';

const tmp = mkdtempSync(join(tmpdir(), 'dac-cancel-'));
const sock = join(tmp, 'engine.sock');
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const until = async (f: () => unknown, ms = 5000) => { for (const t = Date.now(); Date.now() - t < ms; await sleep(20)) if (f()) return; throw new Error('timed out'); };
let engine: http.Server, app: FastifyInstance;
let actions: typeof import('../../apps/server/actions.ts'), jobs: typeof import('../../apps/server/lib/jobs.ts'), exec: typeof import('../../apps/server/lib/exec.ts');
const row = (id: string) => jobs.getJob(id) as { status: string; error: string | null; log: string };
const ended = (id: string) => until(() => row(id).status !== 'running');
const last = (action: string) => (jobs.listJobs(1, action)[0] as { id: string }).id;
const cancel = (id: string) => app.inject({ method: 'POST', url: `/api/jobs/${id}/cancel` });
const stub = (name: string, sh: string) => { writeFileSync(join(tmp, 'bin', name), `#!/bin/bash\n${sh}\n`); chmodSync(join(tmp, 'bin', name), 0o755); };
const meta = { action: 'container.stop', title: 't', risk: 'change' };

beforeAll(async () => {
  mkdirSync(join(tmp, 'bin')); mkdirSync(join(tmp, 'ws/p'), { recursive: true }); writeFileSync(join(tmp, 'ws/p/compose.yaml'), 'services: {}\n');
  stub('docker', `trap 'sleep 0.6; echo cleaned-up; exit 130' TERM; echo started; while :; do sleep 0.05; done`); // like compose: ends after some work of its own
  stub('sudo', `for a; do last="$a"; [ "$a" = -S ] && read -r _; done; case "$*" in *check*) exit 0;; esac; echo "begin $last" >> ${tmp}/root.log; sleep 0.8; echo "end $last" >> ${tmp}/root.log`);
  Object.assign(process.env, { PATH: `${join(tmp, 'bin')}:${process.env.PATH}`, DAC_DB: ':memory:', DAC_DATA_DIR: join(tmp, 'data'), DAC_WORKSPACE: join(tmp, 'ws'), DAC_DOCKER_SOCK: sock, DOCKER_CONFIG: join(tmp, 'dockercfg') });
  const { HELPER } = await import('../../apps/server/lib/privileged.ts'); copyFileSync(HELPER.local, join(tmp, 'helper.sh')); HELPER.local = join(tmp, 'helper.sh'); // the folder this checkout is in may belong to anyone: DAC refuses that
  engine = http.createServer((req, res) => {
    const path = req.url!.replace(/^\/v[\d.]+/, '').split('?')[0];
    const json = (o: unknown, code = 200) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (path === '/version') return json({ ApiVersion: '1.47', MinAPIVersion: '1.24', Version: 'fake' });
    if (/\/gone\/(stop|start)$/.test(path)) return req.socket.destroy(); // the daemon goes away after it got the request
    if (/\/hang\/stop$/.test(path)) return;
    if (path === '/images/create' || /\/push$/.test(path)) { res.writeHead(200); res.write('{"status":"Pulling"}\n'); return; }
    if (path === '/containers/json') return json([]);
    if (path === '/networks') return json([{ Id: 'hangnet', Name: 'n1' }, { Id: 'hangnet', Name: 'n2' }]);
    if (path === '/networks/hangnet') return;
    json({});
  });
  await new Promise<void>((r) => engine.listen(sock, r));
  actions = await import('../../apps/server/actions.ts'); jobs = await import('../../apps/server/lib/jobs.ts'); exec = await import('../../apps/server/lib/exec.ts');
  app = Fastify(); await app.register((await import('../../apps/server/routes/api.ts')).apiRoutes, { prefix: '/api' });
});
afterAll(async () => { engine.closeAllConnections(); engine.close(); await app.close(); rmSync(tmp, { recursive: true, force: true }); });

describe('a cancelled command is over only when its process is', () => {
  it('run() waits for the process and keeps what it printed while ending', async () => {
    const ac = new AbortController(); const t = Date.now(); setTimeout(() => ac.abort(), 200);
    const r = await exec.run('docker', [], { signal: ac.signal });
    expect(r.stdout).toContain('cleaned-up'); expect(Date.now() - t).toBeGreaterThan(700);
  });
  it('a process that ignores SIGTERM is killed, not waited for forever', async () => {
    const ac = new AbortController(); setTimeout(() => ac.abort(), 100);
    const r = await exec.run('bash', ['-c', 'trap "" TERM; while :; do sleep 0.05; done'], { signal: ac.signal, killAfterMs: 400 });
    expect(r.code).not.toBe(0);
  });
  it('a program that is not installed, cancelled in the same moment: no signal goes out (Node would send it to a pid it never got, here 0: DAC itself)', async () => {
    const kill = vi.spyOn(ChildProcess.prototype, 'kill').mockReturnValue(false);
    try {
      const ac = new AbortController(); const r = exec.run('dac-no-such-program', [], { signal: ac.signal }); ac.abort();
      expect((await r).code).toBe(127); expect(kill).not.toHaveBeenCalled();
    } finally { kill.mockRestore(); }
  });
  it('a command cancelled before it started never runs', async () => {
    const r = await exec.run('touch', [join(tmp, 'ran')], { signal: AbortSignal.abort() });
    expect(r.code).not.toBe(0); expect(existsSync(join(tmp, 'ran'))).toBe(false);
  });
  it('compose job: still "running" while docker ends, then "cancelled" with what stays behind', async () => {
    const { jobId } = await actions.execute('compose.up', { dir: 'p' }) as { jobId: string };
    await sleep(200); await cancel(jobId); await sleep(150);
    expect(row(jobId).status).toBe('running');
    await ended(jobId);
    expect(row(jobId)).toMatchObject({ status: 'cancelled', error: cancelInfo('compose.up').note.ko });
    expect(row(jobId).log).toContain('cleaned-up');
  });
});

describe('the recorded result is what happened', () => {
  it('work that finished although cancel was pressed is a success', async () => {
    const j = jobs.startJob(meta, async () => { await sleep(100); return 1; }); jobs.cancelJob(j.id); await j.done;
    expect(row(j.id).status).toBe('success');
  });
  it('an error of its own after cancel is a failure, not a cancel', async () => {
    const j = jobs.startJob(meta, async () => { await sleep(100); throw new Error('disk full'); }); jobs.cancelJob(j.id); await j.done.catch(() => {});
    expect(row(j.id)).toMatchObject({ status: 'failed', error: 'disk full' });
  });
  it('a change whose connection broke is "interrupted" (result unknown), not failed', async () => {
    await expect(actions.execute('container.stop', { name: 'gone' })).rejects.toMatchObject({ code: 'connection_lost' });
    expect(row(last('container.stop'))).toMatchObject({ status: 'interrupted', error: expect.stringMatching(/may have finished/) });
  });
  it('stop waiting for an unanswered stop: cancelled, and the note says the Engine goes on', async () => {
    const p = actions.execute('container.stop', { name: 'hang' }).catch((e) => e); await sleep(150);
    const id = last('container.stop'); await cancel(id); expect(await p).toMatchObject({ code: 'cancelled' });
    expect(row(id)).toMatchObject({ status: 'cancelled', error: cancelInfo('container.stop').note.ko });
  });
  it.each([['image.pull', { image: 'a:1' }], ['image.push', { image: 'a:1' }]])('%s cut off by cancel is cancelled, not a success', async (id, a) => {
    const p = actions.execute(id, a).catch((e) => e); await sleep(200); const j = last(id); await cancel(j); await p; await ended(j);
    expect(row(j).status).toBe('cancelled');
  });
  it('a cancelled clean-up does not claim that resources are still in use', async () => {
    const p = actions.execute('lab.cleanup', {}).catch((e) => e); await sleep(150);
    const id = last('lab.cleanup'); await cancel(id); await p; await ended(id);
    expect(row(id).status).toBe('cancelled'); expect(row(id).log).not.toContain('not removed');
  });
});

describe('root actions', () => {
  it('cannot be cancelled: DAC may not signal a root process, so it refuses and the job runs to its real end', async () => {
    const p = actions.execute('uninstall.repo', {}, 'pw'); await until(() => existsSync(join(tmp, 'root.log')));
    const id = last('uninstall.repo'); const r = await cancel(id);
    expect(r.statusCode).toBe(409); expect(r.json().message).toBe(cancelInfo('uninstall.repo').note.ko);
    await p.catch(() => {}); await ended(id);
    expect(row(id).status).toBe('success'); expect(readFileSync(join(tmp, 'root.log'), 'utf8')).toContain('end uninstall.repo');
  });
  it('install: cancel lets the current step end and starts no further one', async () => {
    rmSync(join(tmp, 'root.log'), { force: true });
    const { jobId } = await actions.execute('install.apt', {}, 'pw') as { jobId: string };
    await until(() => existsSync(join(tmp, 'root.log'))); expect((await cancel(jobId)).statusCode).toBe(200); await ended(jobId);
    const steps = readFileSync(join(tmp, 'root.log'), 'utf8').trim().split('\n');
    expect(steps).toEqual(['begin install.remove-conflicts', 'end install.remove-conflicts']); expect(row(jobId).status).toBe('cancelled');
  });
});

describe('cancelInfo', () => {
  const kind = (id: string, a = {}) => cancelInfo(id, a).kind;
  it('every action has a text in both languages', () => { for (const id of Object.keys(ACTIONS)) { const n = cancelInfo(id).note; expect(n.ko && n.en, id).toBeTruthy(); } });
  it('matches what DAC can really end', () => {
    expect(kind('container.stop')).toBe('waits'); expect(kind('container.exec')).toBe('waits');
    expect(kind('container.run', { detach: false, rm: true })).toBe('stops'); expect(kind('container.run', { detach: false })).toBe('waits');
    expect(kind('volume.backup')).toBe('stops'); expect(kind('volume.restore')).toBe('partial'); expect(kind('compose.down')).toBe('partial');
    for (const a of Object.values(ACTIONS).filter((x) => x.privilege === 'root')) expect(kind(a.id), a.id).toBe(a.id === 'install.apt' ? 'partial' : 'never');
  });
});
