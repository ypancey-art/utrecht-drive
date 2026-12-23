// The one thing to play in each home: rules only, no pictures (those are in ui/homePlay.ts).
// None of them can be lost: a miss is just funny and you go on. `bot` says what a child who
// understands it would press now; the tests play every game to the end with it.
import type { GameId } from './homes';
import { choices, formatAnswer, makeProblem, type Problem } from './mathProblems';
import type { Grade } from './progress';

const some = <T>(a: T[]) => a[Math.floor(Math.random() * a.length)];
const shuffled = <T>(a: T[]) => a.map((v) => [Math.random(), v] as const).sort((p, q) => p[0] - q[0]).map((p) => p[1]);

export abstract class Game {
  score = 0;
  /** Big buttons; none = you play it by walking about. */
  icons: string[] = [];
  /** The button that glows. */
  lit = -1;
  /** 0..1: a bar with a green part. */
  gauge: number | null = null;
  green: [number, number] = [0, 1];
  /** Words to go with the buttons (a sum). */
  text = '';
  /** The places in the room that do something now. */
  want: number[] = [];
  /** Played with left and right. */
  steers = false;
  /** Tells the pictures what happens. */
  on: (what: string, n: number) => void = () => {};
  constructor(readonly goal: number) {}
  get done() {
    return this.score >= this.goal;
  }
  protected point(what: string, n = 0) {
    this.score = Math.min(this.goal, this.score + 1);
    this.on(what, n);
  }
  press(_i: number) {}
  touch(_place: number) {}
  update(_dt: number) {}
  bot(): number | null {
    return null;
  }
}

/** Flip each pancake while the bar is in the green. */
export class Pancakes extends Game {
  fly = 0;
  private good = false;
  constructor() {
    super(5);
    this.icons = ['🥞'];
    this.gauge = 0;
    this.green = [0.52, 0.88];
  }
  press() {
    if (this.fly > 0 || this.done) return;
    this.good = this.gauge! >= this.green[0] && this.gauge! <= this.green[1];
    this.fly = 0.9;
    this.lit = -1;
    this.on(this.good ? 'flip' : 'oops', this.score);
  }
  update(dt: number) {
    if (this.done) return;
    if (this.fly > 0) {
      if ((this.fly -= dt) > 0) return;
      this.gauge = 0;
      if (this.good) this.point('stack', this.score);
      return;
    }
    this.gauge = (this.gauge! + dt * 0.5) % 1;
    this.lit = this.gauge >= this.green[0] && this.gauge <= this.green[1] ? 0 : -1;
  }
  bot() {
    return this.lit;
  }
}

/** Play the tune by following the glowing key, or just play. Vader Jacob; a beat for the drums. */
export class Band extends Game {
  private tune: number[];
  constructor(readonly instrument: number) {
    const tune = instrument === 1 ? [0, 0, 1, 0, 0, 1, 2, 2, 1, 3] : [0, 1, 2, 0, 0, 1, 2, 0, 2, 3, 4, 2, 3, 4];
    super(tune.length);
    this.tune = tune;
    this.icons = instrument === 1 ? ['🥁', '🪘', '🛢️', '💥'] : ['🔴', '🟠', '🟡', '🟢', '🔵', '🟣', '🟤', '⚪'];
    this.lit = tune[0];
  }
  press(i: number) {
    if (i === this.lit) this.point('note', i);
    else this.on('note', i);
    this.lit = this.done ? -1 : this.tune[this.score];
  }
  bot() {
    return this.lit;
  }
}

/** Every button does something else, and something silly. */
export const SURPRISES = ['ducks', 'bounce', 'colours', 'tiny', 'spin', 'giant', 'confetti', 'float'] as const;
export class Machine extends Game {
  private next = shuffled([...SURPRISES.keys()]);
  private wait = 0;
  constructor() {
    super(6);
    this.icons = ['🔴', '🟡', '🟢', '🔵'];
  }
  press() {
    if (this.wait > 0) return;
    this.wait = 0.9;
    const n = this.next.shift()!;
    this.next.push(n);
    this.point('surprise', n);
  }
  update(dt: number) {
    this.wait -= dt;
  }
  bot() {
    return this.wait > 0 ? null : 0;
  }
}

