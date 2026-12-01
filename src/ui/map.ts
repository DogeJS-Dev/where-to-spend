/* The map: Leaflet 1.9.4 + markercluster 1.5.3 (vendored, same origin). By default it draws a bundled
   world outline and the clustered dots with no request to anyone else. "Street map" adds OpenStreetMap's
   standard tiles (tile usage policy: visible attribution, the browser's normal Referer and caching, no
   prefetching or offline copies); it is off until the visitor turns it on, and the choice is kept. */
import type { Place } from '../schema.js';
import { t } from '../strings.js';

/* eslint-disable @typescript-eslint/no-explicit-any */
type LeafletNS = any;

export interface MapCallbacks {
  onSelect(p: Place): void;
  onMove(): void;
  onStreetsFailed(): void;
}

export interface Bounds { south: number; west: number; north: number; east: number }

export class MapView {
  readonly map: any;
  private L: LeafletNS;
  private cluster: any;
  private markers = new Map<string, any>();
  private outline: any = null;
  private tiles: any = null;
  private you: any = null;
  private selectedId: string | null = null;
  private tileErrors = 0;
  private tileLoads = 0;

  constructor(el: HTMLElement, L: LeafletNS, private tilesUrl: string | null, private cb: MapCallbacks) {
    this.L = L;
    this.map = L.map(el, {
      center: [25, 10], zoom: 2, minZoom: 1, maxZoom: 18, worldCopyJump: false,
      maxBounds: [[-85, -220], [85, 220]], maxBoundsViscosity: 0.8,
      zoomControl: true, attributionControl: true, keyboard: true, tap: false,
      preferCanvas: false, zoomSnap: 0.5,
    });
    this.map.attributionControl.setPrefix(false);
    // Place data is from OpenStreetMap whether or not the street tiles are on, so the credit is always shown.
    this.map.attributionControl.addAttribution('<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>');
    this.map.attributionControl.addAttribution(t('map.outline'));
    el.setAttribute('aria-label', t('map.label'));
    el.setAttribute('role', 'region');
    this.cluster = L.markerClusterGroup({
      chunkedLoading: true, chunkInterval: 120, chunkDelay: 20,
      maxClusterRadius: (z: number) => (z < 6 ? 60 : z < 12 ? 50 : 36),
      disableClusteringAtZoom: 17, spiderfyOnMaxZoom: true, showCoverageOnHover: false,
      iconCreateFunction: (c: any) => {
        const n = c.getChildCount();
        const size = n < 10 ? 34 : n < 100 ? 40 : n < 1000 ? 46 : 52;
        return L.divIcon({ html: `<span>${n < 1000 ? n : Math.round(n / 100) / 10 + 'k'}</span>`, className: 'mp-cluster', iconSize: [size, size] });
      },
    });
    this.cluster.on('clusterclick', () => this.cb.onMove());
    this.map.addLayer(this.cluster);
    this.map.on('moveend', () => this.cb.onMove());
  }

  setWorld(geojson: unknown): void {
    if (this.outline) this.map.removeLayer(this.outline);
    this.outline = this.L.geoJSON(geojson, {
      interactive: false,
      style: { color: '#CDBF98', weight: 0.8, fillColor: '#FBF6E6', fillOpacity: 1, opacity: 1 },
    });
    if (!this.tiles) this.outline.addTo(this.map).bringToBack();
  }

  setPlaces(places: Place[]): void {
    const L = this.L;
    const layers = places.map((p) => {
      let m = this.markers.get(p.id);
      if (!m) {
        m = L.marker([p.lat, p.lon], {
          keyboard: false, // keyboard users use the list next to the map, which always matches the map view
          title: p.name, alt: p.name, riseOnHover: true,
          icon: L.divIcon({ className: `mp-pin mp-c-${p.category}`, html: '<i></i>', iconSize: [20, 20], iconAnchor: [10, 10] }),
        });
        m.on('click', () => this.cb.onSelect(p));
        this.markers.set(p.id, m);
      }
      return m;
    });
    this.cluster.clearLayers();
    this.cluster.addLayers(layers);
    if (this.selectedId) this.mark(this.selectedId);
  }

