// Action handlers: Registry ID → real Engine API / CLI execution. Every call is recorded as a job.
import { chmodSync, mkdirSync, existsSync, readFileSync, realpathSync, lstatSync, readlinkSync, rmSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { join, resolve, relative, isAbsolute, dirname, basename } from 'node:path';
import os from 'node:os';
import { ACTIONS, cancelInfo, INSTALL_STEPS, LABEL, labelsOf as labels, type A } from '../../packages/actions/registry.ts';
import { api, streamJson, open, drain, demux, DockerError, conn, gone } from './adapters/docker.ts';
import { run, jobSignal } from './lib/exec.ts';
import { startJob, getJob, redact, type JobCtx } from './lib/jobs.ts';
import { clipRaw, growRaw, hideValues, secretName } from './lib/mask.ts';
import { readRegular } from './lib/files.ts';
import { composePlan, holdsCompose, type Plan } from './lib/composePlan.ts';
import { endedWell, settle } from './lib/composeWait.ts';
import { runHelper, helperMode, checkPassword } from './lib/privileged.ts';
import { WORKSPACE } from './lib/store.ts';

export { LABEL };
const enc = encodeURIComponent;
const bad = (m: string) => Object.assign(new Error(m), { statusCode: 400 });
const need = (a: A, ...keys: string[]) => keys.forEach((k) => { if (a[k] === undefined || a[k] === '') throw bad(`missing argument: ${k}`); });

/** Workspace paths only — the UI must never read/write arbitrary host files. */
/** Path with symlinks resolved; for a path that does not exist yet, its nearest existing ancestor's. */
function real(abs: string, hops = 0): string {
  try { return realpathSync(abs); } catch { /* missing: resolve the parent */ }
  if (hops > 40) throw bad('too many symbolic links');
  // a dangling symlink (target not created yet) would otherwise pass as "parent + name" while a write follows it out
  const link = lstatSync(abs, { throwIfNoEntry: false })?.isSymbolicLink();
  if (link) return real(resolve(dirname(abs), readlinkSync(abs)), hops + 1);
  const d = dirname(abs);
  return d === abs ? abs : join(real(d, hops), basename(abs));
}
/** Compared on real paths: a symlink inside the folder (e.g. created by a container that bind-mounts it) must not lead outside. */
const within = (root: string, abs: string) => { const r = relative(real(root), real(abs)); return !r.startsWith('..') && !isAbsolute(r); };

export function wsPath(p: string) {
  const abs = resolve(WORKSPACE, p || '.');
  if (!within(WORKSPACE, abs)) throw bad('path outside workspace');
  return abs;
}

/** Workspace path, or a path inside the working_dir of a Compose project the Engine knows (e.g. one started from an external terminal). */
export async function projectPath(p: string) {
  if (!isAbsolute(p ?? '')) return wsPath(p);
  const abs = resolve(p);
  const inside = (root: string) => within(root, abs);
  if (inside(WORKSPACE)) return abs;
  const cs: any[] = await api('GET', '/containers/json', { query: { all: 1 } });
  // a label of '/' (also spelled '//' or '/.'), of the home dir or of a folder above it would expose everything: require a real project folder
  // (compared where links lead: `/proc/self/root` is '/' too), with a Compose file in it, since an image may bring any label
  if (cs.some((c) => {
    const d = c.Labels?.['com.docker.compose.project.working_dir'];
    return d && isAbsolute(d) && relative(real(resolve(d)), real(os.homedir())).split('/')[0] === '..' && inside(d)
      && holdsCompose(d, String(c.Labels['com.docker.compose.project.config_files'] ?? '').split(',').map((f) => resolve(d, f)).filter((f) => within(d, f)));
  })) return abs;
  throw bad('path is outside the workspace and every known Compose project');
}

/** A build context or Dockerfile named by the caller: only inside the project folder, no URL and no '-' (stdin). */
const buildFile = (path: string) => { const r = readRegular(path); if (r.kind === 'special') throw bad('the Dockerfile is not an ordinary file'); if (r.kind === 'large') throw bad('the Dockerfile is larger than 1 MB, so DAC cannot show it and does not build it'); };
const inProject = (dir: string, p?: string) => { if (p && (p.startsWith('-') || /^\w+:/.test(p) || !within(dir, resolve(dir, p)))) throw bad(`must be inside the project folder: ${p}`); };

/** An existing project folder (a missing cwd would otherwise surface as a misleading "spawn docker ENOENT"). */
async function projectDir(p: string) {
  const d = await projectPath(p);
  if (!existsSync(d)) throw Object.assign(bad(`folder not found: ${p || '.'}`), { code: 'no_folder' });
  return d;
}

/** A real Docker volume name, and the volume must exist: a path here would bind-mount the host, a typo would create an empty volume. */
export async function existingVolume(name: unknown) {
  if (typeof name !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9_.-]+$/.test(name)) throw bad('invalid volume name');
  await api('GET', `/volumes/${enc(name)}`);
  return name;
}

export function parsePort(p: string) {
  // [hostIp:]hostPort:containerPort[/proto]  |  containerPort[/proto]
  const [spec, proto = 'tcp'] = p.split('/');
  const parts = spec.split(':');
  const cport = parts.pop()!;
  const hostPort = parts.pop() ?? '';
  const hostIp = parts.join(':');
  if (!/^\d+$/.test(cport) || (hostPort && !/^\d+$/.test(hostPort))) throw bad(`invalid port: ${p}`);
  return { key: `${cport}/${proto}`, binding: { HostIp: hostIp, HostPort: hostPort } };
}

