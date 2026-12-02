/**
 * Playbook §2.3 & §2.10 tone gate for "Meet the Wives of Muhammad".
 *
 * Enforces objective biographical voice across our UI copy, Discover catalog card,
 * and all 46 SEO titles & meta descriptions (Hub + 45 profiles).
 */

import {
  PLAYBOOK_BODY,
  PLAYBOOK_HEADLINE,
  PLAYBOOK_META,
  combinePatterns,
} from '../discover/playbookTone.js';

const BODY_RE = combinePatterns(PLAYBOOK_BODY, PLAYBOOK_META);
const HEADLINE_RE = combinePatterns(PLAYBOOK_BODY, PLAYBOOK_HEADLINE, PLAYBOOK_META);

/** Strip quoted spans (12+ chars inside curly or straight quotes) so only our voice is tested. */
export function stripQuoted(text) {
  return String(text || '')
    .replace(/\u201c[^\u201d]{12,}\u201d/g, ' ')
    .replace(/"[^"]{12,}"/g, ' ')
    .replace(/\u2018[^\u2019]{12,}\u2019/g, ' ');
}

/** Returns the first banned match in our own voice, or null when clean. */
export function toneHit(text, { headline = false } = {}) {
  const cleaned = stripQuoted(text);
  const m = cleaned.match(headline ? HEADLINE_RE : BODY_RE);
  return m ? m[0] : null;
}
