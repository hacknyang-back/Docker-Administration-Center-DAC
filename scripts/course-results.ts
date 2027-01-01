// The results in the course are measured, never typed: this runs every example of content/course/examples on the real Engine.
//   node scripts/course-results.ts make  [02 06]   run them and write content/course/results/<unit>.json
//   node scripts/course-results.ts check [02 06]   run them again and compare with what is saved. Values that vary (ID, PID, IP) are not compared,
//                                                  their meaning is (the process is 1 inside and another number outside)
// Everything it makes is named dacedu-…, but for the template three-tier and Easy 16, which keep their own names (tpl-3tier, dac-3tier). It stops when such a name is already there, writes down each ID it made, and removes only those.
// While it runs, do not start Easy 16, the template three-tier or another build on the same Engine: it could not tell them from its own.
// Images it built, their build cache and unnamed volumes are written down too. It pulls no large image: only unit 14 builds from a busybox of another CPU (arm64, about 2 MB) and removes it again. It opens ports on 127.0.0.1 only, and needs no root.
import { spawnSync } from 'node:child_process';
import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, hostname, networkInterfaces, release, tmpdir, userInfo } from 'node:os';
import { dirname, join } from 'node:path';
import YAML from 'yaml';
import { judge, leaks, same, type Example, type Results } from './course-lib.ts';

const C = join(import.meta.dirname, '../content/course');
const [mode, ...only] = process.argv.slice(2);
if (!['make', 'check'].includes(mode)) { console.error('usage: node scripts/course-results.ts make|check [unit …]'); process.exit(2); }
const units = readdirSync(join(C, 'examples')).map((f) => f.slice(0, -5)).filter((u) => !only.length || only.includes(u)).sort();
if (!units.length || only.some(u => !units.includes(u))) { console.error('no such unit'); process.exit(2); }

const docker = (...a: string[]) => { const r = spawnSync('docker', a, { encoding: 'utf8' }); if (r.status !== 0) throw new Error(`docker ${a.join(' ')}: ${r.stderr.trim()}`); return r.stdout.trim(); };
const lines = (s: string) => s.split('\n').filter(Boolean);
const KINDS = { container: ['ps', '-a', '--no-trunc', '--format', '{{.ID}} {{.Names}}'], network: ['network', 'ls', '--no-trunc', '--format', '{{.ID}} {{.Name}}'], volume: ['volume', 'ls', '--format', '{{.Name}} {{.Name}}'] } as const;
type Kind = keyof typeof KINDS;
const list = (k: Kind) => new Map(lines(docker(...KINDS[k])).map((l) => l.split(' ') as [string, string]));
const FIXED = ['tpl-3tier', 'dac-3tier']; // the template three-tier and Easy 16 keep their own names
let using: string[] = []; // the fixed names of the unit that runs now: a student's own Easy 16, started meanwhile, is not this run's
const mine = (name: string) => /(^|\/)dacedu-/.test(name) || using.some((f) => name.startsWith(f)); // also localhost:5000/dacedu-…
/** Tag → ID, and ID → ID for an image that has lost its tag. */
const images = () => new Map(lines(docker('images', '--no-trunc', '--format', '{{.Repository}}:{{.Tag}} {{.ID}}')).map((l) => l.split(' ')).map(([t, id]) => [t.includes('<none>') ? id : t, id] as [string, string]));
const cache = () => new Set(lines(docker('buildx', 'du', '--format', 'json')).map((l) => JSON.parse(l).ID as string));
const everything = () => ({ container: list('container'), network: list('network'), volume: list('volume'), image: new Map(lines(docker('images', '-a', '--no-trunc', '--format', '{{.ID}} {{.Repository}}:{{.Tag}}')).map((l) => [l, l])) });
const me = { user: userInfo().username, host: hostname(), home: homedir(), ips: Object.values(networkInterfaces()).flat().filter((i) => i && !i.internal && !/^(172\.(1[7-9]|2\d|3[01])\.|fe80:)/.test(i.address)).map((i) => i!.address) };

const named = (n: string) => mine(n) || FIXED.some((f) => n.startsWith(f));
const before = everything(), images0 = images(), cache0 = cache();
const taken = [...(['container', 'network', 'volume'] as const).flatMap((k) => [...before[k].values()].filter(named).map((n) => `${k} ${n}`)), ...[...images0.keys()].filter(named).map((n) => `image ${n}`)];
if (taken.length) { console.error(`NOT RUN: these names are already in use, and they may be somebody's work: ${taken.join(', ')}`); process.exit(3); }

