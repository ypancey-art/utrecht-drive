// The flat ground: grass, parks, paths, pavements, streets and road paint. All layers of one
// 200 m square are one mesh, so the ground costs one draw call per square instead of one per layer.
// Later pieces lie on top of earlier ones. They are drawn from the top down, and the stencil buffer
// skips every pixel that already has its ground, so no pixel is worked out twice.
import * as THREE from 'three';
import { MASK_HALF, noiseTexture } from './look';

const TILE = 200, HALF = 1000;
/** Surface pattern: how much grass, asphalt grain, paving tiles and little flowers. */
export type Pattern = [grass: number, grain: number, tiles: number, flowers: number];

class Tile {
  pos: number[] = [];
  col: number[] = [];
  pat: number[] = [];
}

export class GroundPainter {
  private tiles = new Map<number, Tile>();
  private c = new THREE.Color();

  /** Adds flat triangles (x, y, z per corner; y is ignored) on top of everything painted before. */
  add(pos: ArrayLike<number>, hex: number | ((x: number, z: number) => number), pattern: Pattern) {
    for (let i = 0; i < pos.length; i += 9) {
      const t = [pos[i], pos[i + 2], pos[i + 3], pos[i + 5], pos[i + 6], pos[i + 8]];
      const color = typeof hex === 'number' ? hex : hex((t[0] + t[2] + t[4]) / 3, (t[1] + t[3] + t[5]) / 3);
      const x0 = Math.floor(Math.min(t[0], t[2], t[4]) / TILE), x1 = Math.floor(Math.max(t[0], t[2], t[4]) / TILE);
      const z0 = Math.floor(Math.min(t[1], t[3], t[5]) / TILE), z1 = Math.floor(Math.max(t[1], t[3], t[5]) / TILE);
      if (x0 === x1 && z0 === z1) this.put(x0, z0, t, color, pattern);
      else
        for (let x = x0; x <= x1; x++) {
          const strip = clip(clip(t, 0, x * TILE, 1), 0, (x + 1) * TILE, -1);
          if (strip.length >= 6)
            for (let z = z0; z <= z1; z++) this.put(x, z, clip(clip(strip, 1, z * TILE, 1), 1, (z + 1) * TILE, -1), color, pattern);
        }
    }
  }

  private put(x: number, z: number, ring: number[], hex: number, pattern: Pattern) {
    if (ring.length < 6 || Math.abs(x * TILE + TILE / 2) > HALF || Math.abs(z * TILE + TILE / 2) > HALF) return;
    const k = x * 4096 + z, t = this.tiles.get(k) ?? this.tiles.set(k, new Tile()).get(k)!;
    this.c.setHex(hex);
    for (let i = 2; i < ring.length - 2; i += 2) {
      t.pos.push(ring[0], 0, ring[1], ring[i], 0, ring[i + 1], ring[i + 2], 0, ring[i + 3]);
      for (let j = 0; j < 3; j++) {
        t.col.push(this.c.r, this.c.g, this.c.b);
        t.pat.push(pattern[0] * 255, pattern[1] * 255, pattern[2] * 255, pattern[3] * 255);
      }
    }
  }

  build(mask: THREE.Texture | null): THREE.Group {
    const group = new THREE.Group(), mat = groundMaterial(mask);
    for (const t of this.tiles.values()) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(topDown(t.pos, 9), 3));
      g.setAttribute('color', new THREE.BufferAttribute(topDown(t.col, 9), 3));
      g.setAttribute('pat', new THREE.BufferAttribute(Uint8Array.from(topDown(t.pat, 12)), 4, true));
      const m = new THREE.Mesh(g, mat);
      m.renderOrder = -20; // before everything else, without writing depth: no flickering between layers
      m.receiveShadow = true;
      group.add(m);
    }
    return group;
  }
}

/** The triangles (n numbers each) in the opposite order. */
function topDown(list: number[], n: number) {
  const out = new Float32Array(list.length);
  for (let i = 0; i < list.length; i += n) for (let j = 0; j < n; j++) out[list.length - n - i + j] = list[i + j];
  return out;
}

