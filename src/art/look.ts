// How the city is lit and coloured: sun, sky, clouds, reflections, tone curve and the shadow map
// of the whole city. Everything here is made in code; nothing is downloaded.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { MapData, Pt } from '../game/mapData';
import type { Tree } from '../game/scenery';

/** Bright toy city: warm sun, cool blue shadows, a deep blue sky with fat white clouds. */
export const look = {
  sunDir: [0.5, 0.62, 0.42], sun: 0xffe9c0, sunPower: 3.3,
  shade: 0x9cc2ff, bounce: 0xe0c4d8, shadePower: 2.25, // light from the sky (colours the shadows) and from the ground
  zenith: 0x1c86f2, horizon: 0xbdeafc, glow: 0xfff3c4,
  saturation: 1.14, exposure: 1, cloud: 0xffffff, cloudShade: 0xa9c6f5,
};
export const SUN_DIR = new THREE.Vector3(look.sunDir[0], look.sunDir[1], look.sunDir[2]).normalize();

/** Shared by all the shaders that move (water, flags). Seconds. */
export const clock = { value: 0 };

/** Our own tone curve. ACES greyed the colours out; this one keeps the hue and only rounds off the
 *  brightest parts. Must run before the first material is compiled. */
export function installToneCurve() {
  THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(
    'vec3 CustomToneMapping( vec3 color ) { return color; }',
    `vec3 CustomToneMapping( vec3 color ) {
      color *= toneMappingExposure;
      color = max( vec3( 0.0 ), mix( vec3( dot( color, vec3( 0.2126, 0.7152, 0.0722 ) ) ), color, ${look.saturation.toFixed(2)} ) );
      float p = max( color.r, max( color.g, color.b ) );
      if ( p > 0.7 ) {
        float q = 1.0 - 0.09 / ( p - 0.4 );
        color = mix( color * ( q / p ), vec3( q ), clamp( ( p - 1.0 ) * 0.15, 0.0, 0.35 ) );
      }
      return color;
    }`,
  );
}

const rgb = (hex: number) => new THREE.Vector3(((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255); // as shown on screen

function dome(linear: boolean) {
  return new THREE.Mesh(
    new THREE.SphereGeometry(1, 24, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, toneMapped: false, fog: false,
      uniforms: { zenith: { value: rgb(look.zenith) }, horizon: { value: rgb(look.horizon) }, glow: { value: rgb(look.glow) }, sun: { value: SUN_DIR } },
      vertexShader: 'varying vec3 d; void main() { d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
      fragmentShader: `uniform vec3 zenith, horizon, glow, sun; varying vec3 d;
        void main() {
          vec3 n = normalize( d );
          float s = max( dot( n, sun ), 0.0 );
          vec3 c = mix( horizon, zenith, pow( smoothstep( 0.0, 0.75, n.y ), 0.62 ) );
          c = mix( c, glow, pow( s, 6.0 ) * 0.35 + smoothstep( 0.9975, 0.9985, s ) );
          ${linear ? 'c = pow( c, vec3( 2.2 ) ) * ( 1.0 + 25.0 * smoothstep( 0.985, 0.995, s ) );' : ''}
          gl_FragColor = vec4( c, 1.0 );
        }`,
    }),
  );
}

/** Fat toy clouds: one instanced mesh that slowly circles the player. */
function clouds() {
  const puffs = [[0, 0, 0, 1], [1.05, -0.15, 0.1, 0.72], [-1.1, -0.12, 0, 0.78], [0.5, 0.45, -0.15, 0.7], [-0.45, 0.5, 0.1, 0.62], [1.8, -0.35, 0, 0.42], [-1.85, -0.35, 0.1, 0.45]];
  const geo = mergeGeometries(puffs.map(([x, y, z, r]) => mergeVertices(new THREE.IcosahedronGeometry(r, 2).deleteAttribute('uv').deleteAttribute('normal')).translate(x, y, z)).map((g) => (g.computeVertexNormals(), g)));
  const p = geo.getAttribute('position');
  for (let i = 0; i < p.count; i++) p.setY(i, Math.max(-0.42, p.getY(i))); // flat undersides
  const mat = new THREE.ShaderMaterial({
    fog: false, toneMapped: false,
    uniforms: { top: { value: rgb(look.cloud) }, low: { value: rgb(look.cloudShade) }, sun: { value: SUN_DIR }, haze: { value: rgb(look.horizon) } },
    vertexShader: `varying vec3 n; varying float h; void main() { n = mat3( modelMatrix ) * mat3( instanceMatrix ) * normal; h = position.y;
      gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4( position, 1.0 ); }`,
    fragmentShader: `uniform vec3 top, low, sun, haze; varying vec3 n; varying float h;
      void main() { float l = dot( normalize( n ), sun ) * 0.5 + 0.5 + h * 0.18;
        gl_FragColor = vec4( mix( mix( low, top, smoothstep( 0.25, 0.7, l ) ), haze, 0.12 ), 1.0 ); }`,
  });
  const N = 22, mesh = new THREE.InstancedMesh(geo, mat, N);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion();
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2 + Math.sin(i * 7.3) * 0.12, r = 480 + 110 * Math.sin(i * 3.1), s = 26 + 16 * Math.abs(Math.sin(i * 5.7));
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -a + Math.PI / 2);
    m.compose(new THREE.Vector3(Math.cos(a) * r, 95 + 135 * Math.abs(Math.sin(i * 2.4)), Math.sin(a) * r), q, new THREE.Vector3(s * 1.25, s * 0.8, s * 0.8));
    mesh.setMatrixAt(i, m);
  }
  mesh.frustumCulled = false;
  return mesh;
}

