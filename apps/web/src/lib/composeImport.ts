// Settings on their way from the run dialog to a new Compose project. They may hold passwords: this tab only, and gone once used or signed out.
const KEY = 'dac.composeImport';
const safe = <T>(f: () => T): T | null => { try { return f(); } catch { return null; } }; // storage blocked by the browser
export const setImport = (text: string) => { safe(() => sessionStorage.setItem(KEY, text)); };
export const clearImport = () => { safe(() => sessionStorage.removeItem(KEY)); safe(() => localStorage.removeItem(KEY)); };
export const readImport = (): string | null => {
  const old = safe(() => localStorage.getItem(KEY)); // where earlier versions kept it, for good
  if (old !== null) { if (safe(() => sessionStorage.getItem(KEY)) === null) setImport(old); safe(() => localStorage.removeItem(KEY)); }
  return safe(() => sessionStorage.getItem(KEY)) ?? old;
};
