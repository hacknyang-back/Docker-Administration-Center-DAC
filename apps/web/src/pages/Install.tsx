import { useEffect, useState } from 'react';
import { CheckCircle2, AlertTriangle, XCircle, Info, Play, RotateCw, Power, Loader2, Check, X, Minus, Download, Trash2, ShieldAlert, FileCode2 } from 'lucide-react';
import { INSTALL_STEPS } from '../../../../packages/actions/registry';
import { SCENES } from '../../../../packages/visual/scenes/index';
import { useApi, get, post } from '../lib/api';
import { useStatus, refreshStatus, go, statusStore, engineUp, jobDrawer } from '../lib/state';
import { L } from '../lib/i18n';
import { PageHead, Card, Tabs, Cmd, Callout, Badge, RealBadge, KV, CatTip, Field } from '../components/ui';
import { runAction, useJob, LogBox } from '../components/actions';
import { ScenePlayer } from '../components/ScenePlayer';

const CHECK_LABEL: Record<string, string> = { os: '운영체제·버전', arch: '아키텍처', kernel: '커널', systemd: 'systemd', conflicts: '충돌 패키지', existing: '기존 공식 Docker', olddata: '기존 Docker 데이터', disk: '디스크 여유 공간', network: '네트워크 접근', time: '시간 동기화', aptlock: 'APT 잠금', firewall: '방화벽', sudo: '관리자 권한' };
const CHECK_HINT: Record<string, string> = {
  os: '공식 지원: Ubuntu 26.10, 26.04 LTS, 24.04 LTS, 22.04 LTS. 파생 배포판은 공식 지원 대상이 아닙니다.',
  conflicts: '설치 1단계에서 자동으로 제거합니다(공식 문서 절차).', olddata: '패키지를 지워도 이 데이터는 자동 삭제되지 않습니다. 이전 이미지·볼륨이 남아 있을 수 있어요.',
  disk: '실습 이미지 다운로드를 고려해 10GB 이상을 권장합니다.', network: '프록시 환경이면 http_proxy/https_proxy 설정이 필요합니다.',
  time: '시간이 크게 틀리면 TLS 인증서/APT 서명 검증이 실패할 수 있습니다.', aptlock: 'unattended-upgrades 등이 APT를 사용 중이면 끝날 때까지 기다리세요.',
  firewall: 'Docker가 게시한 포트는 ufw 규칙을 우회합니다(NAT가 먼저 처리). Engine & Security에서 자세히 볼 수 있어요.', sudo: '설치에는 sudo 권한이 필요합니다.',
};
const ICON = { ok: <CheckCircle2 color="var(--ok)" />, warn: <AlertTriangle color="var(--warn)" />, fail: <XCircle color="var(--err)" />, info: <Info color="var(--info)" /> };

export default function Install({ route }: { route: { parts: string[] } }) {
  const s = useStatus();
  const tab = (route.parts[1] ?? (engineUp(s) ? 'manage' : 'check')) as string;
  return (
    <div className="page">
      <PageHead page="install" learn={['install-structure', 'docker-group']} />
      <Tabs tabs={[['check', '1. 사전 점검'], ['apt', '2. APT 저장소 설치'], ['post', '3. 설치 후 작업'], ['manage', '엔진 관리'], ['methods', '다른 설치 방법'], ['uninstall', '제거']]} value={tab} onChange={(v) => go('install/' + v)} />
      {tab === 'check' && <Preflight />}
      {tab === 'apt' && <AptInstall />}
      {tab === 'post' && <PostInstall />}
      {tab === 'manage' && <Manage />}
      {tab === 'methods' && <Methods />}
      {tab === 'uninstall' && <Uninstall />}
    </div>
  );
}

