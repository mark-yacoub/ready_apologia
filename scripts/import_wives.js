#!/usr/bin/env node
/**
 * Imports the "Wives, Concubines, and Proposals of Muhammad" dataset into Ready Apologia.
 *
 * The ONLY sanctioned way to refresh:
 *   - src/data/discover/islam/prophet/wives/core.json                 (hub index)
 *   - src/data/discover/islam/prophet/wives/profiles/<slug>.json      (featured layer, build-time)
 *   - public/data/wives/<slug>/sources[-N].json                       (deduplicated primary texts, lazy)
 *   - public/data/wives/<slug>/appendix.json                          (deeper archive, lazy)
 *
 * Responsibilities (presentation lives in src/utils/wivesOfMuhammad/loader.js, not here):
 *   - validate the dataset contract before writing anything;
 *   - normalise OUR authored prose once (CE -> AD, no pipeline jargon) via `ourText`;
 *     quoted primary-source records (`ar` / `en`) are copied verbatim, never rewritten;
 *   - resolve verification links: Sunnah.com (from the dataset), site Qurʾān/tafsīr routes,
 *     and exact Shamela pages from scripts/wives_shamela_map.json
 *     (regenerate with `node scripts/gen_wives_shamela_map.mjs`);
 *   - write deterministic output (sorted source keys) so re-imports diff cleanly.
 *
 * Usage: node scripts/import_wives.js [--src <final_output_dir>] [--store <evidence_store.jsonl>]
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateCoreIndex, validateCompiledProfile } from '../src/utils/wivesOfMuhammad/validate.js';
import { profileSlug, profileMonogram, sourceShardIndex } from '../src/utils/wivesOfMuhammad/slugs.js';
import { ourText } from '../src/utils/wivesOfMuhammad/text.js';
import { SHAMELA_BOOKS } from '../src/utils/wivesOfMuhammad/config.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const INLINE_CAPS = { quran_links: 12, open_questions: 8, excluded_evidence: 15 };
const SHARD_THRESHOLDS = [
  { minBytes: 1_200_000, shards: 16 },
  { minBytes: 320_000, shards: 4 },
];
const CANONICAL_PREFIXES = new Set(['quran', 'bukhari', 'muslim', 'abudawud', 'tirmidhi', 'nasai', 'ibnmajah', 'malik']);

const argVal = (flag) => {
  const i = process.argv.indexOf(flag);
  return i > -1 && process.argv[i + 1] ? path.resolve(process.argv[i + 1]) : null;
};

const SRC = argVal('--src') || path.join(os.homedir(), 'Documents/data_collection/islamicdata/articles/wives/final_output');
const DEFAULT_STORE = path.resolve(SRC, '../scratch/evidence/evidence_store.jsonl');
const STORE_PATH = argVal('--store') || (fs.existsSync(DEFAULT_STORE) ? DEFAULT_STORE : null);
const DATA_DEST = path.join(ROOT, 'src/data/discover/islam/prophet/wives');
const PROFILES_DEST = path.join(DATA_DEST, 'profiles');
const PUBLIC_DEST = path.join(ROOT, 'public/data/wives');
const SHAMELA_MAP_PATH = path.join(ROOT, 'scripts/wives_shamela_map.json');

const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const sortedObject = (obj) => Object.fromEntries(Object.keys(obj).sort().map((k) => [k, obj[k]]));

// ── Context loaders ─────────────────────────────────────────────────────────

function loadEvidenceStore(storePath) {
  const map = new Map();
  if (!storePath || !fs.existsSync(storePath)) return map;
  for (const line of fs.readFileSync(storePath, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    const rec = JSON.parse(line);
    if (rec?.evidence_id) map.set(rec.evidence_id, rec);
  }
  return map;
}

function loadQuranCoverage() {
  const expandKeys = (file) => {
    const set = new Set();
    if (!fs.existsSync(file)) return set;
    for (const key of Object.keys(readJson(file))) {
      const m = key.match(/^(\d+):(\d+)-(\d+)$/);
      if (m) for (let v = Number(m[2]); v <= Number(m[3]); v++) set.add(`${m[1]}:${v}`);
      else set.add(key);
    }
    return set;
  };
  const metaPath = path.join(ROOT, 'src/data/quran/arabic/meta.json');
  return {
    tabari: expandKeys(path.join(ROOT, 'src/data/quran/commentary/tafsir_tabari_english.json')),
    ibnkathir: expandKeys(path.join(ROOT, 'src/data/quran/commentary/tafsir_ibn_kathir_catena.json')),
    surahCounts: new Map((fs.existsSync(metaPath) ? readJson(metaPath) : []).map((s) => [Number(s.id), Number(s.total_verses)])),
  };
}

function loadShamelaMap() {
  // ⚠️ If the dataset is refreshed (new or changed citations to Ibn Hishām, Ibn Saʿd, al-Ṭabarī's
  // Tārīkh, Zād al-Maʿād or al-Iṣābah), re-run `npm run gen:wives-shamela-map` BEFORE this import.
  // Otherwise new pages are missing from this map and their "Verify on Shamela" button falls back
  // to the book's home page instead of the exact page.
  if (!fs.existsSync(SHAMELA_MAP_PATH)) return { pages: {}, unresolved: [] };
  const raw = readJson(SHAMELA_MAP_PATH);
  return { pages: raw.pages || {}, unresolved: raw.unresolved || [] };
}

// ── Link resolution (pure functions of ctx) ─────────────────────────────────

function resolveSiteHref(evidenceId, ctx) {
  const m = String(evidenceId || '').match(/^(tafsir_tabari|tafsir_ibnkathir|quran):(\d+):(\d+)/);
  if (!m) return null;
  const [, kind, s, a] = m;
  const key = `${s}:${a}`;
  const { tabari, ibnkathir, surahCounts } = ctx.quran;
  if (kind === 'quran' && !(Number(a) >= 1 && Number(a) <= (surahCounts.get(Number(s)) || 0))) return null;
  if (kind === 'tafsir_ibnkathir' && ibnkathir.has(key)) return `/quran/${s}/${a}/tafsir/ibn_kathir`;
  if (tabari.has(key)) return `/quran/${s}/${a}/tafsir/tabari`;
  return `/quran/${s}#${a}`;
}

/** External verification link: dataset URL (Sunnah.com / Quran.com), else exact Shamela page, else Shamela book. */
function resolveExternal(evidenceId, datasetUrl, ctx) {
  if (datasetUrl) return { url: datasetUrl, url_kind: 'page' };
  const m = String(evidenceId || '').match(/^([a-z_]+):(v\d+p\d+)/);
  if (!m || !SHAMELA_BOOKS[m[1]]) return { url: null, url_kind: null };
  const page = ctx.shamela.pages[`${m[1]}:${m[2]}`];
  if (page?.url) return { url: page.url, url_kind: 'page' };
  return { url: `https://shamela.ws/book/${SHAMELA_BOOKS[m[1]].id}`, url_kind: 'book' };
}

