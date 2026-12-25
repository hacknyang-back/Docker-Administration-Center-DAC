import { useState } from 'react';
import { ArrowLeft, Copy, ShieldCheck, CheckCircle2, Circle, Boxes, FileText } from 'lucide-react';
import { useApi, get, post } from '../lib/api';
import { go, toast, useStatus, engineUp } from '../lib/state';
import { PageHead, Card, Badge, Callout, Dialog, Field, KV, ConceptBadge, RealBadge, Empty } from '../components/ui';
import { Markdown } from '../components/Markdown';
import { route } from '../lib/route';

const LEVEL: Record<string, [string, 'ok' | 'info' | 'warn']> = { beginner: ['입문', 'ok'], intermediate: ['중급', 'info'], advanced: ['고급', 'warn'] };

export default function Templates({ route: at }: { route: { parts: string[] } }) {
  const { data } = useApi<any[]>('/templates');
  const t = data?.find((x) => x.dir === at.parts[1]);
  return <div className="page">{at.parts[1] ? (data ? (t ? <Detail t={t} /> : <Empty title="템플릿을 찾을 수 없습니다" mood="sad" />) : null) : <Index list={data ?? []} />}</div>;
}

function Index({ list }: { list: any[] }) {
  return (
    <>
      <PageHead page="templates" learn={['compose-model']} />
      <div className="grid g3">{[...list].sort((a, b) => (a.order ?? 99) - (b.order ?? 99)).map((t) => (
        <a key={t.dir} href={'#/templates/' + t.dir} className="card learn-card">
          <div className="row" style={{ flexWrap: 'nowrap' }}><Boxes size={18} style={{ color: 'var(--dac-primary)', flex: 'none' }} /><b style={{ flex: 1 }}>{t.title}</b><Badge kind={LEVEL[t.level]?.[1]}>{LEVEL[t.level]?.[0]}</Badge></div>
          <p className="small muted" style={{ margin: '6px 0' }}>{t.summary}</p>
          <div className="row small">{t.images.map((i: string) => <code key={i}>{i}</code>)}{t.ports?.map((p: number) => <Badge key={p}>:{p}</Badge>)}</div>
        </a>))}</div>
    </>
  );
}

