// Simple low-poly people and bikes. Local +x is forward, y up.
import * as THREE from 'three';
import { distToViewer, shadowSwitch, PEOPLE_HIDE, PEOPLE_SHADOW } from './lod';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Emote, PersonKind, PersonVisual } from '../game/people';
import { getLang } from '../i18n';
import { crowd, characterById } from '../game/characters';
import type { Wear } from '../game/wardrobe';
import { Toon, stride, type Move } from './toonPeople';

const BIKE = [0xff4f6d, 0x3a86ff, 0x3ecf6a, 0xffc92e, 0x8a4fd8, 0x1fb5a6];
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];
/** Everybody who may walk past. Their shapes are made once and shared. */
const CROWD = crowd(36);

function colored(geo: THREE.BufferGeometry, color: number, m?: THREE.Matrix4) {
  const g = (geo.index ? geo.toNonIndexed() : geo);
  if (m) g.applyMatrix4(m);
  g.deleteAttribute('uv');
  const c = new THREE.Color(color);
  const n = g.getAttribute('position').count;
  const cols = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) cols.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  return g;
}
const at = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1));
const mat = new THREE.MeshLambertMaterial({ vertexColors: true });

function mesh(parts: THREE.BufferGeometry[]) {
  const m = new THREE.Mesh(mergeGeometries(parts), mat);
  m.castShadow = true;
  return m;
}

/** A flat five-pointed star (for the dizzy stars and the crash sparks). */
function starGeometry(r: number) {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2, rr = i % 2 ? r * 0.45 : r;
    if (i) shape.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    else shape.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  return new THREE.ShapeGeometry(shape);
}
const starMat = new THREE.MeshBasicMaterial({ color: 0xffd21f, side: THREE.DoubleSide });
const starGeo = starGeometry(0.11);
/** The piece of cake in the hand of somebody eating at a cake stall (shared). */
const cakeGeo = colored(new THREE.CylinderGeometry(0.11, 0.09, 0.09, 8), 0xffb3cf);
const HAND = new THREE.Vector3(0.52, 1.12, 0.12);

