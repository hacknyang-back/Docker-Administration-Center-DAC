// System Adapter: /proc, /sys and read-only commands. Works with no Docker installed.
import { readFileSync, existsSync, statSync } from 'node:fs';
import os from 'node:os';
import { run, sh } from '../lib/exec.ts';

const readOsRelease = () => Object.fromEntries(
  readFileSync('/etc/os-release', 'utf8').split('\n').filter(Boolean).map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, '')]; }));

async function df(path: string) {
  const out = await sh('df', ['-B1', '--output=size,used,avail,target', path]);
  const [size, used, avail, target] = out.split('\n')[1]?.trim().split(/\s+/) ?? [];
  return { path, target, size: +size, used: +used, avail: +avail };
}

export async function systemInfo() {
  const osr = readOsRelease();
  const mem = readFileSync('/proc/meminfo', 'utf8');
  const kb = (k: string) => +(mem.match(new RegExp(`^${k}:\\s+(\\d+)`, 'm'))?.[1] ?? 0) * 1024;
  const nets = Object.entries(os.networkInterfaces()).map(([name, addrs]) => ({ name, addrs: (addrs ?? []).filter((a) => !a.internal).map((a) => `${a.address}/${a.netmask}`) }));
  const [virt, arch, disks] = await Promise.all([sh('systemd-detect-virt'), sh('dpkg', ['--print-architecture']), Promise.all([df('/'), df('/var')])]);
  return {
    os: { name: osr.PRETTY_NAME, id: osr.ID, version: osr.VERSION_ID, codename: osr.UBUNTU_CODENAME || osr.VERSION_CODENAME },
    kernel: os.release(), arch, virt: virt || 'none', hostname: os.hostname(), uptime: os.uptime(),
    cpu: { model: os.cpus()[0]?.model, cores: os.cpus().length, load: os.loadavg() },
    mem: { total: kb('MemTotal'), available: kb('MemAvailable'), swapTotal: kb('SwapTotal'), swapFree: kb('SwapFree') },
    disks, nets, user: os.userInfo().username,
  };
}

let lastCpu = os.cpus().map((c) => c.times);
export function cpuPercent() {
  const now = os.cpus().map((c) => c.times);
  let idle = 0, total = 0;
  now.forEach((t, i) => {
    const p = lastCpu[i] ?? t;
    const d = (k: keyof typeof t) => t[k] - p[k];
    idle += d('idle'); total += d('idle') + d('user') + d('sys') + d('nice') + d('irq');
  });
  lastCpu = now;
  return total ? Math.round((1 - idle / total) * 1000) / 10 : 0;
}

export interface Check { id: string; status: 'ok' | 'warn' | 'fail' | 'info'; value: string; cmd: string; hint?: string; ref?: string }

const SUPPORTED = ['22.04', '24.04', '26.04', '26.10'];
const ARCHES = ['amd64', 'armhf', 'arm64', 's390x', 'ppc64le'];
export const CONFLICTS = ['docker.io', 'docker-compose', 'docker-compose-v2', 'docker-doc', 'docker-buildx', 'podman-docker', 'containerd', 'runc'];

async function dirSize(p: string) {
  if (!existsSync(p)) return null;
  const r = await run('du', ['-sb', p], { timeoutMs: 5000 });
  return r.code === 0 ? +r.stdout.split('\t')[0] : -1; // -1 = exists but unreadable without root
}

async function reach(url: string) {
  const r = await run('curl', ['-sS', '-o', '/dev/null', '-w', '%{http_code}', '--max-time', '6', '-I', url]);
  return r.code === 0 ? r.stdout.trim() : 'ERR';
}

