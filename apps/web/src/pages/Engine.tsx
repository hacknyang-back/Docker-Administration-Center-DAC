import { useEffect, useMemo, useState } from 'react';
import { ShieldCheck, Save, Trash2, CheckCircle2, AlertTriangle, CircleHelp } from 'lucide-react';
import { lineDiff } from '../../../../packages/lint/diff';
import { useApi, post, cliText, fmtBytes, cname } from '../lib/api';
import { useStatus, go, engineUp } from '../lib/state';
import { restartNote } from '../lib/daemon';
import { tabOf } from '../lib/route';
import { fmtDocker } from '../lib/df';
import { PageHead, Card, Tabs, Badge, Callout, Cmd, KV, RealBadge, NeedDocker, Field, ErrorState } from '../components/ui';
import { Editor } from '../components/Editor';
import { runAction, waitJob } from '../components/actions';
import { ACTIONS, LABEL } from '../../../../packages/actions/registry';
import { CHECKS } from '../lib/securityChecks';

type Tab = 'daemon' | 'logging' | 'security' | 'firewall' | 'context' | 'prune';

export default function Engine({ route }: { route: { parts: string[] } }) {
  const tab = tabOf<Tab>(route.parts, ['daemon', 'logging', 'security', 'firewall', 'context', 'prune']);
  return (
    <div className="page">
      <PageHead page="engine" learn={['daemon-json', 'docker-daemon', 'security-overview']} />
      <Tabs value={tab} onChange={(v) => go('engine/' + v)} tabs={[['daemon', 'daemon.json'], ['logging', '로깅'], ['security', '보안 점검'], ['firewall', '방화벽'], ['context', 'Context'], ['prune', '시스템 정리']]} />
      <div className="mt">
        {tab === 'daemon' && <Daemon />}
        {tab === 'logging' && <NeedDocker><Logging /></NeedDocker>}
        {tab === 'security' && <NeedDocker><Security /></NeedDocker>}
        {tab === 'firewall' && <Firewall />}
        {tab === 'context' && <NeedDocker><Context /></NeedDocker>}
        {tab === 'prune' && <NeedDocker><Prune /></NeedDocker>}
      </div>
    </div>
  );
}

// ── daemon.json
const parse = (t: string) => { try { const v = JSON.parse(t); return v && typeof v === 'object' && !Array.isArray(v) ? v : null; } catch { return null; } }; // dockerd takes an object only

