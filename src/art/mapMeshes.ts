import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { MapData, Pt, Road } from '../game/mapData';
import { buildBuildings } from './buildingMeshes';
import type { RoadGrid } from '../game/scenery';
import type { WaterMap } from '../game/water';
import { RAIL_H, RAIL_DECK, type Dyke } from '../game/railway';

export const WATER_Y = -0.7; // water surface sits below street level
const BED_Y = -1.8;
const BRIDGE_EXTRA = 4; // bridges are this much wider than the road
import { palette } from './palette';
import { GroundPainter } from './groundMeshes';
import { paintFlyPlaces } from './flyMeshes';
import { clock, look, noiseTexture } from './look';

function toGeometry(pos: number[]): THREE.BufferGeometry | null {
  if (!pos.length) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const normals = new Float32Array(pos.length);
  for (let i = 1; i < normals.length; i += 3) normals[i] = 1;
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  return geo;
}

/** Turns polylines into flat ribbons (with round joints) in one geometry. */
function ribbons(lines: { pts: Pt[]; width: number }[]): THREE.BufferGeometry | null {
  const pos: number[] = [];
  for (const { pts, width } of lines) {
    const hw = width / 2;
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i];
      const [bx, bz] = pts[i + 1];
      const dx = bx - ax, dz = bz - az;
      const len = Math.hypot(dx, dz);
      if (len < 0.01) continue;
      const nx = (-dz / len) * hw, nz = (dx / len) * hw;
      pos.push(ax + nx, 0, az + nz, bx + nx, 0, bz + nz, bx - nx, 0, bz - nz);
      pos.push(ax + nx, 0, az + nz, bx - nx, 0, bz - nz, ax - nx, 0, az - nz);
    }
    for (const [cx, cz] of pts) {
      const n = 10;
      for (let i = 0; i < n; i++) {
        const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
        pos.push(cx, 0, cz, cx + Math.cos(a1) * hw, 0, cz + Math.sin(a1) * hw, cx + Math.cos(a0) * hw, 0, cz + Math.sin(a0) * hw);
      }
    }
  }
  return toGeometry(pos);
}

/** Dashed lane lines between the lanes of each road. */
function laneMarkings(roads: Road[]): THREE.BufferGeometry | null {
  const pos: number[] = [];
  const DASH = 3, GAP = 6, HW = 0.08;
  for (const r of roads) {
    if (r.lanes < 2 || r.width < 5) continue;
    for (let lane = 1; lane < r.lanes; lane++) {
      const offset = -r.width / 2 + (r.width * lane) / r.lanes;
      let phase = 0;
      for (let i = 0; i < r.pts.length - 1; i++) {
        const [ax, az] = r.pts[i];
        const [bx, bz] = r.pts[i + 1];
        const len = Math.hypot(bx - ax, bz - az);
        if (len < 0.01) continue;
        const ux = (bx - ax) / len, uz = (bz - az) / len;
        const nx = -uz, nz = ux;
        for (let d = phase; d < len; d += DASH + GAP) {
          const e = Math.min(d + DASH, len);
          const sx = ax + ux * d + nx * offset, sz = az + uz * d + nz * offset;
          const ex = ax + ux * e + nx * offset, ez = az + uz * e + nz * offset;
          pos.push(sx + nx * HW, 0, sz + nz * HW, ex + nx * HW, 0, ez + nz * HW, ex - nx * HW, 0, ez - nz * HW);
          pos.push(sx + nx * HW, 0, sz + nz * HW, ex - nx * HW, 0, ez - nz * HW, sx - nx * HW, 0, sz - nz * HW);
          phase = d + DASH + GAP - len;
        }
        if (phase < 0) phase = 0;
      }
    }
  }
  return toGeometry(pos);
}

function openRing(pts: Pt[]): Pt[] {
  const a = pts[0], b = pts[pts.length - 1];
  return a[0] === b[0] && a[1] === b[1] ? pts.slice(0, -1) : pts;
}

