# @dogejs/map: Where to spend Dogecoin

> The full reference. The short overview, screenshots and status are in the [README](../README.md).

A map and a list of businesses that accept Dogecoin, at https://dogejs.com/map/. Static files only.

- **Places with a door** come from OpenStreetMap (everything tagged `currency:DOGE=yes`, `payment:dogecoin=yes`,
  `currency:XDG=yes` or `payment:doge=yes`), shown on a clustered map with a list that follows the map.
- **Online shops** are checked by hand on each business's own website, with the evidence page and the date
  (95 in release 0.2.0).
- Search, category chips with counts, a country menu, Near me (location asked only on tap, kept on the device), a
  card per place with directions links (OpenStreetMap, Apple Maps, Google Maps); online: "How Dogecoin is paid"
  filter, sort (A to Z, recently checked, recently added), Cards/Compact layouts, "Recently added", "Copy link".
- Every view is a shareable address (`#online&cat=charity&how=direct`, `#places&country=ES`, `#s=bitrefill.com`,
  `#p=node/123`); the fragment is never sent anywhere. The first visit opens on Online shops unless the browser's
  language region has ten or more places with a door (a local guess; no request).
- "Report a problem" and "Add a business" (prefilled GitHub issues; nothing is posted from the page), a door
  sticker and a website badge (`assets/`), "In numbers", "Embed this list" (code follows the view), and static
  pages per online kind (`/map/list-<kind>.html`, generated).
- The map is Leaflet 1.9.4 + Leaflet.markercluster 1.5.3 (vendored). By default it draws a bundled world outline:
  no request to anyone else. "Street map" adds OpenStreetMap tiles when the visitor turns it on.

Data rules, sources and their terms: [DATA-SOURCES.md](../DATA-SOURCES.md).

## Build

```sh
npm run build        # dist/map.js, dist/map.css, dist/index.mjs + types, then dist/site/{places,online,world}.json + CSVs
npm run site         # the above, then copy into ../../../dogejs/site/map/ (data, CSV, badge, sticker, data-changelog.txt),
                     # write list-<kind>.html pages and the "Browse by kind" links, and stamp ?v= in the pages
npm test             # unit tests (vitest; jsdom for the page)
python3 e2e/check.py PORT   # browser checks against a running site (see the file)
```

The page itself (`site/map/index.html`) is written by hand; the build only copies files next to it and updates the
`?v=` stamps. No `.mjs` file is ever copied to the site.

## Refreshing the places (two steps)

1. On a machine that can reach the Overpass API (plain Node 20, nothing installed):

   ```sh
   node where-to-spend/scripts/fetch-osm.mjs --contact hello@dogejs.com
   # -> where-to-spend/data/raw/osm.json ; prints the element count, counts per tag and the SHA-256
   ```

   Options: `--endpoint URL` (repeatable), `--regional` (seven regional queries, merged), `--any-spelling` (also
   other spellings of the key, see DATA-SOURCES.md), `--tries N`, `--timeout SECONDS`, `--min N` (refuse to save
   fewer elements; default 50), `--print-query`. `node scripts/tag-census.mjs` prints the key counts from taginfo.
2. Offline: `npm run site`. The build uses `data/raw/osm.json` when present, plus the hand-checked sample, and
   writes byte-identical output for the same input. `data/build-report.json` lists rejected, excluded and merged
   elements.

## Data files (format version 1, release 0.2.0)

| file | licence | shape |
|---|---|---|
| `places.json` | ODbL 1.0 (© OpenStreetMap contributors) | `{format: "dogejs-where-to-spend-places", version: 1, release, dataAsOf, licence, sources, counts, places: Place[]}` |
| `online.json` | CC0 1.0 | `{format: "dogejs-where-to-spend-online", version: 1, release, dataAsOf, licence, counts, shops: OnlineShop[]}` (rows in the order added) |
| `places.csv` | ODbL 1.0 | `id,name,category,kind,lat,lon,address,city,country,cc,hours,website,phone,brand,checked,tag,osm_url` |
| `online.csv` | CC0 1.0 | `id,name,category,url,how,processor,evidence,checked,added,stale,country,note` |
| `data-changelog.txt` | CC0 1.0 | what changed at each release ([DATA-CHANGELOG.md](../DATA-CHANGELOG.md)) |
| `world.json` | Natural Earth, public domain | GeoJSON FeatureCollection |

`Place` and `OnlineShop` are documented in `src/schema.ts` and on the page (For developers, Format). Version 1
only gains optional fields, CSV columns at the end and new category values (show unknown categories as
"Other"); unknown values are left out, never `null`. CSV: UTF-8, CRLF, RFC 4180 quoting, and a cell that a
spreadsheet could read as a formula starts with an apostrophe. 0.2.0 added `release`, `cc`, `added`, `stale`.

## Adding an online shop

See [CONTRIBUTING.md](../CONTRIBUTING.md) (also the issue templates in `repo/`, ready for the public repository).
In short, add an entry at the end of `data/curated/online.json`:

```json
{ "name": "Example Shop", "category": "shopping", "url": "https://shop.example/",
  "how": "processor", "processor": "BitPay",
  "evidence": "https://shop.example/help/payments", "checked": "2026-12-01", "added": "2026-12-01", "note": "short quote" }
```

The evidence page must be on the business's own site and say Dogecoin. `npm run build` refuses anything else.

## Library

`dist/index.mjs` exports the pure helpers (no DOM): `buildDataset`, `elementToPlace`, `validateOnline`,
`cleanText`/`cleanUrl`, `directions`, `reportPlace`, search, sort and filter helpers, `parseHash`/`toHash`,
`placesCsv`/`onlineCsv`, `numbers`, and the string table.

## Licences

Code: MIT; `assets/badge.svg` and `assets/sticker.svg` too (drawn from the site's own coin artwork; free for any
business to use). Vendored files: see `THIRD_PARTY_LICENSES` and `vendor/SHA256SUMS`.
