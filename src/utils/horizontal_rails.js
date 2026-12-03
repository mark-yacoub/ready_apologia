/**
 * Progressive-enhancement desktop scrolling for static horizontal pill/chip rails.
 *
 * Adds subtle left/right arrow buttons (visible at >=768px) and vertical-wheel
 * horizontal scrolling to static Astro pill/section rails that hide scrollbars
 * (`scrollbar-width: none`) so mouse users can scroll without a trackpad.
 *
 * React views use `<ScrollableTrack>`; this covers Astro-rendered rails.
 * Import once from Layout.astro.
 */

const RAIL_SELECTOR = [
  '.hx-pills',
  '.quick-filter-nav',
  '[data-dtl-track]',
  '[data-ebj-track]',
  '[data-idl-track]',
  '[data-orv-track]',
  '[data-twb-track]',
].join(', ');

const LEFT_SVG =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true">' +
  '<path stroke-linecap="round" stroke-linejoin="round" d="M15 19l-7-7 7-7" /></svg>';

const RIGHT_SVG =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true">' +
  '<path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7" /></svg>';

/** @type {Set<() => void>} */
const cleanups = new Set();

function teardownRails() {
  for (const fn of cleanups) {
    try {
      fn();
    } catch {
      /* ignore */
    }
  }
  cleanups.clear();
}

function makeButton(direction, label, svg) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = `ra-rail-btn ra-rail-btn--${direction}`;
  btn.setAttribute('aria-label', label);
  btn.hidden = true;
  btn.innerHTML = svg;
  return btn;
}

function enhanceRail(rail) {
  if (!(rail instanceof HTMLElement)) return;
  if (rail.dataset.raRailBound === 'true') return;
  const parent = rail.parentNode;
  if (!parent) return;

  rail.dataset.raRailBound = 'true';

  const wrap = document.createElement('div');
  wrap.className = 'ra-rail-wrap';
  parent.insertBefore(wrap, rail);
  wrap.appendChild(rail);

  const leftBtn = makeButton('left', 'Scroll left', LEFT_SVG);
  const rightBtn = makeButton('right', 'Scroll right', RIGHT_SVG);
  wrap.appendChild(leftBtn);
  wrap.appendChild(rightBtn);

  const updateButtons = () => {
    const { scrollLeft, scrollWidth, clientWidth } = rail;
    const canOverflow = scrollWidth - clientWidth > 2;
    leftBtn.hidden = !canOverflow || scrollLeft <= 2;
    rightBtn.hidden = !canOverflow || scrollLeft + clientWidth >= scrollWidth - 2;
  };

  const scrollByDir = (dir) => {
    const step = Math.max(160, rail.clientWidth * 0.6);
    rail.scrollBy({ left: dir * step, behavior: 'smooth' });
  };

  const handleLeft = () => scrollByDir(-1);
  const handleRight = () => scrollByDir(1);

  const handleWheel = (e) => {
    if (rail.scrollWidth <= rail.clientWidth) return;
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && e.deltaY !== 0) {
      const atStart = rail.scrollLeft <= 0 && e.deltaY < 0;
      const atEnd = rail.scrollLeft + rail.clientWidth >= rail.scrollWidth - 1 && e.deltaY > 0;
      if (atStart || atEnd) return;
      rail.scrollBy({ left: e.deltaY, behavior: 'instant' });
      e.preventDefault();
    }
  };

  leftBtn.addEventListener('click', handleLeft);
  rightBtn.addEventListener('click', handleRight);
  rail.addEventListener('scroll', updateButtons, { passive: true });
  rail.addEventListener('wheel', handleWheel, { passive: false });
  window.addEventListener('resize', updateButtons);

  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateButtons) : null;
  if (ro) ro.observe(rail);

  updateButtons();
  const rafId = requestAnimationFrame(updateButtons);
  const timerId = setTimeout(updateButtons, 200);

  cleanups.add(() => {
    cancelAnimationFrame(rafId);
    clearTimeout(timerId);
    leftBtn.removeEventListener('click', handleLeft);
    rightBtn.removeEventListener('click', handleRight);
    rail.removeEventListener('scroll', updateButtons);
    rail.removeEventListener('wheel', handleWheel);
    window.removeEventListener('resize', updateButtons);
    if (ro) ro.disconnect();
  });
}

export function initHorizontalRails() {
  if (typeof document === 'undefined') return;
  document.querySelectorAll(RAIL_SELECTOR).forEach(enhanceRail);
}

if (typeof document !== 'undefined') {
  document.addEventListener('astro:before-swap', teardownRails);
  document.addEventListener('astro:page-load', initHorizontalRails);
  if (document.readyState !== 'loading') {
    initHorizontalRails();
  }
}
