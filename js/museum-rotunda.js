import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

import { screenRadius, ROOM_RADIUS, SCREEN_HEIGHT, displayTop } from './museum-basin.js?v=landings-20261216';

const turn = 2 * Math.PI;

// One complete oval per hall section. The dome, its reveal and every fibre
// sample the same surface. x and z are normalised coordinates in its plan.
export const DOME_X = 4.65;
export const DOME_Z = 6.38;
export const SOFFIT_OFFSET = 0.39;
export function canopyHeight(x, z, ceilingY) {
  const r2 = x * x + z * z;
  return ceilingY - 1.48 * r2 - 0.64 * r2 * r2 + 0.64 * x * x;
}

// Bake the static pieces into one mesh per finish. Vertex normals and UVs
// survive merging, so there is no extra draw per stave, fold or pendant.
function workshop(distant = false) {
  const bins = new Map();

  function add(material, geometry) {
    if (!bins.has(material)) bins.set(material, []);
    bins.get(material).push(geometry);
  }

  function skin(material, across, along, sample, { weldU = false, flatOuterV = false, zeroEdgeNZ = false } = {}) {
    if (distant) {
      across = Math.max(1, Math.ceil(across / 3));
      along = Math.max(1, Math.ceil(along / 3));
    }
    const geometry = new THREE.PlaneGeometry(1, 1, across, along);
    const positions = geometry.attributes.position;
    for (let j = 0; j <= along; j++) {
      for (let i = 0; i <= across; i++) {
        positions.setXYZ(j * (across + 1) + i, ...sample(i / across, j / along, across));
      }
    }
    geometry.computeVertexNormals();
    const normals = geometry.attributes.normal;
    const cols = across + 1;
    if (weldU) {
      for (let j = 0; j <= along; j++) {
        const a = j * cols, b = j * cols + across;
        let nx = normals.getX(a) + normals.getX(b);
        let ny = normals.getY(a) + normals.getY(b);
        let nz = normals.getZ(a) + normals.getZ(b);
        const len = Math.hypot(nx, ny, nz) || 1;
        nx /= len; ny /= len; nz /= len;
        normals.setXYZ(a, nx, ny, nz);
        normals.setXYZ(b, nx, ny, nz);
      }
    }
    if (flatOuterV) {
      for (let i = 0; i <= across; i++) {
        const idx = along * cols + i;
        normals.setXYZ(idx, 0, Math.sign(normals.getY(idx)) || 1, 0);
      }
    }
    if (zeroEdgeNZ) {
      for (let j = 0; j <= along; j++) {
        for (const i of [0, across]) {
          const idx = j * cols + i;
          const nx = normals.getX(idx), ny = normals.getY(idx);
          const len = Math.hypot(nx, ny) || 1;
          normals.setXYZ(idx, nx / len, ny / len, 0);
        }
      }
    }
    add(material, geometry);
    return geometry;
  }

  function wire(material, points, radius, closed = false) {
    const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)), closed);
    add(material, new THREE.TubeGeometry(curve, distant ? Math.ceil(points.length / 3) : points.length,
      radius, distant ? 4 : 6, closed));
  }

  function finish() {
    const parts = [];
    for (const [material, pieces] of bins) {
      const merged = mergeGeometries(pieces, false);
      for (const piece of pieces) piece.dispose();
      merged.computeBoundingSphere();
      parts.push({ geometry: merged, material });
    }
    return parts;
  }
  return { add, skin, wire, finish };
}

