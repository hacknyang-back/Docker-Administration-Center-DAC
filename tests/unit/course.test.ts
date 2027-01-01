// The course (정규 과정): 17 units over the 39 modules and 20 Easy steps, and results that came from a real Engine. Runs without Docker.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import YAML from 'yaml';
import { SCENES } from '../../packages/visual/scenes/index';
import { judge, leaks, removesItsOwn, same, type Example, type Saved } from '../../scripts/course-lib.ts';
import { commands } from '../../apps/web/src/lib/commands.ts';
process.env.DAC_DB = ':memory:';
const { course, courseUnit, easySteps, learnIndex, references, troubleshooting } = await import('../../apps/server/lib/content.ts');

const C = join(import.meta.dirname, '../../content/course');
const ids = (xs: any[]) => xs.map((x) => x.id);
const examples = (no: string) => YAML.parse(readFileSync(join(C, 'examples', `${no}.yaml`), 'utf8')) as { images: string[]; examples: Example[] };
const ready = course().units.filter((u: any) => u.ready).map((u: any) => u.no) as string[];
/** Every value under a key named `runs`, `ok`, `stuck`, `cleanup` names an example, and so do the three of a fault. */
const used = (v: any, out: string[] = []): string[] => {
  if (Array.isArray(v)) v.forEach((x) => used(x, out));
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { if (['ok', 'stuck', 'cleanup'].includes(k)) out.push(x as string); else if (k === 'faults') { used({ runs: (x as any).setup }, out); (x as any).rows.forEach((f: any) => out.push(...[f.sign, f.look, f.fixed].filter(Boolean))); } else if (k === 'does') continue; else if (k === 'runs') (x as any[]).forEach((r) => out.push(r.id)); else used(x, out); }
  return out;
};

/** Every [part of a command, what it does] of a unit. */
const parts = (v: any): [string, string][] => Array.isArray(v) ? v.flatMap(parts) : v && typeof v === 'object' ? Object.entries<any>(v).flatMap(([k, x]) => (k === 'parts' ? x : parts(x))) : [];

describe('the outline', () => {
  const c = course();
  it('has the 17 units in order, in three parts', () => {
    expect(c.units.map((u: any) => u.no)).toEqual(Array.from({ length: 17 }, (_, i) => String(i + 1).padStart(2, '0')));
    expect([1, 2, 3].map((p) => c.units.filter((u: any) => u.part === p).length)).toEqual([4, 6, 7]);
  });
  it('leads to every module and to every Easy step, and to none that does not exist', () => {
    expect([...new Set(c.units.flatMap((u: any) => u.modules))].sort()).toEqual(ids(learnIndex() as any[]).sort());
    expect(ids(learnIndex() as any[])).toHaveLength(39);
    expect([...new Set(c.units.flatMap((u: any) => u.easy))].sort()).toEqual(ids(easySteps()).sort());
  });
  it('says a unit is ready only when its page is there', () => {
    expect(ready).toEqual(expect.arrayContaining(['02', '06']));
    expect(readdirSync(join(C, 'units')).sort()).toEqual(ready.map((n) => n + '.yaml'));
    for (const no of [...course().units.filter((u) => !u.ready).map((u) => u.no), '99']) expect(courseUnit(no), no).toBe(null);
  });
  it('the number of a unit is a number, not a path', () => { for (const no of ['../units/02', '02/../06', '2', '', '02.yaml']) expect(courseUnit(no), no).toBe(null); });
});

