// Easy Center verification: judged from real Docker/host state, never from "button was clicked".
import { existsSync } from 'node:fs';
import { api, engineState, execCollect, gone } from '../adapters/docker.ts';
import { diagnostics } from '../adapters/system.ts';
import { sh } from './exec.ts';
import { WORKSPACE } from './store.ts';
import { join } from 'node:path';

export interface Cond { [k: string]: any }
export interface CondResult { cond: string; ok: boolean; detail?: string }

// Only a 404 means "absent". Daemon down / no permission must fail the check, not pass "container.absent" (Easy cleanup).
const found = (p: string) => api('GET', p).then(() => true, (e) => gone(e) ?? false);
const imgExists = (ref: string) => found(`/images/${encodeURIComponent(ref.includes(':') || ref.includes('@') ? ref : ref + ':latest')}/json`);
const ctr = async (name: string) => { try { return await api('GET', `/containers/${encodeURIComponent(name)}/json`); } catch (e) { return gone(e); } };

export async function httpCheck(url: string, timeoutMs = 4000, max = 4000) {
  const u = URL.canParse(url) ? new URL(url) : null; // a refused URL is a bad request (400), not a server error
  if (!u || !['127.0.0.1', 'localhost'].includes(u.hostname)) throw Object.assign(new Error('only localhost URLs'), { statusCode: 400 });
  const t0 = Date.now();
  try {
    // not followed, like `curl -I` in the labs: a redirect could otherwise lead past the localhost-only check above
    const r = await fetch(url, { signal: AbortSignal.timeout(timeoutMs), redirect: 'manual' });
    let body = ''; const text = new TextDecoder();
    for await (const d of r.body ?? []) { body += text.decode(d, { stream: true }); if (body.length >= max) { body = body.slice(0, max); break; } } // no further: a container's page may never end
    return { ok: true, status: r.status, ms: Date.now() - t0, body, headers: Object.fromEntries(r.headers) };
  } catch (e) { return { ok: false, status: 0, ms: Date.now() - t0, body: String((e as Error).cause ?? e), headers: {} }; }
}

const label = (c: Cond) => { if (typeof c === 'string') return c; const [k, v] = Object.entries(c)[0] ?? ['', '']; return `${k}: ${typeof v === 'object' ? JSON.stringify(v) : v}`; };

export async function evalCond(c: Cond): Promise<CondResult> {
  const [k, v] = Object.entries(c)[0] ?? ['', ''];
  const key = typeof c === 'string' ? c : k;
  const val = typeof c === 'string' ? undefined : v;
  const R = (ok: boolean, detail?: string): CondResult => ({ cond: label(c), ok, detail });
  switch (key) {
    case 'docker.installed': return R(!!(await sh('which', ['docker'])));
    case 'docker.running': { const s = await engineState(); return R(s.state === 'ok', s.state); }
    case 'docker.access': { const s = await engineState(); return R(s.state === 'ok', s.state); }
    case 'docker.group': { const d = await diagnostics(); return R(d.group.member, d.group.member ? 'member' : 'not member'); }
    case 'system.checked': return R(true);
    case 'image.exists': return R(await imgExists(val));
    case 'image.absent': return R(!(await imgExists(val)));
    case 'container.exists': return R(!!(await ctr(val)));
    case 'container.absent': return R(!(await ctr(val)));
    case 'container.running': { const i = await ctr(val); return R(!!i?.State?.Running, i?.State?.Status ?? 'missing'); }
    case 'container.status': { const i = await ctr(val.name); return R(i?.State?.Status === val.status, i?.State?.Status ?? 'missing'); }
    case 'container.restartPolicy': { const i = await ctr(val.name); return R(i?.HostConfig?.RestartPolicy?.Name === val.policy, i?.HostConfig?.RestartPolicy?.Name); }
    case 'container.mount': { const i = await ctr(val.name); return R(!!i?.Mounts?.some((m: any) => m.Name === val.volume || m.Source === val.source), (i?.Mounts ?? []).map((m: any) => m.Name ?? m.Source).join(',')); }
    case 'container.network': { const i = await ctr(val.name); return R(!!i?.NetworkSettings?.Networks?.[val.network]); }
    case 'container.health': { const i = await ctr(val.name); return R(i?.State?.Health?.Status === (val.status ?? 'healthy'), i?.State?.Health?.Status); }
    case 'container.exec': {
      const i = await ctr(val.name); if (!i?.State?.Running) return R(false, 'not running');
      let hit = !val.contains, last = ''; // searched as it arrives: a long output comes back without its middle
      const r = await execCollect(val.name, ['sh', '-c', val.cmd], 30_000, (s) => { if (hit) return; last += s; hit = last.includes(val.contains); last = last.slice(-val.contains.length); });
      return R(r.code === 0 && hit, r.out.slice(0, 200));
    }
    case 'http.get': {
      const r = await httpCheck(val.url);
      return R(r.ok && r.status === (val.expectStatus ?? 200) && (!val.contains || r.body.includes(val.contains)), `HTTP ${r.status}`);
    }
    case 'volume.exists': return R(await found(`/volumes/${encodeURIComponent(val)}`));
    case 'network.exists': return R(await found(`/networks/${encodeURIComponent(val)}`));
    case 'file.exists': return R(existsSync(join(WORKSPACE, val)));
    case 'compose.running': {
      const cs = await api('GET', '/containers/json', { query: { filters: { label: [`com.docker.compose.project=${val.project ?? val}`] } } });
      const min = val.services ?? 1;
      return R(cs.length >= min, `${cs.length} running`);
    }
    case 'registry.has': {
      const r = await httpCheck(`http://127.0.0.1:${val.port ?? 5000}/v2/_catalog`);
      // a real registry catalog (not any HTTP answer on that port); repo '' = the registry answers, possibly empty; exact name otherwise
      let repos: unknown; try { repos = JSON.parse(r.body).repositories; } catch { /* not a catalog */ }
      return R(r.status === 200 && Array.isArray(repos) && (!val.repo || repos.includes(val.repo)), r.body.slice(0, 120));
    }
    default: return R(false, 'unknown condition ' + key);
  }
}

export async function evalAll(conds: Cond[] = []) {
  const out: CondResult[] = [];
  for (const c of conds) { try { out.push(await evalCond(c)); } catch (e) { out.push({ cond: label(c), ok: false, detail: (e as Error).message }); } }
  return { ok: out.every((r) => r.ok), results: out };
}
