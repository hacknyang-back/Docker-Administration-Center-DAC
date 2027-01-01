import { useEffect, useRef, useState } from 'react';
import type { Lesson } from '../../../server/lib/lesson';
import { post } from '../lib/api';
import { tr } from '../lib/i18n';
import { comparable, evidence } from '../lib/lesson';
import { Badge, Callout, Cmd } from './ui';

const time = (t: number) => new Date(t).toISOString().slice(11,23);
// RootFS is an ordered list. A shared base can hide a different last layer.
const short = (value?: string) => value?.split('\n').map(line =>
  /^(?:sha256:)?[\da-f]{64}$/.test(line) ? line.replace(/^sha256:/, '').slice(0,16) + '…' : line
).join('\n') || '—';

export function LessonView({ dir, project }: { dir: string; project: string }) {
  const el = useRef<HTMLElement>(null);
  const [open, setOpen] = useState(false), [large, setLarge] = useState(false);
  const [samples, setSamples] = useState<Lesson[]>([]), [live, setLive] = useState<Lesson>();
  const [index, setIndex] = useState(-1), [base, setBase] = useState(0);
  const [selected, select] = useState('HTTP GET /'), [only, setOnly] = useState(false);
  const [failed, fail] = useState(''), [busy, setBusy] = useState(false);
  const seq = useRef(0), active = useRef(false);
  const collect = async (pin = false) => {
    if (!pin && (active.current || document.hidden)) return;
    const id = ++seq.current;
    active.current = true;
    if (pin) setBusy(true);
    try {
      const s = await post<Lesson>('/compose/observe', { dir, project, request: pin });
      if (seq.current !== id) return;
      fail('');
      if (pin) {
        const list = [...samples, s].slice(-16);
        setSamples(list); setBase(Math.max(0, base - Number(samples.length === 16))); setIndex(list.length - 1);
      } else setLive(s);
    } catch {
      if (seq.current === id) {
        fail(tr('수집 실패 또는 도중 변경. Engine, 폴더와 파일을 확인하고 다시 시도하세요.', 'Collection failed or inputs changed. Check the Engine, folder and files, then retry.'));
        setLive(undefined);
      }
    } finally {
      if (seq.current === id) { active.current = false; setBusy(false); }
    }
  };
  useEffect(() => {
    setLive(undefined);
    if (!open || index !== -1) return;
    const refresh = () => collect();
    refresh();
    const t = setInterval(refresh, 3000);
    document.addEventListener('visibilitychange', refresh);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', refresh); };
  }, [open, index]);
  useEffect(() => () => { seq.current++; }, []);
  const current = index < 0 ? live : samples[index], ref = samples[base];
  const ok = current && ref && comparable(current, ref);
  const left = ok ? evidence(ref) : evidenceEmpty();
  const right = current ? evidence(current) : evidenceEmpty();
  const keys = [...new Set([...right.keys(), ...left.keys()])];
  const changed = (k: string) => {
    const a = left.get(k), b = right.get(k);
    if (!ok || (a && !a.known) || (b && !b.known)) return false;
    return a?.value !== b?.value;
  };
  const item = right.get(selected) || left.get(selected);
  if (!open) return <button className="btn mb" onClick={() => setOpen(true)}>{tr('실시간 수업 비교', 'Live lesson comparison')}</button>;
  return <section ref={el} className={'lesson-view mb' + (large ? ' enlarged' : '')} aria-label={tr('수업 비교', 'Lesson comparison')}>
    <div className="row">
      <Badge kind={index < 0 ? 'info' : 'ok'}>{index < 0 ? tr('실시간', 'Live') : tr('고정 표본', 'Pinned') + ' ' + (index + 1)}</Badge>
      <button className="btn primary" disabled={busy} onClick={() => collect(true)}>{busy ? tr('수집 중…','Collecting…') : tr('같은 요청 보내고 고정', 'Request and pin')}</button>
      <button className="btn" disabled={busy || index < 0} onClick={() => setIndex(-1)}>{tr('실시간 복귀', 'Resume live')}</button>
      <button className="btn sm" disabled={busy || !samples.length || index === 0} onClick={() => setIndex(index < 0 ? samples.length - 1 : index - 1)}>{tr('이전 장면', 'Previous')}</button>
      <button className="btn sm" onClick={() => setLarge(!large)}>{large ? 'A−' : 'A+'}</button>
      <button className="btn sm" onClick={() => document.fullscreenElement ? document.exitFullscreen() : el.current?.requestFullscreen()}>{tr('전체 화면', 'Full screen')}</button>
      <button className="btn sm" disabled={busy} onClick={() => setOpen(false)}>{tr('접기', 'Collapse')}</button>
    </div>
    <p className="small">{tr('바뀔 값과 남을 값을 하나씩 예상하세요. 저장된 파일만 읽습니다. 고정할 때만 GET을 한 번 보냅니다. 3계층 방문 수가 늘 수 있습니다.', 'Predict a change and a constant. Saved files only. Pinning sends one GET and may increase the visit count.')}</p>
    {failed && <Callout kind="warn">{failed}</Callout>}
    {samples.length > 0 && <div className="row">
      <label>{tr('기준','Baseline')} <select className="input" disabled={busy} value={base} onChange={e => setBase(+e.target.value)}>{samples.map((s,i) => <option key={i} value={i}>{i+1} · {time(s.at)}</option>)}</select></label>
      {samples.map((s,i) => <button key={i} className={'btn sm' + (i === index ? ' primary' : '')} disabled={busy} onClick={() => setIndex(i)}>{i+1} · {s.http?.status || '—'}</button>)}
      <label className="check"><input type="checkbox" checked={only} onChange={e => setOnly(e.target.checked)} />{tr('변경만', 'Changes only')}</label>
    </div>}
    {current ? <>
      <p className="mono small">{current.context} · {current.socket} · Engine {current.engine} · {project} · {current.url} · UTC {time(current.start)}–{time(current.at)} {current.http && ' · ' + current.http.ms + ' ms'}</p>
      {!current.config && <Callout kind="warn">{tr('설정 미확인. compose.yaml 문법과 참조 파일을 확인하세요.', 'Config unknown. Check compose.yaml and referenced files.')}</Callout>}
      {ref && !ok && <Callout kind="warn">{tr('대상이 달라 비교하지 않습니다.', 'Different target. Comparison disabled.')}</Callout>}
      <div className="lesson-grid">
        <div className="lesson-list" tabIndex={0}>
          <table className="t"><thead><tr><th>{tr('관측 항목', 'Evidence')}</th><th>{ok ? time(ref.at) : '—'}</th><th>{time(current.at)}</th></tr></thead>
          <tbody>{keys.filter(k => !only || changed(k)).map(k => <tr key={k} className={k === selected ? 'chosen' : ''}>
            <td><button aria-pressed={k === selected} onClick={() => select(k)}>{changed(k) ? 'Δ ' : ''}{k}</button></td>
            <td>{short(left.get(k)?.value)}</td><td>{short(right.get(k)?.value)}</td>
          </tr>)}</tbody></table>
        </div>
        <div className="lesson-info">
          <b>{selected}</b>
          <pre>{left.get(selected)?.value ?? '—'}{ '\n↓\n' }{right.get(selected)?.value ?? '—'}</pre>
          {item && <><Cmd cmd={item.cmd} /><b>{tr('다음 확인', 'Check next')}</b><Cmd cmd={item.next} /></>}
          <p>{tr('프로젝트 폴더에서 실행하세요. Δ는 차이, —는 미확인, •••는 숨김입니다. 표본은 이 화면에서 최근 16개만 유지합니다.', 'Run inside the project. Δ changed, — unknown, ••• hidden. Last 16 samples on this page.')}</p>
        </div>
      </div>
    </> : !failed && tr('수집 중…', 'Collecting…')}
  </section>;
}

function evidenceEmpty(): ReturnType<typeof evidence> { return new Map(); }
