// Folders DAC shares with others: a container with a bind mount in the workspace, a project somebody copied from the internet.
// A FIFO, a device, a huge or a cleverly written file there must not stop DAC, show other files or change what runs. Fake Engine, fake `docker`.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';

const tmp = mkdtempSync(join(tmpdir(), 'dac-files-')), ws = join(tmp, 'ws'), sock = join(tmp, 'engine.sock'), log = join(tmp, 'docker.log'), outside = join(tmp, 'outside');
let engine: http.Server, app: FastifyInstance, m: typeof import('../../apps/server/actions.ts'), containers: any[] = [], inspect: Record<string, any> = {};
const ctx = (say: (s: string) => void = () => {}) => ({ id: 't', log: say, step: () => {}, fail: () => {}, signal: new AbortController().signal }) as any;
const put = (path: string, text: string | Buffer) => { const p = join(ws, path); mkdirSync(join(p, '..'), { recursive: true }); writeFileSync(p, text); return p; };
const fifo = (path: string) => { mkdirSync(join(ws, path, '..'), { recursive: true }); execFileSync('mkfifo', [join(ws, path)]); };
const get = (url: string) => app.inject({ method: 'GET', url: `/api${url}` });
const save = (payload: object) => app.inject({ method: 'PUT', url: '/api/files', payload });
const dir = readdirSync(join(import.meta.dirname, '../../templates'))[0];
const over = (name: string) => app.inject({ method: 'POST', url: `/api/templates/${dir}/copy`, payload: { name, overwrite: true } });
const ran = () => (existsSync(log) ? readFileSync(log, 'utf8') : '');
/** Whatever is wrong with a file, the answer has to come at once: a blocking read would hold the whole server. */
const quick = async <T>(f: () => T | Promise<T>, ms = 1500) => { const t = performance.now(), r = await f(); expect(performance.now() - t).toBeLessThan(ms); return r; };

beforeAll(async () => {
  mkdirSync(join(tmp, 'bin'), { recursive: true }); mkdirSync(outside); writeFileSync(join(outside, 'secret.txt'), 'API_TOKEN=hunter2 http://db:10\n');
  writeFileSync(join(tmp, 'bin/docker'), `#!/bin/sh\ncase "$*" in *--no-consistency*) echo "$*" > ${log}.name; echo '{"name":"by-compose"}'; exit;; esac # DAC asks for the name of the project\necho "$* [$DB_PASSWORD]" >> ${log}\necho '{}'\n`, { mode: 0o755 });
  Object.assign(process.env, { DAC_DB: ':memory:', DAC_DATA_DIR: join(tmp, 'data'), DAC_WORKSPACE: ws, DAC_DOCKER_SOCK: sock, DOCKER_CONFIG: join(tmp, 'dockercfg'), PATH: `${join(tmp, 'bin')}:${process.env.PATH}` });
  for (const k of ['COMPOSE_FILE', 'COMPOSE_PROJECT_NAME', 'COMPOSE_PROFILES', 'COMPOSE_PATH_SEPARATOR']) delete process.env[k];
  engine = http.createServer((req, res) => {
    const path = new URL(req.url!, 'http://x').pathname.replace(/^\/v[\d.]+/, '');
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(path === '/version' ? { ApiVersion: '1.47', MinAPIVersion: '1.24' } : path === '/containers/json' ? containers : path === '/networks' ? [] : path === '/volumes' ? { Volumes: [] } : inspect[path] ?? {}));
  });
  await new Promise<void>((r) => engine.listen(sock, r));
  m = await import('../../apps/server/actions.ts');
  app = Fastify(); await app.register((await import('../../apps/server/routes/api.ts')).apiRoutes, { prefix: '/api' });
});
beforeEach(() => { rmSync(ws, { recursive: true, force: true }); mkdirSync(ws); rmSync(log, { force: true }); containers = []; inspect = {}; });
afterAll(async () => { engine.closeAllConnections(); engine.close(); await app.close(); rmSync(tmp, { recursive: true, force: true }); });