function Detail({ t }: { t: any }) {
  const s = useStatus();
  const { data: files } = useApi<{ path: string; content: string }[]>(`/templates/${t.dir}/files`);
  const [sel, setSel] = useState('compose.yaml');
  const [copy, setCopy] = useState(false);
  const [ver, setVer] = useState<any>(null);
  const { data: copies, reload } = useApi<{ name: string; project: string; port: number | null; sharedWith: string[] }[]>(`/templates/${t.dir}/copies`);
  const verify = async (copy?: string) => { try { setVer(await post(`/templates/${t.dir}/verify`, { copy })); } catch (e: any) { toast('err', e.message); } };
  const readme = files?.find((f) => f.path === 'README.md')?.content.replace(/^# .*\n+/, '') ?? ''; // its title is the page title
  const shown = files?.find((f) => f.path === sel);
  return (
    <>
      <button className="btn ghost sm" onClick={() => go('templates')}><ArrowLeft />템플릿</button>
      <PageHead title={<span className="row">{t.title}<Badge kind={LEVEL[t.level]?.[1]}>{LEVEL[t.level]?.[0]}</Badge></span>} desc={t.summary} learn={t.learn}
        actions={<><button className="btn primary" onClick={() => setCopy(true)}><Copy />작업 폴더로 복사</button><button className="btn" disabled={!engineUp(s)} onClick={() => verify((copies?.find((c) => c.name === t.dir) ?? copies?.[0])?.name)}><ShieldCheck />동작 검증</button></>} />
      <div className="grid g-side">
        <div className="col" style={{ gap: 16, minWidth: 0 }}>
          {t.flow && <Card title="요청·데이터 흐름" extra={<ConceptBadge />}><Flow nodes={t.flow} /></Card>}
          <Card><Markdown text={readme} /></Card>
          <Card title="파일" icon={<FileText size={16} />}>
            <div className="row mb">{files?.filter((f) => f.path !== 'template.yaml').map((f) => <button key={f.path} className={'btn sm ' + (f.path === sel ? 'primary' : '')} onClick={() => setSel(f.path)}>{f.path}</button>)}</div>
            {shown && <pre className="log" style={{ maxHeight: 420 }}>{shown.content}</pre>}
          </Card>
        </div>
        <div className="col" style={{ gap: 16 }}>
          <Card title="정보"><KV rows={[['Compose 프로젝트', <code>{t.project}</code>], ['이미지', t.images.join(', ')], ['호스트 포트', t.ports?.length ? t.ports.map((p: number) => `127.0.0.1:${p}`).join(', ') : '없음 (내부 전용)']]} /></Card>
          {!!copies?.length && <Card title="내 복사본">
            {copies.map((c) => <div key={c.name} style={{ marginBottom: 10 }}>
              <div className="row small" style={{ flexWrap: 'nowrap' }}><div style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}><b className="mono">{c.name}</b><div className="muted">프로젝트 <code>{c.project}</code>{c.port ? ` · :${c.port}` : ''}</div></div>
                <button className="btn sm" disabled={!engineUp(s)} onClick={() => verify(c.name)} aria-label={`${c.name} 검증`}>검증</button><button className="btn sm" onClick={() => go(route('compose', c.name))} aria-label={`${c.name} 열기`}>열기</button></div>
              {c.sharedWith.length > 0 && copies.find((x) => x.project === c.project) === c && <Callout kind="warn" title="프로젝트를 함께 쓰는 폴더가 있습니다"><code>{[c.name, ...c.sharedWith].join(', ')}</code> 폴더의 프로젝트 이름이 같습니다. 한쪽에서 up·down 하면 다른 쪽의 컨테이너와 볼륨도 바뀌거나 삭제됩니다. 나누려면 먼저 down 한 뒤 compose.yaml 의 <code>name:</code> 을 바꾸세요 (기존 볼륨은 이전 이름으로 남습니다).</Callout>}
            </div>)}
          </Card>}
          {ver && <Card title={<>검증 결과 <span className="small muted">프로젝트 <code>{ver.project}</code></span></>} extra={<RealBadge />}>
            {ver.results.map((c: any) => <div key={c.cond} className="row small" style={{ flexWrap: 'nowrap' }}>{c.ok ? <CheckCircle2 size={16} className="ok-c" /> : <Circle size={16} className="muted" />}<code className="ellipsis">{c.cond}</code></div>)}
            <Callout kind={ver.ok ? 'ok' : 'warn'}>{ver.ok ? '컨테이너가 실행될 뿐 아니라 실제로 응답합니다.' : '아직 통과하지 못했습니다. 복사 → Compose Studio에서 up 한 뒤 다시 검증하세요.'}</Callout>
          </Card>}
        </div>
      </div>
      {copy && <CopyDialog t={t} used={(copies ?? []).flatMap((c) => c.port ?? [])} onClose={() => { setCopy(false); reload(); }} />}
    </>
  );
}

function Flow({ nodes }: { nodes: string[] }) {
  const W = 640; const w = Math.min(150, (W - 40) / nodes.length - 30);
  return (
    <svg viewBox={`0 0 ${W} 110`} style={{ width: '100%' }} role="img" aria-label={nodes.join(' → ')}>
      <defs><marker id="tf" markerWidth="7" markerHeight="7" refX="5" refY="3.5" orient="auto"><path d="M0,0 L7,3.5 L0,7 z" fill="#2496ED" /></marker></defs>
      {nodes.map((n, i) => { const x = 20 + i * ((W - 40) / nodes.length); return <g key={i}>
        <rect x={x} y={30} width={w} height={50} rx={10} fill={i === 0 ? 'var(--dg-blue-bg)' : i === nodes.length - 1 ? 'var(--dg-violet-bg)' : 'var(--dg-green-bg)'} stroke="var(--dg-line)" />
        <text x={x + w / 2} y={60} textAnchor="middle" style={{ fontSize: 13, fontWeight: 650, fill: 'var(--text)' }}>{n}</text>
        {i < nodes.length - 1 && <line x1={x + w + 4} y1={55} x2={x + (W - 40) / nodes.length - 6} y2={55} stroke="#2496ED" strokeWidth={2} markerEnd="url(#tf)" className="flow-dash" />}
      </g>; })}
    </svg>
  );
}

