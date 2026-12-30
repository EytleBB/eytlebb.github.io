/* Patch Log view (/patchlog): hardcover PageFlip diary with a loose-leaf kraft contents sheet
   tucked inside the front endpaper that glides out onto the left desk (or into the top-left corner
   when space is tight). First-time readers meet the closed cover; returning readers reopen at their bookmark. */
import { state, readStored, writeStored } from '../core/state.js';
import { t } from '../core/i18n.js';
import { sectionUrl } from '../core/router.js';
import { escapeHtml, motionAllowed } from '../core/dom.js';
import { loadLogDates, loadLogText } from '../data/loaders.js';
import {
  bindPages, dateParts, diaryYears, inkCount, landingPage, monthName,
  seededRandom, splitParagraphs, stamp, trunkMonths, weekdayName,
} from '../patchlog/diary-data.js';
import { GROVE, groveMarkup } from '../patchlog/grove.js?v=patchlog-20261230a';
import { PageFlip } from '../patchlog/page-flip.js?v=patchlog-20261230b';

const BOOKMARK_KEY = 'patchlog.page';
const COVER = 'cover';

const clamp01 = value => Math.max(0, Math.min(1, value));
const mix = (a, b, p) => a + (b - a) * p;
const smoothstep = p => p * p * (3 - 2 * p);

const chevron = dir => `<svg class="pl-chev" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${dir === 'up' ? 'M6 15l6-6 6 6' : 'M6 9l6 6 6-6'}"/></svg>`;

function number(value) {
  return new Intl.NumberFormat(state.lang === 'zh' ? 'zh-CN' : state.lang === 'ko' ? 'ko-KR' : 'en-US').format(value);
}

function inkLabel(count) {
  return t(`${number(count)} 字`, `${number(count)} chars`, `${number(count)}자`);
}

function readerAriaLabel() {
  return t(
    '书页阅读器，左右方向键翻页',
    'Book reader; use left and right arrow keys to turn pages',
    '책 리더, 좌우 화살표 키로 페이지 넘기기',
  );
}

function contentsLabel() {
  return t('目录', 'Contents', '목차');
}

