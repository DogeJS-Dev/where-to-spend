/* The "Where to spend Dogecoin" app: two tabs (places on a map with a list, and online shops), search,
   chips, Near me, and a card for one place. All data is read from the two static JSON files. */
import { ONLINE_CATEGORIES, PLACE_CATEGORIES, type OnlineFile, type OnlineShop, type Place, type PlacesFile } from '../schema.js';
import { kindLabel, niceDate, t, type StringKey } from '../strings.js';
import { byDistance, indexPlaces, indexShops, matches, placeFilter, prettyHours, shopFilter, sortShops, type Indexed } from '../search.js';
import { DEFAULT_STATE, parseHash, regionHint, toHash, type Tab, type ViewState } from '../state.js';
import { numbers, recentlyAdded } from '../stats.js';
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
  clipboard?: Clipboard | null;
  /** The browser's languages, for a local guess of the visitor's country (no request, no prompt). */
  languages?: readonly string[];
  /** Optional slots on the page, outside the app box. */
  numbersEl?: HTMLElement | null;
  embedEl?: HTMLElement | null;
}

const PAGE = 40;
const ONLINE_PAGE = 48;
const NEAR_KM = 100;
/** The map opens first only when the visitor's country (a local guess from the browser's language) has at
 *  least this many places with a door: a few shops far away in a big country are not "near". */
const NEAR_MIN = 10;
const STREETS_KEY = 'dogejs.map.streets';

export class MapApp {
  private st: ViewState = { ...DEFAULT_STATE };
  /** True once the visitor (or the address) chose a tab: the automatic choice never overrides it. */
  private tabChosen = false;
  private shopsLoaded = false;
  private shopLimit = ONLINE_PAGE;
  private catCounts = new Map<string, number>();
  private get tab(): Tab { return this.st.tab; }
  private get placeCat(): string { return this.st.pcat; }
  private get qPlaces(): string { return this.st.pq; }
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
  private shopMore!: HTMLButtonElement;
  private shopEmpty!: HTMLElement;
  private howBtns = new Map<string, HTMLButtonElement>();
  private viewBtns = new Map<string, HTMLButtonElement>();
  private sortSel!: HTMLSelectElement;
  private countrySel!: HTMLSelectElement;
  private recent!: HTMLElement;
  private recentList!: HTMLUListElement;

  constructor(private o: AppOptions) {}

