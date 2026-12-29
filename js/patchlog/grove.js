/* Patch Log directory ("目录"): one birch trunk per month, one bark patch per written day.
   Pure string builders — the view mounts the markup and wires the hotspots. */
import { dateParts, daysInMonth, patchSpan, seededRandom } from './diary-data.js';

export const GROVE = Object.freeze({
  width: 400,
  height: 452,
  plateLeft: 28,
  plateRight: 396,
  plateTop: 2,
  plateBottom: 422,
  gutter: 32,
  right: 392,
  dayTop: 24,
  dayBottom: 400,
  trunkTop: -8,
  trunkBottom: 422,
  labelY: 441,
});

const DAY_SLOTS = 31;
const DAY_STEP = (GROVE.dayBottom - GROVE.dayTop) / DAY_SLOTS;

export function dayY(day) {
  return GROVE.dayTop + (day - 0.5) * DAY_STEP;
}

const round = value => Math.round(value * 100) / 100;

/** Catmull-Rom through the points, as cubic Bézier segments (without the initial M). */
function smoothSegments(points) {
  let path = '';
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i - 1] || points[i];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2] || p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    path += ` C${round(c1[0])} ${round(c1[1])} ${round(c2[0])} ${round(c2[1])} ${round(p2[0])} ${round(p2[1])}`;
  }
  return path;
}

function closedBlob(top, bottom) {
  const ring = [...top, ...bottom];
  return `M${round(ring[0][0])} ${round(ring[0][1])}${smoothSegments([...ring, ring[0]])}Z`;
}

/** The living shape of one trunk: a gently leaning, slightly tapering column. */
export function trunkForm(seed, centerX, baseWidth) {
  const rnd = seededRandom(`trunk:${seed}`);
  const lean = (rnd() - 0.5) * 6.5;
  const a1 = 1.0 + rnd() * 2.1;
  const f1 = 0.007 + rnd() * 0.009;
  const p1 = rnd() * Math.PI * 2;
  const a2 = 0.35 + rnd() * 0.7;
  const f2 = 0.025 + rnd() * 0.022;
  const p2 = rnd() * Math.PI * 2;
  const girth = 0.94 + rnd() * 0.12;
  const span = GROVE.trunkBottom - GROVE.trunkTop;
  const center = y => {
    const t = (y - GROVE.trunkTop) / span;
    return centerX + lean * (t - 0.5) + a1 * Math.sin(y * f1 + p1) + a2 * Math.sin(y * f2 + p2);
  };
  const width = y => {
    const t = (y - GROVE.trunkTop) / span;
    return baseWidth * girth * (0.89 + 0.18 * t) + 0.45 * Math.sin(y * 0.055 + p1);
  };
  return { center, width };
}

function trunkPath(form) {
  const left = [];
  const right = [];
  for (let y = GROVE.trunkTop; y <= GROVE.trunkBottom; y += 14) {
    const c = form.center(y);
    const w = form.width(y) / 2;
    left.push([c - w, y]);
    right.push([c + w, y]);
  }
  const bottomY = GROVE.trunkBottom;
  const c = form.center(bottomY);
  const w = form.width(bottomY) / 2;
  left.push([c - w - 2.4, bottomY + 5]);
  right.push([c + w + 2.4, bottomY + 5]);
  right.reverse();
  return `M${round(left[0][0])} ${round(left[0][1])}${smoothSegments(left)} L${round(right[0][0])} ${round(right[0][1])}${smoothSegments(right)}Z`;
}

/** Soft warm papery weathering washes on birch bark (kept pale so they never read as entries). */
function barkPeels(seed, form) {
  const rnd = seededRandom(`peel:${seed}`);
  let markup = '';
  const count = 4 + Math.floor(rnd() * 3);
  for (let i = 0; i < count; i++) {
    const y = GROVE.trunkTop + 26 + rnd() * (GROVE.trunkBottom - GROVE.trunkTop - 52);
    const c = form.center(y);
    const w = form.width(y);
    const pw = w * (0.5 + rnd() * 0.42);
    const ph = 2.6 + rnd() * 4.4;
    const x = c - w / 2 + rnd() * Math.max(1, w - pw * 0.72);
    const op = round(0.09 + rnd() * 0.10);
    markup += `<ellipse class="pl-bark-peel" cx="${round(x + pw / 2)}" cy="${round(y)}" rx="${round(pw / 2)}" ry="${round(ph / 2)}" opacity="${op}" transform="rotate(${round((rnd() - 0.5) * 8)} ${round(x + pw / 2)} ${round(y)})"/>`;
  }
  return markup;
}

