/**
 * Normalizes Debunking Miracles (scientific-miracle claims and alleged prophecies) and
 * Scientific Errors entries into one card view model so the Quran ayah page renders both
 * tabs through a single template: Quick Summary + optional methodology + TOC jump bar +
 * one list of collapsible drawers (analysis sections, then optional quotes and references).
 */
import { isProphecyDebunkingItem, parseDebunkingItem } from './quran_debunking_loader.js';
import { DEBUNKING_KIND } from './quran_debunking_kind.js';
import { resolveLinkTarget } from './markdown.js';

/** SVG path data for the card header icons. */
const ICON_PATHS = {
  miracle: 'M12 2l2 4 4-1-2 4 3 3-4 1 1 4-4-2-3 3-1-4-4 1 2-4-4-2 4-1-1-4 4 2 3-4z',
  prophecy: 'M12 6v6l4 2m6-2a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z',
  science: 'M6 18h8 M3 22h18 M14 22a7 7 0 1 0 0-14h-1 M9 14h2 M9 12a2 2 0 0 1-2-2V6h6v4a2 2 0 0 1-2 2Z M12 6V3 M20 4v4m0 3v.01',
};

const CLAIM_LABELS = {
  [DEBUNKING_KIND.SCIENTIFIC]: 'CLAIMED SCIENTIFIC MIRACLE',
  [DEBUNKING_KIND.PROPHECY]: 'CLAIMED PROPHECY',
};

/**
 * @typedef {object} ScholarlySection
 * @property {string} id
 * @property {number} number
 * @property {string} title
 * @property {string} shortLabel
 * @property {string} bodyMarkdown
 */

/**
 * @typedef {object} ResolvedLink
 * @property {string} label
 * @property {string} href - In-app route or safe external URL (see resolveLinkTarget)
 * @property {boolean} external - true opens in a new tab
 */

/**
 * One collapsible drawer. `kind` selects the body renderer in the template.
 * @typedef {(
 *   { kind: 'markdown', id: string, badge: string, title: string, open: true, bodyMarkdown: string } |
 *   { kind: 'quotes', badge: 'Q', title: string, open: false, quotes: Array<{ citation?: string, arabic_text?: string, english_translation?: string }> } |
 *   { kind: 'links', badge: 'R', title: string, open: false, references: ResolvedLink[], furtherReading: ResolvedLink[] }
 * )} ScholarlyDrawer
 */

/**
 * @typedef {object} ScholarlyCard
 * @property {string} cardId - Unique id shared by `data-debunking-card` and `data-toggle-pillars`
 * @property {string} iconPath
 * @property {string|null} iconColor
 * @property {string} headerTitle
 * @property {string|null} headerBadge
 * @property {string} claimLabel - Label above the claim box
 * @property {string|null} claimMarkdown - Quoted claim box (debunking only)
 * @property {{ classification: string, explanationMarkdown: string }|null} methodology
 * @property {string} summaryText
 * @property {string} summaryPlainText
 * @property {string} analysisHeading
 * @property {string} tocAriaLabel
 * @property {string} introMarkdown
 * @property {ScholarlySection[]} sections - Analysis sections (also drive the TOC pills)
 * @property {ScholarlyDrawer[]} drawers - Sections followed by optional quotes/references drawers
 */

/** Resolves `{ label, url }` items with the same link rules as Markdown prose; drops unsafe or empty ones. */
function resolveLinks(items) {
  if (!Array.isArray(items)) return [];
  return items.flatMap((item) => {
    const target = item?.label ? resolveLinkTarget(item.url) : null;
    return target ? [{ label: item.label, href: target.href, external: target.external }] : [];
  });
}

/**
 * @param {ScholarlySection[]} sections
 * @param {{ quotes?: object[], references?: ResolvedLink[], furtherReading?: ResolvedLink[] }} [extras]
 * @returns {ScholarlyDrawer[]}
 */
function buildDrawers(sections, { quotes = [], references = [], furtherReading = [] } = {}) {
  const drawers = sections.map((s) => ({
    kind: 'markdown',
    id: s.id,
    badge: String(s.number),
    title: s.title,
    open: true,
    bodyMarkdown: s.bodyMarkdown,
  }));
  if (quotes.length > 0) {
    drawers.push({ kind: 'quotes', badge: 'Q', title: 'Primary Quotes (Arabic & English)', open: false, quotes });
  }
  if (references.length > 0 || furtherReading.length > 0) {
    drawers.push({ kind: 'links', badge: 'R', title: 'Primary References & Further Reading', open: false, references, furtherReading });
  }
  return drawers;
}

function buildMethodology(item) {
  if (!item.classification && !item.classification_explanation) return null;
  return {
    classification: item.classification || 'Scholarly Analysis',
    explanationMarkdown: item.classification_explanation || '',
  };
}

/** @returns {ScholarlyCard} */
export function buildDebunkingCard(item, itemIdx) {
  const parsed = parseDebunkingItem(item, itemIdx);
  const isProphecy = isProphecyDebunkingItem(item);

  const shared = {
    cardId: String(itemIdx),
    iconColor: 'var(--ra-accent)',
    headerBadge: item.classification || null,
    methodology: buildMethodology(item),
    summaryText: parsed.summaryText,
    summaryPlainText: parsed.summaryPlainText,
    analysisHeading: 'Full Scholarly & Primary-Source Analysis',
    introMarkdown: parsed.abstractMarkdown,
    sections: parsed.pillars,
  };

  if (isProphecy) {
    return {
      ...shared,
      iconPath: ICON_PATHS.prophecy,
      headerTitle: item.short_title || item.title || 'Claimed Prophecy',
      claimLabel: CLAIM_LABELS[DEBUNKING_KIND.PROPHECY],
      claimMarkdown: item.claim || null,
      tocAriaLabel: 'Prophecy Analysis Sections',
      drawers: buildDrawers(parsed.pillars, {
        quotes: Array.isArray(item.primary_quotes) ? item.primary_quotes : [],
        references: resolveLinks(item.primary_references),
        furtherReading: resolveLinks(item.dive_deeper_links),
      }),
    };
  }

  return {
    ...shared,
    iconPath: ICON_PATHS.miracle,
    headerTitle: `Claimed Miracle: ${item.miracle_category || 'General'}`,
    claimLabel: CLAIM_LABELS[DEBUNKING_KIND.SCIENTIFIC],
    claimMarkdown: item.claim ? `"${item.claim}"` : null,
    tocAriaLabel: 'Academic Paper Sections',
    drawers: buildDrawers(parsed.pillars),
  };
}

/**
 * @param {object} parsedError - Output item of parseScientificErrorItem()
 * @returns {ScholarlyCard}
 */
export function buildScientificErrorCard(parsedError, errIdx) {
  return {
    cardId: `sci-${errIdx}`,
    iconPath: ICON_PATHS.science,
    iconColor: null,
    headerTitle: parsedError.title || parsedError.label,
    headerBadge: parsedError.category || null,
    claimLabel: CLAIM_LABELS[DEBUNKING_KIND.SCIENTIFIC],
    claimMarkdown: null,
    methodology: null,
    summaryText: parsedError.summaryText,
    summaryPlainText: parsedError.summaryPlainText,
    analysisHeading: 'Scholarly, Tafsir & Ancient-Source Analysis',
    tocAriaLabel: 'Scientific Error Sections',
    introMarkdown: parsedError.introMarkdown,
    sections: parsedError.sections,
    drawers: buildDrawers(parsedError.sections),
  };
}
