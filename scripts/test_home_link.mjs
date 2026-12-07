#!/usr/bin/env node
/**
 * Built-HTML audit for the header and sidebar home links (`npm run audit:home-link`).
 *
 *   node scripts/test_home_link.mjs [--dist dist]
 *
 * Verifies every built page with `.app-header` has exactly one brand `<a href="/">`
 * (wrapping the logo and SITE_NAME) and a separate `#header-page-title` back-to-top
 * `<button ... hidden>`, and that `#scripture-nav-sidebar` carries `.sidebar-home-link`.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { SITE_NAME } from '../src/utils/site.js';

const arg = name => { const i = process.argv.indexOf(name); return i > -1 ? process.argv[i + 1] : null; };
const DIST = path.resolve(arg('--dist') || 'dist');

if (!existsSync(DIST)) {
  console.error(`dist not found: ${DIST} (build first, or pass --dist)`);
  process.exit(2);
}

// Read base from astro.config.mjs if present; default '/'.
let expectedHref = '/';
const configPath = path.resolve('astro.config.mjs');
if (existsSync(configPath)) {
  const cfg = readFileSync(configPath, 'utf8');
  const m = cfg.match(/^\s*base:\s*['"]([^'"]+)['"]/m);
  if (m && m[1] && m[1] !== '/') {
    expectedHref = `${m[1].replace(/\/$/, '')}/`;
  }
}

const htmlFiles = [];
(function walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (entry.name.endsWith('.html')) htmlFiles.push(full);
  }
})(DIST);

const failures = [];
const fail = (file, reason) => {
  if (failures.length < 20) failures.push(`${path.relative(DIST, file)}: ${reason}`);
};

let checked = 0;
const escapedHref = expectedHref.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const homeLinkRe = new RegExp(`<a\\b[^>]*\\bhref="${escapedHref}"[^>]*>`, 'g');

for (const file of htmlFiles) {
  const html = readFileSync(file, 'utf8');

  if (html.includes('class="app-header"')) {
    checked++;
    const headerMatch = html.match(/<header\b[^>]*\bclass="app-header"[\s\S]*?<\/header>/);
    if (!headerMatch) {
      fail(file, 'malformed <header class="app-header"> block');
      continue;
    }
    const header = headerMatch[0];
    const homeLinks = [...header.matchAll(homeLinkRe)];
    if (homeLinks.length !== 1) {
      fail(file, `expected 1 <a href="${expectedHref}"> in .app-header, found ${homeLinks.length}`);
    } else {
      const openTag = homeLinks[0][0];
      if (!/\bclass="[^"]*\bbrand-home-link\b/.test(openTag)) {
        fail(file, `home link in .app-header missing class "brand-home-link"`);
      }
      const startIdx = homeLinks[0].index;
      const closeIdx = header.indexOf('</a>', startIdx);
      const linkBlock = closeIdx > -1 ? header.slice(startIdx, closeIdx + 4) : '';
      if (!linkBlock.includes('header-shield-logo')) {
        fail(file, 'home link in .app-header missing header-shield-logo');
      }
      if (!linkBlock.includes(`>${SITE_NAME}<`)) {
        fail(file, `home link in .app-header missing >${SITE_NAME}<`);
      }
    }

    const titleBtnMatch = header.match(/<button\b[^>]*\bid="header-page-title"[^>]*>/);
    if (!titleBtnMatch) {
      fail(file, 'missing <button id="header-page-title"> in .app-header');
    } else if (!/\bhidden\b/.test(titleBtnMatch[0])) {
      fail(file, '#header-page-title button missing hidden attribute');
    }
  }

  if (html.includes('id="scripture-nav-sidebar"')) {
    const sidebarLinkRe = new RegExp(
      `<a\\b(?=[^>]*\\bhref="${escapedHref}")(?=[^>]*\\bclass="[^"]*\\bsidebar-home-link\\b)[^>]*>`
    );
    if (!sidebarLinkRe.test(html)) {
      fail(file, `#scripture-nav-sidebar missing <a href="${expectedHref}" class="sidebar-home-link">`);
    }
  }
}

if (failures.length) {
  for (const line of failures) console.error(`✗ ${line}`);
  process.exit(1);
}

console.log(`✓ ${checked} pages checked`);
