// Run against npm run mock, never execute a lesson command.
import { chromium } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const base = 'http://127.0.0.1:7481';
const token = readFileSync(join(process.env.XDG_DATA_HOME || join(homedir(), '.local/share'), 'dac/token'), 'utf8').trim();
const browser = await chromium.launch();
const errors: string[] = [];
const check = (ok: boolean, why: string) => { if (!ok) errors.push(why); };
try {
  const page = await browser.newPage({ permissions: ['clipboard-read', 'clipboard-write'] });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(base + '/?token=' + token);
  const visit = async (path: string, sel: string) => {
    await page.evaluate(path => { location.hash = '#/' + path; }, path);
    await page.locator(sel).first().waitFor();
  };
  let created = true;
  await page.route('**/api/docker/containers/dac-web/json', async (route) => {
    const response = await route.fetch(), c = await response.json();
    Object.assign(c.State, { Running: !created, Status: created ? 'created' : 'running', ExitCode: 0 });
    c.NetworkSettings.Ports = created ? {} : {
      '53/udp': [{ HostIp: '127.0.0.1', HostPort: '15553' }],
      '80/tcp': [{ HostIp: '192.0.2.1', HostPort: '18080' }, { HostIp: '127.0.0.1', HostPort: '18081' }],
    };
    await route.fulfill({ response, json: c });
  });
  const main = page.locator('.hn-main');
  await visit('containers/dac-web', 'text=Exit Code');
  check(!(await main.innerText()).includes('정상 종료'), 'created was treated as exit 0');
  created = false;
  await page.reload();
  await page.getByText('HTTP 확인', { exact: true }).first().waitFor();
  check(await main.locator('a[href^="http://127.0.0.1:"]').evaluateAll(as => as.map(a => a.getAttribute('href')).join() === 'http://127.0.0.1:18081'), 'HTTP link for UDP or another IP');
  check(await page.locator('.scene animate,.scene .flow').count() === 0, 'paused scene keeps animating');
  await visit('learn/course/05', '.course .run');
  check((await main.textContent())?.includes('ls: /none: No such file or directory') === true, 'table silently discarded stderr');
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
    document.execCommand = () => false;
  });
  const copy = page.locator('.course .cmd .copy').first();
  await copy.click();
  check(await copy.locator('.lucide-check').count() === 0 && (await page.locator('body').innerText()).includes('복사 실패'), 'failed copy was reported as success');
  await page.reload(); // restore the real clipboard
  await page.locator('#study').waitFor().catch(async e => { console.error('study load failed', new URL(page.url()).hash.split('=')[0], errors.length, await page.locator('.hn-main > *').evaluateAll(es => es.map(el => el.className))); throw e; });
  await page.locator('#study nav button').first().press('Enter');
  check(await page.locator('.run:focus').count() === 1, 'keyboard jump did not focus the command');
  const result = page.locator('.run:focus .run-out summary');
  await result.press('Space');
  check(await page.locator('.run:has(:focus) .run-out details[open]').count() === 1, 'keyboard reveal');
  await page.locator('.run:has(:focus) .next-run').press('Enter');
  check(await page.locator('#run-slow:focus').count() === 1, 'next comparison');
  const full = page.getByRole('button', { name: '크게 보기', exact: true });
  await full.click();
  await page.waitForSelector('.scene:fullscreen:focus');
  const step = page.locator('.scene .caption .pill');
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction(() => document.querySelector('.scene .caption .pill')?.textContent?.startsWith('2/'));
  await page.keyboard.press('ArrowLeft');
  await page.waitForFunction(() => document.querySelector('.scene .caption .pill')?.textContent?.startsWith('1/'));
  await page.keyboard.press('End');
  await page.waitForFunction(() => { const [a, b] = document.querySelector('.scene .caption .pill')!.textContent!.split('/'); return a === b; });
  await page.keyboard.press('Home');
  await page.waitForFunction(() => document.querySelector('.scene .caption .pill')?.textContent?.startsWith('1/'));
  await page.keyboard.press('Space');
  await page.locator('.scene button[aria-label="일시정지"]').waitFor();
  await page.keyboard.press('Space');
  await page.getByRole('button', { name: '끝내기', exact: true }).click();
  await full.waitFor();
  check((await step.innerText()).startsWith('1/'), 'fullscreen lost the selected step');

  await visit('learn/course/14', '.course .faults');
  check(await page.locator('#run-s-dep').count() === 1, 'duplicate comparison step in the fault list');
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.evaluate(() => {
    document.documentElement.style.zoom = '2';
    document.querySelectorAll<HTMLDetailsElement>('.course details').forEach(el => el.open = true);
  });
  const zoomed = await page.locator('.hn-main,.course,.course .card,.course .cmd').evaluateAll(es => es.filter(e => e.scrollWidth > e.clientWidth + 2).map(e => e.className));
  check(!zoomed.length, '200% zoom overflow ' + zoomed);
  await page.evaluate(() => document.documentElement.style.zoom = '');
  await visit('learn/course/11', '#run-env');
  const linkLines = await page.locator('.guide-line a').evaluate(a => a.clientHeight / parseFloat(getComputedStyle(a).lineHeight));
  check(linkLines < 1.5, 'Compose Studio link wraps its arrow onto a line alone');
  if (errors.length) throw Error(errors.join('\n'));

  let screens = 0, copies = 0;
  page.on('request', request => {
    const path = new URL(request.url()).pathname;
    if (['/api/content/learn', '/api/content/references', '/api/easy'].includes(path)) {
      errors.push('unit fetched a full catalog ' + path);
    }
  });
  for (const design of ['classic', 'ember', 'dense', 'arena']) for (const theme of ['light', 'dark'] as const) {
    await page.evaluate(({ design, theme }) => {
      localStorage.setItem('dac.design', design); localStorage.setItem('dac.theme', theme);
    }, { design, theme });
    await page.emulateMedia({ colorScheme: theme });
    await page.reload();
    await page.locator('#study').waitFor().catch(async e => { console.error('study load failed', new URL(page.url()).hash.split('=')[0], errors.length, await page.locator('.hn-main > *').evaluateAll(es => es.map(el => el.className))); throw e; });
    const look = await page.evaluate(() => document.documentElement.dataset);
    check((look.skin || look.design) === design && look.theme === theme, JSON.stringify(look));
    for (let i = 1; i <= 17; i++) {
      const no = String(i).padStart(2, '0');
      await visit('learn/course/' + no, '.course .page-head .course-no:text-is("PART 0' + (i <= 4 ? 1 : i <= 10 ? 2 : 3) + ' · ' + no + '")');
      const key = design + '-' + theme + '-' + no;
      await page.evaluate(() => document.fonts.ready.then(() => true));
      const refs = page.locator('.course .more details');
      const count = Number((await refs.locator('summary').textContent())?.match(/(\d+)개/)?.[1]);
      check(count > 0 && await refs.locator('a[href^="https://"]').count() === count, key + ' missing reference links');
      check(await page.locator('.coach[open]').count() === 0, key + ' answer exposed');
      const jumps = await page.locator('#study nav button').evaluateAll(bs => bs.map(b => {
        (b as HTMLButtonElement).click();
        return document.activeElement?.classList.contains('run') && document.activeElement.getBoundingClientRect().height > 0;
      }));
      check(jumps.length >= 2 && jumps.every(Boolean), key + ' lost comparison target');
      await page.evaluate(() => {
        document.querySelectorAll<HTMLButtonElement>('.try button[aria-expanded="false"]').forEach(x => x.click());
        document.querySelectorAll<HTMLDetailsElement>('.course details').forEach(x => x.open = true);
      });
      if (design === 'classic' && theme === 'light') {
        const saved = JSON.parse(readFileSync(join(import.meta.dirname, '../../content/course/results', no + '.json'), 'utf8'));
        const expected = new Set(Object.values<any>(saved.examples).filter(e => e.kind !== 'module').map(e => e.cmd));
        const copied = new Set<string>();
        for (const b of await page.locator('.course .cmd .copy').all()) {
          await b.click();
          const actual = await page.evaluate(() => navigator.clipboard.readText());
          const id = await b.evaluate(el => el.closest('[data-example]')?.getAttribute('data-example'));
          check(!!id && saved.examples[id].cmd === actual, no + ' copied different text');
          copied.add(actual); copies++;
        }
        check(copied.size === expected.size, no + ' missed commands');
        const buttons = page.locator('.shell-copy button');
        if (await buttons.count()) {
          await buttons.first().click();
          const actual = await page.evaluate(() => navigator.clipboard.readText());
          check(actual.startsWith('(\n') && actual.endsWith('\n)') && expected.has(actual.slice(2, -2)), no + ' shell wrapper');
        }
      }
      for (const width of [1440, 360]) {
        await page.setViewportSize({ width, height: 800 });
        const issues = await page.evaluate(() => {
          const nodes = document.querySelectorAll<HTMLElement>('.hn-main,.course,.course .card,.course .card-b,.course .cmd,.course .run,.course .guide-line,.course .parts dd,.course .btn,.course .caption');
          return [...nodes].filter(e => e.clientWidth && e.scrollWidth > e.clientWidth + 2)
            .map(e => e.className + ' ' + (e.textContent ?? '').trim().slice(0, 14));
        });
        check(!issues.length, key + '-' + width + ' overflow ' + issues.join(', '));
        screens++;
      }
    }
    console.log(design, theme, screens, 'screens,', copies, 'raw copies,', errors.length, 'issues');
  }
} finally {
  await browser.close();
}
if (errors.length) throw Error(errors.join('\n'));
console.log('Course regression passed');
