/**
 * landscape.ts — krajobraz województwa: pagórki, lasy, rzeka, strumienie, stawy, aleje, rowy,
 * działki i osiedle przy lotnisku oraz podział pól „Złotego Kłosa”.
 * Z tych danych powstaje teren i zieleń (LandscapeBuilder); z nich też można rysować mapę.
 */

import { CITY_RING, CITY_RING_WIDTH } from './cityStreets';

export type Pts = Array<[number, number]>;
export type WoodKind = 'mieszany' | 'bor' | 'brzezina' | 'olszyna' | 'sad' | 'zagajnik';

export interface LandHill { x: number; z: number; r: number; h: number; name?: string }
export interface LandWood { name: string; kind: WoodKind; poly: Pts }
export interface LandStream { name: string; pts: Pts }
export interface LandPond { id: string; name: string; x: number; z: number; r: number; poly: Pts; jetty?: number }
export interface LandAvenue { kind: 'topole' | 'lipy' | 'wierzby' | 'brzozy'; pts: Pts; off: number; step: number; /** pomija drzewa po stronie miasta */ outer?: boolean }

/** Nieregularny wielokąt wokół punktu — poszarpany brzeg lasu albo linia wody. */
function ragged(x: number, z: number, rx: number, rz: number, seed: number, rough = 1, n = 36): Pts {
  const out: Pts = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const k = 1 + rough * (0.16 * Math.sin(a * 2 + seed) + 0.11 * Math.sin(a * 3 + seed * 2.3) + 0.07 * Math.sin(a * 7 + seed * 1.7));
    out.push([Math.round(x + Math.cos(a) * rx * k), Math.round(z + Math.sin(a) * rz * k)]);
  }
  return out;
}

const wood = (name: string, kind: WoodKind, x: number, z: number, rx: number, rz: number, seed: number): LandWood =>
  ({ name, kind, poly: ragged(x, z, rx, rz, seed) });

