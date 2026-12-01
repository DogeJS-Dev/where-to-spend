/* CSV copies of the two data files, for spreadsheets. RFC 4180 quoting; a cell that a spreadsheet could
   read as a formula (starting with = + - @ or a tab) gets a leading apostrophe, so a hostile name from
   OpenStreetMap stays text. One header row; the columns are documented in README.md and never reordered
   within format version 1 (new columns are only added at the end). */
import type { OnlineShop, Place } from './schema.js';

export const PLACE_COLUMNS = ['id', 'name', 'category', 'kind', 'lat', 'lon', 'address', 'city', 'country', 'cc', 'hours', 'website', 'phone', 'brand', 'checked', 'tag', 'osm_url'] as const;
export const ONLINE_COLUMNS = ['id', 'name', 'category', 'url', 'how', 'processor', 'evidence', 'checked', 'added', 'stale', 'country', 'note'] as const;

export function cell(v: unknown): string {
  if (v === undefined || v === null) return '';
  let s = String(v);
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = "'" + s;
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

function table(header: readonly string[], rows: unknown[][]): string {
  return [header.join(','), ...rows.map((r) => r.map(cell).join(','))].join('\r\n') + '\r\n';
}

export function placesCsv(places: Place[]): string {
  return table(PLACE_COLUMNS, places.map((p) => PLACE_COLUMNS.map((c) => c === 'osm_url' ? `https://www.openstreetmap.org/${p.osm.type}/${p.osm.id}` : p[c as keyof Place])));
}

export function onlineCsv(shops: OnlineShop[]): string {
  return table(ONLINE_COLUMNS, shops.map((s) => ONLINE_COLUMNS.map((c) => s[c as keyof OnlineShop])));
}