function Preflight() {
  const { data, loading, reload } = useApi<any[]>('/install/preflight');
  const fails = data?.filter((c) => c.status === 'fail').length ?? 0;
  const warns = data?.filter((c) => c.status === 'warn').length ?? 0;
  return (
    <div className="grid g-side">
      <Card title="설치 전 환경 점검" extra={<><RealBadge /><button className="btn sm" onClick={reload} disabled={loading}>{loading ? <Loader2 className="spin" /> : <RotateCw />}다시 점검</button></>}>
        {!data ? <div className="muted">점검 중… (네트워크 확인 포함 몇 초 걸립니다)</div> : (
          <div className="col" style={{ gap: 0 }}>
            {data.map((c) => (
              <details key={c.id} className="row" style={{ display: 'block', borderTop: '1px solid var(--border)', padding: '9px 0' }}>
                <summary className="row" style={{ cursor: 'pointer', flexWrap: 'nowrap', listStyle: 'none' }}>
                  <span style={{ width: 20 }}>{ICON[c.status as keyof typeof ICON]}</span>
                  <b style={{ width: 150, flex: 'none' }}>{CHECK_LABEL[c.id] ?? c.id}</b>
                  <span className="ellipsis" title={c.value}>{c.value}</span>
                </summary>
                <div className="col" style={{ padding: '8px 0 4px 28px' }}>
                  {CHECK_HINT[c.id] && <div className="small muted">{CHECK_HINT[c.id]}</div>}
                  <Cmd cmd={c.cmd} />
                </div>
              </details>
            ))}
          </div>
        )}
      </Card>
      <div className="col" style={{ gap: 16 }}>
        <Card title="점검 결과">
          {data && <div className="col">
            {fails ? <Callout kind="err">진행 전에 해결해야 할 항목이 {fails}개 있습니다.</Callout> : warns ? <Callout kind="warn">주의 항목 {warns}개. 설치는 진행할 수 있습니다.</Callout> : <Callout kind="ok">설치 준비 완료!</Callout>}
            <button className="btn primary big" onClick={() => go('install/apt')} disabled={!!fails}><Download />APT 저장소로 설치하기</button>
          </div>}
        </Card>
        <CatTip>설치하기 전에 <b>VMware 스냅샷</b>을 만들어 두면 "Docker 미설치 상태"로 언제든 돌아와 설치 실습을 반복할 수 있어요.</CatTip>
        <Card title="왜 Docker Desktop이 아닌가요?"><p className="small">이 VM은 VMware 위에서 동작합니다. Docker Desktop for Linux는 KVM이 필요하며 <b>중첩 가상화 환경을 지원하지 않습니다</b>. 그래서 DAC는 Docker Engine을 직접 설치합니다.</p><a className="small" href="#/install/methods">진단 결과 보기 →</a></Card>
      </div>
    </div>
  );
}

const JOB_KEY = 'dac.installJob';
function StepIcon({ st }: { st?: string }) {
  if (st === 'success') return <span className="n ok"><Check /></span>;
  if (st === 'failed') return <span className="n err"><X /></span>;
  if (st === 'running') return <span className="n run"><Loader2 className="spin" /></span>;
  if (st === 'skipped') return <span className="n skip"><Minus /></span>;
  return null;
}

