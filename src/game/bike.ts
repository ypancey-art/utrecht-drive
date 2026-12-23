// Riding on two wheels: balance, lean, landings and falls (used by Car for scooter, motorbike, bicycle).
// There is one truth, worked out here in the physics step; the picture (art/bikeModel.ts) only draws it.
//  - Riding: the hidden body stands square on whatever is under the tyres. The bike leans over it by
//    exactly the angle that balances its bend (from its real speed and turning), pivoting on the tyres.
//  - Falling: a hard hit or a bad landing. The body itself goes down on its side and slides to a
//    stop, the rider tumbles, and within two seconds both are upright at a safe spot.
// It is always one or the other.
import RAPIER from '@dimforge/rapier3d-compat';
import type { Car, DriveInput } from './car';
import { nearestRoad, type MapData } from './mapData';
import { RAIL_H } from './railway';

const DEG = Math.PI / 180, G = 9.81;
type V = { x: number; y: number; z: number };
const dot = (a: V, b: V) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a: V, b: V): V => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const clamp = (v: number, m: number) => Math.max(-m, Math.min(m, v));
const UP: V = { x: 0, y: 1, z: 0 };

/** Bends on the road are never sharper than this lean can balance; the stunt tracks hold you a little better. */
export const MAX_LEAN = 46 * DEG, TRACK_LEAN = 60 * DEG;
/** How far off the slope you may land: rolled over, and nose or tail first. */
export const LAND_ROLL = 35 * DEG, LAND_PITCH = 45 * DEG;
const LAND_SKID = 55 * DEG; // pointing this far away from where you are going
const HARD_DROP = 21; // m/s straight into the ground: nobody stays on
/** From lying down to riding again (s). */
const RISE = 0.3, HOP = 0.4;
export const FALL_TIME = { bicycle: 1.5, motor: 1.8 };

/** Set by the game: places to avoid when putting a bike back, and the last resort. */
export interface SafeGround { ok(x: number, y: number, z: number): boolean; road?(x: number, z: number): { x: number; z: number; dirX: number; dirZ: number } }
let safeGround: SafeGround = { ok: () => true };
export const setSafeGround = (s: SafeGround) => (safeGround = s);

/** In this city: not in the water, not on the rails; otherwise onto the nearest street. */
export function mapGround(map: MapData, water: { contains(x: number, z: number): boolean }, grid: { edgeDistance(x: number, z: number): number }): SafeGround {
  const onRails = (x: number, z: number) => map.rails.some(({ pts }) => pts.some(([bx, bz], i) => {
    if (!i) return false;
    const [ax, az] = pts[i - 1], dx = bx - ax, dz = bz - az, k = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    return Math.hypot(x - ax - dx * k, z - az - dz * k) < 3;
  }));
  return {
    ok: (x, y, z) => !(y < 1.2 && water.contains(x, z) && grid.edgeDistance(x, z) > 0) && !(Math.abs(y - RAIL_H) < 1.5 && onRails(x, z)),
    road: (x, z) => nearestRoad(map, x, z, (r) => r.drivable && r.kind !== 'service'),
  };
}

export type FallCause = 'hit' | 'side' | 'back' | 'nose' | 'tail' | 'skid' | 'drop' | 'stuck';
export interface Fall {
  t: number;
  cause: FallCause;
  side: 1 | -1; // 1 = lying on its right
  heading: number;
  rising: boolean; // upright spot chosen, being picked up
  rider: { x: number; y: number; z: number; vx: number; vy: number; vz: number; yaw: number; down: boolean };
  from: V | null; // where the rider hops from
  to: Spot | null;
}
interface Spot { x: number; y: number; z: number; dx: number; dz: number }

/** The lean (+ = to the right) that balances a bend; steer as in Car (+ = left). Also used for other players. */
export const bendLean = (speed: number, steer: number, wheelbase: number) =>
  clamp(-Math.atan((speed * speed * Math.tan(steer)) / (wheelbase * G)), TRACK_LEAN);