/** Faint natural lenticels: thin, pale and short so they never read as entries. */
function lenticels(seed, form) {
  const rnd = seededRandom(`bark:${seed}`);
  let marks = '';
  for (let i = 0; i < 18; i++) {
    const y = GROVE.trunkTop + 12 + rnd() * (GROVE.trunkBottom - GROVE.trunkTop - 20);
    const c = form.center(y);
    const w = form.width(y);
    const len = 1.4 + rnd() * w * 0.26;
    const x = c - w / 2 + 1 + rnd() * Math.max(0.5, w - len - 2);
    marks += `<path d="M${round(x)} ${round(y)}h${round(len)}"/>`;
  }
  return marks;
}

function blobPair(x0, pw, y, ph, anchor, rnd) {
  const steps = 6;
  const top = [];
  const bottom = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    let profile = Math.pow(Math.sin(Math.PI * t), 0.56);
    if (anchor === 'left' && t < 0.45) profile = Math.max(profile, 0.76);
    if (anchor === 'right' && t > 0.55) profile = Math.max(profile, 0.76);
    if (anchor === 'band') profile = 0.72 + 0.28 * Math.sin(Math.PI * t);
    profile = Math.max(profile, 0.16);
    const x = x0 + pw * t;
    top.push([x, y - (ph / 2) * profile * (0.82 + rnd() * 0.36) - (rnd() - 0.5) * 0.4]);
    bottom.push([x, y + (ph / 2) * profile * (0.78 + rnd() * 0.4)]);
  }
  bottom.reverse();
  return closedBlob(top, bottom);
}

/** One dark birch patch whose visible width grows with the day's ink. */
export function patchShape(date, form, count, maxCount) {
  const { day } = dateParts(date);
  const rnd = seededRandom(`patch:${date}`);
  const y = dayY(day) + (rnd() - 0.5) * 1.4;
  const c = form.center(y);
  const w = form.width(y);
  const span = patchSpan(count, maxCount);
  const pw = Math.max(3.6, w * span);
  const ph = 2.4 + 3.8 * Math.pow(span, 0.85);
  let x0;
  let anchor = 'float';
  if (span >= 0.88) {
    anchor = 'band';
    x0 = c - w / 2 - 1.2;
  } else {
    // Keep the full patch width visible inside the trunk so word counts compare accurately.
    const margin = 0.8;
    const room = Math.max(0, w - pw - margin * 2);
    const side = rnd();
    if (side < 0.35) { anchor = 'left'; x0 = c - w / 2 + margin * 0.3; }
    else if (side < 0.7) { anchor = 'right'; x0 = c + w / 2 - pw - margin * 0.3; }
    else x0 = c - w / 2 + margin + rnd() * room;
  }
  const drawW = anchor === 'band' ? w + 2.4 : pw;
  const rim = blobPair(x0 - 0.9, drawW + 1.8, y + 0.15, ph + 1.7, anchor, rnd);
  const d = blobPair(x0, drawW, y, ph, anchor, rnd);
  const visLeft = Math.max(c - w / 2, x0);
  const visRight = Math.min(c + w / 2, x0 + drawW);
  const visW = Math.max(2, visRight - visLeft);

  const crack = `M${round(visLeft + visW * (0.15 + rnd() * 0.1))} ${round(y + (rnd() - 0.45) * ph * 0.2)}h${round(visW * (0.48 + rnd() * 0.18))}`;
  const specks = [];
  if (span > 0.46) {
    const n = 1 + Math.floor(rnd() * (span > 0.78 ? 3 : 2));
    for (let i = 0; i < n; i++) {
      specks.push({
        x: round(visLeft + rnd() * visW),
        y: round(y + (rnd() < 0.5 ? -1 : 1) * (ph / 2 + 1.3 + rnd() * 2.0)),
        rx: round(0.6 + rnd() * 1.4),
        ry: round(0.32 + rnd() * 0.45),
      });
    }
  }
  return {
    d,
    rim,
    width: round(visW),
    crack,
    crackWidth: round(Math.max(0.48, ph * 0.24)),
    specks,
    box: { cx: round((visLeft + visRight) / 2), cy: round(y), rx: round(visW / 2 + 4), ry: round(ph / 2 + 3.4) },
    pointerX: round(c + w / 2 + 2.4),
  };
}

/**
 * A hand-drawn red-pencil loop around one patch: a slightly tilted, wobbly ellipse that
 * overshoots its start (as a real pencil circle does) and ends in a small outward flick.
 * `pass` varies the jitter so a lighter retrace never sits exactly on the first stroke.
 */
