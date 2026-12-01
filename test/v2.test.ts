// @vitest-environment jsdom
/* 0.2.0: fragments, CSV, numbers, online filters/sort/views, recently added, stale, copy link, default tab,
   any-spelling OSM keys, static category pages. */
import { describe, expect, it, beforeEach } from 'vitest';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MapApp } from '../src/ui/app.js';
import {
  parseHash, toHash, regionHint, DEFAULT_STATE, placesCsv, onlineCsv, cell, numbers, recentlyAdded, countBy,
  shopFilter, sortShops, indexShops, validateOnline, dogeTag, elementToPlace, buildDataset, ONLINE_CATEGORIES, STRINGS,
  type OnlineShop, type Place,
} from '../src/index.js';
import { buildQuery, countKeys, ANY_SPELLING } from '../scripts/fetch-osm.mjs';
// @ts-expect-error plain JavaScript build helper, no types
import { categoryPages } from '../scripts/category-pages.mjs';

const evil = '<img src=x onerror="window.__pwned=1">';
const shop = (i: number, o: Partial<OnlineShop> = {}): OnlineShop => ({ id: `web:s${i}.example`, name: `Shop ${String.fromCharCode(90 - i)}`, category: 'internet', url: `https://s${i}.example/`, how: 'processor', evidence: `https://s${i}.example/pay`, checked: '2026-11-0' + (1 + (i % 9)), added: '2026-12-01', ...o });

describe('address fragment', () => {
  it('round-trips every filter and keeps old links working', () => {
    const st = { ...DEFAULT_STATE, tab: 'online' as const, cat: 'charity', how: 'direct' as const, q: 'save children', sort: 'checked' as const, view: 'list' as const };
    const h = toHash(st);
    expect(h).toBe('#online&cat=charity&how=direct&q=save%20children&sort=checked&view=list');
    const back = parseHash(h);
    expect(back).toMatchObject({ tab: 'online', cat: 'charity', how: 'direct', q: 'save children', sort: 'checked', view: 'list', explicit: true });
    expect(parseHash('#online')).toMatchObject({ tab: 'online', cat: 'all', explicit: true });
    expect(parseHash('#places')).toMatchObject({ tab: 'places', explicit: true });
    expect(parseHash('#p=node/123')).toMatchObject({ tab: 'places', place: 'node/123' });
    expect(parseHash('#s=Bitrefill.com')).toMatchObject({ tab: 'online', shop: 'bitrefill.com' });
    expect(parseHash('#places&cat=shop&country=cz&q=caf%C3%A9')).toMatchObject({ pcat: 'shop', country: 'CZ', pq: 'café' });
    expect(toHash({ ...DEFAULT_STATE })).toBe('#places');
  });
  it('ignores hostile or unknown values', () => {
    expect(parseHash('#online&cat=<script>&how=evil&sort=x&view=y').cat).toBe('all');
    expect(parseHash('#online&q=' + encodeURIComponent(evil)).q).toBe('');
    expect(parseHash('#places&country=XYZ').country).toBe('');
    expect(parseHash('#p=node/abc').explicit).toBe(false);
    expect(parseHash('#s=a b').explicit).toBe(false);
    expect(parseHash('#javascript:alert(1)').explicit).toBe(false);
    expect(parseHash('#online&q=%E0%A4%A').explicit).toBe(true); // bad escape: no throw
  });
  it('region hint comes only from the language list', () => {
    expect(regionHint(['en-GB', 'en'])).toBe('GB');
    expect(regionHint(['de', 'cs-CZ'])).toBe('CZ');
    expect(regionHint(['zh-Hant-TW'])).toBe('TW');
    expect(regionHint(['en'])).toBe('');
    expect(regionHint(undefined)).toBe('');
  });
});

