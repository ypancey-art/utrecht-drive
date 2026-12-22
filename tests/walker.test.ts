// On foot: walls stop you, you can cross bridges, water puts you back, cars are dodged, and
// parked cars stand beside the road.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gameWorld } from './world';
import { Walker, EYE, type WalkInput } from '../src/game/walker';
import { parkingBays } from '../src/game/parked';
import { pointInPolygon } from '../src/game/scenery';
import { Car } from '../src/game/car';
import { CARS } from '../src/game/cars';
import type { Pt } from '../src/game/mapData';

const GO: WalkInput = { move: 1, turn: 0, run: true, jump: false };

async function setup() {
  const w = await gameWorld();
  const onStreet = (x: number, z: number) => w.scenery.grid.edgeDistance(x, z) <= 0.3;
  const make = (x: number, z: number, heading: number, y = 0) => new Walker(w.world, x, y, z, heading, w.water, onStreet);
  const walk = (p: Walker, seconds: number, input = GO) => {
    let splashes = 0;
    for (let i = 0; i < seconds * 60; i++) {
      if (p.step(1 / 60, input)) splashes++;
      w.world.step();
    }
    return splashes;
  };
  return { ...w, onStreet, make, walk };
}

test('walking and running on flat ground, and jumping', async () => {
  const { make, walk } = await setup();
  // on the street near the station
  const p = make(300, 100, 0);
  const from = [p.x, p.z];
  walk(p, 2);
  assert.ok(Math.hypot(p.x - from[0], p.z - from[1]) > 5 && Math.abs(p.y - EYE) < 0.3, `moved to ${p.x}, ${p.y}`);
  walk(p, 0.3, { ...GO, jump: true });
  assert.ok(p.y > EYE + 0.4, `jumped to ${p.y}`);
  walk(p, 1, { ...GO, move: 0 });
  assert.ok(!p.airborne);
  p.dispose();
});

test('a building stops you, and you can turn and walk away', async () => {
  const { map, make, walk, scenery, world } = await setup();
  let tried = 0;
  for (const b of map.buildings) {
    const [[ax, az], [bx, bz]] = b.pts;
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 10) continue;
    let nx = -(bz - az) / len, nz = (bx - ax) / len;
    const mx = (ax + bx) / 2, mz = (az + bz) / 2;
    if (pointInPolygon(mx + nx, mz + nz, b.pts)) (nx = -nx), (nz = -nz);
    const sx = mx + nx * 3, sz = mz + nz * 3;
    if (scenery.grid.edgeDistance(sx, sz) < 1 || !Walker.fits(world, sx, 0, sz)) continue;
    const p = make(sx, sz, Math.atan2(-nz, -nx));
    walk(p, 2);
    assert.ok(!pointInPolygon(p.x, p.z, b.pts), 'walked into a house');
    const at = [p.x, p.z];
    p.heading += Math.PI;
    walk(p, 0.5);
    assert.ok(Math.hypot(p.x - at[0], p.z - at[1]) > 1.5, 'stuck against the wall');
    p.dispose();
    if (++tried >= 8) break;
  }
  assert.equal(tried, 8);
});

test('over a bridge stays dry; into the water splashes back to land', async () => {
  const { map, water, make, walk, onStreet, decks } = await setup();
  assert.ok(decks.length);
  // A road bridge over water: walk along it.
  const bridge = map.roads.find((r) => r.bridge && r.drivable && r.pts.some(([x, z]) => water.contains(x, z) || onStreet(x, z)));
  assert.ok(bridge);
  const [ax, az] = bridge.pts[0], [bx, bz] = bridge.pts[1];
  const p = make(ax, az, Math.atan2(bz - az, bx - ax), 1);
  assert.equal(walk(p, Math.hypot(bx - ax, bz - az) / 7), 0, 'splashed on the bridge');
  p.dispose();
  // Straight into a wide piece of water from the bank.
  for (const poly of map.water as unknown as { pts: Pt[] }[]) {
    const pts = poly.pts ?? (poly as unknown as Pt[]);
    const [cx, cz] = [pts.reduce((s, q) => s + q[0], 0) / pts.length, pts.reduce((s, q) => s + q[1], 0) / pts.length];
    if (!water.contains(cx, cz) || onStreet(cx, cz)) continue;
    let d = 0;
    while (water.contains(cx + d, cz) && d < 80) d++;
    if (d >= 80 || water.contains(cx + d + 2, cz)) continue;
    const q = make(cx + d + 2.5, cz, Math.PI);
    walk(q, 0.1, { ...GO, move: 0 });
    let splashes = 0;
    for (let i = 0; i < 120 && !splashes; i++) splashes += walk(q, 1 / 60);
    if (!splashes) {
      q.dispose();
      continue;
    }
    assert.ok(!water.contains(q.x, q.z), 'put back in the water');
    q.dispose();
    return;
  }
  assert.fail('no water to fall into');
});

test('a car coming at you: you hop aside, and the car is not pushed', async () => {
  const { make, walk, world } = await setup();
  const car = new Car(world, CARS[0].stats, CARS[0].dims);
  car.place(300, 100, 1, 0);
  for (let i = 0; i < 30; i++) (car.update({ throttle: 0, steer: 0, handbrake: true }, world.timestep), world.step());
  const at = car.body.translation();
  const p = make(at.x + 6, at.z, 0);
  assert.ok(p.dodge([{ x: at.x, z: at.z, vx: 10, vz: 0 }]));
  walk(p, 0.5, { ...GO, move: 0 });
  assert.ok(Math.abs(p.z - at.z) > 1.5, `only ${Math.abs(p.z - at.z)} m aside`);
  assert.ok(Math.hypot(car.body.translation().x - at.x, car.body.translation().z - at.z) < 0.2);
  p.dispose();
  car.dispose();
});

test('parking bays lie beside the road, outside houses and water', async () => {
  const { map, scenery, water } = await setup();
  const bays = parkingBays(map, scenery.grid, (x, z) => water.contains(x, z));
  assert.ok(bays.length > 100, `${bays.length} bays`);
  for (const b of bays.filter((_, i) => i % 7 === 0)) {
    assert.ok(scenery.grid.edgeDistance(b.x, b.z) > 0.7 && !water.contains(b.x, b.z));
    assert.ok(!map.buildings.some((h) => pointInPolygon(b.x, b.z, h.pts)));
  }
});

test('a dynamic car drives through where the walker sensor stands', async () => {
  const { make, world } = await setup();
  const p = make(310, 100, 0);
  const car = new Car(world, CARS[0].stats, CARS[0].dims);
  car.place(300, 100, 1, 0);
  let top = 0;
  for (let i = 0; i < 150; i++) {
    car.update({ throttle: 1, steer: 0, handbrake: false }, world.timestep);
    world.step();
    top = Math.max(top, car.body.translation().y);
  }
  assert.ok(car.body.translation().x > 315 && top < 1.5, `x ${car.body.translation().x}, y ${top}`);
  p.dispose();
  car.dispose();
});
