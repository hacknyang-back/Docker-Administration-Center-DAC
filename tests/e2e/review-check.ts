// What the review of 2026-12-25 changed, on a real Engine (no browser): terminals that end, clean-up that spares the user's own containers, private
// backups, secret build arguments, and DAC's own reading of .dockerignore and of Compose files compared with what Docker does.
// Usage: node tests/e2e/review-check.ts [--base http://127.0.0.1:8002]     DAC_DATA_DIR / DAC_WORKSPACE: those of the running DAC
// Everything it makes is called dacreview<pid> and removed at the end. Needs busybox:latest and ubuntu:22.04 (pulled by Docker when missing).
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import WebSocket from 'ws';

const i = process.argv.indexOf('--base'), base = i > 0 ? process.argv[i + 1] : `http://127.0.0.1:${process.env.DAC_PORT || 8002}`;
const data = process.env.DAC_DATA_DIR || join(process.env.XDG_DATA_HOME || join(homedir(), '.local/share'), 'dac'), ws = process.env.DAC_WORKSPACE || join(homedir(), 'dac-workspace');
const token = readFileSync(join(data, 'token'), 'utf8').trim(), P = `dacreview${process.pid}`, dir = join(ws, P);
let failed = 0, n = 0;
const check = (name: string, ok: unknown, detail: unknown = '') => { n++; if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  → ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`.slice(0, 600)}`); };
const docker = (...a: string[]) => execFileSync('docker', a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const until = async (f: () => unknown, ms = 8000) => { for (const t = Date.now(); Date.now() - t < ms; await sleep(100)) if (await f()) return true; return false; };
const api = async (method: string, path: string, body?: object, key = token) => { const r = await fetch(`${base}/api${path}`, { method, headers: { Authorization: `Bearer ${key}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body && JSON.stringify(body) }); return { status: r.status, j: await r.json().catch(() => null) as any }; };
/** An action as its button runs it: the finished job, or the direct answer. */
const act = async (id: string, args: object) => { const r = await api('POST', `/actions/${id}`, { args }); if (!r.j?.jobId || r.j.result) return r.j; let j: any; await until(async () => !['queued', 'running'].includes((j = (await api('GET', `/jobs/${r.j.jobId}`)).j).status), 120_000); return j; };
const put = (path: string, text: string) => { const p = join(dir, path); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, text); };
const signIn = async () => { const c = /#login=(\w+)$/.exec((await fetch(`${base}/?token=${token}`, { redirect: 'manual' })).headers.get('location') ?? '')?.[1]; return ((await (await fetch(`${base}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: c }) })).json()) as any).key as string; };
const terminal = (key: string, c = P, shell = 'sh') => new Promise<WebSocket>((r, no) => { const w = new WebSocket(`${base.replace('http', 'ws')}/ws/exec/${c}?shell=${shell}`, ['dac', key]); w.once('message', () => r(w)); w.on('error', no); });
const inside = (c = P) => docker('top', c, '-eo', 'pid,args').split('\n').slice(1).map((l) => l.trim().replace(/^\d+\s+/, ''));

