import { useMemo, useState } from 'react';
import { ArrowLeft, ExternalLink, FlaskConical, Search } from 'lucide-react';
import { SCENES } from '../../../../packages/visual/scenes/index';
import { useApi } from '../lib/api';
import { go } from '../lib/state';
import { L, tr } from '../lib/i18n';
import { PageHead, Card, Badge, Tabs, Empty } from '../components/ui';
import { Markdown } from '../components/Markdown';
import { ScenePlayer } from '../components/ScenePlayer';
import { CourseIndex, CourseUnit } from '../components/Course';

const AREAS: Record<string, string> = { basics: '기초', architecture: '구조', images: '이미지', linux: '리눅스 기술', operations: '컨테이너 운영', network: '네트워크', storage: '저장소', build: '빌드', compose: 'Compose', security: '보안·운영' };
const LEVEL: Record<string, [string, 'ok' | 'info' | 'warn']> = { beginner: ['입문', 'ok'], intermediate: ['중급', 'info'], advanced: ['고급', 'warn'] };

export default function Learn({ route }: { route: { parts: string[] } }) {
  return <div className="page">{route.parts[1] === 'course' && route.parts[2] ? <CourseUnit key={route.parts[2]} no={route.parts[2]} /> : route.parts[1] && route.parts[1] !== 'course' ? <Module id={route.parts[1]} /> : <Index />}</div>;
}

type Tab = 'course' | 'modules' | 'map' | 'glossary';
let last: Tab = 'course'; // coming back from a module opens the tab it was picked from

function Index() {
  const { data: mods } = useApi<any[]>('/content/learn');
  const { data: gl } = useApi<any[]>('/content/glossary');
  const [tab, show] = useState<Tab>(last);
  const setTab = (t: Tab) => { last = t; show(t); };
  const [q, setQ] = useState('');
  const f = (s: string) => s.toLowerCase().includes(q.toLowerCase());
  const shown = (mods ?? []).filter((m) => !q || f(m.title + m.oneLiner + m.id));
  return (
    <>
      <PageHead page="learn" />
      <div className="row mb"><Tabs tabs={[['course', tr('정규 과정', 'Course')], ['modules', `모듈 (${mods?.length ?? 0})`], ['map', '학습 지도'], ['glossary', `용어집 (${gl?.length ?? 0})`]]} value={tab} onChange={setTab} /><span className="spacer" />
        {tab !== 'course' && tab !== 'map' && <div className="row" style={{ position: 'relative' }}><Search size={16} style={{ position: 'absolute', left: 10, color: 'var(--muted)' }} /><input className="input" style={{ paddingLeft: 32, width: 240 }} placeholder="검색" value={q} onChange={(e) => setQ(e.target.value)} /></div>}</div>
      {tab === 'course' && <CourseIndex />}
      {tab === 'modules' && Object.entries(AREAS).map(([a, name]) => {
        const ms = shown.filter((m) => m.area === a);
        return ms.length ? <section key={a} className="mb"><h2>{name}</h2><div className="grid g3">{ms.map((m) => (
          <a key={m.id} href={'#/learn/' + m.id} className="card learn-card">
            <div className="row" style={{ flexWrap: 'nowrap' }}><b style={{ flex: 1 }}>{m.title}</b><Badge kind={LEVEL[m.level]?.[1]}>{LEVEL[m.level]?.[0]}</Badge></div>
            <p className="small muted" style={{ margin: '6px 0 0' }}>{m.oneLiner}</p>
            {m.labs?.length > 0 && <div className="small mt" style={{ color: 'var(--dac-primary-strong)' }}><FlaskConical size={13} /> 실습 {m.labs.length}</div>}
          </a>))}</div></section> : null;
      })}
      {tab === 'map' && mods && <Card title="개념 연결 지도" extra={<span className="small muted">원을 누르면 모듈로 이동</span>}><LearnMap mods={mods} /></Card>}
      {tab === 'glossary' && <Card pad={false}><table className="t"><thead><tr><th>용어</th><th>원어</th><th>설명</th></tr></thead><tbody>
        {(gl ?? []).filter((g) => !q || f(g.term + g.en + g.ko)).map((g) => <tr key={g.term}><td><b>{g.term}</b></td><td className="small mono">{g.en}</td><td className="small">{g.ko} {g.learn && <a href={'#/learn/' + g.learn}>→ 배우기</a>}</td></tr>)}
      </tbody></table></Card>}
      {tab === 'modules' && !shown.length && <Empty title="검색 결과가 없습니다" />}
    </>
  );
}

