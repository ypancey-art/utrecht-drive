// The real on-foot controller with a pretend browser: get off a bicycle and on again, leave it
// behind, borrow one that stands about, and the nearest thing wins the button.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { gameWorld } from './world';
import { Car } from '../src/game/car';
import { BICYCLE } from '../src/game/cars';

test('off a bicycle and back on, and the nearest thing wins', async () => {
  const listeners = new Map<string, Function>();
  const element = (): any => ({ setAttribute() {}, append() {}, addEventListener(k: string, f: Function) { listeners.set(k, f); }, remove() {}, blur() {}, classList: { add() {}, remove() {}, contains: () => false, toggle() {} }, style: {} });
  Object.assign(globalThis, { document: { getElementById: element, createElement: element, body: element(), documentElement: {} }, window: globalThis, addEventListener() {}, removeEventListener() {} });
  const { onFoot } = await import('../src/ui/onFoot');
  const { map, world, scenery, water } = await gameWorld();
  const car = new Car(world, BICYCLE.stats, BICYCLE.dims!);
  car.place(300, 100, 1, 0);
  for (let i = 0; i < 60; i++) car.update({ throttle: 0, steer: 0, handbrake: false }, world.timestep), world.step();
  let changes = 0;
  const foot = onFoot({
    scene: new THREE.Scene(), world, map, grid: scenery.grid, water, car: () => car, max: 0, isBicycle: () => true,
    borrow: (_, __, bay) => car.place(bay.x, bay.z, bay.dx, bay.dz), changed: () => changes++,
  });
  foot.frame(0.02, 300, 100, true);
  assert.match(foot.label, /Afstappen|Get off/);
  foot.getOut();
  foot.frame(0.02, 300, 100, false);
  assert.match(foot.label, /Opstappen|Get on/);
  let chosen = '';
  const w = foot.walker!;
  foot.provide(() => ({ d: 0.1, label: 'closer', act: () => (chosen = 'closer') }));
  foot.frame(0.02, w.x, w.z, false);
  assert.equal(foot.label, 'closer');
  listeners.get('click')!();
  assert.equal(chosen, 'closer');
  foot.stop();
  assert.equal(foot.walker, null);
  foot.leaveBike(320, 0, 100, 0, BICYCLE.colors[0]);
  foot.spawn(321, 0, 100, 0);
  assert.equal(foot.bikes().length, 1);
  foot.ride(BICYCLE.colors[0], foot.bikes()[0]);
  assert.equal(foot.walker, null);
  assert.ok(Math.abs(car.body.translation().x - 320) < 1 && changes >= 4);
});
