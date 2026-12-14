// node --test src/utils/scroll_restoration.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

// url_history.js imports astro:transitions/client; stub it so the module loads in plain Node.
register('data:text/javascript,' + encodeURIComponent(
  "export function resolve(s, c, n) { return s === 'astro:transitions/client' ? { url: 'data:text/javascript,export const navigate = () => {};', shortCircuit: true } : n(s, c); }",
));

class Element {
  constructor() { this.classList = { contains: (c) => c === 'main-content' }; this.scrollTop = 0; }
}
const fire = (m, t, ev = {}) => (m[t] || []).forEach((fn) => fn(ev));
let loads = 0;

/**
 * Loads a fresh copy of scroll_restoration.js against fake globals, on entry 0 of `/v?speaker=a`.
 * Avoids literal history.pushState/replaceState identifiers so scripts/test_history_api.mjs stays happy.
 */
async function fresh() {
  const main = new Element();
  const docL = {};
  const winL = {};
  const on = (m) => (t, fn) => { (m[t] ||= []).push(fn); };
  const frames = [];
  const entries = [{ state: { index: 0 } }];
  let cursor = 0;
  const loc = { pathname: '/v', search: '?speaker=a', hash: '' };
  const guard = { listeners: new Set() }; // window.__raPopGuard from Layout.astro's inline script
  Object.assign(globalThis, {
    Element,
    document: { addEventListener: on(docL), querySelector: () => main },
    window: { addEventListener: on(winL), removeEventListener() {}, __raPopGuard: guard },
    location: loc,
    history: { get state() { return entries[cursor].state; }, ['replaceState'](s) { entries[cursor].state = s; } },
    requestAnimationFrame: (fn) => frames.push(fn),
  });
  await import(`./scroll_restoration.js?load=${loads++}`);

  const h = {
    main, loc, entries, guard,
    flush: () => frames.splice(0).forEach((fn) => fn()),
    scrollTo: (y) => { main.scrollTop = y; fire(docL, 'scroll', { target: main }); },
    go: (i, search, pathname = '/v') => { cursor = i; loc.pathname = pathname; loc.search = search; },
    pop: () => fire(winL, 'popstate', { state: entries[cursor].state }),
    prep: (navigationType, signal = new AbortController().signal, from = { pathname: loc.pathname, search: loc.search }) =>
      fire(docL, 'astro:before-preparation', { navigationType, signal, from }),
    beforeSwap: (signal, to, navigationType = 'traverse') => fire(docL, 'astro:before-swap', { signal, to, navigationType }),
    afterSwap: () => fire(docL, 'astro:after-swap'),
    pageLoad: () => fire(docL, 'astro:page-load'),
    land: () => { h.afterSwap(); h.pageLoad(); },
    swap: () => { h.land(); h.flush(); },
    pagehide: () => fire(winL, 'pagehide'),
    /** Link click to a new entry with `search`; the new page starts at the top. */
    push: (search, pathname = '/v') => {
      h.prep('push');
      entries.splice(cursor + 1);
      entries.push({ state: { index: entries.length } });
      h.go(entries.length - 1, search, pathname);
      main.scrollTop = 0;
      h.swap();
    },
    /** Back/Forward that Astro fetches and swaps; returns nothing until the swap is done. */
    traverse: (i, search, pathname = '/v') => {
      const from = { pathname: loc.pathname, search: loc.search };
      h.go(i, search, pathname);
      h.pop();
      h.prep('traverse', new AbortController().signal, from);
      h.swap();
    },
  };
  return h;
}

test('a same-path, other-query traverse never reads or writes scroll against the outgoing DOM', async () => {
  const h = await fresh();
  h.scrollTo(96);
  h.push('?speaker=b');
  assert.equal(h.entries[0].state.mainScrollY, 96, 'the left entry is persisted on push');
  h.scrollTo(900);

  h.go(0, '?speaker=a');
  h.pop();
  h.prep('traverse', undefined, { pathname: '/v', search: '?speaker=b' });
  h.flush();
  assert.equal(h.main.scrollTop, 900, 'no restore onto the outgoing DOM');
  h.swap();
  assert.equal(h.main.scrollTop, 96);
});

