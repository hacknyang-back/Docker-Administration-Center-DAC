// DAC server entry. Runs as the normal user, binds 127.0.0.1, guards Host/Origin + session token.
import Fastify from 'fastify';
import fastifyStatic from '@fastify/static';
import fastifyWs from '@fastify/websocket';
import { existsSync, rmSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { ROOT, TOKEN, WORKSPACE, getSetting } from './lib/store.ts';
import { credential, endSession, isToken, loginCode, redeem, sessionOf } from './lib/session.ts';
import { apiRoutes } from './routes/api.ts';
import { loggedOut, wsRoutes } from './routes/ws.ts';
import { refreshContext } from './adapters/docker.ts';
import { abortAll } from './lib/jobs.ts';

const PORT = +(process.env.DAC_PORT || getSetting('port', 8002));
// bind address comes only from the operator's environment: a stored setting could be flipped to 0.0.0.0 through the API
const HOST = process.env.DAC_HOST || '127.0.0.1';
const DEV = !!process.env.DAC_DEV;
const allowedHosts = new Set([`127.0.0.1:${PORT}`, `localhost:${PORT}`, ...(DEV ? ['127.0.0.1:5173', 'localhost:5173'] : []), ...(HOST !== '127.0.0.1' ? [`${HOST}:${PORT}`] : [])]);

// script-src 'self': no inline/eval script, so injected markup cannot run code with the session's Docker (= root) access.
// style-src needs 'unsafe-inline': CodeMirror and xterm.js insert <style> elements at runtime.
const CSP = ["default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data:", "font-src 'self' data:",
  `connect-src 'self' ${[...allowedHosts].map((h) => `ws://${h}`).join(' ')}`, "object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'"].join('; ');

export async function build() {
  const app = Fastify({ logger: { level: process.env.DAC_LOG || 'warn' }, bodyLimit: 5 * 1024 * 1024 });
  await app.register(fastifyWs);

  // DNS-rebinding + CSRF guard: Host must be ours; cross-origin requests are rejected; /api and /ws need the token or a session key. No cookies: see lib/session.ts.
  app.addHook('onRequest', async (req, reply) => {
    const host = req.headers.host ?? '';
    if (!allowedHosts.has(host)) return reply.code(421).send({ error: 'invalid_host', message: `Host '${host}' not allowed` });
    const origin = req.headers.origin;
    if (origin && !allowedHosts.has(origin.replace(/^https?:\/\//, ''))) return reply.code(403).send({ error: 'invalid_origin' });
    const url = req.url;
    if (url.startsWith('/?token=') || url.startsWith('/auth')) {
      const t = new URL(url, 'http://x').searchParams.get('token');
      if (isToken(t)) {
        if (/(?:^|;\s*)dac_token=/.test(req.headers.cookie ?? '')) reply.header('Set-Cookie', 'dac_token=; Path=/; Max-Age=0'); // left by v0.3.0 and earlier
        return reply.redirect(`/#login=${loginCode()}`);
      }
    }
    // the matched route decides, not only the text of the address: `/%61pi/…` and `http://host/api/…` reach the same handlers
    const route = req.routeOptions.url ?? '';
    if (route !== '/api/login' && (req.ws || [route, url].some((p) => /^\/(api|ws)\//.test(p)))) {
      const c = credential(req.headers);
      if (!isToken(c) && !sessionOf(c)) return reply.code(401).send({ error: 'login_required', message: 'run.sh가 출력한 접속 주소(토큰 포함)로 여세요.' });
    }
  });

  app.addHook('onSend', async (req, reply, payload) => {
    reply.headers({ 'Content-Security-Policy': CSP, 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY', 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Resource-Policy': 'same-origin' });
    if (req.url.startsWith('/api/')) reply.header('Cache-Control', 'no-store'); // container env, logs, job history
    return payload;
  });

  app.setErrorHandler((err: any, _req, reply) => {
    // a file-system error (not a failed spawn) is the request's fault: missing → 404, not allowed → 403 (ZAP: a missing folder was a 500)
    const fs = typeof err.syscall === 'string' && !err.syscall.startsWith('spawn') ? ({ ENOENT: 404, ENOTDIR: 404, EACCES: 403, EPERM: 403 } as Record<string, number>)[err.code] : undefined;
    const status = err.statusCode ?? err.status ?? fs ?? 500;
    reply.code(status >= 400 && status < 600 ? status : 500).send({ error: err.code ?? 'error', message: err.message, jobId: err.jobId });
  });

  const open = new WeakMap<object, string | null>();
  app.websocketServer.on('connection', (ws, req) => open.set(ws, sessionOf(credential(req.headers))));
  const end = (id: string | null) => { endSession(id); for (const ws of app.websocketServer.clients) if (open.get(ws) && (!id || open.get(ws) === id)) { loggedOut.add(ws); ws.close(1008, 'logged out'); setTimeout(() => ws.terminate(), 1000).unref(); } }; // a terminal must not outlive its session, also when the page does not answer the close
  app.post('/api/login', async (req, reply) => {
    const key = redeem((req.body as any)?.code);
    if (!key) return reply.code(401).send({ error: 'login_required', message: '이미 쓴 접속 주소입니다. run.sh가 출력한 주소로 다시 여세요.' });
    const old = sessionOf(credential(req.headers)); // same browser signing in again: its open streams go on, as part of the new session
    if (old) { endSession(old); for (const ws of app.websocketServer.clients) if (open.get(ws) === old) open.set(ws, sessionOf(key)); }
    return { key };
  });
  app.post('/api/logout', async (req) => {
    const id = sessionOf(credential(req.headers)), all = (req.body as any)?.all === true;
    if (all || id) end(all ? null : id);
    return { ok: true };
  });

  await app.register(apiRoutes, { prefix: '/api' });
  await app.register(wsRoutes, { prefix: '/ws' });

  const dist = join(ROOT, 'dist/web');
  if (existsSync(dist)) {
    await app.register(fastifyStatic, { root: dist, setHeaders: (reply, path) => { if (/\/hn\/(LICENSE|NOTICE)$/.test(path)) reply.header('Content-Type', 'text/plain; charset=utf-8'); } }); // shown, not downloaded
    app.setNotFoundHandler((req, reply) => (req.url.startsWith('/api') ? reply.code(404).send({ error: 'not_found' }) : reply.sendFile('index.html')));
  }
  return app;
}

/** Opens the browser signed in. Arguments of a process are readable by every local user (ps), so the address never goes there: the browser
 *  gets a page only this user can read, which leads to a one-time code. In the workspace, not in /tmp or a hidden folder: a snap browser cannot read those. */
export function openBrowser(port: number) {
  const page = join(WORKSPACE, `dac-login-${randomBytes(8).toString('hex')}.html`), gone = () => rmSync(page, { force: true });
  try { writeFileSync(page, `<!doctype html><meta charset="utf-8"><title>DAC</title><meta http-equiv="refresh" content="0;url=http://127.0.0.1:${port}/#login=${loginCode()}">\n`, { flag: 'wx', mode: 0o600 }); }
  catch { return; } // the printed address still works
  setTimeout(gone, 60_000).unref(); process.on('exit', gone); // the code is worthless by then
  const browser = spawn('xdg-open', [page], { detached: true, stdio: 'ignore' });
  browser.on('error', gone);
  browser.unref();
}

if (import.meta.main) {
  if (!Number.isInteger(PORT) || PORT < 1024 || PORT > 65535) throw new Error("DAC 포트는 1024~65535 사이의 정수여야 합니다.");
  await refreshContext().catch(() => {});
  process.on('exit', abortAll); // kills running jobs' children; restarted jobs are marked 'interrupted' on the next start
  for (const s of ['SIGTERM', 'SIGINT'] as const) process.on(s, () => process.exit(0)); // not SIGHUP: `nohup` must keep working
  const app = await build();
  await app.listen({ port: PORT, host: HOST });
  if (HOST !== '127.0.0.1') console.warn(`⚠ DAC is bound to ${HOST}. Anyone who can reach it controls Docker (= root).`);
  const url = `http://127.0.0.1:${PORT}/?token=${TOKEN}`;
  console.log(`\n  Docker Administration Center\n  관리자 접속 주소 (토큰 포함): ${url}\n`);
  if (process.env.DAC_OPEN_BROWSER === '1' && (process.env.DISPLAY || process.env.WAYLAND_DISPLAY)) openBrowser(PORT);
}
