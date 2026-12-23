// Things to smash for fun: boxes, market stalls, skittles and a giant football. No physics
// bodies: the pieces fly by their own little sums, so they cost almost nothing, never count as a
// crash and never stop a car. They come back once you are far away.
import { nearestRoad, type MapData, type Pt } from './mapData';
import { pointInPolygon, type RoadGrid } from './scenery';

export type SmashKind = 'boxes' | 'stall' | 'pins' | 'ball';
export interface Piece { x: number; y: number; z: number; vx: number; vy: number; vz: number; spin: number; tumble: number; size: number; flying: boolean; home: [number, number, number] }
export interface Group { kind: SmashKind; x: number; z: number; pieces: Piece[]; broken: number }

/** At most this many pieces in the air at once (old phones and laptops). */
export const MAX_FLYING = 60;
export const BALL_R = 1.6;
const RETURN_AFTER = 30, RETURN_FAR = 90;

const piece = (x: number, y: number, z: number, size: number): Piece => ({ x, y, z, vx: 0, vy: 0, vz: 0, spin: 0, tumble: 0, size, flying: false, home: [x, y, z] });

export function makeGroup(kind: SmashKind, x: number, z: number): Group {
  const pieces: Piece[] = [];
  if (kind === 'boxes') for (let row = 0; row < 4; row++) for (let i = 0; i < 4 - row; i++) pieces.push(piece(x + (i - (3 - row) / 2) * 0.95, 0.45 + row * 0.9, z, 0.9));
  else if (kind === 'pins') for (let row = 0; row < 4; row++) for (let i = 0; i <= row; i++) pieces.push(piece(x + row * 0.8, 0.55, z + (i - row / 2) * 0.8, 0.5));
  else if (kind === 'stall') {
    for (const dx of [-1.2, 1.2]) for (const dz of [-0.6, 0.6]) pieces.push(piece(x + dx, 1, z + dz, 0.25));
    for (let i = 0; i < 4; i++) pieces.push(piece(x + (i - 1.5) * 0.75, 2.1, z, 0.75)); // the awning
    for (let i = 0; i < 6; i++) pieces.push(piece(x + (i - 2.5) * 0.45, 1, z, 0.35)); // the fruit
  } else pieces.push(piece(x, BALL_R, z, BALL_R * 2));
  return { kind, x, z, pieces, broken: 0 };
}

/** Quiet spots on the grass or pavement just off a street, away from ramps, loops and tracks. */
export function smashPlaces(map: MapData, grid: RoadGrid, wet: (x: number, z: number) => boolean, count = 22): Pt[] {
  const clear = (x: number, z: number) => {
    const edge = grid.edgeDistance(x, z);
    if (edge < 2 || edge > 9 || wet(x, z)) return false;
    if ((map.ramps ?? []).some((r) => Math.hypot(r.x - x, r.z - z) < 45)) return false;
    if ((map.loops ?? []).some((l) => Math.hypot(l.x - x, l.z - z) < 60)) return false;
    if ((map.tracks ?? []).some((t) => t.parts.some((p) => p.kind === 'path' && p.pts.some((q) => Math.hypot(q[0] - x, q[2] - z) < 12)))) return false;
    const near = map.buildings.filter((b) => Math.abs(b.pts[0][0] - x) < 90 && Math.abs(b.pts[0][1] - z) < 90);
    for (const [dx, dz] of [[0, 0], [4, 0], [-4, 0], [0, 4], [0, -4]]) if (near.some((b) => pointInPolygon(x + dx, z + dz, b.pts))) return false;
    return true;
  };
  const out: Pt[] = [];
  // Walk the streets in a fixed, jumbled order, so the places are spread and always the same.
  const roads = map.roads.filter((r) => r.drivable && !r.tunnel && !r.bridge && r.name);
  for (let i = 0; i < roads.length && out.length < count; i++) {
    const r = roads[(i * 97) % roads.length];
    const k = Math.floor(r.pts.length / 2);
    const [x, z] = r.pts[k], [px, pz] = r.pts[k - 1] ?? r.pts[k + 1];
    if (Math.abs(x) > 750 || Math.abs(z) > 800 || out.some((q) => Math.hypot(q[0] - x, q[1] - z) < 160)) continue;
    const len = Math.hypot(x - px, z - pz) || 1;
    for (const side of [r.width / 2 + 4, -r.width / 2 - 4]) {
      const sx = x - ((z - pz) / len) * side, sz = z + ((x - px) / len) * side;
      if (!clear(sx, sz)) continue;
      out.push([sx, sz]);
      break;
    }
  }
  return out;
}

