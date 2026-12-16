const test = require('node:test');
const assert = require('node:assert/strict');
const ready = import('../js/museum-basin.js');
const movement = import('../js/museum-player.js');

async function visitor(side, z, x = 0) {
  const { createBasin } = await ready;
  const { createMuseumPlayer } = await movement;
  const splashes = [];
  const { plaquePlacement } = await import('../js/museum-plaque-layout.js');
  const slots = [-3.5, -10.5].map(z => ({ side, span: 1, pic: { position: { z } },
    stand: { visible: true, position: plaquePlacement(side, 0, 0, z) } }));
  const basin = createBasin({ origin: 0, spacing: 7, chunks: [{ group: { position: { z: 0 } }, slots }],
    enabled: () => true, splash: impact => splashes.push(impact) });
  const player = createMuseumPlayer({ halfWidth: 5.9, basin });
  player.reset({ x, z });
  return { splashes, player, move(input, frames) {
    for (let i = 0; i < frames; i++) player.advance(1 / 60, input);
    return player.state.position;
  } };
}

test('the timber screen keeps the curved waterline and meets a straight ceiling on every bay', async () => {
  const { screenRadius, SCREEN_HEIGHT, ROOM_RADIUS } = await ready;
  for (let i = -48; i <= 48; i++) {
    const z = i * 7 / 24;
    const base = ROOM_RADIUS - 0.61 * Math.cos(Math.PI * z / 7) ** 4;
    assert.equal(screenRadius(z, 7), base);
    assert.equal(screenRadius(z, 7, SCREEN_HEIGHT), ROOM_RADIUS);
    const mount = screenRadius(z, 7, 3.12);
    assert.ok(Math.abs(mount - (base + (ROOM_RADIUS - base) * 3.12 / SCREEN_HEIGHT)) < 1e-10);
  }
});

test('display walls and plaques still block movement on both sides', async () => {
  for (const side of [-1,1]) {
    const out = { moveRight: side };
    for (const z of [-3.5, -3.5 + side * 2.4]) {
      const app = await visitor(side, z);
      assert.ok(Math.abs(app.move(out, 100).x) < 3);
      assert.equal(app.splashes.length, 0);
    }
  }
});

test('both pools are accessible through the former column positions and alongside them', async () => {
  for (const side of [-1,1]) {
    const out = { moveRight: side };
    for (const z of [-7, -7 + side * 0.81]) {
      const app = await visitor(side, z);
      const p = app.move(out, 95);
      assert.ok(Math.abs(p.x) > 4 && Math.abs(p.x) < 5.3);
      assert.ok(Math.abs(p.y - 1.495) < 0.001);
      assert.ok(app.splashes.length > 1);
      const count = app.splashes.length;
      app.move({}, 90);
      assert.equal(app.splashes.length, count);
      const dry = app.move({ moveRight: -side }, 72);
      assert.ok(Math.abs(dry.x) < 2.6);
      assert.equal(dry.y, 1.65);
    }
  }
});

test('jumping produces just one splash at contact, none during flight', async () => {
  const app = await visitor(1, -7, 4.5);
  app.move({ jump: true }, 1);
  assert.ok(app.player.state.position.y < 1.58);
  app.move({}, 30);
  assert.equal(app.splashes.length, 0);
  app.move({}, 15);
  assert.equal(app.splashes.length, 1);
  assert.ok(app.splashes[0].power > 1.5);
  assert.ok(Math.abs(app.player.state.position.y - 1.495) < 0.001);
});

test('waves spread in the impacted pool only, stay anchored while moving and settle', async () => {
  const { createRipples, GRID, SCALE, WATER_EDGE } = await ready;
  const r = createRipples(0, 7);
  r.disturb(-WATER_EDGE - 1, 0, 1.6);
  function signal(x, z) {
    const i = 4 * ((z - r.start) * SCALE * GRID * 2 + x);
    return Math.max(...r.pixels.slice(i, i + 4).map(v => Math.abs(v - 128)));
  }
  r.update(1 / 60, 0);
  assert.ok(signal(32, 0) > 0);
  assert.equal(signal(48, 0), 0);
  for (let i = 0; i < 25; i++) r.update(1 / 60, 1.5);
  assert.ok(signal(48, 0) > 0);
  assert.equal(signal(48 + GRID, 0), 0);
  for (let i = 0; i < 42; i++) r.update(0.1, 1.5);
  assert.ok(r.pixels.every(value => value === 128));
  assert.equal(r.update(0.1, 1.5), false);
});

