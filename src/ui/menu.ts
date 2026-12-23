// The menu: big picture tiles in groups, at most two taps from anything. Also the start screen, the
// choice of who you are, and the drawing of the keys.
import * as THREE from 'three';
import { t, getLang, setLang, gradeName, type Lang } from '../i18n';
import { GRADES, type Grade } from '../game/progress';
import { CHARACTERS, characterById } from '../game/characters';
import { KEYS, keyNames, type KeyId } from '../game/keys';
import { Toon } from '../art/toonPeople';
import { h, button, modal } from './ui';

export interface Tile<T> {
  icon: string;
  label: string;
  value: T;
  color: string; // a class: sun, sky, leaf, berry, grape, tang, mint
  key?: KeyId;
  /** A small extra line. */
  note?: string;
}
const hasKeys = () => !document.body.classList.contains('touch-device');
const badge = (id: KeyId) => h('kbd', { class: 'key small' }, keyNames(id, getLang(), layout)[0]);

export function tile<T>(it: Tile<T>, onClick: () => void) {
  const b = button('', onClick, `tile ${it.color}`);
  b.append(h('span', { class: 'tile-icon', 'aria-hidden': 'true' }, it.icon), h('span', { class: 'tile-label' }, it.label));
  if (it.note) b.append(h('span', { class: 'tile-note' }, it.note));
  if (it.key && hasKeys()) b.append(badge(it.key));
  return b;
}

/** A screen of tiles. Resolves with the chosen value, or null for the big green button. */
export function tiles<T>(title: string, list: Tile<T>[], shut: string, top: HTMLElement | null = null): Promise<T | null> {
  return new Promise((resolve) => {
    const pick = (v: T | null) => {
      close();
      resolve(v);
    };
    const back = button(shut, () => pick(null), 'primary big esc');
    const close = modal(h('div', { class: 'menu-head' }, h('h2', {}, title), top), h('div', { class: 'tiles' }, ...list.map((it) => tile(it, () => pick(it.value)))), h('div', { class: 'row foot' }, back));
  });
}

export const logo = () => h('div', { class: 'logo', role: 'img', 'aria-label': 'Utrecht Drive' }, h('span', { class: 'logo-a' }, ...[...'Utrecht'].map((c) => h('i', {}, c))), h('span', { class: 'logo-b' }, ...[...'DRIVE'].map((c) => h('i', {}, c)), h('b', {}, '🚗')));

let faces: Map<string, string> | null = null;
/** A picture of each character, drawn once. */
function portraits() {
  if (faces) return faces;
  faces = new Map();
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setSize(180, 220);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x9aa8d8, 2.4));
  const sun = new THREE.DirectionalLight(0xfff0d0, 2);
  sun.position.set(3, 4, 2);
  scene.add(sun);
  const camera = new THREE.PerspectiveCamera(24, 180 / 220, 0.1, 20);
  camera.position.set(4.9, 1.5, 1.7);
  camera.lookAt(0, 0.98, 0);
  for (const c of CHARACTERS) {
    const toon = new Toon(c);
    toon.pose({ name: 'idle', t: 0.6 }, { name: 'wave', t: 0.1 });
    toon.root.scale.setScalar(1); // everybody fills the picture
    scene.add(toon.root);
    renderer.render(scene, camera);
    faces.set(c.id, renderer.domElement.toDataURL());
    toon.dispose();
  }
  renderer.dispose();
  renderer.forceContextLoss();
  return faces;
}

/** The row (or grid) with everybody you can be. */
function characterPicker(current: string, onPick: (id: string) => void, cls: string) {
  const pics = portraits(), box = h('div', { class: `people ${cls}` });
  const buttons = CHARACTERS.map((c) => {
    const b = button('', () => {
      buttons.forEach((o) => o.classList.toggle('on', o === b));
      buttons.forEach((o) => o.setAttribute('aria-pressed', String(o === b)));
      onPick(c.id);
    }, c.id === current ? 'person on' : 'person');
    b.append(h('img', { src: pics.get(c.id)!, alt: '' }), h('span', {}, getLang() === 'nl' ? c.nl : c.en));
    b.setAttribute('aria-pressed', String(c.id === current));
    return b;
  });
  box.append(...buttons);
  return box;
}

