// node --test src/utils/historyGuard.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { applyPushHash, applyReplaceUrl, subscribePopState } from './historyGuard.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

function extractInlineGuardScript() {
  const layout = fs.readFileSync(path.join(ROOT, 'src/layouts/Layout.astro'), 'utf8');
  const match = layout.match(/<script is:inline>\s*([\s\S]*?window\.__raPopGuard[\s\S]*?)<\/script>/);
  assert.ok(match, 'expected inline __raPopGuard script in Layout.astro');
  return match[1];
}

function createHarness(initialUrl = '/discover/islamic-dilemma/videos', initialState = { index: 0, scrollX: 0, scrollY: 0 }) {
  const winListeners = [];
  const docListeners = [];

  const location = new URL(`https://example.test${initialUrl}`);
  const entries = [{ url: `${location.pathname}${location.search}${location.hash}`, state: structuredClone(initialState) }];
  let cursor = 0;

  const setLoc = (u) => {
    const parsed = new URL(u, `https://example.test${location.pathname}${location.search}`);
    location.pathname = parsed.pathname;
    location.search = parsed.search;
    location['hash'] = parsed.hash;
  };

  // Avoid literal history.pushState/replaceState identifiers so scripts/test_history_api.mjs stays happy.
  // Like the History API, null/undefined/'' keep the current URL (no URL parsing).
  const history = {
    get state() { return entries[cursor].state; },
    ['replaceState'](s, _t, u) {
      if (u != null && u !== '') setLoc(u);
      entries[cursor] = { url: `${location.pathname}${location.search}${location.hash}`, state: s ? structuredClone(s) : s };
    },
    ['pushState'](s, _t, u) {
      entries.splice(cursor + 1);
      if (u != null && u !== '') setLoc(u);
      entries.push({ url: `${location.pathname}${location.search}${location.hash}`, state: s ? structuredClone(s) : s });
      cursor = entries.length - 1;
    },
  };

  const windowObj = {
    addEventListener(type, fn) {
      if (type === 'popstate') winListeners.push(fn);
    },
    removeEventListener(type, fn) {
      if (type === 'popstate') {
        const idx = winListeners.indexOf(fn);
        if (idx >= 0) winListeners.splice(idx, 1);
      }
    },
  };

  const documentObj = {
    addEventListener(type, fn) { docListeners.push({ type, fn }); },
  };

  const sandbox = { window: windowObj, document: documentObj, location, history, Set, Boolean, console };
  vm.runInNewContext(extractInlineGuardScript(), sandbox);

  let astroPopCalls = 0;
  windowObj.addEventListener('popstate', () => { astroPopCalls += 1; });

  const dispatchPopTo = (nextIdx) => {
    cursor = nextIdx;
    setLoc(entries[cursor].url);
    let stopped = false;
    const ev = {
      state: entries[cursor].state,
      stopImmediatePropagation() { stopped = true; },
    };
    for (const fn of [...winListeners]) {
      fn(ev);
      if (stopped) break;
    }
  };

  const afterSwap = () => {
    for (const { type, fn } of docListeners) {
      if (type === 'astro:after-swap') fn();
    }
  };

  const triggerSwap = (nextUrl, nextState) => {
    cursor = entries.length;
    setLoc(nextUrl);
    entries.push({ url: nextUrl, state: structuredClone(nextState) });
    afterSwap();
  };

  return {
    guard: windowObj.__raPopGuard,
    window: windowObj,
    location,
    history,
    dispatchPopTo,
    afterSwap,
    // What Astro dispatches when it starts fetching a page (link click or a pop it handles).
    beforePreparation(signal) {
      for (const { type, fn } of docListeners) {
        if (type === 'astro:before-preparation') fn({ signal });
      }
    },
    triggerSwap,
    beforeSwap(signal, to) {
      for (const { type, fn } of docListeners) {
        if (type === 'astro:before-swap') fn({ signal, to });
      }
    },
    getAstroCalls: () => astroPopCalls,
    back() { dispatchPopTo(cursor - 1); },
    forward() { dispatchPopTo(cursor + 1); },
    doReplace(url) { applyReplaceUrl(history, windowObj.__raPopGuard, url); },
    doPushHash(id) { return applyPushHash(history, windowObj.__raPopGuard, location, id); },
  };
}

