// A car that is put somewhere by hand (race opponents, the ice cream van, parked cars): no
// vehicle physics, the wheels just roll along.
import * as THREE from 'three';
import { carById } from '../game/cars';
import { groundOffset } from '../game/car';
import { distToViewer, shadowSwitch, CAR_HIDE, CAR_SHADOW } from './lod';
import { buildCarModel, disposeCarModel } from './carModels';

const _v = new THREE.Vector3(), Z = new THREE.Vector3(0, 0, -1), _q = new THREE.Quaternion();

export function railCar(scene: THREE.Scene, carId: string, paint: number) {
  const spec = carById(carId), d = spec.dims!;
  const model = buildCarModel(spec, paint);
  scene.add(model.body, ...model.wheels);
  let spin = 0;
  const shadows = shadowSwitch([model.body, ...model.wheels]);
  return {
    model,
    /** For cars that stand still: hidden far away, shadows only close by (like the traffic). */
    lod() {
      const d = distToViewer(model.body.position.x, model.body.position.z);
      model.body.visible = d < CAR_HIDE;
      for (const w of model.wheels) w.visible = d < CAR_HIDE;
      if (model.body.visible) shadows(d < CAR_SHADOW);
    },
    /** Puts it at (x, z), its nose towards (dx, dz). */
    place(x: number, z: number, dx: number, dz: number, speed = 0, dt = 0) {
      const q = model.body.quaternion.setFromAxisAngle(_v.set(0, 1, 0), Math.atan2(-dz, dx));
      model.body.position.set(x, groundOffset(d.wheelR) - 0.08, z);
      spin += (speed * dt) / d.wheelR;
      model.animate?.(speed, 0);
      const wx = d.wheelbase / 2, wz = d.track || d.width / 2 - 0.2;
      model.wheels.forEach((w, i) => {
        w.position.set(i < 2 ? wx : -wx, -0.38, i % 2 ? wz : -wz).applyQuaternion(q).add(model.body.position);
        w.quaternion.copy(q).multiply(_q.setFromAxisAngle(Z, spin));
      });
    },
    dispose() {
      scene.remove(model.body, ...model.wheels);
      disposeCarModel(model);
    },
  };
}