export const LAND_WOODS: LandWood[] = [
  // ── kliny zieleni między miastem a krętą obwodnicą ──
  wood('Las Komunalny', 'mieszany', 9850, -5450, 560, 420, 1.3),
  wood('Brzeziny Komunalne', 'brzezina', 10450, -6450, 330, 260, 2.1),
  wood('Gaj Północny', 'zagajnik', 3550, -6500, 230, 150, 3.2),
  wood('Lasek za Rogatką', 'mieszany', 5300, -6650, 260, 170, 4.6),
  wood('Las Miejski Zachodni', 'mieszany', 2150, 450, 260, 620, 5.8),
  wood('Zagajnik Południowy', 'brzezina', 5650, 1900, 330, 220, 0.6),
  wood('Las Miejski Południowy', 'mieszany', 10350, 1650, 620, 420, 2.7),
  // ── lotnisko ──
  wood('Młodniak przy płycie', 'mieszany', 3620, -9130, 330, 150, 2.4),
  wood('Las przy hotelu', 'mieszany', 5150, -9150, 360, 130, 4.1),
  wood('Bór za płytą', 'bor', 4250, -9830, 1150, 110, 0.9),
  wood('Las Progowy Zachodni', 'bor', 2150, -9600, 300, 380, 5.0),
  wood('Las Progowy Wschodni', 'mieszany', 6750, -9600, 380, 360, 1.6),
  { name: 'Las Lotniskowy', kind: 'mieszany', poly: [[2850, -9860], [3300, -9800], [3900, -9840], [4600, -9790], [5300, -9850], [6000, -9800], [6450, -10050], [6250, -10420], [5600, -10560], [4900, -10480], [4200, -10450], [3500, -10340], [3000, -10250]] },
  wood('Brzezina przy progu 09', 'brzezina', 2820, -9260, 230, 150, 1.1),
  wood('Zagajnik Zachodni', 'mieszany', 2330, -8700, 300, 330, 2.2),
  wood('Sosnowa Górka', 'bor', 2900, -8250, 330, 260, 3.3),
  wood('Brzozowy gaj', 'brzezina', 3750, -8700, 230, 210, 4.4),
  wood('Lasek przy obwodnicy', 'mieszany', 3350, -7700, 380, 190, 5.5),
  wood('Gaj za stawem', 'brzezina', 5080, -8780, 160, 190, 6.1),
  wood('Las Wschodni przy lotnisku', 'mieszany', 6150, -9050, 430, 330, 0.7),
  wood('Olszyna nad Strugą', 'olszyna', 6400, -8150, 200, 420, 2.9),
  wood('Borek Radarowy', 'bor', 5200, -7850, 340, 230, 1.9),
  wood('Zagajnik Pod Lipami', 'zagajnik', 4050, -7800, 190, 160, 3.9),
  // ── pas wokół obwodnicy i wschód ──
  wood('Zagajnik Północny', 'zagajnik', 7900, -7750, 330, 190, 5.1),
  wood('Brzezina Komunalna', 'brzezina', 9050, -7650, 300, 150, 0.4),
  wood('Las Północno-Wschodni', 'mieszany', 11950, -7500, 450, 420, 2.4),
  wood('Lasek Zachodni', 'mieszany', 1420, -5700, 170, 620, 1.4),
  wood('Zagajnik Zachodni II', 'zagajnik', 1440, -3900, 150, 420, 4.1),
  wood('Brzezina przy szosie', 'brzezina', 1430, -700, 160, 500, 3.1),
  wood('Bór Wschodni', 'bor', 12300, -5200, 620, 900, 0.9),
  wood('Las Gliniankowy', 'mieszany', 12650, -2150, 520, 640, 3.6),
  wood('Las nad Strugą', 'olszyna', 11750, -1500, 220, 700, 5.9),
  wood('Puszczyk', 'mieszany', 14150, -4400, 700, 900, 2.0),
  wood('Gaj Podgórski', 'brzezina', 13500, 300, 420, 380, 4.7),
  wood('Las Żurawi', 'mieszany', 12550, 1550, 520, 560, 1.6),
  wood('Ostęp Kresowy', 'bor', 14400, -900, 500, 900, 5.3),
  wood('Las Zarzecki', 'mieszany', 14200, -7900, 620, 700, 0.2),
  // ── okolice doliny ──
  wood('Las nad Doliną (zachód)', 'bor', -2100, -200, 560, 1100, 2.7),
  wood('Las nad Doliną (południe)', 'mieszany', -500, 1850, 900, 330, 4.9),
  wood('Zagajnik Przy Zaporze', 'zagajnik', 900, 1900, 420, 260, 1.3),
  wood('Las Pogórski', 'mieszany', -2350, -3900, 420, 520, 0.6),
  wood('Gaj Górniczy', 'brzezina', 700, -3200, 420, 420, 3.4),
  wood('Las Szybowy', 'bor', 760, -900, 340, 420, 5.7),
  wood('Las przy A-47', 'mieszany', -900, -4300, 800, 420, 2.1),
  // ── południe i południowy zachód ──
  wood('Las Solny', 'mieszany', -7700, 3650, 620, 480, 3.0),
  wood('Bór Nadmorski', 'bor', -9500, 3300, 420, 620, 1.0),
  wood('Las Borkowski', 'mieszany', -7300, 6400, 900, 620, 4.2),
  wood('Gaj Brzozowiecki', 'brzezina', -5050, 4850, 420, 320, 5.2),
  wood('Puszcza Południowa', 'mieszany', -7200, 9600, 1500, 1100, 2.6),
  wood('Bór Czarny', 'bor', -8900, 11900, 700, 900, 0.3),
  wood('Las Trzcinowy', 'olszyna', -9750, 8600, 380, 620, 3.8),
  wood('Las Jodłowski', 'mieszany', -3000, 13700, 1800, 750, 1.8),
  wood('Ostępy Graniczne', 'bor', 2500, 13900, 1700, 650, 4.0),
  wood('Las za Polami', 'mieszany', 11800, 13800, 1900, 700, 5.6),
  wood('Las Zachodni za Polami', 'bor', -5400, 6900, 600, 800, 0.8),
  wood('Gaj Koło Stawów', 'brzezina', -5200, 11000, 500, 520, 2.3),
  // ── zagajniki śródpolne ──
  wood('Kępa pod Kłosem', 'zagajnik', 5250, 3350, 120, 90, 1.2),
  wood('Zagajnik Trzech Miedz', 'zagajnik', 7450, 3500, 170, 110, 2.5),
  wood('Olszynka Młyńska', 'olszyna', 3050, 3850, 260, 110, 3.7),
  wood('Kępa Borsucza', 'zagajnik', 9200, 3200, 190, 140, 4.8),
  wood('Brzeziny Pańskie', 'brzezina', 10900, 5600, 260, 200, 5.0),
  wood('Dąbrowa', 'mieszany', 1900, 6300, 380, 280, 0.5),
  wood('Lasek Porsche', 'mieszany', 4150, 5650, 260, 220, 1.5),
  wood('Czarny Kąt', 'zagajnik', 8300, 6400, 230, 180, 2.8),
  wood('Sosnowe Piaski', 'bor', 12600, 7200, 480, 360, 3.2),
  wood('Olchy', 'olszyna', -1500, 5300, 320, 200, 4.3),
  wood('Gaj Pastuszy', 'zagajnik', -2900, 7400, 300, 250, 5.4),
  wood('Las Środkowy', 'mieszany', 6700, 9100, 650, 480, 0.1),
  wood('Kępy Jodłowskie', 'zagajnik', 10100, 11200, 420, 300, 1.7),
  wood('Bór Solankowy', 'bor', 700, 9900, 700, 520, 2.95),
  // ── sady przy wsiach ──
  wood('Sad w Brzozówce', 'sad', -5780, 5720, 110, 80, 0.2),
  wood('Sad w Borkach', 'sad', -8730, 5420, 110, 90, 1.4),
  wood('Sad w Jodłowie', 'sad', 8040, 13900, 110, 90, 2.6),
  wood('Sad w Podgórzu', 'sad', 13420, -360, 100, 80, 3.5),
  wood('Sad „Złotego Kłosa”', 'sad', 6320, 3020, 120, 90, 4.4),
];

