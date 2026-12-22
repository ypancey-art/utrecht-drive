// Adds more free ramps to public/data/overvecht.json, keeping every existing one exactly where
// it is (rare eggs and tracks depend on them). Each new ramp stands off all streets and paths,
// has a free run-up and landing, and is test-driven with two cars and both bikes.
// (place-ramps.ts re-rolls from scratch: don't run that one any more.)
//   npx tsx scripts/add-ramps.ts
import { readFileSync, writeFileSync } from 'node:fs';
import type { Pt, Ramp } from '../src/game/mapData';
import { buildWorld, loadMapData, driveRamp, rampRunUp } from '../tests/world';
import { rampHulls } from '../src/art/rampMeshes';
import { EGGS } from '../src/game/eggs';
import { loopEntry } from '../src/game/loops';

const DATA = 'public/data/overvecht.json';
const TOTAL_FREE = 130;
const map = loadMapData();
const w = await buildWorld(map);
const { RAPIER, world, scenery } = w;

// ---- 1 m rasters
const H = 760, N = H * 2;
const idx = (x: number, z: number) => {
  const i = Math.floor(x + H), j = Math.floor(z + H);
  return i < 0 || j < 0 || i >= N || j >= N ? -1 : j * N + i;
};
const raster = () => new Uint8Array(N * N);
const at = (a: Uint8Array, x: number, z: number) => { const k = idx(x, z); return k < 0 ? 1 : a[k]; };
const disc = (a: Uint8Array, x: number, z: number, r: number) => {
  for (let dz = -r; dz <= r; dz += 0.7) for (let dx = -r; dx <= r; dx += 0.7) if (dx * dx + dz * dz <= r * r) { const k = idx(x + dx, z + dz); if (k >= 0) a[k] = 1; }
};
const line = (a: Uint8Array, p: Pt, q: Pt, r: number) => {
  const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
  for (let d = 0; d <= len; d += 0.7) disc(a, p[0] + ((q[0] - p[0]) * d) / (len || 1), p[1] + ((q[1] - p[1]) * d) / (len || 1), r);
};
const poly = (a: Uint8Array, pts: Pt[]) => {
  const xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1]);
  for (let z = Math.floor(Math.min(...zs)); z <= Math.max(...zs); z++)
    for (let x = Math.floor(Math.min(...xs)); x <= Math.max(...xs); x++) {
      const cx = x + 0.5, cz = z + 0.5;
      let c = false;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++)
        if (pts[i][1] > cz !== pts[j][1] > cz && cx < ((pts[j][0] - pts[i][0]) * (cz - pts[i][1])) / (pts[j][1] - pts[i][1]) + pts[i][0]) c = !c;
      const k = idx(cx, cz);
      if (c && k >= 0) a[k] = 1;
    }
};
const water = raster(), solid = raster(), ways = raster(), ramps = raster(), keep = raster();
for (const p of map.water) poly(water, p.pts);
for (const l of map.waterways) for (let i = 0; i < l.pts.length - 1; i++) line(water, l.pts[i], l.pts[i + 1], l.width / 2);
for (const b of map.buildings) poly(solid, b.pts);
for (const t of scenery.trees) disc(solid, t.x, t.z, 1.5);
for (const h of map.hedges ?? []) for (let i = 0; i < h.pts.length - 1; i++) line(solid, h.pts[i], h.pts[i + 1], 1);
for (const r of map.rails) for (let i = 0; i < r.pts.length - 1; i++) line(solid, r.pts[i], r.pts[i + 1], 14);
for (const p of map.playgrounds) poly(solid, p.pts);
// Streets and paths: no ramp may stand on them.
for (const r of map.roads) if (!r.tunnel) for (let i = 0; i < r.pts.length - 1; i++) line(ways, r.pts[i], r.pts[i + 1], r.width / 2 + 0.5);
// Loops, tracks and eggs: stay away from them altogether.
for (const l of map.loops ?? []) disc(solid, l.x, l.z, l.r + 8);
for (const t of map.tracks ?? [])
  for (const part of t.parts)
    if (part.kind === 'loop') disc(solid, part.loop.x, part.loop.z, part.loop.r + 8);
    else for (const [x, y, z] of part.pts) if (y < 14) disc(solid, x, z, 8);
for (const e of EGGS) disc(keep, e.x, e.z, 6);
disc(keep, ...(map.stations[0].p as [number, number]), 30);

