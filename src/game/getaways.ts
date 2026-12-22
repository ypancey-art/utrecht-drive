// Silly getaways: take something daft, shake off the police or reach the hideout. Being caught
// only costs the loot. Visuals and dialogs are in ui/activities.ts.
import { namedPlace, type Place } from './jobs';
import type { MapData, Pt } from './mapData';
import { STAR_LEVELS, type Police } from './police';

export type LootId = 'cheese' | 'bike' | 'cake' | 'duck';
export interface Loot { id: LootId; icon: string; stars: 1 | 2 | 3 }
export const LOOT: Loot[] = [
  { id: 'duck', icon: '🦆', stars: 1 },
  { id: 'cake', icon: '🎂', stars: 1 },
  { id: 'bike', icon: '🚲', stars: 2 },
  { id: 'cheese', icon: '🧀', stars: 3 },
];
/** Where loot lies waiting, and where the hideouts are. */
export const LOOT_SPOTS = ['Tiberdreef', 'Brailledreef', 'Taagdreef', 'Theemsdreef'];
export const HIDEOUTS = ['Gageldijk', 'Ebrodreef', 'Seinedreef', 'Atlasdreef', 'Lorentzlaan'];
export const HIDEOUT_RADIUS = 11;

export const randomLoot = (rnd: () => number = Math.random) => LOOT[Math.floor(rnd() * LOOT.length)];

/** A hideout that is a fair drive away from (x, z). */
export function randomHideout(map: MapData, from: Pt, rnd: () => number = Math.random): Place {
  const all = HIDEOUTS.map((n) => namedPlace(map, n));
  const far = all.filter((h) => Math.hypot(h.p[0] - from[0], h.p[1] - from[1]) > 200);
  const list = far.length ? far : all;
  return list[Math.floor(rnd() * list.length)];
}

export const getawayReward = (loot: Loot) => 10 + 20 * loot.stars;

/** Shaking them off only counts this far from where you took it, or waiting would win. */
export const FLED = 120;

export class Getaway {
  constructor(readonly loot: Loot, readonly hideout: Place, private from: Pt, private police: Police) {
    police.clear();
    police.heat = 0; // only the loot decides how many come
    police.addCrash(STAR_LEVELS[loot.stars - 1]);
  }

  /** Feed it what police.update returned. 'won' and 'lost' end it and call off the police. */
  update(chase: 'caught' | 'escaped' | null, x: number, z: number): 'won' | 'lost' | null {
    const home = Math.hypot(x - this.hideout.p[0], z - this.hideout.p[1]) < HIDEOUT_RADIUS;
    const end = chase === 'caught' ? 'lost' : (chase === 'escaped' && Math.hypot(x - this.from[0], z - this.from[1]) > FLED) || home ? 'won' : null;
    if (end) this.police.clear();
    return end;
  }
}
