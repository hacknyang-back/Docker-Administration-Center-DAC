import { useEffect, useMemo, useState } from 'react';
import YAML from 'yaml';
import { Save, Play, Square, RotateCw, ArrowDownToLine, ShieldCheck, Trash2, FolderOpen, Plus, FileCode2, Eye } from 'lucide-react';
import { SCENES } from '../../../../packages/visual/scenes/index';
import { useApi, cliText } from '../lib/api';
import { go, toast, useStatus, engineUp } from '../lib/state';
import { PageHead, Card, Tabs, Badge, Callout, Cmd, Field, Dialog, RealBadge, ConceptBadge, StateBadge } from '../components/ui';
import { runAction, LogBox } from '../components/actions';
import { Editor } from '../components/Editor';
import { ScenePlayer } from '../components/ScenePlayer';
import { LogStream } from '../components/LogStream';
import { ProjectPicker } from './DockerfileStudio';
import { Topology } from '../components/Topology';
import { useFile, ConflictBar } from '../components/FileSync';
import { lintCompose } from '../../../../packages/lint/compose';
import { composeLogs, projectFolder } from '../../../../packages/actions/registry';

const STARTER = 'services:\n  web:\n    image: nginx:alpine\n    ports:\n      - "127.0.0.1:8080:80"\n';
/** Route to a real Compose project found on the Engine (working_dir + config_files labels), e.g. one started from a terminal. */
export const studioRoute = (c: { project?: string; workingDir?: string; configFiles?: string }) => {
  const files = (c.configFiles ?? '').split(',').filter(Boolean);
  const dir = c.workingDir ?? files[0]?.replace(/\/[^/]*$/, '');
  return `compose/${encodeURIComponent(dir ?? '')}?project=${encodeURIComponent(c.project ?? '')}${files.length ? '&file=' + files.map(encodeURIComponent).join(',') : ''}`;
};

export default function Compose({ route }: { route: { parts: string[]; query?: Record<string, string> } }) {
  const dir = route.parts[1];
  const q = route.query ?? {};
  const imported = localStorage.getItem('dac.composeImport');
  return (
    <div className="page">
      <PageHead page="compose" learn={['compose-model', 'docker-dns', 'volumes']} />
      {dir ? <Studio key={dir + q.file} dir={dir} files={q.file?.split(',')} project={q.project} /> : <div className="grid g2">
        <ProjectPicker page="compose" file="compose.yaml" starter={imported ?? STARTER} />
        <div className="col" style={{ gap: 16 }}>
          {imported && <Callout kind="info" title="컨테이너 화면에서 가져온 설정이 있습니다">새 프로젝트를 만들면 그 설정으로 compose.yaml 이 채워집니다.<Cmd cmd={imported} prompt={false} wrap={false} /><button className="btn sm" onClick={() => { localStorage.removeItem('dac.composeImport'); location.reload(); }}>버리기</button></Callout>}
          <ProjectsRunning />
          <ScenePlayer scene={SCENES['scene-compose-up']} />
        </div>
      </div>}
    </div>
  );
}

function ProjectsRunning() {
  const { data, error } = useApi<any>('/cli/compose-ls');
  const list = Array.isArray(data?.data) ? data.data.flat() : [];
  return <Card title="이 VM의 Compose 프로젝트 (docker compose ls --all)" extra={<RealBadge />}>
    {list.length ? <table className="t" style={{ tableLayout: 'fixed' }}><tbody>{list.map((p: any) => <tr key={p.Name}>
      <td style={{ width: '22%' }}><b>{p.Name}</b><div className="small muted nowrap">{p.Status}</div></td>
      <td className="small mono"><div className="ellipsis" title={p.ConfigFiles}>{p.ConfigFiles}</div></td>
      <td style={{ width: 150, textAlign: 'right' }}><button className="btn sm" onClick={() => go(studioRoute({ project: p.Name, configFiles: p.ConfigFiles }))}>열기</button> <button className="btn sm ghost" onClick={() => go('architecture/real')}>토폴로지</button></td></tr>)}</tbody></table>
      : <p className="small muted">{data?.code ? <>프로젝트 목록을 읽지 못했습니다. <code>{cliText(data)}</code></> : error ? `프로젝트 목록을 읽지 못했습니다: ${error.message}` : data ? '실행 중인 프로젝트가 없습니다.' : '불러오는 중…'}</p>}
    <p className="small muted mt">터미널에서 <code>docker compose up</code> 한 프로젝트도 여기에 나타나고, 그 폴더의 파일을 그대로 열어 편집할 수 있습니다.</p>
  </Card>;
}

