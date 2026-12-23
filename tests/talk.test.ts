// Talking and favours: people stand still while you talk and carry on after; every favour can be
// done and can be stopped. Bicycles stay upright, hop a ramp and get along cycle paths and bridges.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gameWorld } from './world';
import { pad } from './flat';
import { People } from '../src/game/people';
import { RoadGraph } from '../src/game/roadGraph';
import { FAVOURS, makeFavour, updateFavour, type Places } from '../src/game/favours';
import { Car } from '../src/game/car';
import { BICYCLE } from '../src/game/cars';
import { Cycling, CRUISE, SPRINT } from '../src/game/cycling';
import { CHAT, bag } from '../src/i18n/chat';

test('a held person stays, is never recycled, and walks on afterwards', async () => {
  const { map } = await gameWorld();
  const g = new RoadGraph(map, false, (r) => r.kind === 'footway');
  const visual = () => ({ sync() {}, dispose() {} });
  const people = new People(g, g, visual, 0);
  const [x, z] = g.pts[10];
  const p = people.placeAt('walker', x, z, 0);
  people.hold(p, [x + 2, z]);
  for (let i = 0; i < 300; i++) people.update(1 / 30, x + 1000, z, 0, 0); // you are far away
  assert.ok(people.list.includes(p) && p.x === x && p.z === z);
  people.update(1 / 30, x, z, 20, 0); // a car right on top of them
  assert.equal(p.down, 0);
  people.release(p);
  for (let i = 0; i < 90; i++) people.update(1 / 30, x, z, 0, 0);
  assert.ok(Math.hypot(p.x - x, p.z - z) > 1, 'walks on');
});

test('every favour can be done, and none needs anything once dropped', () => {
  const places: Places = { spot: () => [30, 0], street: () => ({ name: 'Teststraat', p: [200, 0] }) };
  for (const kind of FAVOURS) {
    const f = makeFavour(kind, [0, 0], places)!;
    if (kind === 'riddle' || kind === 'sum') continue;
    assert.equal(updateFavour(f, 0, 100, true), null);
    if (kind === 'ride') assert.equal(updateFavour(f, 200, 0, false), null, 'on foot is not a ride');
    let news = updateFavour(f, f.target[0], f.target[1], true);
    if (news === 'fetched') news = updateFavour(f, 0, 0, false);
    assert.equal(news, 'done', kind);
  }
  assert.equal(makeFavour('cat', [0, 0], { spot: () => null, street: () => null }), null);
});

test('plenty of lines and jokes in both languages, without quick repeats', () => {
  for (const lang of ['nl', 'en'] as const) assert.ok(CHAT.LINES[lang].length + CHAT.JOKES[lang].length >= 20);
  assert.equal(CHAT.LINES.nl.length, CHAT.LINES.en.length);
  const next = bag(8), seen = Array.from({ length: 80 }, next);
  for (let i = 0; i < 80; i += 8) assert.equal(new Set(seen.slice(i, i + 8)).size, 8);
  for (let i = 1; i < 80; i++) assert.notEqual(seen[i], seen[i - 1]);
});

test('a bicycle stays upright flat out with full steering, at about 20 km/h or sprinting', async () => {
  const world = await pad();
  for (const sprint of [false, true]) {
    const car = new Car(world, BICYCLE.stats, BICYCLE.dims!), cycling = new Cycling();
    car.place(0, 0, 1, 0);
    let up = 1, top = 0, bells = 0;
    for (let i = 0; i < 900; i++) {
      const steer = i < 300 ? 0 : Math.floor(i / 90) % 2 ? 1 : -1;
      car.update(cycling.step(car, { throttle: 1, steer, handbrake: i > 800 }, sprint, 1 / 60, () => bells++), world.timestep);
      world.step();
      const q = car.body.rotation();
      up = Math.min(up, 1 - 2 * (q.x * q.x + q.z * q.z));
      if (i < 230) top = Math.max(top, car.speed); // (keeping the pedals down turns into a sprint)
    }
    assert.ok(up > 0.85, `tipped to ${up}`);
    assert.ok(Math.abs(top - (sprint ? SPRINT : CRUISE)) < 0.6, `top ${top}`);
    assert.equal(bells, 1);
    car.dispose();
  }
});

