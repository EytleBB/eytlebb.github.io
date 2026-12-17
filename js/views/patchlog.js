/* Patch Log view (/patchlog): the "目录" grove on the left, the spiral diary on the right.
   First-time readers meet the closed cover; returning readers reopen at their bookmark. */
import { state, readStored, writeStored } from '../core/state.js';
import { t } from '../core/i18n.js';
import { sectionUrl } from '../core/router.js';
import { escapeHtml, motionAllowed } from '../core/dom.js';
import { loadLogDates, loadLogText } from '../data/loaders.js';
import {
  bindPages, dateParts, diaryYears, inkCount, landingPage, monthName,
  openingLine, stamp, trunkMonths, weekdayName,
} from '../patchlog/diary-data.js';
import { GROVE, groveMarkup } from '../patchlog/grove.js';
import { mountNotebook } from '../patchlog/notebook.js';

const BOOKMARK_KEY = 'patchlog.page';
const COVER = 'cover';

const chevron = dir => `<svg class="pl-chev" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${dir === 'up' ? 'M6 15l6-6 6 6' : 'M6 9l6 6 6-6'}"/></svg>`;

function number(value) {
  return new Intl.NumberFormat(state.lang === 'zh' ? 'zh-CN' : state.lang === 'ko' ? 'ko-KR' : 'en-US').format(value);
}

function inkLabel(count) {
  return t(`${number(count)} 字`, `${number(count)} chars`, `${number(count)}자`);
}

