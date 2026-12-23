// The places for flying: free, dry, reachable on foot, and nothing solid where you fly.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gameWorld } from './world';
import { walkTo } from './walk';
import { aim, fly, idle, make } from './fly';
import { groundAt } from '../src/game/flight';
import { BALLOONS, CAT_ROOFS, COURSES, HOMES, HUT, KEEP_CLEAR, PADS, PAD_R, PHOTOS, RUNWAY, TARGETS, TARGET_R, THERMALS, TOWER, photoAt } from '../src/game/flyPlaces';
import { MAP_HALF_SIZE } from '../src/game/mapData';
import { RoadGraph } from '../src/game/roadGraph';
import { Walker } from '../src/game/walker';
import { decorSteps, type CityDecor } from '../src/game/decor';

const world = gameWorld;
const paths = (map: Awaited<ReturnType<typeof gameWorld>>['map']) => new RoadGraph(map, false, (r) => !r.tunnel && ['footway', 'pedestrian', 'path'].includes(r.kind));

test('the tower really is the highest building, and its roof is where we say', async () => {
  const { world: w } = await world();
  let high = 0, at = [0, 0];
  for (let x = -745; x < 745; x += 3) for (let z = -745; z < 745; z += 3) { const y = groundAt(w, x, z, 250).y; if (y > high) (high = y), (at = [x, z]); }
  assert.ok(Math.hypot(at[0] + 493, at[1] - 505) < 40, `the highest point is at ${at}`);
  for (const [x, z] of [TOWER.rack, [TOWER.lift.inX, TOWER.lift.z], [TOWER.ladder.inX, TOWER.ladder.z]]) {
    assert.ok(Math.abs(groundAt(w, x, z, 100).y - TOWER.roof) < 0.4, `${x},${z}: ${groundAt(w, x, z, 100).y}`);
    assert.ok(Walker.fits(w, x, groundAt(w, x, z, 100).y + 0.05, z), `no room at ${x},${z}`);
  }
});

test('runway, helipads and pie targets: flat, dry, no trees, streets or walls', async () => {
  const { world: w, water, scenery } = await world();
  const free = (x: number, z: number, what: string) => {
    assert.ok(groundAt(w, x, z, 250).y < 0.1, `${what}: something stands at ${x.toFixed()},${z.toFixed()}`);
    assert.ok(!water.contains(x, z) && scenery.grid.edgeDistance(x, z) > 0.3, `${what}: water or street at ${x.toFixed()},${z.toFixed()}`);
    assert.ok(scenery.trees.every((t) => Math.hypot(t.x - x, t.z - z) > 1.5), `${what}: a tree at ${x.toFixed()},${z.toFixed()}`);
  };
  for (let a = -RUNWAY.len / 2; a <= RUNWAY.len / 2; a += 3)
    for (let s = -RUNWAY.w / 2; s <= RUNWAY.w / 2; s += 2) free(RUNWAY.x + Math.cos(RUNWAY.yaw) * a - Math.sin(RUNWAY.yaw) * s, RUNWAY.z + Math.sin(RUNWAY.yaw) * a + Math.cos(RUNWAY.yaw) * s, 'runway');
  for (const [list, r, what] of [[PADS, PAD_R, 'pad'], [TARGETS, TARGET_R, 'target'], [[HUT], 2.5, 'hut']] as [[number, number][], number, string][])
    for (const [x, z] of list) for (let k = 0; k < 12; k++) for (const q of [0, r / 2, r]) free(x + Math.cos(k * 0.52) * q, z + Math.sin(k * 0.52) * q, what);
});

