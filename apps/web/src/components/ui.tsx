import { useState, type ReactNode, useEffect, useMemo } from 'react';
import { Copy, Check, Info, AlertTriangle, XCircle, CheckCircle2, X, Download, Server, BookOpen, ShieldAlert, Power, Search, ChevronLeft, ChevronRight, RotateCw } from 'lucide-react';
import { useT, t, tr, type I18nKey } from '../lib/i18n';
import { commands } from '../lib/commands';
import { go, toast, useStatus, refreshStatus, learnPanel, engineUp, type Status } from '../lib/state';
import { post } from '../lib/api';
import { q } from '../../../../packages/actions/registry';

export function DockMark({ className }: { className?: string }) {
  return <img src="/dock.png" width={144} height={144} alt="" className={className} />;
}

export function Cat({ mood = 'ok', className = 'cat' }: { mood?: 'ok' | 'happy' | 'sad' | 'think'; className?: string }) {
  const Cue = { happy: CheckCircle2, sad: AlertTriangle, think: Search, ok: null }[mood];
  return <span className={`dock-guide ${className}`} aria-hidden="true">
    <DockMark />{Cue && <Cue className={`guide-cue ${mood}`} />}
  </span>;
}
export function CatTip({ children, mood }: { children: ReactNode; mood?: 'ok' | 'happy' | 'sad' | 'think' }) {
  return <div className="cat-tip"><Cat mood={mood} className="" /><div className="bubble">{children}</div></div>;
}

export function Badge({ kind, children, icon }: { kind?: 'ok' | 'warn' | 'err' | 'info' | 'concept' | 'real'; children: ReactNode; icon?: ReactNode }) {
  return <span className={'badge ' + (kind ?? '')}>{icon}{children}</span>;
}
export const ConceptBadge = () => <Badge kind="concept">{t('c.concept')}</Badge>;
export const RealBadge = () => <Badge kind="real"><span className="dot ok" style={{ width: 6, height: 6, boxShadow: 'none' }} />{t('c.real')}</Badge>;

export function Card({ title, extra, children, className, icon, pad = true }: { title?: ReactNode; extra?: ReactNode; children?: ReactNode; className?: string; icon?: ReactNode; pad?: boolean }) {
  return (
    <section className={'card ' + (className ?? '')}>
      {(title || extra) && <div className="card-h hn-panel-head">{icon}{typeof title === 'string' ? <h3 title={title}>{title}</h3> : title}{extra}</div>}
      <div className={pad ? 'card-b' : ''}>{children}</div>
    </section>
  );
}

/** `page` = menu id: title/description come from i18n (pt.<id>/pd.<id>) unless given explicitly. */
export function PageHead({ page, title, desc, actions, learn }: { page?: string; title?: ReactNode; desc?: ReactNode; actions?: ReactNode; learn?: string[] }) {
  useT();
  const h = title ?? (page ? t(('pt.' + page) as I18nKey) : null);
  const d = desc ?? (page && !title ? t(('pd.' + page) as I18nKey) : null);
  return (
    <div className="page-head">
      <div className="title"><h1>{h}</h1>{d && <p>{d}</p>}</div>
      <div className="actions">{actions}{learn && <button className="btn ghost" onClick={() => learnPanel.set(learn)}><BookOpen />{t('c.learnHere')}</button>}</div>
    </div>
  );
}

