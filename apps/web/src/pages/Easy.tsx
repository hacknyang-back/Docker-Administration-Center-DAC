import { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Circle, AlertTriangle, Play, RotateCcw, ShieldCheck, ChevronRight, ChevronLeft, ExternalLink, FilePlus2, Wand2, BookOpen, Keyboard } from 'lucide-react';
import { ACTIONS } from '../../../../packages/actions/registry';
import { SCENES } from '../../../../packages/visual/scenes/index';
import { useApi, post, put } from '../lib/api';
import { go, refreshStatus } from '../lib/state';
import { L, tr } from '../lib/i18n';
import { PageHead, Card, Cmd, Badge, Callout, Cat, RealBadge, ConceptBadge, Meter } from '../components/ui';
import { runAction, waitJob } from '../components/actions';
import { ScenePlayer } from '../components/ScenePlayer';

type Cond = string | Record<string, any>;
interface Step { id: string; chapter: number; title: any; goal: any; about: string; link?: string; visual?: string; requires?: Cond[]; prepare?: { id: string; args: any }[]; files?: { path: string; content: string }[];
  actions?: { id: string; args: any; label?: string }[]; verify?: Cond[]; open?: string; explain: string; manual?: string; learn?: string[]; refs?: string[]; reset?: { id: string; args: any }[];
  goals?: { want: string }[]; quiz?: { q: string; options: string[]; answer: number; why: string }[]; progress?: { status: string; updated_at: number } | null }
interface CR { cond: string; ok: boolean; detail?: string }
interface GR { want: string; ok: boolean; detail?: string }
type State = 'wait' | 'ready' | 'done' | 'learned' | 'look'; // lib/verify.ts stateOf

const CHAPTERS = ['준비', '컨테이너', '데이터와 네트워크', '이미지 만들기', '배포와 운영'];
const condLabel = (c: string) => c.replace(/^(\w+)\.(\w+)/, (_, a, b) => `${a}.${b}`);

/** run one registry action; job actions are awaited to completion so chains stay ordered */
async function runStepAction(id: string, args: any, quiet = false) {
  const r = await runAction(id, args, { quiet });
  if (ACTIONS[id]?.job && r?.jobId) await waitJob(r.jobId);
  return r;
}

export default function Easy({ route }: { route: { parts: string[] } }) {
  const { data: steps, reload } = useApi<Step[]>('/easy');
  const first = useRef<string>(undefined); // opened from the menu: the first step that is not done, and it stays when that step gets done
  first.current ??= (steps?.find((s) => s.progress?.status !== 'done') ?? steps?.[0])?.id;
  const cur = steps?.find((s) => s.id === route.parts[1]) ?? steps?.find((s) => s.id === first.current);
  const done = steps?.filter((s) => s.progress?.status === 'done').length ?? 0;
  return (
    <div className="page">
      <PageHead page="easy" learn={['docker-overview']}
        actions={<span className="row small" style={{ flexWrap: 'nowrap' }}><span className="num"><b>{done}</b> / {steps?.length ?? 20} {tr('완료', 'done')}</span><Meter pct={(100 * done) / (steps?.length || 20)} label={tr('Easy Center 진행률', 'Easy Center progress')} /></span>} />
      <div className="easy-layout">
        <nav className="easy-nav card" aria-label="Easy Center 단계">
          {CHAPTERS.map((ch, ci) => (
            <div key={ch}>
              <div className="easy-ch">{ci + 1}. {ch}</div>
              {steps?.filter((s) => s.chapter === ci + 1).map((s) => {
                const st = s.progress?.status;
                return <a key={s.id} href={'#/easy/' + s.id} className={'easy-step' + (s.id === cur?.id ? ' on' : '')} aria-current={s.id === cur?.id ? 'step' : undefined}>
                  {st === 'done' ? <CheckCircle2 size={16} className="ok-c" /> : st === 'stale' ? <AlertTriangle size={16} className="warn-c" /> : <Circle size={16} className="muted" />}
                  <span className="mono small muted">{s.id.slice(5, 7)}</span><span className="easy-t">{L(s.title)}</span></a>;
              })}
            </div>
          ))}
        </nav>
        {cur && <StepView key={cur.id} s={cur} all={steps!} onChange={reload} />}
      </div>
    </div>
  );
}

