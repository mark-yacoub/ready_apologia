// NODE_OPTIONS='--experimental-sqlite' node --test src/utils/topicVideos/loader.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import {
  ALL_VIDEO_TOPICS,
  CHRISTIAN_HUB,
  CHRISTIAN_VIDEO_TOPICS,
  DISCOVER_VIDEO_TOPICS,
  HUB_DISCOVER_SLUGS,
  SINGLE_PAGE_DISCOVER_SLUGS,
  buildTopicVideosSeo,
  generateChristianTopicsHubSchema,
  generateTopicVideosSchema,
  topicRouteHref,
} from './config.js';
import {
  buildTopicVideosPayload,
  getTopicVideoCount,
  loadChristianTopicsHub,
  pruneTopicVideosPayload,
} from './loader.js';
import {
  INITIAL_VISIBLE,
  buildTopicReelItems,
  computeFilterCounts,
  computeTopicView,
  isDefaultTopicFilter,
  parseTopicFilters,
  serializeTopicFilters,
} from './view.js';
import {
  PLAYBOOK_BODY,
  PLAYBOOK_HEADLINE,
  PLAYBOOK_META,
} from '../discover/playbookTone.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
process.chdir(ROOT);

test('config partitions the canonical 17 topics cleanly and excludes through-christian-eyes', () => {
  assert.equal(DISCOVER_VIDEO_TOPICS.length, 11);
  assert.equal(SINGLE_PAGE_DISCOVER_SLUGS.length, 7);
  assert.equal(HUB_DISCOVER_SLUGS.length, 4);
  assert.equal(CHRISTIAN_VIDEO_TOPICS.length, 6);
  assert.equal(ALL_VIDEO_TOPICS.length, 17);
  assert.ok(!ALL_VIDEO_TOPICS.some((t) => t.slug === 'through-christian-eyes'));
  assert.equal(getTopicVideoCount('through-christian-eyes'), 0);

  if (CHRISTIAN_HUB.ogImage) {
    assert.ok(
      fs.existsSync(path.join(ROOT, 'public', CHRISTIAN_HUB.ogImage.replace(/^\/+/, ''))),
      `missing hub cover image public${CHRISTIAN_HUB.ogImage}`,
    );
  }
  for (const re of [PLAYBOOK_BODY, PLAYBOOK_HEADLINE, PLAYBOOK_META]) {
    assert.equal(CHRISTIAN_HUB.title.match(re), null, `hub title hit tone rule ${re}`);
    assert.equal(CHRISTIAN_HUB.description.match(re), null, `hub desc hit tone rule ${re}`);
  }
});