/** Flat filled polygons (parks, water) in one geometry. */
function polygons(list: { pts: Pt[] }[]): THREE.BufferGeometry | null {
  const geos: THREE.BufferGeometry[] = [];
  for (const { pts } of list) {
    const ring = openRing(pts);
    if (ring.length < 3) continue;
    const shape = new THREE.Shape(ring.map(([x, z]) => new THREE.Vector2(x, -z)));
    const g = new THREE.ShapeGeometry(shape);
    g.rotateX(-Math.PI / 2);
    geos.push(g.deleteAttribute('uv'));
  }
  return geos.length ? mergeGeometries(geos) : null;
}

/** Railway: gravel bed, sleepers and two steel rails per track. */
function railways(rails: { pts: Pt[] }[], dyke: Dyke): THREE.Group {
  const group = new THREE.Group();
  const H = RAIL_H;
  const mesh = (pos: number[], color: number, side: THREE.Side = THREE.DoubleSide) => {
    if (!pos.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color, side }));
    m.castShadow = m.receiveShadow = true;
    group.add(m);
  };
  // Embankment: grass slopes, gravel on top (vertex colours from the height grid).
  if (dyke.idx.length) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(dyke.pos, 3));
    const grass = new THREE.Color(palette.dyke), gravel = new THREE.Color(palette.ballast);
    const col = new Float32Array(dyke.pos.length);
    dyke.top.forEach((t, i) => col.set(t ? [gravel.r, gravel.g, gravel.b] : [grass.r, grass.g, grass.b], i * 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setIndex(new THREE.BufferAttribute(dyke.idx, 1));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
    m.castShadow = m.receiveShadow = true;
    group.add(m);
  }
  mesh(dyke.walls, palette.bridgeSide);
  // Railway bridges: concrete deck with low parapets.
  const deckPos: number[] = [];
  const dq = (a: number[], b: number[], c: number[], d: number[]) => deckPos.push(...a, ...b, ...c, ...a, ...c, ...d);
  for (const d of dyke.decks) {
    const len = Math.hypot(d.bx - d.ax, d.bz - d.az) || 1, nx = (-(d.bz - d.az) / len) * (d.width / 2), nz = ((d.bx - d.ax) / len) * (d.width / 2);
    const P = (x: number, z: number, s: number, y: number) => [x + nx * s, y, z + nz * s];
    dq(P(d.ax, d.az, -1, H), P(d.bx, d.bz, -1, H), P(d.bx, d.bz, 1, H), P(d.ax, d.az, 1, H));
    dq(P(d.ax, d.az, -1, H - RAIL_DECK), P(d.bx, d.bz, -1, H - RAIL_DECK), P(d.bx, d.bz, 1, H - RAIL_DECK), P(d.ax, d.az, 1, H - RAIL_DECK));
    for (const s2 of [-1, 1]) dq(P(d.ax, d.az, s2, H - RAIL_DECK), P(d.bx, d.bz, s2, H - RAIL_DECK), P(d.bx, d.bz, s2, H + 0.9), P(d.ax, d.az, s2, H + 0.9));
  }
  mesh(deckPos, palette.bridgeSide);

  const GAUGE = 1.435, SPACING = 0.9;
  const sleepers: THREE.Matrix4[] = [];
  const steel: number[] = [];
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  const one = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
  for (const { pts } of rails) {
    let carry = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 0.01) continue;
      const ux = (bx - ax) / len, uz = (bz - az) / len;
      q.setFromAxisAngle(up, Math.atan2(-uz, ux));
      let d = carry;
      for (; d < len; d += SPACING) sleepers.push(m.compose(p.set(ax + ux * d, H + 0.06, az + uz * d), q, one).clone());
      carry = d - len;
      // Two rails as thin raised boxes (top + both sides).
      for (const side of [-1, 1]) {
        const ox = -uz * side * (GAUGE / 2), oz = ux * side * (GAUGE / 2);
        const w = 0.04, RH = H + 0.17, RB = H + 0.05;
        const x0 = ax + ox, z0 = az + oz, x1 = bx + ox, z1 = bz + oz;
        const sx = -uz * w, sz = ux * w;
        const quad = (a: number[], b: number[], c: number[], d2: number[]) => steel.push(...a, ...b, ...c, ...a, ...c, ...d2);
        quad([x0 + sx, RH, z0 + sz], [x1 + sx, RH, z1 + sz], [x1 - sx, RH, z1 - sz], [x0 - sx, RH, z0 - sz]);
        quad([x0 + sx, RB, z0 + sz], [x1 + sx, RB, z1 + sz], [x1 + sx, RH, z1 + sz], [x0 + sx, RH, z0 + sz]);
        quad([x0 - sx, RB, z0 - sz], [x1 - sx, RB, z1 - sz], [x1 - sx, RH, z1 - sz], [x0 - sx, RH, z0 - sz]);
      }
    }
  }
  const sleeperMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.25, 0.12, 2.5),
    new THREE.MeshLambertMaterial({ color: palette.sleeper }),
    Math.max(1, sleepers.length),
  );
  sleepers.forEach((mat, i) => sleeperMesh.setMatrixAt(i, mat));
  sleeperMesh.count = sleepers.length;
  sleeperMesh.receiveShadow = true;
  const rg = new THREE.BufferGeometry();
  rg.setAttribute('position', new THREE.Float32BufferAttribute(steel, 3));
  rg.computeVertexNormals();
  const railMesh = new THREE.Mesh(rg, new THREE.MeshLambertMaterial({ color: palette.steel, side: THREE.DoubleSide }));
  group.add(sleeperMesh, railMesh);
  return group;
}

