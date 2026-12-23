import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gameWorld } from './world';
import { People, unseen } from '../src/game/people';
import { Doors } from '../src/game/doors';
import { RoadGraph } from '../src/game/roadGraph';
import { pointInPolygon } from '../src/game/scenery';

test('pedestrians only appear or vanish at a wall, or where the player cannot see', async () => {
  const { map, water } = await gameWorld();
  let seed = 7; // the same walk every run
  Math.random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const doors = new Doors(map, water);
  const walls = map.buildings.map((b) => b.pts);
  const atWall = (x: number, z: number) => walls.some((pts) => pts.slice(1).some(([bx, bz], i) => {
    const [ax, az] = pts[i], dx = bx - ax, dz = bz - az;
    const s = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    return Math.hypot(x - ax - dx * s, z - az - dz * s) < 0.8;
  }));
  const inside = (x: number, z: number) => walls.some((pts) => pointInPolygon(x, z, pts));
  const people = new People(
    new RoadGraph(map, false, (r) => !r.tunnel && ['footway', 'pedestrian', 'path'].includes(r.kind)),
    new RoadGraph(map, false, (r) => !r.tunnel && ['cycleway', 'residential', 'living_street'].includes(r.kind), (r) => (r.kind === 'cycleway' ? 1 : 5)),
    () => ({ sync() {}, dispose() {} }),
    40,
    (x, z) => doors.near(x, z),
  );
  let before = new Set<(typeof people.list)[number]>();
  let px = -300, out = 0, in_ = 0, total = 0, samples = 0;
  const dt = 1 / 10, speed = 3;
  for (let i = 0; i < 4 * 60 / dt; i++) {
    // Drive back and forth across the neighbourhood.
    const heading = Math.floor((i * dt * speed) / 600) % 2 ? Math.PI : 0;
    px += Math.cos(heading) * speed * dt;
    people.update(dt, px, 0, 0, heading);
    const now = new Set(people.list);
    if (!i) before = now; // (at the start people are already about)
    for (const [from, to, what] of [[now, before, 'appeared'], [before, now, 'vanished']] as const)
      for (const p of from) {
        if (to.has(p)) continue;
        const wall = atWall(p.x, p.z);
        if (wall) what === 'appeared' ? out++ : in_++;
        assert.ok(wall || unseen(p.x, p.z, px, 0, heading) || Math.hypot(p.x - px, p.z) > 80, `${p.kind} ${what} at ${p.x.toFixed(0)},${p.z.toFixed(0)}, car at ${px.toFixed(0)}`);
      }
    for (const p of people.list) if ((p.leaving || p.home) && !p.down) assert.ok(!inside(p.lx, p.lz), `walked into a building at ${p.lx.toFixed(1)},${p.lz.toFixed(1)}`);
    before = now;
    if (i * dt > 30) (total += people.list.length), samples++;
  }
  assert.ok(out > 20 && in_ > 4, `came out ${out}, went in ${in_}`);
  assert.ok(total / samples > 34, `average ${total / samples} people`);
});

test('a horn makes walkers in front of you hop aside, and they come back', async () => {
  const { map } = await gameWorld();
  const graph = new RoadGraph(map, false, (r) => !r.tunnel && ['footway', 'pedestrian', 'path'].includes(r.kind));
  const people = new People(graph, graph, () => ({ sync() {}, dispose() {} }), 0);
  const front = people.placeAt('walker', 8, 0.5, 0), behind = people.placeAt('walker', -12, 0, 0);
  assert.equal(people.startle(0, 0, 0), 1);
  assert.equal(people.startle(0, 0, 0), 0, 'not twice at once');
  let far = 0;
  for (let i = 0; i < 60 * 4; i++) {
    people.update(1 / 60, 0, 0, 0, 0);
    far = Math.max(far, Math.hypot(front.x - 8, front.z - 0.5));
  }
  assert.ok(far > 0.8 && far < 4, `${far} m aside`);
  assert.ok(!front.hop && !front.emote && !behind.hop);
});
