// Deep functional audit on a real Docker Engine (evidence for docs/verification/FUNCTIONAL_AUDIT.md).
// Every check drives DAC the way the UI does (REST actions → jobs, WebSocket streams, file API) and is then
// confirmed independently with the docker CLI. Nothing is judged from "the request returned 200" alone.
// Usage: node tests/e2e/functional-audit.ts [--base http://127.0.0.1:8012] [--only containers,images] [--out dir] [--keep-images]
//   sections: engine containers images netvol registry compose recovery templates monitoring jobs easy content trouble sync ui
// Safety: creates only resources named aud<pid>-… or labelled com.hacknyang.dac.lab=audit|easy (+ the template projects),
// prunes only after checking every candidate is one of them, and removes all of it at the end — including image refs
// that did not exist when the run started (unless --keep-images).
// Run DAC with DOCKER_CONFIG set to a scratch dir: the registry section logs in to a throwaway local registry.
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, rmSync, existsSync, statSync, mkdirSync, readdirSync, symlinkSync } from 'node:fs';
import { createServer } from 'node:http';
import { createHash, randomBytes } from 'node:crypto';
import { join, basename } from 'node:path';
import { homedir, tmpdir, userInfo } from 'node:os';
import WebSocket from 'ws';
import { ACTIONS, runCli } from '../../packages/actions/registry.ts';

