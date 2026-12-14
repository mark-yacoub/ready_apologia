export const WATCHED_STORAGE_KEY = 'ra:watched:v1';
const WATCHED_CHANGE_EVENT = 'ra:watched-change';
export const MAX_WATCHED_IDS = 5000;

function resolveStorage(storage) {
  if (storage !== undefined) return storage;
  try {
    if (typeof globalThis !== 'undefined' && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

function normalizeId(videoId) {
  if (typeof videoId !== 'string') return '';
  return videoId.trim();
}

function dedupeIds(rawList) {
  if (!Array.isArray(rawList)) return [];
  const seen = new Set();
  const result = [];
  for (const item of rawList) {
    const id = normalizeId(item);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    result.push(id);
  }
  return result.length > MAX_WATCHED_IDS
    ? result.slice(result.length - MAX_WATCHED_IDS)
    : result;
}

function notifyWatchedChange() {
  try {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
      window.dispatchEvent(new CustomEvent(WATCHED_CHANGE_EVENT));
    }
  } catch {
    // Ignore dispatch errors in restricted environments
  }
}

function readWatchedList(storage) {
  const store = resolveStorage(storage);
  if (!store || typeof store.getItem !== 'function') return [];
  try {
    const raw = store.getItem(WATCHED_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return dedupeIds(parsed);
  } catch {
    return [];
  }
}

export function getWatchedSet(storage) {
  return new Set(readWatchedList(storage));
}

export function markVideoWatched(videoId, storage) {
  const id = normalizeId(videoId);
  if (!id) return false;
  const store = resolveStorage(storage);
  if (!store || typeof store.setItem !== 'function') return false;
  try {
    const current = readWatchedList(store).filter((existing) => existing !== id);
    current.push(id);
    const trimmed = current.length > MAX_WATCHED_IDS
      ? current.slice(current.length - MAX_WATCHED_IDS)
      : current;
    store.setItem(WATCHED_STORAGE_KEY, JSON.stringify(trimmed));
    if (storage === undefined) notifyWatchedChange();
    return true;
  } catch {
    return false;
  }
}

export function subscribeWatched(listener) {
  if (typeof window === 'undefined' || typeof listener !== 'function') {
    return () => {};
  }
  const onLocal = () => listener(getWatchedSet());
  const onStorage = (e) => {
    if (!e || e.key === WATCHED_STORAGE_KEY || e.key === null) {
      listener(getWatchedSet());
    }
  };
  window.addEventListener(WATCHED_CHANGE_EVENT, onLocal);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(WATCHED_CHANGE_EVENT, onLocal);
    window.removeEventListener('storage', onStorage);
  };
}
