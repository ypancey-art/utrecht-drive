// Cars parked along the streets and parking lanes. Only a few near the player exist.
import type { MapData, Pt } from './mapData';
import { pointInPolygon, type RoadGrid } from './scenery';

export interface Bay { x: number; z: number; dx: number; dz: number }

/** Places beside the road where a car can stand without being in anyone's way. */
export function parkingBays(map: MapData, grid: RoadGrid, wet: (x: number, z: number) => boolean): Bay[] {
  const CELL = 40;
  const homes = new Map<string, Pt[][]>();
  for (const b of map.buildings) {
    const xs = b.pts.map((p) => p[0]), zs = b.pts.map((p) => p[1]);
    for (let i = Math.floor((Math.min(...xs) - 3) / CELL); i <= Math.floor((Math.max(...xs) + 3) / CELL); i++)
      for (let j = Math.floor((Math.min(...zs) - 3) / CELL); j <= Math.floor((Math.max(...zs) + 3) / CELL); j++) {
        const k = `${i},${j}`;
        (homes.get(k) ?? homes.set(k, []).get(k)!).push(b.pts);
      }
  }
  const free = (x: number, z: number) =>
    grid.edgeDistance(x, z) > 0.7 && !wet(x, z) && !(homes.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`) ?? []).some((b) => pointInPolygon(x, z, b));
  const near = (list: { x: number; z: number }[], x: number, z: number, d: number) => list.some((o) => Math.abs(o.x - x) < d && Math.abs(o.z - z) < d);
  const bays: Bay[] = [];
  for (const r of map.roads) {
    if (!r.drivable || r.tunnel || r.bridge || !['residential', 'living_street', 'service', 'unclassified'].includes(r.kind)) continue;
    for (let k = 1; k < r.pts.length; k++) {
      const [ax, az] = r.pts[k - 1], [bx, bz] = r.pts[k];
      const len = Math.hypot(bx - ax, bz - az);
      const dx = (bx - ax) / len, dz = (bz - az) / len;
      for (let s = 6; s < len - 4; s += 22) {
        const side = r.width / 2 + 1.8;
        const x = ax + dx * s - dz * side, z = az + dz * s + dx * side;
        if (![-2.2, 0, 2.2].every((o) => free(x + dx * o, z + dz * o))) continue;
        if (near(bays, x, z, 12) || near(map.ramps ?? [], x, z, 30) || near(map.loops ?? [], x, z, 45)) continue;
        bays.push({ x, z, dx, dz });
      }
    }
  }
  return bays;
}
