// What the screen audit does not measure (v0.3.1, stage 2): text size inside the topology, whether row buttons are really reachable,
// and the contrast of text drawn in diagrams — with 60 containers and long names. FAKE Engine only, everything in a temp dir.
// Usage: npm run build && node tests/e2e/layout-check.ts [--only topology,buttons,contrast] [--port 7511] [--out dir]
import { chromium, type Page } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const arg = (k: string, d: string) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const port = +arg('port', '7511'), only = arg('only', 'topology,buttons,contrast').split(','), shots = arg('out', '');
const root = join(import.meta.dirname, '../..'), tmp = mkdtempSync(join(tmpdir(), 'dac-layout-'));
const kids: ChildProcess[] = [];
process.on('exit', () => { kids.forEach((k) => k.kill()); rmSync(tmp, { recursive: true, force: true }); });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const until = async (f: () => unknown, ms: number) => { for (const t = Date.now(); Date.now() - t < ms; await sleep(100)) if (await f()) return true; return false; };
let failed = 0, passed = 0;
const check = (name: string, ok: unknown, detail = '') => { if (ok) passed++; else failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${!ok && detail ? `\n      ${detail}` : ''}`); };

// ── the fake Engine plus many containers: 60 without a project, and a 10-service project whose services name each other
const fakeSock = join(tmp, 'fake.sock'), sock = join(tmp, 'engine.sock');
kids.push(spawn(process.execPath, ['tests/fixtures/fake-engine.ts', fakeSock], { cwd: root, stdio: 'ignore' }));
const LONG = 'training-class-advanced-backend-service';
const extra = [...Array.from({ length: 60 }, (_, i) => ({ name: `${LONG}-${i}`, net: i % 3 ? 'bridge' : 'shop_back', svc: '', env: [] as string[] })),
  ...Array.from({ length: 10 }, (_, i) => ({ name: `mall-svc${i}-1`, net: 'mall_net', svc: `svc${i}`, env: i < 9 ? [`NEXT_HOST=svc${i + 1}:8080`] : [] }))].map((c, i) => ({ ...c, id: (i + 1000).toString(16).padStart(64, 'e') }));
const get = (path: string) => new Promise<any>((r) => http.get({ socketPath: fakeSock, path }, (x) => { let s = ''; x.on('data', (d) => (s += d)); x.on('end', () => r(JSON.parse(s))); }));
const labels = (c: (typeof extra)[0]): Record<string, string> => (c.svc ? { 'com.docker.compose.project': 'mall', 'com.docker.compose.service': c.svc, 'com.docker.compose.container-number': '1' } : {});
http.createServer(async (q, r) => {
  const [p, qs = ''] = q.url!.split('?'), path = p.replace(/^\/v[\d.]+/, ''), out = (o: unknown) => { r.writeHead(200, { 'Content-Type': 'application/json' }); r.end(JSON.stringify(o)); };
  if (path === '/containers/json' && !qs.includes('filters')) { const b = await get(q.url!); return out([...b, ...extra.map((c) => ({ ...b[0], Id: c.id, Names: ['/' + c.name], Image: `registry.example.internal:5000/team/${LONG}:2026.12`, Labels: labels(c) }))]); }
  if (path === '/networks') { const b = await get(q.url!); return out([...b, { ...b[3], Name: 'mall_net', Labels: { 'com.docker.compose.project': 'mall' } }, ...extra.slice(0, 8).map((c) => ({ ...b[3], Id: c.id, Name: c.name + '_net' }))]); }
  if (path === '/volumes') { const b = await get(q.url!); return out({ ...b, Volumes: [...b.Volumes, ...extra.slice(0, 8).map((c) => ({ ...b.Volumes[0], Name: c.name + '_data' }))] }); }
  if (path === '/images/json') { const b = await get(q.url!); return out([...b, ...extra.slice(0, 8).map((c) => ({ ...b[0], Id: 'sha256:' + c.id, RepoTags: [`registry.example.internal:5000/team/${c.name}:2026.12`] }))]); }
  const c = extra.find((x) => path === `/containers/${x.id}/json`);
  if (c) { const b = await get('/containers/dac-web/json'); return out({ ...b, Id: c.id, Name: '/' + c.name, Config: { ...b.Config, Env: c.env, Labels: labels(c), ExposedPorts: { '8080/tcp': {} } }, NetworkSettings: { ...b.NetworkSettings, Networks: { [c.net]: { IPAddress: '172.20.0.9', DNSNames: [c.svc || c.name] } } } }); }
  const u = http.request({ socketPath: fakeSock, method: q.method, path: q.url, headers: q.headers }, (x) => { r.writeHead(x.statusCode!, x.headers); x.pipe(r); });
  u.on('error', () => r.destroy()); q.pipe(u);
}).listen(sock);
await until(() => existsSync(fakeSock), 5000);
mkdirSync(join(tmp, 'ws')); cpSync(join(root, 'templates/three-tier'), join(tmp, 'ws/lab'), { recursive: true });
kids.push(spawn(process.execPath, ['apps/server/main.ts'], { cwd: root, stdio: 'ignore', env: { ...process.env, DAC_PORT: String(port), DAC_DOCKER_SOCK: sock, DAC_DATA_DIR: join(tmp, 'data'), DAC_DB: join(tmp, 'data/dac.db'), DAC_WORKSPACE: join(tmp, 'ws'), DOCKER_CONFIG: join(tmp, 'cfg'), DAC_OPEN_BROWSER: '0' } }));
const base = `http://127.0.0.1:${port}`;
if (!await until(() => fetch(base).then(() => true, () => false), 10_000)) throw new Error('DAC did not start');
const token = readFileSync(join(tmp, 'data/token'), 'utf8').trim();
const browser = await chromium.launch();
const context = async (width: number, theme = 'light') => { const c = await browser.newContext({ viewport: { width, height: 800 }, colorScheme: theme as 'light' }); await c.addInitScript((t) => localStorage.setItem('dac.theme', t), theme); const p = await c.newPage(); await p.goto(`${base}/?token=${token}`); await p.waitForSelector('.hs-engine'); return p; };
const open = async (p: Page, route: string, ready: string) => { await p.goto(`${base}/#/${route}`); await p.waitForSelector(ready, { timeout: 10_000 }).catch(() => {}); await sleep(500); };
const shot = async (p: Page, n: string, full = false) => { if (shots) { mkdirSync(shots, { recursive: true }); await p.screenshot({ path: join(shots, n + '.png'), fullPage: full }); } };

if (only.includes('topology')) for (const w of [1024, 1280]) {
  const p = await context(w); await open(p, 'architecture/real', 'svg[aria-label^="토폴로지"] text'); await sleep(800);
  const r = await p.evaluate(() => [...document.querySelectorAll<SVGSVGElement>('svg[aria-label^="토폴로지"]')].map((s) => {
    const scale = s.getBoundingClientRect().width / s.viewBox.baseVal.width, box = s.parentElement!, names = s.getAttribute('role') === 'img' ? [] : [...s.querySelectorAll('a, [role=link]')] /* an img hides its links from screen readers */;
    return { label: s.getAttribute('aria-label')!, px: Math.min(...[...s.querySelectorAll('text')].map((t) => parseFloat(getComputedStyle(t).fontSize) * scale)), wide: box.scrollWidth > box.clientWidth + 1, focusable: box.tabIndex === 0, links: names.length, h: s.getBoundingClientRect().height, sw: box.scrollWidth / box.clientWidth };
  }));
  for (const x of r) check(`${w}: ${x.label} text ≥ 11 px`, x.px >= 11, `${x.px.toFixed(1)} px`);
  for (const x of r.filter((y) => y.wide)) check(`${w}: ${x.label} scrolls sideways by keyboard, at most 4 screens wide`, x.focusable && x.sw <= 4, `focusable ${x.focusable}, ${x.sw.toFixed(1)} screens`);
  check(`${w}: every container in the drawing is a link (keyboard, screen reader)`, r.reduce((n, x) => n + x.links, 0) === 73, String(r.reduce((n, x) => n + x.links, 0)));
  if (shots) { await p.setViewportSize({ width: w, height: 2600 }); await sleep(400); } await shot(p, `topology-${w}`); await p.context().close();
}

if (only.includes('buttons')) await Promise.all([1024, 1280, 1440].map(async (w) => {
  const p = await context(w);
  for (const route of ['containers', 'images', 'networks>목록', 'volumes', 'install/manage']) {
    const [r, tab] = route.split('>'); await open(p, r, '.hn-main'); if (tab) await p.locator('.tabs button', { hasText: tab }).click();
    await p.waitForSelector('.hn-main table.t td.actions button', { timeout: 8000 }).catch(() => {}); await sleep(300);
    const n = await p.locator('.hn-main table.t td.actions button').count();
    const bad = await p.evaluate(() => [...document.querySelectorAll<HTMLElement>('.hn-main table.t td.actions')].slice(0, 12).flatMap((td) => [...td.querySelectorAll('button')].flatMap((b) => {
      b.scrollIntoView({ block: 'center', inline: 'nearest' }); const t = b.closest('table')!.parentElement!; t.scrollLeft = 0;
      const r = b.getBoundingClientRect(), at = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      return at && (b === at || b.contains(at)) ? [] : [b.getAttribute('aria-label') || b.innerText];
    })));
    check(`${w}: ${route} — every row button can be clicked without scrolling sideways (${n})`, n && !bad.length, bad.slice(0, 4).join(', '));
    if (w === 1024) await shot(p, `buttons-${r.replace('/', '-')}-${w}`);
  }
  await p.context().close();
}));

if (only.includes('contrast')) await Promise.all(['light', 'dark'].map(async (theme) => {
  const p = await context(1280, theme);
  for (const route of ['templates/three-tier', 'architecture', 'architecture/real', 'compose/lab', 'containers/dac-web', 'containers/shop-db-1', 'networks', 'monitoring', 'learn']) {
    await open(p, route, '.hn-main svg text');
    const bad = await p.evaluate(() => {
      const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!; cv.canvas.width = cv.canvas.height = 1;
      const rgba = (c: string) => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); const d = cv.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
      const over = (a: number[], b: number[]) => [0, 1, 2].map((i) => a[i] * a[3] + b[i] * (1 - a[3])).concat(1);
      const lum = (c: number[]) => { const f = c.slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]; };
      return [...document.querySelectorAll<SVGTextElement>('.hn-main svg text')].flatMap((t) => {
        if (!t.textContent!.trim()) return [];
        t.scrollIntoView({ block: 'center', inline: 'center' }); const r = t.getBoundingClientRect(); if (!r.width) return [];
        const s = getComputedStyle(t); let o = 1; for (let e: Element | null = t; e; e = e.parentElement) o *= +getComputedStyle(e).opacity; if (o < 0.95) return []; // dimmed on purpose (animation step)
        const stack = document.elementsFromPoint(r.x + r.width / 2, r.y + r.height / 2).filter((e) => !(e instanceof SVGTextContentElement));
        let bg = rgba(getComputedStyle(document.body).backgroundColor);
        for (const e of stack.reverse()) { const c = getComputedStyle(e); const col = e instanceof SVGGeometryElement ? (c.fill === 'none' ? null : c.fill) : e instanceof SVGElement ? null : c.backgroundColor; if (col) { const v = rgba(col); if (e instanceof SVGElement) v[3] *= +c.fillOpacity * +c.opacity; bg = over(v, bg); } }
        const a = lum(over(rgba(s.fill), bg)), b = lum(bg), ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05), px = parseFloat(s.fontSize);
        return ratio < (px >= 24 || (px >= 18.66 && +s.fontWeight >= 700) ? 3 : 4.5) ? [`"${t.textContent!.trim().slice(0, 24)}" ${ratio.toFixed(1)}`] : [];
      });
    });
    check(`${theme}: ${route} — diagram text contrast ≥ 4.5`, !bad.length, [...new Set(bad)].slice(0, 6).join(' · '));
    if (theme === 'dark') await shot(p, `contrast-${route.replace('/', '-')}-dark`);
  }
  await p.context().close();
}));
await browser.close();
console.log(`\n${passed}/${passed + failed} passed (fake Engine, not a real-Engine result)`);
process.exit(failed ? 1 : 0);
