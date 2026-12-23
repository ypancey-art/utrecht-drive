// How the aircraft fly. Not a real flight simulator: made for a child of six. They keep themselves
// level, never stall, pull up for houses, turn round by themselves at the edge of the city, and a
// hard knock only means a parachute. No drawing here, so the tests can fly them too.
import RAPIER from '@dimforge/rapier3d-compat';
import { MAP_HALF_SIZE } from './mapData';
import type { DriveInput } from './car';

export type Craft = 'plane' | 'heli' | 'glider';
export const CRAFTS: Craft[] = ['plane', 'heli', 'glider'];

/** Highest anyone flies, and where an aircraft turns back (m). The rooms refuse 300 m and 120 m/s. */
export const CEILING = 200, TURN_BACK = MAP_HALF_SIZE - 62, HARD_EDGE = MAP_HALF_SIZE - 12;
export const PLANE = { cruise: 26, turbo: 34, liftOff: 14, climb: 9, sink: 9, turn: 0.95 };
export const HELI = { speed: 18, back: 7, up: 7, down: 6.5, turn: 1.7 };
export const GLIDER = { run: 7, speed: 13, dive: 18, sink: 1.5, float: 0.95, diveSink: 6.5, turn: 1.15 };
/** Straight into a wall faster than this (m/s) is a crash; slower, or at an angle, just a bump. */
export const CRASH: Record<Craft, number> = { plane: 13, heli: 13, glider: 8.5 };
/** Size of the ball that feels for walls, and its height above the wheels or feet. */
const BODY: Record<Craft, { r: number; up: number }> = { plane: { r: 1.3, up: 1.75 }, heli: { r: 1.5, up: 1.95 }, glider: { r: 0.7, up: 1.25 } };

export interface FlyInput extends DriveInput { down?: boolean } // handbrake = the space bar: up (helicopter), a trick (plane, glider)
export type FlyEvent = 'takeoff' | 'land' | 'bump' | 'crash' | 'edge' | 'ceiling' | 'uneven' | 'trick';
/** Rising air: how fast it goes up here (m/s), 0 outside the columns. */
export type Lift = (x: number, y: number, z: number) => number;
export interface Ground { y: number; ny: number }

const FIXED = RAPIER.QueryFilterFlags.ONLY_FIXED | RAPIER.QueryFilterFlags.EXCLUDE_SENSORS;
const STILL = { x: 0, y: 0, z: 0, w: 1 };
const { abs, sin, cos, hypot, min, max, exp, PI } = Math;
const clamp = (v: number, a: number, b: number) => max(a, min(b, v));
const toward = (v: number, to: number, step: number) => v + clamp(to - v, -step, step);
const wrap = (a: number) => Math.atan2(sin(a), cos(a));

/** The highest solid thing below height `from` at (x, z). */
export function groundAt(world: RAPIER.World, x: number, z: number, from: number): Ground {
  const hit = world.castRayAndGetNormal(new RAPIER.Ray({ x, y: from, z }, { x: 0, y: -1, z: 0 }), from + 5, true, FIXED);
  return hit ? { y: max(0, from - hit.timeOfImpact), ny: abs(hit.normal.y) } : { y: 0, ny: 1 };
}

export class Flight {
  /** Along the heading, m/s. */
  speed = 0;
  vy = 0;
  pitch = 0;
  roll = 0;
  grounded = true;
  /** How far down the ground (or roof) is. */
  height = 0;
  /** A looping or a roll: which, and how long it has been going. */
  trick: { kind: 'loop' | 'roll'; t: number } | null = null;
  /** Turning back by itself at the edge. */
  homing = false;
  /** 0 = the engine stands still, 1 = full speed (for the propeller and the sound). */
  power = 0;
  private vx = 0; // the helicopter drifts a little
  private vz = 0;
  private tricks = 0;
  private wasSpace = true;
  private touched = 0;
  private told = { ceiling: 0, uneven: 0, bump: 0 };
  private ball: RAPIER.Ball;

  /** y = under the wheels (or feet). */
  constructor(private world: RAPIER.World, readonly craft: Craft, public x: number, public y: number, public z: number, public heading: number, private lift: Lift = () => 0) {
    this.ball = new RAPIER.Ball(BODY[craft].r);
  }

