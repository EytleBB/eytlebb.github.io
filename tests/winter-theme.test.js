const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { pathToFileURL } = require('node:url');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const iconsFilename = path.resolve(root, 'js/site-icons.js');
const iconsSource = fs.readFileSync(iconsFilename, 'utf8');
const morphDriverURL = pathToFileURL(path.resolve(root, 'js/vendor/morphicons-1.7.1/dom.js')).href;

function extractInlinePrePaintScript(html) {
  const match = html.match(/<script>\s*(\/\* Apply the saved theme[\s\S]*?)<\/script>/);
  assert.ok(match, 'index.html must contain the synchronous pre-paint inline script');
  return match[1];
}

function runPrePaint({ search = '', storage = new Map(), throwStorage = false, now = new Date(2026, 11, 28), horror = false, languages = ['zh-CN'] } = {}) {
  const html = read('index.html');
  const script = extractInlinePrePaintScript(html);
  const meta = { content: '#080f14' };
  const classes = new Set(horror ? ['site-horror'] : []);
  const documentElement = {
    lang: 'zh',
    dataset: { theme: 'night', season: 'default' },
    classList: { contains: name => classes.has(name) },
  };
  const FixedDate = class extends Date {
    constructor(...args) {
      super(...(args.length ? args : [now.getTime()]));
    }
  };
  const context = {
    URLSearchParams,
    Date: FixedDate,
    location: { search },
    navigator: { languages, language: languages[0] || 'en' },
    localStorage: {
      getItem(key) {
        if (throwStorage) throw new Error('storage blocked');
        return storage.has(key) ? storage.get(key) : null;
      },
    },
    document: {
      documentElement,
      querySelector(selector) {
        return selector === 'meta[name="theme-color"]' ? meta : null;
      },
    },
  };
  vm.runInNewContext(script, context);
  return { documentElement, meta };
}

function createDomEnv({ search = '', pathname = '/', hash = '', horror = false, storage = new Map(), historyState = { section: 'about' } } = {}) {
  const classes = new Set(horror ? ['site-horror'] : []);
  const meta = { content: '#080f14' };
  const attrs = new Map();
  const makeHolder = () => ({
    _html: '',
    get innerHTML() { return this._html; },
    set innerHTML(val) { this._html = String(val); },
    querySelector(sel) {
      if (sel === 'svg' && this._html.includes('<svg')) return { dataset: {} };
      return null;
    },
  });
  const makeButton = (id) => ({
    id,
    title: '',
    attrs: new Map(),
    setAttribute(name, val) { this.attrs.set(name, String(val)); },
    getAttribute(name) { return this.attrs.get(name) ?? null; },
  });
  const nodes = {
    'lamp-ico': makeHolder(),
    'lamp-tx': { textContent: '' },
    lamp: makeButton('lamp'),
    'season-ico': makeHolder(),
    'season-tx': { textContent: '' },
    'season-toggle': makeButton('season-toggle'),
  };
  const location = { pathname, search, hash };
  const replaceCalls = [];
  const history = {
    state: historyState,
    replaceState(nextState, _title, url) {
      history.state = nextState;
      replaceCalls.push({ state: nextState, url });
      const parsed = new URL(url, 'https://eytle.cn');
      location.pathname = parsed.pathname;
      location.search = parsed.search;
      location.hash = parsed.hash;
    },
  };
  const localStorage = {
    getItem: key => (storage.has(key) ? storage.get(key) : null),
    setItem: (key, val) => { storage.set(key, String(val)); },
  };
  const document = {
    documentElement: {
      dataset: { theme: 'night', season: 'default' },
      classList: {
        contains: name => classes.has(name),
        add: name => classes.add(name),
        remove: name => classes.delete(name),
      },
    },
    getElementById: id => nodes[id] || null,
    querySelector: sel => (sel === 'meta[name="theme-color"]' ? meta : null),
  };
  const icons = {
    markup: name => `<svg data-icon="${name}"><path d="M0 0"></path></svg>`,
    set: (svg, name) => { svg.dataset.icon = name; },
  };
  return { document, location, history, localStorage, meta, nodes, classes, attrs, replaceCalls, icons };
}

