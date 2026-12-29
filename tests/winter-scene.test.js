const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { pathToFileURL } = require('node:url');

const rootDir = path.resolve(__dirname, '..');
const forestSource = fs.readFileSync(path.join(rootDir, 'js/forest-scene.js'), 'utf8');

function createEventTarget() {
  const handlers = new Map();
  return {
    addEventListener(type, cb) {
      if (!handlers.has(type)) handlers.set(type, new Set());
      handlers.get(type).add(cb);
    },
    removeEventListener(type, cb) {
      handlers.get(type)?.delete(cb);
    },
    emit(type, event = {}) {
      for (const cb of [...(handlers.get(type) || [])]) cb(event);
    },
  };
}

function createClassList(...initial) {
  const set = new Set(initial);
  return {
    add: (...values) => values.forEach(v => set.add(v)),
    remove: (...values) => values.forEach(v => set.delete(v)),
    toggle: (v, force) => {
      const next = force === undefined ? !set.has(v) : Boolean(force);
      if (next) set.add(v); else set.delete(v);
      return next;
    },
    contains: v => set.has(v),
  };
}

function createMock2DContext(tracker) {
  const gradientStops = [];
  const state = { fillStyle: '', strokeStyle: '', globalAlpha: 1 };
  const makeGradient = () => ({
    addColorStop(_offset, color) {
      gradientStops.push(String(color));
      tracker?.colorStops?.push(String(color));
    },
  });
  const base = {
    gradientStops,
    arc(x, y, r) {
      assert.ok(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(r), `non-finite arc(${x},${y},${r})`);
      if (tracker) tracker.arcs++;
    },
    ellipse(x, y, rx, ry) {
      assert.ok(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(rx) && Number.isFinite(ry));
      if (tracker) tracker.ellipses++;
    },
    stroke() { if (tracker) tracker.strokes++; },
    fill() {
      if (tracker) {
        tracker.fills++;
        if (typeof state.fillStyle === 'string') tracker.fillStyles.add(state.fillStyle);
      }
    },
    fillRect() {
      if (tracker) {
        tracker.fillRects++;
        if (typeof state.fillStyle === 'string') tracker.fillStyles.add(state.fillStyle);
      }
    },
    drawImage() { if (tracker) tracker.draws++; },
    translate(x, y) {
      assert.ok(Number.isFinite(x) && Number.isFinite(y));
      if (tracker) tracker.translates.push([x, y]);
    },
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(Math.max(1, Math.round(w) * Math.round(h) * 4)) }),
    createLinearGradient: makeGradient,
    createRadialGradient: makeGradient,
    createPattern: () => ({}),
  };
  return new Proxy(base, {
    get(target, key) {
      if (key in state) return state[key];
      if (key in target) return target[key];
      return () => {};
    },
    set(target, key, value) {
      if (key in state) { state[key] = value; return true; }
      target[key] = value;
      return true;
    },
  });
}

