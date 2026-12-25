/**
 * Deterministyczne sceny „żywego świata”: co stoi i kto co robi w komórce 250 × 250 m
 * (w mieście komórka pokrywa się z kwartałem CapitalWorldBuilder).
 */
import { MAST } from '../data/finale';
import { villageFree, villageLots, type VillagePlan } from '../data/villages';
import { CAPITAL_LINK_ROADS } from '../data/linkRoads';
import { inAirport } from '../data/airport';
import * as STORY from '../data/capitalStory';
import { CITY_RING, CITY_STREETS, cityAreaAt, inCity, nearestStreet, onRail, onRondo } from '../data/cityStreets';
import { WILD_LAKES, WILD_PLACES, WILD_RIVERS, WILD_ROADS, type WildPlace } from '../data/wildlands';
import {
  CAPITAL_FARM_FIELDS, CAPITAL_SERVICE_SPOTS, CAPITAL_WORLD_HALF,
  CITY_PLAZA, lakeSurface, PROVINCE_LAKES, PROVINCE_VILLAGES,
} from './CapitalWorldBuilder';
import { GROUND, type CollisionWorld } from './Collision';
import { MOUNTAIN_BOUNDS, MOUNTAIN_ROAD, MOUNTAIN_SHELTER, MOUNTAIN_SUMMIT, MOUNTAIN_TRAILHEAD } from './MountainZoneBuilder';
import { cityLook, summerLook, CROWD_PLAY, CROWD_SIT, CROWD_SIT_GROUND, CROWD_STAND, CROWD_WALK, CROWD_WAVE, type CrowdLook } from './models/CrowdKit';
import { mulberry32 } from './models/MeshKit';
import { SEA_ROAD, seaDepth, seaTownGap } from './SeaBuilder';
import { roadEdge, waterEdge } from './landTerrain';
import { HILL_SHOPS, hillAt } from '../data/hillShops';
import { getTerrainHeight, TERRAIN_CORRIDORS } from './Terrain';
import { WATER_HEIGHTS } from '../types/game';
import type { PropKind, Species } from './WorldLifeModels';
import { cityOpen } from './cityLawn';
import { onRoadway, planBlock } from './CityPlan';

export const CELL = 250;

/** Kiedy scena jest zaludniona. */
export type When = 'all' | 'day' | 'long' | 'eve' | 'night' | 'morning';
export function activeAt(when: When, h: number): boolean {
  switch (when) {
    case 'all': return true;
    case 'day': return h >= 6.5 && h < 19.5;
    case 'long': return h >= 6 && h < 22;
    case 'eve': return h >= 16 && h < 23.5;
    case 'night': return h >= 20.5 || h < 5;
    case 'morning': return h >= 5.5 && h < 10;
  }
}

export interface Person {
  x: number; y: number; z: number; yaw: number;
  mode: number;
  look: CrowdLook;
  scale: number;
  when: When;
  /** co robi w deszczu */
  wet: 'hide' | 'umbrella' | 'stay';
  /** spacer tam i z powrotem */
  x1: number; z1: number; speed: number;
  bike: boolean;
  tool: PropKind | null;
  phase: number;
  // stan chwilowy
  slot: number;
  on: boolean;
  face: number;
  barkAt: number;
  /** wsiadł do autobusu: czas powrotu */
  away: number;
  cx: number; cz: number;
  /** spacer: przebyta droga (−1 = jeszcze nie liczona), zejście w bok, przystanął */
  u: number; off: number; halted: boolean;
}

export type Behaviour = 'graze' | 'idle' | 'flee' | 'flock' | 'soar' | 'bat' | 'flutter' | 'swim';

export interface Critter {
  sp: Species;
  x: number; y: number; z: number;
  r: number;
  beh: Behaviour;
  k: number;
  scale: number;
  color: number;
  when: When;
  // stan chwilowy
  state: number;
  t: number;
  ox: number; oz: number;
  px: number; py: number; pz: number;
}

export interface Prop { kind: PropKind; x: number; y: number; z: number; yaw: number; s: number; color: number }
export interface Sign { id: number; x: number; y: number; z: number; yaw: number; w: number }
export interface Puff { x: number; y: number; z: number; k: number }
export interface Flame { x: number; y: number; z: number; s: number; when: When }
export interface Machine { kind: 'harvester' | 'tractor'; x0: number; z0: number; x1: number; z1: number; speed: number; k: number; x: number; z: number; yaw: number }
export interface Stop { x: number; z: number; people: Person[] }

export interface Cell {
  i: number; j: number;
  persons: Person[];
  critters: Critter[];
  props: Prop[];
  signs: Sign[];
  smoke: Puff[];
  flames: Flame[];
  flies: Puff[];
  machines: Machine[];
  stops: Stop[];
}

export const SIGN_TEXTS: ReadonlyArray<readonly [string[], string, string]> = [
  [['RUCH'], '#1d4a7a', '#fbf4dc'],
  [['SPOŁEM', 'mięso i wędliny'], '#8a2a22', '#fbf4dc'],
  [['WARZYWA', 'z własnej działki'], '#2f5a2a', '#fbf4dc'],
  [['PRZYSTANEK', 'PKS'], '#e6d3a4', '#1b1b1d'],
  [['KURP!', 'Sól dla każdego'], '#e8e0c8', '#8a2a22'],
  [['GŁOSUJ', 'Lista nr 1'], '#a03028', '#fbf4dc'],
  [['ROBOTY', 'do odwołania'], '#e8b020', '#1b1b1d'],
  [['JAJA · SÓL', 'ser ze wsi'], '#d8cfb4', '#3a2418'],
];
const PKS = 3;

const PASTEL = [0xc0463a, 0x2f6b8c, 0xd9a83b, 0x4d8a5a, 0xe6e0cf, 0x8a4a7a];
const HALF = CAPITAL_WORLD_HALF;
const FARM = CAPITAL_FARM_FIELDS;

/** `inCity` to test wielokąta; dla wysokości postaci wystarcza odpowiedź zapamiętana co 8 m. */
const paved = new Map<number, boolean>();
function onPaving(x: number, z: number): boolean {
  const i = Math.floor(x / 8), j = Math.floor(z / 8);
  const key = i * 100003 + j;
  let v = paved.get(key);
  if (v === undefined) paved.set(key, (v = inCity(i * 8 + 4, j * 8 + 4)));
  return v;
}
export const groundAt = (x: number, z: number): number => getTerrainHeight(x, z) + (onPaving(x, z) ? 0.08 : 0);

/** Czy punkt leży poza jezdnią (z zapasem `pad`). */
function offRoad(x: number, z: number, pad: number): boolean {
  if (onRondo(x, z, pad)) return false;
  const n = nearestStreet(x, z, 24);
  return !n || n.dist > n.street.width / 2 + pad;
}

/** Miejsca na chodnikach: co ok. 70 m wzdłuż każdej ulicy, liczone raz i rozdzielone po komórkach. */
interface Kerb { x: number; z: number; tx: number; tz: number; half: number; side: number }
let kerbs: Map<number, Kerb[]> | null = null;
function kerbsIn(i: number, j: number): readonly Kerb[] {
  if (!kerbs) {
    kerbs = new Map();
    let n = 0;
    for (const st of CITY_STREETS) {
      if (st.id === 'obwodnica') continue;
      let next = 35;
      let run = 0;
      for (let k = 1; k < st.pts.length; k++) {
        const [ax, az] = st.pts[k - 1], [bx, bz] = st.pts[k];
        const len = Math.hypot(bx - ax, bz - az) || 1;
        for (; next <= run + len; next += 70, n++) {
          const f = (next - run) / len;
          const x = ax + (bx - ax) * f, z = az + (bz - az) * f;
          const key = Math.floor(x / CELL) * 100003 + Math.floor(z / CELL);
          const spot: Kerb = { x, z, tx: (bx - ax) / len, tz: (bz - az) / len, half: st.width / 2, side: n % 2 ? 1 : -1 };
          const list = kerbs.get(key);
          if (list) list.push(spot);
          else kerbs.set(key, [spot]);
        }
        run += len;
      }
    }
  }
  return kerbs.get(i * 100003 + j) ?? [];
}

/** To samo miejsce przesunięte wzdłuż chodnika tak, by nie stało na nim zaparkowane auto. */
function besideParked(k: Kerb): Kerb | null {
  for (const du of [0, 7, -7, 13, -13]) {
    const x = k.x + k.tx * du, z = k.z + k.tz * du;
    const px = x - k.tz * k.side * k.half, pz = z + k.tx * k.side * k.half;
    const bi = Math.floor(px / CELL), bj = Math.floor(pz / CELL);
    let taken = false;
    for (let i = bi - 1; i <= bi + 1 && !taken; i++) {
      for (let j = bj - 1; j <= bj + 1 && !taken; j++) taken = planBlock(i, j).parked.some(([qx, qz]) => Math.hypot(qx - px, qz - pz) < 6);
    }
    if (!taken) return du ? { ...k, x, z } : k;
  }
  return null;
}

/** Punkt przy krawężniku: `du` wzdłuż ulicy, `off` od krawędzi jezdni; yaw = twarzą do jezdni. */
function kerbFrame(k: Kerb, du: number, off: number): { x: number; z: number; yaw: number; ax: number; az: number } {
  const nx = -k.tz * k.side, nz = k.tx * k.side;
  return { x: k.x + k.tx * du + nx * (k.half + off), z: k.z + k.tz * du + nz * (k.half + off), yaw: Math.atan2(-nx, -nz), ax: k.tx, az: k.tz };
}

function corridorDistance(x: number, z: number): number {
  let best = Infinity;
  for (const c of TERRAIN_CORRIDORS) {
    const n = c.nodes;
    for (let i = 1; i < n.length; i++) {
      const ax = n[i - 1].x, az = n[i - 1].z, dx = n[i].x - ax, dz = n[i].z - az;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
      best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
    }
  }
  return best;
}

const dirtX = (k: number, z: number): number => k * 1000 + 300 + 70 * Math.sin(z / 310 + k);

