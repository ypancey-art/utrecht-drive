// Where flying happens: the airfield, the helipads, the highest building with its lift and ladder,
// warm air, ring courses, balloons, photo spots, pie targets and roofs where a cat may be stuck.
// Everything has a fixed place; tests/flyPlaces.test.ts checks that it is free and can be reached.
import RAPIER from '@dimforge/rapier3d-compat';
import type { RoadGraph } from './roadGraph';
import { MAP_HALF_SIZE } from './mapData';
import { FIXED, groundAt, type Craft, type Lift } from './flight';
import { Walker } from './walker';

const rad = (deg: number) => (deg * Math.PI) / 180;

/** The meadow beside the railway: the one place with honest room for a runway. */
export const RUNWAY = { x: -590, z: 422, yaw: rad(-40), len: 150, w: 14 };
const onRunway = (along: number, side: number): [number, number] => [
  RUNWAY.x + Math.cos(RUNWAY.yaw) * along - Math.sin(RUNWAY.yaw) * side, RUNWAY.z + Math.sin(RUNWAY.yaw) * along + Math.cos(RUNWAY.yaw) * side,
];
/** The little control tower and the wind sock, beside the runway (city side). */
export const HUT = onRunway(-30, -17), SOCK = onRunway(10, -13);
export const PAD_R = 6;
/** Helipads: in the field by the station, in the north park and in the east. */
export const PADS: [number, number][] = [[100, 70], [-252, -324], [612, -144]];

/** The highest building of the map (60 m): of the railway. */
export const TOWER = {
  roof: 58, // the flat roof
  /** On the roof beside the glider rack. */
  rack: [-490, 508] as [number, number],
  lift: { x: -482.6, z: 516, inX: -487.5 }, // the cabin's middle, and where you step out on the roof
  ladder: { x: -484.65, z: 506, inX: -487.4 },
};

export interface Home { craft: Craft; x: number; y: number; z: number; heading: number }
const [px, pz] = onRunway(-64, 0);
/** Where each aircraft stands when nobody has it. The order is only used while playing. */
export const HOMES: Home[] = [
  { craft: 'plane', x: px, y: 0, z: pz, heading: RUNWAY.yaw },
  ...PADS.map(([x, z], i): Home => ({ craft: 'heli', x, y: 0, z, heading: [2.4, 0.6, 2.9][i] })),
  { craft: 'glider', x: TOWER.rack[0], y: TOWER.roof, z: TOWER.rack[1], heading: 0 },
];

// --- Warm air ---
export interface Thermal { x: number; z: number; r: number; top: number }
export const THERMALS: Thermal[] = [
  [-425, 492], [-330, 440], [-205, 380], [-126, 336], [-250, 205], [-66, 200], [30, 126], [-400, 235], [-545, 330],
].map(([x, z]) => ({ x, z, r: 17, top: 135 }));
const LIFT = 7;
export const lift: Lift = (x, y, z) => {
  let up = 0;
  for (const t of THERMALS) {
    const d = Math.hypot(t.x - x, t.z - z);
    if (d < t.r) up = Math.max(up, LIFT * Math.min(1, (t.r - d) / 4) * Math.max(0, Math.min(1, (t.top - y) / 20)));
  }
  return up;
};

// --- Ring courses: one for every kind of aircraft. The first ring starts the clock. ---
export interface Course { r: number; rings: [number, number, number][]; medals: [number, number, number] }
export const COURSES: Record<Craft, Course> = {
  plane: { r: 11, medals: [80, 95, 180], rings: [
    [-480, 32, 330], [-375, 42, 245], [-245, 46, 200], [-100, 46, 185], [35, 48, 125], [140, 50, 10], [150, 50, -130], [60, 48, -250], [-80, 46, -330], [-230, 44, -320], [-370, 44, -235], [-460, 42, -110], [-515, 38, 60], [-530, 32, 230],
  ] },
  heli: { r: 8, medals: [50, 70, 180], rings: [
    [92, 17, 30], [40, 22, -20], [-40, 22, -40], [-120, 24, 5], [-140, 22, 85], [-80, 22, 165], [10, 20, 150], [75, 14, 105],
  ] },
  glider: { r: 10, medals: [55, 70, 180], rings: [
    [-440, 55, 500], [-385, 54, 470], [-330, 52, 440], [-265, 58, 408], [-205, 52, 380], [-126, 52, 336], [-92, 56, 270], [-66, 50, 200], [-15, 48, 160],
  ] },
};

// --- Balloons to pop ---
export const BALLOONS: [number, number, number][] = [
  [-500, 45, 250], [-610, 30, 330], [-420, 60, 380], [-300, 50, 330], [-150, 40, 260], [-60, 35, 100], [60, 45, 60], [150, 55, 150], [300, 50, 0], [420, 45, 120],
  [560, 40, -40], [600, 55, -220], [450, 60, -350], [300, 45, -300], [160, 50, -420], [-20, 45, -450], [-160, 40, -300], [-300, 45, -400], [-450, 50, -250], [-560, 60, -60],
];
export const BALLOON_R = 5.5;

