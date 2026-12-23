import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { makeWorld } from './game/makeWorld';
import { loadMap, nearestRoad } from './game/mapData';
import { buildMapPhysics, addHedgePhysics, addRampPhysics, addLoopPhysics, addTrackPhysics } from './game/mapPhysics';
import { buildLoops, buildTrack } from './art/loopMeshes';
import { buildCatalogue, type BuildItem } from './game/builder';
import { openBuilder } from './ui/builder';
import { buildRamps, rampHulls } from './art/rampMeshes';
import { buildEdgeWall } from './art/edgeWall';
import { Car, groundOffset } from './game/car';
import { Input } from './game/input';
import { placeScenery } from './game/scenery';
import { WaterMap } from './game/water';
import { mapGround, setSafeGround } from './game/bike';
import { Tumbler } from './art/tumble';
import { buildDyke } from './game/railway';
import { placePlaygrounds, trampolines } from './game/playgrounds';
import { buildPlaygrounds } from './art/playgroundMeshes';
import { RoadGraph } from './game/roadGraph';
import { Police, STAR_LEVELS } from './game/police';
import { sound } from './audio/sound';
import { mergePlain, tileStatic } from './art/tiles';
import { decorSteps } from './game/decor';
import { buildDecor } from './art/decorMeshes';
import { applyStreetLooks } from './game/streetLooks';
import { People } from './game/people';
import { strollGraph } from './game/pavements';
import { gatherPeople } from './game/gatherings';
import { Doors } from './game/doors';
import { makePersonVisual, makeCrashFx } from './art/peopleMeshes';
import { Traffic } from './game/traffic';
import { buildMissions, MissionRunner, MISSION_SIZE, REACH_RADIUS } from './game/missions';
import { CARS, BICYCLE, POLICE, carById, upgradedStats, armourFactor } from './game/cars';
import { GRADES, loadProgress, saveProgress, upgradesFor } from './game/progress';
import { buildMapMeshes, bridgeSegments } from './art/mapMeshes';
import { buildTrees, buildLamps, buildGreenery } from './art/sceneryMeshes';
import { shadowMaterials } from './art/shadowMaterials';
import { buildCarModel, loadCarAssets, disposeCarModel, type CarModel } from './art/carModels';
import { viewer, distToViewer, shadowSwitch, CAR_HIDE, CAR_SHADOW, specks } from './art/lod';
import { beam } from './art/markers';
import { bakeShadows, buildSky, installToneCurve, look, SUN_DIR } from './art/look';
import { t, getLang, setLang, onLangChange, gradeName } from './i18n';
import { confetti, isOpen, mathGate, dialog, toast } from './ui/ui';
import { chooseCharacter, keyScreen, startScreen, tiles, type Tile } from './ui/menu';
import { skyUnlocked } from './game/skyTracks';
import { openMap, type Place } from './ui/bigMap';
import { KEYS, isKey, shortcut, type KeyId, type Situation } from './game/keys';
import { openGarage } from './ui/garage';
import { openAlbum } from './ui/album';
import { skyRaces } from './ui/skyRace';
import { streetRaces } from './ui/streetRace';
import { streetLife } from './ui/streetLife';
import { onFoot } from './ui/onFoot';
import { talking } from './ui/talk';
import { pieFight } from './ui/pieFight';
import { SUPER, playFun } from './ui/playFun';
import { indoors } from './ui/indoors';
import { partyGames } from './ui/partyGames';
import { flying, CRAFT_ICON, RING_MEDALS, ringMedal } from './ui/flying';
import { CRAFTS, type Craft } from './game/flight';
import { BALLOONS, COURSES, PHOTOS, TARGETS } from './game/flyPlaces';
import type { Msg } from './game/party';
import { Walker } from './game/walker';
import { Doorways, SHOPS } from './game/interiors';
import { shopIcon } from './art/doorMeshes';
import { makeTrail } from './art/wardrobeMeshes';
import { garment, wearCode } from './game/wardrobe';
import { characterCode } from './game/characters';
import { Cycling } from './game/cycling';
import { EYE } from './game/walker';
import { activities, type Loan } from './ui/activities';
import { JOB_KINDS, JOB_ICONS, type JobKind } from './game/jobs';
import { EGGS, FLIP_METRES, HATCH_METRES, addMetres, collect, hatching, touches } from './game/eggs';
import { buildEggs, makeRider } from './art/eggMeshes';
import { Minimap } from './ui/minimap';
import { Room, type PlayerInfo, type MyInfo } from './net/room';
import { RemotePlayers, playerColor } from './game/remotePlayers';
import { togetherScreen } from './ui/together';
import { randomNick, validNick, nickName, type Nick } from './game/nicknames';
import { Stunts } from './game/stunts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const loadingEl = $('loading');
const speedEl = $('speed-value');
const streetEl = $('street');
const hintEl = $('hint');
const langBtn = $<HTMLButtonElement>('lang');
const coinsEl = $('coins');
const pointsEl = $('points');
const recordEl = $('record');
const stuntEl = $('stunt');
const missionEl = $('mission');
const missionTitleEl = $('mission-title');
const missionTimerEl = $('mission-timer');
const wantedEl = $('wanted');
const starsEl = $('stars');
const meterEl = $('meter-fill');
const arrowEl = $('arrow');
const needleEl = arrowEl.querySelector('.needle') as HTMLElement;
const arrowDistEl = $('arrow-dist');

function applyTexts() {
  loadingEl.textContent = t('loading');
  hintEl.textContent = t('hintKeys');
  langBtn.textContent = t('otherLang');
}
applyTexts();
onLangChange(applyTexts);
document.documentElement.lang = getLang();
langBtn.addEventListener('click', () => setLang(getLang() === 'nl' ? 'en' : 'nl'));

const fmtTime = (s: number) => `${Math.floor(s / 60)}:${String(Math.max(0, Math.floor(s % 60))).padStart(2, '0')}`;

/** Moves a car model to match its physics body (body, wheels, steering, spin, fade). */
const _q = new THREE.Quaternion(), _wq = new THREE.Quaternion(), _sq = new THREE.Quaternion(), _v = new THREE.Vector3();
const _e = new THREE.Euler(), Z = new THREE.Vector3(0, 0, -1);
function syncModel(model: CarModel, car: Car, dt = 1 / 60) {
  const p = car.body.translation(), r = car.body.rotation();
  _q.set(r.x, r.y, r.z, r.w);
  model.body.position.set(p.x, p.y, p.z);
  model.body.quaternion.copy(_q);
  model.wheels.forEach((w, i) => {
    const s = car.wheelState(i);
    const z = s.z + Math.sign(s.z) * model.wheelOutset;
    w.position.copy(_v.set(s.x, s.y, z).applyQuaternion(_q).add(model.body.position));
    _wq.setFromEuler(_e.set(0, s.steering, 0));
    w.quaternion.copy(_q).multiply(_wq).multiply(_sq.setFromAxisAngle(Z, s.rotation));
  });
  model.animate?.(car.speed, car.wheelState(0).steering, dt, car.ride ?? undefined);
  model.setOpacity(car.sinking ? Math.max(0, Math.min(1, 1 - (car.sinking - 1.6) / 1.4)) : 1);
}

/** Startup timing (shown in the console as "startup"). */
const marks: [string, number][] = [];
let markT = performance.now();
const mark = (name: string) => {
  const now = performance.now();
  marks.push([name, Math.round(now - markT)]);
  markT = now;
};