/** Cuts a convex shape (x, z, x, z, ...) at a line along one axis, keeping the side `sign` points to. */
function clip(r: number[], axis: 0 | 1, at: number, sign: 1 | -1) {
  const out: number[] = [];
  for (let i = 0; i < r.length; i += 2) {
    const j = (i + 2) % r.length, a = (r[i + axis] - at) * sign, b = (r[j + axis] - at) * sign;
    if (a >= 0) out.push(r[i], r[i + 1]);
    if (a >= 0 !== b >= 0) {
      const s = a / (a - b), o = r[i + 1 - axis] + (r[j + 1 - axis] - r[i + 1 - axis]) * s;
      out.push(axis ? o : at, axis ? at : o);
    }
  }
  return out;
}

function groundMaterial(mask: THREE.Texture | null) {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, depthWrite: false, stencilWrite: true, stencilRef: 1, stencilFunc: THREE.NotEqualStencilFunc, stencilZPass: THREE.ReplaceStencilOp });
  mat.onBeforeCompile = (s) => {
    s.uniforms.noiseMap = { value: noiseTexture() };
    s.uniforms.maskMap = { value: mask };
    // Everything is flat: the normal always points up (also for triangles that were wound the other way).
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 pat; varying vec4 vPat; varying vec2 vXZ;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPat = pat; vXZ = position.xz;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec4 vPat; varying vec2 vXZ; uniform sampler2D noiseMap, maskMap;')
      .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz ); vec3 nonPerturbedNormal = normal;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec4 big = texture2D( noiseMap, vXZ / 61.0 ), fine = texture2D( noiseMap, vXZ / 5.3 );
        float blot = smoothstep( 0.3, 0.7, big.r );
        // Grass: sunny and shady patches, blades, daisies and buttercups.
        diffuseColor.rgb *= mix( vec3( 1.0 ), mix( vec3( 0.7, 0.86, 0.75 ), vec3( 1.22, 1.1, 0.8 ), blot ) * ( 0.8 + 0.4 * fine.g ), vPat.x );
        diffuseColor.rgb = mix( diffuseColor.rgb, mix( vec3( 1.0, 0.72, 0.06 ), vec3( 1.0 ), step( 0.75, fine.b ) ), smoothstep( 0.3, 0.5, fine.b ) * vPat.w * smoothstep( 0.42, 0.55, big.r ) );
        // Asphalt: grain and worn patches.
        diffuseColor.rgb *= 1.0 + vPat.y * ( ( fine.a - 0.5 ) * 0.22 + ( big.r - 0.5 ) * 0.3 );
        // Paving: rows of slabs, some lighter than others.
        vec2 slab = vXZ / vec2( 0.9, 0.6 ); slab.x += 0.5 * mod( floor( slab.y ), 2.0 );
        vec2 e = abs( fract( slab ) - 0.5 ), fw = fwidth( slab );
        float seam = max( smoothstep( 0.45 - fw.x, 0.47 + fw.x, e.x ), smoothstep( 0.43 - fw.y, 0.46 + fw.y, e.y ) ) * clamp( 1.0 - 1.6 * max( fw.x, fw.y ), 0.0, 1.0 );
        diffuseColor.rgb *= 1.0 - vPat.z * ( seam * 0.2 + ( 0.5 - big.r ) * 0.25 );`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        vec4 city = texture2D( maskMap, vXZ / ${(MASK_HALF * 2).toFixed(1)} + 0.5 );
        // Near the player the real shadows do the work; further away the baked ones take over.
        float far = smoothstep( 34.0, 52.0, length( vViewPosition ) );
        reflectedLight.directDiffuse *= mix( 1.0, city.r, far ) * mix( 1.0, city.g, 0.55 );
        reflectedLight.indirectDiffuse *= mix( 1.0, city.g, 0.85 );`);
  };
  return mat;
}
