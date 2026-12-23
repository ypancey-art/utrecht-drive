// Where the cheerful extras go: flower beds, gnomes, picnics, market stalls, bunting, murals,
// boats and a few silly landmarks. Only places; the shapes are in src/art/decorMeshes.ts.
// Always the same city for everyone, nothing here is solid, and everything keeps clear of
// streets, paths, ramps with their run-ups and landings, tracks, loops, playgrounds and eggs.
import type { Building, MapData, Pt, Ramp } from './mapData';
import { BuildingGrid, pointInPolygon, type RoadGrid, type Tree } from './scenery';
import { loopSections, trackSections } from './loops';
import { bikeSpots, parkingBays } from './parked';
import { placePlaygrounds, trampolines } from './playgrounds';
import { smashPlaces } from './smash';
import { EGGS } from './eggs';
import { KEEP_CLEAR } from './flyPlaces';

export type DecorKind = 'tulips' | 'bench' | 'gnome' | 'flamingo' | 'toadstool' | 'planter' | 'sunflowers' | 'picnic' | 'parasol' | 'stall';
export interface Decor { kind: DecorKind; x: number; z: number; yaw: number; seed: number }
export interface Bunting { ax: number; az: number; bx: number; bz: number; y: number; poles: boolean }
export interface Mural { x: number; z: number; nx: number; nz: number; w: number; h: number; y: number; design: number }
export interface Sign { x: number; z: number; nx: number; nz: number; name: number }
export interface Floater { kind: 'boat' | 'duck' | 'lily'; x: number; z: number; yaw: number; seed: number }
export type LandmarkId = 'duck' | 'bicycle' | 'cheese' | 'tulips' | 'windmill' | 'icecream' | 'clog' | 'fountain';
export interface Landmark { id: LandmarkId; x: number; y: number; z: number; yaw: number; r: number }

/** Room each thing needs around its middle (m). */
export const DECOR_RADIUS: Record<DecorKind, number> = {
  tulips: 2.4, bench: 1.2, gnome: 0.6, flamingo: 0.8, toadstool: 1, planter: 0.9, sunflowers: 1.5, picnic: 1.7, parasol: 1.8, stall: 2.1,
};
export const MURALS = 16, SIGNS = 12;
export const BUNTING_Y = 6.6; // well above any car

const rnd01 = (x: number, z: number, k = 0) => {
  const v = Math.sin(x * 12.9898 + z * 78.233 + k * 37.719) * 43758.5453;
  return v - Math.floor(v);
};
/** Is (x, z) within `margin` of a ramp, or of where cars drive up to it and land? */
export function inRunUp(ramps: Ramp[], x: number, z: number, margin: number) {
  return ramps.some((r) => {
    const dx = x - r.x, dz = z - r.z;
    if (Math.abs(dx) > 110 || Math.abs(dz) > 110) return false;
    const c = Math.cos(r.yaw), s = Math.sin(r.yaw), u = dx * c + dz * s, v = -dx * s + dz * c;
    return u > -r.len / 2 - 40 - margin && u < r.len / 2 + 60 + margin && Math.abs(v) < r.w / 2 + 2 + margin;
  });
}