test('all 17 topics load primary-focus-only sorted clips, valid covers, and compliant SEO metadata', () => {
  const db = new DatabaseSync('data.db', { open: true, readOnly: true });
  const primaryStmt = db.prepare(
    'SELECT COUNT(*) AS cnt FROM short_per_topic WHERE topic_id = ? AND is_primary = 1',
  );
  const scoreStmt = db.prepare(
    'SELECT video_id AS v, composite_score AS cs FROM short_per_topic WHERE topic_id = ? AND is_primary = 1',
  );
  for (const topic of ALL_VIDEO_TOPICS) {
    if (topic.ogImage) {
      assert.ok(
        fs.existsSync(path.join(ROOT, 'public', topic.ogImage.replace(/^\/+/, ''))),
        `${topic.slug}: missing cover image public${topic.ogImage}`,
      );
    }

    const payload = buildTopicVideosPayload(topic.slug);
    assert.ok(payload.clips.length > 0, `${topic.slug}: expected > 0 clips`);
    assert.equal(
      payload.clips.length,
      primaryStmt.get(topic.slug).cnt,
      `${topic.slug}: expected primary-focus-only clip count`,
    );
    if (topic.layout !== 'christian') {
      assert.equal(getTopicVideoCount(topic.slug), payload.clips.length);
      assert.equal(payload.articleHref, `/discover/${topic.slug}`);
      assert.equal(topicRouteHref(topic), `/discover/${topic.slug}/videos`);
    } else {
      assert.equal(payload.articleHref, CHRISTIAN_HUB.href);
      assert.equal(topicRouteHref(topic), `${CHRISTIAN_HUB.href}/${topic.slug}`);
    }

    // Payload is best-first: composite_score never increases down the list.
    const score = new Map(scoreStmt.all(topic.slug).map((r) => [r.v, r.cs ?? -Infinity]));
    for (let i = 1; i < payload.clips.length; i += 1) {
      assert.ok(
        score.get(payload.clips[i - 1].v) >= score.get(payload.clips[i].v),
        `${topic.slug}: sort order broke at index ${i}`,
      );
    }

    const seo = buildTopicVideosSeo({
      topic,
      total: payload.clips.length,
      speakerCount: payload.speakers.length,
    });
    assert.ok(seo.title.length <= 60, `${topic.slug}: SEO title > 60 chars (${seo.title.length})`);
    assert.ok(
      seo.description.length >= 50 && seo.description.length <= 170,
      `${topic.slug}: desc length ${seo.description.length}`,
    );

    for (const re of [PLAYBOOK_BODY, PLAYBOOK_HEADLINE, PLAYBOOK_META]) {
      assert.equal(seo.title.match(re), null, `${topic.slug}: title hit tone rule ${re}`);
      assert.equal(seo.description.match(re), null, `${topic.slug}: description hit tone rule ${re}`);
      if (topic.summary) {
        assert.equal(topic.summary.match(re), null, `${topic.slug}: summary hit tone rule ${re}`);
      }
    }

    const pruned = pruneTopicVideosPayload(payload, INITIAL_VISIBLE);
    assert.equal(pruned.clips.length, Math.min(INITIAL_VISIBLE, payload.clips.length));
  }

  const idl = buildTopicVideosPayload('islamic-dilemma');
  assert.ok(
    idl.clips.some((c) => c.s.length > 200),
    'expected full untruncated summaries (> 200 chars) for expandable cards',
  );
});

test('Christian Topics hub loader returns all 6 core Christian topics with counts and routes', () => {
  assert.equal(getTopicVideoCount('incarnation'), 0, 'Christian topics never get a Discover pill');
  assert.throws(() => buildTopicVideosPayload('missing'), /unknown topic slug/);
  const hub = loadChristianTopicsHub();
  assert.equal(hub.length, 6);
  for (const item of hub) {
    assert.ok(item.count > 0, `${item.slug}: expected > 0 clips`);
    assert.equal(item.href, `/discover/christian-topics/${item.slug}`);
  }
});

test('multi-verse clips keep their primary verse first within the 3-chip cap', () => {
  const idl = buildTopicVideosPayload('islamic-dilemma');
  // 2CsD4wtxiLc has 4 verse rows: primaries 10:94 (ref 1) and 3:81 (ref 2), then two Genesis refs.
  // An unordered table scan puts 3:81 outside the first 3 rows.
  const clip = idl.clips.find((c) => c.v === '2CsD4wtxiLc');
  assert.ok(clip, 'expected test clip 2CsD4wtxiLc in islamic-dilemma');
  assert.equal(clip.vs.length, 3, JSON.stringify(clip.vs));
  assert.deepEqual(clip.vs.slice(0, 2).map(([label]) => label), ['Qurʾān 10:94', 'Qurʾān 3:81']);
  assert.ok(idl.clips.every((c) => !c.vs || c.vs.length <= 3));

  // Rows of one range (1 Cor 15:3-8) share is_primary/ref_order and sit out of order in data.db:
  // chips follow verse order, so the passage's opening verse is kept.
  const range = buildTopicVideosPayload('extrabiblical-evidence-for-jesus').clips.find((c) => c.v === 'YfzDoFHjbUA');
  assert.ok(range, 'expected test clip YfzDoFHjbUA in extrabiblical-evidence-for-jesus');
  assert.deepEqual(range.vs.map(([label]) => label), ['1 Corinthians 15:3', '1 Corinthians 15:4', '1 Corinthians 15:5']);
});

