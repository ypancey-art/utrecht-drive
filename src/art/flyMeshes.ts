// What you see of the flying places: the painted runway, pads and pie targets, the airfield hut and
// wind sock, the tower's lift and ladder, warm air, rings, balloons and the shadow under an aircraft.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BALLOONS, HUT, PADS, PAD_R, RUNWAY, SOCK, TARGETS, TARGET_R, THERMALS, TOWER } from '../game/flyPlaces';
import type { GroundPainter } from './groundMeshes';
import { Kit } from './aircraftMeshes';
import { clock } from './look';

const WHITE = 0xffffff, RED = 0xf2405a, SUN = 0xffc92e, DARK = 0x2b2f45, SKY = 0x2f9bff, STEEL = 0xc9d3e6;

/** On the ground itself, so it costs nothing extra to draw. */
export function paintFlyPlaces(ground: GroundPainter) {
  const c = Math.cos(RUNWAY.yaw), s = Math.sin(RUNWAY.yaw);
  const quad = (a0: number, a1: number, b0: number, b1: number) => {
    const P = (a: number, b: number) => [RUNWAY.x + c * a - s * b, 0, RUNWAY.z + s * a + c * b];
    return [...P(a0, b0), ...P(a1, b0), ...P(a1, b1), ...P(a0, b0), ...P(a1, b1), ...P(a0, b1)];
  };
  const L = RUNWAY.len / 2, W = RUNWAY.w / 2;
  ground.add(quad(-L - 1, L + 1, -W - 0.7, W + 0.7), SUN, [0, 0.4, 0, 0]);
  ground.add(quad(-L, L, -W, W), 0x59627f, [0, 1, 0, 0]);
  for (const e of [-1, 1]) for (let i = 0; i < 6; i++) ground.add(quad(e * (L - 9), e * (L - 2), -W + 1.2 + i * 2.05, -W + 2.4 + i * 2.05), WHITE, [0, 0.3, 0, 0]);
  for (let a = -L + 16; a < L - 16; a += 12) ground.add(quad(a, a + 6, -0.35, 0.35), WHITE, [0, 0.3, 0, 0]);
  const disc = (x: number, z: number, r: number, r0 = 0) => {
    const out: number[] = [], n = 28;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, b = ((i + 1) / n) * Math.PI * 2, P = (q: number, k: number) => [x + Math.cos(q) * k, 0, z + Math.sin(q) * k];
      out.push(...P(a, r), ...P(b, r), ...P(b, r0));
      if (r0) out.push(...P(a, r), ...P(b, r0), ...P(a, r0));
    }
    return out;
  };
  const plain: [number, number, number, number] = [0, 0.4, 0, 0];
  for (const [x, z] of PADS) {
    ground.add(disc(x, z, PAD_R + 0.8), SUN, plain);
    ground.add(disc(x, z, PAD_R), 0x3d7fd6, plain);
    ground.add(disc(x, z, PAD_R - 0.6, PAD_R - 1.2), WHITE, plain);
    const bar = (x0: number, x1: number, z0: number, z1: number) => [x + x0, 0, z + z0, x + x1, 0, z + z0, x + x1, 0, z + z1, x + x0, 0, z + z0, x + x1, 0, z + z1, x + x0, 0, z + z1];
    for (const b of [bar(-1.9, -1, -2.6, 2.6), bar(1, 1.9, -2.6, 2.6), bar(-1, 1, -0.45, 0.45)]) ground.add(b, WHITE, plain);
  }
  for (const [x, z] of TARGETS) [[TARGET_R, RED], [6.6, WHITE], [5.2, RED], [3.8, WHITE], [2.5, SUN]].forEach(([r, color]) => ground.add(disc(x, z, r), color, plain));
}

