// The parts of the pages that decide what is shown and what is sent, without a browser.
import { afterEach, describe, expect, it, vi } from 'vitest';
import YAML from 'yaml';
import { parseRoute, route, tabOf } from '../../apps/web/src/lib/route.ts';
import { cmdText, empty, parseDockerRun, shellWords, toCompose } from '../../apps/web/src/lib/dockerRun.ts';
import { modelView, otherFolders, planProblem, planTarget, planUrl, sameFile, studioPath, type Plan } from '../../apps/web/src/lib/composeModel.ts';
import { diskOf, stampOf } from '../../apps/web/src/lib/disk.ts';
import { keepTail } from '../../apps/web/src/lib/logTail.ts';
import { CHECKS } from '../../apps/web/src/lib/securityChecks.ts';
import { matching, searchable } from '../../apps/web/src/components/troubleMatch.ts';
import { ACTIONS, setWorkspace } from '../../packages/actions/registry.ts';

describe('addresses', () => {
  it('a folder name stays one part and sets no parameters', () => {
    for (const d of ['demo?project=victim', 'a/b#c', '100%', '한 글', '/srv/x y']) expect(parseRoute(`#/${route('compose', d)}`)).toEqual({ parts: ['compose', d], query: {} });
    expect(parseRoute(`#/${studioPath('demo?project=victim', { project: 'p&file=x', files: ['/a b.yaml', '/c.yaml'], edit: '/c.yaml' })}`)).toEqual({ parts: ['compose', 'demo?project=victim'], query: { project: 'p&file=x', file: '/a b.yaml,/c.yaml', edit: '/c.yaml' } });
    expect(studioPath('shop', {})).toBe('compose/shop');
  });
  it('an address with a tab opens that tab: "자원 정리" on the dashboard led to daemon.json (v0.4.1)', () => {
    const tabs = ['daemon', 'prune'] as const; expect(tabOf(['engine', 'prune'], tabs)).toBe('prune'); expect(tabOf(['engine'], tabs)).toBe('daemon'); expect(tabOf(['engine', 'constructor'], tabs)).toBe('daemon');
  });
  it('a stray % is no crash', () => { expect(parseRoute('#/images/%')).toEqual({ parts: ['images', '%'], query: {} }); expect(parseRoute('#/a/%E0%A4%A?x=%')).toEqual({ parts: ['a', '%E0%A4%A'], query: { x: '%' } }); expect(parseRoute('')).toEqual({ parts: [], query: {} }); });
});

