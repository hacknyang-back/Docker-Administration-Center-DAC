// Easy Center: "the work is done" and "what was to be learned has been seen" are two things. The second only reads, and never takes a finished step back.
// Fake Engine socket; nothing here touches a real Docker.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import http from 'node:http';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import Fastify, { type FastifyInstance } from 'fastify';

const tmp = mkdtempSync(join(tmpdir(), 'dac-goals-')), sock = join(tmp, 'engine.sock');
let engine: http.Server, app: FastifyInstance, v: typeof import('../../apps/server/lib/verify.ts'), content: typeof import('../../apps/server/lib/content.ts'), db: typeof import('../../apps/server/lib/store.ts')['db'];
let ctrs: Record<string, any> = {}, volumes: string[] = [], asked: string[] = [], execs: Record<string, { code: number; out: string }> = {};
const frame = (s: string) => { const b = Buffer.from(s), h = Buffer.alloc(8); h[0] = 1; h.writeUInt32BE(b.length, 4); return Buffer.concat([h, b]); };

beforeAll(async () => {
  Object.assign(process.env, { DAC_DB: ':memory:', DAC_DATA_DIR: join(tmp, 'data'), DAC_WORKSPACE: join(tmp, 'ws'), DAC_DOCKER_SOCK: sock, DOCKER_CONFIG: join(tmp, 'cfg') });
  const ids: Record<string, string> = {};
  engine = http.createServer((req, res) => {
    const path = decodeURIComponent(req.url!.replace(/^\/v[\d.]+/, '').split('?')[0]), q = new URL(req.url!, 'http://x').searchParams; let body = '';
    const json = (o: unknown, code = 200) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
    req.on('data', (d) => (body += d)); req.on('end', () => {
      if (path !== '/version' && path !== '/_ping') asked.push(`${req.method} ${path}`);
      if (path === '/version') return json({ ApiVersion: '1.47', MinAPIVersion: '1.24', Version: 'fake' });
      if (path === '/_ping') { res.writeHead(200); return res.end('OK'); }
      let m = /^\/containers\/([\w-]+)\/exec$/.exec(path); if (m) { const cmd = JSON.parse(body).Cmd.at(-1), id = 'e' + Object.keys(ids).length; ids[id] = `${m[1]}: ${cmd}`; return json({ Id: id }, 201); }
      m = /^\/exec\/(\w+)\/(start|json)$/.exec(path); if (m) { const r = execs[ids[m[1]]] ?? { code: 1, out: '' }; return m[2] === 'json' ? json({ Running: false, ExitCode: r.code }) : (res.writeHead(200), res.end(frame(r.out))); }
      if (path === '/containers/json') { const p = JSON.parse(q.get('filters') ?? '{}').label ?? []; return json(Object.values(ctrs).filter((c) => p.every((l: string) => { const [k, x] = l.split('='); return c.Config.Labels?.[k] === x; })).map((c) => ({ Id: c.Name, State: 'running', Labels: c.Config.Labels }))); }
      m = /^\/containers\/([\w-]+)\/json$/.exec(path); if (m) return ctrs[m[1]] ? json(ctrs[m[1]]) : json({ message: 'no such container' }, 404);
      m = /^\/volumes\/([\w-]+)$/.exec(path); if (m) return volumes.includes(m[1]) ? json({}) : json({ message: 'none' }, 404);
      json({});
    });
  });
  await new Promise<void>((r) => engine.listen(sock, r));
  v = await import('../../apps/server/lib/verify.ts'); content = await import('../../apps/server/lib/content.ts'); db = (await import('../../apps/server/lib/store.ts')).db;
  app = Fastify(); await app.register((await import('../../apps/server/routes/api.ts')).apiRoutes, { prefix: '/api' });
});
afterAll(async () => { engine.closeAllConnections(); engine.close(); await app.close(); rmSync(tmp, { recursive: true, force: true }); });
beforeEach(() => { ctrs = {}; volumes = []; asked = []; execs = {}; });
const ctr = (Name: string, o: any = {}) => { ctrs[Name] = { Id: Name, Name, Created: '2026-01-01T00:00:00Z', Config: { Labels: {} }, HostConfig: {}, Mounts: [], ...o, State: { Running: true, Status: 'running', StartedAt: '2026-01-01T00:00:01Z', ...o.State } }; };
const verify = (id: string) => app.inject({ method: 'POST', url: `/api/easy/${id}/verify` }).then((r) => r.json());

