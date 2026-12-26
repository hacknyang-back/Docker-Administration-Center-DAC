// Security assurance — access control, input validation and response headers against a running DAC.
// Point it at an isolated instance (own DAC_DATA_DIR / DAC_WORKSPACE): it only sends refused or read-only requests,
// plus a setting write and a few symlinks inside that instance's own workspace. Nothing on the Engine is changed.
// Usage: node tests/e2e/security-check.ts --base http://127.0.0.1:8012 --data <DAC_DATA_DIR> --ws <DAC_WORKSPACE> [--out result.json]
import { readFileSync, writeFileSync, symlinkSync, rmSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import http from 'node:http';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';

const arg = (k: string, d = '') => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const BASE = new URL(arg('base', 'http://127.0.0.1:8012'));
const HP = BASE.host;
const DATA = arg('data'); const WS = arg('ws');
if (!DATA || !WS) { console.error('--data and --ws (the instance\'s DAC_DATA_DIR and DAC_WORKSPACE) are required'); process.exit(2); }
const TOKEN = readFileSync(join(DATA, 'token'), 'utf8').trim();
const ROOT = join(import.meta.dirname, '../..');

type R = { status: number; headers: http.IncomingHttpHeaders; body: string };
function req(method: string, path: string, o: { headers?: Record<string, string>; body?: unknown; raw?: string } = {}): Promise<R> {
  return new Promise((res, rej) => {
    // own socket per request: DAC closes the connection after refusing an Upgrade, which must not surface as an uncaught ECONNRESET here
    const r = http.request({ host: BASE.hostname, port: BASE.port, method, path, setHost: false, agent: false, headers: { Host: HP, ...o.headers } }, (resp) => {
      let b = ''; resp.on('data', (d) => (b += d)); resp.on('end', () => res({ status: resp.statusCode!, headers: resp.headers, body: b }));
    });
    r.on('upgrade', (resp, socket) => { socket.destroy(); res({ status: 101, headers: resp.headers, body: '' }); });
    r.on('error', rej);
    r.on('socket', (s) => s.on('error', () => {}));
    const body = o.raw ?? (o.body === undefined ? undefined : JSON.stringify(o.body));
    if (body !== undefined) { r.setHeader('Content-Type', 'application/json'); r.end(body); } else r.end();
  });
}
const AUTH = { Authorization: `Bearer ${TOKEN}` };
const UPGRADE = () => ({ Connection: 'Upgrade', Upgrade: 'websocket', 'Sec-WebSocket-Version': '13', 'Sec-WebSocket-Key': randomBytes(16).toString('base64') });

const results: { area: string; check: string; result: 'PASS' | 'FAIL' | 'SKIP'; detail?: string }[] = [];
const check = (area: string, name: string, ok: boolean, detail = '') => {
  results.push({ area, check: name, result: ok ? 'PASS' : 'FAIL', ...(detail ? { detail: detail.slice(0, 300) } : {}) });
  console.log(`${ok ? 'PASS' : 'FAIL'}  [${area}] ${name}${!ok && detail ? '  → ' + detail.slice(0, 200) : ''}`);
};

// every route the server registers, read from its source so a new endpoint cannot be left out of the auth sweep
const routes = (file: string, prefix: string) => [...readFileSync(join(ROOT, file), 'utf8').matchAll(/app\.(get|post|put|delete)\('([^']+)'/g)]
  .map(([, m, p]) => ({ method: m.toUpperCase(), path: prefix + p.replace(/:\w+/g, 'x').replace('*', 'version') }));
const API = [...routes('apps/server/routes/api.ts', '/api'), { method: 'POST', path: '/api/logout' }];
const WSR = routes('apps/server/routes/ws.ts', '/ws');

// ── Access control
const unauth: string[] = [];
for (const r of API) { const x = await req(r.method, r.path, r.method === 'GET' ? {} : { body: {} }); if (x.status !== 401) unauth.push(`${r.method} ${r.path} → ${x.status}`); }
check('access', `no credentials → 401 on all ${API.length} API routes`, API.length > 50 && unauth.length === 0, unauth.join(', '));
const wsOpen: string[] = [];
for (const r of WSR) { const x = await req('GET', r.path, { headers: UPGRADE() }); if (x.status !== 401) wsOpen.push(`${r.path} → ${x.status}`); }
check('access', `no credentials → 401 on all ${WSR.length} WebSocket routes (incl. terminal)`, WSR.length >= 5 && wsOpen.length === 0, wsOpen.join(', '));
// v0.3.0 and earlier compared the text of the address only: an encoded letter or an absolute address reached the same handler without signing in
const spellings = (p: string) => [`/%${p.charCodeAt(1).toString(16)}${p.slice(2)}`, `/${p.slice(1, 3)}%${p.charCodeAt(3).toString(16)}${p.slice(4)}`, `/${p}`, `/x/..${p}`, `/x/%2e%2e${p}`, `http://${HP}${p}`, `http://evil.example${p}`];
const around: string[] = [];
for (const r of API) for (const p of spellings(r.path)) { const x = await req(r.method, p, r.method === 'GET' ? {} : { body: {} }); if (![401, 403, 404].includes(x.status) && !/^<!doctype html/i.test(x.body)) around.push(`${r.method} ${p} → ${x.status}`); }
check('access', 'no credentials, other spellings of every API address → no answer from the API', around.length === 0, around.join(', '));
around.length = 0;
for (const r of WSR) for (const p of spellings(r.path)) { const x = await req('GET', p, { headers: UPGRADE() }); if (x.status !== 401) around.push(`${p} → ${x.status}`); }
check('access', '… and of every WebSocket address → 401', around.length === 0, around.join(', '));
const flip = TOKEN.slice(0, -1) + (TOKEN.endsWith('0') ? '1' : '0');
for (const [name, h] of [['random token', { Authorization: `Bearer ${randomBytes(24).toString('hex')}` }], ['token with last char changed', { Authorization: `Bearer ${flip}` }],
  ['token + extra char', { Authorization: `Bearer ${TOKEN}0` }], ['token uppercased', { Authorization: `Bearer ${TOKEN.toUpperCase()}` }], ['empty bearer', { Authorization: 'Bearer ' }],
  ['wrong cookie', { Cookie: `dac_token=${flip}` }], ['token as query string', {}]] as [string, Record<string, string>][]) {
  const x = await req('GET', name === 'token as query string' ? `/api/status?token=${TOKEN}` : '/api/status', { headers: h });
  check('access', `${name} → 401`, x.status === 401, String(x.status));
}
check('access', 'valid bearer token → 200', (await req('GET', '/api/status', { headers: AUTH })).status === 200);
// a browser's session: login link → one-time code → key. No cookie is involved, because every port of this host would receive it.
const good = await req('GET', `/?token=${TOKEN}`), loc = String(good.headers.location ?? ''), code = loc.split('#login=')[1] ?? '';
const login = (c: string, h = {}) => req('POST', '/api/login', { headers: h, body: { code: c } });
const KEY = JSON.parse((await login(code)).body).key as string, SESSION = { Authorization: `Bearer ${KEY}` }, WSKEY = { 'Sec-WebSocket-Protocol': `dac, ${KEY}` };
check('access', 'login link → one-time code, no cookie, token leaves the URL', good.status === 302 && /^[a-f0-9]{64}$/.test(code) && !loc.includes(TOKEN) && !good.headers['set-cookie'], `${good.status}`);
check('access', 'session key → 200, used code → 401', (await req('GET', '/api/status', { headers: SESSION })).status === 200 && (await login(code)).status === 401);
for (const [name, v] of [['token', TOKEN], ['session key', KEY]]) {
  check('access', `${name} as a cookie → 401 (API and WebSocket)`, (await req('GET', '/api/status', { headers: { Cookie: `dac_token=${v}` } })).status === 401 && (await req('GET', '/ws/events', { headers: { ...UPGRADE(), Cookie: `dac_token=${v}` } })).status === 401);
}

// DNS rebinding / cross-site
for (const h of ['evil.example', `${HP}.evil.example`, BASE.hostname, `evil.example:${BASE.port}`]) {
  const x = await req('GET', '/api/status', { headers: { ...AUTH, Host: h } });
  check('access', `Host "${h}" → 421 (DNS rebinding guard)`, x.status === 421, String(x.status));
}
check('access', `Host "localhost:${BASE.port}" → 200`, (await req('GET', '/api/status', { headers: { ...AUTH, Host: `localhost:${BASE.port}` } })).status === 200);
for (const o of ['http://evil.example', 'null', `http://${HP}.evil.example`, `https://evil.example:${BASE.port}`]) {
  const x = await req('POST', '/api/easy/quiz/security-check', { headers: { ...SESSION, Origin: o }, body: { a: 1 } });
  check('access', `cross-site POST with a live session, Origin "${o}" → 403 (CSRF)`, x.status === 403, String(x.status));
}
check('access', 'same-origin POST → 200', (await req('POST', '/api/easy/quiz/security-check', { headers: { ...SESSION, Origin: `http://${HP}` }, body: { a: 1 } })).status === 200);
for (const p of ['/ws/events', '/ws/exec/x', '/ws/logs/x']) {
  const x = await req('GET', p, { headers: { ...UPGRADE(), ...WSKEY, Origin: 'http://evil.example' } });
  check('access', `cross-site WebSocket ${p} with a live session → refused (CSWSH)`, x.status === 403, String(x.status));
}
check('access', 'same-origin WebSocket /ws/events → 101', (await req('GET', '/ws/events', { headers: { ...UPGRADE(), ...WSKEY, Origin: `http://${HP}` } })).status === 101);

const bad = await req('GET', `/?token=${flip}`);
check('access', 'login link with a wrong token gives no code', !bad.headers.location && !bad.headers['set-cookie']);
check('access', 'login call from another origin → 403', (await login('x', { Origin: 'http://127.0.0.1:1' })).status === 403);
await req('POST', '/api/logout', { headers: SESSION, body: {} });
check('access', 'after logging out the key → 401', (await req('GET', '/api/status', { headers: SESSION })).status === 401);

// token storage, bind address
const mode = (p: string) => (statSync(p).mode & 0o777).toString(8);
check('access', 'token file is 0600, data dir is 0700', mode(join(DATA, 'token')) === '600' && mode(DATA) === '700', `token ${mode(join(DATA, 'token'))}, dir ${mode(DATA)}`);
const listen = execFileSync('ss', ['-tlnH', `sport = :${BASE.port}`], { encoding: 'utf8' }).trim().split('\n').map((l) => l.trim().split(/\s+/)[3]);
check('access', `listens on 127.0.0.1:${BASE.port} only`, listen.length > 0 && listen.every((a) => a === `127.0.0.1:${BASE.port}`), listen.join(', '));
await req('PUT', '/api/settings', { headers: AUTH, body: { host: '0.0.0.0' } });
check('access', 'settings API cannot change the bind address (DEF-09)', JSON.parse((await req('GET', '/api/settings', { headers: AUTH })).body).host === '127.0.0.1');
const helper = JSON.parse((await req('GET', '/api/helper', { headers: AUTH })).body).mode;
if (helper === 'password') {
  const x = await req('POST', '/api/actions/service.restart', { headers: AUTH, body: { args: { unit: 'docker' } } });
  check('access', 'root action without the sudo password → 401, nothing run', x.status === 401, `${x.status} ${x.body}`);
} else { results.push({ area: 'access', check: 'root action without the sudo password → 401', result: 'SKIP', detail: 'NOPASSWD helper installed' }); console.log('SKIP  [access] root action without the sudo password (NOPASSWD helper installed)'); }
const index = await req('GET', '/');
check('access', 'unauthenticated page (index.html) carries no token or secret', index.status === 200 && !index.body.includes(TOKEN));

// ── Response headers
const asset = /src="(\/assets\/[^"]+\.js)"/.exec(index.body)?.[1] ?? '/favicon-32.png';
for (const [name, r] of [['page /', index], ['API /api/status', await req('GET', '/api/status', { headers: AUTH })], [`asset ${asset}`, await req('GET', asset)], ['401 reply', await req('GET', '/api/status')]] as [string, R][]) {
  const h = r.headers; const csp = String(h['content-security-policy'] ?? '');
  const ok = /script-src 'self'(;|$)/.test(csp) && /frame-ancestors 'none'/.test(csp) && /object-src 'none'/.test(csp) && !/unsafe-eval/.test(csp)
    && h['x-content-type-options'] === 'nosniff' && h['referrer-policy'] === 'no-referrer' && h['x-frame-options'] === 'DENY';
  check('headers', `${name}: CSP (script-src 'self', frame-ancestors 'none'), nosniff, no-referrer, X-Frame-Options`, ok, csp || JSON.stringify(h).slice(0, 200));
}
check('headers', 'API responses are not cached (Cache-Control: no-store)', (await req('GET', '/api/status', { headers: AUTH })).headers['cache-control'] === 'no-store');

