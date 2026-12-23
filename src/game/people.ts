// Pedestrians and cyclists on the real footpaths and cycle paths. They walk or ride routes
// around the player and disappear far away. Walkers come out of buildings and go in again;
// nobody appears or vanishes where the player can see it happen. A car that hits one sends them flying, cartoon
// style: they tumble through the air, bounce, lie dizzy for a moment and get back up (it is a
// kids' game), but it counts as an accident. A cyclist's bike flies off on its own.
import type { RoadGraph } from './roadGraph';
import type { Pt } from './mapData';
import { JOG, JOGGERS, RIDE, SKIPPERS, STROLL } from './speeds';

export type PersonKind = 'walker' | 'cyclist';

export type Gait = 'walk' | 'jog' | 'skip';

/** A person (and their bike) flying through the air after being hit. */
export interface Flight {
  y: number; // height above the ground
  spin: number; // tumble angle (radians)
  bike?: { x: number; y: number; z: number; spin: number; heading: number; rest: boolean };
}

/** A reaction played by a person (or the player): t = seconds since it began. */
export interface Emote { name: 'wave' | 'five' | 'dance' | 'laugh' | 'yes' | 'throw' | 'duck' | 'idle'; t: number }

export interface PersonVisual {
  /** x, z, heading (radians, 0 = +x), walk phase, fallen 0..1, flying (when in the air or crashed) */
  sync: (x: number, z: number, heading: number, phase: number, fallen: number, flight?: Flight | null, size?: number, emote?: Emote | null, gait?: Gait) => void;
  dispose: () => void;
}

export interface Person {
  kind: PersonKind;
  x: number;
  z: number;
  heading: number;
  speed: number;
  path: Pt[];
  /** Start of the current path segment (the person moves along from -> path[0]). */
  from: Pt;
  /** Position along the path line, without the keep-right offset. */
  lx: number;
  lz: number;
  phase: number;
  side: number; // keep-right offset
  down: number; // seconds left lying down after being hit
  fallDir: number;
  /** Crash state: position/speed in the air, tumbling, and the bike's own flight. */
  crash: null | {
    vx: number; vy: number; vz: number; y: number; spin: number; spinV: number; landed: boolean;
    bike?: { x: number; y: number; z: number; vx: number; vy: number; vz: number; spin: number; spinV: number; heading: number; rest?: boolean };
  };
  visual: PersonVisual;
  leaving?: boolean; // walking away from the wall they came out of
  home?: boolean; // walking to a wall to go in
  held?: boolean; // talking, waiting or in a game: stands still and is never recycled
  face?: Pt; // what a held person looks at
  emote?: Emote | null;
  gait?: Gait;
  hop?: { t: number; k: number; dx: number; dz: number }; // jumping aside for a horn
  quest?: boolean; // has a small favour to ask (marked "!")
}

const STILL: Emote = { name: 'idle', t: 0 };
const G = 14; // a bit more than real gravity: snappier, cartoonier arcs

const HIT_RANGE = 1.6;

/** Can the player not see this spot appear: beyond where people are drawn, or behind the car. */
export function unseen(x: number, z: number, px: number, pz: number, heading: number) {
  const dx = x - px, dz = z - pz, d = Math.hypot(dx, dz);
  return d > 90 || (d > 30 && dx * Math.cos(heading) + dz * Math.sin(heading) < -0.5 * d);
}

export class People {
  list: Person[] = [];
  private spawnTimer = 0;
  private walkGraph: RoadGraph;
  private bikeGraph: RoadGraph;
  private makeVisual: (kind: PersonKind) => PersonVisual;
  private door: (x: number, z: number) => Pt | null;
  max: number;
  /** Called when the player hits someone (strength 0..1, where it happened). */
  onHit: (strength: number, x: number, z: number) => void = () => {};

  constructor(walkGraph: RoadGraph, bikeGraph: RoadGraph, makeVisual: (kind: PersonKind) => PersonVisual, max = 40, door: (x: number, z: number) => Pt | null = () => null) {
    this.door = door;
    this.walkGraph = walkGraph;
    this.bikeGraph = bikeGraph;
    this.makeVisual = makeVisual;
    this.max = max;
  }

