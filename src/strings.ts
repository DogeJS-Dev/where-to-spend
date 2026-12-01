/* Every word the map app shows, in one table. {name} placeholders are filled by t(). The page's own
   prose (how the list is made, questions, developer notes) is in site/map/index.html. */
export const STRINGS = {
  'tab.places': 'Places near you',
  'tab.online': 'Online shops',
  'search.places': 'Search places',
  'search.placesHint': 'Shop name, town or kind of place',
  'search.online': 'Search online shops',
  'search.onlineHint': 'Name, website or what they sell',
  'search.clear': 'Clear search',
  'chips.places': 'Kind of place',
  'chips.online': 'Kind of shop',
  'near.button': 'Near me',
  'near.asking': 'Finding you…',
  'near.done': 'Showing places near you. Your location stays on this device.',
  'near.denied': 'Location is turned off for this page. Search for a town instead.',
  'near.failed': 'Your location could not be found. Search for a town instead.',
  'near.unsupported': 'This browser cannot share a location. Search for a town instead.',
  'near.you': 'You are here',

  'cat.all': 'All',
  'cat.food': 'Food and drink',
  'cat.shop': 'Shops',
  'cat.stay': 'Places to stay',
  'cat.service': 'Services',
  'cat.other': 'Other',
  'cat.atm': 'ATMs and exchange',
  'ocat.all': 'All',
  'ocat.shopping': 'Shopping',
  'ocat.jewellery': 'Watches and jewellery',
  'ocat.metals': 'Gold and silver',
  'ocat.giftcards': 'Gift cards and eSIMs',
  'ocat.travel': 'Travel',
  'ocat.internet': 'Hosting and domains',
  'ocat.privacy': 'VPN and proxies',
  'ocat.games': 'Games and films',
  'ocat.charity': 'Charities',

  'list.inView': '{n} places in this map area',
  'list.inViewOne': '1 place in this map area',
  'list.nearest': '{n} places in this map area, nearest first',
  'list.matching': '{n} places match "{q}"',
  'list.matchingOne': '1 place matches "{q}"',
  'list.none': 'No places in this map area yet.',
  'list.noneMatch': 'Nothing matches "{q}".',
  'list.zoomOut': 'Show the whole map',
  'list.more': 'Show {n} more',
  'list.loading': 'Loading places…',
  'list.loadFailed': 'The list of places could not be loaded. Check your connection and reload the page.',
  'list.knowOne': 'Know a place that takes Dogecoin?',
  'list.addIt': 'Add it',
  'list.atmNote': 'ATMs and exchanges sell Dogecoin for cash. They are not shops that take it as payment.',

  'online.count': '{n} online shops and services',
  'online.countFiltered': '{n} of {total} online shops',
  'online.none': 'Nothing matches. Try another word, or choose All.',
  'online.howDirect': 'Paid straight to the business',
  'online.howProcessor': 'Through a payment service',
  'online.howProcessorNamed': 'Through {p}',
  'online.checked': 'Checked {date}:',
  'online.evidence': 'where they say so',
  'online.visit': 'Visit site',
  'online.visitLabel': 'Visit {name} (opens their website)',
  'online.loadFailed': 'The list of online shops could not be loaded. Check your connection and reload the page.',

  'card.close': 'Close',
  'card.hours': 'Opening hours',
  'card.website': 'Website',
  'card.phone': 'Phone',
  'card.directions': 'Directions',
  'card.dirOsm': 'OpenStreetMap',
  'card.dirApple': 'Apple Maps',
  'card.dirGoogle': 'Google Maps',
  'card.source': 'From OpenStreetMap, tagged {tag}.',
  'card.checked': 'Last checked there on {date}.',
  'card.notChecked': 'No check date on OpenStreetMap yet.',
  'card.report': 'Report a problem',
  'card.edit': 'Edit on OpenStreetMap',
  'card.atm': 'Sells Dogecoin for cash. Not a shop that takes payment.',
  'card.distance': '{d} away',

  'map.label': 'Map of places that take Dogecoin',
  'map.streets': 'Street map',
  'map.streetsHelp': 'Street detail comes from OpenStreetMap’s servers, which see your IP address and the area you look at. Off: a simple outline map from this website only.',
  'map.streetsFailed': 'The street map could not load, so the simple map is shown.',
  'map.unavailable': 'The map could not start here. The list below still works.',
  'map.outline': 'Outline: Natural Earth',
  'map.zoomHint': 'Turn on Street map to see the streets here.',
  'map.cluster': '{n} places here. Zoom in',

  'add.title': 'Add a business',
  'add.kind': 'What kind of business?',
  'add.kindPlace': 'A place with a door (shop, café, hotel…)',
  'add.kindOnline': 'An online shop or service',
  'add.name': 'Business name',
  'add.website': 'Its website',
  'add.websiteOptional': 'Its website (if it has one)',
  'add.evidence': 'A page on its own website that says it takes Dogecoin',
  'add.evidenceHelp': 'For example its payment or checkout help page. We check every entry on the business’s own site before it goes on the list.',
  'add.evidenceOptional': 'A page that says it takes Dogecoin (if there is one)',
  'add.how': 'How is Dogecoin paid?',
  'add.howDirect': 'Straight to the business',
  'add.howProcessor': 'Through a payment service',
  'add.processor': 'Which service? (for example BitPay, CoinGate, NOWPayments)',
  'add.category': 'What does it sell?',
  'add.address': 'Street address and town',
  'add.open': 'Open a GitHub issue',
  'add.copy': 'Copy the entry for a pull request',
  'add.copied': 'Copied',
  'add.needs': 'Fill in: {fields}.',
  'add.httpsOnly': 'Use full https:// addresses.',
  'add.notOwnSite': 'The page should be on the business’s own website ({site}).',
  'add.nothingSent': 'Nothing is sent from this page. The button opens GitHub with your text filled in; you can read and change it before you post it.',
  'add.osmTitle': 'Put a shop with a door on OpenStreetMap',
  'add.osmSteps': 'Find the shop on openstreetmap.org and press Edit.|Add the tag currency:DOGE=yes and, if you like, check_date:currency:DOGE with today’s date.|Save with a short note such as “accepts Dogecoin, seen today”.',
  'add.osmWhy': 'This map reads OpenStreetMap again at each refresh, so the shop appears here, and on every other map that uses OpenStreetMap.',
  'add.osmFind': 'Find it on OpenStreetMap',

  'when.today': 'today',
  'live.places': '{n} places shown',
} as const;