function stationMarker(name: string, x: number, z: number): THREE.Object3D {
  const group = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 14, 8), new THREE.MeshLambertMaterial({ color: 0x333333 }));
  pole.position.y = 7;
  const sign = new THREE.Mesh(new THREE.BoxGeometry(6, 3, 0.6), new THREE.MeshLambertMaterial({ color: palette.station }));
  sign.position.y = 15;
  group.add(pole, sign);
  group.position.set(x, 0, z);
  group.name = name;
  return group;
}

/** Vertical strips along polylines (canal banks, kerbs, bridge sides), all in one geometry. */
function walls(lines: [number, number, number, number][], y0: number, y1: number): THREE.BufferGeometry | null {
  const pos: number[] = [];
  for (const [ax, az, bx, bz] of lines) pos.push(ax, y0, az, bx, y0, bz, bx, y1, bz, ax, y0, az, bx, y1, bz, ax, y1, az);
  if (!pos.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/** Outline segments of water areas and both banks of waterways. */
function waterEdges(map: MapData) {
  const out: [number, number, number, number][] = [];
  for (const { pts } of map.water) for (let i = 0; i < pts.length - 1; i++) out.push([pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]]);
  for (const { pts, width } of map.waterways) {
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
      const len = Math.hypot(bx - ax, bz - az) || 1;
      const nx = (-(bz - az) / len) * (width / 2), nz = ((bx - ax) / len) * (width / 2);
      out.push([ax + nx, az + nz, bx + nx, bz + nz], [ax - nx, az - nz, bx - nx, bz - nz]);
    }
  }
  return out;
}