export class BikeRide {
  lean = 0; // + = to the right, over the body, around the tyres
  wheelie = 0; // front wheel up
  dive = 0; // front fork pressed in
  foot = 1; // 1 = a foot on the ground
  /** Where the tyres touch, below the middle of the body (front and back). */
  front: number;
  rear: number;
  fall: Fall | null = null;
  falls = 0;
  /** Nobody on it (parked): it stands on its stand and cannot throw anyone off. */
  parked = false;
  private wob = { amp: 0, t: 0 };
  private air = 0;
  private bad = 0;
  private stuck = 0;
  private onTrack = 0; // s: on a stunt track (or just off it)
  private calm = 0; // no falls from hits just after getting up
  private expected: V | null = null; // the velocity without any bump in the last step
  private hit: V = { x: 0, y: 0, z: 0 };
  private flight: V = { x: 0, y: 0, z: 0 }; // velocity just before touching down
  private trail: (Spot & { t: number })[] = [];
  private clock = 0;
  private speedWas = 0;
  private accel = 0;

  constructor(private world: RAPIER.World, private car: Car, private kind: string, private wheelbase: number, private rest: number) {
    this.front = this.rear = -rest;
  }

  private get bicycle() {
    return this.kind === 'city';
  }

  /** The car was put somewhere: start afresh. */
  reset() {
    this.fall = null;
    this.expected = null;
    this.lean = this.wheelie = this.dive = this.air = this.bad = this.stuck = this.accel = this.speedWas = 0;
    this.wob.amp = 0;
    this.hit = { x: 0, y: 0, z: 0 };
    this.front = this.rear = -this.rest;
  }

  private axes() {
    const q = this.car.body.rotation();
    return {
      f: { x: 1 - 2 * (q.y * q.y + q.z * q.z), y: 2 * (q.x * q.y + q.w * q.z), z: 2 * (q.x * q.z - q.w * q.y) },
      u: { x: 2 * (q.x * q.y - q.w * q.z), y: 1 - 2 * (q.x * q.x + q.z * q.z), z: 2 * (q.y * q.z + q.w * q.x) },
      r: { x: 2 * (q.x * q.z + q.w * q.y), y: 2 * (q.y * q.z - q.w * q.x), z: 1 - 2 * (q.x * q.x + q.y * q.y) },
    };
  }

  /** Is the body itself (not the tyres) against something? `wall`: something to crash
   *  into, so not the floor and not the side of a stunt track, which guides you along. */
  private bodyTouches(wall = false) {
    let yes = false;
    const u = this.axes().u;
    this.world.contactPairsWith(this.car.collider, (o) => {
      if (!yes && !(wall && o.friction() === 0)) this.world.contactPair(this.car.collider, o, (m) => {
        if (wall && Math.abs(dot(m.normal(), u)) > 0.6) return;
        for (let i = 0; i < m.numContacts(); i++) if (m.contactDist(i) < 0.03) yes = true;
      });
    });
    return yes;
  }

  private fixedRay(from: V, dir: V, len: number, all = false) {
    return this.world.castRayAndGetNormal(new RAPIER.Ray(from, dir), len, true, all ? RAPIER.QueryFilterFlags.EXCLUDE_SENSORS : RAPIER.QueryFilterFlags.ONLY_FIXED | RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, this.car.body);
  }

  /** The surface under the tyres (not a side wall one of them brushes), or else straight below. */
  private surface(): V | null {
    const v = this.car.vehicle, n = { x: 0, y: 0, z: 0 }, u = this.axes().u;
    for (let i = 0; i < 4; i++) {
      const c = v.wheelIsInContact(i) ? v.wheelContactNormal(i) : null;
      if (c && dot(c, u) > 0.7) (n.x += c.x), (n.y += c.y), (n.z += c.z);
    }
    const l = Math.hypot(n.x, n.y, n.z);
    if (l > 0.1) return { x: n.x / l, y: n.y / l, z: n.z / l };
    const p = this.car.body.translation();
    return this.fixedRay(p, { x: 0, y: -1, z: 0 }, 2.5)?.normal ?? null;
  }

