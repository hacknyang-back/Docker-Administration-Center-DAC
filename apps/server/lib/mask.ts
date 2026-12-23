// Secrets in text that DAC shows or stores: job arguments, logs, error messages.
import { clip, grow, LOG_MAX, NOTICE } from '../../../packages/actions/clip.ts';

// any case (Db_Password), and *_KEY names (API_KEY, ACCESS_KEY, PRIVATE_KEY) — found unmasked in History by the functional audit
// {0,64}, not *: unbounded, every keyword in a long run ("tokentoken…" in a build log) rescans the rest → seconds of blocked event loop
const WORDS = 'password|passwd|passphrase|token|secret|credential|api[_-]?key|access[_-]?key|private[_-]?key';
const NAME = `(?:(?:${WORDS}|(?<=[a-z0-9]_)pwd)[\\w-]{0,64}|auth)"?\\s*[=:]\\s*`;
const SECRET_RE = new RegExp(`(${NAME})("(?:[^"\\\\]|\\\\.)*"|'[^']*'|[^\\s",]+)`, 'gi');
const OPEN_RE = new RegExp(`${NAME}(?:"(?:[^"\\\\]|\\\\.)*|'[^']*)?$`, 'i');
const SECRET_KEY = new RegExp(`${WORDS}|(?<=[a-z0-9]_)pwd|^auth$`, 'i');
/** The same action arguments with the values of secret-looking names replaced. Before they become text: in a command line, a value with a space,
 *  a comma or a quote has no end that mask() could find. */
export function redact(v: any): any {
  if (Array.isArray(v)) return v.map((x) => { const m = typeof x === 'string' ? /^([\w.-]+)=[^]*$/.exec(x) : null; return m && SECRET_KEY.test(m[1]) ? `${m[1]}=••••••` : redact(x); });
  if (!v || typeof v !== 'object') return v;
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, SECRET_KEY.test(k) && ['string', 'number'].includes(typeof x) && x !== '' ? '••••••' : redact(x)]));
}
const BEARER = /(\bBearer\s+)[\w.~+/=-]+/gi, URL_AUTH = /(:\/\/[^\s:/@]+:)[^\s@/]+@/g; // scheme://user:password@host
const maskText = (s: string) => s
  .replace(BEARER, '$1••••••')
  .replace(URL_AUTH, '$1••••••@')
  .replace(SECRET_RE, (_m, k: string, v: string) => k + (/^["']/.test(v) ? `${v[0]}••••••${v[0]}` : '••••••'));
/** The line that says how much is left out is DAC's own: it is not the value of a name that stands before it. */
export const mask = (s: string) => s.split(NOTICE).map((part, i) => (i % 2 ? part : maskText(part))).join('');
/** The text ends before the value of a secret or inside it: mask() cannot know the rest yet. */
export const endsInSecret = (s: string) => OPEN_RE.test(s) || (!s.endsWith('\n') && [BEARER, SECRET_RE].some((re) => [...s.matchAll(re)].some((m) => m.index + m[0].length === s.length)));

/** clip() for text that is not masked yet: never between a secret and its name, or mask() would not know the rest as a secret.
 *  (Masking first is no way out: while more is still arriving, a value may not be complete.) `_pwd` is only a secret's name with the two characters before it. */
export const clipRaw = (s: string, max = LOG_MAX) => (s.length <= max ? s
  : clip(s, max, [BEARER, URL_AUTH, SECRET_RE].flatMap((re) => [...s.matchAll(re)].map((m): [number, number] => [m.index - (/^pwd/i.test(m[0]) ? 2 : 0), m.index + m[0].length]))));
export const growRaw = (old: string, more: string) => grow(old, more, clipRaw);