  /** One physics step. */
  step(dt: number, input: FlyInput): FlyEvent[] {
    const out: FlyEvent[] = [];
    for (const k of Object.keys(this.told) as (keyof Flight['told'])[]) this.told[k] -= dt;
    const space = input.handbrake && !this.wasSpace;
    this.wasSpace = input.handbrake;
    const g = groundAt(this.world, this.x, this.z, this.y + (this.grounded ? 1.3 : 0.9));
    this.height = this.y - g.y;
    const from = { x: this.x, y: this.y, z: this.z };
    if (this.craft === 'plane') this.plane(dt, input, space, g, out);
    else if (this.craft === 'heli') this.heli(dt, input, out);
    else this.glider(dt, input, space, g, out);
    const { x, z } = this;
    if (abs(x) > HARD_EDGE || abs(z) > HARD_EDGE) {
      this.x = clamp(x, -HARD_EDGE, HARD_EDGE);
      this.z = clamp(z, -HARD_EDGE, HARD_EDGE);
      this.vx = this.vz = 0;
    }
    if (this.y > CEILING) {
      this.y = CEILING;
      this.vy = min(0, this.vy);
    }
    if (!this.grounded && this.y > CEILING - 3 && this.told.ceiling <= 0) {
      this.told.ceiling = 20;
      out.push('ceiling');
    }
    this.collide(dt, from, out);
    this.settle(dt, out);
    this.height = this.y - groundAt(this.world, this.x, this.z, this.y + 0.9).y;
    return out;
  }

  /** Near the edge the aircraft steers itself back to the city; returns the steering to use. */
  private edge(steer: number, out: FlyEvent[]) {
    const fx = cos(this.heading), fz = sin(this.heading), { x, z } = this;
    const outward = (x > TURN_BACK && fx > -0.3) || (x < -TURN_BACK && fx < 0.3) || (z > TURN_BACK && fz > -0.3) || (z < -TURN_BACK && fz < 0.3);
    if (outward && !this.homing) {
      this.homing = true;
      out.push('edge');
    }
    if (!this.homing) return steer;
    const off = wrap(Math.atan2(-z, -x) - this.heading);
    if (abs(off) < 0.5 && !outward) this.homing = false;
    return clamp(off * 3, -1, 1) * 1.6;
  }

  /** Coming down softly: how fast you may sink at this height above the ground. */
  private soft(v: number) {
    return max(v, -(1.1 + max(0, this.height) * 0.75));
  }

  private plane(dt: number, { throttle, steer }: FlyInput, space: boolean, g: Ground, out: FlyEvent[]) {
    this.power = toward(this.power, this.grounded && !throttle && this.speed < 1 ? 0.25 : 1, dt * 1.2);
    if (this.grounded) {
      const want = throttle > 0 ? PLANE.cruise : throttle < 0 ? -3 : 0;
      this.speed = toward(this.speed, want, dt * (throttle > 0 ? 6 : throttle < 0 && this.speed > 0 ? 15 : 5));
      this.heading += steer * dt * (abs(this.speed) < 4 ? 1.5 : 1) * (this.speed < -0.5 ? -1 : 1);
      this.vy = 0;
      this.forward(dt);
      if (this.speed >= PLANE.liftOff && throttle > 0) this.off(3, out);
      this.lean(dt, 0, 0);
      return;
    }
    if (this.trick) return this.stunt(dt);
    if (space && this.height > 16 && !this.homing) {
      this.trick = { kind: this.tricks++ % 2 || this.y > CEILING - 30 ? 'roll' : 'loop', t: 0 };
      out.push('trick');
      return;
    }
    this.speed = toward(this.speed, PLANE.cruise, dt * 8);
    this.heading += this.edge(steer, out) * PLANE.turn * dt;
    let want = throttle > 0 ? PLANE.climb : throttle < 0 ? -PLANE.sink : 0;
    if (throttle >= 0) {
      // Just after take-off: up to a safe height by itself. And over the houses.
      if (this.height < 12) want = max(want, 4);
      if (this.blocked(this.speed * 1.9)) want = PLANE.climb + 3;
    }
    if (this.speed < PLANE.liftOff) want = min(want, (this.speed - PLANE.liftOff) * 0.8);
    this.climb(dt, want, 3, g);
    this.forward(dt);
    this.lean(dt, clamp(this.vy / this.speed, -0.45, 0.5), steer * 0.75);
  }