function Daemon() {
  const s = useStatus();
  const { data: cur, reload } = useApi<any>('/engine/daemon-json');
  const { data: opts } = useApi<any[]>('/content/daemon-options');
  const [text, setText] = useState('');
  const [val, setVal] = useState<any>(null);
  useEffect(() => { if (cur?.content != null) setText(cur.content.trim() ? cur.content : '{}\n'); }, [cur]);
  const orig = cur?.content ?? '{}\n';
  const j = parse(text);
  const diff = useMemo(() => lineDiff(orig.trimEnd(), text.trimEnd()), [orig, text]);
  const changed = diff.some((d) => d.op !== ' ');
  const setKey = (k: string, v: unknown) => { const o = { ...(j ?? {}) }; if (v === undefined) delete o[k]; else o[k] = v; setText(JSON.stringify(o, null, 2) + '\n'); setVal(null); };
  const { data: info, reload: reloadInfo } = useApi<any>(engineUp(s) ? '/docker/info' : null), [busy, setBusy] = useState(false);
  const apply = async () => {
    setBusy(true);
    try {
      const r = await runAction('daemon.apply', { json: text }, { warning: <>저장 후 <b>docker 서비스가 재시작</b>됩니다. {restartNote(info?.LiveRestoreEnabled ?? null, !!j?.['live-restore'])} 이전 파일은 daemon.json.dac-bak.* 로 백업됩니다.</> });
      if (r?.jobId) await waitJob(r.jobId); // the file is written by the job: read earlier, it is the old one, and the next change would drop what was just applied
      reload(); reloadInfo();
    } catch { /* refused or failed: the file is as it was, the text stays to be corrected */ }
    setBusy(false);
  };
  if (cur?.error) return <Callout kind="warn">/etc/docker/daemon.json 을 읽을 권한이 없습니다. <Cmd cmd="sudo cat /etc/docker/daemon.json" /></Callout>;
  return (
    <div className="grid g-side">
      <div className="col" style={{ gap: 16, minWidth: 0 }}>
        <Card title="/etc/docker/daemon.json" extra={cur && (cur.exists ? <Badge>파일 있음</Badge> : <Badge kind="info">파일 없음 · 기본값 사용 중</Badge>)}>
          <Editor value={text} onChange={(v) => { setText(v); setVal(null); }} lang="yaml" height={280} ariaLabel="daemon.json" diags={j ? [] : [{ line: 1, msg: 'JSON 문법 오류이거나 { … } 형식이 아닙니다', severity: 'error' }]} />
          <div className="row mt">
            <Badge kind={j ? 'ok' : 'err'}>{j ? 'JSON OK' : 'JSON 오류'}</Badge>
            <span className="spacer" />
            <button className="btn" disabled={!j} onClick={async () => setVal(await post('/engine/validate', { json: text }))}><ShieldCheck />검증</button>
            <button className="btn primary" disabled={!j || !changed || busy || s?.engine === 'not-installed'} onClick={apply}><Save />적용 (sudo)</button>
          </div>
          {val && <Callout kind={val.ok ? 'ok' : 'warn'} title={val.ok ? 'DAC 검사 통과' : '확인 필요'}>{val.ok ? '적용 시 dockerd --validate 로 한 번 더 검사합니다.' : <ul>{val.problems.map((p: string) => <li key={p}>{p}</li>)}</ul>}</Callout>}
        </Card>
        {changed && <Card title="변경 내용 (diff)">
          <pre className="log" style={{ maxHeight: 260 }}>{diff.map((d, i) => <div key={i} style={{ color: d.op === '+' ? 'var(--ok)' : d.op === '-' ? 'var(--err)' : undefined }}>{d.op} {d.text}</div>)}</pre>
        </Card>}
        <Card title="적용 순서">
          <ol className="flow small"><li>임시 파일로 <code>dockerd --validate</code></li><li>기존 파일 백업 (daemon.json.dac-bak.시각)</li><li>새 파일 저장 (0644)</li><li><code>systemctl restart docker</code></li><li>상태 재확인 — 실패하면 백업으로 복원</li></ol>
          <Cmd cmd="sudo dockerd --validate --config-file /etc/docker/daemon.json" />
        </Card>
      </div>
      <div className="col" style={{ gap: 16 }}>
        <Card title="빠른 설정">
          <label className="row small"><input type="checkbox" checked={j?.['log-driver'] === 'json-file' && !!j?.['log-opts']?.['max-size']} disabled={!j} onChange={(e) => { const o = { ...(j ?? {}) }; if (e.target.checked) { o['log-driver'] = 'json-file'; o['log-opts'] = { 'max-size': '10m', 'max-file': '3' }; } else { delete o['log-driver']; delete o['log-opts']; } setText(JSON.stringify(o, null, 2) + '\n'); }} />로그 회전 (json-file, 10m × 3)</label>
          <label className="row small"><input type="checkbox" checked={!!j?.['live-restore']} disabled={!j} onChange={(e) => setKey('live-restore', e.target.checked || undefined)} />live-restore (재시작 중 컨테이너 유지)</label>
          <label className="row small"><input type="checkbox" checked={j?.ip === '127.0.0.1'} disabled={!j} onChange={(e) => setKey('ip', e.target.checked ? '127.0.0.1' : undefined)} />포트 게시 기본 IP = 127.0.0.1</label>
          <label className="row small"><input type="checkbox" checked={!!j?.['no-new-privileges']} disabled={!j} onChange={(e) => setKey('no-new-privileges', e.target.checked || undefined)} />no-new-privileges 기본 적용</label>
          <p className="small muted">로그·기본 IP 같은 설정은 <b>새로 만드는 컨테이너</b>에만 적용됩니다. 기존 컨테이너는 다시 만들어야 합니다.</p>
        </Card>
        <Card title="주요 키">
          {opts?.map((o) => <div key={o.key} className="mb"><div className="row" style={{ flexWrap: 'nowrap' }}><code>{o.key}</code>{o.risk === 'high' && <Badge kind="warn">주의</Badge>}{j && o.key in j && <Badge kind="ok">설정됨</Badge>}</div><div className="small muted">{o.ko}</div></div>)}
        </Card>
      </div>
    </div>
  );
}

