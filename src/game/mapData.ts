// Types for public/data/overvecht.json (made by scripts/fetch-osm.mjs).
// Coordinates are metres from the map centre: [x east, z south].
export type Pt = [number, number];
export interface Road { name: string; kind: string; drivable: boolean; width: number; lanes: number; oneway?: boolean; bridge?: boolean; tunnel?: boolean; pts: Pt[] }
export interface Building {
  h: number; // typical roof height above ground (m)
  type: string;
  year?: number; // year built (3D BAG)
  floors?: number;
  eave?: number; // pitched roofs: wall height and ridge height
  ridge?: number;
  color?: string;
  roof?: string;
  roofColor?: number; // measured from the aerial photo
  facade?: [number, number, number]; // wall colour, accent colour, accent share (Mapillary street photos)
  church?: 'church' | 'mosque';
  look?: string; // façade style chosen from Street View for this street (streetLooks.ts)
  lookWall?: number; // and its wall colour
  lod?: [number, number, number, number, number]; // 3D shape: vertex start, count, index start, wall indices, roof indices
  pts: Pt[];
}
/** A jump ramp: centre, direction of travel up the ramp (yaw, radians, 0 = +x), size. */
/** water: jump over water; roof: drive up onto a roof; kick: steep kicker to jump onto a roof (roofH = that roof). */
// kind 'rail': on top of the railway dyke (y = its base height).
// jump: a free-standing kicker on open ground (land on the grass); gap: take-off ramp of a pair,
// land: its landing ramp (yaw points back at the take-off, so you land on the down slope).
// extra: placed by scripts/place-extra-stunts.ts (removed and placed again when it runs).
export interface Ramp { x: number; z: number; yaw: number; len: number; h: number; w: number; kind: 'water' | 'roof' | 'kick' | 'rail' | 'jump' | 'gap' | 'land'; roofH?: number; y?: number; build?: string; extra?: boolean }
/** A loop: (x, z) is the bottom where the car enters, yaw the direction of the loop, r its radius, d how far sideways it comes out. */
export interface Loop { x: number; z: number; yaw: number; r: number; d: number; y?: number; build?: string; extra?: boolean }
/** An elevated Hot Wheels track: path pieces (3D polylines, x/y/z) and loops in driving order.
 *  `through` lists buildings it drives through (index into buildings, and the track height there). */
export interface Track {
  id: string;
  name: string;
  // bank: optional roll angle per path point (radians, + = leaning into a right-hand bend)
  parts: ({ kind: 'path'; pts: [number, number, number][]; bank?: number[] } | { kind: 'loop'; loop: Loop })[];
  through: { b: number; y: number }[];
  over?: number[]; // buildings whose roof it runs across on a deck (no posts inside them)
  sky?: boolean; // high above the city: no posts (skyTracks.ts)
  free?: boolean; // there from the start (not built in the city builder)
}
export interface CityTree { p: Pt; genus: string; species: string; year: number }
export interface MapData {
  center: { lat: number; lon: number };
  roads: Road[];
  buildings: Building[];
  water: { pts: Pt[] }[];
  waterways: { width: number; pts: Pt[] }[];
  rails: { pts: Pt[]; bridge?: boolean }[];
  playgrounds: { name: string; water?: boolean; pts: Pt[] }[];
  hedges?: { pts: Pt[]; h: number }[]; // OSM barrier=hedge
  shrubs?: { pts: Pt[]; flowers?: boolean }[]; // OSM shrubbery / flower beds
  ramps?: Ramp[]; // jump ramps (scripts/place-ramps.ts)
  loops?: Loop[]; // Hot Wheels loops (scripts/place-ramps.ts)
  tracks?: Track[]; // long elevated tracks (scripts/place-tracks.ts); `build` ids: built in the game
  green: { pts: Pt[] }[];
  woods: { pts: Pt[] }[];
  trees: Pt[];
  treeRows: { pts: Pt[] }[];
  cityTrees?: CityTree[];
  stations: { name: string; p: Pt }[];
  lodInfo?: { positions: number; indices: number };
  /** Real 3D building shapes (3D BAG LoD2.2), loaded from buildings3d.bin. */
  lod3d?: { pos: Int16Array; idx: Uint16Array };
}

export const MAP_HALF_SIZE = 750;

export async function loadMap(): Promise<MapData> {
  const get = (file: string) => fetch(`${import.meta.env.BASE_URL}data/${file}`);
  // (Both at once: the map always comes with the 3D buildings.)
  const [map, buf]: [MapData, ArrayBuffer | null] = await Promise.all([
    get('overvecht.json').then((r) => r.json()),
    get('buildings3d.bin').then((r) => (r.ok ? r.arrayBuffer() : null)),
  ]);
  if (map.lodInfo && buf) {
    map.lod3d = {
      pos: new Int16Array(buf, 0, map.lodInfo.positions),
      idx: new Uint16Array(buf, map.lodInfo.positions * 2, map.lodInfo.indices),
    };
  }
  return map;
}

/** Nearest point on any matching road. Returns the road, the point and the segment direction. */
export function nearestRoad(map: MapData, x: number, z: number, filter: (r: Road) => boolean = (r) => r.drivable) {
  let best = { dist2: Infinity, road: null as Road | null, x: 0, z: 0, dirX: 1, dirZ: 0 };
  for (const road of map.roads) {
    if (!filter(road)) continue;
    const p = road.pts;
    for (let i = 0; i < p.length - 1; i++) {
      const [ax, az] = p[i];
      const [bx, bz] = p[i + 1];
      const dx = bx - ax, dz = bz - az;
      const len2 = dx * dx + dz * dz || 1;
      const s = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / len2));
      const px = ax + dx * s, pz = az + dz * s;
      const d2 = (x - px) ** 2 + (z - pz) ** 2;
      if (d2 < best.dist2) {
        const len = Math.sqrt(len2);
        best = { dist2: d2, road, x: px, z: pz, dirX: dx / len, dirZ: dz / len };
      }
    }
  }
  return best;
}
