// Walks the real walker along the footpaths to a spot: the proof that somewhere can be reached.
import { Walker } from '../src/game/walker';
import type { RoadGraph } from '../src/game/roadGraph';
import type { gameWorld } from './world';

export function walkTo(w: Awaited<ReturnType<typeof gameWorld>>, g: RoadGraph, x: number, z: number): boolean {
  const goal = g.nearest(x, z);
  if (goal < 0 || Math.hypot(g.pts[goal][0] - x, g.pts[goal][1] - z) > 40) return false;
  // Start on the path at a place 30 to 90 m away.
  const starts = g.pts.map((_, i) => i).filter((i) => { const d = Math.hypot(g.pts[i][0] - x, g.pts[i][1] - z); return d > 30 && d < 90; });
  for (let k = 0; k < Math.min(8, starts.length); k++) {
    const path = [...g.route(starts[Math.floor((k * starts.length) / 8)], goal), [x, z] as [number, number]];
    if (path.length < 3) continue;
    const onStreet = (a: number, b: number) => w.scenery.grid.edgeDistance(a, b) <= 0.3;
    const walker = new Walker(w.world, path[0][0], 0, path[0][1], 0, w.water, onStreet);
    let j = 1;
    for (let i = 0; i < 60 * 90 && j < path.length; i++) {
      const dx = path[j][0] - walker.x, dz = path[j][1] - walker.z;
      if (Math.hypot(dx, dz) < 1) { j++; continue; }
      walker.heading = Math.atan2(dz, dx);
      walker.step(1 / 60, { move: 1, turn: 0, run: false, jump: false });
    }
    const done = j >= path.length && walker.y < 3;
    walker.dispose();
    if (done) return true;
  }
  return false;
}
