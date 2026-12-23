// The scooter and the motorbike: low-poly, built from a few shared shapes, with you as the rider.
import * as THREE from 'three';
import { groundOffset } from '../game/car';
import { bendLean, type BikeRide } from '../game/bike';
import { characterById } from '../game/characters';
import type { Wear } from '../game/wardrobe';
import { Toon } from './toonPeople';
import type { CarDims, CarSpec } from '../game/cars';
import type { CarModel } from './carModels';

const box = new THREE.BoxGeometry(1, 1, 1);
const ball = new THREE.SphereGeometry(0.5, 10, 8);
const wheel = new THREE.CylinderGeometry(1, 1, 1, 14).rotateX(Math.PI / 2);

/** What the physics says about the ride (game/bike.ts). The picture adds nothing of its own. */
export type RidePose = Pick<BikeRide, 'lean' | 'wheelie' | 'dive' | 'foot' | 'front' | 'rear'>;

/**
 * The joints of a bike, from the outside in: standing on the line where the tyres touch, leaning
 * around that line, front wheel up around the back wheel, and the front fork pressed in.
 * `frame` holds everything else (y = 0 is the ground, wheels at x = -wx and wx).
 */
function makeRig(d: CarDims, wx: number) {
  const root = new THREE.Group(), stand = new THREE.Group(), lean = new THREE.Group(), pop = new THREE.Group(), press = new THREE.Group(), frame = new THREE.Group();
  root.add(stand);
  stand.add(lean);
  lean.name = 'lean';
  lean.add(pop);
  pop.position.x = -wx;
  pop.add(press);
  press.position.y = d.wheelR;
  press.add(frame);
  frame.position.set(wx, -d.wheelR, 0);
  const rest = -groundOffset(d.wheelR);
  let roll = 0, last = 0;
  /** `wheel`: the front wheel, which stays down when the fork is pressed in. */
  const set = (pose: RidePose, wheel: THREE.Object3D) => {
    stand.position.y = (pose.front + pose.rear) / 2;
    stand.rotation.z = Math.atan2(pose.front - pose.rear, d.wheelbase);
    lean.rotation.x = pose.lean;
    pop.rotation.z = pose.wheelie;
    press.rotation.z = -pose.dive;
    wheel.position.y = d.wheelR + 2 * wx * Math.sin(pose.dive);
  };
  /** Other players, of whom we only get speed and steering: the same sum for the lean. */
  const guess = (speed: number, steer: number, dt: number): RidePose => {
    const foot = Math.abs(speed) < 0.4 ? 1 : 0;
    roll += ((foot ? -0.12 : bendLean(speed, steer, d.wheelbase)) - roll) * Math.min(1, dt * 9);
    return { lean: roll, wheelie: 0, dive: 0, foot, front: rest, rear: rest };
  };
  /** The handlebar turns in the bend, a touch the other way while the bike tips in. */
  const bar = (steer: number, leanNow: number, dt: number) => {
    const tip = dt > 0 ? (leanNow - last) / dt : 0;
    last = leanNow;
    return steer + Math.max(-0.12, Math.min(0.12, tip * 0.05));
  };
  return { root, frame, set, guess, bar };
}

