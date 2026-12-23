// Playgrounds that work: slides, swings and trampolines. A few super trampolines shoot you onto a
// flat roof with coins on it. Simple scripted motion, no joints; falling never hurts.
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { t } from '../i18n';
import { Walker, EYE } from '../game/walker';
import type { Item } from '../game/playgrounds';
import type { DriveInput } from '../game/car';
import { sound } from '../audio/sound';
import { toast } from './ui';
import type { Option, Script, ScriptAction } from './onFoot';

/** Where the super trampolines stand, and the flat roof each one reaches. */
export const SUPER: { x: number; z: number; roof: [number, number, number] }[] = [
  [-472.1, 28.6, -466.6, 5.6, 22.2], [-580, -431.2, -574.6, 8.3, -435.9], [224.5, -235.3, 230.2, 5.7, -230.4],
  [228.3, -361.5, 223.5, 5.7, -355.7], [421.1, 203.5, 411.5, 5.9, 200.5], [549.7, -142.4, 543.9, 5.9, -135.8],
  [642.8, -474.6, 649.1, 5.7, -469.1],
].map(([x, z, rx, ry, rz]) => ({ x, z, roof: [rx, ry, rz] }));

interface Deps {
  scene: THREE.Scene;
  world: RAPIER.World;
  items: Item[];
  trampolines: { x: number; z: number }[];
  play: (s: Script | null, action?: ScriptAction, seat?: 'swing' | 'slide' | null) => void;
  heroEmote: (name: 'yes' | 'dance') => void;
  coins: (n: number) => void;
}

