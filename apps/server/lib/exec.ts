// Run programs with argument arrays (never a shell string) to avoid injection.
import { spawn } from 'node:child_process';
import { AsyncLocalStorage } from 'node:async_hooks';

/** Cancel signal of the job this code runs in (set by startJob). Engine requests made inside a job follow it, so waiting without a time limit can always be cancelled. */
export const jobSignal = new AsyncLocalStorage<AbortSignal>();

export interface RunResult { code: number; stdout: string; stderr: string }
export interface RunOpts { input?: string; cwd?: string; env?: Record<string, string>; onData?: (chunk: string, stream: 'out' | 'err') => void; timeoutMs?: number; signal?: AbortSignal; /** Time a stopped program gets to end by itself before SIGKILL. */ killAfterMs?: number }

/** Settles when the program has ended, also after a cancel or timeout: until then it may still be changing things. */
export function run(cmd: string, args: string[], o: RunOpts = {}): Promise<RunResult> {
  if (o.signal?.aborted) return Promise.resolve({ code: 130, stdout: '', stderr: `${cmd} was not started: cancelled` });
  return new Promise((resolveP) => {
    let stdout = '', stderr = '';
    let p;
    try {
      p = spawn(cmd, args, { cwd: o.cwd, env: { ...process.env, LC_ALL: 'C.UTF-8', ...o.env } });
    } catch (e) { return resolveP({ code: 127, stdout: '', stderr: String(e) }); }
    let t: NodeJS.Timeout | undefined, k: NodeJS.Timeout | undefined;
    const settle = (r: RunResult) => { clearTimeout(t); clearTimeout(k); o.signal?.removeEventListener('abort', stop); resolveP(r); };
    // after SIGKILL do not wait for 'close': a grandchild may keep the pipes open
    const stop = () => { p.kill('SIGTERM'); k ??= setTimeout(() => { p.kill('SIGKILL'); settle({ code: 137, stdout, stderr: `${stderr}\n${cmd} did not end and was killed` }); }, o.killAfterMs ?? 30_000); };
    if (o.timeoutMs) t = setTimeout(() => { stderr += `${cmd} did not finish within ${o.timeoutMs! / 1000} s`; stop(); }, o.timeoutMs);
    o.signal?.addEventListener('abort', stop, { once: true });
    p.stdout.on('data', (d) => { const s = d.toString(); stdout += s; o.onData?.(s, 'out'); });
    p.stderr.on('data', (d) => { const s = d.toString(); stderr += s; o.onData?.(s, 'err'); });
    p.on('error', (e: NodeJS.ErrnoException) => settle({ code: e.code === 'ENOENT' ? 127 : 1, stdout, stderr: stderr + String(e.message) }));
    p.on('close', (code) => settle({ code: code ?? 1, stdout, stderr }));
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
