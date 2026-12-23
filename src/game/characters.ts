// Who you can be. Free to choose. The order is the number sent to other players and the id is
// saved: only ever add at the end. The shapes are built in src/art/toonPeople.ts.
export type Hair = 'short' | 'bob' | 'pony' | 'puffs' | 'afro' | 'spiky' | 'bun' | 'curly' | 'bald' | 'hijab' | 'long' | 'cap' | 'mohawk';
export type Suit = 'robot' | 'dino' | 'astronaut' | 'banana';
export type Extra = 'backpack' | 'glasses' | 'beard' | 'moustache' | 'scarf' | 'skirt' | 'stripes' | 'heart' | 'star';
export interface Figure {
  skin: number; hair: Hair; hairColor: number; shirt: number; pants: number; shoes: number;
  accent: number; // backpack, scarf, stripes
  extras: Extra[];
  size: number; // 1 = grown-up
  suit?: Suit;
}
export interface Character extends Figure { id: string; nl: string; en: string }

const who = (id: string, nl: string, en: string, f: Figure): Character => ({ id, nl, en, ...f });
export const CHARACTERS: Character[] = [
  who('noor', 'Noor', 'Noor', { skin: 0xd99a6c, hair: 'pony', hairColor: 0x3a2018, shirt: 0xff4f6d, pants: 0x2f5fd0, shoes: 0xffffff, accent: 0xffc92e, extras: ['backpack', 'star'], size: 0.94 }),
  who('sem', 'Sem', 'Sem', { skin: 0xffcba4, hair: 'spiky', hairColor: 0xffb52e, shirt: 0x1fb5a6, pants: 0x3a3f63, shoes: 0xff5a4e, accent: 0xff7a2e, extras: ['backpack', 'stripes'], size: 0.92 }),
  who('amara', 'Amara', 'Amara', { skin: 0x7a4a2e, hair: 'puffs', hairColor: 0x1f1512, shirt: 0xffc92e, pants: 0x8a4fd8, shoes: 0xff7fbf, accent: 0x2fc2e8, extras: ['backpack', 'heart'], size: 0.9 }),
  who('bilal', 'Bilal', 'Bilal', { skin: 0xb87848, hair: 'curly', hairColor: 0x2a1a14, shirt: 0x3a86ff, pants: 0x55606e, shoes: 0xffd23b, accent: 0x3ecf6a, extras: ['backpack', 'glasses'], size: 0.95 }),
  who('yara', 'Yara', 'Yara', { skin: 0xe8b088, hair: 'hijab', hairColor: 0xa463f2, shirt: 0xff8ac4, pants: 0x3a3f80, shoes: 0xffffff, accent: 0xffe27a, extras: ['backpack', 'skirt'], size: 0.96 }),
  who('kofi', 'Kofi', 'Kofi', { skin: 0x5a3422, hair: 'afro', hairColor: 0x18100e, shirt: 0xff7a1f, pants: 0x2a7a5a, shoes: 0xffffff, accent: 0x7f5bff, extras: ['stripes', 'scarf'], size: 1.02 }),
  who('oma', 'Oma Truus', 'Granny Truus', { skin: 0xffd2b0, hair: 'bun', hairColor: 0xe6e2f0, shirt: 0x9a5ae0, pants: 0x6a4a80, shoes: 0xd9433a, accent: 0xff7fbf, extras: ['glasses', 'skirt', 'scarf'], size: 0.97 }),
  who('henk', 'Henk', 'Henk', { skin: 0xf5b48c, hair: 'bald', hairColor: 0xd96a2a, shirt: 0xe8453c, pants: 0x35507a, shoes: 0x5a3a26, accent: 0xffffff, extras: ['beard', 'stripes'], size: 1.06 }),
  who('robot', 'Robot Piep', 'Bleep the robot', { skin: 0xb8c4d6, hair: 'bald', hairColor: 0x8794a8, shirt: 0x35c4e8, pants: 0x7a88a0, shoes: 0xff7a2e, accent: 0xffc92e, extras: [], size: 1, suit: 'robot' }),
  who('dino', 'Dino', 'Dino', { skin: 0xffcba4, hair: 'bald', hairColor: 0x3fbf5a, shirt: 0x3fbf5a, pants: 0x3fbf5a, shoes: 0x2f9a4a, accent: 0xffb52e, extras: [], size: 0.96, suit: 'dino' }),
  who('astro', 'Astronaut', 'Astronaut', { skin: 0x9a6038, hair: 'short', hairColor: 0x2a1a14, shirt: 0xf4f6ff, pants: 0xf4f6ff, shoes: 0x3a86ff, accent: 0xff5a4e, extras: [], size: 1.02, suit: 'astronaut' }),
  who('banana', 'Banaan', 'Banana', { skin: 0xf0b088, hair: 'bald', hairColor: 0xffd93b, shirt: 0xffd93b, pants: 0x4a3f3a, shoes: 0xff4f6d, accent: 0x7a5a2a, extras: [], size: 1, suit: 'banana' }),
];
export const characterById = (id: unknown): Character => CHARACTERS.find((c) => c.id === id) ?? CHARACTERS[0];
/** The number other players get, and back. Anything odd (or an older game) is the first character. */
export const characterCode = (id: string) => Math.max(0, CHARACTERS.findIndex((c) => c.id === id));
export const characterFrom = (code: unknown): string => (Number.isInteger(code) ? CHARACTERS[code as number]?.id : undefined) ?? CHARACTERS[0].id;

