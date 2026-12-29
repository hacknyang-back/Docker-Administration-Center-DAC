// Every state-changing GUI action goes through here: preview CLI/API → confirm (risk/privilege) → run → history.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Lock, ShieldAlert, Terminal, X, Square, CheckCircle2, CircleHelp, XCircle, Loader2, LifeBuoy } from 'lucide-react';
import { ACTIONS, cancelInfo, confirmWords, type A } from '../../../../packages/actions/registry';
import { clip, leftOut } from '../../../../packages/actions/clip';
import { get, post, useApi, useWs, ApiError } from '../lib/api';
import { toast, jobDrawer, statusStore, go, type Status } from '../lib/state';
import { L, tr } from '../lib/i18n';
import { Badge, Cmd, Dialog, Callout } from './ui';
import { matchTrouble } from './trouble';

interface Opts { confirm?: boolean; /** The caller's own window has shown the command and what it touches: not asked a second time. */ confirmed?: boolean; warning?: ReactNode; typeConfirm?: string; drawer?: boolean; quiet?: boolean }
interface Pending { id: string; args: A; opts: Opts; resolve: (v: any) => void; reject: (e: any) => void }

let setPending: (p: Pending | null) => void = () => {};

export function runAction<T = any>(id: string, args: A = {}, opts: Opts = {}): Promise<T> {
  const def = ACTIONS[id];
  if (!def) return Promise.reject(new Error('unknown action ' + id));
  const needs = def.privilege === 'root' || (!opts.confirmed && (opts.confirm || def.risk === 'destructive'));
  if (needs) return new Promise((resolve, reject) => setPending({ id, args, opts, resolve, reject }));
  return exec(id, args, undefined, opts);
}

async function exec(id: string, args: A, password: string | undefined, opts: Opts) {
  const def = ACTIONS[id];
  // no time limit on changes: say where the wait stands and how to end it
  const slow = setTimeout(() => toast('info', `${L(def.title)}: ${cancelInfo(id, args).kind === 'never' ? tr('아직 끝나지 않았습니다. 작업 기록에서 로그를 볼 수 있습니다.', 'still running. You can follow it in History.') : tr('아직 끝나지 않았습니다. 작업 기록에서 로그를 보거나 취소할 수 있습니다.', 'still running. You can follow or cancel it in History.')}`, def.cli(args)), 5000);
  try {
    const r = await post(`/actions/${id}`, { args, password });
    if (def.job && opts.drawer !== false) jobDrawer.set(r.jobId);
    if (opts.quiet) { /* the caller shows the result */ }
    else if (r.failed) toast('err', `${L(def.title)} ${tr('실패', 'failed')}: ${r.failed}`, def.cli(args));
    else toast('ok', `${L(def.title)}${def.job ? tr(' 시작', ' started') : tr(' 완료', ' done')}`, def.cli(args));
    return r.result ?? r;
  } catch (e) {
    const err = e as ApiError;
    if (err.code === 'cancelled') { toast('info', `${L(def.title)}: ${L(cancelInfo(id, args).note)}`, def.cli(args)); throw e; }
    // the request broke off (a browser limit, DAC or the Engine went away): the action itself may still be running or done
    if (!(e instanceof ApiError) || (def.risk !== 'read' && ['connection_lost', 'exit_unknown'].includes(err.code))) { toast('err', `${L(def.title)}: ${tr('결과를 확인하지 못했습니다. 작업 기록에서 상태를 확인하세요.', 'the result is unknown. Check its status in History.')}`, def.cli(args)); throw e; }
    const hint = matchTrouble(err.message);
    toast('err', `${L(def.title)} ${tr('실패', 'failed')}: ${err.message}${hint ? `  → ${tr('트러블슈팅', 'Troubleshooting')}: ${L(hint.title)}` : ''}`, def.cli(args));
    throw e;
  } finally { clearTimeout(slow); }
}

