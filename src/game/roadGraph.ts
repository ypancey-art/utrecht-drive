import type { MapData, Pt } from './mapData';

/** Street (or path) network: OSM ways that share a point are connected. Used for police, traffic and people. */
export class RoadGraph {
  pts: Pt[] = [];
  edges: number[][] = [];
  /** Cost multiplier per edge (parallel to `edges`); routes prefer cheap edges. */
  weights: number[][] = [];
  /** Nodes that lie on an edge with weight 1 (the preferred kind of way). */
  preferred: Uint8Array;
  private index = new Map<string, number>();
  private grid = new Map<string, number[]>();
  private cell = 30;

  /** directed: follow one-way streets (for normal traffic; the police ignore them). */
  constructor(
    map: MapData,
    directed = false,
    use: (r: MapData['roads'][number]) => boolean = (r) => r.drivable && !r.tunnel,
    weight: (r: MapData['roads'][number]) => number = () => 1,
  ) {
    const pref: number[] = [];
    const id = (p: Pt) => {
      const k = `${p[0].toFixed(1)},${p[1].toFixed(1)}`;
      let i = this.index.get(k);
      if (i === undefined) {
        i = this.pts.length;
        this.index.set(k, i);
        this.pts.push(p);
        this.edges.push([]);
        this.weights.push([]);
        const g = this.gkey(p[0], p[1]);
        (this.grid.get(g) ?? this.grid.set(g, []).get(g)!).push(i);
      }
      return i;
    };
    for (const r of map.roads) {
      if (!use(r)) continue;
      const w = weight(r);
      // Split long segments so routes have waypoints at least every 15 m.
      let prev = id(r.pts[0]);
      for (let k = 1; k < r.pts.length; k++) {
        const [ax, az] = r.pts[k - 1], [bx, bz] = r.pts[k];
        const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 15);
        for (let s = 1; s <= n; s++) {
          const cur = id(s === n ? r.pts[k] : [ax + ((bx - ax) * s) / n, az + ((bz - az) * s) / n]);
          if (cur !== prev) {
            this.edges[prev].push(cur);
            this.weights[prev].push(w);
            if (!(directed && r.oneway)) this.edges[cur].push(prev), this.weights[cur].push(w);
            if (w <= 1) pref.push(prev, cur);
          }
          prev = cur;
        }
      }
    }
    this.preferred = new Uint8Array(this.pts.length);
    for (const i of pref) this.preferred[i] = 1;
  }

  private gkey(x: number, z: number) {
    return `${Math.floor(x / this.cell)},${Math.floor(z / this.cell)}`;
  }

  nearest(x: number, z: number): number {
    let best = -1, bd = Infinity;
    for (let r = 0; r <= 4 && best < 0; r++) {
      const cx = Math.floor(x / this.cell), cz = Math.floor(z / this.cell);
      for (let dx = -r; dx <= r; dx++)
        for (let dz = -r; dz <= r; dz++)
          for (const i of this.grid.get(`${cx + dx},${cz + dz}`) ?? []) {
            const d = (this.pts[i][0] - x) ** 2 + (this.pts[i][1] - z) ** 2;
            if (d < bd) (bd = d), (best = i);
          }
    }
    return best;
  }

  /** All nodes between minD and maxD metres from (x, z). */
  around(x: number, z: number, minD: number, maxD: number): number[] {
    const out: number[] = [], c = this.cell;
    for (let cx = Math.floor((x - maxD) / c); cx <= Math.floor((x + maxD) / c); cx++)
      for (let cz = Math.floor((z - maxD) / c); cz <= Math.floor((z + maxD) / c); cz++)
        for (const i of this.grid.get(`${cx},${cz}`) ?? []) {
          const d = Math.hypot(this.pts[i][0] - x, this.pts[i][1] - z);
          if (d >= minD && d <= maxD && this.edges[i].length) out.push(i);
        }
    return out;
  }

  private part: Int32Array | null = null;
  /** Which connected piece of the network a node is in: only within one piece is there a route. */
  piece(i: number): number {
    if (!this.part) {
      const part = (this.part = new Int32Array(this.pts.length).fill(-1));
      for (let s = 0; s < part.length; s++) {
        if (part[s] >= 0) continue;
        part[s] = s;
        for (const todo = [s]; todo.length; ) for (const nb of this.edges[todo.pop()!]) if (part[nb] < 0) (part[nb] = s), todo.push(nb);
      }
    }
    return this.part[i];
  }

  /** A* shortest path between two graph nodes; returns the list of points (empty if unreachable). */
  route(from: number, to: number): Pt[] {
    if (from < 0 || to < 0) return [];
    const h = (i: number) => Math.hypot(this.pts[i][0] - this.pts[to][0], this.pts[i][1] - this.pts[to][1]);
    const g = new Map<number, number>([[from, 0]]);
    const came = new Map<number, number>();
    const open: [number, number][] = [[h(from), from]];
    const closed = new Set<number>();
    while (open.length) {
      // Small binary-heap-free queue: pop the lowest f (fine for a few thousand nodes).
      let bi = 0;
      for (let i = 1; i < open.length; i++) if (open[i][0] < open[bi][0]) bi = i;
      const [, cur] = open.splice(bi, 1)[0];
      if (cur === to) break;
      if (closed.has(cur)) continue;
      closed.add(cur);
      const E = this.edges[cur], W = this.weights[cur];
      for (let e = 0; e < E.length; e++) {
        const nb = E[e];
        const ng = g.get(cur)! + W[e] * Math.hypot(this.pts[nb][0] - this.pts[cur][0], this.pts[nb][1] - this.pts[cur][1]);
        if (ng < (g.get(nb) ?? Infinity)) {
          g.set(nb, ng);
          came.set(nb, cur);
          open.push([ng + h(nb), nb]);
        }
      }
      if (closed.size > 6000) return [];
    }
    if (!came.has(to) && from !== to) return [];
    const path: Pt[] = [];
    for (let c: number | undefined = to; c !== undefined; c = came.get(c)) path.push(this.pts[c]);
    return path.reverse();
  }

  /** A random node between minD and maxD metres from (x, z). */
  randomNodeNear(x: number, z: number, minD: number, maxD: number, preferredOnly = false): number {
    for (let tries = 0; tries < 400; tries++) {
      const i = Math.floor(Math.random() * this.pts.length);
      if (preferredOnly && !this.preferred[i]) continue;
      const d = Math.hypot(this.pts[i][0] - x, this.pts[i][1] - z);
      if (d >= minD && d <= maxD && this.edges[i].length) return i;
    }
    return this.nearest(x, z);
  }
}
