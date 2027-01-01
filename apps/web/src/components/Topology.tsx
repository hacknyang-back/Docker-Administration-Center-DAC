// Real topology drawn only from Engine state (GET /api/topology), refreshed on Docker events.
// Three kinds of lines are kept visually distinct:
//   Docker fact (network membership, mounts, ports)  — solid, from inspect
//   config evidence (env / bind-mounted file / cmd)  — dashed amber, "unverified"
//   verified communication (TCP probe from the source container's netns) — solid green / red on failure
import { useEffect, useRef, useState } from 'react';
import { Network, Radio, FileCode2 } from 'lucide-react';
import { useApi, useEngineEvents } from '../lib/api';
import { Badge, Card, RealBadge, Cmd } from './ui';
import { runAction } from './actions';
import { tr } from '../lib/i18n';
import { q, probeCmd } from '../../../../packages/actions/registry';

type C = { started?: string; id: string; name: string; image: string; state: string; health?: string; project?: string; service?: string; number?: string; workingDir?: string; configFiles?: string;
  networks: { name: string; ip: string }[]; mounts: { type: string; name?: string; source: string; dest: string; rw: boolean }[]; ports: { host: string; target: string }[] };
type Hint = { from: string; to: string; host: string; port?: string; via: 'env' | 'file' | 'cmd'; where: string; text?: string };
type Topo = { at: number; containers: C[]; networks: { name: string; driver: string; internal: boolean; project?: string; subnet?: string }[]; hints: Hint[] };
type Probe = { ok?: boolean; running?: boolean; out?: string; at?: number };

const pkey = (data: Topo, h: Hint) => JSON.stringify([h, ...data.containers.filter(c => c.name === h.from || c.name === h.to).map(c => [c.id,c.started,c.state,c.networks])]);
const stateColor = (c: C) => c.health === 'unhealthy' || c.state === 'dead' ? 'var(--err)' : c.state === 'running' ? 'var(--ok)' : ['restarting', 'paused', 'created'].includes(c.state) ? 'var(--warn)' : 'var(--muted)';

/** All real projects (or one, with `project`), live. */
export function Topology({ project, onOpen }: { project?: string; onOpen?: (c: C) => void }) {
  const { data, reload, error } = useApi<Topo>('/topology', 15000);
  useEngineEvents(reload);
  const probes = useRef(new Map<string, Probe>()).current;
  const [, bump] = useState(0);
  useEffect(() => {
    if (!data) return;
    const current = new Set(data.hints.map(h => pkey(data, h)));
    for (const key of probes.keys()) if (!current.has(key)) probes.delete(key);
  }, [data]);
  if (error) return <Card title="실제 토폴로지"><p className="small muted">{error.message}</p></Card>;
  if (!data) return <Card title="실제 토폴로지"><p className="small muted">Engine에서 읽는 중…</p></Card>;
  const groups = new Map<string, C[]>();
  for (const c of data.containers) { const k = c.project ?? ''; if (project !== undefined && k !== project) continue; if (!groups.has(k)) groups.set(k, []); groups.get(k)!.push(c); }
  const keys = [...groups.keys()].sort((a, b) => (a ? 0 : 1) - (b ? 0 : 1) || a.localeCompare(b));
  const probe = async (h: Hint) => {
    const src = data.containers.find((c) => c.name === h.from); if (!src) return; const k = pkey(data, h);
    probes.set(k, { running: true }); bump((n) => n + 1);
    try { const r: any = await runAction('network.test', { network: `container:${src.id}`, kind: 'tcp', target: h.host, port: h.port }, { quiet: true }); probes.set(k, { ok: r.ok, out: r.out, at: Date.now() }); }
    catch (e) { probes.set(k, { ok: false, out: (e as Error).message, at: Date.now() }); }
    bump((n) => n + 1);
  };
  return (
    <div className="col" style={{ gap: 16 }}>
      {!keys.length && <Card title="실제 토폴로지" extra={<RealBadge />}><p className="small muted">{project ? `프로젝트 ${project}의 컨테이너가 없습니다 (up 하면 여기에 나타납니다).` : '컨테이너가 없습니다.'}</p></Card>}
      {keys.map((k) => <Block key={k} project={k} cs={groups.get(k)!} topo={data} probes={probes} onProbe={probe} onOpen={onOpen} />)}
      <p className="small muted">실선 = Docker 사실(inspect) · <span style={{ color: 'var(--warn)' }}>점선 = 설정 파일·환경 변수 근거(미검증)</span> · <span style={{ color: 'var(--ok)' }}>초록 = TCP 포트 연결 성공(앱 정상 동작은 별도 확인)</span> · <span style={{ color: 'var(--err)' }}>빨강 = 연결 실패</span> · 갱신 {new Date(data.at).toLocaleTimeString()} (Docker 이벤트 시 자동)</p>
    </div>
  );
}

