import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clean } from '../src/game/progress';
import { validNick } from '../src/game/nicknames';
import { ANIMALS } from '../src/game/eggs';

test('damaged or hand-edited saves are repaired, never trusted', () => {
  for (const raw of [null, 'x', 42, [], { upgrades: null }, { owned: 'x' }, { coins: 'abc', points: -5, topSpeed: Infinity }, { grade: 'zzz', carId: 'hyper' }, { upgrades: { compact: { engine: 99, paint: -1 }, evil: {} } }]) {
    const p = clean(raw);
    assert.ok(p.owned.includes('compact'));
    assert.ok(p.owned.includes(p.carId), 'the current car is always owned');
    for (const n of [p.coins, p.points, p.topSpeed]) assert.ok(Number.isFinite(n) && n >= 0);
    assert.ok(p.grade === null || typeof p.grade === 'string');
    for (const [id, u] of Object.entries(p.upgrades)) {
      assert.notEqual(id, 'evil');
      for (const v of [u.engine, u.tires, u.armour]) assert.ok(v >= 0 && v <= 3);
    }
  }
  const good = clean({ grade: 'g5', coins: 120, carId: 'sport', owned: ['compact', 'sport'], upgrades: { sport: { engine: 2, tires: 1, armour: 0, paint: 3 } }, missionsDone: ['m1'], points: 50, topSpeed: 140, built: ['railLoop'] });
  assert.equal(good.carId, 'sport');
  assert.equal(good.coins, 120);
  assert.equal(good.upgrades.sport.engine, 2);
  assert.deepEqual(good.built, ['railLoop']);
});

test('only nicknames from the word lists are accepted (no free text)', () => {
  assert.ok(validNick([0, 0]));
  for (const bad of ['Bad words', [0], [0, 1, 2], [-1, 0], [0, 999], [0.5, 1], ['0', '1'], null, { 0: 0, 1: 0 }]) assert.equal(validNick(bad), false);
});

test('saves from every earlier version of the game keep what was earned', () => {
  // The very first cars no longer exist: you keep your coins and grade and get the small car.
  const first = clean({ grade: 'g4', coins: 230, carId: 'taycan', owned: ['ev4', 'taycan'], upgrades: { taycan: { engine: 2, tires: 1, armour: 0, paint: 1 } }, missionsDone: ['market'] });
  assert.deepEqual([first.grade, first.coins, first.carId, first.owned, first.missionsDone], ['g4', 230, 'compact', ['compact'], ['market']]);
  assert.deepEqual([first.points, first.built, first.eggsFound, first.skyBest, first.raceBest, first.jobBest, first.homes], [0, [], [], [0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], []]);
  // City builder, then eggs, then sky tracks, races and jobs, then clothes and a character: only ever more.
  const builder = { grade: 'g6', coins: 90, carId: 'hyper', owned: ['compact', 'hyper'], upgrades: { hyper: { engine: 3, tires: 3, armour: 3, paint: 2 } }, missionsDone: [], points: 640, topSpeed: 201, built: ['railLoop'] };
  const eggs = { ...builder, eggsFound: [3, 1, 7], eggsHatched: 1, hatchMetres: 420, animals: { [ANIMALS[0]]: 1 }, rider: ANIMALS[0] };
  const races = { ...eggs, carId: 'motorbike', owned: ['compact', 'hyper', 'motorbike'], skyBest: [61.5, 0, 0], raceBest: [1, 3, 0, 0], jobBest: [4, 0, 2, 0], spots: ['a', 'b'] };
  const clothes = { ...races, clothes: [], wear: { hat: null, outfit: null, shoes: null }, who: 'noor' };
  for (const old of [builder, eggs, races, clothes]) {
    const p = clean(JSON.parse(JSON.stringify(old))) as unknown as Record<string, unknown>;
    for (const [k, v] of Object.entries(old)) assert.deepEqual(p[k], v, k);
    assert.deepEqual(clean(p), p as unknown as ReturnType<typeof clean>, 'saving and loading again changes nothing');
  }
});