export function makePersonVisual(scene: THREE.Scene, kind: PersonKind): PersonVisual {
  const root = new THREE.Group(); // position + heading
  const tilt = new THREE.Group(); // falling over, tumbling through the air
  root.add(tilt);
  const figure = pick(CROWD), s = figure.size;
  const toon = new Toon(figure, null, false);
  const body = new THREE.Group().add(toon.root);
  tilt.add(body);
  let wheels: THREE.Mesh[] = [];
  // The bike has its own place in the world, so it can fly off on its own in a crash.
  const bikeRoot = new THREE.Group();
  const bike = new THREE.Group();
  bike.scale.setScalar(s);
  bikeRoot.add(bike);
  const BIKE_PIVOT = 0.5 * s;

  if (kind === 'cyclist') {
    // Dutch city bike: two wheels, frame, saddle, handlebar; rider sits upright.
    const color = pick(BIKE);
    const R = 0.34;
    const frame = [
      colored(new THREE.CylinderGeometry(0.025, 0.025, 0.75, 6), color, at(0, 0.55, 0, 0, 0, Math.PI / 2 - 0.15)),
      colored(new THREE.CylinderGeometry(0.025, 0.025, 0.6, 6), color, at(-0.12, 0.55, 0, 0, 0, 0.35)),
      colored(new THREE.CylinderGeometry(0.02, 0.02, 0.6, 6), color, at(0.42, 0.62, 0, 0, 0, 0.3)),
      colored(new THREE.BoxGeometry(0.22, 0.05, 0.12), 0x222222, at(-0.22, 0.86, 0)),
      colored(new THREE.CylinderGeometry(0.018, 0.018, 0.5, 6), 0x333333, at(0.5, 0.92, 0, Math.PI / 2)),
      colored(new THREE.BoxGeometry(0.3, 0.04, 0.16), 0x333333, at(-0.48, 0.66, 0)), // rack
    ];
    bike.add(mesh(frame));
    wheels = [-0.52, 0.55].map((x) => {
      const w = new THREE.Mesh(new THREE.TorusGeometry(R, 0.03, 6, 18), new THREE.MeshLambertMaterial({ color: 0x1b1b1b }));
      w.position.set(x, R, 0);
      bike.add(w);
      return w;
    });
    scene.add(bikeRoot);
  }
  // Dizzy stars circling the head while lying on the ground.
  const dizzy = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const st = new THREE.Mesh(starGeo, starMat);
    st.position.set(Math.cos((i * 2 * Math.PI) / 3) * 0.35, 0, Math.sin((i * 2 * Math.PI) / 3) * 0.35);
    st.rotation.x = -Math.PI / 2;
    st.scale.setScalar(1.8);
    dizzy.add(st);
  }
  dizzy.visible = false;
  root.add(dizzy);
  const HEAD = (kind === 'walker' ? 1.57 : 1.62) * s; // head height when standing
  const PIVOT = 0.9 * s; // tumble around the middle of the body
  scene.add(root);
  const shadows = shadowSwitch([root, bikeRoot]);
  let cake: THREE.Mesh | null = null, turn = Math.floor(Math.random() * 4);
  return {
    sync(x, z, heading, phase, fallen, flight, size = 1, e = null, gait = 'walk') {
      // Far away: hidden, and no animation work (unless flying after a crash).
      const d = distToViewer(x, z);
      const show = d < PEOPLE_HIDE || !!flight;
      root.visible = show;
      bikeRoot.visible = show && kind === 'cyclist';
      if (!show) return;
      shadows(d < PEOPLE_SHADOW);
      root.position.set(x, 0, z);
      root.rotation.y = -heading;
      root.scale.setScalar(size);
      const flying = !!flight && fallen === 0 && (flight.y > 0 || flight.spin !== 0);
      if (flying) {
        tilt.position.y = flight.y + PIVOT;
        tilt.rotation.z = -flight.spin;
        body.position.y = -PIVOT; // so the body turns around its middle
        toon.root.position.set(0, 0, 0);
        toon.pose({ name: 'fall', t: flight.spin / 4 });
      } else {
        tilt.rotation.z = -fallen * (Math.PI / 2) * 0.95;
        tilt.position.y = fallen * 0.15 + (flight?.y ?? 0);
        body.position.y = 0;
        const seated = kind === 'cyclist' && !flight;
        toon.root.position.set(seated ? RIDER_X * s : 0, seated ? RIDER_Y * s : 0, 0);
        const move: Move = flight ? { name: 'fall', t: 0 } : seated ? { name: 'ride', crank: phase } : e ? { name: e.name === 'idle' ? 'idle' : 'talk', t: e.t } : { name: 'walk', phase, run: gait === 'jog' ? 0.6 : 0, skip: gait === 'skip' };
        // Further away the pose changes every second or third frame: nobody sees it and it saves work.
        if (d < 25 || flight || ++turn % (d < 50 ? 2 : 3) === 0) toon.pose(move, flight || !e || e.name === 'idle' ? null : e);
        const eating = e?.name === 'eat' && !flight && d < 40;
        if (eating && !cake) (cake = new THREE.Mesh(cakeGeo, mat)), cake.position.copy(HAND).multiplyScalar(s), body.add(cake);
        if (cake) cake.visible = eating;
      }
      dizzy.visible = !!flight && fallen > 0.6;
      if (dizzy.visible) {
        dizzy.position.set(HEAD * 0.95, 0.45, 0);
        dizzy.rotation.y += 0.12;
      }
      if (kind === 'cyclist') {
        const b = flight?.bike;
        if (!b) {
          bikeRoot.position.set(x, 0, z);
          bikeRoot.rotation.set(0, -heading, 0);
          bike.position.y = 0;
        } else {
          bikeRoot.rotation.set(0, -b.heading, 0, 'YXZ');
          if (b.rest) {
            // Lying on its side.
            bikeRoot.position.set(b.x, 0.06, b.z);
            bike.position.y = -BIKE_PIVOT;
            bikeRoot.rotation.x = Math.PI / 2;
          } else {
            bikeRoot.position.set(b.x, b.y + BIKE_PIVOT, b.z);
            bike.position.y = -BIKE_PIVOT;
            bikeRoot.rotation.x = b.spin;
            bikeRoot.rotation.z = b.spin * 0.6;
          }
        }
        for (const w of wheels) w.rotation.z -= flight?.bike && !flight.bike.rest ? 0.5 : 0;
      }
    },
    dispose() {
      toon.dispose(); // its shape is shared
      scene.remove(root);
      scene.remove(bikeRoot);
      for (const r of [root, bikeRoot])
        r.traverse((o) => {
          if (o instanceof THREE.Mesh && o.geometry !== starGeo && o.geometry !== cakeGeo) o.geometry.dispose();
        });
      wheels = [];
    },
  };
}