// ── Logging
function Logging() {
  const { data, error, reload } = useApi<any[]>('/engine/security', 15000);
  const { data: info } = useApi<any>('/docker/info');
  return (
    <div className="grid g-side">
      <Card title="컨테이너별 로그 파일" extra={<RealBadge />}>
        {!data && error && <ErrorState error={error} onRetry={reload} />}
        <div className="table-wrap"><table className="t"><thead><tr><th>컨테이너</th><th>로그 크기</th><th /></tr></thead><tbody>
          {(data ?? []).sort((a, b) => (b.logSize ?? 0) - (a.logSize ?? 0)).map((c) => <tr key={c.name}><td>{c.name}</td><td className="mono small">{c.logSize == null ? <span className="muted">권한 필요</span> : fmtBytes(c.logSize)}</td><td>{c.logSize > 100 * 2 ** 20 && <Badge kind="warn">큼 — 회전 설정 권장</Badge>}</td></tr>)}
        </tbody></table></div>
        <p className="small muted mt">로그 파일은 /var/lib/docker/containers/&lt;id&gt;/&lt;id&gt;-json.log 에 있어 root만 읽을 수 있습니다. 크기를 못 읽으면 "권한 필요"로 표시합니다.</p>
      </Card>
      <div className="col" style={{ gap: 16 }}>
        <Card title="현재 기본 드라이버"><KV rows={[['log-driver', <code>{info?.LoggingDriver ?? '…'}</code>]]} />
          <p className="small">기본값 <code>json-file</code> 은 회전하지 않아 디스크를 가득 채울 수 있습니다. 권장 설정:</p>
          <pre className="log">{'{\n  "log-driver": "json-file",\n  "log-opts": { "max-size": "10m", "max-file": "3" }\n}'}</pre>
          <p className="small muted">log-opts 값은 반드시 문자열("3")입니다. 숫자 3 은 dockerd가 거부합니다.</p></Card>
        <Card title="드라이버 종류"><p className="small"><code>none</code> <code>local</code> <code>json-file</code> <code>syslog</code> <code>journald</code> <code>gelf</code> <code>fluentd</code> <code>awslogs</code> <code>splunk</code> <code>gcplogs</code></p>
          <Cmd cmd="docker container run --log-driver local --log-opt max-size=5m nginx:alpine" /></Card>
      </div>
    </div>
  );
}

