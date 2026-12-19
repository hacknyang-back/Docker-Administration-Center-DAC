import { useState } from 'react';
import { ACTIONS } from '../../../../packages/actions/registry';
import { SCENES } from '../../../../packages/visual/scenes/index';
import { useApi } from '../lib/api';
import { go, useStatus, engineUp } from '../lib/state';
import { L } from '../lib/i18n';
import { PageHead, Card, Tabs, KV, Cmd, RealBadge, ConceptBadge, NeedDocker, Badge } from '../components/ui';
import { ScenePlayer } from '../components/ScenePlayer';
import { Topology } from '../components/Topology';
import { studioRoute } from './Compose';

export default function Architecture({ route }: { route: { parts: string[] } }) {
  const tab = (route.parts[1] as 'concept' | 'real' | 'flow') || 'concept';
  return (
    <div className="page">
      <PageHead page="architecture" learn={['docker-architecture', 'docker-daemon', 'engine-api', 'namespaces']} />
      <Tabs tabs={[['concept', '개념'], ['real', '실제 구성'], ['flow', '명령 흐름']]} value={tab} onChange={(t) => go('architecture/' + t)} />
      {tab === 'concept' && <div className="col" style={{ gap: 16 }}><ScenePlayer scene={SCENES['scene-architecture']} /><div className="grid g2"><ScenePlayer scene={SCENES['scene-vm-container']} /><ScenePlayer scene={SCENES['scene-namespaces']} /></div></div>}
      {tab === 'real' && <Real />}
      {tab === 'flow' && <Flow />}
    </div>
  );
}

function Real() {
  const s = useStatus();
  const ok = !!s && engineUp(s);
  const { data: info } = useApi<any>(ok ? '/docker/info' : null);
  const v = s?.version;
  const comp = (n: string) => v?.Components?.find((c: any) => c.Name === n)?.Version ?? '—';
  if (!s) return null;
  if (!ok) return <NeedDocker>{null}</NeedDocker>;
  const boxes: [string, string, string][] = [
    ['CLI · DAC', `API ${s.apiVersion ?? '—'}`, 'var(--dg-blue-bg)'], ['Engine API', s?.socketPath ?? '/var/run/docker.sock', 'var(--dg-gray-bg)'], ['dockerd', `Engine ${v?.Version ?? '—'}`, 'var(--dg-green-bg)'],
    ['containerd', comp('containerd'), 'var(--dg-amber-bg)'], ['runc', comp('runc'), 'var(--dg-violet-bg)'], ['컨테이너', info ? `${info.ContainersRunning} running / ${info.Containers}` : '—', 'var(--dg-green-bg)'],
  ];
  return (
    <div className="col" style={{ gap: 16 }}>
    <div>
      <h2 style={{ fontSize: 17, margin: "4px 0 2px" }}>실행 중인 구성 (토폴로지)</h2>
      <p className="small muted mb">DAC에서 만든 것뿐 아니라 터미널의 <code>docker run</code>·<code>docker compose</code>로 만든 자원도 Engine에서 직접 읽어 그립니다. Compose 프로젝트는 하나의 경계로 묶입니다.</p>
      <Topology onOpen={(c) => go(studioRoute(c))} />
    </div>
    <div className="grid g-side">
      <Card title="지금 이 VM의 Docker 구성" extra={<RealBadge />}>
        <svg viewBox="0 0 720 170" style={{ width: '100%' }} role="img" aria-label="실제 구성도">
          {boxes.map(([t, sub, fill], i) => <g key={t}><rect x={8 + i * 118} y={50} width={104} height={70} rx={10} fill={fill} stroke="var(--dg-line)" />
            <text x={60 + i * 118} y={80} textAnchor="middle" style={{ fontSize: 13.5, fontWeight: 700, fill: 'var(--text)' }}>{t}</text>
            <text x={60 + i * 118} y={100} textAnchor="middle" style={{ fontSize: 10, fill: 'var(--text-2)', fontFamily: 'var(--mono)' }}>{sub.length > 17 ? '…' + sub.slice(-16) : sub}</text>
            {i < boxes.length - 1 && <path d={`M${112 + i * 118} 85 l6 0`} stroke="#2496ED" strokeWidth={2} markerEnd="url(#ah)" />}</g>)}
          <defs><marker id="ah" markerWidth="6" markerHeight="6" refX="3" refY="3" orient="auto"><path d="M0,0 L6,3 L0,6 z" fill="#2496ED" /></marker></defs>
          <text x={360} y={30} textAnchor="middle" style={{ fontSize: 12, fill: 'var(--muted)' }}>HTTP over Unix socket → gRPC → OCI runtime</text>
          <text x={360} y={152} textAnchor="middle" style={{ fontSize: 12, fill: 'var(--muted)' }}>{info ? `Storage: ${info.Driver} · cgroup v${info.CgroupVersion} (${info.CgroupDriver}) · Runtime: ${info.DefaultRuntime}` : '—'}</text>
        </svg>
        <KV rows={[['Engine', v?.Version], ['API (협상됨)', `${s.apiVersion ?? '—'} (최소 ${v?.MinAPIVersion ?? '—'})`], ['containerd', comp('containerd')], ['runc', comp('runc')], ['Context', s?.contextName], ['Socket', <code>{s?.socketPath}</code>],
          ['Storage driver', <>{info?.Driver} <span className="small muted">{info?.DriverStatus?.map((d: string[]) => d.join('=')).join(' ')}</span></>], ['Docker Root', <code>{info?.DockerRootDir}</code>], ['Security', info?.SecurityOptions?.join(', ')], ['Logging', info?.LoggingDriver], ['Compose / Buildx', `${s?.compose ?? '—'} / ${s?.buildx ?? '—'}`]]} />
      </Card>
      <Card title="직접 확인"><Cmd cmd={'docker version\ndocker info\ncurl --unix-socket /var/run/docker.sock http://localhost/version'} /><p className="small muted">DAC도 이 소켓으로 Engine API를 호출합니다. 상단 "API" 칩의 값은 시작 시 <code>GET /version</code>으로 협상한 결과입니다.</p></Card>
    </div>
    </div>
  );
}

