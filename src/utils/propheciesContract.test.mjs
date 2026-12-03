import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { buildEvidenceItemList } from './evidenceHelpers.js';
import { getEvidenceTotalCount, getAncientJudaismCount } from './evidenceCounters.js';

const propheciesPath = path.resolve(process.cwd(), 'src/data/evidence/prophecies.json');
const data = JSON.parse(fs.readFileSync(propheciesPath, 'utf-8'));

test('prophecies.json v2 schema, ranking, and scholarly depth contract', () => {
  assert.equal(data.metadata?.schema_version, '2.0');
  assert.ok(Array.isArray(data.prophecies));
  assert.equal(data.prophecies.length, 49);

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
  });

  const ajCount = getAncientJudaismCount(data['Ancient Judaism']);
  assert.equal(ajCount, 21);
  assert.equal(
    getEvidenceTotalCount({ evidenceId: 'prophecies', evidenceData: data }),
    data.prophecies.length + ajCount
  );
});

test('buildEvidenceItemList emits top 10 Schema.org items for prophecies', () => {
  const items = buildEvidenceItemList(data, data.name);
  assert.equal(items.length, 10);
  items.forEach((item, idx) => {
    assert.equal(item['@type'], 'ListItem');
    assert.equal(item.position, idx + 1);
    assert.ok(item.name && item.description);
  });
});
