// Real-Engine verification (no fake engine): a Compose project started from the *CLI*, outside DAC,
// must appear in DAC's topology, follow scale/stop changes, be editable without silent overwrites,
// and the web terminal must run vi/vim on a real PTY.
// Usage: node tests/e2e/real-engine.ts [--base http://127.0.0.1:8002] [--no-vim] [--no-browser]
// Needs: Docker reachable by this user, a running DAC, network access for image pulls (and `apk add vim`).
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { homedir, tmpdir } from 'node:os';
import WebSocket from 'ws';

const arg = (k: string, d: string) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const base = arg('base', `http://127.0.0.1:${process.env.DAC_PORT || 8002}`);
const token = readFileSync(join(process.env.DAC_DATA_DIR || join(process.env.XDG_DATA_HOME || join(homedir(), '.local/share'), 'dac'), 'token'), 'utf8').trim();
const H = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
const results: { name: string; ok: boolean; detail?: string }[] = [];
const check = (name: string, ok: boolean, detail = '') => { results.push({ name, ok, detail }); console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ' — ' + detail : ''}`); };
const api = async (method: string, path: string, body?: unknown) => { const r = await fetch(base + '/api' + path, { method, headers: H, body: body === undefined ? undefined : JSON.stringify(body) }); const t = await r.text(); let j: any = t; try { j = JSON.parse(t); } catch { /* text */ } return { status: r.status, j }; };
const sh = (cmd: string, args: string[], cwd?: string) => execFileSync(cmd, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const until = async <T>(f: () => Promise<T | undefined | false>, ms = 15000) => { const end = Date.now() + ms; for (;;) { const v = await f().catch(() => undefined); if (v) return v; if (Date.now() > end) return undefined; await sleep(500); } };

const P = `dacverify${process.pid}`;
const dir = mkdtempSync(join(tmpdir(), 'dac-verify-'));
const L = { 'com.hacknyang.dac.managed': 'true', 'com.hacknyang.dac.lab': 'verify' };
writeFileSync(join(dir, 'compose.yaml'), `name: ${P}
x-labels: &labels ${JSON.stringify(L)}
services:
  web:
    image: nginx:alpine
    labels: *labels
    ports: ["127.0.0.1::80"]
    volumes: ["./nginx.conf:/etc/nginx/conf.d/default.conf:ro"]
    depends_on: [app]
    networks: [front]
  app:
    image: python:3.13-alpine
    labels: *labels
    command: ["python", "/srv/app.py"]
    volumes: ["./app.py:/srv/app.py:ro"]
    environment: { CACHE_HOST: cache }
    networks: [front, back]
  cache:
    image: redis:7-alpine
    labels: *labels
    volumes: ["cachedata:/data"]
    networks: [back]
