// Going inside: which buildings have a door that opens, and what the rooms look like. Which home it
// is goes by the door's place (homes.ts); details by the building's number, so a house never changes.
import type { MapData, Pt } from './mapData';
import { pointInPolygon } from './scenery';
import type { Doors } from './doors';
import { HOMES, homeAt } from './homes';

export type Act = 'sofa' | 'bed' | 'lamp' | 'fridge' | 'cat' | 'cupboard' | 'table' | 'resident' | 'exit' | 'shop' | 'star' | 'spot';
/** n: which one (of the places to look, or the instruments). */
export interface Furniture { act?: Act; shape: string; x: number; z: number; w: number; d: number; h: number; color: number; solid: boolean; n?: number }
/** home: its number in HOMES, -1 for a shop. */
export interface Room { home: number; w: number; d: number; floor: number; wall: number; items: Furniture[] }

export interface Doorway {
  /** The building (index in the map), or -1 - n for shop n. */
  id: number;
  /** On the wall, and just outside it where you stand. */
  wall: Pt;
  out: Pt;
  shop?: number;
}
/** Which home is behind this door (-1: a shop). */
export const homeOf = (d: Doorway) => (d.shop !== undefined ? -1 : homeAt(d.wall));

export const SHOPS = [
  { name: 'Hoed & Zo', near: [-560, -132] as Pt },
  { name: 'Gekke Gerrit', near: [-657, -321] as Pt },
  { name: 'Schoentje Boem', near: [334, 12] as Pt },
];

const COLORS = [0xd94a3a, 0x2f7fd8, 0xf2c14e, 0x43a75b, 0x8e5bd1, 0xff8a3d, 0x4fc1c9, 0xff5d8f];

type Line = [shape: string, x: number, z: number, w: number, d: number, h: number, color: number, act?: Act, n?: number];
const WOOD = 0x8a5a36;
/** What stands where, measured from the middle of the room; the door mat is at the front. Things
 *  whose name starts with ~ are flat or hang on the wall: you walk past them. */
