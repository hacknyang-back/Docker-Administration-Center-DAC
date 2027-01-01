import { useMemo, useState } from 'react';
import { Download, Trash2, Tag, Upload, Play, ArrowLeft, Search, Layers } from 'lucide-react';
import { SCENES } from '../../../../packages/visual/scenes/index';
import { useApi, get, fmtBytes, fmtAgo, shortId, cname } from '../lib/api';
import { go } from '../lib/state';
import { PageHead, Card, NeedDocker, Cmd, Badge, KV, Tabs, JsonView, Callout, Empty, RealBadge, Dialog, SearchBox, FilterChips, usePaged, ErrorState } from '../components/ui';
import { t, tr, useT } from '../lib/i18n';
import { runAction } from '../components/actions';
import { ScenePlayer } from '../components/ScenePlayer';
import { RunDialog } from './Containers';
import { builtByDac } from '../../../../packages/actions/registry';

export default function Images({ route }: { route: { parts: string[] } }) {
  return <div className="page"><NeedDocker>{route.parts[1] ? <Detail ref_={route.parts[1]} /> : <List />}</NeedDocker></div>;
}

type IFilter = 'all' | 'used' | 'unused' | 'dangling';
function List() {
  useT();
  const { data, error, reload } = useApi<any[]>('/docker/images/json', 8000);
  const { data: cs } = useApi<any[]>('/docker/containers/json?all=1', 5000);
  const [pull, setPull] = useState('');
  const [q, setQ] = useState('');
  const [f, setF] = useState<IFilter>('all');
  const [prune, setPrune] = useState(false);
  const used = useMemo(() => new Set((cs ?? []).map((c) => c.ImageID)), [cs]);
  const all = (data ?? []).flatMap((i) => (i.RepoTags?.length ? i.RepoTags : ['<none>:<none>']).map((t: string) => ({ ...i, tag: t })));
  const is = (r: any, k: IFilter) => k === 'all' || (k === 'dangling' ? r.tag === '<none>:<none>' : !!cs && used.has(r.Id) === (k === 'used'));
  const count = (k: IFilter) => (data && (cs || k === 'all' || k === 'dangling') ? all.filter((r) => is(r, k)).length : undefined); // unknown is not 0
  const rows = all.filter((r) => is(r, f) && (r.tag + r.Id).toLowerCase().includes(q.toLowerCase()));
  const { view, pager } = usePaged(rows, 25);
  const total = (data ?? []).reduce((a, i) => a + i.Size, 0);
  const doPull = () => pull && runAction('image.pull', { image: pull.trim() }).then(() => setTimeout(reload, 1500)).catch(() => {});
  return (
    <>
      <PageHead page="images" learn={['image-layers', 'tag-digest']} />
      <div className="grid g-side">
        <Card pad={false}>
          <div className="toolbar">
            <form className="row" style={{ flex: '1 1 320px', maxWidth: 460, flexWrap: 'nowrap' }} onSubmit={(e) => { e.preventDefault(); doPull(); }}>
              <input className="input mono" aria-label={tr('받을 이미지 이름', 'Image to pull')} placeholder="nginx:alpine, redis:7, busybox" value={pull} onChange={(e) => setPull(e.target.value)} />
              <button className="btn primary" type="submit" disabled={!pull}><Download />Pull</button></form>
            <span className="spacer" />
            <button className="btn sm" onClick={() => setPrune(true)}><Trash2 />{tr('정리 (prune)', 'Prune')}</button>
          </div>
          <div className="toolbar" style={{ paddingTop: 0 }}>
            <SearchBox value={q} onChange={setQ} placeholder={tr('태그 또는 ID로 검색', 'Search tag or ID')} />
            <FilterChips value={f} onChange={setF} label={tr('이미지 필터', 'Image filter')} options={[
              { k: 'all', label: t('f.all'), n: count('all') }, { k: 'used', label: t('f.inUse'), n: count('used'), tone: 'ok' },
              { k: 'unused', label: t('f.unused'), n: count('unused') }, { k: 'dangling', label: t('f.dangling'), n: count('dangling'), tone: 'warn' }]} />
          </div>
          {error && !data ? <ErrorState error={error} onRetry={reload} /> : <div className="table-wrap flush">
            <table className="t stack"><thead><tr><th>Repository:Tag</th><th>Image ID</th><th className="num">{tr('크기', 'Size')}</th><th>{tr('생성', 'Created')}</th><th>{tr('사용', 'Usage')}</th><th><span className="sr-only">{tr('작업', 'Actions')}</span></th></tr></thead>
              <tbody>
                {!data && [0, 1, 2].map((i) => <tr key={i}><td colSpan={6}><span className="skel" style={{ height: 16, width: `${70 - i * 12}%` }} /></td></tr>)}
                {view.map((r) => (
                <tr key={r.Id + r.tag}>
                  <td className="cell-name"><a href={'#/images/' + encodeURIComponent(r.tag === '<none>:<none>' ? r.Id : r.tag)} className="mono"><b>{r.tag}</b></a>{r.tag === '<none>:<none>' && <> <Badge kind="warn">dangling</Badge></>}{builtByDac(r.Labels) && <> <Badge>DAC</Badge></>}</td>
                  <td className="mono small" data-label="ID">{shortId(r.Id)}</td><td className="nowrap num" data-label={tr('크기', 'Size')}>{fmtBytes(r.Size)}</td><td className="small muted nowrap" data-label={tr('생성', 'Created')}>{fmtAgo(r.Created * 1000)}</td>
                  <td data-label={tr('사용', 'Usage')}>{used.has(r.Id) ? <Badge kind="ok">{tr('사용 중', 'In use')}</Badge> : <span className="small muted">{cs ? tr('미사용', 'Unused') : '—'}</span>}</td>
                  <td className="actions"><button className="btn sm icon danger" aria-label={tr(`${r.tag} 삭제`, `Remove ${r.tag}`)} title={tr('삭제', 'Remove')} onClick={() => runAction('image.remove', { image: r.tag === '<none>:<none>' ? r.Id : r.tag }).then(reload).catch(() => {})}><Trash2 /></button></td>
                </tr>))}</tbody></table>
            {data && !all.length && <Empty title={tr('이미지가 없습니다', 'No images')}><p>{tr('위 입력창에', 'Type')} <code>nginx:alpine</code>{tr('을 넣고 Pull 해 보세요.', ' above and press Pull.')}</p></Empty>}
            {data && all.length > 0 && !rows.length && <div className="state"><h3>{tr('조건에 맞는 이미지가 없습니다', 'No images match')}</h3><button className="btn sm" onClick={() => { setQ(''); setF('all'); }}>{tr('검색·필터 초기화', 'Reset search and filter')}</button></div>}
          </div>}
          {pager}
          <div className="row small muted" style={{ padding: '10px 12px', borderTop: '1px solid var(--border)' }}><span>{tr(`합계 ${data ? fmtBytes(total) : '—'} (공유 레이어 포함 — system df의 저장 방식별 집계와 다를 수 있음)`, `Total ${data ? fmtBytes(total) : '—'} (shared layers counted per image; system df accounting depends on the storage backend)`)}</span><span className="spacer" /><RealBadge /></div>
        </Card>
        <div className="col" style={{ gap: 16 }}>
          <HubSearch onPick={(n) => setPull(n)} />
          <Card title={tr('이미지 이름의 구조', 'Anatomy of an image name')}><Cmd cmd={'[registry/][namespace/]repository[:tag][@digest]\nnginx  =  docker.io/library/nginx:latest'} prompt={false} wrap={false} /></Card>
        </div>
      </div>
      <div className="grid g2 mt"><ScenePlayer scene={SCENES['scene-pull']} /><ScenePlayer scene={SCENES['scene-layers']} /></div>
      {prune && <PruneDialog images={data ?? []} used={data && cs ? used : null} onClose={() => { setPrune(false); reload(); }} />}
    </>
  );
}

