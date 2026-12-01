/* Plain links: directions in three map apps, the OpenStreetMap page of a place, and prefilled GitHub
   issues for "Report a problem" and "Add your business". Nothing is posted anywhere: these only open
   pages in the visitor's browser, and only when they tap them. */
import { REPO, type OnlineShop, type Place } from './schema.js';

const enc = encodeURIComponent;

export function directions(p: Pick<Place, 'lat' | 'lon' | 'name'>): { osm: string; apple: string; google: string } {
  const ll = `${p.lat},${p.lon}`;
  return {
    osm: `https://www.openstreetmap.org/directions?route=${enc(';' + ll)}#map=17/${p.lat}/${p.lon}`,
    apple: `https://maps.apple.com/?daddr=${enc(ll)}&q=${enc(p.name)}`,
    google: `https://www.google.com/maps/dir/?api=1&destination=${enc(ll)}`,
  };
}

export function osmPage(p: Pick<Place, 'osm'>): string {
  return `https://www.openstreetmap.org/${p.osm.type}/${p.osm.id}`;
}

export function osmEdit(p: Pick<Place, 'osm'>): string {
  return `https://www.openstreetmap.org/edit?${p.osm.type}=${p.osm.id}`;
}

/** GitHub keeps issue URLs working up to about 8,000 characters; we stay well below. */
function issue(title: string, body: string, label: string): string {
  const b = body.length > 5000 ? body.slice(0, 5000) + '\n…' : body;
  return `https://github.com/${REPO}/issues/new?labels=${enc(label)}&title=${enc(title)}&body=${enc(b)}`;
}

export function reportPlace(p: Place, pageUrl: string): string {
  return issue(`Problem with ${p.name}`, [
    `Place: ${p.name}`,
    `Entry: ${p.id} (${osmPage(p)})`,
    `On the map: ${pageUrl}#p=${p.osm.type}/${p.osm.id}`,
    '',
    'What is wrong? (tick one or more)',
    '- [ ] It has closed or moved',
    '- [ ] It no longer takes Dogecoin',
    '- [ ] The details are wrong (say which below)',
    '- [ ] Something else',
    '',
    'Details:',
    '',
    '',
    'Tip: this place comes from OpenStreetMap. Fixing it there (Edit on OpenStreetMap) fixes every map that uses it.',
  ].join('\n'), 'report');
}

export function reportShop(s: OnlineShop, pageUrl: string): string {
  return issue(`Problem with ${s.name}`, [
    `Shop: ${s.name}`,
    `Entry: ${s.id}`,
    `Website: ${s.url}`,
    `Evidence we used (${s.checked}): ${s.evidence}`,
    `On the list: ${pageUrl}#online`,
    '',
    'What is wrong? (tick one or more)',
    '- [ ] It no longer takes Dogecoin',
    '- [ ] It takes Dogecoin in a different way (say how below)',
    '- [ ] The details are wrong',
    '- [ ] Something else',
    '',
    'Details (a link to the page that shows it helps a lot):',
    '',
  ].join('\n'), 'report');
}

export interface Submission {
  kind: 'online' | 'place';
  name: string;
  website: string;
  evidence: string;
  how: 'direct' | 'processor' | '';
  processor: string;
  category: string;
  address: string;
}

/** The entry as it would go into data/curated/online.json, for a pull request. */
export function submissionEntry(s: Submission, today: string): string {
  const e: Record<string, string> = { name: s.name.trim(), category: s.category, url: s.website.trim(), how: s.how || 'direct' };
  if (s.how === 'processor' && s.processor.trim()) e.processor = s.processor.trim();
  e.evidence = s.evidence.trim();
  e.checked = today;
  e.added = today;
  return JSON.stringify(e, null, 2);
}

export function addBusinessIssue(s: Submission, today: string): string {
  const lines = s.kind === 'online'
    ? [
      `Business: ${s.name}`,
      `Website: ${s.website}`,
      `Page on its own site that says it takes Dogecoin: ${s.evidence}`,
      `How: ${s.how === 'processor' ? 'through a payment service' + (s.processor ? ` (${s.processor})` : '') : 'direct to the business'}`,
      `Category: ${s.category}`,
      '',
      'Entry for data/curated/online.json (checked by a maintainer before it is added):',
      '```json',
      submissionEntry(s, today),
      '```',
    ]
    : [
      `Place: ${s.name}`,
      `Address: ${s.address}`,
      `Website: ${s.website || '(none)'}`,
      `Page that says it takes Dogecoin (if any): ${s.evidence || '(none)'}`,
      '',
      'Shops with a door come from OpenStreetMap. The quickest way onto this map (and every other map) is to add',
      'the tag currency:DOGE=yes to the shop on openstreetmap.org. If you cannot, a maintainer can do it from this issue.',
    ];
  return issue(`Add ${s.kind === 'online' ? 'online shop' : 'place'}: ${s.name.trim()}`, lines.join('\n'), 'add');
}
