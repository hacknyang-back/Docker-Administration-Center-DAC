// The course (정규 과정): an outline of 17 units, and the page of a unit. The text is in content/course/units, the results were measured by scripts/course-results.ts.
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { AlertTriangle, ArrowLeft, ArrowRight, BookOpen, ChevronRight, CircleX, ExternalLink, FlaskConical, MonitorCheck, TerminalSquare } from 'lucide-react';
import { SCENES } from '../../../../packages/visual/scenes/index';
import { useApi } from '../lib/api';
import { lessonShell } from '../lib/commands';
import { go } from '../lib/state';
import { L } from '../lib/i18n';
import { Badge, Card, Cmd, CopyBtn, Empty, ErrorState, PageHead } from './ui';
import { Markdown } from './Markdown';
import { ScenePlayer } from './ScenePlayer';

interface Outline { parts: { no: number; title: string; desc: string }[]; units: { no: string; part: number; title: string; desc: string; modules: string[]; easy: string[]; ready: boolean }[] }
interface Study {
  to: string; path: [string, string][]; predict: string; observe: string; explain: string; coach: string; recover: string;
}
interface RecordEntry { kind: 'ok' | 'fail' | 'answer'; cmd: string; does?: string[]; out: string; exit: number; varies?: string[] }
interface Saved extends RecordEntry { id: string; step?: { n: number; label: string; next?: [string, string] } }
interface Shown { id: string; title?: string; table?: string[]; fold?: boolean; whole?: boolean } // fold: the output is folded; whole: the command too
interface Facts { head: string[]; rows: string[][] }
interface Block { title?: string; text?: string; facts?: Facts; runs?: Shown[]; cols?: number; side?: boolean; half?: boolean; parts?: [string, string][]; say?: string; link?: string; task?: string; done?: string } // task: what to do, with the commands folded; done: what must be seen before going on; side: what it means stands beside the first result; half: two such cards share a row
interface Faults { title: string; text: string; setup: Shown[]; parts?: [string, string][]; rows: { name: string; sign: string; look: string; why: string; fix: string; fixed?: string; to?: string }[] }
interface Interview { title: string; text: string; groups: { name: string; rows: { q: string; a: string; unit: string }[] }[] }
interface Unit {
  study: Study;
  goal: string; what: string; scene: string; sections: Block[]; after?: Block[]; steps?: { title: string; text: string; parts?: [string, string][]; rows: { name: string; means: string; ok: string; stuck: string; say: string }[] };
  faults?: Faults; interview?: Interview; screens: { to: string; label: string; see: string }[]; mistake: Block; try: { q: string; a: string; interview?: boolean; runs?: Shown[]; parts?: [string, string][] }[]; extras: Block[]; refs: string[]; cleanup: string; cleaning?: { parts: [string, string][] }; does: Record<string, string | string[]>;
}
type Results = Record<string, Saved>;

export function CourseIndex() {
  const { data: c, error, reload } = useApi<Outline>('/content/course');
  if (!c) return error ? <ErrorState error={error} onRetry={reload} /> : <div className="muted">불러오는 중…</div>;
  const first = c.units.find((u) => u.ready);
  return (
    <>
      <p className="course-intro">"컨테이너가 무엇인가"에서 시작해 "실행 중인데 왜 안 되지?"를 스스로 찾는 데까지 갑니다. 먼저 결과를 예상하고, 직접 본 변화와 <b>저장된 실습 기록</b>을 비교합니다. 명령은 자동으로 실행되지 않습니다.</p>
      <div className="course-parts">{c.parts.map((p) => (
        <Card key={p.no} pad={false} title={<div className="course-part"><span className="course-no">PART 0{p.no}</span><h2>{p.title}</h2><p>{p.desc}</p></div>}>
          <ol className="course-list">{c.units.filter((u) => u.part === p.no).map((u) => {
            const body = <><span className="mono">{u.no}</span><span className="t"><b>{u.title}</b><span>{u.desc}</span></span></>;
            return <li key={u.no}>{u.ready ? <a href={'#/learn/course/' + u.no}>{body}<ArrowRight aria-hidden="true" /></a> : <div>{body}<Badge>준비 중</Badge></div>}</li>;
          })}</ol>
        </Card>))}</div>
      {first && <Card className="mt"><div className="row"><b>시작하기</b><a className="btn primary" href={'#/learn/course/' + first.no}>{first.no} {first.title}<ArrowRight /></a><span className="small muted">처음이라면 여기부터 차례로 봅니다.</span></div></Card>}
    </>
  );
}

