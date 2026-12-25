// Editor-side approximation of BuildKit build checks (content/build-checks.yaml, local: true).
// shortcut: line-based parser (handles \ continuations, ignores heredocs); `docker build --check` stays authoritative.
export interface Finding { rule: string; line: number; msg?: string }
export interface Instr { cmd: string; raw: string; args: string; line: number; stage: number }

const goesOn = (l: string) => l.trimEnd().endsWith('\\');
export function parseDockerfile(text: string): Instr[] {
  const out: Instr[] = []; const lines = text.split(/\r?\n/); let stage = -1;
  for (let i = 0; i < lines.length; i++) {
    const start = i; let l = lines[i];
    if (/^\s*(#|$)/.test(l)) continue;
    if (goesOn(l)) { const part: string[] = []; for (; goesOn(lines[i]) && i + 1 < lines.length; i++) part.push(lines[i].trimEnd().slice(0, -1)); l = [...part, lines[i]].join(' '); }
    const m = /^\s*([A-Za-z]+)\s*(.*)$/.exec(l); if (!m) continue;
    if (m[1].toUpperCase() === 'FROM') stage++;
    out.push({ cmd: m[1], raw: l, args: m[2].trim(), line: start + 1, stage });
  }
  return out;
}

/** More would only slow the editor down; the rest shows up as the first ones are fixed. */
export const MAX_FINDINGS = 200;
const SECRET = /(PASSWORD|PASSWD|SECRET|TOKEN|API_?KEY|PRIVATE_?KEY|CREDENTIAL)/i;
export function lintDockerfile(text: string): Finding[] {
  const f: Finding[] = []; const ins = parseDockerfile(text); const lines = text.split(/\r?\n/);
  const upper = ins.filter((i) => i.cmd === i.cmd.toUpperCase()).length;
  if (upper && upper !== ins.length) for (const i of ins) if (i.cmd !== i.cmd.toUpperCase()) f.push({ rule: 'ConsistentInstructionCasing', line: i.line });
  const stages = new Map<string, number>(); const args = new Set<string>(); let absWorkdir = false;
  const seen = new Map<string, number>();
  for (const i of ins) {
    const C = i.cmd.toUpperCase();
    if (C === 'ARG') args.add(i.args.split('=')[0].trim());
    if (C === 'FROM') {
      const m = /(?:--platform=(\S+)\s+)?(\S+)(?:\s+(as)\s+(\S+))?/i.exec(i.args);
      if (m?.[1] === '$TARGETPLATFORM' || m?.[1] === '${TARGETPLATFORM}') f.push({ rule: 'RedundantTargetPlatform', line: i.line });
      else if (m?.[1] && !m[1].includes('$')) f.push({ rule: 'FromPlatformFlagConstDisallowed', line: i.line });
      for (const v of (m?.[2] ?? '').matchAll(/\$\{?(\w+)/g)) if (!args.has(v[1])) f.push({ rule: 'UndefinedArgInFrom', line: i.line, msg: v[1] });
      if (m?.[3] && (m[3] === m[3].toUpperCase()) !== (i.cmd === i.cmd.toUpperCase())) f.push({ rule: 'FromAsCasing', line: i.line });
      if (m?.[4]) {
        const n = m[4];
        if (n !== n.toLowerCase()) f.push({ rule: 'StageNameCasing', line: i.line });
        if (['scratch', 'context'].includes(n.toLowerCase())) f.push({ rule: 'ReservedStageName', line: i.line });
        if (stages.has(n.toLowerCase())) f.push({ rule: 'DuplicateStageName', line: i.line });
        stages.set(n.toLowerCase(), i.line);
      }
      seen.clear();
    }
    if (['CMD', 'ENTRYPOINT'].includes(C) && !i.args.startsWith('[')) f.push({ rule: 'JSONArgsRecommended', line: i.line });
    if (['CMD', 'ENTRYPOINT', 'HEALTHCHECK'].includes(C)) { if (seen.has(C)) f.push({ rule: 'MultipleInstructionsDisallowed', line: seen.get(C)! }); seen.set(C, i.line); }
    if (C === 'MAINTAINER') f.push({ rule: 'MaintainerDeprecated', line: i.line });
    if ((C === 'ENV' || C === 'LABEL') && i.args && !i.args.includes('=')) f.push({ rule: 'LegacyKeyValueFormat', line: i.line });
    if (C === 'WORKDIR') { if (i.args.startsWith('/') || i.args.startsWith('$')) absWorkdir = true; else if (!absWorkdir) f.push({ rule: 'WorkdirRelativePath', line: i.line }); }
    if ((C === 'ENV' || C === 'ARG') && i.args.split(/\s+/).some((kv) => SECRET.test(kv.split('=')[0]))) f.push({ rule: 'SecretsUsedInArgOrEnv', line: i.line });
    if (C === 'EXPOSE') for (const p of i.args.split(/\s+/)) {
      if (/[A-Z]/.test(p.split('/')[1] ?? '')) f.push({ rule: 'ExposeProtoCasing', line: i.line });
      if (p.split('/')[0].includes(':')) f.push({ rule: 'ExposeInvalidFormat', line: i.line });
    }
  }
  // NoEmptyContinuation: a `\` line followed by an empty line
  lines.forEach((l, k) => { if (goesOn(l) && k + 1 < lines.length && lines[k + 1].trim() === '') f.push({ rule: 'NoEmptyContinuation', line: k + 2 }); });
  f.sort((a, b) => a.line - b.line);
  return f.length > MAX_FINDINGS ? [...f.slice(0, MAX_FINDINGS), { rule: 'TooManyFindings', line: f[MAX_FINDINGS - 1].line, msg: `+${f.length - MAX_FINDINGS}` }] : f;
}
