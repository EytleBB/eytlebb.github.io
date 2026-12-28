/* Small DOM/HTML helpers. */
export function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

export function icon(name, className = '', hover = '') {
  return globalThis.EytleIcons?.markup(name, className, hover) || '';
}

export function setIcon(svg, name) {
  globalThis.EytleIcons?.set(svg, name);
}

export const REDUCED_MOTION = typeof matchMedia === 'function'
  ? matchMedia('(prefers-reduced-motion: reduce)')
  : { matches: true, addEventListener() {} };

export function horrorActive() {
  return Boolean(globalThis.document?.documentElement?.classList?.contains('site-horror'));
}

export function motionAllowed() {
  return !REDUCED_MOTION.matches && !horrorActive();
}