/** Is a strip of width wd from (x,z) along (ux,uz) free of all of these? */
const free = (x: number, z: number, ux: number, uz: number, len: number, wd: number, ...as: Uint8Array[]) => {
  for (let d = 0; d <= len; d += 1) for (let s = -wd / 2; s <= wd / 2; s += 1) for (const a of as) if (at(a, x + ux * d - uz * s, z + uz * d + ux * s)) return false;
  return true;
};
const strip = (a: Uint8Array, x: number, z: number, ux: number, uz: number, len: number, wd: number) => {
  for (let d = 0; d <= len; d += 0.7) for (let s = -wd / 2; s <= wd / 2; s += 0.7) { const k = idx(x + ux * d - uz * s, z + uz * d + ux * s); if (k >= 0) a[k] = 1; }
};
const past = (r: Ramp) => ({ water: 45, roof: 12, gap: 55, land: 8, jump: 45, kick: 60, rail: 95 })[r.kind];
/** Marks an accepted ramp: its footprint, and the run-up and landing that must stay clear. */
function reserve(r: Ramp) {
  const ux = Math.cos(r.yaw), uz = Math.sin(r.yaw), back = r.kind === 'land' ? r.len / 2 : rampRunUp(r);
  strip(ramps, r.x - ux * (r.len / 2), r.z - uz * (r.len / 2), ux, uz, r.len, r.w + 1);
  strip(keep, r.x - ux * back, r.z - uz * back, ux, uz, back + r.len / 2 + past(r), r.w);
}
// The run-ups into the loops.
for (const l of map.loops ?? []) {
  const e = loopEntry(l);
  strip(keep, e.x - e.dirX * 55, e.z - e.dirZ * 55, e.dirX, e.dirZ, 90, 10);
}
const existing = map.ramps!.slice();
existing.forEach(reserve);

/** Footprint off ways, other ramps and their run-ups; own run-up and landing free. */
function fits(r: Ramp) {
  const ux = Math.cos(r.yaw), uz = Math.sin(r.yaw);
  const x0 = r.x - ux * (r.len / 2), z0 = r.z - uz * (r.len / 2);
  if (!free(x0, z0, ux, uz, r.len, r.w + 1, ways, keep, ramps, solid, water)) return false;
  const back = r.kind === 'land' ? 0 : rampRunUp(r) - r.len / 2;
  if (!free(x0, z0, -ux, -uz, back, r.w, solid, water, ramps)) return false;
  const bx = x0 - ux * back, bz = z0 - uz * back, ex = r.x + ux * (r.len / 2 + past(r)), ez = r.z + uz * (r.len / 2 + past(r));
  return [bx, bz, ex, ez].every((v) => Math.abs(v) < 700);
}

const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
const CARS_TO_TRY = ['compact', 'sport', 'scooter', 'motorbike'];
/** Test-drives the first of these ramps with everything in place. */
function works(rs: Ramp[]) {
  const cols = rs.flatMap(rampHulls).map((h) => world.createCollider(RAPIER.ColliderDesc.convexHull(new Float32Array(h.flat()))!.setFriction(1), body));
  world.step();
  const ok = CARS_TO_TRY.every((id) => !driveRamp(w, rs[0], id));
  for (const c of cols) world.removeCollider(c, false);
  return ok;
}

// ---- candidates: every few metres, in 16 directions
const sample = (kind: Ramp['kind']) => existing.find((r) => r.kind === kind && !r.build)!;
const dims = (kind: Ramp['kind']) => { const { len, h, w } = sample(kind); return { len, h, w, kind }; };
const gap = sample('gap'), landing = sample('land');
const GAP = Math.hypot(gap.x - 0 - nearestLand(gap).x, gap.z - nearestLand(gap).z);
function nearestLand(g: Ramp) {
  return existing.filter((r) => r.kind === 'land').sort((a, b) => Math.hypot(a.x - g.x, a.z - g.z) - Math.hypot(b.x - g.x, b.z - g.z))[0];
}
const partner = (r: Ramp): Ramp => ({ x: r.x + Math.cos(r.yaw) * GAP, z: r.z + Math.sin(r.yaw) * GAP, yaw: r.yaw + Math.PI, len: landing.len, h: landing.h, w: landing.w, kind: 'land' });

const grid = (kind: 'jump' | 'gap' | 'water'): Ramp[][] => {
  const out: Ramp[][] = [], d = dims(kind);
  for (let z = -690; z < 690; z += 5)
    for (let x = -690; x < 690; x += 5) {
      if (at(water, x, z) || at(solid, x, z) || at(ways, x, z)) continue;
      for (let k = 0; k < 16; k++) {
        const yaw = (k / 16) * Math.PI * 2, ux = Math.cos(yaw), uz = Math.sin(yaw);
        const r: Ramp = { x, z, yaw, ...d };
        if (kind === 'water') {
          // Water starts just past the lip and is 6-19 m wide, with dry land behind it.
          const lx = x + ux * (d.len / 2), lz = z + uz * (d.len / 2);
          let t1 = 0, t2 = 0;
          for (let s = 0.5; s <= 3 && !t1; s += 0.5) if (at(water, lx + ux * s, lz + uz * s)) t1 = s;
          if (!t1) continue;
          for (let s = t1; s <= 22 && !t2; s += 0.5) if (!at(water, lx + ux * s, lz + uz * s)) t2 = s;
          if (t2 < 8 || t2 > 19) continue;
          if (!free(lx + ux * (t2 + 1), lz + uz * (t2 + 1), ux, uz, 22, d.w, water, solid, ramps)) continue;
          if (fits(r)) out.push([r]);
        } else {
          if (!fits(r) || !free(x, z, ux, uz, past(r) + d.len / 2, d.w, solid, water)) continue;
          if (kind === 'gap') {
            if (fits(partner(r))) out.push([r, partner(r)]);
          } else out.push([r]);
        }
      }
    }
  return out;
};

