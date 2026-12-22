// Egg hunt: 40 eggs at fixed places; one at a time hatches on the car roof by driving.
import type { Progress } from './progress';

export type Rarity = 'easy' | 'medium' | 'rare';
/** Where an egg is: y is the height of the car's centre when it picks the egg up. */
export interface Egg { x: number; y: number; z: number; rarity: Rarity; foot?: boolean } // foot: only walkers and cyclists

const at = (rarity: Rarity, y: number, list: [number, number][]) => list.map(([x, z]): Egg => ({ x, y, z, rarity }));

// The order is the egg's id in the saved game: only ever add at the end.
export const EGGS: Egg[] = [
  // On the streets.
  ...at('easy', 0.7, [[-605, 237], [500, 414], [-437, -480], [581, -264], [-72, 614], [130, -605], [-374, -76], [392, 70], [-256, 312], [200, -274], [-111, -395], [149, 397], [-643, -76], [634, -12], [358, -494], [-403, 506], [210, 608], [-486, -267]]),
  // Playgrounds, parks and odd corners.
  ...at('medium', 0.7, [[-661, -666], [614, -601], [-308, -664], [436, 241], [-201, -244], [622, 672], [-4, 248], [-102, -690]]),
  // Stunts: just past a free roof ramp (up on the roof), or in the flight of a free jump.
  { x: -371.4, y: 5.3, z: -9.9, rarity: 'rare' },
  { x: 101.7, y: 9.3, z: 28.9, rarity: 'rare' },
  { x: -150.3, y: 4.2, z: 21.9, rarity: 'rare' },
  { x: 530.1, y: 4.2, z: 300, rarity: 'rare' },
  // Only on foot or by bicycle: playgrounds, courtyards and narrow paths.
  ...at('easy', 0.7, [[-374.6, 119.5], [155.8, -527.8], [309.8, -414.3], [564.7, -170.8]]).map((e) => ({ ...e, foot: true })),
  ...at('medium', 0.7, [[-158, -159.8], [466.2, -120.7], [-305.7, 573.6], [-301.3, 227.1], [593, 463.9], [-398.3, -306.9]]).map((e) => ({ ...e, foot: true })),
];

export const PICKUP_RADIUS = 3;
export const PICKUP_HEIGHT = 2.2;
export const touches = (e: Egg, p: { x: number; y: number; z: number }) =>
  Math.abs(p.y - e.y) < PICKUP_HEIGHT && (p.x - e.x) ** 2 + (p.z - e.z) ** 2 < PICKUP_RADIUS ** 2;

/** Metres of driving needed to hatch. */
export const HATCH_METRES: Record<Rarity, number> = { easy: 1000, medium: 2000, rare: 3000 };
export const FLIP_METRES = 300;

export const ANIMALS = ['duck', 'rabbit', 'cat', 'frog', 'hedgehog', 'pigeon', 'heron', 'fox', 'owl', 'squirrel', 'beaver', 'swan'] as const;
export type AnimalId = (typeof ANIMALS)[number];
/** Which animals come out of which egg. The golden swan is one of the two rarest. */
export const POOLS: Record<Rarity, AnimalId[]> = {
  easy: ['duck', 'rabbit', 'cat', 'frog', 'hedgehog', 'pigeon'],
  medium: ['heron', 'fox', 'owl', 'squirrel'],
  rare: ['beaver', 'swan'],
};

/** The egg now hatching (eggs hatch in the order they were found), or null. */
export const hatching = (p: Progress): Egg | null => EGGS[p.eggsFound[p.eggsHatched]] ?? null;

/** Picks up any egg the car touches; returns it, or null. */
export function collect(p: Progress, pos: { x: number; y: number; z: number }, onFoot = false): Egg | null {
  for (let i = 0; i < EGGS.length; i++)
    if (touches(EGGS[i], pos) && !p.eggsFound.includes(i) && (onFoot || !EGGS[i].foot)) {
      p.eggsFound.push(i);
      return EGGS[i];
    }
  return null;
}

/** Counts driven metres towards the hatching egg; returns the animal if it hatches. */
export function addMetres(p: Progress, metres: number, rand: () => number = Math.random): AnimalId | null {
  const egg = hatching(p);
  if (!egg) return null;
  p.hatchMetres += metres;
  const need = HATCH_METRES[egg.rarity];
  if (p.hatchMetres < need) return null;
  p.eggsHatched++;
  p.hatchMetres = hatching(p) ? p.hatchMetres - need : 0;
  // A new animal first, so the album can always be completed.
  const pool = POOLS[egg.rarity];
  const fresh = pool.filter((a) => !p.animals[a]);
  const from = fresh.length ? fresh : pool;
  const animal = from[Math.floor(rand() * from.length)];
  p.animals[animal] = (p.animals[animal] ?? 0) + 1;
  p.rider = animal;
  return animal;
}
