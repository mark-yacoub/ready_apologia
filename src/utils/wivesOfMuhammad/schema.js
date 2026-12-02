/**
 * Schema.org JSON-LD builders for /discover/wives-of-muhammad (Hub + 45 Bio Pages).
 * Follows Ready Apologia conventions: CollectionPage + ItemList on Hub,
 * ProfilePage + Person + BreadcrumbList on individual profiles (no FAQPage / ClaimReview).
 */

import { BASE, BASE_PATH, HUB_COPY, SITE_URL } from './config.js';
import { SITE_NAME, DEFAULT_LOGO_URL, buildBreadcrumbSchema } from '../seoFactory.js';

export function hubSchema({ site = SITE_URL, model, image }) {
  const canonical = `${site}${BASE_PATH}`;
  const mainProfiles = model.openGroups.flatMap((g) => g.members);

  return {
    '@context': 'https://schema.org',
    '@graph': [
      buildBreadcrumbSchema([
        { name: SITE_NAME, url: `${site}${BASE}/` },
        { name: 'Discover', url: `${site}${BASE}/discover` },
        { name: HUB_COPY.h1, url: canonical },
      ]),
      {
        '@type': 'CollectionPage',
        '@id': `${canonical}#collection`,
        name: HUB_COPY.seoTitle,
        headline: HUB_COPY.h1,
        description: HUB_COPY.seoDescription,
        url: canonical,
        inLanguage: 'en',
        image: image ? [image] : undefined,
        isPartOf: { '@type': 'WebSite', name: SITE_NAME, url: `${site}${BASE}/` },
        publisher: {
          '@type': 'Organization',
          name: SITE_NAME,
          logo: { '@type': 'ImageObject', url: DEFAULT_LOGO_URL },
        },
        mainEntity: {
          '@type': 'ItemList',
          numberOfItems: mainProfiles.length,
          itemListElement: mainProfiles.map((p, idx) => ({
            '@type': 'ListItem',
            position: idx + 1,
            name: p.name_en,
            url: `${site}${p.href}`,
          })),
        },
      },
    ],
  };
}

export function profileSchema({ site = SITE_URL, profile, image }) {
  const canonical = `${site}${profile.canonicalPath}`;
  const hubUrl = `${site}${BASE_PATH}`;

  const person = {
    '@type': 'Person',
    '@id': `${canonical}#person`,
    name: profile.names.name_en,
    description: profile.seo.description,
    url: canonical,
  };
  if (profile.names.kunyah_and_titles?.length) {
    person.alternateName = profile.names.kunyah_and_titles;
  }

  return {
    '@context': 'https://schema.org',
    '@graph': [
      buildBreadcrumbSchema([
        { name: SITE_NAME, url: `${site}${BASE}/` },
        { name: 'Discover', url: `${site}${BASE}/discover` },
        { name: HUB_COPY.h1, url: hubUrl },
        { name: profile.names.name_en, url: canonical },
      ]),
      {
        '@type': 'ProfilePage',
        '@id': `${canonical}#profile`,
        name: profile.seo.title,
        headline: profile.names.name_en,
        description: profile.seo.description,
        url: canonical,
        inLanguage: 'en',
        image: image ? [image] : undefined,
        isPartOf: { '@id': `${hubUrl}#collection` },
        publisher: {
          '@type': 'Organization',
          name: SITE_NAME,
          logo: { '@type': 'ImageObject', url: DEFAULT_LOGO_URL },
        },
        mainEntity: person,
      },
    ],
  };
}
