import * as THREE from 'three';
import { createRipples, GRID, ROWS, SCALE, WATER_EDGE, WATER_DEPTH, screenRadius, sprayVelocity } from './museum-basin.js?v=museum-warmup-20261216';

const gravity = 9.81;
const level = 0.006;
const segments = 56;
const rings = 5;
const maxSheets = 4;

// A thin, breaking lip joins adjacent ejection trajectories until surface
// tension gives way. All active fronts share one dynamic vertex buffer.
function createSheets() {
  const geometry = new THREE.BufferGeometry();
  const columns = segments + 1;
  const count = columns * rings * maxSheets;
  const position = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
  const opacity = new THREE.BufferAttribute(new Float32Array(count), 1);
  geometry.setAttribute('position', position.setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('opacity', opacity.setUsage(THREE.DynamicDrawUsage));
  const indices = [];
  for (let n = 0; n < maxSheets; n++) {
    for (let row = 0; row < rings - 1; row++) {
      for (let i = 0; i < segments; i++) {
        const j = (n * rings + row) * columns + i;
        indices.push(j, j + columns, j + 1, j + 1, j + columns, j + columns + 1);
      }
    }
  }
  geometry.setIndex(indices);
  const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
    vertexShader: `
      attribute float opacity;
      varying float coverage;
      varying vec3 eye;
      void main() {
        coverage = opacity;
        vec4 v = modelViewMatrix * vec4(position, 1.);
        eye = -v.xyz;
        gl_Position = projectionMatrix * v;
      }`,
    fragmentShader: `
      varying float coverage;
      varying vec3 eye;
      void main() {
        vec3 n = normalize(cross(dFdx(eye),dFdy(eye)));
        vec3 v = normalize(eye);
        float rim = pow(1.0 - abs(dot(n,v)), 3.0);
        vec3 ray = reflect(-v,n) * mat3(viewMatrix);
        float light = pow(max(0.0, ray.y), 12.0) + pow(max(0.,abs(ray.x)), 25.);
        vec3 c = mix(vec3(0.035,0.102,0.128),vec3(0.46,0.61,0.68),rim);
        gl_FragColor = vec4(c + vec3(1.,0.86,0.68)*light,coverage * (0.46 + 0.48*rim));
      }`,
  }));
  mesh.frustumCulled = false;
  mesh.visible = false;
  const sheets = [];
  function launch(impact) {
    if (sheets.length >= maxSheets) sheets.shift();
    const jets = [];
    const phase = Math.random() * 2 * Math.PI;
    const full = impact.entrySpeed > 0;
    for (let i = 0; i <= segments; i++) {
      const u = i / segments;
      const a = (u - 0.5) * (full ? 2 * Math.PI : 4.1);
      const crest = 0.28 * Math.sin(7 * a + phase) + 0.16 * Math.sin(17 * a - phase);
      const fade = full ? 1 : Math.sin(Math.PI * u) ** 0.45;
      const v = sprayVelocity(impact, a, (1.48 + crest) * fade, 1.02 - crest * 0.42);
      jets.push({ ...v, fade });
    }
    sheets.push({ jets, impact, age: 0 });
  }
  function update(dt) {
    if (!sheets.length) return;
    let n = 0;
    for (const sheet of sheets) {
      const { jets, impact } = sheet;
      const t = sheet.age += dt;
      const life = t / (0.30 * Math.sqrt(impact.power));
      if (life >= 1) continue;
      for (let i = 0; i <= segments; i++) {
        const jet = jets[i];
        const y = Math.max(0, (jet.vy - gravity * t / 2) * t);
        for (let row = 0; row < rings; row++) {
          const f = row / (rings - 1);
          const travel = t * (0.58 + 0.42 * f * f);
          const idx = (n * rings + row) * columns + i;
          position.setXYZ(idx, impact.x + travel * jet.vx, level + y * f, impact.z + travel * jet.vz);
          opacity.setX(idx, Math.min(1,y * 40) * jet.fade * (1 - life * life) * (0.28 + 0.72 * f ** 4));
        }
      }
      sheets[n++] = sheet;
    }
    sheets.length = n;
    mesh.visible = n > 0;
    geometry.setDrawRange(0, n * segments * (rings - 1) * 6);
    position.needsUpdate = opacity.needsUpdate = true;
  }
  function reset() {
    sheets.length = 0;
    mesh.visible = false;
    geometry.setDrawRange(0, 0);
  }
  return { mesh, launch, update, reset };
}

