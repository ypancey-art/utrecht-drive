// Toy people with big heads, built in code. One figure is one skinned mesh with six simple bones
// (one draw call), and all movement is worked out here: no animation files. Feet at y = 0, facing +x.
import * as THREE from 'three';
import type { Figure } from '../game/characters';
import { garment, type Wear } from '../game/wardrobe';
import { hatMesh } from './wardrobeMeshes';

const HIP = 0, BODY = 1, HEAD = 2, ARM_L = 3, ARM_R = 4, LEG_L = 5, LEG_R = 6;
const JOINT: [number, number, number][] = [[0, 0.5, 0], [0, 0.5, 0], [0, 1.03, 0], [0, 0.98, -0.27], [0, 0.98, 0.27], [0, 0.52, -0.13], [0, 0.52, 0.13]];
const PARENT = [-1, HIP, BODY, BODY, BODY, HIP, HIP];
const DARK = 0x23263c, WHITE = 0xffffff;

/** Collects coloured pieces, each hanging on one bone. */
class Clay {
  pos: number[] = [];
  nor: number[] = [];
  col: number[] = [];
  bone: number[] = [];
  private c = new THREE.Color();
  constructor(private fine: boolean) {}
  add(bone: number, geo: THREE.BufferGeometry, color: number, x: number, y: number, z: number, sx = 1, sy = sx, sz = sx, rx = 0, ry = 0, rz = 0) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz)));
    const p = g.getAttribute('position'), n = g.getAttribute('normal');
    this.c.setHex(color);
    for (let i = 0; i < p.count; i++) {
      this.pos.push(p.getX(i), p.getY(i), p.getZ(i));
      this.nor.push(n.getX(i), n.getY(i), n.getZ(i));
      this.col.push(this.c.r, this.c.g, this.c.b);
      this.bone.push(bone);
    }
    return this;
  }
  private seg = (big: boolean): [number, number] => (this.fine ? (big ? [18, 13] : [10, 8]) : big ? [10, 7] : [6, 5]);
  ball(bone: number, color: number, x: number, y: number, z: number, sx: number, sy = sx, sz = sx, rz = 0) {
    return this.add(bone, new THREE.SphereGeometry(1, ...this.seg(sx > 0.18)), color, x, y, z, sx, sy, sz, 0, 0, rz);
  }
  /** Part of a ball from the top down to `down` (0..1 of the way round). */
  dome(bone: number, color: number, x: number, y: number, z: number, s: number, down = 0.5, rz = 0) {
    return this.add(bone, new THREE.SphereGeometry(1, ...this.seg(true), 0, Math.PI * 2, 0, Math.PI * down), color, x, y, z, s, s, s, 0, 0, rz);
  }
  tube(bone: number, color: number, x: number, y: number, z: number, r0: number, r1: number, h: number, rx = 0, rz = 0) {
    return this.add(bone, new THREE.CylinderGeometry(r0, r1, h, this.fine ? 12 : 7), color, x, y, z, 1, 1, 1, rx, 0, rz);
  }
  box(bone: number, color: number, x: number, y: number, z: number, w: number, h: number, d: number, rx = 0, rz = 0) {
    return this.add(bone, new THREE.BoxGeometry(1, 1, 1), color, x, y, z, w, h, d, rx, 0, rz);
  }
  cone(bone: number, color: number, x: number, y: number, z: number, r: number, h: number, rx = 0, rz = 0) {
    return this.add(bone, new THREE.ConeGeometry(r, h, this.fine ? 10 : 6), color, x, y, z, 1, 1, 1, rx, 0, rz);
  }
  ring(bone: number, color: number, x: number, y: number, z: number, r: number, w: number, arc = Math.PI * 2, rx = 0, ry = 0, rz = 0) {
    return this.add(bone, new THREE.TorusGeometry(r, w, this.fine ? 6 : 4, this.fine ? 16 : 9, arc), color, x, y, z, 1, 1, 1, rx, ry, rz);
  }
  geometry() {
    const g = new THREE.BufferGeometry(), n = this.bone.length;
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    const idx = new Uint8Array(n * 4), w = new Float32Array(n * 4);
    this.bone.forEach((b, i) => ((idx[i * 4] = b), (w[i * 4] = 1)));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(idx, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(w, 4));
    return g;
  }
}