  update(dt: number, px: number, pz: number, carSpeed: number, carHeading: number) {
    this.spawnTimer -= dt;
    if (this.list.length < this.max && this.spawnTimer <= 0) {
      this.spawnTimer = 0.15;
      this.spawn(px, pz, carHeading, Math.random() < 0.35 ? 'cyclist' : 'walker');
    }
    for (const p of [...this.list]) {
      // Far away (they are not drawn there), or gone in through a wall.
      if (!p.held && (Math.hypot(p.x - px, p.z - pz) > 190 || (p.home && !p.path.length))) {
        this.remove(p);
        continue;
      }
      if (p.emote) p.emote.t += dt;
      if (p.held) {
        if (p.face) p.heading = Math.atan2(p.face[1] - p.z, p.face[0] - p.x);
      } else if (p.down > 0) {
        p.down -= dt;
        if (p.crash) this.fly(p, dt);
      } else {
        if (p.hop) this.aside(p, dt);
        this.walk(p, dt);
        // Hit by the player's car?
        if (Math.abs(carSpeed) > 2.5 && Math.hypot(p.x - px, p.z - pz) < HIT_RANGE) this.hit(p, Math.abs(carSpeed), carHeading);
      }
      if (p.down <= 0) p.crash = null;
      const c = p.crash;
      // Lying down after landing; standing up again in the last half second.
      const fallen = c ? (c.landed ? Math.min(1, p.down * 2) : 0) : 0;
      p.visual.sync(p.x, p.z, c ? p.fallDir : p.heading, p.phase, fallen,
        c ? { y: c.y, spin: c.landed ? 0 : c.spin, bike: c.bike && { x: c.bike.x, y: c.bike.y, z: c.bike.z, spin: c.bike.spin, heading: c.bike.heading, rest: !!c.bike.rest } } : null, this.size(p), p.emote ?? (p.held ? STILL : null), p.gait);
    }
  }

  /** A horn or a bell: whoever walks close by, in front of you, jumps and hops aside. */
  startle(x: number, z: number, heading: number, r = 20) {
    const fx = Math.cos(heading), fz = Math.sin(heading);
    let n = 0;
    for (const p of this.list) {
      const dx = p.x - x, dz = p.z - z, ahead = dx * fx + dz * fz, side = -dx * fz + dz * fx;
      if (p.kind !== 'walker' || p.held || p.down > 0 || p.hop || Math.hypot(dx, dz) > r || ahead < -4 || Math.abs(side) > 7) continue;
      const away = side < 0 ? -1 : 1;
      p.hop = { t: 0, k: 0, dx: -fz * away, dz: fx * away };
      p.emote = { name: 'yes', t: 0 };
      n++;
    }
    return n;
  }

  private aside(p: Person, dt: number) {
    const h = p.hop!;
    h.t += dt;
    if (h.t > 0.6 && p.emote?.name === 'yes') p.emote = null;
    h.k = 1.8 * Math.max(0, Math.min(1, h.t * 5, (2.2 - h.t) * 1.5)); // quickly aside, slowly back
    if (h.t > 2.2) p.hop = undefined;
  }

  private hit(p: Person, speed: number, carHeading: number) {
    const s = Math.min(speed, 30);
    const side = (Math.random() - 0.5) * 0.6;
    const dir = carHeading + side;
    const h = s * 0.75, vy = Math.min(11, 2 + s * 0.45);
    p.fallDir = dir;
    p.crash = {
      vx: Math.cos(dir) * h, vz: Math.sin(dir) * h, vy, y: 0, spin: 0, spinV: 5 + s * 0.6, landed: false,
    };
    if (p.kind === 'cyclist') {
      const bd = carHeading - side * 1.5;
      p.crash.bike = {
        x: p.x, y: 0, z: p.z, vx: Math.cos(bd) * h * 0.8, vz: Math.sin(bd) * h * 0.8, vy: vy * 0.7,
        spin: 0, spinV: (Math.random() < 0.5 ? -1 : 1) * (4 + s * 0.4), heading: p.heading,
      };
    }
    p.down = 3.2;
    if (p.home) p.path = []; // knocked off the way to the door: look again from where they land
    p.home = p.leaving = false;
    this.onHit(Math.min(1, s / 15), p.x, p.z);
  }

