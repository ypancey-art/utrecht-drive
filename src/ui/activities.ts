// City jobs and silly getaways: the start spots, the vehicle on loan, what you see and the pop-ups.
// One activity at a time. The rules are in game/jobs.ts and game/getaways.ts.
import * as THREE from 'three';
import { t, type TextKey } from '../i18n';
import type { MapData, Pt } from '../game/mapData';
import type { Car, DriveInput } from '../game/car';
import { CARS } from '../game/cars';
import type { RoadGraph } from '../game/roadGraph';
import type { Progress } from '../game/progress';
import type { Police } from '../game/police';
import type { Traffic } from '../game/traffic';
import type { CarModel } from '../art/carModels';
import { Runaway } from '../game/runaway';
import { CLINICS, JOB_CARS, JOB_ICONS, JOB_KINDS, JOB_SPOTS, Shift, cityPlaces, fireSite, namedPlace, routeLength, type JobKind, type Place, type ShiftEvent } from '../game/jobs';
import { beam } from '../art/markers';
import { clinicSign, disposeMesh, emoji, flames, jobKit, waterJet } from '../art/jobMeshes';
import { makePersonVisual } from '../art/peopleMeshes';
import { sound } from '../audio/sound';
import { Getaway, LOOT_SPOTS, getawayReward, randomHideout, randomLoot, type Loot } from '../game/getaways';
import { lootMesh } from '../art/lootMeshes';
import { button, dialog, mathGate, toast } from './ui';

export interface Loan { id: string; paint: number }

export interface ActivityDeps {
  scene: THREE.Scene;
  map: MapData;
  graph: RoadGraph;
  progress: Progress;
  car: () => Car;
  model: () => CarModel;
  save: () => void;
  flow: (fn: () => Promise<void>) => void;
  police: Police;
  traffic: Traffic;
  world: ConstructorParameters<typeof Runaway>[0];
  onStreet: (x: number, z: number) => boolean;
  /** Swaps the player's car for a job vehicle, or back to their own (null). */
  lend: (loan: Loan | null) => void;
  carVisual: (carId: string, paint: number) => { model: CarModel; sync: (car: Car) => void; dispose: () => void };
  /** Puts the loot on the car (or takes it off: null). */
  carry: (loot: THREE.Object3D | null) => void;
  /** Something started or stopped: the game updates its markers. */
  changed: () => void;
  addSpot: (x: number, z: number, icon: string) => void;
}

export interface Hud { title: string; timer: string; low: boolean }
const fmt = (s: number) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;

interface Running {
  shift: Shift;
  kit: ReturnType<typeof jobKit>;
  runaway: Runaway | null;
  runawayLook: ReturnType<ActivityDeps['carVisual']> | null;
  /** Things in the city for the current job (markers, people, flames). */
  props: THREE.Group;
  person: ReturnType<typeof makePersonVisual> | null;
  personAt: Pt | null;
  fire: ReturnType<typeof flames> | null;
  water: ReturnType<typeof waterJet> | null;
}