function createForestHarness({
  theme = 'night',
  season,
  horror = false,
  reduced = false,
  banner = false,
} = {}) {
  const frames = new Map();
  const mutations = [];
  const intersections = [];
  let nextFrame = 1;
  const tracker = {
    contexts: 0, draws: 0, arcs: 0, ellipses: 0, strokes: 0, fills: 0, fillRects: 0,
    offscreenCanvases: 0, fillStyles: new Set(), colorStops: [], translates: [],
  };

  const dataset = { theme, section: 'about' };
  if (season !== undefined) dataset.season = season;
  const root = {
    classList: createClassList(...(horror ? ['site-horror'] : [])),
    dataset,
    clientWidth: 1280,
  };
  const cover = {
    classList: createClassList(...(banner ? ['page-banner'] : ['hero'])),
    isConnected: true,
    offsetHeight: 800,
    getBoundingClientRect: () => ({ left: 0, top: 0, right: 1280, bottom: 800, width: 1280, height: 800 }),
  };
  const stage = Object.assign(createEventTarget(), {
    querySelector: () => cover,
    contains: () => true,
  });

  const mainCtx = createMock2DContext(tracker);
  const canvas = Object.assign(createEventTarget(), {
    width: 1280,
    height: 800,
    hidden: false,
    dataset: {},
    style: {},
    classList: createClassList(),
    getContext() {
      tracker.contexts++;
      return mainCtx;
    },
  });

  const reducedMedia = Object.assign(createEventTarget(), { matches: reduced });
  const defaultMedia = Object.assign(createEventTarget(), { matches: false });

  const doc = Object.assign(createEventTarget(), {
    documentElement: root,
    hidden: false,
    createElement: tag => {
      if (tag === 'canvas') tracker.offscreenCanvases++;
      return { width: 0, height: 0, style: {}, getContext: () => createMock2DContext(tracker) };
    },
    getElementById: id => (id === 'stage' ? stage : canvas),
    querySelector: () => cover,
  });

  const win = Object.assign(createEventTarget(), {
    innerWidth: 1280,
    innerHeight: 800,
    scrollY: 0,
    devicePixelRatio: 1,
    matchMedia: q => (q.includes('prefers-reduced-motion') ? reducedMedia : defaultMedia),
  });

  class IntersectionObserver {
    constructor(cb) { this.cb = cb; intersections.push(this); }
    observe(target) { this.target = target; }
    unobserve() {}
  }
  class MutationObserver {
    constructor(cb) { this.cb = cb; mutations.push(this); }
    observe(target, opts) { this.target = target; this.opts = opts; }
  }

  const context = vm.createContext({
    window: win,
    document: doc,
    IntersectionObserver,
    MutationObserver,
    performance,
    globalThis: {},
    requestAnimationFrame: cb => { const id = nextFrame++; frames.set(id, cb); return id; },
    cancelAnimationFrame: id => frames.delete(id),
    setTimeout: cb => { const id = nextFrame++; frames.set(id, cb); return id; },
    clearTimeout: id => frames.delete(id),
  });
  context.globalThis = context;
  vm.runInContext(forestSource, context);

  return {
    context, root, win, doc, cover, canvas, tracker, frames, mutations, intersections, reducedMedia,
    tick(now = 100) {
      const batch = [...frames.values()];
      frames.clear();
      batch.forEach(cb => cb(now));
    },
    mutateRoot() {
      for (const m of mutations) {
        if (m.target === root) m.cb([]);
      }
    },
    activateHorror() {
      root.classList.add('site-horror');
      win.emit('eytle:horror');
    },
  };
}

test('forest-scene renders Winter Night & Winter Day with exact locked shoreMist tokens and observes data-season', () => {
  const h = createForestHarness({ theme: 'night', season: 'winter' });
  const rootObserver = h.mutations.find(m => m.target === h.root);
  assert.ok(rootObserver, 'root MutationObserver registered');
  assert.ok(rootObserver.opts.attributeFilter.includes('data-season'), 'observes data-season');
  assert.ok(rootObserver.opts.attributeFilter.includes('data-theme'), 'observes data-theme');

  assert.equal(h.canvas.hidden, false);
  assert.equal(h.canvas.dataset.season, 'winter');
  assert.ok(h.tracker.fillStyles.has('#090e16'), 'Winter Night shoreMist matches locked --paper-0 (#090e16)');

  // Advance frames in Winter Night (exercises snowfall + frozen lake + winter owl + ice glints)
  h.tick(100);
  h.tick(132);
  assert.ok(h.tracker.draws > 0);

  // Switch to Winter Day and verify exact shoreMist (#ecf1f5)
  const offscreenBeforeDay = h.tracker.offscreenCanvases;
  h.root.dataset.theme = 'day';
  h.mutateRoot();
  h.tick(164);
  assert.equal(h.canvas.dataset.season, 'winter');
  assert.ok(h.tracker.fillStyles.has('#ecf1f5'), 'Winter Day shoreMist matches locked --paper-0 (#ecf1f5)');
  const offscreenAfterDay = h.tracker.offscreenCanvases;
  assert.ok(offscreenAfterDay > offscreenBeforeDay, 'builds Winter Day plates');

  // Switch back to Winter Night: should hit themeCache without creating new offscreen plate canvases
  h.root.dataset.theme = 'night';
  h.mutateRoot();
  assert.equal(h.tracker.offscreenCanvases, offscreenAfterDay, 'Winter Night plates served from cache');

  // Switch season from winter -> default: must invalidate cache and rebuild default plates (#080f14)
  h.root.dataset.season = 'default';
  h.mutateRoot();
  assert.equal(h.canvas.dataset.season, 'default');
  assert.ok(h.tracker.offscreenCanvases > offscreenAfterDay, 'rebuilds plates when season changes');
  assert.ok(h.tracker.fillStyles.has('#080f14'), 'Default Night shoreMist matches #080f14');
});

