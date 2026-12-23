// Riding on two wheels: lean, landings and falls (scooter, motorbike, bicycle).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { gameWorld } from './world';
import { pad, spec } from './flat';
import { attitude, crossings, DEG, groundAt, rideOver } from './dyke';
import { Car } from '../src/game/car';
import { BICYCLE, type CarSpec } from '../src/game/cars';
import { bendLean, FALL_TIME, mapGround, setSafeGround } from '../src/game/bike';
import { buildBikeModel } from '../src/art/bikeModel';
import * as THREE from 'three';

const KINDS = [spec('scooter'), spec('motorbike'), BICYCLE];
const go = { throttle: 1, steer: 0, handbrake: false }, idle = { ...go, throttle: 0 };
const make = (world: RAPIER.World, s: CarSpec) => new Car(world, s.stats, s.dims!);
const block = (world: RAPIER.World, x: number, y: number, z: number, hx: number, hy: number, hz: number, pitch = 0, roll = 0) => {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(roll, 0, pitch));
  return world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z).setRotation(q));
};
const upright = (car: Car) => { const q = car.body.rotation(); return 1 - 2 * (q.x * q.x + q.z * q.z); };
/** Watches for a fall: how long it took, and whether the bike ends upright. */
function untilUp(world: RAPIER.World, car: Car, most = 5) {
  let t = 0;
  while (!car.fallen && t < most) car.update(idle, 1 / 60), world.step(), (t += 1 / 60);
  assert.ok(car.fallen, 'no fall');
  let down = 0;
  while (car.fallen && down < 4) car.update(go, 1 / 60), world.step(), (down += 1 / 60);
  return down;
}

test('bends lean by exactly what the bend needs, and nobody falls', async () => {
  const world = await pad();
  for (const s of KINDS)
    for (const v of [5, 10, s.stats.maxSpeed])
      for (const side of [1, -1]) {
        const car = make(world, s);
        car.place(0, 0, 1, 0);
        car.limit = { speed: v, pull: 6 };
        car.body.setLinvel({ x: v, y: 0, z: 0 }, true);
        let jump = 0, was = 0;
        for (let i = 0; i < 240; i++) {
          car.update({ ...go, steer: i > 30 ? side : 0 }, 1 / 60);
          world.step();
          jump = Math.max(jump, Math.abs(car.ride!.lean - was));
          was = car.ride!.lean;
          assert.ok(!car.fallen, `${s.id} fell in a bend at ${v}`);
          assert.ok(upright(car) > 0.98);
        }
        const l = car.body.linvel(), speed = Math.hypot(l.x, l.z), need = Math.atan((-speed * car.body.angvel().y) / 9.81);
        assert.ok(Math.abs(car.ride!.lean - need) * DEG < 3, `${s.id} at ${v}: leans ${car.ride!.lean * DEG}, needs ${need * DEG}`);
        assert.ok(Math.abs(bendLean(car.speed, car.wheelState(0).steering, s.dims!.wheelbase) - need) * DEG < 6, 'other players see something else');
        assert.ok(Math.abs(need) * DEG < 49 && need * side > 0 && jump * DEG < 7, `need ${need * DEG} jump ${jump * DEG}`);
        car.dispose();
      }
});

test('kerbs, slopes and a clipped ramp at normal speed do not throw anyone off', async () => {
  for (const s of KINDS)
    for (const [name, build] of Object.entries({
      kerb: (w: RAPIER.World) => block(w, 45, 0.07, 14, 60, 0.07, 12),
      along: (w: RAPIER.World) => block(w, 60, 0.1, 10, 60, 0.1, 10),
      ramp: (w: RAPIER.World) => block(w, 30, 0.6, 0, 6, 0.3, 4, 0.25),
      side: (w: RAPIER.World) => block(w, 60, 0, 0, 50, 0.5, 15, 0, 0.12),
    })) {
      const world = await pad();
      build(world);
      world.step();
      const car = make(world, s), v = Math.min(14, s.stats.maxSpeed), a = name === 'kerb' ? 0.4 : 0;
      car.place(0, 0, Math.cos(a), Math.sin(a));
      car.limit = { speed: v, pull: 6 };
      car.body.setLinvel({ x: v * Math.cos(a), y: 0, z: v * Math.sin(a) }, true);
      for (let i = 0; i < 300; i++) {
        car.update(go, 1 / 60);
        world.step();
        assert.ok(!car.fallen, `${s.id} fell: ${name} ${car.ride!.fall?.cause}`);
      }
      world.free();
    }
});

