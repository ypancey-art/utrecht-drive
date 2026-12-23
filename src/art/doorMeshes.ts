// The doors that open: bright, with a lamp, a step, a mat and a house number, so you spot them from
// the street, plus the big fronts and tall signs of the shops. x runs along the wall, +z is outside.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Home } from '../game/homes';

const SHOP_LOOK = [{ main: 0x7a4fe0, second: 0xffd23b, icon: '🎩' }, { main: 0xff4f8f, second: 0x35d0c8, icon: '👕' }, { main: 0x1f9fe8, second: 0xffe14a, icon: '👟' }];
export const shopIcon = (i: number) => SHOP_LOOK[i].icon;

const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
type Box = [w: number, h: number, d: number, x: number, y: number, z: number, color: number, tilt?: number];
function boxes(list: Box[], more: THREE.BufferGeometry[] = []) {
  return mergeGeometries([...list.map(([w, h, d, x, y, z, color, tilt = 0]) => paint(new THREE.BoxGeometry(w, h, d).rotateX(tilt).translate(x, y, z), color)), ...more]);
}
function paint(g: THREE.BufferGeometry, color: number) {
  const out = g.index ? g.toNonIndexed() : g, c = new THREE.Color(color), n = out.getAttribute('position').count;
  out.deleteAttribute('uv');
  out.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).map((_, i) => [c.r, c.g, c.b][i % 3]), 3));
  return out;
}

const doorGeo = new Map<number, THREE.BufferGeometry>();
function doorGeometry(color: number) {
  let g = doorGeo.get(color);
  if (!g) {
    const pale = new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.35).getHex();
    doorGeo.set(color, (g = boxes([
      [1.75, 2.75, 0.16, 0, 1.37, -0.36, 0xffffff], // white frame
      [1.25, 2.3, 0.14, 0, 1.2, -0.29, color],
      [0.38, 0.6, 0.04, -0.28, 0.6, -0.21, pale], [0.38, 0.6, 0.04, 0.28, 0.6, -0.21, pale],
      [0.95, 0.6, 0.04, 0, 1.85, -0.21, 0xffe9a8], // little window with the light on
      [0.05, 0.6, 0.06, 0, 1.85, -0.2, 0xffffff],
      [2.1, 0.12, 0.75, 0, 2.82, -0.05, color, 0.22], // a small roof over it
      [1.8, 0.1, 0.7, 0, 0.05, -0.05, 0xd9d3c4], // the step
      [1.3, 0.05, 0.62, 0, 0.03, 0.62, color], [1.05, 0.06, 0.4, 0, 0.035, 0.62, 0xffd23b], // the mat
      [0.12, 0.12, 0.2, 1.08, 2.15, -0.3, 0x3a3f55],
    ], [
      paint(new THREE.SphereGeometry(0.06, 8, 6).translate(0.45, 1.15, -0.18), 0xffd23b),
      paint(new THREE.SphereGeometry(0.17, 10, 8).translate(1.08, 2.05, -0.12), 0xfff2b0), // the lamp
      ...[-1.15, 1.15].flatMap((x) => [
        paint(new THREE.CylinderGeometry(0.24, 0.17, 0.38, 10).translate(x, 0.19, -0.05), 0xe8683a),
        paint(new THREE.SphereGeometry(0.3, 8, 6).translate(x, 0.56, -0.05), 0x3fbf5a),
        paint(new THREE.SphereGeometry(0.11, 6, 5).translate(x + 0.12, 0.76, 0.1), 0xff6fae),
        paint(new THREE.SphereGeometry(0.11, 6, 5).translate(x - 0.13, 0.68, 0.14), 0xffe14a),
      ]),
    ])));
  }
  return g;
}

