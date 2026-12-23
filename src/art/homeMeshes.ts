// Everything that stands in the homes and shops, from a few simple shapes. Made on entering and
// freed on leaving (`free`): anything made with a Kit belongs to the room.
import * as THREE from 'three';
import type { Furniture, Room } from '../game/interiors';
import { CLOTHES } from '../game/wardrobe';
import { makeRider } from './eggMeshes';

/** Shapes hung in one parent. All come back so they can be named, tilted or moved. */
export class Kit {
  constructor(readonly at: THREE.Object3D) {}
  private add(geo: THREE.BufferGeometry, color: number, x: number, y: number, z: number, glow = false) {
    const m = new THREE.Mesh(geo, glow ? new THREE.MeshBasicMaterial({ color }) : new THREE.MeshLambertMaterial({ color }));
    m.position.set(x, y, z);
    m.userData.own = true;
    this.at.add(m);
    return m;
  }
  box(w: number, h: number, d: number, color: number, x = 0, y = h / 2, z = 0, glow = false) {
    return this.add(new THREE.BoxGeometry(w, h, d), color, x, y, z, glow);
  }
  can(top: number, bottom: number, h: number, color: number, x = 0, y = h / 2, z = 0, glow = false) {
    return this.add(new THREE.CylinderGeometry(top, bottom, h, 18), color, x, y, z, glow);
  }
  ball(r: number, color: number, x = 0, y = r, z = 0, glow = false) {
    return this.add(new THREE.SphereGeometry(r, 16, 12), color, x, y, z, glow);
  }
  ring(r: number, tube: number, color: number, x = 0, y = 0, z = 0) {
    return this.add(new THREE.TorusGeometry(r, tube, 8, 22), color, x, y, z);
  }
  /** A part of its own, to move as one. */
  group(name: string, x = 0, y = 0, z = 0) {
    const g = new THREE.Group();
    g.name = name;
    g.position.set(x, y, z);
    this.at.add(g);
    return new Kit(g);
  }
}

/** Frees everything of the room itself (people and animals share their shapes). */
export function free(scene: THREE.Object3D) {
  scene.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || !o.userData.own) return;
    o.geometry.dispose();
    const m = o.material as THREE.MeshLambertMaterial;
    m.map?.dispose();
    m.dispose();
  });
}

const signs = new Map<string, THREE.SpriteMaterial>();
/** A picture (an emoji) that floats: one texture for each, kept. */
export function emoji(icon: string, size = 1): THREE.Sprite {
  let m = signs.get(icon);
  if (!m) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d')!;
    g.font = '96px system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(icon, 64, 70);
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    signs.set(icon, (m = new THREE.SpriteMaterial({ map, transparent: true, depthTest: false })));
  }
  const s = new THREE.Sprite(m);
  s.scale.setScalar(size);
  s.renderOrder = 5;
  return s;
}

const WOOD = 0x8a5a36, WHITE = 0xffffff, INK = 0x1d1f22;
const RAINBOW = [0xff4f6d, 0xffb300, 0xffe14a, 0x22b573, 0x2f8fff, 0x9a5ae0];
export const FISH_COLORS = [0xff4f4f, 0xff9a2e, 0x2fc56a, 0x2f7fff, 0xa463f2];

type Draw = (k: Kit, f: Furniture) => void;
const legs = (k: Kit, f: Furniture, h = f.h) => { for (const x of [-1, 1]) for (const z of [-1, 1]) k.box(0.12, h, 0.12, f.color, x * (f.w / 2 - 0.1), h / 2, z * (f.d / 2 - 0.1)); };
const animal = (k: Kit, id: Parameters<typeof makeRider>[1], x: number, y: number, z: number, s = 1) => {
  const a = makeRider(null, id);
  if (a) a.position.set(x, y, z), a.scale.multiplyScalar(s), k.at.add(a);
  return a;
};
const flags = (k: Kit, w: number, y: number, z: number) => {
  const n = Math.round(w / 0.55);
  for (let i = 0; i < n; i++) k.can(0.2, 0, 0.36, RAINBOW[i % 6], -w / 2 + (i + 0.5) * (w / n), y - Math.sin(((i + 0.5) / n) * Math.PI) * 0.35, z).scale.z = 0.15;
};
/** One flower, tree or mushroom of a watered plant. */
export function bloom(k: Kit, n: number, color: number, s: number) {
  k.can(0.06 * s, 0.09 * s, 1.1 * s, 0x2f9a4a, 0, 0.55 * s);
  for (const x of [-1, 1]) k.ball(0.2 * s, 0x3fbf5a, x * 0.2 * s, 0.45 * s, 0).scale.set(1.3, 0.4, 0.7);
  if (n % 2) for (let i = 0; i < 6; i++) k.ball(0.2 * s, color, Math.cos(i * 1.047) * 0.27 * s, 1.2 * s + Math.sin(i * 1.047) * 0.27 * s, 0.05).scale.z = 0.5;
  else k.ball(0.38 * s, color, 0, 1.2 * s, 0);
  k.ball(0.17 * s, 0xffe14a, 0, 1.2 * s, 0.2 * s);
}

