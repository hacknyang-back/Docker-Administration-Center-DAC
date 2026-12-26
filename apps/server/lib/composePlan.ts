// Which files `docker compose` reads for a folder: found out by DAC and named with -f, so that what runs is what the screen shows. Left to itself, Compose also follows COMPOSE_FILE in the folder's .env (any file, even an address on the internet) and looks in the
// folders above.
import { parseEnv } from 'node:util';
import { existsSync, statSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { readRegular, peek } from './files.ts';

export interface Plan { files: string[]; /** Only when COMPOSE_FILE put the first file in another folder: the .env files Compose reads then, the later one wins. Told only `-f`, it would look next to that file and miss the project's own. */ envFiles?: string[]; from: 'given' | 'env' | 'default'; /** COMPOSE_PROJECT_NAME decides the name of the project. (Which name that is, only Compose can say: it fills in variables and lower-cases.) */ nameFromEnv: boolean; profiles?: string }
const bad = (m: string, code = 'compose_file') => Object.assign(new Error(m), { statusCode: 400, code });
// the names Compose looks for, in its order
const DEFAULT = ['compose.yaml', 'compose.yml', 'docker-compose.yml', 'docker-compose.yaml'];
const OVERRIDE = ['compose.override.yml', 'compose.override.yaml', 'docker-compose.override.yml', 'docker-compose.override.yaml'];

/** `allowed`: resolves a path and throws when DAC may not read there (the project folder rules of actions.ts). */
export async function composePlan(dir: string, given: unknown[], allowed: (p: string) => Promise<string>, givenEnv: unknown[] = []): Promise<Plan> {
  const check = async (f: unknown) => {
    if (typeof f !== 'string' || !f || f === '-') throw bad(`not a Compose file: ${f}`);
    const p = await allowed(isAbsolute(f) ? f : resolve(dir, f));
    const r = readRegular(p);
    if (r.kind === 'missing') throw bad(`Compose file not found: ${f}`);
    if (r.kind === 'special') throw bad(`not an ordinary file: ${f}`);
    if (r.kind === 'large') throw bad(`Compose file is larger than 1 MB, so DAC cannot show it and does not run it: ${f}`);
    return p;
  };
  const readEnv = (p: string) => {
    const e = statSync(p, { throwIfNoEntry: false })?.isDirectory() ? { kind: 'missing' as const } : readRegular(p); // a folder .env is a Python environment: Compose passes it by
    if (e.kind === 'special') throw bad('.env is not an ordinary file');
    if (e.kind === 'large') throw bad('.env is larger than 1 MB');
    return e;
  };
  const envFile = join(dir, '.env'), e = readEnv(envFile);
  const file = e.kind === 'file' ? parseEnv(e.data.toString('utf8').replace(/^\uFEFF/, '').replace(/^(\s*COMPOSE_\w+)\s*:\s/gm, '$1=')) : {};
  const env = (k: string) => process.env[k] || file[k]; // the environment wins over .env, as in Compose
  const plain = (k: string) => { const v = env(k); if (v?.includes('$')) throw bad(`${k} uses a variable, which DAC does not resolve: ${v}`); return v; };

  let from: Plan['from'] = 'given', names = given;
  if (!names.length) {
    const list = plain('COMPOSE_FILE');
    if (list) { from = 'env'; names = list.split(plain('COMPOSE_PATH_SEPARATOR') || ':').filter(Boolean); }
    else {
      from = 'default';
      const main = DEFAULT.find((n) => existsSync(join(dir, n)));
      if (!main) throw bad(`no Compose file in this folder (${DEFAULT[0]})`, 'no_compose_file');
      const over = OVERRIDE.find((n) => existsSync(join(dir, n)));
      names = over ? [main, over] : [main];
    }
  }
  const files = await Promise.all(names.map(check)), first = dirname(files[0]);
  const envFiles = givenEnv.length ? await Promise.all(givenEnv.map(check)) : from === 'env' && first !== resolve(dir) ? [join(first, '.env'), envFile].filter((p) => readEnv(p).kind === 'file') : [];
  return { files, ...(envFiles.length ? { envFiles } : {}), from, nameFromEnv: !!env('COMPOSE_PROJECT_NAME'), ...(env('COMPOSE_PROFILES') ? { profiles: env('COMPOSE_PROFILES') } : {}) };
}

/** Does a folder outside the workspace look like the Compose project a container's label says it is? The label alone may name any folder: the author
 *  of an image can write `/etc` there. */
export const holdsCompose = (dir: string, files: string[]) => [...files, ...DEFAULT.map((n) => join(dir, n))].some((f) => /\.(ya?ml|json)$/i.test(f) && /^(?:["']?(?:services|include)["']?|[\s{]*"(?:services|include)")\s*:/m.test(peek(f) ?? '')); // the default names too: the file may have been renamed since