  /** How much you may steer (radians): never more than the lean can balance, more on banked bends. */
  steerLimit(limit: number, steer: number, speed: number) {
    const bank = Math.asin(clamp(this.axes().r.y, 1)) * -Math.sign(steer); // leaning into the bend
    const side = G * Math.tan(Math.min(72 * DEG, (this.onTrack > 0 ? TRACK_LEAN : MAX_LEAN) + Math.max(0, bank)));
    return Math.min(limit, Math.atan((this.wheelbase * side) / Math.max(1, speed * speed)));
  }
  /** A close landing shakes the handlebar a little too. */
  get shimmy() {
    return this.wob.amp * Math.sin(this.wob.t * 15) * 0.12;
  }

  /** Before the wheels are worked out. True = the bike is down (or being picked up): no driving. */
  before(dt: number): boolean {
    this.clock += dt;
    if (this.fall) {
      this.fallStep(dt);
      return true;
    }
    const b = this.car.body, v = b.linvel();
    this.calm -= dt;
    // Bumps: whatever changed the speed in the last step other than gravity and the tyres.
    const k = Math.exp(-dt * 14);
    this.hit = { x: this.hit.x * k, y: this.hit.y * k, z: this.hit.z * k };
    if (this.expected && !this.parked) {
      const d = { x: v.x - this.expected.x, y: v.y - this.expected.y, z: v.z - this.expected.z };
      if (Math.hypot(d.x, d.y, d.z) > 0.5 && this.bodyTouches(true)) {
        this.hit = { x: this.hit.x + d.x, y: this.hit.y + d.y, z: this.hit.z + d.z };
        // (A knock into the floor is a landing, judged apart.)
        const u = this.axes().u, n = this.surface() ?? u;
        const along = dot(this.hit, n), side = Math.sqrt(Math.max(0, dot(this.hit, this.hit) - along * along));
        if (side > (this.bicycle ? 7.5 : 10) && this.calm < 0) this.start('hit', this.expected);
      }
    }
    if (this.fall) return true;
    return false;
  }

  /** After the wheels: balance, landings, lean. */
  after(input: DriveInput, dt: number) {
    const { car } = this, b = car.body;
    const { f, u, r } = this.axes(), v = b.linvel(), w = b.angvel();
    const wheels = car.grounded, body = !wheels || u.y < 0.7 ? this.bodyTouches() : false;
    const n = wheels || body ? this.surface() : null;
    if (wheels || body) {
      const n1 = n ?? UP;
      const roll = Math.atan2(-dot(r, n1), dot(u, n1)), pitch = Math.asin(clamp(dot(f, n1), 1));
      if (this.air > 0.12 && n && !this.parked) this.land(roll, pitch, n1, f);
      if (this.fall) return;
      this.air = 0;
      // Backstop: never keep lying, balancing or hanging on something.
      this.bad = Math.abs(roll) > 50 * DEG || Math.abs(pitch) > 50 * DEG ? this.bad + dt : 0;
      this.stuck = !wheels && Math.hypot(v.x, v.y, v.z) < 1.5 ? this.stuck + dt : 0;
      if (this.bad > 0.03 || this.stuck > 0.35) {
        this.start(this.stuck > 0.35 ? 'stuck' : Math.abs(roll) > 130 * DEG ? 'back' : Math.abs(roll) > 50 * DEG ? 'side' : pitch < 0 ? 'nose' : 'tail', v);
        return;
      }
      if (wheels) {
        // (Only the stunt tracks are frictionless: see mapPhysics.)
        this.onTrack = car.vehicle.wheelGroundObject(0)?.friction() === 0 || car.vehicle.wheelGroundObject(2)?.friction() === 0 ? 1 : this.onTrack - dt;
        // Stand square on the surface; keep the wheels from lifting far when braking or on a crest.
        const want = clamp(-roll * 14, 5), over = Math.abs(pitch) > 8 * DEG ? -(pitch - Math.sign(pitch) * 8 * DEG) * 10 : 0;
        const dr = clamp(want - dot(w, f), 500 * dt), now = dot(w, r);
        const dp = over && Math.sign(over) * now < Math.abs(over) ? clamp(over - now, 40 * dt) : 0;
        // A knock against a wall doesn't spin it round: it turns about as fast as it is steered.
        const yaw = dot(w, u), steered = Math.abs((car.speed * Math.tan(car.wheelState(0).steering)) / this.wheelbase) + 0.5;
        const dy = Math.abs(car.speed) > 4 ? clamp(yaw, steered) - yaw : 0;
        b.setAngvel({ x: w.x + f.x * dr + r.x * dp + u.x * dy, y: w.y + f.y * dr + r.y * dp + u.y * dy, z: w.z + f.z * dr + r.z * dp + u.z * dy }, true);
      }
    } else {
      this.air += dt;
      this.flight = { x: v.x, y: v.y, z: v.z };
      if (!input.handbrake && this.air > 0.05) this.level(input, dt);
    }
    this.pose(input, dt, wheels);
    const p = b.translation();
    if (wheels && !this.parked && u.y > 0.985 && (n?.y ?? 0) > 0.985 && this.clock - (this.trail.at(-1)?.t ?? -1) > 0.25) {
      const l = Math.hypot(f.x, f.z);
      this.trail.push({ x: p.x, y: p.y - this.rest, z: p.z, dx: f.x / l, dz: f.z / l, t: this.clock });
      if (this.trail.length > 20) this.trail.shift();
    }
    const e = b.linvel(); // (the tyres' push is already in it; gravity comes with the step)
    this.expected = { x: e.x, y: e.y - G * dt, z: e.z };
  }

