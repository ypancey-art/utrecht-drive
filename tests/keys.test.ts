// The key table: no key means two things at once, everything has both languages, and shortcuts keep
// quiet while a screen is open, while you type, and with Ctrl, Cmd or Alt.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { KEYS, isKey, keyNames, pressed, shortcut, type Situation } from '../src/game/keys';

const press = (code: string, key: string, more = {}) => ({ code, key, ctrlKey: false, metaKey: false, altKey: false, repeat: false, ...more });
const EVERYWHERE: Situation[] = ['car', 'bike', 'foot', 'inside', 'fly'];

test('no key does two things in one situation, and every key is explained in both languages', () => {
  for (const now of EVERYWHERE) {
    const codes = KEYS.filter((k) => k.when.includes(now)).flatMap((k) => k.codes);
    assert.equal(new Set(codes).size, codes.length, `${now}: ${codes.filter((c, i) => codes.indexOf(c) !== i)}`);
  }
  for (const k of KEYS) {
    assert.ok(k.nl.length > 3 && k.en.length > 3 && k.icon && k.when.length, k.id);
    for (const lang of ['nl', 'en'] as const) assert.ok(keyNames(k.id, lang).every((n) => n.length), k.id);
  }
  assert.equal(new Set(KEYS.map((k) => k.id)).size, KEYS.length);
});

test('shortcuts: by situation, never on a screen, while typing, held down or with Ctrl', () => {
  assert.equal(shortcut(press('KeyG', 'g'), 'car', false), 'garage');
  assert.equal(shortcut(press('KeyG', 'g'), 'inside', false), null);
  assert.equal(shortcut(press('Space', ' '), 'car', false), 'handbrake');
  assert.equal(shortcut(press('Space', ' '), 'bike', false), 'bell');
  assert.equal(shortcut(press('Space', ' '), 'foot', false), 'jump');
  assert.equal(shortcut(press('KeyF', 'f'), 'fly', false), 'pie');
  assert.equal(shortcut(press('KeyF', 'f'), 'foot', false), 'throw');
  assert.equal(shortcut(press('Slash', '?'), 'car', false), 'help');
  for (const k of KEYS) for (const code of k.codes) assert.equal(shortcut(press(code, code.startsWith('Key') ? code.slice(3).toLowerCase() : code), k.when[0], true), null, `${k.id} on a screen`);
  for (const bad of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }, { repeat: true }, { target: { tagName: 'INPUT' } }]) assert.equal(shortcut(press('KeyM', 'm', bad), 'car', false), null);
});

test('other keyboards: driving by place, the rest by letter', () => {
  // AZERTY: M is where our semicolon is; the comma is where our M is; A is where our Q is.
  assert.ok(isKey(press('Semicolon', 'm'), 'map') && !isKey(press('KeyM', ','), 'map'));
  assert.ok(isKey(press('KeyW', 'z'), 'gas') && !isKey(press('KeyQ', 'a'), 'left'));
  assert.equal(pressed(press('KeyM', 'ь')), 'KeyM'); // Russian: by place
  assert.deepEqual(keyNames('gas', 'nl', new Map([['KeyW', 'z']])), ['↑', 'Z']);
  assert.deepEqual(keyNames('gas', 'en'), ['↑', 'W']);
});
