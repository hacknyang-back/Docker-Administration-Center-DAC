import { useEffect, useMemo, useState } from 'react';
import { Save, Hammer, ShieldCheck, Plus, FolderOpen, Trash2, ArrowUp, ArrowDown, Wand2 } from 'lucide-react';
import { lintDockerfile, parseDockerfile } from '../../../../packages/lint/dockerfile';
import { useApi, get, put, fmtBytes } from '../lib/api';
import { go, toast, useStatus, engineUp } from '../lib/state';
import { PageHead, Card, Tabs, Badge, Callout, Cmd, Field, Empty, Dialog, RealBadge } from '../components/ui';
import { runAction, LogBox } from '../components/actions';
import { Editor } from '../components/Editor';
import { useFile, BlockedFile, ConflictBar } from '../components/FileSync';
import { route as path_ } from '../lib/route';

const STARTER = 'FROM nginx:alpine\nCOPY index.html /usr/share/nginx/html/\nEXPOSE 80\n';

/** Pick a project folder under ~/dac-workspace (shared by Dockerfile Studio, Build, Compose). */
export function useProjects(file: string) {
  const { data, reload } = useApi<any>('/files?path=');
  const dirs = (data?.entries ?? []).filter((e: any) => e.dir && !['backups'].includes(e.name)).map((e: any) => e.name as string);
  const [has, setHas] = useState<Record<string, boolean>>({});
  useEffect(() => { dirs.forEach((d: string) => get(`/files?path=${encodeURIComponent(d + '/' + file)}`).then((r) => setHas((h) => ({ ...h, [d]: r.exists !== false }))).catch(() => {})); }, [data]);
  return { dirs, has, reload, root: data?.root as string | undefined };
}

export function ProjectPicker({ page, dir, file, starter, onCreate }: { page: string; dir?: string; file: string; starter: string; /** The starter text has been used. */ onCreate?: () => void }) {
  const { dirs, has, reload, root } = useProjects(file);
  const [name, setName] = useState('');
  return (
    <Card title="프로젝트 폴더" icon={<FolderOpen size={16} />} extra={<code className="small muted">{root}</code>}>
      <div className="col" style={{ gap: 4 }}>
        {dirs.map((d: string) => <a key={d} href={`#/${path_(page, d)}`} className={'easy-step' + (d === dir ? ' on' : '')}><FolderOpen size={15} /><span className="easy-t">{d}</span>{has[d] === true && <Badge>{file}</Badge>}</a>)}
        {!dirs.length && <p className="small muted">아직 폴더가 없습니다. 아래에서 만들거나 프로젝트 템플릿을 복사하세요.</p>}
      </div>
      <div className="row mt"><input className="input mono" style={{ flex: 1 }} placeholder="new-project" value={name} onChange={(e) => setName(e.target.value.replace(/[^\w.-]/g, ''))} />
        <button className="btn" disabled={!name} onClick={() => put('/files', { path: `${name}/${file}`, content: starter }).then(() => { onCreate?.(); reload(); go(path_(page, name)); setName(''); }).catch((e) => toast('err', e.status === 409 ? `${name}/${file} 이(가) 이미 있습니다` : e.message))}><Plus />만들기</button></div>
    </Card>
  );
}

export default function DockerfileStudio({ route }: { route: { parts: string[] } }) {
  const dir = route.parts[1];
  return (
    <div className="page">
      <PageHead page="dockerfile" learn={['dockerfile', 'build-checks', 'build-cache', 'multi-stage']} />
      {dir ? <Studio key={dir} dir={dir} /> : <div className="grid g2"><ProjectPicker page="dockerfile" file="Dockerfile" starter={STARTER} /><Card title="시작하기"><p className="small">Easy Center 10단계가 <code>easy-app</code> 예제를 만들어 줍니다. 또는 프로젝트 템플릿에서 완성된 예제를 복사할 수 있어요.</p><div className="row"><button className="btn" onClick={() => go('easy/easy-10-dockerfile')}>Easy 10단계</button><button className="btn" onClick={() => go('templates')}>프로젝트 템플릿</button></div></Card></div>}
    </div>
  );
}

