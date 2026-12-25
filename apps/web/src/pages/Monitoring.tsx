import { useEffect, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { useApi, useWs, fmtBytes, resumeEvents, cname } from '../lib/api';
import { PageHead, Card, Tabs, Badge, Meter, StateBadge, RealBadge, NeedDocker, Empty, Cmd, Kpi, ErrorState } from '../components/ui';
import { useStats } from '../components/StatsPanel';

type Tab = 'live' | 'events' | 'disk';

export default function Monitoring() {
  const [tab, setTab] = useState<Tab>('live');
  return (
    <div className="page">
      <PageHead page="monitoring" learn={['container-lifecycle', 'docker-daemon']} />
      <Tabs value={tab} onChange={setTab} tabs={[['live', '컨테이너 자원'], ['events', '이벤트'], ['disk', '디스크 사용량']]} />
      <div className="mt"><NeedDocker>{tab === 'live' ? <Live /> : tab === 'events' ? <Events /> : <Disk />}</NeedDocker></div>
    </div>
  );
}

type Sample = { cpu: number; mem: number; limit: number; pids?: number };

function Live() {
  const { data: list, error, reload } = useApi<any[]>('/docker/containers/json?all=1', 5000);
  const { data: sys } = useApi<any>('/system', 5000);
  const [stats, setStats] = useState<Record<string, Sample>>({});
  const running = (list ?? []).filter((c) => c.State === 'running');
  const sum = (ids: string[], k: keyof Sample) => ids.reduce((a, id) => a + ((stats[id]?.[k] as number) ?? 0), 0);
  const known = (v: string) => (list && (!running.length || running.some((c) => stats[c.Id])) ? v : '—'); // no sample yet is not 0
  const memTotal = sys?.mem?.total ?? 0;
  const contMem = sum(running.map((c) => c.Id), 'mem');
  const byProject = new Map<string, any[]>(); // a Map: the name comes from a label and can be "constructor"
  for (const c of list ?? []) { const p = c.Labels?.['com.docker.compose.project']; if (p) byProject.set(p, [...(byProject.get(p) ?? []), c]); }
  const projects = [...byProject];
  return (
    <>
      <div className="grid g4 mb">
        <Kpi label="실행 중" value={list ? `${running.length} / ${list.length}` : '—'} sub="컨테이너" />
        <Kpi label="컨테이너 CPU 합계" value={known(sum(running.map((c) => c.Id), 'cpu').toFixed(1) + '%')} sub={`호스트 ${sys?.cpu?.cores ?? '?'}코어 = ${sys?.cpu ? sys.cpu.cores * 100 : '?'}% · 호스트 사용 ${sys?.cpuPercent?.toFixed?.(1) ?? '?'}%`} />
        <Kpi label="컨테이너 메모리 합계" value={known(fmtBytes(contMem))} sub={memTotal ? `호스트 ${fmtBytes(memTotal)} 중 ${known(((100 * contMem) / memTotal).toFixed(1) + '%')}` : '—'} />
        <Kpi label="호스트 메모리 사용" value={memTotal ? `${((100 * (memTotal - sys.mem.available)) / memTotal).toFixed(0)}%` : '…'} sub="컨테이너도 결국 호스트 프로세스" />
      </div>
      <Card title="컨테이너별 자원" extra={<RealBadge />}>
        {!list && error ? <ErrorState error={error} onRetry={reload} /> : list && !list.length ? <Empty title="컨테이너가 없습니다" /> : <div className="table-wrap"><table className="t">
          <thead><tr><th>이름</th><th>상태</th><th>CPU</th><th>메모리 (제한 대비)</th><th>PIDs</th><th>재시작</th></tr></thead>
          <tbody>{(list ?? []).map((c) => <Row key={c.Id} c={c} onSample={(s) => setStats((x) => ({ ...x, [c.Id]: s }))} />)}</tbody></table></div>}
        <p className="small muted mt">stats 스트림은 실행 중인 컨테이너만 구독합니다. CPU 100% = 코어 1개를 꽉 쓴 상태.</p>
      </Card>
      {projects.length > 0 && <Card title="Compose 프로젝트별 합계" extra={<span className="small muted">라벨 com.docker.compose.project 기준</span>}>
        <div className="table-wrap"><table className="t"><thead><tr><th>프로젝트</th><th>서비스</th><th>CPU</th><th>메모리</th></tr></thead><tbody>
          {projects.map(([p, cs]) => { const ids = cs.map((c) => c.Id); return <tr key={p}><td><b>{p}</b></td><td className="small">{cs.filter((c) => c.State === 'running').length}/{cs.length} 실행</td><td className="mono small">{sum(ids, 'cpu').toFixed(1)}%</td><td className="mono small">{fmtBytes(sum(ids, 'mem'))}</td></tr>; })}
        </tbody></table></div>
        <Cmd cmd="docker compose stats" />
      </Card>}
    </>
  );
}

function Row({ c, onSample }: { c: any; onSample: (s: Sample) => void }) {
  const up = c.State === 'running';
  const s = useStats(up ? c.Id : null, 2);
  const last = s[s.length - 1];
  const { data: ins } = useApi<any>(`/docker/containers/${c.Id}/json`, 15000);
  useEffect(() => { if (last) onSample(last); }, [last?.t]); // eslint-disable-line react-hooks/exhaustive-deps
  const limited = ins?.HostConfig?.Memory > 0;
  const health = ins?.State?.Health;
  return (
    <tr>
      <td><a href={'#/containers/' + c.Id}><b>{cname(c)}</b></a><div className="small muted mono ellipsis" style={{ maxWidth: 220 }}>{c.Image}</div></td>
      <td><StateBadge state={c.State} health={health?.Status} />{health?.Log?.length > 0 && <div className="small muted ellipsis" style={{ maxWidth: 200 }} title={health.Log.at(-1).Output}>health: exit {health.Log.at(-1).ExitCode}</div>}</td>
      <td className="mono small nowrap">{up ? (last ? last.cpu.toFixed(1) + '%' : '…') : '—'}</td>
      <td style={{ minWidth: 180 }}>{up && last ? <><div className="small mono">{fmtBytes(last.mem)} / {limited ? fmtBytes(last.limit) : '제한 없음'}</div>{limited && <Meter pct={(100 * last.mem) / last.limit} label="memory" />}</> : '—'}</td>
      <td className="mono small">{up ? last?.pids ?? '…' : '—'}</td>
      <td>{ins ? <Badge kind={ins.RestartCount > 0 ? 'warn' : undefined}>{ins.RestartCount}</Badge> : null}</td>
    </tr>
  );
}

const TYPES = ['container', 'image', 'network', 'volume', 'builder'];
const TYPE_COLOR: Record<string, string> = { container: '#2496ED', image: '#9333EA', network: '#D97706', volume: '#16A34A', builder: '#DB2777' };

function Events() {
  const [ev, setEv] = useState<any[]>([]);
  const [paused, setPaused] = useState(false);
  const [types, setTypes] = useState<string[]>(TYPES);
  const [q, setQ] = useState('');
  useWs('/events', (e) => { if (e.Type && !paused) setEv((x) => [e, ...x].slice(0, 300)); }, resumeEvents);
  const shown = ev.filter((e) => types.includes(e.Type) && (!q || `${e.Action} ${e.Actor?.Attributes?.name ?? ''} ${e.Actor?.ID ?? ''}`.toLowerCase().includes(q.toLowerCase())));
  const now = Date.now() / 1000; const span = 600;
  return (
    <Card title="Docker 이벤트" extra={<span className="row"><RealBadge /><button className="btn sm" onClick={() => setPaused(!paused)}>{paused ? <><Play />재개</> : <><Pause />일시정지</>}</button></span>}>
      <div className="row mb">{TYPES.map((t) => <button key={t} className={'btn sm ' + (types.includes(t) ? 'primary' : '')} aria-pressed={types.includes(t)} onClick={() => setTypes((x) => (x.includes(t) ? x.filter((y) => y !== t) : [...x, t]))}>{t}</button>)}<span className="spacer" /><input className="input" style={{ width: 220 }} placeholder="동작·이름 검색 (start, die…)" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      <svg viewBox="0 0 600 44" style={{ width: '100%' }} role="img" aria-label="최근 10분 이벤트 타임라인">
        <line x1={0} y1={30} x2={600} y2={30} stroke="var(--border)" />
        {[0, 2, 4, 6, 8, 10].map((m) => <text key={m} x={600 - m * 60} y={42} textAnchor={m === 0 ? 'end' : m === 10 ? 'start' : 'middle'} style={{ fontSize: 7, fill: 'var(--muted)' }}>{m ? `-${m}분` : '지금'}</text>)}
        {shown.filter((e) => now - e.time < span).map((e, i) => <circle key={i} cx={600 - ((now - e.time) / span) * 600} cy={18} r={4} fill={TYPE_COLOR[e.Type] ?? '#64748B'} opacity={0.8}><title>{e.Type} {e.Action} {e.Actor?.Attributes?.name}</title></circle>)}
      </svg>
      <div className="col mt" style={{ gap: 4, maxHeight: 460, overflow: 'auto' }}>
        {shown.length === 0 && <div className="small muted">받은 이벤트가 없습니다 (연결할 때 최근 10분 것부터 읽습니다). 컨테이너를 시작·중지해 보세요.</div>}
        {shown.map((e, i) => <div key={i} className="row small" style={{ flexWrap: 'nowrap' }}><span className="muted mono nowrap">{new Date(e.time * 1000).toLocaleTimeString()}</span><Badge>{e.Type}</Badge><b className="nowrap">{e.Action}</b><span className="ellipsis muted">{e.Actor?.Attributes?.name ?? e.Actor?.ID?.slice(0, 12)}</span>{e.Actor?.Attributes?.exitCode && <Badge kind={e.Actor.Attributes.exitCode === '0' ? 'ok' : 'err'}>exit {e.Actor.Attributes.exitCode}</Badge>}</div>)}
      </div>
      <Cmd cmd="docker system events --since 10m" api="GET /events?since=…" />
    </Card>
  );
}

function Disk() {
  const { data: df, error, reload } = useApi<any>('/docker/system/df', 15000);
  if (!df) return error ? <Card title="docker system df"><ErrorState error={error} onRetry={reload} /></Card> : <Card title="docker system df"><span className="skel" style={{ height: 22 }} /></Card>;
  const rows: [string, number, number, string][] = [
    ['이미지', (df.Images ?? []).reduce((a: number, i: any) => a + i.Size, 0), (df.Images ?? []).filter((i: any) => !i.Containers).reduce((a: number, i: any) => a + i.Size, 0), 'images'],
    ['컨테이너 (쓰기 레이어)', (df.Containers ?? []).reduce((a: number, c: any) => a + (c.SizeRw ?? 0), 0), (df.Containers ?? []).filter((c: any) => c.State !== 'running').reduce((a: number, c: any) => a + (c.SizeRw ?? 0), 0), 'containers'],
    ['볼륨', (df.Volumes ?? []).reduce((a: number, v: any) => a + Math.max(0, v.UsageData?.Size ?? 0), 0), (df.Volumes ?? []).filter((v: any) => !v.UsageData?.RefCount).reduce((a: number, v: any) => a + Math.max(0, v.UsageData?.Size ?? 0), 0), 'volumes'],
    ['빌드 캐시', (df.BuildCache ?? []).reduce((a: number, b: any) => a + b.Size, 0), (df.BuildCache ?? []).filter((b: any) => !b.InUse).reduce((a: number, b: any) => a + b.Size, 0), 'build'],
  ];
  const total = rows.reduce((a, r) => a + r[1], 0) || 1;
  const COLORS = ['#9333EA', '#2496ED', '#16A34A', '#DB2777'];
  return (
    <Card title="docker system df" extra={<RealBadge />}>
      <div style={{ display: 'flex', height: 22, borderRadius: 6, overflow: 'hidden', background: 'var(--border)' }} role="img" aria-label="유형별 디스크 사용 비율">
        {rows.map((r, i) => r[1] > 0 && <div key={r[0]} style={{ width: `${(100 * r[1]) / total}%`, background: COLORS[i] }} title={`${r[0]} ${fmtBytes(r[1])}`} />)}
      </div>
      <div className="table-wrap mt"><table className="t"><thead><tr><th>유형</th><th>사용</th><th>회수 가능</th><th /></tr></thead><tbody>
        {rows.map((r, i) => <tr key={r[0]}><td><span className="row" style={{ flexWrap: 'nowrap' }}><span style={{ width: 10, height: 10, borderRadius: 3, background: COLORS[i], flex: 'none' }} />{r[0]}</span></td><td className="mono small">{fmtBytes(r[1])}</td><td className="mono small">{fmtBytes(r[2])}</td><td className="actions">{r[3] !== 'build' ? <a className="btn sm" href={'#/' + r[3]}>보기</a> : <a className="btn sm" href="#/build">보기</a>}</td></tr>)}
      </tbody></table></div>
      <p className="small muted mt">"회수 가능" = 사용 중인 컨테이너가 없는 항목. 정리는 Engine & Security → 시스템 정리에서 미리보기 후 실행합니다.</p>
      <Cmd cmd="docker system df -v" api="GET /system/df" />
    </Card>
  );
}
