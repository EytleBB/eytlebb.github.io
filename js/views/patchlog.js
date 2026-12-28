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
  openingLine, splitParagraphs, stamp, trunkMonths, weekdayName,
} from '../patchlog/diary-data.js';
import { GROVE, groveMarkup } from '../patchlog/grove.js';
import { PageFlip } from '../patchlog/page-flip.js?v=patchlog-20261228k';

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
  let want = 0;
  let amt = 0;
  let hoverTarget = 0;
  let cornerHover = 0;
  let cornerState = false;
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
        <header class="pl-titlecard"></header>
        <section class="pl-grove-card" aria-labelledby="pl-grove-title">
          <div class="pl-grove-head">
            <h2 class="pl-grove-title" id="pl-grove-title"></h2>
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
  const titlecard = sheet.querySelector('.pl-titlecard');
  const groveCard = sheet.querySelector('.pl-grove-card');
  const groveTitle = sheet.querySelector('.pl-grove-title');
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
    groveTitle.textContent = contentsLabel();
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
    clone.querySelectorAll('defs, button, .pl-tip').forEach(node => node.remove());
    clone.querySelectorAll('[id]').forEach(node => node.removeAttribute('id'));
    clone.querySelectorAll('[inert]').forEach(node => node.removeAttribute('inert'));
    return clone.outerHTML;
  }

  function syncGhost() {
    if (view.pageFlip) view.pageFlip.setEndpaper(ghostMarkup());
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
      </div>
      <div class="pl-tip" role="tooltip" hidden></div>`;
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

  /* ---------- Loose-leaf sheet animation loop ---------- */
  function sheetState(flip, k) {
    return { o: k ? 1 : 0, out: flip.single ? (k ? 1 : 0) : (k > 2 ? 1 : 0) };
  }

  function tickSheet() {
    if (destroyed) return;
    frameRaf = requestAnimationFrame(tickSheet);
    const flip = view.pageFlip;
    if (!flip || !flip.W) return;

    let { o, out } = sheetState(flip, flip.k);
    const turn = flip.turn;
    const coverTurn = Boolean(turn && Math.min(turn.fromK, turn.toK) === 0);
    if (turn) {
      const p = clamp01((flip.W - turn.cur[0]) / (2 * flip.W));
      const fromS = sheetState(flip, Math.min(turn.fromK, turn.toK));
      const toS = sheetState(flip, Math.max(turn.fromK, turn.toK));
      if (coverTurn && flip.single) {
        // Single-page cover turn: reveal the leaf as the cover peels back and fly it into the corner.
        o = smoothstep(clamp01((p - 0.04) / 0.22));
        out = smoothstep(clamp01((p - 0.08) / 0.84));
      } else {
        o = coverTurn && !flip.single ? 0 : mix(fromS.o, toS.o, clamp01((p - 0.8) / 0.2));
        out = mix(fromS.out, toS.out, smoothstep(clamp01(p * 1.5)));
      }
    }

    const pw = flip.W * flip.scale;
    const ph = flip.H * flip.scale;
    const w = pw * 0.86;
    const h = ph * 0.86;
    const gap = 18;
    const small = narrow.matches || flip.single || (innerWidth - 2 * pw - w - gap) < 24;

    readerEl.style.transform = small ? '' : `translateX(${(flip.single ? 0 : clamp01(out)) * (w + gap) / 2}px)`;
    room.classList.toggle('pv-cover-turn', coverTurn);
    room.style.setProperty('--g-w', `${w}px`);
    room.style.setProperty('--g-h', `${h}px`);
    room.style.setProperty('--g-k', String(1 / flip.scale));

    const bookRect = flip.book.getBoundingClientRect();
    const left = bookRect.left - flip.shift * flip.scale;
    sheet.style.width = `${w}px`;
    sheet.style.height = `${h}px`;

    if (!small || out < 0.5) want = 0;
    const nextCorner = small && out > 0.5 && want === 0 && amt < 0.15;
    if (nextCorner !== cornerState) {
      cornerState = nextCorner;
      sheet.classList.toggle('is-corner', cornerState);
      if (cornerState) hideTip();
      else hoverTarget = 0;
      syncSheetAria();
    }

    const targetHover = cornerState ? hoverTarget : 0;
    if (!motionAllowed()) {
      amt = want;
      cornerHover = targetHover;
    } else {
      amt += (want - amt) * 0.18;
      if (Math.abs(want - amt) < 0.002) amt = want;
      cornerHover += (targetHover - cornerHover) * 0.22;
      if (Math.abs(targetHover - cornerHover) < 0.002) cornerHover = targetHover;
    }

    const c = clamp01(out);
    const arc = Math.sin(Math.PI * c);
    let x = left + pw * 0.07;
    let y = bookRect.top + ph * 0.07;
    let s = 1;
    let angle = 0;
    let alpha = o;
    let pivotX = w * 0.2;
    let pivotY = h * 0.85;
    let shadowScale = 1;

    if (small) {
      const headerBottom = document.getElementById('site-header')?.getBoundingClientRect().bottom || 54;
      const above = bookRect.top - headerBottom;
      const beside = bookRect.left;
      const aspect = h / w;
      let cornerW;
      let leftEdge;
      let topEdge;
      let cornerAngle;

      if (beside >= 92) {
        cornerAngle = -5;
        const baseRad = Math.abs(cornerAngle) * Math.PI / 180;
        const rotFactor = Math.cos(baseRad) + aspect * Math.sin(baseRad);
        cornerW = Math.min(112, Math.max(68, (beside - 20) / rotFactor));
        leftEdge = Math.max(8, Math.min(18, (beside - cornerW * rotFactor) * 0.45));
        topEdge = headerBottom + 10;
      } else if (above >= 96) {
        cornerAngle = -5;
        const baseRad = Math.abs(cornerAngle) * Math.PI / 180;
        const rotHFactor = aspect * Math.cos(baseRad) + Math.sin(baseRad);
        cornerW = Math.min(104, Math.max(68, (above - 18) / rotHFactor));
        leftEdge = 12;
        topEdge = headerBottom + 8;
      } else {
        cornerAngle = 4;
        const baseRad = Math.abs(cornerAngle) * Math.PI / 180;
        const rotFactor = Math.cos(baseRad) + aspect * Math.sin(baseRad);
        const textLeft = bookRect.left + (flip.single ? 57 : 45) * flip.scale;
        cornerW = Math.min(76, Math.max(62, w * 0.22));
        leftEdge = Math.max(-cornerW * 0.42, Math.min(10, textLeft - 8 - cornerW * rotFactor));
        topEdge = headerBottom + 6;
      }

      const peekShift = leftEdge < 0 ? 10 : 5;
      cornerW *= 1 + cornerHover * 0.06;
      cornerAngle += cornerHover * 2.5;
      const cornerH = cornerW * aspect;
      const rad = Math.abs(cornerAngle) * Math.PI / 180;
      const rotW = cornerW * Math.cos(rad) + cornerH * Math.sin(rad);
      const rotH = cornerW * Math.sin(rad) + cornerH * Math.cos(rad);
      const tx = leftEdge + (rotW - cornerW) / 2 + cornerHover * peekShift;
      const ty = topEdge + (rotH - cornerH) / 2 + cornerHover * 3;
      const cornerS = cornerW / w;

      x = mix(x, tx, c);
      y = mix(y, ty, c) - arc * 26;
      s = mix(1, cornerS, c);
      angle = mix(-2.5, cornerAngle, c) - 4 * arc;
      pivotX = mix(w * 0.2, w * 0.5, c);
      pivotY = mix(h * 0.85, h * 0.5, c);
      alpha = Math.max(o, clamp01(amt * 3));

      const topSpace = headerBottom + 12;
      const big = Math.min((innerWidth - 24) / w, (innerHeight - topSpace - 24) / h, 1.25);
      x = mix(x, (innerWidth - w * big) / 2, amt);
      y = mix(y, topSpace + (innerHeight - topSpace - 24 - h * big) / 2, amt);
      s = mix(s, big, amt);
      angle *= 1 - amt;
      shadowScale = mix(1, 1.45, c * (1 - amt)) + cornerHover * 0.3;
    } else {
      x = mix(x, left - w - gap, out);
      y -= arc * 24;
      angle = mix(-2.5, 1.5, c) - 4 * arc;
    }

    const flying = small
      ? (Boolean(turn) && out > 0.02 && out < 0.98) || (amt > 0.02 && amt < 0.98)
      : !coverTurn && Boolean(turn) && out < 0.98;
    sheet.classList.toggle('is-flying', flying);
    sheet.classList.toggle('is-modal', small && (want > 0 || amt > 0.02));
    sheet.style.transform = `translate(${x}px,${y}px) scale(${s}) translate(${pivotX}px,${pivotY}px) rotate(${angle}deg) translate(${-pivotX}px,${-pivotY}px)`;
    sheet.style.opacity = String(alpha);
    sheet.style.display = alpha > 0.01 ? 'flex' : 'none';
    const shX = (4 + 4 * arc) * shadowScale;
    const shY = (8 + 8 * arc) * shadowScale;
    const shB = (16 + 10 * arc) * shadowScale;
    sheet.style.boxShadow = `${shX}px ${shY}px ${shB}px rgba(0,0,0,${(0.3 + cornerHover * 0.08).toFixed(2)})`;
    sheet.style.pointerEvents = alpha > 0.9 && !turn ? 'auto' : 'none';
    scrim.style.opacity = String(amt * 0.45);
    scrim.style.pointerEvents = want ? 'auto' : 'none';
  }

  /* ---------- Tooltip ---------- */
  function showTip(button) {
    const tip = grove.querySelector('.pl-tip');
    if (!tip) return;
    const date = button.dataset.date;
    grove.querySelectorAll('.is-hover').forEach(node => node.classList.remove('is-hover'));
    grove.querySelector(`.pl-patch[data-date="${date}"]`)?.classList.add('is-hover');
    grove.querySelector(`[data-halo="${date}"]`)?.classList.add('is-hover');
    tip.innerHTML = `
      <span class="pl-tip-date">${stamp(date)}</span>
      <span class="pl-tip-meta">${escapeHtml(weekdayName(date, state.lang))} · ${escapeHtml(inkLabel(view.counts.get(date) || 0))}</span>
      <span class="pl-tip-line">${escapeHtml(openingLine(view.texts.get(date), 26))}</span>`;
    tip.hidden = false;
    const box = grove.getBoundingClientRect();
    const spot = button.getBoundingClientRect();
    const tipWidth = tip.offsetWidth;
    let left = spot.left - box.left + spot.width / 2 - tipWidth / 2;
    left = Math.max(2, Math.min(box.width - tipWidth - 2, left));
    const above = spot.top - box.top - tip.offsetHeight - 8;
    tip.style.left = `${left}px`;
    tip.style.top = `${above < 0 ? spot.bottom - box.top + 8 : above}px`;
  }
  function hideTip() {
    const tip = grove.querySelector('.pl-tip');
    if (tip) tip.hidden = true;
    grove.querySelectorAll('.is-hover').forEach(node => node.classList.remove('is-hover'));
  }

  /* ---------- Events ---------- */
  room.addEventListener('click', event => {
    const hot = event.target.closest('.pl-hot');
    if (hot) {
      hideTip();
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
      hideTip();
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
      hideTip();
      hoverTarget = 0;
      want = 1;
    }
  });
  grove.addEventListener('pointerover', event => {
    const hot = event.target.closest('.pl-hot');
    if (hot && event.pointerType !== 'touch') showTip(hot);
  });
  grove.addEventListener('pointerout', event => {
    if (event.target.closest('.pl-hot')) hideTip();
  });
  grove.addEventListener('focusin', event => {
    const hot = event.target.closest('.pl-hot');
    if (hot) showTip(hot);
  });
  grove.addEventListener('focusout', hideTip);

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
        syncGhost();
      }
    },
    destroy() {
      destroyed = true;
      cancelAnimationFrame(frameRaf);
      loader?.abort();
      view.pageFlip?.destroy();
      view.pageFlip = null;
      cleanups.forEach(fn => fn());
    },
  };
}
