// Build-context preview: which files `docker build` would send. Follows the pattern rules of Docker (moby/patternmatcher); the real build is authoritative.
import { lstatSync, readdirSync } from 'node:fs';
import { join, posix, relative } from 'node:path';

// One pattern as a list of steps, matched by walking all possible positions at once. Not a regular expression: `*a*a*a*…` in somebody's
// .dockerignore made the engine try every split and stopped DAC for minutes. Here the work is at most pattern × path.
type Step = { t: 'char'; c: string } | { t: 'one' } | { t: 'star' } | { t: 'dirs' } | { t: 'rest' } | { t: 'set'; not: boolean; r: [string, string][] };

export function parsePattern(pattern: string): Step[] {
  const p = [...pattern.replace(/^\/+|\/+$/g, '')], out: Step[] = [];
  for (let i = 0; i < p.length; i++) {
    const c = p[i];
    if (c === '*' && p[i + 1] === '*') {
      while (p[i + 1] === '*') i++;
      if (p[i + 1] === '/') i++;
      out.push(i + 1 >= p.length ? { t: 'rest' } : { t: 'dirs' }); // `**/x`: whole folders or none, so not `my.x`
    } else if (c === '*') out.push({ t: 'star' });
    else if (c === '?') out.push({ t: 'one' });
    else if (c === '\\' && i + 1 < p.length) out.push({ t: 'char', c: p[++i] });
    else if (c === '[' && p.indexOf(']', i + 2) > 0) {
      const end = p.indexOf(']', i + 2), not = p[i + 1] === '^', r: [string, string][] = [];
      for (let k = i + (not ? 2 : 1); k < end; k++) if (p[k + 1] === '-' && k + 2 < end) { r.push([p[k], p[k + 2]]); k += 2; } else r.push([p[k], p[k]]);
      out.push({ t: 'set', not, r }); i = end;
    } else out.push({ t: 'char', c });
  }
  return out;
}

/** Does the pattern match the path or one of the folders it is in? `work` counts the steps taken. */
function matches(steps: Step[], path: string[], work: { n: number }): boolean {
  let now = new Set<number>();
  const enter = (to: Set<number>, i: number) => { for (; ; i++) { to.add(i); const t = steps[i]?.t; if (t !== 'star' && t !== 'dirs' && t !== 'rest') return; } }; // these may stand for nothing
  enter(now, 0);
  for (let k = 0; ; k++) {
    const c = path[k];
    if ((c === undefined || c === '/') && now.has(steps.length) && k > 0) return true;
    if (c === undefined || !now.size) return false;
    const next = new Set<number>();
    work.n += now.size;
    for (const i of now) {
      const s = steps[i]; if (!s) continue;
      if (s.t === 'rest') enter(next, i);
      else if (s.t === 'dirs') { next.add(i); if (c === '/') enter(next, i + 1); }
      else if (c === '/' ? s.t === 'char' && s.c === '/' : s.t === 'star' || s.t === 'one' || (s.t === 'char' ? s.c === c : s.r.some(([a, b]) => a <= c && c <= b) !== s.not)) enter(next, s.t === 'star' ? i : i + 1);
    }
    now = next;
  }
}

const WORK_MAX = 20_000_000; // steps for one preview: about a second
/** As Docker cleans it: `a//b`, `a/../b`, `./a` are paths too. */
const clean = (p: string) => { const c = posix.normalize(p); return c === '.' ? '' : c; };
export function makeMatcher(text: string, work = { n: 0 }) {
  const rules = text.replace(/^\uFEFF/, '').split('\n').filter((l) => !l.startsWith('#')).map((l) => l.trim()).filter(Boolean)
    .map((l) => { const neg = l.startsWith('!'); return { neg, steps: parsePattern(clean(neg ? l.slice(1).trim() : l)) }; }).filter((r) => r.steps.length);
  const ignored = (path: string) => { const p = [...path]; let v = false; for (const r of rules) if (r.neg === v && matches(r.steps, p, work)) v = !r.neg; return v; };
  return Object.assign(ignored, { hasExceptions: rules.some((r) => r.neg) });
}

const LIST_MAX = 5000, LOOK_MAX = 50_000;
/** `ignore`: the text of the ignore file Docker uses for this build. */
export function contextFiles(root: string, ignore = '') {
  const work = { n: 0 }, ignored = makeMatcher(ignore, work);
  const included: { path: string; size: number }[] = [], excluded: { path: string; size: number }[] = [];
  let looked = 0, truncated = false, includedBytes = 0, excludedBytes = 0;
  const walk = (d: string, hidden: boolean) => {
    let entries; try { entries = readdirSync(d, { withFileTypes: true }); } catch { truncated = true; return; } // a folder of another account (a data base's data)
    for (const e of entries) {
      if (included.length + excluded.length >= LIST_MAX || ++looked > LOOK_MAX || work.n > WORK_MAX) { truncated = true; return; }
      const full = join(d, e.name), rel = relative(root, full), out = ignored(rel);
      if (e.isDirectory()) {
        if (out && !hidden) excluded.push({ path: rel + '/', size: 0 });
        // `!keys/server.pem` brings a file back out of an ignored folder: Docker sends it, so the preview has to say so
        if (!out || ignored.hasExceptions) walk(full, out);
        continue;
      }
      if (out && hidden) continue; // its folder is on the list
      const size = lstatSync(full, { throwIfNoEntry: false })?.size ?? 0; // the link itself, as Docker sends it: not what it points to
      if (out) { excluded.push({ path: rel, size }); excludedBytes += size; } else { included.push({ path: rel, size }); includedBytes += size; }
    }
  };
  walk(root, false);
  return { dockerignore: ignore, included, excluded, includedBytes, excludedBytes, truncated };
}
