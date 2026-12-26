import { useState } from 'react';
import { Plus, Trash2, Link2, Unlink, Radio } from 'lucide-react';
import { ACTIONS } from '../../../../packages/actions/registry';
import { SCENES } from '../../../../packages/visual/scenes/index';
import { useApi, cname } from '../lib/api';
import { PageHead, Card, NeedDocker, Cmd, Badge, Dialog, Field, Callout, RealBadge, KV, Tabs, ErrorState } from '../components/ui';
import { tr, useT } from '../lib/i18n';
import { runAction, LogBox } from '../components/actions';
import { ScenePlayer } from '../components/ScenePlayer';

const DRIVERS: Record<string, string> = { bridge: '단일 호스트 가상 스위치. 사용자 정의 bridge는 컨테이너 이름 자동 해석(내장 DNS) 제공 (권장)', host: '호스트 네트워크를 그대로 사용. 포트 게시 불필요, 격리 없음', none: '네트워크 없음. 완전 격리 실습', macvlan: '컨테이너에 물리 네트워크의 MAC/IP 부여. VMware NIC의 promiscuous 모드 필요할 수 있음', ipvlan: 'MAC 하나를 공유하며 IP만 분리. macvlan이 막힌 환경에 대안', overlay: 'Swarm 다중 호스트용 — DAC 범위 제외(소개만)' };

export default function Networks() {
  useT();
  const { data: nets, error, reload } = useApi<any[]>('/docker/networks', 6000);
  const { data: cs, error: csError, reload: reloadCs } = useApi<any[]>('/docker/containers/json', 6000);
  const [create, setCreate] = useState(false);
  const [sel, setSel] = useState<string | null>(null);
  const [tab, setTab] = useState<'map' | 'list'>('map');
  const detail = nets?.find((n) => n.Name === sel);
  return (
    <div className="page"><NeedDocker>
      <PageHead page="networks" learn={['network-drivers', 'docker-dns', 'port-mapping', 'firewall']}
        actions={<><button className="btn primary" onClick={() => setCreate(true)}><Plus />네트워크 생성</button><button className="btn" onClick={() => runAction('network.prune').then(reload).catch(() => {})}>정리</button></>} />
      <Tabs tabs={[['map', '실제 구성도'], ['list', '목록']]} value={tab} onChange={setTab} />
      {!nets && error ? <Card><ErrorState error={error} onRetry={reload} /></Card> : tab === 'map' && !cs && csError ? <Card><ErrorState error={csError} onRetry={reloadCs} /></Card> : null}
      {tab === 'map' && nets && cs && <Card title="호스트 · 브리지 · 컨테이너 · 게시된 포트" extra={<RealBadge />}><NetMap nets={nets} cs={cs} onPick={setSel} /></Card>}
      {tab === 'list' && nets && <Card pad={false}><div className="table-wrap" style={{ border: 0 }}><table className="t stack"><thead><tr><th>{tr('이름', 'Name')}</th><th>{tr('드라이버', 'Driver')}</th><th>{tr('서브넷 · 게이트웨이', 'Subnet · gateway')}</th><th>{tr('옵션', 'Options')}</th><th><span className="sr-only">{tr('작업', 'Actions')}</span></th></tr></thead><tbody>
        {nets?.map((n) => <tr key={n.Id} className={sel === n.Name ? 'sel' : ''} onClick={() => setSel(n.Name)}>
          <td className="cell-name"><button type="button" className="linkish" aria-pressed={sel === n.Name} onClick={(e) => { e.stopPropagation(); setSel(n.Name); }}><b>{n.Name}</b></button>{['bridge', 'host', 'none'].includes(n.Name) && <> <Badge>{tr('기본', 'default')}</Badge></>}</td><td data-label={tr('드라이버', 'Driver')}><Badge kind="info">{n.Driver}</Badge></td>
          <td className="mono small" data-label={tr('서브넷', 'Subnet')}>{n.IPAM?.Config?.map((c: any) => `${c.Subnet} · ${c.Gateway ?? ''}`).join(', ') || '—'}</td>
          <td className="small">{n.Internal && <Badge kind="warn">internal</Badge>} {n.EnableIPv6 && <Badge>IPv6</Badge>}</td>
          <td className="actions">{!['bridge', 'host', 'none'].includes(n.Name) && <button className="btn sm icon danger" aria-label={tr(`${n.Name} 삭제`, `Remove ${n.Name}`)} title={tr('삭제', 'Remove')} onClick={(e) => { e.stopPropagation(); runAction('network.remove', { name: n.Name }).then(reload).catch(() => {}); }}><Trash2 /></button>}</td></tr>)}
      </tbody></table></div></Card>}
      <div className="grid g2 mt">
        {detail ? <NetDetail n={detail} cs={cs ?? []} reload={reload} /> : <Card title="네트워크를 선택하세요"><p className="small muted">구성도나 목록에서 네트워크를 누르면 연결된 컨테이너, IP, 통신 테스트를 볼 수 있습니다.</p>
          <table className="t"><tbody>{Object.entries(DRIVERS).map(([d, t]) => <tr key={d}><td><code>{d}</code></td><td className="small">{t}</td></tr>)}</tbody></table></Card>}
        <ScenePlayer scene={SCENES['scene-bridge-dns']} />
      </div>
      <div className="grid g2 mt"><ScenePlayer scene={SCENES['scene-port-publishing']} /><ScenePlayer scene={SCENES['scene-firewall']} /></div>
      {create && <CreateNet onClose={() => { setCreate(false); reload(); }} />}
    </NeedDocker></div>
  );
}

