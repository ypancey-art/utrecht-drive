// Flying the real aircraft in the real city: taking off, landing, bumping, crashing, the edge.
import { test } from 'node:test';
import { clean } from '../src/game/progress';
import assert from 'node:assert/strict';
import { gameWorld } from './world';
import { aim, fly, idle, make } from './fly';
import { CEILING, Flight, HARD_EDGE, Parachute, groundAt, type Craft } from '../src/game/flight';
import { COURSES, HOMES, TOWER, safeLanding } from '../src/game/flyPlaces';
import { Walker } from '../src/game/walker';
import { RoadGraph } from '../src/game/roadGraph';

const home = (c: Craft) => HOMES.find((h) => h.craft === c)!;
const start = (world: Awaited<ReturnType<typeof gameWorld>>['world'], c: Craft) => { const h = home(c); return make(world, c, h.x, h.y, h.z, h.heading); };

test('plane: hold one button and it takes off from the runway; hold the other and it lands and stops', async () => {
  const { world } = await gameWorld();
  const f = start(world, 'plane');
  const up = fly(f, () => ({ ...idle(), throttle: 1 }), (f) => f.y > 25, 15);
  assert.ok(up && !up.includes('crash') && !up.includes('bump'), `${up}`);
  // Let go of everything: straight on at the same height, level.
  const y = f.y;
  fly(f, () => idle(), () => false, 2);
  assert.ok(Math.abs(f.y - y) < 6 && Math.abs(f.roll) < 0.05 && f.speed > 20, `${y} -> ${f.y}`);
  // Round and back onto the runway.
  assert.ok(fly(f, (f) => aim(f, -470, 24, 330), (f) => Math.hypot(f.x + 470, f.z - 330) < 40, 60));
  assert.ok(fly(f, (f) => aim(f, -528, 18, 370), (f) => Math.hypot(f.x + 528, f.z - 370) < 25, 60));
  const down = fly(f, (f) => ({ ...aim(f, -644, 0, 467), throttle: -1, steer: f.grounded ? 0 : aim(f, -644, 0, 467).steer }), (f) => f.grounded && Math.abs(f.speed) < 0.5, 40);
  assert.ok(down && down.includes('land') && !down.includes('crash'), `${down} at ${f.x.toFixed()},${f.y},${f.z.toFixed()}`);
});

test('plane: with no hands at all it never hits a house, and a looping ends where it began', async () => {
  const { world } = await gameWorld();
  for (const heading of [-0.7, 0.1, 0.9, 2, 3, 4, 5]) {
    const f = make(world, 'plane', 60, 30, 60, heading);
    f.grounded = false;
    f.speed = 26;
    const seen = fly(f, () => idle(), (f, s) => s.includes('crash'), 40);
    assert.equal(seen, null, `heading ${heading}: crashed at ${f.x.toFixed()},${f.y.toFixed()},${f.z.toFixed()}`);
  }
  const f = make(world, 'plane', 60, 60, 60, 0);
  f.grounded = false;
  f.speed = 26;
  f.step(1 / 60, idle());
  const seen = fly(f, (_, t) => ({ ...idle(), handbrake: t < 0.2 }), (f, s) => s.includes('trick') && !f.trick, 6);
  assert.ok(seen && Math.abs(f.y - 60) < 5, `${f.y}`);
});

test('helicopter: straight up, hovers when you let go, lands on the ground and on a flat roof', async () => {
  const { world } = await gameWorld();
  const f = start(world, 'heli');
  assert.ok(fly(f, () => ({ ...idle(), handbrake: true }), (f) => f.y > 20, 15));
  fly(f, () => idle(), () => false, 1.5);
  const at = [f.x, f.y, f.z];
  fly(f, () => idle(), () => false, 3);
  assert.ok(Math.hypot(f.x - at[0], f.y - at[1], f.z - at[2]) < 0.5, 'does not hang still');
  assert.ok(fly(f, () => ({ ...idle(), down: true }), (f) => f.grounded, 20)?.includes('land'));
  assert.ok(f.y < 0.1);
  // To the roof of the highest building.
  assert.ok(fly(f, (f) => aim(f, f.x, 75, f.z), (f) => f.y > 74, 30));
  assert.ok(fly(f, (f) => aim(f, -493, 75, 512), (f) => Math.hypot(f.x + 493, f.z - 512) < 1.5, 90), `${f.x},${f.z}`);
  assert.ok(fly(f, () => idle(), (f) => Math.abs(f.speed) < 0.3, 10));
  assert.ok(fly(f, () => ({ ...idle(), down: true }), (f) => f.grounded, 30), `${f.y}`);
  assert.ok(Math.abs(f.y - TOWER.roof) < 1);
  // And off again.
  assert.ok(fly(f, () => ({ ...idle(), handbrake: true }), (f) => f.y > TOWER.roof + 5, 15));
});

