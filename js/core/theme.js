/* Day / night theme with the circular reveal from the lamp. */
import { state, emit, writeStored } from './state.js';
import { tr } from './i18n.js';
import { icon, setIcon, REDUCED_MOTION } from './dom.js';

export function applyTheme() {
  document.documentElement.dataset.theme = state.theme;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = state.theme === 'day' ? '#eeeee5' : '#080f14';
  updateLamp();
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

let switching = false;

async function fallbackWipe(update, next, x, y, radius) {
  const wipe = document.createElement('div');
  wipe.className = `theme-wipe to-${next}`;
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

export async function toggleTheme() {
  if (switching) return;
  const next = state.theme === 'night' ? 'day' : 'night';
  const update = () => {
    state.theme = next;
    writeStored('theme', next);
    applyTheme();
    emit('theme', next);
  };
  if (REDUCED_MOTION.matches) { update(); return; }

  const lamp = document.getElementById('lamp');
  const rect = lamp.getBoundingClientRect();
  const x = rect.left + rect.width / 2;
  const y = rect.top + rect.height / 2;
  const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  switching = true;
  try {
    if (!document.startViewTransition) {
      await fallbackWipe(update, next, x, y, radius);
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
    if (state.theme !== next) update();
  } finally {
    document.documentElement.classList.remove('theme-changing');
    switching = false;
  }
}
