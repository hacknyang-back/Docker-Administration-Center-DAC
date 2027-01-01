import type { Lesson } from '../../../server/lib/lesson';
import { q } from '../../../../packages/actions/registry.ts';

export interface Evidence { value: string; cmd: string; next: string; known: boolean }
export function evidence(s: Lesson) {
  const rows = new Map<string, Evidence>();
  const compose = 'docker compose -p ' + s.project + ' -f compose.yaml';
  const ps = compose + ' ps -a', cfg = compose + ' config --hash "*"';
  const add = (key: string, value: string | null | undefined, cmd: string, next = ps) =>
    rows.set(key, { value: value ?? '—', cmd, next, known: value != null && value !== '•••' });
  add('HTTP GET /', s.http ? (s.http.status ? s.http.status + ' ' + (s.http.body ?? '') : 'connection failed') : null, 'curl -i -m 90 ' + s.url, compose + ' logs --tail 10');
  add('.env · MESSAGE', s.disk, "grep '^MESSAGE=' .env", cfg);
  add('config · app.MESSAGE', s.config?.message, compose + ' config app | grep "MESSAGE:"', cfg);
  for (const f of s.files) if (f.hash || f.name === 'compose.yaml') add(f.name + ' · SHA-256', f.hash, 'sha256sum ' + f.name, f.name === 'compose.yaml' ? cfg : 'docker image ls --no-trunc');
  for (const [service, hash] of Object.entries(s.config?.hashes || {})) add('config · ' + service, hash, cfg);
  for (const c of s.containers) {
    const inspect = (field: string) => "docker inspect -f '{{" + field + "}}' " + q(c.id);
    const row = (key: string, v: string | null | undefined, field: string, next = ps) => add(c.name + ' · ' + key, v, inspect(field), next);
    if (c.service === 'app') add(c.name + ' · MESSAGE', c.message, inspect('range .Config.Env}}{{println .}}{{end') + " | grep '^MESSAGE='", 'curl -i -m 90 ' + s.url);
    row('ID', c.id, '.Id', inspect('.State.StartedAt'));
    row('StartedAt', c.started, '.State.StartedAt');
    row('State', c.state, '.State.Status', compose + ' logs --tail 10');
    row('Image ID', c.image, '.Image', 'docker image inspect -f "{{.Id}}" ' + q(c.ref));
    row('config-hash', c.hash, 'index .Config.Labels "com.docker.compose.config-hash"', cfg);
    if (c.healthTarget || c.health) {
      row('Healthcheck', c.healthTarget, 'json .Config.Healthcheck.Test', inspect('.State.Health.Status'));
      row('Health', c.health, '.State.Health.Status', 'curl -i -m 90 ' + s.url);
    }
    row('Networks', c.networks.join('\n') || '∅', 'json .NetworkSettings.Networks');
    row('Mounts', c.mounts.join('\n') || '∅', 'json .Mounts');
    row('Ports', c.ports.join('\n') || '∅', 'json .NetworkSettings.Ports');
  }
  for (const img of s.images) {
    const cmd = 'docker image inspect -f "{{.Id}}" ' + q(img.ref);
    add('Tag · ' + img.ref, img.id, cmd, ps);
    if (img.id) add('RootFS · ' + img.ref, img.layers?.join('\n') || undefined, 'docker image inspect -f "{{json .RootFS.Layers}}" ' + q(img.id), 'docker image history --no-trunc ' + q(img.id));
  }
  return rows;
}
export const comparable = (a: Lesson, b: Lesson) => a.engine === b.engine && a.context === b.context && a.socket === b.socket && a.project === b.project && a.url === b.url;