export function playFun(d: Deps) {
  const lambert = (color: number) => new THREE.MeshLambertMaterial({ color });
  const tramps = [...d.trampolines.map((p) => ({ ...p, roof: null as [number, number, number] | null })), ...SUPER].map((p) => {
    const g = new THREE.Group();
    const r = p.roof ? 1.4 : 1.1;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.13, 8, 24).rotateX(Math.PI / 2), lambert(p.roof ? 0xf5c518 : 0x2f7fd8));
    const mat = new THREE.Mesh(new THREE.CircleGeometry(r, 24).rotateX(-Math.PI / 2), lambert(p.roof ? 0xe5483c : 0x26303f));
    ring.position.y = 0.28;
    mat.position.y = 0.22;
    g.add(ring, mat);
    g.position.set(p.x, 0, p.z);
    d.scene.add(g);
    return { ...p, r, mat };
  });
  const coinGeo = new THREE.CylinderGeometry(0.3, 0.3, 0.08, 14).rotateX(Math.PI / 2), coinMat = lambert(0xffd21f);
  const coins = SUPER.flatMap(({ roof: [x, y, z] }) =>
    [[0, 0], [1.2, 0], [-1.2, 0], [0, 1.2], [0, -1.2]].map(([a, b]) => {
      const mesh = new THREE.Mesh(coinGeo, coinMat);
      mesh.position.set(x + a, y + 0.6, z + b);
      d.scene.add(mesh);
      return { mesh, back: 0 };
    }),
  );
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.08, 0.6), lambert(0x2f7fd8));
  seat.visible = false;
  d.scene.add(seat);

  let level = 0, pressed = 9, wasJump = false, flying = false, on: (typeof tramps)[number] | null = null, clock = 0;

  /** A scripted hop from where you are to (x, y, z) (feet), high over everything in between. */
  function arc(w: Walker, x: number, y: number, z: number, seconds: number, height: number) {
    const from = [w.x, w.y - EYE, w.z];
    let k = 0;
    flying = true;
    d.play((dt, p) => {
      k = Math.min(1, k + dt / seconds);
      p.set(from[0] + (x - from[0]) * k, from[1] + (y - from[1]) * k + Math.sin(k * Math.PI) * height + EYE + 0.05, from[2] + (z - from[2]) * k);
      if (k < 1) return true;
      flying = false;
      d.heroEmote('yes');
      return false;
    });
  }

  /** Puts the walker down at the first of these spots with room to stand. */
  function land(w: Walker, spots: [number, number][]) {
    const spot = spots.find(([x, z]) => Walker.fits(d.world, x, 0, z)) ?? spots[spots.length - 1];
    w.set(spot[0], EYE + 0.05, spot[1]);
  }

  function slide(it: Item, w: Walker) {
    const at = (lx: number) => [it.x + Math.cos(it.rot) * lx, it.z - Math.sin(it.rot) * lx] as [number, number];
    const before: [number, number] = [w.x, w.z];
    w.heading = -it.rot;
    let time = 0;
    d.play((dt, p) => {
      time += dt;
      const [lx, y] = time < 1.2 ? [-1.8 + (time / 1.2) * 0.8, (time / 1.2) * 1.6] : time < 1.6 ? [-1 + (time - 1.2) * 1.5, 1.6] : [-0.4 + (time - 1.6) * 2.6, Math.max(0.25, 1.6 - (time - 1.6) * 1.6)];
      const [x, z] = at(Math.min(2.2, lx));
      p.set(x, y + EYE, z);
      if (lx < 2.2) return true;
      sound.boing(1.4);
      land(p, [at(2.8), before]);
      return false;
    }, null, 'slide');
  }

  function swing(it: Item, w: Walker) {
    const side = Math.hypot(it.x + Math.cos(it.rot) * 0.6 - w.x, it.z - Math.sin(it.rot) * 0.6 - w.z) < Math.hypot(it.x - Math.cos(it.rot) * 0.6 - w.x, it.z + Math.sin(it.rot) * 0.6 - w.z) ? 0.6 : -0.6;
    const cx = it.x + Math.cos(it.rot) * side, cz = it.z - Math.sin(it.rot) * side;
    const fx = Math.sin(it.rot), fz = Math.cos(it.rot); // the way the seat swings
    const before: [number, number] = [w.x, w.z];
    let amp = 0.35, time = 0, angle = 0, pushing = true, off = false;
    w.heading = Math.atan2(fz, fx);
    toast(t('swingHow'), 3);
    d.play(
      (dt, p, input: DriveInput) => {
        time += dt;
        if (off) {
          land(p, [[cx + fx * 3.2, cz + fz * 3.2], [cx - fx * 3.2, cz - fz * 3.2], before]);
          seat.visible = false;
          d.heroEmote('yes');
          return false;
        }
        const push = input.throttle > 0 || input.handbrake;
        if (push && !pushing) (amp = Math.min(1.2, amp + 0.17)), sound.boing(0.8 + amp / 2);
        pushing = push;
        angle = Math.sin(time * 2.6) * amp;
        const x = cx + fx * Math.sin(angle) * 1.9, y = 2.45 - Math.cos(angle) * 1.9, z = cz + fz * Math.sin(angle) * 1.9;
        p.set(x, y + EYE, z);
        seat.visible = true;
        seat.position.set(x, y - 0.05, z);
        seat.rotation.y = it.rot + Math.PI / 2;
        return true;
      },
      { label: t('swingOff'), act: () => (off = true) },
      'swing',
    );
  }

  return {
    option(w: Walker): Option | null {
      if (w.y - EYE > 2) {
        const s = SUPER.find((p) => Math.hypot(p.roof[0] - w.x, p.roof[2] - w.z) < 30 && Math.abs(p.roof[1] - (w.y - EYE)) < 1.5);
        return s ? { d: 0.5, label: t('floatDown'), act: () => arc(w, s.x + 2.2, 0, s.z, 2.2, 2) } : null;
      }
      let best: Option | null = null;
      for (const it of d.items) {
        if (it.kind !== 'slide' && it.kind !== 'swings') continue;
        const far = Math.hypot(it.x - w.x, it.z - w.z);
        if (far < 3.4 && (!best || far < best.d)) best = it.kind === 'slide' ? { d: far, label: t('slide'), act: () => slide(it, w) } : { d: far, label: t('swing'), act: () => swing(it, w) };
      }
      return best;
    },
    /** After each walking step: bouncing, and launching to a roof. */
    step(dt: number, w: Walker, input: DriveInput) {
      const jump = input.handbrake && !wasJump;
      wasJump = input.handbrake;
      pressed = jump ? 0 : pressed + dt;
      if (flying) return;
      const tramp = w.y - EYE < 3 ? (tramps.find((p) => Math.hypot(p.x - w.x, p.z - w.z) < p.r) ?? null) : null;
      if (tramp !== on) {
        on = tramp;
        level = 0;
        if (tramp?.roof) toast(t('superJump'), 2.5);
      }
      if (!tramp) return;
      if (tramp.roof && jump && w.y - EYE < 1.5) {
        sound.boing(2);
        const [x, y, z] = tramp.roof;
        arc(w, x, y, z, 1.8, 6);
      } else if (!w.airborne && w.y - EYE < 0.5) {
        // Press jump just before or as you land and you go higher every time.
        level = pressed < 0.45 ? Math.min(4, level + 1) : Math.max(0, level - 1);
        w.bounce(6.5 + level * 1.6);
        sound.boing(1 + level * 0.15);
        if (level === 4) d.heroEmote('dance');
      }
    },
    update(dt: number, w: Walker | null) {
      clock += dt;
      for (const c of coins) {
        c.back -= dt;
        c.mesh.visible = c.back <= 0;
        c.mesh.rotation.y = clock * 2;
        if (w && c.mesh.visible && Math.hypot(c.mesh.position.x - w.x, c.mesh.position.z - w.z) < 0.8 && Math.abs(c.mesh.position.y - w.y) < 1.2) {
          c.back = 300;
          d.coins(2);
          sound.coin();
        }
      }
    },
    /** A ride is over at once (back in the car, indoors…). */
    reset() {
      flying = false;
      seat.visible = false;
    },
    tramps,
  };
}