/** Pojedyncze wzniesienia (poza nimi teren faluje łagodnie z szumu). */
export const LAND_HILLS: LandHill[] = [
  // pogórze pod masywem na północnym wschodzie
  { x: 9400, z: -8200, r: 600, h: 34 },
  { x: 11600, z: -8300, r: 700, h: 46 },
  { x: 13300, z: -8100, r: 750, h: 52 },
  { x: 14500, z: -6900, r: 800, h: 40 },
  { x: 2900, z: -8250, r: 460, h: 30, name: 'Sosnowa Górka' },
  { x: 1250, z: -9600, r: 650, h: 46 },
  { x: 7600, z: -9600, r: 650, h: 44 },
  { x: 4100, z: -10300, r: 560, h: 40 },
  { x: 4400, z: -8450, r: 620, h: 34 },
  { x: 2250, z: -9000, r: 420, h: 24 },
  { x: 3600, z: -10500, r: 420, h: 26 },
  { x: 5500, z: -10480, r: 500, h: 34, name: 'Lotna Góra' },
  { x: 6450, z: -9100, r: 420, h: 27 },
  { x: 5300, z: -7850, r: 380, h: 17 },
  { x: 3500, z: -7800, r: 340, h: 13 },
  { x: 8200, z: -8100, r: 520, h: 30 },
  { x: 12200, z: -5600, r: 800, h: 44, name: 'Wschodni Garb' },
  { x: 12900, z: -1600, r: 620, h: 28 },
  { x: 14300, z: -4300, r: 700, h: 38 },
  { x: 13200, z: 1900, r: 500, h: 26 },
  { x: -2100, z: 200, r: 520, h: 26 },
  { x: -400, z: 2050, r: 420, h: 18 },
  { x: -7700, z: 6500, r: 750, h: 34 },
  { x: -6900, z: 9700, r: 900, h: 40, name: 'Góra Borkowska' },
  { x: -3100, z: 13500, r: 800, h: 36 },
  { x: 2400, z: 13700, r: 700, h: 30 },
  { x: 11500, z: 13500, r: 800, h: 34 },
  { x: 1900, z: 6300, r: 420, h: 12 },
  { x: 10800, z: 8800, r: 700, h: 18, name: 'Kurza Górka' },
  { x: -1800, z: 9200, r: 600, h: 24 },
];

