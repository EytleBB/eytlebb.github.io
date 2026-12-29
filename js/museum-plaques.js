import * as THREE from 'three';
import { PLAQUE_WIDTH, PLAQUE_HEIGHT, STAND_PARTS, plaquePlacement } from './museum-plaque-layout.js?v=landings-20261216';

// Texture records belong to resident artwork slots, not the infinite hall.
export function createMuseumPlaques({ lang, halfWidth = 3 }) {
  const text = (zh, en, ko) => lang === 'en' ? en : lang === 'ko' ? ko : zh;
  const records = new Map();
  const summaries = new Map();
  const plaqueGeometry = new THREE.PlaneGeometry(PLAQUE_WIDTH, PLAQUE_HEIGHT);
  const standGeometry = STAND_PARTS.map(part => new THREE.BoxGeometry(...part.size));
  const titleGeometry = new THREE.BoxGeometry(0.74, 0.13, 0.028);
  const titleShadowGeometry = new THREE.PlaneGeometry(0.74 + 0.22, 0.13 + 0.22);
  const titleShadowMaterial = new THREE.ShaderMaterial({
    vertexShader: `
      varying vec2 vOffset;
      void main() {
        vOffset = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      varying vec2 vOffset;
      void main() {
        vec2 halfSize = vec2(0.37, 0.065);
        float contact = length(max(abs(vOffset) - halfSize, 0.0));
        float drop = length(max(abs(vOffset + vec2(0.0, 0.040)) - halfSize, 0.0));
        float shade = 0.42 * exp(-58.0 * contact) + 0.34 * (1.0 - smoothstep(0.0, 0.068, drop));
        float fade = 1.0 - smoothstep(24.0, 56.0, gl_FragCoord.z / gl_FragCoord.w);
        gl_FragColor = vec4(0.0, 0.0, 0.0, min(0.72, shade) * fade);
      }`,
    transparent: true, depthWrite: false,
  });
  const standShadowGeometry = new THREE.PlaneGeometry(0.74, 0.52);
  standShadowGeometry.rotateX(-Math.PI / 2);
  const standShadowMaterial = new THREE.ShaderMaterial({
    vertexShader: `
      varying vec2 vPos;
      void main() {
        vPos = uv * 2.0 - 1.0;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      varying vec2 vPos;
      void main() {
        // Rectangular base footprint (0.32 x 0.16) centered inside the 0.74 x 0.52 pad.
        vec2 q = abs(vPos * vec2(0.37, 0.26)) - vec2(0.16, 0.08);
        float d = length(max(q, 0.0));
        float contact = 0.56 * exp(-36.0 * d) + 0.28 * (1.0 - smoothstep(0.0, 0.18, d));
        float fade = 1.0 - smoothstep(18.0, 48.0, gl_FragCoord.z / gl_FragCoord.w);
        gl_FragColor = vec4(0.0, 0.0, 0.0, contact * fade);
      }`,
    transparent: true, depthWrite: false,
  });
  // Keep the title on the front; side/back faces sample the bronze canvas margin.
  const titleUV = titleGeometry.attributes.uv;
  for (let i = 0; i < titleUV.count; i++) if (i < 16 || i >= 20) titleUV.setXY(i, 0, 0);
  const serif = '"Noto Serif CJK SC", "Songti SC", "Batang", Georgia, serif';
  const sans = '"Noto Sans CJK SC", "PingFang SC", system-ui, sans-serif';

  function fitText(ctx, value, width, size, min = 13) {
    while (size > min) {
      ctx.font = `${size}px ${serif}`;
      if (ctx.measureText(value).width <= width) return value;
      size--;
    }
    ctx.font = `${size}px ${serif}`;
    const chars = Array.from(value);
    while (chars.length && ctx.measureText(chars.join('') + '…').width > width) chars.pop();
    return chars.join('') + '…';
  }

  function surface(width, height, metallic = false) {
    const canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    const material = new THREE.MeshStandardMaterial({
      map: texture,
      roughness: metallic ? 0.34 : 0.86,
      metalness: metallic ? 0.48 : 0.04,
      emissive: 0xffffff,
      emissiveMap: texture,
      emissiveIntensity: metallic ? 0.21 : 0.22,
      polygonOffset: !metallic,
      polygonOffsetFactor: -1,
    });
    material.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
          float pHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
          float pNoise(vec2 p) {
            vec2 i = floor(p), f = smoothstep(0.0, 1.0, fract(p));
            return mix(mix(pHash(i), pHash(i + vec2(1, 0)), f.x),
              mix(pHash(i + vec2(0, 1)), pHash(i + vec2(1, 1)), f.x), f.y);
          }`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          #ifdef USE_MAP
            float pGrain = pNoise(vMapUv * ${metallic ? 'vec2(18.0, 210.0)' : 'vec2(140.0, 140.0)'});
            roughnessFactor = clamp(roughnessFactor + ${(metallic ? 0.18 : 0.10).toFixed(2)} * (pGrain - 0.5), 0.18, 0.96);
          #endif`)
        .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
          #ifdef USE_MAP
            ${metallic ? 'metalnessFactor = clamp(metalnessFactor * (0.86 + 0.24 * pGrain), 0.0, 1.0);' : ''}
          #endif`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          #ifdef USE_MAP
            vec3 pdp1 = dFdx(-vViewPosition), pdp2 = dFdy(-vViewPosition);
            vec2 pduv1 = dFdx(vMapUv), pduv2 = dFdy(vMapUv);
            vec3 ps = cross(pdp2, normal), pt = cross(normal, pdp1);
            vec3 pT = ps * pduv1.x + pt * pduv2.x;
            vec3 pB = ps * pduv1.y + pt * pduv2.y;
            float pInv = inversesqrt(max(1e-18, max(dot(pT, pT), dot(pB, pB))));
            float pFade = 1.0 - smoothstep(0.002, 0.012, length(fwidth(vMapUv)));
            vec2 pBump = vec2(0.0, ${(metallic ? 0.14 : 0.07).toFixed(2)} * (pGrain - 0.5) * pFade);
            normal = normalize(normal + (pT * pBump.x + pB * pBump.y) * pInv);
          #endif`);
    };
    material.customProgramCacheKey = () => metallic ? 'plaque-bronze' : 'plaque-card';
    return { canvas, texture, material };
  }

  function drawPlaqueTitle(ctx, title) {
    // Keep short titles prominent; fit the full 40-character name in two lines.
    let lines;
    let size = 54;
    for (; size >= 24; size--) {
      ctx.font = `${size}px ${serif}`;
      lines = [];
      let line = '';
      for (const char of Array.from(title)) {
        if (line && ctx.measureText(line + char).width > 512) {
          const space = line.lastIndexOf(' ');
          if (space > 0) {
            lines.push(line.slice(0, space));
            line = line.slice(space + 1);
          } else {
            lines.push(line);
            line = '';
          }
        }
        line += char;
      }
      if (line) lines.push(line.trimEnd());
      if (lines.length <= 2) break;
    }
    ctx.textBaseline = 'middle';
    const lineHeight = size * 1.3;
    lines.forEach((line, i) => ctx.fillText(line, 48, 176 + (i - (lines.length - 1) / 2) * lineHeight));
    ctx.textBaseline = 'alphabetic';
  }

  function draw(record) {
    const summary = summaries.get(record.id);
    const title = summary?.title || 'NULL';
    const ctx = record.plaque.canvas.getContext('2d');
    ctx.fillStyle = '#bca47d'; ctx.fillRect(0, 0, 608, 384);
    ctx.fillStyle = '#eee8db'; ctx.fillRect(3, 3, 602, 378);
    ctx.fillStyle = '#73614b'; ctx.font = `25px ${sans}`;
    ctx.fillText(record.id.replace(/\.[^.]+$/, '').toUpperCase(), 48, 67);
    ctx.fillStyle = '#262c2b';
    drawPlaqueTitle(ctx, title);
    ctx.fillStyle = '#c7b89d'; ctx.fillRect(48, 268, 512, 1);
    ctx.font = `28px ${sans}`; ctx.fillStyle = '#554736';
    ctx.fillText(`${text('评论', 'Comments', '댓글')} ${summary?.commentsCount ?? 0}`, 48, 325);
    record.plaque.texture.needsUpdate = true;

    const label = record.title.canvas.getContext('2d');
    label.fillStyle = '#b9a582'; label.fillRect(0, 0, 864, 138);
    label.fillStyle = '#68573e'; label.fillRect(12, 12, 840, 1); label.fillRect(12, 125, 840, 1);
    label.fillStyle = '#282c29'; label.textAlign = 'center';
    label.textBaseline = 'middle';
    label.fillText(fitText(label, title, 810, 60, 20), 432, 69);
    record.title.texture.needsUpdate = true;
  }

  function acquire(id) {
    let record = records.get(id);
    if (!record) {
      record = { id, refs: 0, plaque: surface(608, 384, false), title: surface(864, 138, true) };
      records.set(id, record); draw(record);
    }
    record.refs++;
    return record;
  }
  function release(record) {
    if (!record || --record.refs > 0) return;
    for (const item of [record.plaque, record.title]) { item.texture.dispose(); item.material.dispose(); }
    records.delete(record.id);
  }
  function bind(slot, id) {
    if (slot.plaqueRecord?.id === id) return;
    const old = slot.plaqueRecord;
    const record = acquire(id);
    slot.plaqueRecord = record;
    slot.plaque.material = record.plaque.material;
    slot.titlePlaque.material = record.title.material;
    slot.plaque.userData.artworkId = id;
    release(old);
  }
  function attach(slot, materials) {
    const plaque = new THREE.Mesh(plaqueGeometry);
    const stand = new THREE.Group();
    STAND_PARTS.forEach(({ centre, finish }, i) => {
      const mesh = new THREE.Mesh(standGeometry[i], materials[finish]);
      mesh.position.set(...centre);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      stand.add(mesh);
    });
    const standShadow = new THREE.Mesh(standShadowGeometry, standShadowMaterial);
    standShadow.renderOrder = 7;
    const titleShadow = new THREE.Mesh(titleShadowGeometry, titleShadowMaterial);
    titleShadow.renderOrder = 7;
    const title = new THREE.Mesh(titleGeometry);
    // Three's default materials are immediately replaced on bind.
    plaque.material.dispose(); title.material.dispose();
    plaque.userData.kind = 'plaque'; plaque.userData.slot = slot;
    slot.parent.add(plaque, title, stand, standShadow, titleShadow);
    slot.stand = stand;
    slot.standShadow = standShadow;
    slot.titleShadow = titleShadow;
    slot.plaque = plaque; slot.titlePlaque = title;
  }
  function layout(slot, width, frameBorder) {
    const p = plaquePlacement(slot.side, width, frameBorder, slot.frame.position.z, halfWidth);
    slot.plaque.position.set(p.x, p.y, p.z);
    slot.plaque.rotation.y = p.rotationY;
    slot.stand.position.set(p.x, 0, p.z);
    slot.stand.rotation.y = p.rotationY;
    if (slot.standShadow) {
      // Base foot sits at local z = -0.074 (offset along wall side +x by slot.side * 0.074).
      slot.standShadow.position.set(p.x + slot.side * 0.074, 0.0085, p.z);
      slot.standShadow.rotation.y = p.rotationY;
    }
    slot.titlePlaque.position.set(slot.side * (halfWidth - 0.03), 0.61, slot.frame.position.z);
    slot.titlePlaque.rotation.y = p.rotationY;
    if (slot.titleShadow) {
      slot.titleShadow.position.set(slot.side * (halfWidth - 0.005), slot.titlePlaque.position.y, slot.frame.position.z);
      slot.titleShadow.rotation.y = p.rotationY;
    }
  }
  function update(summary) {
    if (!summary?.id) return;
    const old = summaries.get(summary.id);
    const next = {
      title: summary.title || 'NULL',
      commentsCount: Number.isSafeInteger(summary.commentsCount) && summary.commentsCount > 0 ? summary.commentsCount : 0,
    };
    summaries.set(summary.id, next);
    // Bound metadata cache independently from the number of works in the archive.
    if (summaries.size > 256) summaries.delete(summaries.keys().next().value);
    if (old?.title === next.title && old?.commentsCount === next.commentsCount) return;
    const record = records.get(summary.id);
    if (record) draw(record);
  }
  return { attach, bind, layout, update, residentIds: () => [...records.keys()] };
}