test('the picture shows exactly what the physics says, with both tyres on the ground', async () => {
  const world = await pad();
  for (const s of KINDS) {
    const car = make(world, s), model = buildBikeModel(s);
    car.place(0, 0, 1, 0);
    for (let i = 0; i < 400; i++) {
      car.update({ ...go, throttle: i > 330 ? -1 : 1, steer: i > 120 ? 1 : 0 }, 1 / 60);
      world.step();
      model.animate!(car.speed, car.wheelState(0).steering, 1 / 60, car.ride!);
      const p = car.body.translation(), r = car.body.rotation();
      model.body.position.set(p.x, p.y, p.z);
      model.body.quaternion.set(r.x, r.y, r.z, r.w);
      model.body.updateMatrixWorld(true);
      const lean = model.body.getObjectByName('lean')!;
      assert.equal(lean.rotation.x, car.ride!.lean);
      if (i < 60 || car.ride!.wheelie > 0.01) continue;
      for (const x of [-0.6, 0.6]) {
        const y = lean.localToWorld(new THREE.Vector3(x, 0, 0)).y;
        assert.ok(Math.abs(y) < 0.07, `${s.id} tyre ${y.toFixed(3)} m off the ground at ${i}`);
      }
    }
    car.dispose();
  }
});

test('a hard hit is a real fall that ends upright, near by, facing free road', async () => {
  for (const s of KINDS) {
    const world = await pad();
    block(world, 40, 3, 0, 1, 3, 20);
    world.step();
    const car = make(world, s), v = Math.min(24, s.stats.maxSpeed);
    car.place(20, 0, 1, 0);
    car.body.setLinvel({ x: v, y: 0, z: 0 }, true);
    const down = untilUp(world, car, 3);
    assert.ok(down <= Math.max(FALL_TIME.motor, FALL_TIME.bicycle) + 0.1, `${down} s`);
    const p = car.body.translation(), q = car.body.rotation();
    assert.ok(upright(car) > 0.99 && Math.hypot(p.x - 38, p.z) < 12 && p.x < 39);
    const facing = new THREE.Vector3(1, 0, 0).applyQuaternion(new THREE.Quaternion(q.x, q.y, q.z, q.w));
    assert.ok(facing.x < 0.5, 'still facing the wall');
    for (let i = 0; i < 90; i++) car.update(go, 1 / 60), world.step();
    assert.ok(!car.fallen && car.speed > 3, 'did not ride on');
    // A gentle bump is just a bump.
    const soft = make(world, s);
    soft.place(30, 5, 1, 0);
    soft.limit = { speed: 5, pull: 6 };
    soft.body.setLinvel({ x: 5, y: 0, z: 0 }, true);
    for (let i = 0; i < 200; i++) soft.update(go, 1 / 60), world.step(), assert.ok(!soft.fallen);
    world.free();
  }
});

test('landings are judged against the slope: upright rides on, side, back or nose falls', async () => {
  for (const slope of [0, 17 / DEG])
    for (const s of KINDS) {
      const world = await pad();
      block(world, 0, 0, 0, 40, 0.5, 40, -slope); // downhill towards +x
      world.step();
      const land = (roll: number, pitch: number, heading = 0) => {
        const car = make(world, s), n = new THREE.Vector3(Math.sin(slope), Math.cos(slope), 0);
        // Turned by (heading, pitch, roll) seen from the slope.
        const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), n)
          .multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(roll / DEG, heading / DEG, pitch / DEG, 'YZX')));
        const g = groundAt(world, 0, 0)!.y;
        car.place(0, 0, 1, 0, g + 1.6);
        car.body.setRotation(q, true);
        car.body.setLinvel({ x: 9 * Math.cos(slope), y: -9 * Math.sin(slope) - 2, z: 0 }, true);
        // (Keep the attitude: this is about the landing, not about levelling out in the air.)
        let fell = '', between = 0;
        for (let i = 0; i < 150; i++) {
          car.update({ ...idle, handbrake: !car.grounded && i < 40 }, 1 / 60);
          world.step();
          if (car.ride!.fall) fell ||= car.ride!.fall.cause;
          else if (attitude(world, car).tilt > 50 && car.grounded) between += 1 / 60;
        }
        assert.ok(between < 0.2, `${s.id} ${roll}/${pitch}: ${between} s in between`);
        assert.ok(!car.fallen && upright(car) > 0.9, `${s.id} ${roll}/${pitch}: not upright again`);
        car.dispose();
        return fell;
      };
      const name = `${s.id} on ${Math.round(slope * DEG)} deg`;
      for (const [roll, pitch] of [[0, 0], [20, 0], [-20, 0], [0, 25], [0, -25]]) assert.equal(land(roll, pitch), '', `${name}: ${roll}/${pitch}`);
      for (const [roll, pitch] of [[60, 0], [-60, 0], [90, 0], [180, 0], [150, 0], [0, -75], [0, 75]]) assert.notEqual(land(roll, pitch), '', `${name}: ${roll}/${pitch} rode on`);
      assert.equal(land(0, 0, 90), 'skid', name);
      world.free();
    }
});

