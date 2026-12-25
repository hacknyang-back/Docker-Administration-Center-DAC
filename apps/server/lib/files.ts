// Reading files in folders that others write to as well: a container with a bind mount in the workspace, or whoever made a copied project.
// A FIFO there would stop the whole server (a blocking read on the event loop), /dev/zero would fill its memory.
import { closeSync, constants as C, fstatSync, ftruncateSync, openSync, readSync, statSync, writeSync } from 'node:fs';

/** Largest file DAC shows, and so the largest Compose file or Dockerfile it runs: what cannot be looked at is not started. */
export const SHOW_MAX = 1024 * 1024;

export type Read = { kind: 'missing' } | { kind: 'special' } | { kind: 'large'; size: number } | { kind: 'file'; data: Buffer; mtime: number };
/** An ordinary file of at most `max` bytes. Never waits, never reads anything else. (Whether the path may be read at all is the caller's question.) */
export function readRegular(path: string, max = SHOW_MAX, noFollow = false): Read {
  const st = statSync(path, { throwIfNoEntry: false });
  if (!st) return { kind: 'missing' };
  if (!st.isFile()) return { kind: 'special' };
  const fd = openSync(path, C.O_RDONLY | C.O_NONBLOCK | (noFollow ? C.O_NOFOLLOW : 0)); // the path may have become a FIFO since: opening that does not wait either
  try {
    const f = fstatSync(fd);
    if (!f.isFile()) return { kind: 'special' };
    if (f.size > max) return { kind: 'large', size: f.size };
    const data = Buffer.alloc(f.size); let n = 0;
    for (let r = 1; r > 0 && n < f.size; n += r) r = readSync(fd, data, n, f.size - n, n);
    return { kind: 'file', data: data.subarray(0, n), mtime: f.mtimeMs };
  } finally { closeSync(fd); }
}

const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }); // ignoreBOM: it stays in the text, so that saving keeps it
/** The text of a file, or null when it is no UTF-8: saving a decoded guess would destroy what the editor could not show (CP949, UTF-16, binary). */
export const textOf = (data: Buffer): string | null => { try { return utf8.decode(data); } catch { return null; } };

/** Text of a small ordinary file, else null: for files that are only looked at. */
export const peek = (path: string, max = SHOW_MAX, noFollow = false): string | null => { try { const r = readRegular(path, max, noFollow); return r.kind === 'file' ? textOf(r.data) : null; } catch { return null; } };

/** Same inode (a rename would cut a single-file bind mount off from the new content), ordinary files only. */
export function writeInPlace(path: string, text: string) {
  const fd = openSync(path, C.O_WRONLY | C.O_CREAT | C.O_NONBLOCK, 0o666);
  try {
    if (!fstatSync(fd).isFile()) throw Object.assign(new Error('not an ordinary file'), { statusCode: 409, code: 'special_file' });
    const data = Buffer.from(text);
    ftruncateSync(fd, 0);
    for (let n = 0; n < data.length;) n += writeSync(fd, data, n, data.length - n, n);
  } finally { closeSync(fd); }
}