/** A container's place in a network. Own keys only: a network can be called "constructor". */
const netOf = (c: any, name: string) => { const all = c.NetworkSettings?.Networks ?? {}; return Object.hasOwn(all, name) ? all[name] ?? {} : undefined; };
/** Auto layout: host on top, one column per network, containers below, published ports above. */
function NetMap({ nets, cs, onPick }: { nets: any[]; cs: any[]; onPick: (n: string) => void }) {
  const shown = nets.filter((n) => n.Name !== 'none' || cs.some((c) => netOf(c, 'none')));
  const colW = 210; const W = Math.max(760, shown.length * colW + 40);
  const byNet = shown.map((n) => ({ n, cs: cs.filter((c) => netOf(c, n.Name)) }));
  const H = 200 + Math.max(1, ...byNet.map((b) => b.cs.length)) * 64;
  return (
    <div style={{ overflowX: 'auto' }}>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', minWidth: 640, maxWidth: W, display: 'block', margin: '0 auto' }} role="img" aria-label="네트워크 구성도">
        <rect x={20} y={10} width={W - 40} height={46} rx={10} fill="var(--surface-2)" stroke="var(--border-strong)" />
        <text x={36} y={39} style={{ fontSize: 13, fontWeight: 700, fill: 'var(--text)' }}>Docker Host (eth: 호스트 네트워크) — iptables NAT</text>
        {byNet.map(({ n, cs: members }, i) => {
          const x = 30 + i * colW; const cx = x + colW / 2 - 10;
          const color = n.Driver === 'bridge' ? 'var(--warn)' : n.Driver === 'host' ? 'var(--muted)' : 'var(--concept)';
          return (
            <g key={n.Id} style={{ cursor: 'pointer' }} onClick={() => onPick(n.Name)}>
              <line x1={cx} y1={56} x2={cx} y2={100} stroke="var(--border-strong)" />
              <rect x={x} y={100} width={colW - 20} height={52} rx={10} fill="var(--warn-bg)" stroke={color} strokeWidth={2} />
              <text x={cx} y={122} textAnchor="middle" style={{ fontSize: 13, fontWeight: 700, fill: 'var(--text)' }}>{n.Name === 'bridge' ? 'docker0 (bridge)' : n.Name}</text>
              <text x={cx} y={140} textAnchor="middle" style={{ fontSize: 10.5, fill: 'var(--warn)', fontFamily: 'var(--mono)' }}>{n.Driver} {n.IPAM?.Config?.[0]?.Subnet ?? ''}</text>
              {members.map((c, j) => {
                const y = 180 + j * 64; const ip = netOf(c, n.Name)?.IPAddress;
                const ports = (c.Ports ?? []).filter((p: any) => p.PublicPort && p.IP !== '::');
                return <g key={c.Id}>
                  <line x1={cx} y1={j ? y - 14 : 152} x2={cx} y2={y} stroke={color} strokeDasharray="3 3" />
                  <rect x={x + 10} y={y} width={colW - 40} height={50} rx={8} fill="var(--ok-bg)" stroke="var(--ok)" />
                  <text x={cx} y={y + 21} textAnchor="middle" style={{ fontSize: 12, fontWeight: 650, fill: 'var(--text)' }}>{cname(c).slice(0, 22)}</text>
                  <text x={cx} y={y + 38} textAnchor="middle" style={{ fontSize: 10.5, fill: 'var(--ok)', fontFamily: 'var(--mono)' }}>{ip || 'host ns'}{ports.length ? ` · :${ports.map((p: any) => p.PublicPort).join(',')}` : ''}</text>
                </g>;
              })}
            </g>
          );
        })}
      </svg>
      <p className="small muted">bridge 네트워크에서는 veth 쌍이 각 컨테이너의 eth0과 브리지를 연결합니다. 서로 다른 사용자 정의 네트워크의 컨테이너는 직접 통신할 수 없습니다(격리).</p>
    </div>
  );
}