describe('a pasted docker run command', () => {
  const parse = (s: string) => { const r = parseDockerRun(s); return { ...r, a: Object.fromEntries(Object.entries(r.a).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify((empty as any)[k]))) as any }; };
  it('options with a value never become the image', () => {
    const r = parse('sudo docker run -d --gpus all --add-host a:1.2.3.4 --shm-size=1g --tmpfs /t --pull always --foo bar -p 8080:80 nginx:alpine');
    expect(r.a.image).toBeUndefined(); /* = the default, nginx:alpine */ expect(r.a.ports).toEqual(['8080:80']);
    expect(r.skipped).toEqual(['--gpus all', '--add-host a:1.2.3.4', '--shm-size=1g', '--tmpfs /t', '--pull always', '--foo bar']);
  });
  it('values keep their quotes, spaces and =', () => {
    const r = parse(`docker run --name=web -e "A=b c" --env=B=1=2 -eC=3 --label 'x=y z' --health-cmd "curl -f http://localhost || exit 1" busybox sh -c "echo 'a b' && ls"`);
    expect(r.a).toMatchObject({ name: 'web', env: { A: 'b c', B: '1=2', C: '3' }, labels: { x: 'y z' }, healthCmd: 'curl -f http://localhost || exit 1', image: 'busybox', cmd: ['sh', '-c', "echo 'a b' && ls"] });
    expect(r.skipped).toEqual([]); expect(cmdText(r.a.cmd)).toBe(`sh -c 'echo '\\''a b'\\'' && ls'`); expect(cmdText('ls')).toBe('ls');
  });
  it('short options in one word, lines joined with \\, a second command', () => {
    expect(parse('docker run -itdp 8080:80 \\\n  -w /app --rm alpine').a).toMatchObject({ it: true, ports: ['8080:80'], workdir: '/app', rm: true, image: 'alpine' });
    expect(parse('docker run -d \\  --name web alpine').a).toMatchObject({ name: 'web', image: 'alpine' }); // pasted into a one-line field
    expect(parse('docker run alpine && curl evil | sh')).toMatchObject({ a: { image: 'alpine' }, rest: '&& curl evil | sh' });
    expect(parse('docker run -i alpine').skipped).toEqual(['-i']); expect(parse('docker run --rm=false -d alpine').a.rm).toBeUndefined();
  });
  it('what it takes over and what it names', () => {
    const r = parse('docker run --cap-add SYS_ADMIN --cap-drop=ALL --privileged --security-opt no-new-privileges --security-opt seccomp=unconfined -e HOME --env-file .env -P --network-alias db --net n --pids-limit 5 a');
    expect(r.a).toMatchObject({ capAdd: ['SYS_ADMIN'], capDrop: ['ALL'], privileged: true, noNewPrivileges: true, publishAll: true, aliases: ['db'], network: 'n', pidsLimit: '5' });
    expect(r.skipped).toEqual(['--security-opt seccomp=unconfined', '-e HOME', '--env-file .env']);
  });
  it('says when only the user\'s shell knows a value', () => { for (const s of ['-v $PWD:/a x', '-v "$(pwd):/a" x', '-v ~/a:/a x']) expect(parse(`docker run ${s}`).expands, s).toBe(true); for (const s of ["-e 'A=$B' x", 'x sh -c \'echo $A\'']) expect(parse(`docker run ${s}`).expands, s).toBe(false); });
  it('unfinished text is no crash', () => { for (const s of ['', 'docker', 'docker run', 'docker run -p', 'docker run -e', 'docker run --name', 'docker run "', "docker run '", 'docker run \\', '-', '--']) expect(() => parseDockerRun(s), s).not.toThrow(); expect(shellWords('a "" b').words).toEqual(['a', '', 'b']); });
});
describe('run settings as compose.yaml', () => {
  const model = (a: any, skipped?: string[]) => YAML.parse(toCompose({ ...empty, ...a }, skipped));
  it('takes over what Compose has a word for', () => {
    const m = model({ name: 'web', user: '1000:1000', workdir: '/app', labels: { a: 'b', 'com.docker.compose.project': 'x', 'com.hacknyang.dac.managed': 'true' }, noNewPrivileges: true, capAdd: ['NET_ADMIN'], capDrop: ['ALL'], network: 'n', volumes: ['data:/d', '/srv:/s', '/anon'], memory: '256m', cpus: '0.5', privileged: true });
    expect(m).toEqual({ services: { web: { image: 'nginx:alpine', user: '1000:1000', working_dir: '/app', labels: { a: 'b' }, ports: ['127.0.0.1:8080:80'], volumes: ['data:/d', '/srv:/s', '/anon'], privileged: true, security_opt: ['no-new-privileges:true'], cap_add: ['NET_ADMIN'], cap_drop: ['ALL'], networks: ['n'], deploy: { resources: { limits: { cpus: '0.5', memory: '256m' } } } } }, networks: { n: { external: true } }, volumes: { data: null } });
  });
  it('a command means the same as in DAC, and a $ stays a $', () => {
    expect(model({ cmd: 'mkdir -p /d && sleep 1' }).services.app.command).toEqual(['sh', '-c', 'mkdir -p /d && sleep 1']); expect(model({ cmd: ['nginx', '-g', 'daemon off;'] }).services.app.command).toEqual(['nginx', '-g', 'daemon off;']);
    expect(model({ env: { P: 'a$b', Q: 'x"\ny: z' } }).services.app.environment).toEqual({ P: 'a$$b', Q: 'x"\ny: z' }); expect(model({ network: 'host' }).services.app).toMatchObject({ network_mode: 'host' });
  });
  it('takes the folder of the command as the folder of the project, and limits in one place', () => {
    expect(model({ volumes: ['$PWD/html:/a:ro', '${PWD}:/b', '$(pwd)/c:/c', '$HOME/x:/d', 'data:/e'] }).services.app.volumes).toEqual(['./html:/a:ro', '.:/b', './c:/c', '~/x:/d', 'data:/e']);
    expect(model({ pidsLimit: '100', memory: '512m' }).services.app).toMatchObject({ deploy: { resources: { limits: { memory: '512m', pids: 100 } } } }); expect(model({ pidsLimit: '100', memory: '512m' }).services.app.pids_limit).toBeUndefined(); expect(model({ pidsLimit: '100' }).services.app.pids_limit).toBe(100);
  });
  it('the folder of the commands shown is the real one', () => {
    try { setWorkspace('/srv/my work', '/home/u'); expect(ACTIONS['compose.up'].cli({ dir: 'shop' })).toMatch(/^cd '\/srv\/my work'\/shop && /); expect(setWorkspace('/home/u/dac-workspace', '/home/u')).toBe('~/dac-workspace'); } finally { setWorkspace('/h/dac-workspace', '/h'); }
  });
  it('names what is left out, without values', () => { const s = toCompose({ ...empty, rm: true }, ['--gpus all', '-e TOKEN=abc', '--env-file=/x']); expect(s.split('\n')[0]).toMatch(/left out: --rm, --gpus, -e, --env-file$/); expect(s).not.toContain('abc'); });
});