test('resolveSeason and isWinterDate enforce URL > storage > calendar default across all 12 months', async () => {
  const { resolveSeason, isWinterDate } = await import('../js/core/theme.js');

  for (let month = 0; month < 12; month++) {
    const expected = (month === 11 || month <= 1) ? 'winter' : 'default';
    const sample = new Date(2026, month, 15);
    assert.equal(isWinterDate(sample), expected === 'winter', `month ${month}`);
    assert.equal(resolveSeason({ saved: null, search: '', now: sample }), expected, `calendar default month ${month}`);
  }
  assert.equal(isWinterDate('not-a-date'), false);

  const winterDay = new Date(2026, 11, 28); // Dec
  const summerDay = new Date(2026, 6, 15);  // Jul

  // Storage overrides calendar default in both directions
  assert.equal(resolveSeason({ saved: 'default', search: '', now: winterDay }), 'default');
  assert.equal(resolveSeason({ saved: 'winter', search: '', now: summerDay }), 'winter');

  // URL preview overrides storage and calendar default
  assert.equal(resolveSeason({ saved: 'default', search: '?season=winter', now: summerDay }), 'winter');
  assert.equal(resolveSeason({ saved: 'winter', search: '?season=default', now: winterDay }), 'default');

  // Invalid query/storage values fall back cleanly to next tier
  assert.equal(resolveSeason({ saved: 'winter', search: '?season=autumn', now: summerDay }), 'winter');
  assert.equal(resolveSeason({ saved: 'bogus', search: '?season=autumn', now: winterDay }), 'winter');
  assert.equal(resolveSeason({ saved: 'bogus', search: '?season=autumn', now: summerDay }), 'default');
});

test('themeColorFor covers every (theme, season) pair and horror override', async () => {
  const { THEME_COLORS, themeColorFor } = await import('../js/core/theme.js');

  assert.equal(THEME_COLORS.default.night, '#080f14');
  assert.equal(THEME_COLORS.default.day, '#eeeee5');
  assert.equal(THEME_COLORS.winter.night, '#090e16');
  assert.equal(THEME_COLORS.winter.day, '#ecf1f5');
  assert.equal(THEME_COLORS.horror, '#090508');

  assert.equal(themeColorFor('night', 'default', false), '#080f14');
  assert.equal(themeColorFor('day', 'default', false), '#eeeee5');
  assert.equal(themeColorFor('night', 'winter', false), '#090e16');
  assert.equal(themeColorFor('day', 'winter', false), '#ecf1f5');
  assert.equal(themeColorFor('day', 'winter', true), '#090508');
  assert.equal(themeColorFor('night', 'default', true), '#090508');
});

