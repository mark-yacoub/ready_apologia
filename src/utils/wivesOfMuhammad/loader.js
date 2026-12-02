/**
 * Build-time view model for /discover/wives-of-muhammad (hub + 45 portrait pages).
 *
 * Input: the imported data in src/data/discover/islam/prophet/wives/ (already normalised by
 * scripts/import_wives.js). This module only does presentation: groups, compact bio labels
 * derived from attested numeric fields, verified site links, SEO, and navigation.
 * It never rewrites prose and never guesses a label the dataset does not state.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadIslamicCommentaries } from '../islamic_commentaries_loader.js';
import { loadHadithModel } from '../hadithLoader.js';
import {
  BASE,
  BASE_PATH,
  CATALOG,
  DATA_PUBLIC_BASE,
  DISPLAY_GROUPS,
  DISPLAY_GROUP_BY_ID,
  FACT_GROUPS,
  FACT_LABELS,
  HUB_COPY,
  IDENTITY_LABELS,
  RELATION_LABELS,
  SOURCE_TIER_LABELS,
  UNKNOWN_FACT_TEXT,
} from './config.js';
import { sortProfiles } from './slugs.js';
import { formatDuration, formatShortYear, formatTribeShort } from './text.js';
import { toneHit } from './tone.js';
import { validateCoreIndex } from './validate.js';

const DATA_REL = 'src/data/discover/islam/prophet/wives';

function resolveRepoRoot() {
  if (fs.existsSync(path.join(process.cwd(), DATA_REL, 'core.json'))) return process.cwd();
  return path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
}

// ── Site link context ───────────────────────────────────────────────────────

function buildLinkContext(root) {
  const quranMeta = JSON.parse(fs.readFileSync(path.join(root, 'src/data/quran/arabic/meta.json'), 'utf8'));
  const tafsir = { tabari: new Set(), ibn_kathir: new Set() };
  for (const [key, list] of Object.entries(loadIslamicCommentaries() || {})) {
    for (const c of list || []) {
      if ((c.commentary || c.commentary_arabic) && tafsir[c.id]) tafsir[c.id].add(key);
    }
  }
  const hadithPermalinks = new Map();
  for (const r of loadHadithModel()?.records?.values?.() || []) {
    const m = r?.permalink?.match(/\/hadith\/(bukhari|muslim)\/([^/?#]+)$/);
    if (m) hadithPermalinks.set(`${m[1]}:${m[2]}`, `${BASE}/hadith/${m[1]}/${m[2]}`);
  }
  return {
    tafsir,
    surahCounts: new Map(quranMeta.map((s) => [Number(s.id), Number(s.total_verses)])),
    hadithPermalinks,
  };
}

/** "33:50" -> verified site route (tafsīr page when built, else surah anchor), or null. */
export function resolveQuranVerseLink(verseRef, ctx) {
  const m = String(verseRef || '').trim().match(/^(\d+):(\d+)/);
  if (!m) return null;
  const [surah, ayah] = [Number(m[1]), Number(m[2])];
  if (ayah < 1 || ayah > (ctx.surahCounts.get(surah) || 0)) return null;
  return ctx.tafsir.tabari.has(`${surah}:${ayah}`) ? `${BASE}/quran/${surah}/${ayah}/tafsir/tabari` : `${BASE}/quran/${surah}#${ayah}`;
}

function enrichSource(src, ctx) {
  let siteHref = src.site_href ? `${BASE}${src.site_href}` : null;
  const qm = siteHref?.match(/\/quran\/(\d+)\/(\d+)\/tafsir\/(tabari|ibn_kathir)$/);
  if (qm && !ctx.tafsir[qm[3]].has(`${qm[1]}:${qm[2]}`)) siteHref = resolveQuranVerseLink(`${qm[1]}:${qm[2]}`, ctx);
  if (!siteHref) siteHref = ctx.hadithPermalinks.get(src.id) || null;
  return { ...src, siteHref };
}

