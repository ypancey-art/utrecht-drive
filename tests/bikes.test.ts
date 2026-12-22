import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gameWorld, driveRamp, driveLoop } from './world';
import { pad, steerTest } from './flat';
import { CARS } from '../src/game/cars';
import { clean } from '../src/game/progress';

const bikes = CARS.filter((c) => c.bike);

test('bikes stay upright through hard steering at full speed', async () => {
  const world = await pad();
  for (const b of bikes)
    for (const engine of [0, 3])
      for (const v of [10, b.stats.maxSpeed, 50]) {
        const r = steerTest(world, b, v, 4, engine);
        assert.ok(r.up > 0.95 && r.lifted < 20 && r.turn > 30, `${b.id} at ${v}: ${JSON.stringify(r)}`);
      }
});

test('bikes manage the free loops and ramps (all but the scooter on one roof jump)', async () => {
  const w = await gameWorld();
  const failed: string[] = [];
  for (const b of bikes)
    for (const r of w.map.ramps!.filter((r) => !r.build)) {
      const err = driveRamp(w, r, b.id);
      if (err) failed.push(`${b.id} ${r.kind} ${Math.round(r.x)},${Math.round(r.z)}`);
    }
  for (const b of bikes)
    for (const l of w.map.loops!.filter((l) => !l.build)) {
      const err = driveLoop(w, l, b.id);
      if (err) failed.push(`${b.id} loop ${l.x},${l.z}: ${err}`);
    }
  assert.deepEqual(failed, ['scooter kick -640,-176']);
});

test('saves with and without bikes load', () => {
  assert.deepEqual(clean({ owned: ['compact', 'hatch'], carId: 'hatch' }).owned, ['compact', 'hatch']);
  assert.equal(clean({ owned: ['scooter', 'motorbike'], carId: 'motorbike' }).carId, 'motorbike');
});