export function renderPatchlog(stage, data = null) {
  const view = {
    pages: [],
    texts: new Map(),
    counts: new Map(),
    maxCount: 0,
    totalInk: 0,
    year: null,
    notebook: null,
    status: 'loading',
  };
  let destroyed = false;
  let loader = null;
  const cleanups = [];
  const requested = typeof data?.entry === 'string' ? data.entry : null;

  stage.innerHTML = `
    <div class="pl-room" data-status="loading">
      <div class="pl-backdrop" aria-hidden="true"></div>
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
          <div class="pl-book" data-state="cover"></div>
          <nav class="pl-turns"></nav>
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
  const bookEl = room.querySelector('.pl-book');
  const turnsEl = room.querySelector('.pl-turns');
  const announce = room.querySelector('.pl-announce');

  /* ---------- Copy ---------- */
  function renderTitle() {
    const first = view.pages[0];
    titlecard.innerHTML = `
      <p class="pl-kicker"><span>Patch Log</span><i aria-hidden="true"></i><span>${escapeHtml(t('日志', 'Diary', '일지'))}</span></p>
      <h1 class="pl-title">${escapeHtml(t('斑驳日志', 'Patch Log', '얼룩 일지'))}</h1>
      <p class="pl-epigraph">${escapeHtml(t(
        '在看似随机的一日，记录随机的内容——就像白桦原木上的斑块：有的大，有的小，有的密集，有的稀疏。',
        'Random days, random notes — like the patches on a birch log: some large, some small, some crowded, some sparse.',
        '무작위로 고른 듯한 하루에 무작위의 내용을 적는다 — 자작나무 줄기의 얼룩처럼 크기도 간격도 제각각이다.',
      ))}</p>
      ${view.pages.length ? `
      <dl class="pl-tally">
        <div><dt>${escapeHtml(t('篇', 'Entries', '편'))}</dt><dd>${number(view.pages.length)}</dd></div>
        <div><dt>${escapeHtml(t('字', 'Characters', '글자'))}</dt><dd>${number(view.totalInk)}</dd></div>
        <div><dt>${escapeHtml(t('开笔', 'Since', '시작'))}</dt><dd>${escapeHtml(stamp(first))}</dd></div>
      </dl>` : ''}`;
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
      <p class="pl-legend">
        <svg viewBox="0 0 64 12" aria-hidden="true" focusable="false"><path d="M2 6c3-2 6-2 8 0-2 2-5 2-8 0Z"/><path d="M20 6c5-3.2 11-3.2 15 0-4 3-10 3.2-15 0Z"/><path d="M42 6c7-4.4 14-4.4 20 0-6 4.2-13 4.4-20 0Z"/></svg>
        <span>${escapeHtml(t('斑块越宽，那天写得越多', 'Wider patch, longer day', '얼룩이 넓을수록 긴 하루'))}</span>
      </p>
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

  function renderLeaf(date) {
    const text = view.texts.get(date);
    const index = view.pages.indexOf(date);
    const isLast = index >= view.pages.length - 1;
    const body = typeof text === 'string'
      ? `<p class="pl-text">${escapeHtml(text)}</p>`
      : `<p class="pl-text pl-text-missing">${escapeHtml(t('这一页暂时无法读取，请稍后再翻到这里。', 'This page could not be read. Please turn back later.', '이 페이지를 읽지 못했습니다. 잠시 후 다시 넘겨 주세요.'))}</p>`;
    return `
      <div class="pl-page${isLast ? ' is-last' : ''}">
        <header class="pl-page-head">
          <time class="pl-stamp" datetime="${date}">${stamp(date)}</time>
          <span class="pl-weekday">${escapeHtml(weekdayName(date, state.lang))}</span>
          <span class="pl-folio">No.<b>${String(index + 1).padStart(2, '0')}</b></span>
        </header>
        <div class="pl-ruled" tabindex="0" aria-label="${escapeHtml(`${stamp(date)} ${t('正文', 'entry', '본문')}`)}">${body}</div>
        <footer class="pl-grip" data-grip-turn="${isLast ? -1 : 1}">
          <span class="pl-grip-hint">${chevron(isLast ? 'down' : 'up')}${isLast
            ? `${escapeHtml(t('已至末页', 'Last page', '마지막 쪽'))}<i class="pl-sep" aria-hidden="true"></i>${escapeHtml(t('向下翻回', 'pull down', '아래로'))}`
            : escapeHtml(t('向上拖起翻页', 'Lift to turn', '위로 들어 넘기기'))}</span>
          <span class="pl-ink">${escapeHtml(inkLabel(view.counts.get(date) || 0))}</span>
        </footer>
        ${isLast ? '' : `<button type="button" class="pl-curl" data-turn="1" aria-label="${escapeHtml(t('翻到下一页', 'Turn to next page', '다음 페이지로 넘기기'))}"></button>`}
      </div>`;
  }

  function renderCover() {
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
        <button type="button" class="pl-open">${escapeHtml(t('翻开日记', 'Open the diary', '일지 펼치기'))}${chevron('up')}</button>
      </div>`;
  }

  function renderTurns() {
    const current = view.notebook?.current() ?? null;
    const index = current === null ? -1 : view.pages.indexOf(current);
    const last = view.pages.length - 1;
    turnsEl.setAttribute('aria-label', t('翻页', 'Page turning', '페이지 넘기기'));
    turnsEl.innerHTML = `
      <button type="button" class="pl-turn" data-turn="-1" ${current === null ? 'disabled' : ''}>
        ${chevron('down')}<span>${escapeHtml(index === 0 ? t('合上', 'Close', '덮기') : t('上一页', 'Previous', '이전'))}</span>
      </button>
      <span class="pl-turn-folio">${current === null
        ? escapeHtml(t('封面', 'Cover', '표지'))
        : `<b>${String(index + 1).padStart(2, '0')}</b><i>/</i>${String(view.pages.length).padStart(2, '0')}`}</span>
      <button type="button" class="pl-turn" data-turn="1" ${index >= last ? 'disabled' : ''}>
        <span>${escapeHtml(current === null ? t('翻开', 'Open', '펼치기') : t('下一页', 'Next', '다음'))}</span>${chevron('up')}
      </button>`;
  }

  /* ---------- State sync ---------- */
  function syncChips() {
    const current = view.notebook?.current() ?? null;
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
    const current = view.notebook?.current() ?? null;
    bookEl.dataset.state = current === null ? 'cover' : 'open';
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

  function onPageChange(date) {
    if (destroyed) return;
    writeStored(BOOKMARK_KEY, date ?? COVER);
    const url = sectionUrl('patchlog', location.search, date);
    history.replaceState({ ...(history.state || {}), section: 'patchlog', entry: date || undefined }, '', url);
    if (date && dateParts(date).year !== view.year) {
      view.year = dateParts(date).year;
      renderGroveChrome();
      renderGrove();
    }
    syncCurrent();
    renderTurns();
    announce.textContent = date
      ? `${stamp(date)} ${weekdayName(date, state.lang)} · ${t(`第 ${view.pages.indexOf(date) + 1} 页，共 ${view.pages.length} 页`, `page ${view.pages.indexOf(date) + 1} of ${view.pages.length}`, `${view.pages.length}쪽 중 ${view.pages.indexOf(date) + 1}쪽`)}`
      : t('日记已合上', 'The diary is closed', '일지를 덮었습니다');
  }

  function turnTo(target) {
    if (!view.notebook) return;
    if (target === 'first') target = view.pages[0];
    else if (target === 'latest') target = view.pages[view.pages.length - 1];
    else if (target === COVER) target = null;
    view.notebook.go(target);
  }

  function step(delta) {
    if (!view.notebook) return;
    const current = view.notebook.current();
    const index = current === null ? -1 : view.pages.indexOf(current);
    if (delta > 0 && current === null) {
      turnTo(view.notebook.beneath());
    } else if (delta > 0) {
      if (index < view.pages.length - 1) turnTo(view.pages[index + 1]);
    } else if (index === 0) {
      turnTo(COVER);
    } else if (index > 0) {
      turnTo(view.pages[index - 1]);
    }
  }

  function bringBookIntoView() {
    const rect = reading.getBoundingClientRect();
    const header = document.getElementById('site-header')?.offsetHeight || 56;
    if (rect.top < header || rect.top > innerHeight * 0.6) {
      reading.scrollIntoView({ behavior: motionAllowed() ? 'smooth' : 'instant', block: 'start' });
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
    const turn = event.target.closest('[data-turn]');
    if (turn) { step(Number(turn.dataset.turn)); return; }
    const grip = event.target.closest('[data-grip-turn]');
    if (grip && view.notebook && !view.notebook.busy() && !view.notebook.justDragged()) {
      step(Number(grip.dataset.gripTurn));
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
    if (event.target.closest('.pl-open, .pl-cover-front') && view.notebook?.current() === null
        && !view.notebook.busy() && !view.notebook.justDragged()) {
      turnTo(view.notebook.beneath());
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
    const inBody = Boolean(event.target.closest?.('.pl-ruled'));
    if (event.key === 'ArrowRight') { event.preventDefault(); step(1); }
    else if (event.key === 'ArrowLeft') { event.preventDefault(); step(-1); }
    else if (!inBody && event.key === 'PageDown') { event.preventDefault(); step(1); }
    else if (!inBody && event.key === 'PageUp') { event.preventDefault(); step(-1); }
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
    view.totalInk = 0;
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
      view.totalInk += count;
      view.maxCount = Math.max(view.maxCount, count);
    });

    const stored = readStored(BOOKMARK_KEY);
    const landing = landingPage(view.pages, { requested, bookmark: stored === COVER ? null : stored });
    view.year = dateParts(landing || view.pages[view.pages.length - 1]).year;

    view.notebook?.destroy();
    view.notebook = mountNotebook(bookEl, {
      pages: view.pages,
      renderLeaf,
      renderCover,
      onChange: onPageChange,
      motion: motionAllowed,
    });
    view.notebook.place(landing);
    view.status = 'ready';
    room.dataset.status = 'ready';
    renderTitle();
    renderGroveChrome();
    renderGrove();
    renderTurns();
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
    grove.innerHTML = `
      <div class="pl-grove-error">
        <p>${escapeHtml(empty
          ? t('日记本还是空的。', 'The diary is still empty.', '일지가 아직 비어 있습니다.')
          : t('目录暂时无法读取。', 'The contents could not be loaded.', '목차를 불러오지 못했습니다.'))}</p>
        ${empty ? '' : `<button type="button" class="pl-chip" data-retry>${escapeHtml(t('重试', 'Retry', '다시 시도'))}</button>`}
      </div>`;
    grove.querySelector('[data-retry]')?.addEventListener('click', () => load());
    bookEl.innerHTML = `<div class="pl-book-frame"><div class="pl-board"></div><div class="pl-sheets"><div class="pl-leaf pl-cover-leaf"><div class="pl-face pl-front pl-cover-front">${renderCover()}</div></div></div><div class="pl-coil" aria-hidden="true"></div></div>`;
    bookEl.querySelector('.pl-open')?.remove();
  }

  load();

  return {
    updateLang() {
      renderTitle();
      renderGroveChrome();
      renderGrove();
      renderTurns();
      view.notebook?.refresh();
    },
    destroy() {
      destroyed = true;
      loader?.abort();
      view.notebook?.destroy();
      cleanups.forEach(fn => fn());
    },
  };
}
