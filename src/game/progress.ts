import type { CarUpgrades } from './cars';
import { SLOTS, garment, type Wear } from './wardrobe';
import { HOMES } from './homes';
import { characterById } from './characters';
import { BALLOONS, PHOTOS } from './flyPlaces';
import { ANIMALS, EGGS, type AnimalId } from './eggs';

export type Grade = 'g3' | 'g4' | 'g5' | 'g6' | 'g7' | 'g8' | 'vo1' | 'vo3';
export const GRADES: Grade[] = ['g3', 'g4', 'g5', 'g6', 'g7', 'g8', 'vo1', 'vo3'];

export interface Progress {
  grade: Grade | null; // null = not chosen yet (show start screen)
  coins: number;
  carId: string;
  owned: string[];
  upgrades: Record<string, CarUpgrades>;
  missionsDone: string[];
  points: number; // ⚡ stunt points, earned by driving (speed, jumps, loops)
  topSpeed: number; // km/h record
  built: string[]; // things built in the city (ramp groups, loops, tracks)
  eggsFound: number[]; // egg ids, in the order found (= the order they hatch)
  eggsHatched: number; // how many of those have hatched
  hatchMetres: number; // driven so far for the next one
  animals: Partial<Record<AnimalId, number>>; // how many of each
  rider: AnimalId | null; // the animal on the roof
  jobBest: number[]; // most jobs done in one shift, per job (taxi, ambulance, fire, police)
  skyBest: number[]; // best time (s) on each sky track, 0 = not finished yet
  raceBest: number[]; // best finishing place in each street race, 0 = never finished
  spots: string[]; // secret stunt spots found
  clothes: string[]; // bought in the shops
  wear: Wear; // what you have on
  who: string; // the character you are
  homes: string[]; // kinds of homes you have visited (ids in homes.ts)
  homesPlayed: string[]; // and where you finished the game
  homesPrize: boolean; // the reward for having seen them all
  doorTip: boolean; // you have been told about the doors that open
  flyBest: number[]; // best time (s) on the ring course of the plane, the helicopter and the hang glider, 0 = not finished yet
  balloons: number[]; // popped (list index); starts again when they are all gone
  photos: string[]; // photo spots you have a picture of
  cats: number; // rescued from a roof
}

const KEY = 'utrecht-drive-progress';
const KNOWN_CARS = ['compact', 'hatch', 'sedan', 'wagon', 'suv', 'offroad', 'pickup', 'minivan', 'coupe', 'sport', 'gt', 'rally', 'truck', 'limo', 'hyper', 'scooter', 'motorbike'];
const fresh = (): Progress => ({ grade: null, who: 'noor', doorTip: false, flyBest: [0, 0, 0], balloons: [], photos: [], cats: 0, homes: [], homesPlayed: [], homesPrize: false, coins: 0, carId: 'compact', owned: ['compact'], upgrades: {}, missionsDone: [], points: 0, topSpeed: 0, built: [], eggsFound: [], eggsHatched: 0, hatchMetres: 0, animals: {}, rider: null, skyBest: [0, 0, 0], raceBest: [0, 0, 0, 0], spots: [], clothes: [], wear: { hat: null, outfit: null, shoes: null }, jobBest: [0, 0, 0, 0] });

/** Saved in this browser only (profiles come later). */
export function loadProgress(): Progress {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return clean(JSON.parse(raw));
  } catch {
    /* storage unavailable */
  }
  return fresh();
}

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0);
const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
const level = (v: unknown) => (Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 3 ? (v as number) : 0);