const arg = (k: string, d: string) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const base = arg('base', `http://127.0.0.1:${process.env.DAC_PORT || 8012}`);
const dataDir = process.env.DAC_DATA_DIR || join(process.env.XDG_DATA_HOME || join(homedir(), '.local/share'), 'dac');
const token = readFileSync(join(dataDir, 'token'), 'utf8').trim();
const H = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
const only = arg('only', '') ? new Set(arg('only', '').split(',')) : null;
const R = `aud${process.pid}`;
const LAB = 'com.hacknyang.dac.lab';
const results: { area: string; name: string; ok: boolean; detail: string }[] = [];
let area = '';
const check = (name: string, ok: unknown, detail: unknown = '') => {
  const d = String(detail ?? '').replace(/\s+/g, ' ').slice(0, 300);
  results.push({ area, name, ok: !!ok, detail: d });
  console.log(`${ok ? '✓' : '✗'} [${area}] ${name}${d ? ' — ' + d.slice(0, 200) : ''}`);
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const until = async <T>(f: () => T | Promise<T>, ms = 15000): Promise<T | undefined> => {
  const end = Date.now() + ms;
  for (;;) { const v = await Promise.resolve().then(f).catch(() => undefined); if (v) return v; if (Date.now() > end) return undefined; await sleep(500); }
};
const api = async (method: string, path: string, body?: unknown) => {
  const r = await fetch(base + '/api' + path, { method, headers: body === undefined ? { Authorization: H.Authorization } : H, body: body === undefined ? undefined : JSON.stringify(body) });
  const t = await r.text(); let j: any = t; try { j = JSON.parse(t); } catch { /* text */ }
  return { status: r.status, j };
};
const act = (id: string, args: object) => api('POST', `/actions/${id}`, { args });
const jobRow = async (id?: string) => (id ? (await api('GET', `/jobs/${id}`)).j : null);
const waitJob = async (r: { j: any }, ms = 300000) => {
  const id = r.j?.jobId; if (!id) return null;
  return (await until(async () => { const j = await jobRow(id); return j && !['running', 'queued'].includes(j.status) && j; }, ms)) ?? null;
};
const docker = (...a: string[]) => execFileSync('docker', a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const dockerTry = (...a: string[]) => { const r = spawnSync('docker', a, { encoding: 'utf8' }); return { code: r.status ?? 1, out: (r.stdout ?? '').trim(), err: (r.stderr ?? '').trim() }; };
const inspect = (n: string, kind = '') => { const r = kind ? dockerTry(kind, 'inspect', n) : dockerTry('inspect', '--type', 'container', n); return r.code ? null : JSON.parse(r.out)[0]; };
const exists = (kind: 'image' | 'volume' | 'network' | 'container', n: string) => dockerTry(kind, 'inspect', n).code === 0;
const lines = (s: string) => s.split('\n').filter(Boolean);
// `compose ls` has no Go-template format (only table/json)
const composeNames = () => { try { return (JSON.parse(dockerTry('compose', 'ls', '-a', '--format', 'json').out || '[]') as { Name: string }[]).map((p) => p.Name); } catch { return []; } };
const sha = (b: string | Buffer) => createHash('sha256').update(b).digest('hex');
const freePort = async (from: number) => (await api('GET', `/ports/free?from=${from}`)).j.port as number;
const putFile = (path: string, content: string) => api('PUT', '/files', { path, content, overwrite: true });
/** Wait for the first WebSocket message matching `pred` (null on timeout). */
const wsWait = (path: string, pred: (m: any) => boolean, ms = 10000, onOpen?: () => void) => new Promise<any>((res) => {
  const ws = new WebSocket(`${base.replace('http', 'ws')}/ws${path}`, { headers: { Authorization: H.Authorization } });
  const t = setTimeout(() => { ws.close(); res(null); }, ms);
  ws.on('open', () => onOpen?.());
  ws.on('message', (d: Buffer) => { let m: any; try { m = JSON.parse(d.toString()); } catch { return; } if (pred(m)) { clearTimeout(t); ws.close(); res(m); } });
  ws.on('error', () => { clearTimeout(t); res(null); });
});
// Real error messages from this run, replayed against the troubleshooting catalogue (first match wins, as in the UI toast).
// Self-explanatory Engine messages ("container is running: stop the container before removing…") are not expected to match.
const errors: Record<string, string | undefined> = {};
const EXPECT: Record<string, string> = { noImage: 'pull-not-found', pullNotFound: 'pull-not-found', portBusy: 'port-allocated', nameConflict: 'name-conflict', pushDenied: 'registry-unauthorized',
  buildFail: 'build-failed', dockerfileParse: 'build-failed', composeInvalid: 'compose-yaml' };
const SECRET = 'S3cr3t-' + randomBytes(6).toString('hex');
let workspace = '';
let easyRan = false, easyDirs: string[] = [];
// A class VM may have warm caches and unrelated images. Omit destructive
// global checks explicitly; they must never contribute to the passed count.
const noGlobal = process.argv.includes('--no-global-prune');
const idsBefore = new Set(lines(docker('images', '-a', '--no-trunc', '-q')));
const imagesBefore = new Set(lines(docker('images', '--format', '{{.Repository}}:{{.Tag}}')));
const projects = new Set<string>(); // compose projects this run may have created

// ── Installation & Engine API
async function engine() {
  const st = (await api('GET', '/status?fresh=1')).j;
  check('Engine 연결 상태 ok', st.engine === 'ok', st.detail);
  check('Engine 버전 = docker version', st.version?.Version === docker('version', '--format', '{{.Server.Version}}'), st.version?.Version);
  check('협상된 API 버전 = 서버 API 버전', st.apiVersion === docker('version', '--format', '{{.Server.APIVersion}}'), st.apiVersion);
  check('Compose 버전 = docker compose version', st.compose === docker('compose', 'version', '--short'), st.compose);
  check('Buildx 버전 = docker buildx version', !!st.buildx && docker('buildx', 'version').includes(st.buildx), st.buildx);
  const info = (await api('GET', '/docker/info')).j;
  check('info: storage driver·cgroup·root dir = docker info', info.Driver === docker('info', '--format', '{{.Driver}}') && String(info.CgroupVersion) === docker('info', '--format', '{{.CgroupVersion}}') && info.DockerRootDir === docker('info', '--format', '{{.DockerRootDir}}'), `${info.Driver} · cgroup v${info.CgroupVersion}`);
  check('현재 context = docker context show', st.contextName === docker('context', 'show'), st.contextName);
  const ctx = (await api('GET', '/cli/context-ls')).j;
  check('context 목록 = docker context ls (회귀: 1개일 때 객체로 와서 화면 목록이 비었음)', Array.isArray(ctx.data) && JSON.stringify(ctx.data.map((c: any) => c.Name).sort()) === JSON.stringify(lines(docker('context', 'ls', '--format', '{{.Name}}')).sort()));
  const cu = await act('context.use', { name: st.contextName });
  check('context.use 현재 context → success', cu.status === 200 && docker('context', 'show') === st.contextName);
  const cx = await act('context.use', { name: `${R}-no-ctx` });
  check('없는 context → 실패·failed, 현재 context 유지', cx.status >= 400 && (await jobRow(cx.j.jobId))?.status === 'failed' && docker('context', 'show') === st.contextName, cx.j.message);
  check('읽기 전용 프록시: 허용 목록 밖 경로 403', (await api('GET', '/docker/containers/create')).status === 403);
  check('읽기 전용 프록시: 쓰기 메서드 없음', [404, 405].includes((await api('POST', '/docker/containers/json', {})).status));
  check('토큰 없는 API 요청 거부', (await fetch(base + '/api/status')).status === 401);
  await api('PUT', '/settings', { host: '0.0.0.0' });
  check('설정 API로 바인딩 주소 변경 불가 (회귀: 저장 후 재시작 시 그 주소로 바인딩됐음)', (await api('GET', '/settings')).j.host === (process.env.DAC_HOST || '127.0.0.1'));
  const PK = ['docker-ce', 'docker-ce-cli', 'containerd.io', 'docker-buildx-plugin', 'docker-compose-plugin'];
  const ins = (await api('GET', '/install/state')).j;
  const dpkg = spawnSync('dpkg-query', ['-W', '-f=${Package} ${Status}\n', ...PK], { encoding: 'utf8' }).stdout;
  check('설치 센터: 패키지 설치 상태 = dpkg-query', Array.isArray(ins.pkgs) && PK.every((p) => !!ins.pkgs.find((x: any) => x.name === p)?.installed === new RegExp(`^${p} .* installed$`, 'm').test(dpkg)), ins.method);
  check('설치 센터: docker 서비스 상태 = systemctl', ins.service?.docker === spawnSync('systemctl', ['is-active', 'docker'], { encoding: 'utf8' }).stdout.trim(), ins.service?.docker);
  const dg = (await api('GET', '/install/diagnostics')).j;
  check('설치 센터: docker 그룹 진단 = id -nG', dg.group?.member === execFileSync('id', ['-nG'], { encoding: 'utf8' }).trim().split(/\s+/).includes('docker'));
  const mode = (await api('GET', '/helper')).j.mode;
  const rootNoPw = await act('journal.docker', {});
  check('root 작업: 비밀번호 없이 → 401, sudo 실행 안 함', mode !== 'password' || rootNoPw.status === 401, `helper ${mode} → ${rootNoPw.status} ${rootNoPw.j.message ?? ''}`);
  // a symlink in the workspace (a container that bind-mounts it can make one) must not lead outside
  const out = mkdtempSync(join(tmpdir(), 'aud-out-')); writeFileSync(join(out, 'x.txt'), 'outside');
  symlinkSync(out, join(workspace, `${R}-link`));
  const rd = await api('GET', `/files?path=${R}-link/x.txt`), wr = await api('PUT', '/files', { path: `${R}-link/y.txt`, content: 'y' });
  symlinkSync(join(out, 'new.txt'), join(workspace, `${R}-dangling.md`)); // target does not exist yet
  const dw = await api('PUT', '/files', { path: `${R}-dangling.md`, content: 'z' });
  check('워크스페이스 안 심볼릭 링크로 밖의 파일 읽기·쓰기 거부 (회귀, 대상이 아직 없는 링크 포함)', rd.status === 400 && wr.status === 400 && dw.status === 400 && !existsSync(join(out, 'y.txt')) && !existsSync(join(out, 'new.txt')), `${rd.status}/${wr.status}/${dw.status}`);
  rmSync(join(workspace, `${R}-link`)); rmSync(join(workspace, `${R}-dangling.md`)); rmSync(out, { recursive: true });
  // HTTP check is localhost-only: a redirect to another host must not be followed
  const port = await freePort(18990);
  const srv = createServer((_q, s) => { s.writeHead(302, { Location: `http://127.0.0.2:${port}/` }).end(); });
  await new Promise<void>((r) => srv.listen(port, '127.0.0.1', r));
  const hc = (await api('POST', '/http-check', { url: `http://127.0.0.1:${port}/` })).j;
  srv.close();
  check('HTTP 확인: 다른 호스트로의 리디렉션을 따라가지 않음 (curl -I와 같이 302 표시, 회귀)', hc.status === 302, `${hc.status} ${hc.headers?.location ?? ''}`);
  check('없는 작업 ID → 404', (await act('nope.nothing', {})).status === 404);
  check('필수 인자 누락 → 400', (await act('container.run', {})).status === 400);
}

// ── Scenario A: container lifecycle
async function containers() {
  const n = `${R}-web`;
  const args = { image: 'nginx:alpine', name: n, ports: ['127.0.0.1::80'], env: { APP_MODE: 'audit', DB_PASSWORD: SECRET }, restart: 'unless-stopped', memory: '96m', cpus: '0.5', pidsLimit: 64,
    hostname: 'audweb', workdir: '/usr/share/nginx/html', init: true, capDrop: ['NET_RAW'], noNewPrivileges: true, healthCmd: 'wget -qO- http://127.0.0.1/ >/dev/null || exit 1', healthInterval: '2s', labels: { 'audit.case': 'A' }, lab: 'audit' };
  const r = await act('container.run', args);
  check('container.run → 200', r.status === 200, r.j.message);
  const i = inspect(n);
  check('옵션 반영: env', i?.Config.Env.includes('APP_MODE=audit') && i.Config.Env.includes(`DB_PASSWORD=${SECRET}`));
  check('옵션 반영: 사용자 라벨 + DAC 실습 라벨', i?.Config.Labels['audit.case'] === 'A' && i.Config.Labels['com.hacknyang.dac.managed'] === 'true' && i.Config.Labels[LAB] === 'audit');
  check('옵션 반영: restart·memory·cpus·pids', i?.HostConfig.RestartPolicy.Name === 'unless-stopped' && i.HostConfig.Memory === 96 * 1024 ** 2 && i.HostConfig.NanoCpus === 5e8 && i.HostConfig.PidsLimit === 64);
  check('옵션 반영: hostname·workdir·init', i?.Config.Hostname === 'audweb' && i.Config.WorkingDir === '/usr/share/nginx/html' && i.HostConfig.Init === true);
  // the CLI stores `--cap-drop NET_RAW` as CAP_NET_RAW; DAC now does the same (DEF-18)
  check('옵션 반영: cap-drop·no-new-privileges', i?.HostConfig.CapDrop?.includes('CAP_NET_RAW') && i.HostConfig.SecurityOpt?.includes('no-new-privileges'), JSON.stringify(i?.HostConfig.CapDrop));
  check('옵션 반영: healthcheck', i?.Config.Healthcheck?.Test?.[1] === args.healthCmd && i.Config.Healthcheck.Interval === 2e9);
  check('옵션 반영: 포트는 127.0.0.1에만 게시', i?.HostConfig.PortBindings['80/tcp'][0].HostIp === '127.0.0.1');
  // the CLI preview the UI shows must create the same container when pasted into a terminal
  const cliName = `${R}-webcli`;
  const rc = spawnSync('bash', ['-c', runCli({ ...args, name: cliName })], { encoding: 'utf8' });
  const ic = inspect(cliName);
  const pick = (x: any) => ({ env: [...x.Config.Env].sort(), labels: x.Config.Labels, restart: x.HostConfig.RestartPolicy, mem: x.HostConfig.Memory, swap: x.HostConfig.MemorySwap, cpu: x.HostConfig.NanoCpus,
    pids: x.HostConfig.PidsLimit, init: x.HostConfig.Init, capDrop: x.HostConfig.CapDrop, sec: x.HostConfig.SecurityOpt, hc: x.Config.Healthcheck, host: x.Config.Hostname, wd: x.Config.WorkingDir, ports: x.HostConfig.PortBindings });
  const diff = i && ic ? Object.entries(pick(i)).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify((pick(ic) as any)[k])).map(([k, v]) => `${k}: DAC ${JSON.stringify(v)} / CLI ${JSON.stringify((pick(ic) as any)[k])}`) : ['CLI run failed: ' + rc.stderr];
  check('CLI 미리보기를 그대로 실행한 컨테이너와 설정 동일', rc.status === 0 && diff.length === 0, diff.join(' | ').replaceAll(SECRET, '•••'));
  dockerTry('rm', '-f', cliName);
  check('healthcheck → healthy', await until(() => inspect(n)?.State?.Health?.Status === 'healthy', 40000), inspect(n)?.State?.Health?.Status);
  const port = inspect(n)?.NetworkSettings.Ports['80/tcp']?.[0]?.HostPort;
  check('게시 포트 HTTP 200', (await fetch(`http://127.0.0.1:${port}/`).catch(() => null))?.status === 200, `127.0.0.1:${port}`);
  const jr = await jobRow(r.j.jobId);
  check('작업 기록: 비밀 값은 마스킹, 키는 남음', !JSON.stringify(jr).includes(SECRET) && jr?.cli?.includes('DB_PASSWORD='), jr?.cli?.replaceAll(SECRET, '!!LEAK!!').slice(0, 120));
  check('logs WS: 접근 로그 수신', await wsWait(`/logs/${n}?tail=50`, (m) => /GET \/ HTTP/.test(m.d ?? '')));
  check('stats WS: 메모리 한도 = 96MiB', await wsWait(`/stats/${n}`, (m) => m.limit === 96 * 1024 ** 2 && m.mem > 0));
  await act('container.pause', { id: n });
  const listed = (await api('GET', '/docker/containers/json?all=1')).j.find((c: any) => c.Names[0] === '/' + n);
  check('pause → inspect·목록 모두 paused', inspect(n)?.State.Status === 'paused' && listed?.State === 'paused');
  await act('container.unpause', { id: n });
  check('unpause → running', inspect(n)?.State.Status === 'running');
  const t0 = inspect(n)?.State.StartedAt; await act('container.restart', { id: n });
  check('restart → StartedAt 갱신', inspect(n)?.State.StartedAt !== t0 && inspect(n)?.State.Running);
  await act('container.stop', { id: n, t: 1 });
  check('stop → exited', inspect(n)?.State.Status === 'exited', `exit ${inspect(n)?.State.ExitCode}`);
  await act('container.start', { id: n });
  check('start → running', inspect(n)?.State.Running === true);
  const u1 = await act('container.update', { id: n, restart: 'no', memory: '128m' });
  check('update restart=no 실제 반영 (회귀: 이전엔 성공으로 기록되고 무시됨)', u1.status === 200 && inspect(n)?.HostConfig.RestartPolicy.Name === 'no', inspect(n)?.HostConfig.RestartPolicy.Name);
  check('update memory 128m → Memory·MemorySwap', inspect(n)?.HostConfig.Memory === 128 * 1024 ** 2 && inspect(n)?.HostConfig.MemorySwap === 128 * 1024 ** 2);
  await act('container.update', { id: n, restart: 'on-failure:3' });
  check('update on-failure:3 (재시도 횟수 포함)', inspect(n)?.HostConfig.RestartPolicy.Name === 'on-failure' && inspect(n)?.HostConfig.RestartPolicy.MaximumRetryCount === 3);
  await act('container.update', { id: n, restart: 'no' });
  await act('container.kill', { id: n, signal: 'SIGKILL' });
  check('kill SIGKILL → exited 137', await until(() => inspect(n)?.State.Status === 'exited' && inspect(n)?.State.ExitCode === 137, 10000), `exit ${inspect(n)?.State.ExitCode}`);
  await act('container.start', { id: n });
  const nn = `${R}-web2`;
  await act('container.rename', { id: n, newName: nn });
  check('rename → 새 이름만 존재', !!inspect(nn) && !inspect(n));
  const e1 = await act('container.exec', { id: nn, cmd: 'echo dac-exec-ok > /tmp/x && cat /tmp/x' });
  check('exec 출력 = CLI로 읽은 파일', e1.j.result?.out?.includes('dac-exec-ok') && docker('exec', nn, 'cat', '/tmp/x') === 'dac-exec-ok');
  const e2 = await act('container.exec', { id: nn, cmd: 'exit 3' }); const e2j = await jobRow(e2.j.jobId);
  check('exec exit 3 → 오류 응답·작업 failed·exit_code 3', e2.status >= 400 && e2j?.status === 'failed' && e2j.exit_code === 3, `${e2.status} ${e2j?.status} ${e2j?.exit_code}`);
  await act('container.stop', { id: nn, t: 1 });
  const e3 = await act('container.exec', { id: nn, cmd: 'true' });
  check('정지된 컨테이너 exec → 거부', e3.status >= 400, e3.j.message);
  await act('container.start', { id: nn });
  const cm = await act('container.commit', { id: nn, repo: `${R}-commit:1` });
  check('commit → 이미지 생성(/tmp/x 포함)', cm.status === 200 && dockerTry('run', '--rm', `${R}-commit:1`, 'cat', '/tmp/x').out === 'dac-exec-ok');
  dockerTry('rmi', `${R}-commit:1`);
  const rm1 = await act('container.remove', { id: nn });
  check('실행 중 삭제(force 없음) → 거부·유지·failed', rm1.status >= 400 && !!inspect(nn) && (await jobRow(rm1.j.jobId))?.status === 'failed', rm1.j.message);
  const rm2 = await act('container.remove', { id: nn, force: true });
  check('force 삭제 → 사라짐', rm2.status === 200 && !inspect(nn));

  // failure paths
  const bad = await act('container.run', { image: `busybox:${R}-no-such-tag`, name: `${R}-bad`, lab: 'audit' }); errors.noImage = bad.j.message;
  check('없는 이미지 태그 → 실패·컨테이너 없음·failed', bad.status >= 400 && !inspect(`${R}-bad`) && (await jobRow(bad.j.jobId))?.status === 'failed', bad.j.message);
  const fp = await freePort(18080);
  await act('container.run', { image: 'busybox:latest', name: `${R}-p1`, ports: [`127.0.0.1:${fp}:80`], cmd: 'sleep 600', lab: 'audit' });
  const pc = await act('container.run', { image: 'busybox:latest', name: `${R}-p2`, ports: [`127.0.0.1:${fp}:80`], cmd: 'sleep 600', lab: 'audit' }); errors.portBusy = pc.j.message;
  check('포트 충돌 → 실패·failed', pc.status >= 400 && (await jobRow(pc.j.jobId))?.status === 'failed', pc.j.message);
  check('포트 충돌 후 남는 컨테이너 = created (docker run과 같은 동작)', inspect(`${R}-p2`)?.State?.Status === 'created');
  const dup = await act('container.run', { image: 'busybox:latest', name: `${R}-p1`, cmd: 'sleep 1', lab: 'audit' }); errors.nameConflict = dup.j.message;
  check('이름 충돌 → 409', dup.status === 409, dup.j.message);
  await act('container.run', { image: 'busybox:latest', name: `${R}-exit3`, cmd: 'exit 3', lab: 'audit' });
  await until(() => inspect(`${R}-exit3`)?.State?.Status === 'exited');
  const l3 = (await api('GET', '/docker/containers/json?all=1')).j.find((c: any) => c.Names[0] === `/${R}-exit3`);
  check('exit 3 → inspect·목록 모두 Exited (3)', inspect(`${R}-exit3`)?.State.ExitCode === 3 && /Exited \(3\)/.test(l3?.Status), l3?.Status);
  await act('container.run', { image: 'busybox:latest', name: `${R}-onfail`, cmd: 'exit 1', restart: 'on-failure:2', lab: 'audit' });
  check('on-failure:2 → 2회 재시작 후 정지', await until(() => { const x = inspect(`${R}-onfail`); return x?.RestartCount === 2 && x.State.Status === 'exited'; }, 40000), `RestartCount ${inspect(`${R}-onfail`)?.RestartCount}`);
  // A killed PID 1 can disappear before the Engine observes the cgroup OOM.
  // Keep its parent alive briefly, propagating the child's actual status.
  const sinceOOM = String(Math.floor(Date.now() / 1000));
  await act('container.run', { image: 'busybox:latest', name: `${R}-oom`, cmd: 'tail /dev/zero; rc=$?; sleep 1; exit "$rc"', memory: '16m', lab: 'audit' });
  const oom = await until(() => { const x = inspect(`${R}-oom`); return x?.State?.Status === 'exited' && x; }, 40000);
  const seen = oom && (await api('GET', `/docker/containers/${oom.Id}/json`)).j;
  const events = oom && dockerTry('events', '--since', sinceOOM, '--until', String(Math.floor(Date.now() / 1000) + 1),
    '--filter', `container=${oom.Id}`, '--filter', 'event=oom', '--format', '{{.Actor.ID}} {{.Action}}');
  const witnessed = events?.code === 0 && lines(events.out).includes(`${oom.Id} oom`);
  check('memory 16m 초과 → OOM 이벤트·OOMKilled·exit 137, DAC와 CLI 일치',
    oom?.State?.OOMKilled === true && oom.State.ExitCode === 137 && witnessed && oom.HostConfig.Memory === 16 * 1024 ** 2
    && seen?.Id === oom.Id && seen.State?.OOMKilled === true && seen.State.ExitCode === 137 && seen.HostConfig?.Memory === oom.HostConfig.Memory,
    `oom event ${witnessed} OOMKilled ${oom?.State?.OOMKilled} exit ${oom?.State?.ExitCode}`);
  const others = () => lines(docker('ps', '-a', '--format', '{{.ID}} {{.Labels}}')).filter((l) => !l.includes(`${LAB}=audit`)).map((l) => l.split(' ')[0]).sort().join();
  const before = others();
  const pr = await act('container.prune', { label: `${LAB}=audit` });
  check('label 필터 prune → 정지된 audit 컨테이너만 삭제', pr.status === 200 && !inspect(`${R}-exit3`) && !inspect(`${R}-oom`) && !inspect(`${R}-p2`) && !!inspect(`${R}-p1`) && others() === before, `${pr.j.result?.ContainersDeleted?.length ?? 0}개 삭제, 그 외 컨테이너 변화 없음`);
  await act('container.remove', { id: `${R}-p1`, force: true });
  // ignores SIGTERM, so stop takes the whole 12 s: DAC must neither give up early nor report a result before the Engine has one
  docker('run', '-d', '--name', `${R}-slow`, '--label', `${LAB}=audit`, 'busybox:latest', 'sh', '-c', 'trap "" TERM; while :; do sleep 1; done');
  const s0 = Date.now(); const ss = await waitJob(await act('container.stop', { id: `${R}-slow`, t: 12 }), 60000);
  check('12초 걸리는 stop → success, 실제로 exited', ss?.status === 'success' && Date.now() - s0 > 10000 && inspect(`${R}-slow`)?.State?.Status === 'exited', `${ss?.status} ${Date.now() - s0} ms`);
  docker('start', `${R}-slow`);
  const pending = act('container.stop', { id: `${R}-slow`, t: 12 }); await sleep(1500); // answers only when the stop is over, so take the job from the list
  const jobId = (await api('GET', '/jobs?limit=1&action=container.stop')).j[0]?.id; await api('POST', `/jobs/${jobId}/cancel`); await pending;
  const csj = await waitJob({ j: { jobId } }, 30000);
  check('stop 중 "그만 기다리기" → 성공으로 기록하지 않음, Engine은 끝까지 중지', csj?.status === 'cancelled' && !!(await until(() => inspect(`${R}-slow`)?.State?.Status === 'exited', 20000)), csj?.status);
  await act('container.remove', { id: `${R}-slow`, force: true });
}

// ── Scenario B: images, Build Checks, build → run, versions
async function images() {
  const p = await waitJob(await act('image.pull', { image: 'alpine:3.20' }));
  check('pull alpine:3.20 → success·CLI에 존재', p?.status === 'success' && exists('image', 'alpine:3.20'), p?.error);
  check('pull 진행 로그 기록', /Pull complete|Download complete|Already exists|up to date|Downloaded newer/i.test(p?.log ?? ''));
  const bp = await waitJob(await act('image.pull', { image: `alpine:${R}-nope` })); errors.pullNotFound = bp?.error;
  check('없는 태그 pull → failed', bp?.status === 'failed', bp?.error);
  const cp = await act('image.pull', { image: 'python:3.12-slim' }); await sleep(900);
  await api('POST', `/jobs/${cp.j.jobId}/cancel`);
  const cpj = await waitJob(cp, 60000);
  check('pull 취소 → cancelled', cpj?.status === 'cancelled', cpj?.status);
  const hi = (await api('GET', '/docker/images/alpine:3.20/history')).j;
  check('history 단계 수 = docker history', hi.length === lines(docker('history', '-q', '--no-trunc', 'alpine:3.20')).length, hi.length);
  check('inspect Id = docker image inspect', (await api('GET', '/docker/images/alpine:3.20/json')).j.Id === docker('image', 'inspect', '-f', '{{.Id}}', 'alpine:3.20'));
  await act('image.tag', { image: 'alpine:3.20', target: `${R}-img:v1` });
  check('tag → CLI에 새 태그', exists('image', `${R}-img:v1`));
  const ut = await act('image.remove', { image: `${R}-img:v1` });
  check('태그 삭제 → 태그만 제거(원본 유지)', ut.status === 200 && !exists('image', `${R}-img:v1`) && exists('image', 'alpine:3.20'));

  const dir = `${R}-build`;
  await putFile(`${dir}/bad/Dockerfile`, 'FROM busybox:latest as base\nENV A 1\nCMD echo hi\n');
  await putFile(`${dir}/good/Dockerfile`, 'FROM busybox:latest AS base\nENV A=1\nCMD ["echo", "hi"]\n');
  await putFile(`${dir}/broken/Dockerfile`, 'FROM busybox:latest\nRUNX echo hi\n');
  const cb = await act('build.check', { dir: `${dir}/bad` });
  check('build --check 위반 → 규칙 3종 검출·작업 failed (회귀)', ['FromAsCasing', 'LegacyKeyValueFormat', 'JSONArgsRecommended'].every((x) => cb.j.result?.output?.includes(x)) && cb.j.result.code !== 0 && (await jobRow(cb.j.jobId))?.status === 'failed');
  const cg = await act('build.check', { dir: `${dir}/good` });
  check('build --check 정상 → 경고 없음·success', cg.j.result?.code === 0 && /no warnings/i.test(cg.j.result.output) && (await jobRow(cg.j.jobId))?.status === 'success');
  const cx = await act('build.check', { dir: `${dir}/broken` }); errors.dockerfileParse = cx.j.result?.output?.match(/ERROR:.*$/m)?.[0];
  check('Dockerfile 문법 오류 → unknown instruction·failed', /unknown instruction/i.test(cx.j.result?.output ?? '') && (await jobRow(cx.j.jobId))?.status === 'failed');
  const nd = await act('build.check', { dir: `${dir}/missing` });
  check('없는 폴더 → 400 folder not found (회귀: 이전엔 spawn docker ENOENT·success)', nd.status === 400 && /folder not found/.test(nd.j.message), nd.j.message);

  await putFile(`${dir}/app/Dockerfile`, 'FROM busybox:latest\nARG VERSION=0\nCOPY . /app\nRUN echo "$VERSION" > /app/version\nCMD ["sh", "-c", "cat /app/version; ls /app"]\n');
  await putFile(`${dir}/app/.dockerignore`, 'secret.txt\n*.log\n');
  await putFile(`${dir}/app/secret.txt`, 'do-not-ship\n'); await putFile(`${dir}/app/debug.log`, 'x\n'); await putFile(`${dir}/app/keep.txt`, 'keep\n');
  const cv = (await api('GET', `/files/context?path=${dir}/app`)).j;
  check('빌드 컨텍스트 미리보기: .dockerignore 반영', cv.included?.some((f: any) => f.path === 'keep.txt') && cv.excluded?.some((f: any) => f.path === 'secret.txt') && cv.excluded?.some((f: any) => f.path === 'debug.log'));
  for (const v of ['1', '2']) {
    const b = await waitJob(await act('build.run', { dir: `${dir}/app`, tag: `${R}-app:${v}`, buildArgs: { VERSION: v }, lab: 'audit' }));
    check(`build.run v${v} → success·이미지 존재`, b?.status === 'success' && exists('image', `${R}-app:${v}`), b?.error);
  }
  const lbl = inspect(`${R}-app:1`, 'image')?.Config?.Labels ?? {};
  check('빌드 이미지에 DAC 라벨', lbl['com.hacknyang.dac.built'] === 'true' && lbl[LAB] === 'audit');
  for (const v of ['1', '2']) {
    await act('container.run', { image: `${R}-app:${v}`, name: `${R}-app${v}`, lab: 'audit' });
    await until(() => inspect(`${R}-app${v}`)?.State?.Status === 'exited');
    const lg = dockerTry('logs', `${R}-app${v}`).out;
    check(`빌드 이미지 v${v} 실행: build-arg 반영·ignore 파일 제외`, lg.split('\n')[0] === v && lg.includes('keep.txt') && !lg.includes('secret.txt') && !lg.includes('debug.log'), lg);
  }
  await putFile(`${dir}/fail/Dockerfile`, 'FROM busybox:latest\nRUN exit 7\n');
  const bf = await waitJob(await act('build.run', { dir: `${dir}/fail`, tag: `${R}-fail:1`, lab: 'audit' })); errors.buildFail = bf?.error;
  check('RUN 실패 → failed·이미지 없음', bf?.status === 'failed' && !exists('image', `${R}-fail:1`), bf?.error);
  await putFile(`${dir}/slow/Dockerfile`, `FROM busybox:latest\nRUN sleep 30 && echo ${R}\n`);
  const bs = await act('build.run', { dir: `${dir}/slow`, tag: `${R}-slow:1`, noCache: true, lab: 'audit' });
  await sleep(5000); await api('POST', `/jobs/${bs.j.jobId}/cancel`);
  const bsj = await waitJob(bs, 30000); await sleep(1500);
  check('빌드 취소 → cancelled·buildx 프로세스 없음', bsj?.status === 'cancelled' && spawnSync('pgrep', ['-f', `buildx build.*${R}-slow`]).status !== 0, bsj?.status);
  const iu = await act('image.remove', { image: `${R}-app:1` });
  check('사용 중 이미지 삭제(force 없음) → 409·유지', iu.status === 409 && exists('image', `${R}-app:1`), iu.j.message);
  for (const v of ['1', '2']) await act('container.remove', { id: `${R}-app${v}`, force: true });
  // containerd image store: a moved tag leaves no <none> image behind; an untagged build does
  await putFile(`${dir}/app/keep.txt`, 'keep v1b\n');
  await waitJob(await act('build.run', { dir: `${dir}/app`, tag: `${R}-app:1`, buildArgs: { VERSION: '1' }, lab: 'audit' }));
  check('같은 태그로 재빌드 → 태그 이동 (containerd 저장소: <none> 이미지 남지 않음)', exists('image', `${R}-app:1`) && dockerTry('run', '--rm', `${R}-app:1`, 'cat', '/app/keep.txt').out === 'keep v1b');
  const ut2 = await waitJob(await act('build.run', { dir: `${dir}/app`, lab: 'audit' }));
  const dangling = lines(docker('images', '-f', 'dangling=true', '-q', '--no-trunc'));
  const foreign = dangling.filter((id) => inspect(id, 'image')?.Config?.Labels?.[LAB] !== 'audit');
  if (!dangling.length) check('태그 없는 빌드 → dangling 이미지 생성', false, `build ${ut2?.status}, dangling 0`);
  else if (noGlobal) console.log('NOT RUN image.prune (--no-global-prune)');
  else if (foreign.length) check('image.prune (dangling) — 실행 보류: 감사 외 dangling 이미지 존재', false, foreign.join(','));
  else {
    const ip = await act('image.prune', {});
    check('image.prune → 감사 dangling 이미지만 삭제', ip.status === 200 && lines(docker('images', '-f', 'dangling=true', '-q')).length === 0, `${dangling.length}개 → 0`);
  }
  check('취소한 빌드 이미지는 끝내 생성되지 않음', !exists('image', `${R}-slow:1`));
  for (const t of ['1', '2']) await act('image.remove', { image: `${R}-app:${t}` });
}

// ── Scenario C: networks and volumes
async function netvol() {
  const used: string[] = JSON.parse(docker('network', 'inspect', ...lines(docker('network', 'ls', '-q')))).flatMap((n: any) => (n.IPAM?.Config ?? []).map((c: any) => c.Subnet));
  let k = 231; while (used.some((u) => u?.startsWith(`10.${k}.`))) k++;
  const sub = `10.${k}.77.0/24`, gw = `10.${k}.77.1`, A = `${R}-netA`, B = `${R}-netB`;
  const net = (n: string) => inspect(n, 'network');
  const c1 = await act('network.create', { name: A, subnet: sub, gateway: gw, lab: 'audit' });
  check('network.create subnet·gateway·라벨 = inspect', c1.status === 200 && net(A)?.IPAM.Config[0].Subnet === sub && net(A)?.IPAM.Config[0].Gateway === gw && net(A)?.Labels[LAB] === 'audit', sub);
  await act('network.create', { name: B, internal: true, lab: 'audit' });
  check('internal 네트워크 생성', net(B)?.Internal === true);
  await act('container.run', { image: 'busybox:latest', name: `${R}-a1`, network: A, aliases: ['svc-a'], cmd: 'sleep 600', lab: 'audit' });
  await act('container.run', { image: 'busybox:latest', name: `${R}-b1`, network: B, cmd: 'sleep 600', lab: 'audit' });
  check('alias·subnet 안의 IP', inspect(`${R}-a1`)?.NetworkSettings.Networks[A]?.Aliases?.includes('svc-a') && inspect(`${R}-a1`)?.NetworkSettings.Networks[A].IPAddress.startsWith(`10.${k}.77.`));
  const probe = (from: string, kind: string, target: string) => act('network.test', { network: `container:${from}`, kind, target });
  const t1 = await probe(`${R}-b1`, 'ping', 'svc-a');
  check('격리: netB → svc-a 실패 (작업도 failed로 기록, 회귀)', t1.j.result?.ok === false && (await jobRow(t1.j.jobId))?.status === 'failed', t1.j.result?.out);
  const cn = await act('network.connect', { network: A, container: `${R}-b1`, aliases: ['bee'] });
  check('connect → inspect에 netA·alias', cn.status === 200 && inspect(`${R}-b1`)?.NetworkSettings.Networks[A]?.Aliases?.includes('bee'));
  const t2 = await probe(`${R}-b1`, 'ping', 'svc-a');
  check('연결 후 ping svc-a 성공·success', t2.j.result?.ok === true && (await jobRow(t2.j.jobId))?.status === 'success');
  const t3 = await probe(`${R}-a1`, 'dns', 'bee');
  check('Docker DNS: 연결 alias bee 해석', t3.j.result?.ok === true && /Address/i.test(t3.j.result.out), t3.j.result?.out);
  const topo = (await api('GET', '/topology')).j;
  check('토폴로지: b1이 netA·netB 모두에 표시', JSON.stringify(topo.containers.find((c: any) => c.name === `${R}-b1`)?.networks?.map((x: any) => x.name).sort()) === JSON.stringify([A, B].sort()));
  check('토폴로지: internal 표시', topo.networks.find((x: any) => x.name === B)?.internal === true);
  await act('network.disconnect', { network: A, container: `${R}-b1` });
  const t4 = await probe(`${R}-b1`, 'ping', 'svc-a');
  check('disconnect 후 다시 격리', t4.j.result?.ok === false && !inspect(`${R}-b1`)?.NetworkSettings.Networks[A]);
  const t5 = await probe(`${R}-b1`, 'ping', '1.1.1.1');
  check('internal 네트워크: 외부 통신 차단', t5.j.result?.ok === false);
  const nr = await act('network.remove', { name: A });
  check('사용 중 네트워크 삭제 → 거부·유지', nr.status >= 400 && !!net(A), nr.j.message);
  for (const c of ['a1', 'b1']) await act('container.remove', { id: `${R}-${c}`, force: true });
  for (const x of [A, B]) { const rr = await act('network.remove', { name: x }); check(`network.remove ${x.slice(R.length + 1)} → 사라짐`, rr.status === 200 && !net(x)); }
  await act('network.create', { name: `${R}-netP`, lab: 'audit' });
  const cand = (JSON.parse(docker('network', 'inspect', ...lines(docker('network', 'ls', '-q')))) as any[]).filter((n) => !['bridge', 'host', 'none'].includes(n.Name) && !Object.keys(n.Containers ?? {}).length);
  const foreignN = cand.filter((n) => n.Labels?.[LAB] !== 'audit');
  if (noGlobal) {
    console.log('NOT RUN network.prune (--no-global-prune)');
    await act('network.remove', { name: `${R}-netP` });
  } else if (foreignN.length) { check('network.prune — 실행 보류: 감사 외 미사용 네트워크 존재', false, foreignN.map((n) => n.Name).join(',')); await act('network.remove', { name: `${R}-netP` }); }
  else { const np = await act('network.prune', {}); check('network.prune → 감사 미사용 네트워크만 삭제', np.status === 200 && !net(`${R}-netP`), np.j.result?.NetworksDeleted?.join(',')); }

  // volume persistence: create → write → remove container → reattach → backup → wipe → restore
  const V = `${R}-vol`, V2 = `${R}-vol2`;
  const vc = await act('volume.create', { name: V, lab: 'audit' });
  check('1. volume.create → CLI에 존재·라벨', vc.status === 200 && inspect(V, 'volume')?.Labels?.[LAB] === 'audit');
  await act('container.run', { image: 'busybox:latest', name: `${R}-w`, volumes: [`${V}:/data`], cmd: 'sleep 600', lab: 'audit' });
  await act('container.exec', { id: `${R}-w`, cmd: 'mkdir -p /data/d && head -c 200000 /dev/urandom > /data/d/blob && echo hello > /data/hello.txt' });
  const sums = () => dockerTry('exec', `${R}-r`, 'sh', '-c', 'cd /data && sha256sum d/blob hello.txt').out;
  const s1 = dockerTry('exec', `${R}-w`, 'sh', '-c', 'cd /data && sha256sum d/blob hello.txt').out;
  check('2. 컨테이너에서 데이터 기록', /d\/blob/.test(s1) && /hello.txt/.test(s1));
  await act('container.remove', { id: `${R}-w`, force: true });
  check('3. 컨테이너 삭제 후에도 볼륨 유지', !inspect(`${R}-w`) && exists('volume', V));
  await act('container.run', { image: 'busybox:latest', name: `${R}-r`, volumes: [`${V}:/data`], cmd: 'sleep 600', lab: 'audit' });
  check('4. 새 컨테이너에서 같은 데이터(SHA-256 동일)', sums() === s1);
  const bk = await act('volume.backup', { name: V });
  const file = bk.j.result?.file as string;
  const tarList = file && existsSync(file) ? execFileSync('tar', ['tzf', file], { encoding: 'utf8' }) : '';
  check('5. backup → tar.gz 생성·사용자 소유·내용 목록 일치', bk.status === 200 && statSync(file).uid === userInfo().uid && tarList.includes('./d/blob') && tarList.includes('./hello.txt'), file && `${basename(file)} sha256 ${sha(readFileSync(file)).slice(0, 16)}`);
  await act('container.exec', { id: `${R}-r`, cmd: 'rm -rf /data/d /data/hello.txt' });
  check('6. 데이터 삭제 확인', !sums().includes('hello.txt'));
  const rs = await act('volume.restore', { name: V, file: basename(file) });
  check('7. restore → SHA-256 원본과 동일', rs.status === 200 && sums() === s1);
  await act('volume.create', { name: V2, lab: 'audit' });
  await act('volume.restore', { name: V2, file: basename(file) });
  check('다른(새) 볼륨으로 복원 → 동일', dockerTry('run', '--rm', '-v', `${V2}:/data`, 'busybox', 'sh', '-c', 'cd /data && sha256sum d/blob hello.txt').out === s1);
  const br = (await api('GET', `/volumes/${V}/browse`)).j;
  check('볼륨 내용 보기 = 실제 파일', br.out?.includes('./hello.txt') && br.out.includes('./d/blob'));
  const nb = await act('volume.backup', { name: `${R}-novol` });
  check('없는 볼륨 백업 → 404, 볼륨이 생기지 않음 (회귀)', nb.status === 404 && !exists('volume', `${R}-novol`), nb.j.message);
  const pb = await act('volume.backup', { name: '/etc' });
  const pbr = await api('GET', `/volumes/${encodeURIComponent('/etc')}/browse`);
  check('볼륨 이름에 호스트 경로 → 400 (회귀: 이전엔 호스트 /etc를 root 컨테이너에 마운트)', pb.status === 400 && pbr.status === 400, `${pb.j.message} / ${pbr.j.message}`);
  const vr = await act('volume.remove', { name: V });
  check('사용 중 볼륨 삭제 → 409·유지', vr.status === 409 && exists('volume', V), vr.j.message);
  await act('container.remove', { id: `${R}-r`, force: true });
  for (const x of [V, V2]) { const rr = await act('volume.remove', { name: x }); check(`volume.remove ${x.slice(R.length + 1)} → 사라짐`, rr.status === 200 && !exists('volume', x)); }
  for (const f of readdirSync(join(workspace, 'backups')).filter((f) => f.startsWith(R))) rmSync(join(workspace, 'backups', f));
  await act('volume.create', { name: `${R}-volP`, lab: 'audit' });
  const candV = lines(docker('volume', 'ls', '-q', '-f', 'dangling=true'));
  const foreignV = candV.filter((v) => inspect(v, 'volume')?.Labels?.[LAB] !== 'audit');
  if (noGlobal) {
    console.log('NOT RUN volume.prune (--no-global-prune)');
    await act('volume.remove', { name: `${R}-volP` });
  } else if (foreignV.length) { check('volume.prune — 실행 보류: 감사 외 미사용 볼륨 존재', false, foreignV.join(',')); await act('volume.remove', { name: `${R}-volP` }); }
  else { const vp = await act('volume.prune', { all: true }); check('volume.prune --all → 감사 미사용 볼륨만 삭제', vp.status === 200 && !exists('volume', `${R}-volP`), vp.j.result?.VolumesDeleted?.join(',')); }
}

// ── Registry: local, then one with htpasswd auth (login → push → pull → logout)
async function registry() {
  const p = await freePort(5100), reg = `${R}-reg`;
  await act('container.run', { image: 'registry:2', name: reg, ports: [`127.0.0.1:${p}:5000`], lab: 'audit' });
  check('로컬 registry 컨테이너 기동', await until(() => fetch(`http://127.0.0.1:${p}/v2/`).then((x) => x.ok).catch(() => false), 30000), `127.0.0.1:${p}`);
  const ref = `127.0.0.1:${p}/${R}/busybox:1`;
  await act('image.tag', { image: 'busybox:latest', target: ref });
  const pu = await waitJob(await act('image.push', { image: ref }));
  const cat = (await api('GET', `/registry/local?port=${p}`)).j;
  const raw = await fetch(`http://127.0.0.1:${p}/v2/${R}/busybox/tags/list`).then((x) => x.json()).catch(() => ({}));
  check('push → success·DAC 카탈로그 = registry API', pu?.status === 'success' && cat.repos?.some((x: any) => x.name === `${R}/busybox` && x.tags?.includes('1')) && raw.tags?.includes('1'), pu?.error);
  dockerTry('rmi', ref);
  const pl = await waitJob(await act('image.pull', { image: ref }));
  check('registry에서 pull → success·이미지 복원', pl?.status === 'success' && exists('image', ref), pl?.error);
  dockerTry('rmi', ref);

  const pw = randomBytes(12).toString('hex');
  const authDir = mkdtempSync(join(tmpdir(), 'dac-audit-auth-'));
  writeFileSync(join(authDir, 'htpasswd'), execFileSync('docker', ['run', '--rm', '--entrypoint', 'htpasswd', 'httpd:2.4-alpine', '-Bbn', 'audit', pw], { encoding: 'utf8' }));
  const pa = await freePort(p + 1), areg = `${R}-areg`, server = `127.0.0.1:${pa}`;
  await act('container.run', { image: 'registry:2', name: areg, ports: [`${server}:5000`], volumes: [`${authDir}:/auth:ro`], lab: 'audit',
    env: { REGISTRY_AUTH: 'htpasswd', REGISTRY_AUTH_HTPASSWD_REALM: 'audit', REGISTRY_AUTH_HTPASSWD_PATH: '/auth/htpasswd' } });
  await until(() => fetch(`http://${server}/v2/`).then((x) => x.status === 401).catch(() => false), 30000);
  const aref = `${server}/${R}/busybox:1`;
  await act('image.tag', { image: 'busybox:latest', target: aref });
  const anon = await waitJob(await act('image.push', { image: aref })); errors.pushDenied = anon?.error;
  check('로그인 전 push → failed (회귀: 이전엔 거부돼도 success)', anon?.status === 'failed' && /authoriz|denied/i.test(anon.error ?? ''), anon?.error);
  const li = await act('registry.login', { server, username: 'audit', password: pw });
  check('registry.login → 성공', li.status === 200 && li.j.result?.ok === true, li.j.message);
  check('login 작업 기록에 비밀번호 없음', !JSON.stringify(await jobRow(li.j.jobId)).includes(pw));
  check('/registry/auth에 로그인한 서버 표시', (await api('GET', '/registry/auth')).j.registries?.includes(server));
  const ap = await waitJob(await act('image.push', { image: aref }));
  check('로그인 후 push → success (회귀: 이전엔 인증 정보를 보내지 않음)', ap?.status === 'success', ap?.error);
  dockerTry('rmi', aref);
  const apl = await waitJob(await act('image.pull', { image: aref }));
  check('로그인 후 pull → success', apl?.status === 'success' && exists('image', aref), apl?.error);
  await act('registry.logout', { server });
  check('logout → 인증 목록에서 제거', !(await api('GET', '/registry/auth')).j.registries?.includes(server));
  const db = ['dac.db', 'dac.db-wal'].map((f) => join(dataDir, f)).filter(existsSync).map((f) => readFileSync(f).toString('latin1')).join('');
  check('DAC DB 어디에도 registry 비밀번호 없음', db.length > 0 && !db.includes(pw));
  dockerTry('rmi', aref);
  for (const c of [reg, areg]) await act('container.remove', { id: c, force: true, volumes: true });
  rmSync(authDir, { recursive: true, force: true });
}

// ── Scenario D: Compose (config = CLI, .env, multiple files, profiles, depends_on/healthcheck, lifecycle)
async function compose() {
  const P = `${R}stack`, dir = `${R}-stack`; projects.add(P);
  const lbl = `{ com.hacknyang.dac.managed: "true", ${LAB}: audit }`;
  await putFile(`${dir}/compose.yaml`, `name: ${P}
x-labels: &labels ${lbl}
services:
  web:
    image: nginx:alpine
    labels: *labels
    ports: ["127.0.0.1::80"]
    volumes: ["./nginx.conf:/etc/nginx/conf.d/default.conf:ro"]
    depends_on: { app: { condition: service_healthy } }
  app:
    image: python:3.13-alpine
    labels: *labels
    command: ["python", "/srv/app.py"]
    volumes: ["./app.py:/srv/app.py:ro"]
    environment: { DB_HOST: db, GREETING: "\${GREETING}" }
    healthcheck: { test: ["CMD", "python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health')"], interval: 2s, timeout: 2s, retries: 30 }
    depends_on: { db: { condition: service_healthy } }
  db:
    image: postgres:16-alpine
    labels: *labels
    environment: { POSTGRES_PASSWORD: "\${DB_PASSWORD}" }
    healthcheck: { test: ["CMD-SHELL", "pg_isready -U postgres"], interval: 2s, timeout: 2s, retries: 30 }
    volumes: ["dbdata:/var/lib/postgresql/data"]
  debug:
    image: busybox:latest
    labels: *labels
    command: ["sleep", "600"]
    profiles: ["debug"]
volumes: { dbdata: { labels: *labels } }
networks: { default: { labels: *labels } }
`);
  await putFile(`${dir}/compose.audit.yaml`, 'services:\n  app:\n    environment: { EXTRA: from-second-file }\n');
  await putFile(`${dir}/.env`, `GREETING=hello-audit\nDB_PASSWORD=${SECRET}\n`);
  await putFile(`${dir}/nginx.conf`, 'server { listen 80; location / { proxy_pass http://app:8000; } }\n');
  await putFile(`${dir}/app.py`, `import http.server, os, socket
class H(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path == '/health':
            self.send_response(200); self.end_headers(); return
        try:
            socket.create_connection((os.environ['DB_HOST'], 5432), 2).close(); s = 'db ok'
        except Exception as e:
            s = 'db fail: %s' % e
        self.send_response(200); self.end_headers()
        self.wfile.write(('%s %s %s' % (s, os.environ.get('GREETING'), os.environ.get('EXTRA'))).encode())
    def log_message(self, *a): pass
http.server.ThreadingHTTPServer(('', 8000), H).serve_forever()
`);
  const abs = join(workspace, dir), files = ['compose.yaml', 'compose.audit.yaml'], b = { dir, file: files, project: P };
  const cfg = await act('compose.config', b);
  const cli = JSON.parse(execFileSync('docker', ['compose', '-p', P, '-f', files[0], '-f', files[1], 'config', '--format', 'json'], { cwd: abs, encoding: 'utf8' }));
  check('compose.config 모델 = docker compose config (CLI)', cfg.j.result?.ok && JSON.stringify(cfg.j.result.model) === JSON.stringify(cli));
  const env = cfg.j.result?.model?.services?.app?.environment ?? {};
  check('.env 보간 + 두 번째 파일 병합', env.GREETING === 'hello-audit' && env.EXTRA === 'from-second-file');
  check('profile 서비스 = CLI와 같은 기본 제외/포함', !!cfg.j.result?.model?.services?.debug === !!cli.services?.debug, `debug in default model: ${!!cli.services?.debug}`);
  const cfgP = await act('compose.config', { ...b, profiles: ['debug'] });
  check('--profile debug → debug 포함', !!cfgP.j.result?.model?.services?.debug);
  await putFile(`${dir}-bad/compose.yaml`, 'services:\n  web:\n    image: nginx:alpine\n    ports: [oops\n');
  const bc = await act('compose.config', { dir: `${dir}-bad` }); errors.composeInvalid = bc.j.result?.error;
  check('잘못된 compose → ok:false·작업 failed (회귀)', bc.j.result?.ok === false && (await jobRow(bc.j.jobId))?.status === 'failed', bc.j.result?.error);

  const up = await waitJob(await act('compose.up', { ...b, wait: true }), 600000);
  check('compose up --wait → success', up?.status === 'success', up?.error);
  const ps = () => lines(dockerTry('compose', '-p', P, 'ps', '-a', '--format', '{{json .}}').out).map((l) => JSON.parse(l));
  const s = ps();
  check('3개 서비스 running, app·db healthy, debug 없음', s.length === 3 && s.every((c: any) => c.State === 'running') && ['app', 'db'].every((x) => s.find((c: any) => c.Service === x)?.Health === 'healthy'), s.map((c: any) => `${c.Service}:${c.State}/${c.Health}`).join(' '));
  const started = (svc: string) => Date.parse(inspect(s.find((c: any) => c.Service === svc)?.Name)?.State.StartedAt);
  check('depends_on 순서: db → app → web', started('db') < started('app') && started('app') < started('web'));
  const hp = dockerTry('compose', '-p', P, 'port', 'web', '80').out;
  const body = await fetch(`http://${hp}/`).then((x) => x.text()).catch((e) => String(e));
  check('요청 흐름 host → web → app → db', body === 'db ok hello-audit from-second-file', body);
  const hashes = cfg.j.result?.hashes ?? {};
  check('선언 = 실행: config-hash 라벨 일치', s.every((c: any) => inspect(c.Name)?.Config.Labels['com.docker.compose.config-hash'] === hashes[c.Service]));
  const topo = (await api('GET', '/topology')).j;
  check('토폴로지: 프로젝트·서비스 3개', ['web', 'app', 'db'].every((x) => topo.containers.some((c: any) => c.project === P && c.service === x)));
  check('작업 기록에 .env 비밀 값 없음', !JSON.stringify(await jobRow(up?.id)).includes(SECRET));
  const upd = await waitJob(await act('compose.up', { ...b, profiles: ['debug'], wait: true }), 300000);
  check('--profile debug up → debug running', upd?.status === 'success' && ps().find((c: any) => c.Service === 'debug')?.State === 'running', upd?.error);
  await waitJob(await act('compose.stop', { ...b, profiles: ['debug'] }));
  check('compose stop → 모두 exited', ps().every((c: any) => c.State === 'exited'), ps().map((c: any) => c.State).join());
  await waitJob(await act('compose.start', { ...b, profiles: ['debug'] }));
  check('compose start → 모두 running', await until(() => ps().every((c: any) => c.State === 'running'), 60000));
  const w0 = started('web');
  await waitJob(await act('compose.restart', { ...b, profiles: ['debug'] }));
  check('compose restart → StartedAt 갱신', started('web') > w0);
  const webName = ps().find((c: any) => c.Service === 'web')?.Name;
  const hp2 = dockerTry('compose', '-p', P, 'port', 'web', '80').out; // an ephemeral host port changes on restart
  const logged = await wsWait(`/logs/${webName}?tail=20`, (m) => /GET \/probe-aud/.test(m.d ?? ''), 40000, () => void until(() => fetch(`http://${hp2}/probe-aud`), 30000)); // again until the restarted server listens
  check('서비스 로그(logs WS)에 방금 보낸 요청이 보임', !!logged);
  const psql = (q: string) => dockerTry('compose', '-p', P, 'exec', '-T', 'db', 'psql', '-U', 'postgres', '-tAc', q);
  await until(() => psql('select 1').code === 0, 30000);
  psql("create table aud(v text); insert into aud values ('persist-aud')");
  const dk = await waitJob(await act('compose.down', { ...b, profiles: ['debug'] }), 300000);
  check('compose down (볼륨 유지) → 컨테이너 없음·볼륨 남음', dk?.status === 'success' && ps().length === 0 && exists('volume', `${P}_dbdata`), dk?.error);
  const re = await waitJob(await act('compose.up', { ...b, wait: true }), 600000);
  check('재배포 후 DB 데이터 유지 (named volume)', re?.status === 'success' && psql('select v from aud').out.trim() === 'persist-aud', re?.error);
  const dn = await waitJob(await act('compose.down', { ...b, profiles: ['debug'], volumes: true }), 300000);
  check('compose down -v → 컨테이너·네트워크·볼륨 제거', dn?.status === 'success' && ps().length === 0 && !exists('network', `${P}_default`) && !exists('volume', `${P}_dbdata`), dn?.error);

  // compose build / pull
  await putFile(`${dir}-b/compose.yaml`, `name: ${P}b\nservices:\n  app:\n    build: .\n    image: ${R}-cb:1\n    labels: ${lbl}\n  cache:\n    image: redis:7-alpine\n    labels: ${lbl}\n`);
  await putFile(`${dir}-b/Dockerfile`, 'FROM busybox:latest\nCMD ["sleep", "600"]\n');
  projects.add(`${P}b`);
  const cbld = await waitJob(await act('compose.build', { dir: `${dir}-b` }));
  check('compose build → 이미지 생성', cbld?.status === 'success' && exists('image', `${R}-cb:1`), cbld?.error);
  const cpl = await waitJob(await act('compose.pull', { dir: `${dir}-b` }));
  const cliPull = spawnSync('docker', ['compose', 'pull'], { cwd: join(workspace, `${dir}-b`) }).status;
  // a build-only image (app) cannot be pulled: plain `docker compose pull` exits 1 too (DAC has no --ignore-buildable option)
  check('compose pull 결과 = CLI 결과 (build 전용 이미지 포함 시 둘 다 실패)', (cpl?.status === 'success') === (cliPull === 0), `DAC ${cpl?.status} / CLI exit ${cliPull}`);
  await putFile(`${dir}-p/compose.yaml`, `name: ${P}p\nservices:\n  cache:\n    image: redis:7-alpine\n    labels: ${lbl}\n`);
  const cpl2 = await waitJob(await act('compose.pull', { dir: `${dir}-p` }));
  check('compose pull (이미지 서비스만) → success', cpl2?.status === 'success', cpl2?.error);
  // cancel an `up --wait` that can never become healthy
  const Pc = `${P}c`; projects.add(Pc);
  await putFile(`${dir}-c/compose.yaml`, `name: ${Pc}\nservices:\n  never:\n    image: busybox:latest\n    command: ["sleep", "600"]\n    labels: ${lbl}\n    healthcheck: { test: ["CMD", "false"], interval: 1s, retries: 1000 }\n`);
  const uc = await act('compose.up', { dir: `${dir}-c`, wait: true });
  await sleep(6000); await api('POST', `/jobs/${uc.j.jobId}/cancel`);
  const ucj = await waitJob(uc, 30000); await sleep(1500);
  check('up --wait 취소 → cancelled·compose 프로세스 없음', ucj?.status === 'cancelled' && spawnSync('pgrep', ['-f', 'compose up -d --wait']).status !== 0, ucj?.status);
  await waitJob(await act('compose.down', { dir: `${dir}-c`, volumes: true }));
}

// ── Scenario E: failure & recovery — a safe config error, detected, explained, fixed in the file, redeployed
async function recovery() {
  const P = `${R}rec`, dir = `${R}-rec`; projects.add(P);
  const port = await freePort(18200);
  const yaml = (img: string) => `name: ${P}\nservices:\n  web:\n    image: ${img}\n    ports: ["127.0.0.1:${port}:80"]\n    labels: { com.hacknyang.dac.managed: "true", ${LAB}: audit }\n`;
  await putFile(`${dir}/compose.yaml`, yaml(`nginx:${R}-typo`));
  const bad = await waitJob(await act('compose.up', { dir, wait: true }), 300000);
  check('E1. 잘못된 이미지 태그로 배포 → failed·서비스 없음', bad?.status === 'failed' && lines(dockerTry('compose', '-p', P, 'ps', '-aq').out).length === 0, bad?.error);
  const cat = (await api('GET', '/content/troubleshooting')).j as any[];
  const log = (await jobRow(bad?.id))?.log ?? bad?.error ?? '';
  const hit = cat.find((t) => t.match?.some((x: string) => new RegExp(x, 'i').test(log)));
  check('E2. 실패 로그 → 원인 안내 pull-not-found', hit?.id === 'pull-not-found', hit?.id ?? '매칭 없음');
  const f = (await api('GET', `/files?path=${dir}/compose.yaml`)).j;
  const fix = await api('PUT', '/files', { path: `${dir}/compose.yaml`, content: yaml('nginx:alpine'), base: f.hash });
  check('E3. Studio 방식 수정(base 해시) → 저장', fix.status === 200, fix.j.message);
  const good = await waitJob(await act('compose.up', { dir, wait: true }), 300000);
  const http = await fetch(`http://127.0.0.1:${port}/`).then((r) => r.status).catch(() => 0);
  check('E4. 재배포 → success·HTTP 200', good?.status === 'success' && http === 200, `${good?.status} ${http}`);
  const dn = await waitJob(await act('compose.down', { dir, volumes: true }));
  check('E5. 정리 → 남은 컨테이너 0', dn?.status === 'success' && lines(dockerTry('compose', '-p', P, 'ps', '-aq').out).length === 0);
}

// ── Templates: copy → up --wait (Compose page defaults) → template verify → down -v
async function templates() {
  const list = (await api('GET', '/templates')).j as any[];
  check('템플릿 수 = templates/ 폴더 (15)', list.length === readdirSync(join(import.meta.dirname, '../../templates')).length, list.length);
  const pickT = arg('tpl', '') ? new Set(arg('tpl', '').split(',')) : null; // --tpl a,b re-runs only those
  for (const t of list.filter((x) => !pickT || pickT.has(x.dir))) {
    const name = `${R}-tpl-${t.dir}`;
    const busy: number[] = [];
    for (const p of t.ports ?? []) if ((await freePort(p)) !== p) busy.push(p);
    if (busy.length) { check(`${t.dir}: BLOCKED — 포트 사용 중`, false, busy.join(',')); continue; }
    const cp = await api('POST', `/templates/${t.dir}/copy`, { name });
    if (cp.status !== 200) { check(`${t.dir}: 복사`, false, cp.j.message); continue; }
    // a copy under its own folder name is its own Compose project, so a template project the user runs is never touched
    const project = cp.j.project as string;
    if (!project.startsWith(R)) { check(`${t.dir}: 복사본이 독립 프로젝트`, false, project); continue; }
    projects.add(project);
    if (t.dir === 'mariadb') { const f = join(workspace, name, 'db_root_password.txt'); check('mariadb: 복사 시 secret 파일 생성(0600, 48자)', existsSync(f) && (statSync(f).mode & 0o777) === 0o600 && readFileSync(f, 'utf8').trim().length === 48); }
    // with --wait, as the button has it: a container that did its work and ended with 0 is a success too
    const up = await waitJob(await act('compose.up', { dir: name, wait: true }), 900000);
    const v = (await api('POST', `/templates/${t.dir}/verify`, { copy: name })).j;
    check(`${t.dir}: up --wait → ${up?.status} · 템플릿 검증 ${v.ok ? '통과' : '실패'}`, up?.status === 'success' && v.ok,
      up?.status !== 'success' ? up?.error : v.results?.filter((r: any) => !r.ok).map((r: any) => `${r.cond} → ${r.detail}`).join('; '));
    const down = await waitJob(await act('compose.down', { dir: name, volumes: true, removeOrphans: true }), 300000);
    const left = docker('ps', '-aq', '--filter', `label=com.docker.compose.project=${project}`);
    check(`${t.dir}: down -v → 남은 컨테이너 0`, down?.status === 'success' && !left, down?.error);
  }
  if (pickT && !pickT.has('three-tier')) return;
  // two copies of one template at the same time: `down -v` of one leaves the other and its data
  const two: { name: string; project: string; port: number }[] = [];
  for (const n of ['one', 'two']) {
    const port = await freePort(18300 + two.length * 10), name = `${R}-${n}`;
    const cp = await api('POST', '/templates/three-tier/copy', { name, port });
    if (cp.status !== 200) { check(`복사본 ${n}`, false, cp.j.message); return; }
    projects.add(cp.j.project); two.push({ name, project: cp.j.project, port });
    const up = await waitJob(await act('compose.up', { dir: name, wait: true }), 600000);
    check(`복사본 ${n}: up --wait → success`, up?.status === 'success', up?.error);
  }
  const [x, y] = two, vols = (p: string) => lines(docker('volume', 'ls', '-q', '--filter', `label=com.docker.compose.project=${p}`));
  const http = (p: number) => fetch(`http://127.0.0.1:${p}/`).then((r) => r.status, () => 0);
  check('복사본 2개 동시 실행: 프로젝트·볼륨 분리, 둘 다 HTTP 200', x.project !== y.project && !vols(x.project).some((v) => vols(y.project).includes(v)) && (await http(x.port)) === 200 && (await http(y.port)) === 200);
  const keep = vols(y.project);
  await waitJob(await act('compose.down', { dir: x.name, volumes: true }), 300000);
  check('한쪽 down -v → 다른 쪽 컨테이너·볼륨·응답 유지', vols(x.project).length === 0 && keep.length > 0 && keep.every((v) => exists('volume', v)) && (await http(y.port)) === 200);
  await waitJob(await act('compose.down', { dir: y.name, volumes: true }), 300000);
}

// ── Monitoring: df / host / events / security view
async function monitoring() {
  const df = (await api('GET', '/docker/system/df')).j;
  const cliDf = lines(docker('system', 'df', '--format', '{{json .}}')).map((l) => JSON.parse(l));
  const cnt = (type: string) => +cliDf.find((x: any) => x.Type === type)?.TotalCount;
  check('system df: 이미지·컨테이너·볼륨 수 = docker system df', df.Images.length === cnt('Images') && df.Containers.length === cnt('Containers') && df.Volumes.length === cnt('Local Volumes'), `${df.Images.length}/${df.Containers.length}/${df.Volumes.length}`);
  const sys = (await api('GET', '/system')).j;
  const memKb = +(/MemTotal:\s+(\d+)/.exec(readFileSync('/proc/meminfo', 'utf8'))?.[1] ?? 0);
  check('/system: 메모리·코어 = /proc·nproc', sys.mem.total === memKb * 1024 && sys.cpu.cores === +execFileSync('nproc', { encoding: 'utf8' }).trim());
  const ev = `${R}-ev`;
  const got = await wsWait('/events', (m) => m.Type === 'volume' && m.Action === 'create' && m.Actor?.ID === ev, 10000, () => setTimeout(() => dockerTry('volume', 'create', '--label', `${LAB}=audit`, ev), 500));
  check('events WS: CLI의 volume create 이벤트 수신', !!got);
  dockerTry('volume', 'rm', ev);
  await act('container.run', { image: 'busybox:latest', name: `${R}-sec`, cmd: 'sleep 600', user: '1000', readOnly: true, noNewPrivileges: true, ports: ['127.0.0.1::8080'], lab: 'audit' });
  const sec = (await api('GET', '/engine/security')).j.find((x: any) => x.name === `${R}-sec`);
  check('보안 점검 표 = inspect (user·read-only·no-new-priv·공개 포트 없음)', sec?.user === '1000' && sec.readOnly === true && sec.noNewPriv === true && sec.privileged === false && sec.publicPorts.length === 0 && sec.socketMount === false);
  await act('container.remove', { id: `${R}-sec`, force: true });
}

// ── Job runner: duplicates, live log stream, history fields, restart persistence is in the shell runbook
async function jobs() {
  const n = `${R}-dup`;
  const rs = await Promise.all([1, 2].map(() => act('container.run', { image: 'busybox:latest', name: n, cmd: 'sleep 60', lab: 'audit' })));
  const sts = await Promise.all(rs.map((r) => jobRow(r.j.jobId)));
  check('동시 중복 실행 → 하나만 성공, 다른 하나는 409·failed', rs.map((r) => r.status).sort().join() === '200,409' && sts.map((j: any) => j.status).sort().join() === 'failed,success');
  const h = (await api('GET', '/jobs?limit=20&action=container.run')).j as any[];
  check('History 목록: 실제 상태·exit code·시간 필드', sts.every((j: any) => h.some((x) => x.id === j.id && x.status === j.status && x.started_at && x.ended_at && x.cli)));
  await act('container.remove', { id: n, force: true });
  const dir = `${R}-wsjob`;
  await putFile(`${dir}/Dockerfile`, `FROM busybox:latest\nRUN sleep 2 && echo marker-${R}\n`);
  const r = await act('build.run', { dir, tag: `${R}-ws:1`, noCache: true, lab: 'audit' });
  let sawLog = false;
  const end = await wsWait(`/jobs/${r.j.jobId}`, (m) => { if ((m.data ?? m.log ?? '').includes(`marker-${R}`)) sawLog = true; return m.type === 'end'; }, 120000);
  check('jobs WS: 실시간 로그 + 종료 이벤트(success)', sawLog && end?.status === 'success', end?.status);
  const done = await jobRow(r.j.jobId);
  await api('POST', `/jobs/${r.j.jobId}/cancel`); await sleep(500);
  check('끝난 작업 취소 요청 → 상태 불변', (await jobRow(r.j.jobId))?.status === done.status);
  await act('image.remove', { image: `${R}-ws:1` });
}

// ── Easy Center: run every step the way its buttons do, then the step's own verify against real state
async function easy() {
  const steps = (await api('GET', '/easy')).j as any[];
  check('Easy 단계 수 = content/easy (20)', steps.length === readdirSync(join(import.meta.dirname, '../../content/easy')).length, steps.length);
  const ports = [...new Set(steps.flatMap((s) => [...(s.prepare ?? []), ...(s.actions ?? [])]).flatMap((a: any) => a.args?.ports ?? []).map((p: string) => +p.split(':').at(-2)!))];
  const busy: number[] = []; for (const p of ports) if ((await freePort(p)) !== p) busy.push(p);
  if (busy.length) { check('Easy: BLOCKED — 실습 포트 사용 중', false, busy.join(',')); return; }
  // fixed names (dac-web, easy-compose, ~/dac-workspace/easy-*): run only on an Engine/workspace with none of the user's lab state
  const mine = [...['ps', 'volume', 'network'].flatMap((k) => lines(dockerTry(...(k === 'ps' ? ['ps', '-aq'] : [k, 'ls', '-q']), '--filter', `label=${LAB}=easy`).out)),
    ...composeNames().filter((p) => ['easy-compose', 'dac-3tier'].includes(p)),
    ...steps.flatMap((x) => x.files ?? []).map((f: any) => f.path).filter((f: string) => existsSync(join(workspace, f)))];
  if (mine.length) { check('Easy: BLOCKED — 기존 Easy 실습 자원·파일 존재 (덮어쓰지 않음)', false, [...new Set(mine)].slice(0, 5).join(',')); return; }
  easyRan = true;
  easyDirs = [...new Set(steps.flatMap((x) => x.files ?? []).map((f: any) => f.path.split('/')[0]))]; // none existed (checked above)
  let ok = 0;
  for (const s of steps) {
    for (const f of s.files ?? []) await api('PUT', '/files', { ...f, overwrite: true });
    const fails: string[] = [];
    // like the UI: "앞 단계 자동 준비" appears only while the step's requirements are unmet
    const pre = (await api('POST', `/easy/${s.id}/verify`)).j;
    for (const a of [...(pre.requires?.ok ? [] : s.prepare ?? []), ...(s.actions ?? [])]) {
      const r = await act(a.id, a.args);
      const j = ACTIONS[a.id]?.job && r.j.jobId ? await waitJob(r, 600000) : null;
      if (r.status >= 400 || (j && j.status !== 'success')) fails.push(`${a.id}: ${r.j.message ?? j?.error}`);
    }
    // a learner re-clicks "확인" after a moment (easy-18 waits for an OOM kill): retry for up to 20 s
    let v = (await api('POST', `/easy/${s.id}/verify`)).j;
    for (let i = 0; i < 10 && !v.verify.ok; i++) { await sleep(2000); v = (await api('POST', `/easy/${s.id}/verify`)).j; }
    if (v.verify.ok) ok++;
    if (s.goals) { // 18: the kernel sometimes leaves OOMKilled false, so there only the three values must be told
      for (let i = 0; i < 5 && v.state !== 'learned'; i++) { await sleep(2000); v = (await api('POST', `/easy/${s.id}/verify`)).j; }
      check(`${s.id}: 학습 목표 ${v.goals.filter((g: any) => g.ok).length}/${v.goals.length}`, v.state === 'learned' || (s.id.startsWith('easy-18') && /종료 코드 \d+, OOMKilled false/.test(v.goals[0].detail)), v.goals.map((g: any) => g.detail).join('; '));
    }
    check(`${s.id}: 동작 → verify ${v.verify.ok ? '통과' : '실패'}`, v.verify.ok, [...fails, ...v.verify.results.filter((x: any) => !x.ok).map((x: any) => `${x.cond} → ${x.detail}`)].join('; '));
  }
  check('진행률 요약 = 실제 통과 단계 수', (await api('GET', '/progress/summary')).j.done === ok, ok);
  const v4 = (await api('POST', '/easy/easy-04-run/verify')).j;
  const st = (await api('GET', '/easy')).j.find((x: any) => x.id === 'easy-04-run')?.progress?.status;
  check('정리 후 재검증 → 실패·stale (버튼이 아닌 실제 상태로 판정)', !v4.verify.ok && st === 'stale', st);
}

// ── Troubleshooting: real error messages from this run against the catalogue
async function trouble() {
  const cat = (await api('GET', '/content/troubleshooting')).j as any[];
  const find = (m: string) => cat.find((t) => t.match?.some((x: string) => new RegExp(x, 'i').test(m)));
  for (const [k, m] of Object.entries(errors)) {
    if (!m) continue;
    const t = find(m);
    check(`실제 오류 → 트러블슈팅 ${EXPECT[k]}: ${k}`, t?.id === EXPECT[k], `${m.slice(0, 90)} → ${t?.id ?? '매칭 없음'}`);
  }
}

// ── Learning / references / daemon.json validation / Docker Hub lookup (public, generic query)
async function content() {
  const learn = (await api('GET', '/content/learn')).j as any[];
  const files = readdirSync(join(import.meta.dirname, '../../content/learn')).filter((f) => f.endsWith('.ko.md'));
  check('학습 모듈 목록 = content/learn 파일 수', learn.length === files.length, `${learn.length}/${files.length}`);
  const bad: string[] = [];
  for (const m of learn) { const r = await api('GET', `/content/learn/${m.id}?lang=ko`); if (r.status !== 200 || !r.j.body) bad.push(m.id); }
  check('학습 모듈 전부 열림(본문 있음)', bad.length === 0, bad.join(','));
  const refs = (await api('GET', '/content/references')).j as any[];
  const used = new Set(Object.values(ACTIONS).flatMap((a) => a.refs));
  check('작업이 가리키는 레퍼런스 ID가 모두 references.yaml에 있음', [...used].every((id) => refs.some((r) => r.id === id)), [...used].filter((id) => !refs.some((r) => r.id === id)).join(','));
  const v1 = (await api('POST', '/engine/validate', { json: '{"log-opts":{"max-size":10}}' })).j;
  const v2 = (await api('POST', '/engine/validate', { json: '{"log-driver":"json-file","log-opts":{"max-size":"10m"}}' })).j;
  const v3 = (await api('POST', '/engine/validate', { json: '{oops' })).j;
  check('daemon.json 검증: 숫자 log-opts 거부·정상 통과·문법 오류 거부', v1.ok === false && v2.ok === true && v3.ok === false, v1.problems?.[0]);
  const hub = await api('GET', '/hub/search?q=nginx');
  const tags = await api('GET', '/hub/tags?repo=nginx');
  check('Docker Hub 검색·태그 조회 (공개 API)', hub.status === 200 && hub.j.results?.some((r: any) => r.repo_name === 'nginx') && tags.status === 200 && tags.j.results?.length > 0, `${hub.status}/${tags.status}`);
}

// ── Scenario F: CLI ↔ GUI sync (no labels needed to be discovered)
async function sync() {
  const c = `${R}-cli`, net = `${R}-clinet`, vol = `${R}-clivol`, tag = `${R}-clitag:1`;
  docker('run', '-d', '--name', c, 'busybox:latest', 'sleep', '600');
  docker('network', 'create', net); docker('volume', 'create', vol); docker('tag', 'busybox:latest', tag);
  check('CLI 컨테이너(라벨 없음) → DAC 목록', await until(async () => (await api('GET', '/docker/containers/json?all=1')).j.some((x: any) => x.Names[0] === '/' + c), 5000));
  check('CLI 네트워크 → DAC 목록', (await api('GET', '/docker/networks')).j.some((x: any) => x.Name === net));
  check('CLI 볼륨 → DAC 목록', (await api('GET', '/docker/volumes')).j.Volumes.some((x: any) => x.Name === vol));
  check('CLI 태그 → DAC 이미지 목록', (await api('GET', '/docker/images/json')).j.some((x: any) => x.RepoTags?.includes(tag)));
  check('CLI 컨테이너 → 토폴로지(standalone)', (await api('GET', '/topology')).j.containers.some((x: any) => x.name === c && !x.project));
  docker('stop', '-t', '1', c);
  check('CLI stop → DAC exited', (await api('GET', `/docker/containers/${c}/json`)).j.State?.Status === 'exited');
  docker('rm', c); docker('network', 'rm', net); docker('volume', 'rm', vol); docker('rmi', tag);
  check('CLI 삭제 → DAC 목록에서 사라짐', !(await api('GET', '/docker/containers/json?all=1')).j.some((x: any) => x.Names[0] === '/' + c) && !(await api('GET', '/docker/networks')).j.some((x: any) => x.Name === net));
  await act('volume.create', { name: `${R}-dacvol`, lab: 'audit' });
  check('DAC 볼륨 → docker volume ls', lines(docker('volume', 'ls', '-q')).includes(`${R}-dacvol`));
  await act('volume.remove', { name: `${R}-dacvol` });
  check('DAC 삭제 → CLI에서 사라짐', !lines(docker('volume', 'ls', '-q')).includes(`${R}-dacvol`));
}

// ── UI level: what the screens show for the same real state
async function ui() {
  const { chromium } = await import('@playwright/test');
  const b = await chromium.launch(); const pg = await b.newPage({ viewport: { width: 1440, height: 1000 } });
  await pg.goto(`${base}/?token=${token}`);
  const c = `${R}-ui`;
  docker('run', '-d', '--name', c, '-e', `API_TOKEN=${SECRET}`, '-e', 'PLAIN=visible', 'busybox:latest', 'sleep', '600');
  await pg.goto(`${base}/#/containers`);
  check('UI: CLI 컨테이너가 목록에 표시', await pg.getByText(c, { exact: true }).first().waitFor({ timeout: 15000 }).then(() => true, () => false));
  await pg.goto(`${base}/#/containers/${c}/inspect`);
  await pg.getByText('docker container inspect').first().waitFor({ timeout: 15000 }).catch(() => {});
  const masked = await pg.locator('main').innerText();
  check('UI: Inspect에서 민감 env 값 기본 숨김·일반 값 표시', !masked.includes(SECRET) && masked.includes('API_TOKEN=••••••') && masked.includes('PLAIN=visible'));
  await pg.getByLabel(/민감해 보이는 환경 변수/).check().catch(() => {});
  check('UI: 사용자가 고르면 값 표시', (await pg.locator('main').innerText()).includes(SECRET));
  await pg.goto(`${base}/#/containers`);
  await pg.getByText(c, { exact: true }).first().waitFor({ timeout: 15000 }).catch(() => {});
  docker('rm', '-f', c);
  check('UI: CLI 삭제가 새로고침 없이 반영', await pg.getByText(c, { exact: true }).first().waitFor({ state: 'detached', timeout: 15000 }).then(() => true, () => false));
  await putFile(`${R}-uicheck/Dockerfile`, 'from busybox:latest as base\nCMD echo hi\n');
  await act('build.check', { dir: `${R}-uicheck` });
  await pg.goto(`${base}/#/history`);
  const failedRow = pg.locator('tr', { hasText: 'Build Checks' }).filter({ hasText: 'failed' }).first();
  check('UI: History에 실패한 Build Checks가 failed로 표시', await failedRow.waitFor({ timeout: 15000 }).then(() => true, () => false));
  // §15 cleanup: the preview must name what the Engine really removes (audit-labelled resources only)
  const L2 = ['--label', 'com.hacknyang.dac.managed=true', '--label', `${LAB}=audit`];
  docker('run', '-d', '--name', `${R}-pz`, ...L2, 'busybox:latest', 'sleep', '600'); docker('pause', `${R}-pz`);
  docker('run', '--name', `${R}-ex`, ...L2, 'busybox:latest', 'true');
  docker('run', '--name', `${R}-anon`, ...L2, '-v', '/data', 'busybox:latest', 'true');
  const anonVol = inspect(`${R}-anon`)?.Mounts?.[0]?.Name;
  docker('network', 'create', ...L2, `${R}-pn`);
  await pg.goto(`${base}/#/engine`); await pg.getByRole('tab', { name: '시스템 정리' }).click();
  const row = pg.locator('tr', { hasText: '중지된 컨테이너' });
  await row.waitFor({ timeout: 15000 });
  const shown = +(await row.locator('td').nth(1).innerText());
  const real = lines(docker('ps', '-aq', '-f', 'status=exited', '-f', 'status=created', '-f', 'status=dead')).length;
  check('정리 미리보기: 중지된 컨테이너 수 = prune 대상 (paused 제외, 회귀)', shown === real, `미리보기 ${shown} / 실제 ${real} (paused 1개 존재)`);
  const managedC = lines(docker('ps', '-aq', '--filter', 'label=com.hacknyang.dac.managed=true')), managedN = lines(docker('network', 'ls', '-q', '--filter', 'label=com.hacknyang.dac.managed=true'));
  const tgt = await pg.getByTestId('lab-targets').innerText();
  check('실습 정리 미리보기 = 실제 대상 (컨테이너·네트워크)', tgt.includes(`컨테이너 ${managedC.length}개`) && tgt.includes(`네트워크 ${managedN.length}개`), tgt);
  const foreignLab = managedC.filter((id) => !['audit', 'easy'].includes(inspect(id)?.Config?.Labels?.[LAB]));
  if (foreignLab.length) check('실습 자원 정리 — 실행 보류: 감사 외 DAC 실습 자원 존재', false, foreignLab.join(','));
  else {
    await pg.getByRole('button', { name: '실습 자원 정리' }).click();
    await pg.getByRole('button', { name: '정리 실행' }).click();
    const gone = await until(() => !inspect(`${R}-pz`) && !inspect(`${R}-ex`) && !inspect(`${R}-anon`) && !exists('network', `${R}-pn`), 20000);
    check('UI 확인 창 → 실습 정리: 미리보기의 컨테이너·네트워크와 익명 볼륨 삭제', gone && !!anonVol && !exists('volume', anonVol!), `anon ${anonVol?.slice(0, 12)}`);
  }
  await b.close();
}

function cleanup() {
  const ids = (f: string[]) => lines(dockerTry(...f).out);
  const E = (f: string[]) => (easyRan ? ids(f) : []); // Easy resources are removed only if this run created them
  for (const p of projects) dockerTry('compose', '-p', p, 'down', '-v', '--remove-orphans');
  const names = lines(dockerTry('ps', '-a', '--format', '{{.Names}}').out).filter((n) => n.startsWith(R));
  for (const id of [...ids(['ps', '-aq', '--filter', `label=${LAB}=audit`]), ...E(['ps', '-aq', '--filter', `label=${LAB}=easy`]), ...names]) dockerTry('rm', '-f', '-v', id);
  for (const p of composeNames().filter((p) => (easyRan && ['easy-compose', 'dac-3tier'].includes(p)) || p.startsWith(R))) dockerTry('compose', '-p', p, 'down', '-v');
  for (const n of [...ids(['network', 'ls', '-q', '--filter', `label=${LAB}=audit`]), ...E(['network', 'ls', '-q', '--filter', `label=${LAB}=easy`]), ...lines(dockerTry('network', 'ls', '--format', '{{.Name}}').out).filter((n) => n.startsWith(R))]) dockerTry('network', 'rm', n);
  for (const v of [...ids(['volume', 'ls', '-q', '--filter', `label=${LAB}=audit`]), ...E(['volume', 'ls', '-q', '--filter', `label=${LAB}=easy`]), ...lines(dockerTry('volume', 'ls', '-q').out).filter((n) => n.startsWith(R))]) dockerTry('volume', 'rm', v);
  if (!process.argv.includes('--keep-images')) {
    for (const ref of lines(docker('images', '--format', '{{.Repository}}:{{.Tag}}'))) if (!imagesBefore.has(ref) && !ref.includes('<none>')) dockerTry('rmi', ref);
    for (const id of lines(docker('images', '-q', '--no-trunc', '-f', 'dangling=true'))) if (!idsBefore.has(id) && inspect(id, 'image')?.Config?.Labels?.[LAB] === 'audit') dockerTry('rmi', id);
  }
  if (workspace) for (const d of [...readdirSync(workspace).filter((d) => d.startsWith(R)), ...(easyRan ? easyDirs : [])]) rmSync(join(workspace, d), { recursive: true, force: true });
}

const SECTIONS: Record<string, () => Promise<void>> = { engine, containers, images, netvol, registry, compose, recovery, templates, monitoring, jobs, easy, content, trouble, sync, ui };
try {
  workspace = (await api('GET', '/meta')).j.workspace;
  mkdirSync(join(workspace, 'backups'), { recursive: true });
  for (const [k, f] of Object.entries(SECTIONS)) {
    if (only && !only.has(k)) continue;
    area = k;
    try { await f(); } catch (e) { check('section crashed', false, (e as Error).stack); }
  }
} finally {
  area = 'cleanup';
  try { cleanup(); } catch (e) { check('cleanup', false, (e as Error).message); }
  const left = lines(dockerTry('ps', '-a', '--format', '{{.Names}}').out).filter((n) => n.startsWith(R));
  check('정리 후 감사 컨테이너 0', left.length === 0, left.join(','));
  const bad = results.filter((r) => !r.ok);
  const byArea = Object.entries(Object.groupBy(results, (r) => r.area)).map(([a, rs]) => `${a} ${rs!.filter((r) => r.ok).length}/${rs!.length}`).join(' · ');
  console.log(`\n${results.length - bad.length}/${results.length} passed  (${byArea})`);
  const out = arg('out', '');
  if (out) { mkdirSync(out, { recursive: true }); writeFileSync(join(out, 'functional-audit.json'), JSON.stringify({ at: new Date().toISOString(), base, run: R, results }, null, 2).replaceAll(SECRET, '•••')); }
  process.exit(bad.length ? 1 : 0); // not exitCode: a section that crashed may leave its browser open, which would keep this process alive
}
