// Local compose.yaml checks with line numbers (docker compose config is authoritative).
import YAML, { isAlias, isMap, isSeq } from 'yaml';
import { dangerousSource, isRemote, publishedWide } from './exposure.ts';
export interface LineDiag { line: number; msg: string; severity?: 'error' | 'warning' | 'info' }

const SERVICE_KEYS = new Set(['image', 'build', 'container_name', 'hostname', 'command', 'entrypoint', 'working_dir', 'user', 'labels', 'platform', 'pull_policy', 'environment', 'env_file', 'ports', 'expose', 'networks', 'network_mode', 'extra_hosts', 'dns', 'volumes', 'tmpfs', 'depends_on', 'healthcheck', 'restart', 'stop_signal', 'stop_grace_period', 'init', 'deploy', 'mem_limit', 'cpus', 'ulimits', 'configs', 'secrets', 'develop', 'profiles', 'extends', 'read_only', 'cap_add', 'cap_drop', 'security_opt', 'privileged', 'logging', 'scale', 'gpus', 'post_start', 'pre_stop', 'devices', 'sysctls', 'stdin_open', 'tty', 'shm_size', 'pid', 'ipc', 'models', 'annotations', 'attach', 'cgroup', 'domainname', 'mac_address', 'oom_score_adj', 'runtime', 'storage_opt', 'userns_mode', 'volumes_from', 'links', 'external_links', 'group_add', 'isolation', 'label_file', 'cpu_shares', 'cpuset', 'mem_reservation', 'memswap_limit', 'pids_limit', 'use_api_socket', 'provider']);
const TOP_KEYS = new Set(['name', 'services', 'networks', 'volumes', 'configs', 'secrets', 'include', 'models', 'version']);
/** More would only slow the editor down; the rest shows up as the first ones are fixed. */
export const MAX_DIAGS = 200;

/** Line number of a position, without counting from the start each time. */
function lineAt(text: string) {
  const starts = [0]; for (let i = text.indexOf('\n'); i >= 0; i = text.indexOf('\n', i + 1)) starts.push(i + 1);
  return (pos?: number) => { let lo = 0, hi = starts.length; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (starts[m] <= (pos ?? 0)) lo = m; else hi = m; } return lo + 1; };
}

/** Local YAML checks with line numbers (docker compose config is authoritative). */
export function lintCompose(text: string): LineDiag[] {
  const out: LineDiag[] = []; let more = 0;
  const add = (line: number, msg: string, severity: LineDiag['severity'] = 'warning') => { if (out.length < MAX_DIAGS) out.push({ line, msg, severity }); else more++; };
  try { check(text, add); } catch (e) { // e.g. thousands of nested brackets: the parser runs out of stack
    out.length = 0; more = 0; add(1, `이 파일은 해석할 수 없습니다 (${e instanceof RangeError ? '너무 깊게 중첩됨' : (e as Error).message.split('\n')[0].slice(0, 200)}).`, 'error');
  }
  if (more) out.push({ line: out.at(-1)!.line, msg: `문제가 많아 처음 ${MAX_DIAGS}개만 표시합니다 (${more}개 더 있음).`, severity: out.some((d) => d.severity === 'error') ? 'error' : 'warning' });
  return out;
}