  /** In the air a rider keeps the bike more or less level and the wheels towards the ground. */
  private level(input: DriveInput, dt: number) {
    const b = this.car.body, { f, u, r } = this.axes(), v = b.linvel(), w = b.angvel();
    if (u.y < 0.2) return; // halfway a flip: too late to do anything about it
    const flat = Math.hypot(v.x, v.z);
    const roll = Math.asin(clamp(-r.y, 1)), path = clamp(Math.atan2(v.y, Math.max(3, flat)) * 0.7, 30 * DEG);
    const wantRoll = clamp(-roll * 3, 2), wantPitch = clamp((path - Math.asin(clamp(f.y, 1))) * 2.5, 1.5);
    const skid = flat > 4 ? Math.atan2(f.x * v.z - f.z * v.x, f.x * v.x + f.z * v.z) : 0; // + = travelling to the right of the nose
    const wantYaw = Math.abs(skid) < 40 * DEG && !input.steer ? clamp(-skid * 2, 1) : null;
    const acc = 7 * dt;
    const dr = clamp(wantRoll - dot(w, f), acc), dp = clamp(wantPitch - dot(w, r), acc), dy = wantYaw === null ? 0 : clamp(wantYaw - dot(w, u), acc);
    b.setAngvel({ x: w.x + f.x * dr + r.x * dp + u.x * dy, y: w.y + f.y * dr + r.y * dp + u.y * dy, z: w.z + f.z * dr + r.z * dp + u.z * dy }, true);
  }

  /** Touching down after a jump: ride on, ride on with a wobble, or fall. All against the slope itself. */
  private land(bodyRoll: number, pitch: number, n: V, f: V) {
    const v = this.flight, down = Math.max(0, -dot(v, n)), roll = bodyRoll + this.lean * Math.max(0, Math.min(1, (this.air - 0.3) / 0.4)); // (a skip in a bend: still in balance)
    const strict = down > 13 ? 0.8 : 1; // a big drop forgives less
    const vx = v.x - n.x * dot(v, n), vy = v.y - n.y * dot(v, n), vz = v.z - n.z * dot(v, n), flat = Math.hypot(vx, vy, vz);
    let skid = flat > 7 ? Math.acos(clamp((f.x * vx + f.y * vy + f.z * vz) / (flat * Math.max(0.2, Math.sqrt(1 - dot(f, n) ** 2))), 1)) : 0;
    if (skid > 145 * DEG) skid = 0; // landed neatly backwards
    const cause: FallCause | '' = Math.abs(roll) > 130 * DEG ? 'back' : Math.abs(roll) > LAND_ROLL * strict ? 'side'
      : pitch < -LAND_PITCH * strict ? 'nose' : pitch > LAND_PITCH * strict ? 'tail' : skid > LAND_SKID ? 'skid' : down > HARD_DROP ? 'drop' : '';
    if (cause) return this.start(cause, v);
    const close = Math.max(Math.abs(roll) / LAND_ROLL, Math.abs(pitch) / LAND_PITCH, skid / LAND_SKID, down / HARD_DROP) / strict;
    if (close > 0.6) this.wob = { amp: Math.min(1, (close - 0.6) * 2.5) * 0.24, t: 0 };
  }

