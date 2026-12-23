// Every key of the game in one table: the game itself, the key overview and the little letters in
// the menu all use this. Driving keys go by their place on the keyboard (so WASD is ZQSD in France);
// the others go by the letter that is printed on them.

/** What you are doing: the same key may do something else in another situation. */
export type Situation = 'car' | 'bike' | 'foot' | 'inside' | 'fly';
export type KeyId =
  | 'gas' | 'brake' | 'left' | 'right' | 'handbrake' | 'bell' | 'jump' | 'sprint' | 'reset' | 'getOut' | 'use' | 'horn' | 'camera' | 'lookBack'
  | 'map' | 'garage' | 'album' | 'jobs' | 'myCar' | 'throw' | 'talk' | 'pause' | 'music' | 'sfx' | 'help'
  | 'flyAhead' | 'flyLow' | 'flySpace' | 'flyDown' | 'pie';

export interface KeyInfo {
  id: KeyId;
  /** Places on the keyboard (KeyboardEvent.code). */
  codes: string[];
  /** Goes by place, not by letter. */
  place?: boolean;
  /** An extra character that also works, wherever it is on the keyboard. */
  char?: string;
  when: Situation[];
  icon: string;
  nl: string;
  en: string;
}
const LAND: Situation[] = ['car', 'bike', 'foot', 'inside'], ALL: Situation[] = [...LAND, 'fly'], OUT: Situation[] = ['car', 'bike', 'foot', 'fly'];
export const KEYS: KeyInfo[] = [
  { id: 'gas', codes: ['ArrowUp', 'KeyW'], place: true, when: LAND, icon: '⬆️', nl: 'Vooruit', en: 'Forward' },
  { id: 'brake', codes: ['ArrowDown', 'KeyS'], place: true, when: LAND, icon: '⬇️', nl: 'Remmen, achteruit', en: 'Brake, backwards' },
  { id: 'left', codes: ['ArrowLeft', 'KeyA'], place: true, when: ALL, icon: '⬅️', nl: 'Naar links', en: 'Left' },
  { id: 'right', codes: ['ArrowRight', 'KeyD'], place: true, when: ALL, icon: '➡️', nl: 'Naar rechts', en: 'Right' },
  { id: 'handbrake', codes: ['Space'], place: true, when: ['car'], icon: '🌀', nl: 'Handrem; in de lucht: salto', en: 'Handbrake; in the air: flips' },
  { id: 'bell', codes: ['Space'], place: true, when: ['bike'], icon: '🔔', nl: 'Fietsbel', en: 'Bicycle bell' },
  { id: 'jump', codes: ['Space'], place: true, when: ['foot'], icon: '🦘', nl: 'Springen', en: 'Jump' },
  { id: 'sprint', codes: ['ShiftLeft', 'ShiftRight'], place: true, when: ['bike', 'foot'], icon: '💨', nl: 'Rennen, sprinten', en: 'Run, sprint' },
  { id: 'getOut', codes: ['KeyE'], when: ['car', 'bike'], icon: '🚶', nl: 'Uitstappen, afstappen', en: 'Get out, get off' },
  { id: 'use', codes: ['KeyE'], when: ['foot', 'inside', 'fly'], icon: '👆', nl: 'De knop onderin: instappen, naar binnen…', en: 'The button below: get in, go inside…' },
  { id: 'flyAhead', codes: ['ArrowUp', 'KeyW'], place: true, when: ['fly'], icon: '🛫', nl: 'Vliegtuig: gas en omhoog. Helikopter: vooruit', en: 'Plane: go and climb. Helicopter: forward' },
  { id: 'flyLow', codes: ['ArrowDown', 'KeyS'], place: true, when: ['fly'], icon: '🛬', nl: 'Vliegtuig: omlaag en landen. Helikopter: achteruit', en: 'Plane: down and land. Helicopter: backwards' },
  { id: 'flySpace', codes: ['Space'], place: true, when: ['fly'], icon: '🌀', nl: 'Helikopter: omhoog. Vliegtuig: een looping!', en: 'Helicopter: up. Plane: a loop!' },
  { id: 'flyDown', codes: ['ShiftLeft', 'ShiftRight', 'KeyX'], place: true, when: ['fly'], icon: '⏬', nl: 'Helikopter: omlaag', en: 'Helicopter: down' },
  { id: 'pie', codes: ['KeyF'], when: ['fly'], icon: '🥧', nl: 'Een taart laten vallen', en: 'Drop a pie' },
  { id: 'reset', codes: ['KeyR'], when: ALL, icon: '🔄', nl: 'Auto rechtzetten, terug in je auto', en: 'Turn the car upright, back into your car' },
  { id: 'horn', codes: ['KeyH'], when: OUT, icon: '📯', nl: 'Toeteren! Pas op, daar kom ik', en: 'Honk! Here I come' },
  { id: 'camera', codes: ['KeyC'], when: OUT, icon: '🎥', nl: 'Andere camera', en: 'Other camera' },
  { id: 'lookBack', codes: ['KeyV'], when: OUT, icon: '👀', nl: 'Achterom kijken (vasthouden)', en: 'Look behind (hold)' },
  { id: 'throw', codes: ['KeyF'], when: ['foot'], icon: '🥧', nl: 'Taart gooien, of zwaaien', en: 'Throw a pie, or wave' },
  { id: 'talk', codes: ['KeyT'], when: ['foot'], icon: '💬', nl: 'Praten of groeten', en: 'Talk or say hello' },
  { id: 'map', codes: ['KeyM', 'Tab'], when: OUT, icon: '🗺️', nl: 'Grote kaart', en: 'Big map' },
  { id: 'garage', codes: ['KeyG'], when: OUT, icon: '🏎️', nl: 'Garage', en: 'Garage' },
  { id: 'album', codes: ['KeyB'], when: ALL, icon: '🥚', nl: 'Dierenalbum', en: 'Animal album' },
  { id: 'jobs', codes: ['KeyJ'], when: OUT, icon: '🚕', nl: 'Klussen', en: 'Jobs' },
  { id: 'myCar', codes: ['KeyN'], when: OUT, icon: '🚗', nl: 'Mijn auto roepen', en: 'Call my car' },
  { id: 'pause', codes: ['Escape', 'KeyP'], when: ALL, icon: '⏸️', nl: 'Pauze en menu', en: 'Pause and menu' },
  { id: 'music', codes: ['KeyO'], when: ALL, icon: '🎵', nl: 'Muziek aan of uit', en: 'Music on or off' },
  { id: 'sfx', codes: ['KeyK'], when: ALL, icon: '🔊', nl: 'Geluid aan of uit', en: 'Sounds on or off' },
  { id: 'help', codes: ['F1'], char: '?', when: ALL, icon: '⌨️', nl: 'Alle toetsen', en: 'All the keys' },
];
const byId = new Map(KEYS.map((k) => [k.id, k]));

