// Façade styles by building era, matching what Utrecht Noord looks like: pre-war brick
// (Zuilen/Tuindorp), 1960s-70s gallery flats and houses (Overvecht), 1980s brick and modern
// buildings. The shapes are the real ones; the colours start from the real hue and go a lot brighter.
import * as THREE from 'three';
import type { Building, Pt } from '../game/mapData';
import { noiseTexture } from './look';

import { ACCENTS, PLAIN, STYLES, STYLE_NAMES, facadeMaterial } from './facades';

function footprintArea(pts: Pt[]) {
  let a = 0;
  for (let i = 0; i < pts.length - 1; i++) a += pts[i][0] * pts[i + 1][1] - pts[i + 1][0] * pts[i][1];
  return Math.abs(a / 2);
}

const hslOf = (hex: number) => {
  const o = { h: 0, s: 0, l: 0 };
  new THREE.Color().setHex(hex).getHSL(o);
  return o;
};
/** For gallery flats with a street photo: pick the panel colour closest to what the photo shows. */
function flatFromPhoto(b: Building): 'flat' | 'flatBlue' | 'flatWarm' | null {
  if (!b.facade) return null;
  for (const c of [b.facade[1], b.facade[0]]) {
    const { h, s, l } = hslOf(c);
    if (s < 0.12 || l < 0.12 || l > 0.85) continue;
    if (h > 0.5 && h < 0.72) return 'flatBlue';
    if (h > 0.05 && h < 0.15) return 'flatWarm';
    if (h <= 0.05 || h > 0.9) return 'flat';
  }
  return null;
}

function styleFor(b: Building): string {
  if (b.church) return b.church;
  if (b.look && b.look in STYLES) return b.look;
  const named = styleByYear(b);
  if (named.startsWith('flat')) return flatFromPhoto(b) ?? named;
  return named;
}

function styleByYear(b: Building): string {
  const year = b.year ?? 0;
  const floors = b.floors || Math.round(b.h / 3);
  if (!year) return b.h > 12 ? 'flatBlue' : 'house60';
  if (year < 1945) return 'prewar';
  if (year < 1986 && year >= 1955 && !b.lod && b.h <= 10 && footprintArea(b.pts) > 350) return 'panel';
  if (year < 1976) return floors >= 4 || b.h > 11 ? (['flat', 'flatBlue', 'flatWarm'] as const)[Math.abs(Math.round(b.pts[0][0] * 3 + b.pts[0][1])) % 3] : 'house60';
  if (year < 1996) return 'eighties';
  return 'modern';
}

function openRing(pts: Pt[]): Pt[] {
  const a = pts[0], b = pts[pts.length - 1];
  return a[0] === b[0] && a[1] === b[1] ? pts.slice(0, -1) : pts;
}

/** Finds walls shared with a neighbouring building (terraced houses), so roof ridges run the right way. */
function partyWalls(rings: Pt[][]) {
  const grid = new Map<number, { b: number; x: number; z: number }[]>();
  const mids = rings.map((ring, b) =>
    ring.map((p, i) => {
      const q = ring[(i + 1) % ring.length];
      const m = { b, x: (p[0] + q[0]) / 2, z: (p[1] + q[1]) / 2 };
      const k = Math.round(m.x) * 65536 + Math.round(m.z);
      (grid.get(k) ?? grid.set(k, []).get(k)!).push(m);
      return m;
    }),
  );
  return mids.map((list, b) =>
    list.map((m) => {
      for (let dx = -1; dx <= 1; dx++)
        for (let dz = -1; dz <= 1; dz++)
          for (const o of grid.get((Math.round(m.x) + dx) * 65536 + Math.round(m.z) + dz) ?? [])
            if (o.b !== b && Math.hypot(o.x - m.x, o.z - m.z) < 0.8) return true;
      return false;
    }),
  );
}

