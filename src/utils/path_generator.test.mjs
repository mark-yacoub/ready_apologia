import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import booksMeta from '../data/books_meta.json' with { type: 'json' };
import { NT_TRANSLATION_ID } from './bible_config.js';
import { hasReaderChapter, hasQuranAyah, getAllEvidenceVerseSets } from './path_generator.js';
import { getEvidenceSets } from './quran_evidence_service.js';
import { quranVerseIdSql, bibleVerseIdSql } from './verseIdSql.js';
import { query } from '../db.js';
import { GENERAL_VARIANT_IDS, CODEX_VERSE_IDS, loadCompanionCodex } from './nonUthmanicLoader.js';
import { enrichVideosWithVerses } from './video_service.js';
import quranMeta from '../data/quran/arabic/meta.json' with { type: 'json' };

test('books_meta.json chapter counts match the reader text (chapters 1..N, no gaps)', () => {
  // books_meta is hand-maintained; Daniel once said 12 while the reader had Susanna and Bel (13-14),
  // which hid both chapters and failed a later data deploy.
  const problems = [];
  for (const [folder, books] of [[NT_TRANSLATION_ID, booksMeta.nt], ['lxx2012', booksMeta.ot]]) {
    for (const b of books) {
      const file = new URL(`../data/scripture/${folder}/${b.id}.json`, import.meta.url);
      if (!fs.existsSync(file)) { problems.push(`${b.id}: no ${folder}/${b.id}.json`); continue; }
      const chapters = Object.keys(JSON.parse(fs.readFileSync(file, 'utf8'))).map(Number).sort((x, y) => x - y);
      const expected = Array.from({ length: b.chapters }, (_, i) => i + 1);
      if (chapters.join() !== expected.join()) {
        problems.push(`${b.id}: books_meta says ${b.chapters} chapters, ${folder}/${b.id}.json has [${chapters.join(', ')}]`);
      }
    }
  }
  assert.deepEqual(problems, []);
});

test('hasReaderChapter accepts verses in a chapter the reader has', () => {
  assert.equal(hasReaderChapter('jn_1_1'), true);
  assert.equal(hasReaderChapter('gn_50_26'), true);
  assert.equal(hasReaderChapter('jer_32_27'), true);
  assert.equal(hasReaderChapter('dn_13_1'), true);
  assert.equal(hasReaderChapter('dn_14_1'), true);
});

test('hasReaderChapter rejects title/ending placeholders, unknown books and missing chapters', () => {
  for (const id of ['1cor_0_0', '1cor_z_z', '1cor_10_0', 'PrAzar_1_1', 'dn_15_1', 'lv_40_1', '1jn_10_30', 'jn_1', '', null]) {
    assert.equal(hasReaderChapter(id), false, String(id));
  }
});

test('every verse tab route has a chapter reader page', () => {
  const { allVerseIds } = getAllEvidenceVerseSets();
  assert.ok(allVerseIds.size > 1000);
  const bad = [...allVerseIds].filter(id => !hasReaderChapter(id));
  assert.deepEqual(bad, []);
});

test('verses the LXX lacks keep their evidence page under the MT number', () => {
  const { apSet, ctSet, vdSet, allVerseIds } = getAllEvidenceVerseSets();
  // Prov 22:6 has no LXX equivalent but has apologetics/videos in MT numbering.
  assert.ok(apSet.has('prv_22_6') || vdSet.has('prv_22_6'), 'prv_22_6 page kept');
  // Jonah 1:17 (MT) is LXX 2:1: routed there, not to a jon_1_17 page.
  assert.ok(!allVerseIds.has('jon_1_17'));
  assert.ok(ctSet.has('jon_2_1') || vdSet.has('jon_2_1'));
});

test('hasQuranAyah: positive, unpadded, in-range surah and ayah only', () => {
  for (const id of ['1_7', '114_6', '2_286']) assert.equal(hasQuranAyah(id), true, id);
  for (const id of ['2_0', '0_1', '115_1', '1_8', '01_07', '2_287', 'umar_0', '1_2_3', '']) assert.equal(hasQuranAyah(id), false, id);
});

