import RAPIER from '@dimforge/rapier3d-compat';

/** The physics world: normal gravity, 60 steps a second. */
export function makeWorld(): RAPIER.World {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = 1 / 60;
  // After every step Rapier walks through all bodies and colliders (thousands here) in JavaScript,
  // to find pieces that torn soft bodies left behind. We have no soft bodies, so there is nothing to
  // find: skipping it more than halves the cost of a step.
  world.mapNewSoftBodies = () => {};
  return world;
}
