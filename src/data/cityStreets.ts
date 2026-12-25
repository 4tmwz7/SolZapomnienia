/**
 * cityStreets.ts — układ Solnogrodu: obrys, obwodnica, ulice, rzeka, dzielnice (bez THREE).
 * Miasto, które rosło 700 lat: owalne Stare Miasto z plantami, promieniste aleje,
 * dwa niepełne pierścienie, łukowate osiedla i tylko dwie (obrócone) kratki.
 * Wszystkie współrzędne to [x, z] w świecie gry; `width` = szerokość samej jezdni.
 */

export type CityPoint = [number, number];
export type StreetKind = 'aleja' | 'ulica' | 'uliczka' | 'bulwar';

/** Szerokość chodnika po każdej stronie jezdni. */
export const CITY_WALK: Readonly<Record<StreetKind, number>> = { aleja: 4.2, ulica: 2.6, uliczka: 1.4, bulwar: 3 };

export interface CityStreet {
  id: string;
  name?: string;
  kind: StreetKind;
  width: number;
  pts: CityPoint[];
}

export type CityStyle = 'oldtown' | 'center' | 'blocks' | 'industry' | 'commerce' | 'suburb' | 'park' | 'green' | 'allotments';

export interface CityArea {
  id: string;
  name: string;
  style: CityStyle;
  poly: CityPoint[];
}

export interface CityRiver {
  name: string;
  width: number;
  pts: CityPoint[];
  /** wyspa na rzece (w jej obrębie woda omija ląd) */
  island: CityPoint[];
}

export interface CitySquare { id: string; name: string; kind: 'rondo' | 'plac'; x: number; z: number; r: number }
export interface CityLandmark { id: string; name: string; x: number; z: number; yaw: number; r: number }

// ─────────────────────────────────────────────────────────────────────────────
//  Geometria
// ─────────────────────────────────────────────────────────────────────────────

/** Gładka łamana przez punkty kontrolne (Catmull-Rom), próbkowana co ok. `step` m. */
function smoothLine(ctrl: CityPoint[], closed = false, step = 30): CityPoint[] {
  const n = ctrl.length;
  const at = (i: number): CityPoint => (closed ? ctrl[((i % n) + n) % n] : ctrl[Math.max(0, Math.min(n - 1, i))]);
  const out: CityPoint[] = [];
  const last = closed ? n : n - 1;
  for (let i = 0; i < last; i++) {
    const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2);
    const len = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const m = Math.max(1, Math.round(len / step));
    for (let k = 0; k < m; k++) {
      const t = k / m, t2 = t * t, t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number): number => {
        const m1 = (c - a) * 0.38, m2 = (d - b) * 0.38;
        return (2 * t3 - 3 * t2 + 1) * b + (t3 - 2 * t2 + t) * m1 + (-2 * t3 + 3 * t2) * c + (t3 - t2) * m2;
      };
      out.push([Math.round(f(p0[0], p1[0], p2[0], p3[0]) * 10) / 10, Math.round(f(p0[1], p1[1], p2[1], p3[1]) * 10) / 10]);
    }
  }
  out.push(closed ? [out[0][0], out[0][1]] : [ctrl[n - 1][0], ctrl[n - 1][1]]);
  return out;
}

export function pointInCityPoly(x: number, z: number, poly: ReadonlyArray<readonly [number, number]>): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, az] = poly[i], [bx, bz] = poly[j];
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inside = !inside;
  }
  return inside;
}

function segDist(x: number, z: number, a: readonly [number, number], b: readonly [number, number]): number {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
}

function lineDist(x: number, z: number, pts: ReadonlyArray<CityPoint>): number {
  let best = Infinity;
  for (let i = 1; i < pts.length; i++) best = Math.min(best, segDist(x, z, pts[i - 1], pts[i]));
  return best;
}

