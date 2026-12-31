// What a measured example of the course is, and how a result is judged. Pure: the tests use it without Docker.
export interface Example {
  id: string;
  kind: 'ok' | 'fail' | 'answer' | 'module'; // shown and works · shown and must fail · behind an answer button · checks what a module says, not shown in the unit
  cmd: string;                    // exactly what the unit shows and what bash runs
  exit?: number;                  // the exit code it must have (0)
  orExit?: number;                // the other code it was measured to end with, when there are two
  expect?: string[];              // regular expressions (multi-line) that the output must match
  reject?: string[];
  save?: Record<string, string>;  // name → expression: its first group is kept for equal/differ
  equal?: [string, string][];
  differ?: [string, string][];
  varies?: { what: string; re?: string; order?: true }[]; // these parts may be different every time: not compared, and the page says so. order: the lines may come in any order
  wait?: number;                  // seconds before it runs, for a service that has just been started
  verifies?: string[];            // ids of the modules whose text this checks
}
export interface Saved { kind: Example['kind']; cmd: string; out: string; exit: number; varies?: string[]; verifies?: string[] }
export interface Results { unit: string; date: string; env: Record<string, string>; images: Record<string, string>; examples: Record<string, Saved> }

const re = (s: string, flags = 'm') => new RegExp(s, flags);

/** What is wrong with this run, judged by its meaning. `vars` carries the kept values from example to example. */
export function judge(e: Example, r: { out: string; exit: number }, vars: Record<string, string>): string[] {
  const bad: string[] = [];
  if (r.exit !== (e.exit ?? 0) && r.exit !== e.orExit) bad.push(`exit ${r.exit}, expected ${e.exit ?? 0}${e.orExit === undefined ? '' : ` or ${e.orExit}`}`);
  for (const x of e.expect ?? []) if (!re(x).test(r.out)) bad.push(`not in the output: ${x}`);
  for (const x of e.reject ?? []) if (re(x).test(r.out)) bad.push(`must not be in the output: ${x}`);
  for (const [name, x] of Object.entries(e.save ?? {})) { const m = re(x).exec(r.out); if (m?.[1] === undefined) bad.push(`nothing to keep as ${name}: ${x}`); else vars[name] = m[1]; }
  const pair = (a: string, b: string, want: boolean) => {
    if (vars[a] === undefined || vars[b] === undefined) bad.push(`not kept: ${vars[a] === undefined ? a : b}`);
    else if ((vars[a] === vars[b]) !== want) bad.push(`${a} (${vars[a]}) and ${b} (${vars[b]}) must ${want ? 'be the same' : 'differ'}`);
  };
  for (const [a, b] of e.equal ?? []) pair(a, b, true);
  for (const [a, b] of e.differ ?? []) pair(a, b, false);
  return bad;
}

/** The same output as the saved one, apart from what may vary. */
export function same(e: Example, saved: Saved, out: string): boolean {
  const plain = (s: string) => {
    const t = (e.varies ?? []).reduce((t, v) => v.re ? t.replace(re(v.re, 'gm'), `<${v.what}>`) : t, s).replace(/[ \t]+/g, ' ').trim();
    return e.varies?.some((v) => v.order) ? t.split('\n').sort().join('\n') : t;
  };
  return plain(saved.out) === plain(out);
}

/** The results are published: nothing in them may tell who measured, or where. */
export function leaks(out: string, me: { user: string; host: string; home: string; ips: string[] }): string[] {
  const word = (s: string) => new RegExp(`(?<![\\w-])${s.replace(/[^\w]/g, '\\$&')}(?![\\w-])`);
  return [me.home, me.user, me.host, ...me.ips].filter((s) => s && s !== 'root' && word(s).test(out));
}

/** An example that makes a thing and removes it would do so before its ID is written down. `--rm` removes only its own container. */
export function removesItsOwn(cmd: string): boolean {
  const made = /\bdocker (?:(?:container )?(?:create|run)\b(?![^\n;|]*\s--rm\b)|(?:volume|network) create\b|(?:image )?build\b|buildx build\b|(?:image )?pull\b|compose\b[^\n;|]*\s(?:up|create|run)\b)/.exec(cmd);
  return !!made && /\bdocker (?:(?:container |image |volume |network )?(?:rm|rmi|remove)\b|compose\b[^\n;|]*\s(?:down|rm)\b)/.test(cmd.slice(made.index));
}
