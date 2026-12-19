// Global stores: engine status, hash route, toasts, theme, job drawer.
import { useEffect } from 'react';
import { get } from './api';
import { store } from './store';

export interface Status { engine: 'not-installed' | 'stopped' | 'no-permission' | 'unresponsive' | 'ok'; detail?: string; version?: any; compose: string | null; buildx: string | null; socketPath: string; contextName: string; apiVersion: string | null; group: { exists: boolean; member: boolean; activeInProcess: boolean }; helper: 'installed' | 'password' ; helperInfo?: { problem: 'different' | 'unsafe' | 'not_allowed' | null; release: boolean | null; sha256: string | null }}
export const statusStore = store<Status | null>(null);
/** DAC's own server did not answer the last status request: whatever the strip says about the Engine is old. */
export const statusLost = store(false);
export async function refreshStatus(fresh = false) { try { statusStore.set(await get<Status>('/status' + (fresh ? '?fresh=1' : ''))); statusLost.set(false); } catch { statusLost.set(true); } }
export function useStatus() {
  const s = statusStore.use();
  useEffect(() => { if (!statusStore.get()) refreshStatus(); }, []);
  return s;
}
/** The Engine can be asked. Includes 'unresponsive': it may just be slow, so pages and buttons stay and report what really happens. Every screen uses this one rule. */
export const engineUp = (s: Status | null) => s?.engine === 'ok' || s?.engine === 'unresponsive';

// ── Hash router: #/page/sub?query
const parse = () => { const h = location.hash.replace(/^#\/?/, ''); const [path, qs] = h.split('?'); return { parts: path.split('/').filter(Boolean).map(decodeURIComponent), query: Object.fromEntries(new URLSearchParams(qs ?? '')) }; };
export const routeStore = store(parse());
window.addEventListener('hashchange', () => routeStore.set(parse()));
export const useRoute = routeStore.use;
export const go = (path: string) => { location.hash = '#/' + path.replace(/^#?\//, ''); };

// ── Toasts
export interface Toast { id: number; kind: 'ok' | 'err' | 'info'; text: string; cmd?: string }
export const toastStore = store<Toast[]>([]);
let tid = 0;
export function toast(kind: Toast['kind'], text: string, cmd?: string) {
  const id = ++tid;
  toastStore.set((ts) => [...ts.slice(-3), { id, kind, text, cmd }]);
  setTimeout(() => toastStore.set((ts) => ts.filter((x) => x.id !== id)), kind === 'err' ? 9000 : 4500);
}

// ── Theme
export type Theme = 'light' | 'dark' | 'system';
export const themeStore = store<Theme>((localStorage.getItem('dac.theme') as Theme) || 'system');
const mq = matchMedia('(prefers-color-scheme: dark)');
export function applyTheme() {
  const t = themeStore.get();
  document.documentElement.dataset.theme = t === 'system' ? (mq.matches ? 'dark' : 'light') : t;
}
mq.addEventListener('change', applyTheme);
export function setTheme(t: Theme) { localStorage.setItem('dac.theme', t); themeStore.set(t); applyTheme(); }

// ── Job drawer (one open job log at a time) + "learn here" panel
export const jobDrawer = store<string | null>(null);
export const learnPanel = store<string[] | null>(null);
export const paletteOpen = store(false);
export const sidebarCollapsed = store(localStorage.getItem('dac.collapsed') === '1');
/** Mobile (≤760px) drawer; closes on every navigation. */
export const navOpen = store(false);
window.addEventListener('hashchange', () => navOpen.set(false));