/** Road and path pieces that cross water: these become bridge decks. */
export function bridgeSegments(map: MapData, water: WaterMap, grid: RoadGrid) {
  // Pieces of a bridge that lie over another street (a footbridge over a road) stay flat and plain.
  const streetSegs: [number, number, number, number, number][] = [];
  for (const r of map.roads)
    if (r.drivable && !r.tunnel)
      for (let i = 1; i < r.pts.length; i++) streetSegs.push([r.pts[i - 1][0], r.pts[i - 1][1], r.pts[i][0], r.pts[i][1], r.width / 2 + 2]);
  const overStreet = (self: Road, x: number, z: number) =>
    streetSegs.some(([ax, az, bx, bz, hw]) => {
      if (Math.abs(x - ax) > 80 && Math.abs(x - bx) > 80) return false;
      const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
      return Math.hypot(x - ax - dx * t, z - az - dz * t) < hw && !self.pts.some((p) => p[0] === ax && p[1] === az);
    });
  const segs: { ax: number; az: number; bx: number; bz: number; width: number; culvert?: boolean; drivable: boolean; cycle?: boolean }[] = [];
  for (const r of map.roads) {
    if (r.tunnel) continue;
    for (let i = 0; i < r.pts.length - 1; i++) {
      const [ax, az] = r.pts[i], [bx, bz] = r.pts[i + 1];
      const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 2));
      for (let k = 0; k < n; k++) {
        const x0 = ax + ((bx - ax) * k) / n, z0 = az + ((bz - az) * k) / n;
        const x1 = ax + ((bx - ax) * (k + 1)) / n, z1 = az + ((bz - az) * (k + 1)) / n;
        const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
        // A tagged bridge only counts near water: in the game, a bridge over another street sits at
        // street level, so its deck would lie across that street.
        const ux = (bx - ax) / (Math.hypot(bx - ax, bz - az) || 1), uz = (bz - az) / (Math.hypot(bx - ax, bz - az) || 1);
        const nearWater = () => [-12, -6, 6, 12].some((d) => water.contains(mx + ux * d, mz + uz * d));
        if ((water.contains(mx, mz) || (r.bridge && nearWater())) && !(!r.drivable && overStreet(r, mx, mz))) {
          // Crossing only a narrow ditch: a culvert (flush).
          const culvert = !r.bridge && !water.inBigWater(mx, mz);
          const width = r.width + (culvert ? 1 : BRIDGE_EXTRA);
          segs.push({ ax: x0, az: z0, bx: x1, bz: z1, width, culvert, drivable: r.drivable, cycle: r.kind === 'cycleway' });
        }
      }
    }
  }
  return segs;
}

function bridges(segs: ReturnType<typeof bridgeSegments>): THREE.Group {
  const g = new THREE.Group();
  // Extend each piece a little so neighbouring pieces overlap without gaps.
  // Road decks in road colour, drawn just above path decks (where a path deck touches a road).
  for (const kind of ['path', 'cycle', 'road'] as const) {
    const drivable = kind === 'road';
    const deck = ribbons(segs.filter((s) => (s.drivable ? 'road' : s.cycle ? 'cycle' : 'path') === kind).map((s) => {
      const len = Math.hypot(s.bx - s.ax, s.bz - s.az) || 1, ux = (s.bx - s.ax) / len, uz = (s.bz - s.az) / len;
      return { pts: [[s.ax - ux * 0.3, s.az - uz * 0.3], [s.bx + ux * 0.3, s.bz + uz * 0.3]] as Pt[], width: s.width };
    }));
    if (!deck) continue;
    deck.translate(0, drivable ? 0.06 : kind === 'cycle' ? 0.04 : 0.03, 0);
    const m = new THREE.Mesh(deck, new THREE.MeshLambertMaterial({ color: palette[kind] }));
    m.receiveShadow = true;
    g.add(m);
  }
  const sides: [number, number, number, number][] = [];
  for (const s of segs) {
    const len = Math.hypot(s.bx - s.ax, s.bz - s.az) || 1;
    const nx = (-(s.bz - s.az) / len) * (s.width / 2), nz = ((s.bx - s.ax) / len) * (s.width / 2);
    const pair: [number, number, number, number][] = [[s.ax + nx, s.az + nz, s.bx + nx, s.bz + nz], [s.ax - nx, s.az - nz, s.bx - nx, s.bz - nz]];
    sides.push(...pair);
  }
  const mat = new THREE.MeshLambertMaterial({ color: palette.bridgeSide, side: THREE.DoubleSide });
  const side = walls(sides, BED_Y + 0.4, 0.04);
  if (side) g.add(new THREE.Mesh(side, mat));
  return g;
}

