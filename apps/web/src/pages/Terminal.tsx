import { useState } from 'react';
import { TerminalSquare, Play } from 'lucide-react';
import { useApi, post } from '../lib/api';
import { useStatus } from '../lib/state';
import { PageHead, Card, Tabs, Cmd, Callout, Field, Badge, RealBadge, NeedDocker, Empty, ErrorState } from '../components/ui';
import { XTerm } from '../components/XTerm';
import { LogStream } from '../components/LogStream';

type Tab = 'term' | 'logs' | 'guide' | 'format';

export default function Terminal() {
  const [tab, setTab] = useState<Tab>('term');
  return (
    <div className="page">
      <PageHead page="terminal" learn={['docker-cli', 'container-lifecycle']} />
      <Tabs value={tab} onChange={setTab} tabs={[['term', '컨테이너 터미널'], ['logs', '다중 로그'], ['guide', 'CLI 가이드'], ['format', '--format · --filter']]} />
      <div className="mt">
        {tab === 'term' && <NeedDocker><TermTab /></NeedDocker>}
        {tab === 'logs' && <NeedDocker><LogsTab /></NeedDocker>}
        {tab === 'guide' && <Guide />}
        {tab === 'format' && <NeedDocker><FormatTab /></NeedDocker>}
      </div>
    </div>
  );
}

const useRunning = () => useApi<any[]>('/docker/containers/json', 5000);
const cname = (c: any) => c.Names?.[0]?.slice(1) ?? c.Id.slice(0, 12);

function TermTab() {
  const { data, error, reload } = useRunning(); const list = data ?? [];
  const [id, setId] = useState('');
  const [shell, setShell] = useState<'auto' | 'bash' | 'sh'>('auto');
  const sel = list.find((c) => c.Id === id);
  return (
    <>
      <div className="row mb">
        <Field label="실행 중인 컨테이너"><select className="input" value={id} onChange={(e) => setId(e.target.value)}><option value="">선택…</option>{list.map((c) => <option key={c.Id} value={c.Id}>{cname(c)} ({c.Image})</option>)}</select></Field>
        <Field label="셸"><select className="input" value={shell} onChange={(e) => setShell(e.target.value as any)}><option value="auto">자동 (bash → sh)</option><option value="bash">bash</option><option value="sh">sh</option></select></Field>
      </div>
      {sel ? <><Card title={<span className="row"><TerminalSquare size={16} />{cname(sel)}</span>} extra={<RealBadge />} pad={false}><XTerm key={id + shell} id={id} shell={shell} /></Card>
        <Cmd cmd={`docker container exec -it ${cname(sel)} ${shell === 'auto' ? 'sh' : shell}`} api="POST /containers/{id}/exec → POST /exec/{id}/start (WebSocket 업그레이드)" /></>
        : !data ? (error ? <ErrorState error={error} onRetry={reload} /> : <span className="skel" style={{ height: 120 }} />)
        : <Empty title={list.length ? '컨테이너를 고르세요' : '실행 중인 컨테이너가 없습니다'}>컨테이너 안에서 ls, ps, cat /etc/os-release 를 실행해 보세요. 컨테이너는 호스트와 다른 파일 시스템과 프로세스 목록을 봅니다.</Empty>}
      <p className="small muted">복사: 드래그 후 Ctrl+Shift+C · 붙여넣기: Ctrl+Shift+V · exit 로 종료하면 셸만 끝나고 컨테이너는 계속 실행됩니다.</p>
    </>
  );
}

