import { VisitorContacts } from './museum-collisions.js?v=landings-20261216';
import { STAND_PARTS, STAND_TOP } from './museum-plaque-layout.js?v=landings-20261216';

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

// The cap follows the same profile as the rendered stone, including the
// curved ends and the height scale of this specific artwork.
export function displayTop(t) {
  return 3.16 - 0.62 * Math.pow(Math.abs(t) / 2.85, 5);
}

function displayContact(hit, slot, centre) {
  const { side, span, rise = 1 } = slot;
  const along = (hit.p.z - centre) / span;
  const angle = Math.max(0, Math.min(1.18 * 1.43, Math.atan2(Math.abs(along) - 1.67, 3.7 - Math.abs(hit.p.x))));
  const x = side * (3.7 - 0.58 * Math.cos(angle));
  const z = centre + Math.sign(along) * span * (Math.min(Math.abs(along), 1.67) + 0.58 * Math.sin(angle));
  const dx = hit.p.x - x, dz = hit.p.z - z;
  const distance = Math.hypot(dx, dz);
  const top = (displayTop(angle ? 1.67 + angle / 1.43 : along) + 0.028) * rise;
  // Keep the existing clearance in front of the prints at walking height.
  const margin = hit.feet > 1.3 ? 0.31 : angle ? 0.36 : 0.52;
  if (distance >= margin || hit.above(top, 'wall')) return;
  hit.slide(distance ? dx / distance : -side, distance ? dz / distance : 0, margin - distance);
}

export function createBasin({ origin, spacing, chunks, enabled, splash, bodies = [], speakers = [] }) {
  const contacts = new VisitorContacts();
  const jump = { height: 0, approach: Infinity, wallSide: 0, wallX: 3.12, clearance: displayTop(0) + 0.03 };

  function jumpTarget(p, feet, wishX, wishZ) {
    if (!enabled()) return null;
    if (contacts.support === 'stand') {
      jump.height = 1.94;
      jump.wallSide = Math.sign(p.x);
      jump.approach = Infinity;
      return jump;
    }
    if (feet > 0.45) return null;
    let nearest = 3;
    for (const chunk of chunks) {
      if (chunk.group.visible === false) continue;
      for (const slot of chunk.slots) {
        if (!slot.stand?.visible) continue;
        const target = slot.stand.position;
        const dx = target.x - slot.side * STAND_PARTS[0].centre[2] - p.x;
        const dz = chunk.group.position.z + target.z - p.z;
        const distance = Math.hypot(dx, dz);
        if (distance >= nearest) continue;
        // Only boost a jump right beside the stand or approaching its face.
        if (distance > 0.56 && (dx * wishX + dz * wishZ <= 0 ||
            Math.abs(dx * wishZ - dz * wishX) > 0.45 * Math.hypot(wishX, wishZ))) continue;
        nearest = distance;
      }
    }
    if (nearest === 3) return null;
    jump.wallSide = 0;
    jump.height = STAND_TOP + 0.34 - feet;
    jump.approach = nearest;
    return jump;
  }

  function constrain(p, v, feet = 0, previousFeet = feet, grounded = true, height = 1.65) {
    contacts.begin(p, v, feet, previousFeet, grounded, height);
    for (const item of bodies) contacts.debris(item.body);
    const side = Math.sign(p.x);
    const dz = p.z - origin;
    const open = enabled();
    const outside = open ? screenRadius(dz, spacing) - 0.40 : 2.6;
    if (Math.abs(p.x) > outside) {
      p.x = side * outside;
      if (v.x * side > 0) v.x = 0;
    }
    for (const rig of speakers) {
      const { x, z } = rig.group.position;
      if (!rig.group.visible || Math.abs(p.z - z) > 1) continue;
      for (const box of rig.boxes) {
        if (box.root.visible) contacts.box(x, box.y, z, box.hx, box.hy, box.hz, 'speaker');
      }
    }
    if (Math.abs(p.x) > 1.1 && Math.abs(p.x) < 4.16) {
      for (const chunk of chunks) {
        const offset = chunk.group.position.z;
        if (chunk.group.visible === false || p.z > offset || p.z < offset - 2 * spacing) continue;
        for (const slot of chunk.slots) {
          if (slot.side !== side) continue;
          const centre = offset + slot.pic.position.z;
          if (Math.abs(p.z - centre) > 3.1) continue;
          if (open) {
            displayContact(contacts, slot, centre);
            if (slot.stand?.visible) {
              const { x, z } = slot.stand.position;
              for (const part of STAND_PARTS) {
                const { centre: c, size } = part;
                contacts.box(x - side * c[2], c[1], offset + z, size[2] / 2, size[1] / 2, size[0] / 2,
                  part === STAND_PARTS[0] ? 'stand' : 'base', 0.23);
              }
            }
          }
          if (contacts.head > 2.3) {
            for (const fixture of slot.fixtures || []) {
              if (!fixture.group.visible || fixture.broken) continue;
              for (const b of fixture.boxes) {
                contacts.box(b.x, b.y, offset + b.z, b.hx, b.hy, b.hz, 'lamp');
              }
            }
          }
        }
      }
    }
    return contacts;
  }

  // Leave headroom beneath the lowered ring around each dome. The visitor
  // ducks as the ceiling sweeps down over the two outer ends of a display.
  function headroom(x, z) {
    const localZ = z - origin;
    const dz = localZ - spacing * (2 * Math.floor(localZ / (2 * spacing)) + 1);
    const radius = Math.hypot(x / 4.65, dz / 6.38);
    if (radius < 0.94) return 6.7 - 1.48 * radius ** 2 - 0.64 * radius ** 4;
    return Math.max(3.89, 4.88 - 6.5 * (radius - 0.94));
  }

  function depth(x) {
    if (!enabled()) return 0;
    const t = Math.min(1, Math.max(0, (Math.abs(x) - WATER_EDGE) / 0.48));
    return WATER_DEPTH * t * t * (3 - 2 * t);
  }
  return { constrain, depth, splash, jumpTarget, headroom };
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

  function reset() {
    height.fill(0);
    previous.fill(0);
    pixels.fill(128);
    remaining = accumulator = 0;
  }

  function update(dt, z) {
    if (!remaining) return false;
    follow(z);
    accumulator += Math.min(dt, 0.1) * 60;
    if (accumulator < 1) return false;
    while (accumulator >= 1 && remaining) {
      advance();
      accumulator--;
      if (!--remaining) reset();
    }
    return true;
  }
  return { pixels, disturb, update, reset, get start() { return start; } };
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
