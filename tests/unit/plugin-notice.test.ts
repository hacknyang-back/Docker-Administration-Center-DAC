// Docker without Compose or Buildx (v0.4.1): the CLI only says "unknown flag: --all". DAC says what is missing and which command installs it, for the Docker that is there.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isStreamError } from '../../apps/web/src/lib/stream.ts';

const tmp = mkdtempSync(join(tmpdir(), 'dac-plugin-')); let plugins: () => Promise<any>;
const stub = (n: string, sh: string) => writeFileSync(join(tmp, n), `#!/bin/sh\n${sh}\n`, { mode: 0o755 });
/** dpkg-query -W with several names prints the ones it knows and exits 1 for the rest. */
const dpkg = (...on: string[]) => stub('dpkg-query', `printf '%s\\n' ${on.map((p) => `'${p} installed'`).join(' ')} 'docker-doc not-installed'; exit 1`);
beforeAll(async () => { Object.assign(process.env, { PATH: `${tmp}:${process.env.PATH}`, DAC_DB: ':memory:', DAC_DATA_DIR: join(tmp, 'data'), DAC_WORKSPACE: join(tmp, 'ws'), DAC_DOCKER_SOCK: join(tmp, 'none.sock') }); ({ plugins } = await import('../../apps/server/adapters/system.ts')); });
afterAll(() => rmSync(tmp, { recursive: true, force: true }));
const NONE = `case "$1 $2" in 'compose version') echo 'unknown flag: --short' >&2; exit 125;; 'buildx version') echo 'docker: unknown command: docker buildx' >&2; exit 1;; esac`;

describe('Compose and Buildx', () => {
  it('there: their versions and nothing to install', async () => {
    stub('docker', `case "$1" in compose) echo 5.1.0;; buildx) echo 'github.com/docker/buildx v0.35.0 abc';; esac`); dpkg('docker-ce');
    expect(await plugins()).toEqual({ compose: '5.1.0', buildx: 'v0.35.0', missing: null });
  });
  it("missing: the packages that belong to the Docker that is installed", async () => {
    stub('docker', NONE); dpkg('docker-ce'); expect(await plugins()).toMatchObject({ compose: null, buildx: null, missing: { names: ['Compose', 'Buildx'], cmd: 'sudo apt update && sudo apt install -y docker-compose-plugin docker-buildx-plugin' } });
    dpkg('docker.io'); expect((await plugins()).missing.cmd).toBe('sudo apt update && sudo apt install -y docker-compose-v2 docker-buildx'); // Docker's own packages would remove this Docker
    dpkg(); expect((await plugins()).missing.cmd).toBe(null); // another way of installing: no command is guessed
  });
  it('only what is missing', async () => {
    stub('docker', `case "$1" in compose) echo 5.1.0;; *) echo 'docker: unknown command: docker buildx' >&2; exit 1;; esac`); dpkg('docker.io');
    expect((await plugins()).missing).toEqual({ names: ['Buildx'], cmd: 'sudo apt update && sudo apt install -y docker-buildx' });
  });
  it('no answer is not "missing", and without Docker there is nothing to say', async () => {
    stub('docker', `echo 'error getting credentials' >&2; exit 1`); dpkg('docker-ce'); expect(await plugins()).toEqual({ compose: null, buildx: null, missing: null });
    stub('docker', 'exit 127'); expect((await plugins()).missing).toBe(null);
  });
});

it('the end of a failed action is no failed read: its error belongs to the action (v0.4.1)', () => {
  expect(isStreamError({ type: 'end', status: 'failed', error: 'container x exited (3)' })).toBe(false);
  expect(isStreamError({ error: 'Docker daemon connection lost', lost: true })).toBe(true); expect(isStreamError({ type: 'log', data: 'x' })).toBe(false); expect(isStreamError('text')).toBe(false); expect(isStreamError(null)).toBe(false);
});
