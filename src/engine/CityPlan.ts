/**
 * CityPlan.ts — deterministyczny plan zabudowy Solnogrodu (bez THREE).
 *
 * Dwa etapy: (1) raz dla całego miasta — budowle orientacyjne, narożniki i pierzeje
 * wzdłuż ulic z `data/cityStreets`; (2) leniwie dla komórki 250 m — wnętrza kwartałów.
 * Z planu korzystają: geometria miasta, kolizje, `cityFootprints` i test dostępności.
 */

import { B, TYPES, type P, type Part, type TypeFn, type TypeName, type V2 } from './CityTypes';
import * as story from '../data/capitalStory';
import { CAPITAL_LINK_ROADS } from '../data/linkRoads';
import { AIRPORT_MAP } from '../data/airport';
import { SEA_ROAD } from './SeaBuilder';
import { MASSIF_ROADS } from '../data/massif';
import { massifRoadXZ } from './massifTerrain';
import { roadAxis, thin } from './wildTerrain';
import { WILD_ROADS } from '../data/wildlands';
import { REAL_ESTATE_LIST } from '../data/agriBusiness';
import {
  CITY_AREAS, CITY_KEEPS, CITY_LANDMARKS, CITY_OUTLINE, CITY_RAIL, CITY_RIVER, CITY_SQUARES, CITY_STREETS, onRail, onRondo,
  cityAreaAt, nearestStreet, type CityArea, type CityStreet,
} from '../data/cityStreets';

export const BLOCK = 250;

/** Prostokąt kolizji: obrys osiowy, a dla brył obróconych także oś i połowy boków. */
export interface CityRect { x0: number; x1: number; z0: number; z1: number; ux?: number; uz?: number; hx?: number; hz?: number }
export interface CityItem { type: TypeName; x: number; z: number; yaw: number; p: P; seed: number; top: number }
export interface BlockPlan {
  style: string;
  district: string;
  items: CityItem[];
  rects: CityRect[];
  kiosk: V2 | null;
  playground: V2 | null;
  parked: Array<[number, number, number]>;
  walks: Array<[number, number, number, number]>;
  trees: number;
}

