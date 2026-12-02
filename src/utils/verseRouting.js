/**
 * Where Bible evidence lives on the site: the ONE place that decides which reader verse page an
 * evidence reference belongs to. Route generation (path_generator.js), the verse page, the chapter
 * reader's badges, video/verse-response links and the apologist pages all use it, so they agree.
 *
 * Evidence ids (contradictions, apologetics, videos, manuscript rows tagged 'MT') use MT/English
 * numbering; reader pages use LXX2012 numbering for the OT (see scripture_mapper.js). An id that
 * is not a verse in MT numbering at all (the LXX additions Dan 13-14 and Ps 151, or a mis-keyed
 * row) can only be meant in reader numbering, so it is read that way. The function names keep
 * "Mt" because MT ids are the normal case.
 *
 * For a canonical OT reference `book_c_v`:
 *   1. It has an LXX equivalent            -> the mapped LXX verse (Jonah 1:17 -> jon_2_1).
 *   2. It is not a verse in MT numbering   -> its own page under that number (dn_13_1, ps_151_1).
 *   3. The LXX lacks it and the reader has
 *      no verse with that number           -> its own page under the MT number (prv_22_6).
 *   4. The LXX lacks it but the reader uses
 *      that number for another verse        -> the page of its host verse (mtOnlyHostVerse: the
 *                                              neighbouring verse the LXX folds it into, e.g.
 *                                              1 Sam 13:1 -> the page of MT 13:2 = LXX 13:1).
 * NT and deuterocanonical references are identical in both numberings.
 *
 * mtIdsForReaderRoute is the inverse. It is derived from readerRouteForMt (it lists candidate
 * ids and keeps those that route to the page), so the two cannot disagree.
 * Server-side only (reads the reader text via scripture_service).
 */
import booksMeta from '../data/books_meta.json' with { type: 'json' };
import { hasLxxEquivalent, hasMtEquivalent, hasMtVerse, isDeuterocanonical, listMtOnlyVerses, mapLxxToMt, mapMtToLxx, mtOnlyHostVerse } from './scripture_mapper.js';
import { readerHasVerse } from './scripture_service.js';

const OT_BOOKS = new Set(booksMeta.ot.map(b => b.id));
const id = (r) => `${r.book}_${r.chapter}_${r.verse}`;
const split = (verseId) => {
  const parts = String(verseId || '').split('_');
  return parts.length === 3 ? { book: parts[0], chapter: parts[1], verse: parts[2] } : null;
};

/** True for references that need MT -> LXX handling (canonical OT books). */
function isCanonicalOt(book) {
  return OT_BOOKS.has(book) && !isDeuterocanonical(book);
}

/**
 * Reader route id (`book_c_v`, reader numbering) for an evidence reference, or null if it can't
 * be placed (malformed, or an MT-only verse in a chapter with no paired verse at all).
 * @param {string} verseId evidence id, normally MT/English numbering (e.g. 'jon_1_17'); ids that
 *   are not MT verses are read in reader numbering (e.g. 'dn_13_1')
 */
export function readerRouteForMt(verseId) {
  const r = split(verseId);
  if (!r) return null;
  if (!isCanonicalOt(r.book)) return id(r);
  if (hasLxxEquivalent(r.book, r.chapter, r.verse)) return id(mapMtToLxx(r.book, r.chapter, r.verse)); // rule 1
  // Rules 2 and 3: the number is either reader numbering already, or free in the reader.
  if (!hasMtVerse(r.book, r.chapter, r.verse) || !readerHasVerse(r.book, r.chapter, r.verse)) return id(r);
  const host = mtOnlyHostVerse(r.book, r.chapter, r.verse); // rule 4
  return host ? id(mapMtToLxx(host.book, host.chapter, host.verse)) : null;
}

/**
 * Chapter-reader link target for an evidence reference: `{ book, chapter, verse }` where `verse`
 * is set only when the reader has that verse (so `#verse` anchors always exist).
 */
export function readerAnchorForMt(verseId) {
  const route = split(readerRouteForMt(verseId));
  if (!route) return null;
  return { ...route, verse: readerHasVerse(route.book, route.chapter, route.verse) ? route.verse : undefined };
}

let hostedIndex = null;
/** reader route id -> MT-only ids routed there (built once; a superset is fine, callers filter). */
function hosted() {
  if (hostedIndex) return hostedIndex;
  hostedIndex = new Map();
  for (const r of listMtOnlyVerses()) {
    const route = readerRouteForMt(id(r));
    if (!route) continue;
    if (!hostedIndex.has(route)) hostedIndex.set(route, []);
    hostedIndex.get(route).push(id(r));
  }
  return hostedIndex;
}

/**
 * The evidence ids whose evidence belongs on a reader verse page: exactly the ids x with
 * readerRouteForMt(x) === readerVerseId. Every such id is one of three candidates (the paired MT
 * verse, the page's own number, or an MT-only verse routed here); each is kept only if it
 * really routes here. NT/deuterocanonical pages return their own id.
 * @param {string} readerVerseId route id in reader numbering (e.g. 'jon_2_1')
 */
export function mtIdsForReaderRoute(readerVerseId) {
  const r = split(readerVerseId);
  if (!r) return [];
  const self = id(r);
  if (!isCanonicalOt(r.book)) return [self];
  const candidates = [self, ...(hosted().get(self) || [])];
  if (hasMtEquivalent(r.book, r.chapter, r.verse)) candidates.unshift(id(mapLxxToMt(r.book, r.chapter, r.verse)));
  return [...new Set(candidates)].filter(c => readerRouteForMt(c) === self);
}
