// Browser regression for a slow, failing or disconnected Engine (v0.3.1): what could not be read must not look like a value.
// Self-contained and FAKE only: fake Engine + a fault proxy + a DAC server, all in a temp dir. Never touches a real Docker.
// Usage: npm run build && node tests/e2e/fault-check.ts [--only first,later,logs,slow,hang,gone] [--port 7491]   (parts are independent: run them side by side on different ports)
import { chromium, type Page } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const arg = (k: string, d: string) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const port = +arg('port', '7491'); const only = arg('only', 'first,later,logs,slow,hang,gone').split(',');
const root = join(import.meta.dirname, '../..');
const tmp = mkdtempSync(join(tmpdir(), 'dac-fault-'));
const kids: ChildProcess[] = [];
process.on('exit', () => { kids.forEach((k) => k.kill()); rmSync(tmp, { recursive: true, force: true }); });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const until = async (f: () => unknown, ms: number) => { for (const t = Date.now(); Date.now() - t < ms; await sleep(100)) if (await f()) return true; return false; };
let failed = 0, passed = 0;
const check = (name: string, ok: unknown, detail = '') => { if (ok) passed++; else failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${!ok && detail ? `\n      ${detail}` : ''}`); };

// ── fault proxy in front of the fake Engine
const sinces: string[] = []; let hangStop = false;
let fail = false, slowVersion = false, freezeStats = false, cutLogs = false;
const logStreams = new Set<http.ServerResponse>();
const fakeSock = join(tmp, 'fake.sock'), sock = join(tmp, 'engine.sock');
kids.push(spawn(process.execPath, ['tests/fixtures/fake-engine.ts', fakeSock], { cwd: root, stdio: 'ignore' }));
const frame = (s: string) => { const b = Buffer.from(s), h = Buffer.alloc(8); h[0] = 1; h.writeUInt32BE(b.length, 4); return Buffer.concat([h, b]); };
http.createServer((q, r) => {
  const path = q.url!.split('?')[0];
  if (/\/version$/.test(path)) { if (slowVersion) return; }
  else if (fail) { r.writeHead(500, { 'Content-Type': 'application/json' }); return r.end('{"message":"injected failure"}'); }
  if (/\/containers\/[^/]+\/logs$/.test(path)) {
    if (cutLogs) return r.destroy();
    const since = new URL(q.url!, 'http://x').searchParams.get('since'); if (since) sinces.push(since); // like the Engine: only newer lines
    r.writeHead(200); r.flushHeaders(); if (!since) r.write(frame('log line A\n')); logStreams.add(r); r.on('close', () => logStreams.delete(r)); return;
  }
  if (hangStop && /\/stop$/.test(path)) return;
  if (freezeStats && /\/stats$/.test(path)) { r.writeHead(200); return r.flushHeaders(); }
  const u = http.request({ socketPath: fakeSock, method: q.method, path: q.url, headers: q.headers }, (x) => { r.writeHead(x.statusCode!, x.headers); x.pipe(r); });
  u.on('error', () => r.destroy()); q.pipe(u); r.on('close', () => u.destroy());
}).listen(sock);
await until(() => existsSync(fakeSock), 5000);

// a project with files: without a Compose file the Studio rightly refuses, and that would say nothing about the Engine
mkdirSync(join(tmp, 'ws/lab'), { recursive: true }); writeFileSync(join(tmp, 'ws/lab/compose.yaml'), 'services:\n  web:\n    image: nginx:alpine\n'); writeFileSync(join(tmp, 'ws/lab/Dockerfile'), 'FROM nginx:alpine\n');
const dac = spawn(process.execPath, ['apps/server/main.ts'], { cwd: root, stdio: 'ignore', env: { ...process.env, DAC_PORT: String(port), DAC_DOCKER_SOCK: sock, DAC_DATA_DIR: join(tmp, 'data'), DAC_DB: join(tmp, 'data/dac.db'), DAC_WORKSPACE: join(tmp, 'ws'), DOCKER_CONFIG: join(tmp, 'cfg') } });
kids.push(dac);
const base = `http://127.0.0.1:${port}`;
if (!await until(() => fetch(base).then(() => true, () => false), 10_000)) throw new Error('DAC did not start');
const token = readFileSync(join(tmp, 'data/token'), 'utf8').trim();
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
// Distinguish an asset delivery problem from the injected Docker failure.
ctx.on('requestfailed', r => {
  if (r.resourceType()==='script') console.error('script load', new URL(r.url()).pathname, r.failure()?.errorText);
});
ctx.on('response', r => {
  if (r.request().resourceType()==='script' && r.status()>=400) console.error('script HTTP', new URL(r.url()).pathname, r.status());
});
const login = await ctx.newPage(); await login.goto(`${base}/?token=${token}`); await login.waitForFunction(() => localStorage.getItem('dac.session')); await login.close();
// ready = the shell knows the Engine state and the page chunk is drawn; only then do the waits below measure DAC and not the load time
// "route>tab" opens a tab that has no address of its own
const openPage = async (at: string) => { const [r, tab] = at.split('>'); const p = await ctx.newPage(); await p.goto(`${base}/#/${r}`); await p.waitForSelector('.hs-engine'); await p.waitForSelector('.hn-main > *', { state: 'attached' }); if (tab) await p.locator('.tabs button', { hasText: tab }).first().click(); return p; };
const text = (p: Page) => p.evaluate(() => document.body.innerText);
const strip = (p: Page) => p.evaluate(() => (document.querySelector('.hoststrip') as HTMLElement | null)?.innerText ?? '');
const NOTICE = /새로 읽지 못했습니다|불러오지 못했습니다/;
const noticed = (p: Page, ms: number) => until(async () => NOTICE.test(await text(p)), ms);
const list = async () => { const p = await openPage('containers'); await until(async () => (await text(p)).includes('shop-db-1'), 5000); return p; };
/** One browser context per group: six open connections per host is a browser limit. */
const each = async (routes: string[], f: (r: string, p: Page) => Promise<void>) => {
  for (let n = 0; n < routes.length; n += 5) await Promise.all(routes.slice(n, n + 5).map(async (r) => { const p = await openPage(r); try { await f(r, p); } finally { await p.close(); } }));
};

// A transient lost route bundle should recover once, only on the first page.
if (only.includes('first')) {
  const boot = await ctx.newPage();
  let requests = 0;
  await boot.route(/\/assets\/Volumes-[^/]+\.js$/, r => ++requests === 1 ? r.abort('failed') : r.continue());
  await boot.goto(base + '/#/volumes');
  const visible = await boot.locator('.toolbar input').first().waitFor({timeout:12000}).then(()=>true,()=>false);
  check('lost initial page bundle → one automatic reload', visible && requests===2, String(requests));
  await boot.close();
}

// ── 1. the first read fails: an error is shown, and no text that would be a statement about Docker
if (only.includes('first')) {
fail = true;
const FALSE_CLAIMS: Record<string, RegExp> = {
  dashboard: /dangling 0개|사용자 정의 네트워크 0개/, containers: /컨테이너가 없습니다/, images: /이미지가 없습니다/, networks: /컨테이너가 없습니다/, volumes: /볼륨이 없습니다|사용 안 함/,
  monitoring: /0 \/ 0|\b0 B\b|0\.0%/, 'terminal/logs': /로그를 볼 컨테이너를 고르세요/, terminal: /실행 중인 컨테이너가 없습니다/, 'engine>보안 점검': /꺼짐|rootful|미사용/, 'engine>시스템 정리': /컨테이너 0개|네트워크 0개/,
  'build>빌드 캐시': /항목\s*0/, 'containers/shop-db-1/fs': /변경 없음/, 'architecture/real': /0 running/,
};
await each(Object.keys(FALSE_CLAIMS), async (r, p) => {
  const said = await noticed(p, 10_000); check(`first read fails → ${r} says so`, said, (await p.evaluate(() => (document.querySelector('.hn-main') as HTMLElement).innerText)).slice(0, 400));
  const t = await text(p); const m = FALSE_CLAIMS[r].exec(t);
  check(`first read fails → ${r} makes no false claim`, !m, `shown: ${m?.[0]}`);
  if (['containers', 'images', 'volumes'].includes(r)) check(`first read fails → ${r} filter counts are not 0`, !(await p.locator('.chip .pill').allInnerTexts()).some((x) => x === '0'));
});
fail = false;
}

// ── 2. a later read fails: the old data stays, marked as old; the mark goes away after recovery
if (only.includes('later')) {
const live = await list();
const others = await Promise.all(['monitoring', 'networks', 'volumes'].map(openPage));
await sleep(2500);
check('healthy Engine → no notice', !(await Promise.all([live, ...others].map(text))).some((t) => NOTICE.test(t)));
fail = true;
check('later read fails → containers says the data is old', await noticed(live, 8000));
check('later read fails → the last known rows stay', (await text(live)).includes('shop-db-1'));
check('later read fails → the notice gives the age of the data', /\d+초 전/.test(await live.evaluate(() => (document.querySelector('.read-notice') as HTMLElement | null)?.innerText ?? '')));
for (const [n, p] of others.entries()) check(`later read fails → ${['monitoring', 'networks', 'volumes'][n]} says so`, await noticed(p, 9000));
fail = false;
check('recovered → the notice is gone', await until(async () => !NOTICE.test(await text(live)), 8000));
await Promise.all([live, ...others].map((p) => p.close()));
}

// ── 3. log stream: cut, reconnect; stats: frozen
if (only.includes('logs')) {
const logs = await openPage('containers/shop-db-1/logs');
check('log stream opens', await until(async () => (await text(logs)).includes('log line A'), 5000));
freezeStats = true; const frozen = await openPage('containers/shop-db-1/stats'); const t0 = Date.now();
cutLogs = true; logStreams.forEach((r) => r.destroy());
check('log stream cut → "disconnected" is shown', await until(async () => /로그 연결이 끊겼습니다/.test(await text(logs)), 3000));
check('log stream cut → the lines received so far stay', (await text(logs)).includes('log line A'));
cutLogs = false;
check('log stream reconnects by itself', await until(() => logStreams.size > 0, 8000));
logStreams.forEach((r) => r.write(frame('log line B\n')));
check('lines after the reconnect are shown', await until(async () => (await text(logs)).includes('log line B'), 3000));
check('the reconnect asks only for newer lines', sinces.length > 0 && Math.abs(+sinces.at(-1)! - Date.now() / 1000) < 30, sinces.join());
check('lines from before the cut are not repeated', (await text(logs)).split('log line A').length === 2);
check('the disconnected mark is gone', !/로그 연결이 끊겼습니다/.test(await text(logs)));
check('frozen stats stream → says so', await noticed(frozen, Math.max(1000, 26_000 - (Date.now() - t0))));
await logs.close(); await frozen.close();
}

// ── 4. slow Engine: not "stopped", and the page the user is on stays
if (only.includes('slow')) {
const live = await list();
slowVersion = true;
check('slow Engine → the strip says "not responding"', await until(async () => /응답 지연/.test(await strip(live)), 18_000), await strip(live));
check('slow Engine → never called stopped, no "systemctl start" advice', !/Daemon 중지|실행 중이 아닙니다|systemctl start/.test(await text(live)), await strip(live));
check('slow Engine → the container list is still there', (await text(live)).includes('shop-db-1'));
// one rule on every screen: slow is not "no Docker"
await each(['registry', 'dockerfile/lab', 'templates/three-tier', 'compose/lab'], async (r, p) => {
  await until(async () => /응답 지연/.test(await strip(p)), 8000); await sleep(800);
  const t = await text(p); const off = await p.locator('.hn-main button:disabled').evaluateAll((bs) => bs.filter((b) => /필요/.test((b as HTMLElement).title) || /^(up|config 검증|docker build --check)$/.test((b as HTMLElement).innerText.trim())).map((b) => (b as HTMLElement).innerText));
  check(`slow Engine → ${r} does not say Docker is missing`, !/Docker(가| Engine이) 필요합니다/.test(t) && !off.length, off.join());
});
slowVersion = false;
check('Engine answers again → the strip says running', await until(async () => /Engine 실행 중/.test(await strip(live)), 18_000), await strip(live));
await live.close();
}

// ── an action the Engine never answers: the user is told where it stands and can cancel it
if (only.includes('hang')) {
const live = await list(); hangStop = true;
await live.locator('button[aria-label="shop-db-1 중지"]').click();
check('unanswered stop → "still running" is shown', await until(async () => /아직 끝나지 않았습니다/.test(await text(live)), 9000));
const h = await openPage('history'); await h.locator('td .badge', { hasText: 'running' }).first().click({ timeout: 5000 }).catch(() => {});
const dr = h.locator('.drawer');
await dr.locator('button', { hasText: '그만 기다리기' }).click({ timeout: 5000 }).catch(() => {});
check('cancel first says what it does and does not end', await until(async () => /Engine은 이미 받은 요청을 끝까지 처리할 수 있습니다/.test(await dr.innerText().catch(() => '')), 3000));
check('… and nothing is cancelled before the user confirms', (await h.locator('td .badge', { hasText: 'running' }).count()) > 0);
// a message that disappears after some seconds: watch for it from the click on, not after the slower History refresh
const told = until(async () => /끝까지 처리할 수 있습니다/.test(await text(live)), 9000);
await dr.locator('button', { hasText: '네, 그만 기다리기' }).click({ timeout: 5000 }).catch(() => {});
check('the page that started it says so too', await told);
check('unanswered stop → cancel from History ends it as cancelled', await until(async () => (await h.locator('td .badge', { hasText: 'cancelled' }).count()) > 0, 9000));
check('afterwards the drawer says the result is unknown and links to the real state', await until(async () => /결과 미확인/.test(await dr.innerText().catch(() => '')), 3000) && (await dr.locator('a[href="#/containers"]').count()) === 1);
check('History marks the row as result unknown', await until(async () => /결과 미확인/.test(await h.locator('table').innerText()), 6000));
hangStop = false; await h.close(); await live.close();
}

// ── 5. DAC itself is gone: the strip must not keep saying "running"
if (only.includes('gone')) {
const live = await list();
dac.kill();
check('DAC server gone → the strip says the status is unknown', await until(async () => /상태 확인 실패/.test(await strip(live)), 14_000), await strip(live));
check('DAC server gone → the page says its data is old', await noticed(live, 6000));
}

await browser.close();
console.log(`\n${passed}/${passed + failed} passed (fake Engine, not a real-Engine result)`);
process.exit(failed ? 1 : 0);
