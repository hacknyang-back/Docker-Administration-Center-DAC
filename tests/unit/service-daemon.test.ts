import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { ACTIONS } from '../../packages/actions/registry.ts';
import { restartNote } from '../../apps/web/src/lib/daemon.ts';

describe('stopping Docker (v0.4.1)', () => {
  // docker.socket starts Docker again at the first request, and DAC asks every few seconds: "stopped" lasted less than a second
  it('stops docker.socket too, and shows that command', () => {
    expect(ACTIONS['service.stop'].cli({ unit: 'docker' })).toBe('sudo systemctl stop docker.socket docker');
    expect(ACTIONS['service.stop'].cli({ unit: 'containerd' })).toBe('sudo systemctl stop containerd');
    expect(ACTIONS['service.restart'].cli({ unit: 'docker' })).toBe('sudo systemctl restart docker');
  });
  it('the helper runs what is shown', () => {
    const src = readFileSync(new URL('../../privileged/dac-helper.sh', import.meta.url), 'utf8'), part = src.slice(src.indexOf('  service.start|'), src.indexOf('  apt.versions)'));
    const run = (verb: string, unit: string) => spawnSync('bash', ['-c', `set -euo pipefail; say() { echo "$ $*"; }; systemctl() { echo "RUN $*"; }\n${src.match(/^again\(\).*$/m)?.[0] ?? ''}\nACTION=service.${verb}; ARG=${unit}; case "$ACTION" in\n${part}\nesac`], { encoding: 'utf8' }).stdout;
    expect(run('stop', 'docker')).toContain('RUN stop docker.socket docker\n'); expect(run('stop', 'docker')).toContain('$ systemctl stop docker.socket docker\n');
    expect(run('stop', 'containerd')).toContain('RUN stop containerd\n'); expect(run('start', 'docker')).toContain('RUN start docker\n');
    // systemd refuses the 4th start in a minute, however good the settings are: whoever presses the button wants it started
    for (const v of ['start', 'restart']) expect(run(v, 'docker')).toMatch(new RegExp(`RUN reset-failed docker\\n[^]*RUN ${v} docker\\n`));
    const apply = src.slice(src.indexOf('  daemon.apply)'), src.indexOf('  firewall.inspect)'));
    expect(apply).toMatch(/again\n    if ! systemctl restart docker /); expect(apply.match(/again; systemctl restart docker/g)).toHaveLength(2);
  });
});

describe('what a restart does to running containers (v0.4.1)', () => {
  it('says that they go on only when live-restore is on in the running Engine and in the new file', () => {
    expect(restartNote(true, true)).toMatch(/계속 실행됩니다/);
    for (const [now, next] of [[false, true], [true, false], [false, false], [null, true], [null, false]] as const) { expect(restartNote(now, next)).not.toMatch(/계속 실행됩니다/); expect(restartNote(now, next)).toMatch(/꺼진 채로 남습니다/); }
    expect(restartNote(false, true)).toMatch(/다음 재시작부터/);
  });
});
