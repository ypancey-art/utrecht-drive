// City jobs, simulated with a car that drives the streets like a careful player.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gameWorld } from './world';
import { autopilot } from './autopilot';
import { RoadGraph } from '../src/game/roadGraph';
import { Car } from '../src/game/car';
import { CARS, upgradedStats } from '../src/game/cars';
import { Runaway } from '../src/game/runaway';
import { JOB_CARS, JOB_KINDS, JOB_SPOTS, CLINICS, Shift, cityPlaces, fireSite, namedPlace, routeLength, type JobKind } from '../src/game/jobs';
import { buildMissions, REACH_RADIUS } from '../src/game/missions';
import { nearestRoad } from '../src/game/mapData';
import { clean } from '../src/game/progress';

/** Always the same "random" numbers, so the test does not change from run to run. */
const seeded = (s = 7) => () => (s = (s * 16807) % 2147483647) / 2147483647;

async function setup() {
  const w = await gameWorld();
  const graph = new RoadGraph(w.map);
  return { ...w, graph, places: cityPlaces(w.map, graph), clinics: CLINICS.map((n) => namedPlace(w.map, n)) };
}

test('job places are on a street and can be driven to', async () => {
  const { map, graph, places, clinics } = await setup();
  assert.ok(places.length > 100, `${places.length} places`);
  const start = graph.nearest(...namedPlace(map, 'station').p);
  const rnd = seeded();
  const sites = Array.from({ length: 25 }, () => fireSite(map, graph, rnd));
  const all = [...places, ...clinics, ...JOB_KINDS.map((k) => namedPlace(map, JOB_SPOTS[k])), ...sites.map((s) => ({ name: s.name, p: s.road }))];
  for (const pl of all) {
    assert.ok(nearestRoad(map, pl.p[0], pl.p[1]).dist2 < 4, `${pl.name} is not on a street`);
    assert.ok(graph.route(start, graph.nearest(pl.p[0], pl.p[1])).length > 0, `${pl.name} cannot be reached`);
  }
  for (const s of sites) assert.ok(Math.hypot(s.fire[0] - s.road[0], s.fire[1] - s.road[1]) <= 18, 'fire too far from its street');
  const spots = JOB_KINDS.map((k) => namedPlace(map, JOB_SPOTS[k]).p);
  const home = namedPlace(map, 'station').p; // where you start: no pop-up right away
  for (const p of spots) assert.ok(Math.hypot(p[0] - home[0], p[1] - home[1]) > 40, 'job spot where you start');
  for (const p of spots)
    for (const m of buildMissions(map)) assert.ok(Math.hypot(p[0] - m.start[0], p[1] - m.start[1]) > REACH_RADIUS * 2, `job spot on top of mission ${m.def.id}`);
});

async function play(kind: JobKind, jobs: number) {
  Math.random = seeded(5);
  const { map, world, scenery, graph, places, clinics } = await setup();
  const rnd = seeded(11);
  const spec = CARS.find((c) => c.id === JOB_CARS[kind].id)!;
  const car = new Car(world, upgradedStats(spec, { engine: 1, tires: 1, armour: 0, paint: 0 }), spec.dims);
  const start = namedPlace(map, JOB_SPOTS[kind]).p;
  const road = nearestRoad(map, start[0], start[1]);
  car.place(road.x, road.z, road.dirX, road.dirZ);
  const shift = new Shift(kind, places, clinics, () => fireSite(map, graph, rnd), start, routeLength(graph), rnd);
  const onStreet = (x: number, z: number) => scenery.grid.edgeDistance(x, z) < 1.5;
  const run = kind === 'police' ? new Runaway(world, graph, start, onStreet) : null;
  const drive = autopilot(map, graph, car);
  let timeouts = 0, seconds = 0;
  for (let i = 0; i < 60 * 600 && shift.done < jobs && timeouts < 3; i++) {
    const dt = world.timestep;
    seconds += dt;
    const c = car.body.translation();
    if (run) {
      const r = run.car.body.translation();
      shift.target = [r.x, r.z];
    }
    const goal = shift.site ? shift.site.road : shift.target;
    const stopHere = shift.site && Math.hypot(c.x - goal[0], c.z - goal[1]) < 9;
    if (stopHere) car.update({ throttle: 0, steer: 0, handbrake: true }, dt);
    else drive(goal, dt, run ? 16 : 12);
    run?.step(dt, car);
    world.step();
    const v = car.body.linvel();
    const ev = shift.update(dt, { x: c.x, z: c.z, speed: car.speed, vx: v.x, vz: v.z, handbrake: !!stopHere });
    if (process.env.DBG && (ev || i % 600 === 0)) console.log(ev, i / 60, shift.stage, 'car', c.x.toFixed(0), c.y.toFixed(1), c.z.toFixed(0), 'v', car.speed.toFixed(1), '->', shift.place, shift.target.map(Math.round).join());
    if (ev === 'timeout') timeouts++;
    if (run?.catching(dt, car)) {
      assert.equal(shift.caught(), 'done');
      run.again([c.x, c.z]);
    }
  }
  car.dispose();
  run?.dispose();
  return { done: shift.done, earned: shift.earned, timeouts, seconds: Math.round(seconds), comfort: shift.comfort };
}

