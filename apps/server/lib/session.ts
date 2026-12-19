// Browser sessions. A cookie goes to every port of 127.0.0.1 (so to lab containers too); the page therefore keeps its key in
// localStorage, which browsers separate by port, and sends it itself (Authorization header, WebSocket subprotocol).
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { IncomingHttpHeaders } from 'node:http';
import { TOKEN, db } from './store.ts';

const DAY = 86_400_000, IDLE = 30 * DAY, HEX64 = /^[a-f0-9]{64}$/;
db.exec('create table if not exists sessions(id text primary key, seen_at integer)');
/** Keyed with the token: the data base holds nothing usable, and a new token ends every session. */
const idOf = (key: string) => createHmac('sha256', TOKEN).update(key).digest('hex');
const secret = () => randomBytes(32).toString('hex');

const tokenBuf = Buffer.from(TOKEN);
export const isToken = (t?: string | null) => { const b = Buffer.from(t ?? ''); return b.length === tokenBuf.length && timingSafeEqual(b, tokenBuf); };

/** One-time code for the address the login link leads to: browser history keeps that address, so it must be worthless afterwards. */
const codes = new Map<string, number>();
export function loginCode() {
  for (const [c, until] of codes) if (until < Date.now()) codes.delete(c);
  const c = secret(); codes.set(c, Date.now() + 60_000); return c;
}
export function redeem(code: unknown): string | null {
  const until = codes.get(code as string); codes.delete(code as string);
  if (!until || until < Date.now()) return null;
  db.prepare('delete from sessions where seen_at<?').run(Date.now() - IDLE);
  const key = secret(); db.prepare('insert into sessions values(?,?)').run(idOf(key), Date.now());
  return key;
}
/** Session id of a live key, else null. Use renews it, written at most once a day. */
export function sessionOf(key?: string): string | null {
  if (!key || !HEX64.test(key)) return null;
  const id = idOf(key), seen = (db.prepare('select seen_at from sessions where id=?').get(id) as { seen_at: number } | undefined)?.seen_at;
  if (seen === undefined || seen < Date.now() - IDLE) return null;
  if (seen < Date.now() - DAY) db.prepare('update sessions set seen_at=? where id=?').run(Date.now(), id);
  return id;
}
/** null = all */
export const endSession = (id: string | null) => { if (id) db.prepare('delete from sessions where id=?').run(id); else db.exec('delete from sessions'); };

/** Scripts and the page send `Authorization: Bearer`; a browser WebSocket cannot, it offers the subprotocols `dac, <key>`. */
export const credential = (h: IncomingHttpHeaders) => h.authorization?.replace(/^Bearer /, '') ?? h['sec-websocket-protocol']?.split(/,\s*/)[1];
