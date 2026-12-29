import { useState } from 'react';
import { Plus, Trash2, FolderOpen, Archive, RotateCcw, FlaskConical, Play } from 'lucide-react';
import { SCENES } from '../../../../packages/visual/scenes/index';
import { useApi, get, fmtBytes, fmtAgo, cname } from '../lib/api';
import { PageHead, Card, NeedDocker, Cmd, Badge, Dialog, Field, Callout, RealBadge, KV, CatTip, SearchBox, FilterChips, usePaged, Empty, ErrorState } from '../components/ui';
import { t, tr, useT } from '../lib/i18n';
import { runAction, LogBox } from '../components/actions';
import { ScenePlayer } from '../components/ScenePlayer';
import { ACTIONS, q as quote } from '../../../../packages/actions/registry';

type VFilter = 'all' | 'used' | 'unused' | 'anon';
export default function Volumes() {
  useT();
  const { data, error, reload } = useApi<any>('/docker/volumes', 8000);
  const { data: df, reload: rdf } = useApi<any>('/docker/system/df', 15000);
  const { data: cs } = useApi<any[]>('/docker/containers/json?all=1', 8000);
  const { data: backups, reload: rb } = useApi<any[]>('/backups');
  const { data: meta } = useApi<{ workspace?: string }>('/meta');
  const dir = `${meta?.workspace ?? '~/dac-workspace'}/backups`; // only for the command shown: the server always uses this folder
  const [name, setName] = useState('');
  const [sel, setSel] = useState<string | null>(null);
  const [browse, setBrowse] = useState<any>(null);
  const [prune, setPrune] = useState(false);
  const usage = Object.fromEntries((df?.Volumes ?? []).map((v: any) => [v.Name, v.UsageData]));
  const usedBy = (v: string) => (cs ?? []).filter((c) => c.Mounts?.some((m: any) => m.Name === v));
  const vols = data?.Volumes ?? [];
  const [q, setQ] = useState('');
  const [f, setF] = useState<VFilter>('all');
  const isAnon = (n: string) => /^[0-9a-f]{64}$/.test(n);
  const is = (v: any, k: VFilter) => k === 'all' || (k === 'anon' ? isAnon(v.Name) : !!cs && (usedBy(v.Name).length > 0) === (k === 'used'));
  const count = (k: VFilter) => (data && (cs || k === 'all' || k === 'anon') ? vols.filter((v: any) => is(v, k)).length : undefined); // unknown is not 0
  const rows = vols.filter((v: any) => is(v, f) && (v.Name + ' ' + (v.Labels?.['com.docker.compose.project'] ?? '')).toLowerCase().includes(q.toLowerCase()));
  const { view, pager } = usePaged(rows, 25);
  const refresh = () => { reload(); rdf(); rb(); };
  return (
    <div className="page"><NeedDocker>
      <PageHead page="volumes" learn={['volumes', 'writable-layer', 'storage-drivers']}
        actions={<><div className="row"><input className="input mono" style={{ width: 180 }} placeholder="새 볼륨 이름" value={name} onChange={(e) => setName(e.target.value)} /><button className="btn primary" disabled={!name} onClick={() => runAction('volume.create', { name }).then(() => { setName(''); refresh(); }).catch(() => {})}><Plus />생성</button></div><button className="btn" onClick={() => setPrune(true)}>정리</button></>} />
      <div className="grid g-side">
        <Card pad={false}>
          <div className="toolbar">
            <SearchBox value={q} onChange={setQ} placeholder={tr('볼륨 이름 또는 Compose 프로젝트로 검색', 'Search volume name or project')} />
            <FilterChips value={f} onChange={setF} label={tr('볼륨 필터', 'Volume filter')} options={[
              { k: 'all', label: t('f.all'), n: count('all') }, { k: 'used', label: t('f.inUse'), n: count('used'), tone: 'ok' },
              { k: 'unused', label: t('f.unused'), n: count('unused') }, { k: 'anon', label: tr('익명', 'Anonymous'), n: count('anon') }]} />
          </div>
          {error && !data ? <ErrorState error={error} onRetry={reload} /> : <div className="table-wrap flush"><table className="t stack"><thead><tr><th>{tr('이름', 'Name')}</th><th>{tr('드라이버', 'Driver')}</th><th className="num">{tr('크기', 'Size')}</th><th>{tr('사용 중인 컨테이너', 'Used by')}</th><th>{tr('생성', 'Created')}</th><th><span className="sr-only">{tr('작업', 'Actions')}</span></th></tr></thead><tbody>
            {!data && [0, 1, 2].map((i) => <tr key={i}><td colSpan={6}><span className="skel" style={{ height: 16, width: `${70 - i * 12}%` }} /></td></tr>)}
            {view.map((v: any) => { const u = usedBy(v.Name); const anon = isAnon(v.Name); return (
              <tr key={v.Name} className={sel === v.Name ? 'sel' : ''} onClick={() => setSel(v.Name)}>
                <td className="cell-name"><button type="button" className="linkish mono" aria-pressed={sel === v.Name} title={tr(`${v.Name} 상세 보기`, `Show ${v.Name} details`)} onClick={(e) => { e.stopPropagation(); setSel(v.Name); }}><b>{anon ? v.Name.slice(0, 12) + '…' : v.Name}</b></button> {anon && <Badge>{tr('익명', 'anonymous')}</Badge>} {v.Labels?.['com.docker.compose.project'] && <Badge>compose</Badge>} {v.Labels?.['com.hacknyang.dac.managed'] && <Badge>DAC</Badge>}</td>
                <td className="small" data-label={tr('드라이버', 'Driver')}>{v.Driver}</td><td className="nowrap small num" data-label={tr('크기', 'Size')}>{usage[v.Name]?.Size >= 0 ? fmtBytes(usage[v.Name].Size) : '—'}</td>
                <td className="small" data-label={tr('사용', 'Used by')}>{u.length ? u.map((c) => cname(c)).join(', ') : <span className="muted">{cs ? tr('사용 안 함', 'none') : '—'}</span>}</td>
                <td className="small muted nowrap" data-label={tr('생성', 'Created')}>{v.CreatedAt ? fmtAgo(Date.parse(v.CreatedAt)) : ''}</td>
                <td className="actions">
                  <button className="btn sm icon" aria-label="내용 보기" title="내용 보기" onClick={async (e) => { e.stopPropagation(); setBrowse({ name: v.Name, loading: true }); setBrowse({ name: v.Name, ...(await get(`/volumes/${encodeURIComponent(v.Name)}/browse`).catch((x) => ({ out: tr(`읽지 못했습니다: ${x.message}`, `Could not read: ${x.message}`) }))) }); }}><FolderOpen /></button>{' '}
                  <button className="btn sm icon" aria-label="백업" title="백업" onClick={(e) => { e.stopPropagation(); runAction('volume.backup', { name: v.Name, dir }).then(rb).catch(() => {}); }}><Archive /></button>{' '}
                  <button className="btn sm icon danger" aria-label="삭제" title="삭제" onClick={(e) => { e.stopPropagation(); runAction('volume.remove', { name: v.Name }, { warning: u.length ? `사용 중: ${u.map((c) => cname(c)).join(', ')}` : undefined }).then(refresh).catch(() => {}); }}><Trash2 /></button>
                </td></tr>); })}
          </tbody></table>
          {data && !vols.length && <Empty title={tr('볼륨이 없습니다', 'No volumes')}><p>{tr('위에서 이름을 넣고 생성하거나, 아래 영속성 실습으로 만들어 보세요.', 'Create one above, or with the persistence lab below.')}</p></Empty>}
          {data && vols.length > 0 && !rows.length && <div className="state"><h3>{tr('조건에 맞는 볼륨이 없습니다', 'No volumes match')}</h3><button className="btn sm" onClick={() => { setQ(''); setF('all'); }}>{tr('검색·필터 초기화', 'Reset search and filter')}</button></div>}
          </div>}
          {pager}
        </Card>
        <div className="col" style={{ gap: 16 }}>
          {sel && <VolDetail name={sel} />}
          <Card title="백업 파일" icon={<Archive size={16} />} extra={<code className="small muted ellipsis" title={dir}>{dir}</code>}>
            {backups?.length === 0 && <p className="small muted">아직 백업이 없습니다. 표의 백업 버튼(보관함 아이콘)으로 만드세요.</p>}
            {!!backups?.length && <p className="small muted">{sel ? <>복원하면 <b className="mono">{sel}</b> 볼륨의 같은 이름 파일을 덮어씁니다.</> : '복원하려면 왼쪽 표에서 볼륨을 먼저 누르세요.'}</p>}
            {(backups ?? []).map((b) => <div key={b.file} className="row small" style={{ flexWrap: 'nowrap' }}><code className="ellipsis">{b.file}</code><span className="muted nowrap">{fmtBytes(b.size)}</span>
              <button className="btn sm" disabled={!sel} title={sel ? `${sel}에 복원` : '복원할 볼륨을 먼저 선택'} onClick={() => runAction('volume.restore', { name: sel, file: b.file, dir }).catch(() => {})}><RotateCcw />복원</button></div>)}
            <Cmd cmd={ACTIONS['volume.backup'].cli({ name: sel ?? 'dac-data', dir })} />
          </Card>
        </div>
      </div>
      <PersistenceLab onChange={refresh} />
      <div className="grid g2 mt"><ScenePlayer scene={SCENES['scene-volumes']} /><Card title="-v 와 --mount 문법 비교"><Cmd cmd={'# 짧은 문법\ndocker run -v dac-data:/data nginx\ndocker run -v $HOME/site:/usr/share/nginx/html:ro nginx\n# 긴 문법 (명시적, 권장)\ndocker run --mount type=volume,src=dac-data,dst=/data nginx\ndocker run --mount type=bind,src=$HOME/site,dst=/usr/share/nginx/html,readonly nginx\ndocker run --mount type=tmpfs,dst=/tmp,tmpfs-size=64m nginx'} wrap={false} />
        <p className="small mt">차이: <code>-v</code>는 호스트 경로가 없으면 <b>디렉터리를 새로 만들고</b>, <code>--mount</code>는 <b>오류</b>를 냅니다. 이미지 안의 내용이 있는 경로에 빈 볼륨을 연결하면 내용이 볼륨으로 복사되지만, bind mount는 그 경로를 가립니다.</p>
        <p className="small muted">Engine 29 신규 설치의 이미지 데이터는 containerd snapshotter(overlayfs)가, 볼륨 데이터는 <code>/var/lib/docker/volumes</code>가 관리합니다.</p></Card></div>
      {browse && <Dialog title={`볼륨 내용: ${browse.name}`} onClose={() => setBrowse(null)}><LogBox text={browse.loading ? '임시 busybox 컨테이너로 읽는 중…' : browse.out} max={420} /><Cmd cmd={`docker run --rm -v ${quote(browse.name)}:/data:ro busybox find /data -maxdepth 3`} /></Dialog>}
      {prune && <Dialog title="볼륨 정리 미리보기" onClose={() => setPrune(false)} footer={<><button className="btn" onClick={() => setPrune(false)}>닫기</button><button className="btn danger solid" disabled={!data || !cs} onClick={() => runAction('volume.prune', { all: false }).then(() => { setPrune(false); refresh(); }).catch(() => {})}>익명 볼륨 정리</button><button className="btn danger" disabled={!data || !cs} onClick={() => runAction('volume.prune', { all: true }).then(() => { setPrune(false); refresh(); }).catch(() => {})}>--all (이름 있는 것도)</button></>}>
        <p className="small">사용하지 않는 볼륨: 기본은 <b>익명 볼륨</b>만, <code>--all</code>은 이름 있는 볼륨까지 삭제합니다. 데이터는 되돌릴 수 없습니다.</p>
        <div className="log">{!data || !cs ? tr('볼륨이나 컨테이너 목록을 읽지 못해 미리보기를 만들 수 없습니다.', 'No preview: the volume or container list could not be read.') : vols.filter((v: any) => !usedBy(v.Name).length).map((v: any) => `${/^[0-9a-f]{64}$/.test(v.Name) ? '[익명] ' : '[이름] '}${v.Name}  ${fmtBytes(usage[v.Name]?.Size)}`).join('\n') || '없음'}</div>
      </Dialog>}
    </NeedDocker></div>
  );
}