/** The little game on the television: catch what falls. x and y run from 0 to 1. */
export class Arcade extends Game {
  steers = true;
  x = 0.5;
  dir = 0;
  falling: { x: number; y: number; kind: number }[] = [];
  private wait = 0;
  constructor() {
    super(10);
    this.icons = ['⬅️', '➡️'];
  }
  press(i: number) {
    this.x = Math.max(0.06, Math.min(0.94, this.x + (i ? 0.07 : -0.07)));
  }
  update(dt: number) {
    if (this.done) return;
    this.x = Math.max(0.06, Math.min(0.94, this.x + this.dir * dt * 0.95));
    if ((this.wait -= dt) <= 0) (this.wait = 1.15), this.falling.push({ x: 0.1 + Math.random() * 0.8, y: -0.05, kind: Math.floor(Math.random() * 4) });
    for (const f of [...this.falling]) {
      f.y += dt * 0.42;
      const caught = f.y > 0.82 && f.y < 0.97 && Math.abs(f.x - this.x) < 0.13;
      if (caught || f.y > 1.05) this.falling.splice(this.falling.indexOf(f), 1);
      if (caught) this.point('catch', f.kind);
    }
  }
  bot() {
    const f = this.falling[0];
    return !f || Math.abs(f.x - this.x) < 0.05 ? null : f.x > this.x ? 1 : 0;
  }
}

/** Watch the dance, then do it yourself. */
export class Dance extends Game {
  showing = true;
  private moves: number[] = [];
  private at = 0;
  private wait = 1;
  constructor() {
    super(3);
    this.icons = ['🙌', '💃', '👋', '🦆'];
    this.make();
  }
  private make() {
    this.moves = [];
    while (this.moves.length < this.score + 2) {
      const m = Math.floor(Math.random() * 4);
      if (m !== this.moves.at(-1)) this.moves.push(m);
    }
    this.again(1.2);
  }
  private again(wait: number) {
    (this.showing = true), (this.at = 0), (this.wait = wait), (this.lit = -1);
  }
  press(i: number) {
    if (this.showing || this.done) return;
    this.on('move', i);
    if (i !== this.moves[this.at]) {
      this.on('oops', i);
      return this.again(1.3);
    }
    if (++this.at < this.moves.length) return;
    this.point('round', this.score);
    if (!this.done) this.make();
  }
  update(dt: number) {
    if (!this.showing || this.done || (this.wait -= dt) > 0) return;
    if (this.lit >= 0) return void ((this.lit = -1), (this.wait = 0.2));
    if (this.at === this.moves.length) return void ((this.showing = false), (this.at = 0), this.on('you', 0));
    this.lit = this.moves[this.at++];
    this.wait = 0.75;
    this.on('show', this.lit);
  }
  bot() {
    return this.showing ? null : this.moves[this.at];
  }
}

/** Colours, a stamp, and a button to hang it on the wall. */
export const PAINTS = ['#ff4f6d', '#ffb300', '#22b573', '#2f8fff', '#9a5ae0'];
export class Paint extends Game {
  colour = 0;
  marks = 0;
  constructor() {
    super(1);
    this.icons = ['🔴', '🟠', '🟢', '🔵', '🟣', '⭐', '✅'];
  }
  /** Something was painted. */
  mark() {
    if (++this.marks > 25) this.lit = 6;
  }
  press(i: number) {
    if (i < 5) this.colour = i;
    else if (i === 5) this.mark(), this.on('stamp', this.marks);
    else if (this.marks) this.point('hang');
  }
  bot() {
    return this.marks < 4 ? 5 : 6;
  }
}

/** Three cups change places; keep your eye on the ball. A wrong cup is no problem: look again. */
export class Cups extends Game {
  /** Which cup stands at each place. */
  order = [0, 1, 2];
  ball = 1;
  stage: 'show' | 'mix' | 'pick' | 'found' = 'show';
  /** The two places changing over, and how far they are (0..1). */
  swap: [number, number] | null = null;
  k = 0;
  open = new Set<number>();
  private left = 0;
  private wait = 1.6;
  constructor() {
    super(3);
    this.icons = ['1️⃣', '2️⃣', '3️⃣'];
    this.open.add(this.ball);
  }
  press(i: number) {
    if (this.stage !== 'pick' || this.done) return;
    const cup = this.order[i];
    this.open.add(cup);
    if (cup !== this.ball) return this.on('empty', i);
    this.stage = 'found';
    this.wait = 1.4;
    this.point('found', i);
  }
  update(dt: number) {
    if (this.stage === 'pick' || this.done) return;
    if (this.stage === 'mix') {
      this.k += dt * (1.5 + this.score * 0.45);
      if (this.k < 1) return;
      const [a, b] = this.swap!;
      [this.order[a], this.order[b]] = [this.order[b], this.order[a]];
      this.k = 0;
      this.swap = --this.left > 0 ? this.pair() : null;
      if (!this.swap) (this.stage = 'pick'), this.on('pick', 0);
      return;
    }
    if ((this.wait -= dt) > 0) return;
    if (this.stage === 'found') {
      (this.stage = 'show'), (this.wait = 1), this.open.clear(), this.open.add(this.ball);
      return;
    }
    this.open.clear();
    this.stage = 'mix';
    this.left = 3 + this.score * 2;
    this.swap = this.pair();
  }
  private pair(): [number, number] {
    return some([[0, 1], [1, 2], [0, 2]]);
  }
  bot() {
    return this.stage === 'pick' ? this.order.indexOf(this.ball) : null;
  }
}