function NetDetail({ n, cs, reload }: { n: any; cs: any[]; reload: () => void }) {
  const { data: full, error, reload: r2 } = useApi<any>(`/docker/networks/${n.Id}`);
  const [cont, setCont] = useState('');
  const [alias, setAlias] = useState('');
  const [test, setTest] = useState({ kind: 'dns', target: '' });
  const [out, setOut] = useState<any>(null);
  const members = Object.entries(full?.Containers ?? {});
  return (
    <Card title={`네트워크: ${n.Name}`} extra={<Badge kind="info">{n.Driver}</Badge>}>
      <KV rows={[['ID', <code>{n.Id.slice(0, 12)}</code>], ['Subnet', n.IPAM?.Config?.map((c: any) => c.Subnet).join(', ')], ['Gateway', n.IPAM?.Config?.map((c: any) => c.Gateway).join(', ')], ['Internal', String(n.Internal)], ['내장 DNS', n.Name === 'bridge' ? '없음 — 컨테이너 이름 해석 안 됨 (일반 도메인은 호스트 resolv.conf 사본으로 해석)' : n.Name === 'host' ? '없음 (호스트의 DNS 설정 사용)' : n.Name === 'none' ? '없음 (네트워크 없음)' : '127.0.0.11 (컨테이너 이름 해석, 그 밖의 이름은 호스트 DNS로 전달)']]} />
      <table className="t mt"><thead><tr><th>컨테이너</th><th>IPv4</th><th>MAC</th><th /></tr></thead><tbody>
        {!full && error && <tr><td colSpan={4} className="small muted">{tr('연결된 컨테이너를 읽지 못했습니다.', 'Could not read the attached containers.')}</td></tr>}
        {members.map(([id, m]: any) => <tr key={id}><td>{m.Name}</td><td className="mono small">{m.IPv4Address}</td><td className="mono small">{m.MacAddress}</td>
          <td className="actions"><button className="btn sm icon" aria-label="연결 해제" title="disconnect" onClick={() => runAction('network.disconnect', { network: n.Name, container: m.Name }).then(() => { r2(); reload(); }).catch(() => {})}><Unlink /></button></td></tr>)}
      </tbody></table>
      {!['host', 'none'].includes(n.Name) && <div className="row mt">
        <select className="input" style={{ maxWidth: 180 }} value={cont} onChange={(e) => setCont(e.target.value)}><option value="">컨테이너 선택</option>{cs.map((c) => <option key={c.Id}>{cname(c)}</option>)}</select>
        <input className="input" style={{ maxWidth: 140 }} placeholder="별칭(선택)" value={alias} onChange={(e) => setAlias(e.target.value)} />
        <button className="btn" disabled={!cont} onClick={() => runAction('network.connect', { network: n.Name, container: cont, aliases: alias ? [alias] : undefined }).then(() => { r2(); reload(); }).catch(() => {})}><Link2 />connect</button>
      </div>}
      <hr /><h3>통신 테스트 (busybox 임시 컨테이너)</h3>
      <div className="row mt">
        <select className="input" style={{ width: 120 }} value={test.kind} onChange={(e) => setTest({ ...test, kind: e.target.value })}><option value="dns">nslookup</option><option value="ping">ping</option><option value="http">HTTP</option></select>
        <input className="input mono" style={{ maxWidth: 220 }} placeholder="컨테이너 이름 또는 IP" value={test.target} onChange={(e) => setTest({ ...test, target: e.target.value })} />
        <button className="btn primary" disabled={!test.target} onClick={async () => { setOut({ running: true }); try { setOut(await runAction('network.test', { network: n.Name, ...test }, { quiet: true })); } catch (e) { setOut({ ok: false, out: (e as Error).message }); } }}><Radio />테스트</button>
      </div>
      {out && (out.running ? <div className="small muted mt">실행 중… (처음이면 busybox 이미지를 받습니다)</div> : <><Callout kind={out.ok ? 'ok' : 'err'}>{out.ok ? '성공' : '실패'}{!out.ok && n.Name === 'bridge' && test.kind === 'dns' ? ' — 기본 bridge에서는 컨테이너 이름이 자동으로 해석되지 않습니다(일반 도메인은 해석됨). 사용자 정의 네트워크에서 다시 해 보세요.' : ''}</Callout><LogBox text={out.out ?? ''} max={160} /></>)}
    </Card>
  );
}

