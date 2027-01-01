import { closeMenu, foldForWidth } from './lib/look';
import { lazy, Suspense, useEffect, useMemo, useState, type ComponentType } from 'react';
import { BookOpen, Info, Search, Languages, RefreshCw, X, CheckCircle2, XCircle, AlertTriangle, CornerDownLeft, ArrowUpDown } from 'lucide-react';
import { useRoute, go, useStatus, refreshStatus, toastStore, paletteOpen, learnPanel, statusLost, engineUp, type Status } from './lib/state';
import { useT, setLang, L, tr } from './lib/i18n';
import { get, useApi, readFailures, fmtAgo, cname } from './lib/api';
import { DockMark, Badge, Callout, Cmd, PageSkeleton } from './components/ui';
import { ActionHost, JobDrawer } from './components/actions';
import { Boundary } from './components/Boundary';
import { loadTrouble } from './components/trouble';
import { signedOut } from './lib/session';
import { HnShell } from './lib/hn-react';
import { badgesOf, navOf, needsDocker, PAGE_IDS } from './lib/nav';
import { setWorkspace } from '../../../packages/actions/registry';

const P = (f: () => Promise<{ default: ComponentType<any> }>) => lazy(f);
const PAGES: Record<string, ComponentType<any>> = {
  dashboard: P(() => import('./pages/Dashboard')),
  install: P(() => import('./pages/Install')),
  easy: P(() => import('./pages/Easy')),
  architecture: P(() => import('./pages/Architecture')),
  containers: P(() => import('./pages/Containers')),
  images: P(() => import('./pages/Images')),
  networks: P(() => import('./pages/Networks')),
  volumes: P(() => import('./pages/Volumes')),
  registry: P(() => import('./pages/Registry')),
  dockerfile: P(() => import('./pages/DockerfileStudio')),
  build: P(() => import('./pages/Build')),
  compose: P(() => import('./pages/Compose')),
  templates: P(() => import('./pages/Templates')),
  terminal: P(() => import('./pages/Terminal')),
  monitoring: P(() => import('./pages/Monitoring')),
  troubleshooting: P(() => import('./pages/Troubleshooting')),
  engine: P(() => import('./pages/Engine')),
  learn: P(() => import('./pages/Learn')),
  history: P(() => import('./pages/HistoryPage')),
  settings: P(() => import('./pages/SettingsPage')),
  trust: P(() => import('./pages/Trust')),
  about: P(() => import('./pages/About')),
};
// the frame draws again when one of these is a new object
const MASCOT = { src: '/dock.png', alt: '' }, LOOK_PICKER = { system: true };
const BRAND = { name: 'DAC', family: 'HackNyang', href: '#/dashboard', mascot: MASCOT };