for (const kind of JOB_KINDS)
  test(`the ${kind} job can be done twice in a row`, async () => {
    const r = await play(kind, 2);
    console.log(kind, JSON.stringify(r));
    assert.equal(r.done, 2);
    assert.ok(r.earned >= 35, 'the second job pays a combo bonus');
  });

test('a runaway car stays on the road', async () => {
  Math.random = seeded(9);
  const { map, world, graph, scenery } = await setup();
  const start = namedPlace(map, 'Einsteindreef').p;
  const player = new Car(world, CARS[0].stats, CARS[0].dims);
  let off = 0, samples = 0, moved = 0;
  for (let k = 0; k < 3; k++) {
    player.place(start[0], start[1], 1, 0);
    const run = new Runaway(world, graph, start, (x, z) => scenery.grid.edgeDistance(x, z) < 1.5);
    let prev = run.car.body.translation();
    for (let i = 0; i < 60 * 45; i++) {
      // The player keeps a little way behind, out of reach.
      const r = run.car.body.translation();
      if (i % 120 === 0) player.body.setTranslation({ x: r.x + 30, y: 30, z: r.z }, true);
      run.step(world.timestep, player);
      world.step();
      if (i % 60 === 59) {
        const p = run.car.body.translation();
        samples++;
        moved += Math.min(20, Math.hypot(p.x - prev.x, p.z - prev.z));
        prev = p;
        if (scenery.grid.edgeDistance(p.x, p.z) > 1.5) off++;
        if (process.env.DBG && scenery.grid.edgeDistance(p.x, p.z) > 1.5) console.log('off', k, i / 60, p.x.toFixed(0), p.z.toFixed(0), scenery.grid.edgeDistance(p.x, p.z).toFixed(1), run.car.speed.toFixed(1), nearestRoad(map, p.x, p.z, (r) => r.drivable).road?.kind, Math.sqrt(nearestRoad(map, p.x, p.z, (r) => r.drivable).dist2).toFixed(1));
      }
    }
    run.dispose();
  }
  player.dispose();
  console.log(`runaway: ${off}/${samples} off the road, ${(moved / samples).toFixed(1)} m/s`);
  assert.ok(off / samples < 0.05, `${off} of ${samples} samples off the road`);
  assert.ok(moved / samples > 5, 'it should keep driving');
});

test('a missed job only costs the combo, and smooth driving pays the ambulance more', async () => {
  const { places, clinics } = await setup();
  const shift = new Shift('ambulance', places, clinics, () => null!, [0, 0], () => 300, seeded(3));
  const still = { x: 1e4, z: 1e4, speed: 0, vx: 0, vz: 0, handbrake: false };
  const at = () => ({ ...still, x: shift.target[0], z: shift.target[1] });
  assert.equal(shift.update(0.1, at()), 'pickup');
  assert.equal(shift.update(0.1, at()), 'done');
  const smooth = shift.last.coins;
  assert.equal(shift.update(0.1, at()), 'pickup');
  shift.update(0.2, { ...still, vx: 15 });
  shift.update(0.2, still); // slammed into something
  assert.ok(shift.comfort < 1);
  shift.update(0.1, at());
  assert.ok(shift.last.bonus < 15 && smooth > 0);
  const earned = shift.earned;
  assert.equal(shift.update(1000, still), 'timeout');
  assert.equal(shift.combo, 0);
  assert.equal(shift.earned, earned);
});

test('saved bests are repaired', () => {
  assert.deepEqual(clean({}).jobBest, [0, 0, 0, 0]);
  assert.deepEqual(clean({ jobBest: [3, 'x', -1] }).jobBest, [3, 0, 0, 0]);
});
