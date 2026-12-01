# @dogejs/map: Where to spend Dogecoin

> The full reference. The short overview, screenshots and status are in the [README](../README.md).

A map and a list of businesses that accept Dogecoin, at https://dogejs.com/map/. Static files only.

- **Places with a door** come from OpenStreetMap (everything tagged `currency:DOGE=yes`, `payment:dogecoin=yes`,
  `currency:XDG=yes` or `payment:doge=yes`), shown on a clustered map with a list that follows the map.
- **Online shops** are checked by hand on each business's own website, with the evidence page and the date.
- Search, category chips, Near me (location asked only on tap, kept on the device), a card per place with
  directions links (OpenStreetMap, Apple Maps, Google Maps), "Report a problem" and "Add a business" (prefilled
  GitHub issues; nothing is posted from the page).
- The map is Leaflet 1.9.4 + Leaflet.markercluster 1.5.3 (vendored). By default it draws a bundled world outline:
  no request to anyone else. "Street map" adds OpenStreetMap tiles when the visitor turns it on.

Data rules, sources and their terms: [DATA-SOURCES.md](../DATA-SOURCES.md).

## Build

```sh
npm run build        # dist/map.js, dist/map.css, dist/index.mjs + types, then dist/site/{places,online,world}.json
npm run site         # the above, then copy into ../../../dogejs/site/map/ and stamp ?v= in map/index.html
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

   Options: `--endpoint URL` (repeatable), `--regional` (seven regional queries, merged), `--tries N`,
   `--timeout SECONDS`, `--min N` (refuse to save fewer elements; default 50), `--print-query`.
2. Offline: `npm run site`. The build uses `data/raw/osm.json` when present, plus the hand-checked sample, and
   writes byte-identical output for the same input. `data/build-report.json` lists rejected, excluded and merged
   elements.

## Data files (version 1)

| file | licence | shape |
|---|---|---|
| `places.json` | ODbL 1.0 (© OpenStreetMap contributors) | `{format: "dogejs-where-to-spend-places", version: 1, dataAsOf, licence, sources, counts, places: Place[]}` |
| `online.json` | CC0 1.0 | `{format: "dogejs-where-to-spend-online", version: 1, dataAsOf, licence, counts, shops: OnlineShop[]}` |
| `world.json` | Natural Earth, public domain | GeoJSON FeatureCollection |

`Place` and `OnlineShop` are documented in `src/schema.ts` and on the page (For developers, Format). Version 1
only gains optional fields; unknown values are left out, never `null`.

## Adding an online shop

Add an entry to `data/curated/online.json`:

```json
{ "name": "Example Shop", "category": "shopping", "url": "https://shop.example/",
  "how": "processor", "processor": "BitPay",
  "evidence": "https://shop.example/help/payments", "checked": "2026-12-01", "note": "short quote" }
```

The evidence page must be on the business's own site and say Dogecoin. `npm run build` refuses anything else.

## Library

`dist/index.mjs` exports the pure helpers (no DOM): `buildDataset`, `elementToPlace`, `validateOnline`,
`cleanText`/`cleanUrl`, `directions`, `reportPlace`, search helpers and the string table.

## Licences

Code: MIT. Vendored files: see `THIRD_PARTY_LICENSES` and `vendor/SHA256SUMS`.
