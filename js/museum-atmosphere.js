// Dust in the ambient light beneath the oval coves.
export function createMuseumAtmosphere({ THREE, scene, renderer, camera, width = 6, ceilingY = 6.7 }) {
  const root = new THREE.Group();
  root.name = 'Museum atmosphere';
  scene.add(root);
  const resources = [];
  const own = resource => { resources.push(resource); return resource; };
  const shared = {
    uTime: { value: 0 },
    uEyeZ: { value: camera.position.z },
  };

  let seed = 0x19370418;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const dustCount = 360;
  const dustSpan = 140;
  const dustPositions = new Float32Array(dustCount * 3);
  const dustSeeds = new Float32Array(dustCount);
  for (let i = 0; i < dustCount; i++) {
    const y = 0.20 + random() * (ceilingY - 0.4);
    dustPositions[i * 3] = (random() - 0.5) * (width - 0.7);
    dustPositions[i * 3 + 2] = (random() - 0.5) * dustSpan;
    dustPositions[i * 3 + 1] = y;
    dustSeeds[i] = random();
  }
  const dustGeometry = own(new THREE.BufferGeometry());
  dustGeometry.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
  dustGeometry.setAttribute('aSeed', new THREE.BufferAttribute(dustSeeds, 1));
  const dustUniforms = { ...shared, uPixelScale: { value: renderer.domElement.height }, uDustSpan: { value: dustSpan } };
  const dustMaterial = own(new THREE.ShaderMaterial({
    uniforms: dustUniforms,
    vertexShader: `
      uniform float uTime;
      uniform float uEyeZ;
      uniform float uPixelScale;
      uniform float uDustSpan;
      attribute float aSeed;
      varying float vAlpha;
      void main() {
        vec3 p = position;
        p.z += floor((uEyeZ + uDustSpan * 0.5 - p.z) / uDustSpan) * uDustSpan;
        p.x += sin(uTime * 0.083 + aSeed * 91.0) * 0.045;
        p.y += sin(uTime * 0.057 + aSeed * 47.0) * 0.065;
        float fade = 1.0 - smoothstep(50.0, 77.0, distance(cameraPosition, p));
        float lit = smoothstep(1.45, 2.75, abs(p.x)) * smoothstep(1.2, 3.0, p.y);
        vec4 viewPosition = viewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * viewPosition;
        float physicalSize = mix(0.007, 0.019, aSeed * aSeed);
        float projectedSize = physicalSize * uPixelScale / max(0.5, -viewPosition.z);
        gl_PointSize = clamp(projectedSize, 0.7, 2.4);
        // Subpixel particles lose energy instead of turning into a starfield.
        vAlpha = fade * (0.012 + lit * 0.25) * min(1.0, projectedSize * projectedSize)
          * smoothstep(0.7, 2.5, -viewPosition.z);
      }
    `,
    fragmentShader: `
      varying float vAlpha;
      void main() {
        float r = length(gl_PointCoord - 0.5) * 2.0;
        if (r > 1.0) discard;
        float softDisc = exp(-r * r * 3.5) * (1.0 - smoothstep(0.55, 1.0, r));
        gl_FragColor = vec4(1.0, 0.82, 0.57, softDisc * vAlpha);
      }
    `,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  }));
  const dust = new THREE.Points(dustGeometry, dustMaterial);
  dust.name = 'Suspended dust';
  dust.frustumCulled = false;
  dust.renderOrder = 5;
  root.add(dust);

  function update(dt = 0) {
    if (!root.visible) return;
    shared.uTime.value += Math.min(Math.max(dt, 0), 0.1);
    shared.uEyeZ.value = camera.position.z;
    dustUniforms.uPixelScale.value = renderer.domElement.height
      / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5)));
  }
  update();

  return {
    group: root,
    update,
    dispose() {
      scene.remove(root);
      resources.forEach(resource => resource.dispose());
      root.clear();
    },
  };
}
