import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  buildDataset, cleanDate, cleanPhone, cleanText, cleanUrl, domainOf, elementToPlace, similarNames, siteOf, validateOnline,
  decodeTopology, countryAt, inPolygon, distanceM, GridIndex, formatDistance, VERSION, type OsmElement, type OverpassResponse, type Place,
} from '../src/index.js';

const names = new Intl.DisplayNames(['en'], { type: 'region' });
const ctx = { today: '2026-12-01', countryName: (cc: string) => names.of(cc) };
const cp = (n: number) => String.fromCodePoint(n);
const node = (id: number, tags: Record<string, string>, lat = 48.2, lon = 16.37): OsmElement => ({ type: 'node', id, lat, lon, tags });
const ans = (elements: OsmElement[], t = '2026-11-30T12:00:00Z'): OverpassResponse => ({ version: 0.6, osm3s: { timestamp_osm_base: t }, elements });
const place = (el: OsmElement) => { const r = elementToPlace(el, ctx); if (typeof r === 'string') throw new Error(r); return r; };

describe('text cleaning', () => {
  it('drops control and bidi characters, collapses space, caps length', () => {
    expect(cleanText(`  Caf${cp(0x202e)}e\n\t Moon${cp(0)}  `)).toBe('Cafe Moon');
    expect(cleanText('x'.repeat(300), 10)).toHaveLength(10);
    expect(cleanText(42)).toBe('');
    expect(cleanText(`a${cp(0x200b)}b${cp(0xfeff)}`)).toBe('ab');
    expect(cleanText('👩‍💻 Dev')).toBe('👩‍💻 Dev'); // ZWJ kept
  });
  it('accepts only http(s) links with a real host', () => {
    expect(cleanUrl('javascript:alert(1)')).toBeUndefined();
    expect(cleanUrl('data:text/html,hi')).toBeUndefined();
    expect(cleanUrl('https://user:pw@example.com')).toBeUndefined();
    expect(cleanUrl('www.example.com/x')).toBe('https://www.example.com/x');
    expect(cleanUrl('http://example.com')).toBe('http://example.com/');
    expect(cleanUrl('http://example.com', { requireHttps: true })).toBeUndefined();
    expect(cleanUrl('https://a.example; https://b.example')).toBe('https://a.example/');
    expect(cleanUrl('https://localhost/')).toBeUndefined();
  });
  it('phones, dates, domains', () => {
    expect(cleanPhone('+41 22 731 92 37; +41 79 000 00 00')).toBe('+41 22 731 92 37');
    expect(cleanPhone('<b>call</b>')).toBeUndefined();
    expect(cleanDate('2026-02-30')).toBeUndefined();
    expect(cleanDate('2027-01-01', '2026-12-01')).toBeUndefined();
    expect(cleanDate('2025-07-01T10:00')).toBe('2025-07-01');
    expect(domainOf('https://www.Shop.example/x')).toBe('shop.example');
    expect(siteOf('https://help.example.co.uk/a')).toBe('example.co.uk');
    expect(siteOf('https://docs.vultr.com/x')).toBe('vultr.com');
  });
  it('similar names', () => {
    expect(similarNames('The Doge Café', 'Doge Cafe')).toBe(true);
    expect(similarNames('Bakery Müller', 'Bakery Muller')).toBe(true);
    expect(similarNames('Rex Change', 'Rex Exchange')).toBe(false);
    expect(similarNames('Bar', 'Car')).toBe(false);
  });
});

