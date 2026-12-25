// Shell parts that need a browser's globals to load, not a browser: the error boundary and the command box.
import { beforeAll, expect, it, vi } from 'vitest';

let B: typeof import('../../apps/web/src/components/Boundary.tsx'), ui: typeof import('../../apps/web/src/components/ui.tsx');
beforeAll(async () => {
  const none = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  vi.stubGlobal('localStorage', none); vi.stubGlobal('sessionStorage', none); vi.stubGlobal('location', { hash: '' }); vi.stubGlobal('window', globalThis); vi.stubGlobal('addEventListener', () => {}); vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {} }));
  B = await import('../../apps/web/src/components/Boundary.tsx'); ui = await import('../../apps/web/src/components/ui.tsx');
  return () => vi.unstubAllGlobals();
});

it('a page that throws is replaced until the address changes, a healthy one is never remounted', () => {
  const { Boundary } = B, props = { at: 'images', children: 'page' }, b = new Boundary(props);
  expect(b.render()).toBe('page'); expect(Boundary.getDerivedStateFromProps(props, b.state)).toBe(null);
  b.state = { ...b.state, ...Boundary.getDerivedStateFromError(new TypeError('x is undefined')) }; const shown = b.render() as any;
  expect(shown).not.toBe('page'); expect(JSON.stringify(shown.props.children.props.children)).toContain('x is undefined'); expect(JSON.stringify(shown.props.children.props.children)).toContain('#/containers');
  expect(Boundary.getDerivedStateFromProps(props, b.state)).toBe(null); expect(Boundary.getDerivedStateFromProps({ ...props, at: 'images/x' }, b.state)).toEqual({ at: 'images/x', error: null });
  expect(Boundary.getDerivedStateFromError('text')).toMatchObject({ error: { message: 'text' } }); expect(B.isLoadError(new Error('Failed to fetch dynamically imported module: /a.js'))).toBe(true);
});
it('a long command is broken between options, never inside a quoted value', () => {
  const long = (v: string) => `docker container run --name ${'x'.repeat(80)} -e ${v} image`;
  for (const v of [`'it'\\''s -x y'`, `"a \\" -x b"`, `$'a\\' -x b'`]) { const s = ui.prettyCmd(long(v)); expect(s).toContain(v); expect(s.split('\n').length).toBeGreaterThan(1); }
});
