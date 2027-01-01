// Editor ↔ disk sync for Studio files. The file may also be edited outside DAC (vi, git, another tab):
// clean editor → silently follow the disk; dirty editor → show a conflict bar, never overwrite without the user's choice.
import { useCallback, useEffect, useRef, useState } from 'react';
import { lineDiff } from '../../../../packages/lint/diff';
import { fmtBytes, http, put, ApiError } from '../lib/api';
import { diskOf, stampOf, type Blocked, type Disk } from '../lib/disk';
import { tr } from '../lib/i18n';
import { toast } from '../lib/state';
import { Callout } from './ui';

export function useFile(path: string, starter = '') {
  const [text, setText] = useState<string | null>(null);
  const [saved, setSaved] = useState('');
  const [exists, setExists] = useState(false);
  const [external, setExternal] = useState<Disk | null>(null);
  const [blocked, setBlocked] = useState<{ why: Blocked; size?: number } | null>(null); // there is a file, but its content cannot be shown: `text` stays null
  const base = useRef<string | null>(null); // hash of the disk copy the editor is based on
  const seen = useRef<string | null>(null); // what was last read, null = nothing yet
  const revision = useRef(0), saving = useRef(false);
  const opened = useRef(false);
  const [readFailed, setReadFailed] = useState(false);
  const st = useRef({ text, saved }); st.current = { text, saved };
  const read = (hash?: string) => http('GET', `/files?path=${encodeURIComponent(path)}`, undefined, hash);
  const adopt = (d: Disk) => {
    base.current = d.hash; seen.current = stampOf(d); setExists(d.exists); setExternal(null); setBlocked(d.blocked ? { why: d.blocked, size: d.size } : null);
    if (d.exists) opened.current = true;
    setText(d.blocked ? null : d.exists ? d.content : opened.current ? '' : starter); setSaved(d.exists ? d.content : '');
  };
  useEffect(() => {
    let alive = true, pending = false, initial = true;
    const refresh = async () => {
      if (pending || saving.current || document.hidden) return;
      pending = true;
      const generation = revision.current;
      try {
        const response = await read(initial ? undefined : base.current ?? undefined);
        if (!alive || generation !== revision.current) return;
        setReadFailed(false);
        if (response.unchanged) { setExternal(null); return; }
        const d = diskOf(response);
        if (initial) { initial = false; adopt(d); return; }
        if (stampOf(d) === seen.current) { setExternal(null); return; }
        const { text: cur, saved: sv } = st.current;
        if (cur === null || cur === sv || (!d.blocked && cur === d.content)) {
          adopt(d);
          toast('info', path.split('/').pop() + tr(': 외부 변경을 불러왔습니다', ': reloaded from disk'));
        } else setExternal(d);
      } catch (e) {
        if (alive && generation === revision.current) setReadFailed(true);
      } finally { pending = false; }
    };
    refresh();
    const t = setInterval(refresh, 1500);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('focus', refresh);
    return () => { alive = false; clearInterval(t); window.removeEventListener('focus', refresh); document.removeEventListener('visibilitychange', refresh); };
  }, [path]);
  /** Throws on conflict (caller should stop, e.g. not run `compose up` on a stale file). */
  const save = useCallback(async (overwrite = false) => {
    if (st.current.text === null) throw new Error(tr('불러오지 못한 파일은 저장할 수 없습니다', 'A file that was not loaded cannot be saved'));
    if (saving.current) throw new Error(tr('저장 중', 'Saving'));
    const content = st.current.text;
    saving.current = true;
    revision.current++;
    try {
      // Even a chosen replacement is conditional on the disk version actually shown.
      const r = await put('/files', { path, content, base: overwrite && external ? external.hash : base.current });
      base.current = r.hash; seen.current = `#${r.hash}`; opened.current = true; setSaved(content); setExists(true); setExternal(null);
      if (st.current.text !== content) throw new Error(tr('저장 중 편집한 내용이 남았습니다', 'New edits remain unsaved'));
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) { setExternal(diskOf(await read())); }
      throw e;
    } finally { saving.current = false; }
  }, [path, external]);
  return { text, setText, saved, readFailed, deleted: opened.current && !exists, dirty: text !== null && text !== saved, exists, external, blocked, save, loadDisk: () => external && adopt(external) };
}

/** In place of the editor. Never an empty one: saving that would destroy the file. */
export function BlockedFile({ f, name }: { f: ReturnType<typeof useFile>; name: string }) {
  if (!f.blocked) return null;
  const { why, size } = f.blocked, n = size === undefined ? '' : ` (${fmtBytes(size)})`;
  return <Callout kind="warn" title={why === 'large' ? tr(`${name}: 너무 커서 표시할 수 없습니다${n}`, `${name} is too large to show${n}`) : why === 'dir' ? tr(`${name}: 파일이 아니라 폴더입니다`, `${name} is a folder, not a file`)
    : why === 'binary' ? tr(`${name}: 텍스트 파일이 아닙니다${n}`, `${name} is not a text file${n}`) : tr(`${name}: 내용을 읽지 못했습니다`, `${name} could not be read`)}>
    <span className="small">{tr('파일은 그대로 있습니다. 여기서는 편집·저장·실행할 수 없으니 터미널에서 확인하세요.', 'The file is untouched. It cannot be edited, saved or run from here: look at it in a terminal.')}</span></Callout>;
}

export function ConflictBar({ f, name }: { f: ReturnType<typeof useFile>; name: string }) {
  const [show, setShow] = useState(false);
  if (!f.external) return f.readFailed ? <Callout kind="warn">{name} · {tr('디스크 확인 실패 · 다시 읽는 중', 'Disk read failed · retrying')}</Callout> :
    f.deleted ? <Callout kind="warn">{name} · {tr('디스크에서 삭제됨', 'Deleted on disk')}</Callout> : null;
  const d = f.external;
  return (
    <Callout kind="warn" title={`${name}이(가) DAC 밖에서 ${d.exists ? '변경' : '삭제'}되었습니다`}>
      <p className="small">편집기에 저장하지 않은 내용이 있어 자동으로 불러오지 않았습니다. 그대로 저장하면 바깥의 변경을 덮어씁니다.</p>
      <div className="row">
        <button className="btn sm" onClick={f.loadDisk}>디스크 내용 불러오기 (내 편집 버림)</button>
        <button className="btn sm danger" disabled={!!d.blocked} onClick={() => f.save(true).then(() => toast('ok', `${name} 덮어씀`)).catch((e) => toast('err', (e as Error).message))}>내 내용으로 덮어쓰기</button>
        {d.exists && !d.blocked && <button className="btn sm ghost" onClick={() => setShow(!show)}>{show ? '차이 숨기기' : '차이 보기 (디스크 → 편집기)'}</button>}
      </div>
      {d.blocked && <p className="small">{tr('바깥의 파일은 너무 크거나 텍스트가 아니어서 차이를 보여줄 수 없습니다.', 'The file outside is too large or not text, so the difference cannot be shown.')}</p>}
      {show && !d.blocked && <pre className="log small mt" style={{ maxHeight: 260 }}>{lineDiff(d.content, f.text ?? '').filter((l) => l.op !== ' ').map((l, i) => <div key={i} style={{ color: l.op === '+' ? 'var(--ok)' : 'var(--err)' }}>{l.op} {l.text}</div>)}</pre>}
    </Callout>
  );
}