export function buildDisplay(m, halfWidth) {
  const { skin, finish } = workshop();
  // An independent stone leaf with curved returns. Each end sweeps away
  // from the artwork and rolls down to reveal the chamber behind it.
  function leaf(t, y, depth) {
    const end = Math.max(0, Math.abs(t) - 1.67);
    const angle = end * 1.43;
    const x = halfWidth + 0.7 - (0.7 - depth) * Math.cos(angle);
    const span = Math.min(Math.abs(t), 1.67) + (0.7 - depth) * Math.sin(angle);
    return [x, y, Math.sign(t) * span];
  }
  function wrap(material, start, end) {
    const strip = skin(material, 64, 1, (u, v) => {
      const t = 5.7 * (u - 0.5);
      const [y0, d0] = start(displayTop(t)), [y1, d1] = end(displayTop(t));
      return leaf(t, THREE.MathUtils.lerp(y0, y1, v), THREE.MathUtils.lerp(d0, d1, v));
    });
    // An X+Z projection reverses direction on the left return. Accumulate
    // signed distance from the centre along each row of the curved panel.
    const { position, uv } = strip.attributes;
    const cols = strip.parameters.widthSegments + 1;
    for (let row = 0; row < position.count; row += cols) {
      const centre = row + (cols - 1) / 2;
      uv.setX(centre, 0);
      for (const direction of [-1, 1]) {
        let length = 0;
        for (let i = centre + direction; i >= row && i < row + cols; i += direction) {
          length += Math.hypot(position.getX(i) - position.getX(i - direction),
            position.getZ(i) - position.getZ(i - direction));
          uv.setX(i, direction * length);
        }
      }
    }
  }
  wrap(m.plaster, () => [0.22, 0], top => [top, 0]);
  wrap(m.gold, top => [top, 0], top => [top + 0.028, 0.006]);
  wrap(m.gold, top => [top + 0.028, 0.006], top => [top + 0.028, 0.24]);
  wrap(m.wood, top => [top + 0.028, 0.24], () => [0.22, 0.24]);
  wrap(m.gold, () => [0.22, 0.24], () => [0.22, 0]);
  wrap(m.warm, () => [0.19, 0.019], () => [0.22, 0.019]);
  wrap(m.shadow, () => [0, 0.095], () => [0.22, 0.095]);
  wrap(m.shadow, () => [0, 0.23], () => [0.22, 0.23]);
  for (const end of [-2.85, 2.85]) {
    skin(m.shadow, 1, 1, (u, v) => leaf(end, 0.22 * v, 0.095 + u * 0.135));
    skin(m.gold, 1, 1, (u, v) => leaf(end, 0.22 + v * (displayTop(end) - 0.192), u * 0.24));
  }
  return finish();
}

