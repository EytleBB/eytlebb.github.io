// The visitor is upright. Clip the vertical line through their feet against
// boxes expanded by their footprint, so a thin, tilted frame can be stood on
// without filling the empty corners of its world-space bounding box.
const RADIUS = 0.19;
const STEP_UP = 0.135;

export class VisitorContacts {
  begin(p, v, feet, previousFeet, grounded, height) {
    this.p = p;
    this.v = v;
    this.feet = feet;
    this.head = feet + height + 0.1;
    this.previousHead = previousFeet + height + 0.1;
    this.reach = Math.max(feet, previousFeet + (grounded ? STEP_UP : v.y < 0 ? 0.045 : 0.001));
    this.floor = -Infinity;
    this.ceiling = Infinity;
    this.support = null;
  }

  above(top, kind) {
    if (top > this.reach) return false;
    if (top > this.floor) {
      this.floor = top;
      this.support = kind;
    }
    return true;
  }

  below(bottom) {
    if (Math.min(this.head, this.previousHead) > bottom + 0.001) return false;
    this.ceiling = Math.min(this.ceiling, bottom);
    return true;
  }

  slide(nx, nz, distance) {
    this.p.x += nx * distance;
    this.p.z += nz * distance;
    const inward = Math.min(0, nx * this.v.x + nz * this.v.z);
    this.v.x -= nx * inward;
    this.v.z -= nz * inward;
  }

  // Mounted objects have axes parallel to the hall.
  box(x, y, z, hx, hy, hz, kind, radius = RADIUS) {
    const dx = this.p.x - x, dz = this.p.z - z;
    const px = hx + radius - Math.abs(dx), pz = hz + radius - Math.abs(dz);
    if (px <= 0 || pz <= 0 || this.above(y + hy, kind) || this.below(y - hy)) return;
    if (px < pz) this.slide(Math.sign(dx) || 1, 0, px);
    else this.slide(0, Math.sign(dz) || 1, pz);
  }

  // A separating axis gives both a vertical interval for landing/headroom
  // and a horizontal escape distance if the visitor overlaps the side.
  axis(x, y, z) {
    const horizontal = Math.hypot(x, z);
    if (horizontal < 1e-7 && Math.abs(y) < 1e-7) return true;
    const h = this.half;
    const width = Math.abs(x * this.xx + y * this.xy + z * this.xz) * h.x
      + Math.abs(x * this.yx + y * this.yy + z * this.yz) * h.y
      + Math.abs(x * this.zx + y * this.zy + z * this.zz) * h.z
      + RADIUS * (Math.abs(x) + Math.abs(z));
    const d = this.dx * x + this.dz * z;
    if (Math.abs(y) > 1e-7) {
      const mid = this.cy - d / y, span = width / Math.abs(y);
      this.bottom = Math.max(this.bottom, mid - span);
      this.top = Math.min(this.top, mid + span);
      if (this.top < this.bottom) return false;
    } else if (Math.abs(d) >= width) return false;
    if (horizontal > 1e-7) {
      const centre = d + y * ((this.feet + this.head) * 0.5 - this.cy);
      const distance = (width + Math.abs(y) * (this.head - this.feet) * 0.5 - Math.abs(centre)) / horizontal;
      if (distance < this.push) {
        this.push = distance;
        const scale = (Math.sign(centre) || 1) / horizontal;
        this.nx = x * scale;
        this.nz = z * scale;
      }
    }
    return true;
  }

  axes(x, y, z) {
    return this.axis(x, y, z) && this.axis(0, z, -y) && this.axis(-z, 0, x) && this.axis(y, -x, 0);
  }

  debris(body) {
    const centre = body.position, reach = body.boundingRadius + 0.3;
    if (Math.abs(this.p.x - centre.x) > reach || Math.abs(this.p.z - centre.z) > reach ||
        centre.y - reach > this.head || centre.y + reach < this.feet) return;
    // All compound boxes use the same local axes. Transform the basis once.
    const { x, y, z, w } = body.quaternion;
    this.xx = 1 - 2 * (y*y + z*z); this.xy = 2 * (x*y + z*w); this.xz = 2 * (x*z - y*w);
    this.yx = 2 * (x*y - z*w); this.yy = 1 - 2 * (x*x + z*z); this.yz = 2 * (y*z + x*w);
    this.zx = 2 * (x*z + y*w); this.zy = 2 * (y*z - x*w); this.zz = 1 - 2 * (x*x + y*y);
    for (let i = 0; i < body.shapes.length; i++) {
      const o = body.shapeOffsets[i];
      this.half = body.shapes[i].halfExtents;
      this.dx = this.p.x - centre.x - this.xx * o.x - this.yx * o.y - this.zx * o.z;
      this.cy = centre.y + this.xy * o.x + this.yy * o.y + this.zy * o.z;
      this.dz = this.p.z - centre.z - this.xz * o.x - this.yz * o.y - this.zz * o.z;
      this.bottom = -Infinity;
      this.top = this.push = Infinity;
      if (!this.axis(1, 0, 0) || !this.axis(0, 0, 1) || !this.axis(0, 1, 0) ||
          !this.axes(this.xx, this.xy, this.xz) || !this.axes(this.yx, this.yy, this.yz) ||
          !this.axes(this.zx, this.zy, this.zz)) continue;
      if (!this.above(this.top, 'debris') && !this.below(this.bottom) && this.push > 0) {
        this.slide(this.nx, this.nz, this.push);
      }
    }
  }
}
