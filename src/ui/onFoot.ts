// Getting out and walking about, and the parked cars you can borrow.
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { t } from '../i18n';
import type { Car, DriveInput } from '../game/car';
import { carById } from '../game/cars';
import { Walker, EYE, type Traffic } from '../game/walker';
import { parkingBays, type Bay } from '../game/parked';
import type { MapData } from '../game/mapData';
import type { RoadGrid } from '../game/scenery';
import { railCar } from '../art/railCar';
import { makeHero } from '../art/peopleMeshes';
import { sound } from '../audio/sound';
import { button, toast, isOpen } from './ui';

interface Deps {
  scene: THREE.Scene;
  world: RAPIER.World;
  map: MapData;
  grid: RoadGrid;
  water: { contains(x: number, z: number): boolean };
  car: () => Car;
  /** Drive off in a parked car (it stands where the player's car is put). */
  borrow: (id: string, paint: number, bay: Bay) => void;
  /** Walking started or stopped. */
  changed: () => void;
  /** How many parked cars to keep around. */
  max: number;
}

const PARKABLE = ['compact', 'hatch', 'sedan', 'wagon', 'suv', 'minivan', 'coupe', 'scooter'];

export function onFoot({ scene, world, map, grid, water, car, borrow, changed, max }: Deps) {
  const bays = parkingBays(map, grid, (x, z) => water.contains(x, z));
  const parked = new Map<Bay, { id: string; paint: number; look: ReturnType<typeof railCar>; body: RAPIER.RigidBody }>();
  const taken = new Set<Bay>(); // borrowed from: stays empty until you are far away
  let walker: Walker | null = null;
  let hero: ReturnType<typeof makeHero> | null = null;
  let held = 0, sweep = 0, canGetOut = false, first = true;

  const btn = button('', () => {
    btn.blur(); // or the jump key would press it again
    act();
  });
  btn.id = 'foot-btn';
  btn.className = 'hidden';
  document.body.append(btn);
  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyE' && !e.repeat && !btn.classList.contains('hidden') && !isOpen()) act();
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

  /** Keeps a few cars parked around (x, z); new ones only appear a bit further off. */
  function populate(x: number, z: number, first = false) {
    for (const bay of parked.keys()) if (Math.hypot(bay.x - x, bay.z - z) > 170) remove(bay);
    for (const bay of taken) if (Math.hypot(bay.x - x, bay.z - z) > 170) taken.delete(bay);
    if (parked.size >= max) return;
    for (const bay of bays) {
      const d = Math.hypot(bay.x - x, bay.z - z);
      if (d > 120 || d < (first ? 8 : 55) || parked.has(bay) || taken.has(bay)) continue;
      if ([...parked.keys()].some((o) => Math.hypot(o.x - bay.x, o.z - bay.z) < 30)) continue;
      park(bay);
      if (parked.size >= max) return;
    }
  }

  /** The parked car within reach of the walker. */
  const nearby = () => walker && [...parked.keys()].find((b) => Math.hypot(b.x - walker!.x, b.z - walker!.z) < 3.5 && walker!.y < 3);
  const nearOwn = () => {
    const p = car().body.translation();
    return !!walker && Math.hypot(p.x - walker.x, p.z - walker.z) < 4 && Math.abs(p.y - walker.y) < 2.5;
  };

  function getOut() {
    const c = car(), p = c.body.translation(), r = c.body.rotation();
    const fx = 1 - 2 * (r.y * r.y + r.z * r.z), fz = 2 * (r.x * r.z - r.w * r.y);
    const ground = Math.max(0, p.y - c.wheelR - 0.4);
    // Out of the left door; if there is a wall or water, another side or on the roof.
    const spots = [[fz * 2, -fx * 2], [-fz * 2, fx * 2], [-fx * 3.5, -fz * 3.5], [fx * 3.5, fz * 3.5]];
    const spot = spots.map(([a, b]) => [p.x + a, ground, p.z + b]).find(([x, y, z]) => Walker.fits(world, x, y, z) && !(water.contains(x, z) && grid.edgeDistance(x, z) > 0.3)) ?? [p.x, p.y + 1, p.z];
    walker = new Walker(world, spot[0], spot[1], spot[2], Math.atan2(fz, fx), water, (x, z) => grid.edgeDistance(x, z) <= 0.3);
    hero = makeHero(scene);
    changed();
  }

  function stop() {
    if (!walker) return;
    walker.dispose();
    hero!.dispose();
    walker = hero = null;
    changed();
  }

  function act() {
    if (!walker) {
      if (canGetOut) getOut();
      return;
    }
    const bay = nearby();
    if (bay) {
      const p = parked.get(bay)!;
      remove(bay);
      taken.add(bay);
      stop();
      borrow(p.id, p.paint, bay);
      sound.coin();
      toast(t('borrowed'), 3);
    } else if (nearOwn()) stop();
  }

  return {
    get walker() {
      return walker;
    },
    getOut,
    /** Back behind the wheel, from wherever you are. */
    stop,
    /** The walking controls made from the driving keys. */
    step(dt: number, input: DriveInput, cars: Traffic[]) {
      if (!walker) return;
      held = input.throttle > 0 ? held + dt : 0;
      walker.dodge(cars);
      // On a touch screen there's no Shift: keep walking and you start to run.
      if (walker.step(dt, { move: input.throttle, turn: input.steer, run: shift || held > 1.2, jump: input.handbrake })) {
        sound.splash();
        toast(t('splashWalk'), 2);
      }
    },
    /** Once per frame. allowed: standing (almost) still with nothing else going on. */
    frame(dt: number, x: number, z: number, allowed: boolean) {
      canGetOut = allowed;
      if ((sweep -= dt) <= 0) {
        populate(x, z, first);
        first = false;
        sweep = 1;
        for (const p of parked.values()) p.look.lod();
      }
      let label = '';
      if (walker) {
        hero!.update(dt, walker.x, walker.y - EYE, walker.z, walker.heading, walker.speed, walker.airborne);
        label = nearby() ? t('borrow') : nearOwn() ? t('getIn') : '';
      } else if (allowed) label = t('getOut');
      btn.classList.toggle('hidden', !label);
      if (document.body.classList.contains('touch-device')) label = label.replace(' (E)', '');
      if (label && btn.textContent !== label) btn.textContent = label;
    },
    /** Where the parked cars stand now. */
    bays: () => [...parked.keys()],
    /** How many cars are parked around right now. */
    get parkedCount() {
      return parked.size;
    },
  };
}
