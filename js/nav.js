/* Eytle Nav (/nav) — UI controller for search, favorites, history, CRUD, backup and alarm/timer. */
import { SEARCH_ENGINES } from './data/nav-data.js';
import {
  STORAGE_KEYS,
  addCategory,
  clearHistory,
  cloneDefaults,
  deleteCategory,
  deleteLink,
  deriveBadge,
  exportNavPayload,
  filterLinks,
  formatHost,
  formatLunarDate,
  getSearchEngine,
  importNavPayload,
  isCampusLanUrl,
  loadNavState,
  normalizeUrl,
  recordVisit,
  renameCategory,
  sanitizeBadge,
  saveNavState,
  toggleFavorite,
  upsertLink,
} from './lib/nav-store.js';

const WEEKDAYS = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, ch => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[ch]));
}

function pad2(num) {
  return String(Math.max(0, Math.floor(num))).padStart(2, '0');
}

function formatCountdown(totalSec) {
  const sec = Math.max(0, Math.ceil(totalSec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return h > 0 ? `${h}:${pad2(m)}:${pad2(s)}` : `${pad2(m)}:${pad2(s)}`;
}

/* ---------- State ---------- */
let navState = loadNavState(window.localStorage);
let activeEngine = (() => {
  try {
    return getSearchEngine(localStorage.getItem(STORAGE_KEYS.engine)).id;
  } catch {
    return SEARCH_ENGINES[0].id;
  }
})();
let activeCategory = 'all';
let searchQuery = '';
let editMode = false;
let lanManuallyToggled = false;
let resetArmedTimer = null;
let toastTimer = null;
let pendingDeleteCatId = null;

/* Timer & Alarm state */
let alarms = loadAlarms();
let timerPresetMinutes = 25;
let timerRemainingSec = 25 * 60;
let timerEndAt = null;
let timerRunning = false;
let lastAlarmMinuteKey = '';
let audioCtx = null;

function loadAlarms() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.alarms);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(a => a && typeof a.time === 'string' && /^\d{2}:\d{2}$/.test(a.time))
      .map(a => ({
        id: String(a.id || `${a.time}-${Math.random().toString(36).slice(2, 6)}`),
        time: a.time,
        label: String(a.label || '').slice(0, 32),
        enabled: a.enabled !== false,
      }));
  } catch {
    return [];
  }
}

function saveAlarms() {
  try {
    localStorage.setItem(STORAGE_KEYS.alarms, JSON.stringify(alarms));
  } catch { /* ignore storage quota errors */ }
}

/* ---------- DOM refs ---------- */
const els = {
  themeToggle: document.getElementById('theme-toggle'),
  clockHm: document.getElementById('clock-hm'),
  clockSec: document.getElementById('clock-sec'),
  dateGregorian: document.getElementById('date-gregorian'),
  dateLunar: document.getElementById('date-lunar'),

  engineTabs: document.getElementById('engine-tabs'),
  searchForm: document.getElementById('search-form'),
  searchInput: document.getElementById('search-input'),
  searchClear: document.getElementById('search-clear'),
  searchSubmit: document.getElementById('search-submit'),
  instantMatches: document.getElementById('instant-matches'),

  favCount: document.getElementById('fav-count'),
  favList: document.getElementById('favorites-list'),
  histCount: document.getElementById('history-count'),
  histList: document.getElementById('history-list'),
  clearHistBtn: document.getElementById('clear-history-btn'),

  directory: document.querySelector('.directory'),
  catPills: document.getElementById('category-pills'),
  filterBanner: document.getElementById('filter-banner'),
  sectionsRoot: document.getElementById('sections-root'),
  addLinkBtn: document.getElementById('add-link-btn'),
  editModeBtn: document.getElementById('edit-mode-btn'),

  /* Link Modal */
  linkModal: document.getElementById('link-modal'),
  linkModalTitle: document.getElementById('link-modal-title'),
  linkForm: document.getElementById('link-form'),
  linkId: document.getElementById('link-id-input'),
  linkName: document.getElementById('link-name-input'),
  linkBadge: document.getElementById('link-badge-input'),
  linkBadgePreview: document.getElementById('link-badge-preview'),
  linkUrl: document.getElementById('link-url-input'),
  linkUrlHint: document.getElementById('link-url-hint'),
  linkCategory: document.getElementById('link-category-input'),
  linkNote: document.getElementById('link-note-input'),
  linkLan: document.getElementById('link-lan-input'),
  linkFav: document.getElementById('link-fav-input'),
  linkError: document.getElementById('link-form-error'),
  linkDeleteBtn: document.getElementById('link-delete-btn'),

  /* Manage Modal */
  manageBtn: document.getElementById('manage-btn'),
  manageModal: document.getElementById('manage-modal'),
  catAddForm: document.getElementById('cat-add-form'),
  catNameInput: document.getElementById('cat-name-input'),
  catToneInput: document.getElementById('cat-tone-input'),
  catFormError: document.getElementById('cat-form-error'),
  catManageList: document.getElementById('cat-manage-list'),
  exportFileBtn: document.getElementById('export-file-btn'),
  copyJsonBtn: document.getElementById('copy-json-btn'),
  importFileInput: document.getElementById('import-file-input'),
  importTextarea: document.getElementById('import-textarea'),
  importTextBtn: document.getElementById('import-text-btn'),
  manageStatus: document.getElementById('manage-status'),
  resetDefaultsBtn: document.getElementById('reset-defaults-btn'),

  /* Alarm & Timer */
  alarmToggle: document.getElementById('alarm-toggle'),
  alarmPillText: document.getElementById('alarm-pill-text'),
  alarmPanel: document.getElementById('alarm-panel'),
  alarmClose: document.getElementById('alarm-close'),
  alarmPaneTimer: document.getElementById('alarm-pane-timer'),
  alarmPaneClock: document.getElementById('alarm-pane-clock'),
  timerDisplay: document.getElementById('timer-display'),
  timerStatus: document.getElementById('timer-status'),
  timerMinutes: document.getElementById('timer-minutes'),
  timerNote: document.getElementById('timer-note'),
  timerStartBtn: document.getElementById('timer-start-btn'),
  timerResetBtn: document.getElementById('timer-reset-btn'),
  alarmAddForm: document.getElementById('alarm-add-form'),
  alarmTimeInput: document.getElementById('alarm-time-input'),
  alarmLabelInput: document.getElementById('alarm-label-input'),
  alarmList: document.getElementById('alarm-list'),
  alarmAlert: document.getElementById('alarm-alert'),
  alarmAlertTitle: document.getElementById('alarm-alert-title'),
  alarmAlertNote: document.getElementById('alarm-alert-note'),
  alarmSnoozeBtn: document.getElementById('alarm-snooze-btn'),
  alarmDismissBtn: document.getElementById('alarm-dismiss-btn'),

  toast: document.getElementById('nav-toast'),
};

