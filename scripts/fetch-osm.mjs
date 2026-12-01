#!/usr/bin/env node
/* Step 1 of 2 (needs the internet): download every OpenStreetMap element tagged as taking Dogecoin from
   the Overpass API and save the answer, unchanged, to data/raw/osm.json. Step 2 (scripts/build-places.mjs)
   turns it into the website's data files offline.

   No packages needed: plain Node 20 or newer.

     node scripts/fetch-osm.mjs                        # main server, then the public mirrors
     node scripts/fetch-osm.mjs --contact you@example.com
     node scripts/fetch-osm.mjs --regional             # seven smaller regional queries (dresel.systems), merged
     node scripts/fetch-osm.mjs --endpoint https://overpass.private.coffee/api/interpreter
     node scripts/fetch-osm.mjs --any-spelling         # also currency:doge, payment:DogeCoin, currency:crypto:DOGE ...
     node scripts/fetch-osm.mjs --print-query          # show the query and stop

   Being a good guest (https://wiki.openstreetmap.org/wiki/Overpass_API#Public_Overpass_API_instances):
   one query at a time, a User-Agent that says who we are, a long server timeout, and when a server says
   it is busy (429/503/504, "rate_limited", "Dispatcher_Client"), wait and try again later with
   exponential back-off (30 s, 60 s, 2 min, 4 min ... at most 15 min, plus jitter, or the server's
   Retry-After), moving to the next server in the list. The weekly run is one query: far below the
   10,000 queries and 1 GB a day the main server allows. */
import { writeFile, rename, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const VERSION = '0.2.0';
export const DOGE_KEYS = ['currency:DOGE', 'currency:XDG', 'payment:dogecoin', 'payment:doge'];
/** --any-spelling: one more clause that matches the key by pattern, without regard to case (slower on the
 *  server, so not the default). Keep in step with DOGE_KEY_PATTERN in src/osm.ts. */
export const ANY_SPELLING = '^(currency|payment)(:crypto|:cryptocurrencies)?:(doge|dogecoin|xdg)$';

/** The documented public instances with global coverage and no key (OSM wiki, Overpass API page). */
export const ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
];
/** dresel.systems splits the world into regions; used with --regional (smaller, faster answers). */
export const REGIONAL = ['api', 'api-na', 'api-ca', 'api-sa', 'api-as', 'api-af', 'api-oc'].map((p) => `https://ovp.dresel.systems/${p}/interpreter`);

export function buildQuery(timeoutSec = 900, anySpelling = false) {
  const sets = DOGE_KEYS.map((k) => `  nwr["${k}"~"^(yes|only)$",i];`).concat(anySpelling ? [`  nwr[~"${ANY_SPELLING}"~"^(yes|only)$",i];`] : []).join('\n');
  // "out tags center": tags plus one coordinate per element (a node's own, the centre of a way or relation).
  // No "meta": contributor names and ids are never downloaded.
  return `[out:json][timeout:${timeoutSec}][maxsize:536870912];\n(\n${sets}\n);\nout tags center qt;`;
}

export function userAgent(contact) {
  return `DogeJS-WhereToSpend/${VERSION} (+https://dogejs.com/map/; ${contact || 'hello@dogejs.com'}; weekly export of Dogecoin-accepting places)`;
}

const BUSY = /rate_limited|too busy|Dispatcher_Client|try again|server is probably too busy|load too high/i;

/** Answer -> parsed JSON, or an Error explaining why it cannot be used. */
export function checkAnswer(status, text) {
  if (status === 429 || status === 503 || status === 504) return Object.assign(new Error(`server busy (HTTP ${status})`), { busy: true });
  if (status !== 200) return Object.assign(new Error(`HTTP ${status}: ${text.slice(0, 200)}`), { busy: BUSY.test(text) || status >= 500 });
  let data;
  try { data = JSON.parse(text); } catch { return Object.assign(new Error('answer is not JSON: ' + text.slice(0, 200)), { busy: BUSY.test(text) }); }
  if (!data || !Array.isArray(data.elements)) return new Error('answer has no "elements" list');
  if (data.remark && /error|timed out|out of memory|runtime/i.test(data.remark)) return Object.assign(new Error('incomplete answer: ' + data.remark), { busy: true });
  return data;
}

export function backoffMs(attempt, retryAfter, rnd = Math.random) {
  const ra = Number(retryAfter);
  if (Number.isFinite(ra) && ra > 0) return Math.min(ra, 3600) * 1000;
  return Math.min(30_000 * 2 ** attempt, 15 * 60_000) + Math.floor(rnd() * 5000);
}

