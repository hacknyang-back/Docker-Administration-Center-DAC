// Commands shown for copying: a name an image author put into a label must stay one word for the shell that gets the paste.
import { it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import { composeLogs, probeCmd, projectFolder } from '../../packages/actions/registry.ts';

const words = (cmd: string) => execFileSync('bash', ['-c', `show() { for a in "$@"; do printf '%s\\0' "$a"; done; }\nshow ${cmd}`], { encoding: 'utf8', env: { HOME: '/h', PATH: process.env.PATH } }).split('\0').slice(0, -1);
it.each(['/tmp;echo INJECTED #', '/tmp/$(echo INJECTED)', "/srv/it's here", '/a\necho INJECTED'])('label %j', (v) => {
  expect(words(projectFolder(v))).toEqual([v]);
  expect(words(composeLogs(v))[3]).toBe(v); expect(words(probeCmd('web', v, '80')).slice(-2)).toEqual([v, '80']);
});
it('ordinary names look as before', () => {
  expect(projectFolder('shop')).toBe('~/dac-workspace/shop'); expect(words(projectFolder('shop'))).toEqual(['/h/dac-workspace/shop']);
  expect(composeLogs('shop')).toBe('docker compose -p shop logs -f --tail 100');
  expect(probeCmd('shop-web-1', 'db', '3306')).toBe('docker run --rm --network container:shop-web-1 busybox nc -z -w 3 db 3306');
});
