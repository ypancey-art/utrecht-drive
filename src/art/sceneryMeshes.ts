import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Lamp, Tree } from '../game/scenery';
import { palette } from './palette';

const m4 = new THREE.Matrix4();
const q = new THREE.Quaternion();
const pos = new THREE.Vector3();
const scl = new THREE.Vector3();
const col = new THREE.Color();
const UP = new THREE.Vector3(0, 1, 0);
const tilt = new THREE.Quaternion();
const axis = new THREE.Vector3();

function instanced(geo: THREE.BufferGeometry, mat: THREE.Material, count: number) {
  const mesh = new THREE.InstancedMesh(geo, mat, Math.max(count, 1));
  mesh.count = count;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** Trees don't block cars. When the player drives through one, it sways back and forth for a moment. */
export class TreeGroup extends THREE.Group {
  private grid = new Map<number, number[]>(); // tree indices per 8 m cell
  private slots: { mesh: THREE.InstancedMesh; i: number }[] | null = null; // per tree: where it is drawn
  private sway = new Map<number, { t: number; amp: number; ax: number; az: number }>();
  constructor(private trees: Tree[]) {
    super();
    trees.forEach((t, i) => {
      const k = Math.floor(t.x / 8) * 4096 + Math.floor(t.z / 8);
      (this.grid.get(k) ?? this.grid.set(k, []).get(k)!).push(i);
    });
  }

  /** The tree's matrix, tilted by `angle` around the horizontal axis (ax, az). */
  matrixFor(i: number, angle = 0, ax = 1, az = 0) {
    const t = this.trees[i];
    q.setFromAxisAngle(UP, (t.x * 13.1 + t.z * 7.7) % (Math.PI * 2));
    if (angle) q.premultiply(tilt.setFromAxisAngle(axis.set(ax, 0, az), angle));
    return m4.compose(pos.set(t.x, 0, t.z), q, scl.set(t.crown, t.h, t.crown));
  }

  /** Finds each tree's instance (after tileStatic split the instanced meshes into tiles). */
  private findSlots() {
    const slots: { mesh: THREE.InstancedMesh; i: number }[] = [];
    const p = new THREE.Vector3(), m = new THREE.Matrix4();
    for (const o of this.children) {
      const mesh = o as THREE.InstancedMesh;
      if (!mesh.isInstancedMesh) continue;
      for (let j = 0; j < mesh.count; j++) {
        mesh.getMatrixAt(j, m);
        p.setFromMatrixPosition(m);
        const cands = this.grid.get(Math.floor(p.x / 8) * 4096 + Math.floor(p.z / 8)) ?? [];
        const id = cands.find((c) => Math.abs(this.trees[c].x - p.x) < 1e-3 && Math.abs(this.trees[c].z - p.z) < 1e-3 && !slots[c]);
        if (id !== undefined) slots[id] = { mesh, i: j };
      }
    }
    return slots;
  }

  /** Call every frame with the player car position and speed (m/s). */
  update(dt: number, x: number, z: number, speed: number) {
    const fast = Math.abs(speed) > 2;
    if (fast || this.sway.size) this.slots ??= this.findSlots();
    if (fast) {
      const cx = Math.floor(x / 8), cz = Math.floor(z / 8);
      for (let dx = -1; dx <= 1; dx++)
        for (let dz = -1; dz <= 1; dz++)
          for (const i of this.grid.get((cx + dx) * 4096 + cz + dz) ?? []) {
            const t = this.trees[i];
            const ex = t.x - x, ez = t.z - z, d = Math.hypot(ex, ez);
            const s = this.sway.get(i);
            if (d > 1.6 + t.h / 75 || (s && s.t < 0.4)) continue;
            // Lean away from the car: tilt around the axis at right angles to car -> tree.
            const ux = d > 0.01 ? ex / d : 1, uz = d > 0.01 ? ez / d : 0;
            this.sway.set(i, { t: 0, amp: Math.min(0.35, 0.08 + Math.abs(speed) * 0.012), ax: uz, az: -ux });
          }
    }
    const dirty = new Set<THREE.InstancedMesh>();
    for (const [i, s] of this.sway) {
      s.t += dt;
      const done = s.t > 2.5;
      const angle = done ? 0 : s.amp * Math.exp(-s.t * 2.2) * Math.cos(s.t * 9);
      const slot = this.slots![i];
      if (slot) {
        slot.mesh.setMatrixAt(slot.i, this.matrixFor(i, angle, s.ax, s.az));
        dirty.add(slot.mesh);
      }
      if (done) this.sway.delete(i);
    }
    for (const mesh of dirty) mesh.instanceMatrix.needsUpdate = true;
  }
}

/** The trunk is part of the crown's mesh (one draw instead of two) but has its own thickness and height,
 *  is round instead of faceted, and does not take the crown's colour. `wood`: how high it reaches (0 = leaves). */
const TRUNK_R = 0.3; // (its radius in the mesh: within the crown's, so it doesn't make the tree look bigger to the camera check)
const TRUNK_SHAPE = `
#include <begin_vertex>
if ( wood > 0.0 ) {
  float crown = length( instanceMatrix[ 0 ].xyz ), tall = length( instanceMatrix[ 1 ].xyz );
  transformed *= vec3( vec2( max( 0.1, tall / 75.0 ) / ( crown * ${TRUNK_R} ), wood + 0.5 / tall ), 1.0 ).xyx;
}`;
function treeMaterials() {
  const mat = new THREE.MeshLambertMaterial({ flatShading: true, vertexColors: true });
  mat.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float wood; varying vec3 vWood;')
      .replace('#include <color_vertex>', '#include <color_vertex>\nif ( wood > 0.0 ) vColor.rgb = color;')
      .replace('#include <defaultnormal_vertex>', `#include <defaultnormal_vertex>
        vWood = vec3( 0.0 ); // (leaves: faceted)
        if ( wood > 0.0 ) {
          float crown = length( instanceMatrix[ 0 ].xyz ), tall = length( instanceMatrix[ 1 ].xyz ), thick = max( 0.1, tall / 75.0 );
          vWood = normalMatrix * ( mat3( instanceMatrix ) * ( objectNormal / vec3( crown * thick, tall * ( tall * wood + 0.5 ), crown * thick ) ) );
        }`)
      .replace('#include <begin_vertex>', TRUNK_SHAPE);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWood;')
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nif ( dot( vWood, vWood ) > 0.0 ) normal = normalize( vWood );');
  };
  const shadow = new THREE.MeshDepthMaterial();
  shadow.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float wood;').replace('#include <begin_vertex>', TRUNK_SHAPE);
  };
  return { mat, shadow };
}

