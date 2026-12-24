/**
 * mineLevels.ts — wysokości w Kopalni S-47: poziomy stacji, pochylnie chodników i dno wielkich grot.
 *
 * Kopalnia schodzi od 0 m (Nadszybie) przez −120 m (Komora Przebicia) do −350 m (dno Otchłani). Każdy węzeł torów ma swój poziom, a między
 * węzłami chodnik biegnie płasko i co jakiś czas opada pochylnią ok. 11%. Profil jest próbkowany co
 * `CELL` metrów; geometria chodników tnie się na tych samych liniach, więc podłoga pod nogami, tory
 * i to, co widać, to dokładnie ta sama linia.
 *
 * Wielka grota ma własne dno (siatka wysokości), kładki (`decks`) nad nim i słupy. Wysokość gracza
 * zależy więc nie tylko od (x, z), ale i od tego, na której warstwie stoi: patrz `mineGround`.
 */

import { MINE_CHAMBERS, MINE_HALLS, MINE_RAIL_NODES, MINE_TUNNELS } from '../data/mineData';

/** Rozstaw próbek profilu chodnika; wszystkie moduły chodników kończą się na wielokrotnościach. */
export const CELL = 10;
/** Pochylnia i jej łagodne końce. */
const GRADE = 0.115;
/** Większej różnicy na metr kroku nie da się przejść: ani wejść na ścianę, ani zeskoczyć. */
const MAX_CLIMB = 0.95;

/** Poziom (m) każdego węzła torów; komora ma ten sam identyfikator co jej węzeł. */
const LEVELS: Record<string, number> = {
  ch_depot: 0, n_zajezdnia: 0, ch_dispatch: -16, n_os_1200: -26,
  ch_dynamite: -30, ch_pumps: -42, ch_shaft4: -36,
  n_zach_2200: -44, ch_infirmary: -36, n_wsch_2200: -48, ch_canteen: -40,
  ch_hub: -54, n_zach_1100: -58, n_zach_1400: -60, n_zach_1800: -56, ch_brine: -72,
  n_wsch_1100: -56, n_wsch_1400: -60, n_wsch_1800: -52, ch_workshop: -46,
  ch_seal62: -78, n_os_3700: -88, ch_pipeline: -76, n_zach_4400: -92, ch_old62: -96,
  n_wsch_4400: -84, ch_lab: -92, ch_cavern: -120, ch_vault: -128,
  n_zach_6700: -214, n_zach_7400: -244, n_wsch_7400: -240, n_rog_zach: -246, n_rog_wsch: -276, n_dno_zach: -306, n_zjazd: -312, n_dno_wsch: -318,
};

