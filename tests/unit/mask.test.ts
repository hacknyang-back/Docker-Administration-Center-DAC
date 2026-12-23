import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { ACTIONS } from '../../packages/actions/registry.ts';

let mask: (s: string) => string;
const tmp = mkdtempSync(join(tmpdir(), 'dac-mask-')); // no real Engine, data folder or workspace is touched
afterAll(() => rmSync(tmp, { recursive: true, force: true }));
beforeAll(async () => { Object.assign(process.env, { DAC_DB: ':memory:', DAC_DATA_DIR: join(tmp, 'data'), DAC_WORKSPACE: join(tmp, 'ws'), DAC_DOCKER_SOCK: join(tmp, 'none.sock'), DOCKER_CONFIG: tmp }); ({ mask } = await import('../../apps/server/lib/jobs.ts')); });

describe('mask', () => {
  it('hides env-style, JSON-key and flag secrets', () => {
    expect(mask('MYSQL_ROOT_PASSWORD=s3cret ok')).toBe('MYSQL_ROOT_PASSWORD=•••••• ok');
    expect(mask('{"user":"u","token":"abc123","x":1}')).toBe('{"user":"u","token":"••••••","x":1}');
    expect(mask('password: hunter2')).toBe('password: ••••••');
    expect(mask('docker ps')).toBe('docker ps');
  });
  it('covers *_KEY names and any letter case (functional audit)', () => {
    expect(mask('-e API_KEY=k-123 -e Db_Password=mixed -e AWS_SECRET_ACCESS_KEY=x')).toBe('-e API_KEY=•••••• -e Db_Password=•••••• -e AWS_SECRET_ACCESS_KEY=••••••');
    expect(mask('{"env":{"apiKey":"abc"}}')).toBe('{"env":{"apiKey":"••••••"}}');
    expect(mask('MONKEY=banana KEYBOARD=us')).toBe('MONKEY=banana KEYBOARD=us');
  });
  it('covers quoted values with spaces, URL passwords, docker auth and bearer tokens (review)', () => {
    expect(mask('MYSQL_ROOT_PASSWORD="pa ss" next')).toBe('MYSQL_ROOT_PASSWORD="••••••" next');
    expect(mask('DATABASE_URL=postgres://app:hunter2@db:5432/x')).toBe('DATABASE_URL=postgres://app:••••••@db:5432/x');
    expect(mask('{"auths":{"r:5000":{"auth":"dTpw"}}}')).toBe('{"auths":{"r:5000":{"auth":"••••••"}}}');
    expect(mask('Authorization: Bearer eyJ.abc-123')).not.toContain('eyJ');
    expect(mask('AUTHOR=kim http://example.com/a')).toBe('AUTHOR=kim http://example.com/a');
  });
});

describe('History of an action with secrets in its arguments', () => {
  it.each([['DB_PASSWORD', 'my secret pass'], ['DB_PASSWORD', 'abc,defgh'], ['DB_PASSWORD', 'a"bcdef'], ['DB_PASSWORD', "it's-hidden"], ['MYSQL_PWD', 'hunter2-long'], ['SSH_PASSPHRASE', 'line one\nline two']])('%s=%j leaves no part behind', async (key, value) => {
    const { execute } = await import('../../apps/server/actions.ts'); const { listJobs, getJob, cancelJob } = await import('../../apps/server/lib/jobs.ts');
    for (const [id, args] of [['container.run', { image: 'busybox', env: { [key]: value, MODE: 'dev' } }], ['build.run', { dir: '.', tag: 't', buildArgs: { [key]: value } }]] as const) {
      await execute(id, args).catch(() => {}); // no Engine here: the record is written before the action runs
      const row: any = getJob((listJobs(1, id)[0] as any).id); cancelJob(row.id); const text = `${row.cli}\n${JSON.stringify(row.args)}\n${row.args}`;
      for (const part of value.split(/[\s,"']+/).filter((x) => x.length > 1)) expect(text, id).not.toContain(part);
      expect(text).toContain(key);
    }
    expect(ACTIONS['container.run'].cli({ image: 'busybox', env: { PWD: '/srv', MODE: 'dev' } })).toContain('PWD=/srv');
  });
  it('other names that only look alike stay readable', () => { expect(mask('PWD=/srv OLDPWD=/tmp PASSAGE=x')).toBe('PWD=/srv OLDPWD=/tmp PASSAGE=x'); });
});