/** Pozycje NPC, tropów i miejsc Historii III — tu nic nie stawiamy. */
let keep: Set<string> | null = null;
function reserved(x: number, z: number): boolean {
  if (!keep) {
    keep = new Set();
    const seen = new Set<unknown>();
    const walk = (v: unknown): void => {
      if (!v || typeof v !== 'object' || seen.has(v)) return;
      seen.add(v);
      const o = v as { x?: unknown; z?: unknown };
      if (typeof o.x === 'number' && typeof o.z === 'number') keep!.add(`${Math.round(o.x / 3)}:${Math.round(o.z / 3)}`);
      for (const k of Object.values(v)) walk(k);
    };
    walk(Object.values(STORY));
  }
  const i = Math.round(x / 3), j = Math.round(z / 3);
  for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) if (keep.has(`${a}:${b}`)) return true;
  return false;
}

/** Północ i zachód buduje WildlandsBuilder: tam dokładam tylko ludzi i zwierzęta. */
export const inWild = (x: number, z: number): boolean => z < -7800 || (x > -10500 && x < -2800 && z < 2000);

function inWater(x: number, z: number): boolean {
  for (const l of WILD_LAKES) if (Math.hypot(x - l.x, z - l.z) < l.r + 3) return true;
  for (const river of WILD_RIVERS) {
    const p = river.pts;
    for (let i = 1; i < p.length; i++) {
      const ax = p[i - 1][0], az = p[i - 1][1], dx = p[i][0] - ax, dz = p[i][1] - az;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
      if (Math.hypot(x - ax - dx * t, z - az - dz * t) < river.width / 2 + 3) return true;
    }
  }
  return false;
}

/** Czy w (x,z) stoi woda: morze, rzeka, staw albo jezioro. */
export function wet(x: number, z: number): boolean {
  if (seaDepth(x, z) > 0.05 || waterEdge(x, z) < 0) return true;
  // dolina: poziom wody zmienia się w fabule, liczy się najwyższy
  if (Math.abs(x) < 850 && Math.abs(z) < 850 && getTerrainHeight(x, z) < WATER_HEIGHTS[3] + 0.15) return true;
  return WILD_LAKES.some((l) => Math.hypot(x - l.x, z - l.z) < l.r * 1.7 && getTerrainHeight(x, z) < lakeSurface(l) - 0.05);
}

/** Budowniczy jednej komórki. */
class Scene {
  readonly cell: Cell;
  readonly rnd: () => number;
  readonly x0: number;
  readonly z0: number;

  constructor(i: number, j: number, private readonly world: CollisionWorld) {
    this.x0 = i * CELL;
    this.z0 = j * CELL;
    this.rnd = mulberry32((Math.imul(i, 73856093) ^ Math.imul(j, 19349663) ^ 0x5a17) >>> 0);
    this.cell = { i, j, persons: [], critters: [], props: [], signs: [], smoke: [], flames: [], flies: [], machines: [], stops: [] };
  }

  here(x: number, z: number): boolean {
    return x >= this.x0 && x < this.x0 + CELL && z >= this.z0 && z < this.z0 + CELL;
  }

  free(x: number, z: number, r: number): boolean {
    // `onRoadway` liczy szosom 4 m pobocza
    return !onRoadway(x, z, r - 4) && !onRail(x, z, 2.4 + r) && !this.world.overlaps(x, z, r, GROUND) && Math.abs(x) < HALF - 5 && Math.abs(z) < HALF - 5;
  }

  /** Najbliższy punkt podwórka wolny od budynków (spirala co 6 m). */
  yard(x: number, z: number, r: number): [number, number] {
    for (let k = 0; k < 60; k++) {
      const a = k * 2.4, d = 6 * Math.sqrt(k);
      const px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
      if (cityOpen(px, pz, r) && offRoad(px, pz, r + 1)) return [px, pz];
    }
    return [x, z];
  }

  person(x: number, z: number, yaw: number, mode: number, o: Partial<Person> = {}): Person {
    const look = o.look ?? cityLook(this.rnd);
    const p: Person = {
      x, z, y: o.y ?? groundAt(x, z), yaw, mode, look, scale: 0.95 + this.rnd() * 0.1, when: 'long',
      wet: mode === CROWD_SIT || mode === CROWD_SIT_GROUND || mode === CROWD_PLAY ? 'hide' : 'umbrella',
      x1: x, z1: z, speed: 0, bike: false, tool: null, phase: this.rnd() * 6.28, slot: -1, on: false, face: yaw, barkAt: 0, away: 0, cx: x, cz: z, u: -1, off: 0, halted: false,
      ...o,
    };
    // nikt nie stoi po pas w rzece (na mostach i pomostach grunt jest dużo niżej)
    if (p.y - getTerrainHeight(x, z) > 0.5 || !wet(x, z)) this.cell.persons.push(p);
    return p;
  }

  walker(x: number, z: number, x1: number, z1: number, o: Partial<Person> = {}): Person {
    return this.person(x, z, Math.atan2(x1 - x, z1 - z), CROWD_WALK, { x1, z1, speed: 1.05 + this.rnd() * 0.3, ...o });
  }

  kid(x: number, z: number, o: Partial<Person> = {}): Person {
    return this.person(x, z, this.rnd() * 6.28, CROWD_PLAY, { scale: 0.62 + this.rnd() * 0.08, when: 'day', look: summerLook(this.rnd), ...o });
  }

  /** Grupka rozmawiająca, twarzami do środka. */
  talk(x: number, z: number, n: number, when: When = 'long'): void {
    const a0 = this.rnd() * 6.28;
    for (let i = 0; i < n; i++) {
      const a = a0 + (i / n) * 6.28;
      this.person(x + Math.sin(a) * 0.65, z + Math.cos(a) * 0.65, a + Math.PI, i === 1 && this.rnd() < 0.3 ? CROWD_WAVE : CROWD_STAND, { when });
    }
  }

  prop(kind: PropKind, x: number, z: number, yaw = 0, color = 0xffffff, s = 1, y = groundAt(x, z)): void {
    // gospodarstwa, płoty i sągi rozkładane wzorem omijają szosy, które przez nie przechodzą
    if (onRoadway(x, z, -3.8)) return;
    if (kind !== 'reeds' && kind !== 'rod' && kind !== 'stool' && y - getTerrainHeight(x, z) < 0.5 && wet(x, z)) return;
    this.cell.props.push({ kind, x, y, z, yaw, s, color });
  }

  sign(id: number, x: number, y: number, z: number, yaw: number, w = 1.4): void {
    this.cell.signs.push({ id, x, y, z, yaw, w });
  }

  critter(sp: Species, x: number, z: number, beh: Behaviour, o: Partial<Critter> = {}): void {
    // stada rozrzucone losowo nie brodzą w jeziorze i nie pasą się na szosie
    if (o.y === undefined && beh !== 'swim' && beh !== 'soar' && beh !== 'flutter' && (onRoadway(x, z, -3) || wet(x, z))) return;
    const k = 1 + Math.floor(this.rnd() * 997);
    const shade = 200 + Math.floor(this.rnd() * 56);
    this.cell.critters.push({
      sp, x, z, y: o.y ?? groundAt(x, z), r: beh === 'graze' ? 4 : 1.5, beh, k, scale: 0.88 + this.rnd() * 0.24,
      color: (shade << 16) | (shade << 8) | shade, when: 'all', state: 0, t: 0, ox: 0, oz: 0, px: x, py: 0, pz: z, ...o,
    });
  }

  flock(sp: Species, x: number, z: number, n: number, spread: number, beh: Behaviour, o: Partial<Critter> = {}): void {
    for (let i = 0; i < n; i++) {
      const a = this.rnd() * 6.28;
      const d = Math.sqrt(this.rnd()) * spread;
      this.critter(sp, x + Math.sin(a) * d, z + Math.cos(a) * d, beh, o);
    }
  }

  /** Ławka z siedzącymi; `yaw` = kierunek, w który patrzą. */
  bench(x: number, z: number, yaw: number, sitters: number, when: When = 'long'): void {
    this.prop('bench', x, z, yaw);
    const rx = Math.cos(yaw), rz = -Math.sin(yaw);
    for (let i = 0; i < sitters; i++) {
      const u = sitters === 1 ? 0.35 : -0.42 + i * (0.84 / (sitters - 1));
      this.person(x + rx * u + Math.sin(yaw) * 0.1, z + rz * u + Math.cos(yaw) * 0.1, yaw, CROWD_SIT, { when });
    }
  }

  chess(x: number, z: number): void {
    this.prop('chess', x, z, 0);
    this.person(x, z - 0.68, 0, CROWD_SIT, { when: 'day' });
    this.person(x, z + 0.68, Math.PI, CROWD_SIT, { when: 'day' });
    this.person(x + 1.1, z + 0.2, -Math.PI / 2, CROWD_STAND, { when: 'day' });
  }

  /** Stragan z markizą, sprzedawcą i klientami; `yaw` = front straganu. */
  stall(x: number, z: number, yaw: number, sign: number): void {
    const fx = Math.sin(yaw), fz = Math.cos(yaw), rx = fz, rz = -fx;
    this.prop('stall', x, z, yaw);
    this.prop('awning', x, z, yaw, PASTEL[Math.floor(this.rnd() * PASTEL.length)]);
    this.sign(sign, x + fx * 0.66, groundAt(x, z) + 1.95, z + fz * 0.66, yaw, 1.3);
    this.person(x - fx * 0.7, z - fz * 0.7, yaw, CROWD_STAND, { when: 'day', wet: 'stay' });
    const n = 1 + Math.floor(this.rnd() * 3);
    for (let i = 0; i < n; i++) {
      const u = -0.6 + i * 0.62;
      this.person(x + fx * (1.0 + this.rnd() * 0.3) + rx * u, z + fz * (1.0 + this.rnd() * 0.3) + rz * u, yaw + Math.PI, CROWD_STAND, { when: 'day' });
    }
  }