const made = new Map<string, Kind>(); // the IDs this run made
const madeImages = new Map<string, string>(), madeCache = new Set<string>(); // tag or ID → ID
const ledger = join(mkdtempSync(join(tmpdir(), 'dac-course-')), 'made.txt'), written = new Set<string>();
const note = () => {
  const current = { container: list('container'), network: list('network'), volume: list('volume') };
  for (const k of ['container', 'network', 'volume'] as const) for (const [id, name] of current[k]) if (mine(name) && !before[k].has(id)) made.set(id, k);
  // the unnamed volumes of those containers: they stay when a container is removed without -v
  for (const [id, k] of made) if (k === 'container' && current.container.has(id)) for (const v of lines(docker('inspect', '-f', '{{range .Mounts}}{{if eq .Type "volume"}}{{println .Name}}{{end}}{{end}}', id))) if (!before.volume.has(v)) made.set(v, 'volume');
  for (const [tag, id] of images()) if (!images0.has(tag) && (mine(tag) || [...madeImages.values()].includes(tag))) madeImages.set(tag, id);
  // the ledger only grows: what was made stays readable after it is gone
  const now = [...[...made].map(([id, k]) => `${k} ${id}`), ...[...madeImages].map(([t, id]) => `image ${t} ${id}`), ...[...madeCache].map((id) => `cache ${id}`)].filter((l) => !written.has(l));
  for (const l of now) { written.add(l); appendFileSync(ledger, l + '\n'); }
};
/** What the build cache got since `was`. */
const noteCache = (was: Set<string>) => { for (const id of cache()) if (!was.has(id) && !cache0.has(id)) madeCache.add(id); note(); };
/** Containers first (with the unnamed volumes that came with them), then networks and volumes. Only what is in the ledger. */
const sweep = () => { for (const k of ['container', 'network', 'volume'] as const) { const now = list(k); for (const [id, kind] of made) if (kind === k && now.has(id)) docker(...(k === 'container' ? ['rm', '-f', '-v', id] : [k, 'rm', id])); }
  for (const [tag, id] of madeImages) if (images().get(tag) === id) docker('image', 'rm', tag);
  // a record that others are built on can only go after them
  for (let n = -1; n !== madeCache.size && madeCache.size;) { n = madeCache.size; for (const id of madeCache) { spawnSync('docker', ['buildx', 'prune', '-a', '-f', '--filter', `id=${id}`]); } const now = cache(); for (const id of madeCache) if (!now.has(id)) madeCache.delete(id); }
  made.clear(); madeImages.clear(); madeCache.clear(); };
for (const s of ['SIGINT', 'SIGTERM'] as const) process.on(s, () => { try { note(); sweep(); } finally { process.exit(130); } });

