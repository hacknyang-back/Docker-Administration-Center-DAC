// This browser's session key. Not a cookie: those go to every port of 127.0.0.1, so to lab containers too (server: lib/session.ts).
import { clearImport } from './composeImport';
import { store } from './store';

const KEY = 'dac.session';
let mem = ''; // storage blocked by the browser: good for this tab
const read = () => { try { return localStorage.getItem(KEY) ?? mem; } catch { return mem; } }; // read each time, so all tabs follow a new sign-in
const write = (k: string) => { try { if (k) localStorage.setItem(KEY, k); else localStorage.removeItem(KEY); mem = ''; } catch { mem = k; } };
export const authHeaders = (): Record<string, string> => { const k = read(); return k ? { Authorization: `Bearer ${k}` } : {}; };
export const wsProtocols = () => ['dac', read()].filter(Boolean);

/** The server does not know this browser (never signed in, logged out, expired). */
export const signedOut = store(false);
addEventListener('storage', (e) => { if (e.key === KEY || e.key === null) { signedOut.set(!read()); if (!read()) clearImport(); } }); // another tab signed in or out

/** The login link leads to `#login=<one-time code>`: take it out of the address first, then trade it for a key. */
export async function signIn() {
  const code = /^#login=([a-f0-9]+)$/.exec(location.hash)?.[1];
  if (!code) return;
  location.replace('#/'); // replaces the history entry, and the router hears of it
  const r = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json', ...authHeaders() }, body: JSON.stringify({ code }) }).catch(() => null);
  if (r?.ok) write((await r.json()).key);
}
export const forget = () => { write(''); clearImport(); signedOut.set(true); };
