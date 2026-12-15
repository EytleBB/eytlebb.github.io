/* Routing between the six public paths. URL helpers are pure. */
import { SECTIONS, SECTION_PATHS } from './state.js';

export function sectionFromLocation(pathname = '/', hash = '') {
  const legacy = String(hash).replace(/^#/, '');
  if (SECTIONS.includes(legacy)) return legacy;
  const path = String(pathname).replace(/\/+$/, '') || '/';
  return SECTIONS.find(section => SECTION_PATHS[section] === path) || 'about';
}

export function pathForSection(section) {
  return SECTION_PATHS[section] || '/';
}

/* The app registers its renderer here so views can navigate without import cycles. */
let navigator = null;
export function setNavigator(fn) { navigator = fn; }

/**
 * Navigate to a section. `data` travels in history.state (the URL never carries it),
 * e.g. { entry: '2026-06-03' } opens that patch log entry.
 */
export function go(section, options = {}) {
  navigator?.(section, options);
}

export function writeHistory(section, { replace = false, data = null } = {}) {
  const target = pathForSection(section) + location.search;
  const historyState = { section, ...(data || {}) };
  if (replace) history.replaceState(historyState, '', target);
  else history.pushState(historyState, '', target);
}