const hash = (a: number, b: number): number => {
  let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

// ─────────────────────────────────────────────────────────────────────────────
//  Obrys, obwodnica, rzeka, tory
// ─────────────────────────────────────────────────────────────────────────────

/** Granica zabudowy: palce wzdłuż dróg wylotowych, między nimi kliny zieleni. */
export const CITY_OUTLINE: CityPoint[] = smoothLine([
  [2300, -7420], [2750, -7400], [2950, -6500], [3600, -5750], [4100, -6300], [4300, -7420], [4800, -7420], [4950, -6500],
  [5500, -5950], [6150, -6350], [6300, -7300], [6950, -7380], [7200, -6750], [8200, -6850], [9250, -7350], [9850, -7200],
  [9350, -6150], [8750, -5050], [9350, -4550], [10350, -4900], [11400, -4800], [11430, -4200], [10300, -3750], [9950, -3000],
  [10900, -2500], [11000, -1800], [10100, -1350], [10600, -900], [11450, -700], [11450, -300], [10600, -100], [9700, 500],
  [9300, 1300], [8500, 900], [8300, 350], [7500, 1150], [7400, 2000], [6600, 2450], [5700, 2450], [5250, 1650],
  [4450, 1300], [3700, 1900], [2850, 2450], [1600, 2450], [1550, 1900], [2300, 1350], [3050, 300], [3200, -600],
  [2450, -900], [1550, -1200], [1550, -2850], [2200, -3050], [2100, -3900], [1550, -4300], [1550, -4800], [2500, -5050],
  [2650, -5600], [1900, -6300], [1550, -6700], [1600, -7000],
], true, 220);

/** Oś obwodnicy (zamknięta: ostatni punkt = pierwszy). */
export const CITY_RING: CityPoint[] = smoothLine([
  [1800, -6800], [2500, -7180], [3540, -7300], [4500, -7310], [5550, -6850], [6600, -7150], [7540, -7300], [8400, -6780],
  [9500, -7120], [10350, -6450], [10950, -5650], [11260, -4540], [10820, -3400], [11050, -2150], [11270, -1400], [11280, -500],
  [10850, 620], [9950, 1380], [8800, 1760], [7540, 2300], [6120, 2295], [5050, 1930], [3540, 2300], [2500, 2150],
  [1700, 2300], [1760, 1300], [1740, 210], [2050, -720], [1710, -1500], [1705, -2475], [2080, -3550], [1740, -4540],
  [2000, -5750],
], true, 40);
export const CITY_RING_WIDTH = 16;

const RIVER_PTS = smoothLine([
  [11600, -5650], [10250, -4720], [9100, -4150], [7950, -3760], [7100, -3500], [6600, -3440], [6050, -3360], [5350, -3090],
  [4650, -2930], [3900, -2980], [3300, -2830], [2700, -2900], [2050, -3030], [1400, -3120],
], false, 40);

export const CITY_RIVER: CityRiver = {
  name: 'Słonka',
  width: 30,
  pts: RIVER_PTS,
  island: smoothLine([[6330, -3400], [6520, -3455], [6760, -3485], [6900, -3470], [6720, -3425], [6500, -3390]], true, 20),
};

/** Kolej: z zachodu przez dworzec na wschód, ukośnie przez ulice. */
export const CITY_RAIL: CityPoint[] = smoothLine([
  [1450, -900], [2600, -1020], [3500, -1090], [4130, -1040], [5000, -880], [6300, -640], [7600, -720], [8700, -1280], [9900, -1600], [11550, -1750],
], false, 40);

/** Czy punkt leży bliżej niż `d` od osi toru: nic tam nie rośnie i nie stoi. */
export function onRail(x: number, z: number, d: number): boolean {
  if (z < -1750 - d || z > -600 + d) return false;
  for (let i = 1; i < CITY_RAIL.length; i++) {
    const a = CITY_RAIL[i - 1], b = CITY_RAIL[i];
    if (x > Math.min(a[0], b[0]) - d && x < Math.max(a[0], b[0]) + d && segDist(x, z, a, b) < d) return true;
  }
  return false;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Punkty, placów i ronda, punkty orientacyjne
// ─────────────────────────────────────────────────────────────────────────────

/** Stare Miasto: owal wokół Placu Wyborczego. */
const OLD = { x: 6500, z: -2510, rx: 640, rz: 450, tilt: 0.16 };
function oval(k: number, a: number, wob = 0): CityPoint {
  const w = 1 + Math.sin(a * 3 + 1.3) * wob + Math.sin(a * 5 + 0.4) * wob * 0.6;
  const u = Math.cos(a) * OLD.rx * k * w, v = Math.sin(a) * OLD.rz * k * w;
  const c = Math.cos(OLD.tilt), s = Math.sin(OLD.tilt);
  return [Math.round(OLD.x + u * c - v * s), Math.round(OLD.z + u * s + v * c)];
}
const ovalRing = (k: number, wob: number, n = 40): CityPoint[] => Array.from({ length: n }, (_, i) => oval(k, (i / n) * Math.PI * 2, wob));

export const CITY_SQUARES: CitySquare[] = [
  { id: 'plac_wyborczy', name: 'Plac Wyborczy', kind: 'plac', x: 6500, z: -2510, r: 130 },
  { id: 'rondo_zachodnie', name: 'Rondo Hutników', kind: 'rondo', x: 5230, z: -2560, r: 34 },
  { id: 'rondo_wschodnie', name: 'Rondo Trzydziestolecia', kind: 'rondo', x: 7830, z: -2430, r: 34 },
  { id: 'rondo_polnocne', name: 'Rondo Solne', kind: 'rondo', x: 6590, z: -4150, r: 34 },
  { id: 'rondo_poludniowe', name: 'Rondo Górników', kind: 'rondo', x: 6020, z: -1200, r: 30 },
  { id: 'plac_dworcowy', name: 'Plac Dworcowy', kind: 'plac', x: 4130, z: -1190, r: 55 },
  { id: 'plac_tysiaclecia', name: 'Plac Tysiąclecia', kind: 'plac', x: 8750, z: -2420, r: 50 },
  { id: 'rynek_przedmiejski', name: 'Rynek na Przedmieściu', kind: 'plac', x: 9050, z: 700, r: 46 },
];

/** 14 budowli widocznych z daleka. `r` = promień placu, który zostaje dla nich wolny. */
export const CITY_LANDMARKS: CityLandmark[] = [
  { id: 'palacSoli', name: 'Dom Soli', x: 6930, z: -3060, yaw: -0.3, r: 100 },
  { id: 'bliznieta', name: 'Bliźnięta Solne', x: 5820, z: -1900, yaw: 0.55, r: 90 },
  { id: 'krysztal', name: 'Wieża „Kryształ”', x: 7500, z: -2680, yaw: 0.25, r: 90 },
  { id: 'spodek', name: 'Talerz (hala widowiskowa)', x: 8960, z: -3170, yaw: 0.4, r: 110 },
  { id: 'superjednostka', name: 'Superjednostka', x: 3120, z: -3420, yaw: 0.56, r: 130 },
  { id: 'chlodnie', name: 'Chłodnie „Halit”', x: 4620, z: -4650, yaw: -0.24, r: 120 },
  { id: 'komin', name: 'Wielki Komin', x: 5350, z: -4950, yaw: -0.24, r: 80 },
  { id: 'kosciol', name: 'Kościół Kryształ', x: 6930, z: -5920, yaw: 0.2, r: 80 },
  { id: 'dworzec', name: 'Dworzec Solnogród Handlowy', x: 4130, z: -1105, yaw: Math.PI + 0.06, r: 90 },
  { id: 'iglica', name: 'Iglica telewizyjna', x: 8900, z: -1050, yaw: 0, r: 70 },
  { id: 'grzybek', name: 'Grzybek (wieża ciśnień)', x: 2750, z: -1180, yaw: 0, r: 50 },
  { id: 'falowiec', name: 'Wielki Falowiec', x: 4600, z: 520, yaw: 0.3, r: 130 },
  { id: 'hotel', name: 'Hotel Solny', x: 7260, z: -2130, yaw: -0.5, r: 100 },
  { id: 'budowa', name: 'Budowa „Tysiąclatka”', x: 7450, z: -5320, yaw: 0.15, r: 100 },
];

/** Miejsca fabularne i usługowe: [x, z, promień bez jezdni]. Test porównuje je z danymi gry. */
export const CITY_KEEPS: ReadonlyArray<readonly [number, number, number]> = [
  // wnętrza, ratusz, lokale
  [6500, -2590, 70], [6320, -2432, 24], [6720, -2394, 26], [5100, -4215, 55], [6440, -2420, 14], [5600, -4380, 80], [5135, -4225, 16],
  // stacje CPN, sklepy, usługi, garaże
  [3540, 2250, 22], [7540, 2250, 22], [3540, -7250, 22], [7540, -7250, 22], [11210, -4540, 22], [11210, -540, 22], [1790, -4540, 22], [1790, 210, 22],
  [3540, -2540, 30], [4540, -1540, 30], [9540, -2540, 30], [6540, -5540, 30], [5540, 460, 30],
  [6860, -2620, 26], [6160, -2180, 26], [2880, -3120, 26], [8620, -3620, 26], [4620, -2120, 26], [4880, 380, 26], [6880, -5620, 26], [9120, 880, 26],
  [6370, -2310, 24], [4200, -1800, 30], [6720, -2380, 24], [1880, -2380, 34], [6120, 2820, 44],
  [10800, -5400, 22], [9600, 1900, 22],
  // fabuła
  [1724, -7060, 8], [1791, -2207, 8], [1809, -2206, 8], [2508, -2804, 8], [3000, -3250, 8], [3012, -3185, 8], [3012, -3062, 8], [3012, -3074, 8], [3012, -3120, 8],
  [4200, -1650, 8], [4200, -1830, 8], [5088, -4190, 8], [5100, -4200, 8], [5108, -4194, 8], [5116, -4191, 8], [5563, -4311, 8], [5580, -4308, 8], [5600, -4296, 8], [5601, -4310, 8], [5622, -4310, 8],
  [6320, -2420, 8], [6420, -2650, 12], [6430, -2455, 8], [6460, -2490, 8], [6474, -2540, 8], [6482, -2552, 8], [6500, -2575, 8], [6500, -2455, 8], [6510, -2420, 12], [6524, -2556, 8], [6538, -2494, 8], [6568, -2470, 8], [6575, -2480, 8], [6584, -2489, 8],
  [6900, -2100, 12], [7084, -1626, 8], [7098, -1612, 8], [7106, -1626, 8], [7125, -1625, 8], [7127, -1710, 8], [7127, -1512, 8], [7166, -1704, 8], [7170, -1700, 8], [7250, -1500, 8],
];

// ─────────────────────────────────────────────────────────────────────────────
//  Dzielnice
// ─────────────────────────────────────────────────────────────────────────────

const blob = (ctrl: CityPoint[]): CityPoint[] => smoothLine(ctrl, true, 60);

export const CITY_AREAS: CityArea[] = [
  // parki najpierw: mają pierwszeństwo przed dzielnicami
  { id: 'park_centralny', name: 'Park Centralny', style: 'park', poly: blob([[5520, -3050], [5720, -3180], [6050, -3230], [6330, -3160], [6420, -3030], [6150, -2960], [5900, -2830], [5700, -2720], [5560, -2830]]) },
  { id: 'park_poludniowy', name: 'Park Południowy', style: 'park', poly: blob([[7000, -1730], [7200, -1790], [7430, -1680], [7520, -1460], [7380, -1270], [7120, -1240], [6980, -1420]]) },
  { id: 'park_zachodni', name: 'Park Zachodni', style: 'park', poly: blob([[2750, -4700], [3050, -4780], [3280, -4600], [3220, -4330], [2950, -4230], [2720, -4420]]) },
  { id: 'park_polnocny', name: 'Park Północny', style: 'park', poly: blob([[7980, -5950], [8300, -6070], [8540, -5850], [8480, -5560], [8180, -5460], [7960, -5660]]) },
  { id: 'stare_miasto', name: 'Stare Miasto', style: 'oldtown', poly: ovalRing(1, 0.035, 48) },
  { id: 'srodmiescie', name: 'Śródmieście', style: 'center', poly: [[5450, -2700], [5750, -3120], [6450, -3290], [7200, -3340], [7720, -3100], [7880, -2430], [7600, -1880], [6900, -1560], [6100, -1580], [5500, -1980]] },
  { id: 'przemyslowa', name: 'Dzielnica Przemysłowa', style: 'industry', poly: [[4050, -3500], [4700, -3160], [5650, -3450], [6420, -3600], [6450, -4700], [5900, -5300], [4900, -5500], [4150, -4900]] },
  { id: 'handlowa', name: 'Strefa Handlowo-Usługowa', style: 'commerce', poly: [[3300, -2450], [4400, -2500], [5150, -2400], [5400, -1900], [5000, -1150], [4100, -1100], [3350, -1250], [3050, -1800]] },
  { id: 'sloneczne', name: 'Osiedle Słoneczne', style: 'blocks', poly: [[2200, -3750], [2900, -4100], [4000, -3850], [4450, -3250], [4300, -2650], [3350, -2500], [2300, -2650]] },
  { id: 'tysiaclecia', name: 'Osiedle Tysiąclecia', style: 'blocks', poly: [[7800, -3500], [8800, -3950], [9900, -3650], [9850, -2900], [10700, -2500], [10700, -1900], [9700, -1600], [8500, -1600], [7900, -2000]] },
  { id: 'gornikow', name: 'Osiedle Górników', style: 'blocks', poly: [[3500, -450], [4800, -700], [6000, -450], [6700, -150], [6550, 900], [5700, 1500], [4600, 1100], [3500, 1200], [3200, 400]] },
  { id: 'polnocne', name: 'Osiedle Północne', style: 'blocks', poly: [[6700, -4500], [7600, -4400], [8350, -4850], [8600, -5450], [8100, -6500], [7100, -6550], [6300, -6000], [6450, -5000]] },
  { id: 'dzialki_zachod', name: 'Ogródki działkowe „Słonecznik”', style: 'allotments', poly: [[2150, -900], [2900, -750], [2950, 0], [2500, 300], [2150, -100]] },
  { id: 'dzialki_wschod', name: 'Ogródki działkowe „Kryształek”', style: 'allotments', poly: [[9500, -4500], [10300, -4650], [10450, -4200], [10000, -3950], [9550, -4100]] },
  // wszystko poza powyższymi, a w obrysie, to przedmieścia
];

export const CITY_SUBURB_NAME = 'Przedmieścia';

let areaBoxes: number[][] | null = null;

/** Dzielnica w punkcie (null = poza miastem). */
export function cityAreaAt(x: number, z: number): CityArea | null {
  areaBoxes ??= CITY_AREAS.map(({ poly }) => {
    const xs = poly.map((p) => p[0]), zs = poly.map((p) => p[1]);
    return [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  });
  for (let i = 0; i < areaBoxes.length; i++) {
    const b = areaBoxes[i];
    if (x >= b[0] && x <= b[1] && z >= b[2] && z <= b[3] && pointInCityPoly(x, z, CITY_AREAS[i].poly)) return CITY_AREAS[i];
  }
  return inCity(x, z) ? SUBURB_AREA : null;
}
const SUBURB_AREA: CityArea = { id: 'przedmiescia', name: CITY_SUBURB_NAME, style: 'suburb', poly: CITY_OUTLINE };

// Obrys ma setki odcinków, a pytań są miliony (panorama, teren), więc odcinki leżą w pasach wg z.
const OUTLINE_BAND = 32;
const outlineBox = [Infinity, -Infinity, Infinity, -Infinity];
for (const [x, z] of CITY_OUTLINE) {
  outlineBox[0] = Math.min(outlineBox[0], x);
  outlineBox[1] = Math.max(outlineBox[1], x);
  outlineBox[2] = Math.min(outlineBox[2], z);
  outlineBox[3] = Math.max(outlineBox[3], z);
}
const outlineBands: number[][] = Array.from({ length: Math.floor((outlineBox[3] - outlineBox[2]) / OUTLINE_BAND) + 1 }, () => []);
CITY_OUTLINE.forEach(([bx, bz], i) => {
  const [ax, az] = CITY_OUTLINE[i ? i - 1 : CITY_OUTLINE.length - 1];
  const b1 = Math.floor((Math.max(az, bz) - outlineBox[2]) / OUTLINE_BAND);
  for (let b = Math.floor((Math.min(az, bz) - outlineBox[2]) / OUTLINE_BAND); b <= b1; b++) outlineBands[b].push(bx, bz, ax, az);
});

export function inCity(x: number, z: number): boolean {
  if (!(x >= outlineBox[0] && x <= outlineBox[1] && z >= outlineBox[2] && z <= outlineBox[3])) return false;
  const e = outlineBands[Math.floor((z - outlineBox[2]) / OUTLINE_BAND)];
  let inside = false;
  for (let i = 0; i < e.length; i += 4) {
    if (e[i + 1] > z !== e[i + 3] > z && x < ((e[i + 2] - e[i]) * (z - e[i + 1])) / (e[i + 3] - e[i + 1]) + e[i]) inside = !inside;
  }
  return inside;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Ulice główne (rysowane ręcznie)
// ─────────────────────────────────────────────────────────────────────────────

const WIDTH: Record<StreetKind, number> = { aleja: 16, ulica: 9, uliczka: 5.5, bulwar: 8 };
const streets: CityStreet[] = [];
function road(id: string, kind: StreetKind, name: string | undefined, pts: CityPoint[], width = WIDTH[kind]): void {
  streets.push({ id, name, kind, width, pts });
}
const main = (id: string, name: string, ctrl: CityPoint[], kind: StreetKind = 'aleja'): void => road(id, kind, name, smoothLine(ctrl, false, 30));

// promieniste aleje: od plant do obwodnicy
main('solna', 'Aleja Solna', [oval(1, Math.PI), [5230, -2560], [4400, -2620], [3540, -2610], [2700, -2540], [2100, -2500], [1705, -2475]]);
main('handlowa', 'Aleja Handlowa', [oval(1, 2.55), [5500, -1960], [4900, -1650], [4200, -1580], [3200, -1580], [2400, -1500], [1710, -1500]]);
main('gornicza', 'Aleja Górników', [oval(1, 1.62), [6330, -1700], [6020, -1200], [5640, -300], [5450, 420], [5700, 1300], [6120, 2295]]);
main('wschodnia', 'Aleja Podgórska', [oval(1, 0.72), [7600, -1900], [8100, -1100], [8950, -450], [9950, -150], [10700, -380], [11280, -500]]);
main('tysiaclecia', 'Aleja Tysiąclecia', [oval(1, 0.05), [7830, -2430], [8750, -2420], [9540, -2480], [10400, -2250], [11050, -2150]]);
main('solankowa', 'Aleja Nadrzeczna', [oval(1, -0.45), [7750, -3050], [8620, -3555], [9500, -3900], [10400, -4300], [10950, -4330], [11250, -4400]]);
main('polnocna', 'Aleja Północna', [oval(1, -1.45), [6580, -3300], [6590, -4150], [6480, -4900], [6480, -5540], [6560, -6300], [6600, -7150]]);
main('lotnicza', 'Aleja Lotnicza', [oval(1, -2.25), [5750, -3200], [5150, -3700], [4520, -4300], [4350, -5200], [4480, -6300], [4500, -7310]]);
main('zdrojowa', 'Aleja Zdrojowa', [oval(1, -2.75), [5400, -2950], [4400, -3350], [3600, -3900], [2600, -4150], [1740, -4540]]);
main('poligonowa', 'Aleja Młodych', [[6590, -4150], [7500, -4200], [8150, -4900], [8700, -5900], [9500, -7120]]);
main('lipowa', 'Ulica Lipowiecka', [[2600, -4150], [2900, -5000], [2850, -5800], [2500, -6600], [2500, -7180]], 'ulica');

// pierścień I (bez południowego zachodu)
main('pierscien1a', 'Obwód Śródmiejski', [[5500, -1960], [5230, -2560], [5400, -2950], [5750, -3200], [6580, -3300], [7300, -3250], [7750, -3050], [7830, -2430], [7600, -1900], [6900, -1500], [6330, -1700]], 'ulica');
// pierścień II (otwarty od wschodu i południa)
main('pierscien2', 'Aleja Pierścieniowa', [[9950, -150], [8950, -450], [7600, -720], [6300, -900], [6020, -1200], [5000, -1150], [4130, -1190], [3200, -1580], [2850, -2100], [2700, -2540], [2700, -2900], [2800, -3400], [3600, -3900], [4520, -4300], [5500, -4600], [6480, -4900], [7500, -4850], [8150, -4900]]);
main('pierscien3', 'Ulica Zewnętrzna', [[8150, -4900], [9000, -4300], [9500, -3900], [9800, -3200], [9350, -2470], [9700, -1600], [9950, -150], [9900, 600], [9050, 700], [8300, 0], [7400, -100], [6300, 100], [5640, -300]], 'ulica');
main('poludniowa', 'Ulica Południowa', [[5450, 420], [4500, 700], [3700, 1500], [3000, 2000], [2500, 2150]], 'ulica');
main('przedmiejska', 'Ulica Przedmiejska', [[9050, 700], [8500, 1300], [7600, 1600], [6700, 1500], [5700, 1300]], 'ulica');
main('zachodnia', 'Ulica Działkowa', [[1740, 210], [2600, 500], [3500, 300], [4500, -200], [5640, -300]], 'ulica');

// krótkie dojazdy do dróg wylotowych, które kończą się poza obwodnicą
road('wylot_zdrojowy', 'ulica', undefined, [[1800, -6800], [1700, -6800]]);
road('wylot_lipowiec', 'ulica', undefined, [[2500, -7180], [2500, -7300]]);
road('wylot_poligon', 'ulica', undefined, [[9500, -7120], [9500, -7300]]);

// planty i Stare Miasto
road('planty', 'ulica', 'Planty', smoothLine(ovalRing(1, 0.035, 36), true, 25), 9);
{
  // krzywe uliczki od rynku do bram w plantach
  const gates = [0.05, 0.72, 1.62, 2.55, Math.PI, -2.6, -1.45, -0.45];
  gates.forEach((a, i) => {
    const bend = (i % 2 ? 1 : -1) * 0.14;
    road(`staromiejska_${i}`, 'uliczka', ['Grodzka', 'Solarzy', 'Mostowa', 'Garbary', 'Żupna', 'Piwna', 'Kanonicza', 'Sukiennicza'][i],
      smoothLine([oval(0.43, a), oval(0.58, a + bend), oval(0.76, a - bend * 0.5), oval(1, a)], false, 18));
  });
  road('rynek', 'uliczka', 'Rynek', smoothLine(ovalRing(0.43, 0.02, 24), true, 18));
  const inner = ovalRing(0.66, 0.09, 30);
  road('pierscien_sm', 'uliczka', 'Zaułek Murowy', smoothLine(inner, true, 18), 5);
}

// bulwary po obu brzegach rzeki
function offsetLine(pts: CityPoint[], d: number): CityPoint[] {
  return pts.map((p, i): CityPoint => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [Math.round((p[0] - ((b[1] - a[1]) / len) * d) * 10) / 10, Math.round((p[1] + ((b[0] - a[0]) / len) * d) * 10) / 10];
  });
}

// ─────────────────────────────────────────────────────────────────────────────
//  Ulice lokalne: generowane z wzoru dzielnicy, przycinane i dołączane do sieci
// ─────────────────────────────────────────────────────────────────────────────

function riverDist(x: number, z: number): number {
  return lineDist(x, z, CITY_RIVER.pts);
}

/** Siatka przestrzenna odcinków ulic — do zapytań o najbliższą ulicę. */
const CELL = 128;
const grid = new Map<number, Array<[number, number]>>();
const gkey = (i: number, j: number): number => i * 100003 + j;
function index(si: number): void {
  const pts = streets[si].pts;
  for (let k = 1; k < pts.length; k++) {
    const a = pts[k - 1], b = pts[k];
    for (let i = Math.floor(Math.min(a[0], b[0]) / CELL); i <= Math.floor(Math.max(a[0], b[0]) / CELL); i++) {
      for (let j = Math.floor(Math.min(a[1], b[1]) / CELL); j <= Math.floor(Math.max(a[1], b[1]) / CELL); j++) {
        const key = gkey(i, j);
        let list = grid.get(key);
        if (!list) grid.set(key, (list = []));
        list.push([si, k]);
      }
    }
  }
}

export interface NearStreet {
  street: CityStreet;
  /** odległość od osi jezdni */
  dist: number;
  x: number;
  z: number;
  /** jednostkowa styczna ulicy */
  tx: number;
  tz: number;
}

/** Najbliższa ulica (obwodnica ma id „obwodnica”) w promieniu `max` metrów. */
/** Odcinki ulic, których jezdnia z chodnikiem sięga koła (x, z, r): ax, az, bx, bz, połowa z chodnikiem. */
export function pavedNear(x: number, z: number, r: number): Array<readonly [number, number, number, number, number]> {
  const out: Array<readonly [number, number, number, number, number]> = [], seen = new Set<string>();
  const pad = r + 16;
  for (let i = Math.floor((x - pad) / CELL); i <= Math.floor((x + pad) / CELL); i++) {
    for (let j = Math.floor((z - pad) / CELL); j <= Math.floor((z + pad) / CELL); j++) {
      for (const [si, k] of grid.get(gkey(i, j)) ?? []) {
        const id = `${si}:${k}`;
        if (seen.has(id)) continue;
        seen.add(id);
        const s = streets[si], a = s.pts[k - 1], b = s.pts[k], half = s.width / 2 + CITY_WALK[s.kind];
        if (segDist(x, z, a, b) < half + r) out.push([a[0], a[1], b[0], b[1], half]);
      }
    }
  }
  return out;
}

export function nearestStreet(x: number, z: number, max = 600, skip?: string): NearStreet | null {
  // zapytania bywają o kilkanaście metrów: komórki i odcinki poza zasięgiem odpadają przed liczeniem
  let best: CityStreet | null = null, bd = max, bx = 0, bz = 0, bk = 0;
  const reach = Math.ceil(max / CELL);
  const ci = Math.floor(x / CELL), cj = Math.floor(z / CELL);
  for (let ring = 0; ring <= reach; ring++) {
    if (best && bd < (ring - 1) * CELL) break;
    for (let i = ci - ring; i <= ci + ring; i++) {
      const ox = Math.max(i * CELL - x, x - (i + 1) * CELL, 0);
      if (ox > bd) continue;
      for (let j = cj - ring; j <= cj + ring; j++) {
        if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== ring) continue;
        const oz = Math.max(j * CELL - z, z - (j + 1) * CELL, 0);
        if (ox * ox + oz * oz > bd * bd) continue;
        const list = grid.get(gkey(i, j));
        if (!list) continue;
        for (const [si, k] of list) {
          const s = streets[si];
          if (s.id === skip) continue;
          const a = s.pts[k - 1], b = s.pts[k];
          if (Math.min(a[0], b[0]) - bd > x || Math.max(a[0], b[0]) + bd < x || Math.min(a[1], b[1]) - bd > z || Math.max(a[1], b[1]) + bd < z) continue;
          const dx = b[0] - a[0], dz = b[1] - a[1];
          const l2 = dx * dx + dz * dz || 1;
          const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l2));
          const px = a[0] + dx * t, pz = a[1] + dz * t;
          const d = Math.hypot(x - px, z - pz);
          if (d <= max && (!best || d < bd)) {
            best = s; bd = d; bx = px; bz = pz; bk = k;
          }
        }
      }
    }
  }
  if (!best) return null;
  const a = best.pts[bk - 1], b = best.pts[bk], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.sqrt(dx * dx + dz * dz || 1);
  return { street: best, dist: bd, x: bx, z: bz, tx: dx / l, tz: dz / l };
}