/** Low-poly trees in 4 shapes. Geometry is unit-sized; each instance is scaled to its real height and crown.
 *  Call `update` on the result every frame so trees sway when the car drives through them. */
export function buildTrees(trees: Tree[]): TreeGroup {
  // Crowns span the top part of a 1 m tall, 1 m wide box. Like the street trees on Street View,
  // crowns are clusters of lobes (not one ball), darker underneath and lighter on top.
  const lobed = (lobes: number[][], seed: number) => {
    const parts = lobes.map(([x, y, z, r], k) => {
      const g = new THREE.IcosahedronGeometry(r, 0).translate(x, y, z); // 20 faces per lobe keeps 3000+ trees cheap
      const p = g.getAttribute('position');
      for (let i = 0; i < p.count; i++) {
        const n = Math.sin(p.getX(i) * 31.7 + p.getY(i) * 57.3 + p.getZ(i) * 19.1 + seed * 3.1 + k) * 0.5 + 0.5;
        const f = 0.88 + n * 0.24;
        p.setXYZ(i, x + (p.getX(i) - x) * f, y + (p.getY(i) - y) * f, z + (p.getZ(i) - z) * f);
      }
      return g;
    });
    const g = mergeGeometries(parts).deleteAttribute('uv');
    const p = g.getAttribute('position');
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < p.count; i++) (lo = Math.min(lo, p.getY(i))), (hi = Math.max(hi, p.getY(i)));
    const c = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      // Cool and dark underneath, warm and sunny on top.
      const v = (p.getY(i) - lo) / (hi - lo);
      c.set([0.5 + 0.8 * v, 0.62 + 0.5 * v, 0.72 + 0.1 * v], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    g.computeVertexNormals();
    return g;
  };
  const cone = (k: number) => {
    const g = mergeGeometries([
      new THREE.ConeGeometry(0.5, 0.55, 8).translate(0, 0.45, 0),
      new THREE.ConeGeometry(0.38, 0.5, 8).translate(0, 0.72, 0),
    ]).deleteAttribute('uv');
    const p = g.getAttribute('position');
    const c = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) c.fill(0.7 + 0.35 * p.getY(i) + 0.02 * k, i * 3, i * 3 + 3);
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    g.computeVertexNormals();
    return g;
  };
  const crowns = [
    lobed([[0, 0.66, 0, 0.3], [0.2, 0.6, 0.08, 0.24], [-0.18, 0.58, -0.12, 0.25], [0.04, 0.6, -0.22, 0.23], [-0.1, 0.8, 0.12, 0.22], [0.15, 0.8, -0.06, 0.21], [-0.22, 0.68, 0.17, 0.2]], 1), // round
    lobed([[0, 0.5, 0, 0.24], [0, 0.68, 0, 0.27], [0.07, 0.86, 0.04, 0.18], [-0.1, 0.6, 0.08, 0.19]], 2), // narrow
    cone(0), // conifer
    lobed([[0, 0.6, 0, 0.32], [0.26, 0.5, 0, 0.24], [-0.26, 0.5, 0.05, 0.24], [0, 0.48, 0.26, 0.24], [0, 0.5, -0.26, 0.23]], 3), // willow
  ];
  const trunkTop = [0.45, 0.3, 0.25, 0.45];

  // Trunk and crown in one. The crown's facets are made by the shader (flatShading), so its triangles can
  // share their corners: a fifth of the work for the graphics card.
  const whole = crowns.map((g, k) => {
    g.deleteAttribute('normal');
    const crown = mergeVertices(g, 1e-5);
    crown.computeVertexNormals();
    const trunk = new THREE.CylinderGeometry(0.7, 1, 1, 6, 1, true).translate(0, 0.5, 0); // (its ends are never seen)
    trunk.scale(TRUNK_R, 1, TRUNK_R).deleteAttribute('uv');
    trunk.setAttribute('normal', new THREE.CylinderGeometry(0.7, 1, 1, 6, 1, true).getAttribute('normal'));
    const m = trunk.getAttribute('position').count, c = new Float32Array(m * 3);
    col.setHex(palette.trunk);
    for (let i = 0; i < m; i++) col.toArray(c, i * 3);
    trunk.setAttribute('color', new THREE.BufferAttribute(c, 3));
    crown.setAttribute('wood', new THREE.BufferAttribute(new Float32Array(crown.getAttribute('position').count), 1));
    trunk.setAttribute('wood', new THREE.BufferAttribute(new Float32Array(m).fill(trunkTop[k]), 1));
    return mergeGeometries([crown, trunk]);
  });

  const group = new TreeGroup(trees);
  const { mat, shadow } = treeMaterials();
  const meshes = whole.map((g, k) => instanced(g, mat, trees.filter((t) => t.kind === k).length));
  const counters = [0, 0, 0, 0];
  trees.forEach((t, i) => {
    const mesh = meshes[t.kind];
    const n = counters[t.kind]++;
    mesh.setMatrixAt(n, group.matrixFor(i));
    const greens = t.kind === 2 ? palette.pine : t.kind === 3 ? palette.willow : palette.leaves;
    // Some of the small round trees are in blossom.
    const small = t.kind === 0 && t.h < 11 && i % 5 < 2;
    mesh.setColorAt(n, col.setHex(small ? palette.blossom[i % palette.blossom.length] : greens[(i * 7) % greens.length]));
  });
  for (const m of meshes) m.customDepthMaterial = shadow;
  group.add(...meshes);
  return group;
}