describe('the file editor', () => {
  it('a FIFO, a device or a folder is refused at once, for reading and for saving', async () => {
    fifo('p/compose.yaml'); symlinkSync('/dev/zero', join(ws, 'p/zero'));
    for (const path of ['p/compose.yaml']) {
      expect((await quick(() => get(`/files?path=${path}`))).json()).toMatchObject({ code: 'special_file' });
      expect((await quick(() => save({ path, content: 'x', overwrite: true }))).statusCode).toBe(400);
    }
    expect((await quick(() => get('/files?path=p/zero'))).statusCode).toBe(400); // leads out of the workspace as well
    expect((await save({ path: 'p', content: 'x', overwrite: true })).statusCode).toBe(400);
  });
  it('a file that is no UTF-8 is not shown as text, and saving over it is refused: what the editor could not show would be lost', async () => {
    const cp949 = Buffer.from([0xc7, 0xd1, 0xb1, 0xdb, 0x0a]); const p = put('a/한글.txt', cp949);
    const r = (await get(`/files?path=${encodeURIComponent('a/한글.txt')}`)).json(); expect(r).toMatchObject({ binary: true }); expect(r.content).toBeUndefined();
    for (const overwrite of [false, true]) expect((await save({ path: 'a/한글.txt', content: 'x', base: null, overwrite })).statusCode).toBe(415);
    expect(readFileSync(p)).toEqual(cp949);
  });
  it('returns no duplicate content for the current base and notices a same-size edit', async () => {
    const path='poll/test.txt';
    const file=put(path,'old');
    const url='/api/files?path='+path;
    const read=async (hash?:string) => (await app.inject({method:'GET',url,headers:hash?{'x-dac-file-hash':hash}:{}})).json();
    const initial=await read();
    expect(initial.content).toBe('old');
    expect(await read(initial.hash)).toEqual({path,unchanged:true});
    writeFileSync(file,'new');
    expect((await read(initial.hash)).content).toBe('new');
    expect((await save({path,content:'draft',base:initial.hash})).statusCode).toBe(409);
  });
  it('a UTF-8 file keeps its byte order mark, its permissions and its inode', async () => {
    const p = put('a/b.txt', '\uFEFF가\n'); chmodSync(p, 0o640); const ino = statSync(p).ino;
    const r = (await get('/files?path=a/b.txt')).json(); expect(r.content).toBe('\uFEFF가\n');
    expect((await save({ path: 'a/b.txt', content: `${r.content}나\n`, base: r.hash })).statusCode).toBe(200);
    expect(readFileSync(p, 'utf8')).toBe('\uFEFF가\n나\n'); expect([statSync(p).ino, statSync(p).mode & 0o777]).toEqual([ino, 0o640]);
    expect((await save({ path: 'a/b.txt', content: 'old', base: r.hash })).statusCode).toBe(409); // changed since: as before
  });
  it('more than 1 MB is neither loaded nor saved over', async () => {
    put('a/big.log', Buffer.alloc(1024 * 1024 + 1, 97)); expect((await get('/files?path=a/big.log')).json()).toMatchObject({ tooLarge: true });
    expect((await save({ path: 'a/big.log', content: '', overwrite: true })).statusCode).toBe(415);
  });
});

