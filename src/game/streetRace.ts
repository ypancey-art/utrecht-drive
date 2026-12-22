// Street races: four routes over real streets against three computer drivers. They follow the
// route exactly (no physics of their own), slow for bends, and make room for the player.
import type { Pt } from './mapData';
import type { RoadGraph } from './roadGraph';

export interface RaceRoute { id: string; icon: string; via: Pt[]; speeds: number[]; coins: number }

/** Easiest first. speeds: top speed (m/s) of the three opponents. */
export const ROUTES: RaceRoute[] = [
  { id: 'tiber', icon: '🏁', coins: 40, speeds: [12, 13, 14], via: [[200, 50], [230, -100], [180, -300], [330, -330], [480, -300], [520, -150]] },
  { id: 'north', icon: '🏁', coins: 50, speeds: [14, 15.5, 17], via: [[100, -720], [230, -690], [365, -644], [506, -607], [750, -620], [750, -550], [720, -350]] },
  { id: 'park', icon: '🏁', coins: 60, speeds: [15, 17, 19], via: [[-100, 520], [100, 600], [300, 600], [450, 570], [550, 450], [650, 300], [600, 150], [450, 120], [300, 250], [200, 200]] },
  { id: 'west', icon: '🏁', coins: 70, speeds: [17, 19, 21], via: [[-600, 200], [-620, 0], [-700, -200], [-650, -400], [-650, -600], [-500, -650], [-350, -450]] },
];

const STEP = 2; // m between the points of a route

export interface Path { pts: Pt[]; limit: number[]; length: number }

export function buildRoute(graph: RoadGraph, route: RaceRoute): Path {
  const raw: Pt[] = [];
  for (let i = 0; i < route.via.length - 1; i++) {
    const [a, b] = [route.via[i], route.via[i + 1]];
    const leg = graph.route(graph.nearest(a[0], a[1]), graph.nearest(b[0], b[1]));
    raw.push(...(raw.length ? leg.slice(1) : leg));
  }
  // Cut out detours into a side street and back again.
  for (let i = 0; i < raw.length; i++)
    for (let j = Math.min(raw.length - 1, i + 30); j > i; j--)
      if (raw[j] === raw[i]) {
        raw.splice(i + 1, j - i);
        break;
      }
  const even: Pt[] = [raw[0]];
  for (let i = 1; i < raw.length; i++) {
    const [ax, az] = raw[i - 1], [bx, bz] = raw[i];
    const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / STEP));
    for (let s = 1; s <= n; s++) even.push([ax + ((bx - ax) * s) / n, az + ((bz - az) * s) / n]);
  }
  // Round off the corners a little.
  const pts = even.map((p, i): Pt => {
    const k = Math.min(2, i, even.length - 1 - i);
    let x = 0, z = 0;
    for (let j = i - k; j <= i + k; j++) (x += even[j][0]), (z += even[j][1]);
    return k ? [x / (2 * k + 1), z / (2 * k + 1)] : p;
  });
  const heading = (i: number) => {
    const j = Math.max(0, Math.min(pts.length - 2, i));
    const a = pts[j], b = pts[j + 1];
    return Math.atan2(b[1] - a[1], b[0] - a[0]);
  };
  // Speed limit for bends, then early enough braking before them.
  const limit: number[] = pts.map((_, i) => {
    const d = heading(i + 4) - heading(i - 4);
    const turn = Math.abs(Math.atan2(Math.sin(d), Math.cos(d)));
    return turn > 1 ? 8 : turn > 0.5 ? 12 : 99;
  });
  for (let i = limit.length - 2; i >= 0; i--) limit[i] = Math.min(limit[i], Math.hypot(limit[i + 1], Math.sqrt(2 * 6 * STEP)));
  return { pts, limit, length: pointsLength(pts) };
}

const pointsLength = (pts: Pt[]) => pts.reduce((sum, p, i) => sum + (i ? Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0), 0);

/** The point `s` metres along the route and `side` metres to the right of it. */
export function along(path: Path, s: number, side = 0): { x: number; z: number; dx: number; dz: number } {
  const step = path.length / (path.pts.length - 1);
  const f = Math.max(0, Math.min(path.pts.length - 1.001, s / step));
  const i = Math.floor(f), k = f - i;
  const [ax, az] = path.pts[i], [bx, bz] = path.pts[i + 1];
  const len = Math.hypot(bx - ax, bz - az) || 1;
  const dx = (bx - ax) / len, dz = (bz - az) / len;
  return { x: ax + (bx - ax) * k - dz * side, z: az + (bz - az) * k + dx * side, dx, dz };
}

