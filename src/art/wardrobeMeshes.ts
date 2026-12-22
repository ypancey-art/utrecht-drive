// Hats, outfits and shoes as a few simple shapes put over a figure (feet at y = 0, facing +x).
import * as THREE from 'three';
import { garment, type Wear } from '../game/wardrobe';

const box = new THREE.BoxGeometry(1, 1, 1);
const ball = new THREE.SphereGeometry(0.5, 12, 8);
const cone = new THREE.ConeGeometry(0.5, 1, 12);
const tube = new THREE.CylinderGeometry(0.5, 0.5, 1, 14);
const wedge = new THREE.CylinderGeometry(0.6, 0.6, 1, 3);
const materials = new Map<number, THREE.Material>();
const mat = (c: number) => materials.get(c) ?? materials.set(c, new THREE.MeshLambertMaterial({ color: c })).get(c)!;

function put(g: THREE.Group, shape: THREE.BufferGeometry, color: number, sx: number, sy: number, sz: number, x: number, y: number, z = 0) {
  const m = new THREE.Mesh(shape, mat(color));
  m.scale.set(sx, sy, sz);
  m.position.set(x, y, z);
  g.add(m);
  return m;
}

/** A hat whose brim sits at y = 0, for a head about `size` wide. */
export function hatMesh(id: string | null, size: number): THREE.Group {
  const g = new THREE.Group(), c = garment(id);
  if (!c || c.slot !== 'hat') return g;
  const col = c.color;
  switch (c.id) {
    case 'cap': case 'propeller':
      put(g, ball, col, 1, 0.6, 1, 0, 0.02);
      put(g, box, col, 0.45, 0.07, 0.6, 0.6, 0.02);
      if (c.id === 'propeller') {
        put(g, tube, 0x222222, 0.08, 0.2, 0.08, 0, 0.4);
        put(g, box, 0xf5c518, 0.9, 0.04, 0.14, 0, 0.52);
      }
      break;
    case 'party':
      put(g, cone, col, 0.7, 0.9, 0.7, 0, 0.45);
      put(g, ball, 0xffffff, 0.18, 0.18, 0.18, 0, 0.92);
      break;
    case 'beanie':
      put(g, ball, col, 1.05, 0.8, 1.05, 0, 0.05);
      put(g, ball, 0xffffff, 0.3, 0.3, 0.3, 0, 0.55);
      break;
    case 'top':
      put(g, tube, col, 1.1, 0.07, 1.1, 0, 0.03);
      put(g, tube, col, 0.68, 0.7, 0.68, 0, 0.4);
      put(g, tube, 0xe5483c, 0.7, 0.12, 0.7, 0, 0.14);
      break;
    case 'cheese':
      put(g, wedge, col, 0.9, 0.35, 0.9, 0, 0.2);
      break;
    case 'duck':
      put(g, ball, col, 0.7, 0.45, 0.55, -0.05, 0.22);
      put(g, ball, col, 0.36, 0.36, 0.36, 0.2, 0.55);
      put(g, cone, 0xff7a1a, 0.18, 0.22, 0.18, 0.42, 0.53).rotation.z = -Math.PI / 2;
      break;
    case 'crown':
      put(g, tube, col, 0.75, 0.22, 0.75, 0, 0.12);
      for (let i = 0; i < 5; i++) put(g, cone, col, 0.2, 0.3, 0.2, Math.cos(i * 1.257) * 0.3, 0.36, Math.sin(i * 1.257) * 0.3);
      break;
  }
  g.scale.setScalar(size);
  return g;
}

/** Everything you wear, over the walking figure. */
export function clothes(wear: Wear): THREE.Group {
  const g = new THREE.Group();
  const hat = hatMesh(wear.hat, 0.72);
  hat.position.y = 1.62;
  g.add(hat);
  const outfit = garment(wear.outfit);
  if (outfit) {
    put(g, tube, outfit.color, 0.5, 0.42, 0.62, 0, 0.6);
    if (outfit.id === 'purple' || outfit.id === 'gold') put(g, box, outfit.id === 'gold' ? 0xe5483c : 0x35207a, 0.07, 0.75, 0.55, -0.32, 0.55).rotation.z = -0.25; // cape
  }
  const shoes = garment(wear.shoes);
  if (shoes) {
    const long = shoes.id === 'clown' || shoes.id === 'banana' ? 0.56 : 0.34;
    for (const z of [-0.15, 0.15]) {
      put(g, ball, shoes.color, long, 0.2, 0.24, long / 2 - 0.1, 0.09, z);
      if (shoes.id === 'rainbow') put(g, ball, 0x4dabff, 0.16, 0.16, 0.2, long - 0.14, 0.11, z);
    }
  }
  return g;
}

/** Little coloured dots left behind by rainbow shoes. */
export function makeTrail(scene: THREE.Scene) {
  const colors = [0xe5483c, 0xff8a3d, 0xf5c518, 0x43a75b, 0x2f7fd8, 0x8e5bd1];
  const dots = Array.from({ length: 18 }, (_, i) => {
    const m = new THREE.Mesh(ball, mat(colors[i % colors.length]));
    m.visible = false;
    scene.add(m);
    return m;
  });
  let next = 0;
  return {
    drop(x: number, y: number, z: number) {
      const m = dots[next++ % dots.length];
      m.position.set(x, y, z);
      m.scale.setScalar(0.3);
      m.visible = true;
    },
    update(dt: number) {
      for (const m of dots) if (m.visible && (m.scale.addScalar(-dt * 0.08), m.scale.x <= 0.02)) m.visible = false;
    },
  };
}
