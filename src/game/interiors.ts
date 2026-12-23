// Going inside: which buildings have a door that opens, and what the rooms look like. A few room
// layouts, with furniture and colours picked by the building's number, so a house never changes.
import type { MapData, Pt } from './mapData';
import { pointInPolygon } from './scenery';
import type { Doors } from './doors';

export type RoomKind = 'living' | 'kids' | 'attic' | 'flat' | 'shop';
export type Act = 'sofa' | 'bed' | 'lamp' | 'tv' | 'fridge' | 'piano' | 'cat' | 'cupboard' | 'table' | 'resident' | 'exit' | 'shop';
export interface Furniture { act?: Act; shape: string; x: number; z: number; w: number; d: number; h: number; color: number; solid: boolean }
export interface Room { kind: RoomKind; w: number; d: number; floor: number; wall: number; items: Furniture[] }

export interface Doorway {
  /** The building (index in the map), or -1 - n for shop n. */
  id: number;
  /** On the wall, and just outside it where you stand. */
  wall: Pt;
  out: Pt;
  shop?: number;
}

export const SHOPS = [
  { name: 'Hoed & Zo', near: [-560, -132] as Pt },
  { name: 'Gekke Gerrit', near: [-657, -321] as Pt },
  { name: 'Schoentje Boem', near: [334, 12] as Pt },
];

const COLORS = [0xd94a3a, 0x2f7fd8, 0xf2c14e, 0x43a75b, 0x8e5bd1, 0xff8a3d, 0x4fc1c9, 0xff5d8f];
const WALLS = [0xf2e8d5, 0xd7e8f2, 0xe4f0d8, 0xf6dce4, 0xfff1c2, 0xe5ddf2];
const FLOORS = [0x9b6b43, 0xb98a5c, 0x8a8f96, 0x7a5236, 0xc2a37a];

export function roomFor(id: number): Room {
  let seed = (Math.abs(id) * 7919 + 17) % 2147483647;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const pick = <T,>(a: T[]) => a[Math.floor(rand() * a.length)];
  const kind: RoomKind = id < 0 ? 'shop' : (['living', 'kids', 'attic', 'flat'] as const)[id % 4];
  const w = kind === 'flat' ? 9 : 8, d = kind === 'attic' ? 5.5 : 6.5;
  const items: Furniture[] = [];
  /** At (x, z) measured from the back left corner. */
  const put = (shape: string, x: number, z: number, fw: number, fd: number, h: number, color: number, act?: Act, solid = true) =>
    items.push({ shape, x: x - w / 2, z: z - d / 2, w: fw, d: fd, h, color, act, solid });
  const c1 = pick(COLORS), c2 = pick(COLORS), wood = 0x8a5a36;
  put('mat', w / 2, d - 0.35, 1.2, 0.6, 0.02, 0x6b5a45, 'exit', false);
  if (kind === 'shop') {
    put('counter', w / 2, 1.5, 3, 0.7, 1, wood);
    put('person', w / 2, 0.7, 0.6, 0.6, 1.7, c1, 'shop');
    for (const x of [0.5, w - 0.5]) put('rack', x, 2.8, 0.6, 2.4, 1.6, c2);
    put('rug', w / 2, 3.6, 3, 2, 0.02, c2, undefined, false);
  } else {
    put('person', w - 1.2, d - 2, 0.6, 0.6, 1.7, c2, 'resident');
    put('rug', w / 2, d / 2 + 0.3, 2.6 + rand(), 2, 0.02, c2, undefined, false);
    put('lamp', 0.45, d - 1, 0.5, 0.5, 1.6, 0xfff2a8, 'lamp');
    const flip = rand() < 0.5;
    const side = (x: number) => (flip ? w - x : x);
    if (kind === 'living' || kind === 'flat') {
      put('sofa', side(1.8), 1, 2.4, 1, 0.55, c1, 'sofa');
      put('tv', side(1.8), d - 2.6, 0.4, 1.4, 1, 0x1d1f22, 'tv');
      put('fridge', side(w - 0.7), 0.7, 0.9, 0.9, 1.9, 0xf2f2f2, 'fridge');
      put('table', side(w - 2), 2.3, 1.4, 1, 0.75, wood, 'table');
      put(kind === 'flat' ? 'piano' : rand() < 0.5 ? 'piano' : 'cupboard', side(w / 2 + 0.3), 0.55, 1.6, 0.7, 1.2, kind === 'flat' ? 0x1d1f22 : wood, undefined);
      items[items.length - 1].act = items[items.length - 1].shape === 'piano' ? 'piano' : 'cupboard';
      if (kind === 'flat') put('cupboard', side(0.5), 2.8, 0.7, 1.4, 1.5, wood, 'cupboard');
    } else {
      put('bed', side(1.3), 1.4, 1.8, 2.4, 0.5, c1, 'bed');
      put('cupboard', side(w - 0.8), 0.55, 1.4, 0.7, 1.7, wood, 'cupboard');
      if (kind === 'attic') put('piano', side(w / 2 + 0.3), 0.55, 1.6, 0.7, 1.2, 0x1d1f22, 'piano');
      else put('tv', side(w - 0.45), d / 2, 0.4, 1.2, 1, 0x1d1f22, 'tv');
      put('table', side(w / 2 + 1.2), d / 2 - 0.6, 1, 0.8, 0.6, wood, 'table');
    }
    if (rand() < 0.75 || kind === 'kids') put('cat', side(2.9), d - 1.4, 0.5, 0.35, 0.4, pick([0xd9a07a, 0x4a4a4a, 0xf2efe6]), 'cat', false);
  }
  return { kind, w, d, floor: pick(FLOORS), wall: pick(WALLS), items };
}