export default function App() {
  const { t, lang } = useT();
  const route = useRoute();
  const status = useStatus();
  useEffect(() => {
    loadTrouble();
    const refresh = () => { if (!document.hidden) refreshStatus(); };
    const i = setInterval(refresh, 10000);
    document.addEventListener('visibilitychange', refresh);
    return () => { clearInterval(i); document.removeEventListener('visibilitychange', refresh); };
  }, []);
  const id = PAGE_IDS.includes(route.parts[0]) ? route.parts[0] : PAGE_IDS[0], Page = PAGES[id];
  const { data: prog } = useApi<{ done: number; total: number }>('/progress/summary', 30000);
  const { data: meta } = useApi<{ version: string; workspace: string; home: string }>('/meta');
  if (meta?.workspace) setWorkspace(meta.workspace, meta.home); // for the commands shown
  useEffect(() => { document.title = `${t(`nav.${id}` as any)} · DAC`; }, [id, lang]);
  useEffect(() => { document.getElementById('hn-main')?.scrollTo(0, 0); }, [id]);

  // also after Back, the logo or the palette: the frame closes its phone menu itself only for a menu entry
  useEffect(closeMenu, [route]);
  useEffect(() => foldForWidth(document.querySelector('.hn-shell')), [lang]);

  const words = t as (key: string) => string;
  const nav = useMemo(() => navOf(words), [lang]);
  const badges = useMemo(() => badgesOf(words, prog, status?.engine), [lang, prog?.done, prog?.total, status?.engine]);
  const search = useMemo(() => ({ label: t('c.search'), shortcut: 'k', onOpen: () => { closeMenu(); paletteOpen.set(!paletteOpen.get()); } }), [lang]);

  const out = signedOut.use();
  return (<>
    <div inert={out}>
      <HnShell brand={BRAND} nav={nav} active={id} navigate={go} lang={lang} badges={badges} search={search} storagePrefix="dac" lookPicker={LOOK_PICKER}
        actions={<button className="hn-btn ghost icon" type="button" onClick={() => setLang(lang === 'ko' ? 'en' : 'ko')} aria-label={t('c.lang')} title={t('c.lang')}><Languages className="hn-i" /></button>}
        status={<><HostStrip s={status} /><span className="spacer" />{meta && <span className="ver">HackNyang DAC v{meta.version}</span>}</>}>
        <ReadNotice s={status} docker={needsDocker(id) || id === 'dashboard'} />
        <MissingPlugins s={status} page={id} />
        <Suspense fallback={<PageSkeleton />}>
          <Boundary at={[id, ...route.parts, JSON.stringify(route.query)].join('/')}><Page key={id} route={route} /></Boundary>
        </Suspense>
        <JobDrawer />
      </HnShell>
      <ActionHost />
      <LearnPanel />
      <Palette />
      <Toasts />
    </div>
    {out && <SignIn />}
  </>);
}

/** Over the app, not instead of it: unsaved Studio edits are still there after signing in again in another tab. */
function SignIn() {
  return (
    <div className="overlay signin" role="alertdialog" aria-modal="true" aria-labelledby="signin-h"><div className="dialog">
      <div className="dh"><DockMark /><h2 id="signin-h">{tr('DAC에 다시 접속하세요', 'Sign in to DAC again')}</h2></div>
      <div className="db">
        <p>{tr('이 브라우저는 접속되어 있지 않습니다. DAC를 실행한 터미널에 표시된 ', 'This browser is not signed in. Open the ')}<b>{tr('관리자 접속 주소', 'access address')}</b>{tr('를 이 브라우저에서 여세요.', ' shown in the terminal that runs DAC.')}</p>
        <p className="small muted">{tr('주소가 보이지 않으면 DAC가 실행 중인 컴퓨터(VM)의 터미널에서 다음 명령으로 다시 볼 수 있습니다. 데이터 폴더를 바꿨다면 그 폴더의 token 파일을 쓰세요.', 'If you cannot see it, run this in a terminal on the machine (VM) that runs DAC. With a custom data folder, use the token file there.')}</p>
        <Cmd cmd={`echo "${location.origin}/?token=$(cat ~/.local/share/dac/token)"`} />
        <p className="small muted">{tr('DAC를 업데이트했거나 로그아웃했거나 30일 동안 쓰지 않으면 다시 접속해야 합니다. 새 탭에서 접속하면 이 화면은 그대로 이어집니다.', 'Needed after a DAC update, after logging out, or after 30 days without use. Sign in from a new tab and this screen goes on where it was.')}</p>
      </div>
    </div></div>
  );
}

