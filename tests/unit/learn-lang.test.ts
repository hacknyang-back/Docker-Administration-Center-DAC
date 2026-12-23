import { it, expect } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';

it('the language of a lesson is a language, not a path to another file', async () => {
  process.env.DAC_DB = ':memory:'; const { learnModule } = await import('../../apps/server/lib/content.ts');
  const { ROOT } = await import('../../apps/server/lib/store.ts'); const d = mkdtempSync(join(tmpdir(), 'dac-lang-')); writeFileSync(join(d, 'notes.md'), '---\nid: private\n---\nprivate\n');
  try { expect(learnModule('context', `x/../../../../${relative(ROOT, join(d, 'notes'))}`)).toBe(null); } finally { rmSync(d, { recursive: true }); }
  expect(learnModule('compose-model', 'ko')).toBeTruthy(); expect(learnModule('compose-model', 'en')).toBeTruthy();
});