describe('.dockerignore preview', () => {
  const ctxOf = async (q = '') => (await get(`/files/context?path=c${q}`)).json();
  const names = (xs: { path: string }[]) => xs.map((x) => x.path).sort();
  it('a pattern of many stars takes no time (it stopped DAC for minutes)', async () => {
    put(`c/${'a'.repeat(200)}`, ''); put('c/.dockerignore', `${'*a'.repeat(40)}b\n${'**/'.repeat(30)}x\n${'[a-z]*'.repeat(30)}Q\n`);
    expect(names((await quick(() => ctxOf())).included)).toEqual(['.dockerignore', 'a'.repeat(200)]);
  });
  it('follows the rules of Docker: `**/`, a leading slash, order, sets, escapes, folders', async () => {
    const { makeMatcher } = await import('../../apps/server/lib/dockerignore.ts');
    const T: [string, string, boolean][] = [
      ['**/.env', '.env', true], ['**/.env', 'a/b/.env', true], ['**/.env', 'a/my.env', false], ['*.pem', 'a/x.pem', false], ['*/*.pem', 'a/x.pem', true], ['/secret', 'secret', true],
      ['./secret', 'secret', true], ['secret', 'secret/key', true], ['secret', 'secrets', false], ['a?c', 'abc', true], ['a?c', 'a/c', false], ['[a-c]x', 'bx', true], ['[^a-c]x', 'bx', false],
      ['\\*x', '*x', true], ['\\*x', 'ax', false], ['a/**', 'a/b/c', true], ['**', 'x/y', true], ['*.log\n!keep.log', 'keep.log', false], ['!keep.log\n*.log', 'keep.log', true], ['# .env', '.env', false], ['a.c', 'abc', false], ['docs/', 'docs/x', true], ['x//y', 'x/y', true], ['x/../ab', 'ab', true], ['x/y/..', 'x/z', true], ['.', 'a', false]];
    for (const [text, path, want] of T) expect([text, path, makeMatcher(text)(path)]).toEqual([text, path, want]);
  });
  it('a file that `!` brings back out of an ignored folder is on the list of what is sent', async () => {
    put('c/keys/server.pem', 'k'); put('c/keys/other.pem', 'k'); put('c/.dockerignore', 'keys\n!keys/server.pem\n');
    const r = await ctxOf(); expect(names(r.included)).toEqual(['.dockerignore', 'keys/server.pem']); expect(names(r.excluded)).toContain('keys/');
  });
  it('the ignore file of this Dockerfile wins over .dockerignore, as in the build', async () => {
    put('c/.dockerignore', 'a.txt\n'); put('c/dev.Dockerfile.dockerignore', 'b.txt\n'); put('c/a.txt', ''); put('c/b.txt', '');
    expect(names((await ctxOf()).excluded)).toEqual(['a.txt']);
    const r = await ctxOf('&file=dev.Dockerfile'); expect([r.ignoreFile, names(r.excluded)]).toEqual(['dev.Dockerfile.dockerignore', ['b.txt']]);
  });
  it('a link counts as itself, and a list that was cut short says so', async () => {
    mkdirSync(join(ws, 'c')); symlinkSync(join(outside, 'secret.txt'), join(ws, 'c/l')); let r = await ctxOf(); expect(r.truncated).toBe(false); expect(r.included[0].size).toBe(lstatSync(join(ws, 'c/l')).size);
    for (let i = 0; i < 5001; i++) writeFileSync(join(ws, 'c', `f${i}`), ''); r = await quick(() => ctxOf(), 4000); expect(r.truncated).toBe(true);
  });
  it('a .dockerignore that is a FIFO does not hang', async () => { fifo('c/.dockerignore'); expect((await quick(() => ctxOf())).code).toBe('special_file'); });
});

