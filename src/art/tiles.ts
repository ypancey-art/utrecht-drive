// Splits big static meshes into square tiles so the renderer can skip whatever is behind the
// camera, beyond the fog, or outside the shadow area. Merged city-wide meshes (all buildings in
// one draw call) are cheap on the CPU but force the GPU to process everything every frame.
import * as THREE from 'three';

const TILE = 200;
const IDENTITY = new THREE.Matrix4();
const key = (x: number, z: number) => Math.floor(x / TILE) * 4096 + Math.floor(z / TILE);

function splitGeometry(geo: THREE.BufferGeometry): THREE.BufferGeometry[] {
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const P = pos.array as ArrayLike<number>;
  const I = geo.index ? (geo.index.array as ArrayLike<number>) : null;
  const triCount = (I ? I.length : pos.count) / 3;
  // Which tile each triangle's centre is in; tiles are numbered in the order they turn up.
  const tiles = new Map<number, number>(), counts: number[] = [];
  const tileOf = new Uint16Array(triCount);
  for (let t = 0; t < triCount; t++) {
    const a = (I ? I[t * 3] : t * 3) * 3, b = (I ? I[t * 3 + 1] : t * 3 + 1) * 3, c = (I ? I[t * 3 + 2] : t * 3 + 2) * 3;
    const kk = Math.floor((P[a] + P[b] + P[c]) / 3 / TILE) * 4096 + Math.floor((P[a + 2] + P[b + 2] + P[c + 2]) / 3 / TILE);
    let n = tiles.get(kk);
    if (n === undefined) {
      tiles.set(kk, (n = counts.length));
      counts.push(0);
    }
    tileOf[t] = n;
    counts[n]++;
  }
  if (counts.length <= 1) return [geo];
  const out = counts.map(() => new THREE.BufferGeometry());
  // With an index: per tile the corners it uses, each once (`from`), and the triangles between them.
  const from: Uint32Array[] = [];
  if (I) {
    const start = new Uint32Array(counts.length + 1), order = new Uint32Array(triCount);
    counts.forEach((c, g) => (start[g + 1] = start[g] + c));
    const at = start.slice();
    for (let t = 0; t < triCount; t++) order[at[tileOf[t]]++] = t;
    const mine = new Uint32Array(pos.count), used = new Uint32Array(pos.count); // number in this tile, and which tile that was
    const list = new Uint32Array(pos.count);
    counts.forEach((c, g) => {
      const idx = new Uint32Array(c * 3);
      let n = 0, i = 0;
      for (let o = start[g]; o < start[g + 1]; o++)
        for (let k = 0; k < 3; k++) {
          const v = I[order[o] * 3 + k];
          if (used[v] !== g + 1) (used[v] = g + 1), (list[n] = v), (mine[v] = n++);
          idx[i++] = mine[v];
        }
      out[g].setIndex(new THREE.BufferAttribute(n < 65536 ? Uint16Array.from(idx) : idx, 1));
      from.push(list.slice(0, n));
    });
  }
  for (const name of Object.keys(geo.attributes)) {
    const src = geo.getAttribute(name) as THREE.BufferAttribute;
    const n = src.itemSize, S = src.array as Float32Array;
    const arrays = counts.map((c, g) => new (src.array.constructor as Float32ArrayConstructor)((I ? from[g].length : c * 3) * n));
    if (I)
      arrays.forEach((arr, g) => {
        const list = from[g];
        for (let v = 0, o = 0; v < list.length; v++) for (let c = 0, i = list[v] * n; c < n; c++) arr[o++] = S[i++];
      });
    else {
      // Neighbours mostly sit in the same tile: copy the whole row of them at once.
      const at = new Uint32Array(counts.length);
      for (let t = 0; t < triCount; ) {
        const g = tileOf[t], first = t;
        while (t < triCount && tileOf[t] === g) t++;
        arrays[g].set(S.subarray(first * 3 * n, t * 3 * n), at[g]);
        at[g] += (t - first) * 3 * n;
      }
    }
    arrays.forEach((arr, g) => out[g].setAttribute(name, new THREE.BufferAttribute(arr, n, src.normalized)));
  }
  for (const g of out) g.computeBoundingSphere();
  return out;
}

/** A plain painted material: nothing but a colour (or colours in the corners) and light. */
function plain(mesh: THREE.Mesh) {
  const m = mesh.material as THREE.MeshLambertMaterial, g = mesh.geometry;
  return !(mesh as THREE.InstancedMesh).isInstancedMesh && !(mesh as THREE.SkinnedMesh).isSkinnedMesh && mesh.visible && mesh.renderOrder === 0 && !mesh.children.length
    && !Array.isArray(m) && m.isMeshLambertMaterial && !m.map && !m.emissiveMap && m.emissive.getHex() === 0 && !m.transparent && m.opacity === 1 && m.fog
    && m.depthWrite && m.depthTest && !m.stencilWrite && !m.polygonOffset && m.onBeforeCompile === THREE.Material.prototype.onBeforeCompile
    && !!g.getAttribute('normal') && (!m.vertexColors || !!g.getAttribute('color'));
}

/**
 * Makes one mesh of all plainly painted meshes under `root` that light and shadow treat the same way;
 * their colours move to the corners. Looks exactly the same, for a fraction of the draw calls.
 * Only for things that never move and that nothing else holds on to.
 */