test('forest-scene keeps every birch trunk position identical across default/winter and night/day switches', () => {
  const TRUNK_SHADES = new Set([
    '#152a38', '#192d3b', '#13232f',
    '#97a99d', '#6e8377', '#4c6156',
    '#142639', '#17283a', '#122030',
    '#8fa4b6', '#5d7589', '#3f5568',
  ]);
  const frames = new Map();
  const mutations = [];
  let nextFrame = 1;
  let activeTrunks = [];
  const root = { classList: createClassList(), dataset: { theme: 'night', season: 'default', section: 'about' }, clientWidth: 1280 };
  const cover = {
    classList: createClassList('hero'),
    isConnected: true,
    offsetHeight: 800,
    getBoundingClientRect: () => ({ left: 0, top: 0, right: 1280, bottom: 800, width: 1280, height: 800 }),
  };
  const stage = Object.assign(createEventTarget(), { querySelector: () => cover, contains: () => true });
  const makeRecordingCtx = () => {
    let curPath = [];
    const state = { fillStyle: '', strokeStyle: '', globalAlpha: 1 };
    const makeGrad = () => ({ addColorStop() {} });
    const base = {
      beginPath() { curPath = []; },
      moveTo(x, y) { curPath.push([Math.round(x * 100) / 100, Math.round(y * 100) / 100]); },
      lineTo(x, y) { curPath.push([Math.round(x * 100) / 100, Math.round(y * 100) / 100]); },
      fill() {
        // Trunk polygon trace starts at (base.lx, base.y + 8) with >=28 vertices; ignore far-bough curves (<=14)
        if (typeof state.fillStyle === 'string' && TRUNK_SHADES.has(state.fillStyle) && curPath.length >= 28) {
          activeTrunks.push([curPath[0][0], curPath[0][1], curPath[curPath.length - 1][0], curPath[curPath.length - 1][1]]);
        }
      },
      createImageData: (w, h) => ({ data: new Uint8ClampedArray(Math.max(1, Math.round(w) * Math.round(h) * 4)) }),
      createLinearGradient: makeGrad,
      createRadialGradient: makeGrad,
      createPattern: () => ({}),
    };
    return new Proxy(base, {
      get: (t, k) => (k in state ? state[k] : k in t ? t[k] : () => {}),
      set: (t, k, v) => { if (k in state) state[k] = v; else t[k] = v; return true; },
    });
  };
  const canvas = Object.assign(createEventTarget(), {
    width: 1280, height: 800, hidden: false, dataset: {}, style: {}, classList: createClassList(),
    getContext: () => makeRecordingCtx(),
  });
  const doc = Object.assign(createEventTarget(), {
    documentElement: root, hidden: false,
    createElement: () => ({ width: 0, height: 0, style: {}, getContext: () => makeRecordingCtx() }),
    getElementById: id => (id === 'stage' ? stage : canvas),
    querySelector: () => cover,
  });
  const media = Object.assign(createEventTarget(), { matches: false });
  const win = Object.assign(createEventTarget(), {
    innerWidth: 1280, innerHeight: 800, scrollY: 0, devicePixelRatio: 1,
    matchMedia: () => media,
  });
  const context = vm.createContext({
    window: win, document: doc, performance, globalThis: {},
    IntersectionObserver: class { observe() {} unobserve() {} },
    MutationObserver: class {
      constructor(cb) { this.cb = cb; mutations.push(this); }
      observe(target) { this.target = target; }
    },
    requestAnimationFrame: cb => { const id = nextFrame++; frames.set(id, cb); return id; },
    cancelAnimationFrame: id => frames.delete(id),
    setTimeout: () => 1, clearTimeout: () => {},
  });
  context.globalThis = context;
  vm.runInContext(forestSource, context);

  const defNight = activeTrunks.slice();
  const switchTo = (theme, season) => {
    activeTrunks = [];
    root.dataset.theme = theme;
    root.dataset.season = season;
    for (const m of mutations) if (m.target === root) m.cb([]);
    return activeTrunks.slice();
  };
  const defDay = switchTo('day', 'default');
  const winNight = switchTo('night', 'winter');
  const winDay = switchTo('day', 'winter');

  assert.ok(defNight.length >= 30, `expected >=30 birch trunks recorded, got ${defNight.length}`);
  assert.deepEqual(defDay, defNight, 'Default Day trunks match Default Night positions exactly');
  assert.deepEqual(winNight, defNight, 'Winter Night trunks match Default Night positions exactly');
  assert.deepEqual(winDay, defDay, 'Winter Day trunks match Default Day positions exactly');
});

