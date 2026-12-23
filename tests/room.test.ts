import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Broker } from './broker';
import { CEILING, HARD_EDGE, PLANE } from '../src/game/flight';
import { Room, type RoomEvents, type MyInfo } from '../src/net/room';

const g = globalThis as unknown as Record<string, unknown>;
g.window = globalThis;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const info = (car = 'compact'): MyInfo => ({ nick: [1, 2], car, paint: 0 });
function listener() {
  const log: string[] = [];
  const on: RoomEvents = {
    join: (p) => log.push('join ' + p.id), info: (p) => log.push('info ' + p.car), leave: (id) => log.push('leave ' + id),
    pose: () => log.push('pose'), stunt: () => log.push('stunt'), closed: () => log.push('closed'), game: () => log.push('game'),
  };
  return { log, on };
}

test('a room: two players see each other, news arrives in order, and a goodbye is final', async () => {
  const broker = new Broker();
  g.WebSocket = broker.socket();
  const a = listener(), b = listener();
  const host = await Room.create(info(), a.on), guest = await Room.join(host.code, info(), b.on);
  await sleep(50);
  assert.deepEqual(a.log, ['join ' + guest.myId]);
  assert.deepEqual(b.log, ['join ' + host.myId]);
  // Trying on ten cars in the garage: the others get the last one, not ten rebuilds.
  a.log.length = 0;
  for (let i = 0; i < 10; i++) guest.setInfo(info(i === 9 ? 'sport' : 'compact'));
  await sleep(700);
  assert.equal(a.log.at(-1), 'info sport');
  assert.ok(a.log.length <= 2, `${a.log.length} messages`);
  // News and straight away gone: no ghost may stay behind.
  guest.setInfo(info('compact'));
  guest.leave();
  await sleep(300);
  assert.equal(host.players.size, 0);
  assert.equal(a.log.filter((l) => l.startsWith('leave')).length, 1);
  assert.equal(a.log.at(-1), 'leave ' + guest.myId);
  host.leave();
  await sleep(20);
  assert.equal(broker.retained.size, 0, 'nothing stays behind on the relay');
});

test('a room: others hear that you fly, a made-up aircraft is dropped, and every flight fits the rules for places', async () => {
  const broker = new Broker();
  g.WebSocket = broker.socket();
  const a = listener(), b = listener();
  const seen: number[][] = [];
  a.on.pose = (_, p) => seen.push(p as unknown as number[]);
  const host = await Room.create(info(), a.on), guest = await Room.join(host.code, info(), b.on);
  await sleep(50);
  const me = () => host.players.get(guest.myId)!;
  guest.setInfo({ ...info('scooter'), foot: true, fly: 2 });
  await sleep(700);
  assert.deepEqual([me().foot, me().fly], [true, 2]);
  guest.setInfo({ ...info('scooter'), foot: true, fly: 9 });
  await sleep(700);
  assert.deepEqual([me().foot, me().fly], [true, undefined]);
  // The furthest, highest and fastest an aircraft can be.
  const pose = [HARD_EDGE, CEILING + 6, -HARD_EDGE, 0, 0, 0, 1, -PLANE.turbo, 0.9] as unknown as Parameters<Room['setPose']>[0];
  guest.setPose(pose);
  await sleep(300);
  assert.ok(seen.length > 0, 'the others do not get the pose of an aircraft');
  guest.leave();
  host.leave();
  await sleep(20);
});

test('a room: someone who keeps sending news or stunts is slowed down', async () => {
  g.WebSocket = new Broker().socket();
  const a = listener();
  const host = await Room.create(info(), a.on), guest = await Room.join(host.code, info(), listener().on);
  await sleep(50);
  a.log.length = 0;
  const send = (topic: string, data: unknown) => (guest as unknown as { send(t: string, d: unknown, r?: boolean): Promise<void> }).send(topic, data);
  for (let i = 0; i < 60; i++) await send('s/' + guest.myId, { p: 5 }).catch(() => {});
  await sleep(100);
  assert.ok(a.log.length <= 8, `${a.log.length} got through`);
  guest.leave();
  host.leave();
});

test('a room: a line that drops while connecting ends in an error, not in a locked menu', async () => {
  const broker = new Broker();
  g.WebSocket = broker.socket();
  const a = listener(), making = Room.create(info(), a.on);
  making.catch(() => {});
  while (!broker.clients.size) await sleep(20);
  await sleep(100);
  for (const c of [...broker.clients]) c.close();
  await assert.rejects(making);
  assert.deepEqual(a.log, [], 'no "room closed" for a room you never had');
  // A relay that never answers.
  broker.mute = true;
  await assert.rejects(Room.join('ABC234', info(), a.on), /timeout|closed/);
  assert.equal(broker.clients.size, 0, 'and the line is hung up');
});
