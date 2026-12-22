// Street races: the routes are on real streets, the opponents stay on them, they can be beaten
// and they don't run the player over.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gameWorld } from './world';
import { RoadGraph } from '../src/game/roadGraph';
import { ROUTES, StreetRace, along, buildRoute, finishStreetRace } from '../src/game/streetRace';
import { Car } from '../src/game/car';
import { CARS } from '../src/game/cars';
import { follow } from '../src/game/runaway';

test('four routes on the street, with no turning back', async () => {
  const { map, scenery } = await gameWorld();
  const graph = new RoadGraph(map);
  assert.ok(ROUTES.length >= 4);
  ROUTES.forEach((r) => {
    const path = buildRoute(graph, r);
    assert.ok(path.length > 700 && path.length < 3000, `${r.id} is ${Math.round(path.length)} m`);
    let off = 0, n = 0;
    for (let s = 0; s < path.length; s += 4)
      for (const side of [-1.6, 0, 1.6]) {
        const p = along(path, s, side);
        n++;
        if (scenery.grid.edgeDistance(p.x, p.z) > 1) off++;
      }
    assert.ok(off / n < 0.01, `${r.id}: ${off} of ${n} off the road`);
    for (let s = 20; s < path.length - 20; s += 4) {
      const a = along(path, s - 8), b = along(path, s + 8);
      assert.ok(a.dx * b.dx + a.dz * b.dz > -0.8, `${r.id} turns back at ${s} m`);
    }
  });
});

test('the Compact can win the easiest race', async () => {
  const { map, world } = await gameWorld();
  const path = buildRoute(new RoadGraph(map), ROUTES[0]);
  const race = new StreetRace(0, path);
  const car = new Car(world, CARS[0].stats, CARS[0].dims);
  const s = race.start;
  car.place(s.x, s.z, s.dx, s.dz);
  const rest = path.pts.slice(1);
  for (let i = 0; i < 60 * 200 && !race.place; i++) {
    car.update(follow(car, rest, 17, 6), world.timestep);
    world.step();
    const p = car.body.translation();
    race.step(world.timestep, p.x, p.z);
  }
  assert.equal(race.place, 1, `finished ${race.place || 'never'}, at ${Math.round(race.s)} of ${Math.round(path.length)} m`);
  car.dispose();
});

test('opponents go round a parked player, and a player who waits comes last', async () => {
  const { map } = await gameWorld();
  const race = new StreetRace(0, buildRoute(new RoadGraph(map), ROUTES[0]));
  const stop = along(race.path, 120, 1.4);
  race.s = 120;
  let closest = Infinity;
  for (let i = 0; i < 60 * 300; i++) {
    race.step(1 / 60, stop.x, stop.z);
    for (const r of race.racers) closest = Math.min(closest, Math.hypot(r.x - stop.x, r.z - stop.z));
  }
  assert.ok(closest > 1.9, `an opponent came within ${closest.toFixed(1)} m`);
  assert.ok(race.racers.every((r) => r.place), 'all opponents finish');
  assert.equal(race.position, 4);
});

test('coins and the best place are saved; last place costs nothing', () => {
  const progress = { coins: 5, raceBest: [0, 0, 0, 0] };
  assert.equal(finishStreetRace(progress, 0, 4), 0);
  assert.deepEqual([progress.coins, progress.raceBest[0]], [5, 4]);
  finishStreetRace(progress, 0, 1);
  finishStreetRace(progress, 0, 3);
  assert.equal(progress.raceBest[0], 1);
});