  /** Kolejka: od (x,z) w kierunku (dx,dz). */
  queue(x: number, z: number, dx: number, dz: number, n: number): void {
    for (let i = 0; i < n; i++) {
      const side = (this.rnd() - 0.5) * 0.22;
      this.person(x + dx * i * 0.72 - dz * side, z + dz * i * 0.72 + dx * side, Math.atan2(-dx, -dz) + (this.rnd() - 0.5) * 0.3, CROWD_STAND, { when: i < 3 ? 'long' : 'day' });
    }
  }

  campfire(x: number, z: number, when: When = 'all'): void {
    const y = groundAt(x, z);
    this.prop('fire', x, z, this.rnd() * 6);
    this.cell.flames.push({ x, y, z, s: 1, when: 'eve' }, { x, y, z, s: 0.55, when: 'night' });
    this.cell.smoke.push({ x, y: y + 0.9, z, k: this.rnd() });
    for (let i = 0; i < 3; i++) {
      const a = 0.6 + i * 1.5;
      const px = x + Math.sin(a) * 1.5, pz = z + Math.cos(a) * 1.5;
      this.person(px, pz, a + Math.PI, CROWD_SIT_GROUND, { when: i === 0 ? when : 'eve', tool: i === 0 ? 'guitar' : null, look: summerLook(this.rnd) });
    }
  }

  angler(x: number, z: number, yaw: number): void {
    const sits = this.rnd() < 0.5;
    this.prop('rod', x, z, yaw);
    if (sits) this.prop('stool', x, z, yaw);
    this.person(x, z, yaw, sits ? CROWD_SIT : CROWD_STAND, { when: this.rnd() < 0.3 ? 'all' : 'day', wet: 'stay' });
  }

  // ── miasto ────────────────────────────────────────────────────────────────

  private sidewalkScene(kind: number, spot: Kerb): void {
    const kerb = besideParked(spot);
    if (!kerb) return;
    const walk = (du: number, off: number): ReturnType<typeof kerbFrame> => kerbFrame(kerb, du, off);
    const s = walk(0, 1.3);
    const back = walk(0, 2.4);
    if (!cityOpen(s.x, s.z, 0.6) || !cityOpen(back.x, back.z, 1.2) || !offRoad(s.x, s.z, 0.6)) return;
    const y = groundAt(s.x, s.z);
    switch (kind) {
      case 0: {
        // kiosk „Ruch” z kolejką
        const k = walk(0, 2.9);
        this.prop('kiosk', k.x, k.z, k.yaw);
        this.sign(0, k.x + Math.sin(k.yaw) * 0.77, y + 2.55, k.z + Math.cos(k.yaw) * 0.77, k.yaw, 1.2);
        this.person(k.x, k.z, k.yaw, CROWD_STAND, { wet: 'stay', y: y + 0.05 });
        this.queue(k.x + Math.sin(k.yaw) * 1.45, k.z + Math.cos(k.yaw) * 1.45, k.ax, k.az, 3 + Math.floor(this.rnd() * 5));
        break;
      }
      case 1: {
        // przystanek
        const b = walk(0, 2.3);
        this.prop('shelter', b.x, b.z, b.yaw);
        this.sign(PKS, b.x + Math.sin(b.yaw) * 0.75, y + 2.6, b.z + Math.cos(b.yaw) * 0.75, b.yaw, 1.3);
        const fx = Math.sin(b.yaw), fz = Math.cos(b.yaw), rx = fz, rz = -fx;
        const waiting = [this.person(b.x - fx * 0.32 + rx * 0.5, b.z - fz * 0.32 + rz * 0.5, b.yaw, CROWD_SIT, { wet: 'stay' })];
        const n = 2 + Math.floor(this.rnd() * 3);
        for (let i = 0; i < n; i++) {
          const v = -1.3 + i * 0.8;
          waiting.push(this.person(b.x + rx * v + fx * (0.4 + this.rnd() * 0.6), b.z + rz * v + fz * (0.4 + this.rnd() * 0.6), b.yaw + (this.rnd() - 0.5), CROWD_STAND));
        }
        this.cell.stops.push({ x: b.x, z: b.z, people: waiting });
        break;
      }
      case 2: {
        // remont chodnika
        this.prop('hole', s.x, s.z, 0);
        for (const d of [-2, 2.2]) this.prop('barrier', s.x + s.ax * d, s.z + s.az * d, s.yaw + Math.PI / 2);
        this.prop('sand', back.x + s.ax * 1.1, back.z + s.az * 1.1, 0);
        this.sign(6, s.x - s.ax * 2.02, y + 0.85, s.z - s.az * 2.02, Math.atan2(-s.ax, -s.az), 0.8);
        const vest = (): CrowdLook => ({ ...cityLook(this.rnd), female: false, top: 0xd87a20, bottom: 0x2f3b55, hasHat: true, hat: 0xd8b030, legs: 2, sleeves: 2 });
        this.person(s.x + s.ax * 0.9, s.z + s.az * 0.9, Math.atan2(-s.ax, -s.az), CROWD_STAND, { look: vest(), when: 'day', tool: 'shovel', wet: 'stay' });
        this.person(s.x - s.ax * 0.9, s.z - s.az * 0.9, Math.atan2(s.ax, s.az), CROWD_STAND, { look: vest(), when: 'day', tool: 'shovel', wet: 'stay' });
        this.talk(back.x - s.ax * 0.2, back.z - s.az * 0.2, 2, 'day');
        break;
      }
      case 3: {
        // słup ogłoszeniowy i plakaciarz
        this.prop('column', back.x, back.z, this.rnd() * 6);
        const toX = back.x + s.ax * 0.95, toZ = back.z + s.az * 0.95;
        this.person(toX, toZ, Math.atan2(back.x - toX, back.z - toZ), CROWD_WAVE, { when: 'long' });
        this.prop('basket', toX + s.ax * 0.45, toZ + s.az * 0.45);
        this.person(back.x - s.ax * 1.5, back.z - s.az * 1.5, Math.atan2(s.ax, s.az), CROWD_STAND, { when: 'day' });
        break;
      }
      case 4:
        this.talk(s.x, s.z, 2 + Math.floor(this.rnd() * 2), this.rnd() < 0.25 ? 'all' : 'long');
        if (this.rnd() < 0.6) this.critter('dog', s.x + s.ax * 1.4, s.z + s.az * 1.4, 'idle');
        break;
      case 5: {
        // patrol MO
        const to = walk(24, 1.3);
        const mo = (): CrowdLook => ({ ...cityLook(this.rnd), female: false, top: 0x4a5c78, bottom: 0x36425a, hasHat: true, hat: 0x3a4a68, legs: 2, sleeves: 2 });
        this.walker(s.x, s.z, to.x, to.z, { look: mo(), speed: 0.9, when: 'all', wet: 'stay' });
        const side = walk(0, 2.1), sideTo = walk(24, 2.1);
        this.walker(side.x, side.z, sideTo.x, sideTo.z, { look: mo(), speed: 0.9, when: 'all', wet: 'stay' });
        break;
      }
      default:
        this.stall(back.x, back.z, back.yaw, this.rnd() < 0.5 ? 2 : 7);
    }
  }