function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const hash = (a: number, b: number, salt = 0): number => {
  let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(salt + 7, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
};
const PI = Math.PI;

// ── punkty, które muszą zostać wolne ──

interface Keep { x: number; z: number; r: number }
let keeps: Keep[] | null = null;
const keepCells = new Map<number, Keep[]>();
const KCELL = 100;
const kkey = (i: number, j: number): number => i * 100003 + j;

/** Wszystkie współrzędne fabularne i usługowe leżące w mieście. */
export function cityKeepPoints(): ReadonlyArray<Keep> {
  if (keeps) return keeps;
  keeps = CITY_KEEPS.map(([x, z, r]) => ({ x, z, r }));
  const seen = new Set<object>();
  const walk = (v: unknown): void => {
    if (!v || typeof v !== 'object' || seen.has(v)) return;
    seen.add(v);
    const o = v as { x?: unknown; z?: unknown };
    if (typeof o.x === 'number' && typeof o.z === 'number' && o.x > 1400 && o.x < 11600 && o.z > -7600 && o.z < 3000) keeps!.push({ x: o.x, z: o.z, r: 5 });
    for (const c of Object.values(v)) walk(c);
  };
  walk(Object.values(story).filter((v) => typeof v === 'object'));
  walk(REAL_ESTATE_LIST);
  for (const k of keeps) {
    for (let i = Math.floor((k.x - k.r) / KCELL); i <= Math.floor((k.x + k.r) / KCELL); i++) {
      for (let j = Math.floor((k.z - k.r) / KCELL); j <= Math.floor((k.z + k.r) / KCELL); j++) {
        const list = keepCells.get(kkey(i, j));
        if (list) list.push(k);
        else keepCells.set(kkey(i, j), [k]);
      }
    }
  }
  return keeps;
}

// ── zajętość terenu: obrócone prostokąty w siatce ──

interface Obb { x: number; z: number; ux: number; uz: number; hx: number; hz: number }
const OCELL = 48;
const occ = new Map<number, Obb[]>();

function obb(x: number, z: number, yaw: number, w: number, d: number): Obb {
  return { x, z, ux: Math.cos(yaw), uz: -Math.sin(yaw), hx: w / 2, hz: d / 2 };
}
const extX = (b: Obb): number => Math.abs(b.ux) * b.hx + Math.abs(b.uz) * b.hz;
const extZ = (b: Obb): number => Math.abs(b.uz) * b.hx + Math.abs(b.ux) * b.hz;

function occupy(b: Obb): void {
  for (let i = Math.floor((b.x - extX(b)) / OCELL); i <= Math.floor((b.x + extX(b)) / OCELL); i++) {
    for (let j = Math.floor((b.z - extZ(b)) / OCELL); j <= Math.floor((b.z + extZ(b)) / OCELL); j++) {
      const list = occ.get(kkey(i, j));
      if (list) list.push(b);
      else occ.set(kkey(i, j), [b]);
    }
  }
}

function overlaps(a: Obb, b: Obb, gap: number): boolean {
  const dx = b.x - a.x, dz = b.z - a.z;
  const c = Math.abs(a.ux * b.ux + a.uz * b.uz), s = Math.abs(a.ux * b.uz - a.uz * b.ux);
  return (
    Math.abs(dx * a.ux + dz * a.uz) < a.hx + b.hx * c + b.hz * s + gap &&
    Math.abs(-dx * a.uz + dz * a.ux) < a.hz + b.hx * s + b.hz * c + gap &&
    Math.abs(dx * b.ux + dz * b.uz) < b.hx + a.hx * c + a.hz * s + gap &&
    Math.abs(-dx * b.uz + dz * b.ux) < b.hz + a.hx * s + a.hz * c + gap
  );
}

/** Odległość punktu od prostokąta (0 w środku). */
function obbDist(b: Obb, x: number, z: number): number {
  const dx = x - b.x, dz = z - b.z;
  return Math.hypot(Math.max(Math.abs(dx * b.ux + dz * b.uz) - b.hx, 0), Math.max(Math.abs(-dx * b.uz + dz * b.ux) - b.hz, 0));
}

const squares = CITY_SQUARES;
const parks = CITY_AREAS.filter((a) => a.style === 'park');

// szybkie „czy tu jest jezdnia, rzeka albo tor”: drobna siatka z odcinkami już poszerzonymi
interface Seg { ax: number; az: number; dx: number; dz: number; half: number; road: boolean }
const LCELL = 32;
let lanes: Map<number, Seg[]> | null = null;
function laneGrid(): Map<number, Seg[]> {
  if (lanes) return lanes;
  const grid = (lanes = new Map());
  const add = (pts: ReadonlyArray<V2>, half: number, road = true): void => {
    for (let k = 1; k < pts.length; k++) {
      const [ax, az] = pts[k - 1], [bx, bz] = pts[k];
      const seg = { ax, az, dx: bx - ax, dz: bz - az, half, road };
      for (let i = Math.floor((Math.min(ax, bx) - half - 2) / LCELL); i <= Math.floor((Math.max(ax, bx) + half + 2) / LCELL); i++) {
        for (let j = Math.floor((Math.min(az, bz) - half - 2) / LCELL); j <= Math.floor((Math.max(az, bz) + half + 2) / LCELL); j++) {
          const list = grid.get(kkey(i, j));
          if (list) list.push(seg);
          else grid.set(kkey(i, j), [seg]);
        }
      }
    }
  };
  for (const s of CITY_STREETS) add(s.pts, s.width / 2);
  // rondo to jezdnia po sam krawężnik, nie tylko osie dochodzących ulic
  for (const q of CITY_SQUARES) if (q.kind === 'rondo') add([[q.x, q.z], [q.x, q.z]], q.r);
  add(CITY_RIVER.pts, CITY_RIVER.width / 2 + 8, false);
  add(CITY_RAIL, 8, false);
  // drogi zamiejskie: pas wolny na pół jezdni i 4 m pobocza
  for (const r of WILD_ROADS) add(roadAxis(r.id), (r.kind === 'szosa' ? 9 : 5) / 2 + 4);
  for (const r of MASSIF_ROADS) add(thin(massifRoadXZ(r.pts)), 7.2 / 2 + 4);
  add(AIRPORT_MAP.road, 9 / 2 + 3);
  add(SEA_ROAD.map(([x, z]): V2 => [x, z]), 5.4 + 4);
  for (const pts of CAPITAL_LINK_ROADS) add(pts.map(([x, z]): V2 => [x, z]), 6.4 + 4);
  // zjazd z obwodnicy do gospodarstwa „Złoty Kłos”
  add([[6120, 2300], [6120, 2800]], 3.4 + 2);
  return grid;
}

/** Czy punkt leży na jezdni (także na skrzyżowaniu z inną ulicą albo na łączniku do A-47). */
export const onRoadway = (x: number, z: number, clear: number): boolean => onLane(x, z, clear, true);

/** Czy punkt leży bliżej niż `clear` od krawędzi jezdni, nabrzeża lub toru. */
function onLane(x: number, z: number, clear: number, roadOnly = false): boolean {
  const list = laneGrid().get(kkey(Math.floor(x / LCELL), Math.floor(z / LCELL)));
  if (!list) return false;
  for (const s of list) {
    if (roadOnly && !s.road) continue;
    const l2 = s.dx * s.dx + s.dz * s.dz || 1;
    let t = ((x - s.ax) * s.dx + (z - s.az) * s.dz) / l2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const ex = x - s.ax - s.dx * t, ez = z - s.az - s.dz * t, d = s.half + clear;
    if (ex * ex + ez * ez < d * d) return true;
  }
  return false;
}

/** Czy w obrysie prostokąta (z zapasem) jest wolno. `clear` = odstęp od krawędzi jezdni. */
function free(b: Obb, gap: number, clear: number): boolean {
  const ex = extX(b) + gap, ez = extZ(b) + gap;
  const R = Math.hypot(b.hx, b.hz);
  for (let i = Math.floor((b.x - ex) / OCELL); i <= Math.floor((b.x + ex) / OCELL); i++) {
    for (let j = Math.floor((b.z - ez) / OCELL); j <= Math.floor((b.z + ez) / OCELL); j++) {
      const list = occ.get(kkey(i, j));
      if (list) for (const q of list) if (overlaps(b, q, gap)) return false;
    }
  }
  for (let i = Math.floor((b.x - R) / KCELL); i <= Math.floor((b.x + R) / KCELL); i++) {
    for (let j = Math.floor((b.z - R) / KCELL); j <= Math.floor((b.z + R) / KCELL); j++) {
      const list = keepCells.get(kkey(i, j));
      if (list) for (const k of list) if (obbDist(b, k.x, k.z) < k.r) return false;
    }
  }
  for (const q of squares) if (obbDist(b, q.x, q.z) < q.r) return false;
  // próbki na obwodzie i w środku: ulice, rzeka, tory
  const nx = Math.max(1, Math.ceil(b.hx / 3)), nz = Math.max(1, Math.ceil(b.hz / 3));
  // w dużych bryłach sprawdzamy też wnętrze, żeby nie przeciął ich wąski zaułek
  const inner = Math.min(b.hx, b.hz) > 7;
  for (let i = -nx; i <= nx; i++) {
    for (let j = -nz; j <= nz; j++) {
      if (!inner && Math.abs(i) !== nx && Math.abs(j) !== nz && (i !== 0 || j !== 0)) continue;
      const lx = (i / nx) * b.hx, lz = (j / nz) * b.hz;
      if (onLane(b.x + lx * b.ux - lz * b.uz, b.z + lx * b.uz + lz * b.ux, clear)) return false;
    }
  }
  return true;
}

function lineDist(x: number, z: number, pts: ReadonlyArray<V2>): number {
  let best = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1];
    const dx = pts[i][0] - ax, dz = pts[i][1] - az;
    if (Math.abs(x - ax) > 140 || Math.abs(z - az) > 140) continue;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return best;
}
const riverDist = (x: number, z: number): number => lineDist(x, z, CITY_RIVER.pts);

/** Dzielnica w punkcie, z pamięcią podręczną co 24 m. */
const areaCache = new Map<number, CityArea | null>();
function areaAt(x: number, z: number): CityArea | null {
  const k = kkey(Math.floor(x / 24), Math.floor(z / 24));
  let a = areaCache.get(k);
  if (a === undefined) areaCache.set(k, (a = cityAreaAt(x, z)));
  return a;
}

// ── zestawy zabudowy ──

/** [typ, szerokość, głębokość, parametry] */
type Spec = readonly [TypeName, number, number, P?];