function StepView({ s, all, onChange }: { s: Step; all: Step[]; onChange: () => void }) {
  const [req, setReq] = useState<CR[] | null>(null);
  const [ver, setVer] = useState<CR[] | null>(null);
  const [goals, setGoals] = useState<GR[]>([]);
  const [state, setState] = useState<State | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const [manual, setManual] = useState(false);
  const idx = all.findIndex((x) => x.id === s.id);
  const verified = ver ? ver.every((c) => c.ok) : s.progress?.status === 'done';
  const asked = useRef(0);
  const check = async () => {
    const n = ++asked.current;
    const r = await post<{ requires: { results: CR[] }; verify: { results: CR[] }; goals: GR[]; state: State }>(`/easy/${s.id}/verify`);
    if (n !== asked.current) return; // a slow older answer must not replace a newer one
    setReq(r.requires.results); setVer(r.verify.results); setGoals(r.goals); setState(r.state); onChange(); refreshStatus();
  };
  useEffect(() => { check().catch(() => {}); }, [s.id]);
  const reqOk = !req || req.every((c) => c.ok);
  const doRun = async (label: string, f: () => Promise<unknown>) => {
    setBusy(label); setErr('');
    try { await f(); await check(); } catch (e) { setErr((e as Error).message); } finally { setBusy(null); }
  };
  // explicit "create lab files" button: overwriting the step's own files is the intent
  const writeFiles = () => doRun('files', async () => { for (const f of s.files ?? []) await put('/files', { ...f, overwrite: true }); });
  const cmds = useMemo(() => (s.actions ?? []).map((a) => ACTIONS[a.id]?.cli(a.args)).filter(Boolean).join('\n'), [s]);
  const scene = s.visual ? SCENES[s.visual] : null;
  const mood = err ? 'sad' : verified ? 'happy' : busy ? 'think' : 'ok';
  return (
    <div className="col" style={{ gap: 16, minWidth: 0 }}>
      <Card>
        <div className="row" style={{ flexWrap: 'nowrap', alignItems: 'flex-start', gap: 16 }}>
          <Cat mood={mood} className="cat easy-cat" />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="small muted">{s.chapter}장 · 단계 {s.id.slice(5, 7)}</div>
            <h1 style={{ margin: '2px 0 6px' }}>{L(s.title)}</h1>
            <p className="lead">{L(s.goal)}</p>
            <p className="small">{s.about}</p>
          </div>
          {verified ? <Badge kind="ok" icon={<CheckCircle2 size={14} />}>완료</Badge> : s.progress?.status === 'stale' ? <Badge kind="warn">다시 확인 필요</Badge> : null}
        </div>
        {state && <Stages state={state} ready={reqOk} goals={!!s.goals?.length} />}
      </Card>

      {scene && <ScenePlayer scene={scene} />}
      <div className="grid g2">
        <Card title="실습" extra={<RealBadge />}>
          {req && !reqOk && <Callout kind="warn" title="먼저 필요한 것">
            <ul className="small">{req.filter((c) => !c.ok).map((c) => <li key={c.cond}><code>{condLabel(c.cond)}</code> {c.detail && <span className="muted">({c.detail})</span>}</li>)}</ul>
            {s.prepare?.length ? <button className="btn sm" disabled={!!busy} onClick={() => doRun('prepare', async () => { for (const a of s.prepare!) await runStepAction(a.id, a.args, true); })}><Wand2 />앞 단계 자동 준비</button>
              : s.link && <button className="btn sm" onClick={() => go(s.link!)}>해당 화면으로 이동 <ChevronRight /></button>}
          </Callout>}
          <div className="col" style={{ gap: 8 }}>
            {s.files?.length ? <button className="btn" disabled={!!busy} onClick={writeFiles} title={s.files.map((f) => '~/dac-workspace/' + f.path).join('\n')}><FilePlus2 />예제 파일 만들기 <span className="small muted">({s.files.length}개 · ~/dac-workspace/{s.files[0].path.split('/')[0]})</span></button> : null}
            {(s.actions ?? []).map((a, i) => (
              <button key={i} className={'btn ' + (i === 0 && !s.files?.length ? 'primary' : '')} disabled={!!busy} onClick={() => doRun(a.id + i, () => runStepAction(a.id, a.args))}>
                <Play />{a.label ?? L(ACTIONS[a.id]?.title)}{busy === a.id + i && <span className="small"> 실행 중…</span>}
              </button>))}
            {s.link && <button className="btn ghost" onClick={() => go(s.link!)}>관련 화면에서 직접 하기 <ChevronRight /></button>}
            {s.open && <a className="btn ghost" href={s.open} target="_blank" rel="noreferrer"><ExternalLink />{s.open} 열기</a>}
          </div>
          {err && <Callout kind="err">{err}</Callout>}
        </Card>
        <Card title="명령어" extra={<button className="btn sm ghost" onClick={() => setManual(!manual)} aria-pressed={manual}><Keyboard />직접 입력해 보기</button>}>
          {manual ? <><p className="small muted">아래 명령을 호스트 터미널(또는 컨테이너 터미널)에 직접 입력한 뒤 "확인"을 누르면 DAC가 실제 상태로 판정합니다.</p><Cmd cmd={s.manual ?? cmds} /></>
            : cmds ? <><div className="small muted">버튼이 실행하는 명령 (GUI = CLI)</div><Cmd cmd={cmds} /></> : <Cmd cmd={s.manual ?? ''} />}
        </Card>
      </div>

      <Card title="결과 확인" extra={<div className="row"><RealBadge /><button className="btn sm" disabled={!!busy} onClick={() => doRun('verify', async () => {})}><ShieldCheck />확인</button></div>}>
        <div className="col" style={{ gap: 4 }}>
          {(ver ?? []).map((c) => <div key={c.cond} className="row small" style={{ flexWrap: 'nowrap' }}>{c.ok ? <CheckCircle2 size={16} className="ok-c" /> : <Circle size={16} className="muted" />}<code className="ellipsis">{condLabel(c.cond)}</code>{c.detail && <span className="muted ellipsis">{c.detail}</span>}</div>)}
          {!ver && <span className="small muted">확인 중…</span>}
        </div>
        {!!s.goals?.length && <div className="easy-goals">
          <b className="small">학습 목표</b>
          {s.goals.map((g, i) => { const r = goals[i]; return <div key={g.want} className="row small">{r?.ok ? <CheckCircle2 size={16} className="ok-c" /> : r ? <AlertTriangle size={16} className="warn-c" /> : <Circle size={16} className="muted" />}<span>{g.want}{r && <span className="sr-only">{r.ok ? ' (확인됨)' : ' (확인 필요)'}</span>}</span>{r?.detail && <code className="ellipsis">{r.detail.split('\n').slice(-1)[0].slice(0, 160)}</code>}</div>; })}
          {state === 'look' && <p className="small muted">작업은 끝났습니다. 세모가 있는 줄은 DAC가 확인하지 못한 것입니다. 실습의 단추를 차례로 눌렀는지 보고, 그래도 같으면 명령어를 직접 돌려 확인하세요.</p>}
        </div>}
        {verified && <Callout kind="ok" title="방금 일어난 일">{s.explain}</Callout>}
      </Card>

      {s.quiz?.length ? <Quiz id={s.id} quiz={s.quiz} /> : null}

      <div className="row">
        {s.learn?.map((l) => <a key={l} className="btn sm ghost" href={'#/learn/' + l}><BookOpen />{l}</a>)}
        <span className="spacer" />
        {s.reset?.length ? <button className="btn sm" disabled={!!busy} onClick={() => doRun('reset', async () => { for (const a of s.reset!) await runAction(a.id, a.args, { quiet: true }).catch(() => {}); await post(`/easy/${s.id}/reset`); })}><RotateCcw />이 단계 초기화</button> : null}
        {idx > 0 && <button className="btn" onClick={() => go('easy/' + all[idx - 1].id)}><ChevronLeft />이전</button>}
        {idx < all.length - 1 && <button className={'btn ' + (verified ? 'primary' : '')} onClick={() => go('easy/' + all[idx + 1].id)}>다음 단계<ChevronRight /></button>}
      </div>
    </div>
  );
}

