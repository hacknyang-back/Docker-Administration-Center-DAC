// A program may print far more than anyone reads. DAC keeps the start and the end, says what is missing, and stays small itself.
// Fake Engine socket and fake `docker`; nothing here touches a real Docker.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import type { AddressInfo, Socket } from 'node:net';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import Fastify, { type FastifyInstance } from 'fastify';
import fastifyWs from '@fastify/websocket';
import WS from 'ws';
import { clip, leftOut, LOG_MAX } from '../../packages/actions/clip.ts';

const MB = 1e6, ROOM = LOG_MAX + 200; // the kept text plus one notice
const tmp = mkdtempSync(join(tmpdir(), 'dac-out-')), sock = join(tmp, 'engine.sock');
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const until = async (f: () => unknown, ms = 8000) => { for (const t = Date.now(); Date.now() - t < ms; await sleep(20)) if (f()) return; throw new Error('timed out'); };
const lines = (from: number, n: number) => Array.from({ length: n }, (_, i) => `line ${from + i}\n`).join('');
const frame = (s: string, t = 1) => { const b = Buffer.from(s), h = Buffer.alloc(8); h[0] = t; h.writeUInt32BE(b.length, 4); return Buffer.concat([h, b]); };
let engine: http.Server, app: FastifyInstance, port = 0;
let docker: typeof import('../../apps/server/adapters/docker.ts'), actions: typeof import('../../apps/server/actions.ts');
let jobs: typeof import('../../apps/server/lib/jobs.ts'), exec: typeof import('../../apps/server/lib/exec.ts');
const row = (id: string) => jobs.getJob(id) as { status: string; exit_code: number; error: string | null; log: string };
const ctx = () => ({ id: 't', log: () => {}, step: () => {}, fail: () => {}, signal: new AbortController().signal });
const sent: Record<string, number> = {};

/** Writes `total` bytes of `chunk` (Infinity = until the reader goes away), only as fast as they are taken, and counts them. */
function pour(out: http.ServerResponse | Socket, name: string, chunk: Buffer | (() => Buffer), total: number, last?: Buffer) {
  sent[name] = 0;
  const go = () => { while (sent[name] < total) { if (out.destroyed) return; const c = typeof chunk === 'function' ? chunk() : chunk; sent[name] += c.length; if (!out.write(c)) return void out.once('drain', go); } if (last) out.end(last); else out.end(); };
  go();
}
/** One long line full of secrets, starting a little later each time: the cut must not free one of them from its name, wherever it lands. */
const SECRETS = { bearer: 'Authorization: Bearer hunter2.hunter2hunter2 ', long: `token=${'hunter2'.repeat(100)} ${'and more text '.repeat(50)}`, json: '{"user":"kim","password":"hunter2, hunter2, hunter2"},', words: 'password = hunter2hunter2 ', pwd: 'DB_PWD=hunter2hunter2 ' };
const secretLine = (unit: string, offset: number, size: number) => '.'.repeat(offset) + SECRETS[unit as keyof typeof SECRETS].repeat(Math.ceil(size / SECRETS[unit as keyof typeof SECRETS].length)) + 'the end';
const PEM = [lines(0, 60_000) + "PRIVATE_KEY='-----BEGIN KEY-----\nhunterA\n", "hunterB\n-----END KEY-----'\nthe end"];
const numbered = () => { let n = 0; return () => { const s = lines(n, 1000); n += 1000; return s; }; };
const block = frame('0123456789012345678901234567890123456789\n'.repeat(500)), tty = Buffer.from('0123456789\r\n'.repeat(2000));

