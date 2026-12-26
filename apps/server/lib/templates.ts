// Template copies. Every template pins `name: tpl-…`; two folders with one project name are ONE Compose project: up/down in one
// changes or deletes the other's containers and volumes. The default copy keeps that name (course text and checks use it),
// a copy under another name gets a project, image tags and (if asked) a host port of its own. Existing copies are never edited.
import { cpSync, existsSync, lstatSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { basename, join, resolve } from 'node:path';
import YAML from 'yaml';
import { api } from '../adapters/docker.ts';
import { WORKSPACE } from './store.ts';
import { TEMPLATES } from './content.ts';
import { evalAll } from './verify.ts';
import { peek } from './files.ts';

const fail = (statusCode: number, code: string, message: string) => Object.assign(new Error(message), { statusCode, code });
const PROJECT = 'com.docker.compose.project';
const yaml = (f: string) => { try { const t = peek(f); return t === null ? null : YAML.parse(t, { uniqueKeys: false }) ?? {}; } catch { return null; } }; // missing, broken or no ordinary file: no statement about it
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); // valid as a Compose project and inside an image name
/** The project `docker compose` uses in a folder: `name:`, else the folder name by Compose's rule. */
const projectOf = (dir: string, compose: any) => String(compose?.name ?? basename(dir).toLowerCase().replace(/[^a-z0-9_-]/g, '').replace(/^[_-]+/, ''));
const hostPort = (compose: any): number | null => {
  for (const s of Object.values<any>(compose?.services ?? {})) for (const p of Array.isArray(s?.ports) ? s.ports : []) { const m = /^(?:[\d.]+:)?(\d+):\d+/.exec(String(p)); if (m) return +m[1]; }
  return null;
};
const folders = () => (existsSync(WORKSPACE) ? readdirSync(WORKSPACE, { withFileTypes: true }) : []).filter((e) => e.isDirectory()).map((e) => e.name).sort()
  .flatMap((name) => { const compose = yaml(join(WORKSPACE, name, 'compose.yaml')); return compose ? [{ name, compose, project: projectOf(name, compose) }] : []; });

/** Workspace folders made from this template (a copy carries its template.yaml), with who else uses the same project name. */
export function copies(t: any) {
  const all = folders();
  return all.filter((f) => yaml(join(WORKSPACE, f.name, 'template.yaml'))?.project === t.project)
    .map((f) => ({ name: f.name, project: f.project, port: hostPort(f.compose), sharedWith: all.filter((o) => o !== f && o.project === f.project).map((o) => o.name) }));
}

