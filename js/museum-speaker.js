import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { WATER_DEPTH } from './museum-basin.js?v=speaker-20261216';

const SCALE = .72;
const TOP = .24;
const RADIUS = .35;
const WIDTH = .49;

// The stone, shadow joint and narrow bronze reveal share a turned oval profile.
function pedestal(stone, bronze) {
  const group = new THREE.Group();
  function turn(profile, material, parent) {
    const points = profile.map(([r, y]) => new THREE.Vector2(r, y));
    const geometry = new THREE.LatheGeometry(points, 64).rotateY(Math.PI / 64);
    geometry.scale(WIDTH / RADIUS, 1, 1);
    const { position, uv } = geometry.attributes;
    for (let i = 0; i < position.count; i++) {
      if (position.getY(i) === Math.fround(TOP)) {
        uv.setXY(i, position.getX(i) * .66, position.getZ(i) * .66);
      }
    }
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = true;
    parent.add(mesh);
  }
  const basalt = new THREE.MeshStandardMaterial({
    color: 0x928b80, map: stone.map, roughness: .72, normalMap: stone.normalMap,
    normalScale: new THREE.Vector2(.26, .26),
  });
  const foot = new THREE.Group(), cap = new THREE.Group();
  group.add(foot, cap);
  turn([[0, -WATER_DEPTH], [.312, -WATER_DEPTH], [.325, .045], [.319, .103],
    [.314, .11], [.301, .11], [.301, .147], [0, .147]], basalt, foot);
  turn([[0, .147], [.34, .147], [RADIUS, .16],
    [RADIUS, TOP - .012], [.338, TOP], [0, TOP]], basalt, cap);
  const reveal = bronze.clone();
  reveal.emissive.setHex(0x674625);
  turn([[.301, .117], [.326, .12], [.326, .134], [.301, .137]], reveal, foot);
  return group;
}

// Contact darkening in the shallow bed, feathered around the submerged foot.
function waterShadow() {
  const geometry = new THREE.RingGeometry(.25, .52, 64, 6);
  const { position } = geometry.attributes;
  const colors = [];
  for (let i = 0; i < position.count; i++) {
    const r = Math.hypot(position.getX(i), position.getY(i));
    colors.push(0, 0, 0, .69 * (1 - THREE.MathUtils.smoothstep(r, .32, .52)));
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
  geometry.scale(WIDTH / RADIUS, 1, 1);
  geometry.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
    vertexColors: true, transparent: true, depthWrite: false,
  }));
  mesh.position.y = .008;
  return mesh;
}

// Reuse one set of geometries and textures. The three stone sections fit
// together until impact. Each has its own closed interior for the loose pieces.
export async function loadSpeakerModel(bronze) {
  const url = new URL('../models/rock-speaker.glb', import.meta.url);
  const { scene } = await new GLTFLoader().loadAsync(url.href);
  const shell = scene.getObjectByName('RockShell');
  const grille = scene.getObjectByName('HoneycombGrille');
  // Warm bounce off the walnut below the original wall light.
  shell.material.color.setRGB(1.85, 1.68, 1.46);
  grille.material.color.setRGB(1.95, 1.78, 1.60);
  grille.material.metalness = .52;
  grille.material.roughness = .38;
  grille.material.map.anisotropy = 4;
  grille.material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        #ifdef USE_MAP
          float gLuma = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
          roughnessFactor = clamp(mix(0.88, 0.28, smoothstep(0.08, 0.55, gLuma)), 0.22, 0.94);
        #endif`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        #ifdef USE_MAP
          metalnessFactor = clamp(metalnessFactor * smoothstep(0.06, 0.45, gLuma), 0.0, 1.0);
        #endif`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        #ifdef USE_MAP
          float gdx = dFdx(gLuma), gdy = dFdy(gLuma);
          vec3 gdp1 = dFdx(-vViewPosition), gdp2 = dFdy(-vViewPosition);
          vec3 gSurfGrad = cross(gdp2, normal) * gdx + cross(normal, gdp1) * gdy;
          float gScale = inversesqrt(max(1e-12, dot(gSurfGrad, gSurfGrad)));
          normal = normalize(normal - gSurfGrad * min(0.32, length(vec2(gdx, gdy)) * 2.4) * gScale);
        #endif`);
  };
  grille.material.customProgramCacheKey = () => 'speaker-grille-pbr';
  shell.add(grille, scene.getObjectByName('AcousticBacking'));
  const rock = new THREE.Group();
  rock.add(shell, scene.getObjectByName('RockFlank'), scene.getObjectByName('RockFoot'));
  rock.scale.setScalar(SCALE);
  rock.position.set(-.03 * SCALE, TOP, 0);
  rock.traverse(mesh => {
    if (!mesh.isMesh) return;
    mesh.visible = !mesh.userData.fractureInterior;
    mesh.castShadow = mesh.receiveShadow = true;
  });
  const plinth = pedestal(shell.material, bronze);
  const shadow = waterShadow();
  const driver = new THREE.Vector3(-.09, .55, .3).multiplyScalar(SCALE).add(rock.position);
  return () => {
    const group = new THREE.Group();
    const speaker = rock.clone(), base = plinth.clone(), shade = shadow.clone();
    group.add(base, speaker, shade);
    // Local +Z faces the aisle. The collision axes below are in hall space.
    const boxes = [
      { root: base, y: (TOP - WATER_DEPTH) / 2, hx: RADIUS, hy: (TOP + WATER_DEPTH) / 2, hz: WIDTH },
      { root: speaker, y: TOP + .48 * SCALE, hx: .36 * SCALE, hy: .48 * SCALE, hz: .50 * SCALE },
    ];
    return { group, speaker, base, shade, driver, boxes };
  };
}
