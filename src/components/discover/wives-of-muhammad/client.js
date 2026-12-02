/**
 * Entry point for /discover/wives-of-muhammad (hub + portrait pages).
 *
 * Stateless, no React islands, ClientRouter-safe: mounts on `astro:page-load`, tears down on
 * `astro:before-swap`, never touches `history`. Modules:
 *   hub.js      search / filter / null-last sort on the hub
 *   drawer.js   primary-source <dialog> (English | Arabic + verification links)
 *   archive.js  lazy deeper archive (appendix.json)
 *   dom.js      shared DOM + fetch helpers
 */

import { PROFILE_LABELS } from '../../../utils/wivesOfMuhammad/config.js';
import { mountHub } from './hub.js';
import { createDrawer } from './drawer.js';
import { renderArchive } from './archive.js';
import { fetchJsonCached } from './dom.js';

function mountProfile(root) {
  const dataBase = root.dataset.wivDataBase || '';
  const drawer = createDrawer({ dataBase, shards: Number(root.dataset.wivShards) || 1 });
  const index = root.querySelector('[data-wiv-index]');
  const toast = root.querySelector('[data-wiv-toast]');
  let toastTimer = null;

  const showToast = (msg) => {
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('is-on'), 2000);
  };

  async function loadArchive(btn) {
    const host = root.querySelector('[data-wiv-archive-host]');
    btn.disabled = true;
    btn.textContent = PROFILE_LABELS.loadingArchive;
    try {
      const shown = renderArchive(host, await fetchJsonCached(`${dataBase}/appendix.json`));
      btn.hidden = shown;
      if (!shown) btn.textContent = 'No additional archive entries';
    } catch {
      btn.disabled = false;
      btn.textContent = 'Could not load archive — tap to retry';
    }
  }

  function share(url) {
    if (navigator.share && window.matchMedia('(pointer: coarse)').matches) {
      navigator.share({ title: document.title, url }).catch(() => {});
    } else {
      navigator.clipboard?.writeText(url).then(() => showToast(PROFILE_LABELS.copied)).catch(() => {});
    }
  }

  const onClick = (ev) => {
    const t = ev.target;
    const cite = t.closest('[data-wiv-cite]');
    if (cite) return drawer.open(cite);
    const more = t.closest('[data-wiv-cite-more]');
    if (more) {
      const overflow = more.parentElement.querySelector('.wiv-cites__overflow');
      if (overflow) overflow.hidden = false;
      return more.remove();
    }
    const archive = t.closest('[data-wiv-load-archive]');
    if (archive) return loadArchive(archive);
    const copy = t.closest('[data-wiv-copy]');
    if (copy) return share(copy.dataset.wivCopy || window.location.href);
    return undefined;
  };
  // "On this page" index: close on link tap, outside tap, or Escape.
  const onDocClick = (ev) => {
    if (index?.open && (!index.contains(ev.target) || ev.target.closest('.wiv-index__list a'))) index.open = false;
  };
  const onKey = (ev) => {
    if (ev.key === 'Escape' && index?.open) index.open = false;
  };

  root.addEventListener('click', onClick);
  document.addEventListener('click', onDocClick);
  document.addEventListener('keydown', onKey);
  return () => {
    clearTimeout(toastTimer);
    drawer.destroy();
    root.removeEventListener('click', onClick);
    document.removeEventListener('click', onDocClick);
    document.removeEventListener('keydown', onKey);
  };
}

let cleanup = null;

function teardown() {
  cleanup?.();
  cleanup = null;
}

function init() {
  teardown();
  const hub = document.querySelector('[data-wiv-hub]');
  const profile = document.querySelector('[data-wiv-profile]');
  if (hub) cleanup = mountHub(hub);
  else if (profile) cleanup = mountProfile(profile);
}

init();
document.addEventListener('astro:page-load', init);
document.addEventListener('astro:before-swap', teardown);