/** Why the installed root helper is not used, and whether the file about to run as root is the released one. */
export function helperWarning(h?: Status['helperInfo']) {
  const redo = <Cmd cmd={'sudo ./privileged/setup-helper.sh'} />;
  return <>
    {h?.problem === 'different' && <Callout kind="warn" title={tr('설치된 helper가 이 DAC의 helper와 다릅니다', "The installed helper is not this DAC's helper")}>{tr('DAC를 업데이트했거나 파일이 바뀌었습니다. 설치본은 쓰지 않고 비밀번호를 묻습니다. DAC 폴더에서 다시 설치하세요.', 'DAC was updated or the file was changed. The installed copy is not used and a password is asked. Install it again from the DAC folder.')}{redo}</Callout>}
    {h?.problem === 'unsafe' && <Callout kind="warn" title={tr('설치된 helper의 소유자나 권한이 안전하지 않습니다', 'The installed helper has an unsafe owner or mode')}>{tr('root만 바꿀 수 있어야 하는 파일입니다. 설치본은 쓰지 않습니다. 누가 바꿨는지 확인한 뒤 다시 설치하세요.', 'Only root may be able to change this file. The installed copy is not used. Find out who changed it, then install it again.')}{redo}</Callout>}
    {h?.problem === 'not_allowed' && <Callout kind="info">{tr('helper가 설치되어 있지만 이 사용자에게는 허용되지 않아 비밀번호를 묻습니다.', 'A helper is installed but not allowed for this user, so a password is asked.')}</Callout>}
    {h?.release === false && <Callout kind="warn" title={tr('root로 실행할 helper 파일이 릴리스와 다릅니다', 'The helper file to run as root differs from the release')}>{tr('직접 수정한 것이 아니라면 실행하지 말고 DAC를 다시 받으세요.', 'Unless you changed it yourself, do not run it and download DAC again.')} <code>privileged/dac-helper.sh</code></Callout>}
  </>;
}

/** Mounted once in App: renders the confirm dialog. */
export function ActionHost() {
  const [p, setP] = useState<Pending | null>(null);
  const [pw, setPw] = useState('');
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  setPending = (x) => { setP(x); setPw(''); setTyped(''); setErr(''); setBusy(false); };
  if (!p) return null;
  const def = ACTIONS[p.id], words = confirmWords(def, p.args);
  const helper = statusStore.get()?.helper ?? 'password';
  const needPw = def.privilege === 'root' && helper === 'password';
  const ok = (!needPw || pw.length > 0) && (!p.opts.typeConfirm || typed === p.opts.typeConfirm);
  const close = () => { p.reject(new Error('cancelled')); setP(null); };
  const go_ = async () => {
    setBusy(true); setErr('');
    try { const r = await exec(p.id, p.args, needPw ? pw : undefined, p.opts); setPw(''); p.resolve(r); setP(null); }
    catch (e) { setPw(''); setErr((e as Error).message); setBusy(false); }
  };
  return (
    <Dialog title={L(def.title)} onClose={close} footer={<>
      <button className="btn" onClick={close}>{busy ? tr('닫기 (작업은 계속됨)', 'Close (the action goes on)') : tr('취소', 'Cancel')}</button>
      <button className={'btn ' + (def.risk === 'destructive' ? 'danger solid' : 'primary')} disabled={!ok || busy} onClick={go_}>{busy ? <Loader2 className="spin" /> : null}{L(words.run)}</button>
    </>}>
      <div className="row">
        <Badge kind={def.privilege === 'root' ? 'warn' : 'info'} icon={def.privilege === 'root' ? <Lock /> : <Terminal />}>{def.privilege === 'root' ? tr('관리자(root) 권한', 'Administrator (root)') : 'Docker socket'}</Badge>
        <Badge kind={def.risk === 'destructive' ? 'err' : def.risk === 'change' ? 'warn' : undefined}>{L(words.badge)}</Badge>
      </div>
      {p.opts.warning && <Callout kind="warn">{p.opts.warning}</Callout>}
      {words.impact.length > 0 && <div><div className="small muted">{tr('영향 범위', 'Affects')}</div><div className="row mt" style={{ marginTop: 4 }}>{words.impact.map((i) => <Badge key={i}>{i}</Badge>)}</div></div>}
      <div><div className="small muted" style={{ marginBottom: 4 }}>{tr('실행될 명령', 'Command to run')}</div><Cmd cmd={def.cli(p.args)} api={def.api?.(p.args)} /></div>
      {needPw && helperWarning(statusStore.get()?.helperInfo)}
      {needPw && <label className="field">{tr('sudo 비밀번호', 'sudo password')}<input className="input" type="password" autoFocus autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && ok && go_()} />
        <span className="hint">{tr('이 작업 한 번에만 사용하고 즉시 폐기합니다. 저장·기록하지 않습니다. (설정 → 권한 방식에서 helper 설치 시 생략 가능)', 'Used for this action only and discarded right away; never stored or logged. (Not needed once the helper is installed under Settings → Privileges.)')}</span></label>}
      {p.opts.typeConfirm && <label className="field">{tr('확인을 위해 다음을 입력하세요:', 'To confirm, type:')} <code>{p.opts.typeConfirm}</code><input className="input" value={typed} onChange={(e) => setTyped(e.target.value)} /></label>}
      {err && <Callout kind="err">{err}</Callout>}
    </Dialog>
  );
}