function Studio({ dir, files, project: labelProject }: { dir: string; files?: string[]; project?: string }) {
  const s = useStatus();
  const ext = dir.startsWith('/');
  const main = files?.[0] ?? `${dir}/compose.yaml`;
  const f = useFile(main, STARTER);
  const envF = useFile(`${dir}/.env`);
  const { text, setText, dirty } = f;
  const env = envF.text ?? ''; const setEnv = envF.setText;
  const shownDir = ext ? dir : `~/dac-workspace/${dir}`;
  const cdDir = projectFolder(dir); // for commands to copy: the folder may come from a container's label
  const fileName = main.split('/').pop()!;
  const [tab, setTab] = useState<'graph' | 'visual' | 'config' | 'state' | 'logs' | 'watch'>('graph');
  const [file, setFile] = useState<'compose' | 'env'>('compose');
  const [cfg, setCfg] = useState<any>(null);
  const [down, setDown] = useState(false);
  const [opts, setOpts] = useState({ build: false, wait: true, forceRecreate: false });
  const diags = useMemo(() => (text ? lintCompose(text) : []), [text]);
  const model = useMemo(() => { try { return YAML.parse(text ?? '') ?? {}; } catch { return null; } }, [text]);
  const project = labelProject || (model?.name as string) || dir.split('/').pop()!.toLowerCase().replace(/[^a-z0-9_-]/g, '');
  const target = { dir, ...(files ? { file: files } : {}), ...(labelProject ? { project: labelProject } : {}) };
  const { data: running, reload: reloadRun } = useApi<any[]>(s && engineUp(s) ? `/docker/containers/json?all=1&filters=${encodeURIComponent(JSON.stringify({ label: [`com.docker.compose.project=${project}`] }))}` : null, 4000);
  const anyDirty = dirty || envF.dirty;
  // the same project name started from another folder: this page's up/down would change those containers
  const elsewhere = [...new Set((running ?? []).map((c) => c.Labels?.['com.docker.compose.project.working_dir'] as string | undefined))].filter((d) => d && d !== dir && !d.endsWith('/' + dir));
  // stops (throws) on a disk conflict so up/config never run against a file the user has not reconciled
  const save = async () => {
    try { if (dirty) await f.save(); if (envF.dirty) await envF.save(); toast('ok', `${fileName} 저장`); }
    catch (e) { toast('err', (e as Error).message + ' — 위의 안내에서 선택하세요'); throw e; }
  };
  const act = async (id: string, extra: any = {}) => { if (anyDirty) await save(); await runAction(id, { ...target, ...extra }).catch(() => {}); setTimeout(reloadRun, 1500); };
  const validate = async () => { if (anyDirty) await save(); setCfg({ loading: true }); setTab('config'); try { setCfg(await runAction('compose.config', target, { quiet: true })); } catch (e) { setCfg({ ok: false, error: (e as Error).message }); } };
  if (text === null) return <div className="muted">불러오는 중…</div>;
  const errs = diags.filter((d) => d.severity === 'error').length;
  return (
    <>
      <div className="row mb">
        <button className="btn ghost sm" onClick={() => go('compose')}><FolderOpen />{ext ? dir.split('/').pop() : dir}</button><code className="small muted ellipsis" style={{ maxWidth: 220 }} title={main}>{ext ? main : `${shownDir}/${fileName}`}</code><Badge>프로젝트: {project}</Badge>{anyDirty && <Badge kind="warn">저장 안 됨</Badge>}
      </div>
      <div className="row mb">
        <button className="btn" disabled={!anyDirty} onClick={() => save().catch(() => {})}><Save />저장</button>
        <button className="btn" onClick={validate} disabled={!engineUp(s)}><ShieldCheck />config 검증</button>
        <button className="btn primary" disabled={!engineUp(s) || errs > 0} onClick={() => act('compose.up', opts)}><Play />up</button>
        <button className="btn" disabled={!engineUp(s)} onClick={() => act('compose.stop')}><Square />stop</button>
        <button className="btn" disabled={!engineUp(s)} onClick={() => act('compose.restart')}><RotateCw />restart</button>
        <button className="btn" disabled={!engineUp(s)} onClick={() => act('compose.pull')}><ArrowDownToLine />pull</button>
        <span className="spacer" /><button className="btn danger" disabled={!engineUp(s)} onClick={() => setDown(true)}><Trash2 />down</button>
      </div>
      <div className="grid g2" style={{ alignItems: 'start' }}>
        <div className="col" style={{ gap: 8, minWidth: 0 }}>
          {elsewhere.length > 0 && <Callout kind="warn" title={`프로젝트 ${project} 은(는) 다른 폴더에서 실행됐습니다`}><code>{elsewhere.join(', ')}</code><br />여기서 up·stop·down 하면 그 컨테이너와 볼륨이 바뀌거나 삭제됩니다. 따로 쓰려면 <code>name:</code> 을 다른 이름으로 바꾸세요.</Callout>}
          <ConflictBar f={f} name={fileName} /><ConflictBar f={envF} name=".env" />
          <div className="row"><Tabs tabs={[['compose', fileName], ['env', '.env']]} value={file} onChange={setFile} /><span className="spacer" />
            <label className="check small"><input type="checkbox" checked={opts.build} onChange={(e) => setOpts({ ...opts, build: e.target.checked })} />--build</label>
            <label className="check small"><input type="checkbox" checked={opts.wait} onChange={(e) => setOpts({ ...opts, wait: e.target.checked })} />--wait</label>
            <label className="check small"><input type="checkbox" checked={opts.forceRecreate} onChange={(e) => setOpts({ ...opts, forceRecreate: e.target.checked })} />--force-recreate</label></div>
          {file === 'compose' ? <Editor value={text} onChange={setText} lang="yaml" diags={diags} height={520} ariaLabel={`${fileName} 편집기`} />
            : <><Editor value={env} onChange={setEnv} lang="text" height={520} ariaLabel=".env 편집기" /><p className="small muted">.env 의 값은 compose.yaml 의 ${'{VAR}'} 에 들어갑니다. 비밀 값은 Git에 올리지 마세요.</p></>}
          <div className="row small muted">{errs ? <Badge kind="err">YAML 오류 {errs}</Badge> : <Badge kind="ok">YAML 문법 OK</Badge>} 경고 {diags.length - errs} · 서비스 {Object.keys(model?.services ?? {}).length}</div>
        </div>
        <div className="col" style={{ gap: 12, minWidth: 0 }}>
          <Tabs tabs={[['graph', '구성도'], ['state', `실행 상태 ${running?.length ?? ''}`], ['config', 'config'], ['visual', '서비스 추가'], ['logs', '로그'], ['watch', 'Watch']]} value={tab} onChange={setTab} />
          {tab === 'graph' && <><Topology project={project} />
            {model ? <ComposeGraph model={model} running={running} /> : <Callout kind="err">YAML을 해석할 수 없어 선언 구성도를 그릴 수 없습니다.</Callout>}</>}
          {tab === 'state' && <StateTab running={running} model={model} cfg={cfg} onValidate={validate} />}
          {tab === 'config' && <Card title="docker compose config (최종 모델)" extra={<RealBadge />}>
            {!cfg ? <button className="btn" onClick={validate}><ShieldCheck />검증 실행</button> : cfg.loading ? <span className="small muted">검증 중…</span>
              : cfg.ok ? <><Callout kind="ok">유효합니다. 보간·병합이 적용된 최종 결과입니다.</Callout>{cfg.warnings && <Callout kind="warn">{cfg.warnings}</Callout>}<Cmd cmd={YAML.stringify(cfg.model)} prompt={false} wrap={false} /></>
              : <><Callout kind="err" title="검증 실패"><code className="small" style={{ whiteSpace: 'pre-wrap' }}>{cfg.error}</code></Callout><Cmd cmd={`cd ${cdDir} && docker compose config`} /></>}
          </Card>}
          {tab === 'visual' && <AddService text={text} onChange={setText} />}
          {tab === 'logs' && <Card title="서비스 로그">{running?.length ? <><div className="row mb">{running.map((c) => <a key={c.Id} className="btn sm" href={`#/containers/${c.Names[0].slice(1)}/logs`}>{c.Labels['com.docker.compose.service']}</a>)}</div><LogStream id={running[0].Names[0].slice(1)} compact /></> : <p className="small muted">{running ? '실행 중인 서비스가 없습니다.' : '컨테이너 상태를 읽지 못했습니다.'}</p>}<Cmd cmd={composeLogs(project)} /></Card>}
          {tab === 'watch' && <Card title="Compose Watch (개발 루프)" extra={<ConceptBadge />}>
            <p className="small"><code>build:</code>가 있는 서비스에 <code>develop.watch</code> 규칙을 넣으면 소스를 저장할 때마다 컨테이너로 동기화(sync)하거나 다시 빌드(rebuild)합니다.</p>
            <Cmd cmd={'services:\n  app:\n    build: .\n    develop:\n      watch:\n        - action: sync\n          path: ./src\n          target: /app/src\n        - action: rebuild\n          path: package.json'} prompt={false} wrap={false} />
            <Cmd cmd={`cd ${cdDir}\ndocker compose watch        # 동기화 로그만 분리해서 보기\ndocker compose up --watch    # 앱 로그와 함께`} />
            <p className="small muted">watch는 계속 실행되는 명령이라 호스트 터미널에서 실행하세요. 프로젝트 템플릿의 Node.js/Python 예제에 규칙이 들어 있습니다.</p>
          </Card>}
        </div>
      </div>
      {down && <DownDialog target={target} onClose={() => { setDown(false); setTimeout(reloadRun, 1500); }} />}
    </>
  );
}

