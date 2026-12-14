/**
 * Back/Forward scroll restoration for `.main-content`.
 *
 * Astro's ClientRouter saves and restores WINDOW scroll only. In this layout the window never scrolls
 * (body and .app-container are overflow:hidden); `<main class="main-content">` is the sole scroller on
 * mobile and desktop. Without this, Back always lands at the top of the previous page.
 *
 * Positions are tracked in memory per history entry (keyed by the router's `history.state.index`), so
 * scrolling never calls the History API (Safari throttles replaceState). They are also written onto the
 * entry itself (`mainScrollY`) when it is left by a push or the tab is hidden, so a reload or a return
 * from another site restores too. Fresh (push) navigations start at the top.
 *
 * Import once, from Layout.astro.
 */
import { mergeHistoryState, onPopState } from './url_history.js';

const KEY = 'mainScrollY';

/** @type {Map<number, number>} router history index -> .main-content scrollTop */
const positions = new Map();

const scroller = () => document.querySelector('.main-content');
const currentIndex = () => history.state?.index;
const pageKey = () => location.pathname;

/** Page whose DOM is on screen (the URL changes before the swap during a Back/Forward fetch). */
let renderedPage = pageKey();
/** True from a Back/Forward (or a reload with a saved position) until that page has loaded. */
let restoring = typeof history.state?.[KEY] === 'number';
/**
 * True from a Back/Forward's preparation until its swap: the URL and state already belong to the
 * destination while the old DOM is still on screen (also for a same-path, other-query traverse, which
 * `pageKey` cannot tell apart). An abort alone does not clear it: the old DOM stays until a swap, unless
 * Astro moved back to the page on screen without one (see the abort handler).
 */
let staleDom = false;
/** URL of the page on screen while `staleDom`, and the signal of the navigation in flight. */
let domUrl = null;
let activeSignal = null;
/** Bumped by every navigation, so a page-load pass queued for an older one can tell it is stale. */
let navGen = 0;

function savedPosition() {
  const i = currentIndex();
  return positions.has(i) ? positions.get(i) : history.state?.[KEY];
}

/** True when this entry will be put back where the reader left it, so callers should not auto-scroll. */
export function hasSavedScroll() {
  return typeof savedPosition() === 'number';
}

function restore() {
  const y = savedPosition();
  const el = scroller();
  if (el && typeof y === 'number') el.scrollTop = y;
}

function persistToEntry() {
  const el = scroller();
  if (el && !staleDom && pageKey() === renderedPage) mergeHistoryState({ [KEY]: el.scrollTop });
}

// `scroll` doesn't bubble, so listen in the capture phase. Cheap: a Map write, no History API call.
document.addEventListener('scroll', (e) => {
  const el = e.target;
  if (!(el instanceof Element) || !el.classList.contains('main-content')) return;
  // During a Back/Forward fetch the URL/state already belong to the destination while the old page is
  // still on screen; don't record the old page's position under the destination's index.
  if (staleDom || pageKey() !== renderedPage) return;
  // While restoring, scrolls come from page scripts settling (e.g. a tab rail scrollIntoView), not
  // the reader; recording them would overwrite the position we are about to put back.
  if (restoring) return;
  const i = currentIndex();
  if (typeof i === 'number') positions.set(i, el.scrollTop);
}, { capture: true, passive: true });

// Same-page traversal (#hash entries): the router does not swap and only scrolls the window. Restore
// after the page's own hashchange handlers have queued their scroll work. A Back/Forward that Astro
// fetches sets `staleDom` first (synchronously in its popstate handler); its swap restores instead.
onPopState(() => {
  if (pageKey() === renderedPage) requestAnimationFrame(() => { if (!staleDom) restore(); });
});

// Reload / leaving the site: keep the position on the entry so it survives the in-memory map.
window.addEventListener('pagehide', persistToEntry);

document.addEventListener('astro:before-preparation', (e) => {
  navGen += 1;
  restoring = e.navigationType === 'traverse';
  if (!restoring) persistToEntry(); // the entry being left is still current for push/replace
  else {
    staleDom = true;
    domUrl = e.from;
  }
  const signal = e.signal || null;
  activeSignal = signal;
  signal?.addEventListener('abort', () => {
    if (activeSignal !== signal) return; // a navigation that already swapped
    activeSignal = null;
    restoring = false; // aborted without a swap: no page-load will clear it
    // A newer navigation that fetches dispatches its preparation synchronously after this abort. If none
    // did and the URL is back on the page on screen, Astro moved there without a swap (router.js samePage
    // #hash path), so the DOM matches the URL again.
    queueMicrotask(() => {
      if (staleDom && !activeSignal && domUrl
        && location.pathname === domUrl.pathname && location.search === domUrl.search) staleDom = false;
    });
  }, { once: true });
});

/** The swap about to land: its signal and destination (read by the next astro:after-swap). */
let swapping = null;
document.addEventListener('astro:before-swap', (e) => { swapping = { signal: e.signal, to: e.to, navigationType: e.navigationType }; });

document.addEventListener('astro:after-swap', () => {
  const swap = swapping;
  swapping = null;
  // A newer navigation aborted this one after its fetch, but Astro swaps it in anyway (router.js
  // updateDOM never rechecks the signal). The DOM is now `to`; the newer navigation still owns
  // `restoring`, so only track the DOM: no restore. An aborted push still pushed its entry (router.js
  // moveToLocation), discarding every forward entry, so forget their positions.
  if (swap?.signal?.aborted && swap.to) {
    if (swap.navigationType === 'push') {
      const i = currentIndex();
      for (const k of positions.keys()) if (k >= i) positions.delete(k);
    }
    domUrl = swap.to;
    renderedPage = swap.to.pathname;
    staleDom = Boolean(activeSignal) || location.pathname !== swap.to.pathname || location.search !== swap.to.search;
    return;
  }
  staleDom = false;
  activeSignal = null;
  renderedPage = pageKey();
  if (restoring) {
    restore();
  } else {
    // A push discards every forward entry; their indices get reused, so forget their positions.
    const i = currentIndex();
    for (const k of positions.keys()) if (k >= i) positions.delete(k);
  }
});

document.addEventListener('astro:page-load', () => {
  // staleDom: a newer Back started after this swap, before its scripts ran; that Back owns `restoring`.
  if (!restoring || staleDom) return;
  // Again after page scripts and islands have run: they can change the layout height, and CSS scroll
  // anchoring then shifts scrollTop. Keep `restoring` set until this final pass, so those settling
  // scrolls are not recorded as the reader's position.
  const gen = navGen;
  requestAnimationFrame(() => {
    if (gen !== navGen) return; // a newer navigation started (e.g. a fast second Back); it owns `restoring`
    restore();
    restoring = false;
  });
});