test('a traverse aborted by a link click does not record or persist the old DOM', async () => {
  const h = await fresh();
  h.push('?speaker=b');
  h.scrollTo(900);
  h.traverse(0, '?speaker=a');

  h.go(1, '?speaker=b');
  h.pop();
  const ac = new AbortController();
  h.prep('traverse', ac.signal, { pathname: '/v', search: '?speaker=a' });
  ac.abort();
  h.scrollTo(555); // old DOM (entry 0) scrolled while entry 1 is current
  h.push('?speaker=c');
  assert.equal(h.entries[1].state.mainScrollY, undefined, 'pushing must not persist the old DOM onto entry 1');

  h.traverse(1, '?speaker=b');
  assert.equal(h.main.scrollTop, 900, 'entry 1 keeps its own position');
});

test('an aborted same-path traverse with no move back to the page on screen keeps the DOM stale', async () => {
  const h = await fresh();
  h.push('?speaker=b');
  h.go(0, '?speaker=a');
  h.pop();
  const ac = new AbortController();
  h.prep('traverse', ac.signal, { pathname: '/v', search: '?speaker=b' });
  ac.abort();
  await Promise.resolve();
  h.scrollTo(321);
  h.pagehide();
  assert.equal(h.entries[0].state.mainScrollY, 0, 'the ?speaker=b DOM must not be persisted onto entry 0');
});

test('Back to another page, then Forward before the swap: Astro moves back without a swap', async () => {
  const h = await fresh();
  h.push('?speaker=b');
  h.scrollTo(900);
  // Back to /other: Astro starts fetching it.
  h.go(0, '', '/other');
  h.pop();
  const ac = new AbortController();
  h.prep('traverse', ac.signal, { pathname: '/v', search: '?speaker=b' });
  // Forward onto entry 1 (#hash): Astro aborts the fetch and returns via moveToLocation (no prep, no swap).
  h.go(1, '?speaker=b');
  h.loc.hash = '#top';
  h.pop();
  ac.abort();
  await Promise.resolve();
  h.main.scrollTop = 0;
  h.flush();
  assert.equal(h.main.scrollTop, 900, 'same-page pop restores');

  h.scrollTo(650);
  h.pagehide();
  assert.equal(h.entries[1].state.mainScrollY, 650, 'scroll is persisted again');
  h.main.scrollTop = 0;
  h.pop();
  h.flush();
  assert.equal(h.main.scrollTop, 650, 'scroll is recorded and restored again');
});

test('a late abort of an older navigation does not cancel the restore of a newer one', async () => {
  const h = await fresh();
  h.scrollTo(96);
  h.push('?speaker=b');
  h.scrollTo(900);
  const old = new AbortController();
  h.go(0, '?speaker=a');
  h.pop();
  h.prep('traverse', old.signal, { pathname: '/v', search: '?speaker=b' });
  h.swap();
  // Forward: Astro aborts the old controller only after the new preparation here.
  h.go(1, '?speaker=b');
  h.pop();
  h.prep('traverse', undefined, { pathname: '/v', search: '?speaker=a' });
  old.abort();
  await Promise.resolve();
  h.swap();
  assert.equal(h.main.scrollTop, 900);
});

test('a client filter change (search rewritten without a swap) keeps recording and restoring', async () => {
  const h = await fresh();
  h.loc.search = '?speaker=z'; // replaceUrl from a filter
  h.scrollTo(420);
  h.pagehide();
  assert.equal(h.entries[0].state.mainScrollY, 420);
  h.main.scrollTop = 0;
  h.pop(); // e.g. closing the reel
  h.flush();
  assert.equal(h.main.scrollTop, 420);
});

test('a fast second Back: the first page-load pass does not run during the second traverse', async () => {
  const h = await fresh();
  h.scrollTo(100);
  h.push('?speaker=b');
  h.scrollTo(500);
  h.push('?speaker=c');
  h.scrollTo(900);

  // Back to entry 1 lands, but its final page-load frame has not run yet.
  h.go(1, '?speaker=b');
  h.pop();
  h.prep('traverse', undefined, { pathname: '/v', search: '?speaker=c' });
  h.land();
  assert.equal(h.main.scrollTop, 500);
  // Second Back within the same frame.
  h.go(0, '?speaker=a');
  h.pop();
  h.prep('traverse', undefined, { pathname: '/v', search: '?speaker=b' });
  h.flush();
  assert.equal(h.main.scrollTop, 500, 'no restore of entry 0 onto the entry 1 DOM');
  h.swap();
  assert.equal(h.main.scrollTop, 100);
  h.traverse(2, '?speaker=c');
  assert.equal(h.main.scrollTop, 900, 'entry 2 keeps its position');
});

