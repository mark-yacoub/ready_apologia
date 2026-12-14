/**
 * Pure view logic for `/discover/<slug>/videos` and `/discover/christian-topics/<slug>`
 * shared by SSR, the React island, and unit tests. Zero DOM dependencies, zero Node APIs.
 *
 * All topic clips are primary-focus clips sorted automatically by argument strength
 * (composite_score DESC, rigor_score DESC).
 *
 * URL query params (canonical stays the bare topic route):
 *   ?speaker=<key>        filter by speaker key
 *   &unwatched=1          hide clips marked watched in localStorage
 */

import { toReelItems } from '../../components/reel/reelItems.js';

export const INITIAL_VISIBLE = 30;
export const PAGE_STEP = 30;

export function parseTopicFilters(search, { speakers = [] } = {}) {
  const q = new URLSearchParams(search || '');
  const validSpeakers = new Set((speakers || []).map((s) => s.k));

  const rawSpeaker = String(q.get('speaker') || '').trim();
  const speaker = validSpeakers.has(rawSpeaker) ? rawSpeaker : '';
  const unwatched = q.get('unwatched') === '1';

  return { speaker, unwatched };
}

export function serializeTopicFilters(state) {
  const q = new URLSearchParams();
  if (state?.speaker) q.set('speaker', state.speaker);
  if (state?.unwatched) q.set('unwatched', '1');
  const str = q.toString();
  return str ? `?${str}` : '';
}

export const isDefaultTopicFilter = (state) => !state?.speaker && !state?.unwatched;

/**
 * Compute speaker option counts (accounting for `unwatched` when active) and
 * `watchedInScope` for the active speaker slice.
 */
export function computeFilterCounts(clips, state = {}, speakers = [], watchedSet = null) {
  const all = Array.isArray(clips) ? clips : [];
  const activeSpeaker = state?.speaker || '';
  const hasWatched = Boolean(watchedSet && watchedSet.size > 0);
  const hideWatched = Boolean(state?.unwatched && hasWatched);

  let watchedInScope = 0;
  const bySpeakerUnwatched = new Map();

  for (const c of all) {
    const spList = c.sp || [];
    const matchesSpeaker = !activeSpeaker || spList.some((entry) => entry[2] === activeSpeaker);
    const isWatched = hasWatched && watchedSet.has(c.v);

    if (matchesSpeaker && isWatched) {
      watchedInScope += 1;
    }

    if (hideWatched && isWatched) continue;

    if (hideWatched) {
      const seenKeys = new Set();
      for (const entry of spList) {
        const key = entry[2];
        if (!key || seenKeys.has(key)) continue;
        seenKeys.add(key);
        bySpeakerUnwatched.set(key, (bySpeakerUnwatched.get(key) || 0) + 1);
      }
    }
  }

  const speakerOptions = [];
  for (const sp of speakers || []) {
    const c = hideWatched ? (bySpeakerUnwatched.get(sp.k) || 0) : sp.c;
    if (c > 0 || sp.k === activeSpeaker) {
      speakerOptions.push({ k: sp.k, n: sp.n, c });
    }
  }

  return { speakerOptions, watchedInScope };
}

export function computeTopicView(clips, state = {}, watchedSet = null) {
  const all = Array.isArray(clips) ? clips : [];
  const speaker = state.speaker || '';
  const hideWatched = Boolean(state.unwatched && watchedSet && watchedSet.size > 0);

  const filtered = all.filter((c) => {
    if (speaker && !(c.sp || []).some((entry) => entry[2] === speaker)) return false;
    if (hideWatched && watchedSet.has(c.v)) return false;
    return true;
  });

  // Payload clips are already in best-first SQL order (loader.js) and filter() keeps it.
  return { filtered };
}

export function buildTopicReelItems(filteredClips, { title, articleHref, base = '' }) {
  const rows = (filteredClips || []).map((c) => ({
    videoId: c?.v,
    apologistName: (c?.sp || []).map((x) => x[1]).filter(Boolean).join(', '),
    originalUrl: c?.o,
  }));
  return toReelItems(rows, { verseLabel: title, verseHref: articleHref ? `${base}${articleHref}` : undefined });
}