const enrichSources = (list, ctx) => (list || []).map((s) => enrichSource(s, ctx));
const withSources = (obj, ctx) => ({ ...obj, sources: enrichSources(obj.sources, ctx) });

// ── Compact bio labels (numeric, attested fields only) ──────────────────────

/** Hub card stats. Every value comes from an attested `*_sort` number; unknowns are omitted. */
export function buildCardBioStats(item) {
  const stats = [];
  const contract = item.woman_age_at_contract_sort;
  const consummation = item.woman_age_at_consummation_sort;
  const herAge = consummation ?? contract;
  const hisAge = item.muhammad_age_at_event_sort;

  if (contract != null && consummation != null && contract !== consummation) {
    stats.push({ label: 'Married', value: `Age ${contract} (consummated ${consummation})` });
  } else if (herAge != null) {
    stats.push({ label: 'Married', value: `Age ${herAge}` });
  }
  if (hisAge != null) stats.push({ label: 'Muhammad', value: `Age ${hisAge}` });
  if (item.age_gap_years_sort != null) {
    const sheOlder = herAge != null && hisAge != null && herAge > hisAge;
    stats.push({ label: 'Age gap', value: `${item.age_gap_years_sort} yrs${sheOlder ? ' (she older)' : ''}` });
  }
  if (item.children_with_muhammad_sort != null) {
    stats.push({ label: 'Children', value: item.children_with_muhammad_sort === 0 ? 'None' : String(item.children_with_muhammad_sort) });
  }
  if (item.duration_years_sort != null) stats.push({ label: 'Together', value: formatDuration(item.duration_years_sort) });
  if (item.age_at_death_sort != null) {
    stats.push({ label: 'Died', value: `Age ${item.age_at_death_sort}${item.death_year_ce_sort != null ? ` (AD ${item.death_year_ce_sort})` : ''}` });
  } else if (item.death_year_ce_sort != null) {
    stats.push({ label: 'Died', value: `c. AD ${item.death_year_ce_sort}` });
  }
  return stats;
}

/** Profile header strip: same rule as the cards (attested values only, no guessed labels). */
function buildQuickFacts(facts) {
  const out = [];
  const known = (f) => f && f.basis !== 'unknown';
  const push = (label, fact, value) => {
    if (known(fact) && value) out.push({ label, value, alternatesCount: (fact.alternates || []).length });
  };
  push('Origin', facts.tribe, formatTribeShort(facts.tribe?.display));
  push('Date', facts.event_year_ce, formatShortYear(facts.event_year_ce));
  const cons = facts.woman_age_at_consummation;
  const cont = facts.woman_age_at_contract;
  if (known(cons) && cons.sort_value != null) {
    const differs = known(cont) && cont.sort_value != null && cont.sort_value !== cons.sort_value;
    push(differs ? 'Age (consummation)' : 'Age at marriage', cons, `${cons.sort_value} years old`);
  } else if (known(cont) && cont.sort_value != null) {
    push('Age at contract', cont, `${cont.sort_value} years old`);
  }
  const kids = facts.children_with_muhammad;
  if (known(kids) && kids.sort_value != null) push('Children', kids, kids.sort_value === 0 ? 'None' : String(kids.sort_value));
  push('Died', facts.death_year_ce, formatShortYear(facts.death_year_ce));
  return out;
}

function buildFactGroups(facts, ctx) {
  const row = (key) => {
    const f = facts?.[key];
    if (!f) return null;
    const isUnknown = f.basis === 'unknown' || !f.display;
    return {
      key,
      label: FACT_LABELS[key] || key,
      display: isUnknown ? UNKNOWN_FACT_TEXT : f.display,
      isUnknown,
      derivation: f.derivation,
      note: f.note,
      sources: enrichSources(f.sources, ctx),
      alternates: (f.alternates || []).map((a) => withSources(a, ctx)),
    };
  };
  return FACT_GROUPS.map((g) => ({
    id: g.id,
    title: g.title,
    headline: g.headlineKeys.map(row).filter(Boolean),
    details: g.detailKeys.map(row).filter(Boolean),
  }));
}

