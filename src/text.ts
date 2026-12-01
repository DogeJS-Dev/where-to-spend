/* Cleaning untrusted text from OpenStreetMap or a form. The page only ever renders these as text
   (textContent), never as HTML; cleaning here keeps the data file tidy and removes characters that can
   reorder or hide text on screen. */

// C0/C1 controls except tab/newline (turned into spaces below), bidi embeddings/overrides/isolates, zero-width
// space/no-break and the BOM. ZWJ (U+200D) stays: emoji sequences in names need it.
// eslint-disable-next-line no-control-regex
const BAD = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u200B\u200E\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF\uFFF9-\uFFFB]/g;

/** Trim, drop control/bidi characters, collapse white space, cap the length (on a code point boundary). */
export function cleanText(v: unknown, max = 200): string {
  if (typeof v !== 'string') return '';
  let s = v.normalize('NFC').replace(BAD, '').replace(/[\t\n\r\u2028\u2029]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
  if (s.length > max) {
    const cps = Array.from(s);
    if (cps.length > max) s = cps.slice(0, max - 1).join('').trimEnd() + '…';
  }
  return s;
}

/** A web address we are willing to link to: http(s) only, no credentials, a dotted host, max 400 chars. */
export function cleanUrl(v: unknown, opts: { requireHttps?: boolean } = {}): string | undefined {
  const raw = cleanText(v, 1000);
  if (!raw) return undefined;
  let s = raw.split(/\s*;\s*/)[0] ?? '';
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) {
    if (/^www\.|^[a-z0-9-]+(\.[a-z0-9-]+)+(\/|$)/i.test(s)) s = 'https://' + s;
    else return undefined;
  }
  let u: URL;
  try { u = new URL(s); } catch { return undefined; }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return undefined;
  if (opts.requireHttps && u.protocol !== 'https:') return undefined;
  if (u.username || u.password) return undefined;
  if (!/^[a-z0-9.-]+\.[a-z0-9-]{2,}$/i.test(u.hostname) || u.hostname.includes('..')) return undefined;
  const out = u.toString();
  return out.length > 400 ? undefined : out;
}

/** Host without "www." for matching the same business across sources. */
export function domainOf(url: string | undefined): string | undefined {
  if (!url) return undefined;
  try { return new URL(url).hostname.toLowerCase().replace(/^www\d?\./, ''); } catch { return undefined; }
}

/** Phone as tagged, first of several, only phone characters. */
export function cleanPhone(v: unknown): string | undefined {
  const s = cleanText(v, 80).split(/\s*[;,]\s*/)[0] ?? '';
  if (!/^\+?[0-9][0-9 ().\-/]{4,38}$/.test(s)) return undefined;
  return s;
}

/** YYYY-MM-DD that exists and is not after `today`. */
export function cleanDate(v: unknown, today?: string): string | undefined {
  const s = cleanText(v, 40);
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (!m) return undefined;
  const d = `${m[1]}-${m[2]}-${m[3]}`;
  const t = Date.parse(d + 'T00:00:00Z');
  if (!Number.isFinite(t) || new Date(t).toISOString().slice(0, 10) !== d) return undefined;
  if (Number(m[1]) < 2004) return undefined; // OSM did not exist
  if (today && d > today) return undefined;
  return d;
}

/** Lower case, no accents, letters and digits only: for matching names and for search. */
export function fold(s: string): string {
  return s.normalize('NFKD').replace(/\p{M}+/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

/** Levenshtein distance with an early exit above `limit`. */
export function editDistance(a: string, b: string, limit = 3): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      const v = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
      cur.push(v);
      if (v < best) best = v;
    }
    if (best > limit) return limit + 1;
    prev = cur;
  }
  return prev[b.length]!;
}

/** Same business name, allowing small typos and "The"/punctuation differences. */
export function similarNames(a: string, b: string): boolean {
  const x = fold(a).replace(/^the /, '');
  const y = fold(b).replace(/^the /, '');
  if (!x || !y) return false;
  if (x === y) return true;
  const shorter = Math.min(x.length, y.length);
  if (shorter < 5) return false;
  return editDistance(x, y, 2) <= (shorter >= 15 ? 2 : 1);
}
