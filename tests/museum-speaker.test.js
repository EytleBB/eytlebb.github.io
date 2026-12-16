const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../js/museum.js'), 'utf8');

async function pool() {
  const { screenRadius } = await import('../js/museum-basin.js');
  const rigs = [];
  class Vector {
    set(x, y, z) { Object.assign(this, { x, y, z }); return this; }
    distanceTo(p) { return Math.hypot(this.x - p.x, this.y - p.y, this.z - p.z); }
  }
  class Sound {
    constructor() {
      this.panner = {};
      this.position = { copy() {} };
      this.events = [];
      this.gain = { gain: {
        cancelAndHoldAtTime() {},
        linearRampToValueAtTime: (v, time) => this.events.push([v, time]),
      } };
    }
    setDistanceModel() {}
    setRefDistance() {}
    setMaxDistance() {}
    setRolloffFactor() {}
    setFilter(node) { this.filter = node; }
    getWorldPosition(out) {
      const { x, z } = this.parent.position;
      return out.set(x, .6, z);
    }
  }
  const context = {
    currentTime: 1,
    createGain() {
      const targets = [];
      return { targets, gain: { setTargetAtTime: (...args) => targets.push(args) } };
    },
  };
  const position = new Vector().set(0, 1.65, -12);
  const api = vm.runInNewContext([
    source.slice(source.indexOf('const SPEAKER_SPACING ='), source.indexOf('const MUSEUM_MUSIC_URL =')),
    source.slice(source.indexOf('function speakerZForIndex('), source.indexOf('function reportMuseumTrackFailure(')),
    'buildSpeakerPool(); ({ updateSpeakerPool, speakerZForIndex, SPEAKER_WALL_X })',
  ].join('\n'), {
    CHUNK_LEN: 14, ART_SPACING: 7, SPAWN_Z: 0, REAR_WALL_OFFSET: 58 * 2 / 3 + 14, screenRadius,
    audioListener: { context }, camera: { position }, scene: { add() {} },
    speakerRigs: rigs, brokenSpeakers: new Map(),
    THREE: { Vector3: Vector, PositionalAudio: Sound, MathUtils: { smoothstep: (v, a, b) => {
      const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
      return t * t * (3 - 2 * t);
    } } },
    makeSpeakerModel: () => ({ group: { rotation: {}, position: new Vector(), add(sound) { sound.parent = this; } },
      speaker: {}, base: {}, shade: {} }),
    destruction: { registerSpeaker(rig, onDamage) { rig.damage = onDamage; rigs.push(rig); } },
  });
  return { rigs, api, context, move(i, x = 0, y = 1.65) {
    position.set(x, y, api.speakerZForIndex(i));
    api.updateSpeakerPool();
  } };
}

test('music is 1.2 times the previous gain and gets louder approaching the driver horizontally or vertically', async () => {
  const { rigs, api, move } = await pool();
  const [first] = rigs;
  assert.equal(first.volume, .9 * 1.2);
  assert.equal(rigs.filter(r => r.volume).length, 1);
  assert.ok(Math.abs(api.speakerZForIndex(0) - 11 / 3) < 1e-10);
  assert.ok(api.SPEAKER_WALL_X + .35 < 5.29 - .16);
  move(0);
  const aisle = first.volume;
  move(0, 4);
  const standing = first.volume;
  move(0, 4, 1);
  assert.ok(1.08 < aisle && aisle < standing && standing < first.volume);
  const count = first.sound.filter.targets.length;
  api.updateSpeakerPool();
  assert.equal(first.sound.filter.targets.length, count, 'standing still does not reschedule gain changes');
});

test('moving near a speaker retargets its level without interrupting the output fade', async () => {
  const { rigs, context, move } = await pool();
  const [first, next] = rigs;
  assert.equal(first.sound.panner.panningModel, 'HRTF');
  for (let frame = 1; frame <= 120; frame++) {
    context.currentTime = 1 + frame / 120;
    move(0, frame / 30);
    const [level, time, smoothing] = first.sound.filter.targets.at(-1);
    assert.equal(level, first.volume);
    assert.equal(time, context.currentTime);
    assert.ok(smoothing > 0 && smoothing < .05);
  }
  assert.deepEqual(first.sound.events, [[1, 1.12]], 'only the initial fade-in runs while moving');
  assert.deepEqual(next.sound.events, []);
  move(1, -4);
  assert.deepEqual(first.sound.events.at(-1), [0, 2.12]);
  assert.deepEqual(next.sound.events, [[1, 2.12]]);
});

test('breaking a speaker cuts only its own music and damage follows the hall location across pool reuse', async () => {
  const { rigs, move } = await pool();
  const [first] = rigs;
  move(0, 4);
  first.speaker.visible = false;
  first.damage();
  assert.deepEqual(first.sound.events.at(-1), [0, 1.008]);
  move(0, 3);
  assert.ok(rigs.every(r => r.volume === 0));
  assert.ok(first.base.visible);
  move(1, -4);
  assert.ok(rigs[1].volume > 1.08 && rigs[1].group.position.x < 0);
  move(4, 4);
  assert.equal(first.index, 4);
  assert.ok(first.speaker.visible && first.volume > 0);
  first.base.visible = first.speaker.visible = false;
  first.damage();
  move(0);
  assert.ok(first.base.visible && !first.speaker.visible && first.volume === 0);
  move(4);
  assert.ok(!first.base.visible && !first.speaker.visible && !first.shade.visible && first.volume === 0);
});

test('the plinth and rock support visitors and rubble until removed, then the pool bed catches the pieces', async () => {
  const { createBasin, WATER_DEPTH } = await import('../js/museum-basin.js');
  const { createMuseumPhysics } = await import('../js/museum-physics.js');
  const base = { visible: true }, speaker = { visible: true };
  const position = { x: 4.74, y: 0, z: -500 };
  const speakers = [{ group: { position, visible: true }, base, speaker, boxes: [
    { root: base, y: .04, hy: .20, hx: .35, hz: .49 },
    { root: speaker, y: .58, hy: .34, hx: .26, hz: .36 },
  ] }];
  const basin = createBasin({ origin: 0, spacing: 7, chunks: [], enabled: () => true, speakers });
  const physics = createMuseumPhysics({ halfWidth: 5.5, speakers });
  for (const expected of [.92, .24, .006 - WATER_DEPTH]) {
    const hit = basin.constrain({ ...position }, { x: 0, y: -1, z: 0 }, expected, expected + .01, false);
    if (expected > 0) assert.ok(Math.abs(hit.floor - expected) < .0001);
    else assert.equal(hit.floor, -Infinity);
    const item = physics.add({ kind: 'speaker', mass: 1, position: { ...position, y: 1.4 },
      quaternion: { x: 0, y: 0, z: 0, w: 1 }, halfExtents: [.06, .06, .06] });
    for (let i = 0; i < 240; i++) physics.update(1 / 60, position.z);
    assert.ok(Math.abs(item.body.position.y - .06 - expected) < .003);
    physics.remove(item);
    if (speaker.visible) speaker.visible = false;
    else base.visible = false;
  }
  physics.dispose();
});
