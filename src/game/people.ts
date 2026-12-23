// Pedestrians and cyclists on the real footpaths and cycle paths. They walk or ride routes
// around the player and disappear far away. Walkers come out of buildings and go in again;
// nobody appears or vanishes where the player can see it happen. A car that hits one sends them flying, cartoon
// style: they tumble through the air, bounce, lie dizzy for a moment and get back up (it is a
// kids' game), but it counts as an accident. A cyclist's bike flies off on its own.
import type { RoadGraph } from './roadGraph';
import type { Pt } from './mapData';
import { HURRY, JOG, JOGGERS, RIDE, SKIPPERS, STROLL } from './speeds';

export type PersonKind = 'walker' | 'cyclist';

export type Gait = 'walk' | 'jog' | 'skip';

/** A person (and their bike) flying through the air after being hit. */
export interface Flight {
  y: number; // height above the ground
  spin: number; // tumble angle (radians)
  bike?: { x: number; y: number; z: number; spin: number; heading: number; rest: boolean };
}

/** A reaction played by a person (or the player): t = seconds since it began. */
export interface Emote { name: 'wave' | 'five' | 'dance' | 'laugh' | 'yes' | 'throw' | 'duck' | 'eat' | 'idle'; t: number }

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
  hold?: number; // which hold() this is (0 = none): see release()
  held?: boolean; // talking, waiting or in a game: stands still and is never recycled
  face?: Pt; // what a held person looks at
  emote?: Emote | null;
  gait?: Gait;
  hop?: { t: number; k: number; dx: number; dz: number }; // jumping aside for a horn
  quest?: boolean; // has a small favour to ask (marked "!")
  running?: boolean; // hurrying to the player (a pie fight): never recycled, waits at the end of the way
  calm?: { speed: number; gait?: Gait }; // how they walked before they hurried
  spot?: Hangout; // hangs around here, at this place in the group
  slot?: Pt;
  beat?: number; // seconds until the next gesture
}

