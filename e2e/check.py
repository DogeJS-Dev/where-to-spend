"""Browser checks for /map/ (Chrome via Playwright).

  python3 tools/strict_server.py ../website/site 9332 &
  python3 packages/map/e2e/check.py 9332 [SHOT_DIR]

Covers: 320/390/820/1360 with touch below 1000, no sideways scroll, no console errors with every
third-party request blocked (tiles, fonts), keyboard use of the tabs, list and card, Street map on with
the tile server blocked (falls back to the outline with a note), the Content-Security-Policy, the add form,
and speed with 10,000 synthetic places (served in place of places.json).
0.2.0: the first tab follows the visitor's language region, online filters/sort/layout and the address
fragment, copy link, recently added, numbers, the static list pages, and 10,000 synthetic online shops."""
import sys, json, time, random
from playwright.sync_api import sync_playwright

PORT = sys.argv[1]
SHOTS = sys.argv[2] if len(sys.argv) > 2 else None
URL = f'http://127.0.0.1:{PORT}/map/'
MAP = URL + '#places'
results = []

def ok(name, cond, extra=''):
    results.append((name, bool(cond), extra))
    print(('PASS ' if cond else 'FAIL ') + name + (('  ' + str(extra)) if extra else ''))

def ctx(b, w, h=900, **kw):
    touch = w < 1000
    c = b.new_context(viewport={'width': w, 'height': h}, has_touch=touch, is_mobile=w < 500, **kw)
    return c

def watch(pg):
    errs = []
    pg.on('console', lambda m: errs.append(m.text[:200]) if m.type == 'error' else None)
    pg.on('pageerror', lambda e: errs.append('pageerror ' + str(e)[:200]))
    return errs

def block_third_party(c, seen):
    def route(r):
        u = r.request.url
        if u.startswith(f'http://127.0.0.1:{PORT}/'):
            return r.continue_()
        seen.append(u)
        return r.abort()
    c.route('**/*', route)

