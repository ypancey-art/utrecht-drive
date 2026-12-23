// Façade pictures. Every style has two ground-floor pictures and four for the floors above, each
// one window bay wide and one storey high. The shader deals them out over a wall, so no two bays
// have to look the same, and all buildings together still use one material.
// A picture has three parts: fixed colours (glass, frames, flowers), wall (gets the building's own
// colour) and accent (doors, awnings, panels, railings: gets the building's accent colour).
import * as THREE from 'three';

export const CELL = 128, GROUND = 2, UPPER = 4, CELLS = GROUND + UPPER;

/** Paints on the three parts at once, so that each spot belongs to exactly one of them. */
class Brush {
  readonly g: CanvasRenderingContext2D[];
  constructor() {
    this.g = [0, 1, 2].map(() => {
      const c = document.createElement('canvas');
      c.width = c.height = CELL;
      return c.getContext('2d', { willReadFrequently: true })!;
    });
  }
  private all(part: number, color: string, draw: (g: CanvasRenderingContext2D) => void) {
    this.g.forEach((g, i) => {
      g.fillStyle = i === part ? color : '#000';
      draw(g);
    });
  }
  private grey = (v: number) => `rgb(${v * 255},${v * 255},${v * 255})`;
  fix(color: string, x: number, y: number, w: number, h: number) { this.all(0, color, (g) => g.fillRect(x, y, w, h)); }
  wall(shade: number, x: number, y: number, w: number, h: number) { this.all(1, this.grey(shade), (g) => g.fillRect(x, y, w, h)); }
  accent(shade: number, x: number, y: number, w: number, h: number) { this.all(2, this.grey(shade), (g) => g.fillRect(x, y, w, h)); }
  dot(color: string, x: number, y: number, r: number) {
    this.all(0, color, (g) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); });
  }
  shape(color: string | null, pts: number[], shade = 1) { // null: accent
    this.all(color ? 0 : 2, color ?? this.grey(shade), (g) => {
      g.beginPath();
      for (let i = 0; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
      g.fill();
    });
  }
  /** Darkens everything a little (shadow under a balcony or awning). */
  shadow(x: number, y: number, w: number, h: number, a = 0.28) {
    for (const g of this.g) {
      g.fillStyle = `rgba(0,0,0,${a})`;
      g.fillRect(x, y, w, h);
    }
  }
}

const FLOWERS = ['#ff4f6d', '#ffd23b', '#ff8ac4', '#ffffff', '#ff8a2a', '#b06bf0'];
const CURTAINS = ['#ff9d8a', '#ffe08a', '#a8e6cf', '#c9b6ff', '#ffffff'];
const LEAF = '#3fa34d';

function windowPane(b: Brush, x: number, y: number, w: number, h: number, v: number, frame = '#ffffff', bars = 1) {
  b.shadow(x - 3, y - 3, w + 10, h + 10, 0.18);
  b.fix(frame, x - 5, y - 5, w + 10, h + 10);
  if (v === 2) { // somebody is home
    b.fix('#ffd36b', x, y, w, h);
    b.fix('#ffe9a6', x, y, w, h * 0.45);
  } else {
    b.fix('#2d6fa3', x, y, w, h);
    b.fix('#4f9fd0', x, y, w, h * 0.55);
    b.fix('#9fdcf5', x, y, w, h * 0.22);
    b.shape('#c8eefb', [x + w * 0.55, y, x + w * 0.75, y, x + w * 0.45, y + h, x + w * 0.25, y + h]);
  }
  const c = CURTAINS[(v * 2 + Math.round(w)) % CURTAINS.length];
  if (v !== 3) {
    b.fix(c, x, y, w * 0.15, h);
    b.fix(c, x + w * 0.85, y, w * 0.15, h);
  } else b.fix(c, x, y, w, h * 0.38); // blind half down
  if (v === 1) { // a plant on the sill
    b.fix('#e2704a', x + w * 0.42, y + h - 9, 10, 9);
    b.dot(LEAF, x + w * 0.42 + 5, y + h - 14, 8);
  }
  for (let i = 1; i <= bars; i++) b.fix(frame, x + (w * i) / (bars + 1) - 2, y, 4, h);
}

function flowerBox(b: Brush, x: number, y: number, w: number, k: number) {
  b.shadow(x - 1, y + 9, w + 4, 8, 0.25);
  b.accent(0.92, x, y, w, 11);
  for (let i = 0; i * 8 + 4 < w; i++) {
    b.dot(LEAF, x + 4 + i * 8, y - 1, 5.5);
    b.dot(FLOWERS[(i + k) % FLOWERS.length], x + 4 + i * 8, y - 4 - (i % 2) * 3, 4);
  }
}

