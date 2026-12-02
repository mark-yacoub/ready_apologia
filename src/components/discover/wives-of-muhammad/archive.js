/** Deeper archive: lazily renders appendix.json (extra chapters, own words, dossier, Qurʾān links, questions) as tabs. */

import { normalizeSearch } from '../../../utils/wivesOfMuhammad/slugs.js';
import { el, proseBlock, citeChips, textEl } from './dom.js';

const DOSSIER_PAGE = 60;
const KIND_LABELS = { life_event: 'Life event', household_or_personal_practice: 'Household' };

function chapter(sec) {
  const box = el('div', 'wiv-chapter wiv-chapter--appendix');
  box.appendChild(textEl('h3', 'wiv-chapter__title', sec.title));
  sec.blocks.forEach((b) => box.appendChild(proseBlock(b.text, b.sources)));
  return box;
}

function ownWord(ow) {
  const card = el('div', 'wiv-word-card');
  card.appendChild(textEl('p', 'wiv-word-card__ctx', ow.context));
  const chips = citeChips(ow.sources);
  if (chips) card.appendChild(chips);
  return card;
}

function dossierCard(d) {
  const card = el('div', 'wiv-dossier-card');
  const head = el('div', 'wiv-dossier-card__head');
  head.append(textEl('h4', 'wiv-dossier-card__title', d.theme), el('span', 'wiv-pill', KIND_LABELS[d.kind] || 'Report'));
  card.append(head, textEl('p', 'wiv-dossier-card__sum', d.summary));
  if (d.variants?.length) {
    const det = el('details', 'wiv-variants');
    det.appendChild(el('summary', null, `Parallel reports (${d.variants.length})`));
    const list = el('ul', 'wiv-variants__list');
    d.variants.forEach((v) => {
      const li = el('li');
      li.appendChild(proseBlock(v.detail, v.sources, 3));
      list.appendChild(li);
    });
    det.appendChild(list);
    card.appendChild(det);
  }
  const chips = citeChips(d.sources);
  if (chips) card.appendChild(chips);
  return card;
}

function quranItem(q) {
  const item = el('div', 'wiv-quran-item');
  item.append(el('strong', 'wiv-quran-item__ref', `Qurʾān ${q.verse}`), proseBlock(q.connection, q.sources));
  return item;
}

function question(oq) {
  const det = el('details', 'hrv-disclosure wiv-oq');
  det.appendChild(textEl('summary', null, oq.question));
  const body = el('div', 'hrv-disclosure__body');
  oq.positions.forEach((p) => body.appendChild(proseBlock(p.position, p.sources)));
  det.appendChild(body);
  return det;
}

function chipButton(label, onClick) {
  const b = el('button', 'wiv-chip', label);
  b.type = 'button';
  b.addEventListener('click', onClick);
  return b;
}

function dossierPanel(dossier) {
  const panel = el('div', 'wiv-archive-panel');
  const filters = el('div', 'wiv-dossier-filters');
  const search = el('input', 'wiv-dossier-search');
  search.type = 'search';
  search.placeholder = 'Filter reports by keyword…';
  search.setAttribute('aria-label', 'Filter primary-source dossier');
  filters.appendChild(search);

  const list = el('div', 'wiv-dossier-list');
  let kind = 'all';
  let limit = DOSSIER_PAGE;

  const kinds = [...new Set(dossier.map((d) => d.kind))];
  const kindBtns = kinds.length > 1
    ? [['all', `All (${dossier.length})`], ...kinds.map((k) => [k, `${KIND_LABELS[k] || k} (${dossier.filter((d) => d.kind === k).length})`])]
      .map(([k, label]) => {
        const b = chipButton(label, () => { kind = k; limit = DOSSIER_PAGE; render(); });
        b.dataset.kind = k;
        return b;
      })
    : [];
  filters.append(...kindBtns);

  function render() {
    const q = normalizeSearch(search.value);
    const items = dossier.filter((d) => (kind === 'all' || d.kind === kind) && (!q || normalizeSearch(`${d.theme} ${d.summary}`).includes(q)));
    kindBtns.forEach((b) => b.classList.toggle('is-active', b.dataset.kind === kind));
    const nodes = items.slice(0, limit).map(dossierCard);
    if (items.length > limit) nodes.push(chipButton(`Show all ${items.length} matching reports`, () => { limit = Infinity; render(); }));
    if (!items.length) nodes.push(el('p', 'wiv-muted', 'No primary-source reports match that filter.'));
    list.replaceChildren(...nodes);
  }
  search.addEventListener('input', () => { limit = DOSSIER_PAGE; render(); });
  render();
  panel.append(filters, list);
  return panel;
}

const TABS = [
  { key: 'sections', label: (n) => `More chapters (${n})`, render: (items) => items.map(chapter) },
  { key: 'in_her_own_words', label: (n) => `More own words (${n})`, render: (items) => items.map(ownWord) },
  { key: 'dossier', label: (n) => `Primary-source dossier (${n})`, panel: dossierPanel },
  { key: 'quran_links', label: (n) => `More Qurʾān links (${n})`, render: (items) => items.map(quranItem) },
  { key: 'open_questions', label: (n) => `More source questions (${n})`, render: (items) => items.map(question) },
];

/** Render the archive into `host`. Returns false when there is nothing to show. */
export function renderArchive(host, data) {
  const tabs = TABS.filter((t) => data[t.key]?.length);
  if (!tabs.length) return false;

  const bar = el('div', 'wiv-archive-tabs');
  bar.setAttribute('role', 'group');
  bar.setAttribute('aria-label', 'Archive sections');
  const panels = new Map();
  const buttons = tabs.map((t) => {
    const items = data[t.key];
    const panel = t.panel ? t.panel(items) : el('div', 'wiv-archive-panel');
    if (!t.panel) panel.append(...t.render(items));
    panels.set(t.key, panel);
    const b = chipButton(t.label(items.length), () => select(t.key));
    b.dataset.tab = t.key;
    return b;
  });
  function select(key) {
    for (const [k, p] of panels) p.hidden = k !== key;
    for (const b of buttons) {
      const on = b.dataset.tab === key;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
  }
  bar.append(...buttons);
  host.replaceChildren(bar, ...panels.values());
  select(tabs[0].key);
  return true;
}