function PruneDialog({ images, used, onClose }: { images: any[]; used: Set<string> | null; onClose: () => void }) {
  const [all, setAll] = useState(false);
  const targets = images.filter((i) => used && !used.has(i.Id) && (all || !i.RepoTags?.length || i.RepoTags[0] === '<none>:<none>'));
  return (
    <Dialog title="이미지 정리 미리보기" onClose={onClose} footer={<><button className="btn" onClick={onClose}>닫기</button><button className="btn danger solid" disabled={!targets.length} onClick={() => runAction('image.prune', { all }).then(onClose).catch(() => {})}>{targets.length}개 정리</button></>}>
      <label className="check"><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} />-a: 컨테이너가 사용하지 않는 모든 이미지 (태그 있는 것 포함)</label>
      <div className="log" style={{ maxHeight: 240 }}>{targets.map((t) => `${shortId(t.Id)}  ${(t.RepoTags ?? ['<none>']).join(', ')}  ${fmtBytes(t.Size)}`).join('\n') || (used ? '정리할 이미지 없음' : '이미지나 컨테이너 목록을 읽지 못해 미리보기를 만들 수 없습니다.')}</div>
      <div className="small">회수 예상: <b>{fmtBytes(targets.reduce((a, t) => a + t.Size, 0))}</b> (공유 레이어는 실제로 덜 회수될 수 있음)</div>
      <Cmd cmd={`docker image prune -f${all ? ' -a' : ''}`} />
    </Dialog>
  );
}

