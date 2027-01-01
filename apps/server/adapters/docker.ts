// Docker Engine API client over the Unix socket (no SDK, so calls can be shown to learners as-is).
import http from 'node:http';
import { existsSync } from 'node:fs';
import { run, sh, jobSignal, READ_MAX } from '../lib/exec.ts';
import { clipRaw, growRaw } from '../lib/mask.ts';

/** 'unresponsive' = it accepted the connection but gave no usable answer: slow or hung, not known to be stopped. */
export type EngineState = 'not-installed' | 'stopped' | 'no-permission' | 'unresponsive' | 'ok';
export class DockerError extends Error {
  status: number; code: string;
  constructor(message: string, status = 500, code = 'docker_error') { super(message); this.status = status; this.code = code; }
}
/** For a read that races a removal: 404 = gone (null); any other error (daemon down, permission) is real and propagates. */
export const gone = (e: unknown) => { if ((e as DockerError).status === 404) return null; throw e; };

let socketPath = process.env.DAC_DOCKER_SOCK || '/var/run/docker.sock';
let contextName = process.env.DAC_DOCKER_SOCK ? 'DAC_DOCKER_SOCK' : 'default';
let apiVersion: string | null = null;
export const conn = () => ({ socketPath, contextName, apiVersion });

/** Follow the current Docker Context (e.g. rootless) when the CLI is available. */
export async function refreshContext() {
  if (process.env.DAC_DOCKER_SOCK) return;
  // The CLI gives an explicit context precedence over DOCKER_HOST. Keep the
  // socket and its displayed name together, even on a switch to an unsupported context.
  const name = process.env.DOCKER_CONTEXT || (await sh('docker', ['context', 'show']));
  const host = (!process.env.DOCKER_CONTEXT && process.env.DOCKER_HOST) ||
    (name && await sh('docker', ['context', 'inspect', name, '--format', '{{.Endpoints.docker.Host}}']));
  if (!host && !name && !process.env.DOCKER_CONTEXT) return; // socket-only installation
  if (!host?.startsWith('unix:///')) {
    // A remote or unresolved selection must never operate on the previous local daemon.
    contextName = (name || 'DOCKER_HOST') + ' (local Unix socket required)';
    socketPath = '';
    apiVersion = null;
    return;
  }
  if (socketPath !== host.slice(7)) apiVersion = null;
  socketPath = host.slice(7);
  contextName = name || 'DOCKER_HOST';
}

/** `timeoutMs` = longest silence accepted (0 = none). `signal` defaults to the running job's; null = keep going after a cancel (cleanup). */
interface ReqOpts { query?: Record<string, unknown>; body?: unknown; raw?: boolean; headers?: Record<string, string>; versioned?: boolean; timeoutMs?: number; signal?: AbortSignal | null; onOpen?: () => void }

/**
 * How long the Engine may stay silent, by kind of request.
 * - Reads answer quickly: a limit turns a hung Engine into an error instead of an endless "loading".
 *   A disk-usage scan, a container diff and a registry lookup are reads that are legitimately slow.
 * - Changes (stop waits for the grace period, exec/wait for the program, prune for the disk) have no limit, as in the docker CLI:
 *   giving up would report a failure for something the Engine goes on to finish. They end through the job's cancel button.
 */
export const idleLimit = (method: string, path: string) =>
  method !== 'GET' ? 0 : path === '/system/df' ? 120_000 : /^\/distribution\/|\/changes$/.test(path) ? 60_000 : 15_000;

function qs(q?: Record<string, unknown>) {
  if (!q) return '';
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(q)) if (v !== undefined && v !== null && v !== '') p.set(k, typeof v === 'object' ? JSON.stringify(v) : String(v));
  const s = p.toString();
  return s ? '?' + s : '';
}

export function apiPath(path: string, q?: Record<string, unknown>, versioned = true) {
  return (versioned && apiVersion ? `/v${apiVersion}` : '') + path + qs(q);
}

