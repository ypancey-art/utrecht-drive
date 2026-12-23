// What the shops sell. Cosmetic only, for coins. The order is the number sent to other players
// and the id is saved: only ever add at the end.
export type Slot = 'hat' | 'outfit' | 'shoes';
export const SLOTS: Slot[] = ['hat', 'outfit', 'shoes'];
export interface Garment { id: string; slot: Slot; price: number; color: number; nl: string; en: string; extra?: 'squeak' | 'trail' }

const g = (slot: Slot, id: string, price: number, color: number, nl: string, en: string, extra?: 'squeak' | 'trail'): Garment => ({ id, slot, price, color, nl, en, extra });

export const CLOTHES: Garment[] = [
  g('hat', 'cap', 20, 0x2f7fd8, 'Petje', 'Cap'),
  g('hat', 'party', 30, 0xff5d8f, 'Feesthoedje', 'Party hat'),
  g('hat', 'beanie', 40, 0x43a75b, 'Muts met bol', 'Bobble hat'),
  g('hat', 'top', 90, 0x1d1f22, 'Hoge hoed', 'Top hat'),
  g('hat', 'cheese', 120, 0xf5c518, 'Kaaspunt', 'Cheese wedge'),
  g('hat', 'duck', 150, 0xffd21f, 'Badeendje', 'Rubber duck'),
  g('hat', 'crown', 250, 0xffc400, 'Kroon', 'Crown'),
  g('hat', 'propeller', 180, 0xe5483c, 'Propellerpet', 'Propeller cap'),
  g('outfit', 'orange', 40, 0xff7a1a, 'Oranje shirt', 'Orange shirt'),
  g('outfit', 'pink', 40, 0xff5d8f, 'Roze trui', 'Pink jumper'),
  g('outfit', 'green', 60, 0x43a75b, 'Kikkerpak', 'Frog suit'),
  g('outfit', 'rain', 80, 0xf5c518, 'Regenjas', 'Raincoat'),
  g('outfit', 'purple', 100, 0x8e5bd1, 'Tovertrui', 'Wizard jumper'),
  g('outfit', 'gold', 300, 0xffc400, 'Gouden pak', 'Golden suit'),
  g('shoes', 'clogs', 30, 0xf2c14e, 'Klompen', 'Clogs'),
  g('shoes', 'clown', 60, 0xe5483c, 'Clownsschoenen', 'Clown shoes'),
  g('shoes', 'squeaky', 100, 0x4fc1c9, 'Piepschoenen', 'Squeaky shoes', 'squeak'),
  g('shoes', 'rainbow', 200, 0xff5d8f, 'Regenboogschoenen', 'Rainbow shoes', 'trail'),
  g('shoes', 'banana', 150, 0xffe135, 'Bananenschoenen', 'Banana shoes', 'squeak'),
];

export type Wear = Record<Slot, string | null>;
export const garment = (id: string | null) => CLOTHES.find((c) => c.id === id) ?? null;
/** What you wear as three small numbers (-1 = nothing), for other players. */
export const wearCode = (w: Wear) => SLOTS.map((s) => CLOTHES.findIndex((c) => c.id === w[s]));
export const wearFrom = (code: unknown): Wear => {
  const at = (i: number, slot: Slot) => {
    const c = Array.isArray(code) && Number.isInteger(code[i]) ? CLOTHES[code[i] as number] : undefined;
    return c?.slot === slot ? c.id : null;
  };
  return { hat: at(0, 'hat'), outfit: at(1, 'outfit'), shoes: at(2, 'shoes') };
};
