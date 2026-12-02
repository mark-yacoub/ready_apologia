/**
 * Shared splitter for long-form scholarly Markdown authored as:
 *
 *   <intro / abstract paragraphs>
 *   ---
 *   ### 1. First Section Title        (numbered: true, the default)
 *   ...
 *   ### Section Title                 (numbered: false; numbers assigned in order)
 *   ...
 *
 * Used by the Scientific Errors and Debunking Miracles loaders (scientific miracles
 * and alleged prophecies) so every long-form tab parses its content identically.
 */

const NUMBERED_HEADING_RE = /^###\s+(\d+)\.\s+(.+)$/gm;
const ANY_HEADING_RE = /^###\s+(.+)$/gm;

/** Removes a leading and/or trailing `---` horizontal rule that only served as a visual divider. */
function trimDividers(markdown) {
  return markdown
    .replace(/^\s*---\s*\n+/, '')
    .replace(/(?:^|\n+)\s*---\s*$/, '')
    .trim();
}

/**
 * @param {string} markdown - Full body Markdown
 * @param {object} options
 * @param {string} options.idPrefix - Anchor id prefix; section ids become `${idPrefix}-${number}`
 * @param {(num: number, title: string) => string} options.deriveShortLabel - TOC pill label builder
 * @param {boolean} [options.numbered=true] - true: only `### N. Title` headings start sections and
 *   N is taken from the heading; false: every `### Title` starts a section numbered 1..n in order.
 * @returns {{ introMarkdown: string, sections: Array<{ id: string, number: number, title: string, shortLabel: string, bodyMarkdown: string }> }}
 */
export function splitNumberedSections(markdown, { idPrefix, deriveShortLabel, numbered = true }) {
  const source = String(markdown || '').trim();
  const matches = [...source.matchAll(numbered ? NUMBERED_HEADING_RE : ANY_HEADING_RE)];

  if (matches.length === 0) {
    return { introMarkdown: source, sections: [] };
  }

  const introMarkdown = trimDividers(source.slice(0, matches[0].index));

  const sections = matches.map((match, idx) => {
    const number = numbered ? Number(match[1]) : idx + 1;
    const title = (numbered ? match[2] : match[1]).trim();
    const contentStart = match.index + match[0].length;
    const contentEnd = idx + 1 < matches.length ? matches[idx + 1].index : source.length;
    return {
      id: `${idPrefix}-${number}`,
      number,
      title,
      shortLabel: deriveShortLabel(number, title),
      bodyMarkdown: trimDividers(source.slice(contentStart, contentEnd)),
    };
  });

  return { introMarkdown, sections };
}
