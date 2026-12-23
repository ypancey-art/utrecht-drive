// The aircraft: a red toy plane with a face, a bubble helicopter, a rainbow hang glider and a
// parachute. Built from simple coloured shapes: one mesh for the body, one for each part that turns.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Craft } from '../game/flight';
import type { makeHero } from './peopleMeshes';

const paint = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
const glass = new THREE.MeshLambertMaterial({ color: 0xbfeaff, transparent: true, opacity: 0.34, depthWrite: false });
const blur = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide });
const RED = 0xf2405a, SUN = 0xffc92e, WHITE = 0xffffff, DARK = 0x2b2f45, SKY = 0x2f9bff, STEEL = 0xc9d3e6;
const RAINBOW = [0xff4f6d, 0xff9a3d, 0xffd23b, 0x3ecf6a, 0x33a8ff, 0xa463f2];

/** Collects coloured shapes into one geometry. */
export class Kit {
  private list: THREE.BufferGeometry[] = [];
  private c = new THREE.Color();
  add(geo: THREE.BufferGeometry, color: number, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz)));
    const n = g.getAttribute('position').count, col = new Float32Array(n * 3);
    this.c.setHex(color);
    for (let i = 0; i < n; i++) col.set([this.c.r, this.c.g, this.c.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.list.push(g);
    return this;
  }
  box(color: number, x: number, y: number, z: number, w: number, h: number, d: number, rx = 0, ry = 0, rz = 0) {
    return this.add(new THREE.BoxGeometry(w, h, d), color, x, y, z, rx, ry, rz);
  }
  ball(color: number, x: number, y: number, z: number, sx: number, sy = sx, sz = sx, seg = 14) {
    return this.add(new THREE.SphereGeometry(1, seg, Math.round(seg * 0.7)), color, x, y, z, 0, 0, 0, sx, sy, sz);
  }
  /** A round bar from a to b. */
  bar(color: number, a: [number, number, number], b: [number, number, number], r: number, r2 = r, seg = 8) {
    const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A), len = d.length();
    const g = new THREE.CylinderGeometry(r2, r, len, seg).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
    return this.add(g, color, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  }
  /** Flat triangles, corner by corner. */
  tris(color: number, ...p: number[]) {
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.computeVertexNormals();
    return this.add(g, color);
  }
  geometry() {
    return mergeGeometries(this.list);
  }
  mesh(shadow = true) {
    const m = new THREE.Mesh(this.geometry(), paint);
    m.castShadow = shadow;
    return m;
  }
}