/** A list of numbers that grows as needed. (There are half a million corners: far quicker than plain arrays.) */
class Numbers<T extends Float32Array | Int8Array | Uint8Array> {
  n = 0;
  constructor(private a: T) {}
  add(x: number, y: number, z: number, w?: number) {
    if (this.n + 4 > this.a.length) {
      const old = this.a;
      this.a = new (old.constructor as new (n: number) => T)(old.length * 2);
      this.a.set(old);
    }
    const a = this.a;
    a[this.n++] = x;
    a[this.n++] = y;
    a[this.n++] = z;
    if (w !== undefined) a[this.n++] = w;
  }
  attribute(size: number, normalized = false) {
    return new THREE.BufferAttribute(this.a.slice(0, this.n), size, normalized);
  }
}
/** Triangles for one mesh (positions, colours and so on), city-wide; tiles.ts cuts them up. */
class Walls {
  pos = new Numbers(new Float32Array(1 << 20));
  nor = new Numbers(new Int8Array(1 << 20));
  uvTop = new Numbers(new Float32Array(1 << 20)); // place in the facade, and how high the wall is
  wall = new Numbers(new Uint8Array(1 << 20));
  acc = new Numbers(new Uint8Array(1 << 20));
  mesh() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', this.pos.attribute(3));
    g.setAttribute('normal', this.nor.attribute(4, true));
    g.setAttribute('uvTop', this.uvTop.attribute(3));
    g.setAttribute('wall', this.wall.attribute(4, true));
    g.setAttribute('acc', this.acc.attribute(4, true));
    const m = new THREE.Mesh(g, facadeMaterial());
    m.castShadow = m.receiveShadow = true;
    return m;
  }
}
class Roofs {
  pos = new Numbers(new Float32Array(1 << 19));
  col = new Numbers(new Float32Array(1 << 19));
  tri(a: number[], b: number[], c: number[], color: THREE.Color) {
    for (const p of [a, b, c]) {
      this.pos.add(p[0], p[1], p[2]);
      this.col.add(color.r, color.g, color.b);
    }
  }
  mesh() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', this.pos.attribute(3));
    g.setAttribute('color', this.col.attribute(3));
    g.computeVertexNormals();
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    // Rows of tiles on sloping roofs, soft patches on flat ones.
    mat.onBeforeCompile = (s) => {
      s.uniforms.noiseMap = { value: noiseTexture() };
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec4 vRoof;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRoof = vec4( position, abs( normal.y ) );');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vRoof; uniform sampler2D noiseMap;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          float row = vRoof.y / 0.34, fw = fwidth( row );
          float slope = step( vRoof.w, 0.97 ) * step( 0.2, vRoof.w );
          diffuseColor.rgb *= 1.0 - slope * 0.3 * smoothstep( 0.6, 0.95, fract( row ) ) * clamp( 1.0 - fw * 1.5, 0.0, 1.0 );
          diffuseColor.rgb *= 0.86 + 0.28 * texture2D( noiseMap, vRoof.xz / 23.0 ).r;`);
    };
    const m = new THREE.Mesh(g, mat);
    m.castShadow = m.receiveShadow = true;
    return m;
  }
}

/** Always the same "random" number in [0, 1) for a place. */
const pick = (x: number, z: number, k = 0) => {
  const v = Math.sin(x * 12.9898 + z * 78.233 + k * 37.7) * 43758.5453;
  return v - Math.floor(v);
};
const CANDY = [0xf7d26b, 0xff9f7a, 0x8fd3c1, 0x9cc4f0, 0xffe6bd, 0xf49ac0, 0xb8dc7a];
/** The real colour with the volume turned up: same hue, bright and clear. Grey walls get a cheerful colour. */
function brighten(hex: number, r: number, out: THREE.Color) {
  const { h, s, l } = hslOf(hex);
  if (s < 0.1 || r > 0.78) return out.setHex(CANDY[Math.floor(r * 997) % CANDY.length]);
  return out.setHSL((h + (r - 0.4) * 0.05 + 1) % 1, Math.min(0.82, 0.5 + s * 0.6), 0.56 + Math.min(0.2, l * 0.25) + r * 0.06, THREE.SRGBColorSpace);
}
const TILES = [0xe0573c, 0xc9443e, 0x4a78b8, 0x2f9a90, 0x9a5a9a, 0xe88a3c, 0xd0503a, 0x5a6fa0];
const FLAT_ROOFS = [0xe8c79a, 0xd9d0c4, 0x9ccc5c, 0xf0a878, 0xb9d6e0, 0x8fc258];

/** All buildings: one mesh for the walls and one for the roofs. */
export function buildBuildings(list: Building[], lod3d?: { pos: Int16Array; idx: Uint16Array }): THREE.Group {
  const rings = list.map((b) => openRing(b.pts));
  const party = partyWalls(rings);
  const W = new Walls(), roofs = new Roofs();
  const wc = new THREE.Color(), rc = new THREE.Color(), ac = new THREE.Color();

  list.forEach((b, idx) => {
    const ring = rings[idx];
    if (ring.length < 3) return;
    const styleName = styleFor(b), style = STYLES[styleName];
    const [hx, hz] = ring[0], r0 = pick(hx, hz), r1 = pick(hx, hz, 1), seed = Math.floor(pick(hx, hz, 2) * 255);
    const small = b.h <= 4 && (b.floors ?? 1) <= 1;
    const pitched = !!(b.eave && b.ridge);
    const wallH = pitched ? b.eave! : b.h;
    if (style.walls && !small) wc.setHex(style.walls[Math.floor(r0 * style.walls.length)]);
    else brighten(b.lookWall ?? b.facade?.[0] ?? 0xb98f6a, r0, wc);
    const accents = style.accents ?? ACCENTS;
    ac.setHex(accents[Math.floor(r1 * accents.length)]);
    const roofList = pitched ? TILES : FLAT_ROOFS;
    rc.setHex(roofList[Math.floor(pick(hx, hz, 3) * roofList.length)]);
    const byte = (c: THREE.Color) => { const h = c.getHex(); return [h >> 16, (h >> 8) & 255, h & 255]; };
    const wallB = byte(wc), accB = byte(ac), styleNo = STYLE_NAMES.indexOf(styleName);
    const put = (x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, plain: boolean, top: number) => {
      W.pos.add(x, y, z);
      W.nor.add(nx * 127, ny * 127, nz * 127, 0);
      W.uvTop.add(u, v, top);
      W.wall.add(wallB[0], wallB[1], wallB[2], plain ? PLAIN : styleNo);
      W.acc.add(accB[0], accB[1], accB[2], seed);
    };
    const bays = (len: number) => (len < 1 ? 0 : Math.max(1, Math.round(len / style.bay)));
    const storeys = (h: number) => Math.max(1, Math.round(h / style.floor));

    if (b.lod && lod3d) {
      // Real 3D shape (3D BAG LoD2.2). First find each flat piece of wall, so that a whole number
      // of windows fits on it.
      const [v0, , i0, nWall, nRoof] = b.lod;
      const P = (k: number) => [lod3d.pos[(v0 + k) * 3] / 10, lod3d.pos[(v0 + k) * 3 + 1] / 10, lod3d.pos[(v0 + k) * 3 + 2] / 10];
      const planes = new Map<string, { lo: number; hi: number; top: number }>();
      const tris: { p: number[][]; n: number[]; t: number[]; plane: { lo: number; hi: number; top: number } }[] = [];
      for (let t = 0; t < nWall; t += 3) {
        const p = [P(lod3d.idx[i0 + t]), P(lod3d.idx[i0 + t + 1]), P(lod3d.idx[i0 + t + 2])], [a, bb, cc] = p;
        const ux = bb[0] - a[0], uy = bb[1] - a[1], uz = bb[2] - a[2], vx = cc[0] - a[0], vy = cc[1] - a[1], vz = cc[2] - a[2];
        let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const nl = Math.hypot(nx, ny, nz) || 1;
        nx /= nl; ny /= nl; nz /= nl;
        const hl = Math.hypot(nx, nz) || 1, tan = [-nz / hl, nx / hl]; // along the wall
        const key = `${Math.round(nx * 12)},${Math.round(nz * 12)},${Math.round(a[0] * nx + a[2] * nz)}`;
        const plane = planes.get(key) ?? planes.set(key, { lo: Infinity, hi: -Infinity, top: 0 }).get(key)!;
        for (const q of p) {
          const s = q[0] * tan[0] + q[2] * tan[1];
          plane.lo = Math.min(plane.lo, s);
          plane.hi = Math.max(plane.hi, s);
          plane.top = Math.max(plane.top, q[1]);
        }
        tris.push({ p, n: [nx, ny, nz], t: tan, plane });
      }
      for (const { p, n, t, plane } of tris) {
        const len = plane.hi - plane.lo, nb = bays(len), plain = small || !nb, ns = storeys(pitched ? Math.min(plane.top, b.eave!) : plane.top);
        const high = pitched ? Math.min(plane.top, b.eave!) : plane.top;
        for (const q of p) put(q[0], q[1], q[2], n[0], n[1], n[2], ((q[0] * t[0] + q[2] * t[1] - plane.lo) / len) * nb, (q[1] / high) * ns, plain, pitched ? 0 : plane.top);
      }
      for (let t = nWall; t < nWall + nRoof; t += 3) roofs.tri(P(lod3d.idx[i0 + t]), P(lod3d.idx[i0 + t + 1]), P(lod3d.idx[i0 + t + 2]), rc);
      return;
    }

    // Walls, wound so their front faces outward.
    let area = 0;
    for (let i = 0; i < ring.length; i++) {
      const [x0, z0] = ring[i], [x1, z1] = ring[(i + 1) % ring.length];
      area += x0 * z1 - x1 * z0;
    }
    const sign = area > 0 ? 1 : -1;
    for (let i = 0; i < ring.length; i++) {
      const [ax, az] = ring[i], [bx, bz] = ring[(i + 1) % ring.length];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 0.01) continue;
      const nx = (sign * (bz - az)) / len, nz = (sign * -(bx - ax)) / len;
      const nb = bays(len), plain = small || party[idx][i] || !nb, ns = storeys(wallH);
      const quad = [[ax, 0, az, 0, 0], [bx, 0, bz, nb, 0], [bx, wallH, bz, nb, ns], [ax, wallH, az, 0, ns]];
      for (const k of sign > 0 ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]) {
        const [x, y, z, uu, vv] = quad[k];
        put(x, y, z, nx, 0, nz, uu, vv, plain, pitched ? 0 : wallH);
      }
    }

    const at = (p: Pt, y: number) => [p[0], y, p[1]];
    if (pitched && ring.length === 4) {
      // Gable roof. Gable ends go on the shared (party) walls, or on the short sides.
      const len = (i: number) => Math.hypot(ring[(i + 1) % 4][0] - ring[i][0], ring[(i + 1) % 4][1] - ring[i][1]);
      const partyA = party[idx][0] || party[idx][2], partyB = party[idx][1] || party[idx][3];
      const gableOnB = partyB !== partyA ? partyB : len(1) + len(3) < len(0) + len(2);
      const r = gableOnB ? ring : [ring[1], ring[2], ring[3], ring[0]];
      const mid = (p: Pt, q: Pt): Pt => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
      const m12 = mid(r[1], r[2]), m30 = mid(r[3], r[0]);
      const E = b.eave!, R = b.ridge!;
      roofs.tri(at(r[0], E), at(r[1], E), at(m12, R), rc);
      roofs.tri(at(r[0], E), at(m12, R), at(m30, R), rc);
      roofs.tri(at(r[2], E), at(r[3], E), at(m30, R), rc);
      roofs.tri(at(r[2], E), at(m30, R), at(m12, R), rc);
      roofs.tri(at(r[1], E), at(r[2], E), at(m12, R), wc); // gable ends in wall colour
      roofs.tri(at(r[3], E), at(r[0], E), at(m30, R), wc);
    } else if (pitched && ring.length <= 10) {
      // Hipped roof up to a peak over the centre.
      const c: Pt = [ring.reduce((s, p) => s + p[0], 0) / ring.length, ring.reduce((s, p) => s + p[1], 0) / ring.length];
      for (let i = 0; i < ring.length; i++) roofs.tri(at(ring[i], b.eave!), at(ring[(i + 1) % ring.length], b.eave!), at(c, b.ridge!), rc);
    } else {
      const top = pitched ? (b.eave! + b.ridge!) / 2 : b.h;
      const contour = ring.map(([x, z]) => new THREE.Vector2(x, z));
      for (const [a, bb, cc] of THREE.ShapeUtils.triangulateShape(contour, [])) {
        roofs.tri(at(ring[a], top), at(ring[bb], top), at(ring[cc], top), rc);
      }
      if (pitched) {
        // Fill the gap between the eaves and the raised flat top.
        for (let i = 0; i < ring.length; i++) {
          const p = ring[i], q = ring[(i + 1) % ring.length];
          roofs.tri(at(p, b.eave!), at(q, b.eave!), at(q, top), wc);
          roofs.tri(at(p, b.eave!), at(q, top), at(p, top), wc);
        }
      }
    }
  });

  const group = new THREE.Group();
  group.add(W.mesh(), roofs.mesh());
  return group;
}