const OLD: Spec[] = [
  ['kamienica', 16, 13, { w: 16, d: 13 }], ['kamienica', 19, 13, { w: 19, d: 13 }], ['kamienica', 14, 12, { w: 14, d: 12, n: 3 }], ['secesja', 19, 13, { w: 19, d: 13 }],
  ['mansarda', 23, 13, { w: 23, d: 13 }], ['waska', 9, 12, { w: 9, d: 12 }], ['waska', 11, 12, { w: 11, d: 12 }], ['bramaPrzelotowa', 20, 12, { w: 20, d: 12 }],
];
const CENTRE: Spec[] = [
  ['palacUrzedowy', 56, 18, { w: 56, d: 18 }], ['palacUrzedowy', 44, 18, { w: 44, d: 18 }], ['mansarda', 30, 14, { w: 30, d: 14 }], ['secesja', 24, 14, { w: 24, d: 14 }],
  ['kamienica', 24, 14, { w: 24, d: 14, n: 6 }], ['mansarda', 24, 13, { w: 24, d: 13 }], ['pawilon', 24, 12, { w: 24, d: 12 }], ['domTowarowy', 46, 26, { w: 46, d: 26, n: 4 }],
];
const SHOPPING: Spec[] = [
  ['pawilon', 22, 11, { w: 22, d: 11 }], ['pawilon', 30, 12, { w: 30, d: 12 }], ['pawilon', 16, 10, { w: 16, d: 9 }], ['domTowarowy', 60, 30, { w: 60, d: 30, n: 3 }],
  ['domTowarowy', 44, 26, { w: 44, d: 26, n: 4, word: 'MODA POLSKA' }], ['pasaz', 50, 14, { w: 50, d: 12 }], ['kino', 40, 28], ['rotunda', 20, 20, { w: 18 }],
  ['biurowiecSzklo', 39, 30, { n: 13, word: 'PKO' }], ['parkingowiec', 70, 37, { w: 56, d: 36 }],
];
const INDUSTRIAL: Spec[] = [
  ['mur', 24, 1, { w: 24 }], ['mur', 30, 1, { w: 30 }], ['mur', 18, 1, { w: 18 }], ['mur', 24, 1, { w: 24 }], ['garaze', 16, 6, { n: 5 }], ['oficyna', 20, 10, { w: 20, d: 10 }], ['warsztat', 18, 13],
];
const ESTATE_EDGE: Spec[] = [
  ['pawilon', 22, 11, { w: 22, d: 11 }], ['pawilon', 30, 12, { w: 30, d: 12 }], ['garaze', 20, 6, { n: 6 }], ['trafostacja', 6, 5], ['przedszkole', 32, 22], ['kiosk', 6, 4],
];
const VILLAS: Spec[] = [['willaOgrod', 18, 16, { w: 10 }], ['willaOgrod', 19, 17, { w: 11 }], ['domOgrod', 22, 15, { w: 12, d: 8 }]];
const COTTAGES: Spec[] = [['domOgrod', 19, 15, { w: 9, d: 7 }], ['domOgrod', 22, 15, { w: 12, d: 9 }], ['domSpadzisty', 16, 13, { w: 11, d: 8 }]];
const ROWS: Spec[] = [['szeregowka', 26, 11, { n: 4 }], ['szeregowka', 33, 11, { n: 5 }], ['szeregowka', 39, 11, { n: 6 }]];
const FLATS: Spec[] = [['mrowkowiec', 44, 18, { w: 44, n: 4 }], ['mrowkowiec', 58, 18, { w: 58, n: 5 }], ['kamienica', 30, 11, { w: 30, d: 11, n: 3, word: 'SPOŁEM' }], ['garaze', 20, 6, { n: 6 }]];
const WORKS: Spec[] = [['warsztat', 18, 13], ['warsztat', 18, 13], ['domOgrod', 19, 15, { w: 9, d: 7 }], ['garaze', 26, 6, { n: 8 }], ['halaSzedowa', 34, 22, { w: 34, d: 22 }]];
const ALLOT: Spec[] = [['altanka', 9, 10]];
/** charakter przedmieścia w kratach ~700 m */
const SUBURB_KINDS: Spec[][] = [VILLAS, ROWS, COTTAGES, FLATS, VILLAS, COTTAGES, WORKS, ROWS];
const suburbKind = (x: number, z: number): Spec[] => SUBURB_KINDS[hash(Math.floor((x + z * 0.31) / 720), Math.floor((z - x * 0.27) / 690), 5) % SUBURB_KINDS.length];

interface Front { specs: Spec[]; walk: number; gap: number; spread: number }

function frontFor(a: CityArea, x: number, z: number, s: CityStreet): Front | null {
  const big = s.kind === 'aleja';
  switch (a.style) {
    case 'oldtown': return { specs: OLD, walk: s.kind === 'uliczka' ? 1.6 : 2.6, gap: 0.2, spread: 0 };
    case 'center': return { specs: big || s.kind === 'ulica' ? CENTRE : OLD, walk: 4, gap: 1.5, spread: 5 };
    case 'commerce': return { specs: SHOPPING, walk: 6, gap: 5, spread: 12 };
    case 'industry': return { specs: INDUSTRIAL, walk: 3, gap: 0.6, spread: 3 };
    case 'blocks': return { specs: ESTATE_EDGE, walk: 4, gap: 14, spread: 30 };
    case 'allotments': return { specs: ALLOT, walk: 1.5, gap: 0.5, spread: 1 };
    case 'suburb': {
      const specs = suburbKind(x, z);
      return { specs, walk: 2.6, gap: specs === ROWS ? 4 : specs === VILLAS ? 1 : 3, spread: specs === FLATS ? 14 : 3 };
    }
    default: return null;
  }
}

// ── etap globalny ──

interface Lot { type: TypeName; p: P; x: number; z: number; yaw: number; seed: number; force?: boolean }
const lots = new Map<number, Lot[]>();
const cellOf = (x: number, z: number): number => (Math.floor(x / BLOCK) + 512) * 1024 + (Math.floor(z / BLOCK) + 512);

function addLot(type: TypeName, x: number, z: number, yaw: number, p: P = {}, box?: Obb): void {
  const lot: Lot = { type, p, x, z, yaw, seed: hash(Math.round(x * 4), Math.round(z * 4), 3) };
  const key = cellOf(x, z);
  const list = lots.get(key);
  if (list) list.push(lot);
  else lots.set(key, [lot]);
  if (box) occupy(box);
}

/** Próbuje postawić bryłę; `w`, `d` to jej obrys. */
function place(spec: Spec, x: number, z: number, yaw: number, gap: number, clear = 1.2): boolean {
  const [type, w, d, p] = spec;
  const box = obb(x, z, yaw, w, d);
  if (!free(box, gap, clear)) return false;
  addLot(type, x, z, yaw, p, box);
  return true;
}

