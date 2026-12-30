// The results in the course are measured, never typed: this runs every example of content/course/examples on the real Engine.
//   node scripts/course-results.ts make  [02 06]   run them and write content/course/results/<unit>.json
//   node scripts/course-results.ts check [02 06]   run them again and compare with what is saved. Values that vary (ID, PID, IP) are not compared,
//                                                  their meaning is (the process is 1 inside and another number outside)
// Everything it makes is named dacedu-… . It stops when such a name is already there, writes down each ID it made, and removes only those.
// It pulls no image, opens ports on 127.0.0.1 only, and needs no root.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, hostname, networkInterfaces, release, tmpdir, userInfo } from 'node:os';
import { join } from 'node:path';
import YAML from 'yaml';
import { judge, leaks, same, type Example, type Results } from './course-lib.ts';

const C = join(import.meta.dirname, '../content/course');
const [mode, ...only] = process.argv.slice(2);
if (!['make', 'check'].includes(mode)) { console.error('usage: node scripts/course-results.ts make|check [unit …]'); process.exit(2); }
const units = readdirSync(join(C, 'examples')).map((f) => f.slice(0, -5)).filter((u) => !only.length || only.includes(u)).sort();
if (!units.length) { console.error('no such unit'); process.exit(2); }

const docker = (...a: string[]) => { const r = spawnSync('docker', a, { encoding: 'utf8' }); if (r.status !== 0) throw new Error(`docker ${a.join(' ')}: ${r.stderr.trim()}`); return r.stdout.trim(); };
const lines = (s: string) => s.split('\n').filter(Boolean);
const KINDS = { container: ['ps', '-a', '--no-trunc', '--format', '{{.ID}} {{.Names}}'], network: ['network', 'ls', '--no-trunc', '--format', '{{.ID}} {{.Name}}'], volume: ['volume', 'ls', '--format', '{{.Name}} {{.Name}}'] } as const;
type Kind = keyof typeof KINDS;
const list = (k: Kind) => new Map(lines(docker(...KINDS[k])).map((l) => l.split(' ') as [string, string]));
const everything = () => ({ container: list('container'), network: list('network'), volume: list('volume'), image: new Map(lines(docker('images', '-a', '--no-trunc', '--format', '{{.ID}} {{.Repository}}:{{.Tag}}')).map((l) => [l, l])) });
const me = { user: userInfo().username, host: hostname(), home: homedir(), ips: Object.values(networkInterfaces()).flat().filter((i) => i && !i.internal && !/^(172\.(1[7-9]|2\d|3[01])\.|fe80:)/.test(i.address)).map((i) => i!.address) };

const before = everything();
const taken = (['container', 'network', 'volume'] as const).flatMap((k) => [...before[k].values()].filter((n) => n.startsWith('dacedu-')).map((n) => `${k} ${n}`));
if (taken.length) { console.error(`NOT RUN: these names are already in use, and they may be somebody's work: ${taken.join(', ')}`); process.exit(3); }

const made = new Map<string, Kind>(); // the IDs this run made
const ledger = join(mkdtempSync(join(tmpdir(), 'dac-course-')), 'made.txt');
const note = () => {
  for (const k of ['container', 'network', 'volume'] as const) for (const [id, name] of list(k)) if (name.startsWith('dacedu-') && !before[k].has(id)) made.set(id, k);
  writeFileSync(ledger, [...made].map(([id, k]) => `${k} ${id}`).join('\n') + '\n');
};
/** Containers first (with the unnamed volumes that came with them), then networks and volumes. Only what is in the ledger. */
const sweep = () => { for (const k of ['container', 'network', 'volume'] as const) { const now = list(k); for (const [id, kind] of made) if (kind === k && now.has(id)) docker(...(k === 'container' ? ['rm', '-f', '-v', id] : [k, 'rm', id])); } made.clear(); };
process.on('SIGINT', () => { try { note(); sweep(); } finally { process.exit(130); } });