  private heli(dt: number, { throttle, steer, handbrake, down }: FlyInput, out: FlyEvent[]) {
    const go = handbrake || throttle > 0;
    this.power = toward(this.power, this.grounded && !go ? 0.2 : 1, dt * 0.9);
    if (this.grounded) {
      this.vx = this.vz = this.speed = this.vy = 0;
      this.lean(dt, 0, 0);
      if (go && !down && this.power > 0.75) this.off(2.5, out);
      return;
    }
    const outside = abs(this.x) > TURN_BACK || abs(this.z) > TURN_BACK;
    this.heading += (outside && throttle >= 0 ? this.edge(steer, out) : steer) * HELI.turn * dt;
    if (!outside) this.homing = false;
    const want = throttle > 0 ? HELI.speed : throttle < 0 ? -HELI.back : 0;
    let wx = cos(this.heading) * want, wz = sin(this.heading) * want;
    // Beyond the edge it is gently blown back.
    if (this.x > TURN_BACK) wx = min(wx, 0) - 2;
    if (this.x < -TURN_BACK) wx = max(wx, 0) + 2;
    if (this.z > TURN_BACK) wz = min(wz, 0) - 2;
    if (this.z < -TURN_BACK) wz = max(wz, 0) + 2;
    const k = 1 - exp(-dt * (want ? 1.5 : 2.4));
    this.vx += (wx - this.vx) * k;
    this.vz += (wz - this.vz) * k;
    let up = handbrake ? HELI.up : down ? this.soft(-HELI.down) : 0;
    if (!handbrake && !down && throttle > 0) {
      if (this.height < 4) up = 3; // not scraping along the ground
      if (this.blocked(14)) up = HELI.up; // over the houses by itself
    }
    this.vy += (up * (up > 0 ? this.air() : 1) - this.vy) * (1 - exp(-dt * 3.5));
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    this.y += this.vy * dt;
    this.speed = this.vx * cos(this.heading) + this.vz * sin(this.heading);
    this.lean(dt, -this.speed * 0.017, steer * (0.1 + abs(this.speed) * 0.016));
  }

  private glider(dt: number, { throttle, steer }: FlyInput, space: boolean, g: Ground, out: FlyEvent[]) {
    this.power = 0;
    if (this.grounded) {
      const want = throttle > 0 ? GLIDER.run : throttle < 0 ? -2 : 0;
      this.speed = toward(this.speed, want, dt * 16);
      this.heading += steer * 2.6 * dt;
      this.forward(dt);
      this.lean(dt, 0, 0);
      // Over the edge: flying!
      if (this.y - groundAt(this.world, this.x, this.z, this.y + 1).y > 1.6) {
        this.speed = max(this.speed, 9);
        this.off(1.5, out);
      }
      return;
    }
    if (this.trick) return this.stunt(dt);
    if (space && this.height > 14 && !this.homing) {
      this.trick = { kind: 'roll', t: 0 };
      out.push('trick');
      return;
    }
    const up = this.lift(this.x, this.y, this.z);
    this.speed = toward(this.speed, throttle < 0 ? GLIDER.dive : GLIDER.speed, dt * 5);
    this.heading += this.edge(steer, out) * GLIDER.turn * dt;
    const sink = throttle < 0 ? -GLIDER.diveSink : throttle > 0 ? -GLIDER.float : -GLIDER.sink;
    this.climb(dt, sink + (throttle < 0 ? up * 0.4 : up), 2.6, g);
    this.forward(dt);
    this.lean(dt, clamp(this.vy / 16, -0.4, 0.25), steer * 0.6);
  }

  /** Less and less climbing just under the ceiling. */
  private air = () => clamp((CEILING - this.y) / 12, 0, 1);
  private climb(dt: number, want: number, quick: number, g: Ground) {
    const w = want > 0 ? want * this.air() : this.y - g.y < 30 ? this.soft(want) : want;
    this.vy += (w - this.vy) * (1 - exp(-dt * quick));
    if (this.height < 6) this.vy = max(this.vy, this.soft(-99)); // always a soft landing
    this.y += this.vy * dt;
  }
  private forward(dt: number) {
    this.x += cos(this.heading) * this.speed * dt;
    this.z += sin(this.heading) * this.speed * dt;
  }
  private lean(dt: number, pitch: number, roll: number) {
    const k = 1 - exp(-dt * 5);
    this.pitch += (pitch - this.pitch) * k;
    this.roll += (roll - this.roll) * k;
  }
  private off(vy: number, out: FlyEvent[]) {
    this.grounded = false;
    this.vy = vy;
    this.y += 0.12;
    this.touched = 0;
    out.push('takeoff');
  }

