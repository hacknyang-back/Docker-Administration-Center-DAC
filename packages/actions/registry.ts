// Action Registry — single source for CLI preview, API mapping, privilege, risk, references.
// Shared by the server (execution + history) and the web UI (preview + confirm dialogs).

export type Privilege = 'none' | 'docker-socket' | 'root';
export type Risk = 'read' | 'change' | 'destructive';
export type A = Record<string, any>;
export interface ActionDef {
  id: string;
  title: { ko: string; en: string };
  cli: (a: A) => string;
  api?: (a: A) => string;
  privilege: Privilege;
  risk: Risk;
  impact?: string[];
  refs: string[];
  learn?: string[];
  job?: boolean; // long-running: streamed through the job runner
}

// Characters that do not show as what they are: control characters (a pasted Ctrl-C or line break acts), text direction, zero width.
const HIDDEN = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Cs}\u115f\u1160\u3164\uffa0]/u;
/** `$'…'` with every hidden character written out. `solid`: no white space, comma or double quote stays, so that mask() takes a quoted secret as one word. */
const ansi = (v: string, solid: boolean) => `$'${[...v].map((c) => {
  const n = c.codePointAt(0)!;
  if (c === '\\' || c === "'") return '\\' + c;
  if (!HIDDEN.test(c) && !(solid && /[\s",]/.test(c))) return c;
  return { '\n': '\\n', '\r': '\\r', '\t': '\\t' }[c] ?? (n < 0x80 ? `\\x${n.toString(16).padStart(2, '0')}` : n < 0x10000 ? `\\u${n.toString(16).padStart(4, '0')}` : `\\U${n.toString(16).padStart(8, '0')}`);
}).join('')}'`;
/** Quote for display only (execution always uses argv arrays). */
export const q = (s: unknown) => {
  const v = String(s ?? ''), secret = /[=:]\s*'/.test(v); // NAME='…' must stay readable for mask() in the server: cut into '\'' pieces, the value would be left over
  if (/^[\w@%+=:,./•-]+$/.test(v)) return v;
  if (HIDDEN.test(v)) return ansi(v, secret);
  if (!v.includes("'")) return `'${v}'`;
  if (!/["!]/.test(v)) return `"${v.replace(/[\\$`]/g, '\\$&')}"`; // `!` would call up the shell's history inside "…"
  return secret ? ansi(v, true) : `'${v.replace(/'/g, `'\\''`)}'`;
};
/** A folder the shell must still expand: `~` only works outside the quotes. */
const hostPath = (p: string) => (p.startsWith('~/') ? `~/${q(p.slice(2))}` : q(p));
// Commands the pages show for copying whose folder, project or host name may come from a container's labels.
let workspace = '~/dac-workspace';
/** Where relative folders are (DAC_WORKSPACE), as text for a command. The server and the page each set it once. */
export const setWorkspace = (path: string, home = '') => { workspace = path === `${home}/dac-workspace` ? '~/dac-workspace' : q(path); return workspace; };
export const projectFolder = (dir: string) => (dir.startsWith('/') ? q(dir) : `${workspace}/${q(dir)}`);
export const composeLogs = (project: string) => `docker compose -p ${q(project)} logs -f --tail 100`;
export const probeCmd = (from: string, host: string, port?: string) => `docker run --rm --network ${q(`container:${from}`)} busybox nc -z -w 3 ${q(host)} ${port ?? '<port>'}`;
const flag = (on: unknown, f: string) => (on ? ` ${f}` : '');
const list = (xs: unknown, f: string) => (Array.isArray(xs) ? xs.filter(Boolean).map((x) => ` ${f} ${q(x)}`).join('') : '');
/** What the server runs in the container: a list as it is, text through a shell. */
const command = (c: unknown) => (Array.isArray(c) ? c.map(q).join(' ') : c ? `sh -c ${q(c)}` : '');
/** In the project's folder: relative paths (compose.yaml, .env, the build context) are read from there. */
const inDir = (a: A, cmd: string) => (a.dir ? `cd ${projectFolder(String(a.dir))} && ${cmd}` : cmd);
/** `docker compose` with the project and the files it uses, for one more word (up, watch, …). */
export const composeCmd = (a: A) => `docker compose${a.project ? ` -p ${q(a.project)}` : ''}${list([a.envFile ?? []].flat(), '--env-file')}${list([a.file ?? []].flat(), '-f')}${list(a.profiles, '--profile')}`;
const kv = (o: unknown, f: string) => (o && typeof o === 'object' ? Object.entries(o).filter(([k]) => k).map(([k, v]) => ` ${f} ${q(`${k}=${v}`)}`).join('') : '');
const id = (a: A) => q(a.name ?? a.id);

export const LABEL = 'com.hacknyang.dac';
/** On images DAC builds. Not `managed`: a container inherits its image's labels, and lab.cleanup would take it for a lab container. */
export const BUILT = `${LABEL}.built`;
/** An image DAC built; earlier versions marked them `managed`. */
export const builtByDac = (labels?: Record<string, string> | null) => !!(labels?.[BUILT] || labels?.[`${LABEL}.managed`]);
/** Labels a lab resource really gets (lab/step → com.hacknyang.dac.*): used for execution and the CLI preview alike. */
export const labelsOf = (a: A): Record<string, string> => ({ ...(a.labels ?? {}),
  ...(a.lab ? { [`${LABEL}.managed`]: 'true', [`${LABEL}.lab`]: String(a.lab), ...(a.step ? { [`${LABEL}.step`]: String(a.step) } : {}) } : {}) });

export function runCli(a: A) {
  return 'docker container run' + (a.detach !== false ? ' -d' : '') + flag(a.rm, '--rm') + flag(a.it, '-it') + (a.name ? ` --name ${q(a.name)}` : '') +
    list(a.ports, '-p') + flag(a.publishAll, '-P') + kv(a.env, '-e') + list(a.volumes, '-v') + (a.network ? ` --network ${q(a.network)}` : '') +
    list(a.aliases, '--network-alias') + (a.restart && a.restart !== 'no' ? ` --restart ${q(a.restart)}` : '') + (a.memory ? ` --memory ${q(a.memory)}` : '') +
    (a.cpus ? ` --cpus ${q(a.cpus)}` : '') + (a.pidsLimit ? ` --pids-limit ${q(a.pidsLimit)}` : '') + (a.user ? ` --user ${q(a.user)}` : '') +
    (a.workdir ? ` -w ${q(a.workdir)}` : '') + (a.hostname ? ` --hostname ${q(a.hostname)}` : '') + flag(a.init, '--init') + flag(a.readOnly, '--read-only') +
    list(a.capDrop, '--cap-drop') + list(a.capAdd, '--cap-add') + flag(a.noNewPrivileges, '--security-opt no-new-privileges') + flag(a.privileged, '--privileged') +
    (a.healthCmd ? ` --health-cmd ${q(a.healthCmd)}${a.healthInterval ? ` --health-interval ${q(a.healthInterval)}` : ''}` : '') +
    (a.logDriver ? ` --log-driver ${q(a.logDriver)}` : '') + (a.platform ? ` --platform ${q(a.platform)}` : '') + kv(labelsOf(a), '--label') +
    (a.entrypoint ? ` --entrypoint ${q(a.entrypoint)}` : '') + ` ${q(a.image)}` + (a.cmd ? ' ' + command(a.cmd) : '');
}
/** What a recorded `docker container run …` says about -d and --rm. Only the options runCli writes first: the container's own command may have such words too. */
export const runFlags = (cli: string) => { const m = /^docker container run( -d)?( --rm)?(?= )/.exec(cli); return { detach: !!m?.[1], rm: !!m?.[2] }; };

/** Where backups go unless the workspace was moved (the pages know: GET /api/meta). */
const BACKUPS = '~/dac-workspace/backups';

const C = (x: Omit<ActionDef, 'privilege'> & { privilege?: Privilege }): ActionDef => ({ privilege: 'docker-socket', ...x });
const R = (x: Omit<ActionDef, 'privilege'>): ActionDef => ({ ...x, privilege: 'root' });

const defs: ActionDef[] = [
  // ── Containers
  C({ id: 'container.run', title: { ko: '컨테이너 실행', en: 'Run container' }, cli: runCli, api: () => 'POST /containers/create → POST /containers/{id}/start', risk: 'change', impact: ['container'], refs: ['cli-container-run', 'api-container-create'], learn: ['container-lifecycle'] }),
  ...(['start', 'stop', 'restart', 'pause', 'unpause'] as const).map((v) => C({
    id: `container.${v}`, title: { ko: { start: '시작', stop: '중지', restart: '재시작', pause: '일시정지', unpause: '재개' }[v], en: v[0].toUpperCase() + v.slice(1) },
    cli: (a) => `docker container ${v}${(v === 'stop' || v === 'restart') && (a.t ?? '') !== '' ? ` -t ${q(a.t)}` : ''} ${id(a)}`, api: () => `POST /containers/{id}/${v}`, risk: 'change', refs: [`cli-container-${v}`], learn: ['container-lifecycle'],
  })),
  C({ id: 'container.kill', title: { ko: '강제 종료(신호)', en: 'Kill' }, cli: (a) => `docker container kill${a.signal ? ` -s ${q(a.signal)}` : ''} ${id(a)}`, api: () => 'POST /containers/{id}/kill', risk: 'change', refs: ['cli-container-kill'], learn: ['pid1-signals'] }),
  C({ id: 'container.remove', title: { ko: '컨테이너 삭제', en: 'Remove container' }, cli: (a) => `docker container rm${flag(a.force, '--force')}${flag(a.volumes, '--volumes')} ${id(a)}`, api: () => 'DELETE /containers/{id}?force=&v=', risk: 'destructive', impact: ['container', 'writable-layer', 'anonymous-volumes?'], refs: ['cli-container-rm'], learn: ['container-lifecycle', 'writable-layer'] }),
  C({ id: 'container.rename', title: { ko: '이름 변경', en: 'Rename' }, cli: (a) => `docker container rename ${id(a)} ${q(a.newName)}`, api: () => 'POST /containers/{id}/rename?name=', risk: 'change', refs: ['cli-container-rename'] }),
  C({ id: 'container.update', title: { ko: '자원·재시작 정책 변경', en: 'Update' }, cli: (a) => `docker container update${a.restart ? ` --restart ${q(a.restart)}` : ''}${a.memory ? ` --memory ${q(a.memory)} --memory-swap ${q(a.memory)}` : ''}${a.cpus ? ` --cpus ${q(a.cpus)}` : ''} ${id(a)}`, api: () => 'POST /containers/{id}/update', risk: 'change', refs: ['cli-container-update'], learn: ['resource-limits'] }),
  C({ id: 'container.exec', title: { ko: '명령 실행', en: 'Exec' }, cli: (a) => `docker container exec ${id(a)} ${command(a.cmd)}`, api: () => 'POST /containers/{id}/exec → POST /exec/{id}/start', risk: 'change', refs: ['cli-container-exec'] }),
  C({ id: 'container.commit', title: { ko: '컨테이너를 이미지로(commit)', en: 'Commit' }, cli: (a) => `docker container commit ${id(a)} ${q(a.repo)}`, api: () => 'POST /commit?container=&repo=', risk: 'change', refs: ['cli-container-commit'], learn: ['dockerfile'] }),
  C({ id: 'container.prune', title: { ko: '중지된 컨테이너 정리', en: 'Prune containers' }, cli: (a) => `docker container prune -f${a.label ? ` --filter label=${q(a.label)}` : ''}`, api: () => 'POST /containers/prune', risk: 'destructive', impact: ['stopped containers'], refs: ['cli-container-prune'], learn: ['prune'] }),
  // ── Images
  C({ id: 'image.pull', title: { ko: '이미지 Pull', en: 'Pull image' }, cli: (a) => `docker image pull${a.platform ? ` --platform ${q(a.platform)}` : ''} ${q(a.image)}`, api: () => 'POST /images/create?fromImage=&tag=', risk: 'change', refs: ['cli-image-pull', 'hub-usage'], learn: ['image-layers', 'tag-digest'], job: true }),
  C({ id: 'image.remove', title: { ko: '이미지 삭제', en: 'Remove image' }, cli: (a) => `docker image rm${flag(a.force, '--force')} ${q(a.image)}`, api: () => 'DELETE /images/{name}', risk: 'destructive', impact: ['image', 'tag'], refs: ['cli-image-rm'] }),
  C({ id: 'image.tag', title: { ko: '이미지 태그', en: 'Tag image' }, cli: (a) => `docker image tag ${q(a.image)} ${q(a.target)}`, api: () => 'POST /images/{name}/tag?repo=&tag=', risk: 'change', refs: ['cli-image-tag'], learn: ['tag-digest'] }),
  C({ id: 'image.push', title: { ko: '이미지 Push', en: 'Push image' }, cli: (a) => `docker image push ${q(a.image)}`, api: () => 'POST /images/{name}/push', risk: 'change', refs: ['cli-image-push'], learn: ['registry'], job: true }),
  C({ id: 'image.prune', title: { ko: '이미지 정리', en: 'Prune images' }, cli: (a) => `docker image prune -f${flag(a.all, '-a')}`, api: () => 'POST /images/prune', risk: 'destructive', impact: ['dangling images', 'unused images (-a)'], refs: ['cli-image-prune'], learn: ['prune'] }),
  // ── Networks
  C({ id: 'network.create', title: { ko: '네트워크 생성', en: 'Create network' }, cli: (a) => `docker network create${a.driver && a.driver !== 'bridge' ? ` --driver ${q(a.driver)}` : ''}${a.subnet ? ` --subnet ${q(a.subnet)}` : ''}${a.subnet && a.gateway ? ` --gateway ${q(a.gateway)}` : ''}${a.subnet && a.ipRange ? ` --ip-range ${q(a.ipRange)}` : ''}${flag(a.internal, '--internal')}${flag(a.ipv6, '--ipv6')}${a.parent ? ` -o parent=${q(a.parent)}` : ''}${kv(labelsOf(a), '--label')} ${q(a.name)}`, api: () => 'POST /networks/create', risk: 'change', refs: ['cli-network-create', 'network-drivers'], learn: ['network-drivers'] }),
  C({ id: 'network.remove', title: { ko: '네트워크 삭제', en: 'Remove network' }, cli: (a) => `docker network rm ${id(a)}`, api: () => 'DELETE /networks/{id}', risk: 'destructive', refs: ['cli-network-rm'] }),
  C({ id: 'network.connect', title: { ko: '컨테이너 연결', en: 'Connect' }, cli: (a) => `docker network connect${list(a.aliases, '--alias')}${a.ip ? ` --ip ${q(a.ip)}` : ''} ${q(a.network)} ${q(a.container)}`, api: () => 'POST /networks/{id}/connect', risk: 'change', refs: ['cli-network-connect'], learn: ['docker-dns'] }),
  C({ id: 'network.disconnect', title: { ko: '컨테이너 연결 해제', en: 'Disconnect' }, cli: (a) => `docker network disconnect${flag(a.force, '--force')} ${q(a.network)} ${q(a.container)}`, api: () => 'POST /networks/{id}/disconnect', risk: 'change', refs: ['cli-network-disconnect'] }),
  C({ id: 'network.prune', title: { ko: '네트워크 정리', en: 'Prune networks' }, cli: () => 'docker network prune -f', api: () => 'POST /networks/prune', risk: 'destructive', refs: ['cli-network-prune'] }),
  C({ id: 'network.test', title: { ko: '통신 테스트', en: 'Connectivity test' }, cli: (a) => `docker run --rm --network ${q(a.network)} busybox ${a.kind === 'dns' ? 'nslookup' : a.kind === 'http' ? 'wget -qO- -T 3' : a.kind === 'tcp' ? 'nc -z -w 3' : 'ping -c 2 -W 2'} ${q(a.kind === 'http' ? `http://${a.target}` : a.target)}${a.kind === 'tcp' ? ' ' + q(a.port) : ''}`, api: () => 'POST /containers/create → start → wait → logs', risk: 'change', refs: ['network-overview'], learn: ['docker-dns', 'network-isolation'] }),
  // ── Volumes
  C({ id: 'volume.create', title: { ko: '볼륨 생성', en: 'Create volume' }, cli: (a) => `docker volume create${a.driver && a.driver !== 'local' ? ` --driver ${q(a.driver)}` : ''}${kv(a.driverOpts, '--opt')}${kv(labelsOf(a), '--label')} ${q(a.name)}`, api: () => 'POST /volumes/create', risk: 'change', refs: ['cli-volume-create'], learn: ['volumes'] }),
  C({ id: 'volume.remove', title: { ko: '볼륨 삭제', en: 'Remove volume' }, cli: (a) => `docker volume rm${flag(a.force, '-f')} ${q(a.name)}`, api: () => 'DELETE /volumes/{name}', risk: 'destructive', impact: ['volume data (permanent)'], refs: ['cli-volume-rm'], learn: ['volumes'] }),
  C({ id: 'volume.prune', title: { ko: '볼륨 정리', en: 'Prune volumes' }, cli: (a) => `docker volume prune -f${flag(a.all, '--all')}`, api: () => 'POST /volumes/prune', risk: 'destructive', impact: ['unused volumes (data lost)'], refs: ['cli-volume-prune'], learn: ['prune'] }),
  C({ id: 'volume.backup', title: { ko: '볼륨 백업', en: 'Backup volume' }, cli: (a) => `docker run --rm -v ${q(a.name)}:/data:ro -v ${hostPath(a.dir ?? BACKUPS)}:/backup busybox tar czf /backup/${a.file ? q(a.file) : `${q(a.name)}-$(date -u +%FT%H-%M-%S-%3NZ).tar.gz`} -C /data .`, api: () => 'POST /containers/create (Binds) → start → wait', risk: 'change', refs: ['storage-volumes-backup'], learn: ['volumes'] }),
  C({ id: 'volume.restore', title: { ko: '볼륨 복원', en: 'Restore volume' }, cli: (a) => `docker run --rm -v ${q(a.name)}:/data -v ${hostPath(a.dir ?? BACKUPS)}:/backup:ro busybox tar xzf /backup/${q(a.file)} -C /data`, api: () => 'POST /containers/create (Binds) → start → wait', risk: 'destructive', impact: ['volume files overwritten'], refs: ['storage-volumes-backup'], learn: ['volumes'] }),
  // ── Build
  C({ id: 'build.run', title: { ko: '이미지 빌드', en: 'Build image' }, cli: (a) => inDir(a, `docker buildx build --load${a.tag ? ` -t ${q(a.tag)}` : ''}${a.file ? ` -f ${q(a.file)}` : ''}${a.target ? ` --target ${q(a.target)}` : ''}${a.platform ? ` --platform ${q(a.platform)}` : ''}${flag(a.noCache, '--no-cache')}${kv(a.buildArgs, '--build-arg')}${kv({ [BUILT]: 'true', ...(a.lab ? { [`${LABEL}.lab`]: a.lab } : {}) }, '--label')} --progress=plain ${q(a.context ?? '.')}`), risk: 'change', refs: ['build-overview', 'cli-buildx-build'], learn: ['build-cache', 'multi-stage'], job: true }),
  C({ id: 'build.check', title: { ko: 'Build Checks', en: 'Build checks' }, cli: (a) => inDir(a, `docker build --check${a.file ? ` -f ${q(a.file)}` : ''} .`), risk: 'read', refs: ['build-checks'], learn: ['build-checks'] }),
  C({ id: 'builder.prune', title: { ko: '빌드 캐시 정리', en: 'Prune build cache' }, cli: (a) => `docker buildx prune -f${flag(a.all, '--all')}`, risk: 'destructive', impact: ['build cache'], refs: ['cli-buildx-prune'], learn: ['build-cache'] }),
  // ── Compose
  ...([
    ['up', '배포(up)', (a: A) => `up -d${flag(a.build, '--build')}${flag(a.wait, '--wait')}${flag(a.forceRecreate, '--force-recreate')}${flag(a.removeOrphans, '--remove-orphans')}`, 'change'],
    ['down', '내리기(down)', (a: A) => `down${flag(a.volumes, '--volumes')}${flag(a.removeOrphans, '--remove-orphans')}`, 'destructive'],
    ['stop', '중지(stop)', () => 'stop', 'change'], ['start', '시작(start)', () => 'start', 'change'], ['restart', '재시작(restart)', () => 'restart', 'change'],
    ['pull', '이미지 받기(pull)', () => 'pull', 'change'], ['build', '빌드(build)', () => 'build', 'change'],
  ] as const).map(([v, ko, f, risk]) => C({ id: `compose.${v}`, title: { ko: `Compose ${ko}`, en: `Compose ${v}` }, cli: (a: A) => inDir(a, `${composeCmd(a)} ${f(a)}`), risk: risk as Risk, impact: v === 'down' ? ['containers', 'networks', 'volumes (--volumes)'] : undefined, refs: [`cli-compose-${v}`], learn: ['compose-model'], job: true })),
  C({ id: 'compose.config', title: { ko: 'Compose 설정 검증', en: 'Compose config' }, cli: (a) => inDir(a, `${composeCmd(a)} config --format json`), risk: 'read', refs: ['cli-compose-config'], learn: ['compose-model'] }),
  // ── Registry
  C({ id: 'registry.login', title: { ko: '레지스트리 로그인', en: 'Login' }, cli: (a) => `docker login${a.username ? ` -u ${q(a.username)}` : ''} --password-stdin ${a.server ? q(a.server) : ''}`.trim(), risk: 'change', refs: ['cli-login'], learn: ['registry'] }),
  C({ id: 'registry.logout', title: { ko: '레지스트리 로그아웃', en: 'Logout' }, cli: (a) => `docker logout ${a.server ? q(a.server) : ''}`.trim(), risk: 'change', refs: ['cli-logout'] }),
  // ── System
  C({ id: 'system.prune', title: { ko: '시스템 정리', en: 'System prune' }, cli: (a) => `docker system prune -f${flag(a.all, '-a')}${flag(a.volumes, '--volumes')}`, api: () => 'POST /containers/prune, /images/prune, /networks/prune, /build/prune', risk: 'destructive', impact: ['stopped containers', 'unused networks', 'dangling images', 'build cache'], refs: ['cli-system-prune'], learn: ['prune'] }),
  C({ id: 'lab.cleanup', title: { ko: 'DAC 실습 자원만 정리', en: 'Clean DAC lab resources' }, cli: (a) => { const f = ` --filter label=com.hacknyang.dac.managed=true${a.lab ? ` --filter label=com.hacknyang.dac.lab=${q(a.lab)}` : ''}`; return `docker container rm -f -v $(docker ps -aq${f})\ndocker network rm $(docker network ls -q${f})${a.volumes ? `\ndocker volume rm $(docker volume ls -q${f})` : ''}\n# 라벨이 이미지에서만 온 컨테이너는 DAC가 남깁니다 / DAC keeps containers whose label comes only from their image`; }, api: () => 'GET /containers/json?filters={"label":["com.hacknyang.dac.managed=true"]} → DELETE', risk: 'destructive', impact: ['DAC-labelled containers/networks/volumes'], refs: ['cli-filter'], learn: ['labels'] }),
  C({ id: 'context.use', title: { ko: 'Context 전환', en: 'Use context' }, cli: (a) => `docker context use ${q(a.name)}`, risk: 'change', refs: ['context'], learn: ['context'] }),
  // ── Root (Privileged Helper)
  R({ id: 'install.apt', title: { ko: 'Docker Engine 설치 (APT 저장소)', en: 'Install Docker Engine (apt repo)' }, cli: (a) => installScript(a.version, a.from, a.skipGroup), risk: 'change', refs: ['engine-install-ubuntu'], learn: ['install-structure'], job: true }),
  R({ id: 'postinstall.docker-group', title: { ko: 'docker 그룹에 사용자 추가', en: 'Add user to docker group' }, cli: (a) => `sudo groupadd docker\nsudo usermod -aG docker ${a.user ? q(a.user) : '$USER'}\nnewgrp docker   # 또는 로그아웃 후 다시 로그인`, risk: 'change', refs: ['linux-postinstall', 'security-docker-daemon'], learn: ['docker-group'] }),
  R({ id: 'postinstall.fix-dotdocker', title: { ko: '~/.docker 권한 정리', en: 'Fix ~/.docker ownership' }, cli: () => 'sudo chown "$USER":"$USER" /home/"$USER"/.docker -R\nsudo chmod g+rwx "$HOME/.docker" -R', risk: 'change', refs: ['linux-postinstall'] }),
  ...(['start', 'stop', 'restart', 'enable', 'disable'] as const).map((v) => R({ id: `service.${v}`, title: { ko: `서비스 ${v}`, en: `Service ${v}` }, /* docker.socket starts Docker again at the next request, DAC's own too: stopped means both */ cli: (a) => `sudo systemctl ${v} ${v === 'stop' && (a.unit ?? 'docker') === 'docker' ? 'docker.socket ' : ''}${q(a.unit ?? 'docker')}`, risk: v === 'stop' || v === 'disable' ? 'destructive' : 'change', impact: v === 'stop' || v === 'restart' ? ['running containers stop (unless live-restore)'] : undefined, refs: ['linux-postinstall', 'daemon-start'], learn: ['docker-daemon'] })),
  R({ id: 'uninstall.purge', title: { ko: 'Docker 패키지 제거', en: 'Uninstall packages' }, cli: () => 'sudo apt purge docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin docker-ce-rootless-extras', risk: 'destructive', impact: ['Docker programs (data kept)'], refs: ['engine-install-ubuntu-uninstall'] }),
  R({ id: 'uninstall.data', title: { ko: 'Docker 데이터 영구 삭제', en: 'Delete Docker data' }, cli: () => 'sudo rm -rf /var/lib/docker\nsudo rm -rf /var/lib/containerd', risk: 'destructive', impact: ['ALL images, containers, volumes (permanent)'], refs: ['engine-install-ubuntu-uninstall'] }),
  R({ id: 'uninstall.repo', title: { ko: 'APT 저장소 설정 제거', en: 'Remove apt source' }, cli: () => 'sudo rm /etc/apt/sources.list.d/docker.sources\nsudo rm /etc/apt/keyrings/docker.asc', risk: 'change', refs: ['engine-install-ubuntu-uninstall'] }),
  R({ id: 'daemon.apply', title: { ko: 'daemon.json 적용', en: 'Apply daemon.json' }, cli: () => 'sudo dockerd --validate --config-file /tmp/dac-daemon.json\nsudo cp /etc/docker/daemon.json /etc/docker/daemon.json.dac-bak.<ts>\nsudo install -m <mode> /tmp/dac-daemon.json /etc/docker/daemon.json\nsudo systemctl restart docker', risk: 'change', impact: ['docker restart', 'containers restart unless live-restore'], refs: ['daemon-config', 'logging-configure'], learn: ['daemon-json'], job: true }),
  R({ id: 'daemon.restore', title: { ko: 'daemon.json 백업 복구', en: 'Restore daemon.json' }, cli: () => 'sudo cp /etc/docker/daemon.json.dac-bak.<ts> /etc/docker/daemon.json\nsudo systemctl restart docker', risk: 'change', refs: ['daemon-config'] }),
  R({ id: 'firewall.inspect', title: { ko: '방화벽 체인 조회', en: 'Inspect firewall chains' }, cli: () => 'sudo iptables -S DOCKER-USER\nsudo iptables -t nat -S DOCKER\nsudo ufw status', risk: 'read', refs: ['network-packet-filtering'], learn: ['firewall'] }),
  R({ id: 'journal.docker', title: { ko: 'Docker 서비스 로그', en: 'Docker journal' }, cli: () => 'sudo journalctl -u docker --no-pager -n 80', risk: 'read', refs: ['daemon-troubleshoot'] }),
  R({ id: 'rootless.linger', title: { ko: 'Rootless: linger 활성화', en: 'Enable linger' }, cli: (a) => `sudo loginctl enable-linger ${a.user ? q(a.user) : '$USER'}`, risk: 'change', refs: ['rootless'], learn: ['rootless'] }),
];

/** The official apt-repo install sequence (7.2) — shown verbatim; the helper runs the same steps. */
/** The words of the confirm window: the button is called what it does, and the badge and the list name only what this call really touches. */
export function confirmWords(def: ActionDef, a: A = {}): { run: { ko: string; en: string }; badge: { ko: string; en: string }; impact: string[] } {
  const v = def.id.split('.')[1], vol = !['compose.down', 'lab.cleanup'].includes(def.id) || a.volumes, impact = (def.impact ?? []).filter((i) => vol || !i.startsWith('volumes')).map((i) => (vol ? i : i.replace('/volumes', '')));
  if (def.id === 'lab.cleanup' && !vol) impact.push('anonymous volumes'); // `rm -v` takes them with the container
  const badge = { read: { ko: '조회', en: 'Read only' }, change: { ko: '상태 변경', en: 'Changes state' }, destructive: { ko: '데이터 삭제 · 되돌릴 수 없음', en: 'Deletes data, cannot be undone' } }[def.risk];
  if (def.risk !== 'destructive') return { run: { ko: '실행', en: 'Run' }, badge, impact };
  if (def.id === 'volume.restore') return { run: { ko: '복원 실행', en: 'Restore' }, badge: { ko: '볼륨의 파일을 덮어씀 · 되돌릴 수 없음', en: 'Overwrites files in the volume, cannot be undone' }, impact };
  if (def.id === 'service.stop') return { run: { ko: '중지 실행', en: 'Stop' }, badge: { ko: '실행 중인 컨테이너에 영향', en: 'Affects running containers' }, impact };
  if (def.id === 'service.disable') return { run: { ko: '자동 시작 끄기', en: 'Disable' }, badge: { ko: '부팅할 때 켜지지 않음 · docker 명령을 쓰면 켜짐', en: 'Not started at boot, but by the first docker command' }, impact };
  if (def.id === 'uninstall.purge') return { run: { ko: '제거 실행', en: 'Uninstall' }, badge: { ko: '프로그램 제거 · 데이터는 남음', en: 'Removes programs, keeps the data' }, impact };
  const run = def.id === 'compose.down' ? { ko: '내리기 실행', en: 'Take down' } : ['prune', 'cleanup'].includes(v) ? { ko: '정리 실행', en: 'Clean up' } : { ko: '삭제 실행', en: 'Delete' };
  if (def.id === 'lab.cleanup' && !vol) return { run, badge: { ko: '이름 있는 볼륨은 남음 · 익명 볼륨은 컨테이너와 함께 삭제', en: 'Keeps named volumes, deletes anonymous ones with their containers' }, impact };
  return { run, badge: vol ? badge : { ko: '컨테이너와 네트워크 삭제 · 볼륨은 남음', en: 'Removes containers and networks, keeps volumes' }, impact };
}

export const INSTALL_STEPS: { id: string; helper?: string; title: { ko: string; en: string }; cmd: string; learn: string }[] = [
  { id: 'conflicts', helper: 'install.remove-conflicts', title: { ko: '충돌 패키지 제거', en: 'Remove conflicting packages' }, cmd: 'sudo apt remove $(dpkg --get-selections docker.io docker-compose docker-compose-v2 docker-doc docker-buildx podman-docker containerd runc | cut -f1)', learn: 'Ubuntu 기본 저장소의 docker.io 등은 공식 패키지와 파일이 겹칩니다. 있으면 먼저 지웁니다.' },
  { id: 'update1', helper: 'install.apt-update', title: { ko: '패키지 목록 갱신', en: 'apt update' }, cmd: 'sudo apt update', learn: 'APT가 저장소에서 최신 패키지 목록을 내려받습니다.' },
  { id: 'prereqs', helper: 'install.prereqs', title: { ko: '사전 패키지 설치', en: 'Install prerequisites' }, cmd: 'sudo apt install ca-certificates curl', learn: 'HTTPS 저장소 접근(인증서)과 키 다운로드(curl)에 필요합니다.' },
  { id: 'keyring', helper: 'install.keyring', title: { ko: 'Docker GPG 키 등록', en: 'Add Docker GPG key' }, cmd: 'sudo install -m 0755 -d /etc/apt/keyrings\nsudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc\nsudo chmod a+r /etc/apt/keyrings/docker.asc', learn: 'GPG 키는 내려받은 패키지가 Docker가 서명한 진짜인지 APT가 검증하는 데 쓰입니다.' },
  { id: 'repo', helper: 'install.add-repo', title: { ko: '공식 저장소 등록 (deb822)', en: 'Add apt repository' }, cmd: 'sudo tee /etc/apt/sources.list.d/docker.sources <<EOF\nTypes: deb\nURIs: https://download.docker.com/linux/ubuntu\nSuites: $(. /etc/os-release && echo "${UBUNTU_CODENAME:-$VERSION_CODENAME}")\nComponents: stable\nArchitectures: $(dpkg --print-architecture)\nSigned-By: /etc/apt/keyrings/docker.asc\nEOF', learn: 'deb822 형식 저장소 파일: 어디서(URIs), 어떤 배포판(Suites=jammy), 어떤 채널(stable), 어떤 키로 검증(Signed-By)할지 적습니다.' },
  { id: 'update2', helper: 'install.apt-update', title: { ko: '저장소 반영', en: 'apt update' }, cmd: 'sudo apt update', learn: '새 저장소의 패키지 목록을 읽습니다. 이제 docker-ce가 보입니다.' },
  { id: 'packages', helper: 'install.packages', title: { ko: '패키지 5종 설치', en: 'Install 5 packages' }, cmd: 'sudo apt install docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin', learn: 'Engine(dockerd), CLI, containerd(+runc), Buildx 플러그인, Compose 플러그인을 설치합니다.' },
  { id: 'service', helper: 'install.ensure-running', title: { ko: '서비스 상태 확인', en: 'Check service' }, cmd: 'sudo systemctl status docker\nsudo systemctl start docker   # 중지 상태일 때만', learn: 'Ubuntu에서는 설치 직후 docker.service가 자동으로 시작됩니다.' },
  { id: 'hello', helper: 'install.hello-world', title: { ko: 'hello-world로 검증', en: 'Verify with hello-world' }, cmd: 'sudo docker run hello-world', learn: 'CLI → Daemon → Hub에서 Pull → 컨테이너 생성 → 출력 스트림. Docker의 전체 흐름이 한 번에 실행됩니다.' },
  { id: 'group', helper: 'postinstall.docker-group', title: { ko: 'docker 그룹 (설치 후 작업)', en: 'docker group (post-install)' }, cmd: 'sudo groupadd docker\nsudo usermod -aG docker $USER', learn: 'sudo 없이 docker를 쓰게 해 주지만 root와 같은 권한을 줍니다. 적용하려면 다시 로그인해야 합니다.' },
  { id: 'dac', title: { ko: 'DAC 연결 검증', en: 'DAC connection check' }, cmd: 'curl --unix-socket /var/run/docker.sock http://localhost/version', learn: 'DAC가 Engine API에 직접 접속하여 GET /version, GET /info를 호출합니다.' },
];

/** The commands of the steps that will run: from step `from` on, without the group step when it is left out. */
export function installScript(version?: string, from?: string, skipGroup?: boolean) {
  const steps = INSTALL_STEPS.slice(Math.max(0, INSTALL_STEPS.findIndex((s) => s.id === from))).filter((s) => !(s.id === 'group' && skipGroup));
  return steps.filter((s) => s.id !== 'dac' || steps.length === 1).map((s) => (s.id === 'packages' && version
    ? `sudo apt install ${q(`docker-ce=${version}`)} ${q(`docker-ce-cli=${version}`)} containerd.io docker-buildx-plugin docker-compose-plugin` : s.cmd)).join('\n');
}

export const ACTIONS: Record<string, ActionDef> = Object.fromEntries(defs.map((d) => [d.id, d]));
export const actionList = defs;

/** What pressing "cancel" really does: ends the work, ends it half-done, only stops DAC from waiting, or is not possible. */
export type CancelKind = 'stops' | 'partial' | 'waits' | 'never';
interface CancelInfo { kind: CancelKind; note: { ko: string; en: string } }
const CANCEL: Record<string, CancelInfo> = {
  'install.apt': { kind: 'partial', note: { ko: '진행 중인 단계는 끝까지 실행되고, 다음 단계부터 실행하지 않습니다. 이미 설치된 것은 남습니다.', en: 'The current step runs to its end and no further step starts. What is already installed stays.' } },
  'container.exec': { kind: 'waits', note: { ko: 'DAC가 결과를 기다리는 것만 그만둡니다. 컨테이너 안의 명령은 계속 실행될 수 있습니다.', en: 'DAC only stops waiting for the result. The command may go on inside the container.' } },
  'container.run': { kind: 'waits', note: { ko: 'DAC가 기다리는 것만 그만둡니다. 이미 시작된 컨테이너는 계속 실행됩니다.', en: 'DAC only stops waiting. A container that has started keeps running.' } },
  'image.pull': { kind: 'stops', note: { ko: '다운로드 연결을 끊습니다. 이미 받은 레이어는 남을 수 있습니다.', en: 'The download is cut off. Layers already downloaded may stay.' } },
  'image.push': { kind: 'stops', note: { ko: '업로드 연결을 끊습니다. 이미 올라간 레이어는 레지스트리에 남을 수 있습니다.', en: 'The upload is cut off. Layers already pushed may stay in the registry.' } },
  'network.test': { kind: 'stops', note: { ko: '시험용 컨테이너를 삭제하고 끝냅니다.', en: 'The test container is removed and the test ends.' } },
  'volume.backup': { kind: 'stops', note: { ko: '백업을 멈추고 만들던 파일을 삭제합니다. 원본 볼륨은 그대로입니다.', en: 'The backup stops and its unfinished file is deleted. The volume itself is untouched.' } },
  'volume.restore': { kind: 'partial', note: { ko: '복원을 도중에 멈춥니다. 이미 덮어쓴 파일은 되돌아가지 않아 볼륨에 이전 파일과 복원한 파일이 섞일 수 있습니다.', en: 'The restore stops half-way. Files already overwritten do not come back, so the volume may hold a mix of old and restored files.' } },
  'lab.cleanup': { kind: 'partial', note: { ko: '남은 자원의 삭제를 멈춥니다. 이미 삭제한 것은 돌아오지 않고, 요청한 삭제 하나는 끝까지 처리될 수 있습니다.', en: 'Nothing further is removed. What is already removed does not come back, and the removal in progress may still finish.' } },
};
CANCEL['system.prune'] = CANCEL['lab.cleanup'];
const CLI_PARTIAL: CancelInfo = { kind: 'partial', note: { ko: 'docker 명령을 끝냅니다. 그때까지 만들거나 바꾼 컨테이너·네트워크·볼륨은 그대로 남습니다.', en: 'The docker command is ended. Containers, networks and volumes it had already created or changed stay as they are.' } };
const CLI_STOPS: CancelInfo = { kind: 'stops', note: { ko: 'docker 명령을 끝냅니다. 만들어진 빌드 캐시나 받은 레이어는 남을 수 있습니다.', en: 'The docker command is ended. Build cache or layers it produced may stay.' } };
const ROOT: CancelInfo = { kind: 'never', note: { ko: '관리자(root) 권한으로 실행 중이라 DAC가 중단할 수 없습니다. 끝날 때까지 기다려 주세요.', en: 'It runs as root, so DAC cannot stop it. Please wait until it ends.' } };
const WAITS: CancelInfo = { kind: 'waits', note: { ko: 'DAC가 기다리는 것만 그만둡니다. Engine은 이미 받은 요청을 끝까지 처리할 수 있습니다.', en: 'DAC only stops waiting. The Engine may still carry out the request it received.' } };
export function cancelInfo(id: string, a: A = {}): CancelInfo {
  if (id === 'container.run' && a.detach === false && a.rm) return { kind: 'stops', note: { ko: '컨테이너를 강제로 끝내고 삭제합니다(--rm).', en: 'The container is ended by force and removed (--rm).' } };
  if (CANCEL[id]) return CANCEL[id];
  if (ACTIONS[id]?.privilege === 'root') return ROOT;
  if (/^compose\.(up|down|stop|start|restart)$/.test(id)) return CLI_PARTIAL;
  if (/^(compose|build|builder|registry|context)\./.test(id)) return CLI_STOPS;
  return WAITS;
}
