// What you see of the street life: secret stunt spots, things to smash and little city events.
import * as THREE from 'three';
import { t, getLang, type TextKey } from '../i18n';
import type { MapData } from '../game/mapData';
import type { RoadGraph } from '../game/roadGraph';
import type { RoadGrid } from '../game/scenery';
import type { Progress } from '../game/progress';
import { SPOTS, SPOT_COINS, findSpot } from '../game/spots';
import { Smash, smashPlaces, ballPlace, BALL_R, type SmashKind } from '../game/smash';
import { CityEvents, DUCKS, EVENT_COINS, type CityEvent, type EventKind } from '../game/events';
import { emoji, disposeMesh } from '../art/jobMeshes';
import { beam } from '../art/markers';
import { lootMesh } from '../art/lootMeshes';
import { railCar } from '../art/railCar';
import { sound } from '../audio/sound';
import { toast } from './ui';

interface Deps {
  scene: THREE.Scene;
  map: MapData;
  graph: RoadGraph;
  grid: RoadGrid;
  water: { contains(x: number, z: number): boolean };
  progress: Progress;
  save: () => void;
  /** Points for something fun. */
  reward: (points: number) => void;
}

export interface Who { x: number; y: number; z: number; vx: number; vz: number }

export function streetLife({ scene, map, graph, grid, water, progress, save, reward }: Deps) {
  // --- Stunt spots: a star over every one you haven't found, seen when you're close. ---
  const stars = SPOTS.map((s) => {
    const e = emoji('⭐', 2);
    e.position.set(s.x, 6, s.z);
    e.visible = false;
    scene.add(e);
    return e;
  });

  // --- Things to smash. ---
  const blocked = (x: number, z: number) => Math.abs(x) > 900 || Math.abs(z) > 900 || (water.contains(x, z) && grid.edgeDistance(x, z) > 0.3);
  const smash = new Smash([ballPlace(map), ...smashPlaces(map, grid, (x, z) => water.contains(x, z))], blocked);
  const make = (kind: SmashKind, geo: THREE.BufferGeometry, color: number) => {
    const total = smash.groups.filter((g) => g.kind === kind).reduce((n, g) => n + g.pieces.length, 0);
    const mesh = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ color }), total);
    mesh.frustumCulled = false;
    scene.add(mesh);
    return mesh;
  };
  const meshes = {
    boxes: make('boxes', new THREE.BoxGeometry(1, 1, 1), 0xc89a5b),
    pins: make('pins', new THREE.CylinderGeometry(0.25, 0.55, 2.2, 8), 0xf4f4f2),
    stall: make('stall', new THREE.BoxGeometry(1, 1, 1), 0xe0662b),
    ball: make('ball', new THREE.IcosahedronGeometry(0.5, 1), 0xffffff),
  };
  (meshes.ball.material as THREE.MeshLambertMaterial).flatShading = true;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), size = new THREE.Vector3(), axis = new THREE.Vector3();
  function drawSmash() {
    const at = { boxes: 0, pins: 0, stall: 0, ball: 0 };
    for (const g of smash.groups)
      for (const p of g.pieces) {
        axis.set(Math.sin(p.tumble), 0, -Math.cos(p.tumble));
        q.setFromAxisAngle(axis, p.spin);
        size.setScalar(p.size);
        meshes[g.kind].setMatrixAt(at[g.kind]++, m.compose(pos.set(p.x, p.y, p.z), q, size));
      }
    for (const mesh of Object.values(meshes)) mesh.instanceMatrix.needsUpdate = true;
  }
  drawSmash();

  // --- City events. ---
  const events = new CityEvents(map, graph);
  let look: { e: CityEvent; group: THREE.Group; van: ReturnType<typeof railCar> | null } | null = null;
  function undress() {
    if (!look) return;
    look.van?.dispose();
    disposeMesh(look.group);
    look = null;
  }
  function dress(e: CityEvent) {
    undress();
    const group = new THREE.Group();
    let van: ReturnType<typeof railCar> | null = null;
    if (e.kind === 'icecream') {
      van = railCar(scene, 'minivan', 0xff8fc7);
      const cone = emoji('🍦', 3);
      cone.name = 'cone';
      group.add(cone);
    } else if (e.kind === 'ducks') {
      for (let i = 0; i < DUCKS; i++) {
        const d = lootMesh('duck');
        d.scale.setScalar(i ? 0.45 : 0.8);
        group.add(d);
      }
    } else if (e.kind === 'dog') {
      const dog = emoji('🐕', 2.2);
      dog.position.y = 1.1;
      group.add(e.step ? beam('target', 7) : dog, ...(e.step ? [emoji('🏠', 3)] : []));
      if (e.step) group.children[1].position.y = 5;
    } else {
      const colours = [0xff4d6d, 0x4dabff, 0xffd23f, 0x3ddc84, 0xc77dff];
      colours.forEach((c, i) => {
        const b = new THREE.Mesh(new THREE.SphereGeometry(0.7, 10, 8), new THREE.MeshLambertMaterial({ color: c }));
        b.position.set(Math.cos(i * 1.26) * 4, 3 + (i % 3), Math.sin(i * 1.26) * 4);
        group.add(b);
      });
      const cake = emoji('🎉', 3);
      cake.position.y = 6;
      group.add(cake);
    }
    scene.add(group);
    look = { e, group, van };
  }
  function drawEvent(e: CityEvent, dt: number, time: number) {
    if (!look) return;
    const { group, van } = look;
    group.position.set(e.x, 0, e.z);
    if (van) {
      van.place(e.x, e.z, e.dx, e.dz, 9, dt);
      group.children[0].position.y = 4 + Math.sin(time * 5) * 0.3;
    }
    if (e.kind === 'ducks')
      group.children.forEach((d, i) => {
        // In a line behind mum; flapping aside when startled.
        const hop = e.scared ? Math.abs(Math.sin(time * 9 + i)) : Math.abs(Math.sin(time * 6 + i)) * 0.1;
        d.position.set(-e.dx * i * 1.1 + (e.scared ? -e.dz * ((i % 2) * 3 - 1.5) : 0), hop, -e.dz * i * 1.1 + (e.scared ? e.dx * ((i % 2) * 3 - 1.5) : 0));
        d.rotation.y = Math.atan2(-e.dz, e.dx);
      });
  }
  const eventText = (kind: EventKind, stage: 'new' | 'next' | 'done') => t(`event_${kind}_${stage}` as TextKey, { n: EVENT_COINS[kind] });
  let time = 0, shown = 0;

  return {
    smash,
    events,
    /** A jump that landed: maybe a secret spot. */
    landed(x: number, z: number, air: number, upY: number) {
      const s = findSpot(progress, x, z, air, upY);
      if (!s) return;
      save();
      sound.coin();
      toast(t('spotFound', { name: s[getLang()], a: progress.spots.length, b: SPOTS.length, n: SPOT_COINS }), 4);
    },
    /** Where the event arrow points, if anywhere. */
    target: (): [number, number] | null => (events.current ? [events.current.x, events.current.z] : null),
    dots: (): [number, number, string, string][] => (events.current ? [[events.current.x, events.current.z, '#ff8fc7', '']] : []),
    test(kind: EventKind, x: number, z: number) {
      dress(events.start(kind, x, z));
    },
    cancel() {
      events.cancel();
      undress();
    },
    update(dt: number, who: Who, free: boolean) {
      time += dt;
      for (const g of smash.update(dt, who.x, who.z, who.vx, who.vz, who.y)) {
        sound.crash(0.35);
        if (g.kind !== 'ball') reward(5);
      }
      if (smash.flying || (shown += dt) > 0.5) {
        drawSmash();
        shown = 0;
      }
      stars.forEach((s, i) => {
        const near = Math.hypot(SPOTS[i].x - who.x, SPOTS[i].z - who.z) < 90;
        s.visible = near && !progress.spots.includes(SPOTS[i].id);
      });
      const before = events.current;
      const r = events.update(dt, free, who.x, who.z, Math.hypot(who.vx, who.vz));
      const e = events.current;
      if (r === 'new' || r === 'next') {
        dress(e!);
        toast(eventText(e!.kind, r), 4);
      } else if (r === 'done') {
        progress.coins += EVENT_COINS[before!.kind];
        save();
        sound.coin();
        toast(eventText(before!.kind, 'done'), 3);
      }
      if (!events.current) undress();
      else drawEvent(events.current, dt, time);
    },
  };
}