beforeAll(async () => {
  mkdirSync(join(tmp, 'bin')); mkdirSync(join(tmp, 'ws/p'), { recursive: true }); writeFileSync(join(tmp, 'ws/p/compose.yaml'), 'services: {}\n');
  // compose up: the reason comes on stderr, then a flood on stdout; compose config: more JSON than anyone can use
  writeFileSync(join(tmp, 'bin/docker'), `#!/bin/bash\ncase "$*" in *" stop"*) printf 'one\\ntwo\\npart'; sleep 0.04; echo 'oops' >&2; sleep 0.04; echo 'ial'; printf 'last words' >&2;; *" down"*) printf 'a\\nDB_PASSWORD=hun'; sleep 0.04; echo 'warning: slow' >&2; sleep 0.04; echo 'ter2 ok'; echo 'PRIVATE_KEY="BEGIN'; sleep 0.04; echo hunter2; echo 'warning: slower' >&2; sleep 0.04; echo 'END" ok'; printf 'no newline' >&2; printf 'the end';; *" config "*) echo '{'; yes '"a":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",' | head -c 80000000;; *) echo "FIRST LINE"; echo "Error: port is already allocated" >&2; yes 0123456789012345678901234567890123456789 | head -c 8000000; echo "LAST LINE"; exit 17;; esac\n`);
  chmodSync(join(tmp, 'bin/docker'), 0o755);
  Object.assign(process.env, { PATH: `${join(tmp, 'bin')}:${process.env.PATH}`, DAC_DB: ':memory:', DAC_DATA_DIR: join(tmp, 'data'), DAC_WORKSPACE: join(tmp, 'ws'), DAC_DOCKER_SOCK: sock, DOCKER_CONFIG: join(tmp, 'cfg') });
  engine = http.createServer((req, res) => {
    const path = req.url!.replace(/^\/v[\d.]+/, '').split('?')[0]; let body = '';
    const json = (o: unknown, code = 200) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
    req.on('data', (d) => (body += d)); req.on('end', () => {
      if (path === '/version') return json({ ApiVersion: '1.47', MinAPIVersion: '1.24', Version: 'fake' });
      let m = /^\/containers\/([\w-]+)\/exec$/.exec(path); if (m) return json({ Id: m[1] }, 201);
      m = /^\/exec\/([\w-]+)\/(start|json)$/.exec(path); if (m) return m[2] === 'json' ? json({ Running: false, ExitCode: m[1] === 'needle' ? 0 : 3 }) : (res.writeHead(200), m[1] === 'pem' ? void (async () => { for (const f of PEM) { res.write(frame(f)); await sleep(100); } res.end(); })() : m[1] === 'needle' ? res.end(Buffer.concat([lines(0, 40_000), 'the nee', 'dle\n', lines(0, 60_000)].map((f) => frame(f)))) : m[1].startsWith('secret') ? res.end(frame(secretLine(m[1].split('-')[1], +m[1].split('-')[2], 2.5 * LOG_MAX))) : pour(res, 'exec', block, 20 * MB, frame('LAST LINE\n', 2)));
      m = /^\/containers\/([\w-]+)\/logs$/.exec(path);
      if (m) { res.writeHead(200); return m[1] === 'tty' ? pour(res, 'tty', Buffer.concat([Buffer.from([1, 0, 0, 0, 255, 255, 255, 255]), tty]), 20 * MB, Buffer.from('LAST LINE\r\n')) : m[1] === 'endless' ? (() => { const next = numbered(); pour(res, 'logs-endless', () => frame(next()), Infinity); })() : pour(res, `logs-${m[1]}`, block, 20 * MB, frame('LAST LINE\n')); }
      if (/\/json$/.test(path) && path !== '/images/json') return json({ Config: { Tty: false }, State: { Running: true, Status: 'running' } });
      if (/\/wait$/.test(path)) return json({ StatusCode: 5 });
      if (path === '/containers/create') return json({ Id: JSON.parse(body).Tty ? 'tty' : 'loud' }, 201);
      if (path === '/images/json') { res.writeHead(200); return pour(res, 'images', Buffer.from('[" "],'.repeat(5000)), 200 * MB); }
      if (path === '/page') { res.writeHead(200); return pour(res, 'page', Buffer.from('<p>hello</p>'.repeat(1000)), Infinity); }
      json({});
    });
  });
  engine.on('upgrade', (_req, s: Socket) => { s.on('error', () => {}); s.write('HTTP/1.1 101 UPGRADED\r\nConnection: Upgrade\r\nUpgrade: tcp\r\n\r\n'); const next = numbered(); pour(s, 'shell', () => Buffer.from(next()), Infinity); });
  await new Promise<void>((r) => engine.listen(sock, r));
  docker = await import('../../apps/server/adapters/docker.ts'); actions = await import('../../apps/server/actions.ts');
  jobs = await import('../../apps/server/lib/jobs.ts'); exec = await import('../../apps/server/lib/exec.ts');
  app = Fastify(); await app.register(fastifyWs);
  await app.register((await import('../../apps/server/routes/api.ts')).apiRoutes, { prefix: '/api' });
  await app.register((await import('../../apps/server/routes/ws.ts')).wsRoutes, { prefix: '/ws' });
  await app.listen({ port: 0, host: '127.0.0.1' }); port = (app.server.address() as AddressInfo).port;
});
afterAll(async () => { engine.closeAllConnections(); engine.close(); app.server.closeAllConnections(); await app.close(); rmSync(tmp, { recursive: true, force: true }); });