// ── SEO & navigation ────────────────────────────────────────────────────────

function assertTone(label, text, headline) {
  const hit = toneHit(text, { headline });
  if (hit) throw new Error(`[wivesOfMuhammad] ${label} violates Playbook tone ("${hit}"): ${text}`);
}

function buildProfileSeo(profile, group) {
  const name = profile.names.name_en;
  const title = [`${name}: Biography & Primary Sources`, `${name}: Primary-Source Bio`, `${name} — Biography`]
    .find((t) => t.length <= 60) || `${name.slice(0, 48).trim()} — Bio`;
  const lead = `Primary-source biography of ${name} (${group.singularLabel})`;
  const details = [formatTribeShort(profile.facts?.tribe?.display), formatShortYear(profile.facts?.event_year_ce)].filter(Boolean);
  const options = [
    `${lead}: ${[...details, 'origins, marriage accounts, character, and verified Arabic sources'].join(', ')}.`,
    `${lead}: origins, marriage accounts, household life, and verified Arabic sources.`,
    `Primary-source biography of ${name}: origins, marriage accounts, and verified Arabic sources.`,
  ];
  const description = options.find((d) => d.length <= 165) || options[options.length - 1];
  assertTone(`${profile.id} SEO title`, title, true);
  assertTone(`${profile.id} SEO description`, description, true);
  return { title, description };
}

function buildJumpNav(p) {
  return [
    { id: 'overview', label: 'Overview', show: true },
    { id: 'facts', label: 'Origins & marriage', show: true },
    { id: 'story', label: 'Her life & character', show: p.sections.length > 0 },
    { id: 'words', label: 'In her own words', show: p.in_her_own_words.length > 0 },
    { id: 'quran', label: 'Qurʾān passages', show: p.quran_links.length > 0 },
    { id: 'questions', label: 'Where sources differ', show: p.open_questions.length > 0 },
    { id: 'archive', label: 'Deeper archive', show: p.has_appendix },
  ].filter((n) => n.show).map(({ id, label }) => ({ id, label }));
}

// ── Model ───────────────────────────────────────────────────────────────────

function buildIndexEntry(item) {
  const group = DISPLAY_GROUP_BY_ID[item.display_group];
  return {
    ...item,
    href: `${BASE_PATH}/${item.slug}`,
    groupBadge: group.badgeLabel,
    tribe_short: formatTribeShort(item.tribe_display),
    yearShort: item.event_year_ce_sort != null ? `c. AD ${item.event_year_ce_sort}` : null,
    bioStats: buildCardBioStats(item),
  };
}