const inferTier = (evidenceId) => (CANONICAL_PREFIXES.has(String(evidenceId || '').split(':')[0]) ? 'A' : 'B');

function sourceLink(src, ctx) {
  const ext = resolveExternal(src.evidence_id, src.url, ctx);
  return {
    id: src.evidence_id,
    citation: src.citation_display,
    url: ext.url,
    url_kind: ext.url_kind,
    site_href: resolveSiteHref(src.evidence_id, ctx),
    tier: inferTier(src.evidence_id),
  };
}

/** Primary-source record: `ar` / `en` copied verbatim. */
function primaryRecord(rec, ctx) {
  return {
    ...sourceLink({ evidence_id: rec.evidence_id, citation_display: rec.citation_display || rec.evidence_id, url: rec.url }, ctx),
    grades: Array.isArray(rec.grades) ? rec.grades : [],
    ar: rec.arabic_text || '',
    en: rec.english_text || '',
  };
}

const links = (list, ctx) => (list || []).map((s) => sourceLink(s, ctx));

// ── Field mappers (our prose -> ourText; quotes verbatim) ───────────────────

const normalizeTitles = (list) =>
  (list || []).map((t) => (typeof t === 'string' ? t : t?.text || t?.title || '')).map((s) => ourText(s).trim()).filter(Boolean);

