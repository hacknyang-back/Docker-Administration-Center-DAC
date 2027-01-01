import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { getLang } from './i18n';
import { store } from './store';
import { isStreamError } from './stream';
import { authHeaders, signedOut, wsProtocols } from './session';

export class ApiError extends Error { status: number; code: string; jobId?: string; constructor(m: string, s: number, c: string, j?: string) { super(m); this.status = s; this.code = c; this.jobId = j; } }

export async function http<T = any>(method: string, url: string, body?: unknown, fileHash?: string): Promise<T> {
  const auth = authHeaders();
  const r = await fetch('/api' + url, { method, headers: { ...auth, ...(fileHash ? { 'X-DAC-File-Hash': fileHash } : {}), ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined, credentials: 'omit' });
  const text = await r.text();
  let j: any = null; try { j = text ? JSON.parse(text) : null; } catch { j = text; }
  if (r.status === 401 && j?.error === 'login_required' && auth.Authorization === authHeaders().Authorization) signedOut.set(true); // not for a late answer from before another tab signed in
  if (!r.ok) throw new ApiError(j?.message ?? r.statusText, r.status, j?.error ?? 'error', j?.jobId);
  return j as T;
}
export const get = <T = any>(u: string) => http<T>('GET', u);
export const post = <T = any>(u: string, b: unknown = {}) => http<T>('POST', u, b);
export const put = <T = any>(u: string, b: unknown) => http<T>('PUT', u, b);

/** Reads of the current screen whose last attempt failed. The shell shows them in one place, so no page can pass old or missing data for current. */
export interface ReadFailure { what: string; message: string; code?: string; /** when the data still on screen was read; 0 = never */ at: number; retry?: () => void }
export const readFailures = store<Record<string, ReadFailure>>({});
const report = (id: string, f: ReadFailure | null) => {
  if (!f && !readFailures.get()[id]) return;
  readFailures.set((all) => { const { [id]: _, ...rest } = all; return f ? { ...rest, [id]: f } : rest; });
};

/** Fetch hook with reload + optional polling. `null` url = skip. Data always belongs to the current url; after a failed poll it stays, with `error` set. */
export function useApi<T = any>(url: string | null, poll = 0) {
  const id = useId();
  const [st, setSt] = useState<{ url: string | null; data: T | null; error: ApiError | null }>({ url, data: null, error: null });
  const [loading, setLoading] = useState(!!url);
  const want = useRef<string | null>(null); // what is on screen now; an answer for anything else is dropped
  const epoch = useRef(0);
  const at = useRef(0), sent = useRef(0), shown = useRef(0);
  const load = useCallback(async () => {
    if (!url) return;
    const n = ++sent.current, gen = epoch.current;
    const late = () => epoch.current !== gen || want.current !== url || n < shown.current; // a slow older answer must not replace a newer one
    setLoading(true);
    try {
      const data = await get<T>(url); if (late()) return;
      shown.current = n; at.current = Date.now(); setSt({ url, data, error: null }); report(id, null);
    } catch (e) {
      if (late()) return;
      const error = e as ApiError; shown.current = n;
      setSt((p) => ({ url, data: p.url === url ? p.data : null, error }));
      // 404 = the thing is gone, which the page itself says; that is an answer, not a failed read. So is a Compose plan that cannot be made.
      report(id, error.status === 404 || (error.status === 400 && url.startsWith('/compose/plan')) ? null : { what: `GET ${url.replace(/\?.*/, '')}`, message: error.message, code: error.code, at: at.current, retry: load });
    } finally { if (!late() && n === sent.current) setLoading(false); }
  }, [url, id]);
  useEffect(() => {
    want.current = url; at.current = 0; setLoading(!!url);
    let busy = false, queued = false, done = false;
    const tick = async () => {
      if (done || (poll && document.hidden) || busy) return;
      busy = true;
      await load();
      busy = false;
      if (queued) { queued = false; tick(); }
    };
    const resume = () => { if (!document.hidden) { if (busy) queued = true; else tick(); } };
    if (poll) document.addEventListener('visibilitychange', resume);
    tick();
    const t = poll ? setInterval(tick, poll) : null;
    return () => { done = true; epoch.current++; document.removeEventListener('visibilitychange', resume); want.current = null; report(id, null); if (t) clearInterval(t); };
  }, [load, poll, url, id]);
  const cur = st.url === url;
  return { data: cur ? st.data : null, error: cur ? st.error : null, loading, reload: load };
}

export const openWs = (path: string) => new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws${path}`, wsProtocols());

/**
 * Subscribe to a JSON websocket stream. `{ closed: true }` is delivered when the stream ends without us ending it.
 * With `resume`, a stream the server closed (daemon restart) is reopened at resume(last message) after 3 s (null = finished); while it is broken it is listed in readFailures.
 */
export function useWs(path: string | null, onMsg: (m: any) => void, resume?: (last: any) => string | null) {
  const cb = useRef(onMsg); cb.current = onMsg;
  const id = useId();
  useEffect(() => {
    if (!path) return;
    let ws: WebSocket, timer = 0, stop = false, last: any = null, at = 0, edge = new Set<string>();
    const broken = (message: string) => { if (resume) report(id, { what: path.replace(/\?.*/, ''), message, at }); };
    const open = (p: string) => {
      ws = openWs(p);
      ws.onmessage = (e) => {
        if (stop) return;
        let m: any; try { m = JSON.parse(e.data); } catch { m = e.data; }
        if (isStreamError(m)) broken(m.error); else { at = Date.now(); report(id, null); }
        // resumed streams restart at the last message's second: drop what was already delivered in that second
        if (resume && m?.time !== undefined) { if (m.time !== last?.time) edge = new Set(); if (edge.has(e.data)) return; edge.add(e.data); }
        if (!isStreamError(m) && !m?.open) last = m;
        cb.current(m);
      };
      ws.onclose = (e) => {
        if (stop) return;
        if (e.code === 1006) broken(getLang() === 'en' ? 'no connection to the DAC server' : 'DAC 서버와 연결되지 않습니다');
        const next = resume?.(last);
        if (next) timer = window.setTimeout(() => open(next), 3000);
        cb.current({ closed: true });
      };
    };
    open(path);
    return () => { stop = true; clearTimeout(timer); report(id, null); ws.close(); };
  }, [path, id]);
}
/** Engine events from where a dropped stream stopped (its last second again; useWs drops the repeats). */
export const resumeEvents = (last: any) => (last?.time ? `/events?since=${last.time}` : '/events');

export const fmtBytes = (b?: number | null) => {
  if (b === undefined || b === null || isNaN(b)) return '—';
  const u = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0; let v = b;
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
  return `${v >= 100 || i === 0 ? Math.round(v) : v.toFixed(1)} ${u[i]}`;
};
export const fmtAgo = (t: number) => {
  const s = Math.round((Date.now() - t) / 1000);
  if (getLang() === 'en') { if (s < 60) return `${s}s ago`; if (s < 3600) return `${Math.round(s / 60)}m ago`; if (s < 86400) return `${Math.round(s / 3600)}h ago`; return `${Math.round(s / 86400)}d ago`; }
  if (s < 60) return `${s}초 전`; if (s < 3600) return `${Math.round(s / 60)}분 전`; if (s < 86400) return `${Math.round(s / 3600)}시간 전`; return `${Math.round(s / 86400)}일 전`;
};
/** A container's name; one that is being removed has none any more. */
export const cname = (c: any): string => c.Names?.[0]?.slice(1) || String(c.Id ?? '').slice(0, 12);
export const shortId = (id = '') => id.replace(/^sha256:/, '').slice(0, 12);
export const fmtDur = (s: number) => { const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60); return getLang() === 'en' ? (d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`) : d ? `${d}일 ${h}시간` : h ? `${h}시간 ${m}분` : `${m}분`; };

