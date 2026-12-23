// Inside a house or a shop: a room of its own, drawn instead of the city (which waits), and freed
// again when you leave. Seen from above the front wall, so no wall is ever in the way.
import * as THREE from 'three';
import { t, getLang } from '../i18n';
import { line, joke } from '../i18n/chat';
import { roomFor, step, entry, reach, Doorways, SHOPS, type Room, type Furniture, type Doorway } from '../game/interiors';
import { CLOTHES, SLOTS, type Slot, type Garment } from '../game/wardrobe';
import type { Progress } from '../game/progress';
import type { DriveInput } from '../game/car';
import type { Walker } from '../game/walker';
import { makeHero } from '../art/peopleMeshes';
import { makeRider } from '../art/eggMeshes';
import { sound } from '../audio/sound';
import { isKey } from '../game/keys';
import { h, button, mathGate, toast, isOpen } from './ui';
import { buildDoor, buildShop } from '../art/doorMeshes';
import { bubble } from './talk';
import type { Option } from './onFoot';

interface Deps {
  scene: THREE.Scene;
  doorways: Doorways;
  progress: Progress;
  save: () => void;
  flow: (fn: () => Promise<void>) => void;
  walker: () => Walker | null;
  /** May you go in (not during a game)? */
  allowed: () => boolean;
  /** A resident sends you to a neighbour with a parcel: starts the favour outside. */
  parcel: (at: [number, number]) => void;
  pies: () => void;
  /** Clothes changed. */
  dressed: () => void;
}

/** From how far away you see the doors that open (m). */
const SEE = 72;
const lambert = (color: number) => new THREE.MeshLambertMaterial({ color });