test('helpers write the entry, then update the guard; a URL without a hash clears the local entry', () => {
  const h = createHarness('/p');
  assert.deepEqual(h.doPushHash('play=1'), { local: false, url: '#play=1' }, 'unfiltered page: Astro router');

  h.doReplace('/p?speaker=dw');
  assert.deepEqual(h.doPushHash('play=1'), { local: true });
  assert.deepEqual(h.history.state, { index: 0, scrollX: 0, scrollY: 0, raLocalHash: true });
  assert.equal(h.location.hash, '#play=1');
  assert.equal(h.guard.onLocalHash, true);

  // A URL that keeps a real hash, or null/undefined/'' (current URL kept), keeps the local entry.
  for (const url of ['#play=2', '/p?speaker=dw#play=2', null, undefined, '']) {
    h.doReplace(url);
    assert.equal(h.history.state.raLocalHash, true, String(url));
    assert.equal(h.guard.onLocalHash, true, String(url));
    assert.notEqual(h.location.hash, '', String(url));
  }
  // A URL without a hash, or with a bare trailing '#', leaves location.hash empty.
  for (const url of ['/p?speaker=dw#', '/p?speaker=dw']) {
    h.doPushHash('play=1');
    h.doReplace(url);
    assert.equal(h.location.hash, '', JSON.stringify(url));
    assert.equal(h.history.state.raLocalHash, undefined, JSON.stringify(url));
    assert.equal(h.guard.onLocalHash, false, JSON.stringify(url));
  }

  // If the History API throws, the guard is left as it was.
  const throwing = {
    state: { index: 0, raLocalHash: true },
    replaceState() { throw new Error('SecurityError'); },
    pushState() { throw new Error('SecurityError'); },
  };
  const g1 = { search: '', onLocalHash: true };
  assert.throws(() => applyReplaceUrl(throwing, g1, '/p'));
  assert.equal(g1.onLocalHash, true);
  const g2 = { search: '', onLocalHash: false };
  assert.throws(() => applyPushHash(throwing, g2, { pathname: '/p', search: '?x' }, 'play=1'));
  assert.equal(g2.onLocalHash, false);
});

test('a same-path pop onto a raLocalHash entry without a hash is a normal pop', () => {
  const h = createHarness('/v?speaker=a');
  h.history['pushState']({ index: 1, raLocalHash: true }, '', '/v?speaker=b');
  h.back();
  assert.equal(h.getAstroCalls(), 1);
  h.forward();
  assert.equal(h.getAstroCalls(), 2);
  assert.equal(h.guard.onLocalHash, false);
});

test('a throwing local listener does not stop the others or let the pop reach Astro', () => {
  const h = createHarness('/v');
  let calls = 0;
  h.guard.listeners.add(() => { throw new Error('boom'); });
  h.guard.listeners.add(() => { calls += 1; });
  h.doReplace('/v?speaker=a');
  h.doPushHash('play=1');
  const errors = [];
  const realError = console.error;
  console.error = (e) => errors.push(e);
  try {
    h.back();
  } finally {
    console.error = realError;
  }
  assert.equal(calls, 1);
  assert.equal(errors.length, 1);
  assert.equal(h.getAstroCalls(), 0);
});

test('an Astro fetch aborted without a swap no longer counts as in flight', () => {
  const h = createHarness('/v');
  const ac = new AbortController();
  h.beforePreparation(ac.signal);
  assert.equal(h.guard.pendingSwap, true);
  ac.abort();
  assert.equal(h.guard.pendingSwap, false);
  h.doReplace('/v?speaker=a');
  h.doPushHash('play=1');
  h.back();
  assert.equal(h.getAstroCalls(), 0, 'local close pop is intercepted again');

  // Aborting an older fetch does not clear a newer one.
  const old = new AbortController();
  const newer = new AbortController();
  h.beforePreparation(old.signal);
  h.beforePreparation(newer.signal);
  old.abort();
  assert.equal(h.guard.pendingSwap, true);
  h.afterSwap();
  assert.equal(h.guard.pendingSwap, false);
  assert.equal(h.guard.signal, null);
});