/* ---------- Utilities ---------- */
function showToast(message) {
  els.toast.textContent = message;
  els.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    els.toast.hidden = true;
  }, 2400);
}

function persistState(nextState) {
  navState = nextState;
  saveNavState(navState, window.localStorage);
  if (activeCategory !== 'all' && !navState.categories.some(c => c.id === activeCategory)) {
    activeCategory = 'all';
  }
  renderAll();
}

function getCategoryMap() {
  return new Map(navState.categories.map(c => [c.id, c]));
}

function getLinkMap() {
  return new Map(navState.links.map(l => [l.id, l]));
}

/* ---------- Theme ---------- */
function applyTheme(next) {
  const theme = next === 'day' ? 'day' : 'night';
  document.documentElement.dataset.theme = theme;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', theme === 'day' ? '#eeeee5' : '#080f14');
  els.themeToggle.setAttribute('aria-label', theme === 'day' ? '切换到夜间主题' : '切换到日间主题');
  els.themeToggle.setAttribute('title', theme === 'day' ? '关灯（夜间）' : '开灯（日间）');
}

function toggleTheme() {
  const next = document.documentElement.dataset.theme === 'day' ? 'night' : 'day';
  try { localStorage.setItem('theme', next); } catch { /* ignore */ }
  applyTheme(next);
}

/* ---------- Clock, Lunar Date & Alarm Ticker ---------- */
let renderedDateKey = '';