function AptInstall() {
  const s = useStatus();
  const [jobId, setJobId] = useState<string | null>(() => localStorage.getItem(JOB_KEY));
  const { log, steps, end } = useJob(jobId);
  const [sel, setSel] = useState(0);
  const [version, setVersion] = useState('');
  const [skipGroup, setSkipGroup] = useState(false);
  const { data: versions } = useApi<string[]>('/install/versions');
  const { data: state, reload: reloadState } = useApi<any>('/install/state');
  const running = !!jobId && !end;
  useEffect(() => { const r = Object.values(steps).find((x) => x.status === 'running'); if (r) setSel(INSTALL_STEPS.findIndex((x) => x.id === r.id)); }, [steps]);
  useEffect(() => { if (end) { refreshStatus(true); reloadState(); } }, [end]);
  const start = async (from?: string) => {
    try { const r = await runAction('install.apt', { version: version || undefined, from, skipGroup }, { drawer: false }); localStorage.setItem(JOB_KEY, r.jobId); setJobId(r.jobId); } catch { /* cancelled */ }
  };
  const failed = Object.values(steps).find((x) => x.status === 'failed');
  const step = INSTALL_STEPS[sel];
  const installedCe = state?.pkgs?.find((p: any) => p.name === 'docker-ce' && p.installed);
  const allDone = end?.status === 'success' && steps.dac?.status === 'success';
  return (
    <div className="col" style={{ gap: 16 }}>
    <ScenePlayer scene={SCENES['scene-install']} />
    <div className="grid g2">
      <div className="col" style={{ gap: 16 }}>
        <Card title="공식 APT 저장소 설치 (권장 방식)" extra={<Badge kind="info">[공식] docs.docker.com/engine/install/ubuntu</Badge>}>
          {installedCe && !jobId && <Callout kind="ok" title="이미 설치됨:">docker-ce {installedCe.version}. 버전 변경·재설치는 엔진 관리 탭에서 할 수 있어요.</Callout>}
          <div className="steps mt">
            {INSTALL_STEPS.map((x, i) => (
              <div key={x.id} className={'step' + (i === sel ? ' on' : '')} onClick={() => setSel(i)} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && setSel(i)}>
                <StepIcon st={steps[x.id]?.status} />{!steps[x.id]?.status || steps[x.id].status === 'pending' ? <span className="n">{i + 1}</span> : null}
                <span>{L(x.title)}</span>
                <span className="small muted">{steps[x.id]?.ms ? (steps[x.id].ms! / 1000).toFixed(1) + 's' : ''}</span>
              </div>
            ))}
          </div>
          <hr />
          <div className="form-grid">
            <Field label="Docker 버전" hint={versions?.length ? `${versions.length}개 사용 가능 (apt list --all-versions docker-ce)` : '저장소 등록 후 목록이 보입니다. 기본은 최신.'}>
              <select className="input" value={version} onChange={(e) => setVersion(e.target.value)} disabled={running}><option value="">최신 (권장)</option>{versions?.map((v) => <option key={v} value={v}>{v}</option>)}</select>
            </Field>
            <label className="check" style={{ alignSelf: 'end', height: 34 }}><input type="checkbox" checked={!skipGroup} onChange={(e) => setSkipGroup(!e.target.checked)} disabled={running} />설치 후 docker 그룹 추가</label>
          </div>
          <div className="row mt">
            <button className="btn primary big" disabled={running} onClick={() => start()}>{running ? <Loader2 className="spin" /> : <Play />}{running ? '설치 진행 중…' : installedCe ? '다시 실행' : '설치 시작'}</button>
            {failed && !running && <button className="btn big" onClick={() => start(failed.id)}><RotateCw />실패한 단계부터 재시도</button>}
            {jobId && !running && <button className="btn ghost" onClick={() => { localStorage.removeItem(JOB_KEY); setJobId(null); }}>기록 지우기</button>}
          </div>
          <p className="small muted mt">DAC 자동 실행을 위해 공식 명령에 <code>-y</code>와 <code>DEBIAN_FRONTEND=noninteractive</code>만 추가합니다. 터미널에서 직접 하려면 아래 명령을 복사하세요. DAC가 결과를 다시 점검합니다.</p>
        </Card>
        {allDone && <CatTip mood="happy"><b>설치 완료!</b> hello-world가 인사했고 DAC가 Engine API에 연결되었습니다. 이제 <a href="#/architecture/real">실제 구성</a>을 보거나 <a href="#/easy">Easy Center</a>로 첫 컨테이너를 실행해 보세요.</CatTip>}
        {(s?.engine === 'no-permission' || (end && steps.dac?.status === 'failed')) && <ReloginCard />}{/* the steps of an ended job are not kept: after a reload only the state itself tells */}
        {state?.sources && <Card title="작성된 저장소 파일" extra={<code className="small">/etc/apt/sources.list.d/docker.sources</code>}><Cmd cmd={state.sources.trim()} prompt={false} wrap={false} /><SourcesExplain /></Card>}
      </div>
      <div className="col" style={{ gap: 16 }}>
        <Card title={`${sel + 1}. ${L(step.title)}`} extra={steps[step.id]?.status && <Badge kind={steps[step.id].status === 'success' ? 'ok' : steps[step.id].status === 'failed' ? 'err' : 'info'}>{steps[step.id].status}</Badge>}>
          <p className="small">{step.learn}</p>
          <Cmd cmd={step.cmd} />
        </Card>
        <Card title="실시간 설치 로그" extra={jobId && <button className="btn sm" onClick={() => jobDrawer.set(jobId)}>전체 로그</button>}>
          <LogBox text={log || (jobId ? '' : '설치를 시작하면 실제 apt 출력이 여기에 표시됩니다.')} max={360} />
          {end?.status === 'failed' && <Callout kind="err" title="실패:">{end.error} — 로그의 마지막 줄을 확인하세요. GPG/저장소/잠금 오류는 <a href="#/troubleshooting/apt-install">트러블슈팅</a>에 해결 방법이 있습니다.</Callout>}
        </Card>
      </div>
    </div>
    </div>
  );
}

