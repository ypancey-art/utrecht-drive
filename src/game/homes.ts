// The sixteen kinds of homes: each with its own colours, resident and one thing to play.
// The id is saved in the album: only ever add at the end.
import type { Pt } from './mapData';

export type GameId = 'pancakes' | 'band' | 'machine' | 'arcade' | 'cats' | 'dance' | 'paint' | 'cups' | 'treasure' | 'ghost' | 'plants' | 'fish' | 'bells' | 'mouse' | 'candles' | 'cake';
export interface Home {
  id: string;
  icon: string;
  game: GameId;
  door: number;
  floor: number;
  wall: number;
  /** Who lives here (a character from characters.ts). */
  who: string;
  nl: string;
  en: string;
  /** What they say when you come in: also what there is to do. */
  hiNl: string;
  hiEn: string;
}
const H = (id: string, icon: string, game: GameId, door: number, floor: number, wall: number, who: string, nl: string, en: string, hiNl: string, hiEn: string): Home => ({ id, icon, game, door, floor, wall, who, nl, en, hiNl, hiEn });

export const HOMES: Home[] = [
  H('pancake', '🥞', 'pancakes', 0xffb300, 0xe0a868, 0xffe6a3, 'oma', 'Het pannenkoekenhuis', 'The pancake house', 'Pannenkoeken! Gooi jij ze om?', 'Pancakes! Will you flip them?'),
  H('music', '🎵', 'band', 0x9a5ae0, 0x7a4a2e, 0xc9b0ff, 'kofi', 'Het muziekhuis', 'The music house', 'Speel mee! Kies een instrument.', 'Play along! Pick an instrument.'),
  H('inventor', '⚙️', 'machine', 0x7a88a0, 0x9aa6b8, 0xbfe3e8, 'robot', 'De uitvinder', 'The inventor', 'Piep! Druk op een knop. Durf je?', 'Bleep! Press a button. Do you dare?'),
  H('gamer', '🎮', 'arcade', 0x3a3fe0, 0x2f3560, 0x5a55c8, 'bilal', 'De gamekamer', 'The games room', 'Vang de appels! Ik heb het record.', 'Catch the apples! I have the record.'),
  H('cats', '🐈', 'cats', 0xff8ac4, 0xf0cf98, 0xffd0e2, 'yara', 'Het kattenhuis', 'The cat house', 'Mijn zeven katten zijn verstopt!', 'My seven cats are hiding!'),
  H('disco', '🪩', 'dance', 0xff2f9f, 0x2a2350, 0x4a2a80, 'banana', 'Het discohuis', 'The disco house', 'Dans mij na!', 'Copy my dance!'),
  H('painter', '🎨', 'paint', 0xff7a1f, 0xf4efe2, 0xbfe6ff, 'noor', 'Het schildershuis', 'The painter’s house', 'Maak een schilderij voor aan mijn muur!', 'Make a painting for my wall!'),
  H('magic', '🎩', 'cups', 0x2a2350, 0x8a2a4a, 0x5a3a9a, 'amara', 'De goochelaar', 'The magician', 'Onder welke beker zit de bal?', 'Which cup hides the ball?'),
  H('pirate', '🦜', 'treasure', 0x5a3a26, 0x9a6a3a, 0x7ab8c8, 'henk', 'De piratenzolder', 'The pirate attic', 'Arrr! Volg de plaatjes naar de schat!', 'Arrr! Follow the pictures to the treasure!'),
  H('ghost', '👻', 'ghost', 0x5a6a8a, 0x5a5470, 0x7a78a0, 'sem', 'Het spookhuis', 'The ghost house', 'Hihi! Doe alle lampen aan. Waar is het spookje?', 'Hee hee! Switch on all the lamps. Where is the ghost?'),
  H('jungle', '🌴', 'plants', 0x22b573, 0x8ac46a, 0xa8e6a0, 'dino', 'Het junglehuis', 'The jungle house', 'Geef de planten water. Pas op, eentje groeit hard!', 'Water the plants. Careful, one grows fast!'),
  H('aquarium', '🐠', 'fish', 0x1f9fe8, 0xf0dca0, 0x6ac8f0, 'astro', 'Het aquariumhuis', 'The aquarium house', 'Blub! Welke vis heeft honger?', 'Blub! Which fish is hungry?'),
  H('upside', '🙃', 'bells', 0x35d0c8, 0xf7f2ff, 0xffe36b, 'sem', 'Het huis op z’n kop', 'The upside-down house', 'Spring! Laat alle bellen rinkelen.', 'Jump! Ring all the bells.'),
  H('giant', '🐭', 'mouse', 0x8a5a36, 0xd8a860, 0xb5dca0, 'dino', 'Het reuzenhuis', 'The giant’s house', 'Oei, wat ben jij klein! Vang je mijn muis?', 'My, you are tiny! Can you catch my mouse?'),
  H('party', '🎂', 'candles', 0xff4f6d, 0xffd9a0, 0x9fe0ff, 'amara', 'Het feesthuis', 'The party house', 'Ik ben jarig! Help je blazen?', 'It’s my birthday! Will you help me blow?'),
  H('bakery', '🧁', 'cake', 0xc98a52, 0xf2f2f2, 0xffc2a8, 'henk', 'De taartenbakker', 'The cake baker', 'Stapel de hoogste taart!', 'Stack the tallest cake!'),
];
export const homeName = (h: Home, lang: 'nl' | 'en') => h[lang];
export const HOME_COINS = 15, ALL_HOMES_COINS = 200;

const CELL = 17, TURN = (63 * Math.PI) / 180;
/** Which home is behind a door here: goes by the place alone, so it never changes, in a pattern that
 *  keeps two of the same kind at least 40 m apart. */
export function homeAt([x, z]: Pt): number {
  const c = Math.cos(TURN), s = Math.sin(TURN), n = HOMES.length;
  const a = Math.floor((x * c - z * s) / CELL), b = Math.floor((x * s + z * c) / CELL);
  return (((a + 6 * b) % n) + n) % n;
}
