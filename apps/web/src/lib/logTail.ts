// The browser's copy of a running log: the newest lines, limited in number and in characters (one line can be as long as a program likes).
export interface LogLine { s: string; d: string }
export const LINES_MAX = 3000, CHARS_MAX = 1_000_000;
export function keepTail(lines: LogLine[], maxLines = LINES_MAX, maxChars = CHARS_MAX): LogLine[] {
  let i = lines.length, n = 0;
  while (i > 0 && lines.length - i < maxLines && n + lines[i - 1].d.length <= maxChars) n += lines[--i].d.length;
  if (i < lines.length || !lines.length) return i ? lines.slice(i) : lines;
  const l = lines[i - 1]; return [{ ...l, d: '… ' + l.d.slice(-maxChars) }]; // the last line alone is longer
}