function SourcesExplain() {
  const rows: [string, string][] = [['Types: deb', '바이너리 패키지 저장소'], ['URIs', 'Docker 공식 다운로드 서버'], ['Suites', 'Ubuntu 코드네임 (22.04 = jammy)'], ['Components: stable', '안정 채널 (test 채널도 있음)'], ['Architectures', 'dpkg --print-architecture 결과 (amd64)'], ['Signed-By', '이 키로 서명된 패키지만 신뢰']];
  return <table className="t mt"><tbody>{rows.map(([k, v]) => <tr key={k}><td><code>{k}</code></td><td className="small">{v}</td></tr>)}</tbody></table>;
}

function ReloginCard() {
  const s = useStatus();
  const [busy, setBusy] = useState(false);
  return (
    <Card title="마지막 한 걸음: docker 그룹 적용" icon={<ShieldAlert size={18} color="var(--warn)" />}>
      <p className="small">docker 그룹에 추가되었지만 <b>이미 실행 중인 프로세스(DAC 포함)와 현재 로그인 세션</b>에는 적용되지 않습니다. 둘 중 하나를 고르세요.</p>
      <div className="row">
        <button className="btn primary" disabled={busy || !s?.group.member} onClick={async () => { setBusy(true); await post('/system/relaunch').catch(() => {}); setTimeout(() => location.reload(), 4000); }}>{busy ? <Loader2 className="spin" /> : <Power />}DAC를 sg docker로 재시작</button>
        <span className="small muted">또는 로그아웃 후 다시 로그인 → <code>./run.sh</code></span>
      </div>
      <Cmd cmd={'sg docker -c ./run.sh     # DAC가 하는 일\nnewgrp docker             # 현재 터미널에만 적용\ndocker run hello-world    # 이제 sudo 없이!'} />
    </Card>
  );
}

function PostInstall() {
  const s = useStatus();
  const { data: diag, reload } = useApi<any>('/install/diagnostics');
  return (
    <div className="grid g2">
      <Card title="docker 그룹 (sudo 없이 docker 사용)" extra={diag && <Badge kind={diag.group.activeInProcess ? 'ok' : diag.group.member ? 'warn' : undefined}>{diag.group.activeInProcess ? '적용됨' : diag.group.member ? '소속 · 재로그인 필요' : '미소속'}</Badge>}>
        <Callout kind="warn" title="보안 경고 [공식]:">docker 그룹은 사용자에게 <b>root 수준의 권한</b>을 부여합니다. docker socket에 접근할 수 있으면 호스트 전체를 제어할 수 있습니다. 대안: <a href="#/install/methods">Rootless mode</a>.</Callout>
        <Cmd cmd={'sudo groupadd docker\nsudo usermod -aG docker $USER'} />
        <div className="row mt">
          <button className="btn primary" onClick={() => runAction('postinstall.docker-group', { user: s?.version ? undefined : undefined }).then(() => { reload(); refreshStatus(true); }).catch(() => {})}>그룹에 추가</button>
          <button className="btn" onClick={() => runAction('postinstall.fix-dotdocker').catch(() => {})}>~/.docker 권한 정리</button>
        </div>
        {diag?.group.member && !diag.group.activeInProcess && <div className="mt"><ReloginCard /></div>}
      </Card>
      <Card title="부팅 시 자동 시작">
        <p className="small">Ubuntu(Debian 계열)에서는 Docker 서비스가 <b>기본으로 부팅 시 시작</b>됩니다. 끄거나 다시 켜려면:</p>
        <Cmd cmd={'sudo systemctl enable docker.service\nsudo systemctl enable containerd.service'} />
        <div className="row mt"><button className="btn" onClick={() => runAction('service.enable', { unit: 'docker' }).catch(() => {})}>docker enable</button><button className="btn" onClick={() => runAction('service.enable', { unit: 'containerd' }).catch(() => {})}>containerd enable</button><button className="btn danger" onClick={() => runAction('service.disable', { unit: 'docker' }).catch(() => {})}>docker disable</button></div>
      </Card>
      <Card title="로그 순환 설정 (권장)">
        <p className="small">기본 <code>json-file</code> 로그 드라이버는 로그를 <b>순환하지 않아</b> 디스크를 가득 채울 수 있습니다. <code>daemon.json</code>에 <code>max-size</code>/<code>max-file</code>을 설정하거나 <code>local</code> 드라이버를 쓰세요. 새로 만드는 컨테이너부터 적용됩니다.</p>
        <Cmd cmd={'{\n  "log-driver": "json-file",\n  "log-opts": { "max-size": "10m", "max-file": "3" }\n}'} prompt={false} wrap={false} />
        <button className="btn mt" onClick={() => go('engine/daemon')}><FileCode2 />daemon.json 편집기로</button>
      </Card>
      <Card title="연결 확인"><KV rows={[['상태', s?.engine], ['socket', <code>{s?.socketPath}</code>], ['context', s?.contextName], ['API 버전', s?.apiVersion ?? '—']]} /><button className="btn mt" onClick={() => refreshStatus(true)}><RotateCw />다시 확인</button></Card>
    </div>
  );
}

