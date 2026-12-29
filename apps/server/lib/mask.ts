// Secrets in text that DAC shows or stores: job arguments, logs, error messages.
import { clip, grow, LOG_MAX, NOTICE } from '../../../packages/actions/clip.ts';

// any case (Db_Password), and *_KEY names (API_KEY, ACCESS_KEY, PRIVATE_KEY) — found unmasked in History by the functional audit
// {0,64}, not *: unbounded, every keyword in a long run ("tokentoken…" in a build log) rescans the rest → seconds of blocked event loop
const WORDS = 'password|passwd|passphrase|token|secret|credential|(?:api|access|private|encryption|session|signing)[_-]?key';
const SHORT = '(?<=[a-z0-9]_)(?:pwd|pass(?![a-z]))'; // DB_PWD, SMTP_PASS; not TESTS_PASSED
const NAME = `(?:(?:${WORDS}|${SHORT})[\\w-]{0,64}|auth)"?\\s*[=:]\\s*`;
const SECRET_RE = new RegExp(`(${NAME})("(?:[^"\\\\]|\\\\[^])*"|"[^\\n]*|'[^']*'|'[^\\n]*|[^\\s",]+)`, 'gi'); // a quote that never closes: the rest of its line
const SECRET_KEY = new RegExp(`${WORDS}|${SHORT}|^(?:auth|pwd|pass)$`, 'i');
export const secretName = (name: string) => SECRET_KEY.test(name);
/** The same action arguments with the values of secret-looking names replaced. Before they become text: in a command line, a value with a space,
 *  a comma or a quote has no end that mask() could find. */
export function redact(v: any): any {
  if (Array.isArray(v)) return v.map((x) => { const m = typeof x === 'string' ? /^([\w.-]+)=[^]*$/.exec(x) : null; return m && SECRET_KEY.test(m[1]) ? `${m[1]}=••••••` : redact(x); });
  if (!v || typeof v !== 'object') return v;
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, SECRET_KEY.test(k) && ['string', 'number'].includes(typeof x) && x !== '' ? '••••••' : redact(x)]));
}
const BEARER = /(\bBearer\s+|\bAuthorization"?\s{0,9}[:=]\s{0,9}"?Basic\s+)[\w.~+/=-]+/gi;
// scheme://user:password@host, redis://:password@host, https://<access token>@host. The host begins after the last @ before a `/` or a space: a password may hold
// an @, and so may a user name (me@corp.com). A bare `"` after the first @ ends the address (JSON), an escaped one is part of the password
const URL_AUTH = /(:\/\/(?:[^\s:/]*:(?=[^\s@/])|(?=[^\s:/@]{16,}@)))[^\s@/]+(?:@(?:\\.|[^\s@/"\\])+)*@/g;
const FLAG = new RegExp(`(--(?:${WORDS})\\s+)("[^"\\n]*"?|'[^'\\n]*'?|[^\\s"'-]\\S*)`, 'gi'); // `--password hunter2`; `--password-stdin` is no secret
const hide = (_m: string, k: string, v: string) => k + (/^["']/.test(v) ? `${v[0]}••••••${v[0]}` : '••••••');
const maskText = (s: string) => s
  .replace(BEARER, '$1••••••')
  .replace(URL_AUTH, '$1••••••@')
  .replace(FLAG, hide)
  .replace(SECRET_RE, hide);
/** The line that says how much is left out is DAC's own: it is not the value of a name that stands before it. */
export const mask = (s: string) => s.split(NOTICE).map((part, i) => (i % 2 ? part : maskText(part))).join('');
/** Hides values DAC itself passed on, wherever they stand: BuildKit prints `RUN` lines with the build arguments filled in. Output comes in pieces, so
 *  the start of a value at the end of one waits for the next; `end` gives what still waits. Values under 4 characters stay: they are in every line. */
export function hideValues(values: string[], log: (s: string, from?: 'out' | 'err') => void) {
  const vs = [...new Set(values.flatMap((v) => [v, ...v.split('\n')]))].filter((v) => v.length >= 4).sort((a, b) => b.length - a.length), rest = { out: '', err: '' };
  const text = (s: string) => vs.reduce((t, v) => t.replaceAll(v, '••••••'), s);
  return {
    text,
    log: (s: string, from?: 'out' | 'err') => {
      if (!from) return log(text(s));
      const t = text(rest[from] + s); let keep = 0;
      for (const v of vs) for (let n = Math.min(v.length - 1, t.length); n > keep; n--) if (t.endsWith(v.slice(0, n))) { keep = n; break; }
      rest[from] = t.slice(t.length - keep); if (t.length > keep) log(t.slice(0, t.length - keep), from);
    },
    end: () => { for (const from of ['out', 'err'] as const) { if (rest[from]) log(rest[from], from); rest[from] = ''; } },
  };
}
/** Where a secret (its name and value) starts. `_pwd` is only a secret's name with the two characters before it. */
const startOf = (m: RegExpExecArray) => m.index - (/^(?:pwd|pass(?![a-z]))/i.test(m[0]) ? 2 : 0);
// at the end of the text: a name, a name and `=`, an opened quote, `Bearer`, or an address without its `@`
const OPEN_RE = new RegExp(`(?:${NAME}(?:"(?:[^"\\\\]|\\\\[^])*\\\\?|'[^']*)?|(?:--)?(?:(?:${WORDS}|${SHORT})[\\w-]{0,64}|auth)"?[ \\t]*|\\bBearer\\s*|\\bAuthorization"?\\s{0,9}[:=]\\s{0,9}"?(?:Basic\\s*)?|://[^\\s/]*)$`, 'i');
/** Where the secret starts that the text ends in, before its value or inside it: mask() cannot know the rest yet. The length of the text when there is none. */
export function openSecret(s: string) {
  let at = s.length; const m = OPEN_RE.exec(s); if (m) at = startOf(m);
  if (!s.endsWith('\n')) for (const re of [BEARER, FLAG, SECRET_RE]) for (const v of s.matchAll(re)) if (v.index + v[0].length === s.length) at = Math.min(at, startOf(v));
  return at;
}

/** clip() for text that is not masked yet: never between a secret and its name, or mask() would not know the rest as a secret.
 *  (Masking first is no way out: while more is still arriving, a value may not be complete.) */
export const clipRaw = (s: string, max = LOG_MAX) => (s.length <= max ? s
  : clip(s, max, [BEARER, URL_AUTH, FLAG, SECRET_RE].flatMap((re) => [...s.matchAll(re)].map((m): [number, number] => [startOf(m), m.index + m[0].length]))));
export const growRaw = (old: string, more: string) => grow(old, more, clipRaw);
