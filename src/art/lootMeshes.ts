// The silly loot, built in code. About 1.2 m, standing on y = 0.
import * as THREE from 'three';
import type { LootId } from '../game/getaways';

export function lootMesh(id: LootId): THREE.Group {
  const g = new THREE.Group();
  const mats = new Map<number, THREE.MeshLambertMaterial>();
  const add = (geo: THREE.BufferGeometry, color: number, x: number, y: number, z: number) => {
    const mat = mats.get(color) ?? mats.set(color, new THREE.MeshLambertMaterial({ color })).get(color)!;
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    g.add(m);
    return m;
  };
  if (id === 'cheese') {
    // A big wheel with a wedge cut out, and holes.
    add(new THREE.CylinderGeometry(0.75, 0.75, 0.6, 20, 1, false, 0.7, Math.PI * 2 - 0.9), 0xffc928, 0, 0.3, 0);
    for (const [x, y, z] of [[0.3, 0.61, 0.2], [-0.35, 0.61, -0.1], [0, 0.61, -0.45], [-0.15, 0.61, 0.42]])
      add(new THREE.CylinderGeometry(0.11, 0.11, 0.03, 10), 0xd99a12, x, y, z);
  } else if (id === 'cake') {
    [[0.7, 0.3, 0xf7b6c8, 0.15], [0.5, 0.28, 0xfff3df, 0.44], [0.3, 0.26, 0xf7b6c8, 0.71]].forEach(([r, h, c, y]) => add(new THREE.CylinderGeometry(r, r, h, 18), c, 0, y, 0));
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2, x = Math.cos(a) * 0.17, z = Math.sin(a) * 0.17;
      add(new THREE.CylinderGeometry(0.025, 0.025, 0.22, 6), 0x3aa0ff, x, 0.95, z);
      add(new THREE.SphereGeometry(0.05, 6, 4), 0xff8a1c, x, 1.1, z);
    }
  } else if (id === 'duck') {
    add(new THREE.SphereGeometry(0.6, 14, 10).scale(1.25, 0.75, 1), 0xffe02e, 0, 0.45, 0);
    add(new THREE.SphereGeometry(0.36, 14, 10), 0xffe02e, 0.5, 1.05, 0);
    add(new THREE.ConeGeometry(0.16, 0.34, 8).rotateZ(-Math.PI / 2), 0xff8a1c, 0.94, 1, 0);
    for (const z of [-0.2, 0.2]) add(new THREE.SphereGeometry(0.055, 8, 6), 0x1d1f22, 0.74, 1.18, z);
  } else {
    const gold = 0xe8b923;
    for (const x of [-0.6, 0.6]) add(new THREE.TorusGeometry(0.4, 0.06, 8, 20), gold, x, 0.46, 0);
    const bar = (ax: number, ay: number, bx: number, by: number) => {
      const m = add(new THREE.BoxGeometry(Math.hypot(bx - ax, by - ay), 0.08, 0.08), gold, (ax + bx) / 2, (ay + by) / 2, 0);
      m.rotation.z = Math.atan2(by - ay, bx - ax);
    };
    bar(-0.6, 0.46, -0.05, 0.46); bar(-0.6, 0.46, -0.3, 0.95); bar(-0.05, 0.46, -0.3, 0.95);
    bar(-0.05, 0.46, 0.45, 0.95); bar(-0.3, 0.95, 0.45, 0.95); bar(0.6, 0.46, 0.4, 1.15);
    add(new THREE.BoxGeometry(0.3, 0.08, 0.16), 0x6b3a1f, -0.34, 1.02, 0);
    add(new THREE.BoxGeometry(0.08, 0.08, 0.55), gold, 0.4, 1.16, 0);
  }
  return g;
}