/** Low-level request returning the response stream. */
export function request(method: string, path: string, o: ReqOpts = {}): Promise<http.IncomingMessage> {
  if (!socketPath) return Promise.reject(new DockerError(contextName, 503, 'unsupported_context'));
  return new Promise((resolveP, reject) => {
    const body = o.body === undefined ? undefined : typeof o.body === 'string' || Buffer.isBuffer(o.body) ? o.body : JSON.stringify(o.body);
    const signal = (o.signal === undefined ? jobSignal.getStore() : o.signal) ?? undefined;
    let res: http.IncomingMessage | undefined;
    const req = http.request({
      socketPath, method, path: apiPath(path, o.query, o.versioned !== false),
      headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...o.headers },
      timeout: o.timeoutMs ?? 0, // explicit: without it Node's global agent applies its own 5 s idle timeout
      signal,
    }, (r) => {
      res = r;
      signal?.addEventListener('abort', () => r.destroy(CANCELLED()), { once: true }); // Node itself would report a bare 'aborted'
      resolveP(r);
    });
    req.on('error', (e: NodeJS.ErrnoException) => {
      if (e.code === 'EACCES') reject(new DockerError('Permission denied on ' + socketPath, 403, 'no_permission'));
      else if (e.code === 'ENOENT' || e.code === 'ECONNREFUSED') reject(new DockerError('Cannot connect to the Docker daemon at unix://' + socketPath, 503, 'daemon_down'));
      else reject(lost(e));
    });
    req.on('timeout', () => (res ?? req).destroy(new DockerError(`Docker Engine did not respond within ${o.timeoutMs! / 1000} s`, 504, 'engine_timeout')));
    if (body !== undefined) req.write(body);
    req.end();
  });
}

const CANCELLED = () => new DockerError('Cancelled: DAC stopped waiting', 499, 'cancelled');
/** Why a connection ended early. Our own limit and a cancel keep their reason; anything else is the Engine going away. */
const lost = (e?: Error) => e instanceof DockerError ? e
  : e?.name === 'AbortError' ? CANCELLED()
    : new DockerError(`Docker daemon connection lost${e ? `: ${e.message}` : ''}`, 503, 'connection_lost');

/** Feed a response to `onData` until it is complete. A reply that stops half-way rejects: a partial answer must not pass for a whole one. */
export const drain = (res: http.IncomingMessage, onData: (d: any) => void) => new Promise<void>((r, j) => {
  res.on('data', onData);
  res.on('end', r);
  res.on('error', (e) => j(lost(e)));
  res.on('close', () => j(lost())); // no-op after 'end'
});
const readAll = async (res: http.IncomingMessage) => {
  let s = ''; res.setEncoding('utf8');
  await drain(res, (d) => { if (s.length + d.length > READ_MAX) res.destroy(new DockerError(`The answer of the Docker Engine is larger than ${READ_MAX / 1e6} MB`, 502, 'too_large')); else s += d; });
  return s;
};

/** Request whose body is streamed; an error reply throws the Engine's message. */
export async function open(method: string, path: string, o: ReqOpts = {}) {
  if (!apiVersion && o.versioned !== false) await negotiate();
  const res = await request(method, path, o);
  if ((res.statusCode ?? 500) < 400) return res;
  const text = await readAll(res);
  let msg = text;
  try { msg = JSON.parse(text).message ?? text; } catch { /* plain text */ }
  throw new DockerError(msg.trim(), res.statusCode ?? 500, 'api_' + res.statusCode);
}

export async function api<T = any>(method: string, path: string, o: ReqOpts = {}): Promise<T> {
  const text = await readAll(await open(method, path, { timeoutMs: idleLimit(method, path), ...o }));
  if (!text) return undefined as T;
  try { return JSON.parse(text); } catch { return text as T; }
}

/** Unversioned GET /version, then use the daemon's ApiVersion for /v{x}/ paths (no hardcoded latest). */
export async function negotiate() {
  const v = await api('GET', '/version', { versioned: false, timeoutMs: 4000 });
  apiVersion = v.ApiVersion;
  return v;
}

export async function engineState(): Promise<{ state: EngineState; detail?: string; version?: any }> {
  const cli = await run('which', ['docker']);
  const hasCli = cli.code === 0;
  try {
    const v = await negotiate();
    return { state: 'ok', version: v };
  } catch (e) {
    const err = e as DockerError;
    if (err.code === 'no_permission') return { state: 'no-permission', detail: err.message };
    // only a refused connection or a missing socket shows that nothing is listening; a timeout or a broken reply does not
    if (err.code !== 'daemon_down') return { state: 'unresponsive', detail: err.message };
    if (!hasCli && !existsSync('/usr/bin/dockerd')) return { state: 'not-installed' };
    return { state: 'stopped', detail: err.message };
  }
}