function door(b: Brush, x: number, y: number, w: number) {
  b.fix('#ffffff', x - 5, y - 6, w + 10, CELL - y + 6);
  b.accent(1, x, y, w, CELL - y);
  b.accent(0.75, x + 4, y + (CELL - y) * 0.55, w - 8, (CELL - y) * 0.32);
  b.fix('#8fd3ef', x + 5, y + 8, w - 10, (CELL - y) * 0.32);
  b.dot('#ffe27a', x + w - 5, y + (CELL - y) * 0.52, 2.5);
  b.fix('#c9a27a', x - 3, CELL - 4, w + 6, 4); // doorstep
}

function awning(b: Brush, x: number, y: number, w: number, h: number) {
  const n = Math.round(w / 14), s = w / n;
  for (let i = 0; i < n; i++) {
    if (i % 2) b.fix('#ffffff', x + i * s, y, s + 0.5, h);
    else b.accent(1, x + i * s, y, s + 0.5, h);
    for (const [part, g] of b.g.entries()) { // scalloped edge
      g.fillStyle = part === (i % 2 ? 0 : 2) ? '#fff' : '#000';
      g.beginPath();
      g.arc(x + (i + 0.5) * s, y + h, s / 2, 0, Math.PI);
      g.fill();
    }
  }
  b.shadow(x, y + h + s / 2, w, 9, 0.3);
}

const brick = (b: Brush, light = 0.9) => {
  for (let r = 0; r < 16; r++)
    for (let c = 0; c < 8; c++) if ((r * 5 + c * 3 + ((r * c) % 4)) % 5 === 0) b.wall(light, c * 16 + (r % 2) * 8, r * 8, 15, 7);
  b.shadow(0, 0, 0, 0);
  for (let y = 7; y < CELL; y += 8) b.wall(0.84, 0, y, CELL, 1);
};

/** Terraced houses: a door and a window below, windows with shutters or flower boxes above. */
function house(b: Brush, ground: boolean, v: number, band = false) {
  brick(b);
  if (ground) {
    if (v === 0) {
      windowPane(b, 12, 34, 60, 56, 1);
      flowerBox(b, 8, 98, 68, 0);
      door(b, 90, 40, 28);
      b.accent(0.9, 82, 26, 44, 7); // little canopy
      b.shadow(82, 33, 44, 5);
    } else {
      door(b, 12, 40, 28);
      windowPane(b, 58, 34, 58, 56, 0);
      awning(b, 52, 20, 70, 13);
    }
  } else {
    const w = v === 3 ? 76 : 52, x = (CELL - w) / 2;
    windowPane(b, x, 28, w, 54, v, '#ffffff', v === 3 ? 2 : 1);
    if (v === 0 || v === 2) { // shutters
      for (const sx of [x - 25, x + w + 7]) {
        b.accent(1, sx, 24, 18, 62);
        for (let y = 30; y < 82; y += 8) b.accent(0.78, sx + 3, y, 12, 3);
      }
    }
    if (v === 1) flowerBox(b, x - 5, 90, w + 10, 2);
    else b.fix('#fff6e0', x - 7, 88, w + 14, 5);
  }
  if (band) b.fix('#fff6e0', 0, 0, CELL, 7);
}

/** Gallery flats: long balconies with coloured panels, laundry, plants and parasols. */
function gallery(b: Brush, ground: boolean, v: number, slats = false) {
  if (ground) { // storage doors and entrances
    b.wall(0.9, 0, 0, CELL, CELL);
    if (v === 0) {
      door(b, 14, 44, 34);
      door(b, 78, 44, 34);
    } else {
      b.accent(0.9, 0, 30, CELL, 98);
      windowPane(b, 14, 44, 46, 60, 0);
      door(b, 82, 42, 32);
    }
    b.fix('#fffaf0', 0, 0, CELL, 14);
    b.shadow(0, 14, CELL, 8);
    return;
  }
  if (slats) for (let x = 0; x < CELL; x += 8) b.wall(x % 16 ? 0.94 : 0.82, x, 0, 8, 92);
  else b.accent(0.98, 0, 0, CELL, 92);
  b.shadow(0, 0, CELL, 12, 0.32); // under the balcony above
  if (v === 3) {
    windowPane(b, 10, 22, 62, 46, 3);
    b.fix('#ffffff', 86, 18, 32, 74);
    b.accent(0.7, 90, 22, 24, 70);
  } else {
    windowPane(b, 10, 22, 46, 46, v);
    windowPane(b, 74, 22, 44, 46, (v + 1) % 3);
  }
  // Balcony: a light floor edge and a panel that is plain, coloured or striped.
  if (v === 1) b.accent(1, 0, 74, CELL, 40);
  else if (v === 2) for (let x = 0; x < CELL; x += 16) x % 32 ? b.accent(0.95, x, 74, 16, 40) : b.wall(1, x, 74, 16, 40);
  else b.wall(1, 0, 74, CELL, 40);
  b.fix('#ffffff', 0, 70, CELL, 5);
  b.fix('#fffaf0', 0, 114, CELL, 14);
  b.shadow(0, 112, CELL, 3, 0.25);
  if (v === 0) flowerBox(b, 20, 74, 60, 1);
  if (v === 3) { // laundry over the railing
    b.fix('#ff6f91', 18, 72, 16, 22);
    b.fix('#ffd23b', 38, 72, 13, 18);
    b.fix('#5cc8ff', 54, 72, 18, 24);
  }
}

