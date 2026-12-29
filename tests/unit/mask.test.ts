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
  it('hides the whole password of an address that has an @ in it (v0.4.1)', () => {
    expect(mask('postgres://app:p@ss@db:5432/x')).toBe('postgres://app:••••••@db:5432/x');
    expect(mask('redis://:a@b@c@cache/0 next')).toBe('redis://:••••••@cache/0 next');
    expect(mask('mysql://me@corp.com:pw@x@db/x')).toBe('mysql://me@corp.com:••••••@db/x'); // a user name may have one too
    expect(mask('https://ghp_abcdefghij0123456789@x@github.com/a')).toBe('https://••••••@github.com/a');
    // the rest of a line stays, and JSON stays JSON
    expect(mask('{"url":"http://u:p@h","mail":"a@b"}')).toBe('{"url":"http://u:••••••@h","mail":"a@b"}');
    expect(JSON.parse(mask(JSON.stringify({ url: 'http://u:p@q"r@h/x', n: 1 })))).toEqual({ url: 'http://u:••••••@h/x', n: 1 });
    expect(mask('redis://:a@h1/0,redis://:b@h2/0 me@corp.com')).toBe('redis://:••••••@h1/0,redis://:••••••@h2/0 me@corp.com');
    for (const same of ['http://127.0.0.1:8080/a@b', 'ssh://git@github.com:22/x', 'npm i http://h:80/@scope/x@1', 'me@corp.com', 'http://me@host:8080/']) expect(mask(same)).toBe(same);
  });
  it('covers quoted values with spaces, URL passwords, docker auth and bearer tokens (review)', () => {
    expect(mask('MYSQL_ROOT_PASSWORD="pa ss" next')).toBe('MYSQL_ROOT_PASSWORD="••••••" next');
    expect(mask('DATABASE_URL=postgres://app:hunter2@db:5432/x')).toBe('DATABASE_URL=postgres://app:••••••@db:5432/x');
    expect(mask('{"auths":{"r:5000":{"auth":"dTpw"}}}')).toBe('{"auths":{"r:5000":{"auth":"••••••"}}}');
    expect(mask('Authorization: Bearer eyJ.abc-123')).not.toContain('eyJ');
    expect(mask('AUTHOR=kim http://example.com/a')).toBe('AUTHOR=kim http://example.com/a');
  });
});

describe('mask: more spellings (review of 2026-12-25)', () => {
  it('short names, more keys, Basic, addresses without a user or with an access token, flags', () => {
    expect(mask('SMTP_PASS=hunter2 DB_PWD=hunter2 SIGNING_KEY=hunter2 SESSION_KEY=hunter2 ENCRYPTION_KEY=hunter2')).not.toContain('hunter2');
    expect(mask('Authorization: Basic dXNlcjpodW50ZXIy')).not.toContain('dXNl');
    expect(mask('redis://:hunter2@cache:6379/0')).toBe('redis://:••••••@cache:6379/0');
    expect(mask('git clone https://ghp_0123456789abcdefABCDEF@github.com/a/b')).not.toContain('ghp_0');
    expect(mask('mysqladmin --password hunter2 ping')).toBe('mysqladmin --password •••••• ping'); expect(mask('mysqladmin --password "hun ter2" ping')).not.toContain('ter2');
  });
  it('what only looks alike stays readable', () => {
    for (const s of ['TESTS_PASSED=12', 'BYPASS=1', 'COMPASS=north', 'PWD=/srv', 'docker login --password-stdin', 'http://example.com:8080/a@b', 'http://user@example.com/', 'KEYBOARD=us', 'Authorization: none']) expect(mask(s)).toBe(s);
  });
});

describe('values DAC passed on', () => {
  it('are hidden wherever a program prints them, also when they arrive in pieces', async () => {
    const { hideValues } = await import('../../apps/server/lib/mask.ts'); let seen = ''; const h = hideValues(['hunter2-long', 'dev'], (s) => (seen += s));
    for (const s of ['#6 RUN echo "dev-hun', 'ter2-lo', 'ng" | md5sum\n', 'hunter', ' is no secret\nhunt']) h.log(s, 'out');
    expect(seen).toBe('#6 RUN echo "dev-••••••" | md5sum\nhunter is no secret\n'); h.end(); expect(seen).toMatch(/\nhunt$/); expect(h.text('failed: hunter2-long')).toBe('failed: ••••••');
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