const HEAD_Y = 1.37;
function face(c: Clay, f: Figure, x = 0) {
  for (const z of [-0.13, 0.13]) {
    c.ball(HEAD, WHITE, x + 0.29, HEAD_Y + 0.05, z, 0.075, 0.105, 0.09);
    c.ball(HEAD, DARK, x + 0.35, HEAD_Y + 0.045, z * 0.95, 0.03, 0.062, 0.05);
    c.ball(HEAD, WHITE, x + 0.375, HEAD_Y + 0.075, z * 0.95 + 0.018, 0.012, 0.018, 0.016);
    c.box(HEAD, f.suit || f.hair === 'hijab' ? DARK : f.hairColor, x + 0.325, HEAD_Y + 0.185, z, 0.03, 0.03, 0.13, z > 0 ? 0.2 : -0.2);
    c.ball(HEAD, 0xff8f86, x + 0.29, HEAD_Y - 0.09, z * 1.65, 0.03, 0.035, 0.05);
  }
  c.ball(HEAD, new THREE.Color(f.skin).multiplyScalar(0.88).getHex(), x + 0.37, HEAD_Y - 0.04, 0, 0.05, 0.045, 0.05);
  c.ring(HEAD, 0x8a2a3a, x + 0.315, HEAD_Y - 0.1, 0, 0.09, 0.018, Math.PI, 0, Math.PI / 2, Math.PI);
}

/** Hair; returns how high and how wide a hat sits. */
function hair(c: Clay, f: Figure): [number, number] {
  const H = f.hairColor, y = HEAD_Y, back = 0.32; // tilted back, so the forehead stays free
  const cap = (s = 0.385, down = 0.53) => c.dome(HEAD, H, -0.03, y + 0.02, 0, s, down, back);
  switch (f.hair) {
    case 'short': cap(); c.ball(HEAD, H, 0.2, y + 0.3, 0.08, 0.16, 0.09, 0.2, -0.3); break;
    case 'bob': cap(0.4, 0.56); c.ball(HEAD, H, -0.13, y - 0.12, 0, 0.3, 0.3, 0.41); break;
    case 'long': cap(0.4, 0.56); c.ball(HEAD, H, -0.17, y - 0.2, 0, 0.24, 0.5, 0.37); break;
    case 'pony': cap(); c.ring(HEAD, f.accent, -0.38, y + 0.18, 0, 0.08, 0.035, Math.PI * 2, 0, Math.PI / 2, 0); c.ball(HEAD, H, -0.52, y + 0.02, 0, 0.15, 0.3, 0.15, -0.35); break;
    case 'puffs': cap(); for (const z of [-1, 1]) { c.ball(HEAD, H, -0.1, y + 0.32, z * 0.3, 0.2); c.ball(HEAD, f.accent, -0.07, y + 0.22, z * 0.21, 0.09); } return [0.36, 0.56];
    case 'afro': c.ball(HEAD, H, -0.1, y + 0.14, 0, 0.46, 0.46, 0.5); return [0.57, 0.86];
    case 'spiky': cap(0.375); for (let i = 0; i < 9; i++) c.cone(HEAD, H, -0.22 + (i % 3) * 0.2, y + 0.36 - (i % 3 ? 0 : 0.05), (Math.floor(i / 3) - 1) * 0.19, 0.11, 0.3, (Math.floor(i / 3) - 1) * 0.5, 0.35 - (i % 3) * 0.35); return [0.4, 0.8];
    case 'mohawk': for (let i = 0; i < 6; i++) c.cone(HEAD, H, 0.2 - i * 0.12, y + 0.4 - Math.max(0, i - 2) * 0.09, 0, 0.1, 0.34, 0, i * 0.35 - 0.3); break;
    case 'bun': cap(0.39, 0.55); c.ball(HEAD, H, -0.2, y + 0.42, 0, 0.19); return [0.38, 0.74];
    case 'curly': for (let i = 0; i < 17; i++) { const a = i * 2.4, r = 0.36 * Math.sqrt((i + 0.5) / 17) * 1.05; c.ball(HEAD, H, -0.07 + Math.cos(a) * r * 0.9, y + 0.36 - r * 0.75, Math.sin(a) * r * 1.05, 0.15); } return [0.42, 0.84];
    case 'bald': for (const z of [-1, 1]) c.ball(HEAD, H, -0.12, y - 0.02, z * 0.3, 0.17, 0.14, 0.09); break;
    case 'hijab': c.ball(HEAD, H, -0.05, y + 0.01, 0, 0.4, 0.41, 0.42); c.ball(BODY, H, -0.03, 1.02, 0, 0.29, 0.16, 0.33); return [0.36, 0.78];
    case 'cap': cap(0.395, 0.45); c.ball(HEAD, H, -0.38, y + 0.05, 0, 0.2, 0.04, 0.24, 0.25); c.ball(HEAD, WHITE, -0.12, y + 0.4, 0, 0.05); break;
  }
  return [0.32, 0.74];
}