/** Czy punkt leży na rondzie: jezdnia sięga tam dalej niż osie dochodzących ulic. */
export const onRondo = (x: number, z: number, pad: number): boolean =>
  CITY_SQUARES.some((q) => q.kind === 'rondo' && Math.abs(x - q.x) < q.r + pad && Math.abs(z - q.z) < q.r + pad && Math.hypot(x - q.x, z - q.z) < q.r + pad);

road('obwodnica', 'aleja', 'Obwodnica', CITY_RING, CITY_RING_WIDTH);
for (let i = 0; i < streets.length; i++) index(i);

const nearKeep = (x: number, z: number, half: number): boolean => CITY_KEEPS.some(([a, b, r]) => Math.abs(x - a) < r + half && Math.abs(z - b) < r + half && Math.hypot(x - a, z - b) < r + half);
const inPark = (x: number, z: number): boolean => CITY_AREAS.some((a) => a.style === 'park' && pointInCityPoly(x, z, a.poly));

const onLandmark = (x: number, z: number, half: number): boolean => CITY_LANDMARKS.some((l) => Math.hypot(x - l.x, z - l.z) < l.r + half);

/** Czy punkt ulicy lokalnej jest dopuszczalny. */
function allowed(x: number, z: number, half: number, tx: number, tz: number, river = 34): boolean {
  if (!inCity(x, z)) return false;
  if (riverDist(x, z) < river) return false;
  if (inPark(x, z)) return false;
  if (nearKeep(x, z, half + 2)) return false;
  for (const l of CITY_LANDMARKS) if (Math.hypot(x - l.x, z - l.z) < l.r + half) return false;
  if (lineDist(x, z, CITY_RAIL) < 14 && Math.abs(tx) > 0.8) return false;
  const n = nearestStreet(x, z, 60);
  // nie dublujemy równoległych jezdni
  if (n && Math.abs(n.tx * tx + n.tz * tz) > 0.82 && n.dist < 44) return false;
  return true;
}