function Studio({ dir }: { dir: string }) {
  const path = `${dir}/Dockerfile`;
  const f = useFile(path, STARTER);
  const { text, setText, dirty } = f;
  const { data: checks } = useApi<any[]>('/content/build-checks');
  const { data: instr } = useApi<any[]>('/content/dockerfile');
  const s = useStatus();
  const [line, setLine] = useState(1);
  const [tab, setTab] = useState<'help' | 'check' | 'visual' | 'context' | 'layers'>('help');
  const [checkOut, setCheckOut] = useState<any>(null);
  const findings = useMemo(() => (text ? lintDockerfile(text) : []), [text]);
  const parsed = useMemo(() => (text ? parseDockerfile(text) : []), [text]);
  const ruleText = (r: string) => (r === 'TooManyFindings' ? '문제가 많아 처음 200개만 표시합니다' : null) ?? checks?.find((c) => c.id === r)?.ko ?? r;
  const cur = parsed.filter((p) => p.line <= line).pop();
  const curHelp = instr?.find((i) => i.id === cur?.cmd.toUpperCase());
  const save = async () => { try { await f.save(); toast('ok', `${path} 저장`); } catch (e) { toast('err', (e as Error).message); throw e; } };
  if (f.blocked) return <><button className="btn ghost sm mb" onClick={() => go('dockerfile')}><FolderOpen />{dir}</button><BlockedFile f={f} name={path} /></>;
  if (text === null) return f.readFailed ? <Callout kind="warn">파일 확인 실패 · 다시 읽는 중</Callout> : <div className="muted">불러오는 중…</div>;
  return (
    <div className="grid g-side">
      <div className="col" style={{ gap: 12, minWidth: 0 }}>
        <div className="row">
          <button className="btn ghost sm" onClick={() => go('dockerfile')}><FolderOpen />{dir}</button><code className="small muted">{dir.startsWith('/') ? path : `~/dac-workspace/${path}`}</code>{dirty && <Badge kind="warn">저장 안 됨</Badge>}
          <span className="spacer" />
          <button className="btn" onClick={() => save().catch(() => {})} disabled={!dirty}><Save />저장</button>
          <button className="btn primary" disabled={!engineUp(s) || f.readFailed || (f.deleted && !dirty)} title={!engineUp(s) ? 'Docker가 필요합니다' : ''} onClick={async () => { if (dirty) { try { await save(); } catch { return; } } go(path_('build', dir)); }}><Hammer />빌드하러 가기</button>
        </div>
        <ConflictBar f={f} name="Dockerfile" />
        <Editor value={text} onChange={setText} lang="dockerfile" onCursor={setLine} ariaLabel="Dockerfile 편집기"
          diags={findings.map((f) => ({ line: f.line, msg: `${f.rule}: ${ruleText(f.rule)}${f.msg ? ` (${f.msg})` : ''}` }))} />
        <div className="row small muted">{parsed.length}개 지시사항 · RUN·COPY·ADD {parsed.filter((p) => ['RUN', 'COPY', 'ADD'].includes(p.cmd.toUpperCase())).length}개 · 스테이지 {Math.max(1, (parsed.at(-1)?.stage ?? 0) + 1)}개 · 검사 {findings.length ? <Badge kind="warn">{findings.length}건</Badge> : <Badge kind="ok">문제 없음</Badge>}</div>
      </div>
      <div className="col" style={{ gap: 12, minWidth: 0 }}>
        <Tabs tabs={[['help', '지시사항'], ['check', `검사 ${findings.length || ''}`], ['visual', '비주얼 빌더'], ['layers', '레이어'], ['context', '컨텍스트']]} value={tab} onChange={setTab} />
        {tab === 'help' && <Card title={cur ? <span className="mono">{cur.cmd.toUpperCase()}</span> : '지시사항'} extra={curHelp?.layer ? <Badge kind="info">파일 변경 가능</Badge> : curHelp?.id === 'FROM' ? <Badge>베이스 이미지 레이어 · 새 스테이지</Badge> : curHelp?.id === 'WORKDIR' ? <Badge>디렉터리를 새로 만들면 레이어</Badge> : <Badge>메타데이터</Badge>}>
          {curHelp ? <><p>{curHelp.ko}</p><Cmd cmd={curHelp.example} prompt={false} /></> : <p className="small muted">편집기에서 커서를 옮기면 그 줄의 지시사항 설명이 나타납니다.</p>}
          <hr /><div className="col" style={{ gap: 2 }}>{instr?.map((i) => <div key={i.id} className="row small" style={{ flexWrap: 'nowrap' }}><code style={{ width: 96, flex: 'none' }}>{i.id}</code><span className="muted ellipsis" title={i.ko}>{i.ko}</span></div>)}</div>
        </Card>}
        {tab === 'check' && <Card title="Build Checks" extra={<RealBadge />}>
          {findings.length ? findings.map((f, i) => <div key={i} className="mb small"><Badge kind="warn">{f.line}행</Badge> <b>{f.rule}</b><div className="muted">{ruleText(f.rule)}</div></div>) : <Callout kind="ok">편집기 검사에서 문제를 찾지 못했습니다.</Callout>}
          <p className="small muted">편집기 검사는 공식 규칙 21개 중 일부를 흉내 낸 것입니다. 정확한 결과는 BuildKit으로 확인하세요.</p>
          <button className="btn" disabled={!engineUp(s) || f.readFailed || (f.deleted && !dirty)} onClick={async () => { if (dirty) { try { await save(); } catch { return; } } setCheckOut({ running: true }); try { setCheckOut(await runAction('build.check', { dir }, { quiet: true })); } catch (e) { setCheckOut({ output: (e as Error).message, code: 1 }); } }}><ShieldCheck />docker build --check 실행</button>
          {checkOut && (checkOut.running ? <p className="small muted">검사 중…</p> : <><Callout kind={checkOut.code === 0 ? 'ok' : 'warn'}>{checkOut.code === 0 ? '경고 없음' : '경고/오류가 있습니다'}</Callout><LogBox text={checkOut.output} max={260} /></>)}
        </Card>}
        {tab === 'visual' && <VisualBuilder onApply={(t) => { setText(t); toast('info', '편집기에 반영했습니다. 저장을 눌러 주세요.'); }} />}
        {tab === 'layers' && <Card title="빌드 단계 미리보기" extra={<span className="small muted">선언 순서 · 실행 미확인</span>}>
          <div className="col" style={{ gap: 4 }}>{parsed.map((p, i) => { const C = p.cmd.toUpperCase(); const layer = ['RUN', 'COPY', 'ADD'].includes(C); return (
            <div key={i} className="row small" style={{ flexWrap: 'nowrap', padding: '6px 8px', borderRadius: 6, background: C === 'FROM' ? 'var(--surface-3)' : layer ? 'color-mix(in srgb, var(--dac-primary) 12%, transparent)' : 'transparent', border: '1px solid var(--border)' }}>
              <code style={{ width: 92, flex: 'none', fontWeight: 700 }}>{C}</code><code className="ellipsis" title={p.args}>{p.args}</code><span className="spacer" />{layer ? <Badge kind="info">파일 변경 가능</Badge> : C === 'FROM' ? <Badge>스테이지 {p.stage + 1}</Badge> : C === 'WORKDIR' ? <Badge>없으면 레이어</Badge> : null}</div>); })}</div>
          <p className="small muted mt">멀티스테이지에서는 필요한 단계만 빌드될 수 있습니다. ENV·CMD는 메타데이터입니다. 지시문 수와 RootFS 레이어 수는 다를 수 있습니다. 자주 바뀌는 COPY(소스)는 아래쪽에 두어야 위쪽 레이어의 캐시가 유지됩니다.</p>
        </Card>}
        {tab === 'context' && <ContextPreview dir={dir} />}
      </div>
    </div>
  );
}