/** Text of a GET /cli/:name result (stdout lines, or stderr on failure). */
export const cliText = (r: any): string => !r ? '' : r.code !== 0 ? (r.stderr || `exit ${r.code}`) : typeof r.data === 'string' ? r.data : (r.data ?? []).map((x: unknown) => (typeof x === 'string' ? x : JSON.stringify(x))).join('\n');

/** Events invalidate a read, never patch a list. Polling still closes gaps. Coalesce
 * bursts without perpetually postponing refresh on a busy daemon. */
export function useEngineEvents(reload: () => Promise<void>) {
  const refresh = useRef(reload); refresh.current = reload;
  const since = useRef(Math.floor(Date.now() / 1000));
  const timer = useRef(0), busy = useRef(false), pending = useRef(false);
  const schedule = () => {
    if (document.hidden || timer.current) return;
    if (busy.current) { pending.current = true; return; }
    timer.current = window.setTimeout(async () => {
      timer.current = 0;
      if (document.hidden) return;
      busy.current = true;
      try { await refresh.current(); } finally {
        busy.current = false;
        if (pending.current) { pending.current = false; schedule(); }
      }
    }, 250);
  };
  const connected = useRef(false);
  useWs('/events?since=' + since.current, e => {
    if (e?.open) { if (connected.current) schedule(); connected.current = true; }
    if (e?.closed || (['container','image','network','volume'].includes(e?.Type) && !String(e.Action).startsWith('exec_'))) schedule();
  }, () => '/events?since=' + Math.floor(Date.now() / 1000));
  useEffect(() => () => { clearTimeout(timer.current); pending.current = false; }, []);
}
