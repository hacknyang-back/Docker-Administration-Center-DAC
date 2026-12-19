// Two copies of one template must not share a Compose project, an image tag or a port (v0.3.1, stage 2), and the default copy
// must stay exactly what the course material describes. Fake Engine socket; whether Compose accepts the result is a real-Engine check.
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import YAML from 'yaml';
import Fastify, { type FastifyInstance } from 'fastify';

const tmp = mkdtempSync(join(tmpdir(), 'dac-tpl-')), ws = join(tmp, 'ws'), sock = join(tmp, 'engine.sock');
const SRC = join(import.meta.dirname, '../../templates');
const dirs = readdirSync(SRC);
const tpl = (d: string) => YAML.parse(readFileSync(join(SRC, d, 'template.yaml'), 'utf8'));
let engine: http.Server, app: FastifyInstance, containers: any[] = [], volumes: any[] = [], up = true;
const copy = (d: string, body: object) => app.inject({ method: 'POST', url: `/api/templates/${d}/copy`, payload: body });
const compose = (n: string) => readFileSync(join(ws, n, 'compose.yaml'), 'utf8');
const ctr = (project: string, dir: string) => ({ Id: project, Names: ['/x'], Labels: { 'com.docker.compose.project': project, 'com.docker.compose.project.working_dir': dir } });
const walk = (p: string, base = p): string[] => readdirSync(p, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(p, e.name), base) : [join(p, e.name).slice(base.length + 1)]));

beforeAll(async () => {
  mkdirSync(ws, { recursive: true });
  Object.assign(process.env, { DAC_DB: ':memory:', DAC_DATA_DIR: join(tmp, 'data'), DAC_WORKSPACE: ws, DAC_DOCKER_SOCK: sock, DOCKER_CONFIG: join(tmp, 'dockercfg') });
  engine = http.createServer((req, res) => {
    if (!up) return req.socket.destroy();
    const u = new URL(req.url!, 'http://x'), path = u.pathname.replace(/^\/v[\d.]+/, '');
    const want = JSON.parse(u.searchParams.get('filters') ?? '{}').label?.[0]?.split('=')[1];
    const ofProject = (xs: any[]) => xs.filter((x) => !want || x.Labels['com.docker.compose.project'] === want);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(path === '/version' ? { ApiVersion: '1.47', MinAPIVersion: '1.24' } : path === '/containers/json' ? ofProject(containers) : path === '/volumes' ? { Volumes: ofProject(volumes) } : {}));
  });
  await new Promise<void>((r) => engine.listen(sock, r));
  app = Fastify(); await app.register((await import('../../apps/server/routes/api.ts')).apiRoutes, { prefix: '/api' });
});
beforeEach(() => { rmSync(ws, { recursive: true, force: true }); mkdirSync(ws); containers = []; volumes = []; up = true; });
afterAll(async () => { engine.closeAllConnections(); engine.close(); await app.close(); rmSync(tmp, { recursive: true, force: true }); });

describe('the default copy is the one the course describes', () => {
  it.each(dirs)('%s: every file identical to the template, project tpl-*', async (d) => {
    const r = await copy(d, { name: d }); expect(r.statusCode).toBe(200); expect(r.json().project).toBe(tpl(d).project);
    for (const f of walk(join(SRC, d))) expect(readFileSync(join(ws, d, f), 'utf8'), f).toBe(readFileSync(join(SRC, d, f), 'utf8'));
  });
});

describe('a copy under another name is a project of its own', () => {
  it.each(dirs)('%s: own project and image tag, nothing else changed', async (d) => {
    const r = await copy(d, { name: 'My_Copy.2' }); expect(r.statusCode, r.body).toBe(200); expect(r.json().project).toBe('my-copy-2');
    const a = YAML.parse(readFileSync(join(SRC, d, 'compose.yaml'), 'utf8')), b = YAML.parse(compose('My_Copy.2'));
    expect(b.name).toBe('my-copy-2'); expect(compose('My_Copy.2')).not.toContain(a.name);
    for (const [k, s] of Object.entries<any>(b.services)) {
      const was = a.services[k].image;
      expect(s.image).toBe(was?.startsWith(a.name) ? was.replace(a.name, 'my-copy-2') : was);
      s.image = was;
    }
    expect({ ...b, name: a.name }).toEqual(a);
    expect(compose('My_Copy.2').split('#').length).toBe(readFileSync(join(SRC, d, 'compose.yaml'), 'utf8').split('#').length); // comments kept
    expect(readFileSync(join(ws, 'My_Copy.2/README.md'), 'utf8')).toContain('cd ~/dac-workspace/My_Copy.2\n');
  });
  it('the default name falls back to its folder name when tpl-* belongs to another folder', async () => {
    await copy('nginx-static', { name: 'nginx-static' }); writeFileSync(join(ws, 'nginx-static/compose.yaml'), compose('nginx-static'));
    mkdirSync(join(ws, 'old')); writeFileSync(join(ws, 'old/compose.yaml'), 'name: tpl-mysql\nservices: {}\n'); // a copy made by an earlier DAC
    expect((await copy('mysql', { name: 'mysql' })).json().project).toBe('mysql');
  });
  it('… or to a running project elsewhere (started from a terminal)', async () => {
    containers = [ctr('tpl-redis', '/home/u/course/redis')];
    expect((await copy('redis', { name: 'redis' })).json().project).toBe('redis');
    containers = [ctr('tpl-nginx', join(ws, 'nginx-static'))]; // its own earlier run
    expect((await copy('nginx-static', { name: 'nginx-static' })).json().project).toBe('tpl-nginx');
  });
  it('a project name in use is refused and nothing is written', async () => {
    containers = [ctr('shop', '/srv/shop')];
    const r = await copy('redis', { name: 'shop' }); expect(r.statusCode).toBe(409); expect(r.json().code).toBe('project_taken');
    expect(existsSync(join(ws, 'shop'))).toBe(false);
    await copy('redis', { name: 'a.b' }); expect((await copy('mysql', { name: 'a-b' })).json().code).toBe('project_taken'); // two folders, one project name
  });
  it('a name without a usable letter or digit is refused', async () => { expect((await copy('redis', { name: '---' })).statusCode).toBe(400); });
  it('overwriting a folder keeps its project, so its containers and volumes are not orphaned', async () => {
    mkdirSync(join(ws, 'mine')); writeFileSync(join(ws, 'mine/compose.yaml'), '# old\nname: "tpl-redis"\nservices: {}\n');
    expect((await copy('redis', { name: 'mine' })).json().code).toBe('exists');
    expect((await copy('redis', { name: 'mine', overwrite: true })).json().project).toBe('tpl-redis'); expect(YAML.parse(compose('mine')).name).toBe('tpl-redis');
  });
  it('tells about volumes an earlier project of that name left behind', async () => {
    volumes = [{ Name: 'tpl-mariadb_data', Labels: { 'com.docker.compose.project': 'tpl-mariadb' } }];
    expect((await copy('mariadb', { name: 'mariadb' })).json().leftVolumes).toEqual(['tpl-mariadb_data']);
  });
  it('still copies when the Engine cannot be asked, and says so', async () => {
    up = false; const r = await copy('redis', { name: 'redis' }); expect(r.statusCode).toBe(200); expect(r.json()).toMatchObject({ project: 'tpl-redis', engineChecked: false });
  });
});