function ContextPreview({ dir }: { dir: string }) {
  const { data, error } = useApi<any>(`/files/context?path=${encodeURIComponent(dir)}`);
  if (!data) return <Card title="빌드 컨텍스트">{error ? `읽지 못했습니다: ${error.message}` : '불러오는 중…'}</Card>;
  return (
    <Card title={data.ignoreFile === undefined ? '빌드 컨텍스트 (.dockerignore 적용)' : data.ignoreFile ? `빌드 컨텍스트 (${data.ignoreFile} 적용)` : '빌드 컨텍스트 (제외 규칙 파일 없음)'} extra={<span className="small">{data.included?.length ?? 0}개{data.truncated ? ' 이상' : ''} · {fmtBytes(data.includedBytes)}{data.truncated ? ' 이상' : ''}</span>}>
      {data.truncated && <Callout kind="warn">파일이 너무 많아 일부만 확인했습니다. 목록과 크기는 전체가 아닙니다.</Callout>}
      <p className="small muted">docker build 가 BuildKit에 보내는 파일입니다. 제외된 파일(<s>취소선</s>)은 COPY 할 수 없습니다.</p>
      <div className="log" style={{ maxHeight: 340 }}>{[...(data.included ?? []).map((f: any) => `  ${f.path}  (${fmtBytes(f.size)})`), ...(data.excluded ?? []).map((f: any) => `✕ ${f.path}`)].join('\n') || '(비어 있음)'}</div>
      <p className="small muted">미리보기는 단순화한 규칙입니다(! 예외 일부 지원). 최종 판단은 Docker가 합니다.</p>
    </Card>
  );
}

