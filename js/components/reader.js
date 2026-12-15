/* One history entry per reading session, even when paging across months. */
import { mountOverlay } from './overlay.js';
import { getLogDates, formatDot } from '../lib/patchlog-index.js';
import { loadLogText } from '../data/loaders.js';
import { escapeHtml, icon, motionAllowed } from '../core/dom.js';
import { emit, state } from '../core/state.js';
import { sectionUrl, writeHistory } from '../core/router.js';
import { t } from '../core/i18n.js';

export async function openReader(dateStr, { allDates = [], restore = false } = {}) {
  const dates = getLogDates(allDates);
  if (!dates.includes(dateStr)) return;

  let controller = null;
  let requestId = 0;
  let closed = false;
  let copyTimer;
  let progressObserver;
  const readerFrom = restore ? history.state?.readerFrom : state.section;
  const logReturn = restore ? history.state?.logReturn : dateStr;
  if (!restore) {
    history.replaceState({ ...history.state, logReturn: dateStr }, '', location.href);
    writeHistory('patchlog', { data: { entry: dateStr, readerFrom, logReturn } });
  }
  const copyLabel = t('复制链接', 'Copy link', '링크 복사');

  mountOverlay({
    inner: `
      <div class="reader">
        <header class="r-header">
          <time class="r-date" id="r-date" datetime="${escapeHtml(dateStr)}" aria-live="polite">${escapeHtml(formatDot(dateStr))}</time>
          <span class="r-position" id="r-position" aria-label="${escapeHtml(t('篇数位置', 'Entry position', '글 순서'))}"></span>
          <button class="r-copy" type="button" title="${copyLabel}" aria-label="${copyLabel}">${icon('link')}</button>
          <span class="r-progress" aria-hidden="true"></span>
        </header>
        <div class="r-share" role="status" hidden></div>
        <div class="r-scroll" tabindex="0" role="region" aria-label="${escapeHtml(t('日志正文', 'Log content', '로그 본문'))}">
          <div class="r-status" id="r-status" role="status"></div>
          <div class="r-body" id="r-body"></div>
          <button class="patch-action r-retry" id="r-retry" type="button" hidden>${escapeHtml(t('重新加载', 'Reload', '다시 불러오기'))}</button>
        </div>
        <nav class="r-nav" aria-label="${escapeHtml(t('切换日志', 'Browse entries', '로그 탐색'))}">
          <button class="r-step" id="r-older" type="button"><span>← ${escapeHtml(t('较早一篇', 'Older entry', '이전 글'))}</span><time></time></button>
          <button class="r-step" id="r-newer" type="button"><span>${escapeHtml(t('较新一篇', 'Newer entry', '다음 글'))} →</span><time></time></button>
        </nav>
      </div>`,
    extraClass: 'reader-ov',
    label: `${t('日志', 'Patch Log', '패치 로그')} · ${formatDot(dateStr)}`,
    onKey(event) {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.target.matches('input')) return;
      if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
      event.preventDefault();
      (event.key === 'ArrowLeft' ? olderBtn : newerBtn).click();
      return true;
    },
    onClose(restoreFocus) {
      closed = true;
      controller?.abort();
      clearTimeout(copyTimer);
      progressObserver?.disconnect();
      if (!restoreFocus || !history.state?.entry) return;
      if (readerFrom) history.back();
      else {
        writeHistory('patchlog', { replace: true });
        return document.querySelector(`[data-open-log="${dateStr}"]`);
      }
    },
  });

  const overlay = document.getElementById('ov');
  const body = document.getElementById('r-body');
  const scroll = overlay?.querySelector('.r-scroll');
  const dateEl = document.getElementById('r-date');
  const posEl = document.getElementById('r-position');
  const statusEl = document.getElementById('r-status');
  const retryBtn = document.getElementById('r-retry');
  const olderBtn = document.getElementById('r-older');
  const newerBtn = document.getElementById('r-newer');
  if (!overlay || !body || !scroll || !dateEl || !posEl || !statusEl || !retryBtn || !olderBtn || !newerBtn) return;

  const closeBtn = overlay.querySelector('#ov-close');
  const copy = overlay.querySelector('.r-copy');
  const share = overlay.querySelector('.r-share');
  overlay.querySelector('.r-header').append(closeBtn);
  closeBtn.setAttribute('aria-label', closeBtn.textContent.trim());
  closeBtn.focus({ preventScroll: true });

  copy.addEventListener('click', async () => {
    const id = requestId;
    const url = new URL(sectionUrl('patchlog', '', dateEl.dateTime), location.origin).href;
    clearTimeout(copyTimer);
    try {
      await navigator.clipboard.writeText(url);
      if (closed || id !== requestId) return;
      share.textContent = t('已复制链接', 'Link copied', '링크를 복사했습니다');
      share.hidden = false;
      copyTimer = setTimeout(() => { share.hidden = true; }, 1800);
    } catch {
      if (closed || id !== requestId) return;
      const input = document.createElement('input');
      input.readOnly = true;
      input.value = url;
      input.setAttribute('aria-label', copyLabel);
      share.replaceChildren(input);
      share.hidden = false;
      input.select();
    }
  });

  const progress = overlay.querySelector('.r-progress');
  function updateProgress() {
    const distance = scroll.scrollHeight - scroll.clientHeight;
    const fraction = distance > 1 ? Math.min(1, Math.max(0, scroll.scrollTop / distance)) : 0;
    progress.style.transform = `scaleX(${fraction})`;
  }
  progressObserver = new ResizeObserver(updateProgress);
  progressObserver.observe(body);
  progressObserver.observe(scroll);
  scroll.addEventListener('scroll', updateProgress, { passive: true });

  let touch = null;
  scroll.addEventListener('touchstart', event => {
    touch = event.touches.length === 1 ? event.touches[0] : null;
  }, { passive: true });
  scroll.addEventListener('touchcancel', () => { touch = null; });
  scroll.addEventListener('touchend', event => {
    if (!touch || !window.getSelection()?.isCollapsed) return;
    const end = event.changedTouches[0];
    const dx = end.clientX - touch.clientX;
    const dy = end.clientY - touch.clientY;
    touch = null;
    if (Math.abs(dx) > Math.max(52, 1.6 * Math.abs(dy))) (dx < 0 ? newerBtn : olderBtn).click();
  });

  async function loadEntry(nextDate) {
    if (closed || !nextDate) return;
    const index = dates.indexOf(nextDate);
    if (index === -1) return;

    const contentHadFocus = scroll.contains(document.activeElement);
    controller?.abort();
    controller = new AbortController();
    const myRequest = ++requestId;

    const previous = dateEl.dateTime;
    if (previous !== nextDate) {
      writeHistory('patchlog', { replace: true, data: { entry: nextDate, readerFrom, logReturn } });
    }
    share.hidden = true;
    dateEl.textContent = formatDot(nextDate);
    dateEl.setAttribute('datetime', nextDate);
    posEl.textContent = `${dates.length - index} / ${dates.length}`;
    overlay.setAttribute('aria-label', `${t('日志', 'Patch Log', '패치 로그')} · ${formatDot(nextDate)}`);

    [[olderBtn, dates[index + 1]], [newerBtn, dates[index - 1]]].forEach(([btn, target]) => {
      btn.disabled = !target;
      btn.dataset.date = target || '';
      const timeEl = btn.querySelector('time');
      timeEl.textContent = target ? formatDot(target) : t('没有了', 'No more entries', '더 없음');
      if (target) timeEl.setAttribute('datetime', target);
      else timeEl.removeAttribute('datetime');
    });

    if (document.activeElement?.disabled || contentHadFocus) scroll.focus({ preventScroll: true });
    retryBtn.hidden = true;
    retryBtn.onclick = () => loadEntry(nextDate);
    body.textContent = '';
    body.setAttribute('aria-busy', 'true');
    statusEl.textContent = t('加载中…', 'Loading…', '로딩 중…');
    scroll.scrollTo({ top: 0, behavior: 'instant' });

    try {
      const text = await loadLogText(nextDate, { signal: controller.signal });
      if (closed || myRequest !== requestId) return;
      if (text === null) throw new Error('load failed');
      body.textContent = text;
      emit('logRead', nextDate);
      statusEl.textContent = text ? '' : t('这篇日志没有正文', 'This entry is empty', '본문이 없습니다');
      if (previous !== nextDate && motionAllowed()) {
        const offset = previous > nextDate ? -20 : 20;
        body.animate([{ opacity: 0, transform: `translateX(${offset}px)` }, { opacity: 1, transform: 'none' }],
          { duration: 270, easing: 'ease-out' });
      }
    } catch {
      if (closed || myRequest !== requestId) return;
      statusEl.textContent = t('日志加载失败，请重试。', 'Could not load this entry. Please try again.', '로그를 불러오지 못했습니다. 다시 시도해 주세요.');
      retryBtn.hidden = false;
    } finally {
      if (!closed && myRequest === requestId) {
        scroll.scrollTo({ top: 0, behavior: 'instant' });
        body.setAttribute('aria-busy', 'false');
      }
    }
  }

  olderBtn.addEventListener('click', () => loadEntry(olderBtn.dataset.date));
  newerBtn.addEventListener('click', () => loadEntry(newerBtn.dataset.date));
  await loadEntry(dateStr);
}
