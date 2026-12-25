import { useMemo, useState } from 'react';
import { ArrowLeft, ExternalLink, Play, Search, Stethoscope } from 'lucide-react';
import { ACTIONS } from '../../../../packages/actions/registry';
import { useApi } from '../lib/api';
import { go } from '../lib/state';
import { L } from '../lib/i18n';
import { PageHead, Card, Badge, Cmd, Callout, Empty, CatTip } from '../components/ui';
import { runAction, LogBox } from '../components/actions';
import type { Trouble } from '../components/trouble';
import { matching } from '../components/troubleMatch';

const AREA: Record<string, string> = { install: '설치', engine: 'Engine', container: '컨테이너', image: '이미지', registry: '레지스트리', network: '네트워크', storage: '저장소', build: '빌드', compose: 'Compose' };

export default function Troubleshooting({ route }: { route: { parts: string[] } }) {
  const { data } = useApi<Trouble[]>('/content/troubleshooting');
  const t = data?.find((x) => x.id === route.parts[1]);
  return <div className="page">{route.parts[1] ? (data ? (t ? <Detail t={t} /> : <Empty title="항목을 찾을 수 없습니다" mood="sad" />) : null) : <Index list={data ?? []} />}</div>;
}

function Index({ list }: { list: Trouble[] }) {
  const [q, setQ] = useState('');
  const [msg, setMsg] = useState('');
  const hit = useMemo(() => (msg ? matching(list, msg) : []), [msg, list]);
  const shown = list.filter((t) => !q || (L(t.title) + t.symptom).toLowerCase().includes(q.toLowerCase()));
  return (
    <>
      <PageHead page="troubleshooting" learn={['exit-codes', 'docker-daemon']} />
      <Card title="오류 메시지로 찾기" icon={<Stethoscope size={16} />}>
        <textarea className="input mono" rows={3} placeholder="터미널에서 본 오류 메시지를 붙여 넣으세요. 예: permission denied while trying to connect to the Docker daemon socket" value={msg} onChange={(e) => setMsg(e.target.value)} />
        {msg && (hit.length ? <div className="col mt" style={{ gap: 6 }}>{hit.map((t) => <a key={t.id} className="btn" style={{ justifyContent: 'flex-start' }} href={'#/troubleshooting/' + t.id}>→ {L(t.title)}</a>)}</div>
          : <CatTip mood="think">일치하는 항목이 없어요. 아래 목록에서 증상으로 찾아보거나, 메시지의 핵심 부분만 붙여 넣어 보세요.</CatTip>)}
      </Card>
      <div className="row mt mb"><h2 style={{ margin: 0 }}>전체 항목 ({list.length})</h2><span className="spacer" /><div className="row" style={{ position: 'relative' }}><Search size={16} style={{ position: 'absolute', left: 10, color: 'var(--muted)' }} /><input className="input" style={{ paddingLeft: 32, width: 240 }} placeholder="증상 검색" value={q} onChange={(e) => setQ(e.target.value)} /></div></div>
      <div className="grid g2">{shown.map((t) => (
        <a key={t.id} href={'#/troubleshooting/' + t.id} className="card learn-card">
          <div className="row" style={{ flexWrap: 'nowrap' }}><b style={{ flex: 1 }}>{L(t.title)}</b><Badge>{AREA[t.area] ?? t.area}</Badge>{t.lab && <Badge kind="info">재현 실습</Badge>}</div>
          <code className="small muted ellipsis" style={{ display: 'block', marginTop: 6 }}>{t.symptom}</code>
        </a>))}</div>
    </>
  );
}

function Detail({ t }: { t: Trouble }) {
  const { data: refs } = useApi<any[]>('/content/references');
  const [out, setOut] = useState<Record<string, string>>({});
  return (
    <>
      <button className="btn ghost sm" onClick={() => go('troubleshooting')}><ArrowLeft />트러블슈팅</button>
      <PageHead title={L(t.title)} desc={<code>{t.symptom}</code>} learn={t.learn} />
      <div className="grid g2">
        <Card title="1. 가능한 원인"><ul>{t.causes.map((c, i) => <li key={i}>{c}</li>)}</ul></Card>
        <Card title="2. 확인 명령">
          {t.checks.map((c, i) => (
            <div key={i} className="mb">
              <div className="row"><b className="small">{c.label}</b><span className="spacer" />{c.action && ACTIONS[c.action] && <button className="btn sm" onClick={async () => { try { const r = await runAction(c.action!, {}, { quiet: true }); setOut({ ...out, [i]: typeof r === 'string' ? r : r?.stdout ?? r?.out ?? JSON.stringify(r, null, 2) }); } catch (e) { setOut({ ...out, [i]: (e as Error).message }); } }}><Play />DAC에서 실행</button>}</div>
              <Cmd cmd={c.cmd} />
              {out[i] && <LogBox text={out[i]} max={240} />}
            </div>))}
        </Card>
        <Card title="3. 해결 방법"><ol>{t.fixes.map((f, i) => <li key={i} className="mb">{f}</li>)}</ol></Card>
        <Card title="4. 공식 문서">
          {t.refs.map((r) => { const x = refs?.find((y) => y.id === r); return x && <div key={r} className="mb"><a href={x.url} target="_blank" rel="noreferrer">{L(x.title)} <ExternalLink size={12} /></a>{x.section && <div className="small muted">§ {x.section}</div>}</div>; })}
          {t.lab && <Callout kind="info" title="재현 실습">{t.lab.reproduce} — 안전한 DAC 실습 자원(라벨 부여)으로 직접 일으켜 보고 위 절차로 진단해 보세요.</Callout>}
        </Card>
      </div>
    </>
  );
}