type Row = { cmd: string; args: string };
const PRESETS: Record<string, Row[]> = {
  'Node.js 앱': [{ cmd: 'FROM', args: 'node:22-alpine' }, { cmd: 'WORKDIR', args: '/app' }, { cmd: 'COPY', args: 'package*.json ./' }, { cmd: 'RUN', args: 'npm ci --omit=dev' }, { cmd: 'COPY', args: '. .' }, { cmd: 'EXPOSE', args: '3000' }, { cmd: 'USER', args: 'node' }, { cmd: 'CMD', args: '["node", "server.js"]' }],
  '정적 웹 (nginx)': [{ cmd: 'FROM', args: 'nginx:alpine' }, { cmd: 'COPY', args: 'site/ /usr/share/nginx/html/' }, { cmd: 'EXPOSE', args: '80' }],
  'Python 앱': [{ cmd: 'FROM', args: 'python:3.13-slim' }, { cmd: 'WORKDIR', args: '/app' }, { cmd: 'COPY', args: 'requirements.txt .' }, { cmd: 'RUN', args: 'pip install --no-cache-dir -r requirements.txt' }, { cmd: 'COPY', args: '. .' }, { cmd: 'EXPOSE', args: '8000' }, { cmd: 'CMD', args: '["python", "app.py"]' }],
};
function VisualBuilder({ onApply }: { onApply: (t: string) => void }) {
  const [rows, setRows] = useState<Row[]>(PRESETS['Node.js 앱']);
  const [confirm, setConfirm] = useState(false);
  const text = rows.map((r) => `${r.cmd} ${r.args}`).join('\n') + '\n';
  const set = (i: number, r: Partial<Row>) => setRows(rows.map((x, j) => (j === i ? { ...x, ...r } : x)));
  const move = (i: number, d: number) => { const r = [...rows]; [r[i], r[i + d]] = [r[i + d], r[i]]; setRows(r); };
  return (
    <Card title="비주얼 빌더" icon={<Wand2 size={16} />}>
      <div className="row mb">{Object.keys(PRESETS).map((p) => <button key={p} className="btn sm" onClick={() => setRows(PRESETS[p])}>{p}</button>)}</div>
      <div className="col" style={{ gap: 4 }}>{rows.map((r, i) => (
        <div key={i} className="row" style={{ flexWrap: 'nowrap', gap: 4 }}>
          <select className="input" style={{ width: 118, flex: 'none' }} value={r.cmd} onChange={(e) => set(i, { cmd: e.target.value })} aria-label="지시사항">{['FROM', 'WORKDIR', 'COPY', 'RUN', 'ENV', 'ARG', 'EXPOSE', 'USER', 'HEALTHCHECK', 'ENTRYPOINT', 'CMD', 'LABEL'].map((c) => <option key={c}>{c}</option>)}</select>
          <input className="input mono" value={r.args} onChange={(e) => set(i, { args: e.target.value })} aria-label="인자" />
          <button className="btn sm icon" aria-label="위로" disabled={!i} onClick={() => move(i, -1)}><ArrowUp /></button>
          <button className="btn sm icon" aria-label="아래로" disabled={i === rows.length - 1} onClick={() => move(i, 1)}><ArrowDown /></button>
          <button className="btn sm icon danger" aria-label="삭제" onClick={() => setRows(rows.filter((_, j) => j !== i))}><Trash2 /></button>
        </div>))}</div>
      <div className="row mt"><button className="btn sm" onClick={() => setRows([...rows, { cmd: 'RUN', args: '' }])}><Plus />줄 추가</button><span className="spacer" /><button className="btn primary sm" onClick={() => setConfirm(true)}>편집기에 반영</button></div>
      <Cmd cmd={text} prompt={false} wrap={false} />
      {confirm && <Dialog title="편집기 내용을 바꿀까요?" onClose={() => setConfirm(false)} footer={<><button className="btn" onClick={() => setConfirm(false)}>취소</button><button className="btn primary" onClick={() => { onApply(text); setConfirm(false); }}>바꾸기</button></>}><p>현재 편집기의 Dockerfile이 비주얼 빌더 내용으로 바뀝니다 (저장 전까지 파일은 그대로).</p></Dialog>}
    </Card>
  );
}

export { Field, Empty };
