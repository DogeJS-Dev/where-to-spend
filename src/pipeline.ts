/* raw OSM snapshots + the curated files -> the two published data files. Pure and deterministic:
   the same inputs always give byte-identical output (no clock, sorted keys and rows). */
import {
  CC0, ODBL, ONLINE_CATEGORIES, ONLINE_FORMAT, PLACE_CATEGORIES, PLACES_FORMAT, SCHEMA_VERSION, VERSION,
  type OnlineFile, type Place, type PlacesFile, type SourceInfo,
} from './schema.js';
import { elementToPlace, type ElementContext, type OverpassResponse, type Rejection } from './osm.js';
import { validateOnline, type OnlineProblem } from './online.js';
import { GridIndex } from './geo.js';
import { domainOf, similarNames } from './text.js';

export interface OsmInput {
  label: string;
  url: string;
  data: OverpassResponse;
  note?: string;
}

export interface Exclusion { id: string; reason: string; date?: string }

export interface BuildInput {
  /** Fresher sources first: when the same element is in two snapshots the first one wins. */
  osm: OsmInput[];
  online: unknown[];
  exclude?: Exclusion[];
  ctx: ElementContext;
}

export interface Duplicate { kept: string; dropped: string; why: 'same-id' | 'same-website-100m' | 'similar-name-100m' | 'same-domain' }

export interface BuildReport {
  rejected: Partial<Record<Rejection, number>>;
  excluded: string[];
  duplicates: Duplicate[];
  onlineProblems: OnlineProblem[];
  httpWebsites: number;
}

const TYPE_ORDER: Record<string, number> = { node: 0, way: 1, relation: 2 };
export function comparePlaceIds(a: Place, b: Place): number {
  return (TYPE_ORDER[a.osm.type]! - TYPE_ORDER[b.osm.type]!) || (a.osm.id - b.osm.id);
}

function richness(p: Place): number {
  return ['address', 'hours', 'website', 'phone', 'checked', 'city'].reduce((n, k) => n + (p[k as keyof Place] ? 1 : 0), 0);
}

/** Stable key order for every row, so the JSON is byte-identical run to run. */
const PLACE_KEYS: (keyof Place)[] = ['id', 'name', 'category', 'kind', 'lat', 'lon', 'address', 'city', 'country', 'cc', 'hours', 'website', 'phone', 'brand', 'checked', 'tag', 'osm'];
function ordered<T extends object>(row: T, keys: (keyof T)[]): T {
  const out = {} as T;
  for (const k of keys) if (row[k] !== undefined) out[k] = row[k];
  return out;
}

function maxIso(values: (string | undefined)[]): string {
  return values.filter((v): v is string => !!v && !Number.isNaN(Date.parse(v))).map((v) => new Date(v).toISOString()).sort().pop() ?? '1970-01-01T00:00:00.000Z';
}

export function buildDataset(input: BuildInput): { places: PlacesFile; online: OnlineFile; report: BuildReport } {
  const report: BuildReport = { rejected: {}, excluded: [], duplicates: [], onlineProblems: [], httpWebsites: 0 };
  const seen = new Map<string, string>(); // element key -> source label
  const candidates: Place[] = [];
  const sources: SourceInfo[] = [];

  for (const src of input.osm) {
    if (src.data.remark && /error|timed out|runtime/i.test(src.data.remark)) throw new Error(`${src.label}: Overpass says "${src.data.remark}" (the snapshot is incomplete; fetch it again)`);
    let n = 0;
    for (const el of src.data.elements ?? []) {
      const key = `${el.type}/${el.id}`;
      if (seen.has(key)) { report.duplicates.push({ kept: `osm:${key}`, dropped: `osm:${key}`, why: 'same-id' }); continue; }
      seen.set(key, src.label);
      const r = elementToPlace(el, input.ctx);
      if (typeof r === 'string') { report.rejected[r] = (report.rejected[r] ?? 0) + 1; continue; }
      candidates.push(r);
      n++;
    }
    const s: SourceInfo = { name: src.label, url: src.url, asOf: maxIso([src.data.osm3s?.timestamp_osm_base]), elements: n };
    if (src.note) s.note = src.note;
    sources.push(s);
  }

  const excluded = new Set((input.exclude ?? []).map((e) => e.id));
  candidates.sort(comparePlaceIds);
  const grid = new GridIndex<Place>();
  const kept = new Set<Place>();
  for (const p of candidates) {
    if (excluded.has(p.id)) { report.excluded.push(p.id); continue; }
    const dom = domainOf(p.website);
    let dup: Place | undefined; let why: Duplicate['why'] = 'similar-name-100m';
    for (const q of grid.near(p.lat, p.lon, 100)) {
      if (dom && dom === domainOf(q.website)) { dup = q; why = 'same-website-100m'; break; }
      if (similarNames(p.name, q.name)) { dup = q; why = 'similar-name-100m'; break; }
    }
    if (!dup) { grid.add(p); kept.add(p); continue; }
    if (richness(p) > richness(dup)) {
      grid.remove(dup); kept.delete(dup); grid.add(p); kept.add(p);
      report.duplicates.push({ kept: p.id, dropped: dup.id, why });
    } else report.duplicates.push({ kept: dup.id, dropped: p.id, why });
  }
  const places = [...kept].sort(comparePlaceIds).map((p) => ordered(p, PLACE_KEYS));
  report.httpWebsites = places.filter((p) => p.website?.startsWith('http:')).length;

  const v = validateOnline(input.online, input.ctx.today);
  report.onlineProblems = v.problems;
  const byId = new Map<string, (typeof v.shops)[number]>();
  for (const s of v.shops) {
    const prev = byId.get(s.id);
    if (prev) { report.duplicates.push({ kept: prev.id + ' (' + prev.name + ')', dropped: s.id + ' (' + s.name + ')', why: 'same-domain' }); continue; }
    byId.set(s.id, s);
  }
  // In the order they were added (the curated file is append-only), so a diff between two releases shows
  // the new rows at the end and the page can show "Recently added" without a clock.
  const shops = [...byId.values()]
    .map((s) => ordered(s, ['id', 'name', 'category', 'url', 'how', 'processor', 'evidence', 'checked', 'added', 'stale', 'country', 'note']));

  const pc = Object.fromEntries(PLACE_CATEGORIES.map((c) => [c, places.filter((p) => p.category === c).length])) as PlacesFile['counts'];
  pc.total = places.length;
  const oc = Object.fromEntries(ONLINE_CATEGORIES.map((c) => [c, shops.filter((s) => s.category === c).length])) as OnlineFile['counts'];
  oc.total = shops.length;

  return {
    places: { format: PLACES_FORMAT, version: SCHEMA_VERSION, release: VERSION, dataAsOf: maxIso(sources.map((s) => s.asOf)), licence: ODBL, sources, counts: pc, places },
    online: { format: ONLINE_FORMAT, version: SCHEMA_VERSION, release: VERSION, dataAsOf: maxIso(shops.map((s) => s.checked + 'T00:00:00Z')), licence: CC0, counts: oc, shops },
    report,
  };
}