function tickClock() {
  const now = new Date();
  const h = pad2(now.getHours());
  const m = pad2(now.getMinutes());
  const s = pad2(now.getSeconds());
  els.clockHm.textContent = `${h}:${m}`;
  els.clockSec.textContent = `:${s}`;

  const dateKey = `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
  if (dateKey !== renderedDateKey) {
    renderedDateKey = dateKey;
    els.dateGregorian.textContent = `${now.getFullYear()}年${now.getMonth() + 1}月${now.getDate()}日 · ${WEEKDAYS[now.getDay()]}`;
    els.dateLunar.textContent = formatLunarDate(now);
  }

  /* Countdown ticker */
  if (timerRunning && timerEndAt !== null) {
    const leftSec = Math.max(0, Math.ceil((timerEndAt - Date.now()) / 1000));
    timerRemainingSec = leftSec;
    updateTimerView();
    if (leftSec <= 0) {
      timerRunning = false;
      timerEndAt = null;
      const note = els.timerNote.value.trim() || `${timerPresetMinutes} 分钟倒计时结束`;
      triggerRing('倒计时时间到', note);
      timerRemainingSec = timerPresetMinutes * 60;
      updateTimerView();
    }
  }

  /* Scheduled clock alarm check */
  const minuteKey = `${dateKey} ${h}:${m}`;
  if (minuteKey !== lastAlarmMinuteKey && now.getSeconds() < 5) {
    const hhmm = `${h}:${m}`;
    const fired = alarms.filter(a => a.enabled && a.time === hhmm);
    if (fired.length) {
      lastAlarmMinuteKey = minuteKey;
      const labels = fired.map(a => a.label || `${a.time} 定时提醒`).join(' / ');
      triggerRing(`闹钟 · ${hhmm}`, labels);
    }
  }
}

/* ---------- Web Audio Gentle Chime ---------- */
function playGentleChime() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const now = audioCtx.currentTime;
    const notes = [659.25, 987.77, 1318.51]; // E5, B5, E6 warm fifth/octave chime
    for (let repeat = 0; repeat < 2; repeat++) {
      notes.forEach((freq, idx) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        const start = now + repeat * 0.95 + idx * 0.14;
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(0.09, start + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.65);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(start);
        osc.stop(start + 0.7);
      });
    }
  } catch { /* Audio blocked or unsupported */ }
}

function triggerRing(title, note) {
  playGentleChime();
  els.alarmAlertTitle.textContent = title;
  els.alarmAlertNote.textContent = note;
  els.alarmAlert.hidden = false;
  if ('Notification' in window && Notification.permission === 'granted') {
    try { new Notification(title, { body: note }); } catch { /* ignore */ }
  }
  updateAlarmPill();
}

function requestNotificationPermissionOnce() {
  if ('Notification' in window && Notification.permission === 'default') {
    Notification.requestPermission().catch(() => {});
  }
}

/* ---------- Search & Engine Tabs ---------- */
function renderEngineTabs() {
  els.engineTabs.innerHTML = SEARCH_ENGINES.map(engine => {
    const active = engine.id === activeEngine;
    return `
      <button
        class="engine-tab${active ? ' is-active' : ''}"
        type="button"
        role="tab"
        aria-selected="${active ? 'true' : 'false'}"
        data-engine="${escapeHtml(engine.id)}"
      >${escapeHtml(engine.label)}</button>`;
  }).join('');

  const current = getSearchEngine(activeEngine);
  els.searchInput.placeholder = current.placeholder;
  els.searchSubmit.textContent = current.buildUrl ? '搜索' : '筛选';
}

function setEngine(engineId) {
  activeEngine = getSearchEngine(engineId).id;
  try { localStorage.setItem(STORAGE_KEYS.engine, activeEngine); } catch { /* ignore */ }
  renderEngineTabs();
  renderInstantMatches();
  renderDirectory();
}

function cycleEngine(delta = 1) {
  const idx = SEARCH_ENGINES.findIndex(e => e.id === activeEngine);
  const next = SEARCH_ENGINES[(idx + delta + SEARCH_ENGINES.length) % SEARCH_ENGINES.length];
  setEngine(next.id);
}

function renderInstantMatches() {
  const q = searchQuery.trim();
  const engine = getSearchEngine(activeEngine);
  if (!q || !engine.buildUrl) {
    els.instantMatches.hidden = true;
    els.instantMatches.innerHTML = '';
    return;
  }
  const matches = filterLinks(navState, q, 'all').slice(0, 6);
  if (!matches.length) {
    els.instantMatches.hidden = true;
    els.instantMatches.innerHTML = '';
    return;
  }
  els.instantMatches.hidden = false;
  els.instantMatches.innerHTML = `
    <span class="instant-label">站内直达</span>
    ${matches.map(link => `
      <a class="instant-chip" href="${escapeHtml(link.url)}" target="_blank" rel="noopener noreferrer" data-track-link="${escapeHtml(link.id)}">
        <span>${escapeHtml(link.name)}</span>
        <small>${escapeHtml(formatHost(link.url))}</small>
      </a>`).join('')}`;
}

/* ---------- Quick Strip: Favorites & History ---------- */
function renderQuickStrip() {
  const linkMap = getLinkMap();
  const catMap = getCategoryMap();

  /* Favorites */
  const favLinks = navState.favorites.map(id => linkMap.get(id)).filter(Boolean);
  els.favCount.textContent = String(favLinks.length);
  if (!favLinks.length) {
    els.favList.innerHTML = '<span class="quick-empty">暂无置顶收藏，悬停下方任意网址卡片点亮星标即可加入。</span>';
  } else {
    els.favList.innerHTML = favLinks.map(link => {
      const tone = catMap.get(link.category)?.tone || 'amber';
      return `
        <div class="quick-chip-wrap">
          <a
            class="quick-chip"
            href="${escapeHtml(link.url)}"
            target="_blank"
            rel="noopener noreferrer"
            data-track-link="${escapeHtml(link.id)}"
            title="${escapeHtml(link.note || formatHost(link.url))}"
          >
            <span class="quick-chip-badge tone-${escapeHtml(tone)}">${escapeHtml(link.badge)}</span>
            <span class="quick-chip-name">${escapeHtml(link.name)}</span>
          </a>
          <button class="quick-unpin" type="button" data-toggle-fav="${escapeHtml(link.id)}" aria-label="移出收藏：${escapeHtml(link.name)}" title="移出收藏">×</button>
        </div>`;
    }).join('');
  }

  /* History */
  const histEntries = navState.history
    .map(entry => ({ entry, link: linkMap.get(entry.id) }))
    .filter(item => Boolean(item.link));
  els.histCount.textContent = String(histEntries.length);
  els.clearHistBtn.hidden = histEntries.length === 0;

  if (!histEntries.length) {
    els.histList.innerHTML = '<span class="quick-empty">点击任意网址后，这里会自动记录你的最近访问。</span>';
  } else {
    els.histList.innerHTML = histEntries.map(({ entry, link }) => {
      const tone = catMap.get(link.category)?.tone || 'birch';
      return `
        <a
          class="quick-chip"
          href="${escapeHtml(link.url)}"
          target="_blank"
          rel="noopener noreferrer"
          data-track-link="${escapeHtml(link.id)}"
          title="${escapeHtml(formatHost(link.url))}"
        >
          <span class="quick-chip-badge tone-${escapeHtml(tone)}">${escapeHtml(link.badge)}</span>
          <span class="quick-chip-name">${escapeHtml(link.name)}</span>
          <span class="quick-chip-count">×${entry.count}</span>
        </a>`;
    }).join('');
  }
}

/* ---------- Panorama Directory ---------- */
function renderCategoryPills() {
  const counts = new Map();
  for (const link of navState.links) {
    counts.set(link.category, (counts.get(link.category) || 0) + 1);
  }
  const pills = [
    { id: 'all', name: '全部', count: navState.links.length },
    ...navState.categories.map(c => ({ id: c.id, name: c.name, count: counts.get(c.id) || 0 })),
  ];
  els.catPills.innerHTML = pills.map(p => {
    const active = p.id === activeCategory;
    return `
      <button
        class="cat-pill${active ? ' is-active' : ''}"
        type="button"
        role="tab"
        aria-selected="${active ? 'true' : 'false'}"
        data-category="${escapeHtml(p.id)}"
      >
        <span>${escapeHtml(p.name)}</span>
        <span class="cat-pill-count">${p.count}</span>
      </button>`;
  }).join('');
}

function renderSiteCard(link, tone, isFav) {
  const sub = link.note || formatHost(link.url);
  return `
    <article class="site-card" data-link-id="${escapeHtml(link.id)}">
      <a
        class="site-link"
        href="${escapeHtml(link.url)}"
        target="_blank"
        rel="noopener noreferrer"
        data-track-link="${escapeHtml(link.id)}"
        title="${escapeHtml(link.url)}"
      >
        <span class="site-badge tone-${escapeHtml(tone)}" aria-hidden="true">${escapeHtml(link.badge)}</span>
        <span class="site-meta">
          <span class="site-title-row">
            <span class="site-name">${escapeHtml(link.name)}</span>
            ${link.lan ? '<span class="lan-tag">校内网</span>' : ''}
          </span>
          <span class="site-sub">${escapeHtml(sub)}</span>
        </span>
      </a>
      <div class="card-actions">
        <button
          class="card-edit-btn"
          type="button"
          data-edit-link="${escapeHtml(link.id)}"
          aria-label="编辑 ${escapeHtml(link.name)}"
          title="编辑"
        >
          <svg class="icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 20h9" />
            <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5Z" />
          </svg>
        </button>
        <button
          class="card-star${isFav ? ' is-fav' : ''}"
          type="button"
          data-toggle-fav="${escapeHtml(link.id)}"
          aria-pressed="${isFav ? 'true' : 'false'}"
          aria-label="${isFav ? '取消收藏' : '加入收藏'} ${escapeHtml(link.name)}"
          title="${isFav ? '取消收藏' : '加入收藏'}"
        >
          <svg class="icon" viewBox="0 0 24 24" aria-hidden="true">
            <path
              d="m12 3.5 2.7 5.5 6.1.9-4.4 4.3 1 6.1L12 17.4 6.6 20.3l1-6.1-4.4-4.3 6.1-.9L12 3.5Z"
              ${isFav ? 'fill="currentColor"' : ''}
            />
          </svg>
        </button>
      </div>
    </article>`;
}

function renderDirectory() {
  const isLocalFilter = activeEngine === 'local' && searchQuery.trim().length > 0;
  const visibleLinks = isLocalFilter
    ? filterLinks(navState, searchQuery, activeCategory)
    : filterLinks(navState, '', activeCategory);
  const favSet = new Set(navState.favorites);

  els.directory.classList.toggle('is-edit-mode', editMode);
  els.editModeBtn.setAttribute('aria-pressed', editMode ? 'true' : 'false');
  els.editModeBtn.textContent = editMode ? '完成编辑' : '编辑';

  if (isLocalFilter) {
    els.filterBanner.hidden = false;
    els.filterBanner.innerHTML = `
      <span>筛选关键词「<strong>${escapeHtml(searchQuery.trim())}</strong>」：共找到 <strong>${visibleLinks.length}</strong> 个匹配网址</span>
      <button class="text-action" type="button" id="clear-filter-btn">清空筛选</button>`;
  } else {
    els.filterBanner.hidden = true;
    els.filterBanner.innerHTML = '';
  }

  const byCategory = new Map();
  for (const link of visibleLinks) {
    if (!byCategory.has(link.category)) byCategory.set(link.category, []);
    byCategory.get(link.category).push(link);
  }

  const targetCategories = activeCategory === 'all'
    ? navState.categories
    : navState.categories.filter(c => c.id === activeCategory);

  const renderedSections = [];
  targetCategories.forEach((cat, idx) => {
    const items = byCategory.get(cat.id) || [];
    if (isLocalFilter && !items.length) return;
    if (!items.length && !editMode && activeCategory === 'all') return;

    const indexNum = pad2(idx + 1);
    const cardsHtml = items.length
      ? `<div class="sites-grid">${items.map(link => renderSiteCard(link, cat.tone, favSet.has(link.id))).join('')}</div>`
      : `<div class="empty-state"><p>该分类还没有网址。</p><button class="btn-outline" type="button" data-add-in-cat="${escapeHtml(cat.id)}">+ 添加第一个网址</button></div>`;

    renderedSections.push(`
      <section class="nav-section" data-section-cat="${escapeHtml(cat.id)}">
        <header class="nav-section-head">
          <span class="nav-section-index">${indexNum}</span>
          <h2 class="nav-section-title">${escapeHtml(cat.name)}</h2>
          <span class="nav-section-rule" aria-hidden="true"></span>
          <span class="nav-section-meta">
            <span>${items.length} 项</span>
            ${editMode ? `<button class="nav-section-add" type="button" data-add-in-cat="${escapeHtml(cat.id)}">+ 添加</button>` : ''}
          </span>
        </header>
        ${cardsHtml}
      </section>`);
  });

  if (!renderedSections.length) {
    const q = searchQuery.trim();
    els.sectionsRoot.innerHTML = `
      <div class="empty-state">
        <p>没有找到与「<strong>${escapeHtml(q)}</strong>」匹配的站内网址。</p>
        <div class="empty-actions">
          <button class="btn-outline" type="button" id="empty-clear-btn">清空筛选</button>
          ${q ? `<a class="btn-primary" href="${escapeHtml(SEARCH_ENGINES[0].buildUrl(q))}" target="_blank" rel="noopener noreferrer">转到 Google 搜索 ↗</a>` : ''}
        </div>
      </div>`;
    return;
  }

  els.sectionsRoot.innerHTML = renderedSections.join('');
}

function renderAll() {
  renderEngineTabs();
  renderQuickStrip();
  renderCategoryPills();
  renderInstantMatches();
  renderDirectory();
  if (!els.manageModal.hidden) renderManageCategories();
}

/* ---------- Link Modal (Add / Edit) ---------- */
function syncBadgePreview() {
  const name = els.linkName.value;
  const url = els.linkUrl.value;
  const raw = els.linkBadge.value;
  const cat = navState.categories.find(c => c.id === els.linkCategory.value);
  const tone = cat?.tone || 'amber';
  els.linkBadgePreview.className = `site-badge badge-preview tone-${tone}`;
  els.linkBadgePreview.textContent = sanitizeBadge(raw, name, url);
}

function openLinkModal({ link = null, defaultCategory = null } = {}) {
  els.linkCategory.innerHTML = navState.categories
    .map(c => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)}</option>`)
    .join('');

  els.linkError.hidden = true;
  els.linkError.textContent = '';

  if (link) {
    els.linkModalTitle.textContent = '编辑网址';
    els.linkId.value = link.id;
    els.linkName.value = link.name;
    els.linkUrl.value = link.url;
    els.linkCategory.value = link.category;
    els.linkNote.value = link.note || '';
    els.linkBadge.value = link.badge || '';
    els.linkLan.checked = Boolean(link.lan);
    els.linkFav.checked = navState.favorites.includes(link.id);
    els.linkDeleteBtn.hidden = false;
    lanManuallyToggled = true;
  } else {
    els.linkModalTitle.textContent = '添加网址';
    els.linkId.value = '';
    els.linkName.value = '';
    els.linkUrl.value = '';
    els.linkCategory.value = defaultCategory && navState.categories.some(c => c.id === defaultCategory)
      ? defaultCategory
      : (activeCategory !== 'all' ? activeCategory : navState.categories[0]?.id || '');
    els.linkNote.value = '';
    els.linkBadge.value = '';
    els.linkLan.checked = false;
    els.linkFav.checked = false;
    els.linkDeleteBtn.hidden = true;
    lanManuallyToggled = false;
  }

  syncBadgePreview();
  els.linkModal.hidden = false;
  els.linkName.focus();
}