// ── Security
function Security() {
  const { data, error, reload } = useApi<any[]>('/engine/security', 15000);
  const { data: info } = useApi<any>('/docker/info');
  const sec: string[] = info?.SecurityOptions ?? [];
  return (
    <div className="grid g-side">
      <Card title="컨테이너 보안 점검표" extra={<RealBadge />}>
        {!data && error && <ErrorState error={error} onRetry={reload} />}
        <div className="table-wrap"><table className="t"><thead><tr><th>컨테이너</th>{CHECKS.map(([k]) => <th key={k} className="small" style={{ minWidth: 70 }}>{k}</th>)}</tr></thead><tbody>
          {(data ?? []).map((c) => <tr key={c.name}><td><b>{c.name}</b>{!c.running && <div className="small muted">중지됨</div>}</td>{CHECKS.map(([k, f, , what]) => { const bad = f(c); return <td key={k} title={bad && what ? `${k}: ${what(c)}` : k}>{bad ? <AlertTriangle size={16} className="warn-c" aria-label="주의" /> : bad === false ? <CheckCircle2 size={16} className="ok-c" aria-label="양호" /> : <CircleHelp size={16} className="muted" aria-label="확인하지 못함" />}{bad && what && <div className="small mono ellipsis" style={{ maxWidth: 110 }}>{what(c)}</div>}</td>; })}</tr>)}
        </tbody></table></div>
        <ul className="small mt">{CHECKS.map(([k, , fix]) => <li key={k}><b>{k}</b> → {fix}</li>)}</ul>
      </Card>
      <div className="col" style={{ gap: 16 }}>
        <Card title="커널 보안 기능 (docker info)">{!info ? <p className="small muted">—</p> : <KV rows={[
          ['seccomp', sec.some((x) => x.includes('seccomp')) ? <Badge kind="ok">{sec.find((x) => x.includes('seccomp'))?.replace('name=', '')}</Badge> : <Badge kind="warn">꺼짐</Badge>],
          ['AppArmor', sec.some((x) => x.includes('apparmor')) ? <Badge kind="ok">docker-default</Badge> : <Badge>없음</Badge>],
          ['userns-remap', sec.some((x) => x.includes('userns')) ? <Badge kind="ok">사용</Badge> : <Badge>미사용</Badge>],
          ['rootless', sec.some((x) => x.includes('rootless')) ? <Badge kind="ok">rootless</Badge> : <Badge>rootful</Badge>],
        ]} />}</Card>
        <Callout kind="warn" title="docker 그룹 = root 권한">docker.sock 에 접근할 수 있으면 <code>docker run -v /:/host</code> 로 호스트 전체를 읽고 쓸 수 있습니다. 신뢰하는 사용자만 docker 그룹에 넣으세요. DAC는 API를 TCP로 노출하지 않습니다 (원격 노출에는 TLS가 필요).</Callout>
        <Card title="이미지 보안 습관"><ul className="small"><li>공식/검증 이미지 + 다이제스트 고정 (<code>nginx@sha256:…</code>)</li><li>slim/alpine 같은 작은 이미지</li><li>비밀을 ARG/ENV에 넣지 않기 (Build Checks: SecretsUsedInArgOrEnv)</li><li>USER 로 일반 사용자 실행</li></ul></Card>
      </div>
    </div>
  );
}

// ── Firewall
function Firewall() {
  const { data } = useApi<any>('/engine/firewall');
  return (
    <div className="grid g2">
      <Card title="현재 상태 (읽기 전용)" extra={<RealBadge />}>
        <KV rows={[['ufw', <Badge kind={data?.ufw === 'active' ? 'info' : undefined}>{data?.ufw ?? '…'}</Badge>], ['firewalld', data?.firewalld ?? '…'], ['iptables', <code>{data?.iptables ?? '…'}</code>]]} />
        <p className="small muted">Docker가 만든 체인(DOCKER, DOCKER-USER)은 root로만 볼 수 있습니다.</p>
        <Cmd cmd={'sudo iptables -L DOCKER-USER -n -v\nsudo iptables -t nat -L DOCKER -n'} />
        <button className="btn sm" onClick={() => runAction('firewall.inspect', {}).catch(() => {})}>DAC에서 확인 (sudo)</button>
      </Card>
      <Card title="게시된 포트는 ufw를 우회합니다">
        <p className="small"><code>-p 8080:80</code> 은 Docker가 iptables NAT 규칙을 직접 넣기 때문에 ufw 규칙보다 먼저 처리됩니다. "ufw로 막았는데 접속된다"의 원인입니다.</p>
        <ol className="small"><li>로컬에서만 쓸 포트는 <code>-p 127.0.0.1:8080:80</code> (DAC 기본값)</li><li>외부 접근 제한은 <code>DOCKER-USER</code> 체인에 규칙 추가</li><li>daemon.json <code>"ip": "127.0.0.1"</code> 로 기본 바인딩 변경</li></ol>
        <Callout kind="info">DAC는 방화벽 규칙을 바꾸지 않습니다. 확인 명령과 공식 문서만 제공합니다.</Callout>
      </Card>
    </div>
  );
}

