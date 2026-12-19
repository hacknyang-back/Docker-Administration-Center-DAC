// App data (SQLite + token) under XDG data dir; workspace under ~/dac-workspace.
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, existsSync, readFileSync, writeFileSync, chmodSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { randomBytes } from 'node:crypto';

export const ROOT = resolve(import.meta.dirname, '../../..');
export const DATA_DIR = process.env.DAC_DATA_DIR || join(process.env.XDG_DATA_HOME || join(homedir(), '.local/share'), 'dac');
export const WORKSPACE = process.env.DAC_WORKSPACE || join(homedir(), 'dac-workspace');
mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
// also when it already existed (made by hand, umask 002): it holds the token, the login URL in server.log and the job history
try { chmodSync(DATA_DIR, 0o700); } catch { /* not ours: leave it, the token file itself is 0600 */ }
mkdirSync(WORKSPACE, { recursive: true });

// Token persists across restarts. Up to v0.3.0 (48 characters) it was also the browser's cookie, which every port of 127.0.0.1 receives: replace that one once.
const tokenFile = join(DATA_DIR, 'token');
if (!existsSync(tokenFile) || /^[a-f0-9]{48}$/.test(readFileSync(tokenFile, 'utf8').trim())) writeFileSync(tokenFile, randomBytes(32).toString('hex'), { mode: 0o600 });
export const TOKEN = readFileSync(tokenFile, 'utf8').trim();

export const db = new DatabaseSync(process.env.DAC_DB || join(DATA_DIR, 'dac.db'));
db.exec(`
create table if not exists jobs(
  id text primary key, action text, title text, status text, privilege text, risk text,
  cli text, api text, args text, log text default '', exit_code integer, error text,
  started_at integer, ended_at integer);
create table if not exists settings(key text primary key, value text);
create table if not exists progress(step text primary key, status text, updated_at integer, data text);
`);
// Jobs that were running when the server died are "interrupted", not "running".
db.prepare(`update jobs set status='interrupted' where status in ('running','queued')`).run();

export function getSetting<T>(key: string, fallback: T): T {
  const row = db.prepare('select value from settings where key=?').get(key) as { value: string } | undefined;
  return row ? JSON.parse(row.value) : fallback;
}
export function setSetting(key: string, value: unknown) {
  db.prepare('insert into settings(key,value) values(?,?) on conflict(key) do update set value=excluded.value').run(key, JSON.stringify(value));
}