export function pencilLoop(date, box, pass = 0) {
  const rnd = seededRandom(`loop:${date}:${pass}`);
  const shape = seededRandom(`loop:${date}`);
  const rx = box.rx + 1.6;
  const ry = box.ry + 1.1;
  const tilt = (-7 + shape() * 9) * Math.PI / 180;
  const start = -Math.PI * (0.38 + shape() * 0.22);
  const sweep = Math.PI * 2 * (1.1 + shape() * 0.07);
  const phaseA = shape() * Math.PI * 2;
  const phaseB = shape() * Math.PI * 2;
  const steps = 34;
  const points = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const a = start - sweep * t;
    // Spiral slightly inward so the overlap reads as two separate lines, plus a gentle hand wobble.
    const spiral = 1.08 - 0.16 * t + (pass ? 0.03 : 0);
    const wobble = 1 + 0.06 * Math.sin(a * 2 + phaseA) + 0.035 * Math.sin(a * 3 + phaseB) + (rnd() - 0.5) * 0.02;
    const flick = t > 0.9 ? (t - 0.9) * 1.4 : 0;
    const ex = Math.cos(a) * rx * spiral * wobble * (1 + flick);
    const ey = Math.sin(a) * ry * spiral * wobble * (1 + flick * 0.4);
    points.push([
      box.cx + ex * Math.cos(tilt) - ey * Math.sin(tilt),
      box.cy + ex * Math.sin(tilt) + ey * Math.cos(tilt),
    ]);
  }
  return `M${round(points[0][0])} ${round(points[0][1])}${smoothSegments(points)}`;
}

/**
 * Markup for one year's grove.
 * @param {{year:number, months:number[], counts:Map<string,number>, maxCount:number, monthLabel:(m:number)=>string}} options
 */
