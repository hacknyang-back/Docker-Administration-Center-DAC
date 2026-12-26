// `docker run …` pasted as text → the run form, and the form → compose.yaml. Whatever does not make it across is named, not dropped.
import YAML from 'yaml';

export const empty = { image: 'nginx:alpine', name: '', ports: ['127.0.0.1:8080:80'], env: {} as Record<string, string>, volumes: [] as string[], network: '', restart: 'no', memory: '', cpus: '', cmd: '' as string | string[], rm: false, init: false, readOnly: false, noNewPrivileges: false, healthCmd: '', user: '', workdir: '', labels: {} as Record<string, string>, detach: true };

/** Words of the first command in the text, as a shell splits them. `expands`: it holds a variable, `$(…)` or `~` that only the user's shell can fill in. `rest`: what follows after `;`, `|`, `&&`, `>` … */
export function shellWords(text: string): { words: string[]; expands: boolean; rest: string } {
  const words: string[] = []; let w: string | null = null, expands = false, i = 0;
  const end = () => { if (w !== null) words.push(w); w = null; };
  const dollar = (at: number) => { if (/^(\$[\w({]|`)/.test(text.slice(at, at + 2))) expands = true; };
  for (; i < text.length; i++) {
    const c = text[i];
    if (c === '\\') { // at the end of a line (a one-line field has lost the line break) it only joins lines
      const nl = /^\\\r?\n/.exec(text.slice(i, i + 3)); if (nl) i += nl[0].length - 1; else if (w === null && /\s/.test(text[i + 1] ?? ' ')) i++; else w = (w ?? '') + (text[++i] ?? '');
    } else if (c === "'") { const j = text.indexOf("'", i + 1), to = j < 0 ? text.length : j; w = (w ?? '') + text.slice(i + 1, to); i = to; }
    else if (c === '"') { w ??= ''; for (i++; i < text.length && text[i] !== '"'; i++) { if (text[i] === '\\' && /["\\$`\n]/.test(text[i + 1] ?? '')) i++; else dollar(i); w += text[i]; } }
    else if (/\s/.test(c)) { end(); if (c === '\n' && words.length) break; }
    else if (/[;|&<>]/.test(c)) break;
    else { if (w === null && c === '#') break; if (w === null && c === '~') expands = true; dollar(i); w = (w ?? '') + c; }
  }
  end(); return { words, expands, rest: text.slice(i).trim() };
}

/** Everything else in `docker run --help` takes a value. */
const SWITCH = new Set(['--detach', '--help', '--init', '--interactive', '--no-healthcheck', '--oom-kill-disable', '--privileged', '--publish-all', '--quiet', '--read-only', '--rm', '--sig-proxy', '--tty', '--use-api-socket']);
const SHORT: Record<string, string> = { d: '--detach', i: '--interactive', t: '--tty', P: '--publish-all', q: '--quiet', a: '--attach', c: '--cpu-shares', e: '--env', h: '--hostname', l: '--label', m: '--memory', p: '--publish', u: '--user', v: '--volume', w: '--workdir' };
const ONE: Record<string, string> = { '--name': 'name', '--network': 'network', '--net': 'network', '--restart': 'restart', '--memory': 'memory', '--cpus': 'cpus', '--pids-limit': 'pidsLimit', '--user': 'user', '--workdir': 'workdir', '--hostname': 'hostname', '--health-cmd': 'healthCmd', '--log-driver': 'logDriver', '--platform': 'platform', '--entrypoint': 'entrypoint' };
const MANY: Record<string, string> = { '--publish': 'ports', '--volume': 'volumes', '--network-alias': 'aliases', '--net-alias': 'aliases', '--cap-add': 'capAdd', '--cap-drop': 'capDrop' };
const ON: Record<string, string> = { '--detach': 'detach', '--rm': 'rm', '--init': 'init', '--read-only': 'readOnly', '--privileged': 'privileged', '--publish-all': 'publishAll' };

/** `skipped`: options DAC does not take over, as they were written. */
export function parseDockerRun(text: string): { a: any; skipped: string[]; expands: boolean; rest: string } {
  const { words, expands, rest } = shellWords(text);
  const a: any = { ...empty, ports: [], env: {}, volumes: [], labels: {}, image: '' }, skipped: string[] = [];
  let tty = 0;
  const pair = (o: Record<string, string>, v: string) => { const i = v.indexOf('='); if (i > 0) o[v.slice(0, i)] = v.slice(i + 1); return i > 0; };
  const take = (f: string, v: string, shown: string) => {
    const on = !/^(false|0|f)$/i.test(v);
    if (f === '--interactive' || f === '--tty') { if (on) tty |= f === '--tty' ? 2 : 1; }
    else if (Object.hasOwn(ON, f)) a[ON[f]] = on;
    else if (Object.hasOwn(ONE, f) && v) a[ONE[f]] = v;
    else if (Object.hasOwn(MANY, f) && v) (a[MANY[f]] ??= []).push(v);
    else if (f === '--env' && pair(a.env, v)) return; // `-e NAME` alone copies the value from the user's shell
    else if (f === '--label' && v) { if (!pair(a.labels, v)) a.labels[v] = ''; }
    else if (f === '--security-opt' && /^no-new-privileges([:=]true)?$/.test(v)) a.noNewPrivileges = true;
    else if (f === '--health-interval' && /^\d+s$/.test(v)) a.healthInterval = v;
    else if (!(SWITCH.has(f) && !on)) skipped.push(shown);
  };
  let i = words.indexOf('run') + 1;
  for (; i < words.length; i++) {
    const w = words[i];
    if (w === '--') { i++; break; }
    if (!w.startsWith('-') || w === '-') break;
    if (w.startsWith('--')) {
      const eq = w.indexOf('='), f = eq < 0 ? w : w.slice(0, eq);
      if (eq >= 0 || SWITCH.has(f)) take(f, eq < 0 ? 'true' : w.slice(eq + 1), w); else { const v = words[++i] ?? ''; take(f, v, `${w} ${v}`.trim()); }
    } else for (let j = 1; j < w.length; j++) { // -it, -dp 80:80, -p80:80, -e=A=b
      const f = SHORT[w[j]] ?? `-${w[j]}`, more = w.slice(j + 1);
      if (SWITCH.has(f)) { if (more.startsWith('=')) { take(f, more.slice(1), w); break; } take(f, 'true', `-${w[j]}`); continue; }
      const v = more ? more.replace(/^=/, '') : words[++i] ?? ''; take(f, v, `-${w[j]} ${v}`.trim()); break;
    }
  }
  if (tty === 3) a.it = true; else if (tty) skipped.push(tty === 1 ? '-i' : '-t'); // DAC has the two only together
  a.image = words[i] ?? ''; if (i + 1 < words.length) a.cmd = words.slice(i + 1); // a list: no second shell, and the image's own entrypoint gets the words
  return { a, skipped, expands, rest };
}