test('the real walker gets to every aircraft, the lift and the ladder', async () => {
  const w = await world(), g = paths(w.map);
  for (const h of HOMES.filter((h) => h.craft !== 'glider')) assert.ok(walkTo(w, g, h.x, h.z), `cannot walk to the ${h.craft} at ${h.x.toFixed()},${h.z.toFixed()}`);
  for (const s of [TOWER.lift, TOWER.ladder]) assert.ok(walkTo(w, g, s.x + 2.4, s.z), `cannot walk to ${s.x},${s.z}`);
  // And on the roof from where you arrive to the rack.
  for (const s of [TOWER.lift, TOWER.ladder]) {
    const y = groundAt(w.world, s.inX, s.z, 100).y, p = new Walker(w.world, s.inX, y, s.z, 0, w.water, () => false);
    for (let k = 0; k < 600 && Math.hypot(TOWER.rack[0] - p.x, TOWER.rack[1] - p.z) > 1; k++) {
      p.heading = Math.atan2(TOWER.rack[1] - p.z, TOWER.rack[0] - p.x);
      p.step(1 / 60, { move: 1, turn: 0, run: false, jump: false });
    }
    assert.ok(Math.hypot(TOWER.rack[0] - p.x, TOWER.rack[1] - p.z) < 1.1 && p.y > TOWER.roof, `stuck on the roof at ${p.x},${p.y},${p.z}`);
    p.dispose();
  }
});

test('rings, balloons and warm air hang free in the air, inside the city', async () => {
  const { world: w, RAPIER } = await world();
  const free = (x: number, y: number, z: number, r: number) => {
    let hit = false;
    w.intersectionsWithShape({ x, y, z }, { x: 0, y: 0, z: 0, w: 1 }, new RAPIER.Ball(r), () => !(hit = true), RAPIER.QueryFilterFlags.ONLY_FIXED | RAPIER.QueryFilterFlags.EXCLUDE_SENSORS);
    return !hit && Math.max(Math.abs(x), Math.abs(z)) < MAP_HALF_SIZE - 80;
  };
  for (const [name, c] of Object.entries(COURSES)) for (const [x, y, z] of c.rings) assert.ok(free(x, y, z, c.r * 0.85), `${name} ring ${x},${y},${z}`);
  for (const [x, y, z] of BALLOONS) assert.ok(free(x, y, z, 6), `balloon ${x},${y},${z}`);
  for (const t of THERMALS) assert.ok(free(t.x, 95, t.z, t.r) , `warm air ${t.x},${t.z}`);
  assert.equal(new Set(PHOTOS.map((p) => p.id)).size, PHOTOS.length);
  for (const p of PHOTOS) assert.equal(photoAt(p.x - 40, 30, p.z, 0)?.id, p.id);
  assert.equal(photoAt(PHOTOS[0].x - 40, 30, PHOTOS[0].z, Math.PI), null, 'behind you');
});

test('a helicopter can land on every roof where a cat may sit', async () => {
  const { world: w } = await world();
  for (const [x, z] of CAT_ROOFS) {
    const y = groundAt(w, x, z, 250).y;
    assert.ok(y > 4 && y < 45, `${x},${z}: ${y}`);
    const f = make(w, 'heli', x + 20, y + 15, z, Math.PI);
    f.grounded = false;
    assert.ok(fly(f, (f) => aim(f, x, y + 15, z), (f) => Math.hypot(f.x - x, f.z - z) < 1.5, 20));
    fly(f, () => idle(), () => false, 2);
    assert.ok(fly(f, () => ({ ...idle(), down: true }), (f) => f.grounded, 25), `cannot land at ${x},${z}`);
    assert.ok(Math.abs(f.y - y) < 0.5 && Math.hypot(f.x - x, f.z - z) < 6);
  }
});

test('no flower bed, stall or gnome on the runway, the pads or the targets', async () => {
  const { map, scenery, water } = await world();
  const steps = decorSteps(map, scenery.grid, scenery.trees, water, 1);
  let r = steps.next();
  while (!r.done) r = steps.next();
  const city = r.value as CityDecor;
  for (const p of PHOTOS) { // the pictures are of things that are really there
    const l = city.landmarks.find((l) => l.id === p.id);
    if (l) assert.ok(Math.hypot(l.x - p.x, l.z - p.z) < 6, `the ${p.id} is at ${l.x},${l.z}`);
    else assert.ok(p.id === 'tower' || p.id === 'station', p.id);
  }
  for (const d of [...city.decor, ...city.landmarks]) for (const [x, z, far] of KEEP_CLEAR) assert.ok(Math.hypot(d.x - x, d.z - z) > far - 0.01, `${JSON.stringify(d)} at ${x},${z}`);
});
