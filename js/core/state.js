/* Shared application state and a tiny event bus. */
export const SECTIONS = Object.freeze(['about', 'projects', 'tools', 'patchlog', 'gallery', 'downloads']);
export const SEASONS = Object.freeze(['default', 'winter']);

export const SECTION_PATHS = Object.freeze({
  about: '/', projects: '/projects', tools: '/tools',
  patchlog: '/patchlog', gallery: '/gallery', downloads: '/downloads',
});

export const state = {
  lang: 'zh',
  theme: 'night',
  season: 'default',
  section: 'about',
  renderEpoch: 0,
};

const bus = new EventTarget();
export function on(type, listener) {
  const handler = event => listener(event.detail);
  bus.addEventListener(type, handler);
  return () => bus.removeEventListener(type, handler);
}
export function emit(type, detail) {
  bus.dispatchEvent(new CustomEvent(type, { detail }));
}

export function readStored(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}
export function writeStored(key, value) {
  try { localStorage.setItem(key, value); } catch { /* private mode */ }
}
