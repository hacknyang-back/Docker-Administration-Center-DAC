// What opens a machine up: published ports, host folders, privileges. One rule for the run dialog, the Compose check and the settings page.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { dangerousSource, isLoopback, isRemote, publishedWide } from '../../packages/lint/exposure.ts';
import { lintCompose, MAX_DIAGS } from '../../packages/lint/compose.ts';
import { lintDockerfile, MAX_FINDINGS, parseDockerfile } from '../../packages/lint/dockerfile.ts';
import { lineDiff } from '../../packages/lint/diff.ts';

const web = (yaml: string) => lintCompose(`services:\n  web:\n    image: nginx\n${yaml.replace(/^/gm, '    ')}\n`);
const templates = join(import.meta.dirname, '../../templates');

describe('published ports', () => {
  it.each(['80', '8080:80', '0.0.0.0:8080:80', '[::]:8080:80', ':8080:80', '192.168.0.5:8080:80', '8080:80/udp', '${PORT:-8080}:80', '${BIND:-0.0.0.0}:8080:80', 8080, { target: 80, published: 8080 }, { target: 80, host_ip: '0.0.0.0' }])('%j is open to the network', (p) => expect(publishedWide(p)).toBe(true));
  it.each(['127.0.0.1:8080:80', '127.0.0.1::80', '127.0.1.5:8080:80/tcp', '[::1]:8080:80', '::1:8080:80', 'localhost:8080:80', '${BIND:-127.0.0.1}:8080:80', '${BIND}:8080:80', '', { target: 80, host_ip: '127.0.0.1' }])('%j is not, or nobody knows', (p) => expect(publishedWide(p)).toBe(false));
  it('loopback addresses', () => { for (const h of ['127.0.0.1', '::1', '[::1]', 'localhost', '127.9.9.9']) expect(isLoopback(h), h).toBe(true); for (const h of ['0.0.0.0', '::', '', undefined, '127.0.0.1.evil.example', '10.0.0.1']) expect(isLoopback(h), String(h)).toBe(false); });
});
it('host folders that hand over the host, however they are spelled', () => {
  for (const s of ['/', '//', '/.', '/home/../etc', '/etc', '/etc/', '/run', '/var/run/', '/var//run', '${D:-/etc}']) expect(dangerousSource(s), s).toBe('system');
  for (const s of ['/var/run/docker.sock', '/run//docker.sock']) expect(dangerousSource(s), s).toBe('socket');
  for (const s of ['./etc', '/home/me/site', '/etcetera', 'data', '~/x', null]) expect(dangerousSource(s), String(s)).toBe(null);
  for (const s of ['oci://r.example/x', 'https://example.com/c.yaml', 'git@github.com:a/b', 'github.com/a/b']) expect(isRemote(s), s).toBe(true);
  expect(isRemote('./common.yaml')).toBe(false);
});