/** Druga rzeka województwa: przez pola na południe od miasta aż do morza (płynie ze wschodu na zachód). */
export const LAND_RIVER: LandStream = {
  name: 'Kłosówka',
  pts: [[14990, 4350], [13900, 4150], [12800, 4050], [11700, 4450], [10500, 4300], [9200, 3900], [8000, 4200], [6800, 4400], [5600, 4050], [4300, 4450], [2900, 4350], [1500, 4600], [100, 4150], [-1300, 4400], [-2700, 4150], [-4000, 4500], [-5300, 4250], [-6200, 4600], [-7300, 4500], [-8150, 4700], [-9100, 4900], [-9900, 4650], [-10700, 4700]],
};

/** Strumienie: płytkie, da się przejść w bród; pod drogami idą przepustem. */
export const LAND_STREAMS: LandStream[] = [
  { name: 'Struga Wschodnia', pts: [[12350, -8850], [12500, -7700], [12150, -6700], [11900, -5300], [12050, -3900], [11750, -2700], [11950, -1200], [11800, 300], [12150, 2000], [11850, 3300], [11700, 4450]] },
  { name: 'Lotna Struga', pts: [[6900, -10100], [6650, -9350], [6300, -8650], [6420, -8050], [6150, -7520]] },
  { name: 'Struga Zachodnia', pts: [[2150, -9300], [2150, -8400], [2500, -7900], [2900, -7560]] },
  { name: 'Borkówka', pts: [[-7600, 8600], [-7100, 7600], [-6600, 6500], [-6750, 5500], [-6200, 4600]] },
  { name: 'Brzozowy Potok', pts: [[-3300, 9000], [-3700, 7500], [-3560, 6100], [-3700, 4419]] },
  { name: 'Młynówka', pts: [[3900, 2950], [3400, 3500], [2900, 4350]] },
  { name: 'Czarna Struga', pts: [[8900, 7600], [8700, 6300], [9400, 5200], [9200, 3900]] },
  { name: 'Jodłówka', pts: [[5200, 12600], [4300, 11000], [3300, 9300], [3500, 7600], [2700, 6200], [2900, 4350]] },
  { name: 'Kurza Struga', pts: [[13600, 10400], [12400, 8400], [12900, 6400], [12800, 4050]] },
];

const pond = (id: string, name: string, x: number, z: number, r: number, seed: number, jetty?: number): LandPond =>
  ({ id, name, x, z, r, poly: ragged(x, z, r, r * (0.66 + ((seed * 7) % 10) / 30), seed, 0.9, 28), jetty });

/** Stawy i oczka; `jetty` = kierunek pomostu (radiany od brzegu do środka). */
export const LAND_PONDS: LandPond[] = [
  pond('ppoz', 'Staw przeciwpożarowy', 4935, -9090, 36, 1.3, 3.6),
  pond('brzozowy', 'Brzozowe Oczko', 3560, -8560, 34, 2.1),
  pond('sosnowy', 'Staw pod Górką', 3225, -8050, 46, 0.4, 0.8),
  pond('kacze', 'Kacze Doły', 5500, -8450, 52, 3.2, 2.2),
  pond('radarowy', 'Oczko Radarowe', 4900, -7700, 28, 4.6),
  pond('zacisze', 'Staw Zacisze', 2140, -7760, 38, 5.2, 4.4),
  pond('komunalny', 'Staw Komunalny', 8550, -7800, 48, 0.9, 1.6),
  pond('lisi', 'Lisi Dół', 10300, -7700, 30, 2.7),
  pond('zielony', 'Zielone Oko', 11800, -4500, 42, 1.8, 3.1),
  pond('bobrowy', 'Bobrowe Rozlewisko', 12480, -3600, 60, 4.0, 0.2),
  pond('wilczy', 'Wilczy Staw', 13700, -5600, 55, 5.7, 5.0),
  pond('dworski', 'Staw Dworski', 11750, 800, 36, 0.3, 2.9),
  pond('podgorski', 'Podgórska Sadzawka', 13050, -200, 30, 3.9),
  pond('dolinny', 'Stawek nad Doliną', -1900, 1350, 34, 2.4, 1.1),
  pond('gorniczy', 'Zapadlisko', 1050, -3900, 45, 4.9, 4.0),
  pond('zapora', 'Oczko przy Zaporze', 250, 2000, 30, 1.6),
  pond('kosciany', 'Kościany Dół', -8400, 3300, 40, 5.5, 0.9),
  pond('mlynski', 'Staw Młyński', 3600, 3150, 40, 0.8, 2.0),
  pond('kloswy', 'Sadzawka w Kłosie', 6750, 3150, 30, 2.0, 3.8),
  pond('zurawina', 'Żurawina', 8900, 2900, 38, 3.5),
  pond('wierzbowy', 'Wierzbowy Staw', 1200, 3300, 44, 1.1, 5.3),
  pond('gesi', 'Gęsi Staw', -2300, 3300, 50, 4.3, 0.5),
  pond('owczy', 'Owcze Oczko', -600, 6700, 32, 5.9),
  pond('topielec', 'Topielec', 5900, 6800, 46, 0.6, 4.6),
  pond('karasie', 'Karasie', 10200, 6900, 40, 2.6, 1.9),
  pond('pijawka', 'Pijawka', 13500, 6100, 34, 3.3),
  pond('jeleni', 'Jeleni Dół', -2400, 11300, 55, 1.5, 3.0),
  pond('mokry', 'Mokradło', 1500, 11800, 62, 4.4),
  pond('sowi', 'Sowi Staw', 7300, 11500, 45, 2.2, 0.0),
  pond('krowi', 'Krowia Kałuża', 12196, 10600, 34, 5.0),
  pond('borkowski', 'Staw w Borkach', -8250, 5650, 30, 0.1, 4.2),
  pond('lesna_ton', 'Leśna Toń', -7900, 8900, 58, 3.7, 1.4),
  pond('solankowy', 'Solankowy Dół', -4900, 8600, 38, 1.9),
];

