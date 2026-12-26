// WebSocket relays: job progress, container logs/stats, Docker events, interactive exec.
import type { FastifyInstance } from 'fastify';
import type { WebSocket } from 'ws';
import type { Readable } from 'node:stream';
import { open, demux, execHijack, api, streamJson, type DockerError } from '../adapters/docker.ts';
import { subscribe, getJob } from '../lib/jobs.ts';

// A browser may stop reading (sleeping laptop, frozen tab): what it has not taken yet waits in DAC's memory, so there is a limit (bytes).
const FULL = 1_000_000, GIVE_UP = 8_000_000;
/** Give up on a browser that far behind: the page connects again by itself and starts from the current state. */
const send = (ws: WebSocket, o: unknown) => { if (ws.readyState !== 1) return; if (ws.bufferedAmount > GIVE_UP) return ws.terminate(); ws.send(JSON.stringify(o)); };
/** For a stream that must have no gap: read `src` only as fast as the browser takes it, like a pipe in a terminal. */
const relay = (ws: WebSocket, src: Readable, data: string | Buffer) => {
  if (ws.readyState !== 1) return;
  ws.send(data, () => { if (src.isPaused() && ws.bufferedAmount < FULL / 2) src.resume(); });
  if (ws.bufferedAmount > FULL) src.pause();
};

const BYE_EVERY = 3000, BYE_FOR = 600_000;
/** Connections that ended by a log-out. Not the close code: a page that does not answer the close ends with another one. */
export const loggedOut = new WeakSet<object>();

