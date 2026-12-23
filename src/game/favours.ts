// Small favours people ask for on the street. No timer, and stopping costs nothing.
import type { Pt } from './mapData';

export type FavourKind = 'cat' | 'ball' | 'parcel' | 'ride' | 'riddle' | 'sum';
export const FAVOURS: FavourKind[] = ['cat', 'ball', 'parcel', 'ride', 'riddle', 'sum'];
export const REWARD: Record<FavourKind, number> = { cat: 20, ball: 15, parcel: 20, ride: 30, riddle: 10, sum: 15 };

export interface Favour {
  kind: FavourKind;
  giver: Pt;
  target: Pt;
  /** Cat or ball: found it, now back to who asked. */
  back: boolean;
  done: boolean;
  street: string;
}

export interface Places {
  /** Somewhere to walk to, between min and max metres away. */
  spot(x: number, z: number, min: number, max: number): Pt | null;
  /** A named street to be driven to. */
  street(x: number, z: number, min: number, max: number): { name: string; p: Pt } | null;
}

/** A new favour, or null if there is nowhere suitable near. Riddles and sums are answered on the spot. */
export function makeFavour(kind: FavourKind, giver: Pt, places: Places): Favour | null {
  const f: Favour = { kind, giver, target: giver, back: false, done: false, street: '' };
  if (kind === 'ride') {
    const s = places.street(giver[0], giver[1], 120, 300);
    return s ? { ...f, target: s.p, street: s.name } : null;
  }
  if (kind === 'riddle' || kind === 'sum') return f;
  const target = kind === 'parcel' ? places.spot(giver[0], giver[1], 35, 90) : places.spot(giver[0], giver[1], 18, 55);
  return target ? { ...f, target } : null;
}

/** Moves the favour along; riding = in a car or on a bike (not walking). */
export function updateFavour(f: Favour, x: number, z: number, riding: boolean): 'fetched' | 'done' | null {
  if (f.done || f.kind === 'riddle' || f.kind === 'sum') return null;
  const d = Math.hypot(f.target[0] - x, f.target[1] - z);
  if (f.kind === 'ride') {
    if (!riding || d > 12) return null;
  } else if (d > 3) return null;
  if ((f.kind === 'cat' || f.kind === 'ball') && !f.back) {
    f.back = true;
    f.target = f.giver;
    return 'fetched';
  }
  f.done = true;
  return 'done';
}