test('index.html pre-paint inline script matches resolveSeason, theme-color, and private-storage fallback', () => {
  const dec = new Date(2026, 11, 28);
  const jul = new Date(2026, 6, 15);

  // Calendar winter default in December (night + day)
  const wNight = runPrePaint({ now: dec });
  assert.equal(wNight.documentElement.dataset.theme, 'night');
  assert.equal(wNight.documentElement.dataset.season, 'winter');
  assert.equal(wNight.meta.content, '#090e16');

  const wDay = runPrePaint({ now: dec, storage: new Map([['theme', 'day']]) });
  assert.equal(wDay.documentElement.dataset.theme, 'day');
  assert.equal(wDay.documentElement.dataset.season, 'winter');
  assert.equal(wDay.meta.content, '#ecf1f5');

  // Summer default
  const sNight = runPrePaint({ now: jul });
  assert.equal(sNight.documentElement.dataset.season, 'default');
  assert.equal(sNight.meta.content, '#080f14');

  const sDay = runPrePaint({ now: jul, storage: new Map([['theme', 'day']]) });
  assert.equal(sDay.documentElement.dataset.season, 'default');
  assert.equal(sDay.meta.content, '#eeeee5');

  // URL preview beats saved storage
  const qWinter = runPrePaint({ now: jul, search: '?season=winter', storage: new Map([['season', 'default']]) });
  assert.equal(qWinter.documentElement.dataset.season, 'winter');
  assert.equal(qWinter.meta.content, '#090e16');

  const qDefault = runPrePaint({ now: dec, search: '?season=default', storage: new Map([['season', 'winter']]) });
  assert.equal(qDefault.documentElement.dataset.season, 'default');
  assert.equal(qDefault.meta.content, '#080f14');

  // Blocked localStorage still evaluates URL + calendar + lang + theme-color without throwing
  const privateWinter = runPrePaint({ now: dec, throwStorage: true, languages: ['ko-KR'] });
  assert.equal(privateWinter.documentElement.dataset.season, 'winter');
  assert.equal(privateWinter.documentElement.lang, 'ko');
  assert.equal(privateWinter.meta.content, '#090e16');

  // Horror mode keeps dark crimson theme-color even in winter day
  const horrorDay = runPrePaint({ now: dec, horror: true, storage: new Map([['theme', 'day']]) });
  assert.equal(horrorDay.documentElement.dataset.theme, 'day');
  assert.equal(horrorDay.documentElement.dataset.season, 'winter');
  assert.equal(horrorDay.meta.content, '#090508');
});

