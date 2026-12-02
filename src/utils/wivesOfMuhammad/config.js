/**
 * Configuration, reader-facing labels, and SEO metadata for
 * "Meet the Wives of Muhammad" (/discover/wives-of-muhammad).
 *
 * Pure module (no Node fs imports) so both Astro build-time code and client/test helpers
 * can share constants and display groupings safely.
 */

export const BASE = (typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL && import.meta.env.BASE_URL !== '/')
  ? import.meta.env.BASE_URL.replace(/\/$/, '')
  : '';

export const CATALOG_SLUG = 'wives-of-muhammad';
export const BASE_PATH = `${BASE}/discover/${CATALOG_SLUG}`;
export const DATA_PUBLIC_BASE = `${BASE}/data/wives`;
export const OG_IMAGE = '/media/wives_of_muhammad/cover.jpg';
export const SITE_URL = 'https://readyapologia.com';

export const ANALYTICS_EVENT = 'discover_article_view';

/** Discover hub catalog entry (Category: Islamics -> The Prophet). */
export const CATALOG = Object.freeze({
  category: 'Islamics',
  subcategory: 'The Prophet',
  slug: CATALOG_SLUG,
  title: 'Meet the Wives of Muhammad',
  description:
    'Biographical portraits of the eleven Mothers of the Believers, alongside concubines and other women named in early Sunni sources—origins, marriages, character, and their own words.',
  thumbnail: OG_IMAGE,
});

/** Hub SEO & Hero copy (vetted against Playbook §2.3 & §2.10). */
export const HUB_COPY = Object.freeze({
  h1: 'Meet the Wives of Muhammad',
  intro:
    'Early Sunni primary sources record eleven consummated marriages recognized as Mothers of the Believers, alongside four concubines and thirty additional notices of disputed separations, unconsummated contracts, and declined proposals. Each portrait gathers what canonical hadith, the Qurʾān, and early Arabic biographies record about where she came from, how the union began, her character, and her own words.',
  seoTitle: 'Meet the Wives of Muhammad: Primary-Source Biographies',
  seoDescription:
    'Biographical portraits of Muhammad’s eleven wives, four concubines, and other women named in early Sunni sources—origins, marriages, demeanor, and their own words.',
  seoKeywords:
    'wives of muhammad, mothers of the believers, khadijah, aisha, sawdah, hafsah, umm salamah, zaynab bint jahsh, safiyyah, mariyah, early islamic biographies',
  archiveDividerTitle: 'Other Women Named in Early Biographies',
  archiveDividerNote:
    'Classical biographical dictionaries also preserve brief, disputed, unconsummated, and declined reports distinct from the eleven consummated wives above. They are grouped separately below for transparency.',
});

/**
 * Classical Arabic works cited as `<corpus_id>:v<vol>p<page>` and their Shamela editions.
 * Exact page URLs live in scripts/wives_shamela_map.json (scripts/gen_wives_shamela_map.mjs).
 *
 * ⚠️ If you add a book here, or change a book's Shamela `id` / OpenITI file (e.g. the dataset
 * switches edition), re-run `npm run gen:wives-shamela-map` and then `npm run import:wives`.
 * The page numbers in the map are specific to this exact edition.
 */
export const SHAMELA_BOOKS = Object.freeze({
  ibnhisham: { id: 23833, openiti: '0213IbnHisham.SiraNabawiyya.Shamela0023833-ara1.completed' },
  ibnsad: { id: 1686, openiti: '0230IbnSacd.TabaqatKubra.Shamela0001686-ara1.mARkdown' },
  tabari_tarikh: { id: 9783, openiti: '0310Tabari.Tarikh.Shamela0009783BK1-ara1.mARkdown' },
  zad: { id: 21713, openiti: '0751IbnQayyimJawziyya.ZadMacad.Shamela0021713-ara1' },
  isabah: { id: 9767, openiti: '0852IbnHajarCasqalani.IsabaFiTamyiz.Shamela0009767-ara4' },
});

/**
 * Display groups in strict canonical rank order.
 * `openByDefault`: true for groups 1 & 2 (11 Wives + 4 Concubines); false for groups 3–6 (30 notices).
 */
