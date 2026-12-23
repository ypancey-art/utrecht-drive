// Playing in a home: the big buttons, the row of pictures that fills up, and what moves in the room.
// The rules are in game/homeGames.ts.
import * as THREE from 'three';
import { getLang, t } from '../i18n';
import { HOMES } from '../game/homes';
import { Arcade, Band, Cake, Cups, Dance, Fish, Ghost, makeGame, Mouse, Paint, PAINTS, Pancakes, SURPRISES, Treasure, type Game } from '../game/homeGames';
import { step, type Furniture, type Room } from '../game/interiors';
import type { Grade } from '../game/progress';
import type { Emote } from '../game/people';
import { bloom, emoji, Kit } from '../art/homeMeshes';
import { makeRider } from '../art/eggMeshes';
import { sound } from '../audio/sound';
import { h, button } from './ui';

type Figure = { emote: (name: Emote['name'], seconds?: number) => void };
export interface Stage {
  scene: THREE.Scene;
  room: Room;
  meshes: Map<Furniture, THREE.Object3D>;
  hero: Figure;
  resident: Figure | null;
}
/** What the room does with you: size, height, turning. */
export interface Magic { size: number; up: number; spin: number }

const BOX = new THREE.BoxGeometry(0.13, 0.13, 0.05);
const NOTES = [262, 294, 330, 349, 392, 440, 494, 523], BELLS = [523, 587, 659, 784, 880];
const COLORS = [0xff4f6d, 0xffb300, 0xffe14a, 0x22b573, 0x2f8fff, 0x9a5ae0];
const MOVES: Emote['name'][] = ['yes', 'dance', 'wave', 'duck'];
const CLUES = ['🛢️', '🛞', '🌍', '🦜', '🧰'];
const DARK = 0.2;

