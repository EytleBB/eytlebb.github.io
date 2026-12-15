/* Accessible modal overlay host (#overlay-root). */
import { escapeHtml, icon } from '../core/dom.js';
import { t } from '../core/i18n.js';

let closeCurrent = null;

export function closeActiveOverlay(restoreFocus = true) {
  closeCurrent?.(restoreFocus);
}

export function mountOverlay({ inner, extraClass = '', onClose, onKey, label }) {
  closeCurrent?.(false);
  const overlayRoot = document.getElementById('overlay-root');
  const app = document.querySelector('.app');
  if (!overlayRoot || !app) return () => {};

  const opener = document.activeElement;
  const wasInert = app.inert;
  const previousOverflow = document.documentElement.style.overflow;

  overlayRoot.innerHTML = `
    <div class="overlay ${extraClass}" id="ov" role="dialog" aria-modal="true" aria-label="${escapeHtml(label)}">
      <button class="ov-close" id="ov-close" type="button">${icon('close')}<span>${t('关闭', 'Close', '닫기')}</span></button>
      ${inner}
    </div>`;

  const ov = document.getElementById('ov');
  const closeButton = document.getElementById('ov-close');
  app.inert = true;
  document.documentElement.style.overflow = 'hidden';

  let closed = false;
  const close = (restoreFocus = true) => {
    if (closed) return;
    closed = true;
    const returnTarget = onClose?.(restoreFocus);
    overlayRoot.innerHTML = '';
    document.removeEventListener('keydown', onKeyDown);
    app.inert = wasInert;
    document.documentElement.style.overflow = previousOverflow;
    closeCurrent = null;
    const target = returnTarget || opener;
    if (restoreFocus && target?.isConnected) {
      target.focus({ preventScroll: true });
      if (returnTarget) target.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    }
  };

  function onKeyDown(event) {
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
      return;
    }
    if (onKey?.(event, close)) return;
    if (event.key !== 'Tab') return;
    const focusable = [...ov.querySelectorAll('button, a[href], [tabindex]:not([tabindex="-1"])')]
      .filter(el => !el.disabled && el.getClientRects().length);
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (!ov.contains(document.activeElement)
        || (event.shiftKey && document.activeElement === first)
        || (!event.shiftKey && document.activeElement === last)) {
      event.preventDefault();
      (event.shiftKey ? last : first)?.focus({ preventScroll: true });
    }
  }

  closeCurrent = close;
  closeButton.addEventListener('click', () => close());
  ov.addEventListener('click', event => { if (event.target === ov) close(); });
  document.addEventListener('keydown', onKeyDown);
  closeButton.focus({ preventScroll: true });
  return close;
}