function Manage() {
  const s = useStatus();
  const { data: st, reload } = useApi<any>('/install/state', 8000);
  const { data: versions } = useApi<string[]>('/install/versions');
  const { data: info } = useApi<any>(engineUp(s) ? '/docker/info' : null);
  const [ver, setVer] = useState('');
  if (!st) return <div className="muted">불러오는 중…</div>;
  const ce = st.pkgs.find((p: any) => p.name === 'docker-ce' && p.installed);
  const svc = (unit: string, verb: string) => runAction(`service.${verb}`, { unit }).then(() => setTimeout(() => { reload(); refreshStatus(true); }, 800)).catch(() => {});
  const containerdStore = (info?.DriverStatus ?? []).some((d: string[]) => d.join(' ').includes('io.containerd.snapshotter'));
  return (
    <div className="grid g2">
      <Card title="설치 상태" extra={<RealBadge />}>
        {!ce && <Callout kind="info">Docker Engine이 설치되어 있지 않습니다. <a href="#/install/check">사전 점검부터 시작</a></Callout>}
        <table className="t"><thead><tr><th>패키지</th><th>역할</th><th>버전</th></tr></thead><tbody>
          {[['docker-ce', 'Engine (dockerd)'], ['docker-ce-cli', 'CLI'], ['containerd.io', 'containerd + runc'], ['docker-buildx-plugin', 'Buildx'], ['docker-compose-plugin', 'Compose'], ['docker-ce-rootless-extras', 'Rootless 도구'], ['docker.io', 'Ubuntu 패키지(충돌)']].map(([n, r]) => {
            const p = st.pkgs.find((x: any) => x.name === n);
            return <tr key={n}><td><code>{n}</code></td><td className="small">{r}</td><td>{p?.installed ? <Badge kind={n === 'docker.io' ? 'warn' : 'ok'}>{p.version}</Badge> : <span className="muted small">없음</span>}</td></tr>;
          })}</tbody></table>
        <KV rows={[['설치 방식 추정', { 'apt-repo': 'APT 저장소', 'manual-or-script': '수동/편의 스크립트', 'ubuntu-docker.io': 'Ubuntu docker.io' }[st.method as string] ?? '—'], ['runc', st.runc || '—'], ['containerd', st.containerd || '—'],
          ['Engine / API', s?.version ? `${s.version.Version} / API ${s.version.ApiVersion} (최소 ${s.version.MinAPIVersion})` : '—'], ['Compose / Buildx', `${s?.compose ?? '—'} / ${s?.buildx ?? '—'}`],
          ['이미지 저장 방식', info ? (containerdStore ? <Badge kind="info">containerd image store ({info.Driver})</Badge> : <Badge>classic storage driver ({info.Driver})</Badge>) : '—'],
          ['데이터 위치', info ? <><code>{info.DockerRootDir}</code>{containerdStore && <> + <code>/var/lib/containerd</code></>}</> : '—']]} />
      </Card>
      <Card title="서비스 관리 (systemd)">
        <table className="t"><thead><tr><th>유닛</th><th>상태</th><th>부팅 시</th><th /></tr></thead><tbody>
          {[['docker', st.service.docker, st.service.dockerEnabled], ['containerd', st.service.containerd, st.service.containerdEnabled], ['docker.socket', st.service.socket, '']].map(([u, a, e]) => (
            <tr key={u}><td><code>{u}</code></td><td><Badge kind={a === 'active' ? 'ok' : 'err'}>{a || 'unknown'}</Badge></td><td className="small">{e || '—'}</td>
              <td className="actions">{u !== 'docker.socket' && <><button className="btn sm" onClick={() => svc(u, 'start')}>start</button> <button className="btn sm" onClick={() => svc(u, 'restart')}>restart</button> <button className="btn sm danger" onClick={() => svc(u, 'stop')}>stop</button></>}</td></tr>))}
        </tbody></table>
        <p className="small muted mt"><b>docker.socket</b>은 소켓 활성화 유닛입니다. docker만 멈추면 누군가 socket에 접속하는 순간 systemd가 docker를 다시 켭니다(DAC도 몇 초마다 접속합니다). 그래서 위의 docker stop은 둘을 함께 멈추고, start는 둘을 함께 켭니다.</p>
        <Cmd cmd="sudo systemctl status docker" />
      </Card>
      <Card title="버전 변경 (업그레이드 · 다운그레이드)">
        <p className="small">현재: <b>{ce?.version ?? '—'}</b>. 같은 APT 저장소에서 다른 버전을 설치합니다. <a href="https://docs.docker.com/engine/release-notes/" target="_blank" rel="noreferrer">릴리스 노트 ↗</a></p>
        <div className="row"><select className="input" style={{ maxWidth: 360 }} value={ver} onChange={(e) => setVer(e.target.value)}><option value="">버전 선택…</option>{versions?.map((v) => <option key={v} value={v}>{v}{v === ce?.version ? ' (현재)' : ''}</option>)}</select>
          <button className="btn primary" disabled={!ver || ver === ce?.version} onClick={() => runAction('install.apt', { version: ver, from: 'packages', skipGroup: true }, { warning: versions && versions.indexOf(ver) > versions.indexOf(ce?.version) ? '다운그레이드는 데이터 형식 호환 문제를 일으킬 수 있습니다.' : undefined }).catch(() => {})}>설치</button></div>
      </Card>
      <Card title="데이터 저장 위치 · daemon.json">
        <p className="small">Engine 29 신규 설치는 containerd image store가 기본이라 이미지가 <code>/var/lib/containerd</code>에 저장됩니다. <code>data-root</code>로 Docker 데이터 위치를 바꿀 수 있습니다.</p>
        <div className="row"><button className="btn" onClick={() => go('engine/daemon')}>daemon.json 편집</button><button className="btn" onClick={() => go('engine/context')}>Docker Context</button><button className="btn" onClick={() => runAction('journal.docker').catch(() => {})}>docker 서비스 로그</button></div>
        <hr /><h3>실제 설치 재검증</h3>
        <div className="row mt"><button className="btn" onClick={() => runAction('container.run', { image: 'hello-world', rm: true, detach: false, lab: 'install' }).then(() => refreshStatus(true)).catch(() => {})}>hello-world 실행</button><button className="btn" onClick={() => refreshStatus(true)}>API 연결 확인</button></div>
      </Card>
    </div>
  );
}

