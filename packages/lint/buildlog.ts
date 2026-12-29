// BuildKit --progress=plain log → steps (used by Build Center).
import { NOTICE } from '../actions/clip.ts';

/** In a shortened log: `lost` = this step's result was in the part left out, so nobody knows it; name '' = its first line was. Whole steps can be missing too. */
export interface BStep { n: number; name: string; cached: boolean; done: boolean; error: boolean; lost: boolean; sec?: number }
/** Parse BuildKit --progress=plain output into steps. */
export function parseBuildLog(log: string): BStep[] {
  const m = new Map<number, BStep>(); let cut = false;
  for (const l of log.split(NOTICE).flatMap((part, i) => (i % 2 ? [null] : part.split('\n')))) {
    if (l === null) { cut = true; for (const s of m.values()) s.lost = !s.done && !s.error; continue; }
    const r = /^#(\d+) (.*)$/.exec(l); if (!r) continue;
    const n = +r[1]; const rest = r[2]; if (!n) continue; // #0 names the builder; it is no step and never ends
    const s = m.get(n) ?? { n, name: '', cached: false, done: false, error: false, lost: false };
    s.lost = false; // it still prints: not ended yet
    if (!s.name && (cut ? /^(\[|exporting to |importing cache |resolving provenance )/ : /^(?!CACHED|DONE|ERROR|sha256|\d+\.\d+ )/).test(rest)) s.name = rest;
    if (rest === 'CACHED') { s.cached = true; s.done = true; }
    const d = /^DONE (\d+(?:\.\d+)?)s/.exec(rest); if (d) { s.done = true; s.sec = +d[1]; }
    if (rest.startsWith('ERROR')) s.error = true;
    m.set(n, s);
  }
  return [...m.values()].filter((s) => s.name || cut);
}