/** Stawia bryłę w układzie obróconym wokół (cx, cz). */
function around(cx: number, cz: number, yaw: number, type: TypeName, lx: number, lz: number, turn = 0, p: P = {}): void {
  const x = cx + lx * Math.cos(yaw) + lz * Math.sin(yaw), z = cz - lx * Math.sin(yaw) + lz * Math.cos(yaw);
  addLot(type, x, z, yaw + turn, p);
}

const LANDMARK_SETS: Record<string, (x: number, z: number, a: number) => void> = {
  palacSoli: (x, z, a) => around(x, z, a, 'palacSoli', 0, 0),
  bliznieta: (x, z, a) => around(x, z, a, 'bliznieta', 0, 0),
  krysztal: (x, z, a) => around(x, z, a, 'krysztal', 0, 0, 0, { n: 42, w: 44 }),
  spodek: (x, z, a) => around(x, z, a, 'spodek', 0, 0, 0, { w: 110 }),
  superjednostka: (x, z, a) => {
    around(x, z, a, 'superjednostka', 0, -36, 0, { w: 180, n: 19, d: 17, c: 0xc9b89a });
    around(x, z, a, 'superjednostka', 20, 52, PI, { w: 110, n: 8, c: 0xc9785e });
  },
  chlodnie: (x, z, a) => {
    around(x, z, a, 'chlodnia', -48, -30, 0, { w: 76, n: 108 });
    around(x, z, a, 'chlodnia', 50, 32, 0, { w: 62, n: 86 });
    around(x, z, a, 'rurociag', -20, 74, 0, { w: 90 });
  },
  komin: (x, z, a) => around(x, z, a, 'komin', 0, 0, 0, { n: 156, w: 17 }),
  kosciol: (x, z, a) => around(x, z, a, 'kosciol', 0, 0, 0, { n: 58 }),
  dworzec: (x, z, a) => around(x, z, a, 'dworzec', 0, 0, 0, { w: 150, d: 42 }),
  iglica: (x, z, a) => around(x, z, a, 'iglicaTV', 0, 0),
  grzybek: (x, z, a) => around(x, z, a, 'wiezaCisnien', 0, 0, 0, { n: 58, c: 0xb4ada0 }),
  falowiec: (x, z, a) => {
    around(x, z, a, 'falowiec', 0, -55, 0, { w: 210, n: 17, d: 14, c: 0xc9785e });
    around(x, z, a, 'falowiec', 0, 58, PI, { w: 140, n: 9, c: 0xd9a95c });
  },
  hotel: (x, z, a) => around(x, z, a, 'hotelSkos', 0, 0, 0, { n: 27 }),
  budowa: (x, z, a) => {
    around(x, z, a, 'budowa', -35, -20, 0, { w: 34, d: 22 });
    around(x, z, a, 'budowa', 45, 40, PI);
  },
};

/** Estakada tramwajowa na południe od Starego Miasta: odcinki 250 m po łagodnym łuku. */
export const CITY_VIADUCT: ReadonlyArray<V2> = [[5350, -1760], [5590, -1815], [5838, -1842], [6088, -1850], [6338, -1845], [6588, -1838], [6836, -1812], [7080, -1760], [7320, -1692]];

function buildViaduct(): void {
  for (let i = 1; i < CITY_VIADUCT.length; i++) {
    const [ax, az] = CITY_VIADUCT[i - 1], [bx, bz] = CITY_VIADUCT[i];
    const len = Math.hypot(bx - ax, bz - az), tx = (bx - ax) / len, tz = (bz - az) / len;
    const x = (ax + bx) / 2, z = (az + bz) / 2, yaw = Math.atan2(-tz, tx);
    const skip: number[] = [];
    for (let u = -100; u <= 100; u += 40) {
      const px = x + tx * u, pz = z + tz * u;
      const n = nearestStreet(px, pz, 16);
      if ((n && n.dist < n.street.width / 2 + 2.5) || cityKeepPoints().some((k) => Math.hypot(k.x - px, k.z - pz) < k.r + 3)) skip.push(u);
    }
    addLot('estakada', x, z, yaw, { n: i % 3 === 1 ? 1 : 0, skip }, obb(x, z, yaw, len + 1, 12));
  }
}

/** Okrągłe i ścięte narożniki na skrzyżowaniach w śródmieściu. */
function corners(): void {
  const done: V2[] = [];
  const spots: V2[] = [];
  const centre = CITY_AREAS.filter((a) => a.style === 'oldtown' || a.style === 'center');
  for (const s of CITY_STREETS) {
    for (const end of [s.pts[0], s.pts[s.pts.length - 1]]) spots.push(end);
    for (let i = 1; i < s.pts.length; i += 3) spots.push(s.pts[i]);
  }
  for (const [px, pz] of spots) {
    const a = areaAt(px, pz);
    if (!a || !centre.includes(a)) continue;
    const n1 = nearestStreet(px, pz, 12);
    if (!n1) continue;
    const n2 = nearestStreet(n1.x, n1.z, 12, n1.street.id);
    if (!n2 || Math.abs(n1.tx * n2.tx + n1.tz * n2.tz) > 0.55) continue;
    if (done.some(([x, z]) => Math.hypot(x - n2.x, z - n2.z) < 60)) continue;
    done.push([n2.x, n2.z]);
    for (const s1 of [-1, 1]) {
      for (const s2 of [-1, 1]) {
        if (hash(Math.round(n2.x), Math.round(n2.z), s1 * 3 + s2) % 3 === 0) continue;
        const o1 = n1.street.width / 2 + 2 + 8, o2 = n2.street.width / 2 + 2 + 8;
        // normalne obu ulic, skierowane od skrzyżowania
        const ax = -n1.tz * s1, az = n1.tx * s1, bx = -n2.tz * s2, bz = n2.tx * s2;
        const det = ax * bz - az * bx;
        if (Math.abs(det) < 0.5) continue;
        const x = n2.x + (o1 * bz - o2 * az) / det, z = n2.z + (ax * o2 - bx * o1) / det;
        const yaw = Math.atan2(n2.x - x, n2.z - z) - PI / 4;
        place(['naroznik', 16, 16, { w: 16 }], x, z, yaw, -0.2, 1);
      }
    }
  }
}