export function homePlay() {
  const dots = h('div', { class: 'home-dots' });
  const text = h('div', { class: 'home-text' });
  const bar = h('div', { class: 'home-bar' }, h('i'), h('b'));
  const canvas = h('canvas', { width: '480', height: '330' }) as HTMLCanvasElement;
  const row = h('div', { class: 'home-row' });
  const shut = button('✕', () => close(), 'home-shut');
  const panel = h('div', { id: 'home-panel', class: 'hidden' }, dots, text, canvas, bar, row);
  const top = h('div', { id: 'home-top', class: 'hidden' });
  document.body.append(panel, top, shut);
  shut.classList.add('hidden');
  const buttons: HTMLButtonElement[] = [];

  let stage: Stage | null = null, game: Game | null = null, home = 0, star: Furniture | null = null, clock = 0, jump = 0, dir = 0, shown = '', onDone = () => {}, told = false;
  const magic: Magic = { size: 1, up: 0, spin: 0 };
  let bits: { m: THREE.Mesh; vx: number; vy: number; vz: number; t: number }[] = [];
  /** Things that move for a while: called every frame until they say false. */
  let moving: ((dt: number) => boolean)[] = [];
  let extras: Record<string, THREE.Object3D> = {};
  let mark: THREE.Sprite | null = null;

  const named = <T extends THREE.Object3D = THREE.Object3D>(name: string) => stage?.scene.getObjectByName(name) as T | undefined;
  const all = (name: string) => {
    const out: THREE.Mesh[] = [];
    stage?.scene.traverse((o) => o.name === name && out.push(o as THREE.Mesh));
    return out;
  };
  const spot = (n: number) => stage!.room.items.find((f) => f.act === 'spot' && f.n === n)!;
  const meshAt = (n: number) => stage!.meshes.get(spot(n))!;
  /** For `seconds`: fn gets 0..1. */
  const over = (seconds: number, fn: (k: number) => void) => {
    let k = 0;
    moving.push((dt) => (fn((k = Math.min(1, k + dt / seconds))), k < 1));
  };
  const bump = (o: THREE.Object3D | undefined, by = 0.25) => o && over(0.35, (k) => o.scale.setScalar(1 + Math.sin(k * Math.PI) * by));
  function burst(x: number, y: number, z: number, n = 14, color?: number) {
    for (let i = 0; i < n && bits.length < 90; i++) {
      const m = new THREE.Mesh(BOX, new THREE.MeshBasicMaterial({ color: color ?? COLORS[i % 6] }));
      const a = Math.random() * 7, v = 1 + Math.random() * 2;
      m.position.set(x, y, z);
      stage!.scene.add(m);
      bits.push({ m, vx: Math.cos(a) * v, vy: 2.5 + Math.random() * 3, vz: Math.sin(a) * v, t: 1.4 });
    }
  }
  function float(icon: string, x: number, y: number, z: number, size = 0.8) {
    const s = emoji(icon, size);
    s.position.set(x, y, z);
    stage!.scene.add(s);
    over(1.3, (k) => (s.position.y = y + k * 1.1, s.scale.setScalar(size * Math.min(1, k * 6, (1 - k) * 5)), k === 1 && s.removeFromParent()));
  }
  function dark(on: boolean) {
    stage!.scene.traverse((o) => {
      if (!(o instanceof THREE.Light) || o instanceof THREE.PointLight) return;
      o.userData.full ??= o.intensity;
      o.intensity = o.userData.full * (on ? DARK : 1);
    });
  }
  const makeOwn = () => new Kit(stage!.scene);

  /** Comes in: the walking games begin at once, the others wait at the star. */
  function enter(s: Stage, n: number, grade: Grade | null, done: () => void) {
    leave();
    (stage = s), (home = n), (onDone = done);
    star = s.room.items.find((f) => f.act === 'star') ?? null;
    if (star) {
      mark = emoji(HOMES[n].icon, 0.95);
      s.scene.add(mark);
    } else begin(grade);
  }

  function begin(grade: Grade | null, f: Furniture | null = null) {
    if (!stage) return;
    if (f) star = f;
    moving.forEach((m) => m(99)); // finish what was still moving
    moving = [];
    for (const e of Object.values(extras)) e.removeFromParent(), new Kit(e).at.traverse(drop);
    extras = {};
    told = false;
    const room = stage.room;
    game = makeGame(HOMES[home].game, { place: f?.n, grade, lang: getLang(), step: (x, z, dx, dz) => step(room, x, z, dx, dz) });
    game.on = happened;
    setUp();
    shown = '';
    refresh();
    if (star && game.icons.length) document.body.classList.add('playing');
  }
  const drop = (o: THREE.Object3D) => {
    if (o instanceof THREE.Mesh && o.userData.own) o.geometry.dispose(), (o.material as THREE.Material).dispose();
  };

  /** How the room looks when a game begins (also the second time). */
  function setUp() {
    const g = game!;
    switch (HOMES[home].game) {
      case 'paint':
        if (pen) (pen.fillStyle = '#fff'), pen.fillRect(0, 0, canvas.width, canvas.height);
        break;
      case 'pancakes': case 'cake': {
        for (const name of ['stack', 'tower', 'next']) named(name)?.children.slice().forEach((c) => (drop(c), c.removeFromParent()));
        const next = named('next');
        if (next) new Kit(next).can(0.55, 0.55, 0.28, COLORS[0], 0, 0), (next.visible = true);
        break;
      }
      case 'candles': {
        for (let i = 0; i < 6; i++) named(`flame${i}`)!.visible = true;
        named('sweet')!.visible = true;
        named('present')!.visible = false;
        break;
      }
      case 'cats':
        for (const i of g.want) {
          const cat = makeRider(null, 'cat')!, f = spot(i);
          cat.scale.multiplyScalar(1.15);
          // Almost hidden: ears and a tail stick out.
          cat.position.set(f.x + (i % 2 ? 0.2 : -0.15) * f.w, Math.max(0, f.h - (f.shape === 'plant' ? 0.75 : 0.42)) - (f.h < 0.75 ? 0.3 : 0), f.z - (f.shape === 'sofa' ? 0.75 : f.shape === 'plant' ? 0.4 : 0.1));
          stage!.scene.add((extras[`cat${i}`] = cat));
        }
        break;
      case 'ghost': {
        dark(true);
        for (let i = 0; i < 5; i++) glow(i, false);
        const k = makeOwn().group('spook');
        k.ball(0.38, 0xf4f6ff, 0, 1.15, 0, true), k.can(0.38, 0.46, 0.75, 0xf4f6ff, 0, 0.75, 0, true);
        for (const x of [-0.13, 0.13]) k.ball(0.07, 0x1d1f22, x, 1.2, 0.34, true);
        k.ball(0.08, 0xff6fae, 0, 1.02, 0.36, true);
        extras.spook = k.at;
        haunt((g as Ghost).at);
        break;
      }
      case 'plants':
        for (let i = 0; i < 5; i++) {
          const plant = meshAt(i).getObjectByName('grow')!;
          plant.scale.setScalar(1);
          plant.children.slice(3).forEach((c) => (drop(c), c.removeFromParent()));
        }
        break;
      case 'treasure': {
        const lid = named('lid')!;
        lid.rotation.x = 0;
        break;
      }
      case 'mouse': {
        const k = makeOwn().group('mouse');
        k.ball(0.26, 0x9aa1b8, 0, 0.24).scale.set(1.4, 0.9, 0.9);
        for (const z of [-0.16, 0.16]) k.ball(0.14, 0xffb0cf, 0.15, 0.48, z).scale.x = 0.4;
        k.ball(0.06, 0xff4f6d, 0.38, 0.26), k.box(0.5, 0.05, 0.05, 0xffb0cf, -0.55, 0.2);
        for (const z of [-0.09, 0.09]) k.ball(0.04, 0x1d1f22, 0.3, 0.34, z);
        extras.mouse = k.at;
        break;
      }
      case 'fish':
        for (let i = 0; i < 5; i++) named(`fish${i}`)!.scale.setScalar(1);
        break;
    }
  }
  const glow = (i: number, on: boolean) => {
    const m = (meshAt(i).getObjectByName('bulb') as THREE.Mesh).material as THREE.MeshLambertMaterial;
    m.emissive.setHex(on ? spot(i).color : 0x111122);
  };
  const haunt = (i: number) => {
    const f = spot(i);
    extras.spook.position.set(f.x - Math.sign(f.x || 1) * 0.85, 0, f.z + (f.z < 0 ? 0.35 : -0.5));
  };

  /** Something happened in the game: show it. */
  function happened(what: string, n: number) {
    const s = stage!, sx = star?.x ?? 0, sz = star?.z ?? 0;
    switch (what) {
      case 'flip': case 'oops': {
        if (game instanceof Dance) return sound.wrong();
        const cake = named('cake')!, y = 1.11, x = -0.35;
        sound.boing(what === 'flip' ? 2 : 1.2);
        over(0.85, (k) => {
          cake.position.set(x + (what === 'flip' ? 0.87 * k * k : 0), y + Math.sin(k * Math.PI) * 1.5, 0.05);
          cake.rotation.x = k * Math.PI * 4;
          if (k === 1) cake.position.set(x, y, 0.05);
        });
        if (what === 'oops') float('🙈', sx, 2.2, sz), s.resident?.emote('laugh');
        break;
      }
      case 'stack':
        new Kit(named('stack')!).can(0.35, 0.33, 0.07, n % 2 ? 0xffc86a : 0xf0a848, (n % 2) * 0.04, 0.05 + n * 0.08);
        sound.correct();
        burst(sx + 0.5, 1.3, sz, 6, 0xffe14a);
        break;
      case 'note': {
        const kind = (game as Band).instrument;
        kind === 1 ? sound.drum(n) : sound.note(NOTES[n] * (kind === 2 ? 0.5 : 1), kind === 2);
        bump(kind === 2 ? named('axe') : s.meshes.get(star!), 0.06);
        float(kind === 1 ? '🥁' : '🎵', sx - 0.8 + n * 0.22, 1.7, sz + 0.3, 0.45);
        if (game!.score % 4 === 0) s.resident?.emote('dance', 1.6);
        break;
      }
      case 'surprise': surprise(SURPRISES[n]); break;
      case 'catch': sound.coin(); break;
      case 'show':
        s.resident?.emote(MOVES[n], 0.7);
        sound.note(NOTES[n * 2], false);
        float(game!.icons[n], sx, 2, sz + 1.2);
        break;
      case 'move':
        s.hero.emote(MOVES[n], 0.8);
        sound.note(NOTES[n * 2], false);
        break;
      case 'you': float('👉', sx, 2, sz + 1.6); break;
      case 'round': sound.correct(), burst(sx, 1.5, sz + 1.5, 20); break;
      case 'stamp': stamp(); break;
      case 'hang': hang(); break;
      case 'empty': sound.boing(0.8), float(['🧦', '🍌', '🥕'][n], (n - 1) * 0.75 + sx, 1.8, sz), s.resident?.emote('laugh'); break;
      case 'found': sound.correct(), burst((n - 1) * 0.75 + sx, 1.3, sz, 16); break;
      case 'pick': sound.pop(); break;
      case 'cat': {
        const cat = extras[`cat${n}`], f = spot(n), x = f.x, z = f.z + f.d / 2 + 0.55, y0 = cat.position.y, x0 = cat.position.x, z0 = cat.position.z;
        sound.boing(2.4 + n * 0.15);
        over(0.6, (k) => cat.position.set(x0 + (x - x0) * k, y0 * (1 - k) + Math.sin(k * Math.PI) * 1.1, z0 + (z - z0) * k));
        float('😻', x, 1.4, z);
        break;
      }
      case 'light':
        glow(n, true);
        sound.boing(2);
        s.scene.traverse((o) => { if (o instanceof THREE.Light) o.intensity = o.userData.full * (DARK + (1 - DARK) * (game!.score / 5)); });
        break;
      case 'flee': {
        const g = extras.spook;
        sound.giggle();
        float('👻', g.position.x, 1.5, g.position.z);
        g.visible = false;
        window.setTimeout(() => stage && extras.spook === g && ((g.visible = true), haunt(n)), 500);
        break;
      }
      case 'grow': {
        const plant = meshAt(n).getObjectByName('grow')!, big = n === (game as Game & { special: number }).special;
        for (let i = 0; i < 7; i++) float('💧', spot(n).x + (i % 3) * 0.2 - 0.2, 1.4, spot(n).z + 0.2, 0.25);
        bloom(new Kit(plant), n, COLORS[(n * 2) % 6], 0.8);
        sound.boing(big ? 0.7 : 1.7);
        over(big ? 2.2 : 0.7, (k) => plant.scale.setScalar(0.2 + (big ? 2.1 : 0.8) * k + Math.sin(k * 9) * 0.08 * (1 - k)));
        if (big) s.hero.emote('yes'), s.resident?.emote('dance'), float('😮', spot(n).x, 2.4, spot(n).z);
        break;
      }
      case 'bell': {
        const b = meshAt(n).getObjectByName('ding')!;
        jump = 0.6;
        sound.note(BELLS[n], false);
        sound.bell();
        over(1.6, (k) => (b.rotation.z = Math.sin(k * 22) * 0.6 * (1 - k)));
        window.setTimeout(() => stage && burst(spot(n).x, 2.2, spot(n).z, 8, spot(n).color), 180);
        break;
      }
      case 'again':
        if (HOMES[home].game === 'bells') jump = 0.6, sound.note(BELLS[n], false);
        break;
      case 'clue': sound.correct(), burst(spot(n).x, 1.4, spot(n).z, 10, 0xffd23b), bump(meshAt(n), 0.15); break;
      case 'cold': sound.boing(0.7), float('❌', spot(n).x, 1.8, spot(n).z), bump(meshAt(n), 0.08); break;
      case 'lock': sound.pop(), document.body.classList.add('playing'); break;
      case 'wrong': sound.wrong(); break;
      case 'open': {
        const lid = named('lid')!;
        document.body.classList.remove('playing');
        over(0.8, (k) => (lid.rotation.x = -k * 1.9));
        for (let i = 0; i < 4; i++) window.setTimeout(() => stage && burst(spot(4).x, 0.9, spot(4).z, 14, 0xffc400), i * 250);
        break;
      }
      case 'eat': {
        const f = named(`fish${n}`)!;
        sound.boing(1.5 + n * 0.2);
        f.scale.setScalar(Math.min(1.6, f.scale.x + 0.18));
        float('😋', sx + f.position.x, 1.9, sz + 0.5, 0.5);
        break;
      }
      case 'burp': sound.boing(0.6), float('🫧', sx + named(`fish${n}`)!.position.x, 1.8, sz + 0.5, 0.6); break;
      case 'caught': sound.boing(2.8), burst(extras.mouse.position.x, 0.6, extras.mouse.position.z, 12), s.hero.emote('yes', 1), float('🧀', extras.mouse.position.x, 1, extras.mouse.position.z); break;
      case 'blow': sound.puff(), float('💨', sx + 0.7, 1.3, sz + 0.6, 0.5); break;
      case 'out':
        named(`flame${n}`)!.visible = false;
        sound.pop();
        if (game!.score === 6) window.setTimeout(() => stage && (named('sweet')!.visible = false, named('present')!.visible = true, burst(sx, 1.4, sz, 20)), 500);
        break;
      case 'tear': sound.puff(), burst(sx, 1.2, sz, 12, 0x2f8fff), bump(named('present'), 0.2); break;
      case 'gift': {
        named('present')!.visible = false;
        const duck = makeRider(null, 'duck')!;
        duck.scale.multiplyScalar(1.6);
        s.scene.add((extras.duck = duck));
        moving.push((dt) => (duck.position.set(sx, 0.9 + Math.abs(Math.sin(clock * 5)) * 0.4, sz), (duck.rotation.y += dt * 2), extras.duck === duck));
        burst(sx, 1.4, sz, 30);
        break;
      }
      case 'flop': sound.splat(), float('🫠', sx + (game as Cake).x * 0.6, 1.3, sz + 0.5); break;
      case 'drop': {
        const g = game as Cake, tower = new Kit(named('tower')!), r = 0.55 - n * 0.055;
        tower.can(r, r, 0.26, COLORS[n % 6], g.layers[n] * 0.35, 0.14 + n * 0.3);
        tower.can(r + 0.03, r + 0.01, 0.06, 0xffffff, g.layers[n] * 0.35, 0.29 + n * 0.3);
        sound.boing(1 + n * 0.2);
        const next = named('next')!;
        next.children.slice().forEach((c) => (drop(c), c.removeFromParent()));
        if (g.done) tower.ball(0.14, 0xff3a4a, g.layers[n] * 0.35, 0.42 + n * 0.3);
        else new Kit(next).can(r - 0.05, r - 0.05, 0.26, COLORS[(n + 1) % 6], 0, 0);
      }
    }
  }

  function surprise(what: (typeof SURPRISES)[number]) {
    const s = stage!, engine = named('engine')!;
    over(0.8, (k) => (engine.rotation.z = Math.sin(k * 40) * 0.04 * (1 - k)));
    sound.gadget();
    float('💨', -1.1, 3, -2.6);
    if (what === 'ducks') for (let i = 0; i < 9; i++) {
      const d = makeRider(null, 'duck')!, x = (Math.random() - 0.5) * 7, z = Math.random() * 4 - 1.5, wait = i * 0.12;
      s.scene.add(d);
      over(3, (k) => (d.position.set(x, Math.max(0, 7 + wait * 6 - k * 16) + Math.abs(Math.sin(k * 14)) * 0.25, z), (d.rotation.y = k * 8), k === 1 && d.removeFromParent()));
    } else if (what === 'bounce') for (const o of s.meshes.values()) over(2.2, (k) => (o.position.y = Math.abs(Math.sin(k * 14 + o.position.x)) * 0.7 * (1 - k)));
    else if (what === 'colours') over(3, (k) => ((s.scene.background as THREE.Color).setHSL((k * 3) % 1, 0.8, 0.6), k === 1 && (s.scene.background as THREE.Color).set(0x3f8fe0)));
    else if (what === 'tiny' || what === 'giant') over(3.4, (k) => (magic.size = 1 + ((what === 'tiny' ? 0.35 : 1.7) - 1) * Math.min(1, k * 8, (1 - k) * 8)));
    else if (what === 'spin') over(1.8, (k) => (magic.spin = k === 1 ? 0 : k * Math.PI * 8));
    else if (what === 'float') over(3, (k) => (magic.up = Math.sin(k * Math.PI) * 1.6));
    else for (let i = 0; i < 4; i++) window.setTimeout(() => stage === s && burst((i - 1.5) * 1.6, 2.4, 0, 22), i * 200);
    s.resident?.emote('laugh');
  }

  // --- The painting: with a finger, the mouse, or the star button. ---
  const pen = canvas.getContext('2d');
  let last: [number, number] | null = null;
  const where = (e: PointerEvent): [number, number] => {
    const r = canvas.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * canvas.width, ((e.clientY - r.top) / r.height) * canvas.height];
  };
  canvas.addEventListener('pointerdown', (e) => {
    if (!(game instanceof Paint) || game.done) return;
    canvas.setPointerCapture?.(e.pointerId);
    last = where(e);
    brush(last, last);
    e.preventDefault();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!last || !(game instanceof Paint)) return;
    const to = where(e);
    brush(last, to);
    last = to;
  });
  for (const up of ['pointerup', 'pointercancel']) canvas.addEventListener(up, () => (last = null));
  function brush(a: [number, number], b: [number, number]) {
    if (!pen || !(game instanceof Paint)) return;
    pen.strokeStyle = PAINTS[game.colour];
    pen.lineWidth = 26;
    pen.lineCap = 'round';
    pen.beginPath();
    pen.moveTo(...a);
    pen.lineTo(b[0] + 0.1, b[1]);
    pen.stroke();
    game.mark();
  }
  function stamp() {
    if (!pen || !(game instanceof Paint)) return;
    const x = 50 + Math.random() * 380, y = 50 + Math.random() * 230;
    pen.fillStyle = PAINTS[game.colour];
    pen.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? 18 : 42, a = (i * Math.PI) / 5 - Math.PI / 2;
      pen.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
    }
    pen.fill();
    sound.pop();
  }
  /** Onto the easel and big on the wall, as a copy that goes with the room. */
  function hang() {
    const copy = document.createElement('canvas');
    copy.width = canvas.width;
    copy.height = canvas.height;
    copy.getContext('2d')?.drawImage(canvas, 0, 0);
    const old = extras.painting as THREE.Mesh | undefined;
    ((old?.material as THREE.MeshBasicMaterial | undefined)?.map)?.dispose();
    if (old) drop(old), old.removeFromParent();
    const k = makeOwn(), frame = k.box(2.5, 1.75, 0.1, 0xffc400, 0, 2.15, 0), art = k.box(2.3, 1.55, 0.12, 0xffffff, 0, 2.15, 0, true);
    const map = new THREE.CanvasTexture(copy);
    map.colorSpace = THREE.SRGBColorSpace;
    (art.material as THREE.MeshBasicMaterial).map = map;
    // Flies from the easel to the wall.
    over(1.1, (e) => [frame, art].forEach((m) => (m.position.set(0, 1.4 + e * 0.75, -1.9 - e * (stage!.room.d / 2 - 1.98)), m.scale.setScalar(0.5 + e * 0.5))));
    extras.frame = frame;
    extras.painting = art;
  }

  function drawArcade(g: Arcade) {
    if (!pen) return;
    pen.fillStyle = '#1b1f4a';
    pen.fillRect(0, 0, 480, 330);
    pen.fillStyle = '#2c3380';
    for (let i = 0; i < 12; i++) pen.fillRect((i * 97) % 480, (i * 61) % 280, 6, 6);
    pen.fillStyle = '#35c46a';
    pen.fillRect(0, 305, 480, 25);
    pen.font = '44px system-ui, sans-serif';
    pen.textAlign = 'center';
    pen.textBaseline = 'middle';
    for (const f of g.falling) pen.fillText(['🍎', '🍌', '🍓', '🍩'][f.kind], f.x * 480, f.y * 330);
    pen.font = '58px system-ui, sans-serif';
    pen.fillText('🧺', g.x * 480, 285);
  }

  function press(i: number) {
    if (!game || i < 0 || i >= game.icons.length) return;
    game.press(i);
    buttons[i]?.classList.add('hit');
    const b = buttons[i];
    window.setTimeout(() => b?.classList.remove('hit'), 120);
  }
  const playing = () => !!game && game.icons.length > 0;

  // Before the game's own keys: digits for the buttons, E or space when there is one, Escape stops.
  window.addEventListener('keydown', (e) => {
    if (!playing() || e.ctrlKey || e.metaKey || e.altKey) return;
    const digit = /^(?:Digit|Numpad)([1-9])$/.exec(e.code);
    if (e.key === 'Escape') close();
    else if (digit) e.repeat || press(+digit[1] - 1);
    else if (e.code === 'Space' || e.code === 'KeyE') !e.repeat && game!.icons.length === 1 && press(0);
    else return;
    e.preventDefault();
    e.stopImmediatePropagation();
  }, true);

  /** The panel follows the game; only touched when something changed. */
  function refresh() {
    const g = game;
    const has = playing(), key = g ? `${g.icons.join()}|${g.text}|${g.score}|${g.lit}|${g instanceof Paint ? g.colour : ''}|${has}` : '';
    if (g && g.gauge !== null) {
      const [now, green] = bar.children as unknown as [HTMLElement, HTMLElement];
      if (g instanceof Pancakes) (green.style.left = `${g.green[0] * 100}%`), (green.style.width = `${(g.green[1] - g.green[0]) * 100}%`);
      else green.style.width = '0';
      now.style.width = `${g.gauge * 100}%`;
    }
    if (key === shown) return;
    const icons = g?.icons.join() ?? '', same = shown.split('|')[0] === icons && buttons.length > 0;
    shown = key;
    panel.classList.toggle('hidden', !has);
    shut.classList.toggle('hidden', !has);
    top.classList.toggle('hidden', !g || has);
    if (!g) return;
    const icon = g instanceof Treasure ? '🪙' : HOMES[home].icon;
    const count = `${icon}`.repeat(g.score) + '○'.repeat(g.goal - g.score);
    dots.textContent = g.goal > 1 && !(g instanceof Treasure) ? count : '';
    top.textContent = g instanceof Treasure && !g.done ? `🔎 ${CLUES[g.clue]}` : count;
    text.textContent = g.text;
    text.classList.toggle('hidden', !g.text);
    bar.classList.toggle('hidden', g.gauge === null);
    canvas.classList.toggle('hidden', !(g instanceof Arcade || g instanceof Paint));
    if (!same) {
      buttons.length = 0;
      g.icons.forEach((label, i) => {
        const b = button(label, () => {}, /\d/.test(label) && label.length > 3 ? 'words' : '');
        // At once on touching it, not only on letting go; held down for left and right.
        b.addEventListener('pointerdown', () => (game?.steers && (dir = i ? 1 : -1), press(i)));
        for (const up of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(up, () => (dir = 0));
        b.addEventListener('click', (e) => (b.blur?.(), !(e as MouseEvent).detail && press(i))); // (from the keyboard)
        buttons.push(b);
      });
      row.replaceChildren(...buttons);
    }
    buttons.forEach((b, i) => (b.classList.toggle('lit', i === g.lit), b.classList.toggle('chosen', g instanceof Paint && i === g.colour)));
  }

  function finish() {
    if (told) return;
    told = true;
    onDone();
    stage?.hero.emote('dance', 3);
    stage?.resident?.emote('yes', 3);
    // On a stage you may go on playing; the others make room after the cheering.
    const g = game;
    if (!(g instanceof Band) && !['machine'].includes(HOMES[home].game)) window.setTimeout(() => game === g && close(), 1500);
  }

  /** Stop playing (you stay in the room). */
  function close() {
    game = star ? null : game;
    if (game && !game.done && game instanceof Treasure) game = null, begin(null); // (away from the lock: start again)
    if (game?.done) game = null;
    document.body.classList.remove('playing');
    dir = 0;
    refresh();
  }

  function leave() {
    for (const b of bits) b.m.removeFromParent(), (b.m.material as THREE.Material).dispose();
    bits = [];
    moving = [];
    extras = {};
    mark = null;
    game = null;
    stage = null;
    star = null;
    dir = 0;
    jump = 0;
    Object.assign(magic, { size: 1, up: 0, spin: 0 });
    document.body.classList.remove('playing');
    refresh();
  }

  return {
    enter,
    begin,
    press,
    close,
    leave,
    /** Buttons on the screen: you stand still and the camera looks at the star. */
    get playing() {
      return playing();
    },
    get game() {
      return game;
    },
    get star() {
      return star;
    },
    magic,
    /** What this place does now: a picture for the button, or null for nothing. */
    label(f: Furniture): string | null {
      if (f.act === 'star') return `${HOMES[home].game === 'band' ? ['🎹', '🥁', '🎸'][f.n!] : HOMES[home].icon} ${t('use_star')}`;
      const g = game;
      if (!g || g.done || !(g instanceof Treasure || g.want.includes(f.n!) || HOMES[home].game === 'bells')) return null;
      return { cats: `👀 ${t('use_spot')}`, ghost: `💡 ${t('use_spot')}`, plants: `💧 ${t('use_spot')}`, bells: `🦘 ${t('use_spot')}`, treasure: `🔎 ${t('use_spot')}` }[HOMES[home].game as 'cats'] ?? null;
    },
    touch: (f: Furniture) => game?.touch(f.n!),
    /** Once per frame in a home; you are at (x, z). Returns how high you are jumping. */
    frame(dt: number, x: number, z: number, steer: number): number {
      if (!stage) return 0;
      clock += dt;
      const g = game;
      if (g instanceof Arcade) g.dir = dir || steer;
      g?.update(dt);
      if (mark && star) {
        mark.visible = !playing();
        mark.position.set(star.x, star.h + 1 + Math.sin(clock * 3) * 0.12, star.z + 0.2);
      }
      moving = moving.filter((m) => m(dt));
      for (const b of [...bits]) {
        b.vy -= dt * 9;
        b.m.position.x += b.vx * dt, (b.m.position.y = Math.max(0.05, b.m.position.y + b.vy * dt)), (b.m.position.z += b.vz * dt);
        b.m.rotation.x += dt * 8, (b.m.rotation.y += dt * 5);
        if ((b.t -= dt) < 0) b.m.removeFromParent(), (b.m.material as THREE.Material).dispose(), bits.splice(bits.indexOf(b), 1);
      }
      // What always moves in some rooms.
      const id = HOMES[home].id;
      if (id === 'disco') {
        const ball = named('mirrorball');
        if (ball) ball.rotation.y += dt * 1.5;
        const beat = Math.floor(clock * 2.2);
        all('tile').forEach((m, i) => (m.material as THREE.MeshBasicMaterial).color.setHex(COLORS[(i * 5 + beat) % 6]));
      } else if (id === 'inventor') all('gear').forEach((m, i) => (m.rotation.z += dt * (i % 2 ? -1.6 : 1)));
      else if (id === 'aquarium') for (let i = 0; i < 5; i++) {
        const f = named(`fish${i}`)!, open = g instanceof Fish && g.hungry === i;
        f.position.x = -2.3 + i * 1.15 + Math.sin(clock * 0.9 + i * 2) * 0.22;
        f.position.y = 1.3 + (i % 2) * 0.3 + Math.sin(clock * 2 + i) * 0.08 + (open ? 0.12 : 0);
        f.getObjectByName('mouth')!.scale.setScalar(open ? 1.5 + Math.sin(clock * 12) * 0.5 : 0.4);
      }
      if (g instanceof Arcade) drawArcade(g);
      if (g instanceof Cups) {
        for (let i = 0; i < 3; i++) {
          const cup = named(`cup${i}`)!, at = g.order.indexOf(i);
          let px = at - 1, pz = 0;
          if (g.swap?.includes(at)) {
            const to = g.swap[0] === at ? g.swap[1] : g.swap[0], e = g.k * g.k * (3 - 2 * g.k);
            (px += (to - at) * e), (pz = Math.sin(e * Math.PI) * 0.32 * (at < to ? 1 : -1));
          }
          const y = 0.9 + 0.25 + (g.open.has(i) ? 0.62 : 0);
          cup.position.set(px * 0.75, cup.position.y + (y - cup.position.y) * Math.min(1, dt * 9), pz);
          if (i === g.ball) named('pea')!.position.set(px * 0.75, 1.05, pz), (named('pea')!.visible = g.open.has(i));
        }
      }
      if (g instanceof Cake) {
        const next = named('next')!;
        next.position.set(g.x * 0.35, 1.45 + g.score * 0.3, 0);
      }
      if (g instanceof Mouse && extras.mouse) {
        g.chase(dt, x, z);
        const m = extras.mouse;
        m.position.set(g.x, g.running ? Math.abs(Math.sin(clock * 18)) * 0.08 : 0, g.z);
        m.rotation.y = -g.heading;
        if (g.done) m.visible = true;
      }
      if (extras.spook) extras.spook.position.y = Math.sin(clock * 2.5) * 0.15 + (g?.done ? 0.3 : 0), (extras.spook.rotation.y = g?.done ? clock * 4 : Math.sin(clock) * 0.3);
      if (extras.painting && g === null) extras.painting.visible = true;
      if (g?.done) finish();
      refresh();
      jump = Math.max(0, jump - dt);
      return jump > 0 ? Math.sin((1 - jump / 0.6) * Math.PI) * 1.1 : 0;
    },
  };
}