function DownDialog({ target, onClose }: { target: Record<string, unknown>; onClose: () => void }) {
  const [vol, setVol] = useState(false);
  return (
    <Dialog title="docker compose down" onClose={onClose} footer={<><button className="btn" onClick={onClose}>취소</button><button className="btn danger solid" onClick={() => runAction('compose.down', { ...target, volumes: vol }, { drawer: true }).then(onClose).catch(() => {})}>down{vol ? ' --volumes' : ''}</button></>}>
      <table className="t"><thead><tr><th /><th>컨테이너</th><th>네트워크</th><th>볼륨(데이터)</th></tr></thead><tbody>
        <tr><td><code>stop</code></td><td>중지(남음)</td><td>남음</td><td className="ok-c">보존</td></tr>
        <tr><td><code>down</code></td><td>삭제</td><td>삭제</td><td className="ok-c">보존</td></tr>
        <tr><td><code>down --volumes</code></td><td>삭제</td><td>삭제</td><td style={{ color: 'var(--err)' }}><b>삭제</b></td></tr></tbody></table>
      <label className="check mt"><input type="checkbox" checked={vol} onChange={(e) => setVol(e.target.checked)} />--volumes: Named Volume 데이터까지 삭제 (DB 데이터 사라짐)</label>
    </Dialog>
  );
}