// The hash belongs to the router. Move focus inside the lesson without changing routes.
function jump(id: string) {
  const target = document.getElementById(id);
  if (!target) return;
  for (let p = target.parentElement; p; p = p.parentElement) if (p instanceof HTMLDetailsElement) p.open = true;
  target.focus({ preventScroll: true });
  target.scrollIntoView({ block: 'start' });
}

function Guide({ u }: { u: Unit }) {
  const s = u.study, screen = u.screens.find(x => x.to === s.to)!;
  return <Card title="비교 실습" className="guide" icon={<FlaskConical size={16} />}>
    <div id="study" tabIndex={-1}>
      <div className="guide-line"><b>먼저 예상하기</b><Markdown text={s.predict} /></div>
      <nav className="row" aria-label="비교할 명령으로 이동">{s.path.map(([id, label], i) =>
        <button key={id} className="btn sm" onClick={() => jump('run-' + id)}>{i + 1}. {label}</button>)}</nav>
      <div className="guide-line"><a href={'#/' + s.to}>{screen.label} <ArrowRight size={14} /></a><Markdown text={s.observe} /></div>
      <div className="guide-line"><b>내 말로 설명하기</b><Markdown text={s.explain} /></div>
      <details className="whole coach"><summary>강사 해설과 복구 확인</summary>
        <Markdown text={s.coach} /><div className="say"><b>예상과 다르면</b><Markdown text={s.recover} /></div>
      </details>
    </div>
  </Card>;
}