// --- Photo spots: things worth a picture; fly close, look at it, click. ---
export type PhotoId = 'tower' | 'duck' | 'windmill' | 'station' | 'cheese' | 'clog';
export const PHOTOS: { id: PhotoId; icon: string; x: number; y: number; z: number; nl: string; en: string }[] = [
  { id: 'tower', icon: '🏢', x: -493, y: 45, z: 505, nl: 'De hoogste flat', en: 'The highest building' },
  { id: 'duck', icon: '🦆', x: -55, y: 5, z: -462, nl: 'De reuzeneend', en: 'The giant duck' },
  { id: 'windmill', icon: '🌬️', x: -281, y: 8, z: -252, nl: 'De molen', en: 'The windmill' },
  { id: 'station', icon: '🚉', x: 291, y: 8, z: 76, nl: 'Het station', en: 'The station' },
  { id: 'cheese', icon: '🧀', x: -559, y: 3, z: -325, nl: 'De reuzenkaas', en: 'The giant cheese' },
  { id: 'clog', icon: '👞', x: 447, y: 3, z: -333, nl: 'De reuzenklomp', en: 'The giant clog' },
];
export const PHOTO_REACH = 85;
/** The photo you could take now: close enough, high enough, and it is in front of you. */
export function photoAt(x: number, y: number, z: number, heading: number) {
  return PHOTOS.find((p) => {
    const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz);
    return d < PHOTO_REACH && d > 8 && y > 9 && (dx * Math.cos(heading) + dz * Math.sin(heading)) / d > 0.72;
  }) ?? null;
}

// --- Pie targets painted on the grass ---
export const TARGET_R = 8;
export const TARGETS: [number, number][] = [[-204, -240], [-342, 654], [-546, 384], [-234, 180], [6, -42], [300, -378], [564, -558], [-108, -660]];
/** Points for a pie that lands `d` metres from the middle. */
export const pieScore = (d: number) => (d < 2.5 ? 3 : d < 5.2 ? 2 : d < TARGET_R + 1 ? 1 : 0);

// --- Flat roofs where a cat may be stuck (x, z; the height comes from the map) ---
export const CAT_ROOFS: [number, number][] = [[-516, 243], [-294, -195], [-177, 150], [90, -321], [15, -504], [219, 48], [297, -141], [453, -171], [-549, 549], [423, -516]];

/** Nothing else (flowers, benches, parked cars) goes here: x, z, how far to stay away. */
export const KEEP_CLEAR: [number, number, number][] = [
  ...Array.from({ length: 17 }, (_, i): [number, number, number] => [...onRunway(-80 + i * 10, 0), 9.5]),
  [...HUT, 5], [...SOCK, 2], ...PADS.map(([x, z]): [number, number, number] => [x, z, PAD_R + 5]),
  [TOWER.lift.x + 2, TOWER.lift.z, 5], [TOWER.ladder.x + 2, TOWER.ladder.z, 4],
  ...TARGETS.map(([x, z]): [number, number, number] => [x, z, TARGET_R + 1]),
];

type Wet = { contains(x: number, z: number): boolean };
/** Finds the place to come down near (x, z): on a footpath from which you can walk to the streets, dry, with
 *  room to stand and nothing overhead. Always finds one. */
export function safeLanding(world: RAPIER.World, paths: RoadGraph, roads: RoadGraph, water: Wet) {
  const size = new Map<number, number>();
  roads.pts.forEach((_, i) => size.set(roads.piece(i), (size.get(roads.piece(i)) ?? 0) + 1));
  const main = [...size].sort((a, b) => b[1] - a[1])[0][0];
  /** Straight across to a street of the big network: no wall and no water in between. */
  const street = (x: number, z: number) => {
    const i = roads.nearest(x, z);
    if (i < 0 || roads.piece(i) !== main) return false;
    const dx = roads.pts[i][0] - x, dz = roads.pts[i][1] - z, d = Math.hypot(dx, dz);
    if (d > 45) return false;
    for (let k = 1; k < d; k++) if (water.contains(x + (dx * k) / d, z + (dz * k) / d)) return false;
    return d < 0.5 || [0.5, 1.4].every((y) => !world.castRay(new RAPIER.Ray({ x, y, z }, { x: dx / d, y: 0, z: dz / d }), d, true, FIXED));
  };
  const good = (i: number) => {
    const [x, z] = paths.pts[i], E = MAP_HALF_SIZE - 20;
    if (Math.abs(x) > E || Math.abs(z) > E) return false;
    for (const [a, b] of [[0, 0], [2.5, 0], [-2.5, 0], [0, 2.5], [0, -2.5]]) if (water.contains(x + a, z + b) || groundAt(world, x + a, z + b, 260).y > 0.25) return false;
    return Walker.fits(world, x, 0, z) && street(x, z);
  };
  return (x: number, z: number): { x: number; y: number; z: number } => {
    const list = paths.pts.map((p, i) => [Math.hypot(p[0] - x, p[1] - z), i]).sort((a, b) => a[0] - b[0]);
    const i = (list.find(([, i]) => good(i)) ?? list[0])[1];
    return { x: paths.pts[i][0], y: 0, z: paths.pts[i][1] };
  };
}