export async function copyTemplate(t: any, target: string, o: { overwrite?: boolean; port?: unknown }) {
  const name = basename(target), src = join(TEMPLATES, t.dir), old = t.ports?.[0];
  if (o.port !== undefined && !(Number.isInteger(o.port) && (o.port as number) >= 1024 && (o.port as number) <= 65535)) throw fail(400, 'bad_port', '포트는 1024~65535 사이의 정수여야 합니다');
  const exists = existsSync(target);
  if (exists && !o.overwrite) throw fail(409, 'exists', `${name} 이미 있음`);
  // who uses which project name: other workspace folders, and what the Engine knows (a project started from a terminal)
  const taken = new Set(folders().filter((f) => resolve(WORKSPACE, f.name) !== target).map((f) => f.project));
  const ask = (path: string, query = {}) => api('GET', path, { query, timeoutMs: 5000 });
  let engineChecked = true;
  try { for (const c of await ask('/containers/json', { all: 1 })) if (c.Labels?.[PROJECT] && c.Labels[`${PROJECT}.working_dir`] !== target) taken.add(c.Labels[PROJECT]); }
  catch { engineChecked = false; } // copying files needs no Engine; the page says what could not be checked
  const was = exists ? yaml(join(target, 'compose.yaml')) : null;
  // overwriting keeps the folder's project: a new name would orphan its containers and volumes
  const project = was ? projectOf(name, was) : name === t.dir && !taken.has(t.project) ? t.project : slug(name);
  if (!project) throw fail(400, 'bad_name', '폴더 이름에 영문자나 숫자가 하나 이상 있어야 합니다');
  if (!was && taken.has(project)) throw fail(409, 'project_taken', `Compose 프로젝트 이름 "${project}"을(를) 다른 폴더나 실행 중인 프로젝트가 쓰고 있습니다. 다른 폴더 이름을 쓰세요.`);
  const leftVolumes = !was && engineChecked ? await ask('/volumes', { filters: { label: [`${PROJECT}=${project}`] } }).then((v) => (v.Volumes ?? []).filter((x: any) => x.Labels?.[PROJECT] === project).map((x: any) => x.Name) as string[], () => { engineChecked = false; return []; }) : [];

  // every place that is about to be written, folders first: a link there (a container with this folder mounted can make one) would lead the copy outside
  for (const f of ['', ...readdirSync(src, { recursive: true }).map(String), '.env']) {
    const st = lstatSync(join(target, f), { throwIfNoEntry: false });
    if (st && (f ? !(st.isFile() || st.isDirectory()) : !st.isDirectory())) throw fail(409, 'not_plain', `${join(name, f)} 은(는) 일반 파일이나 폴더가 아니라서 덮어쓰지 않습니다. 직접 확인한 뒤 지우거나 다른 폴더 이름을 쓰세요.`);
  }
  cpSync(src, target, { recursive: true });
  // text edits, not a YAML round trip: the teaching comments stay
  const edit = (f: string, ...subs: [RegExp, string][]) => { const p = join(target, f), a = readFileSync(p, 'utf8'), b = subs.reduce((s, [re, to]) => s.replace(re, () => to), a); if (a !== b) writeFileSync(p, b); };
  edit('compose.yaml', [/^name: .*$/m, `name: ${project}`], [new RegExp(`(?<=^\\s+image: )${t.project}(?=-)`, 'gm'), slug(project)]);
  if (o.port && old) edit('compose.yaml', [new RegExp(`(?<=127\\.0\\.0\\.1:)${old}(?=:)`, 'g'), String(o.port)]);
  edit('README.md', [new RegExp(`(?<=~/dac-workspace/)${t.dir}$`, 'gm'), name], ...(o.port && old ? [[new RegExp(`\\b${old}\\b`, 'g'), String(o.port)] as [RegExp, string]] : []));

  if (existsSync(join(target, '.env.example')) && !existsSync(join(target, '.env'))) cpSync(join(target, '.env.example'), join(target, '.env'));
  // secret files a template references but never ships (mariadb: db_root_password.txt): create once, owner-only, like its README's first-run step
  const secrets: { file?: string }[] = Object.values(yaml(join(target, 'compose.yaml'))?.secrets ?? {});
  for (const f of secrets.map((s) => s?.file && resolve(target, s.file)).filter((f): f is string => !!f && f.startsWith(target + '/') && !existsSync(f)))
    writeFileSync(f, randomBytes(24).toString('hex') + '\n', { mode: 0o600 });
  return { project, leftVolumes, engineChecked };
}

/** The template's checks, aimed at one copy's containers and port. */
export async function verifyTemplate(t: any, copy?: string) {
  if (!copy) return { project: t.project, ...(await evalAll(t.verify ?? [])) };
  const c = copies(t).find((x) => x.name === copy);
  if (!c || !/^[a-z0-9][a-z0-9_-]*$/.test(c.project)) throw fail(404, 'unknown_copy', `${copy}: 이 템플릿의 복사본이 아닙니다`);
  let s = JSON.stringify(t.verify ?? []).replace(new RegExp(`(?<=")${t.project}(?=["-])`, 'g'), c.project);
  if (c.port && t.ports?.[0]) s = s.replace(new RegExp(`(?<=127\\.0\\.0\\.1:|"port":)${t.ports[0]}\\b`, 'g'), String(c.port));
  return { project: c.project, ...(await evalAll(JSON.parse(s))) };
}