const DRAW: Record<string, Draw> = {
  mat: (k, f) => (k.box(f.w, 0.03, f.d, 0xff4f6d), k.box(f.w - 0.2, 0.04, f.d - 0.2, 0xffd23b)),
  sofa(k, f) {
    k.box(f.w, f.h, f.d, f.color);
    k.box(f.w, 1.1, 0.25, f.color, 0, 0.55, -f.d / 2 + 0.12);
    for (const s of [-1, 1]) k.box(0.25, 0.8, f.d, f.color, (s * (f.w - 0.25)) / 2), k.box(0.4, 0.35, 0.12, 0xffe14a, s * f.w * 0.22, f.h + 0.18, -f.d / 2 + 0.35).rotation.z = 0.5;
  },
  bed(k, f) {
    k.box(f.w, 0.35, f.d, WOOD);
    k.box(f.w - 0.1, 0.22, f.d - 0.1, f.color, 0, 0.45);
    k.box(f.w - 0.5, 0.18, 0.4, WHITE, 0, 0.62, -f.d / 2 + 0.3);
  },
  table(k, f) {
    k.box(f.w, 0.12, f.d, f.color, 0, f.h);
    legs(k, f);
    if (f.act === 'table') for (const x of [-0.3, 0.3]) k.can(0.2, 0.17, 0.1, 0xd99a4e, x, f.h + 0.12), k.ball(0.15, 0xfff6e8, x, f.h + 0.17);
    if (f.act === 'fridge') for (const z of [-0.3, 0.1, 0.4]) k.can(0.1, 0.07, 0.3, RAINBOW[Math.abs(Math.round(z * 7)) % 6], 0, f.h + 0.2, z);
  },
  counter(k, f) {
    k.box(f.w, f.h, f.d, f.color);
    k.box(f.w + 0.2, 0.1, f.d + 0.15, WHITE, 0, f.h + 0.05);
    k.box(0.45, 0.35, 0.35, INK, f.w * 0.3, f.h + 0.27);
    k.box(0.35, 0.15, 0.05, 0x7fff9a, f.w * 0.3, f.h + 0.35, 0.18, true);
  },
  lamp(k, f) {
    k.can(0.25, 0.3, 0.08, 0x555555);
    k.box(0.08, 1.4, 0.08, 0x555555);
    k.can(0.22, 0.36, 0.42, f.color, 0, 1.55).name = 'bulb';
  },
  rug: (k, f) => (k.box(f.w, 0.02, f.d, f.color), k.box(f.w * 0.8, 0.03, f.d * 0.74, WHITE), k.box(f.w * 0.72, 0.04, f.d * 0.62, f.color)),
  curtains(k, f) {
    for (let i = 0; i < 6; i++) if (f.w > 3 || (i > 0 && i < 5 ? false : true)) k.box(f.w / 9, f.h, 0.14, f.color, (i < 3 ? -1 : 1) * (f.w / 2 - (i % 3) * (f.w / 8)), 2.8 - f.h / 2);
    k.box(f.w + 0.3, 0.14, 0.2, 0xffd23b, 0, 2.85);
  },
  cupboard(k, f) {
    k.box(f.w, f.h, f.d, f.color);
    const side = f.w < f.d;
    for (const s of [-1, 1]) (side ? k.box(0.04, f.h - 0.3, f.d / 2 - 0.12, 0xffe9c0, f.x > 0 ? -f.w / 2 : f.w / 2, f.h / 2, (s * f.d) / 4) : k.box(f.w / 2 - 0.12, f.h - 0.3, 0.04, 0xffe9c0, (s * f.w) / 4, f.h / 2, f.d / 2));
    k.can(0.14, 0.1, 0.3, 0x2f8fff, 0, f.h + 0.15);
  },
  fridge(k, f) {
    k.box(f.w, f.h, f.d, f.color);
    k.box(0.06, 0.6, 0.06, 0x888888, 0.25, f.h * 0.68, f.d / 2);
    k.box(f.w, 0.03, 0.02, 0x9aa1b8, 0, f.h * 0.4, f.d / 2);
    for (const [x, y, c] of [[-0.2, 1.35, 0xff4f6d], [0, 1.15, 0xffb300], [-0.15, 0.95, 0x22b573]]) k.box(0.14, 0.14, 0.03, c, x, y, f.d / 2);
  },
  // --- pancake house ---
  stove(k, f) {
    k.box(f.w, f.h, f.d, f.color);
    k.box(f.w * 0.6, 0.45, 0.04, INK, 0, 0.42, f.d / 2);
    for (const x of [-0.6, -0.2, 0.2, 0.6]) k.can(0.05, 0.05, 0.08, 0xff4f6d, x, 0.8, f.d / 2).rotation.x = Math.PI / 2;
    const pan = k.group('pan', -0.35, f.h + 0.08, 0.05);
    pan.can(0.4, 0.34, 0.1, 0x33363f, 0, 0);
    pan.box(0.55, 0.06, 0.1, 0x33363f, -0.6, 0.03);
    k.can(0.36, 0.33, 0.012, 0xffc86a, -0.35, f.h + 0.16, 0.05).name = 'cake';
    k.can(0.36, 0.26, 0.06, WHITE, 0.52, f.h + 0.03, 0.05);
    k.group('stack', 0.52, f.h + 0.06, 0.05);
  },
  // --- music ---
  piano(k, f) {
    k.box(f.w, f.h, f.d * 0.7, f.color, 0, f.h / 2, -f.d * 0.15);
    k.box(f.w, 0.14, f.d, f.color, 0, 0.78);
    for (let i = 0; i < 8; i++) k.box(f.w / 9, 0.06, 0.32, RAINBOW[i % 6], -f.w / 2 + (i + 0.9) * (f.w / 8.8), 0.88, f.d / 2 - 0.12).name = `key${i}`;
  },
  drums(k, f) {
    k.can(0.45, 0.45, 0.5, f.color, 0, 0.45, 0.1).rotation.x = Math.PI / 2;
    k.can(0.36, 0.36, 0.04, WHITE, 0, 0.45, 0.37).rotation.x = Math.PI / 2;
    for (const [i, x, c] of [[0, -0.62, 0xffb300], [1, 0.62, 0x2f8fff]]) k.can(0.27, 0.27, 0.35, c, x, 0.75, 0.1).name = `key${i}`, k.can(0.25, 0.25, 0.02, WHITE, x, 0.93, 0.1);
    for (const x of [-0.75, 0.75]) k.can(0.32, 0.32, 0.03, 0xffd23b, x, 1.35, -0.25).rotation.z = x * 0.3, k.box(0.04, 1.3, 0.04, 0x888888, x, 0.65, -0.25);
  },
  guitar(k, f) {
    const g = k.group('axe', 0, 0, 0);
    g.at.rotation.z = -0.18;
    g.ball(0.4, f.color, 0, 0.45, 0).scale.z = 0.35;
    g.ball(0.3, f.color, 0, 0.88, 0).scale.z = 0.4;
    g.can(0.13, 0.13, 0.06, INK, 0, 0.62, 0.13).rotation.x = Math.PI / 2;
    g.box(0.12, 0.95, 0.08, WOOD, 0, 1.45, 0.04);
    g.box(0.22, 0.25, 0.1, INK, 0, 1.98, 0.04);
  },
  speaker(k, f) {
    k.box(f.w, f.h, f.d, f.color);
    const side = Math.abs(f.z) < 1.5;
    for (const [y, r] of [[f.h * 0.3, 0.3], [f.h * 0.72, 0.2]]) for (const [q, c] of [[r, 0x55606e], [r * 0.5, 0xff4f9f]]) {
      const c1 = k.can(q, q, 0.05 + (r - q) * 0.2, c, side ? f.w / 2 : 0, y, side ? 0 : f.d / 2);
      side ? (c1.rotation.z = Math.PI / 2) : (c1.rotation.x = Math.PI / 2);
    }
  },
  // --- inventor ---
  machine(k, f) {
    const g = k.group('engine');
    g.box(f.w, f.h * 0.75, f.d, f.color);
    g.box(f.w * 0.8, 0.5, f.d * 0.8, 0x55606e, 0, f.h * 0.85);
    for (let i = 0; i < 4; i++) g.ball(0.17, [0xff3a4a, 0xffd21f, 0x2fd06a, 0x2f8fff][i], -1.05 + i * 0.7, 0.75, f.d / 2, true).name = `button${i}`;
    g.can(0.42, 0.42, 0.06, WHITE, -0.9, 1.45, f.d / 2).rotation.x = Math.PI / 2;
    g.box(0.05, 0.32, 0.04, 0xff3a4a, -0.9, 1.55, f.d / 2 + 0.05).name = 'needle';
    for (const [x, r, c] of [[0.35, 0.42, 0xffc92e], [1.05, 0.3, 0xff7a2e]]) gear(g, x, 1.4, f.d / 2 + 0.05, r, c).name = 'gear';
    g.can(0.16, 0.2, 0.9, 0xff4f6d, -1.1, f.h + 0.35, -0.2);
    g.can(0.3, 0.12, 0.3, 0xffd23b, 0.9, f.h + 0.3, 0);
    g.ball(0.16, 0xfff2a8, 0, f.h + 0.32, 0, true);
  },
  gears(k, f) {
    gear(k, -0.35, 1.9, 0, 0.6, f.color);
    gear(k, 0.5, 1.35, 0, 0.4, 0x35c4e8);
  },
  barrel(k, f) {
    k.can(f.w * 0.42, f.w * 0.42, f.h, f.color);
    k.can(f.w * 0.5, f.w * 0.5, f.h * 0.4, f.color, 0, f.h / 2);
    for (const y of [0.2, 0.8]) k.can(f.w * 0.46, f.w * 0.46, 0.07, INK, 0, f.h * y);
  },
  bench(k, f) {
    k.box(f.w, 0.12, f.d, f.color, 0, f.h);
    legs(k, f);
    if (f.h > 0.6) k.box(0.3, 0.2, 0.5, 0xff4f6d, 0, f.h + 0.16, -0.6), k.can(0.12, 0.12, 0.4, 0x35c4e8, 0, f.h + 0.25, 0.1), k.ball(0.15, 0x3ecf6a, 0.1, f.h + 0.2, 0.7);
  },
  // --- games room ---
  bigtv(k, f) {
    k.box(f.w, 0.5, f.d, 0xffffff);
    k.box(f.w, 1.7, 0.16, f.color, 0, 1.45);
    k.box(f.w - 0.24, 1.46, 0.02, 0x35d0c8, 0, 1.45, 0.1, true).name = 'screen';
  },
  cabinet(k, f) {
    k.box(f.w, f.h, f.d, f.color);
    k.box(f.w - 0.2, 0.6, 0.04, 0xfff06a, 0, f.h * 0.72, f.d / 2, true);
    k.box(f.w, 0.12, 0.4, INK, 0, 0.95, f.d / 2 + 0.1);
    k.ball(0.09, 0xff3a4a, -0.2, 1.12, f.d / 2 + 0.15);
    for (const x of [0.05, 0.25]) k.can(0.06, 0.06, 0.06, 0x3ecf6a, x, 1.03, f.d / 2 + 0.15);
  },
  beanbag: (k, f) => (k.ball(0.55, f.color, 0, 0.32).scale.set(1, 0.65, 0.95), k.ball(0.36, f.color, 0, 0.62, -0.25)),
  // --- cats ---
  cattree(k, f) {
    k.box(f.w, 0.1, f.d, 0xff8ac4);
    k.can(0.1, 0.1, f.h, f.color);
    for (const [y, x] of [[0.8, 0.2], [1.5, -0.2], [f.h, 0]]) k.can(0.42, 0.42, 0.1, 0xa463f2, x, y);
  },
  box(k, f) {
    for (const s of [-1, 1]) k.box(f.w, f.h, 0.06, f.color, 0, f.h / 2, (s * f.d) / 2), k.box(0.06, f.h, f.d, f.color, (s * f.w) / 2), k.box(0.4, 0.04, f.d, f.color, s * (f.w / 2 + 0.17), f.h - 0.06).rotation.z = -s * 0.5;
  },
  basket: (k, f) => (k.can(0.5, 0.4, 0.35, f.color), k.can(0.42, 0.42, 0.06, 0xff8ac4, 0, 0.36)),
  plant: (k, f) => (k.can(0.32, 0.24, 0.5, 0xe8683a), k.ball(0.45, f.color, 0, 0.95), k.ball(0.28, 0x2f9a4a, 0.25, 1.2), k.ball(0.12, 0xff6fae, -0.2, 1.2, 0.3)),
  paws(k, f) {
    for (const [x, y] of [[-0.8, 1.6], [0.1, 2.1], [0.9, 1.5]]) {
      k.ball(0.17, f.color, x, y).scale.z = 0.2;
      for (const a of [-0.8, 0, 0.8]) k.ball(0.08, f.color, x + Math.sin(a) * 0.27, y + Math.cos(a) * 0.27).scale.z = 0.2;
    }
  },
  // --- disco ---
  booth(k, f) {
    k.box(f.w, f.h, f.d, f.color);
    for (let i = 0; i < 6; i++) k.box(0.28, 0.12 + ((i * 7) % 5) * 0.14, 0.04, RAINBOW[i], -0.9 + i * 0.36, 0.55, f.d / 2, true);
    for (const x of [-0.6, 0.6]) k.can(0.32, 0.32, 0.05, INK, x, f.h + 0.03), k.can(0.1, 0.1, 0.06, 0xffd23b, x, f.h + 0.04);
  },
  dancefloor(k, f) {
    for (let x = 0; x < 6; x++) for (let z = 0; z < 4; z++) k.box(f.w / 6 - 0.05, 0.04, f.d / 4 - 0.05, RAINBOW[(x + z * 2) % 6], -f.w / 2 + (x + 0.5) * (f.w / 6), 0.02, -f.d / 2 + (z + 0.5) * (f.d / 4), true).name = 'tile';
  },
  ball: (k) => (k.box(0.03, 0.5, 0.03, 0xffffff, 0, 3.6), (k.at.add(discoBall()))),
  // --- painter ---
  easel(k, f) {
    for (const x of [-0.6, 0.6]) k.box(0.08, f.h, 0.08, f.color, x, f.h / 2, -0.1).rotation.z = -x * 0.15;
    k.box(1.3, 0.08, 0.2, f.color, 0, 0.75, 0.05);
    k.box(1.4, 1.1, 0.06, WHITE, 0, 1.35, 0.08).name = 'canvas';
  },
  statue: (k, f) => (k.box(0.9, 0.5, 0.9, 0x9aa6b8), k.can(0.25, 0.38, 0.9, f.color, 0, 0.95), k.ball(0.3, f.color, 0, 1.65), k.box(0.12, 0.12, 0.3, f.color, 0, 1.62, 0.3), k.can(0.33, 0.33, 0.08, 0xff4f6d, 0, 1.88)),
  bucket: (k, f) => (k.can(0.22, 0.18, 0.42, 0xb8c4d6), k.can(0.2, 0.2, 0.04, f.color, 0, 0.42), k.box(0.05, 0.6, 0.05, WOOD, 0.05, 0.6).rotation.z = 0.3),
  picture(k, f) {
    k.box(f.w, f.h, 0.08, WOOD, 0, 1.9);
    k.box(f.w - 0.16, f.h - 0.16, 0.09, 0xfff6e0, 0, 1.9);
    k.ball(0.2, f.color, -0.1, 1.95, 0.05).scale.z = 0.1;
    k.box(f.w - 0.2, 0.18, 0.1, 0x3fbf5a, 0, 1.9 - f.h / 2 + 0.2);
  },
  splats(k, f) {
    for (let i = 0; i < 11; i++) k.can(0.12 + (i % 4) * 0.09, 0.12 + (i % 4) * 0.09, 0.02, RAINBOW[i % 6], Math.cos(i * 2.4) * f.w * 0.42 * Math.sqrt(i / 11), 0.01, Math.sin(i * 2.4) * f.d * 0.45 * Math.sqrt(i / 11));
  },
  // --- magician ---
  cups(k, f) {
    k.box(f.w, f.h - 0.1, f.d, f.color);
    k.box(f.w + 0.2, 0.1, f.d + 0.2, 0xffd23b, 0, f.h - 0.05);
    for (let i = 0; i < 3; i++) k.can(0.17, 0.27, 0.5, 0xff3a4a, (i - 1) * 0.75, f.h + 0.25).name = `cup${i}`;
    k.ball(0.15, 0xffe14a, 0, f.h + 0.15).name = 'pea';
  },
  hat(k, f) {
    k.can(0.6, 0.6, 0.06, f.color);
    k.can(0.42, 0.36, f.h, f.color);
    k.can(0.39, 0.38, 0.14, 0xff3a4a, 0, 0.2);
    animal(k, 'rabbit', 0, f.h - 0.15, 0, 0.8);
  },
  starbox(k, f) {
    k.box(f.w, f.h, f.d, f.color);
    for (let i = 0; i < 6; i++) k.ball(0.1, 0xffd23b, -0.3 + (i % 2) * 0.6, 0.35 + i * 0.3, f.d / 2, true).scale.z = 0.3;
  },
  stars(k, f) {
    for (let i = 0; i < 12; i++) {
      const s = k.can(0.2, 0.2, 0.02, f.color, Math.cos(i * 2.4) * f.w * 0.5 * Math.sqrt(i / 12), 0.01, Math.sin(i * 2.4) * f.d * 0.5 * Math.sqrt(i / 12));
      s.scale.setScalar(0.5 + (i % 3) * 0.35);
    }
  },
  // --- pirate ---
  wheel(k, f) {
    k.box(0.2, 1, 0.3, WOOD, 0, 0.5, -0.1);
    const w = k.group('turn', 0, 1.25, 0.1);
    w.ring(0.5, 0.07, f.color);
    for (let i = 0; i < 4; i++) w.box(1.5, 0.07, 0.07, f.color, 0, 0).rotation.z = (i * Math.PI) / 4;
  },
  globe: (k, f) => (k.can(0.1, 0.32, 0.6, WOOD), k.ball(0.42, f.color, 0, 0.98), k.ball(0.3, 0x3fbf5a, 0.13, 1.08, 0.12), k.ball(0.22, 0x3fbf5a, -0.2, 0.85, 0.15)),
  parrot(k) {
    k.box(0.08, 1.1, 0.08, WOOD);
    k.box(0.7, 0.08, 0.08, WOOD, 0, 1.1);
    k.can(0.3, 0.35, 0.06, WOOD);
    k.ball(0.22, 0x22c55e, 0, 1.4).scale.y = 1.3;
    k.ball(0.17, 0xff4f4f, 0, 1.75, 0.03);
    k.can(0, 0.07, 0.16, 0xffd23b, 0, 1.73, 0.23).rotation.x = Math.PI / 2;
    k.box(0.12, 0.5, 0.05, 0x2f8fff, 0, 1.05, -0.15);
  },
  chest(k, f) {
    k.box(f.w, f.h * 0.65, f.d, f.color);
    k.box(f.w - 0.2, 0.1, f.d - 0.2, 0xffd23b, 0, f.h * 0.62, 0, true);
    for (const x of [-0.45, 0.45]) k.box(0.12, f.h * 0.67, f.d + 0.04, 0xffc400, x);
    const lid = k.group('lid', 0, f.h * 0.65, -f.d / 2);
    lid.box(f.w + 0.05, 0.3, f.d + 0.05, f.color, 0, 0.15, f.d / 2);
    lid.box(0.25, 0.3, 0.08, 0xffc400, 0, 0.05, f.d + 0.03);
  },
  hammock(k, f) {
    for (const z of [-1, 1]) k.box(0.12, 1.3, 0.12, WOOD, 0, 0.65, (z * f.d) / 2);
    k.ball(0.6, f.color, 0, 0.6).scale.set(0.9, 0.3, 1.6);
  },
  sail(k, f) {
    k.box(f.w, f.h, 0.06, f.color, 0, 2);
    k.ball(0.32, WHITE, 0, 2.15, 0.03).scale.z = 0.2;
    k.box(0.32, 0.25, 0.08, WHITE, 0, 1.85, 0.02);
    for (const x of [-0.12, 0.12]) k.ball(0.09, INK, x, 2.15, 0.09).scale.z = 0.3;
    for (const r of [-0.4, 0.4]) k.box(1.3, 0.12, 0.05, WHITE, 0, 1.68, 0.03).rotation.z = r;
  },
  // --- ghost ---
  clock(k, f) {
    k.box(f.w, f.h, f.d, f.color);
    k.can(0.28, 0.28, 0.05, 0xfff6d8, 0, f.h - 0.42, f.d / 2).rotation.x = Math.PI / 2;
    k.box(0.04, 0.2, 0.03, INK, 0, f.h - 0.34, f.d / 2 + 0.04);
    k.box(0.45, 0.9, 0.03, 0x2a1a14, 0, 0.8, f.d / 2);
    k.ball(0.13, 0xffd23b, 0, 0.6, f.d / 2 + 0.04);
  },
  web(k) {
    for (let i = 0; i < 4; i++) k.box(1.7, 0.02, 0.02, 0xdfe4ff, 0.3, 2.2).rotation.z = (i * Math.PI) / 4;
    for (const r of [0.3, 0.55, 0.8]) k.ring(r, 0.012, 0xdfe4ff, 0.3, 2.2);
    k.ball(0.12, INK, 0.1, 1.9, 0.1);
  },
  // --- jungle ---
  sprout(k, f) {
    k.can(0.42, 0.3, 0.5, f.color);
    k.can(0.37, 0.37, 0.04, 0x5a3a26, 0, 0.5);
    const s = k.group('grow', 0, 0.5, 0);
    s.can(0.03, 0.04, 0.25, 0x3fbf5a);
    for (const x of [-1, 1]) s.ball(0.12, 0x5fdc6a, x * 0.1, 0.26, 0).scale.set(1.3, 0.4, 0.8);
  },
  pond(k, f) {
    k.can(0.5, 0.52, f.h, 0x9aa6b8).scale.set(f.w, 1, f.d);
    k.can(0.45, 0.45, 0.03, f.color, 0, f.h).scale.set(f.w, 1, f.d);
    animal(k, f.h > 0.2 ? 'duck' : 'frog', 0.2, f.h, 0, 0.8);
  },
  vines(k, f) {
    for (let i = 0; i < 13; i++) {
      const len = 0.7 + ((i * 5) % 7) * 0.24, x = -f.w / 2 + (i + 0.5) * (f.w / 13);
      k.box(0.07, len, 0.05, f.color, x, 3 - len / 2);
      k.ball(0.17, i % 3 ? 0x5fdc6a : 0xff6fae, x, 3 - len, 0.05);
    }
  },
  palm(k, f) {
    for (let i = 0; i < 4; i++) k.can(0.13, 0.17, 0.5, WOOD, i * 0.05, 0.25 + i * 0.48);
    for (let i = 0; i < 6; i++) {
      const l = k.box(1.1, 0.05, 0.26, f.color, 0.2 + Math.cos(i * 1.05) * 0.45, 2.1, Math.sin(i * 1.05) * 0.45);
      l.rotation.set(0, -i * 1.05, -0.35);
    }
    for (const x of [0.05, 0.35]) k.ball(0.13, 0x6a4a30, x, 1.95, 0.15);
  },
  // --- aquarium ---
  tank(k, f) {
    k.box(f.w, 0.4, f.d, 0x1f5fa8);
    k.box(f.w, f.h - 0.5, 0.1, 0x2fa8e8, 0, 0.4 + (f.h - 0.5) / 2, -f.d / 2);
    k.box(f.w, 0.12, f.d, 0xffe0a0, 0, 0.46);
    k.box(f.w, 0.12, f.d, 0x1f5fa8, 0, f.h);
    for (const x of [-1, 1]) k.box(0.1, f.h, f.d, 0x1f5fa8, (x * f.w) / 2);
    for (const [x, c] of [[-2.4, 0x22c55e], [-0.9, 0xff6fae], [1.1, 0x22c55e], [2.5, 0xffb300]]) for (const s of [-0.1, 0.1]) k.can(0.03, 0.06, 0.6 + s * 2, c, x + s, 0.75, -0.25).rotation.z = s * 2;
    FISH_COLORS.forEach((c, i) => {
      const g = k.group(`fish${i}`, -2.3 + i * 1.15, 1.3 + (i % 2) * 0.3, 0.1);
      g.ball(0.25, c, 0, 0).scale.set(1.25, 0.9, 0.5);
      g.can(0, 0.2, 0.28, c, -0.4, 0).rotation.z = -Math.PI / 2;
      g.ball(0.07, WHITE, 0.15, 0.07, 0.12), g.ball(0.035, INK, 0.17, 0.07, 0.18);
      g.ball(0.11, 0x8a1a2a, 0.27, -0.05, 0.05).name = 'mouth';
    });
  },
  shells(k) {
    for (let i = 0; i < 9; i++) k.ball(0.12, [0xffd0a0, 0xff8a5c, 0xffffff][i % 3], Math.cos(i * 2.4) * 0.45 * Math.sqrt(i), 0.03, Math.sin(i * 2.4) * 0.3 * Math.sqrt(i)).scale.y = 0.4;
  },
  // --- upside down ---
  bell(k, f) {
    k.box(0.03, 1.5, 0.03, WHITE, 0, 3.05);
    const b = k.group('ding', 0, 2.35, 0);
    b.can(0.12, 0.34, 0.45, f.color, 0, 0);
    b.ball(0.12, 0xffd23b, 0, -0.24);
    k.can(0.42, 0.42, 0.02, f.color, 0, 0.01);
  },
  uplamp: (k, f) => (k.box(0.05, 0.7, 0.05, 0x555555), k.can(0.42, 0.18, 0.35, f.color, 0, 0.8), k.ball(0.16, WHITE, 0, 1, 0, true)),
  // --- giant ---
  bigchair(k, f) {
    for (const x of [-1, 1]) for (const z of [-1, 1]) k.box(0.3, 2, 0.3, f.color, x * (f.w / 2 - 0.15), 1, z * (f.d / 2 - 0.15));
    k.box(f.w, 0.3, f.d, f.color, 0, 2.1);
    for (const x of [-1, 1]) k.box(0.3, 1.8, 0.3, f.color, x * (f.w / 2 - 0.15), 3.1, -f.d / 2 + 0.15);
    k.box(f.w, 0.6, 0.2, f.color, 0, 3.6, -f.d / 2 + 0.15);
  },
  shoe(k, f) {
    const s = f.w / 2.8;
    k.box(f.w, 0.2 * s, f.d, WHITE);
    k.ball(0.62 * s, f.color, f.w * 0.27, 0.45 * s).scale.set(1, 0.75, f.d / 1.3 / s);
    k.box(f.w * 0.55, 1 * s, f.d * 0.86, f.color, -f.w * 0.2, 0.7 * s);
    for (const x of [0.05, 0.25]) k.box(0.1 * s, 0.09 * s, f.d * 0.75, 0xffe14a, f.w * x, 1.02 * s - x * s);
  },
  mug: (k, f) => (k.can(0.65, 0.55, f.h, f.color), k.can(0.57, 0.57, 0.05, 0x6a3a1e, 0, f.h), k.ring(0.4, 0.11, f.color, 0.75, f.h / 2), k.box(0.5, 0.5, 0.05, 0xff4f6d, 0, f.h / 2, 0.62).rotation.z = 0.78),
  cheese(k, f) {
    k.can(f.w * 0.62, f.w * 0.62, f.h, f.color).scale.z = 0.8;
    for (const [x, y] of [[-0.4, 0.6], [0.1, 0.35], [0.5, 0.7]]) k.ball(0.15, 0xd99a10, x, y, 0.66).scale.z = 0.4;
  },
  bigball: (k, f) => (k.ball(0.7, f.color), k.can(0.71, 0.71, 0.2, WHITE, 0, 0.7)),
  // --- party ---
  birthday(k, f) {
    k.box(f.w, 0.1, f.d, f.color, 0, f.h);
    k.box(f.w - 0.1, f.h, f.d - 0.1, WHITE);
    const c = k.group('sweet', 0, f.h + 0.05, 0.05);
    c.can(0.62, 0.62, 0.35, 0xffb0cf), c.can(0.64, 0.6, 0.1, WHITE, 0, 0.36);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2, x = Math.cos(a) * 0.4, z = Math.sin(a) * 0.4;
      c.can(0.035, 0.035, 0.28, RAINBOW[i], x, 0.52, z);
      c.ball(0.075, 0xffa01f, x, 0.75, z, true).name = `flame${i}`;
    }
    const g = k.group('present', 0, f.h + 0.05, 0.05);
    g.box(0.9, 0.7, 0.8, 0x2f8fff), g.box(0.18, 0.72, 0.82, 0xffd23b), g.box(0.92, 0.72, 0.16, 0xffd23b);
    for (const x of [-0.18, 0.18]) g.ball(0.17, 0xffd23b, x, 0.78).scale.z = 0.5;
    g.at.visible = false;
  },
  balloons(k, f) {
    for (const [x, y, i] of [[-0.25, 2, 0], [0.25, 2.2, 1], [0, 2.6, 3]]) k.ball(0.28, i ? RAINBOW[i] : f.color, x, y).scale.y = 1.2, k.box(0.015, y, 0.015, WHITE, x * 0.5, y / 2).rotation.z = -x * 0.25;
    k.box(0.3, 0.2, 0.3, 0xffd23b);
  },
  bunting: (k, f) => flags(k, f.w, 2.7, 0),
  gifts: (k) => (k.box(0.8, 0.5, 0.8, 0x22b573), k.box(0.15, 0.52, 0.82, WHITE), k.box(0.5, 0.4, 0.5, 0xff4f6d, 0.05, 0.7), k.box(0.52, 0.42, 0.1, 0xffe14a, 0.05, 0.7)),
  confetti(k, f) {
    for (let i = 0; i < 40; i++) k.box(0.12, 0.01, 0.07, RAINBOW[i % 6], Math.cos(i * 2.4) * f.w * 0.5 * Math.sqrt(i / 40), 0.01, Math.sin(i * 2.4) * f.d * 0.5 * Math.sqrt(i / 40)).rotation.y = i;
  },
  // --- bakery ---
  cakestand(k, f) {
    k.box(f.w, f.h - 0.1, f.d, 0xffb0cf);
    k.box(f.w + 0.15, 0.1, f.d + 0.15, WHITE, 0, f.h - 0.05);
    k.can(0.6, 0.35, 0.08, 0x9fe0ff, 0, f.h + 0.04);
    k.group('tower', 0, f.h + 0.08, 0);
    k.group('next', 0, f.h + 0.5, 0);
  },
  oven: (k, f) => (k.box(f.w, f.h, f.d, f.color), k.box(f.w - 0.4, 0.55, 0.04, 0xff8a2a, 0, 0.65, f.d / 2, true), k.box(f.w - 0.3, 0.08, 0.1, WHITE, 0, 1.05, f.d / 2), k.can(0.2, 0.2, 1.2, 0x7a88a0, 0.4, f.h + 0.5)),
  shelf(k, f) {
    for (const y of [0.5, 1.1, 1.7]) {
      k.box(f.w, 0.08, f.d, f.color, 0, y);
      for (let i = 0; i < 4; i++) k.can(0.17, 0.13, 0.17, 0xd99a4e, -0.7 + i * 0.47, y + 0.12), k.ball(0.15, RAINBOW[(i + Math.round(y * 3)) % 6], -0.7 + i * 0.47, y + 0.24);
    }
    for (const x of [-1, 1]) k.box(0.08, f.h, f.d, f.color, (x * f.w) / 2);
  },
  sack: (k, f) => (k.ball(0.38, f.color, 0, 0.35), k.can(0.2, 0.12, 0.2, f.color, 0, 0.75), k.box(0.3, 0.2, 0.03, 0xc98a52, 0, 0.35, 0.37)),
  checks(k, f) {
    for (let x = 0; x < 6; x++) for (let z = 0; z < 4; z++) if ((x + z) % 2) k.box(f.w / 6, 0.02, f.d / 4, f.color, -f.w / 2 + (x + 0.5) * (f.w / 6), 0.01, -f.d / 2 + (z + 0.5) * (f.d / 4));
  },
  // --- shops ---
  rack(k, f) {
    const shirts = CLOTHES.filter((c) => c.slot === 'outfit');
    k.box(0.08, 0.08, f.d, 0x9aa1b8, 0, f.h);
    for (const z of [-1, 1]) k.box(0.08, f.h, 0.08, 0x9aa1b8, 0, f.h / 2, (z * f.d) / 2);
    for (let i = 0; i < 6; i++) k.box(0.5, 0.65, 0.2, shirts[i % shirts.length].color, 0, f.h - 0.42, -f.d / 2 + 0.3 + i * 0.4), k.box(0.8, 0.22, 0.18, shirts[i % shirts.length].color, 0, f.h - 0.2, -f.d / 2 + 0.3 + i * 0.4);
  },
  hats(k, f) {
    for (const [i, z] of [-0.85, 0, 0.85].entries()) {
      const c = CLOTHES.filter((o) => o.slot === 'hat')[i + (f.x > 0 ? 3 : 0)].color, y = 1 + i * 0.3;
      k.can(0.08, 0.25, y, f.color, 0, y / 2, z);
      k.ball(0.24, 0xffe0c0, 0, y + 0.15, z);
      k.can(0.42, 0.42, 0.05, c, 0, y + 0.3, z);
      i % 2 ? k.can(0.05, 0.28, 0.5, c, 0, y + 0.55, z) : k.can(0.26, 0.28, 0.35, c, 0, y + 0.48, z);
    }
  },
  tophat: (k, f) => (k.can(0.6, 0.6, 0.08, f.color), k.can(0.44, 0.38, f.h, f.color), k.can(0.42, 0.41, 0.2, 0xff4f6d, 0, 0.25)),
  shoes(k, f) {
    const list = CLOTHES.filter((c) => c.slot === 'shoes');
    for (const [r, y] of [0.35, 0.95, 1.55].entries()) {
      k.box(f.w, 0.08, f.d, f.color, 0, y);
      for (let i = 0; i < 4; i++) for (const s of [-0.1, 0.1]) k.box(0.4, 0.15, 0.15, list[(i + r * 2) % list.length].color, -0.1, y + 0.12, -f.d / 2 + 0.4 + i * 0.7 + s), k.box(0.17, 0.2, 0.15, list[(i + r * 2) % list.length].color, 0.05, y + 0.22, -f.d / 2 + 0.4 + i * 0.7 + s);
    }
    k.box(0.06, f.h, f.d, 0x1f9fe8, f.w / 2);
  },
  mirror: (k, f) => (k.box(f.w, f.h, 0.12, 0xffd23b), k.box(f.w - 0.2, f.h - 0.2, 0.14, f.color, 0, f.h / 2), k.box(0.1, 1.2, 0.15, WHITE, -0.2, f.h / 2).rotation.z = -0.5),
};