/** Everywhere something to find or do, in any order: cats, plants, bells. */
export class Places extends Game {
  /** One of them is special (the plant that never stops growing). */
  readonly special: number;
  constructor(n: number, private what: string) {
    super(n);
    this.want = Array.from({ length: n }, (_, i) => i);
    this.special = Math.floor(Math.random() * n);
  }
  touch(i: number) {
    if (!this.want.includes(i)) return this.on('again', i);
    this.want.splice(this.want.indexOf(i), 1);
    this.point(this.what, i);
  }
}

/** Lamps on, one by one; the ghost hides at one that is still dark. */
export class Ghost extends Places {
  at = Math.floor(Math.random() * 5);
  constructor() {
    super(5, 'light');
  }
  touch(i: number) {
    super.touch(i);
    if (this.at !== i || this.done) return;
    this.at = some(this.want);
    this.on('flee', this.at);
  }
}

/** Follow the pictures to the chest; the lock asks a sum of your own grade. */
export class Treasure extends Game {
  private route = [...shuffled([0, 1, 2, 3]), 4];
  private sum: Problem | null = null;
  private answers: number[] = [];
  constructor(private grade: Grade, private lang: 'nl' | 'en') {
    super(5);
    this.want = [this.route[0]];
  }
  /** What the picture shows now. */
  get clue() {
    return this.route[Math.min(this.score, 4)];
  }
  touch(i: number) {
    if (this.done) return;
    if (i !== this.clue) return this.on('cold', i);
    if (i === 4) return this.ask();
    this.point('clue', i);
    this.want = [this.clue];
  }
  private ask() {
    this.sum = makeProblem(this.grade, this.lang, this.sum?.type);
    this.answers = choices(this.sum);
    this.text = `🔒 ${this.sum.q}`;
    this.icons = this.answers.map((a) => formatAnswer(a, this.sum!, this.lang));
    this.on('lock', 0);
  }
  press(i: number) {
    if (!this.sum || this.done) return;
    if (this.answers[i] !== this.sum.answer) return this.on('wrong', i), this.ask();
    this.icons = [];
    this.text = '';
    this.want = [];
    this.point('open', 4);
  }
  bot() {
    return this.sum ? this.answers.indexOf(this.sum.answer) : null;
  }
}

/** One of the fish opens its mouth: feed that one. Wait long enough and its button glows. */
export class Fish extends Game {
  hungry = 2;
  private wait = 0;
  constructor() {
    super(8);
    this.icons = ['🔴', '🟠', '🟢', '🔵', '🟣'];
  }
  press(i: number) {
    if (this.done) return;
    if (i !== this.hungry) return this.on('burp', i);
    this.point('eat', i);
    this.hungry = this.done ? -1 : (i + 1 + Math.floor(Math.random() * 4)) % 5;
    this.wait = 0;
    this.lit = -1;
  }
  update(dt: number) {
    if (!this.done && (this.wait += dt) > 2.5) this.lit = this.hungry;
  }
  bot() {
    return this.hungry;
  }
}

