// The room games with three players (and one who leaves): everyone ends up in the same round, it
// always ends, and nonsense or cheating messages change nothing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Party, parseMsg, ASK, COUNT, LENGTH, type Msg } from '../src/game/party';

const IDS = ['aaaaaaaaaa', 'bbbbbbbbbb', 'cccccccccc'];
function room() {
  const at = new Map(IDS.map((id, i) => [id, { x: i * 20, z: 0 }]));
  const gone = new Set<string>();
  const wire: [string, Msg][] = [];
  const players = IDS.map((id) => new Party(id, (m) => wire.push([id, parseMsg(JSON.parse(JSON.stringify(m)))!])));
  const deliver = () => {
    while (wire.length) {
      const [from, m] = wire.shift()!;
      for (const p of players) if (p.me !== from && !gone.has(p.me) && !gone.has(from)) p.handle(from, m);
    }
  };
  const run = (s: number) => {
    for (let i = 0; i < s * 10; i++) {
      for (const p of players) if (!gone.has(p.me)) p.update(0.1, (id) => (gone.has(id) ? null : at.get(id)!), () => true);
      deliver();
    }
  };
  const leave = (p: Party) => {
    gone.add(p.me);
    for (const o of players) if (!gone.has(o.me)) o.gone(p.me);
  };
  const start = (game: 'tag' | 'hide' | 'pie', gid: number) => {
    assert.ok(players[0].propose(game, [0, 0], gid));
    deliver();
    for (const p of players.slice(1)) p.answer(true);
    deliver();
    run(ASK + 1);
    assert.ok(players.every((p) => p.round?.game === game), 'all in the round');
    assert.equal(new Set(players.map((p) => p.round!.it)).size, 1, 'same "it"');
  };
  return { players, at, run, leave, start, deliver };
}

test('tag: passed on by touch, survives a leaver, ends on the clock', () => {
  const g = room();
  g.start('tag', 3); // 3 % 3: the starter is it
  const [a, b, c] = g.players;
  g.run(3);
  g.at.set(a.me, { x: g.at.get(b.me)!.x + 1, z: 0 });
  g.run(0.3);
  assert.ok(g.players.every((p) => p.round!.it === b.me), 'b is it');
  g.run(0.5);
  assert.equal(a.round!.it, b.me, 'no tagging straight back');
  g.leave(b);
  assert.equal(a.round!.it, c.round!.it);
  assert.ok([a.me, c.me].includes(a.round!.it));
  g.run(LENGTH.tag);
  assert.ok(!a.round && !c.round);
});

test('hide and seek: nobody is found during the count; finding all ends it; a leaving seeker too', () => {
  const g = room();
  g.start('hide', 0);
  const [a, b, c] = g.players;
  g.at.set(a.me, { x: 20, z: 1 });
  g.run(5);
  assert.equal(a.round!.found.size, 0);
  g.run(COUNT);
  assert.ok(a.round!.found.has(b.me) && c.round!.found.has(b.me));
  g.at.set(a.me, { x: 40, z: 1 });
  g.run(1);
  assert.ok(g.players.every((p) => !p.round), 'seeker found everyone');
  g.start('hide', 0);
  g.leave(a);
  assert.ok(!b.round && !c.round, 'no seeker, no game');
});

test('pie fight, an older client that never answers, and nobody waits for ever', () => {
  const g = room();
  const [a, b] = g.players;
  a.propose('pie', [0, 0], 5);
  g.deliver();
  b.answer(true); // the third never answers
  g.deliver();
  g.run(ASK + 1);
  assert.deepEqual(a.round!.players, [a.me, b.me]);
  a.hit(b.me);
  g.deliver();
  assert.equal(b.round!.score.get(a.me), 1);
  g.run(LENGTH.pie);
  assert.ok(!a.round && !b.round);
  // Asked, but the one who asked vanishes: the invitation and the waiting go away.
  a.propose('tag', [0, 0], 7);
  g.deliver();
  b.answer(true);
  g.leave(a);
  g.run(20);
  assert.ok(!b.busy && !b.invite);
});

test('nonsense and cheating change nothing', () => {
  for (const bad of [null, 5, {}, { k: 'go', gid: 1, players: ['x', 'y'] }, { k: 'invite', gid: 1, game: 'rob', at: [0, 0] }, { k: 'invite', gid: 1, game: 'tag', at: [1e9, 0] }, { k: 'it', gid: -1, it: IDS[0] }, { k: 'throw', gid: 1, v: [0, 0, 0, 999, 0, 0] }, { k: 'found', gid: 1, who: '<b>' }]) assert.equal(parseMsg(bad), null);
  const g = room();
  g.start('tag', 0);
  const [, b] = g.players;
  b.handle(IDS[2], { k: 'it', gid: 0, it: IDS[2] }); // not theirs to give
  b.handle(IDS[2], { k: 'found', gid: 0, who: IDS[1] });
  b.handle('dddddddddd', { k: 'it', gid: 0, it: IDS[1] });
  b.handle(IDS[2], { k: 'go', gid: 99, players: IDS });
  assert.equal(b.round!.it, IDS[0]);
});