const picture = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
};
/** A board with words on it. */
function board(text: string, w: number, h: number, bg: string) {
  const map = picture(512, Math.round((512 * h) / w), (g) => {
    const H = g.canvas.height;
    g.fillStyle = '#1d2b52';
    g.fillRect(0, 0, 512, H);
    g.fillStyle = bg;
    g.fillRect(12, 12, 488, H - 24);
    g.fillStyle = '#1d2b52';
    g.font = `900 ${Math.round(H * 0.5)}px "Arial Rounded MT Bold", "Trebuchet MS", sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, 256, H / 2 + 4, 460);
  });
  // (Readable from both sides.)
  const both = mergeGeometries([new THREE.PlaneGeometry(w, h).translate(0, 0, 0.03), new THREE.PlaneGeometry(w, h).translate(0, 0, 0.03).rotateY(Math.PI)]);
  return new THREE.Mesh(both, new THREE.MeshBasicMaterial({ map }));
}

/** Hut, wind sock, lift and ladder. `cabin` is moved by the game. */
export function buildFlyPlaces() {
  const group = new THREE.Group();
  const k = new Kit(), [hx, hz] = HUT, yaw = -RUNWAY.yaw;
  // The control tower: a white drum with a red band and a glass room on top.
  k.add(new THREE.CylinderGeometry(1.5, 1.9, 5, 14), WHITE, hx, 2.5, hz).add(new THREE.CylinderGeometry(1.72, 1.78, 1, 14), RED, hx, 2.4, hz);
  k.add(new THREE.CylinderGeometry(2.4, 2, 1.7, 8), 0x8fdcff, hx, 5.9, hz).add(new THREE.CylinderGeometry(2.6, 2.6, 0.25, 8), RED, hx, 5.05, hz).add(new THREE.ConeGeometry(2.9, 1.3, 8), RED, hx, 7.4, hz).ball(SUN, hx, 8.2, hz, 0.3);
  k.box(DARK, hx + Math.cos(yaw - 1.57) * 1.75, 1, hz - Math.sin(yaw - 1.57) * 1.75, 0.2, 2, 1, 0, yaw - 1.57, 0);
  // The wind sock.
  const [sx, sz] = SOCK;
  k.bar(WHITE, [sx, 0, sz], [sx, 6, sz], 0.09);
  for (let i = 0; i < 5; i++) k.add(new THREE.CylinderGeometry(0.5 - i * 0.07, 0.43 - i * 0.07, 0.6, 10, 1, true), i % 2 ? WHITE : RED, sx + Math.cos(yaw) * (0.4 + i * 0.6), 5.7 - i * 0.1, sz - Math.sin(yaw) * (0.4 + i * 0.6), 0, yaw, Math.PI / 2);
  // The lift: four posts with rings, and a bridge onto the roof.
  const { lift, ladder, roof } = TOWER, H = roof + 3.4;
  for (const a of [-1.25, 1.25]) for (const b of [-1.25, 1.25]) k.box(SUN, lift.x + a, H / 2, lift.z + b, 0.18, H, 0.18);
  for (let y = 0; y <= H; y += H / 12) for (const b of [-1.25, 1.25]) k.box(WHITE, lift.x, y, lift.z + b, 2.5, 0.16, 0.12).box(WHITE, lift.x + 1.25, y, lift.z + b * 0, 0.12, 0.16, 2.5);
  k.box(RED, lift.x, H + 0.2, lift.z, 3, 0.4, 3).box(SUN, (lift.x + lift.inX) / 2 - 0.4, roof + 0.02, lift.z, 3.4, 0.1, 1.8);
  // The ladder: rails, rungs and safety hoops.
  const lx = ladder.x + 0.1;
  for (const b of [-0.45, 0.45]) k.box(RED, lx, roof / 2 + 0.6, ladder.z + b, 0.1, roof + 1.2, 0.1);
  for (let y = 0.4; y < roof + 0.8; y += 0.5) k.box(WHITE, lx, y, ladder.z, 0.07, 0.07, 0.9);
  for (let y = 3; y < roof; y += 4) k.add(new THREE.TorusGeometry(0.85, 0.05, 4, 10, Math.PI), SUN, lx, y, ladder.z, Math.PI / 2, 0, -Math.PI / 2);
  // On the roof: a rack for the gliders and a painted arrow towards the edge.
  const [rx, rz] = TOWER.rack;
  for (const b of [-2.6, 2.6]) k.bar(STEEL, [rx - 3.2, roof, rz + b], [rx - 3.2, roof + 2.4, rz + b], 0.07);
  k.bar(STEEL, [rx - 3.2, roof + 2.4, rz - 2.6], [rx - 3.2, roof + 2.4, rz + 2.6], 0.07);
  k.box(SUN, rx + 2, roof + 0.05, rz, 2.4, 0.05, 0.5).tris(SUN, rx + 3.1, roof + 0.08, rz - 0.9, rx + 4.4, roof + 0.08, rz, rx + 3.1, roof + 0.08, rz + 0.9);
  const solid = k.mesh();
  solid.receiveShadow = true;
  group.add(solid);

  const words: [string, number, number, number, number, number, number, string][] = [
    ['✈ VLIEGVELD', hx, 9.6, hz, 6, 1.5, yaw - 1.57 + Math.PI, '#ffd23b'],
    ['LIFT ⬆', lift.x + 1.4, 3.6, lift.z, 2.4, 0.9, Math.PI / 2, '#ffd23b'],
  ];
  for (const [text, x, y, z, w, h, turn, bg] of words) {
    const b = board(text, w, h, bg);
    b.position.set(x, y, z);
    b.rotation.y = turn;
    group.add(b);
  }
  // The cabin: a glass box you can look out of.
  const cabin = new THREE.Group(), glass = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.5, 2.2).translate(0, 1.3, 0), new THREE.MeshLambertMaterial({ color: 0xbfeaff, transparent: true, opacity: 0.28, depthWrite: false }));
  cabin.add(new Kit().box(RED, 0, 0.03, 0, 2.3, 0.12, 2.3).box(RED, 0, 2.6, 0, 2.3, 0.12, 2.3).mesh(), glass);
  cabin.position.set(lift.x, 0, lift.z);
  group.add(cabin);
  return { group, cabin };
}

/** Columns of warm air: slow swirls going up, with leaves in them. */
export function buildThermals() {
  const g = new THREE.CylinderGeometry(1, 0.82, 1, 20, 1, true).translate(0, 0.5, 0);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, uniforms: { clock }, fog: false, toneMapped: false,
    vertexShader: `varying vec2 u; varying float far; varying float face; void main() { u = uv; vec4 p = modelViewMatrix * instanceMatrix * vec4( position, 1.0 ); far = - p.z; vec3 n = mat3( modelViewMatrix ) * vec3( normal.x, 0.0, normal.z ); face = abs( dot( normalize( n ), normalize( p.xyz ) ) ); gl_Position = projectionMatrix * p; }`,
    fragmentShader: `varying vec2 u; varying float far; varying float face; uniform float clock;
      void main() {
        float s = fract( u.x * 3.0 + u.y * 2.2 - clock * 0.35 ), band = smoothstep( 0.0, 0.25, s ) * smoothstep( 0.6, 0.3, s );
        vec2 g = vec2( u.x * 40.0, ( u.y - clock * 0.07 ) * 52.0 ), id = floor( g );
        float puff = step( 0.95, fract( sin( id.x * 91.7 + id.y * 47.3 ) * 4375.5 ) ) * smoothstep( 0.4, 0.25, length( fract( g ) - 0.5 ) );
        float ends = smoothstep( 0.0, 0.12, u.y ) * smoothstep( 1.0, 0.7, u.y );
        float a = ( band * 0.3 + puff * 0.7 + 0.05 ) * ends * smoothstep( 0.05, 0.6, face ) * smoothstep( 650.0, 380.0, far ) * smoothstep( 2.0, 14.0, far );
        gl_FragColor = vec4( mix( vec3( 1.0, 0.86, 0.45 ), vec3( 1.0 ), puff + band * 0.3 ), a );
      }`,
  });
  const mesh = new THREE.InstancedMesh(g, mat, THERMALS.length), m = new THREE.Matrix4();
  THERMALS.forEach((t, i) => mesh.setMatrixAt(i, m.makeScale(t.r, t.top + 8, t.r).setPosition(t.x, 0, t.z)));
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  return mesh;
}

/** The rings of one course; the next one glows. */
export function ringMesh(rings: [number, number, number][], r: number) {
  const mesh = new THREE.InstancedMesh(new THREE.TorusGeometry(1, 0.075, 8, 30), new THREE.MeshBasicMaterial({ toneMapped: false }), rings.length);
  mesh.frustumCulled = false;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1), d = new THREE.Vector3(), p = new THREE.Vector3(), s = new THREE.Vector3(), col = new THREE.Color();
  return {
    mesh,
    /** next: the ring to fly through now; idle: the course has not begun, only the first ring shows. */
    draw(next: number, idle: boolean, time: number) {
      rings.forEach(([x, y, z], i) => {
        const a = rings[Math.max(0, i - 1)], b = rings[Math.min(rings.length - 1, i + 1)];
        const show = i === next || (!idle && i > next && i < next + 4);
        d.set(b[0] - a[0], 0, b[2] - a[2]).normalize();
        q.setFromUnitVectors(Z, d);
        const big = show ? r * (i === next ? 1 + Math.sin(time * 5) * 0.05 : 0.92) : 0;
        mesh.setMatrixAt(i, m.compose(p.set(x, y, z), q, s.set(big, big, big)));
        mesh.setColorAt(i, col.setHex(i === next ? SUN : i === rings.length - 1 ? 0x2bf08c : SKY));
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor!.needsUpdate = true;
    },
  };
}

export function balloonMesh() {
  const k = new Kit().ball(WHITE, 0, 0, 0, 1, 1.18, 1, 14).add(new THREE.ConeGeometry(0.16, 0.22, 6), WHITE, 0, -1.26, 0).bar(WHITE, [0, -1.3, 0], [0.12, -3, 0], 0.02, 0.02, 3).ball(0xfff6e0, 0.42, 0.5, 0.42, 0.3, 0.36, 0.3, 8);
  const mesh = new THREE.InstancedMesh(k.geometry(), new THREE.MeshLambertMaterial({ vertexColors: true }), BALLOONS.length);
  const colors = [0xff4f6d, 0xffc92e, 0x33a8ff, 0x3ecf6a, 0xa463f2, 0xff8a2a, 0xff7fbf], c = new THREE.Color(), m = new THREE.Matrix4();
  BALLOONS.forEach((_, i) => mesh.setColorAt(i, c.setHex(colors[i % colors.length])));
  mesh.frustumCulled = false;
  return {
    mesh,
    draw(time: number, popped: number[]) {
      BALLOONS.forEach(([x, y, z], i) => {
        const s = popped.includes(i) ? 0 : 3;
        mesh.setMatrixAt(i, m.makeScale(s, s, s).setPosition(x, y + Math.sin(time * 0.8 + i) * 0.8, z));
      });
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

/** The dark spot straight below: shows a child where the aircraft will come down. */
export function groundSpot() {
  const m = new THREE.Mesh(new THREE.CircleGeometry(1, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x101a3a, transparent: true, opacity: 0.35, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }));
  m.renderOrder = 1;
  return m;
}

const CRUST = 0xd9964a, CREAM = 0xfff6e4;
const pieGeo = () => new Kit().add(new THREE.CylinderGeometry(0.85, 0.65, 0.35, 16), CRUST).ball(CREAM, 0, 0.2, 0, 0.75, 0.3, 0.75).ball(0xff3f5f, 0, 0.55, 0, 0.16).geometry();
const splatGeo = () => {
  const k = new Kit().add(new THREE.CylinderGeometry(1.5, 1.7, 0.08, 16), CREAM, 0, 0.05, 0).ball(CREAM, 0, 0.1, 0, 0.9, 0.35, 0.9);
  for (let i = 0; i < 8; i++) k.ball(CREAM, Math.cos(i * 0.785) * (2 + (i % 3) * 0.35), 0.05, Math.sin(i * 0.785) * (2 + (i % 2) * 0.5), 0.32 + (i % 3) * 0.1, 0.08, 0.32, 8);
  return k.geometry();
};
let pies: [THREE.BufferGeometry, THREE.BufferGeometry, THREE.Material] | null = null;
export function flyingPie() {
  pies ??= [pieGeo(), splatGeo(), new THREE.MeshLambertMaterial({ vertexColors: true })];
  const [pie, splat, mat] = pies, m = new THREE.Mesh(pie, mat);
  return { mesh: m, land: () => (m.geometry = splat) };
}
