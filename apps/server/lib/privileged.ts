// Privileged Helper bridge. Default: password from the browser → `sudo -S` for one batch, then dropped.
// Optional: privileged/setup-helper.sh installs a root-owned copy + sudoers rule → `sudo -n` works without a password.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import os from 'node:os';
import { dirname, join } from 'node:path';
import { run, sh, type RunOpts } from './exec.ts';
import { ROOT } from './store.ts';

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

/** The file, or a folder it is in, that another account can change; null when only this user (or root) can. A folder of a group is one of them too, except
 *  the user's own group: Ubuntu gives everybody a group of their own name and makes new files group-writable. Up to `/`: whoever may write to a folder
 *  above can put another one in its place, unless the folder is sticky as /tmp is. */
export async function changeable(file: string): Promise<string | null> {
  let own: boolean | undefined; const { gid, uid } = os.userInfo(); // not process.getgid(): DAC is started through `sg docker`
  const mine = async () => (own ??= ((g) => g[0] === os.userInfo().username && !(g[3] ?? '').split(',').some((m) => m && m !== g[0]))((await sh('getent', ['group', String(gid)])).trim().split(':')));
  for (let f = realpathSync(file), below = false; ; f = dirname(f), below = true) {
    const s = statSync(f);
    if (s.uid !== uid && s.uid !== 0) return f;
    if (!(below && s.mode & 0o1000) && (s.mode & 0o002 || (s.mode & 0o020 && s.gid !== 0 && !(s.gid === gid && await mine())))) return f;
    if (f === '/') return null;
  }
}

/** Run one helper action. `password` is used once per call and never logged. */
export async function runHelper(action: string, arg: string | undefined, password: string | undefined, onData: RunOpts['onData'] = () => {}) {
  const mode = await helperMode();
  const args = mode === 'installed'
    ? ['-n', HELPER.installed, action, ...(arg ? [arg] : [])]
    : ['-S', '-p', '', '-k', '/bin/bash', HELPER.local, action, ...(arg ? [arg] : [])];
  if (mode === 'password' && !password) throw new PrivError('관리자 비밀번호가 필요합니다 (sudo)', 401);
  const open = mode === 'password' && (await changeable(HELPER.local));
  if (open) throw new PrivError(`${open} 을(를) 다른 사용자가 바꿀 수 있어 root로 실행하지 않습니다. 소유자가 나인지 확인하고 chmod go-w 로 권한을 고친 뒤 다시 시도하세요`, 403);
  const r = await run('sudo', args, { input: mode === 'password' ? password + '\n' : undefined, onData }); // no cancel: an ordinary user may not signal a root process
  if (/incorrect password|암호가 틀|Sorry, try again|잘못된 암호/i.test(r.stderr)) throw new PrivError('sudo 비밀번호가 올바르지 않습니다', 401);
  if (r.code !== 0) throw new PrivError(`${action} 실패 (exit ${r.code})`, r.code);
  return r;
}

/** Verify a sudo password without running anything else. */
export async function checkPassword(password: string) {
  // only a rejected/missing password is "wrong password"; e.g. "not in the sudoers file" must surface as itself
  try { await runHelper('check', undefined, password); return true; } catch (e) { if ((e as PrivError).exitCode === 401) return false; throw e; }
}