export function chooseCharacter(current: string, onPick: (id: string) => void): Promise<void> {
  return new Promise((resolve) => {
    const name = () => (getLang() === 'nl' ? characterById(current).nl : characterById(current).en);
    const who = h('span', { class: 'coins-big' }, name());
    const close = modal(
      h('div', { class: 'menu-head' }, h('h2', {}, `🧒 ${t('whoAmI')}`), who),
      h('p', { class: 'muted' }, t('whoFree')),
      characterPicker(current, (id) => {
        current = id;
        who.textContent = name();
        onPick(id);
      }, 'grid-people'),
      h('div', { class: 'row foot' }, button(t('allDone'), () => {
        close();
        resolve();
      }, 'primary big esc')),
    );
  });
}

/** First screen: language, who you are and grade. Later (from the settings): language and grade. */
export function startScreen(current: Grade | null, who: { id: string; pick: (id: string) => void } | null): Promise<Grade> {
  return new Promise((resolve) => {
    let close = () => {};
    const first = !current;
    document.body.classList.toggle('starting', first);
    const done = (g: Grade) => {
      document.body.classList.remove('starting');
      close();
      resolve(g);
    };
    const render = () => {
      close();
      const langs = h('div', { class: 'row langs' },
        ...(['nl', 'en'] as Lang[]).map((l) => button(l === 'nl' ? '🇳🇱 Nederlands' : '🇬🇧 English', () => {
          setLang(l);
          render();
        }, getLang() === l ? 'primary' : '')),
      );
      const colors = ['leaf', 'sun', 'tang', 'berry', 'grape', 'sky', 'mint'];
      const grades = h('div', { class: 'grid grades' }, ...GRADES.map((g, i) => button(gradeName(g), () => done(g), `${colors[i % colors.length]}${g === current ? ' on' : ''}`)));
      close = modal(
        logo(), langs,
        who && h('h3', {}, t('whoAmI')),
        who && characterPicker(who.id, (id) => ((who.id = id), who.pick(id)), 'row-people'),
        h('h3', {}, t('chooseGrade')), grades,
        first ? null : h('div', { class: 'row foot' }, button(t('menuBack'), () => done(current!), 'primary big esc')),
      );
      document.querySelector('.row-people .on')?.scrollIntoView({ inline: 'center', block: 'nearest' });
    };
    render();
  });
}

// What this keyboard has where (Chrome and Edge tell; elsewhere the usual letters are shown).
let layout: { get(code: string): string | undefined } | null = null;
void (navigator as unknown as { keyboard?: { getLayoutMap?: () => Promise<Map<string, string>> } }).keyboard?.getLayoutMap?.().then((m) => (layout = m), () => {});

/** All the keys, drawn as keys. */
export function keyScreen(): Promise<void> {
  return new Promise((resolve) => {
    const lang = getLang();
    const row = (k: (typeof KEYS)[number]) => h('div', { class: 'key-row' }, h('span', { class: 'key-icon' }, k.icon), h('span', { class: 'keys' }, ...keyNames(k.id, lang, layout).map((n) => h('kbd', { class: n.length > 2 ? 'key wide' : 'key' }, n))), h('span', { class: 'key-text' }, k[lang]));
    const drive = ['gas', 'brake', 'left', 'right', 'handbrake', 'bell', 'jump', 'sprint'], out = ['getOut', 'use', 'reset', 'horn', 'camera', 'lookBack', 'throw', 'talk'];
    const inAir = (k: (typeof KEYS)[number]) => k.when.length === 1 && k.when[0] === 'fly';
    const group = (title: string, color: string, ids: (typeof KEYS)[number][]) => h('section', { class: `key-group ${color}` }, h('h3', {}, title), ...ids.map(row));
    const close = modal(
      h('div', { class: 'menu-head' }, h('h2', {}, `⌨️ ${t('keysTitle')}`)),
      h('div', { class: 'key-groups' },
        group(t('keysMove'), 'sky', KEYS.filter((k) => drive.includes(k.id))),
        group(t('keysDo'), 'berry', KEYS.filter((k) => out.includes(k.id))),
        group(t('keysFly'), 'sun', KEYS.filter(inAir)),
        group(t('keysOpen'), 'leaf', KEYS.filter((k) => !drive.includes(k.id) && !out.includes(k.id) && !inAir(k)))),
      h('p', { class: 'muted' }, t('keysSums')),
      h('div', { class: 'row foot' }, button(t('close'), () => {
        close();
        resolve();
      }, 'primary big esc')),
    );
  });
}
