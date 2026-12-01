/* Counts for the "In numbers" panel and the chips. */
import type { OnlineShop, Place } from './schema.js';

export function countBy<T>(items: T[], key: (t: T) => string | undefined): [string, number][] {
  const m = new Map<string, number>();
  for (const it of items) { const k = key(it); if (k) m.set(k, (m.get(k) ?? 0) + 1); }
  return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'en'));
}

export interface Numbers {
  online: number;
  onlineDirect: number;
  onlineCategories: [string, number][];
  places: number;
  atms: number;
  placeCountries: [string, number][];
  placeCategories: [string, number][];
}

export function numbers(places: Place[], shops: OnlineShop[]): Numbers {
  const doors = places.filter((p) => p.category !== 'atm');
  return {
    online: shops.length,
    onlineDirect: shops.filter((s) => s.how === 'direct').length,
    onlineCategories: countBy(shops, (s) => s.category),
    places: doors.length,
    atms: places.length - doors.length,
    placeCountries: countBy(doors, (p) => p.country),
    placeCategories: countBy(doors, (p) => p.category),
  };
}

/** Newest first: by "added" date, then later in the file first (online.json is in the order rows were added). */
export function recentlyAdded(shops: OnlineShop[], n = 8): OnlineShop[] {
  return shops.map((s, i) => ({ s, i })).sort((a, b) => (b.s.added ?? '').localeCompare(a.s.added ?? '') || b.i - a.i).slice(0, n).map((x) => x.s);
}