test('a finished flip lands on the wheels, an unfinished one does not', async () => {
  const world = await pad();
  for (const s of [spec('scooter'), spec('motorbike')])
    for (const finish of [true, false]) {
      const car = make(world, s);
      car.place(0, 0, 1, 0, finish ? 9 : 2.5);
      car.body.setLinvel({ x: 12, y: finish ? 5 : 2, z: 0 }, true);
      let turned = 0, fell = false;
      for (let i = 0; i < 260; i++) {
        const flip = !car.grounded && turned < 305 / DEG && !fell;
        car.update({ ...idle, throttle: flip ? 1 : 0, handbrake: flip }, 1 / 60);
        world.step();
        if (!car.fallen) turned += Math.abs(car.body.angvel().z) / 60;
        fell ||= car.fallen;
      }
      assert.equal(fell, !finish, `${s.id} ${finish ? 'finished' : 'unfinished'}, turned ${Math.round(turned * DEG)}`);
      car.dispose();
    }
});

test('over the railway dyke: hops land on the wheels, bad landings are falls and end off the rails', async () => {
  const w = await gameWorld(), ground = mapGround(w.map, w.water, w.scenery.grid);
  setSafeGround(ground);
  const over = [0, 25, 50].flatMap((a) => crossings(w, a, 6));
  assert.ok(over.length >= 15, `${over.length} crossings`);
  for (const s of KINDS)
    for (const [name, part] of [['low', 0.45], ['normal', 0.7], ['full', 1]] as const) {
      const count = { clean: 0, falls: 0, flipFalls: 0, flipClean: 0 };
      for (const flip of [false, true])
        for (const c of over) {
          let between = 0, down = 0, fell = false;
          const r = rideOver(w.world, s, c, s.stats.maxSpeed * part, (_, car) => ({ ...go, handbrake: flip && !car.grounded }), (car) => {
            if (car.fallen) (down += 1 / 60), (fell = true);
            else {
              if (down) {
                const p = car.body.translation(), g = groundAt(w.world, p.x, p.z, p.y + 0.5)!;
                assert.ok(g.up > 0.97 && ground.ok(p.x, g.y, p.z) && upright(car) > 0.95, `${s.id}: bad spot ${p.x.toFixed(0)},${p.y.toFixed(1)},${p.z.toFixed(0)}`);
                assert.ok(down < 2.1, `${s.id} down for ${down} s`);
              }
              down = 0;
              const touching = car.grounded || (attitude(w.world, car).tilt > 50 && Math.abs(car.body.linvel().y) < 0.5);
              between = touching && attitude(w.world, car).tilt > 50 ? between + 1 / 60 : 0;
              assert.ok(between < 0.4, `${s.id} hangs in between`);
            }
          });
          r.car.dispose();
          if (flip) fell ? count.flipFalls++ : count.flipClean++;
          else fell ? count.falls++ : count.clean++;
        }
      console.log(`dyke ${s.id} ${name} (${Math.round(s.stats.maxSpeed * part * 3.6)} km/h): no tricks ${count.clean} clean, ${count.falls} falls; holding a flip all the way ${count.flipClean} clean, ${count.flipFalls} falls`);
      assert.ok(count.clean / over.length > 0.7, `${s.id} ${name}: only ${count.clean} of ${over.length} clean`);
      if (s !== BICYCLE) assert.ok(count.flipFalls / over.length > 0.4, `${s.id} ${name}: failed flips ride on`);
    }
});
