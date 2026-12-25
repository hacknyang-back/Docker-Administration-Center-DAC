// The command DAC shows for an action is the one that runs, and pasting it does what it looks like.
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { ACTIONS, builtByDac, composeCmd, INSTALL_STEPS, projectFolder, q, runCli, runFlags, type A } from '../../packages/actions/registry.ts';
import { mask } from '../../apps/server/lib/mask.ts';

const cli = (id: string, a: A) => ACTIONS[id].cli(a);
/** The words a shell makes of a command. */
const words = (cmd: string) => execFileSync('bash', ['-c', `show() { for a in "$@"; do printf '%s\\0' "$a"; done; }\nshow ${cmd}`], { encoding: 'utf8', env: { HOME: '/h', PATH: process.env.PATH, LC_ALL: 'C.UTF-8' } }).split('\0').slice(0, -1);

describe('a value keeps its meaning and shows what is in it', () => {
  it.each(['plain', 'two words', "it's", 'say "hi"', `both ' and "`, "don't!", '$(id) `id` $HOME', "a'$(id)'b\\", '-g', '', 'back\\slash', "x='a b' \"c\""])('%j is one word', (v) => expect(words(q(v))).toEqual([v]));
  it.each([['a\u0003b', "$'a\\x03b'"], ['a\nb', "$'a\\nb'"], ['\u009b31m', "$'\\u009b31m'"], ['a\u202Eb', "$'a\\u202eb'"], ['a\u200bb', "$'a\\u200bb'"], ['\u{e0041}', "$'\\U000e0041'"], ["\x1b'\\", "$'\\x1b\\'\\\\'"]])('%j is written out', (v, shown) => {
    expect(q(v)).toBe(shown); expect(words(shown)).toEqual([v]);
  });
});