test('view filters, speaker counts, sorting, URL round-trip, and Reel queue work cleanly', () => {
  const payload = buildTopicVideosPayload('islamic-dilemma');
  assert.ok(payload.clips.length > INITIAL_VISIBLE);

  const speakers = payload.speakers;
  assert.ok(speakers.length >= 2);
  const topSpeaker = speakers[0].k;

  assert.deepEqual(
    parseTopicFilters('', { speakers }),
    { speaker: '', unwatched: false },
  );
  assert.deepEqual(
    parseTopicFilters(`?speaker=${topSpeaker}&unwatched=1`, { speakers }),
    { speaker: topSpeaker, unwatched: true },
  );
  assert.deepEqual(
    parseTopicFilters('?focus=primary&speaker=missing&sort=rigor', { speakers }),
    { speaker: '', unwatched: false },
  );
  assert.equal(serializeTopicFilters({ speaker: '', unwatched: false }), '');
  assert.equal(
    serializeTopicFilters({ speaker: topSpeaker, unwatched: true }),
    `?speaker=${topSpeaker}&unwatched=1`,
  );

  // Speaker filter matches expected speaker counts and preserves best-match order.
  const defaultCounts = computeFilterCounts(payload.clips, { speaker: '', unwatched: false }, speakers);
  assert.ok(defaultCounts.speakerOptions.every((sp) => sp.c > 0));
  for (const sp of defaultCounts.speakerOptions) {
    const viewForSpeaker = computeTopicView(payload.clips, { speaker: sp.k, unwatched: false });
    assert.equal(viewForSpeaker.filtered.length, sp.c);
  }

  const speakerView = computeTopicView(payload.clips, { speaker: topSpeaker, unwatched: false });
  assert.equal(speakerView.filtered.length, speakers[0].c);

  // Reel queue includes ALL filtered clips (not capped at INITIAL_VISIBLE = 30)
  const queue = buildTopicReelItems(payload.clips, {
    title: payload.title,
    articleHref: payload.articleHref,
  });
  assert.equal(queue.length, payload.clips.length);
  assert.equal(queue[0].verseLabel, payload.title);
  assert.equal(queue[0].verseHref, payload.articleHref);
  assert.equal(new Set(queue.map((x) => x.videoId)).size, queue.length);

  // Watched filtering excludes watched clips from view, counts, and Reel queue
  const watchedIds = new Set([payload.clips[0].v, payload.clips[1].v]);
  const countsWithWatched = computeFilterCounts(
    payload.clips,
    { speaker: '', unwatched: false },
    speakers,
    watchedIds,
  );
  assert.equal(countsWithWatched.watchedInScope, 2);

  const unwatchedCounts = computeFilterCounts(
    payload.clips,
    { speaker: '', unwatched: true },
    speakers,
    watchedIds,
  );
  // Each speaker option counts exactly the unwatched clips that the speaker filter would show.
  for (const sp of unwatchedCounts.speakerOptions) {
    const shown = computeTopicView(payload.clips, { speaker: sp.k, unwatched: true }, watchedIds).filtered.length;
    assert.equal(sp.c, shown, `${sp.k}: unwatched count`);
  }
  assert.ok(
    unwatchedCounts.speakerOptions.some((sp) => sp.c < speakers.find((x) => x.k === sp.k).c),
    'hiding watched clips must lower at least one speaker count',
  );
  assert.equal(unwatchedCounts.watchedInScope, 2);

  // Active speaker whose clips are all watched: its option stays (count 0), and watchedInScope only
  // counts that speaker's clips, not watched clips of other speakers.
  const last = speakers[speakers.length - 1];
  const lastIds = payload.clips.filter((c) => (c.sp || []).some((e) => e[2] === last.k)).map((c) => c.v);
  const other = payload.clips.find((c) => !(c.sp || []).some((e) => e[2] === last.k));
  const allLastWatched = new Set([...lastIds, other.v]);
  const activeCounts = computeFilterCounts(payload.clips, { speaker: last.k, unwatched: true }, speakers, allLastWatched);
  assert.deepEqual(activeCounts.speakerOptions.find((sp) => sp.k === last.k), { k: last.k, n: last.n, c: 0 });
  assert.equal(activeCounts.watchedInScope, lastIds.length);
  // Same watched set with no active speaker: the 0-count speaker is dropped from the options.
  const inactiveCounts = computeFilterCounts(payload.clips, { speaker: '', unwatched: true }, speakers, allLastWatched);
  assert.equal(inactiveCounts.speakerOptions.some((sp) => sp.k === last.k), false);

  const unwatchedView = computeTopicView(
    payload.clips,
    { speaker: '', unwatched: true },
    watchedIds,
  );
  assert.equal(unwatchedView.filtered.length, payload.clips.length - 2);
  assert.ok(unwatchedView.filtered.every((c) => !watchedIds.has(c.v)));

  const unwatchedQueue = buildTopicReelItems(unwatchedView.filtered, {
    title: payload.title,
    articleHref: payload.articleHref,
  });
  assert.equal(unwatchedQueue.length, payload.clips.length - 2);
  assert.ok(unwatchedQueue.every((it) => !watchedIds.has(it.videoId)));
});

