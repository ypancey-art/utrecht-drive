// Pies: they reach what you aim at, the number stays capped, a round starts, ends and can be left,
// and afterwards everyone goes back to what they were doing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Pies, aim, MAX_PIES, ROUND } from '../src/game/pies';
import { People } from '../src/game/people';
import { gameWorld } from './world';
import { RoadGraph } from '../src/game/roadGraph';

test('an aimed pie arrives, and there are never more than the cap', () => {
  const pies = new Pies();
  const target = { who: 'them', x: 9, y: 0, z: 2 };
  pies.throw(aim(0, 1.4, 0, 0, [target], 'me'));
  let hit = null;
  for (let i = 0; i < 180 && !hit; i++) hit = pies.step(1 / 60, [target], () => false)[0]?.hit ?? null;
  assert.equal(hit, target);
  for (let i = 0; i < 50; i++) pies.throw(aim(0, 1.4, 0, 0, [], 'me'));
  assert.equal(pies.list.length, MAX_PIES);
});

test('a round: throw, hit, others join, it ends or is left, and everyone walks on', async () => {
  const element = (): any => ({ setAttribute() {}, append() {}, addEventListener() {}, remove() {}, blur() {}, classList: { add() {}, remove() {}, toggle() {} }, style: {} });
  Object.assign(globalThis, { document: { getElementById: element, createElement: element, body: element(), documentElement: {} }, window: globalThis, addEventListener() {} });
  const { pieFight } = await import('../src/ui/pieFight');
  const { world, map } = await gameWorld();
  const g = new RoadGraph(map, false, (r) => r.kind === 'footway');
  const people = new People(g, g, () => ({ sync() {}, dispose() {} }), 0);
  const walker = { x: 300, y: 0.87, z: 100, heading: 0 } as never;
  const progress = { coins: 0 } as never as { coins: number };
  const fight = pieFight({ scene: new THREE.Scene(), world, people, progress: progress as never, save() {}, walker: () => walker, heroEmote() {}, stalls: [[0, 0]], free: () => true });
  const first = people.placeAt('walker', 306, 100, 0);
  fight.take();
  fight.throwPie();
  for (let i = 0; i < 90; i++) fight.update(1 / 60);
  assert.ok(fight.busy && first.held && fight.fighters.has(first), 'a hit starts the fight');
  assert.ok(fight.fighters.size >= 5 && fight.fighters.size <= 8, `${fight.fighters.size} in the fight`);
  for (let i = 0; i < 600; i++) {
    if (i % 40 === 0) fight.throwPie();
    fight.update(1 / 60);
  }
  assert.ok(fight.score > 0, 'scored');
  for (let i = 0; i < ROUND * 60; i++) fight.update(1 / 60);
  assert.ok(!fight.busy && progress.coins > 0);
  await new Promise((r) => setTimeout(r, 2600));
  assert.ok(people.list.every((p) => !p.held), 'everyone carries on');
  assert.ok(fight.start(null));
  fight.stop();
  await new Promise((r) => setTimeout(r, 30));
  assert.ok(!fight.busy && people.list.every((p) => !p.held));
});
