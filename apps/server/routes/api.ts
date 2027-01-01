import type { FastifyInstance } from 'fastify';
import { chmodSync, lstatSync, readFileSync, readdirSync, statSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, dirname, relative, resolve } from 'node:path';
import { spawn } from 'node:child_process';
import { api, engineState, conn, refreshContext, apiPath, gone } from '../adapters/docker.ts';
import { systemInfo, preflight, plugins, diagnostics, cpuPercent } from '../adapters/system.ts';
import { run, sh } from '../lib/exec.ts';
import { execute, wsPath, projectPath, planOf, projectName, dockerCli } from '../actions.ts';
import { readRegular, textOf, writeInPlace } from '../lib/files.ts';
import { createHash } from 'node:crypto';
import { listJobs, getJob, cancelJob } from '../lib/jobs.ts';
import { helperMode, helperState, checkPassword } from '../lib/privileged.ts';
import { db, getSetting, setSetting, WORKSPACE, DATA_DIR, ROOT } from '../lib/store.ts';
import * as content from '../lib/content.ts';
import { copies, copyTemplate, verifyTemplate } from '../lib/templates.ts';
import { evalAll, evalGoals, httpCheck, stateOf } from '../lib/verify.ts';
import { exposure } from '../lib/exposure.ts';
import { ACTIONS, cancelInfo, setWorkspace } from '../../../packages/actions/registry.ts';

setWorkspace(WORKSPACE, homedir());
const PKGS = ['docker-ce', 'docker-ce-cli', 'containerd.io', 'docker-buildx-plugin', 'docker-compose-plugin', 'docker-ce-rootless-extras', 'docker.io'];

let statusCache: { at: number; v: unknown } | null = null;
async function status(force = false) {
  if (!force && statusCache && Date.now() - statusCache.at < 3000) return statusCache.v;
  await refreshContext().catch(() => {});
  const [engine, { compose, buildx, missing }, diag, helper] = await Promise.all([
    engineState(), plugins(), diagnostics(), helperState(),
  ]);
  const v = { engine: engine.state, detail: engine.detail, version: engine.version, compose, buildx, missing, ...conn(), group: diag.group, helper: helper.mode, helperInfo: helper };
  statusCache = { at: Date.now(), v };
  return v;
}

// Read-only Engine API proxy (GET only) — the UI shows these exact paths to learners.
const READ_OK = /^\/(version|info|system\/df|containers\/json|containers\/[\w.-]+\/(json|top|changes|logs)|images\/json|images\/[^?]+\/(json|history)|networks(\/[\w.-]+)?|volumes(\/[\w.-]+)?|exec\/\w+\/json|plugins|distribution\/[^?]+\/json)$/;

// Read-only CLI commands (things the Engine API does not expose).
const CLI_READ: Record<string, string[]> = {
  'compose-ls': ['compose', 'ls', '--all', '--format', 'json'],
  'buildx-ls': ['buildx', 'ls'],
  'buildx-du': ['buildx', 'du'],
  'buildx-inspect': ['buildx', 'inspect'],
  'context-ls': ['context', 'ls', '--format', 'json'],
  'system-df-v': ['system', 'df', '-v', '--format', 'json'],
  'versions': ['version', '--format', 'json'],
};

/** State word of a systemd unit. systemctl exits non-zero for "inactive"/"disabled" but prints the word, so sh() would lose it; '' = could not ask. */
const unit = async (verb: string, u: string) => (await run('systemctl', [verb, u], { timeoutMs: 8000 })).stdout.trim();
const fileHash = (s: string | Buffer) => createHash('sha256').update(s).digest('hex').slice(0, 16);