test('forest-scene defaults safely when data-season is absent, supports winter banner, and stays inert under site-horror or reduced-motion', () => {
  const missing = createForestHarness({ theme: 'day' });
  assert.equal(missing.canvas.dataset.season, 'default');
  assert.ok(missing.tracker.fillStyles.has('#eeeee5'), 'Default Day shoreMist matches #eeeee5');

  const banner = createForestHarness({ theme: 'night', season: 'winter', banner: true });
  banner.tick(100);
  assert.equal(banner.canvas.dataset.season, 'winter');
  assert.equal(banner.canvas.hidden, false);

  const horrorInit = createForestHarness({ theme: 'night', season: 'winter', horror: true });
  assert.equal(horrorInit.tracker.contexts, 0, 'allocates zero contexts in initial winter horror');
  assert.equal(horrorInit.canvas.hidden, true);

  const live = createForestHarness({ theme: 'night', season: 'winter' });
  assert.equal(live.canvas.hidden, false);
  live.activateHorror();
  assert.equal(live.canvas.hidden, true);
  assert.equal(live.frames.size, 0);

  const reduced = createForestHarness({ theme: 'night', season: 'winter', reduced: true });
  assert.equal(reduced.tracker.contexts, 0, 'allocates zero contexts under prefers-reduced-motion');
  assert.equal(reduced.canvas.hidden, true);
});

test('forest-scene replaces nocturnal owl with winter peninsula fox in Winter Night while keeping owl in Classic Night', () => {
  const winterNight = createForestHarness({ theme: 'night', season: 'winter' });
  winterNight.tick(100);
  winterNight.tick(180);
  assert.ok(winterNight.tracker.fillStyles.has('#7b4532'), 'Winter Night draws the moonlit chestnut-russet winter fox');
  assert.ok(winterNight.tracker.fillStyles.has('#cad3dc'), 'Winter Night draws the fox moonlit silver-cream ruff/tail tip');
  assert.equal(winterNight.tracker.fillStyles.has('#dfa046'), false, 'Winter Night omits the classic owl');

  const classicNight = createForestHarness({ theme: 'night', season: 'default' });
  classicNight.tick(100);
  assert.ok(classicNight.tracker.fillStyles.has('#dfa046'), 'Classic Night preserves the perched owl');
  assert.equal(classicNight.tracker.fillStyles.has('#7b4532'), false, 'Classic Night never draws the winter fox');
});

