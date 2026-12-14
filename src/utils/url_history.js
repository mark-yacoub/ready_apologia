/**
 * The only sanctioned way for client code to change the URL without leaving the page.
 *
 * The site runs Astro's <ClientRouter />, which stores `{ index, scrollX, scrollY }` on every history
 * entry and IGNORES any popstate whose entry has a null state (it assumes a browser-handled hash jump).
 * So a raw `history.replaceState(null, …)` / `pushState(null, …)` silently breaks Back/Forward: when
 * the user returns to that entry from another page, the URL changes but the page is never rendered.
 *
 * Never call `history.pushState` / `history.replaceState` directly — `npm run test:history` fails the
 * build on any call outside this file. The writes themselves live in historyGuard.js (this file's
 * only helper, kept free of Astro imports so Node can unit-test it).
 */
import { navigate } from 'astro:transitions/client';
import { applyPushHash, applyReplaceUrl, subscribePopState } from './historyGuard.js';

const getGuard = () => (typeof window !== 'undefined' ? window.__raPopGuard || null : null);

/**
 * Subscribe to `popstate` transitions (including local hash entries intercepted before Astro).
 * @param {(ev: PopStateEvent) => void} fn
 * @returns {() => void}
 */
export function onPopState(fn) {
  return typeof window === 'undefined' ? () => {} : subscribePopState(window, getGuard(), fn);
}

/**
 * Rewrite the current entry's URL (e.g. to reflect a tab/filter) without adding a Back step.
 * Keeps the router's state so this entry still renders when returned to.
 * @param {string} url - Absolute, relative, or `#hash` URL on the current page.
 */
export function replaceUrl(url) {
  applyReplaceUrl(history, getGuard(), url);
}

/**
 * Merge extra keys into the current entry's state (URL unchanged), keeping the router's keys.
 * No-op before the router has initialised the entry.
 * @param {Record<string, unknown>} patch
 */
export function mergeHistoryState(patch) {
  if (!history.state) return;
  history.replaceState({ ...history.state, ...patch }, '');
}

/**
 * Add a Back step to an in-page `#id`. Goes through the router unless client filters changed
 * `location.search` since Astro last swapped, or the current entry is already a local hash entry;
 * then it pushes a state-preserving local entry (see `applyPushHash` in historyGuard.js), so changing
 * `?speaker=` / `?s=` / `?unwatched=1` client filters never makes Astro reload the page.
 * @param {string} id - Element id, without the leading `#`.
 */
export function pushHash(id) {
  const step = applyPushHash(history, getGuard(), location, id);
  if (!step.local) navigate(step.url);
}
