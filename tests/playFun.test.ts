// Trampolines bounce higher with good timing, super trampolines reach their roof and you get down
// again, and every slide and swing lets you off somewhere you can stand.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { gameWorld } from './world';
import { Walker, EYE } from '../src/game/walker';
import { placePlaygrounds, trampolines } from '../src/game/playgrounds';

test('slides, swings and trampolines', async () => {
  const element = (): any => ({ setAttribute() {}, append() {}, addEventListener() {}, remove() {}, classList: { add() {}, remove() {}, toggle() {} }, style: {} });
  Object.assign(globalThis, { document: { getElementById: element, createElement: element, body: element(), documentElement: {} }, window: globalThis, addEventListener() {} });
  const { playFun, SUPER } = await import('../src/ui/playFun');
  const { map, world, water, scenery } = await gameWorld();
  const play = placePlaygrounds(map);
  let script: any = null, action: any = null;
  const still = { throttle: 0, steer: 0, handbrake: false };
  const fun = playFun({ scene: new THREE.Scene(), world, items: play.items, trampolines: trampolines(play), play: (s, a) => ((script = s), (action = a ?? null)), heroEmote() {}, coins() {} });
  assert.ok(trampolines(play).length >= 30, 'a trampoline at most playgrounds');
  const make = (x: number, z: number, y = 0) => new Walker(world, x, y, z, 0, water, (a, b) => scenery.grid.edgeDistance(a, b) <= 0.3);
  const tick = (w: Walker, input = still) => {
    if (script) {
      if (!script(1 / 60, w, input)) script = null;
    } else {
      w.step(1 / 60, { move: 0, turn: 0, run: false, jump: input.handbrake });
      fun.step(1 / 60, w, input);
    }
    world.step();
  };
  const run = (w: Walker, seconds: number) => { for (let i = 0; i < seconds * 60; i++) tick(w); };

  // Higher with every well-timed jump.
  const t = trampolines(play)[0];
  const w = make(t.x, t.z);
  const peaks: number[] = [];
  let top = 0, falling = false;
  for (let i = 0; i < 600 && peaks.length < 5; i++) {
    const near = w.airborne && w.y < EYE + 0.8 && falling;
    const y = w.y;
    tick(w, { ...still, handbrake: near });
    falling = w.y < y;
    if (falling && top) (peaks.push(top), (top = 0));
    else if (!falling) top = w.y;
  }
  assert.ok(peaks[3] > peaks[0] + 0.5, `peaks ${peaks.map((p) => p.toFixed(1))}`);
  w.dispose();

  for (const s of SUPER) {
    const p = make(s.x, s.z);
    run(p, 0.3);
    tick(p, { ...still, handbrake: true });
    run(p, 3);
    assert.ok(Math.abs(p.y - EYE - s.roof[1]) < 0.5, `roof at ${s.x}: ${p.y - EYE}`);
    const down = fun.option(p)!;
    assert.ok(down, 'a way down');
    down.act();
    run(p, 4);
    assert.ok(p.y < 3, 'down again');
    p.dispose();
  }

  let rides = 0;
  for (const it of play.items.filter((i) => i.kind === 'slide' || i.kind === 'swings')) {
    const p = make(it.x + Math.sin(it.rot) * 2.2, it.z + Math.cos(it.rot) * 2.2);
    const o = fun.option(p)!;
    o.act();
    run(p, 2);
    action?.act();
    action = null;
    run(p, 3);
    assert.ok(!script && p.y < 3, `${it.kind} at ${it.x} lets you off`);
    assert.ok(Math.hypot(p.x - it.x, p.z - it.z) < 8);
    rides++;
    p.dispose();
  }
  assert.ok(rides > 20);
});
