import { walkTo } from './walk';
import { RoadGraph } from '../src/game/roadGraph';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gameWorld, driveRamp } from './world';
import { EGGS, ANIMALS, HATCH_METRES, addMetres, collect, hatching, touches } from '../src/game/eggs';
import { clean } from '../src/game/progress';
import { pointInPolygon } from '../src/game/scenery';
import { nearestRoad } from '../src/game/mapData';
import { CARS } from '../src/game/cars';

test('40 eggs: 22 easy, 14 medium, 4 rare, none in water or inside a building', async () => {
  const { map, water } = await gameWorld();
  assert.equal(EGGS.length, 40);
  assert.deepEqual(['easy', 'medium', 'rare'].map((r) => EGGS.filter((e) => e.rarity === r).length), [22, 14, 4]);
  for (const e of EGGS) {
    const where = `egg ${e.x},${e.z}`;
    if (e.y < 2) assert.ok(!water.contains(e.x, e.z), `${where} in water`);
    // (Rare ones are above a building.)
    for (const b of map.buildings) if (pointInPolygon(e.x, e.z, b.pts)) assert.ok(e.rarity === 'rare' && e.y > 3, `${where} inside a building`);
  }
});

test('easy and medium eggs: a clear straight drive from a street', async () => {
  const { RAPIER, map, world } = await gameWorld();
  for (const e of EGGS.filter((e) => e.rarity !== 'rare' && !e.foot)) {
    const r = nearestRoad(map, e.x, e.z, (r) => r.drivable && !r.tunnel && !r.bridge);
    const l = Math.hypot(e.x - r.x, e.z - r.z);
    if (l < 1) continue;
    const dir = { x: (e.x - r.x) / l, y: 0, z: (e.z - r.z) / l };
    assert.ok(!world.castRay(new RAPIER.Ray({ x: r.x, y: 0.6, z: r.z }, dir), l, true), `egg ${e.x},${e.z} is blocked`);
  }
});

test('rare eggs: a free ramp takes the car through them, and the ground does not', async () => {
  const w = await gameWorld();
  for (const e of EGGS.filter((e) => e.rarity === 'rare')) {
    assert.ok(!touches(e, { x: e.x, y: 1.2, z: e.z }), 'can be picked up from the ground');
    const ramp = w.map.ramps!.filter((r) => !r.build).sort((a, b) => Math.hypot(a.x - e.x, a.z - e.z) - Math.hypot(b.x - e.x, b.z - e.z))[0];
    for (const car of CARS) {
      let hit = false;
      driveRamp(w, ramp, car.id, (p) => (hit ||= touches(e, p)));
      assert.ok(hit, `${car.id} misses the egg at ${e.x},${e.z}`);
    }
  }
});

test('driving hatches the eggs in order, and all 12 animals can be had', () => {
  for (const rand of [() => 0, () => 0.999, Math.random]) {
    const p = clean(null);
    assert.equal(addMetres(p, 5000), null); // no egg yet
    for (const e of EGGS) assert.equal(collect(p, e, true), e);
    assert.equal(collect(p, EGGS[0], true), null); // only once
    for (const e of EGGS) {
      assert.equal(hatching(p), e);
      assert.equal(addMetres(p, HATCH_METRES[e.rarity] - 1, rand), null);
      assert.ok(addMetres(p, 1, rand));
    }
    assert.equal(Object.keys(p.animals).length, ANIMALS.length);
  }
});

test('old saves still load; damaged egg values are repaired', () => {
  const old = clean({ coins: 7, carId: 'compact' });
  assert.equal(old.coins, 7);
  assert.deepEqual([old.eggsFound, old.eggsHatched, old.hatchMetres, old.animals, old.rider], [[], 0, 0, {}, null]);
  const bad = clean({ eggsFound: [1, 1, 99, -1, 'x', 2.5, 3], eggsHatched: 50, hatchMetres: 'far', animals: { duck: 1, dragon: 4, cat: -2 }, rider: 'dragon' });
  assert.deepEqual([bad.eggsFound, bad.eggsHatched, bad.hatchMetres, bad.animals, bad.rider], [[1, 3], 1, 0, { duck: 1 }, null]);
});

test('the walkers\' eggs: a car cannot take them, and the real walker reaches every one', async () => {
  const w = await gameWorld();
  const g = new RoadGraph(w.map, false, (r) => !r.tunnel && ['footway', 'pedestrian', 'path'].includes(r.kind));
  const foot = EGGS.filter((e) => e.foot);
  assert.equal(foot.length, 10);
  for (const e of foot) {
    assert.notEqual(collect(clean({}), e), e);
    assert.ok(walkTo(w, g, e.x, e.z), `cannot walk to ${e.x}, ${e.z}`);
  }
});
