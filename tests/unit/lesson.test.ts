import { it, expect, beforeAll, afterAll, vi } from 'vitest';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { comparable, evidence } from '../../apps/web/src/lib/lesson.ts';

const dir = mkdtempSync(join(tmpdir(), 'dac-course-input-'));
const file = join(dir, 'compose.yaml');
const inputs = { project: 'dacedu-shop', dir, request: true };
const raw = {
  Id: 'a'.repeat(64), Name:'/dacedu-shop-app-1', Image:'sha256:old',
  Config: { Image:'busybox', Env:['MESSAGE=파일로 v1','TOKEN=private'], Labels: {
    'com.docker.compose.project': inputs.project, 'com.docker.compose.project.working_dir':dir,
    'com.docker.compose.project.config_files':file,'com.docker.compose.service':'app' } },
  State: { Running: true, StartedAt:'start', Status:'running' },
  NetworkSettings:{ Ports:{'3000/tcp':[{HostIp:'127.0.0.1',HostPort:'18092'}]}, Networks:{front:{IPAddress:'test'}} },
};
const engine = vi.fn(async (_:string, path:string) => {
  if (path==='/info') return { ID:'test' };
  if (path==='/containers/json') return [{Id:raw.Id}];
  if (path.startsWith('/containers/')) return raw;
  if (path.startsWith('/images/')) return {Id:'sha256:new',RootFS:{Layers:['a','b']}};
  throw Error(path);
});
const probe = vi.fn(async () => ({status:200,ok:true,ms:1,body:'파일로 v1\n',headers:{foo:'private'}}));
const cli = vi.fn(async (args: string[]) => ({
  code:0,stdout:args.includes('--hash')?'app abc\n':'{"services":{"app":{"environment":{"MESSAGE":"파일로 v2","KEY":"private"}}}}'
}));
let mod: typeof import('../../apps/server/lib/lesson.ts');
beforeAll(async () => {
  vi.doMock('../../apps/server/adapters/docker.ts', () => ({ api:engine,conn:()=>({socketPath:'test',contextName:'test'}),gone:()=>null }));
  vi.doMock('../../apps/server/actions.ts', () => ({ dockerCli:cli,projectPath:async()=>dir,planOf:async()=>({plan:{files:[file]}}) }));
  vi.doMock('../../apps/server/lib/verify.ts', () => ({httpCheck:probe}));
  mod = await import('../../apps/server/lib/lesson.ts');
  writeFileSync(file,'services: {app: {image: busybox}}');
  writeFileSync(join(dir,'.env'),'MESSAGE=파일로 v2\nTOKEN=private');
});
afterAll(()=>{ rmSync(dir,{recursive:true,force:true}); });
it('separates disk, planned, created, tagged, running and response without sending arbitrary text',async()=>{
  const s=await mod.lesson(inputs);
  expect(s.disk).toBe('파일로 v2'); expect(s.config?.message).toBe('파일로 v2');
  expect(s.containers[0].message).toBe('파일로 v1'); expect(s.http?.body).toBe('파일로 v1');
  expect(s.images[0].id).toBe('sha256:new'); expect(s.containers[0].image).toBe('sha256:old');
  expect(JSON.stringify(s)).not.toContain('private');
  expect(mod.responseSample('private')).toBe('•••');
  expect(mod.responseSample('db not ready: private')).toBe('db not ready');
  expect(evidence(s).get('dacedu-shop-app-1 · ID')?.cmd).toContain(raw.Id);
  expect(comparable(s,{...s,engine:'other'})).toBe(false);
  expect(comparable(s,{...s,url:'other'})).toBe(false);
});
it('does not send HTTP on refresh, to unknown projects, or for a stopped entry point',async()=>{
  probe.mockClear();
  expect((await mod.lesson({...inputs,request:false})).http).toBeNull();
  await expect(mod.lesson({...inputs,project:'constructor'})).rejects.toThrow();
  raw.State.Running=false;
  try { expect((await mod.lesson(inputs)).bound).toBe(false); } finally { raw.State.Running=true; }
  expect(probe).not.toHaveBeenCalled();
});
it('refuses a mixed sample when vi saves or a container restarts during a request',async()=>{
  probe.mockImplementationOnce(async()=>{writeFileSync(join(dir,'page.txt'),'edit');return {status:200,ok:true,ms:2,body:'private',headers:{foo:''}};});
  await expect(mod.lesson(inputs)).rejects.toMatchObject({statusCode:409});
  probe.mockImplementationOnce(async()=>{raw.State.StartedAt='later';return {status:200,ok:true,ms:2,body:'private',headers:{foo:''}};});
  await expect(mod.lesson(inputs)).rejects.toMatchObject({statusCode:409});
});
it('does not reuse the last config on syntax errors, deletion or restoration',async()=>{
  writeFileSync(file,'services: ['); expect((await mod.lesson(inputs)).config).toBeNull();
  rmSync(file); expect((await mod.lesson(inputs)).config).toBeNull();
  writeFileSync(file,'services: {app: {image: busybox}}');
  expect((await mod.lesson(inputs)).config?.hashes.app).toBe('abc');
});