/** Aleje przy drogach: dwa rzędy w odległości `off` od osi. */
export const LAND_AVENUES: LandAvenue[] = [
  { kind: 'lipy', pts: [[4500, -9180], [4500, -7360]], off: 12, step: 17 },
  // aleje wzdłuż krętej obwodnicy, co ćwierć inny gatunek
  ...(['topole', 'lipy', 'topole', 'brzozy'] as const).map((kind, q): LandAvenue => ({
    kind,
    pts: CITY_RING.slice(Math.floor((q * (CITY_RING.length - 1)) / 4), Math.floor(((q + 1) * (CITY_RING.length - 1)) / 4) + 1),
    off: CITY_RING_WIDTH / 2 + 5,
    step: kind === 'topole' ? 15 : 18,
    outer: true,
  })),
  { kind: 'topole', pts: [[6120, 2360], [6120, 2780]], off: 11, step: 13 },
  { kind: 'lipy', pts: [[-9200, 2438], [1100, 2408]], off: 14, step: 24 },
  { kind: 'wierzby', pts: [[4300, 2900], [5960, 2900]], off: 0, step: 15 },
  { kind: 'lipy', pts: [[11340, -500], [13040, -600]], off: 11, step: 19 },
];

/** Rowy melioracyjne na polach. */
export const LAND_DITCHES: Pts[] = [
  [[-4000, 3500], [-1800, 3650], [-900, 4150]],
  [[1900, 2800], [2100, 3600], [2900, 4200]],
  [[4400, 3200], [5900, 3350], [6800, 4300]],
  [[7600, 2800], [8300, 3300], [9100, 3900]],
  [[10200, 2900], [10500, 4200]],
  [[500, 5200], [2300, 5450], [2700, 6150]],
  [[4800, 7400], [6300, 7600], [8600, 7300]],
  [[9900, 8100], [12200, 8500]],
  [[-3500, 9800], [-1100, 9500], [600, 8500], [3300, 9250]],
  [[5200, 10500], [7600, 10300], [9800, 9800]],
];

/** Kapliczki na rozstajach [x, z, obrót]. */
export const LAND_SHRINES: Array<[number, number, number]> = [
  [6137, 2915, -1.2], [-6300, 3300, 1.6], [3010, -7640, 0.3], [11420, -470, -1.6], [700, 3700, 0],
];

