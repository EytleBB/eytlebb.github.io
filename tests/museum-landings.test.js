const test = require('node:test');
const assert = require('node:assert/strict');
const modules = Promise.all(['basin', 'player', 'physics', 'plaque-layout'].map(name => import(`../js/museum-${name}.js`)));
const near = (a, b, epsilon = 1e-5) => assert.ok(Math.abs(a - b) < epsilon, `${a} vs ${b}`);

async function visitor({ side = 1, z = -3.5, span = 0.8, rise = 1, fps = 120 } = {}) {
  const [{ createBasin }, { createMuseumPlayer }, { createMuseumPhysics }, { plaquePlacement }] = await modules;
  const stand = { visible: true, position: plaquePlacement(side, 0, 0, z) };
  const slot = { side, span, rise, pic: { position: { z } }, stand, fixtures: [] };
  const chunk = { group: { position: { z: 0 }, visible: true }, slots: [slot] };
  const splashes = [];
  const physics = createMuseumPhysics();
  const basin = createBasin({ origin: 0, spacing: 7, chunks: [chunk], enabled: () => true,
    bodies: physics.entities, splash: impact => splashes.push(impact) });
  const player = createMuseumPlayer({ halfWidth: 5.9, basin });
  function move(seconds, keys = {}) {
    for (let i = 0; i < Math.round(seconds * fps); i++) player.advance(1 / fps, keys);
    return player.state;
  }
  function mount() {
    player.reset({ x: 2 * side, z: stand.position.z });
    move(0.5, { moveRight: side });
    move(0.8, { moveRight: side, jump: true });
    move(0.4);
    assert.equal(player.state.grounded, true);
    near(player.state.position.y, 1.65 + 1.501);
  }
  return { player, stand, slot, chunk, mount, physics, splashes, move };
}

test('both stand orientations lead to stable wall landings on narrow, low and full-size displays', async () => {
  for (const side of [-1, 1]) for (const z of [-3.5, -10.5]) {
    for (const [span, rise] of [[0.65, 1], [0.79693, 1], [1, 0.9], [1, 1]]) {
      for (const fps of [30, 60, 144]) {
        const { player, mount, move, splashes } = await visitor({ side, z, span, rise, fps });
        mount();
        move(0.8, { moveForward: side, jump: true });
        const landing = move(1);
        assert.equal(landing.grounded, true);
        assert.ok(landing.position.y > 3.7, JSON.stringify({ side, z, span, rise, fps, landing }));
        near(landing.position.x, 3.12 * side, 0.06);
        const y = landing.position.y;
        player.stop();
        near(move(0.3).position.y, y);
        assert.equal(splashes.length, 0);
        move(0.65, { moveRight: -side });
        near(move(1).position.y, 1.65);
      }
    }
  }
});

test('a removed stand stops supporting the visitor and leaves its passage clear', async () => {
  const { player, move, stand, mount } = await visitor();
  mount();
  stand.visible = false;
  assert.equal(move(0.05).grounded, false);
  assert.ok(move(0.9).position.y < 1.66);
  player.reset({ x: 1, z: stand.position.z });
  assert.ok(move(0.9, { right: true }).position.x > 4);
  stand.visible = true;
  player.reset({ x: 1, z: stand.position.z });
  assert.ok(move(0.9, { right: true }).position.x < 2.8);
});

test('ordinary jumps do not scale walls, and walking off a wall lands in the water once', async () => {
  const { player, move, mount, splashes } = await visitor({ side: -1 });
  player.reset({ x: -2, z: -3.5 });
  move(0.4, { left: true, jump: true });
  assert.ok(Math.abs(player.state.position.x) < 2.7 && player.state.position.y < 2.36);
  mount();
  move(0.75, { jump: true, back: true });
  move(0.8);
  move(0.55, { left: true });
  near(move(1).position.y, 1.495);
  assert.equal(splashes.filter(s => s.entrySpeed).length, 1);
});

test('all loose prop types block sides, support landings, and stop colliding on removal', async () => {
  for (const kind of ['artwork', 'lamp', 'plaque', 'stand', 'title']) {
    const { player, move, physics } = await visitor();
    const entity = physics.add({ owner: {}, kind, position: { x: 0, y: 0.19, z: -1 },
      quaternion: { x: 0, y: Math.sin(0.29), z: 0, w: Math.cos(0.29) },
      halfExtents: [1, 0.19, 0.04], mass: 1 });
    entity.body.sleep();
    const wall = move(0.3, { forward: true });
    assert.ok(wall.position.z > -0.95, kind);
    player.reset({ y: 2.4, z: -1 });
    near(move(0.8).position.y, 2.03);
    assert.equal(player.state.grounded, true);
    physics.remove(entity);
    near(move(0.8).position.y, 1.65);
    physics.dispose();
  }
});

test('thin fallen frames can be stepped on, and loose objects also block a jump from below', async () => {
  const { player, move, physics } = await visitor();
  const add = y => physics.add({ owner: {}, kind: 'artwork', position: { x: 0, y, z: -1 },
    quaternion: { x: Math.SQRT1_2, y: 0, z: 0, w: Math.SQRT1_2 }, halfExtents: [0.6, 0.42, 0.04], mass: 1 });
  const frame = add(0.046);
  move(0.21, { forward: true });
  near(move(0.4).position.y, 1.736);
  physics.remove(frame);
  player.reset({ z: -1 });
  add(2.1);
  let peak = 0;
  for (let i = 0; i < 120; i++) peak = Math.max(peak, player.advance(1/120, { jump: i === 0 }).position.y);
  near(peak, 1.96);
  near(player.state.position.y, 1.65);
  physics.dispose();
});