export function createWater(scene, origin, spacing) {
  const field = createRipples(origin, spacing);
  const waves = new THREE.DataTexture(new Uint8Array(field.pixels.buffer), GRID * 2, ROWS);
  waves.minFilter = waves.magFilter = THREE.LinearFilter;
  waves.needsUpdate = true;
  const capacity = 360;
  const visible = [];
  const pivot = new THREE.Object3D();
  const up = new THREE.Vector3(0,1,0), tangent = new THREE.Vector3();
  const drops = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 7, 5),
    new THREE.MeshPhysicalMaterial({ color: 0xa9ced8, transparent: true, opacity: 0.76,
      depthWrite: false, roughness: 0.085, metalness: 0, envMapIntensity: 3.2,
      specularIntensity: 1, clearcoat: 0.6, clearcoatRoughness: 0.075 }), capacity);
  drops.count = 0;
  drops.frustumCulled = false;
  drops.visible = false;
  const sheets = createSheets();
  const spray = new THREE.Group();
  spray.add(sheets.mesh, drops);
  scene.add(spray);

  function splash(impact) {
    const { x, z, power, vx, vz, wake, entrySpeed } = impact;
    field.disturb(x, z, power, vx, vz);
    if (wake || power < 0.1) return;
    sheets.launch(impact);
    const total = Math.round(85 * power);
    for (let n = 0; n < total && visible.length < capacity; n++) {
      const a = (Math.random() - 0.5) * (entrySpeed ? 2 * Math.PI : 4.55);
      const radius = 0.002 + 0.009 * Math.random() ** 2;
      const lift = 0.62 + 1.76 * Math.random() + 0.23 * Math.cos(7 * a);
      const v = sprayVelocity(impact, a, lift, 0.5 + Math.random() * 1.15);
      visible.push({ x, z, y: level, ...v, radius });
    }
  }

  function update(dt, z, uniforms) {
    uniforms.waterTime.value += dt;
    sheets.update(dt);
    let count = 0;
    for (const d of visible) {
      // Quadratic drag is stronger on fine spray. Clamp to the actual
      // flight time so a long frame does not shift the secondary ring.
      const fall = (d.vy + Math.sqrt(d.vy ** 2 + 2 * gravity * (d.y - level))) / gravity;
      const h = Math.min(fall, dt);
      const drag = 1 / (1 + 0.00022 * h * Math.hypot(d.vx,d.vz) / d.radius);
      d.vx *= drag;
      d.vz *= drag;
      d.x += d.vx * h;
      d.z += d.vz * h;
      d.y += (d.vy - gravity * h * 0.5) * h;
      d.vy -= gravity * h;
      if (Math.abs(d.x) >= screenRadius(d.z - origin, spacing) - 0.10) continue;
      if (fall <= dt) {
        if (d.radius > 0.0075 && Math.abs(d.x) > WATER_EDGE) {
          field.disturb(d.x, d.z, d.radius * Math.abs(d.vy) * 1.9);
        }
        continue;
      }
      pivot.position.set(d.x, d.y, d.z);
      tangent.set(d.vx, d.vy, d.vz);
      const stretch = Math.min(3, 1 + 0.52 * tangent.length());
      pivot.quaternion.setFromUnitVectors(up, tangent.normalize());
      const width = d.radius / Math.sqrt(stretch);
      pivot.scale.set(width, d.radius * stretch, width);
      pivot.updateMatrix();
      drops.setMatrixAt(count, pivot.matrix);
      visible[count++] = d;
    }
    visible.length = drops.count = count;
    drops.visible = count > 0;
    if (count) drops.instanceMatrix.needsUpdate = true;
    if (field.update(dt, z)) {
      uniforms.waveStart.value = field.start;
      waves.needsUpdate = true;
    }
  }
  // The sheet and drop meshes are normally hidden. Submit one real splash
  // through both the reflection and main passes, then leave the pool still.
  function prewarm(z, uniforms, render) {
    const time = uniforms.waterTime.value;
    const start = uniforms.waveStart.value;
    try {
      splash({ x: WATER_EDGE + 0.8, z, vx: 2, vz: -1, power: 1 });
      for (let i = 0; i < 4; i++) update(1 / 60, z, uniforms);
      render();
    } finally {
      sheets.reset();
      visible.length = drops.count = 0;
      drops.visible = false;
      field.reset();
      waves.needsUpdate = true;
      uniforms.waveStart.value = start;
      uniforms.waterTime.value = time;
    }
  }
  return { splash, update, waves, spray, prewarm };
}