describe('what runs is what is shown', () => {
  it('text runs through a shell in the container, a list as it is', () => {
    const cmd = 'echo "x" > /data/hello.txt && cat /data/hello.txt';
    expect(words(cli('container.exec', { name: 'c', cmd })).slice(-4)).toEqual(['c', 'sh', '-c', cmd]);
    expect(words(runCli({ image: 'busybox', cmd: "echo 'a b'; sleep 1" })).slice(-4)).toEqual(['busybox', 'sh', '-c', "echo 'a b'; sleep 1"]);
    expect(runCli({ image: 'busybox', cmd: ['sleep', '3600'] })).toBe('docker container run -d busybox sleep 3600');
    expect(cli('container.exec', { name: 'c', cmd: ['ls', '-l'] })).toBe('docker container exec c ls -l');
  });
  it('project actions name their folder, project and files', () => {
    const a = { dir: 'shop', project: 'shop', file: ['/w/shop/compose.yaml', '/w/shop/b c.yaml'] };
    expect(cli('compose.down', { ...a, volumes: true })).toBe("cd ~/dac-workspace/shop && docker compose -p shop -f /w/shop/compose.yaml -f '/w/shop/b c.yaml' down --volumes");
    expect(cli('compose.config', { dir: '/srv/a b' })).toBe("cd '/srv/a b' && docker compose config --format json");
    expect(cli('compose.up', {})).toBe('docker compose up -d'); expect(composeCmd(a)).not.toContain('cd ');
    expect(cli('build.run', { dir: 'app', tag: 'x:1' })).toMatch(/^cd ~\/dac-workspace\/app && docker buildx build --load -t x:1 /); expect(cli('build.check', { dir: 'app' })).toBe('cd ~/dac-workspace/app && docker build --check .');
    expect(cli('build.run', { tag: 'x:1' })).toMatch(/^docker buildx/);
  });
  it('volume copies name a real folder and file', () => {
    expect(words(cli('volume.backup', { name: 'v1', dir: '/w s/backups' }))).toEqual(expect.arrayContaining(['v1:/data:ro', '/w s/backups:/backup', expect.stringMatching(/^\/backup\/v1-\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d-\d{3}Z\.tar\.gz$/)]));
    expect(words(cli('volume.backup', { name: 'v1' }))).toContain('/h/dac-workspace/backups:/backup');
    expect(words(cli('volume.restore', { name: 'v1', file: 'a.tar.gz', dir: '~/dac-workspace/backups' })).slice(4)).toEqual(['v1:/data', '-v', '/h/dac-workspace/backups:/backup:ro', 'busybox', 'tar', 'xzf', '/backup/a.tar.gz', '-C', '/data']);
  });
  it('an installation lists only the steps that will run', () => {
    const cmd = (id: string) => INSTALL_STEPS.find((s) => s.id === id)!.cmd;
    const s = cli('install.apt', { version: '5:29.0.0-1~x', from: 'packages', skipGroup: true });
    expect(s).toContain("'docker-ce=5:29.0.0-1~x'"); expect(s).toContain(cmd('hello')); for (const id of ['conflicts', 'keyring', 'group', 'dac']) expect(s, id).not.toContain(cmd(id));
    const all = cli('install.apt', {}); for (const x of INSTALL_STEPS) expect(all.includes(x.cmd), x.id).toBe(x.id !== 'dac');
    expect(cli('install.apt', { from: 'dac' })).toBe(cmd('dac'));
  });
  it('options that were left out of the text', () => {
    expect(cli('network.disconnect', { network: 'n', container: 'c', force: true })).toBe('docker network disconnect --force n c');
    expect(cli('network.create', { name: 'n', subnet: '10.9.0.0/24', ipRange: '10.9.0.0/28' })).toBe('docker network create --subnet 10.9.0.0/24 --ip-range 10.9.0.0/28 n');
    expect(cli('network.create', { name: 'n', gateway: '10.9.0.1' })).toBe('docker network create n'); // the server only sends it with a subnet
    expect(cli('volume.create', { name: 'v', driverOpts: { type: 'none', device: '/etc' } })).toBe('docker volume create --opt type=none --opt device=/etc v');
    expect(cli('container.restart', { name: 'c', t: 0 })).toBe('docker container restart -t 0 c'); expect(cli('container.stop', { name: 'c' })).toBe('docker container stop c');
    expect(runCli({ image: 'a', mounts: ['type=bind,src=/,dst=/h'] })).not.toContain('--mount'); // never sent to the Engine
    expect(cli('network.test', { network: 'n', kind: 'http', target: 'web' })).toContain(' http://web');
  });
  it('images DAC builds are labelled as built, lab containers as managed', () => {
    expect(cli('build.run', { tag: 'x', lab: 'build' })).toContain('--label com.hacknyang.dac.built=true --label com.hacknyang.dac.lab=build'); expect(cli('build.run', { tag: 'x' })).not.toContain('managed');
    expect(([{ 'com.hacknyang.dac.built': 'true' }, { 'com.hacknyang.dac.managed': 'true' }, {}, null] as (Record<string, string> | null)[]).map(builtByDac)).toEqual([true, true, false, false]);
    expect(cli('lab.cleanup', {}).split('\n').at(-1)).toMatch(/^# .*keeps containers/);
  });
});

it('History reads -d and --rm from the options, not from the command in the container', () => {
  expect(runFlags(runCli({ image: 'a', detach: false, rm: true }))).toEqual({ detach: false, rm: true });
  expect(runFlags(runCli({ image: 'a', detach: false, cmd: 'grep -d --rm x' }))).toEqual({ detach: false, rm: false });
  expect(runFlags(runCli({ image: 'a' }))).toEqual({ detach: true, rm: false }); expect(runFlags('docker compose up -d')).toEqual({ detach: false, rm: false });
});
it.each(["DB_PASSWORD='my secret pass' run", 'DB_PASSWORD="my secret pass" run', `echo "a"; DB_PASSWORD='my secret pass' run`, `it's; DB_PASSWORD="my secret pass" run`, "DB_PASSWORD='my secret pass'\nrun", 'DB_PASSWORD=mysecretpass run'])('a secret inside a command is still found by mask(): %j', (cmd) => {
  for (const s of [cli('container.exec', { name: 'c', cmd }), runCli({ image: 'a', cmd })]) { expect(mask(s)).not.toMatch(/secret|pass(?!word)/i); expect(mask(s)).toContain('DB_PASSWORD='); }
});
it('a folder name cannot leave its place', () => expect(words(`${projectFolder('a b;id')} x`)).toEqual(['/h/dac-workspace/a b;id', 'x']));
