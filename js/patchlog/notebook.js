/* Patch Log notebook ("正文块"): a top-bound spiral diary, one day per leaf.
   Leaves hinge on the coil and turn upward (bottom edge first). */

const END_ANGLE = 172;          // degrees a turned leaf travels above the coil
const TURN_MS = 740;
const SETTLE_MS = 380;

const ease = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

/**
 * @param {HTMLElement} host
 * @param {{
 *   pages: string[],
 *   renderLeaf: (date: string) => string,
 *   renderCover: () => string,
 *   onChange: (date: string|null) => void,
 *   motion: () => boolean,
 * }} options
 */
export function mountNotebook(host, { pages, renderLeaf, renderCover, onChange, motion }) {
  host.innerHTML = `
    <div class="pl-book-frame">
      <div class="pl-board" aria-hidden="true"></div>
      <div class="pl-edges" aria-hidden="true"><i></i><i></i><i></i></div>
      <div class="pl-sheets"></div>
      <div class="pl-coil" aria-hidden="true"></div>
    </div>`;
  const frame = host.querySelector('.pl-book-frame');
  const sheets = host.querySelector('.pl-sheets');

  let current = null;            // date on the open leaf, or null while the cover is closed
  let turn = null;               // the leaf in motion
  let queued = undefined;        // a destination requested while a leaf was turning
  let destroyed = false;
  let clickGuardUntil = 0;       // a drag must not also trigger a click

  function leafNode(date) {
    const leaf = document.createElement('article');
    leaf.className = 'pl-leaf';
    leaf.dataset.date = date;
    leaf.innerHTML = `
      <div class="pl-face pl-front">${renderLeaf(date)}<i class="pl-shade"></i><i class="pl-gloss"></i></div>
      <div class="pl-face pl-back" aria-hidden="true"><i class="pl-gloss"></i></div>`;
    return leaf;
  }

  function coverNode() {
    const leaf = document.createElement('div');
    leaf.className = 'pl-leaf pl-cover-leaf';
    leaf.innerHTML = `
      <div class="pl-face pl-front pl-cover-front">${renderCover()}<i class="pl-shade"></i><i class="pl-gloss"></i></div>
      <div class="pl-face pl-back pl-cover-back" aria-hidden="true"><i class="pl-gloss"></i></div>`;
    return leaf;
  }

  const topLeaf = () => sheets.lastElementChild;
  const coverLeaf = () => sheets.querySelector('.pl-cover-leaf');
  const pageLeaf = () => [...sheets.querySelectorAll('.pl-leaf:not(.pl-cover-leaf)')].pop() || null;

  function pose(leaf, lift) {
    if (!leaf) return;
    const angle = lift * END_ANGLE;
    const showingBack = angle >= 90;
    const front = leaf.querySelector(':scope > .pl-front');
    const back = leaf.querySelector(':scope > .pl-back');
    leaf.style.transform = lift > 0 ? `rotateX(${angle.toFixed(2)}deg)` : '';
    leaf.style.opacity = lift > 0.82 ? String(clamp(1 - (lift - 0.82) / 0.18, 0, 1)) : '';
    leaf.style.visibility = lift >= 1 ? 'hidden' : '';
    // Explicitly swap front/back at 90° because CSS mask-image can flatten preserve-3d.
    if (front) front.style.visibility = showingBack ? 'hidden' : '';
    if (back) back.style.visibility = showingBack ? 'visible' : 'hidden';
    const bend = Math.sin(lift * Math.PI);
    const activeGloss = (showingBack ? back : front)?.querySelector(':scope > .pl-gloss');
    if (activeGloss) {
      activeGloss.style.opacity = String((bend * 0.48).toFixed(3));
      activeGloss.style.setProperty('--pl-bend', `${((showingBack ? 1 - lift : lift) * 100).toFixed(1)}%`);
    }
  }

  function shadeUnder(leaf, lift) {
    const shade = leaf?.querySelector(':scope > .pl-front > .pl-shade');
    if (!shade) return;
    const rad = clamp(lift * END_ANGLE, 0, 180) * Math.PI / 180;
    const coverEdge = clamp(Math.cos(rad), 0, 1);
    const strength = lift <= 0 ? 0.56 : clamp(Math.cos(rad * 0.72) * 0.52, 0, 0.52);
    shade.style.opacity = String(strength.toFixed(3));
    shade.style.setProperty('--pl-shadow-edge', `${(coverEdge * 100).toFixed(1)}%`);
  }

  /** Prepare a turn. 'up' lifts the top leaf away; 'down' lays a raised leaf onto the book.
      Opening the cover is an 'up' turn whose revealed leaf already lies beneath it. */
  function prepare(direction, target) {
    let moving;
    let under;
    let keepUnder = false;
    if (direction === 'up' && current === null) {
      moving = coverLeaf();
      under = pageLeaf();
      if (!under || under.dataset.date !== target) {
        under?.remove();
        under = leafNode(target);
        moving.before(under);
      }
      keepUnder = true;
    } else if (direction === 'up') {
      moving = topLeaf();
      under = leafNode(target);
      moving.before(under);
    } else {
      under = topLeaf();
      moving = target === null ? coverNode() : leafNode(target);
      sheets.append(moving);
    }
    frame.classList.add('is-turning');
    moving.classList.add('is-moving');
    const state = {
      direction, target, moving, under, keepUnder, progress: 0, raf: 0,
      set(progress) {
        state.progress = progress;
        const lift = direction === 'up' ? progress : 1 - progress;
        pose(moving, lift);
        shadeUnder(under, lift);
      },
    };
    state.set(0);
    return state;
  }

  function commit(state) {
    const { direction, target, moving, under } = state;
    if (direction === 'up') {
      moving.remove();
    } else {
      moving.classList.remove('is-moving');
      pose(moving, 0);
      // A closed cover keeps the open page beneath it, so reopening is instant.
      if (target !== null && under) under.remove();
      if (under && target === null) shadeUnder(under, 0);
    }
    if (under) shadeUnder(under, 1);
    current = target;
    finish();
    onChange(current);
  }

  function revert(state) {
    const { direction, moving, under } = state;
    if (direction === 'up') {
      if (!state.keepUnder) under?.remove();
      else shadeUnder(under, 1);
      moving.classList.remove('is-moving');
      pose(moving, 0);
    } else {
      moving.remove();
      if (under) shadeUnder(under, 1);
    }
    finish();
  }

  function finish() {
    frame.classList.remove('is-turning');
    turn = null;
    if (queued !== undefined && !destroyed) {
      const next = queued;
      queued = undefined;
      if (next !== current) go(next);
    }
  }

  function animate(state, to, duration) {
    return new Promise(resolve => {
      const from = state.progress;
      if (!motion() || duration <= 0) {
        state.set(to);
        resolve();
        return;
      }
      const span = Math.max(120, duration * Math.abs(to - from));
      const start = performance.now();
      const step = now => {
        if (destroyed) return resolve();
        const t = clamp((now - start) / span, 0, 1);
        state.set(from + (to - from) * ease(t));
        if (t < 1) state.raf = requestAnimationFrame(step);
        else resolve();
      };
      state.raf = requestAnimationFrame(step);
    });
  }

  function directionTo(target) {
    if (target === null) return 'down';
    if (current === null) return 'up';
    return pages.indexOf(target) > pages.indexOf(current) ? 'up' : 'down';
  }

  /** Turn to a page date, or to the cover (null). */
  async function go(target) {
    if (destroyed || target === current) return;
    if (target !== null && !pages.includes(target)) return;
    if (turn) { queued = target; return; }
    turn = prepare(directionTo(target), target);
    const state = turn;
    await animate(state, 1, TURN_MS);
    if (!destroyed && turn === state) {
      if (!motion()) state.under?.classList.add('pl-fade-in');
      commit(state);
    }
  }

  /** Place the book without animation (first paint). */
  function place(target) {
    sheets.replaceChildren();
    const first = target ?? pages[0];
    if (first) sheets.append(leafNode(first));
    if (target === null) sheets.append(coverNode());
    current = target;
  }

  /* Dragging the bottom grip (or top header downward, or the cover):
     upward turns forward, downward turns back. */
  let drag = null;
  function onPointerDown(event) {
    if (turn || event.button > 0) return;
    const grip = event.target.closest('.pl-grip, .pl-page-head, .pl-cover-front');
    if (!grip || !sheets.contains(grip)) return;
    if (event.target.closest('button, a')) return;
    // Prevent native text selection across the diary while dragging a leaf.
    event.preventDefault();
    drag = {
      id: event.pointerId, y0: event.clientY, lastY: event.clientY,
      lastT: performance.now(), velocity: 0, state: null, height: frame.clientHeight,
      onlyDown: grip.classList.contains('pl-page-head'),
    };
  }
  function onPointerMove(event) {
    if (!drag || event.pointerId !== drag.id) return;
    const dy = event.clientY - drag.y0;
    const now = performance.now();
    drag.velocity = (event.clientY - drag.lastY) / Math.max(1, now - drag.lastT);
    drag.lastY = event.clientY;
    drag.lastT = now;
    if (!drag.state) {
      if (Math.abs(dy) < 8) return;
      if (drag.onlyDown && dy < 0) { drag = null; return; }
      const index = current === null ? -1 : pages.indexOf(current);
      let target;
      if (dy < 0) target = current === null ? (pageLeaf()?.dataset.date ?? pages[0]) : pages[index + 1];
      else target = current === null ? undefined : (index > 0 ? pages[index - 1] : null);
      if (target === undefined) { drag = null; return; }
      globalThis.getSelection?.()?.removeAllRanges();
      frame.setPointerCapture?.(event.pointerId);
      turn = prepare(dy < 0 ? 'up' : 'down', target);
      drag.state = turn;
    }
    event.preventDefault();
    const h = Math.max(1, drag.height);
    let progress;
    if (drag.state.direction === 'up') {
      // Keep the lifted bottom edge under the pointer: edge = h·cos(θ).
      const f = clamp(-dy / h, 0, 2);
      progress = (Math.acos(1 - f) * 180 / Math.PI) / END_ANGLE;
    } else {
      progress = dy / (h * 0.85);
    }
    drag.state.set(clamp(progress, 0, 1));
  }
  async function onPointerUp(event) {
    if (!drag || event.pointerId !== drag.id) return;
    const { state, velocity } = drag;
    drag = null;
    if (frame.hasPointerCapture?.(event.pointerId)) frame.releasePointerCapture(event.pointerId);
    if (!state) return;
    clickGuardUntil = performance.now() + 360;
    const forward = state.direction === 'up' ? -velocity : velocity;
    const complete = state.progress > 0.3 || forward > 0.42;
    await animate(state, complete ? 1 : 0, complete ? TURN_MS : SETTLE_MS);
    if (destroyed || turn !== state) return;
    if (complete) commit(state);
    else revert(state);
  }

  frame.addEventListener('pointerdown', onPointerDown);
  frame.addEventListener('pointermove', onPointerMove);
  frame.addEventListener('pointerup', onPointerUp);
  frame.addEventListener('pointercancel', onPointerUp);

  return {
    place,
    go,
    current: () => current,
    busy: () => Boolean(turn),
    justDragged: () => performance.now() < clickGuardUntil,
    /** The page lying under the closed cover (where "open" lands). */
    beneath: () => pageLeaf()?.dataset.date ?? pages[0],
    /** Re-render the visible leaf/cover text in place (language change). */
    refresh() {
      const page = pageLeaf();
      if (page) page.querySelector('.pl-front').firstElementChild?.replaceWith(...htmlNodes(renderLeaf(page.dataset.date)));
      const cover = coverLeaf();
      if (cover) cover.querySelector('.pl-front').firstElementChild?.replaceWith(...htmlNodes(renderCover()));
    },
    destroy() {
      destroyed = true;
      if (turn) cancelAnimationFrame(turn.raf);
      frame.removeEventListener('pointerdown', onPointerDown);
      frame.removeEventListener('pointermove', onPointerMove);
      frame.removeEventListener('pointerup', onPointerUp);
      frame.removeEventListener('pointercancel', onPointerUp);
    },
  };
}

function htmlNodes(markup) {
  const template = document.createElement('template');
  template.innerHTML = markup.trim();
  return [...template.content.childNodes];
}
