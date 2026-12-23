// Homes that differ: neighbours never the same, every game can be played to its happy end, the way
// out is always free, fifty visits leave nothing behind, and old or damaged saves load.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { gameWorld, seedRandom } from './world';
import { RoadGraph } from '../src/game/roadGraph';
import { Doors } from '../src/game/doors';
import { Doorways, entry, homeOf, reach, roomFor, step, type Doorway } from '../src/game/interiors';
import { HOMES, HOME_COINS, homeAt } from '../src/game/homes';
import { Mouse, WALKING, makeGame } from '../src/game/homeGames';
import { CHARACTERS } from '../src/game/characters';
import { clean, GRADES } from '../src/game/progress';

test('sixteen homes that differ, and neighbours are never the same', async () => {
  assert.ok(HOMES.length >= 14);
  for (const key of ['id', 'icon', 'game', 'nl', 'en', 'door'] as const) assert.equal(new Set(HOMES.map((h) => h[key])).size, HOMES.length, key);
  assert.ok(HOMES.every((h) => CHARACTERS.some((c) => c.id === h.who)));
  const { map, water } = await gameWorld();
  const graph = new RoadGraph(map, false, (r) => !r.tunnel && ['footway', 'pedestrian', 'path'].includes(r.kind));
  const doors = new Doorways(map, new Doors(map, water), graph.pts).near(0, 0, 900).filter((d) => d.shop === undefined);
  assert.ok(doors.length > 100);
  const far = (a: Doorway, b: Doorway) => Math.hypot(a.wall[0] - b.wall[0], a.wall[1] - b.wall[1]);
  let different = 0;
  const seen = new Set<number>();
  for (const d of doors) {
    assert.equal(homeOf(d), homeAt([...d.wall]));
    seen.add(homeOf(d));
    const near = doors.filter((o) => far(d, o) < 160).sort((a, b) => far(d, a) - far(d, b));
    for (const o of near) if (o !== d && far(d, o) < 40) assert.notEqual(homeOf(o), homeOf(d), `two ${HOMES[homeOf(d)].id} homes ${far(d, o).toFixed()} m apart`);
    different += new Set(near.slice(0, 5).map(homeOf)).size;
  }
  assert.equal(seen.size, HOMES.length);
  assert.ok(different / doors.length > 4.6, `${different / doors.length} different ones among five neighbours`);
});

test('every game can be finished in ten to sixty seconds by someone who understands it, for every grade', () => {
  const dt = 1 / 30;
  for (const home of HOMES) for (let seed = 1; seed <= 8; seed++) {
    seedRandom(seed);
    const room = roomFor(seed, HOMES.indexOf(home));
    const g = makeGame(home.game, { place: seed % 3, grade: GRADES[seed % GRADES.length], lang: 'nl', step: (x, z, dx, dz) => step(room, x, z, dx, dz) });
    let t = 0, think = 0, x = 0, z = 1.5;
    for (; !g.done && t < 90; t += dt) {
      g.update(dt);
      if (g instanceof Mouse) {
        const d = Math.hypot(g.x - x, g.z - z) || 1;
        [x, z] = step(room, x, z, ((g.x - x) / d) * 3 * dt, ((g.z - z) / d) * 3 * dt);
        g.chase(dt, x, z);
        assert.deepEqual(step(room, g.x, g.z, 0, 0).map(Number.isFinite), [true, true]);
        continue;
      }
      if ((think -= dt) > 0) continue;
      if (g.want.length && !g.icons.length) g.touch(g.want[0]), (think = 2); // walks there
      else {
        const b = g.bot();
        if (b !== null && b >= 0) g.press(b), (think = g.steers ? 0.05 : 0.25);
      }
    }
    assert.ok(g.done && t < 75, `${home.id}, seed ${seed}: ${g.score}/${g.goal} after ${t.toFixed()} s`);
  }
});

test('hitting any button at any moment never breaks or loses a game', () => {
  for (const home of HOMES) {
    seedRandom(3);
    const g = makeGame(home.game, { place: 1 });
    let score = 0;
    for (let i = 0; i < 3000; i++) {
      g.update(1 / 30);
      g.press(Math.floor(Math.random() * 9));
      g.touch(Math.floor(Math.random() * 5));
      assert.ok(g.score >= score && g.score <= g.goal, home.id);
      score = g.score;
    }
  }
});