/** The command for the form's text field; words that need it are quoted. */
export const cmdText = (cmd: unknown): string => (Array.isArray(cmd) ? cmd.map((x) => (/^[\w@%+=:,./-]+$/.test(x) ? x : `'${String(x).replace(/'/g, `'\\''`)}'`)).join(' ') : String(cmd ?? ''));

/** One service with the form's settings. What Compose cannot take over is named in a comment at the top. */
export function toCompose(a: any, skipped: string[] = []): string {
  const lit = (v: unknown) => { const s = new YAML.Scalar(String(v).replace(/\$/g, '$$$$')); s.type = 'QUOTE_DOUBLE'; return s; }; // `$$`: Compose would fill in variables
  const map = (o: any, keep = (_: string) => true) => { const e = Object.entries(o ?? {}).filter(([k]) => k && keep(k)); return e.length ? new Map(e.map(([k, v]) => [k, lit(v)])) : undefined; };
  const seq = (xs: any) => { const v = (xs ?? []).filter(Boolean); return v.length ? v.map(lit) : undefined; };
  const left = [...(a.rm ? ['--rm'] : []), ...(a.publishAll ? ['--publish-all'] : []), ...skipped.map((s) => /^-[\w-]*/.exec(s)?.[0] ?? '?')]; // names only: a value could be a password
  const mode = /^(host|none|bridge|container:.+)$/.test(a.network ?? ''), net = a.network && !mode ? String(a.network) : '';
  const cut = (o: any) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== '' && v !== false));
  const limits = !!(a.memory || a.cpus); // Compose takes limits in one place only
  const svc = cut({
    image: String(a.image ?? ''), platform: a.platform, hostname: a.hostname, user: a.user && lit(a.user), working_dir: a.workdir, entrypoint: a.entrypoint && [lit(a.entrypoint)],
    command: Array.isArray(a.cmd) ? seq(a.cmd) : a.cmd ? ['sh', '-c', lit(a.cmd)] : undefined, // text runs through a shell, as DAC runs it
    ports: seq(a.ports), environment: map(a.env), labels: map(a.labels, (k) => !/^com\.(docker|hacknyang\.dac)\./.test(k)), volumes: seq((a.volumes ?? []).map((v: string) => v.replace(/^(?:\$PWD|\$\{PWD\}|\$\(pwd\)|`pwd`)(?=[/:])/, '.').replace(/^(?:\$HOME|\$\{HOME\})(?=[/:])/, '~'))), // the folder the command was started in: here, the project's
    restart: a.restart && a.restart !== 'no' ? lit(a.restart) : undefined, stdin_open: a.it, tty: a.it, init: a.init, read_only: a.readOnly, privileged: a.privileged,
    cap_add: seq(a.capAdd), cap_drop: seq(a.capDrop), security_opt: a.noNewPrivileges ? [lit('no-new-privileges:true')] : undefined, pids_limit: a.pidsLimit && !limits ? +a.pidsLimit : undefined,
    logging: a.logDriver && { driver: String(a.logDriver) }, deploy: limits ? { resources: { limits: cut({ cpus: a.cpus && lit(a.cpus), memory: a.memory && String(a.memory), pids: a.pidsLimit && +a.pidsLimit }) } } : undefined,
    healthcheck: a.healthCmd ? { test: ['CMD-SHELL', lit(a.healthCmd)], interval: a.healthInterval ?? '10s' } : undefined,
    network_mode: mode ? a.network : undefined, networks: net ? (a.aliases?.length ? { [net]: { aliases: a.aliases } } : [net]) : undefined,
  });
  const named = [...new Set((a.volumes ?? []).filter((v: string) => v.includes(':')).map((v: string) => v.split(':')[0]).filter((v: string) => v && !/^[/.~$]/.test(v)))] as string[];
  const doc = { services: { [a.name || 'app']: svc }, ...(net ? { networks: { [net]: { external: true } } } : {}), ...(named.length ? { volumes: Object.fromEntries(named.map((v) => [v, null])) } : {}) };
  return (left.length ? `# Compose로 옮기지 않은 옵션 / left out: ${left.join(', ')}\n` : '') + YAML.stringify(doc, { lineWidth: 0, nullStr: '' });
}
