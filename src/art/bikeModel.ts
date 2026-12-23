// The scooter and the motorbike: low-poly, built from a few shared shapes, with a rider in a helmet.
import * as THREE from 'three';
import { groundOffset } from '../game/car';
import { garment, type Wear } from '../game/wardrobe';
import { hatMesh } from './wardrobeMeshes';
import type { CarSpec } from '../game/cars';
import type { CarModel } from './carModels';

const box = new THREE.BoxGeometry(1, 1, 1);
const ball = new THREE.SphereGeometry(0.5, 10, 8);
const wheel = new THREE.CylinderGeometry(1, 1, 1, 14).rotateX(Math.PI / 2);

export function buildBikeModel(spec: CarSpec, paint = 0): CarModel {
  if (spec.bike === 'city') return buildCityBike(spec, paint);
  const d = spec.dims!, sport = spec.bike === 'sport';
  const material = (color: number) => new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.15 });
  const body = material(paint || spec.colors[0]), dark = material(0x1d1f22), metal = material(0xb8bec4);
  const shirt = material(sport ? 0x2b2f36 : 0xe8702a), skin = material(0xe0ac84), jeans = material(0x35507a), helmet = material(0xf4f4f2);
  const all = [body, dark, metal, shirt, skin, jeans, helmet];

  /** Leans as a whole, around the line where the tyres touch the ground (y = 0 inside). */
  const lean = new THREE.Group();
  lean.position.y = -groundOffset(d.wheelR);
  const add = (parent: THREE.Object3D, shape: THREE.BufferGeometry, mat: THREE.Material, size: [number, number, number], x: number, y: number, z = 0, tilt = 0) => {
    const m = new THREE.Mesh(shape, mat);
    m.scale.set(...size);
    m.position.set(x, y, z);
    m.rotation.z = tilt;
    m.castShadow = true;
    parent.add(m);
    return m;
  };

  const r = d.wheelR, wx = sport ? 0.72 : 0.66; // the wheels you see (the physics ones are wider apart)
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
  const rider = new THREE.Group();
  lean.add(rider);
  add(rider, box, shirt, [0.28, 0.55, 0.38], -0.18, 1.12, 0, sport ? -0.6 : -0.15);
  const hx = sport ? 0.08 : -0.1, hy = sport ? 1.45 : 1.55;
  add(rider, ball, skin, [0.26, 0.28, 0.26], hx, hy);
  add(rider, ball, helmet, [0.38, 0.34, 0.36], hx - 0.02, hy + 0.07);
  add(rider, box, dark, [0.08, 0.1, 0.28], hx + 0.15, hy + 0.04); // visor
  for (const z of [-1, 1]) {
    add(rider, box, shirt, [0.48, 0.1, 0.1], 0.14, 1.12, z * 0.24, sport ? -0.25 : -0.35); // arm
    add(rider, box, jeans, [0.48, 0.14, 0.14], -0.06, 0.86, z * 0.16, 0.12); // upper leg
    add(rider, box, jeans, [0.12, 0.5, 0.12], 0.18, 0.6, z * 0.2, sport ? -0.35 : 0.15); // lower leg
  }

  // Behind the rider: where the egg or the animal rides along.
  const mount = new THREE.Group();
  mount.position.set(sport ? -0.72 : -0.68, 0.86, 0);
  mount.scale.setScalar(0.65);
  lean.add(mount);

  let roll = 0, spin = 0;
  return {
    body: new THREE.Group().add(lean),
    wheels: [0, 1, 2, 3].map(() => new THREE.Group()), // the bike draws its own two
    wheelOutset: 0,
    mount,
    seated: (on) => (rider.visible = on),
    dress: dresser(rider, shirt, hx - 0.02, hy + 0.22),
    animate(speed, steer) {
      const target = -Math.max(-0.6, Math.min(0.6, Math.atan((speed * speed * Math.tan(steer)) / (d.wheelbase * 9.81))));
      roll += (target - roll) * 0.15;
      lean.rotation.x = roll;
      front.rotation.y = steer;
      spin -= speed / 60 / r;
      for (const s of spinners) s.rotation.z = spin;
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
  const shirt = material(0xd94a3a), skin = material(0xe0ac84), jeans = material(0x35507a), hair = material(0x5a3a1f);
  const all = [frame, dark, metal, shirt, skin, jeans, hair];
  const lean = new THREE.Group();
  lean.position.y = -groundOffset(d.wheelR);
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

  const rider = new THREE.Group();
  lean.add(rider);
  strut(rider, shirt, 0.26, 0, -0.24, 1.0, -0.1, 1.45);
  add(rider, ball, skin, [0.27, 0.29, 0.27], -0.05, 1.67);
  add(rider, ball, hair, [0.3, 0.18, 0.3], -0.08, 1.77);
  for (const z of [-0.22, 0.22]) strut(rider, shirt, 0.09, z, -0.1, 1.35, 0.36, 1.08);
  const legs = [-0.12, 0.12].map((z) => [strut(rider, jeans, 0.13, z, 0, 0, 1, 0), strut(rider, jeans, 0.11, z, 0, 0, 1, 0), add(rider, box, dark, [0.18, 0.07, 0.1], 0, 0, z)]);
  /** Hip to foot with a knee in between, the foot on the pedal at this crank angle. */
  const pedal = (angle: number) =>
    legs.forEach(([thigh, shin, foot], i) => {
      const a = angle + i * Math.PI, hx = -0.24, hy = 0.97;
      const fx = -0.08 + Math.cos(a) * 0.15, fy = 0.38 + Math.sin(a) * 0.15;
      const dist = Math.min(0.83, Math.hypot(fx - hx, fy - hy));
      const out = Math.sqrt(0.42 ** 2 - (dist / 2) ** 2);
      const kx = (hx + fx) / 2 - ((fy - hy) / dist) * out, ky = (hy + fy) / 2 + ((fx - hx) / dist) * out;
      bar(thigh, hx, hy, kx, ky);
      bar(shin, kx, ky, fx, fy);
      foot.position.x = fx + 0.03;
      foot.position.y = fy;
    });
  pedal(0);

  const mount = new THREE.Group(); // the egg or animal rides on the carrier
  mount.position.set(-0.64, 0.8, 0);
  mount.scale.setScalar(0.55);
  lean.add(mount);

  let roll = 0, spin = 0, crank = 0;
  return {
    body: new THREE.Group().add(lean),
    wheels: [0, 1, 2, 3].map(() => new THREE.Group()),
    wheelOutset: 0,
    mount,
    seated: (on) => (rider.visible = on),
    dress: dresser(rider, shirt, -0.07, 1.83),
    animate(speed, steer) {
      const target = -Math.max(-0.3, Math.min(0.3, Math.atan((speed * speed * Math.tan(steer)) / (d.wheelbase * 9.81))));
      roll += (target - roll) * 0.15;
      lean.rotation.x = roll;
      front.rotation.y = steer;
      spin -= speed / 60 / r;
      for (const s of spinners) s.rotation.z = spin;
      if (Math.abs(speed) > 0.3) pedal((crank -= (speed / 60) * 1.7));
    },
    setPaint: (hex) => frame.color.setHex(hex || spec.colors[0]),
    setOpacity: (v) => {
      for (const m of all) (m.transparent = v < 1), (m.opacity = v);
    },
  };
}

/** Your hat on the rider's head, your colour on their back. */
function dresser(rider: THREE.Group, shirt: THREE.MeshStandardMaterial, x: number, y: number) {
  const usual = shirt.color.getHex();
  let hat: THREE.Object3D | null = null;
  return (wear: Wear) => {
    hat?.removeFromParent();
    hat = hatMesh(wear.hat, 0.4);
    hat.position.set(x, y, 0);
    rider.add(hat);
    shirt.color.setHex(garment(wear.outfit)?.color ?? usual);
  };
}
