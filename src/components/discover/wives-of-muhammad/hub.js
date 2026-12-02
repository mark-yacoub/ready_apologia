/**
 * Hub explorer: search, group/source/Qurʾān filters and null-last sorting.
 *
 * All 45 cards are server-rendered once (ProfileCard.astro). Grouped mode shows/hides them in
 * place; a flat sort MOVES the same nodes into the flat grid (and back), so there is a single
 * card template and no client-side card builder to drift from it.
 */

import { filterProfiles, sortProfiles } from '../../../utils/wivesOfMuhammad/slugs.js';
import { SORT_OPTIONS } from '../../../utils/wivesOfMuhammad/config.js';

const SORT_BY_KEY = Object.fromEntries(SORT_OPTIONS.map((o) => [o.key, o]));
const isBlank = (v) => v === null || v === undefined || v === '';

export function mountHub(root) {
  let index;
  try {
    index = JSON.parse(root.querySelector('script[data-wiv-index]')?.textContent || '[]');
  } catch {
    return () => {};
  }

  const $ = (sel) => root.querySelector(sel);
  const ui = {
    search: $('[data-wiv-search]'),
    sort: $('[data-wiv-sort]'),
    groupBtns: [...root.querySelectorAll('[data-wiv-filter-group]')],
    quran: $('[data-wiv-filter-quran]'),
    tier: $('[data-wiv-filter-tier]'),
    reset: $('[data-wiv-reset]'),
    status: $('[data-wiv-status]'),
    empty: $('[data-wiv-empty]'),
    grouped: $('[data-wiv-grouped]'),
    flat: $('[data-wiv-flat]'),
    flatGrid: $('[data-wiv-flat-grid]'),
    nullWrap: $('[data-wiv-flat-nulls]'),
    nullGrid: $('[data-wiv-flat-nulls-grid]'),
    divider: $('[data-wiv-archive-divider]'),
    sections: [...root.querySelectorAll('[data-wiv-group-section]')],
  };

  const cardById = new Map([...root.querySelectorAll('[data-wiv-card]')].map((c) => [c.dataset.wivCard, c]));
  // Each card's home grid, in server order, so grouped mode can be restored exactly.
  const homes = [...new Set([...cardById.values()].map((c) => c.parentElement))].map((grid) => [grid, [...grid.children]]);
  const restoreHomes = () => homes.forEach(([grid, cards]) => grid.append(...cards));

  const state = { query: '', group: 'all', tier: 'all', quranOnly: false, sortKey: 'default_order' };
  const press = (btn, on) => {
    btn?.setAttribute('aria-pressed', on ? 'true' : 'false');
    btn?.classList.toggle('is-active', on);
  };

  function renderGrouped(matchIds, hasFilter) {
    let visibleArchive = 0;
    for (const sec of ui.sections) {
      let shown = 0;
      for (const card of sec.querySelectorAll('[data-wiv-card]')) {
        card.hidden = !matchIds.has(card.dataset.wivCard);
        if (!card.hidden) shown += 1;
      }
      sec.hidden = shown === 0;
      if (sec.hasAttribute('data-wiv-archive-group')) {
        if (shown) visibleArchive += 1;
        sec.open = hasFilter && shown > 0;
      }
      const count = sec.querySelector('[data-wiv-group-count]');
      if (count) count.textContent = hasFilter ? `${shown} of ${sec.dataset.wivGroupTotal}` : sec.dataset.wivGroupTotal;
    }
    if (ui.divider) ui.divider.hidden = visibleArchive === 0;
  }

  function renderFlat(filtered, sortCfg) {
    const sorted = sortProfiles(filtered, sortCfg.key, sortCfg.dir);
    const nullable = sortCfg.key.endsWith('_sort');
    const known = sorted.filter((p) => !nullable || !isBlank(p[sortCfg.key]));
    const unknown = nullable ? sorted.filter((p) => isBlank(p[sortCfg.key])) : [];
    const cards = (list) => list.map((p) => cardById.get(p.id)).filter(Boolean);
    for (const card of cardById.values()) card.hidden = false;
    ui.flatGrid.append(...cards(known));
    ui.nullGrid.append(...cards(unknown));
    ui.nullWrap.hidden = unknown.length === 0;
  }

  function render() {
    const sortCfg = SORT_BY_KEY[state.sortKey] || SORT_OPTIONS[0];
    const hasFilter = Boolean(state.query.trim() || state.group !== 'all' || state.tier !== 'all' || state.quranOnly || !sortCfg.grouped);
    const filtered = filterProfiles(index, state);
    const flat = !sortCfg.grouped && filtered.length > 0;

    ui.groupBtns.forEach((b) => press(b, b.dataset.wivFilterGroup === state.group));
    press(ui.quran, state.quranOnly);
    press(ui.tier, state.tier === 'A');
    ui.reset.hidden = !hasFilter;
    ui.status.hidden = !hasFilter;
    ui.status.textContent = hasFilter
      ? (filtered.length === 1 ? 'Showing 1 matching profile' : `Showing ${filtered.length} of ${index.length} profiles`)
      : '';
    ui.empty.hidden = filtered.length > 0;

    restoreHomes();
    ui.grouped.hidden = flat || filtered.length === 0;
    ui.flat.hidden = !flat;
    if (flat) renderFlat(filtered, sortCfg);
    else renderGrouped(new Set(filtered.map((p) => p.id)), hasFilter);
  }

  let debounce = null;
  const handlers = [
    [ui.search, 'input', () => {
      clearTimeout(debounce);
      debounce = setTimeout(() => { state.query = ui.search.value; render(); }, 80);
    }],
    [ui.sort, 'change', () => { state.sortKey = ui.sort.value; render(); }],
    [ui.quran, 'click', () => { state.quranOnly = !state.quranOnly; render(); }],
    [ui.tier, 'click', () => { state.tier = state.tier === 'A' ? 'all' : 'A'; render(); }],
    [ui.reset, 'click', () => {
      Object.assign(state, { query: '', group: 'all', tier: 'all', quranOnly: false, sortKey: 'default_order' });
      ui.search.value = '';
      ui.sort.value = 'default_order';
      render();
    }],
    ...ui.groupBtns.map((b) => [b, 'click', () => { state.group = b.dataset.wivFilterGroup; render(); }]),
  ].filter(([target]) => target);

  handlers.forEach(([t, ev, fn]) => t.addEventListener(ev, fn));
  return () => {
    clearTimeout(debounce);
    handlers.forEach(([t, ev, fn]) => t.removeEventListener(ev, fn));
  };
}