/** One place that says the screen is not up to date: failed reads (with the age of what is still shown) and a slow Engine. */
function ReadNotice({ s, docker }: { s: Status | null; docker: boolean }) {
  useT();
  // with the Engine known to be down the page already shows why, instead of its data
  const all = Object.values(readFailures.use()).filter((f) => !(s && !engineUp(s) && ['daemon_down', 'no_permission'].includes(f.code ?? '')));
  const slow = docker && s?.engine === 'unresponsive';
  const [, tick] = useState(0);
  useEffect(() => { if (!all.length) return; const i = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(i); }, [!all.length]);
  if (!all.length && !slow) return null;
  const old = all.map((f) => f.at).filter(Boolean);
  const retry = all.filter((f) => f.retry);
  return (
    <div className="read-notice"><div className="callout warn"><AlertTriangle aria-hidden="true" /><div>
      <span role="alert">
        {slow && <><b>{tr('Docker Engine이 제때 응답하지 않습니다.', 'Docker Engine is not answering in time.')}</b> {tr('중지된 것으로 확인된 것은 아닙니다.', 'It is not known to be stopped.')} </>}
        {all.length > 0 && <b>{tr('일부 정보를 새로 읽지 못했습니다.', 'Some information could not be refreshed.')} </b>}
      </span>
      {old.length > 0 && <span>{tr(`화면에 남은 값은 ${fmtAgo(Math.min(...old))}에 읽은 것입니다.`, `Values still shown were read ${fmtAgo(Math.min(...old))}.`)} </span>}
      {old.length < all.length && <span>{tr('한 번도 읽지 못한 값은 비어 있거나 —로 표시됩니다.', 'Values never read are blank or shown as —.')} </span>}
      {all[0] && <div className="small mono ellipsis" title={all.map((f) => `${f.what} · ${f.message}`).join('\n')}>{all[0].what} · {all[0].message}{all.length > 1 ? tr(` 외 ${all.length - 1}건`, ` and ${all.length - 1} more`) : ''}</div>}
    </div>{retry.length > 0 && <button className="btn sm" onClick={() => retry.forEach((f) => f.retry!())}><RefreshCw />{tr('다시 시도', 'Retry')}</button>}</div></div>
  );
}

/** Compose or Buildx is not installed: on the pages that call them, instead of an error of the docker command that does not say so. */
const USES: Record<string, string[]> = { compose: ['Compose', 'Buildx'], templates: ['Compose', 'Buildx'], easy: ['Compose', 'Buildx'], install: ['Compose', 'Buildx'], dashboard: ['Compose', 'Buildx'], dockerfile: ['Buildx'], build: ['Buildx'] };
function MissingPlugins({ s, page }: { s: Status | null; page: string }) {
  useT();
  const names = s?.missing?.names.filter((n) => USES[page]?.includes(n)) ?? [];
  if (!s?.missing || !names.length) return null;
  const what = { Compose: tr('Compose가 없으면 Compose Studio와 템플릿을 실행할 수 없습니다.', 'Without Compose, Compose Studio and the templates cannot run.'), Buildx: tr('Buildx가 없으면 Build Center에서 빌드할 수 없습니다.', 'Without Buildx, Build Center cannot build.') } as Record<string, string>;
  return <div className="page" style={{ marginBottom: 12 }}><Callout kind="warn" title={tr(`${names.join('와 ')}가 설치되어 있지 않습니다.`, `${names.join(' and ')} ${names.length > 1 ? 'are' : 'is'} not installed.`)}>{names.map((n) => what[n]).join(' ')}{' '}
    {s.missing.cmd ? <>{tr('터미널에서 다음 명령으로 설치하세요. 설치하면 이 안내는 곧 사라집니다.', 'Install with this command in a terminal. This notice goes away soon after.')}<Cmd cmd={s.missing.cmd} /></>
      : <>{tr('Docker를 설치한 방법에 맞는 설치 안내를 보세요:', 'See the instructions for the way Docker was installed:')} <a href="https://docs.docker.com/compose/install/linux/" target="_blank" rel="noreferrer">docs.docker.com ↗</a></>}</Callout></div>;
}