export const BODY = 0.3;
/** Moves about the room, sliding along furniture and walls. */
export function step(room: Room, x: number, z: number, dx: number, dz: number): [number, number] {
  const free = (a: number, b: number) =>
    Math.abs(a) <= room.w / 2 - BODY && Math.abs(b) <= room.d / 2 - BODY && !room.items.some((f) => f.solid && Math.abs(a - f.x) < f.w / 2 + BODY && Math.abs(b - f.z) < f.d / 2 + BODY);
  if (free(x + dx, z)) x += dx;
  if (free(x, z + dz)) z += dz;
  return [x, z];
}
/** Where you stand on coming in. */
export const entry = (room: Room): [number, number] => [0, room.d / 2 - 0.9];
/** How far from a thing (its edge) you are. */
export const reach = (f: Furniture, x: number, z: number) => Math.hypot(Math.max(0, Math.abs(x - f.x) - f.w / 2), Math.max(0, Math.abs(z - f.z) - f.d / 2));

const SHOP_HALF = 3.5; // m: half the width of a shop front
/** Doors that open are never closer together than this (m). */
const APART = 24;

/**
 * The doors that open: a wall spot you can walk straight to from a path or from the pavement of a
 * street with houses. Worked out bit by bit where you are; a door that is there stays there.
 * Shops have their own fixed doors.
 */
export class Doorways {
  readonly shops: Doorway[] = [];
  private spots: Pt[];
  private asked = new Set<number>();
  private open: Doorway[] = [];
  /** Did the last look around find everything? */
  complete = true;

  /** blocked: something stands in front of the door here. */
  constructor(private map: MapData, private doors: Doors, nodes: Pt[], private blocked: (x: number, z: number) => boolean = () => false) {
    this.spots = [...nodes, ...pavements(map)];
    SHOPS.forEach((s, i) => {
      const near = this.spots.map((p, k) => [Math.hypot(p[0] - s.near[0], p[1] - s.near[1]), k]).sort((a, b) => a[0] - b[0]);
      for (const [, k] of near) {
        const d = this.wide(this.at(this.spots[k]));
        if (d) return void this.shops.push({ ...d, id: -1 - i, shop: i });
      }
    });
  }

