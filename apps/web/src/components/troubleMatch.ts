// Error text → troubleshooting entries. A log can be long and its lines longer: `.*` in a pattern then takes minutes, so only a bounded part is looked at.
const TAIL = 20_000, LINE = 2_000;
/** The error itself, then the last part of the log, as pieces no longer than a pattern can handle. */
export const searchable = (...texts: string[]) => texts.flatMap((t) => t.slice(-TAIL).split('\n')).flatMap((l) => (l.length <= LINE ? [l] : l.match(new RegExp(`[^]{1,${LINE}}`, 'g'))!)).filter((l) => l.trim());
const compiled = new Map<string, RegExp | null>();
const re = (m: string) => { let r = compiled.get(m); if (r === undefined) { try { r = new RegExp(m, 'i'); } catch { r = null; } compiled.set(m, r); } return r; };
/** All entries with a pattern that fits, in their own order (the first is the best one). */
export const matching = <T extends { match?: string[] }>(list: T[], ...texts: string[]): T[] => { const lines = searchable(...texts); return lines.length ? list.filter((t) => t.match?.some((m) => { const r = re(m); return !!r && lines.some((l) => r.test(l)); })) : []; };
