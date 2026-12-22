// The real activity controller with a pretend browser: however a job or getaway ends, the
// player's own car is back, the police are gone and only one thing runs at a time.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { gameWorld } from './world';
import { RoadGraph } from '../src/game/roadGraph';
import { Police } from '../src/game/police';
import { Traffic } from '../src/game/traffic';
import { Car } from '../src/game/car';
import { CARS, POLICE } from '../src/game/cars';
import { clean } from '../src/game/progress';
import { JOB_CARS, JOB_KINDS } from '../src/game/jobs';

/** Just enough of a browser for the screens to be built (nothing is shown). */
function pretendBrowser() {
  const nothing: any = new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : nothing), apply: () => nothing, set: () => true });
  const element = () => ({ setAttribute() {}, append() {}, addEventListener() {}, remove() {}, getContext: () => nothing, classList: { add() {}, remove() {}, toggle() {} }, style: {} });
  Object.assign(globalThis, {
    document: { getElementById: element, createElement: element, body: element(), documentElement: {} },
    window: globalThis, addEventListener() {}, removeEventListener() {},
  });
}

test('your own car comes back after every job and getaway', async () => {
  pretendBrowser();
  const { activities } = await import('../src/ui/activities');
  const { map, world, scenery } = await gameWorld();
  const graph = new RoadGraph(map);
  const police = new Police(world, graph, POLICE, () => ({ sync() {}, dispose() {} }));
  const traffic = new Traffic(world, graph, CARS, () => ({ sync() {}, dispose() {} }));
  const car = new Car(world, CARS[0].stats, CARS[0].dims ?? { length: 4, width: 1.8, height: 1.5, wheelR: 0.4, wheelbase: 2.6, track: 0.7 });
  for (const c of CARS) c.dims ??= { length: 4.5, width: 1.9, height: 1.6, wheelR: 0.4, wheelbase: 2.7, track: 0.75 };
  car.place(0, 0, 1, 0);
  let loan: unknown = null, carried: unknown = null;
  const body = new THREE.Group();
  const jobs = activities({
    scene: new THREE.Scene(), map, graph, world, progress: clean({}), police, traffic, car: () => car,
    model: () => ({ body }) as never, save() {}, flow() {}, onStreet: (x, z) => scenery.grid.edgeDistance(x, z) < 1.5,
    lend: (l) => (loan = l), carry: (l) => (carried = l), changed() {}, addSpot() {},
    carVisual: () => ({ model: { body: new THREE.Group() } as never, sync() {}, dispose() {} }),
  });
  const clear = (how: string) => {
    assert.equal(jobs.active, false, how);
    assert.equal(loan, null, how);
    assert.equal(carried, null, how);
    assert.equal(traffic.siren, null, how);
    assert.equal(police.stars, 0, how);
    assert.equal(jobs.target, null, how);
  };
  for (const kind of JOB_KINDS)
    for (const end of ['stop', 'finish'] as const) {
      jobs.test(kind);
      assert.deepEqual(loan, JOB_CARS[kind]);
      jobs.frame(1 / 60, true, true);
      assert.equal(jobs.cars().length, kind === 'police' ? 1 : 0);
      jobs[end]();
      clear(`${kind} ${end}`);
    }
  for (let i = 0; i < 4; i++) {
    jobs.testLoot(i);
    assert.ok(jobs.active && carried && police.stars > 0 && loan === null);
    jobs.stop();
    clear('getaway stopped');
    jobs.testLoot(i);
    assert.equal(jobs.police('caught'), true);
    clear('getaway caught');
    jobs.testLoot(i);
    assert.equal(jobs.police('escaped'), true);
    assert.ok(jobs.active, 'still at the start: not away yet');
    car.place(car.body.translation().x + 200, 0, 1, 0);
    world.step();
    assert.equal(jobs.police('escaped'), true);
    clear('getaway escaped');
  }
  assert.equal(jobs.police('caught'), false, 'an ordinary chase stays the game’s own business');
  car.dispose();
});
