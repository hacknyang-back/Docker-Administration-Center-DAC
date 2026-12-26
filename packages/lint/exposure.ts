// What a published port or a mount opens up. Shared by the run dialog, the Compose check and the settings page (pure functions).

/** This address is only reachable from the machine itself. */
export const isLoopback = (host: unknown) => /^((::ffff:)?127(\.\d{1,3}){3}|::1|0:0:0:0:0:0:0:1|localhost)$/i.test(String(host ?? '').trim().replace(/^\[(.*)\]$/, '$1'));

/** Compose variables with a default become that default; the value of any other one is not known here ('?'). */
const preset = (s: string) => s.replace(/\$\{\w+:?-([^{}]*)\}/g, '$1').replace(/\$\{[^{}]*\}|\$\w+/g, '?');

/** A published port (`80`, `8080:80`, `ip:8080:80`, Compose's long form) that other machines can reach. */
export function publishedWide(p: unknown): boolean {
  if (p && typeof p === 'object') { const h = preset(String((p as any).host_ip ?? '')); return h !== '?' && !isLoopback(h); }
  const s = preset(String(p ?? '')).replace(/\/\w+$/, ''); if (!s.trim() || s === '?') return false;
  const host = /^\[[^\]]*\](?=:)/.exec(s)?.[0] ?? s.split(':').slice(0, -2).join(':');
  return host !== '?' && !isLoopback(host);
}

const SYSTEM = ['/', '/boot', '/dev', '/etc', '/proc', '/root', '/run', '/sys', '/usr', '/var', '/var/lib', '/var/lib/docker', '/var/run'];
/** Why a host path in a container means control over the host: the Engine's socket, or a folder the system itself lives in. */
export function dangerousSource(src: unknown): 'socket' | 'system' | null {
  if (typeof src !== 'string') return null;
  const raw = preset(src), parts: string[] = [];
  for (const x of raw.split('/')) if (x === '..') parts.pop(); else if (x && x !== '.') parts.push(x);
  const s = (raw.startsWith('/') ? '/' : '') + parts.join('/');
  return /(^|\/)docker\.sock$/.test(s) ? 'socket' : SYSTEM.includes(s) ? 'system' : null;
}
/** Compose reads this from an address, i.e. runs what somebody else puts there. */
export const isRemote = (p: unknown) => typeof p === 'string' && /^(\w[\w+.-]*:\/\/|git@|github\.com\/)/i.test(p.trim());
