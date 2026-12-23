// three.js draws all shadows with one shared material. Every switch between a plain, a repeated and an
// animated mesh then makes it look up the shader again, several times a frame. One material per sort avoids that.
import * as THREE from 'three';

const own = new WeakMap<THREE.Object3D, THREE.Material>();
const sort = <T extends THREE.Object3D>(proto: T, pick: (o: T) => THREE.Material) =>
  Object.defineProperty(proto, 'customDepthMaterial', {
    configurable: true,
    get(this: T) {
      return own.get(this) ?? pick(this);
    },
    set(this: T, m: THREE.Material | undefined) {
      if (m) own.set(this, m);
      else own.delete(this);
    },
  });

export function shadowMaterials() {
  const [repeated, coloured, animated] = [0, 1, 2].map(() => new THREE.MeshDepthMaterial());
  sort(THREE.InstancedMesh.prototype, (o) => (o.instanceColor ? coloured : repeated));
  sort(THREE.SkinnedMesh.prototype, () => animated);
}