test('forest-scene EytleForestLens paints Winter Night <-> Winter Day opposite portal without circular border and respects horror', () => {
  const h = createForestHarness({ theme: 'night', season: 'winter' });
  const lensTracker = {
    contexts: 0, draws: 0, arcs: 0, ellipses: 0, strokes: 0, fills: 0, fillRects: 0,
    fillStyles: new Set(), colorStops: [], translates: [],
  };
  const lensCtx = createMock2DContext(lensTracker);
  const lensCanvas = { width: 0, height: 0, style: {}, getContext: () => lensCtx };

  h.context.EytleForestLens.attach({ canvas: lensCanvas, hero: h.cover, size: 224 });
  h.context.EytleForestLens.update({ cx: 240, cy: 200, cr: 74, visible: true, season: 'winter' });

  assert.ok(lensTracker.draws > 0, 'lens renders opposite Winter Day plates');
  assert.equal(lensTracker.strokes, 0, 'winter lens draws no extra circular border');
  assert.ok(h.tracker.fillStyles.has('#ecf1f5'), 'opposite Winter Day plates built for Winter Night hero');

  const drawsBeforeHorror = lensTracker.draws;
  h.activateHorror();
  h.context.EytleForestLens.update({ cx: 260, cy: 200, cr: 74, visible: true, season: 'winter' });
  assert.equal(lensTracker.draws, drawsBeforeHorror, 'lens stays inert once site-horror activates');
});