function check(text: string, add: (line: number, msg: string, severity?: LineDiag['severity']) => void) {
  const lc = lineAt(text);
  if (/\t/.test(text)) text.split('\n').forEach((l, i) => { if (/^\s*\t/.test(l)) add(i + 1, 'YAML 들여쓰기에는 탭을 쓸 수 없습니다 (공백 사용).', 'error'); });
  // no prettyErrors: the line is shown anyway, and they copy the whole line for each error. No uniqueKeys: it compares every key with every other one.
  const doc = YAML.parseDocument(text, { prettyErrors: false, uniqueKeys: false }); let twice = false;
  if (doc.errors.some((e) => /call stack|recursion/i.test(e.message))) throw new RangeError(); // the parser reports it as an error of its own, in the middle of others
  if (!doc.errors.length) YAML.visit(doc, { Map: (_, m) => { const seen = new Set<unknown>(); for (const { key } of m.items as any[]) { const k = key?.value; if (k !== undefined && seen.has(k)) { twice = true; add(lc(key.range?.[0]), `같은 키가 두 번 있습니다: ${k}`, 'error'); } seen.add(k); } } });
  for (const e of doc.errors) add(lc(e.pos?.[0]), e.message.split('\n')[0], 'error');
  if (twice || doc.errors.length || !isMap(doc.contents)) return;
  const real = (n: any): any => (isAlias(n) ? n.resolve(doc) : n);
  const js = (n: any): any => real(n)?.toJS(doc) ?? null;
  const list = (n: any): any[] => { const r = real(n); return isSeq(r) ? r.items : r ? [r] : []; };
  /** Entries of a mapping, with what `<<:` brings in (its line is the one of the `<<`). */
  let merges = 0; // a file can nest merges so that they multiply
  const entries = (n: any, at?: number): { k: any; v: any; line: number }[] => { const m = real(n); return !isMap(m) ? [] : (m.items as any[]).flatMap((p) => {
    const k = p.key?.value, line = at ?? lc(p.key?.range?.[0]);
    return k === '<<' ? list(p.value).flatMap((x) => (++merges > 1000 ? [] : entries(x, line))) : [{ k, v: p.value, line }];
  }); };
  const remote = (v: any, line: number, what: string) => { if (isRemote(v)) add(line, `${what}: 인터넷 주소의 설정을 받아 그대로 실행합니다. 내용을 확인한 파일만 프로젝트 폴더에 두고 쓰세요.`); };
  const bind = (src: unknown, line: number, at: string) => { const d = dangerousSource(src); if (d) add(line, `${at}: ${d === 'socket' ? 'docker.sock 을 넘기면 컨테이너가 호스트의 root 권한을 얻습니다.' : `호스트의 시스템 폴더(${src})를 넘깁니다. 컨테이너가 호스트를 바꿀 수 있습니다.`}`); };

  for (const { k, v, line } of entries(doc.contents)) {
    if (k === 'version') add(line, 'version 은 더 이상 필요 없는 legacy 항목입니다. 지워도 됩니다.');
    else if (!TOP_KEYS.has(k) && !String(k).startsWith('x-')) add(line, `알 수 없는 최상위 키: ${k}`);
    if (k === 'include') for (const x of list(v)) { const j = js(x), at = x?.range ? lc(x.range[0]) : line; for (const f of [j?.path ?? j].flat()) remote(f, at, 'include'); }
    if (k === 'volumes') for (const vol of entries(v)) bind(js(vol.v)?.driver_opts?.device, vol.line, `볼륨 ${vol.k}`);
  }
  for (const s of entries(doc.get('services', true))) for (const { k, v, line } of entries(s.v)) {
    const at = `서비스 ${s.k}`;
    if (!SERVICE_KEYS.has(k) && !String(k).startsWith('x-')) add(line, `${at}: 알 수 없는 키 "${k}"${k === 'port' ? ' (ports 아닌가요?)' : k === 'env' ? ' (environment?)' : ''}`);
    const has = (re: RegExp) => list(v).map(js).filter((x) => typeof x === 'string' && re.test(x));
    if (k === 'ports') for (const it of list(v)) {
      const l = it?.range ? lc(it.range[0]) : line, p = js(it);
      if (typeof it?.value === 'number' || (it?.type === 'PLAIN' && /^[\d.:]+$/.test(String(it.value)))) add(l, '포트는 문자열로 쓰세요: "8080:80" (YAML 60진수 해석 방지)');
      if (p !== null && publishedWide(p)) add(l, `${at}: 포트가 모든 네트워크 인터페이스에 열리고 ufw 규칙도 거치지 않습니다. 이 컴퓨터에서만 쓸 때는 "127.0.0.1:8080:80" 처럼 쓰세요.`);
    }
    if (k === 'privileged' && String(js(v)).toLowerCase() === 'true') add(line, 'privileged: 호스트 전체 권한 — 실습 외에는 피하세요.');
    if (k === 'volumes') for (const it of list(v)) { const m = js(it); bind(typeof m === 'string' ? /^(.*?):(?!-)/s.exec(m)?.[1] : m?.type === 'bind' ? m.source : null, it?.range ? lc(it.range[0]) : line, at); }
    if (['network_mode', 'pid', 'ipc'].includes(k) && js(v) === 'host') add(line, `${at}: ${k}: host 는 호스트와의 격리를 없앱니다.`);
    if (k === 'cap_add') for (const c of has(/^(CAP_)?(ALL|SYS_ADMIN)$/i)) add(line, `${at}: cap_add ${c} 는 privileged 에 가까운 권한입니다. 필요한 capability만 추가하세요.`);
    if (k === 'security_opt') for (const o of has(/unconfined/i)) add(line, `${at}: ${o} 는 커널 보호 기능을 끕니다.`);
    if (k === 'use_api_socket' && js(v) === true) bind('/var/run/docker.sock', line, at);
    if (k === 'extends') remote(js(v)?.file, line, `${at} extends`);
  }
}