describe('lintCompose warns of what a stranger\'s file may ask for', () => {
  it.each([
    ['ports: ["8080:80"]', '모든 네트워크'], ['ports:\n  - target: 80\n    published: 8080', '모든 네트워크'], ['privileged: true', 'privileged'], ['privileged: "true"', 'privileged'],
    ['volumes: ["/var/run/docker.sock:/s"]', 'docker.sock'], ['volumes: ["/:/host:ro"]', '시스템 폴더'], ['volumes:\n  - { type: bind, source: /etc, target: /x }', '시스템 폴더'], ['use_api_socket: true', 'docker.sock'],
    ['network_mode: host', 'network_mode'], ['pid: host', 'pid'], ['ipc: host', 'ipc'], ['cap_add: [SYS_ADMIN]', 'SYS_ADMIN'], ['cap_add: [ALL]', 'ALL'], ['security_opt: ["seccomp:unconfined"]', 'unconfined'], ['extends: { file: "https://example.com/c.yaml", service: a }', '인터넷 주소'],
  ])('%s', (yaml, msg) => { const d = web(yaml); expect(d.map((x) => x.msg).join('\n')).toContain(msg); expect(d.every((x) => x.severity === 'warning' && x.line >= 4)).toBe(true); });
  it('include, a volume bound to a system folder, and what comes in through an anchor', () => {
    for (const i of ['oci://r.example/x', '[./a.yaml, "git@github.com:a/b"]', '[{ path: https://example.com/c.yaml }]']) expect(lintCompose(`include: ${i}\nservices: {}\n`).map((x) => x.msg).join(), i).toContain('include');
    expect(lintCompose('volumes:\n  v:\n    driver_opts: { type: none, o: bind, device: /etc }\n').map((x) => [x.line, x.msg.includes('/etc')])).toEqual([[2, true]]);
    const d = lintCompose('x-c: &c\n  privileged: true\nservices:\n  web:\n    <<: *c\n    image: a\n'); expect(d.map((x) => [x.line, x.msg.includes('privileged')])).toEqual([[5, true]]);
  });
  it('says nothing about ordinary settings', () => expect(web('ports: ["127.0.0.1:8080:80"]\nvolumes: ["data:/d", "./site:/s:ro", "/var/lib/docker"]\ncap_add: [NET_ADMIN]\nsecurity_opt: ["no-new-privileges:true"]\nprivileged: false')).toEqual([]));
  it.each(readdirSync(templates))('template %s: no warning', (t) => expect(lintCompose(readFileSync(join(templates, t, 'compose.yaml'), 'utf8'))).toEqual([]));
});

describe('a file made to stall or crash the editor', () => {
  const soon = (f: () => void) => { const t = performance.now(); f(); expect(performance.now() - t).toBeLessThan(3000); };
  it.each([1000, 5000, 100_000])('%i nested brackets are one error, not a crash or a list of parser faults', (n) => {
    for (const end of ['', ']'.repeat(n)]) { const d = lintCompose('a: ' + '['.repeat(n) + end); expect(d).toHaveLength(1); expect(d[0]).toMatchObject({ line: 1, severity: 'error', msg: expect.stringContaining('깊게') }); }
  });
  it('the same key twice is an error, as for Compose', () => expect(lintCompose('services:\n  web: { image: a }\n  web: { image: b }\n')).toMatchObject([{ line: 3, severity: 'error' }]));
  it('thousands of problems: the first ones and a note, quickly', () => soon(() => {
    const d = lintCompose(Array.from({ length: 40_000 }, (_, i) => `k${i}: 1`).join('\n')); expect(d).toHaveLength(MAX_DIAGS + 1); expect(d[9].line).toBe(10); expect(d.at(-1)!.msg).toContain('39800');
    expect(lintCompose('services:\n' + '\tx\n'.repeat(40_000)).some((x) => x.severity === 'error' && x.msg.includes('처음'))).toBe(true);
  }));
  it('Dockerfile: 100,000 continued lines, and as many findings', () => soon(() => {
    expect(parseDockerfile('FROM a\nRUN x \\\n' + 'y \\\n'.repeat(100_000) + 'z\n')[1].args.length).toBeGreaterThan(300_000);
    const f = lintDockerfile('MAINTAINER x\n'.repeat(50_000)); expect(f).toHaveLength(MAX_FINDINGS + 1); expect(f.at(-1)).toMatchObject({ rule: 'TooManyFindings', msg: '+49800' });
  }));
  it('Dockerfile saved on Windows (CRLF) is read like any other', () => expect(parseDockerfile('FROM a\r\nRUN b \\\r\n  c\r\n').map((i) => [i.cmd, i.args, i.line])).toEqual([['FROM', 'a', 1], ['RUN', 'b    c', 2]]));
  it('diff of two long files', () => soon(() => {
    const a = Array.from({ length: 20_000 }, (_, i) => `a${i}`), b = a.map((x) => 'b' + x);
    expect(lineDiff(a.join('\n'), b.join('\n'))).toHaveLength(40_000);
    expect(lineDiff(a.join('\n'), a.with(9, 'new').join('\n')).filter((l) => l.op !== ' ')).toEqual([{ op: '-', text: 'a9' }, { op: '+', text: 'new' }]);
  }));
});