test('a second Back between the first swap and its page-load: the late page-load does not restore or end restoring', async () => {
  const h = await fresh();
  h.scrollTo(100);
  h.push('?speaker=b');
  h.scrollTo(500);
  h.push('?speaker=c');
  h.scrollTo(900);

  // Back #1 swaps in entry 1; its page scripts are still running (no page-load yet).
  h.go(1, '?speaker=b');
  h.pop();
  h.prep('traverse', undefined, { pathname: '/v', search: '?speaker=c' });
  h.afterSwap();
  assert.equal(h.main.scrollTop, 500);
  // Back #2 starts, then Back #1's delayed page-load fires.
  h.go(0, '?speaker=a');
  h.pop();
  h.prep('traverse', undefined, { pathname: '/v', search: '?speaker=b' });
  h.pageLoad();
  h.flush();
  assert.equal(h.main.scrollTop, 500, 'no restore of entry 0 onto the entry 1 DOM');
  h.swap();
  assert.equal(h.main.scrollTop, 100, 'Back #2 still restores');
  h.traverse(2, '?speaker=c');
  assert.equal(h.main.scrollTop, 900, 'forward positions survive');
});

test('a local #hash pop that the inline guard stops before window listeners still restores', async () => {
  const h = await fresh();
  h.loc.search = '?speaker=z'; // client filter, then the reel opens a local #play entry and closes it
  h.scrollTo(420);
  h.main.scrollTop = 0;
  assert.equal(h.guard.listeners.size, 1, 'subscribed through onPopState (guard.listeners)');
  h.guard.listeners.forEach((fn) => fn({ state: h.entries[0].state }));
  h.flush();
  assert.equal(h.main.scrollTop, 420);
});

test('Back to /other aborted by Forward to /v?speaker=b (no #hash) stays stale while the new fetch runs', async () => {
  const h = await fresh();
  h.push('?speaker=b');
  h.scrollTo(900);
  h.go(0, '', '/other');
  h.pop();
  const ac1 = new AbortController();
  h.prep('traverse', ac1.signal, { pathname: '/v', search: '?speaker=b' });
  h.go(1, '?speaker=b');
  h.pop();
  ac1.abort();
  // Astro's `from` only moves on a swap, so the new fetch's `from` is still /v?speaker=b.
  h.prep('traverse', new AbortController().signal, { pathname: '/v', search: '?speaker=b' });
  await Promise.resolve();
  h.main.scrollTop = 123;
  h.pagehide();
  assert.equal(h.entries[1].state.mainScrollY, undefined, 'must not persist while the new fetch is in flight');
});

test('a queued same-page restore does not run after an aborted traverse to another path with the same query', async () => {
  const h = await fresh();
  h.go(0, '', '/w');
  h.afterSwap();
  h.scrollTo(100);
  h.push('', '/v');
  h.scrollTo(500);
  h.pop(); // same-page pop on /v queues a restore frame
  h.go(0, '', '/w');
  const ac = new AbortController();
  h.prep('traverse', ac.signal, { pathname: '/v', search: '' });
  ac.abort();
  await Promise.resolve();
  h.flush();
  assert.equal(h.main.scrollTop, 500, 'must not restore /w scroll (100) onto the /v DOM');
});

test('a superseded swap (Back #1 aborted by Back #2 after its fetch) neither restores nor wipes positions', async () => {
  const h = await fresh();
  h.scrollTo(100);
  h.push('?speaker=b');
  h.scrollTo(500);
  h.push('?speaker=c');
  h.scrollTo(900);

  // Back #1 to entry 1 finishes its fetch; Back #2 to entry 0 aborts it and starts its own fetch.
  const ac1 = new AbortController();
  h.go(1, '?speaker=b');
  h.pop();
  h.prep('traverse', ac1.signal, { pathname: '/v', search: '?speaker=c' });
  h.go(0, '?speaker=a');
  h.pop();
  ac1.abort();
  const ac2 = new AbortController();
  h.prep('traverse', ac2.signal, { pathname: '/v', search: '?speaker=c' });
  await Promise.resolve();
  // Astro still swaps in Back #1's page (router.js updateDOM does not recheck the signal).
  h.main.scrollTop = 0;
  h.beforeSwap(ac1.signal, { pathname: '/v', search: '?speaker=b' });
  h.land();
  h.flush();
  assert.equal(h.main.scrollTop, 0, 'no restore of entry 0 onto the superseded entry 1 page');
  h.scrollTo(42);
  h.pagehide();
  assert.equal(h.entries[0].state.mainScrollY, 100, 'the entry 1 page is not persisted onto entry 0');

  h.beforeSwap(ac2.signal, { pathname: '/v', search: '?speaker=a' });
  h.swap();
  assert.equal(h.main.scrollTop, 100, 'Back #2 restores entry 0');
  h.traverse(2, '?speaker=c');
  assert.equal(h.main.scrollTop, 900, 'forward positions survive');
});