let localId = 0;
/** Tnie linię na dozwolone odcinki, końce dociąga do sąsiedniej ulicy. */
function local(line: CityPoint[], kind: StreetKind, width = WIDTH[kind], river = 34, minLen = 90, name?: string): void {
  let run: CityPoint[] = [];
  const flush = (): void => {
    if (run.length > 1) {
      let len = 0;
      for (let i = 1; i < run.length; i++) len += Math.hypot(run[i][0] - run[i - 1][0], run[i][1] - run[i - 1][1]);
      if (len >= minLen) {
        const connect = (end: CityPoint, prev: CityPoint): CityPoint | null => {
          const dx = end[0] - prev[0], dz = end[1] - prev[1], l = Math.hypot(dx, dz) || 1;
          // najpierw przedłużenie prosto, potem najkrótsze dojście
          for (let s = 4; s <= 190; s += 4) {
            const x = end[0] + (dx / l) * s, z = end[1] + (dz / l) * s;
            const n = nearestStreet(x, z, 8);
            if (n) return [n.x, n.z];
            if (riverDist(x, z) < river || nearKeep(x, z, width / 2 + 1) || inPark(x, z) || onLandmark(x, z, width / 2)) break;
          }
          const n = nearestStreet(end[0], end[1], 130);
          if (!n) return null;
          for (let t = 0.1; t < 1; t += 0.1) {
            const x = end[0] + (n.x - end[0]) * t, z = end[1] + (n.z - end[1]) * t;
            if (riverDist(x, z) < river || nearKeep(x, z, width / 2 + 1) || onLandmark(x, z, width / 2)) return null;
          }
          return [n.x, n.z];
        };
        const head = connect(run[0], run[1]), tail = connect(run[run.length - 1], run[run.length - 2]);
        if (head || tail) {
          const pts = [...(head ? [head] : []), ...run, ...(tail ? [tail] : [])];
          streets.push({ id: `l${localId++}`, name, kind, width, pts });
          index(streets.length - 1);
        }
      }
    }
    run = [];
  };
  for (let i = 0; i < line.length; i++) {
    const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    if (allowed(line[i][0], line[i][1], width / 2, (b[0] - a[0]) / l, (b[1] - a[1]) / l, river)) run.push(line[i]);
    else flush();
  }
  flush();
}