/** Passers-by: a fixed crowd of different people, now and then a silly one. */
export function crowd(count: number): Figure[] {
  let seed = 41;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const pick = <T>(a: T[]) => a[Math.floor(rnd() * a.length)];
  const skins = [0xffd2b0, 0xf5b48c, 0xe0a274, 0xb87848, 0x8a5636, 0x5a3422];
  const hairs: Hair[] = ['short', 'bob', 'pony', 'puffs', 'afro', 'spiky', 'bun', 'curly', 'bald', 'hijab', 'long', 'cap', 'mohawk', 'short', 'long'];
  const hairColors = [0x1f1512, 0x4a2c1a, 0x8a5226, 0xffc04a, 0xd96a2a, 0xe6e2f0, 0x1f1512, 0xff6fae, 0x3aa0ff];
  const bright = [0xff4f6d, 0xffc92e, 0x1fb5a6, 0x3a86ff, 0xa463f2, 0xff7a1f, 0x3ecf6a, 0xff8ac4, 0xffffff];
  const pants = [0x2f5fd0, 0x3a3f63, 0x55606e, 0x8a4fd8, 0x2a7a5a, 0x7a4a2e];
  const extras: Extra[] = ['backpack', 'glasses', 'scarf', 'stripes', 'heart', 'star', 'skirt'];
  return Array.from({ length: count }, (_, i) => {
    const silly = CHARACTERS.filter((c) => c.suit);
    if (i % 12 === 7) return silly[Math.floor(i / 12) % silly.length];
    const hair = hairs[i % hairs.length], kid = i % 3 === 0;
    const own = [pick(extras), pick(extras)];
    if (!kid && (hair === 'bald' || hair === 'short') && rnd() < 0.6) own.push(rnd() < 0.5 ? 'beard' : 'moustache');
    return { skin: skins[(i * 5 + Math.floor(rnd() * 2)) % skins.length], hair, hairColor: hair === 'hijab' || hair === 'cap' ? pick(bright) : pick(hairColors), shirt: bright[(i * 2) % bright.length], pants: pick(pants), shoes: pick(bright), accent: pick(bright), extras: [...new Set(own)], size: kid ? 0.7 + rnd() * 0.12 : 0.94 + rnd() * 0.16 };
  });
}
