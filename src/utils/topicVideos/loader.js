/**
 * Build-time SQLite loader for `/discover/<slug>/videos` and `/discover/christian-topics/<slug>`.
 * Uses node:sqlite via `src/db.js`; plain Node + Astro compatible.
 */
import { query } from '../../db.js';
import { FEATURED_BY_SLUG } from '../../data/apologists.js';
import { clipCredits, cmpSort, creditedPeople, resolveVerse } from '../apologistsLoader.js';
import {
  ALL_TOPIC_BY_SLUG,
  ALL_VIDEO_TOPICS,
  CHRISTIAN_HUB,
  CHRISTIAN_VIDEO_TOPICS,
  DISCOVER_TOPIC_BY_SLUG,
  topicRouteHref,
} from './config.js';
import { INITIAL_VISIBLE } from './view.js';

const MAX_VERSE_CHIPS = 3;

function normalizeSummary(text) {
  return String(text || '').replace(/\s+/g, ' ').trim();
}

function hasTable(tableName) {
  return query(
    "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = :name",
    { name: tableName },
  ).length > 0;
}

function hasColumn(tableName, colName) {
  return query(`PRAGMA table_info(${tableName})`).some((c) => c.name === colName);
}

let allTopicsCache = null;

function buildAllTopicVideos() {
  if (!hasTable('short_per_topic')) {
    return new Map();
  }

  const hasOriginal = hasColumn('shorts_metadata', 'original_url');
  const slugs = ALL_VIDEO_TOPICS.map((t) => t.slug);
  const placeholders = slugs.map((_, i) => `:t${i}`).join(', ');
  const topicParams = Object.fromEntries(slugs.map((s, i) => [`t${i}`, s]));

  const rows = query(
    `SELECT
      spt.topic_id,
      spt.composite_score,
      sm.video_id,
      sm.title,
      sm.summary,
      sm.rigor_score,
      sm.apologist_name,
      sm.speaker_slugs
      ${hasOriginal ? ', sm.original_url' : ''}
    FROM short_per_topic spt
    JOIN shorts_metadata sm ON sm.video_id = spt.video_id
    WHERE spt.is_primary = 1 AND spt.topic_id IN (${placeholders})
    ORDER BY
      spt.topic_id ASC,
      spt.composite_score DESC,
      sm.rigor_score DESC,
      sm.video_id ASC`,
    topicParams,
  );

  const neededVideoIds = new Set(rows.map((r) => r.video_id));
  const verseLinks = hasTable('short_per_verse') && neededVideoIds.size > 0
    ? query(`
        SELECT video_id, verse_id, ref_order, is_primary
        FROM short_per_verse
        ORDER BY video_id ASC, is_primary DESC, ref_order ASC
      `)
    : [];

  const verseInfoCache = new Map();
  const resolveCached = (verseId) => {
    if (!verseInfoCache.has(verseId)) {
      verseInfoCache.set(verseId, resolveVerse(verseId));
    }
    return verseInfoCache.get(verseId);
  };

  const linksByVideo = new Map();
  for (const l of verseLinks) {
    if (!neededVideoIds.has(l.video_id)) continue;
    const info = resolveCached(l.verse_id);
    if (!info) continue;
    if (!linksByVideo.has(l.video_id)) linksByVideo.set(l.video_id, []);
    linksByVideo.get(l.video_id).push({ l, info });
  }
  // Main passages first (is_primary DESC, ref_order ASC), then canonical verse order within a passage
  // (rows of a range like 1 Cor 15:3-8 share is_primary/ref_order), deduped by link, capped at 3 chips.
  const versesByVideo = new Map();
  for (const [videoId, list] of linksByVideo) {
    list.sort((a, b) => b.l.is_primary - a.l.is_primary
      || (a.l.ref_order || 0) - (b.l.ref_order || 0) || cmpSort(a.info.sort, b.info.sort));
    const vMap = new Map(list.map(({ info }) => [info.href, [info.label, info.href]]));
    versesByVideo.set(videoId, [...vMap.values()].slice(0, MAX_VERSE_CHIPS));
  }

  const topicsMap = new Map();
  for (const row of rows) {
    if (!ALL_TOPIC_BY_SLUG.has(row.topic_id)) continue;

    if (!topicsMap.has(row.topic_id)) {
      topicsMap.set(row.topic_id, {
        clips: [],
        seenVideos: new Set(),
        speakerCounts: new Map(),
      });
    }
    const bucket = topicsMap.get(row.topic_id);
    if (bucket.seenVideos.has(row.video_id)) continue;
    bucket.seenVideos.add(row.video_id);

    const credits = clipCredits(creditedPeople(row));
    const sp = [];
    const seenKeysInClip = new Set();
    for (const c of credits) {
      const { page } = c;
      const filterKey = page || c.slug;
      const filterLabel = page ? FEATURED_BY_SLUG.get(page).name : c.name;
      sp.push([page, c.name, filterKey]);
      if (filterKey && !seenKeysInClip.has(filterKey)) {
        seenKeysInClip.add(filterKey);
        const existing = bucket.speakerCounts.get(filterKey) || { k: filterKey, n: filterLabel, c: 0 };
        existing.c += 1;
        bucket.speakerCounts.set(filterKey, existing);
      }
    }

    const vs = versesByVideo.get(row.video_id) || [];

    const clip = {
      v: row.video_id,
      s: normalizeSummary(row.summary || row.title),
    };
    if (sp.length) clip.sp = sp;
    if (hasOriginal && /^https:\/\//.test(row.original_url || '')) clip.o = row.original_url;
    if (vs.length) clip.vs = vs;

    bucket.clips.push(clip);
  }

  // Clips stay in the SQL ORDER BY (composite_score, rigor_score, video_id); the client never re-sorts.
  return topicsMap;
}

function getAllTopicVideos() {
  allTopicsCache ??= buildAllTopicVideos();
  return allTopicsCache;
}

export function getTopicVideoCount(slug) {
  if (!DISCOVER_TOPIC_BY_SLUG.has(slug)) return 0;
  return getAllTopicVideos().get(slug)?.clips.length || 0;
}

export function buildTopicVideosPayload(slug) {
  const topic = ALL_TOPIC_BY_SLUG.get(slug);
  if (!topic) {
    throw new Error(`[topicVideos] unknown topic slug: "${slug}"`);
  }
  const bucket = getAllTopicVideos().get(slug);
  const clips = bucket ? bucket.clips : [];
  const speakers = bucket
    ? [...bucket.speakerCounts.values()].sort((a, b) => b.c - a.c || a.n.localeCompare(b.n))
    : [];

  return {
    slug: topic.slug,
    title: topic.title,
    articleHref: topic.layout === 'christian' ? CHRISTIAN_HUB.href : `/discover/${topic.slug}`,
    speakers,
    clips,
  };
}

export function pruneTopicVideosPayload(payload, initialLimit = INITIAL_VISIBLE) {
  return {
    ...payload,
    clips: payload.clips.slice(0, initialLimit),
  };
}

export function loadChristianTopicsHub(base = '') {
  const all = getAllTopicVideos();
  return CHRISTIAN_VIDEO_TOPICS.map((topic) => {
    const bucket = all.get(topic.slug);
    const clips = bucket ? bucket.clips : [];
    return {
      ...topic,
      count: clips.length,
      href: topicRouteHref(topic, base),
    };
  });
}
