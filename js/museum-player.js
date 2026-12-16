/**
 * Small, renderer-independent first-person controller for the gallery.
 * Source-inspired acceleration and counter-strafing, with restrained air control.
 * All distances are metres; yaw follows Three.js (zero looks along -Z).
 */
export const MUSEUM_PLAYER_DEFAULTS = Object.freeze({
  eyeHeight: 1.65,
  crouchEyeHeight: 1.08,
  runSpeed: 4.5,
  walkSpeed: 2.1,
  crouchSpeed: 1.25,
  groundAcceleration: 12,
  groundFriction: 7.6,
  stopSpeed: 1,
  airAcceleration: 5.5,
  airWishSpeed: 1.4,
  jumpSpeed: 4.6,
  gravity: 15.2,
  stanceResponse: 15,
  halfWidth: 3,
  wallMargin: 0.4,
  rearLimitZ: 71.4,
  frontLimitZ: -Infinity,
  fixedStep: 1 / 120,
  maxFrameTime: 0.1,
});

/**
 * Input: { forward, back, left, right, walk, crouch, jump } (booleans).
 * Optional moveForward/moveRight add analog joystick axes in [-1, 1].
 * Optional jumpPressed preserves keydown edges when release/repress occurs between frames.
 * rearLimitZ and frontLimitZ may be numbers or functions for the hall's walls.
 * Returned state and its position/velocity objects are reused; no per-frame GC.
 */
