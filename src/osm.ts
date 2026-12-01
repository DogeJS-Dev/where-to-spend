/* OpenStreetMap element (Overpass JSON) -> Place. Only business facts are kept: name, category, address,
   coordinates, website, phone, opening hours, the check date and the element id. Never e-mail, operator
   names of non-ATM places, notes, descriptions or contributor data. */
import type { Place, PlaceCategory } from './schema.js';
import { cleanDate, cleanPhone, cleanText, cleanUrl, domainOf, fold } from './text.js';
import { round, validLatLon } from './geo.js';

export interface OsmElement {
  type: string;
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

export interface OverpassResponse {
  version?: number;
  generator?: string;
  osm3s?: { timestamp_osm_base?: string; copyright?: string };
  elements: OsmElement[];
  remark?: string;
}

/** The tags that say "Dogecoin accepted here", in order of preference. The OSM wiki's scheme for
 *  cryptocurrencies is currency:<CODE>=yes; payment:dogecoin is the older style still found on the map;
 *  currency:XDG and payment:doge are rarer spellings of the same thing. */
export const DOGE_KEYS = ['currency:DOGE', 'currency:XDG', 'payment:dogecoin', 'payment:doge'] as const;
/** Any other spelling of the same idea, matched without regard to case: currency:doge, payment:DogeCoin,
 *  currency:crypto:DOGE (from the 2021 proposal), payment:cryptocurrencies:dogecoin. The fetch script asks
 *  for these only with --any-spelling; the build accepts them whenever they are in a snapshot. */
export const DOGE_KEY_PATTERN = /^(currency|payment)(:crypto|:cryptocurrencies)?:(doge|dogecoin|xdg)$/i;
const YES = new Set(['yes', 'only']);

const PRIMARY = ['amenity', 'shop', 'tourism', 'craft', 'office', 'healthcare', 'leisure', 'club'] as const;

const FOOD_AMENITY = new Set(['restaurant', 'cafe', 'bar', 'pub', 'fast_food', 'ice_cream', 'food_court', 'biergarten', 'nightclub']);
const FOOD_SHOP = new Set(['bakery', 'coffee', 'tea', 'pastry', 'confectionery', 'ice_cream', 'deli', 'chocolate', 'wine', 'alcohol', 'beverages', 'brewery']);
const STAY_TOURISM = new Set(['hotel', 'hostel', 'guest_house', 'motel', 'apartment', 'chalet', 'camp_site', 'caravan_site', 'alpine_hut']);
const ATM_AMENITY = new Set(['atm', 'bureau_de_change', 'payment_terminal']);
const SERVICE_SHOP = new Set(['hairdresser', 'beauty', 'massage', 'tattoo', 'car_repair', 'laundry', 'dry_cleaning', 'travel_agency', 'estate_agent', 'copyshop', 'photo', 'tailor', 'funeral_directors', 'pawnbroker', 'money_lender']);
const SERVICE_AMENITY = new Set(['dentist', 'doctors', 'clinic', 'veterinary', 'pharmacy', 'car_wash', 'car_rental', 'bicycle_rental', 'coworking_space', 'driving_school', 'language_school', 'music_school', 'school', 'kindergarten', 'fuel', 'charging_station', 'parking', 'taxi', 'post_office', 'bank', 'cinema', 'theatre', 'arts_centre', 'events_venue', 'studio']);
/** Countries that write the house number before the street. */
const NUMBER_FIRST = new Set(['US', 'CA', 'GB', 'IE', 'AU', 'NZ', 'FR', 'LU', 'MY', 'PH', 'SG', 'ZA', 'IN', 'IL', 'TH', 'HK', 'MT', 'CY', 'NG', 'KE', 'GH', 'JM', 'TT', 'BS', 'BB', 'PR', 'MX', 'DO', 'SA', 'AE', 'LK', 'PK']);
/** Directory or map sites that sometimes end up in website=; they are not the business's own site. */
const NOT_A_WEBSITE = new Set(['coinmap.org', 'btcmap.org', 'openstreetmap.org', 'google.com', 'goo.gl', 'maps.app.goo.gl', 'cryptwerk.com', 'bitpay.com']);

export function dogeTag(tags: Record<string, string>): string | undefined {
  for (const k of DOGE_KEYS) if (YES.has(String(tags[k] ?? '').trim().toLowerCase())) return k;
  for (const k of Object.keys(tags).sort()) if (DOGE_KEY_PATTERN.test(k) && YES.has(String(tags[k] ?? '').trim().toLowerCase())) return cleanText(k, 60);
  return undefined;
}

export function primaryTag(tags: Record<string, string>): { key: string; value: string } | undefined {
  for (const k of PRIMARY) {
    const v = cleanText(tags[k], 60).toLowerCase().split(';')[0]?.trim();
    if (v && v !== 'no' && v !== 'yes' && v !== 'vacant' && v !== 'disused') return { key: k, value: v };
    if (v === 'yes') return { key: k, value: k };
  }
  if (tags.vending) return { key: 'vending', value: cleanText(tags.vending, 60).toLowerCase() };
  return undefined;
}

export function categoryOf(p: { key: string; value: string }): PlaceCategory {
  const { key, value } = p;
  if (key === 'amenity' && ATM_AMENITY.has(value)) return 'atm';
  if (key === 'vending' && value === 'cryptocurrency') return 'atm';
  if (key === 'amenity' && FOOD_AMENITY.has(value)) return 'food';
  if (key === 'shop' && FOOD_SHOP.has(value)) return 'food';
  if (key === 'tourism' && STAY_TOURISM.has(value)) return 'stay';
  if (key === 'shop' && SERVICE_SHOP.has(value)) return 'service';
  if (key === 'shop') return 'shop';
  if (key === 'craft' || key === 'office' || key === 'healthcare' || key === 'leisure') return 'service';
  if (key === 'amenity' && SERVICE_AMENITY.has(value)) return 'service';
  return 'other';
}

const COMPANY = /\b(gmbh|ag|ltd|limited|inc|llc|plc|s\.?r\.?l|s\.?a|b\.?v|n\.?v|sarl|sàrl|oy|ab|as|a\/s|kft|s\.?r\.?o|spa|group|corp|corporation|company|co)\b\.?/i;

export interface ElementContext {
  /** YYYY-MM-DD: dates after this are ignored as typos. */
  today: string;
  /** Country for a point when addr:country is missing. */
  countryAt?: (lon: number, lat: number) => { name?: string; cc?: string } | undefined;
  /** ISO alpha-2 -> English name. */
  countryName?: (cc: string) => string | undefined;
}

export type Rejection = 'no-doge-tag' | 'no-coordinates' | 'no-name' | 'not-a-place' | 'private' | 'closed';

export function elementToPlace(el: OsmElement, ctx: ElementContext): Place | Rejection {
  const tags = el.tags ?? {};
  const tag = dogeTag(tags);
  if (!tag) return 'no-doge-tag';
  const type = el.type === 'node' || el.type === 'way' || el.type === 'relation' ? el.type : null;
  if (!type || !Number.isSafeInteger(el.id) || el.id <= 0) return 'not-a-place';
  const lat = type === 'node' ? el.lat : el.center?.lat;
  const lon = type === 'node' ? el.lon : el.center?.lon;
  if (!validLatLon(lat, lon)) return 'no-coordinates';
  if (['private', 'no'].includes(String(tags.access ?? '').toLowerCase())) return 'private';
  const oh = cleanText(tags.opening_hours, 200);
  if (/^(closed|off)$/i.test(oh)) return 'closed';

  const prim = primaryTag(tags);
  if (!prim) return 'not-a-place';
  const category = categoryOf(prim);

  let brand: string | undefined;
  if (category === 'atm') {
    const op = cleanText(tags.operator, 80);
    brand = cleanText(tags.brand, 80) || (op && (COMPANY.test(op) || /\b(atm|bitcoin|crypto|coin)\b/i.test(op)) ? op : '') || undefined;
  }
  let name = cleanText(tags.name, 120) || cleanText(tags['name:en'], 120);
  if (category === 'atm' && prim.value !== 'bureau_de_change') {
    // An ATM's name is often the shop it stands in ("Chevron"): say whose machine it is, so the shop is not
    // mistaken for one that takes Dogecoin.
    if (!name) name = brand ? `${brand} ATM` : 'Crypto ATM';
    else if (brand && !fold(name).includes(fold(brand)) && !/\batm\b/i.test(name)) name = `${name} (${brand} ATM)`;
  }
  if (!name) return 'no-name';

  // A public shopfront is a shop, café, hotel and so on, or anything with opening hours. Otherwise (a
  // craft or office that may be someone's home) only the town is shown and the dot is moved to ~100 m.
  const publicFront = ['amenity', 'shop', 'tourism', 'leisure', 'healthcare', 'vending'].includes(prim.key) || !!oh;

  let cc = cleanText(tags['addr:country'], 2).toUpperCase();
  if (!/^[A-Z]{2}$/.test(cc)) cc = '';
  const where = ctx.countryAt?.(lon!, lat!);
  if (!cc && where?.cc) cc = where.cc;
  const country = (cc && ctx.countryName?.(cc)) || where?.name || undefined;

  const city = cleanText(tags['addr:city'] || tags['addr:town'] || tags['addr:village'] || tags['addr:municipality'] || tags['addr:hamlet'], 80) || undefined;
  const street = cleanText(tags['addr:street'] || tags['addr:place'], 120);
  const hn = cleanText(tags['addr:housenumber'], 20);
  const postcode = cleanText(tags['addr:postcode'], 20);
  const numberFirst = cc ? NUMBER_FIRST.has(cc) : lon! < -30;
  const line1 = publicFront && street ? (hn ? (numberFirst ? `${hn} ${street}` : `${street} ${hn}`) : street) : '';
  const line2 = [postcode, city].filter(Boolean).join(' ');
  const address = [line1, line2].filter(Boolean).join(', ') || undefined;

  let website = cleanUrl(tags.website || tags['contact:website'] || tags.url);
  const wd = domainOf(website);
  if (wd && [...NOT_A_WEBSITE].some((d) => wd === d || wd.endsWith('.' + d))) website = undefined;

  const checked = [tags['check_date:currency:DOGE'], tags['check_date:currency:XDG'], tags[`check_date:${tag}`], tags.check_date, tags['survey:date']]
    .map((d) => cleanDate(d, ctx.today)).filter((d): d is string => !!d).sort().pop();

  const precise = publicFront ? 5 : 3;
  const place: Place = {
    id: `osm:${type}/${el.id}`,
    name,
    category,
    kind: prim.value.replace(/[^a-z0-9_]/g, '').slice(0, 40) || prim.key,
    lat: round(lat!, precise),
    lon: round(lon!, precise),
    tag,
    osm: { type, id: el.id },
  };
  if (address) place.address = address;
  if (city) place.city = city;
  if (country) place.country = country;
  if (cc) place.cc = cc;
  if (oh) place.hours = oh;
  if (website) place.website = website;
  const phone = publicFront ? cleanPhone(tags.phone || tags['contact:phone']) : undefined;
  if (phone) place.phone = phone;
  if (brand) place.brand = brand;
  if (checked) place.checked = checked;
  return place;
}