/** The files a student gets: a template (Templates → create) or the files of an Easy step, in a folder of the same name. */
const project = (name: string, cwd: string) => {
  const t = join(import.meta.dirname, '../templates', name);
  if (existsSync(t)) { cpSync(t, join(cwd, name), { recursive: true }); return; }
  const dir = join(import.meta.dirname, '../content/easy');
  for (const f of readdirSync(dir).filter((f) => f.startsWith(name))) for (const { path, content } of YAML.parse(readFileSync(join(dir, f), 'utf8')).files) { mkdirSync(dirname(join(cwd, path)), { recursive: true }); writeFileSync(join(cwd, path), content); }
};
const env = { engine: docker('version', '--format', '{{.Server.Version}}'), compose: docker('compose', 'version', '--short'), kernel: release(), cgroup: 'v' + docker('info', '--format', '{{.CgroupVersion}}'), os: docker('info', '--format', '{{.OperatingSystem}}'), arch: docker('info', '--format', '{{.Architecture}}') };
const count = { ok: [0, 0], fail: [0, 0], answer: [0, 0], module: [0, 0] };
let bad = 0;
for (const unit of units) {
  const { images, projects = [], examples } = YAML.parse(readFileSync(join(C, 'examples', unit + '.yaml'), 'utf8')) as { images: string[]; projects?: string[]; examples: Example[] };
  const text = JSON.stringify([projects, examples]); using = [];
  const fixed = FIXED.filter((f) => text.includes(f) || (f === 'dac-3tier' && projects.some((p) => p.startsWith('easy-16'))) || (f === 'tpl-3tier' && projects.includes('three-tier')));
  const busy = (['container', 'network', 'volume'] as const).flatMap((k) => [...list(k).values()].filter((n) => fixed.some((f) => n.startsWith(f))));
  if (busy.length) { console.log(`✗ ${unit}: NOT RUN: these names came into use while this ran: ${busy.join(', ')}`); bad++; continue; }
  using = fixed;
  const file = join(C, 'results', unit + '.json'), old: Results | null = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
  const digests = Object.fromEntries(images.map((i) => { const d = JSON.parse(docker('image', 'inspect', '--format', '{{json .RepoDigests}}', i)); if (!d[0]) throw new Error(`${i} has no digest: pull it first`); return [i, d[0]]; }));
  const out: Results = { unit, date: new Date().toLocaleDateString('sv-SE'), env, images: digests, examples: {} };
  if (mode === 'check' && !old) { console.log(`✗ ${unit}: no saved results`); bad++; continue; }
  const cwd = mkdtempSync(join(tmpdir(), 'dac-course-run-')), vars: Record<string, string> = {};
  for (const p of projects) project(p, cwd);
  try {
    for (const e of examples) {
      if (e.wait) spawnSync('sleep', [String(e.wait)]);
      const cmd = e.cmd.trim();
      const builds = /\b(build|compose)\b/.test(cmd) /* compose up builds too */, was = builds ? cache() : null;
      const r = spawnSync('bash', ['-c', `exec 2>&1\n${cmd}`], { cwd, encoding: 'utf8', timeout: 120_000, env: { ...process.env, LC_ALL: 'C.UTF-8', TERM: 'dumb' } });
      const text = r.stdout.replace(/\r/g, '').trimEnd(), exit = r.status ?? -1;
      if (was) noteCache(was); else note();
      const wrong = judge(e, { out: text, exit }, vars);
      for (const l of leaks(text, me)) wrong.push(`would tell who measured it: ${l === me.user ? 'the user' : l === me.host ? 'the computer' : 'a folder or an address'}`);
      if (mode === 'check' && (cmd !== old!.examples[e.id]?.cmd || e.kind !== old!.examples[e.id]?.kind)) wrong.push('command or category differs from the saved one');
      if (mode === 'check' && !same(e, old!.examples[e.id] ?? { kind: e.kind, cmd, out: '\0', exit: 0 }, text)) wrong.push('the output is not the saved one');
      out.examples[e.id] = { kind: e.kind, cmd, out: text, exit, ...(e.varies ? { varies: e.varies.map((v) => v.what) } : {}), ...(e.verifies ? { verifies: e.verifies } : {}) };
      count[e.kind][wrong.length ? 1 : 0]++; if (wrong.length) bad++;
      console.log(`${wrong.length ? '✗' : '✓'} ${e.id} (${e.kind})${wrong.map((w) => '\n    ' + w).join('')}${wrong.length ? '\n' + text.replace(/^/gm, '    | ') : ''}`);
    }
  } finally { sweep(); rmSync(cwd, { recursive: true, force: true }); }
  if (mode === 'make' && !bad) { mkdirSync(join(C, 'results'), { recursive: true }); writeFileSync(file, JSON.stringify(out, null, 1) + '\n'); }
}
const after = everything(), cacheAfter = cache();
const lost = (Object.keys(before) as (keyof typeof before)[]).flatMap((k) => [...before[k].keys()].filter((id) => !after[k].has(id)).map((id) => `${k} ${id}`));
const left = [...(['container', 'network', 'volume'] as const).flatMap((k) => [...after[k]].filter(([id]) => !before[k].has(id)).map(([, n]) => `${k} ${n}`)), ...[...images().keys()].filter((t) => !images0.has(t)).map((t) => `image ${t}`), ...[...cacheAfter].filter((id) => !cache0.has(id)).map((id) => `build cache ${id}`)];
for (const id of cache0) if (!cacheAfter.has(id)) lost.push(`build cache ${id}`);
console.log(`\n${Object.entries(count).map(([k, [a, b]]) => `${k} ${a}/${a + b}`).join(' · ')}\nbefore = after: ${lost.length ? 'NO, gone: ' + lost.join(', ') : 'yes'}${left.length ? ` · left behind: ${left.join(', ')}` : ''} · ledger ${ledger}`);
if (mode === 'make' && bad) console.log('nothing was written for a unit with a wrong result');
process.exit(bad || lost.length || left.length ? 1 : 0);