/** Mount type as Compose reads it: short syntax "src:dst" (path → bind, name → volume), a lone "dst" is an anonymous volume; long syntax has `type`. */
const mountOf = (m: any): [string, string] => {
  if (typeof m !== 'string') { const t = m.type ?? 'volume'; return [t, m.source ?? (t === 'volume' ? '(익명) ' : '') + (m.target ?? '')]; }
  if (!m.includes(':')) return ['volume', `(익명) ${m}`];
  const src = m.split(':')[0]; return [/^[./~$]/.test(src) ? 'bind' : 'volume', src];
};

/** Declared services/networks/volumes drawn from YAML, coloured by live state. */
function ComposeGraph({ model, running }: { model: any; running: any[] | null }) {
  const svcs = Object.entries<any>(model.services ?? {});
  const nets = [...new Set(['default', ...Object.keys(model.networks ?? {})])].filter((n) => n !== 'default' || svcs.some(([, v]) => !v?.networks));
  const vols = Object.keys(model.volumes ?? {});
  const W = Math.max(520, Math.max(svcs.length, nets.length) * 175 + 20); const colX = (i: number, n: number) => W / 2 + (i - (n - 1) / 2) * 175;
  const st = (name: string) => running?.find((c) => c.Labels?.['com.docker.compose.service'] === name);
  const sy = 150; const maxVol = Math.max(0, ...svcs.map(([, v]) => (v?.volumes ?? []).length));
  const H = sy + 100 + maxVol * 18;
  return (
    <Card title="선언 구성도 (YAML 기준)" extra={<span className="row"><Badge>선언</Badge></span>}>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%' }} role="img" aria-label="Compose 구성도">
        <defs><marker id="dep" markerWidth="7" markerHeight="7" refX="5" refY="3.5" orient="auto"><path d="M0,0 L7,3.5 L0,7 z" fill="var(--dg-slate)" /></marker></defs>
        {nets.map((n, i) => <g key={n}><rect x={colX(i, nets.length) - 75} y={14} width={150} height={34} rx={17} fill="var(--dg-amber-bg)" stroke="var(--dg-amber)" /><text x={colX(i, nets.length)} y={36} textAnchor="middle" style={{ fontSize: 13.5, fontWeight: 650, fill: 'var(--text)' }}>net: {n}{model.networks?.[n]?.internal ? ' 🔒' : ''}</text></g>)}
        {svcs.map(([name, v], i) => {
          const x = colX(i, svcs.length); const c = st(name); const up = c?.State === 'running';
          const myNets = v?.networks ? (Array.isArray(v.networks) ? v.networks : Object.keys(v.networks)) : ['default'];
          const deps = v?.depends_on ? (Array.isArray(v.depends_on) ? v.depends_on : Object.keys(v.depends_on)) : [];
          const ports = (v?.ports ?? []).map((p: any) => (typeof p === 'object' ? `${p.published}→${p.target}` : String(p).split(':').slice(-2).join('→')));
          return <g key={name}>
            {myNets.map((n: string) => nets.includes(n) && <line key={n} x1={x} y1={sy - 43} x2={colX(nets.indexOf(n), nets.length)} y2={48} stroke="var(--dg-amber)" strokeDasharray="4 3" />)}
            {deps.map((d: string) => { const j = svcs.findIndex(([k]) => k === d); const x2 = colX(j, svcs.length); return j >= 0 && <path key={d} d={`M${x + (x2 > x ? 30 : -30)} ${sy + 43} C ${x} ${sy + 80}, ${x2} ${sy + 80}, ${x2 + (x2 > x ? -30 : 30)} ${sy + 45}`} fill="none" stroke="var(--dg-slate)" strokeWidth={1.5} markerEnd="url(#dep)" />; })}
            <rect x={x - 76} y={sy - 43} width={152} height={86} rx={12} fill={up ? 'var(--dg-green-bg)' : c ? 'var(--dg-red-bg)' : 'var(--dg-gray-bg)'} stroke={up ? 'var(--dg-green)' : c ? 'var(--dg-red)' : 'var(--dg-line)'} strokeWidth={2} />
            <text x={x} y={sy - 20} textAnchor="middle" style={{ fontSize: 15, fontWeight: 700, fill: 'var(--text)' }}>{name}</text>
            <text x={x} y={sy - 2} textAnchor="middle" style={{ fontSize: 11.5, fill: 'var(--text-2)', fontFamily: 'var(--mono)' }}>{String(v?.image ?? (v?.build ? 'build: ' + (typeof v.build === 'string' ? v.build : v.build.context ?? '.') : '')).slice(0, 19)}</text>
            <text x={x} y={sy + 16} textAnchor="middle" style={{ fontSize: 11.5, fontWeight: 600, fill: up ? 'var(--dg-green-tx)' : c ? 'var(--dg-red-tx)' : 'var(--dg-slate)' }}>{c ? c.State + (/\((\w+)\)/.exec(c.Status)?.[0] ?? '') : running ? '미실행' : '상태 확인 못 함'}</text>
            {ports.length > 0 && <text x={x} y={sy + 33} textAnchor="middle" style={{ fontSize: 11.5, fill: 'var(--accent-text)', fontFamily: 'var(--mono)' }}>:{ports.join(' ')}</text>}
            {(v?.volumes ?? []).map((m: any, k: number) => { const [type, text] = mountOf(m); return <text key={k} x={x} y={sy + 100 + k * 18} textAnchor="middle" style={{ fontSize: 11.5, fill: type === 'volume' ? 'var(--dg-violet-tx)' : 'var(--text-2)', fontFamily: 'var(--mono)' }}>{type === 'bind' ? '▸ ' : type === 'volume' ? '◆ ' : '○ '}{text.slice(0, 22)}</text>; })}
          </g>;
        })}
      </svg>
      <p className="small muted">곡선 화살표 = depends_on · ◆ volume (named/익명) · ▸ bind mount · ○ tmpfs 등 · 테두리 색 = 실제 상태 (초록 실행 · 빨강 중지 · 회색 미생성) · 🔒 internal</p>
    </Card>
  );
}