test('toggleSeason persists preference, clears ?season from URL, updates DOM/ARIA/meta, and emits season', async t => {
  const { state, on } = await import('../js/core/state.js');
  const { applyTheme, toggleSeason, toggleTheme, syncThemeColor } = await import('../js/core/theme.js');

  const prev = {
    document: globalThis.document,
    location: globalThis.location,
    history: globalThis.history,
    localStorage: globalThis.localStorage,
    EytleIcons: globalThis.EytleIcons,
    state: { ...state },
  };
  const storage = new Map();
  const env = createDomEnv({
    pathname: '/patchlog',
    search: '?season=winter&date=2026-10-01',
    hash: '',
    storage,
    historyState: { section: 'patchlog', entry: '2026-10-01' },
  });
  Object.assign(globalThis, {
    document: env.document,
    location: env.location,
    history: env.history,
    localStorage: env.localStorage,
    EytleIcons: env.icons,
  });
  t.after(() => {
    for (const [key, val] of Object.entries(prev)) {
      if (key === 'state') continue;
      if (val === undefined) delete globalThis[key];
      else globalThis[key] = val;
    }
    Object.assign(state, prev.state);
  });

  const seasonEvents = [];
  const themeEvents = [];
  const offSeason = on('season', val => seasonEvents.push(val));
  const offTheme = on('theme', val => themeEvents.push(val));
  t.after(() => { offSeason(); offTheme(); });

  state.lang = 'zh';
  state.theme = 'night';
  state.season = 'winter';
  applyTheme();

  assert.equal(env.document.documentElement.dataset.season, 'winter');
  assert.equal(env.meta.content, '#090e16');
  assert.equal(env.nodes['season-toggle'].getAttribute('aria-pressed'), 'true');
  assert.equal(env.nodes['season-tx'].textContent, '冬季主题');
  assert.equal(env.nodes['season-toggle'].title, '关闭冬季主题');
  assert.match(env.nodes['season-ico'].innerHTML, /data-icon="snowflake"/);

  // Toggle winter -> default: persists, strips ?season, keeps ?date and history.state, emits 'season'
  await toggleSeason();
  assert.equal(state.season, 'default');
  assert.equal(storage.get('season'), 'default');
  assert.equal(env.document.documentElement.dataset.season, 'default');
  assert.equal(env.meta.content, '#080f14');
  assert.equal(env.nodes['season-toggle'].getAttribute('aria-pressed'), 'false');
  assert.equal(env.nodes['season-tx'].textContent, '冬季主题');
  assert.equal(env.nodes['season-toggle'].title, '开启冬季主题');
  assert.equal(env.location.search, '?date=2026-10-01');
  assert.equal(env.replaceCalls.length, 1);
  assert.deepEqual(env.replaceCalls[0].state, { section: 'patchlog', entry: '2026-10-01' });
  assert.deepEqual(seasonEvents, ['default']);

  // Toggle default -> winter again (no ?season in URL -> no extra replaceState)
  await toggleSeason();
  assert.equal(state.season, 'winter');
  assert.equal(storage.get('season'), 'winter');
  assert.equal(env.replaceCalls.length, 1);
  assert.equal(env.meta.content, '#090e16');
  assert.deepEqual(seasonEvents, ['default', 'winter']);

  // Toggle night -> day while staying in winter
  await toggleTheme();
  assert.equal(state.theme, 'day');
  assert.equal(state.season, 'winter');
  assert.equal(env.document.documentElement.dataset.theme, 'day');
  assert.equal(env.document.documentElement.dataset.season, 'winter');
  assert.equal(env.meta.content, '#ecf1f5');
  assert.deepEqual(themeEvents, ['day']);

  // Horror activation overrides theme-color without touching data-theme or data-season
  env.classes.add('site-horror');
  syncThemeColor();
  assert.equal(env.meta.content, '#090508');
  assert.equal(env.document.documentElement.dataset.theme, 'day');
  assert.equal(env.document.documentElement.dataset.season, 'winter');

  // Language switches refresh constant accessible name and state-aware tooltip in zh / en / ko
  env.classes.delete('site-horror');
  const { updateSeasonToggle } = await import('../js/core/theme.js');
  state.season = 'winter';
  state.lang = 'en';
  updateSeasonToggle();
  assert.equal(env.nodes['season-tx'].textContent, 'Winter theme');
  assert.equal(env.nodes['season-toggle'].title, 'Disable winter theme');
  assert.equal(env.nodes['season-toggle'].getAttribute('aria-pressed'), 'true');

  state.season = 'default';
  state.lang = 'ko';
  updateSeasonToggle();
  assert.equal(env.nodes['season-tx'].textContent, '겨울 테마');
  assert.equal(env.nodes['season-toggle'].title, '겨울 테마 켜기');
  assert.equal(env.nodes['season-toggle'].getAttribute('aria-pressed'), 'false');
});

test('toggleSeason uses circular View Transition or .theme-wipe fallback when motion is allowed', async t => {
  const { state } = await import('../js/core/state.js');
  const { REDUCED_MOTION } = await import('../js/core/dom.js');
  const { toggleSeason } = await import('../js/core/theme.js');

  const prev = {
    document: globalThis.document,
    window: globalThis.window,
    location: globalThis.location,
    history: globalThis.history,
    localStorage: globalThis.localStorage,
    EytleIcons: globalThis.EytleIcons,
    reduced: REDUCED_MOTION.matches,
    state: { ...state },
  };
  const storage = new Map();
  const env = createDomEnv({ storage });
  env.nodes['season-toggle'].getBoundingClientRect = () => ({ left: 100, top: 10, width: 32, height: 32 });

  const appended = [];
  env.document.body = { appendChild: el => appended.push(el) };
  env.document.createElement = () => ({
    className: '',
    style: { props: {}, setProperty(k, v) { this.props[k] = v; } },
    animate: () => ({ finished: Promise.resolve() }),
    removed: false,
    remove() { this.removed = true; },
  });

  Object.assign(globalThis, {
    document: env.document,
    window: { innerWidth: 1280, innerHeight: 720 },
    location: env.location,
    history: env.history,
    localStorage: env.localStorage,
    EytleIcons: env.icons,
  });
  REDUCED_MOTION.matches = false;
  t.after(() => {
    REDUCED_MOTION.matches = prev.reduced;
    for (const [key, val] of Object.entries(prev)) {
      if (key === 'state' || key === 'reduced') continue;
      if (val === undefined) delete globalThis[key];
      else globalThis[key] = val;
    }
    Object.assign(state, prev.state);
  });

  // Fallback wipe without startViewTransition: winter -> default creates .theme-wipe.to-default
  state.theme = 'night';
  state.season = 'winter';
  await toggleSeason();
  assert.equal(state.season, 'default');
  assert.equal(appended.length, 1);
  assert.equal(appended[0].className, 'theme-wipe to-default');
  assert.equal(appended[0].removed, true);

  // View Transition path: default -> winter adds/removes .theme-changing and animates root
  let transitionAnimated = false;
  env.document.startViewTransition = fn => {
    fn();
    return { ready: Promise.resolve(), finished: Promise.resolve() };
  };
  env.document.documentElement.animate = (_keyframes, opts) => {
    assert.equal(opts.pseudoElement, '::view-transition-new(root)');
    assert.equal(env.classes.has('theme-changing'), true);
    transitionAnimated = true;
    return { finished: Promise.resolve() };
  };
  await toggleSeason();
  assert.equal(state.season, 'winter');
  assert.equal(transitionAnimated, true);
  assert.equal(env.classes.has('theme-changing'), false);
});

