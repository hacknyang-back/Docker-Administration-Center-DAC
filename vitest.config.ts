import { defineConfig } from 'vitest/config';
import { resolve } from 'node:path';

// Unit tests never touch the user's ~/.local/share/dac or ~/dac-workspace, also when a test forgets to set these itself.
const tmp = resolve(import.meta.dirname, 'node_modules/.cache/dac-unit');
export default defineConfig({ test: { include: ['tests/unit/**/*.test.ts'], env: { DAC_DB: ':memory:', DAC_DATA_DIR: `${tmp}/data`, DAC_WORKSPACE: `${tmp}/ws` } } });