/** The whole figure; `wear` colours the outfit and changes the shoes. */
function sculpt(f: Figure, wear: Wear | null, fine: boolean): { geometry: THREE.BufferGeometry; hat: [number, number] } {
  const c = new Clay(fine), outfit = garment(wear?.outfit ?? null), shoes = garment(wear?.shoes ?? null);
  const shirt = outfit?.color ?? f.shirt, pants = outfit && (outfit.id === 'gold' || outfit.id === 'green') ? outfit.color : f.pants;
  const has = (e: string) => (f.extras as string[]).includes(e);
  // Legs and shoes.
  const shoe = shoes?.color ?? f.shoes, long = shoes && (shoes.id === 'clown' || shoes.id === 'banana') ? 1.75 : shoes ? 1.25 : 1;
  for (const [b, z] of [[LEG_L, -0.13], [LEG_R, 0.13]]) {
    c.tube(b, pants, 0, 0.31, z, 0.12, 0.095, 0.42);
    c.ball(b, shoe, 0.06 * long, 0.09, z, 0.185 * long, 0.1, 0.115);
    c.ball(b, WHITE, 0.06 * long, 0.035, z, 0.19 * long, 0.035, 0.12);
    if (shoes?.id === 'rainbow') c.ring(b, 0x33a8ff, 0.1, 0.1, z, 0.1, 0.02, Math.PI, 0, Math.PI / 2).ring(b, 0xffc92e, 0.04, 0.12, z, 0.1, 0.02, Math.PI, 0, Math.PI / 2);
    if (shoes?.id === 'clogs' || shoes?.id === 'clown' || shoes?.id === 'banana') c.ball(b, shoe, 0.06 * long + 0.16 * long, 0.15, z, 0.07, 0.09, 0.07);
  }
  // Body: a bean, wider at the bottom.
  if (f.suit === 'robot') {
    c.box(BODY, shirt, 0, 0.8, 0, 0.42, 0.5, 0.52).box(BODY, 0xe8f0fa, 0.215, 0.83, 0, 0.02, 0.3, 0.36).box(BODY, f.pants, 0, 0.54, 0, 0.34, 0.08, 0.44);
    for (const [y, z, k] of [[0.9, -0.09, 0xff5a4e], [0.9, 0.09, 0xffc92e], [0.77, 0, 0x3ecf6a]]) c.ball(BODY, k, 0.23, y, z, 0.045);
    c.box(BODY, f.accent, -0.27, 0.82, 0, 0.14, 0.34, 0.34).tube(BODY, 0xff5a4e, -0.27, 1.06, -0.1, 0.04, 0.04, 0.16).tube(BODY, 0x3ecf6a, -0.27, 1.06, 0.1, 0.04, 0.04, 0.16);
  } else {
    c.ball(BODY, shirt, 0, 0.79, 0, 0.25, 0.32, 0.29);
    c.ball(BODY, pants, 0, 0.575, 0, 0.235, 0.15, 0.265);
  }
  if (has('stripes') && !outfit) for (const y of [0.72, 0.86]) c.ring(BODY, f.accent, 0, y, 0, 0.252, 0.026, Math.PI * 2, Math.PI / 2, 0, 0);
  if (has('skirt')) c.tube(BODY, outfit ? shirt : f.accent, 0, 0.53, 0, 0.22, 0.38, 0.27);
  if (has('scarf')) c.ring(BODY, f.accent, 0, 1.03, 0, 0.17, 0.06, Math.PI * 2, Math.PI / 2, 0, 0).box(BODY, f.accent, -0.24, 0.86, 0.12, 0.05, 0.34, 0.12, 0, -0.15);
  if (!outfit && (has('heart') || has('star'))) {
    if (has('heart')) c.ball(BODY, WHITE, 0.235, 0.87, -0.045, 0.03, 0.055, 0.055).ball(BODY, WHITE, 0.235, 0.87, 0.045, 0.03, 0.055, 0.055).cone(BODY, WHITE, 0.24, 0.79, 0, 0.08, 0.12, Math.PI);
    else for (let i = 0; i < 5; i++) c.cone(BODY, WHITE, 0.25, 0.83 + Math.cos(i * 1.257) * 0.055, Math.sin(i * 1.257) * 0.055, 0.035, 0.1, i * 1.257);
  }
  if (outfit) {
    c.ring(BODY, WHITE, 0, 0.62, 0, 0.255, 0.022, Math.PI * 2, Math.PI / 2, 0, 0); // a trim, so it looks like something new
    if (outfit.id === 'purple' || outfit.id === 'gold') c.box(BODY, outfit.id === 'gold' ? 0xe5483c : 0x4a2fa0, -0.35, 0.7, 0, 0.04, 0.72, 0.56, 0, -0.28);
    if (outfit.id === 'green') c.ball(BODY, 0xd8f5b0, 0.1, 0.77, 0, 0.18, 0.22, 0.2);
    if (outfit.id === 'rain') for (const y of [0.7, 0.82, 0.94]) c.ball(BODY, DARK, 0.25, y, 0, 0.025);
  }
  // Arms.
  const sleeve = f.suit === 'robot' ? 0x9fb0c8 : shirt, hand = f.suit === 'robot' ? f.accent : f.suit === 'astronaut' ? f.shoes : f.suit === 'dino' ? shirt : f.skin;
  for (const [b, z] of [[ARM_L, -1], [ARM_R, 1]]) {
    c.ball(b, sleeve, 0, 0.96, z * 0.28, 0.1);
    c.tube(b, sleeve, 0, 0.81, z * 0.31, 0.085, 0.07, 0.3, z * -0.12);
    c.ball(b, hand, 0, 0.63, z * 0.33, 0.092);
  }
  if (has('backpack')) {
    c.ball(BODY, f.accent, -0.27, 0.84, 0, 0.15, 0.23, 0.22).ball(BODY, new THREE.Color(f.accent).multiplyScalar(0.72).getHex(), -0.37, 0.76, 0, 0.08, 0.1, 0.14);
    for (const z of [-0.15, 0.15]) c.ring(BODY, f.accent, 0, 0.87, z, 0.24, 0.026, Math.PI * 1.05, 0, 0, -0.2);
    c.ball(BODY, WHITE, -0.445, 0.77, 0, 0.022);
  }
  // Head.
  let hat: [number, number] = [0.32, 0.74];
  const y = HEAD_Y;
  if (f.suit === 'robot') {
    c.box(HEAD, 0xd5deec, 0, y, 0, 0.6, 0.54, 0.7).box(HEAD, DARK, 0.305, y, 0, 0.02, 0.4, 0.56);
    for (const z of [-0.13, 0.13]) c.ball(HEAD, 0x6ff0ff, 0.32, y + 0.06, z, 0.02, 0.075, 0.07);
    c.ring(HEAD, 0x6ff0ff, 0.32, y - 0.04, 0, 0.09, 0.016, Math.PI, 0, Math.PI / 2, Math.PI);
    for (const z of [-1, 1]) c.tube(HEAD, f.shoes, 0, y, z * 0.38, 0.12, 0.12, 0.09, Math.PI / 2);
    c.tube(HEAD, 0x8794a8, -0.12, y + 0.36, 0, 0.02, 0.02, 0.2).ball(HEAD, 0xff5a4e, -0.12, y + 0.5, 0, 0.075);
    hat = [0.27, 0.66];
  } else {
    c.ball(HEAD, f.skin, 0, y, 0, 0.35, 0.345, 0.365);
    if (f.suit === 'dino') {
      c.ball(HEAD, shirt, -0.09, y + 0.05, 0, 0.4, 0.42, 0.43);
      c.ball(HEAD, shirt, 0.2, y + 0.36, 0, 0.34, 0.15, 0.3); // the snout, over the forehead
      for (const z of [-0.17, 0.17]) c.ball(HEAD, WHITE, 0.08, y + 0.5, z, 0.09).ball(HEAD, DARK, 0.15, y + 0.52, z, 0.045);
      for (let i = 0; i < 6; i++) c.cone(HEAD, WHITE, 0.42 - Math.abs(i - 2.5) * 0.045, y + 0.25, (i - 2.5) * 0.085, 0.035, 0.09, Math.PI);
      for (let i = 0; i < 3; i++) c.cone(HEAD, f.accent, -0.2 - i * 0.12, y + 0.44 - i * 0.2, 0, 0.11, 0.24, 0, 0.6 + i * 0.4);
      for (let i = 0; i < 3; i++) c.cone(BODY, f.accent, -0.27 - (i === 2 ? 0.12 : 0), 0.95 - i * 0.17, 0, 0.09, 0.2, 0, 1.5);
      c.cone(BODY, shirt, -0.42, 0.52, 0, 0.17, 0.62, 0, 1.9).ball(BODY, 0xd8f5b0, 0.1, 0.77, 0, 0.18, 0.25, 0.21);
      hat = [0.52, 0.62];
    } else if (f.suit === 'astronaut') {
      c.ball(HEAD, 0xf4f6ff, -0.1, y + 0.02, 0, 0.43, 0.45, 0.47).ring(HEAD, f.accent, 0.13, y + 0.01, 0, 0.37, 0.05, Math.PI * 2, 0, Math.PI / 2, 0);
      c.box(BODY, 0xdfe5f5, -0.31, 0.86, 0, 0.2, 0.48, 0.44).box(BODY, f.accent, -0.42, 0.86, 0, 0.02, 0.1, 0.4);
      for (const z of [-0.13, 0.13]) c.tube(BODY, f.shoes, -0.33, 0.6, z, 0.07, 0.09, 0.1);
      c.box(BODY, 0xdfe5f5, 0.23, 0.85, 0, 0.05, 0.16, 0.24).ball(BODY, 0xff5a4e, 0.265, 0.87, -0.05, 0.025).ball(BODY, 0x3ecf6a, 0.265, 0.87, 0.05, 0.025);
      c.ring(BODY, f.accent, 0, 0.65, 0, 0.25, 0.028, Math.PI * 2, Math.PI / 2, 0, 0);
      hat = [0.45, 0.8];
    } else if (f.suit === 'banana') {
      c.ball(HEAD, shirt, -0.1, y + 0.12, 0, 0.39, 0.52, 0.42).cone(HEAD, shirt, -0.12, y + 0.68, 0, 0.17, 0.4, 0, -0.25).ball(HEAD, f.accent, -0.05, y + 0.88, 0, 0.06);
      for (const z of [-1, 0, 1]) c.ball(BODY, shirt, -0.3 + Math.abs(z) * 0.18, 0.72, z * 0.3, 0.06, 0.36, 0.13, z ? 0 : -0.35);
      hat = [0.62, 0.6];
    } else {
      for (const z of [-1, 1]) if (f.hair !== 'hijab') c.ball(HEAD, f.skin, -0.01, y - 0.02, z * 0.36, 0.06, 0.08, 0.04);
      hat = hair(c, f);
      if (f.hair === 'hijab') c.ball(HEAD, f.skin, 0.09, y - 0.01, 0, 0.285, 0.3, 0.3);
    }
    face(c, f, f.suit ? 0.02 : 0);
    if (has('glasses')) for (const z of [-0.135, 0.135]) c.ring(HEAD, DARK, 0.355, y + 0.045, z, 0.105, 0.018, Math.PI * 2, 0, Math.PI / 2, 0);
    if (has('beard')) c.ball(HEAD, f.hairColor, 0.17, y - 0.26, 0, 0.2, 0.17, 0.25);
    if (has('beard') || has('moustache')) for (const z of [-0.07, 0.07]) c.ball(HEAD, f.hairColor, 0.345, y - 0.095, z, 0.04, 0.035, 0.085);
  }
  return { geometry: c.geometry(), hat };
}

