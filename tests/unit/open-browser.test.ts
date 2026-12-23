// The browser DAC opens at the start: nothing that signs in may stand in a process argument, which every local user can read.
import { it, expect, afterAll } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const tmp = mkdtempSync(join(tmpdir(), 'dac-open-')); const args = join(tmp, 'args');
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

it('xdg-open gets a private page with a one-time code, never the token or the code itself', async () => {
  mkdirSync(join(tmp, 'bin')); writeFileSync(join(tmp, 'bin/xdg-open'), `#!/bin/sh\nprintf '%s\\n' "$@" > ${args}.tmp; mv ${args}.tmp ${args}\n`, { mode: 0o755 });
  Object.assign(process.env, { DAC_DB: ':memory:', DAC_DATA_DIR: join(tmp, 'data'), DAC_WORKSPACE: join(tmp, 'ws'), DAC_PORT: '18002', PATH: `${join(tmp, 'bin')}:${process.env.PATH}` });
  const { TOKEN } = await import('../../apps/server/lib/store.ts'); const { redeem } = await import('../../apps/server/lib/session.ts');
  (await import('../../apps/server/main.ts')).openBrowser(18002);
  for (let i = 0; i < 100 && !existsSync(args); i++) await new Promise((r) => setTimeout(r, 20));
  const shown = readFileSync(args, 'utf8').trim(), page = readFileSync(shown, 'utf8'), code = /#login=([a-f0-9]{64})/.exec(page)![1];
  expect(shown).not.toContain(TOKEN); expect(shown).not.toContain(code); expect(shown).not.toContain('login=');
  expect(statSync(shown).mode & 0o077).toBe(0); expect(page).not.toContain(TOKEN);
  expect(redeem(code)).toMatch(/^[a-f0-9]{64}$/); expect(redeem(code)).toBe(null);
});
it('the program start uses it, and hands the printed address to no other program', () => {
  const src = readFileSync(join(import.meta.dirname, '../../apps/server/main.ts'), 'utf8');
  expect(src).toMatch(/WAYLAND_DISPLAY\)\) openBrowser\(PORT\)/); expect(src).not.toMatch(/spawn\([^)]*\burl\b/);
});
