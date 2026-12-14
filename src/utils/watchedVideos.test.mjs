// node --test src/utils/watchedVideos.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_WATCHED_IDS,
  WATCHED_STORAGE_KEY,
  getWatchedSet,
  markVideoWatched,
  subscribeWatched,
} from './watchedVideos.js';

function createMemoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
  };
}

test('markVideoWatched and getWatchedSet round-trip cleanly', () => {
  const store = createMemoryStorage();
  assert.equal(getWatchedSet(store).size, 0);

  assert.equal(markVideoWatched('abc123', store), true);
  assert.equal(markVideoWatched('def456', store), true);
  assert.equal(markVideoWatched('  abc123  ', store), true);

  assert.deepEqual([...getWatchedSet(store)], ['def456', 'abc123']);
});

test('enforces MAX_WATCHED_IDS cap keeping the most recently watched clips', () => {
  const store = createMemoryStorage();
  const initial = Array.from({ length: MAX_WATCHED_IDS }, (_, i) => `v${i}`);
  store.setItem(WATCHED_STORAGE_KEY, JSON.stringify(initial));

  markVideoWatched('newest', store);
  const list = [...getWatchedSet(store)];
  assert.equal(list.length, MAX_WATCHED_IDS);
  assert.equal(list.includes('v0'), false);
  assert.equal(list[0], 'v1');
  assert.equal(list[list.length - 1], 'newest');
});

test('ignores invalid IDs and recovers cleanly from corrupt JSON or throwing storage', () => {
  const corrupt = createMemoryStorage({ [WATCHED_STORAGE_KEY]: '{not valid json' });
  assert.deepEqual([...getWatchedSet(corrupt)], []);
  assert.equal(markVideoWatched('', corrupt), false);
  assert.equal(markVideoWatched(null, corrupt), false);
  assert.equal(markVideoWatched('valid1', corrupt), true);
  assert.deepEqual([...getWatchedSet(corrupt)], ['valid1']);

  const throwingReadWrite = {
    getItem: () => { throw new Error('SecurityError'); },
    setItem: () => { throw new Error('QuotaExceededError'); },
  };
  assert.deepEqual([...getWatchedSet(throwingReadWrite)], []);
  assert.equal(getWatchedSet(throwingReadWrite).size, 0);
  assert.equal(markVideoWatched('abc', throwingReadWrite), false);
});

test('SSR-safe when localStorage and window are absent', () => {
  assert.equal(getWatchedSet(null).size, 0);
  assert.equal(markVideoWatched('abc', null), false);
  // Production callers pass no storage: the default path must also cope with no localStorage.
  const saved = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { value: undefined, configurable: true, writable: true });
  try {
    assert.equal(getWatchedSet().size, 0);
    assert.equal(markVideoWatched('abc'), false);
  } finally {
    if (saved) Object.defineProperty(globalThis, 'localStorage', saved);
    else delete globalThis.localStorage;
  }
  const unsubscribe = subscribeWatched(() => {});
  assert.equal(typeof unsubscribe, 'function');
  unsubscribe();
});

test('subscribeWatched hears same-tab marks and other-tab storage events for our key only', () => {
  const store = createMemoryStorage();
  globalThis.window = new EventTarget();
  globalThis.localStorage = store;
  try {
    const seen = [];
    const unsubscribe = subscribeWatched((set) => seen.push([...set]));
    markVideoWatched('a1');
    assert.deepEqual(seen, [['a1']]);
    window.dispatchEvent(Object.assign(new Event('storage'), { key: 'other-key' }));
    assert.equal(seen.length, 1);
    window.dispatchEvent(Object.assign(new Event('storage'), { key: WATCHED_STORAGE_KEY }));
    assert.equal(seen.length, 2);
    window.dispatchEvent(Object.assign(new Event('storage'), { key: null })); // localStorage.clear()
    assert.equal(seen.length, 3);
    unsubscribe();
    markVideoWatched('a2');
    assert.equal(seen.length, 3);
  } finally {
    delete globalThis.window;
    delete globalThis.localStorage;
  }
});