export const DISPLAY_GROUPS = Object.freeze([
  {
    id: 'wives_canonical',
    rank: 1,
    openByDefault: true,
    label: 'Consummated Wives (Mothers of the Believers)',
    shortLabel: 'Wives',
    singularLabel: 'Mother of the Believers',
    badgeLabel: 'Wife',
    description:
      'The eleven uncontested women with whom Muhammad consummated marriage, universally recognized in Sunni primary sources as Mothers of the Believers.',
  },
  {
    id: 'concubines',
    rank: 2,
    openByDefault: true,
    label: 'Concubines (Milk al-Yamīn)',
    shortLabel: 'Concubines',
    singularLabel: 'Concubine',
    badgeLabel: 'Concubine',
    description:
      'Women held as concubines in early biographical and canonical sources—two well-documented figures and two brief notices.',
  },
  {
    id: 'divorced',
    rank: 3,
    openByDefault: false,
    label: 'Divorced or Separated Wives (Disputed Reports)',
    shortLabel: 'Divorced',
    singularLabel: 'Divorced / Separated (Disputed)',
    badgeLabel: 'Divorced',
    description:
      'Women reported in early biographical works to have been divorced or separated; classical authorities differ over details and consummation.',
  },
  {
    id: 'contract_unconsummated',
    rank: 4,
    openByDefault: false,
    label: 'Unconsummated Marriage Contracts',
    shortLabel: 'Unconsummated',
    singularLabel: 'Unconsummated Contract',
    badgeLabel: 'Unconsummated',
    description:
      'Women for whom early biographers report a marriage contract that ended before consummation through separation, death, or cancellation.',
  },
  {
    id: 'disputed_brief_notices',
    rank: 5,
    openByDefault: false,
    label: 'Brief Disputed Marriage Notices',
    shortLabel: 'Disputed Notices',
    singularLabel: 'Brief Disputed Notice',
    badgeLabel: 'Disputed',
    description:
      'Three short biographical notices naming a woman among Muhammad’s wives without stating consummation or divorce, contested or conflated by other early historians.',
  },
  {
    id: 'refused_proposals',
    rank: 6,
    openByDefault: false,
    label: 'Refused, Declined, or Uncompleted Proposals',
    shortLabel: 'Proposals',
    singularLabel: 'Uncompleted Proposal',
    badgeLabel: 'Proposal',
    description:
      'Women to whom Muhammad proposed, or who offered themselves to him, where no marriage took place due to refusal, kinship prohibition, or other reasons.',
  },
]);

export const DISPLAY_GROUP_BY_ID = Object.freeze(
  Object.fromEntries(DISPLAY_GROUPS.map((g) => [g.id, g]))
);

/** Plain-English labels for internal source tiers (never expose raw "Tier A / B"). */
export const SOURCE_TIER_LABELS = Object.freeze({
  A: {
    label: 'Canonical Hadith & Qurʾān',
    short: 'Canonical sources',
    detail: 'Attested in the Qurʾān, Ṣaḥīḥ al-Bukhārī, Ṣaḥīḥ Muslim, or graded Sunan collections (alongside early biographies).',
  },
  B: {
    label: 'Early Biographies & Tafsīr',
    short: 'Early biographies',
    detail: 'Attested in early Arabic biographies, historical chronicles, and commentaries (Ibn Hishām, Ibn Saʿd, al-Ṭabarī, Ibn Ḥajar, Ibn al-Qayyim).',
  },
});

export const UNKNOWN_FACT_TEXT = 'Not recorded in primary sources';

/** Hub sort dropdown options (strictly null-last for missing dates/ages). */
export const SORT_OPTIONS = Object.freeze([
  { key: 'default_order', dir: 'asc', label: 'Grouped & chronological', grouped: true },
  { key: 'event_year_ce_sort', dir: 'asc', label: 'Marriage / event date (earliest)', grouped: false },
  { key: 'woman_age_at_contract_sort', dir: 'asc', label: 'Her age at marriage (youngest)', grouped: false },
  { key: 'age_gap_years_sort', dir: 'desc', label: 'Age gap (largest first)', grouped: false },
  { key: 'dossier_count', dir: 'desc', label: 'Primary-source depth (most first)', grouped: false },
  { key: 'name_plain', dir: 'asc', label: 'Name (A–Z)', grouped: false },
]);