test('Quran videosSet contains only positive integer surah:ayah IDs (excludes lost-verse tokens like umar:0)', () => {
  const { videosSet } = getEvidenceSets();
  assert.ok(videosSet.size > 0);
  const bad = [...videosSet].filter((id) => !/^[1-9]\d*:[1-9]\d*$/.test(id));
  assert.deepEqual(bad, []);
  assert.equal(videosSet.has('umar:0'), false);
  // Every Quran id in data.db is a real ayah (getEvidenceSets drops the rest, so check the rows).
  const totals = new Map(quranMeta.map((s) => [s.id, s.total_verses]));
  const outOfRange = query(`SELECT DISTINCT verse_id FROM short_per_verse WHERE ${quranVerseIdSql()}`)
    .map((r) => r.verse_id)
    .filter((id) => {
      const [s, a] = id.split('_').map(Number);
      return !(a <= (totals.get(s) ?? 0));
    });
  assert.deepEqual(outOfRange, []);
});

test('verse id predicates: lost-verse tokens like umar_0 are neither Quran nor Bible', () => {
  const none = ['umar_0', '2_0', '0_1', '1_2_3', '12thimam_1', 'jn_1_1_2', 'ibn_masud_0', 'jn_0_0', 'jn_0_1', 'jn_1_0',
    'a__', 'jn_1_1x', 'jn_1x_1', '1cor_z_z', 'Jn_1_1'];
  const ids = ['2_255', '114_6', 'jn_1_1', '1co_13_4', 'gospels', ...none];
  const rows = query(`WITH t(v) AS (VALUES ${ids.map((id) => `('${id}')`).join(',')})
    SELECT v, ${quranVerseIdSql('v')} AS q, ${bibleVerseIdSql('v')} AS b FROM t`);
  const kind = Object.fromEntries(rows.map((r) => [r.v, r.q && r.b ? 'both' : r.q ? 'quran' : r.b ? 'bible' : 'none']));
  assert.deepEqual(kind, {
    '2_255': 'quran', '114_6': 'quran', jn_1_1: 'bible', '1co_13_4': 'bible', gospels: 'bible',
    ...Object.fromEntries(none.map((id) => [id, 'none'])),
  });
  // Every id in data.db is exactly one kind, except the /quran/0 lost-verse and codex tokens.
  const unclassified = query(`SELECT DISTINCT verse_id FROM short_per_verse
    WHERE NOT ${quranVerseIdSql()} AND NOT ${bibleVerseIdSql()}`).map((r) => r.verse_id);
  const lostVerseIds = new Set([...GENERAL_VARIANT_IDS, ...CODEX_VERSE_IDS]);
  assert.deepEqual(unclassified.filter((id) => !lostVerseIds.has(id)), []);
  assert.ok(CODEX_VERSE_IDS.includes('aisha_0') && CODEX_VERSE_IDS.includes('umar_0'));
});

test('Umar\'s codex page lists the umar_0 clips', async () => {
  assert.equal((await loadCompanionCodex('Umar bin Al-Khattab'))?.verse_id, 'umar_0');
});

test('umar_0 clips are listed on /quran/0 with a chip that links there', () => {
  assert.ok(GENERAL_VARIANT_IDS.includes('umar_0'));
  const [v] = enrichVideosWithVerses([{ video_id: 'x', verses: 'umar_0' }], '');
  assert.deepEqual(
    v.resolvedVerses.map(({ label, link }) => ({ label, link })),
    [{ label: "Umar's Lost Verses", link: '/quran/0' }],
  );
  // Every /quran/0 lost-verse and codex token gets a chip to /quran/0 or its codex page.
  for (const id of [...GENERAL_VARIANT_IDS, ...CODEX_VERSE_IDS]) {
    const [w] = enrichVideosWithVerses([{ video_id: 'x', verses: id }], '');
    assert.match(w.resolvedVerses[0]?.link || '', /^\/quran\/(0|codex\/[a-z-]+)$/, id);
  }
});
