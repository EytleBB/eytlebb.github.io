/* WebGL2 + pointer lock (or touch) can run the 3D exhibition. */
export function isMuseumCapable() {
  try {
    const touch = matchMedia('(pointer: coarse)').matches;
    if (!touch && !('requestPointerLock' in Element.prototype)) return false;
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    const supported = Boolean(gl);
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return supported;
  } catch {
    return false;
  }
}