export function mergePlain<T extends THREE.Object3D>(root: T): T {
  root.updateMatrixWorld(true);
  const groups = new Map<string, THREE.Mesh[]>();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || !plain(mesh)) return;
    const m = mesh.material as THREE.MeshLambertMaterial;
    const k = `${m.side}|${mesh.castShadow}|${mesh.receiveShadow}|${m.flatShading}`;
    (groups.get(k) ?? groups.set(k, []).get(k)!).push(mesh);
  });
  const v = new THREE.Vector3(), nm = new THREE.Matrix3();
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    let verts = 0, corners = 0;
    for (const { geometry: g } of list) (verts += g.getAttribute('position').count), (corners += g.index?.count ?? g.getAttribute('position').count);
    const pos = new Float32Array(verts * 3), nor = new Int8Array(verts * 4), col = new Uint16Array(verts * 4), idx = new Uint32Array(corners);
    let n = 0, i = 0;
    for (const mesh of list) {
      const g = mesh.geometry, m = mesh.material as THREE.MeshLambertMaterial;
      const p = g.getAttribute('position'), q = g.getAttribute('normal'), c = m.vertexColors ? g.getAttribute('color') : null;
      const still = mesh.matrixWorld.equals(IDENTITY);
      nm.getNormalMatrix(mesh.matrixWorld);
      if (g.index) for (let k = 0; k < g.index.count; k++) idx[i++] = n + g.index.getX(k);
      else for (let k = 0; k < p.count; k++) idx[i++] = n + k;
      for (let k = 0; k < p.count; k++, n++) {
        v.fromBufferAttribute(p, k);
        if (!still) v.applyMatrix4(mesh.matrixWorld);
        (pos[n * 3] = v.x), (pos[n * 3 + 1] = v.y), (pos[n * 3 + 2] = v.z);
        v.fromBufferAttribute(q, k);
        if (!still) v.applyMatrix3(nm).normalize();
        (nor[n * 4] = Math.round(v.x * 127)), (nor[n * 4 + 1] = Math.round(v.y * 127)), (nor[n * 4 + 2] = Math.round(v.z * 127));
        col[n * 4] = Math.round(Math.min(1, m.color.r * (c ? c.getX(k) : 1)) * 65535);
        col[n * 4 + 1] = Math.round(Math.min(1, m.color.g * (c ? c.getY(k) : 1)) * 65535);
        col[n * 4 + 2] = Math.round(Math.min(1, m.color.b * (c ? c.getZ(k) : 1)) * 65535);
        col[n * 4 + 3] = 65535;
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true));
    g.setAttribute('color', new THREE.BufferAttribute(col, 4, true));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    const first = list[0], m = first.material as THREE.MeshLambertMaterial;
    const one = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, side: m.side, flatShading: m.flatShading }));
    one.castShadow = first.castShadow;
    one.receiveShadow = first.receiveShadow;
    for (const mesh of list) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
    }
    root.add(one);
  }
  return root;
}

function splitInstanced(mesh: THREE.InstancedMesh): THREE.InstancedMesh[] {
  const m = new THREE.Matrix4(), p = new THREE.Vector3(), c = new THREE.Color();
  const groups = new Map<number, number[]>();
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, m);
    p.setFromMatrixPosition(m);
    const k = key(p.x, p.z);
    (groups.get(k) ?? groups.set(k, []).get(k)!).push(i);
  }
  if (groups.size <= 1) return [mesh];
  const out: THREE.InstancedMesh[] = [];
  for (const ids of groups.values()) {
    const im = new THREE.InstancedMesh(mesh.geometry, mesh.material, ids.length);
    ids.forEach((id, j) => {
      mesh.getMatrixAt(id, m);
      im.setMatrixAt(j, m);
      if (mesh.instanceColor) {
        mesh.getColorAt(id, c);
        im.setColorAt(j, c);
      }
    });
    im.castShadow = mesh.castShadow;
    im.customDepthMaterial = mesh.customDepthMaterial;
    im.receiveShadow = mesh.receiveShadow;
    im.renderOrder = mesh.renderOrder;
    im.computeBoundingSphere();
    out.push(im);
  }
  return out;
}

/** Replaces every large mesh under `root` with one mesh per tile (in place). Only for meshes in world coordinates. */
export function tileStatic(root: THREE.Object3D) {
  const meshes: THREE.Mesh[] = [];
  root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh);
  });
  for (const mesh of meshes) {
    const parent = mesh.parent;
    if (!parent || !mesh.matrix.equals(IDENTITY) || parent !== root && !parent.matrixWorld.equals(IDENTITY)) continue;
    let parts: THREE.Mesh[];
    if ((mesh as THREE.InstancedMesh).isInstancedMesh) {
      const im = mesh as THREE.InstancedMesh;
      if (im.count < 50) continue;
      parts = splitInstanced(im);
    } else {
      const geo = mesh.geometry;
      geo.computeBoundingSphere();
      if (!geo.boundingSphere || geo.boundingSphere.radius < TILE) continue;
      parts = splitGeometry(geo).map((g) => {
        const m = new THREE.Mesh(g, mesh.material);
        m.castShadow = mesh.castShadow;
        m.receiveShadow = mesh.receiveShadow;
        m.renderOrder = mesh.renderOrder;
        return m;
      });
    }
    if (parts.length <= 1) continue;
    parent.remove(mesh);
    parent.add(...parts);
    if (!(mesh as THREE.InstancedMesh).isInstancedMesh) mesh.geometry.dispose();
  }
}