// bulwary
for (const side of [1, -1]) local(offsetLine(CITY_RIVER.pts, side * 30), 'bulwar', 8, 24, 140, side > 0 ? 'Bulwar Flisaków' : 'Bulwar Warzelników');

const areaById = (id: string): CityArea => CITY_AREAS.find((a) => a.id === id)!;

function bounds(poly: CityPoint[]): { cx: number; cz: number; r: number } {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const [x, z] of poly) {
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
  }
  return { cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, r: Math.hypot(x1 - x0, z1 - z0) / 2 };
}

/**
 * Równoległe ulice pod kątem `angle`, co `gap` metrów; `wave` = [amplituda, długość fali] daje zakola.
 * Linie są przycinane do wielokąta dzielnicy.
 */
function family(poly: CityPoint[], angle: number, gap: number, kind: StreetKind, wave: readonly [number, number] = [0, 1], jitter = 0, width = WIDTH[kind]): void {
  const { cx, cz, r } = bounds(poly);
  const ux = Math.cos(angle), uz = Math.sin(angle);
  let k = 0;
  for (let v = -r + gap * 0.5; v < r; v += gap + (hash(k, Math.round(cx)) - 0.5) * jitter * 2, k++) {
    let line: CityPoint[] = [];
    const flush = (): void => {
      if (line.length > 2) local(line, kind, width);
      line = [];
    };
    for (let u = -r; u <= r; u += 24) {
      const off = v + Math.sin((u / wave[1]) * Math.PI * 2 + k * 1.9) * wave[0];
      const x = Math.round((cx + ux * u - uz * off) * 10) / 10, z = Math.round((cz + uz * u + ux * off) * 10) / 10;
      if (pointInCityPoly(x, z, poly)) line.push([x, z]);
      else flush();
    }
    flush();
  }
}