const GOODS = ['#ff5a5f', '#ffd23b', '#4fd18b', '#5cc8ff', '#b06bf0', '#ff9d3b'];
/** Shops: glass, goods and a striped awning below; bright panels above. */
function shop(b: Brush, ground: boolean, v: number) {
  if (ground) {
    b.fix('#fffaf0', 0, 0, CELL, CELL);
    b.accent(1, 0, 0, CELL, 26); // where the name goes
    b.fix('#ffe9ae', 6, 34, 116, 88);
    b.fix('#fff6d8', 6, 34, 116, 30);
    for (let i = 0; i < 6; i++) { // goods in the window
      const x = 12 + i * 13, h = 14 + ((i * 7 + v * 5) % 4) * 6, c = GOODS[(i * 5 + v * 2) % 6];
      if ((i + v) % 2) b.fix(c, x, 118 - h, 11, h);
      else b.dot(c, x + 5, 112, 6);
    }
    b.fix('#d9a066', 8, 118, 78, 4);
    b.fix('#ffffff', 90, 34, 4, 94);
    b.fix('#2d6fa3', 94, 34, 30, 94);
    b.fix('#6fbbe0', 97, 38, 24, 60);
    awning(b, 0, 26, CELL, 18);
    b.fix('#fffaf0', 0, 122, 90, 6);
  } else {
    b.wall(1, 0, 0, CELL, CELL);
    if (v === 0) windowPane(b, 10, 30, 108, 56, 0, '#ffffff', 2);
    else if (v === 1) windowPane(b, 10, 30, 108, 56, 2, '#ffffff', 2);
    else {
      b.accent(v === 2 ? 1 : 0.85, 10, 26, 108, 64);
      windowPane(b, v === 2 ? 20 : 64, 36, 42, 44, 1);
    }
    b.fix('#fffaf0', 0, 118, CELL, 10);
  }
}

/** Offices and new flats: big windows in a coloured frame. */
function office(b: Brush, ground: boolean, v: number, bricks = false) {
  if (bricks) brick(b);
  const w = bricks ? 66 : 98, x = (CELL - w) / 2;
  if (ground) {
    if (v === 0) windowPane(b, x, 24, w, 88, 0, '#ffffff', 2);
    else {
      b.accent(1, 24, 18, 80, 110);
      door(b, 34, 40, 27);
      door(b, 67, 40, 27);
    }
    return;
  }
  b.accent(v === 1 ? 1 : 0.88, x - 11, 17, w + 22, 90);
  windowPane(b, x, 28, w, 68, v, '#ffffff', bricks ? 1 : 2);
  if (v === 3) awning(b, x - 11, 14, w + 22, 14);
}

function school(b: Brush, ground: boolean, v: number) {
  const k = (v + (ground ? 1 : 0)) % 4;
  for (let i = 0; i < 4; i++) (i + k) % 2 ? b.accent(1 - i * 0.04, i * 32, 0, 32, CELL) : b.wall(1, i * 32, 0, 32, CELL);
  windowPane(b, 14, 22, 100, 62, v, '#ffffff', 2);
  if (ground && v) door(b, 48, 40, 32);
  const paper = ['#ff5a5f', '#ffd23b', '#4fd18b', '#ffffff', '#b06bf0']; // drawings on the glass
  for (let i = 0; i < 5; i++) if ((i + v) % 2) b.fix(paper[i], 20 + i * 18, 58 + (i % 2) * 6, 11, 14);
  b.fix('#fffaf0', 0, 118, CELL, 10);
}