export interface StepEv { id: string; status: string; title?: string; cmd?: string; ms?: number }
export function useJob(jobId: string | null) {
  const [log, setLog] = useState('');
  const [steps, setSteps] = useState<Record<string, StepEv>>({});
  const [end, setEnd] = useState<{ status: string; exitCode?: number; error?: string } | null>(null);
  useEffect(() => { setLog(''); setSteps({}); setEnd(null); }, [jobId]);
  useWs(jobId ? `/jobs/${jobId}` : null, (m) => {
    if (m.type === 'snapshot') { setLog(m.log); setSteps(Object.fromEntries(m.steps.map((s: StepEv) => [s.id, s]))); }
    else if (m.type === 'log') setLog((l) => clip(l + m.data, 300_000));
    else if (m.type === 'step') setSteps((s) => ({ ...s, [m.step.id]: m.step }));
    else if (m.type === 'end') setEnd(m);
  }, (last) => (last?.type === 'end' ? null : `/jobs/${jobId}`)); // reconnect: a job's end must not be missed
  return { log, steps, end };
}

export function LogBox({ text, max = 420 }: { text: string; max?: number }) {
  const ref = useRef<HTMLPreElement>(null);
  const stick = useRef(true);
  useEffect(() => { const el = ref.current; if (el && stick.current) el.scrollTop = el.scrollHeight; }, [text]);
  const n = useMemo(() => leftOut(text ?? ''), [text]);
  return <>{n > 0 && <p className="small muted" role="note">{tr(`출력이 길어 가운데 ${n.toLocaleString()}자를 뺐습니다. 처음과 끝은 그대로입니다.`, `Long output: ${n.toLocaleString()} characters in the middle are left out. The start and the end are complete.`)}</p>}
    <pre ref={ref} className="log" style={{ maxHeight: max }} onScroll={(e) => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40; }}>{text || ' '}</pre></>;
}

/** What an ended job may claim. "cancelled" alone would read as "undone". */
export const outcome = (status: string, action: string, args: A = {}) => {
  const kind = cancelInfo(action, args).kind;
  return status === 'interrupted' || (status === 'cancelled' && kind === 'waits') ? tr('결과 미확인', 'result unknown')
    : status === 'cancelled' && kind === 'partial' ? tr('일부만 적용됐을 수 있음', 'may be partly applied') : '';
};
const STATE_PAGE: Record<string, string> = { container: 'containers', image: 'images', network: 'networks', volume: 'volumes', build: 'build', builder: 'build', compose: 'compose', install: 'install', service: 'install', postinstall: 'install', uninstall: 'install', daemon: 'engine', context: 'engine', registry: 'registry' };

