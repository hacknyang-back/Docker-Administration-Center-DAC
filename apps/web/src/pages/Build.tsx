import { useEffect, useMemo, useState } from 'react';
import { Hammer, Trash2, FileCode2, Square } from 'lucide-react';
import { SCENES } from '../../../../packages/visual/scenes/index';
import { useApi, get, post, fmtBytes, cliText } from '../lib/api';
import { diskUse, fmtDocker } from '../lib/df';
import { tr } from '../lib/i18n';
import { go } from '../lib/state';
import { PageHead, Card, NeedDocker, Badge, Field, Cmd, Tabs, RealBadge, KV, Empty } from '../components/ui';
import { runAction, useJob, LogBox } from '../components/actions';
import { ScenePlayer } from '../components/ScenePlayer';
import { ProjectPicker } from './DockerfileStudio';
import { leftOut } from '../../../../packages/actions/clip';
import { parseBuildLog } from '../../../../packages/lint/buildlog';
import { ACTIONS, projectFolder } from '../../../../packages/actions/registry';
import { route as path_ } from '../lib/route';

interface Rec { at: number; ms: number; tag: string; /** Missing: the log was too long to tell. */ steps?: number; cached?: number; size?: number; image?: string; layers?: string[]; ok: boolean }
const cachedOf = (r: Rec) => (r.steps === undefined ? '—' : `${r.cached}/${r.steps}`);
const recKey = (dir: string) => 'dac.builds.' + dir;
const readRecs = (dir: string): Rec[] => { try { const r = JSON.parse(localStorage.getItem(recKey(dir)) ?? '[]'); return Array.isArray(r) ? r.filter((x) => x && typeof x.ms === 'number') : []; } catch { return []; } };

export default function Build({ route }: { route: { parts: string[] } }) {
  const dir = route.parts[1];
  const [tab, setTab] = useState<'build' | 'cache' | 'builders'>('build');
  return (
    <div className="page"><NeedDocker>
      <PageHead page="build" learn={['build-cache', 'multi-stage', 'multi-platform', 'dockerfile']} />
      <Tabs tabs={[['build', '빌드'], ['cache', '빌드 캐시'], ['builders', 'Builder · 플랫폼']]} value={tab} onChange={setTab} />
      {tab === 'build' && (dir ? <BuildRun key={dir} dir={dir} /> : <div className="grid g2"><ProjectPicker page="build" dir={dir} file="Dockerfile" starter={'FROM nginx:alpine\n'} /><ScenePlayer scene={SCENES['scene-build-cache']} /></div>)}
      {tab === 'cache' && <CacheTab />}
      {tab === 'builders' && <Builders />}
    </NeedDocker></div>
  );
}