  private city(): void {
    const mx = this.x0 + 125, mz = this.z0 + 125;
    const area = cityAreaAt(mx, mz)?.style ?? 'suburb';
    const style = area === 'oldtown' ? 'center' : area === 'green' || area === 'allotments' ? 'suburb' : area;
    const inPlaza = mx > CITY_PLAZA.x0 - 100 && mx < CITY_PLAZA.x1 + 100 && mz > CITY_PLAZA.z0 - 100 && mz < CITY_PLAZA.z1 + 100;
    // sceny na chodnikach prawdziwych ulic tej komórki (przechodniów w ruchu daje PedSim)
    const spots = kerbsIn(this.cell.i, this.cell.j);
    const kinds = [0, 1, 2, 3, 4, 5, 6, 4];
    const start = Math.floor(this.rnd() * 8);
    const first = Math.floor(this.rnd() * spots.length);
    const count = Math.min(spots.length, style === 'center' ? 6 : 4);
    for (let e = 0; e < count; e++) {
      const kind = kinds[(start + e * 3) % 8];
      if (style === 'park' && kind === 2) continue;
      this.sidewalkScene(kind, spots[(first + e * Math.max(1, Math.floor(spots.length / count))) % spots.length]);
    }
    const X = this.x0, Z = this.z0;
    if (inPlaza) return;
    if (style === 'blocks') {
      const [ax, az] = this.yard(X + 66, Z + 99, 6);
      this.prop('beater', ax, az, 0);
      for (let i = 0; i < 3; i++) this.kid(ax - 3 + i * 2.4, az + 2 + (i % 2) * 2);
      this.kid(ax + 2, az - 1.6, { mode: CROWD_SIT_GROUND });
      const [wx, wz] = this.yard(X + 186, Z + 99, 4);
      this.prop('washline', wx, wz, 0);
      this.person(wx - 2, wz + 1.2, Math.PI, CROWD_WAVE, { when: 'day', wet: 'hide' });
      const [bx, bz] = this.yard(X + 122, Z + 103, 8);
      this.bench(bx - 9, bz - 4, 0, 2);
      this.bench(bx + 9, bz + 2, Math.PI, 2, 'eve');
      this.talk(bx, bz + 4, 3, 'eve');
      this.flock('cat', bx - 14, bz + 4, 2, 5, 'idle');
      this.critter('dog', bx + 16, bz, 'graze', { r: 6 });
      this.person(bx + 14, bz + 3, 2.4, CROWD_STAND, { when: 'all' });
      const [gx, gz] = this.yard(X + 90, Z + 60, 5);
      this.flock('pigeon', gx, gz, 9, 3.5, 'flock', { when: 'day' });
    } else if (style === 'center' || style === 'commerce') {
      const market = style === 'commerce' || this.rnd() < 0.55;
      const [bx, bz] = this.yard(X + (style === 'commerce' ? 74 : 80), Z + (style === 'commerce' ? 88 : 72), 13);
      if (market) {
        for (let k = 0; k < 8; k++) this.stall(bx - 7 + (k % 4) * 4.6, bz - 3.5 + Math.floor(k / 4) * 7, k < 4 ? 0 : Math.PI, [1, 2, 7, 2][k % 4]);
        this.prop('crates', bx - 10.5, bz);
        this.walker(bx - 12, bz, bx + 12, bz, { when: 'day' });
        this.walker(bx + 11, bz - 0.9, bx - 9, bz - 0.9, { when: 'day' });
      } else {
        this.chess(bx, bz);
        this.chess(bx + 5, bz + 1);
        this.bench(bx + 2, bz - 4, 0, 2);
      }
      const [gx, gz] = this.yard(bx + 2, bz + 16, 5);
      this.flock('pigeon', gx, gz, 10, 3, 'flock', { when: 'day' });
      const [tx, tz] = this.yard(bx + 20, bz - 6, 2);
      this.talk(tx, tz, 3);
      this.critter('cat', bx - 9, bz - 6, 'idle');
    } else if (style === 'park') {
      for (let k = 0; k < 6; k++) {
        const x = X + 45 + (k % 3) * 70 + this.rnd() * 20, z = Z + 60 + Math.floor(k / 3) * 110 + this.rnd() * 20;
        this.bench(x, z, k < 3 ? 0 : Math.PI, k % 3 === 2 ? 1 : 2, k % 2 ? 'eve' : 'long');
        if (k === 0) this.flock('pigeon', x, z + 3, 14, 2.5, 'flock', { when: 'day' });
        if (k === 1) { this.chess(x + 5, z); this.chess(x + 9, z + 2); }
        if (k === 2) for (let i = 0; i < 4; i++) this.kid(x + 3 + (i % 2) * 2.5, z + 3 + Math.floor(i / 2) * 2.5);
        if (k === 3) { this.walker(x, z + 3, x + 45, z + 3); this.critter('dog', x + 4, z + 5, 'graze', { r: 7 }); }
        if (k === 4) this.walker(x - 20, z - 3, x + 30, z - 3, { when: 'all' });
        this.flock('butterfly', x, z + 8, 4, 7, 'flutter', { when: 'day' });
      }
      this.flock('crow', X + 125, Z + 125, 5, 30, 'flock', { when: 'day' });
    } else if (style === 'industry') {
      const [x, z] = this.yard(X + 120, Z + 96, 7);
      this.prop('crates', x, z);
      this.prop('crates', x + 2.4, z + 0.6, 1.4);
      this.talk(x - 2, z + 1.5, 3, 'day');
      this.person(x + 3.6, z + 1.2, -2.2, CROWD_STAND, { when: 'all' });
      this.critter('dog', x + 5, z + 3, 'graze', { r: 5 });
      this.flock('crow', x - 8, z + 5, 6, 4, 'flock', { when: 'day' });
    } else {
      for (let k = 0; k < 4; k++) {
        const [x, z] = this.yard(X + 45 + (k % 2) * 150 + this.rnd() * 20, Z + 45 + Math.floor(k / 2) * 150 + this.rnd() * 20, 5);
        this.prop('fence', x, z - 3, 0);
        this.prop('kennel', x + 2.5, z - 1.5, 0.3);
        this.critter('dog', x + 1.5, z, 'graze', { r: 2 });
        if (k % 2) this.flock('hen', x - 2, z + 1, 6, 3, 'graze', { r: 1.5, when: 'long' });
        else this.bench(x - 1, z, 0, 2);
        this.person(x + 3.6, z + 1, -1.6, CROWD_STAND, { when: 'day' });
      }
      this.critter('cat', X + 80, Z + 40, 'idle');
    }
  }

  private plaza(): void {
    // targowisko, gołębie, agitacja i kolejka na Placu Wyborczym
    const items: Array<() => void> = [];
    for (let k = 0; k < 8; k++) {
      const x = 6408 + (k % 4) * 4.8, z = k < 4 ? -2462 : -2450;
      items.push(() => this.here(x, z) && this.stall(x, z, k < 4 ? 0 : Math.PI, [2, 7, 1, 2][k % 4]));
    }
    for (const f of items) f();
    if (this.here(6450, -2478)) {
      this.flock('pigeon', 6450, -2478, 18, 4, 'flock', { when: 'long' });
      this.person(6446, -2482, 0.7, CROWD_STAND, { when: 'day' });
      this.bench(6440, -2470, 0.4, 2);
      this.walker(6402, -2456, 6432, -2456, { when: 'day' });
      this.talk(6436, -2490, 3);
      this.kid(6456, -2472);
      this.kid(6458, -2474);
      this.prop('board', 6466, -2452, Math.PI);
      this.sign(4, 6466, groundAt(6466, -2452) + 1.45, -2452.06, Math.PI, 1.8);
      this.person(6465, -2453.3, Math.PI, CROWD_WAVE, { when: 'long' });
      this.talk(6468, -2456, 3, 'day');
      this.walker(6412, -2496, 6470, -2492, { when: 'all' });
      this.walker(6390, -2430, 6470, -2405, { when: 'long' });
      this.critter('dog', 6470, -2478, 'graze', { r: 8 });
    }
    // reszta placu: ławki, słupy, stragany z kwiatami, grupki
    const spots: ReadonlyArray<readonly [number, number]> = [
      [6400, -2500], [6440, -2520], [6570, -2500], [6600, -2540], [6405, -2560], [6590, -2590], [6395, -2610], [6600, -2630],
      [6514, -2484], [6530, -2465], [6580, -2475], [6470, -2420], [6410, -2410], [6520, -2400], [6580, -2395], [6500, -2440],
      [6462, -2506], [6556, -2506], [6420, -2590], [6575, -2560],
    ];
    spots.forEach(([x, z], k) => {
      if (!this.here(x, z) || !cityOpen(x, z, 1)) return;
      switch (k % 5) {
        case 0:
          this.bench(x, z, k % 2 ? 0 : Math.PI, 2);
          this.flock('pigeon', x + 2, z + 3, 6, 2, 'flock', { when: 'long' });
          break;
        case 1:
          this.prop('column', x, z, k);
          this.talk(x + 2.6, z + 1, 3);
          break;
        case 2:
          this.stall(x, z, k % 2 ? 0 : Math.PI, k % 4 < 2 ? 2 : 7);
          break;
        case 3:
          this.talk(x, z, 3, 'long');
          this.walker(x - 14, z + 4, x + 14, z + 4, { when: 'long' });
          break;
        default:
          this.prop('board', x, z, Math.PI);
          this.sign(5, x, groundAt(x, z) + 1.45, z - 0.06, Math.PI, 1.8);
          this.person(x - 1, z - 1.4, 0.6, CROWD_STAND, { when: 'long' });
          this.kid(x + 3, z - 2);
      }
    });
    if (this.here(6550, -2450)) {
      this.prop('kiosk', 6550, -2450, -Math.PI / 2);
      this.sign(0, 6549.23, groundAt(6550, -2450) + 2.55, -2450, -Math.PI / 2, 1.2);
      this.person(6550, -2450, -Math.PI / 2, CROWD_STAND, { wet: 'stay' });
      this.queue(6548.5, -2450, -1, 0, 8);
      this.flock('pigeon', 6540, -2430, 12, 4, 'flock', { when: 'long' });
      this.bench(6560, -2420, Math.PI, 2, 'eve');
    }
  }

  private services(): void {
    for (const s of CAPITAL_SERVICE_SPOTS) {
      if (!this.here(s.x, s.z)) continue;
      const gs = HILL_SHOPS.find((h) => h.id === s.id);
      if (gs) {
        // sklep przy szosie stoi pod kątem: kolejka ustawia się wzdłuż jego frontu
        const a = hillAt(gs, 2.2, 0.9), b = hillAt(gs, 3.2, 0.9);
        this.queue(a.x, a.z, b.x - a.x, b.z - a.z, 6);
      } else if (s.kind === 'shop') this.queue(s.x + 2.2, s.z + 0.9, 1, 0, 6);
      else if (s.kind === 'cpn') {
        this.talk(s.x - 4, s.z + 3, 2);
        this.critter('dog', s.x - 6, s.z + 4, 'idle');
      } else if (s.kind !== 'garage_find') this.talk(s.x + 3, s.z + 3, 2, 'day');
    }
  }

  // ── wieś, pola, las, woda ────────────────────────────────────────────────