  private pose(input: DriveInput, dt: number, wheels: boolean) {
    const { car } = this, { f, u, r } = this.axes(), w = car.body.angvel(), v = car.body.linvel(), speed = car.speed;
    const slow = Math.max(0, 1 - Math.abs(speed) / 1.6);
    this.foot += ((wheels && (this.parked || (slow > 0 && !input.throttle)) ? 1 : 0) - this.foot) * Math.min(1, dt * 9);
    this.wob.t += dt;
    this.wob.amp *= Math.exp(-dt * 3.2);
    let want = 0, rate = 9;
    if (wheels) {
      // What pushes on the rider: gravity plus the bend. In balance the bike points straight into it.
      const turn = dot(w, u), spin = { x: u.x * turn, y: u.y * turn, z: u.z * turn }, push = cross(spin, v);
      push.y += G;
      const over = dot(push, u);
      // (Upside down in a loop: stay square on the track.)
      want = u.y < 0.35 || over < 1 ? 0 : clamp(Math.atan2(dot(push, r), over), this.onTrack > 0 ? TRACK_LEAN : MAX_LEAN + 2 * DEG);
      want = want * (1 - this.foot) - 0.12 * this.foot;
    } else rate = input.steer ? 0.4 : 2; // in the air you straighten up, unless you keep steering
    this.lean += (want + this.wob.amp * Math.sin(this.wob.t * 15) - this.lean) * Math.min(1, dt * rate);
    // Speeding up and braking, measured, not taken from the buttons.
    const a = clamp((speed - this.speedWas) / dt, 14);
    this.speedWas = speed;
    this.accel += (a - this.accel) * Math.min(1, dt * 9);
    const pull = wheels && this.kind === 'sport' && input.throttle > 0 && speed > 0.5 && speed < 17 ? clamp(Math.max(0, this.accel - 3) / 3, 1) * Math.min(1, (17 - speed) / 7) * (1 - Math.min(1, Math.abs(this.lean) / 0.3)) : 0;
    this.wheelie += (pull * 15 * DEG - this.wheelie) * Math.min(1, dt * 5);
    const press = wheels && speed > 0.5 ? clamp(Math.max(0, -this.accel - 1.5) / 8, 1) : 0;
    this.dive += (press * 5 * DEG - this.dive) * Math.min(1, dt * 10);
    // The line through the points where the tyres touch.
    const bottom = (i: number) => clamp((car.wheelState(i).y + car.wheelState(i + 1).y) / 2 - car.wheelR + this.rest, 0.3) - this.rest;
    const s = Math.min(1, dt * (wheels ? 48 : 8));
    this.front += (bottom(0) - this.front) * s;
    this.rear += (bottom(2) - this.rear) * s;
  }

  /** Down we go. `v` = the speed just before. */
  private start(cause: FallCause, v: V) {
    const b = this.car.body, { f, r } = this.axes(), p = b.translation(), now = b.linvel();
    const toSide = -r.y * 2 + Math.sin(this.lean) || 0.01, up = this.bicycle ? 2.6 : 4.2, most = this.bicycle ? 4 : 8;
    // After a hit the rider goes where the bike bounces, otherwise on the way he was going.
    const go = cause === 'hit' ? now : v, l = Math.hypot(go.x, go.z), k = l > 0.1 ? Math.min(0.75, most / l) : 0;
    this.falls++;
    this.fall = {
      t: 0, cause, side: toSide > 0 ? 1 : -1, heading: Math.atan2(f.z, f.x), rising: false, from: null, to: null,
      rider: { x: p.x, y: Math.max(p.y, 0.4), z: p.z, vx: go.x * k, vy: up, vz: go.z * k, yaw: Math.atan2(go.z, go.x), down: false },
    };
    // From high up you come down anyway: no leap on top.
    this.wob.amp = this.wheelie = this.dive = this.air = 0;
    this.expected = null;
    this.hit = { x: 0, y: 0, z: 0 };
  }

