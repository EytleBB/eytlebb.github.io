// Distances in metres, shared by the room, collision boundaries and optics.
export const ROOM_RADIUS = 5.9;
export const WATER_EDGE = 3.033;
export const WATER_DEPTH = 0.155;
export const SCREEN_HEIGHT = 3.72;

// The screen fans out from the curved pool to a straight head rail.
export function screenRadius(z, spacing, height = 0) {
  const bow = 0.61 * Math.cos(Math.PI * z / spacing) ** 4;
  return ROOM_RADIUS - bow * Math.max(0, 1 - height / SCREEN_HEIGHT);
}

export function pictureAim(width, height, centre, maxHeight) {
  const top = 3.16 * (0.86 + 0.14 * height / maxHeight) + 0.028;
  const reach = 1.12 + 0.17 * width + 0.09 * height;
  const targetY = centre - height * 0.065;
  const run = reach - 0.34, fall = top + 0.18 - targetY;
  const distance = Math.hypot(run, fall);
  // The upper corners are closer to the lens than the lower ones.
  const rise = centre + height / 2 - targetY;
  const radius = Math.hypot(width / 2, rise * run / distance);
  const angle = Math.atan2(radius + 0.13, distance - rise * fall / distance - 0.192);
  return { top, reach, targetY, angle: Math.min(0.82, angle + 0.045) };
}

// Resolve a walking disc against each nearby obstacle, removing only the
// inward component of velocity so glancing contact slides along the wall.
function separate(p, v, x, z, radius) {
  const dx = p.x - x, dz = p.z - z;
  const d2 = dx * dx + dz * dz;
  if (d2 >= radius * radius) return;
  const d = Math.sqrt(d2);
  const nx = d ? dx / d : 1, nz = d ? dz / d : 0;
  p.x += nx * (radius - d);
  p.z += nz * (radius - d);
  const inward = Math.min(0, nx * v.x + nz * v.z);
  v.x -= inward * nx;
  v.z -= inward * nz;
}

export function createBasin({ origin, spacing, chunks, enabled, splash }) {
  function constrain(p, v) {
    const side = Math.sign(p.x);
    if (Math.abs(p.x) < 2.6) return;
    if (!enabled()) {
      p.x = side * 2.6;
      if (v.x * side > 0) v.x = 0;
      return;
    }
    const dz = p.z - origin;
    const outside = screenRadius(dz, spacing) - 0.40;
    if (Math.abs(p.x) > outside) {
      p.x = side * outside;
      if (v.x * side > 0) v.x = 0;
    }
    if (Math.abs(p.x) > 4.16) return;
    for (const chunk of chunks) {
      const z = p.z - chunk.group.position.z;
      if (z > 0 || z < -2 * spacing) continue;
      for (const slot of chunk.slots) {
        if (slot.side !== side) continue;
        const centre = chunk.group.position.z + slot.pic.position.z;
        const along = p.z - centre;
        if (Math.abs(along) > 3) continue;
        const span = slot.span;
        const flat = 1.67 * span;
        const nearest = Math.max(-flat, Math.min(flat, along));
        separate(p, v, side * 3.12, centre + nearest, 0.52);
        // Curved returns are a quarter ellipse around the display ends.
        const end = Math.sign(along);
        if (Math.abs(along) > flat) {
          const a = Math.min(1.69, Math.atan2((Math.abs(along) - flat) / span, 3.7 - Math.abs(p.x)));
          separate(p, v, side * (3.7 - 0.58 * Math.cos(a)),
            centre + end * (flat + 0.58 * Math.sin(a) * span), 0.36);
        }
        separate(p, v, side * 3.05, centre + side * 2.4, 0.33);
      }
    }
  }
  function depth(x) {
    if (!enabled()) return 0;
    const t = Math.min(1, Math.max(0, (Math.abs(x) - WATER_EDGE) / 0.48));
    return WATER_DEPTH * t * t * (3 - 2 * t);
  }
  return { constrain, depth, splash };
}

