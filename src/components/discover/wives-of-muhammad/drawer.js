/**
 * Primary-source drawer: a citation tap opens the native <dialog> with the verbatim English or
 * Arabic text (one language at a time) and its verification links.
 */

import { sourceShardIndex } from '../../../utils/wivesOfMuhammad/slugs.js';
import { PROFILE_LABELS, SOURCE_TIER_LABELS } from '../../../utils/wivesOfMuhammad/config.js';
import { el, fetchJsonCached, textEl } from './dom.js';

const EXTERNAL_LABELS = {
  'sunnah.com': 'Verify on Sunnah.com ↗',
  'shamela.ws': 'Verify on Shamela.ws ↗',
  'quran.com': 'Verify on Quran.com ↗',
};

function externalLabel(url, kind) {
  const host = new URL(url).hostname.replace(/^www\./, '');
  if (host === 'shamela.ws' && kind === 'book') return 'Open this book on Shamela.ws ↗';
  return EXTERNAL_LABELS[host] || `Verify at ${host} ↗`;
}

function languageToggle(panels) {
  const bar = el('div', 'wiv-drawer__lang-bar');
  bar.setAttribute('role', 'group');
  bar.setAttribute('aria-label', 'Language');
  const buttons = Object.keys(panels).map((lang) => {
    const b = el('button', 'wiv-drawer__lang-btn', lang === 'en' ? 'English' : 'Arabic');
    b.type = 'button';
    b.addEventListener('click', () => select(lang));
    b.dataset.lang = lang;
    return b;
  });
  function select(lang) {
    for (const [key, panel] of Object.entries(panels)) panel.hidden = key !== lang;
    for (const b of buttons) {
      const on = b.dataset.lang === lang;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
  }
  bar.append(...buttons);
  select('en');
  return bar;
}

function renderRecord(rec) {
  const frag = document.createDocumentFragment();
  if (rec.grades?.length) {
    const grades = el('div', 'wiv-drawer__grades');
    rec.grades.forEach((g) => g.grade && grades.appendChild(el('span', 'wiv-grade-chip', g.grader ? `${g.grade} (${g.grader})` : g.grade)));
    frag.appendChild(grades);
  }
  const panels = {};
  if (rec.en) {
    panels.en = el('div', 'wiv-drawer__en');
    String(rec.en).split(/\n{2,}/).map((p) => p.trim()).filter(Boolean).forEach((p) => panels.en.appendChild(textEl('p', null, p)));
  }
  if (rec.ar) {
    panels.ar = el('div', 'hrv-quote wiv-drawer__ar-box');
    const ar = el('p', 'hrv-quote__ar', rec.ar);
    ar.lang = 'ar';
    ar.dir = 'rtl';
    panels.ar.appendChild(ar);
  }
  if (panels.en && panels.ar) frag.appendChild(languageToggle(panels));
  Object.values(panels).forEach((p) => frag.appendChild(p));
  return frag;
}

function renderLinks(rec, siteHref) {
  const links = [];
  if (siteHref) {
    const a = el('a', 'wiv-drawer__btn wiv-drawer__btn--primary', 'Read on Ready Apologia →');
    a.href = siteHref;
    if (siteHref.includes('/quran/')) a.dataset.astroPrefetch = 'false';
    links.push(a);
  }
  if (rec.url && /^https:\/\//.test(rec.url)) {
    const a = el('a', 'wiv-drawer__btn', externalLabel(rec.url, rec.url_kind));
    a.href = rec.url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    links.push(a);
  }
  return links;
}

export function createDrawer({ dataBase, shards }) {
  const dialog = document.querySelector('[data-wiv-drawer]');
  if (!dialog) return { open() {}, destroy() {} };
  const parts = {
    tier: dialog.querySelector('[data-wiv-drawer-tier]'),
    title: dialog.querySelector('[data-wiv-drawer-title]'),
    body: dialog.querySelector('[data-wiv-drawer-body]'),
    foot: dialog.querySelector('[data-wiv-drawer-foot]'),
    close: dialog.querySelector('[data-wiv-drawer-close]'),
  };
  const shardUrl = (id) => (shards <= 1 ? `${dataBase}/sources.json` : `${dataBase}/sources-${sourceShardIndex(id, shards)}.json`);

  async function open(btn) {
    const id = btn.dataset.wivCite;
    parts.tier.textContent = (SOURCE_TIER_LABELS[btn.dataset.wivTier] || SOURCE_TIER_LABELS.B).label;
    parts.title.replaceChildren(textEl('span', null, btn.textContent.trim()));
    parts.body.replaceChildren(el('p', 'wiv-drawer__status', PROFILE_LABELS.drawerLoading));
    parts.foot.hidden = true;
    if (!dialog.open) dialog.showModal();
    try {
      const rec = (await fetchJsonCached(shardUrl(id)))?.[id];
      if (!rec) {
        parts.body.replaceChildren(el('p', 'wiv-drawer__status', 'Full primary passage text is not available for this reference.'));
        return;
      }
      parts.body.replaceChildren(renderRecord(rec));
      const links = renderLinks(rec, btn.dataset.wivSite || rec.site_href);
      parts.foot.replaceChildren(...links);
      parts.foot.hidden = links.length === 0;
    } catch {
      parts.body.replaceChildren(el('p', 'wiv-drawer__status', PROFILE_LABELS.drawerError));
    }
  }

  const onBackdrop = (ev) => { if (ev.target === dialog) dialog.close(); };
  const onClose = () => dialog.close();
  dialog.addEventListener('click', onBackdrop);
  parts.close?.addEventListener('click', onClose);

  return {
    open,
    destroy() {
      if (dialog.open) dialog.close();
      dialog.removeEventListener('click', onBackdrop);
      parts.close?.removeEventListener('click', onClose);
    },
  };
}