const LAYOUTS: Record<string, { w: number; d: number; items: Line[] }> = {
  pancake: { w: 8, d: 6.5, items: [
    ['stove', 0, -2.7, 1.8, 0.9, 0.95, 0xf2f2f2, 'star'], ['fridge', -1.9, -2.7, 0.9, 0.9, 1.9, 0xffd0d8, 'fridge'], ['cupboard', 2.4, -2.85, 1.5, 0.7, 1.7, WOOD, 'cupboard'],
    ['table', 2.4, 0.4, 1.6, 1.1, 0.75, WOOD, 'table'], ['sofa', -2.8, 0.3, 2, 1, 0.55, 0xd94a3a, 'sofa'], ['~rug', 0, 0.9, 2.6, 1.8, 0.02, 0xff8a3d], ['~curtains', 0, -3.2, 2.4, 0.1, 1.6, 0xff5a4e], ['resident', 1.1, -1.6, 0.6, 0.6, 1.7, 0]] },
  music: { w: 9, d: 6.5, items: [
    ['piano', -3, -2.7, 1.8, 0.8, 1.2, 0x1d1f22, 'star', 0], ['drums', 0, -2.4, 1.7, 1.2, 1, 0xe5483c, 'star', 1], ['guitar', 2.6, -2.7, 0.8, 0.6, 1.5, 0xff8a3d, 'star', 2],
    ['speaker', 3.9, -2.7, 0.8, 0.8, 1.9, 0x1d1f22], ['speaker', -4.05, 0.2, 0.7, 0.8, 1.6, 0x1d1f22], ['sofa', 3, 1, 2, 1, 0.55, 0x8e5bd1, 'sofa'], ['~rug', 0, 0.4, 3.4, 2.2, 0.02, 0xf2c14e], ['resident', -1.5, -2.85, 0.6, 0.6, 1.7, 0]] },
  inventor: { w: 9, d: 7, items: [
    ['machine', 0, -2.6, 3.4, 1.3, 2.4, 0x7a88a0, 'star'], ['bench', -3.6, -0.6, 0.9, 2.4, 0.8, WOOD], ['barrel', 3.8, -2.8, 0.8, 0.8, 1, 0x3ecf6a], ['barrel', 3.8, -1.8, 0.8, 0.8, 1, 0xff7a2e],
    ['cupboard', 3.9, 0.6, 0.7, 1.5, 1.7, 0x55606e, 'cupboard'], ['~gears', -3, -3.4, 1.6, 0.1, 1.6, 0xffc92e], ['~gears', 3, -3.4, 1.6, 0.1, 1.6, 0xff7a2e], ['lamp', -3.9, 1.6, 0.5, 0.5, 1.6, 0xfff2a8, 'lamp'], ['resident', 2.3, -1.4, 0.6, 0.6, 1.7, 0]] },
  gamer: { w: 7.5, d: 6, items: [
    ['bigtv', 0, -2.6, 3, 0.6, 2, 0x14162a, 'star'], ['cabinet', -3, -2.3, 0.9, 0.9, 2, 0xff2f9f], ['cabinet', 3, -2.3, 0.9, 0.9, 2, 0x35d0c8], ['beanbag', -1.4, 0.2, 1.1, 1, 0.5, 0xff4f6d, 'sofa'], ['beanbag', 1.4, 0.2, 1.1, 1, 0.5, 0x3ecf6a, 'sofa'],
    ['fridge', 3.2, 0, 0.8, 0.9, 1.7, 0x35d0c8, 'fridge'], ['~rug', 0, 0.2, 5, 2, 0.02, 0x7f5bff], ['resident', -2.6, -0.7, 0.6, 0.6, 1.7, 0]] },
  cats: { w: 9, d: 7, items: [
    ['cupboard', -3.4, -3, 1.6, 0.8, 1.7, 0xffffff, 'spot', 0], ['sofa', 0, -2.6, 2.4, 1, 0.55, 0xff8ac4, 'spot', 1], ['cattree', 3.4, -2.7, 1, 1, 2.2, 0xe0b080, 'spot', 2], ['box', -3.7, 0, 0.9, 0.9, 0.7, 0xc98a52, 'spot', 3],
    ['basket', 3.7, 0, 1, 0.9, 0.5, 0xd9a07a, 'spot', 4], ['plant', -2, 1.9, 0.7, 0.7, 1.3, 0x3ecf6a, 'spot', 5], ['bed', 1.6, -0.2, 1.2, 1.3, 0.45, 0xa463f2, 'spot', 6], ['~rug', -0.8, 0.4, 2.2, 1.8, 0.02, 0xffffff], ['~paws', 1.5, -3.4, 2, 0.1, 1, 0xff5d8f], ['resident', -1.9, -1.3, 0.6, 0.6, 1.7, 0]] },
  disco: { w: 8.5, d: 7, items: [
    ['booth', 0, -2.8, 2.4, 0.8, 1.1, 0xff2f9f, 'star'], ['speaker', -3.4, -2.8, 1, 0.9, 2.2, 0x14162a], ['speaker', 3.4, -2.8, 1, 0.9, 2.2, 0x14162a], ['~dancefloor', 0, 0, 5, 3.4, 0.04, 0xffffff], ['~ball', 0, -0.4, 0.8, 0.8, 0.8, 0xe8f0ff], ['table', 3.7, 1.2, 0.8, 1.2, 0.8, 0x35d0c8, 'fridge'], ['resident', 0, -1.5, 0.6, 0.6, 1.7, 0]] },
  painter: { w: 8.5, d: 6, items: [
    ['easel', 0, -2.2, 1.7, 0.7, 2.1, WOOD, 'star'], ['statue', -3.4, -2.3, 0.9, 0.9, 2, 0xf4f6ff], ['bucket', 1.5, -2.5, 0.45, 0.45, 0.5, 0xff4f6d], ['bucket', 2.1, -2.4, 0.45, 0.45, 0.5, 0x2f8fff], ['bucket', 1.8, -1.9, 0.45, 0.45, 0.5, 0xffb300], ['table', 3.5, -0.2, 1, 1.6, 0.8, 0xffffff, 'table'],
    ['~picture', -2.1, -2.95, 1.1, 0.1, 1, 0xffb300], ['~picture', 2.6, -2.95, 1.1, 0.1, 0.9, 0x22b573], ['~splats', 0, 0.6, 5, 2.6, 0.02, 0x9a5ae0], ['sofa', -3.2, 0.7, 1.6, 1, 0.55, 0x2f8fff, 'sofa'], ['resident', -1.7, -1.2, 0.6, 0.6, 1.7, 0]] },
  magic: { w: 8, d: 6.5, items: [
    ['cups', 0, -1.9, 2.4, 0.9, 0.9, 0x7a2a9a, 'star'], ['~curtains', 0, -3.15, 6, 0.1, 2.8, 0xd9233a], ['hat', -3, -2.3, 1, 1, 0.9, 0x1d1f22], ['starbox', 3, -2.3, 1.1, 1, 2.1, 0x2f3fb0, 'cupboard'], ['~stars', 0, 0.6, 4, 2.4, 0.02, 0xffd23b], ['sofa', -3, 0.8, 1.6, 1, 0.55, 0xffb300, 'sofa'], ['resident', 1.8, -2.5, 0.6, 0.6, 1.7, 0]] },
  pirate: { w: 9, d: 6.5, items: [
    ['barrel', -3.7, -2.5, 0.9, 0.9, 1.1, 0xb8764a, 'spot', 0], ['wheel', -1.2, -2.7, 1.3, 0.6, 1.8, 0xc98a52, 'spot', 1], ['globe', 3.8, -2.5, 0.8, 0.8, 1.3, 0x2f8fff, 'spot', 2], ['parrot', 3.7, 0.7, 0.8, 0.8, 1.6, 0x22b573, 'spot', 3], ['chest', 1.4, -2.5, 1.4, 0.9, 0.8, 0x9a5a2a, 'spot', 4],
    ['hammock', -3.4, 0.4, 1.2, 2.2, 0.6, 0xff5a4e, 'bed'], ['~sail', 0, -3.15, 3, 0.1, 1.4, 0x1d1f22], ['~rug', 0.6, 0.5, 2.6, 1.8, 0.02, 0xd8b070], ['resident', 0, -1.2, 0.6, 0.6, 1.7, 0]] },
  ghost: { w: 9, d: 7, items: [
    ['lamp', -4, -2.9, 0.5, 0.5, 1.6, 0xfff2a8, 'spot', 0], ['lamp', 0, -3, 0.5, 0.5, 1.6, 0xffd0a0, 'spot', 1], ['lamp', 4, -2.9, 0.5, 0.5, 1.6, 0xb0ffd0, 'spot', 2], ['lamp', 4, 1.4, 0.5, 0.5, 1.6, 0xffc0e8, 'spot', 3], ['lamp', -4, 1.4, 0.5, 0.5, 1.6, 0xc0d8ff, 'spot', 4],
    ['clock', -2, -3, 0.8, 0.7, 2.2, 0x4a3326], ['bed', 2.2, -2, 1.6, 2, 0.5, 0x6a4a9a, 'bed'], ['cupboard', -4, -0.6, 0.8, 1.4, 1.8, 0x4a3326, 'cupboard'], ['~web', 3.4, -3.4, 1.6, 0.1, 1.6, 0xffffff], ['~rug', 0, 0.2, 3, 2, 0.02, 0x8a2a4a], ['resident', 0.9, 1, 0.6, 0.6, 1.7, 0]] },
  jungle: { w: 9, d: 7, items: [
    ['sprout', -3.6, -2.7, 0.9, 0.9, 0.6, 0xe8683a, 'spot', 0], ['sprout', -1.2, -2.8, 0.9, 0.9, 0.6, 0xff4f6d, 'spot', 1], ['sprout', 1.4, -2.8, 0.9, 0.9, 0.6, 0x2f8fff, 'spot', 2], ['sprout', 3.7, -1.4, 0.9, 0.9, 0.6, 0xffb300, 'spot', 3], ['sprout', -3.8, 0.5, 0.9, 0.9, 0.6, 0xa463f2, 'spot', 4],
    ['pond', 1.7, 0.2, 2, 1.4, 0.15, 0x4fc1e9], ['~vines', 0, -3.4, 8, 0.1, 2.4, 0x2f9a4a], ['palm', 3.9, 1.8, 0.6, 0.6, 2.4, 0x3fbf5a], ['resident', -0.9, 0.3, 0.6, 0.6, 1.7, 0]] },
  aquarium: { w: 9, d: 6, items: [
    ['tank', 0, -2.4, 6, 1, 2.3, 0x4fc1e9, 'star'], ['cupboard', -4, -0.5, 0.8, 1.3, 1.3, 0x1f7fc8, 'cupboard'], ['pond', 3.4, 0.6, 1.7, 1.5, 0.3, 0x4fc1e9], ['~shells', -1.6, 0.6, 3, 2, 0.02, 0xffd0a0], ['sofa', -2.9, 1.2, 1.8, 0.9, 0.5, 0x1f9fe8, 'sofa'], ['resident', 3.8, -1.9, 0.6, 0.6, 1.7, 0]] },
  upside: { w: 9, d: 6, items: [
    ['~bell', -3.4, -1.6, 0.9, 0.9, 2, 0xff4f6d, 'spot', 0], ['~bell', -1.7, -1.6, 0.9, 0.9, 2, 0xffb300, 'spot', 1], ['~bell', 0, -1.6, 0.9, 0.9, 2, 0x22b573, 'spot', 2], ['~bell', 1.7, -1.6, 0.9, 0.9, 2, 0x2f8fff, 'spot', 3], ['~bell', 3.4, -1.6, 0.9, 0.9, 2, 0x9a5ae0, 'spot', 4],
    ['~!sofa', -2.8, -2.5, 2.2, 0.9, 0.55, 0xff5d8f], ['~!table', 0, -2.4, 1.6, 0.9, 0.75, WOOD], ['~!bed', 2.9, -2.4, 1.6, 1, 0.5, 0x2f8fff], ['uplamp', 0, 0.3, 0.7, 0.7, 1.1, 0xfff2a8], ['~!picture', -1.2, -2.95, 0.9, 0.1, 0.8, 0x22b573], ['resident', 3, 0.7, 0.6, 0.6, 1.7, 0]] },
  giant: { w: 11, d: 7.5, items: [
    ['bigchair', -3.6, -2.2, 2.6, 2.2, 4, 0xe5483c], ['shoe', 2.8, -2.6, 2.8, 1.3, 1.3, 0x3a6ad0], ['mug', 0.1, -2.8, 1.4, 1.4, 1.7, 0xffffff], ['cheese', 3.9, 0.6, 1.5, 1.4, 1, 0xf5c518], ['bigball', -4, 1.5, 1.4, 1.4, 1.4, 0xff4f6d], ['~rug', 0.4, 0.6, 4, 2.4, 0.03, 0x8e5bd1], ['resident', -1.3, -2.6, 0.9, 0.9, 1.7, 0]] },
  party: { w: 8, d: 6.5, items: [
    ['birthday', 0, -2, 2.2, 1.1, 0.8, 0xff8ac4, 'star'], ['balloons', -3.4, -2.6, 0.7, 0.7, 2.4, 0xff4f6d], ['balloons', 3.4, -2.6, 0.7, 0.7, 2.4, 0x2f8fff], ['~bunting', 0, -3.15, 7, 0.1, 0.5, 0xffd23b], ['gifts', 3.3, 0, 1.1, 1.1, 0.9, 0x22b573, 'cupboard'], ['sofa', -3, 0.4, 1.8, 1, 0.55, 0xffb300, 'sofa'], ['~confetti', 0, 0.6, 5, 2.6, 0.02, 0xff4f6d], ['resident', 1.7, -2.4, 0.6, 0.6, 1.7, 0]] },
  bakery: { w: 8, d: 6, items: [
    ['cakestand', 0, -1.8, 1.8, 1, 0.8, 0xffffff, 'star'], ['oven', -2.8, -2.5, 1.5, 0.8, 1.8, 0x55606e], ['shelf', 2.8, -2.6, 2, 0.6, 1.9, WOOD, 'fridge'], ['table', 3, 0.4, 1.4, 1, 0.8, 0xffd0e2, 'table'], ['sack', -3.4, -0.6, 0.7, 0.7, 0.8, 0xf0e6d0], ['sack', -3.3, 0.3, 0.7, 0.7, 0.7, 0xe6d8b8], ['~checks', 0, 0.4, 4, 2.4, 0.02, 0xff8ac4], ['resident', -1.5, -1.6, 0.6, 0.6, 1.7, 0]] },
};
/** The three shops: hats, shirts, shoes. */
const SHOP_ROOMS: { w: number; d: number; floor: number; wall: number; items: Line[] }[] = [
  { w: 8, d: 6.5, floor: 0x5a3aa0, wall: 0xffe08a, items: [['counter', 0, -1.8, 2.4, 0.7, 1, 0x7a4fe0], ['hats', -3.4, -1.6, 0.8, 2.2, 1.7, 0xffd23b], ['hats', 3.4, -1.6, 0.8, 2.2, 1.7, 0xffd23b], ['tophat', -2.8, 1.4, 1.2, 1.2, 1.2, 0x1d1f22], ['~curtains', 0, -3.15, 5, 0.1, 2.6, 0x7a4fe0], ['~stars', 0, 0.8, 3.4, 2, 0.02, 0xffd23b]] },
  { w: 9.5, d: 6, floor: 0xffffff, wall: 0xff8fc0, items: [['counter', 3, -1.7, 2.4, 0.7, 1, 0x35d0c8], ['rack', -3.9, -0.7, 0.6, 2.6, 1.6, 0], ['rack', -2.2, -0.7, 0.6, 2.6, 1.6, 0], ['mirror', -0.2, -2.6, 1.3, 0.3, 2.2, 0xbfeaff], ['~checks', 0.8, 0.8, 5, 2.4, 0.02, 0x35d0c8], ['~bunting', 0, -2.9, 8, 0.1, 0.5, 0xffd23b]] },
  { w: 7, d: 7, floor: 0xf0cf98, wall: 0x6ac0f0, items: [['counter', -2, -2.2, 2, 0.7, 1, 0x1f9fe8], ['shoes', 2.9, -1.4, 0.8, 3, 1.7, 0xffffff], ['shoe', 1.2, 1, 1.5, 0.8, 0.8, 0xff5a4e], ['bench', -2.8, 1, 0.8, 1.8, 0.45, WOOD], ['~rug', -0.6, 0.6, 2.4, 2.6, 0.02, 0xffe14a], ['~picture', 0.6, -3.45, 1.2, 0.1, 1, 0xffb300]] },
];