// ── Context
function Context() {
  const s = useStatus();
  const { data, reload } = useApi<any>('/cli/context-ls');
  const list: any[] = Array.isArray(data?.data) ? data.data.filter((x: any) => typeof x === 'object') : [];
  return (
    <div className="grid g-side">
      <Card title="docker context ls" extra={<RealBadge />}>
        {data?.code !== 0 && data && <Callout kind="warn">{cliText(data)}</Callout>}
        <div className="table-wrap"><table className="t"><thead><tr><th>이름</th><th>엔드포인트</th><th /></tr></thead><tbody>
          {list.map((c) => <tr key={c.Name}><td><b>{c.Name}</b> {c.Current && <Badge kind="ok">현재</Badge>}</td><td className="mono small">{c.DockerEndpoint}</td><td className="actions">{!c.Current && <button className="btn sm" onClick={() => runAction('context.use', { name: c.Name }).then(reload).catch(() => {})}>use</button>}</td></tr>)}
        </tbody></table></div>
        {list.some((c) => c.Current && !c.DockerEndpoint?.startsWith('unix:')) && <Callout kind="warn" title="원격 context 확인">DAC는 로컬 Unix 소켓만 지원합니다. 연결 대상을 확인하고 로컬 context를 선택하세요.</Callout>}
        <KV rows={[['DAC 연결 대상', <code>{s?.socketPath}</code>], ['DAC가 읽은 context', <code>{s?.contextName}</code>]]} />
      </Card>
      <Card title="우선순위">
        <ol className="small"><li><code>DOCKER_CONTEXT</code> 환경 변수</li><li><code>DOCKER_HOST</code> 환경 변수</li><li><code>docker context use</code> 로 고른 값 (~/.docker/config.json)</li><li>기본 unix:///var/run/docker.sock</li></ol>
        <Cmd cmd={'docker context create remote --docker "host=ssh://user@server"\ndocker --context remote ps'} />
        <p className="small muted">명령별 --context가 최우선입니다. DAC_DOCKER_SOCK을 따로 지정한 DAC는 해당 소켓을 사용합니다. SSH 원격 context는 소개만 합니다.</p>
      </Card>
    </div>
  );
}

