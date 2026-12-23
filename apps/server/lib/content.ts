// Content Service: references, glossary, learn modules, easy steps, troubleshooting, templates — all data in /content and /templates.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import YAML from 'yaml';
import { ROOT } from './store.ts';

const C = join(ROOT, 'content');
const y = (p: string) => YAML.parse(readFileSync(p, 'utf8'));

function frontMatter(text: string) {
  const m = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(text);
  return m ? { meta: YAML.parse(m[1]), body: m[2] } : { meta: {}, body: text };
}

// Content is small; re-read in dev so edits show up immediately.
const cache = new Map<string, unknown>();
const memo = <T>(k: string, f: () => T): T => { if (process.env.DAC_DEV || !cache.has(k)) cache.set(k, f()); return cache.get(k) as T; };

export const references = () => memo('refs', () => y(join(C, 'references.yaml')) as any[]);
export const glossary = () => memo('glossary', () => y(join(C, 'glossary.yaml')) as any[]);
export const troubleshooting = () => memo('ts', () => readdirSync(join(C, 'troubleshooting')).filter((f) => f.endsWith('.yaml')).sort().flatMap((f) => y(join(C, 'troubleshooting', f))) as any[]);
export const easySteps = () => memo('easy', () => readdirSync(join(C, 'easy')).filter((f) => f.endsWith('.yaml')).sort().map((f) => y(join(C, 'easy', f))) as any[]);
export const buildChecks = () => memo('checks', () => y(join(C, 'build-checks.yaml')) as any[]);
export const dockerfileInstructions = () => memo('dfi', () => y(join(C, 'dockerfile-instructions.yaml')) as any[]);
export const composeKeys = () => memo('ck', () => y(join(C, 'compose-keys.yaml')) as any[]);
export const daemonOptions = () => memo('dopts', () => y(join(C, 'daemon-options.yaml')) as any[]);

export function learnIndex() {
  return memo('learn', () => readdirSync(join(C, 'learn')).filter((f) => f.endsWith('.ko.md')).sort().map((f) => {
    const { meta } = frontMatter(readFileSync(join(C, 'learn', f), 'utf8'));
    return meta;
  }));
}
export function learnModule(id: string, lang: string) {
  if (!/^[\w-]+$/.test(id) || !/^[a-z]{2}$/.test(lang)) return null;
  const p = [join(C, 'learn', `${id}.${lang}.md`), join(C, 'learn', `${id}.ko.md`)].find(existsSync);
  if (!p) return null;
  return frontMatter(readFileSync(p, 'utf8'));
}

export const TEMPLATES = join(ROOT, 'templates');
export function templates() {
  return memo('tpl', () => readdirSync(TEMPLATES).filter((d) => existsSync(join(TEMPLATES, d, 'template.yaml'))).sort().map((d) => ({ dir: d, ...y(join(TEMPLATES, d, 'template.yaml')) })));
}