function StateTab({ running, model, cfg, onValidate }: { running: any[] | null; model: any; cfg: any; onValidate: () => void }) {
  const declared = Object.keys(model?.services ?? {});
  if (!running) return <Card title="선언 vs 실행 중"><p className="small muted">컨테이너 상태를 읽지 못해 비교할 수 없습니다.</p></Card>;
  return (
    <Card title="선언 vs 실행 중" extra={<RealBadge />}>
      <table className="t"><thead><tr><th>서비스</th><th>컨테이너</th><th>상태</th><th>설정 해시</th></tr></thead><tbody>
        {declared.map((name) => {
          const cs = running.filter((c) => c.Labels?.['com.docker.compose.service'] === name);
          const want = cfg?.hashes?.[name];
          if (!cs.length) return <tr key={name}><td><b>{name}</b></td><td className="small muted">없음</td><td><Badge>미생성</Badge></td><td className="small muted">up 하면 생성</td></tr>;
          return cs.map((c) => { const have = c.Labels['com.docker.compose.config-hash']; return <tr key={c.Id}><td><b>{name}</b></td><td className="mono small">{c.Names[0].slice(1)}</td><td><StateBadge state={c.State} /></td>
            <td className="small">{!want ? <span className="muted">{have?.slice(0, 8)}</span> : want === have ? <Badge kind="ok">일치 — 유지</Badge> : <Badge kind="warn">변경됨 → up 시 재생성</Badge>}</td></tr>; });
        })}
        {running.filter((c) => !declared.includes(c.Labels?.['com.docker.compose.service'])).map((c) => <tr key={c.Id}><td className="muted">{c.Labels?.['com.docker.compose.service']}</td><td className="mono small">{c.Names[0].slice(1)}</td><td><StateBadge state={c.State} /></td><td><Badge kind="warn">orphan (--remove-orphans)</Badge></td></tr>)}
      </tbody></table>
      {!cfg?.hashes && <button className="btn sm mt" onClick={onValidate}><Eye />config 해시 비교 (docker compose config --hash)</button>}
      <p className="small muted mt">Compose는 서비스 설정의 해시를 컨테이너 라벨 <code>com.docker.compose.config-hash</code>에 저장하고, up 할 때 비교해 바뀐 서비스만 다시 만듭니다.</p>
    </Card>
  );
}