export type Move =
  | { name: 'idle' | 'talk' | 'swing' | 'slide' | 'sit'; t: number }
  | { name: 'walk'; phase: number; run: number; skip?: boolean } // run: 0 walking .. 1 flat out
  | { name: 'ride'; crank: number; low?: boolean; foot?: number } // low: motorbike; foot 1 = the left one on the ground
  | { name: 'fall'; t: number }
  | { name: 'dizzy'; t: number }; // sitting on the ground, seeing stars
export type EmoteName = 'wave' | 'five' | 'dance' | 'laugh' | 'yes' | 'throw' | 'duck' | 'eat' | 'idle';

const cache = new Map<string, ReturnType<typeof sculpt>>();
const material = new THREE.MeshLambertMaterial({ vertexColors: true });
/** Metres covered in one full step cycle, so that feet don't skate. */
export const stride = (speed: number) => (speed < 3 ? 1.15 : speed < 6 ? 1.15 + (speed - 3) * 0.28 : 2 + (speed - 6) * 0.27);

export class Toon {
  /** Feet at y = 0, facing +x. */
  readonly root = new THREE.Group();
  readonly bones: THREE.Bone[];
  private mesh: THREE.SkinnedMesh;
  private hat: THREE.Object3D | null = null;
  private skeleton: THREE.Skeleton;

