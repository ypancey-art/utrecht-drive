// Silly getaways: won at the hideout or by shaking the police off, lost when caught.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gameWorld } from './world';
import { autopilot } from './autopilot';
import { RoadGraph } from '../src/game/roadGraph';
import { Police, FLED } from "../src/game/police";
import { Car } from '../src/game/car';
import { CARS, POLICE } from '../src/game/cars';
import { nearestRoad } from '../src/game/mapData';
import { namedPlace } from '../src/game/jobs';
import { Getaway, LOOT, LOOT_SPOTS, HIDEOUTS, randomHideout } from '../src/game/getaways';
import { buildMissions } from '../src/game/missions';

async function setup() {
  let s = 5; // the same police spawns every run
  Math.random = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const w = await gameWorld();
  const graph = new RoadGraph(w.map);
  const police = new Police(w.world, graph, POLICE, () => ({ sync() {}, dispose() {} }));
  const car = new Car(w.world, CARS[0].stats, CARS[0].dims);
  return { ...w, graph, police, car };
}

test('loot spots and hideouts are on streets you can reach, clear of mission starts', async () => {
  const { map, graph, car } = await setup();
  const from = graph.nearest(...namedPlace(map, 'station').p);
  for (const name of [...LOOT_SPOTS, ...HIDEOUTS]) {
    const { p } = namedPlace(map, name);
    assert.ok(nearestRoad(map, p[0], p[1]).dist2 < 4, `${name} is not on a street`);
    assert.ok(graph.route(from, graph.nearest(p[0], p[1])).length > 1, `${name} cannot be reached`);
    for (const m of buildMissions(map)) assert.ok(Math.hypot(p[0] - m.start[0], p[1] - m.start[1]) > 20, `${name} is on top of mission ${m.def.id}`);
  }
  for (const name of LOOT_SPOTS) assert.ok(Math.hypot(...(randomHideout(map, namedPlace(map, name).p).p.map((v, i) => v - namedPlace(map, name).p[i]) as [number, number])) > 150);
  car.dispose();
});

test('a getaway is won by reaching the hideout', async () => {
  const { map, world, graph, police, car } = await setup();
  const at = namedPlace(map, 'Taagdreef').p;
  const road = nearestRoad(map, at[0], at[1]);
  car.place(road.x, road.z, road.dirX, road.dirZ);
  const run = new Getaway(LOOT[3], randomHideout(map, at, () => 0), at, police);
  assert.equal(police.stars, 3);
  const drive = autopilot(map, graph, car);
  let end: string | null = null;
  for (let i = 0; i < 60 * 300 && !end; i++) {
    drive(run.hideout.p, world.timestep, 30);
    world.step();
    const p = car.body.translation();
    end = run.update(null, p.x, p.z);
  }
  assert.equal(end, 'won');
  assert.equal(police.stars, 0);
  car.dispose();
});

test('a getaway is lost when caught, and won when the police lose sight', async () => {
  const { map, world, police, car } = await setup();
  const at = namedPlace(map, 'Tiberdreef').p;
  const road = nearestRoad(map, at[0], at[1]);
  car.place(road.x, road.z, road.dirX, road.dirZ);
  // Standing still: the police drive up and catch you.
  const run = new Getaway(LOOT[0], namedPlace(map, 'Gageldijk'), at, police);
  assert.equal(police.stars, 1);
  let end: string | null = null;
  for (let i = 0; i < 60 * 120 && !end; i++) {
    police.step(world.timestep, car);
    car.update({ throttle: 0, steer: 0, handbrake: true }, world.timestep);
    world.step();
    const p = car.body.translation();
    end = run.update(police.update(world.timestep, car), p.x, p.z);
  }
  assert.equal(end, 'lost');
  assert.equal(police.stars, 0);
  assert.equal(police.units.length, 0);
  const again = new Getaway(LOOT[2], namedPlace(map, 'Gageldijk'), at, police);
  assert.equal(again.update('escaped', at[0] + 30, at[1]), null, 'waiting at the start is not escaping');
  assert.equal(again.update('escaped', at[0] + 200, at[1]), 'won');
  assert.equal(police.heat, 0, 'a getaway does not make later chases harder');
  car.dispose();
});

test('a menu chase: standing still never counts as escaping', async () => {
  const { world, map } = await gameWorld();
  const car = new Car(world, CARS[0].stats, CARS[0].dims);
  car.place(300, 100, 1, 0);
  const police = new Police(world, new RoadGraph(map), POLICE, () => ({ sync() {}, dispose() {} }));
  police.startChase();
  police.update(0.1, car);
  police.units.forEach((u) => u.car.place(-900, 800, 1, 0)); // out of sight
  for (let i = 0; i < 150; i++) assert.notEqual(police.update(0.1, car), 'escaped');
  car.place(300 + FLED + 20, 100, 1, 0);
  police.units.forEach((u) => u.car.place(-900, 800, 1, 0));
  assert.equal(police.update(0.1, car), 'escaped');
  police.clear();
  car.dispose();
});
