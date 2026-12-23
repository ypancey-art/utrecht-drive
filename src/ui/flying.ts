// Flying as you play it: getting in and out, the lift and the ladder of the highest building, the
// parachute after a crash, and everything there is to do in the air. The flying itself is in
// game/flight.ts, the places in game/flyPlaces.ts.
//
// While you fly, the player on foot is moved along (a "script" of ui/onFoot.ts), so everything that
// works for someone out of the car keeps working: no missions, no police, other players see you.
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { t, getLang, onLangChange, type TextKey } from '../i18n';
import { CRAFTS, Flight, Parachute, groundAt, type Craft, type FlyEvent } from '../game/flight';
import {
  BALLOONS, BALLOON_R, CAT_ROOFS, COURSES, HOMES, HUT, PADS, PHOTOS, TARGETS, TOWER, lift, photoAt, pieScore, safeLanding, type Home,
} from '../game/flyPlaces';
import type { RoadGraph } from '../game/roadGraph';
import type { Progress } from '../game/progress';
import type { DriveInput } from '../game/car';
import { EYE, Walker } from '../game/walker';
import { buildAircraft, seatPilot, type AircraftModel } from '../art/aircraftMeshes';
import { balloonMesh, buildFlyPlaces, buildThermals, flyingPie, groundSpot, ringMesh } from '../art/flyMeshes';
import { emoji } from '../art/jobMeshes';
import { beam } from '../art/markers';
import { sound } from '../audio/sound';
import { button, confetti, h, isOpen, toast } from './ui';
import type { onFoot, Option } from './onFoot';

const BALLOON_COINS = 2, BALLOON_PRIZE = 60, PHOTO_COINS = 5, PHOTO_PRIZE = 50, CAT_COINS = 12, RING_COINS = 20, RING_MEDAL = 15;
export const RING_MEDALS = ['', '🥉', '🥈', '🥇'];
export const CRAFT_ICON: Record<Craft, string> = { plane: '✈️', heli: '🚁', glider: '🪂' };
const GET: Record<Craft, TextKey> = { plane: 'flyGetPlane', heli: 'flyGetHeli', glider: 'flyGetGlider' };
const HOW: Record<Craft, [TextKey, TextKey]> = { plane: ['flyHowPlaneKeys', 'flyHowPlaneTouch'], heli: ['flyHowHeliKeys', 'flyHowHeliTouch'], glider: ['flyHowGliderKeys', 'flyHowGliderTouch'] };
/** What the touch buttons say: go, brake, trick, down. */
const PADS_SAY: Record<Craft, [string, string, string]> = { plane: ['▲', '▼', '🌀'], heli: ['▲', '▼', '⏫'], glider: ['▲', '▼', '🌀'] };
/** Codes for the other players (net/room.ts). */
export const FLY_CODE = { plane: 1, heli: 2, glider: 3, chute: 4 } as const;
/** 3 = gold, 2 = silver, 1 = bronze (time 0 = never finished). */
export const ringMedal = (craft: Craft, time: number) => (time ? COURSES[craft].medals.filter((m) => time <= m).length : 0);

interface Deps {
  scene: THREE.Scene;
  world: RAPIER.World;
  paths: RoadGraph;
  roads: RoadGraph;
  water: { contains(x: number, z: number): boolean };
  progress: Progress;
  save: () => void;
  foot: ReturnType<typeof onFoot>;
  /** Nothing else is going on. */
  allowed: () => boolean;
  /** Stunt points. */
  reward: (points: number) => void;
  bang: (x: number, y: number, z: number) => void;
  /** What the others see has changed. */
  changed: () => void;
  /** Take a picture of the game as it is now. */
  snap: () => string;
}
interface Parked { home: Home; model: AircraftModel; body: RAPIER.RigidBody | null; x: number; y: number; z: number; heading: number; away: number; taken: boolean }