function CreateNet({ onClose }: { onClose: () => void }) {
  const [a, setA] = useState({ name: 'dac-net', driver: 'bridge', subnet: '', gateway: '', internal: false, ipv6: false, parent: '' });
  const set = (k: string, v: unknown) => setA({ ...a, [k]: v });
  return (
    <Dialog title="네트워크 생성" onClose={onClose} footer={<><button className="btn" onClick={onClose}>취소</button><button className="btn primary" disabled={!a.name} onClick={() => runAction('network.create', a).then(onClose).catch(() => {})}>생성</button></>}>
      <div className="form-grid">
        <Field label="이름"><input className="input mono" value={a.name} onChange={(e) => set('name', e.target.value)} /></Field>
        <Field label="드라이버" hint={DRIVERS[a.driver]}><select className="input" value={a.driver} onChange={(e) => set('driver', e.target.value)}>{['bridge', 'macvlan', 'ipvlan'].map((d) => <option key={d}>{d}</option>)}</select></Field>
        <Field label="Subnet (선택)" hint="예: 172.30.0.0/16"><input className="input mono" value={a.subnet} onChange={(e) => set('subnet', e.target.value)} /></Field>
        <Field label="Gateway (선택)"><input className="input mono" value={a.gateway} onChange={(e) => set('gateway', e.target.value)} /></Field>
        {a.driver !== 'bridge' && <Field label="parent 인터페이스" hint="예: ens33"><input className="input mono" value={a.parent} onChange={(e) => set('parent', e.target.value)} /></Field>}
        <label className="check"><input type="checkbox" checked={a.internal} onChange={(e) => set('internal', e.target.checked)} />--internal (외부 통신 차단)</label>
        <label className="check"><input type="checkbox" checked={a.ipv6} onChange={(e) => set('ipv6', e.target.checked)} />--ipv6</label>
      </div>
      <Cmd cmd={ACTIONS['network.create'].cli(a)} />
    </Dialog>
  );
}
