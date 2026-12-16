/* Home view: 100svh Firewatch screenprint cover + one compact digest page
   (latest Patch Log + message on the left, uncropped two-column scrolling gallery waterfall on the right).
   Supports in-place language updates without losing drafts or re-rolling exhibition picks. */
import { loadGallery, loadLogDates, loadLogText } from '../data/loaders.js';
import { firstLine, formatDot, weekdayIndex } from '../lib/patchlog-index.js';
import { state } from '../core/state.js';
import { t } from '../core/i18n.js';
import { sectionUrl } from '../core/router.js';
import { openReader } from '../components/reader.js';
import { escapeHtml, icon, motionAllowed, REDUCED_MOTION } from '../core/dom.js';
import { isMuseumCapable } from '../core/capabilities.js';
import { wireMessageForm } from '../components/message-form.js';
import { openLightbox } from '../components/lightbox.js';
import { mountWaterfall } from '../components/waterfall.js';
import { mountHeroLens, oppositeTheme } from '../components/hero-lens.js';
import { observeReveals } from '../motion/reveal.js';

const WEEKDAYS = Object.freeze({
  zh: ['星期一', '星期二', '星期三', '星期四', '星期五', '星期六', '星期日'],
  en: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
  ko: ['월요일', '화요일', '수요일', '목요일', '금요일', '토요일', '일요일'],
});

const RECENT_ROWS = 5;

const ARCH_EMBLEM = `
  <svg class="plaque-emblem" viewBox="0 0 42 48" fill="none" aria-hidden="true" focusable="false">
    <path d="M5 44V22a16 16 0 0 1 32 0v22M11 44V22a10 10 0 0 1 20 0v22M17 44V22a4 4 0 0 1 8 0v22M1 44h40" />
    <path class="emblem-star" d="M21 0v8M17 4h8" />
  </svg>`;

function weekdayLabel(dateStr) {
  const names = WEEKDAYS[state.lang] || WEEKDAYS.en;
  return names[weekdayIndex(dateStr)] || '';
}

function truncateTrail(text, maxUnits = 38) {
  if (!text) return '';
  let units = 0;
  let out = '';
  for (const ch of text) {
    const step = ch.charCodeAt(0) >= 0x1100 ? 2 : 1;
    if (units + step > maxUnits) return `${out.trimEnd()}…`;
    units += step;
    out += ch;
  }
  return out;
}

