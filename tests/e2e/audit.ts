// Visual audit (27.3): screenshots per route × theme × width × lang + automatic layout checks.
// Usage: node tests/e2e/audit.ts [--routes dashboard,install] [--widths 1440] [--themes light,dark] [--langs ko] [--out dir]
import { chromium } from '@playwright/test';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';

const arg = (k: string, d: string) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const ALL = 'dashboard,install/check,install/apt,install/manage,install/methods,easy,architecture,containers,images,networks,volumes,registry,dockerfile,build,compose,templates,terminal,monitoring,troubleshooting,engine,learn,history,settings,trust,about';
const routes = arg('routes', ALL).split(',');
const widths = arg('widths', '1920,1440,1366,1280').split(',').map(Number);
const themes = arg('themes', 'light,dark').split(',');
const langs = arg('langs', 'ko').split(',');
const out = arg('out', 'tests/e2e/screens');
const base = arg('base', `http://127.0.0.1:${process.env.DAC_PORT || 8002}`);
const token = readFileSync(join(process.env.XDG_DATA_HOME || join(homedir(), '.local/share'), 'dac/token'), 'utf8').trim();
mkdirSync(out, { recursive: true });

// Runs in the page: find overlapping/overflowing text, 1–2 char line wraps, clipped tables.
const CHECK = () => {
  const issues: string[] = [];
  const desc = (el: Element) => (el.tagName.toLowerCase() + (el.className && typeof el.className === 'string' ? '.' + el.className.split(' ')[0] : '') + ' "' + (el.textContent ?? '').trim().slice(0, 30) + '"');
  for (const el of Array.from(document.querySelectorAll('.hn-main h1, .hn-main h2, .hn-main h3, .hn-main b, .hn-main .btn, .hn-main .badge, .hn-main td, .hn-main label, .hn-main p, .hn-main span, .hn-nav a'))) {
    const he = el as HTMLElement;
    if (!he.offsetParent || !he.textContent?.trim()) continue;
    const cs = getComputedStyle(he);
    // text overflowing its own box without ellipsis
    if (he.scrollWidth > he.clientWidth + 2 && cs.overflow === 'visible' && cs.textOverflow !== 'ellipsis' && cs.display !== 'inline' && !he.closest('.table-wrap,.cmd,.log,pre,.tabs,.status-chips,.cm-editor,svg')) issues.push('overflow: ' + desc(el));
    // one-or-two-character line wrap (Korean keep-all failure)
    if (cs.display !== 'inline' && el.children.length === 0) {
      // count rendered line boxes of the text itself (element height lies for table cells and fixed-height buttons)
      const r = document.createRange(); r.selectNodeContents(he); const lines = new Set(Array.from(r.getClientRects()).filter((x) => x.width > 0).map((x) => Math.round(x.top))).size;
      const len = (he.textContent ?? '').trim().length;
      if (lines >= 2 && len / lines < 3 && len > 2) issues.push('char-wrap: ' + desc(el));
    }
  }
  // element sticking out of its card
  for (const card of Array.from(document.querySelectorAll('.hn-main .card'))) {
    const r = card.getBoundingClientRect();
    for (const c of Array.from(card.querySelectorAll('button, .badge, h3, input, select'))) {
      const cr = c.getBoundingClientRect();
      if (cr.width && cr.right > r.right + 1 && !c.closest('.table-wrap,.cmd,.log,.tabs,.scene,.cm-editor')) issues.push('out-of-card: ' + desc(c));
    }
  }
  if (document.documentElement.scrollWidth > innerWidth + 1) issues.push('page horizontal scroll');
  const main = document.querySelector('.hn-main'); if (main && main.scrollWidth > main.clientWidth + 1) issues.push('main horizontal scroll');
  return issues;
};

const browser = await chromium.launch();
const report: Record<string, { issues: string[]; console: string[] }> = {};
for (const lang of langs) for (const theme of themes) for (const w of widths) {
  const ctx = await browser.newContext({ viewport: { width: w, height: w >= 1920 ? 1080 : w >= 1440 ? 900 : w >= 1366 ? 768 : 800 }, colorScheme: theme as 'light' | 'dark' });
  await ctx.addInitScript(([l]) => { localStorage.setItem('dac.lang', l); localStorage.setItem('dac.theme', 'system'); }, [lang]);
  const page = await ctx.newPage();
  const consoleMsgs: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') consoleMsgs.push(m.text()); });
  page.on('pageerror', (e) => consoleMsgs.push('pageerror: ' + e.message));
  await page.goto(`${base}/?token=${token}`);
  for (const r of routes) {
    consoleMsgs.length = 0;
    await page.goto(`${base}/#/${r}`); await page.waitForTimeout(r.startsWith('install/check') ? 6000 : 1600);
    const issues = await page.evaluate(CHECK);
    if (await page.locator('.signin').count()) issues.push('not signed in: this is the sign-in notice, not the page');
    const key = `${r.replace(/\//g, '_')}-${lang}-${theme}-${w}`;
    await page.screenshot({ path: join(out, key + '.png'), fullPage: false });
    report[key] = { issues: [...new Set(issues)], console: consoleMsgs.filter((m) => !/Failed to load resource.*(401|403|404|409|502|503)/.test(m)) };
    const n = report[key].issues.length + report[key].console.length;
    console.log(`${n ? '✗' : '✓'} ${key}${n ? '  ' + [...report[key].issues, ...report[key].console].slice(0, 6).join(' | ') : ''}`);
  }
  await ctx.close();
}
await browser.close();
writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 2));
const bad = Object.values(report).filter((r) => r.issues.length || r.console.length).length;
console.log(`\n${Object.keys(report).length} screens, ${bad} with issues → ${out}/report.json`);
process.exitCode = bad ? 1 : 0;
