// Secret stunt spots: fifteen existing ramps with a name. Jump off one and land well to find it.
export interface StuntSpot { id: string; x: number; z: number; nl: string; en: string }

const spot = (id: string, x: number, z: number, nl: string, en: string): StuntSpot => ({ id, x, z, nl, en });
export const SPOTS: StuntSpot[] = [
  spot('frog', -427.03, -270.25, 'De Kikkersprong', 'The Frog Leap'),
  spot('pancake', 680, 625, 'De Pannenkoek', 'The Pancake'),
  spot('cheese', 655, -640, 'De Kaasschaaf', 'The Cheese Slicer'),
  spot('rocket', -290, 680, 'De Raket', 'The Rocket'),
  spot('pigeon', 315, -40, 'Duivenvlucht', 'Pigeon Flight'),
  spot('noodle', 71.44, -551.54, 'De Natte Noedel', 'The Wet Noodle'),
  spot('duck', -609.75, 280.97, 'Eendenduik', 'Duck Dive'),
  spot('banana', -135, 140, 'De Bananenschil', 'The Banana Skin'),
  spot('owl', -635, -690, 'De Uilenknal', 'Owl Pop'),
  spot('splash', 145, 595, 'Plons Royale', 'Splash Royale'),
  spot('sausage', 680, 80, 'De Vliegende Frikandel', 'The Flying Sausage'),
  spot('goat', 390, 360, 'Geitensprong', 'Goat Hop'),
  spot('wobble', 606.54, -251.44, 'De Wiebelwip', 'The Wobble'),
  spot('pudding', -75, -185, 'Puddingbult', 'Pudding Bump'),
  spot('moon', -255, -575, 'Maanmissie', 'Moon Mission'),
];
export const SPOT_COINS = 15;

/** The spot whose ramp a jump took off from, if any. */
export const spotAt = (x: number, z: number) => SPOTS.find((s) => Math.hypot(s.x - x, s.z - z) < 9) ?? null;

/** A jump from (x, z) that landed: the spot it finds (only the first time), with its reward. */
export function findSpot(progress: { coins: number; spots: string[] }, x: number, z: number, air: number, upY: number): StuntSpot | null {
  if (air < 0.6 || upY < 0.7) return null;
  const s = spotAt(x, z);
  if (!s || progress.spots.includes(s.id)) return null;
  progress.spots.push(s.id);
  progress.coins += SPOT_COINS;
  return s;
}
