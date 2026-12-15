/* Exhibition view (/gallery): original routing behavior.
   WebGL2 + pointer/touch-capable browsers navigate to the 3D museum (/museum);
   unsupported browsers keep the masonry exhibition grid + developing lightbox. */
import { loadGallery } from '../data/loaders.js';
import { isMuseumCapable } from '../core/capabilities.js';
import { renderBanner } from '../components/banner.js';
import { openLightbox } from '../components/lightbox.js';
import { state } from '../core/state.js';
import { escapeHtml } from '../core/dom.js';
import { t, tr } from '../core/i18n.js';
import { observeReveals } from '../motion/reveal.js';

export function renderGallery(stage) {
  if (isMuseumCapable()) {
    window.location.href = '/museum';
    return { updateLang() {}, destroy() {} };
  }

  const myEpoch = state.renderEpoch;
  let destroyed = false;
  let stopReveals = null;
  let cachedItems = null;
  let loadFailed = false;

  const alive = () => !destroyed && myEpoch === state.renderEpoch;

  function draw(animate = false) {
    if (!alive()) return;
    stopReveals?.();
    const title = tr('nav.gallery');
    let bodyHtml;

    if (loadFailed) {
      bodyHtml = `<p class="placeholder-text" role="status">${escapeHtml(t('图片加载失败，请重新打开此栏目重试。', 'Pictures could not be loaded. Reopen this section to try again.', '이미지를 불러오지 못했습니다. 이 메뉴를 다시 열어 주세요.'))}</p>`;
    } else if (cachedItems === null) {
      bodyHtml = `<p class="placeholder-text" role="status">${escapeHtml(t('加载中…', 'Loading…', '로딩 중…'))}</p>`;
    } else if (!cachedItems.length) {
      bodyHtml = `<p class="placeholder-text">${escapeHtml(t('暂无图片', 'No images yet', '이미지 없음'))}</p>`;
    } else {
      const pictures = cachedItems.map((img, index) => {
        const validSize = Number.isFinite(img.width) && img.width > 0
          && Number.isFinite(img.height) && img.height > 0;
        const width = validSize ? img.width : 1;
        const height = validSize ? img.height : 1;
        const label = escapeHtml(`${t('查看展览图片', 'View exhibition picture', '전시 이미지 보기')} ${index + 1}`);
        return `<img src="${escapeHtml(img.preview || img.src)}" alt="" loading="lazy" decoding="async"
          width="${width}" height="${height}" style="--gallery-ratio:${width} / ${height}" data-idx="${index}"
          role="button" tabindex="0" aria-label="${label}" />`;
      }).join('');
      bodyHtml = `<div class="gallery-grid gallery-masonry" id="gallery-grid">${pictures}</div>`;
    }

    stage.innerHTML = `
      ${renderBanner({ title })}
      <div class="page-body gallery-body">
        <div class="container">${bodyHtml}</div>
      </div>`;

    const grid = stage.querySelector('#gallery-grid');
    if (grid && cachedItems) {
      grid.querySelectorAll('img[data-idx]').forEach(im => {
        im.addEventListener('click', () => openLightbox(cachedItems, Number(im.dataset.idx)));
        im.addEventListener('keydown', event => {
          if (event.key !== 'Enter' && event.key !== ' ') return;
          event.preventDefault();
          im.click();
        });
      });
    }
    stopReveals = animate ? observeReveals(stage) : null;
  }

  draw(true);
  loadGallery().then(items => {
    if (!alive()) return;
    if (items === null) {
      loadFailed = true;
    } else {
      cachedItems = items;
      loadFailed = false;
    }
    draw(true);
  });

  return {
    updateLang() { draw(false); },
    destroy() {
      destroyed = true;
      stopReveals?.();
    },
  };
}