describe('the new conditions', () => {
  it('container.mount takes the first or the second container', async () => {
    const c = { 'container.mount': { name: ['dac-writer', 'dac-reader'], volume: 'dac-data' } };
    expect((await v.evalCond(c)).ok).toBe(false);
    ctr('dac-reader', { Mounts: [{ Name: 'dac-data' }] }); expect((await v.evalCond(c)).ok).toBe(true);
    ctrs = {}; ctr('dac-writer', { Mounts: [{ Name: 'other' }] }); expect((await v.evalCond(c)).ok).toBe(false);
  });
  it('container.oom tells the limit, the exit code and OOMKilled, whatever they are', async () => {
    const c = { 'container.oom': { name: 'dac-oom', memory: 16777216 } };
    ctr('dac-oom', { HostConfig: { Memory: 16777216 }, State: { Running: false, Status: 'exited', ExitCode: 137, OOMKilled: true } });
    expect(await v.evalCond(c)).toMatchObject({ ok: true, detail: '메모리 제한 16 MB, 종료 코드 137, OOMKilled true' });
    ctrs['dac-oom'].State.OOMKilled = false; expect(await v.evalCond(c)).toMatchObject({ ok: false, detail: '메모리 제한 16 MB, 종료 코드 137, OOMKilled false' });
    ctrs['dac-oom'].State = { Running: true, Status: 'running', ExitCode: 0, OOMKilled: false }; expect((await v.evalCond(c)).detail).toMatch(/아직 실행 중/);
    ctrs = {}; expect((await v.evalCond(c)).ok).toBe(false);
  });
  it('build.cached reads the last finished build of that tag in the job history', async () => {
    const job = (id: string, tag: string, log: string, at: number, status = 'success') => db.prepare('insert into jobs(id,action,title,status,args,log,started_at) values(?,?,?,?,?,?,?)').run(id, 'build.run', 't', status, JSON.stringify({ tag }), log, at);
    const c = { 'build.cached': 'dac-app:1.0' };
    expect(await v.evalCond(c)).toMatchObject({ ok: false, detail: '빌드 기록이 없습니다' });
    job('a', 'dac-app:1.0', '#5 [2/3] WORKDIR /app\n#5 DONE 0.1s\n', 1); expect((await v.evalCond(c)).ok).toBe(false);
    job('b', 'dac-app:1.0', '#5 [2/3] WORKDIR /app\n#5 CACHED\n#6 [3/3] COPY\n#6 CACHED\n', 2); expect(await v.evalCond(c)).toMatchObject({ ok: true, detail: 'CACHED 2단계' });
    job('c', 'other:1', '#5 DONE\n', 3); job('d', 'dac-app:1.0', '', 4, 'failed'); expect((await v.evalCond(c)).ok).toBe(true);
    job('e', 'dac-app:1.0', 'the word CACHED in a message\n', 5); expect((await v.evalCond(c)).ok).toBe(false);
    // a masked value can cut a record's JSON: that one record must not stop the check
    db.prepare("insert into jobs(id,action,title,status,args,log,started_at) values('f','build.run','t','success','{\"tag\":\"x\",\"buildArgs\":{\"O\":\"--password ••','',6)").run(); expect((await v.evalCond(c)).detail).toBe('CACHED가 없습니다');
    const { clip, LOG_MAX } = await import('../../packages/actions/clip.ts'); job('g', 'dac-app:1.0', clip('#5 DONE\n'.repeat(LOG_MAX)), 7); expect(await v.evalCond(c)).toMatchObject({ ok: false, detail: '빌드 기록이 길어 가운데가 빠졌습니다. 알 수 없습니다' });
  });
  it('compose.redeployed: the changed service is a newer container than the ones that kept running', async () => {
    const svc = (s: string, Created: string, StartedAt: string) => ctr(`dac-3tier-${s}-1`, { Created, State: { StartedAt }, Config: { Labels: { 'com.docker.compose.project': 'dac-3tier', 'com.docker.compose.service': s, 'com.docker.compose.oneoff': 'False' } } });
    const c = { 'compose.redeployed': { project: 'dac-3tier', changed: 'app', kept: ['web', 'db'] } };
    expect((await v.evalCond(c)).ok).toBe(false);
    svc('db', '2026-01-01T00:00:00Z', '2026-01-01T00:00:01Z'); svc('app', '2026-01-01T00:00:00.1Z', '2026-01-01T00:00:07Z'); svc('web', '2026-01-01T00:00:00.2Z', '2026-01-01T00:00:13Z');
    expect((await v.evalCond(c)).ok, 'the first deployment').toBe(false);
    svc('app', '2026-01-01T01:00:00Z', '2026-01-01T01:00:01Z'); const r = await v.evalCond(c); expect(r.ok).toBe(true); expect(r.detail).toMatch(/app .*새로 만듦.*web .*그대로.*db .*그대로/);
    svc('web', '2026-01-01T00:00:00Z', '2026-01-01T02:00:00Z'); const later = await v.evalCond(c); // restarted since: nobody can tell any more
    expect(later.ok).toBe(false); expect(later.detail).toMatch(/web .*나중에 다시 켜짐/); expect(later.detail).not.toMatch(/처음 그대로|새로 만듦/);
    delete ctrs['dac-3tier-app-1']; ctr('dac-3tier-app-run-1', { Created: '2026-01-01T03:00:00Z', Config: { Labels: { 'com.docker.compose.project': 'dac-3tier', 'com.docker.compose.service': 'app', 'com.docker.compose.oneoff': 'True' } } });
    expect(await v.evalCond(c), 'docker compose run is not the service').toMatchObject({ ok: false, detail: 'missing' });
  });
});

