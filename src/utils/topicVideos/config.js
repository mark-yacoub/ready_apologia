import { SITE_NAME, SITE_ORIGIN, buildBreadcrumbSchema } from '../seoFactory.js';

/**
 * Canonical 11 Discover topics that expose a dedicated `/discover/<slug>/videos` page,
 * plus the 6 Core Christian topics under `/discover/christian-topics/<slug>`.
 * Deliberately excludes `through-christian-eyes` and `/evidence/*` routes.
 */
export const DISCOVER_VIDEO_TOPICS = Object.freeze([
  {
    slug: 'divinity-timeline',
    title: 'Worship of Jesus Before Nicaea',
    layout: 'single',
    ogImage: '/media/divinity_timeline/megiddo_mosaic/image_1.jpg',
  },
  {
    slug: 'extrabiblical-evidence-for-jesus',
    title: 'Extrabiblical Evidence for Jesus',
    layout: 'single',
    ogImage: '/media/extrabiblical_evidence/cover.jpg',
  },
  {
    slug: 'trustworthiness-of-the-bible',
    title: 'Trustworthiness of the Bible',
    layout: 'single',
    ogImage: '/media/trustworthiness_bible/cover.jpg',
  },
  {
    slug: 'quran-preservation',
    title: 'Qurʾān Preservation',
    layout: 'single',
    ogImage: '/media/quran_preservation/cover.jpg',
  },
  {
    slug: 'islamic-dilemma',
    title: 'The Islamic Dilemma',
    layout: 'single',
    ogImage: '/media/islamic_dilemma/cover.jpg',
  },
  {
    slug: 'origins-of-revelation',
    title: 'Origins of Revelation',
    layout: 'single',
    ogImage: '/media/demonic_revelation/cover.jpg',
  },
  {
    slug: 'from-mecca-to-medina',
    title: 'From Mecca to Medina',
    layout: 'single',
    ogImage: '/media/mecca_to_medina/cover.jpg',
  },
  {
    slug: 'hadith-reliability',
    title: 'Hadith Reliability',
    layout: 'hub',
    ogImage: '/media/hadith_reliability/cover.jpg',
  },
  {
    slug: 'convenient-revelations',
    title: '12 Occasions of Revelation',
    layout: 'hub',
    ogImage: null,
  },
  {
    slug: 'muhammad-and-slavery',
    title: 'Muhammad and Slavery',
    layout: 'hub',
    ogImage: '/media/slavery/cover.jpg',
  },
  {
    slug: 'wives-of-muhammad',
    title: 'The Wives of Muhammad',
    layout: 'hub',
    ogImage: '/media/wives_of_muhammad/cover.jpg',
  },
]);

export const CHRISTIAN_HUB = Object.freeze({
  slug: 'christian-topics',
  title: 'Explore Christian Topics',
  href: '/discover/christian-topics',
  ogImage: '/media/christian_topics/cover.jpg',
  description:
    'Explore 6 foundational Christian topics through short video clips on the Incarnation, Trinity, Cross, Resurrection, Existence of God, and Problem of Evil.',
});

export const CHRISTIAN_VIDEO_TOPICS = Object.freeze([
  {
    slug: 'incarnation',
    title: 'The Incarnation',
    layout: 'christian',
    ogImage: '/media/christian_topics/cover.jpg',
    summary:
      'Jesus Christ as God incarnate, the eternal Word made flesh, and early Christian testimony to his deity.',
  },
  {
    slug: 'trinity',
    title: 'The Trinity',
    layout: 'christian',
    ogImage: '/media/christian_topics/cover.jpg',
    summary:
      'One God in three divine Persons, the Father, the Son, and the Holy Spirit, in Scripture and early Christian theology.',
  },
  {
    slug: 'salvation-cross',
    title: 'Salvation and the Cross',
    layout: 'christian',
    ogImage: '/media/christian_topics/cover.jpg',
    summary:
      'The meaning of Christ’s death on the cross, victory over sin and death, and union with God in historic Christian faith.',
  },
  {
    slug: 'resurrection',
    title: 'The Resurrection',
    layout: 'christian',
    ogImage: '/media/christian_topics/cover.jpg',
    summary:
      'Historical evidence for the empty tomb, eyewitness testimony to the risen Christ, and the foundation of Christian hope.',
  },
  {
    slug: 'existence-of-god',
    title: 'Existence of God',
    layout: 'christian',
    ogImage: '/media/christian_topics/cover.jpg',
    summary:
      'Philosophical and historical discussions on the origin of the universe, moral reality, and the reasonableness of faith in God.',
  },
  {
    slug: 'problem-of-evil',
    title: 'The Problem of Evil',
    layout: 'christian',
    ogImage: '/media/christian_topics/cover.jpg',
    summary:
      'Christian responses to human suffering, moral freedom, divine justice, and God’s presence in a broken world.',
  },
]);

