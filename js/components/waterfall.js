/* Two-column, uncropped, seamlessly looping gallery waterfall for the home exhibition.
   - Items are balanced across two equal-width columns by their real aspect ratios.
   - Each track holds the set twice (original + aria-hidden clone) and scrolls -50%.
   - A ResizeObserver converts each column's real pixel height into a constant px/s speed,
     so unequal columns and late-loading images still glide evenly.
   - Pauses while off-screen and under reduced motion (static + native scroll). */
const DEFAULT_SPEEDS = [22, 17]; // px per second per column (slightly staggered)

function shuffled(list, random = Math.random) {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Balance photos over two columns, shortest column first (pure, exported for tests). */
export function splitIntoColumns(photos) {
  const columns = [[], []];
  const heights = [0, 0];
  photos.forEach(photo => {
    const ratio = (Number(photo.height) || 1) / (Number(photo.width) || 1);
    const col = heights[0] <= heights[1] ? 0 : 1;
    columns[col].push(photo);
    heights[col] += ratio;
  });
  if (!columns[1].length && columns[0].length) columns[1] = columns[0].slice();
  return columns;
}

function createSet(photos, isClone, label) {
  const set = document.createElement('div');
  set.className = 'waterfall-set';
  if (isClone) set.setAttribute('aria-hidden', 'true');

  photos.forEach(photo => {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'waterfall-card';
    card.dataset.idx = String(photo.index);
    if (isClone) card.tabIndex = -1;
    else card.setAttribute('aria-label', label(photo));

    const img = document.createElement('img');
    img.src = photo.thumb || photo.src;
    img.alt = '';
    img.decoding = 'async';
    img.loading = 'eager';
    if (photo.width && photo.height) {
      img.width = photo.width;
      img.height = photo.height;
    }
    card.appendChild(img);

    if (photo.title) {
      const caption = document.createElement('span');
      caption.className = 'waterfall-caption';
      caption.textContent = photo.title;
      card.appendChild(caption);
    }

    set.appendChild(card);
  });
  return set;
}

/**
 * @param {HTMLElement} stage `.gallery-waterfall-stage` containing two `.waterfall-track`s
 * @param {Array<{src:string, thumb?:string, width?:number, height?:number, index:number}>} photos
 * @param {{speeds?:number[], shuffle?:boolean, onPhotoClick?:(photo:object)=>void, label?:(index:number)=>string}} options
 * @returns {{ destroy(): void }}
 */
export function mountWaterfall(stage, photos, options = {}) {
  const {
    speeds = DEFAULT_SPEEDS,
    shuffle = true,
    onPhotoClick = null,
    label = photo => photo.title || `Picture ${photo.index + 1}`,
  } = options;
  const tracks = stage ? [...stage.querySelectorAll('.waterfall-track')] : [];
  if (!tracks.length || !Array.isArray(photos) || !photos.length) return { destroy() {} };

  const byIndex = new Map(photos.map(photo => [photo.index, photo]));
  const columns = splitIntoColumns(shuffle ? shuffled(photos) : photos);
  const observers = [];

  tracks.forEach((track, col) => {
    const items = columns[col] || [];
    track.replaceChildren();
    if (!items.length) return;
    const primary = createSet(items, false, label);
    const clone = createSet(items, true, label);
    track.append(primary, clone);

    // Each column starts at a different, visit-random phase so the pair never moves in lockstep.
    const phase = Math.random();
    const pxPerSecond = speeds[col] || 20;
    let lastHeight = 0;
    const sync = () => {
      const height = primary.getBoundingClientRect().height;
      if (height < 1 || Math.abs(height - lastHeight) < 1) return;
      lastHeight = height;
      const duration = Math.max(12, height / pxPerSecond);
      track.style.setProperty('--duration', `${duration.toFixed(2)}s`);
      track.style.setProperty('--delay', `${(-duration * phase).toFixed(2)}s`);
    };
    const resizeObserver = new ResizeObserver(() => {
      if (!primary.isConnected) { resizeObserver.disconnect(); return; }
      sync();
    });
    resizeObserver.observe(primary);
    observers.push(resizeObserver);
    sync();
  });

  const onClick = event => {
    const card = event.target.closest?.('.waterfall-card');
    if (!card || !stage.contains(card)) return;
    const photo = byIndex.get(Number(card.dataset.idx));
    if (photo && onPhotoClick) onPhotoClick(photo);
  };
  stage.addEventListener('click', onClick);

  // Freeze the loop while the stage is off-screen or the tab is hidden (zero idle cost).
  let intersection = null;
  if (typeof IntersectionObserver === 'function') {
    intersection = new IntersectionObserver(entries => {
      for (const entry of entries) stage.classList.toggle('is-offscreen', !entry.isIntersecting);
    }, { threshold: 0 });
    intersection.observe(stage);
  }

  return {
    destroy() {
      observers.forEach(observer => observer.disconnect());
      intersection?.disconnect();
      stage.removeEventListener('click', onClick);
    },
  };
}