export function buildBikeModel(spec: CarSpec, paint = 0): CarModel {
  if (spec.bike === 'city') return buildCityBike(spec, paint);
  const d = spec.dims!, sport = spec.bike === 'sport';
  const material = (color: number) => new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.15 });
  const body = material(paint || spec.colors[0]), dark = material(0x1d1f22), metal = material(0xb8bec4);
    const all: THREE.Material[] = [body, dark, metal];

  const add = (parent: THREE.Object3D, shape: THREE.BufferGeometry, mat: THREE.Material, size: [number, number, number], x: number, y: number, z = 0, tilt = 0) => {
    const m = new THREE.Mesh(shape, mat);
    m.scale.set(...size);
    m.position.set(x, y, z);
    m.rotation.z = tilt;
    m.castShadow = true;
    parent.add(m);
    return m;
  };

  const r = d.wheelR, wx = sport ? 0.72 : 0.66; // the wheels you see (the physics ones are further apart)
  const rig = makeRig(d, wx), lean = rig.frame;
  const front = new THREE.Group(); // turns when steering
  front.position.x = wx;
  lean.add(front);
  const spinners = [-wx, 0].map((x, i) => {
    const g = new THREE.Group();
    g.position.set(x, r, 0);
    add(g, wheel, dark, [r, r, 0.14], 0, 0);
    add(g, box, metal, [r * 1.3, 0.05, 0.16], 0, 0); // a spoke, so you see it turn
    (i ? front : lean).add(g);
    return g;
  });
  for (const z of [-0.09, 0.09]) add(front, box, metal, [0.05, 0.75, 0.05], -0.1, 0.62, z, 0.3); // fork
  add(front, box, dark, [0.07, 0.07, 0.62], -0.22, 1.0); // handlebar
  add(front, ball, metal, [0.16, 0.18, 0.2], -0.1, 0.92); // lamp

  if (sport) {
    add(lean, box, dark, [0.7, 0.3, 0.26], 0, 0.42); // engine
    add(lean, ball, body, [0.7, 0.42, 0.42], 0.15, 0.74); // tank
    add(lean, box, body, [0.36, 0.42, 0.36], 0.45, 0.66, 0, -0.5); // fairing
    add(lean, box, dark, [0.55, 0.12, 0.26], -0.3, 0.74); // seat
    add(lean, box, body, [0.45, 0.16, 0.24], -0.7, 0.8, 0, -0.35); // tail
    add(lean, box, metal, [0.6, 0.09, 0.09], -0.55, 0.34, 0.18, -0.12); // exhaust
  } else {
    add(lean, box, dark, [0.55, 0.09, 0.36], 0.15, 0.27); // floorboard
    add(lean, box, body, [0.12, 0.7, 0.42], 0.45, 0.62, 0, 0.28); // front shield
    add(lean, ball, body, [0.8, 0.5, 0.44], -0.45, 0.55); // rear body
    add(lean, box, dark, [0.65, 0.11, 0.3], -0.38, 0.83); // seat
    add(front, box, body, [0.34, 0.12, 0.2], 0, 2 * r + 0.06); // mudguard
  }

  // The rider: sits on the seat, hands on the handlebar.
  const rider = makeRider(all, -0.3, 0.4);
  rider.toon.pose({ name: 'ride', crank: 0, low: true });
  lean.add(rider.group);

  // Behind the rider: where the egg or the animal rides along.
  const mount = new THREE.Group();
  mount.position.set(sport ? -0.72 : -0.68, 0.86, 0);
  mount.scale.setScalar(0.65);
  lean.add(mount);

  let spin = 0, footed = false;
  return {
    body: rig.root,
    wheels: [0, 1, 2, 3].map(() => new THREE.Group()), // the bike draws its own two
    wheelOutset: 0,
    mount,
    seated: (on) => (rider.group.visible = on),
    dress: rider.dress,
    animate(speed, steer, dt = 1 / 60, ride) {
      const pose = ride ?? rig.guess(speed, steer, dt);
      rig.set(pose, spinners[1]);
      front.rotation.y = rig.bar(steer, pose.lean, dt);
      spin -= (speed * dt) / r;
      for (const s of spinners) s.rotation.z = spin;
      if (pose.foot > 0.01 || footed) rider.toon.pose({ name: 'ride', crank: 0, low: true, foot: pose.foot });
      footed = pose.foot > 0.01;
    },
    setPaint: (hex) => body.color.setHex(hex || spec.colors[0]),
    setOpacity: (v) => {
      for (const m of all) (m.transparent = v < 1), (m.opacity = v);
    },
  };
}

