import { useEffect, useState } from 'react';
import { Cpu, MemoryStick, HardDrive, Network, Clock, Box, Layers, Database, Boxes, ArrowRight, GraduationCap, Server, History as HistoryIcon, Radio } from 'lucide-react';
import { ACTIONS } from '../../../../packages/actions/registry';
import { useApi, get, fmtBytes, fmtAgo, fmtDur, useWs, resumeEvents } from '../lib/api';
import { useStatus, go, engineUp } from '../lib/state';
import { L, tr, useT } from '../lib/i18n';
import { PageHead, Card, Kpi, Meter, Spark, Badge, RealBadge, NeedDocker, KV, Section, ErrorState } from '../components/ui';

// Information order: Docker Engine state first (what an operator acts on), host resources second.
// The Easy Center next step stays one click away in the page header instead of above the live data.
export default function Dashboard() {
  useT();
  const s = useStatus();
  const { data: easy } = useApi<any[]>('/easy');
  const next = easy?.find((x) => x.progress?.status !== 'done');
  const done = easy?.filter((x) => x.progress?.status === 'done').length ?? 0;

  return (
    <div className="page">
      <PageHead page="dashboard" learn={['docker-overview', 'docker-architecture']}
        actions={easy && next && <button className="btn" onClick={() => go('easy/' + next.id)} title={L(next.title)}>
          <GraduationCap />{tr('다음 실습', 'Next lab')}<span className="pill">{done}/{easy.length}</span><span className="ellipsis" style={{ maxWidth: 220 }}>{L(next.title)}</span><ArrowRight /></button>} />
      <Section title="Docker Engine" extra={engineUp(s) && <RealBadge />} />
      <NeedDocker><DockerSection /></NeedDocker>
      <Section title={tr('호스트 시스템', 'Host system')} extra={<RealBadge />} />
      <HostSection />
    </div>
  );
}

function HostSection() {
  const { data: sys } = useApi<any>('/system', 15000);
  const [cpu, setCpu] = useState<number[]>([]);
  useEffect(() => {
    const tick = async () => { const r = await get('/system/cpu').catch(() => null); if (r) setCpu((c) => [...c.slice(-59), r.cpu]); };
    tick(); const i = setInterval(tick, 2000); return () => clearInterval(i);
  }, []);
  if (!sys) return <div className="grid g4">{[0, 1, 2, 3].map((i) => <div key={i} className="card" style={{ padding: 16, minHeight: 180 }}><span className="skel" style={{ width: '40%', height: 14 }} /><span className="skel" style={{ height: 12 }} /><span className="skel" style={{ height: 12, width: '70%' }} /></div>)}</div>;
  const ramPct = (100 * (sys.mem.total - sys.mem.available)) / sys.mem.total;
  return (
    <div className="grid g4">
      <Card title={tr('운영체제', 'Operating system')} icon={<Clock size={16} />}><KV rows={[['OS', sys.os.name], ['Kernel', <code>{sys.kernel}</code>], [tr('가상화', 'Virtualization'), <Badge kind={sys.virt !== 'none' ? 'info' : undefined}>{sys.virt}</Badge>], [tr('가동 시간', 'Uptime'), fmtDur(sys.uptime)], [tr('아키텍처', 'Architecture'), sys.arch]]} /></Card>
      <Card title={tr(`CPU · ${sys.cpu.cores}코어`, `CPU · ${sys.cpu.cores} cores`)} icon={<Cpu size={16} />}>
        <Spark data={cpu} max={100} label={tr('사용률 (2초 간격)', 'Usage (every 2 s)')} height={70} fmt={(v) => v.toFixed(1) + '%'} />
        <div className="small muted mt ellipsis" title={sys.cpu.model}>{sys.cpu.model}</div>
        <div className="small muted num">load avg {sys.cpu.load.map((l: number) => l.toFixed(2)).join(' / ')}</div>
      </Card>
      <Card title={tr('메모리', 'Memory')} icon={<MemoryStick size={16} />}>
        <div className="col">
          <div className="row small"><span>RAM</span><span className="spacer" /><b className="num">{fmtBytes(sys.mem.total - sys.mem.available)} / {fmtBytes(sys.mem.total)}</b></div>
          <Meter pct={ramPct} label="RAM" />
          <div className="row small"><span>Swap</span><span className="spacer" /><b className="num">{fmtBytes(sys.mem.swapTotal - sys.mem.swapFree)} / {fmtBytes(sys.mem.swapTotal)}</b></div>
          <Meter pct={sys.mem.swapTotal ? (100 * (sys.mem.swapTotal - sys.mem.swapFree)) / sys.mem.swapTotal : 0} label="Swap" />
        </div>
      </Card>
      <Card title={tr('디스크 · 네트워크', 'Disk & network')} icon={<HardDrive size={16} />}>
        <div className="col">
          {sys.disks.map((d: any) => <div key={d.path}><div className="row small"><code>{d.path}</code><span className="spacer" /><b className="num">{tr(`${fmtBytes(d.avail)} 여유`, `${fmtBytes(d.avail)} free`)}</b></div><Meter pct={(100 * d.used) / d.size} label={d.path} /></div>)}
          {sys.nets.filter((n: any) => n.addrs.length).slice(0, 4).map((n: any) => <div key={n.name} className="row small" style={{ flexWrap: 'nowrap' }}><Network size={14} className="muted" /><code className="nowrap">{n.name}</code><span className="ellipsis muted" title={n.addrs[0]}>{n.addrs[0]}</span></div>)}
        </div>
      </Card>
    </div>
  );
}