  private village(v: VillagePlan): void {
    const X = v.x, Z = v.z, r = this.rnd;
    const free = (lx: number, lz: number, pad: number): boolean => villageFree(v, lx, lz, pad);
    for (const lot of villageLots(v)) {
      const { nx, nz, k } = lot, tx = nz, tz = -nx, yaw = Math.atan2(-nx, -nz);
      const at = (a: number, b: number): [number, number] => [X + lot.sx + tx * a + nx * b, Z + lot.sz + tz * a + nz * b];
      if (k % 3 === 0) this.cell.smoke.push({ x: X + lot.x, y: groundAt(X + lot.x, Z + lot.z) + 6, z: Z + lot.z, k: r() });
      if (k % 5 > 2) continue;
      const [yx, yz] = at(-6, 9.4), [qx, qz] = at(3.4, 9.6);
      if (this.world.overlaps(yx, yz, 0.8, GROUND) || this.world.overlaps(qx, qz, 0.8, GROUND)) continue;
      const roll = r();
      if (roll < 0.3) {
        this.prop('kennel', yx, yz, yaw + Math.PI, 0xffffff, 1);
        this.critter('dog', yx + tx * 1.5, yz + tz * 1.5, 'graze', { r: 2 });
        this.flock('hen', qx, qz, 5, 2.2, 'graze', { r: 1.2, when: 'long' });
      } else if (roll < 0.55) {
        this.bench(qx, qz, yaw, 2);
        this.critter('cat', yx, yz, 'idle');
      } else if (roll < 0.8) {
        this.person(qx, qz, r() * 6, CROWD_STAND, { when: 'day', tool: 'shovel' });
        this.flock('hen', yx, yz, 4, 2, 'graze', { r: 1.2, when: 'long' });
      } else {
        this.prop('washline', yx + tx * 2, yz + tz * 2, Math.atan2(-tz, tx));
        this.kid(qx, qz);
        this.kid(qx + tx * 2, qz + tz * 2);
      }
    }
    // ruch na ulicach: piesi i rowery wzdłuż odcinków, bokiem jezdni
    v.streets.forEach((s, si) => {
      for (let i = 1; i < s.length; i++) {
        const [ax, az] = s[i - 1], [bx, bz] = s[i], len = Math.hypot(bx - ax, bz - az);
        if (len < 34) continue;
        const ox = (-(bz - az) / len) * 1.7, oz = ((bx - ax) / len) * 1.7, bike = (i + si) % 2 === 0;
        this.walker(X + ax + ox, Z + az + oz, X + bx + ox, Z + bz + oz, { when: bike ? 'all' : 'long', bike, speed: bike ? 3.4 : 1.1 });
      }
    });
    const [wx, wz] = v.well;
    this.prop('churns', X + wx - 2.6, Z + wz - 1, 0);
    this.talk(X + wx + 2.4, Z + wz + 1.4, 3);
    // bohaterowie wsi: zawsze na swoim miejscu, w płaszczach z danych
    for (const q of v.people) {
      const kid = q.id === 'krzys' || q.id === 'ola', female = /a$/.test(q.name.split(' ')[0]);
      const look = { ...cityLook(r), female, top: parseInt(q.coat.slice(1), 16), hat: parseInt(q.accent.slice(1), 16), hasHat: !kid, legs: female ? 3 : 2, sleeves: 2 };
      const x = X + q.at[0], z = Z + q.at[1];
      this.person(x, z, q.yaw, q.sit ? CROWD_SIT : CROWD_STAND, { look, when: 'all', wet: 'stay', scale: kid ? 0.68 : 1 });
      if (q.id === 'genowefa' || q.id === 'florian' || q.id === 'ten') this.critter('cat', x + 1.6, z + 0.5, 'idle');
    }
    const P = (lx: number, lz: number): [number, number] => [X + lx, Z + lz];
    const stand = (lx: number, lz: number, yaw: number, when: When = 'day', more: Partial<Person> = {}): void => void this.person(...P(lx, lz), yaw, CROWD_STAND, { when, ...more });
    const sit = (lx: number, lz: number, yaw: number, when: When = 'long'): void => void this.person(...P(lx, lz), yaw, CROWD_SIT, { when });
    switch (v.id) {
      case 'kamionka':
        for (const [lx, lz, a] of [[-15, 5.6, 0], [-15, -8.4, 0], [3, 6.6, 0], [-4, -8.5, Math.PI], [19, -8.5, Math.PI], [22.5, 4, -Math.PI / 2]] as const) stand(lx, lz, a, 'day', { wet: 'stay' });
        for (const [lx, lz] of [[-15, 9.4], [-13, -4.6], [3.4, 10.4], [-3, -12.4], [18, -12.6], [18.4, 4.6]]) this.talk(...P(lx, lz), 2 + Math.floor(r() * 2), 'day');
        this.walker(...P(-22, 11), ...P(20, 11.6), { when: 'day' });
        this.walker(...P(-20, -13), ...P(22, -14), { when: 'long' });
        this.flock('pigeon', ...P(6, -2), 14, 4, 'flock', { when: 'long' });
        this.kid(...P(8, -3));
        this.kid(...P(13.6, -5));
        stand(33, -41.4, 0.6, 'day', { tool: 'shovel' });
        break;
      case 'lipowiec':
        // potańcówka: pary na parkiecie wieczorem, w dzień próba
        for (let i = 0; i < 6; i++) {
          const x = 26 + (i % 3) * 4, z = -15.8 + Math.floor(i / 3) * 4.6, a = i * 1.3;
          for (const e of [0, Math.PI]) this.person(...P(x + Math.sin(a + e) * 0.32, z + Math.cos(a + e) * 0.32), a + e + Math.PI, i % 2 ? CROWD_WAVE : CROWD_PLAY, { when: i < 2 ? 'long' : 'eve', wet: 'hide', y: groundAt(...P(x, z)) + 0.14 });
        }
        for (const lz of [-11.6, -10.4, -14.8, -13.8]) sit(22.4, lz, Math.PI / 2, 'eve');
        stand(41.2, -12.4, -1.5, 'eve');
        stand(41.1, -10.6, -1.7, 'eve');
        this.talk(...P(44, -16.5), 3, 'long');
        this.critter('dog', ...P(46, -7), 'idle');
        break;
      case 'borki':
        this.flock('goose', ...P(-20, 35.6), 9, 3, 'graze', { r: 2, when: 'day' });
        this.flock('goose', ...P(-6, -8), 6, 5, 'graze', { r: 3, when: 'day', y: groundAt(X, Z) + 0.14 });
        this.critter('stork', ...P(-29.5, -6), 'graze', { r: 2, when: 'day' });
        this.flock('butterfly', ...P(-64, -36), 7, 6, 'flutter', { when: 'day' });
        this.kid(...P(30, 14));
        this.kid(...P(31, 11));
        this.bench(...P(-31, 3), Math.PI / 2, 2);
        this.bench(...P(31, -5), -Math.PI / 2, 2, 'eve');
        break;
      case 'zarzecze':
        for (const [lx, lz, a] of [[-21.5, 30.2, 0], [-20.5, 31.8, Math.PI], [-9, 30.2, 0], [-8, 31.8, Math.PI]] as const) sit(lx, lz, a, 'eve');
        this.talk(...P(-20.4, 27.4), 3, 'long');
        this.person(...P(-10.4, 28.2), 2.6, CROWD_SIT_GROUND, { when: 'eve', tool: 'guitar', wet: 'hide' });
        this.cell.smoke.push({ x: X - 14.4, y: groundAt(X, Z) + 11, z: Z + 43.5, k: 0.3 }, { x: X - 14.2, y: groundAt(X, Z) + 11.6, z: Z + 43.5, k: 0.8 });
        this.critter('dog', ...P(-3, 32), 'idle');
        break;
      case 'brzozowka':
        for (const [lx, lz] of [[-6, 40], [4, 44], [9, 52], [-9, 55], [2, 60], [-3, 48]]) this.kid(...P(lx, lz));
        for (let i = 0; i < 7; i++) sit(21.4, 53 + i * 1.9, -Math.PI / 2, i % 2 ? 'long' : 'day');
        for (const lz of [57.4, 59, 60.8]) sit(-20.5, lz, Math.PI / 2, 'day');
        this.talk(...P(5.6, 24.4), 3, 'long');
        break;
      case 'jodlow':
        for (let i = 0; i < 6; i++) this.person(...P(-7 + i * 1.7, -25.2 + (i % 2) * 0.9), Math.PI + (i - 2.5) * -0.12, i % 3 ? CROWD_STAND : CROWD_WAVE, { when: 'eve' });
        for (const [lx, lz, a] of [[38, 40, 0.6], [44, 42.6, -0.4], [52, 52, 2.4], [40, 52.4, 2.9]] as const) stand(lx, lz, a, 'day', { tool: 'shovel', wet: 'stay' });
        this.critter('dog', ...P(-9, -27), 'idle');
        this.flock('deer', ...P(-96, -58), 3, 6, 'flee');
        this.cell.smoke.push({ x: X + 52, y: groundAt(X, Z) + 5, z: Z + 40, k: 0.5 });
        break;
      case 'solny_dol':
        for (const [lx, lz, a] of [[-3.6, 9.6, 0], [4.4, 9.4, 0.3], [-10, 5, 1.6], [10, 5, 0]] as const) stand(lx, lz, a, 'all', { tool: 'shovel', wet: 'stay' });
        for (const lx of [-0.6, 0.6, 7.4, 8.6]) sit(lx, 28.7, 0, 'long');
        this.walker(...P(-9, 35.4), ...P(16, 35.4), { when: 'long' });
        for (let i = 0; i < 4; i++) this.cell.smoke.push({ x: X + (i < 2 ? 11.6 : 0.6 + i), y: groundAt(X, Z) + (i < 2 ? 15.6 : 9), z: Z + (i < 2 ? 18.4 : 16), k: i * 0.27 });
        break;
      case 'podgorze':
        for (let i = 0; i < 9; i++) this.talk(...P(-13 + (i % 5) * 6.6, -31.5 - Math.floor(i / 5) * 16 - (i % 2) * 2), 2 + (i % 2), i % 3 ? 'long' : 'eve');
        this.queue(X + 8.4, Z - 37.8, -0.5, 0.86, 4);
        for (const [lx, lz] of [[-3, -41], [2, -44], [18, -40], [-22, 33], [-21, 35]]) this.kid(...P(lx, lz));
        stand(17.8, -45.7, -0.7, 'long', { wet: 'stay' });
        this.queue(X - 23.4, Z + 35.6, 0.7, -0.7, 5);
        this.walker(...P(-14, -34.6), ...P(16, -35.4), { when: 'long' });
        break;
    }
    // pastwisko za ostatnimi domami
    let herd = 0;
    for (let i = 0; i < 24 && herd < 9; i++) {
      const a = r() * 6.28, d = 60 + r() * 50, lx = Math.cos(a) * d, lz = Math.sin(a) * d;
      if (!free(lx, lz, 9) || villageLots(v).some((o) => Math.hypot(o.x - lx, o.z - lz) < 24)) continue;
      if (herd++ % 3 === 2) this.prop('hay', X + lx, Z + lz, i, 0xffffff, 0.85 + r() * 0.3);
      else this.critter('cow', X + lx, Z + lz, 'graze', { r: 4 });
    }
    this.flock('crow', X - 70, Z - 70, 6, 8, 'flock', { when: 'day' });
  }