/** Osiedle domków pracowników lotniska [x, z, obrót]. */
export const LAND_HOUSES: Array<[number, number, number]> = [
  [4546, -9070, -1.5708], [4546, -9030, -1.5708], [4546, -8990, -1.5708], [4546, -8950, -1.5708], [4546, -8910, -1.5708],
  [4578, -9050, 1.5708], [4578, -9008, 1.5708], [4578, -8966, 1.5708], [4578, -8924, 1.5708],
  [4618, -9062, -1.5708], [4618, -9016, -1.5708], [4618, -8972, -1.5708], [4618, -8926, -1.5708],
];

/** Rodzinne Ogródki Działkowe „Śmigło”: prostokąt i wielkość działki. */
export const LAND_ALLOTMENTS = { name: 'ROD „Śmigło”', x0: 4180, z0: -9050, x1: 4440, z1: -8820, w: 32, d: 38 } as const;

/** Pola „Złotego Kłosa” i wsi: prostokąt, poza którym podział nie obowiązuje. */
export const LAND_FIELDS = { minX: -4500, maxX: 15000, minZ: 2600, maxZ: 13000, cellX: 260, cellZ: 190 } as const;

export type CropKind = 'pszenica' | 'rzepak' | 'kukurydza' | 'buraki' | 'oranka' | 'ściernisko' | 'łąka';
export const CROP_KINDS: CropKind[] = ['pszenica', 'rzepak', 'kukurydza', 'buraki', 'oranka', 'ściernisko', 'łąka'];
/** Kolory łanów (sRGB) — wspólne dla terenu, panoramy i mapy. */
export const CROP_COLORS: number[] = [0xc2a24a, 0xc4b52e, 0x6f8432, 0x3f6436, 0x6a4c33, 0xb09c66, 0x5f7a36];

function fieldHash(ix: number, iz: number, salt: number): number {
  let h = Math.imul(ix | 0, 374761393) ^ Math.imul(iz | 0, 668265263) ^ Math.imul(salt + 1, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** O ile metrów wygina się w tym miejscu układ działek za biegiem Kłosówki. */
function riverBend(x: number, z: number): number {
  const pts = LAND_RIVER.pts;
  let r = pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1];
    const [bx, bz] = pts[i];
    if (x <= ax && x >= bx) {
      r = bz + (az - bz) * ((x - bx) / (ax - bx));
      break;
    }
    if (x < bx) r = bz;
  }
  return (r - 4300) * Math.max(0, 1 - Math.abs(z - r) / 2200);
}

/**
 * Obrys pól „Złotego Kłosa”: poszarpany, z zatokami łąk i lasów, plus oderwane płaty na zachodzie i południu.
 * Wszystkie płaty mieszczą się w przejezdnym prostokącie LAND_FIELDS poza kilkoma wysuniętymi poletkami.
 */
export const LAND_FARM_OUTLINES: Pts[] = [
  // łan główny
  [[1500, 2900], [2600, 2720], [3900, 3050], [5200, 2650], [6600, 2700], [7500, 3150], [8600, 2750], [9900, 2950], [10700, 3500], [11600, 3150], [12500, 3450], [13300, 3000], [14100, 3500], [13600, 4600], [14300, 5300], [13200, 6100], [11900, 5900], [11500, 6700], [12100, 7900], [13400, 8500], [13000, 9700], [11800, 9500], [10900, 10300], [11300, 11500], [9800, 12100], [8900, 11100], [7600, 11700], [6200, 11200], [5600, 10000], [6000, 8900], [5200, 8200], [4100, 8800], [2900, 8300], [3300, 7100], [2400, 6700], [1100, 7200], [400, 6100], [1300, 5300], [200, 4700], [900, 3900], [500, 3200]],
  // płat zachodni
  [[-3900, 2800], [-2600, 3100], [-1500, 2750], [-500, 3300], [-900, 4000], [-200, 4800], [-800, 5900], [-1900, 5700], [-2500, 6500], [-3700, 6200], [-3500, 5100], [-4400, 4600], [-3800, 3800]],
  // płaty południowe i południowo-zachodnie
  [[-3400, 8400], [-2100, 8100], [-900, 8700], [600, 8300], [1900, 9100], [1200, 10000], [-200, 9800], [-1100, 10800], [-2600, 10500], [-3100, 9500]],
  [[1800, 11200], [3200, 10900], [4600, 11500], [4400, 12600], [3000, 12400], [2200, 12800], [1500, 12100]],
  [[12700, 10700], [14100, 10300], [14600, 11400], [13700, 12300], [12500, 11700]],
  [[6900, 12400], [8200, 12200], [8700, 13000], [7500, 13300]],
];