export function stationLevel(id: string): number {
  return LEVELS[id] ?? MINE_HALLS.find((h) => h.id === id)?.level ?? 0;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Wielkie groty
// ─────────────────────────────────────────────────────────────────────────────

/** Kładka, most albo schody: prostokąt we współrzędnych groty, wysokość liniowa wzdłuż osi `axis`. */
export interface Deck {
  x0: number; x1: number; z0: number; z1: number;
  axis: 'x' | 'z';
  /** Wysokość na początku i na końcu osi, względem poziomu torów. */
  y0: number; y1: number;
}

export interface Pillar { x: number; z: number; r: number }

export type CavernKind = 'pit' | 'lake' | 'chapel' | 'crystal' | 'pillars' | 'town' | 'breach';

export interface MineCavern {
  id: string;
  kind: CavernKind;
  label: string;
  /** Środek i wymiary obrysu (m). */
  x: number; z: number; w: number; d: number;
  /** Poziom torów i wysokość sklepienia nad nim. */
  level: number; roof: number;
  /** Wykładnik superelipsy obrysu: 2 = elipsa, 6 = prawie prostokąt. */
  power: number;
  wobble: number;
  seed: number;
  /** Oczko siatki dna (m). */
  step: number;
  /** Dno względem poziomu torów. */
  floor: (u: number, v: number) => number;
  decks: Deck[];
  pillars: Pillar[];
  /** Lustro wody względem poziomu torów. */
  water?: number;
  /** Wyrobisko: głębokość i liczba pięter. */
  depth?: number; benches?: number;
}

const smooth = (a: number, b: number, v: number): number => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

function hash(ix: number, iz: number, seed: number): number {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263) ^ Math.imul(seed, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Gładki szum −1..1. */
export function rockNoise(x: number, z: number, seed: number): number {
  const ix = Math.floor(x), iz = Math.floor(z);
  const u = smooth(0, 1, x - ix), v = smooth(0, 1, z - iz);
  return lerp(lerp(hash(ix, iz, seed), hash(ix + 1, iz, seed), u), lerp(hash(ix, iz + 1, seed), hash(ix + 1, iz + 1, seed), u), v) * 2 - 1;
}

type P3 = readonly [u: number, v: number, y: number];

/** Droga wcięta w zbocze: na szerokości `w` ma wysokość łamanej, dalej w `soft` metrach wraca do dna. */
function road(y: number, u: number, v: number, pts: readonly P3[], w: number, soft = 1.6): number {
  let best = Infinity, at = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const t = Math.max(0, Math.min(1, ((u - a[0]) * dx + (v - a[1]) * dz) / (dx * dx + dz * dz)));
    const d = Math.hypot(u - a[0] - dx * t, v - a[1] - dz * t);
    if (d < best) { best = d; at = lerp(a[2], b[2], t); }
  }
  return lerp(at, y, smooth(w / 2, w / 2 + soft, best));
}

/** Promień względny obrysu: 0 = środek, 1 = ściana. */
export function cavernQ(c: MineCavern, u: number, v: number): number {
  const p = c.power;
  const q = Math.pow(Math.pow(Math.abs(u) / (c.w / 2), p) + Math.pow(Math.abs(v) / (c.d / 2), p), 1 / p);
  if (c.wobble === 0 || q < 1e-6) return q;
  // przy osiach (wloty chodników) obrys jest równy, między nimi faluje
  const a = Math.atan2(v / c.d, u / c.w);
  const s = Math.sin(2 * a);
  return q / (1 - c.wobble * s * s * (0.5 + 0.5 * Math.sin(a * 5 + c.seed)));
}

/** Łuk drogi wokół środka groty: od kąta `a0` do `a1` (stopnie), promień względny i wysokość liniowo. */
function arc(c: { w: number; d: number }, a0: number, a1: number, q0: number, q1: number, y0: number, y1: number): P3[] {
  const out: P3[] = [];
  const n = Math.ceil(Math.abs(a1 - a0) / 9);
  for (let i = 0; i <= n; i++) {
    const t = i / n, a = (lerp(a0, a1, t) * Math.PI) / 180, q = lerp(q0, q1, t);
    out.push([Math.cos(a) * q * (c.w / 2), Math.sin(a) * q * (c.d / 2), lerp(y0, y1, t)]);
  }
  return out;
}

/** Obrys półki wokół wyrobiska: tu kończy się poziom torów, a zaczyna urwisko. */
export const PIT_RIM = 0.8;
export const PIT_FLOOR = 0.36;
/** Most zachodzi tyle metrów na półkę: krawędź jest poszarpana i zaokrąglona, za krótki zostawia szczelinę nie do przejścia. */
const BRIDGE_LAP = 5;

/** Pochylnie wyrobiska: po jednej na piętro, każda zaczyna się tam, gdzie kończy się poprzednia. */
export function pitRoads(w: number, d: number, depth: number, benches: number, from = 72): P3[][] {
  const h = depth / benches, dq = (PIT_RIM - PIT_FLOOR) / benches;
  const out: P3[][] = [];
  let a = from;
  for (let i = 0; i < benches; i++) {
    const q0 = i === 0 ? PIT_RIM + 0.05 : PIT_RIM - dq * (i - 0.5), q1 = i === benches - 1 ? PIT_FLOOR - 0.05 : PIT_RIM - dq * (i + 0.5);
    const span = ((h / 0.2) / (((w + d) / 4) * ((q0 + q1) / 2))) * (180 / Math.PI);
    out.push(arc({ w, d }, a, a - span, q0, q1, -h * i, -h * (i + 1)));
    a -= span + 11;
  }
  return out;
}

function pitFloor(w: number, d: number, depth: number, benches: number, seed: number): (u: number, v: number) => number {
  const roads = pitRoads(w, d, depth, benches);
  const h = depth / benches, dq = (PIT_RIM - PIT_FLOOR) / benches;
  const soft = 1.5 / ((w + d) / 4);
  return (u, v) => {
    const q = Math.hypot(u / (w / 2), v / (d / 2)) + (rockNoise(u / 13, v / 13, seed) * 0.018 + rockNoise(u / 5, v / 5, seed + 1) * 0.006) * smooth(3, 14, Math.min(Math.abs(u), Math.abs(v)));
    let y = -depth;
    for (let i = 0; i < benches; i++) {
      const t = PIT_FLOOR + dq * (i + 1);
      y += h * smooth(t - soft, t + soft, q);
    }
    if (y < -depth + 0.5) y += Math.max(0, rockNoise(u / 14, v / 14, seed + 2)) * 0.6;
    for (const r of roads) y = road(y, u, v, r, 6);
    return y;
  };
}

/** Jezioro: misa, kamienisty brzeg pod ścianą, przyczółki mostu i dwie drogi w dół. */
function lakeFloor(w: number, d: number, drop: number, alongX: boolean, seed: number, third: boolean): (u: number, v: number) => number {
  const span = (drop / 0.19 / (((w + d) / 4) * 0.86)) * (180 / Math.PI);
  const s = { w, d };
  const from = alongX ? 0 : 90;
  // droga zaczyna się 16 m od osi toru, jeszcze na przyczółku
  const lead = (16 / (((w + d) / 4) * 0.88)) * (180 / Math.PI);
  const roads = [arc(s, from - lead, from - lead - span, 0.88, 0.88, 0, -drop + 0.6), arc(s, from + 180 - lead, from + 180 - lead - span, 0.88, 0.88, 0, -drop + 0.6)];
  return (u, v) => {
    const q = Math.hypot(u / (w / 2), v / (d / 2));
    let y = lerp(-drop - 10, -drop + 0.6, smooth(0.62, 0.79, q + rockNoise(u / 12, v / 12, seed) * 0.03)) + rockNoise(u / 7, v / 7, seed + 1) * 0.6 * smooth(0.62, 0.74, q);
    const [across, along, half] = alongX ? [v, u, w / 2] : [u, v, d / 2];
    const port = smooth(20, 15, Math.abs(across) + rockNoise(v / 6, u / 6, seed + 2) * 1.5) * smooth(half * 0.76, half * 0.76 + 4, Math.abs(along));
    y = lerp(y, 0, port);
    // trzeci przyczółek: tor dochodzący z boku (Zjazd do Morza)
    if (third) y = lerp(y, 0, smooth(20, 15, Math.abs(u) + rockNoise(v / 6, u / 6, seed + 3) * 1.5) * smooth((d / 2) * 0.76, (d / 2) * 0.76 + 4, v));
    for (const r of roads) y = road(y, u, v, r, 5.2, 2.4);
    return y;
  };
}

const CRYSTAL_ROAD: P3[] = [[2, 20, 0], [9, 15, 0], [18, 6, -3], [24, -6, -5], [20, -18, -5]];

function crystalFloor(u: number, v: number): number {
  const q = Math.hypot(u / 48, v / 46);
  let y = -5 - 3 * rockNoise(u / 12, v / 12, 31) + 7 * smooth(0.72, 1, q) - 3 * smooth(0.6, 0.1, q);
  y = lerp(0, y, smooth(4, 8.5, Math.abs(u) + rockNoise(v / 5, 3, 2)));
  return road(y, u, v, CRYSTAL_ROAD, 3.4);
}

/** Komora Przebicia: płaskowyż z torem, na zachodzie urwisko i jezioro, na wschodzie tarasy. */
const BREACH_ROADS: P3[][] = [
  [[22, 30, 0], [34, 30, 1.5], [47, 18, 6], [51, 2, 9], [49, -14, 9]],
  [[49, -14, 9], [44, -30, 12], [30, -42, 15], [20, -45, 15]],
  [[-20, 18, 0], [-31, 24, -3], [-42, 14, -8.5], [-52, 4, -10.6], [-60, -4, -10.6]],
];

function breachFloor(u: number, v: number): number {
  const q = Math.hypot(u / 72, v / 66);
  const n = rockNoise(u / 8, v / 8, 41);
  const west = lerp(-19, -10.6, smooth(0.66, 0.86, q)) + n * 0.4;
  const east = 9 * smooth(38, 40, u + n * 2) + n * 0.25;
  let y = 0;
  y = lerp(y, west, smooth(-25, -27.5, u + n * 1.6));
  y = lerp(y, Math.max(y, east), smooth(28, 38, u));
  const north = smooth(-34, -36, v + n * 1.5) * smooth(14, 16, Math.abs(u));
  y = lerp(y, u > 0 ? 15 : y, north * smooth(46, 36, Math.abs(u - 28)));
  for (const r of BREACH_ROADS) y = road(y, u, v, r, 3.6);
  return y;
}

/** Ta sama rzeźba w innej skali. */
const scaled = (f: (u: number, v: number) => number, k: number, ky = k) => (u: number, v: number): number => f(u / k, v / k) * ky;

/** Falujący spąg między filarami; wszędzie da się przejść. */
function rollingFloor(alongX: boolean, seed: number): (u: number, v: number) => number {
  return (u, v) => {
    const off = Math.abs(alongX ? v : u);
    return (rockNoise(u / 38, v / 38, seed) * 6 + rockNoise(u / 15, v / 15, seed + 1) * 0.9) * smooth(7, 34, off);
  };
}

/** Osada: tarasy w górę na północ i w dół ku stawowi na południe, spięte trzema ulicami. */
export const TOWN_STREETS: P3[][] = [
  [[-46, 8, 0], [-46, 24, 0], [-46, 40, -5], [-46, 56, -5], [-46, 72, -10]],
  [[38, 8, 0], [38, 24, 0], [38, 40, -5], [38, 56, -5], [38, 72, -10]],
  [[-20, -8, 0], [-20, -24, 0], [-20, -40, 5], [-20, -54, 5], [-20, -71, 10]],
  [[58, -8, 0], [58, -24, 0], [58, -40, 5], [58, -54, 5], [58, -71, 10]],
];

function townFloor(u: number, v: number): number {
  let y = v > 0 ? -5 * smooth(31, 32.5, v) - 5 * smooth(63, 64.5, v) : 5 * smooth(-31, -32.5, v) + 5 * smooth(-63, -64.5, v);
  y -= 3.5 * smooth(1, 0.55, Math.hypot((u + 4) / 34, (v - 86) / 13));
  for (const r of TOWN_STREETS) y = road(y, u, v, r, 5, 1.2);
  return y;
}

const pairs = (len: number, step: number, off: number, r: number, alongX: boolean): Pillar[] => {
  const out: Pillar[] = [];
  const n = Math.floor(len / step / 2);
  for (let i = -n; i <= n; i++) for (const s of [-off, off]) out.push(alongX ? { x: i * step, z: s, r } : { x: s, z: i * step, r });
  return out;
};

function hallPillars(w: number, d: number, alongX: boolean, seed: number): Pillar[] {
  const out: Pillar[] = [];
  const S = 27;
  for (let i = -5; i <= 5; i++) {
    for (let j = -5; j <= 5; j++) {
      const x = i * S + (hash(i, j, seed) - 0.5) * 9, z = j * S + (hash(i, j, seed + 7) - 0.5) * 9, r = 3.6 + hash(i, j, seed + 3) * 2.6;
      if (Math.abs(alongX ? z : x) < r + 8 || Math.hypot(x / (w / 2), z / (d / 2)) > 0.84) continue;
      out.push({ x, z, r });
    }
  }
  return out;
}

/** Funkcja, nie stała: dane kopalni importują się w kółko, więc przy ładowaniu modułu nic tu nie liczymy. */
let caverns: MineCavern[] | null = null;

function make(): MineCavern[] {
  const base = (id: string): Pick<MineCavern, 'id' | 'label' | 'x' | 'z' | 'w' | 'd' | 'level' | 'step'> => {
    const h = MINE_HALLS.find((k) => k.id === id) ?? { ...MINE_CHAMBERS.find((k) => k.id === id)!, level: stationLevel(id) };
    return { id, label: h.label, x: h.x, z: h.z, w: h.w, d: h.d, level: h.level, step: Math.max(1.5, h.w / 150) };
  };
  const pit = (id: string, depth: number, benches: number, roof: number, seed: number, alongX: boolean, extra: Pillar[] = []): MineCavern => {
    const b = base(id);
    const len = (alongX ? b.w : b.d) * PIT_RIM;
    const half = len / 2 + BRIDGE_LAP;
    return {
      ...b, kind: 'pit', roof, power: 2.4, wobble: 0.1, seed, depth, benches,
      floor: pitFloor(b.w, b.d, depth, benches, seed),
      decks: [alongX ? { x0: -half, x1: half, z0: -2.5, z1: 2.5, axis: 'x', y0: 0, y1: 0 } : { x0: -2.5, x1: 2.5, z0: -half, z1: half, axis: 'z', y0: 0, y1: 0 }],
      pillars: [...pairs(len - 8, depth > 50 ? 18 : 12, depth > 50 ? 3.4 : 2.2, depth > 50 ? 0.7 : 0.45, alongX), ...extra],
    };
  };
  const lake = (id: string, drop: number, roof: number, seed: number, alongX: boolean): MineCavern => {
    const b = base(id);
    // zachodzi na przyczółek tak daleko, żeby w szwie nie została szczelina
    const half = (alongX ? b.w : b.d) * 0.38 + 5.5;
    const piers = pairs(half * 2 - 12, 34, 0, 3, alongX).filter((_, i) => i % 2 === 0);
    return {
      ...b, kind: 'lake', roof, power: 2.4, wobble: 0.12, seed, water: -drop,
      floor: lakeFloor(b.w, b.d, drop, alongX, seed, id === 'cv_morze'),
      decks: [alongX ? { x0: -half, x1: half, z0: -2.6, z1: 2.6, axis: 'x', y0: 0, y1: 0 } : { x0: -2.6, x1: 2.6, z0: -half, z1: half, axis: 'z', y0: 0, y1: 0 }],
      pillars: piers,
    };
  };
  const forest = (id: string, roof: number, seed: number, alongX: boolean): MineCavern => {
    const b = base(id);
    return { ...b, kind: 'pillars', roof, power: 2.6, wobble: 0.08, seed, floor: rollingFloor(alongX, seed), decks: [], pillars: hallPillars(b.w, b.d, alongX, seed) };
  };
  const abyss = pit('cv_otchlan', 88, 7, 92, 29, true);
  // odnoga mostu w Otchłani: tor do Morza Zerowego odchodzi ze środka ku północy (−Z)
  abyss.decks.push({ x0: -2.5, x1: 2.5, z0: -(abyss.d * PIT_RIM) / 2 - BRIDGE_LAP, z1: 2.5, axis: 'z', y0: 0, y1: 0 });
  abyss.pillars.push(...pairs(abyss.d * PIT_RIM - 8, 18, 3.4, 0.7, false).filter((p) => p.z < -10));
  const sea = lake('cv_morze', 18, 78, 61, true);
  // od zachodu nic tu nie dojeżdża: most zaczyna się na obrotnicy pośrodku
  sea.decks[0].x0 = -2.6;
  sea.pillars = sea.pillars.filter((p) => p.x > 10);
  sea.decks.push({ x0: -2.6, x1: 2.6, z0: -2.6, z1: sea.d * 0.38 + 5.5, axis: 'z', y0: 0, y1: 0 });
  sea.pillars.push(...[34, 68, 102].map((z) => ({ x: 0, z, r: 3 })));
  return [
    pit('cv_barbara', 60, 5, 66, 3, false, [{ x: 74, z: 62, r: 7 }, { x: -88, z: -40, r: 7.5 }]),
    lake('cv_oko', 22, 46, 11, false),
    {
      ...base('cv_kaplica'), kind: 'chapel', roof: 30, power: 6, wobble: 0, seed: 5,
      floor: (u) => lerp(0, -16, smooth(-33.6, -32.4, u)),
      decks: [{ x0: -34, x1: -6, z0: -7, z1: 7, axis: 'x', y0: 0, y1: -16 }],
      pillars: [0, 1, 2, 3, 4].flatMap((i) => [{ x: 2 + i * 11, z: -25, r: 2 }, { x: 2 + i * 11, z: 25, r: 2 }]),
    },
    { ...base('cv_krysztal'), kind: 'crystal', roof: 40, power: 2.4, wobble: 0.14, seed: 8, floor: scaled(crystalFloor, 1.55), decks: [], pillars: [] },
    { ...base('ch_cavern'), kind: 'breach', roof: 70, power: 2.4, wobble: 0.12, seed: 17, floor: scaled(breachFloor, 1.6), water: -19, decks: [], pillars: [{ x: -54, z: -50, r: 7 }, { x: 52, z: 8, r: 6 }] },
    forest('cv_filary', 24, 23, false),
    pit('cv_sortownia', 27, 3, 40, 37, false),
    abyss,
    { ...base('cv_osada'), kind: 'town', roof: 52, power: 3, wobble: 0.06, seed: 43, floor: townFloor, decks: [], pillars: [{ x: -84, z: -20, r: 5 }, { x: 88, z: 22, r: 5.5 }], water: -11.4 },
    forest('cv_komory', 28, 47, true),
    { ...base('cv_lodowa'), kind: 'crystal', roof: 52, power: 2.4, wobble: 0.14, seed: 53, floor: scaled(crystalFloor, 2.05), decks: [], pillars: [] },
    pit('cv_przodek', 36, 4, 42, 59, false),
    sea,
  ];
}

export function mineCaverns(): MineCavern[] {
  return (caverns ??= make());
}

// ── siatka dna ───────────────────────────────────────────────────────────────

export interface FloorGrid { step: number; nx: number; nz: number; x0: number; z0: number; h: Float32Array }

const grids = new Map<string, FloorGrid>();

/** Dno groty próbkowane co `step`; z tej siatki powstaje i bryła, i wysokość pod nogami. */
export function floorGrid(c: MineCavern): FloorGrid {
  const hit = grids.get(c.id);
  if (hit) return hit;
  const { step } = c;
  const nx = Math.ceil(c.w / step) + 1, nz = Math.ceil(c.d / step) + 1;
  const g: FloorGrid = { step, nx, nz, x0: (-(nx - 1) * step) / 2, z0: (-(nz - 1) * step) / 2, h: new Float32Array(nx * nz) };
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) g.h[j * nx + i] = c.floor(g.x0 + i * step, g.z0 + j * step);
  grids.set(c.id, g);
  return g;
}