/** Bright turquoise water with drifting waves, sparkles in the sun and the sky in the distance. */
function waterMaterial() {
  const mat = new THREE.MeshLambertMaterial({ color: palette.water, transparent: true, opacity: 0.86, side: THREE.DoubleSide, depthWrite: false, forceSinglePass: true });
  mat.onBeforeCompile = (s) => {
    s.uniforms.noiseMap = { value: noiseTexture() };
    s.uniforms.clock = clock;
    s.uniforms.skyColor = { value: new THREE.Color(look.zenith).lerp(new THREE.Color(look.horizon), 0.45) };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vXZ;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvXZ = position.xz;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vXZ; uniform sampler2D noiseMap; uniform float clock; uniform vec3 skyColor;')
      .replace('#include <color_fragment>', `
        float a = texture2D( noiseMap, vXZ / vec2( 31.0, 19.0 ) + vec2( clock * 0.012, clock * 0.007 ) ).r;
        float b = texture2D( noiseMap, vXZ / vec2( 17.0, 27.0 ) - vec2( clock * 0.010, clock * 0.014 ) ).r;
        float wave = a + b;
        diffuseColor.rgb *= 0.82 + 0.4 * smoothstep( 0.75, 1.2, wave );
        float flat01 = 1.0 - abs( normalize( vViewPosition ).y ); // looking along the water: more sky`)
      .replace('#include <opaque_fragment>', `
        outgoingLight = mix( outgoingLight, skyColor, 0.45 * pow( flat01, 5.0 ) );
        float line = 1.0 - smoothstep( 0.012, 0.03, abs( wave - 1.02 ) ); // thin cartoon wave lines
        outgoingLight += vec3( 0.5, 0.62, 0.6 ) * line * clamp( 1.0 - length( vViewPosition ) / 160.0, 0.0, 1.0 );
        #include <opaque_fragment>`);
  };
  return mat;
}

/** Sunken water: bed, banks and a see-through surface. */
function waterHole(map: MapData, water: WaterMap): THREE.Group {
  const g = new THREE.Group();
  const parts = [polygons(map.water), ribbons(map.waterways)].filter(Boolean) as THREE.BufferGeometry[];
  if (!parts.length) return g;
  const area = mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p)));
  const bed = new THREE.Mesh(area.clone().translate(0, BED_Y, 0), new THREE.MeshLambertMaterial({ color: palette.waterBed, side: THREE.DoubleSide }));
  const surface = new THREE.Mesh(
    area.clone().translate(0, WATER_Y, 0),
    waterMaterial(),
  );
  surface.receiveShadow = true;
  // Only real banks: skip edge pieces with water on both sides (where a ditch joins a canal).
  const edges = waterEdges(map).filter(([ax, az, bx, bz]) => {
    const len = Math.hypot(bx - ax, bz - az) || 1;
    const mx = (ax + bx) / 2, mz = (az + bz) / 2, nx = (-(bz - az) / len) * 0.8, nz = ((bx - ax) / len) * 0.8;
    return !(water.contains(mx + nx, mz + nz) && water.contains(mx - nx, mz - nz));
  });
  const banks = walls(edges, BED_Y, 0.02);
  if (banks) {
    // Sandy stone at the rim, warm brick towards the water.
    const y = banks.getAttribute('position'), c = new Float32Array(y.count * 3), top = new THREE.Color(0xf2dcb4), low = new THREE.Color(palette.bank).multiplyScalar(0.8);
    for (let i = 0; i < y.count; i++) (y.getY(i) > -1 ? top : low).toArray(c, i * 3);
    banks.setAttribute('color', new THREE.BufferAttribute(c, 3));
  }
  g.add(bed, surface);
  if (banks) g.add(new THREE.Mesh(banks, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })));
  return g;
}