const COL = 230, BOX_W = 200;
const clip = (t: string, n: number) => (t.length > n ? t.slice(0, n - 1) + '…' : t);
const clipMid = (t: string, n: number) => (t.length > n ? `${t.slice(0, n - 8)}…${t.slice(-7)}` : t); // names often differ only at the end
function Block({ project, cs, topo, probes, onProbe, onOpen }: { probes: Map<string,Probe>; project: string; cs: C[]; topo: Topo; onProbe: (h: Hint) => void; onOpen?: (c: C) => void }) {
  const svcKey = (c: C) => c.service ?? c.name;
  const services = new Map<string, C[]>();
  for (const c of cs) {
    const key = svcKey(c);
    if (!services.has(key)) services.set(key, []);
    services.get(key)!.push(c);
  }
  for (const group of services.values()) group.sort((a,b) => a.name.localeCompare(b.name));
  const byS = (s: string) => services.get(s)!;
  const names = new Set(cs.map((c) => c.name));
  const hints = topo.hints.filter((h) => names.has(h.from));
  // one drawn edge per service pair + host:port (replicas share it)
  const edges = [...new Map(hints.map((h) => { const a = svcKey(cs.find((c) => c.name === h.from)!); const tc = topo.containers.find((c) => c.name === h.to); return [`${a}>${tc ? svcKey(tc) : h.to}|${h.host}:${h.port}`, { h, a, b: tc ? svcKey(tc) : h.to }]; })).values()];
  // order columns by request flow (entry → backend): rank = longest chain of evidence edges reaching the service
  const all = [...new Set(cs.map(svcKey))];
  const pairs = edges.filter((e) => all.includes(e.b) && e.a !== e.b);
  const rank = new Map(all.map((s) => [s, 0]));
  for (let i = 0; i < all.length; i++) for (const e of pairs) if (rank.get(e.b)! <= rank.get(e.a)!) rank.set(e.b, rank.get(e.a)! + 1); // ≤ n passes; cycles just stop growing
  const fixed = useRef<string[]>([]);
  const order = all.sort((a, b) => rank.get(a)! - rank.get(b)! || a.localeCompare(b));
  if (project) {
    fixed.current = [...fixed.current.filter(s => services.has(s)), ...order.filter(s => !fixed.current.includes(s))];
    order.splice(0, order.length, ...fixed.current);
  }
  // A Compose project is one drawing. Containers without a project have no common boundary: they wrap into rows of what fits, neighbours by network,
  // and only ones joined by an evidence line stay in the same row.
  const box = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState(4);
  useEffect(() => { const el = box.current; if (!el) return; const o = new ResizeObserver(() => setFit(Math.max(1, Math.floor(el.clientWidth / COL)))); o.observe(el); return () => o.disconnect(); }, []);
  const rows: string[][] = [];
  if (project) rows.push(order);
  else {
    const net = (n: string) => byS(n)[0].networks[0]?.name ?? '', left = new Set([...order].sort((a, b) => net(a).localeCompare(net(b))));
    for (const s of left) {
      const group = [s]; left.delete(s); // everything connected to s, directly or not
      for (const g of group) for (const e of pairs) for (const o of [e.a, e.b]) if ((e.a === g || e.b === g) && left.delete(o)) group.push(o);
      if (rows.length && rows.at(-1)!.length + group.length <= fit) rows.at(-1)!.push(...group); else rows.push(group);
    }
    for (const x of rows) x.sort((a, b) => order.indexOf(a) - order.indexOf(b));
  }
  const cfg = cs.find((c) => c.configFiles);
  const run = cs.filter((c) => c.state === 'running').length;
  const status = (h: Hint) => probes.get(pkey(topo, h));
  const [focus, choose] = useState<string>();
  const focused = edges.find(e => JSON.stringify(e.h) === focus)?.h;
  const result = focused && status(focused);
  const active = cs.filter(c => focus === c.name || c.name === focused?.from);
  return (
    <Card title={<span className="row"><Network size={16} />{project ? <>Compose 프로젝트 <b>{project}</b></> : 'Compose 밖 컨테이너 (docker run 등)'}</span>}
      extra={<span className="row"><Badge kind={run === cs.length ? 'ok' : run ? 'warn' : undefined}>{run}/{cs.length} running</Badge><RealBadge /></span>}>
      {cfg && <div className="row small mb" style={{ minWidth: 0 }}><FileCode2 size={14} /><code className="ellipsis" title={cfg.configFiles} style={{ flex: 1, minWidth: 0 }}>{cfg.configFiles}</code>{onOpen && <button className="btn sm" onClick={() => onOpen(cfg)}>Compose Studio에서 열기</button>}</div>}
      <div ref={box} style={{ overflowX: 'auto' }} tabIndex={0} role="group" aria-label={`토폴로지 그림 ${project || 'Compose 밖 컨테이너'}`}>
        {rows.map((svcs, n) => <Row key={svcs[0]} id={`${n}-${project}`} label={project || 'standalone'} project={project} svcs={svcs} topo={topo} byS={byS} inner={pairs.filter((e) => svcs.includes(e.a))} status={status} focus={focus} choose={choose} />)}
      </div>
      {active.length > 0 && <div className="topo-proof" aria-live="polite">
        {active.map(c => <div key={c.id}><b>{c.name}</b> · inspect · {new Date(topo.at).toLocaleTimeString()}
          <div>{c.networks.map(n => n.name + ' ' + n.ip).join(' · ')}</div>
          {c.mounts.map(m => <div key={m.dest}>{m.type} {m.name || m.source} → {m.dest} {m.rw ? 'rw' : 'ro'}</div>)}
          {c.ports.map(p => <div key={p.host + p.target}>{p.host} → {p.target}</div>)}
          <Cmd cmd={`docker inspect -f '{{json .NetworkSettings.Networks}} {{json .NetworkSettings.Ports}} {{json .Mounts}}' ${q(c.id)}`} /></div>)}
        {focused && <><b>{focused.from} → {focused.to}</b> · {focused.via} {focused.where}
          <div>{result?.at ? 'TCP ' + new Date(result.at).toLocaleTimeString() + (result.ok ? ' ✓' : ' ✗') : tr('설정 근거 · 통신 미확인', 'Configuration only · unverified')}</div>
          <Cmd cmd={probeCmd(active[0].id, focused.host, focused.port)} /></>}
        <button className="btn sm" onClick={() => choose(undefined)}>{tr('선택 해제','Clear selection')}</button>
      </div>}
      {rows.length > 1 && <p className="small muted mt">화면 폭에 맞춰 여러 줄로 나눴습니다. 이름이 같은 네트워크 막대는 같은 네트워크입니다.</p>}
      {edges.length > 0 && <div className="table-wrap mt"><table className="t stack"><thead><tr><th>통신 (설정 근거)</th><th>근거</th><th>상태</th><th><span className="sr-only">TCP 확인</span></th></tr></thead><tbody>
        {edges.map(({ h, a, b }, k) => { const p = status(h); return <tr key={k}>
          <td className="mono small cell-name">{a} → {b} <span className="muted">({h.host}:{h.port ?? '?'})</span></td>
          <td className="small" title={h.text} data-label="근거">{h.via === 'env' ? <>환경 변수 <code>{h.where}</code></> : h.via === 'cmd' ? '실행 명령' : <code className="ellipsis" style={{ display: 'inline-block', maxWidth: 260, verticalAlign: 'bottom' }}>{h.where.split('/').slice(-2).join('/')}</code>}</td>
          <td data-label="상태">{p?.running ? <Badge>확인 중…</Badge> : p ? (p.ok ? <Badge kind="ok">TCP 연결 성공</Badge> : <Badge kind="err">연결 실패</Badge>) : <Badge kind="warn">미검증</Badge>}</td>
          <td className="actions"><button className="btn sm" disabled={!h.port || p?.running} title={h.port ? '' : '포트를 알 수 없음'} onClick={() => onProbe(h)}><Radio />TCP 확인</button></td></tr>; })}
      </tbody></table></div>}
      {edges.length > 0 && <p className="small muted mt">TCP 확인은 대상 포트에 연결이 열리는지만 봅니다. 애플리케이션의 응답·인증·데이터가 정상인지는 확인하지 않습니다.</p>}
      {edges.length > 0 && <Cmd cmd={probeCmd(edges[0].h.from, edges[0].h.host, edges[0].h.port)} />}
    </Card>
  );
}