export interface Racer { s: number; speed: number; side: number; lane: number; top: number; place: number; x: number; z: number; dx: number; dz: number }

export class StreetRace {
  racers: Racer[];
  /** How far along the route the player is (only counts forwards, and only on the route). */
  s = 0;
  time = 0;
  /** The player's finishing place, 0 while racing. */
  place = 0;
  private finished = 0;

  constructor(readonly index: number, readonly path: Path) {
    const route = ROUTES[index];
    // Grid: two ahead of you, one beside.
    this.racers = route.speeds.map((top, i) => {
      const s = [14, 8, 1][i], lane = [-1.3, 1.3, -1.6][i];
      return { s, speed: 0, side: lane, lane, top, place: 0, ...along(path, s, lane) };
    });
  }

  /** Where the player starts. */
  get start() {
    return along(this.path, 1, 1.4);
  }

  /** 1 = in front. */
  get position() {
    return this.place || 1 + this.racers.filter((r) => r.place || r.s > this.s).length;
  }

  /** Moves the player's progress on: the nearest point of the route just ahead of where they were. */
  private track(x: number, z: number) {
    const step = this.path.length / (this.path.pts.length - 1);
    const from = Math.floor(this.s / step);
    let best = -1, bd = 18 * 18;
    for (let i = Math.max(0, from - 5); i < Math.min(this.path.pts.length, from + 30); i++) {
      const d = (this.path.pts[i][0] - x) ** 2 + (this.path.pts[i][1] - z) ** 2;
      if (d < bd) (bd = d), (best = i);
    }
    if (best >= 0) this.s = Math.max(this.s, best * step);
  }

  /** True on the step the player crosses the finish. */
  step(dt: number, x: number, z: number): boolean {
    this.time += dt;
    const before = this.s;
    this.track(x, z);
    const playerSpeed = Math.min(60, (this.s - before) / dt);
    for (const r of this.racers) {
      const step = this.path.length / (this.path.pts.length - 1);
      let want = Math.min(r.top, this.path.limit[Math.min(this.path.limit.length - 1, Math.round(r.s / step))]);
      // A little kindness: far in front they dawdle, far behind they hurry a bit.
      if (r.s - this.s > 35) want *= 0.75;
      else if (this.s - r.s > 80) want *= 1.08;
      // Is the player in the way, just in front?
      const here = along(this.path, r.s);
      const ahead = (x - r.x) * here.dx + (z - r.z) * here.dz;
      const across = (x - here.x) * -here.dz + (z - here.z) * here.dx; // player, right of the route
      let side = r.lane;
      if (ahead > 0 && ahead < 14 && Math.abs(across - r.side) < 3) {
        side = across > 0 ? -2.2 : 2.2; // go round the other side
        want = Math.min(want, Math.max(ahead < 6 ? 0 : 4, playerSpeed - 1));
        if (Math.abs(across - r.side) > 2.4) want = Math.max(want, 4);
      }
      r.speed += Math.max(-12 * dt, Math.min(5 * dt, want - r.speed));
      r.side += Math.max(-2.5 * dt, Math.min(2.5 * dt, side - r.side));
      r.s = Math.min(this.path.length, r.s + r.speed * dt);
      Object.assign(r, along(this.path, r.s, r.side));
      if (!r.place && r.s >= this.path.length - 8) r.place = ++this.finished;
      if (r.place) r.speed = Math.max(0, r.speed - 6 * dt);
    }
    if (!this.place && this.s >= this.path.length - 10) {
      this.place = ++this.finished;
      return true;
    }
    return false;
  }
}

/** Coins for a finishing place; the last place gets nothing. */
export const raceCoins = (index: number, place: number) => (place === 1 ? ROUTES[index].coins : place === 2 ? 20 : place === 3 ? 10 : 0);

/** Records the result: coins and the best place so far. */
export function finishStreetRace(progress: { coins: number; raceBest: number[] }, index: number, place: number) {
  const coins = raceCoins(index, place);
  progress.coins += coins;
  if (!progress.raceBest[index] || place < progress.raceBest[index]) progress.raceBest[index] = place;
  return coins;
}
