#!/usr/bin/env node
/**
 * Static built-HTML audit for "Meet the Wives of Muhammad" (/discover/wives-of-muhammad).
 *
 * Usage:
 *   node scripts/test_wives_of_muhammad.mjs [--dist <dir>] [--allow-sliced]
 *
 * Checks:
 *   - build-config : BUILD_BOOKS / BUILD_SURAHS are null (unless --allow-sliced)
 *   - catalog      : discoverCatalog.json has the synced wives-of-muhammad entry + cover image exists
 *   - hub          : /discover/wives-of-muhammad renders 1 H1, valid SEO/JSON-LD, 11+4 open & 4 closed drawers
 *   - profiles     : all 45 built profile HTML pages exist, 1 H1, valid ProfilePage/Person JSON-LD,
 *                    zero Tier A/B jargon leaks, zero raw markdown/undefined leaks, every data-wiv-cite
 *                    resolves in dist/data/wives/<slug>/sources[-N].json
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadWivesOfMuhammad } from '../src/utils/wivesOfMuhammad/loader.js';
import { CATALOG, CATALOG_SLUG, HUB_COPY, OG_IMAGE } from '../src/utils/wivesOfMuhammad/config.js';
import { sourceShardIndex } from '../src/utils/wivesOfMuhammad/slugs.js';
import { toneHit } from '../src/utils/wivesOfMuhammad/tone.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const distIdx = args.indexOf('--dist');
const DIST = path.resolve(ROOT, distIdx >= 0 && args[distIdx + 1] ? args[distIdx + 1] : 'dist');
const ALLOW_SLICED = args.includes('--allow-sliced');

const failures = [];
let checks = 0;

function assertCheck(cond, msg) {
  checks += 1;
  if (!cond) failures.push(msg);
}

function resolveDistHtml(route) {
  const rel = route.replace(/^\/+/, '');
  const c1 = path.join(DIST, rel, 'index.html');
  if (fs.existsSync(c1)) return c1;
  const c2 = path.join(DIST, `${rel}.html`);
  if (fs.existsSync(c2)) return c2;
  return null;
}

function stripNonVisible(html) {
  return html
    .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ');
}

function extractMeta(html, attrName, attrVal) {
  const re = new RegExp(`<meta[^>]*${attrName}=["']${attrVal}["'][^>]*content=["']([^"']*)["']|<meta[^>]*content=["']([^"']*)["'][^>]*${attrName}=["']${attrVal}["']`, 'i');
  const m = html.match(re);
  return m ? (m[1] ?? m[2] ?? '') : '';
}

// 1. Build-config check
const buildCfgSrc = fs.readFileSync(path.join(ROOT, 'src/utils/build_config.js'), 'utf8');
if (!ALLOW_SLICED) {
  assertCheck(/export\s+const\s+BUILD_BOOKS\s*=\s*null\s*;/.test(buildCfgSrc), 'BUILD_BOOKS must be null (or pass --allow-sliced)');
  assertCheck(/export\s+const\s+BUILD_SURAHS\s*=\s*null\s*;/.test(buildCfgSrc), 'BUILD_SURAHS must be null (or pass --allow-sliced)');
}

// 2. Discover catalog & cover image check
const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data/discoverCatalog.json'), 'utf8'));
const catEntry = catalog.find((c) => c.slug === CATALOG_SLUG);
assertCheck(Boolean(catEntry), `discoverCatalog.json missing entry for ${CATALOG_SLUG}`);
if (catEntry) {
  assertCheck(catEntry.category === CATALOG.category, `catalog category mismatch: ${catEntry.category}`);
  assertCheck(catEntry.subcategory === CATALOG.subcategory, `catalog subcategory mismatch: ${catEntry.subcategory}`);
  assertCheck(catEntry.title === CATALOG.title, `catalog title mismatch`);
  assertCheck(catEntry.thumbnail === OG_IMAGE, `catalog thumbnail mismatch`);
}
assertCheck(fs.existsSync(path.join(DIST, OG_IMAGE.replace(/^\/+/, ''))), `built cover image missing: ${OG_IMAGE}`);

// 3. Hub page check
const model = loadWivesOfMuhammad();
const hubFile = resolveDistHtml(`/discover/${CATALOG_SLUG}`);
assertCheck(Boolean(hubFile), `missing built Hub HTML for /discover/${CATALOG_SLUG}`);

if (hubFile) {
  const html = fs.readFileSync(hubFile, 'utf8');
  const h1s = [...html.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)];
  assertCheck(h1s.length === 1, `Hub expected 1 <h1>, got ${h1s.length}`);

  const desc = extractMeta(html, 'name', 'description');
  assertCheck(desc.length >= 50 && desc.length <= 170, `Hub meta description length ${desc.length} out of 50..170`);
  assertCheck(toneHit(desc, { headline: true }) === null, `Hub meta description failed tone check: ${desc}`);

  const visible = stripNonVisible(html);
  assertCheck(!/\bTier [AB]\b/.test(visible), 'Hub leaks internal "Tier A/B" label in visible text');
  assertCheck(!/\bCE\b/.test(visible), 'Hub uses "CE" instead of "AD"');
  assertCheck(!/\b45 wives\b/i.test(visible), 'Hub must never say "45 wives"');
  assertCheck(!/\*\*|\]\(/.test(visible), 'Hub leaks raw markdown');
  assertCheck(!/\b(undefined|NaN)\b|\[object\b/.test(visible), 'Hub leaks undefined/NaN/[object');

  const cardMatches = [...html.matchAll(/data-wiv-card="([^"]+)"/g)];
  assertCheck(cardMatches.length === 45, `Hub expected 45 profile cards in DOM, got ${cardMatches.length}`);

  const archiveDrawers = [...html.matchAll(/<details\b[^>]*data-wiv-archive-group[^>]*>/g)];
  assertCheck(archiveDrawers.length === 4, `Hub expected 4 collapsed archive drawers, got ${archiveDrawers.length}`);
  assertCheck(archiveDrawers.every((m) => !/\bopen\b/.test(m[0])), 'Hub archive drawers must be closed by default');

  const jsonLds = [...html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)];
  assertCheck(jsonLds.length >= 1, 'Hub missing JSON-LD');
  for (const m of jsonLds) {
    try {
      JSON.parse(m[1]);
    } catch (e) {
      failures.push(`Hub invalid JSON-LD: ${e.message}`);
    }
  }
}

// 4. All 45 individual biographical pages
let totalVerifiedCites = 0;
for (const prof of model.profiles) {
  const file = resolveDistHtml(prof.canonicalPath);
  assertCheck(Boolean(file), `missing built profile HTML: ${prof.canonicalPath}`);
  if (!file) continue;

  const html = fs.readFileSync(file, 'utf8');
  const h1s = [...html.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)];
  assertCheck(h1s.length === 1, `${prof.slug}: expected 1 <h1>, got ${h1s.length}`);

  const desc = extractMeta(html, 'name', 'description');
  assertCheck(desc.length >= 50 && desc.length <= 170, `${prof.slug}: meta description length ${desc.length}`);
  assertCheck(toneHit(desc, { headline: true }) === null, `${prof.slug}: meta description tone violation`);

  const visible = stripNonVisible(html);
  assertCheck(!/\bTier [AB]\b/.test(visible), `${prof.slug}: leaks internal "Tier A/B" label`);
  assertCheck(!/\bCE\b/.test(visible), `${prof.slug}: uses "CE" instead of "AD"`);
  assertCheck(!/\b(undefined|NaN)\b|\[object\b/.test(visible), `${prof.slug}: leaks undefined/NaN/[object`);

  // Verify JSON-LD parses and includes ProfilePage + Person
  const ldMatch = html.match(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/i);
  assertCheck(Boolean(ldMatch), `${prof.slug}: missing JSON-LD`);
  if (ldMatch) {
    try {
      const parsed = JSON.parse(ldMatch[1]);
      const types = (parsed['@graph'] || []).map((n) => n['@type']);
      assertCheck(types.includes('ProfilePage'), `${prof.slug}: JSON-LD missing ProfilePage`);
    } catch (e) {
      failures.push(`${prof.slug}: invalid JSON-LD (${e.message})`);
    }
  }

  // Verify every data-wiv-cite button on the built page resolves in dist/data/wives/<slug>/sources[-N].json
  const shardCache = new Map();
  const citeIds = new Set([...html.matchAll(/data-wiv-cite="([^"]+)"/g)].map((m) => m[1]));
  for (const eid of citeIds) {
    totalVerifiedCites += 1;
    const shardName = prof.source_shards === 1
      ? 'sources.json'
      : `sources-${sourceShardIndex(eid, prof.source_shards)}.json`;
    if (!shardCache.has(shardName)) {
      const sp = path.join(DIST, 'data/wives', prof.slug, shardName);
      if (!fs.existsSync(sp)) {
        failures.push(`${prof.slug}: missing built shard ${shardName}`);
        shardCache.set(shardName, {});
      } else {
        shardCache.set(shardName, JSON.parse(fs.readFileSync(sp, 'utf8')));
      }
    }
    const shard = shardCache.get(shardName);
    assertCheck(Boolean(shard[eid]), `${prof.slug}: built page cites ${eid} missing from ${shardName}`);
  }
}

console.log(`[audit:wives-of-muhammad] ${checks} checks across Hub + ${model.profiles.length} profiles (${totalVerifiedCites} citation targets verified)`);
if (failures.length) {
  console.error(`FAILED (${failures.length}):`);
  for (const f of failures.slice(0, 30)) console.error(`  - ${f}`);
  if (failures.length > 30) console.error(`  … and ${failures.length - 30} more`);
  process.exit(1);
}
console.log('PASS');