export function CopyBtn({ text, className = 'copy', label }: { text: string; className?: string; label?: string }) {
  const [status, setStatus] = useState<'idle' | 'ok' | 'failed'>('idle');
  const copy = async () => {
    let copied = false;
    try { await navigator.clipboard.writeText(text); copied = true; }
    catch {
      const previous = document.activeElement, ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.top = '0'; ta.style.opacity = '0';
      document.body.appendChild(ta);
      try { ta.select(); copied = document.execCommand('copy'); } catch { /* Clipboard unavailable */ }
      finally { ta.remove(); if (previous instanceof HTMLElement) previous.focus({ preventScroll: true }); }
    }
    setStatus(copied ? 'ok' : 'failed');
    if (!copied) toast('err', tr('복사 실패 · 명령을 직접 선택해 복사하세요.', 'Copy failed. Select and copy the text manually.'));
  };
  useEffect(() => {
    if (status === 'idle') return;
    const timer = setTimeout(() => setStatus('idle'), 1800);
    return () => clearTimeout(timer);
  }, [status, text]);
  const title = status === 'ok' ? tr('복사됨', 'Copied') : status === 'failed' ? tr('복사 실패', 'Copy failed') : label ?? t('c.copy');
  return <button className={className} onClick={copy} aria-label={title} title={title}>{status === 'ok' ? <Check /> : status === 'failed' ? <XCircle /> : <Copy />}{label}</button>;
}

/** Break long CLI at option boundaries with `\` (never mid-word). */
export function prettyCmd(cmd: string, width = 88) {
  return cmd.split('\n').map((line) => {
    if (line.length <= width) return line;
    const parts = line.match(/(?:\$'(?:\\.|[^'\\])*'|'[^']*'|"(?:\\.|[^"\\])*"|\\.|\S)+/g) ?? [line];
    const out: string[] = []; let cur = '';
    for (const p of parts) {
      const open = (cur.match(/\$\(/g) ?? []).length > (cur.match(/\)/g) ?? []).length;
      if (cur && !open && p.startsWith('-') && (cur + ' ' + p).length > width) { out.push(cur + ' \\'); cur = '  ' + p; }
      else cur = cur ? cur + ' ' + p : p;
    }
    out.push(cur);
    return out.join('\n');
  }).join('\n');
}

/** `wrap={false}`: the command is shown as written; a line that is too long goes on at a space, never inside an option.
 *  `does`: one line for each command, always in sight, that says what it does. */
export function Cmd({ cmd, api, prompt = true, wrap = true, does }: { cmd: string; api?: string; prompt?: boolean; wrap?: boolean; does?: string[] }) {
  // only the first line of a command gets a prompt: not the body of a loop, a here-document or an open quote
  const one = (c: string[]) => c.map((l, i) => <div key={i}>{prompt && !i && !l.startsWith('#') ? <span className="p">$ </span> : null}{wrap ? l : l.split(/( +)/).map((w, j) => (w.trim() ? <span key={j} className="w">{w}</span> : w))}</div>);
  return (
    <div className="cmd">
      {api && <div><span className="lbl">[Engine API]</span>{api}</div>}
      {api && <div className="lbl" style={{ marginTop: 4 }}>{tr('[대응 CLI]', '[Equivalent CLI]')}</div>}
      {does ? commands(cmd).map((c, i) => <div key={i} className="one"><div className="code">{one(c)}</div><div className="does">{does[i]}</div></div>) : commands(wrap ? prettyCmd(cmd) : cmd).map((c, i) => <div key={i}>{one(c)}</div>)}
      <CopyBtn text={cmd} />
    </div>
  );
}

export function Callout({ kind = 'info', children, title }: { kind?: 'info' | 'warn' | 'err' | 'ok'; children: ReactNode; title?: ReactNode }) {
  const I = { info: Info, warn: AlertTriangle, err: XCircle, ok: CheckCircle2 }[kind];
  return <div className={'callout ' + kind}><I /><div>{title && <b>{title} </b>}{children}</div></div>;
}

export function Empty({ title, children, mood = 'think' }: { title: ReactNode; children?: ReactNode; mood?: 'ok' | 'happy' | 'sad' | 'think' }) {
  return <div className="empty"><Cat mood={mood} /><h3>{title}</h3>{children}</div>;
}

