/** The commands in a block of shell text, each with the lines that belong to it (the body of a loop, a here-document). */
export function commands(text: string): string[][] {
  const out: string[][] = []; let doc = '';
  for (const l of text.split('\n')) {
    const more = !!doc || /^(\s|(done|fi)\b|[)}])/.test(l);
    if (more && out.length) out[out.length - 1].push(l); else out.push([l]);
    if (doc) { if (l.trim() === doc) doc = ''; } else doc = /<<\s*'?(\w+)'?/.exec(l)?.[1] ?? '';
  }
  return out;
}
