import test from 'node:test';
import assert from 'node:assert/strict';
import scientificMiracles from '../data/quran/debunking/scientific_miracles_debunked.json' with { type: 'json' };
import prophecies from '../data/quran/debunking/quranic_prophecies_debunked.json' with { type: 'json' };
import { isProphecyDebunkingItem, loadDebunkingMiracles, parseDebunkingItem } from './quran_debunking_loader.js';
import { DEBUNKING_KIND } from './quran_debunking_kind.js';
import { buildDebunkingCard } from './scholarly_card_view_model.js';
import { generateQuranTabSEO } from './seoFactory.js';

const merged = loadDebunkingMiracles();

test('every source item lands in the merged map under its key, tagged with its kind, scientific first', () => {
  const sourceKeys = new Set([...Object.keys(scientificMiracles), ...Object.keys(prophecies)]);
  assert.deepEqual(new Set(Object.keys(merged)), sourceKeys);

  for (const verseKey of sourceKeys) {
    const sci = scientificMiracles[verseKey] || [];
    const pro = prophecies[verseKey] || [];
    const list = merged[verseKey];
    assert.equal(list.length, sci.length + pro.length, verseKey);
    list.forEach((item, idx) => {
      const expectedKind = idx < sci.length ? DEBUNKING_KIND.SCIENTIFIC : DEBUNKING_KIND.PROPHECY;
      assert.equal(item.kind, expectedKind, `${verseKey}[${idx}]`);
    });
  }
});

test('prophecy detection relies only on the loader tag, never on field shape', () => {
  const [verseKey] = Object.keys(prophecies);
  const raw = prophecies[verseKey][0];
  assert.equal(isProphecyDebunkingItem(raw), false, 'untagged raw entry is not guessed from scholarly_discussion');
  assert.equal(isProphecyDebunkingItem({ ...raw, kind: DEBUNKING_KIND.PROPHECY }), true);
  assert.equal(isProphecyDebunkingItem({ ...scientificMiracles[Object.keys(scientificMiracles)[0]][0], scholarly_discussion: {} }), false);
});

test('every prophecy card is complete: claim, summary, sections ending in defense + evaluation, quotes, safe links', () => {
  for (const [verseKey, list] of Object.entries(merged)) {
    list.forEach((item, idx) => {
      if (!isProphecyDebunkingItem(item)) return;
      const where = `${verseKey} / ${item.id}`;
      const card = buildDebunkingCard(item, idx);

      assert.equal(card.claimLabel, 'CLAIMED PROPHECY', where);
      assert.ok(card.claimMarkdown, where);
      assert.ok(card.summaryText.length > 20, where);
      assert.ok(card.sections.length >= 3, `${where}: expected >= 3 sections`);
      assert.deepEqual(card.sections.slice(-2).map((s) => s.title), ['Strongest Defense', 'Primary-Source Evaluation'], where);
      assert.deepEqual(card.sections.map((s) => s.number), card.sections.map((_, i) => i + 1), `${where}: sections numbered 1..n`);
      assert.equal(new Set(card.sections.map((s) => s.id)).size, card.sections.length, `${where}: unique anchors`);
      card.sections.forEach((s) => {
        assert.ok(s.bodyMarkdown.length > 0, `${where}: empty section ${s.title}`);
        assert.ok(s.shortLabel.length <= 30, `${where}: TOC label too long: ${s.shortLabel}`);
        assert.ok(!s.shortLabel.includes('…'), `${where}: TOC label truncated mid-word: ${s.shortLabel}`);
      });

      const kinds = card.drawers.map((d) => d.kind);
      assert.ok(kinds.includes('quotes'), `${where}: missing quotes drawer`);
      assert.ok(kinds.includes('links'), `${where}: missing references drawer`);
      const links = card.drawers.find((d) => d.kind === 'links');
      for (const link of [...links.references, ...links.furtherReading]) {
        assert.ok(/^(https:\/\/|\/)/.test(link.href), `${where}: unsafe href ${link.href}`);
        // Plain verse links open in our reader; tafsirs we don't host (e.g. al-Qurtubi) stay on quran.com.
        assert.ok(!/quran\.com\/\d+[/:]\d+(?:-\d+)?\/?$/.test(link.href), `${where}: quran.com verse link not rewritten in-app: ${link.href}`);
      }
    });
  }
});

test('a verse with both claim types stacks the scientific card first with distinct labels', () => {
  const sharedKey = Object.keys(prophecies).find((k) => scientificMiracles[k]);
  assert.ok(sharedKey, 'expected at least one verse shared by both datasets');
  const cards = merged[sharedKey].map((item, idx) => buildDebunkingCard(item, idx));
  assert.equal(cards[0].claimLabel, 'CLAIMED SCIENTIFIC MIRACLE');
  assert.equal(cards.at(-1).claimLabel, 'CLAIMED PROPHECY');
  assert.ok(cards[0].drawers.every((d) => d.kind === 'markdown'), 'scientific cards have no quote/reference drawers');
});

test('scientific-miracle parsing still takes section numbers from "### N." headings', () => {
  for (const [verseKey, list] of Object.entries(scientificMiracles)) {
    const parsed = parseDebunkingItem({ ...list[0], kind: DEBUNKING_KIND.SCIENTIFIC }, 0);
    const expected = [...String(list[0].refutation || '').matchAll(/^###\s+(\d+)\.\s+/gm)].map((m) => Number(m[1]));
    assert.deepEqual(parsed.pillars.map((p) => p.number), expected, verseKey);
  }
});


test('SEO: prophecy-led verses get a prophecy title, not a scientific one', () => {
  const prophecyOnlyKey = Object.keys(prophecies).find((k) => !scientificMiracles[k]);
  const [surah, ayah] = prophecyOnlyKey.split(':');
  const seo = generateQuranTabSEO({
    tab: 'debunking-miracles', surah, ayah, verseDebunking: merged[prophecyOnlyKey], canonicalUrl: `https://example.org/quran/${surah}/${ayah}/debunking-miracles`,
  });
  assert.match(seo.seoTitle, /Prophecy Claim/);
  assert.doesNotMatch(seo.seoTitle, /Scientific/);
  assert.match(seo.seoKeywords, /prophecy claim/);
});
