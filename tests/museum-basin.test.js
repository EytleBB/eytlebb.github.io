const test = require('node:test');
const assert = require('node:assert/strict');
const ready = import('../js/museum-basin.js');
const movement = import('../js/museum-player.js');

async function visitor(side, z, x = 0) {
  const { createBasin } = await ready;
  const { createMuseumPlayer } = await movement;
  const splashes = [];
  const slots = [-3.5,-10.5].map(z => ({ side, span: 1, pic: { position: { z } } }));
  const basin = createBasin({ origin: 0, spacing: 7, chunks: [{ group: { position: { z: 0 } }, slots }],
    enabled: () => true, splash: (...args) => splashes.push(args) });
  const player = createMuseumPlayer({ halfWidth: 5.9, basin });
  player.reset({ x, z });
  return { splashes, player, move(input, frames) {
    for (let i = 0; i < frames; i++) player.advance(1 / 60, input);
    return player.state.position;
  } };
}

test('both pools can be entered and left, without walking through the wall or column', async () => {
  for (const side of [-1,1]) {
    const out = { moveRight: side };
    for (const z of [-3.5, -7, -3.5 + side * 2.4]) {
      const app = await visitor(side, z);
      assert.ok(Math.abs(app.move(out, 100).x) < 3);
      assert.equal(app.splashes.length, 0);
    }
    const app = await visitor(side, -7 + side * 0.81);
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
});

test('jumping produces just one splash at contact, none during flight', async () => {
  const app = await visitor(1, -7, 4.5);
  app.move({ jump: true }, 1);
  assert.ok(app.player.state.position.y < 1.58);
  app.move({}, 30);
  assert.equal(app.splashes.length, 0);
  app.move({}, 15);
  assert.equal(app.splashes.length, 1);
  assert.ok(app.splashes[0][2] > 1.5);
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
