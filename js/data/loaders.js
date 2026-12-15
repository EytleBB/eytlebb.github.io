/* Content loaders for the generated indexes. Each caches after the first success. */
import { getLogDates, normalizeLogBody } from '../lib/patchlog-index.js';

const GALLERY_INDEX = './images/gallery/index.json';
const GALLERY_PREVIEW_INDEX = './images/gallery-preview/index.json';
const LOG_INDEX = './logs/index.json';

let galleryCache = null;
let logDatesCache = null;
let logIndexRequest = 0;
const logTextCache = new Map();
const pendingTexts = new Map();

export function cachedLogDates() { return logDatesCache; }
export function cachedLogText(date) { return logTextCache.get(date); }

/** Map raw gallery + preview manifests to display items (pure). */
export function mapGalleryItems(files, manifest) {
  if (!Array.isArray(files)) throw new Error('Invalid gallery index');
  const previews = manifest && typeof manifest.items === 'object' && manifest.items ? manifest.items : {};
  return files.map(file => {
    const baseSrc = `images/gallery/${encodeURIComponent(file)}`;
    const meta = previews[file];
    if (!meta || typeof meta.preview !== 'string') {
      return { name: file, src: baseSrc, preview: baseSrc, width: 1, height: 1, bytes: 0 };
    }
    const version = typeof meta.sourceHash === 'string' ? `?v=${encodeURIComponent(meta.sourceHash.slice(0, 12))}` : '';
    return {
      name: file,
      src: `${baseSrc}${version}`,
      preview: `images/gallery-preview/${encodeURIComponent(meta.preview)}${version}`,
      width: Number(meta.width) || 1,
      height: Number(meta.height) || 1,
      bytes: Number(meta.sourceBytes) || 0,
    };
  });
}

/** Resolves to the gallery items, or null when the index cannot be loaded. */
export async function loadGallery() {
  if (galleryCache) return galleryCache;
  try {
    const [galleryResponse, previewResponse] = await Promise.all([
      fetch(GALLERY_INDEX, { cache: 'no-cache' }),
      fetch(GALLERY_PREVIEW_INDEX, { cache: 'no-cache' }).catch(() => null),
    ]);
    if (!galleryResponse.ok) throw new Error(`gallery index ${galleryResponse.status}`);
    const files = await galleryResponse.json();
    const manifest = previewResponse?.ok ? await previewResponse.json().catch(() => null) : null;
    galleryCache = mapGalleryItems(files, manifest);
    return galleryCache;
  } catch {
    return null;
  }
}

/** Resolves to newest-first dates, or null on failure (the previous list is kept by callers). */
export async function loadLogDates({ refresh = false } = {}) {
  if (logDatesCache && !refresh) return logDatesCache;
  const request = ++logIndexRequest;
  try {
    const response = await fetch(LOG_INDEX, { cache: 'no-store' });
    if (!response.ok) throw new Error(`log index ${response.status}`);
    const raw = await response.json();
    if (!Array.isArray(raw)) return null;
    if (request === logIndexRequest) logDatesCache = getLogDates(raw);
    return logDatesCache;
  } catch {
    return null;
  }
}

async function fetchLogText(date, signal) {
  try {
    const response = await fetch(`./logs/${date}.txt`, { cache: 'no-store', signal });
    if (!response.ok) throw new Error(`log ${response.status}`);
    const text = normalizeLogBody(await response.text());
    if (!signal.aborted) logTextCache.set(date, text);
    return text;
  } catch (error) {
    if (error?.name === 'AbortError') throw error;
    return null;
  }
}

/** The timeline and reader can request one date concurrently. Only abort when both leave. */
export async function loadLogText(date, { signal } = {}) {
  if (logTextCache.has(date)) return logTextCache.get(date);
  signal?.throwIfAborted();
  let task = pendingTexts.get(date);
  if (!task) {
    const controller = new AbortController();
    task = { controller, consumers: 0, result: fetchLogText(date, controller.signal) };
    pendingTexts.set(date, task);
  }
  task.consumers++;
  const cancel = () => {
    if (--task.consumers === 0) {
      pendingTexts.delete(date);
      task.controller.abort();
    }
  };
  signal?.addEventListener('abort', cancel, { once: true });
  try {
    const text = await task.result;
    signal?.throwIfAborted();
    return text;
  } finally {
    signal?.removeEventListener('abort', cancel);
    if (pendingTexts.get(date) === task) pendingTexts.delete(date);
  }
}

/** Random picks without repetition (home exhibition preview). */
export function pickRandomIndexes(length, count, random = Math.random) {
  const pool = Array.from({ length }, (_, index) => index);
  const picked = [];
  while (pool.length && picked.length < count) {
    picked.push(pool.splice(Math.floor(random() * pool.length), 1)[0]);
  }
  return picked;
}
