// The terminal of a container (WebSocket ↔ Engine exec): what happens to the shell when the page leaves, is logged out or never sees it start.
// Real server from main.ts, fake Engine that keeps what is typed; that a real shell ends by it is checked in tests/e2e/review-check.ts.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import http from 'node:http';
import { createServer, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import WebSocket from 'ws';

const tmp = mkdtempSync(join(tmpdir(), 'dac-term-')), sock = join(tmp, 'engine.sock');
let engine: http.Server, app: any, base = '', token = '', typed = '', pieces: string[] = [], ended = 0, mode: 'ok' | 'slow' | 'cut' = 'ok', left: () => void = () => {};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const until = async (f: () => unknown, ms = 4000) => { for (const t = Date.now(); !f(); await sleep(10)) if (Date.now() - t > ms) throw new Error(`timed out: ${f}`); };
const shell = (key = token) => new Promise<WebSocket>((r, no) => { const w = new WebSocket(`${base.replace('http', 'ws')}/ws/exec/c1?shell=sh`, ['dac', key]); w.on('open', () => mode !== 'ok' && r(w)); w.on('message', () => r(w)); /* the prompt */ w.on('error', no); });
const signIn = async () => { const c = /#login=(\w+)$/.exec((await fetch(`${base}/?token=${token}`, { redirect: 'manual' })).headers.get('location')!)![1]; return (await (await fetch(`${base}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: c }) })).json()).key as string; };

beforeAll(async () => {
  const port = await new Promise<number>((r) => { const s = createServer().listen(0, '127.0.0.1', () => { const { port: p } = s.address() as any; s.close(() => r(p)); }); });
  Object.assign(process.env, { DAC_PORT: String(port), DAC_DB: ':memory:', DAC_DATA_DIR: join(tmp, 'data'), DAC_WORKSPACE: join(tmp, 'ws'), DAC_DOCKER_SOCK: sock });
  engine = http.createServer((req, res) => {
    const url = req.url!.replace(/^\/v[\d.]+/, ''); req.resume();
    if (url === '/version') return res.end(JSON.stringify({ ApiVersion: '1.47', MinAPIVersion: '1.24' }));
    if (url === '/exec/x1/start') { res.writeHead(500, { 'Content-Length': '500' }); res.write('{"mess'); setTimeout(() => res.destroy(), 20); return; } // an error reply that breaks off
    res.setHeader('Content-Type', 'application/json'); res.statusCode = url.endsWith('/exec') ? 201 : 200; res.end('{"Id":"x1"}');
  });
  engine.on('upgrade', (_q, s: Socket) => {
    if (mode === 'cut') { s.end('HTTP/1.1 500 Internal Server Error\r\nContent-Length: 500\r\n\r\n{"mess'); setTimeout(() => s.destroy(), 20); return; }
    const go = () => { s.write('HTTP/1.1 101 UPGRADED\r\nConnection: Upgrade\r\nUpgrade: tcp\r\n\r\n$ '); s.on('data', (d) => { typed += d; pieces.push(String(d)); if (typed.endsWith('\x04')) { ended++; s.end(); } }); s.on('error', () => {}); };
    if (mode === 'slow') { left(); setTimeout(go, 200); } else go();
  });
  await new Promise<void>((r) => engine.listen(sock, r));
  const { build } = await import('../../apps/server/main.ts');
  app = await build(); await app.listen({ port, host: '127.0.0.1' }); base = `http://127.0.0.1:${port}`; token = readFileSync(join(tmp, 'data/token'), 'utf8').trim();
});
beforeEach(() => { typed = ''; pieces = []; ended = 0; mode = 'ok'; });
afterAll(async () => { engine.closeAllConnections(); engine.close(); await app.close(); rmSync(tmp, { recursive: true, force: true }); });

describe('terminal', () => {
  it('leaving the page ends the shell: its line is emptied first, so nothing half typed runs', async () => {
    const w = await shell(); w.send('rm -rf /data/'); await until(() => typed.endsWith('data/')); w.close(); await until(() => ended);
    expect(typed).toBe('rm -rf /data/\x15\x04');
  });
  it('a page that left while the Engine was still starting the shell leaves none behind', async () => {
    mode = 'slow'; const w = await shell(); left = () => w.terminate(); await until(() => ended); expect(typed).toBe('\x15\x04'); left = () => {};
  });
  it('logging out ends it too, stops the program in the foreground, and takes no more input', async () => {
    const key = await signIn(), w = await shell(key); w.send('sleep 1000\n'); await until(() => typed.endsWith('1000\n'));
    (w as any)._socket.pause(); // a page that does not answer the close
    await fetch(`${base}/api/logout`, { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: '{}' });
    w.send('echo late\n'); await until(() => ended); expect(typed).toBe('sleep 1000\n\x03\x15\x04'); expect(pieces.at(-1)).toBe('\x15\x04'); // apart from the interrupt, or bash would lose it
  });
  it('an error of the Engine that breaks off does not end DAC', async () => {
    mode = 'cut'; const w = await shell(); await new Promise((r) => w.on('close', r)); expect((await fetch(`${base}/api/settings`, { headers: { Authorization: `Bearer ${token}` } })).status).toBe(200);
  });
});
