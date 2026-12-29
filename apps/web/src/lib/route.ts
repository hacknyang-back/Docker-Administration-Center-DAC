// Hash routes: #/page/sub?query. A folder or container name is one part of the path, whatever is in it: links are built with route().
const part = (s: string) => { try { return decodeURIComponent(s); } catch { return s; } }; // `%` typed by hand or cut off: as it is
export function parseRoute(hash: string): { parts: string[]; query: Record<string, string> } {
  const h = hash.replace(/^#\/?/, ''), i = h.indexOf('?'), path = i < 0 ? h : h.slice(0, i);
  return { parts: path.split('/').filter(Boolean).map(part), query: Object.fromEntries(new URLSearchParams(i < 0 ? '' : h.slice(i + 1))) };
}
/** `route('compose', 'a?b=c')` → `compose/a%3Fb%3Dc`, for go() and (after `#/`) for links. */
export const route = (...parts: string[]) => parts.map(encodeURIComponent).join('/');
/** The tab that an address names (#/engine/prune); the first one when it names none or one that does not exist. */
export const tabOf = <T extends string>(parts: string[], tabs: readonly T[]): T => tabs.find((t) => t === parts[1]) ?? tabs[0];
