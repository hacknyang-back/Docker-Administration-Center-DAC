// Container security table (GET /api/engine/security): each check says yes, no, or that it is not known. A missing answer is never "good".
type Verdict = boolean | undefined;
const root = (c: any): Verdict => (typeof c.root === 'boolean' ? c.root : typeof c.user === 'string' ? /^(root|0*)$/.test(c.user.split(':')[0].trim()) : undefined);
const some = (xs: unknown): Verdict => (Array.isArray(xs) ? xs.length > 0 : undefined);
const flag = (v: unknown): Verdict => (typeof v === 'boolean' ? v : undefined);
const not = (v: Verdict): Verdict => (v === undefined ? undefined : !v);
const host = (...modes: unknown[]): Verdict => (modes.includes('host') ? true : modes.some((m) => m === undefined) ? undefined : false);

/** [name, true = needs attention / false = fine / undefined = unknown, what to do, what was found] */
export const CHECKS: [string, (c: any) => Verdict, string, ((c: any) => string)?][] = [
  ['root 사용자로 실행', root, 'USER 지시어로 일반 사용자 지정', (c) => c.user],
  ['--privileged', (c) => flag(c.privileged), '호스트 장치 전체 접근 — 꼭 필요한 capability만 --cap-add'],
  ['capability 추가', (c) => some(c.capAdd), '추가한 권한이 정말 필요한지 확인', (c) => c.capAdd.join(', ')],
  ['docker.sock 마운트', (c) => flag(c.socketMount), '컨테이너가 호스트 root 권한을 얻을 수 있음'],
  ['호스트 시스템 폴더 마운트', (c) => flag(c.hostRoot), '/ 나 시스템 폴더 대신 필요한 폴더 하나만 연결'],
  ['호스트 장치', (c) => some(c.devices), '--device 로 넘긴 장치가 정말 필요한지 확인', (c) => c.devices.join(', ')],
  ['호스트 네트워크/PID/IPC', (c) => host(c.network, c.pid, c.ipc), '격리가 해제됨', (c) => ['network', 'pid', 'ipc'].filter((k) => c[k] === 'host').join(', ')],
  ['seccomp/AppArmor 해제', (c) => some(c.unconfined), 'unconfined 를 빼고 기본 프로필을 사용', (c) => c.unconfined.join(', ')],
  ['쓰기 가능한 루트 FS', (c) => not(flag(c.readOnly)), '--read-only + 필요한 경로만 tmpfs/볼륨'],
  ['0.0.0.0 포트 게시', (c) => some(c.publicPorts), '127.0.0.1:포트 로 바인딩 (ufw를 우회함)', (c) => c.publicPorts.join(', ')],
  ['no-new-privileges 없음', (c) => not(flag(c.noNewPriv)), '--security-opt no-new-privileges'],
];
