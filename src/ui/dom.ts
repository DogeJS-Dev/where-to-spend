/* A tiny element builder. Text is always added as text nodes (never parsed as HTML), and only http(s)
   and tel: links are allowed, so names or addresses from OpenStreetMap cannot inject markup or scripts. */
type Child = Node | string | number | null | undefined | false;
type Attrs = Record<string, string | number | boolean | null | undefined | EventListener>;

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...kids: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') { el.addEventListener(k.slice(2).toLowerCase(), v); continue; }
    if (k === 'href' && !safeHref(String(v))) continue;
    if (k === 'class') el.className = String(v);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of kids) if (c != null && c !== false) el.append(typeof c === 'number' ? String(c) : c);
  return el;
}

export function safeHref(v: string): boolean {
  return /^(https?:\/\/|tel:\+?[0-9 ().\-/]+$|#|\.\.?\/|mailto:)/i.test(v);
}

const SVGNS = 'http://www.w3.org/2000/svg';
/** Line icons on a 24 grid (paths are ours, not user data). */
export function icon(paths: readonly string[], cls = 'mp-ic'): SVGSVGElement {
  const s = document.createElementNS(SVGNS, 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('aria-hidden', 'true');
  s.setAttribute('class', cls);
  for (const d of paths) {
    const p = document.createElementNS(SVGNS, 'path');
    p.setAttribute('d', d);
    s.append(p);
  }
  return s;
}

export const ICONS = {
  food: ['M7 3v8a2 2 0 0 0 2 2v8', 'M11 3v8a2 2 0 0 1-2 2', 'M9 3v6', 'M17 21V3c-2 1-3 4-3 7h3'],
  shop: ['M5 8h14l-1 12H6z', 'M9 8V6a3 3 0 0 1 6 0v2'],
  stay: ['M3 18V7', 'M3 14h18v4', 'M21 14v-2a3 3 0 0 0-3-3h-7v5', 'M7 11.5a1.5 1.5 0 1 0 0-.01'],
  service: ['M14.7 6.3a4 4 0 0 0-5.4 5.2L3 17.8V21h3.2l6.3-6.3a4 4 0 0 0 5.2-5.4l-2.5 2.5-2.3-.7-.7-2.3z'],
  atm: ['M3 6h18v8H3z', 'M7 14v4h10v-4', 'M12 8.5v3', 'M10.5 10h3'],
  other: ['M12 21s-6-5.3-6-10a6 6 0 0 1 12 0c0 4.7-6 10-6 10z', 'M12 11.01V11'],
  shopping: ['M5 8h14l-1 12H6z', 'M9 8V6a3 3 0 0 1 6 0v2'],
  jewellery: ['M6 4h12l3 5-9 11L3 9z', 'M3 9h18', 'M9 4l3 5 3-5', 'M12 9v11'],
  metals: ['M3 18l2-5h6l2 5z', 'M11 18l2-5h6l2 5z', 'M7 13l2-5h6l2 5'],
  giftcards: ['M4 10h16v10H4z', 'M3 7h18v3H3z', 'M12 7v13', 'M12 7c-1.5-3-5-3-5-1s3 1 5 1c2 0 5 1 5-1s-3.5-2-5 1'],
  travel: ['M10.5 13.5L3 11l1.5-1.5 7.5 1L16 6.5a1.8 1.8 0 0 1 2.5 2.5L14.5 13l1 7.5L14 22l-2.5-7.5', 'M6 17l2 1 1 2'],
  internet: ['M4 4h16v6H4z', 'M4 14h16v6H4z', 'M8 7h.01', 'M8 17h.01'],
  privacy: ['M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z', 'M9 12l2 2 4-4'],
  games: ['M6 9h12a3 3 0 0 1 3 3l-1 5a2 2 0 0 1-3.5 1L15 16H9l-1.5 2a2 2 0 0 1-3.5-1l-1-5a3 3 0 0 1 3-3z', 'M8 11v3', 'M6.5 12.5h3', 'M16 12h.01', 'M18 13.5h.01'],
  charity: ['M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z'],
  electronics: ['M4 5h16v11H4z', 'M2 19h20', 'M10 16v3', 'M14 16v3'],
  clothing: ['M8 4l4 2 4-2 4 4-3 3v9H7v-9L4 8z'],
  tickets: ['M3 8a2 2 0 0 0 0 4v4h18v-4a2 2 0 0 1 0-4V4H3z', 'M14 4v2', 'M14 10v2', 'M14 16v0'],
  software: ['M4 4h16v16H4z', 'M8 10l-2 2 2 2', 'M16 10l2 2-2 2', 'M13 9l-2 6'],
  health: ['M10 3h4v7h7v4h-7v7h-4v-7H3v-4h7z'],
  home: ['M3 11l9-7 9 7', 'M5 10v10h14V10', 'M10 20v-6h4v6'],
  vehicles: ['M5 16h14v-4l-2-5H7l-2 5z', 'M5 12h14', 'M7.5 19a1.5 1.5 0 1 0 0-.01', 'M16.5 19a1.5 1.5 0 1 0 0-.01'],
  services: ['M14.7 6.3a4 4 0 0 0-5.4 5.2L3 17.8V21h3.2l6.3-6.3a4 4 0 0 0 5.2-5.4l-2.5 2.5-2.3-.7-.7-2.3z'],
  education: ['M2 9l10-5 10 5-10 5z', 'M6 11v5c3 2 9 2 12 0v-5', 'M22 9v6'],
  community: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', 'M10 7.5h2.5a4.5 4.5 0 0 1 0 9H10z', 'M8.5 12h4'],
  all: ['M4 6h16', 'M4 12h16', 'M4 18h16'],
  link: ['M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1', 'M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1'],
  cards: ['M4 4h7v7H4z', 'M13 4h7v7h-7z', 'M4 13h7v7H4z', 'M13 13h7v7h-7z'],
  rows: ['M4 5h16', 'M4 10h16', 'M4 15h16', 'M4 20h16'],
  spark: ['M12 3v4', 'M12 17v4', 'M3 12h4', 'M17 12h4', 'M6 6l2.5 2.5', 'M15.5 15.5L18 18', 'M6 18l2.5-2.5', 'M15.5 8.5L18 6'],
  warn: ['M12 3l10 18H2z', 'M12 10v5', 'M12 18h.01'],
  pin: ['M12 21s-6-5.3-6-10a6 6 0 0 1 12 0c0 4.7-6 10-6 10z', 'M12 11a2 2 0 1 0 0-.01'],
  locate: ['M12 3v3', 'M12 18v3', 'M3 12h3', 'M18 12h3', 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z'],
  search: ['M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14z', 'M20 20l-4-4'],
  close: ['M6 6l12 12', 'M18 6L6 18'],
  out: ['M14 4h6v6', 'M20 4l-9 9', 'M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5'],
  clock: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', 'M12 7v5l3 2'],
  phone: ['M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z'],
  globe: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', 'M3 12h18', 'M12 3c2.5 2.5 3.5 5.5 3.5 9s-1 6.5-3.5 9c-2.5-2.5-3.5-5.5-3.5-9s1-6.5 3.5-9z'],
  route: ['M6 19a2 2 0 1 0 0-.01', 'M18 5a2 2 0 1 0 0-.01', 'M8 19h7a3.5 3.5 0 0 0 0-7H9a3.5 3.5 0 0 1 0-7h7'],
  flag: ['M5 21V4', 'M5 4h11l-2 4 2 4H5'],
  check: ['M5 12.5l4.5 4.5L19 7'],
} as const;
