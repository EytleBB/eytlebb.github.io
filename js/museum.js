import * as THREE from 'three';
import { createMuseumEnvironment } from './museum-environment.js?v=museum-lighting-20261229';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { createMuseumArchitecture } from './museum-architecture.js?v=museum-lighting-20261229';
import { createBasin, pictureAim, screenRadius, ROOM_RADIUS, WATER_EDGE } from './museum-basin.js?v=museum-warmup-20261216';
import { createMuseumPlayer } from './museum-player.js?v=landings-20261216';
import { createMuseumTouchControls, museumFocusDistance } from './museum-touch.js?v=museum-release-20260927';
import { createMuseumFullscreen } from './museum-fullscreen.js?v=museum-release-20260927';
import { createMuseumFrameScheduler, waitForGpu } from './museum-performance.js?v=museum-warmup-20261216';
import { createMuseumBloomOcclusion } from './museum-bloom-occlusion.js?v=museum-release-20260927';
import { createMuseumFixtureBatch } from './museum-fixture-batch.js?v=museum-release-20260927';
import { createMuseumAtmosphere } from './museum-atmosphere.js?v=splash-20261216';
import { createMuseumPlaques } from './museum-plaques.js?v=museum-lighting-20261229';
import { PLAQUE_FOCUS_DISTANCE } from './museum-plaque-layout.js?v=landings-20261216';
import { createMuseumGuestbook } from './museum-guestbook.js?v=museum-release-20260927';
import { createMuseumKnifeController } from './museum-knife.js?v=museum-warmup-20261216';
import { loadSpeakerModel } from './museum-speaker.js?v=museum-lighting-20261229';
import { createMuseumSounds } from './museum-sounds.js?v=speaker-20261216';
import { createMuseumDestruction } from './museum-destruction.js?v=speaker-20261216';
import { createMuseumHorror } from './museum-horror.js?v=horror-intensity-20261003';
import { createMuseumHorrorPresence } from './museum-horror-presence.js?v=horror-intensity-20261003';
import { createMuseumHorrorPresenceAudio } from './museum-horror-presence-audio.js?v=horror-intensity-20261003';
import { createMuseumHorrorEnding } from './museum-horror-ending.js?v=museum-release-20260927';
import { createMuseumHorrorAudio, MUSEUM_HORROR_PLAYBACK_RATE } from './museum-horror-audio.js?v=museum-release-20260927';

const TOUCH_MODE = window.matchMedia('(pointer: coarse)').matches
  || new URLSearchParams(location.search).get('controls') === 'touch';
const movementKeyboard = !TOUCH_MODE && document.fullscreenEnabled && navigator.keyboard?.lock
  ? navigator.keyboard : null;
document.body.classList.toggle('touch-mode', TOUCH_MODE);
let touchControls = null;

/* ---- language (mirror main.js: localStorage 'lang', default zh) ---- */
const lang = (() => {
  let v;
  try { v = localStorage.getItem('lang'); } catch {}
  return v === 'en' || v === 'ko' ? v : 'zh';
})();
document.documentElement.lang = lang;
const T = (zh, en, ko) => (lang === 'en' ? en : lang === 'ko' ? ko : zh);
const plaques = createMuseumPlaques({ lang });
let plaqueSession = null;
const guestbook = createMuseumGuestbook({ lang, onClose: closeGuestPlaque, onTitleChange: summary => {
  plaques.update(summary);
  requestSceneFrame();
} });

// Preferences are optional: private browsing or full storage must not block entry.
let savedSettings = {};
try { savedSettings = JSON.parse(localStorage.getItem('eytle-museum-settings') || '{}') || {}; } catch {}
const settings = {
  sensitivity: Number.isFinite(Number(savedSettings.sensitivity))
    ? Math.max(0.3, Math.min(3, Number(savedSettings.sensitivity))) : 1,
  fps: [60, 90, 120].includes(savedSettings.fps) ? savedSettings.fps : 60,
};
function saveSettings() {
  try { localStorage.setItem('eytle-museum-settings', JSON.stringify(settings)); } catch {}
}

/* ---- overlay / chrome DOM ---- */
const enterEl = document.getElementById('enter');
const exhibitionTitle = document.getElementById('exhibition-title');
const enterGo = document.getElementById('enter-go');
const enterSub = document.getElementById('enter-sub');
const enterKeys = document.getElementById('enter-keys');
const enterProg = document.getElementById('enter-prog');
const enterBack = document.getElementById('enter-back');
const artHintEl = document.getElementById('art-hint');
const artHintCaption = document.createElement('span');
artHintCaption.className = 'hint-caption';
artHintEl.append(artHintCaption);
const titleEl = document.getElementById('title');
const hudEl = document.getElementById('hud');
const exitBtn = document.getElementById('exit-btn');

const exhibitionName = T('图画展览会', 'Pictures At An Exhibition', '전람회의 그림');
document.title = `${exhibitionName} · This is Eytle`;
exhibitionTitle.textContent = exhibitionName;
if (TOUCH_MODE) {
  enterSub.textContent = T(
    '左侧摇杆移动，滑动画面调整视角。对准画作或铭牌后点「查看」。横屏参观视野更宽。',
    'Move with the left joystick and drag the view to look around. Aim at an artwork or label, then tap View. Landscape gives you a wider view.',
    '왼쪽 조이스틱으로 이동하고 화면을 드래그하여 둘러보세요. 작품이나 안내판을 조준한 뒤 보기를 누르세요. 가로 화면에서 더 넓게 볼 수 있습니다.'
  );
}
function controlGuideMarkup() {
  if (TOUCH_MODE) return `<div class="touch-guide">
    <span><b>${T('左手', 'Left thumb', '왼손')}</b>${T('摇杆移动', 'Joystick to move', '조이스틱으로 이동')}</span>
    <span><b>${T('右手', 'Right thumb', '오른손')}</b>${T('滑动看四周', 'Drag to look', '드래그하여 둘러보기')}</span>
    <span><b>${T('靠近画作', 'Get closer', '작품에 가까이')}</b>${T('对准后点查看', 'Aim, then tap View', '조준 후 보기 누르기')}</span>
  </div>`;
  const movement = T('移动', 'Move', '이동');
  const inspect = T('查看', 'View', '보기');
  const zoom = T('放大', 'Zoom', '확대');
  const walk = T('慢走', 'Walk', '걷기');
  const crouch = T('蹲下', 'Crouch', '앉기');
  const jump = T('跳跃', 'Jump', '점프');
  const pause = T('暂停', 'Pause', '일시정지');
  return `
    <div class="guide-group movement-guide">
      <div class="guide-caption">${movement}</div>
      <div class="dpad" aria-hidden="true">
        <span class="key key-w">W</span>
        <span class="key key-a">A</span>
        <span class="key key-s">S</span>
        <span class="key key-d">D</span>
      </div>
    </div>
    <span class="guide-rule" aria-hidden="true"></span>
    <div class="guide-group mouse-guide">
      <div class="mouse-label mouse-label-left">${inspect}</div>
      <div class="mouse-shell" aria-hidden="true">
        <span class="mouse-button mouse-left"></span>
        <span class="mouse-button mouse-right"></span>
        <span class="mouse-seam"></span>
      </div>
      <div class="mouse-label mouse-label-right">${zoom}</div>
    </div>
    <span class="guide-rule" aria-hidden="true"></span>
    <div class="guide-shortcuts">
      <div class="shortcut"><span class="wide-key esc-key">Esc</span><span>${pause}</span></div>
      <div class="shortcut"><span class="wide-key shift-key">Shift</span><span>${walk}</span></div>
      <div class="shortcut"><span class="wide-key crouch-key">C</span><span>${crouch}</span></div>
      <div class="shortcut"><span class="wide-key">Space</span><span>${jump}</span></div>
      <div class="shortcut"><span class="wide-key">E</span><span>${inspect}</span></div>
    </div>`;
}
const controlGuide = controlGuideMarkup();
enterKeys.innerHTML = controlGuide;
function showCrouchKey(key) {
  for (const label of document.querySelectorAll('.crouch-key')) label.textContent = key;
  enterKeys.setAttribute('aria-label', T(`操作说明：WASD 跑动，Shift 慢走，${key} 蹲下，空格跳跃，E 或左键查看和返回，右键放大，Esc 暂停`,
    `Controls: WASD run, Shift walk, ${key} crouch, Space jump, E or left click inspect and return, hold right click zoom, Esc pause`,
    `조작 안내: WASD 달리기, Shift 걷기, ${key} 앉기, Space 점프, E 또는 왼쪽 클릭 감상 및 돌아가기, 오른쪽 클릭 확대, Esc 일시정지`));
}
const galleryFallback = document.getElementById('gallery-fallback');
galleryFallback.textContent = T('浏览图片', 'Browse pictures', '그림 둘러보기');
enterBack.textContent = T('返回首页', 'Back to home', '홈으로');
exitBtn.title = T('返回首页', 'Back to home', '홈으로');
titleEl.textContent = `${exhibitionName} — This is Eytle`;
hudEl.className = 'control-guide';
hudEl.innerHTML = controlGuide;
if (TOUCH_MODE) enterKeys.setAttribute('aria-label', T('触屏操作说明', 'Touch control guide', '터치 조작 안내'));
else showCrouchKey(movementKeyboard ? 'Ctrl' : 'C');
exitBtn.addEventListener('click', () => { location.href = '/'; });
enterBack.addEventListener('click', (e) => { e.stopPropagation(); location.href = '/'; });

const fullscreenButton = document.getElementById('enter-fullscreen');
const fullscreenStatus = document.getElementById('fullscreen-status');
function showFullscreenState(state) {
  fullscreenButton.textContent = state.label;
  fullscreenButton.disabled = state.pending;
  fullscreenButton.setAttribute('aria-pressed', String(state.active));
  fullscreenStatus.textContent = state.message;
  touchControls?.setFullscreen(state);
}
const museumFullscreen = TOUCH_MODE || movementKeyboard
  ? createMuseumFullscreen({ document, T, onChange: TOUCH_MODE ? showFullscreenState : undefined }) : null;
if (TOUCH_MODE) {
  fullscreenButton.hidden = false;
  showFullscreenState(museumFullscreen.state());
  fullscreenButton.addEventListener('click', () => { void museumFullscreen.toggle(); });
}

const runtimeStatus = document.getElementById('runtime-status');
const sensitivityInput = document.getElementById('look-sensitivity');
const sensitivityValue = document.getElementById('sensitivity-value');
const frameLimitInput = document.getElementById('frame-limit');
document.getElementById('settings-title').textContent = T('操作设置', 'Controls', '조작 설정');
document.getElementById('sensitivity-label').textContent = TOUCH_MODE
  ? T('触摸灵敏度', 'Touch sensitivity', '터치 감도')
  : T('鼠标灵敏度', 'Mouse sensitivity', '마우스 감도');
document.getElementById('frame-limit-label').textContent = T('帧率上限', 'Frame limit', '최대 프레임');
sensitivityInput.value = settings.sensitivity;
sensitivityValue.value = `${settings.sensitivity.toFixed(1)}×`;
frameLimitInput.value = settings.fps;
sensitivityInput.addEventListener('input', () => {
  settings.sensitivity = Number(sensitivityInput.value);
  sensitivityValue.value = `${settings.sensitivity.toFixed(1)}×`;
  saveSettings();
});
frameLimitInput.addEventListener('change', () => {
  settings.fps = Number(frameLimitInput.value);
  resetFrameTiming();
  saveSettings();
});

let preloaded = false, entered = false;
function setProgress(percent) {
  if (contextLost || enterGo.hidden) return;
  const label = `${Math.round(percent)}%`;
  if (enterProg.textContent === label) return;
  enterProg.textContent = label;
  enterProg.style.setProperty('--progress', label);
}
function readyToEnter() {
  preloaded = true;
  enterProg.textContent = '';
  enterGo.textContent = T('进入展馆', 'Enter exhibition', '전시장 입장');
  enterGo.disabled = false;
}
function fail(zh, en, ko) {
  enterSub.textContent = T(zh, en, ko);
  enterProg.textContent = '';
  enterGo.hidden = true;
}

/* ---- gallery list ---- */
let IMAGES = [];
let TEXTURE_IMAGES = [];
let IMAGE_META = [];
const GALLERY_CACHE = 'eytle-gallery-v1';
const GALLERY_PREVIEW_KEY = 'eytle-gallery-preview-v2';
const GALLERY_PREVIEW_INDEX = './images/gallery-preview/index.json';
// Keep every artwork from the rear wall through the first 150 m resident before
// the entrance becomes interactive. This makes the loading screen truthful:
// walking can begin without decode/upload work competing with the first frames.
const INITIAL_TEXTURE_START = 0;
const INITIAL_TEXTURE_COUNT = 56;
const HOMEPAGE_TEXTURE_INSERTION_INDEX = 16;
const STREAM_BATCH_SIZE = 20;
const TEXTURE_LOAD_CONCURRENCY = 4;
const PREFETCH_AHEAD_DISTANCE = 100 * (3 / 2);
const KEEP_BEHIND_DISTANCE = 42;
const MAX_RESIDENT_TEXTURES = 60;
const STREAM_UPDATE_INTERVAL_MS = 400;
const BATCH_RETRY_DELAY_MS = 8000;
const TEXTURE_UPLOAD_MIN_INTERVAL_MS = 54;
const TEXTURE_UPLOAD_FRAME_BUDGET_MS = 11.5;
const TEXTURE_UPLOAD_MAX_WAIT_MS = 650;
const PERF_AUTOWALK = new URLSearchParams(location.search).get('perf') === 'walk';
const PERF_STILL = new URLSearchParams(location.search).get('perf') === 'still';
const PERF_CAPTURE = new URLSearchParams(location.search).has('perf');
const PERF_SAMPLE_LIMIT = 600;
const perfFrameSamples = [];
let perfFrameNumber = 0;
let perfTextureUploads = 0;
let perfChunkRetargets = 0;

