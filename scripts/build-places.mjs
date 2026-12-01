#!/usr/bin/env node
/* Step 2 of 2 (offline, deterministic): data/raw/osm.json (if present) + data/curated/* -> the website's
   data files in dist/site/: places.json (ODbL), online.json (CC0), world.json (Natural Earth outline).
   Run after `node build.mjs` has built dist/index.mjs (npm run build does both).

     node scripts/build-places.mjs              # uses data/raw/osm.json when it exists, plus the sample
     node scripts/build-places.mjs --raw FILE   # another snapshot
     node scripts/build-places.mjs --check      # build in memory, print the report, write nothing */
import { readFile, writeFile, mkdir, access } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const pkg = resolve(here, '..');
const lib = await import(resolve(pkg, 'dist/index.mjs'));
const { buildDataset, decodeTopology, countryAt, placesCsv, onlineCsv } = lib;

const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const exists = (p) => access(p).then(() => true, () => false);
const readJson = async (p) => JSON.parse(await readFile(p, 'utf8'));

const rawPath = resolve(opt('--raw') ?? resolve(pkg, 'data/raw/osm.json'));
const curated = resolve(pkg, 'data/curated');
const outDir = resolve(opt('--out') ?? resolve(pkg, 'dist/site'));

// Natural Earth names that differ from the English names Intl gives for ISO codes.
const ALIASES = {
  'United States of America': 'United States', 'Dominican Rep.': 'Dominican Republic', 'Central African Rep.': 'Central African Republic',
  'Eq. Guinea': 'Equatorial Guinea', 'S. Sudan': 'South Sudan', 'Bosnia and Herz.': 'Bosnia & Herzegovina', 'Solomon Is.': 'Solomon Islands',
  'W. Sahara': 'Western Sahara', 'Falkland Is.': 'Falkland Islands', 'Dem. Rep. Congo': 'Congo - Kinshasa', 'Congo': 'Congo - Brazzaville',
  "Côte d'Ivoire": 'Côte d’Ivoire', 'eSwatini': 'Eswatini', 'Macedonia': 'North Macedonia', 'Fr. S. Antarctic Lands': 'French Southern Territories',
  'N. Cyprus': 'Cyprus', 'Somaliland': 'Somalia', 'Kosovo': 'Kosovo', 'Palestine': 'Palestinian Territories', 'Timor-Leste': 'Timor-Leste',
  'Myanmar': 'Myanmar (Burma)', 'Bahamas': 'Bahamas', 'Gambia': 'Gambia',
};
const names = new Intl.DisplayNames(['en'], { type: 'region' });
const byName = new Map();
for (let a = 65; a <= 90; a++) for (let b = 65; b <= 90; b++) {
  const cc = String.fromCharCode(a, b);
  let n; try { n = names.of(cc); } catch { continue; }
  if (n && n !== cc && !byName.has(n)) byName.set(n, cc);
}
byName.set('Kosovo', 'XK');
const countryName = (cc) => { try { const n = names.of(cc); return n && n !== cc ? n : undefined; } catch { return undefined; } };

const topo = await readJson(resolve(pkg, 'vendor/world-atlas/countries-110m.json'));
const countries = decodeTopology(topo, 'countries', 2);
const fine = decodeTopology(await readJson(resolve(pkg, 'vendor/world-atlas/countries-50m.json')), 'countries', 4); // 1:50m, build time only: which country a place is in
const where = (lon, lat) => {
  let ne = countryAt(lon, lat, fine);
  // on a coast the 1:50m outline can miss the point by a few km: look around it (about 5 and 15 km)
  for (const d of [0.05, 0.15]) for (const [a, b] of [[d, 0], [-d, 0], [0, d], [0, -d], [d, d], [-d, -d], [d, -d], [-d, d]]) if (!ne) ne = countryAt(lon + a, lat + b, fine);
  if (!ne) return undefined;
  const name = ALIASES[ne] ?? ne;
  return { name, cc: byName.get(name) };
};

const sample = await readJson(resolve(curated, 'osm-sample.json'));
const online = await readJson(resolve(curated, 'online.json'));
const exclude = (await readJson(resolve(curated, 'exclude.json'))).exclude ?? [];
const osm = [];
if (await exists(rawPath)) {
  const raw = await readJson(rawPath);
  osm.push({ label: 'OpenStreetMap (Overpass API export)', url: 'https://www.openstreetmap.org/', data: raw });
}
osm.push({ label: 'OpenStreetMap (hand-checked sample)', url: 'https://www.openstreetmap.org/', data: sample, note: 'Read one by one through the Overpass API on 2026-12-01 before the first full export.' });

// "today" for ignoring typo dates in the future: the newest date in the inputs, so the output never depends on the clock.
const dates = [...osm.map((s) => s.data.osm3s?.timestamp_osm_base?.slice(0, 10)), ...online.map((s) => s.checked)].filter(Boolean).sort();
const today = dates.pop() ?? '2026-12-01';

const { places, online: onlineFile, report } = buildDataset({ osm, online, exclude, ctx: { today, countryAt: where, countryName } });

// The outline: countries as one GeoJSON FeatureCollection, 2 decimals (about 1 km), names for tooltips.
// Rings that cross the 180° line are unwrapped (east of 180 continues as 181, 182 ...) so no band is drawn
// across the whole map; Antarctica is left out (nothing to buy there yet, and it fills the bottom of the map).
const unwrap = (ring) => { const out = []; let shift = 0; let prev = null; for (const [x, y] of ring) { if (prev !== null) { const d = x + shift - prev; if (d > 180) shift -= 360; else if (d < -180) shift += 360; } out.push([Math.round((x + shift) * 100) / 100, y]); prev = x + shift; } return out; };
const world = { type: 'FeatureCollection', name: 'Natural Earth 1:110m countries (public domain), via world-atlas 2.0.2', features: countries.filter((c) => c.polygons.length && c.name !== 'Antarctica').map((c) => ({
  type: 'Feature', properties: { name: ALIASES[c.name] ?? c.name },
  geometry: { type: 'MultiPolygon', coordinates: c.polygons.map((p) => p.map(unwrap)) },
})) };

const summary = {
  places: places.counts, online: onlineFile.counts, rejected: report.rejected, excluded: report.excluded.length,
  duplicates: report.duplicates.length, onlineProblems: report.onlineProblems, httpWebsites: report.httpWebsites,
  sources: places.sources.map((s) => `${s.name}: ${s.elements} (as of ${s.asOf})`),
};
console.error(JSON.stringify(summary, null, 1));
if (report.onlineProblems.length) { console.error('online list has problems; fix data/curated/online.json'); process.exit(2); }
if (args.includes('--check')) process.exit(0);

await mkdir(outDir, { recursive: true });
await writeFile(resolve(outDir, 'places.json'), JSON.stringify(places) + '\n');
await writeFile(resolve(outDir, 'online.json'), JSON.stringify(onlineFile, null, 1) + '\n');
await writeFile(resolve(outDir, 'world.json'), JSON.stringify(world) + '\n');
await writeFile(resolve(outDir, 'places.csv'), placesCsv(places.places));
await writeFile(resolve(outDir, 'online.csv'), onlineCsv(onlineFile.shops));
await writeFile(resolve(pkg, 'data/build-report.json'), JSON.stringify({ ...summary, duplicates: report.duplicates, excludedIds: report.excluded }, null, 1) + '\n');
console.error(`wrote ${places.places.length} places, ${onlineFile.shops.length} online shops to ${outDir}`);
