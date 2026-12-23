// Lively streets: enough walkers near the player everywhere, a group at every cake stall, and
// always enough people for a pie fight, without anybody popping up in view.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { gameWorld, seedRandom } from './world';
import { People, unseen } from '../src/game/people';
import { Doors } from '../src/game/doors';
import { RoadGraph } from '../src/game/roadGraph';
import { strollGraph, isPath } from '../src/game/pavements';
import { gatherPeople } from '../src/game/gatherings';
import { placePlaygrounds } from '../src/game/playgrounds';
import { Doorways, SHOPS } from '../src/game/interiors';
import { Walker } from '../src/game/walker';
import { pointInPolygon } from '../src/game/scenery';
import type { Pt } from '../src/game/mapData';

async function city() {
  const { map, water, world } = await gameWorld();
  const doors = new Doors(map, water), walk = new RoadGraph(map, false, isPath), stroll = strollGraph(map, doors);
  const bike = new RoadGraph(map, false, (r) => !r.tunnel && ['cycleway', 'residential', 'living_street'].includes(r.kind), (r) => (r.kind === 'cycleway' ? 1 : 5));
  const stalls = [map.stations[0].p, [-258, 290] as Pt, [-4, 248] as Pt].map(([x, z]) => walk.pts[walk.nearest(x, z)]);
  const shops = new Doorways(map, doors, walk.pts).shops.map((s) => s.out);
  const make = (touch = false) => {
    const people = new People(stroll, bike, () => ({ sync() {}, dispose() {} }), touch ? 20 : 40, (x, z) => doors.near(x, z));
    people.want = touch ? 7 : 10;
    people.open = (a, b, c, d) => doors.open(a, b, c, d);
    people.sees = (a, b, c, d) => doors.sees(a, b, c, d);
    gatherPeople(people, {
      stalls, station: map.stations[0].p, shops, play: placePlaygrounds(map).items, few: touch,
      standable: (x, z) => doors.offRoad(x, z, 0.4) && Walker.fits(world, x, 0, z), node: (x, z) => people.placeNear(x, z),
    });
    return people;
  };
  const inside = (x: number, z: number) => map.buildings.some((b) => Math.abs(b.pts[0][0] - x) < 150 && Math.abs(b.pts[0][1] - z) < 150 && pointInPolygon(x, z, b.pts));
  return { map, world, doors, stalls, shops, make, inside };
}
const near = (people: People, x: number, z: number, r: number) => people.list.filter((p) => p.kind === 'walker' && Math.hypot(p.x - x, p.z - z) < r).length;

test('there are walkers near you everywhere, on a computer and on a phone', async () => {
  const { stalls, shops, make } = await city();
  const homes: Pt[] = [[-564, 195], [-400, -118], [612, -600], [202, 136], [-125, 869], [44, 632], [-374, 119], [-40, -320]];
  for (const touch of [false, true]) {
    let sum = 0, n = 0;
    for (const [x, z] of [...stalls, ...shops, ...homes]) {
      seedRandom(5);
      const people = make(touch);
      for (let i = 1; i <= 60 * 15; i++) {
        people.update(1 / 15, x, z, 0, 0, true);
        if (i !== 150 && i !== 900) continue;
        const c = near(people, x, z, 40);
        assert.ok(c >= (touch ? 3 : 5), `only ${c} walkers at ${x},${z} after ${i / 15} s (touch ${touch})`);
        sum += c;
        n++;
      }
      assert.ok(people.list.length < (touch ? 40 : 65), `${people.list.length} people`);
      assert.ok(people.list.some((p) => p.quest), 'someone has a favour to ask');
    }
    assert.ok(sum / n >= (touch ? 6 : 8), `average ${sum / n} (touch ${touch})`);
  }
});