export function JobDrawer() { const id = jobDrawer.use(); return id ? <Job key={id} id={id} /> : null; }
function Job({ id }: { id: string }) {
  const { log, steps, end } = useJob(id);
  const { data: row } = useApi<{ action: string; args?: string }>(`/jobs/${id}`);
  const [ask, setAsk] = useState(false);
  const [asked, setAsked] = useState(false);
  const args: A = (() => { try { return JSON.parse(row?.args ?? '{}'); } catch { return {}; } })();
  const action = row?.action ?? '', how = cancelInfo(action, args);
  const stop = how.kind === 'waits' ? tr('그만 기다리기', 'Stop waiting') : tr('작업 중단', 'Stop the action');
  const unsure = end ? outcome(end.status, action, args) : '';
  const layers = steps.layers?.title ? (() => { try { return JSON.parse(steps.layers.title!); } catch { return null; } })() : null;
  const hint = useMemo(() => (end?.status === 'failed' ? matchTrouble(end.error ?? '', log) : null), [end, log]);
  return (
    <aside className="drawer job" aria-label={tr('작업 로그', 'Action log')}>
      <div className="dh">
        {!end ? <Loader2 className="spin" /> : end.status === 'success' ? <CheckCircle2 color="var(--ok)" /> : unsure ? <CircleHelp color="var(--warn)" /> : <XCircle color="var(--err)" />}
        <b style={{ flex: 1 }}>{L(ACTIONS[action]?.title) || tr('작업', 'Action')} · {!end ? (asked ? tr('중단 요청함, 끝나기를 기다리는 중', 'stop requested, waiting for it to end') : tr('진행 중', 'running'))
          : unsure || (({ success: tr('성공', 'succeeded'), failed: tr('실패', 'failed'), cancelled: tr('중단됨', 'stopped') } as any)[end.status] ?? end.status)}</b>
        {!end && row && !asked && !ask && how.kind !== 'never' && <button className="btn sm danger" onClick={() => setAsk(true)}><Square />{stop}</button>}
        <button className="btn ghost icon" onClick={() => jobDrawer.set(null)} aria-label={tr('닫기', 'Close')}><X /></button>
      </div>
      <div className="db">
        {!end && ask && <Callout kind="warn" title={tr('중단하면 이렇게 됩니다', 'What stopping does')}>{L(how.note)}
          <div className="row mt"><button className="btn sm danger" onClick={async () => { setAsk(false); try { await post(`/jobs/${id}/cancel`); setAsked(true); } catch (e) { toast('err', (e as Error).message); } }}>{tr('네, ', 'Yes, ')}{how.kind === 'waits' ? tr('그만 기다리기', 'stop waiting') : tr('중단하기', 'stop it')}</button>
            <button className="btn sm" onClick={() => setAsk(false)}>{tr('계속 실행', 'Keep running')}</button></div></Callout>}
        {!end && row && how.kind === 'never' && <p className="small muted">{L(how.note)}</p>}
        {layers && <LayerProgress layers={layers} />}
        <LogBox text={log} max={9999} />
        {end?.error && (unsure || end.status === 'cancelled'
          ? <Callout kind="warn">{end.status === 'cancelled' ? L(how.note) : end.error}{unsure && <div className="mt"><a href={`#/${STATE_PAGE[action.split('.')[0]] ?? 'dashboard'}`} onClick={() => jobDrawer.set(null)}>{tr('Engine에서 지금 상태 확인', 'Check the current state on the Engine')}</a></div>}</Callout>
          : <Callout kind="err">{end.error}</Callout>)}
        {hint && <Callout kind="info" title={tr('관련 트러블슈팅:', 'Related troubleshooting:')}><a href={`#/troubleshooting/${hint.id}`} onClick={() => jobDrawer.set(null)}>{L(hint.title)}</a></Callout>}
      </div>
    </aside>
  );
}

/** Pull progress per layer — shows that an image is a stack of independently downloaded layers. */
export function LayerProgress({ layers }: { layers: Record<string, { status: string; current?: number; total?: number }> }) {
  const ids = Object.keys(layers).filter((k) => !/^[a-z]+$/.test(k) || k.length > 8);
  return (
    <div className="col" style={{ gap: 4 }}>
      <div className="small muted">{tr(`레이어별 진행률 (${ids.length} layers · 병렬 다운로드)`, `Per-layer progress (${ids.length} layers, parallel download)`)}</div>
      {ids.map((k) => {
        const l = layers[k]; const done = /complete|exists|Already/i.test(l.status);
        const pct = done ? 100 : l.total ? (100 * (l.current ?? 0)) / l.total : 0;
        return <div key={k} className="row" style={{ flexWrap: 'nowrap' }}><code className="small" style={{ width: 110 }}>{k}</code><div className="meter" style={{ flex: 1 }}><i style={{ width: pct + '%', background: done ? 'var(--ok)' : undefined }} /></div><span className="small muted ellipsis" style={{ width: 130 }}>{l.status}</span></div>;
      })}
    </div>
  );
}

export function HelpLink({ id, children }: { id: string; children: ReactNode }) {
  return <button className="btn sm ghost" onClick={() => go('troubleshooting/' + id)}><LifeBuoy />{children}</button>;
}

export { ShieldAlert };

/** Resolve when a background job ends (used by guided flows that chain actions). */
export async function waitJob(jobId: string, timeoutMs = 15 * 60_000) {
  const t0 = Date.now();
  for (;;) {
    const j = await get<any>(`/jobs/${jobId}`);
    if (j.status && !['running', 'queued'].includes(j.status)) { if (j.status !== 'success') throw new Error(j.error || `job ${j.status}`); return j; }
    if (Date.now() - t0 > timeoutMs) throw new Error('timeout');
    await new Promise((r) => setTimeout(r, 1000));
  }
}
