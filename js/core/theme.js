/* Day / night theme and orthogonal seasonal mode with circular reveal. */
import { state, emit, writeStored } from './state.js';
import { tr } from './i18n.js';
import { icon, setIcon, REDUCED_MOTION, horrorActive } from './dom.js';
import { clearUrlParam } from './router.js';

export const THEME_COLORS = Object.freeze({
  default: Object.freeze({ night: '#080f14', day: '#eeeee5' }),
  winter: Object.freeze({ night: '#090e16', day: '#ecf1f5' }),
  horror: '#090508',
});

export function isWinterDate(now = new Date()) {
  const date = now instanceof Date ? now : new Date(now);
  if (Number.isNaN(date.getTime())) return false;
  const month = date.getMonth();
  return month === 11 || month <= 1;
}

export function resolveSeason({ saved = null, search = '', now = new Date() } = {}) {
  const query = search ? new URLSearchParams(search).get('season') : null;
  if (query === 'winter' || query === 'default') return query;
  if (saved === 'winter' || saved === 'default') return saved;
  return isWinterDate(now) ? 'winter' : 'default';
}

export function themeColorFor(theme = 'night', season = 'default', horror = false) {
  if (horror) return THEME_COLORS.horror;
  const palette = season === 'winter' ? THEME_COLORS.winter : THEME_COLORS.default;
  return theme === 'day' ? palette.day : palette.night;
}

export function syncThemeColor() {
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = themeColorFor(state.theme, state.season, horrorActive());
}

export function applyTheme() {
  document.documentElement.dataset.theme = state.theme;
  document.documentElement.dataset.season = state.season;
  syncThemeColor();
  updateLamp();
  updateSeasonToggle();
}

export function applySeason() {
  document.documentElement.dataset.season = state.season;
  syncThemeColor();
  updateSeasonToggle();
}

export function updateLamp() {
  const night = state.theme === 'night';
  const holder = document.getElementById('lamp-ico');
  const label = document.getElementById('lamp-tx');
  const lamp = document.getElementById('lamp');
  if (!holder || !lamp) return;
  const name = night ? 'sun' : 'moon';
  const svg = holder.querySelector('svg');
  if (svg) setIcon(svg, name);
  else holder.innerHTML = icon(name);
  const text = night ? tr('lightsOn') : tr('lightsOff');
  if (label) label.textContent = text;
  lamp.title = text;
}

export function updateSeasonToggle() {
  const winter = state.season === 'winter';
  const holder = document.getElementById('season-ico');
  const label = document.getElementById('season-tx');
  const button = document.getElementById('season-toggle');
  if (!holder || !button) return;
  if (!holder.querySelector('svg')) holder.innerHTML = icon('snowflake');
  button.setAttribute('aria-pressed', String(winter));
  if (label) label.textContent = tr('winterTheme');
  button.title = winter ? tr('winterOff') : tr('winterOn');
}

let switching = false;

async function fallbackWipe(update, targetClass, x, y, radius) {
  const wipe = document.createElement('div');
  wipe.className = `theme-wipe to-${targetClass}`;
  wipe.style.setProperty('--theme-x', `${x}px`);
  wipe.style.setProperty('--theme-y', `${y}px`);
  document.body.appendChild(wipe);
  let updated = false;
  try {
    await wipe.animate(
      { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
      { duration: 460, easing: 'cubic-bezier(.2,.78,.2,1)', fill: 'forwards' },
    ).finished;
    update();
    updated = true;
    await wipe.animate({ opacity: [1, 0] }, { duration: 340, easing: 'ease-out', fill: 'forwards' }).finished;
  } finally {
    if (!updated) update();
    wipe.remove();
  }
}

async function runCircularReveal({ anchorId, targetClass, update, isApplied }) {
  if (switching) return;
  if (REDUCED_MOTION.matches) { update(); return; }

  const anchor = document.getElementById(anchorId);
  if (!anchor) { update(); return; }
  const rect = anchor.getBoundingClientRect();
  const x = rect.left + rect.width / 2;
  const y = rect.top + rect.height / 2;
  const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
  switching = true;
  try {
    if (!document.startViewTransition) {
      await fallbackWipe(update, targetClass, x, y, radius);
      return;
    }
    document.documentElement.classList.add('theme-changing');
    const transition = document.startViewTransition(update);
    await transition.ready;
    const reveal = document.documentElement.animate(
      { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
      { duration: 780, easing: 'cubic-bezier(.2,.78,.2,1)', pseudoElement: '::view-transition-new(root)' },
    );
    await Promise.allSettled([reveal.finished, transition.finished]);
  } catch {
    if (!isApplied()) update();
  } finally {
    document.documentElement.classList.remove('theme-changing');
    switching = false;
  }
}

export async function toggleTheme() {
  const next = state.theme === 'night' ? 'day' : 'night';
  const update = () => {
    state.theme = next;
    writeStored('theme', next);
    applyTheme();
    emit('theme', next);
  };
  await runCircularReveal({
    anchorId: 'lamp',
    targetClass: next,
    update,
    isApplied: () => state.theme === next,
  });
}

export async function toggleSeason() {
  const next = state.season === 'winter' ? 'default' : 'winter';
  const update = () => {
    state.season = next;
    writeStored('season', next);
    clearUrlParam('season');
    applySeason();
    emit('season', next);
  };
  await runCircularReveal({
    anchorId: 'season-toggle',
    targetClass: next,
    update,
    isApplied: () => state.season === next,
  });
}
