// Dedicated local Engine only. Use an isolated DAC_WORKSPACE and DAC_DATA_DIR.
// With no other builds running, record buildx du IDs separately before and after.
import { chromium } from '@playwright/test';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { strict as assert } from 'node:assert';
import YAML from 'yaml';
import type { Lesson } from '../../apps/server/lib/lesson.ts';

if (process.argv[2] !== '--dedicated' || !process.env.DAC_DATA_DIR || !process.env.DAC_WORKSPACE || process.env.DAC_DOCKER_SOCK) throw Error('Dedicated local DAC required');
const token = readFileSync(join(process.env.DAC_DATA_DIR,'token'),'utf8').trim();
const base = 'http://127.0.0.1:' + Number(process.env.DAC_PORT);
const root = resolve(process.env.DAC_WORKSPACE);
const run = (cmd:string, args:string[], cwd=root) => execFileSync(cmd,args,{cwd,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
const docker = (...a:string[]) => run('docker',a);
const before = () => ['ps -aq --no-trunc','network ls -q --no-trunc','volume ls -q','images --no-trunc --format {{.Repository}}:{{.Tag}}@{{.ID}}'].map(cmd=>docker(...cmd.split(' ')).split('\n').sort());
const initial = before();
assert.equal(docker('ps','-aq'),'');
assert.doesNotMatch(JSON.stringify(initial), /dacedu-shop|tpl-3tier|dac-3tier/);
const auth = {Authorization:'Bearer '+token};
const engine = docker('info','-f','{{.ID}}');
assert.equal((await (await fetch(base+'/api/docker/info',{headers:auth})).json()).ID,engine);
assert.equal((await (await fetch(base+'/api/meta',{headers:auth})).json()).workspace,root);
const browser = await chromium.launch();
const page = await browser.newPage({viewport:{width:1366,height:768}});
const errors:string[]=[];
page.on('pageerror', e=>errors.push(e.name));
const button = (name:string) => page.getByRole('button',{name,exact:true});
let scene=0;
const pin = async () => {
  const response = page.waitForResponse(r=>r.url().endsWith('/compose/observe') && r.request().postDataJSON().request===true,{timeout:100000});
  await button('같은 요청 보내고 고정').click();
  const r = await response;
  assert.equal(r.status(),200,'sample rejected');
  const s = await r.json() as Lesson;
  assert.equal(s.engine,engine);
  assert.equal(s.bound,true);
  await page.locator('.lesson-view').getByText('고정 표본 ' + (++scene),{exact:true}).waitFor();
  for(const c of s.containers) {
    const actual = docker('inspect','-f','{{.Id}} {{.Image}} {{.State.StartedAt}}',c.name);
    assert.equal(actual,[c.id,c.image,c.started].join(' '));
  }
  console.log(s.project,scene,'HTTP',s.http?.status,'ms',s.at-s.start);
  return s;
};
const service = (s:Lesson,n='app') => s.containers.find(c=>c.service===n)!;
const tag = (s:Lesson) => s.images.find(i=>i.ref===service(s).ref)?.id;
const file = (s:Lesson,n:string) => s.files.find(f=>f.name===n)?.hash;
const visit = async (project:string) => {
  scene=0;
  await page.evaluate(p=>location.hash='#/compose/'+p+'?project='+p,project);
  await button('실시간 수업 비교').click();
  await page.locator('.lesson-info').waitFor();
};
try {
  await page.goto(base+'/?token='+token);
  await page.locator('.kpis > button').first().waitFor();
  for (const project of ['dacedu-shop','tpl-3tier']) {
    const dir = join(root,project);
    assert(!existsSync(dir));
    const compose = (...args:string[])=>run('docker',['compose','--progress','quiet',...args],dir);
    const edit = (f:string,cmd:string)=>run('vi',['-u','NONE','-i','NONE','-es','-c',cmd,'-c','wq',f],dir);
    const shop = project==='dacedu-shop', ref = shop ? 'dacedu-shop-page:lab' : 'tpl-3tier-app:dev';
    if (shop) {
      const src=YAML.parse(readFileSync('content/course/examples/11.yaml','utf8')).examples.find((e:any)=>e.id==='file').cmd;
      mkdirSync(dir);
      writeFileSync(join(dir,'compose.yaml'),src.split("<<'EOF'\n")[1].split('\nEOF')[0]+'\n');
      writeFileSync(join(dir,'.env'),"MESSAGE=파일로 v1\n");
    } else cpSync('templates/three-tier',dir,{recursive:true});
    try {
      compose('up','-d','--wait','--build');
      await visit(project);
      const a=await pin();
      assert.equal(a.http?.status,200);
      if (shop) {
        edit('.env','%s/v1/v2/');
        const b=await pin();
        assert.equal(b.disk,'파일로 v2'); assert.equal(b.config?.message,b.disk);
        assert.equal(service(b).message,service(a).message); assert.equal(a.http?.body,b.http?.body);
        assert.equal(service(b).started,service(a).started);
        compose('restart','app');
        const c=await pin();
        assert.equal(service(c).id,service(a).id); assert.notEqual(service(c).started,service(a).started); assert.equal(c.http?.body,a.http?.body);
        compose('up','-d','--wait');
        const d=await pin();
        assert.equal(d.http?.body,b.disk); assert.notEqual(service(d).id,service(a).id);
        assert.equal(service(d,'db').id,service(a,'db').id);
        await button('이전 장면').click();
        assert(!(await page.locator('.lesson-info pre').innerText()).includes('v2'));
        await button('실시간 복귀').click();
        await page.locator('.lesson-view').getByText('실시간',{exact:true}).waitFor();
        writeFileSync(join(dir,'.dockerignore'),'.env\n');
        writeFileSync(join(dir,'page.txt'),'COPY A\n');
        writeFileSync(join(dir,'Dockerfile'),'FROM busybox\nCOPY page.txt /www/index.html\n');
        const model=YAML.parse(readFileSync(join(dir,'compose.yaml'),'utf8'));
        Object.assign(model.services.app,{image:ref,build:'.',command:['httpd','-f','-p','3000','-h','/www']});
        writeFileSync(join(dir,'compose.yaml'),YAML.stringify(model));
        compose('build','app'); compose('up','-d','--no-build','--wait');
        const e=await pin(); assert.equal(e.http?.body,'COPY A');
        edit('Dockerfile','$s/$/\\rLABEL lesson=B/'); edit('page.txt','%s/A/B/');
        const f=await pin();
        assert.notEqual(file(e,'Dockerfile'),file(f,'Dockerfile')); assert.notEqual(file(e,'page.txt'),file(f,'page.txt'));
        assert.equal(tag(e),tag(f)); assert.equal(e.http?.body,f.http?.body);
        compose('build','app');
        const g=await pin();
        assert.notEqual(tag(e),tag(g)); assert.equal(service(g).image,service(e).image); assert.equal(e.http?.body,g.http?.body);
        // Identical inputs: check the executed build record, not the duration or the tag alone.
        const rebuild=spawnSync('docker',['compose','--progress','plain','build','app'],{cwd:dir,encoding:'utf8'});
        assert.equal(rebuild.status,0);
        assert.match(rebuild.stderr+rebuild.stdout,/CACHED/);
        const repeat=docker('image','inspect','-f','{{.Id}}',ref);
        console.log('repeat build: same image ID',repeat===tag(g),'cache hit observed');
        assert.equal(docker('inspect','-f','{{.Image}}',service(g).name),service(e).image);
        {
          // Only changed image evidence. Exclude personal paths, Engine identity and message rows.
          const view=page.locator('.lesson-view');
          await view.locator('select').selectOption('5');
          await view.getByLabel('변경만').check();
          await view.locator('.lesson-list button').filter({hasText:'Tag · dacedu-shop-page:lab'}).click();
          assert.doesNotMatch(await view.locator('.lesson-grid').innerText(),/MESSAGE|\.env|\/home\//);
          const layers=await view.locator('tbody tr',{hasText:'RootFS · dacedu-shop-page:lab'}).locator('td').allInnerTexts();
          assert.equal(layers.length,3);assert.notEqual(layers[1],layers[2]);
          if(process.env.DAC_SAMPLE_SHOT) await view.screenshot({path:process.env.DAC_SAMPLE_SHOT,style:'.lesson-view > p.mono {display:none}'});
          await view.getByLabel('변경만').uncheck();
        }
        compose('up','-d','--no-build','--wait');
        const h=await pin();
        assert.equal(service(h).image,repeat); assert.notEqual(service(g).id,service(h).id); assert.equal(h.http?.body,'COPY B');
        await page.locator('.lesson-list button').filter({hasText:'Image ID'}).first().click();
        assert.match(await page.locator('.lesson-info').innerText(),/docker inspect/);
        for (const [width,height,zoom] of [[1366,768,1],[1920,1080,1],[1366,768,2]]) {
          await page.setViewportSize({width,height}); await page.evaluate(z=>document.documentElement.style.zoom=String(z),zoom);
          assert(await page.locator('.lesson-view').evaluate(el=>el.scrollWidth<=el.clientWidth+2));
          const cmds=await page.locator('.lesson-info .cmd').evaluateAll(es=>es.map(el=>el.scrollWidth-el.clientWidth));
          assert.equal(cmds.length,2);
          assert(cmds.every(delta=>delta<=2),'evidence command is clipped');
        }
        await page.evaluate(()=>document.documentElement.style.zoom='');
      } else {
        assert.equal(service(a).healthTarget,'127.0.0.1:3000/health');
        compose('stop','db');
        const b=await pin();
        assert.equal(service(b,'db').state,'exited'); assert.equal(service(b).health,'healthy'); assert.equal(b.http?.status,503);
        compose('up','-d','--wait'); assert.equal((await pin()).http?.status,200);
        compose('stop','app'); await page.waitForTimeout(50000);
        const c=await pin();
        assert.equal(service(c).state,'exited'); assert.equal(c.http?.status,502);
        compose('up','-d','--wait'); assert.equal((await pin()).http?.status,200);
      }
    } finally {
      compose('down','-v');
      if (docker('image','ls','-q',ref)) docker('image','rm',ref);
      rmSync(dir,{recursive:true,force:true});
    }
  }
  assert.deepEqual(errors,[]);
  assert.deepEqual(before(),initial);
  console.log('Lesson observations verified');
} finally { await browser.close(); }
