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
 * Navigate to a section. Only the reader date is public, navigation context stays in history.state.
 */
export function go(section, options = {}) {
  navigator?.(section, options);
}

export function sectionUrl(section, search = '', entry = null) {
  const params = new URLSearchParams(search);
  if (section === 'patchlog') {
    params.delete('date');
    if (entry) params.set('date', entry);
  }
  const query = params.toString();
  return pathForSection(section) + (query ? '?' + query : '');
}

export function stripQueryParam(search = '', key = '') {
  const params = new URLSearchParams(search);
  if (!key || !params.has(key)) return null;
  params.delete(key);
  const query = params.toString();
  return query ? `?${query}` : '';
}

export function clearUrlParam(key) {
  if (typeof location === 'undefined' || typeof history === 'undefined') return false;
  const nextSearch = stripQueryParam(location.search, key);
  if (nextSearch === null) return false;
  history.replaceState(history.state, '', `${location.pathname}${nextSearch}${location.hash}`);
  return true;
}

export function writeHistory(section, { replace = false, data = null } = {}) {
  const target = sectionUrl(section, location.search, data?.entry);
  const historyState = { section, ...(data || {}) };
  if (replace) history.replaceState(historyState, '', target);
  else history.pushState(historyState, '', target);
}