// ── Input validation (path / name / argument checks at the trust boundary)
const out = `/tmp/dac-sec-outside-${process.pid}`;
symlinkSync('/etc', join(WS, 'sec-link-etc'));
symlinkSync(out, join(WS, 'sec-dangling'));
try {
  for (const p of ['../../etc/passwd', '/etc/passwd', 'sec-link-etc/passwd', '%2e%2e/%2e%2e/etc/passwd']) {
    const x = await req('GET', `/api/files?path=${p.includes('%') ? p : encodeURIComponent(p)}`, { headers: AUTH });
    check('input', `read ${p} → 400`, x.status === 400 && !x.body.includes('root:x:0:0'), `${x.status} ${x.body.slice(0, 80)}`);
  }
  const w = await req('PUT', '/api/files', { headers: AUTH, body: { path: 'sec-dangling', content: 'x' } });
  check('input', 'write through a dangling symlink to outside → 400, nothing created', w.status === 400 && !existsSync(out), `${w.status}`);
  const w2 = await req('PUT', '/api/files', { headers: AUTH, body: { path: '../sec-escape.txt', content: 'x' } });
  check('input', 'write ../ outside the workspace → 400', w2.status === 400, String(w2.status));
} finally { rmSync(join(WS, 'sec-link-etc'), { force: true }); rmSync(join(WS, 'sec-dangling'), { force: true }); }
for (const [name, method, path, body] of [
  ['volume browse of a host path', 'GET', '/api/volumes/%2Fetc/browse'], ['volume backup of a host path', 'POST', '/api/actions/volume.backup', { args: { name: '/etc' } }],
  ['volume restore into the host root', 'POST', '/api/actions/volume.restore', { args: { name: '/', file: 'x.tar.gz' } }],
  ['image manifest ref that is a CLI option', 'GET', '/api/images/--help/manifest'], ['template folder traversal', 'GET', '/api/templates/..%2F..%2Fetc/files'],
  ['template copy outside the workspace', 'POST', '/api/templates/hello-world/copy', { name: '../sec-escape' }],
  ['--format playground: option as filter', 'POST', '/api/cli-format', { cmd: 'ps', format: '{{.ID}}', filters: ['--format=x'] }],
  ['--format playground: unknown command', 'POST', '/api/cli-format', { cmd: 'rm', format: '' }],
  ['network test target with shell characters', 'POST', '/api/actions/network.test', { args: { network: 'bridge', target: 'x;id' } }],
  ['container fs path with an option', 'GET', '/api/containers/x/fs?path=-la'],
] as [string, string, string, unknown?][]) {
  const x = await req(method, path, { headers: AUTH, ...(body ? { body } : {}) });
  check('input', `${name} → 400`, x.status === 400, `${x.status} ${x.body.slice(0, 100)}`);
}
for (const id of ['constructor', '__proto__', 'toString']) {
  const x = await req('POST', `/api/actions/${id}`, { headers: AUTH, body: {} });
  check('input', `action id "${id}" → 404`, x.status === 404, `${x.status} ${x.body.slice(0, 100)}`);
}
for (const u of ['http://example.com/', 'http://127.0.0.1.nip.io/', 'file:///etc/passwd', 'http://[::1]:22/']) {
  const x = await req('POST', '/api/http-check', { headers: AUTH, body: { url: u } });
  check('input', `HTTP check to ${u} → 400 (localhost only)`, x.status === 400 && !/root:x:0/.test(x.body), `${x.status} ${x.body.slice(0, 80)}`);
}
{ // ZAP: build-context preview of a folder that does not exist answered 500
  const x = await req('GET', '/api/files/context?path=sec-no-such-dir', { headers: AUTH });
  check('input', 'build context of a missing folder → 404', x.status === 404, `${x.status} ${x.body.slice(0, 80)}`);
}
for (const l of ["'", '-1', '1.5', 'x']) { // ZAP: limit=' reached SQLite as NaN (parameterized, but 500 with the driver's message)
  const x = await req('GET', `/api/jobs?limit=${encodeURIComponent(l)}`, { headers: AUTH });
  check('input', `job history limit "${l}" → 400`, x.status === 400 && !/SQLITE/i.test(x.body), `${x.status} ${x.body.slice(0, 80)}`);
}
for (const p of ['/api/docker/containers/x/archive', '/api/docker/containers/x/export', '/api/docker/images/x/get', '/api/docker/containers/x/attach/ws', '/api/docker/_ping/../containers/x/archive']) {
  const x = await req('GET', p, { headers: AUTH });
  check('input', `read-only Engine proxy refuses ${p.slice(12)}`, x.status === 403 || x.status === 404, String(x.status));
}
check('input', 'read-only Engine proxy serves /info (positive control)', (await req('GET', '/api/docker/info', { headers: AUTH })).status === 200);
const big = await req('PUT', '/api/files', { headers: { ...AUTH, 'Content-Length': String(6 * 1024 * 1024) }, raw: '{' }); // refused from the declared size; sending the body would race with the closed connection (EPIPE)
check('input', 'request body over 5 MB → 413', big.status === 413, String(big.status));
const e500 = await req('POST', '/api/actions/container.exec', { headers: AUTH, body: { args: { id: 'sec-no-such', cmd: 'true' } } });
check('input', 'errors carry a message, not a stack trace or source path', !/\bat \S+ \(|node:internal|apps\/server\//.test(e500.body), e500.body.slice(0, 160));

const failed = results.filter((r) => r.result === 'FAIL').length;
const summary = { tool: 'tests/e2e/security-check.ts', at: new Date().toISOString(), base: BASE.origin, total: results.length, passed: results.filter((r) => r.result === 'PASS').length, failed, skipped: results.filter((r) => r.result === 'SKIP').length,
  byArea: Object.fromEntries([...new Set(results.map((r) => r.area))].map((a) => [a, `${results.filter((r) => r.area === a && r.result === 'PASS').length}/${results.filter((r) => r.area === a).length}`])), results };
if (arg('out')) writeFileSync(arg('out'), JSON.stringify(summary, null, 2).replaceAll(TOKEN, '<token>'));
console.log(`\n${summary.passed}/${summary.total} passed${summary.skipped ? `, ${summary.skipped} skipped` : ''}`, summary.byArea);
process.exit(failed ? 1 : 0);