  /** A looping is a real circle through the air, a roll only turns the plane round. */
  private stunt(dt: number) {
    const s = this.trick!, long = s.kind === 'loop' ? 2.6 : 1.3;
    s.t += dt;
    const a = min(1, s.t / long) * 2 * PI;
    if (s.kind === 'loop') {
      this.speed = PLANE.cruise;
      this.x += cos(this.heading) * this.speed * cos(a) * dt;
      this.z += sin(this.heading) * this.speed * cos(a) * dt;
      this.vy = sin(a) * this.speed;
      this.y += this.vy * dt;
      this.pitch = a;
    } else {
      if (this.craft === 'plane') this.speed = toward(this.speed, PLANE.turbo, dt * 20);
      this.vy = this.craft === 'plane' ? 0 : -1;
      this.y += this.vy * dt;
      this.forward(dt);
      this.roll = a;
    }
    if (s.t >= long) {
      this.trick = null;
      this.vy = this.pitch = this.roll = 0;
    }
  }

  /** Something solid ahead within `reach` metres? */
  private blocked(reach: number) {
    const dir = { x: cos(this.heading), y: 0, z: sin(this.heading) }, up = BODY[this.craft].up;
    return [-0.6, 1.2].some((o) => !!this.world.castRay(new RAPIER.Ray({ x: this.x, y: this.y + up + o - 1, z: this.z }, dir), reach, true, FIXED));
  }

  /** Walls: slide along them, bounce off, or (hard and head-on) crash. */
  private collide(dt: number, from: { x: number; y: number; z: number }, out: FlyEvent[]) {
    const { r, up } = BODY[this.craft];
    const c = { x: from.x, y: from.y + up, z: from.z }, d = { x: this.x - from.x, y: this.y - from.y, z: this.z - from.z };
    if (hypot(d.x, d.y, d.z) < 1e-5) return;
    const hit = this.world.castShape(c, STILL, d, this.ball, 0, 1, true, FIXED);
    if (!hit) return;
    const k = max(0, hit.time_of_impact - 0.02), at = { x: c.x + d.x * k, y: c.y + d.y * k, z: c.z + d.z * k };
    const near = this.world.projectPoint(at, false, FIXED);
    let n = near ? { x: at.x - near.point.x, y: at.y - near.point.y, z: at.z - near.point.z } : { x: -d.x, y: 0, z: -d.z };
    const len = hypot(n.x, n.y, n.z);
    n = len > 1e-4 ? { x: n.x / len, y: n.y / len, z: n.z / len } : { x: 0, y: 1, z: 0 };
    const into = -(d.x * n.x + d.y * n.y + d.z * n.z) / dt; // m/s straight into it
    const push = max(0, r + 0.04 - len);
    // The rest of the way: along the wall.
    const rest = 1 - k, slide = max(0, into * dt) * rest;
    this.x = at.x + d.x * rest + n.x * (slide + push);
    this.y = max(0, at.y + d.y * rest + n.y * (slide + push) - up);
    this.z = at.z + d.z * rest + n.z * (slide + push);
    if (into <= 0.2) return;
    if (into > CRASH[this.craft] && n.y < 0.75) {
      out.push('crash');
      return;
    }
    if (n.y > 0.5) this.vy = max(this.vy, 2.5); // a ridge or a roof edge underneath: hop over it
    else if (n.y < -0.5) this.vy = min(this.vy, -1);
    const side = hypot(n.x, n.z);
    if (side > 0.4 && !this.trick) {
      if (this.craft === 'heli') {
        const v = this.vx * n.x + this.vz * n.z;
        if (v < 0) (this.vx -= 1.5 * v * n.x), (this.vz -= 1.5 * v * n.z);
      } else if (this.grounded) this.speed = min(this.speed, 1);
      else {
        // Turned along the wall, away from it a little.
        const vx = cos(this.heading), vz = sin(this.heading), v = vx * n.x + vz * n.z;
        this.heading = Math.atan2(vz - 1.25 * v * n.z, vx - 1.25 * v * n.x);
      }
    }
    if (this.told.bump <= 0 && into > 2) {
      this.told.bump = 0.6;
      out.push('bump');
    }
  }