// ── Prune
function Prune() {
  const { data: df, error, reload } = useApi<any>('/docker/system/df');
  const { data: nets } = useApi<any[]>('/docker/networks');
  const labF = encodeURIComponent(JSON.stringify({ label: ['com.hacknyang.dac.managed=true'] }));
  const { data: lab, reload: reloadLab } = useApi<any[]>('/docker/containers/json?all=1&filters=' + labF);
  const [kept, setKept] = useState<string[]>([]);
  const { data: labNets, reload: reloadLabNets } = useApi<any[]>('/docker/networks?filters=' + labF);
  const [all, setAll] = useState(false);
  if (!df || !nets) return error ? <ErrorState error={error} onRetry={reload} /> : <div className="card" style={{ padding: 16 }}><span className="skel" style={{ height: 22 }} /></div>;
  // same sets the Engine removes: prune skips paused containers and any image a container still uses
  const fromImage = new Set((df.Images ?? []).filter((i: any) => i.Labels?.[`${LABEL}.managed`]).map((i: any) => i.Id)); // these images may be where a container's label comes from
  const stopped = (df.Containers ?? []).filter((c: any) => ['exited', 'created', 'dead'].includes(c.State));
  const imgs = (df.Images ?? []).filter((i: any) => i.Containers === 0 && (all || !i.RepoTags?.length || i.RepoTags[0] === '<none>:<none>'));
  const vols = (df.Volumes ?? []).filter((v: any) => !v.UsageData?.RefCount && (all || /^[0-9a-f]{64}$/.test(v.Name)));
  const cache = (df.BuildCache ?? []).filter((b: any) => !b.InUse && !b.Shared);
  const usedNets = new Set((df.Containers ?? []).flatMap((c: any) => Object.keys(c.NetworkSettings?.Networks ?? {})));
  const freeNets = nets.filter((n) => !['bridge', 'host', 'none'].includes(n.Name) && !usedNets.has(n.Name));
  const sum = (xs: any[], f: (x: any) => number) => xs.reduce<number | null>((a, x) => { const n = f(x); return a === null || !(n >= 0) ? null : a + n; }, 0); // the Engine says -1 for a size it did not compute: not 0
  const rows: [string, string, any[], number | null, string, Record<string, unknown>][] = [
    ['중지된 컨테이너', 'container.prune', stopped, sum(stopped, (c) => c.SizeRw ?? 0), stopped.map((c: any) => c.Names?.[0]?.slice(1)).join(', '), {}],
    [all ? '사용되지 않는 이미지 (-a)' : 'dangling 이미지', 'image.prune', imgs, sum(imgs, (i) => (i.SharedSize >= 0 ? i.Size - i.SharedSize : -1)), imgs.map((i: any) => i.RepoTags?.[0] ?? i.Id.slice(7, 19)).join(', '), { all }],
    [all ? '사용되지 않는 볼륨 (--all, 이름 있는 것 포함)' : '익명 볼륨', 'volume.prune', vols, sum(vols, (v) => v.UsageData?.Size ?? -1), vols.map((v: any) => v.Name.slice(0, 20)).join(', '), { all }],
    ['사용되지 않는 네트워크', 'network.prune', freeNets, 0, freeNets.map((n) => n.Name).join(', '), {}],
    ['빌드 캐시', 'builder.prune', cache, sum(cache, (b) => b.Size), `${cache.length}개 레코드`, { all }],
  ];
  return (
    <div className="grid g-side">
      <Card title="정리 미리보기" extra={<RealBadge />}>
        <label className="row small mb"><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} />공격적 모드 (-a / --all) — 사용되지 않는 태그 이미지와 이름 있는 볼륨까지</label>
        <div className="table-wrap"><table className="t"><thead><tr><th>대상</th><th>개수</th><th>회수</th><th>항목</th><th /></tr></thead><tbody>
          {rows.map(([label, id, xs, size, names, args]) => <tr key={id}><td>{label}</td><td className="mono">{xs.length}</td><td className="mono small nowrap">{fmtDocker(size) ?? '확인 불가'}{id === 'image.prune' && size !== null && xs.length > 0 && ' 이상'}</td><td className="small muted ellipsis" style={{ maxWidth: 260 }} title={names}>{names || '—'}</td>
            <td className="actions"><button className="btn sm danger" disabled={!xs.length} onClick={() => runAction(id, args).then(reload).catch(() => {})}><Trash2 />정리</button></td></tr>)}
        </tbody></table></div>
        {imgs.length > 0 && <p className="small muted">이미지의 회수는 그 이미지만 쓰는 레이어의 합입니다. 함께 쓰는 레이어까지 지워지면 더 늘어납니다.</p>}
        {all && <Callout kind="warn">--all 볼륨 정리는 컨테이너가 쓰지 않는 <b>모든 데이터</b>를 지웁니다. DB 볼륨이라면 먼저 백업하세요.</Callout>}
      </Card>
      <div className="col" style={{ gap: 16 }}>
        <Card title="실습 자원만 정리" icon={<ShieldCheck size={16} />}>
          <p className="small">DAC 실습이 만든 자원(라벨 <code>com.hacknyang.dac.managed=true</code>)만 지웁니다. 내 다른 컨테이너는 건드리지 않습니다.</p>
          <Field label="대상"><span className="small" data-testid="lab-targets">컨테이너 {lab?.length ?? '—'}개 (익명 볼륨 포함) · 네트워크 {labNets?.length ?? '—'}개</span></Field>
          {!!lab?.length && <ul className="small mono" style={{ maxHeight: 180, overflowY: 'auto', overflowWrap: 'anywhere' }}>{lab.map((c) => <li key={c.Id}>{cname(c)}{fromImage.has(c.ImageID) && <span className="muted"> — 라벨이 이미지에서만 왔다면 남깁니다</span>}</li>)}</ul>}
          <button className="btn primary" disabled={!lab?.length && !labNets?.length} onClick={() => runAction('lab.cleanup', {}).then((r: any) => setKept(Array.isArray(r?.kept) ? r.kept : [])).catch(() => {}).then(() => { reload(); reloadLab(); reloadLabNets(); })}><Trash2 />실습 자원 정리</button>
          {kept.length > 0 && <Callout kind="info" title="남긴 컨테이너"><code>{kept.join(', ')}</code> — 라벨이 이미지에서 온 것이라 DAC 실습 컨테이너가 아닙니다.</Callout>}
          <Cmd cmd={ACTIONS['lab.cleanup'].cli({})} />
        </Card>
        <Card title="한 번에"><Cmd cmd={`docker system prune${all ? ' -a --volumes' : ''}`} /><p className="small muted">system prune 은 위 항목을 한꺼번에 지웁니다. 무엇이 지워질지 왼쪽 표로 먼저 확인하는 습관을 들이세요.</p></Card>
      </div>
    </div>
  );
}