/** A command, what it printed when it was measured, and what of that may be different next time. */
function Run({ r, x, small, repeat }: { r: Saved; x?: Partial<Shown>; small?: boolean; repeat?: boolean }) {
  const cells = (l: string) => l.trim().split(l.includes(' | ') ? /\s*\|\s*/ : /\s+/), last = (v: string) => (v === '같음' ? <b className="same">= 같음</b> : v === '다름' ? <b>≠ 다름</b> : v);
  const out = x?.table ? <div className="table-wrap" tabIndex={0}><table className="t"><thead><tr>{x.table.map((h) => <th key={h}>{h}</th>)}</tr></thead><tbody>
    {r.out.split('\n').map((line, i) => {
      const row = cells(line);
      // A setup ID or diagnostic can precede the table. Never discard such output.
      return <tr key={i}>{row.length === x.table!.length
        ? row.map((v, j) => <td key={j} className={j ? 'mono small' : ''}>{last(v)}</td>)
        : <td colSpan={x.table!.length}><pre>{line}</pre></td>}</tr>;
    })}</tbody></table></div>
    : <pre tabIndex={0}>{r.out}</pre>;
  const shell = lessonShell(r.cmd), step = repeat ? undefined : r.step;
  return (
    <div className={'run' + (small ? ' small-run' : '') + (r.exit ? ' failed' : '')}
      data-example={r.id} id={step ? 'run-' + r.id : undefined} tabIndex={step ? -1 : undefined}>
      {step && <div className="row run-step">
        <b>비교 {step.n} · {step.label}</b><span className="spacer" />
        <button className="btn ghost sm" onClick={() => jump('study')}>실습으로</button>
        {step.next && <button className="btn sm next-run" onClick={() => jump('run-' + step.next![0])}>{step.next[1]}<ArrowRight /></button>}
      </div>}
      {x?.title && <h4>{x.title}</h4>}
      {shell && <div className="row shell-copy">
        <CopyBtn className="btn sm" text={shell} label="Bash 묶음 복사" />
        <span className="small muted">{r.cmd.includes('exit ${PIPESTATUS') ? '원문은 현재 셸을 종료합니다. 묶음으로 복사하세요.' : '괄호로 감싸 현재 셸을 유지합니다.'}</span>
      </div>}
      <Cmd cmd={r.cmd} wrap={false} does={r.does} />
      <div className="run-out">
        <details open={!step && !x?.fold && !!r.out}>
          <summary>저장 결과{!r.out && ' · 출력 없음'}
            {r.exit !== 0 && <span className="bad"><CircleX aria-hidden="true" />예상한 실패</span>}
          </summary>
          {r.out && out}
          <div className="run-note"><span>명령 묶음 종료 코드 {r.exit}</span>{r.varies?.length && <span>달라질 수 있음 · {r.varies.join(', ')}</span>}</div>
        </details>
      </div>
    </div>
  );
}
function Runs({ runs, res, cols = 1 }: { runs?: Shown[]; res: Results; cols?: number }) {
  return runs?.length ? <div className={'runs c' + cols}>{runs.map((x) => res[x.id] && (x.whole ? <details key={x.id} className="whole"><summary>{x.title}</summary><Run r={res[x.id]} /></details> : <Run key={x.id} r={res[x.id]} x={x} />))}</div> : null;
}
/** What each part of the commands above does: for whoever sees them for the first time. */
const Parts = ({ parts }: { parts?: [string, string][] }) => parts?.length ? <details className="whole parts"><summary>명령 풀이</summary><dl>{parts.map(([k, v]) => <div key={k}><dt><code>{k}</code></dt><dd><Markdown text={v} /></dd></div>)}</dl></details> : null;
const FactTable = ({ f }: { f?: Facts }) => f ? <div className="table-wrap facts" tabIndex={0}><table className="t"><thead><tr>{f.head.map((h) => <th key={h}>{h}</th>)}</tr></thead><tbody>{f.rows.map((row) => <tr key={row[0]}>{row.map((c, j) => <td key={j}><Markdown text={j ? c : `**${c}**`} /></td>)}</tr>)}</tbody></table></div> : null;
const Say = ({ children, of }: { children: string; of?: Shown[] }) => <div className="say"><b>{of?.length ? '이 결과가 말해 주는 것' : '기억할 것'}</b><Markdown text={children} /></div>;
type Label = { id: string; title: string | { ko: string; en?: string } };
type Related = { refs: (Label & { url: string })[]; mods: { id: string; title: string }[]; easy: Label[] };
const UnitRefs = createContext<Related['refs']>([]);
/** An address in a text comes from references.yaml by its id. */
function RefLink({ id }: { id: string }) {
  const x = useContext(UnitRefs).find(r => r.id === id);
  return x ? <p className="ref-link"><a href={x.url} target="_blank" rel="noreferrer">{L(x.title)} <ExternalLink size={12} aria-hidden="true" /></a></p> : null;
}
const Body = ({ b, res }: { b: Block; res: Results }): ReactNode => b.task
  ? <><Markdown text={b.task} />{b.done && <div className="say done"><b>이것이 보이면 끝</b><Markdown text={b.done} /></div>}<details className="whole"><summary>명령과 결과 보기</summary><Body b={{ ...b, task: undefined, done: undefined }} res={res} /></details></>
  : b.side
  ? <>{b.text && <Markdown text={b.text} />}<div className="runs c2"><Run r={res[b.runs![0].id]} x={b.runs![0]} /><div><FactTable f={b.facts} /><Runs runs={b.runs!.slice(1)} res={res} /><Parts parts={b.parts} />{b.say && <Say of={b.runs}>{b.say}</Say>}</div></div></>
  : <>{b.text && <Markdown text={b.text} />}<FactTable f={b.facts} /><Runs runs={b.runs} res={res} cols={b.cols} /><Parts parts={b.parts} />{b.say && <Say of={b.runs}>{b.say}</Say>}{b.link && <RefLink id={b.link} />}</>;

/** A card for each block; two `half` ones that follow each other share a row. */
function Cards({ blocks, res }: { blocks: Block[]; res: Results }) {
  const card = (b: Block) => <Card key={b.title} title={b.title}><Body b={b} res={res} /></Card>, out: ReactNode[] = [];
  for (let i = 0; i < blocks.length; i++) out.push(blocks[i].half && blocks[i + 1]?.half ? <div key={blocks[i].title} className="halves">{card(blocks[i])}{card(blocks[++i])}</div> : card(blocks[i]));
  return <>{out}</>;
}

