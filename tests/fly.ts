// A pilot for the tests: flies the real aircraft with the same buttons a child has.
import { Flight, type Craft, type FlyEvent, type FlyInput } from '../src/game/flight';
import { lift } from '../src/game/flyPlaces';
import type RAPIER from '@dimforge/rapier3d-compat';

export const idle = (): FlyInput => ({ throttle: 0, steer: 0, handbrake: false, down: false });
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** The buttons that bring `f` towards (x, y, z). */
export function aim(f: Flight, x: number, y: number, z: number): FlyInput {
  const i = idle(), off = wrap(Math.atan2(z - f.z, x - f.x) - f.heading), d = Math.hypot(x - f.x, z - f.z);
  i.steer = Math.abs(off) < 0.05 ? 0 : Math.max(-1, Math.min(1, off * 4));
  const dy = y - f.y;
  if (f.craft === 'heli') {
    i.throttle = Math.abs(off) < 0.7 && d > 1.2 && (d > 14 || f.speed < d * 0.8) ? 1 : 0;
    i.handbrake = dy > 1;
    i.down = dy < -1 && !i.handbrake;
  } else i.throttle = f.grounded ? 1 : dy > 1.5 ? 1 : dy < -1.5 ? -1 : 0;
  return i;
}
export const make = (world: RAPIER.World, craft: Craft, x: number, y: number, z: number, heading: number) => new Flight(world, craft, x, y, z, heading, lift);
/** Flies until `done` says so; returns everything that happened, or null when it took too long. */
export function fly(f: Flight, press: (f: Flight, t: number) => FlyInput, done: (f: Flight, seen: FlyEvent[]) => boolean, seconds = 60): FlyEvent[] | null {
  const seen: FlyEvent[] = [];
  for (let k = 0; k < seconds * 60; k++) {
    seen.push(...f.step(1 / 60, press(f, k / 60)));
    if (done(f, seen)) return seen;
  }
  return null;
}