test('clearing the warmup leaves no waves, residual velocity or fractional step for the first visitor', async () => {
  const { createRipples, WATER_EDGE } = await ready;
  const field = createRipples(0, 7);
  field.disturb(WATER_EDGE + 1, -7, 1, 2, -1);
  field.update(1 / 40, -7);
  assert.ok(field.pixels.some(v => v !== 128));
  field.reset();
  assert.equal(field.update(1 / 60, -7), false);
  assert.ok(field.pixels.every(v => v === 128));
  const fresh = createRipples(0, 7);
  for (const pool of [field, fresh]) {
    pool.disturb(-WATER_EDGE - 1, -7, 1.5, -1, 2);
    assert.equal(pool.update(1 / 120, -7), false);
    assert.equal(pool.update(1 / 120, -7), true);
  }
  assert.deepEqual(field.pixels, fresh.pixels);
});

test('picture lights cover the upper corners of both tall and wide works', async () => {
  const { pictureAim } = await ready;
  for (const [width, height] of [[0.5,1.6],[1.32,0.6],[1.3,1.64],[0.73,0.91]]) {
    const { reach, top, targetY, angle } = pictureAim(width, height, 1.62, 1.64);
    const dx = reach - 0.34, dy = top + 0.18 - targetY;
    const distance = Math.hypot(dx,dy);
    for (const corner of [1.62 - height / 2, 1.62 + height / 2]) {
      const y = corner - targetY;
      const required = Math.atan2(Math.hypot(width / 2, y * dx / distance), distance - 0.192 - y * dy / distance);
      assert.ok(angle >= required);
    }
  }
});

test('moving feet throw the spray along world velocity, including reverse and diagonal motion', async () => {
  const { sprayVelocity } = await ready;
  for (const [right, forward] of [[0,1], [0,-1], [1,0], [-1,0], [1,1]]) {
    const app = await visitor(1, -3.5, 4.65);
    app.move({ moveRight: right, moveForward: forward }, 21);
    const hit = app.splashes.find(event => !event.wake);
    assert.ok(hit, 'a moving foot should touch down');
    assert.ok(app.splashes.some(event => event.wake), 'travel between contacts creates a wake');
    let x = 0, z = 0;
    for (let i = -20; i <= 20; i++) {
      const v = sprayVelocity(hit, i * 0.11, 1.2, 1);
      x += v.vx;
      z += v.vz;
    }
    const alignment = (x * right - z * forward) / (Math.hypot(x,z) * Math.hypot(right,forward));
    assert.ok(alignment > 0.95);
  }
});

test('a vertical landing has no net horizontal bias, and faster strides throw water farther', async () => {
  const { sprayVelocity } = await ready;
  const hit = { vx: 0, vz: 0, entrySpeed: 4.4, power: 1.8 };
  const a = sprayVelocity(hit, 0.67, 1, 1);
  const b = sprayVelocity(hit, 0.67 + Math.PI, 1, 1);
  assert.ok(Math.hypot(a.vx + b.vx, a.vz + b.vz) < 1e-8);
  const run = sprayVelocity({vx: 0, vz: 2.6, power: 1.1}, 0, 1, 1);
  const walk = sprayVelocity({vx: 0, vz: 1.1, power: 0.65}, 0, 1, 1);
  assert.ok(run.vz * run.vy > walk.vz * walk.vy);
});

test('the two basins mirror their bow wave when walking away from the stone', async () => {
  const { createRipples, WATER_EDGE, GRID, SCALE } = await ready;
  const field = createRipples(0,7);
  for (const side of [1,-1]) field.disturb(side * (WATER_EDGE + 1),0,1,side * 2.6,0);
  field.update(1/60,0);
  function elevation(side, delta) {
    const offset = (side > 0 ? GRID : 0) + SCALE + delta;
    return field.pixels[4 * (offset - field.start * SCALE * 2 * GRID) + 2];
  }
  assert.equal(elevation(1,4),elevation(-1,4));
  assert.ok(elevation(1,4) > elevation(1,-4));
});
