/* Continuous archive with lazy, independently retryable text and shareable focused reading. */
import { cachedLogDates, cachedLogText, loadLogDates, loadLogText } from '../data/loaders.js';
import { buildPatchlogIndex, formatDot } from '../lib/patchlog-index.js';
import { archiveMarkup, entryCount, weekday, wireArchive } from '../components/patchlog-archive.js';
import { flight } from '../components/patchlog-flight.js';
import { openReader } from '../components/reader.js';
import { sectionUrl, writeHistory } from '../core/router.js';
import { on } from '../core/state.js';
import { t, tr } from '../core/i18n.js';
import { escapeHtml, icon, motionAllowed } from '../core/dom.js';

function banner(dates) {
  const title = tr('nav.patchlog');
  return `<header class="page-banner pl-banner">
    <div class="container">
      <div class="pl-title">
        <h1>${escapeHtml(title)}</h1>
        ${title === 'Patch Log' ? '' : '<em lang="en" aria-hidden="true">Patch Log</em>'}
      </div>
      <div class="pl-range">${dates.length ? `
        <span>${escapeHtml(entryCount(dates.length))}</span>
        <time>${formatDot(dates.at(-1))}</time>${dates.length > 1 ? `<i></i><time>${formatDot(dates[0])}</time>` : ''}` : ''}</div>
      ${flight}
    </div>
  </header>`;
}

function entryMarkup(date) {
  const open = t('专注阅读', 'Focus reading', '집중해서 읽기');
  return `<article class="pl-item" data-date="${date}">
    <h2><a class="pl-heading" href="${sectionUrl('patchlog', '', date)}" data-open-log="${date}" title="${open}">
      <span class="pl-light" aria-hidden="true"></span>
      <time datetime="${date}">${formatDot(date)}</time>
      <span class="pl-weekday">${escapeHtml(weekday(date))}</span>
      <span class="pl-focus"><span>${open}</span>${icon('expand')}</span>
    </a></h2>
    <div class="pl-copy" id="entry-${date}" aria-busy="true"></div>
    <button class="pl-more" type="button" aria-controls="entry-${date}" aria-expanded="false" hidden>
      <span>${t('展开全文', 'Read more', '펼치기')}</span><span>${t('收起', 'Show less', '접기')}</span>${icon('chevron-down')}
    </button>
  </article>`;
}

