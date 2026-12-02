/**
 * Pure slug, monogram, sorting, and filtering helpers shared by build-time loaders,
 * unit tests, and hub browser logic.
 */

import { DISPLAY_GROUP_BY_ID } from './config.js';

/** Convert a dataset profile id (snake_case) to its stable lowercase URL slug. */
export function profileSlug(id) {
  return String(id || '')
    .trim()
    .toLowerCase()
    .replace(/_/g, '-')
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Derive a refined 1–2 letter archival monogram for portrait cards (no faces/illustrations).
 * Handles Arabic prefixes ("al-", "Umm ", "Bint ", leading ʿayn/hamza).
 */
export function profileMonogram(nameEn) {
  const raw = String(nameEn || '').trim();
  if (!raw) return '·';
  // Drop parenthetical alternates
  const main = raw.replace(/\s*\([^)]*\)/g, '').trim();
  const parts = main.split(/\s+/).filter(Boolean);
  if (!parts.length) return '·';

  const stripAl = (w) => w.replace(/^(?:al-|Al-)/, '');
  const cleanFirst = stripAl(parts[0]);

  // "Umm Salamah" -> "US", "Umm Habibah" -> "UH"
  if (/^umm$/i.test(parts[0]) && parts[1]) {
    const second = stripAl(parts[1]);
    return `U${firstLetter(second)}`.toUpperCase();
  }
  // "Bint Jundub" -> "BJ"
  if (/^bint$/i.test(parts[0]) && parts[1]) {
    const second = stripAl(parts[1]);
    return `B${firstLetter(second)}`.toUpperCase();
  }
  // Descriptive anonymous titles ("Slave-girl ...", "Unnamed ...")
  if (/^(?:slave-girl|unnamed|ansari)/i.test(parts[0])) {
    return parts.length > 1
      ? `${firstLetter(parts[0])}${firstLetter(stripAl(parts[1]))}`.toUpperCase()
      : firstLetter(parts[0]).toUpperCase();
  }

  // Known Arabic digraphs for handsome typographic monograms
  const digraphs = ['Kh', 'Sh', 'Th', 'Gh', 'Dh', 'ʿĀ', 'ʾĀ'];
  for (const dg of digraphs) {
    if (cleanFirst.startsWith(dg) || cleanFirst.toLowerCase().startsWith(dg.toLowerCase())) {
      return dg;
    }
  }

  // Otherwise first letter + second non-bint/ibn name initial if available, or first 2 chars
  const meaningfulSecond = parts.slice(1).find((w) => !/^(?:bint|ibn|ab[iī]|al-)$/i.test(w));
  if (meaningfulSecond && parts[0].length <= 5) {
    return `${firstLetter(cleanFirst)}${firstLetter(stripAl(meaningfulSecond))}`;
  }
  // Clean 1–2 letter start preserving leading ʿayn if present
  if (cleanFirst.startsWith('ʿ') || cleanFirst.startsWith('ʾ')) {
    return cleanFirst.slice(0, 2);
  }
  return cleanFirst.slice(0, 2);
}

function firstLetter(word) {
  const s = String(word || '').replace(/^[ʿʾ'’]+/, '');
  return s ? s.slice(0, 1) : '';
}

/**
 * Null-safe comparator: unknown/null/empty sort values ALWAYS push to the bottom,
 * regardless of ascending or descending direction. Ties fall back to `default_order`.
 */
export function sortProfiles(profiles, key = 'default_order', dir = 'asc') {
  const mult = dir === 'desc' ? -1 : 1;
  return [...profiles].sort((a, b) => {
    if (key === 'default_order') {
      const ga = DISPLAY_GROUP_BY_ID[a.display_group]?.rank ?? 99;
      const gb = DISPLAY_GROUP_BY_ID[b.display_group]?.rank ?? 99;
      if (ga !== gb) return ga - gb;
      return (a.default_order ?? 999) - (b.default_order ?? 999);
    }

    const va = a[key];
    const vb = b[key];
    const aNull = va === null || va === undefined || va === '';
    const bNull = vb === null || vb === undefined || vb === '';
    if (aNull && bNull) return (a.default_order ?? 999) - (b.default_order ?? 999);
    if (aNull) return 1;
    if (bNull) return -1;

    if (typeof va === 'string' || typeof vb === 'string') {
      const cmp = String(va).localeCompare(String(vb), 'en', { sensitivity: 'base' });
      if (cmp !== 0) return cmp * mult;
    } else {
      const diff = Number(va) - Number(vb);
      if (diff !== 0) return diff * mult;
    }
    return (a.default_order ?? 999) - (b.default_order ?? 999);
  });
}

/**
 * Filter profiles by group, source tier, Qurʾān links, and free-text query.
 */
export function filterProfiles(profiles, { group = 'all', tier = 'all', quranOnly = false, query = '' } = {}) {
  const q = normalizeSearch(query);
  return profiles.filter((p) => {
    if (group && group !== 'all' && p.display_group !== group) return false;
    if (tier && tier !== 'all' && p.source_tier !== tier) return false;
    if (quranOnly && !p.has_quran_links) return false;
    if (q) {
      const hay = normalizeSearch([
        p.name_en,
        p.name_plain,
        ...(p.kunyah_and_titles || []),
        p.card_hook,
        p.tribe_short || '',
        p.prior_marital_status_display || '',
      ].join(' '));
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function normalizeSearch(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[ʿʾ'’`]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** Deterministic FNV-1a shard bucket (shared by scripts/import_wives.js and client.js). */
export function sourceShardIndex(evidenceId, shardCount = 1) {
  const n = Math.max(1, Number(shardCount) || 1);
  if (n <= 1) return 0;
  const str = String(evidenceId || '');
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % n;
}