function closeModal(modalEl) {
  if (!modalEl || modalEl.hidden) return;
  modalEl.hidden = true;
  pendingDeleteCatId = null;
}

/* ---------- Manage Categories & Backup Modal ---------- */
function renderManageCategories() {
  const counts = new Map();
  for (const l of navState.links) counts.set(l.category, (counts.get(l.category) || 0) + 1);

  els.catManageList.innerHTML = navState.categories.map(cat => {
    const count = counts.get(cat.id) || 0;
    const isConfirming = pendingDeleteCatId === cat.id;
    const canDelete = navState.categories.length > 1;
    return `
      <li class="cat-manage-item" data-cat-row="${escapeHtml(cat.id)}">
        <span class="cat-tone-dot tone-${escapeHtml(cat.tone)}" aria-hidden="true"></span>
        <input
          class="cat-manage-input"
          type="text"
          maxlength="24"
          value="${escapeHtml(cat.name)}"
          data-rename-cat="${escapeHtml(cat.id)}"
          aria-label="分类名称：${escapeHtml(cat.name)}"
        />
        <span class="cat-manage-count">${count} 项</span>
        ${canDelete ? `
          <button
            class="text-action${isConfirming ? ' btn-danger-ghost' : ''}"
            type="button"
            data-delete-cat="${escapeHtml(cat.id)}"
          >${isConfirming ? '确认删除' : '删除'}</button>` : ''}
      </li>`;
  }).join('');
}

