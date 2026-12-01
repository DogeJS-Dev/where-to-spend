/* The "Where to spend Dogecoin" app: two tabs (places on a map with a list, and online shops), search,
   chips, Near me, and a card for one place. All data is read from the two static JSON files. */
import { ONLINE_CATEGORIES, PLACE_CATEGORIES, type OnlineFile, type OnlineShop, type Place, type PlacesFile } from '../schema.js';
import { kindLabel, niceDate, t, type StringKey } from '../strings.js';
import { byDistance, indexPlaces, indexShops, matches, placeFilter, prettyHours, type Indexed } from '../search.js';
import { directions, osmEdit, reportPlace, reportShop } from '../links.js';
import { domainOf } from '../text.js';
import { formatDistance } from '../geo.js';
import { ICONS, h, icon } from './dom.js';
import { MapView, inBounds, reducedMotion } from './map.js';

export interface AppOptions {
  root: HTMLElement;
  urls: { places: string; online: string; world: string };
  tilesUrl: string | null;
  pageUrl: string;
  L?: unknown;
  storage?: Storage | null;
  geolocation?: Geolocation | null;
  fetchJson?: (url: string) => Promise<unknown>;
}

type Tab = 'places' | 'online';
const PAGE = 40;
const STREETS_KEY = 'dogejs.map.streets';

export class MapApp {
  private tab: Tab = 'places';
  private placeCat = 'all';
  private shopCat = 'all';
  private qPlaces = '';
  private qShops = '';
  private places: Indexed<Place>[] = [];
  private shops: Indexed<OnlineShop>[] = [];
  private placesFile: PlacesFile | null = null;
  private you: { lat: number; lon: number } | null = null;
  private limit = PAGE;
  private selected: Place | null = null;
  private returnFocus: HTMLElement | null = null;
  private view: MapView | null = null;
  private filtered: Place[] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;

  // elements
  private tabs!: Record<Tab, HTMLButtonElement>;
  private panels!: Record<Tab, HTMLElement>;
  private placeChips = new Map<string, HTMLButtonElement>();
  private shopChips = new Map<string, HTMLButtonElement>();
  private placeInput!: HTMLInputElement;
  private shopInput!: HTMLInputElement;
  private nearBtn!: HTMLButtonElement;
  private nearMsg!: HTMLElement;
  private mapEl!: HTMLElement;
  private mapNote!: HTMLElement;
  private hint!: HTMLElement;
  private streetsBox!: HTMLInputElement;
  private card!: HTMLElement;
  private count!: HTMLElement;
  private list!: HTMLUListElement;
  private more!: HTMLButtonElement;
  private listFoot!: HTMLElement;
  private shopCount!: HTMLElement;
  private shopList!: HTMLUListElement;

  constructor(private o: AppOptions) {}

