// Renders a Scene (packages/visual) as SVG with play/pause/prev/next/speed and interactive params.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Play, Pause, SkipBack, SkipForward, RotateCcw, Maximize2, Minimize2 } from 'lucide-react';
import type { Scene, SNode, Kind } from '../../../../packages/visual/types';
import { L, tr } from '../lib/i18n';
import { ConceptBadge, Cat } from './ui';

const KIND: Record<Kind, { fill: string; stroke: string; ink?: string }> = {
  user: { fill: '#FFF7E6', stroke: '#E8A33D' }, cli: { fill: '#0A1626', stroke: '#2496ED', ink: '#DDFBF5' }, plugin: { fill: '#E8F3FD', stroke: '#2496ED' },
  socket: { fill: '#F1F5F9', stroke: '#64748B' }, daemon: { fill: '#2496ED', stroke: '#1A73BD', ink: '#fff' }, containerd: { fill: '#DBEAFE', stroke: '#1A73BD' },
  shim: { fill: '#EFF6FF', stroke: '#60A5FA' }, runc: { fill: '#E0E7FF', stroke: '#6366F1' }, kernel: { fill: '#1E293B', stroke: '#0F172A', ink: '#E2E8F0' },
  registry: { fill: '#ECFDF5', stroke: '#10B981' }, image: { fill: '#E0F2FE', stroke: '#0284C7' }, layer: { fill: '#BAE6FD', stroke: '#0284C7' },
  container: { fill: '#DCFCE7', stroke: '#16A34A' }, network: { fill: '#FEF3C7', stroke: '#D97706' }, volume: { fill: '#F3E8FF', stroke: '#9333EA' },
  host: { fill: '#F8FAFC', stroke: '#94A3B8' }, file: { fill: '#FFFFFF', stroke: '#94A3B8' }, cat: { fill: 'none', stroke: 'none' }, db: { fill: '#FCE7F3', stroke: '#DB2777' },
  web: { fill: '#DCFCE7', stroke: '#16A34A' }, app: { fill: '#E0F2FE', stroke: '#0284C7' }, firewall: { fill: '#FEE2E2', stroke: '#DC2626' }, pkg: { fill: '#FFF7ED', stroke: '#EA580C' },
  note: { fill: 'none', stroke: 'none' }, zone: { fill: 'none', stroke: '#94A3B8' },
};
const MARK = { ok: '#16A34A', err: '#DC2626', warn: '#D97706', new: '#2496ED' };

/** Shrink font so text fits the box (CJK ≈ 1em, ASCII ≈ .6em). */
const fit = (t: string, w: number, base: number) => { const em = [...t].reduce((a, c) => a + (c.charCodeAt(0) > 0x2e80 ? 1 : 0.62), 0); return Math.min(base, (w - 12) / Math.max(1, em)); };
function center(n: SNode) { const w = n.w ?? 120, h = n.h ?? 44; return { cx: n.x + w / 2, cy: n.y + h / 2, w, h }; }
function edgePoint(n: SNode, tx: number, ty: number) {
  const { cx, cy, w, h } = center(n); const dx = tx - cx, dy = ty - cy;
  if (!dx && !dy) return { x: cx, y: cy };
  const s = Math.min(Math.abs((w / 2 + 4) / (dx || 1e-9)), Math.abs((h / 2 + 4) / (dy || 1e-9)));
  return { x: cx + dx * s, y: cy + dy * s };
}

/** Edge line (shifted sideways by `off`) and a label spot beside it: above flat lines, right of steep ones, or on the offset side. */
function edgeGeo(a: SNode, b: SNode, off = 0) {
  const ca = center(a), cb = center(b), p1 = edgePoint(a, cb.cx, cb.cy), p2 = edgePoint(b, ca.cx, ca.cy);
  const len = Math.hypot(p2.x - p1.x, p2.y - p1.y) || 1, nx = -(p2.y - p1.y) / len, ny = (p2.x - p1.x) / len;
  const flat = Math.abs(ny) >= Math.abs(nx);
  const side = off ? Math.sign(off) : flat ? -Math.sign(ny || 1) : Math.sign(nx || 1);
  const d = off + side * 7, lx = (p1.x + p2.x) / 2 + nx * d, ly = (p1.y + p2.y) / 2 + ny * d;
  return { x1: p1.x + nx * off, y1: p1.y + ny * off, x2: p2.x + nx * off, y2: p2.y + ny * off, lx, ly,
    anchor: flat ? 'middle' : nx * side > 0 ? 'start' : 'end', base: flat ? (ny * side < 0 ? 'auto' : 'hanging') : 'middle' } as const;
}

