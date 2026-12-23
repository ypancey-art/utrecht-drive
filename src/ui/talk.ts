// Talking to people in the street: quick reactions, and the small favours some of them ask.
import * as THREE from 'three';
import { t } from '../i18n';
import { line, joke, riddle } from '../i18n/chat';
import type { People, Person, Emote } from '../game/people';
import type { RoadGraph } from '../game/roadGraph';
import type { MapData, Pt } from '../game/mapData';
import type { Progress } from '../game/progress';
import { FAVOURS, REWARD, makeFavour, updateFavour, type Favour, type FavourKind, type Places } from '../game/favours';
import type { Walker } from '../game/walker';
import { makeRider } from '../art/eggMeshes';
import { sound } from '../audio/sound';
import { BICYCLE } from '../game/cars';
import { h, button, mathGate, toast } from './ui';
import type { Option } from './onFoot';

export interface TalkDeps {
  scene: THREE.Scene;
  map: MapData;
  people: People;
  walkGraph: RoadGraph;
  water: { contains(x: number, z: number): boolean };
  /** There is room for you to stand here. */
  standable: (x: number, z: number) => boolean;
  progress: Progress;
  save: () => void;
  flow: (fn: () => Promise<void>) => void;
  walker: () => Walker | null;
  heroEmote: (name: Emote['name']) => void;
  /** A favour may be started (nothing else is going on). */
  free: () => boolean;
  /** Takes over a cyclist's bicycle. */
  takeBike: (paint: number, x: number, z: number, heading: number) => void;
  /** More things to offer in the chat (a pie fight). */
  extras?: (p: Person) => { label: string; act: () => void }[];
}

/** A speech bubble with buttons at the bottom of the screen. The world goes on behind it. */
export function bubble() {
  const text = h('div', { class: 'says' });
  const row = h('div', { class: 'row' });
  const el = h('div', { id: 'talk', class: 'hidden' }, text, row);
  document.body.append(el);
  return {
    show(says: string, buttons: { label: string; act: () => void }[]) {
      text.textContent = says;
      row.replaceChildren(...buttons.map((b) => button(b.label, b.act)));
      el.classList.remove('hidden');
    },
    hide: () => el.classList.add('hidden'),
    get open() {
      return !el.classList.contains('hidden');
    },
  };
}

function markTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#ffd21f';
  g.beginPath();
  g.arc(32, 32, 28, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#1d1f22';
  g.font = 'bold 46px system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('!', 32, 34);
  return new THREE.CanvasTexture(c);
}

