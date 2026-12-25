// What a container may do to its host, read from its inspect answer. The page calls something "fine" by these values, so each one looks at what is
// really in effect, not only at how it is usually written.
const list = (x: any): any[] => (Array.isArray(x) ? x : []);
const LOCAL = /^(127\.|::1$|\[::1\]$|localhost$)/;
/** `/var/run` is a link to `/run` on every current system: both spellings lead to the socket. */
const spellings = (p: string) => [...new Set([p, p.replace(/^\/var\/run(?=\/)/, '/run'), p.replace(/^\/run(?=\/)/, '/var/run')])];
const holds = (dir: string, p: string) => dir === '/' || p === dir || p.startsWith(dir.replace(/\/+$/, '') + '/');

export function exposure(i: any, socketPath = '/var/run/docker.sock') {
  const h = i.HostConfig ?? {}, user = String(i.Config?.User ?? '');
  const sources = list(i.Mounts).filter((m) => m.Type === 'bind' || m.Type === undefined).map((m) => String(m.Source ?? ''));
  const opts = list(h.SecurityOpt).map(String);
  const nnp = opts.map((s) => /^no-new-privileges(?:[:=](.*))?$/.exec(s)).filter(Boolean).at(-1);
  // running: what the Engine published (-P and port ranges have their real numbers there); else what will be published
  const bound = Object.entries<any>((i.State?.Running && i.NetworkSettings?.Ports) || h.PortBindings || {}).flatMap(([k, bs]) => list(bs).map((b) => ({ k, ip: String(b.HostIp ?? ''), port: b.HostPort || '?' })));
  if (h.PublishAllPorts && !i.State?.Running) for (const k of Object.keys(i.Config?.ExposedPorts ?? {})) if (!h.PortBindings?.[k]) bound.push({ k, ip: '', port: '?' });
  return {
    name: String(i.Name ?? '').replace(/^\//, ''), running: !!i.State?.Running, user: user || 'root', root: /^(|root|0+)$/.test(user.split(':')[0]), privileged: !!h.Privileged,
    capAdd: list(h.CapAdd), readOnly: !!h.ReadonlyRootfs, network: h.NetworkMode, pid: h.PidMode, ipc: h.IpcMode,
    socketMount: sources.some((s) => /docker\.sock$/.test(s) || [socketPath, '/var/run/docker.sock'].flatMap(spellings).some((p) => holds(s, p))),
    hostRoot: sources.some((s) => ['/etc/passwd', '/root/.ssh', '/var/lib/docker/x', '/usr/bin/sh', '/boot/x'].some((p) => holds(s, p))),
    devices: list(h.Devices).map((d) => String(d.PathOnHost ?? '')),
    unconfined: opts.flatMap((s) => /^(seccomp|apparmor|label|systempaths)[:=](?:unconfined|disable)$/.exec(s)?.[1] ?? []),
    publicPorts: [...new Set(bound.filter((b) => !LOCAL.test(b.ip)).map((b) => `${b.port}→${b.k}`))],
    noNewPriv: !!nnp && nnp[1]?.toLowerCase() !== 'false',
  };
}
