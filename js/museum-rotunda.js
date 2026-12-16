import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RIB_LIGHT_CHANNEL } from './museum-lighting-layout.js?v=lighting-20260922-r6';
import { PLAQUE_WIDTH, PLAQUE_HEIGHT, plaquePlacement } from './museum-plaque-layout.js?v=guestbook-20260922-r2';

import { screenRadius, ROOM_RADIUS } from './museum-basin.js?v=water-20261216';

const turn = 2 * Math.PI;

// One complete oval per hall section. The dome, its reveal and every fibre
// sample the same surface. x and z are normalised coordinates in its plan.
export const DOME_X = 4.65;
export const DOME_Z = 6.38;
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

  function skin(material, across, along, sample) {
    if (distant) {
      across = Math.max(1, Math.ceil(across / 3));
      along = Math.max(1, Math.ceil(along / 3));
    }
    const geometry = new THREE.PlaneGeometry(1, 1, across, along);
    const positions = geometry.attributes.position;
    for (let j = 0; j <= along; j++) {
      for (let i = 0; i <= across; i++) {
        positions.setXYZ(j * (across + 1) + i, ...sample(i / across, j / along));
      }
    }
    geometry.computeVertexNormals();
    add(material, geometry);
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
  function leafTop(t) {
    return 3.16 - 0.62 * Math.pow(Math.abs(t) / 2.85, 5);
  }
  function wrap(material, start, end) {
    skin(material, 64, 1, (u, v) => {
      const t = 5.7 * (u - 0.5);
      const [y0, d0] = start(leafTop(t)), [y1, d1] = end(leafTop(t));
      return leaf(t, THREE.MathUtils.lerp(y0, y1, v), THREE.MathUtils.lerp(d0, d1, v));
    });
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
    skin(m.gold, 1, 1, (u, v) => leaf(end, 0.22 + v * (leafTop(end) - 0.192), u * 0.24));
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
  });

  function rim(u, offset, down) {
    const x = Math.cos(turn * u), z = Math.sin(turn * u);
    return [x * (DOME_X + offset), canopyHeight(x, z, ceilingY) - down, z * (DOME_Z + offset) - half];
  }
  function band(material, inner, outer, top, bottom) {
    skin(material, 160, 1, (u, v) => rim(u, THREE.MathUtils.lerp(inner, outer, v),
      THREE.MathUtils.lerp(top, bottom, v)));
  }
  band(m.gold, 0, 0, -0.02, 0.14);
  band(m.lamp, 0, -0.025, 0.14, 0.168);
  band(m.lamp, -0.025, -0.045, 0.168, 0.165);
  band(m.shell, -0.045, -0.045, 0.165, 0.32);
  band(m.gold, -0.045, -0.022, 0.32, 0.34);
  band(m.shell, -0.022, 0.24, 0.34, 0.41);
  band(m.shadow, 0.24, 0.32, 0.41, 0.35);
  band(m.warm, 0.32, 0.35, 0.35, 0.36);
  band(m.shell, 0.35, 0.39, 0.36, 0.47);
  skin(m.soffit, 160, 12, (u, v) => {
    const [x, y, z] = rim(u, 0.39, 0.47);
    const factor = 1 / Math.max(Math.abs(x) / ROOM_RADIUS, Math.abs(z + half) / half);
    const scale = THREE.MathUtils.lerp(1, factor, v);
    return [x * scale, THREE.MathUtils.lerp(y, 3.89, Math.sin(v * Math.PI / 2)), (z + half) * scale - half];
  });

  for (const side of [-1, 1]) {
    // The outer screen follows the edge of the shallow basin.
    function screenX(z) {
      return side * screenRadius(z, half);
    }
    skin(m.screen, 112, 1, (u, v) => {
      const z = -chunkLength * u;
      return [screenX(z), v * 5.3, z];
    });
    for (let i = 0; i < 96; i += distant ? 3 : 1) {
      const z = -chunkLength * (i + 0.5) / 96;
      const x = screenX(z) - side * 0.052;
      const stave = new THREE.BoxGeometry(0.115, 3.79, 0.042);
      add(i % 8 === 0 ? m.gold : m.wood, stave.rotateY(side * 0.3).translate(x, 1.895, z));
    }
    for (const y of [0.12, 3.72]) {
      const points = Array.from({ length: 97 }, (_, i) => {
        const z = -chunkLength * i / 96;
        return [screenX(z) - side * 0.14, y, z];
      });
      wire(m.warm, points, 0.022);
    }

    for (const z of [-half / 2, -half * 1.5]) {
      // The small writing lectern stands in the gap beyond the curved return.
      const label = plaquePlacement(side, 0, 0, z, halfWidth);
      const footX = label.x + side * 0.074;
      add(m.gold, new THREE.BoxGeometry(0.058, PLAQUE_HEIGHT + 0.022, PLAQUE_WIDTH + 0.022)
        .translate(label.x + side * 0.034, label.y, label.z));
      add(m.shadow, new THREE.BoxGeometry(0.046, label.y, 0.078)
        .translate(footX, label.y / 2, label.z));
      add(m.gold, new THREE.BoxGeometry(0.16, 0.035, 0.32).translate(footX, 0.0175, label.z));

    }

    // Flush bronze transition between the stone and the sloping pool bed.
    add(m.gold, new THREE.BoxGeometry(0.066, 0.014, chunkLength)
      .translate(side * halfWidth, 0.004, -half));
    for (const z of [0, -half]) {
      // Slender tapering columns open out like a fan. The ribs fork above
      // eye level and grow back into the rim of the oval rather than crossing it.
      const x = side * (halfWidth - 0.095);
      add(m.shadow, new THREE.CylinderGeometry(0.17, 0.211, 0.22, 32).translate(x, 0.11, z));
      add(m.gold, new THREE.CylinderGeometry(0.176, 0.18, 0.035, 32).translate(x, 0.235, z));
      const sweep = z === 0 ? 0.81 : 2.19;
      const rise = z === 0 ? 4.02 : 4.94;
      function columnRadius(v) {
        return 0.10 + 0.069 * (1 - v) ** 3 + 0.21 * v ** 6;
      }
      skin(m.gold, 40, 24, (u, v) => {
        const neck = columnRadius(v);
        return [x + side * sweep * v ** 4 + neck * Math.cos(turn * u),
          0.24 + rise * v, z + neck * Math.sin(turn * u)];
      });
      const channel = RIB_LIGHT_CHANNEL;
      function spine(inset) {
        return Array.from({ length: 25 }, (_, i) => {
          const v = i / 24;
          const face = x + side * (sweep * v ** 4 - columnRadius(v));
          return [face - side * inset, 0.24 + v * rise, z];
        });
      }
      wire(m.gold, spine(0), channel.housingThickness);
      wire(m.lamp, spine(channel.emitterInset - channel.housingInset), channel.emitterThickness);
      for (let i = -8; i <= 8; i += distant ? 2 : 1) {
        const spread = i / 8;
        skin(i % 4 === 0 ? m.gold : m.shell, 8, 18, (u, v) => {
          const bend = v * v;
          const fan = (0.04 + 2.14 * bend) * spread;
          const reach = (z === 0 ? 0.71 : 2.38) * (1 - spread * spread * 0.25);
          const radius = (0.018 + 0.049 * bend) * (distant ? 1.65 : 1);
          const y = 0.52 + (z === 0 ? 4.29 : 5.08) * v - 0.25 * bend * spread ** 2;
          return [x + side * (0.06 + reach * bend + radius * Math.cos(u * turn)),
            y, z + fan + radius * Math.sin(u * turn)];
        });
      }
    }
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