  constructor(figure: Figure, wear: Wear | null = null, readonly fine = true, private mat: THREE.Material = material) {
    this.bones = JOINT.map(() => new THREE.Bone());
    JOINT.forEach(([x, y, z], i) => {
      const p = PARENT[i] < 0 ? [0, 0, 0] : JOINT[PARENT[i]];
      this.bones[i].position.set(x - p[0], y - p[1], z - p[2]);
      if (PARENT[i] >= 0) this.bones[PARENT[i]].add(this.bones[i]);
    });
    this.root.add(this.bones[HIP]);
    this.root.updateMatrixWorld(true);
    this.skeleton = new THREE.Skeleton(this.bones);
    this.mesh = new THREE.SkinnedMesh(undefined, mat);
    this.mesh.castShadow = true;
    this.mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.1, 0), 2.2); // room for every pose, so nobody has to measure
    this.root.add(this.mesh);
    this.mesh.bind(this.skeleton, new THREE.Matrix4());
    this.dress(figure, wear);
  }

  /** Become someone, in these clothes. */
  dress(figure: Figure, wear: Wear | null = null) {
    const key = JSON.stringify([figure, wear?.outfit, wear?.shoes, this.fine]);
    const made = cache.get(key) ?? cache.set(key, sculpt(figure, wear, this.fine)).get(key)!;
    if (cache.size > 90) { // (trying on lots of clothes)
      const [oldest, old] = cache.entries().next().value!;
      old.geometry.dispose();
      cache.delete(oldest);
    }
    this.mesh.geometry = made.geometry;
    this.root.scale.setScalar(figure.size);
    this.hat?.removeFromParent();
    this.hat = null;
    if (wear?.hat) {
      this.hat = hatMesh(wear.hat, made.hat[1]);
      this.hat.position.y = HEAD_Y - JOINT[HEAD][1] + made.hat[0] - 0.03;
      this.bones[HEAD].add(this.hat);
    }
  }

  /** One moment of a movement, with an optional reaction on top. */
  pose(m: Move, emote: { name: EmoteName; t: number } | null = null) {
    const [hip, body, head, al, ar, ll, lr] = this.bones;
    for (const b of this.bones) b.rotation.set(0, 0, 0);
    hip.position.y = JOINT[HIP][1];
    body.scale.set(1, 1, 1);
    hip.scale.set(1, 1, 1);
    ll.scale.y = 1;
    const arms = (l: number, r: number, out = 0.12) => (al.rotation.set(out, 0, l), ar.rotation.set(-out, 0, r));
    const { sin, cos, abs } = Math;
    if (m.name === 'walk') {
      const s = sin(m.phase), k = m.run, reach = 0.62 + k * 0.45;
      ll.rotation.z = s * reach;
      lr.rotation.z = -s * reach;
      // Up in the middle of each step; when running, both feet leave the ground.
      hip.position.y += abs(cos(m.phase)) * (0.05 + k * 0.12) - (1 - abs(cos(m.phase))) * 0.05;
      if (m.skip) hip.position.y += Math.max(0, sin(m.phase * 2)) * 0.16;
      body.rotation.z = -0.06 - k * 0.2;
      body.rotation.y = s * 0.12;
      hip.rotation.x = cos(m.phase) * (0.05 - k * 0.02);
      head.rotation.z = k * 0.14 + abs(s) * 0.04;
      arms(-s * (0.7 + k * 0.6) + k * 0.35, s * (0.7 + k * 0.6) + k * 0.35, 0.16 + k * 0.14);
    } else if (m.name === 'fall') {
      const f = sin(m.t * 16);
      ll.rotation.set(-0.35, 0, 0.5 + f * 0.25);
      lr.rotation.set(0.35, 0, -0.35 - f * 0.25);
      al.rotation.set(2.3 + f * 0.3, 0, 0.2);
      ar.rotation.set(-2.3 + f * 0.3, 0, 0.2);
      head.rotation.z = 0.12;
    } else if (m.name === 'dizzy') {
      hip.position.y = 0.24;
      ll.rotation.set(0.35, 0, 1.5);
      lr.rotation.set(-0.35, 0, 1.4);
      body.rotation.set(sin(m.t * 7) * 0.12, 0, 0.12);
      head.rotation.set(sin(m.t * 7 + 1) * 0.3, 0, cos(m.t * 7) * 0.16);
      arms(-0.5, -0.5, 0.45);
    } else if (m.name === 'ride') {
      const c = m.crank;
      ll.rotation.set(-0.1, 0, (m.low ? 1.15 : 0.62) + (m.low ? 0 : sin(c) * 0.42));
      lr.rotation.set(0.1, 0, (m.low ? 1.15 : 0.62) - (m.low ? 0 : sin(c) * 0.42));
      if (m.foot) { // (short legs: they stretch a bit)
        ll.rotation.set(-0.1 + 0.6 * m.foot, 0, ll.rotation.z * (1 - m.foot) + 0.2 * m.foot);
        ll.scale.y = 1 + 0.65 * m.foot;
      }
      body.rotation.z = m.low ? -0.3 : -0.1;
      head.rotation.z = m.low ? 0.24 : 0.06;
      arms(1.25, 1.25, -0.04);
    } else if (m.name === 'sit' || m.name === 'slide' || m.name === 'swing') {
      const wave = m.name === 'swing' ? sin(m.t * 2.6) * 0.5 : 0;
      ll.rotation.z = lr.rotation.z = 1.4 + wave;
      hip.position.y = m.name === 'sit' ? 0.5 : 0.2;
      body.rotation.z = m.name === 'slide' ? 0.25 : -wave * 0.4;
      if (m.name === 'sit') arms(0.45, 0.45);
      else (al.rotation.set(2.5, 0, 0.2), ar.rotation.set(-2.5, 0, 0.2));
    } else { // idle, talk
      const b = sin(m.t * 2.6);
      body.scale.y = 1 + b * 0.018;
      head.rotation.set(sin(m.t * 0.9) * 0.05, sin(m.t * 0.7) * 0.22, 0);
      arms(b * 0.04, -b * 0.04, 0.16 + b * 0.02);
      if (m.name === 'talk') (head.rotation.z = sin(m.t * 9) * 0.07), ar.rotation.set(-0.3, 0, 1 + sin(m.t * 5) * 0.35);
    }
    if (!emote) return;
    const t = emote.t;
    switch (emote.name) {
      case 'wave': ar.rotation.set(-2.6 + sin(t * 11) * 0.4, 0, 0.2); head.rotation.x = 0.15; break;
      case 'five': ar.rotation.set(-0.2, 0, 2.5); hip.position.y += Math.max(0, sin(t * 6)) * 0.2; break;
      case 'dance':
        hip.position.y += abs(sin(t * 7)) * 0.2;
        hip.rotation.y = sin(t * 3.5) * 1.1;
        hip.rotation.x = sin(t * 7) * 0.16;
        al.rotation.set(2.5 + sin(t * 7) * 0.5, 0, 0);
        ar.rotation.set(-2.5 + sin(t * 7) * 0.5, 0, 0);
        ll.rotation.x = -Math.max(0, sin(t * 7)) * 0.6;
        lr.rotation.x = Math.max(0, -sin(t * 7)) * 0.6;
        break;
      case 'laugh': hip.position.y += abs(sin(t * 14)) * 0.05; body.rotation.z = 0.22; head.rotation.z = 0.2; arms(0.9, 0.9, -0.25); break;
      case 'yes': hip.position.y += abs(sin(t * 6)) * 0.34; al.rotation.set(2.6, 0, 0); ar.rotation.set(-2.6, 0, 0); break;
      case 'throw': ar.rotation.set(-0.1, 0, 3 - Math.min(1, t * 3) * 2.1); body.rotation.y = 0.35 - Math.min(1, t * 3) * 0.7; break;
      case 'eat': ar.rotation.set(0.45, 0, 1.75 + sin(t * 5) * 0.2); al.rotation.set(-0.1, 0, 0.7); head.rotation.z = -0.1 + sin(t * 10) * 0.05; break;
      case 'duck': hip.position.y = 0.3; ll.rotation.z = 1.1; lr.rotation.z = 1.1; body.rotation.z = -0.5; al.rotation.set(2.2, 0, 0.8); ar.rotation.set(-2.2, 0, 0.8); break;
    }
  }

  dispose() {
    this.root.removeFromParent();
    this.skeleton.dispose(); // geometry and material are shared
    if (this.mat !== material) this.mat.dispose();
  }
}
