/**
 * Dataset contract validator for the Wives, Concubines, and Proposals dataset.
 *
 * Run by `scripts/import_wives.js` BEFORE writing to `src/data/` or `public/data/`,
 * and re-checked in unit tests and build-time loaders.
 */

import { DISPLAY_GROUPS } from './config.js';
import { profileSlug } from './slugs.js';

const EXPECTED_GROUP_IDS = DISPLAY_GROUPS.map((g) => g.id);
const VALID_BASIS = new Set(['attested', 'derived', 'unknown']);
const VALID_TIERS = new Set(['A', 'B']);
const FEATURED_CAPS = { sections: 8, dossier: 12, in_her_own_words: 8 };

export function validateCoreIndex(core) {
  const errors = [];
  const warnings = [];

  if (!core || typeof core !== 'object') {
    return { errors: ['core index must be an object'], warnings };
  }
  if (!Array.isArray(core.display_groups) || core.display_groups.length !== EXPECTED_GROUP_IDS.length) {
    errors.push(`display_groups must contain exactly ${EXPECTED_GROUP_IDS.length} groups`);
  } else {
    const ids = core.display_groups.map((g) => g.id);
    if (JSON.stringify(ids) !== JSON.stringify(EXPECTED_GROUP_IDS)) {
      errors.push(`display_groups order mismatch: got [${ids.join(', ')}], expected [${EXPECTED_GROUP_IDS.join(', ')}]`);
    }
    const ranks = core.display_groups.map((g) => g.rank);
    if (JSON.stringify(ranks) !== JSON.stringify([1, 2, 3, 4, 5, 6])) {
      errors.push(`display_groups ranks must be contiguous 1..6, got [${ranks.join(', ')}]`);
    }
  }

  if (!Array.isArray(core.profiles_index) || core.profiles_index.length === 0) {
    errors.push('profiles_index must be a non-empty array');
    return { errors, warnings };
  }

  const seenIds = new Set();
  const seenSlugs = new Set();
  const groupCounts = Object.fromEntries(EXPECTED_GROUP_IDS.map((id) => [id, 0]));

  for (const p of core.profiles_index) {
    if (!p?.id || typeof p.id !== 'string') {
      errors.push('profile entry missing string id');
      continue;
    }
    if (seenIds.has(p.id)) errors.push(`duplicate profile id: ${p.id}`);
    seenIds.add(p.id);

    const slug = profileSlug(p.id);
    if (!slug) errors.push(`empty slug for ${p.id}`);
    if (seenSlugs.has(slug)) errors.push(`duplicate profile slug: ${slug}`);
    seenSlugs.add(slug);

    if (!p.name_en || !p.name_plain) errors.push(`${p.id}: missing name_en or name_plain`);
    if (!p.card_hook || typeof p.card_hook !== 'string') errors.push(`${p.id}: missing card_hook`);
    if (!EXPECTED_GROUP_IDS.includes(p.display_group)) {
      errors.push(`${p.id}: unknown display_group "${p.display_group}"`);
    } else {
      groupCounts[p.display_group] += 1;
    }
    if (!VALID_TIERS.has(p.source_tier)) {
      errors.push(`${p.id}: invalid source_tier "${p.source_tier}"`);
    }
    if (!p.profile_detail_file) errors.push(`${p.id}: missing profile_detail_file`);
  }

  // Cross-check display_groups counts and profile_ids membership
  if (Array.isArray(core.display_groups)) {
    for (const g of core.display_groups) {
      if (g.count !== groupCounts[g.id]) {
        errors.push(`group ${g.id}: declared count ${g.count} != actual ${groupCounts[g.id]}`);
      }
      if (!Array.isArray(g.profile_ids) || g.profile_ids.length !== g.count) {
        errors.push(`group ${g.id}: profile_ids length mismatch`);
      } else {
        for (const pid of g.profile_ids) {
          if (!seenIds.has(pid)) errors.push(`group ${g.id}: references unknown profile id ${pid}`);
        }
      }
    }
    // Critical UX guardrail: canonical wives must never silently absorb disputed_brief_notices
    const canonical = core.display_groups.find((g) => g.id === 'wives_canonical');
    if (canonical && canonical.count !== 11) {
      errors.push(`wives_canonical must have exactly 11 profiles, got ${canonical.count}`);
    }
  }

  return { errors, warnings };
}

export function validateCompiledProfile(profile, expectedId) {
  const errors = [];
  const warnings = [];
  const pid = profile?.id || expectedId || '<unknown>';

  if (!profile || typeof profile !== 'object') {
    return { errors: [`${pid}: profile must be an object`], warnings };
  }
  if (expectedId && profile.id !== expectedId) {
    errors.push(`${expectedId}: profile.id "${profile.id}" does not match index id`);
  }
  if (!profile.names?.name_en || !profile.names?.name_plain) {
    errors.push(`${pid}: missing names.name_en / name_plain`);
  }
  if (!profile.overview?.card_hook || !Array.isArray(profile.overview?.blocks) || profile.overview.blocks.length === 0) {
    errors.push(`${pid}: overview must have card_hook and non-empty blocks[]`);
  }
  if (!profile.facts || typeof profile.facts !== 'object') {
    errors.push(`${pid}: missing facts object`);
  } else {
    for (const [fk, fv] of Object.entries(profile.facts)) {
      if (!fv || typeof fv !== 'object' || !VALID_BASIS.has(fv.basis)) {
        errors.push(`${pid}.facts.${fk}: invalid basis "${fv?.basis}"`);
      }
      if (fv?.basis === 'unknown' && fv.sort_value !== null && fv.sort_value !== undefined) {
        errors.push(`${pid}.facts.${fk}: basis="unknown" must have null sort_value`);
      }
    }
  }

  for (const [field, cap] of Object.entries(FEATURED_CAPS)) {
    const arr = profile[field];
    if (!Array.isArray(arr)) {
      errors.push(`${pid}: ${field} must be an array`);
      continue;
    }
    const featCount = arr.filter((x) => x?.prominence === 'featured').length;
    if (featCount > cap) {
      errors.push(`${pid}: ${field} has ${featCount} featured items (cap ${cap})`);
    }
  }

  // Validate URLs on dive_deeper_links and sources
  for (const dl of profile.dive_deeper_links || []) {
    if (dl?.url && !/^https:\/\//.test(dl.url)) {
      errors.push(`${pid}: dive_deeper_links URL must be https://, got "${dl.url}"`);
    }
  }

  return { errors, warnings };
}
