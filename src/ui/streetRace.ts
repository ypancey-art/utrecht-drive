// Street races: the start flags in the city, the opponents you see, countdown, place and finish.
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { t, type TextKey } from '../i18n';
import type { Car, DriveInput } from '../game/car';
import { carById } from '../game/cars';
import type { Progress } from '../game/progress';
import type { RoadGraph } from '../game/roadGraph';
import { ROUTES, StreetRace, along, buildRoute, finishStreetRace, type Path } from '../game/streetRace';
import { beam } from '../art/markers';
import { emoji } from '../art/jobMeshes';
import { railCar } from '../art/railCar';
import { sound } from '../audio/sound';
import { h, button, dialog, toast } from './ui';

interface Deps {
  scene: THREE.Scene;
  world: RAPIER.World;
  graph: RoadGraph;
  progress: Progress;
  car: () => Car;
  save: () => void;
  flow: (fn: () => Promise<void>) => void;
  onStart: () => void;
  onEnd: () => void;
  addSpot: (x: number, z: number, icon: string) => void;
}

const OPPONENTS: [string, number][] = [['hatch', 0xd8413a], ['coupe', 0x2f7fd8], ['sedan', 0x43a75b]];
export const PLACES = ['', '🥇', '🥈', '🥉', '4'];
const routeName = (i: number) => t(`street_${ROUTES[i].id}` as TextKey);

