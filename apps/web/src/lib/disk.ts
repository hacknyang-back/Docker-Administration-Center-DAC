// One answer of GET /api/files as an editor needs it. A file that cannot be shown is not an empty one: saving it would destroy it.
export type Blocked = 'large' | 'binary' | 'dir' | 'unknown';
export interface Disk { exists: boolean; content: string; hash: string | null; blocked?: Blocked; size?: number }
export function diskOf(r: any): Disk {
  const exists = r?.exists !== false;
  const blocked: Blocked | undefined = !exists ? undefined : r?.tooLarge ? 'large' : r?.binary ? 'binary' : r?.dir ? 'dir' : typeof r?.content !== 'string' ? 'unknown' : undefined;
  return { exists, content: blocked || !exists ? '' : r.content, hash: blocked ? null : r.hash ?? null, ...(blocked ? { blocked, size: typeof r?.size === 'number' ? r.size : undefined } : {}) };
}
/** Differs whenever the editor has to look again. (The hash alone does not: neither a missing nor an unreadable file has one.) */
export const stampOf = (d: Disk) => d.blocked ?? (d.exists ? `#${d.hash}` : '');
