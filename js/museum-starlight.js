import * as THREE from 'three';
import { DOME_X, DOME_Z, canopyHeight } from './museum-rotunda.js?v=landings-20261216';

export function createStarlight({ ceilingY, length }) {
  // Thirteen patterns tile the 26 resident sections twice.
  const patternCount = 13;
  const patterns = [];
  const material = new THREE.ShaderMaterial({
    uniforms: { viewportHeight: { value: 1 } },
    vertexShader: `
      uniform float viewportHeight;
      attribute vec3 tint;
      attribute float diameter;
      varying vec3 radiance;
      void main() {
        vec4 eye = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * eye;
        float distanceZ = max(0.1, -eye.z);
        float pixels = diameter * projectionMatrix[1][1] * viewportHeight * 0.5 / distanceZ;
        float core = max(1.14, pixels);
        gl_PointSize = core * 6.0;
        // Keep subpixel emitters steady at a distance, then lose them in fog.
        float coverage = min(1.0, pixels / core);
        radiance = tint * coverage * coverage * (1.0 - smoothstep(11.0, 38.0, distanceZ));
      }`,
    fragmentShader: `
      varying vec3 radiance;
      void main() {
        vec2 offset = (gl_PointCoord - 0.5) * 6.0;
        float r2 = dot(offset, offset);
        float light = exp(-3.6 * r2) + 0.031 * exp(-0.48 * r2);
        gl_FragColor = vec4(radiance * light, 1.0);
      }`,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const viewport = new THREE.Vector4();

  function pattern(index) {
    let seed = 0x455954 + index;
    function random() {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    }
    const positions = [], tints = [], diameters = [];
    const phase = index * 2.4;
    for (let i = 0; i < 2020; i++) {
      // Uniform pinlights behind two soft spiral arms of smaller fibres.
      const field = i < 1260;
      const r = field ? Math.sqrt(random()) * 0.977 : 0.07 + 0.84 * random();
      const scatter = random() + random() + random() - 1.5;
      const angle = field ? random() * Math.PI * 2
        : phase + r * 3.85 + Math.PI * (i % 2) + scatter * 0.63;
      const x = Math.cos(angle) * r, z = Math.sin(angle) * r;
      positions.push(x * DOME_X, canopyHeight(x, z, ceilingY) - 0.048, z * DOME_Z - length / 2);
      const size = Math.pow(random(), 4.2);
      const intensity = 0.85 + 2.45 * size;
      const warmth = random();
      tints.push(intensity * (0.58 + warmth * 0.62), intensity * 0.88, intensity * (1.42 - warmth * 0.8));
      diameters.push((field ? 0.009 : 0.006) + size * 0.013);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('tint', new THREE.Float32BufferAttribute(tints, 3));
    geometry.setAttribute('diameter', new THREE.Float32BufferAttribute(diameters, 1));
    return geometry;
  }

  return {
    attach(group) {
      const index = THREE.MathUtils.euclideanModulo(-Math.round(group.position.z / length), patternCount);
      patterns[index] ??= pattern(index);
      const fibres = new THREE.Points(patterns[index], material);
      fibres.name = 'Vault fibre lights';
      fibres.layers.enable(1);
      fibres.onBeforeRender = renderer => {
        material.uniforms.viewportHeight.value = renderer.getCurrentViewport(viewport).w;
        material.uniformsNeedUpdate = true;
      };
      group.add(fibres);
      return index;
    },
    setBlackout(value) { material.visible = !value; },
  };
}