function gear(k: Kit, x: number, y: number, z: number, r: number, color: number) {
  const g = k.group('gear', x, y, z);
  g.can(r, r, 0.08, color, 0, 0).rotation.x = Math.PI / 2;
  g.can(r * 0.35, r * 0.35, 0.1, WHITE, 0, 0).rotation.x = Math.PI / 2;
  for (let i = 0; i < 4; i++) g.box(r * 2.45, r * 0.3, 0.08, color, 0, 0).rotation.z = (i * Math.PI) / 4;
  return g.at;
}
function discoBall() {
  const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.45, 1), new THREE.MeshPhongMaterial({ color: 0xdfe8ff, flatShading: true, shininess: 90, emissive: 0x33406a }));
  m.position.y = 3;
  m.name = 'mirrorball';
  m.userData.own = true;
  return m;
}

export function buildFurniture(f: Furniture): THREE.Group {
  const g = new THREE.Group(), k = new Kit(g);
  g.position.set(f.x, 0, f.z);
  if (f.shape === 'cat') {
    animal(k, 'cat', 0, 0, 0, 1.3);
    return g;
  }
  const over = f.shape.startsWith('!'), draw = DRAW[over ? f.shape.slice(1) : f.shape];
  if (draw) draw(k, f);
  else k.box(f.w, f.h, f.d, f.color);
  if (over) (g.rotation.z = Math.PI), (g.position.y = f.shape === '!picture' ? 3.9 : 3.8); // (the upside-down house)
  return g;
}

/** Floor, walls and windows, in the colours of the home. */
export function buildShell(scene: THREE.Object3D, room: Room, high = 3) {
  const k = new Kit(scene), { w, d } = room;
  k.box(w, 0.2, d, room.floor, 0, -0.1);
  k.box(w + 0.4, high, 0.2, room.wall, 0, high / 2, -d / 2 - 0.1);
  const side = new THREE.Color(room.wall).multiplyScalar(0.92).getHex();
  for (const s of [-1, 1]) k.box(0.2, high, d, side, (s * (w + 0.2)) / 2);
  k.box(w, 0.16, 0.06, 0xffffff, 0, 0.08, -d / 2 + 0.03);
  // Two windows to the sky, up high, clear of what hangs there.
  for (const s of [-1, 1]) k.box(0.05, 1.1, 1.3, 0xffffff, s * (w / 2 - 0.01), 1.9, 0.4), k.box(0.06, 0.95, 1.12, 0x9fd4ff, s * (w / 2 - 0.02), 1.9, 0.4, true);
}
