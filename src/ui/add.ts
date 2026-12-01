/* "Add a business": a short form that writes a GitHub issue (or the JSON entry for a pull request).
   Nothing is sent from the page; the link opens GitHub with the text filled in. */
import { ONLINE_CATEGORIES } from '../schema.js';
import { t, type StringKey } from '../strings.js';
import { addBusinessIssue, submissionEntry, type Submission } from '../links.js';
import { cleanText, cleanUrl } from '../text.js';
import { siteOf } from '../online.js';
import { h } from './dom.js';

export function today(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Problems with a submission, as short sentences; empty when it can be opened as an issue. */
export function checkSubmission(s: Submission): string[] {
  const missing: string[] = [];
  if (!cleanText(s.name)) missing.push(t('add.name').toLowerCase());
  if (s.kind === 'online') {
    if (!s.website.trim()) missing.push(t('add.website').toLowerCase());
    if (!s.evidence.trim()) missing.push(t('add.evidence').split(' that ')[0]!.toLowerCase());
  } else if (!cleanText(s.address)) missing.push(t('add.address').toLowerCase());
  const out: string[] = [];
  if (missing.length) out.push(t('add.needs', { fields: missing.join(', ') }));
  const site = s.website.trim() ? cleanUrl(s.website, { requireHttps: true }) : undefined;
  const ev = s.evidence.trim() ? cleanUrl(s.evidence, { requireHttps: true }) : undefined;
  if ((s.website.trim() && !site) || (s.evidence.trim() && !ev)) out.push(t('add.httpsOnly'));
  if (s.kind === 'online' && site && ev && siteOf(site) !== siteOf(ev)) out.push(t('add.notOwnSite', { site: siteOf(site) ?? '' }));
  return out;
}

export function mountAdd(root: HTMLElement, clipboard?: Clipboard | null): void {
  const s: Submission = { kind: 'place', name: '', website: '', evidence: '', how: 'direct', processor: '', category: 'shopping', address: '' };
  const id = (k: string) => 'mp-add-' + k;
  const field = (k: keyof Submission, label: StringKey, type = 'text', help?: StringKey) => {
    const input = h('input', { id: id(k), type, class: 'mp-input', autocomplete: k === 'name' ? 'organization' : 'off', spellcheck: 'false', 'aria-describedby': help ? id(k) + '-h' : null });
    input.addEventListener('input', () => { (s as unknown as Record<string, string>)[k] = input.value; update(); });
    const lab = h('label', { for: id(k) }, t(label));
    return { input, lab, wrap: h('div', { class: 'mp-field' }, lab, input, help ? h('p', { class: 'mp-help', id: id(k) + '-h' }, t(help)) : null) };
  };
  const radio = (name: string, value: string, label: StringKey, checked: boolean, on: () => void) => {
    const r = h('input', { type: 'radio', name, value, id: id(name + '-' + value) });
    r.checked = checked;
    r.addEventListener('change', on);
    return h('label', { class: 'mp-opt', for: r.id }, r, h('span', {}, t(label)));
  };

  const name = field('name', 'add.name');
  const website = field('website', 'add.websiteOptional', 'url');
  const evidence = field('evidence', 'add.evidenceOptional', 'url', 'add.evidenceHelp');
  const address = field('address', 'add.address');
  const processor = field('processor', 'add.processor');
  const cat = h('select', { id: id('category'), class: 'mp-input' }, ...ONLINE_CATEGORIES.map((c) => h('option', { value: c }, t(('ocat.' + c) as StringKey))));
  cat.addEventListener('change', () => { s.category = cat.value; update(); });
  const catWrap = h('div', { class: 'mp-field' }, h('label', { for: cat.id }, t('add.category')), cat);
  const howSet = h('fieldset', { class: 'mp-set' }, h('legend', {}, t('add.how')),
    radio('how', 'direct', 'add.howDirect', true, () => { s.how = 'direct'; update(); }),
    radio('how', 'processor', 'add.howProcessor', false, () => { s.how = 'processor'; update(); }), processor.wrap);
  const kindSet = h('fieldset', { class: 'mp-set' }, h('legend', {}, t('add.kind')),
    radio('kind', 'place', 'add.kindPlace', true, () => { s.kind = 'place'; update(); }),
    radio('kind', 'online', 'add.kindOnline', false, () => { s.kind = 'online'; update(); }));

  const problems = h('p', { class: 'mp-problems', role: 'status', 'aria-live': 'polite' });
  const open = h('a', { class: 'u-btn', id: id('open'), target: '_blank', rel: 'noopener', href: '#add' }, t('add.open'));
  const copyMsg = h('span', { class: 'mp-copied', role: 'status' });
  const copy = h('button', { type: 'button', class: 'u-btn alt', id: id('copy') }, t('add.copy'));
  copy.addEventListener('click', () => {
    const text = submissionEntry(s, today());
    const done = () => { copyMsg.textContent = t('add.copied'); setTimeout(() => (copyMsg.textContent = ''), 2500); };
    (clipboard?.writeText(text) ?? Promise.reject(new Error('no clipboard'))).then(done, () => { window.prompt(t('add.copy'), text); });
  });
  open.addEventListener('click', (e) => {
    const p = checkSubmission(s);
    if (p.length) { e.preventDefault(); problems.textContent = p.join(' '); (root.querySelector('[aria-invalid="true"]') as HTMLElement | null)?.focus(); }
  });

  const steps = t('add.osmSteps').split('|');
  const osmFind = h('a', { class: 'u-link', id: id('osm'), href: 'https://www.openstreetmap.org/', target: '_blank', rel: 'noopener' }, t('add.osmFind'));
  const osmBox = h('div', { class: 'mp-osmbox' }, h('h3', {}, t('add.osmTitle')), h('ol', {}, ...steps.map((x) => h('li', {}, x))), h('p', {}, t('add.osmWhy')), h('p', {}, osmFind));

  function update(): void {
    const online = s.kind === 'online';
    website.lab.textContent = t(online ? 'add.website' : 'add.websiteOptional');
    evidence.lab.textContent = t(online ? 'add.evidence' : 'add.evidenceOptional');
    address.wrap.hidden = online;
    catWrap.hidden = !online;
    howSet.hidden = !online;
    processor.wrap.hidden = s.how !== 'processor';
    copy.hidden = !online;
    osmBox.hidden = online;
    const p = checkSubmission(s);
    name.input.setAttribute('aria-invalid', String(!cleanText(s.name) && p.length > 0 && problems.textContent !== ''));
    if (!p.length) problems.textContent = '';
    open.setAttribute('href', p.length ? '#add' : addBusinessIssue(s, today()));
    open.setAttribute('aria-disabled', p.length ? 'true' : 'false');
    osmFind.setAttribute('href', s.address.trim() ? 'https://www.openstreetmap.org/search?query=' + encodeURIComponent(s.address.trim()) : 'https://www.openstreetmap.org/');
  }

  const form = h('form', { class: 'mp-add', novalidate: true, onsubmit: (e: Event) => e.preventDefault() },
    kindSet, name.wrap, address.wrap, website.wrap, evidence.wrap, catWrap, howSet,
    h('div', { class: 'mp-add-go' }, open, copy, copyMsg), problems,
    h('p', { class: 'mp-help' }, t('add.nothingSent')));
  root.replaceChildren(form, osmBox);
  update();
}
