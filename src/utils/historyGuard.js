/**
 * History writes for src/utils/url_history.js (its only caller), kept free of Astro virtual imports
 * so plain Node unit tests can run them next to the inline popstate guard in Layout.astro. Each
 * function writes the entry first and updates `guard.onLocalHash` (on `window.__raPopGuard`) only
 * after the History API call succeeded.
 */

/**
 * Rewrites the current entry's URL, keeping its state. A URL that drops the `#hash` (no `#`, or a
 * bare trailing `#`) turns a local hash entry back into a normal entry: `raLocalHash` is removed
 * and `guard.onLocalHash` becomes false. A null/undefined/'' URL keeps the current URL and hash
 * (the History API skips URL parsing for those), so the state is kept as is.
 */
export function applyReplaceUrl(hist, guard, url) {
  const state = hist.state;
  let next = state;
  if (state?.raLocalHash && url != null && url !== '' && !/#./.test(String(url))) {
    const { raLocalHash: _dropped, ...rest } = state;
    next = rest;
  }
  hist.replaceState(next, '', url);
  if (guard && next !== state) guard.onLocalHash = false;
}

/**
 * Adds a Back step to `#id`. Pushes a local, state-preserving entry (`raLocalHash: true`) when
 * client filters changed `location.search` since Astro last swapped (Astro would treat the search
 * change as a different page and swap the whole DOM) or while the current entry is already a local
 * hash entry; then sets `guard.onLocalHash = true` and returns `{ local: true }`. Otherwise writes
 * nothing and returns `{ local: false, url: '#id' }` for the caller to pass to Astro's `navigate()`.
 */
export function applyPushHash(hist, guard, { pathname = '', search = '' } = {}, id) {
  if (guard && (search !== guard.search || guard.onLocalHash)) {
    const state = hist.state && typeof hist.state === 'object' ? hist.state : {};
    hist.pushState({ ...state, raLocalHash: true }, '', `${pathname}${search}#${id}`);
    guard.onLocalHash = true;
    return { local: true };
  }
  return { local: false, url: `#${id}` };
}

/**
 * Calls `fn` once per Back/Forward: local hash pops arrive through `guard.listeners` (the inline
 * guard stops them before any window listener), every other pop through `win`'s `popstate`.
 * Returns the unsubscribe function; a no-op when `win` is missing or `fn` is not a function.
 */
export function subscribePopState(win, guard, fn) {
  if (!win || typeof fn !== 'function') return () => {};
  guard?.listeners.add(fn);
  win.addEventListener('popstate', fn);
  return () => {
    guard?.listeners.delete(fn);
    win.removeEventListener('popstate', fn);
  };
}