async function start() {
  const [, map] = await Promise.all([RAPIER.init(), loadMap(), loadCarAssets([...CARS, POLICE])]);
  mark('load files');
  const progress = loadProgress();
  const save = () => {
    saveProgress(progress);
    coinsEl.textContent = `🪙 ${progress.coins}`;
    pointsEl.textContent = `⚡ ${progress.points}`;
    recordEl.textContent = `🏁 ${progress.topSpeed}`;
  };
  save();

  // --- Rendering ---
  const canvas = $<HTMLCanvasElement>('game');
  const isTouch = document.body.classList.contains('touch-device') || navigator.maxTouchPoints > 0;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !isTouch, stencil: true });
  // Retina screens: 1.5x is sharp enough and draws ~45% fewer pixels than 2x.
  let pixelRatio = Math.min(window.devicePixelRatio, 1.5);
  renderer.setPixelRatio(pixelRatio);
  renderer.debug.checkShaderErrors = import.meta.env.DEV; // (asking makes the game wait for the graphics card)
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  shadowMaterials();
  installToneCurve();
  renderer.toneMapping = THREE.CustomToneMapping;
  renderer.toneMappingExposure = look.exposure;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, 1, 0.5, 760); // nothing beyond the fog is drawn
  const sky = buildSky(scene, renderer);
  const { sun } = sky;
  sun.castShadow = true;
  // Hidden people, cars and pies stay where they are: no need to work out where all their parts are.
  scene.updateMatrixWorld = (force) => {
    for (const o of scene.children) if (o.visible) o.updateMatrixWorld(force);
  };
  // Weaker machines (phones, 2-4 core laptops) get a smaller shadow map.
  const weak = isTouch || (navigator.hardwareConcurrency ?? 8) <= 4;
  sun.shadow.mapSize.set(weak ? 1024 : 2048, weak ? 1024 : 2048);
  // Shadows are redrawn every other frame (30 times a second is plenty for them).
  renderer.shadowMap.autoUpdate = false;
  Object.assign(sun.shadow.camera, { left: -60, right: 60, top: 60, bottom: -60, near: 1, far: 300 });
  scene.add(sun, sun.target);

  const dyke = buildDyke(map); // first: opens the road tunnels under the railway
  mark('dyke');
  applyStreetLooks(map);
  mark('street looks');
  const scenery = placeScenery(map);
  mark('scenery');
  const water = new WaterMap(map);
  mark('water map');
  const play = placePlaygrounds(map);
  // Everything that never moves, split into 200 m tiles so only what is in view gets drawn.
  const statics = new THREE.Group();
  // Ramps and loops with a `build` id only appear once built in the city builder.
  const freeRamps = (map.ramps ?? []).filter((r) => !r.build), freeLoops = (map.loops ?? []).filter((l) => !l.build);
  statics.add(buildPlaygrounds(play.items, play.areas));
  mark('playgrounds');
  const decks = bridgeSegments(map, water, scenery.grid); // once: used for the meshes and the physics
  mark('bridge segments');
  const mask = bakeShadows(map, scenery.trees, 2048);
  mark('city shadows');
  statics.add(buildMapMeshes(map, scenery.grid, water, dyke, decks, mask));
  mark('map meshes');
  const trees = buildTrees(scenery.trees);
  statics.add(trees, buildLamps(scenery.lamps));
  statics.add(buildGreenery(map.hedges ?? [], map.shrubs ?? []), buildRamps(freeRamps), buildLoops(freeLoops));
  mark('trees + greenery');
  mergePlain(statics);
  tileStatic(statics);
  mark('tiles');
  scene.add(statics);
  // Nothing in here ever moves: no need to walk through it all in every frame.
  statics.updateMatrixWorld(true);
  statics.updateMatrixWorld = () => {};
  // Flowers, gnomes, bunting, murals, balloons: nothing you can bump into. Fewer on weak devices.
  const decor = buildDecor(decorSteps(map, scenery.grid, scenery.trees, water, weak ? 0.6 : 1), weak);
  scene.add(decor.group);

  // Let the graphics card get its programs ready while we go on with the rest.
  const warmUp = (...things: THREE.Object3D[]) => {
    for (const o of things) renderer.compile(o, camera, scene);
    renderer.getContext().flush();
  };
  renderer.compile(scene, camera);
  renderer.getContext().flush();
  mark('shaders asked for');

  // --- Physics & world logic ---
  const world = makeWorld();
  const events = new RAPIER.EventQueue(true);
  water.setBridges(decks);
  mark('bridges');
  buildMapPhysics(world, map, scenery.trees, dyke, play);
  addHedgePhysics(world, map.hedges ?? []);
  addRampPhysics(world, freeRamps.flatMap(rampHulls));
  const loopColliders = addLoopPhysics(world, freeLoops);
  // Things built in the city builder: added to the scene and the physics (also later, when built).
  scene.add(buildEdgeWall());
  setSafeGround(mapGround(map, water, scenery.grid)); // where a fallen bike may be put back
  const postOk = (x: number, z: number) => scenery.grid.edgeDistance(x, z) > 1.2;
  const addBuilt = (id: string) => {
    const ramps = (map.ramps ?? []).filter((r) => r.build === id), loops = (map.loops ?? []).filter((l) => l.build === id);
    const tracks = (map.tracks ?? []).filter((t) => t.id === id);
    if (ramps.length) {
      scene.add(mergePlain(buildRamps(ramps)));
      addRampPhysics(world, ramps.flatMap(rampHulls));
    }
    if (loops.length) {
      scene.add(mergePlain(buildLoops(loops)));
      for (const h of addLoopPhysics(world, loops)) loopColliders.add(h);
    }
    for (const t of tracks) {
      scene.add(mergePlain(buildTrack(t, map.buildings, postOk)));
      for (const h of addTrackPhysics(world, [t], postOk)) loopColliders.add(h);
    }
  };
  // Free tracks are there from the start; the others once built.
  const shown = [...(map.tracks ?? []).filter((t) => t.free).map((t) => t.id), ...progress.built];
  for (const id of shown) addBuilt(id);
  const minimap = new Minimap(map);
  minimap.addRamps(freeRamps);
  minimap.addLoops(freeLoops);
  document.body.appendChild(minimap.el);
  for (const id of shown) addToMinimap(id);
  function addToMinimap(id: string) {
    minimap.addRamps((map.ramps ?? []).filter((r) => r.build === id));
    minimap.addLoops((map.loops ?? []).filter((l) => l.build === id));
    minimap.addTracks((map.tracks ?? []).filter((t) => t.id === id));
  }
  const catalogue = buildCatalogue(map);
  mark('physics');
  const graph = new RoadGraph(map);

  // --- Playing together (see src/net/room.ts) ---
  let room: Room | null = null;
  const remotes = new RemotePlayers(scene, world);
  let nick: Nick = randomNick();
  try {
    const saved = JSON.parse(localStorage.getItem('nick2') ?? 'null');
    if (validNick(saved)) nick = saved;
  } catch {
    /* storage unavailable */
  }
  let foot: ReturnType<typeof onFoot> | null = null;
  let air: ReturnType<typeof flying> | null = null;
  const myInfo = (): MyInfo => {
    // On foot: newer games draw a person, older ones show a scooter.
    if (foot?.walker) return { nick, car: 'scooter', paint: 0, foot: true, fly: air?.code || undefined, wear: wearCode(progress.wear), who: characterCode(progress.who) };
    // On a bicycle: older games show a scooter.
    if (loan?.id === 'bicycle') return { nick, car: 'scooter', paint: loan.paint, bike: true, wear: wearCode(progress.wear), who: characterCode(progress.who) };
    const spec = carById(progress.carId);
    if (loan) return { nick, car: loan.id, paint: loan.paint };
    return { nick, car: spec.id, paint: spec.colors[upgradesFor(progress, spec.id).paint] ?? 0 };
  };

  // --- Player car (rebuilt when changing car or upgrades in the garage) ---
  let car!: Car;
  let model!: CarModel;
  // What rides on the roof: the egg that is hatching, or else the chosen animal.
  let rider: THREE.Object3D | null = null, roofY = 1;
  // A job vehicle on loan (never saved: after a reload you have your own car).
  let loan: Loan | null = null;
  let borrowed = false; // the loan is a parked car you took
  let talk: ReturnType<typeof talking> | null = null;
  let party: ReturnType<typeof pieFight> | null = null;
  let house: ReturnType<typeof indoors> | null = null;
  let games: ReturnType<typeof partyGames> | null = null;
  let dressedHero: unknown = null; // the walking figure that has your clothes on
  let shoeWalk = 0;
  const cycling = new Cycling();
  let built = { id: '', paint: 0 }; // what the player's vehicle is now
  const onBicycle = () => built.id === 'bicycle';
  let cargo: THREE.Object3D | null = null; // getaway loot: where the animal usually sits
  function showRider() {
    rider?.removeFromParent();
    rider = null;
    if (loan || cargo) return;
    rider = makeRider(hatching(progress)?.rarity ?? null, progress.rider);
    if (!rider) return;
    if (!model.mount) rider.position.set(-0.2, roofY, 0);
    (model.mount ?? model.body).add(rider);
  }
  const buildPlayer = () => {
    const spec = carById(loan?.id ?? progress.carId);
    const up = loan ? { engine: 1, tires: 1, armour: 0, paint: 0 } : upgradesFor(progress, spec.id);
    let pose: { x: number; z: number; dx: number; dz: number } | null = null;
    if (car) {
      const p = car.body.translation(), r = car.body.rotation();
      pose = { x: p.x, z: p.z, dx: 1 - 2 * (r.y * r.y + r.z * r.z), dz: 2 * (r.x * r.z - r.w * r.y) };
      // A bicycle you swap for something else stays where it is.
      if (onBicycle()) foot?.leaveBike(p.x, Math.max(0, p.y - groundOffset(car.wheelR)), p.z, Math.atan2(pose.dz, pose.dx), built.paint);
      car.dispose();
      rider?.removeFromParent(); // its materials are shared
      scene.remove(model.body, ...model.wheels);
      disposeCarModel(model);
    }
    car = new Car(world, upgradedStats(spec, up), spec.dims!);
    built = { id: spec.id, paint: loan?.paint ?? spec.colors[up.paint] ?? 0 };
    model = buildCarModel(spec, built.paint);
    model.dress?.(progress.wear, progress.who);
    scene.add(model.body, ...model.wheels);
    if (pose) car.place(pose.x, pose.z, pose.dx, pose.dz);
    roofY = spec.dims!.height - groundOffset(spec.dims!.wheelR);
    rider = null;
    showRider();
    room?.setInfo(myInfo());
  };
  const eggs = buildEggs(EGGS);
  const trail = makeTrail(scene);
  let eggHint = 0; // when a driver was last told about a walkers' egg
  scene.add(eggs.mesh);
  buildPlayer();
  warmUp(model.body, ...model.wheels, eggs.mesh);

  const spawn = (fromStation = false) => {
    const station = map.stations[0]?.p ?? [0, 0];
    const p = car.body.translation();
    const from = fromStation ? station : [p.x, p.z];
    const r = nearestRoad(map, from[0], from[1], (r) => r.drivable && r.kind !== 'service');
    if (car.sinking) car.stopSinking();
    car.place(r.x, r.z, r.dirX, r.dirZ);
  };
  spawn(true);

  // Testing aid: ?at=x,z[,heading in degrees] starts the car at a map position.
  const at = new URLSearchParams(location.search).get('at')?.split(',').map(Number);
  if (at && at.length >= 2 && at.every(Number.isFinite)) {
    const a = ((at[2] ?? 0) * Math.PI) / 180;
    car.place(at[0], at[1], Math.cos(a), Math.sin(a));
  }

  // --- Police ---
  const police = new Police(world, graph, POLICE, () => {
    const m = buildCarModel(POLICE, POLICE.colors[0], { police: true });
    scene.add(m.body, ...m.wheels);
    return {
      sync: (c, time) => {
        syncModel(m, c);
        m.flash?.(time);
      },
      dispose: () => {
        scene.remove(m.body, ...m.wheels);
        disposeCarModel(m);
      },
    };
  });
  // More police cars joining is shown by the stars and heard by the sirens: no pop-up.
  police.inWater = (x, z) => water.contains(x, z) && scenery.grid.edgeDistance(x, z) > 0.3;

  // --- Traffic ---
  const lastHit = new Map<number, number>(); // traffic collider -> time of the last accident
  const traffic = new Traffic(world, new RoadGraph(map, true), CARS.filter((c) => !c.premium && !c.bike), (spec, color) => {
    const m = buildCarModel(spec, color);
    scene.add(m.body, ...m.wheels);
    const shadows = shadowSwitch([m.body, ...m.wheels]);
    return {
      sync: (c) => {
        // Far away: hidden; further than CAR_SHADOW: no shadow (saves draw calls in both passes).
        const p = c.body.translation(), d = distToViewer(p.x, p.z);
        const show = d < CAR_HIDE;
        m.body.visible = show;
        for (const w of m.wheels) w.visible = show;
        if (!show) return;
        shadows(d < CAR_SHADOW);
        syncModel(m, c);
      },
      dispose: () => {
        scene.remove(m.body, ...m.wheels);
        disposeCarModel(m);
      },
    };
  }, isTouch ? 8 : 14);

  // --- Pedestrians and cyclists ---
  const doors = new Doors(map, water);
  const walkGraph = new RoadGraph(map, false, (r) => !r.tunnel && ['footway', 'pedestrian', 'path'].includes(r.kind));
  const people = new People(
    strollGraph(map, doors), // footpaths and pavements
    new RoadGraph(map, false, (r) => !r.tunnel && ['cycleway', 'residential', 'living_street'].includes(r.kind), (r) => (r.kind === 'cycleway' ? 1 : 5)),
    (kind) => makePersonVisual(scene, kind),
    isTouch ? 20 : 40,
    (x, z) => doors.near(x, z),
  );
  people.want = isTouch ? 7 : 10;
  people.open = (ax, az, bx, bz) => doors.open(ax, az, bx, bz);
  people.sees = (ax, az, bx, bz) => doors.sees(ax, az, bx, bz);
  const crashFx = makeCrashFx(scene), tumbler = new Tumbler(scene);
  let shake = 0; // camera shake after hitting someone
  people.onHit = (strength, x, z) => {
    if (!jobs?.active && !streetRace?.racing) police.addPersonHit(); // on the job or racing the police leave you alone
    sound.crash(0.5 + strength * 0.5);
    crashFx.burst(x, z, strength);
    shake = Math.max(shake, 0.15 + strength * 0.35);
  };

  // --- Missions ---
  let jobs: ReturnType<typeof activities> | null = null;
  let streetRace: ReturnType<typeof streetRaces> | null = null;
  const runner = new MissionRunner(buildMissions(map));
  const markers = new THREE.Group();
  scene.add(markers);
  const refreshMarkers = () => {
    markers.clear();
    if (runner.active) {
      const tg = runner.target!;
      const b = beam('target', REACH_RADIUS);
      b.position.set(tg[0], 0, tg[1]);
      markers.add(b);
    } else {
      for (const m of jobs?.active ? [] : runner.missions) {
        const b = beam(progress.missionsDone.includes(m.def.id) ? 'done' : 'start', REACH_RADIUS);
        b.position.set(m.start[0], 0, m.start[1]);
        markers.add(b);
      }
      if (guide) {
        const b = beam('target', REACH_RADIUS);
        b.position.set(guide.where[0], 0, guide.where[1]);
        markers.add(b);
      }
    }
  };
  // Something just built (or chosen in the builder): the arrow shows the way there.
  let guide: Pick<BuildItem, 'where'> | null = null;
  refreshMarkers();

  // --- Flows that open screens (driving pauses while a screen is open) ---
  let busy = false;
  const flow = async (fn: () => Promise<void>) => {
    if (busy) return;
    busy = true;
    try {
      await fn();
    } finally {
      busy = false;
    }
  };

  // --- City jobs (ui/activities.ts) ---
  jobs = activities({
    scene, map, graph, world, progress, police, traffic, save, flow, car: () => car, model: () => model,
    onStreet: (x, z) => scenery.grid.edgeDistance(x, z) < 1.5,
    lend: (l) => {
      borrowed = false;
      const stuck = car.sinking > 0 || car.body.translation().y > 2;
      loan = l;
      buildPlayer();
      if (stuck) spawn();
    },
    carry: (loot) => {
      cargo?.removeFromParent();
      cargo = loot;
      if (loot) {
        if (!model.mount) loot.position.set(-0.2, roofY, 0);
        (model.mount ?? model.body).add(loot);
      }
      showRider();
    },
    carVisual: (id, paint) => {
      const m = buildCarModel(carById(id), paint);
      scene.add(m.body, ...m.wheels);
      return {
        model: m,
        sync: (c) => syncModel(m, c),
        dispose: () => {
          scene.remove(m.body, ...m.wheels);
          disposeCarModel(m);
        },
      };
    },
    changed: () => {
      guide = null;
      refreshMarkers();
    },
    addSpot: (x, z, icon) => minimap.addSpot(x, z, icon),
  });

  // --- Sky tracks (ui/skyRace.ts) ---
  const skyRace = skyRaces({
    scene, world, map, progress, car: () => car, save, flow, colliders: loopColliders,
    onStart: () => {
      offBicycle();
      foot?.stop();
      jobs!.stop();
      streetRace?.stop();
      police.clear(true);
      guide = null;
      refreshMarkers();
    },
  });

  // --- Street races (ui/streetRace.ts) ---
  const trafficMax = traffic.max;
  streetRace = streetRaces({
    scene, world, graph, progress, car: () => car, save, flow,
    onStart: () => {
      offBicycle();
      foot?.stop();
      jobs!.stop();
      police.clear(true);
      guide = null;
      refreshMarkers();
      traffic.clear(); // the road is the race track
      traffic.max = 0;
    },
    onEnd: () => (traffic.max = trafficMax),
    addSpot: (x, z, icon) => minimap.addSpot(x, z, icon),
  });
  /** In any race: missions, police and jobs wait. */
  const racing = () => skyRace.racing || streetRace!.racing;

  // --- On foot (ui/onFoot.ts) ---
  foot = onFoot({
    scene, world, map, grid: scenery.grid, water, car: () => car, max: isTouch ? 3 : 6,
    isBicycle: onBicycle,
    borrow: (id, paint, bay, y = 0) => {
      loan = { id, paint };
      borrowed = true;
      buildPlayer();
      car.stopSinking();
      car.place(bay.x, bay.z, bay.dx, bay.dz, y);
    },
    changed: () => {
      document.body.classList.toggle('on-foot', !!foot?.walker);
      room?.setInfo(myInfo());
    },
  });
  /** Your own car again: right where you are. */
  const callCar = () => {
    house?.leave();
    talk?.close();
    loan = null;
    borrowed = false;
    const w = foot!.walker;
    foot!.stop();
    buildPlayer();
    const bp = car.body.translation();
    if (w || bp.y < 3) {
      const at = w ?? bp;
      const r = nearestRoad(map, at.x, at.z, (r) => r.drivable && !r.tunnel);
      car.stopSinking();
      car.place(r.x, r.z, r.dirX, r.dirZ);
    }
  };

  // --- Talking to people and their favours (ui/talk.ts) ---
  talk = talking({
    scene, map, people, walkGraph, water, progress, save, flow,
    standable: (x, z) => Walker.fits(world, x, 0, z),
    walker: () => foot!.walker,
    heroEmote: (name) => foot!.hero?.emote(name),
    free: () => !busy && !jobs!.active && police.stars === 0 && !runner.active && !racing(),
    takeBike: (paint, x, z, heading) => foot!.ride(paint, { x, z, heading }),
    extras: (p) => (p.kind === 'walker' && !talk!.busy ? [{ label: t('pieAsk'), act: () => (talk!.close(), party!.start(p)) }] : []),
  });
  /** A cake stall: the first path spot near each of these places. */
  const stallAt = ([x, z]: [number, number]) => walkGraph.pts[walkGraph.nearest(x, z)];
  const stalls = [map.stations[0]?.p ?? [0, 0], [-258, 290] as [number, number], [-4, 248] as [number, number]].map(stallAt);
  party = pieFight({
    scene, world, people, progress, save,
    walker: () => (air?.busy ? null : foot!.walker),
    heroEmote: (name) => foot!.hero?.emote(name, name === 'throw' ? 0.5 : 2),
    stalls,
    free: () => !busy && !jobs!.active && police.stars === 0 && !runner.active && !racing() && !talk!.busy,
  });
  foot.provide((w) => party!.option(w));
  const funfair = playFun({
    scene, world, items: play.items, trampolines: trampolines(play),
    play: (s, action, seat) => foot!.play(s, action, seat),
    heroEmote: (name) => foot!.hero?.emote(name),
    coins: (n) => {
      progress.coins += n;
      save();
    },
  });
  foot.provide((w) => funfair.option(w));
  house = indoors({
    scene, doorways: new Doorways(map, doors, walkGraph.pts, (x, z) => !Walker.fits(world, x, 0, z)), progress, save, flow,
    walker: () => foot!.walker,
    allowed: () => !jobs!.active && police.stars === 0 && !runner.active && !racing() && !party!.busy && !games?.busy,
    parcel: ([x, z]) => {
      // They come to the door with you.
      const p = people.placeAt('walker', x, z, 0);
      talk!.cancel();
      talk!.ask(p, 'parcel');
    },
    pies: () => party!.take(),
    dressed: () => {
      dressedHero = null;
      model.dress?.(progress.wear, progress.who);
      room?.setInfo(myInfo());
    },
  });
  foot.provide((w) => house!.option(w));
  const freeForGames = () => !jobs!.active && police.stars === 0 && !runner.active && !racing();
  games = partyGames({
    scene, world, progress, save,
    walker: () => foot!.walker,
    free: () => freeForGames() && !occupied(),
    ready: () => {
      if (!freeForGames()) return false;
      house!.leave();
      talk!.cancel();
      party!.stop();
      if (!foot!.walker) {
        if (Math.abs(car.speed) > 8 || car.sinking || car.body.translation().y > 3.5) return false;
        foot!.getOut();
      }
      return true;
    },
    send: (m) => room?.sendGame(m),
    myId: () => room?.myId ?? null,
    where: (id) => remotes.where(id),
    nameOf: (id) => remotes.nameOf(id) ?? '?',
    hide: (ids) => (remotes.hidden = ids),
    heroEmote: (name) => foot!.hero?.emote(name, name === 'throw' ? 0.5 : 2),
  });
  gatherPeople(people, {
    stalls, station: map.stations[0]?.p, shops: SHOPS.map((_, i) => house!.shopAt(i)), play: play.items,
    standable: (x, z) => doors.offRoad(x, z, 0.4) && Walker.fits(world, x, 0, z), node: (x, z) => people.placeNear(x, z), few: isTouch,
  });
  SHOPS.forEach((_, i) => {
    const at = house!.shopAt(i);
    if (at) minimap.addSpot(at[0], at[1], shopIcon(i));
  });
  const fun: [number, number, string][] = [...stalls.map(([x, z]): [number, number, string] => [x, z, '🥧']), ...funfair.tramps.map((p): [number, number, string] => [p.x, p.z, '🤸'])];
  /** On foot the round map also shows what you can do close by: a few of each. */
  const aroundYou = (x: number, z: number) => {
    const few = (list: [number, number, string][], n: number) =>
      list.filter(([a, b]) => Math.hypot(a - x, b - z) < 160).sort((p, q) => Math.hypot(p[0] - x, p[1] - z) - Math.hypot(q[0] - x, q[1] - z)).slice(0, n);
    return [
      ...few(foot!.bikes().map((b): [number, number, string] => [b.x, b.z, '🚲']), 3),
      ...few(fun, 3),
      ...(occupied() ? [] : few(people.list.filter((p) => p.quest && p.down <= 0).map((p): [number, number, string] => [p.x, p.z, '❗']), 3)),
    ];
  };
  /** A favour or a pie fight is going on: nothing else is offered meanwhile. */
  const helping = () => talk!.busy || party!.busy || !!games?.busy;
  const occupied = () => helping() || !!air?.busy;
  foot.provide((w) => talk!.option(w));
  // --- Flying (ui/flying.ts) ---
  const picture = document.createElement('canvas');
  picture.width = 480;
  picture.height = 360;
  air = flying({
    scene, world, paths: walkGraph, roads: graph, water, progress, save, foot,
    allowed: () => !busy && !jobs!.active && police.stars === 0 && !runner.active && !racing() && !helping(),
    reward: (pts) => stunt('stuntSmash', pts),
    bang: (x, y, z) => {
      sound.crash(0.8);
      crashFx.burst(x, z, 0.8, y);
      shake = Math.max(shake, 0.5);
    },
    changed: () => room?.setInfo(myInfo()),
    snap: () => {
      renderer.render(scene, camera);
      const w = canvas.width, h = canvas.height, cut = Math.min(w, (h * 4) / 3), high = (cut * 3) / 4;
      picture.getContext('2d')!.drawImage(canvas, (w - cut) / 2, (h - high) / 2, cut, high, 0, 0, 480, 360);
      return picture.toDataURL('image/jpeg', 0.85);
    },
  });
  for (const [x, z, icon] of air.spots) minimap.addSpot(x, z, icon);
  warmUp(...air.warmUp());
  const sieve = specks(scene, camera);
  /** Before a race or a chase: not on a bicycle. */
  const offBicycle = () => {
    house!.leave();
    games!.quit();
    talk!.cancel();
    party!.stop();
    if (onBicycle()) callCar();
  };

  const askMission = (m: (typeof runner.missions)[number]) =>
    flow(async () => {
      const size = MISSION_SIZE[m.def.size];
      const lang = getLang();
      const go = await dialog(t('missionAsk', { name: m.def.title[lang] }),
        `${m.def.desc[lang]}\n\n${t('reward', { n: size.reward })} · ${t('timeLimit', { n: fmtTime(m.timeLimit) })} · ${t('problemsNeeded', { n: size.problems })}`,
        [{ label: t('notNow'), value: false }, { label: t('start'), value: true, primary: true }]);
      if (go && progress.grade && (await mathGate(size.problems, progress.grade))) {
        runner.begin(m);
      } else runner.snooze(m);
      refreshMarkers();
    });

  const caught = () =>
    flow(async () => {
      // Caught: always a fine. Not enough coins? Pay what you have and work off the rest with sums.
      const fine = police.stars * 20;
      if (progress.coins >= fine) {
        await dialog(t('caughtTitle'), t('caughtBody', { n: fine }), [{ label: t('payFine', { n: fine }), value: 'pay', primary: true }]);
        progress.coins -= fine;
      } else {
        const have = progress.coins;
        const bail = 2 + police.stars;
        await dialog(t('caughtTitle'), t('caughtBody', { n: fine }) + '\n\n' + t('fineShort', { have, n: bail }), [{ label: t('solveBail', { n: bail }), value: 'bail', primary: true }]);
        progress.coins = 0;
        while (progress.grade && !(await mathGate(bail, progress.grade))) { /* try again */ }
      }
      save();
      police.clear();
      toast(t('free'));
    });

  const roomEl = document.createElement('div');
  roomEl.id = 'room';
  roomEl.className = 'hidden';
  document.body.appendChild(roomEl);
  const showRoom = () => {
    roomEl.classList.toggle('hidden', !room);
    if (!room) return;
    roomEl.replaceChildren();
    const head = document.createElement('div');
    head.className = 'room-head';
    head.textContent = t('inRoom', { code: room.code, n: remotes.size + 1 });
    roomEl.append(head);
    const me = document.createElement('div');
    me.textContent = `● ${nickName(nick)}`;
    me.style.color = playerColor(room.myId);
    roomEl.append(me);
    for (const p of remotes.names()) {
      const el = document.createElement('div');
      el.textContent = `● ${p.name}`;
      el.style.color = p.color;
      roomEl.append(el);
    }
  };
  onLangChange(showRoom);
  const leaveRoom = () => {
    room?.leave();
    room = null;
    remotes.clear();
    showRoom();
  };
  window.addEventListener('pagehide', () => room?.leave());
  window.addEventListener('pageshow', (e) => e.persisted && leaveRoom()); // back from another page: that room is gone
  const playTogether = async () => {
    const choice = await togetherScreen(nick);
    if (!choice) return;
    nick = choice.nick;
    try {
      localStorage.setItem('nick2', JSON.stringify(nick));
    } catch {
      /* ignore */
    }
    const events = {
      join: (p: PlayerInfo) => {
        remotes.add(p);
        if (room) toast(t('playerJoined', { name: p.name }), 2);
        sound.coin();
        showRoom();
      },
      info: (p: PlayerInfo) => {
        remotes.change(p);
        showRoom();
      },
      game: (id: string, msg: Msg) => games!.handle(id, msg),
      leave: (id: string) => {
        const name = remotes.nameOf(id);
        games!.gone(id);
        remotes.remove(id);
        if (name) toast(t('playerLeft', { name }), 2);
        showRoom();
      },
      pose: (id: string, pose: number[]) => remotes.pose(id, pose),
      stunt: (id: string, points: number) => {
        const name = room?.players.get(id)?.name;
        if (name) toast(t('stuntBy', { name, p: points }), 2);
      },
      closed: () => {
        remotes.clear();
        room = null;
        showRoom();
        toast(t('roomClosed'), 3);
      },
    };
    toast(t('connecting'), 0);
    try {
      if (choice.kind === 'host') {
        room = await Room.create(myInfo(), events);
        toast('', 0.01);
        showRoom();
        await dialog(t('roomOpen', { code: room.code }), t('roomOpenBody', { code: room.code }), [{ label: t('resume'), value: 0, primary: true }]);
      } else {
        room = await Room.join(choice.code, myInfo(), events);
        toast(t('joinedRoom', { code: room.code }), 3);
        showRoom();
      }
    } catch (e) {
      room = null;
      remotes.clear();
      showRoom();
      const msg = (e as Error)?.message;
      const code = choice.kind === 'join' ? choice.code : '';
      toast('', 0.01);
      await dialog(t('together'), msg === 'no-room' || msg === 'timeout' ? t('noRoom', { code }) : msg === 'full' ? t('roomFull', { code }) : t('netError'), [
        { label: t('close'), value: 0, primary: true },
      ]);
    }
  };

  /** Someone else from now on: on foot, on a bike and for the others you play with. */
  function become(id: string) {
    progress.who = id;
    save();
    dressedHero = null;
    model.dress?.(progress.wear, progress.who);
    room?.setInfo(myInfo());
  }
  /** Nothing going on that a new activity would spoil. */
  const quiet = () => !jobs!.active && police.stars === 0 && !runner.active && !racing() && !occupied();
  /** For the arrow: go and look at this place. */
  const pointTo = (at: [number, number] | null) => {
    if (!at) return;
    guide = { where: at };
    refreshMarkers();
    toast(t('followArrow'), 2);
  };
  const whereAmI = () => {
    const w = foot!.walker, c = car.body.translation(), q = car.body.rotation();
    return w ? { x: w.x, z: w.z, heading: w.heading } : { x: c.x, z: c.z, heading: Math.atan2(2 * (q.x * q.z - q.w * q.y), 1 - 2 * (q.y * q.y + q.z * q.z)) };
  };
  const showMap = async () => {
    const lang = getLang(), shops = SHOPS.map((_, i) => shopIcon(i));
    const nameOf = (icon: string) => {
      const job = JOB_KINDS.find((k) => JOB_ICONS[k] === icon), shop = shops.indexOf(icon);
      const craft = CRAFTS.find((c) => CRAFT_ICON[c] === icon);
      if (craft) return t(({ plane: 'mapPlane', heli: 'mapHeli', glider: 'mapGlider' } as const)[craft]);
      return shop >= 0 ? SHOPS[shop].name : job ? t(`job_${job}`) : icon === '🏁' ? t('mapRace') : icon === '🏥' ? t('mapHospital') : t('getaway');
    };
    const places: Place[] = [
      ...EGGS.filter((_, i) => progress.eggsFound.includes(i)).map((e) => ({ x: e.x, z: e.z, icon: '🥚', name: t('mapEgg') })),
      ...fun.map(([x, z, icon]) => ({ x, z, icon, name: t(icon === '🥧' ? 'mapStall' : 'mapTrampoline'), minor: icon !== '🥧' && !SUPER.some((s) => s.x === x && s.z === z) })),
      ...[0, 1, 2].filter((i) => skyUnlocked(progress, i)).map((i) => ({ x: skyRace.spot(i)[0], z: skyRace.spot(i)[1], icon: '🎢', name: t('raceName', { n: i + 1 }) })),
      ...runner.missions.map((m) => ({ x: m.start[0], z: m.start[1], icon: progress.missionsDone.includes(m.def.id) ? '✅' : '⭐', name: m.def.title[lang] })),
      ...minimap.spots.map(([x, z, icon]) => ({ x, z, icon, name: nameOf(icon) })),
    ];
    pointTo(await openMap(minimap.bg, places, whereAmI(), guide?.where ?? null));
  };
  type Choice = 'play' | 'mine' | 'room' | 'settings' | 'garage' | 'album' | 'who' | 'grade' | 'earn' | 'build' | 'stop' | 'nofavour' | 'jobs' | 'getaway' | 'chase' | 'mycar' | 'game' | 'together' | 'map' | 'house' | 'shop' | 'keys' | 'music' | 'sfx' | 'fly';
  /** The menu: groups of tiles. Everything is at most two taps away. */
  const pickFromMenu = async (): Promise<Choice | null> => {
    const purse = document.createElement('div');
    purse.className = 'purse';
    purse.textContent = `🪙 ${progress.coins}  ⚡ ${progress.points}`;
    for (;;) {
      const group = await tiles<Choice>(t('menu'), [
        ...(jobs!.active ? [{ icon: '🛑', label: t('jobStop').slice(2), value: 'stop', color: 'berry' } as Tile<Choice>] : helping() ? [{ icon: '🛑', label: t('favourStop').slice(2), value: 'nofavour', color: 'berry' } as Tile<Choice>] : []),
        ...(foot!.walker || borrowed ? [{ icon: '🚗', label: t('myCar'), value: 'mycar', color: 'sky', key: 'myCar' } as Tile<Choice>] : []),
        { icon: '🎮', label: t('groupPlay'), value: 'play', color: 'sun' },
        { icon: '🗺️', label: t('map'), value: 'map', color: 'mint', key: 'map' },
        { icon: '🏗️', label: t('groupBuild'), value: 'build', color: 'tang' },
        { icon: '🎒', label: t('groupMine'), value: 'mine', color: 'berry' },
        { icon: '👫', label: t('together').slice(2).trim(), value: room ? 'room' : 'together', color: 'grape', note: room ? room.code : undefined },
        { icon: '⚙️', label: t('groupSettings'), value: 'settings', color: 'sky' },
      ], `▶ ${t('resume')}`, purse);
      let inside: Choice | null = group;
      if (group === 'play')
        inside = await tiles<Choice>(`🎮 ${t('groupPlay')}`, [
          ...(jobs!.active ? [] : [{ icon: '🚕', label: t('jobs'), value: 'jobs', color: 'sun', key: 'jobs' }, { icon: '💰', label: t('getaway'), value: 'getaway', color: 'tang' }] as Tile<Choice>[]),
          { icon: '✈️', label: t('fly'), value: 'fly', color: 'sky', note: `🎈 ${progress.balloons.length}/${BALLOONS.length}` },
          { icon: '🚪', label: t('visitHouse'), value: 'house', color: 'leaf' },
          { icon: '🛍️', label: t('toShop'), value: 'shop', color: 'berry' },
          { icon: '🧮', label: t('earnShort'), value: 'earn', color: 'mint' },
          ...(jobs!.active || runner.active ? [] : [{ icon: '🚨', label: t('startChase').slice(2).trim(), value: 'chase', color: 'sky' }] as Tile<Choice>[]),
        ], `◀ ${t('menuBack')}`);
      else if (group === 'mine')
        inside = await tiles<Choice>(`🎒 ${t('groupMine')}`, [
          { icon: '🏎️', label: t('garage'), value: 'garage', color: 'sky', key: 'garage' },
          { icon: '🥚', label: t('album'), value: 'album', color: 'leaf', key: 'album' },
          { icon: '🧒', label: t('whoAmI'), value: 'who', color: 'sun' },
          { icon: '🎩', label: t('clothesShop'), value: 'shop', color: 'berry' },
        ], `◀ ${t('menuBack')}`);
      else if (group === 'room')
        inside = await tiles<Choice>(`👫 ${room?.code ?? ''}`, [
          { icon: '🎲', label: t('playGameBtn').slice(2).trim(), value: 'game', color: 'sun' },
          { icon: '👋', label: t('leaveRoom', { code: room?.code ?? '' }), value: 'together', color: 'berry' },
        ], `◀ ${t('menuBack')}`);
      else if (group === 'settings')
        inside = await tiles<Choice>(`⚙️ ${t('groupSettings')}`, [
          { icon: '🎓', label: t('gradeAndLanguage'), value: 'grade', color: 'sun', note: progress.grade ? gradeName(progress.grade) : undefined },
          { icon: sound.musicOn ? '🎵' : '🔕', label: t(sound.musicOn ? 'musicOn' : 'musicOff'), value: 'music', color: 'grape', key: 'music' },
          { icon: sound.sfxOn ? '🔊' : '🔇', label: t(sound.sfxOn ? 'sfxOn' : 'sfxOff'), value: 'sfx', color: 'mint', key: 'sfx' },
          ...(document.body.classList.contains('touch-device') ? [] : [{ icon: '⌨️', label: t('keysTitle'), value: 'keys', color: 'sky', key: 'help' }] as Tile<Choice>[]),
        ], `◀ ${t('menuBack')}`);
      if (inside === 'music' || inside === 'sfx') {
        if (inside === 'music') sound.toggleMusic();
        else sound.toggleSfx();
        soundIcons();
        continue;
      }
      if (group === null || inside !== null) return inside;
    }
  };
  const openMenu = (straight: Choice | null = null) =>
    !skyRace.racing && flow(async () => {
      const choice = straight ?? (await pickFromMenu());
      if (!choice) return;
      if (!['album', 'grade', 'earn', 'who', 'keys'].includes(choice)) house!.leave();
      if (['mycar', 'garage', 'chase', 'jobs', 'getaway'].includes(choice)) games!.quit();
      if (choice === 'jobs' || choice === 'getaway') (talk!.cancel(), party!.stop()); // one thing at a time
      if (choice === 'fly') {
        const at = whereAmI(), names = { plane: 'flyPlane', heli: 'flyHeli', glider: 'flyGlider' } as const, colors = { plane: 'berry', heli: 'sun', glider: 'mint' };
        const score = document.createElement('div');
        score.className = 'purse';
        score.textContent = `🎈 ${progress.balloons.length}/${BALLOONS.length}  📸 ${progress.photos.length}/${PHOTOS.length}  🐱 ${progress.cats}`;
        const craft = await tiles<Craft>(`✈️ ${t('fly')}`, CRAFTS.map((c, i) => {
          const [x, z] = air!.find(c, at.x, at.z);
          return { icon: CRAFT_ICON[c], label: t(names[c]), value: c, color: colors[c], note: `${Math.round(Math.hypot(x - at.x, z - at.z))} m · ⭕ ${RING_MEDALS[ringMedal(c, progress.flyBest[i])] || `0/${COURSES[c].rings.length}`}` };
        }), `◀ ${t('menuBack')}`, score);
        if (craft) pointTo(air!.find(craft, at.x, at.z));
      }
      if (choice === 'game') await games!.choose();
      if (choice === 'mycar') callCar();
      if (choice === 'chase' || choice === 'garage') foot!.stop();
      if (choice === 'garage' && borrowed) callCar(); // the garage is about your own car
      // The garage and a chase end the job first: your own car comes back.
      if (choice === 'garage' || choice === 'chase') jobs!.stop();
      if (choice === 'stop') {
        // After this screen has closed, so the shift summary can open.
        setTimeout(() => jobs!.finish());
      } else if (choice === 'jobs') {
        const kind = await dialog<JobKind | null>(t('jobs'), t('jobsBody'), [
          ...jobs!.jobList().map((j) => ({ label: `${JOB_ICONS[j.kind]} ${t(`job_${j.kind}`)} · ${Math.round(j.dist)} m`, value: j.kind })),
          { label: t('notNow'), value: null },
        ]);
        if (kind) {
          guide = { where: jobs!.jobList().find((j) => j.kind === kind)!.at.p };
          refreshMarkers();
        }
      } else if (choice === 'getaway') {
        if (await dialog(t('getaway'), t('getawayBody'), [{ label: t('notNow'), value: false }, { label: t('raceShow'), value: true, primary: true }])) {
          guide = { where: jobs!.nearestLoot() };
          refreshMarkers();
        }
      } else if (choice === 'garage') {
        await openGarage(progress, progress.grade, () => {
          save();
          buildPlayer();
        });
      } else if (choice === 'album') {
        await openAlbum(progress, () => {
          save();
          showRider();
        }, (i) => {
          guide = { where: skyRace.spot(i) };
          refreshMarkers();
        });
      } else if (choice === 'build') {
        const go = await openBuilder(progress, catalogue, (it) => {
          addBuilt(it.id);
          addToMinimap(it.id);
        });
        save();
        if (go) {
          guide = go;
          refreshMarkers();
        }
      } else if (choice === 'earn' && progress.grade) {
        // Practise for coins: as many sums as you like. Harder grades pay a bit more, and every
        // 5 right in a row gives a bonus.
        const per = 4 + GRADES.indexOf(progress.grade);
        let earned = 0;
        await mathGate(0, progress.grade, t('earnCoins'), (streak) => {
          if (streak > 0) {
            const bonus = streak % 5 === 0 ? 5 * per : 0;
            earned += per + bonus;
            progress.coins += per + bonus;
            coinsEl.textContent = `🪙 ${progress.coins}`;
            save();
            if (bonus) sound.coin();
            return t('earnStatus', { n: earned, p: per }) + (bonus ? ` · ${t('streakBonus', { n: bonus })}` : '');
          }
          return t('earnStatus', { n: earned, p: per });
        });
        if (earned) toast(`🪙 +${earned}`, 1.5);
      } else if (choice === 'nofavour') {
        talk!.cancel();
        party!.stop();
      } else if (choice === 'chase') {
        offBicycle();
        streetRace!.stop();
        police.startChase();
        toast(t('policeComing'), 2.5);
      } else if (choice === 'together') {
        if (room) leaveRoom();
        else await playTogether();
      } else if (choice === 'map') await showMap();
      else if (choice === 'house' || choice === 'shop') {
        const at = whereAmI();
        pointTo(house!.find(at.x, at.z, choice === 'shop'));
      } else if (choice === 'keys') await keyScreen();
      else if (choice === 'who') await chooseCharacter(progress.who, become);
      else if (choice === 'grade') {
        progress.grade = await startScreen(progress.grade, null);
        save();
      }
    });
  // The coins hop when you get some.
  let purseWas = progress.coins;
  new MutationObserver(() => {
    if (progress.coins > purseWas) {
      coinsEl.classList.remove('bump');
      void coinsEl.offsetWidth; // start again
      coinsEl.classList.add('bump');
    }
    purseWas = progress.coins;
  }).observe(coinsEl, { childList: true, characterData: true, subtree: true });
  $('menu-btn').addEventListener('click', () => ($('menu-btn').blur(), openMenu()));
  const musicBtn = $('music-btn'), sfxBtn = $('sfx-btn');
  const soundIcons = () => {
    musicBtn.style.opacity = sound.musicOn ? '1' : '0.45';
    sfxBtn.textContent = sound.sfxOn ? '🔊' : '🔇';
  };
  musicBtn.addEventListener('click', () => (sound.toggleMusic(), soundIcons()));
  sfxBtn.addEventListener('click', () => (sound.toggleSfx(), soundIcons()));
  soundIcons();

  const input = new Input($('touch'));
  input.onReset = () => !isOpen() && (house!.active ? house!.leave() : foot!.walker ? foot!.stop() : skyRace.racing ? skyRace.reset() : streetRace!.racing ? streetRace!.reset() : spawn());
  // --- Shortcuts (the table is in game/keys.ts) ---
  let view = 0; // 0 behind, 1 far behind, 2 on the bonnet
  try {
    view = Math.max(0, ['near', 'far', 'bonnet'].indexOf(localStorage.getItem('camera') ?? ''));
  } catch {
    /* storage unavailable */
  }
  let lookBack = false;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const situation = (): Situation => (house!.active ? 'inside' : air!.active ? 'fly' : foot!.walker ? 'foot' : onBicycle() ? 'bike' : 'car');
  const honk = () => {
    const at = whereAmI();
    if (air!.active) return sound.horn();
    if (foot!.walker) (foot!.hero?.emote('wave', 1.2), sound.boing(1.6));
    else if (onBicycle()) sound.bell();
    else sound.horn();
    people.startle(at.x, at.z, at.heading, foot!.walker ? 8 : 24);
  };
  /** Wave, and whoever is near waves back. */
  const greet = () => {
    const w = foot!.walker!, p = people.nearest(w.x, w.z, 12, 'walker');
    foot!.hero?.emote('wave', 1.6);
    if (!p || p.held || p.hop) return;
    const hold = people.hold(p, [w.x, w.z]);
    p.emote = { name: 'wave', t: 0 };
    window.setTimeout(() => people.release(p, hold), 1700);
  };
  const doKey: Partial<Record<KeyId, () => void>> = {
    horn: honk,
    camera: () => {
      view = (view + 1) % 3;
      try {
        localStorage.setItem('camera', ['near', 'far', 'bonnet'][view]);
      } catch {
        /* storage unavailable */
      }
      toast(t(`camera${view}` as 'camera0'), 1.2);
    },
    lookBack: () => (lookBack = true),
    pie: () => air!.dropPie(),
    throw: () => !party!.busy && !party!.count && !games?.busy && greet(), // (with a pie: the pie fight listens itself)
    talk: () => {
      const o = talk!.option(foot!.walker!);
      if (o && !games?.busy) o.act();
      else greet();
    },
    map: () => openMenu('map'),
    garage: () => (quiet() ? openMenu('garage') : toast(t('keyFinish'), 2)),
    album: () => openMenu('album'),
    jobs: () => (quiet() ? openMenu('jobs') : toast(t('keyFinish'), 2)),
    myCar: () => (!foot!.walker && !borrowed ? toast(t('keyInCar'), 2) : quiet() ? openMenu('mycar') : toast(t('keyFinish'), 2)),
    pause: () => openMenu(),
    music: () => (sound.toggleMusic(), soundIcons(), toast(t(sound.musicOn ? 'musicOn' : 'musicOff'), 1.2)),
    sfx: () => (sound.toggleSfx(), soundIcons(), toast(t(sound.sfxOn ? 'sfxOn' : 'sfxOff'), 1.2)),
    help: () => openMenu('keys'),
  };
  window.addEventListener('keydown', (e) => {
    const id = shortcut(e, situation(), isOpen() || busy);
    if (id && doKey[id]) {
      e.preventDefault();
      if (skyRace.racing && ['map', 'garage', 'album', 'jobs', 'myCar', 'pause', 'help'].includes(id)) toast(t('keyFinish'), 2);
      else doKey[id]!();
    } else if (!id && !isOpen() && !busy && KEYS.some((k) => !k.place && isKey(e, k.id))) toast(t('keyNotHere'), 1.5);
  });
  window.addEventListener('keyup', (e) => e.key.toLowerCase() === 'v' || e.code === 'KeyV' ? (lookBack = false) : undefined);
  window.addEventListener('blur', () => (lookBack = false));

  // --- Resize ---
  const resize = () => {
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
  };
  window.addEventListener('resize', resize);
  resize();

  // --- Loop ---
  const camPos = new THREE.Vector3();
  const lookAt = new THREE.Vector3();
  let camPull = 1; // fraction of the camera distance left after walls and bridges pull it in
  const fwd = new THREE.Vector3(1, 0, 0);
  const camFwd = new THREE.Vector3(1, 0, 0);
  const tmp = new THREE.Vector3();
  let acc = 0;
  let last = performance.now();
  let flippedTime = 0;
  const stunts = { air: 0, inverted: false, fast: 0, recordDirty: false, lastSave: 0 };
  // One jump: where it took off, how high it went and how far the car turned on each axis.
  const jump = { x: 0, z: 0, y0: 0, top: 0, pitch: 0, yaw: 0, roll: 0 };
  const moreStunts = new Stunts(water, map.ramps ?? []); // two wheels, near misses, water/gap/double jumps, loop combos
  let stuntTimer = 0;
  const stunt = (key: Parameters<typeof t>[0], pts: number, list = '', big = false) => {
    progress.points += pts;
    save();
    jobs!.stunt();
    sound.coin();
    if (big) window.setTimeout(() => sound.coin(), 140);
    stuntEl.textContent = t(key, { p: pts, list });
    if (big) room?.sendStunt(pts);
    stuntEl.classList.toggle('big', big);
    stuntEl.classList.add('show');
    pointsEl.classList.add('bump');
    clearTimeout(stuntTimer);
    stuntTimer = window.setTimeout(() => {
      stuntEl.classList.remove('show');
      pointsEl.classList.remove('bump');
    }, big ? 2600 : 1400);
  };
  const life = streetLife({
    scene, map, graph, grid: scenery.grid, water, progress, save,
    reward: (pts) => stunt('stuntSmash', pts),
  });
  /** Landing after a jump: air time, plus bonuses for cool jumps (far, high, flips, spins, rolls). */
  const eggHud = $('egg-hud');
  const showEggHud = () => {
    const egg = hatching(progress);
    const waiting = progress.eggsFound.length - progress.eggsHatched - 1;
    const text = egg ? `🥚 ${Math.floor(progress.hatchMetres)} / ${HATCH_METRES[egg.rarity]} m${waiting > 0 ? ` (+${waiting})` : ''}` : '';
    if (eggHud.textContent !== text) eggHud.textContent = text;
  };
  const drive = (metres: number) => {
    const animal = addMetres(progress, metres);
    if (!animal) return;
    save();
    showRider();
    sound.fanfare();
    confetti();
    toast(t('hatched', { name: t(`animal_${animal}`) }), 3);
  };
  const landJump = (cp: { x: number; y: number; z: number }, upY: number) => {
    life.landed(jump.x, jump.z, stunts.air, upY);
    const roof = cp.y > 2.5;
    let pts = Math.min(30, Math.round(stunts.air * 5)) + (roof ? 5 : 0);
    const tricks: string[] = [];
    const turns = (a: number) => Math.floor(Math.abs(a) / (Math.PI * 2) + 0.2); // 290° counts as a full turn
    const times = (n: number) => (n > 1 ? ` ×${n}` : '');
    const dist = Math.hypot(cp.x - jump.x, cp.z - jump.z), high = jump.top - Math.max(jump.y0, 0);
    const flips = turns(jump.pitch), spins = turns(jump.yaw), rolls = turns(jump.roll);
    if (flips) { tricks.push(t('trickFlip') + times(flips)); pts += 30 * flips; drive(FLIP_METRES * flips); }
    if (rolls) { tricks.push(t('trickRoll') + times(rolls)); pts += 30 * rolls; }
    if (spins) { tricks.push(`${360 * spins}°`); pts += 20 * spins; }
    if (dist > 40) { tricks.push(t('trickFar')); pts += 20; }
    else if (dist > 25) { tricks.push(t('trickLong')); pts += 10; }
    if (high > 6) { tricks.push(t('trickHigh')); pts += 10; }
    for (const k of moreStunts.landed(jump, cp, stunts.air)) { tricks.push(k.name); pts += k.pts; }
    if (tricks.length && upY > 0.93) { tricks.push(t('trickLanding')); pts += 10; }
    if (tricks.length) stunt('stuntCombo', pts, tricks.join(' + '), true);
    else stunt(roof ? 'stuntRoof' : 'stuntAir', pts);
  };
  let streetTimer = 0;
  let firstFrame = true;
  let crashLoud = 0, lastCrashSound = 0, seenFall: object | null = null;
  let frameAvg = 16, lastResize = 0, frameNo = 0;
  const STOP: Parameters<Car['update']>[0] = { throttle: 0, steer: 0, handbrake: true };

  function frame(now: number) {
    const dt = Math.max(0, Math.min((now - last) / 1000, 0.1)); // (a frame can be stamped before the loading finished)
    last = now;
    const paused = isOpen();
    let throttleNow = 0;

    // Indoors the city waits: only the room moves and is drawn.
    if (house!.active) {
      acc = 0;
      const view = house!.frame(dt, input.read(), window.innerWidth / window.innerHeight);
      sound.updateEngine(0, 0, false);
      room?.setPose(null); // the others see you go in
      renderer.render(view.scene, view.camera);
      return;
    }

    if (!paused) {
      acc += dt;
      const controls = jobs!.controls(streetRace!.controls(skyRace.controls(input.read())));
      const walking = !!foot!.walker, up = air!.active;
      throttleNow = walking || onBicycle() ? 0 : controls.throttle;
      const threats = walking && !up
        ? [...traffic.units.map((u) => u.car)].map((c) => {
            const p = c.body.translation(), v = c.body.linvel();
            return { x: p.x, z: p.z, vx: v.x, vz: v.z };
          })
        : [];
      // At most 3 physics steps per frame: on a slow frame, drop time instead of piling up work.
      acc = Math.min(acc, world.timestep * 3);
      if (car.ride) car.ride.parked = walking;
      while (acc >= world.timestep) {
        if (car.sinking) car.updateSinking(world.timestep);
        else car.update(walking ? STOP : onBicycle() ? cycling.step(car, controls, foot!.shift, world.timestep, () => sound.bell()) : controls, world.timestep);
        foot!.step(world.timestep, controls, threats);
        if (foot!.walker && !air!.busy) funfair.step(world.timestep, foot!.walker, controls);
        else funfair.reset();
        air!.step(world.timestep);
        police.step(world.timestep, car);
        jobs!.step(world.timestep);
        // Traffic brakes for someone on foot as it does for a car.
        const w = foot!.walker;
        const onFootCar = w && w.y < 4 ? [{ body: { translation: () => ({ x: w.x, y: w.y, z: w.z }) } } as unknown as Car] : [];
        traffic.step(world.timestep, car, [...police.units.map((u) => u.car), ...jobs!.cars(), ...onFootCar]);
        remotes.step(world.timestep);
        world.step(events);
        skyRace.step(world.timestep);
        streetRace!.step(world.timestep);
        if (!car.sinking) {
          if (!w) drive(Math.abs(car.speed) * world.timestep);
          const at = w ?? car.body.translation();
          // (Nothing is picked up from the air, and not straight after getting out of an aircraft.)
          const near = up ? null : EGGS.find((e, i) => touches(e, at) && !progress.eggsFound.includes(i));
          const no = w && near ? air!.eggOk(near) : null;
          if (no && performance.now() - eggHint > 6000) {
            eggHint = performance.now();
            toast(t(no), 3);
          }
          const egg = near && !no ? collect(progress, at, !!w || onBicycle()) : null;
          if (!egg && !w && !onBicycle() && performance.now() - eggHint > 8000 && EGGS.some((e, i) => e.foot && !progress.eggsFound.includes(i) && Math.hypot(e.x - at.x, e.z - at.z) < 7)) {
            eggHint = performance.now();
            toast(t('eggFoot'), 3);
          }
          if (egg) {
            save();
            showRider();
            sound.coin();
            toast(t(`eggFound_${egg.rarity}`), 2.5);
          }
        }
        acc -= world.timestep;
      }

      // Crashes fill the crash meter (not bumps from police cars).
      const starsBefore = police.stars;
      const armour = armourFactor(carById(progress.carId), upgradesFor(progress, progress.carId));
      events.drainContactForceEvents((e) => {
        const h1 = e.collider1(), h2 = e.collider2();
        if (h1 !== car.collider.handle && h2 !== car.collider.handle) return;
        if (police.isPoliceCollider(h1) || police.isPoliceCollider(h2) || car.sinking) return;
        if (loopColliders.has(h1) || loopColliders.has(h2)) return; // riding a loop is not a crash
        // Landing after a jump pushes straight up: that is not a crash.
        const fd = e.maxForceDirection();
        const vertical = Math.abs(fd.y) > 0.75;
        let points = vertical ? 0 : Math.min(30, e.totalForceMagnitude() / (car.stats.mass * 30)) * armour;
        // Hitting another road user is an accident: it counts much more (once per car per 2 s).
        const other = h1 === car.collider.handle ? h2 : h1;
        if (traffic.isTrafficCollider(other) && performance.now() - (lastHit.get(other) ?? -1e9) > 2000) {
          lastHit.set(other, performance.now());
          points = Math.max(points, 0) + 22 * armour;
        }
        // Only hitting people calls the police (see people.onHit); other crashes just make noise.
        if (points > 1.5) crashLoud = Math.max(crashLoud, points / 25);
      });
      if (crashLoud > 0 && now - lastCrashSound > 250) {
        sound.crash(crashLoud);
        lastCrashSound = now;
      }
      crashLoud = 0;
      if (police.stars > 0 && starsBefore === 0) toast(t('policeComing'), 2);

      // Water: the car sinks, then comes back on the nearest road.
      const cp = car.body.translation();
      if (!car.sinking) {
        if (cp.y < 1.2 && water.contains(cp.x, cp.z) && scenery.grid.edgeDistance(cp.x, cp.z) > 0.3) {
          car.startSinking();
          sound.splash();
          toast(t(car.bike ? 'splashBike' : 'splash'), 2);
        }
      } else if (car.sinking > 3) {
        car.stopSinking();
        spawn();
      }

      // Upside down with no wheel on anything (not while riding through a loop).
      flippedTime = !skyRace.racing && !car.fallen && car.flipped && !car.grounded ? flippedTime + dt : 0;
      if (flippedTime > 2) {
        spawn();
        flippedTime = 0;
        stunts.inverted = false;
      }

      // Stunts earn ⚡ points: time in the air, loops (upside down on the wheels and back),
      // landing high up, and keeping up a high speed.
      // A bike that went down: a bang, stars, and no points for the jump.
      const fall = car.ride?.fall ?? null;
      if (fall && fall !== seenFall) {
        crashLoud = 0;
        const bang = onBicycle() ? 0.25 : 0.7;
        sound.crash(bang);
        crashFx.burst(cp.x, cp.z, bang, Math.max(0, cp.y - 0.6));
        if (!onBicycle()) shake = Math.max(shake, 0.5);
      }
      seenFall = fall;
      if (car.fallen) {
        stunts.air = 0;
        stunts.inverted = false;
      } else if (!car.sinking) {
        const q = car.body.rotation();
        const upY = 1 - 2 * (q.x * q.x + q.z * q.z);
        if (!car.grounded) {
          if (stunts.air === 0) Object.assign(jump, { x: cp.x, z: cp.z, y0: cp.y, top: cp.y, pitch: 0, yaw: 0, roll: 0 });
          stunts.air += dt;
          jump.top = Math.max(jump.top, cp.y);
          // Turning in the car's own frame: sideways axis = flips, up = spins, forward = barrel rolls.
          const w = car.body.angvel();
          const fx = 1 - 2 * (q.y * q.y + q.z * q.z), fy = 2 * (q.x * q.y + q.w * q.z), fz = 2 * (q.x * q.z - q.w * q.y);
          const ux = 2 * (q.x * q.y - q.w * q.z), uz = 2 * (q.y * q.z + q.w * q.x);
          const rx = 2 * (q.x * q.z + q.w * q.y), ry = 2 * (q.y * q.z - q.w * q.x), rz = 1 - 2 * (q.x * q.x + q.y * q.y);
          jump.pitch += (w.x * rx + w.y * ry + w.z * rz) * dt;
          jump.yaw += (w.x * ux + w.y * upY + w.z * uz) * dt;
          jump.roll += (w.x * fx + w.y * fy + w.z * fz) * dt;
        } else {
          // (Faster than any car can fly = the car was moved, e.g. reset onto the road: no jump.)
          if (stunts.air > 0.8 && upY > 0.7 && Math.hypot(cp.x - jump.x, cp.z - jump.z) < stunts.air * 90) landJump(cp, upY);
          stunts.air = 0;
          if (upY < -0.5) stunts.inverted = true;
          else if (upY > 0.9 && stunts.inverted) {
            stunts.inverted = false;
            const e = moreStunts.loop();
            stunt(e.key, e.pts, e.list, e.big);
          }
        }
        for (const e of moreStunts.update(dt, car, traffic.units.map((u) => u.car), world)) stunt(e.key, e.pts, e.list, e.big);
        if (Math.abs(car.speed) > 25) {
          stunts.fast += dt;
          if (stunts.fast >= 4) {
            stunts.fast = 0;
            stunt('stuntSpeed', 3);
          }
        } else stunts.fast = Math.max(0, stunts.fast - dt);
        const kmh = Math.round(Math.abs(car.speed) * 3.6);
        if (kmh > progress.topSpeed) {
          progress.topSpeed = kmh;
          recordEl.textContent = `🏁 ${kmh}`;
          stunts.recordDirty = true;
        }
        if (!up) showEggHud();
        if (hatching(progress) && Math.abs(car.speed) > 1) stunts.recordDirty = true; // save the hatching metres too
        if (stunts.recordDirty && now - stunts.lastSave > 2000) {
          stunts.recordDirty = false;
          stunts.lastSave = now;
          save();
        }
      }

      // From the air you see the traffic below you, not the traffic round your car.
      const flyer = up ? foot!.walker : null;
      traffic.update(dt, flyer ? ({ body: { translation: () => flyer } } as unknown as Car) : car, [...police.units.map((u) => u.car), ...jobs!.cars()]);
      // Where the player is: in the car, or walking.
      const w = foot!.walker;
      const here = w ?? cp;
      {
        const q = car.body.rotation();
        const heading = w ? w.heading : Math.atan2(2 * (q.x * q.z - q.w * q.y), 1 - 2 * (q.y * q.y + q.z * q.z));
        const bumping = w || onBicycle() || car.sinking || cp.y > 3 ? 0 : car.speed; // a bicycle hurts nobody
        if (air!.height < 45) people.update(dt, here.x, here.z, bumping, heading, !!w);
        else if (people.list.length) people.clear(); // too small to see; they come back when you do
        trees.update(dt, here.x, here.z, bumping);
        if (frameNo % 2 === 0) minimap.draw(here.x, here.z, heading, [...remotes.dots(), ...jobs!.dots(), ...streetRace!.dots(), ...life.dots()], w && !up ? house!.doors(here.x, here.z, 90) : [], w && !up ? aroundYou(here.x, here.z) : []);
      }

      // Stunt spots, things to smash, city events (only when nothing else is going on).
      {
        const v = w ? { x: Math.cos(w.heading) * w.speed, z: Math.sin(w.heading) * w.speed } : car.body.linvel();
        life.update(dt, { x: here.x, y: here.y, z: here.z, vx: v.x, vz: v.z }, !busy && !occupied() && !jobs!.active && police.stars === 0 && !runner.active && !racing());
      }

      // Police: chase, escape or caught.
      const pr = racing() ? null : police.update(dt, car);
      if (jobs!.police(pr)) {
        if (pr === 'caught') car.update(STOP, world.timestep);
      } else if (pr === 'escaped') {
        const reward = 10 * police.stars;
        progress.coins += reward;
        save();
        sound.coin();
        police.clear(true);
        toast(t('escaped', { n: reward }), 2);
      } else if (pr === 'caught') {
        car.update(STOP, world.timestep);
        caught();
      }

      // Missions.
      const before = runner.active;
      const res = racing() || w ? null : runner.update(dt, cp.x, cp.z);
      if (res === 'checkpoint') {
        sound.coin();
        refreshMarkers();
      } else if (res === 'complete' && before) {
        const reward = MISSION_SIZE[before.def.size].reward;
        progress.coins += reward;
        sound.fanfare();
        confetti();
        if (!progress.missionsDone.includes(before.def.id)) progress.missionsDone.push(before.def.id);
        save();
        toast(t('complete', { n: reward }), 2.5);
        refreshMarkers();
      } else if (res === 'failed') {
        toast(t('failed'));
        refreshMarkers();
      }
      // One thing at a time: nothing new is offered during a mission, job, chase or race.
      const free = !jobs!.active && police.stars === 0 && !occupied();
      talk!.update(dt, here.x, here.z, !w);
      party!.update(dt);
      funfair.update(dt, w);
      games!.update(dt);
      house!.outside(dt, here.x, here.z, !!w && !up);
      if (w && !up && !progress.doorTip) {
        progress.doorTip = true;
        save();
        toast(t('doorTip'), 5);
      }
      if (w && foot!.hero !== dressedHero) (dressedHero = foot!.hero), foot!.hero!.dress(progress.wear, progress.who);
      // Silly shoes squeak, or leave a trail.
      const silly = w && !w.airborne ? garment(progress.wear.shoes)?.extra : undefined;
      if (silly && (shoeWalk += w!.speed * dt) > 1.1) {
        shoeWalk = 0;
        if (silly === 'squeak') sound.boing(3);
        else trail.drop(w!.x, w!.y - EYE + 0.05, w!.z);
      }
      trail.update(dt);
      skyRace.frame(busy || !free || !!w || !!runner.active || streetRace!.racing);
      streetRace!.frame(free && !w && !runner.active && !skyRace.racing && !busy && !car.sinking);
      jobs!.frame(dt, free && !w && !runner.active && !racing() && !busy && !car.sinking, !w && !runner.active && !racing() && police.stars === 0);
      // Out of the car only when standing still on the ground with nothing else going on.
      // Off a bicycle anywhere you have stopped; out of a car only on the ground with nothing else going on.
      const still = !busy && !car.sinking && car.grounded && Math.abs(car.speed) < 2;
      foot!.frame(dt, here.x, here.z, still && (onBicycle() ? !racing() : free && !runner.active && !racing() && cp.y < 3.5) || (still && occupied() && !racing() && cp.y < 3.5), air!.height > 12);
      air!.frame(dt, now / 1000, here.x, here.z);
      if (free && !w && !onBicycle() && !racing() && !runner.active && !busy && !car.sinking && cp.y < 3) { // not while up on a track or roof
        const m = runner.atStart(cp.x, cp.z);
        if (m) askMission(m);
      }
    }

    // Sound: engine follows speed and throttle; the siren gets louder as police come closer.
    const craft = air!.flight;
    if (craft) sound.updateEngine(craft.craft === 'plane' ? 0.25 + craft.power * 0.5 + craft.vy * 0.012 : 0.1 + craft.power * 0.4, 0.2, !paused && craft.craft !== 'glider');
    else sound.updateEngine(car.speed / car.stats.maxSpeed, throttleNow, !paused && !car.sinking && !foot!.walker);
    {
      const pp = car.body.translation();
      let nearest = Infinity;
      for (const u of police.units) {
        const c = u.car.body.translation();
        nearest = Math.min(nearest, Math.hypot(c.x - pp.x, c.z - pp.z));
      }
      sound.updateSiren(paused ? Infinity : Math.min(nearest, jobs!.siren()));
    }

    // Sync visuals.
    syncModel(model, car, paused ? 0 : dt);
    model.seated?.(!foot!.walker && !car.fallen);
    tumbler.update(paused ? 0 : dt, car.ride?.fall ?? null, progress.wear, progress.who);
    eggs.update(now / 1000, progress.eggsFound);
    remotes.update3d(dt);
    if (room) {
      const bp = car.body.translation(), bq = car.body.rotation();
      const w = foot!.walker;
      if (w && air!.active) { // (a speed below 0: older games show someone falling through the air instead of running)
        const { q, power } = air!.pose();
        room.setPose([w.x, w.y - EYE + 0.6, w.z, ...q, -Math.max(0.1, w.speed), power * 0.9]);
      } else if (w) room.setPose([w.x, w.y - EYE + 0.6, w.z, 0, Math.sin(-w.heading / 2), 0, Math.cos(-w.heading / 2), w.speed, 0]);
      else room.setPose([bp.x, bp.y, bp.z, bq.x, bq.y, bq.z, bq.w, car.sinking ? 0 : car.speed, car.fallen ? 0 : car.wheelState(0).steering]);
    }
    const walker = foot!.walker;
    const p = walker ?? car.body.translation();
    const r = car.body.rotation();
    if (walker) tmp.set(Math.cos(walker.heading), 0, Math.sin(walker.heading));
    else tmp.set(1 - 2 * (r.y * r.y + r.z * r.z), 0, 2 * (r.x * r.z - r.w * r.y));
    if (car.ride?.fall && !walker) tmp.set(Math.cos(car.ride.fall.heading), 0, Math.sin(car.ride.fall.heading)); // (not spinning along with the bike)
    if (tmp.lengthSq() > 0.01) fwd.copy(tmp.normalize());
    // The camera stays a fixed distance behind the car at any speed: only its direction and
    // height are smoothed (smoothing the position made it fall far behind when driving fast).
    if (firstFrame) camFwd.copy(fwd);
    camFwd.lerp(fwd, 1 - Math.exp(-dt * 5));
    if (camFwd.lengthSq() < 1e-4) camFwd.copy(fwd);
    camFwd.normalize();
    const far = view === 1 ? 1.6 : 1, up = air!.active ? (craft?.craft === 'glider' && craft.grounded ? 1 : craft ? (camera.aspect < 1 ? 2.8 : 2) : 1.6) : 0, bonnet = view === 2 && (!walker || (!!craft && !craft.trick)) && !skyRace.racing && !car.fallen, way = lookBack ? -1 : 1;
    const camY = p.y + (up ? 1.6 + up * 1.4 : walker ? 2.6 : 4) * far;
    camPos.set(p.x, firstFrame ? camY : camPos.y + (camY - camPos.y) * (1 - Math.exp(-dt * 6)), p.z).addScaledVector(camFwd, way * far * (up ? -5.5 - up * 3.6 : walker ? -6 - Math.min(1.6, walker.speed * 0.13) : -9));
    camera.position.copy(camPos);
    viewer.x = p.x;
    viewer.y = air!.height;
    sieve(dt, air!.height > 15);
    viewer.z = p.z;
    // Keep the camera out of bridges, tunnels and walls: below any ceiling over the car, and in
    // front of anything solid between the car and the camera (only static things count).
    if (bonnet && craft) camera.position.set(p.x, p.y + 1.7, p.z).addScaledVector(fwd, 1.2);
    else if (bonnet) camera.position.set(p.x, p.y + (car.bike ? 1.25 : 0.95), p.z).addScaledVector(fwd, car.bike ? 0.45 : 0.75);
    else {
      const head = { x: p.x, y: p.y + 1.2, z: p.z };
      const solid = (c: RAPIER.Collider) => c.shape.type !== RAPIER.ShapeType.Cylinder && !c.isSensor(); // not trees, lamp posts, track posts
      const cast = (d: { x: number; y: number; z: number }, max: number) =>
        world.castRay(new RAPIER.Ray(head, d), max, true, RAPIER.QueryFilterFlags.ONLY_FIXED, undefined, undefined, undefined, solid);
      const up = cast({ x: 0, y: 1, z: 0 }, 6);
      if (up) camera.position.y = Math.min(camera.position.y, head.y + Math.max(0.3, up.timeOfImpact - 0.5));
      const dx = camera.position.x - head.x, dy = camera.position.y - head.y, dz = camera.position.z - head.z;
      const len = Math.hypot(dx, dy, dz);
      if (len > 0.5) {
        const hit = cast({ x: dx / len, y: dy / len, z: dz / len }, len);
        // Pull in at once when something is in the way; move back out smoothly.
        const want = hit ? Math.max(1.5, hit.timeOfImpact - 0.4) / len : 1;
        camPull = want < camPull ? want : Math.min(want, camPull + dt * 0.8);
        camera.position.set(head.x + dx * camPull, head.y + dy * camPull, head.z + dz * camPull);
      }
    }
    if (shake > 0.01) {
      camera.position.x += (Math.random() - 0.5) * shake;
      camera.position.y += (Math.random() - 0.5) * shake;
      camera.position.z += (Math.random() - 0.5) * shake;
      shake *= Math.exp(-dt * 5);
    }
    if (bonnet) lookAt.copy(camera.position).addScaledVector(fwd, 10 * way).setY(camera.position.y - 0.5);
    else if (up) lookAt.set(p.x, p.y - 0.4 - Math.min(2.5, air!.height * 0.05), p.z).addScaledVector(fwd, 7 * way); // a bit down: there is the city
    else lookAt.set(p.x, p.y + 1, p.z).addScaledVector(fwd, 3 * way);
    // While you choose who you are, the city turns slowly round your car.
    if (document.body.classList.contains('starting') && !calm) {
      const a = now / 9000;
      camera.position.set(p.x + Math.cos(a) * 15, p.y + 7, p.z + Math.sin(a) * 15);
      lookAt.set(p.x, p.y + 1.5, p.z);
    }
    camera.lookAt(lookAt);
    crashFx.update(dt, camera);
    // High up the shadows round you are too small to see: they stay as they are, and cost nothing.
    const shade = air!.height < 70;
    if (shade) {
      sun.position.set(p.x, 0, p.z).addScaledVector(SUN_DIR, 150);
      sun.target.position.set(p.x, 0, p.z);
    }
    markers.children.forEach((b) => (b.children[1].rotation.y += dt));


    // HUD.
    speedEl.textContent = String(Math.round(Math.abs(walker ? walker.speed : car.speed) * 3.6));
    streetTimer -= dt;
    if (streetTimer <= 0) {
      streetTimer = 0.5;
      const near = nearestRoad(map, p.x, p.z, (r) => !!r.name);
      streetEl.textContent = near.dist2 < 20 * 20 ? near.road!.name : '';
    }
    wantedEl.classList.toggle('hidden', police.stars === 0 && police.meter < 1);
    starsEl.textContent = police.stars ? '★'.repeat(police.stars) + '☆'.repeat(3 - police.stars) : '☆☆☆';
    meterEl.style.width = `${police.meter}%`;
    meterEl.style.background = police.meter >= STAR_LEVELS[0] ? '#ff3b30' : '#ffb340';

    if (guide && !runner.active && Math.hypot(guide.where[0] - p.x, guide.where[1] - p.z) < 20) {
      guide = null; // arrived
      refreshMarkers();
    }
    const status = air!.status();
    if (status && eggHud.textContent !== status) eggHud.textContent = status;
    const hud = talk!.hud() ?? jobs!.hud() ?? air!.hud();
    // In a street race the arrows on the road show the way.
    const tg = streetRace!.racing ? null : (runner.target ?? jobs!.target ?? talk!.target ?? air!.target() ?? guide?.where ?? life.target());
    missionEl.classList.toggle('hidden', !runner.active && !hud);
    missionTitleEl.classList.toggle('job', !!hud);
    if (hud) {
      missionTitleEl.textContent = hud.title;
      missionTimerEl.textContent = hud.timer;
      missionTimerEl.classList.toggle('low', hud.low);
    }
    arrowEl.classList.toggle('hidden', !tg);
    if (tg) {
      if (runner.active) {
        missionTitleEl.textContent = runner.active.def.title[getLang()];
        missionTimerEl.textContent = fmtTime(runner.timeLeft);
        missionTimerEl.classList.toggle('low', runner.timeLeft < 15);
      }
      // Arrow relative to the camera's view direction.
      const cf = camera.getWorldDirection(tmp);
      const len = Math.hypot(cf.x, cf.z) || 1;
      const fx = cf.x / len, fz = cf.z / len;
      const vx = tg[0] - p.x, vz = tg[1] - p.z;
      const ang = Math.atan2(vx * -fz + vz * fx, vx * fx + vz * fz);
      needleEl.style.transform = `rotate(${ang}rad)`;
      arrowDistEl.textContent = `${Math.round(Math.hypot(vx, vz))} m`;
    }

    sky.update(camera, now / 1000);
    decor.update(now / 1000, p.x, p.z, air!.height);
    frameNo++;
    if ((frameNo % 2 === 0 && shade) || firstFrame) renderer.shadowMap.needsUpdate = true;
    // Behind a screen the city stands still: a weaker computer draws it less often.
    if (!paused || !weak || frameNo % 4 === 0 || firstFrame) renderer.render(scene, camera);
    // Dynamic resolution: if frames are slow for a while, draw fewer pixels (and more again when fast).
    frameAvg = frameAvg * 0.95 + dt * 1000 * 0.05;
    if (now - lastResize > 2000) {
      const target = frameAvg > 30 ? Math.max(0.75, pixelRatio - 0.25) : frameAvg < 18 ? Math.min(Math.min(window.devicePixelRatio, 1.5), pixelRatio + 0.25) : pixelRatio;
      if (target !== pixelRatio) {
        pixelRatio = target;
        renderer.setPixelRatio(pixelRatio);
        lastResize = now;
      }
    }
    if (firstFrame) {
      mark('first frame');
      console.info('startup', marks.map(([n, t]) => `${n} ${t}ms`).join(' · '));
      loadingEl.classList.add('hidden');
      firstFrame = false;
    }
  }

  // (Asks for the next frame first: if something ever goes wrong in one frame, the game carries on.)
  const loop = (now: number) => {
    requestAnimationFrame(loop);
    frame(now);
  };
  requestAnimationFrame(loop);

  // Testing aids (only in the dev server, never on the website): ?grade=g5 skips the start screen,
  // ?wanted=2 starts a chase, ?garage=sport opens the garage with that car, ?people shows people.
  if (import.meta.env.DEV) {
    const qs = new URLSearchParams(location.search);
    const qGrade = qs.get('grade') as typeof progress.grade;
    if (qGrade && GRADES.includes(qGrade)) progress.grade = qGrade;
    if (qs.has('people')) {
      // ?people: a few people in front of the car (to check how they look).
      const c = car.body.translation();
      const q = car.body.rotation();
      const fx = 1 - 2 * (q.y * q.y + q.z * q.z), fz = 2 * (q.x * q.z - q.w * q.y);
      for (let i = 0; i < 6; i++) people.placeAt(i % 2 ? 'cyclist' : 'walker', c.x + fx * (8 + i * 2) - fz * (i - 2.5) * 1.6, c.z + fz * (8 + i * 2) + fx * (i - 2.5) * 1.6, i * 1.1);
    }
    if (qs.get('wanted')) police.addCrash(STAR_LEVELS[Math.min(2, Number(qs.get('wanted')) - 1)]);
    const qJob = qs.get('job') as JobKind; // ?job=taxi|ambulance|fire|police
    if (JOB_KINDS.includes(qJob)) jobs!.test(qJob);
    if (qs.get('loot')) jobs!.testLoot(Number(qs.get('loot')) - 1); // ?loot=1..4: a getaway from that spot
    if (qs.get('event')) window.setTimeout(() => life.test(qs.get('event') as 'dog', car.body.translation().x, car.body.translation().z), 500); // ?event=icecream|ducks|dog|party
    if (qs.get('race')) streetRace!.test(Number(qs.get('race')) - 1); // ?race=1..4
    if (qs.get('sky')) skyRace.test(Math.max(0, Math.min(2, Number(qs.get('sky')) - 1))); // ?sky=1..3: straight onto a sky track
    if (qs.has('bike')) window.setTimeout(() => { // ?bike: straight onto a bicycle
      const c = car.body.translation();
      foot!.ride(BICYCLE.colors[1], { x: c.x, z: c.z, heading: 0 });
    }, 300);
    if (qs.has('talk')) window.setTimeout(() => { // ?talk: on foot beside someone with a favour
      foot!.getOut();
      const w = foot!.walker!;
      const p = people.placeAt('walker', w.x + Math.cos(w.heading) * 1.4, w.z + Math.sin(w.heading) * 1.4, w.heading + Math.PI);
      p.quest = true;
    }, 300);
    if (qs.get('fly')) window.setTimeout(() => { // ?fly=plane|heli|glider: in the air at once; ?fly=tower: at the foot of the highest building
      const what = qs.get('fly') as Craft;
      if (CRAFTS.includes(what)) air!.test(what);
      else foot!.spawn(-478, 0, 511, Math.PI);
    }, 300);
    if (qs.has('pies')) window.setTimeout(() => (foot!.getOut(), party!.start(null)), 300); // ?pies: a pie fight at once
    if (qs.get('home')) window.setTimeout(() => (foot!.getOut(), house!.visit(Number(qs.get('home')) - 1)), 300); // ?home=1..16: inside that home
    if (qs.get('shop')) window.setTimeout(() => (foot!.getOut(), house!.visit(Number(qs.get('shop')) - 1, true)), 300); // ?shop=1..3
    if (qs.get('garage')) {
      progress.owned = [...new Set([...progress.owned, qs.get('garage')!])];
      progress.carId = qs.get('garage')!;
      buildPlayer();
      flow(() => openGarage(progress, progress.grade, () => {
        save();
        buildPlayer();
      }));
    }
  }

  // First visit: choose language and grade.
  if (!progress.grade) {
    flow(async () => {
      progress.grade = await startScreen(null, { id: progress.who, pick: become });
      save();
    });
  }

  // Handy for debugging in the browser console.
  (window as unknown as { game: unknown }).game = { decor, renderer, people, car: () => car, world, map, scene, camera, police, runner, progress, traffic, addBuilt, minimap, remotes, room: () => room, jobs, streetRace, life, foot, air, talk, party, funfair, house, games, fly: { BALLOONS, COURSES, PHOTOS, TARGETS }, input: () => input };
}

start().catch((err) => {
  loadingEl.textContent = String(err);
  console.error(err);
});
