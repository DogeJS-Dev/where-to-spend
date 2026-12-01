#!/usr/bin/env node
/* Which OpenStreetMap keys are really used to say "Dogecoin accepted here", and how often, from taginfo
   (https://taginfo.openstreetmap.org, OSM data, ODbL). Needs the internet; plain Node 20, nothing installed.
   Run it before a fetch to see whether --any-spelling would find more, and paste the table into
   DATA-SOURCES.md.

     node scripts/tag-census.mjs [--contact you@example.com]

   One request per search word and one per key found (a dozen at most), one at a time. */
import { ANY_SPELLING, userAgent } from './fetch-osm.mjs';

const args = process.argv.slice(2);
const contact = args.includes('--contact') ? args[args.indexOf('--contact') + 1] : '';
const API = 'https://taginfo.openstreetmap.org/api/4';
const get = async (path) => {
  const r = await fetch(API + path, { headers: { 'User-Agent': userAgent(contact), Accept: 'application/json' } });
  if (!r.ok) throw new Error(`taginfo ${path}: HTTP ${r.status}`);
  return r.json();
};
const re = new RegExp(ANY_SPELLING, 'i');
const keys = new Map();
for (const word of ['doge', 'xdg']) {
  const d = await get(`/keys/all?query=${word}&rp=100&sortname=count_all&sortorder=desc`);
  for (const k of d.data ?? []) if (re.test(k.key)) keys.set(k.key, k.count_all);
}
const rows = [];
for (const [key, all] of [...keys.entries()].sort((a, b) => b[1] - a[1])) {
  const v = await get(`/key/values?key=${encodeURIComponent(key)}&rp=10&sortname=count&sortorder=desc`);
  rows.push({ key, all, values: (v.data ?? []).map((x) => `${x.value}=${x.count}`).join(', ') });
}
console.log(`taginfo, ${new Date().toISOString().slice(0, 10)} (OpenStreetMap data, ODbL)`);
console.log('| key | objects | top values |\n|---|---|---|');
for (const r of rows) console.log(`| \`${r.key}\` | ${r.all} | ${r.values} |`);
if (!rows.length) console.log('(no key matched)');
