// Little things that happen in the city every few minutes. Easy to ignore: they just go away.
import { nearestRoad, type MapData, type Pt } from './mapData';
import type { RoadGraph } from './roadGraph';

export type EventKind = 'icecream' | 'ducks' | 'dog' | 'party';
export const EVENT_KINDS: EventKind[] = ['icecream', 'ducks', 'dog', 'party'];
export const EVENT_COINS: Record<EventKind, number> = { icecream: 20, ducks: 15, dog: 25, party: 15 };
export const DUCKS = 5;
const VAN_SPEED = 9;

export interface CityEvent {
  kind: EventKind;
  /** Where to go (the van, the ducks, the dog, its home, the party). */
  x: number;
  z: number;
  dx: number;
  dz: number;
  left: number; // seconds before it gives up
  /** ducks: how far across the road (0..1); dog: 1 once it is with you. */
  step: number;
  path: Pt[];
  scared: boolean;
}

export type EventResult = 'new' | 'next' | 'done' | 'gone' | null;

export class CityEvents {
  current: CityEvent | null = null;
  private wait: number;
  private last = -1;

  constructor(private map: MapData, private graph: RoadGraph, private rnd: () => number = Math.random) {
    this.wait = 90 + rnd() * 60;
  }

  private node(x: number, z: number, min: number, max: number): number {
    const g = this.graph;
    let best = g.nearest(x, z);
    for (let i = 0; i < 400; i++) {
      const n = Math.floor(this.rnd() * g.pts.length);
      const [a, b] = g.pts[n], d = Math.hypot(a - x, b - z);
      if (d > min && d < max && g.edges[n].length && Math.abs(a) < 750 && Math.abs(b) < 750) return n;
    }
    return best;
  }

  start(kind: EventKind, x: number, z: number) {
    const far = kind === 'ducks' ? [35, 70] : [80, 200];
    const n = this.node(x, z, far[0], far[1]);
    let [ex, ez] = this.graph.pts[n];
    let dx = 1, dz = 0;
    if (kind === 'ducks') {
      // Across the road: start on one verge, walk to the other.
      const r = nearestRoad(this.map, ex, ez);
      dx = -r.dirZ;
      dz = r.dirX;
      ex = r.x - dx * 6;
      ez = r.z - dz * 6;
    }
    this.current = { kind, x: ex, z: ez, dx, dz, left: kind === 'ducks' ? 60 : 150, step: 0, path: [], scared: false };
    return this.current;
  }

  cancel() {
    this.current = null;
  }

  /** free: nothing else is going on. The player is at (x, z) doing `speed` m/s. */
  update(dt: number, free: boolean, x: number, z: number, speed: number): EventResult {
    const e = this.current;
    if (!e) {
      if (!free) return null;
      this.wait -= dt;
      if (this.wait > 0) return null;
      let k = Math.floor(this.rnd() * (EVENT_KINDS.length - 1));
      if (k >= this.last && this.last >= 0) k++;
      this.last = k % EVENT_KINDS.length;
      this.wait = 120 + this.rnd() * 90;
      this.start(EVENT_KINDS[this.last], x, z);
      return 'new';
    }
    e.left -= dt;
    if (!free || e.left <= 0) return this.end('gone');
    const d = Math.hypot(e.x - x, e.z - z);
    if (e.kind === 'icecream') {
      this.drive(e, dt);
      if (d < 7) return this.end('done');
    } else if (e.kind === 'ducks') {
      // They walk while you keep your distance or wait quietly.
      if (d < 7 && speed > 5) e.scared = true;
      e.step = Math.min(1, e.step + dt / (e.scared ? 3 : 12));
      e.x += e.dx * 12 * (dt / (e.scared ? 3 : 12)) * (e.step < 1 ? 1 : 0);
      e.z += e.dz * 12 * (dt / (e.scared ? 3 : 12)) * (e.step < 1 ? 1 : 0);
      if (e.step >= 1) return this.end(!e.scared && d < 30 ? 'done' : 'gone');
    } else if (e.kind === 'dog') {
      if (e.step === 0 && d < 5) {
        const [hx, hz] = this.graph.pts[this.node(x, z, 150, 300)];
        Object.assign(e, { step: 1, x: hx, z: hz, left: 180 });
        return 'next';
      }
      if (e.step === 1 && d < 8) return this.end('done');
    } else if (d < 8) return this.end('done');
    return null;
  }

  private drive(e: CityEvent, dt: number) {
    const g = this.graph;
    if (e.path.length < 2) {
      const from = g.nearest(e.x, e.z);
      e.path = g.route(from, this.node(e.x, e.z, 150, 400)).slice(1);
    }
    let step = VAN_SPEED * dt;
    while (step > 0 && e.path.length) {
      const [tx, tz] = e.path[0], d = Math.hypot(tx - e.x, tz - e.z);
      if (d > 0.01) (e.dx = (tx - e.x) / d), (e.dz = (tz - e.z) / d);
      if (d <= step) {
        (e.x = tx), (e.z = tz);
        e.path.shift();
      } else (e.x += e.dx * step), (e.z += e.dz * step);
      step -= d;
    }
  }

  private end(r: 'done' | 'gone') {
    this.current = null;
    return r;
  }
}
