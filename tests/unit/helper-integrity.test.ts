// The NOPASSWD helper copy is used only when it is this DAC's helper, root-owned and not writable by others (v0.3.1, stage 2).
// Fake `sudo`; the "installed" copy lives in a temp dir and "root" is this user. A real sudo run is a real-VM check.
import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import os, { tmpdir, userInfo } from 'node:os';

const ROOT = join(import.meta.dirname, '../..');
const tmp = mkdtempSync(join(tmpdir(), 'dac-helper-')), bin = join(tmp, 'bin'), dest = join(tmp, 'lib/dac'), log = join(tmp, 'sudo.log');
const installed = join(dest, 'dac-helper.sh'), local = join(tmp, 'repo-helper.sh');
let P: typeof import('../../apps/server/lib/privileged.ts');
const stub = (n: string, sh: string) => { writeFileSync(join(bin, n), `#!/bin/bash\n${sh}\n`); chmodSync(join(bin, n), 0o755); };
const sudoLog = () => (existsSync(log) ? readFileSync(log, 'utf8') : '');

beforeAll(async () => {
  mkdirSync(bin); Object.assign(process.env, { PATH: `${bin}:${process.env.PATH}`, DAC_DB: ':memory:', DAC_DATA_DIR: join(tmp, 'data'), DAC_WORKSPACE: join(tmp, 'ws') });
  P = await import('../../apps/server/lib/privileged.ts');
  Object.assign(P.HELPER, { installed, local, owner: process.getuid!(), sums: join(tmp, 'SUMS') }); // between two releases the helper may differ from the list of the last one
  writeFileSync(P.HELPER.sums, `${createHash('sha256').update(readFileSync(join(ROOT, 'privileged/dac-helper.sh'))).digest('hex')}  privileged/dac-helper.sh\n`);
});
beforeEach(() => {
  rmSync(join(tmp, 'lib'), { recursive: true, force: true }); rmSync(log, { force: true }); mkdirSync(dest, { recursive: true }); chmodSync(dest, 0o755);
  for (const f of [installed, local]) { rmSync(f, { force: true }); copyFileSync(join(ROOT, 'privileged/dac-helper.sh'), f); chmodSync(f, 0o755); }
  stub('sudo', `echo "$*" >> ${log}; for a; do [ "$a" = -S ] && read -r _; done; exit 0`);
});
afterAll(() => rmSync(tmp, { recursive: true, force: true }));
const state = () => P.helperState();

describe('installed helper', () => {
  it('same file, right owner, sudo allows it → used without a password', async () => {
    expect(await state()).toMatchObject({ mode: 'installed', problem: null });
    await P.runHelper('check', undefined, undefined); expect(sudoLog()).toContain(`-n ${installed} check`);
  });
  it('not installed → password, and nothing to report', async () => { rmSync(installed); expect(await state()).toMatchObject({ mode: 'password', problem: null }); });
  it('one changed byte → never run; password asked instead', async () => {
    writeFileSync(installed, readFileSync(installed, 'utf8') + '#'); expect(await state()).toMatchObject({ mode: 'password', problem: 'different' });
    await expect(P.runHelper('service.stop', 'docker', undefined)).rejects.toMatchObject({ exitCode: 401 }); expect(sudoLog()).toBe('');
    await P.runHelper('service.stop', 'docker', 'pw'); expect(sudoLog()).not.toContain(installed); expect(sudoLog()).toContain(local);
  });
  it('writable by others (file or folder) → not used', async () => {
    chmodSync(installed, 0o757); expect((await state()).problem).toBe('unsafe'); chmodSync(installed, 0o755); expect((await state()).problem).toBe(null);
    chmodSync(dest, 0o777); expect((await state()).problem).toBe('unsafe');
  });
  it('not owned by root → not used', async () => { P.HELPER.owner = 0; try { expect((await state()).problem).toBe('unsafe'); } finally { P.HELPER.owner = process.getuid!(); } });
  it('sudo does not allow it for this user → password', async () => { stub('sudo', 'exit 1'); expect(await state()).toMatchObject({ mode: 'password', problem: 'not_allowed' }); });
});

