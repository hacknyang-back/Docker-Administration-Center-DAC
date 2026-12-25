// Which files `docker compose` reads for a folder, and under which project name: found out by DAC and named with -f, so that what runs is what the
// screen shows. Left to itself, Compose also follows COMPOSE_FILE in the folder's .env (any file, even an address on the internet) and looks in the
// folders above.
import { parseEnv } from 'node:util';
import { basename, isAbsolute, join, resolve } from 'node:path';
import YAML from 'yaml';
import { readRegular, textOf, peek } from './files.ts';

export interface Plan { files: string[]; from: 'given' | 'env' | 'default'; project: string; projectFrom: 'env' | 'name' | 'folder'; profiles?: string }
const bad = (m: string) => Object.assign(new Error(m), { statusCode: 400, code: 'compose_file' });
// the names Compose looks for, in its order
const DEFAULT = ['compose.yaml', 'compose.yml', 'docker-compose.yml', 'docker-compose.yaml'];
const OVERRIDE = ['compose.override.yml', 'compose.override.yaml', 'docker-compose.override.yml', 'docker-compose.override.yaml'];
export const folderProject = (dir: string) => basename(dir).toLowerCase().replace(/[^a-z0-9_-]/g, '').replace(/^[_-]+/, '');

/** `allowed`: resolves a path and throws when DAC may not read there (the project folder rules of actions.ts). */
export async function composePlan(dir: string, given: unknown[], allowed: (p: string) => Promise<string>): Promise<Plan> {
  const check = async (f: unknown) => {
    if (typeof f !== 'string' || !f || f === '-') throw bad(`not a Compose file: ${f}`);
    const p = await allowed(isAbsolute(f) ? f : resolve(dir, f));
    const r = readRegular(p);
    if (r.kind === 'missing') throw bad(`Compose file not found: ${f}`);
    if (r.kind === 'special') throw bad(`not an ordinary file: ${f}`);
    if (r.kind === 'large') throw bad(`Compose file is larger than 1 MB, so DAC cannot show it and does not run it: ${f}`);
    return { p, text: textOf(r.data) ?? '' };
  };
  const e = readRegular(join(dir, '.env'));
  if (e.kind === 'special') throw bad('.env is not an ordinary file');
  if (e.kind === 'large') throw bad('.env is larger than 1 MB');
  const file = e.kind === 'file' ? parseEnv(e.data.toString('utf8')) : {};
  const env = (k: string) => process.env[k] || file[k]; // the environment wins over .env, as in Compose
  const plain = (k: string) => { const v = env(k); if (v?.includes('$')) throw bad(`${k} uses a variable, which DAC does not resolve: ${v}`); return v; };

  let from: Plan['from'] = 'given', names = given;
  if (!names.length) {
    const list = plain('COMPOSE_FILE');
    if (list) { from = 'env'; names = list.split(plain('COMPOSE_PATH_SEPARATOR') || ':').filter(Boolean); }
    else {
      from = 'default';
      const { existsSync } = await import('node:fs');
      const main = DEFAULT.find((n) => existsSync(join(dir, n)));
      if (!main) throw bad(`no Compose file in this folder (${DEFAULT[0]})`);
      const over = OVERRIDE.find((n) => existsSync(join(dir, n)));
      names = over ? [main, over] : [main];
    }
  }
  const files = await Promise.all(names.map(check));
  const own = env('COMPOSE_PROJECT_NAME');
  // the last file that names the project wins
  const name = files.map((f) => { try { const n = YAML.parse(f.text)?.name; return typeof n === 'string' ? n : ''; } catch { return ''; } }).filter(Boolean).at(-1);
  return { files: files.map((f) => f.p), from, ...(own ? { project: own, projectFrom: 'env' as const } : name ? { project: name, projectFrom: 'name' as const } : { project: folderProject(dir), projectFrom: 'folder' as const }),
    ...(env('COMPOSE_PROFILES') ? { profiles: env('COMPOSE_PROFILES') } : {}) };
}

/** Does a folder outside the workspace look like the Compose project a container's label says it is? The label alone may name any folder: the author
 *  of an image can write `/etc` there. */
export const holdsCompose = (files: string[]) => files.some((f) => /\.(ya?ml|json)$/i.test(f) && /^\s*["']?(services|include)["']?\s*:/m.test(peek(f) ?? ''));
