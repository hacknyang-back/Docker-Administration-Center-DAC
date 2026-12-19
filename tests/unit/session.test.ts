// Sign-in: a credential the browser sends by itself (cookie) also reaches every other port of 127.0.0.1, i.e. lab containers.
// Real server from main.ts on a local port; no Docker needed.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync, mkdirSync } from 'node:fs';
import { request } from 'node:http';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import WebSocket from 'ws';

const tmp = mkdtempSync(join(tmpdir(), 'dac-session-')), data = join(tmp, 'data'), OLD = 'a'.repeat(48);
const freePort = () => new Promise<number>((r) => { const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address() as { port: number }; s.close(() => r(port)); }); });
let base = '', token = '', app: any;
const http = (path: string, o: RequestInit = {}) => fetch(base + path, { redirect: 'manual', ...o });
const auth = (k: string) => ({ Authorization: `Bearer ${k}` });
const status = async (headers: Record<string, string>) => (await http('/api/settings', { headers })).status;
const code = async () => /#login=(\w+)$/.exec((await http(`/?token=${token}`)).headers.get('location') ?? '')?.[1] ?? '';
const redeem = (c: string, headers = {}) => http('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify({ code: c }) });
const signIn = async (headers = {}) => (await (await redeem(await code(), headers)).json()).key as string;
const post = (path: string, key: string, body = {}) => http(path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...auth(key) }, body: JSON.stringify(body) });
/** 'open' or the refusal status */
const ws = (protocols: string[], headers = {}) => new Promise<[string | number, WebSocket]>((r) => {
  const s = new WebSocket(`${base.replace('http', 'ws')}/ws/jobs/none`, protocols, { headers });
  s.on('open', () => r(['open', s])); s.on('unexpected-response', (_q, x) => { r([x.statusCode!, s]); x.destroy(); }); s.on('error', () => {});
});

beforeAll(async () => {
  mkdirSync(data, { mode: 0o700 }); writeFileSync(join(data, 'token'), OLD, { mode: 0o600 }); // as v0.3.0 left it
  const port = await freePort();
  Object.assign(process.env, { DAC_PORT: String(port), DAC_DB: join(data, 'dac.db'), DAC_DATA_DIR: data, DAC_WORKSPACE: join(tmp, 'ws'), DAC_DOCKER_SOCK: join(tmp, 'none.sock') });
  const { build } = await import('../../apps/server/main.ts');
  app = await build(); await app.listen({ port, host: '127.0.0.1' });
  base = `http://127.0.0.1:${port}`; token = readFileSync(join(data, 'token'), 'utf8').trim();
});
afterAll(async () => { await app.close(); rmSync(tmp, { recursive: true, force: true }); });

describe('nothing a browser sends to another port opens DAC', () => {
  it('signing in sets no cookie, and removes the one earlier versions set', async () => {
    expect((await http(`/?token=${token}`)).headers.get('set-cookie')).toBeNull();
    expect((await http(`/?token=${token}`, { headers: { Cookie: 'dac_token=x' } })).headers.get('set-cookie')).toMatch(/^dac_token=; .*Max-Age=0/);
  });
  it('a cookie is not a credential, not even with the right value', async () => {
    const key = await signIn();
    for (const v of [token, key, OLD]) { expect(await status({ Cookie: `dac_token=${v}` })).toBe(401); expect((await ws([], { Cookie: `dac_token=${v}` }))[0]).toBe(401); }
  });
  it('the token an earlier version put into cookies is replaced once', () => {
    expect(token).toMatch(/^[a-f0-9]{64}$/); expect(statSync(join(data, 'token')).mode & 0o777).toBe(0o600);
  });
  it('… and no longer signs in or works as a bearer', async () => {
    expect((await http(`/?token=${OLD}`)).headers.get('location')).toBeNull(); expect(await status(auth(OLD))).toBe(401);
  });
});