/** Sun, sky, fog and reflections. `update` keeps them around the camera. */
export function buildSky(scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
  scene.fog = new THREE.Fog(look.horizon, 230, 740);
  const sky = dome(false), puffs = clouds();
  sky.scale.setScalar(740);
  sky.renderOrder = -100; // draw first: the flat ground layers paint over it
  puffs.renderOrder = -99;
  sky.frustumCulled = false;
  scene.add(sky, puffs);

  // What car paint and glass reflect: the same sky, clouds and sun, above a green ground.
  const env = new THREE.Scene(), floor = new THREE.Mesh(new THREE.CircleGeometry(90, 24).rotateX(-Math.PI / 2).translate(0, -2, 0), new THREE.MeshBasicMaterial({ color: 0x55664a }));
  const envSky = dome(true), envClouds = clouds();
  envSky.scale.setScalar(95);
  envClouds.scale.setScalar(0.14);
  env.add(envSky, envClouds, floor);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(env, 0.02, 0.5, 100).texture;
  scene.environmentIntensity = 0.75;
  pmrem.dispose();

  scene.add(new THREE.HemisphereLight(look.shade, look.bounce, look.shadePower));
  const sun = new THREE.DirectionalLight(look.sun, look.sunPower);
  return {
    sun,
    update(camera: THREE.Camera, seconds: number) {
      clock.value = seconds % 3600;
      sky.position.copy(camera.position);
      puffs.position.set(camera.position.x, 0, camera.position.z);
      puffs.rotation.y = seconds * 0.004;
    },
  };
}

