import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadWivesOfMuhammad, buildCardBioStats } from './loader.js';
import { hubSchema, profileSchema } from './schema.js';
import { CATALOG, DISPLAY_GROUPS, HUB_COPY, OG_IMAGE, SITE_URL } from './config.js';
import { filterProfiles, profileMonogram, profileSlug, sortProfiles, sourceShardIndex } from './slugs.js';
import { cleanReaderNote, formatDuration, formatTribeShort, toAD } from './text.js';
import { toneHit } from './tone.js';
import { validateCoreIndex } from './validate.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const PUBLIC = path.join(ROOT, 'public/data/wives');
const DATASET = path.join(os.homedir(), 'Documents/data_collection/islamicdata/articles/wives/final_output');
const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const words = (s) => String(s).toLowerCase().match(/[\p{L}\p{M}ʿʾ'’-]+/gu) || [];

function loadShards(p) {
  const dir = path.join(PUBLIC, p.slug);
  const files = p.source_shards === 1 ? ['sources.json'] : Array.from({ length: p.source_shards }, (_, i) => `sources-${i}.json`);
  return Object.assign({}, ...files.map((f) => readJson(path.join(dir, f))));
}

test('45 profiles in 6 display groups; never "45 wives"', () => {
  const model = loadWivesOfMuhammad();
  assert.equal(model.profiles.length, 45);
  assert.deepEqual(Object.fromEntries(model.groups.map((g) => [g.id, g.count])), {
    wives_canonical: 11,
    concubines: 4,
    divorced: 4,
    contract_unconsummated: 11,
    disputed_brief_notices: 3,
    refused_proposals: 12,
  });
  assert.deepEqual(model.openGroups.map((g) => g.id), ['wives_canonical', 'concubines']);
  const canonical = new Set(model.groups[0].members.map((m) => m.id));
  for (const id of ['bint_jundub_ibn_damrah', 'fatimah_bint_shurayh', 'hind_bint_yazid_al_kilabiyyah']) {
    assert.ok(!canonical.has(id), `${id} must never be counted among the 11 wives`);
  }
});

test('prev/next stays inside each display group', () => {
  const { profileBySlug } = loadWivesOfMuhammad();
  assert.equal(profileBySlug.get('khadijah-bint-khuwaylid').prev, null);
  assert.equal(profileBySlug.get('maymunah-bint-al-harith').next, null);
  assert.equal(profileBySlug.get('rayhanah-bint-zayd').prev, null);
});

test('sortProfiles pushes unknown values last in both directions', () => {
  const sample = [
    { id: 'a', default_order: 1, k: null },
    { id: 'b', default_order: 2, k: 29 },
    { id: 'c', default_order: 3, k: 9 },
    { id: 'd', default_order: 4, k: null },
  ];
  assert.deepEqual(sortProfiles(sample, 'k', 'asc').map((x) => x.id), ['c', 'b', 'a', 'd']);
  assert.deepEqual(sortProfiles(sample, 'k', 'desc').map((x) => x.id), ['b', 'c', 'a', 'd']);
});

test('filterProfiles: group, Qurʾān and diacritic-insensitive search', () => {
  const { profilesIndex } = loadWivesOfMuhammad();
  assert.equal(filterProfiles(profilesIndex, { group: 'wives_canonical' }).length, 11);
  assert.equal(filterProfiles(profilesIndex, { quranOnly: true }).length, 26);
  assert.ok(filterProfiles(profilesIndex, { query: 'Aisha' }).some((p) => p.id === 'aisha_bint_abi_bakr'));
  assert.ok(filterProfiles(profilesIndex, { query: 'khaybar' }).some((p) => p.id === 'safiyyah_bint_huyayy'));
});

test('bio stats come only from attested numbers (no guessed labels)', () => {
  const { profilesIndex, profiles } = loadWivesOfMuhammad();
  const allowed = new Set(['Married', 'Muhammad', 'Age gap', 'Children', 'Together', 'Died']);
  for (const p of profilesIndex) {
    for (const st of p.bioStats) {
      assert.ok(allowed.has(st.label), `${p.slug}: unexpected stat ${st.label}`);
      assert.match(st.value, /\d|None/, `${p.slug}: ${st.label} must be numeric, got "${st.value}"`);
      assert.doesNotMatch(st.value, /…|\.\.\./);
    }
  }
  for (const p of profiles) for (const qf of p.quickFacts) assert.doesNotMatch(qf.value, /…|\.\.\./, `${p.slug}: ${qf.label}`);
  assert.deepEqual(buildCardBioStats({ woman_age_at_contract_sort: 6, woman_age_at_consummation_sort: 9, muhammad_age_at_event_sort: 53 }), [
    { label: 'Married', value: 'Age 6 (consummated 9)' },
    { label: 'Muhammad', value: 'Age 53' },
  ]);
  assert.equal(formatDuration(0.67), '8 mos');
  assert.equal(formatDuration(5.33), '5.3 yrs');
});

test('short tribe labels only shorten the attested field (no new words)', () => {
  const { profilesIndex } = loadWivesOfMuhammad();
  for (const p of profilesIndex) {
    if (!p.tribe_short) continue;
    const source = new Set(words(p.tribe_display));
    for (const w of words(p.tribe_short)) assert.ok(source.has(w), `${p.slug}: "${w}" not in "${p.tribe_display}"`);
  }
  assert.equal(formatTribeShort('Quraysh — clan of Banū ʿAdī ibn Kaʿb ibn Luʾayy'), 'Quraysh (Banū ʿAdī)');
});

test('text helpers: CE -> AD and jargon removal for our prose', () => {
  assert.equal(toAD('c. 619 CE (three years)'), 'c. AD 619 (three years)');
  assert.equal(cleanReaderNote('No local Tier A or Tier B source records'), 'No consulted canonical hadith or early biographical source records');
  assert.equal(cleanReaderNote('the local Tier A/B sources'), 'the local canonical and early biographical sources');
});

test('quoted primary texts are verbatim (never rewritten)', { skip: !fs.existsSync(DATASET) }, () => {
  const { profiles } = loadWivesOfMuhammad();
  let checked = 0;
  for (const p of profiles) {
    const original = readJson(path.join(DATASET, 'profiles', `${p.id}.json`));
    const byId = new Map(original.in_her_own_words.map((ow) => [ow.id, ow]));
    for (const ow of p.in_her_own_words) {
      assert.equal(ow.en, byId.get(ow.id).english_text, `${p.slug}/${ow.id}: English quote changed`);
      assert.equal(ow.ar, byId.get(ow.id).arabic_text, `${p.slug}/${ow.id}: Arabic quote changed`);
      checked += 1;
    }
  }
  assert.ok(checked > 100);
});

test('every citation resolves to a primary text with a verification link', () => {
  const { profiles } = loadWivesOfMuhammad();
  const shamelaPage = /^https:\/\/shamela\.ws\/book\/\d+\/\d+$/;
  const shamelaBook = /^https:\/\/shamela\.ws\/book\/\d+$/;
  for (const p of profiles) {
    const sources = loadShards(p);
    if (p.has_appendix) assert.ok(fs.existsSync(path.join(PUBLIC, p.slug, 'appendix.json')));
    for (const block of p.overview.blocks) {
      for (const s of block.sources) {
        const rec = sources[s.id];
        assert.ok(rec && (rec.ar || rec.en), `${p.slug}: ${s.id} has no primary text`);
        if (p.source_shards > 1) assert.ok(readJson(path.join(PUBLIC, p.slug, `sources-${sourceShardIndex(s.id, p.source_shards)}.json`))[s.id]);
      }
    }
    for (const rec of Object.values(sources)) {
      if (!rec.url) continue;
      assert.match(rec.url, /^https:\/\//);
      if (rec.url.includes('shamela.ws')) {
        assert.ok(rec.url_kind === 'page' ? shamelaPage.test(rec.url) : shamelaBook.test(rec.url), `${p.slug}: bad Shamela link ${rec.url}`);
      }
    }
  }
});

test('Shamela map: exact pages + explicit book-level list', () => {
  const map = readJson(path.join(ROOT, 'scripts/wives_shamela_map.json'));
  assert.ok(Object.keys(map.pages).length > 600);
  assert.ok(Array.isArray(map.unresolved));
  for (const [key, v] of Object.entries(map.pages)) {
    assert.match(key, /^[a-z_]+:v\d{2}p\d{3,4}$/);
    assert.match(v.url, /^https:\/\/shamela\.ws\/book\/\d+\/\d+$/);
    assert.match(v.title, /ج\d+\s*-\s*ص\d+/);
  }
});

test('SEO, catalog copy and JSON-LD pass length, uniqueness and tone gates', () => {
  const model = loadWivesOfMuhammad();
  for (const s of [CATALOG.title, CATALOG.description, HUB_COPY.seoTitle, HUB_COPY.seoDescription]) assert.equal(toneHit(s, { headline: true }), null);
  assert.ok(HUB_COPY.seoTitle.length <= 60);
  assert.equal(hubSchema({ site: SITE_URL, model, image: `${SITE_URL}${OG_IMAGE}` })['@graph'].length, 2);
  const titles = new Set();
  for (const p of model.profiles) {
    assert.ok(p.seo.title.length <= 60 && !titles.has(p.seo.title), p.seo.title);
    titles.add(p.seo.title);
    assert.ok(p.seo.description.length >= 50 && p.seo.description.length <= 170);
    assert.equal(profileSchema({ site: SITE_URL, profile: p, image: '' })['@graph'][1]['@type'], 'ProfilePage');
  }
});

test('validateCoreIndex rejects tampered group counts', () => {
  const broken = { display_groups: DISPLAY_GROUPS.map((g, i) => ({ id: g.id, rank: i + 1, count: i === 0 ? 14 : 0, profile_ids: [] })), profiles_index: [] };
  assert.ok(validateCoreIndex(broken).errors.length > 0);
});

test('slugs and monograms are deterministic', () => {
  assert.equal(profileSlug('aisha_bint_abi_bakr'), 'aisha-bint-abi-bakr');
  assert.equal(profileMonogram('Khadījah bint Khuwaylid'), 'Kh');
  assert.equal(profileMonogram('ʿĀʾishah bint Abī Bakr'), 'ʿĀ');
  assert.equal(profileMonogram('Umm Salamah Hind bint Abī Umayyah'), 'US');
  assert.equal(profileMonogram('Bint Jundub ibn Ḍamrah al-Jundaʿī'), 'BJ');
});