/** Host status strip: engine health first (colour + text), then versions as label/value pairs. */
function HostStrip({ s }: { s: Status | null }) {
  const { t } = useT();
  const refresh = <button className="btn ghost sm icon" onClick={() => refreshStatus(true)} aria-label={t('hs.refresh')} title={t('hs.refresh')}><RefreshCw /></button>;
  if (statusLost.use()) return <div className="hoststrip" role="status"><span className="hs-engine warn" title={tr('DAC 서버가 응답하지 않아 Engine 상태를 알 수 없습니다', 'The DAC server does not answer, so the Engine state is unknown')}><AlertTriangle size={15} aria-hidden="true" />{t('st.lost')}</span>{refresh}</div>;
  if (!s) return <span className="skel" style={{ width: 220, height: 26 }} aria-label={t('c.loading')} />;
  const eng = { 'not-installed': ['err', t('st.notInstalled'), 'install', XCircle], stopped: ['err', t('st.stopped'), 'install/manage', XCircle], 'no-permission': ['warn', t('st.noPerm'), 'troubleshooting/socket-permission', AlertTriangle], unresponsive: ['warn', t('st.slow'), 'troubleshooting', AlertTriangle], ok: ['ok', t('st.ok'), 'architecture/real', CheckCircle2] }[s.engine] as [string, string, string, ComponentType<any>];
  const I = eng[3];
  const grp = s.group.activeInProcess ? ['ok', t('hs.applied')] : s.group.member ? ['warn', t('hs.relogin')] : ['', t('hs.none')];
  return (
    <div className="hoststrip" role="status">
      <a className={'hs-engine ' + eng[0]} href={'#/' + eng[2]}><I size={15} aria-hidden="true" />{eng[1]}</a>
      {s.version && <a className="hs-item" href="#/install/manage"><small>{t('hs.engine')}</small><b>{s.version.Version}</b></a>}
      {s.apiVersion && <span className="hs-item"><small>{t('hs.api')}</small><b>{s.apiVersion}</b></span>}
      {s.compose && <span className="hs-item"><small>{t('hs.compose')}</small><b>{s.compose}</b></span>}
      {s.buildx && <span className="hs-item"><small>{t('hs.buildx')}</small><b>{s.buildx}</b></span>}
      {s.engine !== 'not-installed' && <a className={'hs-item' + (s.contextName !== 'default' ? ' warn' : '')} href="#/engine/context"><small>{t('hs.context')}</small><b>{s.contextName}</b></a>}
      {s.engine !== 'not-installed' && <span className={'hs-item ' + grp[0]}><small>{t('hs.group')}</small><b>{grp[1]}</b></span>}
      {refresh}
    </div>
  );
}

function Toasts() {
  const ts = toastStore.use();
  const { t } = useT();
  return <div className="toasts" aria-live="polite">{ts.map((x) => { const I = x.kind === 'ok' ? CheckCircle2 : x.kind === 'err' ? XCircle : Info; return (
    <div key={x.id} className={'toast ' + x.kind} role={x.kind === 'err' ? 'alert' : undefined}><I aria-hidden="true" /><div>{x.text}{x.cmd && <code>$ {x.cmd.split('\n')[0]}</code>}</div>
      <button className="btn ghost sm icon" onClick={() => toastStore.set((all) => all.filter((y) => y.id !== x.id))} aria-label={t('c.close')}><X /></button></div>); })}</div>;
}