export function flying(d: Deps) {
  const { scene, world, progress, foot } = d;
  const touch = () => document.body.classList.contains('touch-device');
  const safe = safeLanding(world, d.paths, d.roads, d.water);
  const places = buildFlyPlaces();
  scene.add(places.group);
  // The hut and the lift are solid.
  const still = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  world.createCollider(RAPIER.ColliderDesc.cylinder(4, 1.8).setTranslation(HUT[0], 4, HUT[1]), still);
  world.createCollider(RAPIER.ColliderDesc.cuboid(1.3, (TOWER.roof + 3.4) / 2, 1.3).setTranslation(TOWER.lift.x, (TOWER.roof + 3.4) / 2, TOWER.lift.z), still);

  // --- The aircraft standing about ---
  const crafts: Parked[] = HOMES.map((home) => {
    const model = buildAircraft(home.craft);
    scene.add(model.group);
    let body: RAPIER.RigidBody | null = null;
    if (home.craft !== 'glider') {
      body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
      world.createCollider(home.craft === 'plane' ? RAPIER.ColliderDesc.cuboid(2.4, 0.9, 0.7) : RAPIER.ColliderDesc.cuboid(1.6, 1, 0.9), body);
    }
    const p: Parked = { home, model, body, x: 0, y: 0, z: 0, heading: 0, away: 0, taken: false };
    stand(p, home.x, home.y, home.z, home.heading);
    return p;
  });
  function stand(p: Parked, x: number, y: number, z: number, heading: number) {
    Object.assign(p, { x, y, z, heading, away: 0, taken: false });
    p.model.group.position.set(x, y, z);
    p.model.group.rotation.set(0, -heading, 0);
    p.model.group.visible = true;
    p.body?.setTranslation({ x, y: y + 1.3, z }, false);
    p.body?.setRotation({ x: 0, y: Math.sin(-heading / 2), z: 0, w: Math.cos(heading / 2) }, false);
  }
  const goHome = (p: Parked) => stand(p, p.home.x, p.home.y, p.home.z, p.home.heading);
  /** Out of the way while it flies: it must not bump into itself. */
  const take = (p: Parked) => {
    p.taken = p.model.group.visible = true;
    p.body?.setTranslation({ x: 0, y: -60, z: 0 }, false);
  };

  // --- Who is in the air ---
  let me: { p: Parked; f: Flight } | null = null;
  let chute: Parachute | null = null;
  const canopy = buildAircraft('chute');
  canopy.group.visible = false;
  scene.add(canopy.group);
  let again: { p: Parked; left: number } | null = null; // the button "once more"
  let walked = 1e9, wasAt: [number, number] | null = null; // metres on foot since you got out
  let cabin = 0, climbing = false, falling = false;
  const spot = groundSpot();
  spot.visible = false;
  scene.add(spot);
  const warm = buildThermals();
  warm.visible = false;
  scene.add(warm);

  const place = (craft: Craft) => HOMES.filter((o) => o.craft === craft);

  function board(p: Parked) {
    const w = foot.walker;
    if (!w) return;
    again = null;
    take(p);
    const f = new Flight(world, p.home.craft, p.x, p.y, p.z, p.heading, lift);
    me = { p, f };
    told.warm = 0;
    out = false;
    wait = 2; // the parked one is only out of the way after a step of the physics
    foot.play(fly, context, p.home.craft === 'glider' ? null : 'sit');
    begin();
    d.changed();
    sound.coin();
    if (touch()) toast(t(HOW[f.craft][1]), 7); // (with a keyboard the line at the bottom says it)
    catWait = 9;
  }
  function begin() {
    const c = me?.f.craft;
    document.body.classList.toggle('flying', !!c);
    document.body.classList.toggle('flying-heli', c === 'heli');
    const says = c ? PADS_SAY[c] : ['▲', '▼', '🌀'];
    (['gas', 'brake', 'handbrake'] as const).forEach((k, i) => {
      const b = document.querySelector<HTMLElement>(`#touch [data-key='${k}']`);
      if (b) b.textContent = says[i];
    });
    showHint();
  }
  const hint = h('div', { id: 'fly-hint' });
  const showHint = () => (hint.textContent = me && !touch() ? t(HOW[me.f.craft][0]) : '');
  onLangChange(showHint);
  document.body.append(hint);

  /** No longer flying. The aircraft stays here, or goes back to its place. */
  function over(stays: boolean) {
    if (!me) return;
    const { p, f } = me;
    me = null;
    if (stays && f.craft !== 'glider') stand(p, f.x, f.y, f.z, f.heading);
    else goHome(p);
    p.model.shadow(true);
    p.model.update(0, 0);
    stopRings();
    if (cat?.aboard && !stays) dropCat(); // (get out for a moment and the cat just waits)
    begin();
  }

  // --- The button while you fly ---
  const context = {
    get label() {
      if (!me) return chute ? '' : climbing ? t('flySlide') : '';
      if (photo) return t('flyPhoto');
      return canGetOut() ? t(me.f.craft === 'glider' ? 'flyDrop' : 'flyOut') : '';
    },
    act() {
      if (climbing) sliding = true;
      else if (!me) return;
      else if (photo) takePhoto();
      else if (canGetOut()) getOut();
    },
  };
  const wetHere = (x: number, z: number, y: number) => y < 0.6 && d.water.contains(x, z);
  const canGetOut = () => !!me && me.f.grounded && Math.abs(me.f.speed) < 2.2 && !wetHere(me.f.x, me.f.z, me.f.y);
  /** A place to stand beside the aircraft, at the same height. */
  function beside(f: Flight): [number, number, number] {
    for (const r of [2.1, 2.8, 3.6])
      for (const a of [-Math.PI / 2, Math.PI / 2, -2.3, 2.3, Math.PI, 0]) {
        const far = Math.abs(a) > 3 || a === 0 ? r * 1.6 : r, x = f.x + Math.cos(f.heading + a) * far, z = f.z + Math.sin(f.heading + a) * far;
        const g = groundAt(world, x, z, f.y + 1.2);
        if (Math.abs(g.y - f.y) < 0.7 && g.ny > 0.8 && !wetHere(x, z, g.y) && Walker.fits(world, x, g.y + 0.05, z)) return [x, g.y, z];
      }
    return [f.x, f.y + 0.05, f.z];
  }
  let wait = 0;
  let out = false; // got out this step: the script ends
  function getOut() {
    const { f, p } = me!, w = foot.walker!;
    const [x, y, z] = f.craft === 'glider' ? [f.x, f.y, f.z] : beside(f);
    over(true);
    w.set(x, y + EYE + 0.05, z);
    w.settle();
    walked = 0;
    out = true;
    if (f.craft === 'glider' && y < TOWER.roof - 3) again = { p, left: 30 };
    d.changed();
  }

  /** One step in the air (or taxiing). False = the ride is over. */
  function fly(dt: number, w: Walker, input: DriveInput): boolean {
    if (out) return (out = false);
    if (!me) return false;
    if (wait-- > 0) return true;
    const { f } = me;
    for (const e of f.step(dt, input)) {
      if (e === 'crash') {
        crash(w);
        return true; // (the parachute goes on with it)
      }
      event(e);
    }
    w.set(f.x, f.y + EYE + 0.02, f.z);
    w.heading = f.heading;
    w.speed = Math.abs(f.speed);
    if (f.craft === 'glider') foot.hero?.seat(f.grounded ? null : 'swing');
    activities(dt, f);
    return true;
  }
  const told = { warm: 0, taken: 0 };
  function event(e: FlyEvent) {
    if (e === 'land') {
      sound.boing(0.7);
      if (told.taken > 6 && !cat?.aboard) toast(t('flyLanded'), 2);
      if (run) stopRings(true);
    } else if (e === 'takeoff') told.taken = 0;
    else if (e === 'bump') sound.crash(0.25), sound.boing(0.8);
    else if (e === 'trick') sound.boing(2), told.taken > 0 && d.reward(3);
    else if (e === 'edge') toast(t('flyEdge'), 3);
    else if (e === 'ceiling') toast(t('flyCeiling'), 3);
    else if (e === 'uneven') toast(t('flyUneven'), 3);
  }

  function crash(w: Walker) {
    const { f, p } = me!;
    d.bang(f.x, f.y, f.z);
    over(false);
    again = { p, left: 40 };
    parachute(w, f.x, f.y, f.z);
    toast(t('flyCrash'), 4);
  }
  /** Down to the nearest safe place, by itself. */
  function parachute(w: Walker, x: number, y: number, z: number) {
    chute = new Parachute(world, x, y, z, safe(x, z));
    foot.play((dt) => {
      if (!chute) return false;
      const done = chute.step(dt);
      w.set(chute.x, chute.y + EYE + 0.02, chute.z);
      w.heading = chute.heading;
      w.speed = 0;
      if (!done) return true;
      chute = null;
      w.settle();
      walked = 0;
      foot.hero?.emote('yes');
      sound.boing(1);
      d.changed();
      return false;
    }, context, 'swing');
    sound.boing(1.8);
    d.changed();
  }

  // --- The highest building: lift and ladder ---
  let sliding = false;
  function ride(up: boolean) {
    const { lift: L, roof } = TOWER;
    let k = 0;
    cabin = up ? 0 : roof;
    sound.bell();
    foot.play((dt, w) => {
      k = Math.min(1, k + dt / 11);
      const e = k * k * (3 - 2 * k);
      cabin = roof * (up ? e : 1 - e);
      w.set(L.x, cabin + EYE + 0.12, L.z);
      w.heading += (0 - w.heading) * Math.min(1, dt * 2); // look out over the city
      w.speed = 0;
      if (k < 1) return true;
      arrive(w, up, L);
      return false;
    });
  }
  function arrive(w: Walker, up: boolean, at: { x: number; z: number; inX: number }) {
    const x = up ? at.inX : at.x + 2.4, y = groundAt(world, x, at.z, up ? TOWER.roof + 3 : 2).y;
    w.set(x, y + EYE + 0.05, at.z);
    w.heading = up ? Math.PI : 0;
    w.settle();
    sound.bell();
    if (up) toast(t('flyRoof'), 5);
    climbing = sliding = false;
  }
  function climb(up: boolean) {
    const { ladder: L, roof } = TOWER;
    let y = up ? 0 : roof - 0.8, metres = 0;
    climbing = true;
    sliding = false;
    if (up) toast(t('flyHowClimb'), 5);
    foot.play((dt, w, input) => {
      const go = sliding ? -13 : input.throttle > 0 ? (foot.shift || input.handbrake ? 7 : 4.6) : input.throttle < 0 ? -5 : 0;
      y += go * dt;
      w.set(L.x + 0.62, Math.max(0, y) + EYE + 0.05, L.z);
      w.heading = Math.PI;
      w.speed = sliding ? 0 : Math.abs(go) * 0.6;
      const ten = Math.floor(y / 10) * 10;
      if (up && ten > metres && ten < roof) {
        metres = ten;
        sound.boing(1 + ten / 60);
        toast(t('flyClimbed', { n: ten }), 1.6);
      }
      if (y < roof && y > -0.1) return true;
      arrive(w, y >= roof, L);
      return false;
    }, context);
  }

  // --- What the button offers on foot ---
  foot.provide((w) => {
    if (me || chute) return null;
    let best: Option | null = null;
    const offer = (dist: number, reach: number, label: string, act: () => void) => dist < reach && (!best || dist < best.d) && (best = { d: dist, label, act });
    const feet = w.y - EYE;
    if (d.allowed()) {
      for (const p of crafts) if (!p.taken && Math.abs(feet - p.y) < 2) offer(Math.hypot(p.x - w.x, p.z - w.z), 4.2, t(GET[p.home.craft]), () => board(p));
      if (again && !again.p.taken) {
        const p = again.p;
        offer(3.9, 4, t(p.home.craft === 'glider' ? 'flyRoofAgain' : 'flyAgain'), () => {
          if (p.home.craft === 'glider') {
            again = null;
            w.set(TOWER.rack[0], groundAt(world, ...TOWER.rack, TOWER.roof + 3).y + EYE + 0.05, TOWER.rack[1]);
            w.heading = 0;
            w.settle();
          } else board(p);
        });
      }
    }
    for (const [at, a, b, go] of [[TOWER.lift, 'flyLiftUp', 'flyLiftDown', ride], [TOWER.ladder, 'flyClimb', 'flyClimbDown', climb]] as [typeof TOWER.lift, TextKey, TextKey, (up: boolean) => void][]) {
      if (feet < 2) offer(Math.hypot(at.x + 2 - w.x, at.z - w.z), 2.8, t(a), () => go(true));
      else if (Math.abs(feet - TOWER.roof) < 2) offer(Math.hypot(at.inX - w.x, at.z - w.z), 2.4, t(b), () => go(false));
    }
    // From any high roof there is a way down.
    if (feet > 5 && !w.airborne) offer(4, 5, t('flyChute'), () => parachute(w, w.x, feet, w.z));
    return best;
  });

  // --- Balloons ---
  const party = balloonMesh();
  let hung = false;
  scene.add(party.mesh);
  function pop(f: Flight) {
    const y = f.y + 1.5;
    BALLOONS.forEach(([bx, by, bz], i) => {
      if (Math.abs(bx - f.x) > 9 || progress.balloons.includes(i) || Math.hypot(bx - f.x, by - y, bz - f.z) > BALLOON_R) return;
      progress.balloons.push(i);
      progress.coins += BALLOON_COINS;
      sound.splat();
      sound.coin();
      puff(bx, by, bz);
      if (progress.balloons.length === BALLOONS.length) {
        progress.balloons = [];
        progress.coins += BALLOON_PRIZE;
        sound.fanfare();
        confetti();
        toast(t('flyPopAll', { b: BALLOONS.length, n: BALLOON_PRIZE }), 4);
      } else toast(t('flyPop', { a: progress.balloons.length, b: BALLOONS.length }), 2);
      d.save();
    });
  }
  // Little scraps of paper that fly apart: one mesh, used again and again.
  const scraps = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.5, 0.5), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), 26);
  scraps.frustumCulled = false;
  scraps.visible = false;
  scene.add(scraps);
  const bits = Array.from({ length: 26 }, (_, i) => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, i }));
  let puffT = 9;
  bits.forEach((_, i) => scraps.setColorAt(i, new THREE.Color([0xff4f6d, 0xffc92e, 0x33a8ff, 0x3ecf6a, 0xa463f2][i % 5])));
  function puff(x: number, y: number, z: number) {
    puffT = 0;
    scraps.visible = true;
    for (const b of bits) {
      const a = Math.random() * 6.28, v = 4 + Math.random() * 7;
      Object.assign(b, { x, y, z, vx: Math.cos(a) * v, vy: Math.random() * 9 - 2, vz: Math.sin(a) * v });
    }
  }

  // --- Ring courses ---
  const courses = Object.fromEntries(CRAFTS.map((c) => [c, ringMesh(COURSES[c].rings, COURSES[c].r)])) as Record<Craft, ReturnType<typeof ringMesh>>;
  for (const c of CRAFTS) (courses[c].mesh.visible = false), scene.add(courses[c].mesh);
  let run: { next: number; time: number; since: number } | null = null;
  function stopRings(say = false) {
    if (run && say) toast(t('flyRingLost'), 3);
    run = null;
  }
  function rings(dt: number, f: Flight) {
    const { rings: list, r } = COURSES[f.craft], next = run?.next ?? 0;
    if (run) {
      run.time += dt;
      if ((run.since += dt) > 70) return stopRings(true);
    }
    const [x, y, z] = list[next];
    if (f.grounded || Math.hypot(f.x - x, f.y + 1.4 - y, f.z - z) > r) return;
    sound.coin();
    if (!run) {
      run = { next: 1, time: 0, since: 0 };
      return;
    }
    run.next++;
    run.since = 0;
    if (run.next < list.length) return;
    const i = CRAFTS.indexOf(f.craft), time = Math.round(run.time * 10) / 10, old = progress.flyBest[i];
    const m = ringMedal(f.craft, time), n = (old ? 0 : RING_COINS) + Math.max(0, m - ringMedal(f.craft, old)) * RING_MEDAL;
    if (!old || time < old) progress.flyBest[i] = time;
    progress.coins += n;
    d.save();
    run = null;
    sound.fanfare();
    confetti();
    toast(t(n ? 'flyRingCoins' : 'flyRingDone', { m: RING_MEDALS[m], s: time.toFixed(1), n }), 5);
  }

  // --- Photos ---
  let photo: ReturnType<typeof photoAt> = null;
  const cameras = PHOTOS.map((p) => {
    const s = emoji('📷', 7);
    s.position.set(p.x, Math.max(p.y + 12, 24) + (p.id === 'tower' ? 14 : 0), p.z);
    s.visible = false;
    scene.add(s);
    return s;
  });
  const polaroid = h('div', { id: 'polaroid', class: 'hidden', 'aria-hidden': 'true' }), flash = h('div', { id: 'fly-flash', 'aria-hidden': 'true' });
  document.body.append(polaroid, flash);
  let polaroidT = 0;
  function takePhoto() {
    const p = photo!;
    photo = null;
    const name = p[getLang()];
    const img = h('img', { src: d.snap(), alt: '' });
    polaroid.replaceChildren(img, h('div', {}, `${p.icon} ${name}`));
    polaroid.classList.remove('hidden');
    flash.classList.remove('go');
    void flash.offsetWidth; // start again
    flash.classList.add('go');
    clearTimeout(polaroidT);
    polaroidT = window.setTimeout(() => polaroid.classList.add('hidden'), 4000);
    sound.tick();
    sound.pop();
    if (progress.photos.includes(p.id)) return;
    progress.photos.push(p.id);
    const all = progress.photos.length === PHOTOS.length;
    progress.coins += PHOTO_COINS + (all ? PHOTO_PRIZE : 0);
    d.save();
    if (all) sound.fanfare(), confetti();
    toast(all ? t('flyPhotoAll', { n: PHOTO_PRIZE }) : t('flyPhotoGot', { name, a: progress.photos.length, b: PHOTOS.length }), 3);
  }

  // --- Pies ---
  const pieBtn = button('🥧', () => (pieBtn.blur(), dropPie()), 'hidden');
  pieBtn.id = 'pie-btn';
  document.body.append(pieBtn);
  const pies = Array.from({ length: 6 }, () => {
    const p = { ...flyingPie(), x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, t: 99, down: false };
    p.mesh.visible = false;
    scene.add(p.mesh);
    return p;
  });
  const pieShape = pies[0].mesh.geometry;
  let pieWait = 0;
  function dropPie() {
    if (!me || me.f.grounded || pieWait > 0 || isOpen()) return;
    const p = pies.reduce((a, b) => (b.t > a.t ? b : a)), { f } = me;
    pieWait = 0.7;
    const k = 0.15; // (almost straight down onto the dark spot: easier to aim than the real thing)
    Object.assign(p, { x: f.x, y: f.y - 0.6, z: f.z, vx: Math.cos(f.heading) * f.speed * k, vy: Math.min(0, f.vy) - 2, vz: Math.sin(f.heading) * f.speed * k, t: 0, down: false });
    p.mesh.geometry = pieShape;
    p.mesh.rotation.set(0, 0, 0);
    p.mesh.scale.setScalar(1.5);
    p.mesh.visible = true;
    sound.puff();
  }
  function movePies(dt: number) {
    pieWait -= dt;
    for (const p of pies) {
      p.t += dt;
      if (!p.mesh.visible) continue;
      if (p.down) {
        if (p.t > 7) p.mesh.visible = false;
        continue;
      }
      p.vy = Math.max(-32, p.vy - 14 * dt);
      const g = groundAt(world, p.x, p.z, p.y + 0.5).y;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.mesh.rotation.x += dt * 2;
      if (p.y > g + 0.1 && p.t < 15) {
        p.mesh.position.set(p.x, p.y, p.z);
        continue;
      }
      p.down = true;
      p.t = 0;
      p.land();
      p.mesh.rotation.set(0, Math.random() * 6, 0);
      p.mesh.position.set(p.x, g + 0.03, p.z);
      sound.splat();
      const score = g > 1 ? 0 : pieScore(Math.min(...TARGETS.map(([x, z]) => Math.hypot(x - p.x, z - p.z))));
      if (!score) continue;
      const points = [0, 5, 10, 20][score];
      d.reward(points);
      toast(t(`flyPie${score}` as TextKey, { p: points }), 2);
      if (score === 3) sound.fanfare();
    }
  }

  // --- A cat on a roof (only with the helicopter) ---
  let cat: { x: number; y: number; z: number; aboard: boolean; home: [number, number] } | null = null, catWait = 0, lastCat = -1;
  const catLook = emoji('🐱', 3.4), catBeam = beam('job', 5), homeBeam = beam('target', 9);
  for (const o of [catLook, catBeam, homeBeam]) (o.visible = false), scene.add(o);
  function newCat(f: Flight) {
    const far = CAT_ROOFS.map((_, i) => i).filter((i) => i !== lastCat && Math.hypot(CAT_ROOFS[i][0] - f.x, CAT_ROOFS[i][1] - f.z) > 90).sort((a, b) => Math.hypot(CAT_ROOFS[a][0] - f.x, CAT_ROOFS[a][1] - f.z) - Math.hypot(CAT_ROOFS[b][0] - f.x, CAT_ROOFS[b][1] - f.z));
    lastCat = far[Math.floor(Math.random() * 3)];
    const [x, z] = CAT_ROOFS[lastCat];
    const home = [...PADS].sort((a, b) => Math.hypot(a[0] - x, a[1] - z) - Math.hypot(b[0] - x, b[1] - z))[0];
    cat = { x, y: groundAt(world, x, z, 200).y, z, aboard: false, home };
    toast(t('flyCat'), 5);
    sound.boing(2.6);
  }
  function dropCat() {
    cat = null;
    catWait = 25;
  }
  function rescue(dt: number, f: Flight) {
    if (!cat) {
      if (!run && !f.grounded && (catWait -= dt) < 0) newCat(f);
      return;
    }
    if (!cat.aboard) {
      if (Math.hypot(cat.x - f.x, cat.z - f.z) < 7.5 && Math.abs(f.y - cat.y) < 4 && Math.abs(f.speed) < 5) {
        cat.aboard = true;
        sound.correct();
        toast(t('flyCatGot'), 4);
      }
    } else if (Math.hypot(cat.home[0] - f.x, cat.home[1] - f.z) < 10 && f.grounded) {
      progress.cats++;
      progress.coins += CAT_COINS;
      d.save();
      sound.fanfare();
      confetti();
      foot.hero?.emote('yes');
      toast(t('flyCatDone', { n: CAT_COINS }), 4);
      dropCat();
    }
  }

  function activities(dt: number, f: Flight) {
    told.taken += dt;
    pop(f);
    rings(dt, f);
    if (f.craft === 'heli') rescue(dt, f);
    if (f.craft === 'glider' && !told.warm && !f.grounded && lift(f.x, f.y, f.z) > 2) {
      told.warm = 1;
      toast(t('flyWarm'), 5);
    }
    photo = f.trick || f.grounded ? null : photoAt(f.x, f.y, f.z, f.heading);
  }

  const near = (x: number, z: number, r: number, px: number, pz: number) => Math.abs(x - px) < r && Math.abs(z - pz) < r;
  return {
    /** In an aircraft, or hanging under a parachute after one. */
    get active() {
      return !!me || !!chute;
    },
    /** On the lift, the ladder or in the air: nothing else may start. */
    get busy() {
      return !!me || !!chute || climbing;
    },
    get flight() {
      return me?.f ?? null;
    },
    /** For the other players. */
    get code() {
      return me ? FLY_CODE[me.f.craft] : chute ? FLY_CODE.chute : 0;
    },
    /** How far above the ground you are (0 on foot). */
    get height() {
      return me ? me.f.y : chute ? chute.y : 0;
    },
    /** Orientation and power for the pose the others get. */
    pose: (): { q: [number, number, number, number]; power: number } => (me ? { q: me.f.turned(), power: me.f.power } : { q: [0, Math.sin(-(chute?.heading ?? 0) / 2), 0, Math.cos((chute?.heading ?? 0) / 2)], power: 0 }),
    dropPie,
    /** May a walker pick up this egg? Not straight out of an aircraft, and the ones for jumping cars not at all. */
    eggOk: (egg: { y: number; foot?: boolean }) => (egg.y > 2 ? 'flyEggCar' : egg.foot && walked < 25 ? 'flyEggWalk' : null) as TextKey | null,
    /** Where to go for each kind, nearest first. */
    find(craft: Craft, x: number, z: number): [number, number] {
      const at = place(craft).map((o): [number, number] => (craft === 'glider' ? [TOWER.lift.x + 2.4, TOWER.lift.z] : [o.x, o.z]));
      return at.sort((a, b) => Math.hypot(a[0] - x, a[1] - z) - Math.hypot(b[0] - x, b[1] - z))[0];
    },
    /** For the maps. */
    spots: HOMES.map((o): [number, number, string] => [o.x, o.z, CRAFT_ICON[o.craft]]),
    /** The arrow: the next ring, the cat, or where the cat lives. */
    target(): [number, number] | null {
      if (!me) return null;
      if (run) return [COURSES[me.f.craft].rings[run.next][0], COURSES[me.f.craft].rings[run.next][2]];
      return cat && me.f.craft === 'heli' ? (cat.aboard ? cat.home : [cat.x, cat.z]) : null;
    },
    hud() {
      if (!me) return null;
      if (run) return { title: `⭕ ${t('flyRings', { a: run.next, b: COURSES[me.f.craft].rings.length })}`, timer: run.time.toFixed(0) + ' s', low: false };
      if (cat && me.f.craft === 'heli') return { title: t(cat.aboard ? 'flyCatHome' : 'flyCatGo'), timer: '', low: false };
      return null;
    },
    /** The line under the counters while you are in the air. */
    status: () => (me ? `⬆️ ${Math.max(0, Math.round(me.f.height))} m · 🎈 ${progress.balloons.length}/${BALLOONS.length} · 📸 ${progress.photos.length}/${PHOTOS.length}` : ''),
    /** Every physics step: things that move on their own. */
    step(dt: number) {
      movePies(dt);
    },
    /** Every frame; (x, z) is where the player is. */
    frame(dt: number, time: number, x: number, z: number) {
      const w = foot.walker;
      if (!w && (me || chute || climbing)) { // back in the car all of a sudden (R, or the menu)
        over(false);
        if (chute) d.changed();
        chute = null;
        climbing = out = false;
      }
      if (!foot.playing) climbing = false;
      if (w && !me && !chute) {
        if (wasAt) walked += Math.min(1, Math.hypot(w.x - wasAt[0], w.z - wasAt[1]));
        wasAt = [w.x, w.z];
      } else wasAt = null;
      if (again && ((again.left -= dt) < 0 || !w)) again = null;
      // An aircraft left behind goes back to its place: far away, or out of reach on a roof.
      for (const p of crafts) {
        if (p.taken) continue;
        const dist = Math.hypot(p.x - x, p.z - z), left = Math.hypot(p.x - p.home.x, p.z - p.home.z) > 0.5;
        p.away = left && (dist > 180 || !w || (p.y > 3 && w.y < 3)) ? p.away + dt : 0;
        if (p.away > 12) goHome(p);
        p.model.group.visible = dist < 420;
        p.model.shadow(dist < 60);
      }
      places.cabin.position.y += (cabin - places.cabin.position.y) * (foot.playing ? 1 : Math.min(1, dt));
      if (!foot.playing) cabin = w && w.y > 30 ? TOWER.roof : 0;

      const hero = foot.hero;
      spot.visible = !!me && !me.f.grounded;
      if (me) {
        const { f, p } = me, g = p.model.group, q = f.turned();
        g.position.set(f.x, f.y, f.z);
        g.quaternion.set(...q);
        p.model.update(dt, f.power);
        p.model.shadow(f.height < 45);
        if (hero) {
          seatPilot(hero, p.model, !f.grounded);
          if (f.craft === 'glider' && f.grounded) hero.root.position.y = f.y;
        }
        const r = f.craft === 'glider' ? 1.6 : 2;
        spot.position.set(f.x, f.y - f.height + 0.12, f.z);
        spot.scale.setScalar(r * (1 + Math.min(1.5, f.height / 60)));
        (spot.material as THREE.MeshBasicMaterial).opacity = 0.42 - Math.min(0.25, f.height / 300);
      }
      const open = !me && !!w && (!!chute || w.chute);
      canopy.group.visible = open;
      if (open) {
        canopy.group.position.set(w!.x, w!.y - EYE, w!.z);
        const sway = Math.sin(time * 2) * 0.12;
        canopy.group.rotation.set(sway, -w!.heading, sway * 0.7);
        if (hero) seatPilot(hero, canopy, false);
      }
      if (w?.chute && !falling) sound.boing(1.8);
      falling = !!w?.chute;
      pieBtn.classList.toggle('hidden', !me || me.f.grounded);

      // Only what matters now is drawn.
      const glide = me?.f.craft === 'glider' || (!me && !!w && w.y > TOWER.roof);
      warm.visible = glide;
      if (me || !hung) party.draw(time, progress.balloons); // (from the street they hang still)
      hung = true;
      for (const c of CRAFTS) {
        const on = me?.f.craft === c;
        courses[c].mesh.visible = on;
        if (on) courses[c].draw(run?.next ?? 0, !run, time);
      }
      cameras.forEach((s, i) => (s.visible = !!me && !progress.photos.includes(PHOTOS[i].id) && near(PHOTOS[i].x, PHOTOS[i].z, 420, x, z)));
      const heli = me?.f.craft === 'heli' ? cat : null;
      catLook.visible = !!heli;
      catBeam.visible = !!heli && !heli.aboard;
      homeBeam.visible = !!heli?.aboard;
      if (heli) {
        if (heli.aboard) catLook.position.set(me!.f.x, me!.f.y + 4.6, me!.f.z);
        else catLook.position.set(heli.x, heli.y + 1.6 + Math.abs(Math.sin(time * 4)) * 0.6, heli.z), catBeam.position.set(heli.x, heli.y, heli.z);
        homeBeam.position.set(heli.home[0], 0, heli.home[1]);
      }
      if (puffT < 1.4) {
        puffT += dt;
        for (const b of bits) {
          b.vy -= 9 * dt;
          b.x += b.vx * dt;
          b.y += b.vy * dt;
          b.z += b.vz * dt;
          m4.makeRotationFromEuler(eu.set(puffT * 7 + b.i, puffT * 5, b.i)).scale(v3.setScalar(Math.max(0.01, 1 - puffT / 1.4))).setPosition(b.x, b.y, b.z);
          scraps.setMatrixAt(b.i, m4);
        }
        scraps.instanceMatrix.needsUpdate = true;
      } else scraps.visible = false;
    },
    /** Everything that would otherwise be made ready in the middle of a flight. */
    warmUp: (): THREE.Object3D[] => [...crafts.slice(0, 2).map((p) => p.model.group), warm, party.mesh, courses.plane.mesh, spot, scraps, pies[0].mesh, canopy.group, catLook, catBeam],
    /** Testing: straight into an aircraft at its place. */
    test(craft: Craft) {
      const p = crafts.find((c) => c.home.craft === craft)!;
      foot.spawn(p.x, p.y, p.z, p.heading);
      board(p);
    },
    get cat() {
      return cat;
    },
    get run() {
      return run;
    },
    crafts,
  };
}
const m4 = new THREE.Matrix4(), eu = new THREE.Euler(), v3 = new THREE.Vector3();