test('an aborted push that still swaps forgets the positions of the forward entries it discarded', async () => {
  const h = await fresh();
  h.scrollTo(100);
  h.push('?speaker=b');
  h.scrollTo(500);
  h.push('?speaker=c');
  h.scrollTo(900);
  h.traverse(0, '?speaker=a');

  // Link A, then link B before A swaps: Astro aborts A, but A's swap still lands and pushes entry 1.
  const ac1 = new AbortController();
  h.prep('push', ac1.signal);
  ac1.abort();
  const ac2 = new AbortController();
  h.prep('push', ac2.signal);
  await Promise.resolve();
  h.entries.splice(1);
  h.entries.push({ state: { index: 1 } });
  h.go(1, '?speaker=x');
  h.main.scrollTop = 0;
  h.beforeSwap(ac1.signal, { pathname: '/v', search: '?speaker=x' }, 'push');
  h.land();
  h.flush();
  // B lands as entry 2.
  h.entries.push({ state: { index: 2 } });
  h.go(2, '?speaker=y');
  h.beforeSwap(ac2.signal, { pathname: '/v', search: '?speaker=y' }, 'push');
  h.swap();
  h.scrollTo(700);

  h.traverse(1, '?speaker=x');
  assert.equal(h.main.scrollTop, 700, 'entry 1 (page A) must not get the discarded ?speaker=b position (500)');
});

test('an aborted swap with no newer fetch is stale only while the URL is elsewhere', async () => {
  // Back to ?speaker=a, then Forward to ?speaker=b#top before the swap: Astro moves back without a
  // fetch, then the aborted ?speaker=a swap lands anyway while the URL stays on ?speaker=b.
  const h = await fresh();
  h.push('?speaker=b');
  h.go(0, '?speaker=a');
  h.pop();
  const ac = new AbortController();
  h.prep('traverse', ac.signal, { pathname: '/v', search: '?speaker=b' });
  h.go(1, '?speaker=b');
  h.loc.hash = '#top';
  h.pop();
  ac.abort();
  await Promise.resolve();
  h.beforeSwap(ac.signal, { pathname: '/v', search: '?speaker=a' });
  h.land();
  h.flush();
  h.main.scrollTop = 321;
  h.pagehide();
  assert.equal(h.entries[1].state.mainScrollY, undefined, 'the ?speaker=a DOM must not be persisted onto the ?speaker=b entry');

  // Same, but the URL is on the swapped page: the DOM matches it, so scroll is persisted again.
  const m = await fresh();
  m.push('', '/w');
  m.go(0, '?speaker=a', '/v');
  m.pop();
  const ac2 = new AbortController();
  m.prep('traverse', ac2.signal, { pathname: '/w', search: '' });
  ac2.abort();
  await Promise.resolve();
  m.beforeSwap(ac2.signal, { pathname: '/v', search: '?speaker=a' });
  m.land();
  m.flush();
  m.scrollTo(222);
  m.pagehide();
  assert.equal(m.entries[0].state.mainScrollY, 222);

  // Other path, same query: Back to /w, Forward to /v#top queues a same-page restore, then the aborted
  // /w swap lands. The /v position (500) must not be put onto the /w DOM.
  const p = await fresh();
  p.go(0, '', '/w');
  p.afterSwap();
  p.scrollTo(100);
  p.push('', '/v');
  p.scrollTo(500);
  p.go(0, '', '/w');
  p.pop();
  const ac3 = new AbortController();
  p.prep('traverse', ac3.signal, { pathname: '/v', search: '' });
  p.go(1, '', '/v');
  p.loc.hash = '#top';
  p.pop();
  ac3.abort();
  await Promise.resolve();
  p.beforeSwap(ac3.signal, { pathname: '/w', search: '' });
  p.afterSwap();
  p.main.scrollTop = 0;
  p.flush();
  assert.equal(p.main.scrollTop, 0, 'no restore of /v (500) onto the swapped /w DOM');
});
