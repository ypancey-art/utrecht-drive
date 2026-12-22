// A flat test pad: how does a car behave when a kid slams the arrow keys at speed?
import RAPIER from '@dimforge/rapier3d-compat';
import { Car } from '../src/game/car';
import { CARS, upgradedStats, type CarSpec } from '../src/game/cars';

export async function pad() {
  await RAPIER.init();
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = 1 / 60;
  world.createCollider(RAPIER.ColliderDesc.cuboid(5000, 1, 5000).setTranslation(0, -1, 0));
  return world;
}
/** Starts at `v` m/s with the gas held, steers for `hold` s (full), then lets go for 2 s. */
export function steerTest(world: RAPIER.World, spec: CarSpec, v: number, hold: number, engine = 0) {
  const car = new Car(world, upgradedStats(spec, { engine, tires: 0, armour: 0, paint: 0 }), spec.dims!);
  car.place(0, 0, 1, 0);
  const none = { throttle: 0, steer: 0, handbrake: false };
  for (let i = 0; i < 60; i++) car.update(none, world.timestep), world.step();
  for (let i = 0; i < 30; i++) {
    car.body.setLinvel({ x: v, y: car.body.linvel().y, z: 0 }, true);
    car.update({ ...none, throttle: 1 }, world.timestep);
    world.step();
  }
  let slip = 0, up = 1, lifted = 0, turn = 0;
  for (let i = 0; i < 60 * (hold + 2); i++) {
    car.update({ ...none, throttle: 1, steer: i < 60 * hold ? 1 : 0 }, world.timestep);
    world.step();
    const q = car.body.rotation(), l = car.body.linvel();
    const fx = 1 - 2 * (q.y * q.y + q.z * q.z), fz = 2 * (q.x * q.z - q.w * q.y);
    if (Math.hypot(l.x, l.z) > 3) slip = Math.max(slip, Math.abs(Math.atan2(fx * l.z - fz * l.x, fx * l.x + fz * l.z)));
    up = Math.min(up, 1 - 2 * (q.x * q.x + q.z * q.z));
    if (i < 60 * hold) {
      turn += Math.abs(car.body.angvel().y) / 60;
      if (!car.vehicle.wheelIsInContact(0) && !car.vehicle.wheelIsInContact(1)) lifted++;
    }
  }
  car.dispose();
  return { slip: Math.round((slip * 180) / Math.PI), up, turn: Math.round((turn * 180) / Math.PI), lifted: Math.round((100 * lifted) / (60 * hold)) };
}
export const spec = (id: string) => CARS.find((c) => c.id === id)!;
