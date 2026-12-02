/** Small DOM + fetch helpers shared by the Wives of Muhammad client modules (no innerHTML anywhere). */

const jsonCache = new Map();

/** Fetch JSON once per session; a failed request is evicted so the next tap retries. */
export function fetchJsonCached(url) {
  if (!jsonCache.has(url)) {
    const p = fetch(url)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
        return res.json();
      })
      .catch((err) => {
        jsonCache.delete(url);
        throw err;
      });
    jsonCache.set(url, p);
  }
  return jsonCache.get(url);
}

export function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = String(text);
  return node;
}

/**
 * Append text, wrapping ʿayn/hamza in `.hrv-tlm` (Literata gives them a half-em advance).
 * Text is inserted verbatim: this never rewrites quoted primary sources.
 */
export function appendText(parent, str) {
  for (const part of String(str ?? '').split(/([ʾʿ]+)/g)) {
    if (!part) continue;
    parent.appendChild(/^[ʾʿ]+$/.test(part) ? el('span', 'hrv-tlm', part) : document.createTextNode(part));
  }
  return parent;
}

export const textEl = (tag, className, str) => appendText(el(tag, className), str);

function citeButton(s) {
  const b = textEl('button', `wiv-cite wiv-cite--tier-${(s.tier || 'B').toLowerCase()}`, s.citation || s.id);
  b.type = 'button';
  b.dataset.wivCite = s.id;
  b.dataset.wivTier = s.tier || 'B';
  if (s.siteHref || s.site_href) b.dataset.wivSite = s.siteHref || s.site_href;
  return b;
}

/** Client twin of SourceChips.astro (same classes and data attributes). */
export function citeChips(sources, maxVisible = 4) {
  const seen = new Set();
  const unique = (sources || []).filter((s) => s?.id && !seen.has(s.id) && seen.add(s.id));
  if (!unique.length) return null;
  const wrap = el('div', 'wiv-cites');
  wrap.dataset.wivCiteGroup = '';
  unique.slice(0, maxVisible).forEach((s) => wrap.appendChild(citeButton(s)));
  if (unique.length > maxVisible) {
    const more = el('button', 'wiv-cite wiv-cite--more', `+${unique.length - maxVisible} more`);
    more.type = 'button';
    more.dataset.wivCiteMore = '';
    const overflow = el('span', 'wiv-cites__overflow');
    overflow.hidden = true;
    unique.slice(maxVisible).forEach((s) => overflow.appendChild(citeButton(s)));
    wrap.append(more, overflow);
  }
  return wrap;
}

/** Paragraph + its citation chips. */
export function proseBlock(text, sources, maxVisible = 4) {
  const frag = document.createDocumentFragment();
  frag.appendChild(textEl('p', 'wiv-prose-p', text));
  const chips = citeChips(sources, maxVisible);
  if (chips) frag.appendChild(chips);
  return frag;
}
