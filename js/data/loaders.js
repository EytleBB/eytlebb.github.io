/* Content loaders for the generated indexes. Each caches after the first success. */
import { getLogDates, normalizeLogBody } from '../lib/patchlog-index.js';

const GALLERY_INDEX = './images/gallery/index.json';
const GALLERY_PREVIEW_INDEX = './images/gallery-preview/index.json';
const LOG_INDEX = './logs/index.json';

let galleryCache = null;
let logDatesCache = null;
const logTextCache = new Map();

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
  try {
    const response = await fetch(LOG_INDEX, { cache: 'no-store' });
    if (!response.ok) throw new Error(`log index ${response.status}`);
    logDatesCache = getLogDates(await response.json());
    return logDatesCache;
  } catch {
    return null;
  }
}

/** Resolves to the entry body, or null on failure. Successful bodies are cached. */
export async function loadLogText(date, { signal } = {}) {
  if (logTextCache.has(date)) return logTextCache.get(date);
  try {
    const response = await fetch(`./logs/${date}.txt`, { cache: 'no-store', signal });
    if (!response.ok) throw new Error(`log ${response.status}`);
    const text = normalizeLogBody(await response.text());
    logTextCache.set(date, text);
    return text;
  } catch (error) {
    if (error?.name === 'AbortError') throw error;
    return null;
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