function bindTimeline(stage, dates, months, expanded) {
  const controller = new AbortController();
  const { signal } = controller;
  const items = [...stage.querySelectorAll('.pl-item')];
  const byDate = new Map(items.map(node => [node.dataset.date, node]));
  const archive = stage.querySelector('.pl-archive');
  const track = stage.querySelector('.pl-timeline');
  const spark = track.querySelector('.pl-spark');
  const highlight = wireArchive(archive, months, jump);
  let current;
  let frame = 0;
  let pin = null;
  let pinnedY;
  const toMeasure = new Set();

  // Loading a long entry above the destination changes its offset. Keep the requested
  // date aligned while those rows settle, until the user takes over scrolling.
  function align() {
    if (!pin) return;
    pin.scrollIntoView({ block: 'start', behavior: 'instant' });
    pinnedY = window.scrollY;
  }

  function jump(date, animate = true) {
    const item = byDate.get(date);
    if (!item) return;
    pin = item;
    item.querySelector('a').focus({ preventScroll: true });
    align();
    schedule();
    if (animate && motionAllowed()) {
      track.animate([{ opacity: .35 }, { opacity: 1 }],
        { duration: 320, easing: 'cubic-bezier(.22,1,.36,1)' });
    }
  }

  function sync() {
    frame = 0;
    if (toMeasure.size) {
      for (const body of toMeasure) if (body !== track) fit(body);
      toMeasure.clear();
      align();
    }
    // Find the last date to pass the reading line without measuring the full archive on scroll.
    const edge = document.querySelector('.site-header').offsetHeight + Math.min(160, innerHeight * .22);
    let first = 0;
    let last = items.length;
    while (first + 1 < last) {
      const mid = (first + last) >> 1;
      if (items[mid].getBoundingClientRect().top <= edge) first = mid;
      else last = mid;
    }
    const bottom = window.scrollY + innerHeight >= document.documentElement.scrollHeight - 1;
    if (pin && window.scrollY !== pinnedY) pin = null;
    const visible = pin || (bottom && window.scrollY > 0 ? items.at(-1) : items[first]);
    const dot = visible.querySelector('.pl-light').getBoundingClientRect();
    const y = dot.top + dot.height / 2 - track.getBoundingClientRect().top;
    spark.style.transform = `translateY(${y}px)`;
    if (current === visible) return;
    spark.classList.toggle('is-moving', Boolean(current && !pin && motionAllowed()));
    current?.classList.remove('is-current');
    current = visible;
    current.classList.add('is-current');
    highlight(current.dataset.date);
  }

  function schedule() {
    if (!frame) frame = requestAnimationFrame(sync);
  }

  function fit(body) {
    const button = body.nextElementSibling;
    if (expanded.has(body.parentElement.dataset.date)) {
      button.hidden = false;
      return;
    }
    const line = parseFloat(getComputedStyle(body).lineHeight);
    const fits = body.scrollHeight <= 6 * line + 1;
    button.hidden = fits;

    // Prefer a real paragraph or verse break in the preview. Measure wrapping
    // in the current font so short, heavily line-broken poems still fold.
    let cut = 0;
    if (!fits && body.firstChild) {
      const range = document.createRange();
      const top = body.getBoundingClientRect().top;
      for (const match of body.textContent.matchAll(/\S[ \t]*\r?\n/g)) {
        range.setStart(body.firstChild, match.index);
        range.setEnd(body.firstChild, match.index + 1);
        const row = Math.floor((range.getBoundingClientRect().top - top) / line) + 1;
        if (row > 6) break;
        if (row >= 3) cut = row;
      }
    }
    body.classList.toggle('is-clipped', !fits && !cut);
    body.style.maxHeight = cut ? `${cut}lh` : '';
  }

  const resize = new ResizeObserver(entries => {
    // Do not change observed heights within a ResizeObserver delivery.
    for (const { target } of entries) toMeasure.add(target);
    schedule();
  });
  resize.observe(track);

  async function fill(item) {
    const { date } = item.dataset;
    const body = item.querySelector('.pl-copy');
    const more = body.nextElementSibling;
    body.setAttribute('aria-busy', 'true');
    body.textContent = '';
    let text = cachedLogText(date);
    if (text === undefined) {
      try { text = await loadLogText(date, { signal }); }
      catch (error) { if (signal.aborted) return; throw error; }
    }
    if (signal.aborted) return;
    body.setAttribute('aria-busy', 'false');
    if (text === null) {
      body.innerHTML = `<button class="patch-action" type="button" data-retry-text>${icon('retry')}${t('重新加载正文', 'Reload entry', '본문 다시 불러오기')}</button>`;
      return;
    }
    body.textContent = text || t('这篇日志没有正文', 'This entry is empty', '본문이 없습니다');
    more.setAttribute('aria-expanded', String(expanded.has(date)));
    resize.observe(body);
  }

  const stopReaderSync = on('logRead', date => {
    const item = byDate.get(date);
    if (item?.querySelector('[data-retry-text]')) fill(item);
  });

  const lazy = typeof IntersectionObserver !== 'undefined' ? new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      lazy.unobserve(entry.target);
      fill(entry.target);
    }
  }, { rootMargin: '850px 0px' }) : null;
  for (const item of items) {
    if (!lazy || cachedLogText(item.dataset.date) !== undefined) fill(item);
    else lazy.observe(item);
  }

  track.addEventListener('click', event => {
    const item = event.target.closest('.pl-item');
    if (!item) return;
    const { date } = item.dataset;
    if (event.target.closest('[data-retry-text]')) {
      item.querySelector('a').focus({ preventScroll: true });
      fill(item);
      return;
    }
    const more = event.target.closest('.pl-more');
    if (more) {
      const opening = !expanded.has(date);
      if (opening) expanded.add(date);
      else expanded.delete(date);
      more.setAttribute('aria-expanded', String(opening));
      if (opening) more.previousElementSibling.style.maxHeight = '';
      if (!opening && item.getBoundingClientRect().top < 0) jump(date, false);
      return;
    }
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    if (!event.target.closest('a') && !window.getSelection()?.isCollapsed) return;
    event.preventDefault();
    item.querySelector('a').focus({ preventScroll: true });
    openReader(date, { allDates: dates });
  }, { signal });

  window.addEventListener('scroll', schedule, { passive: true, signal });
  window.addEventListener('resize', schedule, { signal });
  sync();
  return {
    jump,
    destroy() {
      stopReaderSync();
      controller.abort();
      lazy?.disconnect();
      resize.disconnect();
      cancelAnimationFrame(frame);
    },
  };
}

