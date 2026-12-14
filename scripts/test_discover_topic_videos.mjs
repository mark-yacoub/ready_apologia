#!/usr/bin/env node
/**
 * Built-HTML & full payload audit for Discover Topic Videos + Christian Topics Hub
 * (`npm run audit:discover-topic-videos`).
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  ALL_VIDEO_TOPICS,
  CHRISTIAN_HUB,
  CHRISTIAN_VIDEO_TOPICS,
  DISCOVER_VIDEO_TOPICS,
  HUB_DISCOVER_SLUGS,
  SINGLE_PAGE_DISCOVER_SLUGS,
  topicRouteHref,
} from '../src/utils/topicVideos/config.js';
import { FEATURED_BY_SLUG } from '../src/data/apologists.js';

const args = process.argv.slice(2);
const distIdx = args.indexOf('--dist');
const DIST = path.resolve(distIdx > -1 && args[distIdx + 1] ? args[distIdx + 1] : 'dist');
// Local BUILD_BOOKS/BUILD_SURAHS builds: skip verse-chip targets (same flag as test_apologist_pages.mjs).
const ALLOW_SLICED = args.includes('--allow-sliced');
const MAX_HTML_BYTES = 400_000;

if (!fs.existsSync(DIST)) {
  console.error(`✗ ${DIST} not found: run astro build first`);
  process.exit(1);
}

const failures = [];
const check = (cond, msg) => { if (!cond) failures.push(msg); };
const read = (rel) => fs.readFileSync(path.join(DIST, rel), 'utf8');
const distPageExists = (href) => {
  if (typeof href !== 'string' || !href.startsWith('/')) return false;
  const clean = href.replace(/^\/+|\/+$/g, '');
  return Boolean(clean) && (
    fs.existsSync(path.join(DIST, clean, 'index.html')) ||
    fs.existsSync(path.join(DIST, `${clean}.html`))
  );
};

const singleSet = new Set(SINGLE_PAGE_DISCOVER_SLUGS);
const hubSet = new Set(HUB_DISCOVER_SLUGS);

function auditTopicPage(topic, backHref) {
  const route = topicRouteHref(topic);
  const videoRel = path.join(route.replace(/^\/+/, ''), 'index.html');
  if (!fs.existsSync(path.join(DIST, videoRel))) {
    failures.push(`${videoRel}: missing built topic videos page`);
    return;
  }

  const html = read(videoRel);
  const bytes = Buffer.byteLength(html);
  check(bytes <= MAX_HTML_BYTES, `${videoRel}: ${bytes} bytes > ${MAX_HTML_BYTES}`);
  const h1Count = (html.match(/<h1[\s>]/g) || []).length;
  check(h1Count === 1, `${videoRel}: expected 1 <h1>, found ${h1Count}`);
  check(!/<iframe[\s>]/.test(html), `${videoRel}: must not render live <iframe> tags`);
  const thumbs = html.match(/<img\b[^>]*\bsrc="https:\/\/i\.ytimg\.com\/[^>]*>/g) || [];
  check(thumbs.length > 0, `${videoRel}: no server-rendered YouTube thumbnails`);
  for (const img of thumbs) {
    check(/\bloading="lazy"/.test(img), `${videoRel}: YouTube thumbnail missing loading="lazy"`);
  }
  check(html.includes(`href="${backHref}"`), `${videoRel}: missing back link to ${backHref}`);

  const payloadMatch = html.match(
    new RegExp(`<script[^>]*id="dtv-data-${topic.slug}"[^>]*>([\\s\\S]*?)<\\/script>`),
  );
  check(Boolean(payloadMatch), `${videoRel}: missing JSON payload script #dtv-data-${topic.slug}`);
  if (!payloadMatch) return;

  const payload = JSON.parse(payloadMatch[1]);
  check(Array.isArray(payload.clips) && payload.clips.length > 0, `${videoRel}: payload.clips is empty`);

  for (const clip of payload.clips || []) {
    for (const [pageSlug] of clip.sp || []) {
      if (pageSlug) {
        check(
          FEATURED_BY_SLUG.has(pageSlug),
          `${videoRel}: clip ${clip.v} references non-featured speaker /apologists/${pageSlug}`,
        );
      }
    }
    for (const [, href] of ALLOW_SLICED ? [] : clip.vs || []) {
      check(
        distPageExists(href),
        `${videoRel}: clip ${clip.v} verse chip targets missing route ${href}`,
      );
    }
  }
}

// 1. Audit the 11 Discover video pages + companion pills on article pages
for (const topic of DISCOVER_VIDEO_TOPICS) {
  const { slug } = topic;
  auditTopicPage(topic, `/discover/${slug}`);

  // Top-only pill: no sub-page of the dossier renders it.
  const topicDir = path.join(DIST, 'discover', slug);
  for (const entry of fs.existsSync(topicDir) ? fs.readdirSync(topicDir, { withFileTypes: true }) : []) {
    const subRel = path.join('discover', slug, entry.name, 'index.html');
    if (!entry.isDirectory() || entry.name === 'videos' || !fs.existsSync(path.join(DIST, subRel))) continue;
    check(!/data-dtv-pill=/.test(read(subRel)), `${subRel}: sub-page must not render the Videos pill`);
  }

  const pageRel = path.join('discover', slug, 'index.html');
  if (!fs.existsSync(path.join(DIST, pageRel))) {
    failures.push(`${pageRel}: missing Discover topic page`);
  } else {
    const pageHtml = read(pageRel);
    const pillMatches = [...pageHtml.matchAll(new RegExp(`<a\\b[^>]*data-dtv-pill="${slug}"[^>]*>`, 'g'))];
    check(pillMatches.length === 1, `${pageRel}: expected 1 [data-dtv-pill="${slug}"], found ${pillMatches.length}`);
    const h1Match = pageHtml.match(/<h1\b[^>]*>/);
    check(Boolean(h1Match), `${pageRel}: missing <h1>`);
    if (pillMatches.length === 1 && h1Match) {
      check(
        pillMatches[0][0].includes(`href="/discover/${slug}/videos"`),
        `${pageRel}: pill does not link to /discover/${slug}/videos`,
      );
      if (singleSet.has(slug)) {
        check(
          pillMatches[0].index < h1Match.index,
          `${pageRel}: expected single-page pill before <h1>`,
        );
      } else if (hubSet.has(slug)) {
        check(
          pillMatches[0].index > h1Match.index,
          `${pageRel}: expected hub pill after <h1>`,
        );
      }
    }
  }
}

// 2. Audit Explore Christian Topics hub + all 6 Core Christian topic pages
const discoverIndexRel = path.join('discover', 'index.html');
if (fs.existsSync(path.join(DIST, discoverIndexRel))) {
  const discoverIndexHtml = read(discoverIndexRel);
  check(
    discoverIndexHtml.includes(`href="${CHRISTIAN_HUB.href}"`),
    `${discoverIndexRel}: missing card link to ${CHRISTIAN_HUB.href}`,
  );
} else {
  failures.push(`${discoverIndexRel}: missing Discover hub page`);
}

const christianHubRel = path.join('discover', 'christian-topics', 'index.html');
if (!fs.existsSync(path.join(DIST, christianHubRel))) {
  failures.push(`${christianHubRel}: missing Explore Christian Topics hub page`);
} else {
  const hubHtml = read(christianHubRel);
  const bytes = Buffer.byteLength(hubHtml);
  check(bytes <= MAX_HTML_BYTES, `${christianHubRel}: ${bytes} bytes > ${MAX_HTML_BYTES}`);
  check((hubHtml.match(/<h1[\s>]/g) || []).length === 1, `${christianHubRel}: expected 1 <h1>`);
  check(hubHtml.includes('href="/discover"'), `${christianHubRel}: missing back link to /discover`);
  for (const t of CHRISTIAN_VIDEO_TOPICS) {
    check(
      hubHtml.includes(`href="${topicRouteHref(t)}"`),
      `${christianHubRel}: missing link to ${topicRouteHref(t)}`,
    );
  }
}

for (const topic of CHRISTIAN_VIDEO_TOPICS) {
  auditTopicPage(topic, CHRISTIAN_HUB.href);
}

// 3. Verify excluded page has zero topic-videos pill
const tceRel = path.join('discover', 'through-christian-eyes', 'index.html');
if (fs.existsSync(path.join(DIST, tceRel))) {
  const tceHtml = read(tceRel);
  check(!/data-dtv-pill=/.test(tceHtml), `${tceRel}: excluded page must not render a topic-videos pill`);
} else {
  failures.push(`${tceRel}: missing excluded Discover page`);
}

if (failures.length) {
  for (const f of failures.slice(0, 50)) console.error(`✗ ${f}`);
  if (failures.length > 50) console.error(`… and ${failures.length - 50} more`);
  console.error(`✗ discover topic videos: ${failures.length} failure(s)`);
  process.exit(1);
}

console.log(`✓ discover topic videos: all ${ALL_VIDEO_TOPICS.length} topic pages, pills, Christian Topics hub, and full payloads verified`);