  private farm(): void {
    const X = this.x0, Z = this.z0, r = this.rnd;
    let harvest = false;
    for (let q = 0; q < 4; q++) {
      const px = X + (q % 2) * 125 + 35 + r() * 55, pz = Z + Math.floor(q / 2) * 125 + 35 + r() * 55;
      let theme = (((this.cell.i * 3 + this.cell.j * 5 + q * 2 + (q >> 1)) % 7) + 7) % 7;
      if (theme === 0 && harvest) theme = 6;
      // kombajn nie wjeżdża do rzeki
      if (theme === 0) for (let x = X + 20; x <= X + 230 && theme === 0; x += 15) if (waterEdge(x, pz) < 10 || !this.free(x, pz, 1)) theme = 6;
      if (theme === 0) {
        harvest = true;
        this.cell.machines.push({ kind: 'harvester', x0: X + 30, z0: pz, x1: X + 220, z1: pz, speed: 1.6, k: r(), x: X + 30, z: pz, yaw: 0 });
        this.flock('stork', px, pz + 14, 3, 7, 'graze', { r: 5, when: 'day' });
        this.flock('crow', px - 20, pz - 16, 7, 8, 'flock', { when: 'day' });
      } else if (theme === 1) {
        for (let i = 0; i < 5; i++) this.prop('hay', px + (i % 3) * 7 + r() * 3, pz + Math.floor(i / 3) * 8 + r() * 3, r() * 6, 0xffffff, 0.85 + r() * 0.35);
        for (let i = 0; i < 3; i++) this.person(px - 4 + i * 3.2, pz - 4 + (i % 2) * 2, r() * 6, i === 2 ? CROWD_SIT_GROUND : CROWD_STAND, { when: 'day', tool: i < 2 ? 'shovel' : null, look: summerLook(r) });
        this.prop('churns', px - 6, pz - 1, 1.2);
        this.critter('dog', px + 2, pz - 7, 'graze', { r: 8 });
      } else if (theme === 2) {
        this.flock('cow', px, pz, 7, 16, 'graze', { r: 5 });
        this.person(px + 18, pz + 2, -1.6, CROWD_STAND, { when: 'long' });
        this.critter('dog', px + 16, pz + 4, 'graze', { r: 8 });
        for (let i = -3; i <= 3; i++) this.prop('fence', px + i * 3.1, pz - 21, 0);
      } else if (theme === 3) {
        this.prop('scarecrow', px, pz, r() * 6);
        this.flock('crow', px + 14, pz + 8, 10, 8, 'flock', { when: 'day' });
        this.flock('hare', px - 20, pz + 14, 3, 14, 'flee');
        this.prop('plough', px - 12, pz - 14, r() * 6);
      } else if (theme === 4) {
        this.flock('deer', px, pz, 3, 10, 'flee');
        this.flock('stork', px + 25, pz + 10, 2, 5, 'graze', { r: 6, when: 'day' });
        this.prop('hay', px - 18, pz - 12, 0);
        this.person(px - 15, pz - 10, 2, CROWD_SIT_GROUND, { when: 'day' });
      } else if (theme === 5) {
        for (let i = 0; i < 4; i++) this.person(px + i * 2.6, pz + (i % 2) * 1.5, r() * 6, i % 2 ? CROWD_SIT_GROUND : CROWD_STAND, { when: 'day', tool: i === 0 ? 'shovel' : null });
        for (let i = 0; i < 4; i++) this.prop('basket', px + i * 2.9 + 1, pz + 2);
        this.prop('crates', px - 4, pz);
        this.flock('goose', px - 14, pz - 8, 7, 4, 'graze', { r: 2, when: 'day' });
      } else {
        this.prop('well', px, pz, r() * 6);
        this.talk(px + 4, pz + 2, 2, 'day');
        this.flock('butterfly', px, pz, 5, 10, 'flutter', { when: 'day' });
        this.flock('crow', px, pz, 3, 20, 'soar', { when: 'day', r: 24 });
      }
      if (q === 0) this.cell.flies.push({ x: px, y: groundAt(px, pz), z: pz, k: r() });
    }
    // ruch po drogach polnych
    const road = Math.floor(X / 1000) * 1000 + 120;
    if (road >= X && road < X + CELL) {
      if (r() < 0.6) this.cell.machines.push({ kind: 'tractor', x0: road + 0.4, z0: Z + 5, x1: road + 0.4, z1: Z + 245, speed: 3, k: r(), x: road, z: Z, yaw: 0 });
      else this.walker(road, Z + 10, road, Z + 240, { bike: true, speed: 3.2, when: 'long' });
      this.walker(road - 1.6, Z + 40, road - 1.6, Z + 200, { when: 'long' });
    }
    if (Z % 1000 === 0 && [10, 70, 130, 190, 240].every((d) => roadEdge(X + d, Z) < 0)) this.walker(X + 10, Z + 1.5, X + 240, Z + 1.5, { bike: true, speed: 3.4, when: 'all' });
  }

  private forest(): void {
    const X = this.x0, Z = this.z0, r = this.rnd;
    for (let q = 0; q < 4; q++) {
      const x = X + (q % 2) * 125 + 30 + r() * 65, z = Z + Math.floor(q / 2) * 125 + 30 + r() * 65;
      const theme = Math.floor(r() * 8);
      const clear = this.free(x, z, 3) && roadEdge(x, z) > 4;
      if (seaTownGap(x, z) < 60) continue; // zwierzęta trzymają się z dala od miasteczka
      if (theme === 0 && clear) this.flock('deer', x, z, 3, 7, 'flee');
      else if (theme === 1) {
        this.flock('hare', x, z, 3, 8, 'flee');
        this.flock('butterfly', x, z, 4, 8, 'flutter', { when: 'day' });
      } else if (theme === 2) {
        this.critter('fox', x, z, 'flee', { r: 10 });
        this.flock('crow', x + 8, z, 5, 6, 'flock', { when: 'day' });
      } else if (theme === 3) this.flock('boar', x, z, 3, 5, 'flee');
      else if (theme === 4 && this.free(x + 2, z, 9)) {
        for (let i = 0; i < 2; i++) {
          this.person(x + i * 4, z + i * 1.5, r() * 6, i ? CROWD_STAND : CROWD_SIT_GROUND, { when: 'day', look: summerLook(r) });
          this.prop('basket', x + i * 4 + 0.6, z + i * 1.5 + 0.3);
        }
        for (let i = 0; i < 7; i++) this.prop('mushroom', x - 3 + r() * 10, z - 3 + r() * 8, r() * 6, 0xffffff, 1 + r());
        this.critter('dog', x + 2, z - 3, 'graze', { r: 6 });
      } else if (theme === 5 && clear) {
        this.prop('logs', x, z, r() * 3);
        this.person(x + 2.4, z + 1.5, -2, CROWD_STAND, { when: 'day', tool: 'shovel' });
        this.person(x - 2.4, z - 1, 1.4, CROWD_SIT_GROUND, { when: 'day' });
      } else {
        this.flock('crow', x, z, 4, 14, 'soar', { r: 22, when: 'day' });
        this.flock('butterfly', x, z, 3, 6, 'flutter', { when: 'day' });
      }
      if (q === 0) this.cell.flies.push({ x, y: groundAt(x, z), z, k: r() });
    }
    // przy drodze leśnej: ognisko, sągi drewna, ambona, rowerzysta
    for (let k = Math.floor((X - 370) / 1000); k <= Math.ceil((X + CELL - 230) / 1000); k++) {
      const pz = Z + 30 + r() * 190, px = dirtX(k, pz);
      if (px < X || px >= X + CELL) continue;
      const roll = r();
      if (roll < 0.35 && this.free(px + 5, pz, 2.5)) this.campfire(px + 5, pz);
      else if (roll < 0.6) {
        this.prop('logs', px - 4.6, pz, 0.05);
        this.person(px - 3.2, pz + 2.5, -2, CROWD_STAND, { when: 'day', tool: 'shovel' });
        this.person(px - 3.4, pz - 2.2, -1.4, CROWD_SIT_GROUND, { when: 'day' });
      } else if (roll < 0.75) this.prop('stand', px + 5, pz, -1.57);
      else if (roll < 0.9) this.prop('shrine', px + 4.2, pz, -1.57);
      this.walker(dirtX(k, Z + 5) + 0.7, Z + 5, dirtX(k, Z + 90) + 0.7, Z + 90, { bike: r() < 0.5, speed: 2.8, when: 'day' });
    }
  }