export function Dialog({ title, children, footer, onClose, wide }: { title: ReactNode; children: ReactNode; footer?: ReactNode; onClose: () => void; wide?: boolean }) {
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [onClose]);
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={'dialog' + (wide ? ' wide' : '')} role="dialog" aria-modal="true">
        <div className="dh"><h2>{title}</h2><button className="btn ghost icon" onClick={onClose} aria-label={t('c.close')}><X /></button></div>
        <div className="db">{children}</div>
        {footer && <div className="df">{footer}</div>}
      </div>
    </div>
  );
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: [T, ReactNode][]; value: T; onChange: (v: T) => void }) {
  return <div className="tabs" role="tablist">{tabs.map(([k, l]) => <button key={k} role="tab" aria-selected={k === value} className={k === value ? 'on' : ''} onClick={() => onChange(k)}>{l}</button>)}</div>;
}

/** KPI tile. `tone` colours the top rule only; the label/sub text always states the meaning. Clickable tiles are real buttons. */
export function Kpi({ label, value, sub, onClick, tone, icon }: { label: ReactNode; value: ReactNode; sub?: ReactNode; onClick?: () => void; tone?: 'ok' | 'warn' | 'err' | 'info'; icon?: ReactNode }) {
  const body = <><span className="l">{icon}{label}</span><span className="v">{value}</span>{sub && <span className="s">{sub}</span>}</>;
  const cls = 'card kpi' + (tone ? ' ' + tone : '');
  return onClick ? <button type="button" className={cls} onClick={onClick}>{body}</button> : <div className={cls}>{body}</div>;
}
export function Section({ title, extra }: { title: ReactNode; extra?: ReactNode }) {
  return <div className="section-h"><h2>{title}</h2>{extra}</div>;
}

/** Placeholder while a lazy page chunk or first fetch loads (no fake data). */
export function PageSkeleton() {
  useT();
  return (
    <div className="page" aria-busy="true" aria-label={t('c.loading')}>
      <div className="page-head"><div className="title"><span className="skel" style={{ width: 180, height: 26 }} /><span className="skel" style={{ width: 'min(520px, 90%)', height: 14 }} /></div></div>
      <div className="kpis">{[0, 1, 2, 3].map((i) => <div key={i} className="card kpi"><span className="skel" style={{ width: '50%', height: 12 }} /><span className="skel" style={{ width: '35%', height: 26 }} /></div>)}</div>
      <div className="card mt" style={{ padding: 16 }}>{[0, 1, 2, 3, 4].map((i) => <span key={i} className="skel" style={{ height: 14, width: `${90 - i * 9}%` }} />)}</div>
    </div>
  );
}
export function ErrorState({ error, onRetry }: { error: { message?: string; status?: number } | null; onRetry?: () => void }) {
  useT();
  return (
    <div className="state err" role="alert"><XCircle /><h3>{t('c.error')}</h3>
      {error?.message && <p className="mono">{error.status ? `HTTP ${error.status} · ` : ''}{error.message}</p>}
      {onRetry && <button className="btn sm" onClick={onRetry}><RotateCw />{t('c.retry')}</button>}</div>
  );
}