function VolDetail({ name }: { name: string }) {
  const { data: v } = useApi<any>(`/docker/volumes/${encodeURIComponent(name)}`);
  if (!v) return null;
  return <Card title={`볼륨: ${name}`} extra={<RealBadge />}><KV rows={[['Driver', v.Driver], ['Mountpoint', <code className="small">{v.Mountpoint}</code>], ['Scope', v.Scope], ['Labels', <code className="small">{Object.entries(v.Labels ?? {}).map(([k, x]) => `${k}=${x}`).join('\n') || '—'}</code>], ['Options', JSON.stringify(v.Options ?? {})]]} />
    <p className="small muted">Mountpoint는 root만 읽을 수 있습니다. 내용은 임시 컨테이너로 보는 것이 안전합니다.</p></Card>;
}

/** 14.2 hands-on: write data → rm → recreate → is it still there? (with and without a volume) */
function PersistenceLab({ onChange }: { onChange: () => void }) {
  const [mode, setMode] = useState<'volume' | 'none'>('volume');
  const [log, setLog] = useState<string[]>([]);
  const [step, setStep] = useState(0);
  const c = 'dac-persist';
  const vol = mode === 'volume' ? ['dac-persist-data:/data'] : [];
  const add = (s: string) => setLog((l) => [...l, s]);
  const show = (id: string, args: any, out = '') => add(`$ ${ACTIONS[id].cli(args)}${out && '\n' + out}`);
  const box = { image: 'busybox', name: c, volumes: vol, cmd: 'mkdir -p /data && sleep 3600', lab: 'storage', step: 'persist' };
  const put = { name: c, cmd: `echo "저장 시각 $(date +%T)" > /data/hello.txt && cat /data/hello.txt` }, look = { name: c, cmd: 'cat /data/hello.txt 2>&1 || true' };
  const steps = [
    { t: '1. 컨테이너 생성', run: async () => { await runAction('container.remove', { name: c, force: true }, { quiet: true }).catch(() => {}); await runAction('container.run', box, { quiet: true }); show('container.run', box); } },
    { t: '2. 데이터 저장', run: async () => { const r = await runAction('container.exec', put, { quiet: true }); show('container.exec', put, r.out); } },
    { t: '3. 컨테이너 삭제', run: async () => { await runAction('container.remove', { name: c, force: true }, { quiet: true, confirm: false }).catch(async () => {}); show('container.remove', { name: c, force: true }); } },
    { t: '4. 컨테이너 재생성', run: async () => { await runAction('container.run', box, { quiet: true }); show('container.run', box); } },
    { t: '5. 데이터 확인', run: async () => { const r = await runAction('container.exec', look, { quiet: true }); show('container.exec', look, r.out); add(/저장 시각/.test(r.out) ? '✅ 데이터가 살아 있습니다! (볼륨에 저장됨)' : '❌ 데이터가 사라졌습니다 (쓰기 레이어와 함께 삭제됨)'); } },
  ];
  const next = async () => { try { await steps[step].run(); setStep(step + 1); onChange(); } catch (e) { add('오류: ' + (e as Error).message); } };
  return (
    <Card className="mt" title="실습: 컨테이너를 지우면 데이터는?" icon={<FlaskConical size={16} />} extra={<RealBadge />}>
      <div className="grid g2">
        <div className="col">
          <div className="row"><span className="small muted">저장 방식</span><button className={'btn sm ' + (mode === 'volume' ? 'primary' : '')} onClick={() => { setMode('volume'); setStep(0); setLog([]); }}>Named Volume 사용</button><button className={'btn sm ' + (mode === 'none' ? 'primary' : '')} onClick={() => { setMode('none'); setStep(0); setLog([]); }}>볼륨 없이</button></div>
          <div className="steps">{steps.map((s, i) => <div key={i} className={'step' + (i === step ? ' on' : '')}><span className={'n ' + (i < step ? 'ok' : '')}>{i + 1}</span><span>{s.t}</span><span /></div>)}</div>
          <div className="row">{step < steps.length ? <button className="btn primary" onClick={next}><Play />{steps[step].t} 실행</button> : <button className="btn" onClick={() => { setStep(0); setLog([]); }}>다시 하기</button>}</div>
          <CatTip mood={log.some((l) => l.startsWith('✅')) ? 'happy' : log.some((l) => l.startsWith('❌')) ? 'sad' : 'think'}>두 방식으로 모두 해 보고 결과를 비교해 보세요. 3단계에서 삭제 확인 창이 뜹니다.</CatTip>
        </div>
        <LogBox text={log.join('\n')} max={320} />
      </div>
    </Card>
  );
}

export { Field, Callout };
