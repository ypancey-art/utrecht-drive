// Things built in code for the city jobs: roof signs and lights, a ladder, flames, water, markers.
import * as THREE from 'three';
import { groundOffset } from '../game/car';
import type { CarDims } from '../game/cars';
import type { JobKind } from '../game/jobs';

const lambert = (color: number) => new THREE.MeshLambertMaterial({ color });
function box(w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  return m;
}

/** An emoji or short word as a floating picture. */
export function emoji(text: string, size = 1.6): THREE.Sprite {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.font = '96px system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 64, 70);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  s.scale.setScalar(size);
  return s;
}

export function disposeMesh(o: THREE.Object3D) {
  o.removeFromParent();
  o.traverse((c) => {
    const m = c as THREE.Mesh;
    if (!m.material) return;
    for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
      (mat as THREE.SpriteMaterial).map?.dispose();
      mat.dispose();
    }
    if (m.isMesh) m.geometry.dispose();
  });
}

/** What turns an ordinary car into a job vehicle. Add `group` to the car's body. */
export function jobKit(kind: JobKind, d: CarDims): { group: THREE.Group; flash: (t: number) => void } {
  const group = new THREE.Group();
  const floor = -groundOffset(d.wheelR), roof = d.height + floor;
  const stripe = (color: number, y: number, h: number, inset = 0.02) => {
    for (const side of [-1, 1]) group.add(box(d.length * 0.6, h, 0.02, lambert(color), 0, floor + y, side * (d.width / 2 - inset)));
  };
  let lights: [THREE.MeshBasicMaterial, THREE.MeshBasicMaterial] | null = null;
  const lightBar = (x = -0.2) => {
    group.add(box(0.3, 0.08, d.width * 0.55, lambert(0x1c1d20), x, roof + 0.02, 0));
    lights = [new THREE.MeshBasicMaterial({ color: 0x2050ff }), new THREE.MeshBasicMaterial({ color: 0x2050ff })];
    lights.forEach((m, i) => group.add(box(0.26, 0.12, d.width * 0.24, m, x, roof + 0.1, ((i ? 1 : -1) * d.width) / 7)));
  };
  if (kind === 'taxi') {
    const sign = box(0.3, 0.26, 0.7, new THREE.MeshBasicMaterial({ color: 0xffe14d }), -0.1, roof + 0.13, 0);
    const word = emoji('🚕', 0.7);
    word.position.set(-0.1, roof + 0.55, 0);
    group.add(sign, word);
    stripe(0x1d1f22, 0.75, 0.12);
  } else if (kind === 'ambulance') {
    lightBar();
    stripe(0xe0262f, 0.75, 0.22);
    for (const side of [-1, 1]) {
      const z = side * (d.width / 2 + 0.01);
      group.add(box(0.5, 0.16, 0.02, lambert(0xe0262f), -0.6, floor + 1.25, z), box(0.16, 0.5, 0.02, lambert(0xe0262f), -0.6, floor + 1.25, z));
    }
  } else if (kind === 'fire') {
    lightBar(d.length * 0.14); // in front of the ladder
    stripe(0xf2c14e, 0.75, 0.14, 0.16);
    const steel = lambert(0xc9ced3), len = d.length * 0.6, x = -d.length * 0.2;
    for (const z of [-0.35, 0.35]) group.add(box(len, 0.07, 0.07, steel, x, roof + 0.3, z));
    for (let i = 0; i <= 8; i++) group.add(box(0.06, 0.05, 0.7, steel, x - len / 2 + (len * i) / 8, roof + 0.3, 0));
    for (const px of [x - len / 2, x + len / 2]) group.add(box(0.1, 0.3, 0.1, steel, px, roof + 0.14, 0));
  } else {
    lightBar();
    stripe(0x1f3f9a, 0.7, 0.16);
    stripe(0xf2b31a, 0.81, 0.05);
  }
  return {
    group,
    flash: (t) => {
      if (!lights) return;
      const on = Math.floor(t * 6) % 2 === 0;
      lights[0].color.setHex(on ? 0x6d95ff : 0x0a1440);
      lights[1].color.setHex(on ? 0x0a1440 : 0x6d95ff);
    },
  };
}

/** Cartoon flames; scale the group down as they are put out. */
export function flames(): { group: THREE.Group; flicker: (t: number) => void } {
  const group = new THREE.Group();
  const tongues: THREE.Mesh[] = [];
  for (let i = 0; i < 9; i++) {
    const inner = i % 3 === 0;
    const m = new THREE.Mesh(new THREE.ConeGeometry(inner ? 0.45 : 0.8, inner ? 1.6 : 2.4, 7).translate(0, 1, 0), new THREE.MeshBasicMaterial({ color: inner ? 0xffe14d : i % 2 ? 0xff7a1a : 0xe8361c }));
    m.position.set(((i % 5) - 2) * 0.7, (i % 2) * 0.5, ((i % 3) - 1) * 0.6);
    tongues.push(m);
    group.add(m);
  }
  return { group, flicker: (t) => tongues.forEach((m, i) => m.scale.set(1, 0.8 + 0.35 * Math.sin(t * 9 + i * 2.1), 1)) };
}

/** An arc of drops from the engine to the fire. */
export function waterJet(): { group: THREE.Group; spray: (from: THREE.Vector3, to: THREE.Vector3, t: number) => void } {
  const group = new THREE.Group();
  const geo = new THREE.SphereGeometry(0.16, 6, 4), mat = new THREE.MeshBasicMaterial({ color: 0x6fc3ff });
  for (let i = 0; i < 28; i++) group.add(new THREE.Mesh(geo, mat));
  return {
    group,
    spray: (from, to, t) =>
      group.children.forEach((m, i) => {
        const k = (i / 28 + t * 1.4) % 1;
        m.position.lerpVectors(from, to, k);
        m.position.y += Math.sin(k * Math.PI) * 3.5 + Math.sin(i * 7 + t * 20) * 0.12;
        m.position.x += Math.sin(i * 13) * 0.25 * k;
        m.position.z += Math.cos(i * 11) * 0.25 * k;
      }),
  };
}

/** A clinic sign: a red cross on a post. */
export function clinicSign(): THREE.Group {
  const g = new THREE.Group(), white = lambert(0xffffff), red = lambert(0xe0262f);
  g.add(box(0.2, 3, 0.2, lambert(0x8a8f96), 0, 1.5, 0), box(1.6, 1.6, 0.14, white, 0, 3.6, 0));
  g.add(box(1.1, 0.36, 0.18, red, 0, 3.6, 0), box(0.36, 1.1, 0.18, red, 0, 3.6, 0));
  return g;
}
