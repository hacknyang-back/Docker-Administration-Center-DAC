// The frame (HSF 1.3.0) around DAC's pages: the copy is the released one, the menu holds every page, and what people had saved still opens a screen.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import * as HN from '../../apps/web/public/hn/dist/hn-foundation.esm.js';
import { badgesOf, MENU, navOf, needsDocker, PAGE_IDS, shapes } from '../../apps/web/src/lib/nav.ts';
import { keepFolded, LOOK } from '../../apps/web/src/lib/look.ts';
import { LOOKS, PAIRS, ratio, tokens } from '../../scripts/contrast.ts';

const web = resolve(import.meta.dirname, '../../apps/web'), hn = join(web, 'public/hn'), read = (f: string) => readFileSync(join(web, f), 'utf8');
describe('shared foundation', () => {
  it('the vendored copy is the released one, file by file', () => {
    const lock = JSON.parse(read('public/hn/hn-foundation.lock.json')); expect([lock.version, lock.commit]).toEqual(['1.3.0', '750bc0de5e115c7e5000efde52b4ac99fc3c22e4']);
    const files = readdirSync(hn, { recursive: true }).map(String).filter((f) => statSync(join(hn, f)).isFile() && f !== 'hn-foundation.lock.json').sort(); expect(files).toEqual(Object.keys(lock.files).sort());
    for (const f of files) expect(createHash('sha256').update(readFileSync(join(hn, f))).digest('hex'), f).toBe(lock.files[f]);
  });
  it.each(LOOKS)('$name: every pair of colours can be read', (look) => { const get = tokens(look); expect(PAIRS.filter(([, fg, bg, min]) => ratio(get(fg), get(bg)) < min).map(([name]) => name)).toEqual([]); });
  it('no style uses a colour or size that is not defined', () => {
    const css = read('src/styles.css'), all = css + read('src/dac.brand.css') + read('public/hn/dist/hn-foundation.css'), pages = readdirSync(join(web, 'src'), { recursive: true }).map(String).filter((f) => f.endsWith('.tsx')).map((f) => read(`src/${f}`)).join('\n');
    const known = new Set([...all.matchAll(/(--[\w-]+)\s*:/g), ...pages.matchAll(/\['(--[\w-]+)'/g)].map((m) => m[1])); const used = (text: string) => [...new Set([...text.matchAll(/var\((--[\w-]+)/g)].map((m) => m[1]))].filter((x) => !known.has(x));
    // a skin brings names of its own: only rules for that skin may use them
    const rules = css.split('}').map((r) => ({ r, skin: /\[data-skin='(\w+)'\]/.exec(r)?.[1] })), brings = (skin: string) => read(`public/hn/dist/skins/${skin}.css`);
    expect([...used(pages), ...rules.flatMap(({ r, skin }) => used(r).filter((x) => !skin || !brings(skin).includes(`${x}:`)))]).toEqual([]);
  });
});

describe('menu', () => {
  const words = (k: string) => new RegExp(`'${k.replace('.', '\\.')}': '([^']+)'`).exec(read('src/lib/i18n.ts'))?.[1] ?? '';
  it('is one the frame accepts, with every page of v0.3.3 in its group', () => {
    expect(HN.validateAdapter({ brand: { name: 'DAC' }, nav: navOf(words) })).toEqual([]);
    expect(PAGE_IDS.join()).toBe('dashboard,install,easy,architecture,containers,images,networks,volumes,registry,dockerfile,build,compose,templates,terminal,monitoring,troubleshooting,engine,learn,history,settings,trust,about');
    for (const id of PAGE_IDS) expect(read('src/App.tsx')).toMatch(new RegExp(`^  ${id}: P\\(\\(\\) => import\\(`, 'm'));
    const i18n = read('src/lib/i18n.ts'); for (const k of [...PAGE_IDS.map((x) => `nav.${x}`), ...MENU.map((g) => `grp.${g.id}`), 'need.install', 'need.start', 'need.permission', ...['ember', 'classic', 'arena', 'dense'].map((d) => `look.${d}`)]) expect(i18n.split(`'${k}': '`).length, `${k} in both languages`).toBe(3);
  });
  it('has lines for every icon', () => { for (const x of [...MENU, ...MENU.flatMap((g) => g.pages)]) { expect(shapes(x.icon).length, x.id).toBeGreaterThan(0); for (const [tag] of shapes(x.icon)) expect(['path', 'rect', 'circle', 'line', 'ellipse', 'polyline', 'polygon']).toContain(tag); } });
  it('says why a page is empty without Docker, and nothing when the Engine runs or is slow', () => {
    const b = (e?: string) => badgesOf((k) => k, { done: 3, total: 18 }, e); expect(b('ok')).toMatchObject({ easy: '3/18', containers: null }); expect(b('unresponsive').images).toBe(null); expect(b(undefined).images).toBe(null);
    expect([b('not-installed').containers, b('stopped').terminal, b('no-permission').build]).toEqual(['need.install', 'need.start', 'need.permission']); expect(b('stopped').compose).toBeUndefined(); expect(needsDocker('compose')).toBe(false); expect(badgesOf((k) => k, null, 'ok').easy).toBe(null);
  });
});

describe('what people had saved', () => {
  /** hn-boot.js as the browser runs it, with the attributes that stand in index.html */
  const boot = (saved: Record<string, string>, dark = false) => {
    const data = Object.fromEntries([...read("index.html").matchAll(/ data-hn-([\w-]+)="([^"]*)"/g)].map(([, k, v]) => [`hn-${k}`.replace(/-(\w)/g, (_, c) => c.toUpperCase()), v])), html: Record<string, string> = {}, links: string[] = [];
    const link = () => ({ dataset: {}, setAttribute() {}, set href(u: string) { links.push(u); } });
    vm.runInNewContext(read('public/hn/dist/hn-boot.js'), { document: { currentScript: { dataset: data }, documentElement: { dataset: html }, createElement: link, head: { append() {} } }, localStorage: { getItem: (k: string) => saved[k] ?? null }, matchMedia: () => ({ matches: dark }) });
    return { ...html, links };
  };
  it('index.html and look.ts give the look the same values', () => { const h = read('index.html'); expect([LOOK.prefix, LOOK.design, LOOK.skins]).toEqual(['prefix', 'design', 'skins'].map((k) => new RegExp(`data-hn-${k}="([^"]+)"`).exec(h)![1])); });
  it('brightness: every value of v0.3.3, none, and a broken one', () => {
    for (const [v, dark, want] of [['light', true, 'light'], ['dark', false, 'dark'], ['system', true, 'dark'], ['system', false, 'light'], [undefined, true, 'dark'], ['blue', false, 'light']] as const)
      expect([v, dark, boot(v ? { 'dac.theme': v } : {}, dark)]).toEqual([v, dark, { design: 'classic', theme: want, links: [] }]); // and the menu with names, without any further file
  });
  it('design: the four, and one that does not exist', () => {
    const d = (v: string) => { const { design, skin, links } = boot({ 'dac.design': v }) as any; return [design, skin, links]; };
    expect(d('ember')).toEqual(['ember', undefined, []]); expect(d('classic')).toEqual(['classic', undefined, []]); expect(d('nope')).toEqual(['classic', undefined, []]);
    expect(d('arena')).toEqual(['ember', 'arena', ['/hn/dist/skins/arena.css']]); expect(d('dense')).toEqual(['classic', 'dense', ['/hn/dist/skins/dense.css']]);
    for (const s of ['arena', 'dense']) expect(statSync(join(hn, `dist/skins/${s}.css`)).size).toBeGreaterThan(1000);
  });
  it('the folded menu is taken over once', () => {
    const run = (m: Record<string, string>) => { keepFolded({ getItem: (k) => m[k] ?? null, setItem: (k, v) => { m[k] = v; } }); return m['dac.nav']; };
    expect(run({ 'dac.collapsed': '1' })).toBe('"rail"'); expect(run({ 'dac.collapsed': '0' })).toBeUndefined(); expect(run({})).toBeUndefined(); expect(run({ 'dac.collapsed': '1', 'dac.nav': '"full"' })).toBe('"full"'); // unfolded since
  });
});