function buildProfileView(raw, entry, group, i, members, indexById, ctx) {
  if (!(raw.identity.confidence in IDENTITY_LABELS)) {
    throw new Error(`[wivesOfMuhammad] ${raw.id}: unknown identity.confidence "${raw.identity.confidence}" (add it to IDENTITY_LABELS)`);
  }
  const neighbour = (m) => (m ? { name: m.name_en, href: m.href } : null);
  const view = {
    ...raw,
    canonicalPath: entry.href,
    dataBaseUrl: `${DATA_PUBLIC_BASE}/${raw.slug}`,
    group: { id: group.id, label: group.label, singularLabel: group.singularLabel },
    positionInGroup: i + 1,
    groupTotal: members.length,
    prev: neighbour(members[i - 1]),
    next: neighbour(members[i + 1]),
    tierInfo: SOURCE_TIER_LABELS[raw.source_tier] || SOURCE_TIER_LABELS.B,
    identityBanner: IDENTITY_LABELS[raw.identity.confidence],
    showClassification: raw.identity.confidence !== 'uncontested' || raw.alternate_classifications.length > 0,
    names: { ...raw.names, name_variants: raw.names.name_variants.map((nv) => withSources(nv, ctx)) },
    identity: {
      ...withSources(raw.identity, ctx),
      possiblySameAs: raw.identity.possibly_same_as.map((id) => {
        const m = indexById.get(id);
        return { id, name: m ? m.name_en : id.replace(/_/g, ' '), href: m ? m.href : null };
      }),
    },
    category_basis: withSources(raw.category_basis, ctx),
    alternate_classifications: raw.alternate_classifications.map((ac) => withSources(ac, ctx)),
    overview: { ...raw.overview, blocks: raw.overview.blocks.map((b) => withSources(b, ctx)) },
    quickFacts: buildQuickFacts(raw.facts),
    factGroups: buildFactGroups(raw.facts, ctx),
    relations: raw.relations.map((r) => ({ ...withSources(r, ctx), roleLabel: RELATION_LABELS[r.type] || RELATION_LABELS.other })),
    sections: raw.sections.map((s) => ({ ...s, blocks: s.blocks.map((b) => withSources(b, ctx)) })),
    in_her_own_words: raw.in_her_own_words.map((ow) => withSources(ow, ctx)),
    quran_links: raw.quran_links.map((q) => ({ ...withSources(q, ctx), verseHref: resolveQuranVerseLink(q.verse, ctx) })),
    open_questions: raw.open_questions.map((oq) => ({ ...oq, positions: oq.positions.map((p) => withSources(p, ctx)) })),
    seo: buildProfileSeo(raw, group),
  };
  view.jumpNav = buildJumpNav(view);
  return view;
}

let cachedModel = null;

export function loadWivesOfMuhammad() {
  if (cachedModel) return cachedModel;

  const root = resolveRepoRoot();
  const dataDir = path.join(root, DATA_REL);
  const core = JSON.parse(fs.readFileSync(path.join(dataDir, 'core.json'), 'utf8'));
  const check = validateCoreIndex(core);
  if (check.errors.length) throw new Error(`[wivesOfMuhammad] core.json validation failed:\n  - ${check.errors.join('\n  - ')}`);

  assertTone('CATALOG.title', CATALOG.title, true);
  assertTone('CATALOG.description', CATALOG.description, true);
  assertTone('HUB_COPY.h1', HUB_COPY.h1, true);
  assertTone('HUB_COPY.seoTitle', HUB_COPY.seoTitle, true);
  assertTone('HUB_COPY.seoDescription', HUB_COPY.seoDescription, true);
  assertTone('HUB_COPY.intro', HUB_COPY.intro, false);

  const ctx = buildLinkContext(root);
  const profilesIndex = sortProfiles(core.profiles_index, 'default_order', 'asc').map(buildIndexEntry);
  const indexById = new Map(profilesIndex.map((p) => [p.id, p]));

  const groups = DISPLAY_GROUPS.map((meta) => {
    const ids = core.display_groups.find((g) => g.id === meta.id)?.profile_ids || [];
    const members = ids.map((id, i) => ({ ...indexById.get(id), positionInGroup: i + 1 }));
    return { ...meta, count: members.length, members };
  });

  const profiles = [];
  const profileBySlug = new Map();
  const seenTitles = new Set();
  for (const group of groups) {
    group.members.forEach((entry, i) => {
      const raw = JSON.parse(fs.readFileSync(path.join(dataDir, 'profiles', `${entry.slug}.json`), 'utf8'));
      const view = buildProfileView(raw, entry, group, i, group.members, indexById, ctx);
      if (seenTitles.has(view.seo.title)) throw new Error(`[wivesOfMuhammad] duplicate SEO title: "${view.seo.title}"`);
      seenTitles.add(view.seo.title);
      profiles.push(view);
      profileBySlug.set(view.slug, view);
    });
  }

  cachedModel = {
    meta: { schemaVersion: core.schema_version, sourceSha256: core.source_sha256 },
    groups,
    openGroups: groups.filter((g) => g.openByDefault),
    archiveGroups: groups.filter((g) => !g.openByDefault),
    profilesIndex,
    profiles,
    profileBySlug,
  };
  return cachedModel;
}