function LogsTab() {
  const { data, error, reload } = useApi<any[]>('/docker/containers/json?all=1', 5000); const list = data ?? [];
  const [ids, setIds] = useState<string[]>([]);
  const toggle = (id: string) => setIds((x) => (x.includes(id) ? x.filter((y) => y !== id) : [...x, id].slice(-3)));
  return (
    <>
      <div className="row mb">{list.map((c) => <button key={c.Id} className={'btn sm ' + (ids.includes(c.Id) ? 'primary' : '')} aria-pressed={ids.includes(c.Id)} onClick={() => toggle(c.Id)}>{cname(c)}</button>)}</div>
      <p className="small muted">최대 3개까지 나란히 봅니다. 서로 다른 컨테이너의 시간 순서를 비교하면 서비스 간 호출 흐름을 볼 수 있습니다.</p>
      <div className={'grid ' + (ids.length > 1 ? 'g2' : '')}>{ids.map((id) => { const c = list.find((x) => x.Id === id); return <Card key={id} title={c ? cname(c) : id.slice(0, 12)}><LogStream id={id} compact /></Card>; })}</div>
      {!data && error && <ErrorState error={error} onRetry={reload} />}
      {data && !ids.length && <Empty title="로그를 볼 컨테이너를 고르세요" />}
    </>
  );
}

// [관리 명령, 단축 명령, 설명]
const CLI: [string, string, string][] = [
  ['docker container ls', 'docker ps', '실행 중인 컨테이너 목록 (-a 전체)'],
  ['docker container run', 'docker run', '이미지로 새 컨테이너 생성 + 시작'],
  ['docker container exec', 'docker exec', '실행 중인 컨테이너에서 명령 실행'],
  ['docker container logs', 'docker logs', '컨테이너 stdout/stderr'],
  ['docker container stop / start / restart', 'docker stop / start / restart', '상태 전환'],
  ['docker container rm', 'docker rm', '컨테이너 삭제'],
  ['docker container inspect', 'docker inspect', '상세 JSON'],
  ['docker container stats', 'docker stats', '실시간 자원 사용량'],
  ['docker image ls', 'docker images', '로컬 이미지 목록'],
  ['docker image pull / push', 'docker pull / push', '레지스트리에서 받기 / 올리기'],
  ['docker image rm', 'docker rmi', '이미지 삭제'],
  ['docker image tag', 'docker tag', '이미지에 새 이름(태그) 붙이기'],
  ['docker buildx build', 'docker build', 'Dockerfile로 이미지 빌드 (BuildKit)'],
  ['docker network ls / create', '—', '네트워크 (단축형 없음)'],
  ['docker volume ls / create', '—', '볼륨 (단축형 없음)'],
  ['docker system df / prune', '—', '디스크 사용량 / 정리'],
];

function Guide() {
  return (
    <div className="grid g-side">
      <Card title="관리 명령 ↔ 단축 명령">
        <div className="table-wrap"><table className="t"><thead><tr><th>관리 명령 (권장)</th><th>단축 명령</th><th>의미</th></tr></thead>
          <tbody>{CLI.map(([a, b, c]) => <tr key={a}><td className="mono small">{a}</td><td className="mono small">{b}</td><td className="small">{c}</td></tr>)}</tbody></table></div>
        <p className="small muted mt">둘은 완전히 같은 동작입니다. 관리 명령은 "무엇(container/image)을 → 어떻게(ls/rm)" 구조라 기억하기 쉽고, DAC는 이 형식으로 보여줍니다.</p>
      </Card>
      <div className="col" style={{ gap: 16 }}>
        <Card title="GUI 작업 = API 호출 + 대응 CLI">
          <p className="small">DAC 버튼은 Docker Engine API를 직접 호출합니다. 모든 작업 창에 대응 CLI와 실제 API 경로를 함께 표시하니, 작업 이력에서 복사해 터미널에서 똑같이 해 보세요.</p>
          <Cmd cmd="docker container run -d --name web -p 127.0.0.1:8080:80 nginx:alpine" api="POST /containers/create?name=web → POST /containers/{id}/start" />
          <Cmd cmd="curl --unix-socket /var/run/docker.sock http://localhost/containers/json" />
          <a className="btn sm" href="#/history">작업 이력 열기</a>
        </Card>
        <Callout kind="info" title="호스트 셸이 없는 이유">웹에서 호스트 셸을 열면 브라우저를 탈취한 누구나 VM 전체를 조작할 수 있습니다. 호스트 명령은 복사해서 실제 터미널에서 실행하세요.</Callout>
      </div>
    </div>
  );
}