function Steps({ s, res }: { s: NonNullable<Unit['steps']>; res: Results }) {
  return (
    <Card title={s.title}>
      <Markdown text={s.text} />
      <ol className="ladder">{s.rows.map((r, i) => (
        <li key={r.name}>
          <div><h4><span className="n">{i + 1}</span>{r.name}</h4><div className="means"><Markdown text={r.means} /></div><span className="tag why">막힌 까닭</span><Markdown text={r.say} /></div>
          <div className="ok"><span className="tag">되면</span><Run r={res[r.ok]} small /></div>
          <div className="stuck"><span className="tag">{i ? `${i}단계는 되고 여기서 막힌 예` : '켜졌지만 여기서 막힌 예'}</span><Run r={res[r.stuck]} small /></div>
        </li>))}</ol>
      <Parts parts={s.parts} />
    </Card>
  );
}

/** Faults: what is seen, where to look first and what proves it. How to mend it comes only when asked for. */
function FaultList({ f, res }: { f: Faults; res: Results }) {
  return (
    <Card title={f.title}>
      <Markdown text={f.text} />
      <Runs runs={f.setup} res={res} />
      <ol className="faults">{f.rows.map((r, i) => (
        <li key={r.name}><details>
          <summary><span className="n">{i + 1}</span><b>{r.name}</b><code>{res[r.sign].out.trim().split('\n')[0]}</code></summary>
          <div className="runs c2"><Run r={res[r.sign]} x={{ title: '증상' }} small repeat /><Run r={res[r.look]} x={{ title: '먼저 볼 명령' }} small repeat /></div>
          <div className="say"><b>판단 근거</b><Markdown text={r.why} /></div>
          <details className="whole mend"><summary>해결과 다시 확인</summary><Markdown text={r.fix} />{r.fixed && <Run r={res[r.fixed]} small repeat />}{r.to && <a className="btn sm" href={'#/troubleshooting/' + r.to}>트러블슈팅에서 더 보기<ArrowRight /></a>}</details>
        </details></li>))}</ol>
      <Parts parts={f.parts} />
    </Card>
  );
}

/** The interview questions of the whole course. The answer comes when asked for, with the unit it is from. */
function Questions({ v }: { v: Interview }) {
  return (
    <Card title={v.title}>
      <Markdown text={v.text} />
      <div className="asks">{v.groups.map((g) => <section key={g.name}><h4>{g.name}</h4>{g.rows.map((r) => (
        <details key={r.q}><summary><ChevronRight aria-hidden="true" />{r.q}</summary><div><Markdown text={r.a} /><a href={'#/learn/course/' + r.unit}>{r.unit}단원에서 보기</a></div></details>))}</section>)}</div>
    </Card>
  );
}

function Fold({ title, children }: { title: ReactNode; children: ReactNode }) {
  return <details className="card fold"><summary><ChevronRight aria-hidden="true" /><b>{title}</b></summary><div className="card-b">{children}</div></details>;
}

function Try({ t, n, res }: { t: Unit['try'][number]; n: number; res: Results }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="try">
      {t.interview ? <Badge kind="info">면접에서 이렇게 물으면</Badge> : <Badge>{n}번 문제</Badge>}
      <div className="q"><Markdown text={t.q} /></div>
      <button className="btn sm" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? '정답 접기' : '정답 보기'}</button>
      {open && <div className="a"><Markdown text={t.a} /><Runs runs={t.runs} res={res} /><Parts parts={t.parts} /></div>}
    </div>
  );
}

function Challenge() {
  const [until, start] = useState(0), [seconds, show] = useState(180);
  useEffect(() => {
    if (!until) return;
    const tick = () => {
      const left = Math.max(0, Math.ceil((until - Date.now()) / 1000));
      show(left);
      if (!left) start(0);
    };
    const t = setInterval(tick, 250);
    return () => clearInterval(t);
  }, [until]);
  return <Card title="3분 진단 · 해설 없이">
    <p>강사는 정상 표본을 고정한 뒤 앞선 장애와 다른 구간 하나를 중단합니다. 학생은 같은 URL의 결과를 바탕으로 두 가설을 제시하고 하나를 명령으로 반증하세요. 최소한의 복구 뒤 같은 요청을 다시 보내 무엇이 그대로인지 설명하세요.</p>
    <div className="row"><b role="timer">{Math.floor(seconds/60)}:{String(seconds%60).padStart(2,'0')}</b>
      <button className="btn sm" onClick={() => until ? start(0) : start(Date.now() + (seconds || 180)*1000)}>{until ? '일시 정지' : seconds && seconds < 180 ? '이어서 설명' : '설명 시작'}</button>
      <button className="btn sm" onClick={() => { start(0); show(180); }}>초기화</button></div>
  </Card>;
}

