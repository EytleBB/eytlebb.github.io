import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { LIGHTING_LAYOUT } from './museum-lighting-layout.js?v=lighting-20260922-r6';
import { buildRotunda, buildDisplay, buildRelief } from './museum-rotunda.js?v=water-20261216';
import { createStarlight } from './museum-starlight.js?v=water-20261216';

import { createWater, waterShader } from './museum-water.js?v=water-20261216';
import { WATER_EDGE } from './museum-basin.js?v=water-20261216';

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

  // Evaluate indirect light in section coordinates so it travels with recycled
  // walls. Only the real picture spots contribute to the direct lighting term.
  function finish(color, roughness, metalness, bounce, finishType = '') {
    const material = new THREE.MeshStandardMaterial({ color, roughness, metalness, side: THREE.DoubleSide });
    material.onBeforeCompile = shader => {
      shader.uniforms.covePower = covePower;
      if (finishType) {
        const metal = finishType === 'brass';
        const wood = finishType === 'wood';
        shader.uniforms.grainMap = { value: metal ? brush : wood ? walnut : lime };
        if (!metal) shader.uniforms.detailMap = { value: wood ? walnutSurface : limeSurface };
        shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
          uniform sampler2D grainMap, detailMap;`)
          .replace('#include <map_fragment>', `#include <map_fragment>
          vec2 grainUV = vec2(
            #ifdef USE_INSTANCING
              (grainAlong - 0.5) * 5.7,
            #else
              surface.z + surface.x,
            #endif
            surface.y) * ${metal ? 'vec2(0.7, 1.45)' : wood ? '0.81' : '0.58'};
          vec3 grainColor = texture2D(grainMap,grainUV).rgb;
          ${metal ? 'diffuseColor.rgb *= 0.82 + 0.36 * grainColor.r;' :
            'diffuseColor.rgb *= grainColor; vec3 detail = texture2D(detailMap,grainUV).rgb;'}`)
          .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          roughnessFactor = clamp(roughnessFactor + ${metal ? '0.43 * (grainColor.r - 0.5)' :
            '0.36 * (detail.b - 0.55)'},0.18,1.0);`)
          .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          vec3 dp1 = dFdx(-vViewPosition), dp2 = dFdy(-vViewPosition);
          vec2 duv1 = dFdx(grainUV), duv2 = dFdy(grainUV);
          vec3 s = cross(dp2,normal), t = cross(normal,dp1);
          vec3 T = s * duv1.x + t * duv2.x;
          vec3 B = s * duv1.y + t * duv2.y;
          float invLength = inversesqrt(max(1e-18,max(dot(T,T),dot(B,B))));
          vec2 bump = ${metal ? 'vec2(0.0,0.14 * (grainColor.r - 0.5))' :
            '(detail.rg - 0.5) * 1.7'};
          normal = normalize(normal + (T * bump.x + B * bump.y) * invLength);`);
      }
      shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>
        varying vec3 surface;
        varying float radial; varying float grainAlong;`).replace('#include <begin_vertex>', `#include <begin_vertex>
        surface = position;
        radial = 1.0 - uv.y; grainAlong = uv.x;`);
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 surface;
        varying float radial; varying float grainAlong;
        uniform float covePower;
        float fleck(vec2 p) {
          vec3 f = fract(p.xyx * vec3(0.1031, 0.1030, 0.0973));
          f += dot(f, f.yzx + 33.33);
          return fract((f.x + f.y) * f.z);
        }
        float fibre(vec2 p) {
          vec2 i = floor(p), f = smoothstep(0.0, 1.0, fract(p));
          return mix(mix(fleck(i), fleck(i+vec2(1,0)), f.x),
            mix(fleck(i+vec2(0,1)), fleck(i+vec2(1,1)), f.x), f.y);
        }
      `).replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        vec3 amber = vec3(1.0, 0.64, 0.34);
        vec3 indirect = vec3(0.0);
        float height = surface.y;
        ${bounce}
        reflectedLight.indirectDiffuse += covePower * indirect;
      `);
    };
    material.customProgramCacheKey = () => finishType + bounce;
    return material;
  }

  const materials = {};
  materials.vault = finish(0x091028, 0.94, 0, `
    float edge = pow(clamp(radial, 0.0, 1.0), 7.0);
    indirect = vec3(0.004,0.011,0.042) * (0.17 + 2.25 * edge)
      * (0.83 + 0.23 * fibre(surface.xz * 1.3));
  `);
  materials.soffit = finish(0x3d4255, 0.58, 0.38, `
    // A cool recessed ceiling, lit from the inner lip of the opening.
    float rim = exp(-8.0 * radial);
    float bands = smoothstep(0.015, 0.069, abs(fract(radial * 4.0) - 0.5));
    indirect = (amber * 0.16 * rim + vec3(0.008,0.012,0.026) * (1.0 - radial)) * bands;
    reflectedLight.indirectDiffuse *= 0.4 + 0.6 * bands;
  `);
  materials.shell = finish(0x997955, 0.42, 0.89, `
    float upLight = exp(-abs(height - 3.68) * 2.4);
    float cove = exp(-abs(height - 4.6) * 3.1);
    float facing = abs(dot(normal, normalize(vViewPosition)));
    float foot = 1.0 - smoothstep(0.4, 3.3, height);
    reflectedLight.indirectDiffuse *= 1.0 - 0.86 * foot;
    reflectedLight.indirectSpecular *= 1.0 - 0.54 * foot;
    indirect = amber * (0.003 + 0.046 * upLight + 0.037 * cove) * facing;
  `, 'brass');
  materials.plaster = finish(0xe2ded7, 0.78, 0, `
    vec2 p = vec2(surface.z + abs(surface.x), height);
    float falloff = exp(-max(abs(surface.x) - 3.0, 0.0) * 6.8);
    float grain = fibre(p * 45.0);
    float sand = fibre(p * 3.7 + grain * 0.17);
    float foot = exp(-abs(height - 0.22) * 7.2);
    float glaze = exp(-abs(height - 3.16) * 4.0);
    float light = (0.006 + 0.056 * falloff + 0.042 * glaze);
    float centre = exp(-0.76 * surface.z * surface.z);
    vec3 spill = diffuseColor.rgb * vec3(1.0,0.87,0.76) * light;
    indirect = spill * (0.50 + 0.85 * centre) + amber * (foot * 0.09 + 0.021 * glaze);
    reflectedLight.indirectDiffuse *= 0.22 + 0.42 * falloff;
    float plaster = 0.9 + grain * 0.11 + sand * 0.1;
    float relief = (grain - 0.5) * 0.002 + (sand - 0.5) * 0.003;
    float slope = dFdy(relief) / max(fwidth(p.y), 0.002);
    reflectedLight.directDiffuse *= plaster * (1.0 + clamp(slope, -0.1, 0.1));
    indirect *= plaster;
  `, 'lime');
  materials.gold = finish(0xd6ad75, 0.36, 0.93, `
    float grazing = pow(max(0.0, 1.0 - abs(dot(normal, normalize(vViewPosition)))), 2.0);
    float shaft = smoothstep(2.63, 2.85, abs(surface.x)) * (1.0 - smoothstep(3.15, 3.47, abs(surface.x)));
    float shade = 1.0 - 0.73 * shaft * (1.0 - smoothstep(0.35, 2.3, height));
    reflectedLight.indirectSpecular *= shade;
    reflectedLight.indirectDiffuse *= shade;
    indirect = shade * amber * (0.006 + 0.022 * grazing);
  `, 'brass');
  materials.wood = finish(0xcac4bd, 0.58, 0.0, `
    float grain = fibre(vec2((surface.z + surface.x) * 96.0, height * 2.3));
    float spill = exp(-abs(height - 0.12) * 2.4) + exp(-abs(height - 3.72) * 2.1);
    indirect = diffuseColor.rgb * (0.035 + grain * 0.19 + 0.89 * spill) + amber * spill * 0.034;
  `, 'wood');
  materials.screen = finish(0x121017, 0.72, 0.2, `
    indirect = amber * (0.002 + 0.07 * exp(-abs(height - 3.72) * 2.0));
  `);
  materials.shadow = new THREE.MeshStandardMaterial({ color: 0x28252b, roughness: 0.42,
    metalness: 0.56, side: THREE.DoubleSide });
  materials.glass = finish(0xedd6a8, 0.64, 0.1, `
    float glow = pow(abs(dot(normal, normalize(vViewPosition))), 0.6);
    float cloud = fibre(surface.xy * 6.0 + surface.z * 3.4);
    vec2 p = surface.xy + surface.z * 0.65;
    cloud = cloud * 0.61 + fibre(p * 11.0) * 0.26 + fibre(p * 27.0) * 0.13;
    float wave = sin(23.0 * (surface.y - 0.52 * surface.x) + cloud * 8.0);
    indirect = vec3(1.0,0.78,0.48) * (0.24 + 1.1 * glow) * (0.38 + cloud * 1.18 + wave * 0.12);
  `);
  materials.lamp = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.6, 2.35, 1.43), side: THREE.DoubleSide });
  materials.warm = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.55, 0.86, 0.37), side: THREE.DoubleSide });
  materials.bronze = new THREE.MeshPhysicalMaterial({ color: 0xd6af7d,
    metalness: 0.82, roughness: 0.32, envMapIntensity: 1.25 });
  materials.frame = new THREE.MeshPhysicalMaterial({ vertexColors: true, color: 0xf0d4a4, metalness: 0.75,
    roughness: 0.34, clearcoat: 0.02, envMapIntensity: 1.5 });
  materials.projector = new THREE.MeshPhysicalMaterial({ color: 0x212027,
    metalness: 0.7, roughness: 0.41, clearcoat: 0.02 });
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
        return span;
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
      pebbles: {value: texture('pebbles', true)}, granite: {value: texture('granite', true)},
      slabDetail: {value: texture('granite-surface')},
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
      float hash(vec2 p) { return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
      float noise(vec2 p) {
        vec2 cell = floor(p), f = smoothstep(0.0, 1.0, fract(p));
        return mix(mix(hash(cell), hash(cell+vec2(1,0)), f.x),
          mix(hash(cell+vec2(0,1)), hash(cell+vec2(1,1)), f.x), f.y);
      }
      ${waterShader}
      // Box-filter thin inlays/seams: subpixel lines lose coverage instead of
      // becoming a screen-wide pattern of equally dark one-pixel stair steps.
      float line(float v, float w) {
        float footprint = max(fwidth(v),0.00001);
        return (clamp(v+footprint*0.5,-w,w)-clamp(v-footprint*0.5,-w,w))/footprint;
      }
      void main() {
        vec2 p = vWorld.xz;
        float x = abs(p.x);
        vec2 slab = vec2(p.x * 1.3 + p.y * 0.2, p.y * 0.74);
        float wash = noise(slab) + 0.35 * noise(slab * 4.0);
        vec2 streak = vec2(p.x * 68.0, p.y * 6.0 + wash * 2.8);
        float grain = mix(noise(streak), 0.5, smoothstep(0.52, 1.5, length(fwidth(streak))));
        float finish = 0.83 + wash * 0.16 + grain * 0.12;
        // The curved metal line separates blue-grey stone from the limestone
        // apron. Its period is one display bay, independent of camera movement.
        vec2 du = dFdx(p) * 0.25, dv = dFdy(p) * 0.25;
        float phase = (p.y - bayOrigin) * 12.56637061 / stationSpacing;
        float distanceFade = smoothstep(18.0,82.0,distance(cameraPosition,vWorld));
        vec3 fog = vec3(0.0056,0.0065,0.0144);
        vec2 uv = vReflection.xy / vReflection.w;
        vec3 view = normalize(cameraPosition - vWorld);
        if (x > ${WATER_EDGE}) {
          float screen = 5.9 - 0.61 * pow(abs(cos(phase * 0.5)), 4.0);
          vec3 water = shallowWater(p, view, uv, screen - x - 0.1);
          gl_FragColor = vec4(mix(water, fog, distanceFade),1.0);
          return;
        }
        float border = x - 1.98 - 0.34 * cos(phase);
        float apron = smoothstep(-0.01, 0.01, border);
        vec2 stoneUV = p * 0.25;
        vec3 stone = textureGrad(granite,stoneUV,du,dv).rgb;
        vec3 detail = textureGrad(slabDetail,stoneUV,du,dv).rgb;
        vec3 base = mix(vec3(0.18,0.24,0.31),vec3(0.49,0.41,0.32),apron) * stone * finish;
        vec2 offset = (detail.rg - 0.5) * 0.024 + vec2(0.,(grain - 0.5) * 0.002);
        vec3 reflected = texture2D(tDiffuse, uv + offset, 2.38 + detail.b * 1.65).rgb;
        float fresnel = 0.056 + 0.45 * pow(1.0 - max(view.y,0.0), 4.0);
        vec3 result = mix(base, reflected, fresnel);
        float inlay = max(line(border, 0.016), line(border + 0.069, 0.004));
        result = mix(result, vec3(0.40,0.235,0.086) * finish + 0.21 * reflected, inlay);
        float sill = exp(-abs(x - 2.92) * 4.6);
        float offsetZ = mod(p.y - bayOrigin + stationSpacing * 0.25, stationSpacing * 0.5)
          - stationSpacing * 0.25;
        float post = length(vec2(x - 2.905, offsetZ));
        result += vec3(0.11,0.059,0.023) * sill * poolStrength;
        result *= 1.0 - 0.82 * exp(-max(0.0,post - 0.2) * 6.2);

        result = mix(result,fog,distanceFade);
        gl_FragColor = vec4(result,1.0);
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
      mount(relief, buildRelief(materials));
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
    if (water && !reflectionsEnabled) water.drops.visible = false;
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
  return { ready: Promise.all(loading), updateWater, splash: (x, z, power) => water.splash(x, z, power),
    materials, attachChunk, makeFloor, makeRearWall, resize, setBlackout, setReflectionsEnabled };
}