describe('the state of a step', () => {
  const ok = { ok: true, results: [] }, no = { ok: false, results: [] };
  it('is one of five, and a goal that is not seen does not undo the work', () => {
    expect(v.stateOf(no, no, [])).toBe('wait'); expect(v.stateOf(ok, no, [])).toBe('ready'); expect(v.stateOf(ok, ok, [])).toBe('done');
    expect(v.stateOf(ok, ok, [{ want: 'x', ok: true }])).toBe('learned'); expect(v.stateOf(ok, ok, [{ want: 'x', ok: true }, { want: 'y', ok: false }])).toBe('look');
    expect(v.stateOf(no, ok, []), 'finished, though something it once needed is gone').toBe('done');
  });
  it('a step that was finished stays finished when its goal is not seen', async () => {
    volumes = ['dac-data']; ctr('dac-writer', { Mounts: [{ Name: 'dac-data' }] }); // how a student of v0.4.1 left it
    db.prepare("insert into progress(step,status,updated_at) values('easy-08-volumes','done',1)").run();
    const r = await verify('easy-08-volumes'); expect(r.verify.ok).toBe(true); expect(r.state).toBe('look'); expect(r.goals.some((g: any) => !g.ok)).toBe(true);
    expect((db.prepare("select status from progress where step='easy-08-volumes'").get() as any).status).toBe('done');
  });
  it('08: read by a new container after the first is gone', async () => {
    volumes = ['dac-data']; ctr('dac-reader', { Mounts: [{ Name: 'dac-data' }] }); execs['dac-reader: cat /data/created.txt'] = { code: 0, out: 'Thu Jan  1 00:00:00 UTC 2026\n' };
    const r = await verify('easy-08-volumes'); expect(r.state).toBe('learned'); expect(JSON.stringify(r.goals)).toContain('Thu Jan');
  });
  it('checking only reads: no request makes, changes or removes anything', async () => {
    volumes = ['dac-data']; ctr('dac-reader', { Mounts: [{ Name: 'dac-data' }] }); ctr('dac-oom', { State: { Running: false, Status: 'exited' } });
    for (const s of content.easySteps()) await verify(s.id);
    expect(asked.filter((a) => !/^GET /.test(a) && !/^POST \/(containers\/[\w-]+\/exec|exec\/\w+\/start)$/.test(a))).toEqual([]);
  });
});

it('the goals in the content: fixed kinds, a sentence for each, and only commands that read', () => {
  const kinds = ['container.absent', 'container.exec', 'container.health', 'container.oom', 'build.cached', 'compose.redeployed'];
  const steps = content.easySteps().filter((s: any) => s.goals) as any[];
  expect(steps.map((s) => s.id.slice(5, 7))).toEqual(['08', '09', '12', '16', '17', '18']);
  for (const s of steps) for (const g of s.goals) {
    expect(g.want, s.id).toMatch(/다\.$/); const [k, val] = Object.entries<any>(g.check)[0]; expect(kinds, s.id).toContain(k);
    if (k === 'container.exec') expect(['cat /data/created.txt', 'nslookup -type=a dac-web', 'wget -S -O /dev/null -T 3 http://dac-web 2>&1 | grep HTTP/', 'redis-cli GET visits'], s.id).toContain(val.cmd);
  }
});
