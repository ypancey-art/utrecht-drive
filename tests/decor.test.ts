import test from 'node:test';
import assert from 'node:assert/strict';
import { loadMapData, rampRunUp } from './world';
import { placeScenery, pointInPolygon } from '../src/game/scenery';
import { applyStreetLooks } from '../src/game/streetLooks';
import { WaterMap } from '../src/game/water';
import { BUNTING_Y, DECOR_RADIUS, inRunUp, placeDecor } from '../src/game/decor';
import { EGGS } from '../src/game/eggs';
import { placePlaygrounds, trampolines } from '../src/game/playgrounds';

const map = loadMapData();
applyStreetLooks(map);
const scenery = placeScenery(map), water = new WaterMap(map);
const d = placeDecor(map, scenery.grid, scenery.trees, water);
const ground = [...d.decor.map((o) => ({ ...o, r: DECOR_RADIUS[o.kind], name: o.kind as string })), ...d.landmarks.filter((l) => l.y === 0 && l.id !== 'duck' && l.id !== 'fountain').map((l) => ({ ...l, name: l.id as string }))];

test('decorations stay off streets, paths, water, buildings and ramp run-ups', () => {
  assert.ok(ground.length > 800, `only ${ground.length}`);
  for (const o of ground) {
    const at = `${o.name} at ${o.x.toFixed()},${o.z.toFixed()}`;
    assert.ok(scenery.grid.edgeDistance(o.x, o.z) > o.r, `${at} is on a street or path`);
    assert.ok(!water.contains(o.x, o.z), `${at} is in the water`);
    assert.ok(!inRunUp(map.ramps ?? [], o.x, o.z, o.r), `${at} is in the way of a ramp`);
    if (o.name in DECOR_RADIUS) assert.ok(map.rails.every((r) => r.pts.every((p) => Math.hypot(p[0] - o.x, p[1] - o.z) > 16)), `${at} is buried in the railway dyke`);
    assert.ok(!map.buildings.some((b) => pointInPolygon(o.x, o.z, b.pts)), `${at} is inside a building`);
  }
});

test('the kept-free strip covers the whole run-up of every ramp', () => {
  for (const r of map.ramps ?? []) assert.ok(inRunUp([r], r.x - Math.cos(r.yaw) * rampRunUp(r), r.z - Math.sin(r.yaw) * rampRunUp(r), 0));
});

test('eggs, playground equipment and trampolines stay free', () => {
  const play = placePlaygrounds(map);
  for (const o of ground) {
    for (const e of EGGS) assert.ok(Math.hypot(e.x - o.x, e.z - o.z) > 3, `${o.name} on an egg`);
    for (const t of [...play.items, ...trampolines(play)]) assert.ok(Math.hypot(t.x - o.x, t.z - o.z) > o.r, `${o.name} on ${'kind' in t ? t.kind : 'a trampoline'}`);
  }
});

test('bunting hangs above the cars, boats float, and there are plenty of murals and landmarks', () => {
  for (const b of d.bunting) assert.ok(b.y >= 5 && b.y <= BUNTING_Y);
  for (const f of d.floaters) assert.ok(water.contains(f.x, f.z));
  assert.ok(d.murals.length >= 10);
  assert.deepEqual(['duck', 'windmill', 'bicycle', 'tulips'].filter((id) => !d.landmarks.some((l) => l.id === id)), []);
});