const PRESETS: Record<string, string[]> = {
  ps: ['table {{.Names}}\\t{{.Status}}\\t{{.Ports}}', '{{.Names}}: {{.Image}}', '{{json .Labels}}', 'table {{.ID}}\\t{{.Names}}\\t{{.Size}}'],
  images: ['table {{.Repository}}\\t{{.Tag}}\\t{{.Size}}', '{{.Repository}}:{{.Tag}} {{.ID}}'],
  networks: ['table {{.Name}}\\t{{.Driver}}\\t{{.Scope}}'],
  volumes: ['{{.Name}} ({{.Driver}})'],
};
const FILTERS: Record<string, string[]> = { ps: ['status=running', 'status=exited', 'label=com.hacknyang.dac.managed=true', 'name=web'], images: ['dangling=true', 'reference=nginx*'], networks: ['driver=bridge'], volumes: ['dangling=true'] };

function FormatTab() {
  const [cmd, setCmd] = useState('ps');
  const [fmt, setFmt] = useState(PRESETS.ps[0]);
  const [filters, setFilters] = useState<string[]>([]);
  const [r, setR] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const exec = async () => { setBusy(true); try { setR(await post('/cli-format', { cmd, format: fmt.replace(/\\t/g, '\t'), filters })); } catch (e) { setR({ code: -1, stderr: (e as Error).message }); } finally { setBusy(false); } };
  return (
    <div className="grid g-side">
      <Card title="Go 템플릿 실습" extra={<RealBadge />}>
        <div className="row">
          <Field label="명령"><select className="input" value={cmd} onChange={(e) => { setCmd(e.target.value); setFmt(PRESETS[e.target.value][0]); setFilters([]); setR(null); }}><option value="ps">docker ps -a</option><option value="images">docker images</option><option value="networks">docker network ls</option><option value="volumes">docker volume ls</option></select></Field>
        </div>
        <Field label="--format" hint="{{.필드}} 로 원하는 값만 꺼냅니다. table 로 시작하면 머리글이 붙습니다."><input className="input mono" value={fmt} onChange={(e) => setFmt(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && exec()} /></Field>
        <div className="row small mb">{PRESETS[cmd].map((p) => <button key={p} className="btn sm ghost mono" onClick={() => setFmt(p)}>{p.replace(/\\t/g, ' ')}</button>)}</div>
        <Field label="--filter"><div className="row">{FILTERS[cmd].map((f) => <button key={f} className={'btn sm ' + (filters.includes(f) ? 'primary' : '')} aria-pressed={filters.includes(f)} onClick={() => setFilters((x) => (x.includes(f) ? x.filter((y) => y !== f) : [...x, f]))}>{f}</button>)}</div></Field>
        <button className="btn primary" disabled={busy} onClick={exec}><Play />실행</button>
        {r && <div className="mt">
          {r.cmd && <Cmd cmd={r.cmd} />}
          <div className="row small mb"><Badge kind={r.code === 0 ? 'ok' : 'err'}>exit {r.code}</Badge></div>
          {r.stdout && <pre className="log">{r.stdout}</pre>}
          {r.stderr && <pre className="log" style={{ color: 'var(--err)' }}>{r.stderr}</pre>}
        </div>}
      </Card>
      <Card title="자주 쓰는 필드">
        <ul className="small">
          <li><code>.Names</code> <code>.Image</code> <code>.Status</code> <code>.Ports</code> <code>.ID</code> (ps)</li>
          <li><code>.Repository</code> <code>.Tag</code> <code>.Size</code> <code>.CreatedSince</code> (images)</li>
          <li><code>{'{{json .}}'}</code> 로 쓸 수 있는 모든 필드를 확인</li>
          <li><code>{'{{.Label "com.docker.compose.project"}}'}</code> 라벨 값 하나</li>
        </ul>
        <p className="small muted">inspect 에도 같은 문법을 씁니다: <code>{"docker inspect -f '{{.State.Status}}' web"}</code></p>
      </Card>
    </div>
  );
}
