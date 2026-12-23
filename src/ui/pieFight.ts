// Pie fight: cake stalls, throwing, people who join in, whipped cream everywhere. Nobody gets hurt.
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { t } from '../i18n';
import { Pies, aim, toward, STACK, ROUND, MAX_FIGHTERS, MIN_FIGHTERS, MAX_SPLATS, MAX_PIES, type Pie, type Target } from '../game/pies';
import type { People, Person } from '../game/people';
import type { Walker } from '../game/walker';
import { EYE } from '../game/walker';
import type { Pt } from '../game/mapData';
import type { Progress } from '../game/progress';
import { sound } from '../audio/sound';
import { isKey } from '../game/keys';
import { h, button, toast, isOpen } from './ui';
import type { Option } from './onFoot';

interface Deps {
  scene: THREE.Scene;
  world: RAPIER.World;
  people: People;
  progress: Progress;
  save: () => void;
  walker: () => Walker | null;
  heroEmote: (name: 'throw' | 'wave' | 'duck') => void;
  /** Cake stalls. */
  stalls: Pt[];
  free: () => boolean;
}

export function pieFight(d: Deps) {
  const pies = new Pies();
  const creamMat = new THREE.MeshLambertMaterial({ color: 0xfff6e8 });
  const crustGeo = new THREE.CylinderGeometry(0.22, 0.17, 0.09, 12), creamGeo = new THREE.SphereGeometry(0.17, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2);
  const crustMat = new THREE.MeshLambertMaterial({ color: 0xd99a4e });
  const pie = () => new THREE.Group().add(new THREE.Mesh(crustGeo, crustMat), new THREE.Mesh(creamGeo, creamMat).translateY(0.03));
  const models = Array.from({ length: MAX_PIES }, () => {
    const m = pie();
    m.visible = false;
    d.scene.add(m);
    return m;
  });

  // Splats on the ground and walls, and cream on people: a fixed pool, the oldest is used again.
  const splatGeo = new THREE.SphereGeometry(0.5, 9, 5).scale(1, 0.25, 1);
  const splats = Array.from({ length: MAX_SPLATS }, () => {
    const mesh = new THREE.Mesh(splatGeo, new THREE.MeshLambertMaterial({ color: 0xfff6e8, transparent: true }));
    mesh.visible = false;
    d.scene.add(mesh);
    return { mesh, t: 0, on: null as null | (() => { x: number; z: number } | null) };
  });
  let nextSplat = 0;
  function splat(x: number, y: number, z: number, size: number, on: null | (() => { x: number; z: number } | null) = null) {
    const s = splats[nextSplat++ % MAX_SPLATS];
    Object.assign(s, { t: 7, on });
    s.mesh.position.set(x, y, z);
    s.mesh.scale.set(size, size, size);
    s.mesh.visible = true;
  }

  for (const [x, z] of d.stalls) {
    const g = new THREE.Group();
    const box = (w: number, hh: number, dd: number, color: number, px: number, py: number, pz: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, hh, dd), new THREE.MeshLambertMaterial({ color }));
      m.position.set(px, py, pz);
      g.add(m);
    };
    box(2, 0.9, 0.9, 0x9b6b43, 0, 0.45, 0);
    for (const s of [-0.95, 0.95]) box(0.08, 2.2, 0.08, 0xeeeeee, s, 1.1, -0.4);
    for (let i = 0; i < 6; i++) box(0.37, 0.12, 1.3, i % 2 ? 0xffffff : 0xe5483c, -0.92 + i * 0.37, 2.25, 0);
    for (const s of [-0.6, 0, 0.6]) {
      const p = pie();
      p.position.set(s, 0.96, 0);
      g.add(p);
    }
    g.position.set(x, 0, z);
    d.scene.add(g);
  }

  const cream = h('div', { id: 'cream' });
  const throwBtn = button('', () => (throwBtn.blur(), throwPie()), 'hidden');
  throwBtn.id = 'throw-btn';
  const stopBtn = button('✕', () => stop(), 'hidden');
  stopBtn.id = 'pie-stop';
  document.body.append(cream, throwBtn, stopBtn);
  window.addEventListener('keydown', (e) => isKey(e, 'throw') && !isOpen() && throwPie());

  let count = 0, left = 0, score = 0, cooldown = 0, creamT = 0, more = 0;
  /** again: seconds until someone on the way here looks where you are now. */
  const fighters = new Map<Person, { wait: number; duck: number; again: number }>();
  const running = () => left > 0;

  function take() {
    count = STACK;
    sound.coin();
    toast(t('pieGot'), 3);
  }

  const off = (p: Person, w: Walker) => Math.hypot(p.x - w.x, p.z - w.z);
  const clear = (p: Person, w: Walker) => d.people.sees(p.x, p.z, w.x, w.z);

  /** Joins in: from close by at once, from further away they come running. */
  function join(p: Person) {
    const w = d.walker();
    if (!w || fighters.has(p) || fighters.size >= MAX_FIGHTERS || p.held || p.kind !== 'walker') return;
    if (off(p, w) < 13 && clear(p, w)) d.people.hold(p, [w.x, w.z]);
    else d.people.run(p, [w.x, w.z]);
    fighters.set(p, { wait: 1 + Math.random() * 2, duck: 0, again: 1 });
  }

  /** Not all in one line behind each other: opponents shuffle sideways, round you, until each has their own place. */
  function spread(p: Person, w: Walker, far: number, dt: number) {
    const me = Math.atan2(p.z - w.z, p.x - w.x);
    let push = 0;
    for (const o of fighters.keys()) {
      if (o === p || !o.held) continue;
      const gap = me - Math.atan2(o.z - w.z, o.x - w.x), g = Math.atan2(Math.sin(gap), Math.cos(gap));
      if (Math.abs(g) < 0.45) push += g > 0 || (g === 0 && p.x > o.x) ? 1 : -1;
    }
    const turn = Math.sign(push) * 1.8 * dt, out = far < 4 ? 1.8 * dt : 0;
    if (!turn && !out) return;
    const x = p.x - Math.sin(me) * turn + Math.cos(me) * out, z = p.z + Math.cos(me) * turn + Math.sin(me) * out;
    // (looking a step further: not up against a wall)
    if (!d.people.open(p.x, p.z, x + (x - p.x) * 20, z + (z - p.z) * 20)) return;
    p.x = p.lx = x;
    p.z = p.lz = z;
  }

  /** Never too few: whoever is nearest comes running, else somebody new from a door or round a corner. */
  function invite(w: Walker, n: number) {
    const near = d.people.list.filter((p) => p.kind === 'walker' && p.down <= 0 && !p.held && !fighters.has(p) && off(p, w) < 45).sort((a, b) => off(a, w) - off(b, w));
    while (fighters.size < n) {
      const p = near.shift() ?? d.people.summon(w.x, w.z, w.heading);
      if (!p) return;
      const before = fighters.size;
      join(p);
      if (fighters.size === before) return;
    }
  }

  /** Begins a round with this person; others nearby want in. */
  function start(first: Person | null) {
    const w = d.walker();
    if (!w || running() || !d.free()) return false;
    if (first) d.people.release(first); // (they may be chatting)
    left = ROUND;
    score = 0;
    if (!count) count = STACK;
    if (first) join(first);
    more = 0;
    for (const p of d.people.list) if (p.down <= 0 && off(p, w) < 22) join(p);
    invite(w, MIN_FIGHTERS + 1);
    toast(t('pieStart'), 2.5);
    return true;
  }

  function release(cheer: boolean) {
    for (const p of fighters.keys()) {
      if (cheer) p.emote = { name: 'wave', t: 0 };
      const hold = p.hold ?? 0; // (you may be talking to them by then)
      if (cheer) setTimeout(() => d.people.release(p, hold), 2500);
      else d.people.release(p);
    }
    fighters.clear();
  }

  function stop(finished = false) {
    if (!running()) return;
    left = 0;
    release(finished);
    if (finished) {
      const coins = Math.min(30, score * 2);
      d.progress.coins += coins;
      d.save();
      d.heroEmote('wave');
      sound.coin();
      toast(t('pieEnd', { s: score, n: coins }), 4);
    }
  }

  function targets(): Target[] {
    return d.people.list.filter((p) => p.kind === 'walker' && p.down <= 0).map((p) => ({ who: p, x: p.x, y: 0, z: p.z, ducking: (fighters.get(p)?.duck ?? 0) > 0 }));
  }

  function throwPie() {
    const w = d.walker();
    if (!w || !count || cooldown > 0) return;
    count--;
    cooldown = 0.45;
    d.heroEmote('throw');
    const aimAt = fighters.size ? targets().filter((o) => fighters.has(o.who as Person)) : targets();
    pies.throw(aim(w.x, w.y + 0.4, w.z, w.heading, aimAt, 'me'));
    sound.boing(1.6);
  }

  const wall = (a: Pie, b: Pie) => {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, len = Math.hypot(dx, dy, dz);
    if (len < 1e-4 || a.t < 0.08) return false;
    const hit = d.world.castRay(new RAPIER.Ray(a, { x: dx / len, y: dy / len, z: dz / len }), len, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS);
    return !!hit;
  };

  return {
    option(w: Walker): Option | null {
      let best: Option | null = null;
      for (const [x, z] of d.stalls) {
        const far = Math.hypot(x - w.x, z - w.z);
        if (far < 3.5 && count < STACK && (!best || far < best.d)) best = { d: far, label: t('pieTake'), act: take };
        // Pies in hand at the stall: everybody here is up for it.
        if (far < 3.5 && count >= STACK && !running() && d.free() && (!best || far < best.d)) best = { d: far, label: t('pieAsk'), act: () => void start(null) };
      }
      return best;
    },
    take,
    start,
    stop: () => stop(false),
    throwPie,
    update(dt: number) {
      cooldown -= dt;
      const w = d.walker();
      if (running()) {
        left -= dt;
        if (left <= 0) (left = 1e-6), stop(true);
        else if (!w || Math.hypot(...nearestFighter(w)) > 70) stop(false);
        else if ((more -= dt) <= 0) (more = 0.5), invite(w, MIN_FIGHTERS + 1);
      }
      const all = targets();
      if (w) all.push({ who: 'me', x: w.x, y: w.y - EYE, z: w.z });
      for (const [p, f] of fighters) {
        if (!d.people.list.includes(p)) {
          fighters.delete(p);
          continue;
        }
        f.duck -= dt;
        if (!w) continue;
        p.face = [w.x, w.z];
        const far = off(p, w);
        if (far > 75) { // left behind
          fighters.delete(p);
          d.people.release(p);
          continue;
        }
        if (!p.held) {
          // On the way here, along the paths (somebody else may still be coming round the corner).
          if (p.down > 0) continue;
          if (far < 10 && clear(p, w)) d.people.hold(p, [w.x, w.z]);
          else if ((f.again -= dt) <= 0) (f.again = 1), d.people.run(p, [w.x, w.z]);
          continue;
        }
        if (far > 17 || (far > 6 && (f.again -= dt) <= 0 && !clear(p, w))) {
          f.again = 1;
          d.people.run(p, [w.x, w.z]);
          continue;
        }
        spread(p, w, far, dt);
        if ((f.wait -= dt) <= 0 && far < 18) {
          f.wait = 2.5 + Math.random() * 2.5;
          p.emote = { name: 'throw', t: 0 };
          // Thrown at where you are now, a bit off: keep moving and it misses.
          const miss = () => (Math.random() - 0.5) * 1.2;
          pies.throw(toward(p.x, 1.6, p.z, w.x + miss(), w.y - 0.1, w.z + miss(), p));
        } else if (p.emote && p.emote.t > (p.emote.name === 'throw' ? 0.6 : 1.2)) p.emote = null;
        if (f.duck > 0 && !p.emote) p.emote = { name: 'duck', t: 0 };
      }
      for (const { pie: hurled, hit } of pies.step(dt, all, wall)) {
        sound.splat();
        if (hit?.who === 'me') {
          creamT = 1.6;
          splat(hit.x, hit.y + 1.3, hit.z, 0.55, () => d.walker());
        } else if (hit) {
          const p = hit.who as Person;
          splat(p.x, 1.55, p.z, 0.5, () => (d.people.list.includes(p) ? p : null));
          if (hurled.from !== 'me') continue;
          if (!running()) start(p);
          else {
            score++;
            join(p);
          }
          p.emote = { name: 'laugh', t: 0 };
        } else {
          splat(hurled.x, hurled.y, hurled.z, 0.9);
          // A near miss: some duck next time.
          for (const [, f] of fighters) if (hurled.from === 'me' && Math.random() < 0.3) f.duck = 0.8;
        }
      }
      models.forEach((m, i) => {
        const p = pies.list[i];
        m.visible = !!p;
        if (p) m.position.set(p.x, p.y, p.z), (m.rotation.z = p.t * 6);
      });
      for (const s of splats) {
        if (!s.mesh.visible) continue;
        s.t -= dt;
        const at = s.on?.();
        if (s.on && !at) s.t = 0;
        else if (at) s.mesh.position.x = at.x, (s.mesh.position.z = at.z);
        (s.mesh.material as THREE.MeshLambertMaterial).opacity = Math.min(1, s.t);
        s.mesh.visible = s.t > 0;
      }
      creamT -= dt;
      cream.style.opacity = String(Math.max(0, Math.min(1, creamT)));
      const show = !!w && count > 0;
      throwBtn.classList.toggle('hidden', !show);
      stopBtn.classList.toggle('hidden', !running());
      if (show) {
        const label = `🥧 ${t('pieThrow')} ×${count}${running() ? ` · ${Math.ceil(left)} s · ${score} ★` : ''}`;
        if (throwBtn.textContent !== label) throwBtn.textContent = label;
      }
      if (w && running() && !count) count = STACK; // refills are free
    },
    get busy() {
      return running();
    },
    get count() {
      return count;
    },
    get score() {
      return score;
    },
    fighters,
    pies,
  };

  function nearestFighter(w: Walker): [number, number] {
    let best: [number, number] = [0, 0], far = Infinity;
    for (const p of fighters.keys()) {
      const k = Math.hypot(p.x - w.x, p.z - w.z);
      if (k < far) (far = k), (best = [p.x - w.x, p.z - w.z]);
    }
    return best;
  }
}