const mapBlock = (b, ctx) => ({ text: ourText(b.text), tier: b.source_tier || inferTier(b.evidence_ids?.[0]), sources: links(b.sources, ctx) });

function mapFacts(facts, ctx) {
  const out = {};
  for (const [k, v] of Object.entries(facts || {})) {
    out[k] = {
      display: ourText(v.display || ''),
      sort_value: v.sort_value ?? null,
      basis: v.basis,
      derivation: ourText(v.derivation || ''),
      note: ourText(v.note || ''),
      sources: links(v.sources, ctx),
      alternates: (v.alternates || []).map((alt) => ({
        display: ourText(alt.display || alt.value || alt.text || ''),
        note: ourText(alt.note || ''),
        sources: links(alt.sources, ctx),
      })),
    };
  }
  return out;
}

function mapOwnWord(ow, ctx, withTexts) {
  const out = {
    id: ow.id,
    context: ourText(ow.context),
    prominence: ow.prominence || 'appendix',
    tier: ow.source_tier || inferTier(ow.evidence_ids?.[0]),
    grades: Array.isArray(ow.grades) ? ow.grades : [],
    sources: links(ow.sources, ctx),
  };
  if (withTexts) {
    out.ar = ow.arabic_text || '';
    out.en = ow.english_text || '';
  }
  return out;
}

const mapSection = (sec, ctx) => ({
  id: sec.section_id || sec.theme_id || profileSlug(sec.title),
  title: ourText(sec.title),
  prominence: sec.prominence || 'appendix',
  blocks: (sec.content_blocks || []).map((b) => mapBlock(b, ctx)),
});

const mapDossier = (d, ctx) => ({
  id: d.cluster_id || d.id || profileSlug(d.theme || d.title),
  kind: d.class || 'life_event',
  theme: ourText(d.theme || d.title || ''),
  summary: ourText(d.summary || ''),
  sources: links(d.sources, ctx),
  variants: (d.variants || []).map((v) => ({ detail: ourText(v.detail || ''), sources: links(v.sources, ctx) })),
});

const mapQuranLink = (q, ctx) => ({ verse: q.verse || '', connection: ourText(q.connection || ''), sources: links(q.sources, ctx) });

const mapOpenQuestion = (oq, ctx) => ({
  question: ourText(oq.question || ''),
  positions: (oq.positions || []).map((p) => ({ position: ourText(p.position || ''), sources: links(p.sources, ctx) })),
});

const mapExcluded = (ex) => ({ evidence_id: ex.evidence_id || '', grade: ex.grade || '', reason: ourText(ex.reason || ex.note || '') });

function collectEvidenceIds(obj, out = new Set()) {
  if (Array.isArray(obj)) {
    for (const item of obj) collectEvidenceIds(item, out);
  } else if (obj && typeof obj === 'object') {
    for (const [k, v] of Object.entries(obj)) {
      if (k === 'evidence_ids' && Array.isArray(v)) v.forEach((id) => typeof id === 'string' && out.add(id));
      else if (k === 'evidence_id' && typeof v === 'string') out.add(v);
      else collectEvidenceIds(v, out);
    }
  }
  return out;
}

const splitCap = (list, cap) => [list.slice(0, cap), list.slice(cap)];

// ── One profile ─────────────────────────────────────────────────────────────

