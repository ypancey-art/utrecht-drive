// The eggs in the city and the animals from them: low-poly, from a few shared shapes and materials.
import * as THREE from 'three';
import type { AnimalId, Egg, Rarity } from '../game/eggs';

const EGG_COLOR: Record<Rarity, number> = { easy: 0xfff1cf, medium: 0x49c6e5, rare: 0xc86bff };
const eggGeo = new THREE.SphereGeometry(0.55, 10, 8).scale(1, 1.35, 1);

const materials = new Map<number, THREE.MeshLambertMaterial>();
const mat = (color: number) => materials.get(color) ?? materials.set(color, new THREE.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: 0.25 })).get(color)!;

/** All eggs as one instanced mesh (one draw call); found ones are shrunk away. */
export function buildEggs(eggs: Egg[]) {
  const mesh = new THREE.InstancedMesh(eggGeo, new THREE.MeshLambertMaterial({ emissive: 0x333333 }), eggs.length);
  eggs.forEach((e, i) => mesh.setColorAt(i, new THREE.Color(EGG_COLOR[e.rarity])));
  mesh.frustumCulled = false; // spread over the whole map
  const o = new THREE.Object3D();
  return {
    mesh,
    update(time: number, found: number[]) {
      eggs.forEach((e, i) => {
        o.position.set(e.x, e.y + 0.2 + Math.sin(time * 2 + i) * 0.2, e.z);
        o.rotation.set(0.15, time * 1.5 + i, 0);
        o.scale.setScalar(found.includes(i) ? 0 : 1);
        o.updateMatrix();
        mesh.setMatrixAt(i, o.matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

const ball = new THREE.SphereGeometry(0.5, 8, 6);
const box = new THREE.BoxGeometry(1, 1, 1);
const cone = new THREE.ConeGeometry(0.5, 1, 6);
type Part = [THREE.BufferGeometry, number, [number, number, number], [number, number, number], number?]; // shape, colour, size, position, tilt (towards +x)

const eyes = (x: number, y: number, w = 0.13): Part[] => [-1, 1].map((s): Part => [ball, 0x151515, [0.08, 0.08, 0.08], [x, y, s * w]]);
const pair = (shape: THREE.BufferGeometry, color: number, size: [number, number, number], x: number, y: number, z: number, tilt = 0): Part[] =>
  [-1, 1].map((s): Part => [shape, color, size, [x, y, s * z], tilt]);
/** Body and head, the base of every animal. */
const base = (body: number, head = body): Part[] => [[ball, body, [0.9, 0.6, 0.65], [0, 0.3, 0]], [ball, head, [0.48, 0.46, 0.46], [0.32, 0.75, 0]], ...eyes(0.52, 0.8)];
/** A long-necked bird. */
const longNeck = (body: number, neck: number, beak: number): Part[] => [
  [ball, body, [1, 0.55, 0.6], [-0.05, 0.55, 0]], [box, neck, [0.14, 0.7, 0.14], [0.35, 0.95, 0], -0.2], [ball, neck, [0.34, 0.3, 0.3], [0.47, 1.33, 0]],
  [cone, beak, [0.13, 0.45, 0.13], [0.8, 1.3, 0], -Math.PI / 2], ...eyes(0.58, 1.38), ...pair(box, beak, [0.07, 0.4, 0.07], 0, 0.18, 0.14),
];

const PARTS: Record<AnimalId, Part[]> = {
  duck: [...base(0xffd93b), [box, 0xff8c1a, [0.28, 0.1, 0.24], [0.62, 0.7, 0]], [cone, 0xffd93b, [0.3, 0.35, 0.3], [-0.45, 0.45, 0], 1]],
  rabbit: [...base(0xd8cfc4), ...pair(ball, 0xd8cfc4, [0.12, 0.6, 0.16], 0.25, 1.15, 0.12, 0.2), [ball, 0xffffff, [0.25, 0.25, 0.25], [-0.47, 0.42, 0]]],
  cat: [...base(0x55565c), ...pair(cone, 0x55565c, [0.18, 0.22, 0.18], 0.3, 1.02, 0.14), [box, 0x55565c, [0.1, 0.7, 0.1], [-0.5, 0.65, 0], 0.4]],
  frog: [...base(0x5cbf3a).slice(0, 2), ...pair(ball, 0xf4f4f4, [0.2, 0.2, 0.2], 0.4, 1, 0.15), ...eyes(0.5, 1.02, 0.15), ...pair(ball, 0x46992b, [0.5, 0.22, 0.25], -0.1, 0.12, 0.35)],
  hedgehog: [...base(0x7a5638, 0xd9b48b), ...[-0.3, -0.05, 0.2].flatMap((x) => pair(cone, 0x3f2c1d, [0.2, 0.35, 0.2], x, 0.62, 0.15, 0.5)), [ball, 0x151515, [0.1, 0.1, 0.1], [0.57, 0.72, 0]]],
  pigeon: [...base(0x9aa4b5, 0x6e7f99), [cone, 0x333333, [0.14, 0.22, 0.14], [0.62, 0.72, 0], -Math.PI / 2], [box, 0x5d6678, [0.4, 0.1, 0.4], [-0.55, 0.35, 0]]],
  heron: longNeck(0x8d9bab, 0xe8edf2, 0xe0a62e),
  fox: [...base(0xe56b1f), ...pair(cone, 0xe56b1f, [0.2, 0.3, 0.2], 0.3, 1.05, 0.14), [cone, 0xffffff, [0.2, 0.3, 0.2], [0.62, 0.7, 0], -Math.PI / 2], [ball, 0xe56b1f, [0.7, 0.3, 0.3], [-0.65, 0.42, 0]], [ball, 0xffffff, [0.25, 0.24, 0.24], [-1, 0.42, 0]]],
  owl: [[ball, 0x8a623d, [0.65, 0.95, 0.7], [0, 0.48, 0]], ...pair(ball, 0xf3e2b8, [0.14, 0.28, 0.28], 0.28, 0.68, 0.15), ...eyes(0.36, 0.68, 0.15), ...pair(cone, 0x8a623d, [0.18, 0.24, 0.18], 0, 1.02, 0.2), [cone, 0xe0a62e, [0.1, 0.18, 0.1], [0.36, 0.54, 0], Math.PI]],
  squirrel: [...base(0xb4471f), ...pair(cone, 0xb4471f, [0.12, 0.26, 0.12], 0.28, 1.05, 0.13), [ball, 0xc9602c, [0.35, 0.95, 0.35], [-0.5, 0.75, 0], -0.2]],
  beaver: [...base(0x6b4526), [box, 0xffffff, [0.05, 0.14, 0.14], [0.56, 0.66, 0]], [box, 0x33241a, [0.65, 0.08, 0.45], [-0.7, 0.14, 0]]],
  swan: longNeck(0xffc61a, 0xffc61a, 0xe8590c).concat(pair(ball, 0xffe27a, [0.75, 0.4, 0.14], -0.15, 0.68, 0.3)),
};

export function makeAnimal(id: AnimalId): THREE.Group {
  const g = new THREE.Group();
  for (const [shape, color, size, pos, tilt] of PARTS[id]) {
    const m = new THREE.Mesh(shape, mat(color));
    m.scale.set(...size);
    m.position.set(...pos);
    m.rotation.z = -(tilt ?? 0);
    g.add(m);
  }
  return g;
}

/** What sits on the car roof (origin = the roof): the hatching egg, else the animal. */
export function makeRider(egg: Rarity | null, animal: AnimalId | null): THREE.Object3D | null {
  if (egg) {
    const m = new THREE.Mesh(eggGeo, mat(EGG_COLOR[egg]));
    m.scale.setScalar(0.7);
    const g = new THREE.Group().add(m);
    m.position.y = 0.45;
    return g;
  }
  return animal ? makeAnimal(animal) : null;
}
