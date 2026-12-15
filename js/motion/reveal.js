/* One-time subtle scroll reveal for [data-reveal] elements.
   Completely skipped when reduced motion or site-horror is active. */
import { motionAllowed } from '../core/dom.js';

let observer = null;

function revealNow(element) {
  element.classList.add('is-visible');
}

function getObserver() {
  if (observer || typeof IntersectionObserver !== 'function') return observer;
  observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      revealNow(entry.target);
      observer.unobserve(entry.target);
    }
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.05 });
  return observer;
}

export function observeReveals(root) {
  if (!root) return;
  const targets = [...root.querySelectorAll('[data-reveal]:not(.is-visible)')];
  if (!targets.length) return;

  if (!motionAllowed() || typeof IntersectionObserver !== 'function') {
    targets.forEach(revealNow);
    return;
  }

  document.documentElement.classList.add('motion-ok');
  const io = getObserver();
  targets.forEach((element, index) => {
    element.style.setProperty('--reveal-delay', `${Math.min(index, 5) * 55}ms`);
    io.observe(element);
  });
}

export function revealAll(root = document) {
  root.querySelectorAll('[data-reveal]').forEach(revealNow);
}
