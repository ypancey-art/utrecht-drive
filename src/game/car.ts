import RAPIER from '@dimforge/rapier3d-compat';
import { BikeRide } from './bike';

/** Tunable car stats. Different cars and upgrades will change these (phase 3). */
export interface CarStats {
  mass: number; // kg
  engineForce: number; // N per driven wheel
  brakeForce: number;
  maxSpeed: number; // m/s
  maxSteer: number; // radians
  grip: number; // tyre friction slip
}

export const DEFAULT_STATS: CarStats = {
  mass: 1100,
  engineForce: 2600,
  brakeForce: 60,
  maxSpeed: 22, // ~80 km/h
  maxSteer: 0.55,
  grip: 3,
};

export interface DriveInput { throttle: number; steer: number; handbrake: boolean; down?: boolean } // down: only in the air

export interface CarBody { length: number; width: number; wheelR: number; wheelbase: number; track?: number; bike?: string }
const DEFAULT_BODY: CarBody = { length: 4, width: 1.8, wheelR: 0.4, wheelbase: 2.6 };
const REST_LENGTH = 0.35;
/** Above this speed (m/s) the steering gets gentler still, so fast cars stay controllable. */
const CALM_STEER_SPEED = 30;
/** Most pull per driven wheel, per kg: more than this lifts the front wheels, and then nobody can steer. */
const MAX_PULL = 6;
/** Height of the ground below the chassis centre when the car stands still. */
export const groundOffset = (wheelR: number) => 0.1 + 0.28 + wheelR;

export class Car {
  body: RAPIER.RigidBody;
  vehicle: RAPIER.DynamicRayCastVehicleController;
  stats: CarStats;
  private world: RAPIER.World;
  private steer = 0;

  private wheels: { x: number; z: number; front: boolean }[];
  wheelR: number;
  bike: boolean;
  /** Two wheels: balance, lean and falls. */
  ride: BikeRide | null = null;
  /** Set during a sky race: everyone gets the same top speed and pull, so no car flies off the track. */
  limit: { speed: number; pull: number } | null = null;
  collider: RAPIER.Collider;

  constructor(world: RAPIER.World, stats: CarStats = DEFAULT_STATS, dims: CarBody = DEFAULT_BODY) {
    this.world = world;
    this.stats = stats;
    this.wheelR = dims.wheelR;
    this.bike = !!dims.bike;
    // (A bike has more room under it, so that its nose doesn't dig into the foot of a slope.)
    const HALF = { x: dims.length / 2, y: dims.bike ? 0.28 : 0.4, z: dims.width / 2 };
    const wx = dims.wheelbase / 2, wz = dims.track ?? dims.width / 2 - 0.2;
    // Front-left, front-right, rear-left, rear-right. Forward is +x, right is +z.
    this.wheels = [
      { x: wx, z: -wz, front: true },
      { x: wx, z: wz, front: true },
      { x: -wx, z: -wz, front: false },
      { x: -wx, z: wz, front: false },
    ];
    this.body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic().setLinearDamping(0.05).setAngularDamping(0.5).setCanSleep(false).setCcdEnabled(true), // CCD: no tunnelling through thin tracks at high speed
    );
    const volume = 8 * HALF.x * HALF.y * HALF.z, m = stats.mass;
    const box = RAPIER.ColliderDesc.cuboid(HALF.x, HALF.y, HALF.z);
    if (dims.bike) {
      // Rider and bike together turn over far less easily than such a small box would.
      const k = dims.bike === 'city' ? 0.5 : 1;
      box.setTranslation(0, 0.12, 0).setMassProperties(m, { x: 0, y: -0.12, z: 0 }, { x: 0.22 * m * k, y: 0.9 * m * k, z: 0.9 * m * k }, { x: 0, y: 0, z: 0, w: 1 });
    } else box.setDensity(m / volume);
    this.collider = world.createCollider(
      box
        .setFriction(dims.bike ? 0.05 : 0.4)
        .setFrictionCombineRule(dims.bike ? RAPIER.CoefficientCombineRule.Min : RAPIER.CoefficientCombineRule.Average) // a bike glides along a wall instead of turning into it
        .setActiveEvents(RAPIER.ActiveEvents.CONTACT_FORCE_EVENTS)
        .setContactForceEventThreshold(stats.mass * 12),
      this.body,
    );