/** Jak głęboko punkt leży w polach (m): dodatnio w środku, ujemnie na zewnątrz, obcięte do ±250. */
export function farmDepth(x: number, z: number): number {
  // falowanie brzegu, żeby żaden odcinek nie był prosty
  const px = x + 75 * Math.sin(z / 233) + 34 * Math.sin(z / 71 + 2);
  const pz = z + 68 * Math.sin(x / 291 + 1) + 30 * Math.sin(x / 83);
  let best = -250;
  for (let k = 0; k < LAND_FARM_OUTLINES.length; k++) {
    const b = farmBounds[k];
    if (px < b[0] - 250 || px > b[1] + 250 || pz < b[2] - 250 || pz > b[3] + 250) continue;
    const poly = LAND_FARM_OUTLINES[k];
    let inside = false;
    let d2 = 62500;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [ax, az] = poly[i], [bx, bz] = poly[j];
      if (az > pz !== bz > pz && px < ((bx - ax) * (pz - az)) / (bz - az) + ax) inside = !inside;
      const ex = bx - ax, ez = bz - az;
      const t = Math.max(0, Math.min(1, ((px - ax) * ex + (pz - az) * ez) / (ex * ex + ez * ez)));
      const dx = px - ax - ex * t, dz = pz - az - ez * t;
      d2 = Math.min(d2, dx * dx + dz * dz);
    }
    const d = inside ? Math.sqrt(d2) : -Math.sqrt(d2);
    if (d > best) best = d;
  }
  return best;
}
const farmBounds = LAND_FARM_OUTLINES.map((p) => [Math.min(...p.map((v) => v[0])), Math.max(...p.map((v) => v[0])), Math.min(...p.map((v) => v[1])), Math.max(...p.map((v) => v[1]))] as const);

export interface Plot { inside: boolean; crop: number; edge: number; angle: number; u: number; v: number }
const plotOut: Plot = { inside: false, crop: 0, edge: 0, angle: 0, u: 0, v: 0 };

/**
 * Działka pod punktem: nieregularny wielokąt (Woronoj na zwichrowanej kracie, wygięty wzdłuż rzeki).
 * Ten sam wzór liczy shader terenu. Zwracany obiekt jest wspólny — bez alokacji.
 */
export function plotAt(x: number, z: number): Plot {
  const F = LAND_FIELDS;
  plotOut.inside = farmDepth(x, z) > 0;
  const u = (x + 46 * Math.sin(z / 210 + 1.3) + 22 * Math.sin(z / 77)) / F.cellX;
  const v = (z - riverBend(x, z) + 38 * Math.sin(x / 260) + 18 * Math.sin(x / 91 + 2)) / F.cellZ;
  const iu = Math.floor(u), iv = Math.floor(v);
  let d1 = 1e9, d2 = 1e9, ci = 0, cj = 0;
  for (let i = iu - 1; i <= iu + 1; i++) {
    for (let j = iv - 1; j <= iv + 1; j++) {
      const dx = (u - (i + 0.15 + 0.7 * fieldHash(i, j, 421))) * F.cellX;
      const dz = (v - (j + 0.15 + 0.7 * fieldHash(i, j, 422))) * F.cellZ;
      const d = Math.hypot(dx, dz);
      if (d < d1) {
        d2 = d1;
        d1 = d;
        ci = i;
        cj = j;
      } else if (d < d2) d2 = d;
    }
  }
  plotOut.crop = Math.min(6, Math.floor(fieldHash(ci, cj, 423) * 7));
  plotOut.angle = fieldHash(ci, cj, 424) * Math.PI;
  plotOut.edge = (d2 - d1) * 0.5;
  plotOut.u = ci;
  plotOut.v = cj;
  return plotOut;
}

/** Rodzaj uprawy w punkcie (dla mapy i panoramy) albo null poza polami. Kolory: `CROP_COLORS`. */
export function cropAt(x: number, z: number): CropKind | null {
  const p = plotAt(x, z);
  return p.inside ? CROP_KINDS[p.crop] : null;
}