function openManageModal() {
  pendingDeleteCatId = null;
  els.catFormError.hidden = true;
  els.manageStatus.hidden = true;
  els.importTextarea.value = '';
  renderManageCategories();
  els.manageModal.hidden = false;
}

function showManageStatus(message, isError = false) {
  els.manageStatus.textContent = message;
  els.manageStatus.style.color = isError ? '#df827d' : '';
  els.manageStatus.hidden = false;
}

/* ---------- Timer & Alarm UI ---------- */
function updateAlarmPill() {
  const enabledAlarms = alarms.filter(a => a.enabled);
  if (timerRunning && timerEndAt !== null) {
    els.alarmPillText.textContent = formatCountdown(timerRemainingSec);
    els.alarmToggle.classList.add('is-armed');
    return;
  }
  if (enabledAlarms.length) {
    const sorted = [...enabledAlarms].sort((a, b) => a.time.localeCompare(b.time));
    const now = new Date();
    const cur = `${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
    const next = sorted.find(a => a.time > cur) || sorted[0];
    els.alarmPillText.textContent = next.time;
    els.alarmToggle.classList.add('is-armed');
    return;
  }
  els.alarmPillText.textContent = '闹钟';
  els.alarmToggle.classList.remove('is-armed');
}

function updateTimerView() {
  els.timerDisplay.textContent = formatCountdown(timerRemainingSec);
  if (timerRunning) {
    els.timerStartBtn.textContent = '暂停';
    els.timerStatus.textContent = els.timerNote.value.trim() || '专注倒计时进行中…';
  } else if (timerRemainingSec < timerPresetMinutes * 60 && timerRemainingSec > 0) {
    els.timerStartBtn.textContent = '继续倒计时';
    els.timerStatus.textContent = '已暂停';
  } else {
    els.timerStartBtn.textContent = '开始倒计时';
    els.timerStatus.textContent = '选择一个时长开始专注或提醒';
  }
  updateAlarmPill();
}

function setTimerPreset(minutes) {
  const clean = Math.max(1, Math.min(360, Math.floor(Number(minutes) || 25)));
  timerPresetMinutes = clean;
  timerRunning = false;
  timerEndAt = null;
  timerRemainingSec = clean * 60;
  els.timerMinutes.value = String(clean);
  document.querySelectorAll('[data-timer-preset]').forEach(btn => {
    btn.classList.toggle('is-selected', Number(btn.dataset.timerPreset) === clean);
  });
  updateTimerView();
}

function renderAlarmList() {
  if (!alarms.length) {
    els.alarmList.innerHTML = '<li class="alarm-empty">暂无定时闹钟，在上方设定时间即可提醒。</li>';
    updateAlarmPill();
    return;
  }
  const sorted = [...alarms].sort((a, b) => a.time.localeCompare(b.time));
  els.alarmList.innerHTML = sorted.map(alarm => `
    <li class="alarm-item${alarm.enabled ? '' : ' is-off'}">
      <div class="alarm-item-main">
        <span class="alarm-item-time">${escapeHtml(alarm.time)}</span>
        <span class="alarm-item-label">${escapeHtml(alarm.label || '定时提醒')}</span>
      </div>
      <div class="alarm-item-ops">
        <button class="text-action" type="button" data-toggle-alarm="${escapeHtml(alarm.id)}">${alarm.enabled ? '暂停' : '启用'}</button>
        <button class="text-action" type="button" data-del-alarm="${escapeHtml(alarm.id)}">删除</button>
      </div>
    </li>`).join('');
  updateAlarmPill();
}

function toggleAlarmPanel(forceOpen = null) {
  const open = forceOpen !== null ? forceOpen : els.alarmPanel.hidden;
  els.alarmPanel.hidden = !open;
  els.alarmToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
}

/* ---------- Event Wiring ---------- */
els.themeToggle.addEventListener('click', toggleTheme);
window.addEventListener('storage', e => {
  if (e.key === 'theme') applyTheme(e.newValue);
  if (e.key === STORAGE_KEYS.state) {
    navState = loadNavState(window.localStorage);
    renderAll();
  }
});

/* Search */
els.engineTabs.addEventListener('click', e => {
  const btn = e.target.closest('[data-engine]');
  if (!btn) return;
  setEngine(btn.dataset.engine);
  els.searchInput.focus();
});

els.searchInput.addEventListener('input', () => {
  searchQuery = els.searchInput.value;
  els.searchClear.hidden = searchQuery.length === 0;
  renderInstantMatches();
  if (activeEngine === 'local') renderDirectory();
});

els.searchClear.addEventListener('click', () => {
  searchQuery = '';
  els.searchInput.value = '';
  els.searchClear.hidden = true;
  renderInstantMatches();
  renderDirectory();
  els.searchInput.focus();
});

els.searchForm.addEventListener('submit', e => {
  e.preventDefault();
  const q = els.searchInput.value.trim();
  const engine = getSearchEngine(activeEngine);
  if (!engine.buildUrl) {
    if (!q) return;
    const matches = filterLinks(navState, q, activeCategory);
    if (matches.length === 1) {
      persistState(recordVisit(navState, matches[0].id));
      window.open(matches[0].url, '_blank', 'noopener,noreferrer');
    }
    return;
  }
  if (!q) {
    els.searchInput.focus();
    return;
  }
  window.open(engine.buildUrl(q), '_blank', 'noopener,noreferrer');
});

/* Global shortcuts: / focuses search, Tab switches engine when search input is focused & empty, Esc closes */
document.addEventListener('keydown', e => {
  const tag = document.activeElement?.tagName;
  const inEditable = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || document.activeElement?.isContentEditable;

  if (e.key === 'Escape') {
    if (!els.linkModal.hidden) { closeModal(els.linkModal); return; }
    if (!els.manageModal.hidden) { closeModal(els.manageModal); return; }
    if (!els.alarmPanel.hidden) { toggleAlarmPanel(false); return; }
    if (document.activeElement === els.searchInput && els.searchInput.value) {
      els.searchClear.click();
    }
    return;
  }

  if (e.key === '/' && !inEditable && !e.metaKey && !e.ctrlKey && !e.altKey) {
    e.preventDefault();
    els.searchInput.focus();
    els.searchInput.select();
    return;
  }

  if (e.key === 'Tab' && document.activeElement === els.searchInput && !els.searchInput.value) {
    e.preventDefault();
    cycleEngine(e.shiftKey ? -1 : 1);
  }
});

/* Click tracking, favorites, editing, category pills */
document.addEventListener('click', e => {
  const trackEl = e.target.closest('a[data-track-link]');
  if (trackEl) {
    persistState(recordVisit(navState, trackEl.dataset.trackLink));
    return;
  }

  const favBtn = e.target.closest('[data-toggle-fav]');
  if (favBtn) {
    e.preventDefault();
    e.stopPropagation();
    const id = favBtn.dataset.toggleFav;
    const wasFav = navState.favorites.includes(id);
    persistState(toggleFavorite(navState, id));
    showToast(wasFav ? '已移出我的收藏' : '已加入我的收藏');
    return;
  }

  const editBtn = e.target.closest('[data-edit-link]');
  if (editBtn) {
    e.preventDefault();
    e.stopPropagation();
    const link = getLinkMap().get(editBtn.dataset.editLink);
    if (link) openLinkModal({ link });
    return;
  }

  const addInCatBtn = e.target.closest('[data-add-in-cat]');
  if (addInCatBtn) {
    openLinkModal({ defaultCategory: addInCatBtn.dataset.addInCat });
    return;
  }

  if (e.target.closest('#clear-filter-btn, #empty-clear-btn')) {
    els.searchClear.click();
    return;
  }

  const closeId = e.target.closest('[data-close-modal]')?.dataset.closeModal;
  if (closeId) {
    closeModal(document.getElementById(closeId));
    return;
  }

  /* Click outside alarm panel closes it */
  if (!els.alarmPanel.hidden && !e.target.closest('.alarm-anchor')) {
    toggleAlarmPanel(false);
  }
});

els.clearHistBtn.addEventListener('click', () => {
  persistState(clearHistory(navState));
  showToast('已清空最近访问记录');
});

els.catPills.addEventListener('click', e => {
  const btn = e.target.closest('[data-category]');
  if (!btn) return;
  activeCategory = btn.dataset.category;
  renderCategoryPills();
  renderDirectory();
});

els.addLinkBtn.addEventListener('click', () => openLinkModal());
els.editModeBtn.addEventListener('click', () => {
  editMode = !editMode;
  renderDirectory();
});

/* Link Modal events */
els.linkModal.addEventListener('click', e => {
  if (e.target === els.linkModal) closeModal(els.linkModal);
});
els.linkName.addEventListener('input', syncBadgePreview);
els.linkBadge.addEventListener('input', syncBadgePreview);
els.linkCategory.addEventListener('change', syncBadgePreview);
els.linkLan.addEventListener('change', () => { lanManuallyToggled = true; });
els.linkUrl.addEventListener('input', () => {
  syncBadgePreview();
  const normalized = normalizeUrl(els.linkUrl.value);
  if (normalized.ok) {
    const isLan = isCampusLanUrl(normalized.url);
    if (!lanManuallyToggled) els.linkLan.checked = isLan;
    els.linkUrlHint.textContent = isLan
      ? `识别为校内地址：${normalized.url}`
      : `将保存为：${normalized.url}`;
  } else {
    els.linkUrlHint.textContent = '支持自动补全协议；校内 IP 将自动识别为 http 与校内网标记。';
  }
});

els.linkForm.addEventListener('submit', e => {
  e.preventDefault();
  const res = upsertLink(navState, {
    id: els.linkId.value || undefined,
    name: els.linkName.value,
    url: els.linkUrl.value,
    category: els.linkCategory.value,
    note: els.linkNote.value,
    badge: els.linkBadge.value,
    lan: els.linkLan.checked,
    favorite: els.linkFav.checked,
  });
  if (!res.ok) {
    els.linkError.textContent = res.error;
    els.linkError.hidden = false;
    return;
  }
  const isEdit = Boolean(els.linkId.value);
  persistState(res.state);
  closeModal(els.linkModal);
  showToast(isEdit ? '网址已更新' : '已添加新网址');
});

els.linkDeleteBtn.addEventListener('click', () => {
  const id = els.linkId.value;
  if (!id) return;
  persistState(deleteLink(navState, id));
  closeModal(els.linkModal);
  showToast('已删除该网址');
});

/* Manage Modal events */
els.manageBtn.addEventListener('click', openManageModal);
els.manageModal.addEventListener('click', e => {
  if (e.target === els.manageModal) closeModal(els.manageModal);
});

els.catAddForm.addEventListener('submit', e => {
  e.preventDefault();
  const res = addCategory(navState, els.catNameInput.value, els.catToneInput.value);
  if (!res.ok) {
    els.catFormError.textContent = res.error;
    els.catFormError.hidden = false;
    return;
  }
  els.catFormError.hidden = true;
  els.catNameInput.value = '';
  persistState(res.state);
  showToast('已添加新分类');
});

els.catManageList.addEventListener('change', e => {
  const input = e.target.closest('[data-rename-cat]');
  if (!input) return;
  const res = renameCategory(navState, input.dataset.renameCat, input.value);
  if (!res.ok) {
    els.catFormError.textContent = res.error;
    els.catFormError.hidden = false;
    renderManageCategories();
    return;
  }
  els.catFormError.hidden = true;
  persistState(res.state);
  showToast('分类名称已更新');
});

els.catManageList.addEventListener('click', e => {
  const delBtn = e.target.closest('[data-delete-cat]');
  if (!delBtn) return;
  const catId = delBtn.dataset.deleteCat;
  if (pendingDeleteCatId !== catId) {
    pendingDeleteCatId = catId;
    renderManageCategories();
    return;
  }
  const res = deleteCategory(navState, catId);
  pendingDeleteCatId = null;
  if (!res.ok) {
    els.catFormError.textContent = res.error;
    els.catFormError.hidden = false;
    renderManageCategories();
    return;
  }
  els.catFormError.hidden = true;
  persistState(res.state);
  showToast('分类已删除');
});

els.exportFileBtn.addEventListener('click', () => {
  const json = exportNavPayload(navState);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const today = new Date();
  a.href = url;
  a.download = `eytle-nav-${today.getFullYear()}-${pad2(today.getMonth() + 1)}-${pad2(today.getDate())}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showManageStatus(`已导出 ${navState.links.length} 个网址配置。`);
});