describe("DAC's own helper file (password mode)", () => {
  it('is compared with the release list', async () => {
    expect((await state()).release).toBe(true); writeFileSync(local, readFileSync(local, 'utf8') + '#'); expect((await state()).release).toBe(false);
  });
  it('that any user could change is not run as root', async () => {
    rmSync(installed); chmodSync(local, 0o757);
    await expect(P.runHelper('check', undefined, 'pw')).rejects.toThrow(/다른 사용자/); expect(sudoLog()).toBe('');
  });
  it('and the message has the command that helps, for every place that is open (v0.4.1)', async () => {
    rmSync(installed); const dir = join(tmp, "a b'c"), helper = join(dir, 'h.sh'); mkdirSync(dir, { recursive: true }); copyFileSync(local, helper); chmodSync(helper, 0o666); chmodSync(dir, 0o777);
    P.HELPER.local = helper;
    try {
      const said = await P.runHelper('check', undefined, 'pw').then(() => '', (e: Error) => e.message), cmd = /chmod go-w .*/.exec(said)?.[0] ?? '';
      expect(said).toMatch(/docker 그룹/); expect(spawnSync('bash', ['-c', cmd]).status).toBe(0); expect(await P.changeable(helper)).toBe(null);
      const me = os.userInfo; os.userInfo = ((...a: []) => ({ ...me(...a), uid: 999_999 })) as typeof me; // of another account: no chmod can help
      try { const e = await P.runHelper('check', undefined, 'pw').then(() => '', (x: Error) => x.message); expect(e).toMatch(/다른 계정/); expect(e).not.toMatch(/chmod/); } finally { os.userInfo = me; }
    } finally { P.HELPER.local = local; rmSync(dir, { recursive: true, force: true }); }
  });
  it('a refusal says why, not only "exit 3" (v0.4.1)', async () => {
    rmSync(installed); const said = async (err: string, code: number) => { stub('sudo', `read -r _; echo '$ rm -rf x'; printf '%s\\n' ${err} >&2; exit ${code}`); return P.runHelper('uninstall.data', undefined, 'pw').then(() => '', (e: Error) => e.message); };
    expect(await said(`'docker 서비스가 실행 중입니다. 먼저 중지하세요'`, 3)).toBe('uninstall.data 실패: docker 서비스가 실행 중입니다. 먼저 중지하세요 (exit 3)');
    expect(await said(`'WARNING: x' 'E: Could not get lock'  ''`, 100)).toBe('uninstall.data 실패: E: Could not get lock (exit 100)');
    expect(await said(`'Job failed' '재시작 실패 — 백업으로 복구합니다' 'dockerd: a line of the journal'`, 4)).toMatch(/: 재시작 실패 — 백업으로 복구합니다 \(exit 4\)$/);
    expect(await said(`''`, 1)).toBe('uninstall.data 실패 (exit 1)'); expect(await said(`'proxy http://me:s3cret@host/ refused'`, 1)).not.toContain('s3cret');
  });
  it('nor one that a shared group could change, or whose folder is open', async () => {
    rmSync(installed); stub('getent', 'echo "students:x:1:"'); // the primary group is one that others are in
    chmodSync(local, 0o775); expect(await P.changeable(local)).toBe(local);
    stub('getent', `echo "${userInfo().username}:x:1:"`); expect(await P.changeable(local)).toBe(null); // Ubuntu: a group of one's own, umask 002
    stub('getent', `echo "${userInfo().username}:x:1:guest"`); expect(await P.changeable(local)).toBe(local);
    // DAC runs through `sg docker`: the group of the process is then docker, the files are still the user's own
    stub('getent', `echo "${userInfo().username}:x:1:"`); const g = process.getgid; process.getgid = () => 999_999; try { expect(await P.changeable(local)).toBe(null); } finally { process.getgid = g; }
    chmodSync(local, 0o755); expect(await P.changeable(local)).toBe(null);
    // every folder above counts: whoever may write there can put another one in its place. Not in a sticky one such as /tmp
    const deep = join(tmp, 'a/b'), helper = join(deep, 'h.sh'); mkdirSync(deep, { recursive: true }); writeFileSync(helper, ''); chmodSync(helper, 0o755); chmodSync(deep, 0o755);
    chmodSync(join(tmp, 'a'), 0o777); expect(await P.changeable(helper)).toBe(realpathSync(join(tmp, 'a'))); chmodSync(join(tmp, 'a'), 0o1777); expect(await P.changeable(helper)).toBe(null);
    const me = os.userInfo; os.userInfo = ((...a: []) => ({ ...me(...a), uid: 999_999 })) as typeof me; try { expect(await P.changeable(helper), 'a file of another account').toBe(realpathSync(helper)); } finally { os.userInfo = me; }
    chmodSync(tmp, 0o777); try { expect(await P.changeable(local)).toBe(tmp); } finally { chmodSync(tmp, 0o700); rmSync(join(bin, 'getent')); }
  });
});