/** Kościoły, szkoły, remizy i sklepy osiedli na przedmieściach — przy rynku lub ulicy. */
function hamlets(): void {
  const kit: Spec[] = [['kosciol', 44, 36, { n: 24 }], ['szkola', 56, 28, { w: 54 }], ['remiza', 28, 14], ['pawilon', 24, 12, { w: 24, d: 12, word: 'SPOŁEM' }], ['przedszkole', 32, 22], ['boisko', 30, 19]];
  for (let gx = 1500; gx < 11500; gx += 760) {
    for (let gz = -7500; gz < 2500; gz += 760) {
      const cx = gx + 380 + (hash(gx, gz, 1) % 300) - 150, cz = gz + 380 + (hash(gx, gz, 2) % 300) - 150;
      if (areaAt(cx, cz)?.style !== 'suburb') continue;
      const n = nearestStreet(cx, cz, 220);
      if (!n) continue;
      let side = 1, u = -90;
      for (const spec of kit) {
        for (let tries = 0; tries < 14; tries++) {
          const bx = n.x + n.tx * u, bz = n.z + n.tz * u;
          const m = nearestStreet(bx, bz, 60);
          u += 26;
          if (u > 110) {
            u = -90;
            side = -side;
          }
          if (!m) continue;
          const nx = -m.tz * side, nz = m.tx * side;
          const off = m.street.width / 2 + 3 + spec[2] / 2 + (spec[0] === 'kosciol' ? 8 : 0);
          if (place(spec, m.x + nx * off, m.z + nz * off, Math.atan2(-nx, -nz), 2, 1.2)) break;
        }
      }
    }
  }
}

/** Pierzeje: idziemy wzdłuż każdej ulicy po obu stronach. */
function frontages(s: CityStreet, index: number): void {
  const pts = s.pts;
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const total = cum[cum.length - 1];
  let seg = 1;
  const at = (d: number): [number, number, number, number] => {
    while (seg < pts.length - 1 && cum[seg] < d) seg++;
    while (seg > 1 && cum[seg - 1] > d) seg--;
    const [ax, az] = pts[seg - 1], [bx, bz] = pts[seg];
    const l = cum[seg] - cum[seg - 1] || 1, t = (d - cum[seg - 1]) / l;
    return [ax + (bx - ax) * t, az + (bz - az) * t, (bx - ax) / l, (bz - az) / l];
  };
  for (const side of [-1, 1]) {
    const rnd = makeRng(hash(index, side, 17));
    let d = 3;
    while (d < total - 6) {
      const [mx, mz, mtx, mtz] = at(Math.min(total, d + 10));
      const px = mx - mtz * side * 24, pz = mz + mtx * side * 24;
      const area = areaAt(px, pz);
      const front = area && frontFor(area, px, pz, s);
      if (!front) {
        d += 16;
        continue;
      }
      let done = false;
      for (let tries = 0; tries < 3 && !done; tries++) {
        const spec = front.specs[Math.floor(rnd() * front.specs.length)];
        const w = spec[1], depth = spec[2];
        if (d + w > total) continue;
        const [x, z, tx, tz] = at(d + w / 2);
        const nx = -tz * side, nz = tx * side;
        const off = s.width / 2 + front.walk + depth / 2 + rnd() * Math.min(2, front.spread);
        if (place(spec, x + nx * off, z + nz * off, Math.atan2(-nx, -nz), -0.1, 1)) {
          d += w + front.gap + rnd() * front.spread;
          done = true;
        }
      }
      if (!done) d += 5;
    }
  }
}

let planned = false;
/** czas etapu globalnego [ms] */
export let cityPlanMs = 0;

export function ensureCity(): void {
  if (planned) return;
  planned = true;
  const t0 = performance.now();
  cityKeepPoints();
  for (const l of CITY_LANDMARKS) {
    LANDMARK_SETS[l.id](l.x, l.z, l.yaw);
    occupy(obb(l.x, l.z, l.yaw, l.r * 1.6, l.r * 1.6));
  }
  buildViaduct();
  corners();
  hamlets();
  const rank = { aleja: 0, ulica: 1, bulwar: 2, uliczka: 3 } as const;
  CITY_STREETS.map((s, i) => [s, i] as const)
    .sort((a, b) => rank[a[0].kind] - rank[b[0].kind] || a[1] - b[1])
    .forEach(([s, i]) => {
      if (s.id !== 'obwodnica') frontages(s, i);
    });
  cityPlanMs = performance.now() - t0;
}

// ── wnętrza kwartałów ──

interface Yard { big: Spec[]; bigStep: number; small: Spec[]; step: number; gap: number }

const COOL = [0xb9c8d0, 0xd9ddd8, 0x8fa8b8, 0xc7d0c4], OCHRE = [0xd9a95c, 0xc98a5a, 0xd8bd7a, 0xc9785e], GREEN = [0xaebc94, 0xd6d8c4, 0x8ea687, 0xc9c6a4], BRICK = [0x9a5a42, 0x8a4a36, 0xa86a4c, 0x7c4636];
const tint = (list: number[], spec: Spec[]): Spec[] => spec.flatMap((s) => [0, 1].map((i): Spec => [s[0], s[1], s[2], { ...s[3], c: list[(i * 2 + s[1]) % list.length] }]));
const BYARD: Spec[] = [['garaze', 16, 6, { n: 5 }], ['garaze', 26, 6, { n: 8 }], ['pawilon', 18, 10, { w: 18, d: 9 }], ['trafostacja', 6, 5], ['przedszkole', 32, 22], ['boisko', 30, 19], ['boisko', 30, 19], ['kiosk', 6, 4]];
const ESTATE: Record<string, Spec[]> = {
  sloneczne: tint(OCHRE, [['falowiec', 100, 30, { w: 96 }], ['deska', 86, 18, { w: 84, n: 11 }], ['naPalach', 90, 18, { w: 88, n: 9 }], ['kukurydza', 30, 30, { n: 17 }], ['superjednostka', 100, 20, { w: 96, n: 12 }]]),
  tysiaclecia: tint(COOL, [['sedesowiec', 34, 34, { n: 16 }], ['megablok', 120, 34, { w: 116 }], ['deska', 110, 18, { w: 108, n: 13 }], ['tarasowiec', 92, 40, { w: 88, d: 36 }], ['punktowiec', 40, 40, { n: 18 }], ['trojramienny', 74, 70, { w: 70, n: 17 }]]),
  gornikow: tint(BRICK, [['mrowkowiec', 130, 18, { w: 126, n: 8 }], ['mrowkowiec', 70, 18, { w: 66, n: 5 }], ['punktowiec', 40, 40, { w: 38, n: 11 }], ['szkola', 56, 28, { w: 54 }], ['halaSzedowa', 74, 32, { w: 70, d: 28 }]]),
  polnocne: tint(GREEN, [['kukurydza', 30, 30, { n: 17 }], ['naPalach', 130, 18, { w: 126, n: 10 }], ['trojramienny', 74, 70, { w: 70, n: 16 }], ['punktowiec', 40, 40, { n: 15 }], ['tarasowiec', 78, 36, { w: 74, d: 32, n: 7 }], ['halaLupinowa', 58, 38, { w: 54, d: 34, word: 'SAM' }]]),
};

