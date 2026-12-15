/* Header solid-on-scroll state and active navigation marking. */
import { state } from '../core/state.js';
import { tr } from '../core/i18n.js';

let header = null;
let rafId = 0;

function computeSolid() {
  rafId = 0;
  if (!header) return;
  const cover = document.querySelector('#stage > .hero, #stage > .page-banner, #stage .hero, #stage .page-banner');
  if (!cover) {
    header.dataset.solid = 'true';
    return;
  }
  const threshold = header.offsetHeight || 72;
  const bounds = cover.getBoundingClientRect();
  const scrolled = window.scrollY > 44 || bounds.top < -44;
  header.dataset.solid = scrolled || bounds.bottom <= threshold + 4 ? 'true' : 'false';
}

export function syncHeaderSurface() {
  if (!rafId) rafId = requestAnimationFrame(computeSolid);
}

export function syncActiveNav() {
  document.querySelectorAll('[data-nav]').forEach(link => {
    if (!link.matches('.nav-link, .mobile-nav-link')) return;
    const active = link.dataset.nav === state.section;
    if (active) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
}

export function syncShellCopy() {
  document.querySelectorAll('[data-i18n]').forEach(node => {
    node.textContent = tr(node.dataset.i18n);
  });
  const navLabel = tr('nav.label');
  document.getElementById('primary-nav')?.setAttribute('aria-label', navLabel);
  document.getElementById('mobile-nav')?.setAttribute('aria-label', navLabel);
  const year = document.getElementById('footer-year');
  if (year) year.textContent = String(new Date().getFullYear());
}

export function initHeader() {
  header = document.getElementById('site-header');
  if (!header) return;
  window.addEventListener('scroll', syncHeaderSurface, { passive: true });
  window.addEventListener('resize', syncHeaderSurface, { passive: true });
  computeSolid();
}