function DockerSection() {
  const { data: info, error, reload } = useApi<any>('/docker/info', 10000);
  const { data: df } = useApi<any>('/docker/system/df', 30000);
  const { data: compose } = useApi<any>('/cli/compose-ls', 30000);
  const { data: jobs } = useApi<any[]>('/jobs?limit=8', 10000);
  const { data: nets } = useApi<any[]>('/docker/networks', 30000);
  const [events, setEvents] = useState<any[]>([]);
  useWs('/events', (e) => e.Type && setEvents((x) => [e, ...x].slice(0, 30)), resumeEvents);
  if (!info && error) return <ErrorState error={error} onRetry={reload} />;
  if (!info) return <div className="kpis">{[0, 1, 2, 3].map((i) => <div key={i} className="card kpi"><span className="skel" style={{ width: '50%', height: 12 }} /><span className="skel" style={{ width: '30%', height: 26 }} /></div>)}</div>;
  const sumSize = (xs: any[] = [], k = 'Size') => xs.reduce((a, x) => a + (x[k] ?? x.UsageData?.Size ?? 0), 0);
  const dfRows = df ? [
    { label: tr('이미지', 'Images'), size: df.LayersSize ?? sumSize(df.Images), reclaim: sumSize((df.Images ?? []).filter((i: any) => !i.Containers)), n: df.Images?.length ?? 0 },
    { label: tr('컨테이너(쓰기 레이어)', 'Containers (writable layer)'), size: sumSize(df.Containers, 'SizeRw'), reclaim: sumSize((df.Containers ?? []).filter((c: any) => c.State !== 'running'), 'SizeRw'), n: df.Containers?.length ?? 0 },
    { label: tr('로컬 볼륨', 'Local volumes'), size: (df.Volumes ?? []).reduce((a: number, v: any) => a + Math.max(0, v.UsageData?.Size ?? 0), 0), reclaim: (df.Volumes ?? []).filter((v: any) => !v.UsageData?.RefCount).reduce((a: number, v: any) => a + Math.max(0, v.UsageData?.Size ?? 0), 0), n: df.Volumes?.length ?? 0 },
    { label: tr('빌드 캐시', 'Build cache'), size: sumSize(df.BuildCache), reclaim: sumSize((df.BuildCache ?? []).filter((b: any) => !b.InUse)), n: df.BuildCache?.length ?? 0 },
  ] : [];
  const maxDf = Math.max(1, ...dfRows.map((r) => r.size));
  const dangling = df ? (df.Images ?? []).filter((i: any) => !i.RepoTags?.length || i.RepoTags?.[0] === '<none>:<none>').length : '—';
  const userNets = nets ? nets.filter((n) => !['bridge', 'host', 'none'].includes(n.Name)).length : '—';
  const projects = Array.isArray(compose?.data) ? compose.data : null;
  return (
    <>
      <div className="kpis">
        <Kpi icon={<Box />} label={tr('실행 중 컨테이너', 'Running containers')} value={info.ContainersRunning} tone={info.ContainersRunning ? 'ok' : undefined}
          sub={tr(`중지 ${info.ContainersStopped} · 일시정지 ${info.ContainersPaused}`, `${info.ContainersStopped} stopped, ${info.ContainersPaused} paused`)} onClick={() => go('containers')} />
        <Kpi icon={<Layers />} label={tr('이미지', 'Images')} value={info.Images} sub={tr(`dangling ${dangling}개`, `${dangling} dangling`)} tone={dangling && df ? 'warn' : undefined} onClick={() => go('images')} />
        <Kpi icon={<Database />} label={tr('볼륨 / 네트워크', 'Volumes / networks')} value={`${df?.Volumes?.length ?? '—'} / ${nets?.length ?? '—'}`} sub={tr(`사용자 정의 네트워크 ${userNets}개`, `${userNets} user-defined networks`)} onClick={() => go('volumes')} />
        <Kpi icon={<Boxes />} label={tr('Compose 프로젝트', 'Compose projects')} value={projects ? projects.length : '—'} sub={projects ? projects.map((p: any) => p.Name).join(', ') || tr('없음', 'none') : '—'} onClick={() => go('compose')} />
      </div>
      <div className="grid g-side mt">
        <Card title={tr('Docker 디스크 사용량', 'Docker disk usage')} icon={<HardDrive size={16} />} extra={<code className="small muted">GET /system/df</code>}>
          <div className="col" style={{ gap: 12 }}>
            {!df && [0, 1, 2, 3].map((i) => <span key={i} className="skel" style={{ height: 22 }} />)}
            {dfRows.map((r) => <div key={r.label}>
              <div className="row small"><b>{r.label}</b><span className="muted num">{tr(`${r.n}개`, `${r.n}`)}</span><span className="spacer" /><span className="num">{fmtBytes(r.size)}</span><span className="muted num">{tr('회수 가능', 'reclaimable')} {fmtBytes(r.reclaim)}</span></div>
              <div className="meter" style={{ height: 10 }}><i style={{ width: `${(100 * r.size) / maxDf}%` }} /></div>
            </div>)}
            {info.Driver === 'overlayfs' && <div className="small muted">{tr('containerd image store를 쓰는 Engine에서는 이미지 데이터가', 'With the containerd image store, image data also lives in')} <code>/var/lib/containerd</code>{tr('에도 저장됩니다.', '.')}</div>}
            <div className="row"><button className="btn sm" onClick={() => go('engine/prune')}>{tr('자원 정리', 'Clean up')}<ArrowRight /></button></div>
          </div>
        </Card>
        <Card title={tr('실시간 Docker 이벤트', 'Live Docker events')} icon={<Radio size={16} />} extra={<code className="small muted">GET /events</code>}>
          <div className="col" style={{ gap: 4, maxHeight: 268, overflowY: 'auto' }}>
            {events.length === 0 && <div className="state" style={{ padding: '18px 8px' }}><p>{tr('아직 받은 이벤트가 없습니다. 컨테이너를 시작·중지하면 여기에 바로 표시됩니다.', 'No events received yet. Start or stop a container and it appears here.')}</p></div>}
            {events.map((e, i) => <div key={i} className="row small" style={{ flexWrap: 'nowrap' }}><span className="muted num nowrap">{new Date(e.time * 1000).toLocaleTimeString()}</span><Badge kind={e.Action === 'die' || e.Action === 'kill' || e.Action === 'oom' ? 'warn' : undefined}>{e.Type}</Badge><b className="nowrap">{e.Action}</b><span className="ellipsis muted">{e.Actor?.Attributes?.name ?? e.Actor?.ID?.slice(0, 12)}</span></div>)}
          </div>
        </Card>
      </div>
      <div className="grid g2 mt">
        <Card title={tr('최근 작업', 'Recent actions')} icon={<HistoryIcon size={16} />} extra={<a href="#/history" className="small">{tr('전체 기록', 'All history')}</a>}>
          <div className="col" style={{ gap: 6 }}>
            {(jobs ?? []).map((j) => <div key={j.id} className="row small" style={{ flexWrap: 'nowrap' }}>
              <Badge kind={j.status === 'success' ? 'ok' : j.status === 'failed' ? 'err' : 'info'}>{j.status === 'success' ? tr('성공', 'OK') : j.status === 'failed' ? tr('실패', 'Failed') : j.status}</Badge>
              <b className="nowrap">{L(ACTIONS[j.action]?.title) || j.title}</b><code className="ellipsis muted">{j.cli.split('\n')[0]}</code><span className="spacer" /><span className="muted nowrap">{fmtAgo(j.started_at)}</span></div>)}
            {jobs && !jobs.length && <div className="small muted">{tr('아직 DAC에서 실행한 작업이 없습니다.', 'DAC has not run any actions yet.')}</div>}
          </div>
        </Card>
        <Card title={tr('Engine 구성', 'Engine configuration')} icon={<Server size={16} />} extra={<code className="small muted">GET /info</code>}>
          <KV rows={[
            ['Server', <span className="num">{info.ServerVersion} <span className="muted">· {info.OperatingSystem}</span></span>],
            ['Storage', <span>{info.Driver}{(info.DriverStatus ?? []).length > 0 && <span className="muted"> · {(info.DriverStatus ?? []).map((d: string[]) => d.join(': ')).join(', ')}</span>}</span>],
            ['Cgroup', `v${info.CgroupVersion} · ${info.CgroupDriver}`],
            ['Runtime', info.DefaultRuntime],
            ['Logging', info.LoggingDriver],
            ['Docker Root', <code>{info.DockerRootDir}</code>],
          ]} />
        </Card>
      </div>
    </>
  );
}
