#!/usr/bin/env node
/**
 * Generates scripts/wives_shamela_map.json: the exact Shamela page URL for every classical
 * biography page cited by the Wives of Muhammad dataset (Ibn Hishām, Ibn Saʿd, al-Ṭabarī's
 * Tārīkh, Zād al-Maʿād, al-Iṣābah).
 *
 * Why it is needed: the dataset cites printed volume/page (`ibnsad:v08p042`), but Shamela URLs
 * use a sequential page id (`shamela.ws/book/1686/2710`). The offset varies by book and volume,
 * so every page is resolved against Shamela itself: fetch `/book/<id>/<seq>`, read the printed
 * "ج<vol> - ص<page>" from the page title, and step until it matches. A starting guess comes from
 * the OpenITI page markers of the same Shamela edition (and from the previous map, if any).
 *
 * Output: { generated_at, books, pages: { "<corpus>:vNNpNNN": { url, title } }, unresolved: [keys] }
 * Pages that cannot be matched are listed in `unresolved`; the importer links those to the book,
 * labelled as such, never to a guessed page.
 *
 * Usage:
 *   node scripts/gen_wives_shamela_map.mjs            # resolve (network; ~3 min, 6 requests at a time)
 *   node scripts/gen_wives_shamela_map.mjs --check    # offline: every cited page is resolved or listed
 *   [--store <evidence_store.jsonl>] [--raw <classical_biographies dir>]
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SHAMELA_BOOKS } from '../src/utils/wivesOfMuhammad/config.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'scripts/wives_shamela_map.json');
const WIVES = path.join(os.homedir(), 'Documents/data_collection/islamicdata/articles/wives');
const argVal = (flag, fallback) => {
  const i = process.argv.indexOf(flag);
  return i > -1 && process.argv[i + 1] ? path.resolve(process.argv[i + 1]) : fallback;
};
const STORE = argVal('--store', path.join(WIVES, 'scratch/evidence/evidence_store.jsonl'));
const RAW_DIR = argVal('--raw', path.join(WIVES, 'raw_sources/classical_biographies'));
const CHECK_ONLY = process.argv.includes('--check');
const CONCURRENCY = 6;
const MAX_STEPS = 10;

const keyOf = (corpus, vol, page) => `${corpus}:v${String(vol).padStart(2, '0')}p${String(page).padStart(3, '0')}`;

/** Every (corpus, vol, page) cited in the evidence store. */
function citedPages() {
  const pages = new Map();
  for (const line of fs.readFileSync(STORE, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    const rec = JSON.parse(line);
    const loc = rec.source_locator || {};
    if (SHAMELA_BOOKS[rec.corpus_id] && loc.volume && loc.page) {
      pages.set(keyOf(rec.corpus_id, loc.volume, loc.page), { corpus: rec.corpus_id, vol: Number(loc.volume), page: Number(loc.page) });
    }
  }
  return pages;
}

function loadPrevious() {
  if (!fs.existsSync(OUT)) return {};
  const raw = JSON.parse(fs.readFileSync(OUT, 'utf8'));
  const pages = raw.pages || raw; // accept the earlier flat { key: url } format as seeds
  return Object.fromEntries(Object.entries(pages).map(([k, v]) => [k, typeof v === 'string' ? v : v.url]));
}

/** OpenITI page markers (PageV01P001…) give the sequential position of each printed page. */
function openitiIndex(corpus) {
  const file = path.join(RAW_DIR, SHAMELA_BOOKS[corpus].openiti);
  const idx = new Map();
  if (!fs.existsSync(file)) return idx;
  let n = 0;
  for (const [, v, p] of fs.readFileSync(file, 'utf8').matchAll(/PageV(\d+)P(\d+)/g)) {
    if (Number(v) === 0) continue;
    n += 1;
    const k = `${Number(v)}:${Number(p)}`;
    if (!idx.has(k)) idx.set(k, n);
  }
  return idx;
}

async function printedPageAt(bookId, seq) {
  const res = await fetch(`https://shamela.ws/book/${bookId}/${seq}`, { headers: { 'User-Agent': 'ReadyApologia-citation-check' } });
  if (!res.ok) return null;
  const html = await res.text();
  const title = html.match(/<title>([^<]*)<\/title>/)?.[1]?.trim() || '';
  const m = title.match(/ج(\d+)\s*-\s*ص(\d+)/);
  return m ? { vol: Number(m[1]), page: Number(m[2]), title } : null;
}

async function resolvePage({ corpus, vol, page }, seed) {
  const bookId = SHAMELA_BOOKS[corpus].id;
  let seq = Math.max(1, seed);
  for (let step = 0; step < MAX_STEPS; step++) {
    const got = await printedPageAt(bookId, seq);
    if (!got) return null;
    if (got.vol === vol && got.page === page) return { url: `https://shamela.ws/book/${bookId}/${seq}`, title: got.title };
    const next = got.vol === vol ? seq + (page - got.page) : seq + (vol - got.vol) * 300;
    if (next === seq) return null; // printed page missing in this edition (e.g. skipped number)
    seq = Math.max(1, next);
  }
  return null;
}

async function pool(items, worker) {
  const results = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await worker(items[i]);
    }
  }));
  return results;
}

async function main() {
  const cited = citedPages();

  if (CHECK_ONLY) {
    const map = JSON.parse(fs.readFileSync(OUT, 'utf8'));
    const known = new Set([...Object.keys(map.pages || {}), ...(map.unresolved || [])]);
    const missing = [...cited.keys()].filter((k) => !known.has(k));
    if (missing.length) {
      console.error(`[shamela-map] ${missing.length} cited page(s) not in the map; re-run without --check:\n  ${missing.slice(0, 20).join('\n  ')}`);
      process.exit(1);
    }
    console.log(`[shamela-map] OK: ${cited.size} cited pages (${Object.keys(map.pages).length} exact, ${map.unresolved.length} book-level)`);
    return;
  }

  const previous = loadPrevious();
  const indexes = Object.fromEntries(Object.keys(SHAMELA_BOOKS).map((c) => [c, openitiIndex(c)]));
  const entries = [...cited.entries()].sort(([a], [b]) => a.localeCompare(b));
  const resolved = await pool(entries, async ([key, ref]) => {
    const prevSeq = Number(previous[key]?.split('/').pop());
    const seed = prevSeq || indexes[ref.corpus].get(`${ref.vol}:${ref.page}`) || ref.page;
    return [key, await resolvePage(ref, seed)];
  });

  const pages = {};
  const unresolved = [];
  for (const [key, hit] of resolved) {
    if (hit) pages[key] = hit;
    else unresolved.push(key);
  }
  const out = {
    generated_at: new Date().toISOString().slice(0, 10),
    books: Object.fromEntries(Object.entries(SHAMELA_BOOKS).map(([c, b]) => [c, `https://shamela.ws/book/${b.id}`])),
    pages,
    unresolved,
  };
  fs.writeFileSync(OUT, `${JSON.stringify(out, null, 2)}\n`);
  console.log(`[shamela-map] ${Object.keys(pages).length}/${entries.length} pages matched exactly; ${unresolved.length} book-level: ${unresolved.join(', ') || 'none'}`);
}

main().catch((err) => {
  console.error(`[shamela-map] ${err.message}`);
  process.exit(1);
});