/** Same spelling the CLI stores (NET_RAW → CAP_NET_RAW), so inspect matches `docker run --cap-drop`. */
const caps = (xs?: string[]) => xs?.filter(Boolean).map((c) => (/^(ALL|CAP_)/i.test(c) ? c.toUpperCase() : `CAP_${c.toUpperCase()}`));

export function createBody(a: A) {
  const ports: Record<string, { HostIp: string; HostPort: string }[]> = {};
  for (const p of a.ports ?? []) { if (!p) continue; const { key, binding } = parsePort(p); (ports[key] ??= []).push(binding); }
  const mem = (s?: string) => { if (!s) return undefined; const m = /^(\d+(?:\.\d+)?)([bkmg]?)$/i.exec(String(s).trim()); if (!m) throw bad('invalid memory: ' + s); return Math.round(+m[1] * ({ '': 1, b: 1, k: 1024, m: 1024 ** 2, g: 1024 ** 3 } as any)[m[2].toLowerCase()]); };
  const [restartName, maxRetry] = String(a.restart ?? 'no').split(':');
  const cmd = Array.isArray(a.cmd) ? a.cmd : a.cmd ? ['sh', '-c', a.cmd] : undefined;
  return {
    Image: a.image, Cmd: cmd, Entrypoint: a.entrypoint ? [a.entrypoint] : undefined,
    Env: Object.entries(a.env ?? {}).filter(([k]) => k).map(([k, v]) => `${k}=${v}`),
    Labels: labels(a), WorkingDir: a.workdir, User: a.user, Hostname: a.hostname,
    Tty: !!a.it, OpenStdin: !!a.it,
    ExposedPorts: Object.fromEntries(Object.keys(ports).map((k) => [k, {}])),
    Healthcheck: a.healthCmd ? { Test: ['CMD-SHELL', a.healthCmd], Interval: (parseInt(a.healthInterval) || 10) * 1e9 } : undefined,
    HostConfig: {
      PortBindings: ports, PublishAllPorts: !!a.publishAll, Binds: (a.volumes ?? []).filter(Boolean),
      NetworkMode: a.network || undefined, AutoRemove: !!a.rm,
      RestartPolicy: restartName !== 'no' ? { Name: restartName, MaximumRetryCount: maxRetry ? +maxRetry : 0 } : undefined,
      Memory: mem(a.memory), NanoCpus: a.cpus ? Math.round(+a.cpus * 1e9) : undefined, PidsLimit: a.pidsLimit ? +a.pidsLimit : undefined,
      Init: a.init || undefined, ReadonlyRootfs: !!a.readOnly, CapDrop: caps(a.capDrop), CapAdd: caps(a.capAdd),
      SecurityOpt: a.noNewPrivileges ? ['no-new-privileges'] : undefined, Privileged: !!a.privileged,
      LogConfig: a.logDriver ? { Type: a.logDriver, Config: {} } : undefined,
    },
    NetworkingConfig: a.network && a.aliases?.length ? { EndpointsConfig: { [a.network]: { Aliases: a.aliases } } } : undefined,
  };
}

const splitRef = (image: string) => {
  const at = image.indexOf('@'); if (at > 0) return { fromImage: image, tag: undefined };
  const i = image.lastIndexOf(':'); const slash = image.lastIndexOf('/');
  return i > slash ? { fromImage: image.slice(0, i), tag: image.slice(i + 1) } : { fromImage: image, tag: 'latest' };
};

export const dockerConfigFile = () => join(process.env.DOCKER_CONFIG || join(os.homedir(), '.docker'), 'config.json');

