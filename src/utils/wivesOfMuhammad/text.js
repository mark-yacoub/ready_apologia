/**
 * Pure text helpers for "Meet the Wives of Muhammad".
 *
 * Ownership rule:
 *   - `toAD` and `cleanReaderNote` normalise OUR authored prose (overview, sections, facts,
 *     notes). They run once, at import time (`scripts/import_wives.js`). They never touch
 *     quoted primary-source records (`ar` / `en` / `records[]`), which stay verbatim.
 *   - `formatTribeShort`, `formatShortYear`, `formatDuration` derive compact display labels
 *     from attested fields. They only shorten (drop clauses / parentheticals); they never
 *     introduce words that are not in the source field (unit-tested).
 */

/** "c. 619 CE" -> "c. AD 619"; any remaining "CE" -> "AD". Our prose only. */
export function toAD(str) {
  return String(str ?? '')
    .replace(/\b(\d{3,4}(?:[–-]\d{2,4})?)\s*CE\b/g, 'AD $1')
    .replace(/\bCE\b/g, 'AD');
}

/** Remove internal pipeline wording ("Tier A/B", "local corpora", markdown emphasis, code spans). */
export function cleanReaderNote(str) {
  const tiers = (_, conj, noun) =>
    `consulted canonical hadith ${conj === '/' ? 'and' : conj.toLowerCase()} early biographical ${/^corpora$/i.test(noun) ? 'sources' : noun}`;
  return String(str ?? '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/(^|[^\w*])\*([^*\s][^*]*?)\*(?![\w*])/g, '$1$2')
    .replace(/\b(?:(?:local|allowed)\s+)?Tier A\s*(or|and|\/)\s*Tier B\s+(?:local\s+)?(?:primary\s+)?(corpora|sources?|works?|spans?)\b/gi, tiers)
    .replace(/\bTier A\/B\b/gi, 'canonical and early biographical')
    .replace(/\bTier A\b/gi, 'canonical hadith and Qurʾān')
    .replace(/\bTier B\b/gi, 'early biographical')
    .replace(/\bin the local corpus\b/gi, 'in the consulted primary sources')
    .replace(/\blocal corpora\b/gi, 'consulted primary sources')
    .replace(/`([^`]+)`/g, '$1');
}

/** Normalise one piece of our authored prose for display. */
export function ourText(str) {
  return cleanReaderNote(toAD(str));
}

/** Compact tribe/origin label: first clause, no parentheticals, long nasab chains cut to the clan name. */
export function formatTribeShort(raw) {
  const s = String(raw ?? '').trim();
  if (!s) return '';
  let clean = s
    .replace(/\s*\([^)]*\)/g, '')
    .replace(/\s*\([^)]*$/, '')
    .split(';')[0]
    .replace(/,\s*(?:a\s+clan|a\s+branch|specifically|residing|from|listed|married|her\s+people)\b.*$/i, '')
    .replace(/\s+on\s+her\s+father['’]s.*$/i, '')
    .trim();
  if (/^Egyptian Copt/i.test(clean)) return 'Egyptian Copt';
  const qm = clean.match(/^Quraysh\s*[—–,-]\s*(?:clan\s+of\s+)?(Ban[uū]\s+[^\s,]+)/i);
  if (qm) return `Quraysh (${qm[1]})`;
  const bm = clean.match(/^(Ban[uū]\s+(?:al-)?[^\s,]+)\s+ibn\s+/i);
  if (bm && clean.length > 32) return bm[1];
  return clean.replace(/[\s,;:–—-]+$/, '').trim();
}

/** Compact year: "c. AD 619" / "8 AH" from an already-normalised fact display. */
export function formatShortYear(fact) {
  if (!fact || fact.basis === 'unknown' || !fact.display) return '';
  const s = String(fact.display).replace(/\s*\([^)]*\)/g, '');
  const ad = s.match(/(?:c\.\s*)?AD\s*\d{3,4}(?:[–-]\d{2,4})?/);
  if (ad) return ad[0];
  const ah = s.match(/\b\d{1,2}\s*AH\b/);
  return ah ? ah[0] : '';
}

/** "0.67" -> "8 mos", "5.33" -> "5.3 yrs", "13" -> "13 yrs". */
export function formatDuration(years) {
  if (years == null || Number.isNaN(Number(years))) return '';
  const y = Number(years);
  if (y < 1) return `${Math.round(y * 12)} mos`;
  return `${Number.isInteger(y) ? y : y.toFixed(1)} yrs`;
}
