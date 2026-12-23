// Games for the players in a room: tag, hide and seek, and a pie fight. Every browser runs its own
// copy from the same short messages, with its own clock, so a lost message or a player who
// disappears can never leave anyone stuck. Nothing from another player is trusted.

export type Game = 'tag' | 'hide' | 'pie';
export const GAMES: Game[] = ['tag', 'hide', 'pie'];

export type Msg =
  | { k: 'invite'; game: Game; gid: number; at: [number, number] }
  | { k: 'yes'; gid: number }
  | { k: 'go'; gid: number; players: string[] }
  | { k: 'it'; gid: number; it: string }
  | { k: 'found'; gid: number; who: string }
  | { k: 'hit'; gid: number; who: string }
  | { k: 'throw'; gid: number; v: number[] };

export const ASK = 10, COUNT = 20, LENGTH: Record<Game, number> = { tag: 75, hide: 90, pie: 75 };
export const AREA = 60; // m around where it started
const ID = /^[a-z2-9]{10}$/;
const id = (v: unknown): v is string => typeof v === 'string' && ID.test(v);
const num = (v: unknown, max: number) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < max;

/** A message from another player, rebuilt field by field, or null. */
export function parseMsg(data: unknown): Msg | null {
  const m = data as Record<string, unknown>;
  if (!m || typeof m !== 'object' || !Number.isInteger(m.gid) || (m.gid as number) < 0 || (m.gid as number) > 1e9) return null;
  const gid = m.gid as number;
  switch (m.k) {
    case 'invite': {
      const at = m.at as unknown[];
      return GAMES.includes(m.game as Game) && Array.isArray(at) && num(at[0], 1500) && num(at[1], 1500) ? { k: 'invite', gid, game: m.game as Game, at: [at[0] as number, at[1] as number] } : null;
    }
    case 'yes':
      return { k: 'yes', gid };
    case 'go':
      return Array.isArray(m.players) && m.players.length >= 2 && m.players.length <= 8 && m.players.every(id) ? { k: 'go', gid, players: [...new Set(m.players as string[])] } : null;
    case 'it':
      return id(m.it) ? { k: 'it', gid, it: m.it } : null;
    case 'found':
    case 'hit':
      return id(m.who) ? { k: m.k, gid, who: m.who } : null;
    case 'throw': {
      const v = m.v as unknown[];
      return Array.isArray(v) && v.length === 6 && v.every((n, i) => num(n, i < 3 ? 1500 : 40)) ? { k: 'throw', gid, v: v as number[] } : null;
    }
    default:
      return null;
  }
}

export interface Round {
  game: Game;
  gid: number;
  host: string;
  at: [number, number];
  players: string[];
  /** Tag: who is "it". Hide and seek: the seeker. */
  it: string;
  /** Seconds since it began. */
  time: number;
  found: Set<string>;
  score: Map<string, number>;
  safe: number; // tag: just passed on, no tagging back yet
}

export type Outcome = 'seeker' | 'hiders' | 'time' | 'left';

export class Party {
  round: Round | null = null;
  /** An invitation waiting for your yes or no. */
  invite: { game: Game; gid: number; host: string; at: [number, number]; left: number } | null = null;
  private asking: { game: Game; gid: number; at: [number, number]; yes: Set<string>; left: number } | null = null;
  onStart: (r: Round) => void = () => {};
  onEnd: (r: Round, why: Outcome) => void = () => {};
  onThrow: (from: string, v: number[]) => void = () => {};
  onHit: (from: string, who: string) => void = () => {};

  constructor(public me: string, private send: (m: Msg) => void) {}

  get busy() {
    return !!this.round || !!this.asking;
  }

  /** Ask the others. */
  propose(game: Game, at: [number, number], gid = Math.floor(Math.random() * 1e9)) {
    if (this.busy) return false;
    this.invite = null;
    this.asking = { game, gid, at, yes: new Set(), left: ASK };
    this.send({ k: 'invite', game, gid, at });
    return true;
  }

  answer(yes: boolean) {
    const i = this.invite;
    this.invite = null;
    if (i && yes) {
      this.send({ k: 'yes', gid: i.gid });
      this.joined = { ...i, left: ASK + 3 };
    }
  }
  private joined: { game: Game; gid: number; host: string; at: [number, number]; left: number } | null = null;

  private begin(game: Game, gid: number, host: string, at: [number, number], players: string[]) {
    this.asking = this.invite = this.joined = null;
    // Everyone works out the same "it" from the game's number.
    const it = players[gid % players.length];
    this.round = { game, gid, host, at, players: [...players], it, time: 0, found: new Set(), score: new Map(), safe: 2 };
    this.onStart(this.round);
  }

