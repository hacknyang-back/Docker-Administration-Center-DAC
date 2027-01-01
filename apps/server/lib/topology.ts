// Real topology from the Engine: containers grouped by Compose project (com.docker.compose.* labels),
// with networks, mounts, ports, and app-communication hints found in env vars / bind-mounted config files.
// Hints are evidence only ("config"); they become "verified" only through the network.test tcp probe.
import { lstatSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { peek } from './files.ts';
import { mask } from './mask.ts';
import { api, gone } from '../adapters/docker.ts';

const P = 'com.docker.compose.';
export interface Hint { from: string; to: string; host: string; port?: string; via: 'env' | 'file' | 'cmd'; where: string; text?: string }

// host[:port] preceded by '//', '@', '=', whitespace, quote or start; followed by port, '/', ';', ',', quote, space or end.
// `h` comes from labels and network aliases, which the author of an image chooses: every special character is escaped, or it would be a pattern of theirs.
const hostRe = (h: string) => new RegExp(`(?:^|//|@|=|[\\s"'(,])${h.replace(/[\\^$.*+?()[\]{}|/-]/g, '\\$&')}(?::(\\d{2,5}))?(?=$|[/;,\\s"')?])`, 'm');

/** What one drawing may read in all: it is drawn again on every Docker event, and nothing else is answered meanwhile. */
const budget = () => ({ bytes: 2_000_000 });
/** Small text files under a bind-mount source (file or dir, depth ≤ 2, ≤ 40 files, ≤ 128 KB each). A link inside is not followed: a container can
 *  make one that leads to any file of the user. */
function readTexts(src: string, left = budget()): [string, string][] {
  const out: [string, string][] = [];
  if (src === '/' || /^\/(proc|sys|dev)(\/|$)/.test(src)) return out; // host-root or pseudo-fs mounts: nothing config-like, reads can block
  const walk = (p: string, depth: number) => {
    if (out.length >= 40 || left.bytes <= 0) return;
    try {
      const st = depth ? lstatSync(p) : statSync(p);
      if (st.isDirectory()) { if (depth < 2) for (const e of readdirSync(p).slice(0, 60)) if (!e.startsWith('.') && e !== 'node_modules') walk(join(p, e), depth + 1); return; }
      if (!st.isFile() || st.size === 0 || st.size > 128 * 1024) return;
      const t = peek(p, 128 * 1024, depth > 0); left.bytes -= st.size;
      if (t && !t.includes('\0')) out.push([p, t]);
    } catch { /* unreadable: a data folder of another account, or gone */ }
  };
  walk(src, 0);
  return out;
}

/** Evidence that container `c` talks to a peer: env value, command arg, or a line in a bind-mounted file. */
export function findHints(c: { name: string; env: string[]; cmd: string[]; binds: string[] }, peers: { name: string; dns: string[]; port?: string }[], read = readTexts): Hint[] {
  const hints: Hint[] = [];
  const files = c.binds.flatMap((b) => read(b));
  for (const p of peers) {
    if (p.name === c.name) continue;
    for (const h of p.dns) {
      const re = hostRe(h);
      const hit = (via: Hint['via'], where: string, s: string, text?: string) => { const m = re.exec(s); if (m) { hints.push({ from: c.name, to: p.name, host: h, port: m[1] ?? p.port, via, where, text }); return true; } return false; };
      // env: show only the key, never the value (may hold credentials)
      if (c.env.some((e) => { const i = e.indexOf('='); return i > 0 && hit('env', e.slice(0, i), e.slice(i + 1)); })) break;
      if (hit('cmd', 'command', c.cmd.join(' '))) break;
      if (files.some(([f, t]) => { const lines = t.split('\n'); const n = lines.findIndex((l) => !/^\s*#/.test(l) && re.test(l)); return n >= 0 && hit('file', `${f}:${n + 1}`, lines[n], mask(lines[n]).trim().slice(0, 120)); })) break;
    }
  }
  return hints;
}

export async function topology() {
  const list: any[] = await api('GET', '/containers/json', { query: { all: 1 } });
  const ins: any[] = [];
  // Bound simultaneous socket reads even with hundreds of containers.
  for (let i = 0; i < list.length; i += 12) {
    ins.push(...(await Promise.all(list.slice(i, i + 12).map(c => api('GET', `/containers/${c.Id}/json`).catch(gone)))).filter(Boolean));
  }
  const nets: any[] = await api('GET', '/networks');
  const containers = ins.map((i) => {
    const L = i.Config.Labels ?? {};
    return {
      id: i.Id, started: i.State.StartedAt, name: i.Name.slice(1), image: i.Config.Image, state: i.State.Status as string, health: i.State.Health?.Status as string | undefined,
      project: L[P + 'project'] as string | undefined, service: L[P + 'service'] as string | undefined, number: L[P + 'container-number'],
      workingDir: L[P + 'project.working_dir'], configFiles: L[P + 'project.config_files'], managed: L['com.hacknyang.dac.managed'] === 'true',
      networks: Object.entries<any>(i.NetworkSettings.Networks ?? {}).map(([n, e]) => ({ name: n, ip: e.IPAddress, dns: (e.DNSNames ?? e.Aliases ?? []) as string[] })),
      mounts: (i.Mounts ?? []).map((m: any) => ({ type: m.Type, name: m.Name, source: m.Source, dest: m.Destination, rw: m.RW })),
      // HostConfig records a request, even when creation or binding failed.
      ports: Object.entries<any>((i.State.Running ? i.NetworkSettings.Ports : null) ?? {}).flatMap(([k, bs]) => (bs ?? []).map((b: any) => ({ host: `${b.HostIp || '?'}:${b.HostPort || '?'}`, target: k }))),
      exposed: Object.keys(i.Config.ExposedPorts ?? {}),
      env: (i.Config.Env ?? []) as string[], cmd: [...(i.Config.Entrypoint ?? []), ...(i.Config.Cmd ?? [])] as string[],
    };
  });
  // peers reachable by DNS = containers sharing a user-defined network (the default bridge has no embedded DNS)
  // names come from labels and aliases, so from others: only what can be a host name counts, and not more than a real service has
  const named = (d: string | undefined): d is string => !!d && d.length <= 253 && /^[\w.-]+$/.test(d) && !/^[0-9a-f]{12}$/.test(d);
  const left = budget(), read = (src: string) => readTexts(src, left);
  const hints = containers.flatMap((c) => {
    const common = (n: { name: string }) => !['bridge','host','none'].includes(n.name) && c.networks.some(m => m.name === n.name);
    const peers = containers.filter((p) => p.id !== c.id && p.networks.some(common))
      .map((p) => ({ name: p.name, dns: [...new Set([p.service, ...p.networks.filter(common).flatMap((n) => n.dns)].filter(named))].slice(0, 20), port: p.exposed.find((e) => e.endsWith('/tcp'))?.split('/')[0] }));
    if (!peers.length) return [];
    return findHints({ name: c.name, env: c.env, cmd: c.cmd, binds: c.mounts.filter((m: any) => m.type === 'bind').map((m: any) => m.source) }, peers, read);
  });
  return {
    at: Date.now(),
    containers: containers.map(({ env: _e, cmd: _c, ...rest }) => rest),
    networks: nets.map((n) => ({ name: n.Name, driver: n.Driver, internal: n.Internal, project: n.Labels?.[P + 'project'], subnet: n.IPAM?.Config?.[0]?.Subnet })),
    hints,
  };
}