describe('OSM element to place', () => {
  it('keeps business facts only', () => {
    const p = place(node(1, { name: 'Moon Café', amenity: 'cafe', 'currency:DOGE': 'yes', 'addr:street': 'Main St', 'addr:housenumber': '5', 'addr:city': 'Springfield', 'addr:country': 'US', email: 'owner@example.com', operator: 'Jane Doe', description: 'call Jane', phone: '+1 555 0100', opening_hours: 'Mo-Fr 08:00-17:00', check_date: '2025-05-01', 'check_date:currency:DOGE': '2026-01-02' }));
    expect(p).toMatchObject({ id: 'osm:node/1', name: 'Moon Café', category: 'food', kind: 'cafe', address: '5 Main St, Springfield', city: 'Springfield', country: 'United States', checked: '2026-01-02', tag: 'currency:DOGE', phone: '+1 555 0100' });
    expect(JSON.stringify(p)).not.toMatch(/Jane|owner@|call/);
  });
  it('all four tag spellings, and only yes/only', () => {
    for (const k of ['currency:DOGE', 'currency:XDG', 'payment:dogecoin', 'payment:doge']) expect(place(node(2, { name: 'A', shop: 'books', [k]: 'yes' })).tag).toBe(k);
    expect(elementToPlace(node(3, { name: 'A', shop: 'books', 'currency:DOGE': 'no' }), ctx)).toBe('no-doge-tag');
    expect(elementToPlace(node(3, { name: 'A', shop: 'books', 'payment:cryptocurrencies': 'yes' }), ctx)).toBe('no-doge-tag');
  });
  it('rejects bad coordinates, nameless shops, private and closed places', () => {
    expect(elementToPlace(node(4, { name: 'A', shop: 'x', 'currency:DOGE': 'yes' }, 95, 0), ctx)).toBe('no-coordinates');
    expect(elementToPlace(node(4, { name: 'A', shop: 'x', 'currency:DOGE': 'yes' }, 0, 0), ctx)).toBe('no-coordinates');
    expect(elementToPlace({ type: 'way', id: 5, tags: { name: 'A', shop: 'x', 'currency:DOGE': 'yes' } }, ctx)).toBe('no-coordinates');
    expect(elementToPlace(node(6, { amenity: 'shower', 'payment:dogecoin': 'yes' }), ctx)).toBe('no-name');
    expect(elementToPlace(node(7, { name: 'A', shop: 'x', access: 'private', 'currency:DOGE': 'yes' }), ctx)).toBe('private');
    expect(elementToPlace(node(8, { name: 'A', shop: 'x', opening_hours: 'closed', 'currency:DOGE': 'yes' }), ctx)).toBe('closed');
    expect(elementToPlace(node(9, { name: 'A', 'currency:DOGE': 'yes' }), ctx)).toBe('not-a-place');
    expect(elementToPlace({ type: 'node', id: -1, lat: 1, lon: 1, tags: { name: 'A', shop: 'x', 'currency:DOGE': 'yes' } }, ctx)).toBe('not-a-place');
  });
  it('ways use their centre', () => {
    const p = place({ type: 'way', id: 10, center: { lat: 46.30206, lon: 25.2893 }, tags: { name: 'Bistro', amenity: 'cafe', 'currency:DOGE': 'yes' } });
    expect(p).toMatchObject({ id: 'osm:way/10', lat: 46.30206, lon: 25.2893, osm: { type: 'way', id: 10 } });
  });
  it('no street address or phone for something that may be a home', () => {
    const p = place(node(11, { name: 'Jo Smith Design', craft: 'photographer', 'addr:street': 'Home Rd', 'addr:housenumber': '9', 'addr:city': 'Town', phone: '+44 7700 900000', 'currency:DOGE': 'yes' }, 51.123456, -1.123456));
    expect(p.address).toBe('Town');
    expect(p.phone).toBeUndefined();
    expect(p.lat).toBe(51.123); expect(p.lon).toBe(-1.123);
  });
  it('ATMs say whose machine they are; directory links are not websites', () => {
    expect(place(node(12, { name: 'Chevron', amenity: 'atm', brand: 'ByteFederal', 'currency:DOGE': 'yes' })).name).toBe('Chevron (ByteFederal ATM)');
    expect(place(node(13, { amenity: 'atm', operator: 'Jane Doe', 'currency:DOGE': 'yes' })).name).toBe('Crypto ATM');
    expect(place(node(14, { amenity: 'atm', operator: 'Coin Group GmbH', 'currency:DOGE': 'yes' })).brand).toBe('Coin Group GmbH');
    expect(place(node(15, { name: 'B', amenity: 'cafe', website: 'https://coinmap.org/venue/1', 'currency:DOGE': 'yes' })).website).toBeUndefined();
  });
  it('categories', () => {
    const cat = (t: Record<string, string>) => place(node(20, { name: 'A', 'currency:DOGE': 'yes', ...t })).category;
    expect(cat({ amenity: 'restaurant' })).toBe('food');
    expect(cat({ shop: 'bakery' })).toBe('food');
    expect(cat({ shop: 'clothes' })).toBe('shop');
    expect(cat({ tourism: 'hotel' })).toBe('stay');
    expect(cat({ shop: 'hairdresser' })).toBe('service');
    expect(cat({ office: 'it', opening_hours: 'Mo 09:00-17:00' })).toBe('service');
    expect(cat({ amenity: 'bureau_de_change' })).toBe('atm');
    expect(cat({ tourism: 'museum' })).toBe('other');
  });
  it('hostile strings stay plain text in the data', () => {
    const p = place(node(21, { name: '<img src=x onerror=alert(1)>', shop: 'x', website: 'javascript:alert(1)', opening_hours: '<script>x</script>', 'addr:city': '"><svg onload=1>', 'currency:DOGE': 'yes' }));
    expect(p.name).toBe('<img src=x onerror=alert(1)>'); // kept as text: the page never parses it as HTML (see ui.test.ts)
    expect(p.website).toBeUndefined();
  });
});