/** One query, tried on each endpoint in turn with back-off. Returns { data, endpoint, attempts }. */
export async function fetchOverpass({ query, endpoints = ENDPOINTS, maxTries = 8, timeoutMs = 16 * 60_000, contact, fetchImpl = fetch, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), log = () => {} }) {
  let lastErr;
  for (let attempt = 0; attempt < maxTries; attempt++) {
    const endpoint = endpoints[attempt % endpoints.length];
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs);
    let res, text = '', retryAfter;
    try {
      log(`try ${attempt + 1}/${maxTries}: ${endpoint}`);
      res = await fetchImpl(endpoint, {
        method: 'POST',
        headers: { 'User-Agent': userAgent(contact), 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
        body: 'data=' + encodeURIComponent(query),
        signal: ctl.signal,
      });
      text = await res.text();
      retryAfter = res.headers.get('retry-after');
    } catch (e) {
      lastErr = Object.assign(new Error(`${endpoint}: ${e?.name === 'AbortError' ? 'no answer within ' + Math.round(timeoutMs / 1000) + ' s' : e?.message || e}`), { busy: true });
    } finally { clearTimeout(timer); }
    if (res) {
      const r = checkAnswer(res.status, text);
      if (!(r instanceof Error)) return { data: r, endpoint, attempts: attempt + 1 };
      lastErr = Object.assign(new Error(`${endpoint}: ${r.message}`), { busy: r.busy });
      if (!r.busy && res.status >= 400 && res.status < 500 && res.status !== 429) throw lastErr; // our query is wrong: stop
    }
    if (attempt + 1 < maxTries) {
      const wait = backoffMs(attempt, retryAfter);
      log(`  ${lastErr.message}; waiting ${Math.round(wait / 1000)} s`);
      await sleep(wait);
    }
  }
  throw lastErr ?? new Error('no endpoint');
}

/** How many elements carry each Dogecoin key (any spelling) set to yes/only: the census for DATA-SOURCES.md. */
export function countKeys(elements) {
  const re = new RegExp(ANY_SPELLING, 'i');
  const out = {};
  for (const k of DOGE_KEYS) out[k] = 0;
  for (const e of elements) for (const [k, v] of Object.entries(e.tags ?? {})) if ((DOGE_KEYS.includes(k) || re.test(k)) && /^(yes|only)$/i.test(String(v).trim())) out[k] = (out[k] ?? 0) + 1;
  return out;
}

/** Elements from several answers, each element once (first answer wins), with the newest database time. */
export function mergeAnswers(answers) {
  const seen = new Set();
  const elements = [];
  let base = '';
  for (const a of answers) {
    const t = a?.osm3s?.timestamp_osm_base ?? '';
    if (t > base) base = t;
    for (const el of a.elements) {
      const k = el.type + '/' + el.id;
      if (!seen.has(k)) { seen.add(k); elements.push(el); }
    }
  }
  const first = answers[0] ?? {};
  return { version: first.version ?? 0.6, generator: first.generator ?? 'Overpass API', osm3s: { timestamp_osm_base: base, copyright: 'The data included in this document is from www.openstreetmap.org. The data is made available under ODbL.' }, elements };
}

function parseArgs(argv) {
  const o = { endpoints: [], out: null, contact: '', regional: false, print: false, min: 50, tries: 8, timeout: 900, any: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--endpoint') o.endpoints.push(argv[++i]);
    else if (a === '--out') o.out = argv[++i];
    else if (a === '--contact') o.contact = argv[++i];
    else if (a === '--regional') o.regional = true;
    else if (a === '--print-query') o.print = true;
    else if (a === '--any-spelling') o.any = true;
    else if (a === '--min') o.min = Number(argv[++i]);
    else if (a === '--tries') o.tries = Number(argv[++i]);
    else if (a === '--timeout') o.timeout = Number(argv[++i]);
    else if (a === '-h' || a === '--help') { console.log('see the comment at the top of this file'); process.exit(0); }
    else throw new Error('unknown option ' + a);
  }
  return o;
}

export async function main(argv = process.argv.slice(2), deps = {}) {
  const o = parseArgs(argv);
  const query = buildQuery(o.timeout, o.any);
  if (o.print) { console.log(query); return null; }
  const here = dirname(fileURLToPath(import.meta.url));
  const out = resolve(o.out ?? resolve(here, '../data/raw/osm.json'));
  const log = deps.log ?? ((m) => console.error(m));
  const common = { query, maxTries: o.tries, timeoutMs: (o.timeout + 60) * 1000, contact: o.contact, log, ...(deps.fetchImpl ? { fetchImpl: deps.fetchImpl } : {}), ...(deps.sleep ? { sleep: deps.sleep } : {}) };
  let data, from;
  if (o.regional) {
    const answers = [];
    for (const ep of (o.endpoints.length ? o.endpoints : REGIONAL)) {
      const r = await fetchOverpass({ ...common, endpoints: [ep] });
      log(`  ${ep}: ${r.data.elements.length} elements`);
      answers.push(r.data);
    }
    data = mergeAnswers(answers); from = 'regional';
  } else {
    const r = await fetchOverpass({ ...common, endpoints: o.endpoints.length ? o.endpoints : ENDPOINTS });
    data = r.data; from = r.endpoint;
  }
  if (data.elements.length < o.min) throw new Error(`only ${data.elements.length} elements (expected at least ${o.min}); not saved. Use --min 0 to save anyway.`);
  data['x-dogejs'] = { fetched: new Date().toISOString(), from, query, tool: 'fetch-osm.mjs ' + VERSION };
  const text = JSON.stringify(data);
  await mkdir(dirname(out), { recursive: true });
  await writeFile(out + '.part', text);
  await rename(out + '.part', out);
  const sha = createHash('sha256').update(text).digest('hex');
  const byKey = countKeys(data.elements);
  log(`saved ${data.elements.length} elements (OSM data as of ${data.osm3s?.timestamp_osm_base || 'unknown'}) to ${out}`);
  log(`by tag: ${JSON.stringify(byKey)}  sha256 ${sha}`);
  return { out, count: data.elements.length, sha };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((e) => { console.error('fetch-osm: ' + (e?.message || e)); process.exit(1); });
}
