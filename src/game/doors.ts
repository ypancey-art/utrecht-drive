// Where pedestrians come out of and go into buildings: a spot on a wall near a path, with a
// clear straight walk to it. Worked out when first asked for, then remembered.
import type { MapData, Pt } from './mapData';
import { pointInPolygon, RoadGrid } from './scenery';

const CELL = 20;
const REACH = 18; // m: the longest walk between path and wall
const OUT = 0.35; // m: how far in front of the wall someone appears

interface Wall { ax: number; az: number; bx: number; bz: number; building: Pt[] | null } // null: a hedge

const crosses = (ax: number, az: number, bx: number, bz: number, w: Wall) => {
  const side = (px: number, pz: number, qx: number, qz: number, x: number, z: number) => Math.sign((qx - px) * (z - pz) - (qz - pz) * (x - px));
  return side(ax, az, bx, bz, w.ax, w.az) !== side(ax, az, bx, bz, w.bx, w.bz) && side(w.ax, w.az, w.bx, w.bz, ax, az) !== side(w.ax, w.az, w.bx, w.bz, bx, bz);
};

export class Doors {
  private cells = new Map<number, Wall[]>();
  private found = new Map<string, Pt | null>();
  private roads: RoadGrid;

  constructor(map: MapData, private water: { contains(x: number, z: number): boolean }) {
    this.roads = new RoadGrid({ ...map, roads: map.roads.filter((r) => r.drivable && !r.tunnel) });
    const add = (pts: Pt[], building: Pt[] | null) => {
      for (let i = 0; i < pts.length - 1; i++) {
        const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
        const w = { ax, az, bx, bz, building };
        for (let x = Math.floor(Math.min(ax, bx) / CELL); x <= Math.floor(Math.max(ax, bx) / CELL); x++)
          for (let z = Math.floor(Math.min(az, bz) / CELL); z <= Math.floor(Math.max(az, bz) / CELL); z++) {
            const k = x * 4096 + z;
            (this.cells.get(k) ?? this.cells.set(k, []).get(k)!).push(w);
          }
      }
    };
    for (const b of map.buildings) add(b.pts, b.pts);
    for (const h of map.hedges ?? []) add(h.pts, null);
  }

  /** The nearest usable spot at a wall that can be walked to straight from (x, z), or null. */
  near(x: number, z: number): Pt | null {
    const key = `${Math.round(x)},${Math.round(z)}`;
    let spot = this.found.get(key);
    if (spot === undefined) this.found.set(key, (spot = this.search(x, z)));
    return spot;
  }

  /** Is this spot at least `by` metres from every street? */
  offRoad(x: number, z: number, by = 0) {
    return this.roads.edgeDistance(x, z) >= by;
  }

  /** Can you walk straight from a to b: no wall, hedge or water in between, and b not indoors? (A street is fine.)
   *  outside: a is known to be outdoors, so with no wall in between b is too. */
  open(ax: number, az: number, bx: number, bz: number, outside = false): boolean {
    const walls = this.wallsNear(ax, az, bx, bz), d = Math.hypot(bx - ax, bz - az);
    for (const w of walls) if (crosses(ax, az, bx, bz, w)) return false;
    let last: Pt[] | null = null;
    if (!outside) for (const w of walls) {
      if (w.building && w.building !== last && pointInPolygon(bx, bz, w.building)) return false;
      last = w.building;
    }
    for (let t = 0; t <= d; t += 1.5) if (this.water.contains(ax + ((bx - ax) * t) / (d || 1), az + ((bz - az) * t) / (d || 1))) return false;
    return !this.water.contains(bx, bz);
  }

  /** Is there no building between a and b? */
  sees(ax: number, az: number, bx: number, bz: number): boolean {
    for (const w of this.wallsNear(ax, az, bx, bz)) if (w.building && crosses(ax, az, bx, bz, w)) return false;
    return true;
  }

  private wallsNear(ax: number, az: number, bx: number, bz: number) {
    const walls: Wall[] = []; // (some twice, no matter)
    for (let cx = Math.floor((Math.min(ax, bx) - 1) / CELL); cx <= Math.floor((Math.max(ax, bx) + 1) / CELL); cx++)
      for (let cz = Math.floor((Math.min(az, bz) - 1) / CELL); cz <= Math.floor((Math.max(az, bz) + 1) / CELL); cz++)
        for (const w of this.cells.get(cx * 4096 + cz) ?? []) walls.push(w);
    return walls;
  }

  private search(x: number, z: number): Pt | null {
    const walls = new Set<Wall>();
    for (let cx = Math.floor((x - REACH - 1) / CELL); cx <= Math.floor((x + REACH + 1) / CELL); cx++)
      for (let cz = Math.floor((z - REACH - 1) / CELL); cz <= Math.floor((z + REACH + 1) / CELL); cz++)
        for (const w of this.cells.get(cx * 4096 + cz) ?? []) walls.add(w);
    const spots: [number, Pt][] = [];
    for (const w of walls) {
      const dx = w.bx - w.ax, dz = w.bz - w.az, len = Math.hypot(dx, dz);
      if (!w.building || len < 1.2) continue;
      const edge = 0.6 / len; // not right on a corner
      const s = Math.max(edge, Math.min(1 - edge, ((x - w.ax) * dx + (z - w.az) * dz) / (len * len)));
      const px = w.ax + dx * s, pz = w.az + dz * s;
      const out = (x - px) * -dz + (z - pz) * dx > 0 ? OUT / len : -OUT / len;
      const q: Pt = [px - dz * out, pz + dx * out];
      const d = Math.hypot(q[0] - x, q[1] - z);
      if (d < REACH) spots.push([d, q]);
    }
    spots.sort((a, b) => a[0] - b[0]);
    for (const [d, q] of spots) if (this.clear(x, z, q, d, walls)) return q;
    return null;
  }

  private clear(x: number, z: number, q: Pt, d: number, walls: Set<Wall>) {
    for (const w of walls) if (crosses(x, z, q[0], q[1], w)) return false;
    let last: Pt[] | null = null; // (a building's walls come one after the other)
    for (const w of walls) {
      if (w.building && w.building !== last && pointInPolygon(q[0], q[1], w.building)) return false;
      last = w.building;
    }
    for (let t = 0; t <= d; t += 0.7) {
      const sx = q[0] + ((x - q[0]) * t) / (d || 1), sz = q[1] + ((z - q[1]) * t) / (d || 1);
      if (this.water.contains(sx, sz) || this.roads.edgeDistance(sx, sz) < 0) return false;
    }
    return true;
  }
}
