/* Atmospheric woodland dust & warm sunlit pollen motes (or winter snowfall & frost motes)
   over the home cover. Soft radial bokeh falloff & gentle air currents (zero hard circles).
   Pauses off-hero, on other sections, in hidden tabs, under reduced motion or site-horror. */
import { state, on } from '../core/state.js';
import { REDUCED_MOTION, horrorActive } from '../core/dom.js';

export function initAmbientMotion() {
  if (typeof IntersectionObserver !== 'function') return null;
  const canvas = document.getElementById('ambient-motes');
  const stage = document.getElementById('stage');
  const ctx = canvas?.getContext('2d');
  if (!canvas || !stage || !ctx) return null;

  let width = 1;
  let height = 1;
  let motes = [];
  let frameId = 0;
  let lastTime = 0;
  let hero = null;
  let heroVisible = false;
  const pointer = { x: -1000, y: -1000, active: false };
  const finePointer = matchMedia('(pointer: fine)');

  const isWinter = () => document.documentElement.dataset?.season === 'winter';
  let winterMode = isWinter();

  const canAnimate = () => !horrorActive() && heroVisible && state.section === 'about'
    && !REDUCED_MOTION.matches && !document.hidden;

  const makePollenMote = () => {
    // Concentrate warmer pollen slightly toward the sunlit birch clearing on the right
    const inLightBeam = Math.random() < 0.65;
    const x = inLightBeam ? width * (0.42 + Math.random() * 0.56) : Math.random() * width;
    const depth = Math.random(); // 0 = far soft bokeh, 1 = crisp tiny dust fleck
    return {
      x,
      y: Math.random() * height * 0.85,
      depth,
      radius: depth < 0.35 ? (2.2 + Math.random() * 3.0) : (0.7 + Math.random() * 1.1),
      vy: -(0.04 + Math.random() * 0.10) * (0.6 + depth * 0.8),
      vx: (Math.random() - 0.5) * 0.14,
      phase: Math.random() * Math.PI * 2,
      swirlFreq: 0.00025 + Math.random() * 0.00035,
      elong: 1.0 + Math.random() * 0.55,
      tilt: (Math.random() - 0.5) * 1.2,
    };
  };

  const makeSnowMote = (fromTop = false) => {
    // Three winter depth tiers: far frost bokeh, gently swaying snowflakes, crisp glinting ice specks
    const depth = Math.random();
    const isBokeh = depth < 0.28;
    const isSpeck = depth >= 0.78;
    return {
      x: Math.random() * width,
      y: fromTop ? (-10 - Math.random() * 18) : (Math.random() * height * 0.96),
      depth,
      radius: isBokeh
        ? (2.1 + Math.random() * 1.9)
        : isSpeck
          ? (0.65 + Math.random() * 0.55)
          : (1.0 + Math.random() * 0.95),
      vy: isBokeh
        ? (0.15 + Math.random() * 0.13)
        : isSpeck
          ? (0.36 + Math.random() * 0.24)
          : (0.26 + Math.random() * 0.20),
      vx: -0.06 - Math.random() * 0.14,
      phase: Math.random() * Math.PI * 2,
      swirlFreq: 0.00045 + Math.random() * 0.00055,
      swayAmp: 0.18 + (1 - depth) * 0.24,
      tone: Math.random() < 0.65 ? 'bright' : 'cool',
      elong: 1.0 + Math.random() * 0.20,
      tilt: (Math.random() - 0.5) * 0.8,
    };
  };

  function rebuildMotes() {
    const count = winterMode
      ? (width < 760 ? 16 : 32)
      : (width < 760 ? 10 : 20);
    motes = Array.from({ length: count }, () => (winterMode ? makeSnowMote(false) : makePollenMote()));
  }

  function syncSeason() {
    const next = isWinter();
    if (next !== winterMode) {
      winterMode = next;
      rebuildMotes();
    }
  }

  function resize() {
    width = document.documentElement.clientWidth;
    height = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, width < 760 ? 1 : 1.5);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    winterMode = isWinter();
    rebuildMotes();
  }

  function draw(now) {
    frameId = 0;
    if (!canAnimate()) { sync(); return; }
    syncSeason();
    const dt = lastTime ? Math.min(0.06, Math.max(0, (now - lastTime) / 1000)) : 0.016;
    const step = dt * 60;
    lastTime = now;

    ctx.clearRect(0, 0, width, height);
    const day = document.documentElement.dataset?.theme === 'day';

    if (winterMode) {
      for (const mote of motes) {
        mote.y += mote.vy * step;
        mote.x += (mote.vx + Math.sin(now * mote.swirlFreq + mote.phase) * mote.swayAmp) * step;

        if (pointer.active && finePointer.matches) {
          const dx = mote.x - pointer.x;
          const dy = mote.y - pointer.y;
          const dist = Math.hypot(dx, dy);
          if (dist > 0 && dist < 110) {
            const eddy = (1 - dist / 110) * 0.38 * step;
            mote.x += (dx / dist - dy / dist * 0.25) * eddy;
            mote.y += (dy / dist + dx / dist * 0.15) * eddy;
          }
        }

        if (mote.y > height + 14) {
          mote.y = -10 - Math.random() * 14;
          mote.x = Math.random() * width;
        }
        if (mote.x < -14) mote.x = width + 12;
        if (mote.x > width + 14) mote.x = -12;

        const isBokeh = mote.depth < 0.28;
        const isSpeck = mote.depth >= 0.78;
        const twinkle = 0.5 + 0.5 * Math.sin(now * (isSpeck ? 0.0018 : 0.0009) + mote.phase);
        const rgb = day
          ? (mote.tone === 'bright' ? '255,253,249' : '116,140,162')
          : (mote.tone === 'bright' ? '242,246,250' : '188,214,238');
        const peakAlpha = isBokeh
          ? ((day ? 0.14 : 0.12) + twinkle * (day ? 0.14 : 0.12))
          : isSpeck
            ? ((day ? 0.28 : 0.26) + twinkle * twinkle * (day ? 0.36 : 0.42))
            : ((day ? 0.30 : 0.28) + twinkle * (day ? 0.24 : 0.24));

        const r = mote.radius * (isBokeh ? 2.0 : 1.38);
        const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
        grad.addColorStop(0, `rgba(${rgb},${peakAlpha.toFixed(3)})`);
        grad.addColorStop(0.54, `rgba(${rgb},${(peakAlpha * 0.56).toFixed(3)})`);
        grad.addColorStop(1, `rgba(${rgb},0)`);

        ctx.save();
        ctx.translate(mote.x, mote.y);
        ctx.rotate(mote.tilt + Math.sin(now * 0.0005 + mote.phase) * 0.25);
        ctx.scale(mote.elong, 1 / mote.elong);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      frameId = requestAnimationFrame(draw);
      return;
    }

    const baseRgb = day ? '156,120,66' : '242,206,148';

    for (const mote of motes) {
      mote.y += mote.vy * step;
      mote.x += (mote.vx + Math.sin(now * mote.swirlFreq + mote.phase) * 0.24) * step;

      if (pointer.active && finePointer.matches) {
        const dx = mote.x - pointer.x;
        const dy = mote.y - pointer.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 0 && dist < 120) {
          const breeze = (1 - dist / 120) * 0.55 * step;
          mote.x += (dx / dist) * breeze;
          mote.y += (dy / dist) * breeze;
        }
      }

      if (mote.y < -12) { mote.y = height * 0.88; mote.x = width * (0.35 + Math.random() * 0.65); }
      if (mote.x < -12) mote.x = width + 10;
      if (mote.x > width + 12) mote.x = -10;

      const twinkle = 0.5 + 0.5 * Math.sin(now * 0.0009 + mote.phase);
      const peakAlpha = mote.depth < 0.35
        ? (0.04 + twinkle * 0.08)   // soft atmospheric bokeh halo
        : (0.08 + twinkle * 0.18);  // delicate sunlit dust fleck

      const r = mote.radius * (mote.depth < 0.35 ? 2.1 : 1.4);
      const grad = ctx.createRadialGradient(mote.x, mote.y, 0, mote.x, mote.y, r);
      grad.addColorStop(0, `rgba(${baseRgb},${peakAlpha.toFixed(3)})`);
      grad.addColorStop(0.45, `rgba(${baseRgb},${(peakAlpha * 0.42).toFixed(3)})`);
      grad.addColorStop(1, `rgba(${baseRgb},0)`);

      ctx.save();
      ctx.translate(mote.x, mote.y);
      ctx.rotate(mote.tilt + Math.sin(now * 0.0004 + mote.phase) * 0.3);
      ctx.scale(mote.elong, 1 / mote.elong);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    frameId = requestAnimationFrame(draw);
  }

  function sync() {
    if (!canAnimate()) {
      if (frameId) cancelAnimationFrame(frameId);
      frameId = 0;
      canvas.hidden = true;
      lastTime = 0;
    } else if (!frameId) {
      canvas.hidden = false;
      frameId = requestAnimationFrame(draw);
    }
  }

  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (entry.target === hero) heroVisible = entry.isIntersecting;
    }
    sync();
  });

  function trackHero() {
    const next = stage.querySelector('.hero');
    if (next === hero) return;
    if (hero) observer.unobserve(hero);
    hero = next;
    heroVisible = false;
    if (hero) observer.observe(hero);
    sync();
  }

  const onPointerMove = event => {
    pointer.x = event.clientX; pointer.y = event.clientY; pointer.active = true;
  };
  const onPointerLeave = () => { pointer.active = false; };
  const onPageHide = () => {
    if (frameId) cancelAnimationFrame(frameId);
    frameId = 0; lastTime = 0; canvas.hidden = true;
  };

  window.addEventListener('pointermove', onPointerMove, { passive: true });
  document.addEventListener('pointerleave', onPointerLeave);
  window.addEventListener('resize', resize, { passive: true });
  document.addEventListener('visibilitychange', sync);
  window.addEventListener('eytle:horror', sync);
  window.addEventListener('pageshow', sync);
  window.addEventListener('pagehide', onPageHide);
  REDUCED_MOTION.addEventListener?.('change', sync);

  const stageObserver = typeof MutationObserver === 'function' ? new MutationObserver(trackHero) : null;
  stageObserver?.observe(stage, { childList: true });
  const rootObserver = typeof MutationObserver === 'function' ? new MutationObserver(syncSeason) : null;
  rootObserver?.observe(document.documentElement, { attributes: true, attributeFilter: ['data-season', 'data-theme'] });
  const unsubSeason = on('season', syncSeason);

  resize();
  trackHero();
  sync();

  return {
    sync,
    destroy() {
      if (frameId) cancelAnimationFrame(frameId);
      frameId = 0;
      lastTime = 0;
      canvas.hidden = true;
      observer.disconnect();
      stageObserver?.disconnect();
      rootObserver?.disconnect();
      unsubSeason();
      window.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('pointerleave', onPointerLeave);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', sync);
      window.removeEventListener('eytle:horror', sync);
      window.removeEventListener('pageshow', sync);
      window.removeEventListener('pagehide', onPageHide);
      REDUCED_MOTION.removeEventListener?.('change', sync);
    },
  };
}
