// The cheerful extras of game/decor.ts as meshes. All small things of one 200 m square are one
// mesh (one draw call) and are hidden when far away; the murals and shop names share two textures.
import * as THREE from 'three';
import type { Bunting, CityDecor, Decor, Floater, Landmark, Mural, Sign } from '../game/decor';
import { WATER_Y } from './mapMeshes';
import { clock } from './look';

const TILE = 200, HIDE = 330;
const CANDY = [0xff3f5f, 0xffc92e, 0x3ecf6a, 0x33a8ff, 0xa463f2, 0xff8a2a, 0xff7fbf];
const LEAF = 0x3fa34d, WOOD = 0xb9743f, WHITE = 0xffffff, DARK = 0x2b2f45;

const tri = (g: THREE.BufferGeometry) => (g.index ? g.toNonIndexed() : g).getAttribute('position').array as Float32Array;
const BOX = tri(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0)); // stands on the ground
const BALL = tri(new THREE.IcosahedronGeometry(1, 1)), BIG = tri(new THREE.IcosahedronGeometry(1, 3)), GEM = tri(new THREE.OctahedronGeometry(1));
const CONE = tri(new THREE.ConeGeometry(1, 1, 8).translate(0, 0.5, 0)), TUBE = tri(new THREE.CylinderGeometry(1, 1, 1, 8).translate(0, 0.5, 0));
const DRUM = tri(new THREE.CylinderGeometry(1, 1, 1, 24).translate(0, 0.5, 0)), SPIKE = tri(new THREE.ConeGeometry(1, 1, 3, 1, true).translate(0, 0.5, 0));

/** Collects coloured triangles. `sway`: above 0 it flutters in the wind, below 0 it bobs on the water. */
class Shapes {
  pos: number[] = [];
  nor: number[] = [];
  col: number[] = [];
  sway: number[] = [];
  private at = new THREE.Matrix4();
  private m = new THREE.Matrix4();
  private c = new THREE.Color();
  private v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  private n = new THREE.Vector3();
  private e = new THREE.Vector3();
  private q = new THREE.Quaternion();
  private eu = new THREE.Euler();
  wind = 0;
  /** Where the next shapes go. */
  place(x: number, y: number, z: number, yaw = 0, s = 1) {
    this.at.compose(new THREE.Vector3(x, y, z), this.q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -yaw), new THREE.Vector3(s, s, s));
    return this;
  }
  add(src: ArrayLike<number>, hex: number, x: number, y: number, z: number, sx: number, sy = sx, sz = sx, rx = 0, ry = 0, rz = 0) {
    this.m.compose(this.v[0].set(x, y, z), this.q.setFromEuler(this.eu.set(rx, ry, rz)), this.v[1].set(sx, sy, sz)).premultiply(this.at);
    return this.raw(src, hex, this.m, src === BIG || src === BALL ? new THREE.Vector3(x, y, z).applyMatrix4(this.at) : null);
  }
  private raw(src: ArrayLike<number>, hex: number, m: THREE.Matrix4 | null, centre: THREE.Vector3 | null) {
    this.c.setHex(hex);
    for (let i = 0; i < src.length; i += 9) {
      const [a, b, c] = this.v;
      for (let k = 0; k < 3; k++) {
        this.v[k].set(src[i + k * 3], src[i + k * 3 + 1], src[i + k * 3 + 2]);
        if (m) this.v[k].applyMatrix4(m);
        this.pos.push(this.v[k].x, this.v[k].y, this.v[k].z);
      }
      this.n.subVectors(b, a).cross(this.e.subVectors(c, a)).normalize();
      for (let k = 0; k < 3; k++) {
        if (centre) this.n.subVectors(this.v[k], centre).normalize(); // round things look round
        this.nor.push(this.n.x, this.n.y, this.n.z);
        this.col.push(this.c.r, this.c.g, this.c.b);
        this.sway.push(this.wind);
      }
    }
    return this;
  }
  /** One loose triangle in local coordinates. */
  flat(hex: number, ...p: number[]) { return this.raw(p, hex, this.at, null); }
  box(hex: number, x: number, y: number, z: number, w: number, h: number, d: number, ry = 0, rx = 0, rz = 0) { return this.add(BOX, hex, x, y, z, w, h, d, rx, ry, rz); }
  /** A round bar from a to b. */
  bar(hex: number, a: number[], b: number[], r: number, src = TUBE) {
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), len = d.length();
    this.m.compose(new THREE.Vector3(a[0], a[1], a[2]), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.divideScalar(len)), new THREE.Vector3(r, len, r)).premultiply(this.at);
    return this.raw(src, hex, this.m, null);
  }
  mesh(mat: THREE.Material) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(Int8Array.from(this.nor, (v) => v * 127), 3, true));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('sway', new THREE.Float32BufferAttribute(this.sway, 1));
    const m = new THREE.Mesh(g, mat);
    m.castShadow = m.receiveShadow = true;
    return m;
  }
}

