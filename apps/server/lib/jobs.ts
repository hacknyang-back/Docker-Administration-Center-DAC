// Job runner: every Docker/admin action becomes a job row (this table *is* the History).
import { randomUUID } from 'node:crypto';
import { jobSignal } from './exec.ts';
import { db } from './store.ts';

export type JobStatus = 'queued' | 'running' | 'success' | 'failed' | 'cancelled' | 'interrupted';
export interface JobMeta { action: string; title: string; privilege?: string; risk?: string; cli?: string; api?: string; args?: unknown; /** What a cancel leaves behind (cancelInfo): recorded as the reason. */ cancelNote?: string }
export interface JobCtx {
  id: string; log: (s: string) => void; step: (s: StepEvent) => void; signal: AbortSignal;
  /** The command ran and returned a result, but exited non-zero: record the job as failed with that code (History must match the CLI). */
  fail: (code: number, message: string) => void;
}
export interface StepEvent { id: string; status: 'pending' | 'running' | 'success' | 'failed' | 'skipped'; title?: string; cmd?: string; ms?: number }

type Listener = (ev: unknown) => void;
const live = new Map<string, { listeners: Set<Listener>; buf: string; steps: Record<string, StepEvent>; abort: AbortController }>();

// any case (Db_Password), and *_KEY names (API_KEY, ACCESS_KEY, PRIVATE_KEY) — found unmasked in History by the functional audit
// {0,64}, not *: unbounded, every keyword in a long run ("tokentoken…" in a build log) rescans the rest → seconds of blocked event loop
const WORDS = 'password|passwd|passphrase|token|secret|credential|api[_-]?key|access[_-]?key|private[_-]?key';
const SECRET_RE = new RegExp(`((?:(?:${WORDS}|(?<=[a-z0-9]_)pwd)[\\w-]{0,64}|auth)"?\\s*[=:]\\s*)("(?:[^"\\\\]|\\\\.)*"|'[^']*'|[^\\s",]+)`, 'gi');
const SECRET_KEY = new RegExp(`${WORDS}|(?<=[a-z0-9]_)pwd|^auth$`, 'i');
/** The same action arguments with the values of secret-looking names replaced. Before they become text: in a command line, a value with a space,
 *  a comma or a quote has no end that mask() could find. */
export function redact(v: any): any {
  if (Array.isArray(v)) return v.map((x) => { const m = typeof x === 'string' ? /^([\w.-]+)=[^]*$/.exec(x) : null; return m && SECRET_KEY.test(m[1]) ? `${m[1]}=••••••` : redact(x); });
  if (!v || typeof v !== 'object') return v;
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, SECRET_KEY.test(k) && ['string', 'number'].includes(typeof x) && x !== '' ? '••••••' : redact(x)]));
}
export const mask = (s: string) => s
  .replace(/(\bBearer\s+)[\w.~+/=-]+/gi, '$1••••••')
  .replace(/(:\/\/[^\s:/@]+:)[^\s@/]+@/g, '$1••••••@') // scheme://user:password@host
  .replace(SECRET_RE, (_m, k: string, v: string) => k + (/^["']/.test(v) ? `${v[0]}••••••${v[0]}` : '••••••'));

export function startJob<T>(meta: JobMeta, fn: (ctx: JobCtx) => Promise<T>): { id: string; done: Promise<T> } {
  const id = randomUUID();
  const abort = new AbortController();
  const entry = { listeners: new Set<Listener>(), buf: '', steps: {} as Record<string, StepEvent>, abort };
  live.set(id, entry);
  db.prepare(`insert into jobs(id,action,title,status,privilege,risk,cli,api,args,started_at) values(?,?,?,?,?,?,?,?,?,?)`)
    .run(id, meta.action, meta.title, 'running', meta.privilege ?? 'docker-socket', meta.risk ?? 'read', mask(meta.cli ?? ''), meta.api ?? '', mask(JSON.stringify(meta.args ?? {})), Date.now());
  const emit = (ev: unknown) => entry.listeners.forEach((l) => l(ev));
  let failed = null as { code: number; message: string } | null; // cast: set inside ctx.fail, TS would narrow a plain null to never
  const ctx: JobCtx = {
    id, signal: abort.signal,
    log: (s) => { const m = mask(s); entry.buf += m; emit({ type: 'log', data: m }); },
    step: (s) => { entry.steps[s.id] = { ...entry.steps[s.id], ...s }; emit({ type: 'step', step: entry.steps[s.id] }); },
    fail: (code, message) => { failed = { code, message }; },
  };
  const done = (async () => {
    try {
      const r = await jobSignal.run(abort.signal, () => fn(ctx));
      // also after a cancel that came too late: the work is done
      finish(id, failed ? 'failed' : 'success', failed?.code ?? 0, failed?.message ?? null);
      return r;
    } catch (e) {
      const err = e as Error & { exitCode?: number; code?: string };
      // only the cancel itself counts as cancelled; the job's own error stays one
      const cancelled = abort.signal.aborted && err.code === 'cancelled';
      // the Engine had the request but its answer is missing: nobody knows the result, so it is neither failed nor done
      const unknown = meta.risk !== 'read' && ['connection_lost', 'exit_unknown'].includes(err.code ?? '');
      if (cancelled && meta.cancelNote) err.message = meta.cancelNote;
      if (unknown) err.message += ' — the action may have finished; check the current state';
      ctx.log(`\n[DAC] ${err.message}\n`);
      finish(id, cancelled ? 'cancelled' : unknown ? 'interrupted' : 'failed', err.exitCode ?? 1, err.message);
      throw e;
    }
  })();
  done.catch(() => {});
  function finish(jid: string, status: JobStatus, code: number, error: string | null) {
    db.prepare('update jobs set status=?, exit_code=?, error=?, log=?, ended_at=? where id=?').run(status, code, error ? mask(error) : null, entry.buf.slice(-400_000), Date.now(), jid);
    emit({ type: 'end', status, exitCode: code, error });
    setTimeout(() => live.delete(jid), 60_000);
  }
  return { id, done };
}

export function subscribe(id: string, l: Listener): (() => void) | null {
  const e = live.get(id);
  if (!e) return null;
  l({ type: 'snapshot', log: e.buf, steps: Object.values(e.steps) });
  e.listeners.add(l);
  return () => e.listeners.delete(l);
}
/** Server shutdown: abort every running job so its docker CLI child dies with DAC instead of running on as an orphan. */
export const abortAll = () => live.forEach((e) => e.abort.abort());
export const cancelJob = (id: string) => { const e = live.get(id); if (!e) return false; e.abort.abort(); return true; };
export const getJob = (id: string) => db.prepare('select * from jobs where id=?').get(id);
export const listJobs = (limit = 200, action?: string) =>
  action ? db.prepare('select id,action,title,status,privilege,risk,cli,api,exit_code,error,started_at,ended_at from jobs where action like ? order by started_at desc limit ?').all(action + '%', limit)
    : db.prepare('select id,action,title,status,privilege,risk,cli,api,exit_code,error,started_at,ended_at from jobs order by started_at desc limit ?').all(limit);