test('swap onto a raLocalHash entry whose hash was stripped is a normal entry', () => {
  const h = createHarness('/discover/islamic-dilemma');
  h.triggerSwap('/discover/islamic-dilemma/videos?speaker=godlogic', { index: 1, raLocalHash: true });
  assert.equal(h.guard.onLocalHash, false);
});

test('cross-page pops reach Astro, and reversing before the swap lands is not swallowed', () => {
  // Direction A: Back across pages onto a local #play entry, then Forward before Astro swaps.
  const a = createHarness('/discover/islamic-dilemma/videos');
  a.doReplace('/discover/islamic-dilemma/videos?speaker=sam-shamoun');
  assert.equal(a.doPushHash('play=1').local, true);
  a.triggerSwap('/discover/islamic-dilemma', { index: 2 });
  a.back();
  assert.equal(a.getAstroCalls(), 1);
  assert.equal(a.guard.pendingSwap, true);
  a.forward();
  assert.equal(a.getAstroCalls(), 2, 'Forward must reach Astro so it aborts the in-flight fetch');
  assert.equal(a.guard.pendingSwap, false);
  assert.equal(a.guard.onLocalHash, false);

  // Direction B: on a local #play entry, jump Back to another page, then Forward before Astro swaps.
  const b = createHarness('/discover/islamic-dilemma');
  b.triggerSwap('/discover/islamic-dilemma/videos', { index: 1 });
  b.doReplace('/discover/islamic-dilemma/videos?speaker=sam-shamoun');
  assert.equal(b.doPushHash('play=1').local, true);
  b.dispatchPopTo(0);
  assert.equal(b.getAstroCalls(), 1);
  b.dispatchPopTo(2);
  assert.equal(b.getAstroCalls(), 2, 'Forward must reach Astro so it aborts the in-flight fetch');
  assert.equal(b.guard.onLocalHash, true);

  // Once a cross-page swap lands, local hash pops on the new page are intercepted again.
  b.dispatchPopTo(0);
  b.afterSwap();
  assert.equal(b.guard.pendingSwap, false);
  assert.equal(b.guard.pathname, '/discover/islamic-dilemma');
});

test('inline guard intercepts filtered local hash popstate before Astro and clears cleanly across Back/Forward/Reload flows', () => {
  const h = createHarness('/discover/islamic-dilemma/videos');
  let localCalls = 0;
  h.guard.listeners.add(() => { localCalls += 1; });

  // Filter via replaceUrl, then open & close Reel: Astro sees 0 popstate calls.
  h.doReplace('/discover/islamic-dilemma/videos?speaker=sam-shamoun');
  const openStep = h.doPushHash('play=1');
  assert.equal(openStep.local, true);
  assert.equal(h.guard.onLocalHash, true);

  h.back();
  assert.equal(h.getAstroCalls(), 0);
  assert.equal(localCalls, 1);
  assert.equal(h.guard.onLocalHash, false);

  // Flow A: Forward onto stale #play=1 entry -> strip hash clears raLocalHash -> filter -> next Back hits Astro.
  h.forward();
  assert.equal(h.getAstroCalls(), 0);
  h.doReplace('/discover/islamic-dilemma/videos?speaker=sam-shamoun');
  assert.equal(h.guard.onLocalHash, false);
  assert.equal(Boolean(h.history.state.raLocalHash), false);
  h.doReplace('/discover/islamic-dilemma/videos?speaker=david-wood');
  h.back();
  assert.equal(h.getAstroCalls(), 1);
  assert.equal(h.location.search, '?speaker=sam-shamoun');

  // Flow B: swap onto another page, Back onto stale #play=1 entry -> onLocalEntry sets onLocalHash -> strip resets it.
  h.triggerSwap('/discover/islamic-dilemma/videos?speaker=godlogic#play=1', { index: 2, raLocalHash: true });
  assert.equal(h.guard.onLocalHash, true);
  h.doReplace('/discover/islamic-dilemma/videos?speaker=godlogic');
  assert.equal(h.guard.onLocalHash, false);
  assert.equal(Boolean(h.history.state.raLocalHash), false);
  const nextStep = h.doPushHash('play=1');
  assert.equal(nextStep.local, false);
});