export function renderPatchlog(stage, data = null) {
  const view = {
    pages: [],
    texts: new Map(),
    counts: new Map(),
    maxCount: 0,
    year: null,
    pageFlip: null,
    status: 'loading',
  };
  let destroyed = false;
  let loader = null;
  let frameRaf = 0;
  let ghostTimer = 0;
  let want = 0;
  let amt = 0;
  let desk = 0;
  let deskInit = false;
  let deskAnim = null;
  let prevSmall = null;
  let lastFrame = 0;
  let hoverTarget = 0;
  let cornerHover = 0;
  let cornerState = false;
  let flightCount = 0;
  let prevDeskTarget = null;
  let prevSmallDir = 0;
  let prevSmallOut = 0;
  let lastArchetype = -1;
  // Endpaper anchor matches .pv-ghost exactly (pivot 0.20, 0.85; angle -2.5deg) so handoff never twitches.
  const ENDPAPER_ANGLE = -2.5;
  const ENDPAPER_PIVOT_X = 0.2;
  const ENDPAPER_PIVOT_Y = 0.85;
  let flight = {
    archetype: 'loft',
    dur: 680,
    liftPx: 54,
    skew: 0.92,
    swayX: 16,
    swayY: 0,
    overshootX: 6,
    bank: 7,
    swayRot: 0,
    landAngle: 1.2,
    cornerOffset: 0,
    pivotEndX: 0.78,
    pivotEndY: 0.68,
    scaleLift: 0.04,
  };
  let layoutDirty = true;

  // Four distinct natural paper-glide archetypes so successive flights visibly differ.
  const FLIGHT_ARCHETYPES = ['loft', 'skim', 'swoop', 'flutter'];

  function rollFlight({ keepLandAngle = false, keepCornerOffset = false } = {}) {
    flightCount += 1;
    const entropy = typeof crypto !== 'undefined' && crypto.getRandomValues
      ? crypto.getRandomValues(new Uint32Array(2)).join('-')
      : Math.random().toString(36).slice(2);
    const rnd = seededRandom(`sheet-flight:${flightCount}:${Date.now()}:${entropy}`);
    let idx = Math.floor(rnd() * FLIGHT_ARCHETYPES.length);
    if (idx === lastArchetype) idx = (idx + 1 + Math.floor(rnd() * (FLIGHT_ARCHETYPES.length - 1))) % FLIGHT_ARCHETYPES.length;
    lastArchetype = idx;
    const archetype = FLIGHT_ARCHETYPES[idx];

    let liftPx = 56;
    let skew = 0.95;
    let swayX = 0;
    let swayY = 0;
    let overshootX = 0;
    let bank = 0;
    let swayRot = 0;
    let scaleLift = 0.03;
    let dur = 680;

    if (archetype === 'loft') {
      // Catches air and rises in a buoyant high arc before floating down softly past rest.
      dur = 690 + rnd() * 130;
      liftPx = 50 + rnd() * 38;
      skew = 0.74 + rnd() * 0.24;
      overshootX = 6 + rnd() * 10;
      bank = (rnd() < 0.5 ? 1 : -1) * (5 + rnd() * 7);
      swayX = (rnd() - 0.5) * 20;
      scaleLift = 0.042 + rnd() * 0.032;
    } else if (archetype === 'skim') {
      // Low, effortless glide just above the linen with a lazy yaw like sliding a kraft sheet.
      dur = 580 + rnd() * 120;
      liftPx = 8 + rnd() * 16;
      skew = 0.95 + rnd() * 0.35;
      overshootX = 4 + rnd() * 7;
      bank = (rnd() < 0.5 ? -1 : 1) * (3 + rnd() * 5.5);
      swayX = (rnd() - 0.5) * 14;
      scaleLift = 0.015 + rnd() * 0.018;
    } else if (archetype === 'swoop') {
      // Drops gracefully off the endpaper first, then swings back up onto its resting spot.
      dur = 700 + rnd() * 130;
      liftPx = -(28 + rnd() * 30);
      skew = 0.78 + rnd() * 0.32;
      overshootX = 5 + rnd() * 9;
      bank = -(5.5 + rnd() * 7.5);
      swayX = (rnd() - 0.5) * 22;
      scaleLift = 0.028 + rnd() * 0.026;
    } else {
      // Classic falling-leaf S-sway: gentle lift paired with a rocking left-right flutter.
      dur = 760 + rnd() * 150;
      liftPx = 22 + rnd() * 32;
      skew = 0.85 + rnd() * 0.28;
      const side = rnd() < 0.5 ? 1 : -1;
      swayX = side * (16 + rnd() * 18);
      swayY = -side * (16 + rnd() * 18);
      overshootX = 3 + rnd() * 6;
      bank = side * (3 + rnd() * 4.5);
      swayRot = side * (5 + rnd() * 6.5);
      scaleLift = 0.032 + rnd() * 0.025;
    }

    flight = {
      archetype,
      dur,
      liftPx,
      skew,
      swayX,
      swayY,
      overshootX,
      bank,
      swayRot,
      landAngle: keepLandAngle ? flight.landAngle : (rnd() - 0.5) * 5.2,
      cornerOffset: keepCornerOffset ? flight.cornerOffset : (rnd() - 0.5) * 5.0,
      pivotEndX: 0.62 + rnd() * 0.26,
      pivotEndY: 0.42 + rnd() * 0.36,
      scaleLift,
    };
  }

  function easeGlide(t) {
    // Organic paper ease: quick gentle lift-off, airy long coast, soft cushioned settle.
    return t < 0.5
      ? 4 * t * t * t
      : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }
  let cachedReaderShift = 0;
  let cachedBaseLeft = 0;
  let cachedBookTop = 0;
  let cachedHeaderBottom = 54;
  let cachedScale = 0;
  let cachedSingle = null;
  let cachedW = 0;
  let cachedH = 0;
  const lastStyle = {
    readerTf: null,
    sheetTf: null,
    sheetOp: null,
    sheetDisp: null,
    sheetPe: null,
    liftOp: null,
    scrimOp: null,
    scrimPe: null,
  };
  const cleanups = [];
  const requested = typeof data?.entry === 'string' ? data.entry : null;
  const narrow = matchMedia('(max-width: 959px), (orientation: portrait)');

  stage.innerHTML = `
    <div class="pl-room" data-status="loading">
      <svg class="pv-defs" width="0" height="0" aria-hidden="true"></svg>
      <div class="pl-desk">
        <section class="pl-reading">
          <div class="pf" id="pl-reader" tabindex="0" aria-label="${escapeHtml(readerAriaLabel())}"></div>
          <div class="pl-error-slot" hidden></div>
          <p class="visually-hidden pl-announce" aria-live="polite"></p>
        </section>
      </div>
      <aside class="pl-index pv-sheet" aria-label="${escapeHtml(contentsLabel())}">
        <div class="pv-sheet-lift" aria-hidden="true"></div>
        <header class="pl-titlecard"></header>
        <section class="pl-grove-card" aria-label="${escapeHtml(contentsLabel())}">
          <div class="pl-grove-head">
            <div class="pl-years"></div>
          </div>
          <div class="pv-fit">
            <div class="pl-grove" style="--pl-grove-ratio:${GROVE.width} / ${GROVE.height}">
              <div class="pl-grove-wait" aria-hidden="true"></div>
            </div>
          </div>
        </section>
      </aside>
      <div class="pv-scrim" aria-hidden="true"></div>
    </div>`;

  const room = stage.querySelector('.pl-room');
  const defsHost = room.querySelector('.pv-defs');
  const sheet = room.querySelector('.pv-sheet');
  const liftEl = sheet.querySelector('.pv-sheet-lift');
  const titlecard = sheet.querySelector('.pl-titlecard');
  const groveCard = sheet.querySelector('.pl-grove-card');
  const yearsEl = sheet.querySelector('.pl-years');
  const grove = sheet.querySelector('.pl-grove');
  const readerEl = room.querySelector('#pl-reader');
  const errorSlot = room.querySelector('.pl-error-slot');
  const announce = room.querySelector('.pl-announce');
  const scrim = room.querySelector('.pv-scrim');

  function syncSheetAria() {
    titlecard.inert = cornerState;
    groveCard.inert = cornerState;
    if (cornerState) {
      sheet.setAttribute('role', 'button');
      sheet.setAttribute('tabindex', '0');
      sheet.setAttribute('aria-expanded', 'false');
      sheet.setAttribute('aria-label', t('展开目录', 'Open contents', '목차 열기'));
    } else {
      sheet.removeAttribute('role');
      sheet.removeAttribute('tabindex');
      sheet.removeAttribute('aria-expanded');
      sheet.setAttribute('aria-label', contentsLabel());
    }
  }

  /* ---------- Copy ---------- */
  function renderTitle() {
    titlecard.innerHTML = `<h1 class="pl-title">${escapeHtml(t('斑驳日志', 'Patch Log', '얼룩 일지'))}</h1>`;
    syncSheetAria();
  }

  function renderGroveChrome() {
    groveCard.setAttribute('aria-label', contentsLabel());
    const years = diaryYears(view.pages);
    const index = years.indexOf(view.year);
    if (view.year === null) {
      yearsEl.innerHTML = '';
    } else if (years.length > 1) {
      yearsEl.innerHTML = `
        <button type="button" class="pl-year-step" data-year-step="-1" ${index <= 0 ? 'disabled' : ''} aria-label="${escapeHtml(t('上一年', 'Previous year', '이전 해'))}">${chevron('down')}</button>
        <span class="pl-year">${view.year}</span>
        <button type="button" class="pl-year-step" data-year-step="1" ${index >= years.length - 1 ? 'disabled' : ''} aria-label="${escapeHtml(t('下一年', 'Next year', '다음 해'))}">${chevron('up')}</button>`;
    } else {
      yearsEl.innerHTML = `<span class="pl-year">${view.year}</span>`;
    }
  }

  function ghostMarkup() {
    const clone = sheet.cloneNode(true);
    clone.removeAttribute('style');
    clone.classList.remove('is-flying', 'is-modal', 'is-corner');
    clone.classList.add('pv-ghost');
    clone.removeAttribute('role');
    clone.removeAttribute('tabindex');
    clone.removeAttribute('aria-expanded');
    clone.setAttribute('aria-hidden', 'true');
    clone.querySelectorAll('defs, button, .pv-sheet-lift').forEach(node => node.remove());
    clone.querySelectorAll('[id]').forEach(node => node.removeAttribute('id'));
    clone.querySelectorAll('[inert]').forEach(node => node.removeAttribute('inert'));
    return clone.outerHTML;
  }

  function syncGhost(immediate = false) {
    if (!view.pageFlip) return;
    clearTimeout(ghostTimer);
    if (immediate) {
      view.pageFlip.setEndpaper(ghostMarkup());
      return;
    }
    ghostTimer = setTimeout(() => {
      ghostTimer = 0;
      if (!destroyed && view.pageFlip) view.pageFlip.setEndpaper(ghostMarkup());
    }, 120);
  }

  function renderGrove() {
    if (view.year === null) return;
    const months = trunkMonths(view.year, view.pages);
    const { svg, hotspots } = groveMarkup({
      year: view.year,
      months,
      counts: view.counts,
      maxCount: view.maxCount,
      monthLabel: month => escapeHtml(monthName(month, state.lang)),
    });
    grove.innerHTML = `${svg}
      <div class="pl-hotspots">
        ${hotspots.map(spot => `
          <button type="button" class="pl-hot" data-date="${spot.date}"
            style="left:${spot.left}%;top:${spot.top}%;width:${spot.width}%;height:${spot.height}%"
            aria-label="${escapeHtml(`${stamp(spot.date)} ${weekdayName(spot.date, state.lang)} · ${inkLabel(view.counts.get(spot.date))}`)}"></button>`).join('')}
      </div>`;
    // Hoist <defs> once into .pv-defs so both the live sheet and endpaper ghost share unique SVG IDs.
    const embeddedDefs = grove.querySelector('svg defs');
    if (embeddedDefs) defsHost.replaceChildren(embeddedDefs);
    syncCurrent();
  }

  function buildChapters() {
    const missing = t(
      '这一页暂时无法读取，请稍后再翻到这里。',
      'This page could not be read. Please turn back later.',
      '이 페이지를 읽지 못했습니다. 잠시 후 다시 넘겨 주세요.',
    );
    return view.pages.map(date => {
      const text = view.texts.get(date);
      const paragraphs = typeof text === 'string' ? splitParagraphs(text) : [missing];
      return {
        date,
        title: stamp(date),
        paragraphs: paragraphs.length ? paragraphs : [''],
      };
    });
  }

  function renderCover() {
    return '<div class="pl-cover"><div class="pl-cover-art" aria-hidden="true"></div></div>';
  }

  /* ---------- State sync ---------- */
  function syncCurrent() {
    const current = view.pageFlip?.current() ?? null;
    grove.querySelectorAll('.is-current').forEach(node => node.classList.remove('is-current'));
    grove.querySelectorAll('[aria-current]').forEach(node => node.removeAttribute('aria-current'));
    if (current) {
      grove.querySelector(`[data-halo="${current}"]`)?.classList.add('is-current');
      grove.querySelector(`.pl-patch[data-date="${current}"]`)?.classList.add('is-current');
      grove.querySelector(`[data-month-label="${dateParts(current).month}"]`)?.classList.add('is-current');
      grove.querySelector(`.pl-hot[data-date="${current}"]`)?.setAttribute('aria-current', 'page');
    }
    syncGhost();
  }

  function onPageChange(_k, _total, info) {
    if (destroyed || view.status !== 'ready') return;
    const date = info?.date ?? null;
    writeStored(BOOKMARK_KEY, date ?? COVER);
    const url = sectionUrl('patchlog', location.search, date);
    history.replaceState({ ...(history.state || {}), section: 'patchlog', entry: date || undefined }, '', url);
    if (date && dateParts(date).year !== view.year) {
      view.year = dateParts(date).year;
      renderGroveChrome();
      renderGrove();
    }
    syncCurrent();
    announce.textContent = date
      ? `${stamp(date)} ${weekdayName(date, state.lang)} · ${t(`第 ${view.pages.indexOf(date) + 1} 页，共 ${view.pages.length} 页`, `page ${view.pages.indexOf(date) + 1} of ${view.pages.length}`, `${view.pages.length}쪽 중 ${view.pages.indexOf(date) + 1}쪽`)}`
      : t('日记已合上', 'The diary is closed', '일지를 덮었습니다');
  }

  function turnTo(target) {
    if (!view.pageFlip) return;
    want = 0;
    if (target === 'first') target = view.pages[0];
    else if (target === 'latest') target = view.pages[view.pages.length - 1];
    else if (target === COVER) target = null;
    view.pageFlip.goToDate(target);
  }

  const markLayoutDirty = () => { layoutDirty = true; };
  const layoutRo = new ResizeObserver(markLayoutDirty);
  layoutRo.observe(room);
  layoutRo.observe(readerEl);
  window.addEventListener('resize', markLayoutDirty, { passive: true });
  cleanups.push(() => {
    layoutRo.disconnect();
    window.removeEventListener('resize', markLayoutDirty);
  });

  function setStyle(el, prop, key, val) {
    if (lastStyle[key] !== val) {
      lastStyle[key] = val;
      el.style[prop] = val;
    }
  }

  /* ---------- Loose-leaf sheet animation loop ---------- */
  function sheetState(flip, k) {
    return { o: k ? 1 : 0, out: flip.single ? (k ? 1 : 0) : (k > 2 ? 1 : 0) };
  }

  function syncSheet(now = performance.now()) {
    if (destroyed) return;
    const flip = view.pageFlip;
    if (!flip || !flip.W) return;

    const dt = lastFrame ? Math.min(50, Math.max(0, now - lastFrame)) : 16.67;
    lastFrame = now;

    const pw = flip.W * flip.scale;
    const ph = flip.H * flip.scale;
    const w = pw * 0.86;
    const h = ph * 0.86;
    const gap = 24;
    const small = narrow.matches || flip.single || (innerWidth - 2 * pw - w - gap) < 24;

    if (layoutDirty || flip.scale !== cachedScale || flip.single !== cachedSingle) {
      const rr = readerEl.getBoundingClientRect();
      const bookW = (flip.spine + flip.W) * flip.scale;
      const bookH = flip.H * flip.scale;
      cachedBaseLeft = (rr.left + rr.width / 2 - cachedReaderShift) - bookW / 2;
      cachedBookTop = (rr.top + rr.height / 2) - bookH / 2;
      cachedHeaderBottom = document.getElementById('site-header')?.getBoundingClientRect().bottom || 54;
      cachedScale = flip.scale;
      cachedSingle = flip.single;
      layoutDirty = false;
    }

    if (w !== cachedW || h !== cachedH) {
      cachedW = w;
      cachedH = h;
      room.style.setProperty('--g-w', `${w}px`);
      room.style.setProperty('--g-h', `${h}px`);
      room.style.setProperty('--g-k', String(1 / flip.scale));
      sheet.style.width = `${w}px`;
      sheet.style.height = `${h}px`;
    }

    let { o, out } = sheetState(flip, flip.k);
    const turn = flip.turn;
    const coverTurn = Boolean(turn && Math.min(turn.fromK, turn.toK) === 0);
    let deskTarget = out;
    let deskTau = 120;

    if (turn) {
      const p = clamp01((flip.W - turn.cur[0]) / (2 * flip.W));
      const fromS = sheetState(flip, Math.min(turn.fromK, turn.toK));
      const toS = sheetState(flip, Math.max(turn.fromK, turn.toK));
      if (coverTurn && flip.single) {
        // Reveal after the hardcover passes 90° so hovering/peeking the closed cover never leaks the sheet.
        o = smoothstep(clamp01((p - 0.48) / 0.14));
        out = smoothstep(clamp01((p - 0.50) / 0.50));
      } else {
        o = coverTurn && !flip.single ? 0 : mix(fromS.o, toS.o, clamp01((p - 0.8) / 0.2));
        out = mix(fromS.out, toS.out, smoothstep(clamp01(p * 1.5)));
      }

      if (!small) {
        if (turn.mode === 'peek') {
          deskTarget = sheetState(flip, turn.fromK).out;
        } else if (turn.mode === 'drag') {
          deskTarget = mix(fromS.out, toS.out, smoothstep(clamp01((p - 0.08) / 0.84)));
          deskTau = 42;
        } else {
          const completing = turn.to[0] * turn.dir < 0;
          const destK = completing ? turn.toK : turn.fromK;
          const startOut = sheetState(flip, turn.fromK).out;
          const destOut = sheetState(flip, destK).out;
          if (destOut > startOut) {
            deskTarget = destOut;
          } else if (destOut < startOut) {
            deskTarget = p < 0.78 ? destOut : startOut;
          } else {
            deskTarget = destOut;
          }
        }
      }
    }

    if (!deskInit || prevSmall !== small) {
      desk = sheetState(flip, flip.k).out;
      deskAnim = null;
      prevDeskTarget = deskTarget;
      prevSmallOut = out;
      prevSmallDir = 0;
      deskInit = true;
      prevSmall = small;
    }

    const motion = motionAllowed();
    const isDragging = Boolean(turn && turn.mode === 'drag');
    if (!small) {
      if (prevDeskTarget !== null && Math.abs(deskTarget - prevDeskTarget) > 0.05) {
        const flyingOut = deskTarget > prevDeskTarget;
        rollFlight({ keepLandAngle: !flyingOut });
        if (motion && !isDragging) {
          deskAnim = { from: desk, to: deskTarget, t0: now, dur: flight.dur * Math.max(0.55, Math.abs(deskTarget - desk)) };
        }
      }
      prevDeskTarget = deskTarget;
    } else {
      deskAnim = null;
      const delta = out - prevSmallOut;
      if (Math.abs(delta) > 0.001) {
        const dir = delta > 0 ? 1 : -1;
        if (dir !== prevSmallDir) {
          rollFlight({ keepCornerOffset: dir < 0 });
          prevSmallDir = dir;
        }
      } else if (out <= 0.002 || out >= 0.998) {
        prevSmallDir = 0;
      }
      prevSmallOut = out;
    }

    if (!motion) {
      desk = deskTarget;
      deskAnim = null;
    } else if (!small) {
      if (isDragging) {
        deskAnim = null;
        desk += (deskTarget - desk) * (1 - Math.exp(-dt / deskTau));
        if (Math.abs(deskTarget - desk) < 0.0015) desk = deskTarget;
      } else if (deskAnim) {
        const p = clamp01((now - deskAnim.t0) / deskAnim.dur);
        desk = mix(deskAnim.from, deskAnim.to, easeGlide(p));
        if (p >= 1) {
          desk = deskAnim.to;
          deskAnim = null;
        }
      } else if (Math.abs(deskTarget - desk) > 0.0015) {
        deskAnim = { from: desk, to: deskTarget, t0: now, dur: flight.dur * Math.max(0.55, Math.abs(deskTarget - desk)) };
      } else {
        desk = deskTarget;
      }
    }

    const deskC = clamp01(desk);
    const readerShift = small || flip.single ? 0 : smoothstep(deskC) * (w + gap) / 2;
    cachedReaderShift = readerShift;
    setStyle(readerEl, 'transform', 'readerTf', readerShift ? `translateX(${readerShift}px)` : '');

    const left = cachedBaseLeft + readerShift;
    const bookLeft = left + flip.shift * flip.scale;
    const bookTop = cachedBookTop;

    const activeOut = small ? out : deskC;
    if (!small || out < 0.5) want = 0;
    const nextCorner = small && out > 0.5 && want === 0 && amt < 0.15;
    if (nextCorner !== cornerState) {
      cornerState = nextCorner;
      sheet.classList.toggle('is-corner', cornerState);
      if (cornerState) clearHover();
      else hoverTarget = 0;
      syncSheetAria();
    }

    const targetHover = cornerState ? hoverTarget : 0;
    if (!motion) {
      amt = want;
      cornerHover = targetHover;
    } else {
      amt += (want - amt) * (1 - Math.exp(-dt / 85));
      if (Math.abs(want - amt) < 0.002) amt = want;
      cornerHover += (targetHover - cornerHover) * (1 - Math.exp(-dt / 68));
      if (Math.abs(targetHover - cornerHover) < 0.002) cornerHover = targetHover;
    }

    const c = clamp01(activeOut);
    const arc = Math.sin(Math.PI * Math.pow(c, flight.skew));
    const wave = Math.sin(2 * Math.PI * c) * arc;
    let x = left + (flip.single ? flip.spine * flip.scale : 0) + pw * 0.07;
    let y = bookTop + ph * 0.07;
    let s = 1;
    let angle = 0;
    let alpha = o;
    let pivotX = w * 0.2;
    let pivotY = h * 0.85;
    let liftOpacity = 0;

    if (small) {
      const headerBottom = cachedHeaderBottom;
      const textLeft = bookLeft + (flip.single ? flip.spine + 57 : 45) * flip.scale;
      const textTop = bookTop + 53 * flip.scale;
      const cornerAngle = 18 + flight.cornerOffset - cornerHover * 2;
      const tanA = Math.tan(cornerAngle * Math.PI / 180);

      // Keep the sheet at full size (s = 1) and tuck it into the top-left corner so only its bottom-right corner peeks out.
      const clearAboveBook = bookTop >= headerBottom + 86;
      let vx;
      let vy;
      if (clearAboveBook) {
        vx = Math.min(92, Math.max(74, innerWidth * 0.2));
        vy = Math.min(bookTop - 22, headerBottom + 66);
      } else if (bookLeft >= 88) {
        vy = headerBottom + 60;
        vx = Math.min(86, Math.max(54, bookLeft - 14 - Math.max(0, vy - bookTop) * tanA));
      } else {
        vx = Math.max(50, Math.min(68, textLeft - 10));
        vy = Math.max(headerBottom + 46, Math.min(textTop - 14, headerBottom + 58));
      }
      vy = Math.max(headerBottom + 46, vy);
      vx += cornerHover * 14;
      vy += cornerHover * 11;

      const tx = vx - w;
      const ty = vy - h;

      x = mix(x, tx, c) + wave * flight.swayX * 0.4;
      y = mix(y, ty, c) - arc * (12 + Math.abs(flight.liftPx) * 0.25) + wave * flight.swayY * 0.35;
      angle = mix(ENDPAPER_ANGLE, cornerAngle, c) + flight.bank * 0.65 * arc + wave * flight.swayRot * 0.5;
      pivotX = mix(w * ENDPAPER_PIVOT_X, w, c);
      pivotY = mix(h * ENDPAPER_PIVOT_Y, h, c);
      alpha = Math.max(o, clamp01(amt * 3));

      const topSpace = headerBottom + 12;
      const big = Math.min((innerWidth - 24) / w, (innerHeight - topSpace - 24) / h, 1.25);
      x = mix(x, (innerWidth - w * big) / 2, amt);
      y = mix(y, topSpace + (innerHeight - topSpace - 24 - h * big) / 2, amt);
      s = mix(1, big, amt);
      angle *= 1 - amt;
      liftOpacity = Math.max(arc * 0.7, cornerHover * 0.55);
    } else {
      // Clamp vertical travel inside the viewport so bold arcs/swoops never clip behind the bars.
      const maxUp = Math.max(12, cachedBookTop - 8);
      const maxDown = Math.max(12, innerHeight - (y + h) - 16);
      const liftClamped = flight.liftPx >= 0
        ? Math.min(flight.liftPx, maxUp)
        : -Math.min(-flight.liftPx, maxDown);
      const driftWave = Math.sin(2 * Math.PI * c) * arc;
      const swayYClamped = Math.max(-maxDown * 0.65, Math.min(maxUp * 0.65, flight.swayY));
      // Subtle horizontal cushion past the landing spot (only outward) mimics paper momentum on linen.
      const overshootEnv = c > 0 && c < 1 ? Math.sin(Math.PI * Math.pow(c, 1.9)) * Math.sin(Math.PI * c) : 0;
      const overshoot = overshootEnv * (deskTarget >= 0.5 ? -flight.overshootX : flight.overshootX * 0.45);
      x = mix(x, left - w - gap, c) + driftWave * flight.swayX + overshoot;
      y += -arc * liftClamped + driftWave * swayYClamped;
      s = 1 + arc * flight.scaleLift;
      // Keep the endpaper anchor pivot (0.20, 0.85) exact at c = 0 to match .pv-ghost with zero handoff shift.
      angle = mix(ENDPAPER_ANGLE, flight.landAngle, c) + flight.bank * arc + driftWave * flight.swayRot;
      pivotX = mix(w * ENDPAPER_PIVOT_X, w * flight.pivotEndX, c);
      pivotY = mix(h * ENDPAPER_PIVOT_Y, h * flight.pivotEndY, c);
      liftOpacity = arc * (flight.archetype === 'skim' ? 0.45 : 1);
    }

    // Keep the sheet above .pf.is-turning (z:35) whenever it rests on the endpaper or is mid-flight,
    // so peeking/dragging page 1 never buries the sheet behind the book.
    const flying = small
      ? (!coverTurn && Boolean(turn) && out < 0.98)
        || (coverTurn && flip.single && out > 0.02 && out < 0.98)
        || (amt > 0.02 && amt < 0.98)
      : !coverTurn && deskC < 0.98 && (Boolean(turn) || deskC > 0.02);
    sheet.classList.toggle('is-flying', flying);
    sheet.classList.toggle('is-modal', small && (want > 0 || amt > 0.02));
    setStyle(sheet, 'transform', 'sheetTf', `translate(${x}px,${y}px) scale(${s}) translate(${pivotX}px,${pivotY}px) rotate(${angle}deg) translate(${-pivotX}px,${-pivotY}px)`);
    setStyle(sheet, 'opacity', 'sheetOp', String(alpha));
    setStyle(sheet, 'display', 'sheetDisp', alpha > 0.01 ? 'flex' : 'none');
    setStyle(liftEl, 'opacity', 'liftOp', liftOpacity.toFixed(3));
    setStyle(sheet, 'pointerEvents', 'sheetPe', alpha > 0.9 && !turn && (small || deskC <= 0.02 || deskC >= 0.98) ? 'auto' : 'none');
    setStyle(scrim, 'opacity', 'scrimOp', String(amt * 0.45));
    setStyle(scrim, 'pointerEvents', 'scrimPe', want ? 'auto' : 'none');
  }

  function tickSheet(now = performance.now()) {
    if (destroyed) return;
    frameRaf = requestAnimationFrame(tickSheet);
    syncSheet(now);
  }

  /* ---------- Hover highlight (no popup tooltip) ---------- */
  function setHover(button) {
    const date = button.dataset.date;
    grove.querySelectorAll('.is-hover').forEach(node => node.classList.remove('is-hover'));
    grove.querySelector(`.pl-patch[data-date="${date}"]`)?.classList.add('is-hover');
    grove.querySelector(`[data-halo="${date}"]`)?.classList.add('is-hover');
  }
  function clearHover() {
    grove.querySelectorAll('.is-hover').forEach(node => node.classList.remove('is-hover'));
  }

  /* ---------- Events ---------- */
  room.addEventListener('click', event => {
    const hot = event.target.closest('.pl-hot');
    if (hot) {
      clearHover();
      turnTo(hot.dataset.date);
      return;
    }
    const yearStep = event.target.closest('[data-year-step]');
    if (yearStep) {
      const years = diaryYears(view.pages);
      const next = years[years.indexOf(view.year) + Number(yearStep.dataset.yearStep)];
      if (next) {
        view.year = next;
        renderGroveChrome();
        renderGrove();
      }
      return;
    }
    if (cornerState && event.target.closest('.pv-sheet')) {
      clearHover();
      hoverTarget = 0;
      want = 1;
      return;
    }
    if (event.target === scrim) {
      want = 0;
    }
  });
  sheet.addEventListener('pointerenter', event => {
    if (cornerState && event.pointerType !== 'touch') hoverTarget = 1;
  });
  sheet.addEventListener('pointerleave', () => {
    hoverTarget = 0;
  });
  sheet.addEventListener('focus', () => {
    if (cornerState) hoverTarget = 1;
  });
  sheet.addEventListener('blur', () => {
    hoverTarget = 0;
  });
  sheet.addEventListener('keydown', event => {
    if (cornerState && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault();
      clearHover();
      hoverTarget = 0;
      want = 1;
    }
  });
  grove.addEventListener('pointerover', event => {
    const hot = event.target.closest('.pl-hot');
    if (hot && event.pointerType !== 'touch') setHover(hot);
  });
  grove.addEventListener('pointerout', event => {
    if (event.target.closest('.pl-hot')) clearHover();
  });
  grove.addEventListener('focusin', event => {
    const hot = event.target.closest('.pl-hot');
    if (hot) setHover(hot);
  });
  grove.addEventListener('focusout', clearHover);

  const onKey = event => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.target.closest?.('input, textarea, select, [contenteditable="true"]')) return;
    if (document.getElementById('overlay-root')?.childElementCount) return;
    if (event.key === 'Escape' && want) {
      event.preventDefault();
      want = 0;
      return;
    }
    if (!view.pageFlip) return;
    if (event.key === 'ArrowRight' || event.key === 'PageDown') {
      event.preventDefault();
      want = 0;
      view.pageFlip.next();
    } else if (event.key === 'ArrowLeft' || event.key === 'PageUp') {
      event.preventDefault();
      want = 0;
      view.pageFlip.prev();
    }
  };
  document.addEventListener('keydown', onKey);
  cleanups.push(() => document.removeEventListener('keydown', onKey));

  /* ---------- Load ---------- */
  async function load() {
    loader?.abort();
    loader = new AbortController();
    const { signal } = loader;
    view.status = 'loading';
    view.texts.clear();
    view.counts.clear();
    view.maxCount = 0;
    errorSlot.hidden = true;
    errorSlot.innerHTML = '';
    room.dataset.status = 'loading';
    renderTitle();
    renderGroveChrome();
    const dates = await loadLogDates();
    if (destroyed || signal.aborted) return;
    if (!dates) { fail(); return; }
    view.pages = bindPages(dates);
    if (!view.pages.length) { fail(true); return; }

    const texts = await Promise.all(view.pages.map(date => loadLogText(date, { signal }).catch(() => null)));
    if (destroyed || signal.aborted) return;
    view.pages.forEach((date, i) => {
      view.texts.set(date, texts[i]);
      const count = inkCount(texts[i]);
      view.counts.set(date, count);
      view.maxCount = Math.max(view.maxCount, count);
    });

    const stored = readStored(BOOKMARK_KEY);
    const landing = landingPage(view.pages, { requested, bookmark: stored === COVER ? null : stored });
    view.year = dateParts(landing || view.pages[view.pages.length - 1]).year;

    // Render grove first so .pv-defs and ghostMarkup() are ready before mounting PageFlip.
    renderTitle();
    renderGroveChrome();
    renderGrove();

    const fontReadyAlready = document.fonts?.check?.('17px PatchFont') ?? true;
    view.pageFlip?.destroy();
    readerEl.innerHTML = '';
    view.pageFlip = new PageFlip(readerEl, {
      chapters: buildChapters(),
      cover: renderCover(),
      endpaper: ghostMarkup(),
      onChange: onPageChange,
      onRender: () => syncSheet(),
      keyboard: false,
      label: readerAriaLabel(),
    });
    view.pageFlip.place(landing);
    if (!fontReadyAlready && document.fonts?.ready) {
      document.fonts.ready.then(() => {
        if (destroyed || signal.aborted || !view.pageFlip) return;
        view.pageFlip.setChapters(buildChapters());
      });
    }

    view.status = 'ready';
    room.dataset.status = 'ready';
    syncCurrent();
    deskInit = false;
    layoutDirty = true;
    cachedW = 0;
    cachedH = 0;
    cachedReaderShift = 0;
    readerEl.style.transform = '';
    Object.keys(lastStyle).forEach(key => { lastStyle[key] = null; });
    lastFrame = 0;
    cancelAnimationFrame(frameRaf);
    tickSheet();

    if (landing) {
      writeStored(BOOKMARK_KEY, landing);
      history.replaceState({ ...(history.state || {}), section: 'patchlog', entry: landing }, '', sectionUrl('patchlog', location.search, landing));
    } else if (requested) {
      history.replaceState({ ...(history.state || {}), section: 'patchlog', entry: undefined }, '', sectionUrl('patchlog', location.search));
    }
  }

  function fail(empty = false) {
    view.status = 'error';
    room.dataset.status = 'error';
    cancelAnimationFrame(frameRaf);
    view.pageFlip?.destroy();
    view.pageFlip = null;
    sheet.style.display = 'none';
    scrim.style.opacity = '0';
    scrim.style.pointerEvents = 'none';
    readerEl.style.transform = '';
    readerEl.dataset.state = 'cover';
    readerEl.innerHTML = `<div class="pf-book is-static"><div class="pf-page right is-cover">${renderCover()}</div></div>`;
    errorSlot.hidden = false;
    errorSlot.innerHTML = `
      <div class="pl-grove-error">
        <p>${escapeHtml(empty
          ? t('日记本还是空的。', 'The diary is still empty.', '일지가 아직 비어 있습니다.')
          : t('目录暂时无法读取。', 'The contents could not be loaded.', '목차를 불러오지 못했습니다.'))}</p>
        ${empty ? '' : `<button type="button" class="pl-chip" data-retry>${escapeHtml(t('重试', 'Retry', '다시 시도'))}</button>`}
      </div>`;
    errorSlot.querySelector('[data-retry]')?.addEventListener('click', () => load());
  }

  load();

  return {
    updateLang() {
      renderTitle();
      renderGroveChrome();
      renderGrove();
      if (view.pageFlip) {
        view.pageFlip.setLabel(readerAriaLabel());
        if ([...view.texts.values()].some(text => typeof text !== 'string')) {
          view.pageFlip.setChapters(buildChapters());
        }
        syncGhost(true);
      }
    },
    destroy() {
      destroyed = true;
      cancelAnimationFrame(frameRaf);
      clearTimeout(ghostTimer);
      loader?.abort();
      view.pageFlip?.destroy();
      view.pageFlip = null;
      cleanups.forEach(fn => fn());
    },
  };
}
