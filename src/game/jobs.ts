// City jobs: endless shifts to random real places. Pure rules; visuals and dialogs are in ui/activities.ts.
import { nearestRoad, type MapData, type Pt } from './mapData';
import { placePoint } from './missions';
import type { RoadGraph } from './roadGraph';

export type JobKind = 'taxi' | 'ambulance' | 'fire' | 'police';
export const JOB_KINDS: JobKind[] = ['taxi', 'ambulance', 'fire', 'police'];

/** The vehicle each job lends you (an ordinary car id and paint, so other players see it too). */
export const JOB_CARS: Record<JobKind, { id: string; paint: number }> = {
  taxi: { id: 'sedan', paint: 0xf5c400 },
  ambulance: { id: 'minivan', paint: 0xf5f5f0 },
  fire: { id: 'pickup', paint: 0xc8102e },
  police: { id: 'wagon', paint: 0xf4f4f2 },
};
export const JOB_ICONS: Record<JobKind, string> = { taxi: '🚕', ambulance: '🚑', fire: '🚒', police: '🚓' };

/** Where each job starts (streets, or the station). */
export const JOB_SPOTS: Record<JobKind, string> = {
  taxi: 'Moezeldreef', ambulance: 'Albert Schweitzerdreef', fire: 'Wolgadreef', police: 'Einsteindreef',
};
export const CLINICS = ['Albert Schweitzerdreef', 'Rhônedreef'];

export interface Place { name: string; p: Pt }

/** The nearest spot on a normal street (not under a bridge, not a parking lane). */
export function onStreet(map: MapData, p: Pt) {
  return nearestRoad(map, p[0], p[1], (r) => r.drivable && !r.tunnel && !r.bridge && r.kind !== 'service');
}

export function namedPlace(map: MapData, name: string): Place {
  const p = placePoint(map, name) ?? [0, 0];
  const r = onStreet(map, p);
  return { name: name === 'station' ? 'station Overvecht' : name, p: [r.x, r.z] };
}

/** Every named street you can drive to from the station. */
export function cityPlaces(map: MapData, graph: RoadGraph): Place[] {
  const home = namedPlace(map, 'station').p;
  const from = graph.nearest(home[0], home[1]);
  const names = [...new Set(map.roads.filter((r) => r.drivable && !r.tunnel && !r.bridge && r.name && r.kind !== 'service').map((r) => r.name))];
  return names
    .filter((n) => placePoint(map, n))
    .map((n) => namedPlace(map, n))
    .filter((pl) => graph.route(from, graph.nearest(pl.p[0], pl.p[1])).length > 1);
}

/** Metres along the streets (the dreven wind a lot, so straight distance says little). */
export function routeLength(graph: RoadGraph) {
  return (a: Pt, b: Pt) => {
    const path = graph.route(graph.nearest(a[0], a[1]), graph.nearest(b[0], b[1]));
    let len = 0;
    for (let i = 1; i < path.length; i++) len += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
    return len || Math.hypot(b[0] - a[0], b[1] - a[1]) * 1.5;
  };
}

export interface FireSite { name: string; road: Pt; fire: Pt; height: number }

/** A burning wall beside a random street: on the street side, 5 to 18 m from the road's centre. */
export function fireSite(map: MapData, graph: RoadGraph, rnd: () => number = Math.random): FireSite {
  let site: FireSite | null = null;
  for (let tries = 0; tries < 200 && !site; tries++) {
    const [x, z] = graph.pts[Math.floor(rnd() * graph.pts.length)];
    if (Math.abs(x) > 650 || Math.abs(z) > 650) continue;
    const road = onStreet(map, [x, z]);
    if (!road.road?.name || (road.x - x) ** 2 + (road.z - z) ** 2 > 4) continue;
    let best = 18, wall: Pt | null = null, height = 0;
    for (const b of map.buildings) {
      if (b.h < 3 || Math.abs(b.pts[0][0] - road.x) > 120 || Math.abs(b.pts[0][1] - road.z) > 120) continue;
      for (let i = 0; i < b.pts.length - 1; i++) {
        const [ax, az] = b.pts[i], [bx, bz] = b.pts[i + 1];
        const dx = bx - ax, dz = bz - az;
        const s = Math.max(0, Math.min(1, ((road.x - ax) * dx + (road.z - az) * dz) / (dx * dx + dz * dz || 1)));
        const d = Math.hypot(ax + dx * s - road.x, az + dz * s - road.z);
        if (d < best) (best = d), (wall = [ax + dx * s, az + dz * s]), (height = b.h);
      }
    }
    if (wall && best > 5) site = { name: road.road.name, road: [road.x, road.z], fire: wall, height };
  }
  return site ?? { name: 'Wolgadreef', road: namedPlace(map, 'Wolgadreef').p, fire: namedPlace(map, 'Wolgadreef').p, height: 4 };
}

export interface CarState { x: number; z: number; speed: number; vx: number; vz: number; handbrake: boolean }
/** pickup: someone got in; done: job finished (coins paid); timeout: too late, on to the next one. */
export type ShiftEvent = 'pickup' | 'done' | 'timeout' | null;

export const ARRIVE_RADIUS = 11;
const ARRIVE_SPEED = 9;
export const SPRAY_RANGE = 18;
const SPRAY_TIME = 4;
/** Change of speed (m/s per second) that shakes the patient: hard crashes, not braking. */
const ROUGH = 35;

