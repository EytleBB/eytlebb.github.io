/* Developing lightbox: streams the full original while revealing the preview,
   with prev/next buttons, ArrowLeft/ArrowRight keys, swipe, and neighbor prefetch. */
import { mountOverlay } from './overlay.js';
import { escapeHtml, icon, REDUCED_MOTION } from '../core/dom.js';
import { t } from '../core/i18n.js';

const prefetched = new Set();

function prefetchPreview(item) {
  const url = item?.preview || item?.src;
  if (!url || prefetched.has(url)) return;
  prefetched.add(url);
  const img = new Image();
  img.decoding = 'async';
  img.src = url;
}

async function developPhoto(item, lightbox, loading) {
  const original = lightbox.querySelector('.lightbox-original');
  const status = lightbox.querySelector('.lightbox-status');
  const statusText = lightbox.querySelector('.lightbox-status-text');
  const progressText = lightbox.querySelector('.lightbox-progress');
  if (!original || !status || !statusText || !progressText) return;

  let target = 0.025;
  let current = 0;
  let frame = 0;
  let finishing = false;
  let resolveFinish;
  const finished = new Promise(resolve => { resolveFinish = resolve; });

  const renderProgress = () => {
    if (!lightbox.isConnected || loading.controller.signal.aborted) {
      resolveFinish();
      return;
    }
    const ease = REDUCED_MOTION.matches ? 1 : (finishing ? 0.16 : 0.095);
    current += (target - current) * ease;
    if (finishing && current > 0.997) current = 1;
    lightbox.style.setProperty('--develop-progress', `${(current * 100).toFixed(3)}%`);
    if (finishing && current === 1) {
      resolveFinish();
      return;
    }
    frame = requestAnimationFrame(renderProgress);
  };
  frame = requestAnimationFrame(renderProgress);

  const setDownloadProgress = (loaded, total) => {
    const ratio = total
      ? Math.min(1, loaded / total)
      : Math.min(0.96, Math.log2(1 + loaded / 262144) / 8);
    target = 0.035 + ratio * 0.91;
    const percent = Math.max(1, Math.round(ratio * 100));
    progressText.textContent = `${percent}%`;
    status.setAttribute('aria-valuenow', String(percent));
  };

  try {
    const response = await fetch(item.src, { signal: loading.controller.signal });
    if (!response.ok) throw new Error(`image ${response.status}`);
    const headerBytes = Number(response.headers.get('content-length')) || 0;
    const total = headerBytes || item.bytes || 0;
    let blob;

    if (response.body?.getReader) {
      const reader = response.body.getReader();
      const chunks = [];
      let loaded = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        loaded += value.byteLength;
        setDownloadProgress(loaded, total);
      }
      blob = new Blob(chunks, { type: response.headers.get('content-type') || 'application/octet-stream' });
    } else {
      blob = await response.blob();
      setDownloadProgress(blob.size, total || blob.size);
    }

    loading.objectUrl = URL.createObjectURL(blob);
    original.src = loading.objectUrl;
    if (original.decode) await original.decode();
    else await new Promise((resolve, reject) => {
      original.addEventListener('load', resolve, { once: true });
      original.addEventListener('error', reject, { once: true });
    });

    target = 1;
    finishing = true;
    progressText.textContent = '100%';
    status.setAttribute('aria-valuenow', '100');
    await finished;
    if (!lightbox.isConnected || loading.controller.signal.aborted) return;
    lightbox.classList.add('is-developed');
    statusText.textContent = t('加载完成', 'Loaded', '로딩 완료');
    loading.settleTimer = window.setTimeout(() => {
      if (lightbox.isConnected && !loading.controller.signal.aborted) {
        lightbox.classList.add('is-settled');
      }
    }, 900);
  } catch (error) {
    cancelAnimationFrame(frame);
    if (error?.name === 'AbortError') return;
    if (loading.objectUrl) {
      URL.revokeObjectURL(loading.objectUrl);
      loading.objectUrl = '';
    }
    lightbox.style.setProperty('--develop-progress', '100%');
    lightbox.classList.add('is-preview-only');
    status.removeAttribute('role');
    status.removeAttribute('aria-valuenow');
    statusText.textContent = t(
      '原图加载失败，展示预览',
      'Original unavailable — showing preview',
      '원본을 불러오지 못해 미리보기를 표시합니다',
    );
    progressText.textContent = '';
  }
}

