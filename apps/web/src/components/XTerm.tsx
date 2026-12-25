// Interactive container shell: xterm.js ↔ WebSocket ↔ hijacked exec (Tty) session.
import { useEffect, useRef, useState } from 'react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import '@xterm/xterm/css/xterm.css';
import { openWs } from '../lib/api';
import { Cmd } from './ui';
import { q } from '../../../../packages/actions/registry';

export function XTerm({ id, shell = 'auto' }: { id: string; shell?: 'auto' | 'bash' | 'sh' }) {
  const box = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<'connecting' | 'open' | 'closed'>('connecting');
  const [nonce, setNonce] = useState(0);
  useEffect(() => {
    const term = new Terminal({ fontFamily: 'JetBrains Mono, monospace', fontSize: 13.5, cursorBlink: true, theme: { background: '#050C16', foreground: '#D7E6F5', cursor: '#DDFBF5' } });
    const fit = new FitAddon(); term.loadAddon(fit);
    term.open(box.current!); fit.fit();
    const ws = openWs(`/exec/${encodeURIComponent(id)}?shell=${shell}&cols=${term.cols}&rows=${term.rows}`);
    ws.binaryType = 'arraybuffer';
    ws.onopen = () => { setState('open'); term.focus(); ws.send(`\x00resize:${term.cols}x${term.rows}`); };
    ws.onmessage = (e) => { if (typeof e.data === 'string') { if (!e.data.startsWith('{"exit"')) term.write(e.data); return; } term.write(new Uint8Array(e.data)); };
    ws.onclose = () => { setState('closed'); term.write('\r\n\x1b[90m[세션 종료]\x1b[0m\r\n'); };
    const d = term.onData((s) => ws.readyState === 1 && ws.send(s));
    const ro = new ResizeObserver(() => { fit.fit(); if (ws.readyState === 1) ws.send(`\x00resize:${term.cols}x${term.rows}`); });
    ro.observe(box.current!);
    return () => { d.dispose(); ro.disconnect(); ws.close(); term.dispose(); };
  }, [id, shell, nonce]);
  return (
    <div className="col">
      <div className="row small"><span className={'dot ' + (state === 'open' ? 'ok' : state === 'connecting' ? 'run' : 'err')} />{{ connecting: '연결 중…', open: '연결됨 — bash가 있으면 bash, 없으면 sh', closed: '종료됨' }[state]}<span className="spacer" />{state === 'closed' && <button className="btn sm" onClick={() => setNonce(nonce + 1)}>다시 연결</button>}</div>
      <div className="xterm-box" data-hn-keys="own">{/* Ctrl+K belongs to the shell here */}<div ref={box} style={{ height: '100%' }} /></div>
      <Cmd cmd={`docker container exec -it ${q(id)} sh`} />
      <p className="small muted">exit 를 입력하면 셸만 종료되고 컨테이너는 계속 실행됩니다. (attach와 달리 exec는 새 프로세스를 띄웁니다.)</p>
    </div>
  );
}