function arch(b: Brush, church: boolean, v: number) {
  brick(b);
  const y0 = 46, r = 22;
  for (const [grow, c] of [[6, '#fff6e0'], [0, '#3a78c0']] as const) {
    b.fix(c, 64 - r - grow, y0, (r + grow) * 2, 72);
    b.dot(c, 64, y0, r + grow);
  }
  const glass = church ? ['#ffd23b', '#ff5a5f', '#4fd18b', '#5cc8ff', '#b06bf0'] : ['#2ec4b6', '#fff6e0', '#2f8fd0'];
  for (let i = 0; i < 12; i++) b.fix(glass[(i * 2 + v) % glass.length], 45 + (i % 3) * 13, y0 - 6 + Math.floor(i / 3) * 18, 11, 15);
}

export interface Style {
  bay: number; // metres per window column
  floor: number; // metres per storey
  draw: (b: Brush, ground: boolean, v: number) => void;
  walls?: number[]; // own bright wall colours; without them the colour of the real street is the start
  accents?: number[];
}
const PASTEL = [0xfff0d0, 0xffdf8c, 0xb9ece0, 0xffc9ad, 0xc4e0ff, 0xf6cfe6];
const WARM = [0xf08a5a, 0xf5b04f, 0xe8695a, 0xf7d26b, 0xffe6bd];
export const ACCENTS = [0xf2473f, 0xffa51f, 0x12b5a6, 0x2f7df0, 0x8a4fd8, 0xff5fa2, 0x4fae3a, 0xff7424];
const gal = (b: Brush, ground: boolean, v: number) => gallery(b, ground, v);
const home = (b: Brush, ground: boolean, v: number) => house(b, ground, v);
const homeBand = (b: Brush, ground: boolean, v: number) => house(b, ground, v, true);
const flats: Pick<Style, 'bay' | 'floor' | 'draw' | 'walls'> = { bay: 3.6, floor: 2.8, draw: gal, walls: PASTEL };

export const STYLES: Record<string, Style> = {
  prewar: { bay: 2.9, floor: 3.2, draw: home },
  house60: { bay: 3.2, floor: 2.8, draw: home },
  eighties: { bay: 3.2, floor: 2.9, draw: home },
  row62: { bay: 3.4, floor: 2.85, draw: homeBand, walls: WARM },
  row02: { bay: 3.2, floor: 2.8, draw: home, walls: WARM },
  row70: { bay: 3.4, floor: 2.9, draw: homeBand, walls: WARM },
  row63w: { bay: 3.3, floor: 2.8, draw: home, walls: PASTEL },
  timber: { bay: 3.4, floor: 2.8, draw: home, walls: [0x4fa6b8, 0x5b8fd0, 0x7fb86a, 0xf0b04f] },
  // Rode Flat and friends: the colour of the real panels decides the accent.
  flat: { ...flats, accents: [0xf2473f, 0xff7424, 0xff5fa2] },
  flatBlue: { ...flats, accents: [0x2f7df0, 0x12b5a6, 0x8a4fd8] },
  flatWarm: { ...flats, accents: [0xffa51f, 0xff7424, 0x4fae3a] },
  flatSand: { ...flats, walls: [0xffe0a3, 0xffd0a0, 0xfff0d0], accents: [0x12b5a6, 0xf2473f, 0x2f7df0] },
  woodSlat: { bay: 3.6, floor: 3, draw: (b, g, v) => gallery(b, g, v, true), walls: [0xe8a35c, 0xd98a4a] },
  panel: { bay: 3.4, floor: 3.3, draw: school, walls: [0xffd23b, 0xfff0d0, 0xb9ece0], accents: [0x2f7df0, 0xf2473f, 0x12b5a6, 0x8a4fd8] },
  shops: { bay: 5, floor: 4, draw: shop, walls: [0xffe6bd, 0xffc9ad, 0xb9ece0, 0xffdf8c] },
  brickOffice: { bay: 2.6, floor: 3.2, draw: (b, g, v) => office(b, g, v, true), walls: [0xf0714a, 0xe85f55], accents: [0xffc52e, 0x12b5a6, 0xfff0d0] },
  modern: { bay: 3.4, floor: 3, draw: (b, g, v) => office(b, g, v) },
  church: { bay: 3.2, floor: 6, draw: (b, _g, v) => arch(b, true, v), walls: [0xe08a5a, 0xd9774f] },
  mosque: { bay: 3.4, floor: 5, draw: (b, _g, v) => arch(b, false, v), walls: [0xffdf9a, 0xffe9bd] },
};
export const STYLE_NAMES = Object.keys(STYLES);
export const PLAIN = 255; // style number for walls without windows