  /** Flying, bouncing and sliding after a hit. Lying time only starts counting once landed. */
  private fly(p: Person, dt: number) {
    const c = p.crash!;
    if (!c.landed) {
      p.down = Math.max(p.down, 2.6);
      c.vy -= G * dt;
      c.y += c.vy * dt;
      c.spin += c.spinV * dt;
      if (c.y <= 0) {
        c.y = 0;
        if (c.vy < -4) {
          c.vy = -c.vy * 0.35; // bounce
          c.vx *= 0.5;
          c.vz *= 0.5;
          c.spinV *= 0.5;
        } else {
          c.landed = true;
          c.vy = 0;
        }
      }
    } else {
      // Sliding to a stop on the ground.
      const k = Math.max(0, 1 - dt * 6);
      c.vx *= k;
      c.vz *= k;
    }
    p.x += c.vx * dt;
    p.z += c.vz * dt;
    p.lx = p.x;
    p.lz = p.z;
    const b = c.bike;
    if (b) {
      if (!b.rest) b.vy -= G * dt;
      b.y += b.vy * dt;
      b.spin += b.spinV * dt;
      if (b.y <= 0 && !b.rest) {
        b.y = 0;
        if (b.vy < -3) {
          b.vy = -b.vy * 0.3;
          b.spinV *= 0.4;
          b.vx *= 0.5;
          b.vz *= 0.5;
        } else {
          // Comes to rest, lying on its side, sliding a little.
          b.vy = 0;
          b.vx *= Math.max(0, 1 - dt * 5);
          b.vz *= Math.max(0, 1 - dt * 5);
          b.rest = true;
        }
      }
      b.x += b.vx * dt;
      b.z += b.vz * dt;
    }
  }

  /** Stops someone for a chat or a game. Someone on the ground gets straight up. */
  hold(p: Person, face?: Pt) {
    Object.assign(p, { held: true, face, down: 0, crash: null, leaving: false });
    if (p.home) (p.path = []), (p.home = false);
  }

  /** Carry on as before. */
  release(p: Person) {
    Object.assign(p, { held: false, face: undefined, emote: null, hop: undefined, speed: p.speed || (p.kind === 'cyclist' ? RIDE : STROLL) });
  }

  /** The nearest person standing or walking within r metres. */
  nearest(x: number, z: number, r: number, kind?: PersonKind): Person | null {
    let best: Person | null = null;
    for (const p of this.list) {
      const d = Math.hypot(p.x - x, p.z - z);
      if (d < r && p.down <= 0 && (!kind || p.kind === kind)) (best = p), (r = d);
    }
    return best;
  }

  /** Takes someone away at once (a cyclist who hands over their bike is replaced by a walker). */
  drop(p: Person) {
    if (this.list.includes(p)) this.remove(p);
  }

  /** Testing aid: put someone at a spot, standing still. */
  placeAt(kind: PersonKind, x: number, z: number, heading: number): Person {
    const p: Person = { kind, x, z, heading, path: [], from: [x, z], lx: x, lz: z, speed: 0, phase: 1, side: 0, down: 0, fallDir: 0, crash: null, visual: this.makeVisual(kind) };
    this.list.push(p);
    return p;
  }

  clear() {
    for (const p of [...this.list]) this.remove(p);
  }

  private remove(p: Person) {
    p.visual.dispose();
    this.list.splice(this.list.indexOf(p), 1);
  }

  /** Small right at the wall they step out of or into, so they don't just blink on or off. */
  private size(p: Person) {
    const wall = p.leaving ? p.from : p.home ? p.path[0] : null;
    return wall ? Math.min(1, 0.15 + Math.hypot(p.lx - wall[0], p.lz - wall[1])) : 1;
  }