/** Biographical fact sheet groupings on individual profile pages. */
export const FACT_GROUPS = Object.freeze([
  {
    id: 'origins',
    title: 'Where She Came From',
    headlineKeys: ['tribe', 'prior_religion', 'prior_marital_status'],
    detailKeys: ['lineage'],
  },
  {
    id: 'union',
    title: 'How They Were Wed',
    headlineKeys: [
      'initiation_context',
      'event_date_hijri',
      'event_year_ce',
      'woman_age_at_contract',
      'woman_age_at_consummation',
      'muhammad_age_at_event',
      'age_gap_years',
      'mahr',
      'consummation_status',
      'how_union_ended',
      'duration_years',
      'children_with_muhammad',
    ],
    detailKeys: [],
  },
  {
    id: 'later_life',
    title: 'Later Life & Passing',
    headlineKeys: ['stipend', 'death_date_hijri', 'death_year_ce', 'age_at_death', 'burial_place'],
    detailKeys: [],
  },
]);

export const FACT_LABELS = Object.freeze({
  lineage: 'Full lineage',
  tribe: 'Tribe & origin',
  prior_religion: 'Prior faith',
  prior_marital_status: 'Prior marital status',
  initiation_context: 'How the union began',
  event_date_hijri: 'Date (Islamic calendar)',
  event_year_ce: 'Approximate year (AD)',
  woman_age_at_contract: 'Her age at contract',
  woman_age_at_consummation: 'Her age at consummation',
  muhammad_age_at_event: 'Muhammad’s age',
  age_gap_years: 'Age difference',
  mahr: 'Dower (mahr)',
  consummation_status: 'Consummation status',
  how_union_ended: 'How the union ended',
  duration_years: 'Duration together',
  children_with_muhammad: 'Children with Muhammad',
  stipend: 'Caliphal stipend',
  death_date_hijri: 'Death date (Islamic calendar)',
  death_year_ce: 'Death year (AD)',
  age_at_death: 'Age at death',
  burial_place: 'Burial place',
});

export const RELATION_LABELS = Object.freeze({
  father: 'Father',
  mother: 'Mother',
  prior_husband: 'Prior husband',
  sibling: 'Sibling',
  child: 'Child',
  guardian_at_contract: 'Marriage guardian',
  co_wife_kin: 'Household relative',
  other: 'Family & associates',
});

/** Badge per `identity.confidence` value in the dataset (null = no badge). Unknown values fail the build. */
export const IDENTITY_LABELS = Object.freeze({
  uncontested: null,
  variant_name_attested: 'Name recorded in several forms',
  contested_cluster: 'Identity discussed across early notices',
  anonymous_report: 'Unnamed in early reports',
});

export const PROFILE_LABELS = Object.freeze({
  backToDiscover: 'Discover',
  backToHub: 'All profiles',
  onThisPage: 'On this page',
  overview: 'Overview',
  factsTitle: 'Origins, Marriage & Family',
  storyTitle: 'Her Life & Character',
  wordsTitle: 'In Her Own Words',
  quranTitle: 'Qurʾān Passages Linked to Her',
  questionsTitle: 'Where Early Sources Differ',
  archiveTitle: 'Deeper Primary-Source Archive',
  sourcesNotesTitle: 'Source Notes, Excluded Reports & Further Reading',
  readFullReport: 'Read verbatim Arabic & English report',
  fullLineageDrawer: 'Full genealogy, relatives & alternate reports',
  loadArchive: 'Open full archive',
  loadingArchive: 'Loading primary-source archive…',
  drawerTitle: 'Primary Source Text',
  drawerLoading: 'Loading verbatim primary text…',
  drawerError: 'Could not load this source passage. Please try again.',
  copyLink: 'Copy link',
  copied: 'Link copied',
});