/** JSON-lines stream (pull/push/events/stats) → callback per object. */
export async function streamJson(method: string, path: string, o: ReqOpts, onObj: (o: any) => void, signal?: AbortSignal) {
  const res = await open(method, path, { signal, ...o });
  o.onOpen?.();
  let buf = '';
  let failure: unknown = null;
  res.setEncoding('utf8');
  try {
    await drain(res, (d: string) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        let obj; try { obj = JSON.parse(line); } catch { continue; } // blank or non-JSON line
        // an {"error":...} event (push denied, pull failed mid-way) must fail the call, not be swallowed
        try { onObj(obj); } catch (e) { failure = e; res.destroy(); return; }
      }
    });
  } catch (e) { if (!failure && !signal?.aborted) throw e; } // the caller ended it, or onObj's own error below
  if (failure) throw failure;
}

/** Demultiplex Docker's 8-byte-header stdout/stderr stream (non-TTY containers). */
export function demux(onChunk: (s: string, stream: 'out' | 'err') => void) {
  let buf = Buffer.alloc(0);
  return (d: Buffer) => {
    buf = Buffer.concat([buf, d]);
    while (buf.length >= 8) {
      const t = buf[0];
      if (t !== 1 && t !== 2 && t !== 0) { onChunk(buf.toString(), 'out'); buf = Buffer.alloc(0); return; }
      const len = buf.readUInt32BE(4);
      if (buf.length < 8 + len) return;
      onChunk(buf.subarray(8, 8 + len).toString(), t === 2 ? 'err' : 'out');
      buf = buf.subarray(8 + len);
    }
  };
}

/** Run a command in a container and collect output (docker exec equivalent); a long one is shortened (clip), `onText` gets all of it. */
export async function execCollect(id: string, cmd: string[], timeoutMs = 0, onText?: (s: string) => void): Promise<{ code: number; out: string }> {
  const ex = await api('POST', `/containers/${encodeURIComponent(id)}/exec`, { body: { Cmd: cmd, AttachStdout: true, AttachStderr: true } });
  const res = await open('POST', `/exec/${ex.Id}/start`, { body: { Detach: false, Tty: false }, timeoutMs });
  let out = '';
  await drain(res, demux((s) => { out = growRaw(out, s); onText?.(s); }));
  // the output can end a moment before the Engine records the exit code
  for (let i = 0; i < 10; i++) {
    const info = await api('GET', `/exec/${ex.Id}/json`);
    if (!info.Running && info.ExitCode != null) return { code: info.ExitCode, out: clipRaw(out) };
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new DockerError('The command\'s output ended but the Engine reports no exit code: result unknown', 500, 'exit_unknown');
}

/** Hijacked exec session for the xterm terminal. */
export async function execHijack(id: string, cmd: string[], cols: number, rows: number) {
  if (!apiVersion) await negotiate();
  const ex = await api('POST', `/containers/${encodeURIComponent(id)}/exec`, {
    // TERM: exec does not inherit one, and full-screen programs (vi/vim/top/less) need it
    body: { Cmd: cmd, AttachStdin: true, AttachStdout: true, AttachStderr: true, Tty: true, ConsoleSize: [rows, cols], Env: ['TERM=xterm-256color'] },
  });
  return new Promise<{ socket: import('node:net').Socket; execId: string }>((resolveP, reject) => {
    const body = JSON.stringify({ Detach: false, Tty: true, ConsoleSize: [rows, cols] });
    const req = http.request({ socketPath, method: 'POST', path: apiPath(`/exec/${ex.Id}/start`), headers: { 'Content-Type': 'application/json', Connection: 'Upgrade', Upgrade: 'tcp', 'Content-Length': Buffer.byteLength(body) } });
    req.on('upgrade', (_res, socket, head) => { if (head?.length) socket.unshift(head); resolveP({ socket, execId: ex.Id }); });
    req.on('response', (res) => { readAll(res).then((t) => reject(new DockerError(t, res.statusCode ?? 500)), reject); }); // also when the error reply itself breaks off: unhandled, that ended DAC
    req.on('error', reject);
    req.end(body);
  });
}
