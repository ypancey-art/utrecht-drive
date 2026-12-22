// Drives a car along the streets to a point, for tests that need a "player".
import type { Car } from '../src/game/car';
import { follow } from '../src/game/runaway';
import type { RoadGraph } from '../src/game/roadGraph';
import { nearestRoad, type MapData, type Pt } from '../src/game/mapData';

export function autopilot(map: MapData, graph: RoadGraph, car: Car) {
  let path: Pt[] = [], goal: Pt = [1e9, 1e9], plan = 0, stuck = 0, reversing = 0, jams = 0, since = 0, last: Pt = [1e9, 1e9];
  return (to: Pt, dt: number, cruise: number) => {
    const c = car.body.translation();
    plan -= dt;
    if (plan <= 0 || Math.hypot(to[0] - goal[0], to[1] - goal[1]) > 15) {
      plan = 3;
      goal = [...to];
      path = [...graph.route(graph.nearest(c.x, c.z), graph.nearest(to[0], to[1])), to];
    }
    const d = Math.hypot(to[0] - c.x, to[1] - c.z);
    // Slows down to stop at a place, but not when chasing (cruise above 12).
    const input = follow(car, path, d < 30 && cruise <= 12 ? 6 : cruise, 7);
    since += dt;
    if (since > 8) {
      if (Math.hypot(c.x - last[0], c.z - last[1]) < 6 && d > 9) jams = 9;
      (since = 0), (last = [c.x, c.z]);
    }
    stuck = Math.abs(car.speed) < 0.8 ? stuck + dt : 0;
    if (stuck > 2) (reversing = 1.3), (stuck = 0), jams++;
    if (reversing > 0) {
      reversing -= dt;
      car.update({ throttle: -1, steer: -input.steer, handbrake: false }, dt);
    } else car.update(input, dt);
    if (jams > 3 || car.flipped || c.y < -0.5) {
      // Like pressing R.
      const next = path.find((q) => Math.hypot(q[0] - c.x, q[1] - c.z) > 12) ?? to;
      const r = nearestRoad(map, next[0], next[1], (r) => r.drivable && r.kind !== 'service');
      if (car.sinking) car.stopSinking();
      car.place(r.x, r.z, r.dirX, r.dirZ);
      const i = path.indexOf(next), after = path[i + 1];
      if (after && (after[0] - r.x) * r.dirX + (after[1] - r.z) * r.dirZ < 0) car.place(r.x, r.z, -r.dirX, -r.dirZ);
      jams = 0;
      plan = 0;
    }
  };
}
