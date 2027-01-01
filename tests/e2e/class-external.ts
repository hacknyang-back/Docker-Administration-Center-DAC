// Run on an otherwise idle, dedicated local Engine, with busybox already present.
// node tests/e2e/class-external.ts --dedicated <built-v0.5> <built-depth> <built-candidate>
import { chromium, type Page } from '@playwright/test';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { strict as assert } from 'node:assert';
import { setTimeout as sleep } from 'node:timers/promises';

const [flag, ...builds] = process.argv.slice(2);
if (flag!=='--dedicated' || builds.length!==3 || process.env.DAC_DOCKER_SOCK) throw Error('Expected a dedicated Engine and three builds');
const docker = (...a:string[]) => execFileSync('docker',a,{encoding:'utf8'}).trim();
const engine = docker('info','-f','{{.ID}}'), name = 'dacedu-latency-'+process.pid;
assert.equal(docker('ps','-aq'),'');
const clients:{page:Page,file:string}[] = [], clean:(()=>Promise<void>)[] = [];
let id='';
try {
  for (const [i,build] of builds.entries()) {
    const dir = mkdtempSync(join(tmpdir(),'dac-latency-')), ws=join(dir,'ws'), file=join(ws,'lab','compose.yaml');
    mkdirSync(join(ws,'lab'),{recursive:true});
    writeFileSync(file,'name: lab\nservices:\n  web:\n    image: busybox\n# rev0\n');
    const port = String(7550+i), base='http://127.0.0.1:'+port;
    const p = spawn(process.execPath,['apps/server/main.ts'],{cwd:resolve(build),stdio:'ignore',
      env:{...process.env,DAC_PORT:port,DAC_DATA_DIR:dir,DAC_WORKSPACE:ws,DAC_OPEN_BROWSER:'0'}});
    clean.push(async()=>{ if (p.exitCode===null && !p.signalCode) { const end=once(p,'exit');p.kill();await end; } rmSync(dir,{recursive:true,force:true}); });
    for(let n=0;n<100 && !(await fetch(base).then(r=>r.ok,()=>false));n++) await sleep(50);
    const token=readFileSync(join(dir,'token'),'utf8').trim();
    const info=await (await fetch(base+'/api/docker/info',{headers:{Authorization:'Bearer '+token}})).json();
    assert.equal(info.ID,engine);
    const browser=await chromium.launch();
    clean.push(()=>browser.close());
    const page=await browser.newPage({viewport:{width:1366,height:768},colorScheme:'light'});
    page.setDefaultTimeout(16000);
    await page.goto(base+'/?token='+token);
    await page.locator('.kpis > button').first().click();
    await page.locator('.toolbar input').first().waitFor();
    await page.locator('table .skel').first().waitFor({state:'detached'});
    clients.push({page,file});
  }
  const observe = async (op:string, round:number, match:(page:Page)=>Promise<unknown>) => {
    const t=Date.now();
    await Promise.all(clients.map(async(_,j)=>{
      const version=(j+round)%3;
      await match(clients[version].page);
      console.log(JSON.stringify({op,round,version,ms:Date.now()-t}));
    }));
  };
  for (let n=0;n<6;n++) {
    id=docker('run','-d','--pull=never','--name',name,'-p','127.0.0.1::80','busybox','sleep','360');
    assert.match(id,/^[a-f0-9]{64}$/);
    await observe('add',n,p=>p.locator('.cell-name code',{hasText:id.slice(0,12)}).waitFor());
    const port=docker('port',id,'80/tcp').split(':').pop()!;
    for (const {page} of clients) await page.locator('tbody tr',{hasText:name}).filter({hasText:port}).waitFor();
    docker('rm','-f',id);
    await observe('remove',n,p=>p.locator('.cell-name code',{hasText:id.slice(0,12)}).waitFor({state:'detached'}));
    id='';
  }
  for (const {page} of clients) {
    await page.evaluate(()=>location.hash='#/compose/lab');
    await page.locator('.cm-content',{hasText:'rev0'}).waitFor();
  }
  for(let n=1;n<=6;n++) {
    await Promise.all(clients.map(async(_,j)=>{
      const version=(j+n)%3, {page,file}=clients[version];
      execFileSync('vi',['-u','NONE','-i','NONE','-es','-c','%s/rev[0-9]/rev'+n+'/','-c','wq',file]);
      const t=Date.now();
      await page.locator('.cm-content',{hasText:'rev'+n}).waitFor();
      console.log(JSON.stringify({op:'vi',round:n,version,ms:Date.now()-t}));
    }));
  }
  assert.equal(docker('ps','-aq'),'');
} finally {
  if (/^[a-f0-9]{64}$/.test(id) && docker('ps','-aq','--no-trunc','-f','id='+id)===id) docker('rm','-f',id);
  for(const fn of clean.reverse()) await fn();
}