export async function wsRoutes(app: FastifyInstance) {
  app.get('/jobs/:id', { websocket: true }, (ws, req) => {
    const id = (req.params as any).id;
    const unsub = subscribe(id, (ev) => send(ws, ev));
    if (!unsub) { const j: any = getJob(id); send(ws, { type: 'snapshot', log: j?.log ?? '', steps: [] }); send(ws, { type: 'end', status: j?.status, exitCode: j?.exit_code, error: j?.error }); return; }
    ws.on('close', unsub);
  });

  app.get('/logs/:id', { websocket: true }, async (ws, req) => {
    const id = (req.params as any).id; const q = req.query as any;
    try {
      const info = await api('GET', `/containers/${encodeURIComponent(id)}/json`);
      // no idle limit: a container may log nothing for hours
      const res = await open('GET', `/containers/${encodeURIComponent(id)}/logs`, { query: { stdout: 1, stderr: 1, follow: 1, tail: q.tail ?? 200, timestamps: q.timestamps ? 1 : 0, since: q.since } });
      if (ws.readyState !== 1) return res.destroy(); // the page left while the Engine was answering
      send(ws, { open: true, now: Date.now() });
      const line = (d: string, s: string) => relay(ws, res, JSON.stringify({ s, d }));
      const feed = info.Config.Tty ? (d: Buffer) => line(d.toString(), 'out') : demux(line);
      res.on('data', feed);
      ws.on('close', () => res.destroy());
      // a stream that stops must say so: the page cannot tell it from a quiet container
      res.on('end', async () => {
        const st = (await api('GET', `/containers/${encodeURIComponent(id)}/json`).catch(() => null))?.State;
        send(ws, { end: true, running: st?.Running ?? null, state: st?.Status ?? null }); ws.close();
      });
      res.on('error', (e) => { send(ws, { error: `Docker daemon connection lost: ${e.message}`, lost: true }); ws.close(); });
    } catch (e) { const { message, status } = e as DockerError; send(ws, { error: message, lost: status >= 503 }); ws.close(); }
  });

  app.get('/stats/:id', { websocket: true }, (ws, req) => {
    const id = (req.params as any).id;
    const ac = new AbortController();
    ws.on('close', () => ac.abort());
    streamJson('GET', `/containers/${encodeURIComponent(id)}/stats`, { query: { stream: 1 }, timeoutMs: 20_000 }, (s) => { // one sample per second: 20 s of silence = a hung Engine, not a quiet container
      const cpuDelta = s.cpu_stats.cpu_usage.total_usage - (s.precpu_stats.cpu_usage?.total_usage ?? 0);
      const sysDelta = s.cpu_stats.system_cpu_usage - (s.precpu_stats.system_cpu_usage ?? 0);
      const cpus = s.cpu_stats.online_cpus || 1;
      const cache = s.memory_stats.stats?.inactive_file ?? 0;
      const net = Object.values(s.networks ?? {}).reduce((a: any, n: any) => ({ rx: a.rx + n.rx_bytes, tx: a.tx + n.tx_bytes }), { rx: 0, tx: 0 });
      const blk = (s.blkio_stats?.io_service_bytes_recursive ?? []).reduce((a: any, b: any) => ({ r: a.r + (b.op?.toLowerCase() === 'read' ? b.value : 0), w: a.w + (b.op?.toLowerCase() === 'write' ? b.value : 0) }), { r: 0, w: 0 });
      send(ws, { t: Date.now(), cpu: sysDelta > 0 ? (cpuDelta / sysDelta) * cpus * 100 : 0, mem: (s.memory_stats.usage ?? 0) - cache, limit: s.memory_stats.limit, pids: s.pids_stats?.current, net, blk });
    }, ac.signal).catch((e) => send(ws, { error: e.message })).finally(() => ws.close());
  });

  app.get('/events', { websocket: true }, (ws, req) => {
    const ac = new AbortController();
    ws.on('close', () => ac.abort());
    const q = req.query as { since?: string };
    // the Engine ended the stream (daemon restart) → close, so the page reconnects instead of silently showing a frozen feed
    streamJson('GET', '/events', { query: { since: /^\d+$/.test(q.since ?? '') ? q.since : Math.floor(Date.now() / 1000) - 600 }, onOpen: () => send(ws, { open: true }) }, (e) => send(ws, e), ac.signal)
      .catch((e) => send(ws, { error: e.message })).finally(() => ws.close());
  });

  app.get('/exec/:id', { websocket: true }, async (ws, req) => {
    const id = (req.params as any).id; const q = req.query as any;
    const shell = q.shell === 'bash' ? ['bash'] : q.shell === 'sh' ? ['sh'] : ['sh', '-c', 'command -v bash >/dev/null && exec bash || exec sh'];
    try {
      let gone = false; ws.on('close', () => { gone = true; });
      const { socket, execId } = await execHijack(id, shell, +q.cols || 80, +q.rows || 24);
      // The Engine does not end the shell when the connection goes: it would stay in the container for good. Empty its line and send end-of-input. A shell
      // that waits for a command ends at once. One that does not (a program runs in front of it, a quote is open) is asked again for ten minutes. After a
      // log-out the program is interrupted first, and separately: bash forgets what arrives together with an interrupt.
      const leave = () => {
        if (socket.destroyed) return;
        socket.removeAllListeners('data'); socket.resume(); // nobody reads any more, and a full pipe would hold the program
        const type = (t: string) => { if (!socket.destroyed) socket.write(t); };
        const bye = () => { if (loggedOut.has(ws)) { type('\x03'); setTimeout(type, 100, '\x15\x04').unref(); } else type('\x15\x04'); };
        bye(); const again = setInterval(bye, BYE_EVERY).unref(), over = setTimeout(() => socket.destroy(), BYE_FOR).unref();
        socket.on('close', () => { clearInterval(again); clearTimeout(over); });
      };
      // binary frames: a UTF-8 character split across two reads must not be decoded per chunk
      socket.on('data', (d: Buffer) => relay(ws, socket, d));
      socket.on('close', () => { send(ws, { exit: true }); ws.close(); });
      socket.on('error', (e) => send(ws, { error: e.message })); // EPIPE/ECONNRESET on the hijacked socket must not crash DAC ('close' follows)
      ws.on('message', (m: Buffer) => {
        if (ws.readyState !== 1) return; // being closed: what still arrives from a page that is logged out is not typed any more
        const s = m.toString();
        if (s.startsWith('\x00resize:')) { const [c, r] = s.slice(8).split('x'); api('POST', `/exec/${execId}/resize`, { query: { h: r, w: c } }).catch(() => {}); return; }
        socket.write(s);
      });
      ws.on('close', leave);
      if (gone) leave(); // the page left while the Engine was starting the shell
    } catch (e) { ws.send(`\r\n[DAC] ${(e as Error).message}\r\n`); ws.close(); }
  });
}