/** Table toolbar pieces: search box, filter chips with counts, pager. */
export function SearchBox({ value, onChange, placeholder, label }: { value: string; onChange: (v: string) => void; placeholder?: string; label?: string }) {
  return <div className="search"><Search aria-hidden="true" /><input className="input" type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={label ?? placeholder ?? t('c.search')} /></div>;
}
export function FilterChips<K extends string>({ value, onChange, options, label }: { value: K; onChange: (k: K) => void; options: { k: K; label: ReactNode; n?: number; tone?: 'ok' | 'warn' | 'err' | 'info' }[]; label?: string }) {
  return <div className="chips" role="group" aria-label={label}>{options.map((o) => <button key={o.k} type="button" className="chip" aria-pressed={value === o.k} onClick={() => onChange(o.k)}>{o.tone && <span className={'dot ' + o.tone} />}{o.label}{o.n !== undefined && <span className="pill">{o.n}</span>}</button>)}</div>;
}
/** Client-side paging of an already-fetched list; back to page 1 whenever the row count changes (filter, search, new item). */
export function usePaged<T>(rows: T[], size = 25) {
  const [page, setPage] = useState(0);
  const pages = Math.max(1, Math.ceil(rows.length / size));
  useEffect(() => setPage(0), [rows.length]);
  const view = useMemo(() => rows.slice(page * size, page * size + size), [rows, page, size]);
  const pager = rows.length > size ? (
    <div className="pager"><span className="num">{t('pager.range', { a: page * size + 1, b: Math.min(rows.length, (page + 1) * size), n: rows.length })}</span><span className="spacer" />
      <button className="btn sm icon" disabled={page === 0} onClick={() => setPage(page - 1)} aria-label={t('pager.prev')}><ChevronLeft /></button>
      <span className="num">{page + 1} / {pages}</span>
      <button className="btn sm icon" disabled={page >= pages - 1} onClick={() => setPage(page + 1)} aria-label={t('pager.next')}><ChevronRight /></button></div>
  ) : null;
  return { view, pager, setPage };
}
export function Meter({ pct, label }: { pct: number; label?: string }) {
  const p = Math.max(0, Math.min(100, pct || 0));
  return <div className={'meter' + (p > 90 ? ' err' : p > 75 ? ' warn' : '')} role="meter" aria-valuenow={Math.round(p)} aria-label={label}><i style={{ width: p + '%' }} /></div>;
}

export function StateBadge({ state, health }: { state: string; health?: string }) {
  const k = state === 'running' ? (health === 'unhealthy' ? 'err' : 'ok') : state === 'paused' || state === 'restarting' ? 'warn' : state === 'dead' ? 'err' : undefined;
  return <Badge kind={k}><span className={'dot ' + (k ?? '')} style={{ width: 6, height: 6, boxShadow: 'none' }} />{state}{health ? ` · ${health}` : ''}</Badge>;
}