// Two independent, world-anchored height fields in one texture. A moving
// 12 m window follows the visitor in integer cell increments. A damped
// shallow-water wave equation advances at 60 Hz, c = sqrt(g * depth).
export const GRID = 96, ROWS = 384, SCALE = 32;
export function createRipples(origin, spacing) {
  const stride = GRID * 2;
  const size = stride * ROWS;
  let height = new Float32Array(size), previous = new Float32Array(size);
  const pixels = new Uint8ClampedArray(size * 4).fill(128);
  const edge = new Int32Array(ROWS);
  const k = 9.81 * WATER_DEPTH * (SCALE / 60) ** 2; // CFL < 0.5
  let start = -Infinity, remaining = 0, accumulator = 0;

  function follow(z) {
    if (Math.abs(z - start - 6) < 1) return;
    const next = Math.round(z) - 6;
    const shift = Math.min(size, Math.abs(next - start) * SCALE * stride);
    for (const field of [height, previous]) {
      if (next > start) field.copyWithin(0, shift).fill(0, size - shift);
      else field.copyWithin(shift, 0, size - shift).fill(0, 0, shift);
    }
    pixels.fill(128);
    start = next;
    for (let j = 0; j < ROWS; j++) {
      edge[j] = Math.floor((screenRadius(start + j / SCALE - origin, spacing) - WATER_EDGE - 0.1) * SCALE);
    }
  }

  function disturb(x, z, energy, vx = 0, vz = 0) {
    if (Math.abs(x) <= WATER_EDGE || Math.abs(x) >= screenRadius(z - origin, spacing) - 0.1) return;
    if (Math.abs(z - start - 6) >= 5) follow(z);
    const cx = (Math.abs(x) - WATER_EDGE) * SCALE;
    const cy = (z - start) * SCALE;
    const side = x < 0 ? 0 : GRID;
    // Texture X grows away from the walkway in both basins.
    const speed = Math.hypot(vx, vz);
    const dx = speed ? Math.sign(x) * vx / speed : 0;
    const dz = speed ? vz / speed : 0;
    const drive = Math.min(1, speed / 3);
    for (let j = Math.floor(cy) - 9; j <= cy + 9; j++) {
      for (let i = Math.max(0, Math.floor(cx) - 9); i <= Math.min(edge[j] - 1, cx + 9); i++) {
        const along = (i - cx) * dx + (j - cy) * dz;
        const r2 = ((i - cx) ** 2 + (j - cy) ** 2 - 0.46 * drive * along * along) / 13;
        const index = j * stride + side + i;
        // A depression and a raised rim displace nearly equal volumes.
        // Inject horizontal momentum as a positive bow and negative wake.
        const envelope = 0.028 * energy * Math.exp(-r2);
        const impulse = drive * along * 0.24 * envelope;
        const delta = (r2 - 1) * envelope + impulse;
        height[index] += delta;
        previous[index] += delta * 0.68 - impulse * 0.32;
      }
    }
    remaining = 240;
  }

  function advance() {
    for (let j = 1; j < ROWS - 1; j++) {
      const damping = 0.975 * Math.min(1, Math.min(j, ROWS - j - 1) / 24);
      for (let side = 0; side <= GRID; side += GRID) {
        for (let x = 0, i = j * stride + side; x < edge[j]; x++, i++) {
          const h = height[i];
          const left = x ? height[i - 1] : h;
          const right = x + 1 < edge[j] ? height[i + 1] : h;
          const back = x < edge[j - 1] ? height[i - stride] : h;
          const front = x < edge[j + 1] ? height[i + stride] : h;
          const laplace = left + right + front + back - 4 * h;
          previous[i] = h + damping * (h - previous[i] + k * laplace) - 0.0006 * h;
          const b = i * 4;
          pixels[b] = 128 + (right - left) * SCALE * 220;
          pixels[b + 1] = 128 + (front - back) * SCALE * 220;
          pixels[b + 2] = 128 + h * 2000;
          pixels[b + 3] = 128 + laplace * 5400;
        }
      }
    }
    const swap = height;
    height = previous;
    previous = swap;
  }

  function update(dt, z) {
    if (!remaining) return false;
    follow(z);
    accumulator += Math.min(dt, 0.1) * 60;
    if (accumulator < 1) return false;
    while (accumulator >= 1 && remaining) {
      advance();
      accumulator--;
      if (!--remaining) {
        pixels.fill(128);
        height.fill(0);
        previous.fill(0);
        accumulator = 0;
      }
    }
    return true;
  }
  return { pixels, disturb, update, get start() { return start; } };
}

// Resolve ejection into the direction of travel and a perpendicular axis.
// The moving foot sweeps an open crescent. Vertical entry displaces a full ring.
export function sprayVelocity(impact, theta, lift, spread) {
  const { vx, vz, entrySpeed = 0, power, foot = 0 } = impact;
  const speed = Math.hypot(vx, vz);
  const forwardX = speed ? vx / speed : 0;
  const forwardZ = speed ? vz / speed : -1;
  const scale = Math.sqrt(power);
  const radius = spread * scale;
  const forward = Math.cos(theta) * radius + speed * (entrySpeed ? 0.29 : 0.44) * Math.min(scale, 1);
  const lateral = (Math.sin(theta) + 0.15 * foot) * radius;
  return {
    vx: forwardX * forward - forwardZ * lateral,
    vz: forwardZ * forward + forwardX * lateral,
    vy: scale * lift,
  };
}
