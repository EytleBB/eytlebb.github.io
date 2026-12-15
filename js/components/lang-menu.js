/* Compact language dropdown menu with keyboard navigation. */
import { state, writeStored } from '../core/state.js';
import { LANG_SHORT, tr } from '../core/i18n.js';
import { icon } from '../core/dom.js';

export function initLangMenu(onSelect) {
  const root = document.getElementById('lang-menu');
  const trigger = document.getElementById('lang-trigger');
  const list = document.getElementById('lang-list');
  const current = document.getElementById('lang-current');
  if (!root || !trigger || !list || !current) return { sync() {} };

  const options = [...list.querySelectorAll('.lang-option')];

  if (!trigger.querySelector('.site-icon')) {
    trigger.insertAdjacentHTML('afterbegin', icon('globe'));
    trigger.insertAdjacentHTML('beforeend', icon('chevron-down', 'lang-chevron'));
  }

  let open = false;

  function setOpen(next, { focusOption = false, restoreFocus = false } = {}) {
    if (open === next) return;
    open = next;
    trigger.setAttribute('aria-expanded', String(open));
    list.hidden = !open;
    if (open && focusOption) {
      const active = options.find(opt => opt.dataset.lang === state.lang) || options[0];
      active?.focus();
    } else if (!open && restoreFocus) {
      trigger.focus();
    }
  }

  function sync() {
    current.textContent = LANG_SHORT[state.lang] || 'EN';
    trigger.setAttribute('aria-label', `${tr('language')}: ${current.textContent}`);
    options.forEach(opt => {
      opt.setAttribute('aria-checked', String(opt.dataset.lang === state.lang));
    });
  }

  function choose(lang) {
    setOpen(false, { restoreFocus: true });
    if (lang === state.lang) return;
    state.lang = lang;
    writeStored('lang', lang);
    sync();
    onSelect(lang);
  }

  trigger.addEventListener('click', () => setOpen(!open));
  trigger.addEventListener('keydown', event => {
    if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      setOpen(true, { focusOption: true });
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setOpen(true);
      options[options.length - 1]?.focus();
    }
  });

  list.addEventListener('click', event => {
    const option = event.target.closest('.lang-option');
    if (option) choose(option.dataset.lang);
  });

  list.addEventListener('keydown', event => {
    const idx = options.indexOf(document.activeElement);
    if (event.key === 'Escape') {
      event.preventDefault();
      setOpen(false, { restoreFocus: true });
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      options[(idx + 1) % options.length]?.focus();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      options[(idx - 1 + options.length) % options.length]?.focus();
    } else if (event.key === 'Home') {
      event.preventDefault();
      options[0]?.focus();
    } else if (event.key === 'End') {
      event.preventDefault();
      options[options.length - 1]?.focus();
    } else if (event.key === 'Tab') {
      setOpen(false);
    }
  });

  document.addEventListener('pointerdown', event => {
    if (open && !root.contains(event.target)) setOpen(false);
  });

  sync();
  return { sync, close: () => setOpen(false) };
}