function recordPerformanceFrame(frameMs, renderMs) {
  if (!PERF_CAPTURE) return;
  perfFrameSamples.push(frameMs);
  if (perfFrameSamples.length > PERF_SAMPLE_LIMIT) perfFrameSamples.shift();
  perfFrameNumber++;
  if (perfFrameNumber % 30 !== 0) return;

  const sorted = [...perfFrameSamples].sort((a, b) => a - b);
  const percentile = p => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] || 0;
  canvas.dataset.perf = JSON.stringify({
    frames: perfFrameSamples.length,
    calls: renderer.info.render.calls,
    triangles: renderer.info.render.triangles,
    textures: renderer.info.memory.textures,
    geometries: renderer.info.memory.geometries,
    p95: Number(percentile(0.95).toFixed(2)),
    p99: Number(percentile(0.99).toFixed(2)),
    max: Number(Math.max(...perfFrameSamples).toFixed(2)),
    over25: perfFrameSamples.filter(ms => ms > 25).length,
    over40: perfFrameSamples.filter(ms => ms > 40).length,
    uploads: perfTextureUploads,
    retargets: perfChunkRetargets,
    z: Number(camera.position.z.toFixed(2)),
    x: Number(camera.position.x.toFixed(3)),
    y: Number(camera.position.y.toFixed(3)),
    speed: Number(player.state.speed.toFixed(3)),
    grounded: player.state.grounded,
    crouched: player.state.crouched,
    locked: isLocked(),
    fov: Number(camera.fov.toFixed(2)),
    renderMs: Number(renderMs.toFixed(2)),
    pixelRatio: renderer.getPixelRatio(),
    scenePixels: [finalComposer.readBuffer.width, finalComposer.readBuffer.height],
    frameLimit: settings.fps,
    presented: presentedFrames,
  });
}

async function loadImageList() {
  const [res, previewResponse] = await Promise.all([
    fetch('./images/gallery/index.json', { cache: 'no-cache' }),
    fetch(GALLERY_PREVIEW_INDEX, { cache: 'no-cache' }).catch(() => null),
  ]);
  if (!res.ok) throw new Error('index ' + res.status);
  const files = await res.json();
  if (!Array.isArray(files) || files.length === 0) throw new Error('empty');
  let previewItems = {};
  if (previewResponse?.ok) {
    const manifest = await previewResponse.json();
    if (manifest && typeof manifest.items === 'object') previewItems = manifest.items;
  }
  const entries = files.map((filename) => {
    const url = `images/gallery/${encodeURIComponent(filename)}`;
    const previewMeta = previewItems[filename];
    if (!previewMeta || typeof previewMeta.preview !== 'string') {
      return { url, textureUrl: url };
    }
    const version = typeof previewMeta.sourceHash === 'string'
      ? `?v=${encodeURIComponent(previewMeta.sourceHash.slice(0, 12))}`
      : '';
    return {
      url,
      textureUrl: `images/gallery-preview/${encodeURIComponent(previewMeta.preview)}${version}`,
      width: Number.isFinite(previewMeta.width) ? previewMeta.width : null,
      height: Number.isFinite(previewMeta.height) ? previewMeta.height : null,
    };
  });
  const entriesByUrl = new Map(entries.map(entry => [entry.url, entry]));
  const urls = entries.map(entry => entry.url);

  // Keep the 12 homepage images in the first visible stretch so the museum can
  // reuse their disk cache while preserving the intended opening composition.
  let homepageImages = [];
  try {
    const stored = JSON.parse(sessionStorage.getItem(GALLERY_PREVIEW_KEY) || '[]');
    if (Array.isArray(stored)) homepageImages = stored.map(url => (
      typeof url === 'string' ? url.split('?')[0] : url
    ));
  } catch {}
  const available = new Set(urls);
  const prioritized = [...new Set(homepageImages)].filter(url => available.has(url));
  const prioritizedSet = new Set(prioritized);
  const remainingUrls = urls.filter(url => !prioritizedSet.has(url));
  const insertionPoint = Math.min(HOMEPAGE_TEXTURE_INSERTION_INDEX, remainingUrls.length);
  const orderedUrls = [
    ...remainingUrls.slice(0, insertionPoint),
    ...prioritized,
    ...remainingUrls.slice(insertionPoint),
  ];
  const orderedEntries = orderedUrls.map(url => entriesByUrl.get(url));
  IMAGES = orderedEntries.map(entry => entry.url);
  TEXTURE_IMAGES = orderedEntries.map(entry => entry.textureUrl);
  IMAGE_META = orderedEntries.map(({ width, height }) => ({ width, height }));
}

/* ============================================================
   RENDERER · SCENE · CAMERA · LOOP
   ============================================================ */
const EYE_Y = 1.65;
const HALL_HALF_WIDTH = 3;
const CHUNK_LEN = 14;
const CEIL_Y = 6.7;
const BLOOM_LAYER = 1;
const CAMERA_FOV = 74;
const ZOOM_FOV = 28;
const ZOOM_FOV_SPEED = 78;
const ART_INTERACT_DISTANCE = 3.5;
const SPAWN_Z = 0;

const canvas = document.getElementById('scene-canvas');
let museumHorror = null, horrorEnding = null, horrorPresence = null, horrorPresenceAudio = null;
const museumKnife = createMuseumKnifeController(document.getElementById('knife-canvas'), {
  onSwing(kind) {
    if (isLocked() && !focusState && !plaqueSession) museumSounds.swing(kind);
  },
  onStrike(kind) {
    if (isLocked() && !focusState && !plaqueSession && !horrorEnding?.active) destruction.strike(kind);
  },
});
const audioListener = new THREE.AudioListener();
audioListener.setMasterVolume(0);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.info.autoReset = false;
renderer.toneMapping = THREE.AgXToneMapping;
renderer.toneMappingExposure = 1.04;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate = false;
renderer.shadowMap.needsUpdate = true;
let contextLost = false;

canvas.addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
  contextLost = true;
  horrorPresence?.setEnabled(false);
  horrorPresenceAudio?.setEnabled(false);
  looping = false;
  renderer.setAnimationLoop(null);
  while (textureUploadQueue.length) textureUploadQueue.shift().resolve(false);
  audioListener.setMasterVolume(0);
  if (document.pointerLockElement === canvas) document.exitPointerLock();
  cancelFocus();
  pauseVisit();
  document.body.classList.remove('locked', 'focused');
  enterEl.inert = false;
  fail('展馆显示异常，请刷新页面。', 'The exhibition could not be displayed. Please reload.', '전시를 표시하지 못했습니다. 새로고침하세요.');
}, false);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x111320);
scene.fog = new THREE.Fog(0x111320, 18, 82);

/* ---- IBL + ambient fill (Nocturne champagne coves & indigo vault) ---- */
scene.environment = createMuseumEnvironment(renderer);
scene.environmentIntensity = 0.72;
scene.add(new THREE.AmbientLight(0x9ab4ec, 0.032));
scene.add(new THREE.HemisphereLight(0xb2c9ff, 0x3b2c1e, 0.22));

const camera = new THREE.PerspectiveCamera(CAMERA_FOV, window.innerWidth / window.innerHeight, 0.1, 88);
camera.position.set(0, EYE_Y, SPAWN_Z);
const museumSounds = createMuseumSounds({ context: audioListener.context, output: audioListener.getInput(),
  listenerPosition: camera.position });
const destruction = createMuseumDestruction({
  scene, camera, reach: ART_INTERACT_DISTANCE, halfWidth: ROOM_RADIUS - 0.4,
  onAdd(root) { bloomOcclusion?.addObject(root); museumHorror?.applyDebris(root); },
  onRemove(root) { bloomOcclusion?.removeObject(root); museumHorror?.releaseDebris(root); },
  onFloorImpact(impact) {
    museumSounds.floorImpact(impact);
    const { x, z } = impact.position;
    if (!museumHorror?.active && Math.abs(x) > WATER_EDGE && impact.speed > 1) {
      architecture.splash({ x, z, vx: impact.vx, vz: impact.vz, entrySpeed: impact.speed,
        power: Math.min(.95, impact.speed * .12 * Math.sqrt(impact.mass)) });
    }
  },
  onBreak() { museumSounds.breakObject(); museumHorror?.recordBreak(); },
});

// One listener follows every camera pose, including artwork focus tweens.
camera.add(audioListener);

const updaters = [];
updaters.push(dt => museumKnife.update(dt, isLocked() && !focusState));
updaters.push(dt => destruction.update(dt));
updaters.push(dt => museumHorror?.update(dt));
const frameScheduler = createMuseumFrameScheduler({ fps: settings.fps });
let lastRenderedAt = null;
let lastMaintenanceAt = 0;
let lastHorrorUIAt = null;
let presentedFrames = 0;
function resetFrameTiming() {
  lastRenderedAt = null;
  frameScheduler.setFrameRate(settings.fps);
  frameScheduler.requestFrame();
}
function requestSceneFrame() {
  frameScheduler.requestFrame();
}
function frame(timestamp) {
  if (contextLost) return;
  const frameStartedAt = performance.now();
  const presentationTime = Number.isFinite(timestamp) ? timestamp : frameStartedAt;
  if (museumHorror?.active && !document.hidden) {
    const uiDelta = lastHorrorUIAt === null ? 0 : Math.min(.1, (presentationTime - lastHorrorUIAt) / 1000);
    lastHorrorUIAt = presentationTime;
    museumHorror.updateUI(uiDelta);
  }
  const active = PERF_AUTOWALK || isLocked() || Boolean(focusState && focusState.phase !== 'readingPlaque');
  if (!frameScheduler.shouldRender({ now: presentationTime, active, visible: !document.hidden })) {
    // Paused streaming can finish, but a settled menu does no draw work.
    if (!document.hidden && frameStartedAt - lastMaintenanceAt >= 100) {
      lastMaintenanceAt = frameStartedAt;
      const retargeted = processChunkRetargetQueue(frameStartedAt);
      if (!retargeted) processTextureUploadQueue(frameStartedAt);
    }
    return;
  }
  const rawDelta = lastRenderedAt === null ? 1 / settings.fps : (presentationTime - lastRenderedAt) / 1000;
  lastRenderedAt = presentationTime;
  const dt = Math.min(rawDelta, 0.1);
  if (active) for (const fn of updaters) fn(dt);
  updatePictureSpotPool();
  fixtureBatch?.update();
  renderer.info.reset();
  renderGalleryFrame();
  presentedFrames++;
  if (PERF_CAPTURE) canvas.dataset.presented = presentedFrames;
  if (PERF_CAPTURE && horrorPresence) canvas.dataset.horrorPresence = JSON.stringify(horrorPresence.state);
  const retargetedChunkArtwork = processChunkRetargetQueue(frameStartedAt);
  if (!retargetedChunkArtwork) processTextureUploadQueue(frameStartedAt);
  recordPerformanceFrame(rawDelta * 1000, performance.now() - frameStartedAt);
}
let looping = false;
function startLoop() {
  if (looping || contextLost) return;
  looping = true;
  resetFrameTiming();
  renderer.setAnimationLoop(frame);
}

/* ============================================================
   POST: subtle bloom + tone-mapped output
   ============================================================ */
const bloomComposer = new EffectComposer(renderer);
bloomComposer.renderToScreen = false;
bloomComposer.setPixelRatio(1);
bloomComposer.setSize(window.innerWidth / 2, window.innerHeight / 2);
bloomComposer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  0.135, // silky optical halation isolated from artwork
  0.52,  // radius
  1.0    // threshold keeps architecture crisp and artwork out of the halo
);
bloomComposer.addPass(bloom);

