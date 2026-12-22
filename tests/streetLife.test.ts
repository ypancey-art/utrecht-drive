// Stunt spots, smashable things and city events.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gameWorld, seedRandom } from './world';
import { RoadGraph } from '../src/game/roadGraph';
import { SPOTS, SPOT_COINS, findSpot } from '../src/game/spots';
import { MAX_FLYING, Smash, ballPlace, makeGroup, smashPlaces } from '../src/game/smash';
import { CityEvents, EVENT_KINDS } from '../src/game/events';

test('fifteen stunt spots, each at a free ramp, rewarded once', async () => {
  const { map } = await gameWorld();
  assert.equal(SPOTS.length, 15);
  assert.equal(new Set(SPOTS.map((s) => s.id)).size, 15);
  for (const s of SPOTS) assert.ok(map.ramps!.some((r) => !r.build && Math.hypot(r.x - s.x, r.z - s.z) < 0.1), `${s.id} has no ramp`);
  const p = { coins: 0, spots: [] as string[] };
  assert.equal(findSpot(p, SPOTS[0].x, SPOTS[0].z, 0.2, 1), null, 'not without a jump');
  assert.equal(findSpot(p, SPOTS[0].x, SPOTS[0].z, 1, 0), null, 'not on your side');
  assert.equal(findSpot(p, SPOTS[0].x + 3, SPOTS[0].z, 1, 1)?.id, SPOTS[0].id);
  assert.equal(findSpot(p, SPOTS[0].x, SPOTS[0].z, 1, 1), null);
  assert.deepEqual([p.coins, p.spots.length], [SPOT_COINS, 1]);
});

test('things to smash lie off the road and clear of ramps', async () => {
  const { map, scenery, water } = await gameWorld();
  const places = smashPlaces(map, scenery.grid, (x, z) => water.contains(x, z));
  assert.ok(places.length >= 15, `${places.length} places`);
  for (const [x, z] of places) {
    assert.ok(scenery.grid.edgeDistance(x, z) >= 2);
    assert.ok(map.ramps!.every((r) => Math.hypot(r.x - x, r.z - z) >= 45));
  }
  assert.ok(ballPlace(map));
});

test('smashing: a limited number fly, and it all comes back out of sight', () => {
  const smash = new Smash(Array.from({ length: 12 }, (_, i) => [i * 3, 0] as [number, number]), () => false);
  let most = 0;
  for (let x = -5; x < 40; x += 0.25) {
    smash.update(1 / 60, x, 0, 15, 0);
    most = Math.max(most, smash.flying);
  }
  assert.ok(most > 10 && most <= MAX_FLYING, `${most} flying`);
  const first = smash.groups[1];
  assert.ok(first.broken);
  for (let i = 0; i < 60 * 40; i++) smash.update(1 / 60, 40, 0, 0, 0);
  assert.ok(first.broken, 'not while you are near');
  smash.update(1 / 60, 900, 900, 0, 0);
  assert.ok(!first.broken);
  assert.deepEqual(first.pieces.map((p) => [p.x, p.y, p.z]), makeGroup(first.kind, first.x, first.z).pieces.map((p) => [p.x, p.y, p.z]));
});

test('city events: each kind can be done, and ignoring one costs nothing', async () => {
  seedRandom(3);
  const { map } = await gameWorld();
  const events = new CityEvents(map, new RoadGraph(map));
  assert.equal(EVENT_KINDS.length, 4);
  for (const kind of EVENT_KINDS) {
    const e = events.start(kind, 300, 100);
    let result = null;
    for (let i = 0; i < 60 * 30 && result !== 'done'; i++) {
      // Ducks: wait nearby. Others: go there.
      const [x, z] = kind === 'ducks' ? [e.x + 12, e.z] : [e.x, e.z];
      result = events.update(1 / 60, true, x, z, 0);
    }
    assert.equal(result, 'done', kind);
    events.start(kind, 300, 100);
    let gone = null;
    for (let i = 0; i < 400 && !gone; i++) gone = events.update(1, true, -900, -900, 0);
    assert.equal(gone, 'gone', `${kind} ignored`);
  }
  events.start('party', 0, 0);
  assert.equal(events.update(0.1, false, 900, 900, 0), 'gone', 'makes way for jobs and races');
});
