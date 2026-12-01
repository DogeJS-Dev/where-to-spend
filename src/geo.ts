/* Small geography helpers: distances, a grid index for "within 100 m" checks, point in polygon,
   and a TopoJSON decoder for the bundled world outline (Natural Earth 1:110m, public domain). */

const R = 6371008.8; // mean Earth radius, metres

export function distanceM(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLon = (lon2 - lon1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

export function validLatLon(lat: unknown, lon: unknown): boolean {
  return typeof lat === 'number' && typeof lon === 'number' && Number.isFinite(lat) && Number.isFinite(lon)
    && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180 && !(lat === 0 && lon === 0);
}

/** 5 decimals is about 1 m: enough for a shop door, and it keeps the file small and stable. */
export function round(v: number, d = 5): number {
  const f = 10 ** d;
  return Math.round(v * f) / f;
}

/** Buckets of about 0.01 degree so "is anything within 100 m?" looks at 9 buckets, not every place. */
export class GridIndex<T extends { lat: number; lon: number }> {
  private cells = new Map<string, T[]>();
  constructor(private size = 0.01) {}
  private key(lat: number, lon: number): string { return Math.floor(lat / this.size) + ':' + Math.floor(lon / this.size); }
  add(item: T): void {
    const k = this.key(item.lat, item.lon);
    const c = this.cells.get(k);
    if (c) c.push(item); else this.cells.set(k, [item]);
  }
  remove(item: T): void {
    const c = this.cells.get(this.key(item.lat, item.lon));
    if (!c) return;
    const i = c.indexOf(item);
    if (i >= 0) c.splice(i, 1);
  }
  near(lat: number, lon: number, metres: number): T[] {
    const out: T[] = [];
    const la = Math.floor(lat / this.size), lo = Math.floor(lon / this.size);
    for (let a = la - 1; a <= la + 1; a++) for (let b = lo - 1; b <= lo + 1; b++) {
      for (const it of this.cells.get(a + ':' + b) ?? []) if (distanceM(lat, lon, it.lat, it.lon) <= metres) out.push(it);
    }
    return out;
  }
}

export type Ring = [number, number][];
export type Polygon = Ring[];

/** Even-odd test over all rings (holes included), coordinates [lon, lat]. */
export function inPolygon(lon: number, lat: number, poly: Polygon): boolean {
  let inside = false;
  for (const ring of poly) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i]!; const [xj, yj] = ring[j]!;
      if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}

interface TopoGeometry { type: string; arcs?: unknown; id?: string | number; properties?: Record<string, unknown> }
export interface Topology {
  type: 'Topology';
  transform?: { scale: [number, number]; translate: [number, number] };
  arcs: [number, number][][];
  objects: Record<string, { type: string; geometries: TopoGeometry[] }>;
}

export interface Country { name: string; id: string; polygons: Polygon[] }

/** Decodes one named object of a quantized TopoJSON topology into polygons (rings of [lon, lat]). */
export function decodeTopology(topo: Topology, object: string, decimals = 2): Country[] {
  const t = topo.transform;
  const arcs = topo.arcs.map((arc) => {
    let x = 0, y = 0;
    return arc.map(([dx, dy]) => {
      if (t) { x += dx; y += dy; return [round(x * t.scale[0] + t.translate[0], decimals), round(y * t.scale[1] + t.translate[1], decimals)] as [number, number]; }
      return [round(dx, decimals), round(dy, decimals)] as [number, number];
    });
  });
  const ring = (ids: number[]): Ring => {
    const out: Ring = [];
    for (const id of ids) {
      const a = id < 0 ? arcs[~id]!.slice().reverse() : arcs[id]!;
      for (let k = out.length ? 1 : 0; k < a.length; k++) out.push(a[k]!);
    }
    // drop consecutive duplicates that rounding created
    return out.filter((p, i) => i === 0 || p[0] !== out[i - 1]![0] || p[1] !== out[i - 1]![1]);
  };
  const obj = topo.objects[object];
  if (!obj) throw new Error('no object ' + object);
  return obj.geometries.filter((g) => g.arcs).map((g) => {
    const polys: Polygon[] = g.type === 'Polygon' ? [(g.arcs as number[][]).map(ring)]
      : g.type === 'MultiPolygon' ? (g.arcs as number[][][]).map((p) => p.map(ring)) : [];
    return { name: String(g.properties?.name ?? ''), id: String(g.id ?? ''), polygons: polys.map((p) => p.filter((r) => r.length >= 4)).filter((p) => p.length) };
  });
}

/** Name of the country containing the point, or undefined (sea, or too small for the 1:110m outline). */
export function countryAt(lon: number, lat: number, countries: Country[]): string | undefined {
  for (const c of countries) for (const p of c.polygons) if (inPolygon(lon, lat, p)) return c.name;
  return undefined;
}

export function formatDistance(m: number, locale = 'en'): string {
  const nf = (v: number, d: number) => new Intl.NumberFormat(locale, { maximumFractionDigits: d }).format(v);
  if (m < 950) return `${nf(Math.max(10, Math.round(m / 10) * 10), 0)} m`;
  if (m < 20000) return `${nf(m / 1000, 1)} km`;
  return `${nf(Math.round(m / 1000), 0)} km`;
}