/** A mouse that runs from you, gets tired, and always lets itself be caught in the end. */
export class Mouse extends Game {
  x = 2;
  z = -1;
  heading = 0;
  running = false;
  private clock = 0;
  private turn = 0;
  constructor(private step: (x: number, z: number, dx: number, dz: number) => [number, number]) {
    super(3);
  }
  chase(dt: number, hx: number, hz: number) {
    if (this.done) return;
    this.clock += dt;
    const dx = this.x - hx, dz = this.z - hz, far = Math.hypot(dx, dz);
    if (far < 0.75) {
      this.point('caught', this.score);
      this.clock = 0;
      // Slips through your fingers, to the other side of the room.
      const [x, z] = this.step(this.x, this.z, 0, 0);
      (this.x = x), (this.z = z), (this.turn = 1.1);
      this.heading = Math.atan2(-hz || 0.3, -hx || 0.5);
      return;
    }
    this.turn -= dt;
    // Runs a bit, rests a bit; slower and slower.
    this.running = this.turn > 0 || (far < 3 && this.clock % 2.4 < 1.3);
    if (!this.running) return;
    const speed = this.turn > 0 ? 4.5 : Math.max(0.6, 2.5 - this.clock * 0.09);
    if (this.turn <= 0) this.heading = Math.atan2(dz, dx) + Math.sin(this.clock * 3) * 0.6;
    const [x, z] = this.step(this.x, this.z, Math.cos(this.heading) * speed * dt, Math.sin(this.heading) * speed * dt);
    if (Math.hypot(x - this.x, z - this.z) < speed * dt * 0.4) this.heading += 1.9;
    (this.x = x), (this.z = z);
  }
}

/** Blow until all the candles are out, then tear the paper off the present. */
export class Candles extends Game {
  private wait = 0;
  constructor() {
    super(9);
    this.icons = ['🌬️'];
    this.gauge = 0;
    this.lit = 0;
  }
  press() {
    if (this.wait > 0 || this.done) return;
    this.wait = 0.1;
    if (this.score >= 6) return this.point(this.score === 8 ? 'gift' : 'tear', this.score - 6);
    this.on('blow', this.score);
    this.gauge! += 0.3;
    if (this.gauge! < 1) return;
    this.gauge = 0;
    this.point('out', this.score);
    if (this.score === 6) (this.icons = ['🎁']), (this.gauge = null);
  }
  update(dt: number) {
    this.wait -= dt;
    if (this.gauge) this.gauge = Math.max(0, this.gauge - dt * 0.35);
  }
  bot() {
    return this.wait > 0 ? null : 0;
  }
}

/** Layers swing above the cake: let go at the right moment. Too far off: splat, next one. */
export class Cake extends Game {
  layers: number[] = [];
  x = 0;
  private clock = 0;
  private wait = 0;
  constructor() {
    super(6);
    this.icons = ['🎂'];
  }
  private get top() {
    return this.layers.at(-1) ?? 0;
  }
  press() {
    if (this.wait > 0 || this.done) return;
    this.wait = 0.55;
    this.lit = -1;
    if (Math.abs(this.x - this.top) > 0.62) return this.on('flop', 0);
    this.layers.push(Math.max(-0.7, Math.min(0.7, this.x)));
    this.point('drop', this.layers.length - 1);
  }
  update(dt: number) {
    if ((this.wait -= dt) > 0) return;
    this.clock += dt;
    this.x = Math.sin(this.clock * (1.7 + this.score * 0.12)) * 1.25;
    this.lit = Math.abs(this.x - this.top) < 0.3 ? 0 : -1;
  }
  bot() {
    return this.wait <= 0 && Math.abs(this.x - this.top) < 0.15 ? 0 : null;
  }
}

export function makeGame(id: GameId, o: { place?: number; grade?: Grade | null; lang?: 'nl' | 'en'; step?: ConstructorParameters<typeof Mouse>[0] } = {}): Game {
  switch (id) {
    case 'pancakes': return new Pancakes();
    case 'band': return new Band(o.place ?? 0);
    case 'machine': return new Machine();
    case 'arcade': return new Arcade();
    case 'cats': return new Places(7, 'cat');
    case 'dance': return new Dance();
    case 'paint': return new Paint();
    case 'cups': return new Cups();
    case 'treasure': return new Treasure(o.grade ?? 'g3', o.lang ?? 'nl');
    case 'ghost': return new Ghost();
    case 'plants': return new Places(5, 'grow');
    case 'fish': return new Fish();
    case 'bells': return new Places(5, 'bell');
    case 'mouse': return new Mouse(o.step ?? ((x, z, dx, dz) => [x + dx, z + dz]));
    case 'candles': return new Candles();
    case 'cake': return new Cake();
  }
}
/** Played by walking about: these begin as soon as you come in. */
export const WALKING: GameId[] = ['cats', 'treasure', 'ghost', 'plants', 'bells', 'mouse'];
