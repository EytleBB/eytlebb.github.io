/* Patch Log view (/patchlog): original hierarchical archive (All years -> Months -> Calendar)
   plus modal PatchFont reader overlay (with direct entry launch support from Home). */
import { loadLogDates } from '../data/loaders.js';
import { buildPatchlogIndex, formatDate, formatDot, getLogDates } from '../lib/patchlog-index.js';
import { renderBanner } from '../components/banner.js';
import { openReader } from '../components/reader.js';
import { state } from '../core/state.js';
import { t, tr } from '../core/i18n.js';
import { escapeHtml, icon } from '../core/dom.js';
import { observeReveals } from '../motion/reveal.js';

const MONTHS = Object.freeze({
  zh: ['一月', '二月', '三月', '四月', '五月', '六月', '七月', '八月', '九月', '十月', '十一月', '十二月'],
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  ko: ['1월', '2월', '3월', '4월', '5월', '6월', '7월', '8월', '9월', '10월', '11월', '12월'],
});

const DAYS = Object.freeze({
  zh: ['一', '二', '三', '四', '五', '六', '日'],
  en: ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'],
  ko: ['월', '화', '수', '목', '금', '토', '일'],
});

let cachedDates = [];
let lastSelection = { year: null, month: null };
let lastReadLog = null;

function patchlogCount(count) {
  if (state.lang === 'zh') return `${count} 篇`;
  if (state.lang === 'ko') return `${count}개`;
  return `${count} ${count === 1 ? 'entry' : 'entries'}`;
}

function monthLabel(year, month, includeYear = false) {
  const names = MONTHS[state.lang] || MONTHS.en;
  const label = names[month] || '';
  if (state.lang === 'zh') return includeYear ? `${year}年 ${label}` : label;
  if (state.lang === 'ko') return includeYear ? `${year}년 ${label}` : label;
  return includeYear ? `${label} ${year}` : label;
}

function renderBreadcrumb() {
  const { year, month } = lastSelection;
  const allYears = escapeHtml(t('全部年份', 'All years', '전체 연도'));
  let html = year === null
    ? `<span class="patch-crumb-current">${allYears}</span>`
    : `<button class="patch-crumb" type="button" data-log-years>${allYears}</button>`;

  if (year !== null && month === null) {
    html += `<span class="patch-crumb-sep" aria-hidden="true">›</span><span class="patch-crumb-current">${year}</span>`;
  } else if (month !== null) {
    html += `<span class="patch-crumb-sep" aria-hidden="true">›</span><button class="patch-crumb" type="button" data-log-year-crumb>${year}</button>`
      + `<span class="patch-crumb-sep" aria-hidden="true">›</span><span class="patch-crumb-current">${escapeHtml(monthLabel(year, month))}</span>`;
  }
  return `<nav class="patch-breadcrumb" aria-label="${escapeHtml(t('日志层级', 'Log hierarchy', '로그 계층'))}">${html}</nav>`;
}