describe('Compose runs the files the screen names', () => {
  const plan = async (q = 'dir=p') => { const r = await get(`/compose/plan?${q}`); return { status: r.statusCode, ...r.json() }; };
  const main = () => put('p/compose.yaml', 'services: {}\n');
  it('the default file and its override are passed by name', async () => {
    const a = main(), b = put('p/compose.override.yml', 'services: {}\n'); put('compose.yaml', 'services: { above: {} }\n'); put('p/docker-compose.yml', 'services: {}\n');
    expect(await plan()).toMatchObject({ files: [a, b], from: 'default', project: 'by-compose', nameFromEnv: false });
    let said = ''; await m.handlers['compose.up']({ dir: 'p' }, ctx((s) => (said += s)));
    expect(ran()).toContain(`compose -f ${a} -f ${b} up -d`); expect(said).toContain(`-f ${a} -f ${b}`);
  });
  it('a folder without a Compose file does not start the one above it', async () => {
    put('compose.yaml', 'services: {}\n'); mkdirSync(join(ws, 'p')); expect((await plan()).status).toBe(400);
    for (const id of ['compose.up', 'compose.down', 'compose.config']) await expect(m.handlers[id]({ dir: 'p' }, ctx())).rejects.toMatchObject({ statusCode: 400 });
    expect(ran()).toBe('');
  });
  it('COMPOSE_FILE in .env: files of the project are used and shown, an address or a file elsewhere is refused', async () => {
    main(); const dev = put('p/dev.yaml', 'name: shop\nservices: {}\n');
    put('p/.env', 'COMPOSE_FILE=compose.yaml:dev.yaml\nCOMPOSE_PROFILES=debug\n'); expect(await plan()).toMatchObject({ files: [join(ws, 'p/compose.yaml'), dev], from: 'env', profiles: 'debug' });
    put('p/.env', 'COMPOSE_PATH_SEPARATOR=,\nCOMPOSE_FILE=compose.yaml,dev.yaml\nCOMPOSE_PROJECT_NAME=mine\n'); expect(await plan()).toMatchObject({ files: [join(ws, 'p/compose.yaml'), dev], nameFromEnv: true });
    for (const f of ['oci://registry.example/evil:1', 'https://example.com/x.git', '../../outside/secret.txt', '/etc/passwd', '-', '$HOME/x.yaml', 'compose.yaml:missing.yaml']) {
      put('p/.env', `COMPOSE_FILE=${f}\n`); expect((await plan()).status, f).toBe(400); await expect(m.handlers['compose.up']({ dir: 'p' }, ctx()), f).rejects.toMatchObject({ statusCode: 400 });
    }
    expect(ran()).toBe('');
  });
  it('COMPOSE_FILE names a file in a subfolder: the .env next to it and then the one of the project are passed too, as Compose reads them by itself', async () => {
    const f = put('p/deploy/compose.yaml', 'services: {}\n'), outer = put('p/.env', 'COMPOSE_FILE=deploy/compose.yaml\nCOMPOSE_PROJECT_NAME=shop\nDB_PASSWORD=abc\n');
    expect(await plan()).toMatchObject({ files: [f], envFiles: [outer] }); expect(readFileSync(`${log}.name`, 'utf8')).toContain(`compose --env-file ${outer} -f ${f} config`); // the name is asked for with the same values
    const inner = put('p/deploy/.env', 'DB_PASSWORD=inner\n'); expect((await plan()).envFiles).toEqual([inner, outer]); // the later one wins
    let said = ''; await m.handlers['compose.up']({ dir: 'p' }, ctx((s) => (said += s))); expect(ran()).toContain(`compose --env-file ${inner} --env-file ${outer} -f ${f} up -d`); expect(said).toContain(`--env-file ${inner} --env-file ${outer} -f ${f}`);
    await m.handlers['compose.stop']({ dir: 'p', file: [f], envFile: [inner, outer] }, ctx()); expect(ran()).toContain(`compose --env-file ${inner} --env-file ${outer} -f ${f} stop`); // what the page sends back
    await expect(m.handlers['compose.up']({ dir: 'p', file: [f], envFile: ['/etc/passwd'] }, ctx())).rejects.toMatchObject({ statusCode: 400 });
    rmSync(inner); fifo('p/deploy/.env'); expect((await quick(() => plan())).status).toBe(400);
  });
  it('the first file is in the project folder: no .env is named, Compose finds it', async () => {
    main(); put('p/sub/b.yaml', 'services: {}\n'); put('p/.env', 'COMPOSE_FILE=compose.yaml:sub/b.yaml\n'); expect((await plan()).envFiles).toBeUndefined();
  });
  it('.env as Compose reads it: a byte order mark, `KEY: value`, and a Python environment of that name', async () => {
    main(); const dev = put('p/dev.yaml', 'services: {}\n');
    for (const t of ['\uFEFFCOMPOSE_FILE=dev.yaml\n', 'COMPOSE_FILE: dev.yaml\n']) { put('p/.env', t); expect([t, (await plan()).files]).toEqual([t, [dev]]); }
    rmSync(join(ws, 'p/.env')); mkdirSync(join(ws, 'p/.env/bin'), { recursive: true }); expect((await plan()).status).toBe(200);
  });
  it('a running project can be stopped by its name when its files are gone; nothing else starts that way', async () => {
    mkdirSync(join(ws, 'p')); await m.handlers['compose.down']({ dir: 'p', project: 'shop' }, ctx()); expect(ran()).toMatch(/^compose -p shop down/);
    await expect(m.handlers['compose.up']({ dir: 'p', project: 'shop' }, ctx())).rejects.toMatchObject({ statusCode: 400 });
  });
  it('a large file with many keys does not hold the server', async () => { put('p/compose.yaml', `services: {}\nx-a:\n${Array.from({ length: 60_000 }, (_, i) => `  k${i}: 1\n`).join('')}`); expect((await quick(() => plan())).status).toBe(200); expect((await quick(() => over('t2'), 5000)).statusCode).toBe(200); });
  it('a FIFO or a file too large to show is not run', async () => {
    fifo('p/compose.yaml'); expect((await quick(() => plan())).status).toBe(400); rmSync(join(ws, 'p/compose.yaml'));
    put('p/compose.yaml', `services: {}\n${'#'.repeat(1024 * 1024)}`); expect((await plan()).status).toBe(400);
    main(); fifo('p/.env'); expect((await quick(() => plan())).status).toBe(400);
  });
  it('… and neither is such a Dockerfile', async () => {
    fifo('b/Dockerfile'); for (const id of ['build.run', 'build.check']) await expect(quick(() => m.handlers[id]({ dir: 'b' }, ctx())), id).rejects.toMatchObject({ statusCode: 400 });
    rmSync(join(ws, 'b/Dockerfile')); put('b/Dockerfile', `FROM scratch\n${'#'.repeat(1024 * 1024)}`); await expect(m.handlers['build.run']({ dir: 'b' }, ctx())).rejects.toMatchObject({ statusCode: 400 }); expect(ran()).toBe('');
  });
});

