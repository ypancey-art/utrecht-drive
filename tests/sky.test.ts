import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gameWorld } from './world';
import { Car } from '../src/game/car';
import { CARS } from '../src/game/cars';
import { addTrackPhysics } from '../src/game/mapPhysics';
import { skyTrack, Race, skyUnlocked, finishRace, medal } from '../src/game/skyTracks';
import { clean } from '../src/game/progress';

/** Drives like a player: gas down, steering at a point a little way ahead. */
function drive(w: Awaited<ReturnType<typeof gameWorld>>, n: number, carId: string) {
  const spec = CARS.find((c) => c.id === carId)!;
  const car = new Car(w.world, spec.stats, spec.dims), race = new Race(skyTrack(n));
  race.toCheckpoint(car);
  const line = race.sky.line, fallsAt: string[] = [];
  for (let s = 0; s < 60 * 200 && !race.done; s++) {
    const p = car.body.translation(), q = car.body.rotation(), v = car.body.linvel();
    let k = race.i, d = 0;
    const ahead = Math.max(9, Math.hypot(v.x, v.z) * 0.35);
    while (k < line.length - 1 && d < ahead) (d += Math.hypot(line[k + 1][0] - line[k][0], line[k + 1][2] - line[k][2])), k++;
    const fx = 1 - 2 * (q.y * q.y + q.z * q.z), fz = 2 * (q.x * q.z - q.w * q.y), up = 1 - 2 * (q.x * q.x + q.z * q.z);
    const ang = Math.atan2(fx * (line[k][2] - p.z) - fz * (line[k][0] - p.x), fx * (line[k][0] - p.x) + fz * (line[k][2] - p.z));
    car.update({ throttle: 1, steer: race.inLoop || up < 0.7 ? 0 : Math.max(-1, Math.min(1, ang * 2)), handbrake: false }, w.world.timestep);
    w.world.step();
    const at = `point ${race.i}/${line.length} (${p.x.toFixed(0)},${p.y.toFixed(0)},${p.z.toFixed(0)})`;
    if (process.env.SKY && s % 10 === 0 && Math.abs(race.i - Number(process.env.SKY)) < 45) console.log(at, 'v', Math.hypot(v.x, v.z).toFixed(0), 'up', up.toFixed(1), 'line y', line[race.i][1].toFixed(0));
    if (race.step(car, w.world.timestep)) fallsAt.push(at);
    if (fallsAt.length > 3) break;
  }
  car.dispose();
  return { done: race.done, time: Math.round(race.time), falls: fallsAt };
}

test('every sky track can be finished by the compact, hypercar and both bikes', async () => {
  const w = await gameWorld();
  const failed: string[] = [];
  for (const n of [0, 1, 2]) {
    const { line, track } = skyTrack(n);
    assert.ok(line.every(([x, y, z]) => Math.abs(x) < 720 && Math.abs(z) < 720 && y > 64), `${track.id} leaves the sky`);
    addTrackPhysics(w.world, [track]);
    w.world.step();
    for (const id of ['compact', 'hyper', 'scooter', 'motorbike']) {
      const r = drive(w, n, id);
      console.log(`sky${n + 1} ${id}: ${r.done ? r.time + ' s' : 'DID NOT FINISH'}, falls ${r.falls.length} ${r.falls[0] ?? ''}`);
      if (!r.done || r.falls.length) failed.push(`sky${n + 1} ${id}`);
    }
  }
  assert.deepEqual(failed, []);
});

test('falling off puts you back at the last checkpoint within two seconds', async () => {
  const w = await gameWorld();
  const car = new Car(w.world, CARS[0].stats, CARS[0].dims), race = new Race(skyTrack(0));
  race.toCheckpoint(car);
  const c = race.sky.checkpoints[0];
  car.place(c.x + 40, c.z + 40, 1, 0, c.y - 3);
  let steps = 0;
  while (!race.step(car, w.world.timestep) && steps++ < 120) w.world.step();
  assert.ok(steps < 120);
  assert.ok(Math.hypot(car.body.translation().x - c.x, car.body.translation().z - c.z) < 1);
  car.dispose();
});

test('unlocking, coins for medals, and old saves', () => {
  const p = clean({});
  assert.deepEqual(p.skyBest, [0, 0, 0]);
  assert.deepEqual(clean({ skyBest: [12.5, -3, 'x', 9] }).skyBest, [12.5, 0, 0]);
  p.eggsFound = [0, 1, 2, 3, 4, 5];
  p.animals = { duck: 1, cat: 1 };
  assert.ok(!skyUnlocked(p, 0));
  p.animals.frog = 1;
  assert.ok(skyUnlocked(p, 0) && !skyUnlocked(p, 1));
  assert.equal(medal(0, 0), 0);
  assert.equal(finishRace(p, 0, 70), 50); // first finish + bronze
  assert.equal(finishRace(p, 0, 75), 0);
  assert.equal(finishRace(p, 0, 45), 40); // silver and gold
});
