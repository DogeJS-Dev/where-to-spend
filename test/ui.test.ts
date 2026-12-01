// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { MapApp } from '../src/ui/app.js';
import { mountAdd, checkSubmission } from '../src/ui/add.js';
import { directions, reportPlace, reportShop, addBusinessIssue, osmEdit, prettyHours, t, STRINGS, REPO, type Place, type OnlineShop } from '../src/index.js';

const evil = '<img src=x onerror="window.__pwned=1">';
const places: Place[] = [
  { id: 'osm:node/1', name: evil, category: 'food', kind: 'cafe', lat: 48.2, lon: 16.37, address: '<script>window.__pwned=2</script>', city: 'Wien', country: 'Austria', hours: 'Mo-Fr 09:00-18:00; Sa off', website: 'https://cafe.example/', phone: '+43 1 234', tag: 'currency:DOGE', osm: { type: 'node', id: 1 } },
  { id: 'osm:node/2', name: 'Kvakomat ATM', category: 'atm', kind: 'atm', lat: 48.21, lon: 16.38, tag: 'currency:DOGE', osm: { type: 'node', id: 2 } },
  { id: 'osm:way/3', name: 'Bookshop Lärche', category: 'shop', kind: 'books', lat: 47.07, lon: 15.44, city: 'Graz', checked: '2026-05-01', tag: 'payment:dogecoin', osm: { type: 'way', id: 3 } },
];
const shops: OnlineShop[] = [
  { id: 'web:a.example', name: '"><svg onload=window.__pwned=3>', category: 'giftcards', url: 'https://a.example/', how: 'processor', processor: 'BitPay', evidence: 'https://a.example/pay', checked: '2026-12-01' },
  { id: 'web:vpn.example', name: 'Quiet VPN', category: 'privacy', url: 'https://vpn.example/', how: 'direct', evidence: 'https://vpn.example/faq', checked: '2026-11-30' },
];