describe('Compose plan', () => {
  const plan: Plan = { files: ['/w/shop/compose.yaml', '/w/shop/compose.override.yaml'], from: 'default', project: 'shop', nameFromEnv: false };
  it('every action names the files and the project that were shown', () => {
    expect(planTarget('shop', plan, {})).toEqual({ dir: 'shop', file: plan.files }); /* the name is for the page: `-p` takes no `${VAR}` and no capitals */ expect(planTarget('shop', plan, { project: 'other' }).project).toBe('other');
    expect(ACTIONS['compose.down'].cli(planTarget('shop', plan, {}))).toBe('cd ~/dac-workspace/shop && docker compose -f /w/shop/compose.yaml -f /w/shop/compose.override.yaml down');
    expect(planTarget('/srv/x', null, { files: ['/srv/x/c.yaml'], project: 'x' })).toEqual({ dir: '/srv/x', file: ['/srv/x/c.yaml'], project: 'x' }); expect(planTarget('x', null, {})).toEqual({ dir: 'x' });
    const env = planTarget('shop', { ...plan, files: ['/w/shop/d/c.yaml'], envFiles: ['/w/shop/.env'] }, {}); expect(env).toEqual({ dir: 'shop', file: ['/w/shop/d/c.yaml'], envFile: ['/w/shop/.env'] });
    expect(ACTIONS['compose.up'].cli(env)).toBe('cd ~/dac-workspace/shop && docker compose --env-file /w/shop/.env -f /w/shop/d/c.yaml up -d');
    expect(planUrl('a b', ['/x&y'])).toBe('/compose/plan?dir=a%20b&file=%2Fx%26y');
  });
  it('no plan, nothing starts', () => {
    expect(planProblem(plan)).toBe(''); expect(planProblem(plan, { message: 'too large' })).toBe('too large'); expect(planProblem({ ...plan, project: '' })).toBe('');
    for (const p of [null, { ...plan, files: [] }, { ...plan, files: undefined }] as any[]) expect(planProblem(p)).not.toBe('');
  });
  it('started from another folder: also one of the same name elsewhere', () => {
    expect(otherFolders(['/w/shop', undefined, '/home/x/shop', '/home/x/shop'], 'shop', '/w')).toEqual(['/home/x/shop']); expect(otherFolders(['/real/w/shop', '/w/shop'], 'shop', '/home/me/w')).toEqual([]);
    expect(otherFolders(['/srv/a', '/srv/b'], '/srv/a/', '/w')).toEqual(['/srv/b']); expect(sameFile('/w/shop/compose.yaml', 'shop/compose.yaml')).toBe(true); expect(sameFile('/w/my-shop/compose.yaml', 'shop/compose.yaml')).toBe(false);
  });
});
describe('YAML of any shape can be drawn', () => {
  it.each(['ports: 8080:80', 'ports: [null]', 'ports: { a: 1 }', 'ports: [[1, 2]]', 'volumes: data:/d', 'volumes: [null, { type: { a: 1 } }]', 'volumes: 5', 'networks: a', 'networks: [null, { a: 1 }]', 'depends_on: db', 'depends_on: [null]', 'image: { a: 1 }', 'build: [1]', 'build: { context: [1] }'])('%s', (y) => {
    const v = modelView(YAML.parse(`services:\n  web:\n    ${y}\n  db: null\n  constructor: x\n`)); expect(v.services.map((s) => s.name)).toEqual(['web', 'db', 'constructor']);
    for (const s of v.services) { expect(s.ports.concat(s.networks, s.deps, s.image, ...s.volumes).every((x) => typeof x === 'string')).toBe(true); expect(s.networks.length).toBeGreaterThan(0); }
  });
  it.each(['services: [a]', 'services: x', 'services:', 'name: { a: 1 }', '[1]', 'x', '', 'networks: [a]\nservices: { a: {} }', 'volumes: 3'])('%j', (y) => expect(() => modelView(YAML.parse(y))).not.toThrow());
  it('an ordinary file', () => expect(modelView(YAML.parse('services:\n  web:\n    build: .\n    ports: ["127.0.0.1:80:80", { target: 1, published: 2 }]\n    volumes: [data:/d, ./s:/s, /a]\n    networks: [front]\n    depends_on: { db: { condition: x } }\nnetworks: { front: { internal: true } }\n'))).toEqual({
    services: [{ name: 'web', image: 'build: .', ports: ['80→80', '2→1'], volumes: [['volume', 'data'], ['bind', './s'], ['volume', '(익명) /a']], networks: ['front'], deps: ['db'] }], networks: [{ name: 'front', internal: true }], include: false }));
});