/** One drawing at its natural size (text stays readable); a wide one scrolls inside its box. */
function Row({ id, label, project, svcs, topo, byS, inner, status, focus, choose }: { focus?: string; choose: (key: string) => void; id: string; label: string; project: string; svcs: string[]; topo: Topo; byS: (s: string) => C[]; inner: { h: Hint; a: string; b: string }[]; status: (h: Hint) => Probe | undefined }) {
  const pick = (key: string, name: string) => ({
    role: 'button', tabIndex: 0, 'aria-label': name, 'aria-pressed': key === focus,
    onClick: () => choose(key), onKeyDown: (e: React.KeyboardEvent) => {
      if (['Enter', ' '].includes(e.key)) { e.preventDefault(); choose(key); }
    },
  });
  const isExt = (n: string) => Number(!topo.networks.find((x) => x.name === n)?.project);
  const netNames = [...new Set(svcs.flatMap(byS).flatMap((c) => c.networks.map((n) => n.name)))].sort((a, b) => isExt(a) - isExt(b) || a.localeCompare(b));
  const eColor = (h: Hint) => { const p = status(h); return p?.ok ? 'var(--ok)' : p && !p.running ? 'var(--err)' : 'var(--warn)'; };
  const W = Math.max(svcs.length * COL, 480), cx = (i: number) => (W - svcs.length * COL) / 2 + i * COL + COL / 2;
  const lvl = (e: { a: string; b: string }) => Math.abs(svcs.indexOf(e.a) - svcs.indexOf(e.b));
  const A = inner.length ? 36 + 26 * Math.max(...inner.map(lvl)) : 10;
  const maxRep = Math.max(...svcs.map((s) => byS(s).length)); const maxPorts = Math.max(...svcs.map((s) => new Set(byS(s).flatMap((c) => c.ports.map((p) => p.host + p.target))).size));
  const Hs = 52 + maxRep * 20 + maxPorts * 17;
  const mountsOf = (s: string) => [...new Map(byS(s).flatMap((c) => c.mounts).map((m) => [m.type + (m.name ?? m.source) + m.dest, m])).values()];
  const maxM = Math.max(0, ...svcs.map((s) => mountsOf(s).length));
  const NY = A + Hs + 26 + maxM * 19 + (maxM ? 12 : 0);
  const NS = 46; // per network: label line + bus
  const H = NY + netNames.length * NS;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} style={{ display: 'block', margin: '0 auto' }} role="group" aria-label={`토폴로지 ${label}`}>
      <defs>{['ok', 'warn', 'err'].map((k) => <marker key={k} id={`ar-${k}-${id}`} markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 z" style={{ fill: `var(--${k})` }} /></marker>)}</defs>
      {/* app-communication edges above the boxes */}
      {inner.map((e, k) => {
        const i = svcs.indexOf(e.a), j = svcs.indexOf(e.b), dir = j > i ? 1 : -1;
        const x1 = cx(i) + dir * 30, x2 = cx(j) - dir * 30, top = A - 18 - 26 * (lvl(e) - 1) - (k % 2) * 6;
        const p = status(e.h), col = eColor(e.h), mk = p?.ok ? 'ok' : p && !p.running ? 'err' : 'warn';
        return <g key={k} {...pick(JSON.stringify(e.h), e.h.from + " → " + e.h.to)}><title>{`${e.h.from} → ${e.h.host}:${e.h.port ?? '?'} · 근거: ${e.h.via} ${e.h.where}`}</title>
          <path d={`M${x1} ${A} C ${x1} ${top}, ${x2} ${top}, ${mk === "err" ? (x1+x2)/2 : x2} ${mk === "err" ? top : A - 2}`} fill="none" style={{ stroke: col }} strokeWidth={2} strokeDasharray={p?.ok || (p && !p.running) ? undefined : '6 4'} markerEnd={mk === "err" ? undefined : `url(#ar-${mk}-${id})`} />
          <text x={(x1 + x2) / 2} y={top + 8} textAnchor="middle" style={{ stroke: 'var(--surface)', strokeWidth: 4, paintOrder: 'stroke', fontSize: 11.5, fontWeight: 650, fill: col, fontFamily: 'var(--mono)' }}>{e.h.host}:{e.h.port ?? '?'}{p?.ok ? ' ✓' : p && !p.running ? ' ✗' : ''}</text></g>;
      })}
      {/* network buses (drawn after the vertical drops so they sit on top) */}
      {svcs.map((s, i) => { const nets = new Set(byS(s).flatMap((c) => c.networks.map((n) => n.name))); const last = Math.max(-1, ...netNames.map((n, k) => (nets.has(n) ? k : -1)));
        return last >= 0 && <line key={s} x1={cx(i) - BOX_W / 2 + 14} y1={A + Hs} x2={cx(i) - BOX_W / 2 + 14} y2={NY + last * NS + 27} style={{ stroke: 'var(--border-strong)' }} strokeWidth={2} />; })}
      {netNames.map((n, k) => { const net = topo.networks.find((x) => x.name === n); const ext = !project || net?.project !== project; const y = NY + k * NS + 16;
        return <g key={n}><text x={8} y={y - 4} style={{ stroke: 'var(--surface)', strokeWidth: 4, paintOrder: 'stroke', fontSize: 11.5, fontWeight: 650, fill: 'var(--text-2)', fontFamily: 'var(--mono)' }}>⌁ {n}{net?.internal ? ' · internal' : ''}{ext && project ? ' · 외부 네트워크' : ''} · {net?.driver}{net?.subnet ? ' · ' + net.subnet : ''}</text>
          <rect x={4} y={y} width={W - 8} height={22} rx={11} style={{ fill: 'var(--warn-bg)', stroke: 'var(--warn)' }} strokeWidth={1} />
          {svcs.map((s, i) => { const ips = byS(s).flatMap((c) => c.networks.filter((x) => x.name === n).map((x) => x.ip)).filter(Boolean); const on = byS(s).some((c) => c.networks.some((x) => x.name === n));
            return on && <g key={s} {...pick(byS(s).find(c => c.networks.some(x => x.name === n))!.name, s + " → " + n)}><circle cx={cx(i) - BOX_W / 2 + 14} cy={y + 11} r={5} style={{ fill: 'var(--warn)' }} /><text x={cx(i) - BOX_W / 2 + 24} y={y + 15} style={{ fontSize: 11, fill: 'var(--text-2)', fontFamily: 'var(--mono)' }}>{ips.length === 1 ? ips[0] : ips.length ? `${ips.length} IPs` : ''}</text></g>; })}</g>; })}
      {svcs.map((s, i) => {
        const reps = byS(s), x = cx(i) - BOX_W / 2, ports = [...new Map(reps.flatMap((c) => c.ports).map((p) => [p.host + p.target, p])).values()];
        const worst = reps.find((c) => stateColor(c) === 'var(--err)') ?? reps.find((c) => c.state !== 'running') ?? reps[0];
        return <g key={s}>
          <rect x={x} y={A} width={BOX_W} height={Hs} rx={12} style={{ fill: 'var(--surface)', stroke: stateColor(worst) }} strokeWidth={2} />
          <text x={x + 12} y={A + 21} style={{ fontSize: 14.5, fontWeight: 700, fill: 'var(--text)' }}><title>{s}</title>{clipMid(s, 20)}{reps.length > 1 ? ` ×${reps.length}` : ''}</text>
          <text x={x + 12} y={A + 38} style={{ fontSize: 11, fill: 'var(--muted)', fontFamily: 'var(--mono)' }}><title>{reps[0].image}</title>{clip(reps[0].image, 26)}</text>
          {reps.map((c, r) => <a key={c.id} href={`#/containers/${encodeURIComponent(c.name)}`} aria-label={`${c.name} ${c.health ?? c.state}`}><title>{`${c.name} · ${c.state}${c.health ? ' (' + c.health + ')' : ''}`}</title>
            <circle cx={x + 18} cy={A + 52 + r * 20} r={5} style={{ fill: stateColor(c) }} />
            <text x={x + 28} y={A + 56 + r * 20} style={{ fontSize: 11.5, fill: 'var(--text-2)', fontFamily: 'var(--mono)' }}>{c.number ? `#${c.number}` : clipMid(c.name, 16)} {c.health && c.health !== 'healthy' ? c.health : c.state}{c.health === 'healthy' ? ' ♥' : ''}</text></a>)}
          {ports.map((p, r) => <text key={r} {...pick(reps.find(c => c.ports.includes(p))!.name, p.host + " → " + p.target)} x={x + 12} y={A + 56 + reps.length * 20 + r * 17} style={{ fontSize: 11, fontWeight: 600, fill: 'var(--info)', fontFamily: 'var(--mono)' }}><title>{`${p.host} → ${p.target}`}</title>⇄ {clip(`${p.host}→${p.target}`, 25)}</text>)}
          {mountsOf(s).map((m, r) => { const label = `${m.type === 'volume' ? '◆ ' + m.name : m.type === 'bind' ? '▸ ' + m.source.split('/').pop() : '○ ' + m.type}→${m.dest}${m.rw ? '' : ' ro'}`;
            return <text key={r} {...pick(reps.find(c => c.mounts.includes(m))!.name, label)} x={x + 26} y={A + Hs + 20 + r * 19} style={{ fontSize: 11, fill: m.type === 'volume' ? 'var(--dg-violet-tx)' : 'var(--text-2)', fontFamily: 'var(--mono)' }}><title>{`${m.type} ${m.name ?? ''} ${m.source} → ${m.dest}`}</title>{clip(label, 27)}</text>; })}
        </g>;
      })}
    </svg>
  );
}