/** A Dutch city bike with a rider whose legs go round with the pedals. */
function buildCityBike(spec: CarSpec, paint: number): CarModel {
  const d = spec.dims!;
  const material = (color: number) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.15 });
  const frame = material(paint || spec.colors[0]), dark = material(0x1d1f22), metal = material(0xb8bec4);
    const all: THREE.Material[] = [frame, dark, metal];
  const add = (parent: THREE.Object3D, shape: THREE.BufferGeometry, mat: THREE.Material, size: [number, number, number], x: number, y: number, z = 0, tilt = 0) => {
    const m = new THREE.Mesh(shape, mat);
    m.scale.set(...size);
    m.position.set(x, y, z);
    m.rotation.z = tilt;
    m.castShadow = true;
    parent.add(m);
    return m;
  };
  /** A bar from (ax, ay) to (bx, by). */
  const bar = (m: THREE.Mesh, ax: number, ay: number, bx: number, by: number) => {
    m.position.set((ax + bx) / 2, (ay + by) / 2, m.position.z);
    m.scale.x = Math.hypot(bx - ax, by - ay);
    m.rotation.z = Math.atan2(by - ay, bx - ax);
    return m;
  };
  const strut = (parent: THREE.Object3D, mat: THREE.Material, w: number, z: number, ax: number, ay: number, bx: number, by: number) =>
    bar(add(parent, box, mat, [1, w, w], 0, 0, z), ax, ay, bx, by);

  const r = d.wheelR, wx = 0.56;
  const rig = makeRig(d, wx), lean = rig.frame;
  const front = new THREE.Group();
  front.position.x = wx;
  lean.add(front);
  const tyre = new THREE.TorusGeometry(r - 0.03, 0.03, 6, 20);
  const spinners = [-wx, 0].map((x, i) => {
    const g = new THREE.Group();
    g.position.set(x, r, 0);
    g.add(new THREE.Mesh(tyre, dark));
    add(g, box, metal, [r * 1.8, 0.02, 0.02], 0, 0);
    add(g, box, metal, [0.02, r * 1.8, 0.02], 0, 0);
    (i ? front : lean).add(g);
    return g;
  });
  strut(front, frame, 0.05, 0, 0, r, -0.14, 0.98);
  add(front, box, dark, [0.05, 0.05, 0.56], -0.18, 1.04);
  add(front, ball, metal, [0.11, 0.11, 0.11], -0.06, 0.9); // lamp
  add(front, ball, metal, [0.09, 0.06, 0.09], -0.16, 1.09, 0.18); // bell
  strut(lean, frame, 0.05, 0, -0.56, r, -0.08, 0.36); // to the pedals
  strut(lean, frame, 0.05, 0, -0.08, 0.36, -0.24, 0.86); // saddle tube
  strut(lean, frame, 0.05, 0, -0.08, 0.36, 0.44, 0.82); // down tube
  strut(lean, frame, 0.04, 0, -0.56, r, -0.2, 0.74);
  add(lean, box, dark, [0.26, 0.05, 0.13], -0.26, 0.9); // saddle
  add(lean, box, dark, [0.34, 0.04, 0.2], -0.6, 0.74); // carrier

  const rider = makeRider(all, -0.26, 0.47);
  lean.add(rider.group);
  const pedal = (crank: number, foot = 0) => rider.toon.pose({ name: 'ride', crank, foot });
  pedal(0);

  const mount = new THREE.Group(); // the egg or animal rides on the carrier
  mount.position.set(-0.64, 0.8, 0);
  mount.scale.setScalar(0.55);
  lean.add(mount);

  let spin = 0, crank = 0, footed = false;
  return {
    body: rig.root,
    wheels: [0, 1, 2, 3].map(() => new THREE.Group()),
    wheelOutset: 0,
    mount,
    seated: (on) => (rider.group.visible = on),
    dress: rider.dress,
    animate(speed, steer, dt = 1 / 60, ride) {
      const pose = ride ?? rig.guess(speed, steer, dt);
      rig.set(pose, spinners[1]);
      front.rotation.y = rig.bar(steer, pose.lean, dt);
      spin -= (speed * dt) / r;
      for (const s of spinners) s.rotation.z = spin;
      if (Math.abs(speed) > 0.3 || pose.foot > 0.01 || footed) pedal((crank -= speed * dt * 1.7), pose.foot);
      footed = pose.foot > 0.01;
      if (Math.abs(speed) > 0.3) pedal((crank -= (speed / 60) * 1.7));
    },
    setPaint: (hex) => frame.color.setHex(hex || spec.colors[0]),
    setOpacity: (v) => {
      for (const m of all) (m.transparent = v < 1), (m.opacity = v);
    },
  };
}

/** Whoever you are, sitting at (x, y) with your own clothes on. */
function makeRider(materials: THREE.Material[], x: number, y: number) {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  materials.push(mat);
  const toon = new Toon(characterById(null), null, true, mat);
  const group = new THREE.Group().add(toon.root);
  group.position.set(x, y, 0);
  return { toon, group, dress: (wear: Wear, who: string) => toon.dress(characterById(who), wear) };
}