/** A street near the station, for the station end of the ball's place. */
export const ballPlace = (map: MapData): Pt => {
  const r = nearestRoad(map, 330, 40);
  return [r.x, r.z];
};

export class Smash {
  groups: Group[];
  private time = 0;

  constructor(places: Pt[], private blocked: (x: number, z: number) => boolean) {
    const kinds: SmashKind[] = ['boxes', 'pins', 'stall'];
    this.groups = places.map(([x, z], i) => makeGroup(i === 0 ? 'ball' : kinds[i % 3], x, z));
  }

  get flying() {
    return this.groups.reduce((n, g) => n + g.pieces.filter((p) => p.flying).length, 0);
  }

  /** The player (car or on foot) at (x, z) moving at (vx, vz). Returns the groups just smashed. */
  update(dt: number, x: number, z: number, vx: number, vz: number, y = 0): Group[] {
    this.time += dt;
    const hit: Group[] = [];
    const speed = Math.hypot(vx, vz);
    let flying = this.flying;
    for (const g of this.groups) {
      const far = Math.hypot(g.x - x, g.z - z);
      if (g.broken && this.time - g.broken > RETURN_AFTER && far > RETURN_FAR && Math.hypot(g.pieces[0].x - x, g.pieces[0].z - z) > RETURN_FAR) {
        for (const p of g.pieces) Object.assign(p, piece(...p.home, p.size));
        g.broken = 0;
      }
      const ball = g.kind === 'ball';
      if ((ball || far < 8) && y < 3 && speed > 1.5) {
        for (const p of g.pieces) {
          const reach = ball ? BALL_R + 1.6 : 1.5 + p.size / 2;
          if (p.flying && !ball) continue;
          if (Math.hypot(p.x - x, p.z - z) > reach || p.y > 3.5) continue;
          if (!g.broken) hit.push(g);
          g.broken = this.time;
          if (!p.flying && flying >= MAX_FLYING) continue;
          if (!p.flying) flying++;
          p.flying = true;
          const push = ball ? 1.3 : 0.8 + Math.random() * 0.6;
          p.vx = vx * push + (Math.random() - 0.5) * (ball ? 1 : 5);
          p.vz = vz * push + (Math.random() - 0.5) * (ball ? 1 : 5);
          p.vy = Math.min(9, 2 + speed * (ball ? 0.15 : 0.2) + Math.random() * (ball ? 0 : 3));
        }
        // Knock one box out and the ones on top of it come down too.
        if (g.broken === this.time && !ball)
          for (const p of g.pieces)
            if (!p.flying && p.y > p.size && flying < MAX_FLYING) (p.flying = true), (p.vx = vx * 0.2), (p.vz = vz * 0.2), flying++;
      }
      for (const p of g.pieces) if (p.flying) this.fly(p, dt, ball);
    }
    return hit;
  }

  private fly(p: Piece, dt: number, ball: boolean) {
    p.vy -= 9.81 * dt;
    let nx = p.x + p.vx * dt, nz = p.z + p.vz * dt;
    if (this.blocked(nx, nz)) {
      p.vx *= -0.5;
      p.vz *= -0.5;
      (nx = p.x), (nz = p.z);
    }
    p.x = nx;
    p.z = nz;
    p.y += p.vy * dt;
    const floor = ball ? BALL_R : p.size / 2;
    if (p.y < floor) {
      p.y = floor;
      p.vy = p.vy < -2 ? -p.vy * (ball ? 0.7 : 0.35) : 0;
      const slow = Math.max(0, 1 - (ball ? 0.5 : 4) * dt);
      p.vx *= slow;
      p.vz *= slow;
    }
    const v = Math.hypot(p.vx, p.vz);
    p.spin += (ball ? v / BALL_R : v) * dt;
    p.tumble = Math.atan2(p.vz, p.vx);
    if (p.y <= floor && p.vy === 0 && v < 0.3) p.flying = false;
  }
}
