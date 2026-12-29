// What `docker compose up --wait` cannot tell: Compose ends with an error as soon as any container has ended, also one that did its work and ended with 0,
// and it calls a container ready that runs for a moment and is started again and again. So DAC looks at the containers itself afterwards.

/** A container without a health check has to stay up this long; one that is started again this often while DAC looks will not stay up. */
const STEADY_MS = 2000, RESTARTS = 3, EVERY_MS = 250;
/** The error Compose ends with for a container that ended with 0. */
export const endedWell = (e: unknown) => /\bexited \(0\)\s*$/.test(String((e as { stderr?: string })?.stderr ?? ''));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Waits until each container is healthy, stays up or has ended with 0. Throws for a real failure: another exit code, unhealthy, never started, started again and again. */
export async function settle(ids: string[], inspect: (id: string) => Promise<any>, signal: AbortSignal, say: (s: string) => void) {
  const seen = new Map<string, { restarts: number; start: string; since: number }>();
  for (let open = ids; open.length; await sleep(EVERY_MS)) {
    if (signal.aborted) throw Object.assign(new Error('cancelled'), { code: 'cancelled' });
    const left: string[] = [];
    for (const id of open) {
      const i = await inspect(id), s = i.State ?? {}, name = String(i.Name ?? id).replace(/^\//, ''), restarts = i.RestartCount ?? 0;
      if (i.Config?.Labels?.['com.docker.compose.oneoff'] === 'True') continue; // left by an earlier `docker compose run`: `ps -a` lists it, `up` does not wait for it
      const again = ['always', 'unless-stopped'].includes(i.HostConfig?.RestartPolicy?.Name); // ending is never the end of its work
      const fail = (why: string) => { throw Object.assign(new Error(`${name}: ${why}`), { exitCode: s.ExitCode || 1 }); };
      let m = seen.get(id);
      if (!m || m.start !== s.StartedAt) { const t = Date.parse(s.StartedAt), now = Date.now(); m = { restarts: m?.restarts ?? restarts, start: s.StartedAt, since: t <= now ? t : now }; seen.set(id, m); }
      if (restarts - m.restarts >= RESTARTS) fail(`켜지자마자 끝나 계속 다시 시작하고 있습니다 (종료 코드 ${s.ExitCode ?? '?'}). 로그를 확인하세요`);
      if (s.Status === 'exited' && s.ExitCode === 0 && !again) { say(`[DAC] ${name}: 할 일을 마치고 정상 종료했습니다 (코드 0)\n`); continue; }
      if (s.Status === 'restarting') { left.push(id); continue; }
      if (s.Status !== 'running') fail(s.Status === 'exited' ? `코드 ${s.ExitCode} 로 끝났습니다. 로그를 확인하세요` : `실행 중이 아닙니다 (${s.Status})`);
      const health = s.Health?.Status ?? 'none';
      if (health === 'unhealthy') fail('헬스 체크에 실패했습니다 (unhealthy). 로그를 확인하세요');
      if (health === 'starting' || (health === 'none' && Date.now() - m.since < STEADY_MS)) left.push(id);
    }
    open = left; if (!open.length) return;
  }
}
