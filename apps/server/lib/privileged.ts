// Privileged Helper bridge. Default: password from the browser → `sudo -S` for one batch, then dropped.
// Optional: privileged/setup-helper.sh installs a root-owned copy + sudoers rule → `sudo -n` works without a password.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import os from 'node:os';
import { dirname, join } from 'node:path';
import { run, sh, type RunOpts } from './exec.ts';
import { ROOT } from './store.ts';
import { mask } from './mask.ts';
import { q } from '../../../packages/actions/registry.ts';

/** `owner`: who must own the installed copy (root); `sums`: the files of the last release. One object so the tests can point it elsewhere; nothing outside sets it. */
export const HELPER = { installed: '/usr/local/lib/dac/dac-helper.sh', local: join(ROOT, 'privileged/dac-helper.sh'), owner: 0, sums: join(ROOT, 'content/security/RELEASE-SHA256SUMS') };
const sha = (f: string) => { try { return createHash('sha256').update(readFileSync(f)).digest('hex'); } catch { return null; } }; // null: missing or unreadable

export type HelperProblem = 'different' | 'unsafe' | 'not_allowed' | null;
/** Which root path is used, and why an installed copy is not. Asked again for every action.
 *  Finds an outdated or damaged copy. It is no defence against a program of the same user: that one can change DAC itself. */
export async function helperState() {
  const local = sha(HELPER.local);
  const release = existsSync(HELPER.sums) ? readFileSync(HELPER.sums, 'utf8').includes(`${local}  privileged/dac-helper.sh`) : null;
  const state = (mode: 'installed' | 'password', problem: HelperProblem) => ({ mode, problem, release, sha256: local });
  if (!existsSync(HELPER.installed)) return state('password', null);
  // root-owned and writable by root only, file and folder: else another user could replace what sudo runs
  const safe = [HELPER.installed, dirname(HELPER.installed)].every((f) => { const s = statSync(f); return s.uid === HELPER.owner && !(s.mode & 0o022); });
  if (!safe) return state('password', 'unsafe');
  if (!local || sha(HELPER.installed) !== local) return state('password', 'different');
  const r = await run('sudo', ['-n', HELPER.installed, 'check'], { timeoutMs: 4000 });
  return r.code === 0 ? state('installed', null) : state('password', 'not_allowed');
}
export const helperMode = async () => (await helperState()).mode;

export class PrivError extends Error { exitCode: number; constructor(m: string, c: number) { super(m); this.exitCode = c; } }

/** Every place on the way to the file (the file, the folders it is in) that another account can change. A folder of a group is one of them too, except
 *  the user's own group: Ubuntu gives everybody a group of their own name and makes new files group-writable. Up to `/`: whoever may write to a folder
 *  above can put another one in its place, unless the folder is sticky as /tmp is. */
async function openPlaces(file: string) {
  let own: boolean | undefined; const { gid, uid } = os.userInfo(), out: { path: string; owner: number }[] = []; // not process.getgid(): DAC is started through `sg docker`
  const mine = async () => (own ??= ((g) => g[0] === os.userInfo().username && !(g[3] ?? '').split(',').some((m) => m && m !== g[0]))((await sh('getent', ['group', String(gid)])).trim().split(':')));
  for (let f = realpathSync(file), below = false; ; f = dirname(f), below = true) {
    const s = statSync(f);
    if ((s.uid !== uid && s.uid !== 0) || (!(below && s.mode & 0o1000) && (s.mode & 0o002 || (s.mode & 0o020 && s.gid !== 0 && !(s.gid === gid && await mine()))))) out.push({ path: f, owner: s.uid });
    if (f === '/') return out;
  }
}
/** The first of them; null when only this user (or root) can change the file. */
export const changeable = async (file: string) => (await openPlaces(file))[0]?.path ?? null;

/** Why DAC does not run its file as root, with the command that helps. */
function refusal(open: { path: string; owner: number }[]) {
  const foreign = open.find((o) => o.owner !== 0 && o.owner !== os.userInfo().uid);
  if (foreign) return `${foreign.path} 은(는) 다른 계정의 것이라 그 계정이 바꿀 수 있습니다. 그래서 root로 실행하지 않습니다. DAC를 내 계정으로, 내 홈 폴더 안에 다시 받으세요`;
  return `${open[0].path} 을(를) 다른 사용자가 바꿀 수 있어 root로 실행하지 않습니다. 기본 그룹이 docker인 터미널(newgrp docker)에서 DAC를 받으면 docker 그룹의 다른 사람도 파일을 바꿀 수 있게 됩니다. `
    + `터미널에서 다음 명령을 실행한 뒤 다시 시도하세요: ${open.some((o) => o.owner === 0) ? 'sudo ' : ''}chmod go-w ${open.map((o) => q(o.path)).join(' ')}`;
}

/** Run one helper action. `password` is used once per call and never logged. */
export async function runHelper(action: string, arg: string | undefined, password: string | undefined, onData: RunOpts['onData'] = () => {}) {
  const mode = await helperMode();
  const args = mode === 'installed'
    ? ['-n', HELPER.installed, action, ...(arg ? [arg] : [])]
    : ['-S', '-p', '', '-k', '/bin/bash', HELPER.local, action, ...(arg ? [arg] : [])];
  if (mode === 'password' && !password) throw new PrivError('관리자 비밀번호가 필요합니다 (sudo)', 401);
  const open = mode === 'password' ? await openPlaces(HELPER.local) : [];
  if (open.length) throw new PrivError(refusal(open), 403);
  const r = await run('sudo', args, { input: mode === 'password' ? password + '\n' : undefined, onData }); // no cancel: an ordinary user may not signal a root process
  if (/incorrect password|암호가 틀|Sorry, try again|잘못된 암호/i.test(r.stderr)) throw new PrivError('sudo 비밀번호가 올바르지 않습니다', 401);
  if (r.code !== 0) {
    // the helper's own reason (they are in Korean), else the last thing its programs said: "exit 3" alone helps nobody
    const said = r.stderr.split('\n').map((l) => l.trim()).filter(Boolean).reverse(), why = said.find((l) => /[가-힣]/.test(l)) ?? said[0];
    throw new PrivError(`${action} 실패${why ? `: ${mask(why).slice(0, 400)}` : ''} (exit ${r.code})`, r.code);
  }
  return r;
}

/** Verify a sudo password without running anything else. */
export async function checkPassword(password: string) {
  // only a rejected/missing password is "wrong password"; e.g. "not in the sudoers file" must surface as itself
  try { await runHelper('check', undefined, password); return true; } catch (e) { if ((e as PrivError).exitCode === 401) return false; throw e; }
}