export function activities(d: ActivityDeps) {
  const { scene, map, graph, progress, car, flow } = d;
  const places = cityPlaces(map, graph);
  const clinics = CLINICS.map((n) => namedPlace(map, n));
  const jobSpots = JOB_KINDS.map((kind) => ({ kind, at: namedPlace(map, JOB_SPOTS[kind]) }));

  // Start spots, shown when nothing else is going on.
  const spots = new THREE.Group();
  scene.add(spots);
  const marker = (at: Pt, color: 'job' | 'loot', icon: string) => {
    const g = beam(color, 6);
    const e = emoji(icon, 3);
    e.position.y = 5;
    g.add(e);
    g.position.set(at[0], 0, at[1]);
    return g;
  };
  for (const s of jobSpots) {
    spots.add(marker(s.at.p, 'job', JOB_ICONS[s.kind]));
    d.addSpot(s.at.p[0], s.at.p[1], JOB_ICONS[s.kind]);
  }
  for (const c of clinics) {
    const sign = clinicSign();
    sign.position.set(c.p[0] + 7, 0, c.p[1] + 7);
    scene.add(sign);
    d.addSpot(c.p[0], c.p[1], '🏥');
  }

  // Loot lies waiting at its spots; each gets something else after you have been.
  const lootSpots = LOOT_SPOTS.map((name, i) => {
    const at = namedPlace(map, name), g = marker(at.p, 'loot', '🎁');
    spots.add(g);
    d.addSpot(at.p[0], at.p[1], '🎁');
    const spot = { id: `loot${i}`, at, g, loot: null as unknown as Loot, mesh: null as THREE.Group | null };
    fill(spot);
    return spot;
  });
  function fill(spot: { at: Place; g: THREE.Group; loot: Loot; mesh: THREE.Group | null }) {
    if (spot.mesh) disposeMesh(spot.mesh);
    spot.loot = randomLoot();
    spot.mesh = lootMesh(spot.loot.id);
    spot.mesh.scale.setScalar(1.6);
    spot.mesh.position.y = 0.3;
    spot.g.add(spot.mesh);
  }
  let getaway: { run: Getaway; mesh: THREE.Group; goal: THREE.Group } | null = null;
  const lootName = (l: Loot) => t(`loot_${l.id}`);

  let job: Running | null = null;
  let asked = ''; // the spot we asked at; asked again only after driving away
  let time = 0;
  let input: DriveInput = { throttle: 0, steer: 0, handbrake: false };
  const quit = button('', () => stop(true));
  quit.id = 'quit-activity';
  quit.className = 'hidden';
  document.body.append(quit);

  function clearProps(j: Running) {
    j.person?.dispose();
    j.person = null;
    j.personAt = null;
    for (const c of [...j.props.children]) disposeMesh(c);
    j.fire = j.water = null;
  }

  /** Puts up what belongs to the current leg of the job. */
  function dress(j: Running) {
    clearProps(j);
    const s = j.shift;
    if (s.stage === 'chase') return;
    const goal = s.site ? s.site.road : s.target;
    const g = beam('target', s.stage === 'spray' ? 6 : 11);
    g.position.set(goal[0], 0, goal[1]);
    j.props.add(g);
    if (s.site) {
      const [x, z] = s.site.fire;
      j.fire = flames();
      // Just outside the wall, partly up it.
      const dx = goal[0] - x, dz = goal[1] - z, len = Math.hypot(dx, dz) || 1;
      j.fire.group.position.set(x + (dx / len) * 0.8, Math.min(s.site.height * 0.5, 4), z + (dz / len) * 0.8);
      j.water = waterJet();
      j.water.group.visible = false;
      j.props.add(j.fire.group, j.water.group);
    } else if (s.stage === 'pickup') {
      j.person = makePersonVisual(scene, 'walker');
      // Beside the street, not under the car.
      const n = graph.nearest(goal[0], goal[1]), nb = graph.pts[graph.edges[n][0] ?? n];
      const dx = nb[0] - goal[0], dz = nb[1] - goal[1], len = Math.hypot(dx, dz) || 1;
      j.personAt = [goal[0] - (dz / len) * 4, goal[1] + (dx / len) * 4];
      const sign = emoji(s.kind === 'ambulance' ? '🤕' : '👋', 1.4);
      sign.position.set(j.personAt[0], 2.7, j.personAt[1]);
      j.props.add(sign);
      if (s.kind === 'ambulance') {
        const bandage = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.07, 6, 12).rotateX(Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0xffffff }));
        bandage.position.set(j.personAt[0], 1.62, j.personAt[1]);
        j.props.add(bandage);
      }
    }
  }

  function startJob(kind: JobKind) {
    d.police.clear();
    const at = jobSpots.find((s) => s.kind === kind)!.at;
    d.lend(JOB_CARS[kind]);
    const spec = CARS.find((c) => c.id === JOB_CARS[kind].id)!;
    const kit = jobKit(kind, spec.dims!);
    d.model().body.add(kit.group);
    const p = car().body.translation();
    const shift = new Shift(kind, places, clinics, () => fireSite(map, graph), [p.x, p.z], routeLength(graph));
    const props = new THREE.Group();
    scene.add(props);
    job = { shift, kit, props, runaway: null, runawayLook: null, person: null, personAt: null, fire: null, water: null };
    if (kind === 'police') {
      job.runaway = new Runaway(d.world, graph, at.p, d.onStreet);
      job.runawayLook = d.carVisual('coupe', 0xd8231f);
      const sign = emoji('💨', 2);
      sign.position.y = 2.6;
      job.runawayLook.model.body.add(sign);
    }
    if (kind === 'ambulance' || kind === 'fire') d.traffic.siren = car();
    dress(job);
    quit.textContent = t('jobStop');
    quit.classList.remove('hidden');
    spots.visible = false;
    d.changed();
    if (kind === 'fire') toast(t('fireHint'), 5);
  }

  function startGetaway(spot: (typeof lootSpots)[number]) {
    const loot = spot.loot, hideout = randomHideout(map, spot.at.p);
    const mesh = lootMesh(loot.id);
    mesh.rotation.y = 0.8; // at an angle: the bicycle is not just a stripe from behind
    const goal = marker(hideout.p, 'loot', '🏠');
    scene.add(goal);
    getaway = { run: new Getaway(loot, hideout, [car().body.translation().x, car().body.translation().z], d.police), mesh, goal };
    d.carry(mesh);
    fill(spot);
    spots.visible = false;
    quit.textContent = t('jobStop');
    quit.classList.remove('hidden');
    d.changed();
    toast(t('policeComing'), 2.5);
  }

  function endGetaway() {
    if (!getaway) return;
    d.carry(null);
    disposeMesh(getaway.mesh);
    disposeMesh(getaway.goal);
    getaway = null;
    spots.visible = true;
    quit.classList.add('hidden');
    d.changed();
  }

  const offerLoot = (spot: (typeof lootSpots)[number]) =>
    flow(async () => {
      const go = await dialog(`${spot.loot.icon} ${t('lootAsk', { loot: lootName(spot.loot) })}`, t('lootAskBody', { stars: '★'.repeat(spot.loot.stars) }),
        [{ label: t('notNow'), value: false }, { label: t('lootGo'), value: true, primary: true }]);
      if (go) startGetaway(spot);
    });

  /** Ends whatever is running and gives the player their own car back. */
  function stop(summary: boolean) {
    if (getaway) {
      d.police.clear();
      endGetaway();
    }
    if (!job) return;
    if (!job) return;
    const { shift, kit, runaway, runawayLook, props } = job;
    clearProps(job);
    props.removeFromParent();
    disposeMesh(kit.group);
    runaway?.dispose();
    if (runawayLook) runawayLook.dispose();
    job = null;
    d.traffic.siren = null;
    const k = JOB_KINDS.indexOf(shift.kind);
    progress.jobBest[k] = Math.max(progress.jobBest[k], shift.done);
    d.save();
    d.lend(null);
    asked = shift.kind;
    quit.classList.add('hidden');
    spots.visible = true;
    d.changed();
    if (summary && shift.earned) shiftOver(shift.done, shift.earned);
  }

  /** The only sum in a shift: optional, at the very end. */
  const shiftOver = (done: number, earned: number) =>
    flow(async () => {
      const double = await dialog(t('shiftOver'), t('shiftBody', { n: done, c: earned }),
        [{ label: t('shiftDouble'), value: true }, { label: t('shiftDone'), value: false, primary: true }]);
      if (double && progress.grade && (await mathGate(1, progress.grade))) {
        progress.coins += earned;
        d.save();
        sound.coin();
        toast(t('jobDone', { n: earned }), 2);
      }
    });

  const offerJob = (kind: JobKind) =>
    flow(async () => {
      const best = progress.jobBest[JOB_KINDS.indexOf(kind)];
      const go = await dialog(`${JOB_ICONS[kind]} ${t(`job_${kind}`)}`, t(`jobAsk_${kind}`) + (best ? `\n\n${t('jobBest', { n: best })}` : ''),
        [{ label: t('notNow'), value: false }, { label: t('jobGo'), value: true, primary: true }]);
      if (go) startJob(kind);
    });

  function handle(j: Running, ev: ShiftEvent) {
    const s = j.shift;
    if (!ev) return;
    if (ev === 'pickup') {
      sound.coin();
      toast(t(s.kind === 'taxi' ? (`taxiLine${Math.floor(Math.random() * 6)}` as TextKey) : 'patientLine'), 3.5);
    } else if (ev === 'done') {
      progress.coins += s.last.coins;
      const k = JOB_KINDS.indexOf(s.kind);
      progress.jobBest[k] = Math.max(progress.jobBest[k], s.done);
      d.save();
      sound.coin();
      const coins = s.combo > 1 ? t('jobDoneCombo', { n: s.last.coins, combo: s.combo }) : t('jobDone', { n: s.last.coins });
      const line = s.kind === 'taxi' ? t('taxiThanks') : s.kind === 'fire' ? t('fireOut') : s.kind === 'police' ? t('runawayStopped') : '';
      toast(line ? `${line} ${coins}` : coins, 3);
    } else toast(t('jobTimeout'), 2.5);
    dress(j);
  }

  return {
    get active() {
      return !!job || !!getaway;
    },
    /** Where the arrow should point. */
    get target(): Pt | null {
      if (getaway) return getaway.run.hideout.p;
      if (!job) return null;
      const s = job.shift;
      return s.site ? s.site.road : s.target;
    },
    hud(): Hud | null {
      if (getaway) return { title: `${getaway.run.loot.icon} ${t('lootTitle')}`, timer: '', low: false };
      if (!job) return null;
      const s = job.shift;
      let title: string;
      if (s.kind === 'taxi') title = t(s.stage === 'pickup' ? 'taxiPickup' : 'taxiDeliver', { place: s.place });
      else if (s.kind === 'ambulance') title = s.stage === 'pickup' ? t('ambulancePickup', { place: s.place }) : t('ambulanceDeliver', { pct: Math.round(s.comfort * 100) });
      else if (s.kind === 'fire') title = s.water > 0 ? t('fireSpray', { pct: Math.round(s.water * 100) }) : t('fireDrive', { place: s.place });
      else title = t('policeChase', { pct: Math.round(job.runaway!.meter * 100) });
      return { title: `${title} · ${t('jobStatus', { n: s.done, c: s.earned })}`, timer: fmt(s.timeLeft), low: s.timeLeft < 15 };
    },
    /** Other cars the traffic should look out for. */
    cars: (): Car[] => (job?.runaway ? [job.runaway.car] : []),
    /** How far away a siren sounds. */
    siren: () => (job && job.shift.kind !== 'taxi' ? 150 : Infinity),
    dots: (): [number, number, string, string][] => {
      const p = job?.runaway?.car.body.translation();
      return p ? [[p.x, p.z, '#ff2020', '']] : [];
    },
    /** What the police did this frame. True: it was about the loot (no fine, no coins for escaping). */
    police(chase: 'caught' | 'escaped' | null): boolean {
      if (!getaway) return false;
      const p = car().body.translation(), loot = getaway.run.loot;
      const end = getaway.run.update(chase, p.x, p.z);
      if (!end) return true;
      endGetaway();
      if (end === 'won') {
        const coins = getawayReward(loot), name = lootName(loot);
        progress.coins += coins;
        d.save();
        sound.coin();
        toast(t('lootWon', { loot: name[0].toUpperCase() + name.slice(1), n: coins }), 3.5);
      } else toast(t(`lootLost${Math.floor(Math.random() * 3)}` as TextKey), 3.5);
      return true;
    },
    controls(c: DriveInput) {
      input = c;
      return c;
    },
    /** One physics step. */
    step(dt: number) {
      job?.runaway?.step(dt, car());
    },
    stunt() {
      if (job?.shift.stunt()) toast(t('taxiStunt'), 2);
    },
    /** Once per frame while driving. canOffer: no mission, chase, race or screen. */
    frame(dt: number, canOffer: boolean, idle: boolean) {
      time += dt;
      const c = car(), p = c.body.translation();
      if (getaway) return;
      if (!job) {
        spots.visible = idle;
        for (const s of lootSpots) s.mesh!.rotation.y = time;
        let near = false;
        for (const s of jobSpots) {
          const dist = Math.hypot(p.x - s.at.p[0], p.z - s.at.p[1]);
          if (asked === s.kind && dist < 16) near = true;
          if (canOffer && dist < 7 && p.y < 2 && asked !== s.kind) {
            asked = s.kind;
            near = true;
            offerJob(s.kind);
          }
        }
        for (const s of lootSpots) {
          const dist = Math.hypot(p.x - s.at.p[0], p.z - s.at.p[1]);
          if (asked === s.id && dist < 16) near = true;
          if (canOffer && dist < 7 && p.y < 2 && asked !== s.id) {
            asked = s.id;
            near = true;
            offerLoot(s);
          }
        }
        if (!near) asked = '';
        return;
      }
      const j = job, s = j.shift;
      j.kit.flash(time);
      const v = c.body.linvel();
      const state = { x: p.x, z: p.z, speed: c.speed, vx: v.x, vz: v.z, handbrake: input.handbrake };
      const at = j.runaway?.car.body.translation();
      if (at) {
        s.target = [at.x, at.z];
        j.runawayLook!.sync(j.runaway!.car);
      }
      const site = s.site;
      handle(j, s.update(dt, state));
      if (j.runaway?.catching(dt, c)) {
        handle(j, s.caught());
        j.runaway.again([p.x, p.z]);
      }
      if (j.fire && j.water && site === s.site) {
        j.fire.flicker(time);
        j.fire.group.scale.setScalar(1.5 * Math.max(0.2, 1 - s.water * 0.8));
        // Arrived: take the beam away, so the flames are in full view.
        j.props.children[0].visible = Math.hypot(p.x - s.target[0], p.z - s.target[1]) > 25;
        j.water.group.visible = s.spraying(state);
        if (j.water.group.visible) j.water.spray(new THREE.Vector3(p.x, p.y + 1.4, p.z), j.fire.group.position, time);
      }
      if (j.person && j.personAt) {
        const [x, z] = j.personAt;
        j.person.sync(x, z, Math.atan2(p.z - z, p.x - x), time * 3, 0);
      }
    },
    /** Menu: the job start spots, nearest first. */
    jobList(): { kind: JobKind; at: Place; dist: number }[] {
      const p = car().body.translation();
      return jobSpots.map((s) => ({ ...s, dist: Math.hypot(p.x - s.at.p[0], p.z - s.at.p[1]) })).sort((a, b) => a.dist - b.dist);
    },
    /** Menu: the nearest loot. */
    nearestLoot(): Pt {
      const p = car().body.translation(), d2 = (s: (typeof lootSpots)[number]) => Math.hypot(p.x - s.at.p[0], p.z - s.at.p[1]);
      return lootSpots.reduce((a, b) => (d2(b) < d2(a) ? b : a)).at.p;
    },
    stop: () => stop(false),
    finish: () => stop(true),
    /** Testing: start a job straight away. */
    test: (kind: JobKind) => startJob(kind),
    testLoot: (i: number) => startGetaway(lootSpots[i] ?? lootSpots[0]),
  };
}