describe('host port', () => {
  it('can be changed while copying: compose and README follow', async () => {
    const r = await copy('three-tier', { name: 'second', port: 18114 }); expect(r.statusCode).toBe(200);
    expect(YAML.parse(compose('second')).services.web.ports).toEqual(['127.0.0.1:18114:80']);
    const md = readFileSync(join(ws, 'second/README.md'), 'utf8'); expect(md).toContain('http://127.0.0.1:18114'); expect(md).not.toMatch(/\b8114\b/);
  });
  it('a port that is not one is refused', async () => { for (const port of [80, 70000, '8080:80', 1.5]) expect((await copy('redis', { name: 'x', port })).statusCode, String(port)).toBe(400); });
});

describe('copies and their verification', () => {
  it('lists the copies with project, port and who shares a project', async () => {
    await copy('nginx-static', { name: 'nginx-static' }); await copy('nginx-static', { name: 'two', port: 18101 });
    mkdirSync(join(ws, 'old')); for (const f of ['compose.yaml', 'template.yaml']) writeFileSync(join(ws, 'old', f), readFileSync(join(SRC, 'nginx-static', f)));
    await copy('redis', { name: 'redis' });
    expect((await app.inject('/api/templates/nginx-static/copies')).json()).toEqual([
      { name: 'nginx-static', project: 'tpl-nginx', port: 8101, sharedWith: ['old'] }, { name: 'old', project: 'tpl-nginx', port: 8101, sharedWith: ['nginx-static'] }, { name: 'two', project: 'two', port: 18101, sharedWith: [] }]);
  });
  it('verify accepts only the name of a listed copy', async () => {
    for (const copy of ['../three-tier', '/etc', 'no-such', '.']) { const r = await app.inject({ method: 'POST', url: '/api/templates/three-tier/verify', payload: { copy } }); expect(r.statusCode).toBe(404); }
  });
  it('verify judges the chosen copy, not the default one', async () => {
    const verify = (d: string, body = {}) => app.inject({ method: 'POST', url: `/api/templates/${d}/verify`, payload: body }).then((r) => r.json());
    await copy('mysql', { name: 'db2' }); const v = await verify('mysql', { copy: 'db2' });
    expect(v.project).toBe('db2'); expect(JSON.stringify(v.results)).toContain('db2-db-1'); expect(JSON.stringify(v.results)).not.toContain('tpl-mysql');
    await copy('local-registry', { name: 'reg2', port: 15001 }); expect(JSON.stringify((await verify('local-registry', { copy: 'reg2' })).results)).toContain('15001');
    await copy('three-tier', { name: 't2', port: 18114 }); const t = JSON.stringify((await verify('three-tier', { copy: 't2' })).results); expect(t).toContain('18114'); expect(t).not.toMatch(/tpl-3tier|\b8114\b/);
    expect(JSON.stringify((await verify('mysql')).results)).toContain('tpl-mysql-db-1'); // without a copy: as before
  });
});

it('no template pins a container, volume or network name (they would collide whatever the project)', () => {
  for (const d of dirs) {
    const c = YAML.parse(readFileSync(join(SRC, d, 'compose.yaml'), 'utf8'));
    for (const s of Object.values<any>(c.services)) expect(s.container_name, d).toBeUndefined();
    for (const x of [...Object.values<any>(c.volumes ?? {}), ...Object.values<any>(c.networks ?? {})]) expect(x?.name ?? x?.external, d).toBeUndefined();
    expect((tpl(d).ports ?? []).length, d).toBeLessThan(2);
  }
});