test('a bicycle rides cycle paths and over bridges', async () => {
  const { map, world, water } = await gameWorld();
  const length = (pts: [number, number][]) => pts.slice(1).reduce((a, p, i) => a + Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]), 0);
  const paths = map.roads.filter((r) => r.kind === 'cycleway' && !r.tunnel && r.pts.every(([x, z]) => Math.abs(x) < 650 && Math.abs(z) < 650)).sort((a, b) => length(b.pts) - length(a.pts));
  const car = new Car(world, BICYCLE.stats, BICYCLE.dims!);
  let ridden = 0, bridges = 0;
  for (const road of [...paths.filter((r) => r.bridge && length(r.pts) > 8).slice(0, 4), ...paths.filter((r) => !r.bridge).slice(0, 4)]) {
    const pts = road.pts.slice(0, Math.max(2, road.pts.findIndex((_, i) => length(road.pts.slice(0, i + 1)) > 150) + 1 || road.pts.length));
    car.place(pts[0][0], pts[0][1], pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]);
    let k = 1, up = 1;
    for (let i = 0; i < 60 * 90 && k < pts.length; i++) {
      const p = car.body.translation(), q = car.body.rotation();
      const fx = 1 - 2 * (q.y * q.y + q.z * q.z), fz = 2 * (q.x * q.z - q.w * q.y);
      const dx = pts[k][0] - p.x, dz = pts[k][1] - p.z;
      if (Math.hypot(dx, dz) < 2.5) k++;
      const turn = Math.atan2(fx * dz - fz * dx, fx * dx + fz * dz);
      car.limit = { speed: Math.abs(turn) > 0.5 ? 2.5 : CRUISE, pull: 6 };
      car.update({ throttle: 1, steer: Math.max(-1, Math.min(1, turn * 2)), handbrake: false }, world.timestep);
      world.step();
      up = Math.min(up, 1 - 2 * (q.x * q.x + q.z * q.z));
    }
    assert.ok(up > 0.7, `tipped on a ${road.bridge ? 'bridge' : 'path'}`);
    if (k >= pts.length) road.bridge ? bridges++ : ridden++;
    const p = car.body.translation();
    assert.ok(!water.contains(p.x, p.z) || road.bridge || k >= pts.length, 'ended in the water');
  }
  assert.ok(ridden >= 3 && bridges >= 2, `rode ${ridden} paths and ${bridges} bridges`);
  car.dispose();
});

test('a small ramp gives a bicycle a little hop', async () => {
  const world = await pad();
  const { default: RAPIER } = await import('@dimforge/rapier3d-compat');
  world.createCollider(RAPIER.ColliderDesc.cuboid(2.5, 0.1, 2).setTranslation(20, 0.3, 0).setRotation({ x: 0, y: 0, z: Math.sin(0.1), w: Math.cos(0.1) }));
  const car = new Car(world, BICYCLE.stats, BICYCLE.dims!), cycling = new Cycling();
  car.place(0, 0, 1, 0);
  let high = 0, up = 1;
  for (let i = 0; i < 480; i++) {
    car.update(cycling.step(car, { throttle: 1, steer: 0, handbrake: false }, true, 1 / 60, () => {}), world.timestep);
    world.step();
    const p = car.body.translation(), q = car.body.rotation();
    if (p.x > 22) (high = Math.max(high, p.y)), (up = Math.min(up, 1 - 2 * (q.x * q.x + q.z * q.z)));
  }
  assert.ok(car.body.translation().x > 35 && high > 1.1 && up > 0.8, `hop ${high}, up ${up}`);
});