// Height gradients deflect both rays. Snell's law sets the optical path
// through the water to the pebble bed. Curvature focuses the submerged light.
export const waterShader = `
  uniform sampler2D waves, pebbles;
  uniform float waterTime, waveStart;
  vec3 shallowWater(vec2 p, vec3 view, vec2 uv, float distanceToWall) {
    float edge = abs(p.x) - ${WATER_EDGE};
    float depth = ${WATER_DEPTH} * smoothstep(0.0, 0.48, edge);
    vec2 cell = vec2(clamp(edge * ${SCALE}.0, 0.0, ${GRID - 1}.0) + step(0.0, p.x) * ${GRID}.0,
      (p.y - waveStart) * ${SCALE}.0);
    vec4 wave = texture2D(waves, (cell + 0.5) / vec2(${GRID * 2}.0, ${ROWS}.0)) - 128.0/255.0;
    wave *= 1.0 - smoothstep(4.7, 5.9, abs(p.y - waveStart - 6.0));
    float t = waterTime;
    vec2 q = p + 0.052 * sin(6.2 * p.yx + t * 0.73) + 0.027 * cos(p * 9.7 - t * 0.36);
    vec2 drift = vec2(0.077, -0.054) * t;
    vec2 folds = vec2(noise(p * 4.1 + drift), noise(p.yx * 5.8 - drift)) - 0.5;
    q += 0.089 * folds;
    vec2 swell = vec2(0.010,0.005) * sin(dot(q,vec2(9.6,4.8)) + t * 1.42)
               + vec2(-0.006,0.012) * sin(dot(q,vec2(-7.6,15.2)) - t * 1.93)
               + vec2(0.006,0.004) * cos(dot(q,vec2(33.,22.)) - t * 2.69)
               + vec2(-0.003,0.005) * cos(dot(q,vec2(-39.,65.)) + t * 3.33);
    vec2 slope = swell + folds * 0.028 + wave.xy * vec2(sign(p.x),1.) * 0.64;
    vec3 N = normalize(vec3(-slope.x, 1.0, -slope.y));
    vec3 ray = refract(-view, N, 0.7502);
    float path = max(0.0,depth + wave.b * 0.1275) / max(0.08, -ray.y);
    vec2 bed = p + ray.xz * path;
    vec3 stones = texture2D(pebbles, bed * 0.37).rgb;
    vec3 transmittance = exp(-vec3(4.9, 2.85, 2.20) * path);
    // Light filaments break up where the opposing wave trains cross.
    float focus = noise(6.7 * q + 1.9 * slope + drift) + 0.47 * noise(q * 13.6 - drift);
    float caustic = 0.32 * exp(-22.0 * abs(focus - 0.74)) * smoothstep(0.06,0.15,depth)
      + clamp(2.6 * wave.a, -0.42, 1.6);
    float illumination = 0.39 + 0.72 * exp(-abs(distanceToWall - 0.25) * 2.2);
    vec3 underwater = mix(vec3(0.006,0.053,0.062), stones * illumination, transmittance)
      * (0.8 + caustic) * smoothstep(0.0,0.11,distanceToWall);
    vec2 distort = (viewMatrix * vec4(slope.x,0.,slope.y,0.)).xy;
    vec2 sampleUV = clamp(uv + distort * vec2(0.28,0.45) + vec2(0.,0.21 * dot(slope,view.xz)), 0.002, 0.998);
    vec3 mirror = texture2D(tDiffuse,sampleUV,0.35).rgb;
    float fresnel = 0.0204 + 0.9796 * pow(1.0 - clamp(dot(N,view),0.,1.), 5.0);
    vec3 reflectedRay = reflect(-view,N);
    float wall = max(0.05, distanceToWall) / max(0.05, reflectedRay.x * sign(p.x));
    float strip = exp(-abs(wall * reflectedRay.y - 0.12) * 28.) * step(0.05,reflectedRay.x * sign(p.x));
    mirror += vec3(2.9,1.72,0.68) * strip;
    vec3 sky = vec3(0.28,0.36,0.45);
    float glint = pow(max(0.,dot(reflectedRay,normalize(vec3(0.12,1.,0.06)))),70.);
    return mix(underwater, mirror, fresnel) + mirror * 0.10 + glint * sky * 0.14
      + vec3(0.27,0.33,0.32) * smoothstep(0.23,0.46, abs(wave.a));
  }`;