/** What a reader must still find in shortened output: how it began, how it ended, and that something is missing. */
const shortened = (s: string, first: string, last: string) => {
  expect(s.length).toBeLessThanOrEqual(ROOM);
  expect(s.startsWith(first)).toBe(true); expect(s.trimEnd().endsWith(last)).toBe(true);
  expect(leftOut(s)).toBeGreaterThan(0);
};

describe('clip: the start and the end stay, the middle is counted', () => {
  it('leaves text within the limit alone', () => { const s = lines(0, 100); expect(clip(s, s.length)).toBe(s); expect(leftOut(s)).toBe(0); });
  it('keeps most of the end, some of the start, whole lines, and the exact number of characters left out', () => {
    const s = lines(0, 50_000), c = clip(s, 100_000), parts = c.split(/\n\[DAC\].*\n/);
    expect(parts).toHaveLength(2); expect(s.startsWith(parts[0])).toBe(true); expect(s.endsWith(parts[1])).toBe(true);
    expect(parts[0]).toMatch(/line \d+\n$/); expect(parts[1]).toMatch(/^line \d+\n/);
    expect(parts[1].length).toBeGreaterThan(80_000); expect(parts[0].length).toBeGreaterThan(10_000); expect(parts[0].length + parts[1].length).toBeLessThanOrEqual(100_000);
    expect(leftOut(c)).toBe(s.length - parts[0].length - parts[1].length);
  });
  it('shortened again and again as more arrives, there is one notice with the whole number', () => {
    let kept = '', all = 0;
    for (let i = 0; i < 300; i++) { const more = lines(i * 1000, 1000); all += more.length; kept = clip(kept + more, 50_000); }
    const parts = kept.split(/\n\[DAC\].*\n/);
    expect(parts).toHaveLength(2); expect(parts[0].startsWith('line 0\n')).toBe(true); expect(parts[1].endsWith('line 299999\n')).toBe(true);
    expect(leftOut(kept)).toBe(all - parts[0].length - parts[1].length);
  });
  it('one endless line is never cut between a name and its value: the rest cannot start with a secret without its name', () => {
    const c = clip('{"password":"hunter2-hunter2","n":1},'.repeat(5000), 20_000);
    expect(c.split(/\n\[DAC\].*\n/)[1]).toMatch(/^("n":1|\{"password":"hunter2)/); expect(c.length).toBeLessThan(20_200);
    expect(clip('password: hunter2-hunter2 '.repeat(5000), 20_000).split(/\n\[DAC\].*\n/)[1]).toMatch(/^password: /);
  });
  it('text put together from shortened pieces still says the whole number', () => {
    let seed = 7; const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    const text = (n: number) => Array.from({ length: n }, () => rnd(150) ? 'x' : ' ,\n'[rnd(3)]).join('');
    const bare = (s: string) => s.replace(/\n\[DAC\] ⋯ [\d,]+자 생략 \/ characters left out ⋯\n/g, '').length;
    for (let i = 0; i < 400; i++) {
      const a = text(rnd(9000)), b = text(8001 + rnd(8000)), c = text(rnd(2) * rnd(600)), kept = clip(a + clip(b, 8000) + c, 8000);
      expect(bare(kept) + leftOut(kept), `case ${i}`).toBe(a.length + b.length + c.length); expect(kept.length).toBeLessThan(8200);
    }
  });
  it('text without any separator is still cut', () => expect(clip('x'.repeat(1e6), 1000).length).toBeLessThan(1200));
});

describe('a job that prints without end', () => {
  it('stays small while it runs, for a page that opens it then, and in the history', async () => {
    let go = () => {}; const wait = new Promise<void>((r) => (go = r)); let snapshot = '';
    const j = jobs.startJob({ action: 'build.run', title: 't' }, async (c) => { c.log('FIRST LINE\n'); for (let i = 0; i < 100; i++) c.log(lines(i * 5000, 5000)); await wait; throw new Error('the reason it failed'); });
    jobs.subscribe(j.id, (e) => { const m = e as { type: string; log: string }; if (m.type === 'snapshot') snapshot = m.log; })!();
    shortened(snapshot, 'FIRST LINE\n', 'line 499999');
    go(); await expect(j.done).rejects.toThrow('the reason it failed');
    shortened(row(j.id).log, 'FIRST LINE\n', '[DAC] the reason it failed'); expect(row(j.id).error).toBe('the reason it failed');
  });
  it('an ordinary log is kept whole', async () => {
    const j = jobs.startJob({ action: 'build.run', title: 't' }, async (c) => c.log(lines(0, 10_000))); await j.done;
    expect(row(j.id).log).toBe(lines(0, 10_000));
  });
  it('an endless error message is shortened too', async () => {
    const j = jobs.startJob({ action: 'build.run', title: 't' }, async () => { throw new Error('Error: ' + 'x '.repeat(1e6) + 'at the end'); });
    await expect(j.done).rejects.toThrow(/^Error: x[^]*at the end$/);
    expect(row(j.id).error!.length).toBeLessThan(10_000); expect(row(j.id).error).toMatch(/^Error: x[^]*at the end$/);
    const k = jobs.startJob({ action: 'compose.config', title: 't' }, async (c) => c.fail(1, 'y '.repeat(1e6))); await k.done;
    expect(row(k.id).error!.length).toBeLessThan(10_000);
  });
});

describe('secrets in shortened output', () => {
  it.each(Object.keys(SECRETS))('no part of one is left without its name, and the notice stays (%s)', async (unit) => {
    const len = SECRETS[unit as keyof typeof SECRETS].length, at = Array.from({ length: 24 }, (_, i) => Math.floor((i * len) / 24));
    for (const offset of at) {
      const j = jobs.startJob({ action: 'build.run', title: 't' }, async () => { throw new Error(secretLine(unit, offset, 40_000)); }); await j.done.catch(() => {});
      const { log, error } = row(j.id);
      for (const s of [log, error!]) { expect(s, `offset ${offset}`).not.toMatch(/unter2|hunter/); expect(leftOut(s), `offset ${offset}`).toBeGreaterThan(1000); }
      expect(error).toMatch(/the end$/);
    }
    for (const offset of at.filter((_, i) => i % 3 === 0)) {
      await app.inject({ method: 'POST', url: '/api/actions/container.exec', payload: { args: { name: `secret-${unit}-${offset}`, cmd: 'x' } } });
      const { log } = row((jobs.listJobs(1, 'container.exec')[0] as { id: string }).id);
      expect(log, `offset ${offset}`).not.toMatch(/unter2|hunter/); expect(leftOut(log), `offset ${offset}`).toBeGreaterThan(50_000); expect(log).toContain('the end');
    }
  });
});

describe('a line made to be slow', () => {
  it('thousands of overlapping secrets are cut in no time (it took minutes)', async () => {
    const { clipRaw } = await import('../../apps/server/lib/mask.ts');
    for (const unit of ['token=c@://a:b', 'password="', '://a:b@', '--token a ', 'pwd=pass=']) { const t = performance.now(); const s = clipRaw(unit.repeat(60_000)); expect(s.length, unit).toBeLessThan(LOG_MAX + 200_000); expect(performance.now() - t, unit).toBeLessThan(3000); }
  });
});

describe('secrets that arrive in pieces', () => {
  it('a value over several lines, not yet complete when the output is shortened', async () => {
    await app.inject({ method: 'POST', url: '/api/actions/container.exec', payload: { args: { name: 'pem', cmd: 'x' } } });
    const { log } = row((jobs.listJobs(1, 'container.exec')[0] as { id: string }).id);
    expect(log).not.toContain('hunter'); expect(log).toContain("PRIVATE_KEY='••••••'\nthe end"); expect(leftOut(log)).toBeGreaterThan(0);
  });
  it('a value whose second half comes in the next piece of the output', async () => {
    const seen: string[] = []; let go = () => {}; const wait = new Promise<void>((r) => (go = r));
    const j = jobs.startJob({ action: 'build.run', title: 't' }, async (c) => { await wait; await sleep(1100); for (const s of ['DB_PASSW', 'ORD=hunt', 'er2 ok\n']) c.log(s, 'out'); await sleep(1100); for (const s of ['a\nDB_PASSW', 'ORD=hunt', 'er2 ok\nBearer hun', 'ter2\n', 'token=hun', 'ter2']) c.log(s, 'out'); });
    jobs.subscribe(j.id, (e) => { const m = e as { type: string; data: string }; if (m.type === 'log') seen.push(m.data); }); go(); await j.done;
    for (const s of [seen.join(''), row(j.id).log]) expect(s).toBe('DB_PASSWORD=•••••• ok\na\nDB_PASSWORD=•••••• ok\nBearer ••••••\ntoken=••••••');
  });
  it('a value over several lines, each in a piece of its own; an opening quote that never closes does not hold the rest back', async () => {
    let seen = '', on = true; const j = jobs.startJob({ action: 'build.run', title: 't' }, async (c) => {
      for (const s of ['KEY_TOKEN="BEGIN\n', 'hunter2\n', 'END" ok\n', "password: 'BEGIN\n", 'hunter2\n', "END' ok\n", 'Password:\n', 'hunter2\n']) c.log(s, 'out');
      await until(() => seen.includes('Password:')); c.log('token: "\n', 'out'); while (on) { c.log('tick\n', 'out'); await sleep(20); } });
    jobs.subscribe(j.id, (e) => { const m = e as { type: string; data: string; log: string }; if (m.type !== 'end') seen += m.data ?? m.log; });
    await until(() => seen.includes('tick\ntick\n'), 3000); on = false; await j.done;
    expect(seen).toMatch(/^KEY_TOKEN="••••••" ok\npassword: '••••••' ok\nPassword:\n••••••\ntoken: "/);
  });
  it('a pause inside a value: the page waits longer for the rest than for the rest of an ordinary line', async () => {
    const seen: string[] = []; const j = jobs.startJob({ action: 'build.run', title: 't' }, async (c) => { for (const s of ['token=hun', 'ter2\n', 'password="hun', 'ter2" ok\n', 'Bearer hun', 'ter2\n']) { c.log(s, 'out'); await sleep(300); } });
    jobs.subscribe(j.id, (e) => { const m = e as { type: string; data: string; log: string }; if (m.type !== 'end') seen.push(m.data ?? m.log); }); await j.done;
    for (const s of [seen.join(''), row(j.id).log]) expect(s).toBe('token=••••••\npassword="••••••" ok\nBearer ••••••\n');
  });
  it('stdout and stderr at the same time: a line of one does not land inside a value of the other', async () => {
    const { jobId } = (await app.inject({ method: 'POST', url: '/api/actions/compose.down', payload: { args: { dir: 'p' } } })).json(); await until(() => row(jobId).status !== 'running');
    const { log } = row(jobId); expect(log).not.toMatch(/hun|ter2|END/);
    for (const l of ['DB_PASSWORD=•••••• ok', 'warning: slow', 'PRIVATE_KEY="••••••" ok', 'warning: slower']) expect(log.split('\n')).toContain(l);
    expect(log).toContain('no newline'); expect(log).toContain('the end');
  });
  const shown = async (fn: (log: (s: string, from?: 'out' | 'err' | 'dac') => void) => Promise<void>) => {
    let seen = ''; const j = jobs.startJob({ action: 'build.run', title: 't' }, (c) => fn((s, from = 'out') => c.log(s, from === 'dac' ? undefined : from)));
    jobs.subscribe(j.id, (e) => { const m = e as { type: string; data: string; log: string }; if (m.type !== 'end') seen += m.data ?? m.log; }); await j.done;
    expect(row(j.id).log).toBe(seen); return seen;
  };
  it('a value that begins after a second of steady output', async () => {
    expect(await shown(async (log) => { for (const t = Date.now(); Date.now() - t < 980; await sleep(10)) log('ok\npart'); await sleep(40); log('PRIVATE_KEY="BEGIN\nhunter2\nEN'); log('D" ok\n'); })).toMatch(/^(ok\npart)+PRIVATE_KEY="••••••" ok\n$/);
    expect(await shown(async (log) => { for (const t = Date.now(); Date.now() - t < 980; await sleep(10)) log('.'); await sleep(40); log('DB_PWD=hun'); await sleep(200); log('ter2\n'); })).toMatch(/^\.+DB_PWD=••••••\n$/);
    expect(await shown(async (log) => { for (const t = Date.now(); Date.now() - t < 980; await sleep(10)) log('.'); await sleep(40); log('DB_PASSW'); log('ORD=hunter2\n'); })).toMatch(/^\.+DB_PASSWORD=••••••\n$/);
  });
  it('a pause between a name and its value, and inside the password of an address', async () => {
    expect(await shown(async (log) => { log('pg://kim:p@hun', 'out'); await sleep(150); log('ter2@host/\n', 'out'); })).toBe('pg://kim:••••••@host/\n'); // an @ inside the password (v0.4.1)
    expect(await shown(async (log) => { for (const s of ['Bearer ', 'hunter2\n', 'https://kim:hun', 'ter2@host/\n', 'DB_PASSWORD', '=hunter2\n', '{"password"', ': "hunter2"}\n', '{"auth"', ': "hunter2"}\n', 'Authorization: Bearer', ' hunter2\n', 'https://kim', ':hunter2@host/\n']) { log(s); await sleep(200); } }))
      .toBe('Bearer ••••••\nhttps://kim:••••••@host/\nDB_PASSWORD=••••••\n{"password": "••••••"}\n{"auth": "••••••"}\nAuthorization: Bearer ••••••\nhttps://kim:••••••@host/\n');
  });
  it('a quoted value with a backslash at the end of a line', async () => {
    expect(jobs.mask('PASSWORD="abc\\\nhunter2" ok')).toBe('PASSWORD="••••••" ok');
    expect(await shown(async (log) => { for (const s of ['PASSWORD="abc\\', '\nhunter2\\\n', 'hunter3" ok\n']) { log(s); await sleep(200); } })).toBe('PASSWORD="••••••" ok\n');
  });
  it('a quoted value that never ends: its line is hidden, what comes after it is not', async () => {
    expect(await shown(async (log) => log('PASSWORD="hunter2 hunter2'))).toBe('PASSWORD="••••••"');
    expect(jobs.mask('PASSWORD="hunter2 hunter2\nError: no space left')).toBe('PASSWORD="••••••"\nError: no space left');
    expect(jobs.mask("password='hunter2 hunter2\nError: no space left")).toBe("password='••••••'\nError: no space left");
  });
  it('stdout, stderr and what DAC says itself stay in order', async () => {
    const { jobId } = (await app.inject({ method: 'POST', url: '/api/actions/compose.stop', payload: { args: { dir: 'p' } } })).json(); await until(() => row(jobId).status !== 'running');
    expect(row(jobId).log).toMatch(/^\[DAC\] -f \S+\/p\/compose\.yaml\none\ntwo\n(partoops\nial|oops\npartial)\nlast words/);
    expect(await shown(async (log) => { log('error without a newline', 'err'); log('\n━━ next step\n', 'dac'); log('fine\ntoken:\n'); log('\n━━ last step\n', 'dac'); log('password="\n'); log('the "end"\n', 'dac'); }))
      .toBe('error without a newline\n━━ next step\nfine\ntoken:\n\n━━ last step\npassword="••••••"\nthe "end"\n');
  });
  it('a line that is not finished is shown soon, also when it never ends', async () => {
    let seen = '', on = true; const j = jobs.startJob({ action: 'build.run', title: 't' }, async (c) => { c.log('Continue? [y/N] ', 'out'); await until(() => seen.includes('[y/N] ')); while (on) { c.log('.', 'out'); await sleep(20); } });
    jobs.subscribe(j.id, (e) => { const m = e as { type: string; data: string; log: string }; if (m.type !== 'end') seen += m.data ?? m.log; });
    await until(() => seen.includes('....'), 3000); on = false; await j.done;
  });
});

describe('a docker command that prints without end', () => {
  it('compose up: the log keeps start and end, the job keeps the exit code and the error from stderr', async () => {
    const r = await app.inject({ method: 'POST', url: '/api/actions/compose.up', payload: { args: { dir: 'p' } } });
    const { jobId } = r.json(); await until(() => row(jobId).status !== 'running');
    expect(row(jobId)).toMatchObject({ status: 'failed', exit_code: 17, error: 'Error: port is already allocated' });
    expect(row(jobId).log).toContain('port is already allocated'); expect(row(jobId).log).toContain('LAST LINE'); shortened(row(jobId).log, '', '[DAC] Error: port is already allocated');
  });
  it('what run() returns is as short, stdout and stderr apart', async () => {
    let seen = 0; const r = await exec.run('docker', ['compose', 'up'], { onData: (s) => (seen += s.length) });
    expect(seen).toBeGreaterThan(8 * MB); shortened(r.stdout, 'FIRST LINE\n', 'LAST LINE'); expect(r.stderr).toBe('Error: port is already allocated\n'); expect(r.code).toBe(17);
  });
  it('a read nobody watches is ended and fails, instead of passing half of the JSON on', async () => {
    const r = await exec.run('docker', ['compose', 'config', '--format', 'json']);
    expect(r.code).not.toBe(0); expect(r.stdout).toBe(''); expect(r.stderr).toMatch(/more than \d+ MB/);
    const j = (await app.inject({ method: 'POST', url: '/api/actions/compose.config', payload: { args: { dir: 'p' } } })).json();
    expect(j.result).toMatchObject({ ok: false, error: expect.stringMatching(/more than \d+ MB/) }); expect(row(j.jobId)).toMatchObject({ status: 'failed', error: expect.stringMatching(/more than \d+ MB/) });
  });
});

describe('a container that prints without end', () => {
  it('exec: start, end and the exit code', async () => { const r = await docker.execCollect('loud', ['x']); expect(r.code).toBe(3); shortened(r.out, '0123456789', 'LAST LINE'); });
  it('exec as an action: one notice in the history, with the whole number', async () => {
    await app.inject({ method: 'POST', url: '/api/actions/container.exec', payload: { args: { name: 'loud', cmd: 'x' } } });
    const { log } = row((jobs.listJobs(1, 'container.exec')[0] as { id: string }).id); shortened(log, '0123456789', '[DAC] exit code 3'); expect(log.match(/\[DAC\] ⋯/g)).toHaveLength(1); expect(leftOut(log)).toBeGreaterThan(19 * MB);
  });
  it('a foreground run and a helper container', async () => {
    const r = await actions.runContainer({ image: 'busybox', detach: false }, ctx()); expect(r.exitCode).toBe(5); shortened(r.output!, '0123456789', 'LAST LINE');
    shortened((await actions.oneShot('busybox', ['x'])).out, '0123456789', 'LAST LINE');
  });
  it('a foreground run with a terminal is plain text, whatever its first bytes look like', async () => {
    const r = await actions.runContainer({ image: 'busybox', detach: false, it: true }, ctx()); shortened(r.output!, '\x01', 'LAST LINE'); expect(r.output).toContain('0123456789\r\n');
  });
  it('a lab check finds its text also in the part that is left out', async () => {
    const { evalCond } = await import('../../apps/server/lib/verify.ts');
    expect(leftOut((await docker.execCollect('needle', ['x'])).out)).toBeGreaterThan(0);
    // the fake Engine always answers exit code 3 for the others, 0 for this one
    expect(await evalCond({ 'container.exec': { name: 'needle', cmd: 'x', contains: 'the needle' } })).toMatchObject({ ok: true });
    expect(await evalCond({ 'container.exec': { name: 'needle', cmd: 'x', contains: 'the noodle' } })).toMatchObject({ ok: false });
  });
  it('an Engine reply too large to hold is an error that says so', async () => {
    expect(await docker.api('GET', '/images/json').then(() => 'an answer', (e) => e.code)).toBe('too_large'); expect(sent.images).toBeLessThan(100 * MB);
  });
  it('the web page of a container is read only as far as it is shown', async () => {
    const tcp = http.createServer(engine.listeners('request')[0] as http.RequestListener); await new Promise<void>((r) => tcp.listen(0, '127.0.0.1', r));
    const { httpCheck } = await import('../../apps/server/lib/verify.ts');
    const r = await httpCheck(`http://127.0.0.1:${(tcp.address() as AddressInfo).port}/page`); tcp.closeAllConnections(); tcp.close();
    expect(r).toMatchObject({ ok: true, status: 200 }); expect(r.body).toHaveLength(4000); expect(sent.page).toBeLessThan(20 * MB);
  });
});

/** A browser that is there but does not read: a sleeping laptop, a frozen tab. */
const asleep = async (path: string, wake = false) => {
  const got: string[] = [], ws = new WS(`ws://127.0.0.1:${port}/ws${path}`); let closed = false;
  ws.on('message', (d) => got.push(String(d))); ws.on('close', () => (closed = true)); ws.on('error', () => {});
  await until(() => got.length > 0); (ws as unknown as { _socket: Socket })._socket.pause();
  return { got, ws, closed: () => closed, resume: () => (ws as unknown as { _socket: Socket })._socket.resume() };
};
describe('a browser that does not read', () => {
  it.each([['container logs', '/logs/endless', 'logs-endless'], ['a terminal', '/exec/endless', 'shell']])('%s wait for it, then go on without a gap', async (_n, path, name) => {
    const b = await asleep(path); await sleep(700);
    const at = sent[name]; await sleep(500);
    expect(sent[name]).toBe(at); expect(at).toBeLessThan(30 * MB);
    b.resume(); await until(() => sent[name] > at + 5 * MB); expect(b.closed()).toBe(false); b.ws.terminate();
    const text = b.got.map((g) => (name === 'shell' ? g : JSON.parse(g).d ?? '')).join('').split('\n').slice(0, -1);
    expect(text.length).toBeGreaterThan(100_000); expect(text.findIndex((l, i) => l !== `line ${i}`)).toBe(-1);
  });
  it('a job goes on without it; the page connects again and sees the result', async () => {
    let on = true; const j = jobs.startJob({ action: 'build.run', title: 't' }, async (c) => { while (on) { c.log(lines(0, 5000)); await sleep(1); } c.log('LAST LINE\n'); });
    const b = await asleep(`/jobs/${j.id}`); const server = [...app.websocketServer.clients];
    await until(() => server.every((s) => s.readyState === 3)); // DAC gave the connection up instead of storing everything for it
    on = false; await j.done;
    b.ws.terminate(); const again: any[] = [], ws = new WS(`ws://127.0.0.1:${port}/ws/jobs/${j.id}`); ws.on('message', (d) => again.push(JSON.parse(String(d))));
    await until(() => again.some((m) => m.type === 'end')); ws.terminate();
    expect(again.map((m) => m.type)).toEqual(['snapshot', 'end']); shortened(again[0].log, 'line 0\n', 'LAST LINE'); expect(again[1]).toMatchObject({ status: 'success', exitCode: 0 });
  });
});
