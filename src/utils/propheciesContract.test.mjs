import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { buildEvidenceItemList } from './evidenceHelpers.js';
import { getEvidenceTotalCount, getAncientJudaismCount } from './evidenceCounters.js';

const propheciesPath = path.resolve(process.cwd(), 'src/data/evidence/prophecies.json');
const data = JSON.parse(fs.readFileSync(propheciesPath, 'utf-8'));

test('prophecies.json v2 schema, ranking, referential integrity, and attribution contract', () => {
  assert.equal(data.metadata?.schema_version, '2.0');
  assert.ok(Array.isArray(data.prophecies) && data.prophecies.length >= 30);
  assert.equal(data.metadata.total_prophecies, data.prophecies.length);

  // Collect all Ancient Judaism quote_ids and verify attribution fields
  const ajQuoteIds = new Set();
  let ajCount = 0;
  Object.values(data['Ancient Judaism'] || {}).forEach((corpora) => {
    Object.values(corpora || {}).forEach((corpus) => {
      Object.values(corpus?.works || {}).forEach((work) => {
        (work?.quotes || []).forEach((q) => {
          ajCount += 1;
          assert.ok(q.quote_id && !ajQuoteIds.has(q.quote_id), `duplicate or missing quote_id: ${q.quote_id}`);
          ajQuoteIds.add(q.quote_id);
          assert.ok(['verbatim', 'scholarly_paraphrase'].includes(q.quote_type), `invalid quote_type on ${q.quote_id}`);
          assert.ok(typeof q.translation === 'string' && q.translation.trim().length > 0, `missing translation on ${q.quote_id}`);
          assert.ok(typeof q.license === 'string' && q.license.trim().length > 0, `missing license on ${q.quote_id}`);
          assert.ok(typeof q.url === 'string' && q.url.startsWith('https://'), `invalid url on ${q.quote_id}`);
        });
      });
    });
  });
  assert.equal(ajCount, getAncientJudaismCount(data['Ancient Judaism']));
  assert.equal(data.metadata.ancient_judaism_quotes, ajCount);

  const ids = new Set();
  const names = new Set();
  let prevScore = Infinity;

  data.prophecies.forEach((p, idx) => {
    assert.equal(p.rank, idx + 1);
    assert.ok(p.id && !ids.has(p.id), `duplicate or missing id: ${p.id}`);
    ids.add(p.id);
    assert.ok(p.name && !names.has(p.name), `duplicate or missing name: ${p.name}`);
    names.add(p.name);
    assert.equal(p.canon, 'Hebrew Bible');
    assert.ok(['Direct Prediction', 'Typological Fulfillment'].includes(p.type));
    assert.ok(p.cuj_score <= prevScore, `non-monotonic cuj_score at ${p.id}`);
    prevScore = p.cuj_score;

    assert.ok(Array.isArray(p.ot_verses) && p.ot_verses.length > 0);
    assert.ok(Array.isArray(p.nt_fulfillments) && p.nt_fulfillments.length > 0);
    p.nt_fulfillments.forEach((nt) => {
      assert.ok(Array.isArray(nt.verses) && nt.verses.length > 0);
      assert.ok(typeof nt.note === 'string' && nt.note.trim().length > 20);
    });

    assert.ok(p.scholarly_discussion?.critical_objection?.trim().length > 20);
    assert.ok(p.scholarly_discussion?.scholarly_evaluation?.trim().length > 20);

    (p.ancient_jewish_witness || []).forEach((w) => {
      assert.ok(w && typeof w === 'object', `expected {quote_id, label} object in ${p.id}`);
      assert.ok(ajQuoteIds.has(w.quote_id), `dangling quote_id '${w.quote_id}' in ${p.id}`);
      assert.ok(typeof w.label === 'string' && w.label.trim().length > 0);
    });

    assert.ok(!('early_church_witness' in p), `unexpected legacy early_church_witness in ${p.id}`);
    assert.ok(p.early_church_reading && typeof p.early_church_reading === 'object', `missing early_church_reading in ${p.id}`);
    assert.ok(
      typeof p.early_church_reading.summary === 'string' && p.early_church_reading.summary.trim().length > 0,
      `missing early_church_reading.summary in ${p.id}`
    );
    assert.ok(
      Array.isArray(p.early_church_reading.quotes) && p.early_church_reading.quotes.length <= 2,
      `expected quotes array of length <= 2 in ${p.id}`
    );
    p.early_church_reading.quotes.forEach((q, qIdx) => {
      assert.ok(typeof q.father === 'string' && q.father.trim().length > 0, `missing father on ${p.id}[${qIdx}]`);
      assert.ok(typeof q.work === 'string' && q.work.trim().length > 0, `missing work on ${p.id}[${qIdx}]`);
      assert.ok(typeof q.locator === 'string' && q.locator.trim().length > 0, `missing locator on ${p.id}[${qIdx}]`);
      assert.ok(typeof q.quote === 'string' && q.quote.trim().length > 0, `missing quote on ${p.id}[${qIdx}]`);
      assert.ok(typeof q.chunk_id === 'string' && q.chunk_id.trim().length > 0, `missing chunk_id on ${p.id}[${qIdx}]`);
      assert.ok(typeof q.url === 'string' && q.url.startsWith('https://'), `invalid url on ${p.id}[${qIdx}]`);
      assert.ok(!('year' in q), `legacy year key present on ${p.id}[${qIdx}]`);
      const hasDeathYear = Number.isInteger(q.death_year);
      const hasWritten = typeof q.written === 'string' && q.written.trim().length > 0;
      assert.ok(hasDeathYear !== hasWritten, `expected exactly one of integer death_year or written on ${p.id}[${qIdx}]`);
    });
    assert.ok(
      Array.isArray(p.early_church_reading.summary_sources) && p.early_church_reading.summary_sources.length <= 6,
      `expected summary_sources array of length <= 6 in ${p.id}`
    );
    p.early_church_reading.summary_sources.forEach((s, sIdx) => {
      assert.ok(typeof s.father === 'string' && s.father.trim().length > 0, `missing source father on ${p.id}[${sIdx}]`);
      assert.ok(typeof s.work === 'string' && s.work.trim().length > 0, `missing source work on ${p.id}[${sIdx}]`);
      assert.ok(typeof s.locator === 'string' && s.locator.trim().length > 0, `missing source locator on ${p.id}[${sIdx}]`);
      assert.ok(typeof s.excerpt === 'string' && s.excerpt.trim().length > 0, `missing source excerpt on ${p.id}[${sIdx}]`);
      assert.ok(typeof s.chunk_id === 'string' && s.chunk_id.trim().length > 0, `missing source chunk_id on ${p.id}[${sIdx}]`);
      assert.ok(typeof s.url === 'string' && s.url.startsWith('https://'), `invalid source url on ${p.id}[${sIdx}]`);
    });
  });

  assert.equal(
    getEvidenceTotalCount({ evidenceId: 'prophecies', evidenceData: data }),
    data.prophecies.length + ajCount
  );
});

test('buildEvidenceItemList sorts by rank and emits top 10 Schema.org items', () => {
  const reversed = { ...data, prophecies: [...data.prophecies].reverse() };
  const items = buildEvidenceItemList(reversed, data.name);
  assert.equal(items.length, 10);
  assert.equal(items[0].name, data.prophecies[0].name);
  items.forEach((item, idx) => {
    assert.equal(item['@type'], 'ListItem');
    assert.equal(item.position, idx + 1);
    assert.ok(item.name && item.description);
  });
});
