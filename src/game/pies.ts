// Pie fight rules: pies fly in an arc, land with a splat, and there are never too many about.

export const MAX_PIES = 16; // in the air
export const MAX_SPLATS = 24; // on walls and ground
export const STACK = 10;
export const ROUND = 75; // s
export const MAX_FIGHTERS = 8;
export const MIN_FIGHTERS = 5;
const G = 14, FLIGHT = 14; // m/s along the ground

export interface Pie { x: number; y: number; z: number; vx: number; vy: number; vz: number; t: number; from: unknown }
export interface Target { who: unknown; x: number; y: number; z: number; ducking?: boolean } // y = the feet

/**
 * A throw from (x, y, z). With a target close to where you look, the arc goes there (gentle help for
 * small hands); otherwise straight ahead.
 */
export function aim(x: number, y: number, z: number, heading: number, targets: Target[], from: unknown): Pie {
  let best: Target | null = null, score = 0.6; // radians off
  for (const o of targets) {
    const d = Math.hypot(o.x - x, o.z - z);
    let off = Math.atan2(o.z - z, o.x - x) - heading;
    off = Math.abs(Math.atan2(Math.sin(off), Math.cos(off)));
    if (d < 20 && d > 0.5 && off + d * 0.005 < score) (best = o), (score = off + d * 0.005);
  }
  const tx = best ? best.x : x + Math.cos(heading) * 10, tz = best ? best.z : z + Math.sin(heading) * 10;
  return toward(x, y, z, tx, best ? best.y + 1.2 : y - 1, tz, from);
}

export function toward(x: number, y: number, z: number, tx: number, ty: number, tz: number, from: unknown): Pie {
  const d = Math.hypot(tx - x, tz - z) || 0.1, t = Math.max(0.25, d / FLIGHT);
  return { x, y, z, vx: (tx - x) / t, vz: (tz - z) / t, vy: (ty - y) / t + (G * t) / 2, t: 0, from };
}

export class Pies {
  list: Pie[] = [];

  throw(p: Pie) {
    if (this.list.length >= MAX_PIES) this.list.shift();
    this.list.push(p);
  }

  /**
   * Flies everything on. wall: is something solid between two points? Each pie that stops is
   * reported once, with who it hit (null = the ground or a wall).
   */
  step(dt: number, targets: Target[], wall: (a: Pie, b: Pie) => boolean): { pie: Pie; hit: Target | null }[] {
    const landed: { pie: Pie; hit: Target | null }[] = [];
    for (const p of [...this.list]) {
      const before = { ...p };
      p.t += dt;
      p.vy -= G * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const hit = targets.find((o) => o.who !== p.from && Math.hypot(o.x - p.x, o.z - p.z) < 0.7 && p.y > o.y && p.y < o.y + (o.ducking ? 1 : 2)) ?? null;
      if (!hit && p.y > 0.05 && p.t < 3 && !wall(before, p)) continue;
      if (p.y < 0.05) p.y = 0.05;
      this.list.splice(this.list.indexOf(p), 1);
      landed.push({ pie: p, hit });
    }
    return landed;
  }
}