const planeBody = () => {
  const k = new Kit();
  // Fat body: rings of a lathe, lying down (nose = +x).
  const shape = [[0, -3.4], [0.16, -3.35], [0.3, -2.4], [0.62, -0.9], [0.86, 0.4], [0.86, 1.4], [0.66, 1.95], [0, 2.05]].map(([r, h]) => new THREE.Vector2(r, h));
  k.add(new THREE.LatheGeometry(shape, 18), RED, 0, 1.55, 0, 0, 0, -Math.PI / 2);
  k.add(new THREE.CylinderGeometry(0.885, 0.885, 0.35, 18, 1, true), WHITE, 0.95, 1.55, 0, 0, 0, Math.PI / 2);
  // The face: big eyes, cheeks and a smile.
  for (const z of [-0.36, 0.36]) {
    k.ball(WHITE, 1.72, 1.95, z, 0.2, 0.27, 0.22).ball(DARK, 1.9, 1.95, z * 0.94, 0.07, 0.14, 0.11).ball(WHITE, 1.965, 2.01, z * 0.94 + 0.04, 0.025, 0.04, 0.035, 8);
    k.ball(0xff9fb0, 1.74, 1.42, z * 1.55, 0.13, 0.11, 0.13);
  }
  k.add(new THREE.TorusGeometry(0.34, 0.045, 6, 14, Math.PI), DARK, 1.93, 1.42, 0, Math.PI, Math.PI / 2, 0);
  // The hole for the pilot, with a little windscreen.
  k.add(new THREE.TorusGeometry(0.5, 0.1, 8, 18), DARK, -0.35, 2.28, 0, Math.PI / 2, 0, 0.06, 1.15, 1, 1);
  k.add(new THREE.CircleGeometry(0.5, 18), 0x5a2035, -0.35, 2.27, 0, -Math.PI / 2, 0, 0.0, 1.15, 1, 1);
  // Two wings with struts, yellow with white tips.
  const wing = (y: number, x: number, half: number) => {
    k.add(new THREE.BoxGeometry(1.35, 0.13, half * 2 - 1.2), SUN, x, y, 0);
    for (const s of [-1, 1]) k.add(new THREE.CylinderGeometry(0.675, 0.675, 0.13, 16), WHITE, x, y, s * (half - 0.6));
  };
  wing(1.02, 0.55, 3.3);
  wing(3.15, 0.8, 3.6);
  for (const s of [-1, 1]) {
    for (const x of [0.35, 1.0]) k.bar(WHITE, [x, 1.05, s * 2.3], [x + 0.2, 3.12, s * 2.3], 0.05);
    k.bar(WHITE, [0.9, 2.2, s * 0.5], [0.95, 3.12, s * 0.75], 0.05);
    // Floats with little wheels: it may land on water too.
    k.ball(SKY, 0.5, 0.42, s * 1.15, 1.75, 0.3, 0.34).bar(STEEL, [1.1, 0.6, s * 1.1], [0.9, 1.1, s * 0.6], 0.06).bar(STEEL, [-0.3, 0.6, s * 1.1], [-0.1, 1.2, s * 0.5], 0.06);
    k.add(new THREE.CylinderGeometry(0.3, 0.3, 0.2, 14), DARK, 0.9, 0.3, s * 1.15, Math.PI / 2);
  }
  k.add(new THREE.CylinderGeometry(0.2, 0.2, 0.14, 12), DARK, -3, 0.95, 0, Math.PI / 2).bar(STEEL, [-3, 0.95, 0], [-2.8, 1.4, 0], 0.05);
  // Tail.
  k.add(new THREE.BoxGeometry(0.85, 0.1, 2.6), SUN, -3, 1.75, 0);
  for (const s of [-1, 1]) k.add(new THREE.CylinderGeometry(0.425, 0.425, 0.1, 12), WHITE, -3, 1.75, s * 1.3);
  k.add(new THREE.CylinderGeometry(0.62, 0.62, 0.11, 16), SUN, -3.05, 2.35, 0, Math.PI / 2).add(new THREE.CylinderGeometry(0.25, 0.25, 0.13, 12), RED, -3.05, 2.35, 0, Math.PI / 2);
  k.ball(SUN, 2.1, 1.55, 0, 0.22);
  return k.geometry();
};
const planeProp = () => new Kit().box(WHITE, 0, 0, 0, 0.07, 2.1, 0.2).box(RED, 0, 0.98, 0, 0.08, 0.2, 0.21).box(RED, 0, -0.98, 0, 0.08, 0.2, 0.21).geometry();