test('router preserves ?season across section URLs and stripQueryParam removes only the target key', async () => {
  const { sectionUrl, stripQueryParam } = await import('../js/core/router.js');

  assert.equal(sectionUrl('about', '?season=winter'), '/?season=winter');
  assert.equal(sectionUrl('projects', '?season=winter'), '/projects?season=winter');
  assert.equal(sectionUrl('patchlog', '?season=winter', '2026-12-28'), '/patchlog?season=winter&date=2026-12-28');
  assert.equal(sectionUrl('patchlog', '?season=default&date=2026-01-01', null), '/patchlog?season=default');

  assert.equal(stripQueryParam('?season=winter', 'season'), '');
  assert.equal(stripQueryParam('?season=winter&date=2026-12-28', 'season'), '?date=2026-12-28');
  assert.equal(stripQueryParam('?date=2026-12-28', 'season'), null);
  assert.equal(stripQueryParam('', 'season'), null);
});

test('trilingual winter copy keys are complete in zh, en, and ko', async () => {
  const { COPY, translate } = await import('../js/core/i18n.js');

  assert.deepEqual(COPY.winterTheme, ['冬季主题', 'Winter theme', '겨울 테마']);
  assert.deepEqual(COPY.winterOn, ['开启冬季主题', 'Enable winter theme', '겨울 테마 켜기']);
  assert.deepEqual(COPY.winterOff, ['关闭冬季主题', 'Disable winter theme', '겨울 테마 끄기']);

  for (const key of ['winterTheme', 'winterOn', 'winterOff']) {
    for (const lang of ['zh', 'en', 'ko']) {
      const value = translate(lang, ...COPY[key]);
      assert.equal(typeof value, 'string');
      assert.ok(value.length > 0, `${key} in ${lang} must be non-empty`);
    }
  }
});