function canvas(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

// House numbers: one picture with all the digits.
let digits: THREE.Material | null = null;
function numberPlate(n: number) {
  digits ??= new THREE.MeshBasicMaterial({ map: canvas(640, 80, (g) => {
    g.fillStyle = '#20386b';
    g.fillRect(0, 0, 640, 80);
    g.fillStyle = '#fff';
    g.font = '900 68px system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (let i = 0; i < 10; i++) g.fillText(String(i), 32 + i * 64, 44);
  }) });
  const text = String(n);
  const g = mergeGeometries([...text].map((ch, i) => {
    const p = new THREE.PlaneGeometry(0.24, 0.32).translate(-1.12 + (i - (text.length - 1) / 2) * 0.24, 1.85, -0.27), uv = p.getAttribute('uv');
    for (let k = 0; k < 4; k++) uv.setX(k, (+ch + uv.getX(k)) / 10);
    return p;
  }));
  return new THREE.Mesh(g, digits);
}

/** The floating "you can go in here" sign, with a picture of what there is to do. One per home. */
const badges = new Map<string, THREE.SpriteMaterial>();
function marker(icon: string) {
  let badge = badges.get(icon);
  if (!badge) badges.set(icon, (badge = new THREE.SpriteMaterial({ map: canvas(128, 160, (g) => {
    g.lineWidth = 9;
    g.strokeStyle = '#1d2b52';
    g.fillStyle = '#ffd23b';
    g.beginPath();
    g.moveTo(64, 152);
    g.lineTo(36, 112);
    g.arc(64, 64, 55, Math.PI * 0.72, Math.PI * 0.28);
    g.closePath();
    g.stroke();
    g.fill();
    g.fillStyle = '#fff';
    g.beginPath();
    g.arc(64, 64, 45, 0, 7);
    g.fill();
    g.font = '62px system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(icon, 64, 69);
  }), transparent: true, depthWrite: false })));
  const s = new THREE.Sprite(badge);
  s.scale.set(1.5, 1.88, 1);
  return s;
}

/** An ordinary front door with its marker; `mark` is bobbed and faded by the caller. */
export function buildDoor(id: number, home: Home): { group: THREE.Group; mark: THREE.Sprite; dispose: () => void } {
  const door = new THREE.Mesh(doorGeometry(home.door), mat);
  door.castShadow = false;
  const plate = numberPlate(1 + (id * 7) % 148), mark = marker(home.icon);
  mark.position.set(0, 4.1, 0.3);
  return { group: new THREE.Group().add(door, plate, mark), mark, dispose: () => plate.geometry.dispose() };
}

/** A shop: a big colourful front with an awning and a tall sign you see from far away. */
export function buildShop(i: number, name: string): { group: THREE.Group; mark: THREE.Sprite } {
  const { main, second, icon } = SHOP_LOOK[i], W = 6.4;
  const stripes: Box[] = Array.from({ length: 10 }, (_, k) => [W / 10, 0.1, 1.5, -W / 2 + (k + 0.5) * (W / 10), 2.95, 0.3, k % 2 ? 0xffffff : second, 0.35]);
  const css = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
  const group = new THREE.Group();
  group.add(new THREE.Mesh(boxes([
    [W, 4.5, 0.14, 0, 2.25, -0.4, main],
    [1.7, 2.5, 0.1, 0, 1.25, -0.3, 0xffffff], [1.35, 2.3, 0.1, 0, 1.15, -0.25, second], [0.95, 1.2, 0.05, 0, 1.5, -0.18, 0xbfeaff],
    ...[-1, 1].flatMap((s): Box[] => [[1.9, 1.7, 0.1, s * 2, 1.55, -0.3, 0xffffff], [1.65, 1.45, 0.06, s * 2, 1.55, -0.23, 0xaee4ff], [1.9, 0.12, 0.35, s * 2, 0.68, -0.15, second],
      [0.35, 0.55, 0.2, s * 2 - 0.4, 1.05, -0.15, 0xff5a4e], [0.35, 0.75, 0.2, s * 2, 1.15, -0.15, 0xffc92e], [0.35, 0.45, 0.2, s * 2 + 0.4, 1, -0.15, 0x3ecf6a]]),
    [1.9, 0.05, 0.9, 0, 0.03, 0.6, 0xff4f6d],
    ...stripes,
  ]), mat));
  const board = new THREE.Mesh(new THREE.PlaneGeometry(W * 0.94, 1.15), new THREE.MeshBasicMaterial({ map: canvas(768, 144, (g) => {
    g.fillStyle = css(main);
    g.fillRect(0, 0, 768, 144);
    g.fillStyle = '#fff';
    g.font = '900 86px ui-rounded, "Arial Rounded MT Bold", system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineWidth = 14;
    g.strokeStyle = '#1d2b52';
    g.lineJoin = 'round';
    g.strokeText(`${icon} ${name}`, 384, 76, 730);
    g.fillText(`${icon} ${name}`, 384, 76, 730);
  }) }));
  board.position.set(0, 3.85, -0.31);
  group.add(board);
  const mark = new THREE.Sprite(new THREE.SpriteMaterial({ map: canvas(256, 320, (g) => {
    g.lineWidth = 16;
    g.strokeStyle = '#fff';
    g.fillStyle = css(main);
    g.beginPath();
    g.moveTo(128, 306);
    g.lineTo(72, 226);
    g.arc(128, 128, 112, Math.PI * 0.72, Math.PI * 0.28);
    g.closePath();
    g.stroke();
    g.fill();
    g.font = '130px system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(icon, 128, 138);
  }), transparent: true, depthWrite: false, depthTest: false, fog: false })); // also seen over trees and roofs
  mark.scale.set(5, 6.25, 1);
  group.add(mark);
  return { group, mark };
}