// Multisample only the scene geometry. Post-processing fullscreen quads do not
// need duplicate multisample buffers, particularly at native HiDPI resolution.
const sceneTarget = new THREE.WebGLRenderTarget(
  Math.round(window.innerWidth * renderer.getPixelRatio()),
  Math.round(window.innerHeight * renderer.getPixelRatio()), {
  type: THREE.HalfFloatType, samples: Math.min(4, renderer.capabilities.maxSamples),
});
const finalComposer = new EffectComposer(renderer);
// Allocate every post target at drawing-buffer resolution on the very first frame.
finalComposer.setSize(window.innerWidth, window.innerHeight);
const bloomMixPass = new ShaderPass({
  uniforms: {
    baseTexture: { value: null },
    bloomTexture: { value: null },
    focusAmount: { value: 0 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D baseTexture;
    uniform sampler2D bloomTexture;
    uniform float focusAmount;
    varying vec2 vUv;
    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }
    void main() {
      vec2 p = vUv * 2.0 - 1.0;
      float r2 = dot(p, p);
      float r = sqrt(r2);
      vec2 texel = fwidth(vUv);

      // Subtle optical edge chromatic dispersion — strictly zero in the center
      // where paintings are viewed, lending a gentle prime-lens glass edge feel.
      vec2 caOffset = p * (smoothstep(0.42, 1.18, r) * (0.00075 + 0.00045 * focusAmount));
      vec4 base = texture2D(baseTexture, vUv);
      vec3 sceneColor = vec3(
        texture2D(baseTexture, clamp(vUv + caOffset, 0.001, 0.999)).r,
        base.g,
        texture2D(baseTexture, clamp(vUv - caOffset, 0.001, 0.999)).b
      );

      // Focus-pull peripheral bokeh softening when inspecting or zooming in.
      float dofRing = smoothstep(0.56, 1.08, r) * focusAmount;
      if (dofRing > 0.004) {
        vec2 stepUv = texel * (1.2 + 2.4 * dofRing);
        vec3 blurred = (
          texture2D(baseTexture, clamp(vUv + vec2(stepUv.x, stepUv.y), 0.001, 0.999)).rgb +
          texture2D(baseTexture, clamp(vUv + vec2(-stepUv.x, stepUv.y), 0.001, 0.999)).rgb +
          texture2D(baseTexture, clamp(vUv + vec2(stepUv.x, -stepUv.y), 0.001, 0.999)).rgb +
          texture2D(baseTexture, clamp(vUv + vec2(-stepUv.x, -stepUv.y), 0.001, 0.999)).rgb
        ) * 0.25;
        sceneColor = mix(sceneColor, blurred, dofRing * 0.58);
      }

      // Warm-tinted optical bloom halation from isolated emitters.
      vec3 bloom = texture2D(bloomTexture, vUv).rgb * vec3(1.04, 0.99, 0.94);
      vec3 color = sceneColor + bloom;

      // Subtle Nocturne shadow/highlight split-tone while keeping midtone art true.
      float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
      vec3 grade = mix(vec3(0.95, 0.98, 1.045), vec3(1.02, 1.0, 0.975), smoothstep(0.015, 0.38, luma));
      color *= grade;

      // Optical lens vignette, softly deepening during artwork focus/zoom.
      float vignette = 1.0 - (0.15 + 0.09 * focusAmount) * pow(r2 * 0.5, 1.38);
      color *= vignette;

      // Triangular-PDF dithering removes 8-bit banding across dark indigo fog.
      float tri = hash12(gl_FragCoord.xy) + hash12(gl_FragCoord.xy + 19.37) - 1.0;
      color = max(vec3(0.0), color + tri * (0.0018 + 0.0010 * (1.0 - smoothstep(0.0, 0.14, luma))));
      gl_FragColor = vec4(color, base.a);
    }
  `,
});
// r186's composer output includes the half-resolution light geometry as well as
// the glow. Adding that image duplicated hard light edges at half resolution.
// Composite only UnrealBloomPass's blurred result; the main pass owns the cores.
bloomMixPass.uniforms.baseTexture.value = sceneTarget.texture;
bloomMixPass.uniforms.bloomTexture.value = bloom.renderTargetsHorizontal[0].texture;
finalComposer.addPass(bloomMixPass);
// r186 SMAA operates in linear space. Keep it before tone mapping/output so it
// treats subpixel light edges without a full-frame softening filter.
finalComposer.addPass(new SMAAPass());
finalComposer.addPass(new OutputPass());

function enableBloomLayer(object) {
  object.layers.enable(BLOOM_LAYER);
  return object;
}

const bloomBackground = new THREE.Color(0x000000);
let bloomOcclusion = null;
function renderGalleryFrame() {
  const background = scene.background;
  scene.background = bloomBackground;
  camera.layers.set(0);
  try {
    if (bloomOcclusion) bloomOcclusion.render(() => bloomComposer.render());
    else bloomComposer.render();
  } finally {
    scene.background = background;
  }
  const previousTarget = renderer.getRenderTarget();
  try {
    renderer.setRenderTarget(sceneTarget);
    renderer.clear();
    renderer.render(scene, camera);
  } finally {
    renderer.setRenderTarget(previousTarget);
  }
  finalComposer.render();
}

window.addEventListener('resize', () => {
  if (touchControls) clearInput();
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  resizeTouchFocus();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  sceneTarget.setSize(Math.round(window.innerWidth * renderer.getPixelRatio()),
    Math.round(window.innerHeight * renderer.getPixelRatio()));
  bloomComposer.setSize(window.innerWidth / 2, window.innerHeight / 2);
  finalComposer.setPixelRatio(renderer.getPixelRatio());
  finalComposer.setSize(window.innerWidth, window.innerHeight);
  architecture.resize();
  requestSceneFrame();
});

/* ============================================================
   ARCHITECTURE AND LIGHTING
   ============================================================ */
const architecture = createMuseumArchitecture({
  scene, renderer, camera, halfWidth: HALL_HALF_WIDTH, ceilingY: CEIL_Y,
  chunkLength: CHUNK_LEN,
});
const atmosphere = createMuseumAtmosphere({
  THREE, scene, renderer, camera, width: HALL_HALF_WIDTH * 2, ceilingY: CEIL_Y,
});
updaters.push(atmosphere.update);

function makeSpotWashTexture(size = 128) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const ctx = c.getContext('2d');
  const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, 'rgba(255,242,218,0.75)');
  gradient.addColorStop(0.30, 'rgba(255,233,197,0.30)');
  gradient.addColorStop(1, 'rgba(255,233,197,0)');
  ctx.fillStyle = gradient; ctx.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(c); texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
const mats = {
  frame: architecture.materials.bronze,
  pictureFrame: architecture.materials.frame,
  pictureLight: new THREE.MeshBasicMaterial({ color: new THREE.Color(2.5, 2.1, 1.45) }),
  pictureLightWash: new THREE.MeshBasicMaterial({
    color: 0xffebcc, map: makeSpotWashTexture(), transparent: true, opacity: 0.045,
    depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  }),
};

/* ============================================================
   INFINITE HALL — fixed chunk pool, recycled as the player walks.
   Textures stream in batches and are released from GPU memory behind the player.
   ============================================================ */

const RECYCLE_BACK_BUFFER = 112;
// The old first chunk (and actual rear wall) was at 72 - 14 = 58 m.
const INITIAL_REAR_WALL_DISTANCE = 58 * (2 / 3);
const REAR_WALL_OFFSET = SPAWN_Z + INITIAL_REAR_WALL_DISTANCE + CHUNK_LEN;
const FORWARD_VIEW_BUFFER = 170 * (3 / 2);
// Prepare a recycled chunk only after it is fully hidden behind the fog. Each
// artwork is retargeted on a separate frame so crossing a chunk boundary never
// rebuilds four picture layouts in one visible frame.
const CHUNK_RETARGET_PREPARE_DISTANCE = 88;
const CHUNK_RETARGET_FRAME_BUDGET_MS = 11.5;
// Extending the front needs six more resident chunks. Keep the same hidden
// rear preparation and cleanup distances instead of taking visible rear chunks.
const POOL = Math.ceil((FORWARD_VIEW_BUFFER + CHUNK_RETARGET_PREPARE_DISTANCE) / CHUNK_LEN) + 1;
const FLOOR_LEN = CHUNK_LEN * (POOL + 1);
const ART_PER_SIDE = 2;
const ART_SPACING = CHUNK_LEN / ART_PER_SIDE;
const SPEAKER_SPACING = CHUNK_LEN * 13;
const SPEAKER_COVERAGE_DISTANCE = SPEAKER_SPACING / 2;
const SPEAKER_ANCHOR_Z = REAR_WALL_OFFSET - CHUNK_LEN - ART_SPACING;
const FIRST_SPEAKER_Z = SPEAKER_ANCHOR_Z
  - Math.round((SPEAKER_ANCHOR_Z - SPAWN_Z) / CHUNK_LEN) * CHUNK_LEN;
const SPEAKER_POOL_SIZE = 4;
// Directly below the old mounts, allowing for the bowed screen, its foot
// light and the .35 m rear radius of the new plinth.
const SPEAKER_WALL_X = screenRadius(0, ART_SPACING) - .55;
const SPEAKER_REF_DISTANCE = 4;
const SPEAKER_EDGE_GAIN = 0.18;
const SPEAKER_ROLLOFF = 1 - SPEAKER_EDGE_GAIN;
const SPEAKER_CROSSFADE_SECONDS = 0.12;
const SPEAKER_GAIN_TIME_CONSTANT = 0.02;
const MUSEUM_MUSIC_VOLUME = 0.90 * 1.2;
const MUSEUM_MUSIC_URL = 'audio/museum.mp3';
const ART_H = 1.64;           // artwork height (width derives from aspect)
const ART_MAX_W = 2.64;       // clamp very wide images
const ART_Y = 1.62;           // centre height of artwork
const FRAME_DEPTH = 0.078;
const FRAME_ART_Z = 0.029;
const LARGE_ART_FRAME_DEPTH = 0.095;
const LARGE_ART_FRAME_ART_Z = 0.036;
const LARGE_ART_SCALE_THRESHOLD = 0.95;
const LIGHT_WASH_WIDTH = 1.9;
const LIGHT_WASH_HEIGHT = 2.7;
const LIGHT_FIXTURES_PER_SLOT = 2;
const MAX_REAL_SPOT_LIGHTS = THREE.MathUtils.clamp(
  Math.floor(((renderer.capabilities.maxFragmentUniforms || 1024) - 384) / 8),
  16,
  24,
);

const texLoader = new THREE.TextureLoader();
const texCache = [];          // one THREE.Texture (or null) per IMAGES entry
const textureLoads = [];
const textureLastUsed = [];
const streamBatchQueue = [];
const queuedBatchStarts = new Set();
const batchLastAttempt = [];
const textureUploadQueue = [];
const artworkGeometryCache = new Map();
const pictureFrameGeometryCache = new Map();
const rodGeometryCache = new Map();
const artMeshes = [];         // pickable picture meshes for raycasting
const pictureLightFixtures = [];
let fixtureBatch = null;
const pictureSpotPool = [];
const chunks = [];
const chunkRetargetQueue = [];
const speakerRigs = destruction.speakers;
const brokenSpeakers = new Map();
let makeSpeakerModel;
const speakerReady = loadSpeakerModel(architecture.materials.bronze)
  .then(factory => { makeSpeakerModel = factory; })
  .catch(error => console.warn('Museum speaker unavailable', error));
let floorRig = null;
let rearWall = null;
let nextImageIndex = 0;
let streamBatchWorkerActive = false;
let lastStreamUpdate = 0;
let lastTextureUpload = 0;

/* ---- synchronized spatial music ---- */
const museumTrack = document.createElement('audio');
museumTrack.crossOrigin = 'anonymous';
museumTrack.preload = 'none';
museumTrack.loop = true;
museumTrack.playsInline = true;
museumTrack.src = MUSEUM_MUSIC_URL;
museumTrack.addEventListener('error', () => reportMuseumTrackFailure(museumTrack.error));
let museumTrackNode = null;
let museumTrackStarting = false;
let museumTrackWarningShown = false;
let horrorMusic = null, horrorMusicStarting = null;

async function enableHorrorMusic() {
  if (horrorMusicStarting || !museumTrackNode) return horrorMusicStarting;
  museumTrack.preservesPitch = false;
  if ('webkitPreservesPitch' in museumTrack) museumTrack.webkitPreservesPitch = false;
  museumTrack.playbackRate = MUSEUM_HORROR_PLAYBACK_RATE;
  horrorMusic = createMuseumHorrorAudio({ context: audioListener.context });
  horrorMusicStarting = horrorMusic.enable(museumTrackNode).then(output => {
    if (!output) return;
    for (const rig of speakerRigs) { rig.sound.disconnect(); rig.sound.setNodeSource(output); }
  }).catch(error => { console.warn('Museum altered music unavailable', error); });
  return horrorMusicStarting;
}

museumHorror = createMuseumHorror({ scene, renderer, architecture, atmosphere, fixtures: pictureLightFixtures,
  getSlots: () => chunks.flatMap(chunk => chunk.slots),
  forEachDebris: callback => destruction.forEachDebris(callback),
  reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  onActivate() {
    window.eytleHorror?.activate();
    void museumSounds.prepareHorror();
    // Stop queueing original paintings; all horror surfaces share three small textures.
    streamBatchQueue.length = 0;
    queuedBatchStarts.clear();
    chunkRetargetQueue.length = 0;
    for (const chunk of chunks) chunk.pendingRetarget = null;
    museumKnife.setHorror(true);
    horrorEnding = createMuseumHorrorEnding({ scene, camera, chunks, architecture, rearWall,
      sectionLength: ART_SPACING, chunkLength: CHUNK_LEN,
      onBounds(state) { destruction.syncHall(chunks.filter(chunk => chunk.group.visible), state.rearZ, state.frontZ); },
      onProgress(progress) { museumHorror.setProgress(progress); museumKnife.setIntensity(1 - progress * .55); },
      onAdd(root) { bloomOcclusion?.addObject(root); museumHorror.applyMatte(root); },
      onRemove(root) { bloomOcclusion?.removeObject(root); },
      removeSlotDebris: slot => destruction.removeSlotDebris(slot),
      onStart() {
        clearInput(); roamEnabled = false; museumKnife.stow();
        horrorPresence?.setEnabled(false);
        horrorPresenceAudio?.setEnabled(false);
        document.body.classList.add('museum-horror-finale');
        setArtHintVisible(false);
      },
      onImpact() { museumSounds.finale(); },
      onComplete() {
        horrorPresence?.dispose(); horrorPresenceAudio?.dispose();
        museumSounds.setEnabled(false); museumTrack.pause(); audioListener.setMasterVolume(0);
        location.assign('/');
      },
    });
    // Register the lazily created matte floor as an opaque bloom occluder.
    bloomOcclusion?.addObject(floorRig);
    horrorEnding.advance();
    horrorPresenceAudio = createMuseumHorrorPresenceAudio({ context: audioListener.context, output: audioListener.getInput() });
    horrorPresence = createMuseumHorrorPresence({ scene, camera, artTexture: museumHorror.artTexture,
      getBounds: () => horrorEnding.state,
      reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
      onCue(kind, position) { horrorPresenceAudio.cue(kind, position); },
    });
    syncHorrorPresenceState();
    void enableHorrorMusic();
    requestSceneFrame();
  },
});

function speakerZForIndex(index) {
  return FIRST_SPEAKER_Z - index * SPEAKER_SPACING;
}

function nearestSpeakerIndexForZ(z) {
  return Math.max(0, Math.round((FIRST_SPEAKER_Z - z) / SPEAKER_SPACING));
}

function setSpeakerRigIndex(rig, index) {
  const side = index % 2 === 0 ? 1 : -1;
  rig.index = index;
  rig.side = side;
  rig.speaker.visible = !brokenSpeakers.has(index);
  rig.shade.visible = rig.base.visible = brokenSpeakers.get(index) !== 'base';
  rig.group.position.set(side * SPEAKER_WALL_X, 0, speakerZForIndex(index));
  rig.group.rotation.y = -side * Math.PI / 2;
}

function setSpeakerVolume(rig, volume, fadeSeconds = SPEAKER_CROSSFADE_SECONDS) {
  if (rig.volume === volume) return;
  const wasAudible = rig.volume > 0;
  rig.volume = volume;
  const now = audioListener.context.currentTime;

  // Retarget the current level continuously. Cancelling an unfinished linear
  // ramp on every movement frame can briefly drop the gain towards zero.
  if (volume > 0) rig.level.gain.setTargetAtTime(volume, now, SPEAKER_GAIN_TIME_CONSTANT);
  if (wasAudible === (volume > 0)) return;

  // Keep room handoffs and destruction on a separate, post-panner fade so
  // even a pending proximity change cannot unmute a broken speaker.
  const gain = rig.sound.gain.gain;
  if (typeof gain.cancelAndHoldAtTime === 'function') {
    gain.cancelAndHoldAtTime(now);
  } else {
    const current = gain.value;
    gain.cancelScheduledValues(now);
    gain.setValueAtTime(current, now);
  }
  gain.linearRampToValueAtTime(volume > 0 ? 1 : 0, now + fadeSeconds);
}

function makeSpeakerRig() {
  const rig = makeSpeakerModel();
  const sound = new THREE.PositionalAudio(audioListener);
  sound.panner.panningModel = 'HRTF';
  sound.setDistanceModel('linear');
  sound.setRefDistance(SPEAKER_REF_DISTANCE);
  sound.setMaxDistance(SPEAKER_COVERAGE_DISTANCE);
  sound.setRolloffFactor(SPEAKER_ROLLOFF);
  const level = audioListener.context.createGain();
  sound.setFilter(level);
  sound.gain.gain.value = 0;
  sound.position.copy(rig.driver);
  rig.group.add(sound);
  scene.add(rig.group);
  Object.assign(rig, { sound, level, volume: 0, index: null });
  destruction.registerSpeaker(rig, () => {
    rig.shade.visible = rig.base.visible;
    brokenSpeakers.set(rig.index, rig.base.visible ? 'speaker' : 'base');
    // Cut only this outlet. Leave the shared track running in sync for the
    // next room, including when the horror mix replaces its source node.
    setSpeakerVolume(rig, 0, .008);
  });
}

const sourcePosition = new THREE.Vector3();
let firstSpeakerIndex = null;
function updateSpeakerPool() {
  if (!speakerRigs.length) return;
  const nearestIndex = nearestSpeakerIndexForZ(camera.position.z);
  const firstIndex = Math.max(0, nearestIndex - 1);
  if (firstSpeakerIndex !== firstIndex) {
    firstSpeakerIndex = firstIndex;
    for (let i = firstIndex; i < firstIndex + SPEAKER_POOL_SIZE; i++) {
      const rig = speakerRigs[i % SPEAKER_POOL_SIZE];
      if (rig.index !== i) setSpeakerRigIndex(rig, i);
    }
  }

  // Coverage is measured along the hall. The panner adds natural 3D
  // attenuation inside that cell; its non-zero edge gain avoids a silent seam.
  const nearestDistance = Math.abs(camera.position.z - speakerZForIndex(nearestIndex));
  const activeIndex = nearestDistance <= SPEAKER_COVERAGE_DISTANCE ? nearestIndex : null;
  for (const rig of speakerRigs) {
    if (rig.index !== activeIndex || !rig.speaker.visible) {
      setSpeakerVolume(rig, 0);
      continue;
    }
    rig.sound.getWorldPosition(sourcePosition);
    const distance = camera.position.distanceTo(sourcePosition);
    const near = 1 - THREE.MathUtils.smoothstep(distance, .8, 7);
    const volume = MUSEUM_MUSIC_VOLUME * (1 + near * .6);
    setSpeakerVolume(rig, volume);
  }
}

function buildSpeakerPool() {
  if (speakerRigs.length || !makeSpeakerModel) return;
  for (let i = 0; i < SPEAKER_POOL_SIZE; i++) makeSpeakerRig();
  updateSpeakerPool();
}

function reportMuseumTrackFailure(error) {
  if (museumTrackWarningShown) return;
  museumTrackWarningShown = true;
  console.info(`Exhibition music is unavailable. Add the MP3 at ${MUSEUM_MUSIC_URL}.`, error);
}

function connectMuseumTrack() {
  if (museumTrackNode) return;
  museumTrackNode = audioListener.context.createMediaElementSource(museumTrack);
  for (const rig of speakerRigs) rig.sound.setNodeSource(museumTrackNode);
  if (museumHorror?.active) void enableHorrorMusic();
}

function startMuseumTrack() {
  let resumePromise;
  try {
    resumePromise = audioListener.context.resume();
  } catch (error) {
    reportMuseumTrackFailure(error);
    return;
  }
  if (museumTrackStarting || !museumTrack.paused) {
    if (resumePromise) resumePromise.catch(reportMuseumTrackFailure);
    return;
  }
  museumTrackStarting = true;
  try {
    connectMuseumTrack();
    const playPromise = museumTrack.play();
    Promise.all([resumePromise, playPromise].filter(Boolean))
      .catch(reportMuseumTrackFailure)
      .finally(() => { museumTrackStarting = false; });
  } catch (error) {
    museumTrackStarting = false;
    reportMuseumTrackFailure(error);
  }
}

function prewarmMuseumTrack() {
  museumTrack.preload = 'auto';
  museumTrack.load();
}

function frameMetricsForScale(scale) {
  if (scale >= LARGE_ART_SCALE_THRESHOLD) {
    return { depth: LARGE_ART_FRAME_DEPTH, artZ: LARGE_ART_FRAME_ART_Z };
  }
  return { depth: FRAME_DEPTH, artZ: FRAME_ART_Z };
}

function frameXForSide(side, metrics) {
  return side * HALL_HALF_WIDTH + (-side) * (metrics.depth / 2 - 0.012);
}

function pictureXForFrame(side, frameX, metrics) {
  return frameX + (-side) * metrics.artZ;
}

function makeTieredFrameGeometry(outerW, outerH, insetOuterW, insetOuterH, openingW, openingH, metrics) {
  const outerFrontZ = metrics.depth * 0.575;
  const insetFrontZ = metrics.artZ + 0.004;
  const backZ = -Math.max(metrics.depth * 0.34, 0.026);
  const positions = [];
  const normals = [];
  const uvs = [];
  const colors = [];
  const champagne = new THREE.Color(0xffffff);
  const ebony = new THREE.Color(0x484343);
  let finish = ebony;

  function uvForPoint(p, normal) {
    const ax = Math.abs(normal[0]);
    const ay = Math.abs(normal[1]);
    const az = Math.abs(normal[2]);
    if (az >= ax && az >= ay) return [p[0] * 0.55 + 0.5, p[1] * 0.55 + 0.5];
    if (ax >= ay) return [p[1] * 0.55 + 0.5, p[2] * 3.2 + 0.5];
    return [p[0] * 0.55 + 0.5, p[2] * 3.2 + 0.5];
  }

  function addTriangle(a, b, c) {
    const ab = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const ac = new THREE.Vector3(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
    const n = ab.cross(ac).normalize().toArray();
    for (const p of [a, b, c]) {
      positions.push(p[0], p[1], p[2]);
      colors.push(finish.r, finish.g, finish.b);
      normals.push(n[0], n[1], n[2]);
      uvs.push(...uvForPoint(p, n));
    }
  }

  function addQuad(a, b, c, d) {
    addTriangle(a, b, c);
    addTriangle(a, c, d);
  }

  function addFlatRing(ow, oh, iw, ih, z, rear = false) {
    // Mitred corners share the exact endpoints of the outer and inner walls.
    const corners = (w, h) => [
      [-w / 2, -h / 2, z], [w / 2, -h / 2, z], [w / 2, h / 2, z], [-w / 2, h / 2, z],
    ];
    const outer = corners(ow, oh), inner = corners(iw, ih);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      if (rear) addQuad(inner[i], inner[j], outer[j], outer[i]);
      else addQuad(outer[i], outer[j], inner[j], inner[i]);
    }
  }

  function addBoundaryWalls(w, h, z0, z1, outward) {
    const x0 = -w / 2, x1 = w / 2, y0 = -h / 2, y1 = h / 2;
    if (outward) {
      addQuad([x1, y1, z0], [x0, y1, z0], [x0, y1, z1], [x1, y1, z1]);
      addQuad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]);
      addQuad([x0, y1, z0], [x0, y0, z0], [x0, y0, z1], [x0, y1, z1]);
      addQuad([x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]);
      return;
    }
    addQuad([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]);
    addQuad([x1, y0, z0], [x0, y0, z0], [x0, y0, z1], [x1, y0, z1]);
    addQuad([x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1]);
    addQuad([x1, y1, z0], [x1, y0, z0], [x1, y0, z1], [x1, y1, z1]);
  }

  addFlatRing(outerW, outerH, insetOuterW, insetOuterH, outerFrontZ);
  addFlatRing(outerW, outerH, openingW, openingH, backZ, true);
  finish = champagne;
  addFlatRing(insetOuterW, insetOuterH, openingW, openingH, insetFrontZ);
  addBoundaryWalls(outerW, outerH, backZ, outerFrontZ, true);
  addBoundaryWalls(insetOuterW, insetOuterH, insetFrontZ, outerFrontZ, false);
  addBoundaryWalls(openingW, openingH, backZ, insetFrontZ, false);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

function frameBorder(height) {
  return THREE.MathUtils.clamp(height * 0.026, 0.027, 0.046);
}

function resizePictureFrame(frame, artW, artH, metrics = frameMetricsForScale(0), cacheKey = 'placeholder') {
  const border = frameBorder(artH);
  const inset = Math.max(border * 0.30, 0.012);
  const outerBand = Math.max(border - inset, 0.015);
  const artOverlap = 0.003;
  const innerOuterW = artW + inset * 2;
  const innerOuterH = artH + inset * 2;
  const outerW = innerOuterW + outerBand * 2;
  const outerH = innerOuterH + outerBand * 2;
  const openingW = Math.max(artW - artOverlap * 2, artW * 0.92);
  const openingH = Math.max(artH - artOverlap * 2, artH * 0.92);
  const geometryKey = `${cacheKey}:${artW.toFixed(4)}:${artH.toFixed(4)}:${metrics.depth.toFixed(4)}:${metrics.artZ.toFixed(4)}`;
  let geometry = pictureFrameGeometryCache.get(geometryKey);
  if (!geometry) {
    geometry = makeTieredFrameGeometry(outerW, outerH, innerOuterW, innerOuterH, openingW, openingH, metrics);
    pictureFrameGeometryCache.set(geometryKey, geometry);
  }
  let mesh = frame.userData.frameMesh;
  if (!mesh) {
    mesh = new THREE.Mesh(geometry, mats.pictureFrame);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    frame.userData.frameMesh = mesh;
    frame.add(mesh);
  } else if (mesh.geometry !== geometry) {
    mesh.geometry = geometry;
  }
}

function makePictureFrame(x, y, z, ry) {
  const frame = new THREE.Group();
  frame.position.set(x, y, z);
  frame.rotation.y = ry;
  resizePictureFrame(frame, 2, ART_H, frameMetricsForScale(0));
  return frame;
}

function artworkGeometryFor(cacheKey, width, height) {
  const geometryKey = `${cacheKey}:${width.toFixed(4)}:${height.toFixed(4)}`;
  let geometry = artworkGeometryCache.get(geometryKey);
  if (!geometry) {
    geometry = new THREE.PlaneGeometry(width, height);
    artworkGeometryCache.set(geometryKey, geometry);
  }
  return geometry;
}

async function normalizeImageBlobType(blob) {
  const bytes = new Uint8Array(await blob.slice(0, 12).arrayBuffer());
  const isWebP = bytes.length >= 12
    && String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF'
    && String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP';
  if (isWebP && blob.type !== 'image/webp') return new Blob([blob], { type: 'image/webp' });
  return blob;
}

async function galleryImageSource(url, imageIndex) {
  if (!('caches' in window)) return { url, blob: null };
  try {
    const cache = await caches.open(GALLERY_CACHE);
    let response = await cache.match(url);
    if (!response) {
      response = await fetch(url);
      if (!response.ok) return { url: IMAGES[imageIndex], blob: null };
      void cache.put(url, response.clone()).catch(() => {});
    }
    const blob = await normalizeImageBlobType(await response.blob());
    return { url, blob };
  } catch {
    return { url, blob: null };
  }
}

async function decodeGalleryTexture(source) {
  if (source.blob && typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(source.blob, {
        imageOrientation: 'flipY',
        premultiplyAlpha: 'none',
      });
      const texture = new THREE.Texture(bitmap);
      texture.flipY = false;
      texture.needsUpdate = true;
      texture.userData.imageBitmap = bitmap;
      return texture;
    } catch {}
  }

  let loadUrl = source.url;
  let objectUrl = null;
  if (source.blob) {
    objectUrl = URL.createObjectURL(source.blob);
    loadUrl = objectUrl;
  }
  return new Promise(resolve => {
    const finish = texture => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      resolve(texture);
    };
    texLoader.load(loadUrl, finish, undefined, () => finish(null));
  });
}

function disposeGalleryTexture(texture) {
  texture?.userData?.imageBitmap?.close?.();
  texture?.dispose();
}

function scheduleTextureUpload(imageIndex, texture) {
  if (contextLost) return Promise.resolve(false);
  if (typeof renderer.initTexture !== 'function') return Promise.resolve(true);
  if (!looping) {
    try {
      renderer.initTexture(texture);
      return Promise.resolve(true);
    } catch {
      return Promise.resolve(false);
    }
  }
  return new Promise(resolve => {
    textureUploadQueue.push({ imageIndex, texture, queuedAt: performance.now(), resolve });
  });
}

function processTextureUploadQueue(frameStartedAt) {
  if (!textureUploadQueue.length) return;
  const now = performance.now();
  if (now - lastTextureUpload < TEXTURE_UPLOAD_MIN_INTERVAL_MS) return;
  const next = textureUploadQueue[0];
  const waited = now - next.queuedAt;
  const frameWork = now - frameStartedAt;
  if (frameWork > TEXTURE_UPLOAD_FRAME_BUDGET_MS && waited < TEXTURE_UPLOAD_MAX_WAIT_MS) return;

  textureUploadQueue.shift();
  lastTextureUpload = now;
  try {
    renderer.initTexture(next.texture);
    if (PERF_AUTOWALK) perfTextureUploads++;
    next.resolve(true);
  } catch {
    next.resolve(false);
  }
}

function loadTexture(i) {
  if (texCache[i]) return Promise.resolve(texCache[i]);
  if (textureLoads[i]) return textureLoads[i];
  const promise = galleryImageSource(TEXTURE_IMAGES[i] || IMAGES[i], i)
    .then(decodeGalleryTexture)
    .then(async (tex) => {
      if (!tex) {
        texCache[i] = null;
        return null;
      }
      if (!IMAGE_META[i].width || !IMAGE_META[i].height) {
        IMAGE_META[i] = { width: tex.image.width, height: tex.image.height };
      }
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
      const uploaded = await scheduleTextureUpload(i, tex);
      if (!uploaded) {
        disposeGalleryTexture(tex);
        return null;
      }
      texCache[i] = tex;
      textureLastUsed[i] = performance.now();
      return tex;
    }).finally(() => {
    if (textureLoads[i] === promise) textureLoads[i] = null;
  });
  textureLoads[i] = promise;
  return promise;
}

async function loadTextureIndices(indices, onProgress, onTextureReady) {
  let cursor = 0;
  const worker = async () => {
    while (cursor < indices.length) {
      if (museumHorror?.active) break;
      const imageIndex = indices[cursor++];
      const texture = await loadTexture(imageIndex);
      if (texture && onTextureReady) onTextureReady(imageIndex, texture);
      if (onProgress) onProgress();
    }
  };
  const workerCount = Math.min(TEXTURE_LOAD_CONCURRENCY, indices.length);
  await Promise.all(Array.from({ length: workerCount }, worker));
}

function preloadInitialTextures(onProgress) {
  const count = Math.min(INITIAL_TEXTURE_COUNT, IMAGES.length);
  const start = Math.min(INITIAL_TEXTURE_START, Math.max(0, IMAGES.length - count));
  const indices = Array.from({ length: count }, (_, i) => start + i);
  return loadTextureIndices(indices, onProgress);
}

function fitArtwork(pic, frame, tex, imageIndex) {
  const meta = IMAGE_META[imageIndex % IMAGE_META.length];
  const sourceWidth = meta?.width || tex?.image?.width;
  const sourceHeight = meta?.height || tex?.image?.height;
  if (!sourceWidth || !sourceHeight) return;
  const ar = sourceWidth / sourceHeight;
  // Size from the decoded print, independent of file format and compression.
  // Keep small studies legible, and leave clearance above the title plaque.
  const scale = THREE.MathUtils.clamp(Math.sqrt(Math.max(sourceWidth, sourceHeight) / 1600), 0.55, 1);
  const metrics = frameMetricsForScale(scale);
  let h = ART_H * scale, w = h * ar;
  const maxW = ART_MAX_W * scale;
  if (w > maxW) { w = maxW; h = w / ar; }
  const layoutKey = `${imageIndex}:${w.toFixed(4)}:${h.toFixed(4)}:${scale}`;
  const slot = pic.userData.slot;
  if (slot?.layoutKey === layoutKey) return;
  const geometry = artworkGeometryFor(layoutKey, w, h);
  if (pic.geometry !== geometry) pic.geometry = geometry;
  resizePictureFrame(frame, w, h, metrics, layoutKey);
  if (slot) {
    slot.layoutKey = layoutKey;
    const frameX = frameXForSide(slot.side, metrics);
    slot.frame.position.x = frameX;
    slot.pic.position.x = pictureXForFrame(slot.side, frameX, metrics);
    Object.assign(slot, slot.resizeDisplay(w / ART_MAX_W, h / ART_H));
    resizePictureLight(slot, w, h);
    const border = frameBorder(h);
    slot.shadow.scale.set(w + 2 * border + 0.32, h + 2 * border + 0.32, 1);
    plaques.layout(slot, w, border);
    slot.titlePlaque.position.y = ART_Y - h / 2 - border - 0.15;
  }
}

function showArtworkTexture(slot, tex, imageIndex) {
  if (museumHorror?.active) {
    fitArtwork(slot.pic, slot.frame, tex, imageIndex);
    museumHorror.applySlot(slot);
    requestSceneFrame();
    return;
  }
  const hadMap = Boolean(slot.pic.material.map);
  slot.pic.material.map = tex;
  slot.pic.material.color.setHex(0xffffff);
  if (!hadMap) slot.pic.material.needsUpdate = true;
  textureLastUsed[imageIndex] = performance.now();
  fitArtwork(slot.pic, slot.frame, tex, imageIndex);
  requestSceneFrame();
}

function showArtworkPlaceholder(slot) {
  if (museumHorror?.active) { museumHorror.applySlot(slot); requestSceneFrame(); return; }
  const hadMap = Boolean(slot.pic.material.map);
  slot.pic.material.map = null;
  slot.pic.material.color.setHex(0x263248);
  if (hadMap) slot.pic.material.needsUpdate = true;
  requestSceneFrame();
}

function setArtTexture(slot, imageIndex) {
  destruction.resetSlot(slot);
  const cacheIndex = imageIndex % IMAGES.length;
  slot.imageIndex = cacheIndex;
  plaques.bind(slot, decodeURIComponent(IMAGES[cacheIndex].split('/').pop()));
  const tex = texCache[cacheIndex];
  if (tex) showArtworkTexture(slot, tex, cacheIndex);
  else {
    fitArtwork(slot.pic, slot.frame, tex, cacheIndex);
    showArtworkPlaceholder(slot);
  }
}

// A shared soft contact shadow on the wall, separate from the physical frame.
// World-space padding keeps the penumbra the same width for every print size.
const shadowQuad = new THREE.PlaneGeometry();
const frameShadow = new THREE.ShaderMaterial({
  vertexShader: `
    varying vec2 offset;
    varying vec2 halfSize;
    void main() {
      vec2 size = vec2(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz));
      halfSize = size * 0.5 - 0.16;
      offset = position.xy * size;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: `
    varying vec2 offset;
    varying vec2 halfSize;
    void main() {
      float contact = length(max(abs(offset) - halfSize, 0.0));
      float shadowDistance = length(max(abs(offset + vec2(0.0, 0.068)) - halfSize, 0.0));
      float shade = 0.44 * exp(-54.0 * contact) + 0.36 * (1.0 - smoothstep(0.0, 0.084, shadowDistance));
      gl_FragColor = vec4(0.0, 0.0, 0.0, shade * (1.0 - smoothstep(16.0, 40.0, gl_FragCoord.z / gl_FragCoord.w)));
    }`,
  transparent: true, depthWrite: false,
});

function makeArtwork(parent, side, localZ, imageIndex, createDisplay) {
  const ry = side > 0 ? -Math.PI / 2 : Math.PI / 2;
  const metrics = frameMetricsForScale(0);
  const frameX = frameXForSide(side, metrics);
  const picX = pictureXForFrame(side, frameX, metrics);

  const frame = makePictureFrame(frameX, ART_Y, localZ, ry);
  parent.add(frame);

  const pic = new THREE.Mesh(
    artworkGeometryFor('placeholder', 2, ART_H),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.90, metalness: 0.0 }));
  // Matte museum print response with subtle cotton-rag weave micro-texture
  // faded cleanly at distance to avoid moire, while keeping highlights faithful.
  pic.material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        float ragHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        #ifdef USE_MAP
          vec2 ragUv = vMapUv * 260.0;
          float ragFade = 1.0 - smoothstep(0.35, 1.35, length(fwidth(ragUv)));
          float ragWeave = (sin(ragUv.x * 6.283185) * sin(ragUv.y * 6.283185) * 0.5 + 0.5)
            * 0.65 + ragHash(floor(ragUv)) * 0.35;
          roughnessFactor = clamp(roughnessFactor + (ragWeave - 0.5) * 0.11 * ragFade, 0.78, 0.98);
        #endif`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        #ifdef USE_MAP
          if (ragFade > 0.01) {
            vec3 rdp1 = dFdx(-vViewPosition), rdp2 = dFdy(-vViewPosition);
            vec2 rduv1 = dFdx(vMapUv), rduv2 = dFdy(vMapUv);
            vec3 rs = cross(rdp2, normal), rt = cross(normal, rdp1);
            vec3 rT = rs * rduv1.x + rt * rduv2.x;
            vec3 rB = rs * rduv1.y + rt * rduv2.y;
            float rInv = inversesqrt(max(1e-18, max(dot(rT, rT), dot(rB, rB))));
            vec2 rBump = vec2(cos(ragUv.x * 6.283185), cos(ragUv.y * 6.283185)) * (0.045 * ragFade);
            normal = normalize(normal + (rT * rBump.x + rB * rBump.y) * rInv);
          }
        #endif`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        vec3 printIllumination = reflectedLight.directDiffuse / max(diffuseColor.rgb, vec3(0.0001));
        reflectedLight.directDiffuse = diffuseColor.rgb * (1.0 - exp(-printIllumination * 1.6));
        reflectedLight.indirectDiffuse += diffuseColor.rgb * 0.16;
        reflectedLight.directSpecular *= 0.14;
      `);
  };
  pic.material.customProgramCacheKey = () => 'museum-rag-print';
  pic.receiveShadow = true;
  pic.position.set(picX, ART_Y, localZ);
  pic.rotation.y = ry;
  pic.userData.pickable = true;
  parent.add(pic);
  artMeshes.push(pic);

  const shadow = new THREE.Mesh(shadowQuad, frameShadow);
  shadow.scale.set(2.4, ART_H + 0.4, 1);
  shadow.position.set(side * (HALL_HALF_WIDTH - 0.005), ART_Y, localZ);
  shadow.rotation.y = ry;
  shadow.renderOrder = 7;
  parent.add(shadow);
  const slot = { pic, frame, shadow, parent, side, fixtures: [],
    resizeDisplay: createDisplay(side, localZ) };
  pic.userData.slot = slot;
  plaques.attach(slot, architecture.materials);
  plaques.layout(slot, 2, 0.062);
  artMeshes.push(slot.plaque);
  Object.assign(slot, slot.resizeDisplay(2 / ART_MAX_W, 1));
  resizePictureLight(slot, 2, ART_H);
  setArtTexture(slot, imageIndex);
  destruction.registerSlot(slot);
  return slot;
}

function alignObjectToVector(obj, from, to) {
  obj.quaternion.setFromUnitVectors(from, to.clone().normalize());
}

function makeRod(start, end, radius, material) {
  const dir = end.clone().sub(start);
  const key = radius.toFixed(4);
  let geometry = rodGeometryCache.get(key);
  if (!geometry) {
    geometry = new THREE.CylinderGeometry(radius, radius, 1, 14);
    rodGeometryCache.set(key, geometry);
  }
  const rod = new THREE.Mesh(geometry, material);
  rod.userData.radius = radius;
  rod.scale.y = Math.max(dir.length(), 0.001);
  rod.position.copy(start).addScaledVector(dir, 0.5);
  alignObjectToVector(rod, new THREE.Vector3(0, 1, 0), dir);
  return rod;
}

function updateRod(rod, start, end) {
  const dir = end.clone().sub(start);
  rod.scale.y = Math.max(dir.length(), 0.001);
  rod.position.copy(start).addScaledVector(dir, 0.5);
  alignObjectToVector(rod, new THREE.Vector3(0, 1, 0), dir);
}

function makePictureLight(parent, side) {
  const group = new THREE.Group();
  parent.add(group);

  // Cast backplate and a continuous bent brass arm. All lamps use one
  // profile. Adjust its reach in X without stretching the head or optics.
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.066, 0.248, 0.086), architecture.materials.projector);
  let arch = rodGeometryCache.get('arch');
  if (!arch) {
    const curve = new THREE.CubicBezierCurve3(
      new THREE.Vector3(0, -0.06, 0), new THREE.Vector3(0, 0.66, 0),
      new THREE.Vector3(1, 0.55, 0), new THREE.Vector3(1, 0.18, 0));
    arch = new THREE.TubeGeometry(curve, 28, 0.017, 10);
    rodGeometryCache.set('arch', arch);
  }
  const armA = new THREE.Mesh(arch, mats.frame);
  const armB = makeRod(new THREE.Vector3(), new THREE.Vector3(0, 1, 0), 0.02, mats.frame);
  const knuckle = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.088, 20), mats.frame);
  knuckle.rotation.x = Math.PI / 2;

  // Stepped rear heat sink, bevelled barrel, recessed reflector and dark snoot.
  const profile = [[0,-109],[43,-109],[52,-101],[52,-94],[48,-93],[48,-89],
    [53,-88],[53,-81],[48,-80],[48,-76],[55,-75],[58,-69],[58,46],
    [56,48],[56,52],[58,54],[58,103],[56,106],[51,106],[49,101],[44,72],[0,72]];
  const head = new THREE.Mesh(new THREE.LatheGeometry(profile.map(([r,y]) =>
    new THREE.Vector2(r * 0.001, y * 0.001)), 28), architecture.materials.projector);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.056, 0.002, 6, 28), mats.frame);
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.043, 28), mats.pictureLight);
  const glow = new THREE.Mesh(new THREE.RingGeometry(0.044, 0.047, 28), mats.frame);
  enableBloomLayer(lens);
  group.add(base, armA, armB, knuckle, head, rim, lens, glow);

  const wash = new THREE.Mesh(new THREE.PlaneGeometry(LIGHT_WASH_WIDTH, LIGHT_WASH_HEIGHT), mats.pictureLightWash);
  wash.renderOrder = 6;
  group.add(wash);

  const fixture = {
    group, base, armA, armB, knuckle, glow, lens, head, rim, wash, parent, side, size: 1,
    lightActive: false,
    lightLocalPosition: new THREE.Vector3(),
    targetLocalPosition: new THREE.Vector3(),
    worldLightPosition: new THREE.Vector3(),
    worldTargetPosition: new THREE.Vector3(),
    spotIntensity: 0,
    spotDistance: 0.01,
    spotAngle: Math.PI / 6.5,
    spotPenumbra: 0.5,
    spotDecay: 2,
    distanceSq: Infinity,
  };
  pictureLightFixtures.push(fixture);
  return fixture;
}

const MAX_SHADOW_SPOT_LIGHTS = 4;
let lastShadowSignature = '';

function ensurePictureSpotPool() {
  while (pictureSpotPool.length < MAX_REAL_SPOT_LIGHTS) {
    const spot = new THREE.SpotLight(0xffefd9, 0, 0.01, Math.PI / 6.5, 0.5, 2);
    const target = new THREE.Object3D();
    spot.target = target;
    const castsShadow = pictureSpotPool.length < MAX_SHADOW_SPOT_LIGHTS;
    spot.castShadow = castsShadow;
    if (castsShadow) {
      spot.shadow.mapSize.set(512, 512);
      spot.shadow.bias = -0.0005;
      spot.shadow.normalBias = 0.018;
      spot.shadow.radius = 2.6;
      spot.shadow.camera.near = 0.25;
      spot.shadow.camera.far = 5.0;
    }
    spot.visible = true; // keep the shader light count stable: the pool size is the hard cap.
    scene.add(spot, target);
    pictureSpotPool.push({ spot, target });
  }
}

function updatePictureSpotPool() {
  ensurePictureSpotPool();
  for (const chunk of chunks) {
    for (const slot of chunk.slots) {
      slot.shadow.visible = slot.frame.visible;
      if (slot.standShadow) slot.standShadow.visible = slot.stand.visible;
    }
  }
  const activeFixtures = [];
  camera.updateMatrixWorld();

  for (const fixture of pictureLightFixtures) {
    if (!fixture.lightActive || !fixture.group.visible || !fixture.parent.visible || (fixture.horrorGain !== undefined && fixture.horrorGain < .1)) continue;
    // Hall chunks only translate along Z. Adding the parent translation gives
    // the exact same world position without walking the scene graph twice for
    // every one of the 160 picture-light fixtures on every frame.
    fixture.worldLightPosition.copy(fixture.lightLocalPosition).add(fixture.parent.position);
    fixture.worldTargetPosition.copy(fixture.targetLocalPosition).add(fixture.parent.position);
    fixture.distanceSq = fixture.worldLightPosition.distanceToSquared(camera.position);
    activeFixtures.push(fixture);
  }
  activeFixtures.sort((a, b) => a.distanceSq - b.distanceSq);

  let shadowSignature = destruction.count > 0 ? 'debris' : '';
  for (let i = 0; i < pictureSpotPool.length; i++) {
    const pooled = pictureSpotPool[i];
    const fixture = activeFixtures[i];
    if (!fixture) {
      pooled.spot.intensity = 0;
      pooled.spot.distance = 0.01;
      pooled.spot.position.copy(camera.position);
      pooled.target.position.set(camera.position.x, camera.position.y, camera.position.z - 1);
      continue;
    }
    pooled.spot.intensity = fixture.spotIntensity * (fixture.horrorGain ?? 1);
    pooled.spot.color.setHex(museumHorror?.active ? 0xd8d0bb : 0xffefd9);
    pooled.spot.distance = fixture.spotDistance;
    pooled.spot.angle = fixture.spotAngle;
    pooled.spot.penumbra = fixture.spotPenumbra;
    pooled.spot.decay = fixture.spotDecay;
    pooled.spot.position.copy(fixture.worldLightPosition);
    pooled.target.position.copy(fixture.worldTargetPosition);
    if (i < MAX_SHADOW_SPOT_LIGHTS) {
      shadowSignature += `|${fixture.worldLightPosition.x.toFixed(2)},${fixture.worldLightPosition.y.toFixed(2)},${fixture.worldLightPosition.z.toFixed(2)},${fixture.spotAngle.toFixed(3)},${pooled.spot.intensity.toFixed(1)}`;
    }
  }
  // Only re-render shadow maps when the nearest hero lights change or debris moves,
  // avoiding redundant shadow passes on bloom and planar reflection draws.
  if (destruction.count > 0 || shadowSignature !== lastShadowSignature) {
    lastShadowSignature = shadowSignature;
    renderer.shadowMap.needsUpdate = true;
  }
}

function pictureLightOffsets(artW, count) {
  if (count <= 1) return [0];
  const spacing = THREE.MathUtils.clamp(artW * 0.48, 0.38, 1.32);
  return [-spacing / 2, spacing / 2];
}

function ensurePictureLightFixtures(slot) {
  while (slot.fixtures.length < LIGHT_FIXTURES_PER_SLOT) {
    slot.fixtures.push(makePictureLight(slot.parent, slot.side));
  }
}

// Use short sections along the arch so the opening below it stays clear.
// The boxes are in the fixture group's coordinates until it comes loose.
function fixtureBoxes(fixture) {
  const boxes = [];
  function enclose(a, b, r) {
    boxes.push({
      x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2,
      hx: Math.abs(b.x - a.x) / 2 + r, hy: Math.abs(b.y - a.y) / 2 + r, hz: Math.abs(b.z - a.z) / 2 + r,
    });
  }
  const { base, armA, head } = fixture;
  // Account for the recessed fastener and sample the tight bend at the cap.
  boxes.push({ ...base.position, hx: 0.023, hy: 0.124, hz: 0.043 });
  armA.updateMatrix();
  const path = armA.geometry.parameters.path;
  let from = path.getPoint(0).applyMatrix4(armA.matrix);
  for (const t of [0.041, 0.09, 0.17, 0.26, 0.36, 0.5, 0.64, 0.75, 0.86, 0.93, 1]) {
    const to = path.getPoint(t).applyMatrix4(armA.matrix);
    enclose(from, to, 0.017);
    from = to;
  }
  const axis = new THREE.Vector3(0, 0.06, 0).applyQuaternion(head.quaternion);
  enclose(head.position.clone().sub(axis), head.position.clone().add(axis), 0.058);
  return boxes;
}

function positionPictureLightFixture(slot, fixture, artW, artH, zOffset, count, active) {
  if (fixture.broken) return;
  fixture.group.visible = fixture.lightActive = active;
  if (!active) return;
  const side = fixture.side;
  const z = slot.frame.position.z + zOffset;
  const wallSurfaceX = side * HALL_HALF_WIDTH;
  const { reach, top, targetY, angle } = pictureAim(artW / count, artH, slot.pic.position.y, ART_H);
  const mountX = wallSurfaceX + side * 0.272;
  const joint = new THREE.Vector3(mountX - side * reach, top + 0.18, z);
  const targetPoint = fixture.targetLocalPosition.set(slot.pic.position.x, targetY, z);
  const aim = targetPoint.clone().sub(joint).normalize();
  fixture.base.position.set(mountX, top - 0.185, z);
  updateRod(fixture.armB, fixture.base.position, new THREE.Vector3(mountX, top - 0.059, z));
  fixture.armA.position.set(mountX, top, z);
  fixture.armA.rotation.y = side > 0 ? Math.PI : 0;
  fixture.armA.scale.x = reach;
  fixture.knuckle.position.copy(joint);
  fixture.head.position.copy(joint).addScaledVector(aim, 0.118);
  alignObjectToVector(fixture.head, new THREE.Vector3(0, 1, 0), aim);
  fixture.boxes = fixtureBoxes(fixture);
  for (const [part, distance] of [[fixture.rim, 0.05], [fixture.lens, 0.074], [fixture.glow, 0.088]]) {
    part.position.copy(fixture.head.position).addScaledVector(aim, distance);
    alignObjectToVector(part, new THREE.Vector3(0, 0, 1), aim);
  }
  fixture.lightLocalPosition.copy(fixture.lens.position);
  fixture.spotIntensity = (count === 2 ? 12 : 17) * (0.65 + 0.35 * artH / ART_H);
  fixture.spotDistance = 4.6;
  fixture.spotAngle = angle;
  fixture.spotPenumbra = 0.66;
  fixture.spotDecay = 2;
  fixture.wash.visible = active;
  fixture.wash.position.set(wallSurfaceX - side * 0.006, targetPoint.y, targetPoint.z);
  fixture.wash.rotation.set(0, side > 0 ? -Math.PI / 2 : Math.PI / 2, 0);
  fixture.wash.scale.set(
    (artW / count + 0.82) / LIGHT_WASH_WIDTH,
    THREE.MathUtils.clamp((artH / ART_H) * (count > 1 ? 0.92 : 1), 0.5, 1.1),
    1,
  );
}

function resizePictureLight(slot, artW, artH) {
  const count = artW > 1.34 ? 2 : 1;
  ensurePictureLightFixtures(slot);
  const offsets = pictureLightOffsets(artW, count);
  for (let i = 0; i < slot.fixtures.length; i++) {
    positionPictureLightFixture(slot, slot.fixtures[i], artW, artH, offsets[i] || 0, count, i < count);
  }
}

function makeChunk(z, slotOffset) {
  const group = new THREE.Group();
  group.position.z = z;
  scene.add(group);
  const createDisplay = architecture.attachChunk(group);
  const slots = [];
  for (let k = 0; k < ART_PER_SIDE; k++) {
    const localZ = -((k + 0.5) * ART_SPACING);
    slots.push(makeArtwork(group, -1, localZ, slotOffset + slots.length, createDisplay));
    slots.push(makeArtwork(group, 1, localZ, slotOffset + slots.length, createDisplay));
  }
  return { group, slots };
}
function buildMovingFloor() {
  floorRig = architecture.makeFloor(FLOOR_LEN);
}
function buildRearWall() {
  rearWall = architecture.makeRearWall();
}

function positionRearWall() {
  if (!rearWall || chunks.length === 0) return;
  rearWall.position.z = Math.max(...chunks.map(chunk => chunk.group.position.z));
  destruction.syncHall(chunks, rearWall.position.z);
}

function reserveChunkRetarget(chunk) {
  if (chunk.pendingRetarget) return chunk.pendingRetarget;
  destruction.resetChunk(chunk);
  const plan = {
    indices: chunk.slots.map(() => nextImageIndex++),
    cursor: 0,
  };
  chunk.pendingRetarget = plan;
  chunkRetargetQueue.push(chunk);
  return plan;
}

function removeChunkRetargetFromQueue(chunk) {
  const queueIndex = chunkRetargetQueue.indexOf(chunk);
  if (queueIndex >= 0) chunkRetargetQueue.splice(queueIndex, 1);
}

function processChunkRetargetQueue(frameStartedAt) {
  if (museumHorror?.active) return false;
  while (chunkRetargetQueue.length && !chunkRetargetQueue[0].pendingRetarget) {
    chunkRetargetQueue.shift();
  }
  const chunk = chunkRetargetQueue[0];
  if (!chunk) return false;
  if (performance.now() - frameStartedAt > CHUNK_RETARGET_FRAME_BUDGET_MS) return false;

  const plan = chunk.pendingRetarget;
  setArtTexture(chunk.slots[plan.cursor], plan.indices[plan.cursor]);
  plan.cursor++;
  if (plan.cursor >= chunk.slots.length) chunkRetargetQueue.shift();
  return true;
}

function finishChunkRetarget(chunk) {
  const plan = reserveChunkRetarget(chunk);
  removeChunkRetargetFromQueue(chunk);
  while (plan.cursor < chunk.slots.length) {
    setArtTexture(chunk.slots[plan.cursor], plan.indices[plan.cursor]);
    plan.cursor++;
  }
  chunk.pendingRetarget = null;
  if (PERF_AUTOWALK) perfChunkRetargets++;
}

function prepareHiddenRearChunk(playerZ) {
  let rearChunk = null;
  for (const chunk of chunks) {
    if (!rearChunk || chunk.group.position.z > rearChunk.group.position.z) rearChunk = chunk;
  }
  if (rearChunk && rearChunk.group.position.z - playerZ >= CHUNK_RETARGET_PREPARE_DISTANCE) {
    reserveChunkRetarget(rearChunk);
  }
}

function buildHall() {
  nextImageIndex = 0;
  ensurePictureSpotPool();
  buildMovingFloor();
  for (let i = 0; i < POOL; i++) {
    const chunk = makeChunk(REAR_WALL_OFFSET - (i + 1) * CHUNK_LEN, nextImageIndex);
    nextImageIndex += chunk.slots.length;
    chunks.push(chunk);
  }
  buildSpeakerPool();
  buildRearWall();
  positionRearWall();
}

function recycleChunks() {
  const playerZ = camera.position.z;
  if (floorRig) {
    floorRig.position.z = playerZ;
  }

  if (museumHorror?.active) return;

  let leadingZ = Math.min(...chunks.map(chunk => chunk.group.position.z));
  let rearZ = Math.max(...chunks.map(chunk => chunk.group.position.z));
  prepareHiddenRearChunk(playerZ);
  while (playerZ - leadingZ < FORWARD_VIEW_BUFFER) {
    const rearChunk = chunks.find(chunk => chunk.group.position.z === rearZ);
    if (!rearChunk) break;
    finishChunkRetarget(rearChunk);
    rearChunk.group.position.z = leadingZ - CHUNK_LEN;
    leadingZ = rearChunk.group.position.z;
    rearZ = Math.max(...chunks.map(chunk => chunk.group.position.z));
  }

  const farBehind = playerZ + RECYCLE_BACK_BUFFER;
  for (const chunk of chunks) {
    if (chunk.group.position.z > farBehind && playerZ - leadingZ > FORWARD_VIEW_BUFFER + CHUNK_LEN) {
      finishChunkRetarget(chunk);
      chunk.group.position.z = leadingZ - CHUNK_LEN;
      leadingZ = chunk.group.position.z;
    }
  }
  positionRearWall();
}

const artWorldPos = new THREE.Vector3();
let titlesRefreshing = false;
async function refreshPlaqueTitles() {
  if (titlesRefreshing || document.hidden) return;
  titlesRefreshing = true;
  try {
    const summaries = await guestbook.refreshTitles(plaques.residentIds());
    summaries.forEach(summary => plaques.update(summary));
    if (summaries.length) requestSceneFrame();
  } catch { /* The gallery remains usable when its visitor service is offline. */ }
  finally { titlesRefreshing = false; }
}
setInterval(() => { if (entered) void refreshPlaqueTitles(); }, 30000);

function batchIndicesFor(imageIndex) {
  const start = Math.floor(imageIndex / STREAM_BATCH_SIZE) * STREAM_BATCH_SIZE;
  const end = Math.min(start + STREAM_BATCH_SIZE, IMAGES.length);
  return { start, indices: Array.from({ length: end - start }, (_, i) => start + i) };
}

function refreshArtworkSlots(indices) {
  for (const chunk of chunks) {
    for (const slot of chunk.slots) {
      if (!indices.has(slot.imageIndex)) continue;
      const tex = texCache[slot.imageIndex];
      if (tex) showArtworkTexture(slot, tex, slot.imageIndex);
    }
  }
}

function protectedTextureIndices() {
  const protectedIndices = new Set();
  destruction.protectTextures(protectedIndices);
  for (const chunk of chunks) {
    for (const slot of chunk.slots) {
      slot.pic.getWorldPosition(artWorldPos);
      const ahead = camera.position.z - artWorldPos.z;
      if (ahead >= -KEEP_BEHIND_DISTANCE && ahead <= PREFETCH_AHEAD_DISTANCE) {
        protectedIndices.add(slot.imageIndex);
      }
    }
  }
  return protectedIndices;
}

function evictDistantTextures(maxRemove = 1) {
  const residents = texCache
    .map((tex, i) => tex ? i : -1)
    .filter(i => i >= 0);
  if (residents.length <= MAX_RESIDENT_TEXTURES) return;

  const protectedIndices = protectedTextureIndices();
  const candidates = residents
    .filter(i => !protectedIndices.has(i) && !textureLoads[i])
    .sort((a, b) => (textureLastUsed[a] || 0) - (textureLastUsed[b] || 0));
  const removeCount = Math.min(residents.length - MAX_RESIDENT_TEXTURES, candidates.length, maxRemove);

  for (let n = 0; n < removeCount; n++) {
    const imageIndex = candidates[n];
    const texture = texCache[imageIndex];
    for (const chunk of chunks) {
      for (const slot of chunk.slots) {
        if (slot.pic.material.map === texture) showArtworkPlaceholder(slot);
      }
    }
    disposeGalleryTexture(texture);
    texCache[imageIndex] = null;
    textureLastUsed[imageIndex] = 0;
  }
}

async function drainStreamBatchQueue() {
  if (streamBatchWorkerActive) return;
  streamBatchWorkerActive = true;
  try {
    while (streamBatchQueue.length) {
      const { start, indices } = streamBatchQueue.shift();
      try {
        batchLastAttempt[start] = Date.now();
        const missing = indices.filter(i => !texCache[i] && !textureLoads[i]);
        await loadTextureIndices(missing, null, (imageIndex) => {
          refreshArtworkSlots(new Set([imageIndex]));
          evictDistantTextures(1);
        });
        evictDistantTextures(1);
      } finally {
        queuedBatchStarts.delete(start);
      }
    }
  } finally {
    streamBatchWorkerActive = false;
  }
}

function queueTextureBatch(imageIndex) {
  const { start, indices } = batchIndicesFor(imageIndex);
  if (!indices.some(i => !texCache[i])) return;
  if (queuedBatchStarts.has(start)) return;
  if (Date.now() - (batchLastAttempt[start] || 0) < BATCH_RETRY_DELAY_MS) return;
  queuedBatchStarts.add(start);
  streamBatchQueue.push({ start, indices });
  void drainStreamBatchQueue();
}

function updateTextureStreaming(force = false) {
  if (museumHorror?.active) return;
  if (!entered && !force) return;
  const now = performance.now();
  if (!force && now - lastStreamUpdate < STREAM_UPDATE_INTERVAL_MS) return;
  lastStreamUpdate = now;

  for (const chunk of chunks) {
    for (const slot of chunk.slots) {
      slot.pic.getWorldPosition(artWorldPos);
      const ahead = camera.position.z - artWorldPos.z;
      if (ahead < -KEEP_BEHIND_DISTANCE || ahead > PREFETCH_AHEAD_DISTANCE) continue;
      const tex = texCache[slot.imageIndex];
      if (tex) {
        textureLastUsed[slot.imageIndex] = now;
        if (slot.pic.material.map !== tex) showArtworkTexture(slot, tex, slot.imageIndex);
      } else {
        queueTextureBatch(slot.imageIndex);
      }
    }
  }
  evictDistantTextures(1);
}

function getRearWallZ() {
  return rearWall ? rearWall.position.z : REAR_WALL_OFFSET;
}

async function prewarmScene() {
  if (contextLost) return;
  recycleChunks();
  updatePictureSpotPool();
  setProgress(70);
  await new Promise(requestAnimationFrame);
  if (contextLost) return;
  if (typeof renderer.compileAsync === 'function') {
    await renderer.compileAsync(scene, camera);
  } else {
    renderer.compile(scene, camera);
  }
  setProgress(80);
  const rotations = [
    [0, -0.35],
    [Math.PI / 2, 0],
    [-Math.PI / 2, 0],
    [Math.PI, 0],
    [0, 0.35],
    [yaw, pitch],
  ];
  for (const [i, [ry, rx]] of rotations.entries()) {
    if (contextLost) return;
    camera.rotation.set(rx, ry, 0, 'YXZ');
    updatePictureSpotPool();
    if (i === 0) architecture.prewarmWater(renderGalleryFrame);
    else renderGalleryFrame();
    await waitForGpu(renderer.getContext());
    setProgress(80 + 20 * (i + 1) / rotations.length);
  }
  // Paint the completed bar with the final camera pose ready underneath.
  await new Promise(requestAnimationFrame);
}

/* ============================================================
   FIRST-PERSON CONTROLS · immediate look, fixed-step movement
   ============================================================ */
const LOOK_SENS = 0.0015;
const MAX_LOOK_SPIKE = 4096; // reject driver/lock glitches, never clip a normal flick
let yaw = 0, pitch = 0;
let roamEnabled = true;
let zoomHeld = false;
let knifePrimaryPress = false;
let ignoreNextLook = true;
let touchPlaying = false;
// This predicate means active visitor control on either input surface.
const isLocked = () => TOUCH_MODE ? touchPlaying : document.pointerLockElement === canvas;
const player = createMuseumPlayer({ eyeHeight: EYE_Y, halfWidth: 5.9,
  basin: createBasin({ origin: REAR_WALL_OFFSET, spacing: ART_SPACING, chunks,
    bodies: destruction.bodies, speakers: destruction.speakers,
    enabled: () => !museumHorror?.active,
    splash: architecture.splash,
  }), rearLimitZ: () => getRearWallZ() - 0.6,
  frontLimitZ: () => horrorEnding?.frontLimitZ ?? -Infinity });
const heldCodes = new Set();
const keys = { forward: false, back: false, left: false, right: false, walk: false, crouch: false, jump: false, jumpPressed: false };
const movementCodes = new Set(['KeyW', 'KeyS', 'KeyA', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  'ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight', 'KeyC', 'Space']);
let jumpQueued = false;

// Chrome consumes Ctrl+W before keydown unless the page is fullscreen and
// owns W. Leave Escape and every other browser shortcut outside this lock.
let forwardLock = null;
function syncForwardLock() {
  if (!movementKeyboard) return;
  if (!isLocked() || !document.fullscreenElement || document.hidden) {
    if (forwardLock) movementKeyboard.unlock();
    forwardLock = null;
    if (isLocked()) showCrouchKey('C');
    return;
  }
  if (forwardLock) return;
  const request = forwardLock = movementKeyboard.lock(['KeyW']);
  request.then(() => {
    if (forwardLock === request) showCrouchKey('Ctrl');
  }, () => {
    if (forwardLock !== request) return;
    forwardLock = null;
    showCrouchKey('C');
  });
}
document.addEventListener('fullscreenchange', syncForwardLock);

// In a window the browser can only ask before leaving. Limit that prompt to
// the time the visitor actually holds Control during movement.
function confirmCrouchExit(event) {
  if (!isLocked() || focusState || plaqueSession || !keys.crouch) return;
  event.preventDefault();
  event.returnValue = true;
}

function syncMuseumAudioState() {
  const audible = entered && (isLocked() || guestbook.isOpen()) && !document.hidden;
  audioListener.setMasterVolume(audible ? 1 : 0);
  museumSounds.setEnabled(audible);
  syncHorrorPresenceState();
}

function syncHorrorPresenceState() {
  const roaming = Boolean(museumHorror?.active && entered && (PERF_AUTOWALK || isLocked())
    && !focusState && !plaqueSession && !horrorEnding?.active && !document.hidden && !contextLost);
  horrorPresence?.setEnabled(roaming);
  horrorPresenceAudio?.setEnabled(roaming);
  return roaming;
}

function clearInput() {
  window.removeEventListener('beforeunload', confirmCrouchExit);
  touchControls?.reset();
  museumKnife.clearAttackInput();
  knifePrimaryPress = false;
  heldCodes.clear();
  for (const key of Object.keys(keys)) keys[key] = false;
  jumpQueued = false;
  setZoomHeld(false);
  player.stop();
}

function onKey(e, down) {
  if (plaqueSession || !isLocked() || horrorEnding?.active) return;
  if (TOUCH_MODE && e.code === 'Escape') { if (down) pauseVisit(); return; }
  if (e.code === 'KeyE') {
    e.preventDefault();
    if (down && !e.repeat) inspectArtwork();
    return;
  }
  if (e.code === 'KeyF' || e.code === 'KeyQ' || e.code === 'Digit3' || e.code === 'Digit1' ||
      e.code === 'Numpad3' || e.code === 'Numpad1') {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    e.preventDefault();
    if (!focusState && down && !e.repeat) {
      if (e.code === 'KeyF') museumKnife.inspect();
      else if (e.code === 'KeyQ') museumKnife.toggle();
      else if (e.code === 'Digit3' || e.code === 'Numpad3') museumKnife.equip();
      else museumKnife.stow();
      if (museumKnife.equipped) { setZoomHeld(false); setArtHintVisible(false); }
    }
    return;
  }
  if (!movementCodes.has(e.code)) return;
  e.preventDefault();
  if (focusState) return;
  if (down) heldCodes.add(e.code);
  else heldCodes.delete(e.code);
  keys.forward = heldCodes.has('KeyW') || heldCodes.has('ArrowUp');
  keys.back = heldCodes.has('KeyS') || heldCodes.has('ArrowDown');
  keys.left = heldCodes.has('KeyA') || heldCodes.has('ArrowLeft');
  keys.right = heldCodes.has('KeyD') || heldCodes.has('ArrowRight');
  keys.walk = heldCodes.has('ShiftLeft') || heldCodes.has('ShiftRight');
  const ctrl = heldCodes.has('ControlLeft') || heldCodes.has('ControlRight');
  keys.crouch = ctrl || heldCodes.has('KeyC');
  if (e.code === 'ControlLeft' || e.code === 'ControlRight') {
    if (ctrl) window.addEventListener('beforeunload', confirmCrouchExit);
    else window.removeEventListener('beforeunload', confirmCrouchExit);
  }
  keys.jump = heldCodes.has('Space');
  if (e.code === 'Space' && down && !e.repeat) jumpQueued = true;
}
document.addEventListener('keydown', e => onKey(e, true));
document.addEventListener('keyup', e => onKey(e, false));

document.addEventListener('mousemove', (e) => {
  if (TOUCH_MODE || !isLocked() || focusState) return;
  if (ignoreNextLook) { ignoreNextLook = false; return; }
  applyLook(e.movementX || 0, e.movementY || 0);
});

function applyLook(dx, dy) {
  if (horrorEnding?.active) return;
  if (!Number.isFinite(dx) || !Number.isFinite(dy) || Math.abs(dx) > MAX_LOOK_SPIKE || Math.abs(dy) > MAX_LOOK_SPIKE) return;
  // Scale by the visible field of view so zoom stays precise without smoothing latency.
  const zoomScale = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / Math.tan(THREE.MathUtils.degToRad(CAMERA_FOV / 2));
  const sensitivity = LOOK_SENS * settings.sensitivity * zoomScale;
  yaw -= dx * sensitivity;
  pitch = Math.max(-Math.PI / 2 + 0.015, Math.min(Math.PI / 2 - 0.015, pitch - dy * sensitivity));
  yaw = THREE.MathUtils.euclideanModulo(yaw + Math.PI, Math.PI * 2) - Math.PI;
}

function approachScalar(current, target, maxDelta) {
  if (current < target) return Math.min(target, current + maxDelta);
  if (current > target) return Math.max(target, current - maxDelta);
  return current;
}

function setZoomHeld(active) {
  zoomHeld = Boolean(active && isLocked() && !focusState && !horrorEnding?.active);
}

updaters.push((dt) => {
  const targetFov = zoomHeld && !focusState ? ZOOM_FOV : CAMERA_FOV;
  const nextFov = approachScalar(camera.fov, targetFov, ZOOM_FOV_SPEED * dt);
  if (Math.abs(nextFov - camera.fov) >= 0.001) {
    camera.fov = nextFov;
    camera.updateProjectionMatrix();
  }
  if (typeof bloomMixPass !== 'undefined') {
    const zoomRatio = Math.max(0, Math.min(1, (CAMERA_FOV - camera.fov) / (CAMERA_FOV - ZOOM_FOV)));
    const focusTarget = focusState && focusState.phase !== 'returning' ? focusState.t : zoomRatio * 0.85;
    bloomMixPass.uniforms.focusAmount.value = approachScalar(bloomMixPass.uniforms.focusAmount.value, focusTarget, 4.5 * dt);
  }
});

const autoWalkInput = { forward: true };
updaters.push((dt) => {
  if (!focusState) camera.rotation.set(pitch, yaw, 0, 'YXZ');
  if (!horrorEnding?.active && !focusState && !plaqueSession && (PERF_AUTOWALK || (roamEnabled && isLocked()))) {
    const jumpHeld = keys.jump;
    keys.jump = keys.jump || jumpQueued;
    keys.jumpPressed = jumpQueued;
    const state = player.advance(dt, PERF_AUTOWALK ? autoWalkInput : keys, yaw);
    camera.position.copy(state.position);
    keys.jump = jumpHeld;
    keys.jumpPressed = false;
    jumpQueued = false;
  }
  architecture.updateWater(dt, player.state.position.z);
  recycleChunks();
  updateTextureStreaming();
  if (!focusState && !plaqueSession && (PERF_AUTOWALK || isLocked())) horrorEnding?.advance();
  horrorEnding?.update(dt);
  if (syncHorrorPresenceState()) {
    horrorPresenceAudio.update(dt, { progress: horrorEnding.state.progress });
    horrorPresence.update(dt);
  }
});

/* ============================================================
   CLICK-TO-FOCUS
   ============================================================ */
const raycaster = new THREE.Raycaster();
const _center = new THREE.Vector2(0, 0); // crosshair = screen center
let focusState = null;   // null | { phase:'toArt'|'returning', t, fromPos, fromQuat, toPos, toQuat }
let roamReturn = null;   // { pos, quat } — the roam pose to glide back to
let savedYaw = 0, savedPitch = 0;   // look angles to restore after focus

raycaster.far = ART_INTERACT_DISTANCE;

function getAimedArtworkHit() {
  raycaster.setFromCamera(_center, camera);
  return raycaster.intersectObjects(artMeshes.filter(mesh => mesh.visible && mesh.parent.visible), false)[0] || null;
}

function setArtHintVisible(visible) {
  artHintEl.classList.toggle('show', Boolean(visible && !museumKnife.equipped));
}

function focusPose(mesh) {
  const isPlaque = mesh.userData.kind === 'plaque';
  const worldPos = new THREE.Vector3();
  mesh.getWorldPosition(worldPos);
  const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(mesh.getWorldQuaternion(new THREE.Quaternion()));
  const artDistance = museumFocusDistance(mesh.geometry?.parameters, camera.aspect, CAMERA_FOV);
  const toPos = worldPos.clone().addScaledVector(normal, isPlaque ? PLAQUE_FOCUS_DISTANCE : artDistance);
  toPos.y = worldPos.y;

  const m = new THREE.Matrix4().lookAt(toPos, worldPos, camera.up);
  const toQuat = new THREE.Quaternion().setFromRotationMatrix(m);

  return { toPos, toQuat };
}

function resizeTouchFocus() {
  if (!focusState || focusState.kind !== 'art' || focusState.phase !== 'toArt') return;
  Object.assign(focusState, focusPose(focusState.mesh), {
    t: 0, fromPos: camera.position.clone(), fromQuat: camera.quaternion.clone(),
  });
}

function focusOn(mesh) {
  const isPlaque = mesh.userData.kind === 'plaque';
  if (isPlaque) {
    const slot = mesh.userData.slot;
    plaqueSession = { id: mesh.userData.artworkId, imageUrl: TEXTURE_IMAGES[slot.imageIndex] || IMAGES[slot.imageIndex] };
    document.body.classList.add('plaque-active');
  }
  const { toPos, toQuat } = focusPose(mesh);

  clearInput();
  camera.position.copy(player.state.position);
  savedYaw = yaw; savedPitch = pitch;
  roamReturn = { pos: camera.position.clone(), quat: camera.quaternion.clone() };
  setZoomHeld(false);
  setArtHintVisible(false);
  document.body.classList.add('focused', 'knife-hidden');
  focusState = {
    phase: 'toArt', t: 0,
    kind: isPlaque ? 'plaque' : 'art', mesh,
    fromPos: camera.position.clone(),
    fromQuat: camera.quaternion.clone(),
    toPos, toQuat,
  };
  roamEnabled = false;
  syncHorrorPresenceState();
}

function closeGuestPlaque() {
  guestbook.close();
  unfocus();
  // Request within the close click gesture; a denied lock falls back to Resume.
  lockPointer();
  syncMuseumAudioState();
}

function unfocus() {
  if (!focusState || focusState.phase === 'returning' || !roamReturn) return;
  clearInput();
  document.body.classList.remove('focused');
  focusState = {
    phase: 'returning', t: 0,
    fromPos: camera.position.clone(),
    fromQuat: camera.quaternion.clone(),
    toPos: roamReturn.pos.clone(),
    toQuat: roamReturn.quat.clone(),
  };
}
function cancelFocus() {  // hard reset (used when pausing)
  guestbook.close();
  plaqueSession = null;
  document.body.classList.remove('plaque-active');
  if (focusState || roamReturn) {        // only when actually focused
    if (roamReturn) camera.position.copy(roamReturn.pos);
    yaw = savedYaw; pitch = savedPitch;
    camera.rotation.set(pitch, yaw, 0, 'YXZ');
  }
  focusState = null;
  roamReturn = null;
  roamEnabled = true;
  setZoomHeld(false);
  setArtHintVisible(false);
  document.body.classList.remove('focused', 'knife-hidden');
}

const _q = new THREE.Quaternion();
updaters.push((dt) => {
  if (!focusState || focusState.t >= 1) return;
  focusState.t = Math.min(1, focusState.t + dt / 0.6); // ~0.6s
  const e = focusState.t * focusState.t * (3 - 2 * focusState.t); // smoothstep
  camera.position.lerpVectors(focusState.fromPos, focusState.toPos, e);
  _q.slerpQuaternions(focusState.fromQuat, focusState.toQuat, e);
  camera.quaternion.copy(_q);
  if (focusState.t >= 1 && focusState.phase === 'toArt' && focusState.kind === 'plaque') {
    focusState.phase = 'readingPlaque';
    guestbook.open(plaqueSession);
    if (!TOUCH_MODE) document.exitPointerLock();
    syncMuseumAudioState();
  }
  if (focusState.t >= 1 && focusState.phase === 'returning') {
    yaw = savedYaw; pitch = savedPitch;   // hand control back to mouse-look
    roamEnabled = true;
    focusState = null;
    roamReturn = null;
    plaqueSession = null;
    document.body.classList.remove('plaque-active', 'knife-hidden');
    enterEl.inert = isLocked();
    if (!isLocked() && entered) enterGo.textContent = T('继续参观', 'Resume visit', '관람 계속');
  }
});

updaters.push(updateSpeakerPool);

updaters.push(() => {
  if (!isLocked() || focusState || museumKnife.equipped) {
    setArtHintVisible(false);
    return;
  }
  const hit = getAimedArtworkHit();
  artHintCaption.textContent = hit?.object.userData.kind === 'plaque'
    ? T('取名 · 评论', 'Names · Comments', '이름 · 댓글') : '';
  setArtHintVisible(Boolean(hit));
});

/* ---- pointer-lock lifecycle: the #enter overlay IS the pause menu ---- */
function syncTouchControls() {
  touchControls?.update({
    playing: isLocked(), focus: Boolean(focusState), plaque: Boolean(plaqueSession),
    canInspect: artHintEl.classList.contains('show'),
  });
}

function updateVisitState() {
  const locked = isLocked();
  syncForwardLock();
  clearInput();
  ignoreNextLook = true;
  enterEl.inert = locked || Boolean(plaqueSession && focusState?.phase === 'readingPlaque');
  document.body.classList.toggle('locked', locked);
  resetFrameTiming();
  syncMuseumAudioState();
  if (locked) {
    runtimeStatus.textContent = '';
    enterGo.blur();
  }
  if (!locked) {
    // A plaque deliberately releases the mouse so its text fields can be used.
    if (plaqueSession && focusState?.phase === 'readingPlaque') { syncTouchControls(); return; }
    cancelFocus();                       // resume cleanly next time
    camera.fov = CAMERA_FOV;
    camera.updateProjectionMatrix();
    if (entered) enterGo.textContent = T('继续参观', 'Resume visit', '관람 계속');
  }
  syncTouchControls();
}
document.addEventListener('pointerlockchange', () => { if (!TOUCH_MODE) updateVisitState(); });

function pauseVisit() {
  if (TOUCH_MODE) { touchPlaying = false; updateVisitState(); }
  else if (isLocked()) document.exitPointerLock();
  else clearInput();
}

document.addEventListener('contextmenu', (e) => {
  if (isLocked()) e.preventDefault();
});

document.addEventListener('mousedown', (e) => {
  if (TOUCH_MODE) return;
  if (e.button === 0) knifePrimaryPress = false;
  if (!isLocked() || plaqueSession) return;
  if (!focusState && museumKnife.equipped && (e.button === 0 || e.button === 2)) {
    e.preventDefault();
    knifePrimaryPress = e.button === 0 || knifePrimaryPress;
    setZoomHeld(false);
    museumKnife.setAttackHeld(e.button === 0 ? 'light' : 'heavy', true);
    return;
  }
  if (e.button === 2) {
    e.preventDefault();
    setZoomHeld(true);
  }
});

document.addEventListener('mouseup', (e) => {
  if (e.button === 0 || e.button === 2) museumKnife.setAttackHeld(e.button === 0 ? 'light' : 'heavy', false);
  if (e.button === 2) setZoomHeld(false);
});

window.addEventListener('blur', () => {
  // Focusing an input in the visitor dialog must not dismiss that dialog.
  if (plaqueSession) { clearInput(); return; }
  pauseVisit();
});
window.addEventListener('pagehide', () => {
  horrorPresence?.setEnabled(false);
  horrorPresenceAudio?.setEnabled(false);
});
document.addEventListener('visibilitychange', () => {
  clearInput();
  syncMuseumAudioState();
  if (document.hidden) {
    renderer.setAnimationLoop(null);
    pauseVisit();
  } else if (looping) {
    resetFrameTiming();
    renderer.setAnimationLoop(frame);
  }
});

canvas.addEventListener('click', (e) => {
  if (TOUCH_MODE || e.button !== 0) return;
  // Consume the click even if the player stowed the knife before releasing it.
  if (knifePrimaryPress || (!focusState && museumKnife.equipped)) {
    knifePrimaryPress = false;
    e.preventDefault();
    return;
  }
  inspectArtwork();
});

function inspectArtwork() {
  if (horrorEnding?.active) return;
  if (!isLocked()) return;
  if (focusState) { unfocus(); return; }
  const hit = getAimedArtworkHit();
  if (hit) focusOn(hit.object);
}

// Lock the pointer requesting RAW mouse input (unadjustedMovement) — this is
// the real fix for the "fling": it bypasses the Windows mouse-acceleration that
// balloons movementX on a fast flick. Falls back to a plain lock if unsupported.
let lockPending = false;
function reportPointerLockFailure() {
  runtimeStatus.textContent = T('无法启用鼠标视角控制。请再次点击进入展馆，或使用桌面浏览器。',
    'Mouse look is unavailable. Click Enter exhibition again, or use a desktop browser.',
    '마우스 시점 조절을 사용할 수 없습니다. 전시장 입장을 다시 누르거나 데스크톱 브라우저를 사용하세요.');
}
async function lockPointer() {
  if (TOUCH_MODE) {
    if (!touchPlaying) { touchPlaying = true; updateVisitState(); }
    return;
  }
  if (lockPending || isLocked()) return;
  lockPending = true;
  runtimeStatus.textContent = '';
  try {
    try {
      await canvas.requestPointerLock({ unadjustedMovement: true });
    } catch (error) {
      // Retry only unsupported raw input; an Esc/security rejection needs a fresh click.
      if (error.name !== 'NotSupportedError') throw error;
      await canvas.requestPointerLock();
    }
  } catch (error) {
    reportPointerLockFailure();
  } finally {
    lockPending = false;
  }
}
document.addEventListener('pointerlockerror', () => {
  if (!lockPending) reportPointerLockFailure();
});

// Only the button enters: sliders, disclosure and keyboard settings never capture the pointer.
async function enterPlay() {
  if (!preloaded || lockPending) return;
  const firstEntry = !entered;
  entered = true;
  startMuseumTrack();
  if (TOUCH_MODE && firstEntry) void museumFullscreen.enter();
  // Leave click activation available for the non-raw pointer fallback.
  await lockPointer();
  if (!TOUCH_MODE && isLocked()) void museumFullscreen?.enter();
}
enterGo.addEventListener('click', enterPlay);

if (TOUCH_MODE) {
  touchControls = createMuseumTouchControls({
    canvas, T,
    onMove(right, forward) { keys.moveRight = right; keys.moveForward = forward; },
    onLook(dx, dy) { if (isLocked() && !focusState) applyLook(dx * 3, dy * 3); },
    onJump(held) { if (held && !keys.jump) jumpQueued = true; keys.jump = held; },
    onCrouch(held) { keys.crouch = held; },
    onZoom: setZoomHeld,
    onInspect: inspectArtwork,
    onPause: pauseVisit,
    onFullscreen: () => { void museumFullscreen.toggle(); },
  });
  touchControls.setFullscreen(museumFullscreen.state());
  updaters.push(syncTouchControls);
}

/* ---- boot ---- */
async function boot() {
  try {
    await loadImageList();
  } catch (e) {
    fail(
      '暂无图片，或图片加载失败。请刷新重试。',
      'No images are available, or the images failed to load. Please reload and try again.',
      '이미지가 없거나 불러오지 못했습니다. 새로고침 후 다시 시도하세요.'
    );
    return;
  }
  const textureCount = Math.min(INITIAL_TEXTURE_COUNT, IMAGES.length);
  // Parallel asset loads share one budget. The remaining 40% covers hall
  // construction, shader compilation and completed GPU frames.
  let percent = 4;
  setProgress(percent);
  function advance(weight) {
    percent += weight;
    setProgress(percent);
  }
  await Promise.all([
    architecture.ready.then(() => advance(4)),
    speakerReady.then(() => advance(4)),
    museumKnife.preload().then(() => advance(8)),
    preloadInitialTextures(() => advance(40 / textureCount)),
  ]);
  if (contextLost) return;
  prewarmMuseumTrack();
  buildHall();
  setProgress(65);
  if (PERF_STILL || PERF_AUTOWALK) {
    // Reproducible fixed/walking views for visual QA without pointer capture.
    const params = new URLSearchParams(location.search);
    const readNumber = (name, fallback, min, max) => {
      const value = Number(params.get(name) ?? fallback);
      return Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;
    };
    camera.position.z = readNumber('z', 0, -80, INITIAL_REAR_WALL_DISTANCE - .6);
    camera.position.x = readNumber('x', 0, -5.5, 5.5);
    pitch = readNumber('pitch', 0, -1.2, 1.2);
    yaw = readNumber('yaw', 0, -Math.PI, Math.PI);
    camera.position.copy(player.reset(camera.position).position);
    recycleChunks();
    atmosphere.update(0);
  }
  void refreshPlaqueTitles();
  fixtureBatch = createMuseumFixtureBatch({ scene, fixtures: pictureLightFixtures, camera });
  bloomOcclusion = createMuseumBloomOcclusion(scene);
  try { connectMuseumTrack(); } catch (error) { reportMuseumTrackFailure(error); }
  if (window.eytleHorror?.isActive()) museumHorror.restore();
  await prewarmScene();
  if (contextLost) return;
  startLoop();        // render the hall behind the translucent start overlay
  updateTextureStreaming(true); // use the start overlay time to prepare the next visible batches
  readyToEnter();
  if (PERF_AUTOWALK || PERF_STILL) {
    entered = true;
    enterEl.hidden = true;
    resetFrameTiming();
  }
}
boot().catch(() => {
  pauseVisit();
  fail('展馆加载失败，请刷新或选择浏览图片。',
    'The exhibition could not load. Reload or choose Browse pictures.',
    '전시를 불러오지 못했습니다. 새로고침하거나 그림 둘러보기를 선택하세요.');
});