test('hang glider: run off the roof and it flies; warm air lifts; it lands softly on its feet', async () => {
  const { world } = await gameWorld();
  const f = start(world, 'glider');
  const off = fly(f, () => ({ ...idle(), throttle: 1 }), (f) => !f.grounded && f.height > 20, 10);
  assert.ok(off?.includes('takeoff') && !off.includes('crash') && !off.includes('bump'), `${off}`);
  let top = 0, low = 99;
  assert.ok(fly(f, (f) => aim(f, -126, 60, 336), (f) => ((low = Math.min(low, f.y)), Math.hypot(f.x + 126, f.z - 336) < 12), 60), 'did not get there');
  assert.ok(low > 25, `sank to ${low}`);
  assert.equal(fly(f, () => ({ ...idle(), steer: 1 }), (f) => ((top = Math.max(top, f.y)), f.y > 95), 60)?.includes('crash'), false, `only to ${top}`);
  const down = fly(f, () => ({ ...idle(), steer: 0.6, throttle: -1 }), (f) => f.grounded, 60);
  assert.ok(down?.includes('land'), `${down}`);
});

test('nobody has to touch anything: at the edge every aircraft turns back, and there is a ceiling', async () => {
  const { world } = await gameWorld();
  for (const craft of ['plane', 'heli', 'glider'] as Craft[])
    for (const heading of [0, 0.8, Math.PI / 2, Math.PI, -Math.PI / 2, -2.4]) {
      const f = make(world, craft, Math.cos(heading) * 600, 90, Math.sin(heading) * 600, heading);
      f.grounded = false;
      let far = 0, fast = 0;
      const seen = fly(f, () => ({ ...idle(), throttle: craft === 'glider' ? 0 : 1 }), (f) => ((far = Math.max(far, Math.abs(f.x), Math.abs(f.z))), (fast = Math.max(fast, Math.abs(f.speed))), false), 14);
      assert.equal(seen, null);
      assert.ok(far < HARD_EDGE, `${craft} ${heading}: ${far}`);
      assert.ok(fast < 60 && f.y <= CEILING, `${fast} m/s, ${f.y} m`);
    }
  const f = make(world, 'plane', 0, 150, 0, 0);
  f.grounded = false;
  let top = 0;
  fly(f, () => ({ ...idle(), throttle: 1, steer: 0.5 }), (f) => ((top = Math.max(top, f.y)), false), 25);
  assert.ok(top <= CEILING && top > CEILING - 15, `${top}`);
});

test('flying head-on into the high building is a crash for each of them; along the wall is only a bump', async () => {
  const { world } = await gameWorld();
  for (const craft of ['plane', 'heli', 'glider'] as Craft[]) {
    const f = make(world, craft, -440, 45, 515, Math.PI);
    f.grounded = false;
    const seen = fly(f, () => ({ ...idle(), throttle: craft === 'heli' ? 1 : -1 }), (_, s) => s.includes('crash'), 12);
    // (the helicopter hops over by itself: hold it down)
    if (craft === 'heli') {
      const h = make(world, craft, -440, 45, 515, Math.PI);
      h.grounded = false;
      assert.ok(fly(h, (h) => ({ ...idle(), throttle: 1, down: h.y > 40 }), (_, s) => s.includes('crash'), 12), 'helicopter does not crash');
    } else assert.ok(seen, `${craft} does not crash`);
    const g = make(world, craft, -470, 40, 470, 1.95);
    g.grounded = false;
    const grazed = fly(g, () => ({ ...idle(), throttle: craft === 'heli' ? 1 : 0 }), (_, s) => s.includes('crash'), 5);
    assert.equal(grazed, null, `${craft} crashes when it only grazes the wall`);
  }
});