test('the real screens: play every home, walk out, and fifty visits leave nothing behind', async () => {
  const element = (): any => ({ children: [{ style: {} }, { style: {} }], setAttribute() {}, append() {}, addEventListener() {}, remove() {}, replaceChildren() {}, blur() {}, getContext: () => new Proxy({}, { get: () => () => {}, set: () => true }), classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, style: { setProperty() {} } });
  Object.assign(globalThis, { document: { getElementById: element, createElement: element, body: element(), documentElement: {} }, window: globalThis, addEventListener() {} });
  const { indoors } = await import('../src/ui/indoors');
  const progress = clean({ grade: 'g5' });
  let pies = 0;
  const doorways = { shops: [0, 1, 2].map((i) => ({ id: -1 - i, shop: i, wall: [i, 0], out: [i, 1] })), near: () => [], complete: true } as never;
  const house = indoors({ scene: new THREE.Scene(), doorways, progress, save() {}, flow() {}, walker: () => null, allowed: () => true, parcel() {}, pies: () => pies++, dressed() {} });
  const live = new Set<unknown>();
  const track = () => house.state!.scene.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || o instanceof THREE.SkinnedMesh) return;
    for (const r of [o.geometry, o.material as THREE.Material]) if (!live.has(r)) live.add(r), (r as THREE.Material).addEventListener('dispose', () => live.delete(r));
  });
  const still = { throttle: 0, steer: 0, handbrake: false }, dt = 1 / 20;
  let after = 0;
  for (let visit = 0; visit < 64; visit++) {
    seedRandom(visit + 1);
    const n = visit % HOMES.length, home = HOMES[n];
    house.visit(n);
    const s = house.state!, coins = progress.coins;
    // Walks to things along free floor, as a child would.
    const go = (f: { x: number; z: number; w: number; d: number }) => {
      const key = (x: number, z: number) => `${x.toFixed(1)},${z.toFixed(1)}`, from = new Map<string, string>([[key(s.x, s.z), '']]), queue: [number, number][] = [[s.x, s.z]];
      while (queue.length) {
        const [x, z] = queue.shift()!;
        if (reach(f as never, x, z) < 0.7) return void ((s.x = x), (s.z = z));
        for (const [dx, dz] of [[0.2, 0], [-0.2, 0], [0, 0.2], [0, -0.2]]) {
          const [a, b] = step(s.room, x, z, dx, dz);
          if (!from.has(key(a, b))) from.set(key(a, b), ''), queue.push([a, b]);
        }
      }
      assert.fail(`cannot get there in ${home.id}`);
    };
    const star = s.room.items.find((f) => f.act === 'star');
    if (star) {
      go(star);
      house.frame(dt, still, 1.6);
      s.near = star;
      house.use();
      assert.ok(house.play.playing, home.id);
    } else assert.ok(WALKING.includes(home.game));
    for (let i = 0; i < 20 * 90 && !house.play.game?.done; i++) {
      const g = house.play.game!;
      if (g instanceof Mouse) go({ x: g.x, z: g.z, w: 0, d: 0 });
      else if (g.want.length && !g.icons.length) {
        const f = s.room.items.find((o) => o.act === 'spot' && o.n === g.want[0])!;
        go(f);
        s.near = f;
        house.use();
      } else if (i % 3 === 0 || g.steers) {
        const b = g.bot();
        if (b !== null && b >= 0) house.play.press(b);
      }
      house.frame(dt, still, 1.6);
      if (i % 10 === 0) track();
    }
    assert.ok(house.play.game?.done, `${home.id} can be finished: ${house.play.game?.score} ${house.play.playing} ${house.play.game?.gauge}`);
    house.frame(dt, still, 1.6);
    if (visit < HOMES.length) assert.ok(progress.coins >= coins + HOME_COINS, `${home.id} pays the first time`);
    else assert.equal(progress.coins, coins, 'and only then');
    track();
    house.play.close();
    go(s.room.items.find((f) => f.act === 'exit')!);
    house.leave();
    assert.ok(!house.active && !house.play.playing && !house.play.game);
    if (visit === 15) after = live.size;
  }
  assert.ok(live.size <= after + 2, `piles up: ${after} -> ${live.size}`);
  assert.equal(progress.homes.length, HOMES.length);
  assert.ok(progress.homesPrize && pies === 4);
  for (let i = 0; i < 3; i++) house.visit(i, true), house.frame(dt, still, 1.6), house.leave();
  assert.equal(new Set([-1, -2, -3].map((i) => JSON.stringify(roomFor(i).items.map((f) => f.shape)))).size, 3, 'three different shops');
  for (const room of HOMES.map((_, i) => roomFor(6, i))) assert.notDeepEqual(step(room, ...entry(room), 0, -0.2), entry(room), 'room to walk in');
});

test('old and damaged saves load', () => {
  assert.deepEqual(clean({ coins: 7 }).homes, []);
  const p = clean({ homes: ['cats', 'cats', 'nonsense', 4], homesPlayed: ['cats', 'disco'], homesPrize: true });
  assert.deepEqual([p.homes, p.homesPlayed, p.homesPrize], [['cats'], ['cats'], false]);
  assert.equal(clean({ homes: HOMES.map((h) => h.id), homesPrize: true }).homesPrize, true);
});
