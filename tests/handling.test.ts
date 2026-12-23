import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pad, steerTest } from './flat';
import { CARS, POLICE } from '../src/game/cars';

test('every car keeps its wheels down and can be steered at speed, also fully upgraded', async () => {
  const world = await pad();
  for (const spec of [...CARS, POLICE])
    for (const engine of [0, 3])
      for (const v of [15, 30, 50])
        for (const hold of [0.4, 3]) {
          const r = steerTest(world, spec, v, hold, engine);
          const where = `${spec.id} engine ${engine} at ${v} m/s for ${hold} s: ${JSON.stringify(r)}`;
          assert.ok(r.up > 0.95 && r.lifted < 20 && r.slip < 15, where);
          // (A bike turns no tighter than a lean of 46 degrees can balance: 35 degrees in 3 s at 50 m/s.)
          assert.ok(r.turn > (hold > 1 ? (spec.bike ? 25 : 30) : 2), where);
        }
});