const FLOWS: Record<string, { action: string; args: any; steps: [string, string][] }> = {
  run: { action: 'container.run', args: { image: 'nginx:alpine', name: 'web', ports: ['127.0.0.1:8080:80'] }, steps: [['docker CLI', '인자를 파싱해 컨테이너 설정(JSON)을 만든다'], ['Engine API', 'POST /containers/create (이미지가 없으면 404 → CLI가 POST /images/create로 pull한 뒤 다시 create)'], ['dockerd', '설정 저장, 쓰기 레이어(스냅샷)·볼륨 준비 → 201 + 컨테이너 ID'], ['Engine API', 'POST /containers/{id}/start'], ['dockerd', '네트워크 준비: network namespace, veth, IP, 포트 게시(기본 설정에서는 iptables 규칙·docker-proxy)'], ['containerd', 'task 생성 → 컨테이너마다 shim 실행'], ['runc', 'namespaces·cgroups 설정 후 프로세스 실행, 자신은 종료 → start 응답 204']] },
  pull: { action: 'image.pull', args: { image: 'nginx:alpine' }, steps: [['docker CLI', '이름을 docker.io/library/nginx:alpine 으로 정규화'], ['Engine API', 'POST /images/create?fromImage=…&tag=… (JSON 스트림)'], ['dockerd', '레지스트리에 인증 토큰 요청 → 인덱스/매니페스트 조회 → 내 플랫폼 선택'], ['dockerd → containerd', 'config(JSON)와 없는 레이어 blob만 병렬로 받아 digest 확인 후 content store에 저장'], ['containerd', '레이어만 순서대로 풀어 스냅샷 등록 (config는 풀지 않음 · containerd image store 기준)'], ['Engine API', 'Digest와 Status 반환']] },
  build: { action: 'build.run', args: { tag: 'dac-app:1.0' }, steps: [['docker buildx', 'Dockerfile과 빌드 컨텍스트(.dockerignore 제외)를 BuildKit에 전송'], ['BuildKit', 'Dockerfile을 LLB 그래프로 변환, 캐시 키 계산'], ['BuildKit', '캐시가 없는 단계만 실행 (RUN은 임시 컨테이너에서)'], ['dockerd/containerd', '결과 레이어와 config를 이미지 저장소에 등록 (--load)'], ['docker CLI', '이미지 ID와 태그 출력']] },
};
function Flow() {
  const [k, setK] = useState<keyof typeof FLOWS>('run');
  const [i, setI] = useState(0);
  const f = FLOWS[k]; const def = ACTIONS[f.action];
  return (
    <div className="grid g-side">
      <Card title="명령 하나가 지나가는 길" extra={<ConceptBadge />}>
        <div className="row mb">{Object.keys(FLOWS).map((x) => <button key={x} className={'btn sm ' + (k === x ? 'primary' : '')} onClick={() => { setK(x as any); setI(0); }}>docker {x}</button>)}</div>
        <Cmd cmd={def.cli(f.args)} api={def.api?.(f.args)} />
        <ol className="flow">{f.steps.map(([who, what], j) => <li key={j} className={j === i ? 'on' : j < i ? 'past' : ''} onClick={() => setI(j)}><Badge kind={j <= i ? 'info' : undefined}>{who}</Badge> <span>{what}</span></li>)}</ol>
        <div className="row"><button className="btn sm" disabled={i === 0} onClick={() => setI(i - 1)}>이전</button><button className="btn sm primary" disabled={i === f.steps.length - 1} onClick={() => setI(i + 1)}>다음 단계</button><span className="small muted">{i + 1}/{f.steps.length}</span></div>
      </Card>
      <Card title={L(def.title)}><p className="small">이 흐름은 DAC Action Registry의 <code>{f.action}</code>와 같은 경로입니다. 실제로 실행하려면 해당 화면이나 Easy Center를 이용하세요.</p>
        <ScenePlayer scene={SCENES[k === 'pull' ? 'scene-pull' : k === 'build' ? 'scene-build-cache' : 'scene-lifecycle']} /></Card>
    </div>
  );
}