export function talking(d: TalkDeps) {
  const box = bubble();
  const cancelBtn = button('', () => cancel());
  cancelBtn.id = 'favour-stop';
  cancelBtn.className = 'hidden';
  document.body.append(cancelBtn);

  let who: Person | null = null;
  let favour: Favour | null = null;
  let giver: Person | null = null; // null while they ride along
  let thing: THREE.Object3D | null = null;
  const later: { t: number; fn: () => void }[] = [];
  const after = (seconds: number, fn: () => void) => later.push({ t: seconds, fn });

  let marks: THREE.Sprite[] = [];
  const material = new THREE.SpriteMaterial({ map: markTexture() });

  const places: Places = {
    spot(x, z, min, max) {
      // Somewhere you can stand, with a footpath all the way from here.
      const here = d.walkGraph.nearest(x, z);
      for (let i = 0; i < 24; i++) {
        const n = d.walkGraph.randomNodeNear(x, z, min, max);
        if (n < 0 || (here >= 0 && d.walkGraph.piece(n) !== d.walkGraph.piece(here))) continue;
        const p = d.walkGraph.pts[n], far = Math.hypot(p[0] - x, p[1] - z);
        if (far >= min && far <= max && !d.water.contains(p[0], p[1]) && d.standable(p[0], p[1])) return p;
      }
      return null;
    },
    street(x, z, min, max) {
      const found: { name: string; p: Pt }[] = [];
      for (const r of d.map.roads) {
        if (!r.name || !r.drivable || r.tunnel || r.bridge) continue;
        for (const p of r.pts) {
          const far = Math.hypot(p[0] - x, p[1] - z);
          if (far >= min && far <= max) found.push({ name: r.name, p });
        }
      }
      return found[Math.floor(Math.random() * found.length)] ?? null;
    },
  };

  const player = (): Pt => [d.walker()?.x ?? 0, d.walker()?.z ?? 0];

  function close() {
    box.hide();
    if (who && who !== giver) d.people.release(who);
    who = null;
  }

  const say = (text: string, more: { label: string; act: () => void }[] = []) => box.show(text, [...more, ...reactions(), { label: '✕', act: close }]);

  function react(name: Emote['name'], mine: Emote['name'], text: string) {
    if (!who) return;
    who.emote = { name, t: 0 };
    d.heroEmote(mine);
    const p = who;
    after(2.5, () => p.emote?.name === name && (p.emote = null));
    say(text);
  }

  const reactions = () => [
    { label: t('wave'), act: () => react('wave', 'wave', line()) },
    { label: t('highFive'), act: () => (sound.coin(), react('five', 'five', t('highFived'))) },
    { label: t('dance'), act: () => react('dance', 'dance', t('danced')) },
    { label: t('joke'), act: () => react('laugh', 'laugh', joke()) },
    ...(who && d.extras ? d.extras(who) : []),
  ];

  function chat(p: Person) {
    close();
    who = p;
    d.people.hold(p, player());
    // Not right behind your own back: a step to the side, where the camera can see them.
    const w = d.walker();
    if (w && Math.abs((p.x - w.x) * -Math.sin(w.heading) + (p.z - w.z) * Math.cos(w.heading)) < 0.9) {
      p.x = w.x + Math.cos(w.heading) * 1.4 - Math.sin(w.heading) * 1.2;
      p.z = w.z + Math.sin(w.heading) * 1.4 + Math.cos(w.heading) * 1.2;
    }
    p.emote = { name: 'wave', t: 0 };
    after(1.5, () => p.emote?.name === 'wave' && (p.emote = null));
    if (p === giver && favour) return say(t(`favourWait_${favour.kind}`, { street: favour.street }), [{ label: t('favourStop'), act: cancel }]);
    say(line(), p.quest && !favour && d.free() ? [{ label: t('askHelp'), act: () => ask(p) }] : []);
  }

  /** Someone on a bicycle happily lends it and walks on. */
  function borrowFrom(p: Person) {
    const { x, z, heading } = p;
    d.people.drop(p);
    const friend = d.people.placeAt('walker', x - Math.sin(heading) * 1.6, z + Math.cos(heading) * 1.6, heading);
    const hold = d.people.hold(friend, [x, z]);
    friend.emote = { name: 'wave', t: 0 };
    after(3, () => d.people.release(friend, hold));
    d.takeBike(BICYCLE.colors[Math.floor(Math.random() * BICYCLE.colors.length)], x, z, heading);
    toast(t(`lend${1 + Math.floor(Math.random() * 4)}` as 'lend1'), 3);
  }

  /** The favour someone has in mind (the same one for as long as you talk). */
  function ask(p: Person, kind: FavourKind = FAVOURS[Math.floor(Math.random() * FAVOURS.length)]) {
    const f = makeFavour(kind, [p.x, p.z], places) ?? makeFavour('riddle', [p.x, p.z], places)!;
    box.show(t(`favourAsk_${f.kind}`, { street: f.street }), [
      { label: t('favourYes'), act: () => accept(p, f) },
      { label: t('notNow'), act: close },
    ]);
  }

  function accept(p: Person, f: Favour) {
    if (!d.free()) return close();
    p.quest = false;
    favour = f;
    giver = who = p;
    if (f.kind === 'riddle') return askRiddle();
    if (f.kind === 'sum') {
      box.hide();
      return d.flow(async () => {
        const right = !!d.progress.grade && (await mathGate(1, d.progress.grade, t('favourSum')));
        if (right) finish();
        else cancel();
      });
    }
    box.hide();
    who = null;
    if (f.kind === 'ride') {
      d.people.drop(p); // they hop on
      giver = null;
    } else thing = makeThing(f);
    toast(t(`favourGo_${f.kind}`, { street: f.street }), 3.5);
  }

  function askRiddle() {
    const r = riddle();
    const answers = r.a.map((label, i) => ({
      label,
      act: () => (i === 0 ? finish() : (sound.wrong(), box.show(`${t('riddleNo')}\n\n${r.q}`, answers))),
    })).sort(() => Math.random() - 0.5);
    box.show(r.q, [...answers, { label: '✕', act: cancel }]);
  }

  function makeThing(f: Favour): THREE.Object3D {
    let m: THREE.Object3D | null = null;
    if (f.kind === 'cat') (m = makeRider(null, 'cat')), m?.scale.multiplyScalar(1.6);
    if (!m) {
      const ball = f.kind === 'ball';
      m = new THREE.Mesh(ball ? new THREE.SphereGeometry(0.3, 12, 10) : new THREE.BoxGeometry(0.6, 0.45, 0.45), new THREE.MeshLambertMaterial({ color: ball ? 0xe5483c : 0xb98a52 }));
      m.position.y = 0.3;
    }
    const g = new THREE.Group();
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 8, 10, 1, true), new THREE.MeshBasicMaterial({ color: 0x35d07f, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false }));
    beam.position.y = 4.5;
    g.add(beam, m);
    g.position.set(f.target[0], 0, f.target[1]);
    d.scene.add(g);
    return g;
  }

  function clearThing() {
    thing?.removeFromParent();
    thing = null;
  }

  function finish() {
    const f = favour;
    if (!f) return;
    const reward = REWARD[f.kind];
    d.progress.coins += reward;
    d.save();
    sound.coin();
    if (!giver) {
      // Set down where they wanted to go.
      giver = d.people.placeAt('walker', f.target[0] + 1.5, f.target[1] + 1.5, 0);
      d.people.hold(giver, player());
    }
    const p = giver;
    p.emote = { name: 'dance', t: 0 };
    const hold = p.hold ?? 0; // (you may be talking again by then)
    after(3.5, () => d.people.release(p, hold));
    favour = giver = null;
    who = null;
    clearThing();
    box.show(t('favourThanks', { n: reward }), []);
    after(3, () => !who && box.hide());
  }

  /** Stopping costs nothing. */
  function cancel() {
    const f = favour;
    favour = null;
    clearThing();
    if (giver) d.people.release(giver);
    else if (f?.kind === 'ride') d.people.release(d.people.placeAt('walker', f.giver[0], f.giver[1], 0)); // (and off they walk)
    giver = null;
    close();
  }

  return {
    /** For the one button: someone to talk to, or a cyclist to ask. */
    option(w: Walker): Option | null {
      if (box.open && who) return null;
      const p = w.y < 3 ? d.people.nearest(w.x, w.z, 4.5) : null;
      if (!p) return null;
      const dist = Math.hypot(p.x - w.x, p.z - w.z);
      if (p.kind === 'cyclist') return { d: dist, label: t('askBike'), act: () => borrowFrom(p) };
      return dist < 3.2 ? { d: dist, label: t(p.quest && !favour ? 'talkHelp' : 'talk'), act: () => chat(p) } : null;
    },
    /** Once per frame; riding = in a car or on a bike. */
    update(dt: number, x: number, z: number, riding: boolean) {
      for (const l of [...later])
        if ((l.t -= dt) <= 0) {
          later.splice(later.indexOf(l), 1);
          l.fn();
        }
      if (who && who !== giver && (!d.walker() || !d.people.list.includes(who) || Math.hypot(who.x - x, who.z - z) > 6)) close();
      else if (who && who === giver && (!d.walker() || Math.hypot(who.x - x, who.z - z) > 6)) (who = null), box.hide();
      if (who) who.face = [x, z];
      if (favour) {
        // Whoever is waiting can't disappear (a race clears the street): then the favour is off.
        if (giver && !d.people.list.includes(giver)) cancel();
        else {
          const news = updateFavour(favour, x, z, riding);
          if (news === 'fetched') {
            clearThing();
            sound.coin();
            toast(t(favour.kind === 'cat' ? 'gotCat' : 'gotBall'), 3);
          } else if (news === 'done') finish();
        }
      }
      // "!" over people with something to ask.
      const show = favour ? [] : d.people.list.filter((p) => p.quest && p.down <= 0 && Math.hypot(p.x - x, p.z - z) < 55).slice(0, 6);
      while (marks.length < show.length) {
        const s = new THREE.Sprite(material);
        s.scale.set(0.8, 0.8, 1);
        marks.push(s);
        d.scene.add(s);
      }
      marks.forEach((s, i) => {
        s.visible = i < show.length;
        if (show[i]) s.position.set(show[i].x, 2.6, show[i].z);
      });
      cancelBtn.classList.toggle('hidden', !favour || favour.kind === 'riddle' || favour.kind === 'sum');
      if (favour && cancelBtn.textContent !== t('favourStop')) cancelBtn.textContent = t('favourStop');
    },
    get busy() {
      return !!favour;
    },
    get open() {
      return box.open;
    },
    get favour() {
      return favour;
    },
    get target(): Pt | null {
      return favour && !['riddle', 'sum'].includes(favour.kind) ? favour.target : null;
    },
    hud: () => (favour && !['riddle', 'sum'].includes(favour.kind) ? { title: t(`favourHud_${favour.kind}${favour.back ? '_back' : ''}` as 'favourHud_cat', { street: favour.street }), timer: '', low: false } : null),
    cancel,
    close,
    /** Testing aid and tests. */
    chat,
    ask,
  };
}