mkdirSync(dir, { recursive: true });
try {
  // ── terminal
  docker('run', '-d', '--init', '--name', P, 'busybox', 'sleep', '3600'); const idle = inside().length;
  let w = await terminal(token); await sleep(300); check('a terminal runs a shell in the container', inside().length > idle, inside());
  w.send('echo half'); await sleep(200); w.close(); check('closing the page ends the shell', await until(() => inside().length === idle), inside());
  w = await terminal(token); await sleep(300); w.send('sleep 777\n'); await until(() => inside().some((x) => /sleep 777/.test(x))); const key = await signIn(); w.close(); w = await terminal(key); await sleep(300); w.send('sleep 888\n');
  check('a program in a closed terminal goes on', await until(() => inside().some((x) => /sleep 888/.test(x))) && inside().some((x) => /sleep 777/.test(x)), inside());
  await api('POST', '/logout', {}, key); check('a log-out stops the program of its terminal', await until(() => !inside().some((x) => /sleep 888/.test(x))) , inside());

  // bash is what most images have, and it is stricter: what arrives together with an interrupt, or while a program runs, is lost to it
  docker('run', '-d', '--init', '--name', `${P}-bash`, 'ubuntu:22.04', 'sleep', '3600'); const B = `${P}-bash`, rest = inside(B).length, alone = (ms: number) => until(() => inside(B).length === rest, ms);
  for (const [what, typed] of [['idle', ''], ['with an open quote', 'echo "half\n'], ['behind a program that ends', 'sleep 4\n']]) { w = await terminal(token, B, 'bash'); await sleep(300); w.send(typed); await sleep(300); w.close(); check(`bash ${what}: closing the page ends it`, await alone(12_000), inside(B)); }
  for (const [what, typed] of [['idle', ''], ['with a program', 'sleep 999\n']]) { const k = await signIn(); w = await terminal(k, B, 'bash'); await sleep(300); w.send(typed); await sleep(300); await api('POST', '/logout', {}, k); check(`bash ${what}: a log-out ends it`, await alone(5000), inside(B)); }

  // ── volumes and backups
  docker('volume', 'create', P); docker('run', '--rm', '-v', `${P}:/d`, 'busybox', 'sh', '-c', 'echo private > /d/f; chmod 600 /d/f');
  const b = await act('volume.backup', { name: P }), file = b?.result?.file ?? (await api('GET', '/backups')).j.map((x: any) => x.file).filter((f: string) => f.startsWith(P)).map((f: string) => join(ws, 'backups', f))[0];
  check('a backup and its folder are private', file && (statSync(file).mode & 0o077) === 0 && (statSync(dirname(file)).mode & 0o077) === 0 && statSync(file).uid === process.getuid!(), [file, b]);
  docker('run', '--rm', '-v', `${P}:/d`, 'busybox', 'rm', '/d/f'); await act('volume.restore', { name: P, file: file.split('/').at(-1) });
  check('… and can be restored', docker('run', '--rm', '-v', `${P}:/d`, 'busybox', 'cat', '/d/f') === 'private'); rmSync(file, { force: true });

  // ── building: labels, secrets, the preview of the build context
  put('Dockerfile', 'FROM busybox\nARG DB_PASSWORD\nARG MODE\nRUN echo "$MODE-$DB_PASSWORD" | md5sum > /sum\nCOPY . /ctx\n');
  put('.dockerignore', '# comment\n**/.env\n*.log\n!keep.log\nkeys\n!keys/public.pem\n/top\nd?c\n[a-b]x\nsub/**/deep\n\\!odd\n');
  for (const f of ['.env', 'a/.env', 'a/my.env', 'x.log', 'keep.log', 'a/x.log', 'keys/public.pem', 'keys/server.pem', 'top', 'a/top', 'doc', 'd/c', 'ax', 'cx', 'sub/deep/f', 'sub/m/n/deep', 'sub/deeper', '!odd']) put(f, '');
  const built = await act('build.run', { dir: P, tag: P, lab: P, buildArgs: { DB_PASSWORD: 'hunter2', MODE: 'dev' } }); check('build with a secret argument succeeds', built.status === 'success', built.log);
  const want = execFileSync('md5sum', { input: 'dev-hunter2\n', encoding: 'utf8' }).slice(0, 32); check('the secret argument reached the build', docker('run', '--rm', P, 'cat', '/sum').startsWith(want)); check('… and is not in the record', !JSON.stringify(built).includes('hunter2'));
  const sent = docker('run', '--rm', P, 'sh', '-c', 'cd /ctx && find . -type f').split('\n').map((x) => x.slice(2)).filter((x) => x !== '.dac-build-meta.json').sort(), shown = (await api('GET', `/files/context?path=${P}`)).j.included.map((x: any) => x.path).filter((x: string) => x !== '.dac-build-meta.json').sort();
  check('the .dockerignore preview is what Docker sent', JSON.stringify(sent) === JSON.stringify(shown), { docker: sent.filter((x) => !shown.includes(x)), dac: shown.filter((x: string) => !sent.includes(x)) });

  // ── clean-up
  docker('tag', P, `${P}-old`); docker('run', '-d', '--name', `${P}-mine`, P, 'sleep', '3600');
  put('old/Dockerfile', `FROM busybox\nLABEL com.hacknyang.dac.managed=true com.hacknyang.dac.lab=${P}\n`); docker('build', '-q', '-t', `${P}-v033`, join(dir, 'old')); docker('run', '-d', '--name', `${P}-mine2`, `${P}-v033`, 'sleep', '3600'); // an image as DAC v0.3.3 labelled it
  await act('container.run', { image: 'busybox', name: `${P}-lab`, cmd: ['sleep', '3600'], detach: true, lab: P }); await act('container.run', { image: `${P}-v033`, name: `${P}-lab2`, cmd: ['sleep', '3600'], detach: true, lab: P });
  const names = () => docker('ps', '-a', '--format', '{{.Names}}').split('\n').filter((x) => x.startsWith(P)).sort().join(); const before = names(); const c = await act('lab.cleanup', { lab: P });
  check('cleaning up a lab removes its containers and spares those started from a terminal', before === [P, `${P}-bash`, `${P}-lab`, `${P}-lab2`, `${P}-mine`, `${P}-mine2`].join() && names() === [P, `${P}-bash`, `${P}-mine`, `${P}-mine2`].join(), [before, names(), c]);

  // ── Compose: DAC names the files; the result has to be what Docker finds by itself
  const compose = (d: string, text: string, env = '') => { put(`${d}/compose.yaml`, text); if (env) put(`${d}/.env`, env); };
  compose('c1', 'services: { a: { image: busybox } }\n'); put('c1/compose.override.yaml', 'services: { b: { image: busybox } }\n'); compose('C 2.x', 'services: { a: { image: busybox } }\n');
  compose('c3', 'services: { a: { image: "busybox:${T:-none}" } }\n', 'COMPOSE_FILE=compose.yaml:more.yaml\nCOMPOSE_PROFILES=p\nT=latest\n'); put('c3/more.yaml', 'name: named\nservices: { b: { image: busybox, profiles: [p] }, c: { image: busybox, profiles: [q] } }\n'); compose('c4', 'name: x\nservices: { a: { image: busybox } }\n', 'COMPOSE_PROJECT_NAME=fromenv\n');
  compose('c5', 'name: MyApp\nservices: { a: { image: busybox } }\n'); compose('c6', 'name: "${PRJ:-foo}-x"\nservices: { a: { image: busybox } }\n'); put('c7/.env', 'COMPOSE_FILE=docker/compose.yaml\nCOMPOSE_PROJECT_NAME=outer\nT=latest\n'); compose('c7/docker', 'services: { a: { image: "busybox:${T:-none}", environment: { U: "${U:-none}" } } }\n', 'T=inner\nU=inner\n');
  compose('c8', 'services: { a: { image: busybox } }\n', 'COMPOSE_PROJECT_NAME=${NOBODY:-zz}\n');
  for (const d of ['c1', 'C 2.x', 'c3', 'c4', 'c5', 'c6', 'c7', 'c8']) {
    const own = JSON.parse(execFileSync('docker', ['compose', 'config', '--format', 'json'], { cwd: join(dir, d), encoding: 'utf8' })), got = await act('compose.config', { dir: `${P}/${d}` }), model = got?.result?.model, plan = (await api('GET', `/compose/plan?dir=${encodeURIComponent(`${P}/${d}`)}`)).j;
    check(`compose in "${d}": same services, project and name as in a terminal`, JSON.stringify(own) === JSON.stringify(model) && plan.project === own.name, { own, model, plan });
  }
  const outer = spawnSync('docker', ['compose', 'config', '-q'], { cwd: (mkdirSync(join(dir, 'c1/inner')), join(dir, 'c1/inner')) }).status; const inner = await api('GET', `/compose/plan?dir=${P}/c1/inner`);
  check('a folder without a Compose file: Docker would take the one above, DAC says there is none', outer === 0 && inner.status === 400, [outer, inner]);
} finally {
  const quiet = (...a: string[]) => { try { docker(...a); } catch { /* not there */ } };
  for (const x of ['', '-bash', '-mine', '-mine2', '-lab', '-lab2']) quiet('rm', '-f', P + x); quiet('volume', 'rm', '-f', P); for (const x of ['', '-old', '-v033']) quiet('rmi', '-f', P + x);
  rmSync(dir, { recursive: true, force: true });
}
console.log(JSON.stringify({ total: n, failed })); process.exit(failed ? 1 : 0);
