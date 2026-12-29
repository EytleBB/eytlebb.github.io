import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { LIGHTING_LAYOUT } from './museum-lighting-layout.js?v=lighting-20260922-r6';
import { buildRotunda, buildDisplay, buildRelief, DOME_X, DOME_Z, SOFFIT_OFFSET } from './museum-rotunda.js?v=museum-seams-20261229';
import { createStarlight } from './museum-starlight.js?v=landings-20261216';

import { createWater, waterShader } from './museum-water.js?v=museum-warmup-20261216';
import { ROOM_RADIUS, WATER_EDGE } from './museum-basin.js?v=museum-warmup-20261216';

export function createMuseumArchitecture({ scene, renderer, camera, halfWidth, ceilingY, chunkLength }) {
  const width = halfWidth * 4; // Walking lane and two recessed galleries.
  const covePower = { value: 1 };
  let reflection, floorGroup, matteFloor;
  let reflectionsEnabled = true;
  let blackout = false;
  let starlight, hall, distantHall, display, relief, water;
  const loading = [];
  const loader = new THREE.TextureLoader();
  function texture(name, srgb = false) {
    let done;
    loading.push(new Promise(resolve => { done = resolve; }));
    const map = loader.load('./images/museum/' + name + '.webp', done, undefined, done);
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    if (srgb) map.colorSpace = THREE.SRGBColorSpace;
    return map;
  }
  const brush = texture('brushed');
  const lime = texture('lime', true), limeSurface = texture('lime-surface');
  const walnut = texture('walnut', true), walnutSurface = texture('walnut-surface');
  const granite = texture('granite', true), graniteSurface = texture('granite-surface');
  const pebbles = texture('pebbles', true);

  // Evaluate directional architectural lights (warm coves + cool starry vault)
  // in section coordinates alongside full PBR albedo, roughness, metalness and
  // normal-map modulation. Real picture SpotLights remain the direct artwork key.
  function finish(color, roughness, metalness, bounce, finishType = '') {
    const material = new THREE.MeshStandardMaterial({ color, roughness, metalness, side: THREE.DoubleSide });
    material.onBeforeCompile = shader => {
      shader.uniforms.covePower = covePower;
      if (finishType) {
        const isBrass = finishType === 'brass';
        const isWood = finishType === 'wood';
        const isLime = finishType === 'lime';
        const isSlate = finishType === 'slate';
        const isDarkMetal = finishType === 'darkMetal';
        shader.uniforms.grainMap = { value: isWood ? walnut : isLime ? lime : brush };
        if (!isBrass && !isDarkMetal) {
          shader.uniforms.detailMap = { value: isWood ? walnutSurface : limeSurface };
        }
        const uvScale = isBrass ? 'vec2(0.7, 1.45)'
          : isWood ? 'vec2(0.81)'
          : isLime ? 'vec2(0.58)'
          : isSlate ? 'vec2(0.46)'
          : 'vec2(0.75, 1.25)';

        const mapPatch = isBrass
          ? `float patina = fibre(grainCoord * 1.9) * 0.62 + fibre(grainCoord * 6.8) * 0.38;
             diffuseColor.rgb *= (0.83 + 0.34 * grainColor.r) * (0.92 + 0.14 * (1.0 - patina));`
          : isSlate
          ? `vec3 detail = texture2D(detailMap, grainUV).rgb;
             diffuseColor.rgb *= (0.94 + 0.55 * (detail.b - 0.923)) * (0.92 + 0.16 * grainColor.r);`
          : isDarkMetal
          ? `float darkPatina = fibre(grainCoord * 1.7) * 0.6 + fibre(grainCoord * 6.4) * 0.4;
             diffuseColor.rgb *= (0.84 + 0.30 * grainColor.r) * (0.90 + 0.18 * (1.0 - darkPatina));`
          : `diffuseColor.rgb *= grainColor;
             vec3 detail = texture2D(detailMap, grainUV).rgb;`;

        const roughPatch = isBrass
          ? `roughnessFactor = clamp(roughnessFactor + covePower * (0.46 * (grainColor.r - 0.5) + 0.24 * (patina - 0.5)), 0.14, 0.96);`
          : isLime
          ? `float trowel = fibre(grainCoord * 1.35) * 0.65 + fibre(grainCoord * 4.2) * 0.35;
             roughnessFactor = clamp(roughnessFactor + covePower * ((detail.b - 0.923) * 4.6 + (trowel - 0.5) * 0.28), 0.48, 0.98);`
          : isWood
          ? `float woodPore = fibre(grainCoord * vec2(78.0, 2.2));
             roughnessFactor = clamp(roughnessFactor + covePower * ((detail.b - 0.557) * 4.0 + (woodPore - 0.5) * 0.20), 0.28, 0.90);`
          : isSlate
          ? `roughnessFactor = clamp(roughnessFactor + covePower * ((detail.b - 0.923) * 4.2 + 0.24 * (grainColor.r - 0.5)), 0.24, 0.86);`
          : `roughnessFactor = clamp(roughnessFactor + covePower * (0.36 * (grainColor.r - 0.5) + 0.24 * (darkPatina - 0.5)), 0.20, 0.84);`;

        const metalPatch = isBrass
          ? `metalnessFactor = clamp(metalnessFactor * (1.0 - 0.09 * (1.0 - grainColor.r) - 0.26 * smoothstep(0.52, 0.92, patina)), 0.0, 1.0);`
          : isSlate
          ? `metalnessFactor = clamp(metalnessFactor * (0.74 + 0.52 * grainColor.r - 1.5 * (detail.b - 0.923)), 0.0, 1.0);`
          : isDarkMetal
          ? `metalnessFactor = clamp(metalnessFactor * (0.78 + 0.38 * grainColor.r - 0.28 * smoothstep(0.52, 0.90, darkPatina)), 0.0, 1.0);`
          : '';

        const bumpExpr = isBrass
          ? `vec2(0.08 * (patina - 0.5), 0.28 * (grainColor.r - 0.5))`
          : isLime
          ? `(detail.rg - 0.5) * 1.95`
          : isWood
          ? `(detail.rg - 0.5) * 4.8 + vec2(0.0, (woodPore - 0.5) * 0.12)`
          : isSlate
          ? `(detail.rg - 0.5) * 1.45 + vec2(0.0, 0.10 * (grainColor.r - 0.5))`
          : `vec2(0.10 * (darkPatina - 0.5), 0.24 * (grainColor.r - 0.5))`;

        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', `#include <common>
            uniform sampler2D grainMap, detailMap;`)
          .replace('#include <map_fragment>', `#include <map_fragment>
            vec2 grainUV = grainCoord * ${uvScale};
            vec3 grainColor = texture2D(grainMap, grainUV).rgb;
            ${mapPatch}`)
          .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
            ${roughPatch}`)
          .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
            ${metalPatch}`)
          .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
            {
              vec3 dp1 = dFdx(-vViewPosition), dp2 = dFdy(-vViewPosition);
              vec2 duv1 = dFdx(grainUV), duv2 = dFdy(grainUV);
              vec3 gS = cross(dp2, normal), gT = cross(normal, dp1);
              vec3 T = gS * duv1.x + gT * duv2.x;
              vec3 B = gS * duv1.y + gT * duv2.y;
              float invLength = inversesqrt(max(1e-18, max(dot(T, T), dot(B, B))));
              vec2 bump = ${bumpExpr};
              normal = normalize(normal + (T * bump.x + B * bump.y) * invLength);
            }`);
      }
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>
          varying vec3 surface;
          varying vec3 vWorldPos;
          varying float radial;
          varying vec2 grainCoord;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          surface = position;
          radial = 1.0 - uv.y;
          #ifdef USE_INSTANCING
            // Use the unfolded length of the display for every texture layer.
            grainCoord = vec2(uv.x, position.y * length(instanceMatrix[1].xyz));
            vWorldPos = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
          #else
            vWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
            // Use continuous world coordinates across recycled chunk seams;
            // keep horizontal ceiling slabs isotropic on XZ without diagonal smearing.
            grainCoord = ${finishType === 'slate' ? 'vWorldPos.xz'
              : (finishType === 'brass' || finishType === 'darkMetal') ? 'vec2(vWorldPos.z + vWorldPos.x, vWorldPos.y + vWorldPos.x * 0.5)'
              : 'vec2(vWorldPos.z + vWorldPos.x, vWorldPos.y)'};
          #endif`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec3 surface;
          varying vec3 vWorldPos;
          varying float radial;
          varying vec2 grainCoord;
          uniform float covePower;
          float fleck(vec2 p) {
            vec3 f = fract(p.xyx * vec3(0.1031, 0.1030, 0.0973));
            f += dot(f, f.yzx + 33.33);
            return fract((f.x + f.y) * f.z);
          }
          float fibre(vec2 p) {
            vec2 i = floor(p), f = smoothstep(0.0, 1.0, fract(p));
            return mix(mix(fleck(i), fleck(i + vec2(1, 0)), f.x),
              mix(fleck(i + vec2(0, 1)), fleck(i + vec2(1, 1)), f.x), f.y);
          }
          void addArchLight(vec3 Lworld, vec3 radiance, vec3 N, vec3 V, vec3 albedo, float rough, float metal,
                            inout vec3 outDiff, inout vec3 outSpec) {
            vec3 L = normalize(mat3(viewMatrix) * Lworld);
            float ndl = max(dot(N, L), 0.0);
            if (ndl <= 0.0001) return;
            vec3 H = normalize(V + L);
            float ndh = max(dot(N, H), 0.0);
            float ndv = max(dot(N, V), 0.001);
            float a = max(0.06, rough * rough);
            float a2 = a * a;
            float d = ndh * ndh * (a2 - 1.0) + 1.0;
            float D = a2 / (3.14159265 * d * d + 1e-5);
            vec3 F0 = mix(vec3(0.04), albedo, metal);
            vec3 F = F0 + (1.0 - F0) * pow(1.0 - max(dot(H, V), 0.0), 5.0);
            float spec = min(D * 0.25 / max(0.22, ndl * ndv + 0.14), 5.5);
            outDiff += (1.0 - metal) * albedo * (radiance * ndl * 0.31831);
            outSpec += F * (radiance * spec * ndl);
          }
        `)
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
          vec3 amber = vec3(1.0, 0.64, 0.34);
          vec3 warmKey = vec3(1.0, 0.69, 0.38);
          vec3 coolSky = vec3(0.32, 0.54, 1.0);
          vec3 Vdir = normalize(vViewPosition);
          vec3 indirect = vec3(0.0);
          vec3 archDiff = vec3(0.0);
          vec3 archSpec = vec3(0.0);
          float height = surface.y;
          ${bounce}
          reflectedLight.indirectDiffuse += covePower * indirect;
          reflectedLight.directDiffuse += covePower * archDiff;
          reflectedLight.directSpecular += covePower * archSpec;
        `);
    };
    material.customProgramCacheKey = () => finishType + bounce;
    return material;
  }

  // Brushed metallic micro-finish for near-field physical props (frames, lamp
  // arms and projector housings) that were previously pure constant scalars.
  function metalFinish(material, { uvScale = 2.4, roughAmp = 0.24, metalAmp = 0.18, bumpAmp = 0.22, dualFrame = false } = {}) {
    material.onBeforeCompile = shader => {
      shader.uniforms.covePower = covePower;
      shader.uniforms.grainMap = { value: brush };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>
          varying vec2 vMetalUV;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vMetalUV = uv * ${uvScale.toFixed(2)};`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec2 vMetalUV;
          uniform float covePower;
          uniform sampler2D grainMap;
          float mFleck(vec2 p) {
            vec3 f = fract(p.xyx * vec3(0.1031, 0.1030, 0.0973));
            f += dot(f, f.yzx + 33.33);
            return fract((f.x + f.y) * f.z);
          }
          float mNoise(vec2 p) {
            vec2 i = floor(p), f = smoothstep(0.0, 1.0, fract(p));
            return mix(mix(mFleck(i), mFleck(i + vec2(1, 0)), f.x),
              mix(mFleck(i + vec2(0, 1)), mFleck(i + vec2(1, 1)), f.x), f.y);
          }`)
        .replace('#include <map_fragment>', `#include <map_fragment>
          float mGrain = texture2D(grainMap, vMetalUV).r;
          float mPatina = mNoise(vMetalUV * 2.7) * 0.65 + mNoise(vMetalUV * 8.3) * 0.35;
          diffuseColor.rgb *= (0.87 + 0.26 * mGrain) * (0.94 + 0.12 * (1.0 - mPatina));`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          ${dualFrame
            ? `float innerBevel = smoothstep(0.45, 0.85, vColor.r);
               float baseFrameRough = mix(0.50, 0.24, innerBevel);
               roughnessFactor = mix(roughnessFactor, clamp(baseFrameRough + ${roughAmp.toFixed(2)} * (mGrain - 0.5) + 0.14 * (mPatina - 0.5), 0.14, 0.86), covePower);`
            : `roughnessFactor = clamp(roughnessFactor + covePower * (${roughAmp.toFixed(2)} * (mGrain - 0.5) + 0.16 * (mPatina - 0.5)), 0.14, 0.94);`}`)
        .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
          ${dualFrame
            ? `float frameMetalTarget = mix(0.32, 0.92, smoothstep(0.45, 0.85, vColor.r));
               float frameMetal = frameMetalTarget * (0.90 + 0.16 * mGrain - ${metalAmp.toFixed(2)} * smoothstep(0.55, 0.92, mPatina));
               metalnessFactor = clamp((metalnessFactor / 0.75) * frameMetal, 0.0, 1.0);`
            : `metalnessFactor = clamp(metalnessFactor * (1.0 - 0.08 * (1.0 - mGrain) - ${metalAmp.toFixed(2)} * smoothstep(0.55, 0.92, mPatina)), 0.0, 1.0);`}`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          vec3 mdp1 = dFdx(-vViewPosition), mdp2 = dFdy(-vViewPosition);
          vec2 mduv1 = dFdx(vMetalUV), mduv2 = dFdy(vMetalUV);
          vec3 ms = cross(mdp2, normal), mt = cross(normal, mdp1);
          vec3 mT = ms * mduv1.x + mt * mduv2.x;
          vec3 mB = ms * mduv1.y + mt * mduv2.y;
          float mInv = inversesqrt(max(1e-18, max(dot(mT, mT), dot(mB, mB))));
          vec2 mBump = vec2(0.06 * (mPatina - 0.5), ${bumpAmp.toFixed(2)} * (mGrain - 0.5));
          normal = normalize(normal + (mT * mBump.x + mB * mBump.y) * mInv);`);
    };
    material.customProgramCacheKey = () => `metalFinish:${uvScale}:${roughAmp}:${metalAmp}:${bumpAmp}:${dualFrame}`;
    return material;
  }

  const materials = {};
  materials.vault = finish(0x081028, 0.94, 0, `
    float edge = pow(clamp(radial, 0.0, 1.0), 6.5);
    indirect = vec3(0.004, 0.012, 0.048) * (0.16 + 2.35 * edge)
      * (0.83 + 0.23 * fibre(surface.xz * 1.3));
  `);
  materials.soffit = finish(0x3a4056, 0.50, 0.42, `
    // Trace four continuous contours in section space, independent of mesh UVs.
    vec2 extent = vec2(${ROOM_RADIUS}, ${chunkLength / 2});
    vec2 p = vec2(surface.x, surface.z + extent.y);
    float inner = length(p / vec2(${DOME_X + SOFFIT_OFFSET}, ${DOME_Z + SOFFIT_OFFSET}));
    vec2 q = p / extent;
    float outer = pow(length(q * q * q), 1.0 / 3.0);
    float t = clamp((inner - 1.0) / (inner - outer), 0.0, 1.0);
    float phase = 4.0 * t;
    float aa = max(0.027, 0.5 * fwidth(phase));
    float d = abs(fract(phase) - 0.5);
    float bands = 1.0 - (smoothstep(-aa, aa, d + 0.042) - smoothstep(-aa, aa, d - 0.042));
    // Fade bay-local Z directionality to zero before the chunk boundary (t = 1).
    float bayFade = 1.0 - smoothstep(0.66, 0.96, t);
    float rim = exp(-7.5 * t) * bayFade;
    float outerEave = smoothstep(0.68, 1.0, t);
    // Directional warm grazing radiance from the oval cove + cool indigo vault spill.
    vec3 rimDir = normalize(vec3(-p.x, 0.36, -p.y) + vec3(0.0, 0.001, 0.0));
    addArchLight(rimDir, warmKey * (0.58 * rim + 0.14 * (1.0 - t) * bayFade) * bands,
      normal, Vdir, diffuseColor.rgb, roughnessFactor, metalnessFactor, archDiff, archSpec);
    float smoothX = clamp(p.x / 2.2, -1.0, 1.0);
    addArchLight(normalize(vec3(-smoothX * 0.25, -0.55, 0.0)), warmKey * 0.24 * outerEave * bands,
      normal, Vdir, diffuseColor.rgb, roughnessFactor, metalnessFactor, archDiff, archSpec);
    addArchLight(normalize(vec3(-p.x * 0.35, -0.85, -p.y * 0.2 * bayFade)), coolSky * 0.16 * (1.0 - 0.5 * t) * bands,
      normal, Vdir, diffuseColor.rgb, roughnessFactor, metalnessFactor, archDiff, archSpec);
    indirect = (amber * 0.085 * rim + vec3(0.007, 0.013, 0.032) * (1.0 - t)) * bands;
    reflectedLight.indirectDiffuse *= 0.36 + 0.64 * bands;
    reflectedLight.indirectSpecular *= 0.30 + 0.70 * bands;
  `, 'slate');
  materials.shell = finish(0xa8845a, 0.36, 0.90, `
    float upLight = exp(-abs(height - 3.68) * 2.4);
    float cove = exp(-abs(height - 4.6) * 3.1);
    float foot = 1.0 - smoothstep(0.4, 3.3, height);
    reflectedLight.indirectDiffuse *= 1.0 - 0.84 * foot;
    reflectedLight.indirectSpecular *= 1.0 - 0.52 * foot;
    vec3 coveDir = normalize(vec3(-surface.x * 0.6, 5.8 - height, -(surface.z + ${chunkLength / 2}.0) * 0.4));
    addArchLight(coveDir, warmKey * (0.28 + 0.95 * cove + 0.75 * upLight),
      normal, Vdir, diffuseColor.rgb, roughnessFactor, metalnessFactor, archDiff, archSpec);
    addArchLight(vec3(0.0, 1.0, 0.0), coolSky * 0.24,
      normal, Vdir, diffuseColor.rgb, roughnessFactor, metalnessFactor, archDiff, archSpec);
    indirect = amber * (0.003 + 0.022 * upLight + 0.018 * cove);
  `, 'brass');
  materials.plaster = finish(0xe2ded7, 0.72, 0, `
    vec2 p = grainCoord;
    float falloff = exp(-max(abs(surface.x) - 3.0, 0.0) * 6.8);
    float grain = fibre(p * 45.0);
    float sand = fibre(p * 3.7 + grain * 0.17);
    float foot = exp(-abs(height - 0.22) * 7.2);
    float glaze = exp(-abs(height - 3.16) * 4.0);
    float light = (0.004 + 0.038 * falloff + 0.026 * glaze);
    float centre = exp(-0.76 * surface.z * surface.z);
    vec3 spill = diffuseColor.rgb * vec3(1.0, 0.87, 0.76) * light;
    indirect = spill * (0.42 + 0.78 * centre) + amber * (foot * 0.075 + 0.016 * glaze);
    reflectedLight.indirectDiffuse *= 0.18 + 0.36 * falloff;
    // Cool starry-dome crown rim vs warm plinth uplight gives sculptural 3-point relief.
    float sideSign = sign(vWorldPos.x + 1e-5);
    addArchLight(normalize(vec3(-sideSign * 0.65, 1.0, 0.0)), coolSky * (0.14 + 0.26 * glaze),
      normal, Vdir, diffuseColor.rgb, roughnessFactor, metalnessFactor, archDiff, archSpec);
    addArchLight(normalize(vec3(-sideSign * 0.4, -0.92, 0.0)), amber * 0.32 * foot,
      normal, Vdir, diffuseColor.rgb, roughnessFactor, metalnessFactor, archDiff, archSpec);
    float plaster = 0.9 + grain * 0.11 + sand * 0.1;
    float relief = (grain - 0.5) * 0.0024 + (sand - 0.5) * 0.0035;
    float slope = dFdy(relief) / max(fwidth(p.y), 0.002);
    reflectedLight.directDiffuse *= plaster * (1.0 + clamp(slope, -0.14, 0.14));
    indirect *= plaster;
  `, 'lime');
  materials.gold = finish(0xdcb378, 0.32, 0.93, `
    float grazing = pow(max(0.0, 1.0 - abs(dot(normal, Vdir))), 2.0);
    float nearPoolEdge = smoothstep(2.63, 2.85, abs(surface.x)) * (1.0 - smoothstep(3.15, 3.47, abs(surface.x)));
    float shade = 1.0 - 0.68 * nearPoolEdge * (1.0 - smoothstep(0.35, 2.3, height));
    reflectedLight.indirectSpecular *= shade;
    reflectedLight.indirectDiffuse *= shade;
    float smoothSide = clamp(vWorldPos.x * 0.45, -1.0, 1.0);
    addArchLight(normalize(vec3(-smoothSide * 0.55, 0.85, 0.0)), warmKey * 0.65 * shade,
      normal, Vdir, diffuseColor.rgb, roughnessFactor, metalnessFactor, archDiff, archSpec);
    addArchLight(vec3(0.0, 1.0, 0.0), coolSky * 0.26 * shade,
      normal, Vdir, diffuseColor.rgb, roughnessFactor, metalnessFactor, archDiff, archSpec);
    indirect = shade * amber * (0.005 + 0.016 * grazing);
  `, 'brass');
  materials.wood = finish(0xcac2b9, 0.50, 0.0, `
    float grain = fibre(grainCoord * vec2(96.0, 2.3));
    float topCove = exp(-abs(height - 3.72) * 2.25);
    float botCove = exp(-abs(height - 0.12) * 2.65);
    float smoothSide = clamp(vWorldPos.x * 0.45, -1.0, 1.0);
    // Real directional grazing light from top & bottom LED strips + cool overhead dome fill.
    // Replaces flat height-only tinting so walnut slats show directional depth & satin grain sheen.
    vec3 upDir = normalize(vec3(-smoothSide * 0.32, max(0.18, 3.86 - height), 0.0));
    vec3 lowDir = normalize(vec3(-smoothSide * 0.26, min(-0.14, 0.04 - height), 0.0));
    vec3 skyDir = normalize(vec3(-smoothSide * 0.82, max(0.35, 6.2 - height), 0.0));
    addArchLight(upDir, warmKey * (0.28 + 2.35 * topCove),
      normal, Vdir, diffuseColor.rgb, roughnessFactor, metalnessFactor, archDiff, archSpec);
    addArchLight(lowDir, vec3(1.0, 0.58, 0.26) * (0.14 + 2.15 * botCove),
      normal, Vdir, diffuseColor.rgb, roughnessFactor, metalnessFactor, archDiff, archSpec);
    addArchLight(skyDir, coolSky * (0.16 + 0.24 * smoothstep(0.6, 3.5, height)),
      normal, Vdir, diffuseColor.rgb, roughnessFactor, metalnessFactor, archDiff, archSpec);
    // Keep a restrained indirect base so the shadowed returns between slats remain deep.
    float spill = botCove + topCove;
    indirect = diffuseColor.rgb * (0.018 + grain * 0.09 + 0.28 * spill) + amber * spill * 0.022;
  `, 'wood');
  materials.screen = finish(0x16141d, 0.62, 0.35, `
    float topCove = exp(-abs(height - 3.72) * 2.2);
    float botCove = exp(-abs(height - 0.12) * 2.8);
    float smoothSide = clamp(vWorldPos.x * 0.45, -1.0, 1.0);
    addArchLight(normalize(vec3(-smoothSide * 0.3, 1.0, 0.0)), warmKey * 0.45 * topCove,
      normal, Vdir, diffuseColor.rgb, roughnessFactor, metalnessFactor, archDiff, archSpec);
    addArchLight(normalize(vec3(-smoothSide * 0.3, -1.0, 0.0)), amber * 0.35 * botCove,
      normal, Vdir, diffuseColor.rgb, roughnessFactor, metalnessFactor, archDiff, archSpec);
    indirect = amber * (0.002 + 0.04 * topCove);
  `, 'darkMetal');
  materials.shadow = finish(0x28252d, 0.44, 0.56, `
    float foot = exp(-abs(height - 0.16) * 5.0);
    addArchLight(vec3(0.0, 1.0, 0.0), coolSky * 0.14,
      normal, Vdir, diffuseColor.rgb, roughnessFactor, metalnessFactor, archDiff, archSpec);
    addArchLight(vec3(0.0, -1.0, 0.0), amber * 0.18 * foot,
      normal, Vdir, diffuseColor.rgb, roughnessFactor, metalnessFactor, archDiff, archSpec);
  `, 'darkMetal');
  materials.glass = finish(0xedd6a8, 0.58, 0.12, `
    float glow = pow(abs(dot(normal, Vdir)), 0.6);
    float cloud = fibre(surface.xy * 6.0 + surface.z * 3.4);
    vec2 p = surface.xy + surface.z * 0.65;
    cloud = cloud * 0.61 + fibre(p * 11.0) * 0.26 + fibre(p * 27.0) * 0.13;
    float wave = sin(23.0 * (surface.y - 0.52 * surface.x) + cloud * 8.0);
    indirect = vec3(1.0, 0.78, 0.48) * (0.24 + 1.1 * glow) * (0.38 + cloud * 1.18 + wave * 0.12);
  `);
  materials.lamp = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.6, 2.35, 1.43), side: THREE.DoubleSide });
  materials.warm = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.55, 0.86, 0.37), side: THREE.DoubleSide });
  materials.bronze = metalFinish(new THREE.MeshPhysicalMaterial({
    color: 0xd9b27e, metalness: 0.86, roughness: 0.30, clearcoat: 0.06, clearcoatRoughness: 0.32, envMapIntensity: 1.35,
  }), { uvScale: 3.2, roughAmp: 0.26, metalAmp: 0.20, bumpAmp: 0.26 });
  materials.frame = metalFinish(new THREE.MeshPhysicalMaterial({
    vertexColors: true, color: 0xf2d7a7, metalness: 0.75, roughness: 0.34, clearcoat: 0.08, clearcoatRoughness: 0.28, envMapIntensity: 1.45,
  }), { uvScale: 2.8, roughAmp: 0.24, metalAmp: 0.18, bumpAmp: 0.24, dualFrame: true });
  materials.projector = metalFinish(new THREE.MeshPhysicalMaterial({
    color: 0x26252e, metalness: 0.74, roughness: 0.38, clearcoat: 0.08, clearcoatRoughness: 0.30, envMapIntensity: 1.2,
  }), { uvScale: 4.0, roughAmp: 0.24, metalAmp: 0.22, bumpAmp: 0.20 });

  // Dedicated sunset-lit materials for the rear arrival relief so the glowing
  // sun disc casts directional golden rim light across the wavy bronze ridges
  // and radial warm falloff across the fluted walnut wall behind it.
  const reliefWood = finish(0xcac2b9, 0.48, 0.0, `
    vec3 toSun = vec3(0.0, 2.14, -0.19) - surface;
    float sunDist = length(toSun);
    float radialGlow = exp(-sunDist * 0.52);
    float flank = smoothstep(1.8, 5.2, abs(surface.x));
    vec3 sunDir = normalize(vec3(-toSun.x, toSun.y, 0.55));
    addArchLight(sunDir, warmKey * (0.24 + 2.9 * radialGlow),
      normal, Vdir, diffuseColor.rgb, roughnessFactor, metalnessFactor, archDiff, archSpec);
    addArchLight(vec3(0.0, 0.92, -0.38), coolSky * (0.18 + 0.34 * flank + 0.22 * smoothstep(2.2, 4.4, height)),
      normal, Vdir, diffuseColor.rgb, roughnessFactor, metalnessFactor, archDiff, archSpec);
    indirect = diffuseColor.rgb * (0.02 + 0.18 * radialGlow) + amber * 0.10 * radialGlow;
  `, 'wood');
  const reliefRidge = finish(0x2e272e, 0.31, 0.78, `
    vec3 toSun = vec3(0.0, 2.14, -0.19) - surface;
    float sunDist = length(toSun);
    float radialGlow = exp(-sunDist * 0.44);
    float crest = smoothstep(0.30, 1.50, height);
    float fresnel = pow(1.0 - abs(dot(normal, Vdir)), 2.0);
    vec3 sunDir = normalize(vec3(-toSun.x, toSun.y + 0.32, 0.44));
    addArchLight(sunDir, warmKey * (0.58 + 3.1 * radialGlow) * (0.45 + 0.85 * crest),
      normal, Vdir, diffuseColor.rgb, roughnessFactor, metalnessFactor, archDiff, archSpec);
    addArchLight(vec3(0.0, 0.95, -0.30), coolSky * 0.26,
      normal, Vdir, diffuseColor.rgb, roughnessFactor, metalnessFactor, archDiff, archSpec);
    indirect = amber * (0.015 + 0.115 * radialGlow * (0.35 + 0.65 * fresnel) * crest);
  `, 'darkMetal');
  const reliefBackRidge = finish(0x1b1721, 0.42, 0.62, `
    vec3 toSun = vec3(0.0, 2.14, -0.19) - surface;
    float radialGlow = exp(-length(toSun) * 0.44);
    vec3 sunDir = normalize(vec3(-toSun.x, toSun.y + 0.45, 0.45));
    addArchLight(sunDir, warmKey * (0.32 + 1.8 * radialGlow),
      normal, Vdir, diffuseColor.rgb, roughnessFactor, metalnessFactor, archDiff, archSpec);
    addArchLight(vec3(0.0, 0.95, -0.30), coolSky * 0.18,
      normal, Vdir, diffuseColor.rgb, roughnessFactor, metalnessFactor, archDiff, archSpec);
    indirect = amber * (0.008 + 0.055 * radialGlow);
  `, 'darkMetal');

  const emitters = new Map([materials.lamp, materials.warm].map(material => [material, material.color.clone()]));

  function mount(group, pieces) {
    for (const { geometry, material } of pieces) {
      const mesh = new THREE.Mesh(geometry, material);
      if (emitters.has(material) || material === materials.glass) mesh.layers.enable(1);
      group.add(mesh);
    }
  }

  // Each section owns four transforms, shared across the finishes of its
  // display walls. Only the transforms change when the artwork is retargeted.
  function attachDisplays(group) {
    const walls = display.map(({ geometry, material }) => {
      const mesh = new THREE.InstancedMesh(geometry, material, 4);
      if (emitters.has(material)) mesh.layers.enable(1);
      else mesh.receiveShadow = true;
      group.add(mesh);
      return mesh;
    });
    let count = 0;
    return (side, localZ) => {
      const index = count++;
      const matrix = new THREE.Matrix4();
      return (widthRatio, heightRatio) => {
        // The flat part extends at least 30 cm past either side of the print.
        const span = 0.62 + 0.38 * widthRatio;
        const rise = 0.86 + 0.14 * heightRatio;
        matrix.makeScale(side, rise, side * span).setPosition(0, 0, localZ);
        for (const wall of walls) {
          wall.setMatrixAt(index, matrix);
          wall.instanceMatrix.needsUpdate = true;
          wall.boundingSphere = null;
        }
        return { span, rise };
      };
    };
  }

  function attachChunk(group) {
    if (!hall) {
      const originZ = group.position.z;
      const layout = { materials, halfWidth, ceilingY, chunkLength };
      water = createWater(scene, originZ, chunkLength / 2);
      reflection.material.uniforms.waves.value = water.waves;
      hall = buildRotunda(layout);
      distantHall = buildRotunda(layout, true);
      display = buildDisplay(materials, halfWidth);
      floorShader.uniforms.bayOrigin.value = originZ;
      if (reflection) reflection.material.uniforms.bayOrigin.value = originZ;
    }
    const lod = new THREE.LOD();
    lod.position.z = -chunkLength / 2;
    for (const pieces of [hall, distantHall]) {
      const level = new THREE.Group();
      level.position.z = chunkLength / 2;
      mount(level, pieces);
      lod.addLevel(level, pieces === hall ? 0 : 26);
    }
    group.add(lod);
    starlight ??= createStarlight({ ceilingY, length: chunkLength });
    starlight.setBlackout(blackout);
    starlight.attach(group);
    return attachDisplays(group);
  }

  const floorShader = {
    name: 'RotundaStone',
    uniforms: { color: {value: null}, tDiffuse: {value: null}, textureMatrix: {value: null},
      bayOrigin: {value: 0},
      stationSpacing: {value: chunkLength}, poolStrength: {value: 1},
      pebbles: {value: pebbles}, granite: {value: granite},
      slabDetail: {value: graniteSurface},
      waves: {value: null}, waveStart: {value: 0}, waterTime: {value: 0},
    },
    vertexShader: `uniform mat4 textureMatrix; varying vec4 vReflection; varying vec3 vWorld;
      void main() { vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
        vReflection = textureMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform sampler2D tDiffuse;
      uniform float bayOrigin, stationSpacing, poolStrength;
      uniform sampler2D granite, slabDetail;
      varying vec4 vReflection; varying vec3 vWorld;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 cell = floor(p), f = smoothstep(0.0, 1.0, fract(p));
        return mix(mix(hash(cell), hash(cell + vec2(1, 0)), f.x),
          mix(hash(cell + vec2(0, 1)), hash(cell + vec2(1, 1)), f.x), f.y);
      }
      float ggxSpec(vec3 N, vec3 V, vec3 L, float rough) {
        vec3 H = normalize(V + L);
        float ndh = max(dot(N, H), 0.0);
        float ndl = max(dot(N, L), 0.0);
        float a = max(0.08, rough * rough);
        float a2 = a * a;
        float d = ndh * ndh * (a2 - 1.0) + 1.0;
        return min(a2 / (3.14159265 * d * d + 1e-5), 8.0) * ndl;
      }
      ${waterShader}
      void main() {
        vec2 p = vWorld.xz;
        float x = abs(p.x);
        vec2 slab = vec2(p.x * 1.3 + p.y * 0.2, p.y * 0.74);
        float wash = noise(slab) + 0.35 * noise(slab * 4.0);
        vec2 streak = vec2(p.x * 68.0, p.y * 6.0 + wash * 2.8);
        float grain = mix(noise(streak), 0.5, smoothstep(0.52, 1.5, length(fwidth(streak))));
        float finish = 0.83 + wash * 0.16 + grain * 0.12;
        // Preserve the original two stone finishes at the curved joint.
        vec2 du = dFdx(p) * 0.25, dv = dFdy(p) * 0.25;
        float phase = (p.y - bayOrigin) * 12.56637061 / stationSpacing;
        float distanceFade = smoothstep(18.0, 82.0, distance(cameraPosition, vWorld));
        vec3 fog = vec3(0.0056, 0.0065, 0.0144);
        vec2 uv = vReflection.xy / vReflection.w;
        vec3 view = normalize(cameraPosition - vWorld);
        if (x > ${WATER_EDGE}) {
          float screen = 5.9 - 0.61 * pow(abs(cos(phase * 0.5)), 4.0);
          vec3 water = shallowWater(p, view, uv, screen - x - 0.1);
          gl_FragColor = vec4(mix(water, fog, distanceFade), 1.0);
          return;
        }
        float border = x - 1.98 - 0.34 * cos(phase);
        float apron = smoothstep(-0.01, 0.01, border);
        vec2 stoneUV = p * 0.25;
        vec3 stone = textureGrad(granite, stoneUV, du, dv).rgb;
        vec3 detail = textureGrad(slabDetail, stoneUV, du, dv).rgb;

        // Real granite micro-normal and expanded roughness map from slabDetail.
        vec3 N = normalize(vec3((detail.r - 0.5) * 0.72, 1.0, (detail.g - 0.5) * 0.72 + (grain - 0.5) * 0.08));
        float rough = clamp(0.20 + (detail.b - 0.68) * 1.65 + (0.5 - apron) * 0.05, 0.14, 0.86);

        // Bay-local coordinates: dome center every 14 m, artwork station every 7 m.
        float halfBay = stationSpacing * 0.5;
        float domeZ = mod(p.y - bayOrigin, stationSpacing) - halfBay;
        float artZ = mod(p.y - bayOrigin + halfBay, halfBay) - halfBay * 0.5;

        // Grounded ambient occlusion right alongside each curved display plinth.
        float nearDisplayZ = 1.0 - smoothstep(1.35, 2.55, abs(artZ));
        float plinthAO = 1.0 - 0.34 * smoothstep(2.48, 2.98, x) * nearDisplayZ;

        // Base stone response under darker nocturne contrast.
        vec3 albedo = mix(vec3(0.145, 0.195, 0.265), vec3(0.41, 0.345, 0.265), apron) * stone * finish;
        vec3 direct = vec3(0.0);
        vec3 spec = vec3(0.0);

        // 1. Cool starry-dome overhead skylight: vertical ambient fill plus a
        // seamless sum of the two nearest 14 m oval domes (zero chunk-seam jump).
        vec3 skyBase = vec3(0.22, 0.38, 0.72) * 0.28 * poolStrength;
        direct += albedo * skyBase * max(N.y, 0.0);
        spec += skyBase * ggxSpec(N, view, vec3(0.0, 1.0, 0.0), rough) * 0.024;
        float domeNextZ = domeZ - (domeZ >= 0.0 ? stationSpacing : -stationSpacing);
        for (int i = 0; i < 2; i++) {
          float dz = i == 0 ? domeZ : domeNextZ;
          float env = smoothstep(stationSpacing, stationSpacing * 0.55, abs(dz));
          vec3 domeVec = vec3(-p.x, 5.9, -dz);
          vec3 domeL = domeVec * inversesqrt(dot(domeVec, domeVec));
          float domePool = exp(-(p.x * p.x * 0.14 + dz * dz * 0.055)) * env;
          vec3 coolRad = vec3(0.22, 0.38, 0.72) * 0.72 * domePool * poolStrength;
          direct += albedo * coolRad * max(dot(N, domeL), 0.0);
          spec += coolRad * ggxSpec(N, view, domeL, rough) * 0.042;
        }

        // 2. Warm artwork-spot spill pools: sum both corridor sides and both
        // nearest 7 m stations (zero jump across 7 m / 14 m seams or x = 0).
        float artNextZ = artZ - (artZ >= 0.0 ? halfBay : -halfBay);
        for (int sideIdx = 0; sideIdx < 2; sideIdx++) {
          float sideSign = sideIdx == 0 ? -1.0 : 1.0;
          float dx = p.x - sideSign * 2.22;
          float xFalloff = exp(-dx * dx * 0.62);
          if (xFalloff < 0.002) continue;
          for (int i = 0; i < 2; i++) {
            float az = i == 0 ? artZ : artNextZ;
            float env = smoothstep(halfBay, halfBay * 0.52, abs(az));
            vec3 spotVec = vec3(sideSign * 2.18 - p.x, 2.85, -az);
            vec3 spotL = spotVec * inversesqrt(dot(spotVec, spotVec));
            float spotPool = xFalloff * exp(-az * az * 0.36) * env;
            vec3 warmRad = vec3(1.0, 0.74, 0.45) * spotPool * 0.96 * poolStrength;
            direct += albedo * warmRad * max(dot(N, spotL), 0.0);
            spec += warmRad * ggxSpec(N, view, spotL, rough) * (0.056 + 0.036 * apron);
          }
        }

        // 3. Grazing warm sill light along the water/plinth edge (smooth across x = 0).
        float sill = exp(-abs(x - 2.92) * 4.4);
        float smoothSide = clamp(p.x / 1.5, -1.0, 1.0);
        vec3 sillL = normalize(vec3(smoothSide * 0.88, 0.26, 0.0));
        vec3 sillRad = vec3(0.95, 0.54, 0.22) * sill * poolStrength;
        direct += albedo * sillRad * 0.24;
        spec += sillRad * ggxSpec(N, view, sillL, max(0.24, rough)) * 0.038;

        vec3 base = (albedo * 0.72 + direct) * plinthAO;
        vec2 offset = (detail.rg - 0.5) * 0.026 + vec2(0.0, (grain - 0.5) * 0.0024);
        float mip = 1.65 + rough * 2.35;
        vec3 reflected = texture2D(tDiffuse, uv + offset, mip).rgb;
        float ndv = max(dot(N, view), 0.0);
        float fresnel = (0.048 + (0.56 - 0.22 * rough) * pow(1.0 - ndv, 4.0)) * (0.72 + 0.28 * plinthAO);
        vec3 result = mix(base, reflected, fresnel) + spec * plinthAO;
        result += vec3(0.085, 0.046, 0.018) * sill * poolStrength * plinthAO;

        result = mix(result, fog, distanceFade);
        gl_FragColor = vec4(result, 1.0);
      }`,
  };

  function makeFloor(length) {
    const group = new THREE.Group();
    floorGroup = group;
    reflection = new Reflector(new THREE.PlaneGeometry(width, length), {
      clipBias: 0.003, textureWidth: 1, textureHeight: 1,
      multisample: Math.min(4, renderer.capabilities.maxSamples),
      shader: floorShader, color: 0xffffff,
    });
    reflection.name = 'Rotunda planar reflection';
    const reflectedTexture = reflection.getRenderTarget().texture;
    // Resolve to a bounded linear target *before* mip generation. A single
    // extreme highlight can otherwise blow out a whole tile in the blur.
    reflectedTexture.type = THREE.UnsignedByteType;
    reflectedTexture.generateMipmaps = true;
    reflectedTexture.minFilter = THREE.LinearMipmapLinearFilter;
    // A mirror camera must never clone the player's spatial-audio listener.
    const mirrorCamera = reflection.getReflectionCamera(camera);
    mirrorCamera.clear();
    mirrorCamera.layers.set(0);
    reflection.rotation.x = -Math.PI / 2;
    reflection.position.y = LIGHTING_LAYOUT.floorY;
    reflection.material.toneMapped = false;
    group.add(reflection);
    scene.add(group);
    setReflectionsEnabled(reflectionsEnabled);
    return group;
  }

  function makeRearWall() {
    const group = new THREE.Group();
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(width, ceilingY), materials.screen);
    wall.position.y = ceilingY / 2;
    wall.rotation.y = Math.PI;
    group.add(wall);
    if (!blackout) {
      relief = new THREE.Group();
      mount(relief, buildRelief({ ...materials, wood: reliefWood, shadow: reliefRidge, screen: reliefBackRidge }));
      group.add(relief);
    }
    scene.add(group);
    return group;
  }

  function resize() {
    if (!reflection || !reflectionsEnabled) return;
    // Give enlarged floor details enough samples, while bounding the secondary
    // view instead of allocating another native 4K/HiDPI scene.
    const ratio = Math.min(renderer.getPixelRatio(), 1536 / Math.max(window.innerWidth, window.innerHeight));
    const w = Math.max(320, Math.round(window.innerWidth * ratio));
    const h = Math.max(240, Math.round(window.innerHeight * ratio));
    reflection.getRenderTarget().setSize(w, h);
  }
  function setBlackout(value) {
    blackout = Boolean(value);
    covePower.value = blackout ? 0 : 1;
    starlight?.setBlackout(blackout);
    if (relief) relief.visible = !blackout;
    for (const [material, color] of emitters) {
      if (blackout) material.color.setRGB(0, 0, 0);
      else material.color.copy(color);
    }
    syncFloorPools();
  }
  function syncFloorPools() {
    const strength = blackout || !reflectionsEnabled ? 0 : 1;
    floorShader.uniforms.poolStrength.value = strength;
    if (reflection) reflection.material.uniforms.poolStrength.value = strength;
  }
  function setReflectionsEnabled(value) {
    reflectionsEnabled = Boolean(value);
    if (water) water.spray.visible = reflectionsEnabled;
    syncFloorPools();
    if (!reflection) return;
    // Hiding Reflector also prevents its onBeforeRender secondary camera pass.
    reflection.visible = reflectionsEnabled;
    if (reflectionsEnabled) {
      if (matteFloor) {
        matteFloor.removeFromParent();
        matteFloor.material.dispose();
        // The plane geometry is shared with Reflector and remains owned by it.
        matteFloor = null;
      }
      resize();
      return;
    }
    if (!matteFloor) {
      const material = new THREE.MeshLambertMaterial({ color: 0x141318,
        emissive: 0x19151f, reflectivity: 0, fog: true });
      matteFloor = new THREE.Mesh(reflection.geometry, material);
      matteFloor.name = 'Unreflective horror floor';
      matteFloor.position.copy(reflection.position);
      matteFloor.rotation.copy(reflection.rotation);
      floorGroup.add(matteFloor);
    }
  }
  function updateWater(dt, z) {
    if (reflectionsEnabled && water) water.update(dt, z, reflection.material.uniforms);
  }
  function prewarmWater(render) {
    if (!reflectionsEnabled || !water) return render();
    water.prewarm(camera.position.z - chunkLength / 2, reflection.material.uniforms, render);
  }
  return { ready: Promise.all(loading), updateWater, prewarmWater, splash: impact => water.splash(impact),
    materials, attachChunk, makeFloor, makeRearWall, resize, setBlackout, setReflectionsEnabled };
}
