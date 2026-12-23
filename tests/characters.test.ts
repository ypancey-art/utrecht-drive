// Who you are: all characters can be built in all clothes and postures, are saved, and strange or
// missing values (an older game, another player) become the first one. And the speeds hang together.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { CHARACTERS, characterCode, characterFrom, crowd } from '../src/game/characters';
import { CLOTHES } from '../src/game/wardrobe';
import { clean } from '../src/game/progress';
import { Toon, type EmoteName, type Move } from '../src/art/toonPeople';
import * as S from '../src/game/speeds';

test('characters: at least eight, saved and repaired, and sent as a number', () => {
  assert.ok(CHARACTERS.length >= 8 && CHARACTERS.filter((c) => c.suit).length >= 3);
  assert.equal(new Set(CHARACTERS.map((c) => c.id)).size, CHARACTERS.length);
  for (const c of CHARACTERS) {
    assert.ok(c.nl && c.en);
    assert.equal(clean({ who: c.id }).who, c.id);
    assert.equal(characterFrom(characterCode(c.id)), c.id);
  }
  for (const bad of [undefined, null, 'nobody', 7, {}, '__proto__']) assert.equal(clean({ who: bad } as never).who, CHARACTERS[0].id);
  for (const bad of [undefined, -1, 99, 1.5, '3', NaN]) assert.equal(characterFrom(bad), CHARACTERS[0].id);
});

test('every character in every posture keeps its shape: no broken numbers, feet near the ground', () => {
  const moves: Move[] = [{ name: 'idle', t: 1 }, { name: 'talk', t: 1 }, { name: 'walk', phase: 1, run: 0 }, { name: 'walk', phase: 2, run: 1 }, { name: 'walk', phase: 1, run: 0, skip: true }, { name: 'ride', crank: 1 }, { name: 'ride', crank: 0, low: true }, { name: 'fall', t: 1 }, { name: 'sit', t: 1 }, { name: 'swing', t: 1 }, { name: 'slide', t: 1 }];
  const emotes: EmoteName[] = ['wave', 'five', 'dance', 'laugh', 'yes', 'throw', 'duck', 'idle'];
  for (const c of CHARACTERS) {
    const toon = new Toon(c, null, false);
    for (const m of moves) for (const e of [null, ...emotes]) {
      toon.pose(m, e && { name: e, t: 0.4 });
      assert.ok(toon.bones.every((b) => [b.rotation.x, b.rotation.y, b.rotation.z, b.position.y].every(Number.isFinite)), `${c.id} ${m.name} ${e}`);
    }
    const mesh = toon.root.getObjectByProperty('isSkinnedMesh', true) as THREE.SkinnedMesh;
    mesh.geometry.computeBoundingBox();
    const box = mesh.geometry.boundingBox!;
    assert.ok(box.min.y > -0.05 && box.min.y < 0.1 && box.max.y > 1.6 && box.max.y < 2.6, `${c.id} ${box.min.y} ${box.max.y}`);
    toon.dispose();
  }
});

test('clothes fit everybody: a hat on the head, other colours and shoes', () => {
  // Hats are drawn with shapes only, so this works without a browser.
  for (const c of CHARACTERS) {
    const toon = new Toon(c, null, false), plain = (toon.root.getObjectByProperty('isSkinnedMesh', true) as THREE.SkinnedMesh).geometry;
    for (const g of CLOTHES) {
      toon.dress(c, { hat: null, outfit: null, shoes: null, [g.slot]: g.id });
      const mesh = toon.root.getObjectByProperty('isSkinnedMesh', true) as THREE.SkinnedMesh;
      if (g.slot === 'hat') {
        const hat = toon.bones[2].children.at(-1)!;
        assert.ok(hat && !(hat instanceof THREE.Bone) && hat.position.y > 0.4 && hat.position.y < 1.2, `${c.id} ${g.id}`);
      } else assert.notEqual(mesh.geometry, plain, `${c.id} ${g.id} looks different`);
    }
    toon.dispose();
  }
});

test('the crowd is varied, and speeds are in a sensible order', () => {
  const all = crowd(36);
  assert.ok(new Set(all.map((f) => f.hair)).size >= 10 && new Set(all.map((f) => f.skin)).size >= 5 && new Set(all.map((f) => f.shirt)).size >= 7);
  assert.deepEqual(all, crowd(36));
  assert.ok(S.STROLL < S.JOG && S.JOG < S.WALK && S.WALK < S.PEDAL && S.PEDAL < S.PEDAL_HARD && S.PEDAL_HARD < S.RUN && S.RUN < 20);
});