  private lake(l: { x: number; z: number; r: number }): void {
    const r = this.rnd;
    const n = Math.floor((Math.PI * 2 * l.r) / 22);
    // brzeg jest nieregularny: szukamy go na każdym promieniu, idąc od środka po dnie do linii wody
    const level = lakeSurface(l);
    const shoreAt = (sx: number, cz: number): number => {
      let d = l.r * 0.3;
      while (d < l.r * 1.6 && getTerrainHeight(l.x + sx * d, l.z + cz * d) < level) d += 3;
      for (d -= 3; getTerrainHeight(l.x + sx * d, l.z + cz * d) < level + 0.06 && d < l.r * 1.7; ) d += 0.25;
      return d;
    };
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const sx = Math.sin(a), cz = Math.cos(a);
      const shore = shoreAt(sx, cz);
      const x = l.x + sx * (shore + 0.5), z = l.z + cz * (shore + 0.5);
      if (!this.here(x, z)) continue;
      // prostopadle do brzegu, nie do środka jeziora
      const gx = getTerrainHeight(x + 2, z) - getTerrainHeight(x - 2, z), gz = getTerrainHeight(x, z + 2) - getTerrainHeight(x, z - 2);
      const toward = Math.hypot(gx, gz) > 0.02 ? Math.atan2(-gx, -gz) : a + Math.PI;
      this.prop('reeds', l.x + sx * (shore - 3) + cz * 4, l.z + cz * (shore - 3) - sx * 4, a, 0xffffff, 1 + r() * 0.6, level - 0.1);
      // od strony gracza najchętniej od południa i północy
      if (i % 4 === 0 || Math.abs(sx) < 0.04) this.angler(x, z, toward);
      if (i % 4 === 2) {
        const d = shore - 7 - r() * 8;
        this.flock(r() < 0.75 ? 'duck' : 'goose', l.x + sx * d, l.z + cz * d, 5, 3.5, 'swim', { y: level, r: 4 });
      }
      if (i % 9 === 3) this.critter('stork', l.x + sx * (shore + 6), l.z + cz * (shore + 6), 'graze', { r: 5, when: 'day' });
      this.cell.flies.push({ x, y: level, z, k: r() });
    }
    const fz = l.z + shoreAt(0, 1) + 10;
    if (this.here(l.x + 8, fz) && this.free(l.x + 8, fz, 2)) {
      this.campfire(l.x + 8, fz);
      this.critter('dog', l.x + 11, fz + 2, 'graze', { r: 4 });
      this.walker(l.x - 25, fz + 4, l.x + 30, fz + 4, { when: 'day' });
    }
  }

  private valley(): void {
    const r = this.rnd;
    const spot = (): [number, number] | null => {
      for (let t = 0; t < 30; t++) {
        const x = this.x0 + 20 + r() * 210, z = this.z0 + 20 + r() * 210;
        if (this.free(x, z, 5) && corridorDistance(x, z) > 9 && getTerrainHeight(x, z) > WATER_HEIGHTS[3] + 0.3) return [x, z];
      }
      return null;
    };
    for (let k = 0; k < 7; k++) {
      const s = spot();
      if (!s) continue;
      const [x, z] = s;
      const theme = (k + this.cell.i * 2 + this.cell.j + 14) % 7;
      if (theme === 0) { this.flock('cow', x, z, 4, 6, 'graze', { r: 3 }); this.person(x + 7, z + 2, -1.7, CROWD_STAND, { when: 'day' }); }
      else if (theme === 1) { this.flock('hen', x, z, 6, 3, 'graze', { r: 1.5, when: 'long' }); this.bench(x + 3, z - 2, -0.8, 2); }
      else if (theme === 2) { this.flock('goose', x, z, 5, 2.5, 'graze', { r: 2, when: 'day' }); this.kid(x + 4, z + 1); this.kid(x + 5.5, z + 2); }
      else if (theme === 3) { this.prop('hay', x, z, r() * 6); this.prop('hay', x + 4.5, z + 2, r() * 6, 0xffffff, 0.8); this.person(x - 2.6, z + 1, 1.6, CROWD_STAND, { when: 'day', tool: 'shovel' }); this.flock('crow', x + 8, z - 4, 5, 4, 'flock', { when: 'day' }); }
      else if (theme === 4) this.campfire(x, z, 'eve');
      else if (theme === 5) { this.talk(x, z, 3); this.critter('dog', x + 2, z + 2, 'graze', { r: 4 }); }
      else { this.flock('butterfly', x, z, 5, 8, 'flutter', { when: 'day' }); this.flock('hare', x, z, 2, 6, 'flee'); this.critter('cat', x + 3, z, 'idle'); }
      this.cell.flies.push({ x, y: groundAt(x, z), z, k: r() });
    }
    this.flock('crow', this.x0 + 125, this.z0 + 125, 3, 50, 'soar', { r: 40, when: 'day' });
  }

  private mountain(): void {
    const r = this.rnd;
    let n = 0;
    for (let i = 4; i < MOUNTAIN_ROAD.length - 8; i++) {
      const p = MOUNTAIN_ROAD[i];
      if (!this.here(p.x, p.z) || Math.floor(p.s / 70) === Math.floor(MOUNTAIN_ROAD[i - 1].s / 70)) continue;
      const q = MOUNTAIN_ROAD[i + 2];
      const len = Math.hypot(q.x - p.x, q.z - p.z) || 1;
      const nx = -(q.z - p.z) / len, nz = (q.x - p.x) / len;
      const hiker = (): CrowdLook => ({ ...summerLook(r), legs: 2, sleeves: 2, hasHat: true });
      const k = n++ % 4;
      if (k === 0 || k === 2) {
        const off = k === 0 ? 2.4 : -2.4;
        for (let h = 0; h < 2; h++) this.walker(p.x + nx * off + (q.x - p.x) * h * 0.2, p.z + nz * off + (q.z - p.z) * h * 0.2, q.x + nx * off, q.z + nz * off, { look: hiker(), speed: 0.7, when: 'day', wet: 'stay' });
      } else if (k === 1) {
        const x = p.x + nx * 4.5, z = p.z + nz * 4.5;
        this.person(x, z, Math.atan2(-nx, -nz), CROWD_SIT_GROUND, { look: hiker(), when: 'day' });
        this.person(x + 1.2, z + 0.4, Math.atan2(-nx, -nz), CROWD_STAND, { look: hiker(), when: 'day' });
        this.prop('basket', x - 0.7, z);
      } else {
        for (let c = 0; c < 3; c++) this.critter('chamois', p.x + nx * (14 + c * 3) + r() * 4, p.z + nz * (14 + c * 3) + r() * 4, 'flee', { r: 3 });
      }
      if (n % 3 === 0) this.flock('raven', p.x, p.z, 3, 12, 'soar', { r: 22, y: p.y + 6 });
    }
    const h = MOUNTAIN_TRAILHEAD;
    if (this.here(h.x, h.z)) {
      const trip = (): CrowdLook => ({ ...summerLook(r), legs: 2, sleeves: 2, hasHat: true });
      this.prop('bench', h.x - 5, h.z + 9, Math.PI);
      this.prop('board', h.x - 9, h.z + 8, Math.PI);
      this.sign(7, h.x - 9, groundAt(h.x - 9, h.z + 8) + 1.45, h.z + 7.95, Math.PI, 1.6);
      for (let i = 0; i < 5; i++) this.person(h.x - 8 + i * 1.1, h.z + 6 + (i % 2) * 0.9, r() * 6, i === 4 ? CROWD_WAVE : CROWD_STAND, { look: trip(), when: 'day' });
      this.person(h.x - 5.3, h.z + 8.9, Math.PI, CROWD_SIT, { look: trip(), when: 'day' });
      this.critter('dog', h.x - 3, h.z + 5, 'graze', { r: 3 });
      this.flock('crow', h.x, h.z, 6, 20, 'soar', { r: 20, when: 'day' });
    }
    if (this.here(MOUNTAIN_SHELTER.x, MOUNTAIN_SHELTER.z)) {
      for (let i = 0; i < 4; i++) this.person(MOUNTAIN_SHELTER.x + 6 + (i % 2) * 1.4, MOUNTAIN_SHELTER.z + 4 + i * 0.9, r() * 6, i < 2 ? CROWD_SIT_GROUND : CROWD_STAND, { look: summerLook(r), when: 'long', y: MOUNTAIN_SHELTER.y });
      this.flock('raven', MOUNTAIN_SUMMIT.x, MOUNTAIN_SUMMIT.z, 6, 10, 'soar', { r: 40, y: MOUNTAIN_SUMMIT.y + 14 });
    }
  }

  /** Drobiazgi przy drogach poza miastem: kapliczki, PKS, słupy, stogi, porzucone maszyny. */
  private roadside(): void {
    const r = this.rnd;
    const detail = (x: number, z: number, yaw: number, roll: number): void => {
      if (!this.free(x, z, 3)) return;
      const fx = Math.sin(yaw), fz = Math.cos(yaw), rx = fz, rz = -fx;
      switch (roll % 6) {
        case 0:
          this.prop('shrine', x, z, yaw);
          this.person(x + fx * 1.9, z + fz * 1.9, yaw + Math.PI, CROWD_STAND, { when: 'day' });
          break;
        case 1:
          this.prop('shelter', x, z, yaw);
          this.sign(PKS, x + fx * 0.75, groundAt(x, z) + 2.6, z + fz * 0.75, yaw, 1.3);
          this.person(x - fx * 0.32 + rx * 0.4, z - fz * 0.32 + rz * 0.4, yaw, CROWD_SIT, { wet: 'stay' });
          this.person(x + fx * 0.8 - rx, z + fz * 0.8 - rz, yaw + 0.3, CROWD_STAND, { when: 'all' });
          this.person(x + fx * 0.7 + rx, z + fz * 0.7 + rz, yaw - 0.4, CROWD_WAVE, { when: 'day' });
          break;
        case 2:
          for (let i = 0; i < 3; i++) this.prop('hay', x + rx * i * 5 - fx * (i % 2) * 4, z + rz * i * 5 - fz * (i % 2) * 4, i, 0xffffff, 0.8 + r() * 0.35);
          this.flock('crow', x + rx * 6, z + rz * 6, 5, 4, 'flock', { when: 'day' });
          break;
        case 3:
          this.prop('plough', x, z, r() * 6);
          this.prop('well', x + rx * 5, z + rz * 5, yaw);
          this.critter('cat', x + rx * 3.5, z + rz * 3.5, 'idle');
          break;
        case 4:
          for (let i = -2; i <= 2; i++) this.prop('fence', x + rx * i * 3.1 + fx, z + rz * i * 3.1 + fz, yaw);
          this.flock('cow', x - fx * 9, z - fz * 9, 4, 5, 'graze', { r: 3 });
          break;
        default:
          this.prop('churns', x, z, yaw);
          this.person(x + fx * 1.2, z + fz * 1.2, yaw + Math.PI, CROWD_STAND, { when: 'day' });
          this.walker(x + fx * 2 - rx * 20, z + fz * 2 - rz * 20, x + fx * 2 + rx * 40, z + fz * 2 + rz * 40, { bike: true, speed: 3.2, when: 'long' });
      }
    };
    const along = (ax: number, az: number, bx: number, bz: number, off: number, step: number, poles: boolean): void => {
      const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
      if (len < 1) return;
      const ux = dx / len, uz = dz / len;
      for (let s = step / 2; s < len; s += step) {
        const idx = Math.floor(s / step);
        const side = idx % 2 ? 1 : -1;
        const x = ax + ux * s - uz * off * side, z = az + uz * s + ux * off * side;
        if (this.here(x, z)) detail(x, z, Math.atan2(uz * side, -ux * side), idx + Math.floor(Math.abs(ax + az) / 97));
      }
      if (!poles) return;
      for (let s = 20; s < len; s += 45) {
        const x = ax + ux * s - uz * (off - 3), z = az + uz * s + ux * (off - 3);
        if (this.here(x, z) && this.free(x, z, 0.4)) this.prop('pole', x, z, Math.atan2(ux, uz));
      }
    };
    // po zewnętrznej stronie obwodnicy
    let run = 0, next = 60;
    for (let i = 1; i < CITY_RING.length; i++) {
      const [ax, az] = CITY_RING[i - 1], [bx, bz] = CITY_RING[i];
      const len = Math.hypot(bx - ax, bz - az) || 1;
      for (; next <= run + len; next += 120) {
        const dx = (bx - ax) / len, dz = (bz - az) / len;
        const x = ax + dx * (next - run) + dz * 22, z = az + dz * (next - run) - dx * 22;
        if (this.here(x, z) && offRoad(x, z, 6) && cityOpen(x, z, 3)) detail(x, z, Math.atan2(-dz, dx), Math.floor(next / 120));
      }
      run += len;
    }
    for (const road of CAPITAL_LINK_ROADS) for (let i = 1; i < road.length; i++) if (road[i - 1][0] > 250) along(road[i - 1][0], road[i - 1][1], road[i][0], road[i][1], 13, 110, true);
    for (let i = 1; i < SEA_ROAD.length; i++) along(SEA_ROAD[i - 1][0], SEA_ROAD[i - 1][1], SEA_ROAD[i][0], SEA_ROAD[i][1], 12, 160, true);
  }

  /** Ludzie i zwierzęta w nowych miejscach oraz na drogach polnych; bez obiektów. */
  private wildPlace(p: WildPlace): void {
    const r = this.rnd;
    const around = (i: number, d: number): [number, number] => {
      for (let k = 0; k < 8; k++) {
        const a = i * 2.4 + k * 0.8, x = p.x + Math.sin(a) * (d + k * 4), z = p.z + Math.cos(a) * (d + k * 4);
        if (this.free(x, z, 1.5) && !inWater(x, z)) return [x, z];
      }
      return [p.x + d, p.z + d];
    };
    const busy = p.kind === 'zdroj' || p.kind === 'osrodek' || p.kind === 'skansen' || p.kind === 'klasztor' || p.kind === 'zamek' || p.kind === 'wieza';
    for (let i = 0; i < (busy ? 5 : 3); i++) {
      const [x, z] = around(i, Math.min(p.r * 0.5, 45));
      if (i % 3 === 2) this.walker(x, z, x + 14, z + 6, { when: 'day', look: busy ? summerLook(r) : cityLook(r) });
      else this.talk(x, z, 2, 'day');
    }
    const [ax, az] = around(7, Math.min(p.r * 0.8, 70));
    if (p.kind === 'pgr') { this.flock('cow', ax, az, 10, 16, 'graze', { r: 5 }); this.flock('hen', p.x + 20, p.z + 20, 8, 5, 'graze', { r: 2 }); }
    else if (p.kind === 'skansen') { this.flock('goose', ax, az, 7, 5, 'graze', { r: 2 }); this.flock('hen', ax + 9, az, 6, 4, 'graze', { r: 2 }); }
    else if (p.kind === 'kamieniolom' || p.kind === 'maszt' || p.kind === 'radioteleskop' || p.kind === 'kurhany') this.flock('raven', p.x, p.z, 6, 20, 'soar', { r: 40 });
    else this.flock('deer', ax, az, 3, 8, 'flee');
    // dyżurna emisji pali przed wejściem także w nocy: u niej zaczyna się finał
    if (p.kind === 'maszt') this.person(MAST.x, MAST.z, 0, CROWD_STAND, { look: { ...cityLook(r), female: true, top: 0x4a5a6a, legs: 3, sleeves: 2, hasHat: false }, when: 'all', wet: 'stay' });
    this.critter('dog', ax - 4, az + 3, 'graze', { r: 6 });
    this.flock('butterfly', ax, az, 4, 10, 'flutter', { when: 'day' });
  }

  private wild(): void {
    for (const p of WILD_PLACES) if (this.here(p.x, p.z)) this.wildPlace(p);
    for (const road of WILD_ROADS) {
      if (road.kind !== 'polna') continue;
      for (let i = 1; i < road.pts.length; i++) {
        const [ax, az] = road.pts[i - 1], [bx, bz] = road.pts[i];
        const len = Math.hypot(bx - ax, bz - az);
        for (let s = 80; s < len - 60; s += 260) {
          const x = ax + ((bx - ax) * s) / len, z = az + ((bz - az) * s) / len;
          if (this.here(x, z)) this.walker(x, z, x + ((bx - ax) * 60) / len, z + ((bz - az) * 60) / len, { bike: this.rnd() < 0.6, speed: 2.8, when: 'long' });
        }
      }
    }
  }

  build(): Cell {
    const mx = this.x0 + CELL / 2, mz = this.z0 + CELL / 2;
    if (Math.abs(mx) > HALF || Math.abs(mz) > HALF || inAirport(mx, mz)) return this.cell;
    const city = inCity(mx, mz);
    this.services();
    if (city) {
      this.plaza();
      this.city();
      return this.cell;
    }
    const lake = PROVINCE_LAKES.find((l) => Math.hypot(mx - l.x, mz - l.z) < l.r + CELL * 0.75);
    if (lake) this.lake(lake);
    for (const v of PROVINCE_VILLAGES) if (this.here(v.x, v.z)) this.village(v);
    const M = MOUNTAIN_BOUNDS;
    if (Math.abs(mx) < 1400 && Math.abs(mz) < 1400) this.valley();
    else if (mx > M.minX && mx < M.maxX && mz > M.minZ && mz < M.maxZ) this.mountain();
    else if (mx > FARM.minX && mx < FARM.maxX && mz > FARM.minZ && mz < FARM.maxZ) this.farm();
    else if (!(Math.abs(mx - 10) < 240 && mz >= -2620 && mz <= -545) && !PROVINCE_VILLAGES.some((v) => Math.hypot(mx - v.x, mz - v.z) < 200) && !(lake && Math.hypot(mx - lake.x, mz - lake.z) < lake.r)) this.forest();
    this.roadside();
    this.wild();
    return this.cell;
  }
}