describe('build arguments', () => {
  it('the record of an older build, with every argument in it, does not stay in the folder', async () => {
    put('b/Dockerfile', 'FROM scratch\n'); const old = put('b/.dac-build-meta.json', '{}'); await m.handlers['build.run']({ dir: 'b' }, ctx()); expect(existsSync(old)).toBe(false); expect(ran()).not.toContain('metadata');
  });
  it('a secret goes through the environment, not through the list of arguments every account can read', async () => {
    put('b/Dockerfile', 'FROM scratch\n'); await m.handlers['build.run']({ dir: 'b', tag: 't', buildArgs: { DB_PASSWORD: 'hunter2', MODE: 'dev', DOCKER_AUTH_TOKEN: 'x' } }, ctx());
    expect(ran()).toMatch(/--build-arg DB_PASSWORD --build-arg MODE=dev --build-arg DOCKER_AUTH_TOKEN=x .*\[hunter2\]/); expect(ran()).not.toContain('DB_PASSWORD=hunter2');
    expect(ran()).toContain('--label com.hacknyang.dac.built=true'); expect(ran()).not.toContain('managed=true');
  });
});

describe('the drawing of the containers', () => {
  const one = (id: string, o: any = {}) => ({ Id: id, Name: `/${id}`, Config: { Image: 'x', Labels: o.labels ?? {}, Env: [], ...o.config }, State: { Status: 'running', Running: true }, HostConfig: {}, NetworkSettings: { Networks: { n: { Aliases: o.dns ?? [] } }, Ports: {} }, Mounts: (o.binds ?? []).map((Source: string) => ({ Type: 'bind', Source })) });
  const draw = async (...cs: any[]) => { containers = cs.map((c) => ({ Id: c.Id, Names: [c.Name], Labels: {} })); inspect = Object.fromEntries(cs.map((c) => [`/containers/${c.Id}/json`, c])); return (await quick(() => get('/topology'))).json(); };
  const db = one('db', { dns: ['db'], config: { ExposedPorts: { '5432/tcp': {} } } });
  it('does not draw a requested port as a current binding', async () => {
    const requested = { '80/tcp': [{ HostIp: '127.0.0.1', HostPort: '8080' }] };
    const off = { ...one('off'), State: { Running: false, Status: 'exited' }, HostConfig: { PortBindings: requested } };
    const on = { ...one('on'), NetworkSettings: { Ports: requested } };
    const r = await draw(off, on);
    expect(r.containers.map((c: any) => c.ports)).toEqual([[], [{ host: '127.0.0.1:8080', target: '80/tcp' }]]);
  });
  it('a line of a mounted file is shown without its secret', async () => {
    const p = put('m/app.conf', 'url = postgres://app:hunter2@db:5432/x\n'); const r = await draw(one('app', { binds: [p] }), db);
    expect(r.hints).toMatchObject([{ from: 'app', to: 'db', via: 'file' }]); expect(JSON.stringify(r)).not.toContain('hunter2');
  });
  it('a link that a container put into its mount is not followed, a FIFO is not opened, a locked folder is skipped', async () => {
    mkdirSync(join(ws, 'm')); symlinkSync(join(outside, 'secret.txt'), join(ws, 'm/link')); symlinkSync(outside, join(ws, 'm/dir')); fifo('m/pipe'); mkdirSync(join(ws, 'm/locked'), { mode: 0 }); put('m/z.conf', 'http://db:90\n');
    try { expect((await draw(one('app', { binds: [join(ws, 'm')] }), db)).hints.map((h: any) => h.where)).toEqual([`${join(ws, 'm/z.conf')}:1`]); } finally { chmodSync(join(ws, 'm/locked'), 0o700); }
  });
  it('a service name that is a pattern matches nothing and takes no time', async () => {
    const p = put('m/x.conf', `${'a'.repeat(60_000)}\nhttp://real:10\n`), evil = one('evil', { dns: ['(a+)+$', '.*'], labels: { 'com.docker.compose.service': '(a|a)*b' } });
    expect((await draw(one('app', { binds: [p] }), evil)).hints).toEqual([]);
  });
});

