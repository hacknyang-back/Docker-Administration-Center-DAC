import type { FastifyInstance } from 'fastify';
import { readFileSync, readdirSync, statSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { spawn } from 'node:child_process';
import { api, engineState, conn, refreshContext, apiPath, gone } from '../adapters/docker.ts';
import { systemInfo, preflight, diagnostics, cpuPercent } from '../adapters/system.ts';
import { run, sh } from '../lib/exec.ts';
import { execute, wsPath, projectPath, dockerCli } from '../actions.ts';
import { createHash } from 'node:crypto';
import { listJobs, getJob, cancelJob } from '../lib/jobs.ts';
import { helperMode, helperState, checkPassword } from '../lib/privileged.ts';
import { db, getSetting, setSetting, WORKSPACE, DATA_DIR, ROOT } from '../lib/store.ts';
import * as content from '../lib/content.ts';
import { copies, copyTemplate, verifyTemplate } from '../lib/templates.ts';
import { evalAll, httpCheck } from '../lib/verify.ts';
import { ACTIONS, cancelInfo } from '../../../packages/actions/registry.ts';

const PKGS = ['docker-ce', 'docker-ce-cli', 'containerd.io', 'docker-buildx-plugin', 'docker-compose-plugin', 'docker-ce-rootless-extras', 'docker.io'];

let statusCache: { at: number; v: unknown } | null = null;
async function status(force = false) {
  if (!force && statusCache && Date.now() - statusCache.at < 3000) return statusCache.v;
  await refreshContext().catch(() => {});
  const [engine, compose, buildx, diag, helper] = await Promise.all([
    engineState(), sh('docker', ['compose', 'version', '--short']), sh('docker', ['buildx', 'version']), diagnostics(), helperState(),
  ]);
  const v = { engine: engine.state, detail: engine.detail, version: engine.version, compose: compose || null, buildx: buildx.split(' ')[1] ?? null, ...conn(), group: diag.group, helper: helper.mode, helperInfo: helper };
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
const fileHash = (s: string) => createHash('sha256').update(s).digest('hex').slice(0, 16);

export async function apiRoutes(app: FastifyInstance) {
  app.get('/status', async (req) => status((req.query as any).fresh === '1'));
  app.get('/system', async () => ({ ...(await systemInfo()), cpuPercent: cpuPercent() }));
  app.get('/system/cpu', async () => ({ cpu: cpuPercent(), load: (await import('node:os')).loadavg() }));
  app.get('/meta', async () => ({ version: JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version, dataDir: DATA_DIR, workspace: WORKSPACE, root: ROOT, node: process.version }));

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
    const dir = join(WORKSPACE, '.dac'); mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'get-docker.sh'), r.stdout);
    const dry = await run('sh', [join(dir, 'get-docker.sh'), '--dry-run'], { timeoutMs: 60000 });
    return { script: r.stdout, dryRun: dry.stdout + dry.stderr, saved: join(dir, 'get-docker.sh') };
  });
  app.post('/sudo/check', async (req) => ({ ok: await checkPassword((req.body as any)?.password ?? '') }));
  app.get('/helper', async () => ({ mode: await helperMode() }));
  // Relaunch DAC through `sg docker` so a fresh docker-group membership applies without logout.
  app.post('/system/relaunch', async (_req, reply) => {
    const d = await diagnostics();
    if (!d.group.member) return reply.code(409).send({ error: 'not_member', message: 'docker 그룹 소속이 아닙니다.' });
    reply.send({ ok: true });
    setTimeout(() => {
      const cmd = `sleep 1; cd ${JSON.stringify(ROOT)} && exec ${JSON.stringify(process.execPath)} apps/server/main.ts >> ${JSON.stringify(join(DATA_DIR, 'server.log'))} 2>&1`;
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
    return existsSync(d) ? readdirSync(d).filter((f) => f.endsWith('.tar.gz')).map((f) => ({ file: f, size: statSync(join(d, f)).size, at: statSync(join(d, f)).mtimeMs })) : [];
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
    const cat = await httpCheck(`http://127.0.0.1:${port}/v2/_catalog`);
    if (!cat.ok) return { up: false };
    const repos: string[] = JSON.parse(cat.body).repositories ?? [];
    const tags = await Promise.all(repos.map(async (r) => { const t = await httpCheck(`http://127.0.0.1:${port}/v2/${r}/tags/list`); try { return JSON.parse(t.body); } catch { return { name: r, tags: [] }; } }));
    return { up: true, repos: tags };
  });
  app.get('/registry/auth', async () => {
    const p = (await import('../actions.ts')).dockerConfigFile();
    if (!existsSync(p)) return { exists: false };
    const c = JSON.parse(readFileSync(p, 'utf8'));
    return { exists: true, path: p, credsStore: c.credsStore ?? null, credHelpers: c.credHelpers ?? {}, registries: Object.keys(c.auths ?? {}), currentContext: c.currentContext ?? null };
  });

  // ── Workspace files (Dockerfile Studio / Compose Studio)
  app.get('/files', async (req) => {
    const p = await projectPath(String((req.query as any).path ?? ''));
    if (!existsSync(p)) return { path: relative(WORKSPACE, p), exists: false, hash: null };
    const st = statSync(p);
    if (st.isDirectory()) {
      const entries = readdirSync(p, { withFileTypes: true }).filter((e) => e.name !== '.dac-build-meta.json').map((e) => ({ name: e.name, dir: e.isDirectory(), size: e.isFile() ? statSync(join(p, e.name)).size : 0 }))
        .sort((a, b) => Number(b.dir) - Number(a.dir) || a.name.localeCompare(b.name));
      return { path: relative(WORKSPACE, p), dir: true, entries, root: WORKSPACE };
    }
    if (st.size > 1024 * 1024) return { path: relative(WORKSPACE, p), dir: false, tooLarge: true, size: st.size };
    const content = readFileSync(p, 'utf8');
    return { path: relative(WORKSPACE, p), dir: false, content, size: st.size, mtime: st.mtimeMs, hash: fileHash(content) };
  });
  // Optimistic concurrency: `base` is the hash the editor loaded (null = file did not exist). If the file changed on disk
  // since (vi, git, another tab), reply 409 with the disk copy instead of silently overwriting it. `overwrite` = user chose to.
  app.put('/files', async (req, reply) => {
    const b = req.body as { path: string; content: string; base?: string | null; overwrite?: boolean };
    if (typeof b?.content !== 'string') throw Object.assign(new Error('content required'), { statusCode: 400 });
    const p = await projectPath(b.path);
    const disk = existsSync(p) ? readFileSync(p, 'utf8') : null;
    const cur = disk === null ? null : fileHash(disk);
    if (!b.overwrite && (b.base ?? null) !== cur) return reply.code(409).send({ error: 'conflict', message: disk === null ? '파일이 삭제되었습니다' : '파일이 DAC 밖에서 변경되었습니다', hash: cur, content: disk });
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, b.content); // in place (same inode): a single-file bind mount keeps seeing the new content
    return { ok: true, path: relative(WORKSPACE, p), hash: fileHash(b.content) };
  });
  // Build context preview with .dockerignore applied (simplified glob matcher; docker is authoritative).
  app.get('/files/context', async (req) => {
    const root = await projectPath(String((req.query as any).path ?? ''));
    const { contextFiles } = await import('../lib/dockerignore.ts');
    return contextFiles(root);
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
    return { requires, verify };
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
      name: i.Name.slice(1), running: i.State.Running, user: i.Config.User || 'root', privileged: i.HostConfig.Privileged,
      capAdd: i.HostConfig.CapAdd ?? [], readOnly: i.HostConfig.ReadonlyRootfs, network: i.HostConfig.NetworkMode, pid: i.HostConfig.PidMode,
      socketMount: (i.Mounts ?? []).some((m: any) => /docker\.sock$/.test(m.Source)),
      publicPorts: Object.entries(i.HostConfig.PortBindings ?? {}).flatMap(([k, bs]: any) => (bs ?? []).filter((b: any) => !b.HostIp || b.HostIp === '0.0.0.0' || b.HostIp === '::').map((b: any) => `${b.HostPort}→${k}`)),
      noNewPriv: (i.HostConfig.SecurityOpt ?? []).some((s: string) => s.startsWith('no-new-privileges')),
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
    for (const k of ['lang', 'theme', 'port']) if (k in b) setSetting(k, b[k]); // not 'host': see main.ts
    return { ok: true };
  });
  // ── Security & Trust (read-only record; scanners are never run from the web)
  app.get('/security/assurance', async () => (await import('../lib/assurance.ts')).assurance());
  app.get('/progress/summary', async () => {
    const done = (db.prepare(`select count(*) n from progress where status='done' and step like 'easy-%'`).get() as any).n;
    return { done, total: content.easySteps().length };
  });
}