function Methods() {
  const { data: diag } = useApi<any>('/install/diagnostics');
  const [script, setScript] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className="grid g2">
      <Card title="수동 패키지 설치 (.deb)" extra={<Badge>[권장] 소개</Badge>}>
        <p className="small">저장소 없이 <code>.deb</code> 파일 5개를 직접 받아 설치합니다. 인터넷이 없는 서버에 유리하지만 <b>자동 업데이트가 없어</b> 새 버전마다 파일을 다시 받아야 합니다.</p>
        <Cmd cmd={'# https://download.docker.com/linux/ubuntu/dists/jammy/pool/stable/amd64/\nsudo dpkg -i ./containerd.io_<ver>_amd64.deb \\\n  ./docker-ce_<ver>_amd64.deb ./docker-ce-cli_<ver>_amd64.deb \\\n  ./docker-buildx-plugin_<ver>_amd64.deb ./docker-compose-plugin_<ver>_amd64.deb\nsudo service docker start\nsudo docker run hello-world'} wrap={false} />
        <div className="table-wrap mt"><table className="t" style={{ minWidth: 420 }}><thead><tr><th /><th>APT 저장소</th><th>수동 .deb</th><th>편의 스크립트</th></tr></thead><tbody>
          <tr><td className="nowrap">업데이트</td><td>apt upgrade</td><td>파일 재설치</td><td>apt (스크립트 재실행 X)</td></tr>
          <tr><td className="nowrap">오프라인</td><td>✕</td><td>○</td><td>✕</td></tr>
          <tr><td className="nowrap">운영 환경</td><td>권장</td><td>가능</td><td>비권장 (개발·테스트용)</td></tr>
          <tr><td className="nowrap">버전 선택</td><td>○</td><td>○</td><td>최신만(기본)</td></tr></tbody></table></div>
      </Card>
      <Card title="편의 스크립트 get.docker.com" extra={<Badge kind="warn">개발·테스트용</Badge>}>
        <p className="small">공식 문서: 운영 환경에는 권장하지 않습니다. root 권한으로 확인 없이 패키지를 설치하고, 기존 설치의 업그레이드는 신뢰할 수 없습니다. <b>인터넷 스크립트는 실행 전에 읽는 습관</b>을 들이세요.</p>
        <Cmd cmd={'curl -fsSL https://get.docker.com -o get-docker.sh\nsudo sh get-docker.sh --dry-run   # 실제로 실행될 단계만 출력\nsudo sh get-docker.sh'} />
        <button className="btn mt" disabled={busy} onClick={async () => { setBusy(true); setScript(await get('/install/convenience-script').catch((e) => ({ error: e.message }))); setBusy(false); }}>{busy ? <Loader2 className="spin" /> : null}스크립트 받아서 --dry-run 보기</button>
        {script?.error && <Callout kind="err">{script.error}</Callout>}
        {script?.dryRun && <><div className="small muted mt">--dry-run 출력 (아무것도 설치하지 않음):</div><LogBox text={script.dryRun} max={220} /><details className="mt"><summary className="small">스크립트 본문 읽기 ({script.script.split('\n').length}줄)</summary><LogBox text={script.script} max={300} /></details></>}
        <p className="small muted mt">테스트 채널 <code>https://test.docker.com</code>은 사전 릴리스용입니다(소개만).</p>
      </Card>
      <Card title="Docker Desktop 진단" extra={<Badge>[선택] 진단만</Badge>}>
        {diag && <>
          <KV rows={[['가상화 환경', <Badge kind={diag.desktop.nested ? 'warn' : 'ok'}>{diag.desktop.virt}</Badge>], ['/dev/kvm', diag.desktop.kvm ? '있음' : '없음'], ['KVM 모듈', diag.desktop.kvmModules.join(', ') || '없음'], ['RAM', diag.desktop.memGb + ' GB (4GB 이상 필요)'], ['데스크톱 환경', diag.desktop.desktopEnv || '—']]} />
          {diag.desktop.virt === 'vmware' && <Callout kind="warn" title="[공식]">Docker는 중첩 가상화(nested virtualization) 환경에서 Docker Desktop for Linux를 지원하지 않습니다. 물리 Linux 머신이나 지원되는 호스트(Mac/Windows의 Desktop)를 사용하세요.</Callout>}
          <p className="small mt">Desktop은 자체 VM 안에 Engine을 두고 <code>desktop-linux</code> Context를 만듭니다. Engine과 함께 설치하면 이미지·컨테이너가 서로 분리되고 포트 충돌이 생길 수 있어요.</p>
        </>}
      </Card>
      <Card title="Rootless mode 진단" extra={<Badge>[권장] 학습</Badge>}>
        {diag && <KV rows={[['uidmap (newuidmap)', diag.rootless.uidmap ? '설치됨' : <span>없음 — <code>sudo apt install uidmap</code></span>], ['/etc/subuid 하위 ID', diag.rootless.subuid >= 65536 ? `${diag.rootless.subuid} ✓` : `${diag.rootless.subuid} (65,536 이상 필요)`], ['dockerd-rootless-setuptool.sh', diag.rootless.setupTool ? '있음' : '없음 (docker-ce-rootless-extras)'], ['XDG_RUNTIME_DIR', diag.rootless.xdgRuntime || '—']]} />}
        <p className="small mt">Rootless는 Daemon과 컨테이너를 일반 사용자 권한으로 실행해 docker 그룹의 root 수준 위험을 줄입니다. socket 경로는 <code>unix:///run/user/&lt;UID&gt;/docker.sock</code>이 되고 <code>rootless</code> Context가 생깁니다.</p>
        <Cmd cmd={'sudo systemctl disable --now docker.service docker.socket   # 선택\ndockerd-rootless-setuptool.sh install\nsudo loginctl enable-linger $USER\ndocker context use rootless'} />
        <p className="small muted">이 프로젝트의 기본 검증 경로는 시스템 모드입니다. Rootless 설정은 직접 실행하며 학습하세요.</p>
      </Card>
    </div>
  );
}