  private spawn(px: number, pz: number, heading0: number, kind: PersonKind) {
    const bike = kind === 'cyclist';
    const g = bike ? this.bikeGraph : this.walkGraph;
    if (!g.pts.length) return;
    // Walkers step out of a building; otherwise (and cyclists always) start out of sight.
    let n = -1, door: Pt | null = null;
    for (let tries = 0; tries < 8 && n < 0; tries++) {
      const i = g.randomNodeNear(px, pz, 15, 140, bike);
      if (i < 0) continue;
      const [x, z] = g.pts[i];
      door = bike ? null : this.door(x, z);
      // (3 m to spare: they start walking while the car drives on.)
      if (door || unseen(x + Math.cos(heading0) * 3, z + Math.sin(heading0) * 3, px, pz, heading0)) n = i;
    }
    if (n < 0) return;
    const goal = g.randomNodeNear(g.pts[n][0], g.pts[n][1], bike ? 80 : 30, bike ? 300 : 120, bike); // walkers: short trips
    let path = g.route(n, goal);
    if (path.length < 2) return;
    if (door) path = [door, ...path];
    const [x, z] = path[0];
    const heading = Math.atan2(path[1][1] - z, path[1][0] - x);
    const dice = Math.random(), gait: Gait = bike || dice > JOGGERS + SKIPPERS ? 'walk' : dice < JOGGERS ? 'jog' : 'skip';
    this.list.push({
      gait, kind, x, z, heading, path: path.slice(1), from: path[0], lx: x, lz: z,
      speed: (bike ? RIDE : gait === 'jog' ? JOG : gait === 'skip' ? STROLL * 1.35 : STROLL) * (0.85 + Math.random() * 0.3),
      phase: Math.random() * 10, side: bike ? 0.7 : 0.4 + Math.random() * 0.5,
      down: 0, fallDir: 0, crash: null, visual: this.makeVisual(kind), leaving: !!door, quest: kind === 'walker' && Math.random() < 0.18,
    });
  }

  private walk(p: Person, dt: number) {
    if (!p.path.length) {
      // Arrived: walkers go into a building if there is one close by.
      const door = p.kind === 'walker' ? this.door(p.lx, p.lz) : null;
      if (door) {
        p.from = [p.lx, p.lz];
        p.path = [door];
        p.home = true;
        return;
      }
      // No wall here: pick a new destination from here.
      const g = p.kind === 'cyclist' ? this.bikeGraph : this.walkGraph;
      const n = g.nearest(p.lx, p.lz);
      if (n < 0) return;
      const path = g.route(n, g.randomNodeNear(p.lx, p.lz, p.kind === 'cyclist' ? 80 : 30, p.kind === 'cyclist' ? 300 : 120, p.kind === 'cyclist'));
      if (path.length < 2) return;
      p.from = [p.lx, p.lz];
      p.path = path.slice(1);
    }
    // Move along the path line itself (no steering, so nobody can orbit a waypoint).
    let step = p.speed * dt;
    while (step > 0 && p.path.length) {
      const [tx, tz] = p.path[0];
      const d = Math.hypot(tx - p.lx, tz - p.lz);
      if (d <= step) {
        step -= d;
        p.lx = tx;
        p.lz = tz;
        p.from = p.path.shift()!;
        p.leaving = false;
      } else {
        p.lx += ((tx - p.lx) / d) * step;
        p.lz += ((tz - p.lz) / d) * step;
        step = 0;
      }
    }
    // Keep right of the line, and ease the shown position/heading so corners look smooth.
    const to = p.path[0] ?? [p.lx + Math.cos(p.heading), p.lz + Math.sin(p.heading)];
    const sx = to[0] - p.from[0], sz = to[1] - p.from[1], sl = Math.hypot(sx, sz) || 1;
    const side = p.leaving || p.home ? 0 : p.side; // straight to or from the wall
    const hop = p.hop, wx = p.lx - (sz / sl) * side + (hop ? hop.dx * hop.k : 0), wz = p.lz + (sx / sl) * side + (hop ? hop.dz * hop.k : 0);
    const k = Math.min(1, dt * 5);
    const mx = (wx - p.x) * k, mz = (wz - p.z) * k;
    p.x += mx;
    p.z += mz;
    const want = Math.atan2(sz, sx);
    let diff = want - p.heading;
    while (diff > Math.PI) diff -= 2 * Math.PI;
    while (diff < -Math.PI) diff += 2 * Math.PI;
    p.heading += diff * Math.min(1, dt * 6);
    p.phase += p.speed * dt * (p.kind === 'cyclist' ? 1.2 : p.gait === 'jog' ? 3.6 : 5);
  }
}