test('JSON-LD: dossier and Christian topic breadcrumbs, hub ItemList, default filter', () => {
  const crumbs = (schema) => schema['@graph'][0].itemListElement.map((it) => [it.name, it.item]);
  const args = (topic) => ({ topic, title: 't', description: 'd', canonicalUrl: `https://x.test${topicRouteHref(topic)}` });

  const dossier = DISCOVER_VIDEO_TOPICS[0];
  const ds = generateTopicVideosSchema(args(dossier));
  assert.deepEqual(crumbs(ds).slice(2).map(([n]) => n), [dossier.title, 'Video Clips']);
  assert.match(crumbs(ds)[2][1], new RegExp(`/discover/${dossier.slug}$`));
  assert.match(ds['@graph'][1].about['@id'], new RegExp(`/discover/${dossier.slug}$`));

  const christian = CHRISTIAN_VIDEO_TOPICS[0];
  const cs = generateTopicVideosSchema(args(christian));
  assert.deepEqual(crumbs(cs).slice(2).map(([n]) => n), [CHRISTIAN_HUB.title, christian.title]);
  assert.match(crumbs(cs)[2][1], new RegExp(`${CHRISTIAN_HUB.href}$`));
  assert.equal(cs['@graph'][1].about, undefined);

  const hub = generateChristianTopicsHubSchema({ title: 'h', description: 'd', canonicalUrl: 'https://x.test/h', topics: CHRISTIAN_VIDEO_TOPICS });
  const list = hub['@graph'][1].mainEntity;
  assert.equal(list.numberOfItems, CHRISTIAN_VIDEO_TOPICS.length);
  assert.deepEqual(list.itemListElement.map((it) => [it.position, it.name]), CHRISTIAN_VIDEO_TOPICS.map((t, i) => [i + 1, t.title]));
  assert.ok(list.itemListElement.every((it, i) => it.url.endsWith(topicRouteHref(CHRISTIAN_VIDEO_TOPICS[i]))));

  assert.equal(isDefaultTopicFilter({ speaker: '', unwatched: false }), true);
  assert.equal(isDefaultTopicFilter({ speaker: 'x', unwatched: false }), false);
  assert.equal(isDefaultTopicFilter({ speaker: '', unwatched: true }), false);
});
