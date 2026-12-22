// Three race tracks high above the city, unlocked by the egg hunt. Built from simple pieces with
// the same track and loop geometry as the Hot Wheels tracks on the ground.
import type { Track, Loop } from './mapData';
import type { Car } from './car';
import type { Progress } from './progress';
import { loopAt, loopExit, loopSections, type V3 } from './loops';

/** What it takes to open each track: eggs found and different animals. Change these here. */
export const SKY_UNLOCKS = [{ eggs: 6, animals: 3 }, { eggs: 14, animals: 6 }, { eggs: 24, animals: 10 }];
/** Gold, silver and bronze times (s) per track. */
export const SKY_MEDALS: [number, number, number][] = [[48, 58, 80], [45, 55, 75], [72, 85, 120]];
export const FINISH_COINS = 30;
/** Fastest anyone goes up there (m/s): faster cars would sail off the bends and past the landings. */
export const SKY_MAX_SPEED = 30;
const SKY_PULL = 3.3; // N per kg per driven wheel: what the compact has
export const MEDAL_COINS = 20;
/** Roughly where the glowing start spot stands on the ground (moved onto the nearest street). */
export const SKY_SPOTS: [number, number][] = [[-60, 60], [140, -140], [-220, 220]];

export const skyUnlocked = (p: Progress, i: number) => p.eggsFound.length >= SKY_UNLOCKS[i].eggs && Object.keys(p.animals).length >= SKY_UNLOCKS[i].animals;
/** 3 = gold, 2 = silver, 1 = bronze, 0 = none (time 0 = never finished). */
export const medal = (i: number, time: number) => (!time ? 0 : SKY_MEDALS[i].filter((m) => time <= m).length);

/** Saves a finished race; returns the coins won: once for finishing, and for each new medal. */
export function finishRace(p: Progress, i: number, time: number) {
  const old = p.skyBest[i], coins = (old ? 0 : FINISH_COINS) + Math.max(0, medal(i, time) - medal(i, old)) * MEDAL_COINS;
  if (!old || time < old) p.skyBest[i] = Math.round(time * 10) / 10;
  p.coins += coins;
  return coins;
}

export interface Spot { x: number; y: number; z: number; dx: number; dz: number }
export interface SkyTrack {
  track: Track;
  line: V3[]; // the centre line, start to finish
  loops: [number, number][]; // index ranges of the loops in `line`
  checkpoints: (Spot & { i: number })[]; // the first one is the start
  boosts: (Spot & { speed: number })[];
}

/** Draws a track piece by piece, like a turtle. Angles are in degrees, + = to the right. */
function builder(id: string, x: number, y: number, z: number, degrees: number) {
  let dir = (degrees * Math.PI) / 180;
  const out: SkyTrack = { track: { id, name: id, parts: [], through: [], sky: true }, line: [[x, y, z]], loops: [], checkpoints: [], boosts: [] };
  let pts: V3[] = [[x, y, z]], bank: number[] = [0];
  const here = (): Spot => ({ x, y, z, dx: Math.cos(dir), dz: Math.sin(dir) });
  const flush = () => {
    if (pts.length > 1) out.track.parts.push({ kind: 'path', pts, bank });
    pts = [[x, y, z]];
    bank = [0];
  };
  const add = (roll = 0) => {
    pts.push([x, y, z]);
    bank.push(roll);
    out.line.push([x, y, z]);
  };
  const b = {
    /** Straight, rising (or falling) `dy` in a smooth S. */
    go(len: number, dy = 0) {
      const n = Math.ceil(len / 3), y0 = y;
      for (let i = 1; i <= n; i++) {
        x += (Math.cos(dir) * len) / n;
        z += (Math.sin(dir) * len) / n;
        y = y0 + (dy * (1 - Math.cos((Math.PI * i) / n))) / 2;
        add();
      }
      return b;
    },
    /** A hill (or dip) of height h that ends at the same height. */
    hill(len: number, h: number) {
      return b.go(len / 2, h).go(len / 2, -h);
    },
    /** A banked bend. */
    turn(angle: number, radius: number, dy = 0) {
      const a = (angle * Math.PI) / 180, len = Math.abs(a) * radius, n = Math.ceil(len / 3), y0 = y;
      for (let i = 1; i <= n; i++) {
        dir += a / n / 2;
        x += (Math.cos(dir) * len) / n;
        z += (Math.sin(dir) * len) / n;
        dir += a / n / 2;
        y = y0 + (dy * i) / n;
        const ease = Math.min(1, i / 6, (n - i) / 6);
        add(Math.sign(a) * 0.5 * ease);
      }
      return b;
    },
    loop(r: number, d = 7) {
      flush();
      const l: Loop = loopAt(x, z, y, dir, r, d);
      const from = out.line.length;
      for (const s of loopSections(l)) out.line.push(s.p);
      out.loops.push([from, out.line.length - 1]);
      out.track.parts.push({ kind: 'loop', loop: l });
      const e = loopExit(l);
      (x = e.x), (z = e.z);
      pts = [[x, y, z]];
      return b;
    },
    /** A little kicker, a hole in the track, and the track goes on `drop` m lower. */
    jump(len: number, drop: number) {
      b.go(10, 1);
      flush();
      const y1 = y - 1 - drop, n = Math.ceil(len / 3), y0 = y;
      for (let i = 1; i <= n; i++) {
        x += (Math.cos(dir) * len) / n;
        z += (Math.sin(dir) * len) / n;
        y = y0 + ((y1 - y0) * i) / n;
        out.line.push([x, y, z]);
      }
      pts = [[x, y, z]];
      return b;
    },
    /** A place you come back to after falling off. */
    check() {
      out.checkpoints.push({ ...here(), i: out.line.length - 1 });
      return b;
    },
    /** A boost strip: at least this fast from here. */
    boost(speed = 30) {
      out.boosts.push({ ...here(), speed });
      return b;
    },
    done() {
      flush();
      return out;
    },
  };
  return b;
}