test('the parachute: from anywhere, over everything, to a dry spot on the paths with room to stand', async () => {
  const w = await gameWorld();
  const paths = new RoadGraph(w.map, false, (r) => !r.tunnel && ['footway', 'pedestrian', 'path'].includes(r.kind));
  const roads = new RoadGraph(w.map), safe = safeLanding(w.world, paths, roads, w.water), size = new Map<number, number>();
  roads.pts.forEach((_, i) => size.set(roads.piece(i), (size.get(roads.piece(i)) ?? 0) + 1));
  const main = [...size].sort((a, b) => b[1] - a[1])[0][0];
  let worst = 0, far = 0;
  for (let x = -730; x <= 730; x += 146)
    for (let z = -730; z <= 730; z += 146) {
      const y = groundAt(w.world, x, z, 250).y + 2, to = safe(x, z), p = new Parachute(w.world, x, y, z, to);
      let k = 0;
      for (; k < 60 * 40 && !p.step(1 / 60); k++) assert.ok(p.y >= groundAt(w.world, p.x, p.z, 260).y - 0.3 || p.y >= y, `through a roof at ${p.x.toFixed()},${p.y.toFixed()},${p.z.toFixed()}`);
      worst = Math.max(worst, k / 60);
      assert.ok(p.done && Math.hypot(p.x - to.x, p.z - to.z) < 1, `never landed from ${x},${z}`);
      assert.ok(!w.water.contains(p.x, p.z) && Walker.fits(w.world, p.x, 0, p.z), `${p.x},${p.z}`);
      assert.equal(roads.piece(roads.nearest(p.x, p.z)), main);
      far = Math.max(far, Math.hypot(p.x - x, p.z - z));
    }
  assert.ok(worst < 26, `${worst} s in the air`);
  assert.ok(far < 220, `${far} m away`);
});

test('on foot: a fall from a high roof opens a parachute, a hop off a wall does not', async () => {
  const { world, water, scenery } = await gameWorld();
  const drop = (y: number) => {
    const w = new Walker(world, -470, y, 508, 0, water, (a, b) => scenery.grid.edgeDistance(a, b) <= 0.3);
    let open = false, fastest = 0;
    for (let k = 0, was = w.y; k < 60 * 30; k++, was = w.y) {
      w.step(1 / 60, { move: 0, turn: 0, run: false, jump: false });
      open ||= w.chute;
      if (w.chute && k > 90) fastest = Math.max(fastest, (was - w.y) * 60);
      if (!w.airborne && k > 5) break;
    }
    const done = !w.airborne && !w.chute;
    w.dispose();
    return { open, fastest, done };
  };
  const high = drop(58), low = drop(4);
  assert.ok(high.open && high.done && high.fastest < 8, JSON.stringify(high));
  assert.ok(!low.open && low.done);
});

test('every ring course can be flown, for gold by a good pilot', async () => {
  const { world } = await gameWorld();
  for (const craft of ['plane', 'heli', 'glider'] as Craft[]) {
    const { rings, r, medals } = COURSES[craft], f = start(world, craft);
    let next = 0, t0 = 0, t = 0;
    const seen = fly(f, (f) => aim(f, ...rings[Math.min(next, rings.length - 1)]), (f, s) => {
      t += 1 / 60;
      const [x, y, z] = rings[next];
      if (Math.hypot(f.x - x, f.y + 1.3 - y, f.z - z) < r) {
        if (!next) t0 = t;
        next++;
      }
      return next === rings.length || s.includes('crash');
    }, 240);
    assert.equal(next, rings.length, `${craft}: stuck at ring ${next} (${rings[next]}), at ${f.x.toFixed()},${f.y.toFixed()},${f.z.toFixed()} ${seen}`);
    assert.ok(t - t0 < medals[0], `${craft}: ${(t - t0).toFixed(1)} s, gold is ${medals[0]}`);
    assert.ok(t - t0 > medals[0] * 0.6, `${craft}: gold is far too easy (${(t - t0).toFixed(1)} s)`);
    console.log(craft, (t - t0).toFixed(1));
  }
});

test('saves: old and damaged ones keep working, new ones keep what you did in the air', () => {
  const old = clean({ coins: 12, eggsFound: [1, 2] });
  assert.deepEqual([old.coins, old.eggsFound, old.flyBest, old.balloons, old.photos, old.cats], [12, [1, 2], [0, 0, 0], [], [], 0]);
  const bad = clean({ flyBest: [80, 'x', -4, 9], balloons: [0, 0, 3, 99, 1.5, 'a'], photos: ['duck', 'duck', 'moon', 4], cats: 'many' });
  assert.deepEqual([bad.flyBest, bad.balloons, bad.photos, bad.cats], [[80, 0, 0], [0, 3], ['duck'], 0]);
  const good = { ...clean({}), flyBest: [70, 40.2, 50], balloons: [1, 2], photos: ['tower'], cats: 3 };
  assert.deepEqual(clean(JSON.parse(JSON.stringify(good))), good);
});