export async function apiRoutes(app: FastifyInstance) {
  app.get('/status', async (req) => status((req.query as any).fresh === '1'));
  app.get('/system', async () => ({ ...(await systemInfo()), cpuPercent: cpuPercent() }));
  app.get('/system/cpu', async () => ({ cpu: cpuPercent(), load: (await import('node:os')).loadavg() }));
  app.get('/meta', async () => ({ version: JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version, dataDir: DATA_DIR, workspace: WORKSPACE, home: homedir(), root: ROOT, node: process.version }));

  // ── Installation Center
  app.get('/install/preflight', async () => preflight());
  app.get('/install/diagnostics', async () => diagnostics());
  app.get('/install/state', async () => {
    const r = await run('dpkg-query', ['-W', '-f=${Package}\t${Status}\t${Version}\n', ...PKGS]);
    const pkgs = r.stdout.split('\n').filter(Boolean).map((l) => { const [name, st, ver] = l.split('\t'); return { name, installed: st.endsWith(' installed'), version: ver }; });
    const [active, enabled, cActive, cEnabled, sockActive, runc, ctrd] = await Promise.all([
      unit('is-active', 'docker'), unit('is-enabled', 'docker'), unit('is-active', 'containerd'), unit('is-enabled', 'containerd'),
      unit('is-active', 'docker.socket'), sh('runc', ['--version']), sh('containerd', ['--version'])]);
    const sources = existsSync('/etc/apt/sources.list.d/docker.sources') ? readFileSync('/etc/apt/sources.list.d/docker.sources', 'utf8') : null;
    const legacyList = existsSync('/etc/apt/sources.list.d/docker.list');
    const daemonJson = existsSync('/etc/docker/daemon.json') ? (() => { try { return readFileSync('/etc/docker/daemon.json', 'utf8'); } catch { return '(읽기 권한 없음)'; } })() : null;
    const ce = pkgs.find((p) => p.name === 'docker-ce' && p.installed);
    const method = ce ? (sources || legacyList ? 'apt-repo' : 'manual-or-script') : pkgs.find((p) => p.name === 'docker.io' && p.installed) ? 'ubuntu-docker.io' : null;
    return { pkgs, method, service: { docker: active, dockerEnabled: enabled, containerd: cActive, containerdEnabled: cEnabled, socket: sockActive }, runc: runc.split('\n')[0], containerd: ctrd, sources, legacyList, daemonJson };
  });
  app.get('/install/versions', async () => {
    const out = await sh('apt-cache', ['madison', 'docker-ce']);
    return out.split('\n').filter(Boolean).map((l) => l.split('|')[1]?.trim()).filter(Boolean);
  });
  app.get('/install/convenience-script', async () => {
    const r = await run('curl', ['-fsSL', '--max-time', '15', 'https://get.docker.com']);
    if (r.code) throw Object.assign(new Error('get.docker.com 에 접근할 수 없습니다'), { statusCode: 502 });
    // run what was received, not a file that could be another one by then: a container with the workspace mounted could change it there
    const dry = await run('sh', ['-s', '--', '--dry-run'], { input: r.stdout, timeoutMs: 60000 });
    const saved = join(DATA_DIR, 'get-docker.sh');
    writeFileSync(saved, r.stdout, { mode: 0o600 });
    return { script: r.stdout, dryRun: dry.stdout + dry.stderr, saved };
  });
  app.post('/sudo/check', async (req) => ({ ok: await checkPassword((req.body as any)?.password ?? '') }));
  app.get('/helper', async () => ({ mode: await helperMode() }));
  // Relaunch DAC through `sg docker` so a fresh docker-group membership applies without logout.
  app.post('/system/relaunch', async (_req, reply) => {
    const d = await diagnostics();
    if (!d.group.member) return reply.code(409).send({ error: 'not_member', message: 'docker 그룹 소속이 아닙니다.' });
    reply.send({ ok: true });
    setTimeout(() => {
      const word = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`; // a folder name with $( ) or ` is a name here too
      const log = join(DATA_DIR, 'server.log'); try { chmodSync(log, 0o600); } catch { /* not there yet */ }
      const cmd = `(umask 077; : >> ${word(log)}); sleep 1; cd ${word(ROOT)} && exec ${word(process.execPath)} apps/server/main.ts >> ${word(log)} 2>&1`;
      spawn('sg', ['docker', '-c', cmd], { detached: true, stdio: 'ignore' }).unref();
      process.exit(0);
    }, 300);
  });

  // ── Actions (Registry-driven)
  app.get('/actions', async () => Object.values(ACTIONS).map(({ cli: _c, api: _a, ...rest }) => rest));
  app.post('/actions/:id', async (req) => {
    const { id } = req.params as { id: string };
    const b = (req.body ?? {}) as { args?: any; password?: string };
    return execute(id, b.args ?? {}, b.password);
  });
  app.get('/jobs', async (req) => {
    const n = Number((req.query as any).limit ?? 200); // ZAP: limit=' reached SQLite as NaN → 500 with the driver's error text
    if (!Number.isInteger(n) || n < 1) throw Object.assign(new Error('bad limit'), { statusCode: 400 });
    return listJobs(Math.min(n, 1000), (req.query as any).action);
  });
  app.get('/jobs/:id', async (req) => getJob((req.params as any).id) ?? { error: 'not_found' });
  app.post('/jobs/:id/cancel', async (req, reply) => {
    const { id } = req.params as any;
    const how = cancelInfo((getJob(id) as { action?: string } | undefined)?.action ?? '');
    if (how.kind === 'never') return reply.code(409).send({ error: 'not_cancellable', message: how.note.ko });
    return { ok: cancelJob(id) };
  });

  // ── Docker reads
  app.get('/docker/*', async (req, reply) => {
    const path = '/' + (req.params as any)['*'];
    if (!READ_OK.test(path)) return reply.code(403).send({ error: 'forbidden', message: 'read-only proxy: ' + path });
    const query = req.query as Record<string, string>;
    const data = await api('GET', path, { query });
    reply.header('X-DAC-API', `GET ${apiPath(path, query)}`);
    return data;
  });
  app.get('/topology', async () => (await import('../lib/topology.ts')).topology());
  app.post('/compose/observe', async (req) => (await import('../lib/lesson.ts')).lesson(req.body as any));
  app.get('/cli/:name', async (req, reply) => {
    const name = (req.params as any).name as string;
    const args = CLI_READ[name];
    if (!args) return reply.code(404).send({ error: 'unknown' });
    const r = await dockerCli(args, undefined, { allowFail: true, timeoutMs: name === 'system-df-v' ? 120_000 : 30_000 });
    const t = r.stdout.trim();
    const perLine = () => t.split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return l; } });
    // `context ls --format json` prints one object per line: always a list, even with a single context
    let data: unknown = t;
    try { data = name === 'context-ls' || !/^[[{]/.test(t) ? perLine() : JSON.parse(t); } catch { /* text */ }
    // failed (daemon down, plugin missing): no data, so screens show "—" + stderr instead of an empty list ("0 projects")
    return { cmd: 'docker ' + args.join(' '), code: r.code, data: r.code === 0 ? data : null, stderr: r.stderr };
  });
  // --format / --filter playground: fixed list commands only; template and filters are argv items (no shell).
  const FORMAT_CMDS: Record<string, string[]> = { ps: ['ps', '-a'], images: ['images'], networks: ['network', 'ls'], volumes: ['volume', 'ls'] };
  app.post('/cli-format', async (req) => {
    const { cmd, format, filters } = (req.body ?? {}) as { cmd?: string; format?: string; filters?: string[] };
    const base = FORMAT_CMDS[cmd ?? ''];
    if (!base || typeof format !== 'string' || format.length > 300 || !Array.isArray(filters ?? []) || (filters ?? []).some((f) => typeof f !== 'string' || !/^\w[\w.-]*=[^\s]{0,120}$/.test(f)))
      throw Object.assign(new Error('bad request'), { statusCode: 400 });
    const args = [...base, ...(filters ?? []).flatMap((f) => ['--filter', f]), ...(format ? ['--format', format] : [])];
    const r = await dockerCli(args, undefined, { allowFail: true, timeoutMs: 30_000 });
    return { cmd: 'docker ' + args.map((a) => (/[\s{}"'|]/.test(a) ? `'${a.replace(/'/g, `'\\''`)}'` : a)).join(' '), code: r.code, stdout: r.stdout.slice(0, 20000), stderr: r.stderr.slice(0, 4000) };
  });
  app.get('/images/:ref/manifest', async (req) => {
    const ref = (req.params as any).ref;
    // first char not '-': it would reach the CLI as an option
    if (!/^\w[\w./:@-]*$/.test(ref)) throw Object.assign(new Error('bad ref'), { statusCode: 400 });
    const r = await dockerCli(['buildx', 'imagetools', 'inspect', '--raw', ref], undefined, { allowFail: true, timeoutMs: 60_000 });
    return { cmd: `docker buildx imagetools inspect --raw ${ref}`, code: r.code, raw: r.stdout ? JSON.parse(r.stdout) : null, error: r.stderr };
  });
  app.get('/containers/:id/fs', async (req) => {
    const { execCollect } = await import('../adapters/docker.ts');
    const p = String((req.query as any).path ?? '/');
    if (!/^\/[\w./ -]*$/.test(p)) throw Object.assign(new Error('bad path'), { statusCode: 400 });
    return execCollect((req.params as any).id, ['ls', '-la', p], 30_000);
  });
  app.get('/volumes/:name/browse', async (req) => {
    const { oneShot, existingVolume } = await import('../actions.ts');
    const name = await existingVolume((req.params as any).name);
    return oneShot('busybox', ['sh', '-c', 'cd /data && find . -maxdepth 3 | head -200 && echo --- && du -sh /data'], { Binds: [`${name}:/data:ro`] });
  });
  app.get('/backups', async () => {
    const d = join(WORKSPACE, 'backups');
    return (existsSync(d) ? readdirSync(d) : []).filter((f) => f.endsWith('.tar.gz')).flatMap((f) => { const s = lstatSync(join(d, f), { throwIfNoEntry: false }); return s?.isFile() ? [{ file: f, size: s.size, at: s.mtimeMs }] : []; });
  });
  app.post('/http-check', async (req) => httpCheck((req.body as any).url));
  app.get('/ports/free', async (req) => {
    const want = +((req.query as any).from ?? 8080);
    if (!Number.isInteger(want) || want < 1 || want > 65535) throw Object.assign(new Error('from must be a port (1-65535)'), { statusCode: 400, code: 'bad_port' });
    const ss = await run('ss', ['-Htln'], { timeoutMs: 8000 });
    if (ss.code !== 0) throw Object.assign(new Error(`cannot read listening ports: ${ss.stderr.trim() || `ss exited ${ss.code}`}`), { statusCode: 503, code: 'ports_unknown' });
    const taken = new Set(ss.stdout.split('\n').filter(Boolean).map((l) => +l.trim().split(/\s+/)[3]?.split(':').pop()!));
    let p = want; while (taken.has(p)) p++;
    return { port: p, taken: [...taken].filter(Boolean).sort((a, b) => a - b) };
  });

  // ── Hub
  app.get('/hub/search', async (req) => {
    const q = String((req.query as any).q ?? '');
    const r = await fetch(`https://hub.docker.com/v2/search/repositories/?query=${encodeURIComponent(q)}&page_size=25`, { signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw Object.assign(new Error(`Docker Hub ${r.status}`), { statusCode: 502 });
    const j: any = await r.json();
    const out = { at: Date.now(), results: j.results };
    setSetting('hub.last:' + q, out);
    return out;
  });
  app.get('/hub/tags', async (req) => {
    const repo = String((req.query as any).repo ?? '');
    if (!/^[\w.-]+(\/[\w.-]+)?$/.test(repo)) throw Object.assign(new Error('bad repo'), { statusCode: 400 });
    const full = repo.includes('/') ? repo : `library/${repo}`;
    const r = await fetch(`https://hub.docker.com/v2/repositories/${full}/tags?page_size=30`, { signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw Object.assign(new Error(`Docker Hub ${r.status}`), { statusCode: 502 });
    return r.json();
  });
  app.get('/registry/local', async (req) => {
    const port = +((req.query as any).port ?? 5000);
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw Object.assign(new Error('bad port'), { statusCode: 400 });
    // whatever answers on that port: only an answer with the shape of a registry's is one
    const ask = (path: string) => httpCheck(`http://127.0.0.1:${port}/v2/${path}`, 4000, 1_000_000), first = await ask('_catalog?n=200');
    if (first.status === 401) return { up: true, login: true, repos: [] };
    const parse = (r: { body: string }) => { try { return JSON.parse(r.body) ?? {}; } catch { return {}; } }, read = async (path: string) => parse(await ask(path));
    const names = (x: unknown) => (Array.isArray(x) ? x.filter((n): n is string => typeof n === 'string') : null);
    const repos = names(parse(first).repositories)?.slice(0, 200);
    if (!repos) return { up: false };
    const tags = await Promise.all(repos.map(async (name) => ({ name, tags: names((await read(`${name.split('/').map(encodeURIComponent).join('/')}/tags/list`)).tags) ?? [] })));
    return { up: true, repos: tags };
  });
  app.get('/registry/auth', async () => {
    const p = (await import('../actions.ts')).dockerConfigFile();
    if (!existsSync(p)) return { exists: false };
    const c = JSON.parse(readFileSync(p, 'utf8'));
    return { exists: true, path: p, credsStore: c.credsStore ?? null, credHelpers: c.credHelpers ?? {}, registries: Object.keys(c.auths ?? {}), currentContext: c.currentContext ?? null };
  });

  // ── Workspace files (Dockerfile Studio / Compose Studio)
  const notPlain = (p: string) => Object.assign(new Error(`${p}: 일반 파일이 아닙니다 (not an ordinary file)`), { statusCode: 400, code: 'special_file' });
  app.get('/files', async (req) => {
    const p = await projectPath(String((req.query as any).path ?? ''));
    if (!existsSync(p)) return { path: relative(WORKSPACE, p), exists: false, hash: null };
    if (statSync(p).isDirectory()) {
      const entries = readdirSync(p, { withFileTypes: true }).filter((e) => e.name !== '.dac-build-meta.json').map((e) => ({ name: e.name, dir: e.isDirectory(), size: e.isFile() ? lstatSync(join(p, e.name), { throwIfNoEntry: false })?.size ?? 0 : 0 }))
        .sort((a, b) => Number(b.dir) - Number(a.dir) || a.name.localeCompare(b.name));
      return { path: relative(WORKSPACE, p), dir: true, entries, root: WORKSPACE };
    }
    const f = readRegular(p), path = relative(WORKSPACE, p);
    if (f.kind === 'missing') return { path, exists: false, hash: null };
    if (f.kind === 'special') throw notPlain(path);
    if (f.kind === 'large') return { path, dir: false, tooLarge: true, size: f.size };
    const hash = fileHash(f.data);
    // Keep a content-based check even for same-size, atomically replaced files.
    if (req.headers['x-dac-file-hash'] === hash) return { path, unchanged: true };
    const content = textOf(f.data);
    if (content === null) return { path, dir: false, binary: true, size: f.data.length };
    return { path, dir: false, content, size: f.data.length, mtime: f.mtime, hash };
  });
  // Optimistic concurrency: `base` is the hash the editor loaded (null = file did not exist). If the file changed on disk
  // since (vi, git, another tab), reply 409 with the disk copy instead of silently overwriting it. `overwrite` = user chose to.
  app.put('/files', async (req, reply) => {
    const b = req.body as { path: string; content: string; base?: string | null; overwrite?: boolean };
    if (typeof b?.content !== 'string') throw Object.assign(new Error('content required'), { statusCode: 400 });
    const p = await projectPath(b.path);
    const f = readRegular(p);
    if (f.kind === 'special') throw notPlain(b.path);
    const disk = f.kind === 'file' ? textOf(f.data) : null;
    // the editor never had this file's text, so nothing typed there can be its next version
    if (f.kind === 'large' || (f.kind === 'file' && disk === null)) return reply.code(415).send({ error: 'not_editable', message: f.kind === 'large' ? '1 MB보다 큰 파일은 DAC에서 저장하지 않습니다' : 'UTF-8 텍스트가 아닌 파일입니다. 저장하면 내용이 깨지므로 DAC에서 저장하지 않습니다' });
    const cur = f.kind === 'file' ? fileHash(f.data) : null;
    if (!b.overwrite && (b.base ?? null) !== cur) return reply.code(409).send({ error: 'conflict', message: disk === null ? '파일이 삭제되었습니다' : '파일이 DAC 밖에서 변경되었습니다', hash: cur, content: disk });
    mkdirSync(dirname(p), { recursive: true });
    writeInPlace(p, b.content); // same inode: a single-file bind mount keeps seeing the new content
    return { ok: true, path: relative(WORKSPACE, p), hash: fileHash(b.content) };
  });
  // Build context preview with .dockerignore applied (simplified glob matcher; docker is authoritative).
  app.get('/files/context', async (req) => {
    const q = req.query as Record<string, string>, root = await projectPath(String(q.path ?? ''));
    const { contextFiles } = await import('../lib/dockerignore.ts');
    if (!existsSync(root)) throw Object.assign(new Error('folder not found'), { statusCode: 404 });
    // Docker takes `<Dockerfile>.dockerignore` when there is one, and then not `.dockerignore`
    for (const name of [`${q.file || 'Dockerfile'}.dockerignore`, '.dockerignore']) {
      const p = await projectPath(resolve(root, name)), f = readRegular(p, 256 * 1024);
      if (f.kind === 'missing') continue;
      if (f.kind !== 'file') throw f.kind === 'special' ? notPlain(name) : Object.assign(new Error(`${name} is too large`), { statusCode: 400 });
      return { ...contextFiles(root, f.data.toString('utf8')), ignoreFile: name };
    }
    return { ...contextFiles(root), ignoreFile: null };
  });
  // What `docker compose` would read here and how the project is called: the Studio shows this and passes it on, so nothing else runs.
  app.get('/compose/plan', async (req) => {
    const q = req.query as { dir?: string; file?: string | string[] };
    const { dir, plan } = await planOf({ dir: q.dir ?? '', file: q.file });
    return { ...plan, project: await projectName(dir, plan) };
  });

  // ── Templates
  app.get('/templates', async () => content.templates());
  app.get('/templates/:dir/files', async (req) => {
    const d = (req.params as any).dir;
    if (!/^[\w-]+$/.test(d)) throw Object.assign(new Error('bad'), { statusCode: 400 });
    const root = join(content.TEMPLATES, d);
    const walk = (p: string): { path: string; content: string }[] => readdirSync(p, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(join(p, e.name)) : [{ path: relative(root, join(p, e.name)), content: readFileSync(join(p, e.name), 'utf8') }]);
    return walk(root);
  });
  const template = (req: any) => { const t = content.templates().find((x: any) => x.dir === req.params.dir); if (!t) throw Object.assign(new Error('unknown template'), { statusCode: 404 }); return t; };
  app.get('/templates/:dir/copies', async (req) => copies(template(req)));
  app.post('/templates/:dir/verify', async (req) => verifyTemplate(template(req), (req.body as any)?.copy));
  app.post('/templates/:dir/copy', async (req) => {
    const t = template(req), b = (req.body ?? {}) as any, name = String(b.name || t.dir);
    return { ok: true, path: name, ...(await copyTemplate(t, wsPath(name), b)) };
  });

  // ── Content
  app.get('/content/references', async () => content.references());
  app.get('/content/glossary', async () => content.glossary());
  app.get('/content/troubleshooting', async () => content.troubleshooting());
  app.get('/content/build-checks', async () => content.buildChecks());
  app.get('/content/dockerfile', async () => content.dockerfileInstructions());
  app.get('/content/compose-keys', async () => content.composeKeys());
  app.get('/content/daemon-options', async () => content.daemonOptions());
  app.get('/content/learn', async () => content.learnIndex());
  app.get('/content/course', async () => content.course());
  app.get('/content/course/:no', async (req, reply) => content.courseUnit((req.params as any).no) ?? reply.code(404).send({ error: 'not found' }));
  app.get('/content/learn/:id', async (req, reply) => {
    const m = content.learnModule((req.params as any).id, String((req.query as any).lang ?? 'ko'));
    return m ?? reply.code(404).send({ error: 'not_found' });
  });

  // ── Easy Center
  app.get('/easy', async () => {
    const prog = Object.fromEntries((db.prepare('select step,status,updated_at from progress').all() as any[]).map((r) => [r.step, r]));
    return content.easySteps().map((s) => ({ ...s, progress: prog[s.id] ?? null }));
  });
  app.post('/easy/:id/verify', async (req) => {
    const s = content.easySteps().find((x) => x.id === (req.params as any).id);
    if (!s) throw Object.assign(new Error('unknown step'), { statusCode: 404 });
    const [requires, verify] = await Promise.all([evalAll(s.requires), evalAll(s.verify)]);
    if (verify.ok) db.prepare(`insert into progress(step,status,updated_at) values(?,?,?) on conflict(step) do update set status=excluded.status, updated_at=excluded.updated_at`).run(s.id, 'done', Date.now());
    else db.prepare(`update progress set status='stale', updated_at=? where step=? and status='done'`).run(Date.now(), s.id);
    const goals = verify.ok ? await evalGoals(s.goals) : []; // looked at last, and never part of `done`: a finished step is not taken back for it
    return { requires, verify, goals, state: stateOf(requires, verify, goals) };
  });
  app.post('/easy/:id/reset', async (req) => { db.prepare('delete from progress where step=?').run((req.params as any).id); return { ok: true }; });
  app.post('/easy/quiz/:id', async (req) => { db.prepare(`insert into progress(step,status,updated_at,data) values(?,?,?,?) on conflict(step) do update set data=excluded.data`).run('quiz:' + (req.params as any).id, 'answered', Date.now(), JSON.stringify(req.body)); return { ok: true }; });

  // ── Engine & Security
  app.get('/engine/daemon-json', async () => {
    const p = '/etc/docker/daemon.json';
    if (!existsSync(p)) return { exists: false, content: '{}' };
    try { return { exists: true, content: readFileSync(p, 'utf8') }; } catch { return { exists: true, content: null, error: 'no read permission' }; }
  });
  app.post('/engine/validate', async (req) => {
    const text = String((req.body as any).json ?? '');
    try {
      const j = JSON.parse(text);
      const problems: string[] = [];
      for (const [k, v] of Object.entries(j['log-opts'] ?? {})) if (typeof v !== 'string') problems.push(`log-opts.${k}: 값은 문자열이어야 합니다 ("${v}")`);
      const known = new Set(content.daemonOptions().map((o: any) => o.key));
      for (const k of Object.keys(j)) if (!known.has(k)) problems.push(`'${k}': DAC 목록에 없는 키 (dockerd --validate 로 최종 확인)`);
      return { ok: problems.length === 0, problems };
    } catch (e) { return { ok: false, problems: [(e as Error).message] }; }
  });
  app.get('/engine/security', async () => {
    const cs = await api('GET', '/containers/json', { query: { all: 1 } });
    const ins = await Promise.all(cs.map((c: any) => api('GET', `/containers/${c.Id}/json`).catch(gone)));
    return ins.filter(Boolean).map((i: any) => ({
      ...exposure(i, conn().socketPath),
      logSize: i.LogPath ? (() => { try { return statSync(i.LogPath).size; } catch { return null; } })() : null,
    }));
  });
  app.get('/engine/firewall', async () => {
    const [ufw, ipt, fwd] = await Promise.all([unit('is-active', 'ufw'), sh('iptables', ['--version']), unit('is-active', 'firewalld')]);
    return { ufw: ufw || 'unknown', iptables: ipt || '(root 필요)', firewalld: fwd || 'unknown' };
  });

  // ── Settings
  app.get('/settings', async () => { const helperInfo = await helperState(); return { lang: getSetting('lang', 'ko'), theme: getSetting('theme', 'system'), port: getSetting('port', 8002), host: process.env.DAC_HOST || '127.0.0.1', workspace: WORKSPACE, helper: helperInfo.mode, helperInfo }; });
  app.put('/settings', async (req) => {
    const b = req.body as Record<string, unknown>;
    // a value DAC cannot start with (a port that is none) would lock its owner out until the data base is edited
    const ok: Record<string, (v: any) => boolean> = { lang: (v) => ['ko', 'en'].includes(v), theme: (v) => ['system', 'light', 'dark'].includes(v), port: (v) => Number.isInteger(v) && v >= 1024 && v <= 65535 }; // not 'host': see main.ts
    for (const k of Object.keys(ok)) if (k in b && !ok[k](b[k])) throw Object.assign(new Error(`bad ${k}`), { statusCode: 400 });
    for (const k of Object.keys(ok)) if (k in b) setSetting(k, b[k]);
    return { ok: true };
  });
  // ── Security & Trust (read-only record; scanners are never run from the web)
  app.get('/security/assurance', async () => (await import('../lib/assurance.ts')).assurance());
  app.get('/progress/summary', async () => {
    const done = (db.prepare(`select count(*) n from progress where status='done' and step like 'easy-%'`).get() as any).n;
    return { done, total: content.easySteps().length };
  });
}