  start(): void {
    this.build();
    const fetchJson = this.o.fetchJson ?? ((u: string) => fetch(u).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); }));
    fetchJson(this.o.urls.places).then((d) => this.gotPlaces(d as PlacesFile)).catch(() => this.placesFailed());
    fetchJson(this.o.urls.online).then((d) => this.gotShops(d as OnlineFile)).catch(() => {
      this.shopCount.textContent = t('online.loadFailed');
      this.shopCount.classList.add('is-bad');
    });
    this.startMap(fetchJson);
    this.fromHash();
    window.addEventListener('hashchange', () => this.fromHash());
  }

  /* ---------- structure ---------- */
  private build(): void {
    const tabBtn = (tab: Tab, label: StringKey, ic: readonly string[]) => h('button', {
      type: 'button', role: 'tab', class: 'mp-tab', id: `mp-tab-${tab}`, 'aria-controls': `mp-panel-${tab}`,
      'aria-selected': tab === this.tab ? 'true' : 'false', tabindex: tab === this.tab ? '0' : '-1',
      onclick: () => this.setTab(tab, true),
    }, icon(ic), h('span', {}, t(label)), h('span', { class: 'mp-tab-n', id: `mp-n-${tab}` }));
    this.tabs = { places: tabBtn('places', 'tab.places', ICONS.pin), online: tabBtn('online', 'tab.online', ICONS.globe) };
    const tablist = h('div', { class: 'mp-tabs', role: 'tablist', 'aria-label': t('tab.places') + ' / ' + t('tab.online') }, this.tabs.places, this.tabs.online);
    tablist.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && e.key !== 'Home' && e.key !== 'End') return;
      e.preventDefault();
      const next: Tab = (e.key === 'Home' ? 'places' : e.key === 'End' ? 'online' : this.tab === 'places' ? 'online' : 'places');
      this.setTab(next, true);
    });

    // places panel
    this.placeInput = h('input', { type: 'search', id: 'mp-q', class: 'mp-input', placeholder: t('search.placesHint'), autocomplete: 'off', enterkeyhint: 'search', spellcheck: 'false' });
    this.placeInput.addEventListener('input', () => this.debounce(() => { this.qPlaces = this.placeInput.value; this.refilter(); }));
    const placeForm = h('form', { class: 'mp-search', role: 'search', onsubmit: (e: Event) => { e.preventDefault(); this.qPlaces = this.placeInput.value; this.refilter(); if (this.view && this.qPlaces.trim()) this.view.fit(this.filtered); } },
      h('label', { for: 'mp-q', class: 'mp-sr' }, t('search.places')), icon(ICONS.search, 'mp-ic mp-search-ic'), this.placeInput);
    this.nearBtn = h('button', { type: 'button', class: 'u-btn alt mp-near', onclick: () => this.nearMe() }, icon(ICONS.locate), h('span', {}, t('near.button')));
    this.nearMsg = h('p', { class: 'mp-msg', role: 'status', 'aria-live': 'polite' });
    const placeChips = h('div', { class: 'mp-chips', role: 'group', 'aria-label': t('chips.places') });
    for (const c of ['all', ...PLACE_CATEGORIES.filter((c) => c !== 'atm' && c !== 'other'), 'other', 'atm']) {
      const b = h('button', { type: 'button', class: 'mp-chip mp-c-' + c, 'aria-pressed': c === this.placeCat ? 'true' : 'false', onclick: () => { this.placeCat = c; this.syncChips(); this.refilter(); } },
        icon(ICONS[c as keyof typeof ICONS] ?? ICONS.all), h('span', {}, t(('cat.' + c) as StringKey)));
      this.placeChips.set(c, b); placeChips.append(b);
    }
    this.mapEl = h('div', { class: 'mp-map', id: 'mp-map' });
    this.mapNote = h('p', { class: 'mp-mapnote', role: 'status', hidden: true });
    this.hint = h('p', { class: 'mp-hint', hidden: true }, t('map.zoomHint'));
    this.streetsBox = h('input', { type: 'checkbox', id: 'mp-streets', role: 'switch' });
    this.streetsBox.addEventListener('change', () => this.setStreets(this.streetsBox.checked, true));
    const streets = h('div', { class: 'mp-streets' },
      h('label', { for: 'mp-streets' }, this.streetsBox, h('span', { class: 'mp-switch', 'aria-hidden': 'true' }), h('span', {}, t('map.streets'))),
      h('details', { class: 'mp-why' }, h('summary', { 'aria-label': t('map.streets') + ': ?' }, '?'), h('p', {}, t('map.streetsHelp'))));
    this.card = h('section', { class: 'mp-card', hidden: true, 'aria-live': 'polite' });
    this.card.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); this.closeCard(); } });
    this.count = h('p', { class: 'mp-count', role: 'status', 'aria-live': 'polite' }, t('list.loading'));
    this.list = h('ul', { class: 'mp-list', 'aria-label': t('tab.places') });
    this.more = h('button', { type: 'button', class: 'u-btn alt sm mp-more', hidden: true, onclick: () => { this.limit += PAGE; this.renderList(true); } });
    this.listFoot = h('div', { class: 'mp-listfoot' });
    this.panels = {
      places: h('div', { class: 'mp-panel', role: 'tabpanel', id: 'mp-panel-places', 'aria-labelledby': 'mp-tab-places' },
        h('div', { class: 'mp-tools' }, placeForm, this.nearBtn), this.nearMsg, placeChips,
        h('div', { class: 'mp-split' },
          h('div', { class: 'mp-mapwrap' }, this.mapEl, streets, this.hint, this.mapNote, this.card),
          h('div', { class: 'mp-side' }, this.count, this.list, this.more, this.listFoot))),
      online: h('div', { class: 'mp-panel', role: 'tabpanel', id: 'mp-panel-online', 'aria-labelledby': 'mp-tab-online', hidden: true }),
    };

    // online panel
    this.shopInput = h('input', { type: 'search', id: 'mp-oq', class: 'mp-input', placeholder: t('search.onlineHint'), autocomplete: 'off', enterkeyhint: 'search', spellcheck: 'false' });
    this.shopInput.addEventListener('input', () => this.debounce(() => { this.qShops = this.shopInput.value; this.renderShops(); }));
    const shopForm = h('form', { class: 'mp-search', role: 'search', onsubmit: (e: Event) => { e.preventDefault(); this.qShops = this.shopInput.value; this.renderShops(); } },
      h('label', { for: 'mp-oq', class: 'mp-sr' }, t('search.online')), icon(ICONS.search, 'mp-ic mp-search-ic'), this.shopInput);
    const shopChips = h('div', { class: 'mp-chips', role: 'group', 'aria-label': t('chips.online') });
    for (const c of ['all', ...ONLINE_CATEGORIES]) {
      const b = h('button', { type: 'button', class: 'mp-chip', 'aria-pressed': c === this.shopCat ? 'true' : 'false', onclick: () => { this.shopCat = c; this.syncChips(); this.renderShops(); } },
        icon(ICONS[c as keyof typeof ICONS] ?? ICONS.all), h('span', {}, t(('ocat.' + c) as StringKey)));
      this.shopChips.set(c, b); shopChips.append(b);
    }
    this.shopCount = h('p', { class: 'mp-count', role: 'status', 'aria-live': 'polite' }, t('list.loading'));
    this.shopList = h('ul', { class: 'mp-shops', 'aria-label': t('tab.online') });
    this.panels.online.append(h('div', { class: 'mp-tools' }, shopForm), shopChips, this.shopCount, this.shopList);

    this.o.root.replaceChildren(tablist, this.panels.places, this.panels.online);
    this.o.root.classList.add('is-ready');
  }

  private debounce(fn: () => void): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(fn, 140);
  }

  private syncChips(): void {
    for (const [c, b] of this.placeChips) b.setAttribute('aria-pressed', c === this.placeCat ? 'true' : 'false');
    for (const [c, b] of this.shopChips) b.setAttribute('aria-pressed', c === this.shopCat ? 'true' : 'false');
  }

  setTab(tab: Tab, focus = false, hash = true): void {
    this.tab = tab;
    for (const k of ['places', 'online'] as Tab[]) {
      this.tabs[k].setAttribute('aria-selected', k === tab ? 'true' : 'false');
      this.tabs[k].tabIndex = k === tab ? 0 : -1;
      this.panels[k].hidden = k !== tab;
    }
    if (focus) this.tabs[tab].focus();
    if (tab === 'places') this.view?.invalidate();
    if (hash) this.setHash(tab === 'online' ? '#online' : this.selected ? `#p=${this.selected.osm.type}/${this.selected.osm.id}` : '');
  }

  private setHash(hash: string): void {
    try { history.replaceState(null, '', hash || location.pathname + location.search); } catch { /* sandboxed */ }
  }

  private fromHash(): void {
    const hsh = location.hash;
    if (hsh === '#online') this.setTab('online', false, false);
    else if (hsh === '#places') this.setTab('places', false, false);
    else if (/^#p=(node|way|relation)\/\d+$/.test(hsh)) {
      this.setTab('places', false, false);
      const id = 'osm:' + hsh.slice(3);
      const p = this.places.find((x) => x.item.id === id)?.item;
      if (p) this.select(p, false);
    }
  }

  /* ---------- data ---------- */
  private gotPlaces(d: PlacesFile): void {
    if (!d || !Array.isArray(d.places)) return this.placesFailed();
    this.placesFile = d;
    this.places = indexPlaces(d.places, kindLabel);
    const n = this.places.filter((x) => x.item.category !== 'atm').length;
    this.o.root.querySelector('#mp-n-places')!.textContent = String(n);
    // a chip with nothing behind it is noise: hide it until the data has such places
    for (const [c, b] of this.placeChips) b.hidden = c !== 'all' && !this.places.some((x) => x.item.category === c);
    this.refilter();
    if (/^#p=/.test(location.hash)) this.fromHash();
    else if (this.view) { const pl = this.places.map((x) => x.item).filter(placeFilter('all')); if (pl.length) this.view.fit(pl, 4); }
  }

  private placesFailed(): void {
    this.count.textContent = t('list.loadFailed');
    this.count.classList.add('is-bad');
  }

  private gotShops(d: OnlineFile): void {
    if (!d || !Array.isArray(d.shops)) { this.shopCount.textContent = t('online.loadFailed'); return; }
    this.shops = indexShops(d.shops, (c) => t(('ocat.' + c) as StringKey));
    this.o.root.querySelector('#mp-n-online')!.textContent = String(d.shops.length);
    this.renderShops();
  }

  private startMap(fetchJson: (u: string) => Promise<unknown>): void {
    const L = this.o.L as { map?: unknown; markerClusterGroup?: unknown } | undefined;
    if (!L || typeof L.map !== 'function' || typeof L.markerClusterGroup !== 'function') { this.noMap(); return; }
    try {
      this.view = new MapView(this.mapEl, L, this.o.tilesUrl, {
        onSelect: (p) => this.select(p, true),
        onMove: () => { this.syncHint(); if (!this.qPlaces.trim()) { this.limit = PAGE; this.renderList(); } },
        onStreetsFailed: () => { this.streetsBox.checked = false; this.note(t('map.streetsFailed')); this.save(false); },
      });
    } catch { this.noMap(); return; }
    fetchJson(this.o.urls.world).then((w) => this.view?.setWorld(w)).catch(() => { /* dots still show on a plain background */ });
    let on = false;
    try { on = this.o.storage?.getItem(STREETS_KEY) === '1'; } catch { /* storage blocked */ }
    if (!this.o.tilesUrl) this.streetsBox.closest('.mp-streets')?.setAttribute('hidden', '');
    if (on) { this.streetsBox.checked = true; this.setStreets(true, false); }
    if (this.places.length) this.refilter();
  }

  private syncHint(): void {
    if (this.hint && this.view) this.hint.hidden = this.view.streets || this.view.zoom() < 9 || !this.o.tilesUrl;
  }

  private noMap(): void {
    this.mapEl.closest('.mp-mapwrap')?.classList.add('is-off');
    this.note(t('map.unavailable'));
  }

  private note(msg: string): void {
    this.mapNote.textContent = msg;
    this.mapNote.hidden = !msg;
  }

  private save(on: boolean): void {
    try { if (on) this.o.storage?.setItem(STREETS_KEY, '1'); else this.o.storage?.removeItem(STREETS_KEY); } catch { /* fine */ }
  }

  private setStreets(on: boolean, remember: boolean): void {
    this.note('');
    this.view?.setStreets(on);
    this.syncHint();
    if (remember) this.save(on);
  }

  /* ---------- places ---------- */
  private refilter(): void {
    const keep = placeFilter(this.placeCat);
    const q = this.qPlaces.trim();
    this.filtered = this.places.filter((x) => keep(x.item) && (!q || matches(x.hay, q))).map((x) => x.item);
    this.view?.setPlaces(this.filtered);
    this.limit = PAGE;
    this.renderList();
  }

  private renderList(keepFocus = false): void {
    if (!this.placesFile) return;
    const q = this.qPlaces.trim();
    let pool = this.filtered;
    if (!q && this.view) { const b = this.view.bounds(); pool = pool.filter((p) => inBounds(p, b)); }
    const from = this.you ?? (this.view ? this.view.center() : null);
    const sorted = from ? byDistance(pool, from.lat, from.lon) : pool.map((item) => ({ item, m: NaN }));
    const n = sorted.length;
    this.count.classList.remove('is-bad');
    this.count.textContent = q
      ? (n === 0 ? t('list.noneMatch', { q }) : n === 1 ? t('list.matchingOne', { q }) : t('list.matching', { n: n.toLocaleString('en'), q }))
      : n === 0 ? t('list.none') : this.you ? t('list.nearest', { n: n.toLocaleString('en') }) : n === 1 ? t('list.inViewOne') : t('list.inView', { n: n.toLocaleString('en') });
    const first = this.list.children.length;
    if (!keepFocus) this.list.replaceChildren();
    for (const { item: p, m } of sorted.slice(keepFocus ? first : 0, this.limit)) this.list.append(this.placeItem(p, this.you ? m : NaN));
    const left = n - Math.min(n, this.limit);
    this.more.hidden = left <= 0;
    this.more.textContent = t('list.more', { n: Math.min(left, PAGE) });
    if (keepFocus) (this.list.children[first]?.querySelector('button') as HTMLElement | null)?.focus();
    this.listFoot.replaceChildren();
    if (this.placeCat === 'atm') this.listFoot.append(h('p', { class: 'mp-small' }, t('list.atmNote')));
    if (n === 0 && this.view && !q) this.listFoot.append(h('p', {}, h('button', { type: 'button', class: 'mp-textbtn', onclick: () => this.view?.world() }, t('list.zoomOut'))));
    this.listFoot.append(h('p', { class: 'mp-small' }, t('list.knowOne'), ' ', h('a', { href: document.documentElement.classList.contains('mp-embed') ? this.o.pageUrl + '#add' : '#add', target: document.documentElement.classList.contains('mp-embed') ? '_top' : null }, t('list.addIt'))));
  }

  private placeItem(p: Place, m: number): HTMLLIElement {
    const where = [p.city, p.country].filter(Boolean).join(', ');
    return h('li', {}, h('button', { type: 'button', class: 'mp-item' + (this.selected?.id === p.id ? ' is-on' : ''), 'data-id': p.id, onclick: (e: Event) => { this.returnFocus = e.currentTarget as HTMLElement; this.select(p, true); } },
      h('span', { class: 'mp-dot mp-c-' + p.category }, icon(ICONS[p.category])),
      h('span', { class: 'mp-item-t' }, h('span', { class: 'mp-item-n' }, p.name), h('span', { class: 'mp-item-d' }, [kindLabel(p.kind), where].filter(Boolean).join(' · '))),
      Number.isFinite(m) ? h('span', { class: 'mp-item-m' }, formatDistance(m)) : null));
  }

  select(p: Place, fromUser: boolean): void {
    this.selected = p;
    this.renderCard(p);
    for (const b of this.list.querySelectorAll<HTMLElement>('.mp-item')) b.classList.toggle('is-on', b.dataset.id === p.id);
    if (this.view) {
      const wrap = this.mapEl.getBoundingClientRect();
      const c = this.card.getBoundingClientRect();
      // card on the left (wide screens) or along the bottom (phones): keep the dot in the visible part
      const over = c.width > 0 && c.top < wrap.bottom - 4 && c.bottom > wrap.top + 4;
      const shift: [number, number] = !over ? [0, 0] : c.width < wrap.width * 0.7 ? [Math.round((c.right - wrap.left) / 2), 0] : [0, -Math.round(Math.min(c.height, wrap.height * 0.6) / 2)];
      this.view.show(p, shift);
    }
    this.setHash(`#p=${p.osm.type}/${p.osm.id}`);
    if (fromUser) {
      const head = this.card.querySelector<HTMLElement>('h3');
      const wrap = this.card.closest('.mp-mapwrap') as HTMLElement | null;
      if (wrap && wrap.getBoundingClientRect().top < 0) wrap.scrollIntoView({ block: 'start', behavior: reducedMotion() ? 'auto' : 'smooth' });
      head?.focus({ preventScroll: true });
    }
  }

  closeCard(): void {
    this.card.hidden = true;
    this.selected = null;
    this.view?.unselect();
    for (const b of this.list.querySelectorAll('.mp-item.is-on')) b.classList.remove('is-on');
    this.setHash('');
    const back = this.returnFocus && this.returnFocus.isConnected ? this.returnFocus : this.list.querySelector<HTMLElement>('.mp-item');
    back?.focus();
  }

  private renderCard(p: Place): void {
    const dir = directions(p);
    const rows: (HTMLElement | null)[] = [];
    if (p.address) rows.push(h('p', { class: 'mp-card-row' }, icon(ICONS.pin), h('span', {}, [p.address, p.country].filter(Boolean).join(', '))));
    else if (p.country || p.city) rows.push(h('p', { class: 'mp-card-row' }, icon(ICONS.pin), h('span', {}, [p.city, p.country].filter(Boolean).join(', '))));
    if (p.hours) rows.push(h('p', { class: 'mp-card-row' }, icon(ICONS.clock), h('span', {}, h('span', { class: 'mp-sr' }, t('card.hours') + ': '), prettyHours(p.hours))));
    if (p.website) rows.push(h('p', { class: 'mp-card-row' }, icon(ICONS.globe), h('a', { href: p.website, rel: 'noopener nofollow', target: '_blank' }, domainOf(p.website) ?? p.website)));
    if (p.phone) rows.push(h('p', { class: 'mp-card-row' }, icon(ICONS.phone), h('a', { href: 'tel:' + p.phone.replace(/[^0-9+]/g, '') }, p.phone)));
    const dist = this.you ? formatDistance(byDistance([p], this.you.lat, this.you.lon)[0]!.m) : '';
    this.card.replaceChildren(
      h('button', { type: 'button', class: 'mp-card-x', 'aria-label': t('card.close'), onclick: () => this.closeCard() }, icon(ICONS.close)),
      h('p', { class: 'mp-card-k' }, h('span', { class: 'mp-dot sm mp-c-' + p.category }, icon(ICONS[p.category])), kindLabel(p.kind), dist ? ' · ' + t('card.distance', { d: dist }) : ''),
      h('h3', { tabindex: '-1', id: 'mp-card-h' }, p.name),
      ...[p.category === 'atm' && p.kind !== 'bureau_de_change' ? h('p', { class: 'mp-card-atm' }, t('card.atm')) : null, ...rows].filter((x): x is HTMLElement => !!x),
      h('div', { class: 'mp-card-dir' }, h('span', { class: 'mp-card-l' }, icon(ICONS.route), t('card.directions')),
        h('a', { href: dir.osm, rel: 'noopener noreferrer', target: '_blank' }, t('card.dirOsm')),
        h('a', { href: dir.apple, rel: 'noopener noreferrer', target: '_blank' }, t('card.dirApple')),
        h('a', { href: dir.google, rel: 'noopener noreferrer', target: '_blank' }, t('card.dirGoogle'))),
      h('p', { class: 'mp-card-src' }, t('card.source', { tag: p.tag + '=yes' }), ' ', p.checked ? t('card.checked', { date: niceDate(p.checked) }) : t('card.notChecked')),
      h('p', { class: 'mp-card-act' },
        h('a', { href: reportPlace(p, this.o.pageUrl), rel: 'noopener', target: '_blank' }, icon(ICONS.flag), t('card.report')),
        h('a', { href: osmEdit(p), rel: 'noopener', target: '_blank' }, t('card.edit'))),
    );
    this.card.setAttribute('aria-labelledby', 'mp-card-h');
    this.card.hidden = false;
  }

  /* ---------- near me ---------- */
  nearMe(): void {
    const geo = this.o.geolocation;
    if (!geo) { this.nearMsg.textContent = t('near.unsupported'); return; }
    this.nearBtn.disabled = true;
    this.nearMsg.textContent = t('near.asking');
    geo.getCurrentPosition((pos) => {
      this.nearBtn.disabled = false;
      this.you = { lat: pos.coords.latitude, lon: pos.coords.longitude };
      this.nearMsg.textContent = t('near.done');
      if (this.view) this.view.showYou(this.you.lat, this.you.lon); // moving the map re-lists, nearest first
      this.renderList();
    }, (err) => {
      this.nearBtn.disabled = false;
      this.nearMsg.textContent = err && err.code === 1 ? t('near.denied') : t('near.failed');
    }, { enableHighAccuracy: false, maximumAge: 300000, timeout: 15000 });
  }

  /* ---------- online ---------- */
  private renderShops(): void {
    const q = this.qShops.trim();
    const rows = this.shops.filter((x) => (this.shopCat === 'all' || x.item.category === this.shopCat) && (!q || matches(x.hay, q))).map((x) => x.item);
    const total = this.shops.length;
    this.shopCount.textContent = rows.length === total ? t('online.count', { n: total }) : t('online.countFiltered', { n: rows.length, total });
    this.shopList.replaceChildren(...rows.map((s) => this.shopItem(s)));
    if (!rows.length) this.shopList.append(h('li', { class: 'mp-empty' }, t('online.none')));
  }

  private shopItem(s: OnlineShop): HTMLLIElement {
    const how = s.how === 'direct' ? t('online.howDirect') : s.processor ? t('online.howProcessorNamed', { p: s.processor }) : t('online.howProcessor');
    return h('li', { class: 'mp-shop' },
      h('div', { class: 'mp-shop-h' }, h('span', { class: 'mp-dot mp-o-' + s.category }, icon(ICONS[s.category])),
        h('div', {}, h('h3', {}, s.name), h('p', { class: 'mp-shop-k' }, t(('ocat.' + s.category) as StringKey), ' · ', domainOf(s.url) ?? ''))),
      h('p', { class: 'mp-shop-how' }, icon(ICONS.check), how),
      h('p', { class: 'mp-shop-src' }, t('online.checked', { date: niceDate(s.checked) }), ' ', h('a', { href: s.evidence, rel: 'noopener nofollow', target: '_blank' }, t('online.evidence'))),
      h('div', { class: 'mp-shop-act' },
        h('a', { class: 'u-btn sm', href: s.url, rel: 'noopener nofollow', target: '_blank', 'aria-label': t('online.visitLabel', { name: s.name }) }, t('online.visit'), icon(ICONS.out)),
        h('a', { class: 'mp-report', href: reportShop(s, this.o.pageUrl), rel: 'noopener', target: '_blank' }, t('card.report'))));
  }
}