describe.each(ready)('unit %s', (no) => {
  const u = courseUnit(no)!, ex = examples(no);
  it('has every part of a unit', () => {
    for (const k of ['goal', 'what', 'scene', 'sections', 'screens', 'mistake', 'extras', 'refs', 'cleanup']) expect(u.unit[k], k).toBeTruthy();
    expect(u.unit.try).toHaveLength(2); expect(u.unit.try.filter((t: any) => t.interview)).toHaveLength(1);
    expect(SCENES[u.unit.scene]).toBeTruthy();
  });
  it('shows only results that were measured, and shows every one that was meant to be shown', () => {
    const shown = used(u.unit);
    expect(shown.filter((x) => !u.results.examples[x])).toEqual([]);
    expect(ex.examples.filter((e) => e.kind !== 'module' && !shown.includes(e.id)).map((e) => e.id)).toEqual([]);
    expect(Object.values(u.results.examples).filter((r: any) => r.kind === 'module')).toEqual([]); // the checks of modules are not sent to the page
  });
  it('the results are those of the commands in the examples', () => {
    const saved = JSON.parse(readFileSync(join(C, 'results', `${no}.json`), 'utf8'));
    expect(Object.keys(saved.examples)).toEqual(ids(ex.examples));
    for (const e of ex.examples) { const r = saved.examples[e.id]; expect(r.cmd, e.id).toBe(e.cmd.trim()); expect(r.exit, e.id).toBe(e.exit ?? 0); }
    for (const k of ['engine', 'compose', 'kernel', 'cgroup', 'os']) expect(saved.env[k], k).toBeTruthy();
    expect(saved.date).toMatch(/^\d{4}-\d\d-\d\d$/);
    for (const i of ex.images) expect(saved.images[i], i).toMatch(/@sha256:[0-9a-f]{64}$/);
  });
  it('commands stay on this computer and on names of their own', () => {
    for (const e of ex.examples) {
      expect(e.cmd, e.id).not.toMatch(/\bsudo\b|\bprune\b|systemctl|daemon\.json|--privileged/);
      // reading the socket is fine; handing it to a container is not
      expect(e.cmd, e.id).not.toMatch(/(-v|--volume|--mount|source=|src=)\S*[ =]?\S*docker\.sock/);
      for (const m of e.cmd.matchAll(/--name[= ](\S+)/g)) expect(m[1], e.id).toMatch(/^dacedu-/);
      for (const m of e.cmd.matchAll(/(?:^|\s)(?:-p|--publish)[= ](\S*:\S+)/g)) expect(m[1], e.id).toMatch(/^127\.0\.0\.1:/);
    }
  });
  it('what is made is written down before it is removed: never both in one example', () => {
    for (const e of ex.examples) expect(removesItsOwn(e.cmd), e.id).toBe(false);
  });
  it('every command and option is explained, here or in an earlier unit', () => {
    const told = ready.filter((n) => n <= no).flatMap((n) => parts(courseUnit(n)!.unit)); for (const [k, v] of told) { expect(k).toBeTruthy(); expect(v, k).toBeTruthy(); }
    const flags = (c: string) => [...` ${c}`.matchAll(/(?<=\s)(--[a-z][\w-]*|-[a-zA-Z]\w*)/g)].map((m) => m[1]);
    const words = new Set(told.flatMap(([k]) => flags(k))), starts = told.map(([k]) => k), missing = new Set<string>();
    for (const e of ex.examples) if (e.kind !== 'module') {
      for (const m of e.cmd.matchAll(/\bdocker ((?:network |container |image |volume )?[a-z]+)/g)) if (!starts.some((k) => k === `docker ${m[1]}` || k.startsWith(`docker ${m[1]} `))) missing.add(`docker ${m[1]}`);
      for (const f of flags(e.cmd)) if (!words.has(f)) missing.add(f);
    }
    expect([...missing]).toEqual([]);
  });
  it('every command that is shown says in one line what it does', () => {
    for (const e of ex.examples) if (e.kind !== 'module') {
      const does = [u.unit.does?.[e.id] ?? []].flat() as string[];
      expect(does.length, `${e.id}: a line for each command`).toBe(commands(e.cmd.trim()).length);
      for (const d of does) { expect(d, e.id).toMatch(/다\.$/); expect(d.length, d).toBeLessThanOrEqual(60); }
    }
    expect(Object.keys(u.unit.does).filter((k) => !ex.examples.some((e) => e.id === k))).toEqual([]);
  });
  it('a step says first what it means, then why it is stuck', () => { for (const r of u.unit.steps?.rows ?? []) { expect(r.means, r.name).toMatch(/다\.$/); expect(r.say, r.name).toBeTruthy(); } });
  it('a fault is told from what is seen to what proves it, and only then how it is mended', () => {
    for (const f of u.unit.faults?.rows ?? []) {
      expect(Object.keys(f).filter((k) => k !== 'to' && k !== 'fixed'), f.name).toEqual(['name', 'sign', 'look', 'why', 'fix']);
      expect(f.why, f.name).toMatch(/다\.$/); expect(f.fix, f.name).toMatch(/다\.$/);
      if (f.to) expect(ids(troubleshooting() as any[]), f.name).toContain(f.to);
    }
  });
  it('links lead somewhere', () => {
    const refs = ids(references());
    expect(u.unit.refs.filter((r: string) => !refs.includes(r))).toEqual([]);
    const entry = course().units.find(x => x.no === no)!;
    expect(u.related.refs).toEqual(references().filter(x => u.unit.refs.includes(x.id)).map(({ id, title, url }) => ({ id, title, url })));
    for (const [links, all, expected] of [[u.related.mods, learnIndex(), entry.modules], [u.related.easy, easySteps(), entry.easy]]) {
      expect(links).toEqual(all.filter((x: any) => expected.includes(x.id)).map(({ id, title }: any) => ({ id, title })));
    }
    for (const s of u.unit.screens) { expect(Object.keys(s).sort(), s.to).toEqual(['label', 'see', 'to']); expect(s.see, s.to).toMatch(/\.$/); }
    expect((JSON.stringify(u.unit).match(/\*\*[^*]+\*\*|`[^`]+`/g) ?? []).filter((m) => m[0] === '*' && m.includes('`')), 'code inside bold is not drawn').toEqual([]);
    const facts = (v: any): any[] => Array.isArray(v) ? v.flatMap(facts) : v && typeof v === 'object' ? Object.entries<any>(v).flatMap(([k, x]) => (k === 'facts' ? [x] : facts(x))) : [];
    for (const f of facts(u.unit)) for (const [k] of f.rows) expect(k, 'the first column is plain text').not.toMatch(/[`*]/);
    expect(JSON.stringify(u.unit), 'an address comes from references.yaml, not from the text').not.toMatch(/https?:\/\/[a-z][\w-]*\.[a-z]/);
    const links = (v: any): string[] => Array.isArray(v) ? v.flatMap(links) : v && typeof v === 'object' ? Object.entries<any>(v).flatMap(([k, x]) => (k === 'link' ? [x] : links(x))) : []; for (const l of links(u.unit)) expect(ids(u.related.refs)).toContain(l);
    expect(u.unit.goal, 'the goal is plain text').not.toMatch(/[`*]/);
    for (const s of u.unit.screens) expect(existsSync(join(import.meta.dirname, '../../apps/web/src/pages', ({ containers: 'Containers', networks: 'Networks', engine: 'Engine', monitoring: 'Monitoring', architecture: 'Architecture', volumes: 'Volumes', images: 'Images', compose: 'Compose', install: 'Install', dashboard: 'Dashboard', build: 'Build', dockerfile: 'DockerfileStudio', registry: 'Registry', terminal: 'Terminal', templates: 'Templates', troubleshooting: 'Troubleshooting', trust: 'Trust' } as any)[s.to.split('/')[0]] + '.tsx')), s.to).toBe(true);
  });
});

it('unit 17 says at each step when it is finished, and gathers the interview questions', () => {
  const u = courseUnit('17')?.unit; expect(u).toBeTruthy();
  for (const b of u.sections) { expect(b.done, b.title).toMatch(/다\.$/); expect(b.task, b.title).toMatch(/다\.$/); }
  expect(u.interview.groups.map((g: any) => [g.name, g.rows.length])).toEqual([['기초', 5], ['중급', 7], ['운영', 5]]);
  for (const r of u.interview.groups.flatMap((g: any) => g.rows)) { expect(r.q).toMatch(/\?$/); expect(r.a, r.q).toMatch(/다\.$/); expect(ready, r.q).toContain(r.unit); }
});

it('unit 14 has the fourteen faults', () => {
  expect(courseUnit('14')?.unit.faults.rows.map((f: any) => f.name)).toEqual(['Engine에 닿지 않음', '권한이 없음', '켜자마자 끝남', '포트가 겹침', '이름을 못 찾음', '연결이 안 됨', '환경 변수가 없음', '뒤의 서비스가 멈춤', '헬스체크가 실패함', '빌드가 실패함', '볼륨에 쓰지 못함', '메모리가 모자람', 'CPU 종류가 다름', '고쳤는데 그대로임']);
});

it('a module says "실측" with a date only when an example checked it', () => {
  const by: Record<string, string> = {};
  for (const no of ready) for (const [, r] of Object.entries<any>(JSON.parse(readFileSync(join(C, 'results', `${no}.json`), 'utf8')).examples)) for (const m of r.verifies ?? []) by[m] = '';
  expect((learnIndex() as any[]).filter((m) => m.verified?.runtime).map((m) => m.id).sort()).toEqual(Object.keys(by).sort());
  for (const m of learnIndex() as any[]) if (m.verified?.runtime) expect(m.verified.runtime).toMatch(/^\d{4}-\d\d-\d\d$/);
});

it('a block of commands is taken apart into its commands', () => {
  expect(commands('a\nb')).toEqual([['a'], ['b']]);
  expect(commands("docker info --format '\na | b\nc'\nls")).toEqual([["docker info --format '", 'a | b', "c'"], ['ls']]);
  expect(commands("# don't stop\nls")).toEqual([["# don't stop"], ['ls']]);
  expect(commands('echo "it\'s"\nls')).toEqual([['echo "it\'s"'], ['ls']]);
  expect(commands('sh -c "\n  a\n"\nls')).toEqual([['sh -c "', '  a', '"'], ['ls']]);
  expect(commands('docker run \\\nx\nls')).toEqual([['docker run \\', 'x'], ['ls']]);
  expect(commands('for x in 1; do\n  echo $x\ndone\nls')).toEqual([['for x in 1; do', '  echo $x', 'done'], ['ls']]);
  expect(commands("cat > f <<'EOF'\nFROM busybox\nRUN x\nEOF\nls")).toEqual([["cat > f <<'EOF'", 'FROM busybox', 'RUN x', 'EOF'], ['ls']]);
});

it('an example that makes a thing and removes it is found, a container that goes by itself is not', () => {
  expect(removesItsOwn('docker run -d --name dacedu-a busybox\ndocker rm -f dacedu-a')).toBe(true);
  expect(removesItsOwn('docker compose up -d\ndocker compose down')).toBe(true);
  expect(removesItsOwn('docker compose --progress quiet up -d\ndocker compose --progress quiet down -v')).toBe(true);
  expect(removesItsOwn('docker volume create dacedu-v; docker volume rm dacedu-v')).toBe(true);
  expect(removesItsOwn('docker build -t dacedu-a .\ndocker rmi dacedu-a')).toBe(true);
  expect(removesItsOwn('docker rm -f dacedu-a\ndocker run -d --name dacedu-a busybox')).toBe(false);
  expect(removesItsOwn('docker run --rm busybox true\ndocker rm -f dacedu-a')).toBe(false);
});

describe('judging a result', () => {
  const ex = (o: Partial<Example>): Example => ({ id: 'x', kind: 'ok', cmd: 'true', ...o });
  const vars = () => ({}) as Record<string, string>;
  it('the exit code must be the expected one, also for a failure', () => {
    expect(judge(ex({}), { out: '', exit: 0 }, vars())).toEqual([]);
    expect(judge(ex({ exit: 1 }), { out: '', exit: 0 }, vars())).toHaveLength(1);
    expect(judge(ex({ kind: 'fail', exit: 1 }), { out: '', exit: 1 }, vars())).toEqual([]);
    // measured to end in one of two ways: both are named, any third is wrong
    const two = ex({ kind: 'fail', exit: 56, orExit: 52 });
    expect(judge(two, { out: '', exit: 56 }, vars())).toEqual([]);
    expect(judge(two, { out: '', exit: 52 }, vars())).toEqual([]);
    expect(judge(two, { out: '', exit: 0 }, vars())).toHaveLength(1);
  });
  it('text that must be there, text that must not', () => {
    expect(judge(ex({ expect: ['^PID 1$'] }), { out: 'a\nPID 1\n', exit: 0 }, vars())).toEqual([]);
    expect(judge(ex({ expect: ['refused'] }), { out: 'open', exit: 0 }, vars())).toHaveLength(1);
    expect(judge(ex({ reject: ['refused'] }), { out: 'refused', exit: 0 }, vars())).toHaveLength(1);
  });
  it('values are kept and compared across examples: the same process, another number', () => {
    const v = vars();
    expect(judge(ex({ save: { inside: '^ +(\\d+) root' } }), { out: '    1 root sleep', exit: 0 }, v)).toEqual([]);
    expect(judge(ex({ save: { outside: '(\\d+)' }, differ: [['inside', 'outside']] }), { out: '4821', exit: 0 }, v)).toEqual([]);
    expect(judge(ex({ equal: [['inside', 'outside']] }), { out: '', exit: 0 }, v)).toHaveLength(1);
    expect(judge(ex({ save: { gone: 'nothing(x)' } }), { out: '', exit: 0 }, v)).toHaveLength(1);
    expect(judge(ex({ equal: [['inside', 'never saved']] }), { out: '', exit: 0 }, v)).toHaveLength(1);
  });
});

describe('comparing with the saved result', () => {
  const saved = (out: string): Saved => ({ kind: 'ok', cmd: 'c', out, exit: 0 });
  it('is exact when nothing may vary', () => { const e: Example = { id: 'x', kind: 'ok', cmd: 'c' }; expect(same(e, saved('a'), 'a')).toBe(true); expect(same(e, saved('a'), 'b')).toBe(false); });
  it('lines may come in another order where the example says so, and only there', () => {
    const e: Example = { id: 'x', kind: 'ok', cmd: 'c' }, saved: Saved = { kind: 'ok', cmd: 'c', out: 'a\nb', exit: 0 };
    expect(same(e, saved, 'b\na')).toBe(false);
    const any = { ...e, varies: [{ what: '줄의 순서', order: true as const }] };
    expect(same(any, saved, 'b\na')).toBe(true); expect(same(any, saved, 'b\nb')).toBe(false);
  });
  it('leaves out only the parts that are said to vary', () => {
    const e: Example = { id: 'x', kind: 'ok', cmd: 'c', varies: [{ what: 'IP', re: '\\d+\\.\\d+\\.\\d+\\.\\d+' }] };
    expect(same(e, saved('web 172.18.0.2 open'), 'web 172.19.0.5 open')).toBe(true);
    expect(same(e, saved('web 172.18.0.2 open'), 'web 172.19.0.5 refused')).toBe(false);
  });
});

it('a result with the name of the user, of the computer or its address is not kept', () => {
  const me = { user: 'kim', host: 'kim-vm', home: '/home/kim', ips: ['192.168.7.9'] };
  expect(leaks('root sleep 3600\n172.18.0.2', me)).toEqual([]);
  expect(leaks('kim 1234 bash', me)).toHaveLength(1); expect(leaks('via 192.168.7.9', me)).toHaveLength(1); expect(leaks('/home/kim/x', me).length).toBeGreaterThan(0); expect(leaks('kimchi', me)).toEqual([]);
});

it('preserves read-before-denial order in a single container stream for the read-only mount', () => {
  const e = examples('07').examples.find(x => x.id === 'ro')!;
  const saved = courseUnit('07')!.results.examples.ro;
  expect(e.cmd).toContain("sh -c 'exec 2>&1; cat /named/note; echo 고침 > /named/note'");
  expect(saved.exit).toBe(1);
  expect(saved.out.split('\n')).toEqual(['소중한 자료', expect.stringMatching(/Read-only file system$/)]);
  expect(same(e, saved, saved.out.split('\n').reverse().join('\n'))).toBe(false);
  expect(judge(e, { ...saved, out: saved.out.replace('Read-only file system', 'No such file or directory') }, {})).not.toEqual([]);
});

it('checks both named Dockerfile warnings and their source lines without matching progress frames', () => {
  const e = examples('08').examples.find(x => x.id === 'check')!;
  const saved = courseUnit('08')!.results.examples.check;
  expect(e.cmd).toContain('docker build --check --progress=quiet');
  expect(saved.out).not.toContain('transferring context');
  expect(saved.exit).toBe(1);
  for (const token of ['WARNING: JSONArgsRecommended', 'WARNING: SecretsUsedInArgOrEnv', 'Dockerfile.bad:2', 'Dockerfile.bad:3', '2 warnings']) {
    expect(judge(e, { ...saved, out: saved.out.replace(token, 'other') }, {}), token).not.toEqual([]);
  }
});

it('checks the outside byte count, exit and OOM event independently for the swap exercise', () => {
  const e = examples('13').examples.find(x => x.id === 'swap')!;
  const saved = courseUnit('13')!.results.examples.swap;
  expect(e.cmd).toContain('busybox tail | wc -c');
  expect(e.cmd).not.toContain('2> /dev/null');
  for (const [token, replacement] of [['스왑 없이: 0', ''], ['스왑 없이: 0', '스왑 없이: 1'], ['허용 종료: 0', '허용 종료: 1'], ['금지 종료: 137', '금지 종료: 0'], ['oom', 'die'], ['16777216', '33554432']]) {
    expect(judge(e, { ...saved, out: saved.out.replace(token, replacement) }, {}), token).not.toEqual([]);
  }
});

it('checks all 281 stored observations against the same rules as the Engine run, in order', () => {
  const counts = { ok: 0, fail: 0, answer: 0, module: 0 };
  for (const no of ready) {
    const vars: Record<string, string> = {};
    const saved = JSON.parse(readFileSync(join(C, 'results', no + '.json'), 'utf8'));
    expect(saved.unit).toBe(no);
    for (const e of examples(no).examples) {
      const r = saved.examples[e.id], name = no + '/' + e.id;
      expect(r.kind, name).toBe(e.kind);
      expect(r.varies, name).toEqual(e.varies?.map(v => v.what));
      expect(r.verifies, name).toEqual(e.verifies);
      expect(judge(e, r, vars), name).toEqual([]);
      counts[e.kind]++;
    }
  }
  expect(counts).toEqual({ ok: 226, fail: 29, answer: 17, module: 9 });
});

describe.each(ready)('comparison in unit %s', (no) => {
  it('uses displayed commands in recorded order, with a DAC destination and a separate explanation', () => {
    const u = courseUnit(no)!.unit, study = u.study;
    expect(study).toBeDefined();
    const shown = used(u), order = ids(examples(no).examples);
    expect(study.path.length).toBeGreaterThanOrEqual(2);
    let last = -1;
    for (const [id, label] of study.path) {
      expect(shown).toContain(id);
      expect(order.indexOf(id)).toBeGreaterThan(last);
      expect(label).toBeTruthy();
      last = order.indexOf(id);
    }
    expect(u.screens.map((s: any) => s.to)).toContain(study.to);
    for (const k of ['predict', 'explain']) expect(study[k], k).toMatch(/\?$/);
    for (const k of ['observe', 'recover', 'coach']) expect(study[k], k).toMatch(/다\.$/);
  });
});

it('classroom instructions include the prerequisites of the actual commands', () => {
  const unit = (n: string) => courseUnit(n)!.unit;
  expect(unit('10').screens.find((x: any) => x.to === 'registry').see).toContain('15000');
  expect(used(unit('11')).indexOf('env')).toBeLessThan(used(unit('11')).indexOf('hash'));
  expect(used(unit('11')).indexOf('stop')).toBeLessThan(used(unit('11')).indexOf('order'));
  expect(unit('12').try[0].a).toContain('6-ops.yaml');
  expect(unit('14').faults.rows[1].why).toContain('locked.sock');
  expect(unit('14').try[0].q).toContain('dacedu-stay');
});

it('preserves each original command inside a Bash subshell, including heredocs and exit', async () => {
  const { spawnSync } = await import('node:child_process');
  const { lessonShell } = await import('../../apps/web/src/lib/commands.ts');
  for (const no of ready) for (const e of examples(no).examples) {
    const cmd = e.cmd.trim(), wrapped = lessonShell(cmd);
    if (/(^|; *)cd |^export |exit \$\{PIPESTATUS/m.test(cmd)) expect(wrapped, e.id).not.toBeNull();
    if (wrapped) {
      expect(wrapped).toBe('(\n' + cmd + '\n)');
      expect(spawnSync('bash', ['-nc', wrapped], { timeout: 2000 }).status, no + '/' + e.id).toBe(0);
    }
  }
  const sample = lessonShell('cd /; export DAC_LESSON=changed; exit 4');
  const r = spawnSync('bash', ['-c', 'DAC_LESSON=start; dir=$PWD\n' + sample + '\n[ "$?" = 4 ] && [ "$dir" = "$PWD" ] && [ "$DAC_LESSON" = start ]']);
  expect(r.status).toBe(0);
});
