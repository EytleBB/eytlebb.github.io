/* Full-screen mobile navigation menu (< 1000px). */

export function initMobileMenu() {
  const toggle = document.getElementById('menu-toggle');
  const menu = document.getElementById('mobile-menu');
  const stage = document.getElementById('stage');
  const footer = document.querySelector('.site-footer');
  const desktopMq = matchMedia('(min-width: 1000px)');
  if (!toggle || !menu) return { close() {}, isOpen: () => false };

  let open = false;

  function focusables() {
    return [...menu.querySelectorAll('a[href], button:not(:disabled)')];
  }

  function onKeyDown(event) {
    if (!open) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      setOpen(false, { restoreFocus: true });
      return;
    }
    if (event.key !== 'Tab') return;
    const list = [toggle, ...focusables()];
    const first = list[0];
    const last = list[list.length - 1];
    if (!list.includes(document.activeElement)) {
      event.preventDefault();
      first?.focus();
    } else if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first?.focus();
    }
  }

  function setOpen(next, { restoreFocus = false } = {}) {
    if (open === next) return;
    open = next;
    toggle.setAttribute('aria-expanded', String(open));
    menu.hidden = !open;
    document.documentElement.classList.toggle('menu-open', open);
    if (stage) stage.inert = open;
    if (footer) footer.inert = open;
    if (open) {
      document.addEventListener('keydown', onKeyDown);
      focusables()[0]?.focus({ preventScroll: true });
    } else {
      document.removeEventListener('keydown', onKeyDown);
      if (restoreFocus) toggle.focus({ preventScroll: true });
    }
  }

  toggle.addEventListener('click', () => setOpen(!open));
  desktopMq.addEventListener('change', event => {
    if (event.matches) setOpen(false);
  });

  return {
    close: (opts) => setOpen(false, opts),
    isOpen: () => open,
  };
}