els.copyJsonBtn.addEventListener('click', async () => {
  const json = exportNavPayload(navState);
  try {
    await navigator.clipboard.writeText(json);
    showManageStatus('JSON 配置已复制到剪贴板。');
  } catch {
    els.importTextarea.value = json;
    els.importTextarea.select();
    showManageStatus('未能自动写入剪贴板，已填充到下方文本框供手动复制。');
  }
});

function getImportMode() {
  return document.querySelector('input[name="import-mode"]:checked')?.value === 'replace'
    ? 'replace'
    : 'merge';
}

function runImport(rawJson) {
  const mode = getImportMode();
  const res = importNavPayload(navState, rawJson, mode);
  if (!res.ok) {
    showManageStatus(res.error, true);
    return;
  }
  persistState(res.state);
  els.importTextarea.value = '';
  const summary = mode === 'replace'
    ? `已覆盖导入 ${res.added} 个网址。`
    : `已合并导入，新增 ${res.added} 个网址（已自动跳过重复链接）。`;
  showManageStatus(summary);
  showToast(summary);
}

els.importFileInput.addEventListener('change', async () => {
  const file = els.importFileInput.files?.[0];
  if (!file) return;
  try {
    const text = await file.text();
    runImport(text);
  } catch {
    showManageStatus('读取文件失败，请重试。', true);
  } finally {
    els.importFileInput.value = '';
  }
});

