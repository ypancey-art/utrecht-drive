// Getting out and walking about, the parked cars and bicycles you can borrow, and the one button
// for whatever is nearest.
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { t } from '../i18n';
import type { Car, DriveInput } from '../game/car';
import { BICYCLE, carById } from '../game/cars';
import { Walker, EYE, type Traffic } from '../game/walker';
import { parkingBays, bikeSpots, type Bay, type BikeSpot } from '../game/parked';
import type { MapData } from '../game/mapData';
import type { RoadGrid } from '../game/scenery';
import { railCar } from '../art/railCar';
import { buildCarModel, disposeCarModel, type CarModel } from '../art/carModels';
import { groundOffset } from '../game/car';
import { makeHero } from '../art/peopleMeshes';
import { sound } from '../audio/sound';
import { isKey } from '../game/keys';
import { button, toast, isOpen } from './ui';

/** Something the button can do here: how far away it is, what it says and what happens. */
export interface Option { d: number; label: string; act: () => void }

/** Takes over the walker for a moment (slide, swing…); returns false when finished. */
export type Script = (dt: number, walker: Walker, input: DriveInput) => boolean;
/** What the button does while such a ride goes on (jumping off a swing). */
export type ScriptAction = { label: string; act: () => void } | null;

interface Deps {
  scene: THREE.Scene;
  world: RAPIER.World;
  map: MapData;
  grid: RoadGrid;
  water: { contains(x: number, z: number): boolean };
  car: () => Car;
  /** The player's vehicle is a bicycle. */
  isBicycle: () => boolean;
  /** Drive off in a parked car or bicycle (it stands where the player's car is put). */
  borrow: (id: string, paint: number, bay: Bay, y?: number) => void;
  /** Walking started or stopped. */
  changed: () => void;
  /** How many parked cars (and bicycles) to keep around. */
  max: number;
}

const PARKABLE = ['compact', 'hatch', 'sedan', 'wagon', 'suv', 'minivan', 'coupe', 'scooter'];