export function groveMarkup({ year, months, counts, maxCount, monthLabel }) {
  const area = GROVE.right - GROVE.gutter;
  const slot = area / months.length;
  const baseWidth = Math.min(24.5, slot * 0.58);
  const defs = [];
  const trunks = [];
  const hotspots = [];
  const halos = [];

  months.forEach((month, index) => {
    const id = `plg-${year}-${month}`;
    const centerX = GROVE.gutter + slot * (index + 0.5);
    const form = trunkForm(`${year}-${month}`, centerX, baseWidth);
    const path = trunkPath(form);
    const tone = index % 3;
    defs.push(`<clipPath id="${id}-clip"><path d="${path}"/></clipPath>`);

    const prefix = `${year}-${String(month).padStart(2, '0')}-`;
    const days = daysInMonth(year, month);
    const patches = [];
    for (let day = 1; day <= days; day++) {
      const date = `${prefix}${String(day).padStart(2, '0')}`;
      if (!counts.has(date)) continue;
      const shape = patchShape(date, form, counts.get(date), maxCount);
      patches.push({ date, shape });
      hotspots.push({
        date,
        left: round(((centerX - slot / 2) / GROVE.width) * 100),
        top: round(((dayY(day) - DAY_STEP / 2) / GROVE.height) * 100),
        width: round((slot / GROVE.width) * 100),
        height: round((DAY_STEP / GROVE.height) * 100),
      });
      halos.push(`
        <g class="pl-halo" data-halo="${date}">
          <path class="pl-halo-stroke" d="${pencilLoop(date, shape.box)}" pathLength="1"/>
          <path class="pl-halo-retrace" d="${pencilLoop(date, shape.box, 1)}" pathLength="1"/>
        </g>`);
    }

    trunks.push(`
      <g class="pl-trunk" data-month="${month}">
        <ellipse class="pl-root-shade" cx="${round(form.center(GROVE.trunkBottom))}" cy="${GROVE.plateBottom - 1}" rx="${round(baseWidth * 0.9)}" ry="3"/>
        <path class="pl-bark" d="${path}" fill="url(#plg-bark-${tone})"/>
        <g clip-path="url(#${id}-clip)">
          <rect class="pl-bark-grain" x="${round(centerX - slot / 2)}" y="${GROVE.trunkTop}" width="${round(slot)}" height="${GROVE.trunkBottom - GROVE.trunkTop + 8}" filter="url(#plg-grain)"/>
          <g class="pl-bark-peels">${barkPeels(`${year}-${month}`, form)}</g>
          <g class="pl-lenticels">${lenticels(`${year}-${month}`, form)}</g>
          ${patches.map(({ date, shape }) => `
          <g class="pl-patch" data-date="${date}">
            <path class="pl-patch-rim" d="${shape.rim}"/>
            <path class="pl-patch-body" d="${shape.d}"/>
            <path class="pl-patch-crack" d="${shape.crack}" stroke-width="${shape.crackWidth}"/>
            ${shape.specks.map(s => `<ellipse class="pl-patch-speck" cx="${s.x}" cy="${s.y}" rx="${s.rx}" ry="${s.ry}"/>`).join('')}
          </g>`).join('')}
        </g>
        <path class="pl-bark-edge" d="${path}"/>
      </g>`);
  });

  const labels = months.map((month, index) => {
    const centerX = GROVE.gutter + slot * (index + 0.5);
    return `<text class="pl-month${months.length >= 12 ? ' is-dense' : ''}" data-month-label="${month}" x="${round(centerX)}" y="${GROVE.labelY}">${monthLabel(month)}</text>`;
  }).join('');

  const guides = [1, 10, 20, 31].map(day => {
    const y = round(dayY(day));
    return `
      <text class="pl-ruler-label" x="${GROVE.plateLeft - 7}" y="${round(y + 2.8)}">${day}</text>
      <path class="pl-ruler-tick" d="M${GROVE.plateLeft - 4} ${y}h4"/>
      <path class="pl-guide" d="M${GROVE.plateLeft + 1} ${y}H${GROVE.plateRight - 1}"/>`;
  }).join('');

  const plateW = GROVE.plateRight - GROVE.plateLeft;
  const plateH = GROVE.plateBottom - GROVE.plateTop;

  const barkStops = (lit, mid, shade, rimDark) => `
    <stop offset="0" style="stop-color:var(--pl-bark-rim)"/>
    <stop offset=".12" style="stop-color:${lit}"/>
    <stop offset=".48" style="stop-color:${mid}"/>
    <stop offset=".84" style="stop-color:${shade}"/>
    <stop offset="1" style="stop-color:${rimDark}"/>`;

  const svg = `
    <svg class="pl-grove-art" viewBox="0 0 ${GROVE.width} ${GROVE.height}" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="plg-bark-0" x1="0" x2="1" y1="0" y2="0">${barkStops('var(--pl-bark-lit)', 'var(--pl-bark-mid)', 'var(--pl-bark-shade)', 'var(--pl-bark-rim-dark)')}</linearGradient>
        <linearGradient id="plg-bark-1" x1="0" x2="1" y1="0" y2="0">${barkStops('var(--pl-bark-lit-w)', 'var(--pl-bark-mid-w)', 'var(--pl-bark-shade)', 'var(--pl-bark-rim-dark)')}</linearGradient>
        <linearGradient id="plg-bark-2" x1="0" x2="1" y1="0" y2="0">${barkStops('var(--pl-bark-lit)', 'var(--pl-bark-mid-c)', 'var(--pl-bark-shade-c)', 'var(--pl-bark-rim-dark)')}</linearGradient>
        <linearGradient id="plg-plate-shade" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stop-color="#000" stop-opacity=".44"/>
          <stop offset=".07" stop-color="#000" stop-opacity="0"/>
          <stop offset=".91" stop-color="#000" stop-opacity="0"/>
          <stop offset="1" stop-color="#000" stop-opacity=".5"/>
        </linearGradient>
        <filter id="plg-grain" x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.52 0.05" numOctaves="3" seed="${year}"/>
          <feColorMatrix values="0 0 0 0 0.28  0 0 0 0 0.25  0 0 0 0 0.21  -1.8 0 0 0 1.05"/>
        </filter>
        <filter id="plg-pencil" x="-15%" y="-35%" width="130%" height="170%">
          <feTurbulence type="fractalNoise" baseFrequency="2.2" numOctaves="2" seed="11" result="tooth"/>
          <feDisplacementMap in="SourceGraphic" in2="tooth" scale="0.45" xChannelSelector="R" yChannelSelector="G" result="rough"/>
          <feColorMatrix in="tooth" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  1.9 0 0 0 -0.2" result="grain"/>
          <feComposite in="rough" in2="grain" operator="in"/>
        </filter>
        <clipPath id="plg-frame"><rect x="${GROVE.plateLeft}" y="${GROVE.plateTop}" width="${plateW}" height="${plateH}" rx="1.5"/></clipPath>
        ${defs.join('')}
      </defs>
      <rect class="pl-plate" x="${GROVE.plateLeft}" y="${GROVE.plateTop}" width="${plateW}" height="${plateH}" rx="1.5"/>
      <g class="pl-ruler">${guides}</g>
      <g clip-path="url(#plg-frame)">
        ${trunks.join('')}
        <rect class="pl-plate-vignette" x="${GROVE.plateLeft}" y="${GROVE.plateTop}" width="${plateW}" height="${plateH}" fill="url(#plg-plate-shade)"/>
      </g>
      <rect class="pl-plate-border" x="${GROVE.plateLeft}" y="${GROVE.plateTop}" width="${plateW}" height="${plateH}" rx="1.5"/>
      <g class="pl-halos">${halos.join('')}</g>
      <g class="pl-months">${labels}</g>
    </svg>`;

  return { svg, hotspots };
}
