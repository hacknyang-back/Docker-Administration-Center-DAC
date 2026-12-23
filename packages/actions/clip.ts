// Output of unknown length (commands, builds, containers) cut to what a person reads. The start says what ran, the end how it went: both stay.
// Shared by the server (job logs, results) and the page (its copy of a running log).

/** Characters kept of a job's log and of one command's output. */
export const LOG_MAX = 400_000;
/** The line that stands for what is missing (`split` keeps it, as every second part). */
export const NOTICE = /(\n\[DAC\] ⋯ [\d,]{1,19}자 생략 \/ characters left out ⋯\n)/;
const ALL = new RegExp(NOTICE, 'g');
const marks = (s: string) => [...s.matchAll(ALL)].map((m) => ({ at: m.index, end: m.index + m[0].length, n: +m[0].replace(/\D/g, '') }));

/** Characters missing in a shortened text; 0 = it is whole. */
export const leftOut = (s: string) => marks(s).reduce((n, m) => n + m.n, 0);

/** At most about `max` characters of `s` plus one line that says how many are missing. Text that was already shortened keeps its one line, with the new
 *  total. `whole`: [start, end] of the parts a cut must not split (a secret and its name). */
export function clip(s: string, max = LOG_MAX, whole: [number, number][] = []): string {
  if (s.length <= max) return s;
  // whole lines on both sides; in one line without end, after a separator
  const near = max >> 5, old = marks(s), parts = [...whole, ...old.map((m) => [m.at, m.end])];
  let from = max >> 3, to = s.length - (max - from);
  const line = s.lastIndexOf('\n', from - 1) + 1;
  if (line > from - near) from = line;
  if (old.length && old[0].at < from) from = old[0].at;
  const rest = s.slice(to, to + near), end = /\n/.exec(rest) ?? /[,;&]|\s/.exec(rest);
  if (end) to += end.index + end[0].length;
  for (let p; (p = parts.find(([a, b]) => a < from && from < b)); ) from = p[0];
  for (let p; (p = parts.find(([a, b]) => a < to && to < b)); ) to = p[1];
  const n = old.reduce((k, m) => (m.at >= from && m.end <= to ? k + m.n - (m.end - m.at) : k), to - from);
  return `${s.slice(0, from)}\n[DAC] ⋯ ${n.toLocaleString('en-US')}자 생략 / characters left out ⋯\n${s.slice(to)}`;
}

/** `old` + `more`, shortened only now and then so that adding stays cheap; clip() it before use. */
export const grow = (old: string, more: string, cut = clip) => (old.length + more.length > LOG_MAX * 1.5 ? cut(old + more) : old + more);
