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

export interface BikeSpot { x: number; z: number; heading: number }

/** Places for bicycles to lean: against a wall of every few buildings, at playgrounds and stations. */
export function bikeSpots(map: MapData, grid: RoadGrid, wet: (x: number, z: number) => boolean): BikeSpot[] {
  const CELL = 40;
  const homes = new Map<string, Pt[][]>();
  for (const b of map.buildings) {
    const xs = b.pts.map((p) => p[0]), zs = b.pts.map((p) => p[1]);
    for (let i = Math.floor((Math.min(...xs) - 1) / CELL); i <= Math.floor((Math.max(...xs) + 1) / CELL); i++)
      for (let j = Math.floor((Math.min(...zs) - 1) / CELL); j <= Math.floor((Math.max(...zs) + 1) / CELL); j++) {
        const k = `${i},${j}`;
        (homes.get(k) ?? homes.set(k, []).get(k)!).push(b.pts);
      }
  }
  const free = (x: number, z: number) =>
    grid.edgeDistance(x, z) > 0.8 && !wet(x, z) && !(homes.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`) ?? []).some((b) => pointInPolygon(x, z, b));
  const spots: BikeSpot[] = [];
  const add = (x: number, z: number, heading: number) => {
    const fx = Math.cos(heading) * 1.1, fz = Math.sin(heading) * 1.1;
    if (free(x, z) && free(x + fx, z + fz) && free(x - fx, z - fz)) spots.push({ x, z, heading });
  };
  for (const s of map.stations) for (let i = 0; i < 12; i++) add(s.p[0] + Math.cos(i * 0.52) * (8 + (i % 3) * 3), s.p[1] + Math.sin(i * 0.52) * (8 + (i % 3) * 3), i);
  for (const pg of map.playgrounds) {
    const [x, z] = pg.pts[0], n = pg.pts.length;
    const cx = pg.pts.reduce((a, p) => a + p[0], 0) / n, cz = pg.pts.reduce((a, p) => a + p[1], 0) / n, d = Math.hypot(x - cx, z - cz) || 1;
    add(x + ((x - cx) / d) * 1.5, z + ((z - cz) / d) * 1.5, Math.atan2(z - cz, x - cx) + Math.PI / 2);
  }
  for (let i = 0; i < map.buildings.length; i += 4) {
    const pts = map.buildings[i].pts;
    let best = 0, len = 4;
    for (let k = 0; k < pts.length - 1; k++) {
      const l = Math.hypot(pts[k + 1][0] - pts[k][0], pts[k + 1][1] - pts[k][1]);
      if (l > len) (len = l), (best = k);
    }
    if (len <= 4) continue;
    const [ax, az] = pts[best], [bx, bz] = pts[best + 1];
    const dx = (bx - ax) / len, dz = (bz - az) / len, mx = (ax + bx) / 2, mz = (az + bz) / 2;
    const out = pointInPolygon(mx - dz * 0.8, mz + dx * 0.8, pts) ? -0.8 : 0.8;
    add(mx - dz * out, mz + dx * out, Math.atan2(dz, dx));
  }
  return spots;
}