export function buildCell(i: number, j: number, world: CollisionWorld): Cell {
  const cell = new Scene(i, j, world).build();
  // w mieście nic nie może stać w bryle z CityArchitecture ani na jezdni
  const solid = (x: number, z: number): boolean => inCity(x, z) && !cityOpen(x, z, 0.3) && !CAPITAL_SERVICE_SPOTS.some((s) => Math.abs(s.x - x) < 34 && Math.abs(s.z - z) < 34) && !(x > CITY_PLAZA.x0 && x < CITY_PLAZA.x1 && z > CITY_PLAZA.z0 && z < CITY_PLAZA.z1);
  const blocked = (x: number, z: number): boolean => solid(x, z) || !offRoad(x, z, 0.2);
  cell.persons = cell.persons.filter((p) => (p.speed > 0 ? !solid(p.x, p.z) && !solid(p.x1, p.z1) && !solid((p.x + p.x1) / 2, (p.z + p.z1) / 2) : !blocked(p.x, p.z) && !reserved(p.x, p.z)));
  const gone: Prop[] = [];
  cell.props = cell.props.filter((p) => {
    const ok = !reserved(p.x, p.z) && !blocked(p.x, p.z);
    if (!ok) gone.push(p);
    return ok;
  });
  if (gone.length) {
    // razem ze straganem znika jego tablica i obsługa, a z ławką ci, co na niej siedzą
    const lost = (x: number, z: number, r: number, kind?: (k: PropKind) => boolean): boolean => {
      const by = (p: Prop): boolean => (!kind || kind(p.kind)) && Math.hypot(p.x - x, p.z - z) < r;
      return gone.some(by) && !cell.props.some(by);
    };
    cell.signs = cell.signs.filter((q) => !lost(q.x, q.z, 2.1));
    cell.persons = cell.persons.filter((p) => p.speed > 0 || !(p.mode === CROWD_SIT ? lost(p.x, p.z, 0.95) : lost(p.x, p.z, 1.6, (k) => k === 'stall' || k === 'chess')));
  }
  // zwierzę nie stoi w stodole ani w płocie, a jego wybieg kończy się przed ścianą
  const walled = (x: number, z: number): boolean => world.overlaps(x, z, 0.35, GROUND);
  const airborne = (b: string): boolean => b === 'soar' || b === 'flutter' || b === 'swim';
  cell.critters = cell.critters.filter((c) => !blocked(c.x, c.z) && (airborne(c.beh) || !walled(c.x, c.z)));
  for (const c of cell.critters) {
    if (airborne(c.beh) || !(c.r > 0.6)) continue;
    const clear = (r: number): boolean => { for (let q = 0; q < 8; q++) if (walled(c.x + Math.sin(q * 0.785) * r, c.z + Math.cos(q * 0.785) * r)) return false; return true; };
    while (c.r > 0.6 && !(clear(c.r) && clear(c.r * 0.5))) c.r *= 0.7;
  }
  if (inWild((i + 0.5) * CELL, (j + 0.5) * CELL)) {
    cell.props = cell.props.filter((p) => p.kind === 'basket' || p.kind === 'rod' || p.kind === 'stool');
    cell.signs.length = cell.flames.length = cell.smoke.length = 0;
    cell.persons = cell.persons.filter((p) => !inWater(p.x, p.z) && p.mode !== CROWD_SIT);
    cell.critters = cell.critters.filter((c) => c.beh === 'swim' || c.beh === 'soar' || !inWater(c.x, c.z));
  }
  return cell;
}