export const DISCOVER_TOPIC_BY_SLUG = new Map(DISCOVER_VIDEO_TOPICS.map((t) => [t.slug, t]));

export const ALL_VIDEO_TOPICS = Object.freeze([
  ...DISCOVER_VIDEO_TOPICS,
  ...CHRISTIAN_VIDEO_TOPICS,
]);
export const ALL_TOPIC_BY_SLUG = new Map(ALL_VIDEO_TOPICS.map((t) => [t.slug, t]));

export const SINGLE_PAGE_DISCOVER_SLUGS = Object.freeze(
  DISCOVER_VIDEO_TOPICS.filter((t) => t.layout === 'single').map((t) => t.slug),
);

export const HUB_DISCOVER_SLUGS = Object.freeze(
  DISCOVER_VIDEO_TOPICS.filter((t) => t.layout === 'hub').map((t) => t.slug),
);

export function topicRouteHref(topic, base = '') {
  return topic.layout === 'christian'
    ? `${base}/discover/christian-topics/${topic.slug}`
    : `${base}/discover/${topic.slug}/videos`;
}

export function buildTopicVideosSeo({ topic, total, speakerCount, base = '' }) {
  const clipWord = total === 1 ? 'clip' : 'clips';
  const speakerPart = speakerCount > 0
    ? ` from ${speakerCount} ${speakerCount === 1 ? 'speaker' : 'speakers'}`
    : '';
  return {
    title: `${topic.title}: Video Clips`,
    description: `Watch ${total} short video ${clipWord} on ${topic.title}${speakerPart}, with speaker filters and continuous playback.`,
    canonicalUrl: `${SITE_ORIGIN}${topicRouteHref(topic, base)}`,
  };
}

export function generateTopicVideosSchema({ topic, title, description, canonicalUrl, base = '' }) {
  const isChristian = topic.layout === 'christian';
  const parentName = isChristian ? CHRISTIAN_HUB.title : topic.title;
  const parentUrl = isChristian ? `${base}${CHRISTIAN_HUB.href}` : `${base}/discover/${topic.slug}`;
  const breadcrumbs = [
    { name: SITE_NAME, url: `${base}/` },
    { name: 'Discover', url: `${base}/discover` },
    { name: parentName, url: parentUrl },
    { name: isChristian ? topic.title : 'Video Clips', url: canonicalUrl },
  ];

  const schemaEntity = {
    '@type': 'CollectionPage',
    '@id': canonicalUrl,
    url: canonicalUrl,
    name: title,
    headline: title,
    description,
    inLanguage: 'en-US',
    isPartOf: { '@type': 'WebSite', name: SITE_NAME, url: `${SITE_ORIGIN}/` },
  };
  if (!isChristian) {
    schemaEntity.about = {
      '@type': 'WebPage',
      '@id': `${SITE_ORIGIN}${base}/discover/${topic.slug}`,
      name: topic.title,
    };
  }

  return {
    '@context': 'https://schema.org',
    '@graph': [
      buildBreadcrumbSchema(breadcrumbs),
      schemaEntity,
    ],
  };
}

export function generateChristianTopicsHubSchema({ title, description, canonicalUrl, topics, base = '' }) {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      buildBreadcrumbSchema([
        { name: SITE_NAME, url: `${base}/` },
        { name: 'Discover', url: `${base}/discover` },
        { name: title, url: canonicalUrl },
      ]),
      {
        '@type': 'CollectionPage',
        '@id': canonicalUrl,
        url: canonicalUrl,
        name: title,
        headline: title,
        description,
        inLanguage: 'en-US',
        isPartOf: { '@type': 'WebSite', name: SITE_NAME, url: `${SITE_ORIGIN}/` },
        mainEntity: {
          '@type': 'ItemList',
          numberOfItems: topics.length,
          itemListElement: topics.map((t, i) => ({
            '@type': 'ListItem',
            position: i + 1,
            name: t.title,
            url: `${SITE_ORIGIN}${topicRouteHref(t, base)}`,
          })),
        },
      },
    ],
  };
}