/** The player on foot (and other players, and the people indoors): always drawn. */
export function makeHero(scene: THREE.Scene, id?: string) {
  const toon = new Toon(id ? characterById(id) : pick(CROWD));
  const root = new THREE.Group().add(toon.root);
  scene.add(root);
  let act: Emote | null = null, actFor = 2, clock = 0, phase = 0, pace = 0, still = 0, ride: Move['name'] | null = null, squash = 0, wasUp = false;
  return {
    root,
    /** Become this character, in these clothes. */
    dress(wear: Wear, who: string) {
      toon.dress(characterById(who), wear);
    },
    /** Play a reaction for a few seconds. */
    emote(name: Emote['name'], seconds = 2.2) {
      act = { name, t: 0 };
      actFor = seconds;
    },
    /** Sitting on a swing or slide; null = back on your feet. */
    seat(on: 'swing' | 'slide' | 'sit' | null) {
      ride = on;
    },
    /** Feet at (x, y, z). */
    update(dt: number, x: number, y: number, z: number, heading: number, speed: number, airborne: boolean) {
      root.position.set(x, y, z);
      root.rotation.y = -heading;
      clock += dt;
      pace += (Math.abs(speed) - pace) * Math.min(1, dt * 14);
      phase += (Math.sign(speed || 1) * pace * dt * Math.PI * 2) / stride(pace);
      still = pace > 0.4 ? 0 : still + dt;
      // A little squash on landing.
      if (wasUp && !airborne) squash = 0.2;
      wasUp = airborne;
      squash = Math.max(0, squash - dt * 1.3);
      root.scale.set(1 + squash * 0.5, 1 - squash, 1 + squash * 0.5);
      if (act && ((act.t += dt) > actFor || (pace > 1 && act.name !== 'throw'))) act = null;
      const move: Move = ride ? { name: ride, t: clock } as Move : airborne ? { name: 'fall', t: clock } : pace > 0.4 ? { name: 'walk', phase, run: Math.max(0, Math.min(1, (pace - 5) / 6)) } : { name: 'idle', t: clock };
      toon.pose(move, act);
    },
    dispose() {
      toon.dispose();
      scene.remove(root);
    },
  };
}

// Where the rider's feet would be for sitting on the bike.
const RIDER_X = -0.2, RIDER_Y = 0.42;

const WORDS = { nl: ['BOEM!', 'PATS!', 'KNAL!', 'OEPS!'], en: ['BAM!', 'POW!', 'BONK!', 'OOPS!'] };

/** Comic-book crash effects: a big word that pops up, and yellow stars flying out. */
export function makeCrashFx(scene: THREE.Scene) {
  const live: { obj: THREE.Object3D; t: number; life: number; vel?: THREE.Vector3; grow?: number; mat: THREE.Material & { opacity: number } }[] = [];
  const textures = new Map<string, THREE.Texture>();
  const wordTexture = (word: string) => {
    let tex = textures.get(word);
    if (tex) return tex;
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 160;
    const g = c.getContext('2d')!;
    // Spiky burst behind the word.
    g.beginPath();
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2, r = i % 2 ? 50 : 78;
      g.lineTo(128 + Math.cos(a) * r * 1.5, 80 + Math.sin(a) * r);
    }
    g.closePath();
    g.fillStyle = '#ffd21f';
    g.fill();
    g.lineWidth = 6;
    g.strokeStyle = '#d7262e';
    g.stroke();
    g.font = 'bold 56px system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineWidth = 8;
    g.strokeStyle = '#1d1f22';
    g.strokeText(word, 128, 82);
    g.fillStyle = '#d7262e';
    g.fillText(word, 128, 82);
    tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    textures.set(word, tex);
    return tex;
  };
  return {
    burst(x: number, z: number, strength: number, y = 0) {
      const words = WORDS[getLang()] ?? WORDS.nl;
      const mat = new THREE.SpriteMaterial({ map: wordTexture(pick(words)), transparent: true, depthTest: false });
      const sp = new THREE.Sprite(mat);
      sp.position.set(x, y + 4.2, z);
      sp.renderOrder = 10;
      scene.add(sp);
      live.push({ obj: sp, t: 0, life: 0.8, grow: 1.2 + strength * 0.9, mat });
      for (let i = 0; i < 6 + Math.round(strength * 8); i++) {
        const m = new THREE.MeshBasicMaterial({ color: i % 3 ? 0xffd21f : 0xffffff, side: THREE.DoubleSide, transparent: true });
        const st = new THREE.Mesh(starGeo, m);
        st.position.set(x, y + 1.2, z);
        st.scale.setScalar(1.5);
        const a = Math.random() * Math.PI * 2;
        const v = 3 + Math.random() * 4 * (0.5 + strength);
        scene.add(st);
        live.push({ obj: st, t: 0, life: 0.9, vel: new THREE.Vector3(Math.cos(a) * v, 4 + Math.random() * 4, Math.sin(a) * v), mat: m });
      }
    },
    update(dt: number, camera: THREE.Camera) {
      for (const e of [...live]) {
        e.t += dt;
        const k = e.t / e.life;
        if (e.vel) {
          e.vel.y -= 12 * dt;
          e.obj.position.addScaledVector(e.vel, dt);
          e.obj.quaternion.copy(camera.quaternion);
          e.obj.rotateZ(e.t * 8);
        } else {
          // Pop up fast, wobble, then fade.
          const sc = e.grow! * Math.min(1, k * 6) * (1 + Math.sin(e.t * 30) * 0.05 * (1 - k));
          e.obj.scale.set(sc * 1.6, sc, 1);
          e.obj.position.y += dt * 0.8;
        }
        e.mat.opacity = k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4;
        if (k >= 1) {
          scene.remove(e.obj);
          e.mat.dispose();
          live.splice(live.indexOf(e), 1);
        }
      }
    },
  };
}