test('ambient motion switches between warm upward pollen and winter downward snowfall while honoring all pause/horror guards', async () => {
  const saved = {
    window: globalThis.window,
    document: globalThis.document,
    matchMedia: globalThis.matchMedia,
    IntersectionObserver: globalThis.IntersectionObserver,
    MutationObserver: globalThis.MutationObserver,
    requestAnimationFrame: globalThis.requestAnimationFrame,
    cancelAnimationFrame: globalThis.cancelAnimationFrame,
  };

  try {
    const frames = new Map();
    let nextFrame = 1;
    const intersections = [];
    const mutations = [];
    const tracker = { arcs: 0, translates: [], colorStops: [], fillStyles: new Set(), draws: 0, strokes: 0, fills: 0, fillRects: 0, ellipses: 0 };
    const ctx = createMock2DContext(tracker);

    const root = { classList: createClassList(), dataset: { theme: 'night', season: 'default' }, clientWidth: 1280 };
    const hero = { classList: createClassList('hero') };
    const stage = Object.assign(createEventTarget(), { querySelector: sel => (sel === '.hero' ? hero : null) });
    const canvas = { width: 0, height: 0, hidden: false, getContext: () => ctx };
    const reducedMedia = Object.assign(createEventTarget(), { matches: false });
    const fineMedia = Object.assign(createEventTarget(), { matches: true });

    const doc = Object.assign(createEventTarget(), {
      documentElement: root,
      hidden: false,
      getElementById: id => (id === 'ambient-motes' ? canvas : id === 'stage' ? stage : null),
    });
    const win = Object.assign(createEventTarget(), {
      innerWidth: 1280,
      innerHeight: 800,
      devicePixelRatio: 1,
    });

    globalThis.window = win;
    globalThis.document = doc;
    globalThis.matchMedia = q => (q.includes('prefers-reduced-motion') ? reducedMedia : fineMedia);
    globalThis.IntersectionObserver = class {
      constructor(cb) { this.cb = cb; intersections.push(this); }
      observe(t) { this.target = t; }
      unobserve() {}
      disconnect() {}
    };
    globalThis.MutationObserver = class {
      constructor(cb) { this.cb = cb; mutations.push(this); }
      observe(t, opts) { this.target = t; this.opts = opts; }
      disconnect() {}
    };
    globalThis.requestAnimationFrame = cb => { const id = nextFrame++; frames.set(id, cb); return id; };
    globalThis.cancelAnimationFrame = id => frames.delete(id);

    const { state, emit } = await import(pathToFileURL(path.join(rootDir, 'js/core/state.js')).href);
    const { initAmbientMotion } = await import(pathToFileURL(path.join(rootDir, 'js/motion/ambient.js')).href);

    state.section = 'about';
    const ctrl = initAmbientMotion();
    const tick = now => {
      const batch = [...frames.values()];
      frames.clear();
      batch.forEach(cb => cb(now));
    };

    // Visible on hero -> starts default pollen (20 motes desktop, warm amber rgb)
    intersections.forEach(io => io.cb([{ target: hero, isIntersecting: true }]));
    assert.equal(canvas.hidden, false);
    tracker.arcs = 0;
    tracker.colorStops.length = 0;
    tick(100);
    assert.equal(tracker.arcs, 20, 'default desktop renders 20 pollen motes');
    assert.ok(tracker.colorStops.some(c => c.includes('242,206,148')), 'default night uses warm pollen palette');

    // Switch live to Winter Night -> 32 snowflakes drifting downward in cool ice-silver tones
    root.dataset.season = 'winter';
    emit('season', 'winter');
    tracker.arcs = 0;
    tracker.translates.length = 0;
    tracker.colorStops.length = 0;
    tick(116);
    assert.equal(tracker.arcs, 32, 'winter desktop renders 32 snowflakes/frost motes');
    assert.ok(
      tracker.colorStops.some(c => c.includes('242,246,250') || c.includes('188,214,238')),
      'Winter Night snowfall uses silver-pearl ice palette',
    );
    const yFrame1 = tracker.translates.map(([, y]) => y);

    tracker.translates.length = 0;
    tick(148); // +32ms
    const yFrame2 = tracker.translates.map(([, y]) => y);
    let movedDown = 0;
    for (let i = 0; i < Math.min(yFrame1.length, yFrame2.length); i++) {
      if (yFrame2[i] > yFrame1[i]) movedDown++;
    }
    assert.ok(movedDown >= 28, `expected winter flakes to drift downward (${movedDown}/32 moved down)`);

    // Winter Day uses alabaster snow-white + cool glacial-slate tones
    root.dataset.theme = 'day';
    tracker.colorStops.length = 0;
    tick(180);
    assert.ok(
      tracker.colorStops.some(c => c.includes('255,253,249') || c.includes('116,140,162')),
      'Winter Day snowfall uses snow-white & glacial-slate palette',
    );

    // BFcache pagehide/pageshow
    win.emit('pagehide');
    assert.equal(frames.size, 0);
    assert.equal(canvas.hidden, true);
    win.emit('pageshow');
    assert.equal(frames.size, 1);
    assert.equal(canvas.hidden, false);

    // Off-hero pause
    intersections.forEach(io => io.cb([{ target: hero, isIntersecting: false }]));
    assert.equal(frames.size, 0);
    assert.equal(canvas.hidden, true);
    intersections.forEach(io => io.cb([{ target: hero, isIntersecting: true }]));
    assert.equal(frames.size, 1);

    // Non-about section pause
    state.section = 'projects';
    ctrl.sync();
    assert.equal(frames.size, 0);
    state.section = 'about';
    ctrl.sync();
    assert.equal(frames.size, 1);

    // Hidden tab pause
    doc.hidden = true;
    doc.emit('visibilitychange');
    assert.equal(frames.size, 0);
    doc.hidden = false;
    doc.emit('visibilitychange');
    assert.equal(frames.size, 1);

    // Site-horror immediate stop
    root.classList.add('site-horror');
    win.emit('eytle:horror');
    assert.equal(frames.size, 0);
    assert.equal(canvas.hidden, true);

    ctrl.destroy();
  } finally {
    Object.assign(globalThis, saved);
  }
});