export function createMuseumPlayer(options = {}) {
  const config = { ...MUSEUM_PLAYER_DEFAULTS, ...options };
  const step = Math.max(1 / 240, Math.min(1 / 30, config.fixedStep));
  const maxFrameTime = Math.max(step, Math.min(0.25, config.maxFrameTime));
  const xLimit = Math.max(0, config.halfWidth - config.wallMargin);
  const position = { x: 0, y: config.eyeHeight, z: 0 };
  const previous = { ...position };
  const viewPosition = { ...position };
  const velocity = { x: 0, y: 0, z: 0 };
  const state = { position: viewPosition, velocity, grounded: true, crouched: false, speed: 0 };
  let feetY = 0;
  let stride = 0, foot = 1, wakeDistance = 0;
  let depth = 0;
  const basin = config.basin;
  let eyeHeight = config.eyeHeight;
  let accumulator = 0;
  let jumpWasDown = false;
  let jumpPending = false;

  function rearLimit() {
    const value = typeof config.rearLimitZ === 'function'
      ? config.rearLimitZ()
      : config.rearLimitZ;
    return Number.isFinite(value) ? value : Infinity;
  }

  function frontLimit() {
    const value = typeof config.frontLimitZ === 'function'
      ? config.frontLimitZ()
      : config.frontLimitZ;
    return Number.isFinite(value) ? value : -Infinity;
  }

  function clampToHall() {
    if (position.x > xLimit) {
      position.x = xLimit;
      if (velocity.x > 0) velocity.x = 0;
    } else if (position.x < -xLimit) {
      position.x = -xLimit;
      if (velocity.x < 0) velocity.x = 0;
    }
    basin?.constrain(position, velocity);
    const front = frontLimit();
    if (position.z < front) {
      position.z = front;
      if (velocity.z < 0) velocity.z = 0;
    }
    const back = rearLimit();
    if (position.z > back) {
      position.z = back;
      if (velocity.z > 0) velocity.z = 0;
    }
  }

  function reset(pose = {}) {
    position.x = Number.isFinite(pose.x) ? pose.x : 0;
    position.z = Number.isFinite(pose.z) ? pose.z : 0;
    // Camera poses can be above the floor when returning from an artwork view.
    feetY = Number.isFinite(pose.y) ? Math.max(0, pose.y - config.eyeHeight) : 0;
    eyeHeight = config.eyeHeight;
    position.y = feetY + eyeHeight;
    velocity.x = velocity.y = velocity.z = 0;
    accumulator = 0;
    jumpWasDown = jumpPending = false;
    state.grounded = feetY === 0;
    state.crouched = false;
    state.speed = 0;
    clampToHall();
    depth = basin?.depth(position.x) || 0;
    stride = wakeDistance = 0;
    foot = 1;
    position.y -= depth;
    Object.assign(previous, position);
    Object.assign(viewPosition, position);
    return state;
  }

  function stop() {
    velocity.x = velocity.y = velocity.z = 0;
    accumulator = 0;
    jumpWasDown = jumpPending = false;
    state.speed = 0;
    clampToHall();
    Object.assign(previous, position);
    Object.assign(viewPosition, position);
    return state;
  }

  function advance(dt, input = {}, yaw = 0) {
    if (!Number.isFinite(dt) || dt <= 0) return state;
    clampToHall();
    const jumpDown = Boolean(input.jump);
    if (input.jumpPressed || (jumpDown && !jumpWasDown)) jumpPending = true;
    jumpWasDown = jumpDown;
    accumulator += Math.min(dt, maxFrameTime);

    // Normalize in local space first: W+D must never run faster than W.
    let forward = Number(Boolean(input.forward)) - Number(Boolean(input.back))
      + (Number.isFinite(input.moveForward) ? input.moveForward : 0);
    let right = Number(Boolean(input.right)) - Number(Boolean(input.left))
      + (Number.isFinite(input.moveRight) ? input.moveRight : 0);
    const intentLength = Math.hypot(forward, right);
    if (intentLength > 0) {
      forward /= intentLength;
      right /= intentLength;
    }
    const heading = Number.isFinite(yaw) ? yaw : 0;
    const sin = Math.sin(heading);
    const cos = Math.cos(heading);
    const wishX = -sin * forward + cos * right;
    const wishZ = -cos * forward - sin * right;
    const crouched = Boolean(input.crouch);
    const desiredSpeed = (crouched ? config.crouchSpeed : input.walk ? config.walkSpeed : config.runSpeed)
      * Math.min(1, intentLength);

    while (accumulator + 1e-10 >= step) {
      accumulator = Math.max(0, accumulator - step);
      previous.x = position.x;
      previous.y = position.y;
      previous.z = position.z;
      state.crouched = crouched;
      eyeHeight += ((crouched ? config.crouchEyeHeight : config.eyeHeight) - eyeHeight)
        * (1 - Math.exp(-config.stanceResponse * step));
      if (Math.abs(eyeHeight - (crouched ? config.crouchEyeHeight : config.eyeHeight)) < 0.00001) {
        eyeHeight = crouched ? config.crouchEyeHeight : config.eyeHeight;
      }

      if (state.grounded) {
        const speed = Math.hypot(velocity.x, velocity.z);
        if (speed > 0) {
          const nextSpeed = Math.max(0, speed - Math.max(speed, config.stopSpeed) * config.groundFriction * step);
          const scale = nextSpeed / speed;
          velocity.x *= scale;
          velocity.z *= scale;
        }
      }

      if (intentLength > 0) {
        const projectedSpeed = velocity.x * wishX + velocity.z * wishZ;
        const wishSpeed = state.grounded ? desiredSpeed / (1 + depth * 4.5) : Math.min(desiredSpeed, config.airWishSpeed);
        const availableSpeed = wishSpeed - projectedSpeed;
        if (availableSpeed > 0) {
          const acceleration = state.grounded ? config.groundAcceleration : config.airAcceleration;
          const addedSpeed = Math.min(availableSpeed, acceleration * desiredSpeed * step);
          velocity.x += wishX * addedSpeed;
          velocity.z += wishZ * addedSpeed;
        }
      }

      // Air strafing changes direction but cannot build unlimited bunny-hop speed.
      const horizontalSpeed = Math.hypot(velocity.x, velocity.z);
      if (horizontalSpeed > config.runSpeed) {
        const scale = config.runSpeed / horizontalSpeed;
        velocity.x *= scale;
        velocity.z *= scale;
      }

      // A held Space repeats on landing; queued edges still preserve quick taps.
      if ((jumpDown || jumpPending) && state.grounded) {
        feetY = -depth;
        velocity.y = config.jumpSpeed;
        state.grounded = false;
      }
      jumpPending = false;
      position.x += velocity.x * step;
      position.z += velocity.z * step;
      const airborne = !state.grounded;
      const aboveSurface = feetY > 0;
      let entrySpeed = 0;
      if (airborne) {
        // Constant-acceleration integration avoids jump-height drift.
        feetY += velocity.y * step - 0.5 * config.gravity * step * step;
        velocity.y -= config.gravity * step;
        if (aboveSurface && feetY <= 0 && basin?.depth(position.x)) entrySpeed = -velocity.y;
        if (feetY <= -(basin?.depth(position.x) || 0)) {
          feetY = 0;
          velocity.y = 0;
          state.grounded = true;
        }
      }
      clampToHall();
      if (basin) {
        const next = basin.depth(position.x);
        if (entrySpeed || (state.grounded && next > 0 && !airborne)) {
          const travel = Math.hypot(position.x - previous.x, position.z - previous.z);
          const speed = Math.hypot(velocity.x, velocity.z);
          const dx = velocity.x / Math.max(speed, 0.01);
          const dz = velocity.z / Math.max(speed, 0.01);
          stride += travel;
          wakeDistance += travel;
          const entering = depth < 0.015 && next >= 0.015;
          if (entrySpeed || entering || stride >= 0.43 + 0.08 * speed) {
            const lead = entrySpeed ? 0 : Math.min(0.21, speed * 0.08);
            const offset = entrySpeed ? 0 : foot * 0.095;
            const x = position.x + dx * lead - dz * offset;
            const z = position.z + dz * lead + dx * offset;
            const power = (entrySpeed ? 0.42 * entrySpeed : 0.32 + speed * 0.31)
              * Math.min(1, next / 0.065);
            const inside = basin.depth(x) > 0.005;
            basin.splash({ x: inside ? x : position.x, z: inside ? z : position.z,
              power, vx: velocity.x, vz: velocity.z, entrySpeed, foot: entrySpeed ? 0 : foot });
            foot *= -1;
            stride = wakeDistance = 0;
          } else if (wakeDistance >= 0.105 && speed > 0.25) {
            basin.splash({ x: position.x, z: position.z, vx: velocity.x, vz: velocity.z,
              power: Math.min(1, next / 0.08) * speed * 0.052, wake: true });
            wakeDistance = 0;
          }
        } else stride = wakeDistance = 0;
        depth = next;
      }
      position.y = feetY + eyeHeight - (state.grounded ? depth : 0);
    }
    // Interpolate the fixed simulation for smooth camera travel at any display rate.
    const alpha = Math.min(1, accumulator / step);
    viewPosition.x = previous.x + (position.x - previous.x) * alpha;
    viewPosition.y = previous.y + (position.y - previous.y) * alpha;
    viewPosition.z = Math.max(frontLimit(), Math.min(previous.z + (position.z - previous.z) * alpha, rearLimit()));
    state.speed = Math.hypot(velocity.x, velocity.z);
    return state;
  }

  reset();
  return { state, reset, stop, advance };
}