function BuildRun({ dir }: { dir: string }) {
  const [tag, setTag] = useState(`${dir.toLowerCase().replace(/[^a-z0-9._-]/g, '-').replace(/^[._-]+|[._-]+$/g, '') || 'app'}:latest`);
  const [noCache, setNoCache] = useState(false);
  const [target, setTarget] = useState('');
  const [jobId, setJobId] = useState<string | null>(null);
  const [requestedTag, setRequestedTag] = useState('');
  const [t0, setT0] = useState(0);
  const { log, end } = useJob(jobId);
  const steps = useMemo(() => parseBuildLog(log), [log]), cut = useMemo(() => leftOut(log) > 0, [log]);
  const [recs, setRecs] = useState<Rec[]>(() => readRecs(dir));
  const args = { dir, tag, noCache, target: target || undefined, lab: 'build' };
  useEffect(() => {
    if (!end || !jobId) return;
    (async () => {
      const img = end.status === 'success' ? await get(`/docker/images/${encodeURIComponent(requestedTag)}/json`).catch(() => null) : null;
      const count = cut ? {} : { steps: steps.length, cached: steps.filter((s) => s.cached).length };
      const r: Rec = { at: Date.now(), ms: Date.now() - t0, tag: requestedTag, ...count, image: img?.Id, layers: img?.RootFS?.Layers, size: img?.Size, ok: end.status === 'success' };
      const next = [r, ...recs].slice(0, 10); setRecs(next); localStorage.setItem(recKey(dir), JSON.stringify(next));
    })();
  }, [end]);
  const start = async () => { setRequestedTag(tag); setT0(Date.now()); const r = await runAction('build.run', args, { drawer: false }).catch(() => null); if (r?.jobId) setJobId(r.jobId); };
  const running = jobId && !end;
  const prev = recs[1]; const last = recs[0];
  return (
    <div className="grid g-side">
      <div className="col" style={{ gap: 16, minWidth: 0 }}>
        <Card title={<span className="row">빌드: <code>{projectFolder(dir)}</code></span>} extra={<button className="btn sm ghost" onClick={() => go(path_('dockerfile', dir))}><FileCode2 />Dockerfile 편집</button>}>
          <div className="form-grid">
            <Field label="이미지 태그 (-t)"><input className="input mono" value={tag} onChange={(e) => setTag(e.target.value)} /></Field>
            <Field label="--target (멀티 스테이지, 선택)"><input className="input mono" value={target} onChange={(e) => setTarget(e.target.value)} placeholder="build" /></Field>
            <label className="check"><input type="checkbox" checked={noCache} onChange={(e) => setNoCache(e.target.checked)} />--no-cache (캐시 무시)</label>
          </div>
          <Cmd cmd={ACTIONS['build.run'].cli(args)} />
          <div className="row">{running ? <button className="btn danger" onClick={() => post(`/jobs/${jobId}/cancel`)}><Square />취소</button> : <button className="btn primary" disabled={!tag} onClick={start}><Hammer />빌드</button>}
            {end && <Badge kind={end.status === 'success' ? 'ok' : 'err'}>{end.status === 'success' ? '성공' : '실패'}</Badge>}</div>
        </Card>
        {jobId && <Card title="빌드 단계" extra={<RealBadge />}>
          {steps.length ? <div className="col" style={{ gap: 3 }}>{steps.map((s) => (
            <div key={s.n} className="row small" style={{ flexWrap: 'nowrap' }}>
              <span className="mono muted" style={{ width: 34 }}>#{s.n}</span>
              {s.error ? <Badge kind="err">ERROR</Badge> : s.cached ? <Badge kind="ok">CACHED</Badge> : s.done ? <Badge kind="info">{s.sec?.toFixed(1)}s</Badge> : s.lost ? <Badge>{tr('결과 생략', 'result left out')}</Badge> : end ? <Badge>끝나지 않음</Badge> : <Badge kind="warn">실행 중</Badge>}
              {s.name ? <code className="ellipsis" title={s.name}>{s.name}</code> : <span className="muted">{tr('이름 생략', 'name left out')}</span>}</div>))}
            {cut && <p className="small muted">{tr('로그가 길어 가운데를 뺐습니다. 그 부분에만 있던 단계는 이 목록에 없습니다.', 'The log is long and its middle is left out. Steps that were only in that part are not in this list.')}</p>}</div> : <p className="small muted">BuildKit 출력 대기 중…</p>}
          <details className="mt"><summary className="small">전체 로그</summary><LogBox text={log} max={360} /></details>
        </Card>}
      </div>
      <div className="col" style={{ gap: 16 }}>
        <Card title="빌드 비교" extra={<span className="small muted">최근 2회</span>}>
          {last && prev ? <table className="t"><thead><tr><th /><th>이전</th><th>이번</th></tr></thead><tbody>
            <tr><td>시간</td><td>{(prev.ms / 1000).toFixed(1)}s</td><td><b>{(last.ms / 1000).toFixed(1)}s</b></td></tr>
            <tr><td>CACHED</td><td>{cachedOf(prev)}</td><td><b>{cachedOf(last)}</b></td></tr>
            <tr><td>태그</td><td className="mono small">{prev.tag}</td><td className="mono small">{last.tag}</td></tr>
            <tr><td>종료 후 태그 ID</td>{[prev,last].map((r,i) => <td key={i}><code title={r.image}>{r.image?.slice(7,19) ?? '—'}</code></td>)}</tr>
            <tr><td>RootFS</td><td>{prev.layers?.length ?? '—'}</td><td>{last.layers?.length ?? '—'}</td></tr>
            <tr><td>공통 diff ID</td><td colSpan={2}>{prev.layers && last.layers ? new Set(last.layers.filter(x => prev.layers!.includes(x))).size : '—'}</td></tr>
            <tr><td>이미지 Size</td><td>{fmtBytes(prev.size)}</td><td><b>{fmtBytes(last.size)}</b></td></tr>
            <tr><td>결과</td><td>{prev.ok ? '성공' : '실패'}</td><td>{last.ok ? '성공' : '실패'}</td></tr></tbody></table>
            : <p className="small muted">두 번 빌드하면 시간과 캐시 재사용을 비교합니다. 아무것도 바꾸지 않고 다시 빌드해 보세요 — 거의 모든 단계가 CACHED가 됩니다.</p>}
        </Card>
        <p className="small muted">{tr('CACHED는 빌드 로그의 단계입니다. 같은 diff ID나 캐시 적중만으로 이미지 ID, 압축 전송량 또는 물리 디스크 사용량을 알 수 없습니다.', 'CACHED describes build steps. Shared diff IDs or cache hits do not establish image identity, compressed transfer or physical usage.')}</p>
        <ScenePlayer scene={SCENES['scene-build-cache']} />
      </div>
    </div>
  );
}

