// The scooter and the motorbike: low-poly, built from a few shared shapes, with a rider in a helmet.
import * as THREE from 'three';
import { groundOffset } from '../game/car';
import type { CarSpec } from '../game/cars';
import type { CarModel } from './carModels';

const box = new THREE.BoxGeometry(1, 1, 1);
const ball = new THREE.SphereGeometry(0.5, 10, 8);
const wheel = new THREE.CylinderGeometry(1, 1, 1, 14).rotateX(Math.PI / 2);

export function buildBikeModel(spec: CarSpec, paint = 0): CarModel {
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
  add(lean, box, shirt, [0.28, 0.55, 0.38], -0.18, 1.12, 0, sport ? -0.6 : -0.15);
  const hx = sport ? 0.08 : -0.1, hy = sport ? 1.45 : 1.55;
  add(lean, ball, skin, [0.26, 0.28, 0.26], hx, hy);
  add(lean, ball, helmet, [0.38, 0.34, 0.36], hx - 0.02, hy + 0.07);
  add(lean, box, dark, [0.08, 0.1, 0.28], hx + 0.15, hy + 0.04); // visor
  for (const z of [-1, 1]) {
    add(lean, box, shirt, [0.48, 0.1, 0.1], 0.14, 1.12, z * 0.24, sport ? -0.25 : -0.35); // arm
    add(lean, box, jeans, [0.48, 0.14, 0.14], -0.06, 0.86, z * 0.16, 0.12); // upper leg
    add(lean, box, jeans, [0.12, 0.5, 0.12], 0.18, 0.6, z * 0.2, sport ? -0.35 : 0.15); // lower leg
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