  private fallStep(dt: number) {
    const fall = this.fall!, b = this.car.body, total = this.bicycle ? FALL_TIME.bicycle : FALL_TIME.motor;
    fall.t += dt;
    if (fall.rising) {
      // Picked up: turned upright around the tyres.
      const k = Math.min(1, (fall.t - (total - RISE)) / RISE);
      this.lean = fall.side * 80 * DEG * (1 - k * k * (3 - 2 * k));
      b.setLinvel({ x: 0, y: 0, z: 0 }, true);
      b.setAngvel({ x: 0, y: 0, z: 0 }, true);
      b.setTranslation({ x: fall.to!.x, y: fall.to!.y + this.rest, z: fall.to!.z }, true);
    } else {
      this.lean *= Math.exp(-dt * 12); // from here the body itself lies down
      const { r } = this.axes(), p = b.translation(), v = b.linvel(), w = b.angvel();
      const g = this.fixedRay(p, { x: 0, y: -1, z: 0 }, 1.3), n = g?.normal ?? UP;
      const flat = cross(r, { x: -n.x * fall.side, y: -n.y * fall.side, z: -n.z * fall.side }), left = Math.exp(-fall.t * 3);
      const spin = { x: flat.x * 9 + n.x * 2.4 * left * fall.side, y: flat.y * 9 + n.y * 2.4 * left * fall.side, z: flat.z * 9 + n.z * 2.4 * left * fall.side };
      const m = Math.min(1, dt * 14);
      b.setAngvel({ x: w.x + (spin.x - w.x) * m, y: w.y + (spin.y - w.y) * m, z: w.z + (spin.z - w.z) * m }, true);
      if (g) {
        const l = Math.hypot(v.x, v.z), k = l > 0.01 ? Math.max(0, l * Math.exp(-dt * 2.2) - 5 * dt) / l : 0;
        b.setLinvel({ x: v.x * k, y: Math.min(v.y, 1.5), z: v.z * k }, true);
      }
      if (!fall.to && fall.t > total - RISE - 0.1) {
        fall.to = this.safeSpot(fall);
        fall.from = { x: fall.rider.x, y: fall.rider.y, z: fall.rider.z };
      }
      if (fall.t >= total - RISE) {
        const to = fall.to!;
        this.car.place(to.x, to.z, to.dx, to.dz, to.y); // (also clears the fall)
        this.fall = fall;
        fall.rising = true;
        this.lean = fall.side * 80 * DEG;
        b.setTranslation({ x: to.x, y: to.y + this.rest, z: to.z }, true);
      }
    }
    this.moveRider(fall, dt, total);
    if (fall.t >= total) {
      this.fall = null;
      this.lean = 0;
      this.foot = 1;
      this.calm = 1;
      this.car.vehicle.updateVehicle(dt); // (it still remembers the speed of before the fall)
    }
  }