  start(): void {
    const first = parseHash(location.hash);
    this.tabChosen = first.explicit;
    if (!first.explicit) first.tab = 'online'; // until the places are in: most visitors have none nearby
    this.st = first;
    this.build();
    const fetchJson = this.o.fetchJson ?? ((u: string) => fetch(u).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); }));
    fetchJson(this.o.urls.places).then((d) => this.gotPlaces(d as PlacesFile)).catch(() => this.placesFailed());
    fetchJson(this.o.urls.online).then((d) => this.gotShops(d as OnlineFile)).catch(() => {
      this.shopCount.textContent = t('online.loadFailed');
      this.shopCount.classList.add('is-bad');
    });
    this.startMap(fetchJson);
    this.setTab(this.st.tab, false, false);
    window.addEventListener('hashchange', () => this.fromHash());
  }

  /* ---------- structure ---------- */
  private build(): void {
    const tabBtn = (tab: Tab, label: StringKey, ic: readonly string[]) => h('button', {
      type: 'button', role: 'tab', class: 'mp-tab', id: `mp-tab-${tab}`, 'aria-controls': `mp-panel-${tab}`,
      'aria-selected': tab === this.tab ? 'true' : 'false', tabindex: tab === this.tab ? '0' : '-1',
      onclick: () => { this.tabChosen = true; this.setTab(tab, true); },
    }, icon(ic), h('span', {}, t(label)), h('span', { class: 'mp-tab-n', id: `mp-n-${tab}` }));
    this.tabs = { places: tabBtn('places', 'tab.places', ICONS.pin), online: tabBtn('online', 'tab.online', ICONS.globe) };
    const tablist = h('div', { class: 'mp-tabs', role: 'tablist', 'aria-label': t('tab.places') + ' / ' + t('tab.online') }, this.tabs.places, this.tabs.online);
    tablist.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && e.key !== 'Home' && e.key !== 'End') return;
      e.preventDefault();
      const next: Tab = (e.key === 'Home' ? 'places' : e.key === 'End' ? 'online' : this.tab === 'places' ? 'online' : 'places');
      this.tabChosen = true;
      this.setTab(next, true);
    });

    // places panel
    this.placeInput = h('input', { type: 'search', id: 'mp-q', class: 'mp-input', placeholder: t('search.placesHint'), autocomplete: 'off', enterkeyhint: 'search', spellcheck: 'false' });
    this.placeInput.value = this.st.pq;
    this.placeInput.addEventListener('input', () => this.debounce(() => { this.st.pq = this.placeInput.value; this.refilter(); this.writeHash(); }));
    const placeForm = h('form', { class: 'mp-search', role: 'search', onsubmit: (e: Event) => { e.preventDefault(); this.st.pq = this.placeInput.value; this.refilter(); this.writeHash(); if (this.view && this.qPlaces.trim()) this.view.fit(this.filtered); } },
      h('label', { for: 'mp-q', class: 'mp-sr' }, t('search.places')), icon(ICONS.search, 'mp-ic mp-search-ic'), this.placeInput);
    this.nearBtn = h('button', { type: 'button', class: 'u-btn alt mp-near', onclick: () => this.nearMe() }, icon(ICONS.locate), h('span', {}, t('near.button')));
    this.nearMsg = h('p', { class: 'mp-msg', role: 'status', 'aria-live': 'polite' });
    const placeChips = h('div', { class: 'mp-chips', role: 'group', 'aria-label': t('chips.places') });
    for (const c of ['all', ...PLACE_CATEGORIES.filter((c) => c !== 'atm' && c !== 'other'), 'other', 'atm']) {
      const b = h('button', { type: 'button', class: 'mp-chip mp-c-' + c, 'aria-pressed': c === this.placeCat ? 'true' : 'false', onclick: () => { this.st.pcat = c; this.syncChips(); this.refilter(); this.writeHash(); } },
        icon(ICONS[c as keyof typeof ICONS] ?? ICONS.all), h('span', {}, t(('cat.' + c) as StringKey)));
      this.placeChips.set(c, b); placeChips.append(b);
    }
    this.countrySel = h('select', { id: 'mp-country', class: 'mp-input mp-select' }, h('option', { value: '' }, t('list.allCountries')));
    this.countrySel.addEventListener('change', () => {
      this.st.country = this.countrySel.value; this.refilter(); this.writeHash();
      if (this.view && this.filtered.length) this.view.fit(this.filtered, 12);
    });
    const countryWrap = h('div', { class: 'mp-country', hidden: true }, h('label', { for: 'mp-country', class: 'mp-sr' }, t('list.country')), icon(ICONS.globe, 'mp-ic mp-search-ic'), this.countrySel);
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
        h('div', { class: 'mp-tools' }, placeForm, countryWrap, this.nearBtn), this.nearMsg, placeChips,
        h('div', { class: 'mp-split' },
          h('div', { class: 'mp-mapwrap' }, this.mapEl, streets, this.hint, this.mapNote, this.card),
          h('div', { class: 'mp-side' }, this.count, this.list, this.more, this.listFoot))),
      online: h('div', { class: 'mp-panel', role: 'tabpanel', id: 'mp-panel-online', 'aria-labelledby': 'mp-tab-online', hidden: true }),
    };

    // online panel
    this.shopInput = h('input', { type: 'search', id: 'mp-oq', class: 'mp-input', placeholder: t('search.onlineHint'), autocomplete: 'off', enterkeyhint: 'search', spellcheck: 'false' });
    this.shopInput.value = this.st.q;
    const onlineChanged = () => { this.st.shop = undefined; this.shopLimit = ONLINE_PAGE; this.renderShops(); this.writeHash(); };
    this.shopInput.addEventListener('input', () => this.debounce(() => { this.st.q = this.shopInput.value; onlineChanged(); }));
    const shopForm = h('form', { class: 'mp-search', role: 'search', onsubmit: (e: Event) => { e.preventDefault(); this.st.q = this.shopInput.value; onlineChanged(); } },
      h('label', { for: 'mp-oq', class: 'mp-sr' }, t('search.online')), icon(ICONS.search, 'mp-ic mp-search-ic'), this.shopInput);
    const shopChips = h('div', { class: 'mp-chips', role: 'group', 'aria-label': t('chips.online') });
    for (const c of ['all', ...ONLINE_CATEGORIES]) {
      const b = h('button', { type: 'button', class: 'mp-chip', 'aria-pressed': c === this.st.cat ? 'true' : 'false', hidden: c !== 'all', onclick: () => { this.st.cat = c; this.syncControls(); onlineChanged(); } },
        icon(ICONS[c as keyof typeof ICONS] ?? ICONS.all), h('span', {}, t(('ocat.' + c) as StringKey)), h('span', { class: 'mp-chip-n' }));
      this.shopChips.set(c, b); shopChips.append(b);
    }
    const howGroup = h('div', { class: 'mp-seg', role: 'group', 'aria-label': t('online.how') });
    for (const [v, label] of [['all', 'online.howAll'], ['direct', 'online.howDirectShort'], ['processor', 'online.howProcessorShort']] as const) {
      const b = h('button', { type: 'button', class: 'mp-seg-b', 'aria-pressed': this.st.how === v ? 'true' : 'false', onclick: () => { this.st.how = v; this.syncControls(); onlineChanged(); } }, t(label));
      this.howBtns.set(v, b); howGroup.append(b);
    }
    this.sortSel = h('select', { id: 'mp-sort', class: 'mp-input mp-select sm' },
      h('option', { value: 'az' }, t('online.sortAz')), h('option', { value: 'checked' }, t('online.sortChecked')), h('option', { value: 'added' }, t('online.sortAdded')));
    this.sortSel.addEventListener('change', () => { this.st.sort = this.sortSel.value as ViewState['sort']; onlineChanged(); });
    const viewGroup = h('div', { class: 'mp-seg mp-viewsw', role: 'group', 'aria-label': t('online.view') });
    for (const [v, label, ic] of [['cards', 'online.viewCards', ICONS.cards], ['list', 'online.viewList', ICONS.rows]] as const) {
      const b = h('button', { type: 'button', class: 'mp-seg-b', 'aria-pressed': this.st.view === v ? 'true' : 'false', onclick: () => { this.st.view = v; this.syncControls(); this.renderShops(); this.writeHash(); } }, icon(ic), h('span', {}, t(label)));
      this.viewBtns.set(v, b); viewGroup.append(b);
    }
    const bar = h('div', { class: 'mp-bar' },
      h('div', { class: 'mp-bar-g' }, h('span', { class: 'mp-bar-l', 'aria-hidden': 'true' }, t('online.how')), howGroup),
      h('div', { class: 'mp-bar-g mp-bar-r' }, h('label', { for: 'mp-sort', class: 'mp-bar-l' }, t('online.sort')), this.sortSel, viewGroup));
    this.recentList = h('ul', { class: 'mp-recent-l' });
    this.recent = h('section', { class: 'mp-recent', 'aria-labelledby': 'mp-recent-h', hidden: true },
      h('div', { class: 'mp-recent-top' }, h('h3', { id: 'mp-recent-h' }, icon(ICONS.spark), t('online.recent')),
        h('button', { type: 'button', class: 'mp-textbtn', onclick: () => { this.st = { ...this.st, cat: 'all', how: 'all', q: '', sort: 'added' }; this.shopInput.value = ''; this.syncControls(); onlineChanged(); } }, t('online.recentAll'))),
      this.recentList);
    this.shopCount = h('p', { class: 'mp-count', role: 'status', 'aria-live': 'polite' }, t('list.loading'));
    this.shopList = h('ul', { class: 'mp-shops', 'aria-label': t('tab.online') });
    this.shopMore = h('button', { type: 'button', class: 'u-btn alt sm mp-more', hidden: true, onclick: () => { this.shopLimit += ONLINE_PAGE; this.renderShops(true); } });
    const embedded = document.documentElement.classList.contains('mp-embed');
    this.shopEmpty = h('div', { class: 'mp-empty', hidden: true },
      h('p', { class: 'mp-empty-t' }, t('online.none')),
      h('p', {}, t('online.noneHelp'), ' ', h('button', { type: 'button', class: 'mp-textbtn', onclick: () => { this.st = { ...this.st, cat: 'all', how: 'all', q: '' }; this.shopInput.value = ''; this.syncControls(); onlineChanged(); this.shopInput.focus(); } }, t('online.clear')), '.'),
      h('p', {}, t('online.suggest'), ' ', h('a', { href: embedded ? this.o.pageUrl + '#add' : '#add', target: embedded ? '_top' : null }, t('list.addIt'))));
    this.panels.online.append(h('div', { class: 'mp-tools' }, shopForm), shopChips, bar, this.recent,
      h('div', { class: 'mp-shopbox' }, h('div', { class: 'mp-shophead' }, this.shopCount, h('p', { class: 'mp-honest' }, t('online.honest'))), this.shopEmpty, this.shopList, this.shopMore));
    this.syncControls();

    this.o.root.replaceChildren(tablist, this.panels.places, this.panels.online);
    this.o.root.classList.add('is-ready');
  }

  private debounce(fn: () => void): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(fn, 140);
  }

  private syncChips(): void { this.syncControls(); }

  private syncControls(): void {
    for (const [c, b] of this.placeChips) b.setAttribute('aria-pressed', c === this.st.pcat ? 'true' : 'false');
    for (const [c, b] of this.shopChips) b.setAttribute('aria-pressed', c === this.st.cat ? 'true' : 'false');
    for (const [v, b] of this.howBtns) b.setAttribute('aria-pressed', v === this.st.how ? 'true' : 'false');
    for (const [v, b] of this.viewBtns) b.setAttribute('aria-pressed', v === this.st.view ? 'true' : 'false');
    if (this.sortSel) this.sortSel.value = this.st.sort;
    // on phones the chips scroll sideways: bring the chosen one into the row's view (row only, never the page)
    for (const chips of [this.placeChips, this.shopChips]) {
      const on = [...chips.values()].find((b) => b.getAttribute('aria-pressed') === 'true');
      const row = on?.parentElement;
      if (on && row && row.scrollWidth > row.clientWidth) row.scrollLeft = Math.max(0, on.offsetLeft - row.offsetLeft - 24);
    }
    if (this.countrySel) this.countrySel.value = this.st.country;
  }

  /** Keep the address in step with what is shown, so the view can be shared (fragment only: never sent). */
  private writeHash(): void {
    const hash = toHash(this.st);
    this.setHash(hash === '#places' ? '' : hash);
    this.syncEmbed();
  }

  setTab(tab: Tab, focus = false, hash = true): void {
    this.st.tab = tab;
    if (tab === 'online') { this.st.place = undefined; }
    for (const k of ['places', 'online'] as Tab[]) {
      this.tabs[k].setAttribute('aria-selected', k === tab ? 'true' : 'false');
      this.tabs[k].tabIndex = k === tab ? 0 : -1;
      this.panels[k].hidden = k !== tab;
    }
    if (focus) this.tabs[tab].focus();
    if (tab === 'places') this.view?.invalidate();
    if (this.shopsLoaded || this.placesFile) this.syncControls();
    if (hash) { this.st.shop = undefined; this.st.place = tab === 'places' && this.selected ? `${this.selected.osm.type}/${this.selected.osm.id}` : undefined; this.writeHash(); }
  }

  private setHash(hash: string): void {
    try { history.replaceState(null, '', hash || location.pathname + location.search); } catch { /* sandboxed */ }
  }

  private fromHash(): void {
    const next = parseHash(location.hash, this.st);
    if (!next.explicit) return;
    this.tabChosen = true;
    const { explicit: _e, ...st } = next;
    this.st = st;
    this.shopInput.value = st.q; this.placeInput.value = st.pq;
    this.syncControls();
    this.setTab(st.tab, false, false);
    if (this.placesFile) this.refilter();
    if (st.place) {
      const p = this.places.find((x) => x.item.id === 'osm:' + st.place)?.item;
      if (p) this.select(p, false);
    } else if (st.shop) { if (this.shopsLoaded) this.showShop(st.shop); }
    else this.renderShops();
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
    // countries that have places, with how many (doors only, like "All")
    const counts = new Map<string, { name: string; n: number }>();
    for (const { item: p } of this.places) if (p.cc && p.country) { const e = counts.get(p.cc) ?? { name: p.country, n: 0 }; if (p.category !== 'atm') e.n++; counts.set(p.cc, e); }
    const list = [...counts.entries()].sort((a, b) => a[1].name.localeCompare(b[1].name, 'en'));
    this.countrySel.append(...list.map(([cc, e]) => h('option', { value: cc }, e.n ? `${e.name} (${e.n})` : e.name)));
    this.countrySel.closest('.mp-country')?.toggleAttribute('hidden', list.length < 2);
    if (this.st.country && (!counts.has(this.st.country) || list.length < 2)) this.st.country = '';
    this.syncControls();
    // first visit with no link: show the map when the visitor's country (from the browser's language, a guess
    // made on this device) has ten or more places with a door; otherwise the online list, which works from anywhere
    if (!this.tabChosen) {
      const region = regionHint(this.o.languages);
      const doors = region ? this.places.filter((x) => x.item.cc === region && x.item.category !== 'atm').length : 0;
      if (doors >= NEAR_MIN) { this.st.country = ''; this.setTab('places', false, false); }
    }
    this.refilter();
    if (this.st.place) { const p = this.places.find((x) => x.item.id === 'osm:' + this.st.place)?.item; if (p) this.select(p, false); }
    else if (this.view) {
      const pl = this.filtered.length ? this.filtered : this.places.map((x) => x.item).filter(placeFilter('all'));
      if (pl.length) this.view.fit(pl, this.st.country ? 12 : 4);
    }
    this.renderNumbers();
  }

  private placesFailed(): void {
    this.count.textContent = t('list.loadFailed');
    this.count.classList.add('is-bad');
  }

  private gotShops(d: OnlineFile): void {
    if (!d || !Array.isArray(d.shops)) { this.shopCount.textContent = t('online.loadFailed'); this.shopCount.classList.add('is-bad'); return; }
    const known = (c: string) => (ONLINE_CATEGORIES as readonly string[]).includes(c);
    this.shops = indexShops(d.shops, (c) => t((known(c) ? 'ocat.' + c : 'ocat.other') as StringKey));
    this.catCounts.clear();
    for (const { item } of this.shops) this.catCounts.set(item.category, (this.catCounts.get(item.category) ?? 0) + 1);
    this.o.root.querySelector('#mp-n-online')!.textContent = String(d.shops.length);
    this.shopsLoaded = true;
    this.renderRecent();
    if (this.st.shop) this.showShop(this.st.shop); else this.renderShops();
    this.syncControls();
    this.renderNumbers();
  }

  private startMap(fetchJson: (u: string) => Promise<unknown>): void {
    const L = this.o.L as { map?: unknown; markerClusterGroup?: unknown } | undefined;
    if (!L || typeof L.map !== 'function' || typeof L.markerClusterGroup !== 'function') { this.noMap(); return; }
    try {
      this.view = new MapView(this.mapEl, L, this.o.tilesUrl, {
        onSelect: (p) => this.select(p, true),
        onMove: () => { this.syncHint(); if (!this.qPlaces.trim() && !this.st.country) { this.limit = PAGE; this.renderList(); } },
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
    const cc = this.st.country;
    this.filtered = this.places.filter((x) => keep(x.item) && (!cc || x.item.cc === cc) && (!q || matches(x.hay, q))).map((x) => x.item);
    this.view?.setPlaces(this.filtered);
    this.limit = PAGE;
    this.renderList();
  }

  private renderList(keepFocus = false): void {
    if (!this.placesFile) return;
    const q = this.qPlaces.trim();
    let pool = this.filtered;
    if (!q && !this.st.country && this.view) { const b = this.view.bounds(); pool = pool.filter((p) => inBounds(p, b)); }
    const from = this.you ?? (this.view ? this.view.center() : null);
    const sorted = from ? byDistance(pool, from.lat, from.lon) : pool.map((item) => ({ item, m: NaN }));
    const n = sorted.length;
    this.count.classList.remove('is-bad');
    this.count.textContent = q
      ? (n === 0 ? t('list.noneMatch', { q }) : n === 1 ? t('list.matchingOne', { q }) : t('list.matching', { n: n.toLocaleString('en'), q }))
      : this.st.country && n > 0 ? t(n === 1 ? 'list.inCountryOne' : 'list.inCountry', { n: n.toLocaleString('en'), c: this.places.find((x) => x.item.cc === this.st.country)?.item.country ?? this.st.country })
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
    this.st.place = `${p.osm.type}/${p.osm.id}`; this.st.shop = undefined;
    this.writeHash();
    if (fromUser) {
      const head = this.card.querySelector<HTMLElement>('h3');
      const wrap = this.card.closest('.mp-mapwrap') as HTMLElement | null;
      if (wrap && wrap.getBoundingClientRect().top < 0) wrap.scrollIntoView?.({ block: 'start', behavior: reducedMotion() ? 'auto' : 'smooth' });
      head?.focus({ preventScroll: true });
    }
  }

  closeCard(): void {
    this.card.hidden = true;
    this.selected = null;
    this.view?.unselect();
    for (const b of this.list.querySelectorAll('.mp-item.is-on')) b.classList.remove('is-on');
    this.st.place = undefined;
    this.writeHash();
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
        h('a', { href: osmEdit(p), rel: 'noopener', target: '_blank' }, t('card.edit')),
        h('button', { type: 'button', class: 'mp-textbtn mp-copy', onclick: (e: Event) => this.copyLink(`#p=${p.osm.type}/${p.osm.id}`, e.currentTarget as HTMLElement) }, icon(ICONS.link), h('span', {}, t('card.copyLink')))),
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
      if (this.st.country) { this.st.country = ''; this.syncControls(); this.refilter(); this.writeHash(); }
      if (this.view) this.view.showYou(this.you.lat, this.you.lon); // moving the map re-lists, nearest first
      this.renderList();
      const doors = this.places.map((x) => x.item).filter((p) => p.category !== 'atm');
      const nearest = doors.length ? byDistance(doors, this.you.lat, this.you.lon)[0]!.m : Infinity;
      if (nearest > NEAR_KM * 1000) {
        this.nearMsg.replaceChildren(t('list.nearNone', { km: NEAR_KM }), ' ',
          h('button', { type: 'button', class: 'mp-textbtn', onclick: () => { this.tabChosen = true; this.setTab('online', true); } }, t('list.goOnline')));
      }
    }, (err) => {
      this.nearBtn.disabled = false;
      this.nearMsg.textContent = err && err.code === 1 ? t('near.denied') : t('near.failed');
    }, { enableHighAccuracy: false, maximumAge: 300000, timeout: 15000 });
  }

  /* ---------- online ---------- */
  private shopRows(): { item: OnlineShop; i: number }[] {
    const keep = shopFilter(this.st.cat, this.st.how, this.st.q);
    return sortShops(this.shops.map((x, i) => ({ x, i })).filter(({ x }) => keep(x)).map(({ x, i }) => ({ item: x.item, i })), this.st.sort);
  }

  private renderShops(keepFocus = false): void {
    if (!this.shopsLoaded) return;
    const rows = this.shopRows();
    const total = this.shops.length;
    this.shopCount.classList.remove('is-bad');
    this.shopCount.textContent = rows.length === total ? t('online.count', { n: total }) : t('online.countFiltered', { n: rows.length, total });
    const first = keepFocus ? this.shopList.children.length : 0;
    if (!keepFocus) this.shopList.replaceChildren();
    for (const r of rows.slice(first, this.shopLimit)) this.shopList.append(this.shopItem(r.item));
    this.shopList.classList.toggle('is-list', this.st.view === 'list');
    const left = rows.length - Math.min(rows.length, this.shopLimit);
    this.shopMore.hidden = left <= 0;
    this.shopMore.textContent = t('online.more', { n: Math.min(left, ONLINE_PAGE) });
    if (keepFocus) (this.shopList.children[first]?.querySelector('a, button') as HTMLElement | null)?.focus();
    this.shopEmpty.hidden = rows.length > 0;
    for (const [c, b] of this.shopChips) {
      const n = c === 'all' ? total : this.catCounts.get(c) ?? 0;
      b.hidden = c !== 'all' && n === 0 && c !== this.st.cat;
      const badge = b.querySelector('.mp-chip-n');
      if (badge) badge.textContent = String(n);
    }
    this.syncEmbed();
  }

  private shopItem(s: OnlineShop): HTMLLIElement {
    const how = s.how === 'direct' ? t('online.howDirect') : s.processor ? t('online.howProcessorNamed', { p: s.processor }) : t('online.howProcessor');
    const dom = domainOf(s.url) ?? '';
    const catLabel = (ONLINE_CATEGORIES as readonly string[]).includes(s.category) ? t(('ocat.' + s.category) as StringKey) : t('ocat.other');
    const ic = ICONS[s.category as keyof typeof ICONS] ?? ICONS.other;
    const copy = h('button', { type: 'button', class: 'mp-textbtn mp-copy', 'aria-label': t('online.copyLink') + ': ' + s.name, onclick: (e: Event) => this.copyLink('#s=' + dom, e.currentTarget as HTMLElement) }, icon(ICONS.link), h('span', {}, t('online.copyLink')));
    return h('li', { class: 'mp-shop' + (s.stale ? ' is-stale' : '') + (this.st.shop === dom ? ' is-on' : ''), id: 'shop-' + dom.replace(/[^a-z0-9]+/g, '-'), 'data-id': s.id },
      h('div', { class: 'mp-shop-h' }, h('span', { class: 'mp-dot mp-o-' + s.category }, icon(ic)),
        h('div', {}, h('h3', {}, s.name), h('p', { class: 'mp-shop-k' }, catLabel, ' · ', dom))),
      h('p', { class: 'mp-shop-how' }, icon(ICONS.check), how),
      s.stale ? h('p', { class: 'mp-shop-stale' }, icon(ICONS.warn), t('online.stale', { date: niceDate(s.stale) })) : null,
      h('p', { class: 'mp-shop-src' }, t('online.checked', { date: niceDate(s.checked) }), ' ', h('a', { href: s.evidence, rel: 'noopener nofollow', target: '_blank' }, t('online.evidence'))),
      h('div', { class: 'mp-shop-act' },
        h('a', { class: 'u-btn sm', href: s.url, rel: 'noopener nofollow', target: '_blank', 'aria-label': t('online.visitLabel', { name: s.name }) }, t('online.visit'), icon(ICONS.out)),
        copy,
        h('a', { class: 'mp-report', href: reportShop(s, this.o.pageUrl), rel: 'noopener', target: '_blank' }, t('card.report'))));
  }

  private renderRecent(): void {
    const recent = recentlyAdded(this.shops.map((x) => x.item), 8);
    this.recent.hidden = recent.length === 0;
    this.recentList.replaceChildren(...recent.map((s) => {
      const dom = domainOf(s.url) ?? '';
      const ic = ICONS[s.category as keyof typeof ICONS] ?? ICONS.other;
      return h('li', {}, h('button', { type: 'button', class: 'mp-recent-i', onclick: () => this.showShop(dom) },
        h('span', { class: 'mp-dot sm mp-o-' + s.category }, icon(ic)), h('span', { class: 'mp-recent-n' }, s.name)));
    }));
  }

  /** Open one shop: clear the filters so it is in the list, then scroll to it and mark it. */
  showShop(dom: string): void {
    const found = this.shops.find((x) => domainOf(x.item.url) === dom);
    if (!found) return;
    this.st = { ...this.st, tab: 'online', cat: 'all', how: 'all', q: '', shop: dom };
    this.shopInput.value = '';
    this.syncControls();
    const rows = this.shopRows();
    const at = rows.findIndex((r) => r.item === found.item);
    this.shopLimit = Math.max(ONLINE_PAGE, Math.ceil((at + 1) / ONLINE_PAGE) * ONLINE_PAGE);
    this.renderShops();
    this.setTab('online', false, false);
    this.writeHash();
    const el = Array.from(this.shopList.querySelectorAll<HTMLElement>('[data-id]')).find((e) => e.dataset['id'] === found.item.id);
    if (el) {
      el.scrollIntoView?.({ block: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' });
      (el.querySelector('h3') as HTMLElement | null)?.setAttribute('tabindex', '-1');
      (el.querySelector('h3') as HTMLElement | null)?.focus({ preventScroll: true });
    }
  }

  private copyLink(hash: string, btn: HTMLElement | null): void {
    const url = this.o.pageUrl + hash;
    const label = btn?.querySelector('span');
    const done = () => { if (label) { const was = label.textContent; label.textContent = t('online.linkCopied'); setTimeout(() => { label.textContent = was; }, 2000); } };
    const cb = this.o.clipboard;
    (cb ? cb.writeText(url) : Promise.reject(new Error('no clipboard'))).then(done, () => { try { window.prompt(t('online.copyLink'), url); } catch { /* no dialogs */ } });
  }

  /* ---------- numbers and embed (outside the app box, if the page has the slots) ---------- */
  private renderNumbers(): void {
    const box = this.o.numbersEl;
    if (!box || !this.placesFile || !this.shopsLoaded) return;
    const n = numbers(this.places.map((x) => x.item), this.shops.map((x) => x.item));
    // width through the CSS object model: a style="" attribute would be refused by the page's CSP
    const fill = (f: number) => { const el = h('span'); el.style.width = Math.max(4, Math.round(f * 100)) + '%'; return el; };
    const bar = (label: string, v: number, max: number, onclick?: () => void) => h('li', {},
      onclick ? h('button', { type: 'button', class: 'mp-num-l', onclick }, label) : h('span', { class: 'mp-num-l' }, label),
      h('span', { class: 'mp-num-bar', 'aria-hidden': 'true' }, fill(v / max)),
      h('span', { class: 'mp-num-v' }, String(v)));
    const cmax = n.onlineCategories[0]?.[1] ?? 1;
    const pmax = n.placeCountries[0]?.[1] ?? 1;
    box.replaceChildren(
      h('p', { class: 'mp-num-lead' }, t('num.online', { n: n.online, d: n.onlineDirect }), h('br'), t('num.places', { n: n.places, c: n.placeCountries.length, a: n.atms })),
      h('div', { class: 'mp-num-cols' },
        h('div', {}, h('h3', {}, t('num.byCategory')), h('ul', { class: 'mp-num' }, ...n.onlineCategories.map(([c, v]) => bar((ONLINE_CATEGORIES as readonly string[]).includes(c) ? t(('ocat.' + c) as StringKey) : c, v, cmax, () => this.jumpOnline(c))))),
        h('div', {}, h('h3', {}, t('num.byCountry')), h('ul', { class: 'mp-num' }, ...n.placeCountries.map(([c, v]) => bar(c, v, pmax))))));
  }

  private jumpOnline(cat: string): void {
    this.st = { ...this.st, tab: 'online', cat, shop: undefined, place: undefined };
    this.shopLimit = ONLINE_PAGE;
    this.syncControls(); this.renderShops(); this.setTab('online', false, false); this.writeHash();
    this.o.root.scrollIntoView?.({ block: 'start', behavior: reducedMotion() ? 'auto' : 'smooth' });
  }

  private syncEmbed(): void {
    const code = this.o.embedEl;
    if (!code) return;
    const hash = toHash({ ...this.st, shop: undefined, place: undefined });
    const src = this.o.pageUrl + '?embed' + (hash === '#places' ? '' : hash);
    code.textContent = `<iframe src="${src}" title="Where to spend Dogecoin"\n        width="100%" height="760" style="border:0" loading="lazy"\n        allow="geolocation"></iframe>`;
  }
}