/** Small tiling texture with random patterns: r soft blotches, g grass blades, b little dots, a fine grain. */
export const noiseTexture = (() => {
  let tex: THREE.DataTexture | null = null;
  return () => {
    if (tex) return tex;
    const N = 256, d = new Uint8Array(N * N * 4);
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const soft = (cells: number) => { // smooth value noise that tiles
      const g = Float32Array.from({ length: cells * cells }, rnd), k = N / cells;
      return (x: number, y: number) => {
        const fx = x / k, fy = y / k, ix = Math.floor(fx), iy = Math.floor(fy), u = fx - ix, v = fy - iy;
        const su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v), at = (a: number, b: number) => g[(a % cells) + (b % cells) * cells];
        return (at(ix, iy) * (1 - su) + at(ix + 1, iy) * su) * (1 - sv) + (at(ix, iy + 1) * (1 - su) + at(ix + 1, iy + 1) * su) * sv;
      };
    };
    const a = soft(8), b = soft(21), c = soft(64), blade = soft(128);
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const i = (y * N + x) * 4;
        d[i] = 255 * (a(x, y) * 0.55 + b(x, y) * 0.3 + c(x, y) * 0.15);
        d[i + 1] = 255 * (blade(x, y) * 0.5 + c(x, (y * 3) % N) * 0.5);
        d[i + 3] = 255 * rnd();
      }
    for (let k = 0; k < 46; k++) { // dots: little flowers
      const cx = Math.floor(rnd() * N), cy = Math.floor(rnd() * N), v = 130 + Math.floor(rnd() * 125);
      for (let dx = -3; dx <= 3; dx++) for (let dy = -3; dy <= 3; dy++) if (dx * dx + dy * dy < 11) d[(((cy + dy + N) % N) * N + ((cx + dx + N) % N)) * 4 + 2] = v;
    }
    tex = new THREE.DataTexture(d, N, N);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return tex;
  };
})();

export const MASK_HALF = 800; // m: the shadow picture covers -800..800
/** A picture of the whole city from above, drawn once: red = in the sun, green = open to the sky.
 *  Gives every building and tree a shadow and a soft dark foot far beyond the moving shadow area. */
export function bakeShadows(map: MapData, trees: Tree[], size: number) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, size, size);
  const k = size / (MASK_HALF * 2), X = (v: number) => (v + MASK_HALF) * k;
  g.globalCompositeOperation = 'multiply';
  const dx = -SUN_DIR.x / SUN_DIR.y, dz = -SUN_DIR.z / SUN_DIR.y; // where the shadow of a 1 m pole ends
  // Shadows first as one shape each, so overlapping ones don't get darker (red can only be 0 once).
  g.fillStyle = '#00ffff';
  const poly = (pts: Pt[]) => {
    pts.forEach(([x, z], i) => (i ? g.lineTo(X(x), X(z)) : g.moveTo(X(x), X(z))));
    g.closePath();
  };
  for (const b of map.buildings) {
    if (b.h < 3) continue;
    const h = b.eave ? (b.eave + (b.ridge ?? b.eave)) / 2 : b.h, sx = dx * h, sz = dz * h;
    g.beginPath();
    for (let i = 0; i < b.pts.length - 1; i++) {
      const p = b.pts[i], q = b.pts[i + 1];
      // Only walls turned one way: together with the far end that covers the whole shadow, and
      // all pieces wind the same way, so they add up instead of cutting holes.
      if ((q[0] - p[0]) * sz - (q[1] - p[1]) * sx > 0) poly([p, q, [q[0] + sx, q[1] + sz], [p[0] + sx, p[1] + sz]]);
    }
    g.fill();
  }
  for (const t of trees) {
    const h = t.h * 0.62;
    g.beginPath();
    g.ellipse(X(t.x + dx * h), X(t.z + dz * h), t.crown * 0.62 * k, t.crown * 0.42 * k, Math.atan2(dz, dx), 0, 7);
    g.fill();
  }
  // Soft dark edges where walls and trunks meet the ground.
  g.strokeStyle = '#ff00ff';
  const feet = new Path2D();
  for (const b of map.buildings) b.pts.forEach(([x, z], i) => (i ? feet.lineTo(X(x), X(z)) : feet.moveTo(X(x), X(z))));
  for (const [w, a] of [[4.4, 0.24], [1.6, 0.36]]) {
    g.globalAlpha = a;
    g.lineWidth = w * k;
    g.stroke(feet);
  }
  g.fillStyle = '#ff00ff';
  for (const [r, a] of [[1, 0.2], [0.55, 0.25]]) {
    g.globalAlpha = a;
    for (const t of trees) {
      g.beginPath();
      g.arc(X(t.x), X(t.z), t.crown * 0.42 * r * k, 0, 7);
      g.fill();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.flipY = false;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.anisotropy = 4;
  return tex;
}