const env = { engine: docker('version', '--format', '{{.Server.Version}}'), compose: docker('compose', 'version', '--short'), kernel: release(), cgroup: 'v' + docker('info', '--format', '{{.CgroupVersion}}'), os: docker('info', '--format', '{{.OperatingSystem}}'), arch: docker('info', '--format', '{{.Architecture}}') };
const count = { ok: [0, 0], fail: [0, 0], answer: [0, 0], module: [0, 0] };
let bad = 0;
for (const unit of units) {
  const { images, examples } = YAML.parse(readFileSync(join(C, 'examples', unit + '.yaml'), 'utf8')) as { images: string[]; examples: Example[] };
  const file = join(C, 'results', unit + '.json'), old: Results | null = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
  const digests = Object.fromEntries(images.map((i) => { const d = JSON.parse(docker('image', 'inspect', '--format', '{{json .RepoDigests}}', i)); if (!d[0]) throw new Error(`${i} has no digest: pull it first`); return [i, d[0]]; }));
  const out: Results = { unit, date: new Date().toLocaleDateString('sv-SE'), env, images: digests, examples: {} };
  if (mode === 'check' && !old) { console.log(`✗ ${unit}: no saved results`); bad++; continue; }
  const cwd = mkdtempSync(join(tmpdir(), 'dac-course-run-')), vars: Record<string, string> = {};
  try {
    for (const e of examples) {
      if (e.wait) spawnSync('sleep', [String(e.wait)]);
      const cmd = e.cmd.trim();
      const r = spawnSync('bash', ['-c', `exec 2>&1\n${cmd}`], { cwd, encoding: 'utf8', timeout: 120_000, env: { ...process.env, LC_ALL: 'C.UTF-8', TERM: 'dumb' } });
      const text = r.stdout.replace(/\r/g, '').trimEnd(), exit = r.status ?? -1;
      note();
      const wrong = judge(e, { out: text, exit }, vars);
      for (const l of leaks(text, me)) wrong.push(`would tell who measured it: ${l === me.user ? 'the user' : l === me.host ? 'the computer' : 'a folder or an address'}`);
      if (mode === 'check' && !same(e, old!.examples[e.id] ?? { kind: e.kind, cmd, out: '\0', exit: 0 }, text)) wrong.push('the output is not the saved one');
      out.examples[e.id] = { kind: e.kind, cmd, out: text, exit, ...(e.varies ? { varies: e.varies.map((v) => v.what) } : {}), ...(e.verifies ? { verifies: e.verifies } : {}) };
      count[e.kind][wrong.length ? 1 : 0]++; if (wrong.length) bad++;
      console.log(`${wrong.length ? '✗' : '✓'} ${e.id} (${e.kind})${wrong.map((w) => '\n    ' + w).join('')}${wrong.length ? '\n' + text.replace(/^/gm, '    | ') : ''}`);
    }
  } finally { sweep(); rmSync(cwd, { recursive: true, force: true }); }
  if (mode === 'make' && !bad) { mkdirSync(join(C, 'results'), { recursive: true }); writeFileSync(file, JSON.stringify(out, null, 1) + '\n'); }
}
const after = everything();
const lost = (Object.keys(before) as (keyof typeof before)[]).flatMap((k) => [...before[k].keys()].filter((id) => !after[k].has(id)).map((id) => `${k} ${id}`));
const left = (['container', 'network', 'volume'] as const).flatMap((k) => [...after[k].values()].filter((n) => n.startsWith('dacedu-')));
console.log(`\n${Object.entries(count).map(([k, [a, b]]) => `${k} ${a}/${a + b}`).join(' · ')}\nbefore = after: ${lost.length ? 'NO, gone: ' + lost.join(', ') : 'yes'}${left.length ? ` · left behind: ${left.join(', ')}` : ''} · ledger ${ledger}`);
if (mode === 'make' && bad) console.log('nothing was written for a unit with a wrong result');
process.exit(bad || lost.length || left.length ? 1 : 0);
