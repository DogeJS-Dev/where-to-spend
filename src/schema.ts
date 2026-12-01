/* The published data files and their stable shapes (version 1).
   places.json: physical places from OpenStreetMap (ODbL 1.0, derived database).
   online.json: online businesses we checked ourselves on their own websites (CC0 1.0).
   Fields marked optional are left out of the file when unknown (never null). */

export const VERSION = '0.2.0';
export const SCHEMA_VERSION = 1;
export const PLACES_FORMAT = 'dogejs-where-to-spend-places';
export const ONLINE_FORMAT = 'dogejs-where-to-spend-online';

/** Map chips. `atm` is shown only when its chip is chosen: crypto ATMs sell coins, they do not take payment. */
export const PLACE_CATEGORIES = ['food', 'shop', 'stay', 'service', 'atm', 'other'] as const;
export type PlaceCategory = (typeof PLACE_CATEGORIES)[number];

/** Online categories. The list may grow in format version 1 (readers should show unknown values as "Other"). */
export const ONLINE_CATEGORIES = [
  'shopping', 'electronics', 'clothing', 'jewellery', 'metals', 'giftcards', 'travel', 'tickets', 'internet', 'privacy',
  'software', 'games', 'food', 'health', 'home', 'vehicles', 'services', 'education', 'community', 'charity',
] as const;
export type OnlineCategory = (typeof ONLINE_CATEGORIES)[number];

export interface Place {
  /** "osm:node/123", "osm:way/456" or "osm:relation/789". Stable as long as the OSM element exists. */
  id: string;
  name: string;
  category: PlaceCategory;
  /** The OSM feature value, e.g. "cafe", "books", "atm" (for the icon and a readable label). */
  kind: string;
  lat: number;
  lon: number;
  /** One line, e.g. "29bis Rue de Berne, 1201 Genève". Street parts are left out for places that are not a public shopfront. */
  address?: string;
  city?: string;
  /** English country name (from addr:country, else from the bundled world outline). */
  country?: string;
  /** ISO 3166-1 alpha-2 code of that country (added in 0.2.0). */
  cc?: string;
  /** OSM opening_hours text as tagged. */
  hours?: string;
  website?: string;
  phone?: string;
  /** Crypto ATMs only: the machine's brand or company. */
  brand?: string;
  /** YYYY-MM-DD: the newest of check_date:currency:DOGE, check_date, survey:date on the element. */
  checked?: string;
  /** Which tag said Dogecoin: "currency:DOGE", "currency:XDG", "payment:dogecoin" or "payment:doge". */
  tag: string;
  osm: { type: 'node' | 'way' | 'relation'; id: number };
}

export type HowAccepted = 'direct' | 'processor';

export interface OnlineShop {
  /** "web:" + domain, e.g. "web:bitrefill.com". */
  id: string;
  name: string;
  category: OnlineCategory;
  /** The business's own home page (https). */
  url: string;
  how: HowAccepted;
  /** Named payment service when the business names one, e.g. "BitPay". */
  processor?: string;
  /** A page on the business's own site that says it accepts Dogecoin. */
  evidence: string;
  /** YYYY-MM-DD the evidence page was read. */
  checked: string;
  /** YYYY-MM-DD the entry was first listed (added in 0.2.0). */
  added?: string;
  /** YYYY-MM-DD a re-check found the evidence page no longer says Dogecoin (or no longer loads). The entry
   *  stays listed, clearly marked, until it is confirmed or removed (added in 0.2.0). */
  stale?: string;
  /** ISO 3166-1 alpha-2 where the business says where it is. */
  country?: string;
  /** A few words from the evidence page. */
  note?: string;
}

export interface Licence {
  name: string;
  url: string;
  attribution?: string;
  attributionUrl?: string;
}

export interface SourceInfo {
  name: string;
  url: string;
  /** ISO timestamp of the data (the OSM database time of the snapshot). */
  asOf: string;
  elements: number;
  note?: string;
}

export interface PlacesFile {
  format: typeof PLACES_FORMAT;
  version: typeof SCHEMA_VERSION;
  /** The package release that built the file, e.g. "0.2.0" (added in 0.2.0). */
  release?: string;
  dataAsOf: string;
  licence: Licence;
  sources: SourceInfo[];
  counts: Record<PlaceCategory, number> & { total: number };
  places: Place[];
}

export interface OnlineFile {
  format: typeof ONLINE_FORMAT;
  version: typeof SCHEMA_VERSION;
  release?: string;
  dataAsOf: string;
  licence: Licence;
  counts: Record<OnlineCategory, number> & { total: number };
  shops: OnlineShop[];
}

export const ODBL: Licence = {
  name: 'ODbL-1.0',
  url: 'https://opendatacommons.org/licenses/odbl/1-0/',
  attribution: '© OpenStreetMap contributors',
  attributionUrl: 'https://www.openstreetmap.org/copyright',
};

export const CC0: Licence = { name: 'CC0-1.0', url: 'https://creativecommons.org/publicdomain/zero/1.0/' };

/** The public repository where reports and additions go (issues and pull requests). */
export const REPO = 'DogeJS-Dev/where-to-spend';