async function app(geo: Geolocation | null = null) {
  document.body.innerHTML = '<div id="mp-app"></div>';
  const root = document.getElementById('mp-app')!;
  const fetchJson = vi.fn(async (u: string) => {
    if (u === 'places.json') return { format: 'dogejs-where-to-spend-places', version: 1, places };
    if (u === 'online.json') return { format: 'dogejs-where-to-spend-online', version: 1, shops };
    throw new Error('404');
  });
  const a = new MapApp({ root, urls: { places: 'places.json', online: 'online.json', world: 'world.json' }, tilesUrl: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', pageUrl: 'https://dogejs.com/map/', storage: null, geolocation: geo, fetchJson });
  a.start();
  await new Promise((r) => setTimeout(r, 0));
  return { a, root, fetchJson };
}

describe('the page renders untrusted text as text', () => {
  it('list, card and online cards never create markup from data', async () => {
    const { root } = await app();
    const items = [...root.querySelectorAll('.mp-item')];
    expect(items.map((b) => b.querySelector('.mp-item-n')!.textContent)).toContain(evil);
    expect(items).toHaveLength(2); // the ATM is not in "All"
    (items.find((b) => b.textContent!.includes(evil)) as HTMLButtonElement).click();
    const card = root.querySelector('.mp-card')!;
    expect(card.hasAttribute('hidden')).toBe(false);
    expect(card.querySelector('h3')!.textContent).toBe(evil);
    expect(card.textContent).toContain('<script>window.__pwned=2</script>');
    expect(card.textContent).toContain('Mon–Fri 09:00–18:00 · Sat closed');
    expect(document.activeElement).toBe(card.querySelector('h3'));
    (root.querySelector('#mp-tab-online') as HTMLButtonElement).click();
    expect(root.querySelector('.mp-shop h3')!.textContent).toBe(shops[0]!.name);
    expect(document.querySelectorAll('img, script, svg[onload]').length).toBe(0);
    expect(document.querySelectorAll('svg:not(.mp-ic)').length).toBe(0);
    expect((window as unknown as { __pwned?: number }).__pwned).toBeUndefined();
  });
  it('links are only https/tel and open outside', async () => {
    const { root } = await app();
    (root.querySelector('.mp-item') as HTMLButtonElement).click();
    for (const a of root.querySelectorAll<HTMLAnchorElement>('a[href]')) expect(a.getAttribute('href')).toMatch(/^(https:\/\/|tel:\+?[0-9]+$|#)/);
    const tel = root.querySelector<HTMLAnchorElement>('a[href^="tel:"]');
    expect(tel?.getAttribute('href')).toBe('tel:+431234');
  });
});

describe('filters, search, keyboard', () => {
  it('chips and search', async () => {
    const { root } = await app();
    const chip = (label: string) => [...root.querySelectorAll<HTMLButtonElement>('.mp-chip')].find((b) => b.textContent === label)!;
    chip(t('cat.atm')).click();
    expect([...root.querySelectorAll('.mp-item-n')].map((n) => n.textContent)).toEqual(['Kvakomat ATM']);
    expect(root.textContent).toContain(t('list.atmNote'));
    chip(t('cat.all')).click();
    const q = root.querySelector<HTMLInputElement>('#mp-q')!;
    q.value = 'larche graz'; q.dispatchEvent(new Event('input'));
    await new Promise((r) => setTimeout(r, 200));
    expect([...root.querySelectorAll('.mp-item-n')].map((n) => n.textContent)).toEqual(['Bookshop Lärche']);
    expect(root.querySelector('.mp-count')!.textContent).toBe('1 place matches "larche graz"');
    const oq = root.querySelector<HTMLInputElement>('#mp-oq')!;
    oq.value = 'bitpay'; oq.dispatchEvent(new Event('input'));
    await new Promise((r) => setTimeout(r, 200));
    expect(root.querySelectorAll('.mp-shop')).toHaveLength(1);
  });
  it('tabs work with arrow keys; Escape closes the card and gives focus back', async () => {
    const { root } = await app();
    const tabs = root.querySelector('.mp-tabs')!;
    (root.querySelector('#mp-tab-places') as HTMLElement).focus();
    tabs.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(document.activeElement?.id).toBe('mp-tab-online');
    expect((root.querySelector('#mp-panel-online') as HTMLElement).hidden).toBe(false);
    tabs.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
    expect(document.activeElement?.id).toBe('mp-tab-places');
    const item = root.querySelector('.mp-item') as HTMLButtonElement;
    item.click();
    root.querySelector('.mp-card')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect((root.querySelector('.mp-card') as HTMLElement).hidden).toBe(true);
    expect(document.activeElement).toBe(item);
  });
  it('Near me asks only when tapped, and sorts by distance on this device', async () => {
    const getCurrentPosition = vi.fn((ok: PositionCallback) => ok({ coords: { latitude: 47.07, longitude: 15.44 } } as GeolocationPosition));
    const { root, fetchJson } = await app({ getCurrentPosition } as unknown as Geolocation);
    expect(getCurrentPosition).not.toHaveBeenCalled();
    (root.querySelector('.mp-near') as HTMLButtonElement).click();
    expect(getCurrentPosition).toHaveBeenCalledTimes(1);
    expect(root.querySelector('.mp-item-n')!.textContent).toBe('Bookshop Lärche');
    expect(root.querySelector('.mp-item-m')!.textContent).toBe('10 m');
    expect(fetchJson.mock.calls.map((c) => c[0]).sort()).toEqual(['online.json', 'places.json', ]); // no map library here, so no outline request
    const denied = vi.fn((_ok: PositionCallback, bad: PositionErrorCallback) => bad({ code: 1 } as GeolocationPositionError));
    const b = await app({ getCurrentPosition: denied } as unknown as Geolocation);
    (b.root.querySelector('.mp-near') as HTMLButtonElement).click();
    expect(b.root.querySelector('.mp-msg')!.textContent).toBe(t('near.denied'));
  });
  it('shows a calm message when data cannot load', async () => {
    document.body.innerHTML = '<div id="mp-app"></div>';
    const root = document.getElementById('mp-app')!;
    new MapApp({ root, urls: { places: 'p', online: 'o', world: 'w' }, tilesUrl: null, pageUrl: 'x', fetchJson: async () => { throw new Error('offline'); } }).start();
    await new Promise((r) => setTimeout(r, 0));
    expect(root.querySelector('.mp-count')!.textContent).toBe(t('list.loadFailed'));
  });
});

describe('links and the add form', () => {
  it('directions, OSM and GitHub links', () => {
    const d = directions(places[2]!);
    expect(d.osm).toBe('https://www.openstreetmap.org/directions?route=%3B47.07%2C15.44#map=17/47.07/15.44');
    expect(d.google).toBe('https://www.google.com/maps/dir/?api=1&destination=47.07%2C15.44');
    expect(d.apple).toContain('daddr=47.07%2C15.44');
    expect(osmEdit(places[2]!)).toBe('https://www.openstreetmap.org/edit?way=3');
    const r = new URL(reportPlace(places[0]!, 'https://dogejs.com/map/'));
    expect(r.origin + r.pathname).toBe(`https://github.com/${REPO}/issues/new`);
    expect(r.searchParams.get('body')).toContain('osm:node/1');
    expect(new URL(reportShop(shops[1]!, 'https://dogejs.com/map/')).searchParams.get('body')).toContain('https://vpn.example/faq');
    expect(prettyHours('24/7')).toBe('Open 24 hours, every day');
  });
  it('add form: checks, issue text, copy for a pull request, nothing sent', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch' as never);
    document.body.innerHTML = '<div id="add"></div>';
    const root = document.getElementById('add')!;
    const writeText = vi.fn(async () => {});
    mountAdd(root, { writeText } as unknown as Clipboard);
    const open = root.querySelector<HTMLAnchorElement>('#mp-add-open')!;
    expect(open.getAttribute('aria-disabled')).toBe('true');
    const set = (id: string, v: string) => { const i = root.querySelector<HTMLInputElement>('#mp-add-' + id)!; i.value = v; i.dispatchEvent(new Event('input')); };
    (root.querySelector('#mp-add-kind-online') as HTMLInputElement).click();
    set('name', 'Good Shop'); set('website', 'https://good.example'); set('evidence', 'https://other.example/doge');
    expect(open.getAttribute('aria-disabled')).toBe('true');
    open.click();
    expect(root.querySelector('.mp-problems')!.textContent).toContain('own website (good.example)');
    set('evidence', 'https://help.good.example/doge');
    expect(open.getAttribute('aria-disabled')).toBe('false');
    const body = new URL(open.href).searchParams.get('body')!;
    expect(body).toContain('"evidence": "https://help.good.example/doge"');
    (root.querySelector('#mp-add-copy') as HTMLButtonElement).click();
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('"name": "Good Shop"'));
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(checkSubmission({ kind: 'place', name: 'Café', website: '', evidence: '', how: '', processor: '', category: '', address: '1 Main St' })).toEqual([]);
    expect(addBusinessIssue({ kind: 'place', name: 'Café', website: '', evidence: '', how: '', processor: '', category: '', address: '1 Main St' }, '2026-12-01')).toContain('currency%3ADOGE%3Dyes');
  });
  it('every string key is used text, no developer words', () => {
    for (const v of Object.values(STRINGS)) expect(v).not.toMatch(/undefined|null|TODO|API|JSON|localStorage/);
  });
});