test('a pop while any Astro fetch is in flight reaches Astro so it can abort that fetch', () => {
  // Variant C: link click inside the open Reel, then Close/Back before the swap lands.
  const c = createHarness('/discover/islamic-dilemma/videos');
  c.doReplace('/discover/islamic-dilemma/videos?speaker=sam-shamoun');
  assert.equal(c.doPushHash('play=1').local, true);
  c.beforePreparation();
  c.back();
  assert.equal(c.getAstroCalls(), 1);
  assert.equal(c.guard.pendingSwap, false);
  assert.equal(c.guard.onLocalHash, false);

  // Variant D: same-path Back that Astro fetches (?search changed), then Forward onto a local entry.
  const d = createHarness('/discover/islamic-dilemma/videos?speaker=sam-shamoun');
  d.triggerSwap('/discover/islamic-dilemma/videos?speaker=david-wood', { index: 1 });
  d.doReplace('/discover/islamic-dilemma/videos?speaker=godlogic');
  assert.equal(d.doPushHash('play=1').local, true);
  d.back(); // local pop, intercepted
  assert.equal(d.getAstroCalls(), 0);
  d.back(); // normal pop: Astro starts a fetch
  assert.equal(d.getAstroCalls(), 1);
  d.beforePreparation();
  d.dispatchPopTo(2);
  assert.equal(d.getAstroCalls(), 2, 'Forward must reach Astro so it aborts the in-flight fetch');

  // Astro starts a new fetch for that pop; until it swaps, pops still reach Astro.
  d.beforePreparation();
  assert.equal(d.guard.pendingSwap, true);
  d.afterSwap();
  assert.equal(d.guard.pendingSwap, false);
  // After the swap lands, a local close pop is intercepted again.
  d.back();
  assert.equal(d.getAstroCalls(), 2);
});

test('a null-state pop during an Astro fetch keeps the fetch in flight', () => {
  // Astro ignores null-state pops, so the next pop must still reach it to abort the fetch.
  const h = createHarness('/v', null);
  h.history['pushState']({ index: 1, raLocalHash: true }, '', '/v#play=1');
  h.beforePreparation(new AbortController().signal);
  h.back(); // onto the null-state entry
  assert.equal(h.guard.pendingSwap, true);
  const before = h.getAstroCalls();
  h.forward(); // onto the local entry
  assert.equal(h.getAstroCalls(), before + 1, 'pop must reach Astro while its fetch is in flight');
});

test('a cross-page null-state pop does not mark a fetch in flight (Astro ignores it)', () => {
  const h = createHarness('/v', null);
  h.triggerSwap('/w', { index: 1 });
  h.back(); // onto the null-state /v entry
  assert.equal(h.guard.pendingSwap, false);
});

test('pushHash stays local while the current entry is a local hash entry, even with no filter change', () => {
  const h = createHarness('/p');
  h.triggerSwap('/p#play=1', { index: 1, raLocalHash: true });
  assert.equal(h.guard.search, h.location.search);
  assert.equal(h.guard.onLocalHash, true);
  assert.deepEqual(h.doPushHash('play=2'), { local: true });
});