/** `big`: a button that fills the screen (for a projector), and on a phone the drawing keeps a readable size and scrolls to what the step is about. */
export function ScenePlayer({ scene, compact, onStep, autoPlay = false, big }: { scene: Scene; compact?: boolean; onStep?: (i: number) => void; autoPlay?: boolean; big?: boolean }) {
  const box = useRef<HTMLDivElement>(null), view = useRef<HTMLDivElement>(null);
  const [full, setFull] = useState(false);
  useEffect(() => { const f = () => setFull(!!box.current && document.fullscreenElement === box.current); document.addEventListener('fullscreenchange', f); return () => document.removeEventListener('fullscreenchange', f); }, []);
  const [params, setParams] = useState<Record<string, string>>(() => Object.fromEntries((scene.params ?? []).map((p) => [p.id, p.options[0].v])));
  const steps = useMemo(() => scene.steps.filter((s) => !s.when || Object.entries(s.when).every(([k, v]) => params[k] === v)), [scene, params]);
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(autoPlay);
  const [speed, setSpeed] = useState(1);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!playing || !box.current) { setVisible(false); return; }
    let onScreen = false;
    const update = () => setVisible(onScreen && !document.hidden);
    const observer = new IntersectionObserver(([entry]) => { onScreen = entry.isIntersecting; update(); });
    observer.observe(box.current);
    document.addEventListener('visibilitychange', update);
    return () => { observer.disconnect(); document.removeEventListener('visibilitychange', update); };
  }, [playing]);
  const reduced = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  useEffect(() => { setI(0); }, [scene.id, params]);
  useEffect(() => { onStep?.(i); }, [i]);
  useEffect(() => {
    if (!playing || !visible || reduced) return;
    const t = setTimeout(() => { if (i < steps.length - 1) setI(i + 1); else setPlaying(false); }, 2600 / speed);
    return () => clearTimeout(t);
  }, [playing, visible, i, steps.length, speed, reduced]);

  // visibility accumulates over steps (show/hide), current step decides highlight
  const vis = useMemo(() => {
    const v = new Set<string>([...scene.nodes.filter((n) => !n.hidden).map((n) => n.id), ...scene.edges.map((e) => e.id)]);
    scene.nodes.filter((n) => n.hidden).forEach((n) => v.delete(n.id));
    const marks: Record<string, string> = {};
    for (let k = 0; k <= i && k < steps.length; k++) { steps[k].show?.forEach((x) => v.add(x)); steps[k].hide?.forEach((x) => v.delete(x)); Object.assign(marks, steps[k].mark ?? {}); }
    return { v, marks };
  }, [scene, steps, i]);
  const st = steps[i] ?? steps[0];
  const nodes = Object.fromEntries(scene.nodes.map((n) => [n.id, n]));
  useEffect(() => {
    const el = view.current; if (!big || !el || el.scrollWidth <= el.clientWidth) return;
    const k = el.scrollWidth / scene.w, on = (st?.on ?? []).map((id) => nodes[id]).filter((n) => n && n.kind !== 'zone' && n.kind !== 'kernel').map((n) => ({ l: n.x, r: n.x + center(n).w }));
    if (!on.length) return;
    const l = Math.min(...on.map((n) => n.l)), r = Math.max(...on.map((n) => n.r)), last = on[on.length - 1], cut = scene.edges.find((e) => e.blocked && st?.on?.includes(e.id));
    // all of it if it fits; otherwise the cross of a blocked way, or what the step comes to last
    const mid = (r - l) * k <= el.clientWidth ? (l + r) / 2 : cut ? (center(nodes[cut.from]).cx + center(nodes[cut.to]).cx) / 2 : i === 0 ? 0 : (last.l + last.r) / 2;
    el.scrollTo({ left: mid * k - el.clientWidth / 2, behavior: reduced ? 'auto' : 'smooth' });
  }, [st, full]);
  useEffect(() => {
    if (!full) return; // in the full screen the keys turn the pages; a button or a list that has the focus keeps its own
    const go = (n: number) => { setPlaying(false); setI((x) => Math.max(0, Math.min(steps.length - 1, x + n))); };
    const f = (e: KeyboardEvent) => {
      const on = (e.target as HTMLElement).tagName; if (on === 'SELECT' || e.ctrlKey || e.altKey || e.metaKey) return;
      if (e.key === 'ArrowRight' || e.key === 'PageDown') go(1); else if (e.key === 'ArrowLeft' || e.key === 'PageUp') go(-1); else if (e.key === 'Home') go(-Infinity); else if (e.key === 'End') go(Infinity);
      else if (e.key === ' ' && on !== 'BUTTON') { setI((x) => (x >= steps.length - 1 ? 0 : x)); setPlaying((x) => !x); } else return;
      e.preventDefault();
    };
    box.current?.focus(); addEventListener('keydown', f); return () => removeEventListener('keydown', f);
  }, [full, steps]);
  const dim = (id: string) => st?.on && !st.on.includes(id);
  const edges = scene.edges.filter((e) => vis.v.has(e.id) && vis.v.has(e.from) && vis.v.has(e.to) && nodes[e.from] && nodes[e.to])
    .map((e) => ({ e, g: edgeGeo(nodes[e.from], nodes[e.to], e.off), on: !!(st?.flow?.includes(e.id) || (e.blocked && st?.on?.includes(e.id))) }));

  return (
    <div className={'scene' + (big ? ' big' : '')} ref={box} tabIndex={big ? -1 : undefined}>
      {!compact && <div className="row" style={{ marginBottom: 6 }}><b>{L(scene.title)}</b><span className="spacer" /><ConceptBadge />
        {big && document.fullscreenEnabled && <button className="btn sm" onClick={() => { (full ? document.exitFullscreen() : box.current!.requestFullscreen()).catch(() => {}); }}>{full ? <Minimize2 /> : <Maximize2 />}{full ? tr('끝내기', 'Exit') : tr('크게 보기', 'Full screen')}</button>}</div>}
      {scene.params && <div className="row" style={{ marginBottom: 6 }}>{scene.params.map((p) => (
        <div key={p.id} className="row small" role="group" aria-label={L(p.label)}><span className="muted">{L(p.label)}</span>
          {p.options.map((o) => <button key={o.v} className={'btn sm ' + (params[p.id] === o.v ? 'primary' : '')} onClick={() => setParams({ ...params, [p.id]: o.v })}>{L(o.label)}</button>)}</div>))}</div>}
      <div className="stage-view" ref={view}><svg className="stage" viewBox={`0 0 ${scene.w} ${scene.h}`} role="img" aria-label={L(scene.title) + ': ' + L(st?.caption)}>
        <defs>
          <marker id={`ah-${scene.id}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#94A3B8" /></marker>
          <marker id={`ahf-${scene.id}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#2496ED" /></marker>
        </defs>
        {scene.nodes.filter((n) => n.kind === 'zone' && vis.v.has(n.id)).map((n) => (
          <g key={n.id} opacity={dim(n.id) ? 0.5 : 1}><rect x={n.x} y={n.y} width={n.w} height={n.h} rx="14" fill="var(--surface)" fillOpacity=".5" stroke="var(--border-strong)" strokeDasharray="5 4" />
            <text x={n.x + 12} y={n.y + 18} className="vis-label" style={{ fill: 'var(--muted)' }}>{n.label}</text>{n.sub && <text x={n.x + 12} y={n.y + 32} className="vis-sub">{n.sub}</text>}</g>))}
        {edges.map(({ e, g, on }) => e.blocked ? (
          <g key={e.id} opacity={on ? 1 : 0.35} style={{ stroke: 'var(--dg-red-tx)' }} strokeWidth="2.5"><line x1={g.x1} y1={g.y1} x2={g.x2} y2={g.y2} strokeDasharray="6 5" /><path d={`M${(g.x1 + g.x2) / 2 - 6},${(g.y1 + g.y2) / 2 - 6} l12,12 m0,-12 l-12,12`} strokeWidth="4" /></g>
        ) : (
          <line key={e.id} opacity={st?.on && !on ? 0.35 : 1} x1={g.x1} y1={g.y1} x2={g.x2} y2={g.y2} stroke={on ? '#2496ED' : '#94A3B8'} strokeWidth={on ? 2.5 : 1.5} className={on && playing && visible && !reduced ? 'flow' : ''} strokeDasharray={e.dashed && !on ? '4 4' : undefined} markerEnd={`url(#${on ? 'ahf' : 'ah'}-${scene.id})`} />
        ))}
        {scene.nodes.filter((n) => n.kind !== 'zone' && vis.v.has(n.id)).map((n) => {
          const { w, h } = center(n); const k = KIND[n.kind]; const on = st?.on?.includes(n.id); const mark = vis.marks[n.id];
          if (n.kind === 'cat') return <g key={n.id} transform={`translate(${n.x},${n.y})`}><foreignObject width={w} height={h}><Cat mood={mark === 'err' ? 'sad' : mark === 'ok' ? 'happy' : 'ok'} className="" /></foreignObject></g>;
          if (n.kind === 'note') return <text key={n.id} x={n.x} y={n.y + 14} className="vis-sub" opacity={dim(n.id) ? 0.4 : 1}>{n.label}</text>;
          return (
            <g key={n.id} className="node" opacity={dim(n.id) ? 0.38 : 1} style={{ transition: 'opacity .4s' }}>
              <rect className={k.ink ? undefined : 'tint'} style={{ ['--k' as any]: k.stroke }} x={n.x} y={n.y} width={w} height={h} rx={n.kind === 'layer' ? 4 : 10} fill={k.fill} stroke={mark ? MARK[mark as keyof typeof MARK] : on ? '#2496ED' : k.stroke} strokeWidth={on || mark ? 2.5 : 1.3} />
              {on && !reduced && <rect x={n.x - 4} y={n.y - 4} width={w + 8} height={h + 8} rx="13" fill="none" stroke="#2496ED" strokeOpacity=".35" strokeWidth="2">{playing && visible && <animate attributeName="stroke-opacity" values=".5;0;.5" dur="1.6s" repeatCount="indefinite" />}</rect>}
              <text x={n.x + w / 2} y={n.y + (n.sub ? h / 2 - 2 : h / 2 + 5)} textAnchor="middle" className={k.ink ? undefined : 'ink'} style={{ fontSize: fit(n.label, w, 15), fontWeight: 650, fill: k.ink ?? '#0F1B2D' }}>{n.label}</text>
              {n.sub && <text x={n.x + w / 2} y={n.y + h / 2 + 14} textAnchor="middle" className={k.ink ? undefined : 'ink-2'} style={{ fontSize: fit(n.sub, w, 11.5), fill: k.ink ? k.ink : '#475569', fontFamily: 'var(--mono)', opacity: .85 }}>{n.sub}</text>}
              {mark && <circle cx={n.x + w - 4} cy={n.y + 4} r="7" fill={MARK[mark as keyof typeof MARK]} />}
            </g>
          );
        })}
        {edges.filter(({ e }) => e.label).map(({ e, g, on }) => (
          <text key={e.id} x={g.lx} y={g.ly - (e.blocked ? 6 : 0)} textAnchor={g.anchor} dominantBaseline={g.base} className="vis-sub" opacity={st?.on && !on ? 0.5 : 1} style={{ fill: on ? (e.blocked ? 'var(--dg-red-tx)' : 'var(--dg-blue-tx)') : undefined, stroke: 'var(--surface)', strokeWidth: 3.5, paintOrder: 'stroke' }}>{e.label}</text>
        ))}
      </svg></div>
      <div className="caption" aria-live="polite"><span className="pill">{i + 1}/{steps.length}</span><span>{L(st?.caption)}</span>{st?.cmd && <code className="small" style={{ marginLeft: 'auto', whiteSpace: 'nowrap' }}>{st.cmd}</code>}</div>
      <div className="controls">
        <button className="btn sm icon" onClick={() => { setPlaying(false); setI(Math.max(0, i - 1)); }} aria-label="이전 단계"><SkipBack /></button>
        <button className="btn sm primary" onClick={() => { if (i >= steps.length - 1) setI(0); setPlaying(!playing); }} aria-label={playing ? '일시정지' : '재생'}>{playing ? <Pause /> : <Play />}{playing ? '일시정지' : '재생'}</button>
        <button className="btn sm icon" onClick={() => { setPlaying(false); setI(Math.min(steps.length - 1, i + 1)); }} aria-label="다음 단계"><SkipForward /></button>
        <button className="btn sm icon ghost" onClick={() => { setPlaying(false); setI(0); }} aria-label="처음으로"><RotateCcw /></button>
        <div className="dots" aria-hidden="true">{steps.map((_, k) => <i key={k} className={k <= i ? 'on' : ''} />)}</div>
        {full && <span className="keys"><kbd>←</kbd> <kbd>→</kbd> {tr('단계', 'step')} <kbd>Space</kbd> {tr('재생', 'play')} <kbd>Esc</kbd> {tr('끝내기', 'exit')}</span>}
        <span className="spacer" />
        <label className="small muted row" style={{ gap: 4 }}>속도<select className="input" style={{ height: 26, width: 70 }} value={speed} onChange={(e) => setSpeed(+e.target.value)}><option value={0.5}>0.5×</option><option value={1}>1×</option><option value={1.5}>1.5×</option><option value={2}>2×</option></select></label>
      </div>
    </div>
  );
}
