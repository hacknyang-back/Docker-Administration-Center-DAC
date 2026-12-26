// The Security page calls a container "fine" by these values: each spelling below was once missed or is what the Engine really answers.
import { describe, expect, it } from 'vitest';
import { exposure } from '../../apps/server/lib/exposure.ts';

const of = (host: object = {}, o: any = {}) => exposure({ Name: '/c', Config: { User: '', ...o.config }, HostConfig: host, State: { Running: !!o.ports }, NetworkSettings: { Ports: o.ports }, Mounts: (o.binds ?? []).map((Source: string) => ({ Type: 'bind', Source })) });
describe('exposure', () => {
  it('root in every spelling', () => { for (const [u, r] of [['', true], ['root', true], ['0', true], ['0:0', true], ['root:app', true], ['00', true], ['1000', false], ['app', false], ['1000:0', false]] as const) expect([u, of({}, { config: { User: u } }).root]).toEqual([u, r]); });
  it('the Docker socket, also through its folder, /run and the whole host', () => {
    for (const s of ['/var/run/docker.sock', '/run/docker.sock', '/var/run', '/run', '/', '/var', '/srv/other/docker.sock']) expect([s, of({}, { binds: [s] }).socketMount]).toEqual([s, true]);
    for (const s of ['/run/app', '/srv', '/var/runner', '/home/u/run']) expect([s, of({}, { binds: [s] }).socketMount]).toEqual([s, false]);
  });
  it('folders that rule the host', () => {
    for (const s of ['/', '/etc', '/root', '/var/lib/docker', '/var/lib', '/usr', '/boot']) expect([s, of({}, { binds: [s] }).hostRoot]).toEqual([s, true]);
    for (const s of ['/home/u/site', '/etc/nginx', '/srv/data', '/usr/share/fonts']) expect([s, of({}, { binds: [s] }).hostRoot]).toEqual([s, false]);
  });
  it('no-new-privileges only when it is on', () => {
    for (const [s, on] of [['no-new-privileges', true], ['no-new-privileges:true', true], ['no-new-privileges=true', true], ['no-new-privileges:false', false], ['no-new-privileges=false', false]] as const) expect([s, of({ SecurityOpt: [s] }).noNewPriv]).toEqual([s, on]);
    expect(of().noNewPriv).toBe(false);
  });
  it('switched-off protection and shared namespaces are passed on', () => {
    expect(of({ SecurityOpt: ['seccomp=unconfined', 'apparmor:unconfined', 'label=disable'], PidMode: 'host', IpcMode: 'host', Devices: [{ PathOnHost: '/dev/sda' }] }))
      .toMatchObject({ unconfined: ['seccomp', 'apparmor', 'label'], pid: 'host', ipc: 'host', devices: ['/dev/sda'] });
    expect(of({ SecurityOpt: ['seccomp=/p.json'] }).unconfined).toEqual([]);
  });
  it('ports everyone in the network reaches: what the Engine published, and what a stopped container will publish', () => {
    const b = (HostIp: string, HostPort = '80') => [{ HostIp, HostPort }];
    expect(of({}, { ports: { '80/tcp': [{ HostIp: '0.0.0.0', HostPort: '32768' }, { HostIp: '::', HostPort: '32768' }], '81/tcp': null } }).publicPorts).toEqual(['32768→80/tcp']);
    for (const ip of ['127.0.0.1', '127.0.0.2', '::1', '[::1]', 'localhost']) expect([ip, of({}, { ports: { '80/tcp': b(ip) } }).publicPorts]).toEqual([ip, []]);
    expect(of({ PortBindings: { '80/tcp': b('') } }).publicPorts).toEqual(['80→80/tcp']);
    expect(of({ PublishAllPorts: true }, { config: { ExposedPorts: { '443/tcp': {} } } }).publicPorts).toEqual(['?→443/tcp']);
  });
});