  /** The rider rolls along the ground, sits there for a moment, and hops back. */
  private moveRider(fall: Fall, dt: number, total: number) {
    const o = fall.rider;
    if (fall.to && fall.from) {
      const k = Math.min(1, Math.max(0, (fall.t - (total - HOP)) / HOP)), a = fall.from, c = fall.to;
      const far = Math.hypot(a.x - c.x, a.z - c.z) > 25; // too far to hop: he is simply there
      const m = far ? (k > 0 ? 1 : 0) : k;
      o.x = a.x + (c.x - a.x) * m;
      o.z = a.z + (c.z - a.z) * m;
      o.y = a.y + (c.y - a.y) * m + Math.sin(k * Math.PI) * 1.3;
      if (Math.hypot(c.x - a.x, c.z - a.z) > 0.3) o.yaw = Math.atan2(c.z - a.z, c.x - a.x);
      return;
    }
    o.vy -= 16 * dt;
    const flat = Math.hypot(o.vx, o.vz);
    if (flat > 0.2) {
      const wall = this.fixedRay({ x: o.x, y: o.y + 0.5, z: o.z }, { x: o.vx / flat, y: 0, z: o.vz / flat }, 0.5 + flat * dt);
      if (wall && wall.normal.y < 0.6) {
        const into = o.vx * wall.normal.x + o.vz * wall.normal.z;
        o.vx -= wall.normal.x * into * 1.4;
        o.vz -= wall.normal.z * into * 1.4;
      }
    }
    o.x += o.vx * dt;
    o.z += o.vz * dt;
    o.y += o.vy * dt;
    const g = this.fixedRay({ x: o.x, y: o.y + 1, z: o.z }, { x: 0, y: -1, z: 0 }, 1.05);
    if (g && o.vy <= 0) {
      o.y += 1 - g.timeOfImpact;
      o.vy = o.vy < -3 ? -o.vy * 0.35 : 0;
      o.down = true;
      const k = Math.exp(-dt * 3.5);
      o.vx *= k;
      o.vz *= k;
    }
  }

  /** The nearest fairly level, dry, free place with some room ahead: here, round here, or where we came from. */
  private safeSpot(fall: Fall): Spot {
    const p = this.car.body.translation();
    const near: [number, number][] = [[p.x, p.z]];
    for (const d of [2.5, 5, 8, 11, 15, 20, 26]) for (let i = 0; i < 12; i++) near.push([p.x + Math.cos(fall.heading + (i * Math.PI) / 6) * d, p.z + Math.sin(fall.heading + (i * Math.PI) / 6) * d]);
    for (const [x, z] of near) {
      const g = this.fixedRay({ x, y: p.y + 1.2, z }, { x: 0, y: -1, z: 0 }, 9);
      if (!g) continue;
      const dx = x - p.x, dz = z - p.z, l = Math.hypot(dx, dz);
      if (l > 0 && this.fixedRay({ x: p.x, y: p.y + 1.1, z: p.z }, { x: dx / l, y: 0, z: dz / l }, l)) continue; // behind a wall
      const s = this.free(x, p.y + 1.2 - g.timeOfImpact, z, g.normal.y, fall.heading);
      if (s) return s;
    }
    for (const s of [...this.trail].reverse()) {
      const back = this.free(s.x, s.y, s.z, 1, Math.atan2(s.dz, s.dx));
      if (back) return back;
    }
    const road = safeGround.road?.(p.x, p.z);
    if (road) return { x: road.x, y: 0, z: road.z, dx: road.dirX, dz: road.dirZ };
    const last = this.trail.at(-1);
    return last ?? { x: p.x, y: Math.max(0, p.y - 0.35), z: p.z, dx: Math.cos(fall.heading), dz: Math.sin(fall.heading) };
  }

  private free(x: number, y: number, z: number, level: number, heading: number): Spot | null {
    if (level < 0.98 || !safeGround.ok(x, y, z)) return null;
    for (const turn of [0, 30, -30, 60, -60, 90, -90, 135, -135, 180]) {
      const a = heading + turn * DEG, dx = Math.cos(a), dz = Math.sin(a);
      if (!safeGround.ok(x + dx * 5, y, z + dz * 5)) continue;
      if (this.fixedRay({ x, y: y + 0.7, z }, { x: dx, y: 0, z: dz }, 7, true)) continue;
      const edge = this.fixedRay({ x: x + dx * 3, y: y + 1, z: z + dz * 3 }, { x: 0, y: -1, z: 0 }, 2);
      if (!edge) continue;
      const box = new RAPIER.Cuboid(1.2, 0.4, 0.55);
      if (this.world.intersectionWithShape({ x, y: y + 0.85, z }, { x: 0, y: Math.sin(-a / 2), z: 0, w: Math.cos(a / 2) }, box, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, this.car.body)) continue;
      return { x, y, z, dx, dz };
    }
    return null;
  }
}