describe('registry on this machine', () => {
  it('one that asks for a login is there', async () => {
    const s = http.createServer((_q, r) => { r.statusCode = 401; r.end('{"errors":[]}'); }); await new Promise<void>((r) => s.listen(0, '127.0.0.1', r));
    try { expect((await get(`/registry/local?port=${(s.address() as any).port}`)).json()).toMatchObject({ up: true, login: true, repos: [] }); } finally { s.close(); }
  });
});

describe('templates', () => {
  it('overwriting a copy does not follow a link somebody put there', async () => {
    mkdirSync(join(ws, 't')); writeFileSync(join(outside, 'mine.yaml'), 'mine\n'); symlinkSync(join(outside, 'mine.yaml'), join(ws, 't/compose.yaml'));
    expect((await over('t')).json().code).toBe('not_plain'); expect(readFileSync(join(outside, 'mine.yaml'), 'utf8')).toBe('mine\n');
    rmSync(join(ws, 't/compose.yaml')); symlinkSync(join(outside, 'new'), join(ws, 't/.env')); expect((await over('t')).statusCode).toBe(409); expect(existsSync(join(outside, 'new'))).toBe(false);
  });
  it('a compose.yaml elsewhere in the workspace that is a FIFO or no Compose file does not stop the page', async () => {
    fifo('x/compose.yaml'); put('y/compose.yaml', 'services:\n  a: { ports: 5 }\n  b:\n'); put('z/compose.yaml', '- 1\n'); put('y/template.yaml', readFileSync(join(import.meta.dirname, '../../templates', dir, 'template.yaml')));
    expect((await quick(() => app.inject({ method: 'GET', url: `/api/templates/${dir}/copies` }))).statusCode).toBe(200);
  });
});

describe('backups', () => {
  it('only ordinary files are listed, a broken link does not stop the list', async () => {
    put('backups/v.tar.gz', 'x'); symlinkSync('/nowhere', join(ws, 'backups/w.tar.gz')); mkdirSync(join(ws, 'backups/d.tar.gz'));
    expect((await get('/backups')).json().map((b: any) => b.file)).toEqual(['v.tar.gz']);
  });
});

describe('settings', () => {
  const set = async (payload: object) => (await app.inject({ method: 'PUT', url: '/api/settings', payload })).statusCode;
  it('a value DAC cannot start with is refused, and then nothing of the request is kept', async () => {
    for (const b of [{ port: 0 }, { port: 'x' }, { port: 80 }, { port: 70000 }, { theme: 'blue' }, { lang: 'xx' }, { lang: 'en', port: -1 }]) expect([b, await set(b)]).toEqual([b, 400]);
    expect((await get('/settings')).json()).toMatchObject({ lang: 'ko', theme: 'system', port: 8002 });
    expect(await set({ lang: 'en', theme: 'dark', port: 9000 })).toBe(200); expect((await get('/settings')).json()).toMatchObject({ lang: 'en', theme: 'dark', port: 9000 });
  });
});