/** Adds a service with the yaml Document API so existing comments/order are kept. */
function AddService({ text, onChange }: { text: string; onChange: (t: string) => void }) {
  const [a, setA] = useState({ name: 'db', image: 'redis:7-alpine', ports: '', env: '', volume: '', depends: '', healthy: true, restart: 'unless-stopped', health: '' });
  const set = (k: string, v: unknown) => setA({ ...a, [k]: v });
  const apply = () => {
    const doc = YAML.parseDocument(text || 'services: {}\n');
    if (doc.errors.length) { toast('err', 'YAML 오류를 먼저 고쳐 주세요'); return; }
    const svc: any = { image: a.image };
    if (a.ports) svc.ports = a.ports.split(',').map((p) => p.trim());
    if (a.env) svc.environment = Object.fromEntries(a.env.split('\n').filter((l) => l.includes('=')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
    if (a.volume) svc.volumes = [a.volume];
    if (a.depends) svc.depends_on = a.healthy ? { [a.depends]: { condition: 'service_healthy' } } : [a.depends];
    if (a.health) svc.healthcheck = { test: ['CMD-SHELL', a.health], interval: '5s', retries: 5 };
    if (a.restart !== 'no') svc.restart = a.restart;
    doc.setIn(['services', a.name], doc.createNode(svc));
    const named = a.volume.split(':')[0];
    if (named && !/^[./~]/.test(named) && !doc.hasIn(['volumes', named])) doc.setIn(['volumes', named], null);
    onChange(doc.toString());
    toast('info', `서비스 ${a.name} 추가 — 저장을 눌러 주세요`);
  };
  return (
    <Card title="서비스 추가 (비주얼)" icon={<Plus size={16} />}>
      <div className="row mb">{[['db', 'redis:7-alpine', 'redis-cli ping'], ['postgres', 'postgres:16', 'pg_isready -U postgres'], ['web', 'nginx:alpine', '']].map(([n, i, h]) => <button key={n} className="btn sm" onClick={() => setA({ ...a, name: n, image: i, health: h, env: n === 'postgres' ? 'POSTGRES_PASSWORD=${DB_PASSWORD:-example}' : '' })}>{i}</button>)}</div>
      <div className="form-grid">
        <Field label="서비스 이름" hint="다른 서비스가 이 이름(DNS)으로 접속합니다"><input className="input mono" value={a.name} onChange={(e) => set('name', e.target.value.replace(/[^\w-]/g, ''))} /></Field>
        <Field label="이미지"><input className="input mono" value={a.image} onChange={(e) => set('image', e.target.value)} /></Field>
        <Field label="포트" hint="127.0.0.1:5432:5432 (쉼표로 여러 개)"><input className="input mono" value={a.ports} onChange={(e) => set('ports', e.target.value)} /></Field>
        <Field label="볼륨" hint="data:/data"><input className="input mono" value={a.volume} onChange={(e) => set('volume', e.target.value)} /></Field>
        <Field label="환경 변수" hint="KEY=VALUE 줄마다 · 비밀은 ${VAR} 로 .env 에"><textarea className="input mono" rows={2} value={a.env} onChange={(e) => set('env', e.target.value)} /></Field>
        <Field label="healthcheck 명령"><input className="input mono" value={a.health} onChange={(e) => set('health', e.target.value)} /></Field>
        <Field label="depends_on"><input className="input mono" value={a.depends} onChange={(e) => set('depends', e.target.value)} placeholder="db" /></Field>
        <Field label="restart"><select className="input" value={a.restart} onChange={(e) => set('restart', e.target.value)}>{['no', 'always', 'on-failure', 'unless-stopped'].map((r) => <option key={r}>{r}</option>)}</select></Field>
        <label className="check"><input type="checkbox" checked={a.healthy} onChange={(e) => set('healthy', e.target.checked)} />condition: service_healthy</label>
      </div>
      <div className="row mt"><button className="btn primary" disabled={!a.name || !a.image} onClick={apply}><Plus />YAML에 추가</button><span className="small muted">주석과 기존 순서는 유지됩니다.</span></div>
      <p className="small muted">anchor·확장 필드처럼 폼으로 표현할 수 없는 구조는 편집기에서 직접 다루세요 (폼이 덮어쓰지 않습니다).</p>
    </Card>
  );
}

export { FileCode2, LogBox };