/** All pictures as two texture stacks: [fixed colours + wall share, accent share]. */
function pictures() {
  const layers = STYLE_NAMES.length * CELLS, n = CELL * CELL;
  const main = new Uint8Array(layers * n * 4), accent = new Uint8Array(layers * n);
  const b = new Brush();
  STYLE_NAMES.forEach((name, s) => {
    for (let c = 0; c < CELLS; c++) {
      b.wall(1, 0, 0, CELL, CELL);
      STYLES[name].draw(b, c < GROUND, c < GROUND ? c : c - GROUND);
      const [f, w, a] = b.g.map((g) => g.getImageData(0, 0, CELL, CELL).data);
      const at = (s * CELLS + c) * n;
      for (let y = 0; y < CELL; y++)
        for (let x = 0; x < CELL; x++) {
          const i = (y * CELL + x) * 4, o = at + (CELL - 1 - y) * CELL + x; // first row = bottom
          main[o * 4] = f[i];
          main[o * 4 + 1] = f[i + 1];
          main[o * 4 + 2] = f[i + 2];
          main[o * 4 + 3] = w[i];
          accent[o] = a[i];
        }
    }
  });
  const stack = (data: Uint8Array<ArrayBuffer>, format: THREE.PixelFormat) => {
    const t = new THREE.DataArrayTexture(data, CELL, CELL, layers);
    t.format = format;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 4;
    t.unpackAlignment = 1;
    t.needsUpdate = true;
    return t;
  };
  const mainTex = stack(main, THREE.RGBAFormat);
  mainTex.colorSpace = THREE.SRGBColorSpace;
  return [mainTex, stack(accent, THREE.RedFormat)];
}

/** One material for all walls. Attributes: wall (colour + style), acc (accent colour + seed), top (height of a flat roof edge, 0 = none). */
export function facadeMaterial() {
  const mat = new THREE.MeshLambertMaterial();
  mat.defines = { USE_UV: '' };
  mat.onBeforeCompile = (s) => {
    const [main, accent] = pictures();
    s.uniforms.cells = { value: main };
    s.uniforms.accents = { value: accent };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec4 wall, acc; attribute float top; varying vec3 vWall, vAcc; varying vec2 vCell, vUp; flat varying vec2 vKind;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vWall = pow( wall.rgb, vec3( 2.2 ) ); vAcc = pow( acc.rgb, vec3( 2.2 ) ); vCell = uv; vUp = vec2( position.y, top );
        vKind = floor( vec2( wall.a, acc.a ) * 255.0 + 0.5 );`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vWall, vAcc; varying vec2 vCell, vUp; flat varying vec2 vKind; uniform sampler2DArray cells, accents;`)
      .replace('#include <color_fragment>', `
        diffuseColor.rgb = vWall;
        if ( vKind.x < 254.5 ) {
          vec2 id = floor( vCell ), gx = dFdx( vCell ), gy = dFdy( vCell );
          // Some buildings have a neat repeating pattern, others are a jumble.
          float even = mod( id.x + id.y * 2.0 + vKind.y, 4.0 );
          float wild = floor( fract( sin( dot( id, vec2( 12.9898, 78.233 ) ) + vKind.y ) * 43758.5453 ) * 4.0 );
          float v = mod( vKind.y, 3.0 ) < 1.0 ? even : wild;
          float layer = vKind.x * ${CELLS}.0 + ( id.y < 0.5 ? mod( v, 2.0 ) : ${GROUND}.0 + v );
          vec3 at = vec3( fract( vCell ), layer );
          vec4 pic = textureGrad( cells, at, gx, gy );
          diffuseColor.rgb = pic.rgb + vWall * pic.a + vAcc * textureGrad( accents, at, gx, gy ).r;
        }
        // Lighter towards the top, darker at the foot, and a crisp white edge along flat roofs.
        diffuseColor.rgb *= mix( 0.8, 1.08, smoothstep( 0.0, 11.0, vUp.x ) ) * mix( 0.7, 1.0, smoothstep( 0.0, 0.9, vUp.x ) );
        if ( vUp.y > 0.0 ) {
          float down = vUp.y - vUp.x;
          diffuseColor.rgb = down < 0.42 ? vec3( 1.0, 0.95, 0.85 ) : diffuseColor.rgb * mix( 0.62, 1.0, smoothstep( 0.42, 0.75, down ) );
        }`);
  };
  return mat;
}
