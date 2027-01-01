import { expect, it, vi } from 'vitest';

it('prefers the explicit context, refuses fallback to a previous local Engine and recovers', async () => {
  const sh = vi.fn(async (_cmd:string, args:string[]):Promise<string> => args[1] === 'show' ? 'default' : 'unix:///test/named');
  vi.doMock('../../apps/server/lib/exec.ts', () => ({ sh }));
  vi.stubEnv('DAC_DOCKER_SOCK', undefined);
  vi.stubEnv('DOCKER_CONTEXT', 'named');
  vi.stubEnv('DOCKER_HOST', 'unix:///test/host');
  try {
    const d = await import('../../apps/server/adapters/docker.ts');
    await d.refreshContext();
    expect(d.conn()).toMatchObject({ socketPath:'/test/named', contextName:'named' });
    sh.mockResolvedValueOnce('ssh://example.invalid');
    await d.refreshContext();
    expect(d.conn().socketPath).toBe('');
    await expect(d.request('GET','/info')).rejects.toMatchObject({code:'unsupported_context'});
    sh.mockResolvedValueOnce('');
    await d.refreshContext();
    expect(d.conn().socketPath).toBe('');
    vi.stubEnv('DOCKER_CONTEXT', undefined);
    await d.refreshContext();
    expect(d.conn().socketPath).toBe('/test/host');
  } finally { vi.unstubAllEnvs(); vi.doUnmock('../../apps/server/lib/exec.ts'); }
});