export function onFoot({ scene, world, map, grid, water, car, isBicycle, borrow, changed, max }: Deps) {
  const wet = (x: number, z: number) => water.contains(x, z);
  const bays = parkingBays(map, grid, wet);
  const spots = bikeSpots(map, grid, wet);
  const parked = new Map<Bay, { id: string; paint: number; look: ReturnType<typeof railCar>; body: RAPIER.RigidBody }>();
  const taken = new Set<Bay | BikeSpot>(); // borrowed from: stays empty until you are far away
  const bikes = new Map<BikeSpot, { model: CarModel; paint: number; y: number; left: boolean }>();
  const providers: ((w: Walker) => Option | null)[] = [];
  let walker: Walker | null = null;
  let hero: ReturnType<typeof makeHero> | null = null;
  let script: Script | null = null;
  let scriptAction: ScriptAction = null;
  let held = 0, sweep = 0, canGetOut = false, first = true;
  let option: Option | null = null;

  const btn = button('', () => {
    btn.blur(); // or the jump key would press it again
    act();
  });
  btn.id = 'foot-btn';
  btn.className = 'hidden';
  document.body.append(btn);
  window.addEventListener('keydown', (e) => {
    if (isKey(e, 'use') && !btn.classList.contains('hidden') && !isOpen()) act();
  });
  let shift = false;
  window.addEventListener('keydown', (e) => e.key === 'Shift' && (shift = true));
  window.addEventListener('keyup', (e) => e.key === 'Shift' && (shift = false));
  window.addEventListener('blur', () => (shift = false));

  function remove(bay: Bay) {
    const p = parked.get(bay)!;
    p.look.dispose();
    world.removeRigidBody(p.body);
    parked.delete(bay);
  }

  function park(bay: Bay) {
    const i = Math.abs(Math.round(bay.x * 7 + bay.z * 13));
    const spec = carById(PARKABLE[i % PARKABLE.length]), d = spec.dims!;
    const paint = spec.colors[i % spec.colors.length];
    const look = railCar(scene, spec.id, paint);
    look.place(bay.x, bay.z, bay.dx, bay.dz);
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(bay.x, look.model.body.position.y, bay.z).setRotation(look.model.body.quaternion));
    world.createCollider(RAPIER.ColliderDesc.cuboid(d.length / 2, 0.4, d.width / 2).setFriction(0.4), body);
    parked.set(bay, { id: spec.id, paint, look, body });
  }

  /** A bicycle standing about. It has no body: you can walk and ride through it. */
  function standBike(spot: BikeSpot, paint: number, y = 0, left = false) {
    const model = buildCarModel(BICYCLE, paint);
    model.seated!(false);
    model.body.position.set(spot.x, y + groundOffset(BICYCLE.dims!.wheelR), spot.z);
    model.body.rotation.y = -spot.heading;
    scene.add(model.body);
    bikes.set(spot, { model, paint, y, left });
  }
  function removeBike(spot: BikeSpot) {
    const b = bikes.get(spot)!;
    scene.remove(b.model.body);
    disposeCarModel(b.model);
    bikes.delete(spot);
  }

  /** Keeps a few cars and bicycles around (x, z); new ones only appear a bit further off. */
  function populate(x: number, z: number, first = false) {
    const far = (b: { x: number; z: number }) => Math.hypot(b.x - x, b.z - z) > 170;
    for (const bay of parked.keys()) if (far(bay)) remove(bay);
    for (const [spot] of bikes) if (far(spot)) removeBike(spot);
    for (const bay of taken) if (far(bay)) taken.delete(bay);
    const fill = <T extends Bay | BikeSpot>(list: T[], have: Map<T, unknown>, count: number, apart: number, near: number, put: (b: T) => void) => {
      if (count >= max) return;
      for (const bay of list) {
        const d = Math.hypot(bay.x - x, bay.z - z);
        if (d > 120 || d < (first ? 6 : near) || have.has(bay) || taken.has(bay)) continue;
        if ([...have.keys()].some((o) => Math.hypot(o.x - bay.x, o.z - bay.z) < apart)) continue;
        put(bay);
        if (++count >= max) return;
      }
    };
    fill(bays, parked, parked.size, 30, 55, park);
    // (Bicycles you left behind don't count towards the few that are kept about.)
    fill(spots, bikes, [...bikes.values()].filter((b) => !b.left).length, 25, 40, (s) => standBike(s, BICYCLE.colors[Math.abs(Math.round(s.x + s.z)) % BICYCLE.colors.length]));
  }

  /** The nearest thing the button can act on. */
  function nearest(w: Walker): Option | null {
    let best: Option | null = null;
    const offer = (o: Option | null) => o && (!best || o.d < best.d) && (best = o);
    if (w.y < 3) {
      for (const [bay, p] of parked)
        offer(within(Math.hypot(bay.x - w.x, bay.z - w.z), 3.5, t('borrow'), () => {
          remove(bay);
          taken.add(bay);
          stop();
          borrow(p.id, p.paint, bay);
          sound.coin();
          toast(t('borrowed'), 3);
        }));
    }
    for (const [spot, b] of bikes)
      if (Math.abs(b.y + EYE - w.y) < 2)
        offer(within(Math.hypot(spot.x - w.x, spot.z - w.z), 2.6, t('takeBike'), () => {
          removeBike(spot);
          taken.add(spot);
          ride(b.paint, spot, b.y);
        }));
    const p = car().body.translation();
    if (Math.abs(p.y - w.y) < 2.5) offer(within(Math.hypot(p.x - w.x, p.z - w.z), 4, t(isBicycle() ? 'getOnBike' : 'getIn'), stop));
    for (const provide of providers) offer(provide(w));
    return best;
  }
  const within = (d: number, reach: number, label: string, act: () => void): Option | null => (d < reach ? { d, label, act } : null);

  /** Onto a bicycle that stands (or is handed over) here. */
  function ride(paint: number, spot: BikeSpot, y = 0) {
    stop();
    borrow(BICYCLE.id, paint, { x: spot.x, z: spot.z, dx: Math.cos(spot.heading), dz: Math.sin(spot.heading) }, y);
    sound.bell();
    toast(t('onBike'), 3);
  }

  function getOut() {
    const c = car(), p = c.body.translation(), r = c.body.rotation();
    const fx = 1 - 2 * (r.y * r.y + r.z * r.z), fz = 2 * (r.x * r.z - r.w * r.y);
    const ground = Math.max(0, p.y - c.wheelR - 0.4);
    // Out of the left door; if there is a wall or water, another side or on the roof.
    const k = c.bike ? 0.55 : 1;
    const sides = [[fz * 2, -fx * 2], [-fz * 2, fx * 2], [-fx * 3.5, -fz * 3.5], [fx * 3.5, fz * 3.5]];
    const spot = sides.map(([a, b]) => [p.x + a * k, ground, p.z + b * k]).find(([x, y, z]) => Walker.fits(world, x, y, z) && !(wet(x, z) && grid.edgeDistance(x, z) > 0.3)) ?? [p.x, p.y + 1, p.z];
    spawn(spot[0], spot[1], spot[2], Math.atan2(fz, fx));
  }

  function spawn(x: number, y: number, z: number, heading: number) {
    stop();
    walker = new Walker(world, x, y, z, heading, water, (a, b) => grid.edgeDistance(a, b) <= 0.3);
    hero = makeHero(scene);
    changed();
  }

  function stop() {
    if (!walker) return;
    walker.dispose();
    hero!.dispose();
    walker = hero = null;
    script = null;
    changed();
  }

  function act() {
    if (!walker) {
      if (canGetOut) getOut();
    } else option?.act();
  }

  return {
    get walker() {
      return walker;
    },
    get hero() {
      return hero;
    },
    get shift() {
      return shift;
    },
    getOut,
    /** Walking, starting at this spot (leaving a house, say). y = feet. */
    spawn,
    /** Back behind the wheel, from wherever you are. */
    stop,
    ride,
    /** Another kind of thing the button can do near the walker. */
    provide: (p: (w: Walker) => Option | null) => providers.push(p),
    /** A slide, swing or other short ride takes over. */
    play(s: Script | null, action: ScriptAction = null, seat: 'swing' | 'slide' | 'sit' | null = null) {
      script = s;
      hero?.seat(seat);
      scriptAction = action;
    },
    get playing() {
      return !!script;
    },
    /** A bicycle left where you got off it. */
    leaveBike(x: number, y: number, z: number, heading: number, paint: number) {
      standBike({ x, z, heading }, paint, y, true);
    },
    /** The walking controls made from the driving keys. */
    step(dt: number, input: DriveInput, cars: Traffic[]) {
      if (!walker) return;
      if (script) {
        if (!script(dt, walker, input)) (script = null), hero?.seat(null);
        return;
      }
      held = input.throttle > 0 ? held + dt : 0;
      walker.dodge(cars);
      // On a touch screen there's no Shift: keep walking and you start to run.
      if (walker.step(dt, { move: input.throttle, turn: input.steer, run: shift || held > 1.2, jump: input.handbrake })) {
        sound.splash();
        toast(t('splashWalk'), 2);
      }
    },
    /** Once per frame. allowed: standing (almost) still where getting out is fine. */
    frame(dt: number, x: number, z: number, allowed: boolean, high = false) {
      canGetOut = allowed;
      if ((sweep -= dt) <= 0 && !high) { // (high in the air nobody needs parked cars)
        populate(x, z, first);
        first = false;
        sweep = 1;
        for (const p of parked.values()) p.look.lod();
        for (const [s, b] of bikes) b.model.body.visible = Math.hypot(s.x - x, s.z - z) < 110;
      }
      let label = '';
      option = null;
      if (walker) {
        hero!.update(dt, walker.x, walker.y - EYE, walker.z, walker.heading, walker.speed, walker.airborne);
        option = script ? (scriptAction && { d: 0, ...scriptAction }) : nearest(walker);
        label = option?.label ?? '';
      } else if (allowed) label = t(isBicycle() ? 'getOffBike' : 'getOut');
      btn.classList.toggle('hidden', !label);
      if (document.body.classList.contains('touch-device')) label = label.replace(' (E)', '');
      if (label && btn.textContent !== label) btn.textContent = label;
    },
    /** What the button says now (for tests). */
    get label() {
      return btn.classList.contains('hidden') ? '' : btn.textContent ?? '';
    },
    /** Where the parked cars stand now. */
    bays: () => [...parked.keys()],
    bikes: () => [...bikes.keys()],
    /** How many cars are parked around right now. */
    get parkedCount() {
      return parked.size;
    },
  };
}
