/*
 * Hand-Crafted Screenprint Birch Forest Engine — Firewatch / Nordic woodblock
 * multi-plane illustration on HTML5 Canvas 2D (zero bitmap assets, zero external libs).
 *
 * Craft architecture
 * - Trunks: smooth continuous curved longitudinal shading ribbons following each leaning
 *   cubic spine (zero segment stair-stepping, organic woodblock terminator edge, reflected
 *   bounce rim, core shadow, mid plate, lit bark, sunlit rim), fissured basal rhytidome
 *   with diamond furrows & inner cork, foreshortened wrapping lenticels, branch-collar
 *   chevrons, eyebrow knots, papery peel curls and hairline bark striations.
 * - Crowns: Catmull-Rom tapered boughs with secondary/tertiary twigs woven through airy
 *   multi-layer botanical Betula pendula leaf sprays (no geometric puffballs), sunlit leaf
 *   catches, sky negative space, and breeze-swept weeping strands with catkins.
 * - Landscape & lake: tree-crowned boreal ridges, soft watercolor lunar maria, feathered
 *   crepuscular shafts, inter-plane drifting fog, opaque-composited silky mirror lake
 *   (zero X-ray layer bleed) with 120-slice ripple displacement, floating golden leaves,
 *   waterline shimmer, mossy peninsula (visit-varied fallen birch log with bracket fungi
 *   or mossy glacial boulders & weathered stump), arching ferns, pebbles and swaying reeds.
 * - Print texture: tileable ink-density mottle (dark ink pooling + paper-skip) applied per
 *   plate, plus cotton-paper grain over the finished frame.
 *
 * Every visit seeds a new composition (stable across Day/Night and resize). Rendering pauses
 * off-cover, in hidden tabs, under prefers-reduced-motion, and allocates nothing in site-horror.
 */
