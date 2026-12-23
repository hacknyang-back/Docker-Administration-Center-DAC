import { describe, it, expect } from 'vitest';
import { findHints } from '../../apps/server/lib/topology';

const peers = [{ name: 'shop-app-1', dns: ['app', 'shop-app-1'], port: '8000' }, { name: 'shop-db-1', dns: ['db'], port: '5432' }];
const files: Record<string, [string, string][]> = {
  '/p/nginx.conf': [['/p/nginx.conf', '# proxy_pass http://db:1;\nserver {\n  location / { proxy_pass http://app:8000; }\n}\n']],
};
const read = (p: string) => files[p] ?? [];

describe('findHints', () => {
  it('finds host:port in a bind-mounted file, skipping comment lines', () => {
    const h = findHints({ name: 'shop-web-1', env: [], cmd: [], binds: ['/p/nginx.conf'] }, peers, read);
    expect(h).toEqual([{ from: 'shop-web-1', to: 'shop-app-1', host: 'app', port: '8000', via: 'file', where: '/p/nginx.conf:3', text: 'location / { proxy_pass http://app:8000; }' }]);
  });
  it('uses env keys, never values, and falls back to the exposed port', () => {
    const h = findHints({ name: 'shop-app-1', env: ['DB_HOST=db', 'DATABASE_URL=postgres://u:secret@db:5433/x'], cmd: [], binds: [] }, peers, read);
    expect(h).toEqual([{ from: 'shop-app-1', to: 'shop-db-1', host: 'db', port: '5432', via: 'env', where: 'DB_HOST', text: undefined }]);
    expect(JSON.stringify(h)).not.toContain('secret');
  });
  it('matches URLs with credentials and explicit ports', () => {
    const h = findHints({ name: 'x', env: ['DATABASE_URL=postgres://u:p@db:5433/x'], cmd: [], binds: [] }, peers, read);
    expect(h[0]).toMatchObject({ host: 'db', port: '5433', via: 'env' });
  });
  it('does not match a name inside a path or a longer word', () => {
    const h = findHints({ name: 'x', env: ['ROOT=/srv/app/static', 'MODE=dbx', 'URL=http://application:80'], cmd: ['--app-dir=/opt'], binds: [] }, peers, read);
    expect(h).toEqual([]);
  });
  it('reads command arguments and ignores itself', () => {
    expect(findHints({ name: 'x', env: [], cmd: ['worker', '--broker', 'db:5432'], binds: [] }, peers, read)[0]).toMatchObject({ host: 'db', via: 'cmd' });
    expect(findHints({ name: 'shop-app-1', env: ['SELF=app'], cmd: [], binds: [] }, peers, read)).toEqual([]);
  });
});

describe('names from an image label or a network alias are text, not a pattern', () => {
  const env = ['PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin'];
  it.each(['(', '[', 'a{2', '\\', '([\\w:/]+)+~', '(a+)+$', '.*'])('%s', (dns) => {
    const t = performance.now(); // unescaped, '([\w:/]+)+~' takes seconds here and hours on an ordinary PATH
    expect(findHints({ name: 'x', env: dns.startsWith('([') ? ['PATH=/usr/local/sbin:/usr/local'] : env, cmd: [], binds: [] }, [{ name: 'evil', dns: [dns] }], () => [])).toEqual([]);
    expect(performance.now() - t).toBeLessThan(500);
  });
  it('and are still found as they are', () => {
    expect(findHints({ name: 'x', env: ['URL=http://a+b(1):80/'], cmd: [], binds: [] }, [{ name: 'odd', dns: ['a+b(1)'] }], () => [])[0]).toMatchObject({ host: 'a+b(1)', port: '80' });
  });
});