/** The room behind a door: `id` is the building (or -1 - n for shop n), `home` which kind of home. */
export function roomFor(id: number, home = Math.abs(id) % HOMES.length): Room {
  let seed = (Math.abs(id) * 7919 + 17) % 2147483647;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const shop = id < 0 ? SHOP_ROOMS[(-1 - id) % 3] : null, look = shop ?? HOMES[home], plan = shop ?? LAYOUTS[HOMES[home].id];
  const flip = !shop && rand() < 0.5 ? -1 : 1; // the same home, but not the same house
  const { w, d } = plan;
  const items: Furniture[] = [{ shape: 'mat', act: 'exit', x: 0, z: d / 2 - 0.35, w: 1.2, d: 0.6, h: 0.02, color: 0x6b5a45, solid: false }];
  for (const [shape, x, z, fw, fd, h, color, act, n] of plan.items) {
    const flat = shape.startsWith('~'), who = shape === 'resident';
    items.push({ shape: who ? 'person' : flat ? shape.slice(1) : shape, x: x * flip, z, w: fw, d: fd, h, color, act: who ? 'resident' : act, n, solid: !flat });
  }
  if (shop) {
    const c = items.find((f) => f.shape === 'counter')!;
    items.push({ shape: 'person', x: c.x, z: c.z - 0.75, w: 0.6, d: 0.6, h: 1.7, color: COLORS[-1 - id], act: 'shop', solid: true });
  }
  return { home: shop ? -1 : home, w, d, floor: look.floor, wall: look.wall, items };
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