with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome')

    # 1. every size, all third parties blocked
    for w in (320, 390, 820, 1360):
        c = ctx(b, w); seen = []; block_third_party(c, seen)
        pg = c.new_page(); errs = watch(pg)
        pg.goto(MAP, wait_until='networkidle'); pg.wait_for_timeout(900)
        # font requests are blocked deliberately in this check; Chrome logs those as network errors, not script errors
        js_errs = [e for e in errs if 'fonts.g' not in e and 'Failed to load resource' not in e]
        ok(f'{w}: no script errors with third parties blocked', not js_errs, js_errs[:3])
        ok(f'{w}: only fonts were asked of anyone else (no tiles by default)', all('fonts.g' in u for u in seen), [u for u in seen if 'fonts.g' not in u][:3])
        sw = pg.evaluate('document.documentElement.scrollWidth')
        ok(f'{w}: no sideways scroll', sw <= w, sw)
        n = pg.locator('.mp-item').count()
        ok(f'{w}: list shows places', n > 0, n)
        ok(f'{w}: map drew dots', pg.locator('.mp-pin, .mp-cluster').count() > 0)
        small = pg.evaluate("""[...document.querySelectorAll('#mp-app button, #mp-app a.u-btn, .mp-card-dir a, #mp-app input[type=search], .mp-add input[type=text], .mp-add input[type=url], .mp-add select, .mp-opt, .leaflet-bar a')].filter(e=>e.offsetParent).map(e=>[e.className||e.tagName, Math.round(e.getBoundingClientRect().height)]).filter(([c,h])=>h<32)""")
        # inline text links (credits, "where they say so") are text, not controls
        ok(f'{w}: controls at least 32 px tall', not small, small[:4])
        if w < 1000:
            pg.locator('.mp-item').first.tap(); pg.wait_for_timeout(700)
            ok(f'{w}: tapping a place opens its card', pg.locator('.mp-card:not([hidden])').count() == 1)
            vis = pg.evaluate("(()=>{const r=document.querySelector('.mp-card').getBoundingClientRect();return r.width>0&&r.right<=innerWidth+1})()")
            ok(f'{w}: card fits the screen', vis)
        if SHOTS: pg.screenshot(path=f'{SHOTS}/check-{w}.png')
        c.close()

    # 2. keyboard only
    c = ctx(b, 1360); pg = c.new_page(); errs = watch(pg)
    pg.goto(MAP, wait_until='networkidle'); pg.wait_for_timeout(600)
    pg.focus('#mp-tab-places'); pg.keyboard.press('ArrowRight')
    ok('keyboard: arrow moves to Online shops', pg.evaluate('document.activeElement.id') == 'mp-tab-online' and pg.is_visible('#mp-panel-online'))
    pg.keyboard.press('ArrowLeft')
    pg.focus('#mp-q'); pg.keyboard.type('granada'); pg.keyboard.press('Enter'); pg.wait_for_timeout(800)
    ok('keyboard: search finds the Granada shops', pg.locator('.mp-item').count() == 2, pg.inner_text('.mp-count'))
    pg.locator('.mp-item').first.focus(); pg.keyboard.press('Enter'); pg.wait_for_timeout(800)
    ok('keyboard: Enter opens the card and focuses its title', pg.evaluate('document.activeElement.id') == 'mp-card-h')
    pg.keyboard.press('Tab')
    ok('keyboard: Tab moves into the card', pg.evaluate("document.activeElement.closest('.mp-card')!==null"))
    pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
    ok('keyboard: Escape closes the card and returns to the list', pg.evaluate("document.activeElement.classList.contains('mp-item')") and pg.locator('.mp-card[hidden]').count() == 1)
    focusables = pg.evaluate("[...document.querySelectorAll('.leaflet-marker-icon')].filter(e=>e.tabIndex>=0).length")
    ok('keyboard: map dots are not thousands of tab stops', focusables == 0, focusables)
    ok('keyboard: no script errors', not [e for e in errs if 'fonts' not in e], errs[:3])
    c.close()

    # 3. street map on, tile server blocked: falls back with a calm note; attribution always visible
    c = ctx(b, 1360); seen = []
    c.route('https://tile.openstreetmap.org/**', lambda r: (seen.append(r.request.url), r.abort()))
    pg = c.new_page(); errs = watch(pg)
    pg.goto(MAP, wait_until='networkidle'); pg.wait_for_timeout(500)
    ok('attribution "© OpenStreetMap contributors" is on the map', 'OpenStreetMap contributors' in pg.inner_text('.leaflet-control-attribution'))
    pg.click('.mp-streets label'); pg.wait_for_timeout(2500)
    ok('street map asked the tile server only after the switch', len(seen) > 0, len(seen))
    ok('blocked tiles: falls back to the outline and says so', pg.is_visible('.mp-mapnote') and not pg.is_checked('#mp-streets'), pg.inner_text('.mp-mapnote') if pg.is_visible('.mp-mapnote') else '')
    csp = [e for e in errs if 'Content Security Policy' in e]
    ok('no Content-Security-Policy violations', not csp, csp[:2])
    c.close()

    # 3b. tiles allowed (served by a stand-in): the switch sticks after reload, the referer is sent
    c = ctx(b, 1360); refs = []
    png = bytes.fromhex('89504e470d0a1a0a0000000d4948445200000001000000010806000000'
                        '1f15c4890000000d49444154789c6360f8cf000000030101007a5a3d6a0000000049454e44ae426082')
    def tile(r):
        refs.append(r.request.headers.get('referer', ''))
        r.fulfill(status=200, body=png, headers={'content-type': 'image/png', 'cache-control': 'max-age=604800'})
    c.route('https://tile.openstreetmap.org/**', tile)
    pg = c.new_page(); errs = watch(pg)
    pg.goto(MAP, wait_until='networkidle'); pg.click('.mp-streets label'); pg.wait_for_timeout(1200)
    pg.reload(wait_until='networkidle'); pg.wait_for_timeout(1200)
    ok('street map choice is remembered', pg.is_checked('#mp-streets'))
    ok('tile requests carry a Referer', refs and all(r.startswith(f'http://127.0.0.1:{PORT}/') for r in refs), refs[:1])
    ok('street map: no script errors', not [e for e in errs if 'fonts' not in e], errs[:3])
    c.close()

    # 4. add form opens GitHub with text, sends nothing
    c = ctx(b, 1360); pg = c.new_page(); posts = []
    pg.on('request', lambda r: posts.append(r.url) if r.method != 'GET' else None)
    pg.goto(URL + '#add', wait_until='networkidle')
    pg.check('#mp-add-kind-online'); pg.fill('#mp-add-name', 'Good Shop'); pg.fill('#mp-add-website', 'https://good.example'); pg.fill('#mp-add-evidence', 'https://good.example/doge')
    href = pg.get_attribute('#mp-add-open', 'href')
    ok('add form builds a GitHub issue link', href.startswith('https://github.com/DogeJS-Dev/where-to-spend/issues/new?'), href[:80])
    ok('add form posts nothing', not posts, posts)
    c.close()

    # 5. speed: 10,000 places
    random.seed(7)
    big = {'format': 'dogejs-where-to-spend-places', 'version': 1, 'dataAsOf': '2026-12-01T00:00:00Z', 'licence': {}, 'sources': [], 'counts': {}, 'places': []}
    cats = ['food', 'shop', 'stay', 'service', 'atm', 'other']
    for i in range(10000):
        lat = random.uniform(-45, 65); lon = random.uniform(-125, 145)
        big['places'].append({'id': f'osm:node/{i+1}', 'name': f'Place {i+1}', 'category': cats[i % 6], 'kind': 'cafe', 'lat': round(lat, 5), 'lon': round(lon, 5), 'city': 'Town', 'country': 'Somewhere', 'tag': 'currency:DOGE', 'osm': {'type': 'node', 'id': i + 1}})
    body = json.dumps(big)
    for w, cpu in ((1360, 1), (390, 4)):
        c = ctx(b, w); c.route('**/map/places.json*', lambda r: r.fulfill(status=200, body=body, headers={'content-type': 'application/json'}))
        pg = c.new_page(); errs = watch(pg)
        cdp = c.new_cdp_session(pg); cdp.send('Emulation.setCPUThrottlingRate', {'rate': cpu})
        t0 = time.time(); pg.goto(MAP, wait_until='load')
        pg.wait_for_function("document.querySelectorAll('.mp-item').length>0 && /\\d/.test(document.querySelector('.mp-count').textContent)", timeout=60000)
        t1 = time.time() - t0
        pg.wait_for_timeout(2500)
        t2 = pg.evaluate("""(async()=>{const q=document.querySelector('#mp-q');const t=performance.now();q.value='place 77';q.dispatchEvent(new Event('input'));await new Promise(r=>setTimeout(r,160));await new Promise(r=>requestAnimationFrame(()=>r()));return performance.now()-t-160})()""")
        t3 = pg.evaluate("""(async()=>{const t=performance.now();const b=[...document.querySelectorAll('#mp-panel-places .mp-chip')][2];b.click();await new Promise(r=>requestAnimationFrame(()=>r()));return performance.now()-t})()""")
        ok(f'10,000 places at {w} (CPU x{cpu}): list ready in {t1:.2f} s, search {t2:.0f} ms, chip {t3:.0f} ms', t1 < 8 and t2 < 800 and t3 < 1500)
        ok(f'10,000 places at {w}: no errors', not [e for e in errs if 'fonts' not in e], errs[:2])
        c.close()

    # 6. online tab at every size: first visit, filters, layout, address, copy link, numbers (third parties blocked)
    for w in (320, 390, 820, 1360):
        c = ctx(b, w, locale='en-US'); seen = []; block_third_party(c, seen)
        c.grant_permissions(['clipboard-read', 'clipboard-write'], origin=f'http://127.0.0.1:{PORT}')
        pg = c.new_page(); errs = watch(pg)
        pg.goto(URL, wait_until='networkidle'); pg.wait_for_timeout(700)
        ok(f'{w}: first visit (en-US: three places in the whole country) opens on Online shops', pg.is_visible('#mp-panel-online') and not pg.is_visible('#mp-panel-places'))
        n0 = pg.locator('.mp-shop').count()
        ok(f'{w}: online list shows its first page', 0 < n0 <= 48, n0)
        tap = (lambda sel: pg.locator(sel).first.tap()) if w < 1000 else (lambda sel: pg.locator(sel).first.click())
        tap('#mp-panel-online .mp-chip:has-text("Charities")'); pg.wait_for_timeout(250)
        tap('.mp-seg-b:has-text("Payment service")'); pg.wait_for_timeout(250)
        tap('.mp-viewsw .mp-seg-b >> nth=1'); pg.wait_for_timeout(250)
        h = pg.evaluate('location.hash')
        ok(f'{w}: kind, how and layout go into the address', h == '#online&cat=charity&how=processor&view=list', h)
        ok(f'{w}: compact layout', pg.locator('.mp-shops.is-list').count() == 1 and pg.locator('.mp-shop').count() > 0)
        sw = pg.evaluate('document.documentElement.scrollWidth')
        ok(f'{w}: online tab, no sideways scroll', sw <= w, sw)
        small = pg.evaluate("""[...document.querySelectorAll('#mp-panel-online button:not(.mp-textbtn), #mp-panel-online select, #mp-panel-online a.u-btn')].filter(e=>e.offsetParent).map(e=>[e.className, Math.round(e.getBoundingClientRect().height)]).filter(([c,h])=>h<36)""")
        ok(f'{w}: online controls at least 36 px tall', not small, small[:4])
        pg.goto(URL + '#online&cat=education&sort=checked', wait_until='networkidle'); pg.wait_for_timeout(500)
        ok(f'{w}: a shared link restores the view', pg.locator('#mp-panel-online .mp-chip[aria-pressed=true]').inner_text().startswith('Schools') and pg.input_value('#mp-sort') == 'checked')
        pg.fill('#mp-oq', 'zzzqqq'); pg.wait_for_timeout(400)
        ok(f'{w}: nothing found offers a way out', pg.is_visible('.mp-empty') and pg.locator('.mp-empty .mp-textbtn').count() == 1)
        tap('.mp-empty .mp-textbtn'); pg.wait_for_timeout(300)
        ok(f'{w}: "show everything" clears the filters', pg.evaluate('location.hash') == '#online&sort=checked' and pg.locator('.mp-shop').count() > 10, pg.evaluate('location.hash'))
        tap('.mp-recent-i'); pg.wait_for_timeout(700)
        ok(f'{w}: a recently added shop opens in the list', pg.locator('.mp-shop.is-on').count() == 1 and pg.evaluate('location.hash').startswith('#s='))
        pg.locator('.mp-shop.is-on .mp-copy').first.click(); pg.wait_for_timeout(300)
        clip = pg.evaluate('navigator.clipboard.readText()')
        ok(f'{w}: copy link puts the shop\'s link on the clipboard', clip.startswith('https://dogejs.com/map/#s='), clip)
        ok(f'{w}: numbers are shown', 'online shops and services' in pg.inner_text('#mp-numbers'))
        js_errs = [e for e in errs if 'fonts.g' not in e and 'Failed to load resource' not in e]
        ok(f'{w}: online tab, no script errors', not js_errs, js_errs[:3])
        ok(f'{w}: online tab asked nobody else (fonts aside)', all('fonts.g' in u for u in seen), [u for u in seen if 'fonts.g' not in u][:3])
        if SHOTS: pg.screenshot(path=f'{SHOTS}/online-{w}.png')
        c.close()

    # 7. a visitor whose language region has places opens on the map
    real = json.loads(open(sys.argv[3] if len(sys.argv) > 3 else '../website/site/map/places.json').read())
    es = [p for p in real['places'] if p.get('cc') == 'ES' and p['category'] != 'atm']
    extra = dict(real); extra['places'] = real['places'] + [dict(es[0], id='osm:node/999999999%d' % i, name='Test shop %d' % i, lat=es[0]['lat'] + 0.01 * (i + 1), osm={'type': 'node', 'id': 999999999 * 10 + i}) for i in range(10)]
    c = ctx(b, 1360, locale='es-ES'); c.route('**/map/places.json*', lambda r: r.fulfill(status=200, body=json.dumps(extra), headers={'content-type': 'application/json'}))
    pg = c.new_page()
    pg.goto(URL, wait_until='networkidle'); pg.wait_for_timeout(700)
    ok('first visit (es-ES, twelve places in Spain) opens on the map', pg.is_visible('#mp-panel-places'))
    pg.select_option('#mp-country', 'ES'); pg.wait_for_timeout(500)
    ok('country filter lists that country and says so', 'Spain' in pg.inner_text('#mp-panel-places .mp-count') and pg.evaluate('location.hash') == '#places&country=ES', pg.inner_text('#mp-panel-places .mp-count'))
    c.close()

    # 8. static list pages: no errors, nothing from anyone else, canonical link
    for f in ('list-charity.html', 'list-internet.html'):
        for w in (390, 1360):
            c = ctx(b, w); seen = []; block_third_party(c, seen); pg = c.new_page(); errs = watch(pg)
            pg.goto(URL + f, wait_until='networkidle'); pg.wait_for_timeout(300)
            sw = pg.evaluate('document.documentElement.scrollWidth')
            canon = pg.get_attribute('link[rel=canonical]', 'href')
            ok(f'{f} at {w}: lists shops, canonical, no sideways scroll, no errors', pg.locator('.mp-shop').count() > 0 and canon == 'https://dogejs.com/map/' + f and sw <= w and not [e for e in errs if 'fonts.g' not in e and 'Failed to load resource' not in e], (canon, sw, errs[:2]))
            c.close()

    # 9. speed: 10,000 online shops
    big = {'format': 'dogejs-where-to-spend-online', 'version': 1, 'shops': []}
    ocats = ['internet', 'charity', 'metals', 'privacy', 'giftcards', 'shopping', 'travel', 'education']
    for i in range(10000):
        big['shops'].append({'id': f'web:s{i}.example', 'name': f'Shop {i}', 'category': ocats[i % 8], 'url': f'https://s{i}.example/', 'how': 'direct' if i % 3 == 0 else 'processor', 'evidence': f'https://s{i}.example/pay', 'checked': '2026-11-%02d' % (1 + i % 28), 'added': '2026-12-01'})
    obody = json.dumps(big)
    for w, cpu in ((1360, 1), (390, 4)):
        c = ctx(b, w); c.route('**/map/online.json*', lambda r: r.fulfill(status=200, body=obody, headers={'content-type': 'application/json'}))
        pg = c.new_page(); errs = watch(pg)
        cdp = c.new_cdp_session(pg); cdp.send('Emulation.setCPUThrottlingRate', {'rate': cpu})
        t0 = time.time(); pg.goto(URL + '#online', wait_until='load')
        pg.wait_for_function("document.querySelectorAll('.mp-shop').length>0", timeout=60000)
        t1 = time.time() - t0
        pg.wait_for_timeout(1500)
        t2 = pg.evaluate("""(async()=>{const q=document.querySelector('#mp-oq');const t=performance.now();q.value='shop 77';q.dispatchEvent(new Event('input'));await new Promise(r=>setTimeout(r,160));await new Promise(r=>requestAnimationFrame(()=>r()));return performance.now()-t-160})()""")
        t3 = pg.evaluate("""(async()=>{const t=performance.now();[...document.querySelectorAll('.mp-seg-b')][1].click();await new Promise(r=>requestAnimationFrame(()=>r()));return performance.now()-t})()""")
        t4 = pg.evaluate("""(async()=>{const s=document.querySelector('#mp-sort');const t=performance.now();s.value='checked';s.dispatchEvent(new Event('change'));await new Promise(r=>requestAnimationFrame(()=>r()));return performance.now()-t})()""")
        ok(f'10,000 online shops at {w} (CPU x{cpu}): list ready in {t1:.2f} s, search {t2:.0f} ms, filter {t3:.0f} ms, sort {t4:.0f} ms', t1 < 8 and t2 < 800 and t3 < 800 and t4 < 800)
        ok(f'10,000 online shops at {w}: no errors', not [e for e in errs if 'fonts' not in e], errs[:2])
        c.close()

    # 10. the real data: time to first list
    for w, cpu in ((1360, 1), (390, 4)):
        c = ctx(b, w); pg = c.new_page()
        cdp = c.new_cdp_session(pg); cdp.send('Emulation.setCPUThrottlingRate', {'rate': cpu})
        t0 = time.time(); pg.goto(URL, wait_until='load')
        pg.wait_for_function("document.querySelectorAll('.mp-shop').length>0 && document.querySelectorAll('.mp-item').length>0", timeout=60000)
        ok(f'real data at {w} (CPU x{cpu}): both lists ready in {time.time() - t0:.2f} s', time.time() - t0 < 6)
        c.close()
    b.close()

bad = [r for r in results if not r[1]]
print(f'{len(results) - len(bad)}/{len(results)} passed')
sys.exit(1 if bad else 0)
