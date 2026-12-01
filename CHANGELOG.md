# Changelog

Nothing has been published to npm yet. The date is when the version was built.

## 0.1.0 (2026-12-01)

### Added
- Where to spend Dogecoin, at /map/: "Places near you" (clustered map + a list of the places in view, search,
  category chips, Near me, a card per place with directions links, source and check date, Report a problem and
  Edit on OpenStreetMap) and "Online shops" (64 businesses checked on their own websites, with how Dogecoin is
  paid, the evidence page and the date).
- Add a business: a short form that opens a prefilled GitHub issue (or copies the JSON entry for a pull request),
  with instructions for tagging a shop on OpenStreetMap. Nothing is posted from the page.
- Two-step pipeline: `scripts/fetch-osm.mjs` (Overpass, User-Agent, back-off, mirrors, regional mode; plain Node)
  and `scripts/build-places.mjs` (offline, deterministic; cleaning, privacy rules, de-duplication, validation).
- Data files `places.json` (ODbL) and `online.json` (CC0), format version 1; `world.json` outline (Natural Earth).
- Vendored Leaflet 1.9.4 and Leaflet.markercluster 1.5.3 (SHA-256 in `vendor/SHA256SUMS`); world-atlas 2.0.2 data.
- Embed mode: `/map/?embed` shows only the app.