/** Łuki wokół punktu (osiedla w półkola). */
function crescents(poly: CityPoint[], cx: number, cz: number, radii: number[], kind: StreetKind): void {
  for (const r of radii) {
    let line: CityPoint[] = [];
    const flush = (): void => {
      if (line.length > 2) local(line, kind);
      line = [];
    };
    const da = 24 / r;
    for (let a = -Math.PI; a <= Math.PI + da; a += da) {
      const x = Math.round((cx + Math.cos(a) * r) * 10) / 10, z = Math.round((cz + Math.sin(a) * r) * 10) / 10;
      if (pointInCityPoly(x, z, poly)) line.push([x, z]);
      else flush();
    }
    flush();
  }
}

// śródmieście: ukośne kwartały różnej wielkości
family(areaById('srodmiescie').poly, -0.3, 300, 'ulica', [46, 820], 70);
family(areaById('srodmiescie').poly, 1.22, 330, 'ulica', [55, 940], 80);
// wielka płyta: jedyna wyraźna kratka, obrócona o 17°
family(areaById('tysiaclecia').poly, 0.3, 270, 'ulica', [0, 1], 30);
family(areaById('tysiaclecia').poly, 0.3 + Math.PI / 2, 330, 'ulica', [0, 1], 40);
// przemysł: kratka obrócona o −14°
family(areaById('przemyslowa').poly, -0.24, 300, 'ulica', [0, 1], 40, 10);
family(areaById('przemyslowa').poly, -0.24 + Math.PI / 2, 420, 'ulica', [0, 1], 60, 10);
// Słoneczne: półkola wokół jednego środka
crescents(areaById('sloneczne').poly, 3300, -2450, [330, 560, 800, 1040, 1280, 1520], 'ulica');
family(areaById('sloneczne').poly, -1.9, 520, 'ulica', [40, 700], 80);
// Górników: zakola
family(areaById('gornikow').poly, 0.14, 250, 'ulica', [85, 1150], 40);
family(areaById('gornikow').poly, 1.45, 620, 'ulica', [60, 800], 90);
// Północne: pętle
crescents(areaById('polnocne').poly, 7500, -5450, [260, 520, 790, 1040], 'ulica');
family(areaById('polnocne').poly, 0.75, 500, 'ulica', [45, 640], 60);
// handel: szerokie, nieregularne działki
family(areaById('handlowa').poly, 0.42, 330, 'ulica', [35, 1000], 60);
family(areaById('handlowa').poly, 1.85, 380, 'ulica', [25, 700], 70);
// działki: wąskie alejki
family(areaById('dzialki_zachod').poly, 0.2, 90, 'uliczka', [8, 300], 6, 4);
family(areaById('dzialki_wschod').poly, -0.4, 90, 'uliczka', [8, 300], 6, 4);
// przedmieścia: kręte ulice w trzech kierunkach, zależnie od strony miasta
{
  const sectors: Array<[CityPoint[], number]> = [
    [[[1500, -7500], [4400, -7500], [4400, -5000], [1500, -4000]], 0.9],
    [[[4400, -7500], [6600, -7500], [6450, -5200], [4400, -5000]], -0.5],
    [[[6600, -7500], [11500, -7500], [11500, -5000], [6600, -5200]], 0.35],
    [[[8300, -5200], [11500, -5000], [11500, -2400], [9800, -2600], [8600, -4200]], 1.1],
    [[[9700, -2500], [11500, -2400], [11500, 100], [9700, 100]], -0.8],
    [[[6600, -150], [11500, 100], [11500, 2500], [6600, 2500]], -0.35],
    [[[1500, 200], [6600, 900], [6600, 2500], [1500, 2500]], 0.55],
    [[[1500, -2400], [3300, -2400], [3300, 200], [1500, 200]], -1.2],
    [[[6700, -1800], [8700, -1600], [9700, -150], [6600, -150], [6000, -700]], 0.75],
  ];
  const openArea = (x: number, z: number): boolean => cityAreaAt(x, z) === SUBURB_AREA;
  for (const [poly, angle] of sectors) {
    for (const [ang, gap, amp] of [[angle, 210, 55], [angle + 1.62, 430, 40]] as const) {
      const { cx, cz, r } = bounds(poly);
      const ux = Math.cos(ang), uz = Math.sin(ang);
      let k = 0;
      for (let v = -r + gap * 0.5; v < r; v += gap, k++) {
        let line: CityPoint[] = [];
        const flush = (): void => {
          if (line.length > 2) local(line, 'uliczka', 6);
          line = [];
        };
        for (let u = -r; u <= r; u += 24) {
          const off = v + Math.sin((u / 760) * Math.PI * 2 + k * 2.3) * amp;
          const x = Math.round((cx + ux * u - uz * off) * 10) / 10, z = Math.round((cz + uz * u + ux * off) * 10) / 10;
          if (pointInCityPoly(x, z, poly) && openArea(x, z)) line.push([x, z]);
          else flush();
        }
        flush();
      }
    }
  }
}