/** Dno groty w punkcie lokalnym, względem poziomu torów. Podział na trójkąty jak w bryle. */
export function cavernFloor(c: MineCavern, u: number, v: number): number {
  const g = floorGrid(c);
  const fx = Math.max(0, Math.min(g.nx - 1.001, (u - g.x0) / g.step));
  const fz = Math.max(0, Math.min(g.nz - 1.001, (v - g.z0) / g.step));
  const i = Math.floor(fx), j = Math.floor(fz), a = fx - i, b = fz - j;
  const at = (p: number, q: number): number => g.h[(j + q) * g.nx + i + p];
  // przekątna od (0,1) do (1,0)
  return a + b <= 1
    ? at(0, 0) + (at(1, 0) - at(0, 0)) * a + (at(0, 1) - at(0, 0)) * b
    : at(1, 1) + (at(0, 1) - at(1, 1)) * (1 - a) + (at(1, 0) - at(1, 1)) * (1 - b);
}

export function cavernAt(x: number, z: number, pad = 0): MineCavern | null {
  for (const c of mineCaverns()) if (Math.abs(x - c.x) <= c.w / 2 + pad && Math.abs(z - c.z) <= c.d / 2 + pad) return c;
  return null;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Profil chodników
// ─────────────────────────────────────────────────────────────────────────────

/** Obudowa odcinka chodnika. */
export const enum Lining { Timber, Arch, Bare, Concrete, Lagged, Old }

/** Wnęka w ścianie: tu ktoś pracuje albo coś stoi. */
export interface Bay {
  /** Środek wnęki na osi chodnika, strona (−1 / +1), długość i głębokość. */
  s: number; side: 1 | -1; len: number; deep: number;
  /** Losowa liczba 0..1 wybierająca wyposażenie. */
  pick: number;
}

/** Chodnik: profil wysokości, zakręty i zmienny przekrój, próbkowane co `CELL` wzdłuż osi. */
export interface Tunnel {
  alongX: boolean;
  /** Oś prosta, od której liczymy odchylenia, i połowa podstawowej szerokości. */
  at: number; hw: number; height: number;
  lo: number; hi: number; s0: number;
  y: Float32Array; off: Float32Array;
  /** Poszerzenie po stronie ujemnej i dodatniej, podwyższenie stropu. */
  wl: Float32Array; wr: Float32Array; dh: Float32Array;
  lining: Uint8Array;
  bays: Bay[];
  /** Czynny odcinek (z ludźmi); stare chodniki z 1962 roku stoją puste. */
  live: boolean;
}

let tunnels: Tunnel[] | null = null;

/** Największe odchylenie osi na metr drogi (ok. 23°). */
const BEND = 0.42;

function makeTunnels(): Tunnel[] {
  return MINE_TUNNELS.map((t, index) => {
    const alongX = t.z0 === t.z1;
    const at = alongX ? t.z0 : t.x0;
    const [lo, hi] = alongX ? [Math.min(t.x0, t.x1), Math.max(t.x0, t.x1)] : [Math.min(t.z0, t.z1), Math.max(t.z0, t.z1)];
    // stacje na osi: [położenie, połowa płaskiego i prostego odcinka, poziom]
    const stops: Array<[number, number, number]> = [];
    for (const n of MINE_RAIL_NODES) {
      if ((alongX ? n.z : n.x) !== at) continue;
      const s = alongX ? n.x : n.z;
      if (s < lo || s > hi || mineCaverns().some((c) => c.id === n.id)) continue;
      const c = MINE_CHAMBERS.find((k) => k.id === n.id);
      stops.push([s, c ? (alongX ? c.w : c.d) / 2 + 9 : 16, stationLevel(n.id)]);
    }
    for (const c of mineCaverns()) {
      const off = alongX ? at - c.z : at - c.x;
      if (Math.abs(off) > (alongX ? c.d : c.w) / 2) continue;
      const s = alongX ? c.x : c.z;
      if (s > lo - 1 && s < hi + 1) stops.push([s, (alongX ? c.w : c.d) / 2 + 9, c.level]);
    }
    stops.sort((a, b) => a[0] - b[0]);
    const s0 = Math.floor((lo - 40) / CELL) * CELL;
    const n = Math.ceil((hi + 40 - s0) / CELL) + 1;
    const make = (): Float32Array => new Float32Array(n);
    const out: Tunnel = { alongX, at, hw: t.width / 2, height: t.height, lo, hi, s0, y: make(), off: make(), wl: make(), wr: make(), dh: make(), lining: new Uint8Array(n), bays: [], live: true };
    const seed = 100 + index * 13;
    const old = (s: number): boolean => t.label === 'Stary Chodnik 1962' || (t.label === 'Chodnik Jedenastu' && s < -3400);
    out.live = t.label !== 'Stary Chodnik 1962' && t.label !== 'Chodnik Jedenastu';
    for (let i = 0; i < n; i++) {
      const s = s0 + i * CELL;
      const k = stops.findIndex((p) => p[0] > s);
      if (k === 0) { out.y[i] = stops[0][2]; continue; }
      if (k < 0) { out.y[i] = stops[stops.length - 1][2]; continue; }
      const a = stops[k - 1], b = stops[k];
      const from = a[0] + a[1], to = b[0] - b[1], drop = b[2] - a[2];
      // kilka pochylni rozłożonych równo na odcinku, między nimi poziome międzyspągi
      const need = Math.abs(drop) / GRADE;
      const room = to - from;
      const ramps = Math.max(1, Math.min(Math.ceil(Math.abs(drop) / 13), Math.floor(room / 90) || 1));
      const len = Math.min(room, Math.max(30, need * 1.12)) / ramps;
      const pitch = room / ramps;
      let f = 0;
      for (let r = 0; r < ramps; r++) {
        const mid = from + pitch * (r + 0.5);
        const e = Math.max(0, Math.min(1, (s - (mid - len / 2)) / len));
        // krótkie wygładzenie końców, w środku stałe nachylenie
        const ease = 0.16;
        const v = e < ease ? (e * e) / (2 * ease) : e > 1 - ease ? 1 - ease - ((1 - e) * (1 - e)) / (2 * ease) : e - ease / 2;
        f += v / (1 - ease) / ramps;
      }
      out.y[i] = a[2] + drop * f;
    }
    // zakręty, przekrój, obudowa i wnęki: osobno między każdą parą stacji
    for (let g = 0; g < stops.length - 1; g++) {
      const from = stops[g][0] + stops[g][1], to = stops[g + 1][0] - stops[g + 1][1], room = to - from;
      const i0 = Math.ceil((from - s0) / CELL), i1 = Math.floor((to - s0) / CELL);
      if (room < 60) continue;
      const amp = Math.min(64, room * 0.13), fade = Math.min(110, room * 0.3);
      let worst = 0;
      for (let i = i0; i <= i1; i++) {
        const s = s0 + i * CELL, w = smooth(from, from + fade, s) * smooth(to, to - fade, s);
        out.off[i] = w * amp * (rockNoise(s / 250, g + 0.5, seed) * 1.15 + rockNoise(s / 105, g + 7.5, seed + 1) * 0.45);
      }
      for (let i = i0; i < i1; i++) worst = Math.max(worst, Math.abs(out.off[i + 1] - out.off[i]) / CELL);
      const k = worst > BEND ? BEND / worst : 1;
      // wnęki co 45–130 m, na zmianę różnej głębokości
      const bays: Bay[] = [];
      for (let s = from + 38; s < to - 34;) {
        const r = hash(Math.round(s), g, seed + 3), q = hash(Math.round(s), g, seed + 4);
        bays.push({ s: Math.round(s / CELL) * CELL, side: r < 0.5 ? -1 : 1, len: 13 + q * 13, deep: 2.6 + ((r * 7) % 1) * 5, pick: hash(Math.round(s), g, seed + 5) });
        s += 45 + q * 85;
      }
      let lining = Lining.Timber, until = -Infinity;
      for (let i = i0; i <= i1; i++) {
        const s = s0 + i * CELL, w = smooth(from, from + 25, s) * smooth(to, to - 25, s);
        out.off[i] *= k;
        out.wl[i] = w * (0.35 + rockNoise(s / 46, 1, seed + 6) * 0.95 + Math.max(0, rockNoise(s / 90, 2, seed + 7)) * 1.8);
        out.wr[i] = w * (0.35 + rockNoise(s / 41, 3, seed + 8) * 0.95 + Math.max(0, rockNoise(s / 84, 4, seed + 9)) * 1.8);
        out.dh[i] = w * (0.25 + rockNoise(s / 58, 5, seed + 10) * 0.55 + Math.max(0, rockNoise(s / 130, 6, seed + 11) - 0.2) * 5.5);
        for (const b of bays) {
          const d = 1 - smooth(b.len / 2 - 4, b.len / 2 + 5, Math.abs(s - b.s));
          if (d <= 0) continue;
          const arr = b.side < 0 ? out.wl : out.wr;
          arr[i] = Math.max(arr[i], b.deep * d * w);
          out.dh[i] = Math.max(out.dh[i], b.deep * 0.42 * d * w);
        }
        if (s > until) {
          const r = hash(Math.round(s), 77, seed + 12);
          lining = old(s) ? Lining.Old : r < 0.24 ? Lining.Timber : r < 0.5 ? Lining.Arch : r < 0.7 ? Lining.Bare : r < 0.82 ? Lining.Concrete : Lining.Lagged;
          until = s + 60 + hash(Math.round(s), 78, seed + 13) * 130;
        }
        out.lining[i] = old(s) ? Lining.Old : lining;
      }
      out.bays.push(...bays.filter((b) => !old(b.s)));
    }
    return out;
  });
}

export function mineTunnels(): Tunnel[] {
  return (tunnels ??= makeTunnels());
}

/** Wartość tablicy profilu w punkcie `s`, liniowo między próbkami. */
export function along(t: Tunnel, a: Float32Array, s: number): number {
  const f = Math.max(0, Math.min(a.length - 1.0001, (s - t.s0) / CELL));
  const i = Math.floor(f);
  return a[i] + (a[i + 1] - a[i]) * (f - i);
}

/** Przyrost na metr w oczku, w którym leży `s`. */
export function slopeAt(t: Tunnel, a: Float32Array, s: number): number {
  const i = Math.max(0, Math.min(a.length - 2, Math.floor((s - t.s0) / CELL)));
  return (a[i + 1] - a[i]) / CELL;
}

/** Chodnik najbliższy punktowi: `s` wzdłuż osi, `lat` w bok od (krzywej) osi, `off` odległość od niej. */
function nearest(x: number, z: number): { p: Tunnel; s: number; lat: number; off: number } {
  const all = mineTunnels();
  let best = all[0], bs = 0, bl = 0, bd = Infinity;
  for (const p of all) {
    const s = p.alongX ? x : z, side = p.alongX ? z : x;
    // szybkie odrzucenie: oś odchyla się najwyżej o kilkadziesiąt metrów
    if (Math.abs(side - p.at) > bd + 90) continue;
    const lat = side - p.at - along(p, p.off, s);
    const over = Math.max(p.lo - s, 0, s - p.hi);
    const d = Math.hypot(over, lat);
    if (d < bd) { bd = d; best = p; bs = s; bl = lat; }
  }
  return { p: best, s: bs, lat: bl, off: bd };
}

/** Chodnik, którego oś łączy dwa węzły torów. */
export function tunnelOf(ax: number, az: number, bx: number, bz: number): Tunnel | null {
  const alongX = az === bz;
  return mineTunnels().find((t) => t.alongX === alongX && (alongX ? az : ax) === t.at && (alongX ? Math.min(ax, bx) : Math.min(az, bz)) >= t.lo && (alongX ? Math.max(ax, bx) : Math.max(az, bz)) <= t.hi) ?? null;
}

export interface TrackPoint { x: number; y: number; z: number; /** Zwrot jazdy i nachylenie (dodatnie = pod górę). */ yaw: number; grade: number }

/** Punkt na torze między węzłami A i B, `t` = 0..1. */
export function railPoint(ax: number, az: number, bx: number, bz: number, t: number): TrackPoint {
  const x = ax + (bx - ax) * t, z = az + (bz - az) * t;
  const tun = tunnelOf(ax, az, bx, bz);
  if (!tun) return { x, y: mineTrack(x, z), z, yaw: Math.atan2(bx - ax, bz - az), grade: 0 };
  const s = tun.alongX ? x : z, dir = Math.sign(tun.alongX ? bx - ax : bz - az) || 1;
  const off = along(tun, tun.off, s);
  // zwrot uśredniony na długości wózka, żeby nie szarpał na granicy próbek
  const da = (along(tun, tun.off, s + 3) - along(tun, tun.off, s - 3)) / 6, dy = (along(tun, tun.y, s + 1.2) - along(tun, tun.y, s - 1.2)) / 2.4;
  const px = tun.alongX ? x : x + off, pz = tun.alongX ? z + off : z;
  return { x: px, y: along(tun, tun.y, s), z: pz, yaw: tun.alongX ? Math.atan2(dir, da * dir) : Math.atan2(da * dir, dir), grade: dy * dir };
}

/** Poziom torów: w komorze i w grocie stały, w chodniku według profilu. */
export function mineTrack(x: number, z: number): number {
  for (const c of MINE_CHAMBERS) if (Math.abs(x - c.x) <= c.w / 2 + 2 && Math.abs(z - c.z) <= c.d / 2 + 2) return stationLevel(c.id);
  const cave = cavernAt(x, z);
  if (cave) return cave.level;
  const n = nearest(x, z);
  return along(n.p, n.p.y, n.s);
}

// ─────────────────────────────────────────────────────────────────────────────
//  Chodzenie
// ─────────────────────────────────────────────────────────────────────────────

/** Grunt pod nogami. `y` = obecna wysokość stóp: kładka liczy się tylko temu, kto na niej stoi (Infinity = najwyższa warstwa). */
export function mineGround(x: number, z: number, y = Infinity): number {
  const c = cavernAt(x, z);
  if (!c) return mineTrack(x, z);
  const u = x - c.x, v = z - c.z;
  let g = c.level + cavernFloor(c, u, v);
  for (const d of c.decks) {
    if (u < d.x0 || u > d.x1 || v < d.z0 || v > d.z1) continue;
    const t = d.axis === 'x' ? (u - d.x0) / (d.x1 - d.x0) : (v - d.z0) / (d.z1 - d.z0);
    const h = c.level + lerp(d.y0, d.y1, t);
    if (h > g && h <= y + 0.7) g = h;
  }
  return g;
}

const inChamber = (x: number, z: number, pad: number): boolean => MINE_CHAMBERS.some((r) => r.kind !== 'cavern' && Math.abs(x - r.x) <= r.w / 2 + pad && Math.abs(z - r.z) <= r.d / 2 + pad);

/** Wolna szerokość chodnika w punkcie: od `lo` do `hi` w bok od osi. */
function clearance(p: Tunnel, s: number, r: number): [number, number] {
  return [-(p.hw + along(p, p.wl, s) - 0.5 - r), p.hw + along(p, p.wr, s) - 0.5 - r];
}

function inTunnel(x: number, z: number, r: number): boolean {
  for (const p of mineTunnels()) {
    const s = p.alongX ? x : z;
    if (s < p.lo - p.hw + 0.5 + r || s > p.hi + p.hw - 0.5 - r) continue;
    const lat = (p.alongX ? z : x) - p.at - along(p, p.off, s);
    if (Math.abs(lat) > 20) continue;
    const [a, b] = clearance(p, s, r);
    if (lat >= a && lat <= b) return true;
  }
  return false;
}

/** Przesuwa punkt do wnętrza chodnika, jeśli wszedł w ścianę (ślizg wzdłuż niej). Komory i groty zostawia. */
export function mineSlide(x: number, z: number, r: number): { x: number; z: number } {
  if (inChamber(x, z, 0.5) || cavernAt(x, z, -1) || inTunnel(x, z, r)) return { x, z };
  const { p, s, lat } = nearest(x, z);
  const [a, b] = clearance(p, s, r);
  const l = Math.max(a, Math.min(b, lat)), c = Math.max(p.lo - p.hw + 0.5 + r, Math.min(p.hi + p.hw - 0.5 - r, s));
  const side = p.at + along(p, p.off, c) + l;
  return p.alongX ? { x: c, z: side } : { x: side, z: c };
}

/** Czy z miejsca (x, z) na wysokości `y` można zrobić krok do (nx, nz): bez wspinania, zeskoku, przenikania ścian i brodzenia po szyję. */
export function mineCanStep(x: number, z: number, y: number, nx: number, nz: number, radius: number): boolean {
  const c = cavernAt(nx, nz, 1) ?? cavernAt(x, z, 1);
  if (!c) return true;
  const len = Math.hypot(nx - x, nz - z);
  if (len < 1e-6) return true;
  const dx = (nx - x) / len, dz = (nz - z) / len;
  const u = nx - c.x, v = nz - c.z;
  // ściana groty (poza wlotami chodników)
  const track = nearest(nx, nz);
  const onTrack = track.off < track.p.hw - 0.4;
  if (!onTrack && cavernQ(c, u, v) > 0.955 && cavernQ(c, u, v) > cavernQ(c, x - c.x, z - c.z)) return false;
  const here = mineGround(x, z, y);
  const top = mineGround(nx, nz, y);
  if (Math.abs(top - here) > Math.max(0.25, len * MAX_CLIMB + 0.02)) return false;
  // krawędź wyczuwana na pół kroku naprzód, także skosem, żeby stopa nie zawisła nad przepaścią
  for (const [a, b] of [[dx, dz], [dx * 0.7 - dz * 0.7, dz * 0.7 + dx * 0.7], [dx * 0.7 + dz * 0.7, dz * 0.7 - dx * 0.7]]) {
    const ahead = mineGround(nx + a * 0.45, nz + b * 0.45, y);
    if (Math.abs(ahead - top) > 0.75) return false;
  }
  if (c.water !== undefined && top < c.level + c.water - 0.45 && top < here) return false;
  for (const p of c.pillars) {
    const d = Math.hypot(u - p.x, v - p.z), was = Math.hypot(x - c.x - p.x, z - c.z - p.z);
    // słup pod mostem nie zatrzymuje kogoś, kto idzie górą
    if (d < p.r + radius && d < was && !(p.r < 3.5 && top > c.level - 0.5 && c.decks.some((k) => u > k.x0 && u < k.x1 && v > k.z0 && v < k.z1))) return false;
  }
  return true;
}

/** Punkt, w którym da się stać, najbliższy podanemu (stary zapis, teleport): w razie czego oś toru. */
export function mineSafeSpot(x: number, z: number): { x: number; z: number } {
  if (inChamber(x, z, 0)) return { x, z };
  const c = cavernAt(x, z);
  if (c) return cavernQ(c, x - c.x, z - c.z) < 0.95 && (c.water === undefined || mineGround(x, z) > c.level + c.water - 0.4) ? { x, z } : { x: c.x, z: c.z };
  if (inTunnel(x, z, 0.3)) return { x, z };
  const { p, s } = nearest(x, z);
  const k = Math.max(p.lo, Math.min(p.hi, s)), side = p.at + along(p, p.off, k);
  return p.alongX ? { x: k, z: side } : { x: side, z: k };
}

/** Strop nad punktem (dla kamery). */
export function mineCeiling(x: number, z: number): number {
  const c = cavernAt(x, z);
  if (c) {
    const q = Math.min(1, cavernQ(c, x - c.x, z - c.z));
    return c.level + cavernDome(c, q);
  }
  for (const r of MINE_CHAMBERS) if (Math.abs(x - r.x) <= r.w / 2 && Math.abs(z - r.z) <= r.d / 2) return stationLevel(r.id) + r.height;
  const { p, s: at } = nearest(x, z);
  return along(p, p.y, at) + p.height + along(p, p.dh, at);
}

/** Pionowa ściana sięga tyle metrów nad tory, wyżej zaczyna się sklepienie. */
export const WALL_TOP = 7;

/** Wysokość sklepienia nad torami w odległości względnej `q` od środka. */
export function cavernDome(c: MineCavern, q: number): number {
  return WALL_TOP + (c.roof - WALL_TOP) * Math.pow(Math.max(0, 1 - Math.pow(Math.min(1, q), 2.3)), 1 / 2.3);
}

/** Kamera zostaje w wyrobisku: w grocie w obrysie, w komorze i chodniku między ścianami. */
export function mineCameraClamp(x: number, z: number, px: number, pz: number): { x: number; z: number } {
  const inside = (a: number, b: number): boolean => {
    const c = cavernAt(a, b);
    if (c) return cavernQ(c, a - c.x, b - c.z) < 0.95 || (nearest(a, b).off < 4.2);
    if (MINE_CHAMBERS.some((r) => Math.abs(a - r.x) <= r.w / 2 - 0.4 && Math.abs(b - r.z) <= r.d / 2 - 0.4)) return true;
    return inTunnel(a, b, 0.1);
  };
  if (inside(x, z)) return { x, z };
  let lo = 0, hi = 1;
  for (let i = 0; i < 7; i++) {
    const t = (lo + hi) / 2;
    if (inside(px + (x - px) * t, pz + (z - pz) * t)) lo = t; else hi = t;
  }
  return { x: px + (x - px) * lo, z: pz + (z - pz) * lo };
}

/** Otwory chodników w ścianie groty, we współrzędnych groty. */
export function cavernPorts(c: MineCavern): Array<{ alongX: boolean; side: 1 | -1; off: number; hw: number; h: number }> {
  const out: Array<{ alongX: boolean; side: 1 | -1; off: number; hw: number; h: number }> = [];
  for (const t of MINE_TUNNELS) {
    const alongX = t.z0 === t.z1;
    const off = alongX ? t.z0 - c.z : t.x0 - c.x;
    if (Math.abs(off) > (alongX ? c.d : c.w) / 2) continue;
    const [lo, hi] = alongX ? [Math.min(t.x0, t.x1), Math.max(t.x0, t.x1)] : [Math.min(t.z0, t.z1), Math.max(t.z0, t.z1)];
    const s = alongX ? c.x : c.z, half = (alongX ? c.w : c.d) / 2;
    if (s < lo - half || s > hi + half) continue;
    if (lo < s - half) out.push({ alongX, side: -1, off, hw: t.width / 2, h: t.height });
    if (hi > s + half) out.push({ alongX, side: 1, off, hw: t.width / 2, h: t.height });
  }
  return out;
}

/** Osie chodników do rysowania na mapie: rzeczywisty przebieg z zakrętami i głębokością, co `every` próbek. */
export function minePlan(every = 2): Array<Array<{ x: number; z: number; y: number }>> {
  return mineTunnels().map((t) => {
    const out: Array<{ x: number; z: number; y: number }> = [];
    const n = t.y.length - 1;
    for (let i = 0; i <= n; i = i === n ? n + 1 : Math.min(n, i + every)) {
      const s = t.s0 + i * CELL, o = t.at + t.off[i];
      out.push(t.alongX ? { x: s, z: o, y: t.y[i] } : { x: o, z: s, y: t.y[i] });
    }
    return out;
  });
}
