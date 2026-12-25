// The NOPASSWD helper copy is used only when it is this DAC's helper, root-owned and not writable by others (v0.3.1, stage 2).
// Fake `sudo`; the "installed" copy lives in a temp dir and "root" is this user. A real sudo run is a real-VM check.
import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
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
