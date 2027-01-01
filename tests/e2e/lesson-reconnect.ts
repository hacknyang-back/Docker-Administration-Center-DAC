// Single-owner local test Engine. Disconnect only a private forwarding socket.
import { createConnection, createServer, type Socket } from 'node:net';
import { once } from 'node:events';
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, renameSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strict as assert } from 'node:assert';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium } from '@playwright/test';

if(process.argv[2]!=='--dedicated') throw Error('Requires a dedicated local Engine');
const docker=(...a:string[])=>execFileSync('docker',a,{encoding:'utf8'}).trim();
assert.equal(docker('ps','-aq'),'');
const original=docker('info','-f','{{.ID}}');
const dir=mkdtempSync(join(tmpdir(),'dac-resume-')), sock=join(dir,'proxy.sock'), ws=join(dir,'ws');
const connections=new Set<Socket>();
const proxy=createServer(client=>{
  const upstream=createConnection('/var/run/docker.sock');
  for(const [s,other] of [[client,upstream],[upstream,client]]) {
    connections.add(s);
    s.on('error',()=>s.destroy());
    s.on('close',()=>{connections.delete(s);other.destroy();});
    s.pipe(other);
  }
});
const connect=async()=>{proxy.listen(sock);await once(proxy,'listening');};
const cut=async()=>{
  const stopped=once(proxy,'close');proxy.close();
  for(const s of connections)s.destroy();
  await stopped;
};
await connect();
const file=join(ws,'lab','compose.yaml'),yaml='name: lab\nservices:\n  web:\n    image: busybox\n';
mkdirSync(join(ws,'lab'),{recursive:true});writeFileSync(file,yaml);
const port='7557', base='http://127.0.0.1:'+port;
const dac=spawn(process.execPath,['apps/server/main.ts'],{stdio:'ignore',env:{...process.env,DAC_DOCKER_SOCK:sock,DAC_DATA_DIR:dir,DAC_PORT:port,DAC_WORKSPACE:ws,DAC_OPEN_BROWSER:'0'}});
const browser=await chromium.launch();
let id='';
try{
  for(let i=0;i<100&&!await fetch(base).then(r=>r.ok,()=>false);i++)await sleep(60);
  const token=readFileSync(join(dir,'token'),'utf8').trim();
  const api=async(path:string)=>fetch(base+'/api/'+path,{headers:{Authorization:'Bearer '+token}});
  assert.equal((await (await api('docker/info')).json()).ID,original);
  const p=await browser.newPage();
  const errors:string[]=[];p.on('pageerror',e=>errors.push(e.name));
  await p.goto(base+'/?token='+token);
  await p.locator('.kpis > button').first().click();
  await p.locator('.toolbar input').first().waitFor();
  await cut();
  assert.notEqual((await (await api('status?fresh=1')).json()).engine,'ok');
  await p.locator('.toolbar input').first().waitFor({state:'hidden'});
  assert(!await p.getByText('컨테이너가 없습니다',{exact:true}).count());
  id=docker('run','-d','--pull=never','--name','dacedu-resume-'+process.pid,'busybox','sleep','120');
  await connect();
  const row=p.locator('.cell-name code',{hasText:id.slice(0,12)});
  await row.waitFor();
  assert.equal((await (await api('topology')).json()).containers[0].id,id);
  docker('rm','-f',id); id='';
  await row.waitFor({state:'detached'});
  console.log('Lost stream, unavailable Engine, out-of-band creation, automatic reconnection and removal OK');

  await p.evaluate(()=>location.hash='#/compose/lab');
  const editor=p.locator('.cm-content').first();
  await p.locator('.cm-content',{hasText:'busybox'}).waitFor();
  writeFileSync(file+'.tmp','services: [invalid\n');renameSync(file+'.tmp',file);
  await p.locator('.cm-content',{hasText:'[invalid'}).waitFor();
  rmSync(file);
  await p.getByText(/디스크에서 삭제됨/).first().waitFor();
  writeFileSync(file,yaml);
  await p.locator('.cm-content',{hasText:'busybox'}).waitFor();
  await editor.click();await p.keyboard.press('Control+End');await p.keyboard.insertText('\n# draft');
  writeFileSync(file,yaml+'# disk-one\n');
  await p.getByRole('button',{name:/차이 보기/}).first().click();
  await p.locator('pre.log',{hasText:'disk-one'}).filter({hasText:'draft'}).waitFor();
  let raced=false;
  await p.route('**/api/files',async r=>{
    if(r.request().method()==='PUT'&&!raced){writeFileSync(file,yaml+'# disk-two\n');raced=true;}
    await r.continue();
  });
  const conflict=p.waitForResponse(r=>r.url().endsWith('/api/files')&&r.request().method()==='PUT');
  await p.getByRole('button',{name:'내 내용으로 덮어쓰기'}).click();
  assert.equal((await conflict).status(),409);
  assert.match(readFileSync(file,'utf8'),/disk-two/);
  assert.match(await editor.innerText(),/draft/);
  await p.locator('pre.log',{hasText:'disk-two'}).waitFor();
  await p.getByRole('button',{name:/디스크 내용 불러오기/}).click();
  await p.locator('.cm-content',{hasText:'disk-two'}).waitFor();
  assert.doesNotMatch(await editor.innerText(),/draft/);
  assert.deepEqual(errors,[]);
  assert.equal(docker('ps','-aq'),'');
  console.log('Atomic replacement, invalid YAML, delete/restore, concurrent overwrite 409, diff and choice OK');
} finally {
  if(/^[a-f0-9]{64}$/.test(id))docker('rm','-f',id);
  await browser.close();
  if (dac.exitCode===null&&!dac.signalCode){const exited=once(dac,'exit');dac.kill();await exited;}
  if(proxy.listening)await cut();
  rmSync(dir,{recursive:true,force:true});
}