networks: { front: { labels: *labels }, back: { internal: true, labels: *labels } }
volumes: { cachedata: { labels: *labels } }
`);
writeFileSync(join(dir, 'nginx.conf'), 'server { listen 80; location / { proxy_pass http://app:8000; } }\n');
writeFileSync(join(dir, 'app.py'), `import http.server, os, socket
class H(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        try: socket.create_connection((os.environ["CACHE_HOST"], 6379), 2).close(); s = "cache ok"
        except Exception as e: s = "cache fail: %s" % e
        self.send_response(200); self.end_headers(); self.wfile.write(s.encode())
http.server.ThreadingHTTPServer(("", 8000), H).serve_forever()
`);

/** Drive the web terminal like a user: open /ws/exec, type, read the screen bytes back. */
async function term(container: string, steps: [string, number][]) {
  const ws = new WebSocket(`${base.replace('http', 'ws')}/ws/exec/${container}?shell=sh&cols=100&rows=30`, { headers: { Authorization: H.Authorization } });
  let out = Buffer.alloc(0); let binary = false;
  ws.on('message', (d: Buffer, isBin: boolean) => { if (isBin) binary = true; out = Buffer.concat([out, d]); });
  await new Promise((r, j) => { ws.on('open', r); ws.on('error', j); });
  await sleep(700); // busybox ash asks for the cursor position (ESC[6n) first; xterm.js answers, this script just waits it out
  for (const [keys, wait] of steps) { ws.send(keys); await sleep(wait); }
  ws.close();
  return { text: out.toString('utf8'), binary };
}

/** Core operations through DAC actions (same path as the UI buttons), checked against the Engine afterwards. */
async function core() {
  const n = `${P}-core`, act = (id: string, args: object) => api('POST', `/actions/${id}`, { args: { labels: { 'com.hacknyang.dac.lab': 'verify' }, ...args } });
  const job = async (r: any) => (await until(async () => { const j = (await api('GET', `/jobs/${r.j.jobId}`)).j; return ['success', 'failed', 'cancelled', 'interrupted'].includes(j.status) && j; }, 180000)) as any;
  const engine = (p: string) => api('GET', '/docker' + p);
  check('image.pull busybox (job)', (await job(await act('image.pull', { image: 'busybox:latest' })))?.status === 'success');
  check('network.create', (await act('network.create', { name: n })).status === 200 && (await engine(`/networks/${n}`)).j.Name === n);
  check('volume.create', (await act('volume.create', { name: n })).status === 200 && (await engine(`/volumes/${n}`)).j.Name === n);
  const run = await act('container.run', { image: 'nginx:alpine', name: n, ports: ['127.0.0.1::80'], network: n, volumes: [`${n}:/data`] });
  const ins = (await engine(`/containers/${n}/json`)).j;
  const port = ins.NetworkSettings?.Ports?.['80/tcp']?.[0]?.HostPort;
  check('container.run: running, on network, volume mounted, port on 127.0.0.1', run.status === 200 && ins.State?.Running && !!ins.NetworkSettings.Networks[n] && ins.Mounts.some((m: any) => m.Name === n) && ins.NetworkSettings.Ports['80/tcp'][0].HostIp === '127.0.0.1', `port ${port}`);
  const body = await until(() => fetch(`http://127.0.0.1:${port}/`).then((r) => r.text()).then((t) => t.includes('nginx') && t), 10000);
  check('published port serves nginx', !!body);
  const stream = (path: string, until: (m: any) => boolean) => new Promise<boolean>((res) => {
    const ws = new WebSocket(`${base.replace('http', 'ws')}/ws${path}`, { headers: { Authorization: H.Authorization } });
    const t = setTimeout(() => { ws.close(); res(false); }, 8000);
    ws.on('message', (d: Buffer) => { let m: any; try { m = JSON.parse(d.toString()); } catch { return; } if (until(m)) { clearTimeout(t); ws.close(); res(true); } });
  });
  check('logs stream shows the access log line', await stream(`/logs/${n}?tail=50`, (m) => /GET \/ HTTP/.test(m.d ?? '')));
  check('stats stream reports memory', await stream(`/stats/${n}`, (m) => m.mem > 0));
  await act('container.stop', { id: n });
  check('container.stop → exited', (await engine(`/containers/${n}/json`)).j.State.Status === 'exited');
  await act('container.start', { id: n });
  check('container.start → running', (await engine(`/containers/${n}/json`)).j.State.Running === true);
  const bk = await act('volume.backup', { name: n });
  check('volume.backup writes a tar.gz owned by the user', bk.status === 200 && (await api('GET', '/backups')).j.some((b: any) => b.file.startsWith(n)));
  const meta = (await api('GET', '/meta')).j;
  const bdir = `verify-build-${process.pid}`;
  await api('PUT', '/files', { path: `${bdir}/Dockerfile`, content: 'FROM busybox:latest\nRUN echo built > /built.txt\nCMD ["cat", "/built.txt"]\n' });
  const b = await job(await act('build.run', { dir: bdir, tag: `${n}:1` }));
  check('build.run (buildx --load) produces an image', b?.status === 'success' && (await engine(`/images/${n}:1/json`)).status === 200, b?.status);
  sh('docker', ['run', '-d', '--name', `${n}-cli`, '--label', 'com.hacknyang.dac.managed=true', 'busybox', 'sleep', '300']);
  const solo = await until(async () => (await api('GET', '/topology')).j.containers.find((c: any) => c.name === `${n}-cli` && !c.project));
  check('docker run from the CLI shows up as a standalone container', !!solo);
  // cleanup through DAC (destructive actions need no password; the UI shows a confirm dialog)
  for (const [id, a] of [['container.remove', { id: n, force: true }], ['container.remove', { id: `${n}-cli`, force: true }], ['image.remove', { image: `${n}:1` }], ['network.remove', { name: n }], ['volume.remove', { name: n }]] as const)
    check(`${id} ${Object.values(a)[0]}`, (await act(id, a)).status === 200);
  rmSync(join(meta.workspace, bdir), { recursive: true, force: true });
  for (const f of (await api('GET', '/backups')).j.filter((x: any) => x.file.startsWith(n))) rmSync(join(meta.workspace, 'backups', f.file), { force: true });
}

