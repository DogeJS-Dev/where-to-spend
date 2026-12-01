import { describe, expect, it } from 'vitest';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { backoffMs, buildQuery, checkAnswer, fetchOverpass, main, mergeAnswers, userAgent, ENDPOINTS } from '../scripts/fetch-osm.mjs';

// A recorded-shape fixture: the Overpass JSON format (https://wiki.openstreetmap.org/wiki/Overpass_API/Overpass_QL#JSON)
const fixture = (n = 60) => JSON.stringify({
  version: 0.6, generator: 'Overpass API 0.7.62.4', osm3s: { timestamp_osm_base: '2026-12-01T08:00:00Z', copyright: 'ODbL' },
  elements: Array.from({ length: n }, (_, i) => i % 2
    ? { type: 'node', id: i + 1, lat: 40 + i / 100, lon: -3, tags: { name: 'Shop ' + i, shop: 'books', 'currency:DOGE': 'yes' } }
    : { type: 'way', id: i + 1, center: { lat: 41, lon: 2 + i / 100 }, tags: { name: 'Café ' + i, amenity: 'cafe', 'payment:dogecoin': 'yes' } }),
});

describe('fetch-osm', () => {
  it('query: all four keys, tags and centre only, long timeout', () => {
    const q = buildQuery(900);
    for (const k of ["currency:DOGE", "currency:XDG", "payment:dogecoin", "payment:doge"]) expect(q).toContain(`nwr["${k}"~"^(yes|only)$",i]`);
    expect(q).toContain('[timeout:900]');
    expect(q).toContain('out tags center');
    expect(q).not.toContain('meta');
    expect(userAgent()).toMatch(/^DogeJS-WhereToSpend\/0\.2\.0 \(\+https:\/\/dogejs\.com\/map\/;/);
    expect(ENDPOINTS[0]).toBe('https://overpass-api.de/api/interpreter');
  });
  it('answers: busy, broken, incomplete, fine', () => {
    expect(checkAnswer(429, '').busy).toBe(true);
    expect(checkAnswer(504, 'Gateway Timeout').busy).toBe(true);
    expect(checkAnswer(200, '<html>The server is probably too busy</html>').busy).toBe(true);
    expect(checkAnswer(200, JSON.stringify({ elements: [], remark: 'runtime error: Query timed out in "query" at line 3' }))).toBeInstanceOf(Error);
    expect(checkAnswer(400, 'parse error')).toBeInstanceOf(Error);
    expect(checkAnswer(200, fixture(2)).elements).toHaveLength(2);
  });
  it('back-off doubles, caps at 15 minutes, honours Retry-After', () => {
    const r = () => 0;
    expect([0, 1, 2, 3, 10].map((a) => backoffMs(a, null, r))).toEqual([30000, 60000, 120000, 240000, 900000]);
    expect(backoffMs(0, '7', r)).toBe(7000);
  });
  it('retries a busy server, moves to the mirror, sends a real User-Agent and a POST body', async () => {
    const calls: { url: string; ua: string; body: string }[] = [];
    const waits: number[] = [];
    const answers = [new Response('rate_limited', { status: 429, headers: { 'retry-after': '2' } }), new Response('', { status: 504 }), new Response(fixture(), { status: 200 })];
    const fakeFetch = (async (url: string, init: RequestInit) => { calls.push({ url, ua: (init.headers as Record<string, string>)['User-Agent']!, body: String(init.body) }); return answers.shift()!; }) as unknown as typeof fetch;
    const r = await fetchOverpass({ query: buildQuery(), endpoints: ['https://a.example/api/interpreter', 'https://b.example/api/interpreter'], fetchImpl: fakeFetch, sleep: async (ms) => { waits.push(ms); }, contact: 'ops@example.com' });
    expect(r.attempts).toBe(3);
    expect(calls.map((c) => c.url)).toEqual(['https://a.example/api/interpreter', 'https://b.example/api/interpreter', 'https://a.example/api/interpreter']);
    expect(calls[0]!.ua).toContain('ops@example.com');
    expect(calls[0]!.body.startsWith('data=')).toBe(true);
    expect(decodeURIComponent(calls[0]!.body.slice(5))).toBe(buildQuery());
    expect(waits[0]).toBe(2000);
    expect(waits[1]).toBeGreaterThanOrEqual(60000);
  });
  it('gives up after maxTries, and stops at once on a query error', async () => {
    const busy = (async () => new Response('', { status: 503 })) as unknown as typeof fetch;
    await expect(fetchOverpass({ query: 'x', endpoints: ['https://a.example'], maxTries: 3, fetchImpl: busy, sleep: async () => {} })).rejects.toThrow(/busy/);
    let n = 0;
    const bad = (async () => { n++; return new Response('Error: line 1: parse error', { status: 400 }); }) as unknown as typeof fetch;
    await expect(fetchOverpass({ query: 'x', endpoints: ['https://a.example'], maxTries: 5, fetchImpl: bad, sleep: async () => {} })).rejects.toThrow(/400/);
    expect(n).toBe(1);
  });
  it('merges regional answers once per element, newest database time', () => {
    const a = JSON.parse(fixture(3)); const b = JSON.parse(fixture(5)); b.osm3s.timestamp_osm_base = '2026-12-01T09:00:00Z';
    const m = mergeAnswers([a, b]);
    expect(m.elements).toHaveLength(5);
    expect(m.osm3s.timestamp_osm_base).toBe('2026-12-01T09:00:00Z');
  });
  it('end to end against a local stand-in server: writes the raw file, refuses a suspiciously small answer', async () => {
    let hits = 0; let ua = '';
    const srv = createServer((req, res) => {
      hits++; ua = String(req.headers['user-agent']);
      if (hits === 1) { res.writeHead(429, { 'retry-after': '1' }); res.end('rate_limited'); return; }
      res.writeHead(200, { 'content-type': 'application/json' }); res.end(req.url === '/small' ? fixture(3) : fixture());
    });
    await new Promise<void>((r) => srv.listen(9339, '127.0.0.1', () => r()));
    try {
      const dir = mkdtempSync(join(tmpdir(), 'osm-'));
      const out = join(dir, 'osm.json');
      const r = await main(['--endpoint', 'http://127.0.0.1:9339/api/interpreter', '--out', out, '--contact', 'ops@example.com'], { sleep: async () => {}, log: () => {} });
      expect(r!.count).toBe(60);
      const saved = JSON.parse(readFileSync(out, 'utf8'));
      expect(saved.elements).toHaveLength(60);
      expect(saved['x-dogejs'].from).toBe('http://127.0.0.1:9339/api/interpreter');
      expect(ua).toMatch(/DogeJS-WhereToSpend/);
      await expect(main(['--endpoint', 'http://127.0.0.1:9339/small', '--out', join(dir, 'small.json'), '--tries', '1'], { sleep: async () => {}, log: () => {} })).rejects.toThrow(/only 3 elements/);
    } finally { srv.close(); }
  });
});
