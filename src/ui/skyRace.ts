// Racing on the sky tracks: the start spots in the city, countdown, timer and finish.
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { t } from '../i18n';
import { nearestRoad, type MapData } from '../game/mapData';
import type { Car, DriveInput } from '../game/car';
import type { Progress } from '../game/progress';
import { SKY_SPOTS, Race, skyTrack, skyUnlocked, finishRace, medal } from '../game/skyTracks';
import { addTrackPhysics } from '../game/mapPhysics';
import { buildTrack } from '../art/loopMeshes';
import { beam } from '../art/markers';
import { mergePlain } from '../art/tiles';
import { sound } from '../audio/sound';
import { confetti, h, button, dialog, toast } from './ui';

export const MEDALS = ['', '🥉', '🥈', '🥇'];
export const fmtRace = (s: number) => s.toFixed(1);

interface Deps {
  scene: THREE.Scene;
  world: RAPIER.World;
  map: MapData;
  progress: Progress;
  car: () => Car;
  save: () => void;
  flow: (fn: () => Promise<void>) => void;
  onStart: () => void;
  colliders: Set<number>; // riding a track is not a crash
}

export function skyRaces({ scene, world, map, progress, car, save, flow, onStart, colliders }: Deps) {
  const spots = SKY_SPOTS.map(([x, z]) => nearestRoad(map, x, z, (r) => r.drivable && !r.tunnel && !r.bridge));
  const markers = new THREE.Group();
  scene.add(markers);
  const built = new Set<number>();
  let force = false; // testing: everything open
  const open = (i: number) => force || skyUnlocked(progress, i);

  /** Track meshes and physics are only made once a track is open. */
  function build(i: number) {
    if (built.has(i)) return;
    built.add(i);
    const { track } = skyTrack(i);
    const mesh = buildTrack(track, [], () => false);
    // Blue walls instead of yellow ones.
    const blue = new THREE.MeshLambertMaterial({ color: 0x1f7ae0, side: THREE.DoubleSide });
    mesh.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && (m.material as THREE.MeshLambertMaterial).color?.getHex() === 0xffd21f) m.material = blue;
    });
    scene.add(mergePlain(mesh));
    for (const c of addTrackPhysics(world, [track])) colliders.add(c);
    const b = beam('start', 6);
    b.position.set(spots[i].x, 0, spots[i].z);
    markers.add(b);
  }

  let race: Race | null = null, number = 0, countdown = 0, known = -1, asked = -1;
  const clock = h('span', {}), big = h('div', { id: 'race-count' });
  const hud = h('div', { id: 'race', class: 'hidden' }, clock, button(`✖ ${t('raceQuit')}`, () => quit()));
  const quitButton = hud.querySelector('button')!;
  document.body.append(hud, big);

  function start(i: number) {
    build(i);
    onStart();
    number = i;
    race = new Race(skyTrack(i));
    race.toCheckpoint(car());
    countdown = 3;
    told = false;
    markers.visible = false;
    quitButton.textContent = `✖ ${t('raceQuit')}`;
    hud.classList.remove('hidden');
  }

  /** Back to the street. */
  function quit() {
    if (!race) return;
    race = null;
    car().limit = null;
    const s = spots[number];
    car().place(s.x, s.z, s.dirX, s.dirZ);
    asked = number; // don't ask again until you have driven away
    markers.visible = true;
    hud.classList.add('hidden');
    big.textContent = '';
  }

  const offer = (i: number) =>
    flow(async () => {
      const best = progress.skyBest[i];
      const go = await dialog(t('raceAsk', { n: i + 1 }), best ? t('raceBest', { s: fmtRace(best), m: MEDALS[medal(i, best)] }) : t('raceNew'),
        [{ label: t('notNow'), value: false }, { label: t('start'), value: true, primary: true }]);
      if (go) start(i);
    });

  let told = false; // the result has been shown
  const finish = (time: number) =>
    flow(async () => {
      told = true;
      const i = number, coins = finishRace(progress, i, time), m = medal(i, time);
      save();
      sound.fanfare();
      confetti();
      const again = await dialog(`🏁 ${fmtRace(time)} s ${MEDALS[m]}`, coins ? t('raceCoins', { n: coins }) : t('raceWell'),
        [{ label: t('raceStreet'), value: false }, { label: t('raceAgain'), value: true, primary: true }]);
      if (again) start(i);
      else quit();
    });

  return {
    get racing() {
      return !!race;
    },
    spot: (i: number): [number, number] => [spots[i].x, spots[i].z],
    /** The R key: back to the last checkpoint. */
    reset: () => race?.toCheckpoint(car()),
    /** Testing: open everything and start track i straight away. */
    test(i: number) {
      force = true;
      start(i);
    },
    /** The car's controls while racing: held still during the countdown and after the finish. */
    controls: (input: DriveInput): DriveInput => (race && (countdown > 0 || race.done) ? { throttle: 0, steer: 0, handbrake: true } : input),
    step(dt: number) {
      if (!race || race.done) return;
      if (countdown > 0) {
        countdown -= dt;
        return;
      }
      race.step(car(), dt);
    },
    frame(busy: boolean) {
      // A track that has just opened: say so and put up its start spot.
      const count = [0, 1, 2].filter(open).length;
      if (count !== known) {
        for (let i = 0; i < 3; i++) if (open(i)) build(i);
        if (known >= 0 && count > known) {
          toast(t('raceUnlocked'), 5);
          sound.coin();
        }
        known = count;
      }
      if (race) {
        if (race.done && !told) finish(race.time); // (flow() skips it while another dialog is open: try again)
        clock.textContent = `⏱ ${fmtRace(race.time)} s`;
        const text = countdown > 0 ? String(Math.ceil(countdown)) : race.time > 0 && race.time < 1 ? t('raceGo') : '';
        if (big.textContent !== text) big.textContent = text;
        return;
      }
      const p = car().body.translation();
      for (let i = 0; i < 3; i++) {
        if (!built.has(i)) continue;
        const d = Math.hypot(p.x - spots[i].x, p.z - spots[i].z);
        if (asked === i && d > 16) asked = -1;
        if (d < 6 && p.y < 2 && asked !== i && !busy) {
          asked = i;
          offer(i);
        }
      }
    },
  };
}
