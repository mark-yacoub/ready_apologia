/**
 * SQL predicates that tell Qurʾān verse ids from Bible verse ids in `data.db`.
 *
 * Qurʾān ids are `S_A` (positive integers, e.g. `2_255`). Bible ids are `book_C_V`
 * (e.g. `jn_1_1`), and numbered books start with a digit (`1co_13_4`, `1chr_1_10`),
 * so a bare `GLOB '[0-9]*_[0-9]*'` wrongly treats them as Qurʾān ids: in GLOB, `*`
 * matches any characters. Both predicates match positively, so lost-verse tokens such as
 * `umar_0` (listed on /quran/0) count as neither.
 */

/** @param {string} [col] column holding the verse id */
export const quranVerseIdSql = (col = 'verse_id') =>
  `(${col} GLOB '[1-9]*_[1-9]*' AND ${col} NOT GLOB '*[^0-9_]*' AND ${col} NOT GLOB '*_*_*')`;

/**
 * Bible verse ids, plus the `gospels` overview id: `book_C_V` with exactly two underscores, a
 * lowercase/digit book code holding a letter, and positive-integer chapter and verse. (A third
 * underscore is rejected by the last clause, since `_` matches `[^0-9]`.)
 * @param {string} [col]
 */
export const bibleVerseIdSql = (col = 'verse_id') =>
  `(${col} = 'gospels' OR (${col} GLOB '*[a-z]*_[1-9]*_[1-9]*'` +
  ` AND ${col} NOT GLOB '*[^0-9a-z_]*' AND ${col} NOT GLOB '*_*[^0-9]*_*' AND ${col} NOT GLOB '*_*_*[^0-9]*'))`;