function buildMonthCalendar(year, month, todayStr, logDates) {
  const firstOffset = (new Date(year, month, 1).getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const nowTime = new Date();
  nowTime.setHours(0, 0, 0, 0);

  const heads = (DAYS[state.lang] || DAYS.en)
    .map(head => `<div class="cal-head">${head}</div>`)
    .join('');

  let cells = '';
  for (let i = 0; i < firstOffset; i++) cells += '<div class="cal-day cal-blank"></div>';
  for (let d = 1; d <= daysInMonth; d++) {
    const ds = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const hasLog = logDates.has(ds);
    const isToday = ds === todayStr;
    const future = new Date(year, month, d) > nowTime;
    let cls = 'cal-day';
    if (hasLog) cls += ' cal-day-entry';
    if (ds === lastReadLog) cls += ' cal-day-active';
    if (isToday) cls += ' cal-day-today';
    if (future) cls += ' cal-day-future';
    cells += hasLog
      ? `<button class="${cls}" type="button" data-date="${ds}" aria-label="${ds}"${isToday ? ' aria-current="date"' : ''}>${d}</button>`
      : `<div class="${cls}">${d}</div>`;
  }
  return `<div class="cal-month"><div class="cal-grid">${heads}${cells}</div></div>`;
}

export function renderPatchlog(stage, navData = null) {
  const myEpoch = state.renderEpoch;
  let loadError = false;
  let destroyed = false;
  let stopReveals = null;
  let pendingEntry = navData?.entry || null;

  if (pendingEntry && /^\d{4}-\d{2}-\d{2}$/.test(pendingEntry)) {
    const [y, m] = pendingEntry.split('-').map(Number);
    lastSelection = { year: y, month: m - 1 };
    lastReadLog = pendingEntry;
  }

  function alive() {
    return !destroyed && myEpoch === state.renderEpoch;
  }

  function launchReader(dateStr) {
    const opener = document.activeElement;
    openReader(dateStr, {
      allDates: cachedDates,
      onClose({ restoreFocus, readDate }) {
        if (readDate) lastReadLog = readDate;
        if (!alive() || !restoreFocus || !readDate) return null;
        if (stage.querySelector('.patch-calendar-card')) {
          const [y, m] = readDate.split('-').map(Number);
          lastSelection = { year: y, month: m - 1 };
          drawLevel();
          return opener?.matches?.('.cal-day-entry')
            ? stage.querySelector(`[data-date="${readDate}"]`)
            : stage.querySelector('[data-log-latest]');
        }
        return null;
      },
    });
  }

  function drawLevel({ loading = false, focusSelector = null, animate = false } = {}) {
    if (!alive()) return;
    stopReveals?.();

    const dates = getLogDates(cachedDates);
    const index = buildPatchlogIndex(dates);
    const selectedYear = index.find(item => item.year === lastSelection.year);
    if (lastSelection.year !== null && !selectedYear) {
      lastSelection = { year: null, month: null };
    } else if (selectedYear && lastSelection.month !== null
        && !selectedYear.months.some(item => item.month === lastSelection.month)) {
      lastSelection.month = null;
    }

    const totalCount = index.reduce((sum, item) => sum + item.count, 0);
    const latest = dates[0];
    const months = index.flatMap(item => item.months.map(m => ({ year: item.year, month: m.month })));

    let title = tr('nav.patchlog');
    let content = '';

    if (loading) {
      content = `<p class="patch-status" role="status">${escapeHtml(t('加载中…', 'Loading…', '로딩 중…'))}</p>`;
    } else if (!index.length && loadError) {
      content = `
        <div class="patch-status" role="status">
          <p>${escapeHtml(t('日志列表加载失败', 'Could not load the log list', '로그 목록을 불러오지 못했습니다'))}</p>
          <button class="patch-action" type="button" data-log-retry>${escapeHtml(t('重试', 'Retry', '다시 시도'))}</button>
        </div>`;
    } else if (!index.length) {
      content = `<p class="placeholder-text">${escapeHtml(t('暂无日志', 'No entries yet', '아직 로그가 없습니다'))}</p>`;
    } else if (lastSelection.year === null) {
      content = `
        <div class="patch-level-title">
          <span>${escapeHtml(t('年份', 'Years', '연도'))}</span>
          <span>${escapeHtml(patchlogCount(totalCount))}</span>
        </div>
        <div class="patch-index-grid">
          ${index.map(item => `
            <button class="patch-index-card" type="button" data-log-year="${item.year}">
              <span class="patch-index-copy">
                <span class="patch-index-main">${item.year}</span>
                <span class="patch-index-meta">${escapeHtml(patchlogCount(item.count))}</span>
              </span>
              <span class="patch-index-arrow">${icon('chevron-right')}</span>
            </button>`).join('')}
        </div>`;
    } else if (lastSelection.month === null) {
      title = `${selectedYear.year}`;
      content = `
        <div class="patch-level-title">
          <span>${escapeHtml(t('月份', 'Months', '월'))}</span>
          <span>${escapeHtml(patchlogCount(selectedYear.count))}</span>
        </div>
        <div class="patch-index-grid">
          ${selectedYear.months.map(item => `
            <button class="patch-index-card" type="button" data-log-month="${item.month}">
              <span class="patch-index-copy">
                <span class="patch-index-main">${escapeHtml(monthLabel(selectedYear.year, item.month))}</span>
                <span class="patch-index-meta">${escapeHtml(patchlogCount(item.dates.length))}</span>
              </span>
              <span class="patch-index-arrow">${icon('chevron-right')}</span>
            </button>`).join('')}
        </div>`;
    } else {
      const selectedMonth = selectedYear.months.find(item => item.month === lastSelection.month);
      const monthIndex = months.findIndex(item => item.year === selectedYear.year && item.month === selectedMonth.month);
      const stepButton = (offset, symbol) => {
        const target = months[monthIndex + offset];
        const label = target
          ? t(`查看 ${monthLabel(target.year, target.month, true)}`, `View ${monthLabel(target.year, target.month, true)}`, `${monthLabel(target.year, target.month, true)} 보기`)
          : offset > 0 ? t('没有更早的月份', 'No earlier month', '이전 달 없음') : t('没有更新的月份', 'No later month', '다음 달 없음');
        return `<button class="patch-month-step" type="button" data-log-step="${offset}" ${target ? '' : 'disabled'} aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}"><span aria-hidden="true">${symbol}</span></button>`;
      };
      title = monthLabel(selectedYear.year, selectedMonth.month, true);
      content = `
        <section class="patch-calendar-card" aria-label="${escapeHtml(t('月历', 'Monthly calendar', '월간 달력'))}">
          <div class="patch-calendar-bar">
            ${stepButton(1, '←')}
            <span class="patch-calendar-legend"><i aria-hidden="true"></i>${escapeHtml(patchlogCount(selectedMonth.dates.length))}</span>
            ${stepButton(-1, '→')}
          </div>
          <div class="cal-wrap">
            ${buildMonthCalendar(selectedYear.year, selectedMonth.month, formatDate(new Date()), new Set(selectedMonth.dates))}
          </div>
        </section>`;
    }

    stage.innerHTML = `
      ${renderBanner({
        title,
        subtitle: t('按年份、月份和日期查看日志。', 'Browse logs by year, month and date.', '연도, 월, 날짜별로 일지를 볼 수 있습니다.'),
      })}
      <div class="page-body patchlog-body">
        <div class="container">
          <div class="patchlog-surface${lastSelection.month !== null ? ' patchlog-surface-calendar' : ''}"${animate ? ' data-reveal' : ''}>
            <div class="patch-toolbar">
              ${renderBreadcrumb()}
              ${latest && !loading ? `<button class="patch-latest" type="button" data-log-latest>${escapeHtml(t('最新日志', 'Latest entry', '최신 로그'))} <time datetime="${latest}">${formatDot(latest)}</time><span aria-hidden="true">↗</span></button>` : ''}
            </div>
            ${loadError && index.length && !loading ? `<div class="patch-load-warning" role="status">${escapeHtml(t('更新失败，当前显示上次加载的列表。', 'Refresh failed. Showing the last loaded list.', '새로고침에 실패하여 이전 목록을 표시합니다.'))} <button class="patch-action" type="button" data-log-retry>${escapeHtml(t('重试', 'Retry', '다시 시도'))}</button></div>` : ''}
            <div class="patch-level">${content}</div>
          </div>
        </div>
      </div>`;

    stage.querySelector('[data-log-years]')?.addEventListener('click', () => {
      const y = lastSelection.year;
      lastSelection = { year: null, month: null };
      drawLevel({ focusSelector: `[data-log-year="${y}"]` });
    });
    stage.querySelector('[data-log-year-crumb]')?.addEventListener('click', () => {
      const m = lastSelection.month;
      lastSelection.month = null;
      drawLevel({ focusSelector: `[data-log-month="${m}"]` });
    });
    stage.querySelectorAll('[data-log-year]').forEach(btn => {
      btn.addEventListener('click', () => {
        lastSelection = { year: Number(btn.dataset.logYear), month: null };
        drawLevel({ focusSelector: '[data-banner-title]' });
      });
    });
    stage.querySelectorAll('[data-log-month]').forEach(btn => {
      btn.addEventListener('click', () => {
        lastSelection.month = Number(btn.dataset.logMonth);
        drawLevel({ focusSelector: '[data-banner-title]' });
      });
    });
    stage.querySelectorAll('[data-log-step]').forEach(btn => {
      btn.addEventListener('click', () => {
        const cur = months.findIndex(item => item.year === lastSelection.year && item.month === lastSelection.month);
        const target = months[cur + Number(btn.dataset.logStep)];
        if (!target) return;
        lastSelection = { ...target };
        drawLevel({ focusSelector: `[data-log-step="${btn.dataset.logStep}"]:not(:disabled)` });
      });
    });
    stage.querySelector('[data-log-latest]')?.addEventListener('click', () => launchReader(latest));
    stage.querySelector('[data-log-retry]')?.addEventListener('click', () => loadAndDraw());
    stage.querySelectorAll('.cal-day-entry').forEach(btn => {
      btn.addEventListener('click', () => launchReader(btn.dataset.date));
    });

    stopReveals = animate ? observeReveals(stage) : null;
    if (focusSelector) {
      const target = stage.querySelector(focusSelector) || stage.querySelector('[data-banner-title]');
      if (target?.matches?.('[data-banner-title]')) target.tabIndex = -1;
      target?.focus?.({ preventScroll: true });
      if (target?.matches?.('[data-banner-title]')) window.scrollTo({ top: 0, behavior: 'instant' });
      else target?.scrollIntoView?.({ block: 'nearest', behavior: 'instant' });
    }
  }

  async function loadAndDraw() {
    if (!cachedDates.length) drawLevel({ loading: true, animate: true });
    const dates = await loadLogDates({ refresh: true });
    if (!alive()) return;
    if (dates) {
      cachedDates = dates;
      loadError = false;
    } else {
      loadError = true;
    }
    drawLevel({ animate: true });
    if (pendingEntry && cachedDates.includes(pendingEntry)) {
      const target = pendingEntry;
      pendingEntry = null;
      launchReader(target);
    } else {
      pendingEntry = null;
    }
  }

  loadAndDraw();

  return {
    updateLang() { drawLevel({ animate: false }); },
    destroy() {
      destroyed = true;
      stopReveals?.();
    },
  };
}