/** Area columns, modules as nodes, `related` as edges. */
function LearnMap({ mods }: { mods: any[] }) {
  const areas = Object.keys(AREAS);
  const pos = useMemo(() => {
    const p: Record<string, [number, number]> = {};
    areas.forEach((a, i) => mods.filter((m) => m.area === a).forEach((m, j) => { p[m.id] = [70 + i * 125, 60 + j * 64]; }));
    return p;
  }, [mods]);
  const H = 60 + Math.max(...areas.map((a) => mods.filter((m) => m.area === a).length)) * 64;
  const [hover, setHover] = useState<string | null>(null);
  return (
    <div style={{ overflowX: 'auto' }}>
      <svg viewBox={`0 0 ${areas.length * 125 + 20} ${H}`} style={{ width: '100%', minWidth: 900 }} role="img" aria-label="학습 지도">
        {areas.map((a, i) => <text key={a} x={70 + i * 125} y={24} textAnchor="middle" style={{ fontSize: 12, fontWeight: 700, fill: 'var(--muted)' }}>{AREAS[a]}</text>)}
        {mods.flatMap((m) => (m.related ?? []).filter((r: string) => pos[r] && m.id < r).map((r: string) => {
          const on = hover === m.id || hover === r;
          return <line key={m.id + r} x1={pos[m.id][0]} y1={pos[m.id][1]} x2={pos[r][0]} y2={pos[r][1]} stroke={on ? 'var(--dac-primary)' : 'var(--border-strong)'} strokeWidth={on ? 2 : 1} opacity={hover && !on ? 0.25 : 0.8} />;
        }))}
        {mods.map((m) => pos[m.id] && (
          <g key={m.id} transform={`translate(${pos[m.id][0]},${pos[m.id][1]})`} style={{ cursor: 'pointer' }} onClick={() => go('learn/' + m.id)} onMouseEnter={() => setHover(m.id)} onMouseLeave={() => setHover(null)} tabIndex={0} role="link" aria-label={m.title} onKeyDown={(e) => e.key === 'Enter' && go('learn/' + m.id)}>
            <circle r={9} fill={m.level === 'beginner' ? '#16A34A' : m.level === 'intermediate' ? '#2496ED' : '#D97706'} stroke="var(--surface)" strokeWidth={2} />
            <text y={24} textAnchor="middle" style={{ fontSize: 11, fill: 'var(--text)' }}>{m.title.length > 13 ? m.title.slice(0, 12) + '…' : m.title}</text>
          </g>))}
      </svg>
      <div className="row small muted"><span style={{ color: '#16A34A' }}>●</span>입문 <span style={{ color: '#2496ED' }}>●</span>중급 <span style={{ color: '#D97706' }}>●</span>고급 · 선은 관련 개념</div>
    </div>
  );
}

function Module({ id }: { id: string }) {
  const { data, error } = useApi<any>(`/content/learn/${id}`);
  const { data: refs } = useApi<any[]>('/content/references');
  const { data: mods } = useApi<any[]>('/content/learn');
  if (error) return <><button className="btn ghost sm" onClick={() => go('learn')}><ArrowLeft />목록</button><Empty title="모듈을 찾을 수 없습니다" mood="sad" /></>;
  if (!data) return <div className="muted">불러오는 중…</div>;
  const m = data.meta;
  const title = (x: string) => mods?.find((y) => y.id === x)?.title ?? x;
  return (
    <>
      <button className="btn ghost sm" onClick={() => go('learn')}><ArrowLeft />Learning Center</button>
      <PageHead title={<span className="row">{m.title}<Badge kind={LEVEL[m.level]?.[1]}>{LEVEL[m.level]?.[0]}</Badge></span>} desc={m.oneLiner} />
      <div className="grid g-side">
        <div className="col" style={{ gap: 16, minWidth: 0 }}>
          {(m.scenes ?? []).map((s: string) => SCENES[s] && <ScenePlayer key={s} scene={SCENES[s]} />)}
          <Card><Markdown text={data.body} /></Card>
        </div>
        <div className="col" style={{ gap: 16 }}>
          {m.labs?.length > 0 && <Card title="관련 실습" icon={<FlaskConical size={16} />}>{m.labs.map((l: string) => <a key={l} className="btn sm" style={{ marginRight: 6 }} href={'#/easy/' + l}>Easy {l.slice(5, 7)}</a>)}</Card>}
          {m.related?.length > 0 && <Card title="관련 개념">{m.related.map((r: string) => <div key={r}><a href={'#/learn/' + r}>{title(r)}</a></div>)}</Card>}
          <Card title="공식 레퍼런스">
            {(m.refs ?? []).map((r: string) => { const x = refs?.find((y) => y.id === r); return x ? <div key={r} className="mb"><a href={x.url + (x.section ? '' : '')} target="_blank" rel="noreferrer">{L(x.title)} <ExternalLink size={12} /></a>{x.section && <div className="small muted">§ {x.section}</div>}</div> : null; })}
            <div className="small muted">문서 확인일 {m.verified?.docs} · 실측 {m.verified?.runtime ?? '미확인'}</div>
          </Card>
        </div>
      </div>
    </>
  );
}
