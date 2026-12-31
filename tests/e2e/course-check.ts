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
    await page.goto(base + '/#/' + path);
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
  await visit('learn/course/05', '.course .run');
  check((await main.textContent())?.includes('ls: /none: No such file or directory') === true, 'table silently discarded stderr');
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
    document.execCommand = () => false;
  });
  const copy = page.locator('.course .cmd .copy').first();
  await copy.click();
  check(await copy.locator('.lucide-check').count() === 0 && (await page.locator('body').innerText()).includes('복사 실패'), 'failed copy was reported as success');
} finally {
  await browser.close();
}
if (errors.length) throw Error(errors.join('\n'));
console.log('Course regression passed');
