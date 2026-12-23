// Going inside: many doors, every room can be left again, you come out where you stood, and
// visiting does not pile anything up. Clothes are saved and damaged ones repaired.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { gameWorld } from './world';
import { RoadGraph } from '../src/game/roadGraph';
import { Doors } from '../src/game/doors';
import { Doorways, roomFor, step, entry, reach } from '../src/game/interiors';
import { HOMES } from '../src/game/homes';
import { Walker } from '../src/game/walker';
import { clean } from '../src/game/progress';
import { CLOTHES, wearCode, wearFrom } from '../src/game/wardrobe';

/** Can you walk from the mat to within reach of everything that does something, and back? */
function usable(id: number, home?: number) {
  const room = roomFor(id, home);
  const [sx, sz] = entry(room);
  const seen = new Set<string>(), queue: [number, number][] = [[sx, sz]], done = new Set<unknown>();
  while (queue.length) {
    const [x, z] = queue.pop()!;
    for (const f of room.items) if (f.act && reach(f, x, z) < 0.8) done.add(f);
    for (const [dx, dz] of [[0.2, 0], [-0.2, 0], [0, 0.2], [0, -0.2]]) {
      const [a, b] = step(room, x, z, dx, dz), k = `${a.toFixed(1)},${b.toFixed(1)}`;
      if (!seen.has(k)) seen.add(k), queue.push([a, b]);
    }
  }
  return room.items.every((f) => !f.act || done.has(f));
}

test('every kind of room: everything can be reached, and a house always looks the same', () => {
  for (let id = -3; id < 400; id++) assert.ok(usable(id), `room ${id}`);
  assert.deepEqual(roomFor(1234), roomFor(1234));
  for (let n = 0; n < HOMES.length; n++) for (const id of [4, 5, 6, 7]) assert.ok(usable(id, n), `${HOMES[n].id} (${id})`);
});

test('at least 100 doors all over the city, each somewhere you can stand', async () => {
  const { map, world, water, scenery } = await gameWorld();
  const graph = new RoadGraph(map, false, (r) => !r.tunnel && ['footway', 'pedestrian', 'path'].includes(r.kind));
  const doorways = new Doorways(map, new Doors(map, water), graph.pts);
  const all = doorways.near(0, 0, 800);
  assert.ok(all.length >= 100, `${all.length} doors`);
  assert.equal(all.filter((d) => d.shop !== undefined).length, 3, 'three shops');
  let bad = 0;
  for (const d of all) if (water.contains(d.out[0], d.out[1]) || !Walker.fits(world, d.out[0], 0, d.out[1])) bad++;
  // In the streets where people live there is always a door that opens within 60 m.
  for (const r of map.roads) {
    if (!['residential', 'living_street'].includes(r.kind)) continue;
    for (const [x, z] of r.pts) {
      if (Math.hypot(x, z) > 720 || !map.buildings.some((b) => b.pts.some((p) => Math.hypot(p[0] - x, p[1] - z) < 30))) continue;
      assert.ok(all.some((d) => Math.hypot(d.out[0] - x, d.out[1] - z) < 60), `no door near ${x.toFixed()},${z.toFixed()}`);
    }
  }
  assert.ok(bad <= all.length * 0.03, `${bad} of ${all.length} doors are blocked`);

  // Go in and out with the real screen code.
  const element = (): any => ({ setAttribute() {}, append() {}, addEventListener() {}, remove() {}, replaceChildren() {}, getContext: () => new Proxy({}, { get: () => () => {}, set: () => true }), classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, style: { setProperty() {} } });
  Object.assign(globalThis, { document: { getElementById: element, createElement: element, body: element(), documentElement: {} }, window: globalThis, addEventListener() {} });
  const { indoors } = await import('../src/ui/indoors');
  const walker = { x: 0, y: 0.87, z: 0 };
  const house = indoors({ scene: new THREE.Scene(), doorways, progress: clean({}), save() {}, flow() {}, walker: () => walker as never, allowed: () => true, parcel() {}, pies() {}, dressed() {} });
  const live = new Set<THREE.BufferGeometry>();
  const sizes: number[] = [];
  for (let n = 0; n < all.length; n++) {
    const d = all[n];
    Object.assign(walker, { x: d.out[0], z: d.out[1] });
    house.enter(d);
    for (let i = 0; i < 20; i++) house.frame(1 / 30, { throttle: 1, steer: i < 10 ? 1 : -1, handbrake: false }, 1.6);
    house.state!.scene.traverse((o) => {
      // (People's shapes are kept and shared: there is a fixed number of them.)
      if (o instanceof THREE.Mesh && !(o instanceof THREE.SkinnedMesh) && !live.has(o.geometry)) {
        const g = o.geometry;
        live.add(g);
        g.addEventListener('dispose', () => live.delete(g));
      }
    });
    assert.ok(step(house.state!.room, ...entry(house.state!.room), 0, 0.01), 'the way out is free');
    house.leave();
    assert.ok(!house.active && walker.x === d.out[0] && walker.z === d.out[1]);
    sizes.push(live.size);
  }
  assert.ok(sizes[sizes.length - 1] <= sizes[20] + 2, `geometry piles up: ${sizes[20]} -> ${sizes[sizes.length - 1]}`);
});

test('clothes: saved, repaired, and sent to others as numbers', () => {
  const p = clean({ coins: 5, clothes: ['cap', 'cap', 'nonsense', 'clogs'], wear: { hat: 'cap', outfit: 'gold', shoes: 'cap' } });
  assert.deepEqual(p.clothes, ['cap', 'clogs']);
  assert.deepEqual(p.wear, { hat: 'cap', outfit: null, shoes: null });
  assert.deepEqual(clean({}).wear, { hat: null, outfit: null, shoes: null });
  assert.deepEqual(wearFrom(wearCode(p.wear)), p.wear);
  assert.deepEqual(wearFrom(['x', 9999, -5]), { hat: null, outfit: null, shoes: null });
  const count = (s: string) => CLOTHES.filter((c) => c.slot === s).length;
  assert.ok(count('hat') >= 8 && count('outfit') >= 6 && count('shoes') >= 5);
  assert.ok(CLOTHES.every((c) => c.price >= 20 && c.price <= 300));
});