test('every cake stall, shop and playground has its group, standing in free space', async () => {
  const { stalls, make, doors, inside } = await city();
  for (const touch of [false, true]) {
    const people = make(touch), cake = people.hangouts.filter((h) => h.mood === 'cake');
    assert.equal(cake.length, 3);
    assert.ok(people.hangouts.filter((h) => h.mood === 'chat' && h.slots.length > 1).length >= 4, 'station and shops');
    assert.ok(people.hangouts.filter((h) => h.mood === 'play' && h.slots.length > 1).length >= 5, 'playgrounds');
    for (const h of people.hangouts) for (const [x, z] of h.slots) assert.ok(!inside(x, z) && doors.offRoad(x, z), `${h.mood} at ${x},${z}`);
    for (const [x, z] of stalls) {
      people.update(1 / 15, x + 100, z, 0, 0, true); // walking up to it
      for (let i = 0; i < 300; i++) people.update(1 / 15, x + Math.max(3, 100 - i), z, 0, Math.PI, true);
      const group = people.list.filter((p) => p.spot && Math.hypot(p.x - x, p.z - z) < 9);
      assert.ok(group.length >= 5 && group.length <= 8, `${group.length} at the stall`);
      // Knock two over: they get up and come back.
      people.startle(x, z, 0, 30);
      for (const p of group.slice(0, 2)) people.update(1 / 60, p.x, p.z, 8, 0, false);
      for (let i = 0; i < 15 * 40; i++) people.update(1 / 15, x + 3, z, 0, 0, true);
      assert.ok(people.list.filter((p) => p.spot && Math.hypot(p.x - x, p.z - z) < 9).length >= 5, 'the group is complete again');
    }
  }
});

test('on foot nobody pops up in view, and nobody walks into a building', async () => {
  const { make, doors, inside, map } = await city();
  seedRandom(3);
  const people = make(), walls = map.buildings.map((b) => b.pts);
  const atWall = (x: number, z: number) => walls.some((pts) => pts.slice(1).some(([bx, bz], i) => {
    const [ax, az] = pts[i], dx = bx - ax, dz = bz - az, s = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    return Math.hypot(x - ax - dx * s, z - az - dz * s) < 0.8;
  }));
  let before = new Set(people.list), came = 0;
  for (let i = 0; i < 10 * 120; i++) {
    const a = i / 100, x = -400 + Math.cos(a) * 25, z = -118 + Math.sin(a) * 25, heading = a + Math.PI / 2;
    people.update(0.1, x, z, 0, heading, true);
    const now = new Set(people.list);
    if (i) for (const [from, to] of [[now, before], [before, now]]) for (const p of from) {
      if (to.has(p)) continue;
      came++;
      assert.ok(atWall(p.x, p.z) || unseen(p.x, p.z, x, z, heading) || Math.hypot(p.x - x, p.z - z) > 80 || !doors.sees(x, z, p.x, p.z), `popped at ${p.x},${p.z}, you at ${x},${z}`);
    }
    if (i % 5 === 0) for (const p of people.list) if (!p.down) assert.ok(!inside(p.lx, p.lz) || p.kind === 'cyclist', `in a building at ${p.lx},${p.lz}`);
    before = now;
  }
  assert.ok(came > 10);
});

test('a pie fight always has at least five opponents within reach, and new ones come', async () => {
  const element = (): any => ({ setAttribute() {}, append() {}, addEventListener() {}, remove() {}, blur() {}, classList: { add() {}, remove() {}, toggle() {} }, style: {} });
  Object.assign(globalThis, { document: { getElementById: element, createElement: element, body: element(), documentElement: {} }, window: globalThis, addEventListener() {} });
  const { pieFight } = await import('../src/ui/pieFight');
  const { world, stalls, make, inside } = await city();
  for (const [x, z] of [...stalls, [202, 136], [-564, 195]] as Pt[]) {
    seedRandom(9);
    const people = make(true), w = { x: x + 2, y: 0.87, z, heading: 0 };
    const fight = pieFight({ scene: new THREE.Scene(), world, people, progress: { coins: 0 } as never, save() {}, walker: () => w as never, heroEmote() {}, stalls, free: () => true });
    const run = (s: number) => {
      for (let i = 0; i < s * 20; i++) {
        people.update(1 / 20, w.x, w.z, 0, 0, true);
        fight.update(1 / 20);
        for (const p of fight.fighters.keys()) assert.ok(!inside(p.lx, p.lz) && !inside(p.x, p.z), 'through a building');
      }
    };
    const close = () => [...fight.fighters.keys()].filter((p) => Math.hypot(p.x - w.x, p.z - w.z) < 18).length;
    run(5);
    assert.ok(fight.start(null));
    run(9);
    assert.ok(close() >= 5, `${close()} opponents at ${x},${z}`);
    for (const p of [...fight.fighters.keys()].slice(0, 3)) people.drop(p);
    run(12);
    assert.ok(close() >= 5, `${close()} opponents after three left, at ${x},${z}`);
    fight.stop();
    assert.ok(people.list.every((p) => !p.held && !p.running));
  }
});
