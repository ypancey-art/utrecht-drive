// The car you chase in the police job: it flees over the streets until you stay close or bump it.
import type RAPIER from '@dimforge/rapier3d-compat';
import { Car, type DriveInput } from './car';
import { CARS } from './cars';
import type { RoadGraph } from './roadGraph';
import type { Pt } from './mapData';

/** Steering and gas to follow a path at a cruising speed (slower in bends). */
export function follow(car: Car, path: Pt[], cruise: number, reach = 9): DriveInput {
  const c = car.body.translation(), r = car.body.rotation();
  while (path.length > 1 && Math.hypot(path[0][0] - c.x, path[0][1] - c.z) < reach) path.shift();
  const fx = 1 - 2 * (r.y * r.y + r.z * r.z), fz = 2 * (r.x * r.z - r.w * r.y);
  const [tx, tz] = path[0] ?? [c.x, c.z];
  const angle = Math.atan2(fx * (tz - c.z) - fz * (tx - c.x), fx * (tx - c.x) + fz * (tz - c.z));
  const target = path.length ? (Math.abs(angle) > 0.5 ? Math.min(cruise, 5) : cruise) : 0;
  const speed = car.speed;
  return {
    throttle: speed < target - 1 ? 0.8 : speed > target + 1.5 ? -0.7 : 0,
    steer: Math.max(-1, Math.min(1, angle * 1.8)),
    handbrake: target === 0 && speed < 1,
  };
}

const SPEC = CARS.find((c) => c.id === 'coupe')!;

export class Runaway {
  car: Car;
  meter = 0; // 0..1: how close you are to stopping it
  private path: Pt[] = [];
  private stuck = 0;
  private reversing = 0;
  private jams = 0;
  private astray = 0;
  private cooldown = 0;

  constructor(world: RAPIER.World, private graph: RoadGraph, near: Pt, private onStreet: (x: number, z: number) => boolean) {
    this.car = new Car(world, { ...SPEC.stats, maxSpeed: 16 }, SPEC.dims);
    this.relocate(near, 40, 90);
  }

  /** After a catch: the next runaway starts a little way off. */
  again(near: Pt) {
    this.meter = 0;
    this.relocate(near, 60, 120);
  }

  private relocate(near: Pt, min: number, max: number) {
    const g = this.graph;
    let n = g.randomNodeNear(near[0], near[1], min, max);
    for (let i = 0; i < 20 && Math.max(Math.abs(g.pts[n][0]), Math.abs(g.pts[n][1])) > 650; i++) n = g.randomNodeNear(near[0], near[1], min, max);
    const [x, z] = g.pts[n], [nx, nz] = g.pts[g.edges[n][0] ?? n];
    const len = Math.hypot(nx - x, nz - z) || 1;
    this.car.place(x, z, (nx - x) / len || 1, (nz - z) / len);
    this.path = [];
    this.jams = 0;
    this.stuck = 0;
    this.astray = 0;
  }

  /** A new trip to somewhere away from the player. */
  private flee(px: number, pz: number) {
    const g = this.graph, c = this.car.body.translation();
    const r = this.car.body.rotation();
    const fx = 1 - 2 * (r.y * r.y + r.z * r.z), fz = 2 * (r.x * r.z - r.w * r.y);
    let best: Pt[] = [], far = -1;
    for (let i = 0; i < 8; i++) {
      const to = g.randomNodeNear(c.x, c.z, 120, 350);
      const [x, z] = g.pts[to];
      if (Math.max(Math.abs(x), Math.abs(z)) > 650) continue;
      const route = g.route(g.nearest(c.x, c.z), to);
      const next = route[Math.min(3, route.length - 1)];
      if (!next) continue;
      // Rather straight on than turning round in the middle of the street.
      const ahead = (next[0] - c.x) * fx + (next[1] - c.z) * fz > 0;
      const d = Math.hypot(next[0] - px, next[1] - pz) + (ahead ? 1000 : 0);
      if (d > far) (far = d), (best = route);
    }
    this.path = best;
  }

  /** One physics step. */
  step(dt: number, player: Car) {
    const car = this.car, c = car.body.translation(), p = player.body.translation();
    if (this.meter >= 1) {
      car.update({ throttle: 0, steer: 0, handbrake: true }, dt);
      return;
    }
    if (this.path.length <= 1) this.flee(p.x, p.z);
    const d = Math.hypot(c.x - p.x, c.z - p.z);
    // Waits a bit when you are far behind.
    let input = follow(car, this.path, d > 90 ? 5 : 11, 6.5);
    this.stuck = Math.abs(car.speed) < 1 && this.path.length > 1 ? this.stuck + dt : 0;
    if (this.stuck > 2.5) {
      this.reversing = 1.5;
      this.stuck = 0;
      this.jams++;
    }
    if (this.reversing > 0) {
      this.reversing -= dt;
      input = { throttle: -1, steer: -input.steer, handbrake: false };
    }
    car.update(input, dt);
    // Strayed from the street: back onto one.
    this.astray = this.onStreet(c.x, c.z) ? 0 : this.astray + dt;
    if (car.flipped || car.sinking || c.y < -0.5 || this.jams > 1 || this.astray > 0.8) this.relocate([p.x, p.z], 40, 90);
  }

  /** Once per frame; true when it has been stopped. */
  catching(dt: number, player: Car): boolean {
    if (this.meter >= 1) return true;
    const c = this.car.body.translation(), p = player.body.translation();
    const d = Math.hypot(c.x - p.x, c.z - p.z);
    this.cooldown -= dt;
    if (d < 6 && this.cooldown <= 0 && Math.abs(player.speed) > 2) {
      this.meter += 0.3; // a bump
      this.cooldown = 1.5;
    }
    if (d < 16) this.meter += dt / 8;
    this.meter = Math.min(1, this.meter);
    return this.meter >= 1;
  }

  dispose() {
    this.car.dispose();
  }
}