export function openLightbox(items, startIndex = 0) {
  if (!Array.isArray(items) || !items.length) return;
  let index = Math.max(0, Math.min(items.length - 1, startIndex));
  let loading = null;

  function abortCurrent() {
    if (!loading) return;
    loading.controller.abort();
    clearTimeout(loading.settleTimer);
    if (loading.objectUrl) URL.revokeObjectURL(loading.objectUrl);
    loading = null;
  }

  function step(delta) {
    const next = index + delta;
    if (next < 0 || next >= items.length) return;
    index = next;
    renderCurrent();
  }

  mountOverlay({
    extraClass: 'lightbox-ov',
    label: t('查看展览图片', 'View exhibition image', '전시 이미지 보기'),
    onClose: () => { abortCurrent(); },
    onKey: (event) => {
      if (event.key === 'ArrowLeft') { event.preventDefault(); step(-1); return true; }
      if (event.key === 'ArrowRight') { event.preventDefault(); step(1); return true; }
      return false;
    },
    inner: `
      <div class="lightbox lightbox-developing" id="lightbox-root">
        <div class="lightbox-stage">
          <button class="lightbox-nav lightbox-prev" type="button" aria-label="${escapeHtml(t('上一张', 'Previous picture', '이전 이미지'))}">${icon('chevron-left')}</button>
          <div class="lightbox-photo-slot"></div>
          <button class="lightbox-nav lightbox-next" type="button" aria-label="${escapeHtml(t('下一张', 'Next picture', '다음 이미지'))}">${icon('chevron-right')}</button>
        </div>
        <div class="lightbox-status" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
          <span class="lightbox-status-text"></span>
          <span class="lightbox-progress"></span>
        </div>
      </div>`,
  });

  const lightbox = document.getElementById('lightbox-root');
  if (!lightbox) return;
  const slot = lightbox.querySelector('.lightbox-photo-slot');
  const prevBtn = lightbox.querySelector('.lightbox-prev');
  const nextBtn = lightbox.querySelector('.lightbox-next');
  const status = lightbox.querySelector('.lightbox-status');
  const statusText = lightbox.querySelector('.lightbox-status-text');
  const progressText = lightbox.querySelector('.lightbox-progress');

  prevBtn.addEventListener('click', () => step(-1));
  nextBtn.addEventListener('click', () => step(1));

  /* Horizontal swipe on touch screens. */
  let touchStartX = 0;
  let touchStartY = 0;
  lightbox.addEventListener('touchstart', event => {
    if (event.touches.length !== 1) return;
    touchStartX = event.touches[0].clientX;
    touchStartY = event.touches[0].clientY;
  }, { passive: true });
  lightbox.addEventListener('touchend', event => {
    if (!touchStartX || event.changedTouches.length !== 1) return;
    const dx = event.changedTouches[0].clientX - touchStartX;
    const dy = event.changedTouches[0].clientY - touchStartY;
    touchStartX = 0;
    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      step(dx < 0 ? 1 : -1);
    }
  }, { passive: true });

  function renderCurrent() {
    abortCurrent();
    const item = items[index];
    const width = Math.max(1, Number(item.width) || 1);
    const height = Math.max(1, Number(item.height) || 1);

    lightbox.classList.remove('is-developed', 'is-settled', 'is-preview-only');
    lightbox.style.setProperty('--develop-progress', '0%');
    status.setAttribute('role', 'progressbar');
    status.setAttribute('aria-valuenow', '0');
    statusText.textContent = t('加载原图', 'Loading original', '원본 로딩 중');
    progressText.textContent = '0%';

    prevBtn.disabled = index <= 0;
    nextBtn.disabled = index >= items.length - 1;

    slot.innerHTML = `
      <div class="lightbox-photo" style="--photo-ratio:${width / height}">
        <div class="lightbox-unexposed" aria-hidden="true"></div>
        <img class="lightbox-preview" src="${escapeHtml(item.preview || item.src)}" alt="" />
        <img class="lightbox-original" alt="" />
        <div class="lightbox-developer-line" aria-hidden="true"></div>
      </div>`;

    prefetchPreview(items[index + 1]);
    prefetchPreview(items[index - 1]);

    loading = { controller: new AbortController(), objectUrl: '', settleTimer: 0 };
    developPhoto(item, lightbox, loading);
  }

  renderCurrent();
}
