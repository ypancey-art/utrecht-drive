// The screens and markers for the room games (rules in game/party.ts).
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { t } from '../i18n';
import { Party, COUNT, LENGTH, AREA, GAMES, type Game, type Msg, type Round } from '../game/party';
import { Pies, aim, STACK, MAX_PIES, type Target } from '../game/pies';
import { EYE, type Walker } from '../game/walker';
import type { Progress } from '../game/progress';
import { sound } from '../audio/sound';
import { isKey } from '../game/keys';
import { h, button, toast, dialog, isOpen } from './ui';
import { bubble } from './talk';

interface Deps {
  scene: THREE.Scene;
  world: RAPIER.World;
  progress: Progress;
  save: () => void;
  walker: () => Walker | null;
  /** Out of the car, out of the house, nothing else going on. false = not now. */
  ready: () => boolean;
  /** Nothing else is going on, so an invitation may be shown. */
  free: () => boolean;
  send: (m: Msg) => void;
  myId: () => string | null;
  /** Another player's feet, if walking and known. */
  where: (id: string) => { x: number; y: number; z: number } | null;
  nameOf: (id: string) => string;
  /** Hide these players' figures, name tags and map dots. */
  hide: (ids: Set<string>) => void;
  heroEmote: (name: 'throw' | 'wave' | 'dance') => void;
}

