import { useRef, useState } from 'react';
import { LogIn, LogOut, Server, Download, Tag as TagIcon, Play } from 'lucide-react';
import { SCENES } from '../../../../packages/visual/scenes/index';
import { useApi, get, fmtBytes, fmtAgo } from '../lib/api';
import { useStatus, engineUp } from '../lib/state';
import { PageHead, Card, Badge, Cmd, Callout, Field, KV, RealBadge, Dialog } from '../components/ui';
import { runAction } from '../components/actions';
import { ScenePlayer } from '../components/ScenePlayer';
import { HubSearch } from './Images';

export default function Registry() {
  const s = useStatus();
  const ok = engineUp(s);
  const [repo, setRepo] = useState('nginx');
  const [tags, setTags] = useState<any>(null);
  const [login, setLogin] = useState(false);
  const { data: auth, reload: reloadAuth } = useApi<any>('/registry/auth');
  const [port, setPort] = useState(5000);
  const { data: local, error: localErr, reload: reloadLocal } = useApi<any>(ok ? `/registry/local?port=${port}` : null, 8000);
  const asked = useRef(0);
  // `repo` in the answer: the field may already say something else when pull is pressed
  const loadTags = async (r = repo.trim()) => {
    const n = ++asked.current; setRepo(r); setTags({ loading: true });
    const a = await get('/hub/tags?repo=' + encodeURIComponent(r)).then((x) => ({ repo: r, results: Array.isArray(x?.results) ? x.results.filter(Boolean) : [] }), (e: Error) => ({ error: e.message }));
    if (n === asked.current) setTags(a);
  };
  const stored: string[] = auth?.registries ?? [], hub = stored.find((s) => /(^|\/\/)(index\.)?docker\.io(\/|$)/.test(s));
  const logout = (server: string) => runAction('registry.logout', { server }).then(reloadAuth).catch(() => {});
  return (
    <div className="page">
      <PageHead page="registry" learn={['registry', 'tag-digest']}
        actions={hub ? <button className="btn" disabled={!ok} onClick={() => logout(hub)}><LogOut />Docker Hub 로그아웃</button> : <button className="btn primary" disabled={!ok} onClick={() => setLogin(true)}><LogIn />Docker Hub 로그인</button>} />
      <div className="grid g-side">
        <div className="col" style={{ gap: 16, minWidth: 0 }}>
          <Card title="태그 둘러보기" extra={<span className="small muted">hub.docker.com 실시간 조회</span>}>
            <div className="row"><input className="input mono" style={{ maxWidth: 280 }} value={repo} onChange={(e) => setRepo(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && loadTags()} /><button className="btn" onClick={() => loadTags()}>태그 보기</button></div>
            {tags?.loading && <p className="small muted">조회 중…</p>}
            {tags?.error && <Callout kind="err">{tags.error}</Callout>}
            {tags?.results && !tags.results.length && <p className="small muted">{tags.repo}: 태그가 없습니다.</p>}
            {!!tags?.results?.length && <div className="table-wrap mt"><table className="t"><thead><tr><th>{tags.repo} 태그</th><th>플랫폼</th><th>크기(amd64)</th><th>갱신</th><th /></tr></thead><tbody>
              {tags.results.map((t: any) => { const amd = t.images?.find((i: any) => i.architecture === 'amd64'); return <tr key={t.name}>
                <td className="mono"><b>{t.name}</b></td><td className="small">{[...new Set((t.images ?? []).map((i: any) => i.architecture).filter((a: string) => a !== 'unknown'))].slice(0, 5).join(', ')}{amd ? '' : <> <Badge kind="warn">amd64 없음</Badge></>}</td>
                <td className="small nowrap">{fmtBytes(amd?.size)}</td><td className="small muted nowrap">{t.last_updated ? fmtAgo(Date.parse(t.last_updated)) : ''}</td>
                <td className="actions"><button className="btn sm" disabled={!ok} onClick={() => runAction('image.pull', { image: `${tags.repo}:${t.name}` }).catch(() => {})}><Download />pull</button></td></tr>; })}
            </tbody></table></div>}
            <p className="small muted mt">같은 태그라도 플랫폼(amd64, arm64…)별로 다른 이미지가 있습니다. 이 VM은 amd64 를 받습니다.</p>
          </Card>
          <Card title="로컬 레지스트리 실습" icon={<Server size={16} />} extra={<RealBadge />}>
            <div className="row"><Field label="포트"><select className="input" value={port} onChange={(e) => setPort(+e.target.value)}><option value={5000}>5000 (Easy 14단계)</option><option value={5001}>5001 (템플릿)</option></select></Field></div>
            {local?.up ? <><Callout kind="ok">localhost:{port} 레지스트리가 응답합니다.{local.login && ' 로그인이 필요한 레지스트리라서 목록은 볼 수 없습니다.'}</Callout>
              <table className="t"><thead><tr><th>저장소</th><th>태그</th></tr></thead><tbody>{(local.repos ?? []).filter(Boolean).map((r: any) => <tr key={r.name}><td className="mono">localhost:{port}/{r.name}</td><td className="small">{(r.tags ?? []).join(', ')}</td></tr>)}{!local.repos?.length && !local.login && <tr><td colSpan={2} className="small muted">아직 push한 이미지가 없습니다.</td></tr>}</tbody></table></>
              : !local ? <p className="small muted">{localErr ? `레지스트리 상태를 확인하지 못했습니다: ${localErr.message}` : ok ? '확인 중…' : 'Docker Engine이 필요합니다.'}</p> : <><p className="small">localhost:{port} 에서 응답하는 레지스트리가 없습니다. 공식 <code>registry</code> 이미지로 띄워 보세요.</p>
                <button className="btn primary" disabled={!ok} onClick={() => runAction('container.run', { image: 'registry:2', name: port === 5000 ? 'dac-registry' : 'dac-registry-5001', ports: [`127.0.0.1:${port}:5000`], restart: 'unless-stopped', lab: 'registry' }).then(() => setTimeout(reloadLocal, 1500)).catch(() => {})}><Play />localhost:{port} 레지스트리 실행</button></>}
            <Cmd cmd={`docker tag nginx:alpine localhost:${port}/my-nginx:1\ndocker push localhost:${port}/my-nginx:1\ncurl http://127.0.0.1:${port}/v2/_catalog\ndocker image rm localhost:${port}/my-nginx:1 && docker pull localhost:${port}/my-nginx:1`} />
            <p className="small muted">localhost 레지스트리는 HTTP를 허용하는 예외입니다. 다른 주소는 HTTPS가 필요합니다 (insecure-registries 설정은 실습 전용).</p>
          </Card>
          <ScenePlayer scene={SCENES['scene-registry']} />
        </div>
        <div className="col" style={{ gap: 16 }}>
          <Card title="인증 상태" icon={<TagIcon size={16} />}>
            {auth?.exists ? <KV rows={[['설정 파일', <code>{auth.path}</code>], ['credential store', auth.credsStore ?? <span className="muted">없음 — base64 로 저장됨(암호화 아님)</span>], ['로그인한 레지스트리', stored.length ? <div className="col" style={{ gap: 4 }}>{stored.map((s) => <div key={s} className="row" style={{ flexWrap: 'nowrap' }}><code className="small" style={{ overflowWrap: 'anywhere' }}>{s}</code><button className="btn sm" disabled={!ok} aria-label={`${s} 로그아웃`} onClick={() => logout(s)}><LogOut />로그아웃</button></div>)}</div> : '없음']]} /> : !auth ? <p className="small muted">—</p> : <p className="small muted">~/.docker/config.json 이 없습니다 (로그인한 적 없음).</p>}
            <Callout kind="info" title="Docker Hub 사용 제한">비인증 pull은 IP(IPv4 또는 IPv6 /64)당 6시간에 100회, Personal 계정 로그인 시 200회입니다. 학교처럼 공인 IP를 공유하면 빨리 소진되니 로그인을 권장합니다.</Callout>
          </Card>
          <HubSearch onPick={(n) => loadTags(n)} />
        </div>
      </div>
      {login && <LoginDialog onClose={() => { setLogin(false); reloadAuth(); }} />}
    </div>
  );
}

function LoginDialog({ onClose }: { onClose: () => void }) {
  const [u, setU] = useState('');
  const [p, setP] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Dialog title="Docker Hub 로그인" onClose={onClose} footer={<><button className="btn" onClick={onClose}>취소</button><button className="btn primary" disabled={!u || !p || busy} onClick={async () => { setBusy(true); try { await runAction('registry.login', { username: u, password: p }); onClose(); } catch { setBusy(false); } finally { setP(''); } }}><LogIn />로그인</button></>}>
      <Field label="Docker ID"><input className="input" autoComplete="username" value={u} onChange={(e) => setU(e.target.value)} /></Field>
      <Field label="Personal Access Token (권장) 또는 비밀번호" hint="hub.docker.com → Account settings → Personal access tokens"><input className="input" type="password" autoComplete="current-password" value={p} onChange={(e) => setP(e.target.value)} /></Field>
      <p className="small muted">DAC는 값을 <code>docker login --password-stdin</code> 으로만 전달하고 저장·기록하지 않습니다. 저장은 Docker CLI가 ~/.docker/config.json(또는 credential helper)에 합니다.</p>
    </Dialog>
  );
}