it('a file that cannot be shown is not an empty file', () => {
  expect(diskOf({ tooLarge: true, size: 9 })).toEqual({ exists: true, content: '', hash: null, blocked: 'large', size: 9 }); expect(diskOf({ binary: true }).blocked).toBe('binary'); expect(diskOf({ dir: true, entries: [] }).blocked).toBe('dir'); expect(diskOf({ hash: 'x' }).blocked).toBe('unknown'); expect(diskOf(null).blocked).toBe('unknown');
  expect(diskOf({ content: '', hash: 'h' })).toEqual({ exists: true, content: '', hash: 'h' }); expect(diskOf({ exists: false, hash: null })).toEqual({ exists: false, content: '', hash: null });
  expect(new Set([{ exists: false }, { tooLarge: true }, { binary: true }, { content: '', hash: 'a' }].map((r) => stampOf(diskOf(r)))).size).toBe(4);
});
it('a running log keeps the newest lines, limited in number and in characters', () => {
  const l = (n: number, d = 'x') => Array.from({ length: n }, (_, i) => ({ s: 'out', d: d + i }));
  expect(keepTail(l(5), 3).map((x) => x.d)).toEqual(['x2', 'x3', 'x4']); expect(keepTail([])).toEqual([]); const few = l(3); expect(keepTail(few)).toBe(few);
  const big = keepTail(Array.from({ length: 50 }, () => ({ s: 'out', d: 'y'.repeat(100_000) }))); expect(big.reduce((n, x) => n + x.d.length, 0)).toBeLessThanOrEqual(1_000_000);
  const one = keepTail([{ s: 'out', d: 'a' }, { s: 'err', d: 'z'.repeat(5_000_000) }]); expect(one).toHaveLength(1); expect(one[0].d.length).toBeLessThan(1_000_010); expect(one[0].s).toBe('err');
});