function material() {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  mat.onBeforeCompile = (s) => {
    s.uniforms.clock = clock;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float sway; uniform float clock;').replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      if ( sway > 0.0 ) transformed.xz += sway * vec2( sin( clock * 3.1 + position.x * 0.7 + position.y * 2.0 ), sin( clock * 2.6 + position.z * 0.8 ) );
      if ( sway < 0.0 ) transformed.y += sway * sin( clock * 1.7 + floor( position.x / 9.0 ) * 2.0 + floor( position.z / 9.0 ) );`,
    );
  };
  return mat;
}

const SMALL: Record<Decor['kind'], (s: Shapes, seed: number) => void> = {
  tulips(s, seed) {
    s.box(0x7a4a2e, 0, 0, 0, 4.4, 0.12, 1.5);
    const mixed = seed % 3 === 0, base = seed % CANDY.length;
    for (let r = 0; r < 3; r++)
      for (let i = 0; i < 9; i++) {
        const x = -1.95 + i * 0.49 + (r % 2) * 0.2, z = -0.48 + r * 0.48, h = 0.42 + ((i * 7 + r * 5 + seed) % 5) * 0.04;
        s.wind = 0;
        s.add(SPIKE, LEAF, x, 0.1, z, 0.13, h, 0.13);
        s.wind = 0.02;
        s.add(GEM, CANDY[(mixed ? i + r : base + r) % CANDY.length], x, 0.14 + h, z, 0.15, 0.22, 0.15);
      }
    s.wind = 0;
  },
  bench(s, seed) {
    const c = CANDY[seed % CANDY.length];
    for (const z of [-0.16, 0.08]) s.box(c, 0, 0.42, z, 1.9, 0.07, 0.2);
    for (const y of [0.62, 0.84]) s.box(c, 0, y, -0.32, 1.9, 0.16, 0.06);
    for (const x of [-0.75, 0.75]) s.box(DARK, x, 0, -0.08, 0.08, 0.95, 0.5);
  },
  gnome(s, seed) {
    s.add(BALL, CANDY[(seed + 3) % CANDY.length], 0, 0.36, 0, 0.36, 0.4, 0.34);
    s.add(BALL, 0xffc9a0, 0, 0.82, 0.04, 0.24);
    s.add(CONE, WHITE, 0, 0.72, 0.2, 0.2, -0.44, 0.12);
    s.add(BALL, 0xff8a7a, 0, 0.84, 0.29, 0.07);
    s.add(CONE, CANDY[seed % CANDY.length], 0, 0.92, 0, 0.3, 0.85, 0.3, 0.12);
    for (const x of [-0.17, 0.17]) s.add(BALL, DARK, x, 0.06, 0.18, 0.14, 0.09, 0.2);
  },
  flamingo(s, seed) {
    const P = seed % 4 ? 0xff6fa8 : 0xff9b6b;
    s.bar(0xff9d5c, [0.08, 0, 0], [0.08, 1, 0], 0.03);
    s.bar(0xff9d5c, [-0.08, 0, 0], [-0.08, 1, 0], 0.03);
    s.add(BALL, P, 0, 1.15, 0, 0.3, 0.3, 0.5);
    s.bar(P, [0, 1.25, 0.4], [0, 1.75, 0.62], 0.07);
    s.bar(P, [0, 1.72, 0.62], [0, 2, 0.45], 0.07);
    s.add(BALL, P, 0, 2.02, 0.5, 0.15);
    s.add(CONE, DARK, 0, 2.02, 0.6, 0.07, 0.26, 0.07, 2.2);
  },
  toadstool(s, seed) {
    for (const [x, z, k] of [[0, 0, 1], [0.55, 0.3, 0.55]]) {
      s.add(TUBE, 0xfff0d8, x, 0, z, 0.17 * k, 0.6 * k, 0.17 * k);
      s.add(CONE, seed % 3 ? 0xf2392f : 0xa463f2, x, 0.5 * k, z, 0.6 * k, 0.5 * k, 0.6 * k);
      for (let a = 0; a < 5; a++) s.add(GEM, WHITE, x + Math.cos(a * 1.26) * 0.34 * k, 0.74 * k, z + Math.sin(a * 1.26) * 0.34 * k, 0.09 * k);
    }
  },
  planter(s, seed) {
    s.add(TUBE, CANDY[seed % CANDY.length], 0, 0, 0, 0.55, 0.6, 0.55);
    s.add(TUBE, WHITE, 0, 0.5, 0, 0.6, 0.12, 0.6);
    s.add(BALL, LEAF, 0, 0.8, 0, 0.55, 0.4, 0.55);
    for (let i = 0; i < 8; i++) s.add(GEM, CANDY[(seed + i * 2) % CANDY.length], Math.cos(i * 2.4) * 0.42 * (i % 3 ? 1 : 0.4), 1.02 + (i % 3) * 0.1, Math.sin(i * 2.4) * 0.42 * (i % 3 ? 1 : 0.4), 0.14);
  },
  sunflowers(s, seed) {
    for (let i = 0; i < 4; i++) {
      const x = -1.05 + i * 0.7, h = 1.35 + ((seed + i * 3) % 5) * 0.13;
      s.wind = 0;
      s.bar(LEAF, [x, 0, 0], [x, h, 0], 0.04, SPIKE);
      s.add(GEM, LEAF, x + 0.14, h * 0.5, 0, 0.2, 0.05, 0.1);
      s.wind = 0.025;
      for (let k = 0; k < 8; k++) s.flat(0xffc21a, x, h, 0.05, x + Math.cos(k * 0.785) * 0.34, h + Math.sin(k * 0.785) * 0.34, 0.03, x + Math.cos(k * 0.785 + 0.6) * 0.34, h + Math.sin(k * 0.785 + 0.6) * 0.34, 0.03);
      s.add(GEM, 0x7a4320, x, h, 0.06, 0.15, 0.15, 0.07);
    }
    s.wind = 0;
  },
  picnic(s, seed) {
    const c = CANDY[seed % CANDY.length];
    for (let i = 0; i < 5; i++) for (let k = 0; k < 5; k++) s.box((i + k) % 2 ? WHITE : c, -1 + i * 0.5, 0.01, -1 + k * 0.5, 0.5, 0.03, 0.5);
    s.box(WOOD, 0.55, 0.04, -0.5, 0.6, 0.32, 0.42);
    s.box(0xe8b06a, 0.55, 0.36, -0.5, 0.64, 0.05, 0.46);
    s.add(BALL, 0x3ecf6a, -0.4, 0.2, 0.3, 0.3, 0.2, 0.2); // melon
    s.add(DRUM, WHITE, 0.3, 0.04, 0.5, 0.24, 0.03, 0.24);
    s.add(CONE, 0xffc92e, 0.3, 0.07, 0.5, 0.15, 0.16, 0.15);
    s.add(TUBE, 0xff8a2a, -0.55, 0.04, -0.5, 0.08, 0.3, 0.08);
  },
  parasol(s, seed) {
    s.add(TUBE, WHITE, 0, 0, 0, 0.05, 2.5, 0.05);
    for (let k = 0; k < 8; k++) {
      const a = k * 0.785, b = a + 0.785;
      s.flat(k % 2 ? WHITE : CANDY[seed % CANDY.length], 0, 2.6, 0, Math.cos(b) * 1.6, 2, Math.sin(b) * 1.6, Math.cos(a) * 1.6, 2, Math.sin(a) * 1.6);
    }
    s.add(DRUM, WHITE, 0, 0.7, 0, 0.6, 0.06, 0.6);
    for (const a of [0.5, 2.6, 4.7]) s.add(TUBE, CANDY[(seed + 2) % CANDY.length], Math.cos(a) * 1.1, 0, Math.sin(a) * 1.1, 0.24, 0.45, 0.24);
  },
  stall(s, seed) {
    s.box(WOOD, 0, 0, 0, 3, 0.85, 1.1);
    for (const x of [-1.45, 1.45]) for (const z of [-0.6, 0.6]) s.box(WHITE, x, 0, z, 0.09, 2.3 + (z < 0 ? 0.35 : 0), 0.09);
    for (let i = 0; i < 8; i++) {
      const x = -1.6 + i * 0.4, c = i % 2 ? WHITE : CANDY[seed % CANDY.length];
      s.flat(c, x, 2.7, -0.75, x + 0.4, 2.7, -0.75, x + 0.4, 2.25, 0.95).flat(c, x, 2.7, -0.75, x + 0.4, 2.25, 0.95, x, 2.25, 0.95);
      s.flat(c, x, 2.25, 0.95, x + 0.4, 2.25, 0.95, x + 0.2, 1.98, 0.97);
    }
    for (let i = 0; i < 5; i++) {
      s.box(0xe8b06a, -1.2 + i * 0.6, 0.85, 0.1, 0.52, 0.14, 0.7);
      for (let k = 0; k < 4; k++) s.add(GEM, CANDY[(seed + i * 3) % CANDY.length], -1.32 + i * 0.6 + (k % 2) * 0.24, 1.06, -0.05 + Math.floor(k / 2) * 0.3, 0.13);
    }
  },
};

function bunting(s: Shapes, b: Bunting) {
  const len = Math.hypot(b.bx - b.ax, b.bz - b.az), n = Math.max(4, Math.round(len / 0.75)), dx = (b.bx - b.ax) / len, dz = (b.bz - b.az) / len;
  s.place(0, 0, 0);
  if (b.poles) for (const [x, z] of [[b.ax, b.az], [b.bx, b.bz]]) {
    s.wind = 0;
    s.add(TUBE, WHITE, x, 0, z, 0.07, b.y + 0.4, 0.07).add(BALL, 0xffc92e, x, b.y + 0.5, z, 0.18);
  }
  const y = (t: number) => b.y + 0.2 - Math.sin(t * Math.PI) * Math.min(0.9, len * 0.05);
  s.wind = 0.07;
  for (let i = 0; i < n; i++) {
    const t0 = i / n, t1 = (i + 1) / n, X = (t: number) => b.ax + dx * len * t, Z = (t: number) => b.az + dz * len * t, tm = (t0 + t1) / 2;
    s.flat(WHITE, X(t0), y(t0) + 0.03, Z(t0), X(t1), y(t1) + 0.03, Z(t1), X(t1), y(t1) - 0.02, Z(t1));
    s.flat(CANDY[i % CANDY.length], X(t0) + dx * 0.06, y(t0), Z(t0) + dz * 0.06, X(t1) - dx * 0.06, y(t1), Z(t1) - dz * 0.06, X(tm), y(tm) - 0.62, Z(tm));
  }
  s.wind = 0;
}

function floater(s: Shapes, f: Floater) {
  s.place(f.x, WATER_Y, f.z, f.yaw, f.kind === 'duck' ? 1.25 : 1);
  if (f.kind === 'lily') {
    for (const [x, z, r] of [[0, 0, 0.7], [0.9, 0.5, 0.5], [-0.5, 0.9, 0.45]]) s.add(DRUM, 0x4fae3a, x, 0.02, z, r, 0.03, r);
    s.add(GEM, f.seed % 2 ? 0xff7fbf : WHITE, 0, 0.16, 0, 0.26, 0.2, 0.26).add(GEM, 0xffc92e, 0, 0.24, 0, 0.1, 0.16, 0.1);
    return;
  }
  s.wind = f.kind === 'duck' ? -0.04 : -0.07;
  if (f.kind === 'duck') {
    const c = f.seed % 3 ? 0xffd21f : WHITE;
    s.add(BALL, c, 0, 0.12, 0, 0.36, 0.22, 0.24).add(BALL, c, 0.28, 0.42, 0, 0.16).add(CONE, 0xff8a2a, 0.4, 0.4, 0, 0.07, 0.18, 0.09, 0, 0, -1.57).add(CONE, c, -0.3, 0.16, 0, 0.12, 0.26, 0.14, 0, 0, 0.8);
  } else {
    const c = CANDY[f.seed % CANDY.length];
    s.box(c, 0, -0.1, 0, 3, 0.65, 1.5);
    s.flat(c, 1.5, 0.55, 0.75, 1.5, 0.55, -0.75, 2.6, 0.65, 0).flat(c, 1.5, -0.1, 0.75, 2.6, 0.65, 0, 1.5, 0.55, 0.75).flat(c, 1.5, -0.1, -0.75, 1.5, 0.55, -0.75, 2.6, 0.65, 0);
    s.box(WHITE, 0, 0.5, 0.7, 3, 0.12, 0.12).box(WHITE, 0, 0.5, -0.7, 3, 0.12, 0.12).box(0xe8b06a, -0.1, 0.42, 0, 2.7, 0.06, 1.3);
    s.add(TUBE, WOOD, 0.3, 0.4, 0, 0.06, 3.4, 0.06);
    s.flat(WHITE, 0.2, 3.7, 0, 0.2, 0.95, 0, -1.6, 0.95, 0).flat(CANDY[(f.seed + 3) % CANDY.length], 0.42, 3.3, 0, 0.42, 0.95, 0, 1.7, 0.95, 0);
  }
  s.wind = 0;
}

/** The big silly things. Wind-driven parts (sails, water) are made in `buildDecor`. */
function landmark(s: Shapes, l: Landmark) {
  s.place(l.x, l.id === 'duck' ? WATER_Y : l.y, l.z, l.yaw);
  switch (l.id) {
    case 'duck': // twelve metres of rubber duck
      s.place(l.x, WATER_Y, l.z, l.yaw, 1.45);
      s.add(BIG, 0xffd21f, 0, 1.7, 0, 4.3, 2.6, 3.3).add(BIG, 0xffd21f, 2, 5.4, 0, 2.2);
      s.add(BIG, 0xffd21f, -3.6, 3.2, 0, 1.3, 1, 1.2);
      s.add(BIG, 0xff7a1f, 4.1, 5, 0, 1.1, 0.35, 1).add(BIG, 0xff9a3a, 4, 5.25, 0, 1, 0.3, 0.9);
      for (const z of [-1, 1]) s.add(BIG, WHITE, 3.5, 6.1, z * 1.05, 0.5).add(BIG, DARK, 3.82, 6.15, z * 1.16, 0.28).add(BIG, 0xffbf0f, -0.6, 2.4, z * 2.75, 2, 1.1, 0.6);
      break;
    case 'bicycle': { // an omafiets for a giant
      const R = 2.6, wheel = (x: number) => {
        for (let k = 0; k < 20; k++) {
          const a = (k / 20) * 6.283, b = ((k + 1) / 20) * 6.283;
          s.bar(DARK, [x + Math.cos(a) * R, R + 0.3 + Math.sin(a) * R, 0], [x + Math.cos(b) * R, R + 0.3 + Math.sin(b) * R, 0], 0.22);
          if (k % 2) s.bar(WHITE, [x, R + 0.3, 0], [x + Math.cos(a) * R, R + 0.3 + Math.sin(a) * R, 0], 0.05);
        }
      };
      wheel(-3.4);
      wheel(3.4);
      const C = 0xff3f5f, hub = R + 0.3, B = [-0.4, hub, 0], S = [-1.4, 6.3, 0], H = [2.5, 6.6, 0];
      for (const [a, b] of [[[-3.4, hub, 0], B], [B, S], [S, [-3.4, hub, 0]], [B, H], [[-1, 5.2, 0], H], [H, [3.4, hub, 0]]]) s.bar(C, a, b, 0.2);
      s.bar(WHITE, H, [2.3, 7.7, 0], 0.15).bar(WHITE, [2.3, 7.7, -1.3], [2.3, 7.7, 1.3], 0.15);
      s.add(BIG, 0xffc92e, -1.5, 6.6, 0, 1, 0.35, 0.6).box(WOOD, 4.2, 6, 0, 1.6, 1.3, 1.9);
      for (let i = 0; i < 7; i++) s.add(BALL, CANDY[i], 3.8 + (i % 3) * 0.4, 7.4, -0.6 + (i % 4) * 0.4, 0.4);
      break;
    }
    case 'cheese':
      s.add(DRUM, 0xffc92e, 0, 0, 0, 3.2, 2.2, 3.2).add(DRUM, 0xf2392f, 0, 0.25, 0, 3.24, 1.7, 3.24);
      for (let i = 0; i < 9; i++) s.add(DRUM, 0xe89a10, Math.cos(i * 2.4) * (0.6 + (i % 4) * 0.65), 2.17, Math.sin(i * 2.4) * (0.6 + (i % 4) * 0.65), 0.2 + (i % 3) * 0.12, 0.06, 0.2 + (i % 3) * 0.12);
      s.add(BIG, 0xa9adb8, 0.6, 2.75, 0.3, 0.8, 0.6, 0.55).add(BIG, 0xa9adb8, 1.35, 3, 0.3, 0.42); // its owner, a mouse
      for (const z of [-0.05, 0.65]) s.add(BIG, 0xff9fb8, 1.25, 3.4, z, 0.1, 0.32, 0.3);
      s.add(BALL, DARK, 1.78, 3.02, 0.3, 0.1).bar(0xff9fb8, [0, 2.4, 0.3], [-1.6, 2.6, 0.9], 0.07);
      break;
    case 'tulips':
      [[0, 0, 11, 0], [2, 1.4, 8.4, 1], [-1.8, 1.2, 9.4, 5], [0.4, -2, 7.4, 4]].forEach(([x, z, h, c]) => {
        s.add(TUBE, LEAF, x, 0, z, 0.24, h, 0.24);
        for (const a of [0, 2.4]) s.add(GEM, 0x55b84a, x + Math.cos(a) * 0.7, h * 0.28, z + Math.sin(a) * 0.7, 0.5, h * 0.26, 0.24, 0, -a, 0.18);
        s.add(BIG, CANDY[c], x, h + 0.9, z, 1.25, 1.5, 1.25);
        for (let k = 0; k < 6; k++) s.add(CONE, CANDY[c], x + Math.cos(k * 1.047) * 0.78, h + 1.3, z + Math.sin(k * 1.047) * 0.78, 0.5, 1.6, 0.5);
      });
      break;
    case 'windmill':
      s.add(tri(new THREE.CylinderGeometry(2.2, 3.4, 9, 8).translate(0, 4.5, 0)), 0xfff0d0, 0, 0, 0, 1).add(DRUM, 0x2f9a90, 0, 3, 0, 4, 0.3, 4).add(DRUM, WHITE, 0, 3.9, 0, 4, 0.12, 4);
      s.add(tri(new THREE.CylinderGeometry(1.2, 2.5, 2.6, 8).translate(0, 1.3, 0)), 0xf2473f, 0, 9, 0, 1);
      s.box(0x2f7df0, 2.95, 0, 0, 0.6, 2.2, 1.3);
      for (const y of [5, 7]) s.box(0x4fb4e8, 2.45 - (y - 5) * 0.14, y, 0, 0.5, 1, 0.9);
      break;
    case 'icecream':
      s.add(CONE, 0xe8a35c, 0, 5.4, 0, 1.9, -5.4, 1.9).add(DRUM, 0xf5be7a, 0, 5.2, 0, 2.1, 0.6, 2.1);
      s.add(BIG, 0xff9ecb, -0.9, 6.6, 0, 1.6).add(BIG, 0xfff3d6, 0.9, 6.6, 0.2, 1.6).add(BIG, 0x8fe0c0, 0, 8.6, 0, 1.6).add(BIG, 0xf2392f, 0, 10.4, 0, 0.6);
      for (let i = 0; i < 16; i++) s.box(CANDY[i % 7], Math.cos(i * 2.4) * 1.3, 8.9 + (i % 4) * 0.25, Math.sin(i * 2.4) * 1.1, 0.12, 0.5, 0.12, i, 0.7);
      break;
    case 'clog':
      s.add(BIG, 0xffc92e, 0, 1.2, 0, 3.4, 1.35, 1.35).add(BIG, 0xffc92e, 2.6, 1.7, 0, 1.4, 1.1, 1).add(BIG, 0xffc92e, 3.7, 2.7, 0, 0.5, 0.75, 0.45);
      s.add(BIG, 0x7a4320, -1.4, 2.05, 0, 1.5, 0.75, 0.95);
      s.add(BALL, 0xf2392f, 1.6, 2.6, 0, 0.5, 0.3, 0.5);
      for (let i = 0; i < 9; i++) s.bar(LEAF, [-2.2 + (i % 3) * 0.7, 2.4, -0.4 + Math.floor(i / 3) * 0.4], [-2.4 + (i % 3) * 0.8, 4 + (i % 4) * 0.3, -0.6 + Math.floor(i / 3) * 0.6], 0.06).add(GEM, CANDY[i % 7], -2.4 + (i % 3) * 0.8, 4.2 + (i % 4) * 0.3, -0.6 + Math.floor(i / 3) * 0.6, 0.32, 0.45, 0.32);
      break;
    case 'fountain':
      s.add(DRUM, 0xe8dcc4, 0, 0, 0, 1.6, 0.9, 1.6).add(DRUM, 0x33a8ff, 0, 0.85, 0, 1.3, 0.08, 1.3);
  }
}

// ---------------------------------------------------------------- pictures

const CELL_PX = 384;
type G = CanvasRenderingContext2D;
const circle = (g: G, c: string, x: number, y: number, r: number, ry = r, rot = 0) => { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, r, ry, rot, 0, 7); g.fill(); };
const poly = (g: G, c: string, ...p: number[]) => { g.fillStyle = c; g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.fill(); };
const line = (g: G, c: string, w: number, ...p: number[]) => { g.strokeStyle = c; g.lineWidth = w; g.lineCap = g.lineJoin = 'round'; g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.stroke(); };
const eye = (g: G, x: number, y: number, r: number) => { circle(g, '#fff', x, y, r); circle(g, '#22253a', x + r * 0.25, y, r * 0.55); circle(g, '#fff', x + r * 0.45, y - r * 0.25, r * 0.2); };
const smile = (g: G, x: number, y: number, r: number, w = 5) => { g.strokeStyle = '#22253a'; g.lineWidth = w; g.lineCap = 'round'; g.beginPath(); g.arc(x, y, r, 0.35, 2.8); g.stroke(); };
const rays = (g: G, a: string, b: string, x = 150, y = 190) => { g.fillStyle = a; g.fillRect(0, 0, 300, 360); for (let i = 0; i < 12; i++) poly(g, b, x, y, x + Math.cos(i * 0.5236) * 500, y + Math.sin(i * 0.5236) * 500, x + Math.cos(i * 0.5236 + 0.26) * 500, y + Math.sin(i * 0.5236 + 0.26) * 500); };
const wheelie = (g: G, x: number, y: number, r: number) => { g.strokeStyle = '#22253a'; g.lineWidth = 8; g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke(); for (let i = 0; i < 8; i++) line(g, '#fff', 2, x, y, x + Math.cos(i * 0.785) * r, y + Math.sin(i * 0.785) * r); };
const bike = (g: G, x: number, y: number, c: string) => { wheelie(g, x - 62, y, 42); wheelie(g, x + 62, y, 42); line(g, c, 9, x - 62, y, x - 8, y, x + 44, y - 62, x - 26, y - 56, x - 8, y); line(g, c, 9, x - 62, y, x - 26, y - 62); line(g, c, 9, x + 62, y, x + 40, y - 78, x + 62, y - 84); line(g, '#22253a', 11, x - 44, y - 68, x - 12, y - 68); };
const tulip = (g: G, c: string, x: number, y: number, h: number, r: number) => { line(g, '#2f9a4a', r * 0.28, x, y, x, y - h); circle(g, '#4fc05a', x + r * 0.7, y - h * 0.35, r * 0.28, h * 0.3, 0.35); poly(g, c, x - r, y - h - r * 1.6, x - r * 0.45, y - h - r, x, y - h - r * 1.9, x + r * 0.45, y - h - r, x + r, y - h - r * 1.6, x + r * 0.85, y - h, x, y - h + r * 0.55, x - r * 0.85, y - h); };

/** Sixteen murals, drawn on a 300 x 360 canvas each. */
const MURAL_ART: ((g: G) => void)[] = [
  (g) => { rays(g, '#19b5c9', '#2cc9d8'); circle(g, '#ffd21f', 140, 240, 105, 72); circle(g, '#ffd21f', 195, 140, 62); circle(g, '#ff8a2a', 262, 150, 34, 14); eye(g, 212, 122, 15); circle(g, '#ffbf0f', 115, 235, 55, 30, 0.2); g.fillStyle = '#0f7fd0'; for (let i = 0; i < 7; i++) circle(g, '#0f7fd0', i * 52, 335, 40, 40); },
  (g) => { rays(g, '#ff9d3b', '#ffb35c', 150, 60); circle(g, '#3a3f63', 150, 250, 78, 95); circle(g, '#3a3f63', 150, 140, 68, 58); poly(g, '#3a3f63', 90, 120, 88, 48, 136, 92); poly(g, '#3a3f63', 210, 120, 212, 48, 164, 92); eye(g, 124, 135, 19); eye(g, 176, 135, 19); poly(g, '#ff7fbf', 142, 156, 158, 156, 150, 167); smile(g, 150, 162, 20); line(g, '#3a3f63', 20, 215, 320, 262, 290, 256, 220); circle(g, '#fff0d8', 150, 270, 40, 58); },
  (g) => { g.fillStyle = '#ffe08a'; g.fillRect(0, 0, 300, 360); circle(g, '#ff6f4a', 150, 110, 78); ['#ff3f5f', '#ffc92e', '#a463f2', '#ff7fbf', '#33a8ff'].forEach((c, i) => tulip(g, c, 35 + i * 58, 372, 130 + (i % 2) * 60, 30)); },
  (g) => { rays(g, '#a463f2', '#b57cf6'); bike(g, 150, 285, '#ffc92e'); circle(g, '#ff7f3f', 135, 165, 48, 60); circle(g, '#ff7f3f', 170, 92, 42, 36); poly(g, '#ff7f3f', 138, 74, 134, 28, 164, 58); poly(g, '#ff7f3f', 178, 58, 206, 30, 206, 76); poly(g, '#fff', 178, 92, 238, 104, 178, 122); circle(g, '#22253a', 238, 104, 8); eye(g, 176, 84, 11); line(g, '#ff7f3f', 16, 165, 150, 205, 205); line(g, '#ff7f3f', 34, 95, 190, 45, 165, 28, 120); circle(g, '#fff', 26, 112, 16); },
  (g) => { rays(g, '#3ecf6a', '#58db80'); circle(g, '#2a9d5a', 150, 255, 112, 82); circle(g, '#2a9d5a', 100, 150, 42); circle(g, '#2a9d5a', 200, 150, 42); eye(g, 100, 146, 28); eye(g, 200, 146, 28); circle(g, '#8fe58a', 150, 285, 74, 48); smile(g, 150, 190, 58, 8); poly(g, '#ffc92e', 112, 98, 108, 48, 130, 72, 150, 38, 170, 72, 192, 48, 188, 98); },
  (g) => { g.fillStyle = '#1f6fe0'; g.fillRect(0, 0, 300, 360); for (let i = 0; i < 26; i++) circle(g, '#7fd0ff', (i * 71) % 300, (i * 113) % 360, 4 + (i % 4) * 2); circle(g, '#ff7fbf', 150, 130, 80, 85); eye(g, 120, 120, 20); eye(g, 180, 120, 20); smile(g, 150, 140, 26, 6); for (let i = 0; i < 6; i++) line(g, '#ff7fbf', 22, 90 + i * 24, 195, 60 + i * 36, 260, 78 + i * 28, 320 - (i % 2) * 26); poly(g, '#ffc92e', 95, 60, 150, 10, 205, 60); },
  (g) => { g.fillStyle = '#8fe0ff'; g.fillRect(0, 0, 300, 360); ['#ff3f5f', '#ff9a2e', '#ffd93b', '#3ecf6a', '#33a8ff', '#a463f2'].forEach((c, i) => { g.strokeStyle = c; g.lineWidth = 23; g.beginPath(); g.arc(150, 300, 190 - i * 22, Math.PI, 0); g.stroke(); }); for (const x of [40, 260]) { circle(g, '#fff', x, 300, 45, 32); circle(g, '#fff', x - 28, 315, 32); circle(g, '#fff', x + 28, 315, 32); } g.fillStyle = '#55c04a'; g.fillRect(0, 332, 300, 30); },
  (g) => { rays(g, '#ff5f7f', '#ff7a94'); circle(g, '#fff', 145, 205, 52, 76, 0.2); line(g, '#cfd8e6', 9, 130, 275, 130, 345); line(g, '#ff8a2a', 9, 155, 275, 165, 345); line(g, '#fff', 26, 168, 160, 190, 110, 165, 70); circle(g, '#fff', 172, 62, 28); poly(g, '#ff8a2a', 192, 50, 272, 72, 192, 76); eye(g, 176, 56, 9); circle(g, '#8fa3c4', 125, 220, 34, 58, 0.3); line(g, '#22253a', 8, 150, 42, 120, 22); },
  (g) => { g.fillStyle = '#fff0c8'; g.fillRect(0, 0, 300, 360); circle(g, '#c9803a', 150, 180, 125); circle(g, '#e8a35c', 150, 180, 112); g.save(); g.beginPath(); g.arc(150, 180, 112, 0, 7); g.clip(); for (let i = -6; i < 7; i++) { line(g, '#b56f2f', 5, 150 + i * 30 - 130, 50, 150 + i * 30 + 130, 310); line(g, '#b56f2f', 5, 150 + i * 30 + 130, 50, 150 + i * 30 - 130, 310); } g.restore(); eye(g, 115, 155, 22); eye(g, 185, 155, 22); smile(g, 150, 185, 40, 8); circle(g, '#ff9f8a', 85, 200, 16, 10); circle(g, '#ff9f8a', 215, 200, 16, 10); },
  (g) => { rays(g, '#ffc92e', '#ffd960'); circle(g, '#8a5a3c', 150, 275, 95, 88); circle(g, '#8a5a3c', 150, 145, 72, 62); for (const x of [92, 208]) circle(g, '#8a5a3c', x, 95, 19); eye(g, 125, 130, 16); eye(g, 175, 130, 16); circle(g, '#d9a878', 150, 168, 34, 25); circle(g, '#22253a', 150, 154, 13, 9); g.fillStyle = '#fff'; g.fillRect(137, 178, 12, 24); g.fillRect(151, 178, 12, 24); circle(g, '#d9a878', 150, 290, 55, 58); },
  (g) => { g.fillStyle = '#2f3f8f'; g.fillRect(0, 0, 300, 360); for (let i = 0; i < 30; i++) circle(g, '#ffe9a6', (i * 83) % 300, (i * 47) % 230, 2 + (i % 3)); circle(g, '#ffe08a', 220, 80, 44); circle(g, '#2f3f8f', 200, 68, 38); circle(g, '#9a6ad8', 130, 240, 75, 92); eye(g, 102, 190, 30); eye(g, 160, 190, 30); poly(g, '#ff8a2a', 120, 212, 142, 212, 131, 236); for (let i = 0; i < 9; i++) circle(g, '#c9a6ff', 95 + (i % 3) * 36, 262 + Math.floor(i / 3) * 24, 13, 9); poly(g, '#9a6ad8', 70, 175, 66, 125, 108, 158); poly(g, '#9a6ad8', 192, 175, 196, 125, 154, 158); },
  (g) => { rays(g, '#8fe58a', '#a5efa0', 150, 330); line(g, '#2f9a4a', 16, 150, 360, 150, 170); for (let i = 0; i < 14; i++) circle(g, i % 2 ? '#ffb01f' : '#ffc92e', 150 + Math.cos(i * 0.449) * 92, 150 + Math.sin(i * 0.449) * 92, 40, 18, i * 0.449); circle(g, '#7a4320', 150, 150, 66); eye(g, 128, 138, 15); eye(g, 172, 138, 15); smile(g, 150, 152, 26, 6); circle(g, '#4fc05a', 200, 290, 48, 20, -0.5); circle(g, '#4fc05a', 100, 310, 48, 20, 0.5); },
  (g) => { g.fillStyle = '#ffd0e0'; g.fillRect(0, 0, 300, 360); circle(g, '#ff8a5c', 190, 190, 88); g.strokeStyle = '#ffd960'; g.lineWidth = 13; g.beginPath(); for (let t = 0; t < 17; t += 0.2) g.lineTo(190 + Math.cos(t) * t * 4.6, 190 + Math.sin(t) * t * 4.6); g.stroke(); circle(g, '#a5d86a', 140, 296, 128, 26); circle(g, '#a5d86a', 46, 240, 28, 62); line(g, '#a5d86a', 8, 34, 190, 20, 140); line(g, '#a5d86a', 8, 56, 190, 70, 140); eye(g, 20, 134, 15); eye(g, 70, 134, 15); smile(g, 40, 240, 14); g.fillStyle = '#55c04a'; g.fillRect(0, 320, 300, 40); },
  (g) => { rays(g, '#33c3b0', '#4ed3c1'); poly(g, '#ff3f5f', 150, 20, 235, 150, 65, 150); circle(g, '#ff3f5f', 150, 150, 86, 70); for (const [x, y] of [[110, 130], [170, 90], [200, 150], [140, 175]]) circle(g, '#fff', x, y, 17); circle(g, '#fff0d8', 150, 260, 52, 78); eye(g, 132, 245, 11); eye(g, 168, 245, 11); smile(g, 150, 258, 18, 5); g.fillStyle = '#2f9a4a'; for (let i = 0; i < 10; i++) poly(g, '#2f9a4a', i * 32, 360, i * 32 + 16, 312, i * 32 + 32, 360); },
  (g) => { g.fillStyle = '#5cc8ff'; g.fillRect(0, 0, 300, 360); for (const [x, y, c] of [[95, 130, '#ff3f5f'], [205, 200, '#ffc92e']] as const) { circle(g, c, x, y, 68, 76); for (const k of [-0.5, 0.5]) circle(g, '#fff', x + k * 52, y, 13, 72); poly(g, '#8a5a3c', x - 18, y + 98, x + 18, y + 98, x + 14, y + 126, x - 14, y + 126); line(g, '#22253a', 3, x - 40, y + 60, x - 18, y + 98); line(g, '#22253a', 3, x + 40, y + 60, x + 18, y + 98); } circle(g, '#fff', 235, 60, 42, 20); circle(g, '#fff', 60, 320, 60, 24); },
  (g) => { rays(g, '#ff8a2a', '#ff9f4a', 150, 360); bike(g, 150, 300, '#33a8ff'); for (let i = 0; i < 3; i++) { const y = 205 - i * 62, c = ['#fff', '#ffd21f', '#8fe58a'][i]; circle(g, c, 145, y, 42 - i * 5, 32 - i * 3); circle(g, c, 178, y - 26, 20 - i * 2); poly(g, '#ff3f5f', 192, y - 32, 216, y - 24, 192, y - 18); circle(g, '#22253a', 183, y - 30, 4); } },
];

const NAMES = ['Bakker Kruimeldief', 'Kapsalon De Pluk', "Slag in 't Wiel", 'Pannenkoekenpaleis', 'Sokkenwinkel Eenling', 'IJssalon Brrr', 'Kaasboer Gaatjes', 'Boekwinkel Ezelsoor', 'Bloemen Blij', 'Snoepshop Plakbek', 'Speelgoed Stuiter', 'Groenteman Krop'];
const SIGN_BG = ['#f2473f', '#8a4fd8', '#1f6fe0', '#ff8a2a', '#12a596', '#2fa8e8', '#ffc21a', '#3f9a4a', '#ff5fa2', '#e0408a', '#2f7df0', '#4fae3a'];

function picture(w: number, h: number, draw: (g: G) => void) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return new THREE.MeshLambertMaterial({ map: t });
}

/** Upright pictures against walls, all in one mesh. */
function boards(list: { x: number; y: number; z: number; nx: number; nz: number; w: number; h: number; u: number; v: number }[], du: number, dv: number, out: number, mat: THREE.Material) {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [];
  for (const b of list) {
    const tx = b.nz, tz = -b.nx; // to the right when looking at the wall
    const P = (s: number, t: number) => {
      pos.push(b.x + b.nx * out + (tx * s * b.w) / 2, b.y + t * b.h, b.z + b.nz * out + (tz * s * b.w) / 2);
      nor.push(b.nx, 0, b.nz);
      uv.push(b.u + ((s + 1) / 2) * du, b.v + t * dv);
    };
    P(-1, 0), P(1, 0), P(1, 1), P(-1, 0), P(1, 1), P(-1, 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  const m = new THREE.Mesh(g, mat);
  m.receiveShadow = true;
  return m;
}

function murals(list: Mural[]) {
  const mat = picture(CELL_PX * 4, CELL_PX * 4, (g) =>
    MURAL_ART.forEach((art, i) => {
      g.save();
      g.beginPath();
      g.rect((i % 4) * CELL_PX, Math.floor(i / 4) * CELL_PX, CELL_PX, CELL_PX);
      g.clip();
      g.translate((i % 4) * CELL_PX, Math.floor(i / 4) * CELL_PX);
      g.scale(CELL_PX / 300, CELL_PX / 360);
      art(g);
      g.strokeStyle = '#fffaf0';
      g.lineWidth = 12;
      g.strokeRect(0, 0, 300, 360);
      g.restore();
    }),
  );
  return boards(list.map((m) => ({ ...m, u: (m.design % 4) / 4, v: 1 - (Math.floor(m.design / 4) + 1) / 4 })), 1 / 4, 1 / 4, 0.35, mat);
}

function signs(list: Sign[]) {
  const mat = picture(1024, 512, (g) =>
    NAMES.forEach((name, i) => {
      const x = (i % 2) * 512, y = Math.floor(i / 2) * 85;
      g.fillStyle = '#fffaf0';
      g.fillRect(x, y, 512, 85);
      g.fillStyle = SIGN_BG[i];
      g.fillRect(x + 5, y + 5, 502, 75);
      g.fillStyle = '#fffaf0';
      g.font = '900 46px "Arial Rounded MT Bold", "Trebuchet MS", sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(name, x + 256, y + 45, 480);
    }),
  );
  return boards(list.map((s) => ({ ...s, y: 3.12, w: 5, h: 0.84, u: (s.name % 2) / 2, v: 1 - ((Math.floor(s.name / 2) + 1) * 85) / 512 })), 1 / 2, 85 / 512, 0.42, mat);
}

// ---------------------------------------------------------------- things in the air

function balloons() {
  const s = new Shapes();
  s.place(0, 0, 0);
  const G = 14, H = 9; // gores and rings: striped envelope
  const R = (t: number) => Math.sin(Math.min(1, t * 1.02) * Math.PI) ** 0.62 * (t < 0.5 ? 0.35 + 1.3 * t : 1);
  for (let i = 0; i < G; i++)
    for (let k = 0; k < H; k++) {
      const a = (i / G) * 6.283, b = ((i + 1) / G) * 6.283, t0 = 0.06 + (k / H) * 0.94, t1 = 0.06 + ((k + 1) / H) * 0.94, r0 = R(t0) * 5, r1 = R(t1) * 5, y0 = 2 + t0 * 11, y1 = 2 + t1 * 11;
      const c = k === 5 ? 0xffe27a : i % 2 ? WHITE : 0xc0c0c0; // grey parts get the colour of the balloon
      const A = [Math.cos(a) * r0, y0, Math.sin(a) * r0], B = [Math.cos(b) * r0, y0, Math.sin(b) * r0], C = [Math.cos(b) * r1, y1, Math.sin(b) * r1], D = [Math.cos(a) * r1, y1, Math.sin(a) * r1];
      s.flat(c, ...A, ...C, ...B).flat(c, ...A, ...D, ...C);
    }
  s.box(WOOD, 0, 0, 0, 1.6, 1.2, 1.6);
  for (const x of [-0.7, 0.7]) for (const z of [-0.7, 0.7]) s.bar(DARK, [x, 1.2, z], [x * 1.7, 3, z * 1.7], 0.04, SPIKE);
  const src = s.mesh(new THREE.MeshBasicMaterial()).geometry;
  src.deleteAttribute('sway');
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false });
  const mesh = new THREE.InstancedMesh(src, mat, 7);
  for (let i = 0; i < 7; i++) mesh.setColorAt(i, new THREE.Color([0xff5f6f, 0xffa52e, 0x5fd0ff, 0xb98aff, 0x7fe08a, 0xff8ac4, 0xffd84a][i]));
  mesh.frustumCulled = false;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), z = new THREE.Vector3();
  return {
    mesh,
    update(t: number) {
      for (let i = 0; i < 7; i++) {
        const a = i * 0.9 + t * 0.0035 * (i % 2 ? 1 : -1), r = 180 + i * 62;
        p.set(Math.cos(a) * r, 52 + (i % 3) * 22 + Math.sin(t * 0.2 + i) * 3, Math.sin(a) * r);
        mesh.setMatrixAt(i, m.compose(p, q.setFromAxisAngle(up, t * 0.05 + i), z.setScalar(1.35 + (i % 2) * 0.35)));
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

/** A few flocks of birds: the whole flight happens in the shader. */
function birds(count: number) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.45, 0, 0, -0.35, 1.3, 0, -0.15, 0, 0, 0.45, 0, 0, -0.35, -1.3, 0, -0.15], 3));
  const info = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) info.set([Math.floor(i / 8), (i % 8) * 0.14 + Math.sin(i * 7) * 0.05, Math.sin(i * 3.3) * 5, i * 1.7], i * 4);
  g.setAttribute('info', new THREE.InstancedBufferAttribute(info, 4));
  g.instanceCount = count;
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms: { clock }, toneMapped: false, fog: false,
    vertexShader: `attribute vec4 info; uniform float clock;
      void main() {
        float r = 70.0 + info.x * 45.0, a = clock * 9.0 / r + info.x * 2.1 + info.y;
        vec3 p = position; p.y += abs( p.x ) * 0.7 * sin( clock * 9.0 + info.w );
        float c = cos( -a ), s = sin( -a );
        p = vec3( c * p.x + s * p.z, p.y, -s * p.x + c * p.z );
        vec3 home = vec3( -90.0 + info.x * 120.0, 30.0 + info.x * 7.0 + info.z * 0.6, -300.0 + info.x * 190.0 );
        gl_Position = projectionMatrix * viewMatrix * vec4( home + vec3( cos( a ) * ( r + info.z ), 0.0, sin( a ) * ( r + info.z ) ) + p, 1.0 );
      }`,
    fragmentShader: 'void main() { gl_FragColor = vec4( 1.0, 1.0, 1.0, 1.0 ); }',
  }));
  mesh.frustumCulled = false;
  return mesh;
}

/** Water jets: drops that fly in an arc, worked out in the shader. */
function fountain(l: Landmark) {
  const N = 260, g = new THREE.BufferGeometry(), seed = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) seed.set([(i * 0.618) % 1, i % 3 ? (i % 8) * 0.785 : -1, Math.sin(i * 12.9) * 0.12], i * 3);
  g.setAttribute('position', new THREE.BufferAttribute(seed, 3));
  const mesh = new THREE.Points(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, toneMapped: false, uniforms: { clock },
    vertexShader: `uniform float clock;
      void main() {
        float mid = step( position.y, -0.5 ), T = mix( 1.5, 2.4, mid ), t = fract( position.x + clock / T ) * T;
        vec3 v = mid > 0.5 ? vec3( position.z * 2.0, 11.8, position.z * 3.0 ) : vec3( cos( position.y + position.z ) * 2.9, 7.4, sin( position.y + position.z ) * 2.9 );
        vec4 p = modelViewMatrix * vec4( v.x * t, 0.9 + v.y * t - 4.9 * t * t, v.z * t, 1.0 );
        gl_Position = projectionMatrix * p; gl_PointSize = clamp( 260.0 / -p.z, 1.5, 22.0 );
      }`,
    fragmentShader: 'void main() { float d = length( gl_PointCoord - 0.5 ); if ( d > 0.5 ) discard; gl_FragColor = vec4( 0.86, 0.97, 1.0, 0.85 ); }',
  }));
  mesh.position.set(l.x, 0, l.z);
  mesh.frustumCulled = false;
  return mesh;
}

/** Makes everything in small steps, a little every frame, so the game does not wait for it.
 *  Call `update` every frame with the time and where the player is. */
export function buildDecor(places: Generator<void, CityDecor>, weak: boolean) {
  const group = new THREE.Group(), mat = material();
  const near: { mesh: THREE.Mesh; x: number; z: number }[] = [], spray: THREE.Points[] = [];
  const air = balloons(), me = { x: 0, z: 0 };
  let sails: THREE.Mesh | null = null;
  group.add(air.mesh, birds(weak ? 24 : 48));

  function* build(): Generator<void, void> {
    const d = yield* places;
    // Landmarks can be seen from far away, so they are on their own.
    for (const l of d.landmarks) {
      const s = new Shapes();
      landmark(s, l);
      group.add(s.mesh(mat));
      if (l.id === 'windmill') {
        sails = millSails(mat);
        const turn = new THREE.Group().add(sails);
        turn.position.set(l.x + Math.cos(l.yaw) * 2.9, 9.8, l.z + Math.sin(l.yaw) * 2.9);
        turn.rotation.y = -l.yaw;
        group.add(turn);
      }
      if (l.id === 'fountain') spray.push(fountain(l));
      yield;
    }
    group.add(...spray);
    if (d.signs.length) group.add(signs(d.signs));
    yield;
    if (d.murals.length) group.add(murals(d.murals));
    yield;
    // Small things per square, nearest squares first.
    const tiles = new Map<number, ((s: Shapes) => void)[]>();
    const put = (x: number, z: number, draw: (s: Shapes) => void) => {
      const k = Math.floor(x / TILE) * 4096 + Math.floor(z / TILE);
      (tiles.get(k) ?? tiles.set(k, []).get(k)!).push(draw);
    };
    for (const o of d.decor) put(o.x, o.z, (s) => SMALL[o.kind](s.place(o.x, 0, o.z, o.yaw), o.seed));
    for (const b of d.bunting) put(b.ax, b.az, (s) => bunting(s, b));
    for (const f of d.floaters) put(f.x, f.z, (s) => floater(s, f));
    const list = [...tiles].map(([k, draw]) => {
      const x = Math.floor((k + 2048) / 4096), z = k - x * 4096;
      return { draw, x: (x + 0.5) * TILE, z: (z + 0.5) * TILE };
    });
    list.sort((a, b) => Math.hypot(a.x - me.x, a.z - me.z) - Math.hypot(b.x - me.x, b.z - me.z));
    for (const { draw, x, z } of list) {
      const s = new Shapes();
      for (const [i, one] of draw.entries()) {
        one(s);
        if (i % 4 === 3) yield;
      }
      const mesh = s.mesh(mat);
      mesh.visible = Math.hypot(x - me.x, z - me.z) < HIDE;
      near.push({ mesh, x, z });
      group.add(mesh);
      yield;
    }
  }

  let work: Generator<void, void> | null = build(), frame = 0;
  return {
    group,
    get ready() { return !work; },
    update(t: number, x: number, z: number, high = 0) {
      me.x = x;
      me.z = z;
      if (work) for (const stop = performance.now() + 7; work && performance.now() < stop; ) if (work.next().done) work = null;
      air.update(t);
      if (sails) sails.rotation.x = t * 0.7;
      if (frame++ % 20) return;
      for (const n of near) n.mesh.visible = Math.hypot(n.x - x, n.z - z) < HIDE - high * 2.2;
      for (const s of spray) s.visible = Math.hypot(s.position.x - x, s.position.z - z) < 300;
    },
  };
}

function millSails(mat: THREE.Material) {
  const s = new Shapes().place(0, 0, 0);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2, c = Math.cos(a), n = Math.sin(a), P = (r: number, o: number) => [0, c * r - n * o, n * r + c * o];
    s.bar(WOOD, [0, 0, 0], P(6.4, 0), 0.12);
    s.flat(i % 2 ? 0xff5f6f : WHITE, ...P(1.2, 0.1), ...P(6.2, 0.1), ...P(6.2, 1.5)).flat(i % 2 ? 0xff5f6f : WHITE, ...P(1.2, 0.1), ...P(6.2, 1.5), ...P(1.2, 1.5));
  }
  s.add(BALL, 0xffc92e, 0.1, 0, 0, 0.4);
  return s.mesh(mat);
}