/** Kerbs along both edges of the streets, with gaps at junctions, crossings and water. */
function kerbs(roads: Road[], grid: RoadGrid, water: WaterMap): THREE.Group {
  const faces: [number, number, number, number][] = [];
  const tops: number[] = []; // kerb tops as plain triangles (thousands of tiny pieces: no per-piece geometry)
  for (const r of roads) {
    if (r.kind === 'service' || r.width < 4.5) continue;
    const hw = r.width / 2;
    for (let i = 0; i < r.pts.length - 1; i++) {
      const [ax, az] = r.pts[i], [bx, bz] = r.pts[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 0.01) continue;
      const ux = (bx - ax) / len, uz = (bz - az) / len, nx = -uz, nz = ux;
      const n = Math.ceil(len / 2);
      for (let k = 0; k < n; k++) {
        const d0 = (len * k) / n, d1 = (len * (k + 1)) / n, dm = (d0 + d1) / 2;
        for (const side of [-1, 1]) {
          const o = side * hw;
          const tx = ax + ux * dm + nx * (o + side * 0.4), tz = az + uz * dm + nz * (o + side * 0.4);
          if (grid.edgeDistance(tx, tz) < 0 || water.contains(tx, tz)) continue; // another road or water there
          const p0: Pt = [ax + ux * d0 + nx * o, az + uz * d0 + nz * o], p1: Pt = [ax + ux * d1 + nx * o, az + uz * d1 + nz * o];
          faces.push([p0[0], p0[1], p1[0], p1[1]]);
          const qx = nx * side * 0.16, qz = nz * side * 0.16, Y = 0.12;
          tops.push(p0[0], Y, p0[1], p1[0], Y, p1[1], p1[0] + qx, Y, p1[1] + qz, p0[0], Y, p0[1], p1[0] + qx, Y, p1[1] + qz, p0[0] + qx, Y, p0[1] + qz);
        }
      }
    }
  }
  const g = new THREE.Group();
  const mat = new THREE.MeshLambertMaterial({ color: palette.kerb, side: THREE.DoubleSide });
  const face = walls(faces, 0, 0.12);
  if (face) g.add(new THREE.Mesh(face, mat));
  if (tops.length) {
    const top = new THREE.BufferGeometry();
    top.setAttribute('position', new THREE.Float32BufferAttribute(tops, 3));
    top.computeVertexNormals();
    g.add(new THREE.Mesh(top, mat));
  }
  return g;
}

/** Zebra crossings where a path or cycle path crosses a street: one place per crossing. */
export function zebras(map: MapData, water: WaterMap) {
  const cells = new Map<string, [number, number, number, number, Road][]>();
  for (const r of map.roads) {
    if (!r.drivable || r.tunnel || r.bridge || r.kind === 'service' || r.width < 5) continue;
    for (let i = 1; i < r.pts.length; i++) {
      const [ax, az] = r.pts[i - 1], [bx, bz] = r.pts[i];
      for (let x = Math.floor(Math.min(ax, bx) / 50); x <= Math.floor(Math.max(ax, bx) / 50); x++)
        for (let z = Math.floor(Math.min(az, bz) / 50); z <= Math.floor(Math.max(az, bz) / 50); z++)
          (cells.get(`${x},${z}`) ?? cells.set(`${x},${z}`, []).get(`${x},${z}`)!).push([ax, az, bx, bz, r]);
    }
  }
  const out: { x: number; z: number; ux: number; uz: number; width: number }[] = [];
  for (const r of map.roads) {
    if (r.drivable || r.bridge || r.tunnel) continue;
    for (let i = 1; i < r.pts.length; i++) {
      const [px, pz] = r.pts[i - 1], [qx, qz] = r.pts[i];
      for (const [ax, az, bx, bz, road] of cells.get(`${Math.floor((px + qx) / 100)},${Math.floor((pz + qz) / 100)}`) ?? []) {
        const rx = qx - px, rz = qz - pz, sx = bx - ax, sz = bz - az, d = rx * sz - rz * sx;
        const len = Math.hypot(sx, sz);
        if (Math.abs(d) < 0.6 * Math.hypot(rx, rz) * len) continue; // only paths that really cross
        const t = ((ax - px) * sz - (az - pz) * sx) / d, u = ((ax - px) * rz - (az - pz) * rx) / d;
        if (t < 0 || t > 1 || u * len < 3 || (1 - u) * len < 3) continue;
        const x = ax + sx * u, z = az + sz * u;
        if (water.contains(x, z) || out.some((o) => Math.hypot(o.x - x, o.z - z) < 28)) continue;
        out.push({ x, z, ux: sx / len, uz: sz / len, width: road.width });
      }
    }
  }
  return out;
}

