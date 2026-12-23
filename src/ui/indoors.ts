// Inside a house or a shop: a room of its own, drawn instead of the city (which waits), and freed
// again when you leave. Seen from above the front wall, so no wall is ever in the way.
import * as THREE from 'three';
import { t, getLang } from '../i18n';
import { line, joke } from '../i18n/chat';
import { HOMES, HOME_COINS, ALL_HOMES_COINS } from '../game/homes';
import { homePlay } from './homePlay';
import { buildFurniture, buildShell, free } from '../art/homeMeshes';
import { homeOf, roomFor, step, entry, reach, Doorways, SHOPS, type Room, type Furniture, type Doorway } from '../game/interiors';
import { CLOTHES, SLOTS, type Slot, type Garment } from '../game/wardrobe';
import type { Progress } from '../game/progress';
import type { DriveInput } from '../game/car';
import type { Walker } from '../game/walker';
import { makeHero } from '../art/peopleMeshes';
import { sound } from '../audio/sound';
import { isKey } from '../game/keys';
import { h, button, mathGate, toast, isOpen, confetti } from './ui';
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

export function indoors(d: Deps) {
  const fade = h('div', { id: 'fade' });
  const useBtn = button('', () => (useBtn.blur(), use()), 'hidden');
  useBtn.id = 'use-btn';
  const box = bubble();
  const play = homePlay();
  const shopEl = h('div', { id: 'shop', class: 'hidden' });
  document.body.append(fade, useBtn, shopEl);
  window.addEventListener('keydown', (e) => isKey(e, 'use') && inside && !isOpen() && !play.playing && !useBtn.classList.contains('hidden') && use());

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
    for (const door of near) if (!shown.has(door)) put(door, buildDoor(door.id, HOMES[homeOf(door)]));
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
    /** Holds the hero: a machine may shrink you. */
    body: THREE.Group;
    hero: ReturnType<typeof makeHero>;
    meshes: Map<Furniture, THREE.Object3D>;
    people: { figure: ReturnType<typeof makeHero>; f: Furniture; size: THREE.Group }[];
    /** 0 = the whole room, 1 = close to what you play with. */
    zoom: number;
    x: number;
    z: number;
    heading: number;
    near: Furniture | null;
    jump: number;
    lit: boolean;
  } = null;
  const look = new THREE.Vector3();
  const raided = new Set<number>(); // cupboards already emptied this session
  let helloT = 0;

  function build(room: Room) {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x3f8fe0);
    const hemi = new THREE.HemisphereLight(0xffffff, 0xd8b8a0, 3.1);
    const sun = new THREE.DirectionalLight(0xfff0d0, 2.1);
    sun.position.set(2, 6, 4);
    scene.add(hemi, sun);
    const upside = HOMES[room.home]?.id === 'upside';
    buildShell(scene, room, upside ? 3.9 : 3.2);
    const meshes = new Map<Furniture, THREE.Object3D>();
    const people: { figure: ReturnType<typeof makeHero>; f: Furniture; size: THREE.Group }[] = [];
    for (const f of room.items) {
      if (f.shape === 'person') {
        const size = new THREE.Group();
        if (HOMES[room.home]?.id === 'giant') size.scale.setScalar(2.1);
        scene.add(size);
        const figure = makeHero(size as unknown as THREE.Scene, HOMES[room.home]?.who);
        meshes.set(f, size);
        people.push({ figure, f, size });
        continue;
      }
      const g = buildFurniture(f);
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
    goInto(roomFor(door.id, Math.max(0, homeOf(door))), door);
  }

  function goInto(room: Room, door: Doorway) {
    const { scene, meshes, people } = build(room);
    const body = new THREE.Group();
    scene.add(body);
    const hero = makeHero(body as unknown as THREE.Scene);
    const [x, z] = entry(room);
    inside = { door, room, body, zoom: 0, scene, camera: new THREE.PerspectiveCamera(45, 1, 0.5, 80), hero, meshes, people, x, z, heading: -Math.PI / 2, near: null, jump: 0, lit: true };
    dress();
    document.body.classList.add('indoors');
    if (door.shop !== undefined) toast(SHOPS[door.shop].name, 2);
    else {
      const home = HOMES[room.home], p = d.progress;
      box.show(`"${getLang() === 'nl' ? home.hiNl : home.hiEn}"`, [{ label: '✕', act: box.hide }]);
      helloT = 5;
      play.enter({ scene, room, meshes, hero, resident: people[0]?.figure ?? null }, room.home, p.grade, () => won(room.home));
      people[0]?.figure.emote('wave', 2.5);
      if (!p.homes.includes(home.id)) {
        p.homes.push(home.id);
        if (p.homes.length === HOMES.length && !p.homesPrize) {
          p.homesPrize = true;
          p.coins += ALL_HOMES_COINS;
          sound.fanfare();
          confetti();
          toast(t('homesAll', { n: ALL_HOMES_COINS }), 6);
        }
        d.save();
      }
    }
  }

  /** The game in this home is done: always a party, coins the first time. */
  function won(n: number) {
    const p = d.progress, { id, icon } = HOMES[n], first = !p.homesPlayed.includes(id);
    if (first) {
      p.homesPlayed.push(id);
      p.coins += HOME_COINS;
      d.save();
    }
    sound.fanfare();
    confetti();
    toast(t(first ? 'homeWon' : 'homeAgain', { i: icon, n: HOME_COINS }), 3);
    if (id === 'bakery') d.pies(); // the cakes are for throwing, of course
  }

  /** Back outside at the same door (the walker never moved). */
  function leave() {
    if (!inside) return;
    play.leave();
    inside.hero.dispose();
    for (const p of inside.people) p.figure.dispose();
    free(inside.scene);
    inside = null;
    box.hide();
    shopEl.classList.add('hidden');
    useBtn.classList.add('hidden');
    document.body.classList.remove('indoors', 'shopping');
  }

  const say = (text: string, more: { label: string; act: () => void }[] = []) => box.show(text, [...more, { label: '✕', act: box.hide }]);

  function use() {
    const i = inside, f = i?.near;
    if (!i || !f || play.playing) return;
    switch (f.act) {
      case 'star': {
        box.hide();
        // Stand beside it, so that you are not in the way.
        const who = i.people[0]?.f.x ?? 0;
        for (const side of who < f.x ? [1, -1] : [-1, 1]) {
          const x = f.x + side * (f.w / 2 + 0.55), z = f.z + f.d / 2 + 0.2;
          if (step(i.room, x, z, 0, 0.001)[1] !== z) {
            (i.x = x), (i.z = z), (i.heading = Math.PI / 2);
            break;
          }
        }
        return play.begin(d.progress.grade, f);
      }
      case 'spot':
        box.hide();
        return play.touch(f);
      case 'exit':
        return blink(leave);
      case 'resident': {
        const pick = Math.random();
        if (pick < 0.3 && i.door.shop === undefined)
          return say(t('askParcel'), [{ label: t('favourYes'), act: () => blink(() => (leave(), d.parcel(i.door.out))) }]);
        i.hero.emote('wave');
        i.people[0]?.figure.emote('laugh');
        return say(pick < 0.65 ? joke() : line(), i.room.home >= 0 && !play.star && play.game?.done ? [{ label: t('playAgain'), act: () => (box.hide(), play.begin(d.progress.grade)) }] : []);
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
      case 'fridge':
        sound.coin();
        i.hero.emote('yes');
        return say(t(`snack${1 + Math.floor(Math.random() * 3)}` as 'snack1'));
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
  function openShop(slot: Slot = SLOTS[Math.max(0, inside?.door.shop ?? 0)], trying: Garment | null = null) {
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
      const sorted = [...list].sort((a, b) => far(a) - far(b));
      if (shop || !sorted.length) return sorted[0]?.out ?? null;
      // Rather one you have not seen yet, if there is one not too far away.
      const fresh = d.doorways.near(x, z, far(sorted[0]) + 160).filter((o) => o.shop === undefined && !d.progress.homes.includes(HOMES[homeOf(o)].id)).sort((a, b) => far(a) - far(b));
      return (fresh[0] ?? sorted[0]).out;
    },
    /** One frame indoors; returns what to draw. */
    frame(dt: number, input: DriveInput, aspect: number) {
      const i = inside!;
      if (helloT > 0 && (helloT -= dt) <= 0) box.hide();
      const dx = input.steer, dz = -input.throttle, len = Math.hypot(dx, dz);
      let speed = 0;
      if (len && !isOpen() && !play.playing) {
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
      y += play.frame(isOpen() ? 0 : dt, i.x, i.z, input.steer) + play.magic.up;
      for (const p of i.people) p.figure.update(dt, p.f.x / p.size.scale.x, 0, p.f.z / p.size.scale.x, Math.PI / 2, 0, false);
      i.body.scale.setScalar(play.magic.size);
      {
        const s = play.magic.size;
        i.hero.update(dt, (on ? on.x : i.x) / s, y / s, (on ? on.z : i.z) / s, on ? Math.PI / 2 : i.heading + play.magic.spin, speed, false);
      }
      if (!on) {
        i.near = null;
        let best = 0.8;
        for (const f of i.room.items) {
          const far = reach(f, i.x, i.z);
          if (f.act && far < best && (f.act !== 'spot' || play.label(f))) (best = far), (i.near = f);
        }
      }
      const label = !i.near || isOpen() || play.playing ? '' : i.near.act === 'spot' || i.near.act === 'star' ? play.label(i.near) ?? '' : t(`use_${i.near.act!}`);
      useBtn.classList.toggle('hidden', !label);
      if (label && useBtn.textContent !== label) useBtn.textContent = label;
      // Far enough back that the whole room fits, also on a narrow phone.
      const dist = Math.max(10.8, (i.room.w * 0.62) / (Math.tan((45 * Math.PI) / 360) * aspect));
      i.camera.aspect = aspect;
      i.camera.updateProjectionMatrix();
      // While you play: close to it, and a bit to the front so that it stays above the buttons.
      const star = play.playing ? play.star ?? i.near : null;
      i.zoom += ((star ? 1 : 0) - i.zoom) * Math.min(1, dt * 5);
      if (star) look.set(star.x, star.h, star.z);
      const k = i.zoom, near = Math.max(5.6, 2.1 / (Math.tan((45 * Math.PI) / 360) * aspect)), far = dist + (near - dist) * k;
      i.camera.position.set(look.x * k, far * (0.8 - 0.35 * k) + 0.4 * k, (0 + look.z * k) + far * (0.66 + 0.2 * k));
      i.camera.lookAt(look.x * k, 0.75 + k * (look.y * 0.75 - 1.2), 0.1 * (1 - k) + look.z * k);
      return { scene: i.scene, camera: i.camera };
    },
    enter,
    leave,
    use,
    play,
    /** Testing aid: straight into home n, or shop n. */
    visit(n: number, shop = false) {
      if (inside) leave();
      const door: Doorway = shop ? d.doorways.shops[n] : { id: 40 + n * 2, wall: [0, 0], out: [0, 0] };
      goInto(roomFor(door.id, n), door);
    },
    get state() {
      return inside;
    },
    doors: (x: number, z: number, radius: number) => [...shown.keys()].filter((o) => o.shop === undefined && Math.hypot(o.out[0] - x, o.out[1] - z) < radius).map((o) => o.out),
    shopAt: (i: number) => d.doorways.shops.find((o) => o.shop === i)?.out ?? null,
  };
}