export function renderHome(stage, epoch) {
  const museumReady = isMuseumCapable();
  const lensTheme = oppositeTheme(document.documentElement.dataset.theme);

  stage.innerHTML = `
    <section class="hero" aria-label="This is Eytle">
      <div class="hero-frame">
        <div class="hero-inner" id="hero-inner">
          <div class="hero-topline"><i aria-hidden="true"></i><span data-h="status"></span></div>
          <h1 class="wordmark"><span>This is</span><em>Eytle<b>.</b></em></h1>
          <p class="hero-description" data-h="desc"></p>
          <button class="hero-link" id="home-explore" type="button">
            <span data-h="explore"></span>${icon('chevron-down', '', 'arrow-down')}
          </button>
        </div>
      </div>
      <div class="hero-lens" id="hero-lens" data-theme="${lensTheme}" aria-hidden="true" inert>
        <canvas class="hero-lens-scene" id="hero-lens-scene" aria-hidden="true"></canvas>
        <div class="hero-lens-scrim" aria-hidden="true"></div>
        <div class="hero-frame">
          <div class="hero-inner" id="hero-lens-inner">
            <div class="hero-topline"><i aria-hidden="true"></i><span data-h="status"></span></div>
            <div class="wordmark"><span>This is</span><em>Eytle<b>.</b></em></div>
            <p class="hero-description" data-h="desc"></p>
            <span class="hero-link" id="hero-lens-explore">
              <span data-h="explore"></span>${icon('chevron-down', '', 'arrow-down')}
            </span>
          </div>
        </div>
      </div>
    </section>

    <div class="home-body" id="home-content">
      <div class="digest">
        <div class="container digest-grid">
          <section class="digest-block digest-log" aria-labelledby="home-log-heading" data-reveal>
            <header class="block-head">
              <div class="block-title-group">
                <h2 id="home-log-heading" data-h="logTitle"></h2>
              </div>
              <a class="text-link block-link" href="/patchlog" data-nav="patchlog">
                <span id="home-log-count" data-h="allLogs"></span>${icon('arrow-right', '', 'arrow-up-right')}
              </a>
            </header>
            <div class="log-body" id="home-log-body" aria-busy="true">
              <div class="log-feature">
                <div class="skeleton" style="width:150px;height:24px"></div>
                <div class="skeleton log-skeleton-line" style="width:94%"></div>
                <div class="skeleton log-skeleton-line" style="width:68%"></div>
              </div>
              <ol class="log-trail" aria-hidden="true">
                ${'<li><div class="trail-row"><span class="skeleton" style="width:84px;height:12px"></span><span class="skeleton" style="width:60%;height:12px"></span></div></li>'.repeat(RECENT_ROWS)}
              </ol>
            </div>
          </section>

          <section class="digest-block digest-gallery" aria-labelledby="home-exhibit-heading" data-reveal>
            <header class="block-head block-head-gallery">
              <div class="block-title-group">
                <h2 id="home-exhibit-heading" data-h="exhibitTitle"></h2>
                <span class="block-meta" id="home-gallery-count"></span>
              </div>
              ${museumReady ? `
              <a class="museum-plaque" href="/museum">
                ${ARCH_EMBLEM}
                <span class="plaque-title" data-h="plaqueTitle"></span>
                <span class="plaque-cta"><span data-h="plaqueCta"></span>${icon('arrow-up-right')}</span>
              </a>` : `
              <a class="text-link block-link" href="/gallery" data-nav="gallery">
                <span data-h="viewExhibit"></span>${icon('arrow-right', '', 'arrow-up-right')}
              </a>`}
            </header>
            <div class="gallery-waterfall-stage" id="home-gal" data-state="loading" aria-busy="true">
              <div class="waterfall-columns">
                <div class="waterfall-col"><div class="waterfall-track">
                  <div class="waterfall-skeleton skeleton" style="aspect-ratio:4/3" aria-hidden="true"></div>
                  <div class="waterfall-skeleton skeleton" style="aspect-ratio:3/4" aria-hidden="true"></div>
                </div></div>
                <div class="waterfall-col"><div class="waterfall-track">
                  <div class="waterfall-skeleton skeleton" style="aspect-ratio:3/4" aria-hidden="true"></div>
                  <div class="waterfall-skeleton skeleton" style="aspect-ratio:4/3" aria-hidden="true"></div>
                </div></div>
              </div>
            </div>
          </section>

          <section class="digest-block digest-msg" aria-labelledby="home-msg-heading" data-reveal>
            <header class="block-head">
              <h2 id="home-msg-heading" data-h="msgTitle"></h2>
            </header>
            <div class="message-form">
              <label class="visually-hidden" for="msg-text" data-h="msgTitle"></label>
              <div class="stationery-wrap">
                <textarea id="msg-text" class="msg-text" maxlength="100" aria-describedby="msg-count msg-hint"></textarea>
              </div>
              <input type="text" id="msg-hp" class="hp-field" tabindex="-1" autocomplete="off" aria-hidden="true" />
              <div class="msg-row">
                <span class="msg-count" id="msg-count">0 / 100</span>
                <span class="msg-hint" id="msg-hint" aria-live="polite"></span>
                <button class="button button-primary msg-send" id="msg-send" type="button">
                  <span class="msg-send-label"></span>
                  ${icon('plane', 'msg-plane')}
                </button>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>`;

  const messageForm = wireMessageForm(stage);

  stage.querySelector('#home-explore')?.addEventListener('click', () => {
    document.getElementById('home-content')?.scrollIntoView({
      behavior: REDUCED_MOTION.matches ? 'instant' : 'smooth',
      block: 'start',
    });
  });

  /* Gentle Firewatch hero copy drift as the layered foreground bank rises. */
  const heroInner = stage.querySelector('#hero-inner');
  const heroLensInner = stage.querySelector('#hero-lens-inner');
  const heroEl = stage.querySelector('.hero');
  const heroLens = mountHeroLens(heroEl, {
    lensEl: stage.querySelector('#hero-lens'),
    sceneCanvas: stage.querySelector('#hero-lens-scene'),
    exploreEl: stage.querySelector('#home-explore'),
    mirrorExploreEl: stage.querySelector('#hero-lens-explore'),
  });
  let heroRaf = 0;
  const syncHeroScroll = () => {
    heroRaf = 0;
    if (!heroInner || !heroEl || !heroEl.isConnected) return;
    if (!motionAllowed()) {
      heroInner.style.transform = '';
      heroInner.style.opacity = '';
      if (heroLensInner) { heroLensInner.style.transform = ''; heroLensInner.style.opacity = ''; }
      return;
    }
    const h = Math.max(1, heroEl.offsetHeight);
    const p = Math.max(0, Math.min(1, window.scrollY / (h * 0.28)));
    const transform = `translate3d(0, ${(-p * 26).toFixed(1)}px, 0)`;
    const opacity = String((1 - Math.pow(p, 1.15)).toFixed(3));
    heroInner.style.transform = transform;
    heroInner.style.opacity = opacity;
    if (heroLensInner) {
      heroLensInner.style.transform = transform;
      heroLensInner.style.opacity = opacity;
    }
  };
  const onScroll = () => {
    if (!heroEl?.isConnected) { window.removeEventListener('scroll', onScroll); return; }
    if (!heroRaf) heroRaf = requestAnimationFrame(syncHeroScroll);
  };
  window.addEventListener('scroll', onScroll, { passive: true });

  let logState = { status: 'loading', dates: [], texts: new Map() };
  let galleryState = { status: 'loading', items: [] };
  let waterfall = null;

  function renderLogSection() {
    const body = stage.querySelector('#home-log-body');
    const countEl = stage.querySelector('#home-log-count');
    if (!body || !countEl) return;
    if (logState.status === 'loading') return;
    body.setAttribute('aria-busy', 'false');

    if (logState.status === 'error') {
      body.innerHTML = `<p class="placeholder-text" role="status">${escapeHtml(t('日志暂时无法加载，请稍后再试。', 'Entries could not be loaded. Please try again later.', '일지를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.'))}</p>`;
      return;
    }
    if (!logState.dates.length) {
      body.innerHTML = `<p class="placeholder-text">${escapeHtml(t('暂无日志', 'No entries yet', '아직 일지가 없습니다'))}</p>`;
      return;
    }

    const total = logState.dates.length;
    const latest = logState.dates[0];
    const recent = logState.dates.slice(1, 1 + RECENT_ROWS);
    const latestText = logState.texts.get(latest);

    countEl.textContent = t(`全部 ${total} 篇`, `View all (${total})`, `전체 ${total}편`);

    body.innerHTML = `
      <article class="log-feature">
        <div class="log-feature-date">
          <time class="date-log" datetime="${latest}">${formatDot(latest)}</time>
          <span class="log-weekday">${escapeHtml(weekdayLabel(latest))}</span>
        </div>
        ${latestText == null
          ? `<p class="placeholder-text log-excerpt">${escapeHtml(t('暂时无法读取摘要，可打开全文重试。', 'Preview unavailable. Open the entry to try again.', '미리보기를 불러오지 못했습니다. 전문을 열어 다시 시도해 주세요.'))}</p>`
          : `<p class="log-excerpt">${escapeHtml(latestText)}</p>`}
        <a class="text-link log-read" href="${sectionUrl('patchlog', '', latest)}" data-open-log="${latest}">
          <span>${escapeHtml(t('读全文', 'Read full entry', '전문 읽기'))}</span>${icon('chevron-right', '', 'arrow-right')}
        </a>
      </article>
      ${recent.length ? `
      <ol class="log-trail">
        ${recent.map(date => {
          const snippet = truncateTrail(firstLine(logState.texts.get(date)));
          return `<li>
            <a class="trail-row" href="${sectionUrl('patchlog', '', date)}" data-open-log="${date}">
              <time class="date-log" datetime="${date}">${formatDot(date)}</time>
              <span class="trail-text">${escapeHtml(snippet || weekdayLabel(date))}</span>
              ${icon('chevron-right', '', 'arrow-right')}
            </a>
          </li>`;
        }).join('')}
      </ol>` : ''}`;

    body.querySelectorAll('[data-open-log]').forEach(btn => {
      btn.addEventListener('click', event => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
        event.preventDefault();
        openReader(btn.dataset.openLog, { allDates: logState.dates });
      });
    });
  }

  function renderGallerySection() {
    const wall = stage.querySelector('#home-gal');
    const countEl = stage.querySelector('#home-gallery-count');
    if (!wall || !countEl) return;
    if (galleryState.status === 'loading') return;

    wall.setAttribute('aria-busy', 'false');
    if (galleryState.status === 'error') {
      countEl.textContent = '';
      waterfall?.destroy();
      waterfall = null;
      wall.dataset.state = 'note';
      wall.innerHTML = `<p class="placeholder-text waterfall-note" role="status">${escapeHtml(t('图片暂时无法加载，请稍后再试。', 'Pictures could not be loaded. Please try again later.', '이미지를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.'))}</p>`;
      return;
    }

    const total = galleryState.items.length;
    countEl.textContent = t(`共 ${total} 幅`, `${total} works`, `총 ${total}점`);
    if (!total) {
      wall.dataset.state = 'note';
      wall.innerHTML = `<p class="placeholder-text waterfall-note">${escapeHtml(t('暂无图片', 'No images yet', '이미지 없음'))}</p>`;
      return;
    }

    // Built once per visit: later language switches only refresh the count above, so the
    // loop never restarts and the shuffled arrangement stays put.
    if (waterfall) return;
    wall.dataset.state = 'ready';
    waterfall = mountWaterfall(wall, galleryState.items.map((item, index) => ({
      index,
      title: item.name ? item.name.replace(/\.[^.]+$/, '') : '',
      src: item.src,
      thumb: item.preview || item.src,
      width: item.width,
      height: item.height,
    })), {
      speeds: [22, 17],
      shuffle: true,
      label: photo => photo.title
        ? t(`查看图片 ${photo.title}`, `View picture ${photo.title}`, `이미지 ${photo.title} 보기`)
        : t(`查看图片 ${photo.index + 1}`, `View picture ${photo.index + 1}`, `이미지 ${photo.index + 1} 보기`),
      onPhotoClick: photo => openLightbox(galleryState.items, photo.index),
    });
  }

  function applyCopy() {
    const map = {
      status: t('Eytle 的个人网站', 'Eytle’s personal website', 'Eytle의 개인 웹사이트'),
      desc: t('上传一些灵感。', 'My projects, tools, logs and pictures.', '제 프로젝트, 도구, 일지와 이미지를 모아 둔 곳입니다.'),
      explore: t('查看内容', 'View content', '내용 보기'),
      allLogs: t('全部日志', 'All entries', '전체 로그'),
      logTitle: t('斑驳日志', 'Patch Log', '패치 로그'),
      exhibitTitle: t('图画展览会', 'Pictures At An Exhibition', '전람회의 그림'),
      viewExhibit: t('查看全部展览', 'View exhibition', '전체 전시 보기'),
      plaqueTitle: t('图画展览会 · 3D 展馆', '3D Hall', '3D 전시장'),
      plaqueCta: t('步入展厅', 'Enter Hall', '입장하기'),
      msgTitle: t('给 Eytle 留言', 'Message Eytle', 'Eytle에게 메시지'),
    };
    stage.querySelectorAll('[data-h]').forEach(node => {
      const key = node.dataset.h;
      if (key in map) node.textContent = map[key];
    });
    renderLogSection();
    renderGallerySection();
    messageForm.updateLang();
  }

  applyCopy();
  observeReveals(stage);

  (async () => {
    const dates = await loadLogDates();
    if (epoch !== state.renderEpoch) return;
    if (!dates) {
      logState = { status: 'error', dates: [], texts: new Map() };
      renderLogSection();
      return;
    }
    const targetDates = dates.slice(0, 1 + RECENT_ROWS);
    const texts = new Map();
    await Promise.all(targetDates.map(async date => {
      const text = await loadLogText(date).catch(() => null);
      if (text !== null) texts.set(date, text);
    }));
    if (epoch !== state.renderEpoch) return;
    logState = { status: 'ready', dates, texts };
    renderLogSection();
    const origin = history.state?.logReturn;
    if (targetDates.includes(origin) && document.activeElement === document.body) {
      stage.querySelector(`[data-open-log="${origin}"]`)?.focus({ preventScroll: true });
    }
  })();

  (async () => {
    const items = await loadGallery();
    if (epoch !== state.renderEpoch) return;
    if (!items) {
      galleryState = { status: 'error', items: [] };
      renderGallerySection();
      return;
    }
    galleryState = { status: 'ready', items };
    renderGallerySection();
  })();

  return {
    updateLang: applyCopy,
    destroy() {
      if (heroRaf) { cancelAnimationFrame(heroRaf); heroRaf = 0; }
      window.removeEventListener('scroll', onScroll);
      heroLens.destroy();
      waterfall?.destroy();
    },
  };
}
