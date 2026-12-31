import { describe, it, expect } from 'vitest';
import { SCENES } from '../../packages/visual/scenes/index';

describe('concept scenes', () => {
  for (const s of Object.values(SCENES)) it(`${s.id}: every reference points at a node, edge or param`, () => {
    const nodes = new Set(s.nodes.map((n) => n.id)), ids = new Set([...nodes, ...s.edges.map((e) => e.id)]);
    for (const e of s.edges) expect([e.from, e.to].filter((x) => !nodes.has(x)), e.id).toEqual([]);
    for (const st of s.steps) {
      for (const k of ['on', 'flow', 'show', 'hide'] as const) expect((st[k] ?? []).filter((x) => !ids.has(x)), `${k}: ${st.caption.ko}`).toEqual([]);
      expect(Object.keys(st.mark ?? {}).filter((x) => !nodes.has(x))).toEqual([]);
      for (const [p, v] of Object.entries(st.when ?? {})) expect(s.params?.find((x) => x.id === p)?.options.some((o) => o.v === v), `${p}=${v}`).toBe(true);
    }
  });

  it('a way that does not work is drawn as blocked, never as traffic that arrives', () => {
    const all = Object.values(SCENES).flatMap((s) => s.edges.filter((e) => e.blocked).map((e) => [s, e] as const));
    expect(all.map(([, e]) => e.id)).toEqual(['cx', 'cy']);
    for (const [s, e] of all) { expect(s.steps.some((st) => st.flow?.includes(e.id))).toBe(false); expect(s.steps.some((st) => st.on?.includes(e.id))).toBe(true); expect(e.label).toBeTruthy(); }
  });

  // regressions found in the content review (OCI image spec, moby daemon/monitor.go, Docker DNS docs)
  it('pull: the image config is not drawn as a filesystem layer', () => {
    const p = SCENES['scene-pull'];
    expect(p.nodes.filter((n) => n.kind === 'layer' && /config/i.test(n.label))).toEqual([]);
    expect(p.nodes.find((n) => n.id === 'cfg')?.kind).toBe('file');
  });
  it('lifecycle: a restart policy moves running → restarting, not exited → restarting', () => {
    const e = SCENES['scene-lifecycle'].edges;
    expect(e.some((x) => x.from === 'exited' && x.to === 'restarting')).toBe(false);
    expect(e.some((x) => x.from === 'running' && x.to === 'restarting')).toBe(true);
  });
  it('dns: the embedded DNS answers the asking container instead of forwarding to the target', () => {
    const e = SCENES['scene-bridge-dns'].edges;
    expect(e.some((x) => x.from === 'dns' && x.to === 'api')).toBe(false);
    expect(e.some((x) => x.from === 'dns' && x.to === 'web')).toBe(true);
  });
});