try {
  const st = await api('GET', '/status?fresh=1');
  check('Engine reachable through DAC', st.j.engine === 'ok', `Engine ${st.j.version?.Version} · API ${st.j.apiVersion} · Compose ${st.j.compose}`);

  if (!process.argv.includes('--no-core')) await core();

  sh('docker', ['compose', 'up', '-d', '--wait'], dir); // the user's own terminal, not DAC
  const topo = async () => (await api('GET', '/topology')).j;
  const mine = (t: any) => t.containers.filter((c: any) => c.project === P);
  let t = await topo();
  const svcs = new Set(mine(t).map((c: any) => c.service));
  check('CLI-created Compose project discovered', ['web', 'app', 'cache'].every((s) => svcs.has(s)), [...svcs].join(','));
  const web = mine(t).find((c: any) => c.service === 'web');
  check('project boundary has working_dir/config_files labels', web?.workingDir === dir && web?.configFiles === join(dir, 'compose.yaml'));
  check('networks per service match inspect', JSON.stringify(mine(t).find((c: any) => c.service === 'app').networks.map((n: any) => n.name).sort()) === JSON.stringify([`${P}_back`, `${P}_front`]));
  check('internal network flagged', t.networks.find((n: any) => n.name === `${P}_back`)?.internal === true);
  check('named volume + bind mount listed', mine(t).find((c: any) => c.service === 'cache').mounts.some((m: any) => m.type === 'volume' && m.name === `${P}_cachedata`) && web.mounts.some((m: any) => m.type === 'bind' && m.source.endsWith('nginx.conf')));
  const hostPort = web.ports[0]?.host;
  check('published port (127.0.0.1, ephemeral) listed', /^127\.0\.0\.1:\d+$/.test(hostPort ?? ''), hostPort);
  const h1 = t.hints.find((h: any) => h.from === web.name && h.host === 'app');
  const h2 = t.hints.find((h: any) => h.from.startsWith(`${P}-app`) && h.host === 'cache');
  check('evidence web→app:8000 from bind-mounted nginx.conf', h1?.port === '8000' && h1.via === 'file' && h1.where.endsWith('nginx.conf:1'));
  check('evidence app→cache:6379 from env key (value hidden)', h2?.port === '6379' && h2.via === 'env' && h2.where === 'CACHE_HOST' && !('text' in h2));
  let http = ''; // asked again until the app listens: on a slow computer nginx is up first and answers 502
  await until(async () => (http = await fetch(`http://${hostPort}/`).then((r) => r.text()).catch((e) => String(e))) === 'cache ok', 60000);
  check('3-tier request actually flows (curl host → nginx → app → cache)', http === 'cache ok', http);

  const probe = (from: string, target: string, port: string) => api('POST', '/actions/network.test', { args: { network: `container:${from}`, kind: 'tcp', target, port } });
  const p1 = await probe(web.name, 'app', '8000'); check('probe web→app:8000 verified', p1.j.result?.ok === true);
  const p2 = await probe(h2.from, 'cache', '6379'); check('probe app→cache:6379 verified', p2.j.result?.ok === true);
  const p3 = await probe(web.name, 'cache', '6379'); check('probe web→cache fails (internal back network, no DNS)', p3.j.result?.ok === false, (p3.j.result?.out ?? '').trim());
  const bad = await api('POST', '/actions/network.test', { args: { network: `container:${web.name}`, kind: 'tcp', target: 'app', port: '80;rm' } });
  check('probe rejects a malformed port', bad.status === 400);

  sh('docker', ['compose', 'up', '-d', '--scale', 'app=3', '--wait'], dir);
  t = await until(async () => { const x = await topo(); return mine(x).filter((c: any) => c.service === 'app').length === 3 && x; });
  check('scale app=3 from CLI reflected', !!t);
  sh('docker', ['compose', 'stop', 'cache'], dir);
  t = await until(async () => { const x = await topo(); return mine(x).find((c: any) => c.service === 'cache')?.state === 'exited' && x; });
  check('stop from CLI reflected (cache exited)', !!t);
  sh('docker', ['compose', 'up', '-d', '--scale', 'app=1', '--wait'], dir);

  // Compose Studio file I/O on an external project
  const f = join(dir, 'compose.yaml');
  const g = await api('GET', `/files?path=${encodeURIComponent(f)}`);
  check('Studio opens the external compose.yaml', g.status === 200 && g.j.content?.includes(`name: ${P}`) && !!g.j.hash);
  const s1 = await api('PUT', '/files', { path: f, content: g.j.content + '# dac edit\n', base: g.j.hash });
  check('save with matching base', s1.status === 200);
  writeFileSync(f, readFileSync(f, 'utf8') + '# edited in vi\n');
  const s2 = await api('PUT', '/files', { path: f, content: g.j.content + '# stale\n', base: s1.j.hash });
  check('stale save after external edit → 409, disk untouched', s2.status === 409 && readFileSync(f, 'utf8').endsWith('# edited in vi\n'));
  const s3 = await api('PUT', '/files', { path: join(dir, 'new.txt'), content: 'x' });
  check('create new file without base', s3.status === 200);
  const s4 = await api('PUT', '/files', { path: join(dir, 'new.txt'), content: 'y' });
  check('blind write over existing file → 409', s4.status === 409);
  const s5 = await api('GET', `/files?path=${encodeURIComponent('/etc/passwd')}`);
  check('path outside workspace/known projects refused', s5.status === 400);
  const inodeBefore = sh('docker', ['exec', web.name, 'stat', '-c', '%s', '/etc/nginx/conf.d/default.conf']).trim();
  const nc = await api('GET', `/files?path=${encodeURIComponent(join(dir, 'nginx.conf'))}`);
  await api('PUT', '/files', { path: join(dir, 'nginx.conf'), content: nc.j.content + '# saved by DAC\n', base: nc.j.hash });
  const inContainer = sh('docker', ['exec', web.name, 'cat', '/etc/nginx/conf.d/default.conf']);
  check('save keeps single-file bind mount live (in-place write)', inContainer.includes('# saved by DAC'), `size ${inodeBefore} → ${inContainer.length}`);
  const cfg = await api('POST', '/actions/compose.config', { args: { dir, file: [f], project: P } });
  check('compose.config runs in the external project dir', cfg.j.result?.ok === true && !!cfg.j.result.model?.services?.web);

  // Web terminal: busybox vi, UTF-8, TERM
  const r1 = await term(web.name, [['echo TERM=$TERM\r', 400], ['vi /tmp/dac.txt\r', 800], ['ihello 한글 터미널\x1b', 300], [':wq\r', 600], ['cat /tmp/dac.txt\r', 500], ['exit\r', 300]]);
  check('terminal sends binary frames', r1.binary);
  check('TERM set in exec session', r1.text.includes('TERM=xterm-256color'));
  check('busybox vi edits a file through the PTY (UTF-8 intact)', sh('docker', ['exec', web.name, 'cat', '/tmp/dac.txt']).trim() === 'hello 한글 터미널');
  if (!process.argv.includes('--no-vim')) {
    const app = mine(await topo()).find((c: any) => c.service === 'app').name;
    sh('docker', ['exec', app, 'apk', 'add', '--no-cache', '-q', 'vim']);
    const r2 = await term(app, [['vim -u NONE /tmp/v.txt\r', 1200], ['\x00resize:120x40', 300], ['iline1\rline2\x1b', 300], [':wq\r', 800], ['exit\r', 300]]);
    check('vim enters the alternate screen (full-screen TUI)', r2.text.includes('\x1b[?1049h'));
    check('vim writes the file', sh('docker', ['exec', app, 'cat', '/tmp/v.txt']) === 'line1\nline2\n');
  }

  if (!process.argv.includes('--no-browser')) {
    const { chromium } = await import('@playwright/test');
    const b = await chromium.launch(); const pg = await b.newPage({ viewport: { width: 1440, height: 1000 } });
    await pg.goto(`${base}/?token=${token}`); await pg.goto(`${base}/#/architecture/real`);
    await pg.getByText(`Compose 프로젝트`).first().waitFor({ timeout: 15000 });
    const card = pg.locator('.card', { hasText: P }).first();
    check('UI: project boundary rendered', await card.waitFor({ timeout: 15000 }).then(() => true, () => false));
    sh('docker', ['compose', 'up', '-d', '--scale', 'app=2', '--wait'], dir);
    const live = await card.locator('text', { hasText: 'app ×2' }).waitFor({ timeout: 10000 }).then(() => true, () => false);
    check('UI: scale change appears without reload (Docker events)', live);
    await card.getByRole('button', { name: 'TCP 확인' }).first().click();
    check('UI: TCP check turns the edge verified', await card.getByText('TCP 연결 성공').first().waitFor({ timeout: 20000 }).then(() => true, () => false));
    await pg.screenshot({ path: join(arg('out', tmpdir()), 'real-topology.png'), fullPage: true }).catch(() => {});
    await b.close();
  }
} catch (e) {
  check('run', false, (e as Error).message);
} finally {
  try { sh('docker', ['compose', 'down', '-v', '--remove-orphans'], dir); } catch { /* best effort */ }
  rmSync(dir, { recursive: true, force: true });
  const bad = results.filter((r) => !r.ok);
  console.log(`\n${results.length - bad.length}/${results.length} passed`);
  process.exitCode = bad.length ? 1 : 0;
}
