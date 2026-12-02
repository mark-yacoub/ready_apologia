/**
 * Discriminator the Debunking Miracles loader stamps on every item (scientific-miracle claims and
 * alleged prophecies share one tab but have different shapes). Kept in its own module so callers
 * such as seoFactory can branch on it without importing the loader and its large JSON datasets.
 * @typedef {'scientific' | 'prophecy'} DebunkingKind
 */
export const DEBUNKING_KIND = Object.freeze({ SCIENTIFIC: 'scientific', PROPHECY: 'prophecy' });