const BUILD = [
  // 1: big hills and wide banked bends.
  () => builder('sky1', -250, 75, -220, 0)
    .go(12).check().go(28).boost(24).hill(130, 9).go(20).turn(90, 55).check().go(30).boost(28).hill(120, -7)
    .go(40).hill(140, 11).turn(90, 55).check().go(30).boost(28).hill(130, -9).go(30).hill(110, 8).turn(90, 55).check().go(40).hill(110, 7).go(60).done(),
  // 2: a loop, a jump over a gap and a spiral down.
  () => builder('sky2', -330, 112, -40, 0)
    .go(12).check().go(30).boost(30).go(25).loop(9).go(40).turn(90, 55).check().go(30).boost(30).go(20).jump(16, 3).go(80)
    .turn(90, 55).check().go(40).turn(450, 55, -26).check().go(30).hill(110, 6).go(60).done(),
  // 3: the wildest: three loops, two jumps, a spiral and a long drop to the finish.
  () => builder('sky3', -420, 165, 250, -90)
    .go(12).check().go(30).boost(30).go(25).loop(9).go(25).boost(30).go(20).loop(10).go(30).turn(90, 55)
    .check().go(30).boost(30).go(20).jump(18, 4).go(80).turn(90, 55).check().go(20).hill(120, 8).go(20).boost(30).go(25).loop(9)
    .go(30).turn(90, 55).check().go(30).boost(30).go(20).jump(20, 5).go(80).turn(360, 55, -22).check().go(30).turn(90, 55)
    .go(20).go(150, -50).go(90).done(),
];
const built: SkyTrack[] = [];
export const skyTrack = (i: number) => (built[i] ??= BUILD[i]());

/** One go at a track: how far you are, boosts, checkpoints, falling off and the finish. */
export class Race {
  i = 0; // nearest point of the line
  time = 0;
  checkpoint = 0;
  falls = 0;
  done = false;
  private off = 0;
  private still = 0;

  constructor(readonly sky: SkyTrack) {}

  /** Puts the car on the track at the current checkpoint. */
  toCheckpoint(car: Car) {
    const c = this.sky.checkpoints[this.checkpoint];
    car.limit = { speed: SKY_MAX_SPEED, pull: SKY_PULL };
    car.place(c.x, c.z, c.dx, c.dz, c.y);
    this.i = c.i;
    this.off = this.still = 0;
  }

  get inLoop() {
    return this.sky.loops.some(([a, b]) => this.i >= a && this.i <= b);
  }

  /** Every physics step while racing. True when the car was put back on the track. */
  step(car: Car, dt: number): boolean {
    if (this.done) return false;
    this.time += dt;
    const p = car.body.translation(), line = this.sky.line;
    let best = Infinity;
    for (let k = Math.max(0, this.i - 8), end = Math.min(line.length - 1, this.i + 30); k <= end; k++) {
      const d = Math.hypot(line[k][0] - p.x, line[k][1] - p.y, line[k][2] - p.z);
      if (d < best) (best = d), (this.i = k);
    }
    const cps = this.sky.checkpoints;
    while (this.checkpoint + 1 < cps.length && this.i >= cps[this.checkpoint + 1].i && best < 8) this.checkpoint++;
    const w = car.body.linvel(), flat = Math.hypot(w.x, w.z);
    const top = SKY_MAX_SPEED + 3; // (downhill)
    if (flat > top) car.body.setLinvel({ x: (w.x * top) / flat, y: w.y, z: (w.z * top) / flat }, true);
    for (const b of this.sky.boosts) {
      if (Math.abs(p.y - b.y) > 2.5 || Math.hypot(p.x - b.x, p.z - b.z) > 4) continue;
      const v = car.body.linvel(), along = v.x * b.dx + v.z * b.dz;
      if (along < b.speed) car.body.setLinvel({ x: v.x + b.dx * (b.speed - along), y: v.y, z: v.z + b.dz * (b.speed - along) }, true);
    }
    if (this.i >= line.length - 3 && best < 8) {
      this.done = true;
      return false;
    }
    // Fallen off (far below or beside the track), or stuck or on its roof: back to the checkpoint.
    const q = car.body.rotation(), upY = 1 - 2 * (q.x * q.x + q.z * q.z);
    this.off = best > 14 || p.y < line[this.i][1] - 7 ? this.off + dt : 0;
    this.still = Math.abs(car.speed) < 1.5 || (upY < 0.2 && !this.inLoop) ? this.still + dt : 0;
    if (this.off > 0.3 || this.still > 2) {
      this.falls++;
      this.toCheckpoint(car);
      return true;
    }
    return false;
  }
}