export function CourseUnit({ no }: { no: string }) {
  const { data: c, error: noOutline, reload: again } = useApi<Outline>('/content/course');
  const { data, error, reload } = useApi<{ unit: Unit; related: Related; results: { date: string; env: Record<string, string>; images: Record<string, string>; examples: Record<string, RecordEntry> } }>(`/content/course/${encodeURIComponent(no)}`);
  const back = <button className="btn ghost sm" onClick={() => go('learn')}><ArrowLeft />정규 과정 목차</button>;
  if (error?.status === 404) return <>{back}<Empty title="아직 없는 단원입니다" mood="sad" /></>;
  if (!data && error) return <>{back}<ErrorState error={error} onRetry={reload} /></>;
  if (!c && noOutline) return <>{back}<ErrorState error={noOutline} onRetry={again} /></>;
  if (!data || !c) return <div className="muted">불러오는 중…</div>;
  const { unit: u, results: r, related: { refs, mods, easy } } = data;
  const res: Results = Object.fromEntries(Object.entries(r.examples).map(([id, e]) => {
    const index = u.study.path.findIndex(([k]) => k === id);
    const step = index < 0 ? undefined : { n: index + 1, label: u.study.path[index][1], next: u.study.path[index + 1] };
    return [id, { ...e, id, step, does: [u.does[id] ?? []].flat() }];
  }));
  const i = c.units.findIndex((x) => x.no === no), me = c.units[i];
  const near = (d: number) => { const x = c.units[i + d]; return x && { ...x, d }; };
  const step = (x: ReturnType<typeof near>) => !x ? <span /> : x.ready
    ? <a className={'btn ' + (x.d > 0 ? 'primary' : '')} href={'#/learn/course/' + x.no}>{x.d < 0 && <ArrowLeft />}{x.no} {x.title}{x.d > 0 && <ArrowRight />}</a>
    : <span className="small muted">{x.d < 0 ? '이전' : '다음'}: {x.no} {x.title} <Badge>준비 중</Badge></span>;
  return (
    <UnitRefs.Provider value={refs}><div className="course">
      <PageHead title={<><span className="course-no">PART 0{me.part} · {no}</span>{me.title}</>} desc={<><b>마치면</b> {u.goal}</>} actions={back} />
      <div className="measured"><TerminalSquare aria-hidden="true" /><span><b>저장된 실습 기록</b> {r.date}, {r.env.os.replace(' LTS', '')}, Docker Engine {r.env.engine}, Compose {r.env.compose.split('+')[0]}, 커널 {r.env.kernel.replace('-generic', '')}, cgroup {r.env.cgroup}. 지금 이 컴퓨터의 값이 아닙니다.</span></div>
      <div className="lesson-tools">
        <details className="whole"><summary>실행 전 준비 · 전용 실습 VM과 빈 폴더에서만 진행하세요</summary>
          <ul>
            <li>단원마다 새 실습 환경을 준비합니다. 기존 자료가 있거나 이름·포트가 겹치면 실행을 멈추고 저장 결과만 읽습니다. 삭제 명령과 파일 덮어쓰기가 포함됩니다.</li>
            <li>이 단원의 명령은 같은 실습 폴더에서 시작합니다. 터미널은 Bash를 씁니다. 명령 상자의 복사 단추는 원문을 복사합니다. 폴더 이동, 환경 변수 변경, exit가 있는 예제는 <b>Bash 묶음 복사</b>를 쓰세요. 괄호 밖에도 파일과 Docker 변경은 남습니다.</li>
            <li>실습 기록에 담긴 이미지 · {Object.keys(r.images).join(', ')}</li>
            <li>먼저 CLI와 DAC가 같은 Engine을 보는지 확인합니다. 호스트의 터미널에서 실행한 뒤 목록이 갱신되면 이름과 ID를 대조합니다. 짧은 중간 상태는 이벤트와 터미널 기록을 봅니다.</li>
            <li>결과는 측정 당시의 표준 출력과 표준 오류입니다. 묶음의 종료 코드는 마지막 명령 기준입니다. 앞선 실패가 있어도 0일 수 있습니다. 준비 명령이 실패했다면 다음 단계로 넘어가지 마세요.</li>
          </ul>
        </details>
        <div className="row"><button className="btn sm" onClick={() => jump('practice')}>해 보기</button><button className="btn sm" onClick={() => jump('more')}>보충·정리</button></div>
      </div>
      <Card title="무엇이고 왜 필요한가"><Markdown text={u.what} /></Card>
      {no === '17' && <Challenge />}
      {['11','14','17'].includes(no) && <div className="lesson-tools">
        <a href="#/compose" className="btn sm">Compose Studio에서 {no === '11' ? 'dacedu-shop' : 'tpl-3tier'} 열기</a>
        <span>{no === '11' ? '아래 보충의 실시간 시연에서 vi 저장과 COPY 교체를 한 단계씩 따라 합니다.' : '실시간 수업 비교에서 정상·중단·복구 표본을 고정하세요. /health와 8114번의 /를 구분합니다. 요청할 때마다 방문 수가 바뀔 수 있습니다.'}</span>
      </div>}
      <Guide u={u} />
      <ScenePlayer scene={SCENES[u.scene]} big />
      <Cards blocks={u.sections} res={res} />
      {u.steps && <Steps s={u.steps} res={res} />}
      {u.faults && <FaultList f={u.faults} res={res} />}
      {u.interview && <Questions v={u.interview} />}
      {u.after && <Cards blocks={u.after} res={res} />}
      <div className="halves tools">
      <Card title="DAC에서 보기" icon={<MonitorCheck size={16} />}><ul className="screens">{u.screens.map((s) => <li key={s.to}><a className="btn sm" href={'#/' + s.to}>{s.label}<ArrowRight /></a><Markdown text={s.see} /></li>)}</ul></Card>
      <Card className="mistake" title={`자주 하는 실수: ${u.mistake.title}`} icon={<AlertTriangle size={16} />}><Body b={u.mistake} res={res} /></Card>
      </div>
      <Card title={<h3 id="practice" tabIndex={-1}>해 보기</h3>} extra={<button className="btn sm" onClick={() => jump('study')}>비교 실습으로</button>}><div className="tries">{u.try.map((t, k) => <Try key={k} t={t} n={k + 1} res={res} />)}</div></Card>
      <h3 id="more" tabIndex={-1} className="course-more">보충</h3>
      <div className="halves folds">{u.extras.map((b) => <Fold key={b.title} title={b.title}><Body b={b} res={res} /></Fold>)}
      <Fold title="실습에서 만든 것 지우기"><p>전체 실습을 마쳤을 때의 예입니다. 이번에 직접 만든 대상만 확인해 정리합니다. 생략한 실습이나 기존 자료의 이름이 있으면 묶음을 실행하지 마세요. 작업 폴더의 파일이나 일부 이미지·익명 볼륨은 남을 수 있습니다.</p><Run r={res[u.cleanup]} /><Parts parts={u.cleaning?.parts} /></Fold></div>
      <Card title="더 보기"><div className="more">
        {!!me.modules.length && <div><h4><BookOpen aria-hidden="true" />심화 자료</h4>{me.modules.map((m) => <a key={m} href={'#/learn/' + m}>{mods?.find((x) => x.id === m)?.title ?? m}</a>)}</div>}
        {!!me.easy.length && <div><h4><FlaskConical aria-hidden="true" />Easy 실습</h4>{me.easy.map((e) => <a key={e} href={'#/easy/' + e}>Easy {e.slice(5, 7)} {L(easy?.find((x) => x.id === e)?.title)}</a>)}</div>}
        <details><summary><ExternalLink aria-hidden="true" />근거가 된 공식 문서 {u.refs.length}개</summary>{u.refs.map((id) => { const x = refs?.find((y) => y.id === id); return x && <a key={id} href={x.url} target="_blank" rel="noreferrer">{L(x.title)}</a>; })}</details>
      </div></Card>
      <nav className="course-nav" aria-label="이전과 다음 단원">{step(near(-1))}{step(near(1))}</nav>
    </div></UnitRefs.Provider>
  );
}