export type StringKey = keyof typeof STRINGS;

export function t(key: StringKey, vars: Record<string, string | number> = {}): string {
  return STRINGS[key].replace(/\{(\w+)\}/g, (_, k: string) => (k in vars ? String(vars[k]) : '{' + k + '}'));
}

export function niceDate(iso: string, locale = 'en-GB'): string {
  const d = new Date(iso.slice(0, 10) + 'T12:00:00Z');
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(d);
}

/** Readable names for common OSM kinds; anything else is shown with underscores as spaces. */
const KINDS: Record<string, string> = {
  cafe: 'Café', restaurant: 'Restaurant', bar: 'Bar', pub: 'Pub', fast_food: 'Fast food', ice_cream: 'Ice cream', bakery: 'Bakery',
  coffee: 'Coffee shop', books: 'Bookshop', atm: 'Crypto ATM', bureau_de_change: 'Currency exchange', payment_terminal: 'Crypto terminal',
  hotel: 'Hotel', hostel: 'Hostel', guest_house: 'Guest house', apartment: 'Holiday flat', camp_site: 'Campsite', photographer: 'Photographer',
  doityourself: 'Hardware store', hardware: 'Hardware store', cosmetics: 'Cosmetics', clothes: 'Clothes', electronics: 'Electronics',
  computer: 'Computers', mobile_phone: 'Phones', jewelry: 'Jewellery', supermarket: 'Supermarket', convenience: 'Convenience store',
  hairdresser: 'Hairdresser', beauty: 'Beauty salon', dentist: 'Dentist', doctors: 'Doctor', it: 'IT services', company: 'Company',
  lawyer: 'Lawyer', accountant: 'Accountant', estate_agent: 'Estate agent', car_repair: 'Car repair', bicycle: 'Bicycle shop',
  wine: 'Wine shop', alcohol: 'Drinks shop', gift: 'Gift shop', art: 'Art', pet: 'Pet shop', florist: 'Florist', optician: 'Optician',
  tattoo: 'Tattoo studio', massage: 'Massage', fitness_centre: 'Gym', coworking_space: 'Coworking', vending_machine: 'Vending machine',
};
export function kindLabel(kind: string): string {
  const k = KINDS[kind];
  if (k) return k;
  const s = kind.replace(/_/g, ' ');
  return s.charAt(0).toUpperCase() + s.slice(1);
}