/** Old or damaged saves (or hand-edited ones) are repaired field by field, never trusted as-is. */
export function clean(raw: unknown): Progress {
  const p = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  // Older saves used car ids that no longer exist.
  const owned = strings(p.owned).filter((id) => KNOWN_CARS.includes(id));
  if (!owned.includes('compact')) owned.unshift('compact');
  const carId = typeof p.carId === 'string' && owned.includes(p.carId) ? p.carId : 'compact';
  const upgrades: Record<string, CarUpgrades> = {};
  if (p.upgrades && typeof p.upgrades === 'object') {
    for (const [id, u] of Object.entries(p.upgrades as Record<string, Partial<CarUpgrades>>)) {
      if (!KNOWN_CARS.includes(id) || !u || typeof u !== 'object') continue;
      upgrades[id] = { engine: level(u.engine), tires: level(u.tires), armour: level(u.armour), paint: Number.isInteger(u.paint) && u.paint! >= 0 && u.paint! < 20 ? u.paint! : 0 };
    }
  }
  const eggsFound = Array.isArray(p.eggsFound) ? [...new Set(p.eggsFound.filter((i): i is number => Number.isInteger(i) && !!EGGS[i as number]))] : [];
  const animals: Progress['animals'] = {};
  const saved = (p.animals && typeof p.animals === 'object' ? p.animals : {}) as Record<string, unknown>;
  for (const id of ANIMALS) if (num(saved[id])) animals[id] = num(saved[id]);
  // Never more hatched than there are animals: an egg whose animal got lost hatches again.
  const eggsHatched = Math.min(num(p.eggsHatched), eggsFound.length, Object.values(animals).reduce((a, b) => a + b, 0));
  const times = Array.isArray(p.skyBest) ? p.skyBest : [], rings = Array.isArray(p.flyBest) ? p.flyBest : [];
  const time = (v: unknown) => (typeof v === 'number' && v > 5 && v < 3600 ? v : 0);
  const bought = [...new Set(strings(p.clothes))].filter((id) => garment(id));
  const worn = (p.wear && typeof p.wear === 'object' ? p.wear : {}) as Record<string, unknown>;
  const wear: Wear = { hat: null, outfit: null, shoes: null };
  for (const slot of SLOTS) if (bought.includes(worn[slot] as string) && garment(worn[slot] as string)!.slot === slot) wear[slot] = worn[slot] as string;
  const known = (v: unknown) => [...new Set(strings(v))].filter((id) => HOMES.some((o) => o.id === id));
  const homes = known(p.homes);
  return {
    clothes: bought,
    wear,
    who: characterById(p.who).id,
    doorTip: p.doorTip === true,
    homes,
    homesPlayed: known(p.homesPlayed).filter((id) => homes.includes(id)),
    homesPrize: p.homesPrize === true && homes.length === HOMES.length,
    jobBest: [0, 1, 2, 3].map((i) => num(Array.isArray(p.jobBest) ? p.jobBest[i] : 0)),
    raceBest: [0, 1, 2, 3].map((i) => Math.min(4, num(Array.isArray(p.raceBest) ? p.raceBest[i] : 0))),
    spots: [...new Set(strings(p.spots))].slice(0, 40),
    skyBest: [0, 1, 2].map((i) => time(times[i])),
    flyBest: [0, 1, 2].map((i) => time(rings[i])),
    balloons: Array.isArray(p.balloons) ? [...new Set(p.balloons.filter((i): i is number => Number.isInteger(i) && !!BALLOONS[i as number]))] : [],
    photos: [...new Set(strings(p.photos))].filter((id) => PHOTOS.some((o) => o.id === id)),
    cats: num(p.cats),
    eggsFound,
    eggsHatched,
    hatchMetres: eggsHatched < eggsFound.length ? num(p.hatchMetres) : 0,
    animals,
    rider: ANIMALS.includes(p.rider as AnimalId) && animals[p.rider as AnimalId] ? (p.rider as AnimalId) : null,
    grade: GRADES.includes(p.grade as Grade) ? (p.grade as Grade) : null,
    coins: num(p.coins),
    carId,
    owned: [...new Set(owned)],
    upgrades,
    missionsDone: strings(p.missionsDone),
    points: num(p.points),
    topSpeed: num(p.topSpeed),
    built: strings(p.built),
  };
}

export function saveProgress(p: Progress) {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* ignore */
  }
}

export const upgradesFor = (p: Progress, carId: string): CarUpgrades =>
  (p.upgrades[carId] ??= { engine: 0, tires: 0, armour: 0, paint: 0 });