describe('pipeline', () => {
  const online = JSON.parse(readFileSync(new URL('../data/curated/online.json', import.meta.url), 'utf8'));
  const sample = JSON.parse(readFileSync(new URL('../data/curated/osm-sample.json', import.meta.url), 'utf8'));
  it('the shipped curated files are valid', () => {
    const r = buildDataset({ osm: [{ label: 's', url: 'u', data: sample }], online, ctx });
    expect(r.report.onlineProblems).toEqual([]);
    expect(r.online.shops.length).toBeGreaterThanOrEqual(60);
    expect(r.places.places.length).toBeGreaterThan(5);
    expect(r.report.rejected['no-name']).toBe(1);
    for (const s of r.online.shops) expect(siteOf(s.evidence)).toBe(siteOf(s.url));
    expect(VERSION).toBe('0.2.0');
  });
  it('is deterministic and does not depend on input order', () => {
    const els = sample.elements as OsmElement[];
    const a = buildDataset({ osm: [{ label: 's', url: 'u', data: ans(els) }], online, ctx });
    const b = buildDataset({ osm: [{ label: 's', url: 'u', data: ans([...els].reverse()) }], online: [...online].reverse(), ctx });
    expect(JSON.stringify(a.places)).toBe(JSON.stringify(b.places));
    // online rows keep the order of the curated file (append-only = order added); the set is the same
    const ids = (f: typeof a.online) => f.shops.map((x) => x.id);
    expect([...ids(a.online)].sort()).toEqual([...ids(b.online)].sort());
    expect(ids(b.online)).toEqual([...ids(a.online)].reverse());
    const again = buildDataset({ osm: [{ label: 's', url: 'u', data: ans(els) }], online, ctx });
    expect(JSON.stringify(again.online)).toBe(JSON.stringify(a.online));
  });
  it('dedupes: same id (first source wins), same website within 100 m, similar names within 100 m', () => {
    const fresh = ans([node(1, { name: 'Fresh name', shop: 'books', 'currency:DOGE': 'yes' })]);
    const old = ans([node(1, { name: 'Old name', shop: 'books', 'currency:DOGE': 'yes' }), node(2, { name: 'Doge Café', amenity: 'cafe', 'currency:DOGE': 'yes' }, 48.2, 16.37)]);
    const more = ans([
      { type: 'way', id: 3, center: { lat: 48.2003, lon: 16.3702 }, tags: { name: 'The Doge Cafe', amenity: 'cafe', 'currency:DOGE': 'yes', website: 'https://doge.example', opening_hours: '24/7' } }, // ~35 m away
      node(4, { name: 'Branch A', shop: 'cosmetics', website: 'https://chain.example', 'currency:DOGE': 'yes' }, 37.17, -3.607),
      node(5, { name: 'Branch B', shop: 'cosmetics', website: 'https://chain.example', 'currency:DOGE': 'yes' }, 37.188, -3.613), // 2 km: kept
      node(6, { name: 'Other name', shop: 'cosmetics', website: 'https://www.chain.example/', 'currency:DOGE': 'yes' }, 37.1702, -3.607), // 22 m, same site
    ]);
    const r = buildDataset({ osm: [{ label: 'fresh', url: 'u', data: fresh }, { label: 'old', url: 'u', data: old }, { label: 'more', url: 'u', data: more }], online: [], ctx });
    const ids = r.places.places.map((p) => p.id);
    expect(ids).toEqual(['osm:node/1', 'osm:node/4', 'osm:node/5', 'osm:way/3']);
    expect(r.places.places[0]!.name).toBe('Fresh name');
    expect(r.report.duplicates.map((d) => d.why).sort()).toEqual(['same-id', 'same-website-100m', 'similar-name-100m']);
    expect(r.places.dataAsOf).toBe('2026-11-30T12:00:00.000Z');
  });
  it('exclusions and incomplete snapshots', () => {
    const r = buildDataset({ osm: [{ label: 's', url: 'u', data: ans([node(1, { name: 'A', shop: 'x', 'currency:DOGE': 'yes' })]) }], online: [], exclude: [{ id: 'osm:node/1', reason: 'closed' }], ctx });
    expect(r.places.places).toEqual([]);
    expect(r.report.excluded).toEqual(['osm:node/1']);
    expect(() => buildDataset({ osm: [{ label: 's', url: 'u', data: { ...ans([]), remark: 'runtime error: Query timed out' } }], online: [], ctx })).toThrow(/incomplete/);
  });
  it('online list rules', () => {
    const ok = { name: 'Shop', url: 'https://shop.example/', evidence: 'https://help.shop.example/pay', category: 'shopping', how: 'processor', processor: 'BitPay', checked: '2026-12-01' };
    const v = validateOnline([
      ok,
      { ...ok, name: 'Dup', evidence: 'https://shop.example/doge' },
      { ...ok, name: 'Elsewhere', url: 'https://b.example', evidence: 'https://directory.example/b' },
      { ...ok, name: 'Http', url: 'http://c.example', evidence: 'http://c.example/x' },
      { ...ok, name: 'Future', url: 'https://d.example', evidence: 'https://d.example', checked: '2030-01-01' },
      { ...ok, name: 'Cat', url: 'https://e.example', evidence: 'https://e.example', category: 'casino' },
      { ...ok, name: 'Direct+proc', url: 'https://f.example', evidence: 'https://f.example', how: 'direct' },
      { ...ok, name: '', url: 'https://g.example', evidence: 'https://g.example' },
    ], '2026-12-01');
    expect(v.shops.map((s) => s.name)).toEqual(['Shop', 'Dup']);
    expect(v.problems.map((p) => p.name)).toEqual(['Elsewhere', 'Http', 'Future', 'Cat', 'Direct+proc', '(no name)']);
    const r = buildDataset({ osm: [], online: [ok, { ...ok, name: 'Dup', evidence: 'https://shop.example/doge' }], ctx });
    expect(r.online.shops).toHaveLength(1);
    expect(r.report.duplicates[0]!.why).toBe('same-domain');
  });
  it('accepts a big raw file (5,000 elements) quickly', () => {
    const els: OsmElement[] = [];
    for (let i = 1; i <= 5000; i++) els.push(node(i, { name: 'Shop ' + i, shop: 'books', 'currency:DOGE': 'yes' }, -50 + (i % 100), -170 + Math.floor(i / 100) * 6));
    const t0 = performance.now();
    const r = buildDataset({ osm: [{ label: 'raw', url: 'u', data: ans(els) }], online: [], ctx });
    expect(r.places.places).toHaveLength(5000);
    expect(performance.now() - t0).toBeLessThan(3000);
  });
});

