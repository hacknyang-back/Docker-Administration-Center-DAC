// A bounded projection for the two classroom stacks. No raw config, environment, logs,
// health output or HTTP body leaves the server. A request to / changes the visit counter.
import { createHash } from 'node:crypto';
import { join, resolve } from 'node:path';
import { parseEnv } from 'node:util';
import YAML from 'yaml';
import { api, conn, gone } from '../adapters/docker.ts';
import { dockerCli, planOf, projectPath } from '../actions.ts';
import { readRegular, textOf } from './files.ts';
import { httpCheck } from './verify.ts';

const plans = {
  'dacedu-shop': { port: 18092, target: '3000/tcp', entry: 'app', files: ['Dockerfile', 'page.txt'] },
  'tpl-3tier': { port: 8114, target: '80/tcp', entry: 'web', files: ['Dockerfile', 'app.js', 'nginx.conf'] },
};
const label = 'com.docker.compose.';
const invalid = (s: string, statusCode = 400) => Object.assign(new Error(s), { statusCode });
const changed = () => invalid('Observation changed during collection. Retry.', 409);
const digest = (b: Buffer) => createHash('sha256').update(b).digest('hex');
const sample = (v: unknown) => typeof v === 'string' && /^(파일로 v[12]|COPY [AB]|DAC 3-Tier template|내가 고친 3-Tier)$/.test(v) ? v : v == null ? null : '•••';
export function responseSample(body: string) {
  const s = body.trim();
  if (s.startsWith('db not ready:')) return 'db not ready';
  const m = /^<h1>([^<]{1,80})<\/h1><p>방문 수\(redis\): <b>(\d{1,15})<\/b><\/p>$/.exec(s);
  return m ? sample(m[1]) + ' · visits ' + m[2] : sample(s);
}

export function projectContainer(c: any) {
  const labels = c.Config.Labels, hc = c.Config.Healthcheck?.Test;
  const healthTarget = JSON.stringify(hc) === '["CMD-SHELL","wget -qO- http://127.0.0.1:3000/health || exit 1"]' ? '127.0.0.1:3000/health'
    : JSON.stringify(hc) === '["CMD","redis-cli","ping"]' ? 'redis-cli ping' : hc ? '•••' : null;
  return {
    id: c.Id as string, name: c.Name.slice(1) as string, service: labels[label + 'service'] as string,
    started: c.State.StartedAt as string, state: c.State.Status as string, image: c.Image as string, ref: c.Config.Image as string,
    hash: labels[label + 'config-hash'] as string | undefined,
    message: sample(c.Config.Env?.find((s: string) => s.startsWith('MESSAGE='))?.slice(8)),
    health: c.State.Health?.Status as string | undefined, healthTarget,
    mounts: (c.Mounts ?? []).map((m: any) => [m.Type, m.Name || m.Source, m.Destination, m.RW ? 'rw' : 'ro'].join(' ')).sort() as string[],
    networks: Object.entries<any>(c.NetworkSettings.Networks ?? {}).map(([n, v]) => n + ' ' + (v.IPAddress || '—')).sort(),
    ports: Object.entries<any>(c.State.Running && c.NetworkSettings.Ports || {}).flatMap(([key, bindings]) =>
      (bindings || []).map((b: any) => b.HostIp + ':' + b.HostPort + ' → ' + key) as string[]).sort(),
  };
}