type Press = Pick<KeyboardEvent, 'code' | 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'repeat'> & { target?: unknown };
const PLACES = new Set(KEYS.filter((k) => k.place).flatMap((k) => k.codes));

/** The table's name for the key that was pressed: 'KeyM' for the key with an M on it. */
export function pressed(e: Press): string {
  if (PLACES.has(e.code)) return e.code;
  if (/^[a-z]$/i.test(e.key)) {
    const name = `Key${e.key.toUpperCase()}`;
    return PLACES.has(name) ? '' : name; // (an A that isn't where A steers)
  }
  // Another alphabet: by place. A comma or so where we expect a letter: nothing.
  return e.code.startsWith('Key') && !/^\p{L}$/u.test(e.key) ? '' : e.code;
}

/** Is this press the key for `id`? Never with Ctrl/Cmd/Alt, while typing, or when held down. */
export function isKey(e: Press, id: KeyId): boolean {
  if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return false;
  const el = e.target as { tagName?: string; isContentEditable?: boolean } | null | undefined;
  if (el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName ?? ''))) return false;
  const k = byId.get(id)!;
  return k.codes.includes(pressed(e)) || (!!k.char && e.key === k.char);
}

/** Which shortcut this is, here and now. Nothing while a screen is open: that has its own keys. */
export function shortcut(e: Press, now: Situation, screenOpen: boolean): KeyId | null {
  if (screenOpen) return null;
  return KEYS.find((k) => k.when.includes(now) && isKey(e, k.id))?.id ?? null;
}

const NAMES: Record<string, [string, string]> = {
  ArrowUp: ['↑', '↑'], ArrowDown: ['↓', '↓'], ArrowLeft: ['←', '←'], ArrowRight: ['→', '→'],
  Space: ['Spatie', 'Space'], ShiftLeft: ['Shift', 'Shift'], ShiftRight: ['Shift', 'Shift'], Escape: ['Esc', 'Esc'], Tab: ['Tab ⇥', 'Tab ⇥'], F1: ['F1', 'F1'],
};
/** What is printed on the keys for `id`; `layout`: what this keyboard has where, if the browser tells. */
export function keyNames(id: KeyId, lang: 'nl' | 'en', layout?: { get(code: string): string | undefined } | null): string[] {
  const k = byId.get(id)!;
  const names = k.codes.map((c) => NAMES[c]?.[lang === 'nl' ? 0 : 1] ?? ((k.place && layout?.get(c)) || c.slice(3)).toUpperCase());
  return [...new Set([...names, ...(k.char ? [k.char] : [])])];
}
