/* Hero circular Day <-> Night palette lens (DeepSeek "Into the Unknown"-inspired).
   Reveals a solid opposite-theme disc + matching hero typography around the native cursor
   without hiding the system pointer. Active only on hover-capable fine pointers, pauses when
   idle, and disables under reduced motion, touch input, or site-horror. */
import { on } from '../core/state.js';
import { REDUCED_MOTION, motionAllowed } from '../core/dom.js';

export const LENS_RADII = Object.freeze({
  ambient: 74,
  copy: 80,
  wordmark: 98,
});

const K_POS = 22;
const K_RAD_OPEN = 13.5;
const K_RAD_CLOSE = 20;
const PRESS_SCALE = 0.88;
const LENS_CANVAS_SIZE = 224;

export function oppositeTheme(theme) {
  return theme === 'day' ? 'night' : 'day';
}

export function normalizeSeason(season) {
  return season === 'winter' ? 'winter' : 'default';
}

export function mountHeroLens(hero, { lensEl, sceneCanvas = null, exploreEl = null, mirrorExploreEl = null } = {}) {
  if (!hero || !lensEl) return { destroy() {}, syncTheme() {} };

  let bridgeAttached = false;

  const ensureBridge = () => {
    if (!sceneCanvas) return null;
    const bridge = globalThis.EytleForestLens;
    if (!bridge) return null;
    if (!bridgeAttached) {
      bridge.attach({ canvas: sceneCanvas, hero, size: LENS_CANVAS_SIZE });
      bridgeAttached = true;
    }
    return bridge;
  };

  let rafId = 0;
  let lastNow = 0;
  let pointerInDoc = false;
  let pressed = false;
  let lastClientX = -1000;
  let lastClientY = -1000;

  let tx = -200;
  let ty = -200;
  let tr = 0;
  let cx = -200;
  let cy = -200;
  let cr = 0;
  let visible = false;

  const canRun = () => motionAllowed() && !document.hidden && hero.isConnected;
  const currentSeason = () => normalizeSeason(document.documentElement.dataset?.season);

  function maxSafeRadius() {
    const heroH = hero.clientHeight || hero.getBoundingClientRect().height || 0;
    return heroH > 0 ? Math.max(0, heroH - cy - 2) : 0;
  }

  function syncTheme() {
    const opposite = oppositeTheme(document.documentElement.dataset?.theme);
    const season = currentSeason();
    lensEl.dataset.theme = opposite;
    lensEl.dataset.season = season;
    if (visible && cr > 0.35) {
      const drawnR = Math.min(cr, maxSafeRadius());
      if (drawnR > 0.35) {
        ensureBridge()?.update({ cx, cy, cr: drawnR, visible: true, season });
      }
    }
  }

  function setExploreHover(hovered) {
    if (mirrorExploreEl) mirrorExploreEl.classList.toggle('is-hovered', Boolean(hovered));
  }

  function paint() {
    const drawnR = Math.min(cr, maxSafeRadius());
    const season = currentSeason();

    if (drawnR <= 0.35 && tr === 0) {
      if (cr <= 0.35) cr = 0;
      if (visible) {
        visible = false;
        lensEl.style.visibility = 'hidden';
        lensEl.style.setProperty('--lens-r', '0px');
        ensureBridge()?.update({ cx, cy, cr: 0, visible: false, season });
      }
      return;
    }

    if (!visible) {
      visible = true;
      lensEl.style.visibility = 'visible';
    }
    const px = cx.toFixed(2);
    const py = cy.toFixed(2);
    const pr = drawnR.toFixed(2);
    lensEl.style.setProperty('--lens-x', `${px}px`);
    lensEl.style.setProperty('--lens-y', `${py}px`);
    lensEl.style.setProperty('--lens-r', `${pr}px`);

    ensureBridge()?.update({ cx, cy, cr: drawnR, visible: true, season });
  }

  function resetImmediate() {
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    lastNow = 0;
    tr = 0;
    cr = 0;
    pressed = false;
    setExploreHover(false);
    visible = true;
    paint();
  }

  function step(now) {
    rafId = 0;
    if (!canRun()) { resetImmediate(); return; }

    const dt = lastNow ? Math.min(0.06, Math.max(0.001, (now - lastNow) / 1000)) : 0.016;
    lastNow = now;

    const posAlpha = 1 - Math.exp(-K_POS * dt);
    const radAlpha = 1 - Math.exp(-(tr >= cr ? K_RAD_OPEN : K_RAD_CLOSE) * dt);

    cx += (tx - cx) * posAlpha;
    cy += (ty - cy) * posAlpha;
    cr += (tr - cr) * radAlpha;

    const settled = Math.abs(tx - cx) < 0.08 && Math.abs(ty - cy) < 0.08 && Math.abs(tr - cr) < 0.08;
    if (settled) {
      cx = tx;
      cy = ty;
      cr = tr;
    }

    paint();

    if (!settled) {
      rafId = requestAnimationFrame(step);
    } else {
      lastNow = 0;
    }
  }

  function wake() {
    if (!rafId && canRun()) {
      lastNow = 0;
      rafId = requestAnimationFrame(step);
    }
  }

  function shoreYAt(u, h) {
    const leftHill = Math.max(0, 1 - u / 0.46) ** 1.7 * (h * 0.115);
    const rightHill = Math.max(0, (u - 0.70) / 0.34) ** 1.5 * (h * 0.095);
    return h * 0.956 - leftHill - rightHill;
  }

  function resolveRadius(hit, localX, localY, rect) {
    if (!hit || hit.closest('.site-header, .mobile-menu, #overlay-root')) return 0;
    if (document.documentElement.classList.contains('menu-open')) return 0;

    let base = LENS_RADII.ambient;
    if (hit.closest('.wordmark')) base = LENS_RADII.wordmark;
    else if (hit.closest('.hero-link, .hero-description, .hero-topline')) base = LENS_RADII.copy;

    // Collapse smoothly before reaching the foreground mist bank or .hero bottom edge
    // so the portal stays a clean full circle and never stops on empty paper or gets clipped flat.
    const u = Math.max(0, Math.min(1, localX / Math.max(1, rect.width)));
    const bankY = shoreYAt(u, rect.height);
    if (localY >= bankY - 22) return 0;

    const maxByHeroBottom = rect.height - 4 - localY;
    const maxByShore = (bankY + 12) - localY;
    const clearance = Math.min(maxByHeroBottom, maxByShore);
    if (clearance <= 16) return 0;

    return Math.min(base, clearance);
  }

  function updateFromPointer(clientX, clientY, targetNode, snapVert = false) {
    if (!canRun()) { resetImmediate(); return; }

    const rect = hero.getBoundingClientRect();
    const inside = clientX >= rect.left && clientX <= rect.right
      && clientY >= rect.top && clientY <= rect.bottom;

    if (!inside) {
      tr = 0;
      setExploreHover(false);
      wake();
      return;
    }

    const nextX = clientX - rect.left;
    const nextY = clientY - rect.top;

    const hit = targetNode instanceof Element
      ? targetNode
      : document.elementFromPoint(clientX, clientY);
    const baseRadius = resolveRadius(hit, nextX, nextY, rect);
    const nextR = baseRadius > 0 && pressed ? baseRadius * PRESS_SCALE : baseRadius;

    setExploreHover(Boolean(exploreEl && hit?.closest('#home-explore')));

    // Bloom directly underneath the cursor when emerging from 0px instead of flying across the hero.
    if (cr <= 0.4 && nextR > 0) {
      cx = nextX;
      cy = nextY;
    } else if (snapVert) {
      // Keep vertical position locked to cursor during scroll so bottom clearance never lags.
      cy = nextY;
    }
    tx = nextX;
    ty = nextY;
    tr = nextR;
    if (snapVert) paint();
    wake();
  }

  const onPointerMove = event => {
    if (event.pointerType === 'touch') {
      pointerInDoc = false;
      resetImmediate();
      return;
    }
    pointerInDoc = true;
    lastClientX = event.clientX;
    lastClientY = event.clientY;
    updateFromPointer(event.clientX, event.clientY, event.target);
  };

  const onPointerDown = event => {
    if (event.pointerType === 'touch') {
      pointerInDoc = false;
      resetImmediate();
      return;
    }
    if (event.button !== 0) return;
    pressed = true;
    if (pointerInDoc) updateFromPointer(event.clientX, event.clientY, event.target);
  };

  const onPointerUp = event => {
    if (!pressed) return;
    pressed = false;
    if (pointerInDoc) updateFromPointer(event.clientX, event.clientY, event.target);
  };

  const onPointerLeave = () => {
    pointerInDoc = false;
    pressed = false;
    tr = 0;
    setExploreHover(false);
    wake();
  };

  const onScrollOrResize = () => {
    if (!pointerInDoc || !canRun()) return;
    updateFromPointer(lastClientX, lastClientY, null, true);
  };

  const onEnvChange = () => {
    if (!canRun()) resetImmediate();
  };

  const onExploreEnter = () => setExploreHover(true);
  const onExploreLeave = () => setExploreHover(false);

  const themeObserver = new MutationObserver(syncTheme);
  themeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme', 'data-season'],
  });
  const unsubTheme = on('theme', syncTheme);
  const unsubSeason = on('season', syncTheme);

  window.addEventListener('pointermove', onPointerMove, { passive: true });
  window.addEventListener('pointerdown', onPointerDown, { passive: true });
  window.addEventListener('pointerup', onPointerUp, { passive: true });
  window.addEventListener('pointercancel', onPointerLeave, { passive: true });
  document.addEventListener('pointerleave', onPointerLeave);
  window.addEventListener('blur', onPointerLeave);
  window.addEventListener('scroll', onScrollOrResize, { passive: true });
  window.addEventListener('resize', onScrollOrResize, { passive: true });
  document.addEventListener('visibilitychange', onEnvChange);
  window.addEventListener('eytle:horror', onEnvChange);
  REDUCED_MOTION.addEventListener?.('change', onEnvChange);
  exploreEl?.addEventListener('pointerenter', onExploreEnter);
  exploreEl?.addEventListener('pointerleave', onExploreLeave);

  syncTheme();
  resetImmediate();

  return {
    syncTheme,
    destroy() {
      if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
      if (bridgeAttached && sceneCanvas) globalThis.EytleForestLens?.detach(sceneCanvas);
      themeObserver.disconnect();
      unsubTheme();
      unsubSeason();
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerLeave);
      document.removeEventListener('pointerleave', onPointerLeave);
      window.removeEventListener('blur', onPointerLeave);
      window.removeEventListener('scroll', onScrollOrResize);
      window.removeEventListener('resize', onScrollOrResize);
      document.removeEventListener('visibilitychange', onEnvChange);
      window.removeEventListener('eytle:horror', onEnvChange);
      REDUCED_MOTION.removeEventListener?.('change', onEnvChange);
      exploreEl?.removeEventListener('pointerenter', onExploreEnter);
      exploreEl?.removeEventListener('pointerleave', onExploreLeave);
    },
  };
}