function CacheTab() {
  const { data, reload } = useApi<any>('/cli/buildx-du', 0);
  const { data: df, reload: reloadDf } = useApi<any>('/docker/system/df'), again = () => { reload(); reloadDf(); };
  const use = diskUse(df).cache, bytes = (b: number | null) => (!df ? '—' : fmtDocker(b) ?? '확인 불가');
  return (
    <div className="grid g2">
      <Card title="빌드 캐시 사용량" extra={<RealBadge />}>
        <KV rows={[['항목', use.count ?? '—'], ['합계', bytes(use.size)], ['회수 가능', bytes(use.reclaim)]]} />
        <div className="row mt"><button className="btn danger" onClick={() => runAction('builder.prune', {}).then(again).catch(() => {})}><Trash2 />사용 안 하는 캐시 정리</button><button className="btn danger ghost" onClick={() => runAction('builder.prune', { all: true }).then(again).catch(() => {})}>모두 정리 (--all)</button></div>
        <Cmd cmd={'docker buildx du\ndocker buildx prune -f'} />
      </Card>
      <Card title="docker buildx du">{data ? <LogBox text={cliText(data) || '(캐시 없음)'} max={360} /> : <span className="small muted">불러오는 중…</span>}</Card>
    </div>
  );
}

function Builders() {
  const { data: ls } = useApi<any>('/cli/buildx-ls');
  const { data: ins } = useApi<any>('/cli/buildx-inspect');
  const { data: info } = useApi<any>('/docker/info');
  return (
    <div className="grid g2">
      <Card title="Builder 목록 (docker buildx ls)" extra={<RealBadge />}>{ls ? (ls.code === 0 ? <LogBox text={cliText(ls)} max={300} /> : <Empty title="buildx 정보를 가져올 수 없습니다"><code className="small">{cliText(ls)}</code></Empty>) : null}<Cmd cmd="docker buildx ls" /></Card>
      <Card title="멀티 플랫폼 빌드 진단">
        <KV rows={[['호스트 아키텍처', info?.Architecture], ['이미지 저장소', info?.DriverStatus?.some((d: string[]) => d[1]?.includes('snapshotter')) ? 'containerd image store (멀티 플랫폼 이미지 로컬 저장 가능)' : info?.Driver]]} />
        {ins && <LogBox text={cliText(ins)} max={200} />}
        <p className="small">다른 아키텍처(arm64) 빌드는 QEMU 에뮬레이션(binfmt)이 필요합니다. 설치되어 있지 않으면 위 Platforms 목록에 linux/amd64 계열만 보입니다.</p>
        <Cmd cmd={'docker buildx build --platform linux/amd64,linux/arm64 -t myapp:multi .'} />
      </Card>
    </div>
  );
}