test('hero-lens mirrors data-season alongside opposite data-theme and passes season to EytleForestLens', async () => {
  const saved = {
    window: globalThis.window,
    document: globalThis.document,
    matchMedia: globalThis.matchMedia,
    MutationObserver: globalThis.MutationObserver,
    requestAnimationFrame: globalThis.requestAnimationFrame,
    cancelAnimationFrame: globalThis.cancelAnimationFrame,
    EytleForestLens: globalThis.EytleForestLens,
    Element: globalThis.Element,
  };

  try {
    const frames = new Map();
    let nextFrame = 1;
    const mutations = [];
    const bridgeCalls = [];

    const root = { classList: createClassList(), dataset: { theme: 'night', season: 'winter' } };
    const doc = Object.assign(createEventTarget(), {
      documentElement: root,
      hidden: false,
      elementFromPoint: () => null,
    });
    const win = Object.assign(createEventTarget(), { innerWidth: 1280, innerHeight: 800 });
    const reducedMedia = Object.assign(createEventTarget(), { matches: false });

    globalThis.window = win;
    globalThis.document = doc;
    globalThis.matchMedia = () => reducedMedia;
    globalThis.Element = class FakeElement {
      closest() { return null; }
    };
    globalThis.MutationObserver = class {
      constructor(cb) { this.cb = cb; mutations.push(this); }
      observe(t, opts) { this.target = t; this.opts = opts; }
      disconnect() {}
    };
    globalThis.requestAnimationFrame = cb => { const id = nextFrame++; frames.set(id, cb); return id; };
    globalThis.cancelAnimationFrame = id => frames.delete(id);
    globalThis.EytleForestLens = {
      attach(args) { bridgeCalls.push({ op: 'attach', ...args }); },
      update(args) { bridgeCalls.push({ op: 'update', ...args }); },
      detach(c) { bridgeCalls.push({ op: 'detach', canvas: c }); },
    };

    const { emit } = await import(pathToFileURL(path.join(rootDir, 'js/core/state.js')).href);
    const { mountHeroLens, oppositeTheme, normalizeSeason } = await import(pathToFileURL(path.join(rootDir, 'js/components/hero-lens.js')).href);

    assert.equal(oppositeTheme('day'), 'night');
    assert.equal(oppositeTheme('night'), 'day');
    assert.equal(oppositeTheme('unknown'), 'day');
    assert.equal(normalizeSeason('winter'), 'winter');
    assert.equal(normalizeSeason('default'), 'default');
    assert.equal(normalizeSeason(undefined), 'default');

    const hero = {
      isConnected: true,
      clientHeight: 800,
      getBoundingClientRect: () => ({ left: 0, top: 0, right: 1280, bottom: 800, width: 1280, height: 800 }),
    };
    const styleProps = new Map();
    const lensEl = {
      dataset: {},
      style: { visibility: 'hidden', setProperty: (k, v) => styleProps.set(k, v) },
    };
    const sceneCanvas = {};

    const handle = mountHeroLens(hero, { lensEl, sceneCanvas });

    // Initial sync: Winter Night -> lens shows opposite Day + mirrored Winter
    assert.equal(lensEl.dataset.theme, 'day');
    assert.equal(lensEl.dataset.season, 'winter');

    const obs = mutations.find(m => m.target === root);
    assert.ok(obs?.opts.attributeFilter.includes('data-season'), 'hero-lens observes data-season');

    // Move pointer into hero to open lens and verify bridge receives season='winter'
    const hit = new globalThis.Element();
    win.emit('pointermove', { pointerType: 'mouse', clientX: 300, clientY: 220, target: hit });
    const runFrame = t => {
      const batch = [...frames.values()];
      frames.clear();
      batch.forEach(cb => cb(t));
    };
    runFrame(16);
    runFrame(48);
    const openUpdate = [...bridgeCalls].reverse().find(c => c.op === 'update' && c.visible);
    assert.ok(openUpdate, 'lens opened and pushed update to EytleForestLens');
    assert.equal(openUpdate.season, 'winter');

    // Live season toggle to default updates both lensEl.dataset.season and active bridge
    root.dataset.season = 'default';
    emit('season', 'default');
    assert.equal(lensEl.dataset.season, 'default');
    const afterDefault = [...bridgeCalls].reverse().find(c => c.op === 'update' && c.visible);
    assert.equal(afterDefault.season, 'default');

    // Live theme toggle to day flips lensEl.dataset.theme -> night
    root.dataset.theme = 'day';
    obs.cb([]);
    assert.equal(lensEl.dataset.theme, 'night');

    // Site-horror collapses lens cleanly
    root.classList.add('site-horror');
    win.emit('eytle:horror');
    assert.equal(lensEl.style.visibility, 'hidden');

    handle.destroy();
  } finally {
    Object.assign(globalThis, saved);
  }
});
