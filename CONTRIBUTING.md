# Contributing to Where to spend Dogecoin

Thank you. The list is only as good as its evidence, so every entry follows the same few rules.

## Add an online business

1. Find a page **on the business's own website** (or its official help, FAQ or checkout page) that names
   Dogecoin or DOGE as a way to pay or donate. "We accept crypto", "BitPay" or "and 50 more coins" is not
   enough: the page has to name Dogecoin.
2. Open https://dogejs.com/map/#add, choose "An online shop or service", and fill in the name, website and that
   page. The button opens a GitHub issue with everything filled in. Or open an issue here with the
   "Add an online business" template.
3. A maintainer reads the page, and if it says so, adds an entry to `data/curated/online.json`:

   ```json
   { "name": "Example Shop", "category": "shopping", "url": "https://shop.example/",
     "how": "processor", "processor": "BitPay",
     "evidence": "https://shop.example/help/payments", "checked": "2026-12-01", "added": "2026-12-01",
     "note": "a few words from the page" }
   ```

   `how` is `direct` (paid to the business's own address or its own checkout) or `processor` (a payment
   service; name it in `processor` only when the business names it). New entries go **at the end** of the
   file (it is in the order entries were added). `npm run build` refuses an entry whose evidence is on another
   website, not https, dated in the future, or in an unknown category.
4. If the page does not say it, the candidate goes into `data/curated/rejected.json` with the reason and the
   date, so nobody has to check it again from scratch.

Not listed: claims that appear only in news, reviews or third-party lists; announcements older than about
three years with nothing newer on the business's site; gift-card workarounds; casinos, adult sites and
exchanges; private people.

## Add a place with a door

Places come from OpenStreetMap. Add `currency:DOGE=yes` (and `check_date:currency:DOGE=YYYY-MM-DD`) to the
shop on https://www.openstreetmap.org. The map picks it up at the next refresh. Only tag places you know take
Dogecoin (you paid there, or the shop says so).

## Report a problem

Use "Report a problem" on the entry, or the "Report a problem" template. When a re-check finds an evidence
page that no longer names Dogecoin, the entry gets `"stale": "YYYY-MM-DD"` (shown on the page as "Not
confirmed at the last check") and is removed if the next check agrees.

## Re-checking

Once a year, or when someone reports it, every evidence page is opened again: still loads and still names
Dogecoin -> update `checked`; otherwise set `stale`. Note each round in `DATA-CHANGELOG.md`.

## Licences

By contributing you agree that your contribution to `online.json` is released under CC0 1.0 and that place
data you add to OpenStreetMap is under the ODbL (OpenStreetMap's own terms).