function buildProfile(entry, prof, ctx) {
  const slug = profileSlug(entry.id);
  const inline = new Map();
  for (const item of [...(prof.dossier || []), ...(prof.in_her_own_words || [])]) {
    for (const r of item.records || []) inline.set(r.evidence_id, r);
  }

  const sections = (prof.sections || []).map((s) => mapSection(s, ctx));
  const ownWords = prof.in_her_own_words || [];
  const [quranInline, quranAppendix] = splitCap((prof.quran_links || []).map((q) => mapQuranLink(q, ctx)), INLINE_CAPS.quran_links);
  const [oqInline, oqAppendix] = splitCap((prof.open_questions || []).map((q) => mapOpenQuestion(q, ctx)), INLINE_CAPS.open_questions);
  const [exInline, exAppendix] = splitCap((prof.excluded_evidence || []).map(mapExcluded), INLINE_CAPS.excluded_evidence);

  const appendix = {
    sections: sections.filter((s) => s.prominence !== 'featured'),
    in_her_own_words: ownWords.filter((ow) => ow.prominence !== 'featured').map((ow) => mapOwnWord(ow, ctx, false)),
    dossier: (prof.dossier || []).map((d) => mapDossier(d, ctx)),
    quran_links: quranAppendix,
    open_questions: oqAppendix,
    excluded_evidence: exAppendix,
  };
  const hasAppendix = Object.values(appendix).some((list) => list.length > 0);

  const sources = {};
  let missing = 0;
  for (const eid of [...collectEvidenceIds(prof)].sort()) {
    const rec = inline.get(eid) || ctx.store.get(eid);
    if (rec) sources[eid] = primaryRecord(rec, ctx);
    else missing += 1;
  }
  const sourcesBytes = Buffer.byteLength(JSON.stringify(sources));
  const shards = SHARD_THRESHOLDS.find((t) => sourcesBytes > t.minBytes)?.shards || 1;

  const featuredSections = sections.filter((s) => s.prominence === 'featured');
  const featuredOwnWords = ownWords.filter((ow) => ow.prominence === 'featured').map((ow) => mapOwnWord(ow, ctx, true));

  const profile = {
    id: prof.id,
    slug,
    monogram: profileMonogram(prof.names.name_en),
    display_group: entry.display_group,
    source_tier: entry.source_tier,
    source_shards: shards,
    names: {
      name_en: prof.names.name_en,
      name_plain: prof.names.name_plain,
      kunyah_and_titles: normalizeTitles(prof.names.kunyah_and_titles),
      name_variants: (prof.names.name_variants || []).map((nv) => ({ text: ourText(nv.text), sources: links(nv.sources, ctx) })),
    },
    category_basis: { note: ourText(prof.category_basis?.note || ''), sources: links(prof.category_basis?.sources, ctx) },
    alternate_classifications: (prof.alternate_classifications || []).map((ac) => ({
      category: ac.category || '',
      note: ourText(ac.note || ''),
      sources: links(ac.sources, ctx),
    })),
    identity: {
      confidence: prof.identity?.confidence || 'uncontested',
      possibly_same_as: prof.identity?.possibly_same_as || [],
      note: ourText(prof.identity?.note || ''),
      sources: links(prof.identity?.sources, ctx),
    },
    facts: mapFacts(prof.facts, ctx),
    relations: (prof.relations || []).map((rel) => ({
      type: rel.type || 'other',
      person: ourText(rel.person || ''),
      detail: ourText(rel.detail || ''),
      sources: links(rel.sources, ctx),
    })),
    overview: { card_hook: ourText(prof.overview.card_hook), blocks: (prof.overview.blocks || []).map((b) => mapBlock(b, ctx)) },
    sections: featuredSections,
    in_her_own_words: featuredOwnWords,
    quran_links: quranInline,
    open_questions: oqInline,
    excluded_evidence: exInline,
    open_gaps: (prof.open_gaps || []).map((g) => ({
      statement: ourText(g.statement || ''),
      why_not_included: ourText(g.why_not_included || ''),
    })),
    dive_deeper_links: (prof.dive_deeper_links || []).map((dl) => ({ title: dl.title || dl.label || '', url: dl.url || '' })),
    counts: {
      sections_appendix: appendix.sections.length,
      own_words_appendix: appendix.in_her_own_words.length,
      dossier_total: appendix.dossier.length,
      quran_links_appendix: quranAppendix.length,
      open_questions_appendix: oqAppendix.length,
      excluded_total: exInline.length + exAppendix.length,
      excluded_appendix: exAppendix.length,
    },
    has_appendix: hasAppendix,
  };

  const indexEntry = {
    ...Object.fromEntries(Object.entries(entry).map(([k, v]) => [k, typeof v === 'string' && (k.endsWith('_display') || k === 'card_hook') ? ourText(v) : v])),
    kunyah_and_titles: normalizeTitles(entry.kunyah_and_titles || prof.names.kunyah_and_titles),
    slug,
    monogram: profile.monogram,
    tribe_display: profile.facts.tribe?.basis !== 'unknown' ? profile.facts.tribe?.display || '' : '',
  };

  return { slug, profile, appendix: hasAppendix ? appendix : null, sources, shards, missing, indexEntry };
}