/** Ctrl+K: menus, resources, commands (actions), learn modules. */
function Palette() {
  const open = paletteOpen.use();
  const { t } = useT();
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const [extra, setExtra] = useState<{ label: string; sub: string; href: string }[]>([]);
  useEffect(() => {
    if (!open) return;
    setQ(''); setSel(0);
    (async () => {
      const out: typeof extra = [];
      const [learn, cs, imgs, trouble] = await Promise.all([get('/content/learn').catch(() => []), get('/docker/containers/json?all=1').catch(() => []), get('/docker/images/json').catch(() => []), get('/content/troubleshooting').catch(() => [])]);
      learn.forEach((m: any) => out.push({ label: L(m.title), sub: 'Learning', href: 'learn/' + m.id }));
      cs.forEach((c: any) => out.push({ label: cname(c), sub: 'container · ' + c.Image, href: 'containers/' + cname(c) }));
      imgs.forEach((i: any) => (i.RepoTags ?? []).forEach((tag: string) => out.push({ label: tag, sub: 'image', href: 'images/' + encodeURIComponent(tag) })));
      trouble.forEach((x: any) => out.push({ label: L(x.title), sub: 'Troubleshooting', href: 'troubleshooting/' + x.id }));
      const { actionList } = await import('../../../packages/actions/registry');
      actionList.forEach((a) => out.push({ label: L(a.title), sub: 'command · ' + a.cli({ name: '<name>', image: '<image>', id: '<id>' }).split('\n')[0].slice(0, 60), href: 'learn/' + (a.learn?.[0] ?? 'docker-cli') }));
      setExtra(out);
    })();
  }, [open]);
  const items = useMemo(() => {
    const base = PAGE_IDS.map((id) => ({ label: t(`nav.${id}` as any), sub: t('pal.menu'), href: id }));
    const all = [...base, ...extra];
    const s = q.trim().toLowerCase();
    return (s ? all.filter((i) => (i.label + ' ' + i.sub).toLowerCase().includes(s)) : base).slice(0, 40);
  }, [q, extra, t]);
  if (!open) return null;
  const pick = (i: number) => { const it = items[i]; if (it) { go(it.href); paletteOpen.set(false); } };
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && paletteOpen.set(false)}>
      <div className="palette" role="dialog" aria-modal="true" aria-label={t('pal.label')}>
        <div className="pin"><Search aria-hidden="true" /><input autoFocus aria-label={t('pal.label')} placeholder={t('pal.placeholder')} value={q} onChange={(e) => { setQ(e.target.value); setSel(0); }}
          onKeyDown={(e) => { if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(items.length - 1, s + 1)); } else if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); } else if (e.key === 'Enter') pick(sel); else if (e.key === 'Escape') paletteOpen.set(false); }} /></div>
        <ul>{items.map((it, i) => <li key={i} className={i === sel ? 'on' : ''} onMouseEnter={() => setSel(i)} onClick={() => pick(i)}><span className="ellipsis">{it.label}</span><small className="ellipsis" style={{ maxWidth: 280 }}>{it.sub}</small></li>)}
          {!items.length && <li className="muted">{t('pal.none')}</li>}</ul>
        <div className="pfoot"><span><ArrowUpDown size={12} /> {t('pal.move')}</span><span><CornerDownLeft size={12} /> {t('pal.open')}</span><span><kbd className="hn-kbd">Esc</kbd> {t('pal.close')}</span></div>
      </div>
    </div>
  );
}

/** "이 화면에서 배우기" side panel: learn modules + official references. */
function LearnPanel() {
  const ids = learnPanel.use();
  const { t } = useT();
  const [mods, setMods] = useState<any[]>([]);
  const [refs, setRefs] = useState<any[]>([]);
  useEffect(() => { if (ids) Promise.all([get('/content/learn'), get('/content/references')]).then(([l, r]) => { setMods(l.filter((m: any) => ids.includes(m.id))); setRefs(r.filter((x: any) => l.filter((m: any) => ids.includes(m.id)).flatMap((m: any) => m.refs ?? []).includes(x.id))); }); }, [ids]);
  if (!ids) return null;
  return (
    <aside className="drawer" aria-label={t('c.learnHere')}>
      <div className="dh"><BookOpen /><b style={{ flex: 1 }}>{t('c.learnHere')}</b><button className="btn ghost icon" onClick={() => learnPanel.set(null)} aria-label={t('c.close')}><X /></button></div>
      <div className="db">
        {mods.map((m) => <a key={m.id} className="card" style={{ padding: 14, display: 'block', color: 'inherit' }} href={'#/learn/' + m.id} onClick={() => learnPanel.set(null)}>
          <div className="row"><b>{L(m.title)}</b><span className="spacer" /><Badge>{m.level}</Badge></div><div className="small muted">{L(m.oneLiner)}</div></a>)}
        {refs.length > 0 && <><h3>{t('lp.refs')}</h3>{refs.map((r) => <a key={r.id} href={r.url} target="_blank" rel="noreferrer" className="small">{L(r.title)} ↗</a>)}</>}
        <Cmd cmd="docker --help" />
      </div>
    </aside>
  );
}