const heliBody = () => {
  const k = new Kit();
  k.ball(SUN, -0.1, 1.45, 0, 1.45, 0.72, 0.98, 18);
  k.ball(WHITE, -0.1, 1.2, 0, 1.47, 0.48, 1.0, 18);
  k.ball(SUN, -0.9, 1.95, 0, 0.85, 0.95, 0.8, 16);
  // Boom and tail.
  k.bar(SUN, [-1.3, 2.05, 0], [-4.4, 2.35, 0], 0.34, 0.14, 12).box(SKY, -4.45, 2.75, 0, 0.55, 1, 0.1, 0, 0, -0.3).box(SKY, -4.1, 2.32, 0, 0.45, 0.08, 1.5);
  k.bar(STEEL, [-0.6, 2.7, 0], [-0.6, 3.25, 0], 0.1);
  // Face low on the nose: eyes and a smile.
  for (const z of [-0.34, 0.34]) k.ball(WHITE, 1.13, 1.42, z, 0.17, 0.21, 0.18).ball(DARK, 1.28, 1.42, z * 0.96, 0.05, 0.12, 0.09);
  k.add(new THREE.TorusGeometry(0.26, 0.04, 6, 12, Math.PI), DARK, 1.36, 1.13, 0, Math.PI, Math.PI / 2, 0);
  // Fat yellow floats instead of skids: land, water, roof, it is all the same to it.
  for (const s of [-1, 1]) {
    k.ball(SKY, 0, 0.27, s * 1.05, 1.75, 0.27, 0.3);
    for (const x of [-0.6, 0.6]) k.bar(STEEL, [x, 0.4, s * 1.02], [x * 0.8, 1.1, s * 0.55], 0.06);
  }
  return k.geometry();
};
const rotor = () => {
  const k = new Kit().ball(DARK, 0, 0, 0, 0.18, 0.12, 0.18);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    k.box(i % 2 ? RED : WHITE, Math.cos(a) * 1.85, 0, -Math.sin(a) * 1.85, 3.5, 0.05, 0.3, 0, a, 0);
  }
  return k.geometry();
};
const tailRotor = () => new Kit().box(WHITE, 0, 0, 0, 0.12, 1.1, 0.04).box(WHITE, 0, 0, 0, 1.1, 0.12, 0.04).geometry();

const gliderSail = () => {
  const k = new Kit();
  // Stripes of a big triangle, a little higher in the middle.
  const nose = [1.7, 0], half = 4.4, n = 6;
  for (const s of [-1, 1])
    for (let i = 0; i < n; i++) {
      const a = i / n, b = (i + 1) / n;
      const lead = (t: number) => [nose[0] - t * 2.5, 2.95 - t * 0.55 + Math.sin(t * Math.PI) * 0.16, s * t * half];
      const back = (t: number) => [-1.15 - t * 0.0 - Math.sin(t * Math.PI) * -0.25 - t * 0.35 + (1 - t) * 0.1, 2.75 - t * 0.35 + Math.sin(t * Math.PI) * 0.28, s * t * half];
      const A = lead(a), B = lead(b), C = back(b), D = back(a);
      k.tris(RAINBOW[i], ...A, ...B, ...C, ...A, ...C, ...D);
    }
  for (const s of [-1, 1]) k.bar(DARK, [1.7, 2.95, 0], [-0.8, 2.38, s * 4.4], 0.05).bar(STEEL, [0.15, 2.85, 0], [0.5, 1.12, s * 0.62], 0.035);
  k.bar(DARK, [1.7, 2.95, 0], [-1.15, 2.76, 0], 0.045).bar(DARK, [0.5, 1.12, -0.66], [0.5, 1.12, 0.66], 0.045);
  return k.geometry();
};
const canopy = () => {
  const k = new Kit(), n = 12, rings = 4, R = 2.5;
  for (let i = 0; i < n; i++)
    for (let j = 0; j < rings; j++) {
      const p = (u: number, v: number) => { const a = (u / n) * Math.PI * 2, b = (v / rings) * 1.25; return [Math.cos(a) * Math.sin(b) * R, 3.4 + Math.cos(b) * R * 0.75, Math.sin(a) * Math.sin(b) * R]; };
      k.tris(i % 2 ? WHITE : RAINBOW[(i / 2) % 6], ...p(i, j), ...p(i + 1, j), ...p(i + 1, j + 1), ...p(i, j), ...p(i + 1, j + 1), ...p(i, j + 1));
    }
  for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; k.bar(WHITE, [0, 1.3, 0], [Math.cos(a) * R * 0.94, 3.4 + Math.cos(1.25) * R * 0.75, Math.sin(a) * R * 0.94], 0.018, 0.018, 3); }
  return k.geometry();
};