/** Street lights: a pole with an arm over the road edge. */
export function buildLamps(lamps: Lamp[]): THREE.Group {
  // The light itself always shines (glow = 1), whatever the sun does.
  const parts = [
    new THREE.CylinderGeometry(0.08, 0.12, 7, 6).translate(0, 3.5, 0),
    new THREE.BoxGeometry(1.4, 0.1, 0.1).translate(0.7, 7, 0),
    new THREE.BoxGeometry(0.6, 0.18, 0.3).translate(1.35, 6.9, 0),
  ].map((g, k) => g.setAttribute('glow', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count).fill(k === 2 ? 1 : 0), 1)));
  const mat = new THREE.MeshLambertMaterial({ color: palette.lampPole });
  mat.onBeforeCompile = (s) => {
    s.uniforms.lampLight = { value: new THREE.Color(palette.lampLight) };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float glow; varying float vGlow;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = glow;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vGlow; uniform vec3 lampLight;')
      .replace('#include <opaque_fragment>', 'if ( vGlow > 0.5 ) outgoingLight = lampLight;\n#include <opaque_fragment>');
  };
  const posts = instanced(mergeGeometries(parts), mat, lamps.length);
  lamps.forEach((l, i) => {
    // Local +x points at the road.
    q.setFromAxisAngle(UP, Math.atan2(-l.dirZ, l.dirX));
    m4.compose(pos.set(l.x, 0, l.z), q, scl.setScalar(1));
    posts.setMatrixAt(i, m4);
  });
  const g = new THREE.Group();
  g.add(posts);
  return g;
}

