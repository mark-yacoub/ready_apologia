import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { query } from '../db.js';
import booksMeta from '../data/books_meta.json' with { type: 'json' };
import table from './versification/lxx2012_mt.json' with { type: 'json' };
import { getAllEvidenceVerseSets } from './path_generator.js';
import { mtIdsForReaderRoute, readerAnchorForMt, readerRouteForMt } from './verseRouting.js';
import { mapMtToLxx, mtOnlyHostVerse } from './scripture_mapper.js';

test('the four placement rules', () => {
  // 1. LXX equivalent
  assert.equal(readerRouteForMt('jon_1_17'), 'jon_2_1');
  assert.equal(readerRouteForMt('ps_23_1'), 'ps_22_1');
  // 2. Not a verse in MT numbering (LXX additions) -> own page under that number
  assert.equal(readerRouteForMt('dn_13_1'), 'dn_13_1');
  assert.equal(readerRouteForMt('dn_14_42'), 'dn_14_42');
  assert.equal(readerRouteForMt('ps_151_1'), 'ps_151_1');
  assert.deepEqual(mtIdsForReaderRoute('dn_13_1'), ['dn_13_1']);
  assert.deepEqual(mtIdsForReaderRoute('ps_151_1'), ['ps_151_1']);
  // 3. LXX lacks it, number free in the reader -> own page
  assert.equal(readerRouteForMt('prv_22_6'), 'prv_22_6');
  // 4. LXX lacks it, number used by another reader verse -> host verse page
  const host = mtOnlyHostVerse('gn', '37', '33');
  assert.deepEqual(host, { book: 'gn', chapter: '37', verse: '32' });
  const m = mapMtToLxx('gn', '37', '32');
  assert.equal(readerRouteForMt('gn_37_33'), `gn_${m.chapter}_${m.verse}`);
  // MT Gen 8:4 is hosted on gn_8_3, so the reader's own (LXX-only) gn_8_4 page must not query it.
  assert.equal(readerRouteForMt('gn_8_4'), 'gn_8_3');
  assert.deepEqual(mtIdsForReaderRoute('gn_8_4'), []);
  // NT / deuterocanon / malformed
  assert.equal(readerRouteForMt('jn_3_16'), 'jn_3_16');
  assert.equal(readerRouteForMt('bar_3_35'), 'bar_3_35');
  assert.equal(readerRouteForMt('gospels'), null);
});

test('mtIdsForReaderRoute is the exact inverse of readerRouteForMt for every MT and reader verse', () => {
  const ids = new Set();
  for (const [b, chapters] of Object.entries(table.mtVerses)) {
    for (const [c, ranges] of Object.entries(chapters)) {
      for (const r of ranges) {
        const [lo, hi = lo] = r.split('..').map(Number);
        for (let v = lo; v <= hi; v++) ids.add(`${b}_${c}_${v}`);
      }
    }
  }
  for (const b of booksMeta.ot) {
    const reader = JSON.parse(fs.readFileSync(new URL(`../data/scripture/lxx2012/${b.id}.json`, import.meta.url), 'utf8'));
    for (const [c, verses] of Object.entries(reader)) for (const o of verses) ids.add(`${b.id}_${c}_${Object.keys(o)[0]}`);
  }
  const missing = [];
  for (const x of ids) {
    const route = readerRouteForMt(x);
    if (route && !mtIdsForReaderRoute(route).includes(x)) missing.push(`${x} -> ${route}`);
  }
  assert.ok(ids.size > 29000, `checked ${ids.size} ids`);
  assert.deepEqual(missing, []);
});

test('anchors only point at verses the reader has', () => {
  assert.deepEqual(readerAnchorForMt('jon_1_17'), { book: 'jon', chapter: '2', verse: '1' });
  assert.deepEqual(readerAnchorForMt('dn_13_1'), { book: 'dn', chapter: '13', verse: '1' });
  assert.deepEqual(readerAnchorForMt('prv_22_6'), { book: 'prv', chapter: '22', verse: undefined });
});

test('no Bible evidence id is dropped: each lands on a built page that queries it', () => {
  const sets = getAllEvidenceVerseSets();
  const sources = [
    ['contradictions', "SELECT verse1 v FROM contradictions UNION SELECT verse2 FROM contradictions", sets.ctSet],
    ['apologetics', 'SELECT DISTINCT verse v FROM apologetics', sets.apSet],
    ['videos', "SELECT DISTINCT verse_id v FROM short_per_verse WHERE verse_id <> 'gospels'", sets.vdSet],
    ['manuscripts (MT rows)', "SELECT DISTINCT verse_id v FROM manuscript_per_verse_ot WHERE v11n_type = 'MT'", sets.msSet],
  ];
  for (const [name, sql, routeSet] of sources) {
    const problems = [];
    for (const { v } of query(sql).filter(r => /^[0-9a-z]*[a-z][0-9a-z]*_\d+_\d+$/.test(r.v))) { // Bible ids only
      const route = readerRouteForMt(v);
      if (!route) problems.push(`${v}: no route`);
      else if (!routeSet.has(route)) problems.push(`${v}: ${route} not built`);
      else if (!mtIdsForReaderRoute(route).includes(v)) problems.push(`${v}: ${route} doesn't query it`);
    }
    assert.deepEqual(problems, [], name);
  }
});