  bounds(): Bounds {
    const b = this.map.getBounds();
    return { south: b.getSouth(), west: b.getWest(), north: b.getNorth(), east: b.getEast() };
  }

  center(): { lat: number; lon: number } {
    const c = this.map.getCenter();
    return { lat: c.lat, lon: c.lng };
  }

  fit(places: { lat: number; lon: number }[], maxZoom = 15): void {
    if (!places.length) return;
    if (places.length === 1) { this.map.setView([places[0]!.lat, places[0]!.lon], Math.max(this.map.getZoom(), maxZoom)); return; }
    this.map.fitBounds(this.L.latLngBounds(places.map((p) => [p.lat, p.lon])), { padding: [36, 36], maxZoom });
  }

  world(): void { this.map.setView([25, 10], this.map.getSize().x < 600 ? 1 : 2); }

  /** Centre on a place. `shift` moves it right/down (px) so the card does not cover it. Without street
   *  tiles there is nothing to see closer than a town, so the zoom stops at 13. */
  show(p: Place, shift: [number, number] = [0, 0]): void {
    this.mark(p.id);
    const m = this.markers.get(p.id);
    const go = () => {
      const z = Math.max(this.map.getZoom(), this.tiles ? 17 : 13);
      const pt = this.map.project([p.lat, p.lon], z).subtract(this.L.point(shift[0], shift[1]));
      this.map.once('moveend', () => this.mark(p.id));
      this.map.setView(this.map.unproject(pt, z), z, { animate: !reducedMotion() });
    };
    if (m && this.cluster.hasLayer(m)) this.cluster.zoomToShowLayer(m, go); else go();
  }

  private mark(id: string | null): void {
    if (this.selectedId) this.markers.get(this.selectedId)?.getElement()?.classList.remove('is-on');
    this.selectedId = id;
    if (id) this.markers.get(id)?.getElement()?.classList.add('is-on');
  }

  unselect(): void { this.mark(null); }

  showYou(lat: number, lon: number): void {
    if (this.you) this.map.removeLayer(this.you);
    this.you = this.L.marker([lat, lon], { keyboard: false, interactive: false, title: t('near.you'), icon: this.L.divIcon({ className: 'mp-you', html: '<i></i>', iconSize: [18, 18] }) }).addTo(this.map);
    this.map.setView([lat, lon], 13, { animate: !reducedMotion() });
  }

  get streets(): boolean { return !!this.tiles; }

  setStreets(on: boolean): void {
    if (on === this.streets || (on && !this.tilesUrl)) return;
    if (on) {
      this.tileErrors = 0; this.tileLoads = 0;
      this.tiles = this.L.tileLayer(this.tilesUrl, { maxZoom: 19, crossOrigin: false, detectRetina: false });
      this.tiles.on('tileload', () => { this.tileLoads++; });
      this.tiles.on('tileerror', () => {
        this.tileErrors++;
        if (this.tileErrors >= 3 && this.tileLoads === 0) { this.setStreets(false); this.cb.onStreetsFailed(); }
      });
      this.tiles.addTo(this.map).bringToBack();
      if (this.outline) this.map.removeLayer(this.outline);
      this.map.getContainer().classList.add('has-streets');
    } else {
      this.map.removeLayer(this.tiles);
      this.tiles = null;
      if (this.outline) this.outline.addTo(this.map).bringToBack();
      this.map.getContainer().classList.remove('has-streets');
    }
  }

  zoom(): number { return this.map.getZoom(); }

  invalidate(): void { this.map.invalidateSize(); }
}

export function reducedMotion(): boolean {
  try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
}

export function inBounds(p: { lat: number; lon: number }, b: Bounds): boolean {
  if (p.lat < b.south || p.lat > b.north) return false;
  if (b.east - b.west >= 360) return true;
  // Leaflet bounds can run past ±180 when the map is panned sideways
  const lon = p.lon;
  return (lon >= b.west && lon <= b.east) || (lon + 360 >= b.west && lon + 360 <= b.east) || (lon - 360 >= b.west && lon - 360 <= b.east);
}