export function partyGames(d: Deps) {
  const ask = bubble();
  const bar = h('div', { id: 'game-bar', class: 'hidden' });
  const cover = h('div', { id: 'cover', class: 'hidden' });
  const throwBtn = button('', () => (throwBtn.blur(), throwPie()), 'hidden');
  throwBtn.id = 'throw-btn';
  throwBtn.className = 'hidden';
  const creamEl = h('div', { id: 'cream' });
  bar.addEventListener('click', () => party?.quit());
  document.body.append(bar, cover, throwBtn, creamEl);
  window.addEventListener('keydown', (e) => isKey(e, 'throw') && !isOpen() && throwPie());

  const marker = new THREE.Mesh(new THREE.ConeGeometry(0.45, 0.9, 10).rotateX(Math.PI), new THREE.MeshBasicMaterial({ color: 0xff2d2d }));
  marker.visible = false;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(AREA, 0.35, 6, 96).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffd21f }));
  ring.visible = false;
  d.scene.add(marker, ring);
  const pies = new Pies();
  const geo = new THREE.SphereGeometry(0.22, 8, 6), mat = new THREE.MeshLambertMaterial({ color: 0xfff6e8 });
  const models = Array.from({ length: MAX_PIES }, () => {
    const m = new THREE.Mesh(geo, mat);
    m.visible = false;
    d.scene.add(m);
    return m;
  });
  const lastThrow = new Map<string, number>();
  let party: Party | null = null;
  let cool = 0, creamT = 0, shown = 0, clock = 0, count = 0;

  const who = (id: string) => (id === party?.me ? t('you') : d.nameOf(id));

  function make(id: string) {
    const p = new Party(id, d.send);
    p.onStart = (r) => {
      ask.hide();
      if (!d.ready()) return p.quit();
      count = STACK;
      ring.position.set(r.at[0], 0.3, r.at[1]);
      sound.coin();
      toast(t(`start_${r.game}`, { name: who(r.it) }), 4);
    };
    p.onEnd = (r, why) => end(r, why);
    p.onThrow = (from, [x, y, z, vx, vy, vz]) => {
      // At most three a second from anyone.
      if (clock - (lastThrow.get(from) ?? -1) < 0.33) return;
      lastThrow.set(from, clock);
      pies.throw({ x, y, z, vx, vy, vz, t: 0, from });
    };
    p.onHit = (from, hit) => {
      sound.splat();
      if (hit === p.me) creamT = 1.6;
      else if (from === p.me) toast(t('gotThem', { name: d.nameOf(hit) }), 1.2);
    };
    return p;
  }

  function end(r: Round, why: string) {
    cover.classList.add('hidden');
    bar.classList.add('hidden');
    marker.visible = ring.visible = false;
    pies.list.length = 0;
    d.hide(new Set());
    if (why === 'left') return toast(t('gameOver'), 3);
    d.heroEmote('dance');
    const coins = 10;
    d.progress.coins += coins;
    d.save();
    sound.coin();
    const text = r.game === 'tag' ? t('endTag', { name: who(r.it) }) : r.game === 'hide' ? t(why === 'seeker' ? 'endSeeker' : 'endHiders', { name: who(r.it) }) : t('endPie', { s: r.score.get(party!.me) ?? 0 });
    toast(`${text} +${coins} 🪙`, 5);
  }

  function throwPie() {
    const w = d.walker(), r = party?.round;
    if (!w || r?.game !== 'pie' || cool > 0) return;
    cool = 0.5;
    if (--count <= 0) count = STACK;
    d.heroEmote('throw');
    const p = aim(w.x, w.y + 0.4, w.z, w.heading, targets(r), party!.me);
    pies.throw(p);
    party!.throw([p.x, p.y, p.z, p.vx, p.vy, p.vz]);
    sound.boing(1.6);
  }

  const targets = (r: Round): Target[] =>
    r.players.flatMap((id) => {
      const at = id === party!.me ? null : d.where(id);
      return at ? [{ who: id, x: at.x, y: at.y, z: at.z }] : [];
    });

  /** A clear view at head height. */
  const seen = (a: { x: number; z: number }, b: { x: number; z: number }) => {
    const dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz);
    if (len < 1.5) return true;
    return !d.world.castRay(new RAPIER.Ray({ x: a.x, y: 1.4, z: a.z }, { x: dx / len, y: 0, z: dz / len }), len - 0.5, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS);
  };

  return {
    /** The menu's "play a game". */
    async choose() {
      const game = await dialog<Game | null>(t('playGame'), t('gameHelp'), [...GAMES.map((g) => ({ label: t(`game_${g}`), value: g as Game | null })), { label: t('notNow'), value: null }]);
      if (!game || !party || !d.ready()) return;
      const at = d.walker();
      if (at && party.propose(game, [Math.round(at.x), Math.round(at.z)])) toast(t('asking'), 4);
    },
    handle(from: string, m: Msg) {
      party?.handle(from, m);
    },
    gone(id: string) {
      party?.gone(id);
    },
    update(dt: number) {
      clock += dt;
      cool -= dt;
      const id = d.myId();
      if (party && party.me !== id) party.quit(), (party = null);
      if (!party && id) party = make(id);
      if (!party) return;
      const w = d.walker();
      const me = party.me;
      party.update(dt, (p) => (p === me ? w : d.where(p)), seen);
      const i = party.invite;
      if (i && shown !== i.gid && d.free()) {
        shown = i.gid;
        ask.show(t('invited', { name: d.nameOf(i.host), game: t(`game_${i.game}`) }), [
          { label: t('yes'), act: () => (ask.hide(), d.ready() && party!.answer(true)) },
          { label: t('no'), act: () => (ask.hide(), party!.answer(false)) },
        ]);
      }
      if (!i && shown) (shown = 0), ask.hide();
      const r = party.round;
      // Getting back into the car ends it for you.
      if (r && !w) return party.quit();
      throwBtn.classList.toggle('hidden', r?.game !== 'pie');
      if (r && w) {
        const counting = r.game === 'hide' && r.time < COUNT;
        cover.classList.toggle('hidden', !(counting && r.it === me));
        if (counting) cover.textContent = String(Math.ceil(COUNT - r.time));
        d.hide(new Set(r.game === 'hide' && r.it === me ? r.players.filter((p) => p !== me && !r.found.has(p)) : []));
        const out = Math.hypot(w.x - r.at[0], w.z - r.at[1]) > AREA;
        const status = out ? t('comeBack') : r.game === 'tag' ? t(r.it === me ? 'youIt' : 'isIt', { name: who(r.it) }) : r.game === 'hide' ? t(r.it === me ? 'youSeek' : r.found.has(me) ? 'youFound' : 'youHide', { n: r.players.length - 1 - r.found.size }) : `🥧 ${r.score.get(me) ?? 0} ★`;
        const left = Math.ceil(LENGTH[r.game] - r.time);
        const label = `${status} · ${left} s ✕`;
        if (bar.textContent !== label) bar.textContent = label;
        bar.classList.remove('hidden');
        ring.visible = true;
        const at = r.game === 'pie' || counting ? null : r.it === me ? { x: w.x, y: w.y - EYE, z: w.z } : d.where(r.it);
        marker.visible = !!at;
        if (at) marker.position.set(at.x, at.y + 3 + Math.sin(clock * 6) * 0.2, at.z);
        if (r.game === 'pie') {
          const label2 = `🥧 ${t('pieThrow')} ×${count}`;
          if (throwBtn.textContent !== label2) throwBtn.textContent = label2;
          const all = targets(r);
          all.push({ who: me, x: w.x, y: w.y - EYE, z: w.z });
          for (const { pie, hit } of pies.step(dt, all, () => false)) {
            if (!hit) continue;
            if (pie.from === me) party.hit(hit.who as string);
            else sound.splat();
          }
        }
      }
      models.forEach((m, k) => {
        const p = pies.list[k];
        m.visible = !!p;
        if (p) m.position.set(p.x, p.y, p.z);
      });
      creamT -= dt;
      creamEl.style.opacity = String(Math.max(0, Math.min(1, creamT)));
    },
    quit: () => (ask.hide(), party?.quit()),
    get busy() {
      return !!party?.busy;
    },
    get party() {
      return party;
    },
    bar,
  };
}