export function streetRaces({ scene, world, graph, progress, car, save, flow, onStart, onEnd, addSpot }: Deps) {
  const paths: Path[] = ROUTES.map((r) => buildRoute(graph, r));
  const markers = new THREE.Group();
  scene.add(markers);
  const spots = paths.map((path, i) => {
    const at = along(path, 1, 0);
    const g = beam('start', 6);
    const e = emoji(ROUTES[i].icon, 3);
    e.position.y = 5;
    g.add(e);
    g.position.set(at.x, 0, at.z);
    markers.add(g);
    addSpot(at.x, at.z, '🏁');
    return at;
  });
  // Arrows on the road, showing the way ahead.
  const arrowGeo = new THREE.ConeGeometry(0.8, 2, 3).rotateZ(-Math.PI / 2).scale(1, 0.1, 1);
  const arrows = new THREE.InstancedMesh(arrowGeo, new THREE.MeshBasicMaterial({ color: 0x35d07f }), 8);
  arrows.visible = false;
  arrows.frustumCulled = false;
  scene.add(arrows);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), at = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);

  let race: StreetRace | null = null;
  let field: { look: ReturnType<typeof railCar>; body: RAPIER.RigidBody }[] = [];
  let countdown = 0, asked = -1, done = false;
  const clock = h('span', {}), big = h('div', { id: 'street-count', class: 'count' });
  const hud = h('div', { id: 'street-race', class: 'race-hud hidden' }, clock, button('✖', () => quit()));
  document.body.append(hud, big);

  function clear() {
    for (const o of field) {
      o.look.dispose();
      world.removeRigidBody(o.body);
    }
    field = [];
    race = null;
    arrows.visible = false;
    markers.visible = true;
    hud.classList.add('hidden');
    big.textContent = '';
  }

  function quit() {
    if (!race) return;
    asked = race.index; // not asked again until you have driven away
    clear();
    onEnd();
  }

  function start(i: number) {
    clear();
    onStart();
    race = new StreetRace(i, paths[i]);
    done = false;
    countdown = 3;
    markers.visible = false;
    hud.classList.remove('hidden');
    const s = race.start;
    car().stopSinking();
    car().place(s.x, s.z, s.dx, s.dz);
    field = race.racers.map((r, k) => {
      const [id, paint] = OPPONENTS[k], d = carById(id).dims!;
      const look = railCar(scene, id, paint);
      look.place(r.x, r.z, r.dx, r.dz);
      const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(r.x, look.model.body.position.y, r.z).setRotation(look.model.body.quaternion));
      world.createCollider(RAPIER.ColliderDesc.cuboid(d.length / 2, 0.4, d.width / 2).setFriction(0.2), body);
      return { look, body };
    });
  }

  const offer = (i: number) =>
    flow(async () => {
      const best = progress.raceBest[i];
      const go = await dialog(`${routeName(i)} ${'★'.repeat(i + 1)}`, best ? t('streetBest', { p: PLACES[best] }) : t('streetNew', { n: ROUTES[i].coins }),
        [{ label: t('notNow'), value: false }, { label: t('start'), value: true, primary: true }]);
      if (go) start(i);
    });

  const finish = () =>
    flow(async () => {
      const i = race!.index, place = race!.place, coins = finishStreetRace(progress, i, place);
      done = true;
      save();
      if (coins) sound.coin();
      const again = await dialog(`🏁 ${PLACES[place]} ${t(`place_${place}` as TextKey)}`, coins ? t('raceCoins', { n: coins }) : t('streetTry'),
        [{ label: t('raceStreet'), value: false }, { label: t('raceAgain'), value: true, primary: true }]);
      if (again) start(i);
      else quit();
    });

  return {
    get racing() {
      return !!race;
    },
    stop: quit,
    spot: (i: number): [number, number] => [spots[i].x, spots[i].z],
    /** The R key: back onto the route where you were. */
    reset() {
      if (!race) return;
      const p = along(race.path, race.s, 1);
      car().stopSinking();
      car().place(p.x, p.z, p.dx, p.dz);
    },
    test: (i: number) => start(Math.max(0, Math.min(ROUTES.length - 1, i))),
    controls: (input: DriveInput): DriveInput => (race && countdown > 0 ? { throttle: 0, steer: 0, handbrake: true } : input),
    step(dt: number) {
      if (!race) return;
      if (countdown > 0) {
        countdown -= dt;
        return;
      }
      const p = car().body.translation();
      if (race.step(dt, p.x, p.z) && !done) finish();
      race.racers.forEach((r, k) => {
        const { look, body } = field[k];
        look.place(r.x, r.z, r.dx, r.dz, r.speed, dt);
        body.setNextKinematicTranslation(look.model.body.position);
        body.setNextKinematicRotation(look.model.body.quaternion);
      });
    },
    /** Where the arrow should point while racing. */
    target(): [number, number] | null {
      if (!race) return null;
      const p = along(race.path, race.s + 40);
      return [p.x, p.z];
    },
    dots: (): [number, number, string, string][] => race?.racers.map((r, k) => [r.x, r.z, `#${OPPONENTS[k][1].toString(16).padStart(6, '0')}`, '']) ?? [],
    frame(free: boolean) {
      if (race) {
        clock.textContent = t('streetPos', { p: race.position });
        const text = countdown > 0 ? String(Math.ceil(countdown)) : race.time < 1 ? t('raceGo') : '';
        if (big.textContent !== text) big.textContent = text;
        arrows.visible = true;
        for (let k = 0; k < arrows.count; k++) {
          const s = Math.floor(race.s / 14 + 1 + k) * 14;
          const p = along(race.path, s);
          q.setFromAxisAngle(up, Math.atan2(-p.dz, p.dx));
          arrows.setMatrixAt(k, m.compose(at.set(p.x, s < race.path.length ? 0.25 : -5, p.z), q, one));
        }
        arrows.instanceMatrix.needsUpdate = true;
        return;
      }
      markers.visible = free;
      const p = car().body.translation();
      spots.forEach((s, i) => {
        const d = Math.hypot(p.x - s.x, p.z - s.z);
        if (asked === i && d > 16) asked = -1;
        if (d < 6 && p.y < 2 && asked !== i && free) {
          asked = i;
          offer(i);
        }
      });
    },
    /** Called when something else needs the road (a toast, not a fine). */
    giveUp() {
      if (!race) return;
      quit();
      toast(t('streetStopped'));
    },
  };
}
