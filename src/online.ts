/* The hand-checked online list. Each entry must point at a page on the business's own website (same
   site as its home page) that says it accepts Dogecoin, with the date it was read. */
import { ONLINE_CATEGORIES, type OnlineCategory, type OnlineShop } from './schema.js';
import { cleanDate, cleanText, cleanUrl, domainOf } from './text.js';

/** "help.example.co.uk" -> "example.co.uk"; "docs.vultr.com" -> "vultr.com". */
export function siteOf(url: string | undefined): string | undefined {
  const d = domainOf(url);
  if (!d) return undefined;
  const parts = d.split('.');
  if (parts.length <= 2) return d;
  const sld = parts[parts.length - 2]!;
  const tld = parts[parts.length - 1]!;
  const take = tld.length === 2 && ['co', 'com', 'org', 'net', 'ac', 'gov', 'edu', 'or', 'ne'].includes(sld) ? 3 : 2;
  return parts.slice(-take).join('.');
}

export interface OnlineProblem { index: number; name: string; problem: string }

export function validateOnline(input: unknown[], today: string): { shops: OnlineShop[]; problems: OnlineProblem[] } {
  const shops: OnlineShop[] = [];
  const problems: OnlineProblem[] = [];
  input.forEach((raw, index) => {
    const r = (raw ?? {}) as Record<string, unknown>;
    const name = cleanText(r.name, 100);
    const bad = (problem: string) => problems.push({ index, name: name || '(no name)', problem });
    if (!name) return bad('no name');
    const url = cleanUrl(r.url, { requireHttps: true });
    if (!url) return bad('home page must be an https address');
    const evidence = cleanUrl(r.evidence, { requireHttps: true });
    if (!evidence) return bad('evidence must be an https address');
    if (siteOf(evidence) !== siteOf(url)) return bad(`evidence (${siteOf(evidence)}) is not on the business's own site (${siteOf(url)})`);
    const category = String(r.category ?? '') as OnlineCategory;
    if (!(ONLINE_CATEGORIES as readonly string[]).includes(category)) return bad('unknown category ' + JSON.stringify(r.category));
    const how = r.how === 'direct' || r.how === 'processor' ? r.how : null;
    if (!how) return bad('how must be "direct" or "processor"');
    const checked = cleanDate(r.checked, today);
    if (!checked) return bad('checked must be a date (YYYY-MM-DD) not in the future');
    const shop: OnlineShop = { id: 'web:' + domainOf(url), name, category, url, how, evidence, checked };
    const processor = cleanText(r.processor, 40);
    if (processor) { if (how !== 'processor') return bad('a processor is named but how is "direct"'); shop.processor = processor; }
    if (r.added !== undefined) {
      const added = cleanDate(r.added, today);
      if (!added) return bad('added must be a date (YYYY-MM-DD) not in the future');
      shop.added = added;
    }
    if (r.stale !== undefined) {
      const stale = cleanDate(r.stale, today);
      if (!stale) return bad('stale must be a date (YYYY-MM-DD) not in the future');
      shop.stale = stale;
    }
    const country = cleanText(r.country, 2).toUpperCase();
    if (country) { if (!/^[A-Z]{2}$/.test(country)) return bad('country must be two letters'); shop.country = country; }
    const note = cleanText(r.note, 160);
    if (note) shop.note = note;
    shops.push(shop);
  });
  return { shops, problems };
}
