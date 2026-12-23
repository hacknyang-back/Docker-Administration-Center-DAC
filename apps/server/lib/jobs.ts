// Job runner: every Docker/admin action becomes a job row (this table *is* the History).
import { randomUUID } from 'node:crypto';
import { jobSignal } from './exec.ts';
import { db } from './store.ts';
import { mask, clipRaw, openSecret } from './mask.ts';
import { clip, grow } from '../../../packages/actions/clip.ts';

export { mask, redact } from './mask.ts';

export type JobStatus = 'queued' | 'running' | 'success' | 'failed' | 'cancelled' | 'interrupted';
export interface JobMeta { action: string; title: string; privilege?: string; risk?: string; cli?: string; api?: string; args?: unknown; /** What a cancel leaves behind (cancelInfo): recorded as the reason. */ cancelNote?: string }
export interface JobCtx {
  id: string; /** What a program prints comes in pieces: pass its stream. Without one it is DAC's own message, whole. */ log: (s: string, from?: 'out' | 'err') => void; step: (s: StepEvent) => void; signal: AbortSignal;
  /** The command ran and returned a result, but exited non-zero: record the job as failed with that code (History must match the CLI). */
  fail: (code: number, message: string) => void;
}
export interface StepEvent { id: string; status: 'pending' | 'running' | 'success' | 'failed' | 'skipped'; title?: string; cmd?: string; ms?: number }

const ERROR_MAX = 8000; // characters of one error message: shown in a callout, kept in the history
type Listener = (ev: unknown) => void;
const live = new Map<string, { listeners: Set<Listener>; buf: string; steps: Record<string, StepEvent>; abort: AbortController; /** The last event, once the job has ended. */ end?: unknown }>();

export function startJob<T>(meta: JobMeta, fn: (ctx: JobCtx) => Promise<T>): { id: string; done: Promise<T> } {
  const id = randomUUID();
  const abort = new AbortController();
  const entry = { listeners: new Set<Listener>(), buf: '', steps: {} as Record<string, StepEvent>, abort, end: undefined as unknown };
  live.set(id, entry);
  db.prepare(`insert into jobs(id,action,title,status,privilege,risk,cli,api,args,started_at) values(?,?,?,?,?,?,?,?,?,?)`)
    .run(id, meta.action, meta.title, 'running', meta.privilege ?? 'docker-socket', meta.risk ?? 'read', mask(meta.cli ?? ''), meta.api ?? '', mask(JSON.stringify(meta.args ?? {})), Date.now());
  const emit = (ev: unknown) => entry.listeners.forEach((l) => l(ev));
  let failed = null as { code: number; message: string } | null; // cast: set inside ctx.fail, TS would narrow a plain null to never
  // Output comes in pieces that can end inside a secret. Whole lines are written at once; an unfinished line waits 100 ms for its rest, a secret
  // whose value is not complete about a second, so that mask() sees it whole.
  const tail = () => ({ text: '', since: 0, timer: undefined as NodeJS.Timeout | undefined }), tails = { out: tail(), err: tail() };
  const write = (t: typeof tails.out, n = t.text.length) => {
    const m = mask(t.text.slice(0, n)); t.text = t.text.slice(n); t.since = Date.now();
    if (m) { entry.buf = grow(entry.buf, m); emit({ type: 'log', data: m }); }
  };
  const idle = (t: typeof tails.out) => {
    const open = openSecret(t.text); if (open) write(t, open);
    if (t.text && Date.now() - t.since < 1000) t.timer = setTimeout(idle, 100, t); else write(t);
  };
  const flush = () => Object.values(tails).forEach((t) => { clearTimeout(t.timer); write(t); });
  const ctx: JobCtx = {
    id, signal: abort.signal,
    log: (s, from) => {
      if (!from) { flush(); return write({ ...tail(), text: s }); } // DAC's own words: whole, after what the program said, and not the value of a name in it
      const t = tails[from];
      if (!t.text) t.since = Date.now();
      t.text += s; clearTimeout(t.timer);
      const open = openSecret(t.text), ready = Math.min(t.text.lastIndexOf('\n') + 1, open);
      if (ready) write(t, ready);
      // too long to wait: all but the secret, or the last word, which may be half a name
      else if (t.text.length > 200_000 || Date.now() - t.since > 1000) write(t, Math.min(open, t.text.length - /[\w"-]*$/.exec(t.text.slice(-64))![0].length) || t.text.length);
      if (t.text) t.timer = setTimeout(idle, 100, t);
    },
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
      err.message = clipRaw(err.message, ERROR_MAX);
      // only the cancel itself counts as cancelled; the job's own error stays one
      const cancelled = abort.signal.aborted && err.code === 'cancelled';
      // the Engine had the request but its answer is missing: nobody knows the result, so it is neither failed nor done
      const unknown = meta.risk !== 'read' && ['connection_lost', 'exit_unknown'].includes(err.code ?? '');
      if (cancelled && meta.cancelNote) err.message = meta.cancelNote;
      if (unknown) err.message += ' — the action may have finished; check the current state';
      flush(); ctx.log(`\n[DAC] ${err.message}\n`);
      finish(id, cancelled ? 'cancelled' : unknown ? 'interrupted' : 'failed', err.exitCode ?? 1, err.message);
      throw e;
    }
  })();
  done.catch(() => {});
  function finish(jid: string, status: JobStatus, code: number, message: string | null) {
    flush();
    const error = message && mask(clipRaw(message, ERROR_MAX));
    db.prepare('update jobs set status=?, exit_code=?, error=?, log=?, ended_at=? where id=?').run(status, code, error, clip(entry.buf), Date.now(), jid);
    emit(entry.end = { type: 'end', status, exitCode: code, error });
    setTimeout(() => live.delete(jid), 60_000);
  }
  return { id, done };
}

export function subscribe(id: string, l: Listener): (() => void) | null {
  const e = live.get(id);
  if (!e) return null;
  l({ type: 'snapshot', log: clip(e.buf), steps: Object.values(e.steps) });
  if (e.end) l(e.end); // ended while this page was away: without this it would wait for ever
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