(() => {
  'use strict';

  const canvas = document.getElementById('forest-scene');
  if (!canvas) return;

  const root = document.documentElement;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const coarsePointer = window.matchMedia('(pointer: coarse)');
  const mobileQuery = window.matchMedia('(max-width: 759px)');

  let ctx = null;
  let failed = false;
  let frameId = 0;
  let lastNow = 0;
  let sceneTime = 0;
  let cover = null;
  let coverVisible = false;
  let coverIsBanner = false;
  let viewW = 1;
  let viewH = 1;
  let dpr = 1;
  let builtKey = '';
  let builtDims = '';
  let resizeStamp = 0;
  let resizeTimer = 0;

  const pointerTarget = { x: 0, y: 0 };
  const pointer = { x: 0, y: 0 };
  let scrollTarget = 0;
  let scroll = 0;

  const plates = {
    sky: null, ridges: null, farForest: null, midForest: null, nearForest: null,
    bank: null, reflection: null, fog: null, grain: null, mottleDark: null, mottleLight: null,
    snowNight: null, snowDayLight: null, snowDaySoft: null,
  };
  const themeCache = { dims: '', season: '', day: null, night: null };
  const lens = {
    canvas: null, ctx: null, hero: null, size: 224,
    cx: -200, cy: -200, cr: 0, visible: false, season: '',
  };
  const scene = {
    bleed: 48, pw: 1, ph: 1, waterY: 1, lightX: 0, lightY: 0, rBase: 1, breeze: 1,
    reeds: [], clouds: [], shafts: [], fireflies: [], windLines: [], twinkles: [], waterLeaves: [],
    owl: null, fox: null, flock: null, flockRng: null, lastDay: null, lastSeason: null,
  };
  let leaves = [];
  let snow = [];
  const ripples = [];

  function currentSeason() {
    return root.dataset?.season === 'winter' ? 'winter' : 'default';
  }

  // Fresh organic composition per page visit; identical across Day/Night toggles & resizes.
  const visitSeed = (Math.floor(Math.random() * 0x7fffffff) ^ (Date.now() & 0x7fffffff)) >>> 0;

  /* ------------------------------------------------------------------ */
  /* Math & colour helpers                                               */
  /* ------------------------------------------------------------------ */
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const TAU = Math.PI * 2;

  function mulberry32(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function valueNoise1D(x, seed) {
    const i = Math.floor(x);
    const f = x - i;
    const u = f * f * (3 - 2 * f);
    const h = n => {
      let s = Math.imul((n ^ seed) | 0, 374761393) + 668265263;
      s = Math.imul(s ^ (s >>> 13), 1274126177);
      return ((s ^ (s >>> 16)) >>> 0) / 4294967296;
    };
    return h(i) * (1 - u) + h(i + 1) * u;
  }

  const hexCache = new Map();
  function hexRgb(hex) {
    let c = hexCache.get(hex);
    if (!c) {
      const h = hex.replace('#', '');
      c = [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
      hexCache.set(hex, c);
    }
    return c;
  }
  function mixHex(a, b, t) {
    const A = hexRgb(a);
    const B = hexRgb(b);
    const out = [0, 1, 2].map(i => Math.round(A[i] + (B[i] - A[i]) * t));
    return `#${out.map(v => clamp(v, 0, 255).toString(16).padStart(2, '0')).join('')}`;
  }

  /* ------------------------------------------------------------------ */
  /* Palettes (all mixable colours are hex)                              */
  /* ------------------------------------------------------------------ */
  function getPalette(day, season = 'default') {
    if (season === 'winter') {
      if (day) {
        return {
          day: true,
          winter: true,
          // Shin-hanga winter morning: crisp powder-blue zenith warming to sunlit alabaster horizon
          skyTop: '#c2d3e2', skyMid: '#dce5ee', skyLow: '#f1f0ec',
          discCore: '#fff9eb',
          discGlow1: 'rgba(255, 246, 224, 0.66)', discGlow2: 'rgba(222, 232, 240, 0.30)',
          discHalo: 'rgba(255, 252, 244, 0.16)',
          cloudColor: 'rgba(249, 250, 252, 0.66)',
          starColor: '#ffffff',
          ridgeFar: '#aebfce', ridgeMid: '#8098ac', ridgeNear: '#536c81', ridgeSnow: '#f3f5f7',
          spruceDark: '#475e70', spruceMid: '#647d90', spruceSnow: '#f8f9fa', spruceSnowShade: '#b4c7d8',
          farTrunk: '#8fa4b6', farBarkHi: '#d8e1e9', farFoliage: '#cad5df', farMark: '#748a9d',
          midTrunkLight: '#f6f6f4', midTrunkMid: '#bcc8d4', midTrunkShade: '#5d7589',
          midMark: '#283b4b', midRootBark: '#384c5e', midInnerBark: '#8595a3',
          nearTrunkLight: '#fafaf8', nearTrunkMid: '#c6d1dc', nearTrunkShade: '#3f5568',
          nearWarmRim: '#fffdf8', nearMark: '#1b2936', nearRootBark: '#263644',
          nearInnerBark: '#6a7b8a', nearPeelHi: '#fffef9',
          twigFar: '#597084', twigNear: '#273949',
          rimeTwig: '#eaf1f7', rimeShadow: '#8ea6bc',
          // Warm sunlit alabaster snow crests vs cool cerulean-slate snow shadows
          snowLight: '#fcfbf8', snowMid: '#e4ecf3', snowShade: '#a6bdd2', snowDeep: '#7f99b2',
          snowRim: 'rgba(255, 254, 249, 0.88)',
          catkin: '#6b5848',
          // Sparse marcescent winter birch leaves (muted papery bronze-wheat counterpoint)
          leafDeep: '#6c523d', leafDark: '#886a4e', leafMid: '#aa8a68',
          leafLight: '#cbb190', leafAccent: '#e6d8c3', leafGreen: '#828e96',
          lakeTop: '#d7e2ec', lakeDeep: '#bccedd', lakeTint: 'rgba(232, 240, 246, 0.30)',
          iceSnow: 'rgba(248, 250, 252, 0.84)', iceSnowShade: 'rgba(176, 198, 218, 0.42)',
          iceShelf: 'rgba(236, 244, 250, 0.44)', iceShelfEdge: 'rgba(255, 254, 250, 0.72)',
          iceCrack: 'rgba(255, 255, 255, 0.34)', iceCrackShadow: 'rgba(62, 88, 112, 0.16)',
          iceGlaze: 'rgba(236, 244, 250, 0.18)',
          waterHighlight: '#fffdf7', waterRipple: 'rgba(84, 112, 136, 0.20)',
          waterShoreShadow: 'rgba(38, 56, 74, 0.36)',
          rockLight: '#5a6f80', rockMid: '#435768', rockDark: '#2c3d4c', rockRim: '#b2c4d4',
          mossDark: '#c4d4e2', mossLight: '#f3f6f8', fungiCap: '#cfc9be', fungiRim: '#f4f2ec',
          woodFace: '#b8b6b0', woodRing: '#7c8188',
          winterSedge: '#6f6559', winterSedgeLight: '#9c8f7d', winterSedgeFrost: '#eef3f7',
          shoreMist: '#ecf1f5', shoreMistSoft: 'rgba(166, 190, 212, 0.28)',
          reedColor: '#364654', reedHighlight: '#8e8476', fernColor: '#697885',
          bankRim: 'rgba(255, 254, 250, 0.56)',
          fogHex: '#dae3ec', fogRgb: '242,246,250', shaftRgb: '255,250,238',
          birdNear: '#2b4052', birdFar: '#6b8296',
          grainMode: 'soft-light', grainAlpha: 0.056,
        };
      }
      return {
        day: false,
        winter: true,
        // Hasui / Sohlberg snowy night: Prussian-ink zenith, pearl moonlight, warm russet accents
        skyTop: '#050912', skyMid: '#0b1525', skyLow: '#172a40',
        discCore: '#f4f5f1',
        discGlow1: 'rgba(210, 228, 244, 0.34)', discGlow2: 'rgba(128, 168, 206, 0.14)',
        discHalo: 'rgba(208, 228, 246, 0.072)',
        auroraA: 'rgba(148, 192, 206, 0.068)', auroraB: 'rgba(176, 196, 226, 0.052)',
        cloudColor: 'rgba(32, 54, 78, 0.28)',
        starColor: '#eef3f8',
        ridgeFar: '#112134', ridgeMid: '#0c1929', ridgeNear: '#08121f', ridgeSnow: '#4c6884',
        spruceDark: '#07111d', spruceMid: '#102134', spruceSnow: '#9cb5cc', spruceSnowShade: '#354e68',
        farTrunk: '#142639', farBarkHi: '#37536e', farFoliage: '#2b4157', farMark: '#0c1927',
        midTrunkLight: '#d6dee6', midTrunkMid: '#5a7187', midTrunkShade: '#17283a',
        midMark: '#0a131f', midRootBark: '#0e1a28', midInnerBark: '#384b5e',
        nearTrunkLight: '#ebf0f4', nearTrunkMid: '#6c8297', nearTrunkShade: '#122030',
        nearWarmRim: '#f8f9f5', nearMark: '#070e17', nearRootBark: '#09121d',
        nearInnerBark: '#324558', nearPeelHi: '#f4f6f8',
        twigFar: '#192b3e', twigNear: '#0d1a28',
        rimeTwig: '#a9c2d9', rimeShadow: '#3d5872',
        snowLight: '#e3ecf4', snowMid: '#96b0c8', snowShade: '#354d66', snowDeep: '#1a2c40',
        snowRim: 'rgba(232, 242, 252, 0.48)',
        catkin: '#6b5748',
        // Sparse frost-rimmed marcescent bronze-russet birch leaves catching moonlight
        leafDeep: '#3d2d24', leafDark: '#5e4536', leafMid: '#8a6850',
        leafLight: '#b8987c', leafAccent: '#d9cbb8', leafGreen: '#4f6478',
        lakeTop: '#112235', lakeDeep: '#08101a', lakeTint: 'rgba(9, 14, 22, 0.34)',
        iceSnow: 'rgba(182, 206, 228, 0.28)', iceSnowShade: 'rgba(34, 56, 80, 0.44)',
        iceShelf: 'rgba(146, 182, 212, 0.13)', iceShelfEdge: 'rgba(210, 232, 250, 0.28)',
        iceCrack: 'rgba(208, 230, 250, 0.21)', iceCrackShadow: 'rgba(4, 9, 16, 0.34)',
        iceGlaze: 'rgba(148, 184, 214, 0.06)',
        waterHighlight: '#e3eef8', waterRipple: 'rgba(168, 206, 236, 0.22)',
        waterShoreShadow: 'rgba(4, 8, 14, 0.72)',
        rockLight: '#192c40', rockMid: '#101f2f', rockDark: '#09121c', rockRim: '#557491',
        mossDark: '#445e78', mossLight: '#c1d5e7', fungiCap: '#8a857c', fungiRim: '#cad3dc',
        woodFace: '#666c72', woodRing: '#3c4650',
        winterSedge: '#3d3936', winterSedgeLight: '#6b5e54', winterSedgeFrost: '#9fb8cf',
        shoreMist: '#090e16', shoreMistSoft: 'rgba(22, 39, 59, 0.64)',
        reedColor: '#09111b', reedHighlight: '#5c5852', fernColor: '#132232',
        bankRim: 'rgba(184, 214, 240, 0.18)',
        fogHex: '#172b3f', fogRgb: '48,78,108', shaftRgb: '204,224,244',
        // Quiet Nordic red fox bathed in cold winter moonlight (muted nocturnal chestnut-russet)
        foxDark: '#231618', foxShade: '#4b2a22', foxMid: '#7b4532', foxLight: '#a6674b',
        foxCream: '#cad3dc', foxCreamShade: '#76899e', foxInk: '#0e141e', foxRim: '#deeaf6',
        grainMode: 'soft-light', grainAlpha: 0.062,
      };
    }
    if (day) {
      return {
        day: true,
        winter: false,
        skyTop: '#d3dcd1', skyMid: '#e6e8dc', skyLow: '#f4eddd',
        discCore: '#fff9e8',
        discGlow1: 'rgba(255, 241, 204, 0.54)', discGlow2: 'rgba(235, 212, 162, 0.22)',
        cloudColor: 'rgba(247, 245, 236, 0.56)',
        starColor: '#ffffff',
        ridgeFar: '#b5c2b6', ridgeMid: '#8da195', ridgeNear: '#657c70',
        farTrunk: '#97a99d', farBarkHi: '#ced8cd', farFoliage: '#c6bea0', farMark: '#84988c',
        midTrunkLight: '#efeae0', midTrunkMid: '#bcc6bc', midTrunkShade: '#6e8377',
        midMark: '#35483f', midRootBark: '#475a50', midInnerBark: '#8a9486',
        nearTrunkLight: '#f6f2e5', nearTrunkMid: '#c8cfc3', nearTrunkShade: '#4c6156',
        nearWarmRim: '#fff9ea', nearMark: '#23352d', nearRootBark: '#2e4138',
        nearInnerBark: '#6d7a6e', nearPeelHi: '#fbf9f1',
        twigFar: '#6b8074', twigNear: '#31443b',
        leafDeep: '#7d4d25', leafDark: '#9e6530', leafMid: '#c78a42',
        leafLight: '#e3b264', leafAccent: '#f4d38d', leafGreen: '#9ea057',
        lakeTop: '#e1e4d7', lakeDeep: '#ccd5ca', lakeTint: 'rgba(238, 238, 229, 0.26)',
        waterHighlight: '#fff8e2', waterRipple: 'rgba(121, 91, 52, 0.26)',
        waterShoreShadow: 'rgba(54, 73, 64, 0.34)',
        rockLight: '#596f63', rockMid: '#465b50', rockDark: '#33463d', rockRim: '#93a699',
        mossDark: '#4d664c', mossLight: '#7a946c', fungiCap: '#d9ccb2', fungiRim: '#f3ebd8',
        woodFace: '#cca97a', woodRing: '#99774b',
        shoreMist: '#eeeee5', shoreMistSoft: 'rgba(130, 146, 134, 0.14)',
        reedColor: '#35483f', reedHighlight: '#617669', fernColor: '#6f8578',
        bankRim: 'rgba(255, 255, 255, 0.18)',
        fogHex: '#dde2d7', fogRgb: '246,245,237', shaftRgb: '255,248,224',
        birdNear: '#3b5248', birdFar: '#72887c',
        grainMode: 'soft-light', grainAlpha: 0.055,
      };
    }
    return {
      day: false,
      winter: false,
      skyTop: '#060c13', skyMid: '#0c1d2a', skyLow: '#193242',
      discCore: '#f6dfaf',
      discGlow1: 'rgba(229, 173, 102, 0.34)', discGlow2: 'rgba(186, 122, 60, 0.12)',
      cloudColor: 'rgba(30, 56, 72, 0.26)',
      starColor: '#eee9de',
      ridgeFar: '#122635', ridgeMid: '#0d1e2b', ridgeNear: '#09151f',
      farTrunk: '#152a38', farBarkHi: '#2c4959', farFoliage: '#2a383a', farMark: '#0e1e29',
      midTrunkLight: '#c4bdb0', midTrunkMid: '#5a6e77', midTrunkShade: '#192d3b',
      midMark: '#0c1720', midRootBark: '#101f29', midInnerBark: '#354852',
      nearTrunkLight: '#e0d9c8', nearTrunkMid: '#6a7d84', nearTrunkShade: '#13232f',
      nearWarmRim: '#f5e4c2', nearMark: '#081017', nearRootBark: '#0a141c',
      nearInnerBark: '#2f414b', nearPeelHi: '#f0e9d9',
      twigFar: '#1a2f3d', twigNear: '#0e1d28',
      leafDeep: '#562f18', leafDark: '#804824', leafMid: '#bb7736',
      leafLight: '#e0a054', leafAccent: '#f4ca86', leafGreen: '#7c783e',
      lakeTop: '#122533', lakeDeep: '#070f15', lakeTint: 'rgba(8, 15, 20, 0.32)',
      waterHighlight: '#f5d29a', waterRipple: 'rgba(224, 180, 118, 0.32)',
      waterShoreShadow: 'rgba(4, 9, 14, 0.65)',
      rockLight: '#172c38', rockMid: '#10202b', rockDark: '#081219', rockRim: '#3e5c6b',
      mossDark: '#122628', mossLight: '#213f3e', fungiCap: '#8a7c66', fungiRim: '#bfb096',
      woodFace: '#685036', woodRing: '#3e2f20',
      shoreMist: '#080f14', shoreMistSoft: 'rgba(13, 28, 38, 0.65)',
      reedColor: '#070e14', reedHighlight: '#1c3240', fernColor: '#08121a',
      bankRim: 'rgba(126, 160, 176, 0.12)',
      fogHex: '#183040', fogRgb: '44,74,94', shaftRgb: '238,198,140',
      owlDark: '#09141d', owlShade: '#152735', owlMid: '#374c58', owlBreast: '#758283',
      owlRim: '#d9d1bf', owlDisc: '#989d98', owlEye: '#dfa046', owlEyeHi: '#f5d48a', owlBeak: '#6f5d47',
      grainMode: 'soft-light', grainAlpha: 0.068,
    };
  }

  /* ------------------------------------------------------------------ */
  /* Canvases & print textures                                           */
  /* ------------------------------------------------------------------ */
  function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w));
    c.height = Math.max(1, Math.round(h));
    return c;
  }

  /* Cold-press cotton-paper grain over the finished frame. */
  function buildGrainPattern() {
    if (plates.grain) return;
    const size = 160;
    const c = makeCanvas(size, size);
    const g = c.getContext('2d');
    const img = g.createImageData(size, size);
    const rng = mulberry32(90210);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const i = (y * size + x) * 4;
        const fiber = Math.sin(x * 0.45) * 5 + Math.cos(y * 0.38) * 5;
        const n = clamp(Math.floor(128 + (rng() - 0.5) * 134 + fiber), 0, 255);
        img.data[i] = n; img.data[i + 1] = n; img.data[i + 2] = Math.max(0, n - 4); img.data[i + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    plates.grain = c;
  }

  /* Tileable ink-density mottle: dark ink pooling + subtle paper-skip like a screenprint pull. */
  function buildMottles() {
    if (plates.mottleDark) return;
    const size = 256;
    const seed = 9137;
    const hash = (i, j) => {
      let s = Math.imul(i * 374761393 + j * 668265263 + seed, 1274126177);
      s = Math.imul(s ^ (s >>> 13), 1103515245);
      return ((s ^ (s >>> 16)) >>> 0) / 4294967296;
    };
    const tnoise = (x, y, cells) => {
      const cs = size / cells;
      const gx = x / cs;
      const gy = y / cs;
      const i0 = Math.floor(gx) % cells;
      const j0 = Math.floor(gy) % cells;
      const i1 = (i0 + 1) % cells;
      const j1 = (j0 + 1) % cells;
      const fx = gx - Math.floor(gx);
      const fy = gy - Math.floor(gy);
      const ux = fx * fx * (3 - 2 * fx);
      const uy = fy * fy * (3 - 2 * fy);
      const a = hash(i0, j0); const b = hash(i1, j0); const c = hash(i0, j1); const d = hash(i1, j1);
      return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
    };
    const dark = makeCanvas(size, size);
    const light = makeCanvas(size, size);
    const dg = dark.getContext('2d');
    const lg = light.getContext('2d');
    const di = dg.createImageData(size, size);
    const li = lg.createImageData(size, size);
    const rng = mulberry32(seed);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const i = (y * size + x) * 4;
        const n = 0.5 * tnoise(x, y, 8) + 0.3 * tnoise(x, y, 24) + 0.2 * tnoise(x, y, 64);
        const fleck = rng();
        const da = clamp((n - 0.52) * 2.3, 0, 1) * 0.52 + (fleck < 0.03 ? 0.3 : 0);
        const la = clamp((0.43 - n) * 2.4, 0, 1) * 0.45 + (fleck > 0.978 ? 0.35 : 0);
        di.data[i] = 10; di.data[i + 1] = 9; di.data[i + 2] = 8; di.data[i + 3] = Math.round(clamp(da, 0, 1) * 255);
        li.data[i] = 255; li.data[i + 1] = 250; li.data[i + 2] = 238; li.data[i + 3] = Math.round(clamp(la, 0, 1) * 255);
      }
    }
    dg.putImageData(di, 0, 0);
    lg.putImageData(li, 0, 0);
    plates.mottleDark = dark;
    plates.mottleLight = light;
  }

  /* Cached woodblock reserve-carved snow flecks (crisp paper-edged silhouettes, zero plastic bokeh). */
  function buildSnowSprites() {
    if (plates.snowNight) return;
    const makeFlake = (rgb, rimRgb = null, seed = 17, crisp = true) => {
      const s = 18;
      const c = makeCanvas(s, s);
      const g = c.getContext('2d');
      const half = s * 0.5;
      const r = crisp ? half * 0.48 : half * 0.68;
      const rng = mulberry32(seed);
      // Soft ambient edge so flakes sit in atmospheric depth without harsh pixel stair-stepping
      const halo = g.createRadialGradient(half, half, 0, half, half, half);
      halo.addColorStop(0, `rgba(${rgb}, ${crisp ? 0.52 : 0.72})`);
      halo.addColorStop(0.50, `rgba(${rimRgb || rgb}, ${crisp ? 0.22 : 0.34})`);
      halo.addColorStop(1, `rgba(${rgb}, 0)`);
      g.fillStyle = halo;
      g.beginPath();
      g.arc(half, half, half, 0, TAU);
      g.fill();
      // Irregular hand-carved reserve-snow fleck core (never a sterile geometric circle)
      const pts = 7;
      g.fillStyle = `rgba(${rgb}, ${crisp ? 0.96 : 0.84})`;
      g.beginPath();
      for (let i = 0; i <= pts; i++) {
        const a = ((i % pts) / pts) * TAU;
        const rad = r * (0.78 + valueNoise1D(i * 1.9, seed) * 0.36);
        const px = half + Math.cos(a) * rad + (rng() - 0.5) * 0.4;
        const py = half + Math.sin(a) * rad * 0.92 + (rng() - 0.5) * 0.4;
        if (i === 0) g.moveTo(px, py);
        else g.lineTo(px, py);
      }
      g.closePath();
      g.fill();
      return c;
    };
    plates.snowNight = makeFlake('240,245,250', '184,210,234', 311, true);
    plates.snowDayLight = makeFlake('255,254,251', '200,214,228', 521, true);
    plates.snowDaySoft = makeFlake('152,174,196', '128,154,178', 733, false);
  }

  function applyInk(g, w, h, darkStrength, lightStrength) {
    g.save();
    g.globalCompositeOperation = 'source-atop';
    const pd = g.createPattern(plates.mottleDark, 'repeat');
    const pl = g.createPattern(plates.mottleLight, 'repeat');
    if (pd && darkStrength > 0) { g.globalAlpha = darkStrength; g.fillStyle = pd; g.fillRect(0, 0, w, h); }
    if (pl && lightStrength > 0) { g.globalAlpha = lightStrength; g.fillStyle = pl; g.fillRect(0, 0, w, h); }
    g.restore();
  }

  /* Soft wrapped fog band texture (half resolution; fog is inherently soft). */
  function buildFog(pal, pw, ph, rng) {
    const fw = Math.ceil(pw * 0.5);
    const fh = Math.ceil(ph * 0.22 * 0.5);
    const c = makeCanvas(fw, fh);
    const g = c.getContext('2d');
    for (let i = 0; i < 96; i++) {
      const x = rng() * fw;
      const y = fh * (0.30 + rng() * 0.48);
      const rx = fw * (0.03 + rng() * 0.07);
      const ry = rx * (0.22 + rng() * 0.22);
      const a = 0.10 + rng() * 0.16;
      for (const ox of [-fw, 0, fw]) {
        const cx = x + ox;
        if (cx + rx < 0 || cx - rx > fw) continue;
        const grd = g.createRadialGradient(cx, y, 0, cx, y, rx);
        grd.addColorStop(0, `rgba(${pal.fogRgb},${a})`);
        grd.addColorStop(0.55, `rgba(${pal.fogRgb},${a * 0.45})`);
        grd.addColorStop(1, `rgba(${pal.fogRgb},0)`);
        g.save();
        g.translate(cx, y);
        g.scale(1, ry / rx);
        g.fillStyle = grd;
        g.beginPath();
        g.arc(0, 0, rx, 0, TAU);
        g.fill();
        g.restore();
      }
    }
    return c;
  }

  /* ------------------------------------------------------------------ */
  /* Drawing primitives                                                  */
  /* ------------------------------------------------------------------ */
  function resetTransform(g) { g.setTransform(dpr, 0, 0, dpr, 0, 0); }

  /* Run fn in a local frame rotated by ang around (x, y). Clip regions persist. */
  function withFrame(g, x, y, ang, fn) {
    const c = Math.cos(ang);
    const s = Math.sin(ang);
    g.setTransform(dpr * c, dpr * s, -dpr * s, dpr * c, dpr * x, dpr * y);
    fn();
    resetTransform(g);
  }

  /* Betula pendula deltoid / acuminate leaf with subtle serrated shoulder, along +X. */
  function traceBirchLeaf(g, L, W) {
    g.beginPath();
    g.moveTo(-L * 0.45, 0);
    g.bezierCurveTo(-L * 0.36, -W * 0.66, -L * 0.06, -W * 0.90, L * 0.12, -W * 0.50);
    g.bezierCurveTo(L * 0.26, -W * 0.34, L * 0.40, -W * 0.12, L * 0.56, 0);
    g.bezierCurveTo(L * 0.40, W * 0.12, L * 0.26, W * 0.34, L * 0.12, W * 0.50);
    g.bezierCurveTo(-L * 0.06, W * 0.90, -L * 0.36, W * 0.66, -L * 0.45, 0);
    g.closePath();
  }

  /* Leaf whose petiole base sits at (x, y), pointing along ang. Caller resets transform. */
  function leafAt(g, x, y, ang, len, wid, veinColor) {
    const c = Math.cos(ang);
    const s = Math.sin(ang);
    const cx = x + c * len * 0.45;
    const cy = y + s * len * 0.45;
    g.setTransform(dpr * c, dpr * s, -dpr * s, dpr * c, dpr * cx, dpr * cy);
    traceBirchLeaf(g, len, wid);
    g.fill();
    if (veinColor && len > 6.5) {
      g.strokeStyle = veinColor;
      g.lineWidth = 0.48;
      g.beginPath();
      g.moveTo(-len * 0.44, 0);
      g.lineTo(len * 0.42, 0);
      g.stroke();
    }
  }

  /* Smooth Catmull-Rom tapered limb through pts; returns the sampled centreline. */
  function taperedCurve(g, pts, w0, w1, spp = 7) {
    const n = pts.length;
    const P = i => pts[clamp(i, 0, n - 1)];
    const line = [];
    for (let i = 0; i < n - 1; i++) {
      const p0 = P(i - 1); const p1 = P(i); const p2 = P(i + 1); const p3 = P(i + 2);
      for (let s = 0; s < spp; s++) {
        const t = s / spp; const t2 = t * t; const t3 = t2 * t;
        line.push({
          x: 0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
          y: 0.5 * (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
        });
      }
    }
    line.push({ x: pts[n - 1].x, y: pts[n - 1].y });
    const m = line.length;
    const left = [];
    const right = [];
    for (let i = 0; i < m; i++) {
      const a = line[Math.max(0, i - 1)];
      const b = line[Math.min(m - 1, i + 1)];
      let dx = b.x - a.x;
      let dy = b.y - a.y;
      const d = Math.hypot(dx, dy) || 1;
      dx /= d; dy /= d;
      const f = i / (m - 1);
      const w = (w0 + (w1 - w0) * Math.pow(f, 0.84)) * 0.5;
      left.push(line[i].x - dy * w, line[i].y + dx * w);
      right.push(line[i].x + dy * w, line[i].y - dx * w);
      line[i].f = f;
      line[i].w = w * 2;
      line[i].tx = dx;
      line[i].ty = dy;
    }
    g.beginPath();
    g.moveTo(left[0], left[1]);
    for (let i = 2; i < left.length; i += 2) g.lineTo(left[i], left[i + 1]);
    for (let i = right.length - 2; i >= 0; i -= 2) g.lineTo(right[i], right[i + 1]);
    g.closePath();
    g.fill();
    return line;
  }

  function pointOn(line, f) {
    return line[clamp(Math.round(f * (line.length - 1)), 0, line.length - 1)];
  }

  /* Curved lenticel brush stroke with pinched organic ends (local frame, horizontal). */
  function drawLenticelStroke(g, cx, cy, halfLen, thickness, arch, rng) {
    const l = halfLen;
    const h = thickness;
    const a = arch;
    const tipSkew = (rng() - 0.5) * h * 0.75;
    g.beginPath();
    g.moveTo(cx - l, cy + a);
    g.quadraticCurveTo(cx - l * 0.25, cy - h - a * 0.3, cx + l * 0.15, cy - h * 0.7 + tipSkew);
    g.quadraticCurveTo(cx + l * 0.65, cy - h * 0.35, cx + l, cy + a * 0.85);
    g.quadraticCurveTo(cx + l * 0.35, cy + h * 0.85, cx - l * 0.15, cy + h * 0.65);
    g.quadraticCurveTo(cx - l * 0.65, cy + h * 0.45 + a * 0.5, cx - l, cy + a);
    g.closePath();
    g.fill();
  }

  /* Eyebrow-shaped branch-scar knot with a crease tuck (local frame). */
  function drawBirchKnot(g, cx, cy, width, height, rng) {
    const hw = width * 0.5;
    const hh = height * 0.5;
    g.beginPath();
    g.moveTo(cx - hw, cy + hh * 0.25);
    g.bezierCurveTo(cx - hw * 0.45, cy - hh * 1.05, cx + hw * 0.45, cy - hh * 1.05, cx + hw, cy + hh * 0.2);
    g.bezierCurveTo(cx + hw * 0.42, cy + hh * 0.55, cx - hw * 0.42, cy + hh * 0.55, cx - hw, cy + hh * 0.25);
    g.closePath();
    g.fill();
    g.beginPath();
    g.moveTo(cx - hw * 0.72, cy + hh * 0.78);
    g.quadraticCurveTo(cx, cy + hh * (1.28 + rng() * 0.25), cx + hw * 0.72, cy + hh * 0.74);
    g.quadraticCurveTo(cx, cy + hh * 0.92, cx - hw * 0.72, cy + hh * 0.78);
    g.closePath();
    g.fill();
  }

  /* Dark inverted-V branch-collar chevron birches form below each limb (local frame). */
  function drawChevron(g, cx, cy, w, h) {
    const t = h * 0.34;
    g.beginPath();
    g.moveTo(cx - w * 0.5, cy + h);
    g.quadraticCurveTo(cx - w * 0.18, cy + h * 0.22, cx, cy);
    g.quadraticCurveTo(cx + w * 0.18, cy + h * 0.22, cx + w * 0.5, cy + h);
    g.quadraticCurveTo(cx + w * 0.16, cy + h * 0.6, cx, cy + t * 1.4);
    g.quadraticCurveTo(cx - w * 0.16, cy + h * 0.6, cx - w * 0.5, cy + h);
    g.closePath();
    g.fill();
  }

  /* Irregular organic moss/ground patch (not used for birch canopy!). */
  function organicPatch(g, cx, cy, rx, ry, rng, lobes = 7) {
    const rot = rng() * TAU;
    const pts = [];
    for (let i = 0; i < lobes; i++) {
      const a = rot + (i / lobes) * TAU + (rng() - 0.5) * 0.34;
      const rr = 0.76 + rng() * 0.34;
      pts.push([cx + Math.cos(a) * rx * rr, cy + Math.sin(a) * ry * rr]);
    }
    g.beginPath();
    g.moveTo(pts[0][0], pts[0][1]);
    for (let i = 0; i < lobes; i++) {
      const A = pts[i];
      const B = pts[(i + 1) % lobes];
      const mx = (A[0] + B[0]) * 0.5;
      const my = (A[1] + B[1]) * 0.5;
      const dx = mx - cx;
      const dy = my - cy;
      const d = Math.hypot(dx, dy) || 1;
      const bulge = Math.hypot(B[0] - A[0], B[1] - A[1]) * (0.24 + rng() * 0.12);
      g.quadraticCurveTo(mx + (dx / d) * bulge, my + (dy / d) * bulge, B[0], B[1]);
    }
    g.closePath();
    g.fill();
  }

  function pickLeafColor(pal, rng, lightBias) {
    if (rng() < 0.075) return pal.leafGreen;
    const r = rng() + lightBias * 0.26;
    if (r < 0.16) return pal.leafDeep;
    if (r < 0.42) return pal.leafDark;
    if (r < 0.76) return pal.leafMid;
    if (r < 0.94) return pal.leafLight;
    return pal.leafAccent;
  }

  /*
   * Sculpted woodblock snow saddle resting cleanly on top of a curved birch twig/fork
   * (2-tone cool shadow belly + sunlit/moonlit crest, zero geometric ellipses).
   */
  function drawSnowSaddle(g, x0, y0, cx, cy, x1, y1, thick, pal, alpha) {
    const t = Math.max(0.9, thick);
    g.fillStyle = pal.snowShade;
    g.globalAlpha = alpha * (pal.day ? 0.56 : 0.48);
    g.beginPath();
    g.moveTo(x0, y0 + t * 0.25);
    g.quadraticCurveTo(cx, cy - t * 0.72, x1, y1 + t * 0.20);
    g.quadraticCurveTo(cx, cy + t * 0.52, x0, y0 + t * 0.25);
    g.closePath();
    g.fill();

    g.fillStyle = pal.snowLight;
    g.globalAlpha = alpha;
    g.beginPath();
    g.moveTo(x0 + (x1 - x0) * 0.04, y0);
    g.quadraticCurveTo(cx, cy - t * 1.15, x1 - (x1 - x0) * 0.04, y1);
    g.quadraticCurveTo(cx, cy - t * 0.10, x0 + (x1 - x0) * 0.04, y0);
    g.closePath();
    g.fill();
  }

  /* Botanical woodblock frost-rime rosette (tight 2-3 lobed crystalline cluster clinging to twig nodes, zero stray spikes). */
  function drawFrostRosette(g, x, y, ang, size, k, pal, rng, alpha) {
    const count = rng() < 0.52 ? 3 : 2;
    for (let i = 0; i < count; i++) {
      const spreadA = (i - (count - 1) * 0.5) * 0.62 + (rng() - 0.5) * 0.34;
      const a = ang + spreadA;
      const len = size * (0.76 + rng() * 0.34);
      const wid = len * (0.42 + rng() * 0.14);
      const ox = Math.cos(a) * len * 0.24;
      const oy = Math.sin(a) * len * 0.24;
      // Subtle cool rime-shadow base
      g.fillStyle = pal.rimeShadow;
      g.globalAlpha = alpha * (pal.day ? 0.36 : 0.30);
      leafAt(g, x + ox, y + oy + 0.6 * k, a, len * 1.04, wid * 1.02);
      // Luminous alabaster / silver-frost facet
      g.fillStyle = rng() < 0.56 ? pal.snowLight : pal.rimeTwig;
      g.globalAlpha = alpha * (pal.day ? 0.84 : 0.70);
      leafAt(g, x + ox, y + oy, a, len * 0.90, wid * 0.82);
    }
  }

  /* Curled marcescent winter birch leaf with a crisp frost-silvered upper edge. */
  function drawFrostedLeaf(g, x, y, ang, len, wid, pal, col, alpha) {
    g.fillStyle = col;
    g.globalAlpha = alpha;
    leafAt(g, x, y, ang, len, wid, pal.leafDeep);
    // Thin hoarfrost catch along the sunlit/moonlit upper leaf edge
    withFrame(g, x, y, ang, () => {
      g.strokeStyle = pal.rimeTwig;
      g.globalAlpha = alpha * (pal.day ? 0.68 : 0.56);
      g.lineWidth = Math.max(0.4, wid * 0.16);
      g.beginPath();
      g.moveTo(-len * 0.42, -wid * 0.18);
      g.quadraticCurveTo(0, -wid * 0.56, len * 0.48, -wid * 0.04);
      g.stroke();
    });
  }

  /*
   * Airy, feathery botanical Betula pendula foliage spray along a twig skeleton.
   * Zero round puffballs: builds realistic sky-breathing birch foliage from overlapping
   * shadow-layer leaves, fine interior twigs, mid/lit leaf rosettes, and golden tip catches.
   * In Winter, renders a 4-pass shin-hanga winter canopy: fine branching birch twiglets,
   * sculpted 2-tone snow saddles on forks, luminous lacy hoarfrost plumes, and sparse
   * frost-rimmed marcescent bronze-russet winter leaves.
   */
  function drawLeafSpray(g, anchors, flowDir, spread, pal, rng, lightDir, k, detail, twigColor) {
    resetTransform(g);
    // Fork a dedicated sub-PRNG so winter vs default foliage consumes the exact same
    // parent rng count (1 call), keeping every downstream tree position identical across modes.
    const sprayRng = mulberry32((rng() * 0x100000000) >>> 0);
    if (pal.winter) {
      const baseAngle = flowDir >= 0 ? 0.26 : Math.PI - 0.26;
      const branchlets = [];

      // 1. Back filigree lattice: branching dark birch twiglets + shadowed rime depth
      const shootCount = detail === 2 ? 10 : 6;
      for (let s = 0; s < shootCount; s++) {
        const an = anchors[Math.floor(sprayRng() * anchors.length)];
        const sl = spread * (0.58 + sprayRng() * 0.78);
        const ex = an.x + flowDir * sl * (0.52 + sprayRng() * 0.62) + (sprayRng() - 0.5) * sl * 0.52;
        const ey = an.y + (sprayRng() - 0.36) * sl * 0.76;
        const cx = (an.x + ex) * 0.5 + (sprayRng() - 0.5) * sl * 0.14;
        const cy = Math.min(an.y, ey) - sl * (0.12 + sprayRng() * 0.12);
        branchlets.push({ x0: an.x, y0: an.y, cx, cy, x1: ex, y1: ey, sl });

        g.strokeStyle = twigColor;
        g.globalAlpha = pal.day ? 0.76 : 0.82;
        g.lineWidth = Math.max(0.45, (detail === 2 ? 0.84 : 0.68) * k);
        g.beginPath();
        g.moveTo(an.x, an.y);
        g.quadraticCurveTo(cx, cy, ex, ey);
        g.stroke();

        // Crisp hoarfrost highlight along upper edge of twig so branchlets stay visibly connected
        g.strokeStyle = pal.rimeTwig;
        g.globalAlpha = pal.day ? 0.62 : 0.42;
        g.lineWidth = Math.max(0.32, 0.48 * k);
        g.beginPath();
        g.moveTo(an.x, an.y - 0.5 * k);
        g.quadraticCurveTo(cx, cy - 0.55 * k, ex, ey - 0.4 * k);
        g.stroke();

        // Secondary forked sub-twiglet for genuine botanical canopy volume
        if (sprayRng() < 0.72) {
          const sx = (an.x + cx) * 0.5;
          const sy = (an.y + cy) * 0.5;
          const subL = sl * (0.42 + sprayRng() * 0.34);
          const subA = Math.atan2(ey - an.y, ex - an.x) + (sprayRng() < 0.5 ? 1 : -1) * (0.38 + sprayRng() * 0.36);
          const sx1 = sx + Math.cos(subA) * subL;
          const sy1 = sy + Math.sin(subA) * subL;
          g.strokeStyle = twigColor;
          g.globalAlpha = pal.day ? 0.72 : 0.78;
          g.lineWidth = Math.max(0.35, 0.52 * k);
          g.beginPath();
          g.moveTo(sx, sy);
          g.lineTo(sx1, sy1);
          g.stroke();
          // Back frost rosette nestled directly on sub-twig tip
          drawFrostRosette(g, sx1, sy1, subA + (sprayRng() - 0.5) * 0.35, (3.4 + sprayRng() * 2.4) * k, k, pal, sprayRng, pal.day ? 0.56 : 0.44);
        }
      }

      // 2. Sculpted organic 2-tone snow saddles resting along horizontal/upper twig curves
      for (let i = 0; i < branchlets.length; i++) {
        const b = branchlets[i];
        const riseRatio = Math.abs(b.y1 - b.y0) / Math.max(1, Math.abs(b.x1 - b.x0));
        if (riseRatio < 0.92 && sprayRng() < (detail === 2 ? 0.68 : 0.58)) {
          const tA = 0.08 + sprayRng() * 0.18;
          const tB = clamp(tA + 0.38 + sprayRng() * 0.34, 0.42, 0.88);
          const qx = t => (1 - t) * (1 - t) * b.x0 + 2 * (1 - t) * t * b.cx + t * t * b.x1;
          const qy = t => (1 - t) * (1 - t) * b.y0 + 2 * (1 - t) * t * b.cy + t * t * b.y1;
          const tm = (tA + tB) * 0.5;
          drawSnowSaddle(
            g, qx(tA), qy(tA) - 0.4 * k, qx(tm), qy(tm) - 0.5 * k, qx(tB), qy(tB) - 0.3 * k,
            (1.7 + sprayRng() * 1.9) * k * (detail === 2 ? 1.05 : 0.88), pal, pal.day ? 0.86 : 0.68,
          );
        }
      }

      // 3. Botanical hoarfrost rosettes nestled directly onto twig nodes (zero floating confetti)
      const rosetteCount = Math.round((detail === 2 ? 20 : 12) * clamp(spread / 22, 0.72, 1.42));
      for (let i = 0; i < rosetteCount; i++) {
        const b = branchlets[i % branchlets.length];
        const f = 0.24 + sprayRng() * 0.74;
        const px = (1 - f) * (1 - f) * b.x0 + 2 * (1 - f) * f * b.cx + f * f * b.x1 + (sprayRng() - 0.5) * 4.5 * k;
        const py = (1 - f) * (1 - f) * b.y0 + 2 * (1 - f) * f * b.cy + f * f * b.y1 + (sprayRng() - 0.5) * 3.5 * k;
        const ang = baseAngle + (sprayRng() - 0.5) * 1.35;
        const rSize = (3.8 + sprayRng() * 3.2) * k;
        const litAlpha = (pal.day ? 0.68 : 0.56) + sprayRng() * (pal.day ? 0.26 : 0.24);
        drawFrostRosette(g, px, py, ang, rSize, k, pal, sprayRng, litAlpha);
      }

      // 4. Clinging frost-rimmed marcescent bronze-amber winter birch leaves (Hasui warm counterpoint)
      const marcescent = detail === 2 ? 10 : 6;
      for (let i = 0; i < marcescent; i++) {
        const b = branchlets[Math.floor(sprayRng() * branchlets.length)];
        const f = 0.28 + sprayRng() * 0.70;
        const lx = (1 - f) * (1 - f) * b.x0 + 2 * (1 - f) * f * b.cx + f * f * b.x1 + (sprayRng() - 0.5) * 4.5 * k;
        const ly = (1 - f) * (1 - f) * b.y0 + 2 * (1 - f) * f * b.cy + f * f * b.y1 + (sprayRng() - 0.35) * 3.8 * k;
        const len = (4.6 + sprayRng() * 3.2) * k;
        const col = pickLeafColor(pal, sprayRng, lightDir * 0.35);
        drawFrostedLeaf(g, lx, ly, baseAngle + (sprayRng() - 0.5) * 1.20, len, len * 0.50, pal, col, pal.day ? 0.84 : 0.84);
      }

      g.globalAlpha = 1;
      resetTransform(g);
      return;
    }

    const total = Math.round((detail === 2 ? 32 : 20) * clamp(spread / 22, 0.65, 1.55));
    const backCount = Math.round(total * 0.42);
    const frontCount = total - backCount;
    const baseAngle = flowDir >= 0 ? 0.24 : Math.PI - 0.24;

    // 1. Back / shadowed leaves behind twigs (larger, deeper amber-russet, creates leafy volume with air gaps)
    for (let i = 0; i < backCount; i++) {
      const an = anchors[Math.floor(sprayRng() * anchors.length)];
      const dx = (sprayRng() + sprayRng() - 1) * spread * 1.15;
      const dy = (sprayRng() + sprayRng() - 1) * spread * 0.58 + spread * 0.12;
      const x = an.x + dx;
      const y = an.y + dy;
      const len = (5.4 + sprayRng() * 4.4) * k;
      const ang = baseAngle + (sprayRng() - 0.5) * 1.35 + (dy > 0 ? 0.35 * flowDir : -0.15 * flowDir);
      g.fillStyle = sprayRng() < 0.48 ? pal.leafDeep : pal.leafDark;
      g.globalAlpha = 0.78 + sprayRng() * 0.20;
      leafAt(g, x, y, ang, len, len * (0.48 + sprayRng() * 0.14));
    }

    // 2. Delicate interior twiglets weaving between back and front foliage layers
    resetTransform(g);
    g.strokeStyle = twigColor;
    g.globalAlpha = 0.72;
    g.lineWidth = Math.max(0.45, 0.75 * k);
    const shootCount = detail === 2 ? 4 : 2;
    for (let s = 0; s < shootCount; s++) {
      const an = anchors[Math.floor(sprayRng() * anchors.length)];
      const sl = spread * (0.45 + sprayRng() * 0.55);
      const ex = an.x + flowDir * sl * (0.6 + sprayRng() * 0.5) + (sprayRng() - 0.5) * sl * 0.4;
      const ey = an.y + (sprayRng() - 0.25) * sl * 0.7;
      g.beginPath();
      g.moveTo(an.x, an.y);
      g.quadraticCurveTo((an.x + ex) * 0.5, Math.min(an.y, ey) - sl * 0.16, ex, ey);
      g.stroke();
    }

    // 3. Front mid/sunlit botanical leaf rosettes (2–3 leaves fanning from twig nodes)
    let placed = 0;
    while (placed < frontCount) {
      const an = anchors[Math.floor(sprayRng() * anchors.length)];
      const dx = (sprayRng() + sprayRng() - 1) * spread * 1.05;
      const dy = (sprayRng() + sprayRng() - 1) * spread * 0.54;
      const nx = an.x + dx;
      const ny = an.y + dy;
      const rosette = Math.min(frontCount - placed, 1 + Math.floor(sprayRng() * 3));
      const lightBias = (dx / Math.max(1, spread)) * lightDir * 0.65 - (dy / Math.max(1, spread)) * 0.65;
      for (let r = 0; r < rosette; r++) {
        const len = (4.6 + sprayRng() * 3.8) * k;
        const jitterA = baseAngle + (r - (rosette - 1) * 0.5) * 0.65 + (sprayRng() - 0.5) * 0.7;
        const col = pickLeafColor(pal, sprayRng, lightBias);
        g.fillStyle = col;
        g.globalAlpha = 0.88 + sprayRng() * 0.12;
        const vein = detail === 2 && (col === pal.leafLight || col === pal.leafAccent) ? pal.leafDark : null;
        leafAt(g, nx + (sprayRng() - 0.5) * 3.5 * k, ny + (sprayRng() - 0.5) * 3 * k, jitterA, len, len * (0.48 + sprayRng() * 0.14), vein);
        placed++;
      }
    }

    // 4. A few sparse floating silhouette leaves breaking the outer edge gracefully
    const loose = detail === 2 ? 5 : 3;
    for (let i = 0; i < loose; i++) {
      const an = anchors[Math.floor(sprayRng() * anchors.length)];
      const lx = an.x + (sprayRng() - 0.5) * spread * 2.1;
      const ly = an.y + (sprayRng() - 0.25) * spread * 1.3;
      const len = (3.8 + sprayRng() * 2.6) * k;
      g.fillStyle = pickLeafColor(pal, sprayRng, lightDir * 0.3);
      g.globalAlpha = 0.78 + sprayRng() * 0.2;
      leafAt(g, lx, ly, Math.PI * 0.5 + flowDir * 0.45 + (sprayRng() - 0.5) * 0.9, len, len * 0.52);
    }

    g.globalAlpha = 1;
    resetTransform(g);
  }

  /* Signature Betula pendula breeze-swept weeping strand with tapered paired leaves & catkin tip. */
  function drawWeepingStrand(g, x, y, dir, len, k, pal, rng, lightDir, twigColor) {
    resetTransform(g);
    const breeze = scene.breeze * (5 + rng() * 11) * k;
    const c1x = x + dir * len * 0.10 + breeze * 0.28;
    const c1y = y + len * 0.30;
    const c2x = x + breeze * 0.88 + dir * len * 0.04;
    const c2y = y + len * 0.68;
    const ex = x + breeze * 1.25 + (rng() - 0.5) * 6 * k;
    const ey = y + len;
    g.strokeStyle = twigColor;
    g.globalAlpha = 0.80;
    g.lineWidth = Math.max(0.42, 0.68 * k);
    g.beginPath();
    g.moveTo(x, y);
    g.bezierCurveTo(c1x, c1y, c2x, c2y, ex, ey);
    g.stroke();

    const detailRng = mulberry32((rng() * 0x100000000) >>> 0);
    if (pal.winter) {
      // Crisp hoarfrost backlight ribbon catching winter light along the full weeping birch strand
      g.strokeStyle = pal.rimeTwig;
      g.globalAlpha = pal.day ? 0.68 : 0.50;
      g.lineWidth = Math.max(0.38, 0.56 * k);
      g.beginPath();
      g.moveTo(x + lightDir * 0.5 * k, y - 0.3 * k);
      g.bezierCurveTo(c1x + lightDir * 0.5 * k, c1y - 0.3 * k, c2x + lightDir * 0.42 * k, c2y - 0.25 * k, ex + lightDir * 0.28 * k, ey - 0.2 * k);
      g.stroke();

      // Cascading winter rime curtain: alternating feathered frost plumes, frosted twiglets &
      // sparse clinging bronze-russet winter leaves along the drooping strand
      const nodes = Math.max(5, Math.round(len / (7.6 * k)));
      for (let i = 1; i <= nodes; i++) {
        const t = i / (nodes + 0.5);
        const mt = 1 - t;
        const px = mt * mt * mt * x + 3 * mt * mt * t * c1x + 3 * mt * t * t * c2x + t * t * t * ex;
        const py = mt * mt * mt * y + 3 * mt * mt * t * c1y + 3 * mt * t * t * c2y + t * t * t * ey;
        const tx = 3 * mt * mt * (c1x - x) + 6 * mt * t * (c2x - c1x) + 3 * t * t * (ex - c2x);
        const ty = 3 * mt * mt * (c1y - y) + 6 * mt * t * (c2y - c1y) + 3 * t * t * (ey - c2y);
        const tanA = Math.atan2(ty, tx);
        const side = i % 2 ? 1 : -1;
        const reach = (5.0 - t * 2.0) * k * (0.82 + detailRng() * 0.38);

        // Tightly clinging frosted birch bud / rime crystal droplet hugging the weeping strand
        const frostLen = (4.4 - t * 1.6) * k * (0.82 + detailRng() * 0.34);
        const fAng = tanA + side * (0.54 + detailRng() * 0.36);
        g.fillStyle = pal.rimeShadow;
        g.globalAlpha = (pal.day ? 0.34 : 0.28);
        leafAt(g, px, py + 0.5 * k, fAng, frostLen * 1.05, frostLen * 0.44);
        g.fillStyle = detailRng() < 0.58 ? pal.snowLight : pal.rimeTwig;
        g.globalAlpha = (pal.day ? 0.80 : 0.64) + detailRng() * 0.16;
        leafAt(g, px, py, fAng, frostLen * 0.92, frostLen * 0.38);

        // Occasional paired frosted marcescent bronze winter leaf (quiet Hasui earthy warmth)
        if (detailRng() < 0.30) {
          const lSize = (4.8 - t * 1.6) * k * (0.82 + detailRng() * 0.28);
          const lCol = pickLeafColor(pal, detailRng, side * lightDir > 0 ? 0.45 : -0.35);
          drawFrostedLeaf(g, px, py, tanA - side * (0.52 + detailRng() * 0.38), lSize, lSize * 0.48, pal, lCol, pal.day ? 0.82 : 0.80);
        } else if (t < 0.72 && detailRng() < 0.34) {
          // Paired smaller opposite frost crystal leaf
          const f2 = frostLen * 0.72;
          g.fillStyle = pal.rimeTwig;
          g.globalAlpha = pal.day ? 0.66 : 0.50;
          leafAt(g, px, py + 1.0 * k, tanA - side * (0.50 + detailRng() * 0.34), f2, f2 * 0.42);
        }
      }
      // Overwintering birch catkin tip on ~46% of strands
      if (detailRng() < 0.46) {
        g.fillStyle = pal.catkin;
        g.globalAlpha = 0.78;
        withFrame(g, ex, ey, Math.atan2(ey - c2y, ex - c2x), () => {
          g.beginPath();
          g.ellipse(2.5 * k, 0, 3.0 * k, 0.88 * k, 0, 0, TAU);
          g.fill();
        });
      }
      g.globalAlpha = 1;
      resetTransform(g);
      return;
    }

    g.globalAlpha = 1;

    const n = Math.max(5, Math.round(len / (6.4 * k)));
    for (let i = 1; i <= n; i++) {
      const t = i / (n + 0.5);
      const mt = 1 - t;
      const px = mt * mt * mt * x + 3 * mt * mt * t * c1x + 3 * mt * t * t * c2x + t * t * t * ex;
      const py = mt * mt * mt * y + 3 * mt * mt * t * c1y + 3 * mt * t * t * c2y + t * t * t * ey;
      const tx = 3 * mt * mt * (c1x - x) + 6 * mt * t * (c2x - c1x) + 3 * t * t * (ex - c2x);
      const ty = 3 * mt * mt * (c1y - y) + 6 * mt * t * (c2y - c1y) + 3 * t * t * (ey - c2y);
      const tanA = Math.atan2(ty, tx);
      const side = i % 2 ? 1 : -1;
      const size = (5.4 - t * 2.3) * k * (0.82 + detailRng() * 0.34);
      g.fillStyle = pickLeafColor(pal, detailRng, side * lightDir > 0 ? 0.55 : -0.35);
      g.globalAlpha = 0.86 + detailRng() * 0.12;
      leafAt(g, px, py, tanA + side * (0.58 + detailRng() * 0.42), size, size * (0.48 + detailRng() * 0.1));
      // Occasional paired leaf on the opposite side near the upper/mid strand
      if (t < 0.72 && detailRng() < 0.38) {
        const s2 = size * (0.72 + detailRng() * 0.25);
        g.fillStyle = pickLeafColor(pal, detailRng, -side * lightDir > 0 ? 0.45 : -0.45);
        leafAt(g, px, py + 1.2 * k, tanA - side * (0.52 + detailRng() * 0.38), s2, s2 * 0.5);
      }
    }
    // Delicate hanging birch catkin near tip on ~30% of strands
    if (detailRng() < 0.30) {
      g.fillStyle = pal.leafDark;
      g.globalAlpha = 0.75;
      withFrame(g, ex, ey, Math.atan2(ey - c2y, ex - c2x), () => {
        g.beginPath();
        g.ellipse(2.6 * k, 0, 3.2 * k, 0.9 * k, 0, 0, TAU);
        g.fill();
      });
    }
    g.globalAlpha = 1;
    resetTransform(g);
  }

  /* ------------------------------------------------------------------ */
  /* Trees                                                               */
  /* ------------------------------------------------------------------ */
  function buildSpine(x0, y0, c1x, c1y, c2x, c2y, x1, y1, baseWidth, steps, o) {
    const spine = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const mt = 1 - t;
      const px = mt * mt * mt * x0 + 3 * mt * mt * t * c1x + 3 * mt * t * t * c2x + t * t * t * x1;
      const py = mt * mt * mt * y0 + 3 * mt * mt * t * c1y + 3 * mt * t * t * c2y + t * t * t * y1;
      const w = baseWidth * (1 - t * o.taper) * (1 + o.flare * Math.exp(-t * 8.5));
      const wl = o.wobble ? (valueNoise1D(t * 14, o.seed + 3) - 0.5) * w * o.wobble : 0;
      const wr = o.wobble ? (valueNoise1D(t * 14, o.seed + 17) - 0.5) * w * o.wobble : 0;
      spine.push({ x: px, y: py, w, t, lx: px - w * 0.5 + wl, rx: px + w * 0.5 + wr });
    }
    return spine;
  }

  function sampleSpine(spine, t) {
    const last = spine.length - 1;
    const f = clamp(t, 0, 1) * last;
    const i = Math.min(last - 1, Math.floor(f));
    const u = f - i;
    const a = spine[i];
    const b = spine[i + 1];
    return {
      x: a.x + (b.x - a.x) * u,
      y: a.y + (b.y - a.y) * u,
      w: a.w + (b.w - a.w) * u,
      ang: Math.atan2(b.x - a.x, a.y - b.y),
    };
  }

  /*
   * Continuous curved longitudinal shading ribbon along the trunk spine.
   * Zero segment stair-stepping at any lean angle, with subtle hand-carved wobble.
   */
  function fillSpineRibbon(g, spine, litOnRight, u0, u1, fill, wobbleAmp, seed) {
    const n = spine.length - 1;
    const xAt = (s, u, wOff) => {
      const uu = clamp(u + wOff, -0.05, 1.05);
      return litOnRight ? s.lx + (s.rx - s.lx) * uu : s.rx - (s.rx - s.lx) * uu;
    };
    g.fillStyle = fill;
    g.beginPath();
    for (let i = 0; i <= n; i++) {
      const s = spine[i];
      const w0 = wobbleAmp && u0 > 0.01 ? (valueNoise1D(s.t * 18, seed) - 0.5) * wobbleAmp : 0;
      const x = xAt(s, u0, w0);
      const y = i === 0 ? s.y + 8 : s.y;
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    for (let i = n; i >= 0; i--) {
      const s = spine[i];
      const w1 = wobbleAmp && u1 < 0.99 ? (valueNoise1D(s.t * 18, seed + 37) - 0.5) * wobbleAmp : 0;
      const x = xAt(s, u1, w1);
      const y = i === 0 ? s.y + 8 : s.y;
      g.lineTo(x, y);
    }
    g.closePath();
    g.fill();
  }

  /* Organic diamond-fissured silver-birch basal bark (rhytidome) without spiky black flames. */
  function drawBasalRhytidome(g, spine, o, tones, litOnRight) {
    const { age, rng, height, baseWidth, detail } = o;
    const base = spine[0];
    const w0 = base.rx - base.lx;
    const collarH = height * (0.022 + age * 0.036 + rng() * 0.014);
    const fissureReach = height * (0.055 + age * 0.095 + rng() * 0.025);

    // 1. Low, gently undulating ground-hugging charcoal collar (no tall shark-teeth)
    g.fillStyle = o.rootBark;
    g.beginPath();
    g.moveTo(base.lx - 4, base.y + 10);
    const cols = 16;
    for (let c = 0; c <= cols; c++) {
      const f = c / cols;
      const shadeBias = litOnRight ? (1.16 - f * 0.44) : (0.72 + f * 0.44);
      const undul = 0.65 + valueNoise1D(f * 5.2, o.seed + 51) * 0.55;
      g.lineTo(base.lx - 2 + (w0 + 4) * f, base.y - collarH * shadeBias * undul);
    }
    g.lineTo(base.rx + 4, base.y + 10);
    g.closePath();
    g.fill();

    // 2. Diamond-cracked vertical charcoal fissures tapering organically into the white bark
    const fissures = Math.round((detail === 2 ? 12 : 7) + age * 10);
    for (let i = 0; i < fissures; i++) {
      const hFrac = rng() * rng(); // denser near base, breaking apart higher up
      const tPos = (collarH * 0.45 + hFrac * (fissureReach - collarH * 0.3)) / height;
      const sp = sampleSpine(spine, clamp(tPos, 0.005, 0.24));
      const u = (rng() - 0.5) * 0.92;
      const fw = sp.w * (0.045 + (1 - hFrac) * 0.085 + rng() * 0.04);
      const fh = sp.w * (0.28 + (1 - hFrac) * 0.55 + rng() * 0.35);
      g.fillStyle = o.rootBark;
      g.globalAlpha = 0.72 + (1 - hFrac) * 0.26;
      withFrame(g, sp.x, sp.y, sp.ang, () => {
        const cx = u * sp.w * 0.5;
        const skew = (rng() - 0.5) * fw * 0.8;
        g.beginPath();
        g.moveTo(cx + skew * 0.4, -fh * 0.55);
        g.quadraticCurveTo(cx + fw * 0.65, -fh * 0.08, cx + fw * 0.45, fh * 0.24);
        g.lineTo(cx - skew * 0.3, fh * 0.55);
        g.quadraticCurveTo(cx - fw * 0.62, fh * 0.08, cx - fw * 0.42, -fh * 0.22);
        g.closePath();
        g.fill();
      });
    }

    // 3. Exposed warm grey/cork inner-bark channels & raised silver bark plates inside collar
    if (o.innerBark) {
      const platesN = Math.round((detail === 2 ? 9 : 4) + age * 6);
      g.strokeStyle = o.innerBark;
      g.lineCap = 'round';
      for (let p = 0; p < platesN; p++) {
        const fx = base.lx + w0 * (0.10 + rng() * 0.80);
        const yStart = base.y - rng() * collarH * 0.25;
        const len = collarH * (0.35 + rng() * 0.85);
        g.globalAlpha = 0.26 + rng() * 0.24;
        g.lineWidth = Math.max(0.7, baseWidth * (0.016 + rng() * 0.022));
        g.beginPath();
        g.moveTo(fx, yStart);
        g.bezierCurveTo(fx + (rng() - 0.5) * 3, yStart - len * 0.35, fx + (rng() - 0.5) * 3.5, yStart - len * 0.7, fx + (rng() - 0.5) * 2.5, yStart - len);
        g.stroke();
      }
      // Thin pale horizontal paper-bark edges catching light near top of collar
      if (detail === 2) {
        g.fillStyle = tones.mid;
        for (let k = 0; k < 5; k++) {
          const sp = sampleSpine(spine, (collarH * (0.45 + rng() * 0.75)) / height);
          const u = (litOnRight ? 0.15 : -0.15) + (rng() - 0.5) * 0.45;
          g.globalAlpha = 0.32 + rng() * 0.22;
          withFrame(g, sp.x, sp.y, sp.ang, () => {
            drawLenticelStroke(g, u * sp.w * 0.5, 0, sp.w * (0.08 + rng() * 0.12), Math.max(0.8, sp.w * 0.022), (rng() - 0.5), rng);
          });
        }
      }
    }
    g.globalAlpha = 1;
  }

  function paintTrunk(g, spine, o) {
    const { lightX, detail, age, rng, height } = o;
    const n = spine.length - 1;
    const base = spine[0];
    const litOnRight = lightX >= spine[Math.floor(n * 0.5)].x;

    const trace = () => {
      g.beginPath();
      g.moveTo(base.lx, base.y + 8);
      for (let i = 1; i <= n; i++) g.lineTo(spine[i].lx, spine[i].y);
      for (let i = n; i >= 0; i--) g.lineTo(spine[i].rx, spine[i].y);
      g.closePath();
    };
    trace();
    g.fillStyle = o.shade;
    g.fill();

    g.save();
    trace();
    g.clip();

    const tones = {
      rim: mixHex(o.shade, o.mid, 0.48),
      shade: o.shade,
      core: mixHex(o.shade, '#000000', 0.24),
      mid: o.mid,
      light: o.light,
      hi: o.warmRim || mixHex(o.light, '#ffffff', 0.36),
    };

    // Smooth curved longitudinal screenprint bands — zero stair-stepping!
    if (detail === 2) {
      fillSpineRibbon(g, spine, litOnRight, -0.02, 0.065, tones.rim, 0.010, o.seed + 11);
      fillSpineRibbon(g, spine, litOnRight, 0.16, 0.33, tones.core, 0.020, o.seed + 23);
      fillSpineRibbon(g, spine, litOnRight, 0.33, 0.49, tones.mid, 0.024, o.seed + 31);
      fillSpineRibbon(g, spine, litOnRight, 0.49, 1.03, tones.light, 0.022, o.seed + 43);
      fillSpineRibbon(g, spine, litOnRight, 0.81, 0.94, tones.hi, 0.016, o.seed + 59);
    } else if (detail === 1) {
      fillSpineRibbon(g, spine, litOnRight, -0.02, 0.07, tones.rim, 0.010, o.seed + 11);
      fillSpineRibbon(g, spine, litOnRight, 0.20, 0.35, tones.core, 0.018, o.seed + 23);
      fillSpineRibbon(g, spine, litOnRight, 0.35, 0.50, tones.mid, 0.020, o.seed + 31);
      fillSpineRibbon(g, spine, litOnRight, 0.50, 1.03, tones.light, 0.018, o.seed + 43);
    } else {
      fillSpineRibbon(g, spine, litOnRight, 0.52, 1.03, tones.light, 0.015, o.seed + 43);
    }

    if (detail === 0) {
      if (o.farMark) {
        g.fillStyle = o.farMark;
        const marks = Math.floor(height / 54);
        for (let m = 0; m < marks; m++) {
          const sp = sampleSpine(spine, 0.08 + rng() * 0.85);
          g.globalAlpha = 0.22 + rng() * 0.2;
          withFrame(g, sp.x, sp.y, sp.ang, () => {
            g.fillRect((rng() - 0.5) * sp.w * 0.4 - sp.w * 0.15, 0, sp.w * (0.22 + rng() * 0.18), Math.max(0.8, sp.w * 0.06));
          });
        }
        g.globalAlpha = 1;
      }
      g.restore();
      return;
    }

    // Subtle ground occlusion gradient at the root collar
    const occ = g.createLinearGradient(0, base.y - height * 0.11, 0, base.y + 6);
    occ.addColorStop(0, 'rgba(0,0,0,0)');
    occ.addColorStop(1, tones.core);
    g.globalAlpha = 0.48;
    g.fillStyle = occ;
    g.fillRect(base.lx - 10, base.y - height * 0.11, (base.rx - base.lx) + 20, height * 0.11 + 14);
    g.globalAlpha = 1;

    // A. Diamond-fissured silver-birch basal rhytidome
    if (o.hasRoot && o.rootBark && age > 0.18) {
      drawBasalRhytidome(g, spine, o, tones, litOnRight);
    }

    // B. Foreshortened lenticels wrapping the curved cylinder
    const bandSpacing = (detail === 2 ? 24 : 31) - age * 9;
    const bands = Math.max(4, Math.floor(height / bandSpacing));
    for (let bIdx = 0; bIdx < bands; bIdx++) {
      const tb = 0.07 + (bIdx / bands) * 0.87 + (rng() - 0.5) * 0.04;
      if (tb > 0.96 || rng() < 0.15) continue;
      const strokes = 1 + Math.floor(rng() * (detail === 2 ? 4 : 2.6));
      for (let s = 0; s < strokes; s++) {
        const sp = sampleSpine(spine, tb + (rng() - 0.5) * (14 / height));
        const u = (rng() - 0.5) * 1.32;
        const fore = Math.sqrt(Math.max(0.08, 1 - u * u * 1.48));
        const halfLen = sp.w * (0.10 + rng() * (0.18 + age * 0.12)) * fore;
        const thick = Math.max(0.68, sp.w * (0.015 + rng() * (0.020 + age * 0.015)));
        const litSide = litOnRight ? u > 0 : u < 0;
        g.fillStyle = o.mark;
        g.globalAlpha = (0.42 + rng() * 0.44) * (litSide ? 1 : 0.58);
        withFrame(g, sp.x, sp.y, sp.ang, () => {
          drawLenticelStroke(g, u * sp.w * 0.5, 0, halfLen, thick, u * sp.w * 0.05 + (rng() - 0.5) * 0.8, rng);
        });
      }
      // Eyebrow branch-scar knots
      if (rng() > 0.90 - age * 0.12) {
        const sp = sampleSpine(spine, tb);
        const u = (rng() - 0.5) * 0.52;
        g.fillStyle = o.mark;
        g.globalAlpha = 0.72 + rng() * 0.22;
        withFrame(g, sp.x, sp.y, sp.ang, () => {
          drawBirchKnot(g, u * sp.w * 0.5, 0, sp.w * (0.23 + rng() * 0.26), sp.w * (0.11 + rng() * 0.10), rng);
        });
      }
      // Papery birch bark peel curls catching moonlight / morning sun
      if (detail === 2 && o.peel && rng() > 0.78 - age * 0.18) {
        const sp = sampleSpine(spine, tb + 0.01);
        const u = (litOnRight ? 0.22 : -0.22) + (rng() - 0.5) * 0.34;
        const hl = sp.w * (0.12 + rng() * 0.18);
        withFrame(g, sp.x, sp.y, sp.ang, () => {
          g.globalAlpha = 0.58;
          g.fillStyle = o.peel;
          drawLenticelStroke(g, u * sp.w * 0.5, 0, hl, Math.max(0.8, sp.w * 0.022), -1.2, rng);
          g.globalAlpha = 0.44;
          g.fillStyle = tones.core;
          drawLenticelStroke(g, u * sp.w * 0.5 + 1, Math.max(1.2, sp.w * 0.028), hl * 0.82, Math.max(0.5, sp.w * 0.011), 0.6, rng);
        });
      }
    }
    g.globalAlpha = 1;

    // C. Hairline papery striations on foreground birches
    if (detail === 2) {
      g.strokeStyle = o.mark;
      g.lineWidth = 0.55;
      const lines = Math.floor(height / 7.5);
      for (let i = 0; i < lines; i++) {
        const sp = sampleSpine(spine, 0.06 + rng() * 0.9);
        const u = (rng() - 0.5) * 0.92;
        const half = sp.w * (0.10 + rng() * 0.22);
        g.globalAlpha = 0.045 + rng() * 0.075;
        withFrame(g, sp.x, sp.y, sp.ang, () => {
          g.beginPath();
          g.moveTo(u * sp.w * 0.5 - half, 0);
          g.lineTo(u * sp.w * 0.5 + half, (rng() - 0.5) * 0.8);
          g.stroke();
        });
      }
      g.globalAlpha = 1;
    }

    // D. Branch-collar chevrons beneath every limb and fork
    if (o.chevrons) {
      g.fillStyle = o.mark;
      for (const c of o.chevrons) {
        const sp = sampleSpine(spine, clamp(c.t - 0.006, 0.05, 0.98));
        const w = sp.w * (0.52 + rng() * 0.28);
        const h = sp.w * (0.18 + rng() * 0.13);
        g.globalAlpha = 0.76 + rng() * 0.18;
        withFrame(g, sp.x, sp.y, sp.ang, () => drawChevron(g, c.dir * sp.w * 0.12, -h * 0.15, w, h));
        if (o.pal?.winter) {
          // Soft snow pocket nestled just above the branch collar
          g.fillStyle = o.pal.snowLight;
          g.globalAlpha = o.pal.day ? 0.72 : 0.56;
          withFrame(g, sp.x, sp.y, sp.ang, () => {
            g.beginPath();
            g.ellipse(c.dir * sp.w * 0.24, -h * 0.42, w * 0.34, Math.max(1.0, h * 0.28), -c.dir * 0.18, 0, TAU);
            g.fill();
          });
          g.fillStyle = o.mark;
        }
      }
      g.globalAlpha = 1;
    }

    // E. Winter windward/upper-edge snow dusting clinging to leaning trunks
    if (o.pal?.winter && detail >= 1) {
      const leanSign = spine[n].x - base.x;
      if (Math.abs(leanSign) > 10) {
        const snowOnRight = leanSign < 0; // leaning left exposes right flank upward; leaning right exposes left flank
        const snowOnLitSide = snowOnRight === litOnRight;
        const u0 = snowOnLitSide ? 0.84 : -0.02;
        const u1 = snowOnLitSide ? 1.04 : 0.17;
        g.globalAlpha = o.pal.day ? 0.58 : 0.42;
        fillSpineRibbon(g, spine, litOnRight, u0, u1, snowOnLitSide ? o.pal.snowLight : o.pal.snowMid, 0.022, o.seed + 91);
        g.globalAlpha = 1;
      }
    }

    g.restore();
  }

  /* Tapered Catmull-Rom bough with secondary/tertiary twigs + feathery botanical leaf spray. */
  function drawBough(g, attach, dir, o) {
    const { rng, detail, k } = o;
    const len = o.baseWidth * (2.6 + rng() * 3.4) * (o.tScale || 1);
    const rise = len * (0.20 + rng() * 0.36);
    const droop = len * (0.08 + rng() * 0.22);
    const p0 = { x: attach.x + dir * attach.w * 0.10, y: attach.y };
    const p1 = { x: p0.x + dir * len * (0.28 + rng() * 0.08), y: p0.y - rise * (0.55 + (rng() - 0.5) * 0.22) };
    const p2 = { x: p0.x + dir * len * (0.64 + rng() * 0.08), y: p0.y - rise * (0.92 + (rng() - 0.5) * 0.22) };
    const p3 = { x: p0.x + dir * len * (1.0 + rng() * 0.10), y: p0.y - rise * 0.74 + droop };
    const bW = Math.max(1.1, attach.w * (0.11 + rng() * 0.055));
    resetTransform(g);
    g.fillStyle = o.twig;
    const main = taperedCurve(g, [p0, p1, p2, p3], bW, Math.max(0.42, bW * 0.10));
    if (o.pal?.winter) {
      // Delicate snow ribbon settling cleanly along the upper ridge of the birch bough
      g.fillStyle = o.pal.snowLight;
      g.globalAlpha = o.pal.day ? 0.78 : 0.60;
      taperedCurve(g, [
        { x: p0.x + dir * len * 0.05, y: p0.y - bW * 0.42 },
        { x: p1.x, y: p1.y - bW * 0.38 },
        { x: p2.x, y: p2.y - bW * 0.24 },
        { x: p3.x - dir * len * 0.08, y: p3.y - bW * 0.12 },
      ], Math.max(0.7, bW * 0.42), 0.28, 6);
      g.globalAlpha = 1;
      g.fillStyle = o.twig;
    }
    const sprayAnchors = [pointOn(main, 0.55), pointOn(main, 0.78), p3];

    const sec = (detail === 2 ? 2 : 1) + Math.floor(rng() * (detail === 2 ? 3 : 2));
    for (let s = 0; s < sec; s++) {
      const f = 0.28 + (s / Math.max(1, sec)) * 0.52 + rng() * 0.12;
      const a = pointOn(main, clamp(f, 0.24, 0.88));
      const up = rng() < 0.62;
      const sl = len * (0.24 + rng() * 0.28);
      const q1 = { x: a.x + dir * sl * 0.45, y: a.y - (up ? sl * 0.38 : -sl * 0.10) };
      const q2 = { x: a.x + dir * sl * (0.92 + rng() * 0.2), y: a.y - (up ? sl * 0.48 : -sl * 0.28) + rng() * 4 };
      const sw = Math.max(0.45, a.w * 0.60);
      const secLine = taperedCurve(g, [a, q1, q2], sw, 0.32, 6);
      sprayAnchors.push(pointOn(secLine, 0.65), q2);
      if (detail === 2 && rng() < 0.65) {
        const b = pointOn(secLine, 0.45 + rng() * 0.35);
        const tl = sl * (0.36 + rng() * 0.30);
        const r2 = { x: b.x + dir * tl * 0.9, y: b.y - tl * (0.18 + rng() * 0.46) };
        taperedCurve(g, [b, { x: (b.x + r2.x) * 0.5, y: (b.y + r2.y) * 0.5 - 2 }, r2], Math.max(0.36, b.w * 0.58), 0.28, 5);
        sprayAnchors.push(r2);
      }
    }

    return {
      foliage: () => {
        if (!o.hasLeaves) return;
        const strands = detail === 2 ? 3 + Math.floor(rng() * 3) : 2 + Math.floor(rng() * 2);
        for (let i = 0; i < strands; i++) {
          const anchor = sprayAnchors[Math.floor(rng() * sprayAnchors.length)];
          drawWeepingStrand(g, anchor.x, anchor.y, dir, len * (0.36 + rng() * 0.52), k, o.pal, rng, o.lightDir, o.twig);
        }
        // Feathery multi-layered birch leaf sprays woven along the bough's twig anchors
        const spread = (detail === 2 ? 22 : 16) * k * (0.85 + rng() * 0.45) * (o.tScale || 1);
        drawLeafSpray(g, sprayAnchors, dir, spread, o.pal, rng, o.lightDir, k * (detail === 2 ? 1.0 : 0.84), detail, o.twig);
      },
    };
  }

  /* Faint distant limb with airy misty leaf tufts (not round solid ovals). */
  function drawFarBough(g, attach, dir, o) {
    const { rng, k } = o;
    const len = o.baseWidth * (3.0 + rng() * 3.8);
    const rise = len * (0.28 + rng() * 0.36);
    const p0 = { x: attach.x, y: attach.y };
    const p1 = { x: p0.x + dir * len * 0.45, y: p0.y - rise * 0.72 };
    const p2 = { x: p0.x + dir * len, y: p0.y - rise * 0.62 };
    resetTransform(g);
    g.fillStyle = o.shade;
    taperedCurve(g, [p0, p1, p2], Math.max(0.75, attach.w * 0.16), 0.35, 5);
    if (o.farFoliage && rng() < 0.72) {
      const crownRng = mulberry32((rng() * 0x100000000) >>> 0);
      g.fillStyle = o.farFoliage;
      if (o.pal?.winter) {
        // Soft misty distant hoarfrost foliage (muted farFoliage tone so distant crowns never sparkle like confetti)
        drawSnowSaddle(g, p0.x, p0.y - 0.5, p1.x, p1.y - 0.7, p2.x, p2.y - 0.4, 1.2 * k, o.pal, o.pal.day ? 0.38 : 0.24);
        const count = 7 + Math.floor(crownRng() * 6);
        g.fillStyle = o.farFoliage;
        for (let i = 0; i < count; i++) {
          const f = 0.32 + crownRng() * 0.68;
          const ax = p0.x + (p2.x - p0.x) * f + (crownRng() - 0.5) * 14 * k;
          const ay = p0.y + (p2.y - p0.y) * f + (crownRng() - 0.45) * 9 * k;
          g.globalAlpha = 0.20 + crownRng() * 0.22;
          const l = (3.8 + crownRng() * 2.8) * k;
          leafAt(g, ax, ay, (dir >= 0 ? 0.28 : Math.PI - 0.28) + (crownRng() - 0.5) * 1.2, l, l * 0.46);
        }
        g.globalAlpha = 1;
        resetTransform(g);
        return;
      }
      const count = 9 + Math.floor(crownRng() * 8);
      for (let i = 0; i < count; i++) {
        const f = 0.35 + crownRng() * 0.75;
        const ax = p0.x + (p2.x - p0.x) * f + (crownRng() - 0.5) * 18 * k;
        const ay = p0.y + (p2.y - p0.y) * f + (crownRng() - 0.4) * 12 * k;
        g.globalAlpha = 0.24 + crownRng() * 0.28;
        const l = (4.2 + crownRng() * 3.5) * k;
        leafAt(g, ax, ay, (dir >= 0 ? 0.3 : Math.PI - 0.3) + (crownRng() - 0.5) * 1.4, l, l * 0.55);
      }
      g.globalAlpha = 1;
      resetTransform(g);
    }
  }

  function drawTrunkFork(g, origin, forkT, o) {
    const { rng } = o;
    const forkDir = (o.lightX - origin.x >= 0 ? 1 : -1) * (rng() < 0.7 ? 1 : -1);
    const forkLean = forkDir * (42 + rng() * 76);
    const forkH = o.height * (1 - forkT) * (0.85 + rng() * 0.25);
    const startW = origin.w * (0.62 + rng() * 0.16);
    const steps = o.detail === 2 ? 22 : 16;
    const ex = origin.x + forkLean;
    const ey = origin.y - forkH;
    const spine = buildSpine(
      origin.x, origin.y,
      origin.x + forkLean * 0.22 + (rng() - 0.5) * 12, origin.y - forkH * 0.35,
      origin.x + forkLean * 0.7, origin.y - forkH * 0.7,
      ex, ey, startW, steps, { flare: 0, taper: 0.5, wobble: 0.05, seed: o.seed + 77 },
    );
    const chevrons = [];
    let foliage = null;
    if (o.hasLeaves && rng() < 0.85) {
      const t = 0.42 + rng() * 0.42;
      const at = sampleSpine(spine, t);
      chevrons.push({ t, dir: forkDir });
      foliage = drawBough(g, at, forkDir, { ...o, baseWidth: startW, tScale: 0.85 }).foliage;
    }
    paintTrunk(g, spine, { ...o, height: forkH, baseWidth: startW, hasRoot: false, chevrons });
    if (foliage) foliage();
    return forkDir;
  }

  /* Birch with cubic S-curve spine, age-driven weathering, optional Y-fork & feathery crown. */
  function drawBirchTree(g, o) {
    const { x, baseY, height, baseWidth, lean, bendA, bendB, lightX, detail, rng } = o;
    const age = o.age ?? 0.6;
    const steps = detail === 2 ? 40 : detail === 1 ? 28 : 14;
    const topX = x + lean;
    const topY = baseY - height;
    const c1x = x + lean * 0.28 + bendA;
    const c1y = baseY - height * (0.30 + (rng() - 0.5) * 0.08);
    const c2x = x + lean * 0.74 + bendB;
    const c2y = baseY - height * (0.70 + (rng() - 0.5) * 0.08);
    const spine = buildSpine(x, baseY, c1x, c1y, c2x, c2y, topX, topY, baseWidth, steps, {
      flare: 0.22 + age * 0.22,
      taper: 0.38 + (1 - age) * 0.16,
      wobble: detail >= 1 ? 0.05 + age * 0.065 : 0.03,
      seed: o.seed,
    });
    const style = { ...o, age, lightDir: lightX >= x ? 1 : -1 };
    const chevrons = [];
    const after = [];

    if (o.canFork && detail >= 1 && rng() < 0.34) {
      const forkT = 0.36 + rng() * 0.28;
      const origin = sampleSpine(spine, forkT);
      const forkDir = drawTrunkFork(g, origin, forkT, style);
      chevrons.push({ t: forkT, dir: forkDir });
    }

    let perchT = -1;
    if (o.owlPerch && detail >= 1) {
      perchT = clamp((baseY - o.owlPerch.targetY) / height, 0.36, 0.72);
      const at = sampleSpine(spine, perchT);
      const pDir = o.owlPerch.dir;
      const pLen = Math.max(58 * o.k, at.w * 4.0);
      const p0 = { x: at.x + pDir * at.w * 0.08, y: at.y };
      const p1 = { x: p0.x + pDir * pLen * 0.34, y: p0.y - pLen * 0.07 };
      const p2 = { x: p0.x + pDir * pLen * 0.72, y: p0.y - pLen * 0.03 };
      const p3 = { x: p0.x + pDir * pLen * 1.08, y: p0.y + pLen * 0.08 };
      const bW = Math.max(5.0 * o.k, at.w * 0.34);
      resetTransform(g);
      g.fillStyle = o.shade;
      const line = taperedCurve(g, [p0, p1, p2, p3], bW, Math.max(1.2, bW * 0.24), 9);
      // Lit birch bark top edge + tiny lenticel dashes so the perch reads as a real birch limb
      g.fillStyle = o.mid;
      const litPts = [
        { x: p0.x, y: p0.y - bW * 0.20 },
        { x: p1.x, y: p1.y - bW * 0.16 },
        { x: p2.x, y: p2.y - bW * 0.11 },
        { x: p3.x, y: p3.y - bW * 0.05 },
      ];
      taperedCurve(g, litPts, bW * 0.48, 0.45, 7);
      g.fillStyle = o.light;
      g.globalAlpha = 0.72;
      taperedCurve(g, [
        { x: p0.x, y: p0.y - bW * 0.30 },
        { x: p1.x, y: p1.y - bW * 0.24 },
        { x: p2.x, y: p2.y - bW * 0.16 },
      ], bW * 0.24, 0.4, 6);
      if (o.pal?.winter) {
        // Soft snow pillow resting on top of the owl perch limb (leaving inner talon grip crisp)
        g.fillStyle = o.pal.snowLight;
        g.globalAlpha = o.pal.day ? 0.86 : 0.70;
        taperedCurve(g, [
          { x: p0.x + pDir * pLen * 0.04, y: p0.y - bW * 0.44 },
          { x: p0.x + pDir * pLen * 0.22, y: p1.y - bW * 0.42 },
          { x: p0.x + pDir * pLen * 0.33, y: p1.y - bW * 0.36 },
        ], bW * 0.34, bW * 0.14, 5);
        taperedCurve(g, [
          { x: p0.x + pDir * pLen * 0.56, y: p2.y - bW * 0.34 },
          { x: p0.x + pDir * pLen * 0.76, y: p2.y - bW * 0.28 },
          { x: p3.x - pDir * pLen * 0.08, y: p3.y - bW * 0.14 },
        ], bW * 0.26, 0.4, 5);
      }
      g.globalAlpha = 1;
      // Outer delicate twig & small autumn leaf tip past the owl seat
      const tipA = pointOn(line, 0.76);
      const tipEnd = { x: tipA.x + pDir * pLen * 0.34, y: tipA.y - pLen * 0.22 };
      g.fillStyle = o.twig;
      taperedCurve(g, [tipA, { x: (tipA.x + tipEnd.x) * 0.5, y: tipA.y - pLen * 0.14 }, tipEnd], Math.max(0.8, tipA.w * 0.55), 0.35, 5);
      after.push(() => {
        drawWeepingStrand(g, p3.x, p3.y, pDir, pLen * 0.48, o.k * 0.85, o.pal, rng, style.lightDir, o.twig);
        drawLeafSpray(g, [tipEnd, p3], pDir, 12 * o.k, o.pal, rng, style.lightDir, o.k * 0.78, 1, o.twig);
      });
      chevrons.push({ t: perchT, dir: pDir });
      const seat = pointOn(line, 0.42);
      o.owlPerch.result = {
        x: seat.x,
        y: seat.y - seat.w * 0.42,
        dir: pDir,
        facing: (lightX >= seat.x ? 1 : -1),
        slope: clamp(seat.ty / (Math.abs(seat.tx) || 1), -0.16, 0.16) * (pDir >= 0 ? 1 : -1),
        branchW: seat.w,
        scale: 20.5 * o.k,
        seed: (o.seed ^ 0x0B15) >>> 0,
      };
    }

    if (detail >= 1 && o.hasLeaves) {
      const fullness = rng();
      const count = o.boughCount || (fullness < 0.14 ? 2 : fullness < 0.60 ? 3 : 4);
      const tMin = o.boughMinT ?? (0.44 + rng() * 0.20);
      const tMax = o.boughMaxT ?? 0.96;
      const span = Math.max(0.18, tMax - tMin);
      for (let b = 0; b < count; b++) {
        let t = Math.min(0.97, tMin + ((b + 0.15 + rng() * 0.7) / count) * span);
        if (perchT > 0 && Math.abs(t - perchT) < 0.15) t = Math.min(0.96, perchT + 0.16 + rng() * 0.08);
        const at = sampleSpine(spine, t);
        const dir = o.forceDir ?? (rng() < 0.62 ? style.lightDir : -style.lightDir);
        chevrons.push({ t, dir });
        const res = drawBough(g, at, dir, style);
        if (rng() < 0.42) after.push(res.foliage);
        else res.foliage();
      }
    } else if (detail === 0) {
      const count = 1 + Math.floor(rng() * 2.4);
      for (let b = 0; b < count; b++) {
        const at = sampleSpine(spine, 0.56 + rng() * 0.38);
        drawFarBough(g, at, rng() < 0.6 ? style.lightDir : -style.lightDir, style);
      }
    }

    paintTrunk(g, spine, { ...style, chevrons, hasRoot: true });
    for (const paint of after) paint();
    resetTransform(g);
  }

  /* Overhead cathedral canopy sprays drooping gently from above the top frame edge. */
  function drawOverheadCanopy(g, xStart, xEnd, yTop, count, pal, rng, lightX, k, twigColor, detail) {
    for (let i = 0; i < count; i++) {
      const cx = xStart + ((i + 0.15 + rng() * 0.7) / count) * (xEnd - xStart);
      const dir = cx < lightX ? 1 : -1;
      const drop = (32 + rng() * 68) * k;
      const reach = dir * (45 + rng() * 95) * k;
      const p0 = { x: cx, y: yTop - 16 };
      const p1 = { x: cx + reach * 0.45, y: yTop + drop * 0.45 };
      const p2 = { x: cx + reach, y: yTop + drop };
      resetTransform(g);
      g.fillStyle = twigColor;
      const line = taperedCurve(g, [p0, p1, p2], 2.2 * k, 0.45 * k, 6);
      const anchors = [pointOn(line, 0.45), pointOn(line, 0.72), p2];
      const strands = 2 + Math.floor(rng() * 3);
      for (let s = 0; s < strands; s++) {
        const a = anchors[Math.floor(rng() * anchors.length)];
        drawWeepingStrand(g, a.x, a.y, dir, (44 + rng() * 74) * k, k, pal, rng, dir, twigColor);
      }
      drawLeafSpray(g, anchors, dir, (24 + rng() * 14) * k, pal, rng, dir, k * 0.95, detail, twigColor);
    }
  }

  /* ------------------------------------------------------------------ */
  /* Scenery                                                             */
  /* ------------------------------------------------------------------ */
  /* Distant mountain / boreal woodland ridge with optional tree-crown skyline silhouette. */
  function drawWoodedRidge(g, w, baseY, amp, seed, color, margin, crownStyle, snowCrest = null, snowAlpha = 0.42) {
    const steps = crownStyle ? 240 : 90;
    const pts = [];
    for (let i = 0; i <= steps; i++) {
      const x = -margin + ((w + margin * 2) * i) / steps;
      const nx = x / Math.max(1, w);
      let y = baseY
        - (valueNoise1D(nx * 3.0, seed) - 0.5) * amp * 1.85
        - (valueNoise1D(nx * 7.8, seed + 19) - 0.5) * amp * 0.62;
      if (crownStyle) {
        // Layered rounded birch woodland crowns + occasional slender boreal spruce spires
        const grove = valueNoise1D(nx * 26, seed + 41);
        const crowns = Math.abs(Math.sin(nx * 145 + seed * 0.1)) * (0.45 + grove * 0.75);
        const spire = Math.pow(valueNoise1D(nx * 88, seed + 73), 3.2);
        y -= crowns * amp * 0.24 + spire * amp * 0.58;
      }
      pts.push(x, y);
    }
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(-margin, baseY + 420);
    for (let i = 0; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
    g.lineTo(w + margin, baseY + 420);
    g.closePath();
    g.fill();

    if (snowCrest) {
      // Subtle woodblock snow dusting clinging to boreal ridge crests & spruce tips
      g.save();
      g.strokeStyle = snowCrest;
      g.globalAlpha = snowAlpha;
      g.lineWidth = crownStyle ? 1.35 : 1.8;
      g.lineJoin = 'round';
      g.beginPath();
      for (let i = 0; i < pts.length; i += 2) {
        if (i === 0) g.moveTo(pts[i], pts[i + 1] + 0.6);
        else g.lineTo(pts[i], pts[i + 1] + 0.6);
      }
      g.stroke();
      g.restore();
    }
  }

  function drawStylizedCloud(g, cx, cy, width, height, color) {
    const hw = width * 0.5;
    const grd = g.createLinearGradient(cx - hw, cy - height * 0.5, cx + hw, cy - height * 0.5);
    grd.addColorStop(0, 'rgba(0,0,0,0)');
    grd.addColorStop(0.22, color);
    grd.addColorStop(0.78, color);
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd;
    g.beginPath();
    g.moveTo(cx - hw, cy);
    g.bezierCurveTo(cx - hw * 0.72, cy - height * 0.45, cx - hw * 0.42, cy - height * 0.92, cx - hw * 0.14, cy - height * 0.72);
    g.bezierCurveTo(cx + hw * 0.04, cy - height * 1.12, cx + hw * 0.36, cy - height * 0.95, cx + hw * 0.52, cy - height * 0.48);
    g.bezierCurveTo(cx + hw * 0.74, cy - height * 0.35, cx + hw * 0.90, cy - height * 0.12, cx + hw, cy);
    g.quadraticCurveTo(cx, cy + height * 0.14, cx - hw, cy);
    g.closePath();
    g.fill();
  }

  function drawGrassTuft(g, x, y, blades, h, spread, rng) {
    for (let i = 0; i < blades; i++) {
      const bh = h * (0.5 + rng() * 0.6);
      const bend = (rng() - 0.5) * spread + (i - blades / 2) * spread * 0.18;
      const bx = x + (i - blades / 2) * 1.4;
      const bw = 0.85 + rng() * 0.95;
      g.beginPath();
      g.moveTo(bx - bw, y + 2);
      g.quadraticCurveTo(bx + bend * 0.35, y - bh * 0.55, bx + bend, y - bh);
      g.quadraticCurveTo(bx + bend * 0.35 + bw, y - bh * 0.5, bx + bw, y + 2);
      g.closePath();
      g.fill();
    }
  }

  /*
   * Restrained frosted winter sedge stalks emerging organically from the snowbank
   * (zero circular snow halo dots; consumes the exact same 3*blades rng() calls as drawGrassTuft).
   */
  function drawWinterSedge(g, x, y, blades, h, spread, pal, rng, alpha = 0.82) {
    // Whisper-thin dark base hairline anchoring stalks cleanly into the snow crust
    g.fillStyle = pal.snowDeep;
    g.globalAlpha = pal.day ? 0.20 : 0.26;
    g.fillRect(x - Math.max(2, spread * 0.32), y + 0.6, Math.max(4, spread * 0.64), 1.0);

    for (let i = 0; i < blades; i++) {
      const bh = h * (0.42 + rng() * 0.50);
      const bend = (rng() - 0.5) * spread * 1.15 + (i - blades / 2) * spread * 0.20;
      const bx = x + (i - blades / 2) * 1.35;
      const bw = (0.64 + rng() * 0.68) * 0.82;
      g.fillStyle = i % 2 === 0 ? pal.winterSedge : pal.winterSedgeLight;
      g.globalAlpha = alpha * (pal.day ? 0.68 : 0.74);
      g.beginPath();
      g.moveTo(bx - bw, y + 1.2);
      g.quadraticCurveTo(bx + bend * 0.42, y - bh * 0.52, bx + bend, y - bh);
      g.quadraticCurveTo(bx + bend * 0.42 + bw * 0.82, y - bh * 0.48, bx + bw, y + 1.2);
      g.closePath();
      g.fill();

      // Delicate hoarfrost tip catching winter light on alternating stalks
      if (i % 2 === 0) {
        g.strokeStyle = pal.winterSedgeFrost;
        g.globalAlpha = alpha * (pal.day ? 0.56 : 0.38);
        g.lineWidth = 0.6;
        g.beginPath();
        g.moveTo(bx + bend * 0.62, y - bh * 0.62);
        g.lineTo(bx + bend, y - bh);
        g.stroke();
      }
    }
    g.globalAlpha = 1;
  }

  /*
   * Atmospheric, mist-veiled boreal winter spruce silhouette (organic asymmetrical bough
   * clusters with soft snow-dusted upper shelves — never geometric striped triangles).
   */
  function drawSnowSpruce(g, x, baseY, height, width, pal, rng, alpha = 1) {
    const tiers = 7 + Math.floor(rng() * 4);
    const lean = (rng() - 0.5) * width * 0.14;
    const bodyCol = mixHex(pal.spruceDark, pal.fogHex, pal.day ? 0.52 : 0.36);
    const midCol = mixHex(pal.spruceMid, pal.fogHex, pal.day ? 0.48 : 0.32);
    const snowCol = mixHex(pal.spruceSnow, pal.fogHex, pal.day ? 0.38 : 0.56);
    g.save();
    g.globalAlpha = alpha;

    // Soft organic spruce body silhouette built from staggered asymmetrical needle boughs
    g.fillStyle = bodyCol;
    g.beginPath();
    g.moveTo(x - width * 0.46, baseY + 4);
    for (let t = 0; t < tiers; t++) {
      const f = t / tiers;
      const ty = baseY - height * (0.08 + f * 0.88);
      const tx = x + lean * f;
      const span = width * (0.50 * (1 - f * 0.84)) * (0.78 + rng() * 0.44);
      const droop = (height / tiers) * (0.28 + rng() * 0.25);
      g.quadraticCurveTo(tx - span * 0.62, ty + droop * 0.4, tx - span, ty + droop);
      g.quadraticCurveTo(tx - span * 0.54, ty - droop * 0.18, tx - span * 0.28, ty - droop * 0.42);
    }
    g.lineTo(x + lean, baseY - height);
    for (let t = tiers - 1; t >= 0; t--) {
      const f = t / tiers;
      const ty = baseY - height * (0.08 + f * 0.88);
      const tx = x + lean * f;
      const span = width * (0.50 * (1 - f * 0.84)) * (0.78 + rng() * 0.44);
      const droop = (height / tiers) * (0.28 + rng() * 0.25);
      g.quadraticCurveTo(tx + span * 0.54, ty - droop * 0.18, tx + span, ty + droop);
      g.quadraticCurveTo(tx + span * 0.62, ty + droop * 0.4, tx + span * 0.30, ty + droop * 0.92);
    }
    g.lineTo(x + width * 0.46, baseY + 4);
    g.closePath();
    g.fill();

    // Subtle interior shadowed needle clusters + irregular mist-softened snow dusting on outer tips
    for (let t = 1; t < tiers - 1; t++) {
      if (rng() < 0.32) continue;
      const f = t / tiers;
      const ty = baseY - height * (0.12 + f * 0.80);
      const tx = x + lean * f;
      const side = rng() < 0.5 ? -1 : 1;
      const reach = width * (0.44 * (1 - f * 0.82)) * (0.75 + rng() * 0.35);
      g.fillStyle = midCol;
      g.globalAlpha = alpha * 0.65;
      g.beginPath();
      g.ellipse(tx + side * reach * 0.36, ty + 1.5, reach * 0.45, Math.max(1.5, height * 0.028), side * 0.18, 0, TAU);
      g.fill();

      // Whisper-faint irregular frost dusting on the upper bough edge (low contrast, zero zebra stripes)
      g.fillStyle = snowCol;
      g.globalAlpha = alpha * (pal.day ? 0.42 : 0.30);
      g.beginPath();
      g.moveTo(tx + side * reach * 0.12, ty - 0.6);
      g.quadraticCurveTo(tx + side * reach * 0.54, ty - 1.6, tx + side * reach * 0.92, ty + 1.4);
      g.quadraticCurveTo(tx + side * reach * 0.48, ty + 0.6, tx + side * reach * 0.12, ty - 0.6);
      g.closePath();
      g.fill();
    }
    g.restore();
  }

  /* Subtle winter fox snow paw-prints curving gently across the snowy peninsula. */
  function drawSnowTracks(g, pts, pal, k) {
    g.save();
    for (let i = 0; i < pts.length; i++) {
      const [px, py, ang] = pts[i];
      const rx = 2.0 * k;
      const ry = 1.15 * k;
      // Soft pressed-snow shadow hollow
      g.fillStyle = pal.snowDeep;
      g.globalAlpha = pal.day ? 0.34 : 0.42;
      g.beginPath();
      g.ellipse(px, py, rx, ry, ang, 0, TAU);
      g.fill();
      // Hair-thin lit snow rim along the far ridge of the footprint
      g.strokeStyle = pal.snowLight;
      g.globalAlpha = pal.day ? 0.52 : 0.28;
      g.lineWidth = 0.6;
      g.beginPath();
      g.ellipse(px + 0.3, py + 0.55, rx * 0.9, ry * 0.7, ang, 0.15, Math.PI - 0.15);
      g.stroke();
    }
    g.restore();
  }

  function drawFern(g, x, y, len, ang, curl, rng) {
    const N = 14;
    const pts = [];
    let px = x;
    let py = y;
    let a = ang;
    const step = len / N;
    for (let i = 0; i <= N; i++) {
      pts.push({ x: px, y: py, a });
      px += Math.cos(a) * step;
      py += Math.sin(a) * step;
      a += curl / N;
    }
    resetTransform(g);
    taperedCurve(g, pts.filter((_, i) => i % 3 === 0 || i === N), Math.max(1.3, len * 0.048), 0.38, 5);
    for (let i = 2; i < N; i++) {
      const t = i / N;
      const p = pts[i];
      const ll = len * 0.21 * (1 - t * 0.72) * (0.85 + rng() * 0.3);
      for (const side of [-1, 1]) {
        leafAt(g, p.x, p.y, p.a + side * (1.05 - t * 0.35), ll, ll * 0.3);
      }
    }
    resetTransform(g);
  }

  function drawPebble(g, cx, cy, w, h, pal, rng) {
    g.fillStyle = pal.rockDark;
    g.beginPath();
    g.moveTo(cx - w * 0.5, cy);
    g.bezierCurveTo(cx - w * 0.48, cy - h * (0.8 + rng() * 0.3), cx + w * (0.1 + rng() * 0.2), cy - h * (1.05 + rng() * 0.2), cx + w * 0.5, cy - h * 0.1);
    g.quadraticCurveTo(cx, cy + h * 0.25, cx - w * 0.5, cy);
    g.fill();
    g.strokeStyle = pal.winter ? pal.snowLight : pal.rockRim;
    g.globalAlpha = pal.winter ? (pal.day ? 0.78 : 0.55) : 0.62;
    g.lineWidth = pal.winter ? 1.25 : 0.95;
    g.beginPath();
    g.moveTo(cx - w * 0.42, cy - h * 0.5);
    g.quadraticCurveTo(cx - w * 0.2, cy - h * 0.95, cx + w * 0.06, cy - h * 0.92);
    g.stroke();
    g.globalAlpha = 1;
  }

  /* Organic faceted glacial boulder with moss cap & moonlit rim (alternate peninsula feature). */
  function drawMossyBoulder(g, cx, cy, w, h, pal, rng) {
    g.save();
    // Soft ground contact shadow
    g.fillStyle = 'rgba(0,0,0,0.34)';
    g.beginPath();
    g.ellipse(cx + w * 0.04, cy + h * 0.08, w * 0.54, h * 0.18, 0, 0, TAU);
    g.fill();

    const traceRock = () => {
      g.beginPath();
      g.moveTo(cx - w * 0.50, cy + h * 0.04);
      g.bezierCurveTo(cx - w * 0.54, cy - h * 0.42, cx - w * 0.32, cy - h * 0.94, cx - w * 0.05, cy - h * 0.98);
      g.bezierCurveTo(cx + w * 0.22, cy - h * 1.02, cx + w * 0.46, cy - h * 0.66, cx + w * 0.50, cy - h * 0.06);
      g.quadraticCurveTo(cx, cy + h * 0.18, cx - w * 0.50, cy + h * 0.04);
      g.closePath();
    };
    traceRock();
    g.fillStyle = pal.rockDark;
    g.fill();
    g.clip();

    // Lit upper facet
    g.fillStyle = pal.rockMid;
    g.beginPath();
    g.moveTo(cx - w * 0.52, cy - h * 0.14);
    g.quadraticCurveTo(cx - w * 0.08, cy - h * 0.42, cx + w * 0.44, cy - h * 0.22);
    g.lineTo(cx + w * 0.52, cy - h * 1.1);
    g.lineTo(cx - w * 0.52, cy - h * 1.1);
    g.closePath();
    g.fill();

    g.fillStyle = pal.rockLight;
    g.beginPath();
    g.moveTo(cx - w * 0.46, cy - h * 0.45);
    g.quadraticCurveTo(cx - w * 0.14, cy - h * 0.70, cx + w * 0.18, cy - h * 0.62);
    g.lineTo(cx + w * 0.28, cy - h * 1.06);
    g.lineTo(cx - w * 0.46, cy - h * 1.06);
    g.closePath();
    g.fill();

    // Velvety moss blanket (or thick matte woodblock snow cap in Winter) draping the crown
    g.fillStyle = pal.mossDark;
    organicPatch(g, cx - w * 0.06, cy - h * 0.84, w * 0.36, h * 0.24, rng, 8);
    g.fillStyle = pal.mossLight;
    g.globalAlpha = 0.78;
    organicPatch(g, cx - w * 0.10, cy - h * 0.88, w * 0.28, h * 0.16, rng, 7);
    if (pal.winter) {
      // Matte drifted snow pillow blanketing the upper boulder crest (eliminates glassy dome look)
      g.fillStyle = pal.snowShade;
      g.globalAlpha = pal.day ? 0.88 : 0.76;
      g.beginPath();
      g.moveTo(cx - w * 0.52, cy - h * 0.36);
      g.bezierCurveTo(cx - w * 0.18, cy - h * 0.56, cx + w * 0.16, cy - h * 0.32, cx + w * 0.52, cy - h * 0.42);
      g.lineTo(cx + w * 0.54, cy - h * 1.12);
      g.lineTo(cx - w * 0.54, cy - h * 1.12);
      g.closePath();
      g.fill();

      g.fillStyle = pal.snowLight;
      g.globalAlpha = pal.day ? 0.94 : 0.78;
      g.beginPath();
      g.moveTo(cx - w * 0.48, cy - h * 0.54);
      g.bezierCurveTo(cx - w * 0.16, cy - h * 0.70, cx + w * 0.12, cy - h * 0.48, cx + w * 0.46, cy - h * 0.58);
      g.lineTo(cx + w * 0.50, cy - h * 1.12);
      g.lineTo(cx - w * 0.50, cy - h * 1.12);
      g.closePath();
      g.fill();
    }
    g.globalAlpha = 1;
    g.restore();

    // Soft shoulder rim highlight (restrained matte edge in Winter)
    g.strokeStyle = pal.winter ? pal.snowLight : pal.rockRim;
    g.globalAlpha = pal.winter ? (pal.day ? 0.65 : 0.38) : 0.55;
    g.lineWidth = pal.winter ? 1.0 : 1.1;
    g.beginPath();
    g.moveTo(cx - w * 0.44, cy - h * 0.38);
    g.bezierCurveTo(cx - w * 0.36, cy - h * 0.86, cx - w * 0.08, cy - h * 0.96, cx + w * 0.16, cy - h * 0.90);
    g.stroke();
    g.globalAlpha = 1;
  }

  /*
   * Grounded mossy fallen birch log: subtle weathered moonlight/morning tone (never glaring
   * white), cast ground shadow, organic velvety moss blanket draping the ridge, birch
   * polypore bracket fungi, splintered base, and ringed end-cut.
   */
  function drawFallenLog(g, x, y, len, r, ang, pal, rng) {
    const c = Math.cos(ang);
    const s = Math.sin(ang);
    g.setTransform(dpr * c, dpr * s, -dpr * s, dpr * c, dpr * x, dpr * y);

    // Cast ground shadow settling the log into the peninsula soil
    g.fillStyle = 'rgba(0,0,0,0.42)';
    g.beginPath();
    g.ellipse(len * 0.50, r * 0.85, len * 0.54, r * 0.55, 0, 0, TAU);
    g.fill();

    const N = 26;
    const bend = i => Math.sin((i / N) * Math.PI) * r * 0.24;
    const radius = i => r * (0.76 + 0.24 * (i / N)) * (1 + (valueNoise1D(i * 0.65, 4242) - 0.5) * 0.10);
    const trace = () => {
      g.beginPath();
      g.moveTo(-r * 0.35, -radius(0) * 0.65);
      for (let i = 0; i <= N; i++) g.lineTo((i / N) * len, -radius(i) + bend(i));
      for (let i = N; i >= 0; i--) g.lineTo((i / N) * len, radius(i) + bend(i));
      g.lineTo(-r * 0.45, radius(0) * 0.35);
      g.closePath();
    };
    trace();
    g.fillStyle = pal.nearTrunkShade;
    g.fill();

    g.save();
    trace();
    g.clip();
    // Weathered damp birch bark tones (muted so the log belongs to the dark forest floor)
    const logLit = mixHex(pal.nearTrunkLight, pal.nearTrunkMid, pal.day ? 0.26 : 0.42);
    const logMid = mixHex(pal.nearTrunkMid, pal.nearTrunkShade, 0.22);
    const logCore = mixHex(pal.nearTrunkShade, '#000000', 0.34);
    const grad = g.createLinearGradient(0, -r * 1.1, 0, r * 1.2);
    grad.addColorStop(0, logLit);
    grad.addColorStop(0.28, logLit);
    grad.addColorStop(0.34, logMid);
    grad.addColorStop(0.54, logMid);
    grad.addColorStop(0.60, pal.nearTrunkShade);
    grad.addColorStop(0.84, pal.nearTrunkShade);
    grad.addColorStop(0.88, logCore);
    grad.addColorStop(1, logCore);
    g.fillStyle = grad;
    g.fillRect(-r, -r * 1.6, len + r * 2, r * 3.4);

    // Perpendicular birch lenticels wrapping the fallen log
    g.fillStyle = pal.nearMark;
    const marks = Math.floor(len / 5.5);
    for (let i = 0; i < marks; i++) {
      const mx = rng() * len;
      const v = (rng() - 0.5) * 1.5;
      const fore = Math.sqrt(Math.max(0.1, 1 - v * v * 1.2));
      g.globalAlpha = (0.45 + rng() * 0.4) * (v < 0.15 ? 0.95 : 0.5);
      g.save();
      g.translate(mx, v * r * 0.5 + bend((mx / len) * N));
      g.rotate(Math.PI / 2);
      drawLenticelStroke(g, 0, 0, r * (0.12 + rng() * 0.20) * fore, Math.max(0.6, r * 0.055), (rng() - 0.5), rng);
      g.restore();
    }

    // Continuous irregular mossy velvet blanket draping the upper-back crest (no polka dots!)
    const drawMossDrape = (startF, endF, color, alpha, depthMul) => {
      g.fillStyle = color;
      g.globalAlpha = alpha;
      g.beginPath();
      g.moveTo(len * startF, -r * 1.6);
      const mSteps = 16;
      for (let m = 0; m <= mSteps; m++) {
        const f = startF + (endF - startF) * (m / mSteps);
        const mx = len * f;
        const droopY = -radius(f * N) + bend(f * N) + r * depthMul * (0.28 + valueNoise1D(f * 18, 731) * 0.95) * Math.sin((m / mSteps) * Math.PI);
        g.lineTo(mx, droopY);
      }
      g.lineTo(len * endF, -r * 1.6);
      g.closePath();
      g.fill();
    };
    drawMossDrape(0.06, 0.58, pal.mossDark, 0.88, 0.85);
    drawMossDrape(0.10, 0.52, pal.mossLight, pal.winter ? 0.84 : 0.65, pal.winter ? 0.62 : 0.55);
    drawMossDrape(0.62, 0.92, pal.mossDark, 0.82, 0.68);
    drawMossDrape(0.66, 0.88, pal.mossLight, pal.winter ? 0.78 : 0.55, pal.winter ? 0.48 : 0.42);
    if (pal.winter) {
      drawMossDrape(0.08, 0.90, pal.snowLight, pal.day ? 0.70 : 0.52, 0.34);
    }
    g.globalAlpha = 1;
    g.restore();

    // Small shelf / bracket fungi (birch polypores) tucked along the damp lower flank
    const fx = len * (0.52 + rng() * 0.22);
    const fy = bend((fx / len) * N) + r * 0.12;
    for (let f = 0; f < 3; f++) {
      const ox = fx + (f - 1) * r * 0.55;
      const oy = fy + (f % 2) * r * 0.22;
      const fw = r * (0.48 - f * 0.06);
      const fh = r * 0.22;
      g.fillStyle = pal.fungiCap;
      g.beginPath();
      g.ellipse(ox, oy, fw, fh, -0.08, Math.PI, TAU);
      g.closePath();
      g.fill();
      g.strokeStyle = pal.fungiRim;
      g.lineWidth = 0.7;
      g.beginPath();
      g.ellipse(ox, oy, fw, fh, -0.08, Math.PI * 1.05, TAU - 0.05);
      g.stroke();
    }

    // Broken snag stub rising from mid-log
    g.fillStyle = pal.nearTrunkShade;
    const sx = len * (0.28 + rng() * 0.16);
    const sy = bend((sx / len) * N);
    taperedCurveLocal(g, [
      { x: sx, y: sy - r * 0.55 },
      { x: sx + r * 0.45, y: sy - r * 1.35 },
      { x: sx + r * 0.72, y: sy - r * 1.85 },
    ], r * 0.36, r * 0.16);

    // Weathered cut end face with growth rings
    const er = radius(N);
    const ey = bend(N);
    g.fillStyle = pal.woodFace;
    g.beginPath();
    g.ellipse(len, ey, er * 0.32, er, 0, 0, TAU);
    g.fill();
    g.strokeStyle = pal.woodRing;
    g.lineWidth = 0.75;
    for (const q of [0.76, 0.52, 0.30]) {
      g.globalAlpha = 0.72;
      g.beginPath();
      g.ellipse(len + er * 0.02, ey + er * 0.03, er * 0.32 * q, er * q, 0, 0, TAU);
      g.stroke();
    }
    g.globalAlpha = 1;
    g.strokeStyle = pal.nearTrunkShade;
    g.lineWidth = 1.4;
    g.beginPath();
    g.ellipse(len, ey, er * 0.32, er, 0, 0, TAU);
    g.stroke();
    resetTransform(g);
  }

  function taperedCurveLocal(g, pts, w0, w1) {
    const n = pts.length;
    const L = [];
    const R = [];
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 1)];
      const b = pts[Math.min(n - 1, i + 1)];
      let dx = b.x - a.x;
      let dy = b.y - a.y;
      const d = Math.hypot(dx, dy) || 1;
      dx /= d; dy /= d;
      const w = (w0 + (w1 - w0) * (i / (n - 1))) * 0.5;
      L.push([pts[i].x - dy * w, pts[i].y + dx * w]);
      R.push([pts[i].x + dy * w, pts[i].y - dx * w]);
    }
    g.beginPath();
    g.moveTo(L[0][0], L[0][1]);
    for (let i = 1; i < n; i++) g.lineTo(L[i][0], L[i][1]);
    for (let i = n - 1; i >= 0; i--) g.lineTo(R[i][0], R[i][1]);
    g.closePath();
    g.fill();
  }

  /* Clustered horizontal tree positions respecting the left negative space & light window. */
  function generateGroveSlots({ count, minU, maxU, clearU, clearRadius, minGap, rng }) {
    const slots = [];
    const clusterCount = Math.max(2, Math.min(5, Math.round(count / 2.5)));
    const centers = [];
    for (let c = 0; c < clusterCount; c++) {
      const base = minU + ((c + 0.15 + rng() * 0.7) / clusterCount) * (maxU - minU);
      if (Math.abs(base - clearU) > clearRadius * 0.75) centers.push(base);
    }
    if (!centers.length) centers.push(minU + (maxU - minU) * 0.3, minU + (maxU - minU) * 0.78);
    let guard = 0;
    while (slots.length < count && guard++ < count * 18) {
      let u;
      if (rng() < 0.72) {
        const c = centers[Math.floor(rng() * centers.length)];
        u = c + (rng() + rng() - 1) * 0.085;
      } else {
        u = minU + rng() * (maxU - minU);
      }
      if (u < minU || u > maxU) continue;
      if (Math.abs(u - clearU) < clearRadius && rng() > 0.16) continue;
      if (slots.some(e => Math.abs(e - u) < minGap)) continue;
      slots.push(u);
    }
    return slots.sort((a, b) => a - b);
  }

  /* ------------------------------------------------------------------ */
  /* Plate construction                                                  */
  /* ------------------------------------------------------------------ */
  function buildThemePlates(day, season = currentSeason()) {
    const isMobile = mobileQuery.matches || coarsePointer.matches;
    const dims = `${viewW}x${viewH}@${dpr}:${isMobile ? 'm' : 'w'}`;
    const slot = day ? 'day' : 'night';
    if (dims === themeCache.dims && season === themeCache.season && themeCache[slot]) return themeCache[slot];
    if (themeCache.dims && dims !== themeCache.dims && season === themeCache.season && performance.now() - resizeStamp < 180) {
      return themeCache[slot];
    }
    const t0 = performance.now();
    const dimsChanged = dims !== themeCache.dims;
    const seasonChanged = season !== themeCache.season;
    if (dimsChanged || seasonChanged) {
      themeCache.dims = dims;
      themeCache.season = season;
      themeCache.day = null;
      themeCache.night = null;
      if (dimsChanged) {
        scene.owl = null;
        scene.fox = null;
        leaves = [];
        snow = [];
      }
      if (seasonChanged && season === 'winter') {
        ripples.length = 0;
      }
    }
    builtDims = dims;
    builtKey = `${dims}:${season}:${day ? 'd' : 'n'}`;
    const set = {
      sky: null, ridges: null, farForest: null, midForest: null,
      nearForest: null, reflection: null, bank: null, fog: null,
    };

    const pal = getPalette(day, season);
    const fogHex = pal.fogHex;
    const bleed = Math.round(Math.max(48, viewW * 0.06));
    const pw = viewW + bleed * 2;
    const ph = viewH;
    const waterY = Math.round(ph * 0.685);
    const lightX = bleed + viewW * (isMobile ? 0.72 : 0.71);
    const lightY = waterY - ph * 0.165;
    const k = clamp(viewW / 1440, 0.82, 1.35) * (isMobile ? 1.12 : 1);
    const breeze = ((visitSeed & 1) ? 1 : -1) * (0.75 + ((visitSeed >>> 3) % 100) / 160);
    Object.assign(scene, { bleed, pw, ph, waterY, lightX, lightY, breeze });
    buildMottles();
    buildGrainPattern();
    if (pal.winter) buildSnowSprites();
    const inkDark = pal.winter ? (day ? 0.22 : 0.36) : (day ? 0.28 : 0.42);
    const inkLight = pal.winter ? (day ? 0.06 : 0.11) : (day ? 0.08 : 0.13);
    const seedA = visitSeed % 997;

    /* 1. Sky, soft watercolor moon / sun, stars */
    {
      const c = makeCanvas(pw * dpr, ph * dpr);
      const g = c.getContext('2d');
      g.scale(dpr, dpr);
      const skyGrad = g.createLinearGradient(0, 0, 0, waterY);
      skyGrad.addColorStop(0, pal.skyTop);
      skyGrad.addColorStop(0.55, pal.skyMid);
      skyGrad.addColorStop(1, pal.skyLow);
      g.fillStyle = skyGrad;
      g.fillRect(0, 0, pw, ph);

      if (!day) {
        const rng = mulberry32(4411 ^ (visitSeed & 0xff));
        g.fillStyle = pal.starColor;
        const starCount = pal.winter ? 58 : 48;
        for (let i = 0; i < starCount; i++) {
          const sx = rng() * pw;
          const sy = rng() * waterY * 0.66;
          g.globalAlpha = (pal.winter ? 0.14 : 0.10) + rng() * (pal.winter ? 0.44 : 0.40);
          const sr = 0.5 + rng() * 0.85;
          g.beginPath();
          g.arc(sx, sy, sr * 0.6, 0, TAU);
          g.fill();
        }
        g.globalAlpha = 1;

        if (pal.winter && pal.auroraA) {
          // Whisper-soft high-altitude Nordic winter frost-veil (full-feathered radial wash, zero hard seam)
          g.save();
          for (const [cxFrac, cyFrac, rxFrac, ryFrac, col] of [
            [0.64, 0.24, 0.42, 0.20, pal.auroraA],
            [0.78, 0.18, 0.34, 0.16, pal.auroraB],
          ]) {
            const cx = bleed + viewW * cxFrac;
            const cy = waterY * cyFrac;
            const rx = viewW * rxFrac;
            const ry = waterY * ryFrac;
            g.save();
            g.translate(cx, cy);
            g.scale(1, ry / Math.max(1, rx));
            const gr = g.createRadialGradient(0, 0, 0, 0, 0, rx);
            gr.addColorStop(0, col);
            gr.addColorStop(0.55, col);
            gr.addColorStop(1, 'rgba(148,192,206,0)');
            g.fillStyle = gr;
            g.beginPath();
            g.arc(0, 0, rx, 0, TAU);
            g.fill();
            g.restore();
          }
          g.restore();
        }
      }

      const rBase = Math.min(viewW, viewH) * (isMobile ? 0.080 : 0.064);
      scene.rBase = rBase;
      const wideGlow = g.createRadialGradient(lightX, lightY, rBase * 0.6, lightX, lightY, rBase * 8.4);
      wideGlow.addColorStop(0, pal.discGlow1);
      wideGlow.addColorStop(0.36, pal.discGlow2);
      wideGlow.addColorStop(1, pal.winter ? (day ? 'rgba(235,244,252,0)' : 'rgba(118,162,204,0)') : 'rgba(0,0,0,0)');
      g.fillStyle = wideGlow;
      g.fillRect(0, 0, pw, waterY + 40);

      const aura = g.createRadialGradient(lightX, lightY, rBase * 0.85, lightX, lightY, rBase * 2.6);
      if (pal.winter) {
        aura.addColorStop(0, day ? 'rgba(255,255,255,0.48)' : 'rgba(210,232,252,0.28)');
        aura.addColorStop(0.6, day ? 'rgba(232,242,252,0.18)' : 'rgba(156,196,232,0.11)');
        aura.addColorStop(1, day ? 'rgba(232,242,252,0)' : 'rgba(156,196,232,0)');
      } else {
        aura.addColorStop(0, day ? 'rgba(255,248,225,0.44)' : 'rgba(246,216,158,0.28)');
        aura.addColorStop(0.6, day ? 'rgba(255,242,208,0.16)' : 'rgba(230,180,112,0.10)');
        aura.addColorStop(1, 'rgba(0,0,0,0)');
      }
      g.fillStyle = aura;
      g.beginPath();
      g.arc(lightX, lightY, rBase * 2.6, 0, TAU);
      g.fill();

      if (pal.winter && pal.discHalo) {
        // Subtle feathered winter 22-degree ice-crystal atmospheric halo (matching transparent RGB to avoid grey banding)
        const haloR = rBase * 2.5;
        const haloZero = day ? 'rgba(255,255,255,0)' : 'rgba(196,224,248,0)';
        const ring = g.createRadialGradient(lightX, lightY, haloR * 0.74, lightX, lightY, haloR * 1.30);
        ring.addColorStop(0, haloZero);
        ring.addColorStop(0.50, pal.discHalo);
        ring.addColorStop(1, haloZero);
        g.fillStyle = ring;
        g.beginPath();
        g.arc(lightX, lightY, haloR * 1.30, 0, TAU);
        g.fill();
      }

      g.fillStyle = pal.discCore;
      g.beginPath();
      g.arc(lightX, lightY, rBase, 0, TAU);
      g.fill();
      g.save();
      g.beginPath();
      g.arc(lightX, lightY, rBase, 0, TAU);
      g.clip();
      if (!day) {
        // Soft limb darkening + subtle painterly lunar maria (soft radial washes, never geometric ovals)
        const limb = g.createRadialGradient(lightX - rBase * 0.28, lightY - rBase * 0.30, rBase * 0.14, lightX, lightY, rBase * 1.04);
        limb.addColorStop(0, pal.winter ? 'rgba(244,250,255,0)' : 'rgba(255,250,235,0)');
        limb.addColorStop(0.72, pal.winter ? 'rgba(154,186,218,0.10)' : 'rgba(208,166,108,0.10)');
        limb.addColorStop(1, pal.winter ? 'rgba(98,132,168,0.28)' : 'rgba(148,104,56,0.32)');
        g.fillStyle = limb;
        g.fillRect(lightX - rBase, lightY - rBase, rBase * 2, rBase * 2);

        const mariaRgb = pal.winter ? '116,142,168' : '154,118,74';
        const mr = mulberry32(777);
        for (let i = 0; i < 16; i++) {
          const a = mr() * TAU;
          const d = Math.sqrt(mr()) * rBase * 0.68;
          const mx = lightX + Math.cos(a) * d;
          const my = lightY + Math.sin(a) * d;
          const rad = rBase * (0.14 + mr() * 0.24);
          const mg = g.createRadialGradient(mx, my, 0, mx, my, rad);
          mg.addColorStop(0, `rgba(${mariaRgb},0.13)`);
          mg.addColorStop(0.65, `rgba(${mariaRgb},0.06)`);
          mg.addColorStop(1, `rgba(${mariaRgb},0)`);
          g.fillStyle = mg;
          g.beginPath();
          g.arc(mx, my, rad, 0, TAU);
          g.fill();
        }
      } else {
        const bloom = g.createRadialGradient(lightX - rBase * 0.2, lightY - rBase * 0.25, 0, lightX, lightY, rBase);
        bloom.addColorStop(0, 'rgba(255,255,255,0.52)');
        bloom.addColorStop(1, pal.winter ? 'rgba(222,238,250,0)' : 'rgba(255,236,196,0)');
        g.fillStyle = bloom;
        g.fillRect(lightX - rBase, lightY - rBase, rBase * 2, rBase * 2);
      }
      g.restore();
      set.sky = c;

      scene.clouds = [
        { x: viewW * 0.52, y: lightY - rBase * 0.85, w: viewW * 0.22, h: 14, speed: 2.8 },
        { x: viewW * 0.80, y: lightY - rBase * 0.22, w: viewW * 0.16, h: 9, speed: 1.9 },
        { x: viewW * 0.34, y: lightY - rBase * 1.75, w: viewW * 0.24, h: 16, speed: 1.5 },
      ];
      // Broad, soft, feathered volumetric light shafts (no pie-slice hard rays)
      const sr = mulberry32(visitSeed ^ 0x5AF7);
      scene.shafts = Array.from({ length: isMobile ? 4 : 6 }, (_, idx) => ({
        angle: -Math.PI * (0.18 + (idx / 5.5) * 0.64 + (sr() - 0.5) * 0.08),
        width: 0.055 + sr() * 0.065,
        len: 0.56 + sr() * 0.36,
        alpha: (day ? 0.055 : 0.036) * (0.65 + sr() * 0.6),
        speed: 0.10 + sr() * 0.22,
        phase: sr() * TAU,
      }));
      const tr = mulberry32(visitSeed ^ 0x7177);
      scene.twinkles = Array.from({ length: 9 }, () => ({
        x: tr() * pw, y: tr() * waterY * 0.55, r: 1.8 + tr() * 2.1, speed: 0.5 + tr() * 1.4, phase: tr() * TAU,
      }));
    }

    /* 2. Boreal tree-crowned ridges with atmospheric haze */
    {
      const c = makeCanvas(pw * dpr, ph * dpr);
      const g = c.getContext('2d');
      g.scale(dpr, dpr);
      g.beginPath();
      g.rect(0, 0, pw, waterY + 2);
      g.clip();
      const haze = (y0, y1, a) => {
        const gr = g.createLinearGradient(0, y0, 0, y1);
        gr.addColorStop(0, `rgba(${pal.fogRgb},0)`);
        gr.addColorStop(1, `rgba(${pal.fogRgb},${a})`);
        g.fillStyle = gr;
        g.fillRect(0, y0, pw, y1 - y0);
      };
      const snowCrest = pal.winter ? pal.ridgeSnow : null;
      drawWoodedRidge(g, viewW, waterY - ph * 0.155, ph * 0.064, 101 + seedA, pal.ridgeFar, bleed, false, snowCrest, day ? 0.42 : 0.28);
      haze(waterY - ph * 0.17, waterY, day ? 0.44 : 0.34);
      drawWoodedRidge(g, viewW, waterY - ph * 0.095, ph * 0.050, 211 + seedA, pal.ridgeMid, bleed, true, snowCrest, day ? 0.48 : 0.34);
      haze(waterY - ph * 0.10, waterY, day ? 0.30 : 0.24);
      drawWoodedRidge(g, viewW, waterY - ph * 0.042, ph * 0.030, 307 + seedA, pal.ridgeNear, bleed, true, snowCrest, day ? 0.54 : 0.38);
      applyInk(g, pw, ph, inkDark * 0.52, inkLight * 0.45);
      set.ridges = c;
    }

    /* 3. Far grove + fogged mid-distance birches */
    {
      const c = makeCanvas(pw * dpr, ph * dpr);
      const g = c.getContext('2d');
      g.scale(dpr, dpr);
      g.beginPath();
      g.rect(0, 0, pw, waterY + 2);
      g.clip();
      if (pal.winter) {
        // Quiet band of mist-softened snow-laden boreal spruces tucked behind the far birches
        // (isolated spruceRng keeps all birch tree coordinates 100% invariant across seasons).
        const spruceRng = mulberry32(visitSeed ^ 0x59C3);
        const spruceSlots = isMobile
          ? [0.34, 0.45, 0.56, 0.85, 0.94]
          : [0.31, 0.39, 0.47, 0.55, 0.61, 0.82, 0.89, 0.96];
        for (let i = 0; i < spruceSlots.length; i++) {
          const u = spruceSlots[i] + (spruceRng() - 0.5) * 0.036;
          if (Math.abs(u - 0.71) < 0.095) continue; // keep moon/sun glade open
          const sh = waterY * (0.13 + spruceRng() * 0.11);
          const sw = sh * (0.36 + spruceRng() * 0.14);
          drawSnowSpruce(g, bleed + viewW * u, waterY + 5, sh, sw, pal, spruceRng, day ? 0.64 : 0.74);
        }
      }
      const rng = mulberry32(visitSeed ^ 0x1024);
      const slots = generateGroveSlots({
        count: isMobile ? 14 : 26, minU: 0.26, maxU: 1.03, clearU: 0.71, clearRadius: 0.058,
        minGap: isMobile ? 0.024 : 0.015, rng,
      });
      for (let i = 0; i < slots.length; i++) {
        const age = rng();
        drawBirchTree(g, {
          x: bleed + viewW * slots[i], baseY: waterY + 6,
          height: waterY * (0.96 + rng() * 0.16),
          baseWidth: Math.max(4, viewW * (isMobile ? 0.014 : 0.0078) * (0.52 + age * 0.92)),
          lean: (rng() - 0.5) * 62, bendA: (rng() - 0.5) * 20, bendB: (rng() - 0.5) * 20,
          lightX, light: pal.farBarkHi, mid: pal.farTrunk, shade: pal.farTrunk,
          farMark: pal.farMark, farFoliage: pal.farFoliage, twig: pal.farTrunk,
          pal, k, detail: 0, hasLeaves: false, age, seed: (visitSeed + 500 + i * 19) >>> 0, rng,
        });
      }
      // Thin mist veil between far grove and mid-distance trees
      const veil = g.createLinearGradient(0, waterY - ph * 0.30, 0, waterY);
      veil.addColorStop(0, `rgba(${pal.fogRgb},0)`);
      veil.addColorStop(1, `rgba(${pal.fogRgb},${day ? 0.32 : 0.22})`);
      g.fillStyle = veil;
      g.fillRect(0, waterY - ph * 0.30, pw, ph * 0.30);

      const fogPal = {
        ...pal,
        leafDeep: mixHex(pal.leafDeep, fogHex, 0.52),
        leafDark: mixHex(pal.leafDark, fogHex, 0.50),
        leafMid: mixHex(pal.leafMid, fogHex, 0.48),
        leafLight: mixHex(pal.leafLight, fogHex, 0.46),
        leafAccent: mixHex(pal.leafAccent, fogHex, 0.44),
        leafGreen: mixHex(pal.leafGreen, fogHex, 0.50),
      };
      const md = generateGroveSlots({
        count: isMobile ? 4 : 8, minU: 0.34, maxU: 1.0, clearU: 0.71, clearRadius: 0.062,
        minGap: isMobile ? 0.07 : 0.05, rng,
      });
      for (let i = 0; i < md.length; i++) {
        const age = rng();
        drawBirchTree(g, {
          x: bleed + viewW * md[i], baseY: waterY + 5,
          height: waterY * (1.0 + rng() * 0.12),
          baseWidth: Math.max(6, viewW * (isMobile ? 0.020 : 0.011) * (0.6 + age * 0.7)),
          lean: (rng() - 0.5) * 70, bendA: (rng() - 0.5) * 22, bendB: (rng() - 0.5) * 22,
          lightX,
          light: mixHex(pal.midTrunkLight, fogHex, 0.48), mid: mixHex(pal.midTrunkMid, fogHex, 0.45),
          shade: mixHex(pal.midTrunkShade, fogHex, 0.42), mark: mixHex(pal.midMark, fogHex, 0.50),
          rootBark: null, innerBark: null, peel: null, twig: mixHex(pal.twigFar, fogHex, 0.45),
          pal: fogPal, k: k * 0.80, detail: 1, hasLeaves: true, age, canFork: true,
          seed: (visitSeed + 800 + i * 23) >>> 0, rng,
        });
      }
      const mist = g.createLinearGradient(0, waterY - ph * 0.24, 0, waterY);
      mist.addColorStop(0, 'rgba(0,0,0,0)');
      mist.addColorStop(1, pal.winter
        ? (day ? 'rgba(236,241,245,0.58)' : 'rgba(22,40,62,0.44)')
        : (day ? 'rgba(238,238,229,0.54)' : 'rgba(20,40,54,0.42)'));
      g.fillStyle = mist;
      g.fillRect(0, waterY - ph * 0.24, pw, ph * 0.25);
      applyInk(g, pw, ph, inkDark * 0.68, inkLight * 0.55);
      set.farForest = c;
    }

    /* 4. Midground silver birches + overhead canopy sprays + lit shoreline */
    {
      const c = makeCanvas(pw * dpr, ph * dpr);
      const g = c.getContext('2d');
      g.scale(dpr, dpr);
      g.beginPath();
      g.rect(0, 0, pw, waterY + 6);
      g.clip();
      const rng = mulberry32(visitSeed ^ 0x2048);
      const slots = generateGroveSlots({
        count: isMobile ? 5 : 9, minU: 0.40, maxU: 1.02, clearU: 0.71, clearRadius: 0.080,
        minGap: isMobile ? 0.075 : 0.044, rng,
      });
      // Guarantee a midground birch inside the upper-mid owl zone (x ~43%-56% desktop, ~46%-62% mobile)
      const owlMinU = isMobile ? 0.45 : 0.42;
      const owlMaxU = isMobile ? 0.62 : 0.56;
      const owlCenterU = isMobile ? 0.52 : 0.485;
      if (!slots.some(u => u >= owlMinU && u <= owlMaxU)) {
        slots.push(owlMinU + (owlMaxU - owlMinU) * (0.3 + rng() * 0.4));
        slots.sort((a, b) => a - b);
      }
      let owlSlotIdx = 0;
      let bestDist = Infinity;
      for (let i = 0; i < slots.length; i++) {
        const d = Math.abs(slots[i] - owlCenterU);
        if (d < bestDist) { bestDist = d; owlSlotIdx = i; }
      }
      if (dimsChanged) scene.owl = null;

      const midStyle = {
        lightX, light: pal.midTrunkLight, mid: pal.midTrunkMid, shade: pal.midTrunkShade,
        mark: pal.midMark, rootBark: pal.midRootBark, innerBark: pal.midInnerBark,
        peel: null, twig: pal.twigFar, pal, k, detail: 1,
      };
      for (let i = 0; i < slots.length; i++) {
        const baseX = bleed + viewW * slots[i];
        const age = rng();
        const isOwlHost = i === owlSlotIdx;
        const isTwin = !isOwlHost && rng() < 0.36;
        const lean = isOwlHost
          ? (rng() - 0.5) * 34
          : (isTwin ? (rng() < 0.5 ? 1 : -1) * (24 + rng() * 44) : (rng() - 0.5) * 76);
        const w = Math.max(9, viewW * (isMobile ? 0.028 : 0.0155) * (0.58 + age * 0.84));
        const leftGap = i > 0 ? slots[i] - slots[i - 1] : 0.14;
        const rightGap = i < slots.length - 1 ? slots[i + 1] - slots[i] : 0.14;
        const perchDir = slots[i] > (isMobile ? 0.56 : 0.535) ? -1
          : slots[i] < (isMobile ? 0.48 : 0.435) ? 1
            : (rightGap >= leftGap ? 1 : -1);
        const owlPerch = isOwlHost ? {
          targetY: ph * (isMobile ? 0.27 : 0.30 + (rng() - 0.5) * 0.055),
          dir: perchDir,
          result: null,
        } : null;
        drawBirchTree(g, {
          ...midStyle, x: baseX, baseY: waterY + 4, height: waterY * (1.02 + rng() * 0.14),
          baseWidth: w, lean, bendA: (rng() - 0.5) * 26, bendB: (rng() - 0.5) * 26,
          hasLeaves: true, age, canFork: !isTwin && !isOwlHost, owlPerch,
          seed: (visitSeed + 1200 + i * 31) >>> 0, rng,
        });
        if (owlPerch?.result && !scene.owl) {
          const orng = mulberry32(owlPerch.result.seed);
          scene.owl = {
            ...owlPerch.result,
            blinkTimer: 2.2 + orng() * 2.8,
            blinkDur: 0.28,
            blinkElapsed: -1,
            doubleBlink: false,
            headPos: 0,
            headTarget: 0,
            headTimer: 3.4 + orng() * 4.5,
            rng: orng,
          };
        }
        if (isTwin) {
          const tDir = lean >= 0 ? -1 : 1;
          drawBirchTree(g, {
            ...midStyle, x: baseX + tDir * w * 0.38, baseY: waterY + 5, height: waterY * (0.96 + rng() * 0.14),
            baseWidth: w * (0.56 + rng() * 0.24), lean: tDir * (32 + rng() * 52),
            bendA: tDir * (6 + rng() * 14), bendB: (rng() - 0.5) * 22,
            hasLeaves: true, boughCount: 2, age: Math.max(0.15, age * 0.65), canFork: false,
            seed: (visitSeed + 1600 + i * 37) >>> 0, rng,
          });
        }
      }

      // Soft overhead birch sprays arching into the top edge (keeps left title clear)
      drawOverheadCanopy(
        g, bleed + viewW * (isMobile ? 0.30 : 0.36), bleed + viewW * 1.02, 0,
        isMobile ? 3 : 6, pal, rng, lightX, k * 0.9, pal.twigFar, 1,
      );

      const shoreY = sx => {
        const u = (sx - bleed) / viewW;
        const opening = Math.exp(-(((u - 0.71) / 0.12) ** 2));
        return waterY - (6 + 11 * (1 - opening)) + (valueNoise1D(u * 24, (visitSeed ^ 919) >>> 0) - 0.5) * 7;
      };
      g.fillStyle = pal.ridgeNear;
      g.beginPath();
      g.moveTo(0, waterY + 6);
      for (let i = 0; i <= 80; i++) g.lineTo((pw * i) / 80, shoreY((pw * i) / 80));
      g.lineTo(pw, waterY + 6);
      g.closePath();
      g.fill();

      if (pal.winter) {
        // 3-layer shin-hanga snowbank along the far winter shoreline:
        // shaded snow-drift body -> sunlit/moonlit crest -> crisp waterline undercut
        const bankGrad = g.createLinearGradient(0, waterY - 22, 0, waterY + 5);
        bankGrad.addColorStop(0, pal.snowLight);
        bankGrad.addColorStop(0.54, pal.snowMid);
        bankGrad.addColorStop(1, pal.snowShade);
        g.fillStyle = bankGrad;
        g.globalAlpha = day ? 0.95 : 0.76;
        g.beginPath();
        for (let i = 0; i <= 80; i++) {
          const sx = (pw * i) / 80;
          const sy = shoreY(sx) - (1.2 + valueNoise1D(sx * 0.012, 509) * 2.2);
          if (i === 0) g.moveTo(sx, sy);
          else g.lineTo(sx, sy);
        }
        for (let i = 80; i >= 0; i--) {
          const sx = (pw * i) / 80;
          const drift = 5.5 + valueNoise1D(sx * 0.015, 613) * 6.5;
          g.lineTo(sx, Math.min(waterY + 3, shoreY(sx) + drift));
        }
        g.closePath();
        g.fill();

        // Shaded earthy-slate waterline undercut anchoring the snowbank to the dark lake
        g.fillStyle = pal.waterShoreShadow;
        g.globalAlpha = day ? 0.42 : 0.64;
        g.beginPath();
        for (let i = 0; i <= 80; i++) {
          const sx = (pw * i) / 80;
          const drift = 4.2 + valueNoise1D(sx * 0.015, 613) * 5.2;
          const sy = Math.min(waterY + 1, shoreY(sx) + drift);
          if (i === 0) g.moveTo(sx, sy);
          else g.lineTo(sx, sy);
        }
        g.lineTo(pw, waterY + 5);
        g.lineTo(0, waterY + 5);
        g.closePath();
        g.fill();
        g.globalAlpha = 1;
      }

      g.strokeStyle = pal.winter ? pal.snowLight : pal.bankRim;
      g.globalAlpha = pal.winter ? (day ? 0.88 : 0.56) : 1;
      g.lineWidth = pal.winter ? 1.4 : 1.05;
      g.beginPath();
      for (let i = 0; i <= 80; i++) {
        const sx = (pw * i) / 80;
        const yOff = pal.winter ? -(1.0 + valueNoise1D(sx * 0.012, 509) * 2.0) : 0;
        if (i === 0) g.moveTo(sx, shoreY(sx) + yOff);
        else g.lineTo(sx, shoreY(sx) + yOff);
      }
      g.stroke();
      g.globalAlpha = 1;

      g.fillStyle = pal.ridgeNear;
      for (let i = 0; i < (isMobile ? 16 : 34); i++) {
        const sx = bleed + viewW * (0.28 + rng() * 0.74);
        const blades = 3 + Math.floor(rng() * 3);
        const gh = 4 + rng() * 7;
        if (pal.winter) drawWinterSedge(g, sx, shoreY(sx) + 1, blades, gh * 0.62, 4.8, pal, rng, 0.52);
        else drawGrassTuft(g, sx, shoreY(sx) + 1, blades, gh, 5.5, rng);
      }
      applyInk(g, pw, ph, inkDark * 0.9, inkLight * 0.85);
      set.midForest = c;
    }

    /* 5. Foreground framing birches + mossy peninsula (log OR boulders) & overhead sprays */
    {
      const c = makeCanvas(pw * dpr, ph * dpr);
      const g = c.getContext('2d');
      g.scale(dpr, dpr);
      const rng = mulberry32(visitSeed ^ 0x4096);
      const nearStyle = {
        lightX, light: pal.nearTrunkLight, mid: pal.nearTrunkMid, shade: pal.nearTrunkShade,
        warmRim: pal.nearWarmRim, mark: pal.nearMark, rootBark: pal.nearRootBark,
        innerBark: pal.nearInnerBark, peel: pal.nearPeelHi, twig: pal.twigNear,
        pal, k: k * 1.06, detail: 2,
      };
      // Left framing hero birch: graceful high canopy framing top-left corner, never cluttering hero type
      const leftAge = 0.55 + rng() * 0.45;
      drawBirchTree(g, {
        ...nearStyle, x: bleed + viewW * (0.015 + rng() * 0.022), baseY: ph + 14, height: ph * 1.14,
        baseWidth: Math.max(20, viewW * (isMobile ? 0.056 : 0.030) * (0.85 + leftAge * 0.35)),
        lean: 6 + rng() * 26, bendA: (rng() - 0.5) * 18, bendB: (rng() - 0.5) * 18,
        hasLeaves: true, boughCount: isMobile ? 1 : 2, boughMinT: 0.78, boughMaxT: 0.94, forceDir: 1,
        tScale: isMobile ? 0.72 : 0.88, age: leftAge, canFork: false, seed: (visitSeed + 2201) >>> 0, rng,
      });

      const spitTopY = waterY + ph * 0.042;
      const rightSlots = generateGroveSlots({
        count: isMobile ? 2 : 3, minU: isMobile ? 0.80 : 0.78, maxU: 0.99, clearU: 0.71, clearRadius: 0.04,
        minGap: isMobile ? 0.095 : 0.068, rng,
      });
      if (rightSlots.length < 2) rightSlots.push(0.82, 0.94);
      for (let i = 0; i < rightSlots.length; i++) {
        const bx = bleed + viewW * rightSlots[i];
        const age = 0.38 + rng() * 0.62;
        const makeTwin = i === 0 && rng() < 0.52;
        const lean = makeTwin ? (rng() < 0.5 ? 1 : -1) * (18 + rng() * 34) : (rng() - 0.5) * 66;
        const tw = Math.max(16, viewW * (isMobile ? 0.048 : 0.026) * (0.72 + age * 0.52));
        drawBirchTree(g, {
          ...nearStyle, x: bx, baseY: spitTopY + ph * 0.036, height: ph * (1.04 + rng() * 0.12),
          baseWidth: tw, lean, bendA: (rng() - 0.5) * 26, bendB: (rng() - 0.5) * 26,
          hasLeaves: true, age, canFork: !makeTwin, seed: (visitSeed + 2400 + i * 47) >>> 0, rng,
        });
        if (makeTwin) {
          const tDir = lean >= 0 ? -1 : 1;
          drawBirchTree(g, {
            ...nearStyle, x: bx + tDir * tw * 0.42, baseY: spitTopY + ph * 0.038, height: ph * (0.98 + rng() * 0.12),
            baseWidth: tw * (0.50 + rng() * 0.22), lean: tDir * (38 + rng() * 48),
            bendA: tDir * (8 + rng() * 14), bendB: (rng() - 0.5) * 22,
            hasLeaves: true, boughCount: 2, age: Math.max(0.20, age * 0.55), canFork: false,
            seed: (visitSeed + 2700 + i * 53) >>> 0, rng,
          });
        }
      }

      // Lush foreground top-right framing canopy arch
      drawOverheadCanopy(
        g, bleed + viewW * (isMobile ? 0.58 : 0.72), bleed + viewW * 1.04, 0,
        isMobile ? 2 : 3, pal, rng, lightX, k * 1.08, pal.twigNear, 2,
      );

      const spitStart = bleed + viewW * (isMobile ? 0.71 : 0.725);
      const traceSpit = () => {
        g.beginPath();
        g.moveTo(spitStart, spitTopY + ph * 0.056);
        g.bezierCurveTo(spitStart + viewW * 0.035, spitTopY + ph * 0.032, spitStart + viewW * 0.09, spitTopY + ph * 0.014, spitStart + viewW * 0.15, spitTopY + ph * 0.016);
        g.bezierCurveTo(spitStart + viewW * 0.21, spitTopY + ph * 0.018, spitStart + viewW * 0.25, spitTopY + ph * 0.002, pw + 20, spitTopY - ph * 0.010);
        g.lineTo(pw + 20, spitTopY + ph * 0.096);
        g.bezierCurveTo(spitStart + viewW * 0.20, spitTopY + ph * 0.092, spitStart + viewW * 0.07, spitTopY + ph * 0.078, spitStart, spitTopY + ph * 0.056);
        g.closePath();
      };
      traceSpit();
      g.fillStyle = pal.rockDark;
      g.fill();
      g.fillStyle = pal.rockLight;
      g.beginPath();
      g.moveTo(spitStart + viewW * 0.025, spitTopY + ph * 0.044);
      g.bezierCurveTo(spitStart + viewW * 0.07, spitTopY + ph * 0.016, spitStart + viewW * 0.14, spitTopY + ph * 0.010, spitStart + viewW * 0.21, spitTopY + ph * 0.015);
      g.bezierCurveTo(spitStart + viewW * 0.25, spitTopY + ph * 0.004, pw + 10, spitTopY - ph * 0.006, pw + 10, spitTopY + ph * 0.022);
      g.bezierCurveTo(spitStart + viewW * 0.20, spitTopY + ph * 0.038, spitStart + viewW * 0.09, spitTopY + ph * 0.046, spitStart + viewW * 0.025, spitTopY + ph * 0.044);
      g.closePath();
      g.fill();

      // Velvety moss cushions (or sculpted snowdrifts in Winter) inside the peninsula silhouette
      g.save();
      traceSpit();
      g.clip();
      const patchRng = mulberry32((rng() * 0x100000000) >>> 0);
      if (pal.winter) {
        // Wind-sculpted 3-tone shin-hanga snowbank blanketing the peninsula crest (zero polka dots)
        const snowGrad = g.createLinearGradient(0, spitTopY - ph * 0.01, 0, spitTopY + ph * 0.088);
        snowGrad.addColorStop(0, pal.snowLight);
        snowGrad.addColorStop(0.42, pal.snowMid);
        snowGrad.addColorStop(0.80, pal.snowShade);
        snowGrad.addColorStop(1, pal.snowDeep);
        g.fillStyle = snowGrad;
        g.globalAlpha = day ? 0.97 : 0.86;
        g.fillRect(spitStart - 10, spitTopY - ph * 0.02, pw - spitStart + 40, ph * 0.098);

        // Sweeping horizontal wind-carved bokashi snowdrift swells (smooth organic ridges)
        const driftSw = [
          [0.01, 0.036, 0.28, 0.012, pal.snowLight, day ? 0.58 : 0.34],
          [0.06, 0.044, 0.24, 0.028, pal.snowShade, day ? 0.26 : 0.34],
          [0.10, 0.022, 0.22, 0.008, pal.snowLight, day ? 0.48 : 0.28],
          [0.02, 0.056, 0.26, 0.048, pal.snowShade, day ? 0.30 : 0.38],
        ];
        for (const [u0, y0F, spanU, y1F, col, a] of driftSw) {
          const x0 = spitStart + viewW * u0;
          const x1 = spitStart + viewW * (u0 + spanU);
          const y0 = spitTopY + ph * y0F;
          const y1 = spitTopY + ph * y1F;
          const dg = g.createLinearGradient(0, Math.min(y0, y1) - 8, 0, Math.max(y0, y1) + 12);
          dg.addColorStop(0, col);
          dg.addColorStop(1, 'rgba(0,0,0,0)');
          g.fillStyle = dg;
          g.globalAlpha = a;
          g.beginPath();
          g.moveTo(x0, y0);
          g.bezierCurveTo(x0 + (x1 - x0) * 0.32, y0 - 7, x0 + (x1 - x0) * 0.68, y1 - 5, x1, y1);
          g.lineTo(x1, y1 + 16);
          g.lineTo(x0, y0 + 16);
          g.closePath();
          g.fill();
        }
        // Soft drifted snow collars banking organically against the right foreground birch trunks
        for (let i = 0; i < rightSlots.length; i++) {
          const tx = bleed + viewW * rightSlots[i];
          const ty = spitTopY + ph * 0.036;
          const cg = g.createRadialGradient(tx, ty + 2, 2, tx, ty + 2, 24 * k);
          cg.addColorStop(0, pal.snowLight);
          cg.addColorStop(1, 'rgba(0,0,0,0)');
          g.save();
          g.translate(tx, ty + 2);
          g.scale(1, 0.24);
          g.fillStyle = cg;
          g.globalAlpha = day ? 0.56 : 0.32;
          g.beginPath();
          g.arc(0, 0, 24 * k, 0, TAU);
          g.fill();
          g.restore();
        }
        // Subtle wind-texture stroke grain via patchRng (zero bright polka dots)
        g.strokeStyle = pal.snowShade;
        for (let i = 0; i < (isMobile ? 5 : 9); i++) {
          const sx = spitStart + viewW * (0.04 + patchRng() * 0.22);
          const sy = spitTopY + ph * (0.018 + patchRng() * 0.042);
          const sl = 18 + patchRng() * 34;
          g.globalAlpha = (day ? 0.14 : 0.18) + patchRng() * 0.08;
          g.lineWidth = 0.8;
          g.beginPath();
          g.moveTo(sx, sy);
          g.quadraticCurveTo(sx + sl * 0.5, sy - 1.5, sx + sl, sy + (patchRng() - 0.5) * 2);
          g.stroke();
        }
      } else {
        g.fillStyle = pal.mossDark;
        for (let i = 0; i < (isMobile ? 20 : 44); i++) {
          g.globalAlpha = 0.45 + patchRng() * 0.35;
          organicPatch(g, spitStart + viewW * (0.03 + patchRng() * 0.27), spitTopY + ph * (0.010 + patchRng() * 0.040), 5 + patchRng() * 10, 2 + patchRng() * 3.5, patchRng, 6);
        }
        g.fillStyle = pal.mossLight;
        for (let i = 0; i < (isMobile ? 16 : 36); i++) {
          g.globalAlpha = 0.25 + patchRng() * 0.32;
          organicPatch(g, spitStart + viewW * (0.03 + patchRng() * 0.26), spitTopY + ph * (0.010 + patchRng() * 0.030), 3 + patchRng() * 7, 1.5 + patchRng() * 2.5, patchRng, 6);
        }
      }
      g.globalAlpha = 1;
      g.restore();

      // Waterline pebbles along the lower shore edge
      const edgeY = x => spitTopY + ph * (0.056 + 0.040 * clamp((x - spitStart) / (viewW * 0.27), 0, 1));
      for (let i = 0; i < (isMobile ? 5 : 10); i++) {
        const px = spitStart + viewW * (0.02 + rng() * 0.25);
        drawPebble(g, px, edgeY(px) - 1, 6 + rng() * 11, 3 + rng() * 5, pal, rng);
      }

      // Peninsula focal detail (visit-varied: grounded fallen birch log OR mossy glacial boulders)
      const useLog = rng() < 0.64;
      let logStartX = 0;
      if (useLog) {
        logStartX = spitStart + viewW * (0.038 + rng() * 0.025);
        drawFallenLog(
          g, logStartX, spitTopY + ph * 0.050,
          viewW * (isMobile ? 0.145 : 0.095), Math.max(4.5, viewW * 0.0068) * (isMobile ? 1.5 : 1),
          -0.06 + (rng() - 0.5) * 0.08, pal, rng,
        );
      } else {
        const bx = spitStart + viewW * (0.08 + rng() * 0.06);
        const by = spitTopY + ph * 0.052;
        drawMossyBoulder(g, bx, by, viewW * (isMobile ? 0.09 : 0.048), ph * 0.032, pal, rng);
        drawMossyBoulder(g, bx + viewW * (isMobile ? 0.06 : 0.034), by + ph * 0.008, viewW * (isMobile ? 0.055 : 0.030), ph * 0.020, pal, rng);
      }

      // Compute quiet Winter Night fox resting spot on the clear moonlit snow shelf
      // near the peninsula nose, and stamp delicate snow paw-prints (visible Day & Night).
      if (pal.winter) {
        const firstTrunkX = bleed + viewW * Math.min(...rightSlots);
        const preferredX = useLog
          ? Math.min(spitStart + viewW * (isMobile ? 0.068 : 0.048), firstTrunkX - 30 * k)
          : Math.min(spitStart + viewW * (isMobile ? 0.068 : 0.044), firstTrunkX - 34 * k);
        const foxX = Math.max(spitStart + viewW * (isMobile ? 0.044 : 0.036), preferredX);
        const foxY = spitTopY + ph * (useLog ? 0.037 : 0.043);

        // Curving trail of tiny fox paw-prints emerging from the right birch grove across the snow
        const trackPts = [];
        const steps = isMobile ? 5 : 7;
        for (let s = 1; s <= steps; s++) {
          const f = s / (steps + 1);
          const tx = foxX + (viewW * (isMobile ? 0.15 : 0.115)) * f;
          const ty = foxY - ph * 0.011 * Math.sin(f * Math.PI * 0.85) + (s % 2 === 0 ? -1.4 : 1.4) * k;
          trackPts.push([tx, ty, -0.14 + (s % 2 === 0 ? 0.08 : -0.08)]);
        }
        drawSnowTracks(g, trackPts, pal, k);

        if (!scene.fox) {
          const frng = mulberry32((visitSeed ^ 0xF0C5) >>> 0);
          scene.fox = {
            x: foxX,
            y: foxY,
            facing: -1, // gazes calmly left toward the moonlit open lake
            scale: (isMobile ? 15.2 : 17.8) * k,
            blinkTimer: 2.6 + frng() * 3.2,
            blinkDur: 0.24,
            blinkElapsed: -1,
            earTimer: 4.0 + frng() * 4.5,
            earElapsed: -1,
            headPos: 0,
            headTarget: 0,
            headTimer: 5.0 + frng() * 5.0,
            breathTimer: 1.4 + frng() * 1.8,
            puffs: [],
            rng: frng,
          };
        }
      }

      // Delicate ferns & grass tufts overlapping IN FRONT of roots and log/boulders
      g.fillStyle = pal.rockDark;
      for (let t = 0; t < (isMobile ? 12 : 26); t++) {
        const tx = spitStart + viewW * (0.025 + rng() * 0.25);
        const ty = spitTopY + ph * (0.024 + rng() * 0.038);
        const blades = 3 + Math.floor(rng() * 4);
        const gh = 7 + rng() * 13;
        if (pal.winter) {
          // Keep snow shelf clear around the fox seat & render frosted winter sedge
          const nearFox = scene.fox && Math.hypot(tx - scene.fox.x, ty - scene.fox.y) < 26 * k;
          if (nearFox) {
            for (let b = 0; b < blades; b++) { rng(); rng(); rng(); }
          } else {
            drawWinterSedge(g, tx, ty, blades, gh * 0.78, 9, pal, rng, 0.78);
          }
        } else {
          drawGrassTuft(g, tx, ty, blades, gh, 9, rng);
        }
      }
      g.fillStyle = pal.fernColor;
      g.globalAlpha = pal.winter ? (day ? 0.38 : 0.56) : (day ? 0.72 : 0.92);
      for (let f = 0; f < (isMobile ? 2 : 4); f++) {
        const fx = spitStart + viewW * (0.05 + rng() * 0.20);
        const fy = spitTopY + ph * (0.044 + rng() * 0.020);
        const dir = rng() < 0.5 ? -1 : 1;
        drawFern(g, fx, fy, (16 + rng() * 16) * k, -Math.PI / 2 + dir * (0.5 + rng() * 0.4), dir * (0.7 + rng() * 0.5), rng);
      }

      // Fallen golden birch leaves nestled into the dark moss (omitted under winter snow)
      if (!pal.winter) {
        for (let i = 0; i < 16; i++) {
          g.fillStyle = pickLeafColor(pal, rng, -0.1);
          g.globalAlpha = 0.78;
          const len = 4.6 + rng() * 4.0;
          leafAt(g, bleed + viewW * (0.75 + rng() * 0.25), spitTopY + ph * (0.024 + rng() * 0.044), (rng() - 0.5) * 1.4, len, len * 0.54);
        }
      }
      g.globalAlpha = 1;
      resetTransform(g);
      applyInk(g, pw, ph, inkDark * 0.85, inkLight * 0.78);
      set.nearForest = c;
    }

    /* 6. Opaque-composited mirror lake reflection buffer (ZERO X-ray layer bleed!) */
    {
      const comp = makeCanvas(pw * dpr, waterY * dpr);
      const cg = comp.getContext('2d');
      cg.scale(dpr, dpr);
      cg.drawImage(set.sky, 0, 0, pw, ph);
      cg.drawImage(set.ridges, 0, 0, pw, ph);
      cg.drawImage(set.farForest, 0, 0, pw, ph);
      cg.drawImage(set.midForest, 0, 0, pw, ph);

      const reflH = ph - waterY + 24;
      const c = makeCanvas(pw * dpr, reflH * dpr);
      const g = c.getContext('2d');
      g.scale(dpr, dpr);
      const lakeGrad = g.createLinearGradient(0, 0, 0, reflH);
      lakeGrad.addColorStop(0, pal.lakeTop);
      lakeGrad.addColorStop(1, pal.lakeDeep);
      g.fillStyle = lakeGrad;
      g.fillRect(0, 0, pw, reflH);

      g.save();
      g.translate(0, waterY * 0.84);
      g.scale(1, -0.84);
      g.globalAlpha = pal.winter ? (day ? 0.76 : 0.80) : (day ? 0.72 : 0.78);
      g.drawImage(comp, 0, 0, pw, waterY);
      g.restore();

      // Grounding dark waterline contact shadow right below the far shore
      const shoreAO = g.createLinearGradient(0, 0, 0, 22);
      shoreAO.addColorStop(0, pal.waterShoreShadow);
      shoreAO.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = shoreAO;
      g.fillRect(0, 0, pw, 22);

      if (pal.winter) {
        // Two-tier woodblock winter lake ice: snow-dusted shore shelf -> glassy skim-ice apron
        // framing a deep reflective open-water central lead, with cracks clipped strictly to ice.
        const iceRng = mulberry32(visitSeed ^ 0x1CE5);
        const glaze = g.createLinearGradient(0, 0, 0, reflH);
        glaze.addColorStop(0, pal.iceGlaze);
        glaze.addColorStop(0.55, 'rgba(0,0,0,0)');
        glaze.addColorStop(1, pal.iceGlaze);
        g.fillStyle = glaze;
        g.fillRect(0, 0, pw, reflH);

        const shelfDepth = sx => {
          const u = (sx - bleed) / Math.max(1, viewW);
          const centerOpen = Math.exp(-(((u - 0.55) / 0.23) ** 2));
          const leftShelf = Math.max(0, 1 - u / 0.38) ** 1.45 * reflH * 0.48;
          const rightShelf = Math.max(0, (u - 0.70) / 0.32) ** 1.35 * reflH * 0.40;
          const base = 11 + (1 - centerOpen) * 20 + leftShelf + rightShelf;
          const jag = (valueNoise1D(u * 26, (visitSeed ^ 0x41CE) >>> 0) - 0.5) * 15
            + (valueNoise1D(u * 70, (visitSeed ^ 0x81CE) >>> 0) - 0.5) * 6;
          return clamp(base + jag, 5, reflH * 0.64);
        };
        const snowApronDepth = sx => {
          const u = (sx - bleed) / Math.max(1, viewW);
          const jag = (valueNoise1D(u * 42, (visitSeed ^ 0x21CE) >>> 0) - 0.5) * 5;
          return clamp(shelfDepth(sx) * 0.36 + jag, 2.5, reflH * 0.26);
        };
        const traceShelf = depthFn => {
          g.beginPath();
          g.moveTo(0, 0);
          for (let i = 0; i <= 96; i++) {
            const sx = (pw * i) / 96;
            g.lineTo(sx, depthFn(sx));
          }
          g.lineTo(pw, 0);
          g.closePath();
        };

        // 1. Outer translucent dark-glass skim-ice sheet
        traceShelf(shelfDepth);
        g.fillStyle = pal.iceShelf;
        g.fill();

        // Clip hairline pressure fractures & blown snow wisps strictly inside the frozen shelf
        g.save();
        traceShelf(shelfDepth);
        g.clip();

        // Subtle wind-swept snow streaks resting on the outer shelf ice
        g.fillStyle = pal.iceSnow;
        for (let w = 0; w < (isMobile ? 6 : 11); w++) {
          const onLeft = w % 2 === 0;
          const su = onLeft ? (0.02 + iceRng() * 0.34) : (0.70 + iceRng() * 0.30);
          const sx = bleed + viewW * su;
          const sy = 5 + iceRng() * Math.max(8, shelfDepth(sx) * 0.72);
          g.globalAlpha = (day ? 0.34 : 0.22) + iceRng() * 0.16;
          g.beginPath();
          g.ellipse(sx, sy, 14 + iceRng() * 24, 1.4 + iceRng() * 2.2, (iceRng() - 0.5) * 0.08, 0, TAU);
          g.fill();
        }
        g.globalAlpha = 1;

        // Delicate hairline frost pressure cracks confined inside the frozen outer ice sheet
        const crackCount = isMobile ? 4 : 6;
        for (let cIdx = 0; cIdx < crackCount; cIdx++) {
          const onLeft = cIdx % 2 === 0;
          const startU = onLeft ? (0.04 + iceRng() * 0.26) : (0.72 + iceRng() * 0.24);
          let cx = bleed + viewW * startU;
          let cy = 5 + iceRng() * Math.max(8, shelfDepth(cx) * 0.42);
          const segs = 3 + Math.floor(iceRng() * 3);
          const dirX = onLeft ? 1 : -1;
          const pts = [[cx, cy]];
          for (let s = 0; s < segs; s++) {
            cx += dirX * (15 + iceRng() * 26);
            cy += (3 + iceRng() * 11) * (iceRng() < 0.76 ? 1 : -0.35);
            pts.push([cx, clamp(cy, 3, reflH * 0.60)]);
          }
          g.strokeStyle = pal.iceCrackShadow;
          g.lineWidth = 0.9;
          g.beginPath();
          pts.forEach(([px, py], idx) => (idx === 0 ? g.moveTo(px, py + 0.9) : g.lineTo(px, py + 0.9)));
          g.stroke();

          g.strokeStyle = pal.iceCrack;
          g.lineWidth = 0.65;
          g.beginPath();
          pts.forEach(([px, py], idx) => (idx === 0 ? g.moveTo(px, py) : g.lineTo(px, py)));
          g.stroke();
        }
        g.restore();

        // 2. Inner shore-hugging snow-frosted ice shelf apron (woodblock stepped ice texture)
        traceShelf(snowApronDepth);
        g.fillStyle = pal.iceSnow;
        g.fill();
        g.strokeStyle = pal.iceSnowShade;
        g.lineWidth = 1.25;
        g.beginPath();
        for (let i = 0; i <= 96; i++) {
          const sx = (pw * i) / 96;
          const sy = snowApronDepth(sx) + 0.8;
          if (i === 0) g.moveTo(sx, sy);
          else g.lineTo(sx, sy);
        }
        g.stroke();

        // 3. Crisp translucent crystalline ledge highlight along the outer ice boundary
        g.strokeStyle = pal.iceShelfEdge;
        g.lineWidth = 1.15;
        g.beginPath();
        for (let i = 0; i <= 96; i++) {
          const sx = (pw * i) / 96;
          const sy = shelfDepth(sx);
          if (i === 0) g.moveTo(sx, sy);
          else g.lineTo(sx, sy);
        }
        g.stroke();
      }

      const fade = g.createLinearGradient(0, 0, 0, reflH);
      fade.addColorStop(0, 'rgba(0,0,0,0)');
      fade.addColorStop(0.56, pal.lakeTint);
      fade.addColorStop(1, pal.shoreMist);
      g.fillStyle = fade;
      g.fillRect(0, 0, pw, reflH);
      set.reflection = c;
    }

    /* 7. Foreground bank (lifts straight into --paper-0) with ferns & swaying reeds */
    {
      const c = makeCanvas(pw * dpr, ph * dpr);
      const g = c.getContext('2d');
      g.scale(dpr, dpr);
      const bankY = (u, offsetY) => {
        const leftHill = Math.max(0, 1 - u / 0.46) ** 1.7 * (ph * 0.115);
        const rightHill = Math.max(0, (u - 0.70) / 0.34) ** 1.5 * (ph * 0.095);
        return ph - ph * 0.044 - leftHill - rightHill + (valueNoise1D(u * 18, 701) - 0.5) * 9 + offsetY;
      };
      const bankPath = offsetY => {
        g.beginPath();
        g.moveTo(-20, ph + 60);
        for (let i = 0; i <= 90; i++) {
          const x = (pw * i) / 90;
          g.lineTo(x, bankY((x - bleed) / viewW, offsetY));
        }
        g.lineTo(pw + 20, ph + 60);
        g.closePath();
      };
      bankPath(-12);
      g.fillStyle = pal.shoreMistSoft;
      g.globalAlpha = 0.45;
      g.fill();
      bankPath(-5);
      g.globalAlpha = 0.68;
      g.fill();
      g.globalAlpha = 1;
      bankPath(3);
      g.fillStyle = pal.shoreMist;
      g.fill();
      if (pal.winter) {
        // Subtle snow-drift ridge contour along the upper foreground snowbank (feathers back into shoreMist)
        g.save();
        bankPath(3);
        g.clip();
        const mistRgbBank = hexRgb(pal.shoreMist).join(',');
        const snowRidge = g.createLinearGradient(0, ph - ph * 0.16, 0, ph - 32);
        snowRidge.addColorStop(0, day ? 'rgba(255,255,255,0.68)' : 'rgba(190,218,244,0.16)');
        snowRidge.addColorStop(0.55, day ? 'rgba(225,235,243,0.28)' : 'rgba(120,156,192,0.06)');
        snowRidge.addColorStop(1, `rgba(${mistRgbBank},0)`);
        g.fillStyle = snowRidge;
        g.fillRect(0, ph - ph * 0.18, pw, ph * 0.18);
        g.restore();
      }
      g.strokeStyle = pal.bankRim;
      g.lineWidth = 0.85;
      g.beginPath();
      for (let i = 0; i <= 90; i++) {
        const x = (pw * i) / 90;
        const y = bankY((x - bleed) / viewW, -2);
        if (i === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.stroke();

      const rng = mulberry32(visitSeed ^ 0x7711);
      g.fillStyle = pal.fernColor;
      g.globalAlpha = pal.winter ? (day ? 0.38 : 0.62) : (day ? 0.62 : 0.95);
      const fernSpots = isMobile ? [0.03, 0.88] : [0.02, 0.06, 0.24, 0.86, 0.95];
      for (const u of fernSpots) {
        const fronds = 2 + Math.floor(rng() * 2);
        for (let f = 0; f < fronds; f++) {
          const dir = rng() < 0.5 ? -1 : 1;
          const ang = -Math.PI / 2 + dir * (0.35 + rng() * 0.45);
          drawFern(g, bleed + viewW * u + (rng() - 0.5) * 10, bankY(u, 6), (24 + rng() * 26) * k, ang, dir * (0.8 + rng() * 0.6), rng);
        }
      }
      for (let i = 0; i < (isMobile ? 6 : 12); i++) {
        const u = rng() < 0.5 ? rng() * 0.3 : 0.78 + rng() * 0.22;
        const blades = 4 + Math.floor(rng() * 4);
        const gh = 10 + rng() * 16;
        if (pal.winter) drawWinterSedge(g, bleed + viewW * u, bankY(u, 6), blades, gh * 0.82, 10, pal, rng, 0.78);
        else drawGrassTuft(g, bleed + viewW * u, bankY(u, 6), blades, gh, 10, rng);
      }
      g.globalAlpha = 1;
      resetTransform(g);
      applyInk(g, pw, ph, inkDark * 0.48, inkLight * 0.38);
      // Feather the bottom strip into pure --paper-0 (shoreMist) using matching transparent RGB
      // so there is zero grey midpoint haze and zero contrast step against .home-body.
      const mistRgb = hexRgb(pal.shoreMist).join(',');
      const bottomBlend = g.createLinearGradient(0, ph - 36, 0, ph);
      bottomBlend.addColorStop(0, `rgba(${mistRgb},0)`);
      bottomBlend.addColorStop(1, pal.shoreMist);
      g.fillStyle = bottomBlend;
      g.fillRect(0, ph - 36, pw, 38);
      set.bank = c;

      scene.reeds = [];
      const tuftCount = isMobile ? 5 : 8;
      for (let t = 0; t < tuftCount; t++) {
        const onLeft = t < Math.floor(tuftCount * 0.5);
        const u = onLeft ? 0.015 + rng() * 0.14 : 0.83 + rng() * 0.15;
        const baseX = bleed + viewW * u;
        const baseY = bankY(u, 2);
        const blades = 3 + Math.floor(rng() * 3);
        for (let b = 0; b < blades; b++) {
          scene.reeds.push({
            x: baseX + (rng() - 0.5) * 12, baseY,
            height: (16 + rng() * 32) * (isMobile ? 0.78 : 1),
            curve: (rng() - 0.5) * 24, phase: rng() * TAU, speed: 0.65 + rng() * 0.65,
            baseW: 1.5 + rng() * 1.4, hasSeedHead: b === 0 && rng() > 0.55,
          });
        }
      }
    }

    set.fog = buildFog(pal, pw, ph, mulberry32(visitSeed ^ 0xF06));
    themeCache[slot] = set;
    Object.assign(plates, set);

    if (dimsChanged || !leaves.length) {
      const fr = mulberry32(visitSeed ^ 0xF1F1);
      scene.fireflies = Array.from({ length: isMobile ? 7 : 13 }, () => ({
        u: 0.36 + fr() * 0.62, v: -0.015 - fr() * 0.13, r: 6 + fr() * 18,
        speed: 0.25 + fr() * 0.45, phase: fr() * TAU, blink: 0.6 + fr() * 1.1, bphase: fr() * TAU,
      }));
      const wr = mulberry32(visitSeed ^ 0x3A11);
      scene.windLines = Array.from({ length: isMobile ? 4 : 7 }, () => ({
        v: 0.08 + wr() * 0.8, len: 0.18 + wr() * 0.3, speed: 5 + wr() * 12, phase: wr(), alpha: 0.5 + wr() * 0.5,
      }));
      const wlr = mulberry32(visitSeed ^ 0x9931);
      scene.waterLeaves = Array.from({ length: isMobile ? 4 : 8 }, () => ({
        u: 0.30 + wlr() * 0.56, v: 0.12 + wlr() * 0.58,
        len: (5.2 + wlr() * 3.8) * k, ang: (wlr() - 0.5) * 0.6,
        phase: wlr() * TAU, speed: 0.4 + wlr() * 0.5,
        tone: wlr() < 0.55 ? 'leafMid' : 'leafLight',
      }));
      const lr = mulberry32(visitSeed ^ 0x31415);
      leaves = Array.from({ length: isMobile ? 8 : 13 }, () => ({
        x: viewW * (0.28 + lr() * 0.72), y: lr() * waterY,
        vx: -5 - lr() * 9, vy: 12 + lr() * 15, len: 7.2 + lr() * 5.2,
        phase: lr() * TAU, tumbleSpeed: 1.1 + lr() * 1.5, spin: (lr() - 0.5) * 1.5, depth: 0.35 + lr() * 0.65,
        front: lr() < 0.5 ? 'leafLight' : 'leafMid',
      }));
    }
    if (dimsChanged || !snow.length) {
      const snr = mulberry32(visitSeed ^ 0x540F);
      const flakeCount = isMobile ? 16 : 28;
      snow = Array.from({ length: flakeCount }, (_, idx) => {
        const depth = idx >= Math.round(flakeCount * 0.68)
          ? (0.68 + snr() * 0.32)
          : (0.12 + snr() * 0.56);
        return {
          x: snr() * viewW,
          y: snr() * viewH,
          depth,
          r: 1.0 + depth * 1.9 + snr() * 0.65,
          vx: breeze * (4 + snr() * 9) * (0.55 + depth * 0.65),
          vy: (13 + snr() * 17) * (0.65 + depth * 0.55),
          swayAmp: 7 + snr() * 12,
          swayFreq: 0.45 + snr() * 0.65,
          phase: snr() * TAU,
          soft: snr() < 0.36,
        };
      });
    }

    if (!scene.flockRng) scene.flockRng = mulberry32(visitSeed ^ 0xB18D);
    if (day && !scene.flock) {
      scene.flock = spawnDayFlock(scene.flockRng, isMobile, true);
    }
    scene.lastDay = day;
    scene.lastSeason = season;

    canvas.dataset.season = season;
    canvas.dataset.buildMs = String(Math.round(performance.now() - t0));
    return set;
  }

  /* ------------------------------------------------------------------ */
  /* Per-frame layers                                                    */
  /* ------------------------------------------------------------------ */
  function drawWaterShimmer(g, cx, cy, width, thickness) {
    const hw = width * 0.5;
    const hh = thickness * 0.5;
    g.beginPath();
    g.moveTo(cx - hw, cy);
    g.quadraticCurveTo(cx, cy - hh, cx + hw, cy);
    g.quadraticCurveTo(cx, cy + hh, cx - hw, cy);
    g.closePath();
    g.fill();
  }

  function drawTwinkles(c, ox, oy, pal) {
    c.fillStyle = pal.starColor;
    for (const s of scene.twinkles) {
      const a = 0.12 + 0.58 * Math.pow(0.5 + 0.5 * Math.sin(sceneTime * s.speed + s.phase), 3);
      c.globalAlpha = a;
      const x = s.x + ox;
      const y = s.y + oy;
      const r = s.r;
      c.beginPath();
      c.moveTo(x, y - r);
      c.quadraticCurveTo(x, y, x + r, y);
      c.quadraticCurveTo(x, y, x, y + r);
      c.quadraticCurveTo(x, y, x - r, y);
      c.quadraticCurveTo(x, y, x, y - r);
      c.fill();
    }
    c.globalAlpha = 1;
  }

  /* Broad feathered volumetric light shafts (nested soft wedges so edges dissolve cleanly). */
  function drawShafts(c, lx, ly, clipY, pal) {
    if (clipY <= 0) return;
    c.save();
    c.beginPath();
    c.rect(0, 0, viewW, clipY);
    c.clip();
    c.globalCompositeOperation = pal.day ? 'source-over' : 'screen';
    for (const s of scene.shafts) {
      const len = s.len * viewH;
      const alpha = s.alpha * (0.64 + 0.36 * Math.sin(sceneTime * s.speed + s.phase));
      const ex = lx + Math.cos(s.angle) * len;
      const ey = ly + Math.sin(s.angle) * len;
      for (const [wMul, aMul] of [[1.0, 0.34], [0.62, 0.42], [0.30, 0.36]]) {
        const hw = s.width * wMul;
        const grad = c.createLinearGradient(lx, ly, ex, ey);
        grad.addColorStop(0, `rgba(${pal.shaftRgb},${alpha * aMul})`);
        grad.addColorStop(0.50, `rgba(${pal.shaftRgb},${alpha * aMul * 0.42})`);
        grad.addColorStop(1, `rgba(${pal.shaftRgb},0)`);
        c.fillStyle = grad;
        c.beginPath();
        c.moveTo(lx, ly);
        c.lineTo(lx + Math.cos(s.angle - hw) * len, ly + Math.sin(s.angle - hw) * len);
        c.lineTo(lx + Math.cos(s.angle + hw) * len, ly + Math.sin(s.angle + hw) * len);
        c.closePath();
        c.fill();
      }
    }
    c.restore();
  }

  function drawFog(c, fogPlate, x, y, w, h, offset, alpha) {
    if (!fogPlate) return;
    const o = ((offset % w) + w) % w;
    c.globalAlpha = alpha;
    c.drawImage(fogPlate, x - o, y, w, h);
    c.drawImage(fogPlate, x - o + w, y, w, h);
    c.globalAlpha = 1;
  }

  function glow(c, x, y, r, b, sx = 1) {
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(255,228,164,${0.58 * b})`);
    g.addColorStop(0.24, `rgba(255,198,112,${0.22 * b})`);
    g.addColorStop(1, 'rgba(255,180,90,0)');
    c.fillStyle = g;
    if (sx !== 1) {
      c.save();
      c.translate(x, y);
      c.scale(sx, 1);
      c.translate(-x, -y);
    }
    c.beginPath();
    c.arc(x, y, r, 0, TAU);
    c.fill();
    if (sx !== 1) c.restore();
  }

  function drawFireflies(c, lakeTopY, px, scrollPx, py) {
    c.save();
    c.globalCompositeOperation = 'lighter';
    const t = sceneTime;
    for (const f of scene.fireflies) {
      const x = viewW * f.u + Math.sin(t * f.speed + f.phase) * f.r + Math.sin(t * f.speed * 0.37 + f.phase * 2.1) * f.r * 0.6 - px * 0.55;
      const y = scene.waterY + f.v * viewH + Math.cos(t * f.speed * 0.8 + f.phase) * f.r * 0.45 - scrollPx * 0.46 - py * 0.4;
      const b = 0.1 + 0.9 * Math.pow(Math.max(0, Math.sin(t * f.blink + f.bphase)), 3);
      glow(c, x, y, 11, b);
      c.fillStyle = `rgba(255,240,200,${b})`;
      c.beginPath();
      c.arc(x, y, 1.25, 0, TAU);
      c.fill();
      if (y < lakeTopY) glow(c, x, lakeTopY + (lakeTopY - y) * 0.85, 8, b * 0.34, 1.8);
    }
    c.restore();
  }

  /* Restrained moonlit diamond-dust ice crystal glints drifting over the frozen winter shore. */
  function drawIceGlints(c, lakeTopY, px, scrollPx, py) {
    c.save();
    c.globalCompositeOperation = 'screen';
    const t = sceneTime;
    const count = Math.min(scene.fireflies.length, 8);
    for (let i = 0; i < count; i++) {
      const f = scene.fireflies[i];
      const x = viewW * f.u + Math.sin(t * f.speed * 0.42 + f.phase) * f.r * 0.65 - px * 0.55;
      const y = scene.waterY + f.v * viewH * 0.85 + Math.cos(t * f.speed * 0.36 + f.phase) * f.r * 0.22 - scrollPx * 0.46 - py * 0.4;
      const b = Math.pow(Math.max(0, Math.sin(t * f.blink * 0.52 + f.bphase)), 6);
      if (b < 0.05) continue;
      // Crisp 4-point diamond-dust micro-star (zero fuzzy neon orb)
      const arm = 2.0 + b * 2.6;
      c.fillStyle = `rgba(232,244,255,${(0.62 * b).toFixed(3)})`;
      c.beginPath();
      c.moveTo(x, y - arm);
      c.quadraticCurveTo(x, y, x + arm * 0.85, y);
      c.quadraticCurveTo(x, y, x, y + arm);
      c.quadraticCurveTo(x, y, x - arm * 0.85, y);
      c.closePath();
      c.fill();
      if (y < lakeTopY) {
        const ry = lakeTopY + (lakeTopY - y) * 0.82;
        c.fillStyle = `rgba(206,232,252,${(0.14 * b).toFixed(3)})`;
        c.beginPath();
        c.ellipse(x, ry, 2.2, 0.55, 0, 0, TAU);
        c.fill();
      }
    }
    c.restore();
  }

  /* Two-depth-plane gentle winter snowfall using pre-rendered soft snow sprites. */
  function advanceSceneSnow(dt) {
    if (dt <= 0) return;
    for (const fl of snow) {
      fl.x += (fl.vx + Math.sin(sceneTime * fl.swayFreq + fl.phase) * fl.swayAmp) * dt;
      fl.y += fl.vy * dt;
      if (fl.y > viewH + 14) {
        fl.y = -10 - (fl.phase % 1) * 18;
        fl.x = ((fl.x + viewW * 0.37) % viewW + viewW) % viewW;
      }
      if (fl.x < -20) fl.x += viewW + 36;
      else if (fl.x > viewW + 20) fl.x -= viewW + 36;
    }
  }

  function drawSceneSnow(c, px, scrollPx, pal, foreground) {
    const sprite = pal.day ? plates.snowDayLight : plates.snowNight;
    const softSprite = pal.day ? plates.snowDaySoft : plates.snowNight;
    if (!sprite) return;
    for (const fl of snow) {
      const isNear = fl.depth >= 0.68;
      if (isNear !== foreground) continue;
      const drawX = fl.x - px * (foreground ? 0.86 : 0.32 + fl.depth * 0.38);
      const drawY = fl.y - scrollPx * (foreground ? 0.74 : 0.30 + fl.depth * 0.36);
      if (drawY < -16 || drawY > viewH + 16) continue;
      const size = fl.r * 3.1;
      const shimmer = 0.74 + 0.26 * Math.sin(sceneTime * 1.1 + fl.phase);
      const useSoft = pal.day && fl.soft;
      c.globalAlpha = (foreground ? 0.78 : 0.46 + fl.depth * 0.38) * shimmer * (useSoft ? 0.68 : (pal.day ? 0.94 : 0.88));
      c.drawImage(useSoft ? softSprite : sprite, drawX - size * 0.5, drawY - size * 0.5, size, size);
    }
    c.globalAlpha = 1;
  }

  function drawWindLines(c, lakeTopY, reflH, pal) {
    c.fillStyle = pal.waterHighlight;
    const speedScale = pal.winter ? 0.42 : 1;
    const alphaScale = pal.winter ? 0.62 : 1;
    for (const w of scene.windLines) {
      const span = viewW * 1.5;
      const x = ((w.phase * span + sceneTime * w.speed * speedScale) % span) - viewW * 0.25;
      const y = lakeTopY + 6 + w.v * reflH * 0.8;
      c.globalAlpha = (pal.day ? 0.20 : 0.065) * alphaScale * w.alpha * (0.6 + 0.4 * Math.sin(sceneTime * 0.5 + w.phase * 6));
      drawWaterShimmer(c, x, y, w.len * viewW * (0.6 + w.v * 0.6), 0.9 + w.v * 1.3);
    }
    c.globalAlpha = 1;
  }

  /* Fallen birch leaves floating lazily on the mirror lake surface with tiny reflections. */
  function drawFloatingLeaves(c, lakeTopY, reflH, px, pal) {
    for (const wl of scene.waterLeaves) {
      const x = viewW * wl.u - px * 0.48 + Math.sin(sceneTime * wl.speed + wl.phase) * 4.5;
      const y = lakeTopY + 10 + wl.v * reflH * 0.72 + Math.cos(sceneTime * wl.speed * 0.8 + wl.phase) * 1.1;
      const rot = wl.ang + Math.sin(sceneTime * 0.7 + wl.phase) * 0.12;
      // Faint dark reflection beneath leaf
      c.save();
      c.translate(x, y + 2.2);
      c.rotate(rot);
      c.scale(1, 0.32);
      c.fillStyle = pal.leafDeep;
      c.globalAlpha = pal.day ? 0.24 : 0.34;
      traceBirchLeaf(c, wl.len, wl.len * 0.56);
      c.fill();
      c.restore();
      // Floating leaf itself (foreshortened in water perspective)
      c.save();
      c.translate(x, y);
      c.rotate(rot);
      c.scale(1, 0.38);
      c.fillStyle = pal[wl.tone];
      c.globalAlpha = pal.day ? 0.76 : 0.82;
      traceBirchLeaf(c, wl.len, wl.len * 0.56);
      c.fill();
      c.restore();
    }
    c.globalAlpha = 1;
  }

  /* ------------------------------------------------------------------ */
  /* Wildlife: nocturnal perched owl (Night) & periodic flock (Day)      */
  /* ------------------------------------------------------------------ */
  function drawNightOwl(c, dt, midX, midY, pal) {
    const owl = scene.owl;
    if (!owl) return;

    // 1. Calm blink state machine (natural 4-9s open intervals, occasional double-blink)
    if (dt > 0) {
      if (owl.blinkElapsed >= 0) {
        owl.blinkElapsed += dt;
        if (owl.blinkElapsed >= owl.blinkDur) {
          owl.blinkElapsed = -1;
          if (owl.doubleBlink) {
            owl.doubleBlink = false;
            owl.blinkTimer = 0.16;
          } else {
            owl.blinkTimer = 3.8 + owl.rng() * 5.2;
          }
        }
      } else {
        owl.blinkTimer -= dt;
        if (owl.blinkTimer <= 0) {
          owl.blinkElapsed = 0;
          owl.blinkDur = 0.24 + owl.rng() * 0.10;
          owl.doubleBlink = owl.rng() < 0.22;
        }
      }
      // 2. Rare, calm head glance toward visitor or moon
      owl.headTimer -= dt;
      if (owl.headTimer <= 0) {
        const r = owl.rng();
        owl.headTarget = r < 0.42 ? 0 : r < 0.72 ? -0.68 : 0.56;
        owl.headTimer = 5.5 + owl.rng() * 6.5;
      }
      owl.headPos += (owl.headTarget - owl.headPos) * (1 - Math.exp(-dt * 2.4));
    }

    let blinkClose = 0;
    if (owl.blinkElapsed >= 0) {
      const p = owl.blinkElapsed / owl.blinkDur;
      if (p < 0.36) blinkClose = p / 0.36;
      else if (p < 0.54) blinkClose = 1;
      else blinkClose = Math.max(0, 1 - (p - 0.54) / 0.46);
      blinkClose = blinkClose * blinkClose * (3 - 2 * blinkClose);
    }

    const S = owl.scale;
    const f = owl.facing; // +1: moon is to the right (lit side = +X)
    const ox = owl.x + midX;
    const oy = owl.y + midY;
    const breath = Math.sin(sceneTime * 1.45 + 0.7);

    c.save();
    c.translate(ox, oy);
    c.rotate(owl.slope * 0.45);

    // Subtle grounding shadow on the birch perch bough
    c.fillStyle = 'rgba(4, 10, 15, 0.55)';
    c.beginPath();
    c.ellipse(0, owl.branchW * 0.18, S * 0.42, Math.max(1.8, owl.branchW * 0.36), 0, 0, TAU);
    c.fill();

    // A. Tapered barred tail extending gracefully below the birch branch
    c.save();
    c.fillStyle = pal.owlDark;
    c.beginPath();
    c.moveTo(-f * S * 0.26, -S * 0.04);
    c.quadraticCurveTo(-f * S * 0.44, S * 0.32, -f * S * 0.34, S * 0.64);
    c.lineTo(-f * S * 0.21, S * 0.58);
    c.lineTo(-f * S * 0.13, S * 0.65);
    c.quadraticCurveTo(-f * S * 0.06, S * 0.34, -f * S * 0.02, S * 0.02);
    c.closePath();
    c.fill();
    c.clip();
    // Woodblock barred tail bands
    c.strokeStyle = pal.owlMid;
    c.globalAlpha = 0.52;
    c.lineWidth = Math.max(1, S * 0.055);
    for (const ty of [0.22, 0.37, 0.50]) {
      c.beginPath();
      c.moveTo(-f * S * 0.48, S * ty);
      c.lineTo(f * S * 0.02, S * (ty + 0.04));
      c.stroke();
    }
    c.restore();

    // B. Puffed nocturnal torso (subtle breathing scale)
    c.save();
    c.scale(1 + breath * 0.015, 1 - breath * 0.010);
    const traceBody = () => {
      c.beginPath();
      c.moveTo(-f * S * 0.26, -S * 0.02);
      c.bezierCurveTo(-f * S * 0.58, -S * 0.24, -f * S * 0.56, -S * 0.88, -f * S * 0.24, -S * 1.16);
      c.quadraticCurveTo(0, -S * 1.24, f * S * 0.26, -S * 1.14);
      c.bezierCurveTo(f * S * 0.56, -S * 0.88, f * S * 0.54, -S * 0.28, f * S * 0.24, -S * 0.02);
      c.quadraticCurveTo(0, S * 0.07, -f * S * 0.26, -S * 0.02);
      c.closePath();
    };
    traceBody();
    c.fillStyle = pal.owlDark;
    c.fill();

    c.save();
    traceBody();
    c.clip();
    // Mid-tone nocturnal flank
    c.fillStyle = pal.owlShade;
    c.beginPath();
    c.ellipse(f * S * 0.04, -S * 0.62, S * 0.48, S * 0.62, 0, 0, TAU);
    c.fill();
    // Moonlit owl breast oval
    c.fillStyle = pal.owlMid;
    c.beginPath();
    c.ellipse(f * S * 0.16, -S * 0.56, S * 0.36, S * 0.50, -f * 0.12, 0, TAU);
    c.fill();
    c.fillStyle = pal.owlBreast;
    c.beginPath();
    c.ellipse(f * S * 0.24, -S * 0.58, S * 0.27, S * 0.42, -f * 0.14, 0, TAU);
    c.fill();
    // Organic vertical-streaked woodblock owl breast plumage (natural Asio / Bubo pattern)
    c.strokeStyle = pal.owlDark;
    c.lineCap = 'round';
    c.globalAlpha = 0.56;
    const streaks = [
      [-0.02, -0.96, 0.14], [0.11, -0.98, 0.16], [0.24, -0.94, 0.14], [0.34, -0.88, 0.11],
      [-0.05, -0.76, 0.17], [0.07, -0.78, 0.19], [0.19, -0.76, 0.18], [0.32, -0.72, 0.15], [0.41, -0.66, 0.11],
      [-0.02, -0.54, 0.16], [0.10, -0.56, 0.18], [0.23, -0.54, 0.16], [0.35, -0.50, 0.12],
      [0.04, -0.34, 0.13], [0.16, -0.35, 0.14], [0.28, -0.33, 0.11],
      [0.10, -0.18, 0.09], [0.21, -0.19, 0.08],
    ];
    for (const [sx, sy, sh] of streaks) {
      const bx = f * S * sx;
      const by = S * sy;
      c.lineWidth = Math.max(0.75, S * 0.036);
      c.beginPath();
      c.moveTo(bx, by);
      c.quadraticCurveTo(bx + f * S * 0.015, by + S * sh * 0.55, bx - f * S * 0.01, by + S * sh);
      c.stroke();
      // Subtle transverse woodblock cross-bar tick on the upper shaft
      c.lineWidth = Math.max(0.55, S * 0.024);
      c.beginPath();
      c.moveTo(bx - S * 0.032, by + S * sh * 0.38);
      c.lineTo(bx + S * 0.032, by + S * sh * 0.42);
      c.stroke();
    }
    // Crisp warm moonlight rim kissing the moon-facing chest silhouette
    c.strokeStyle = pal.owlRim;
    c.globalAlpha = 0.82;
    c.lineWidth = Math.max(1.1, S * 0.065);
    c.beginPath();
    c.moveTo(f * S * 0.26, -S * 1.12);
    c.bezierCurveTo(f * S * 0.54, -S * 0.86, f * S * 0.52, -S * 0.30, f * S * 0.24, -S * 0.04);
    c.stroke();
    c.restore();

    // C. Folded scalloped wing draped over the shadow flank
    const traceWing = () => {
      c.beginPath();
      c.moveTo(-f * S * 0.20, -S * 1.04);
      c.bezierCurveTo(-f * S * 0.62, -S * 0.84, -f * S * 0.62, -S * 0.22, -f * S * 0.34, S * 0.14);
      c.quadraticCurveTo(-f * S * 0.12, -S * 0.06, -f * S * 0.04, -S * 0.48);
      c.bezierCurveTo(0, -S * 0.78, -f * S * 0.08, -S * 0.98, -f * S * 0.20, -S * 1.04);
      c.closePath();
    };
    traceWing();
    c.fillStyle = pal.owlShade;
    c.fill();
    c.save();
    traceWing();
    c.clip();
    // Layered wing covert & primary feather tiers
    for (const [wy, col, a] of [[-0.78, pal.owlMid, 0.72], [-0.52, pal.owlDark, 0.85], [-0.26, pal.owlMid, 0.58]]) {
      c.strokeStyle = col;
      c.globalAlpha = a;
      c.lineWidth = Math.max(0.9, S * 0.05);
      c.beginPath();
      c.moveTo(-f * S * 0.62, S * (wy + 0.08));
      c.quadraticCurveTo(-f * S * 0.34, S * (wy + 0.16), -f * S * 0.02, S * wy);
      c.stroke();
    }
    // Delicate moonlit feather edge scallops along the wing margin
    c.strokeStyle = pal.owlRim;
    c.globalAlpha = 0.48;
    c.lineWidth = Math.max(0.7, S * 0.036);
    c.beginPath();
    c.moveTo(-f * S * 0.08, -S * 0.92);
    c.bezierCurveTo(-f * S * 0.02, -S * 0.64, -f * S * 0.10, -S * 0.24, -f * S * 0.30, S * 0.06);
    c.stroke();
    c.restore();
    c.restore(); // end breathing scale

    // D. Feathered tarsus tufts & gripping talons curled over the birch bough
    c.fillStyle = pal.owlMid;
    c.beginPath();
    c.ellipse(-f * S * 0.10, -S * 0.02, S * 0.10, S * 0.06, 0, 0, TAU);
    c.ellipse(f * S * 0.17, -S * 0.02, S * 0.10, S * 0.06, 0, 0, TAU);
    c.fill();
    c.strokeStyle = pal.owlDark;
    c.lineCap = 'round';
    c.lineWidth = Math.max(1.0, S * 0.052);
    for (const footX of [-f * S * 0.10, f * S * 0.17]) {
      for (const toeOff of [-0.055, 0, 0.055]) {
        c.beginPath();
        c.moveTo(footX + toeOff * S, -S * 0.02);
        c.quadraticCurveTo(footX + (toeOff * 1.15 + f * 0.02) * S, S * 0.08, footX + toeOff * 0.9 * S, S * 0.13);
        c.stroke();
      }
    }

    // E. Articulated nocturnal head (ear tufts, twin-lobed facial disc, glowing amber eyes)
    const turn = owl.headPos; // [-0.68 .. +0.56]
    const headShiftX = turn * S * 0.14;
    const headTilt = turn * 0.095;
    c.save();
    c.translate(f * S * 0.04, -S * 1.24 - breath * S * 0.012);
    c.rotate(headTilt);

    // Cranium + classic swept plumicorn ear tufts
    const traceHead = () => {
      c.beginPath();
      c.moveTo(-S * 0.42, S * 0.08);
      c.bezierCurveTo(-S * 0.48, -S * 0.14, -S * 0.44, -S * 0.36, -S * 0.32, -S * 0.46);
      // Left ear tuft
      c.lineTo(-S * (0.44 - turn * 0.06), -S * 0.68);
      c.quadraticCurveTo(-S * 0.24, -S * 0.56, -S * 0.16, -S * 0.48);
      // Crown dome
      c.quadraticCurveTo(0, -S * 0.56, S * 0.16, -S * 0.48);
      // Right ear tuft
      c.quadraticCurveTo(S * 0.24, -S * 0.56, S * (0.44 + turn * 0.06), -S * 0.68);
      c.lineTo(S * 0.32, -S * 0.46);
      c.bezierCurveTo(S * 0.44, -S * 0.36, S * 0.48, -S * 0.14, S * 0.42, S * 0.08);
      c.quadraticCurveTo(0, S * 0.26, -S * 0.42, S * 0.08);
      c.closePath();
    };
    traceHead();
    c.fillStyle = pal.owlDark;
    c.fill();

    c.save();
    traceHead();
    c.clip();
    c.fillStyle = pal.owlShade;
    c.beginPath();
    c.ellipse(f * S * 0.08, -S * 0.16, S * 0.44, S * 0.40, 0, 0, TAU);
    c.fill();
    // Moonlit highlight on right crown & ear tuft
    c.strokeStyle = pal.owlRim;
    c.globalAlpha = 0.78;
    c.lineWidth = Math.max(1.0, S * 0.055);
    c.beginPath();
    c.moveTo(f * S * 0.14, -S * 0.50);
    c.lineTo(f * S * (0.42 + turn * 0.05 * f), -S * 0.66);
    c.moveTo(f * S * 0.34, -S * 0.44);
    c.bezierCurveTo(f * S * 0.46, -S * 0.30, f * S * 0.46, -S * 0.08, f * S * 0.38, S * 0.08);
    c.stroke();
    c.restore();

    // Twin-lobed owl facial disc (soft, atmospheric woodblock planes, not stark goggles)
    const fx = headShiftX;
    const fy = -S * 0.15;
    const lx = fx - S * 0.155;
    const rx = fx + S * 0.155;
    c.globalAlpha = 0.72;
    c.fillStyle = f > 0 ? pal.owlMid : pal.owlDisc;
    c.beginPath();
    c.ellipse(lx, fy, S * 0.175, S * 0.165, 0.14, 0, TAU);
    c.fill();
    c.fillStyle = f > 0 ? pal.owlDisc : pal.owlMid;
    c.beginPath();
    c.ellipse(rx, fy, S * 0.175, S * 0.165, -0.14, 0, TAU);
    c.fill();
    c.globalAlpha = 1;
    // Soft dark facial ruff rim framing the twin discs
    c.strokeStyle = pal.owlDark;
    c.lineWidth = Math.max(0.8, S * 0.042);
    c.beginPath();
    c.arc(lx, fy, S * 0.175, Math.PI * 0.4, Math.PI * 1.6);
    c.stroke();
    c.beginPath();
    c.arc(rx, fy, S * 0.175, -Math.PI * 0.6, Math.PI * 0.6);
    c.stroke();

    // Deep-set noble amber-gold owl eyes (hooded upper lid, natural slow blink)
    const eyeR = S * 0.068;
    const eyeY = fy - S * 0.01;
    for (const ex of [lx + S * 0.015, rx - S * 0.015]) {
      c.fillStyle = pal.owlDark;
      c.beginPath();
      c.arc(ex, eyeY, eyeR * 1.24, 0, TAU);
      c.fill();

      if (blinkClose < 0.92) {
        const open = 1 - blinkClose;
        const halo = c.createRadialGradient(ex, eyeY, eyeR * 0.3, ex, eyeY, eyeR * 2.5);
        halo.addColorStop(0, pal.winter
          ? `rgba(212, 180, 106, ${0.18 * open})`
          : `rgba(223, 160, 70, ${0.22 * open})`);
        halo.addColorStop(1, pal.winter ? 'rgba(212, 180, 106, 0)' : 'rgba(223, 160, 70, 0)');
        c.fillStyle = halo;
        c.beginPath();
        c.arc(ex, eyeY, eyeR * 2.5, 0, TAU);
        c.fill();

        // Hooded almond raptor aperture (subtle serious upper brow cut)
        c.save();
        c.beginPath();
        c.ellipse(ex, eyeY + eyeR * 0.08, eyeR, Math.max(0.35, eyeR * 0.86 * open), 0, 0, TAU);
        c.clip();
        c.fillStyle = pal.owlEye;
        c.beginPath();
        c.arc(ex, eyeY, eyeR, 0, TAU);
        c.fill();
        c.fillStyle = pal.owlEyeHi;
        c.globalAlpha = 0.5;
        c.beginPath();
        c.arc(ex + f * eyeR * 0.18, eyeY - eyeR * 0.12, eyeR * 0.56, 0, TAU);
        c.fill();
        c.globalAlpha = 1;
        c.fillStyle = '#060c11';
        c.beginPath();
        c.arc(ex + turn * eyeR * 0.16, eyeY + eyeR * 0.04, eyeR * 0.54, 0, TAU);
        c.fill();
        c.fillStyle = '#fff9e8';
        c.beginPath();
        c.arc(ex + f * eyeR * 0.28, eyeY - eyeR * 0.24, Math.max(0.45, eyeR * 0.22), 0, TAU);
        c.fill();
        c.restore();
      } else {
        c.strokeStyle = pal.owlDark;
        c.lineWidth = Math.max(0.85, S * 0.040);
        c.beginPath();
        c.moveTo(ex - eyeR * 0.9, eyeY + eyeR * 0.08);
        c.quadraticCurveTo(ex, eyeY + eyeR * 0.44, ex + eyeR * 0.9, eyeY + eyeR * 0.08);
        c.stroke();
      }
    }

    // Serious straight-angled raptor brow ridge (distinctive noble Bubo gaze)
    c.strokeStyle = pal.owlDark;
    c.lineCap = 'round';
    c.lineWidth = Math.max(1.05, S * 0.062);
    c.beginPath();
    c.moveTo(lx - S * 0.13, eyeY - S * 0.10);
    c.lineTo(fx, eyeY - S * 0.01);
    c.lineTo(rx + S * 0.13, eyeY - S * 0.10);
    c.stroke();
    c.strokeStyle = pal.owlRim;
    c.globalAlpha = 0.58;
    c.lineWidth = Math.max(0.6, S * 0.028);
    c.beginPath();
    c.moveTo(fx, eyeY - S * 0.035);
    c.lineTo(fx + f * S * 0.26, eyeY - S * 0.13);
    c.stroke();
    c.globalAlpha = 1;

    // Small curved horn beak tucked cleanly beneath the V-brow
    c.fillStyle = pal.owlBeak;
    c.beginPath();
    c.moveTo(fx - S * 0.048, fy + S * 0.01);
    c.lineTo(fx + S * 0.048, fy + S * 0.01);
    c.lineTo(fx + f * S * 0.012, fy + S * 0.14);
    c.closePath();
    c.fill();
    c.fillStyle = pal.owlRim;
    c.globalAlpha = 0.6;
    c.beginPath();
    c.moveTo(fx + f * S * 0.01, fy + S * 0.02);
    c.lineTo(fx + f * S * 0.038, fy + S * 0.02);
    c.lineTo(fx + f * S * 0.012, fy + S * 0.10);
    c.closePath();
    c.fill();

    c.restore(); // end head
    c.restore(); // end owl
    c.globalAlpha = 1;
  }

  /*
   * Shin-hanga / Nordic woodblock Winter Night red fox resting calmly on the moonlit snowy
   * peninsula (replaces the nocturnal owl strictly in Winter Night). Muted russet-umber coat
   * provides a restrained Hasui warm counterpoint; subtle breathing, slow blink, occasional
   * ear twitch, calm glance, and tiny rising puffs of warm winter breath vapor.
   */
  function drawWinterFox(c, dt, nearX, nearY, pal) {
    const fox = scene.fox;
    if (!fox || !pal.foxMid) return;

    if (dt > 0) {
      // 1. Calm natural blink
      if (fox.blinkElapsed >= 0) {
        fox.blinkElapsed += dt;
        if (fox.blinkElapsed >= fox.blinkDur) {
          fox.blinkElapsed = -1;
          fox.blinkTimer = 4.2 + fox.rng() * 5.0;
        }
      } else {
        fox.blinkTimer -= dt;
        if (fox.blinkTimer <= 0) {
          fox.blinkElapsed = 0;
          fox.blinkDur = 0.22 + fox.rng() * 0.08;
        }
      }
      // 2. Quick alert single-ear twitch every ~6-11s
      if (fox.earElapsed >= 0) {
        fox.earElapsed += dt;
        if (fox.earElapsed >= 0.42) {
          fox.earElapsed = -1;
          fox.earTimer = 5.8 + fox.rng() * 5.6;
        }
      } else {
        fox.earTimer -= dt;
        if (fox.earTimer <= 0) fox.earElapsed = 0;
      }
      // 3. Rare serene head tilt toward drifting snow / moonlit lake
      fox.headTimer -= dt;
      if (fox.headTimer <= 0) {
        const r = fox.rng();
        fox.headTarget = r < 0.48 ? 0 : r < 0.78 ? -0.55 : 0.42;
        fox.headTimer = 5.5 + fox.rng() * 6.5;
      }
      fox.headPos += (fox.headTarget - fox.headPos) * (1 - Math.exp(-dt * 2.2));

      // 4. Whisper-soft winter breath vapor rising from the nose every ~4.6-6.8s
      fox.breathTimer -= dt;
      if (fox.breathTimer <= 0) {
        fox.breathTimer = 4.6 + fox.rng() * 2.2;
        for (let i = 0; i < 3; i++) {
          fox.puffs.push({
            age: -i * 0.16,
            life: 2.3 + fox.rng() * 0.6,
            ox: i * 1.4,
            oy: -i * 0.6,
            vx: -7.5 - fox.rng() * 4.5,
            vy: -7.0 - fox.rng() * 4.0,
            r0: 1.6 + fox.rng() * 0.9,
            r1: 6.5 + fox.rng() * 3.0,
            phase: fox.rng() * TAU,
          });
        }
      }
      for (let i = fox.puffs.length - 1; i >= 0; i--) {
        fox.puffs[i].age += dt;
        if (fox.puffs[i].age >= fox.puffs[i].life) fox.puffs.splice(i, 1);
      }
    }

    let blinkClose = 0;
    if (fox.blinkElapsed >= 0) {
      const p = fox.blinkElapsed / fox.blinkDur;
      blinkClose = p < 0.4 ? p / 0.4 : p < 0.56 ? 1 : Math.max(0, 1 - (p - 0.56) / 0.44);
      blinkClose = blinkClose * blinkClose * (3 - 2 * blinkClose);
    }
    const earTwitch = fox.earElapsed >= 0 ? Math.sin((fox.earElapsed / 0.42) * Math.PI) * 0.24 : 0;

    const S = fox.scale;
    const f = fox.facing; // -1: faces left toward the open moonlit lake (+X local = forward/left)
    const fx = fox.x + nearX;
    const fy = fox.y + nearY;
    const breath = Math.sin(sceneTime * 1.32 + 0.4);
    const tailWave = Math.sin(sceneTime * 0.78 + 1.1) * 0.018;

    c.save();
    c.translate(fx, fy);
    c.scale(f, 1);

    // 1. Pressed-snow ambient shadow grounding haunches, paws & curled tail
    c.fillStyle = 'rgba(5, 10, 19, 0.52)';
    c.beginPath();
    c.ellipse(-S * 0.10, S * 0.03, S * 0.84, S * 0.13, 0, 0, TAU);
    c.fill();

    // 2. Slender seated fox torso: graceful arching spine, tucked haunch & narrow neck
    c.save();
    c.scale(1 + breath * 0.010, 1 - breath * 0.008);

    const traceBody = () => {
      c.beginPath();
      c.moveTo(-S * 0.56, S * 0.01);
      c.bezierCurveTo(-S * 0.66, -S * 0.24, -S * 0.50, -S * 0.66, -S * 0.16, -S * 0.96);
      c.quadraticCurveTo(S * 0.04, -S * 1.16, S * 0.22, -S * 1.12);
      c.bezierCurveTo(S * 0.36, -S * 0.96, S * 0.42, -S * 0.58, S * 0.36, -S * 0.02);
      c.quadraticCurveTo(S * 0.10, S * 0.07, -S * 0.56, S * 0.01);
      c.closePath();
    };
    traceBody();
    c.fillStyle = pal.foxDark;
    c.fill();

    c.save();
    traceBody();
    c.clip();
    // Deep nocturnal chestnut flank shadow
    c.fillStyle = pal.foxShade;
    c.beginPath();
    c.ellipse(-S * 0.08, -S * 0.50, S * 0.56, S * 0.58, -0.22, 0, TAU);
    c.fill();
    // Muted moonlit russet-chestnut shoulder & upper back plane
    c.fillStyle = pal.foxMid;
    c.beginPath();
    c.ellipse(S * 0.08, -S * 0.68, S * 0.44, S * 0.50, -0.24, 0, TAU);
    c.fill();
    c.fillStyle = pal.foxLight;
    c.beginPath();
    c.ellipse(S * 0.20, -S * 0.84, S * 0.24, S * 0.32, -0.20, 0, TAU);
    c.fill();

    // Soft layered moonlit silver-cream chest ruff
    c.fillStyle = pal.foxCreamShade;
    c.beginPath();
    c.moveTo(S * 0.12, -S * 1.06);
    c.bezierCurveTo(S * 0.38, -S * 0.94, S * 0.44, -S * 0.60, S * 0.30, -S * 0.36);
    c.quadraticCurveTo(S * 0.14, -S * 0.46, S * 0.08, -S * 0.74);
    c.closePath();
    c.fill();
    c.fillStyle = pal.foxCream;
    c.beginPath();
    c.moveTo(S * 0.17, -S * 1.05);
    c.bezierCurveTo(S * 0.38, -S * 0.92, S * 0.42, -S * 0.64, S * 0.30, -S * 0.42);
    c.quadraticCurveTo(S * 0.20, -S * 0.52, S * 0.16, -S * 0.78);
    c.closePath();
    c.fill();

    // Subtle woodblock fur-grain strokes along the curved haunch
    c.strokeStyle = pal.foxDark;
    c.globalAlpha = 0.44;
    c.lineWidth = Math.max(0.65, S * 0.032);
    c.lineCap = 'round';
    for (const [hx, hy, len] of [[-0.32, -0.54, 0.20], [-0.22, -0.72, 0.18], [-0.38, -0.30, 0.20], [-0.12, -0.44, 0.16]]) {
      c.beginPath();
      c.moveTo(S * hx, S * hy);
      c.quadraticCurveTo(S * (hx - 0.05), S * (hy + len * 0.55), S * (hx - 0.01), S * (hy + len));
      c.stroke();
    }

    // Crisp silver-pearl moonlight rim kissing the forward chest & arched spine
    c.strokeStyle = pal.foxRim;
    c.globalAlpha = 0.68;
    c.lineWidth = Math.max(0.9, S * 0.048);
    c.beginPath();
    c.moveTo(-S * 0.40, -S * 0.74);
    c.quadraticCurveTo(-S * 0.10, -S * 1.08, S * 0.20, -S * 1.10);
    c.bezierCurveTo(S * 0.36, -S * 0.94, S * 0.42, -S * 0.58, S * 0.36, -S * 0.12);
    c.stroke();
    c.restore();

    // 3. Slender tucked front forelegs & dark charcoal fox stockings/paws
    for (const [lx, shade] of [[0.14, pal.foxShade], [0.27, pal.foxMid]]) {
      c.fillStyle = shade;
      c.beginPath();
      c.moveTo(S * (lx - 0.05), -S * 0.56);
      c.lineTo(S * (lx + 0.06), -S * 0.56);
      c.lineTo(S * (lx + 0.07), -S * 0.24);
      c.lineTo(S * (lx - 0.03), -S * 0.24);
      c.closePath();
      c.fill();
      c.fillStyle = pal.foxInk;
      c.beginPath();
      c.moveTo(S * (lx - 0.03), -S * 0.26);
      c.lineTo(S * (lx + 0.07), -S * 0.26);
      c.lineTo(S * (lx + 0.10), S * 0.02);
      c.quadraticCurveTo(S * (lx + 0.16), S * 0.05, S * (lx + 0.06), S * 0.06);
      c.lineTo(S * (lx - 0.02), S * 0.04);
      c.closePath();
      c.fill();
    }
    c.restore(); // end breathing scale

    // 4. Lush, flowing plume tail curving gracefully behind the haunch & forward over the snow
    c.save();
    c.rotate(tailWave);
    const traceTail = () => {
      c.beginPath();
      c.moveTo(-S * 0.46, -S * 0.08);
      c.bezierCurveTo(-S * 0.88, -S * 0.32, -S * 1.08, -S * 0.02, -S * 0.72, S * 0.12);
      c.bezierCurveTo(-S * 0.34, S * 0.22, S * 0.04, S * 0.16, S * 0.28, S * 0.03);
      c.quadraticCurveTo(S * 0.08, -S * 0.10, -S * 0.28, -S * 0.06);
      c.quadraticCurveTo(-S * 0.44, -S * 0.06, -S * 0.46, -S * 0.08);
      c.closePath();
    };
    traceTail();
    c.fillStyle = pal.foxDark;
    c.fill();
    c.save();
    traceTail();
    c.clip();
    c.fillStyle = pal.foxShade;
    c.beginPath();
    c.ellipse(-S * 0.52, -S * 0.02, S * 0.56, S * 0.18, -0.08, 0, TAU);
    c.fill();
    c.fillStyle = pal.foxMid;
    c.beginPath();
    c.ellipse(-S * 0.40, -S * 0.07, S * 0.46, S * 0.12, -0.04, 0, TAU);
    c.fill();
    // Feathered moonlit silver-cream brush tip
    c.fillStyle = pal.foxCreamShade;
    c.beginPath();
    c.ellipse(S * 0.10, S * 0.05, S * 0.24, S * 0.12, -0.14, 0, TAU);
    c.fill();
    c.fillStyle = pal.foxCream;
    c.beginPath();
    c.ellipse(S * 0.14, S * 0.01, S * 0.20, S * 0.08, -0.12, 0, TAU);
    c.fill();
    // Delicate moonlit rim along the upper plume curve
    c.strokeStyle = pal.foxRim;
    c.globalAlpha = 0.58;
    c.lineWidth = Math.max(0.8, S * 0.042);
    c.beginPath();
    c.moveTo(-S * 0.88, -S * 0.14);
    c.quadraticCurveTo(-S * 0.44, -S * 0.16, S * 0.24, S * 0.01);
    c.stroke();
    c.restore();
    c.restore();

    // 5. Articulated fox head, graceful muzzle, wide-based natural triangular ears & calm eye
    const headTilt = fox.headPos * 0.10;
    const headPivotX = S * 0.14;
    const headPivotY = -S * 1.14 - breath * S * 0.010;
    c.save();
    c.translate(headPivotX, headPivotY);
    c.rotate(headTilt);

    // Far pointed ear (natural broader base tucked cleanly behind forehead)
    c.fillStyle = pal.foxShade;
    c.beginPath();
    c.moveTo(S * 0.00, -S * 0.18);
    c.quadraticCurveTo(S * 0.06, -S * 0.46, S * 0.14, -S * 0.50);
    c.quadraticCurveTo(S * 0.22, -S * 0.36, S * 0.22, -S * 0.16);
    c.closePath();
    c.fill();
    c.fillStyle = pal.foxInk;
    c.beginPath();
    c.moveTo(S * 0.06, -S * 0.34);
    c.quadraticCurveTo(S * 0.10, -S * 0.48, S * 0.14, -S * 0.50);
    c.quadraticCurveTo(S * 0.19, -S * 0.42, S * 0.19, -S * 0.32);
    c.closePath();
    c.fill();

    // Sculpted fox cranium & graceful tapered muzzle
    const traceFoxHead = () => {
      c.beginPath();
      c.moveTo(-S * 0.22, S * 0.06);
      c.bezierCurveTo(-S * 0.26, -S * 0.18, -S * 0.10, -S * 0.32, S * 0.14, -S * 0.28);
      c.quadraticCurveTo(S * 0.30, -S * 0.24, S * 0.44, -S * 0.12);
      c.lineTo(S * 0.62, -S * 0.04); // sleek snout tip
      c.quadraticCurveTo(S * 0.50, S * 0.06, S * 0.26, S * 0.10);
      c.quadraticCurveTo(-S * 0.02, S * 0.16, -S * 0.22, S * 0.06);
      c.closePath();
    };
    traceFoxHead();
    c.fillStyle = pal.foxMid;
    c.fill();

    c.save();
    traceFoxHead();
    c.clip();
    c.fillStyle = pal.foxLight;
    c.beginPath();
    c.ellipse(S * 0.22, -S * 0.14, S * 0.32, S * 0.16, 0.18, 0, TAU);
    c.fill();
    c.fillStyle = pal.foxCream;
    c.beginPath();
    c.moveTo(-S * 0.14, S * 0.12);
    c.quadraticCurveTo(S * 0.14, -S * 0.01, S * 0.60, -S * 0.01);
    c.lineTo(S * 0.60, S * 0.16);
    c.lineTo(-S * 0.18, S * 0.16);
    c.closePath();
    c.fill();
    c.strokeStyle = pal.foxRim;
    c.globalAlpha = 0.72;
    c.lineWidth = Math.max(0.8, S * 0.042);
    c.beginPath();
    c.moveTo(-S * 0.08, -S * 0.26);
    c.quadraticCurveTo(S * 0.22, -S * 0.26, S * 0.58, -S * 0.05);
    c.stroke();
    c.restore();

    // Near natural broad-based triangular fox ear (softly rounded dark tip + pale inner tuft)
    c.save();
    c.translate(-S * 0.06, -S * 0.19);
    c.rotate(-earTwitch);
    c.fillStyle = pal.foxMid;
    c.beginPath();
    c.moveTo(-S * 0.13, S * 0.04);
    c.quadraticCurveTo(-S * 0.15, -S * 0.24, -S * 0.07, -S * 0.38);
    c.quadraticCurveTo(S * 0.06, -S * 0.24, S * 0.14, S * 0.00);
    c.closePath();
    c.fill();
    c.fillStyle = pal.foxInk;
    c.beginPath();
    c.moveTo(-S * 0.12, -S * 0.18);
    c.quadraticCurveTo(-S * 0.12, -S * 0.32, -S * 0.07, -S * 0.38);
    c.quadraticCurveTo(S * 0.00, -S * 0.30, S * 0.04, -S * 0.18);
    c.closePath();
    c.fill();
    c.fillStyle = pal.foxCream;
    c.globalAlpha = 0.68;
    c.beginPath();
    c.moveTo(-S * 0.04, S * 0.00);
    c.quadraticCurveTo(-S * 0.05, -S * 0.16, -S * 0.03, -S * 0.22);
    c.quadraticCurveTo(S * 0.04, -S * 0.14, S * 0.08, -S * 0.02);
    c.closePath();
    c.fill();
    c.strokeStyle = pal.foxRim;
    c.globalAlpha = 0.64;
    c.lineWidth = Math.max(0.65, S * 0.030);
    c.beginPath();
    c.moveTo(-S * 0.06, -S * 0.36);
    c.quadraticCurveTo(S * 0.05, -S * 0.22, S * 0.13, -S * 0.01);
    c.stroke();
    c.restore();

    // Charcoal nose tip
    c.fillStyle = pal.foxInk;
    c.beginPath();
    c.arc(S * 0.62, -S * 0.055, Math.max(1.0, S * 0.046), 0, TAU);
    c.fill();

    // Calm dark wildlife eye (slow natural blink + pinpoint pearl moon catchlight, zero neon glow)
    const eyeX = S * 0.25;
    const eyeY = -S * 0.135;
    if (blinkClose < 0.85) {
      const open = 1 - blinkClose;
      c.fillStyle = pal.foxInk;
      c.beginPath();
      c.ellipse(eyeX, eyeY, Math.max(1.0, S * 0.052), Math.max(0.45, S * 0.038 * open), -0.14, 0, TAU);
      c.fill();
      c.fillStyle = '#f2f7fc';
      c.globalAlpha = 0.82 * open;
      c.beginPath();
      c.arc(eyeX + S * 0.015, eyeY - S * 0.012, Math.max(0.45, S * 0.016), 0, TAU);
      c.fill();
    } else {
      c.strokeStyle = pal.foxInk;
      c.lineWidth = Math.max(0.75, S * 0.036);
      c.beginPath();
      c.moveTo(eyeX - S * 0.05, eyeY);
      c.quadraticCurveTo(eyeX, eyeY + S * 0.025, eyeX + S * 0.05, eyeY);
      c.stroke();
    }
    c.restore(); // end head
    c.restore(); // end fox frame

    // 6. Whisper-soft rising warm breath vapor in the freezing winter night air
    if (fox.puffs.length) {
      const cosT = Math.cos(headTilt);
      const sinT = Math.sin(headTilt);
      const noseLocalX = headPivotX + S * 0.64 * cosT - (-S * 0.05) * sinT;
      const noseLocalY = headPivotY + S * 0.64 * sinT + (-S * 0.05) * cosT;
      const noseX = fx + f * noseLocalX;
      const noseY = fy + noseLocalY;
      c.save();
      for (const p of fox.puffs) {
        if (p.age <= 0) continue;
        const u = clamp(p.age / p.life, 0, 1);
        const fadeIn = clamp(u / 0.18, 0, 1);
        const fadeOut = (1 - u) * (1 - u);
        const a = 0.28 * fadeIn * fadeOut;
        if (a < 0.008) continue;
        const px = noseX + p.ox + p.vx * p.age + Math.sin(sceneTime * 1.4 + p.phase) * 2.4 * u;
        const py = noseY + p.oy + p.vy * p.age;
        const r = p.r0 + (p.r1 * 1.15 - p.r0) * Math.sqrt(u);
        const grd = c.createRadialGradient(px, py, 0, px, py, r);
        grd.addColorStop(0, `rgba(228, 240, 252, ${a.toFixed(3)})`);
        grd.addColorStop(0.55, `rgba(196, 218, 238, ${(a * 0.45).toFixed(3)})`);
        grd.addColorStop(1, 'rgba(184, 210, 234, 0)');
        c.fillStyle = grd;
        c.beginPath();
        c.arc(px, py, r, 0, TAU);
        c.fill();
      }
      c.restore();
    }
    c.globalAlpha = 1;
  }

  /* Spawn a naturalistic distant Day bird skein (loose undulating V / river formation). */
  function spawnDayFlock(rng, isMobile, initialEntry = false) {
    const dir = initialEntry ? 1 : (rng() < 0.56 ? 1 : -1);
    const count = isMobile ? (5 + Math.floor(rng() * 4)) : (9 + Math.floor(rng() * 5));
    const speed = viewW * (0.046 + rng() * 0.016);
    const baseY = viewH * (0.455 + (rng() - 0.5) * 0.045);
    const vy = (rng() - 0.55) * 4.5;
    const birds = [];
    for (let i = 0; i < count; i++) {
      // Sweeping asymmetric skein + 1-2 gentle trailing stragglers
      const isStraggler = i >= count - 2 && count > 7;
      const rank = i === 0 ? 0 : (isStraggler ? (count * 0.58 + (i - (count - 2)) * 1.4) : (0.5 + Math.floor((i + 1) / 2) * 0.85 + rng() * 0.55));
      const wingArm = i === 0 ? 0 : ((i % 2 === 1 ? -1 : 1) * (0.65 + rng() * 0.72));
      const depth = clamp(0.28 + rng() * 0.72, 0.22, 1.0);
      birds.push({
        ox: -dir * rank * (isMobile ? 22 : 34) + (rng() - 0.5) * 18,
        oy: wingArm * rank * (isMobile ? 6.5 : 9.5) + (rng() - 0.5) * 14,
        scale: (0.86 + depth * 0.48) * (isMobile ? 0.86 : 1.0),
        depth,
        flapFreq: 2.1 + rng() * 0.85,
        flapPhase: rng() * TAU,
        glideCycle: 4.8 + rng() * 3.2,
        glidePhase: rng() * TAU,
        glideRatio: 0.30 + rng() * 0.16,
        driftPhase: rng() * TAU,
      });
    }
    return {
      active: true,
      cooldown: 0,
      age: 0,
      dir,
      x: initialEntry ? viewW * 0.56 : (dir > 0 ? -viewW * 0.08 : viewW * 1.10),
      y: baseY,
      vx: dir * speed,
      vy,
      birds,
    };
  }

  /*
   * Shin-hanga / woodblock distant migratory bird silhouette: sleek slender body paired
   * with wide cambered two-joint wings (graceful gull-arch glide + deep fluid wingbeats,
   * never collapsing into a flat horizontal dash).
   */
  function drawWoodblockBird(c, x, y, dir, scale, flapT, glideBlend, color, alpha) {
    const s = scale * clamp(viewW / 1440, 0.86, 1.25);
    const beat = Math.sin(flapT) * (1 - glideBlend);
    const lag = Math.sin(flapT - 0.62) * (1 - glideBlend);
    const liftY = -Math.cos(flapT) * 1.6 * s * (1 - glideBlend);

    // Draw one curved cambered wing (inner arm to wrist + graceful swept outer primaries)
    const drawWing = (spanX, liftScale, yBias, wAlpha) => {
      // Wrist stays gracefully arched upward during glide (y = -3.8s), sweeps wide [-7.2s .. +5.4s] when flapping
      const wristX = spanX * 0.46 * s;
      const wristY = (-3.6 * glideBlend - beat * 6.8 * liftScale + yBias) * s;
      // Outer primaries flex smoothly with phase lag for liquid bird-flight silhouette
      const tipX = spanX * 1.15 * s;
      const tipY = (-1.1 * glideBlend - (beat * 3.8 + lag * 7.4) * liftScale + yBias) * s;
      // Trailing camber edge
      const trailX = spanX * 0.36 * s;
      const trailY = wristY + 1.55 * s;

      c.globalAlpha = alpha * wAlpha;
      c.beginPath();
      c.moveTo(1.6 * s, -0.3 * s);
      c.quadraticCurveTo(wristX * 0.55, wristY - 0.9 * s, wristX, wristY);
      c.quadraticCurveTo((wristX + tipX) * 0.56, (wristY + tipY) * 0.5 - 0.45 * s, tipX, tipY);
      c.quadraticCurveTo((wristX + tipX) * 0.50, (wristY + tipY) * 0.5 + 1.1 * s, trailX, trailY);
      c.quadraticCurveTo(0.2 * s, 0.65 * s, -1.8 * s, 0.35 * s);
      c.closePath();
      c.fill();
    };

    c.save();
    c.translate(x, y + liftY);
    c.scale(dir, 1);
    c.fillStyle = color;

    // 1. Far wing (angled slightly forward & higher in crisp 3/4 distant perspective)
    c.save();
    c.translate(0.9 * s, -0.4 * s);
    drawWing(5.4, 0.84, -0.9, 0.78);
    c.restore();

    // 2. Sleek slender avian body, outstretched neck & subtly forked tail
    c.globalAlpha = alpha;
    c.beginPath();
    c.moveTo(5.2 * s, -0.35 * s);  // delicate bill tip
    c.quadraticCurveTo(3.2 * s, -0.95 * s, 1.4 * s, -0.68 * s); // head & neck
    c.quadraticCurveTo(-1.0 * s, -0.92 * s, -3.4 * s, -0.15 * s); // back
    c.lineTo(-5.6 * s, -0.75 * s); // upper forked tail feather
    c.lineTo(-4.7 * s, 0.05 * s);  // tail notch
    c.lineTo(-5.4 * s, 0.58 * s);  // lower tail feather
    c.quadraticCurveTo(-2.0 * s, 0.92 * s, 1.3 * s, 0.52 * s); // slender belly
    c.quadraticCurveTo(3.2 * s, 0.25 * s, 5.2 * s, -0.35 * s);
    c.closePath();
    c.fill();

    // 3. Near wing (sweeping gracefully backward with wide arched gull/crane span)
    drawWing(-8.8, 1.0, -0.2, 1.0);

    c.restore();
  }

  function updateAndDrawDayFlock(c, dt, px, py, scrollPx, pal, isMobile) {
    if (!scene.flockRng) scene.flockRng = mulberry32(visitSeed ^ 0xB18D);
    if (!scene.flock) scene.flock = spawnDayFlock(scene.flockRng, isMobile, true);
    const fl = scene.flock;

    if (!fl.active) {
      fl.cooldown -= dt;
      if (fl.cooldown <= 0) {
        scene.flock = spawnDayFlock(scene.flockRng, isMobile, false);
      }
      return;
    }

    fl.age += dt;
    fl.x += fl.vx * dt;
    fl.y += fl.vy * dt;

    // Parallax matching the distant sky-forest glade behind plates.midForest
    const paraX = -px * 0.40;
    const paraY = -scrollPx * 0.34 - py * 0.30;
    const fadeIn = clamp(fl.age / 0.75, 0.35, 1);

    let anyVisible = false;
    for (const b of fl.birds) {
      const weaveX = Math.sin(sceneTime * 0.52 + b.driftPhase) * 6;
      const weaveY = Math.cos(sceneTime * 0.45 + b.driftPhase * 1.3) * 4.5;
      const bx = fl.x + b.ox + weaveX + paraX;
      const by = clamp(fl.y + b.oy + weaveY, viewH * 0.38, viewH * 0.545) + paraY;

      if (bx > -90 && bx < viewW + 90) anyVisible = true;
      const edgeFade = clamp(Math.min((bx + 40) / 140, (viewW + 40 - bx) / 140), 0, 1);
      if (edgeFade <= 0.01) continue;

      const gWave = 0.5 + 0.5 * Math.sin((sceneTime / b.glideCycle) * TAU + b.glidePhase);
      const glideBlend = clamp((gWave - (1 - b.glideRatio)) / 0.14, 0, 1);
      const glideSmooth = glideBlend * glideBlend * (3 - 2 * glideBlend);
      const flapT = sceneTime * b.flapFreq * TAU + b.flapPhase;

      const col = mixHex(pal.birdFar, pal.birdNear, b.depth);
      const alpha = (0.56 + b.depth * 0.32) * edgeFade * fadeIn;
      drawWoodblockBird(c, bx, by, fl.dir, b.scale, flapT, glideSmooth, col, alpha);
    }
    c.globalAlpha = 1;

    const exited = (fl.dir > 0 && fl.x > viewW + 320) || (fl.dir < 0 && fl.x < -320) || (!anyVisible && fl.age > 5);
    if (exited) {
      fl.active = false;
      fl.cooldown = 10 + scene.flockRng() * 8;
    }
  }

  function renderHeroPass(target, set, pal, day, isMobile, px, py, scrollPx, { advanceMain, advanceCreature, dt }) {
    const bleed = Math.round(Math.max(48, viewW * 0.06));
    const pw = viewW + bleed * 2;
    const ph = viewH;
    const waterY = Math.round(ph * 0.685);
    const fogH = ph * 0.22;

    const skyX = -bleed - px * 0.08;
    const skyY = -scrollPx * 0.08 - py * 0.08;
    if (skyY > 0) {
      target.fillStyle = pal.skyTop;
      target.fillRect(0, 0, viewW, Math.ceil(skyY) + 2);
    }
    target.drawImage(set.sky, skyX, skyY, pw, ph);
    if (!day) drawTwinkles(target, skyX, skyY, pal);
    for (const cloud of scene.clouds) {
      const cx = ((cloud.x + sceneTime * cloud.speed) % (viewW + cloud.w)) - cloud.w * 0.5;
      drawStylizedCloud(target, cx - px * 0.12, cloud.y - scrollPx * 0.10, cloud.w, cloud.h, pal.cloudColor);
    }

    target.drawImage(set.ridges, -bleed - px * 0.22, -scrollPx * 0.18 - py * 0.16, pw, ph);
    target.drawImage(set.farForest, -bleed - px * 0.36, -scrollPx * 0.30 - py * 0.28, pw, ph);

    drawFog(target, set.fog, -bleed - px * 0.42, waterY - fogH * 0.78 - scrollPx * 0.36 - py * 0.32, pw, fogH, sceneTime * (isMobile ? 5 : 7), day ? 0.84 : 0.70);

    const lakeTopY = waterY - scrollPx * 0.44 - py * 0.38;
    drawShafts(target, scene.lightX + skyX, scene.lightY + skyY, lakeTopY, pal);
    if (day) updateAndDrawDayFlock(target, advanceCreature ? dt : 0, px, py, scrollPx, pal, isMobile);

    // Silky mirror lake (or calmer partially frozen winter pond): 120 slices desktop, 60 mobile
    const reflH = ph - waterY + 24;
    const sliceCount = isMobile ? 60 : 120;
    const sliceH = reflH / sliceCount;
    const lakeSpeed = pal.winter ? 0.55 : 1;
    for (let s = 0; s < sliceCount; s++) {
      const sy = s * sliceH;
      const frac = s / sliceCount;
      const tLake = sceneTime * lakeSpeed;
      const nWave = Math.sin(frac * 15 - tLake * 1.2 + Math.sin(frac * 8 + tLake * 0.4) * 1.4)
        + 0.38 * Math.sin(frac * 29 + tLake * 0.82);
      const damp = pal.winter ? (frac < 0.16 ? 0.06 : 0.22) : 1;
      const wave = nWave * (0.5 + frac * 4.2) * damp;
      target.drawImage(set.reflection, 0, sy * dpr, pw * dpr, (sliceH + 0.8) * dpr,
        -bleed - px * 0.48 + wave, lakeTopY + sy, pw, sliceH + 0.8);
    }
    drawWindLines(target, lakeTopY, reflH, pal);
    if (!pal.winter) drawFloatingLeaves(target, lakeTopY, reflH, px, pal);

    // Broken moon / sun water glints (calmer icy sheen in winter)
    const shimmerX = viewW * (isMobile ? 0.72 : 0.71) - px * 0.14;
    const glintRate = pal.winter ? 0.45 : 1;
    const glintSway = pal.winter ? 0.35 : 1;
    target.fillStyle = pal.waterHighlight;
    for (let i = 0; i < 12; i++) {
      const f = (i + 0.5) / 12;
      const gy = lakeTopY + 8 + f * f * (reflH * 0.72);
      const gw = (22 + f * 44) * (0.62 + 0.38 * Math.sin(sceneTime * 1.2 * glintRate + i * 2.3));
      const gx = shimmerX + Math.sin(sceneTime * 0.85 * glintRate + i * 1.9) * (5 + f * 12) * glintSway;
      target.globalAlpha = (1 - f * 0.74) * (0.22 + 0.18 * Math.sin(sceneTime * 1.7 * glintRate + i * 2.9)) * (pal.winter ? 0.76 : 1);
      drawWaterShimmer(target, gx, gy, gw, (1.6 + f * 1.5) * (pal.winter ? 0.85 : 1));
    }
    target.globalAlpha = 1;

    // Leaf-impact ripples (omitted over the frozen winter pond)
    if (!pal.winter) {
      for (let i = ripples.length - 1; i >= 0; i--) {
        const r = ripples[i];
        if (advanceMain) {
          r.age += dt;
          if (r.age >= r.life) { ripples.splice(i, 1); continue; }
        }
        const p = clamp(r.age / r.life, 0, 1);
        const rx = 5 + p * 42;
        target.strokeStyle = pal.waterRipple;
        target.lineWidth = 1.0;
        target.globalAlpha = (1 - p) * (1 - p) * 0.86;
        target.beginPath();
        target.ellipse(r.x - px * 0.48, lakeTopY + r.ry, rx, rx * 0.21, 0, 0, TAU);
        target.stroke();
        if (p > 0.18) {
          const p2 = (p - 0.18) / 0.82;
          const r2 = 3 + p2 * 28;
          target.globalAlpha = (1 - p2) * (1 - p2) * 0.42;
          target.beginPath();
          target.ellipse(r.x - px * 0.48, lakeTopY + r.ry, r2, r2 * 0.21, 0, 0, TAU);
          target.stroke();
        }
      }
      target.globalAlpha = 1;
    }

    const midX = -bleed - px * 0.54;
    const midY = -scrollPx * 0.44 - py * 0.38;
    target.drawImage(set.midForest, midX, midY, pw, ph);
    if (!day && !pal.winter && scene.owl) drawNightOwl(target, advanceCreature ? dt : 0, midX, midY, pal);

    drawFog(target, set.fog, -bleed - px * 0.6, lakeTopY - fogH * 0.42, pw, fogH * 0.7, -sceneTime * (isMobile ? 3 : 4) + pw * 0.37, day ? 0.48 : 0.38);

    if (!day) {
      if (pal.winter) drawIceGlints(target, lakeTopY, px, scrollPx, py);
      else drawFireflies(target, lakeTopY, px, scrollPx, py);
    }

    if (pal.winter) {
      if (advanceMain) advanceSceneSnow(dt);
      drawSceneSnow(target, px, scrollPx, pal, false);
    } else {
      // Tumbling autumn birch leaves (sunlit face / russet underside + midrib)
      for (const leaf of leaves) {
        if (advanceMain) {
          leaf.x += (leaf.vx + Math.sin(sceneTime * 0.85 + leaf.phase) * 10) * dt;
          leaf.y += leaf.vy * dt;
        }
        const drawX = leaf.x - px * (0.35 + leaf.depth * 0.45);
        const drawY = leaf.y - scrollPx * (0.35 + leaf.depth * 0.4);
        const waterContact = lakeTopY + 12 + leaf.depth * (reflH * 0.36);
        if (advanceMain && drawY >= waterContact) {
          if (ripples.length < 8 && drawX > viewW * 0.18 && drawX < viewW * 0.96) {
            ripples.push({ x: leaf.x, ry: Math.max(8, waterContact - lakeTopY), age: 0, life: 2.8 });
          }
          leaf.y = -14 - Math.random() * 44;
          leaf.x = viewW * (0.32 + Math.random() * 0.72);
          continue;
        }
        if (advanceMain && leaf.x < -30) leaf.x = viewW + 24;
        const tumble = Math.cos(sceneTime * leaf.tumbleSpeed + leaf.phase);
        const frontFace = tumble >= 0;
        target.save();
        target.translate(drawX, drawY);
        target.rotate(Math.sin(sceneTime * 1.4 + leaf.phase) * 0.75 + sceneTime * leaf.spin * 0.35);
        target.scale(1, Math.max(0.22, Math.abs(tumble)));
        target.globalAlpha = 0.82 + leaf.depth * 0.18;
        target.fillStyle = frontFace ? pal[leaf.front] : pal.leafDark;
        traceBirchLeaf(target, leaf.len, leaf.len * 0.56);
        target.fill();
        target.strokeStyle = frontFace ? pal.leafDark : pal.leafMid;
        target.globalAlpha *= 0.52;
        target.lineWidth = 0.55;
        target.beginPath();
        target.moveTo(-leaf.len * 0.60, leaf.len * 0.03);
        target.lineTo(leaf.len * 0.46, 0);
        target.stroke();
        target.restore();
      }
      target.globalAlpha = 1;
    }

    const nearX = -bleed - px * 0.82;
    const nearY = -scrollPx * 0.68 - py * 0.62;
    target.drawImage(set.nearForest, nearX, nearY, pw, ph);
    if (!day && pal.winter && scene.fox) drawWinterFox(target, advanceCreature ? dt : 0, nearX, nearY, pal);

    const bankY = -scrollPx * 0.96;
    const bankX = -bleed - px * 0.95;
    target.drawImage(set.bank, bankX, bankY, pw, ph);
    const bankBottom = bankY + ph;
    if (bankBottom < ph) {
      target.fillStyle = pal.shoreMist;
      target.fillRect(0, Math.floor(bankBottom) - 2, viewW, ph - Math.floor(bankBottom) + 4);
    }
    for (const reed of scene.reeds) {
      const sway = Math.sin(sceneTime * reed.speed + reed.phase) * (pal.winter ? 3.8 : 5.0);
      const rx = reed.x + bankX;
      const ry = reed.baseY + bankY + 5;
      const tipX = rx + reed.curve + sway;
      const tipY = ry - reed.height;
      const ctrlX = rx + reed.curve * 0.45 + sway * 0.48;
      const ctrlY = ry - reed.height * 0.55;
      target.fillStyle = pal.reedColor;
      target.beginPath();
      target.moveTo(rx - reed.baseW * 0.5, ry);
      target.quadraticCurveTo(ctrlX - reed.baseW * 0.2, ctrlY, tipX, tipY);
      target.quadraticCurveTo(ctrlX + reed.baseW * 0.2, ctrlY, rx + reed.baseW * 0.5, ry);
      target.closePath();
      target.fill();
      if (reed.hasSeedHead) {
        target.fillStyle = pal.reedHighlight;
        target.save();
        target.translate(tipX, tipY + 4);
        target.rotate(Math.atan2(tipY - ctrlY, tipX - ctrlX) + Math.PI * 0.5);
        target.beginPath();
        target.ellipse(0, 0, 1.35, 5.0, 0, 0, TAU);
        target.fill();
        if (pal.winter) {
          target.fillStyle = pal.snowRim;
          target.beginPath();
          target.ellipse(-0.4, -1.2, 0.7, 3.2, 0, 0, TAU);
          target.fill();
        }
        target.restore();
      }
    }

    if (pal.winter) {
      drawSceneSnow(target, px, scrollPx, pal, true);
    }

    if (plates.grain) {
      const pattern = target.createPattern(plates.grain, 'repeat');
      if (pattern) {
        target.globalCompositeOperation = pal.grainMode;
        target.globalAlpha = pal.grainAlpha;
        target.fillStyle = pattern;
        target.fillRect(0, 0, viewW, viewH);
      }
    }
  }

  function renderLens(dt) {
    if (!lens.canvas || !lens.ctx || !lens.hero || !lens.hero.isConnected) return;
    if (!lens.visible || lens.cr <= 0.35 || coverIsBanner || !canRender() || !ctx) return;

    const season = lens.season === 'winter' ? 'winter' : (lens.season === 'default' ? 'default' : currentSeason());
    const oppDay = root.dataset.theme !== 'day';
    const oppSet = buildThemePlates(oppDay, season);
    if (!oppSet?.sky) return;

    const isMobile = mobileQuery.matches || coarsePointer.matches;
    const bleed = Math.round(Math.max(48, viewW * 0.06));
    const scrollPx = scroll * viewH;
    const px = pointer.x * bleed * 0.72;
    const py = pointer.y * 14;

    const size = lens.size;
    const half = size * 0.5;
    const buf = Math.max(1, Math.round(size * dpr));
    if (lens.canvas.width !== buf || lens.canvas.height !== buf) {
      lens.canvas.width = buf;
      lens.canvas.height = buf;
      lens.canvas.style.width = `${size}px`;
      lens.canvas.style.height = `${size}px`;
    }

    const rect = lens.hero.getBoundingClientRect();
    const ox = Math.round(lens.cx - half);
    const oy = Math.round(lens.cy - half);
    lens.canvas.style.transform = `translate3d(${ox}px, ${oy}px, 0)`;

    const lc = lens.ctx;
    lc.save();
    lc.setTransform(dpr, 0, 0, dpr, 0, 0);
    lc.beginPath();
    lc.arc(lens.cx - ox, lens.cy - oy, lens.cr + 1.5, 0, TAU);
    lc.clip();
    lc.setTransform(dpr, 0, 0, dpr, -(rect.left + ox) * dpr, -(rect.top + oy) * dpr);
    renderHeroPass(lc, oppSet, getPalette(oppDay, season), oppDay, isMobile, px, py, scrollPx, {
      advanceMain: false,
      advanceCreature: dt > 0,
      dt,
    });
    lc.restore();
  }

  function drawFrame(dt) {
    if (!ctx || failed) return;
    const day = root.dataset.theme === 'day';
    const season = currentSeason();
    const activeSet = buildThemePlates(day, season);
    if (!activeSet?.sky) return;
    Object.assign(plates, activeSet);
    sceneTime += dt;

    const pal = getPalette(day, season);
    const isMobile = mobileQuery.matches || coarsePointer.matches;
    const allowParallax = !isMobile && !coverIsBanner;

    const pSmooth = dt > 0 ? 1 - Math.exp(-dt * 4.5) : 1;
    pointer.x += ((allowParallax ? pointerTarget.x : 0) - pointer.x) * pSmooth;
    pointer.y += ((allowParallax ? pointerTarget.y : 0) - pointer.y) * pSmooth;
    // Lock scroll parallax 1:1 to actual scrollY so fast flicks never desync DOM vs foreground bank
    scroll = coverIsBanner ? 0 : currentScroll();
    scrollTarget = scroll;

    const bleed = Math.round(Math.max(48, viewW * 0.06));
    const pw = viewW + bleed * 2;
    const ph = viewH;
    const waterY = Math.round(ph * 0.685);
    const fogH = ph * 0.22;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    if (coverIsBanner) {
      const shiftY = -ph * 0.14;
      ctx.drawImage(activeSet.sky, -bleed, shiftY, pw, ph);
      ctx.drawImage(activeSet.ridges, -bleed, shiftY + 12, pw, ph);
      ctx.drawImage(activeSet.farForest, -bleed, shiftY, pw, ph);
      drawFog(ctx, activeSet.fog, -bleed, waterY - fogH * 0.78 + shiftY, pw, fogH, sceneTime * 5, day ? 0.8 : 0.7);
      ctx.drawImage(activeSet.midForest, -bleed, shiftY, pw, ph);
      ctx.drawImage(activeSet.nearForest, -bleed, shiftY, pw, ph);
      if (plates.grain) {
        const pattern = ctx.createPattern(plates.grain, 'repeat');
        if (pattern) {
          ctx.globalCompositeOperation = pal.grainMode;
          ctx.globalAlpha = pal.grainAlpha;
          ctx.fillStyle = pattern;
          ctx.fillRect(0, 0, viewW, viewH);
        }
      }
    } else {
      const scrollPx = scroll * ph;
      const px = pointer.x * bleed * 0.72;
      const py = pointer.y * 14;
      renderHeroPass(ctx, activeSet, pal, day, isMobile, px, py, scrollPx, {
        advanceMain: true,
        advanceCreature: true,
        dt,
      });
    }

    ctx.restore();
    canvas.hidden = false;
    canvas.classList.add('ready');

    if (!coverIsBanner) renderLens(dt);
  }

  /* ------------------------------------------------------------------ */
  /* Lifecycle                                                           */
  /* ------------------------------------------------------------------ */
  function hideScene() {
    canvas.classList.remove('ready');
    canvas.hidden = true;
    if (frameId) cancelAnimationFrame(frameId);
    frameId = 0;
    clearTimeout(resizeTimer);
    resizeTimer = 0;
    lastNow = 0;
  }

  function initialize() {
    if (ctx || failed) return Boolean(ctx && !failed);
    try {
      ctx = canvas.getContext('2d', { alpha: false });
      if (!ctx) throw new Error('2D context unavailable');
      resize();
      return true;
    } catch {
      failed = true;
      hideScene();
      return false;
    }
  }

  function canRender() {
    return !root.classList.contains('site-horror') && !failed && !document.hidden
      && !reducedMotion.matches && coverVisible;
  }

  function paint(now) {
    frameId = 0;
    if (!canRender()) {
      hideScene();
      return;
    }
    const dt = lastNow ? Math.min(0.08, Math.max(0, (now - lastNow) / 1000)) : 0;
    lastNow = now;
    drawFrame(dt);
    frameId = requestAnimationFrame(paint);
  }

  function resize() {
    viewW = Math.max(1, root.clientWidth);
    viewH = Math.max(1, window.innerHeight);
    const isMobile = mobileQuery.matches || coarsePointer.matches;
    dpr = Math.min(window.devicePixelRatio || 1, isMobile ? 1 : 1.5);
    canvas.width = Math.max(1, Math.round(viewW * dpr));
    canvas.height = Math.max(1, Math.round(viewH * dpr));
    resizeStamp = performance.now();
  }

  function synchronize({ paintNow = false } = {}) {
    if (!canRender()) {
      hideScene();
      return;
    }
    if (!initialize()) return;
    if (paintNow) drawFrame(0);
    if (!frameId) frameId = requestAnimationFrame(paint);
  }

  const coverObserver = typeof IntersectionObserver === 'function' ? new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (entry.target === cover) coverVisible = entry.isIntersecting;
    }
    synchronize();
  }, { threshold: 0 }) : null;

  function trackCover() {
    const next = document.querySelector('#stage .hero, #stage .page-banner');
    if (next === cover) return;
    if (coverObserver && cover) coverObserver.unobserve(cover);
    cover = next;
    coverIsBanner = Boolean(cover?.classList?.contains('page-banner'));
    if (cover) {
      const bounds = cover.getBoundingClientRect();
      coverVisible = bounds.bottom > 0 && bounds.top < window.innerHeight;
      if (coverObserver) coverObserver.observe(cover);
    } else {
      coverVisible = false;
    }
    updateScroll();
    synchronize({ paintNow: true });
  }

  function currentScroll() {
    if (!cover || coverIsBanner) return 0;
    const h = Math.max(1, cover.offsetHeight || window.innerHeight);
    return clamp(window.scrollY / h, 0, 1.35);
  }

  function updateScroll() {
    scrollTarget = currentScroll();
  }

  function onScroll() {
    updateScroll();
    if (!cover || coverIsBanner || root.classList.contains('site-horror') || failed || document.hidden || reducedMotion.matches) return;
    const bounds = cover.getBoundingClientRect();
    const visible = bounds.bottom > 0 && bounds.top < window.innerHeight;
    if (visible && !coverVisible) {
      coverVisible = true;
      synchronize({ paintNow: true });
    }
  }

  canvas.hidden = true;

  new MutationObserver(() => {
    lens.season = '';
    synchronize({ paintNow: true });
  }).observe(root, { attributes: true, attributeFilter: ['data-theme', 'data-season', 'data-section'] });

  /* Bridge for the hero circular Day <-> Night cursor lens. Allocates nothing while inactive or in site-horror. */
  globalThis.EytleForestLens = {
    attach({ canvas: lensCanvas, hero, size = 224 } = {}) {
      if (!lensCanvas || !hero) return;
      lens.canvas = lensCanvas;
      lens.ctx = null;
      lens.hero = hero;
      lens.size = size;
      lens.visible = false;
      lens.cr = 0;
      lens.season = '';
    },
    update({ cx, cy, cr, visible, season }) {
      lens.cx = cx;
      lens.cy = cy;
      lens.cr = cr;
      lens.visible = Boolean(visible);
      if (season !== undefined) lens.season = season === 'winter' ? 'winter' : 'default';
      if (lens.visible && lens.cr > 0.35 && canRender() && !coverIsBanner) {
        if (!lens.ctx && lens.canvas) {
          try { lens.ctx = lens.canvas.getContext('2d', { alpha: false }); } catch { lens.ctx = null; }
        }
        if (initialize()) renderLens(0);
      }
    },
    detach(lensCanvas) {
      if (!lensCanvas || lens.canvas === lensCanvas) {
        lens.canvas = null;
        lens.ctx = null;
        lens.hero = null;
        lens.visible = false;
        lens.cr = 0;
        lens.season = '';
      }
    },
  };

  const stage = document.getElementById('stage');
  if (stage) new MutationObserver(trackCover).observe(stage, { childList: true });

  window.addEventListener('pointermove', event => {
    if (coarsePointer.matches || mobileQuery.matches) return;
    pointerTarget.x = (event.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
    pointerTarget.y = (event.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
  }, { passive: true });
  document.addEventListener('pointerleave', () => {
    pointerTarget.x = 0;
    pointerTarget.y = 0;
  });
  window.addEventListener('scroll', onScroll, { passive: true });
  document.addEventListener('visibilitychange', () => synchronize());
  window.addEventListener('pageshow', () => synchronize({ paintNow: true }));
  window.addEventListener('eytle:horror', () => synchronize());
  window.addEventListener('pagehide', hideScene);
  const onResize = () => {
    if (!ctx || !canRender()) {
      clearTimeout(resizeTimer);
      resizeTimer = 0;
      return;
    }
    resize();
    synchronize({ paintNow: true });
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => synchronize({ paintNow: true }), 220);
  };
  window.addEventListener('resize', onResize, { passive: true });
  reducedMotion.addEventListener?.('change', () => synchronize());
  mobileQuery.addEventListener?.('change', onResize);
  coarsePointer.addEventListener?.('change', onResize);

  trackCover();
})();