  handle(from: string, m: Msg) {
    if (m.k === 'invite') {
      // One question at a time: nobody can keep putting up new ones over it.
      if (!this.busy && (!this.invite || this.invite.host === from)) this.invite = { game: m.game, gid: m.gid, host: from, at: m.at, left: ASK };
      return;
    }
    if (m.k === 'yes') {
      if (this.asking?.gid === m.gid && this.asking.yes.size < 7) this.asking.yes.add(from);
      return;
    }
    if (m.k === 'go') {
      const j = this.joined;
      if (j && j.gid === m.gid && j.host === from && m.players.includes(this.me) && m.players.includes(from)) this.begin(j.game, j.gid, from, j.at, m.players);
      return;
    }
    const r = this.round;
    if (!r || r.gid !== m.gid || !r.players.includes(from)) return;
    if (m.k === 'it' && r.game === 'tag' && from === r.it && r.players.includes(m.it)) (r.it = m.it), (r.safe = 2);
    else if (m.k === 'found' && r.game === 'hide' && from === r.it && r.players.includes(m.who) && m.who !== r.it && r.time > COUNT - 3) this.find(m.who); // (clocks differ a little)
    else if (m.k === 'hit' && r.game === 'pie' && r.players.includes(m.who) && m.who !== from) this.score(from, m.who);
    else if (m.k === 'throw' && r.game === 'pie') this.onThrow(from, m.v);
  }

  private score(from: string, who: string) {
    this.round!.score.set(from, (this.round!.score.get(from) ?? 0) + 1);
    this.onHit(from, who);
  }

  private find(who: string) {
    const r = this.round!;
    r.found.add(who);
    if (r.players.every((p) => p === r.it || r.found.has(p))) this.end('seeker');
  }

  /** I hit someone with a pie. */
  hit(who: string) {
    const r = this.round;
    if (!r || r.game !== 'pie' || !r.players.includes(who)) return;
    this.send({ k: 'hit', gid: r.gid, who });
    this.score(this.me, who);
  }

  throw(v: number[]) {
    if (this.round?.game === 'pie') this.send({ k: 'throw', gid: this.round.gid, v: v.map((n) => Math.round(n * 100) / 100) });
  }

  private end(why: Outcome) {
    const r = this.round!;
    this.round = null;
    this.onEnd(r, why);
  }

  /** You stop playing (the others carry on without you once their clock or your absence tells them). */
  quit() {
    this.asking = this.invite = this.joined = null;
    if (this.round) this.end('left');
  }

  /** A player left the room, or their connection is gone. */
  gone(who: string) {
    if (this.invite?.host === who) this.invite = null;
    if (this.joined?.host === who) this.joined = null;
    this.asking?.yes.delete(who);
    const r = this.round;
    if (!r || !r.players.includes(who)) return;
    r.players.splice(r.players.indexOf(who), 1);
    if (r.players.length < 2 || (r.game === 'hide' && r.it === who)) return this.end('left');
    if (r.it === who) (r.it = [...r.players].sort()[0]), (r.safe = 2);
    if (r.game === 'hide' && r.players.every((p) => p === r.it || r.found.has(p))) this.end('seeker');
  }

  /** where(id): a player's position, or null when not known. seen: nothing in the way between. */
  update(dt: number, where: (id: string) => { x: number; z: number } | null, seen: (a: { x: number; z: number }, b: { x: number; z: number }) => boolean) {
    if (this.invite && (this.invite.left -= dt) <= 0) this.invite = null;
    if (this.joined && (this.joined.left -= dt) <= 0) this.joined = null;
    const a = this.asking;
    if (a && (a.left -= dt) <= 0) {
      if (!a.yes.size) {
        this.asking = null;
        return;
      }
      const players = [this.me, ...a.yes];
      this.send({ k: 'go', gid: a.gid, players });
      this.begin(a.game, a.gid, this.me, a.at, players);
    }
    const r = this.round;
    if (!r) return;
    r.time += dt;
    r.safe -= dt;
    if (r.time >= LENGTH[r.game]) return this.end(r.game === 'hide' ? 'hiders' : 'time');
    const mine = where(this.me);
    if (!mine || r.it !== this.me) return;
    for (const p of r.players) {
      const at = p === this.me ? null : where(p);
      if (!at) continue;
      const far = Math.hypot(at.x - mine.x, at.z - mine.z);
      if (r.game === 'tag' && r.safe <= 0 && far < 1.4) {
        this.send({ k: 'it', gid: r.gid, it: p });
        (r.it = p), (r.safe = 2);
        return;
      }
      if (r.game === 'hide' && r.time > COUNT && !r.found.has(p) && far < 8 && seen(mine, at)) {
        this.send({ k: 'found', gid: r.gid, who: p });
        this.find(p);
        if (!this.round) return;
      }
    }
  }
}