/** Ramps up onto (roof) or a jump onto (kick) flat roofs. */
const onRoofs = (kind: 'roof' | 'kick'): Ramp[][] => {
  const out: Ramp[][] = [];
  for (const b of map.buildings) {
    if (b.eave || b.church || b.h < 2.8 || b.h > (kind === 'roof' ? 12 : 6.5)) continue;
    const pts = b.pts;
    let area = 0;
    for (let i = 0; i < pts.length - 1; i++) area += pts[i][0] * pts[i + 1][1] - pts[i + 1][0] * pts[i][1];
    if (Math.abs(area / 2) < 100) continue;
    const sign = area > 0 ? 1 : -1;
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 8) continue;
      const nx = (sign * (bz - az)) / len, nz = (sign * -(bx - ax)) / len;
      for (const f of [0.5, 0.3, 0.7]) {
        const mx = ax + (bx - ax) * f, mz = az + (bz - az) * f, yaw = Math.atan2(-nz, -nx);
        let roof = 0;
        for (let d = 1; d < 40 && at(solid, mx - nx * d, mz - nz * d); d++) roof = d;
        if (roof < 12) continue;
        if (kind === 'roof') {
          const L = Math.max(8, b.h * 3.3);
          const r: Ramp = { x: mx + nx * (L / 2 + 0.1), z: mz + nz * (L / 2 + 0.1), yaw, len: L, h: b.h + 0.05, w: sample('roof').w, kind };
          // (The top of the ramp meets the wall, so only the ramp and its run-up need to be free.)
          const x0 = mx + nx * 1, z0 = mz + nz * 1;
          if (free(x0, z0, nx, nz, L - 1, r.w, ways, keep, ramps, solid, water) && free(x0, z0, nx, nz, L + 26, r.w, solid, water, ramps)) out.push([r]);
        } else
          for (const g of [7, 9, 11])
            for (const h of [2, 2.6]) {
              const r: Ramp = { x: mx + nx * (g + 2.5), z: mz + nz * (g + 2.5), yaw, len: 5, h, w: 6, kind, roofH: b.h };
              if (free(mx + nx * 1, mz + nz * 1, nx, nz, g, r.w, solid, water, ramps) && free(r.x - nx * 2.5, r.z - nz * 2.5, nx, nz, 5, 7, ways, keep, ramps, solid) && free(r.x, r.z, nx, nz, 38, r.w, solid, water, ramps)) out.push([r]);
            }
      }
    }
  }
  return out;
};

const added: Ramp[] = [];
const all = () => [...existing, ...added];
/** Takes up to n of the candidates, each time the one furthest from all other ramps. */
function take(kind: string, cands: Ramp[][], n: number) {
  const dist = (c: Ramp[]) => Math.min(...all().map((r) => Math.hypot(r.x - c[0].x, r.z - c[0].z)));
  let list = cands.map((c) => ({ c, d: dist(c) }));
  let got = 0, tried = 0;
  while (got < n && tried < 500) {
    list = list.filter((e) => e.d > 25);
    if (!list.length) break;
    let best = list[0];
    for (const e of list) if (e.d > best.d) best = e;
    list.splice(list.indexOf(best), 1);
    if (!best.c.every(fits) && best.c[0].kind !== 'roof' && best.c[0].kind !== 'kick') continue;
    if ((best.c[0].kind === 'roof' || best.c[0].kind === 'kick') && !free(best.c[0].x, best.c[0].z, 1, 0, 1, 6, ramps, keep)) continue;
    tried++;
    if (!works(best.c)) continue;
    const rs = best.c.map((r) => ({ ...r, x: Math.round(r.x * 100) / 100, z: Math.round(r.z * 100) / 100 }));
    rs.forEach(reserve);
    added.push(...rs);
    got++;
    for (const e of list) for (const r of rs) e.d = Math.min(e.d, Math.hypot(r.x - e.c[0].x, r.z - e.c[0].z));
  }
  console.log(kind, 'added', got, 'of', cands.length, 'candidates,', tried, 'test-driven');
}
const need = () => TOTAL_FREE - all().filter((r) => !r.build).length;
take('roof', onRoofs('roof'), 12);
take('kick', onRoofs('kick'), 4);
take('water', grid('water'), 16);
take('gap+land', grid('gap'), 6);
take('jump', grid('jump'), need());

const raw = JSON.parse(readFileSync(DATA, 'utf8'));
raw.ramps.push(...added);
writeFileSync(DATA, JSON.stringify(raw));
console.log('free ramps now', raw.ramps.filter((r: Ramp) => !r.build).length);
