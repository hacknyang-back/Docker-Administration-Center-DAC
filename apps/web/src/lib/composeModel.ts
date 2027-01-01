// What Compose Studio shows about a project: the plan (which files and project name Compose will use) and the YAML in the editor, which can hold anything.
import { route } from './route.ts';

/** GET /api/compose/plan */
export interface Plan { files: string[]; envFiles?: string[]; from: 'given' | 'env' | 'default'; /** '' when Compose cannot say it (a mistake in the file) */ project: string; nameFromEnv: boolean; profiles?: string }
export const planUrl = (dir: string, files?: string[]) => `/compose/plan?dir=${encodeURIComponent(dir)}${(files ?? []).map((f) => `&file=${encodeURIComponent(f)}`).join('')}`;
/** Why nothing that reads the files may start, or '' when the plan stands. */
export const planProblem = (p: Plan | null | undefined, error?: { message: string } | null) => (error ? error.message : !p ? '…' : !Array.isArray(p.files) || !p.files.length ? 'Compose 파일이 없습니다. 편집기의 내용을 저장하면 만들어집니다.' : '');
/** Arguments that name exactly what runs. The project is named only when the page was opened for one: Compose finds the name in the files by itself.
 *  Without a plan the name alone is enough to stop or remove a project. */
export const planTarget = (dir: string, p: Plan | null, given: { files?: string[]; project?: string }) => {
  const file = p?.files?.length ? p.files : given.files, project = given.project;
  return { dir, ...(p?.files?.length && p.envFiles?.length ? { envFile: p.envFiles } : {}), ...(file?.length ? { file } : {}), ...(project ? { project } : {}) };
};
/** The other folders that containers of this project were started from. */
export function otherFolders(seen: (string | undefined)[], dir: string, workspace?: string) {
  const own = dir.startsWith('/') ? dir.replace(/(.)\/+$/, '$1') : workspace ? `${workspace.replace(/\/+$/, '')}/${dir}` : null;
  const tail = dir.startsWith('/') ? null : `/${[...(workspace?.split('/').filter(Boolean).slice(-1) ?? []), dir].join('/')}`; // the same folder reached through a link in its path
  return [...new Set(seen)].filter((d): d is string => !!d && d !== own && !(tail && d.endsWith(tail)));
}
/** The Studio with file `edit` in the editor; `files` keeps its order, which decides what overrides what. */
export const studioPath = (dir: string, o: { project?: string; files?: string[]; edit?: string }) => {
  const q = [o.project ? `project=${encodeURIComponent(o.project)}` : '', o.files?.length ? `file=${o.files.map(encodeURIComponent).join(',')}` : '', o.edit ? `edit=${encodeURIComponent(o.edit)}` : ''].filter(Boolean).join('&');
  return route('compose', dir) + (q ? `?${q}` : '');
};
/** The same file, one of the two possibly named from the workspace. */
export const sameFile = (abs: string, p: string) => abs === p || (!p.startsWith('/') && abs.endsWith(`/${p}`));

// ── YAML of any shape → what the drawing needs
const obj = (v: unknown): Record<string, any> => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, any> : {});
const arr = (v: unknown): any[] => (Array.isArray(v) ? v : v === null || v === undefined || typeof v === 'object' ? [] : [v]).filter((x) => x !== null && x !== undefined);
const names = (v: unknown): string[] => [...new Set((Array.isArray(v) ? arr(v).filter((x) => typeof x !== 'object').map(String) : Object.keys(obj(v))))];
const text = (v: unknown) => (v === null || v === undefined ? '' : typeof v === 'object' ? '?' : String(v));

/** Mount type as Compose reads it: short syntax "src:dst" (path → bind, name → volume), a lone "dst" is an anonymous volume; long syntax has `type`. */
const mountOf = (m: any): [string, string] => {
  if (typeof m === 'object') { const t = text(m.type) || 'volume'; return [t, text(m.source) || (t === 'volume' ? '(익명) ' : '') + text(m.target)]; }
  const s = String(m); if (!s.includes(':')) return ['volume', `(익명) ${s}`];
  const src = s.split(':')[0]; return [/^[./~$]/.test(src) ? 'bind' : 'volume', src];
};
export interface ServiceView { name: string; image: string; ports: string[]; volumes: [string, string][]; networks: string[]; deps: string[] }
export interface ModelView { services: ServiceView[]; networks: { name: string; internal: boolean }[]; include: boolean }
export function modelView(model: unknown): ModelView {
  const m = obj(model), nets = obj(m.networks);
  const services = Object.entries(obj(m.services)).map(([name, x]): ServiceView => {
    const v = obj(x), own = names(v.networks), build = obj(v.build);
    return { name, image: text(v.image) || (v.build ? `build: ${text(typeof v.build === 'object' ? build.context : v.build) || '.'}` : ''),
      ports: arr(v.ports).map((p) => (typeof p === 'object' ? `${text(p.published)}→${text(p.target)}` : String(p).split(':').slice(-2).join('→'))),
      volumes: arr(v.volumes).map(mountOf), networks: own.length ? own : ['default'], deps: names(v.depends_on) };
  });
  return { services, networks: [...new Set(['default', ...Object.keys(nets)])].filter((n) => n !== 'default' || services.some((s) => s.networks.includes('default'))).map((name) => ({ name, internal: Object.hasOwn(nets, name) && !!obj(nets[name]).internal })), include: !!m.include };
}

/** Only compare what Compose actually supplied. Images and process state are separate observations. */
export function compareConfig(desired?: string, label?: string) {
  return !desired || !label ? 'unknown' : desired === label ? 'equal' : 'different';
}
