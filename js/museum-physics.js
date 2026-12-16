import * as CANNON from './vendor/cannon-es-0.20.0/cannon-es.js';
import { STAND_PARTS } from './museum-plaque-layout.js?v=landings-20261216';
import { displayTop, WATER_DEPTH, WATER_EDGE } from './museum-basin.js?v=speaker-20261216';

export const MAX_DEBRIS = 64;
const STEP = 1 / 120;
const MAX_DISTANCE = 88;

// Only detached props become dynamic bodies. Sleeping props still occupy a slot.
export function createMuseumPhysics({ halfWidth = 3, floorY = .006, ceilingY = 6.7, onFloorImpact, displays, speakers = [] } = {}) {
  let world = null, rear = null, front = null, floor = null, accumulator = 0;
  const bodyEntities = new Map();
  const entities = [];
  const ribs = new Map();
  const walls = new Map();
  let ribStations = [];
  let rearZ = 72, frontZ = null;

  function plane(position, rotation) {
    const body = new CANNON.Body({ mass: 0, shape: new CANNON.Plane() });
    body.position.set(...position);
    body.quaternion.setFromEuler(...rotation);
    world.addBody(body);
    return body;
  }

  function ensureWorld() {
    if (world) return;
    world = new CANNON.World({ gravity: new CANNON.Vec3(0, -9.81, 0), allowSleep: true });
    world.broadphase = new CANNON.SAPBroadphase(world);
    world.broadphase.axisIndex = 2;
    world.solver.iterations = 12;
    world.solver.tolerance = .0001;
    world.defaultContactMaterial.friction = .58;
    world.defaultContactMaterial.restitution = .12;
    world.defaultContactMaterial.contactEquationStiffness = 1e7;
    world.defaultContactMaterial.contactEquationRelaxation = 4;
    const pool = halfWidth > WATER_EDGE + .48;
    floor = plane([0, floorY - (pool ? WATER_DEPTH : 0), 0], [-Math.PI / 2, 0, 0]);
    if (pool) {
      // Local Z on the rotated floor is vertical. Stones sink to the bed;
      // the dry aisle and its two sloping shoulders rise above that plane.
      const length = MAX_DISTANCE * 2;
      floor.addShape(new CANNON.Box(new CANNON.Vec3(WATER_EDGE, length, WATER_DEPTH / 2)),
        new CANNON.Vec3(0, 0, WATER_DEPTH / 2));
      for (const side of [-1, 1]) {
        const q = new CANNON.Quaternion();
        q.setFromEuler(0, side * Math.atan2(WATER_DEPTH, .48), 0);
        const offset = q.vmult(new CANNON.Vec3(0, 0, -.06));
        offset.x += side * (WATER_EDGE + .24);
        offset.z += WATER_DEPTH / 2;
        floor.addShape(new CANNON.Box(new CANNON.Vec3(Math.hypot(.48, WATER_DEPTH) / 2, length, .06)), offset, q);
      }
    }
    plane([-halfWidth, 0, 0], [0, Math.PI / 2, 0]);
    plane([halfWidth, 0, 0], [0, -Math.PI / 2, 0]);
    plane([0, ceilingY, 0], [Math.PI / 2, 0, 0]);
    rear = plane([0, 0, rearZ], [0, Math.PI, 0]);
    syncEndWalls();
    syncRibs();
  }

  function syncEndWalls() {
    if (!world) return;
    rear.position.z = rearZ;
    rear.aabbNeedsUpdate = true;
    if (frontZ !== null) {
      if (!front) front = plane([0, 0, frontZ], [0, 0, 0]);
      else { front.position.z = frontZ; front.aabbNeedsUpdate = true; }
    } else if (front) {
      world.removeBody(front);
      front = null;
    }
    world.broadphase.dirty = true;
  }

  function syncRibs() {
    if (!world) return;
    const wanted = new Set(ribStations);
    for (const [z, body] of ribs) if (!wanted.has(z)) { world.removeBody(body); ribs.delete(z); }
    for (const z of wanted) {
      if (ribs.has(z)) continue;
      const body = new CANNON.Body({ mass: 0, position: new CANNON.Vec3(0, 0, z) });
      for (const side of [-1, 1]) {
        body.addShape(new CANNON.Box(new CANNON.Vec3(.128, 1.85, .155)), new CANNON.Vec3(side * (halfWidth - .128), 1.85, 0));
        body.addShape(new CANNON.Box(new CANNON.Vec3(.16, .11, .225)), new CANNON.Vec3(side * (halfWidth - .155), .11, 0));
      }
      world.addBody(body);
      ribs.set(z, body);
    }
  }

  // The open gallery has no continuous wall at x = +/-3. Build compound
  // colliders only near loose objects, following recycled display transforms.
  function syncDisplays() {
    for (const slot of displays) {
      const centre = slot.parent.position.z + slot.pic.position.z;
      const old = walls.get(slot);
      const near = slot.parent.visible && entities.some(item => Math.abs(item.body.position.z - centre) < 6);
      const mask = (slot.stand.visible ? 1 : 0) | (slot.frame.visible ? 2 : 0) |
        (slot.titlePlaque.visible ? 4 : 0) | (slot.fixtures[0]?.group.visible ? 8 : 0) |
        (slot.fixtures[1]?.group.visible ? 16 : 0);
      if (old && near && old.centre === centre && old.mask === mask && old.layout === slot.layoutKey) continue;
      if (old) {
        world.removeBody(old.body);
        walls.delete(slot);
      }
      if (!near) continue;
      const { side, span, rise } = slot;
      const body = new CANNON.Body({ mass: 0, position: new CANNON.Vec3(side * 3.12, 0, centre) });
      function box(x, y, z, hx, hy, hz, angle = 0) {
        const rotation = new CANNON.Quaternion();
        rotation.setFromEuler(0, angle, 0);
        body.addShape(new CANNON.Box(new CANNON.Vec3(hx, hy, hz)),
          new CANNON.Vec3(x - side * 3.12, y, z - slot.pic.position.z), rotation);
      }
      const height = (displayTop(0) + 0.028) * rise;
      box(side * 3.12, height / 2, slot.pic.position.z, 0.12, height / 2, 1.67 * span);
      for (const end of [-1, 1]) {
        let x = 3.12, z = 1.67 * span;
        for (let i = 1; i <= 6; i++) {
          const t = 1.18 * i / 6;
          const nx = 3.7 - 0.58 * Math.cos(t * 1.43), nz = (1.67 + 0.58 * Math.sin(t * 1.43)) * span;
          const h = (displayTop(1.67 + t) + 0.028) * rise;
          box(side * (x + nx) / 2, h / 2, slot.pic.position.z + end * (z + nz) / 2,
            0.12, h / 2, Math.hypot(nx - x, nz - z) / 2 + 0.02, side * end * Math.atan2(nx - x, nz - z));
          x = nx;
          z = nz;
        }
      }
      if (slot.stand.visible) {
        const p = slot.stand.position;
        for (const { centre: c, size } of STAND_PARTS) {
          box(p.x - side * c[2], c[1], p.z, size[2] / 2, size[1] / 2, size[0] / 2);
        }
      }
      for (const fixture of slot.fixtures) {
        if (fixture.group.visible) for (const b of fixture.boxes) box(b.x, b.y, b.z, b.hx, b.hy, b.hz);
      }
      for (const mesh of [slot.frame, slot.titlePlaque]) {
        if (!mesh.visible) continue;
        const geometry = mesh.userData.frameMesh?.geometry || mesh.geometry;
        if (!geometry.boundingBox) geometry.computeBoundingBox();
        const { min, max } = geometry.boundingBox;
        const p = mesh.position;
        box(p.x - side * (min.z + max.z) / 2, p.y, p.z, (max.z - min.z) / 2,
          (max.y - min.y) / 2, (max.x - min.x) / 2);
      }
      world.addBody(body);
      walls.set(slot, { centre, mask, layout: slot.layoutKey, body });
    }
  }

  function syncSpeakers() {
    for (const rig of speakers) {
      const { x, z } = rig.group.position;
      const mask = (rig.base.visible ? 1 : 0) | (rig.speaker.visible ? 2 : 0);
      const old = walls.get(rig);
      if (old && old.centre === z && old.mask === mask) continue;
      if (old) {
        world.removeBody(old.body);
        walls.delete(rig);
      }
      if (!mask) continue;
      const body = new CANNON.Body({ mass: 0, position: new CANNON.Vec3(x, 0, z) });
      for (const b of rig.boxes) {
        if (b.root.visible) body.addShape(new CANNON.Box(new CANNON.Vec3(b.hx, b.hy, b.hz)), new CANNON.Vec3(0, b.y, 0));
      }
      world.addBody(body);
      walls.set(rig, { body, centre: z, mask });
    }
  }

  function remove(entity) {
    const index = entities.indexOf(entity);
    if (index < 0) return;
    entities.splice(index, 1);
    world.removeBody(entity.body);
    bodyEntities.delete(entity.body);
    entity.onRemove?.();
  }

  function add({ owner, kind, position, quaternion, halfExtents, parts, mass, onRemove }) {
    ensureWorld();
    // FIFO is creation order; re-hitting a body never makes it newer.
    while (entities.length >= MAX_DEBRIS) remove(entities[0]);
    const body = new CANNON.Body({
      mass,
      position: new CANNON.Vec3(position.x, position.y, position.z),
      quaternion: new CANNON.Quaternion(quaternion.x, quaternion.y, quaternion.z, quaternion.w),
      linearDamping: .12, angularDamping: .22,
      allowSleep: true, sleepSpeedLimit: .12, sleepTimeLimit: .9,
    });
    if (parts?.length) {
      for (const part of parts) body.addShape(new CANNON.Box(new CANNON.Vec3(...part.half)), new CANNON.Vec3(...part.offset));
    } else body.addShape(new CANNON.Box(new CANNON.Vec3(...halfExtents)));
    world.addBody(body);
    const entity = { owner, kind, body, onRemove, lastImpactAt: -Infinity,
      impactVelocity: new CANNON.Vec3(), impactRotation: new CANNON.Vec3(), impactSpeed: 0,
      impactPoint: new CANNON.Vec3() };
    bodyEntities.set(body, entity);
    entities.push(entity);
    return entity;
  }

  function hit(entity, { direction, point, heavy = false, detachSide = 0 }) {
    if (!entities.includes(entity)) return;
    const body = entity.body;
    body.wakeUp();
    const speed = (heavy ? 5.6 : 2.8) / Math.pow(body.mass, .22);
    const impulse = new CANNON.Vec3(direction.x * speed, direction.y * speed, direction.z * speed);
    if (detachSide) {
      // The wall resists the blade; the loosened prop is knocked back into the hall.
      impulse.x = -detachSide * (heavy ? 2.4 : .85);
      impulse.y = Math.max(-.2, impulse.y * .2) + (heavy ? 1 : .35);
    } else {
      // Ground strikes lift the loose prop enough for a kick instead of pinning it.
      impulse.y = Math.max(.9, impulse.y + (heavy ? 2.8 : 1.5));
    }
    const relative = new CANNON.Vec3(point.x - body.position.x, point.y - body.position.y, point.z - body.position.z);
    impulse.scale(body.mass, impulse);
    body.applyImpulse(impulse, relative);
    // The light hooks over the cap. Release its rear foot upwards while
    // the barrel swings into the room, otherwise the bracket wedges in place.
    if (detachSide && entity.kind === 'lamp' && body.shapes.length > 1) {
      body.angularVelocity.x *= 0.25;
      body.angularVelocity.y *= 0.25;
      body.angularVelocity.z = detachSide * (heavy ? 5.25 : 4.4);
      body.velocity.x = -detachSide * (heavy ? 0.8 : 0.58);
      body.velocity.y = Math.max(body.velocity.y, 1);
    }
    // Separate the layers along the plinth so friction cannot lock them
    // back into a stack. The heavier submerged foot moves the least.
    if (detachSide && entity.kind === 'speaker') {
      const lower = body.shapes[0].halfExtents.y < .1;
      body.velocity.y = (lower ? 1.9 : 2.25) * (heavy ? 1 : .75);
      body.velocity.z += (lower ? -1.25 : .42) * detachSide;
      body.angularVelocity.scale(.16, body.angularVelocity);
    }
    if (detachSide && entity.kind === 'plinth') {
      const cap = body.shapes[0].halfExtents.y < .08;
      body.angularVelocity.scale(.035, body.angularVelocity);
      body.velocity.x = -detachSide * (cap ? 1.65 : .55) * (heavy ? 1.25 : 1);
      body.velocity.z += detachSide * (cap ? 2.5 : -.8);
      body.velocity.y = cap ? 1.2 : .20;
    }
    // Bound energy under repeated hits, especially very thin name plates.
    const angularSpeed = body.angularVelocity.length();
    if (angularSpeed > 9) body.angularVelocity.scale(9 / angularSpeed, body.angularVelocity);
    const velocity = body.velocity.length();
    if (velocity > 10) body.velocity.scale(10 / velocity, body.velocity);
  }

  function reportFloorImpacts() {
    // Read every floor contact, including a new corner of an already touching
    // frame. Pair-begin events alone miss the slap when that frame tips flat.
    for (const contact of world.contacts) {
      const floorFirst = contact.bi === floor;
      if (!floorFirst && contact.bj !== floor) continue;
      const entity = bodyEntities.get(floorFirst ? contact.bj : contact.bi);
      if (!entity) continue;
      const r = floorFirst ? contact.rj : contact.ri;
      const v = entity.impactVelocity, w = entity.impactRotation;
      // Pre-solve velocity at the contact, projected towards the floor.
      const speed = -(v.y + w.z * r.x - w.x * r.z);
      if (speed <= entity.impactSpeed) continue;
      entity.impactSpeed = speed;
      floor.position.vadd(floorFirst ? contact.ri : contact.rj, entity.impactPoint);
    }
    for (const entity of entities) {
      if (entity.impactSpeed < .7 || world.time - entity.lastImpactAt < .12) continue;
      entity.lastImpactAt = world.time;
      onFloorImpact({ kind: entity.kind, mass: entity.body.mass, speed: entity.impactSpeed,
        vx: entity.impactVelocity.x, vz: entity.impactVelocity.z,
        position: { x: entity.impactPoint.x, y: entity.impactPoint.y, z: entity.impactPoint.z } });
    }
  }

  function update(dt, playerZ) {
    for (const entity of [...entities]) {
      const p = entity.body.position;
      if (!Number.isFinite(p.x + p.y + p.z) || p.y < -3 || Math.abs(p.z - playerZ) > MAX_DISTANCE || p.z > rearZ + 1 || (frontZ !== null && p.z < frontZ - 1)) remove(entity);
    }
    if (!world || !entities.length || !Number.isFinite(dt) || dt <= 0) { accumulator = 0; return; }
    if (entities.every(entity => entity.body.sleepState === CANNON.Body.SLEEPING)) { accumulator = 0; return; }
    if (displays) syncDisplays();
    syncSpeakers();
    if (Math.abs(playerZ - floor.position.z) > MAX_DISTANCE / 2) {
      floor.position.z = playerZ;
      floor.aabbNeedsUpdate = true;
    }
    accumulator += Math.min(dt, .1);
    while (accumulator + 1e-10 >= STEP) {
      if (onFloorImpact) for (const entity of entities) {
        entity.impactVelocity.copy(entity.body.velocity);
        entity.impactRotation.copy(entity.body.angularVelocity);
        entity.impactSpeed = 0;
      }
      world.step(STEP);
      if (onFloorImpact) reportFloorImpacts();
      accumulator -= STEP;
    }
  }

  return {
    add, hit, remove, update,
    get entities() { return entities; },
    get initialized() { return Boolean(world); },
    get bodyCount() { return world?.bodies.length || 0; },
    removeOwner(owner) { for (const entity of [...entities]) if (entity.owner === owner) remove(entity); },
    syncHall(stations, nextRearZ, nextFrontZ = null) {
      rearZ = nextRearZ;
      frontZ = Number.isFinite(nextFrontZ) ? nextFrontZ : null;
      syncEndWalls();
      // A chasing wall teleports only past unseen sections. Remove their props
      // before the next solver step so it cannot launch them through the hall.
      for (const entity of [...entities]) {
        const z = entity.body.position.z;
        if (z > rearZ || (frontZ !== null && z < frontZ)) remove(entity);
      }
      if (ribStations.length !== stations.length || ribStations.some((z, i) => z !== stations[i])) {
        ribStations = [...stations];
        syncRibs();
      }
    },
    dispose() {
      for (const entity of [...entities]) remove(entity);
      world = null; rear = null; front = null; floor = null; accumulator = 0; ribs.clear(); walls.clear(); bodyEntities.clear();
    },
  };
}