function writeShards(dir, sources, shards) {
  if (shards === 1) {
    fs.writeFileSync(path.join(dir, 'sources.json'), JSON.stringify(sources));
    return;
  }
  const buckets = Array.from({ length: shards }, () => ({}));
  for (const [eid, rec] of Object.entries(sources)) buckets[sourceShardIndex(eid, shards)][eid] = rec;
  buckets.forEach((b, i) => fs.writeFileSync(path.join(dir, `sources-${i}.json`), JSON.stringify(sortedObject(b))));
}

// ── Main ────────────────────────────────────────────────────────────────────

function main() {
  const coreFile = path.join(SRC, 'wives_profiles_core.json');
  if (!fs.existsSync(coreFile)) throw new Error(`missing source core file: ${coreFile}`);
  const rawCore = readJson(coreFile);

  const coreCheck = validateCoreIndex(rawCore);
  if (coreCheck.errors.length) throw new Error(`core index failed validation:\n  - ${coreCheck.errors.join('\n  - ')}`);

  const compiled = new Map();
  const errors = [];
  for (const entry of rawCore.profiles_index) {
    const fp = path.join(SRC, entry.profile_detail_file);
    if (!fs.existsSync(fp)) { errors.push(`missing profile file for ${entry.id}: ${fp}`); continue; }
    const prof = readJson(fp);
    errors.push(...validateCompiledProfile(prof, entry.id).errors);
    compiled.set(entry.id, prof);
  }
  if (errors.length) throw new Error(`${errors.length} profile validation error(s); nothing imported:\n  - ${errors.slice(0, 30).join('\n  - ')}`);

  const ctx = { store: loadEvidenceStore(STORE_PATH), quran: loadQuranCoverage(), shamela: loadShamelaMap() };
  console.log(`[import_wives] source:          ${SRC}`);
  console.log(`[import_wives] evidence store:  ${ctx.store.size} records`);
  console.log(`[import_wives] Shamela map:     ${Object.keys(ctx.shamela.pages).length} exact pages, ${ctx.shamela.unresolved.length} book-level`);

  fs.rmSync(PROFILES_DEST, { recursive: true, force: true });
  fs.rmSync(PUBLIC_DEST, { recursive: true, force: true });
  fs.mkdirSync(PROFILES_DEST, { recursive: true });

  const index = [];
  let totalSources = 0;
  let totalMissing = 0;
  for (const entry of rawCore.profiles_index) {
    const out = buildProfile(entry, compiled.get(entry.id), ctx);
    fs.writeFileSync(path.join(PROFILES_DEST, `${out.slug}.json`), JSON.stringify(out.profile));
    const pubDir = path.join(PUBLIC_DEST, out.slug);
    fs.mkdirSync(pubDir, { recursive: true });
    writeShards(pubDir, out.sources, out.shards);
    if (out.appendix) fs.writeFileSync(path.join(pubDir, 'appendix.json'), JSON.stringify(out.appendix));
    totalSources += Object.keys(out.sources).length;
    totalMissing += out.missing;
    index.push(out.indexEntry);
  }
  if (totalMissing > 0) throw new Error(`${totalMissing} cited evidence ids have no primary text; fix the evidence store`);

  const sha256 = crypto.createHash('sha256').update(fs.readFileSync(coreFile)).digest('hex');
  const core = {
    schema_version: rawCore.schema_version,
    source_sha256: sha256,
    display_groups: rawCore.display_groups,
    profiles_index: index,
  };
  fs.writeFileSync(path.join(DATA_DEST, 'core.json'), `${JSON.stringify(core, null, 2)}\n`);

  console.log(`[import_wives] imported ${index.length} profiles, ${totalSources} primary texts (0 missing)`);
  console.log(`[import_wives] source sha256    ${sha256}`);
}

try {
  main();
} catch (err) {
  console.error(`[import_wives] ${err.message}`);
  process.exit(1);
}