    this.vehicle = world.createVehicleController(this.body);
    this.wheels.forEach((w, i) => {
      this.vehicle.addWheel({ x: w.x, y: -0.1, z: w.z }, { x: 0, y: -1, z: 0 }, { x: 0, y: 0, z: 1 }, REST_LENGTH, dims.wheelR);
      this.vehicle.setWheelSuspensionStiffness(i, 30);
      this.vehicle.setWheelSuspensionCompression(i, 4.4);
      this.vehicle.setWheelSuspensionRelaxation(i, 2.3);
      this.vehicle.setWheelMaxSuspensionTravel(i, 0.3);
      // The default cap (6000 N) is far too low for the g-forces at the bottom of a loop.
      this.vehicle.setWheelMaxSuspensionForce(i, stats.mass * 40);
      this.vehicle.setWheelFrictionSlip(i, stats.grip);
      this.vehicle.setWheelSideFrictionStiffness(i, 1);
    });
    if (dims.bike) this.ride = new BikeRide(world, this, dims.bike, dims.wheelbase, groundOffset(dims.wheelR));
  }

  /** Puts the car on the ground at (x, z), facing direction (dirX, dirZ). */
  place(x: number, z: number, dirX: number, dirZ: number, ground = 0) {
    const yaw = Math.atan2(-dirZ, dirX); // rotation about +y that turns +x into (dirX, dirZ)
    this.body.setTranslation({ x, y: ground + groundOffset(this.wheelR) + 0.3, z }, true);
    this.body.setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.ride?.reset();
  }

  /** A bike that is down (or just being picked up): it does not listen to the controls. */
  get fallen() {
    return !!this.ride?.fall;
  }

  /** Signed forward speed in m/s. */
  get speed() {
    if (this.fallen) return 0;
    return this.vehicle.currentVehicleSpeed();
  }

  update(input: DriveInput, dt: number) {
    if (this.ride?.before(dt)) return;
    const s = this.stats;
    const speed = this.speed;
    // Less steering at high speed so it stays controllable for kids.
    const fast = Math.abs(speed);
    let steerLimit = s.maxSteer * (1 - Math.min(fast / (s.maxSpeed * 1.6), 0.6)) * Math.min(1, CALM_STEER_SPEED / fast);
    if (this.ride) steerLimit = this.ride.steerLimit(steerLimit, input.steer, fast);
    const target = -input.steer * steerLimit + (this.ride?.shimmy ?? 0); // positive steer input = turn right
    this.steer += (target - this.steer) * Math.min(1, dt * 8);

    let engine = 0;
    let brake = 0;
    if (input.throttle > 0) {
      if (speed < -0.5) brake = s.brakeForce; // was reversing: brake first
      else if (speed < Math.min(s.maxSpeed, this.limit?.speed ?? s.maxSpeed)) engine = s.engineForce * input.throttle;
    } else if (input.throttle < 0) {
      if (speed > 0.5) brake = s.brakeForce; // moving forward: brake
      else if (speed > -s.maxSpeed * 0.35) engine = s.engineForce * 0.6 * input.throttle; // reverse
    } else {
      // Gentle roll-off; hold the car still when (almost) stopped.
      brake = Math.abs(speed) < 1 ? s.brakeForce : s.brakeForce * 0.05;
    }

    const pull = s.mass * Math.min(MAX_PULL, this.limit?.pull ?? MAX_PULL);
    engine = Math.max(-pull, Math.min(pull, engine));
    for (let i = 0; i < 4; i++) {
      const front = this.wheels[i].front;
      this.vehicle.setWheelSteering(i, front ? this.steer : 0);
      this.vehicle.setWheelEngineForce(i, front ? 0 : engine);
      this.vehicle.setWheelBrake(i, input.handbrake && !front ? s.brakeForce * 2 : brake);
      this.vehicle.setWheelSideFrictionStiffness(i, input.handbrake && !front ? 0.35 : 1);
    }
    this.vehicle.updateVehicle(dt, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS); // not the walker
    if (input.handbrake && !this.grounded) this.airTrick(input, dt);
    this.ride?.after(input, dt);
  }

  /**
   * Tricks in the air (handbrake held): gas/brake flip the car forward/backward, left/right spin it.
   * Without the handbrake nothing changes, so a normal jump flies straight.
   */
  private airTrick(input: DriveInput, dt: number) {
    const q = this.body.rotation(), w = this.body.angvel();
    // The car's own sideways (z) and up (y) axes in the world.
    const rx = 2 * (q.x * q.z + q.w * q.y), ry = 2 * (q.y * q.z - q.w * q.x), rz = 1 - 2 * (q.x * q.x + q.y * q.y);
    const ux = 2 * (q.x * q.y - q.w * q.z), uy = 1 - 2 * (q.x * q.x + q.z * q.z), uz = 2 * (q.y * q.z + q.w * q.x);
    const MAX = 5, ACC = 14 * dt;
    // Gas = nose down (front flip) = negative turn about the sideways axis; right = negative turn about up.
    const pitchNow = w.x * rx + w.y * ry + w.z * rz, yawNow = w.x * ux + w.y * uy + w.z * uz;
    const dp = input.throttle ? Math.max(-ACC, Math.min(ACC, -input.throttle * MAX - pitchNow)) : 0;
    const dy = input.steer ? Math.max(-ACC, Math.min(ACC, -input.steer * MAX - yawNow)) : 0;
    this.body.setAngvel({ x: w.x + rx * dp + ux * dy, y: w.y + ry * dp + uy * dy, z: w.z + rz * dp + uz * dy }, true);
  }

  /** Sinking in water: physics off, the car drifts, tips nose-down and goes under. */
  sinking = 0; // seconds since the car hit the water (0 = not sinking)
  private sinkVel = { x: 0, z: 0 };
  startSinking() {
    if (this.ride) {
      // Splash: the water takes over. Lying down or not, a bike goes under sitting up.
      const q = this.body.rotation(), yaw = Math.atan2(2 * (q.w * q.y - q.x * q.z), 1 - 2 * (q.y * q.y + q.z * q.z));
      this.ride.reset();
      if (this.flipped) this.body.setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, true);
    }
    const v = this.body.linvel();
    this.sinkVel = { x: v.x * 0.5, z: v.z * 0.5 };
    this.sinking = 0.0001;
    this.body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true);
  }
  updateSinking(dt: number) {
    this.sinking += dt;
    const p = this.body.translation();
    const drag = Math.exp(-dt * 1.5);
    this.sinkVel.x *= drag;
    this.sinkVel.z *= drag;
    // Drop into the canal quickly, then sink slowly below the surface.
    const floatY = -0.7 + 0.2;
    const vy = p.y > floatY ? 2 + this.sinking * 8 : 0.45;
    const y = Math.max(-2.6, p.y - dt * vy);
    this.body.setNextKinematicTranslation({ x: p.x + this.sinkVel.x * dt, y, z: p.z + this.sinkVel.z * dt });
    // Tip the nose down (rotate about the car's own sideways axis).
    const r = this.body.rotation();
    const a = Math.min(this.sinking, 2) * 0.12 * dt;
    const s = Math.sin(a / 2), c = Math.cos(a / 2);
    // q * (rotation about local z by -a)
    const qz = -s;
    this.body.setNextKinematicRotation({
      x: r.w * 0 + r.x * c + r.y * qz - r.z * 0,
      y: r.w * 0 - r.x * qz + r.y * c + r.z * 0,
      z: r.w * qz + r.x * 0 - r.y * 0 + r.z * c,
      w: r.w * c - r.x * 0 - r.y * 0 - r.z * qz,
    });
  }
  stopSinking() {
    this.sinking = 0;
    this.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
  }

  /** True if at least one wheel touches something. */
  get grounded() {
    if (this.fallen) return false;
    for (let i = 0; i < 4; i++) if (this.vehicle.wheelIsInContact(i)) return true;
    return false;
  }

  /** True if the car is lying on its side or roof. */
  get flipped() {
    const r = this.body.rotation();
    const upY = 1 - 2 * (r.x * r.x + r.z * r.z); // y component of the local up axis
    return upY < 0.3;
  }

  wheelState(i: number) {
    const c = this.vehicle.wheelChassisConnectionPointCs(i)!;
    const len = this.vehicle.wheelSuspensionLength(i) ?? REST_LENGTH;
    return {
      x: c.x,
      y: c.y - len,
      z: c.z,
      steering: this.vehicle.wheelSteering(i) ?? 0,
      rotation: this.vehicle.wheelRotation(i) ?? 0,
    };
  }

  dispose() {
    this.world.removeVehicleController(this.vehicle);
    this.world.removeRigidBody(this.body);
  }
}