/** 7.1 pre-install checks. Each returns its actual command so the UI can teach it. */
export async function preflight(): Promise<Check[]> {
  const osr = readOsRelease();
  const [arch, sysd, sel, dpkgCe, varDf, dl, hub, td, lockUsers, ufw, iptv, sudoGroup, dockerLib, ctrLib] = await Promise.all([
    sh('dpkg', ['--print-architecture']),
    sh('systemctl', ['--version']),
    run('dpkg', ['--get-selections', ...CONFLICTS]),
    run('dpkg-query', ['-W', '-f=${Status} ${Version}', 'docker-ce']),
    df('/var'),
    reach('https://download.docker.com/linux/ubuntu/gpg'),
    reach('https://registry-1.docker.io/v2/'),
    sh('timedatectl', ['show', '-p', 'NTPSynchronized', '--value']),
    run('fuser', ['/var/lib/dpkg/lock-frontend']),
    sh('systemctl', ['is-active', 'ufw']),
    sh('iptables', ['--version']),
    sh('id', ['-nG']),
    dirSize('/var/lib/docker'), dirSize('/var/lib/containerd'),
  ]);
  const conflicts = sel.stdout.split('\n').filter((l) => /\sinstall$/.test(l)).map((l) => l.split(/\s+/)[0]);
  const installed = dpkgCe.code === 0 && dpkgCe.stdout.startsWith('install ok installed');
  const isUbuntu = osr.ID === 'ubuntu';
  const proxies = ['http_proxy', 'https_proxy', 'HTTP_PROXY', 'HTTPS_PROXY'].filter((k) => process.env[k]);
  const fmt = (b: number | null) => (b === null ? '없음' : b < 0 ? '있음(크기 확인에 root 필요)' : `${(b / 1e9).toFixed(2)} GB`);
  const freeGb = varDf.avail / 1e9;
  return [
    { id: 'os', status: isUbuntu && SUPPORTED.includes(osr.VERSION_ID) ? 'ok' : 'warn', value: `${osr.PRETTY_NAME} (${osr.UBUNTU_CODENAME || osr.VERSION_CODENAME})`, cmd: 'cat /etc/os-release', hint: isUbuntu ? undefined : 'derivative', ref: 'engine-install-ubuntu' },
    { id: 'arch', status: ARCHES.includes(arch) ? 'ok' : 'fail', value: arch, cmd: 'dpkg --print-architecture', ref: 'engine-install-ubuntu' },
    { id: 'kernel', status: 'info', value: os.release(), cmd: 'uname -r' },
    { id: 'systemd', status: sysd ? 'ok' : 'warn', value: sysd.split('\n')[0] || '없음', cmd: 'systemctl --version' },
    { id: 'conflicts', status: conflicts.length ? 'warn' : 'ok', value: conflicts.length ? conflicts.join(', ') : '없음', cmd: `dpkg --get-selections ${CONFLICTS.join(' ')}`, ref: 'engine-install-ubuntu' },
    { id: 'existing', status: installed ? 'info' : 'ok', value: installed ? `docker-ce ${dpkgCe.stdout.split(' ').pop()}` : '설치되지 않음', cmd: 'dpkg -l docker-ce' },
    { id: 'olddata', status: dockerLib !== null || ctrLib !== null ? 'warn' : 'ok', value: `/var/lib/docker: ${fmt(dockerLib)} · /var/lib/containerd: ${fmt(ctrLib)}`, cmd: 'sudo du -sh /var/lib/docker /var/lib/containerd', ref: 'engine-install-ubuntu' },
    { id: 'disk', status: freeGb >= 10 ? 'ok' : 'warn', value: `${freeGb.toFixed(1)} GB 여유 (/var)`, cmd: 'df -h /var' },
    { id: 'network', status: dl !== 'ERR' && hub !== 'ERR' ? 'ok' : 'fail', value: `download.docker.com: ${dl} · registry-1.docker.io: ${hub}${proxies.length ? ' · proxy: ' + proxies.join(',') : ''}`, cmd: 'curl -I https://download.docker.com/linux/ubuntu/gpg' },
    { id: 'time', status: td === 'yes' ? 'ok' : 'warn', value: td === 'yes' ? 'NTP 동기화됨' : 'NTP 동기화 안 됨', cmd: 'timedatectl' },
    { id: 'aptlock', status: lockUsers.stdout.trim() ? 'warn' : 'ok', value: lockUsers.stdout.trim() ? `사용 중 (PID ${lockUsers.stdout.trim()})` : '사용 가능', cmd: 'sudo fuser /var/lib/dpkg/lock-frontend' },
    { id: 'firewall', status: ufw === 'active' ? 'warn' : 'info', value: `ufw: ${ufw || 'inactive'} · ${iptv || 'iptables 정보 없음(root 필요할 수 있음)'}`, cmd: 'sudo ufw status; iptables --version', ref: 'network-packet-filtering' },
    { id: 'sudo', status: sudoGroup.split(' ').includes('sudo') ? 'ok' : 'fail', value: sudoGroup.split(' ').includes('sudo') ? 'sudo 그룹 소속' : 'sudo 그룹 아님', cmd: 'id -nG' },
  ];
}