describe('CSV', () => {
  it('quotes, keeps text as text and never lets a cell become a formula', () => {
    expect(cell('plain')).toBe('plain');
    expect(cell('a,b')).toBe('"a,b"');
    expect(cell('say "hi"')).toBe('"say ""hi"""');
    expect(cell('=HYPERLINK("http://x")')).toBe('"\'=HYPERLINK(""http://x"")"');
    expect(cell('+1 555')).toBe("'+1 555");
    expect(cell('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(cell(-3.5)).toBe('-3.5');
    expect(cell(undefined)).toBe('');
    const p: Place = { id: 'osm:node/1', name: '=cmd|"/c calc"!A1', category: 'shop', kind: 'books', lat: 1.5, lon: -2.25, tag: 'currency:DOGE', osm: { type: 'node', id: 1 }, address: 'Line 1\nLine 2' };
    const csv = placesCsv([p]);
    const [head, row] = csv.split('\r\n');
    expect(head).toBe('id,name,category,kind,lat,lon,address,city,country,cc,hours,website,phone,brand,checked,tag,osm_url');
    expect(row).toContain(`"'=cmd|""/c calc""!A1"`);
    expect(csv).toContain('"Line 1\nLine 2"');
    expect(csv).toContain('https://www.openstreetmap.org/node/1');
    expect(onlineCsv([shop(1, { stale: '2026-12-01', note: 'a, b' })]).split('\r\n')[1]).toBe('web:s1.example,Shop Y,internet,https://s1.example/,processor,,https://s1.example/pay,2026-11-02,2026-12-01,2026-12-01,,"a, b"');
  });
});

describe('numbers, recent, filters and sort', () => {
  it('counts by kind and country, doors and ATMs apart', () => {
    const pl = [
      { category: 'shop', country: 'Spain' }, { category: 'shop', country: 'Spain' }, { category: 'food', country: 'Czechia' }, { category: 'atm', country: 'Spain' },
    ] as Place[];
    const n = numbers(pl, [shop(1), shop(2, { category: 'charity', how: 'direct' })]);
    expect(n).toMatchObject({ online: 2, onlineDirect: 1, places: 3, atms: 1 });
    expect(n.placeCountries).toEqual([['Spain', 2], ['Czechia', 1]]);
    expect(countBy(['b', 'a', 'b'], (x) => x)).toEqual([['b', 2], ['a', 1]]);
  });
  it('recently added: newest date first, then later in the file first', () => {
    const list = [shop(1, { added: '2026-11-01' }), shop(2), shop(3), shop(4, { added: '2026-10-01' })];
    expect(recentlyAdded(list, 3).map((s) => s.id)).toEqual(['web:s3.example', 'web:s2.example', 'web:s1.example']);
  });
  it('filters by kind, how and words; sorts A-Z, checked, added', () => {
    const list = [shop(1, { category: 'charity', how: 'direct' }), shop(2), shop(3, { name: 'Alpha Hosting' })];
    const idx = indexShops(list).map((x, i) => ({ x, i }));
    const pick = (cat: string, how: string, q: string) => idx.filter(({ x }) => shopFilter(cat, how, q)(x)).map(({ x }) => x.item.id);
    expect(pick('charity', 'all', '')).toEqual(['web:s1.example']);
    expect(pick('all', 'processor', '')).toEqual(['web:s2.example', 'web:s3.example']);
    expect(pick('all', 'all', 'alpha')).toEqual(['web:s3.example']);
    const rows = idx.map(({ x, i }) => ({ item: x.item, i }));
    expect(sortShops(rows, 'az').map((r) => r.item.name)).toEqual(['Alpha Hosting', 'Shop X', 'Shop Y']);
    expect(sortShops(rows, 'checked').map((r) => r.item.checked)).toEqual(['2026-11-04', '2026-11-03', '2026-11-02']);
    expect(sortShops(rows, 'added').map((r) => r.i)).toEqual([2, 1, 0]);
  });
  it('validates added and stale dates', () => {
    const base = { name: 'X', category: 'internet', url: 'https://x.example/', how: 'direct', evidence: 'https://x.example/p', checked: '2026-11-01' };
    expect(validateOnline([{ ...base, added: '2026-11-01', stale: '2026-12-01' }], '2026-12-01').shops[0]).toMatchObject({ added: '2026-11-01', stale: '2026-12-01' });
    expect(validateOnline([{ ...base, added: '2027-01-01' }], '2026-12-01').problems[0]!.problem).toMatch(/added/);
    expect(validateOnline([{ ...base, stale: 'soon' }], '2026-12-01').problems[0]!.problem).toMatch(/stale/);
    expect(validateOnline([{ ...base, category: 'education' }], '2026-12-01').shops).toHaveLength(1);
    expect(ONLINE_CATEGORIES.every((c) => `ocat.${c}` in STRINGS)).toBe(true);
  });
});

describe('OpenStreetMap: other spellings', () => {
  const ctx = { today: '2026-12-01' };
  const el = (tags: Record<string, string>) => ({ type: 'node', id: 9, lat: 50, lon: 14, tags: { name: 'Pivnice', amenity: 'pub', ...tags } });
  it('the build accepts any spelling of the Dogecoin key, case-insensitive values', () => {
    expect(dogeTag({ 'currency:doge': 'Yes' })).toBe('currency:doge');
    expect(dogeTag({ 'currency:crypto:DOGE': 'yes' })).toBe('currency:crypto:DOGE');
    expect(dogeTag({ 'payment:DogeCoin': 'only' })).toBe('payment:DogeCoin');
    expect(dogeTag({ 'payment:cryptocurrencies:dogecoin': 'yes' })).toBe('payment:cryptocurrencies:dogecoin');
    expect(dogeTag({ 'payment:dogecoin_cash': 'yes', 'currency:DOGEX': 'yes' })).toBeUndefined();
    expect(dogeTag({ 'currency:doge': 'no' })).toBeUndefined();
    expect(dogeTag({ 'currency:DOGE': 'yes', 'currency:doge': 'yes' })).toBe('currency:DOGE'); // the documented key wins
    const p = elementToPlace(el({ 'currency:doge': 'yes', 'check_date:currency:doge': '2026-03-04' }), ctx) as Place;
    expect(p.tag).toBe('currency:doge');
    expect(p.checked).toBe('2026-03-04');
  });
  it('the country code is kept next to the name', () => {
    const p = elementToPlace(el({ 'currency:DOGE': 'yes', 'addr:country': 'cz' }), { ...ctx, countryName: (c: string) => (c === 'CZ' ? 'Czechia' : undefined) }) as Place;
    expect(p).toMatchObject({ cc: 'CZ', country: 'Czechia' });
  });
  it('fetch: --any-spelling adds one pattern clause; the census counts every spelling', () => {
    expect(buildQuery(900)).not.toContain('nwr[~');
    const q = buildQuery(900, true);
    expect(q).toContain(`nwr[~"${ANY_SPELLING}"~"^(yes|only)$",i];`);
    expect(countKeys([{ tags: { 'currency:DOGE': 'yes' } }, { tags: { 'currency:doge': 'YES', 'payment:dogecoin': 'no' } }, { tags: { amenity: 'cafe' } }]))
      .toEqual({ 'currency:DOGE': 1, 'currency:XDG': 0, 'payment:dogecoin': 0, 'payment:doge': 0, 'currency:doge': 1 });
  });
  it('the shipped data still builds and online rows keep the order added', async () => {
    const online = JSON.parse(await readFile(join(process.cwd(), 'data/curated/online.json'), 'utf8'));
    const r = buildDataset({ osm: [], online, ctx });
    expect(r.report.onlineProblems).toEqual([]);
    expect(r.online.release).toBe('0.2.0');
    expect(r.online.shops.map((s) => s.name)).toEqual(online.map((s: { name: string }) => s.name));
    expect(r.online.shops.every((s) => s.added)).toBe(true);
    const rej = JSON.parse(await readFile(join(process.cwd(), 'data/curated/rejected.json'), 'utf8'));
    const listed = new Set(r.online.shops.map((s) => s.name));
    for (const x of rej) { expect(x.reason, x.name).toBeTruthy(); expect(x.checked).toMatch(/^\d{4}-\d{2}-\d{2}$/); if (x.verdict === 'reject') expect(listed.has(x.name)).toBe(false); }
  });
});

describe('static category pages', () => {
  it('escape every value and keep the generated header and footer as they were', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'mp-'));
    const page = '<!doctype html><html><head><title>T</title><meta name="description" content="d"><link rel="canonical" href="https://dogejs.com/map/">\n<link rel="stylesheet" href="vendor/leaflet.css?v=1">\n<script type="application/ld+json">{"a":1}</script>\n</head><body><header>HEAD</header><main id="top">APP</main><footer>FOOT</footer>\n<script src="map.js?v=1" defer></script>\n</body></html>';
    await writeFile(join(dir, 'index.html'), page);
    await writeFile(join(dir, 'list-gone.html'), 'old');
    const online = { shops: [shop(1, { name: evil, category: 'charity', evidence: 'https://s1.example/"><script>', stale: '2026-12-01' }), shop(2, { category: 'charity' }), shop(3)] };
    const written = await categoryPages({ siteMap: dir, online, labels: { charity: 'Charities', internet: 'Hosting and domains' } });
    expect(written).toEqual(['list-charity.html', 'list-internet.html']);
    const html = await readFile(join(dir, 'list-charity.html'), 'utf8');
    expect(html).toContain('<header>HEAD</header>');
    expect(html).toContain('<footer>FOOT</footer>');
    expect(html).not.toContain('map.js');
    expect(html).not.toContain('leaflet.css');
    expect(html).toContain('<link rel="canonical" href="https://dogejs.com/map/list-charity.html">');
    expect(html).toContain('&lt;img src=x onerror=&quot;window.__pwned=1&quot;&gt;');
    expect(html).not.toContain('<img src=x');
    expect(html).not.toContain('"><script>');
    expect(html).toContain('Not confirmed at the last check');
    expect(html).toContain('<title>Charities that accept Dogecoin (2) | DogeJS</title>');
    await expect(readFile(join(dir, 'list-gone.html'), 'utf8')).rejects.toThrow();
  });
});

