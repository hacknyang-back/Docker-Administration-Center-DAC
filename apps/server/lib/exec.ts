// Run programs with argument arrays (never a shell string) to avoid injection.
import { spawn } from 'node:child_process';
import { AsyncLocalStorage } from 'node:async_hooks';
import { clipRaw, growRaw } from './mask.ts';

/** Cancel signal of the job this code runs in (set by startJob). Engine requests made inside a job follow it, so waiting without a time limit can always be cancelled. */
export const jobSignal = new AsyncLocalStorage<AbortSignal>();

/** Largest answer held whole (a program's output that DAC reads itself, an Engine reply). Real ones stay far below. */
export const READ_MAX = 64_000_000;

export interface RunResult { code: number; stdout: string; stderr: string }
export interface RunOpts { input?: string; cwd?: string; env?: Record<string, string>; onData?: (chunk: string, stream: 'out' | 'err') => void; timeoutMs?: number; signal?: AbortSignal; /** Time a stopped program gets to end by itself before SIGKILL. */ killAfterMs?: number }

/** Settles when the program has ended, also after a cancel or timeout: until then it may still be changing things.
 *  With `onData` the caller has seen everything: a long output comes back shortened (clip) and the program goes on. Without it the caller
 *  needs all of it (JSON, a list): a program that prints more than READ_MAX is ended and fails, half an answer must not pass for a whole one. */
export function run(cmd: string, args: string[], o: RunOpts = {}): Promise<RunResult> {
  if (o.signal?.aborted) return Promise.resolve({ code: 130, stdout: '', stderr: `${cmd} was not started: cancelled` });
  return new Promise((resolveP) => {
    let stdout = '', stderr = '', full = false;
    let p;
    try {
      p = spawn(cmd, args, { cwd: o.cwd, env: { ...process.env, LC_ALL: 'C.UTF-8', ...o.env } });
    } catch (e) { return resolveP({ code: 127, stdout: '', stderr: String(e) }); }
    let t: NodeJS.Timeout | undefined, k: NodeJS.Timeout | undefined;
    const settle = (r: RunResult) => { clearTimeout(t); clearTimeout(k); o.signal?.removeEventListener('abort', stop); resolveP({ ...r, stdout: o.onData ? clipRaw(r.stdout) : r.stdout, stderr: o.onData ? clipRaw(r.stderr) : r.stderr }); };
    // after SIGKILL do not wait for 'close': a grandchild may keep the pipes open
    // no pid: the program never started ('error' follows). Node would still signal, to whatever its unset pid happens to be, 0 (DAC's own group) included
    const stop = () => { if (!p.pid) return; p.kill('SIGTERM'); k ??= setTimeout(() => { p.kill('SIGKILL'); settle({ code: 137, stdout, stderr: `${stderr}\n${cmd} did not end and was killed` }); }, o.killAfterMs ?? 30_000); };
    if (o.timeoutMs) t = setTimeout(() => { stderr += `${cmd} did not finish within ${o.timeoutMs! / 1000} s`; stop(); }, o.timeoutMs);
    o.signal?.addEventListener('abort', stop, { once: true });
    const add = (old: string, s: string) => {
      if (o.onData) return growRaw(old, s);
      if (stdout.length + stderr.length + s.length <= READ_MAX) return old + s;
      full = true; stop(); p.stdout.destroy(); p.stderr.destroy(); // its children too: they get EPIPE
      return '';
    };
    p.stdout.on('data', (d) => { const s = d.toString(); stdout = add(stdout, s); o.onData?.(s, 'out'); });
    p.stderr.on('data', (d) => { const s = d.toString(); stderr = add(stderr, s); o.onData?.(s, 'err'); });
    p.on('error', (e: NodeJS.ErrnoException) => settle({ code: e.code === 'ENOENT' ? 127 : 1, stdout, stderr: stderr + String(e.message) }));
    p.on('close', (code) => settle(full ? { code: code || 1, stdout: '', stderr: `${cmd} printed more than ${READ_MAX / 1e6} MB and was stopped` } : { code: code ?? 1, stdout, stderr }));
    // a child that exits before reading stdin (sudo refusing early, `docker login` with a bad flag) makes this write EPIPE;
    // unhandled, that error would kill DAC. The exit code above already reports the failure.
    p.stdin.on('error', () => {});
    if (o.input !== undefined) p.stdin.end(o.input); else p.stdin.end();
  });
}

/** Quick capture helper: trimmed stdout or '' on failure. */
export async function sh(cmd: string, args: string[] = [], timeoutMs = 8000): Promise<string> {
  const r = await run(cmd, args, { timeoutMs });
  return r.code === 0 ? r.stdout.trim() : '';
}