export function HubSearch({ onPick }: { onPick: (name: string) => void }) {
  const [q, setQ] = useState('');
  const [res, setRes] = useState<any>(null);
  const [err, setErr] = useState('');
  const search = async () => { setErr(''); try { setRes(await get('/hub/search?q=' + encodeURIComponent(q))); } catch (e) { setErr((e as Error).message); } };
  return (
    <Card title={tr('Docker Hub 검색', 'Search Docker Hub')} icon={<Search size={16} />}>
      <form className="row" style={{ flexWrap: 'nowrap' }} onSubmit={(e) => { e.preventDefault(); search(); }}><input className="input" aria-label={tr('Docker Hub 검색어', 'Docker Hub query')} placeholder={tr('예: nginx, postgres', 'e.g. nginx, postgres')} value={q} onChange={(e) => setQ(e.target.value)} /><button className="btn" type="submit" disabled={!q.trim()}><Search />{t('c.search')}</button></form>
      {err && <Callout kind="err">{err} — {tr('네트워크가 없으면 Hub 검색은 쓸 수 없습니다.', 'Hub search needs network access.')}</Callout>}
      <div className="col mt" style={{ gap: 6, maxHeight: 320, overflowY: 'auto' }}>
        {res?.results?.map((r: any) => (
          <button key={r.repo_name} className="btn ghost" style={{ height: 'auto', padding: 8, justifyContent: 'flex-start', textAlign: 'left', whiteSpace: 'normal' }} onClick={() => onPick(r.repo_name)}>
            <div style={{ minWidth: 0 }}><div className="row"><b className="mono">{r.repo_name}</b>{r.is_official && <Badge kind="ok">Official</Badge>}<span className="small muted">★{r.star_count}</span></div><div className="small muted ellipsis" style={{ maxWidth: 300 }}>{r.short_description}</div></div>
          </button>))}
      </div>
      {res && <div className="small muted">{tr('조회 시각', 'Fetched')} {new Date(res.at).toLocaleString()} · hub.docker.com</div>}
    </Card>
  );
}