describe('the online tab', () => {
  const cz = (i: number, cc = 'CZ', country = 'Czechia'): Place => ({ id: `osm:node/${i}`, name: 'Café ' + i, category: 'food', kind: 'cafe', lat: 50.08 + i / 100, lon: 14.42, city: 'Praha', country, cc, tag: 'currency:DOGE', osm: { type: 'node', id: i } });
  const places: Place[] = [...Array.from({ length: 10 }, (_, i) => cz(i + 1)), cz(11, 'US', 'United States'), cz(12, 'US', 'United States'), cz(13, 'US', 'United States')];
  const shops = [
    shop(1, { name: evil, category: 'charity', how: 'direct' }),
    ...Array.from({ length: 60 }, (_, i) => shop(i + 2)),
    shop(70, { name: 'Old News Hosting', stale: '2026-12-01', checked: '2026-01-01' }),
  ];
  let copied: string[] = [];
  async function app(hash = '', languages: string[] = ['en-US']) {
    history.replaceState(null, '', '/map/' + hash);
    document.body.innerHTML = '<div id="mp-app"></div><div id="mp-numbers"></div><code id="mp-embed-code"></code>';
    copied = [];
    const a = new MapApp({
      root: document.getElementById('mp-app')!, urls: { places: 'p', online: 'o', world: 'w' }, tilesUrl: null, pageUrl: 'https://dogejs.com/map/', storage: null, geolocation: null,
      fetchJson: async (u) => (u === 'p' ? { places } : u === 'o' ? { shops } : Promise.reject(new Error('404'))),
      clipboard: { writeText: async (s: string) => { copied.push(s); } } as unknown as Clipboard,
      languages, numbersEl: document.getElementById('mp-numbers'), embedEl: document.getElementById('mp-embed-code'),
    });
    a.start();
    await new Promise((r) => setTimeout(r, 0));
    return document.getElementById('mp-app')!;
  }
  beforeEach(() => { (window as unknown as { __pwned?: number }).__pwned = undefined; });
  const panel = (root: HTMLElement, t: string) => root.querySelector<HTMLElement>(`#mp-panel-${t}`)!;

  it('opens on the online tab when the visitor has no places nearby, on the map when they do', async () => {
    let root = await app('', ['en-US']); // three places in a whole country: not "near"
    expect(panel(root, 'online').hidden).toBe(false);
    root = await app('', ['cs-CZ', 'en']);
    expect(panel(root, 'places').hidden).toBe(false);
    root = await app('#online', ['cs-CZ']);
    expect(panel(root, 'online').hidden).toBe(false); // a link always wins
  });
  it('pages long lists, filters by how, switches layout, and writes it all to the address', async () => {
    const root = await app('#online');
    expect(root.querySelectorAll('.mp-shop')).toHaveLength(48);
    (root.querySelector('.mp-shopbox > .mp-more') as HTMLButtonElement).click();
    expect(root.querySelectorAll('.mp-shop')).toHaveLength(62);
    const seg = [...root.querySelectorAll<HTMLButtonElement>('.mp-seg-b')];
    seg.find((b) => b.textContent === 'Straight to them')!.click();
    expect(root.querySelectorAll('.mp-shop')).toHaveLength(1);
    expect(location.hash).toBe('#online&how=direct');
    seg.find((b) => b.textContent!.includes('Compact'))!.click();
    expect(root.querySelector('.mp-shops')!.classList.contains('is-list')).toBe(true);
    expect(location.hash).toBe('#online&how=direct&view=list');
    expect(document.getElementById('mp-embed-code')!.textContent).toContain('https://dogejs.com/map/?embed#online&amp;how=direct&amp;view=list'.replace(/&amp;/g, '&'));
    const sel = root.querySelector<HTMLSelectElement>('#mp-sort')!;
    sel.value = 'checked'; sel.dispatchEvent(new Event('change'));
    expect(location.hash).toBe('#online&how=direct&sort=checked&view=list');
  });
  it('restores a shared link, chips show counts, empty results offer a way out', async () => {
    const root = await app('#online&cat=charity&q=zzz');
    expect(root.querySelector('.mp-empty')!.hasAttribute('hidden')).toBe(false);
    const chips = [...panel(root, 'online').querySelectorAll<HTMLButtonElement>('.mp-chip')];
    expect(chips.find((b) => b.getAttribute('aria-pressed') === 'true')!.textContent).toBe('Charities1');
    expect(chips.filter((b) => !b.hidden).map((b) => b.textContent)).toEqual(['All62', 'Hosting and domains61', 'Charities1']);
    [...root.querySelectorAll<HTMLButtonElement>('.mp-empty .mp-textbtn')][0]!.click();
    expect(root.querySelectorAll('.mp-shop')).toHaveLength(48);
    expect(location.hash).toBe('#online');
  });
  it('recently added, stale mark, copy link and the numbers; all as text', async () => {
    const root = await app('#online');
    const recent = [...root.querySelectorAll('.mp-recent-i')].map((b) => b.textContent);
    expect(recent[0]).toBe('Old News Hosting');
    expect(recent).toHaveLength(8);
    const sel = root.querySelector<HTMLSelectElement>('#mp-sort')!;
    sel.value = 'checked'; sel.dispatchEvent(new Event('change'));
    expect([...root.querySelectorAll('.mp-shop')].find((li) => li.textContent!.includes('Old News'))).toBeUndefined(); // page 2 now
    (root.querySelector('.mp-recent-i') as HTMLButtonElement).click(); // the strip still finds it
    const li = [...root.querySelectorAll('.mp-shop')].find((x) => x.textContent!.includes('Old News'))!;
    expect(li.classList.contains('is-on')).toBe(true);
    expect(li.querySelector('.mp-shop-stale')!.textContent).toContain('Not confirmed at the last check (1 Dec 2026)');
    expect(location.hash).toBe('#s=s70.example');
    (li.querySelector('.mp-copy') as HTMLButtonElement).click();
    await new Promise((r) => setTimeout(r, 0));
    expect(copied).toEqual(['https://dogejs.com/map/#s=s70.example']);
    expect(root.querySelector('.mp-shop h3')!.textContent).not.toContain('<');
    const evilLi = [...root.querySelectorAll('.mp-shop h3')].find((h) => h.textContent === evil);
    expect(evilLi).toBeTruthy();
    const nums = document.getElementById('mp-numbers')!;
    expect(nums.textContent).toContain('62 online shops and services, 1 paid straight to the business');
    expect(nums.textContent).toContain('13 places with a door in 2 countries');
    expect(document.querySelectorAll('img, script, [style*="url"]').length).toBe(0);
    expect((window as unknown as { __pwned?: number }).__pwned).toBeUndefined();
    [...nums.querySelectorAll<HTMLButtonElement>('button.mp-num-l')].find((b) => b.textContent === 'Charities')!.click();
    expect(location.hash).toBe('#online&cat=charity&sort=checked'); // the kind changes, the visitor's sort stays
  });
  it('a country filter on the map tab', async () => {
    const root = await app('#places&country=CZ', ['en-US']);
    expect(panel(root, 'places').hidden).toBe(false);
    const sel = root.querySelector<HTMLSelectElement>('#mp-country')!;
    expect(sel.value).toBe('CZ');
    expect([...sel.options].map((o) => o.textContent)).toEqual(['All countries', 'Czechia (10)', 'United States (3)']);
    expect(root.querySelector('#mp-panel-places .mp-count')!.textContent).toBe('10 places in Czechia');
    sel.value = 'US'; sel.dispatchEvent(new Event('change'));
    expect(location.hash).toBe('#places&country=US');
    expect(root.querySelectorAll('.mp-item')).toHaveLength(3);
  });
});