test('snowflake icon is a single 24x24 path and Morphicons transitions stay finite and settle cleanly', async t => {
  const frames = new Map();
  let next = 0;
  let time = 0;
  const previous = [globalThis.requestAnimationFrame, globalThis.cancelAnimationFrame];
  globalThis.requestAnimationFrame = callback => { frames.set(++next, callback); return next; };
  globalThis.cancelAnimationFrame = id => frames.delete(id);
  t.after(() => {
    for (const [index, name] of ['requestAnimationFrame', 'cancelAnimationFrame'].entries()) {
      if (previous[index]) globalThis[name] = previous[index];
      else delete globalThis[name];
    }
  });

  const motion = { matches: false, addEventListener() {} };
  const document = { body: {}, hidden: false, addEventListener() {} };
  const window = { matchMedia: () => motion, addEventListener() {} };
  let removed;
  new vm.Script(iconsSource, {
    filename: iconsFilename,
    importModuleDynamically: vm.constants.USE_MAIN_CONTEXT_DEFAULT_LOADER,
  }).runInNewContext({
    window,
    document,
    MutationObserver: class {
      constructor(cb) { removed = cb; }
      observe() {}
    },
  });

  const api = window.EytleIcons;
  const html = api.markup('snowflake');
  assert.match(html, /viewBox="0 0 24 24"/);
  assert.match(html, /aria-hidden="true"/);
  assert.match(html, /focusable="false"/);
  assert.equal((html.match(/<path /g) || []).length, 1);

  const canonical = name => api.markup(name).match(/<path d="([^"]+)"/)[1];
  await import(morphDriverURL);
  await new Promise(resolve => setImmediate(resolve));

  for (const pair of [['snowflake', 'sun'], ['sun', 'snowflake'], ['snowflake', 'moon']]) {
    const attrs = { d: canonical(pair[0]) };
    const pathEl = { getAttribute: k => attrs[k], setAttribute: (k, v) => { attrs[k] = v; } };
    const svg = { dataset: {}, isConnected: true, querySelector: () => pathEl };
    api.set(svg, pair[1]);
    assert.equal(frames.size, 1);
    for (let i = 0; frames.size && i < 240; i++) {
      time += 16;
      const cbs = [...frames.values()];
      frames.clear();
      cbs.forEach(cb => cb(time));
      assert.doesNotMatch(attrs.d, /NaN|Infinity/);
    }
    assert.equal(frames.size, 0, 'Morphicons animation must stop requesting frames at rest');
    assert.equal(attrs.d, canonical(pair[1]));
    svg.isConnected = false;
    removed([{ removedNodes: [svg] }]);
  }
});

test('index.html preserves horror script ordering, header control placement, and winter asset versions', () => {
  const html = read('index.html');
  assert.match(html, /<html lang="zh" data-theme="night" data-season="default" data-horror-surface="site" data-section="about">/);

  const horrorStateIdx = html.indexOf('js/site-horror-state.js');
  const firstCssIdx = html.indexOf('<link rel="stylesheet"');
  assert.ok(horrorStateIdx > -1 && horrorStateIdx < firstCssIdx, 'site-horror-state.js must stay before first stylesheet');

  // Horror assets remain untouched
  assert.match(html, /css\/site-horror\.css\?v=horror-intensity-20261003/);
  assert.match(html, /js\/site-horror\.js\?v=aftereffects-20261003/);
  assert.match(html, /js\/site-horror-aftereffects\.js\?v=aftereffects-20261003/);
  assert.doesNotMatch(html, /eytleHorror\.activate\(/);

  // #season-toggle sits inside .header-tools immediately before #lamp
  const toolsMatch = html.match(/<div class="header-tools">([\s\S]*?)<\/div>\s*<\/div>\s*<\/header>/);
  assert.ok(toolsMatch, 'header-tools block must exist');
  const tools = toolsMatch[1];
  const seasonIdx = tools.indexOf('id="season-toggle"');
  const lampIdx = tools.indexOf('id="lamp"');
  assert.ok(seasonIdx > -1 && lampIdx > seasonIdx, '#season-toggle must appear inside .header-tools before #lamp');
  assert.match(tools, /<button class="icon-button season-toggle" id="season-toggle" type="button" aria-pressed="false"><span id="season-ico" aria-hidden="true"><\/span><span class="visually-hidden" id="season-tx"><\/span><\/button>/);

  // Modified assets carry winter version tag
  assert.match(html, /css\/tokens\.css\?v=winter-20261228/);
  assert.match(html, /js\/site-icons\.js\?v=winter-20261228/);
  assert.match(html, /js\/forest-scene\.js\?v=winter-20261228/);
  assert.match(html, /js\/app\.js\?v=winter-20261228/);
});