els.importTextBtn.addEventListener('click', () => {
  const raw = els.importTextarea.value.trim();
  if (!raw) {
    showManageStatus('请先粘贴 JSON 内容。', true);
    return;
  }
  runImport(raw);
});

els.resetDefaultsBtn.addEventListener('click', () => {
  if (els.resetDefaultsBtn.dataset.armed !== 'true') {
    els.resetDefaultsBtn.dataset.armed = 'true';
    els.resetDefaultsBtn.textContent = '再次点击确认重置';
    clearTimeout(resetArmedTimer);
    resetArmedTimer = setTimeout(() => {
      els.resetDefaultsBtn.dataset.armed = '';
      els.resetDefaultsBtn.textContent = '恢复默认清单';
    }, 4000);
    return;
  }
  clearTimeout(resetArmedTimer);
  els.resetDefaultsBtn.dataset.armed = '';
  els.resetDefaultsBtn.textContent = '恢复默认清单';
  persistState(cloneDefaults());
  showManageStatus('已恢复内置初版网址清单。');
  showToast('已恢复默认网址清单');
});

/* Alarm & Timer events */
els.alarmToggle.addEventListener('click', () => toggleAlarmPanel());
els.alarmClose.addEventListener('click', () => toggleAlarmPanel(false));

document.querySelectorAll('[data-alarm-tab]').forEach(tabBtn => {
  tabBtn.addEventListener('click', () => {
    const tab = tabBtn.dataset.alarmTab;
    document.querySelectorAll('[data-alarm-tab]').forEach(b => {
      const on = b.dataset.alarmTab === tab;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    els.alarmPaneTimer.hidden = tab !== 'timer';
    els.alarmPaneClock.hidden = tab !== 'clock';
  });
});

document.querySelectorAll('[data-timer-preset]').forEach(btn => {
  btn.addEventListener('click', () => setTimerPreset(btn.dataset.timerPreset));
});

els.timerMinutes.addEventListener('change', () => setTimerPreset(els.timerMinutes.value));

els.timerStartBtn.addEventListener('click', () => {
  requestNotificationPermissionOnce();
  if (timerRunning) {
    timerRemainingSec = Math.max(0, Math.ceil((timerEndAt - Date.now()) / 1000));
    timerRunning = false;
    timerEndAt = null;
  } else {
    if (timerRemainingSec <= 0) timerRemainingSec = timerPresetMinutes * 60;
    timerEndAt = Date.now() + timerRemainingSec * 1000;
    timerRunning = true;
  }
  updateTimerView();
});

els.timerResetBtn.addEventListener('click', () => setTimerPreset(timerPresetMinutes));

els.alarmAddForm.addEventListener('submit', e => {
  e.preventDefault();
  const time = els.alarmTimeInput.value;
  if (!/^\d{2}:\d{2}$/.test(time)) return;
  requestNotificationPermissionOnce();
  alarms.push({
    id: `alarm-${Date.now().toString(36)}`,
    time,
    label: els.alarmLabelInput.value.trim().slice(0, 32),
    enabled: true,
  });
  saveAlarms();
  els.alarmLabelInput.value = '';
  renderAlarmList();
  showToast(`已设定 ${time} 闹钟`);
});

els.alarmList.addEventListener('click', e => {
  const toggleId = e.target.closest('[data-toggle-alarm]')?.dataset.toggleAlarm;
  if (toggleId) {
    alarms = alarms.map(a => (a.id === toggleId ? { ...a, enabled: !a.enabled } : a));
    saveAlarms();
    renderAlarmList();
    return;
  }
  const delId = e.target.closest('[data-del-alarm]')?.dataset.delAlarm;
  if (delId) {
    alarms = alarms.filter(a => a.id !== delId);
    saveAlarms();
    renderAlarmList();
  }
});

els.alarmDismissBtn.addEventListener('click', () => {
  els.alarmAlert.hidden = true;
});

els.alarmSnoozeBtn.addEventListener('click', () => {
  els.alarmAlert.hidden = true;
  timerPresetMinutes = 5;
  timerRemainingSec = 5 * 60;
  timerEndAt = Date.now() + 5 * 60 * 1000;
  timerRunning = true;
  els.timerMinutes.value = '5';
  updateTimerView();
  showToast('已延后 5 分钟再次提醒');
});

/* ---------- Boot ---------- */
applyTheme(document.documentElement.dataset.theme);
renderAll();
renderAlarmList();
updateTimerView();
tickClock();
setInterval(tickClock, 1000);
