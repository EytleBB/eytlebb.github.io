/* Application entry: boot theme & language, wire shell, manage section routing. */
import { state, SECTIONS, readStored } from './core/state.js';
import { detectLang } from './core/i18n.js';
import { sectionFromLocation, setNavigator, writeHistory } from './core/router.js';
import { applyTheme, resolveSeason, syncThemeColor, toggleSeason, toggleTheme, updateLamp, updateSeasonToggle } from './core/theme.js';
import { motionAllowed } from './core/dom.js';
import { initHeader, syncActiveNav, syncHeaderSurface, syncShellCopy } from './components/header.js';
import { initLangMenu } from './components/lang-menu.js';
import { initMobileMenu } from './components/mobile-menu.js';
import { closeActiveOverlay } from './components/overlay.js';
import { openReader } from './components/reader.js';
import { cachedLogDates } from './data/loaders.js';
import { reportVisit } from './lib/visit.js';
import { initAmbientMotion } from './motion/ambient.js';
import { revealAll } from './motion/reveal.js';
import { renderHome } from './views/home.js';
import { renderPatchlog } from './views/patchlog.js?v=patchlog-20261229b';
import { renderGallery } from './views/gallery.js';
import { renderProjects } from './views/projects.js';
import { renderTools } from './views/tools.js';
import { renderDownloads } from './views/downloads.js';

const stage = document.getElementById('stage');
let currentView = null;
let mobileMenu = null;
let langMenu = null;

function mountSection(section, { replace = false, data = null, animate = false } = {}) {
  const target = SECTIONS.includes(section) ? section : 'about';
  const changed = target !== state.section;
  const epoch = ++state.renderEpoch;

  closeActiveOverlay(false);
  mobileMenu?.close();
  langMenu?.close();

  const render = () => {
    currentView?.destroy?.();
    currentView = null;
    state.section = target;
    document.documentElement.dataset.section = target;
    writeHistory(target, { replace, data });
    reportVisit(location.pathname);
    syncActiveNav();
    if (changed) window.scrollTo({ top: 0, behavior: 'instant' });
    currentView = target === 'about'
      ? renderHome(stage, epoch)
      : target === 'patchlog'
        ? renderPatchlog(stage, data)
        : target === 'gallery'
          ? renderGallery(stage)
          : target === 'projects'
            ? renderProjects(stage, data)
            : target === 'tools'
              ? renderTools(stage)
              : renderDownloads(stage);
    syncHeaderSurface();
  };

  if (animate && changed && motionAllowed() && document.startViewTransition) {
    document.startViewTransition(render);
  } else {
    render();
  }
}

function applyLanguage() {
  document.documentElement.lang = state.lang;
  syncShellCopy();
  updateLamp();
  updateSeasonToggle();
  langMenu?.sync();
  currentView?.updateLang?.();
}

/* Boot */
state.theme = readStored('theme') === 'day' ? 'day' : 'night';
state.season = resolveSeason({ saved: readStored('season'), search: location.search });
state.lang = detectLang(readStored('lang'), navigator.languages?.length ? navigator.languages : [navigator.language]);
state.section = sectionFromLocation(location.pathname, location.hash);

setNavigator((section, options = {}) => {
  mountSection(section, { ...options, animate: options.animate ?? true });
});

applyTheme();
initHeader();
mobileMenu = initMobileMenu();
langMenu = initLangMenu(() => applyLanguage());

document.getElementById('lamp')?.addEventListener('click', toggleTheme);
document.getElementById('season-toggle')?.addEventListener('click', toggleSeason);

/* Single click handler for every internal [data-nav] link. */
document.addEventListener('click', event => {
  const link = event.target.closest('a[data-nav]');
  if (!link) return;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
  event.preventDefault();
  const target = link.dataset.nav;
  if (target === state.section) {
    mobileMenu?.close();
    window.scrollTo({ top: 0, behavior: motionAllowed() ? 'smooth' : 'instant' });
    return;
  }
  mountSection(target, { animate: true });
});

window.addEventListener('popstate', event => {
  const next = sectionFromLocation(location.pathname, location.hash);
  const data = event.state;
  // Reader history is an overlay on the originating view. Keep its DOM, draft and scroll position.
  if (next === state.section && data?.logReturn && !data.entry) {
    closeActiveOverlay(true);
    currentView?.restoreOrigin?.(data.logReturn);
    return;
  }
  if (next === 'patchlog' && data?.readerFrom === state.section && cachedLogDates()?.includes(data.entry)) {
    openReader(data.entry, { allDates: cachedLogDates(), restore: true });
    return;
  }
  mountSection(next, { replace: true, data, animate: false });
});
window.addEventListener('hashchange', () => {
  const next = sectionFromLocation(location.pathname, location.hash);
  mountSection(next, { replace: true, animate: false });
});
window.addEventListener('eytle:horror', () => {
  syncThemeColor();
  revealAll(stage);
});

document.documentElement.lang = state.lang;
syncShellCopy();
updateLamp();
updateSeasonToggle();
langMenu.sync();
const initialData = { ...history.state };
if (state.section === 'patchlog') {
  const date = new URLSearchParams(location.search).get('date');
  if (date !== null) initialData.entry = date;
}
mountSection(state.section, { replace: true, data: initialData, animate: false });
initAmbientMotion();