function yardFor(a: CityArea, x: number, z: number): Yard | null {
  switch (a.style) {
    case 'oldtown': return { big: [], bigStep: 0, step: 14, gap: 1.6, small: [['oficyna', 15, 7, { w: 15, d: 7 }], ['oficyna', 20, 8, { w: 20, d: 8 }], ['oficyna', 11, 7, { w: 11, d: 7 }], ['waska', 9, 10, { w: 9, d: 10 }], ['kamienica', 14, 11, { w: 14, d: 11, n: 3 }], ['kiosk', 6, 4], ['garaze', 13, 6, { n: 4 }]] };
    case 'center': return {
      big: [['punktowiec', 40, 40, { w: 36, n: 24 }], ['schodkowiec', 42, 38, { w: 40, d: 34, n: 30 }], ['okraglak', 30, 30, { w: 26, n: 18 }], ['biurowiecSzklo', 39, 30, { n: 24 }], ['trojkat', 42, 40, { w: 40, n: 24 }], ['deska', 70, 18, { w: 68, n: 22 }], ['tarasowiec', 80, 40, { w: 76, d: 36, n: 9 }]],
      bigStep: 105, step: 24, gap: 3, small: [['pawilon', 20, 10, { w: 20, d: 10 }], ['oficyna', 22, 9, { w: 22, d: 9 }], ['mansarda', 24, 13, { w: 22 }], ['rotunda', 22, 22, { w: 20 }], ['garaze', 13, 6, { n: 4 }], ['kamienica', 18, 12, { w: 18, d: 12 }]],
    };
    case 'commerce': return { big: [['domTowarowy', 70, 34, { w: 70, d: 32, n: 3, word: 'MEBLE' }], ['halaLupinowa', 100, 56, { w: 96, d: 52, word: 'DELIKATESY' }], ['biurowiecSzklo', 39, 30, { n: 16, word: 'ORBIS' }], ['hotelSkos', 50, 30, { n: 16 }]], bigStep: 130, step: 30, gap: 5, small: [['pawilon', 22, 11, { w: 22, d: 11 }], ['pawilon', 16, 10, { w: 16, d: 9 }], ['rotunda', 20, 20, { w: 18 }], ['garaze', 20, 6, { n: 6 }], ['kiosk', 6, 4]] };
    case 'blocks': return { big: ESTATE[a.id] ?? ESTATE.sloneczne, bigStep: 72, step: 34, gap: 7, small: BYARD };
    case 'industry': return {
      big: [['warzelnia', 56, 30, { w: 52 }], ['halaSzedowa', 72, 46, { w: 68, d: 42 }], ['magazynSuwnica', 62, 30, { w: 58 }], ['silosy', 46, 16, { n: 5 }], ['komin', 16, 16, { n: 62, w: 7 }]],
      bigStep: 62, step: 32, gap: 4, small: [['garaze', 20, 6, { n: 6 }], ['oficyna', 20, 10, { w: 20, d: 10 }], ['halaSzedowa', 30, 20, { w: 28, d: 18 }], ['silosy', 28, 14, { n: 3 }], ['rurociag', 30, 5, { w: 28 }]],
    };
    case 'suburb': {
      const k = suburbKind(x, z);
      return { big: [], bigStep: 0, step: k === FLATS ? 40 : 27, gap: k === FLATS ? 6 : 1.5, small: k };
    }
    case 'allotments': return { big: [], bigStep: 0, step: 11, gap: 0.5, small: ALLOT };
    case 'park': return { big: [], bigStep: 0, step: 120, gap: 6, small: [['altana', 12, 12], ['muszla', 28, 27], ['pawilon', 16, 10, { w: 16, d: 9, word: 'KAWIARNIA' }], ['altana', 12, 12]] };
    default: return null;
  }
}

function fillCell(bi: number, bj: number): Lot[] {
  const out: Lot[] = [];
  const x0 = bi * BLOCK, z0 = bj * BLOCK;
  const rnd = makeRng(hash(bi, bj, 11));
  const inside = (b: Obb): boolean => b.x - extX(b) >= x0 + 0.5 && b.x + extX(b) <= x0 + BLOCK - 0.5 && b.z - extZ(b) >= z0 + 0.5 && b.z + extZ(b) <= z0 + BLOCK - 0.5;
  const run = (step: number, big: boolean): void => {
    for (let u = step / 2; u < BLOCK; u += step) {
      for (let v = step / 2; v < BLOCK; v += step) {
        const x = x0 + u + (rnd() - 0.5) * step * 0.7, z = z0 + v + (rnd() - 0.5) * step * 0.7;
        const a = areaAt(x, z);
        const yard = a && yardFor(a, x, z);
        if (!yard) continue;
        const list = big ? yard.big : yard.small;
        if (!list.length) continue;
        const n = nearestStreet(x, z, 150);
        const yaw = (n ? Math.atan2(n.x - x, n.z - z) : 0) + (rnd() < 0.25 ? PI / 2 : 0);
        for (let tries = 0; tries < (big ? 3 : 2); tries++) {
          const [type, w, d, p] = list[Math.floor(rnd() * list.length)];
          const box = obb(x, z, yaw, w, d);
          if (!inside(box) || !free(box, yard.gap, 2)) continue;
          occupy(box);
          out.push({ type, p: p ?? {}, x, z, yaw, seed: hash(Math.round(x * 4), Math.round(z * 4), 3) });
          break;
        }
      }
    }
  };
  // najpierw duże bryły, potem drobnica
  const centre = yardFor(areaAt(x0 + 125, z0 + 125) ?? CITY_AREAS[0], x0 + 125, z0 + 125);
  for (const step of [centre?.bigStep || 90]) run(step, true);
  run(centre?.step ?? 27, false);
  return out;
}

// ── obrys części ──

function local(x: number, z: number, yaw: number): (lx: number, lz: number) => V2 {
  const cos = Math.cos(yaw), sin = Math.sin(yaw);
  return (lx, lz) => [x + lx * cos + lz * sin, z - lx * sin + lz * cos];
}

function pushRect(out: CityRect[], cx: number, cz: number, ux: number, uz: number, hx: number, hz: number): void {
  const ex = Math.abs(ux) * hx + Math.abs(uz) * hz, ez = Math.abs(uz) * hx + Math.abs(ux) * hz;
  out.push({ x0: cx - ex, x1: cx + ex, z0: cz - ez, z1: cz + ez, ux, uz, hx, hz });
}

