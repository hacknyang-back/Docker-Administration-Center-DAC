// Ubuntu, isolated data directories. Usage: node tests/e2e/class-bench.ts <built-v0.5> <built-depth> <built-candidate>
// --soak runs on the selected real local Engine, read-only. No Docker resources created.
import { chromium } from '@playwright/test';
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, readlinkSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { once } from 'node:events';

const args = process.argv.slice(2), soak = args[0] === '--soak';
if ((!soak && args.length !== 3) || (soak && process.env.DAC_DOCKER_SOCK)) throw Error('Use three builds or --soak on a dedicated Engine');
const hz = +execFileSync('getconf', ['CLK_TCK'], {encoding:'utf8'});
const text = (f:string) => readFileSync(f, 'utf8');
function resources(server: number) {
  const ids = new Set([process.pid]);
  const ps = execFileSync('ps',['-eo','pid=,ppid='],{encoding:'utf8'}).trim().split('\n').map(l => l.trim().split(/\s+/).map(Number));
  for (let n = 0; n !== ids.size;) { n = ids.size; for (const [pid, ppid] of ps) if (ids.has(ppid)) ids.add(pid); }
  let rss = 0, ticks = 0, disk = 0;
  for (const pid of ids) {
    if (pid === process.pid) continue;
    try {
      const dir = '/proc/' + pid, stat = text(dir + '/stat').split(') ')[1].split(' ');
      ticks += +stat[11] + +stat[12] + +stat[13] + +stat[14];
      rss += Number(text(dir + '/status').match(/VmRSS:\s+(\d+)/)?.[1] || 0);
      for (const m of text(dir + '/io').matchAll(/^(?:read|write)_bytes: (\d+)/gm)) disk += Number(m[1]);
    } catch { /* exited */ }
  }
  const path = '/proc/' + server + '/fd', fds = readdirSync(path);
  const sockets = fds.filter(f => { try { return readlinkSync(join(path,f)).startsWith('socket:'); } catch { return false; } });
  return { at: Date.now(), rssMiB: Math.round(rss/1024), ticks, disk, fd: fds.length, sockets: sockets.length };
}
type Stats = ReturnType<typeof resources>;
const cpu = (a: Stats,b: Stats) => Math.round((b.ticks-a.ticks)*100000/hz/(b.at-a.at));
const port = Number(process.env.DAC_PORT || 7548);
const base = 'http://127.0.0.1:' + port;
const stop = async (p?: ChildProcess) => {
  if (!p?.pid || p.exitCode !== null || p.signalCode !== null) return;
  const closed = once(p,'exit');
  p.kill('SIGTERM');
  await closed;
};
async function trial(cwd: string, version: number, round: number) {
  const dir = mkdtempSync(join(tmpdir(),'dac-lesson-bench-')), socket = join(dir,'engine.sock');
  const env = { ...process.env, DAC_PORT: String(port), DAC_DATA_DIR: dir, DAC_WORKSPACE: join(dir,'ws'), DAC_OPEN_BROWSER:'0', ...(!soak ? {DAC_DOCKER_SOCK:socket} : {}) };
  let server: ChildProcess | undefined, fake: ChildProcess | undefined;
  const browser = await chromium.launch();
  try {
    if (!soak) {
      fake = spawn(process.execPath, ['tests/fixtures/fake-engine.ts',socket], {stdio:'ignore'});
      for (let n=0; n<100 && !existsSync(socket); n++) await sleep(50);
      if (!existsSync(socket)) throw Error('fixture unavailable');
    }
    server = spawn(process.execPath,['apps/server/main.ts'], {cwd,env,stdio:['ignore','ignore','inherit']});
    const pid = server.pid!;
    for (let n=0; n<100 && !await fetch(base).then(r => r.ok, () => false); n++) await sleep(50);
    if (server.exitCode !== null || !existsSync(join(dir,'token'))) throw Error('server unavailable');
    const page = await browser.newPage({viewport:{width:1366,height:768},colorScheme:'light'});
    page.setDefaultTimeout(10000);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Performance.enable'); await cdp.send('Network.enable');
    let requests=0, bytes=0, errors=0, observations=0;
    page.on('pageerror',()=>errors++);
    page.on('request', r => { requests++; if (r.url().endsWith('/compose/observe')) observations++; });
    cdp.on('Network.loadingFinished', e => bytes+=e.encodedDataLength);
    const started = Date.now();
    await page.goto(base + '/?token=' + text(join(dir,'token')).trim());
    await page.locator('.kpis > button').first().waitFor();
    const first = Date.now()-started, click = Date.now();
    await page.locator('.kpis > button').first().click();
    const ready = async () => {
      await page.locator('.toolbar input').first().waitFor();
      await page.locator('table .skel').first().waitFor({state:'detached'});
      if (!soak) await page.locator('.cell-name a').first().waitFor();
    };
    await ready();
    const action = Date.now()-click;
    const before = resources(pid);
    await sleep(4000);
    const idle = resources(pid), times:number[] = [];
    const run = async (no:number) => {
      const start = Date.now();
      await page.evaluate(n => location.hash = '#/learn/course/' + n,String(no).padStart(2,'0'));
      await page.locator('.measured').waitFor();
      const mid = Date.now();
      if (soak) {
        await page.locator('#study nav button').first().click();
        await page.locator('.coach summary').click();
        await page.locator('.coach[open]').waitFor();
      }
      const back = Date.now();
      await page.evaluate(() => location.hash = '#/containers');
      await ready();
      const transitions = [mid-start,Date.now()-back];
      times.push(...transitions);
      return transitions;
    };
    const sample = async () => {
      const m = (await cdp.send('Performance.getMetrics')).metrics;
      const metric = (name:string) => m.find(x=>x.name===name)?.value || 0;
      return {...resources(pid), requests,bytes,errors,observations,heapMiB:Math.round(metric('JSHeapUsedSize')/1048576), taskMs:Math.round(metric('TaskDuration')*1000)};
    };
    if (soak) {
      const t0 = Date.now();
      for(let n=0; ; n++) {
        const transitions = await run(n%17+1);
        const elapsed = Date.now()-t0;
        console.log(JSON.stringify({n,elapsed,transitions,...await sample()}));
        if (elapsed >= 3600000 && n >= 100) break;
        await sleep(Math.max(0,t0+(n+1)*15000-Date.now()));
      }
    } else {
      for (let n=1;n<=6;n++) await run(n);
    }
    const last = await sample();
    console.log(JSON.stringify({version,round,first,action,times,idleCPU:cpu(before,idle),activeCPU:cpu(idle,last),io:last.disk-before.disk,...last}));
    if (errors || observations || (soak && times.length<200)) throw Error('Unexpected page error, collection or missing transition');
  } finally { await browser.close(); await stop(server); await stop(fake); rmSync(dir,{recursive:true,force:true}); }
}
if (soak) await trial(process.cwd(),2,0);
else for (let i=0;i<6;i++) for (let j=0;j<3;j++) {
  const k=(i+j)%3; await trial(resolve(args[k]),k,i);
}