const RAINBOW = [0xff4d4d, 0xff9a2e, 0xffd93b, 0x3ecf6a, 0x33a8ff, 0xa463f2];
export function buildMapMeshes(map: MapData, grid: RoadGrid, water: WaterMap, dyke: Dyke, decks?: ReturnType<typeof bridgeSegments>, mask: THREE.Texture | null = null): THREE.Group {
  const group = new THREE.Group();
  const add = (m: THREE.Object3D | null) => m && group.add(m);
  const streets = map.roads.filter((r) => r.drivable && !r.tunnel);

  const ground = new GroundPainter();
  const paint = (geo: THREE.BufferGeometry | null, ...how: [Parameters<GroundPainter['add']>[1], Parameters<GroundPainter['add']>[2]]) =>
    geo && ground.add((geo.index ? geo.toNonIndexed() : geo).getAttribute('position').array, ...how);
  const E = 1000;
  ground.add([-E, 0, -E, E, 0, E, E, 0, -E, -E, 0, -E, -E, 0, E, E, 0, E], palette.ground, [0.8, 0, 0, 0.35]);
  paint(polygons([...map.green, ...map.woods]), palette.green, [1, 0, 0, 1]);
  paintFlyPlaces(ground);
  // A paved square with big painted dots around the shops, instead of a lawn.
  const shops = map.buildings.filter((b) => b.look === 'shops');
  paint(ribbons(shops.map((b) => ({ pts: b.pts, width: 15 }))), palette.pavement, [0, 0.3, 1, 0]);
  const dots: number[][] = RAINBOW.map(() => []);
  shops.forEach((b, n) => {
    for (let i = 1; i < b.pts.length; i++) {
      const [ax, az] = b.pts[i - 1], [bx, bz] = b.pts[i], len = Math.hypot(bx - ax, bz - az);
      for (let d = 2; d < len; d += 3.4)
        for (const side of [-1, 1]) {
          const o = side * (3 + 2.6 * Math.abs(Math.sin(d * 1.7 + i))), x = ax + ((bx - ax) * d) / len - ((bz - az) / len) * o, z = az + ((bz - az) * d) / len + ((bx - ax) / len) * o, r = 0.45 + 0.45 * Math.abs(Math.sin(d * 5.1));
          for (let k = 0; k < 10; k++) dots[(n + Math.floor(d)) % 6].push(x, 0, z, x + Math.cos(k * 0.6283) * r, 0, z + Math.sin(k * 0.6283) * r, x + Math.cos((k + 1) * 0.6283) * r, 0, z + Math.sin((k + 1) * 0.6283) * r);
        }
    }
  });
  dots.forEach((d, i) => ground.add(d, RAINBOW[i], [0, 0.4, 0.6, 0]));
  paint(ribbons(map.roads.filter((r) => !r.drivable && r.kind !== 'cycleway')), palette.path, [0, 0.4, 0.8, 0]);
  paint(ribbons(map.roads.filter((r) => !r.drivable && r.kind === 'cycleway')), palette.cycle, [0, 0.8, 0, 0]);
  add(railways(map.rails, dyke));
  // Pavements: a wider light strip under the bigger streets.
  const paved = streets.filter((r) => r.kind !== 'service' && r.width >= 4.5);
  paint(ribbons(paved.map((r) => ({ pts: r.pts, width: r.width + 3.5 }))), palette.pavement, [0, 0.3, 1, 0]);
  paint(ribbons(streets), palette.road, [0, 1, 0, 0]);
  paint(laneMarkings(streets), palette.marking, [0, 0, 0, 0]);
  // Zebra crossings; every fourth one is a rainbow.
  zebras(map, water).forEach((c, n) => {
    const bars = Math.floor((c.width - 0.6) / 1.0), pos: number[] = [];
    for (let i = 0; i < bars; i++) {
      const o = (i - (bars - 1) / 2) * 1.0, L = 1.6, W = 0.27;
      const P = (a: number, b: number) => [c.x + c.ux * a - c.uz * (o + b), 0, c.z + c.uz * a + c.ux * (o + b)];
      const quad = [...P(-L, -W), ...P(L, -W), ...P(L, W), ...P(-L, -W), ...P(L, W), ...P(-L, W)];
      if (n % 4 === 1) ground.add(quad, RAINBOW[i % 6], [0, 0.3, 0, 0]);
      else pos.push(...quad);
    }
    ground.add(pos, palette.marking, [0, 0.3, 0, 0]);
  });
  add(ground.build(mask));
  add(waterHole(map, water));
  add(bridges(decks ?? bridgeSegments(map, water, grid)));
  add(kerbs(streets, grid, water));
  add(buildBuildings(map.buildings, map.lod3d));
  for (const s of map.stations) add(stationMarker(s.name, s.p[0], s.p[1]));
  return group;
}