export class Shift {
  stage: 'pickup' | 'deliver' | 'spray' | 'chase' = 'pickup';
  target: Pt = [0, 0];
  place = '';
  timeLeft = 0;
  done = 0;
  combo = 0;
  earned = 0;
  /** Coins and bonus of the last finished job. */
  last = { coins: 0, bonus: 0 };
  water = 0; // fire: 0..1, 1 = out
  comfort = 1; // ambulance: 1 = a perfectly smooth ride
  tip = 0; // taxi: from stunts
  site: FireSite | null = null;
  private vel: [number, number] = [0, 0];
  private sample = 0;
  private calm = 0;
  private full = 1; // time given for this leg
  private at: Pt;

  constructor(
    readonly kind: JobKind,
    private places: Place[],
    private clinics: Place[],
    private makeSite: () => FireSite,
    start: Pt,
    private distance: (a: Pt, b: Pt) => number,
    private rnd: () => number = Math.random,
  ) {
    this.at = start;
    this.next();
  }

  private pick(list: Place[], min: number, max: number): Place {
    const d = (pl: Place) => Math.hypot(pl.p[0] - this.at[0], pl.p[1] - this.at[1]);
    let ok = list.filter((pl) => d(pl) >= min && d(pl) <= max);
    if (!ok.length) ok = list.filter((pl) => d(pl) >= 40);
    let best = ok[0] ?? list[0], len = Infinity;
    // Not one that is a long way round.
    for (let i = 0; i < 6 && len > max * 2; i++) {
      const pl = ok[Math.floor(this.rnd() * ok.length)] ?? best, l = this.distance(this.at, pl.p);
      if (l < len) (best = pl), (len = l);
    }
    return best;
  }

  private go(to: Pt, name: string, extra = 0) {
    this.target = to;
    this.place = name;
    // Generous: roads wind, and kids do not take the short way.
    this.timeLeft = this.full = Math.ceil(this.distance(this.at, to) / 7 + 35 + extra);
  }

  /** A new customer, patient, fire or runaway. */
  private next() {
    this.water = 0;
    this.comfort = 1;
    this.tip = 0;
    if (this.kind === 'fire') {
      let s = this.makeSite();
      for (let i = 0; i < 8 && Math.hypot(s.road[0] - this.at[0], s.road[1] - this.at[1]) < 100; i++) s = this.makeSite();
      this.site = s;
      this.stage = 'spray';
      this.go(s.road, s.name, 20);
    } else if (this.kind === 'police') {
      this.stage = 'chase';
      this.target = this.at;
      this.place = '';
      this.timeLeft = this.full = 180;
    } else {
      const pl = this.pick(this.places, 80, 350);
      this.stage = 'pickup';
      this.go(pl.p, pl.name);
    }
  }

  private finish(bonus: number): ShiftEvent {
    this.combo++;
    this.done++;
    const coins = 15 + 5 * Math.min(this.combo - 1, 6) + bonus;
    this.earned += coins;
    this.last = { coins, bonus };
    this.next();
    return 'done';
  }

  /** A stunt with a passenger on board: a bigger tip. */
  stunt() {
    if (this.kind !== 'taxi' || this.stage !== 'deliver') return false;
    this.tip = Math.min(15, this.tip + 3);
    return true;
  }

  /** The police job: the runaway car has stopped. */
  caught() {
    return this.kind === 'police' ? this.finish(10) : null;
  }

  update(dt: number, car: CarState): ShiftEvent {
    this.sample += dt;
    this.calm -= dt;
    if (this.sample >= 0.1) {
      const jolt = Math.hypot(car.vx - this.vel[0], car.vz - this.vel[1]) / this.sample;
      if (this.kind === 'ambulance' && this.stage === 'deliver' && jolt > ROUGH && this.calm <= 0) {
        this.comfort = Math.max(0, this.comfort - 0.25);
        this.calm = 1;
      }
      this.vel = [car.vx, car.vz];
      this.sample = 0;
    }
    this.timeLeft -= dt;
    const d = Math.hypot(car.x - this.target[0], car.z - this.target[1]);
    if (this.stage === 'spray') {
      const f = this.site!.fire;
      if (this.spraying(car)) this.water += dt / SPRAY_TIME;
      if (this.water >= 1) {
        this.at = [f[0], f[1]];
        return this.finish(Math.round((10 * Math.max(0, this.timeLeft)) / this.full));
      }
    } else if (this.stage !== 'chase' && d < ARRIVE_RADIUS && Math.abs(car.speed) < ARRIVE_SPEED) {
      this.at = this.target;
      if (this.stage === 'pickup') {
        this.stage = 'deliver';
        const to = this.pick(this.kind === 'ambulance' ? this.clinics : this.places, 150, this.kind === 'ambulance' ? 900 : 500);
        this.go(to.p, to.name);
        return 'pickup';
      }
      const bonus = this.kind === 'ambulance' ? Math.round(15 * this.comfort) : this.tip + Math.round((10 * Math.max(0, this.timeLeft)) / this.full);
      return this.finish(bonus);
    }
    if (this.timeLeft <= 0) {
      this.combo = 0;
      this.at = [car.x, car.z];
      this.next();
      return 'timeout';
    }
    return null;
  }

  /** Fire engine: stopped near the fire, holding the handbrake / action button. */
  spraying(car: CarState) {
    if (!this.site || this.stage !== 'spray') return false;
    return car.handbrake && Math.abs(car.speed) < 3 && Math.hypot(car.x - this.site.fire[0], car.z - this.site.fire[1]) < SPRAY_RANGE + 2;
  }
}
