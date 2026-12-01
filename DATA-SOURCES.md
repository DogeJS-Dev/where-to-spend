# Data sources and rules (Where to spend Dogecoin)

Everything on the map and in the lists comes from the sources below, under the rules below. Last reviewed 2026-12-01
(release 0.2.0). What changed in the data at each release: [DATA-CHANGELOG.md](DATA-CHANGELOG.md).

## 1. OpenStreetMap: places with a door

- **What we query.** Every node, way and relation where one of these keys is `yes` (or `only`):
  `currency:DOGE` (the OSM wiki's scheme for cryptocurrencies is `currency:<CODE>=yes`, see
  [Key:currency](https://wiki.openstreetmap.org/wiki/Key:currency) and
  [Cryptocurrency](https://wiki.openstreetmap.org/wiki/Cryptocurrency)), `payment:dogecoin` (the older style, still
  on the map; the [payment:* page](https://wiki.openstreetmap.org/wiki/Key:payment:*) lists it and calls `=yes` dubious, which is one more reason
  every place shows its source and check date), and the rarer spellings `currency:XDG` and `payment:doge`.
  `payment:cryptocurrencies` is not used: it does not say which coin. Taginfo could not be read from our tools
  (its robots rules), so the key list rests on the wiki and on what the Overpass answers contained.
- **Other spellings (0.2.0).** What we could read, 2026-12-01: the wiki's [Cryptocurrency](https://wiki.openstreetmap.org/wiki/Cryptocurrency)
  page documents only `currency:XBT`, `currency:BCH`, `currency:LTC`, `currency:XMR` (it prefers `currency=*` over
  `payment=*`) and does not cover Dogecoin; the 2021 proposal
  [Cryptocurrencies with payment tag](https://wiki.openstreetmap.org/wiki/Proposal:Cryptocurrencies_with_payment_tag)
  (`currency:crypto:<SYMBOL>=yes`, deprecating `payment:dogecoin`) was **rejected** (22 for, 34 against). In the export
  of 2026-06-01 (80 elements) the keys were: `currency:DOGE=yes` 73, `payment:dogecoin=yes` 7; no other spelling.
  We could not count other spellings worldwide (taginfo blocked to us), so: values are now matched without regard to
  case (`Yes`), the build accepts any key matching `^(currency|payment)(:crypto|:cryptocurrencies)?:(doge|dogecoin|xdg)$`
  (case-insensitive), `fetch-osm.mjs --any-spelling` asks the server for those too (a slower key-pattern clause, so not
  the default), every fetch prints a per-key census, and `scripts/tag-census.mjs` (run where taginfo is reachable)
  prints the real key and value counts from taginfo for this file. ATMs stay in their own category whatever the key.
- **How.** `scripts/fetch-osm.mjs`: one Overpass query, `out tags center` (tags and one coordinate; never `meta`, so no
  contributor names or ids are downloaded), a descriptive User-Agent, a 900 s server timeout, exponential back-off
  (30 s doubling to 15 min, or the server's Retry-After) and the public instances in turn: overpass-api.de,
  overpass.private.coffee, maps.mail.ru. `--regional` uses the seven dresel.systems regional endpoints instead.
  The export now in `data/raw/osm.json` came from a mirror (data dated 2026-06-01; the main server was at capacity).
  For fresh data the lead runs, on a machine that can reach it:
  `node scripts/tag-census.mjs --contact hello@dogejs.com` (optional), then
  `node scripts/fetch-osm.mjs --endpoint https://overpass-api.de/api/interpreter --any-spelling --contact hello@dogejs.com`
  (main server only, with back-off; it waits and retries rather than falling back to a stale mirror). If it stays at
  capacity: the same without `--endpoint` (main server, then overpass.private.coffee, then maps.mail.ru), or
  `--regional`. Check the printed `OSM data as of` date: a mirror can lag by months.
  The main instance allows 10,000 queries and 1 GB a day; a weekly run is one query.
- **Licence.** OpenStreetMap data is © OpenStreetMap contributors, [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/).
  `places.json` is a derived database and is published under the ODbL too (its `licence` field says so). The page
  shows "© OpenStreetMap contributors" with a link to https://www.openstreetmap.org/copyright on the map at all times,
  in the sources section and in the data file. Each place keeps its OSM element id (`osm.type`, `osm.id`).
- **What we keep.** Business facts only: name, category and kind, address, coordinates, website, phone, opening hours,
  the newest of `check_date:currency:DOGE` / `check_date` / `survey:date`, which tag said Dogecoin, and for ATMs the
  machine's brand. Never e-mail, `operator` of ordinary places (often a person), descriptions, notes or social handles.
- **Homes.** A place counts as a public shopfront when it is a shop, amenity, tourism, leisure or healthcare feature,
  or has opening hours. Anything else (a `craft` or `office` that may be someone's home) is shown with its town only,
  no phone, and its dot rounded to about 100 m.
- **Cleaning.** Control and direction-changing characters are removed, lengths capped, links must be http(s) with a
  real host (directory links such as coinmap.org are dropped as "website"), dates must exist and not be in the future,
  coordinates must be in range and not 0,0; elements with no name (ATMs excepted), `access=private` or
  `opening_hours=closed` are left out. Duplicates: the same element in two snapshots (the fresher wins); the same
  website within 100 m; a near-identical name within 100 m (branches of a chain farther apart are kept).
  `data/curated/exclude.json` hides an element after a report until OSM is fixed.
- **ATMs and exchanges** (`amenity=atm|bureau_de_change|payment_terminal`, `vending=cryptocurrency`) are kept in their
  own category and are not in "All": they sell or swap coins, they do not take Dogecoin as payment. In the Overpass
  answers we read, most `currency:DOGE` elements were crypto ATMs.

### The sample shipped before the first full export

The page ships with 15 places read one by one on 2026-12-01 through Overpass instances reachable from our tools
(ovp.dresel.systems Europe and North America, overpass.osm.ch, overpass.atownsend.org.uk) and copied by hand into
`data/curated/osm-sample.json` (16 elements; one nameless `amenity=shower` is rejected by the build, as intended).
openstreetmap.org element pages could not be opened from our tools at that time (robots rules), so the values are
those the Overpass API returned. Element ids: node 360322132, 12566034718, 11247150341, 12603482784, 3527767993,
11540618504, 14122370452 (rejected), 13299449687, 13299460995, 8820945854, 11350564374, 9587755153, 14079233954,
14079233957, 14079309345; way 474590186. The full export replaces and extends them with no code change.

## 2. Online shops: checked on the business's own website

- `data/curated/online.json`, published as `online.json` and `online.csv` under **CC0 1.0** (our own work: names,
  links, dates). Why CC0 and not CC BY 4.0: it is a list of facts and links we checked, it was first published as
  CC0 in 0.1.0 (adding an attribution requirement now would confuse reusers of the same rows), and the aim is that
  these businesses are found in as many places as possible. Attribution is welcome, not required.
  `places.json` / `places.csv` stay ODbL 1.0 (derived from OpenStreetMap; attribution and share-alike required).
- **Rule.** An entry needs a page on the business's own website (same registrable domain as its home page, e.g.
  help.example.com for example.com) that says it accepts Dogecoin, and the date we read it. The build refuses an
  entry whose evidence is on another site, not https, dated in the future, or with an unknown category.
- **How Dogecoin is paid** is recorded as `direct` (to the business's own address or its own checkout) or `processor`
  (a payment service), naming the service only when the business names it (BitPay, CoinGate, Coinbase Commerce,
  NOWPayments, CoinPayments, Coinom, The Giving Block).
- **Left out:** claims only in reviews, press or third-party lists; "we accept crypto" without naming Dogecoin;
  "and 45 more"; announcements older than about three years with nothing newer; gift-card workarounds (buying a
  brand's gift card elsewhere); casinos, adult sites and exchanges.
- **Leads only.** Candidates came from web search, from payment processors' own blog posts and showcases (BitPay
  "Where can I spend Dogecoin", NOWPayments and CoinGate posts, the CoinGate store directory) and from crypto news
  lists. None of these was copied: each lead was opened on the merchant's own site. Commercial directories
  (Cryptwerk, dogeshops.net and similar) were not used.
- **Result, 0.1.0 (2026-12-01):** 64 entries verified; 45 candidates not added (34 rejected for what their own page
  says or does not say, 7 unreachable from our tools, 3 used as leads only, 1 source rejected).
- **Result, 0.2.0 (2026-12-01):** all 64 re-checked (every evidence page still loads and names Dogecoin or DOGE;
  none stale; Kinguin's evidence is a 2023 announcement, its payment page could not be read: re-check first next
  time). 31 added (95 in all: 40 charities, 19 hosting and domains, 8 gift cards and eSIMs, 8 VPN and proxies,
  6 gold and silver, 5 schools and universities, 4 watches and jewellery, 2 shopping, 1 each games, tickets, travel;
  18 direct, 77 through a payment service: The Giving Block 31, BitPay 12, CoinGate 4, CoinPayments 2, Coinbase
  Commerce 2, NOWPayments 1, Coinom 1, not named by the business 24). 66 more candidates left out (52 rejected,
  14 unreachable): 111 in `data/curated/rejected.json`, by reason: Dogecoin not named on the business's own page 73,
  only an old announcement (2021 or earlier) 8, no longer takes crypto or site gone 4, not a statement of
  acceptance 1, unreachable from our tools 21, leads-only sources 3, rejected source 1.
- **How 0.2.0 searched.** By category (hosting, VPN, gift cards and eSIMs, metals, jewellery, electronics, games,
  travel, cars, charities, universities, arts) and by lead source; each lead opened on the business's own site.
  Hit rate was low outside charities: most businesses that "accept crypto" through BitPay, CoinGate or
  NOWPayments do not name the coins on their own pages, and the rule requires that they do. Several large brands'
  sites refuse automated reading (Gucci, hide.me, Njalla) or failed to load (Hublot, PacSun, Travala, NordVPN help,
  UNICEF USA, American Red Cross): listed as unreachable, to be checked by a person.
- **Shopfronts from the online list.** None qualified: the businesses with physical stores that we checked (C W
  Sellors, Jura Watches, AMC Theatres) say Dogecoin is for online checkout only (AMC: "online only, not available
  in theatres"). No place was added from the online list, and nothing was geocoded.
- **`stale`.** When a re-check finds the evidence page no longer names Dogecoin (or no longer loads), the entry
  gets `"stale": "YYYY-MM-DD"` and the page marks it "Not confirmed at the last check"; it is removed if the next
  check agrees.

## 3. Sources we looked at and did not use as data

| Source | What it is | Decision |
|---|---|---|
| github.com/qlpqlp/dogecoin-stores | A JSON list of stores for a wallet's map | No licence (all rights reserved) and it contains personal e-mail addresses and individuals' names; also test and injection entries. Used only as leads (one, ShibeShip, verified on its own site). Its injection strings inspired our hostile-string tests. |
| github.com/hasky00/doge-map | A Leaflet demo map | Its data file says it is a demo dataset of invented places. Not used. |
| github.com/teambtcmap/btcmap-data | BTC Map's repository | Holds scripts and area files, not place data. Not used. |
| taginfo.openstreetmap.org | OSM tag statistics | Could not be read by our tools (robots rules). |
| Processor blogs and showcases (BitPay, NOWPayments, CoinGate) | Lists of merchants | Leads only; never copied. |
| Commercial "who accepts Dogecoin" articles and directories | Lists | Leads only, or not used; their terms are not open. |
| dogecoin.com Dogepedia "charities accepting DOGE", "merchants accepting DOGE" | Articles | "© 2013-2026 The Dogecoin Foundation & Dogecoin Project. All rights reserved" (read 2026-12-01); no open licence; names no merchants itself. Not used. |
| BTC Map (btcmap.org) | Map of Bitcoin merchants | Its places come from OpenStreetMap (we read OSM directly); app AGPL-3.0; Bitcoin only, no Dogecoin field. Not used. |
| Coinmap.org | Former crypto merchant map | Its data were OSM-derived; site defunct. Not used. |
| The Giving Block resource pages | Processor | Its Dogecoin page names no nonprofits. Each nonprofit was read on its own site; 31 of those list Dogecoin on their own donation page. |
| NOWPayments "Businesses accepting Dogecoin", CoinGate "Who accepts DOGE", BitPay blog lists (domains, web services, VPN), CoinGate blog lists (VPS, domains, games), CoinGate store directory (VPN, gaming) | Processor showcases | Names used as leads only; nothing copied; their terms were not needed for that and were not read. |
| OKX Learn, Changelly, Cryptomus, Business2Community, SoFi, financebuzz "who accepts Dogecoin" articles | News and exchange articles | Leads only (many repeat 2021 claims); nothing copied. |
| MoonPay / House of Doge newsroom (2026-06-09) | Announcement | Names no merchants. |
| eSIM comparison posts (Airhub, BitJoy, SolCard, Yoho) | Lists | Leads only; the providers' own pages were read. |

**Open datasets of crypto-accepting venues with a Dogecoin field:** we found none (2026-12-01). The open
sources (BTC Map, the former Coinmap) are OpenStreetMap underneath, which we already read directly; the
Dogecoin-specific lists we found are either all rights reserved (dogecoin.com) or without a licence
(qlpqlp/dogecoin-stores). So OpenStreetMap stays the only source of places, and nothing is geocoded.

## 4. The outline map and the street map

- `world.json` is Natural Earth 1:110m countries (public domain) from world-atlas 2.0.2 (ISC), unwrapped at 180°,
  Antarctica left out. The 1:50m file is used at build time only, to name the country of a place without `addr:country`.
- The street map uses `https://tile.openstreetmap.org/{z}/{x}/{y}.png` under the OSMF
  [tile usage policy](https://operations.osmfoundation.org/policies/tiles/) (read 2026-12-01): attribution visible on
  the map, the browser's normal User-Agent, Referer and cache, no prefetching, no offline copies. It is off until a
  visitor turns it on. The URL is in the page's `data-tiles` attribute, so it can be changed (or emptied, which hides
  the switch) without a code change, as the policy asks.

## 5. Reports and additions

"Report a problem" and "Add a business" open prefilled issues at https://github.com/DogeJS-Dev/where-to-spend
(proposed public repository: it has to be created before launch). Nothing is posted from the page.