describe('geo', () => {
  it('distance, grid, polygons, topology', () => {
    expect(Math.round(distanceM(0, 0, 0, 1) / 1000)).toBe(111);
    const g = new GridIndex<{ lat: number; lon: number }>();
    const a = { lat: 10, lon: 10 }; g.add(a);
    expect(g.near(10.0005, 10, 100)).toEqual([a]);
    expect(g.near(10.01, 10, 100)).toEqual([]);
    g.remove(a); expect(g.near(10, 10, 100)).toEqual([]);
    expect(inPolygon(1, 1, [[[0, 0], [2, 0], [2, 2], [0, 2], [0, 0]]])).toBe(true);
    const topo = { type: 'Topology' as const, transform: { scale: [1, 1] as [number, number], translate: [0, 0] as [number, number] }, arcs: [[[0, 0], [4, 0], [0, 4], [-4, 0], [0, -4]]] as [number, number][][], objects: { countries: { type: 'GeometryCollection', geometries: [{ type: 'Polygon', arcs: [[0]], id: '1', properties: { name: 'Squareland' } }] } } };
    const c = decodeTopology(topo, 'countries');
    expect(countryAt(2, 2, c)).toBe('Squareland');
    expect(countryAt(5, 5, c)).toBeUndefined();
    expect(formatDistance(234)).toBe('230 m');
    expect(formatDistance(12345)).toBe('12.3 km');
  });
});

export type { Place };