describe('sign-in', () => {
  it('link → one-time code → session key; the link and the key never appear in the new address', async () => {
    const r = await http(`/?token=${token}`), to = r.headers.get('location')!;
    expect(r.status).toBe(302); expect(to).toMatch(/^\/#login=[a-f0-9]{64}$/); expect(to).not.toContain(token);
    const c = to.slice(8), a = await redeem(c); expect(a.status).toBe(200);
    const { key } = await a.json(); expect(key).not.toBe(c); expect(key).not.toBe(token); expect(await status(auth(key))).toBe(200);
    expect((await redeem(c)).status).toBe(401); // used
  });
  it('wrong link, wrong code, code as key → refused', async () => {
    expect((await http('/?token=' + 'b'.repeat(64))).headers.get('location')).toBeNull();
    for (const c of ['', 'x', '__proto__', 'b'.repeat(64)]) expect((await redeem(c)).status).toBe(401);
    expect(await status(auth(await code()))).toBe(401);
  });
  it('the login call obeys the Host and Origin rules too', async () => { expect((await redeem(await code(), { Origin: 'http://127.0.0.1:1' })).status).toBe(403); });
  it('another spelling of a path does not get around the sign-in', async () => {
    const raw = (path: string, headers = {}) => new Promise<number>((r, no) => request({ host: '127.0.0.1', port: new URL(base).port, path, headers }, (x) => { x.resume(); r(x.statusCode!); }).on('upgrade', (x, s) => { s.destroy(); r(x.statusCode!); }).on('error', no).end());
    const up = { Connection: 'Upgrade', Upgrade: 'websocket', 'Sec-WebSocket-Version': '13', 'Sec-WebSocket-Key': 'dGhlIHNhbXBsZSBub25jZQ==' };
    for (const p of ['/api/settings', '/%61pi/settings', '/ap%69/settings', `${base}/api/settings`, '/api/none', '/%61pi/ports/free?from=x']) expect([p, await raw(p)]).toEqual([p, 401]);
    for (const p of ['/ws/jobs/none', '/%77s/jobs/none', '//ws/jobs/none', `${base}/ws/jobs/none`]) expect([p, await raw(p, up)]).toEqual([p, 401]);
    expect([await raw('/'), await raw('/%61pi/settings', auth(token))]).toEqual([200, 200]);
  });
  it('a port that is no number is refused instead of searched for ever', async () => {
    for (const from of ['x', '-1', '0', '1.5', '70000']) expect([from, (await http(`/api/ports/free?from=${from}`, { headers: auth(token), signal: AbortSignal.timeout(3000) })).status]).toEqual([from, 400]);
    expect((await (await http('/api/ports/free?from=8080', { headers: auth(token) })).json()).port).toBeGreaterThanOrEqual(8080);
  });
  it('scripts keep using the token as a bearer', async () => { expect(await status(auth(token))).toBe(200); expect((await ws([], auth(token)))[0]).toBe('open'); });
  it('a browser WebSocket carries the key as a subprotocol, which is not echoed', async () => {
    const [r, s] = await ws(['dac', await signIn()]); expect(r).toBe('open'); expect(s.protocol).toBe('dac'); s.close();
    expect((await ws(['dac']))[0]).toBe(401); expect((await ws(['dac', 'b'.repeat(64)]))[0]).toBe(401);
  });
  it('the data base holds no usable key', async () => {
    const key = await signIn(), db = new DatabaseSync(join(data, 'dac.db'));
    expect(JSON.stringify(db.prepare('select * from sessions').all())).not.toContain(key); db.close();
  });
});

describe('end of a session', () => {
  it('log out ends this browser, its open terminal included, and no other', async () => {
    const a = await signIn(), b = await signIn(), [, sa] = await ws(['dac', a]), [, sb] = await ws(['dac', b]);
    const closed = new Promise((r) => sa.on('close', r));
    expect((await post('/api/logout', a)).status).toBe(200); await closed;
    expect(await status(auth(a))).toBe(401); expect(await status(auth(b))).toBe(200); expect(sb.readyState).toBe(WebSocket.OPEN); sb.close();
  });
  it('log out everywhere ends all browsers but not the link', async () => {
    const a = await signIn(), b = await signIn(); await post('/api/logout', a, { all: true });
    expect([await status(auth(a)), await status(auth(b)), await status(auth(await signIn()))]).toEqual([401, 401, 200]);
  });
  it('opening the link again replaces this browser\'s session instead of adding one', async () => {
    const a = await signIn(), b = await signIn(auth(a)); expect([await status(auth(a)), await status(auth(b))]).toEqual([401, 200]);
  });
  it('… and a terminal opened before that still closes on log out', async () => {
    const a = await signIn(), [, s] = await ws(['dac', a]), b = await signIn(auth(a)); expect(s.readyState).toBe(WebSocket.OPEN);
    const closed = new Promise((r) => { s.on('close', () => r(true)); setTimeout(r, 1500, false); });
    await post('/api/logout', b); expect(await closed).toBe(true);
  });
  it('30 days without use', async () => {
    const key = await signIn(), db = new DatabaseSync(join(data, 'dac.db')), age = (d: number) => db.prepare('update sessions set seen_at=?').run(Date.now() - d * 86_400_000);
    age(29); expect(await status(auth(key))).toBe(200);
    age(29); await status(auth(key)); expect(Number((db.prepare('select max(seen_at) m from sessions').get() as any).m)).toBeGreaterThan(Date.now() - 60_000); // use renews it
    age(31); expect(await status(auth(key))).toBe(401); db.close();
  });
  it('survives a restart (sg docker), but not a new token', async () => {
    const key = await signIn(), { sessionOf } = await import('../../apps/server/lib/session.ts'); expect(sessionOf(key)).toBeTruthy();
    const run = async (t: string) => { // a second process on the same data folder
      const { execFileSync } = await import('node:child_process'); writeFileSync(join(data, 'token'), t);
      return execFileSync(process.execPath, ['--input-type=module', '-e', `const s = await import(${JSON.stringify(join(import.meta.dirname, '../../apps/server/lib/session.ts'))}); process.stdout.write(String(!!s.sessionOf('${key}')))`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    };
    expect(await run(token)).toBe('true'); expect(await run('c'.repeat(64))).toBe('false'); writeFileSync(join(data, 'token'), token);
  });
});