/** X-Registry-Auth for a ref, from what `docker login` stored (config.json auths or its credential helper), as the CLI does. */
export async function registryAuth(ref: string) {
  const first = ref.split('/')[0];
  let host = ref.includes('/') && /[.:]|^localhost$/.test(first) ? first : 'https://index.docker.io/v1/';
  if (host === 'docker.io' || host === 'registry-1.docker.io') host = 'https://index.docker.io/v1/';
  let cfg: any = {};
  try { cfg = JSON.parse(readFileSync(dockerConfigFile(), 'utf8')); } catch { /* missing or unreadable: anonymous, as the CLI does (it only warns) */ }
  let username = '', password = '';
  const helper = cfg.credHelpers?.[host] ?? cfg.credsStore;
  if (helper) {
    const r = await run(`docker-credential-${helper}`, ['get'], { input: host, timeoutMs: 10000 });
    if (r.code === 0) { const c = JSON.parse(r.stdout); username = c.Username; password = c.Secret; }
    // like the CLI: no stored login = anonymous; a broken/missing helper fails instead of a misleading "access denied" later
    else if (!/credentials not found/i.test(r.stdout + r.stderr)) throw Object.assign(new Error(`error getting credentials from docker-credential-${helper}: ${(r.stderr || r.stdout).trim().slice(0, 300)}`), { statusCode: 500 });
  } else if (cfg.auths?.[host]?.auth) {
    const [u, ...p] = Buffer.from(cfg.auths[host].auth, 'base64').toString().split(':'); username = u; password = p.join(':');
  } // shortcut: identitytoken-only entries (OAuth) are not sent; add when a registry needs it
  // URL-safe *with* padding (Go's base64.URLEncoding): the Engine ignores an unpadded header and pushes anonymously
  return Buffer.from(JSON.stringify(username ? { username, password, serveraddress: host } : {})).toString('base64').replace(/\+/g, '-').replace(/\//g, '_');
}

/** Pull with per-layer progress events. */
export async function pull(image: string, ctx?: JobCtx, platform?: string) {
  const layers: Record<string, { status: string; current?: number; total?: number }> = {};
  let last = 0;
  await streamJson('POST', '/images/create', { query: { ...splitRef(image), platform }, headers: { 'X-Registry-Auth': await registryAuth(image) } }, (o) => {
    if (o.error) throw new DockerError(o.error, 500, 'pull_failed');
    if (o.id && o.status) layers[o.id] = { status: o.status, current: o.progressDetail?.current, total: o.progressDetail?.total };
    if (!o.progressDetail?.current) ctx?.log(`${o.id ? o.id + ': ' : ''}${o.status}${o.progress ? '' : ''}\n`);
    const now = Date.now();
    if (now - last > 250) { last = now; ctx?.step({ id: 'layers', status: 'running', title: JSON.stringify(layers) }); }
  });
  ctx?.step({ id: 'layers', status: 'success', title: JSON.stringify(layers) });
}

/** Written on a container that DAC itself starts for a lab from an image that has DAC's lab label already, with a value no image can know: labels of an image
 *  are inherited by its containers. Any other lab container is told by its own label, and is exactly what the command shown makes. */
const RUN = `${LABEL}.run`;

export async function runContainer(a: A, ctx?: JobCtx) {
  need(a, 'image');
  const body = createBody(a);
  const mark = async () => {
    if (!a.lab || (await api('GET', `/images/${enc(a.image)}/json`).catch(gone))?.Config?.Labels?.[`${LABEL}.managed`] !== 'true') return;
    body.Labels = { ...body.Labels, [RUN]: randomUUID() }; ctx?.log(`[DAC] --label ${RUN}=${body.Labels[RUN]}\n`);
  };
  await mark();
  const fg = a.detach === false; // `docker run` without -d: wait, show the output, return its exit code
  if (fg) body.HostConfig.AutoRemove = false; // --rm is done below, after the output is read (it would vanish with the container)
  let c;
  try { c = await api('POST', '/containers/create', { query: { name: a.name }, body }); }
  catch (e) {
    if ((e as DockerError).status !== 404 || !/No such image/i.test((e as Error).message)) throw e;
    ctx?.log(`Unable to find image '${a.image}' locally → pull\n`);
    await pull(a.image, ctx, a.platform); await mark();
    c = await api('POST', '/containers/create', { query: { name: a.name }, body });
  }
  (c.Warnings as string[] | undefined)?.forEach((w) => ctx?.log(`WARNING: ${w}\n`)); // e.g. ports ignored with --network host, as the CLI prints
  await api('POST', `/containers/${c.Id}/start`);
  if (!fg) return { id: c.Id, warnings: c.Warnings };
  const w = await api('POST', `/containers/${c.Id}/wait`).catch(async (e) => {
    // cancelled or connection lost: --rm is DAC's job here (see above), so do it; without --rm the container goes on running
    if (a.rm) await api('DELETE', `/containers/${c.Id}`, { query: { force: 1 }, signal: null, timeoutMs: 30_000 }).catch(() => {});
    else ctx?.log(`\n[DAC] container ${c.Id.slice(0, 12)} was not stopped; check it with: docker ps\n`);
    throw e;
  });
  const out = await logsOf(c.Id, body.Tty);
  ctx?.log(out);
  if (a.rm) await api('DELETE', `/containers/${c.Id}`, { query: { force: 1 } });
  if (w.StatusCode) ctx?.fail(w.StatusCode, `container exited ${w.StatusCode}`);
  return { id: c.Id, exitCode: w.StatusCode as number, output: out };
}

/** A finished container's output, shortened (clip) when it is long. Cut-off output and an error reply (e.g. log-driver none) are errors, not output. */
async function logsOf(id: string, tty = false) {
  const res = await open('GET', `/containers/${id}/logs`, { query: { stdout: 1, stderr: 1 }, timeoutMs: 60_000 });
  let out = '';
  const add = (s: string) => { out = growRaw(out, s); };
  if (tty) res.setEncoding('utf8'); // plain text, no frames: the program's own bytes must not be read as a frame's length
  await drain(res, tty ? add : demux(add));
  return clipRaw(out);
}

/** Run a throwaway helper container and return its output (network test, volume browse/backup). `timeoutMs` 0 = as long as it takes (volume data of any size). */
export async function oneShot(image: string, cmd: string[], host: A = {}, timeoutMs = 120_000) {
  const lab = 'tools';
  const a = { image, cmd, labels: { [`${LABEL}.managed`]: 'true', [`${LABEL}.lab`]: lab } };
  const body: any = createBody(a); body.Cmd = cmd; Object.assign(body.HostConfig, host);
  let c;
  try { c = await api('POST', '/containers/create', { body }); }
  catch (e) { if ((e as DockerError).status !== 404) throw e; await pull(image); c = await api('POST', '/containers/create', { body }); }
  try {
    await api('POST', `/containers/${c.Id}/start`);
    const w = await api('POST', `/containers/${c.Id}/wait`, { timeoutMs }).catch((e: DockerError) => { throw e.code === 'engine_timeout' ? new DockerError(`The helper container did not finish within ${timeoutMs / 1000} s and was removed`, 504, 'helper_timeout') : e; });
    return { code: w.StatusCode as number, out: await logsOf(c.Id) };
  } finally { await api('DELETE', `/containers/${c.Id}`, { query: { force: 1 }, signal: null, timeoutMs: 30_000 }).catch(() => {}); }
}

/** docker CLI with argv array; streams into the job log. */
export async function dockerCli(args: string[], ctx?: JobCtx, o: { cwd?: string; input?: string; allowFail?: boolean; timeoutMs?: number; env?: Record<string, string> } = {}) {
  if (!conn().socketPath && args[0] !== 'context') throw bad(conn().contextName);
  // pin the CLI to the Engine the API calls use: a tcp/ssh context would otherwise send compose/build to another Engine
  const r = await run('docker', args, { cwd: o.cwd, input: o.input, timeoutMs: o.timeoutMs, onData: ctx?.log, signal: ctx?.signal, env: { ...o.env, DOCKER_CLI_HINTS: 'false', ...(args[0] === 'context' ? {} : { DOCKER_CONTEXT: '', DOCKER_HOST: `unix://${conn().socketPath}` }) } });
  if (r.code !== 0 && ctx?.signal.aborted) throw Object.assign(new Error('cancelled'), { code: 'cancelled', exitCode: r.code });
  if (r.code !== 0 && !o.allowFail) throw Object.assign(new Error((r.stderr || r.stdout).trim().split('\n').slice(-3).join('\n') || `docker exited ${r.code}`), { exitCode: r.code, stdout: r.stdout, stderr: r.stderr });
  return r;
}

/** The files and the project of a compose action. Names may come from a container's labels or the folder's .env, which others wrote:
 *  Compose itself would also take an address (oci://…, https://….git) and run what is there, without asking. */
export async function planOf(a: A) { const dir = await projectDir(a.dir); return { dir, plan: await composePlan(dir, [a.file ?? []].flat(), projectPath, [a.envFile ?? []].flat()) }; }
const planArgs = (p: Plan) => [...(p.envFiles ?? []).flatMap((f) => ['--env-file', f]), ...p.files.flatMap((f) => ['-f', f])];
/** The name Compose gives the project, or '' when it cannot say (a mistake in the file, a variable that is missing). Never sent back as `-p`: only shown and
 *  used to find the containers. Nothing is fetched for it: a file may include an address. */
export async function projectName(dir: string, plan: Plan) {
  const r = await dockerCli(['compose', ...planArgs(plan), 'config', '--format', 'json', '--no-env-resolution', '--no-consistency'], undefined, { cwd: dir, allowFail: true, timeoutMs: 8000, env: { COMPOSE_EXPERIMENTAL_OCI_REMOTE: 'false', COMPOSE_EXPERIMENTAL_GIT_REMOTE: 'false' } }).catch(() => null);
  try { const n = r?.code === 0 && JSON.parse(r.stdout).name; return typeof n === 'string' ? n : ''; } catch { return ''; }
}
const composeBase = async (a: A, ctx?: JobCtx) => {
  const { dir, plan } = await planOf(a);
  if (plan.from !== 'given') ctx?.log(`[DAC] ${planArgs(plan).join(' ')}\n`); // which files that was belongs in the record
  return { dir, args: ['compose', ...(a.project ? ['-p', a.project] : []), ...planArgs(plan), ...(a.profiles ?? []).flatMap((p: string) => ['--profile', p])] };
};

type Handler = (a: A, ctx: JobCtx, pw?: string) => Promise<unknown>;
const ctrl = (v: string): Handler => async (a) => api('POST', `/containers/${enc(a.id ?? a.name)}/${v}`, { query: v === 'kill' ? { signal: a.signal } : v === 'stop' || v === 'restart' ? { t: a.t } : undefined });

export const handlers: Record<string, Handler> = {
  'container.run': (a, ctx) => runContainer(a, ctx),
  'container.start': ctrl('start'), 'container.stop': ctrl('stop'), 'container.restart': ctrl('restart'),
  'container.pause': ctrl('pause'), 'container.unpause': ctrl('unpause'), 'container.kill': ctrl('kill'),
  'container.remove': (a) => api('DELETE', `/containers/${enc(a.id ?? a.name)}`, { query: { force: a.force ? 1 : 0, v: a.volumes ? 1 : 0 } }),
  'container.rename': (a) => api('POST', `/containers/${enc(a.id ?? a.name)}/rename`, { query: { name: a.newName } }),
  'container.update': (a) => {
    const b = createBody({ image: 'x', memory: a.memory, cpus: a.cpus }).HostConfig;
    // createBody drops 'no' (nothing to set on create); update must send it, or switching back to 'no' silently does nothing
    const [name, max] = String(a.restart ?? '').split(':');
    return api('POST', `/containers/${enc(a.id ?? a.name)}/update`, { body: { Memory: b.Memory, MemorySwap: b.Memory, NanoCpus: b.NanoCpus, RestartPolicy: a.restart ? { Name: name, MaximumRetryCount: max ? +max : 0 } : undefined } });
  },
  'container.exec': async (a, ctx) => {
    need(a, 'cmd');
    const { execCollect } = await import('./adapters/docker.ts');
    const r = await execCollect(a.id ?? a.name, ['sh', '-c', a.cmd]);
    ctx.log(r.out);
    if (r.code !== 0) throw Object.assign(new Error(`exit code ${r.code}`), { exitCode: r.code });
    return r;
  },
  'container.commit': (a) => { const { fromImage, tag } = splitRef(a.repo); return api('POST', '/commit', { query: { container: a.id ?? a.name, repo: fromImage, tag } }); },
  'container.prune': (a) => api('POST', '/containers/prune', { query: a.label ? { filters: { label: [a.label] } } : undefined }),
  'image.pull': (a, ctx) => { need(a, 'image'); return pull(a.image, ctx, a.platform); },
  'image.remove': (a) => api('DELETE', `/images/${enc(a.image)}`, { query: { force: a.force ? 1 : 0 } }),
  'image.tag': (a) => { const { fromImage, tag } = splitRef(a.target); return api('POST', `/images/${enc(a.image)}/tag`, { query: { repo: fromImage, tag } }); },
  'image.push': async (a, ctx) => {
    const { fromImage, tag } = splitRef(a.image);
    await streamJson('POST', `/images/${enc(fromImage)}/push`, { query: { tag }, headers: { 'X-Registry-Auth': await registryAuth(a.image) } }, (o) => {
      if (o.error) throw new DockerError(o.error, 500); if (o.status && !o.progressDetail?.current) ctx.log(`${o.id ? o.id + ': ' : ''}${o.status}\n`);
    });
  },
  'image.prune': (a) => api('POST', '/images/prune', { query: { filters: a.all ? { dangling: ['false'] } : undefined } }),
  'network.create': (a) => api('POST', '/networks/create', { body: {
    Name: a.name, Driver: a.driver || 'bridge', Internal: !!a.internal, EnableIPv6: !!a.ipv6 || undefined, Labels: labels(a),
    IPAM: a.subnet ? { Config: [{ Subnet: a.subnet, Gateway: a.gateway || undefined, IPRange: a.ipRange || undefined }] } : undefined,
    Options: a.parent ? { parent: a.parent } : undefined } }),
  'network.remove': (a) => api('DELETE', `/networks/${enc(a.id ?? a.name)}`),
  'network.connect': (a) => api('POST', `/networks/${enc(a.network)}/connect`, { body: { Container: a.container, EndpointConfig: { Aliases: a.aliases, IPAMConfig: a.ip ? { IPv4Address: a.ip } : undefined } } }),
  'network.disconnect': (a) => api('POST', `/networks/${enc(a.network)}/disconnect`, { body: { Container: a.container, Force: !!a.force } }),
  'network.prune': () => api('POST', '/networks/prune'),
  'network.test': async (a, ctx) => {
    need(a, 'network', 'target');
    if (!/^[\w.:-]+$/.test(a.target)) throw bad('invalid target');
    if (a.kind === 'tcp' && !/^\d{1,5}$/.test(String(a.port))) throw bad('invalid port');
    const cmd = a.kind === 'dns' ? ['nslookup', a.target] : a.kind === 'http' ? ['wget', '-qO-', '-T', '3', `http://${a.target}`] : a.kind === 'tcp' ? ['nc', '-z', '-w', '3', a.target, String(a.port)] : ['ping', '-c', '2', '-W', '2', a.target];
    // network = 'container:<name>' joins that container's network namespace, so DNS and routes are exactly what it sees
    const r = await oneShot('busybox', cmd, { NetworkMode: a.network });
    ctx.log(r.out);
    if (r.code) ctx.fail(r.code, `probe exited ${r.code}`);
    return { ok: r.code === 0, ...r };
  },
  'volume.create': (a) => api('POST', '/volumes/create', { body: { Name: a.name, Driver: a.driver || 'local', Labels: labels(a), DriverOpts: a.driverOpts } }),
  'volume.remove': (a) => api('DELETE', `/volumes/${enc(a.name)}`, { query: { force: a.force ? 1 : 0 } }),
  'volume.prune': (a) => api('POST', '/volumes/prune', { query: a.all ? { filters: { all: ['true'] } } : undefined }),
  'volume.backup': async (a, ctx) => {
    need(a, 'name'); await existingVolume(a.name);
    const dir = join(WORKSPACE, 'backups'); mkdirSync(dir, { recursive: true });
    try { chmodSync(dir, 0o700); } catch { /* not ours */ } // a backup holds what only its container could read
    const file = `${a.name}-${new Date().toISOString().replace(/[:.]/g, '-')}.tar.gz`;
    try {
      const r = await oneShot('busybox', ['sh', '-c', 'umask 077; exec tar czf "$0" -C /data .', `/backup/${file}`], { Binds: [`${a.name}:/data:ro`, `${dir}:/backup`] }, 0);
      ctx.log(r.out + `\n→ ${join(dir, file)}\n`);
      if (r.code) throw new Error(`backup failed (tar exited ${r.code})`);
      // hand the file to the host user, not root
      const o = await oneShot('busybox', ['chown', `${os.userInfo().uid}:${os.userInfo().gid}`, `/backup/${file}`], { Binds: [`${dir}:/backup`] });
      if (o.code) throw new Error(`backup written but not handed to the host user: ${o.out.trim()}`);
    } catch (e) {
      // a partial archive must not be listed as a backup (restoring it would be destructive)
      await jobSignal.exit(() => oneShot('busybox', ['rm', '-f', `/backup/${file}`], { Binds: [`${dir}:/backup`] })).catch(() => {}); // also after a cancel
      throw e;
    }
    return { file: join(dir, file) };
  },
  'volume.restore': async (a, ctx) => {
    need(a, 'name', 'file'); await existingVolume(a.name);
    if (!/^[\w.-]+\.tar\.gz$/.test(a.file)) throw bad('invalid backup file');
    const dir = join(WORKSPACE, 'backups');
    const r = await oneShot('busybox', ['tar', 'xzf', `/backup/${a.file}`, '-C', '/data'], { Binds: [`${a.name}:/data`, `${dir}:/backup:ro`] }, 0);
    if (r.code) { ctx.log(r.out); throw new Error(`restore failed (tar exited ${r.code})`); }
    ctx.log(r.out || 'restored\n');
  },
  'build.run': async (a, ctx) => {
    const cwd = await projectDir(a.dir);
    inProject(cwd, a.context); inProject(cwd, a.file); buildFile(a.file ? resolve(cwd, a.file) : resolve(cwd, a.context ?? '.', 'Dockerfile'));
    // the arguments of a program are readable by every account (ps): a secret goes through its environment, which is not
    const env: Record<string, string> = {}, hidden = (k: string) => secretName(k) && /^[A-Za-z_]\w*$/.test(k) && !/^(DOCKER|BUILDX|BUILDKIT|COMPOSE|LD|SSH|NODE|DAC)_/i.test(k);
    const args = ['buildx', 'build', '--load', '--progress=plain', ...(a.tag ? ['-t', a.tag] : []), ...(a.file ? ['-f', a.file] : []), ...(a.target ? ['--target', a.target] : []),
      ...(a.platform ? ['--platform', a.platform] : []), ...(a.noCache ? ['--no-cache'] : []),
      ...Object.entries(a.buildArgs ?? {}).flatMap(([k, v]) => { if (hidden(k)) { env[k] = String(v); return ['--build-arg', k]; } return ['--build-arg', `${k}=${v}`]; }),
      '--label', `${LABEL}.built=true`, // not `managed`: containers inherit it, and "clean up the labs" would take the user's own ones
      ...(a.lab ? ['--label', `${LABEL}.lab=${a.lab}`] : []), a.context ?? '.'];
    try { rmSync(join(cwd, '.dac-build-meta.json'), { force: true }); } catch { /* not DAC's */ } // DAC up to v0.3.3 left it here, with every build argument: the next `COPY . .` took it along
    const t0 = Date.now();
    const hide = hideValues(Object.entries(a.buildArgs ?? {}).filter(([k]) => secretName(k)).map(([, v]) => String(v)), ctx.log);
    try { await dockerCli(args, { ...ctx, log: hide.log }, { cwd, env }); }
    catch (e) { (e as Error).message = hide.text((e as Error).message); throw e; }
    finally { hide.end(); }
    return { ms: Date.now() - t0 };
  },
  'build.check': async (a, ctx) => {
    const cwd = await projectDir(a.dir);
    inProject(cwd, a.file); buildFile(resolve(cwd, a.file ?? 'Dockerfile'));
    const r = await dockerCli(['build', '--check', ...(a.file ? ['-f', a.file] : []), '.'], ctx, { cwd, allowFail: true });
    if (r.code) ctx.fail(r.code, 'docker build --check reported warnings or errors');
    return { code: r.code, output: r.stdout + r.stderr };
  },
  'builder.prune': (a, ctx) => dockerCli(['buildx', 'prune', '-f', ...(a.all ? ['--all'] : [])], ctx),
  'compose.config': async (a, ctx) => {
    const { dir, args } = await composeBase(a);
    const r = await dockerCli([...args, 'config', '--format', 'json'], undefined, { cwd: dir, allowFail: true });
    if (r.code !== 0) { ctx.fail(r.code, (r.stderr || r.stdout).trim().split('\n').pop() || 'compose config failed'); return { ok: false, error: r.stderr || r.stdout }; }
    // `config --hash "*"` = the hash Compose compares with each container's com.docker.compose.config-hash label
    const h = await dockerCli([...args, 'config', '--hash', '*'], undefined, { cwd: dir, allowFail: true });
    const hashes = Object.fromEntries(h.stdout.split('\n').filter(Boolean).map((l) => l.trim().split(/\s+/)));
    return { ok: true, model: JSON.parse(r.stdout), warnings: r.stderr, hashes };
  },
  ...Object.fromEntries((['up', 'down', 'stop', 'start', 'restart', 'pull', 'build'] as const).map((v) => [`compose.${v}`, (async (a, ctx) => {
    // a running project is known by its name: it can be stopped and removed also when its files are gone, broken or too large (from `/`, where no other file is found)
    const { dir, args } = await composeBase(a, ctx).catch((e) => { if (!a.project || ['up', 'pull', 'build'].includes(v)) throw e; ctx.log(`[DAC] ${e.message}\n[DAC] docker compose -p ${a.project} ${v}\n`); return { dir: '/', args: ['compose', '-p', String(a.project)] }; });
    const extra = v === 'up' ? ['-d', ...(a.build ? ['--build'] : []), ...(a.wait ? ['--wait'] : []), ...(a.forceRecreate ? ['--force-recreate'] : []), ...(a.removeOrphans ? ['--remove-orphans'] : [])]
      : v === 'down' ? [...(a.volumes ? ['--volumes'] : []), ...(a.removeOrphans ? ['--remove-orphans'] : [])] : [];
    if (v !== 'up' || !a.wait) return dockerCli([...args, v, ...extra], ctx, { cwd: dir });
    let failed: unknown;
    const r = await dockerCli([...args, v, ...extra], ctx, { cwd: dir }).catch((e) => { if (!endedWell(e)) throw e; failed = e; });
    const ps = await dockerCli([...args, 'ps', '-a', '-q', '--orphans=false'], undefined, { cwd: dir, allowFail: true, timeoutMs: 30_000 }), ids = ps.stdout.split('\n').map((l) => l.trim()).filter(Boolean);
    if (ps.code !== 0 || !ids.length) { if (failed) throw failed; return r; } // nothing to look at: what Compose said stands
    if (failed) ctx.log('[DAC] Compose는 끝난 컨테이너가 하나라도 있으면 실패로 알립니다. 각 컨테이너의 종료 코드와 상태를 직접 확인합니다\n');
    await settle(ids, (id) => api('GET', `/containers/${enc(id)}/json`), ctx.signal, ctx.log);
    return r;
  }) as Handler])),
  'registry.login': async (a, ctx) => { need(a, 'username', 'password'); const r = await dockerCli(['login', '-u', a.username, '--password-stdin', ...(a.server ? [a.server] : [])], ctx, { input: a.password }); return { ok: r.code === 0 }; },
  'registry.logout': (a, ctx) => dockerCli(['logout', ...(a.server ? [a.server] : [])], ctx),
  'system.prune': async (a) => {
    const out: Record<string, unknown> = {};
    out.containers = await api('POST', '/containers/prune');
    out.networks = await api('POST', '/networks/prune');
    out.images = await api('POST', '/images/prune', { query: a.all ? { filters: { dangling: ['false'] } } : undefined });
    out.build = await api('POST', '/build/prune'); // a failure fails the job, as `docker system prune` does
    if (a.volumes) out.volumes = await api('POST', '/volumes/prune');
    return out;
  },
  'lab.cleanup': async (a, ctx) => {
    const f = { label: [`${LABEL}.managed=true`, ...(a.lab ? [`${LABEL}.lab=${a.lab}`] : [])] };
    const cs = await api('GET', '/containers/json', { query: { all: 1, filters: f } });
    const spared: string[] = [];
    for (const c of cs) {
      // a container started from a terminal inherits the labels of its image (images built by DAC up to v0.3.3 have them, and any image may)
      const image = (await api('GET', `/images/${enc(c.ImageID)}/json`).catch(gone))?.Config?.Labels ?? {};
      const byDac = c.Labels?.[RUN] && c.Labels[RUN] !== image[RUN];
      if (!byDac && image[`${LABEL}.managed`] === 'true') { spared.push(c.Names[0].slice(1)); ctx.log(`kept container ${c.Names[0]}: the lab label comes from its image, so it may be your own\n`); continue; }
      ctx.log(`rm container ${c.Names[0]}\n`); await api('DELETE', `/containers/${c.Id}`, { query: { force: 1, v: 1 } });
    }
    const ns = await api('GET', '/networks', { query: { filters: f } });
    const kept = (e: DockerError) => { if (['cancelled', 'connection_lost'].includes(e.code ?? '')) throw e; left++; ctx.log(`  not removed: ${e.message}\n`); }; // no answer is not "in use"
    let left = 0; // a network/volume still in use (e.g. by a container started from a terminal) stays: report it, like `docker network rm` exiting 1
    for (const n of ns) { ctx.log(`rm network ${n.Name}\n`); await api('DELETE', `/networks/${n.Id}`).catch(kept); }
    if (a.volumes) { const vs = await api('GET', '/volumes', { query: { filters: f } }); for (const v of vs.Volumes ?? []) { ctx.log(`rm volume ${v.Name}\n`); await api('DELETE', `/volumes/${enc(v.Name)}`).catch(kept); } }
    if (left) ctx.fail(1, `${left} lab resource(s) still in use and not removed`);
    return { containers: cs.length - spared.length, networks: ns.length, kept: spared };
  },
  'context.use': async (a, ctx) => {
    need(a, 'name');
    // DAC reads one local Engine over its unix socket: switching the CLI to a tcp/ssh context would make the terminal and DAC show different Engines
    const ep = await dockerCli(['context', 'inspect', a.name, '--format', '{{.Endpoints.docker.Host}}'], undefined, { allowFail: true });
    if (ep.code === 0 && !ep.stdout.trim().startsWith('unix://')) throw bad(`DAC manages a local Engine (unix socket) only; context "${a.name}" points to ${ep.stdout.trim()}`);
    return dockerCli(['context', 'use', a.name], ctx);
  },
  // ── root actions via Privileged Helper
  'install.apt': async (a, ctx, pw) => {
    for (const s of INSTALL_STEPS) ctx.step({ id: s.id, status: 'pending', title: s.title.ko, cmd: s.id === 'packages' && a.version ? `sudo apt install docker-ce=${a.version} …` : s.cmd });
    const from = Math.max(0, INSTALL_STEPS.findIndex((s) => s.id === a.from));
    for (const [i, s] of INSTALL_STEPS.entries()) {
      if (i < from || (s.id === 'group' && a.skipGroup)) { ctx.step({ id: s.id, status: 'skipped' }); continue; }
      if (ctx.signal.aborted) throw Object.assign(new Error('cancelled'), { code: 'cancelled' });
      ctx.step({ id: s.id, status: 'running' });
      ctx.log(`\n━━ [${i + 1}/${INSTALL_STEPS.length}] ${s.title.ko}\n`);
      const t0 = Date.now();
      try {
        if (s.helper) await runHelper(s.helper, s.id === 'packages' ? a.version : undefined, pw, ctx.log);
        else { const { negotiate } = await import('./adapters/docker.ts'); const v = await negotiate(); ctx.log(`GET /version → Engine ${v.Version}, API ${v.ApiVersion} (min ${v.MinAPIVersion})\n`); }
        ctx.step({ id: s.id, status: 'success', ms: Date.now() - t0 });
      } catch (e) {
        // only a permission error means "group not active in this session yet"; a dead daemon must fail the install, not ask for a re-login
        if (s.id === 'dac' && (e as DockerError).code === 'no_permission') { ctx.log(`DAC가 아직 socket에 접근할 수 없습니다: ${(e as Error).message}\n→ docker 그룹은 새 로그인 세션부터 적용됩니다. DAC 재시작(sg docker) 버튼 또는 재로그인 후 다시 확인하세요.\n`); ctx.step({ id: s.id, status: 'failed', ms: Date.now() - t0 }); return { needsRelogin: true }; }
        ctx.step({ id: s.id, status: 'failed', ms: Date.now() - t0 }); throw e;
      }
    }
    return { ok: true };
  },
  ...Object.fromEntries(['postinstall.docker-group', 'postinstall.fix-dotdocker', 'uninstall.purge', 'uninstall.data', 'uninstall.repo', 'daemon.restore', 'firewall.inspect', 'journal.docker', 'rootless.linger']
    .map((id) => [id, (async (_a, ctx, pw) => runHelper(id, undefined, pw, ctx.log)) as Handler])),
  ...Object.fromEntries(['start', 'stop', 'restart', 'enable', 'disable'].map((v) => [`service.${v}`, (async (a, ctx, pw) => runHelper(`service.${v}`, a.unit ?? 'docker', pw, ctx.log)) as Handler])),
  'daemon.apply': async (a, ctx, pw) => {
    const { writeFileSync, unlinkSync } = await import('node:fs');
    const parsed = typeof a.json === 'string' ? JSON.parse(a.json) : a.json;
    for (const [k, v] of Object.entries(parsed['log-opts'] ?? {})) if (typeof v !== 'string') throw bad(`log-opts.${k} 값은 문자열이어야 합니다 (예: "${v}")`);
    const tmp = `/tmp/dac-daemon-${process.pid}-${Date.now()}.json`;
    // 'wx' (O_CREAT|O_EXCL): a file or symlink another local user planted at this predictable path makes this fail instead of being written and later read by root
    // 0600: daemon.json may hold a proxy's password; root reads it all the same
    writeFileSync(tmp, JSON.stringify(parsed, null, 2) + '\n', { mode: 0o600, flag: 'wx' });
    try { return await runHelper('daemon.apply', tmp, pw, ctx.log); } finally { try { unlinkSync(tmp); } catch { /* */ } }
  },
};

/** Execute an action as a job. Returns immediately for long jobs; awaits short ones. */
export async function execute(id: string, args: A, password?: string) {
  // own keys only: ACTIONS['constructor'] would otherwise be "found" and fail as a 500
  const def = Object.hasOwn(ACTIONS, id) ? ACTIONS[id] : undefined;
  const h = Object.hasOwn(handlers, id) ? handlers[id] : undefined;
  if (!def || !h) throw Object.assign(new Error(`unknown action: ${id}`), { statusCode: 404 });
  const cleanArgs = redact({ ...args, password: undefined }); // for the record only: the handler gets `args`
  if (def.privilege === 'root' && (await helperMode()) === 'password' && !(await checkPassword(password ?? '')))
    throw Object.assign(new Error('sudo 비밀번호가 올바르지 않습니다'), { statusCode: 401, code: 'bad_password' });
  const job = startJob({ action: id, title: def.title.ko, privilege: def.privilege, risk: def.risk, cli: def.cli(cleanArgs), api: def.api ? `${def.api(cleanArgs)}  (API v${conn().apiVersion ?? '?'})` : '', args: cleanArgs, cancelNote: cancelInfo(id, cleanArgs).note.ko },
    (ctx) => h(args, ctx, password));
  if (def.job) return { jobId: job.id };
  try {
    const result = await job.done;
    const row = getJob(job.id) as { status: string; error: string | null } | undefined;
    // ctx.fail: the command ran but did not do everything (e.g. lab.cleanup left an in-use network) — say so, keep the result
    return { jobId: job.id, result, ...(row?.status === 'failed' ? { failed: row.error ?? 'failed' } : {}) };
  }
  catch (e) { throw Object.assign(e as Error, { jobId: job.id }); }
}
