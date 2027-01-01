// Global stores: engine status, hash route, toasts, job drawer. (The look and the folded menu belong to the frame: lib/look.ts.)
import { useEffect } from 'react';
import { get } from './api';
import { parseRoute } from './route';
import { store } from './store';

export interface Status { engine: 'not-installed' | 'stopped' | 'no-permission' | 'unresponsive' | 'ok'; detail?: string; version?: any; compose: string | null; buildx: string | null; /** Not installed; `cmd` null = no command is known for this Docker. */ missing?: { names: string[]; cmd: string | null } | null; socketPath: string; contextName: string; apiVersion: string | null; group: { exists: boolean; member: boolean; activeInProcess: boolean }; helper: 'installed' | 'password' ; helperInfo?: { problem: 'different' | 'unsafe' | 'not_allowed' | null; release: boolean | null; sha256: string | null }}
export const statusStore = store<Status | null>(null);
/** DAC's own server did not answer the last status request: whatever the strip says about the Engine is old. */
export const statusLost = store(false);
let serial = 0, reading = false;
export async function refreshStatus(fresh = false) {
  if (reading && !fresh) return;
  const id = ++serial;
  reading = true;
  try {
    const s = await get<Status>('/status' + (fresh ? '?fresh=1' : ''));
    if (id !== serial) return;
    const old = statusStore.get();
    if (JSON.stringify(old) !== JSON.stringify(s)) statusStore.set(s);
    statusLost.set(false);
  } catch { if (id === serial) statusLost.set(true); }
  finally { if (id === serial) reading = false; }
}
export function useStatus() {
  const s = statusStore.use();
  useEffect(() => { if (!statusStore.get()) refreshStatus(); }, []);
  return s;
}
/** The Engine can be asked. Includes 'unresponsive': it may just be slow, so pages and buttons stay and report what really happens. Every screen uses this one rule. */
export const engineUp = (s: Status | null) => s?.engine === 'ok' || s?.engine === 'unresponsive';

// ── Hash router: #/page/sub?query
const parse = () => parseRoute(location.hash);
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

// ── Job drawer (one open job log at a time) + "learn here" panel
export const jobDrawer = store<string | null>(null);
export const learnPanel = store<string[] | null>(null);
export const paletteOpen = store(false);
