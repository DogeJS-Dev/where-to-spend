/* Static pages, one per online category, for search engines and people without JavaScript:
   SITE/map/list-<category>.html. Generated from SITE/map/index.html (its <head> and the generated
   header/footer are kept byte for byte; only <title>, the description, canonical/og:url, the structured
   data and <main> change) and dist/site/online.json. Every value is HTML-escaped. Deterministic. */
import { readFile, writeFile, readdir, unlink } from 'node:fs/promises';
import { resolve } from 'node:path';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nice = (iso) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(iso + 'T12:00:00Z'));
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };

export async function categoryPages({ siteMap, online, labels, origin = 'https://dogejs.com' }) {
  const page = await readFile(resolve(siteMap, 'index.html'), 'utf8');
  const head = page.slice(0, page.indexOf('<main'));
  const tail = page.slice(page.indexOf('</main>') + '</main>'.length)
    .replace(/<script src="(?:vendor\/leaflet[^"]*|map\.js[^"]*)" defer><\/script>\n?/g, '');
  const byCat = new Map();
  for (const s of online.shops) { if (!byCat.has(s.category)) byCat.set(s.category, []); byCat.get(s.category).push(s); }
  const cats = [...byCat.keys()].filter((c) => labels[c]).sort((a, b) => labels[a].localeCompare(labels[b], 'en'));
  const written = [];
  for (const c of cats) {
    const rows = [...byCat.get(c)].sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));
    const label = labels[c];
    const file = `list-${c}.html`;
    const url = `${origin}/map/${file}`;
    const title = `${label} that accept Dogecoin (${rows.length}) | DogeJS`;
    const desc = `${rows.length} ${label.toLowerCase()} whose own website says they take Dogecoin, each with the page where they say so and the date we checked it.`;
    let h = head
      .replace(/<title>[^<]*<\/title>/, `<title>${esc(title)}</title>`)
      .replace(/(<meta name="description" content=")[^"]*"/, `$1${esc(desc)}"`)
      .replace(/(<meta property="og:title" content=")[^"]*"/, `$1${esc(title)}"`)
      .replace(/(<meta property="og:description" content=")[^"]*"/, `$1${esc(desc)}"`)
      .replace(/(<meta name="twitter:title" content=")[^"]*"/, `$1${esc(title)}"`)
      .replace(/(<meta name="twitter:description" content=")[^"]*"/, `$1${esc(desc)}"`)
      .replace(/(<meta property="og:url" content=")[^"]*"/, `$1${url}"`)
      .replace(/(<link rel="canonical" href=")[^"]*"/, `$1${url}"`)
      .replace(/<link rel="stylesheet" href="vendor\/[^"]*">\n/g, '')
      .replace(/<script type="application\/ld\+json">.*<\/script>\n/g, '');
    const ld = { '@context': 'https://schema.org', '@type': 'ItemList', name: `${label} that accept Dogecoin`, url, numberOfItems: rows.length,
      itemListElement: rows.map((s, i) => ({ '@type': 'ListItem', position: i + 1, name: s.name, url: s.url })) };
    const crumbs = { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'DogeJS', item: origin + '/' },
      { '@type': 'ListItem', position: 2, name: 'Where to spend Dogecoin', item: origin + '/map/' },
      { '@type': 'ListItem', position: 3, name: label, item: url }] };
    h = h.replace('</head>', `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>\n<script type="application/ld+json">${JSON.stringify(crumbs).replace(/</g, '\\u003c')}</script>\n</head>`);
    const how = (s) => s.how === 'direct' ? 'Paid straight to the business' : s.processor ? `Through ${esc(s.processor)}` : 'Through a payment service';
    const items = rows.map((s) => `<li class="mp-shop${s.stale ? ' is-stale' : ''}"><div class="mp-shop-h"><div><h3>${esc(s.name)}</h3><p class="mp-shop-k">${esc(host(s.url))}</p></div></div>`
      + `<p class="mp-shop-how">${how(s)}</p>`
      + (s.stale ? `<p class="mp-shop-stale">Not confirmed at the last check (${esc(nice(s.stale))}). Ask before you pay.</p>` : '')
      + `<p class="mp-shop-src">Checked ${esc(nice(s.checked))}: <a href="${esc(s.evidence)}" rel="noopener nofollow">where they say so</a></p>`
      + `<div class="mp-shop-act"><a class="u-btn sm" href="${esc(s.url)}" rel="noopener nofollow">Visit site</a></div></li>`).join('\n');
    const others = cats.filter((x) => x !== c).map((x) => `<a class="mp-chip" href="list-${x}.html">${esc(labels[x])} <span class="mp-chip-n">${byCat.get(x).length}</span></a>`).join('\n');
    const main = `<main id="top" class="ui mp-page">
<section class="mp-hero" aria-labelledby="h-top"><div class="u-wrap">
<p class="u-crumbs"><a href="../">DogeJS</a> / <a href="./">Where to spend</a> / ${esc(label)}</p>
<h1 id="h-top">${esc(label)} that accept Dogecoin</h1>
<p class="pr-promise">${rows.length} ${esc(label.toLowerCase())} whose own website says they take Dogecoin. Each links to the page where they say so, with the date we read it.</p>
</div></section>
<section class="mp-appsec" aria-label="${esc(label)}"><div class="u-wrap">
<p><a class="u-btn" href="./#online&amp;cat=${esc(c)}">Open the full list with search and filters</a></p>
<div class="mp-shopbox"><div class="mp-shophead"><p class="mp-count">${rows.length} ${esc(label.toLowerCase())}</p><p class="mp-honest">Only businesses whose own website says they take Dogecoin. Many more do: this list grows as we check them.</p></div>
<ul class="mp-shops">
${items}
</ul></div>
<h2 class="mp-other-h">Other kinds</h2>
<div class="mp-chips">
${others}
</div>
<p class="mp-small">Free to reuse: <a href="online.json">online.json</a> and <a href="online.csv">online.csv</a> (CC0). Know one that is missing? <a href="./#add">Add it</a>.</p>
</div></section>
</main>`;
    await writeFile(resolve(siteMap, file), h + main + tail);
    written.push(file);
  }
  // remove pages for categories that have become empty
  for (const f of await readdir(siteMap)) if (/^list-[a-z]+\.html$/.test(f) && !written.includes(f)) await unlink(resolve(siteMap, f));
  return written;
}