/** Compose and Buildx are programs of their own that the docker command calls. `missing`: only when the CLI itself says that it does not know them (no answer is
 *  not "missing"). The command follows the Docker that is there: Docker's own packages do not go with Ubuntu's docker.io, apt would remove one of them. */
export async function plugins() {
  const [c, b] = await Promise.all([run('docker', ['compose', 'version', '--short'], { timeoutMs: 8000 }), run('docker', ['buildx', 'version'], { timeoutMs: 8000 })]);
  const compose = c.code === 0 ? c.stdout.trim() || null : null, buildx = b.code === 0 ? b.stdout.trim().split(' ')[1] ?? null : null;
  const unknown = (r: { code: number; stderr: string }) => r.code !== 0 && /unknown (?:shorthand )?flag|unknown command|is not a docker command/i.test(r.stderr);
  const off = [...(unknown(c) ? ['Compose'] : []), ...(unknown(b) ? ['Buildx'] : [])];
  if (!off.length) return { compose, buildx, missing: null };
  const have = (await run('dpkg-query', ['-W', '-f=${Package} ${db:Status-Status}\n', 'docker-ce', 'docker.io'], { timeoutMs: 8000 })).stdout.split('\n');
  const names: Record<string, string> | null = have.includes('docker-ce installed') ? { Compose: 'docker-compose-plugin', Buildx: 'docker-buildx-plugin' } : have.includes('docker.io installed') ? { Compose: 'docker-compose-v2', Buildx: 'docker-buildx' } : null;
  return { compose, buildx, missing: { names: off, cmd: names && `sudo apt update && sudo apt install -y ${off.map((n) => names[n]).join(' ')}` } };
}

/** Desktop / Rootless / group diagnostics (7.6, 7.8, 5.3). */
export async function diagnostics() {
  const user = os.userInfo().username;
  const [virt, kvmMods, groupLine, procGroups, newuidmap, rootlessTool, subuid] = await Promise.all([
    sh('systemd-detect-virt'), sh('sh', ['-c', 'lsmod | grep -E "^kvm" | cut -d" " -f1']),
    sh('getent', ['group', 'docker']), sh('id', ['-nG']),
    sh('which', ['newuidmap']), sh('which', ['dockerd-rootless-setuptool.sh']),
    Promise.resolve(existsSync('/etc/subuid') ? readFileSync('/etc/subuid', 'utf8') : ''),
  ]);
  const members = groupLine.split(':')[3]?.split(',').filter(Boolean) ?? [];
  const sub = subuid.split('\n').find((l) => l.startsWith(user + ':'));
  return {
    group: { exists: !!groupLine, member: members.includes(user), activeInProcess: procGroups.split(' ').includes('docker') },
    desktop: {
      virt: virt || 'none', nested: virt && virt !== 'none' ? true : false, kvm: existsSync('/dev/kvm'), kvmModules: kvmMods.split('\n').filter(Boolean),
      memGb: Math.round(os.totalmem() / 1e9), desktopEnv: process.env.XDG_CURRENT_DESKTOP || '',
    },
    rootless: { uidmap: !!newuidmap, setupTool: !!rootlessTool, subuid: sub ? +sub.split(':')[2] : 0, xdgRuntime: process.env.XDG_RUNTIME_DIR || '' },
    sockets: { system: existsSync('/var/run/docker.sock') ? statSync('/var/run/docker.sock').mode.toString(8) : null },
  };
}