  /** Touching down, standing, and rolling off an edge. */
  private settle(dt: number, out: FlyEvent[]) {
    const g = groundAt(this.world, this.x, this.z, this.y + (this.grounded ? 1.3 : 0.9));
    if (this.grounded) {
      if (this.y - g.y < 1.3) {
        this.y = g.y;
        return;
      }
      if (this.craft !== 'glider') this.off(0, out);
      return;
    }
    this.touched += dt;
    if (this.y > g.y + 0.02 || this.vy > 0.5) return;
    this.y = max(this.y, g.y);
    if (this.trick) (this.trick = null), (this.pitch = this.roll = 0);
    if (!this.flat(g)) {
      this.vy = this.craft === 'heli' ? 1.5 : 5;
      this.y += 0.05;
      if (this.told.uneven <= 0) {
        this.told.uneven = 6;
        out.push('uneven');
      }
      return;
    }
    if (this.touched < 0.3) return;
    this.grounded = true;
    this.homing = false;
    this.vy = 0;
    out.push('land');
  }

  /** Level enough to stand on? (Feet are less fussy than wheels.) */
  private flat(g: Ground) {
    if (this.craft === 'glider') return g.ny > 0.7;
    if (g.ny < 0.94) return false;
    if (this.craft === 'plane') return true;
    return [[1.4, 1], [1.4, -1], [-1.4, 1], [-1.4, -1]].every(([a, b]) => {
      const c = cos(this.heading), s = sin(this.heading);
      return abs(groundAt(this.world, this.x + a * c - b * s, this.z + a * s + b * c, g.y + 1.3).y - g.y) < 0.6;
    });
  }

  /** How it hangs in the air, as a quaternion (x, y, z, w): heading, then nose up, then leaning over. */
  turned(): [number, number, number, number] {
    const h = -this.heading / 2, p = this.pitch / 2, r = this.roll / 2;
    const sh = sin(h), ch = cos(h), sp = sin(p), cp = cos(p), sr = sin(r), cr = cos(r);
    // (0, sh, 0, ch) * (0, 0, sp, cp) * (sr, 0, 0, cr)
    const a = [sh * sp, sh * cp, ch * sp, ch * cp];
    return [a[3] * sr + a[0] * cr, a[1] * cr + a[2] * sr, a[2] * cr - a[1] * sr, a[3] * cr - a[0] * sr];
  }
}

/** After a crash: up you pop, the parachute opens, and it floats to the safe spot by itself. */
export class Parachute {
  t = 0;
  done = false;
  heading: number;
  readonly top: number;
  private readonly over: number;
  private readonly dist: number;

  /** y and `to.y` = the feet. */
  constructor(world: RAPIER.World, public x: number, public y: number, public z: number, readonly to: { x: number; y: number; z: number }) {
    this.dist = hypot(to.x - x, to.z - z);
    this.heading = Math.atan2(to.z - z, to.x - x);
    // Stay above everything on the way there.
    let high = to.y;
    const n = Math.ceil(this.dist / 2) + 1;
    for (let i = 0; i <= n; i++)
      for (const side of [-2, 0, 2]) {
        const px = x + ((to.x - x) * i) / n - sin(this.heading) * side, pz = z + ((to.z - z) * i) / n + cos(this.heading) * side;
        high = max(high, groundAt(world, px, pz, CEILING + 60).y);
      }
    this.over = high + 4;
    this.top = max(y + 6, this.over);
  }

  step(dt: number) {
    this.t += dt;
    const { to } = this, left = hypot(to.x - this.x, to.z - this.z);
    if (this.t < 0.9 || this.y < this.over - 0.5 && left > 1) this.y = min(this.top, this.y + dt * 14 * max(0.15, min(1, (this.top - this.y) / 4)) + 0.01);
    else {
      const go = min(left, dt * max(7, this.dist / 5));
      if (left > 0.01) {
        this.x += ((to.x - this.x) / left) * go;
        this.z += ((to.z - this.z) / left) * go;
      }
      const floor = left > 0.6 ? this.over : to.y, drop = this.y - floor;
      this.y = max(floor, this.y - dt * clamp(drop * 0.9, 2.5, 13));
      if (left <= 0.6 && this.y <= to.y + 0.01) this.done = true;
    }
    return this.done;
  }
}