export async function lesson(input: { dir: string; project: string; request?: boolean }) {
  if (typeof input?.dir !== 'string' || typeof input.project !== 'string' || !Object.hasOwn(plans, input.project)) throw invalid('Unknown course project');
  const project = input.project as keyof typeof plans, rule = plans[project];
  const start = Date.now(), connection = conn();
  const dir = await projectPath(input.dir);
  const paths = ['compose.yaml', '.env', ...rule.files].map(n => join(dir, n));
  // Read the fixed names in the validated directory only. A replaced symlink must not be followed.
  const read = () => paths.map(path => {
    const r = readRegular(path, undefined, true);
    if (r.kind === 'missing') return null;
    if (r.kind !== 'file' || textOf(r.data) === null) throw invalid('Unreadable course input');
    return { hash: digest(r.data), text: textOf(r.data)! };
  });
  const inputs = read();
  const settings = async () => {
    const { plan } = await planOf({ dir, file: ['compose.yaml'] });
    const doc = YAML.parse(inputs[0]?.text || '');
    // A classroom observation never follows includes or loads arbitrary env_file paths.
    if (!doc?.services || doc.include || Object.values<any>(doc.services).some(s => !s || s.extends || s.env_file)) return null;
    const args = ['compose', '-p', project, '-f', plan.files[0], 'config'];
    const options = { cwd: dir, timeoutMs: 7000, allowFail: true, env: { COMPOSE_EXPERIMENTAL_OCI_REMOTE: 'false', COMPOSE_EXPERIMENTAL_GIT_REMOTE: 'false' } };
    const [cfg, hashes] = await Promise.all([dockerCli([...args, '--format', 'json'], undefined, options), dockerCli([...args, '--hash', '*'], undefined, options)]);
    if (cfg.code || hashes.code) return null;
    const model = JSON.parse(cfg.stdout);
    return { message: sample(model.services?.app?.environment?.MESSAGE), hashes: Object.fromEntries(hashes.stdout.trim().split('\n').map(s => s.split(/\s+/))) as Record<string,string> };
  };
  const state = async () => {
    const [info, list] = await Promise.all([api('GET', '/info'), api<any[]>('GET', '/containers/json', { query: { all: 1, filters: { label: [label + 'project=' + project] } } })]);
    if (!info.ID || list.length > 24) throw invalid('Unknown Engine or too many replicas');
    const containers = await Promise.all(list.map(async ({ Id }) => {
      const c = await api('GET', '/containers/' + Id + '/json');
      const labels = c.Config.Labels;
      if (labels[label + 'project'] !== project || resolve(labels[label + 'project.working_dir'] || '/') !== dir ||
        labels[label + 'project.config_files'] !== paths[0]) throw invalid('Check project folder and Compose files', 409);
      return projectContainer(c);
    }));
    containers.sort((a,b) => a.name.localeCompare(b.name));
    const refs = [...new Set(containers.map(c => c.ref))];
    const images = await Promise.all(refs.map(async ref => {
      const image = await api('GET', '/images/' + encodeURIComponent(ref) + '/json').catch(gone);
      return { ref, id: image?.Id as string | undefined, layers: image?.RootFS?.Layers as string[] | undefined };
    }));
    return { engine: info.ID as string, containers, images };
  };
  const [config, before] = await Promise.all([settings().catch(() => null), state()]);
  const url = 'http://127.0.0.1:' + rule.port + '/';
  const bound = before.containers.some(c => c.service === rule.entry && c.ports.includes('127.0.0.1:' + rule.port + ' → ' + rule.target));
  const r = input.request === true && bound ? await httpCheck(url, 90000, 2048) : null;
  const http = r && { at: Date.now(), status: r.status, ms: r.ms, body: r.ok ? responseSample(r.body) : null };
  const after = await state();
  if (JSON.stringify(before) !== JSON.stringify(after) || connection.socketPath !== conn().socketPath || connection.contextName !== conn().contextName ||
      read().some((v,i) => v?.hash !== inputs[i]?.hash)) throw changed();
  return {
    project, start, at: Date.now(), context: connection.contextName, socket: connection.socketPath, ...before, url, bound, http, config,
    disk: sample(parseEnv(inputs[1]?.text || '').MESSAGE),
    files: ['compose.yaml', ...rule.files].map((name, i) => ({ name, hash: inputs[i ? i + 1 : 0]?.hash })),
  };
}
export type Lesson = Awaited<ReturnType<typeof lesson>>;