export function indoors(d: Deps) {
  const fade = h('div', { id: 'fade' });
  const useBtn = button('', () => (useBtn.blur(), use()), 'hidden');
  useBtn.id = 'use-btn';
  const box = bubble();
  const shopEl = h('div', { id: 'shop', class: 'hidden' });
  document.body.append(fade, useBtn, shopEl);
  window.addEventListener('keydown', (e) => isKey(e, 'use') && inside && !isOpen() && !useBtn.classList.contains('hidden') && use());

  // Doors on the walls outside: only the ones around you. The three shops are always there.
  interface Shown { group: THREE.Group; mark: THREE.Sprite; dispose?: () => void }
  const shown = new Map<Doorway, Shown>();
  let sweep = 0, clock = 0;
  function put(door: Doorway, look: Shown) {
    look.group.position.set(door.wall[0], 0, door.wall[1]);
    look.group.rotation.y = Math.atan2(door.out[0] - door.wall[0], door.out[1] - door.wall[1]);
    d.scene.add(look.group);
    shown.set(door, look);
  }
  for (const door of d.doorways.shops) put(door, buildShop(door.shop!, SHOPS[door.shop!].name));
  function showDoors(x: number, z: number) {
    const near = d.doorways.near(x, z, SEE, 4);
    for (const [door, look] of shown)
      if (door.shop === undefined && !near.includes(door)) {
        look.group.removeFromParent();
        look.dispose?.();
        shown.delete(door);
      }
    for (const door of near) if (!shown.has(door)) put(door, buildDoor(door.id));
  }
  /** The floating signs: the nearest few, bobbing, smaller again when you are close. */
  function showMarks(x: number, z: number, few: number, open: boolean) {
    const houses: [number, Shown][] = [];
    for (const [door, look] of shown) {
      const far = Math.hypot(door.out[0] - x, door.out[1] - z), bob = Math.sin(clock * 2.4 + door.wall[0]);
      if (door.shop !== undefined) {
        look.group.visible = far < 420;
        look.mark.visible = far < 260;
        const s = Math.min(1.5, Math.max(0.35, far / 60));
        look.mark.scale.set(4 * s, 5 * s, 1);
        look.mark.position.set(0, 5.2 + 2.5 * s + Math.max(0, s - 0.5) * 7 + bob * 0.25, 0.4);
      } else {
        const s = Math.max(0, Math.min(1, (far - 4) / 5, (SEE - 8 - far) / 8)) * Math.max(1, far / 38);
        look.mark.visible = false;
        look.mark.scale.set(1.5 * s, 1.88 * s, 1);
        look.mark.position.set(0, 3.2 + 0.94 * s + bob * 0.14, 0.4);
        if (s > 0.02) houses.push([far, look]);
      }
    }
    if (open) for (const [, look] of houses.sort((a, b) => a[0] - b[0]).slice(0, few)) look.mark.visible = true;
  }

  let inside: null | {
    door: Doorway;
    room: Room;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    hero: ReturnType<typeof makeHero>;
    meshes: Map<Furniture, THREE.Object3D>;
    people: ReturnType<typeof makeHero>[];
    x: number;
    z: number;
    heading: number;
    near: Furniture | null;
    jump: number;
    lit: boolean;
  } = null;
  const raided = new Set<number>(); // cupboards already emptied this session
  let busyT = 0;

  function build(room: Room) {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x1d2330);
    const hemi = new THREE.HemisphereLight(0xffffff, 0x776655, 2.2);
    const sun = new THREE.DirectionalLight(0xfff2dd, 1.2);
    sun.position.set(2, 6, 4);
    scene.add(hemi, sun);
    const block = (parent: THREE.Object3D, w: number, hh: number, dd: number, color: number, x: number, y: number, z: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, hh, dd), lambert(color));
      m.position.set(x, y, z);
      m.userData.own = true; // made for this room: freed when you leave
      parent.add(m);
      return m;
    };
    const { w, d: depth } = room;
    block(scene, w, 0.2, depth, room.floor, 0, -0.1, 0);
    block(scene, w, 3, 0.2, room.wall, 0, 1.5, -depth / 2 - 0.1);
    for (const s of [-1, 1]) block(scene, 0.2, 3, depth, room.wall, (s * (w + 0.2)) / 2, 1.5, 0);
    for (const x of [-w / 4, w / 4]) block(scene, 1.3, 1.1, 0.05, 0x9fd4ff, x, 1.9, -depth / 2 + 0.02);
    const meshes = new Map<Furniture, THREE.Object3D>();
    const people: ReturnType<typeof makeHero>[] = [];
    for (const f of room.items) {
      const g = new THREE.Group();
      g.position.set(f.x, 0, f.z);
      const b = (bw: number, bh: number, bd: number, color: number, x = 0, y = bh / 2, z = 0) => block(g, bw, bh, bd, color, x, y, z);
      if (f.shape === 'person') {
        const p = makeHero(scene);
        p.update(0, f.x, 0, f.z, -Math.PI / 2, 0, false);
        meshes.set(f, p.root);
        people.push(p);
        continue;
      }
      if (f.shape === 'cat') {
        const cat = makeRider(null, 'cat');
        if (cat) g.add(cat), cat.scale.multiplyScalar(1.3);
        else b(f.w, f.h, f.d, f.color);
      } else if (f.shape === 'sofa') {
        b(f.w, f.h, f.d, f.color);
        b(f.w, 1.1, 0.25, f.color, 0, 0.55, -f.d / 2 + 0.12);
        for (const s of [-1, 1]) b(0.25, 0.8, f.d, f.color, (s * (f.w - 0.25)) / 2);
      } else if (f.shape === 'bed') {
        b(f.w, 0.35, f.d, 0x8a5a36);
        b(f.w - 0.1, 0.22, f.d - 0.1, f.color, 0, 0.45);
        b(f.w - 0.5, 0.18, 0.5, 0xffffff, 0, 0.62, -f.d / 2 + 0.4);
      } else if (f.shape === 'table' || f.shape === 'counter') {
        b(f.w, 0.12, f.d, f.color, 0, f.h);
        for (const x of [-1, 1]) for (const z of [-1, 1]) b(0.12, f.h, 0.12, f.color, x * (f.w / 2 - 0.1), f.h / 2, z * (f.d / 2 - 0.1));
        if (f.act === 'table') for (const x of [-0.3, 0.3]) b(0.3, 0.12, 0.3, 0xfff6e8, x, f.h + 0.12);
      } else if (f.shape === 'lamp') {
        b(0.08, 1.4, 0.08, 0x555555);
        b(0.55, 0.4, 0.55, f.color, 0, 1.55);
      } else if (f.shape === 'tv') {
        b(f.w, 0.5, f.d, 0x8a5a36);
        b(0.1, 0.8, f.d, f.color, 0, 0.95).name = 'screen';
      } else if (f.shape === 'rack') {
        b(f.w, 0.08, f.d, 0x8a5a36, 0, f.h);
        for (let k = 0; k < 5; k++) b(0.45, 0.9, 0.3, CLOTHES[(k * 3) % CLOTHES.length].color, 0, 0.95, -f.d / 2 + 0.3 + k * 0.45);
      } else {
        b(f.w, f.h, f.d, f.color);
        if (f.shape === 'piano') b(f.w - 0.2, 0.08, 0.25, 0xffffff, 0, 0.85, f.d / 2);
        if (f.shape === 'fridge') b(0.06, 0.6, 0.06, 0x888888, 0.25, 1.3, f.d / 2);
      }
      scene.add(g);
      meshes.set(f, g);
    }
    return { scene, meshes, people };
  }

  function dress() {
    if (!inside) return;
    inside.hero.dress(d.progress.wear, d.progress.who);
  }

  function blink(fn: () => void) {
    fade.classList.add('on');
    window.setTimeout(() => {
      fn();
      fade.classList.remove('on');
    }, 220);
  }

  function enter(door: Doorway) {
    if (inside || !d.allowed()) return;
    const room = roomFor(door.id);
    const { scene, meshes, people } = build(room);
    const hero = makeHero(scene);
    const [x, z] = entry(room);
    inside = { door, room, scene, camera: new THREE.PerspectiveCamera(45, 1, 0.5, 80), hero, meshes, people, x, z, heading: -Math.PI / 2, near: null, jump: 0, lit: true };
    dress();
    document.body.classList.add('indoors');
    if (door.shop !== undefined) toast(SHOPS[door.shop].name, 2);
    else box.show(t('welcome'), [{ label: '✕', act: box.hide }]);
  }

  /** Back outside at the same door (the walker never moved). */
  function leave() {
    if (!inside) return;
    inside.hero.dispose();
    for (const p of inside.people) p.dispose();
    inside.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || !o.userData.own) return;
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    });
    inside = null;
    box.hide();
    shopEl.classList.add('hidden');
    useBtn.classList.add('hidden');
    document.body.classList.remove('indoors', 'shopping');
  }

  const say = (text: string, more: { label: string; act: () => void }[] = []) => box.show(text, [...more, { label: '✕', act: box.hide }]);

  function use() {
    const i = inside, f = i?.near;
    if (!i || !f) return;
    switch (f.act) {
      case 'exit':
        return blink(leave);
      case 'resident': {
        const pick = Math.random();
        if (pick < 0.3 && i.door.shop === undefined)
          return say(t('askParcel'), [{ label: t('favourYes'), act: () => blink(() => (leave(), d.parcel(i.door.out))) }]);
        i.hero.emote('wave');
        return say(pick < 0.65 ? joke() : line());
      }
      case 'bed':
      case 'sofa':
        i.jump = 3;
        sound.boing();
        return say(t('jumping'));
      case 'lamp': {
        i.lit = !i.lit;
        for (const o of i.scene.children) if (o instanceof THREE.Light) o.intensity *= i.lit ? 4 : 0.25;
        return sound.boing(2);
      }
      case 'tv': {
        const screen = i.meshes.get(f)!.getObjectByName('screen') as THREE.Mesh;
        const m = screen.material as THREE.MeshLambertMaterial;
        const on = m.emissive.getHex() === 0;
        m.emissive.setHex(on ? 0x3aa0ff : 0);
        return say(on ? t(`tv${1 + Math.floor(Math.random() * 3)}` as 'tv1') : t('tvOff'));
      }
      case 'fridge':
        sound.coin();
        i.hero.emote('yes');
        return say(t(`snack${1 + Math.floor(Math.random() * 3)}` as 'snack1'));
      case 'piano':
        [523, 659, 784, 659, 880, 784].forEach((hz, k) => window.setTimeout(() => sound.boing(hz / 440), k * 180));
        i.hero.emote('dance');
        return say(t('piano'));
      case 'cat':
        sound.boing(2.6);
        i.hero.emote('yes');
        return say(t('purr'));
      case 'table':
        d.pies();
        return;
      case 'cupboard': {
        if (raided.has(i.door.id)) return say(t('cupboardEmpty'));
        raided.add(i.door.id);
        const n = 2 + (i.door.id % 4);
        d.progress.coins += n;
        d.save();
        sound.coin();
        return say(t('cupboardCoins', { n }));
      }
      case 'shop':
        return openShop();
    }
  }

  // --- The shop: tap something to try it on the figure in the room, then buy it. ---
  function openShop(slot: Slot = 'hat', trying: Garment | null = null) {
    const i = inside;
    if (!i) return;
    const p = d.progress;
    i.heading = Math.PI / 2; // turn to the mirror (that's you)
    if (shopEl.classList.contains('hidden')) (i.x = 0), (i.z = 0.6); // step into the middle of the shop
    document.body.classList.add('shopping');
    i.hero.dress(trying ? { ...p.wear, [trying.slot]: trying.id } : p.wear, p.who);
    const tabs = h('div', { class: 'row' }, ...SLOTS.map((s) => button(t(`slot_${s}`), () => openShop(s), s === slot ? 'primary' : '')));
    const list = h('div', { class: 'row list' }, ...CLOTHES.filter((c) => c.slot === slot).map((c) =>
      button(`${c[getLang()]} ${p.clothes.includes(c.id) ? (p.wear[c.slot] === c.id ? '✓' : '') : `🪙${c.price}`}`, () => openShop(slot, c), c === trying ? 'primary' : '')));
    const actions = h('div', { class: 'row' });
    if (trying) {
      const own = p.clothes.includes(trying.id);
      if (own) actions.append(button(p.wear[slot] === trying.id ? t('takeOff') : t('putOn'), () => {
        p.wear[slot] = p.wear[slot] === trying.id ? null : trying.id;
        d.save();
        d.dressed();
        openShop(slot);
      }, 'primary'));
      else {
        const buy = button(`${t('buy')} 🪙${trying.price}`, () => d.flow(async () => {
          // A sum for the dearer things, like in the garage.
          if (trying.price > 100 && p.grade && !(await mathGate(1, p.grade, t('buy')))) return;
          if (p.coins < trying.price || p.clothes.includes(trying.id)) return;
          p.coins -= trying.price;
          p.clothes.push(trying.id);
          p.wear[slot] = trying.id;
          d.save();
          d.dressed();
          sound.coin();
          openShop(slot, trying);
        }), 'primary');
        buy.disabled = p.coins < trying.price;
        actions.append(buy);
      }
    }
    actions.append(button('✕', () => {
      shopEl.classList.add('hidden');
      document.body.classList.remove('shopping');
      dress();
    }));
    shopEl.replaceChildren(h('b', {}, `${SHOPS[i.door.shop!].name} · 🪙 ${p.coins}`), tabs, list, actions);
    shopEl.classList.remove('hidden');
    box.hide();
  }

  return {
    get active() {
      return !!inside;
    },
    /** For the one button, outside: a door to go through. */
    option(w: Walker): Option | null {
      if (!d.allowed() || w.y > 3) return null;
      for (const [door] of shown) {
        const far = Math.hypot(door.out[0] - w.x, door.out[1] - w.z);
        if (far < 2) return { d: far * 0.5, label: t(door.shop !== undefined ? 'goShop' : 'goIn'), act: () => (sound.bell(), blink(() => enter(door))) };
      }
      return null;
    },
    /** Once per frame outside. */
    outside(dt: number, x: number, z: number, walking = true) {
      clock += dt;
      if ((sweep -= dt) <= 0) {
        showDoors(x, z);
        sweep = d.doorways.complete ? 0.4 : 0; // still looking: go on in the next frame
      }
      showMarks(x, z, walking ? 7 : 4, d.allowed());
    },
    /** Where the nearest front door (or shop) is, for the arrow. */
    find(x: number, z: number, shop: boolean): [number, number] | null {
      let list = shop ? d.doorways.shops : [];
      for (let r = 80; !shop && !list.length && r < 1700; r *= 2) list = d.doorways.near(x, z, r).filter((o) => o.shop === undefined);
      const far = (o: Doorway) => Math.hypot(o.out[0] - x, o.out[1] - z);
      return [...list].sort((a, b) => far(a) - far(b))[0]?.out ?? null;
    },
    /** One frame indoors; returns what to draw. */
    frame(dt: number, input: DriveInput, aspect: number) {
      const i = inside!;
      busyT += dt;
      const dx = input.steer, dz = -input.throttle, len = Math.hypot(dx, dz);
      let speed = 0;
      if (len && !isOpen()) {
        const [x, z] = step(i.room, i.x, i.z, (dx / len) * 3 * dt, (dz / len) * 3 * dt);
        speed = Math.hypot(x - i.x, z - i.z) / Math.max(dt, 1e-3);
        (i.x = x), (i.z = z), (i.heading = Math.atan2(dz, dx));
        shopEl.classList.add('hidden');
        document.body.classList.remove('shopping');
      }
      // Jumping on the bed or sofa.
      let y = 0;
      if (i.jump > 0 && i.near) {
        i.jump = Math.max(0, i.jump - dt * 1.4);
        y = Math.abs(Math.sin(i.jump * Math.PI)) * 0.9 + i.near.h;
        if (speed) i.jump = 0;
      }
      const on = y && i.near ? i.near : null;
      i.hero.update(dt, on ? on.x : i.x, y, on ? on.z : i.z, on ? Math.PI / 2 : i.heading, speed, false);
      if (!on) {
        i.near = null;
        let best = 0.8;
        for (const f of i.room.items) {
          const far = reach(f, i.x, i.z);
          if (f.act && far < best) (best = far), (i.near = f);
        }
      }
      const label = i.near && !isOpen() ? t(`use_${i.near.act!}`) : '';
      useBtn.classList.toggle('hidden', !label);
      if (label && useBtn.textContent !== label) useBtn.textContent = label;
      // Far enough back that the whole room fits, also on a narrow phone.
      const dist = Math.max(10, (i.room.w * 0.62) / (Math.tan((45 * Math.PI) / 360) * aspect));
      i.camera.aspect = aspect;
      i.camera.updateProjectionMatrix();
      i.camera.position.set(0, dist * 0.78, dist * 0.66);
      i.camera.lookAt(0, 0.3, 0.3);
      return { scene: i.scene, camera: i.camera };
    },
    enter,
    leave,
    use,
    get state() {
      return inside;
    },
    doors: (x: number, z: number, radius: number) => [...shown.keys()].filter((o) => o.shop === undefined && Math.hypot(o.out[0] - x, o.out[1] - z) < radius).map((o) => o.out),
    shopAt: (i: number) => d.doorways.shops.find((o) => o.shop === i)?.out ?? null,
  };
}
