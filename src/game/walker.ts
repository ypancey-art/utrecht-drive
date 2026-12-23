// The player on foot. A capsule moved by Rapier's character controller: it slides along walls,
// steps up kerbs and small steps, and is a sensor, so it never pushes a car (or gets pushed).
import RAPIER from '@dimforge/rapier3d-compat';
import { BACK, BOUNCE_GRAVITY, GRAVITY, JUMP, PICK_UP, RUN, TURN, WALK } from './speeds';

export interface WalkInput { move: number; turn: number; run: boolean; jump: boolean }

const HALF = 0.5, R = 0.35;
/** After falling this far (m) a parachute opens, and you float down (m/s; gravity adds as much again). */
const OPEN_AFTER = 7, FLOAT = 3.5;
/** Capsule centre above the feet. */
export const EYE = HALF + R;

export interface Traffic { x: number; z: number; vx: number; vz: number }
export interface Water { contains(x: number, z: number): boolean }

const isGround = (c: RAPIER.Collider) => c.shape.type === RAPIER.ShapeType.Cuboid && (c.shape as RAPIER.Cuboid).halfExtents.x > 500;

export class Walker {
  private controller: RAPIER.KinematicCharacterController;
  private collider: RAPIER.Collider;
  /** Position of the capsule centre. */
  x: number;
  y: number;
  z: number;
  heading: number; // radians, 0 = +x, positive towards +z
  speed = 0;
  airborne = false;
  /** Falling from high up: a parachute has opened. */
  chute = false;
  private from = 0; // where the fall began
  private vy = 0;
  private pace = 0; // signed speed along the heading
  private pull = GRAVITY;
  private hop = { x: 0, z: 0, t: 0 };
  private dry: { x: number; y: number; z: number };

  constructor(private world: RAPIER.World, x: number, y: number, z: number, heading: number, private water: Water, private onStreet: (x: number, z: number) => boolean) {
    this.x = x;
    this.y = y + EYE + 0.06;
    this.z = z;
    this.heading = heading;
    this.dry = { x, y: this.y, z };
    this.collider = world.createCollider(RAPIER.ColliderDesc.capsule(HALF, R).setSensor(true).setTranslation(x, this.y, z));
    this.controller = world.createCharacterController(0.03);
    this.controller.enableAutostep(0.45, 0.15, false);
    this.controller.enableSnapToGround(0.35);
    this.controller.setMaxSlopeClimbAngle((55 * Math.PI) / 180);
    this.controller.setSlideEnabled(true);
  }

  /** Is there room to stand with the feet at (x, y, z)? */
  static fits(world: RAPIER.World, x: number, y: number, z: number) {
    return !world.intersectionWithShape({ x, y: y + EYE + 0.15, z }, { x: 0, y: 0, z: 0, w: 1 }, new RAPIER.Capsule(HALF, R), RAPIER.QueryFilterFlags.EXCLUDE_SENSORS);
  }

  /** A car coming close: jump out of its way, sideways. */
  dodge(cars: Traffic[]) {
    if (this.hop.t > 0) return false;
    for (const c of cars) {
      const dx = this.x - c.x, dz = this.z - c.z, d = Math.hypot(dx, dz), v = Math.hypot(c.vx, c.vz);
      if (d > 3 + v * 0.3 || v < 1.5 || dx * c.vx + dz * c.vz <= 0) continue;
      const side = dx * -c.vz + dz * c.vx > 0 ? 1 : -1;
      this.hop = { x: (-c.vz / v) * side * 7, z: (c.vx / v) * side * 7, t: 0.35 };
      this.vy = 3.5;
      return true;
    }
    return false;
  }

  /** One physics step. Returns true when you fell in the water (and are put back on land). */
  step(dt: number, input: WalkInput): boolean {
    this.heading += input.turn * TURN * dt;
    const want = input.move > 0 ? (input.run ? RUN : WALK) : input.move < 0 ? -BACK : 0;
    this.pace += Math.max(-PICK_UP * 1.5 * dt, Math.min(PICK_UP * dt, want - this.pace));
    if (want >= 0 && this.pace < 0) this.pace = 0;
    const speed = this.pace;
    if (input.jump && !this.airborne) this.vy = JUMP;
    this.vy = Math.max(-20, this.vy - this.pull * dt);
    if (this.chute) this.vy += (Math.max(this.vy, -FLOAT) - this.vy) * Math.min(1, dt * 6);
    let dx = Math.cos(this.heading) * speed * dt, dz = Math.sin(this.heading) * speed * dt;
    if (this.hop.t > 0) {
      this.hop.t -= dt;
      dx += this.hop.x * dt;
      dz += this.hop.z * dt;
    }
    // The flat ground is left out of the sums (the controller slowly sinks into a box that big
    // and then sticks); it is simply the lowest you can be.
    this.controller.computeColliderMovement(this.collider, { x: dx, y: this.vy * dt, z: dz }, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, (c) => !isGround(c));
    const m = this.controller.computedMovement();
    this.speed = Math.hypot(m.x, m.z) / dt;
    this.x += m.x;
    this.y += m.y;
    this.z += m.z;
    const floor = EYE + 0.02;
    const onGround = this.y <= floor + 0.001 && this.vy <= 0;
    if (onGround) this.y = floor;
    this.airborne = !onGround && !this.controller.computedGrounded();
    if (!this.airborne) {
      if (this.vy < 0) this.vy = 0;
      this.pull = GRAVITY;
      this.chute = false;
      this.from = this.y;
    } else {
      this.from = Math.max(this.from, this.y);
      if (this.from - this.y > OPEN_AFTER) this.chute = true;
    }
    // Against a wall you don't keep your speed.
    if (Math.abs(this.pace) > this.speed + 1.5) this.pace = Math.sign(this.pace) * (this.speed + 1.5);
    this.collider.setTranslation({ x: this.x, y: this.y, z: this.z });
    const wet = this.water.contains(this.x, this.z) && !this.onStreet(this.x, this.z);
    if (this.y - EYE < 0.3 && wet) {
      this.moveTo(this.dry.x, this.dry.y, this.dry.z);
      return true;
    }
    // Remember a safe spot: on firm ground, not right at the water's edge.
    if (!this.airborne && !wet && [[2, 0], [-2, 0], [0, 2], [0, -2]].every(([a, b]) => !this.water.contains(this.x + a, this.z + b) || this.onStreet(this.x + a, this.z + b)))
      this.dry = { x: this.x, y: this.y, z: this.z };
    if (this.y < -5) this.moveTo(this.dry.x, this.dry.y + 0.5, this.dry.z);
    return false;
  }

  /** A trampoline: up you go. */
  bounce(vy: number) {
    this.pull = BOUNCE_GRAVITY;
    this.vy = vy;
    this.airborne = true;
  }

  /** Puts the player somewhere else (a slide, a swing, a jump onto a roof). y = the capsule centre. */
  set(x: number, y: number, z: number, vy = 0) {
    this.moveTo(x, y, z);
    this.vy = vy;
    if (vy > 0) this.pull = BOUNCE_GRAVITY;
    this.airborne = vy > 0;
  }

  /** This is where you stand now (out of an aircraft, up on a roof): falling in the water brings you back here. */
  settle() {
    this.dry = { x: this.x, y: this.y, z: this.z };
  }

  private moveTo(x: number, y: number, z: number) {
    Object.assign(this, { x, y, z, vy: 0, speed: 0, pace: 0, from: y, chute: false });
    this.collider.setTranslation({ x, y, z });
  }

  dispose() {
    this.world.removeCharacterController(this.controller);
    this.world.removeCollider(this.collider, false);
  }
}
