// Level of detail for small moving things (people, traffic): far away they are hidden or stop
// casting shadows. Each one was a few draw calls in the main pass and again in the shadow pass.
import type * as THREE from 'three';

/** Where the player is; set by the game every frame. y: how high up in the air (0 on the ground). */
export const viewer = { x: 0, y: 0, z: 0 };

export const PEOPLE_HIDE = 80; // m: people are about 1.7 m tall, at 80 m that's a few pixels
export const PEOPLE_SHADOW = 35;
export const CAR_HIDE = 220; // beyond the fog's thick part
export const CAR_SHADOW = 45;

/** Switches castShadow on all meshes under the roots (only when it changes). */
export function shadowSwitch(roots: THREE.Object3D[]) {
  let on: boolean | null = null;
  return (want: boolean) => {
    if (want === on) return;
    on = want;
    for (const r of roots) r.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) o.castShadow = want;
    });
  };
}

export const distToViewer = (x: number, z: number) => Math.hypot(x - viewer.x, viewer.y, z - viewer.z);

/** From the air the whole city is in view, with every bollard and basket in it. Leaves out what would be
 *  only a few pixels big. Uses the drawing layers, so whoever hides and shows a thing isn't bothered. */
export function specks(scene: THREE.Scene, camera: THREE.Camera) {
  let out: THREE.Object3D[] = [], wait = 0;
  const SMALL = 0.006; // size / distance: about 7 pixels on a laptop
  const at = camera.position.clone();
  const look = (o: THREE.Object3D) => {
    if (!o.visible) return;
    const m = o as THREE.Mesh;
    if (m.isMesh && !(m as unknown as THREE.InstancedMesh).isInstancedMesh && !(m as unknown as THREE.SkinnedMesh).isSkinnedMesh) {
      const g = m.geometry;
      if (!g.boundingSphere) g.computeBoundingSphere();
      const b = g.boundingSphere!, e = m.matrixWorld.elements;
      if (b.radius < 6) {
        const size = b.radius * Math.hypot(e[0], e[1], e[2]);
        if (size < SMALL * at.copy(b.center).applyMatrix4(m.matrixWorld).distanceTo(camera.position)) {
          m.layers.disable(0);
          out.push(m);
        }
      }
    }
    for (const c of o.children) look(c);
  };
  return (dt: number, on: boolean) => {
    if (!on && !out.length) return;
    if (on && (wait -= dt) > 0) return;
    wait = 0.6;
    for (const m of out) m.layers.enable(0);
    out = [];
    if (on) look(scene);
  };
}
