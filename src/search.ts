/* Search and filters, shared by the map list and the online list. Every word typed must appear
   somewhere in the entry (name, kind, town, country, address, website); accents and case are ignored. */
import type { OnlineShop, Place } from './schema.js';
import { domainOf, fold } from './text.js';
import { distanceM } from './geo.js';

export interface Indexed<T> { item: T; hay: string }

export function indexPlaces(places: Place[], kindLabel: (k: string) => string = (k) => k): Indexed<Place>[] {
  return places.map((p) => ({ item: p, hay: ' ' + fold([p.name, kindLabel(p.kind), p.kind.replace(/_/g, ' '), p.city, p.country, p.address, domainOf(p.website), p.brand].filter(Boolean).join(' ')) + ' ' }));
}

export function indexShops(shops: OnlineShop[], catLabel: (c: string) => string = (c) => c): Indexed<OnlineShop>[] {
  return shops.map((s) => ({ item: s, hay: ' ' + fold([s.name, catLabel(s.category), domainOf(s.url), s.processor, s.note].filter(Boolean).join(' ')) + ' ' }));
}

export function matches(hay: string, query: string): boolean {
  const words = fold(query).split(' ').filter(Boolean);
  return words.every((w) => hay.includes(' ' + w) || (w.length >= 3 && hay.includes(w)));
}

/** "Places" chip rules: "all" shows everything except ATMs and exchanges (they sell coins, they do not take payment). */
export function placeFilter(cat: string): (p: Place) => boolean {
  if (cat === 'all') return (p) => p.category !== 'atm';
  return (p) => p.category === cat;
}

export function byDistance<T extends { lat: number; lon: number }>(items: T[], lat: number, lon: number): { item: T; m: number }[] {
  return items.map((item) => ({ item, m: distanceM(lat, lon, item.lat, item.lon) })).sort((a, b) => a.m - b.m);
}

const DAYS: Record<string, string> = { Mo: 'Mon', Tu: 'Tue', We: 'Wed', Th: 'Thu', Fr: 'Fri', Sa: 'Sat', Su: 'Sun', PH: 'holidays' };
/** OSM opening_hours made a little easier to read: "Mo-Fr 09:00-18:00; Sa 09:00-12:00" -> "Mon–Fri 09:00–18:00 · Sat 09:00–12:00". */
export function prettyHours(h: string): string {
  if (/^24\/7$/.test(h.trim())) return 'Open 24 hours, every day';
  return h.split(/\s*;\s*/).filter(Boolean).map((part) => part
    .replace(/\b(Mo|Tu|We|Th|Fr|Sa|Su|PH)\b/g, (d) => DAYS[d] ?? d)
    .replace(/(\d{2}:\d{2})-(\d{2}:\d{2})/g, '$1–$2')
    .replace(/([A-Za-z]{3})-([A-Za-z]{3})/g, '$1–$2')
    .replace(/\boff\b/g, 'closed')
    .replace(/,(?=\S)/g, ', ')).join(' · ');
}

/** Online list filter: category ("all" for every one), how Dogecoin is paid ("all", "direct", "processor") and words. */
export function shopFilter(cat: string, how: string, q: string): (x: Indexed<OnlineShop>) => boolean {
  const query = q.trim();
  return (x) => (cat === 'all' || x.item.category === cat) && (how === 'all' || x.item.how === how) && (!query || matches(x.hay, query));
}

/** "az": by name; "checked": most recently checked first; "added": most recently added first (rows keep
 *  the order they were added, so the original index breaks ties). Stable and locale-independent. */
export function sortShops<T extends { item: OnlineShop; i: number }>(rows: T[], sort: string): T[] {
  const byName = (a: T, b: T) => a.item.name.localeCompare(b.item.name, 'en', { sensitivity: 'base' }) || a.i - b.i;
  if (sort === 'checked') return [...rows].sort((a, b) => b.item.checked.localeCompare(a.item.checked) || byName(a, b));
  if (sort === 'added') return [...rows].sort((a, b) => (b.item.added ?? '').localeCompare(a.item.added ?? '') || b.i - a.i);
  return [...rows].sort(byName);
}
