// Where people walk: the footpaths of the map plus the pavements on both sides of the streets.
// (Many streets with houses have no footpath of their own in the map data.)
import type { MapData, Pt, Road } from './mapData';
import type { Doors } from './doors';
import { RoadGraph } from './roadGraph';

const KINDS = ['residential', 'living_street', 'unclassified', 'tertiary'];
export const isPath = (r: Road) => !r.tunnel && ['footway', 'pedestrian', 'path'].includes(r.kind);
const LINK = 16; // m: the longest crossing between two pavements

export function strollGraph(map: MapData, doors: Doors): RoadGraph {
  const strips: Pt[][] = [];
  const round = (v: number) => Math.round(v * 10) / 10;
  for (const r of map.roads) {
    if (!KINDS.includes(r.kind) || r.tunnel || r.bridge) continue;
    for (const side of [-1, 1]) {
      let run: Pt[] = [];
      const end = () => (run.length > 1 && strips.push(run), (run = []));
      for (let i = 0; i < r.pts.length - 1; i++) {
        const [ax, az] = r.pts[i], [bx, bz] = r.pts[i + 1], len = Math.hypot(bx - ax, bz - az), n = Math.ceil(len / 13);
        if (len < 0.5) continue;
        const off = side * (r.width / 2 + 0.9), nx = (-(bz - az) / len) * off, nz = ((bx - ax) / len) * off;
        for (let s = i ? 1 : 0; s <= n; s++) {
          const p: Pt = [round(ax + ((bx - ax) * s) / n + nx), round(az + ((bz - az) * s) / n + nz)];
          const last = run[run.length - 1];
          const off = doors.offRoad(p[0], p[1], 0.3);
          if (off && last && doors.open(last[0], last[1], p[0], p[1], true)) {
            run.push(p);
            continue;
          }
          end();
          if (off && doors.open(p[0], p[1], p[0], p[1])) run.push(p);
        }
      }
      end();
    }
  }
  // Join the ends to other pavements and to footpaths: straight across, never through a wall.
  const cells = new Map<string, { p: Pt; of: number }[]>();
  const add = (p: Pt, of: number) => {
    const k = `${Math.floor(p[0] / LINK)},${Math.floor(p[1] / LINK)}`;
    (cells.get(k) ?? cells.set(k, []).get(k)!).push({ p, of });
  };
  strips.forEach((s, i) => s.forEach((p) => add(p, i)));
  map.roads.forEach((r, i) => isPath(r) && r.pts.forEach((p) => add(p, -1 - i)));
  const links: Pt[][] = [];
  strips.forEach((s, i) => {
    for (const p of [s[0], s[s.length - 1]]) {
      const near: { p: Pt; of: number; d: number }[] = [];
      for (let x = -1; x <= 1; x++)
        for (let z = -1; z <= 1; z++)
          for (const o of cells.get(`${Math.floor(p[0] / LINK) + x},${Math.floor(p[1] / LINK) + z}`) ?? []) {
            const d = Math.hypot(o.p[0] - p[0], o.p[1] - p[1]);
            if (o.of !== i && d < LINK) near.push({ ...o, d });
          }
      const to = new Set<number>();
      for (const o of near.sort((a, b) => a.d - b.d)) {
        if (to.size >= 3) break;
        if (to.has(o.of) || !doors.open(p[0], p[1], o.p[0], o.p[1], true)) continue;
        to.add(o.of);
        links.push([p, o.p]);
      }
    }
  });
  const extra = [...strips, ...links].filter((s) => s.length > 1).map((pts): Road => ({ name: '', kind: 'path', drivable: false, width: 1.5, lanes: 0, pts }));
  return new RoadGraph({ ...map, roads: [...map.roads, ...extra] }, false, isPath);
}