export function buildRotunda({ materials: m, halfWidth, ceilingY, chunkLength }, distant = false) {
  const { add, skin, wire, finish } = workshop(distant);
  const half = chunkLength / 2;

  // A deep dished ceiling with an oval aperture. The outer soffit meets
  // the next room at a flat seam, leaving an unobstructed central opening.
  skin(m.vault, 144, 30, (u, v) => {
    const x = Math.cos(turn * u) * v, z = Math.sin(turn * u) * v;
    return [x * DOME_X, canopyHeight(x, z, ceilingY), z * DOME_Z - half];
  }, { weldU: true });

  function rim(u, offset, down) {
    const x = Math.cos(turn * u), z = Math.sin(turn * u);
    return [x * (DOME_X + offset), canopyHeight(x, z, ceilingY) - down, z * (DOME_Z + offset) - half];
  }
  function band(material, inner, outer, top, bottom) {
    skin(material, 160, 1, (u, v) => rim(u, THREE.MathUtils.lerp(inner, outer, v),
      THREE.MathUtils.lerp(top, bottom, v)), { weldU: true });
  }
  band(m.gold, 0, 0, -0.02, 0.14);
  band(m.lamp, 0, -0.025, 0.14, 0.168);
  band(m.lamp, -0.025, -0.045, 0.168, 0.165);
  band(m.shell, -0.045, -0.045, 0.165, 0.32);
  band(m.gold, -0.045, -0.022, 0.32, 0.34);
  band(m.shell, -0.022, 0.24, 0.34, 0.41);
  band(m.shadow, 0.24, 0.32, 0.41, 0.35);
  band(m.warm, 0.32, 0.35, 0.35, 0.36);
  band(m.shell, 0.35, SOFFIT_OFFSET, 0.36, 0.47);
  const eaveY = 3.89;
  const corner = Math.atan2(half * (DOME_X + SOFFIT_OFFSET), ROOM_RADIUS * (DOME_Z + SOFFIT_OFFSET)) / turn;
  skin(m.soffit, 160, 12, (u, v, segments) => {
    const [x, y, z] = rim(u, SOFFIT_OFFSET, 0.47);
    // Land the closest outer vertex on each corner so even the coarse mesh
    // closes against the straight wall without cutting across the joint.
    const quadrantU = Math.min(u % 0.5, 0.5 - u % 0.5);
    if (v === 1 && Math.abs(quadrantU - corner) < 0.5 / segments) {
      return [Math.sign(x) * ROOM_RADIUS, eaveY, z > -half ? 0 : -chunkLength];
    }
    const dx = Math.abs(x) / ROOM_RADIUS, dz = Math.abs(z + half) / half;
    // Only the footprint reaches the rectangular seam. The curved ceiling
    // levels out on a sixth-order superellipse before reaching each corner.
    const scale = THREE.MathUtils.lerp(1, 1 / Math.max(dx, dz), v);
    const outer = Math.cbrt(Math.hypot(dx ** 3, dz ** 3));
    const t = Math.min(1, (scale - 1) / (scale * (1 - outer)));
    return [x * scale, THREE.MathUtils.lerp(y, eaveY, Math.sin(t * Math.PI / 2)), (z + half) * scale - half];
  }, { weldU: true, flatOuterV: true });

  for (const side of [-1, 1]) {
    // The backing and fins share the same lean. A narrow recessed fascia
    // closes the gap below the soffit without crossing the ceiling grooves.
    skin(m.screen, 112, 1, (u, v) => {
      const z = -chunkLength * u, y = v * SCREEN_HEIGHT;
      return [side * screenRadius(z, half, y), y, z];
    }, { zeroEdgeNZ: true });
    const headX = side * ROOM_RADIUS;
    const fasciaDepth = 0.13;
    add(m.shadow, new THREE.BoxGeometry(fasciaDepth, eaveY - SCREEN_HEIGHT, chunkLength)
      .translate(headX - side * fasciaDepth / 2, (SCREEN_HEIGHT + eaveY) / 2, -half));
    for (let i = 0; i < 96; i += distant ? 3 : 1) {
      const z = -chunkLength * (i + 0.5) / 96;
      const baseX = side * screenRadius(z, half);
      const lean = (headX - baseX) / SCREEN_HEIGHT;
      const stave = new THREE.BoxGeometry(0.115, SCREEN_HEIGHT, 0.042)
        .rotateY(side * 0.3).translate(baseX - side * 0.052, SCREEN_HEIGHT / 2, z)
        .applyMatrix4(new THREE.Matrix4().makeShear(0, 0, lean, 0, 0, 0));
      add(m.wood, stave);
    }
    wire(m.warm, [0, -half, -chunkLength].map(z => [headX - side * 0.14, SCREEN_HEIGHT, z]), 0.022);
    wire(m.warm, Array.from({ length: 97 }, (_, i) => {
      const z = -chunkLength * i / 96;
      return [side * (screenRadius(z, half) - 0.14), 0.12, z];
    }), 0.022);

    // Flush bronze transition between the stone and the sloping pool bed.
    add(m.gold, new THREE.BoxGeometry(0.066, 0.014, chunkLength)
      .translate(side * halfWidth, 0.004, -half));
  }

  return finish();
}

// A fluted sunset relief seals the first gallery behind the arrival point.
export function buildRelief(m) {
  const { add, skin, wire, finish } = workshop();
  for (let i = -59; i <= 59; i++) {
    const x = i * 0.096;
    const depth = 0.088 + 0.054 * Math.cos(x * 4.72);
    add(m.wood, new THREE.BoxGeometry(0.069, 4.5, depth).translate(x, 2.25, -depth / 2));
  }
  add(m.glass, new THREE.SphereGeometry(1.04, 80, 48).scale(1, 1, 0.08).translate(0, 2.14, -0.19));
  for (const radius of [1.13, 1.21, 1.42]) {
    add(m.gold, new THREE.TorusGeometry(radius, 0.017, 8, 144).translate(0, 2.14, -0.18));
  }
  for (let i = 0; i < 5; i++) {
    function ridge(u, v) {
      const x = (u - 0.5) * 11.8;
      const y = 1.72 - i * 0.27 + 0.24 * Math.sin(x * 1.37 + i * 1.64) + 0.16 * Math.cos(x * 2.12 - i);
      return [x, y * v, -0.29 - 0.019 * i];
    }
    skin(i % 2 === 0 ? m.shadow : m.screen, 144, 1, ridge);
    wire(i === 0 ? m.warm : m.gold, Array.from({ length: 145 }, (_, j) => ridge(j / 144, 1)), 0.012);
  }
  return finish();
}