function Uninstall() {
  const { data: st } = useApi<any>('/install/state');
  const s = useStatus();
  const { data: vols } = useApi<any>(engineUp(s) ? '/docker/volumes' : null);
  const { data: df } = useApi<any>(engineUp(s) ? '/docker/system/df' : null);
  const after = () => setTimeout(() => refreshStatus(true), 1000);
  return (
    <div className="grid g3">
      <Card title="1. 패키지 제거" icon={<Trash2 size={16} />}>
        <p className="small">프로그램만 지웁니다. <b>이미지·컨테이너·볼륨 데이터는 남습니다.</b> 직접 만든 <code>/etc/docker/daemon.json</code>도 자동으로 지워지지 않습니다.</p>
        <Cmd cmd="sudo apt purge docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin docker-ce-rootless-extras" />
        <button className="btn danger mt" onClick={() => runAction('uninstall.purge').then(after).catch(() => {})}>패키지 제거</button>
      </Card>
      <Card title="2. 데이터 영구 삭제" icon={<AlertTriangle size={16} color="var(--err)" />}>
        <Callout kind="err">모든 이미지, 컨테이너, 볼륨이 <b>영구 삭제</b>됩니다. 되돌릴 수 없습니다.</Callout>
        {df && <p className="small mt">삭제될 데이터: 이미지 {df.Images?.length}개 ({(df.LayersSize / 1e9).toFixed(2)} GB), 볼륨 {vols ? `${vols.Volumes?.length ?? 0}개` : '개수 확인 못 함'} {vols?.Volumes?.length ? `(${vols.Volumes.map((v: any) => v.Name).slice(0, 5).join(', ')}…)` : ''}</p>}
        <p className="small"><a href="#/volumes">볼륨 백업 먼저 하기 →</a></p>
        <p className="small muted">Docker가 실행 중이면 지우지 않습니다. 1번으로 패키지를 제거하거나 서비스를 중지한 뒤 실행하세요. 볼륨에 연결한 내 폴더(bind)의 파일은 지우지 않고, <code>data-root</code>를 다른 곳으로 옮겼다면 그 폴더는 남습니다.</p>
        <Cmd cmd={'sudo rm -rf /var/lib/docker\nsudo rm -rf /var/lib/containerd'} />
        <button className="btn danger solid mt" onClick={() => runAction('uninstall.data', {}, { typeConfirm: 'delete docker data' }).then(after).catch(() => {})}>데이터 삭제</button>
      </Card>
      <Card title="3. 저장소 설정 제거">
        <p className="small">APT 저장소와 키를 지우면 완전히 "설치 전" 상태가 됩니다. 설치 실습을 반복할 때 VMware 스냅샷 대신 쓸 수 있어요.</p>
        <Cmd cmd={'sudo rm /etc/apt/sources.list.d/docker.sources\nsudo rm /etc/apt/keyrings/docker.asc'} />
        <button className="btn danger mt" onClick={() => runAction('uninstall.repo').then(after).catch(() => {})}>저장소 제거</button>
        {st && <p className="small muted mt">현재: {st.sources ? '저장소 등록됨' : '저장소 없음'} · docker-ce {st.pkgs.find((p: any) => p.name === 'docker-ce')?.installed ? '설치됨' : '없음'}</p>}
        <button className="btn mt" onClick={() => go('install/check')}>미설치 상태 재점검</button>
      </Card>
    </div>
  );
}

export { statusStore };
