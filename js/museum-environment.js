import * as THREE from 'three';

// Purpose-built Nocturne gallery PMREM environment.
// Replaces Three's neutral white RoomEnvironment with an authentic dark indigo
// starry vault, warm champagne-amber cove ribbons and dark obsidian floor so
// brushed brass, picture frames, lamp fixtures and stone reflect the actual hall.
export function createMuseumEnvironment(renderer) {
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x070a15);
  const ownedGeometries = [];
  const ownedMaterials = [];

  function own(geometry, material) {
    ownedGeometries.push(geometry);
    ownedMaterials.push(material);
    return new THREE.Mesh(geometry, material);
  }

  function panel(w, h, color, pos, lookAt = [0, 0, 0]) {
    const mesh = own(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }),
    );
    mesh.position.set(...pos);
    mesh.lookAt(...lookAt);
    envScene.add(mesh);
    return mesh;
  }

  // Deep indigo sky vault overhead and dark slate floor below (vertical gradient dome).
  const skyGeo = new THREE.SphereGeometry(24, 32, 20);
  const posAttr = skyGeo.attributes.position;
  const colors = [];
  const zenith = new THREE.Color(0x162d68);
  const upper = new THREE.Color(0x0c1736);
  const horizon = new THREE.Color(0x090b12);
  const nadir = new THREE.Color(0x05060a);
  const tmp = new THREE.Color();
  for (let i = 0; i < posAttr.count; i++) {
    const ny = posAttr.getY(i) / 24;
    if (ny >= 0.25) tmp.lerpColors(upper, zenith, Math.min(1, (ny - 0.25) / 0.75));
    else if (ny >= 0) tmp.lerpColors(horizon, upper, ny / 0.25);
    else tmp.lerpColors(horizon, nadir, Math.min(1, -ny * 1.4));
    colors.push(tmp.r, tmp.g, tmp.b);
  }
  skyGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  envScene.add(own(skyGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));

  // Cool indigo-blue skylight aperture overhead (gives metallic tops crisp cool contrast).
  panel(7.5, 11.5, new THREE.Color(0.55, 0.92, 1.95), [0, 12.0, 0]);
  panel(3.2, 5.2, new THREE.Color(1.05, 1.55, 2.85), [0, 11.5, -1.8]);
  panel(2.4, 3.8, new THREE.Color(0.95, 1.42, 2.60), [0.8, 11.6, 2.4]);

  // Luminous warm champagne-amber oval cove ribbons along upper-mid elevation.
  const coveHot = new THREE.Color(6.2, 3.85, 1.85);
  const coveSoft = new THREE.Color(2.6, 1.55, 0.72);
  panel(18, 0.65, coveHot, [-10.5, 6.4, 0], [0, 3.2, 0]);
  panel(18, 0.65, coveHot, [10.5, 6.4, 0], [0, 3.2, 0]);
  panel(18, 1.9, coveSoft, [-10.8, 5.6, 0], [0, 2.8, 0]);
  panel(18, 1.9, coveSoft, [10.8, 5.6, 0], [0, 2.8, 0]);
  panel(9.5, 0.55, coveHot, [0, 6.6, -12.0], [0, 3.0, 0]);
  panel(9.5, 0.55, coveHot, [0, 6.6, 12.0], [0, 3.0, 0]);

  // Warm picture-wall spotlight bounce pools flanking the corridor (with dark gaps
  // between bays so curved brass and frames show crisp light-dark specular rhythm).
  const wallWarm = new THREE.Color(1.85, 1.28, 0.78);
  const lampCore = new THREE.Color(7.5, 5.6, 3.4);
  for (const side of [-1, 1]) {
    for (const z of [-6.5, 0, 6.5]) {
      panel(3.2, 3.4, wallWarm, [side * 11.0, 0.9, z], [0, 0.9, z]);
      panel(0.95, 0.42, lampCore, [side * 9.8, 3.7, z], [0, 1.2, z]);
    }
    // Lower waterline & display-plinth warm amber edge strips.
    panel(18, 0.36, new THREE.Color(3.4, 1.85, 0.72), [side * 10.6, -2.5, 0], [0, -1.0, 0]);
  }

  // Subtle cool-teal water reflection bounce in the lower flanks.
  panel(16, 2.4, new THREE.Color(0.14, 0.28, 0.36), [-9.5, -5.2, 0], [0, -1.0, 0]);
  panel(16, 2.4, new THREE.Color(0.14, 0.28, 0.36), [9.5, -5.2, 0], [0, -1.0, 0]);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const texture = pmrem.fromScene(envScene, 0.035).texture;
  pmrem.dispose();
  for (const geometry of ownedGeometries) geometry.dispose();
  for (const material of ownedMaterials) material.dispose();
  return texture;
}