/** Simple SVG line chart for live series. */
export function Spark({ data, max, height = 60, color = 'var(--dac-primary)', label, fmt = (v: number) => v.toFixed(1) }: { data: number[]; max?: number; height?: number; color?: string; label?: string; fmt?: (v: number) => string }) {
  const W = 300; const m = max ?? Math.max(1, ...data) * 1.15;
  const pts = data.map((v, i) => `${(i / Math.max(1, data.length - 1)) * W},${height - (v / m) * (height - 4) - 2}`).join(' ');
  const last = data[data.length - 1];
  return (
    <div>
      {label && <div className="row small"><span className="muted">{label}</span><span className="spacer" /><b className="num">{last !== undefined ? fmt(last) : '—'}</b></div>}
      <div style={{ position: 'relative' }}>
        <svg viewBox={`0 0 ${W} ${height}`} preserveAspectRatio="none" style={{ width: '100%', height, display: 'block' }} role="img" aria-label={label}>
          <line x1="0" y1={height / 2} x2={W} y2={height / 2} stroke="var(--border)" strokeDasharray="2 4" vectorEffect="non-scaling-stroke" />
          <line x1="0" y1={height - 1} x2={W} y2={height - 1} stroke="var(--border)" vectorEffect="non-scaling-stroke" />
          {data.length > 1 && <><polyline points={`0,${height} ${pts} ${W},${height}`} fill={color} opacity=".12" stroke="none" /><polyline points={pts} fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" /></>}
        </svg>
        {data.length < 2 && <span className="small muted" style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center' }}>{tr('수집 중…', 'Collecting…')}</span>}
      </div>
    </div>
  );
}

export function JsonView({ data, max = 600 }: { data: unknown; max?: number }) {
  return <pre className="log json" style={{ maxHeight: max }}>{JSON.stringify(data, null, 2)}</pre>;
}

/** Docker-dependent screens show this instead of being disabled. */
export function NeedDocker({ children }: { children: ReactNode }) {
  const s = useStatus();
  useT();
  if (!s) return <div className="card" style={{ padding: 16 }} aria-busy="true">{[0, 1, 2].map((i) => <span key={i} className="skel" style={{ height: 14, width: `${80 - i * 15}%` }} />)}</div>;
  if (engineUp(s)) return <>{children}</>;
  return <DockerGate s={s} />;
}
function DockerGate({ s }: { s: Status }) {
  const [busy, setBusy] = useState(false);
  // the group is already active in this process: the socket itself refuses (owner/mode changed, another socket) — re-login would not help
  if (s.engine === 'no-permission' && s.group.activeInProcess) return (
    <Card><div className="empty"><Cat mood="sad" /><h3>{t('noPerm.title')}</h3>
      <p style={{ maxWidth: 620 }}>{t('noPerm.socket')}</p><p className="small mono">{s.detail}</p>
      <div className="row"><button className="btn" onClick={() => go('troubleshooting/socket-permission')}><ShieldAlert />{tr('원인 알아보기', 'Why this happens')}</button><button className="btn" onClick={() => refreshStatus(true)}>{t('c.refresh')}</button></div>
      <Cmd cmd={`ls -l ${q(s.socketPath)}   # 보통 srw-rw---- root docker\nid -nG`} />
    </div></Card>
  );
  if (s.engine === 'no-permission') return (
    <Card><div className="empty"><Cat mood="sad" /><h3>{t('noPerm.title')}</h3>
      <p style={{ maxWidth: 620 }}>{s.group.member ? <>{t('noPerm.body')} {tr('로그아웃 후 다시 로그인하거나, DAC를', 'Log out and back in, or restart DAC with')} <code>sg docker</code>{tr('로 다시 시작하면 됩니다.', '.')}</> : t('noPerm.notMember')}</p>
      <div className="row">
        {s.group.member && <button className="btn primary" disabled={busy} onClick={async () => { setBusy(true); await post('/system/relaunch').catch(() => {}); setTimeout(() => location.reload(), 3500); }}><Power />{tr('DAC 재시작 (sg docker)', 'Restart DAC (sg docker)')}</button>}
        <button className="btn" onClick={() => go('troubleshooting/socket-permission')}><ShieldAlert />{tr('원인 알아보기', 'Why this happens')}</button>
      </div>
      <Cmd cmd={'newgrp docker   # 현재 셸에만 적용\nsg docker -c ./run.sh'} />
    </div></Card>
  );
  if (s.engine === 'stopped') return (
    <Card><div className="empty"><Cat mood="sad" /><h3>{t('stopped.title')}</h3><p className="small mono">{s.detail}</p>
      <div className="row"><button className="btn primary" onClick={() => go('install/manage')}><Server />{tr('서비스 관리', 'Manage service')}</button><button className="btn" onClick={() => refreshStatus(true)}>{t('c.refresh')}</button></div>
      <Cmd cmd="sudo systemctl start docker" /></div></Card>
  );
  return (
    <Card><div className="empty"><Cat mood="think" /><h3>{t('needDocker.title')}</h3><p>{t('needDocker.body')}</p>
      <div className="row"><button className="btn primary" onClick={() => go('install')}><Download />{t('needDocker.go')}</button><button className="btn" onClick={() => go('learn')}><BookOpen />Learning Center</button></div></div></Card>
  );
}

export function Field({ label, hint, children }: { label: ReactNode; hint?: ReactNode; children: ReactNode }) {
  return <label className="field">{label}{children}{hint && <span className="hint">{hint}</span>}</label>;
}

export function KV({ rows }: { rows: [ReactNode, ReactNode][] }) {
  return <table className="t" style={{ border: 0 }}><tbody>{rows.map(([k, v], i) => <tr key={i}><td className="muted nowrap" style={{ width: '1%', paddingLeft: 0 }}>{k}</td><td style={{ wordBreak: 'break-all' }}>{v ?? '—'}</td></tr>)}</tbody></table>;
}
