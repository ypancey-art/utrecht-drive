import { SPOTS } from '../game/spots';
import { HOMES, homeName } from '../game/homes';
import * as THREE from 'three';
import { t, getLang } from '../i18n';
import { ANIMALS, EGGS, type AnimalId } from '../game/eggs';
import type { Progress } from '../game/progress';
import { makeAnimal } from '../art/eggMeshes';
import { h, button, modal } from './ui';
import { SKY_UNLOCKS, skyUnlocked, medal } from '../game/skyTracks';
import { MEDALS, fmtRace } from './skyRace';

let pictures: Record<string, string> | null = null;
/** A picture of each animal, drawn once. */
function drawAnimals() {
  if (pictures) return pictures;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setSize(176, 176);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x667788, 2));
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 20);
  camera.position.set(2.6, 1.5, 2.6);
  camera.lookAt(0, 0.7, 0);
  pictures = {};
  for (const id of ANIMALS) {
    const animal = makeAnimal(id);
    scene.add(animal);
    renderer.render(scene, camera);
    pictures[id] = renderer.domElement.toDataURL();
    scene.remove(animal);
  }
  renderer.dispose();
  renderer.forceContextLoss();
  return pictures;
}

/** 12 animals: silhouettes until hatched; tap one you have to take it along. */
export function openAlbum(p: Progress, onChange: () => void, onGuide: (track: number) => void): Promise<void> {
  return new Promise((resolve) => {
    const pics = drawAnimals();
    const slots = new Map<AnimalId, HTMLButtonElement>();
    const grid = h('div', { class: 'album' });
    const select = () => slots.forEach((b, id) => b.classList.toggle('primary', p.rider === id));
    for (const id of ANIMALS) {
      const n = p.animals[id] ?? 0;
      const b = button('', () => {
        p.rider = id;
        select();
        onChange();
      });
      b.append(h('img', { src: pics[id], alt: '', class: n ? '' : 'missing' }), n ? t(`animal_${id}`) + (n > 1 ? ` ×${n}` : '') : '?');
      b.disabled = !n;
      slots.set(id, b);
      grid.append(b);
    }
    select();
    const found = Object.keys(p.animals).length;
    const tracks = SKY_UNLOCKS.map((u, i) => {
      const name = `🎢 ${t('raceName', { n: i + 1 })}`, best = p.skyBest[i];
      if (!skyUnlocked(p, i))
        return h('p', { class: 'muted' }, `🔒 ${name}: ${t('raceNeed', { e: Math.min(p.eggsFound.length, u.eggs), en: u.eggs, a: Math.min(found, u.animals), an: u.animals })}`);
      return h('div', { class: 'row' }, h('span', {}, name + (best ? ` · ${fmtRace(best)} s ${MEDALS[medal(i, best)]}` : '')), button(t('raceShow'), () => {
        close();
        onGuide(i);
        resolve();
      }));
    });
    const close = modal(
      h('h2', {}, `🥚 ${t('album')}`),
      h('p', {}, t('eggsFound', { n: p.eggsFound.length, total: EGGS.length })),
      h('p', { class: 'muted' }, t('albumHint')),
      grid,
      ...tracks,
      h('p', {}, t('spotsFound', { a: p.spots.length, b: SPOTS.length })),
      h('h3', {}, t('homesTitle')),
      h('p', {}, t('homesFound', { a: p.homes.length, b: HOMES.length })),
      h('div', { class: 'album homes' }, ...HOMES.map((o) => {
        const seen = p.homes.includes(o.id), css = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
        return h('div', { class: seen ? 'home' : 'home missing', style: seen ? `background: linear-gradient(${css(o.wall)} 62%, ${css(o.floor)} 62%)` : '' },
          h('span', {}, o.icon), h('b', {}, seen ? homeName(o, getLang()) + (p.homesPlayed.includes(o.id) ? ' ⭐' : '') : '?'));
      })),
      h('div', { class: 'row foot' }, button(t('close_album'), () => {
        close();
        resolve();
      }, 'primary big esc')),
    );
  });
}