/** Where a small group always hangs around: at a cake stall, a shop, the station, a playground. */
export interface Hangout { x: number; z: number; mood: 'cake' | 'chat' | 'play'; slots: Pt[] }
const GESTURES: Record<Hangout['mood'], Emote['name'][]> = {
  cake: ['eat', 'eat', 'eat', 'wave', 'laugh', 'yes'],
  chat: ['laugh', 'wave', 'idle', 'idle'],
  play: ['yes', 'yes', 'dance', 'laugh', 'wave'],
};
const GROUP_IN = 115, GROUP_OUT = 130; // m: a group is there from here on (people are drawn up to 80 m)
const CUT = 30; // m: moved further than this at once = a new place, with people already about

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
  /** How many walkers there should be close to the player (within about 40 m). */
  want: number;
  hangouts: Hangout[] = [];
  /** Straight walk possible / nothing in the way to see it (see Doors). */
  open: (ax: number, az: number, bx: number, bz: number) => boolean = () => true;
  sees: (ax: number, az: number, bx: number, bz: number) => boolean = () => true;
  private was: Pt | null = null;
  private groupTimer = 0;
  private at = { x: 0, z: 0, heading: 0, speed: 0, foot: false };
  /** Called when the player hits someone (strength 0..1, where it happened). */
  onHit: (strength: number, x: number, z: number) => void = () => {};

  constructor(walkGraph: RoadGraph, bikeGraph: RoadGraph, makeVisual: (kind: PersonKind) => PersonVisual, max = 40, door: (x: number, z: number) => Pt | null = () => null) {
    this.door = door;
    this.walkGraph = walkGraph;
    this.bikeGraph = bikeGraph;
    this.makeVisual = makeVisual;
    this.max = max;
    this.want = Math.min(12, Math.ceil(max * 0.35));
  }

  /** foot: the player walks (fewer cyclists, everybody closer by). */
  update(dt: number, px: number, pz: number, carSpeed: number, carHeading: number, foot = false) {
    this.at = { x: px, z: pz, heading: carHeading, speed: Math.abs(carSpeed), foot };
    if (!this.was || Math.hypot(px - this.was[0], pz - this.was[1]) > CUT) this.fill();
    this.was = [px, pz];
    if ((this.groupTimer -= dt) <= 0) {
      this.groupTimer = 0.3;
      this.groups(false);
    }
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      this.spawnTimer = 0.12;
      this.steer();
    }
    const keep = foot ? 91 : 125;
    for (const p of [...this.list]) {
      // Far away (they are not drawn there), or gone in through a wall.
      if (!p.held && !p.running) {
        const d = Math.hypot(p.x - px, p.z - pz);
        const far = p.spot ? d > GROUP_OUT + 20 : d > (p.quest || p.kind === 'cyclist' ? 160 : keep) || (this.at.speed > 6 && d > 45 && !p.quest && unseen(p.x, p.z, px, pz, carHeading));
        if (far || (p.home && !p.path.length)) {
          this.remove(p);
          continue;
        }
      }
      if (p.emote) p.emote.t += dt;
      if (p.held) {
        if (p.face) p.heading = Math.atan2(p.face[1] - p.z, p.face[0] - p.x);
      } else if (p.down > 0) {
        p.down -= dt;
        if (p.crash) this.fly(p, dt);
      } else {
        if (p.hop) this.aside(p, dt);
        if (p.spot && !p.running && !p.path.length) this.hangAround(p, dt);
        else this.walk(p, dt);
        // Hit by the player's car?
        if (Math.abs(carSpeed) > 2.5 && Math.hypot(p.x - px, p.z - pz) < HIT_RANGE) this.hit(p, Math.abs(carSpeed), carHeading);
      }
      if (p.down <= 0) p.crash = null;
      const c = p.crash;
      // Lying down after landing; standing up again in the last half second.
      const fallen = c ? (c.landed ? Math.min(1, p.down * 2) : 0) : 0;
      p.visual.sync(p.x, p.z, c ? p.fallDir : p.heading, p.phase, fallen,
        c ? { y: c.y, spin: c.landed ? 0 : c.spin, bike: c.bike && { x: c.bike.x, y: c.bike.y, z: c.bike.z, spin: c.bike.spin, heading: c.bike.heading, rest: !!c.bike.rest } } : null, this.size(p), p.emote ?? (p.held || ((p.spot || p.running) && !p.path.length) ? STILL : null), p.gait);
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

  private holds = 0;
  /** Stops someone for a chat or a game. Someone on the ground gets straight up.
   *  Returns a number for release(), to let them go later. */
  hold(p: Person, face?: Pt): number {
    Object.assign(p, { held: true, hold: ++this.holds, face, down: 0, crash: null, leaving: false });
    if (p.home) (p.path = []), (p.home = false);
    return this.holds;
  }

  /** Carry on as before. hold: only if nobody else has stopped them since (for a release some time later). */
  release(p: Person, hold?: number) {
    if (hold !== undefined && (p.hold ?? 0) !== hold) return;
    Object.assign(p, { held: false, hold: 0, running: false, face: undefined, emote: null, hop: undefined, speed: p.speed || (p.kind === 'cyclist' ? RIDE : STROLL) });
    if (p.calm) (p.speed = p.calm.speed || STROLL), (p.gait = p.calm.gait), (p.calm = undefined), (p.path = []);
  }

  /** Hurry along the paths to somewhere (the player); stands and waits at the end. */
  run(p: Person, to: Pt) {
    const g = this.walkGraph;
    // From the end of the bit of path they are on, so never straight through a wall.
    const start: Pt = p.home ? p.from : p.path[0] ?? [p.lx, p.lz];
    if (p.home) p.path = [];
    const n = g.nearest(start[0], start[1]);
    if (n < 0) return;
    const goals = g.around(to[0], to[1], 0, 30).filter((i) => g.piece(i) === g.piece(n));
    const off = (i: number) => Math.hypot(g.pts[i][0] - to[0], g.pts[i][1] - to[1]);
    const way = goals.length ? g.route(n, goals.reduce((a, b) => (off(a) < off(b) ? a : b))) : [];
    p.calm ??= { speed: p.speed, gait: p.gait };
    Object.assign(p, { held: false, running: true, home: false, face: undefined, speed: HURRY, gait: 'jog' });
    if (!p.path.length) p.from = [p.lx, p.lz];
    p.path = way.length ? (p.leaving ? [start, ...way] : way) : p.path.slice(0, 1);
  }

  /** Someone comes out of a door close by, or from out of sight, and is on the way to the player. */
  summon(x: number, z: number, heading: number): Person | null {
    Object.assign(this.at, { x, z, heading, speed: 0, foot: true });
    const p = this.come(true);
    if (p) this.run(p, [x, z]);
    return p;
  }

  /** The first spot to walk near here. */
  placeNear(x: number, z: number): Pt | null {
    return this.walkGraph.pts[this.walkGraph.nearest(x, z)] ?? null;
  }

  /** A place where `n` people always hang around. fits: is there room to stand here? from: how close (m). */
  gather(x: number, z: number, n: number, mood: Hangout['mood'], fits: (x: number, z: number) => boolean = () => true, from = mood === 'chat' ? 1 : 2.3) {
    const slots: Pt[] = [];
    // Around it in widening rings, never closer than an arm's length to each other.
    for (let i = 0; i < 90 && slots.length < n; i++) {
      const r = from + i * 0.07, a = i * 2.4;
      const s: Pt = [x + Math.cos(a) * r, z + Math.sin(a) * r];
      if (slots.every((o) => Math.hypot(o[0] - s[0], o[1] - s[1]) > 1.1) && this.open(x, z, s[0], s[1]) && fits(s[0], s[1])) slots.push(s);
    }
    const h: Hangout = { x, z, mood, slots };
    this.hangouts.push(h);
    return h;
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

  /** After a start or a jump to another place: people are already about, as if they always were. */
  fill() {
    const { x, z, foot } = this.at, g = this.walkGraph;
    if (!this.max) return;
    for (const p of [...this.list]) if (!p.held && !p.running && p.down <= 0 && Math.hypot(p.x - x, p.z - z) > 80) this.remove(p);
    this.groups(true);
    const put = (min: number, max: number, n: number) => {
      const nodes = g.around(x, z, min, max);
      n -= this.list.filter((p) => p.kind === 'walker' && Math.hypot(p.x - x, p.z - z) < max && Math.hypot(p.x - x, p.z - z) >= min).length;
      for (let tries = 0; tries < 60 && n > 0 && nodes.length; tries++) {
        const i = nodes[Math.floor(Math.random() * nodes.length)], [a, b] = g.pts[i];
        if (this.list.some((p) => Math.hypot(p.x - a, p.z - b) < 2.5)) continue;
        if (this.setOff('walker', i, null)) n--;
      }
    };
    put(5, 38, this.want);
    put(38, foot ? 85 : 110, Math.round(this.max * 0.8) - this.want);
  }

  /** One step towards lively streets: somebody comes where there are too few people. */
  private steer() {
    const { x, z, heading, speed, foot } = this.at;
    const free = this.list.filter((p) => !p.spot && !p.running), bikes = free.filter((p) => p.kind === 'cyclist').length;
    // Driving: look at the street ahead, where you will be in a few seconds.
    const ahead = foot ? 0 : Math.min(60, speed * 3), cx = x + Math.cos(heading) * ahead, cz = z + Math.sin(heading) * ahead;
    const near = this.nearBy(cx, cz), biking = bikes < Math.round(this.max * (foot ? 0.1 : 0.2));
    if (biking && Math.random() < 0.3 && free.length < this.max + this.want && this.cyclist()) return;
    if (near < this.want) {
      if (free.length < this.max + this.want && this.come(foot)) {
        // Room for them: the farthest one nobody can see goes.
        const out = free.length < this.max ? [] : free.filter((p) => !p.held && !p.quest && p.kind === 'walker' && p.down <= 0 && Math.hypot(p.x - x, p.z - z) > 45 && unseen(p.x, p.z, x, z, heading));
        if (out.length) this.remove(out.reduce((a, b) => (Math.hypot(a.x - x, a.z - z) > Math.hypot(b.x - x, b.z - z) ? a : b)));
        return;
      }
    }
    if (free.length >= this.max) return;
    if (biking) this.cyclist();
    else this.walker(cx, cz, 45, foot ? 88 : 115);
  }

  /** Passers-by (not the groups) within 40 m. */
  private nearBy(x: number, z: number) {
    let n = 0;
    for (const p of this.list) if (p.kind === 'walker' && !p.spot && !p.running && Math.hypot(p.x - x, p.z - z) < 40) n++;
    return n;
  }

  private hidden(a: number, b: number) {
    const { x, z, heading } = this.at;
    // (3 m to spare: they start walking while the car drives on.)
    return unseen(a + Math.cos(heading) * 3, b + Math.sin(heading) * 3, x, z, heading);
  }

  /** A walker from a door close to the player; `corner`: or from behind a building. */
  private come(corner: boolean): Person | null {
    const { x, z, heading, foot, speed } = this.at, ahead = foot ? 0 : Math.min(60, speed * 3);
    const p = this.walker(x + Math.cos(heading) * ahead, z + Math.sin(heading) * ahead, foot ? 8 : 12, 38);
    if (p || !corner) return p;
    const nodes = this.walkGraph.around(x, z, 14, 60), bx = x - Math.cos(heading) * 7, bz = z - Math.sin(heading) * 7;
    for (let tries = 0; tries < 10 && nodes.length; tries++) {
      const i = nodes[Math.floor(Math.random() * nodes.length)], [a, b] = this.walkGraph.pts[i];
      if (this.hidden(a, b) || (!this.sees(x, z, a, b) && !this.sees(bx, bz, a, b))) return this.setOff('walker', i, null);
    }
    return null;
  }

  /** Someone steps out of a building between min and max metres from here, or starts out of sight. */
  private walker(x: number, z: number, min: number, max: number): Person | null {
    const g = this.walkGraph, nodes = g.around(x, z, min, max);
    for (let tries = 0; tries < 8 && nodes.length; tries++) {
      const i = nodes[Math.floor(Math.random() * nodes.length)], [a, b] = g.pts[i];
      const door = this.door(a, b);
      if (door ? Math.hypot(door[0] - this.at.x, door[1] - this.at.z) > 5 : this.hidden(a, b)) return this.setOff('walker', i, door);
    }
    return null;
  }

  private cyclist() {
    const { x, z } = this.at, g = this.bikeGraph;
    for (let tries = 0; tries < 8 && g.pts.length; tries++) {
      const i = g.randomNodeNear(x, z, 30, 125, true);
      if (i >= 0 && this.hidden(...g.pts[i])) return this.setOff('cyclist', i, null);
    }
    return null;
  }

  /** Where to next. Walkers near a player on foot stay in the neighbourhood; others make a short trip. */
  private trip(n: number, bike: boolean): Pt[] {
    const g = bike ? this.bikeGraph : this.walkGraph, [x, z] = g.pts[n], { at } = this;
    if (bike) {
      // Often a ride that leads past the player.
      const by = Math.random() < 0.5 ? g.around(at.x, at.z, 0, 60).filter((i) => g.preferred[i] && g.piece(i) === g.piece(n) && Math.hypot(g.pts[i][0] - x, g.pts[i][1] - z) > 60) : [];
      return g.route(n, by.length ? by[Math.floor(Math.random() * by.length)] : g.randomNodeNear(x, z, 80, 300, true));
    }
    const ahead = at.foot ? 0 : Math.min(60, at.speed * 3), cx = at.x + Math.cos(at.heading) * ahead, cz = at.z + Math.sin(at.heading) * ahead;
    const past = Math.hypot(x - cx, z - cz) < 100 && Math.random() < 0.8 && this.nearBy(cx, cz) < this.want;
    const goals = (past ? g.around(cx, cz, 4, 32) : g.around(x, z, 30, 120)).filter((i) => i !== n && g.piece(i) === g.piece(n) && Math.hypot(g.pts[i][0] - x, g.pts[i][1] - z) > 10);
    const any = goals.length ? goals : g.around(x, z, 5, 120).filter((i) => i !== n && g.piece(i) === g.piece(n));
    return any.length ? g.route(n, any[Math.floor(Math.random() * any.length)]) : [];
  }

  private setOff(kind: PersonKind, n: number, door: Pt | null): Person | null {
    const bike = kind === 'cyclist';
    let path = this.trip(n, bike);
    if (path.length < 2) return null;
    if (door) path = [door, ...path];
    const [x, z] = path[0];
    const heading = Math.atan2(path[1][1] - z, path[1][0] - x);
    const dice = Math.random(), gait: Gait = bike || dice > JOGGERS + SKIPPERS ? 'walk' : dice < JOGGERS ? 'jog' : 'skip';
    const p: Person = {
      gait, kind, x, z, heading, path: path.slice(1), from: path[0], lx: x, lz: z,
      speed: (bike ? RIDE : gait === 'jog' ? JOG : gait === 'skip' ? STROLL * 1.35 : STROLL) * (0.85 + Math.random() * 0.3),
      phase: Math.random() * 10, side: bike ? 0.7 : 0.25 + Math.random() * 0.4,
      down: 0, fallDir: 0, crash: null, visual: this.makeVisual(kind), leaving: !!door,
      // Always a few with something to ask.
      quest: !bike && (Math.random() < 0.16 || this.list.filter((o) => o.quest).length < 2),
    };
    this.list.push(p);
    return p;
  }

  /** Groups near the player are complete; far ones are gone. now: right away, wherever you look. */
  private groups(now: boolean) {
    const { x, z } = this.at;
    for (const h of this.hangouts) {
      const d = Math.hypot(h.x - x, h.z - z), here = this.list.filter((p) => p.spot === h);
      if (d > GROUP_OUT) for (const p of here) !p.held && !p.running && this.remove(p);
      if (d > GROUP_IN) continue;
      for (const slot of h.slots) {
        if (here.some((p) => p.slot === slot)) continue;
        if (now || Math.hypot(slot[0] - x, slot[1] - z) > 90) {
          const p = this.placeAt('walker', slot[0], slot[1], Math.atan2(h.z - slot[1], h.x - slot[0]));
          Object.assign(p, { spot: h, slot, speed: STROLL, beat: Math.random() * 4 });
        } else {
          // Somebody left (or was hit): the next one to walk up joins.
          const p = this.list.filter((o) => o.kind === 'walker' && !o.spot && !o.held && !o.running && !o.quest && !o.home && !o.leaving && o.down <= 0 && Math.hypot(o.x - h.x, o.z - h.z) < 45)
            .sort((a, b) => Math.hypot(a.x - h.x, a.z - h.z) - Math.hypot(b.x - h.x, b.z - h.z))[0];
          if (p && this.back(p, h, slot)) Object.assign(p, { spot: h, slot, beat: 0 });
          break; // one at a time
        }
      }
    }
  }

  /** The way to a place in a group; false = cannot get there. */
  private back(p: Person, h: Hangout, slot: Pt) {
    if (Math.hypot(p.lx - slot[0], p.lz - slot[1]) < 9 && this.open(p.lx, p.lz, slot[0], slot[1])) {
      p.from = [p.lx, p.lz];
      p.path = [slot];
      return true;
    }
    const g = this.walkGraph, start = p.path[0] ?? [p.lx, p.lz], n = g.nearest(start[0], start[1]);
    const m = g.around(h.x, h.z, 0, 15).filter((i) => n >= 0 && g.piece(i) === g.piece(n) && this.open(g.pts[i][0], g.pts[i][1], slot[0], slot[1]))[0];
    if (m === undefined) return false;
    p.from = [p.lx, p.lz];
    p.path = [...g.route(n, m), slot];
    return true;
  }

  /** Standing with the group: looks at the others, waves, laughs, eats cake, plays. */
  private hangAround(p: Person, dt: number) {
    const h = p.spot!, slot = p.slot!;
    if (Math.hypot(p.lx - slot[0], p.lz - slot[1]) > 0.3) {
      // Knocked over or away in a pie fight: back to the group, or on with the day.
      if (!this.back(p, h, slot)) (p.spot = undefined), (p.slot = undefined);
      return;
    }
    const k = Math.min(1, dt * 5), hop = p.hop;
    p.x += (slot[0] + (hop ? hop.dx * hop.k : 0) - p.x) * k;
    p.z += (slot[1] + (hop ? hop.dz * hop.k : 0) - p.z) * k;
    const diff = Math.atan2(h.z - p.z, h.x - p.x) - p.heading;
    p.heading += Math.atan2(Math.sin(diff), Math.cos(diff)) * Math.min(1, dt * 4);
    if (hop) return;
    if (p.emote && p.emote.t > 2.4) p.emote = null;
    if ((p.beat = (p.beat ?? 0) - dt) > 0) return;
    p.beat = 2.6 + Math.random() * 4;
    const all = GESTURES[h.mood];
    p.emote = { name: all[Math.floor(Math.random() * all.length)], t: 0 };
  }

  private walk(p: Person, dt: number) {
    if (!p.path.length) {
      if (p.running) return; // waits for the player
      // Arrived: walkers go into a building if there is one close by, unless the street would get too quiet.
      const { at } = this, bike = p.kind === 'cyclist';
      const quiet = !bike && at.foot && Math.hypot(p.x - at.x, p.z - at.z) < 60
        && (p.quest || (Math.random() < 0.85 && this.nearBy(at.x, at.z) <= this.want));
      const door = bike || quiet ? null : this.door(p.lx, p.lz);
      if (door) {
        p.from = [p.lx, p.lz];
        p.path = [door];
        p.home = true;
        return;
      }
      // Pick a new destination from here.
      const n = (bike ? this.bikeGraph : this.walkGraph).nearest(p.lx, p.lz);
      if (n < 0) return;
      const path = this.trip(n, bike);
      if (path.length < 2) return;
      p.from = [p.lx, p.lz];
      p.path = Math.hypot(path[0][0] - p.lx, path[0][1] - p.lz) < 0.5 ? path.slice(1) : path;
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
