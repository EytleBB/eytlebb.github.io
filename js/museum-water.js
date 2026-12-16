import * as THREE from 'three';
import { createRipples, GRID, ROWS, SCALE, WATER_EDGE, WATER_DEPTH } from './museum-basin.js?v=water-20261216';

// Reuse the floor's planar reflection. Only the two side strips need
// refraction. Keep impacts in world coordinates as the floor follows the eye.
export function createWater(scene, origin, spacing) {
  const field = createRipples(origin, spacing);
  const waves = new THREE.DataTexture(new Uint8Array(field.pixels.buffer), GRID * 2, ROWS);
  waves.minFilter = waves.magFilter = THREE.LinearFilter;
  waves.needsUpdate = true;
  const capacity = 180;
  const visible = [];
  const pivot = new THREE.Object3D();
  const drops = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 6, 4),
    new THREE.MeshPhysicalMaterial({ color: 0x9ed4df, transparent: true, opacity: 0.68,
      depthWrite: false, roughness: 0.08, metalness: 0.15, envMapIntensity: 2.4 }), capacity);
  drops.count = 0;
  drops.frustumCulled = false;
  drops.visible = false;
  scene.add(drops);

  function splash(x, z, power) {
    field.disturb(x, z, power);
    for (let n = 0; n < 32 * power && visible.length < capacity; n++) {
      const a = Math.random() * Math.PI * 2;
      const speed = (0.16 + Math.random() * 0.76) * Math.sqrt(power);
      visible.push({ x, z, y: 0.014, vx: Math.cos(a) * speed, vz: Math.sin(a) * speed,
        vy: (0.45 + Math.random() * 1.48) * Math.sqrt(power), size: 0.003 + Math.random() * 0.008 });
    }
  }
  function update(dt, z, uniforms) {
    uniforms.waterTime.value += dt;
    if (field.update(dt, z)) {
      uniforms.waveStart.value = field.start;
      waves.needsUpdate = true;
    }
    if (!visible.length) return;
    let count = 0;
    for (const d of visible) {
      d.x += d.vx * dt;
      d.z += d.vz * dt;
      d.y += (d.vy - 4.905 * dt) * dt;
      d.vy -= 9.81 * dt;
      if (d.y <= 0.006) {
        if (Math.abs(d.x) > WATER_EDGE && d.size > 0.009) field.disturb(d.x, d.z, d.size * 6);
        continue;
      }
      pivot.position.set(d.x, d.y, d.z);
      pivot.scale.set(d.size, d.size * (1 + 0.52 * Math.abs(d.vy)), d.size);
      pivot.updateMatrix();
      drops.setMatrixAt(count, pivot.matrix);
      visible[count++] = d;
    }
    visible.length = drops.count = count;
    drops.visible = count > 0;
    drops.instanceMatrix.needsUpdate = true;
  }
  return { splash, update, waves, drops };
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