function Detail({ ref_ }: { ref_: string }) {
  const { data: img, error } = useApi<any>(`/docker/images/${encodeURIComponent(ref_)}/json`, 5000);
  const { data: hist, error: historyError } = useApi<any[]>(img?.Id ? `/docker/images/${encodeURIComponent(img.Id)}/history` : null);
  const { data: cs } = useApi<any[]>('/docker/containers/json?all=1', 5000);
  const [tab, setTab] = useState<'layers' | 'meta' | 'inspect' | 'index'>('layers');
  const [target, setTarget] = useState('');
  const [run, setRun] = useState(false);
  const { data: man } = useApi<any>(tab === 'index' ? `/images/${encodeURIComponent(ref_)}/manifest` : null);
  if (error) return <Callout kind="err">{error.message}</Callout>;
  if (!img) return <div className="muted">불러오는 중…</div>;
  const users = (cs ?? []).filter((c) => c.ImageID === img.Id);
  const maxL = Math.max(1, ...(hist ?? []).map((h) => h.Size));
  return (
    <>
      <button className="btn ghost sm" onClick={() => go('images')}><ArrowLeft />이미지 목록</button>
      <PageHead title={<span className="mono">{ref_}</span>} desc={<span className="mono small">{img.Id}</span>} learn={['image-layers', 'tag-digest', 'multi-platform']}
        actions={<><button className="btn primary" onClick={() => setRun(true)}><Play />컨테이너 실행</button><button className="btn danger" onClick={() => runAction('image.remove', { image: ref_ }).then(() => go('images')).catch(() => {})}><Trash2 />삭제</button></>} />
      <div className="grid g-side">
        <div className="col" style={{ gap: 16 }}>
          <Tabs tabs={[['layers', `레이어·History (${hist?.length ?? 0})`], ['meta', '메타데이터'], ['index', '이미지 인덱스'], ['inspect', 'Inspect']]} value={tab} onChange={setTab} />
          {tab === 'layers' && <Card title="이미지 기록 · docker image history --no-trunc" extra={<RealBadge />}>
            <div className="col" style={{ gap: 3 }}>
              {!hist && <p>{historyError?.message || tr('기록 조회 중…', 'Loading history…')}</p>}
              {(hist ?? []).map((h, i) => {
                const by = (h.CreatedBy ?? '').replace(/^\/bin\/sh -c #\(nop\)\s*/, '').replace(/^\|\d+ .*? \/bin\/sh -c /, 'RUN ').replace(/^\/bin\/sh -c /, 'RUN ');
                return <div key={i} className="row" style={{ flexWrap: 'nowrap', alignItems: 'stretch', gap: 10 }}>
                  <div style={{ width: 90, flex: 'none' }}><div style={{ height: 20, width: `${Math.max(4, (100 * h.Size) / maxL)}%`, background: h.Size ? 'var(--dac-primary)' : 'var(--surface-3)', borderRadius: 4 }} /></div>
                  <span className="small nowrap" style={{ width: 72, textAlign: 'right' }}>{fmtBytes(h.Size)}</span>
                  <code className="small ellipsis" title={h.CreatedBy} style={{ flex: 1 }}>{by}</code>
                </div>;
              })}
            </div>
            <p className="small muted mt">{tr('History는 메타데이터도 포함합니다. 0B만으로 파일 변경을 판정할 수 없습니다. 오른쪽 RootFS는 최종 이미지의 파일시스템 차이 ID입니다. 빌드 캐시는 빌드 로그에서, 컨테이너 쓰기 계층은 docker diff에서 봅니다.', 'History includes metadata. Zero bytes alone cannot establish a filesystem change. RootFS lists final diff IDs. Check build logs for cache hits and docker diff for container writes.')}</p>
          </Card>}
          {tab === 'meta' && <Card title="이미지 설정"><KV rows={[
            ['RepoTags', img.RepoTags?.join(', ')], ['RepoDigests', <code className="small">{img.RepoDigests?.join('\n') || '없음 (로컬 빌드/아직 push 안 함)'}</code>], ['크기', fmtBytes(img.Size)], ['생성', img.Created?.slice(0, 19)],
            ['플랫폼', `${img.Os}/${img.Architecture}${img.Variant ? '/' + img.Variant : ''}`], ['Entrypoint', <code>{JSON.stringify(img.Config?.Entrypoint)}</code>], ['Cmd', <code>{JSON.stringify(img.Config?.Cmd)}</code>],
            ['Env', <code className="small">{img.Config?.Env?.join('\n')}</code>], ['ExposedPorts', Object.keys(img.Config?.ExposedPorts ?? {}).join(', ') || '—'], ['User', img.Config?.User || 'root (기본)'], ['WorkingDir', img.Config?.WorkingDir || '/'],
            ['Labels', <code className="small">{Object.entries(img.Config?.Labels ?? {}).map(([k, v]) => `${k}=${v}`).join('\n') || '—'}</code>], ['레이어 수', img.RootFS?.Layers?.length]]} /></Card>}
          {tab === 'index' && <Card title="이미지 인덱스 · 플랫폼별 매니페스트" extra={<Badge>[권장]</Badge>}>
            {!man ? <div className="muted">레지스트리에서 조회 중…</div> : man.code ? <Callout kind="info">{man.error || '로컬 전용 이미지이거나 레지스트리에 접근할 수 없습니다.'}</Callout> : <>
              {Array.isArray(man.raw?.manifests) ? <table className="t"><thead><tr><th>플랫폼</th><th>digest</th><th>종류</th></tr></thead><tbody>{man.raw.manifests.filter(Boolean).map((m: any, i: number) => <tr key={i}><td>{m.platform ? `${m.platform.os}/${m.platform.architecture}${m.platform.variant ? '/' + m.platform.variant : ''}` : '—'}</td><td className="mono small">{m.digest ? `${String(m.digest).slice(0, 23)}…` : '—'}</td><td className="small">{m.annotations?.['vnd.docker.reference.type'] === 'attestation-manifest' ? <Badge kind="info">attestation (SBOM/provenance)</Badge> : 'image'}</td></tr>)}</tbody></table> : <JsonView data={man.raw} max={300} />}
              <Cmd cmd={man.cmd} /></>}
          </Card>}
          {tab === 'inspect' && <Card title="docker image inspect"><JsonView data={img} /></Card>}
        </div>
        <div className="col" style={{ gap: 16 }}>
          <Card title="이 이미지를 쓰는 컨테이너">{users.length ? users.map((c) => <div key={c.Id}><a href={'#/containers/' + encodeURIComponent(cname(c))}>{cname(c)}</a> <Badge>{c.State}</Badge></div>) : <span className="small muted">없음 — 삭제해도 컨테이너에 영향 없음</span>}</Card>
          <Card title="태그 · Push" icon={<Tag size={16} />}>
            <div className="row"><input className="input mono" placeholder="localhost:5000/myapp:1.0" value={target} onChange={(e) => setTarget(e.target.value)} /><button className="btn" disabled={!target} onClick={() => runAction('image.tag', { image: ref_, target }).catch(() => {})}>tag</button></div>
            <button className="btn mt" disabled={!target} onClick={() => runAction('image.push', { image: target }).catch(() => {})}><Upload />Push {target || '(태그 먼저)'}</button>
            <p className="small muted mt">태그는 같은 Image ID에 붙는 새 이름입니다. 이름 앞부분이 Push할 레지스트리 주소가 됩니다.</p>
          </Card>
          <Card title="레이어 스택" icon={<Layers size={16} />}>
            <div className="col" style={{ gap: 3, flexDirection: 'column-reverse' }}>{(img.RootFS?.Layers ?? []).map((l: string, i: number) => <div key={l} style={{ background: `color-mix(in srgb, var(--dac-primary) ${30 + i * 8}%, transparent)`, borderRadius: 4, padding: '3px 8px' }} className="mono small ellipsis">{i + 1}. {l.slice(7, 19)}</div>)}</div>
            <div className="small muted mt">↑ 컨테이너를 만들면 이 위에 쓰기 레이어가 생깁니다.</div>
          </Card>
        </div>
      </div>
      {run && <RunDialog init={{ image: ref_, ports: Object.keys(img.Config?.ExposedPorts ?? {}).slice(0, 1).map((p) => `127.0.0.1:8080:${p.split('/')[0]}`) }} onClose={() => setRun(false)} />}
    </>
  );
}