const made = new Map<string, THREE.BufferGeometry>();
const shape = (id: string, make: () => THREE.BufferGeometry) => made.get(id) ?? made.set(id, make()).get(id)!;
const mesh = (id: string, make: () => THREE.BufferGeometry, mat: THREE.Material = paint, shadow = true) => {
  const m = new THREE.Mesh(shape(id, make), mat);
  m.castShadow = shadow;
  return m;
};

export interface AircraftModel {
  group: THREE.Group;
  /** Where the pilot's feet would be, and how they sit or hang. */
  seat: { at: [number, number, number]; pose: 'sit' | 'swing'; lean: number };
  /** Turns the propeller or rotor: power 0 to 1. */
  update(dt: number, power: number): void;
  shadow(on: boolean): void;
}

/** One aircraft; under its wheels is y = 0, the nose points to +x. Shapes and paint are shared. */
export function buildAircraft(craft: Craft | 'chute'): AircraftModel {
  const group = new THREE.Group();
  const spin: [THREE.Object3D, 'x' | 'y' | 'z', number][] = [], discs: THREE.Mesh[] = [];
  const disc = (r: number, id: string) => {
    const d = new THREE.Mesh(shape(id, () => new THREE.CircleGeometry(r, 24)), blur);
    d.visible = false;
    discs.push(d);
    return d;
  };
  let seat: AircraftModel['seat'];
  if (craft === 'plane') {
    const prop = mesh('prop', planeProp), d = disc(1.1, 'propdisc');
    prop.position.set(2.28, 1.55, 0);
    d.position.set(2.3, 1.55, 0);
    d.rotation.y = Math.PI / 2;
    group.add(mesh('plane', planeBody), prop, d);
    spin.push([prop, 'x', 34]);
    seat = { at: [-0.45, 1.12, 0], pose: 'sit', lean: 0 };
  } else if (craft === 'heli') {
    const top = mesh('rotor', rotor), tail = mesh('tail', tailRotor), d = disc(3.6, 'rotordisc'), bubble = mesh('bubble', () => new THREE.SphereGeometry(1, 20, 14), glass, false);
    top.position.set(-0.6, 3.3, 0);
    d.position.set(-0.6, 3.31, 0);
    d.rotation.x = -Math.PI / 2;
    tail.position.set(-4.5, 2.6, 0.2);
    bubble.position.set(0.35, 2.1, 0);
    bubble.scale.set(1.12, 1.05, 0.95);
    bubble.renderOrder = 2;
    group.add(mesh('heli', heliBody), top, tail, d, bubble);
    spin.push([top, 'y', 24], [tail, 'z', 38]);
    seat = { at: [0.25, 1.0, 0], pose: 'sit', lean: 0 };
  } else if (craft === 'glider') {
    group.add(mesh('glider', gliderSail));
    seat = { at: [0.05, 0.1, 0], pose: 'swing', lean: -0.55 };
  } else {
    group.add(mesh('chute', canopy));
    seat = { at: [0, 0, 0], pose: 'swing', lean: 0 };
  }
  let casts = true;
  return {
    group, seat,
    update(dt, power) {
      for (const [o, axis, speed] of spin) o.rotation[axis] += speed * power * dt;
      for (const d of discs) d.visible = power > 0.6;
    },
    shadow(on) {
      if (on === casts) return;
      casts = on;
      group.traverse((o) => (o as THREE.Mesh).isMesh && (o as THREE.Mesh).material === paint && (o.castShadow = on));
    },
  };
}

const _q = new THREE.Quaternion(), _v = new THREE.Vector3(), LEAN = new THREE.Vector3(0, 0, 1);
/** Puts the figure in the aircraft (after its own update has set the pose). */
export function seatPilot(hero: ReturnType<typeof makeHero>, m: AircraftModel, flying = true) {
  hero.root.quaternion.copy(m.group.quaternion);
  if (flying && m.seat.lean) hero.root.quaternion.multiply(_q.setFromAxisAngle(LEAN, m.seat.lean));
  hero.root.position.copy(_v.set(...m.seat.at).applyQuaternion(m.group.quaternion)).add(m.group.position);
}