/** Prostokąty zajęte na gruncie przez jedną część (układ świata). */
function partRects(p: Part, w: (lx: number, lz: number) => V2, ux: number, uz: number, out: CityRect[]): void {
  if (p.k === 'p') {
    if (!(p.o.solid ?? (p.y0 < 2.3 && p.y1 > 0.5))) return;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const [a, b] of p.pts) {
      minX = Math.min(minX, a); maxX = Math.max(maxX, a); minZ = Math.min(minZ, b); maxZ = Math.max(maxZ, b);
    }
    const box = (a: number, b: number, c: number, d: number): void => {
      const [cx, cz] = w((a + b) / 2, (c + d) / 2);
      pushRect(out, cx, cz, ux, uz, (b - a) / 2, (d - c) / 2);
    };
    const rectangle = p.pts.length === 4 && p.pts.every(([a, b]) => (Math.abs(a - minX) < 0.05 || Math.abs(a - maxX) < 0.05) && (Math.abs(b - minZ) < 0.05 || Math.abs(b - maxZ) < 0.05));
    if (rectangle || maxZ - minZ <= 2.5) {
      box(minX, maxX, minZ, maxZ);
      return;
    }
    // bryła wielokątna: pasy w układzie lokalnym
    const n = Math.min(9, Math.ceil((maxZ - minZ) / 2.2));
    for (let i = 0; i < n; i++) {
      const z0 = minZ + ((maxZ - minZ) * i) / n, z1 = minZ + ((maxZ - minZ) * (i + 1)) / n;
      let a = Infinity, b = -Infinity;
      for (let j = 0; j < p.pts.length; j++) {
        const [x0_, z0_] = p.pts[j], [x1_, z1_] = p.pts[(j + 1) % p.pts.length];
        if (z0_ >= z0 && z0_ <= z1) { a = Math.min(a, x0_); b = Math.max(b, x0_); }
        for (const zz of [z0, z1]) {
          if ((z0_ - zz) * (z1_ - zz) < 0) {
            const xx = x0_ + ((x1_ - x0_) * (zz - z0_)) / (z1_ - z0_);
            a = Math.min(a, xx); b = Math.max(b, xx);
          }
        }
      }
      if (b > a) box(a, b, z0, z1);
    }
  } else if (p.k === 'l') {
    let r = 0, low = Infinity;
    for (const [, py] of p.prof) low = Math.min(low, py);
    if (!(p.o.solid ?? low < 2.3)) return;
    for (const [pr, py] of p.prof) if (py < 9) r = Math.max(r, pr);
    const [cx, cz] = w(p.x, p.z);
    if (r < 1.5) pushRect(out, cx, cz, ux, uz, r, r);
    else {
      pushRect(out, cx, cz, ux, uz, r * 0.96, r * 0.52);
      pushRect(out, cx, cz, ux, uz, r * 0.52, r * 0.96);
      pushRect(out, cx, cz, ux, uz, r * 0.76, r * 0.76);
    }
  } else if (p.k === 'b') {
    const [lo, hi] = p.a[1] <= p.b[1] ? [p.a, p.b] : [p.b, p.a];
    if (!(p.o.solid ?? (lo[1] < 0.5 && hi[1] > 2 && p.t >= 0.14))) return;
    // tylko to, co sięga człowiekowi do głowy
    const k = Math.min(1, 2.2 / (hi[1] - lo[1]));
    const [ax, az] = w(lo[0], lo[2]);
    const [bx, bz] = w(lo[0] + (hi[0] - lo[0]) * k, lo[2] + (hi[2] - lo[2]) * k);
    const h = p.t / 2;
    out.push({ x0: Math.min(ax, bx) - h, x1: Math.max(ax, bx) + h, z0: Math.min(az, bz) - h, z1: Math.max(az, bz) + h });
  }
}

// ── plan komórki ──

let partsItem: CityItem | null = null;
let partsList: Part[] = [];
/**
 * Części budynku, odtwarzane z ziarna za każdym razem: trzymane na stałe dla całego miasta
 * zajmowały ponad pół gigabajta. Ostatni budynek zostaje w pamięci.
 */
export function partsOf(it: CityItem): Part[] {
  if (partsItem === it) return partsList;
  const b = new B(makeRng(it.seed));
  (TYPES[it.type] as TypeFn)(b, it.p);
  partsItem = it;
  return (partsList = b.parts);
}

/** Ostatnio pytane budynki z częściami (samolot nad osiedlem pyta co klatkę o te same kilkanaście). */
const nearParts = new Map<CityItem, Part[]>();

/** Czy punkt na wysokości `y` nad ziemią leży w bryle budynku miasta (z zapasem `r`). */
export function insideCityBuilding(x: number, y: number, z: number, r: number): boolean {
  const ci = Math.floor(x / BLOCK), cj = Math.floor(z / BLOCK);
  if (ci < CITY_CELLS.i0 - 1 || ci > CITY_CELLS.i1 + 1 || cj < CITY_CELLS.j0 - 1 || cj > CITY_CELLS.j1 + 1) return false;
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const it of planBlock(ci + i, cj + j).items) {
    const dx = x - it.x, dz = z - it.z;
    if (y > it.top + r || Math.abs(dx) > 60 || Math.abs(dz) > 60) continue;
    let parts = nearParts.get(it);
    if (!parts) {
      if (nearParts.size > 60) nearParts.clear();
      nearParts.set(it, (parts = partsOf(it)));
    }
    const cos = Math.cos(it.yaw), sin = Math.sin(it.yaw), lx = dx * cos - dz * sin, lz = dx * sin + dz * cos;
    for (const p of parts) {
      if (p.k === 'p') {
        if (y < p.y0 - r || y > p.y1 + r) continue;
        let inside = false;
        for (let a = 0, b = p.pts.length - 1; a < p.pts.length; b = a++) {
          const [ax, az] = p.pts[a], [bx, bz] = p.pts[b];
          if (az > lz !== bz > lz && lx < ((bx - ax) * (lz - az)) / (bz - az) + ax) inside = !inside;
          const vx = bx - ax, vz = bz - az, t = Math.max(0, Math.min(1, ((lx - ax) * vx + (lz - az) * vz) / (vx * vx + vz * vz || 1)));
          if (Math.hypot(lx - ax - vx * t, lz - az - vz * t) < r) return true;
        }
        if (inside) return true;
      } else if (p.k === 'l') {
        const d = Math.hypot(lx - p.x, lz - p.z);
        for (let q = 1; q < p.prof.length; q++) {
          const [r0, y0] = p.prof[q - 1], [r1, y1] = p.prof[q];
          if (y >= Math.min(y0, y1) - r && y <= Math.max(y0, y1) + r && d < Math.max(r0, r1) + r) return true;
        }
      }
    }
  }
  return false;
}