/** Where the student stands: the environment, the work, and what was to be learned are three things. */
function Stages({ state, ready, goals }: { state: State; ready: boolean; goals: boolean }) {
  const done = state !== 'wait' && state !== 'ready', all: [string, 'ok' | 'warn' | 'no'][] = [
    [ready ? '환경 준비됨' : '환경 준비 필요', ready ? 'ok' : 'warn'], ['작업 완료', done ? 'ok' : 'no'],
    ...(goals ? [[state === 'look' ? '확인 필요' : '학습 목표 확인됨', state === 'learned' ? 'ok' : state === 'look' ? 'warn' : 'no'] as [string, 'ok' | 'warn' | 'no']] : [])];
  return <ol className="easy-stages" aria-label="이 단계의 상태">{all.map(([t, k]) => <li key={t} className={k}>{k === 'ok' ? <CheckCircle2 size={15} aria-hidden="true" /> : k === 'warn' ? <AlertTriangle size={15} aria-hidden="true" /> : <Circle size={15} aria-hidden="true" />}{t}{k === 'no' && <span className="sr-only"> (아직)</span>}</li>)}</ol>;
}

function Quiz({ id, quiz }: { id: string; quiz: NonNullable<Step['quiz']> }) {
  const [ans, setAns] = useState<Record<number, number>>({});
  return (
    <Card title="미니 퀴즈" extra={<ConceptBadge />}>
      {quiz.map((q, i) => (
        <div key={i} className="col" style={{ gap: 6 }}>
          <b>{q.q}</b>
          <div className="row">{q.options.map((o, j) => {
            const picked = ans[i] === j; const show = ans[i] !== undefined;
            return <button key={j} className={'btn sm ' + (show && j === q.answer ? 'ok' : picked ? 'danger' : '')} aria-pressed={picked}
              onClick={() => { setAns({ ...ans, [i]: j }); post(`/easy/quiz/${id}`, { q: i, a: j, ok: j === q.answer }).catch(() => {}); }}>{o}</button>;
          })}</div>
          {ans[i] !== undefined && <p className="small">{ans[i] === q.answer ? '정답! ' : '아쉬워요. '}{q.why}</p>}
        </div>))}
    </Card>
  );
}
