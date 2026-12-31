/** The quote that is still open after `l`, when `q` was open before it. */
function quote(l: string, q: string) {
  for (let i = 0; i < l.length; i++) { const c = l[i]; if (c === '\\' && q !== "'") i++; else if (q ? c === q : c === "'" || c === '"') q = q ? '' : c; }
  return q;
}

/** The commands in a block of shell text, each with the lines that belong to it (the body of a loop, a here-document, open quotes, a line that ends in \). */
export function commands(text: string): string[][] {
  const out: string[][] = []; let doc = '', q = '', on = false;
  for (const l of text.split('\n')) {
    const more = !!doc || !!q || on || /^(\s|(done|fi)\b|[)}])/.test(l);
    if (more && out.length) out[out.length - 1].push(l); else out.push([l]);
    if (doc) { if (l.trim() === doc) doc = ''; continue; }
    if (!q && /^\s*#/.test(l)) { on = false; continue; } // an apostrophe in a comment opens nothing
    q = quote(l, q); on = !q && l.endsWith('\\'); doc = q ? '' : /<<\s*'?(\w+)'?/.exec(l)?.[1] ?? '';
  }
  return out;
}

/** Keep lesson-local directory/variables and explicit exit out of the student's interactive shell.
 * This does not isolate files or Docker resources. The unmodified command remains separately copyable. */
export function lessonShell(cmd: string) {
  return /(?:^|;\s*)(?:cd |export |unset |exit \$|\w+\(\)\s*\{)/m.test(cmd) ? '(\n' + cmd + '\n)' : null;
}