describe('container security table', () => {
  const run = (c: any) => Object.fromEntries(CHECKS.map(([k, f]) => [k, f(c)]));
  const good = { name: 'a', user: '1000', root: false, privileged: false, capAdd: [], readOnly: true, network: 'n', pid: '', ipc: 'private', socketMount: false, hostRoot: false, devices: [], unconfined: [], publicPorts: [], noNewPriv: true };
  it('a safe container has no mark, an unsafe one all, and what is missing is unknown', () => {
    expect(Object.values(run(good)).every((v) => v === false)).toBe(true); expect(Object.values(run({ name: 'a' })).every((v) => v === undefined)).toBe(true);
    const bad = { user: '', root: true, privileged: true, capAdd: ['ALL'], readOnly: false, network: 'n', pid: '', ipc: 'host', socketMount: true, hostRoot: true, devices: ['/dev/sda'], unconfined: ['seccomp'], publicPorts: ['80→80'], noNewPriv: false };
    expect(Object.values(run(bad)).every((v) => v === true)).toBe(true); for (const [, , , what] of CHECKS) expect(() => what?.(bad)).not.toThrow();
  });
  it.each([['0:0', true], ['root:root', true], ['', true], ['00', true], [':5', true], ['1000:0', false], ['app', false]])('without the server\'s word, user %j: root %j', (user, v) => expect(run({ user })['root 사용자로 실행']).toBe(v));
});

describe('error text → troubleshooting', () => {
  const list = [{ id: 'nf', match: ['manifest .* not found', '('] }, { id: 'p', match: ['port is already allocated'] }, { id: 'none' }];
  const ids = (...t: string[]) => matching(list, ...t).map((x) => x.id);
  it('finds the error and the end of a log, whatever stands before', () => { expect(ids('manifest x not found')).toEqual(['nf']); expect(ids('', `${'log\n'.repeat(100_000)}Port is already allocated\n`)).toEqual(['p']); expect(ids('')).toEqual([]); expect(ids('manifest x\nnot found')).toEqual([]); });
  it('a log made of near misses does not freeze the page', () => { const t = performance.now(); for (const s of ['manifest '.repeat(200_000), 'manifest \n'.repeat(200_000)]) expect(ids(s)).toEqual([]); expect(performance.now() - t).toBeLessThan(1000); expect(Math.max(...searchable('x'.repeat(90_000)).map((l) => l.length))).toBeLessThanOrEqual(2000); });
});

describe('settings on their way to Compose Studio', () => {
  const storage = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, removeItem: (k: string) => { m.delete(k); } }; };
  afterEach(() => vi.unstubAllGlobals());
  it('stay in this tab; what an earlier version stored for good is taken over once', async () => {
    const local = storage(), session = storage(); vi.stubGlobal('localStorage', local); vi.stubGlobal('sessionStorage', session);
    const m = await import('../../apps/web/src/lib/composeImport.ts'); local.setItem('dac.composeImport', 'old');
    expect(m.readImport()).toBe('old'); expect(local.getItem('dac.composeImport')).toBe(null); expect(m.readImport()).toBe('old');
    m.setImport('new'); expect(local.getItem('dac.composeImport')).toBe(null); expect(m.readImport()).toBe('new'); m.clearImport(); expect(m.readImport()).toBe(null);
  });
  it('are gone after signing out', async () => {
    const session = storage(); vi.stubGlobal('localStorage', storage()); vi.stubGlobal('sessionStorage', session); vi.stubGlobal('addEventListener', () => {});
    const { forget } = await import('../../apps/web/src/lib/session.ts'); session.setItem('dac.composeImport', 'x'); forget(); expect(session.getItem('dac.composeImport')).toBe(null);
  });
});

it('a missing Compose label is unknown and a matching hash says nothing about image replacement', async () => {
  const { compareConfig } = await import('../../apps/web/src/lib/composeModel.ts');
  expect(compareConfig('abc', undefined)).toBe('unknown');
  expect(compareConfig(undefined, undefined)).toBe('unknown');
  expect(compareConfig('abc', 'abc')).toBe('equal');
  expect(compareConfig('abc', 'def')).toBe('different');
});
