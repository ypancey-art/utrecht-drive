// Where small groups always hang around: cake stalls, shops, the station and the playgrounds.
import type { Pt } from './mapData';
import type { People } from './people';
import type { Item } from './playgrounds';

export interface Places {
  stalls: Pt[];
  station?: Pt;
  shops: (Pt | null)[];
  play: Item[];
  /** Room to stand here, and not on a street. */
  standable: (x: number, z: number) => boolean;
  node: (x: number, z: number) => Pt | null;
  /** Weak or small devices: smaller groups. */
  few: boolean;
}

export function gatherPeople(people: People, p: Places) {
  const { standable, few } = p;
  p.stalls.forEach(([x, z], i) => people.gather(x, z, few ? 5 : 6 + (i % 3), 'cake', standable));
  const taken: Pt[] = [...p.stalls];
  const group = (at: Pt | null | undefined, n: number, mood: 'chat' | 'play', apart = 14, from?: number) => {
    if (!at || taken.some((o) => Math.hypot(o[0] - at[0], o[1] - at[1]) < apart)) return;
    taken.push(at);
    people.gather(at[0], at[1], n, mood, standable, from);
  };
  if (p.station) for (const [dx, dz] of [[18, 0], [-18, 0]]) group(p.node(p.station[0] + dx, p.station[1] + dz), few ? 2 : 3, 'chat');
  for (const s of p.shops) group(s, few ? 2 : 3, 'chat', 14, 2.5); // beside the door, not in front of it
  // Around the equipment; on a big playground a few groups.
  for (const i of p.play) group([i.x, i.z], few ? 3 : 4, 'play', 30);
}