type Water = { contains(x: number, z: number): boolean };
/** Works in small steps (it stops at every `yield`), so the game can do it while you already drive. */
export function* decorSteps(map: MapData, grid: RoadGrid, trees: Tree[], water: Water, share = 1) {
  const walls = new BuildingGrid(map), ramps = map.ramps ?? [], wet = (x: number, z: number) => water.contains(x, z);
  // Everything that must stay reachable, in 20 m squares: [x, z, how far to stay away].
  const cells = new Map<number, number[][]>();
  const cell = (x: number, z: number) => Math.floor(x / 20) * 4096 + Math.floor(z / 20);
  const keep = (x: number, z: number, r: number) => (cells.get(cell(x, z)) ?? cells.set(cell(x, z), []).get(cell(x, z))!).push([x, z, r]);
  for (const secs of [...(map.tracks ?? []).flatMap(trackSections), ...(map.loops ?? []).map(loopSections)]) for (const { p } of secs) if (p[1] < 9) keep(p[0], p[2], 5);
  for (const l of map.loops ?? []) for (let d = -50; d <= 50; d += 5) keep(l.x + Math.cos(l.yaw) * d, l.z + Math.sin(l.yaw) * d, 9);
  for (const t of map.tracks ?? []) { // on and off the ends of a track
    const ends = t.parts.flatMap((p) => (p.kind === 'path' ? [[p.pts[0], p.pts[1]], [p.pts.at(-1)!, p.pts.at(-2)!]] : []));
    for (const [a, b] of ends) {
      const len = Math.hypot(a[0] - b[0], a[2] - b[2]) || 1;
      if (a[1] < 2) for (let d = 0; d <= 45; d += 5) keep(a[0] + ((a[0] - b[0]) / len) * d, a[2] + ((a[2] - b[2]) / len) * d, 5);
    }
  }
  // The slopes of the railway dyke (things would be buried in them), and the hedges.
  const along = (pts: Pt[], r: number, step: number) => {
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[i + 1], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / step));
      for (let k = 0; k <= n; k++) keep(ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n, r);
    }
  };
  for (const r of map.rails) along(r.pts, 17, 6);
  for (const h of map.hedges ?? []) along(h.pts, 1, 1.5);
  yield;
  const play = placePlaygrounds(map);
  for (const i of play.items) keep(i.x, i.z, Math.hypot(i.half[0], i.half[2]) + 1.5);
  for (const t of trampolines(play)) keep(t.x, t.z, 3);
  for (const e of EGGS) keep(e.x, e.z, 4);
  for (const [x, z, r] of KEEP_CLEAR) keep(x, z, r);
  for (const b of parkingBays(map, grid, wet)) keep(b.x, b.z, 3.2);
  yield;
  for (const b of bikeSpots(map, grid, wet)) keep(b.x, b.z, 1.8);
  yield;
  for (const [x, z] of smashPlaces(map, grid, wet)) keep(x, z, 6);
  yield;
  for (const t of trees) keep(t.x, t.z, 0.8);

  const apart = (x: number, z: number, r: number) => {
    for (let dx = -20; dx <= 20; dx += 20)
      for (let dz = -20; dz <= 20; dz += 20) for (const [kx, kz, kr] of cells.get(cell(x + dx, z + dz)) ?? []) if (Math.hypot(kx - x, kz - z) < kr + r) return false;
    return true;
  };
  const inTown = (x: number, z: number) => Math.abs(x) < 740 && Math.abs(z) < 740;
  /** Room for something of radius r on open ground, away from all things to do. */
  const free = (x: number, z: number, r: number, wall = 2.2) =>
    inTown(x, z) && grid.edgeDistance(x, z) > r + 0.5 && apart(x, z, r) &&
    [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].every(([a, b]) => !wet(x + a, z + b)) && !inRunUp(ramps, x, z, r) && walls.wallDistance(x, z) > r + wall;

  const decor: Decor[] = [];
  const put = (kind: DecorKind, x: number, z: number, yaw: number, wall?: number) => {
    const r = DECOR_RADIUS[kind];
    if (!free(x, z, r, wall)) return false;
    decor.push({ kind, x, z, yaw, seed: Math.floor(rnd01(x, z, 5) * 1000) });
    keep(x, z, r + 0.5);
    return true;
  };

  // --- Big silly landmarks first, so that they get their place ---
  const landmarks: Landmark[] = [];
  const near = (x: number, z: number, r: number): Pt | null => {
    for (let d = 0; d < 60; d += 3) for (let a = 0; a < 6.28; a += 0.5) if (free(x + Math.cos(a) * d, z + Math.sin(a) * d, r, 1)) return [x + Math.cos(a) * d, z + Math.sin(a) * d];
    return null;
  };
  const land = (id: LandmarkId, at: Pt | null, y: number, yaw: number, r: number) => {
    if (!at) return;
    landmarks.push({ id, x: at[0], y, z: at[1], yaw, r });
    if (y < 5) keep(at[0], at[1], r + 1);
  };
  const afloat = (x: number, z: number, r: number): Pt | null => {
    for (let d = 0; d < 40; d += 2)
      for (let a = 0; a < 6.28; a += 0.5) {
        const px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
        if ([0, 1, 2, 3, 4, 5, 6, 7].every((k) => wet(px + Math.cos(k * 0.785) * r, pz + Math.sin(k * 0.785) * r)) && !inRunUp(ramps, px, pz, r) && apart(px, pz, r) && grid.edgeDistance(px, pz) > r) return [px, pz];
      }
    return null;
  };
  /** The roomiest place on the flat roof near (x, z). */
  const roof = (x: number, z: number, r: number): [Pt, number] | null => {
    let best: [Pt, number] | null = null, room = r;
    for (const b of map.buildings) {
      if (b.ridge || Math.hypot(b.pts[0][0] - x, b.pts[0][1] - z) > 130) continue;
      for (let dx = -16; dx <= 16; dx += 2)
        for (let dz = -16; dz <= 16; dz += 2) {
          if (!pointInPolygon(x + dx, z + dz, b.pts)) continue;
          const d = -walls.wallDistance(x + dx, z + dz);
          if (d > room && ramps.every((q) => !q.roofH || Math.hypot(q.x - x - dx, q.z - z - dz) > 45)) (room = d), (best = [[x + dx, z + dz], b.h]);
        }
    }
    return best;
  };
  land('duck', afloat(-55, -462, 9), 0, 2.6, 7);
  yield;
  land('fountain', afloat(-382, -354, 5), 0, 0, 4);
  yield;
  land('tulips', near(272, 58, 3), 0, 0, 3);
  land('windmill', near(-300, -262, 5), 0, 2.4, 5);
  land('cheese', near(-585, -300, 3.5), 0, 0.4, 3.5);
  land('clog', near(455, -330, 4), 0, 0.6, 4);
  for (const [id, x, z, yaw, r] of [['bicycle', 246, -575, 0.78, 3], ['icecream', -590, -238, 0, 4]] as const) {
    yield;
    const at = roof(x, z, r);
    if (at) land(id, at[0], at[1], yaw, r);
  }

  // --- Along the streets ---
  const verge: DecorKind[] = ['tulips', 'planter', 'tulips', 'bench', 'gnome', 'sunflowers', 'tulips', 'flamingo', 'toadstool'];
  let n = 0;
  for (const r of map.roads) {
    if (!r.drivable || r.tunnel || r.bridge || r.width < 4 || r.kind === 'service') continue;
    yield;
    for (let i = 1; i < r.pts.length; i++) {
      const [ax, az] = r.pts[i - 1], [bx, bz] = r.pts[i], len = Math.hypot(bx - ax, bz - az);
      if (len < 6) continue;
      const ux = (bx - ax) / len, uz = (bz - az) / len;
      for (let d = 5; d < len - 2; d += 24 / share)
        for (const side of [-1, 1]) {
          const kind = verge[n++ % verge.length], R = DECOR_RADIUS[kind];
          for (const out of [r.width / 2 + 2.1 + R, r.width / 2 + 4.5 + R, r.width / 2 + 8 + R]) {
            const x = ax + ux * d - uz * side * out, z = az + uz * d + ux * side * out;
            // Beds lie along the street; the rest looks at it.
            if (put(kind, x, z, kind === 'tulips' || kind === 'sunflowers' ? Math.atan2(uz, ux) : Math.atan2(-ux * side, uz * side))) break;
          }
        }
    }
  }
  // --- In the parks ---
  const park: DecorKind[] = ['picnic', 'tulips', 'toadstool', 'flamingo', 'picnic', 'sunflowers', 'parasol', 'gnome', 'tulips'];
  for (const { pts } of map.green) {
    yield;
    const xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1]);
    const x0 = Math.min(...xs), z0 = Math.min(...zs), w = Math.max(...xs) - x0, h = Math.max(...zs) - z0;
    const tries = Math.min(60, Math.floor((w * h) / 380) * share);
    for (let i = 0; i < tries; i++) {
      const x = x0 + rnd01(x0, z0, i) * w, z = z0 + rnd01(z0, x0, i + 0.5) * h;
      if (pointInPolygon(x, z, pts)) put(park[n++ % park.length], x, z, rnd01(x, z) * 6.28);
    }
  }

  // --- Shops: names on the walls, stalls and bunting in the shopping streets ---
  const signs: Sign[] = [];
  const outward = (b: Building, i: number) => {
    const [ax, az] = b.pts[i - 1], [bx, bz] = b.pts[i], len = Math.hypot(bx - ax, bz - az) || 1;
    let nx = (bz - az) / len, nz = -(bx - ax) / len;
    const mx = (ax + bx) / 2, mz = (az + bz) / 2;
    if (pointInPolygon(mx + nx * 0.3, mz + nz * 0.3, b.pts)) (nx = -nx), (nz = -nz);
    return { ax, az, ux: (bx - ax) / len, uz: (bz - az) / len, len, mx, mz, nx, nz };
  };
  for (const b of map.buildings) {
    if (b.look !== 'shops' || b.h < 3.6) continue;
    yield;
    for (let i = 1; i < b.pts.length; i++) {
      const e = outward(b, i), count = Math.floor(e.len / 6.5);
      for (let k = 0; k < count; k++) {
        const d = ((k + 0.5) * e.len) / count, x = e.ax + e.ux * d, z = e.az + e.uz * d;
        if (walls.wallDistance(x + e.nx * 2, z + e.nz * 2) < 1.5) continue; // against another building
        signs.push({ x, z, nx: e.nx, nz: e.nz, name: signs.length % SIGNS });
        if (k % 2) put('stall', x + e.nx * 5.2, z + e.nz * 5.2, Math.atan2(e.nx, e.nz), 0.6);
        else put(k % 4 ? 'planter' : 'parasol', x + e.nx * 4, z + e.nz * 4, 0, 0.6);
      }
    }
  }
  const bunting: Bunting[] = [];
  const festive = /^(Roelantdreef|Seinedreef|Zamenhofdreef|Tiberdreef|Anna van Burendreef|Gloriantdreef|Moldaudreef|Neckardreef|Donaudreef|Marnedreef)$/;
  for (const r of map.roads) {
    if (!r.drivable || r.tunnel || r.bridge || !festive.test(r.name)) continue;
    yield;
    const step = /^(Roelant|Seine)/.test(r.name) ? 11 : 45;
    for (let i = 1; i < r.pts.length; i++) {
      const [ax, az] = r.pts[i - 1], [bx, bz] = r.pts[i], len = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / len, uz = (bz - az) / len;
      for (let d = Math.min(8, len / 2); d < len; d += step) {
        const x = ax + ux * d, z = az + uz * d;
        const end = (side: number) => { // a wall to hang it on, or room for a pole
          for (let o = r.width / 2 + 0.5, gap = 1; o < 16; o += gap) if ((gap = walls.wallDistance(x - uz * side * o, z + ux * side * o)) < 0.3) return { o, wall: true };
          for (let o = r.width / 2 + 2.2; o < 12; o += 0.8) if (free(x - uz * side * o, z + ux * side * o, 0.2, 0.5)) return { o, wall: false };
          return null;
        };
        if (!inTown(x, z) || inRunUp(ramps, x, z, 3) || !apart(x, z, 6)) continue;
        const a = end(-1), b = a && end(1);
        if (!a || !b) continue;
        bunting.push({ ax: x + uz * a.o, az: z - ux * a.o, bx: x - uz * b.o, bz: z + ux * b.o, y: a.wall && b.wall && step === 11 ? 5.4 : BUNTING_Y, poles: !a.wall || !b.wall });
      }
    }
  }

  // --- Murals on the end walls of long flats, spread over the city, best seen from a street ---
  const ends: (Mural & { score: number })[] = [];
  for (const b of map.buildings) {
    if (b.h < 10.5 || b.ridge || b.church || (b.year ?? 0) > 1995) continue;
    const edges = b.pts.slice(1).map((_, i) => outward(b, i + 1)), longest = Math.max(...edges.map((e) => e.len));
    if (longest < 28) continue;
    yield;
    for (const e of edges) {
      if (e.len < 7.5 || e.len > 17 || !inTown(e.mx, e.mz) || walls.wallDistance(e.mx + e.nx * 9, e.mz + e.nz * 9) < 6) continue;
      let street = 60;
      for (let d = 6; d < 60; d += 3) if (grid.edgeDistance(e.mx + e.nx * d, e.mz + e.nz * d) < 0) { street = d; break; }
      const w = e.len - 1, h = Math.min(b.h - 2, w * 1.2);
      ends.push({ x: e.mx, z: e.mz, nx: e.nx, nz: e.nz, w, h, y: (b.h - h) / 2, design: 0, score: street + rnd01(e.mx, e.mz) * 15 });
    }
  }
  ends.sort((a, b) => a.score - b.score);
  const murals: Mural[] = [];
  for (const { score, ...m } of ends) {
    if (murals.length >= MURALS) break;
    if (score < 70 && murals.every((o) => Math.hypot(o.x - m.x, o.z - m.z) > 110)) murals.push({ ...m, design: murals.length });
  }

  // --- On the water ---
  const floaters: Floater[] = [];
  for (let x = -735; x < 735; x += 9) {
    yield;
    for (let z = -735; z < 735; z += 9) {
      const px = x + rnd01(x, z) * 6, pz = z + rnd01(z, x) * 6;
      if (!wet(px, pz) || grid.edgeDistance(px, pz) < 4 || inRunUp(ramps, px, pz, 2) || !apart(px, pz, 2)) continue;
      const open = (r: number) => [0, 1, 2, 3, 4, 5].every((k) => wet(px + Math.cos(k * 1.047) * r, pz + Math.sin(k * 1.047) * r));
      const dice = rnd01(px, pz, 3), kind = open(4.2) && dice < 0.12 ? 'boat' : open(1.2) && dice < 0.42 * share ? 'duck' : open(1) && dice > 0.62 ? 'lily' : null;
      if (kind) floaters.push({ kind, x: px, z: pz, yaw: dice * 40, seed: Math.floor(dice * 1000) });
    }
  }
  return { decor, landmarks, signs, bunting, murals, floaters, free };
}
export type CityDecor = ReturnType<typeof decorSteps> extends Generator<unknown, infer R> ? R : never;
export function placeDecor(...args: Parameters<typeof decorSteps>): CityDecor {
  const steps = decorSteps(...args);
  for (;;) {
    const s = steps.next();
    if (s.done) return s.value;
  }
}
