/* The page's address fragment, so a filtered view can be shared or bookmarked. Nothing here is sent to a
   server (a fragment never is). Forms:
     #online&cat=charity&how=processor&q=gold&sort=checked&view=list
     #places&cat=shop&country=CZ&q=cafe
     #p=node/123          one place (card open)
     #s=bitrefill.com     one online shop (scrolled to and highlighted)
   "#online" and "#places" alone still work (0.1.0 links). Unknown keys are ignored. */
export type Tab = 'places' | 'online';
export type Sort = 'az' | 'checked' | 'added';
export type View = 'cards' | 'list';
export type How = 'all' | 'direct' | 'processor';

export interface ViewState {
  tab: Tab;
  /** online filters */
  cat: string;
  how: How;
  q: string;
  sort: Sort;
  view: View;
  /** places filters */
  pcat: string;
  country: string;
  pq: string;
  /** one item */
  place?: string;
  shop?: string;
}

export const DEFAULT_STATE: ViewState = { tab: 'places', cat: 'all', how: 'all', q: '', sort: 'az', view: 'cards', pcat: 'all', country: '', pq: '' };

const SAFE = /^[\p{L}\p{N} ._'’&+\-]{0,80}$/u;
const clean = (v: string | null, max = 80) => (v ?? '').replace(/[\u0000-\u001f\u007f-\u009f]/g, '').slice(0, max);

export function parseHash(hash: string, base: ViewState = DEFAULT_STATE): ViewState & { explicit: boolean } {
  const h = hash.replace(/^#/, '');
  const st: ViewState & { explicit: boolean } = { ...base, place: undefined, shop: undefined, explicit: false };
  if (!h) return st;
  const pm = /^p=(node|way|relation)\/(\d{1,15})$/.exec(h);
  if (pm) return { ...st, tab: 'places', place: `${pm[1]}/${pm[2]}`, explicit: true };
  const sm = /^s=([a-z0-9.-]{1,120})$/i.exec(h);
  if (sm) return { ...st, tab: 'online', shop: sm[1]!.toLowerCase(), explicit: true };
  const [head, ...rest] = h.split('&');
  if (head !== 'online' && head !== 'places') return st;
  st.tab = head; st.explicit = true;
  let params: URLSearchParams;
  try { params = new URLSearchParams(rest.join('&')); } catch { return st; }
  const word = (k: string) => { const v = clean(params.get(k)); return /^[a-z0-9_-]{1,30}$/.test(v) ? v : ''; };
  if (head === 'online') {
    st.cat = word('cat') || 'all';
    const how = word('how'); st.how = how === 'direct' || how === 'processor' ? how : 'all';
    const sort = word('sort'); st.sort = sort === 'checked' || sort === 'added' ? sort : 'az';
    st.view = word('view') === 'list' ? 'list' : 'cards';
    const q = clean(params.get('q')); st.q = SAFE.test(q) ? q : '';
  } else {
    st.pcat = word('cat') || 'all';
    const c = clean(params.get('country')).toUpperCase(); st.country = /^[A-Z]{2}$/.test(c) ? c : '';
    const q = clean(params.get('q')); st.pq = SAFE.test(q) ? q : '';
  }
  return st;
}

export function toHash(st: ViewState): string {
  if (st.place) return `#p=${st.place}`;
  if (st.shop) return `#s=${st.shop}`;
  const p = new URLSearchParams();
  if (st.tab === 'online') {
    if (st.cat !== 'all') p.set('cat', st.cat);
    if (st.how !== 'all') p.set('how', st.how);
    if (st.q.trim()) p.set('q', st.q.trim());
    if (st.sort !== 'az') p.set('sort', st.sort);
    if (st.view !== 'cards') p.set('view', st.view);
  } else {
    if (st.pcat !== 'all') p.set('cat', st.pcat);
    if (st.country) p.set('country', st.country);
    if (st.pq.trim()) p.set('q', st.pq.trim());
  }
  const qs = p.toString().replace(/\+/g, '%20');
  return '#' + st.tab + (qs ? '&' + qs : '');
}

/** The visitor's region from the browser's language list (e.g. "en-GB" -> "GB"); no request, no prompt. */
export function regionHint(languages: readonly string[] | undefined): string {
  for (const l of languages ?? []) {
    const m = /^[a-z]{2,3}(?:-[A-Za-z]{4})?-([A-Z]{2})\b/.exec(l);
    if (m) return m[1]!;
  }
  return '';
}
