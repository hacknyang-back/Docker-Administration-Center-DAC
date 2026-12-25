// Live container logs (follow) with search, pause, timestamps, stdout/stderr colouring.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, RotateCw, Trash2 } from 'lucide-react';
import { useWs } from '../lib/api';
import { tr } from '../lib/i18n';
import { keepTail } from '../lib/logTail';
import { q as quote } from '../../../../packages/actions/registry';
import { Cmd, Card, Callout } from './ui';

/** 'lost' reconnects by itself; 'ended' (container stopped) and 'error' (Engine refused) wait for the user. */
type Conn = { k: 'live' | 'lost' | 'ended' | 'error'; text?: string };

export function LogStream({ id, compact }: { id: string; compact?: boolean }) {
  const [lines, setLines] = useState<{ s: string; d: string }[]>([]);
  const [paused, setPaused] = useState(false);
  const [q, setQ] = useState('');
  const [ts, setTs] = useState(false);
  const [tail, setTail] = useState(200);
  const buf = useRef<{ s: string; d: string }[]>([]);
  const base = `/logs/${encodeURIComponent(id)}?${ts ? 'timestamps=1&' : ''}`;
  const view = base + tail;
  const [conn, setConn] = useState<Conn>({ k: 'live' });
  const [again, setAgain] = useState({ view: '', n: 0, since: 0 }); // reconnect: only what came after the last line received
  const last = useRef(0), clock = useRef(0); // host time of the last line; host clock minus browser clock
  const reconnect = () => setAgain((a) => ({ view, n: a.n + 1, since: last.current }));
  useEffect(() => { setLines([]); buf.current = []; last.current = 0; setConn({ k: 'live' }); }, [view]);
  useEffect(() => { if (conn.k !== 'lost') return; const t = setTimeout(reconnect, 3000); return () => clearTimeout(t); }, [conn]);
  const add = (s: string, d: string) => { buf.current = keepTail([...buf.current, { s, d }]); if (!paused) setLines(buf.current); };
  useWs(base + (again.view === view && again.since ? `tail=3000&since=${again.since}&n=${again.n}` : `tail=${tail}&n=${again.n}`), (m) => {
    if (m.open) { clock.current = m.now - Date.now(); setConn({ k: 'live' }); if (buf.current.length) add('dac', tr('── 다시 연결됨 ──', '── reconnected ──')); }
    if (m.end) setConn(m.running ? { k: 'lost' } : { k: 'ended', text: m.state ?? tr('확인하지 못함', 'unknown') });
    if (m.error) setConn({ k: m.lost ? 'lost' : 'error', text: m.error });
    if (m.closed) setConn((c) => (c.k === 'live' || c.k === 'lost' ? { ...c, k: 'lost' } : c));
    if (m.d) { last.current = Math.floor((Date.now() + clock.current) / 1000); const parts = m.d.split('\n').filter((x: string, i: number, a: string[]) => x || i < a.length - 1).map((d: string) => ({ s: m.s, d })); buf.current = keepTail([...buf.current, ...parts]); if (!paused) setLines(buf.current); }
  });
  useEffect(() => { if (!paused) setLines(buf.current); }, [paused]);
  const shown = useMemo(() => (q ? lines.filter((l) => l.d.toLowerCase().includes(q.toLowerCase())) : lines), [lines, q]);
  const ref = useRef<HTMLPreElement>(null);
  useEffect(() => { if (!paused && ref.current) ref.current.scrollTop = ref.current.scrollHeight; }, [shown, paused]);
  const body = (
    <>
      <div className="row mb">
        <input className="input" style={{ maxWidth: 260 }} placeholder="로그 검색" value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="btn sm" onClick={() => setPaused(!paused)}>{paused ? <Play /> : <Pause />}{paused ? '재개' : '일시정지'}</button>
        <button className="btn sm ghost" onClick={() => { buf.current = []; setLines([]); }}><Trash2 />화면 지우기</button>
        <label className="check small"><input type="checkbox" checked={ts} onChange={(e) => setTs(e.target.checked)} />timestamps</label>
        <label className="small row" style={{ gap: 4 }}>tail<select className="input" style={{ width: 80, height: 28 }} value={tail} onChange={(e) => setTail(+e.target.value)}>{[50, 200, 1000].map((n) => <option key={n}>{n}</option>)}</select></label>
        <span className="small muted">{shown.length}줄 · <span style={{ color: '#FCA5A5' }}>■</span> stderr</span>
      </div>
      {conn.k !== 'live' && <div className="mb" role="status"><Callout kind={conn.k === 'ended' ? 'info' : conn.k === 'lost' ? 'warn' : 'err'}>
        {conn.k === 'lost' ? tr('로그 연결이 끊겼습니다. 3초 뒤 다시 연결합니다. 아래는 그때까지 받은 로그입니다.', 'The log connection was lost. Reconnecting in 3 s. Below is what arrived until then.')
          : conn.k === 'ended' ? tr(`로그가 끝났습니다 (컨테이너 상태: ${conn.text}). 컨테이너를 다시 시작했다면 다시 연결하세요.`, `The log has ended (container state: ${conn.text}). Reconnect if you started the container again.`)
            : tr('로그를 읽을 수 없습니다.', 'The log cannot be read.')}{conn.k !== 'ended' && conn.text && <span className="small mono"> {conn.text}</span>} <button className="btn sm" onClick={reconnect}><RotateCw />{tr('다시 연결', 'Reconnect')}</button></Callout></div>}
      <pre ref={ref} className="log" style={{ maxHeight: compact ? 300 : 520, minHeight: 200 }}>{shown.map((l, i) => <div key={i} className={l.s === 'err' ? 'err' : ''}>{l.d}</div>)}</pre>
      {!compact && <Cmd cmd={`docker container logs -f --tail ${tail}${ts ? ' -t' : ''} ${quote(id)}`} />}
    </>
  );
  return compact ? body : <Card title="실시간 로그" extra={<code className="small muted">GET /containers/{'{id}'}/logs?follow=1</code>}>{body}</Card>;
}