const cache = new Map<number, BlockPlan>();

export function planBlock(bi: number, bj: number): BlockPlan {
  const key = (bi + 512) * 1024 + (bj + 512);
  let plan = cache.get(key);
  if (plan) return plan;
  plan = buildPlan(bi, bj, key);
  cache.set(key, plan);
  return plan;
}

function buildPlan(bi: number, bj: number, key: number): BlockPlan {
  ensureCity();
  const x0 = bi * BLOCK, z0 = bj * BLOCK;
  const area = areaAt(x0 + 125, z0 + 125);
  const plan: BlockPlan = { style: area?.style ?? 'green', district: area?.name ?? '', items: [], rects: [], kiosk: null, playground: null, parked: [], walks: [], trees: 0 };
  const list = [...(lots.get(key) ?? []), ...fillCell(bi, bj)];
  for (const lot of list) {
    const b = new B(makeRng(lot.seed));
    (TYPES[lot.type] as TypeFn)(b, lot.p);
    const w = local(lot.x, lot.z, lot.yaw);
    const ux = Math.cos(lot.yaw), uz = -Math.sin(lot.yaw);
    let top = 0;
    for (const part of b.parts) {
      partRects(part, w, ux, uz, plan.rects);
      if (part.k === 'p') top = Math.max(top, part.y1);
      else if (part.k === 'l') for (const [, y] of part.prof) top = Math.max(top, y);
      else if (part.k === 'b') top = Math.max(top, part.a[1], part.b[1]);
    }
    plan.items.push({ type: lot.type, x: lot.x, z: lot.z, yaw: lot.yaw, p: lot.p, seed: lot.seed, top });
  }
  dress(plan, bi, bj);
  return plan;
}

/** Drobiazgi: zaparkowane auta, trasy spacerów, kiosk, plac zabaw, drzewa. */
function dress(plan: BlockPlan, bi: number, bj: number): void {
  const x0 = bi * BLOCK, z0 = bj * BLOCK;
  const rnd = makeRng(hash(bi, bj, 23));
  const open = (x: number, z: number, r: number): boolean => {
    const box = obb(x, z, 0, r * 2, r * 2);
    return free(box, 0.5, 2);
  };
  // wzdłuż ulic przecinających komórkę
  for (let i = 0; i < 46; i++) {
    const x = x0 + rnd() * BLOCK, z = z0 + rnd() * BLOCK;
    const n = nearestStreet(x, z, 60);
    if (!n || n.street.id === 'obwodnica' || !areaAt(n.x, n.z)) continue;
    const side = (x - n.x) * -n.tz + (z - n.z) * n.tx > 0 ? 1 : -1;
    const nx = -n.tz * side, nz = n.tx * side;
    if (plan.walks.length < 3) {
      const off = n.street.width / 2 + 1;
      const a: V2 = [n.x + nx * off, n.z + nz * off], c: V2 = [a[0] + n.tx * 14, a[1] + n.tz * 14];
      const m = nearestStreet(c[0], c[1], 20);
      if (m && m.dist > m.street.width / 2 + 0.3 && !onRondo(a[0], a[1], 0.5) && !onRondo(c[0], c[1], 0.5)) plan.walks.push([a[0], a[1], c[0], c[1]]);
    } else if (plan.parked.length < (plan.style === 'oldtown' || plan.style === 'suburb' || plan.style === 'allotments' ? 4 : 9) && n.street.width >= 8) {
      // dwoma kołami na chodniku: pas ruchu zostaje wolny
      const off = n.street.width / 2 - 0.35;
      const px = n.x + nx * off, pz = n.z + nz * off;
      const other = nearestStreet(px, pz, 14, n.street.id);
      if ((other && other.dist < other.street.width / 2 + 3) || onRondo(px, pz, 5)) continue;
      if (cityKeepPoints().some((k) => Math.hypot(k.x - px, k.z - pz) < k.r + 4) || riverDist(px, pz) < CITY_RIVER.width / 2 + 6) continue;
      if (onRail(px, pz, 5)) continue;
      if (plan.parked.some(([qx, qz]) => Math.hypot(qx - px, qz - pz) < 6)) continue;
      plan.parked.push([px, pz, Math.atan2(n.tx, n.tz)]);
    }
  }
  for (let i = 0; i < 8 && !plan.kiosk; i++) {
    const x = x0 + 20 + rnd() * 210, z = z0 + 20 + rnd() * 210;
    if (plan.items.length > 4 && open(x, z, 3)) plan.kiosk = [x, z];
  }
  if (plan.style === 'blocks' || plan.style === 'suburb') {
    for (let i = 0; i < 12 && !plan.playground; i++) {
      const x = x0 + 30 + rnd() * 190, z = z0 + 30 + rnd() * 190;
      if (open(x, z, 9)) plan.playground = [x, z];
    }
  }
  const trees: Record<string, number> = { oldtown: 8, center: 16, blocks: 46, industry: 10, commerce: 14, suburb: 70, allotments: 60, park: 150, green: 0 };
  plan.trees = trees[plan.style] ?? 30;
}

/** Kolizje (i obrysy budynków) wszystkich brył sięgających komórki 250 m. */
const footCache = new Map<number, CityRect[]>();
export function cityFootprints(cellX: number, cellZ: number): ReadonlyArray<CityRect> {
  const key = (cellX + 512) * 1024 + (cellZ + 512);
  let out = footCache.get(key);
  if (out) return out;
  const x0 = cellX * BLOCK, z0 = cellZ * BLOCK;
  out = [];
  for (let i = -1; i <= 1; i++) {
    for (let j = -1; j <= 1; j++) {
      for (const r of planBlock(cellX + i, cellZ + j).rects) if (r.x1 > x0 && r.x0 < x0 + BLOCK && r.z1 > z0 && r.z0 < z0 + BLOCK) out.push(r);
    }
  }
  footCache.set(key, out);
  return out;
}

/** Zakres komórek, w których może coś stać. */
export const CITY_CELLS = (() => {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const [x, z] of CITY_OUTLINE) {
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
  }
  return { i0: Math.floor(x0 / BLOCK), i1: Math.floor(x1 / BLOCK), j0: Math.floor(z0 / BLOCK), j1: Math.floor(z1 / BLOCK) };
})();
