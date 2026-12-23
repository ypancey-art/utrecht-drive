// Rides over the railway dyke (grass slopes, a hump of 4.5 m), shared by the bike tests.
import RAPIER from '@dimforge/rapier3d-compat';
import type { gameWorld } from './world';
import { Car, type DriveInput } from '../src/game/car';
import type { CarSpec } from '../src/game/cars';
import { RAIL_H } from '../src/game/railway';

type World = Awaited<ReturnType<typeof gameWorld>>;
export const DEG = 180 / Math.PI;
export interface Crossing { x: number; z: number; dx: number; dz: number; run: number }

/** Height and slope of the fixed ground under (x, z). */
export function groundAt(world: RAPIER.World, x: number, z: number, from = 40) {
  const hit = world.castRayAndGetNormal(new RAPIER.Ray({ x, y: from, z }, { x: 0, y: -1, z: 0 }), from + 5, true, RAPIER.QueryFilterFlags.ONLY_FIXED);
  return hit ? { y: from - hit.timeOfImpact, up: hit.normal.y, n: hit.normal } : null;
}

/** Places where you can ride straight over the dyke, `angle` degrees off square, with a free run-up and run-out. */
export function crossings({ map, world, water, scenery }: World, angle: number, want = 8): Crossing[] {
  const out: Crossing[] = [];
  for (const r of map.rails) {
    if (r.bridge) continue;
    for (let i = 1; i < r.pts.length; i++) {
      const [ax, az] = r.pts[i - 1], [bx, bz] = r.pts[i], l = Math.hypot(bx - ax, bz - az);
      for (let s = 5; s < l - 5; s += 10) {
        const x = ax + ((bx - ax) * s) / l, z = az + ((bz - az) * s) / l;
        if (Math.abs(x) > 600 || Math.abs(z) > 600 || out.some((o) => Math.hypot(o.x - x, o.z - z) < 25)) continue;
        for (const side of [1, -1]) {
          const a = Math.atan2(bz - az, bx - ax) + (side * Math.PI) / 2 + angle / DEG, dx = Math.cos(a), dz = Math.sin(a);
          const free = (from: number, to: number) => {
            for (let d = from; d <= to; d += 1.5)
              for (const o of [-1.2, 0, 1.2]) {
                const px = x + dx * d - dz * o, pz = z + dz * d + dx * o, g = groundAt(world, px, pz);
                if (!g || g.y > RAIL_H + 0.7 || (Math.abs(d) > 38 && g.y > 0.5) || g.up < 0.82 || water.contains(px, pz)) return false;
                if (scenery.trees.some((t) => Math.hypot(t.x - px, t.z - pz) < 1.6)) return false;
              }
            return true;
          };
          if (free(-32, 45)) {
            out.push({ x, z, dx, dz, run: 32 });
            break;
          }
        }
        if (out.length >= want) return out;
      }
    }
  }
  return out;
}

/** The bike against the slope under it, in degrees: roll (+ = right side down) and pitch (+ = nose up). */
export function attitude(world: RAPIER.World, car: Car) {
  const p = car.body.translation(), q = car.body.rotation(), n = groundAt(world, p.x, p.z, p.y + 0.1)?.n ?? { x: 0, y: 1, z: 0 };
  const dot = (x: number, y: number, z: number) => x * n.x + y * n.y + z * n.z;
  const f = dot(1 - 2 * (q.y * q.y + q.z * q.z), 2 * (q.x * q.y + q.w * q.z), 2 * (q.x * q.z - q.w * q.y));
  const r = dot(2 * (q.x * q.z + q.w * q.y), 2 * (q.y * q.z - q.w * q.x), 1 - 2 * (q.x * q.x + q.y * q.y));
  const u = dot(2 * (q.x * q.y - q.w * q.z), 1 - 2 * (q.x * q.x + q.z * q.z), 2 * (q.y * q.z + q.w * q.x));
  return { roll: Math.atan2(-r, u) * DEG, pitch: Math.asin(Math.max(-1, Math.min(1, f))) * DEG, tilt: Math.acos(Math.max(-1, Math.min(1, u))) * DEG };
}

export interface Ride { air: number; lands: { roll: number; pitch: number; tilt: number }[]; trace: string; car: Car }
/** Rides over at `v` m/s; `input` says what the player does. Calls `each` after every step. */
export function rideOver(world: RAPIER.World, spec: CarSpec, c: Crossing, v: number, input: (t: number, car: Car) => DriveInput, each?: (car: Car, t: number) => void, seconds = 9): Ride {
  const car = new Car(world, spec.stats, spec.dims!);
  car.place(c.x - c.dx * c.run, c.z - c.dz * c.run, c.dx, c.dz, groundAt(world, c.x - c.dx * c.run, c.z - c.dz * c.run)!.y);
  car.body.setLinvel({ x: c.dx * v, y: 0, z: c.dz * v }, true);
  car.limit = { speed: v, pull: 6 };
  let flying = 0, air = 0, trace = '', since = -1;
  const lands: Ride['lands'] = [];
  for (let i = 0; i < seconds * 60; i++) {
    car.update(input(i / 60, car), world.timestep);
    world.step();
    let touch = car.grounded;
    world.contactPairsWith(car.collider, (o) => world.contactPair(car.collider, o, (m) => { if (m.numContacts() && m.contactDist(0) < 0.05) touch = true; }));
    if (!touch) flying += 1 / 60;
    else {
      if (flying > 0.3) lands.push(attitude(world, car)), since < 0 && (since = i);
      air = Math.max(air, flying);
      flying = 0;
    }
    if (since >= 0 && (i - since) % 30 === 0 && i - since <= 180) {
      const a = attitude(world, car);
      trace += ` [${a.roll.toFixed(0)}/${a.pitch.toFixed(0)} v${Math.hypot(car.body.linvel().x, car.body.linvel().z).toFixed(0)}]`;
    }
    each?.(car, i / 60);
    // Past the free run-out there may be houses: that is not about the dyke any more.
    const p = car.body.translation();
    if ((p.x - c.x) * c.dx + (p.z - c.z) * c.dz > 45 && !flying && !(car as { fallen?: boolean }).fallen) break;
  }
  return { air, lands, trace, car };
}
