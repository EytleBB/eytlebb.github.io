/* Patch Log view (/patchlog): the "目录" grove on the left, the PageFlip book reader on the right.
   First-time readers meet the closed cover; returning readers reopen at their bookmark. */
import { state, readStored, writeStored } from '../core/state.js';
import { t } from '../core/i18n.js';
import { sectionUrl } from '../core/router.js';
import { escapeHtml } from '../core/dom.js';
import { loadLogDates, loadLogText } from '../data/loaders.js';
import {
  bindPages, dateParts, diaryYears, inkCount, landingPage, monthName,
  openingLine, splitParagraphs, stamp, trunkMonths, weekdayName,
} from '../patchlog/diary-data.js';
import { GROVE, groveMarkup } from '../patchlog/grove.js';
import { PageFlip } from '../patchlog/page-flip.js';

const BOOKMARK_KEY = 'patchlog.page';
const COVER = 'cover';

const chevron = dir => {
  const path = dir === 'right'
    ? 'M9 6l6 6-6 6'
    : dir === 'up'
      ? 'M6 15l6-6 6 6'
      : 'M6 9l6 6 6-6';
  return `<svg class="pl-chev" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${path}"/></svg>`;
};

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
  const cleanups = [];
  const requested = typeof data?.entry === 'string' ? data.entry : null;

  stage.innerHTML = `
    <div class="pl-room" data-status="loading">
      <div class="pl-desk">
        <aside class="pl-index">
          <header class="pl-titlecard"></header>
          <section class="pl-grove-card" aria-labelledby="pl-grove-title">
            <div class="pl-grove-head">
              <h2 class="pl-grove-title" id="pl-grove-title"></h2>
              <div class="pl-years"></div>
            </div>
            <div class="pl-grove" style="--pl-grove-ratio:${GROVE.width} / ${GROVE.height}">
              <div class="pl-grove-wait" aria-hidden="true"></div>
            </div>
            <div class="pl-grove-foot"></div>
          </section>
        </aside>
        <section class="pl-reading">
          <div class="pf" id="pl-reader" tabindex="0" aria-label="${escapeHtml(readerAriaLabel())}"></div>
          <p class="visually-hidden pl-announce" aria-live="polite"></p>
        </section>
      </div>
    </div>`;

  const room = stage.querySelector('.pl-room');
  const titlecard = room.querySelector('.pl-titlecard');
  const groveTitle = room.querySelector('.pl-grove-title');
  const yearsEl = room.querySelector('.pl-years');
  const grove = room.querySelector('.pl-grove');
  const groveFoot = room.querySelector('.pl-grove-foot');
  const reading = room.querySelector('.pl-reading');
  const readerEl = room.querySelector('#pl-reader');
  const announce = room.querySelector('.pl-announce');

  /* ---------- Copy ---------- */
  function renderTitle() {
    titlecard.innerHTML = `<h1 class="pl-title">${escapeHtml(t('斑驳日志', 'Patch Log', '얼룩 일지'))}</h1>`;
  }

  function renderGroveChrome() {
    groveTitle.textContent = t('目录', 'Contents', '목차');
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
    groveFoot.innerHTML = `
      <div class="pl-grove-actions">
        <button type="button" class="pl-chip" data-goto="cover">${escapeHtml(t('封面', 'Cover', '표지'))}</button>
        <button type="button" class="pl-chip" data-goto="first">${escapeHtml(t('第一页', 'First page', '첫 페이지'))}</button>
        <button type="button" class="pl-chip" data-goto="latest">${escapeHtml(t('最新一页', 'Latest', '최신'))}</button>
      </div>`;
    syncChips();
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

  function renderCover({ showOpen = true } = {}) {
    const years = diaryYears(view.pages);
    const span = !years.length
      ? ''
      : years.length === 1
        ? `${years[0]} —`
        : `${years[0]} — ${years[years.length - 1]}`;
    return `
      <div class="pl-cover">
        <div class="pl-cover-art" aria-hidden="true"></div>
        <div class="pl-label">
          <span class="pl-label-kicker"><span>PATCH</span><i class="pl-label-dot" aria-hidden="true"></i><span>LOG</span></span>
          <strong class="pl-label-title">${escapeHtml(t('斑驳日志', 'Patch Log', '얼룩 일지'))}</strong>
          <span class="pl-label-rule" aria-hidden="true"></span>
          <span class="pl-label-years">${escapeHtml(span)}</span>
        </div>
        ${showOpen ? `<button type="button" class="pl-open">${escapeHtml(t('翻开日记', 'Open the diary', '일지 펼치기'))}${chevron('right')}</button>` : ''}
      </div>`;
  }

  /* ---------- State sync ---------- */
  function syncChips() {
    const current = view.pageFlip?.current() ?? null;
    const first = view.pages[0] ?? null;
    const latest = view.pages[view.pages.length - 1] ?? null;
    groveFoot.querySelectorAll('.pl-chip[data-goto]').forEach(chip => {
      const dest = chip.dataset.goto;
      const active = (dest === COVER && current === null && view.status === 'ready')
        || (dest === 'first' && current !== null && current === first)
        || (dest === 'latest' && current !== null && current === latest);
      chip.classList.toggle('is-active', active);
      if (active) chip.setAttribute('aria-current', 'page');
      else chip.removeAttribute('aria-current');
    });
  }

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
    syncChips();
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
    if (target === 'first') target = view.pages[0];
    else if (target === 'latest') target = view.pages[view.pages.length - 1];
    else if (target === COVER) target = null;
    view.pageFlip.goToDate(target);
  }

  function bringBookIntoView() {
    const rect = reading.getBoundingClientRect();
    const header = document.getElementById('site-header')?.offsetHeight || 56;
    if (rect.top < header || rect.top > innerHeight * 0.6) {
      reading.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'start' });
    }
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
      if (matchMedia('(max-width: 959px)').matches) bringBookIntoView();
      return;
    }
    const jump = event.target.closest('[data-goto]');
    if (jump) {
      turnTo(jump.dataset.goto);
      if (matchMedia('(max-width: 959px)').matches) bringBookIntoView();
      return;
    }
    const yearStep = event.target.closest('[data-year-step]');
    if (yearStep) {
      const years = diaryYears(view.pages);
      const next = years[years.indexOf(view.year) + Number(yearStep.dataset.yearStep)];
      if (next) { view.year = next; renderGroveChrome(); renderGrove(); }
      return;
    }
    if (event.target.closest('.pl-open') && view.pageFlip?.isCover()) {
      view.pageFlip.next();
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
    if (!view.pageFlip) return;
    if (event.key === 'ArrowRight' || event.key === 'PageDown') {
      event.preventDefault();
      view.pageFlip.next();
    } else if (event.key === 'ArrowLeft' || event.key === 'PageUp') {
      event.preventDefault();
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

    const fontReadyAlready = document.fonts?.check?.('17px PatchFont') ?? true;
    view.pageFlip?.destroy();
    readerEl.innerHTML = '';
    view.pageFlip = new PageFlip(readerEl, {
      chapters: buildChapters(),
      cover: renderCover(),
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
    renderTitle();
    renderGroveChrome();
    renderGrove();
    syncCurrent();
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
    view.pageFlip?.destroy();
    view.pageFlip = null;
    grove.innerHTML = `
      <div class="pl-grove-error">
        <p>${escapeHtml(empty
          ? t('日记本还是空的。', 'The diary is still empty.', '일지가 아직 비어 있습니다.')
          : t('目录暂时无法读取。', 'The contents could not be loaded.', '목차를 불러오지 못했습니다.'))}</p>
        ${empty ? '' : `<button type="button" class="pl-chip" data-retry>${escapeHtml(t('重试', 'Retry', '다시 시도'))}</button>`}
      </div>`;
    grove.querySelector('[data-retry]')?.addEventListener('click', () => load());
    readerEl.dataset.state = 'cover';
    readerEl.innerHTML = `<div class="pf-book is-static"><div class="pf-page right is-cover">${renderCover({ showOpen: false })}</div></div>`;
  }

  load();

  return {
    updateLang() {
      renderTitle();
      renderGroveChrome();
      renderGrove();
      if (view.pageFlip) {
        view.pageFlip.setLabel(readerAriaLabel());
        view.pageFlip.setCover(renderCover());
        if ([...view.texts.values()].some(text => typeof text !== 'string')) {
          view.pageFlip.setChapters(buildChapters());
        }
      }
    },
    destroy() {
      destroyed = true;
      loader?.abort();
      view.pageFlip?.destroy();
      view.pageFlip = null;
      cleanups.forEach(fn => fn());
    },
  };
}