describe('setup-helper.sh', () => {
  const setup = () => spawnSync('bash', [join(ROOT, 'privileged/setup-helper.sh')], { encoding: 'utf8', env: { ...process.env, SUDO_USER: 'someone' } });
  beforeAll(() => { stub('id', 'echo 0'); stub('install', `echo "$*" >> ${tmp}/install.log`); });
  afterAll(() => { rmSync(join(bin, 'id')); rmSync(join(bin, 'install')); });
  it('says "installed" only when the sudoers rule was accepted', () => {
    stub('visudo', 'exit 0'); let r = setup(); expect(r.status).toBe(0); expect(r.stdout).toContain('설치됨'); expect(readFileSync(join(tmp, 'install.log'), 'utf8')).toContain('/etc/sudoers.d/dac-helper');
    rmSync(join(tmp, 'install.log')); stub('visudo', 'exit 1'); r = setup();
    expect(r.status).not.toBe(0); expect(r.stdout).not.toContain('설치됨'); expect(readFileSync(join(tmp, 'install.log'), 'utf8')).not.toContain('/etc/sudoers.d');
  });
});

describe('install.sh (v0.4.1)', () => {
  it('takes back what a shared group may change in the DAC folder, and names the folders above that it leaves alone', () => {
    const up = join(tmp, 'work'), dac = join(up, 'dac'), sh = readFileSync(join(ROOT, 'install.sh'), 'utf8'), part = /^# --- permissions[^]*?^# --- end$/m.exec(sh)![0];
    mkdirSync(join(dac, 'privileged'), { recursive: true }); writeFileSync(join(dac, 'privileged/dac-helper.sh'), ''); writeFileSync(join(dac, 'run.sh'), '', { mode: 0o755 });
    for (const [f, m] of [[up, 0o775], [dac, 0o775], [join(dac, 'privileged'), 0o775], [join(dac, 'privileged/dac-helper.sh'), 0o775], [join(dac, 'run.sh'), 0o775]] as const) chmodSync(f, m);
    const gid = statSync(dac).gid, me = userInfo().username, run = (own: number) => { stub('id', `[ "$1" = -un ] && echo ${me} || echo ${own}`); stub('getent', `echo "${me}:x:$2:"`); return spawnSync('bash', ['-c', `set -euo pipefail; cd "$1"; say() { echo "$*"; }\n${part}`, '-', dac], { encoding: 'utf8' }); };
    let r = run(gid); expect(r.stderr).toBe(''); expect(r.status).toBe(0); expect(r.stdout).toBe(''); expect(statSync(join(dac, 'run.sh')).mode & 0o777).toBe(0o775); // a group of one's own: nothing to do
    r = run(gid + 1); expect(r.status).toBe(0); for (const f of [dac, join(dac, 'privileged'), join(dac, 'privileged/dac-helper.sh'), join(dac, 'run.sh')]) expect(statSync(f).mode & 0o022, f).toBe(0);
    expect(statSync(join(dac, 'run.sh')).mode & 0o100).toBe(0o100); expect(statSync(up).mode & 0o777).toBe(0o775); expect(r.stdout).toContain(`chmod go-w`); expect(r.stdout).toContain(up);
    rmSync(join(bin, 'id')); rmSync(join(bin, 'getent'));
  });
});
