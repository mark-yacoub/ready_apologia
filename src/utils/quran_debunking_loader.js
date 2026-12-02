import debunkingMiracles from '../data/quran/debunking/scientific_miracles_debunked.json' with { type: 'json' };
import propheciesDebunked from '../data/quran/debunking/quranic_prophecies_debunked.json' with { type: 'json' };
import { stripMarkdownToPlainText } from './markdown.js';
import { splitNumberedSections } from './scholarly_sections.js';
import { DEBUNKING_KIND } from './quran_debunking_kind.js';

export { DEBUNKING_KIND };

/**
 * Scientific-miracle claims and alleged prophecies share the Debunking Miracles tab.
 * Both files are `{ "S:A": [entry, ...] }`; on a shared verse the scientific card comes first.
 */
const mergedDebunkingMap = (() => {
  const merged = {};
  const add = (source, kind) => {
    for (const [verseKey, list] of Object.entries(source || {})) {
      if (!Array.isArray(list) || list.length === 0) continue;
      const tagged = list.map((item) => ({ ...item, kind }));
      merged[verseKey] = merged[verseKey] ? [...merged[verseKey], ...tagged] : tagged;
    }
  };
  add(debunkingMiracles, DEBUNKING_KIND.SCIENTIFIC);
  add(propheciesDebunked, DEBUNKING_KIND.PROPHECY);
  return merged;
})();

/** @returns {Record<string, Array<object & { kind: import('./quran_debunking_kind.js').DebunkingKind }>>} */
export function loadDebunkingMiracles() {
  return mergedDebunkingMap;
}

export function isProphecyDebunkingItem(item) {
  return item?.kind === DEBUNKING_KIND.PROPHECY;
}

const DEFAULT_PILLAR_SHORT_LABELS = {
  1: '1. Philology & Context',
  2: '2. Empirical Analysis',
  3: '3. Classical Tafsir & Hadith',
  4: '4. Pre-Islamic Sources',
  5: '5. Harmonizations',
};

function deriveShortLabel(num, fullTitle) {
  const lower = String(fullTitle || '').toLowerCase();
  if (lower.includes('harmonization') || lower.includes('evaluation') || lower.includes('secondary') || lower.includes('defense')) {
    return `${num}. Harmonizations`;
  }
  if (lower.includes('pre-islamic') || lower.includes('precedent') || lower.includes('late antique') || lower.includes('literary parallel')) {
    return `${num}. Pre-Islamic Sources`;
  }
  if (lower.includes('tafsir') || lower.includes('tafsīr') || lower.includes('exegesis') || lower.includes('hadith') || lower.includes('exegetical')) {
    return `${num}. Classical Exegesis`;
  }
  if (lower.includes('table') || lower.includes('empirical') || lower.includes('scientific') || lower.includes('epigraphic') || lower.includes('archaeolog')) {
    return `${num}. Empirical & Table`;
  }
  if (lower.includes('philology') || lower.includes('lexic') || lower.includes('context') || lower.includes('grammar')) {
    return `${num}. Philology & Context`;
  }
  return DEFAULT_PILLAR_SHORT_LABELS[num] || `Section ${num}`;
}

const PROPHECY_LABEL_MAX = 24;

/**
 * TOC pill labels for prophecy refutation headings. Headings vary per entry ("Comparing the
 * Defense With the Primary Text", "Primary-Source & Historical Record", ...), so they are
 * grouped into short stable labels; short one-off headings ("Historical Baseline") stay as is.
 */
function deriveProphecyShortLabel(num, fullTitle) {
  const title = String(fullTitle || '').replace(/\*+/g, '').trim();
  const lower = title.toLowerCase();
  if (/\b(comparing|testing|evaluating)\b/.test(lower)) return `${num}. Comparison`;
  if (/\b(chronolog|timeline)/.test(lower)) return `${num}. Chronology`;
  if (title.length <= PROPHECY_LABEL_MAX) return `${num}. ${title}`;
  if (/\b(primary|record|sources?|evidence|texts?|tafsir|commentar)/.test(lower)) return `${num}. Primary Sources`;
  // One-off long headings: keep the phrase before the first connector ("Broad Wording and
  // Classical Context" -> "Broad Wording"), else whole words up to the limit, never a dangling "and".
  const head = title.split(/\s+(?:and|&|vs\.?|with|of)\s+/i)[0];
  if (head !== title && head.length <= PROPHECY_LABEL_MAX) return `${num}. ${head}`;
  const words = [];
  for (const w of title.split(/\s+/)) {
    if ([...words, w].join(' ').length > PROPHECY_LABEL_MAX) break;
    words.push(w);
  }
  while (words.length > 1 && /^(and|&|vs\.?|with|of|the)$/i.test(words.at(-1))) words.pop();
  return `${num}. ${words.join(' ') || title.slice(0, PROPHECY_LABEL_MAX)}`;
}

/** Fixed sections appended after a prophecy's refutation headings, in display order. */
const PROPHECY_DISCUSSION_SECTIONS = [
  { field: 'strongest_defense', title: 'Strongest Defense' },
  { field: 'primary_source_evaluation', title: 'Primary-Source Evaluation' },
];

function parseProphecyItem(item, itemIdx) {
  const idPrefix = `debunking-pillar-${itemIdx}`;
  const { introMarkdown, sections } = splitNumberedSections(item.refutation, {
    idPrefix,
    deriveShortLabel: deriveProphecyShortLabel,
    numbered: false,
  });

  const discussion = item.scholarly_discussion || {};
  for (const { field, title } of PROPHECY_DISCUSSION_SECTIONS) {
    const body = String(discussion[field] || '').trim();
    if (!body) continue;
    const number = sections.length + 1;
    sections.push({ id: `${idPrefix}-${number}`, number, title, shortLabel: `${number}. ${title}`, bodyMarkdown: body });
  }

  return { introMarkdown, sections };
}

/**
 * Separates a debunking entry (scientific miracle or alleged prophecy) into:
 * 1. summaryText: Conversational-yet-scholarly Quick Summary (3-5 sentences, Markdown)
 * 2. summaryPlainText: Clean plain-text Quick Summary for 1-tap clipboard copy
 * 3. abstractMarkdown: Opening academic synthesis before the first section heading
 * 4. pillars[]: Structured array of { id, number, title, shortLabel, bodyMarkdown }
 */
export function parseDebunkingItem(item, itemIdx = 0) {
  if (!item) {
    return {
      summaryText: '',
      summaryPlainText: '',
      abstractMarkdown: '',
      pillars: [],
    };
  }

  const summaryText = String(item.summary || '').trim();
  const { introMarkdown, sections } = isProphecyDebunkingItem(item)
    ? parseProphecyItem(item, itemIdx)
    : splitNumberedSections(item.refutation, { idPrefix: `debunking-pillar-${itemIdx}`, deriveShortLabel });

  return {
    summaryText,
    summaryPlainText: stripMarkdownToPlainText(summaryText),
    abstractMarkdown: introMarkdown,
    pillars: sections,
  };
}