  private at(p: Pt): Doorway | null {
    const wall = this.doors.near(p[0], p[1]);
    if (!wall) return null;
    const d = Math.hypot(p[0] - wall[0], p[1] - wall[1]);
    if (d < 0.2) return null;
    const ux = (p[0] - wall[0]) / d, uz = (p[1] - wall[1]) / d;
    const inside: Pt = [wall[0] - ux * 0.9, wall[1] - uz * 0.9];
    const id = this.map.buildings.findIndex((b) => Math.abs(b.pts[0][0] - inside[0]) < 150 && Math.abs(b.pts[0][1] - inside[1]) < 150 && pointInPolygon(inside[0], inside[1], b.pts));
    return id < 0 ? null : { id, wall, out: [wall[0] + ux * 0.7, wall[1] + uz * 0.7] };
  }

  /** A shop needs a straight wall of some length: the same door, far enough from the corners. */
  private wide(d: Doorway | null): Doorway | null {
    if (!d) return null;
    const pts = this.map.buildings[d.id].pts, [ux, uz] = [(d.out[0] - d.wall[0]) / 0.7, (d.out[1] - d.wall[1]) / 0.7];
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[i + 1], len = Math.hypot(bx - ax, bz - az);
      if (len < 2 * SHOP_HALF) continue;
      const tx = (bx - ax) / len, tz = (bz - az) / len, s = (d.wall[0] - ax) * tx + (d.wall[1] - az) * tz;
      if (s < 0 || s > len || Math.abs((d.wall[0] - ax) * tz - (d.wall[1] - az) * tx) > 1) continue;
      const side = ux * -tz + uz * tx > 0 ? 1 : -1, nx = -tz * side, nz = tx * side, at = Math.max(SHOP_HALF, Math.min(len - SHOP_HALF, s));
      const wall: Pt = [ax + tx * at + nx * 0.35, az + tz * at + nz * 0.35], out: Pt = [wall[0] + nx * 0.7, wall[1] + nz * 0.7];
      return this.blocked(out[0], out[1]) ? null : { ...d, wall, out };
    }
    return null;
  }

  /** All doors within the radius; with `ms`, stops looking for new ones after that long. */
  near(x: number, z: number, radius: number, ms = Infinity): Doorway[] {
    this.complete = true;
    const until = performance.now() + ms;
    for (let i = 0; i < this.spots.length; i++) {
      const p = this.spots[i];
      if (Math.abs(p[0] - x) > radius || Math.abs(p[1] - z) > radius || this.asked.has(i)) continue;
      if (performance.now() > until) {
        this.complete = false;
        break;
      }
      this.asked.add(i);
      if (this.open.some((o) => Math.hypot(o.out[0] - p[0], o.out[1] - p[1]) < APART / 3)) continue;
      const d = this.at(p);
      if (d && !this.blocked(d.out[0], d.out[1]) && ![...this.shops, ...this.open].some((o) => Math.hypot(o.out[0] - d.out[0], o.out[1] - d.out[1]) < APART)) this.open.push(d);
    }
    return [...this.shops, ...this.open].filter((d) => Math.hypot(d.out[0] - x, d.out[1] - z) < radius);
  }
}

/** Spots on both pavements of the streets where people live, every 10 m. */
function pavements(map: MapData): Pt[] {
  const out: Pt[] = [];
  for (const r of map.roads) {
    if (!r.drivable || r.tunnel || !['residential', 'living_street', 'unclassified', 'service'].includes(r.kind)) continue;
    for (let i = 0; i < r.pts.length - 1; i++) {
      const [ax, az] = r.pts[i], [bx, bz] = r.pts[i + 1], len = Math.hypot(bx - ax, bz - az), off = r.width / 2 + 0.7;
      for (let s = Math.min(5, len / 2); s < len; s += 10) {
        const x = ax + ((bx - ax) * s) / len, z = az + ((bz - az) * s) / len, nx = (-(bz - az) / len) * off, nz = ((bx - ax) / len) * off;
        out.push([x + nx, z + nz], [x - nx, z - nz]);
      }
    }
  }
  return out;
}