// usuń kawałki niepołączone z obwodnicą (graf ulic ma być spójny)
function segCross(a: CityPoint, b: CityPoint, c: CityPoint, d: CityPoint): boolean {
  const o = (p: CityPoint, q: CityPoint, r: CityPoint): number => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  return o(a, b, c) * o(a, b, d) <= 0 && o(c, d, a) * o(c, d, b) <= 0;
}
/** Numery ulic stykających się ze sobą (tolerancja 3 m). */
export function streetLinks(): number[][] {
  const links: Array<Set<number>> = streets.map(() => new Set<number>());
  for (const list of grid.values()) {
    for (let m = 0; m < list.length; m++) {
      for (let n = m + 1; n < list.length; n++) {
        const [si, k] = list[m], [sj, l] = list[n];
        if (si === sj || links[si].has(sj)) continue;
        const a = streets[si].pts[k - 1], b = streets[si].pts[k], c = streets[sj].pts[l - 1], d = streets[sj].pts[l];
        if (segDist(a[0], a[1], c, d) < 3 || segDist(b[0], b[1], c, d) < 3 || segDist(c[0], c[1], a, b) < 3 || segDist(d[0], d[1], a, b) < 3 || segCross(a, b, c, d)) {
          links[si].add(sj);
          links[sj].add(si);
        }
      }
    }
  }
  return links.map((s) => [...s]);
}
{
  const links = streetLinks();
  const seen = new Set<number>([streets.findIndex((s) => s.id === 'obwodnica')]);
  const queue = [...seen];
  while (queue.length) for (const n of links[queue.pop()!]) if (!seen.has(n)) {
    seen.add(n);
    queue.push(n);
  }
  const kept = streets.filter((_, i) => seen.has(i));
  streets.length = 0;
  streets.push(...kept);
  grid.clear();
  for (let i = 0; i < streets.length; i++) index(i);
}

/** Wszystkie ulice miasta razem z obwodnicą (id „obwodnica”). */
export const CITY_STREETS: ReadonlyArray<CityStreet> = streets;