test('subscribePopState calls fn once per local or normal pop and unsubscribes cleanly', () => {
  const h = createHarness('/v');
  const seen = [];
  const off = subscribePopState(h.window, h.guard, (ev) => seen.push(ev.state));
  h.doReplace('/v?speaker=a');
  h.doPushHash('play=1');
  h.back(); // local pop: through guard.listeners only
  assert.equal(seen.length, 1);
  h.history['pushState']({ index: 5 }, '', '/v?speaker=b');
  h.back(); // normal pop: through the window listener only
  assert.equal(seen.length, 2);
  off();
  h.forward();
  assert.equal(seen.length, 2);
  assert.equal(h.guard.listeners.size, 0);

  assert.equal(typeof subscribePopState(null, h.guard, () => {}), 'function');
  const noop = subscribePopState(h.window, h.guard, 'not a function');
  noop();
  assert.equal(h.guard.listeners.size, 0);
});

test('a superseded swap keeps the newer fetch in flight, so the next pop still reaches Astro', () => {
  const h = createHarness('/v?speaker=a');
  h.triggerSwap('/v?speaker=b', { index: 1 });
  h.doReplace('/v?speaker=z');
  assert.equal(h.doPushHash('play=1').local, true); // entry 2: local #play entry
  h.dispatchPopTo(1); // local close pop: intercepted
  // Back to entry 0: Astro fetches (ac1); Forward to entry 1 aborts it and fetches again (ac2).
  const ac1 = new AbortController();
  h.dispatchPopTo(0);
  h.beforePreparation(ac1.signal);
  const ac2 = new AbortController();
  ac1.abort();
  h.dispatchPopTo(1);
  h.beforePreparation(ac2.signal);
  // Astro still swaps in the aborted entry 0 page.
  h.beforeSwap(ac1.signal, { pathname: '/v', search: '?speaker=a' });
  h.afterSwap();
  assert.equal(h.guard.pendingSwap, true);
  assert.equal(h.guard.search, '?speaker=a');
  const before = h.getAstroCalls();
  h.dispatchPopTo(2); // Forward onto the local #play entry while ac2 is in flight
  assert.equal(h.getAstroCalls(), before + 1, 'pop must reach Astro so it can abort ac2');
});

test('a superseded swap of another page, while the URL moved on to a local #play entry, is not a local entry', () => {
  // /other shares the query of the #play entry, so only the pathname tells them apart.
  const h = createHarness('/other?speaker=a');
  h.triggerSwap('/v', { index: 1 });
  h.doReplace('/v?speaker=a');
  assert.equal(h.doPushHash('play=1').local, true); // entry 2: local #play entry
  // Back to /other: Astro fetches it. Forward onto #play: same-page #hash, Astro aborts without a fetch.
  const ac = new AbortController();
  h.dispatchPopTo(0);
  h.beforePreparation(ac.signal);
  h.dispatchPopTo(2);
  ac.abort();
  // The aborted /other swap still lands.
  h.beforeSwap(ac.signal, { pathname: '/other', search: '?speaker=a' });
  h.afterSwap();
  assert.equal(h.guard.pathname, '/other');
  assert.equal(h.guard.onLocalHash, false, 'URL is on /v, not on the swapped /other entry');
  const before = h.getAstroCalls();
  h.dispatchPopTo(0);
  assert.equal(h.getAstroCalls(), before + 1, 'Back onto /other must reach Astro');

  // Same path, other query: Back to ?speaker=a fetches, Forward onto the #play entry aborts it, and
  // the aborted ?speaker=a swap still lands while the URL is on ?speaker=z#play=1.
  const s = createHarness('/v?speaker=a');
  s.triggerSwap('/v?speaker=b', { index: 1 });
  s.doReplace('/v?speaker=z');
  assert.equal(s.doPushHash('play=1').local, true); // entry 2
  s.dispatchPopTo(1); // local close pop: intercepted
  const ac2 = new AbortController();
  s.dispatchPopTo(0);
  s.beforePreparation(ac2.signal);
  s.dispatchPopTo(2);
  ac2.abort();
  s.beforeSwap(ac2.signal, { pathname: '/v', search: '?speaker=a' });
  s.afterSwap();
  assert.equal(s.guard.search, '?speaker=a');
  assert.equal(s.guard.onLocalHash, false, 'URL is on ?speaker=z, not on the swapped ?speaker=a entry');
});