/** Hedges (trimmed, along garden edges) and shrub / flower beds, coloured like on Street View. */
export function buildGreenery(hedges: { pts: [number, number][]; h: number }[], shrubs: { pts: [number, number][]; flowers?: boolean }[]): THREE.Group {
  const group = new THREE.Group();
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const HEDGE = [0x3f9a3a, 0x55ad3c, 0x2f8f4a, 0x6bb83f];
  const parts: THREE.BufferGeometry[] = [];
  const paint = (g: THREE.BufferGeometry, hex: number) => {
    const c = col.setHex(hex);
    const p = g.getAttribute('position');
    const a = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const v = 0.75 + 0.3 * Math.min(1, p.getY(i) / 1.5); // darker at the bottom
      a.set([c.r * v, c.g * v, c.b * v], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    return g;
  };
  for (const { pts, h } of hedges) {
    const hex = HEDGE[Math.floor(rnd() * HEDGE.length)];
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 0.2) continue;
      const box = new THREE.BoxGeometry(len + 0.4, h, 0.8, Math.max(1, Math.round(len / 1.2)), 2, 1).toNonIndexed();
      // Slightly uneven top and sides.
      const p = box.getAttribute('position');
      for (let k = 0; k < p.count; k++) {
        const n = Math.sin(p.getX(k) * 4.1 + ax * 0.7 + az) * 0.5 + 0.5;
        if (p.getY(k) > 0) p.setY(k, p.getY(k) + n * 0.12);
        p.setZ(k, p.getZ(k) * (0.92 + n * 0.16));
      }
      box.applyMatrix4(m4.compose(pos.set((ax + bx) / 2, h / 2, (az + bz) / 2), q.setFromAxisAngle(UP, Math.atan2(-(bz - az), bx - ax)), scl.setScalar(1)));
      box.deleteAttribute('uv');
      parts.push(paint(box, hex));
    }
  }
  if (parts.length) {
    const g = mergeGeometries(parts);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
    m.castShadow = m.receiveShadow = true;
    group.add(m);
  }

  // Shrub beds: lumpy bushes scattered inside each bed; flower beds get coloured flowers.
  const inside = (x: number, z: number, p: [number, number][]) => {
    let c = false;
    for (let i = 0, j = p.length - 1; i < p.length; j = i++)
      if (p[i][1] > z !== p[j][1] > z && x < ((p[j][0] - p[i][0]) * (z - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) c = !c;
    return c;
  };
  const bushes: { x: number; z: number; s: number; hex: number }[] = [];
  const BUSH = [0x4fae3a, 0x6cc23f, 0x3c9c46, 0x8acb3c, 0x4fae3a, 0xff7fb0, 0xffd23b];
  const FLOWER = [0xff3f5f, 0xffc92e, 0xff7fbf, 0xffffff, 0xa05cf0];
  for (const { pts, flowers } of shrubs) {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const [x, z] of pts) (x0 = Math.min(x0, x)), (x1 = Math.max(x1, x)), (z0 = Math.min(z0, z)), (z1 = Math.max(z1, z));
    const step = flowers ? 0.9 : 1.7;
    for (let z = z0 + step / 2; z < z1; z += step)
      for (let x = x0 + step / 2; x < x1; x += step) {
        const jx = x + (rnd() - 0.5) * step * 0.6, jz = z + (rnd() - 0.5) * step * 0.6;
        if (!inside(jx, jz, pts)) continue;
        bushes.push({ x: jx, z: jz, s: flowers ? 0.35 + rnd() * 0.15 : 0.7 + rnd() * 0.5, hex: flowers ? FLOWER[Math.floor(rnd() * FLOWER.length)] : BUSH[Math.floor(rnd() * BUSH.length)] });
        if (bushes.length > 20000) break;
      }
  }
  if (bushes.length) {
    const geo = new THREE.IcosahedronGeometry(0.75, 0).scale(1, 0.75, 1).translate(0, 0.45, 0);
    const p = geo.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const n = Math.sin(p.getX(i) * 17.1 + p.getZ(i) * 9.3) * 0.5 + 0.5;
      p.setXYZ(i, p.getX(i) * (0.85 + n * 0.3), Math.max(0, p.getY(i)), p.getZ(i) * (0.85 + n * 0.3));
    }
    geo.computeVertexNormals();
    const mesh = instanced(geo, new THREE.MeshLambertMaterial({ flatShading: true }), bushes.length);
    bushes.forEach((b, i) => {
      mesh.setMatrixAt(i, m4.compose(pos.set(b.x, 0, b.z), q.setFromAxisAngle(UP, (b.x * 3.7) % 6.28), scl.setScalar(b.s)));
      mesh.setColorAt(i, col.setHex(b.hex));
    });
    group.add(mesh);
  }
  return group;
}