function CopyDialog({ t, used, onClose }: { t: any; used: number[]; onClose: () => void }) {
  const [name, setName] = useState(t.dir);
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState<string | null>(null);
  const { data: free, error: portErr } = useApi<any>(t.ports?.length ? `/ports/free?from=${t.ports[0] + 10000}` : null);
  const taken = t.ports?.filter((p: number) => free && [...free.taken, ...used].includes(p)) ?? [];
  const [move, setMove] = useState(true);
  const [msg, setMsg] = useState('');
  let spare = free?.port; while (used.includes(spare)) spare++; // the +10000 range: the next numbers up are other templates' ports
  const port = taken.length && move ? spare : undefined;
  const doCopy = async (overwrite = false) => {
    setBusy(true);
    try { const r: any = await post(`/templates/${t.dir}/copy`, { name, overwrite, port }); toast('ok', `~/dac-workspace/${name} 에 복사했습니다 (프로젝트 ${r.project})`);
      if (r.leftVolumes.length) toast('info', `이전에 쓰던 볼륨 ${r.leftVolumes.join(', ')} 이(가) 남아 있어 up 하면 그 데이터를 이어서 씁니다. 새로 시작하려면 볼륨을 먼저 삭제하세요.`);
      if (!r.engineChecked) toast('info', '실행 중인 프로젝트와 이름이 겹치는지는 확인하지 못했습니다 (Engine에 연결할 수 없음).');
      onClose(); go(route('compose', name)); }
    catch (e: any) { if (e.code === 'exists') setConflict(name); else setMsg(e.message); }
    finally { setBusy(false); }
  };
  return (
    <Dialog title="작업 폴더로 복사" onClose={onClose} footer={<><button className="btn" onClick={onClose}>취소</button>
      {conflict ? <button className="btn danger" disabled={busy} onClick={() => doCopy(true)}>덮어쓰기</button> : <button className="btn primary" disabled={!name || busy} onClick={() => doCopy()}><Copy />복사하고 Compose Studio 열기</button>}</>}>
      <Field label="폴더 이름" hint={`~/dac-workspace/${name}`}><input className="input mono" value={name} onChange={(e) => { setName(e.target.value.replace(/[^\w.-]/g, '')); setConflict(null); setMsg(''); }} /></Field>
      {msg && <Callout kind="err">{msg}</Callout>}
      {conflict && <Callout kind="warn">이미 같은 이름의 폴더가 있습니다. 다른 이름을 쓰거나 덮어쓰세요 (내가 고친 파일이 사라집니다).</Callout>}
      {portErr && <Callout kind="warn">포트 {t.ports.join(', ')} 사용 여부를 확인하지 못했습니다. 실행 전에 <code>ss -ltn</code> 으로 확인하세요.</Callout>}
      {taken.length > 0 && <Callout kind="warn" title="포트가 이미 사용 중">{taken.join(', ')} 포트를 다른 프로그램(또는 이 템플릿의 다른 복사본)이 쓰고 있습니다.<label className="check mt"><input type="checkbox" checked={move} onChange={(e) => setMove(e.target.checked)} />복사본은 비어 있는 {spare} 포트를 쓰기</label></Callout>}
      <p className="small muted">{name === t.dir ? <>Compose 프로젝트 이름은 <code>{t.project}</code> 입니다 (이미 쓰이고 있으면 폴더 이름).</> : '다른 이름으로 복사하면 Compose 프로젝트·빌드 이미지 이름도 폴더 이름으로 나뉘어, 다른 복사본과 동시에 실행할 수 있습니다.'}</p>
      <p className="small muted">.env.example 이 있으면 .env 로 복사됩니다. 실제 비밀번호로 바꿔 쓰세요.</p>
    </Dialog>
  );
}

export { get };