export function renderPatchlog(stage, navData = null) {
  let dates = cachedLogDates() || [];
  let pending = navData?.entry;
  let timeline;
  let destroyed = false;
  let loading = true;
  let error = false;
  let missing = false;
  const expanded = new Set();

  function status() {
    const note = stage.querySelector('.pl-status');
    let message = '';
    if (error) {
      message = dates.length
        ? t('暂时无法更新，已显示上次的日志。', 'Refresh failed. Showing cached entries.', '새로고침에 실패해 이전 목록을 표시합니다.')
        : t('日志列表加载失败', 'Could not load the log list', '로그 목록을 불러오지 못했습니다');
    } else if (missing) message = t('没有找到这一天的日志。', 'No entry for that date.', '해당 날짜에 로그가 없습니다.');
    else if (!dates.length) message = loading
      ? t('加载中…', 'Loading…', '로딩 중…')
      : t('暂无日志', 'No entries yet', '아직 로그가 없습니다');
    note.hidden = !message;
    note.innerHTML = escapeHtml(message) + (error ? `<button class="patch-action" type="button">${t('重试', 'Retry', '다시 시도')}</button>` : '');
    if (error) note.querySelector('button').onclick = refresh;
  }

  function draw() {
    timeline?.destroy();
    const months = buildPatchlogIndex(dates).flatMap(({ year, months }) => months.map(m => ({ year, ...m })));
    stage.innerHTML = `${banner(dates)}
      <div class="page-body pl-body">
        <div class="container">
          <div class="pl-status" role="status" hidden></div>
          ${dates.length ? `<div class="pl-layout">
            ${archiveMarkup(months)}
            <div class="pl-timeline"><span class="pl-spark" aria-hidden="true"></span>${dates.map(entryMarkup).join('')}</div>
          </div>` : ''}
        </div>
      </div>`;
    status();
    timeline = dates.length ? bindTimeline(stage, dates, months, expanded) : null;
  }

  function restoreEntry() {
    if (pending == null) return;
    if (dates.includes(pending)) {
      timeline.jump(dates.includes(navData.logReturn) ? navData.logReturn : pending, false);
      openReader(pending, { allDates: dates, restore: true });
    } else if (loading || error) return;
    else {
      missing = true;
      writeHistory('patchlog', { replace: true });
      status();
    }
    pending = null;
  }

  async function refresh() {
    loading = true;
    error = false;
    status();
    const next = await loadLogDates({ refresh: true });
    if (destroyed) return;
    loading = false;
    error = next === null;
    if (next && (next.length !== dates.length || next.some((date, i) => dates[i] !== date))) {
      dates = next;
      draw();
    } else status();
    restoreEntry();
  }

  draw();
  restoreEntry();
  refresh();
  return {
    updateLang: draw,
    restoreOrigin(date) {
      // After a reload the browser may restore an old pixel offset on a newly measured list.
      requestAnimationFrame(() => {
        if (destroyed || !dates.includes(date)) return;
        const origin = stage.querySelector(`[data-open-log="${date}"]`);
        const bounds = origin.getBoundingClientRect();
        const top = document.querySelector('.site-header').offsetHeight + stage.querySelector('.pl-compact').offsetHeight;
        if (bounds.top < top || bounds.bottom > innerHeight) timeline.jump(date, false);
        else origin.focus({ preventScroll: true });
      });
    },
    destroy() {
      destroyed = true;
      timeline?.destroy();
    },
  };
}
