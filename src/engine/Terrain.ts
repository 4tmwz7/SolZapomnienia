/**
 * Terrain.ts — proceduralna dolina „Soli Zapomnienia” (2800 × 2800, 20 regionów).
 *
 * Wszystko jest w 100% deterministyczne (brak Math.random, brak zewnętrznych assetów).
 * Eksportuje:
 *   • getTerrainHeight(x, z)  — wysokość terenu w świecie (świat: x, z ∈ [-1400, 1400], patrz WORLD_HALF_SIZE)
 *   • getRegionAt(x, z)       — najbliższy region wg znormalizowanej odległości
 *   • sampleTerrain(x, z)     — wysokość + wpływy regionów + maski szlaków (do kolorowania i sadzenia)
 *   • REGION_DEFS / TERRAIN_CORRIDORS / ARCHIPELAGO_ISLANDS / MONOLITH_POS — dane dla SceneBuildera
 *
 * Progi wodne (WATER_HEIGHTS): 3 → 4.8, 2 → 2.3, 1 → 0.2, 0 → -2.4 (brodzenie do WADE_DEPTH = 0.65 m).
 * Projekt terenu (skrót):
 *   • stary_przyplaw       — wyżyna 5.55..10.5, wioska i spawn (-10, -330) ≈ 6.2
 *   • nowy_brzeg           — płaskowyż miejski 5.55..9.0 (plac ≈ 6.35), szosa 5.6 do Starego Przypławia
 *   • archipelag_kapliczek — wysokie wyspy (Brama Północna, Kościół/Zakrystia, Dzwonnica,
 *                            Południowa; 5.35..7.5) spięte groblami 5.05–5.3 (dostępne przy wodzie 3,
 *                            wejście od śluzy 1 groblą przez Bramę Północną do Zakrystii (-250,-76));
 *                            niskie wyspy (Kępa Kluczyka, Barku, Rybacka, Kładki, Zachodnia, Rzeczna,
 *                            Wschodnia, Trzciny, Promu; szczyty < 4.0) spięte przejściami ~2.85,
 *                            dostępne dopiero przy wodzie 2
 *   • wiezienie_solne      — klif 2.8..7.8, dziedziniec (-304, 170) = 3.4; droga 3.0 z Kępy Promu
 *   • zatopiona_stacja     — niecka 1.0..1.52 (blokada przy wodzie 2), nasyp kolejowy 3.3..4.0
 *                            zjazdem z Nowego Brzegu + pętla wschodnia + peron zachodni do śluzy 2
 *   • solne_wyrobiska      — tarasy 0.6..1.5 + krystaliczne garby do ~2.1; suche przy wodzie 1
 *   • cmentarzysko_barek   — łacha 0.6..1.4 + cypel portowy (258, 246) ≈ 4.2; przy wodzie 2
 *                            cypel jest samotną wyspą, sucho dopiero przy wodzie 1
 *   • dno_rzeki            — niecka -2.0..-1.05 + kopiec Monolitu (20, 130) ≈ -0.55; suche przy wodzie 0
 *   • dzicz (wilds)        — płytkie rozlewisko 0.40..0.9 (suche dopiero przy wodzie 1)
 *
 * Pierścień zewnętrzny (siedem regionów dokładanych wyłącznie tam, gdzie dotąd była dzicz —
 * wewnątrz promieni ośmiu regionów doliny teren pozostaje bez zmian, poza nowymi drogami):
 *   • tunel_kolejowy       — dolinka 2.8..4.2, plac przy składzie 4.5, zbocze z portalem x > 524;
 *                            nasyp 3.5..4.5 z placu stacji (suchy przy wodzie 2)
 *   • sanatorium_brzezina  — wzgórze 6.0..11.0, plac przed gmachem 9.4
 *   • elektrownia_wodna    — korona zapory 11.2 (z < -543), basen przy murze 2.4, przedpole od 6.5
 *   • las_utopionych       — bagno: czarne oczka 4.35 (do brodzenia przy wodzie 3) i kępy do 7.2
 *   • cmentarz_parafialny  — wzgórze 3.0..8.5; trakt 3.1+ od bramy więzienia
 *   • osada_rybacka        — łacha 0.8..1.7 z kępą osady 2.9
 *   • wyspa_radarowa       — wzgórze 6.0..11.5, plac bazy 10.6; szosa z Nowego Brzegu
 *
 * „Drugi Brzeg” (pięć regionów poza dawną granicą ±700; wewnątrz niej teren zmieniają tylko nowe drogi):
 *   • zatopiona_katedra    — wyspa 0.8..5.5, taras katedry 3.2; grobla 1.0..1.3 od Wyrobisk
 *   • miasteczko_widmo     — wzgórze 5.6..10.5, rynek 6.4; szosa od Bazy R-47 (sucha przy wodzie 3)
 *   • bunkier_hydrologii   — płaskowyż 6.2..12.0, plac 8.6; drogi od Sanatorium i Zapory 47
 *   • wielki_most          — wąwóz 2.8..3.6 z głębokim korytem, przyczółki do 8.5; trakt od tunelu
 *   • solna_pustynia       — równina -1.6..1.2 za solną fosą -1.35 (sucho dopiero przy wodzie 0)
 *   • dzicz za ±740 dostaje pojedyncze wyspy-wzgórza, a pas ±1285..1400 przechodzi w góry
 *
 * Bramy wody (zweryfikowane flood-fillem):
 *   woda 3 → Stary Przypław, Nowy Brzeg, szosa, wysokie wyspy Archipelagu, śluza 1 (+ brodzenie po zjeździe),
 *            Sanatorium, Elektrownia, Odwrócony Las, Baza R-47, Lustrzane Miasto, Obiekt 04
 *   woda 2 → + wszystkie niskie wyspy Archipelagu, Stacja (suche nasypy), Więzienie, śluza 2, Tunel, Cmentarz, Most „Krakus”
 *   woda 1 → cała dolina poza Dnem Rzeki (w tym Osada „Mielizna” i Katedra)
 *   woda 0 → cała dolina (Monolit, Zofia, Solna Pustynia)
 */

import { WORLD_HALF_SIZE, type RegionId, type WaterLevel } from '../types/game';
import { CAUSEWAY_END, causewaySlope, getHighwayZoneHeight, HIGHWAY_X, ZONE_HALF } from './HighwayZoneBuilder';
import { getMountainZoneHeight, isInsideMountainBounds } from './MountainZoneBuilder';
import { getMassifHeight } from './massifTerrain';
import { getCapitalWorldHeight, landGridSpan, landRimHeight } from './CapitalWorldBuilder';

export { WORLD_HALF_SIZE };

// ─────────────────────────────────────────────────────────────────────────────
//  Podstawowe typy i dane regionów
// ─────────────────────────────────────────────────────────────────────────────

export interface PointXZ {
  x: number;
  z: number;
}

export interface RegionDef {
  id: RegionId;
  name: string;
  center: PointXZ;
  radius: number;
  requiredWaterLevel: WaterLevel;
}

export const REGION_DEFS: Record<RegionId, RegionDef> = {
  stary_przyplaw: {
    id: 'stary_przyplaw',
    name: 'Stary Przypław',
    center: { x: -20, z: -320 },
    radius: 135,
    requiredWaterLevel: 3,
  },
  nowy_brzeg: {
    id: 'nowy_brzeg',
    name: 'Nowy Brzeg',
    center: { x: 260, z: -250 },
    radius: 155,
    requiredWaterLevel: 3,
  },
  archipelag_kapliczek: {
    id: 'archipelag_kapliczek',
    name: 'Archipelag Kapliczek',
    center: { x: -260, z: -80 },
    radius: 145,
    requiredWaterLevel: 3,
  },
  wiezienie_solne: {
    id: 'wiezienie_solne',
    name: 'Zakład Karny „Solnik”',
    center: { x: -310, z: 175 },
    radius: 140,
    requiredWaterLevel: 2,
  },
  zatopiona_stacja: {
    id: 'zatopiona_stacja',
    name: 'Zatopiona Stacja',
    center: { x: 250, z: 20 },
    radius: 145,
    requiredWaterLevel: 2,
  },
  solne_wyrobiska: {
    id: 'solne_wyrobiska',
    name: 'Solne Wyrobiska',
    center: { x: -115, z: 290 },
    radius: 150,
    requiredWaterLevel: 1,
  },
  cmentarzysko_barek: {
    id: 'cmentarzysko_barek',
    name: 'Cmentarzysko Barek',
    center: { x: 255, z: 255 },
    radius: 145,
    requiredWaterLevel: 1,
  },
  dno_rzeki: {
    id: 'dno_rzeki',
    name: 'Dno Rzeki',
    center: { x: 20, z: 120 },
    radius: 135,
    requiredWaterLevel: 0,
  },
  tunel_kolejowy: {
    id: 'tunel_kolejowy',
    name: 'Tunel Kolejowy',
    center: { x: 490, z: -40 },
    radius: 135,
    requiredWaterLevel: 2,
  },
  sanatorium_brzezina: {
    id: 'sanatorium_brzezina',
    name: 'Sanatorium „Brzezina”',
    center: { x: -300, z: -470 },
    radius: 145,
    requiredWaterLevel: 3,
  },
  elektrownia_wodna: {
    id: 'elektrownia_wodna',
    name: 'Elektrownia Wodna „Zapora 47”',
    center: { x: 10, z: -560 },
    radius: 140,
    requiredWaterLevel: 3,
  },
  las_utopionych: {
    id: 'las_utopionych',
    name: 'Odwrócony Las',
    center: { x: -520, z: -180 },
    radius: 150,
    requiredWaterLevel: 3,
  },
  cmentarz_parafialny: {
    id: 'cmentarz_parafialny',
    name: 'Stary Cmentarz',
    center: { x: -510, z: 390 },
    radius: 140,
    requiredWaterLevel: 2,
  },
  osada_rybacka: {
    id: 'osada_rybacka',
    name: 'Osada Rybacka „Mielizna”',
    center: { x: 510, z: 380 },
    radius: 145,
    requiredWaterLevel: 1,
  },
  wyspa_radarowa: {
    id: 'wyspa_radarowa',
    name: 'Wojskowa Baza R-47',
    center: { x: 520, z: -440 },
    radius: 145,
    requiredWaterLevel: 3,
  },
  zatopiona_katedra: {
    id: 'zatopiona_katedra',
    name: 'Zatopiona Katedra Solna',
    center: { x: -40, z: 1020 },
    radius: 240,
    requiredWaterLevel: 1,
  },
  miasteczko_widmo: {
    id: 'miasteczko_widmo',
    name: 'Lustrzane Miasto „Stary Brzeg”',
    center: { x: 980, z: -820 },
    radius: 250,
    requiredWaterLevel: 3,
  },
  bunkier_hydrologii: {
    id: 'bunkier_hydrologii',
    name: 'Tajny Bunkier „OBIEKT 04”',
    center: { x: -960, z: -860 },
    radius: 240,
    requiredWaterLevel: 3,
  },
  wielki_most: {
    id: 'wielki_most',
    name: 'Zawalony Most „Krakus”',
    center: { x: 1080, z: 160 },
    radius: 240,
    requiredWaterLevel: 2,
  },
  solna_pustynia: {
    id: 'solna_pustynia',
    name: 'Biała Pustynia Solna',
    center: { x: -1020, z: 920 },
    radius: 250,
    requiredWaterLevel: 0,
  },
  autostrada_solna: {
    id: 'autostrada_solna',
    name: 'Autostrada Solna A-47',
    center: { x: 10, z: -1500 },
    radius: 260,
    requiredWaterLevel: 3,
  },
  osada_szyb_7: {
    id: 'osada_szyb_7',
    name: 'Osada Szyb-7 i Kopalnia S-47',
    center: { x: 10, z: -2495 },
    radius: 220,
    requiredWaterLevel: 3,
  },
  solnogrod: {
    id: 'solnogrod',
    name: 'Stolica Województwa: Solnogród',
    center: { x: 6500, z: -2500 },
    radius: 5500,
    requiredWaterLevel: 3,
  },
};

/** Kolejność regionów w wewnętrznych tablicach (stała, deterministyczna). */
const REGION_ORDER: readonly RegionId[] = [
  'stary_przyplaw',
  'nowy_brzeg',
  'archipelag_kapliczek',
  'wiezienie_solne',
  'zatopiona_stacja',
  'solne_wyrobiska',
  'cmentarzysko_barek',
  'dno_rzeki',
  // pierścień zewnętrzny — musi pozostać za ośmioma regionami doliny (INNER_REGION_COUNT)
  'tunel_kolejowy',
  'sanatorium_brzezina',
  'elektrownia_wodna',
  'las_utopionych',
  'cmentarz_parafialny',
  'osada_rybacka',
  'wyspa_radarowa',
  // drugi brzeg — w całości poza dawną granicą ±700
  'zatopiona_katedra',
  'miasteczko_widmo',
  'bunkier_hydrologii',
  'wielki_most',
  'solna_pustynia',
];

/** Liczba regionów pierwotnej doliny; dalsze wpisy REGION_ORDER wypełniają tylko dzicz wokół nich. */
const INNER_REGION_COUNT = 8;
/** Od tego indeksu zaczyna się „drugi brzeg” (regiony poza dawną granicą ±700). */
const FAR_REGION_START = 15;

export const ARCHIPELAGO_ISLANDS = [
  // wysokie wyspy (dostępne przy wodzie 3 groblami ~5.05; szczyty 5.35..7.5)
  { id: 'brama_polnocna', x: -200, z: -165, r: 24, top: 5.6, high: true },
  { id: 'kosciol', x: -248, z: -80, r: 34, top: 6.5, high: true },
  { id: 'kosciol_poludnie', x: -240, z: -46, r: 20, top: 5.8, high: true },
  { id: 'kosciol_krzyz', x: -250, z: -32, r: 15, top: 5.6, high: true },
  { id: 'dzwonnica', x: -300, z: -104, r: 26, top: 6.85, high: true },
  { id: 'dzwonnica_poludnie', x: -288, z: -138, r: 20, top: 6.3, high: true },
  { id: 'kapliczki_noc', x: -281, z: -58, r: 15, top: 5.8, high: true },
  { id: 'prom', x: -320, z: -62, r: 18, top: 6.2, high: true },
  { id: 'wyspa_poludniowa', x: -262, z: 22, r: 28, top: 5.35, high: true },
  // niskie wyspy (dostępne przy wodzie 2; szczyty < 4.0, więc przy wodzie 3 są pod wodą)
  { id: 'kepa_kluczyka', x: -294, z: -28, r: 16, top: 3.75, high: false },
  { id: 'kepa_barku', x: -226, z: -18, r: 16, top: 3.75, high: false },
  { id: 'wyspa_rybacka', x: -230, z: -114, r: 16, top: 3.8, high: false },
  { id: 'kepa_kladki', x: -214, z: -134, r: 16, top: 3.75, high: false },
  { id: 'kepa_zachodnia', x: -340, z: -124, r: 18, top: 3.75, high: false },
  { id: 'kepa_rzeczna', x: -352, z: -4, r: 20, top: 3.8, high: false },
  { id: 'kepa_wschodnia', x: -196, z: 6, r: 18, top: 3.75, high: false },
  { id: 'kepa_trzciny', x: -150, z: -56, r: 18, top: 3.7, high: false },
  { id: 'kepa_promu', x: -312, z: 24, r: 20, top: 3.7, high: false },
  // dekoracyjne kępy (półzatopione przy wodzie 3, izolowane)
  { id: 'keja_1', x: -272, z: -130, r: 8, top: 4.5, high: false },
  { id: 'keja_2', x: -262, z: -56, r: 8, top: 4.55, high: false },
  { id: 'keja_3', x: -196, z: -104, r: 9, top: 4.5, high: false },
  { id: 'keja_4', x: -332, z: -90, r: 8, top: 4.6, high: false },
  { id: 'keja_5', x: -344, z: -40, r: 9, top: 4.5, high: false },
  { id: 'keja_6', x: -246, z: -156, r: 8, top: 4.55, high: false },
  { id: 'keja_7', x: -202, z: -44, r: 8, top: 4.5, high: false },
  { id: 'keja_8', x: -274, z: 0, r: 7, top: 4.55, high: false },
] as const;

export const MONOLITH_POS: PointXZ = { x: 20, z: 130 };
export const PLAYER_SPAWN: PointXZ = { x: -10, z: -330 };
export const PRISON_COURT: PointXZ = { x: -304, z: 170 };
export const STATION_YARD: PointXZ = { x: 252, z: 12 };
export const SALT_HUB: PointXZ = { x: -115, z: 290 };
export const PORT_SPIT: PointXZ = { x: 258, z: 246 };
/** Lico portalu tunelu (tor wchodzi w zbocze w kierunku +x). */
export const TUNNEL_PORTAL: PointXZ = { x: 524, z: -42.4 };
export const SANATORIUM_YARD: PointXZ = { x: -300, z: -474 };
/** Mur zapory: lico południowe na z = DAM_FACE.z, od x = -DAM_FACE.x0 do DAM_FACE.x1. */
export const DAM_FACE = { x0: -92, x1: 44, z: -535.5, crest: 11.2 } as const;
export const RADAR_YARD: PointXZ = { x: 519, z: -442 };
export const FISHING_MOUND: PointXZ = { x: 506, z: 380 };
export const CEMETERY_GATE: PointXZ = { x: -498, z: 378 };
/** Oś katedry (nawa biegnie ku +z), rynek Lustrzanego Miasta, brama Obiektu 04, oś mostu i Wieża Zatrzymanego Czasu. */
export const CATHEDRAL_POS: PointXZ = { x: -40, z: 1048 };
export const MIRROR_SQUARE: PointXZ = { x: 980, z: -820 };
export const BUNKER_GATE: PointXZ = { x: -952, z: -850 };
export const BRIDGE_AXIS = { z: 160, west: 975, east: 1190 } as const;
export const TIME_TOWER: PointXZ = { x: -1022, z: 894 };

// ─────────────────────────────────────────────────────────────────────────────
//  Matematyka i szum deterministyczny
// ─────────────────────────────────────────────────────────────────────────────

function clamp(v: number, a: number, b: number): number {
  return v < a ? a : v > b ? b : v;
}

function smoothstep(a: number, b: number, x: number): number {
  if (a === b) return x < a ? 0 : 1;
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Szybki, deterministyczny hash 2D → [0, 1]. */
function hash2(ix: number, iz: number, seed: number): number {
  let h = Math.imul(ix | 0, 374761393) ^ Math.imul(iz | 0, 668265263) ^ Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}

/** Gładki value-noise w [0, 1]. */
function valueNoise(x: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz, seed);
  const b = hash2(ix + 1, iz, seed);
  const c = hash2(ix, iz + 1, seed);
  const d = hash2(ix + 1, iz + 1, seed);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

/** Ułamkowy szum Birminghamów (fBm) w [0, 1], średnia ≈ 0.5. */
function fbm(x: number, z: number, octaves: number, seed = 0): number {
  let amp = 0.5;
  let freq = 1;
  let sum = 0;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise(x * freq + i * 17.13, z * freq - i * 9.71, seed + i * 101);
    norm += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return sum / norm;
}

/** Graniasty szum wielofraktalny (ridged multifractal) w [0, 1] do ostrych grzbietów i masywów górskich. */
function ridgedFbm(x: number, z: number, octaves: number, seed = 0): number {
  let amp = 0.5;
  let freq = 1;
  let weight = 1;
  let sum = 0;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    const v = valueNoise(x * freq + i * 13.7, z * freq - i * 21.3, seed + i * 131);
    let r = 1 - Math.abs(v * 2 - 1);
    r = r * r * weight;
    weight = clamp(r * 1.85, 0.25, 1);
    sum += amp * r;
    norm += amp;
    amp *= 0.5;
    freq *= 2.07;
  }
  return norm > 0 ? sum / norm : 0;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Pola wysokości regionów (h(x, z) wewnątrz wpływu regionu)
// ─────────────────────────────────────────────────────────────────────────────

/** Dzicz: płytkie, podmokłe rozlewisko otaczające regiony (0.40..0.9); za ±740 także samotne wyspy-wzgórza do ~9 m. */
function fieldWild(x: number, z: number): number {
  const h = clamp(
    0.46 +
      fbm(x * 0.014 + 9.1, z * 0.014 - 3.3, 3, 1) * 0.4 +
      (fbm(x * 0.055 - 2.7, z * 0.055 + 5.1, 2, 2) - 0.5) * 0.08,
    0.4,
    0.86,
  );
  const m = Math.max(Math.abs(x), Math.abs(z));
  if (m < 740) return h;
  const isle = smoothstep(0.57, 0.8, fbm(x * 0.0072 + 4.4, z * 0.0072 - 7.9, 3, 201)) * smoothstep(740, 830, m);
  if (isle <= 0) return h;
  return h + isle * (6.4 + fbm(x * 0.03, z * 0.03, 3, 202) * 4.6);
}

/** Półwyspy obramowania: [x, z, o ile metrów wchodzą w dolinę, szerokość]. */
const RIM_SPURS: ReadonlyArray<readonly [number, number, number, number]> = [
  [-1130, 40, 330, 330],
  [-1190, -390, 140, 200],
  [-560, 1150, 300, 230],
  [1130, -330, 280, 190],
  [1130, 660, 330, 300],
  [430, 1240, 200, 260],
];

/**
 * Górskie obramowanie doliny: naturalne, głęboko wcięte zatoki i zalesione półwyspy
 * (zamiast prostokątnej ramki), z domain warpingiem linii brzegowej.
 */
function mountainRim(x: number, z: number): number {
  const ax = Math.abs(x);
  const az = Math.abs(z);
  const m = Math.max(ax, az);
  if (m < 780) return 0;

  // Domain warping współrzędnych dla organicznych półwyspów i zatok
  const wx = x + (fbm(x * 0.0028 + 3.1, z * 0.0028 - 5.4, 3, 221) - 0.5) * 190;
  const wz = z + (fbm(x * 0.0028 - 7.2, z * 0.0028 + 2.9, 3, 222) - 0.5) * 190;
  const wax = Math.abs(wx);
  const waz = Math.abs(wz);
  const wm = Math.max(wax, waz);
  // norma p=2.6: owalna dolina; narożniki kwadratu mapy zajmują góry, a nie woda
  const q = wm > 0 ? Math.min(wax, waz) / wm : 0;
  const r = wm * Math.pow(1 + Math.pow(q, 2.6), 1 / 2.6);

  const bayNoise = (fbm(x * 0.0046 + 2.2, z * 0.0046 + 8.1, 3, 211) - 0.5) * 175;
  const coveNoise = (fbm(x * 0.011 - 4.7, z * 0.011 + 3.3, 2, 223) - 0.5) * 65;
  // górskie półwyspy wchodzące w boki między regionami: jezioro ma ramiona i zatoki, nie cztery równe ściany
  let spurs = 0;
  for (const [sx, sz, amp, w] of RIM_SPURS) {
    const d2 = ((x - sx) ** 2 + (z - sz) ** 2) / (w * w);
    if (d2 < 5) spurs += amp * Math.exp(-d2);
  }
  const foot = Math.max(800, 1185 + bayNoise + coveNoise - spurs);
  const k = smoothstep(foot, foot + 225, r);
  if (k <= 0) return 0;

  // Ochrona 5 regionów „drugiego brzegu”, aby półwyspy obramowania nie zasypały dróg ani zabudowy
  let safeMask = 1;
  for (let i = FAR_REGION_START; i < REGION_COUNT; i++) {
    const def = REGION_DEFS[REGION_ORDER[i]];
    const d = Math.hypot(x - def.center.x, z - def.center.z);
    safeMask *= smoothstep(def.radius * 0.92, def.radius * 1.18, d);
    if (safeMask <= 0.001) return 0;
  }

  const broad = fbm(x * 0.0058 - 3.4, z * 0.0058 + 1.8, 4, 212);
  const ridge = ridgedFbm(x * 0.0095 + 6.6, z * 0.0095 - 4.1, 4, 213);
  return k * safeMask * (24 + broad * 74 + ridge * 58 * k);
}

/** Krycie ortofotomapy doliny: 1 w niecce, 0 na zboczach otoczenia, więc na mapach nie ma kwadratowej ramki. */
export function valleyMapAlpha(x: number, z: number): number {
  const m = Math.max(Math.abs(x), Math.abs(z));
  if (m < 780) return 1;
  return (1 - smoothstep(8, 46, mountainRim(x, z))) * (1 - smoothstep(1300, 1392, m));
}

/**
 * Majestatyczne masywy górskie wewnątrz doliny:
 *   • Góra Solna / Szczyt Przypławski (północ): główny szczyt ok. 104 m w (240, -1060)
 *     i zachodnie ramię/róg ok. 74 m w (-240, -1060), spięte wysoką przełęczą.
 *   • Południowy szczyt: ok. 68 m w (620, 1020), widoczny z całej południowej doliny.
 */
function mountainMassif(x: number, z: number): number {
  let h = 0;

  // Główny masyw północny: wydłużona grań W-E z ramionami schodzącymi do jeziora
  if (z < -680 && x > -680 && x < 700) {
    // Domain warping dla naturalnych żeber i żlebów
    const wx = x + (fbm(x * 0.0065 + 1.7, z * 0.0065 - 4.2, 3, 301) - 0.5) * 95;
    const wz = z + (fbm(x * 0.0065 - 5.1, z * 0.0065 + 2.8, 3, 302) - 0.5) * 85;
    const ridge = ridgedFbm(wx * 0.0082 + 2.3, wz * 0.0082 - 1.9, 5, 303);
    const spur = ridgedFbm(x * 0.017 - 3.4, z * 0.017 + 6.1, 3, 304);

    // Główny szczyt „Góra Solna” (240, -1060) — ok. 104 m n.p.m.
    const dMain = Math.hypot((wx - 240) / 1.18, (wz + 1060) / 0.88);
    if (dMain < 320) {
      const env = 1 - smoothstep(14, 320, dMain);
      const sharp = Math.pow(env, 1.38);
      const cand = sharp * (68 + ridge * 30 + spur * 12) + Math.pow(env, 2.2) * 14;
      if (cand > h) h = cand;
    }

    // Zachodnie ramię / turnia (-240, -1060) — ok. 74 m n.p.m.
    const dWest = Math.hypot((wx + 240) / 1.12, (wz + 1060) / 0.86);
    if (dWest < 265) {
      const env = 1 - smoothstep(16, 265, dWest);
      const sharp = Math.pow(env, 1.42);
      const cand = sharp * (52 + ridge * 24 + spur * 9);
      if (cand > h) h = cand;
    }

    // Przełęcz / grzbiet łączący oba szczyty między x = -240 a 240 w okolicy z = -1060
    const rx = clamp(wx, -240, 240);
    const dSpine = Math.hypot((wx - rx) * 0.72, (wz + 1060 + Math.sin(rx * 0.009) * 28) * 1.15);
    if (dSpine < 235) {
      const env = 1 - smoothstep(18, 235, dSpine);
      const cand = Math.pow(env, 1.55) * (34 + ridge * 20 + spur * 7);
      if (cand > h) h = cand;
    }
  }

  // Drugi, mniejszy szczyt na południu (620, 1020) — ok. 68 m n.p.m.
  if (z > 680 && x > 280 && x < 980) {
    const wx = x + (fbm(x * 0.0072 + 8.4, z * 0.0072 - 2.6, 3, 311) - 0.5) * 80;
    const wz = z + (fbm(x * 0.0072 - 3.9, z * 0.0072 + 5.7, 3, 312) - 0.5) * 80;
    const dSouth = Math.hypot((wx - 620) / 1.1, (wz - 1020) / 0.92);
    if (dSouth < 275) {
      const env = 1 - smoothstep(14, 275, dSouth);
      const ridge = ridgedFbm(wx * 0.0095 - 4.1, wz * 0.0095 + 3.2, 4, 313);
      const spur = ridgedFbm(x * 0.019 + 1.8, z * 0.019 - 5.4, 3, 314);
      const cand = Math.pow(env, 1.4) * (46 + ridge * 22 + spur * 8);
      if (cand > h) h = cand;
    }
  }

  return h;
}

/** Stary Przypław: wyżyna 5.55..10.5. */
function fieldStary(x: number, z: number): number {
  const h =
    5.95 +
    fbm(x * 0.0105 + 3.1, z * 0.0105 - 8.4, 4, 11) * 3.2 +
    fbm(x * 0.036 - 1.7, z * 0.036 + 4.2, 3, 12) * 0.85;
  return clamp(h, 5.55, 10.5);
}

/** Nowy Brzeg: płaskowyż miejski 5.55..9.0. */
function fieldNowyBrzeg(x: number, z: number): number {
  const h =
    6.35 +
    fbm(x * 0.011 + 7.7, z * 0.011 + 2.2, 4, 21) * 2.4 +
    fbm(x * 0.04 - 5.3, z * 0.04 + 1.1, 3, 22) * 0.62;
  return clamp(h, 5.55, 9.0);
}

/** Archipelag: jezioro (-1.3..-0.85) + wyspy z ARCHIPELAGO_ISLANDS. */
function fieldArchipelag(x: number, z: number): number {
  const bed = -1.3 + fbm(x * 0.03 + 3.3, z * 0.03 - 8.8, 3, 31) * 0.45;
  let h = bed;
  const rock = (fbm(x * 0.11 + 1.9, z * 0.11 - 2.4, 3, 32) - 0.5) * 0.42;
  for (let i = 0; i < ARCHIPELAGO_ISLANDS.length; i++) {
    const isl = ARCHIPELAGO_ISLANDS[i];
    const dx = x - isl.x;
    const dz = z - isl.z;
    const rr = isl.r;
    if (Math.abs(dx) >= rr || Math.abs(dz) >= rr) continue;
    const d2 = dx * dx + dz * dz;
    if (d2 >= rr * rr) continue;
    const t = Math.sqrt(d2) / rr;
    const s = 1 - smoothstep(0.55, 1.0, t);
    const cand = bed + (isl.top - bed) * s + rock * s;
    if (cand > h) h = cand;
  }
  return h > 3.0 ? Math.min(h, 7.5) : h;
}

/** Więzienie Solne: klif 2.8..7.8 (im bliżej środka, tym wyżej). */
function fieldWiezenie(x: number, z: number, t: number): number {
  const core = 1 - smoothstep(0.16, 0.9, t);
  const rough = (fbm(x * 0.045 + 2.4, z * 0.045 - 6.1, 3, 41) - 0.5) * 1.7;
  const h = 2.85 + core * 4.35 + rough * (0.35 + 0.65 * core);
  return clamp(h, 2.8, 7.8);
}

/** Zatopiona Stacja: mulista niecka 1.0..1.52 (zalana przy wodzie 2, sucha przy 1). */
function fieldStation(x: number, z: number): number {
  const h =
    1.02 +
    fbm(x * 0.03 + 1.2, z * 0.03 - 5.5, 3, 51) * 0.42 +
    fbm(x * 0.09 - 4.4, z * 0.09 + 2.8, 2, 52) * 0.08;
  return clamp(h, 1.0, 1.52);
}

/** Solne Wyrobiska: tarasy 0.64..1.44 + krystaliczne garby do ~2.1. */
function fieldSolne(x: number, z: number): number {
  const n = fbm(x * 0.017 + 5.5, z * 0.017 + 1.7, 4, 61);
  const lv = n * 4;
  const i = Math.floor(lv);
  const f = lv - i;
  const stepped = (Math.min(i, 3) + smoothstep(0.5, 0.9, f)) / 4;
  let h = 0.64 + stepped * 0.8;
  const cap = smoothstep(0.76, 0.9, n);
  h += cap * 0.74;
  h += (fbm(x * 0.1 + 8.8, z * 0.1 - 3.3, 2, 62) - 0.5) * 0.12;
  return clamp(h, 0.56, 2.2);
}

/** Cmentarzysko Barek: łacha 0.6..1.4 + cypel portowy (258, 246) do ~4.3. */
function fieldCmentarzysko(x: number, z: number): number {
  const base =
    0.66 +
    fbm(x * 0.028 + 4.4, z * 0.028 - 9.2, 3, 71) * 0.58 +
    fbm(x * 0.09 - 1.9, z * 0.09 + 7.7, 2, 72) * 0.1;
  let h = base;
  const dx = x - PORT_SPIT.x;
  const dz = z - PORT_SPIT.z;
  if (Math.abs(dx) < 40 && Math.abs(dz) < 40) {
    const ds = Math.sqrt(dx * dx + dz * dz);
    if (ds < 40) {
      const spit = 1 - smoothstep(13, 40, ds);
      const tree = (fbm(x * 0.07 + 2.1, z * 0.07 + 6.3, 2, 73) - 0.5) * 0.35;
      const cand = base + spit * (3.35 + tree * spit);
      if (cand > h) h = cand;
    }
  }
  return clamp(h, 0.56, 4.5);
}

/** Dno Rzeki: niecka -2.0..-1.05 + koryto + kopiec Monolitu (20, 130) ≈ -0.54. */
function fieldDnoRzeki(x: number, z: number): number {
  const bed = -1.62 + fbm(x * 0.024 - 2.2, z * 0.024 + 6.6, 4, 81) * 0.5;
  const zc =
    120 +
    26 * Math.sin(x * 0.026 + 0.6) +
    10 * Math.sin(x * 0.055 - 1.1);
  const dc = Math.abs(z - zc);
  const channel = (1 - smoothstep(2, 18, dc)) * 0.36;
  let h = bed - channel + (fbm(x * 0.09 + 3.6, z * 0.09 - 8.1, 2, 82) - 0.5) * 0.1;
  const mx = x - MONOLITH_POS.x;
  const mz = z - MONOLITH_POS.z;
  if (Math.abs(mx) < 30 && Math.abs(mz) < 30) {
    const dm = Math.sqrt(mx * mx + mz * mz);
    if (dm < 28) {
      const mound = -1.3 + 0.76 * (1 - smoothstep(5, 28, dm));
      if (mound > h) h = mound;
    }
  }
  return clamp(h, -2.0, -0.5);
}

/** Tunel Kolejowy: dolinka 2.8..4.2, a na wschód od portalu skaliste zbocze do ~15. */
function fieldTunel(x: number, z: number): number {
  const valley = clamp(3.0 + fbm(x * 0.022 + 6.1, z * 0.022 - 4.7, 3, 91) * 1.0 + (fbm(x * 0.08, z * 0.08, 2, 92) - 0.5) * 0.2, 2.8, 4.2);
  // nad samym portalem zbocze jest strome (podtrzymuje je mur oporowy), dalej łagodnieje
  const off = Math.abs(z - TUNNEL_PORTAL.z);
  const edge = 524 + off * 0.1;
  const hill = smoothstep(edge, edge + 13 + smoothstep(12, 60, off) * 27, x);
  if (hill <= 0) return valley;
  return valley + hill * (8.2 + fbm(x * 0.03 - 1.4, z * 0.03 + 8.2, 4, 93) * 5.4);
}

/** Sanatorium „Brzezina”: łagodne wzgórze 6.0..11.0. */
function fieldSanatorium(x: number, z: number, t: number): number {
  const core = 1 - smoothstep(0.12, 0.86, t);
  const h = 6.05 + core * 2.6 + fbm(x * 0.014 - 3.7, z * 0.014 + 5.9, 4, 101) * 2.2 - 0.5;
  return clamp(h, 6.0, 11.0);
}

/** Elektrownia: przedpole 6.5..8, basen dolnej wody przy murze i korona zapory 11.2. */
function fieldElektrownia(x: number, z: number): number {
  const base = clamp(6.3 + fbm(x * 0.018 + 2.8, z * 0.018 - 7.3, 4, 111) * 1.9, 6.5, 8.2);
  // za murem korona podnosi się natychmiast (skrywa to beton), poza murem — szeroką pochylnią
  const ramp = Math.max(smoothstep(DAM_FACE.x1, DAM_FACE.x1 + 18, x), smoothstep(-DAM_FACE.x0, -DAM_FACE.x0 + 18, -x));
  const start = -DAM_FACE.z + 1.3 - ramp * 24;
  const rise = smoothstep(start, start + 3.4 + ramp * 28.6, -z) * (1 - smoothstep(590, 622, -z));
  let h = base + (DAM_FACE.crest - base) * rise;
  // basen: czarna woda stoi pod samym murem
  const bx = (x + 26) / 52;
  const bz = (z + 524) / 15;
  const bd = Math.sqrt(bx * bx + bz * bz);
  if (bd < 1.25 && z > DAM_FACE.z - 1.2) h += (2.4 - h) * (1 - smoothstep(0.72, 1.25, bd));
  return clamp(h, 2.4, 12.0);
}

/** Odwrócony Las: torfowisko z płytkimi oczkami (4.35, brodzenie przy wodzie 3) i kępami do 7.2. */
function fieldLas(x: number, z: number, t: number): number {
  const n1 = fbm(x * 0.034 + 4.9, z * 0.034 - 2.6, 3, 121);
  const n2 = fbm(x * 0.013 - 8.3, z * 0.013 + 3.8, 3, 122);
  const core = 1 - smoothstep(0.12, 0.4, t);
  const h = 4.35 + smoothstep(0.34, 0.5, n1 + core * 0.16) * 0.72 + smoothstep(0.5, 0.78, n2) * 1.7 + smoothstep(0.55, 0.8, n1) * 0.7;
  return clamp(h, 4.35, 7.2);
}

/** Stary Cmentarz: wzgórze 3.0..8.5. */
function fieldCmentarz(x: number, z: number, t: number): number {
  const core = 1 - smoothstep(0.1, 0.9, t);
  const h = 2.7 + core * 3.5 + fbm(x * 0.017 + 9.4, z * 0.017 + 1.9, 4, 131) * 1.9;
  return clamp(h, 3.0, 8.5);
}

/** Osada „Mielizna”: łacha 0.8..1.7 i kępa z chatami 2.9 (do 4.0). */
function fieldOsada(x: number, z: number): number {
  const base = 0.72 + fbm(x * 0.026 - 5.8, z * 0.026 + 7.1, 3, 141) * 0.85 + (fbm(x * 0.09, z * 0.09, 2, 142) - 0.5) * 0.12;
  const d = Math.hypot(x - FISHING_MOUND.x, (z - FISHING_MOUND.z) * 1.15);
  const mound = (1 - smoothstep(16, 52, d)) * (1.75 + fbm(x * 0.04 + 3.3, z * 0.04, 2, 143) * 0.7);
  return clamp(base + mound, 0.8, 4.0);
}

/** Baza R-47: wzgórze 6.0..11.5. */
function fieldRadar(x: number, z: number, t: number): number {
  const core = 1 - smoothstep(0.14, 0.88, t);
  const h = 5.7 + core * 3.9 + fbm(x * 0.016 + 1.6, z * 0.016 - 9.8, 4, 151) * 1.9;
  return clamp(h, 6.0, 11.5);
}

/** Katedra: wyspa 0.8..5.5, najwyższa wokół tarasu świątyni. */
function fieldKatedra(x: number, z: number, t: number): number {
  const core = 1 - smoothstep(0.16, 0.8, t);
  const h = 0.75 + core * 2.3 + (fbm(x * 0.016 + 5.2, z * 0.016 - 2.9, 4, 161) - 0.32) * 3.4 * (0.3 + 0.7 * core);
  return clamp(h, 0.8, 5.5);
}

/** Lustrzane Miasto: wzgórze 5.6..10.5 opadające ku rynkowi. */
function fieldWidmo(x: number, z: number, t: number): number {
  const rim = smoothstep(0.24, 0.62, t);
  const h = 5.9 + rim * 1.5 + fbm(x * 0.0125 - 6.3, z * 0.0125 + 4.4, 4, 171) * 3.6 * (0.35 + 0.65 * rim);
  return clamp(h, 5.6, 10.5);
}

/** Obiekt 04: płaskowyż 6.2..12.0. */
function fieldBunkier(x: number, z: number, t: number): number {
  const core = 1 - smoothstep(0.2, 0.86, t);
  const h = 5.9 + core * 2.0 + fbm(x * 0.0135 + 3.9, z * 0.0135 + 6.8, 4, 181) * 4.2;
  return clamp(h, 6.2, 12.0);
}

/** Koryto pod mostem (oś x w funkcji z): omija środkową wyspę filarów i oba brzegi. */
export function gorgeChannelX(z: number): number {
  return 1066 + smoothstep(92, 158, z) * 44 + Math.sin(z * 0.021 + 1.3) * 3.5 - smoothstep(250, 400, z) * 26;
}

/** Most „Krakus”: wąwóz 2.8..3.7, koryto rzeki do -1.6 i strome brzegi do 8.5. */
function fieldMost(x: number, z: number): number {
  const off = Math.abs(x - 1082) + (fbm(z * 0.02 + 1.1, x * 0.012, 3, 191) - 0.5) * 34;
  const bank = smoothstep(72, 106, off);
  const floor = 2.86 + fbm(x * 0.03 + 2.7, z * 0.03 - 5.1, 3, 192) * 0.8;
  const top = 6.1 + fbm(x * 0.017 - 1.8, z * 0.017 + 7.4, 4, 193) * 2.6;
  const h = clamp(floor + (top - floor) * bank, 2.8, 8.5);
  const dc = Math.abs(x - gorgeChannelX(z));
  return dc < 17 ? h + (-1.6 - h) * (1 - smoothstep(9, 17, dc)) : h;
}

/** Solna Pustynia: płaska biel -0.7..1.2 otoczona fosą -1.35, sucha dopiero przy wodzie 0. */
function fieldPustynia(x: number, z: number, t: number): number {
  const inner = 1 - smoothstep(0.52, 0.72, t);
  const flat = -0.45 + fbm(x * 0.0085 + 7.7, z * 0.0085 - 3.6, 3, 196) * 1.15 + (fbm(x * 0.06, z * 0.06, 2, 197) - 0.5) * 0.16;
  return clamp(-1.35 + (flat + 1.35) * inner, -1.6, 1.2);
}

const REGION_FIELDS: ReadonlyArray<(x: number, z: number, t: number) => number> = [
  (x, z) => fieldStary(x, z),
  (x, z) => fieldNowyBrzeg(x, z),
  (x, z) => fieldArchipelag(x, z),
  (x, z, t) => fieldWiezenie(x, z, t),
  (x, z) => fieldStation(x, z),
  (x, z) => fieldSolne(x, z),
  (x, z) => fieldCmentarzysko(x, z),
  (x, z) => fieldDnoRzeki(x, z),
  (x, z) => fieldTunel(x, z),
  (x, z, t) => fieldSanatorium(x, z, t),
  (x, z) => fieldElektrownia(x, z),
  (x, z, t) => fieldLas(x, z, t),
  (x, z, t) => fieldCmentarz(x, z, t),
  (x, z) => fieldOsada(x, z),
  (x, z, t) => fieldRadar(x, z, t),
  (x, z, t) => fieldKatedra(x, z, t),
  (x, z, t) => fieldWidmo(x, z, t),
  (x, z, t) => fieldBunkier(x, z, t),
  (x, z) => fieldMost(x, z),
  (x, z, t) => fieldPustynia(x, z, t),
];

// ─────────────────────────────────────────────────────────────────────────────
//  Korytarze (szlaki, szosa, nasypy, groble, niskie przejścia) i platformy
// ─────────────────────────────────────────────────────────────────────────────

export type CorridorKind = 'trail' | 'road' | 'rail' | 'causeway' | 'dyke';

export interface CorridorNode {
  x: number;
  z: number;
  h: number;
}

export interface CorridorDef {
  id: string;
  kind: CorridorKind;
  halfWidth: number;
  shoulder: number;
  nodes: readonly CorridorNode[];
}

function n(x: number, z: number, h: number): CorridorNode {
  return { x, z, h };
}

const RAW_CORRIDORS: CorridorDef[] = [
  // ── SZLAKI (dirt / packed gravel) ──────────────────────────────────────────
  {
    // Stary Przypław → Śluza 1 (5.3)
    id: 'trail_stary_sluice1',
    kind: 'trail',
    halfWidth: 3.4,
    shoulder: 8,
    nodes: [
      n(-10, -324, 6.2), n(-11, -312, 6.2), n(-13, -300, 6.2), n(-21, -285, 5.9),
      n(-35, -268, 5.64), n(-53, -252, 5.47), n(-75, -240, 5.37), n(-99, -232, 5.32),
      n(-122, -228, 5.3), n(-145, -225, 5.3),
    ],
  },
  {
    // Wyspa Rybacka → dziedziniec więzienia (północne wejście, 3.0..3.4; dostępne przy wodzie 2)
    id: 'trail_prison_approach',
    kind: 'trail',
    halfWidth: 3.0,
    shoulder: 6.0,
    nodes: [
      n(-312, 36, 3.3), n(-313, 46, 3.04), n(-315, 58, 3.0), n(-317, 72, 3.0),
      n(-316, 88, 3.0), n(-314, 104, 3.0), n(-312, 122, 3.02), n(-312, 138, 3.1),
      n(-318, 148, 3.2), n(-325, 160, 3.28), n(-325, 172, 3.34), n(-318, 176, 3.4),
      n(-304, 173, 3.4),
    ],
  },
  {
    // Stacja: wschodnie obejście placu dworcowego (3.7..4.0; suche przy wodzie 2)
    id: 'trail_station_east_loop',
    kind: 'trail',
    halfWidth: 3.4,
    shoulder: 6.5,
    nodes: [
      n(252, 10, 4.0), n(256, 1, 3.94), n(259, -8, 3.9), n(265, -15, 3.86),
      n(273, -16, 3.84), n(280, -10, 3.82), n(286, -12, 3.82), n(288, -19, 3.82),
      n(292, -12, 3.84), n(294, -2, 3.86), n(295, 8, 3.88), n(296, 16, 3.92),
      n(295, 25, 3.94), n(290, 31, 3.9), n(282, 31, 3.82), n(273, 27, 3.72),
      n(264, 21, 3.74),
    ],
  },
  {
    // Stacja: zachodni peron → Śluza 2 (2.7..4.0; suche przy wodzie 2)
    id: 'trail_station_west',
    kind: 'trail',
    halfWidth: 3.4,
    shoulder: 6.5,
    nodes: [
      n(234, 17, 3.76), n(231, 23, 3.62), n(231, 29, 3.55), n(232, 34, 3.52),
      n(232, 38, 3.5), n(226, 44, 3.4), n(218, 47, 3.35), n(210, 55, 3.2),
      n(204, 66, 3.05), n(198, 80, 2.9), n(192, 96, 2.78), n(185, 112, 2.7),
      n(185, 115, 2.7),
    ],
  },
  {
    // Śluza 2 → południowy trakt → Śluza 3 → hub solny (blokowane przy wodzie 2 na wys. ~1.65)
    id: 'trail_sluice2_salt',
    kind: 'trail',
    halfWidth: 3.4,
    shoulder: 8,
    nodes: [
      n(185, 115, 2.7), n(173, 126, 2.28), n(161, 134, 1.98), n(152, 146, 1.74),
      n(149, 162, 1.56), n(151, 180, 1.44), n(152, 200, 1.36), n(150, 222, 1.3),
      n(147, 244, 1.27), n(143, 262, 1.26), n(132, 278, 1.25), n(112, 290, 1.24),
      n(88, 296, 1.22), n(62, 297, 1.2), n(36, 296, 1.17), n(10, 294, 1.13),
      n(-16, 291, 1.08), n(-42, 287, 1.02), n(-68, 281, 0.96), n(-90, 270, 0.9),
      n(-100, 262, 0.82), n(-100, 260, 0.8), n(-106, 272, 0.86), n(-112, 282, 0.94),
      n(-115, 290, 1.0),
    ],
  },

  // ── SZOSA (Nowy Brzeg ↔ Stary Przypław, y ≈ 5.6..6.35; sucha przy wodzie 3) ─
  {
    id: 'road_stary_nowy_brzeg',
    kind: 'road',
    halfWidth: 6.2,
    shoulder: 11,
    nodes: [
      n(-10, -324, 6.2), n(4, -318, 6.04), n(26, -310, 5.92), n(52, -303, 5.8),
      n(80, -296, 5.72), n(108, -289, 5.64), n(136, -284, 5.6), n(164, -279, 5.6),
      n(192, -274.5, 5.62), n(218, -272.4, 5.9), n(240, -265.5, 6.2), n(258, -257, 6.35),
      n(274, -250, 6.35),
    ],
  },

  // ── KOLEJ (zjazd z Nowego Brzegu do stacji; 2.7? nie — 3.32..6.35) ─────────
  {
    id: 'rail_nowy_brzeg_stacja',
    kind: 'rail',
    halfWidth: 3.6,
    shoulder: 6.5,
    nodes: [
      n(262, -212, 6.35), n(263, -192, 6.0), n(262, -170, 5.5), n(258, -150, 4.9),
      n(250, -130, 4.38), n(240, -110, 3.98), n(232, -92, 3.74), n(227, -74, 3.56),
      n(228, -56, 3.45), n(232, -42, 3.44), n(236, -30, 3.5), n(240, -18, 3.68),
      n(244, -8, 3.9), n(248, 0, 4.0), n(252, 8, 4.0), n(255, 13, 4.0),
    ],
  },

  // ── GROBLE WYSOKIE (causeway, y ≈ 5.05..6.3; dostępne przy wodzie 3) ───────
  {
    // Śluza 1 → Brama Północna
    id: 'causeway_sluice1_brama',
    kind: 'causeway',
    halfWidth: 2.6,
    shoulder: 4.6,
    nodes: [
      n(-145, -225, 5.3), n(-161, -214, 5.14), n(-178, -200, 5.07), n(-192, -184, 5.05),
      n(-197, -176, 5.2), n(-200, -165, 5.5),
    ],
  },
  {
    // Brama Północna → wyspa Kościoła (Zakrystia) — grobla od północy (y ≈ 5.2)
    id: 'causeway_brama_kosciol',
    kind: 'causeway',
    halfWidth: 2.6,
    shoulder: 4.6,
    nodes: [
      n(-208, -157, 5.3), n(-215, -161, 5.08), n(-226, -157, 5.06), n(-236, -148, 5.05),
      n(-243, -137, 5.05), n(-248, -125, 5.06), n(-250, -113, 5.15), n(-250, -101, 5.55),
      n(-250, -90, 6.1), n(-250, -84, 6.3), n(-250, -76, 6.3),
    ],
  },
  {
    // Kościół → Wyspa Dzwonnicy
    id: 'causeway_kosciol_dzwonnica',
    kind: 'causeway',
    halfWidth: 2.6,
    shoulder: 4.6,
    nodes: [
      n(-260, -85, 6.0), n(-267, -88, 5.25), n(-274, -92, 5.07), n(-281, -95, 5.07),
      n(-287, -98, 5.3), n(-291, -100, 5.7), n(-294, -101, 6.2),
    ],
  },
  {
    // Dzwonnica → grzbiet południowy (Dzwonnik / zegarek)
    id: 'causeway_dzwonnica_poludnie',
    kind: 'causeway',
    halfWidth: 2.6,
    shoulder: 4.6,
    nodes: [
      n(-300, -112, 6.3), n(-296, -118, 5.6), n(-294, -123, 5.06), n(-293, -127, 5.06),
      n(-291, -133, 5.3), n(-288, -138, 6.0),
    ],
  },
  {
    // Dzwonnica → Kapliczki Nocą (zachodni grzbiet)
    id: 'causeway_dzwonnica_kapliczki',
    kind: 'causeway',
    halfWidth: 2.6,
    shoulder: 4.6,
    nodes: [
      n(-294, -89, 5.45), n(-291, -81, 5.1), n(-288, -73, 5.05), n(-285, -65, 5.2),
      n(-282, -58, 5.6),
    ],
  },
  {
    // Kapliczki Nocą → Wyspa Promu (zachodni cypel)
    id: 'causeway_kapliczki_prom',
    kind: 'causeway',
    halfWidth: 2.6,
    shoulder: 4.6,
    nodes: [
      n(-287, -57.5, 5.55), n(-294, -59, 5.12), n(-301, -60, 5.05), n(-308, -61, 5.1),
      n(-314, -61, 5.45),
    ],
  },
  {
    // Kościół (krzyż) → Wyspa Południowa
    id: 'causeway_kosciol_poludniowa',
    kind: 'causeway',
    halfWidth: 2.6,
    shoulder: 4.6,
    nodes: [
      n(-251, -24, 5.3), n(-253, -13, 5.08), n(-255, -2, 5.05), n(-257, 7, 5.08),
      n(-259, 15, 5.2), n(-261, 21, 5.38),
    ],
  },

  // ── NISKIE PRZEJŚCIA (dyke, y ≈ 2.84..3.6; dostępne dopiero przy wodzie 2) ─
  {
    // grzbiet Dzwonnicy → Kępa Kluczyka
    id: 'dyke_dzwonnica_kluczyk',
    kind: 'dyke',
    halfWidth: 2.2,
    shoulder: 4.5,
    nodes: [
      n(-285, -49, 3.55), n(-287, -44, 3.3), n(-289, -38, 2.9), n(-291, -33, 2.84),
      n(-293, -29, 3.55),
    ],
  },
  {
    // Kościół (południe) → Kępa Barku
    id: 'dyke_kosciol_barku',
    kind: 'dyke',
    halfWidth: 2.2,
    shoulder: 4.5,
    nodes: [
      n(-234, -35, 3.6), n(-232, -30, 3.3), n(-230, -25, 2.9), n(-227, -20, 2.84),
      n(-226, -18, 3.55),
    ],
  },
  {
    // Kępa Barku → Kępa Wschodnia
    id: 'dyke_barku_wschodnia',
    kind: 'dyke',
    halfWidth: 2.2,
    shoulder: 4.5,
    nodes: [
      n(-220, -13, 3.35), n(-214, -8, 2.9), n(-208, -3, 2.85), n(-202, 2, 2.9),
      n(-197, 5, 3.55),
    ],
  },
  {
    // Kępa Wschodnia → Kępa Trzciny (długa kładka na palach)
    id: 'dyke_wschodnia_trzciny',
    kind: 'dyke',
    halfWidth: 2.2,
    shoulder: 4.5,
    nodes: [
      n(-187, -5, 3.5), n(-181, -13, 2.95), n(-175, -21, 2.87), n(-169, -29, 2.85),
      n(-164, -36, 2.85), n(-159, -43, 2.9), n(-155, -48, 3.05), n(-151, -54, 3.55),
    ],
  },
  {
    // Wyspa Południowa → Kępa Promu
    id: 'dyke_poludniowa_promu',
    kind: 'dyke',
    halfWidth: 2.2,
    shoulder: 4.5,
    nodes: [
      n(-280, 22.6, 3.4), n(-285, 23, 3.1), n(-290, 23.2, 2.9), n(-296, 23.6, 2.86),
      n(-302, 23.9, 2.88), n(-307, 24, 3.1), n(-310, 24, 3.5),
    ],
  },
  {
    // Kępa Promu → Kępa Kluczyka
    id: 'dyke_promu_kluczyk',
    kind: 'dyke',
    halfWidth: 2.2,
    shoulder: 4.5,
    nodes: [
      n(-307.5, 12.8, 3.35), n(-304, 4, 2.92), n(-301, -4, 2.86), n(-299, -11, 2.85),
      n(-297, -17, 2.87), n(-295, -22, 3.05), n(-294, -27, 3.55),
    ],
  },
  {
    // Kępa Promu → Kępa Rzeczna
    id: 'dyke_promu_rzeczna',
    kind: 'dyke',
    halfWidth: 2.2,
    shoulder: 4.5,
    nodes: [
      n(-322, 17, 3.3), n(-327, 13.5, 2.92), n(-332, 10, 2.86), n(-337, 6.5, 2.88),
      n(-341, 3.8, 3.05), n(-344, 1.5, 3.45),
    ],
  },
  {
    // grzbiet Dzwonnicy → Kępa Zachodnia
    id: 'dyke_dzwonnica_rybacka',
    kind: 'dyke',
    halfWidth: 2.2,
    shoulder: 4.5,
    nodes: [
      n(-303, -133.6, 3.55), n(-308, -132.4, 3.05), n(-314, -131, 2.9), n(-321, -129.4, 2.86),
      n(-327, -127.8, 2.86), n(-332, -126.4, 3.05), n(-336, -125, 3.5),
    ],
  },
  {
    // Kościół → Wyspa Rybacka
    id: 'dyke_kosciol_rybacy',
    kind: 'dyke',
    halfWidth: 2.2,
    shoulder: 4.5,
    nodes: [
      n(-237, -102, 3.6), n(-235, -105, 3.2), n(-232, -109, 2.92), n(-229, -112, 2.88),
      n(-228, -115, 3.35), n(-227, -117, 3.55),
    ],
  },
  {
    // Wyspa Rybacka → Kępa Kładki
    id: 'dyke_rybacy_kladki',
    kind: 'dyke',
    halfWidth: 2.2,
    shoulder: 4.5,
    nodes: [
      n(-224, -121, 3.4), n(-221, -124, 2.9), n(-217, -129, 2.86), n(-215, -132, 3.1),
      n(-214, -134, 3.55),
    ],
  },

  // ── PIERŚCIEŃ ZEWNĘTRZNY: dojazdy do siedmiu nowych regionów ───────────────
  {
    // Stary Przypław → podjazd Sanatorium (sucha przy wodzie 3)
    id: 'road_stary_sanatorium',
    kind: 'road',
    halfWidth: 3.6,
    shoulder: 9,
    nodes: [
      n(-13, -300, 6.2), n(-24, -297, 6.9), n(-40, -298, 7.8), n(-62, -306, 8.2), n(-82, -322, 7.95),
      n(-100, -344, 7.8), n(-120, -367, 6.9), n(-142, -388, 6.0), n(-168, -408, 5.75),
      n(-196, -425, 6.0), n(-222, -438, 6.9), n(-248, -448, 8.1), n(-272, -455, 9.1),
      n(-292, -459, 9.4),
    ],
  },
  {
    // Stary Przypław → pochylnia na koronę Zapory 47 (sucha przy wodzie 3)
    id: 'road_stary_elektrownia',
    kind: 'road',
    halfWidth: 3.6,
    shoulder: 9,
    nodes: [
      n(26, -310, 5.93), n(31, -322, 7.2), n(33, -338, 7.8), n(32, -356, 7.7), n(28, -378, 7.65),
      n(24, -405, 7.4), n(24, -430, 6.7), n(30, -455, 6.4), n(42, -478, 6.6), n(55, -500, 7.4),
      n(62, -520, 9.0), n(56, -538, 10.6), n(42, -549, 11.2), n(20, -554, 11.2), n(-6, -556, 11.2),
    ],
  },
  {
    // Nowy Brzeg → brama Bazy R-47 (sucha przy wodzie 3)
    id: 'road_nowy_brzeg_radar',
    kind: 'road',
    halfWidth: 4,
    shoulder: 9.5,
    nodes: [
      n(284, -278, 6.35), n(306, -284, 6.35), n(330, -292, 6.9), n(352, -304, 7.2), n(374, -321, 6.6),
      n(396, -340, 6.0), n(418, -358, 5.9), n(440, -376, 6.6), n(462, -394, 8.0), n(484, -410, 9.6),
      n(500, -421, 10.4), n(512, -430, 10.6),
    ],
  },
  {
    // Nasyp od zwrotnicy przy stacji do portalu tunelu (3.5..4.5; suchy przy wodzie 2)
    id: 'rail_stacja_tunel',
    kind: 'rail',
    halfWidth: 3.4,
    shoulder: 6.5,
    nodes: [
      n(248, 0, 4.0), n(252, -8, 3.95), n(260, -15, 3.9), n(271, -19, 3.86), n(284, -22, 3.84),
      n(300, -25, 3.76), n(320, -28, 3.62), n(344, -31, 3.52), n(370, -34, 3.5), n(398, -37, 3.55),
      n(424, -39.5, 3.75), n(448, -41.4, 4.1), n(470, -42.3, 4.45), n(490, -42.4, 4.5),
      n(521, -42.4, 4.5),
    ],
  },
  {
    // Wyspa Promu → Odwrócony Las (kładka 5.1; sucha przy wodzie 3)
    id: 'causeway_prom_las',
    kind: 'causeway',
    halfWidth: 2.4,
    shoulder: 4.6,
    nodes: [
      n(-327, -64, 5.9), n(-334, -67, 5.35), n(-343, -72, 5.12), n(-356, -81, 5.1), n(-372, -93, 5.1),
      n(-390, -106, 5.1), n(-408, -118, 5.12), n(-428, -130, 5.2), n(-448, -141, 5.25),
      n(-468, -152, 5.3), n(-488, -164, 5.35), n(-506, -174, 5.4),
    ],
  },
  {
    // Odwrócony Las: pętla kładek w głąb bagna
    id: 'causeway_las_petla',
    kind: 'causeway',
    halfWidth: 1.9,
    shoulder: 4.2,
    nodes: [
      n(-506, -174, 5.4), n(-520, -177, 5.35), n(-533, -184, 5.3), n(-545, -196, 5.25),
      n(-560, -208, 5.2), n(-578, -214, 5.2), n(-596, -206, 5.2), n(-604, -190, 5.2),
      n(-596, -172, 5.2), n(-578, -160, 5.2), n(-558, -153, 5.25), n(-538, -152, 5.3),
      n(-520, -158, 5.35), n(-506, -174, 5.4),
    ],
  },
  {
    // Brama ZK „Solnik” → brama cmentarna (3.1+; dostępna przy wodzie 2)
    id: 'trail_wiezienie_cmentarz',
    kind: 'trail',
    halfWidth: 3.0,
    shoulder: 7.5,
    nodes: [
      n(-304, 197, 6.6), n(-318, 208, 6.4), n(-345, 225, 6.1), n(-368, 243, 4.3), n(-388, 262, 3.3),
      n(-408, 282, 3.1), n(-430, 303, 3.1), n(-450, 324, 3.4), n(-468, 344, 4.3), n(-484, 361, 5.4),
      n(-498, 374, 6.1), n(-502, 386, 6.3), n(-512, 402, 6.5), n(-526, 418, 6.6),
    ],
  },
  {
    // Cmentarzysko Barek → Osada „Mielizna” (dostępna przy wodzie 1)
    id: 'trail_barki_osada',
    kind: 'trail',
    halfWidth: 3.0,
    shoulder: 7.5,
    nodes: [
      n(300, 281, 0.9), n(318, 294, 0.95), n(345, 306, 1.05), n(372, 319, 1.05), n(398, 331, 1.05),
      n(424, 343, 1.1), n(448, 354, 1.25), n(470, 363, 1.8), n(488, 370, 2.6), n(502, 376, 2.9),
    ],
  },

  // ── DRUGI BRZEG: dojazdy do pięciu regionów za dawną granicą świata ────────
  {
    // Wyrobiska → Katedra: grobla pielgrzymów (1.0..1.3; zalana przy wodzie 2, sucha przy 1)
    id: 'causeway_wyrobiska_katedra',
    kind: 'causeway',
    halfWidth: 3.2,
    shoulder: 7,
    nodes: [
      n(-115, 290, 1.0), n(-110, 330, 1.0), n(-98, 400, 1.0), n(-82, 500, 1.0), n(-66, 600, 1.05),
      n(-52, 700, 1.1), n(-43, 800, 1.15), n(-40, 880, 1.3), n(-40, 930, 1.9), n(-40, 962, 2.8), n(-40, 990, 3.2),
    ],
  },
  {
    // Szosa do Bazy R-47 → Lustrzane Miasto (sucha przy wodzie 3)
    id: 'road_radar_widmo',
    kind: 'road',
    halfWidth: 4,
    shoulder: 9.5,
    nodes: [
      n(440, -376, 6.6), n(468, -368, 6.7), n(505, -360, 6.6), n(548, -362, 6.4), n(592, -380, 6.2),
      n(632, -412, 6.0), n(668, -454, 5.9), n(702, -502, 5.85), n(740, -552, 5.85), n(782, -604, 5.9),
      n(826, -660, 6.1), n(868, -712, 6.3), n(906, -752, 6.4), n(938, -786, 6.4), n(962, -808, 6.4),
    ],
  },
  {
    // Sanatorium → Obiekt 04 (sucha przy wodzie 3)
    id: 'road_sanatorium_bunkier',
    kind: 'road',
    halfWidth: 3.8,
    shoulder: 9,
    nodes: [
      n(-304, -466, 9.4), n(-344, -462, 9.3), n(-386, -470, 8.4), n(-432, -492, 7.2), n(-482, -522, 6.4),
      n(-536, -558, 6.0), n(-596, -600, 5.9), n(-660, -648, 5.9), n(-724, -694, 6.1), n(-790, -740, 6.8),
      n(-850, -778, 7.7), n(-900, -806, 8.3), n(-936, -826, 8.6), n(-952, -838, 8.6),
    ],
  },
  {
    // Korona Zapory 47 (między murem a halą turbin) → rozstaj na drodze do Obiektu 04 (sucha przy wodzie 3)
    id: 'road_zapora_bunkier',
    kind: 'road',
    halfWidth: 3.4,
    shoulder: 9,
    nodes: [
      n(-6, -556, 11.2), n(-22, -551, 11.2), n(-36, -546, 11.2), n(-76, -546, 11.2), n(-92, -553, 10.9), n(-108, -569, 9.9), n(-132, -586, 8.6), n(-176, -606, 7.0),
      n(-232, -622, 6.2), n(-300, -632, 5.9), n(-376, -634, 5.8), n(-452, -626, 5.8), n(-528, -610, 5.85), n(-596, -600, 5.9),
    ],
  },
  {
    // Plac przy tunelu → zachodni przyczółek mostu (2.95+; dostępna przy wodzie 2)
    id: 'trail_tunel_most',
    kind: 'trail',
    halfWidth: 3.4,
    shoulder: 8,
    nodes: [
      n(498, -30, 4.5), n(508, -10, 4.2), n(528, 14, 3.6), n(556, 40, 3.2), n(596, 62, 3.0), n(650, 78, 2.95),
      n(716, 88, 2.95), n(782, 98, 2.95), n(846, 112, 3.0), n(900, 130, 3.6), n(938, 146, 5.2), n(966, 160, 7.0),
    ],
  },
  {
    // Zejście z przyczółka na dno wąwozu, rumowisko w poprzek koryta i podejście na wschodni brzeg
    id: 'trail_most_wawoz',
    kind: 'trail',
    halfWidth: 3.0,
    shoulder: 6,
    nodes: [
      n(966, 160, 7.0), n(970, 142, 6.4), n(984, 126, 5.0), n(1004, 118, 3.7), n(1026, 124, 3.1), n(1048, 134, 2.9),
      n(1072, 138, 2.8), n(1094, 134, 2.75), n(1114, 128, 2.8), n(1136, 128, 3.1), n(1158, 134, 4.2), n(1178, 146, 6.0), n(1194, 160, 7.0),
    ],
  },
  {
    // Lustrzane Miasto → most (3.1 w dolinie: przejezdna przy wodzie 2)
    id: 'trail_widmo_most',
    kind: 'trail',
    halfWidth: 3.4,
    shoulder: 8,
    nodes: [
      n(988, -806, 6.4), n(1002, -764, 6.5), n(1020, -712, 6.4), n(1038, -652, 5.6), n(1052, -590, 4.0), n(1060, -520, 3.2),
      n(1058, -430, 3.05), n(1044, -330, 3.05), n(1022, -230, 3.05), n(998, -130, 3.05), n(978, -40, 3.1), n(962, 40, 3.6), n(954, 100, 5.4), n(966, 160, 7.0),
    ],
  },
  {
    // Cmentarz → Solna Pustynia (fosa na -1.25: przejście dopiero przy wodzie 0)
    id: 'trail_cmentarz_pustynia',
    kind: 'trail',
    halfWidth: 3.0,
    shoulder: 8,
    nodes: [
      n(-526, 418, 6.6), n(-546, 436, 6.0), n(-572, 462, 4.3), n(-606, 500, 2.1), n(-650, 552, 0.95), n(-706, 612, 0.75),
      n(-762, 670, 0.6), n(-812, 726, -0.3), n(-856, 776, -1.25), n(-900, 822, -1.2), n(-944, 862, -0.5), n(-986, 894, 0.3), n(-1008, 908, 0.7),
    ],
  },
  {
    // Wyrobiska → rozstaj na trakcie do Pustyni
    id: 'trail_wyrobiska_pustynia',
    kind: 'trail',
    halfWidth: 3.0,
    shoulder: 8,
    nodes: [
      n(-110, 330, 1.0), n(-146, 372, 0.95), n(-204, 424, 0.85), n(-286, 486, 0.8), n(-384, 548, 0.75), n(-490, 602, 0.7),
      n(-600, 646, 0.65), n(-694, 668, 0.6), n(-762, 670, 0.6),
    ],
  },
];

/** Publiczna lista korytarzy (do budowy torów, słupów, latarni itd.). */
export const TERRAIN_CORRIDORS: readonly CorridorDef[] = RAW_CORRIDORS;

/** Oś toru drezyny (estakada w Engine; SceneBuilder trzyma od niej z dala drzewa). */
export const HANDCAR_PATH: ReadonlyArray<readonly [number, number]> = [
  [235, 36],
  [310, 8],
  [405, -20],
  [486, -38],
];

interface FlatSpot {
  id: string;
  x: number;
  z: number;
  radius: number;
  shoulder: number;
  height: number;
}

const FLAT_SPOTS: readonly FlatSpot[] = [
  { id: 'village', x: -10, z: -324, radius: 26, shoulder: 14, height: 6.2 },
  { id: 'nowy_brzeg', x: 262, z: -248, radius: 52, shoulder: 30, height: 6.35 },
  { id: 'station_yard', x: 252, z: 12, radius: 14, shoulder: 10, height: 4.0 },
  { id: 'prison_court', x: -304, z: 170, radius: 18, shoulder: 12, height: 3.4 },
  { id: 'peron_zachodni', x: 232, z: 7, radius: 8, shoulder: 6, height: 3.6 },
  { id: 'monolith', x: 20, z: 130, radius: 5, shoulder: 9, height: -0.56 },
  { id: 'salt_hub', x: -115, z: 290, radius: 14, shoulder: 10, height: 1.0 },
  { id: 'port_spit', x: 258, z: 246, radius: 9, shoulder: 6, height: 4.2 },
  { id: 'arch_church', x: -250, z: -76, radius: 8, shoulder: 8, height: 6.25 },
  { id: 'sluice_1', x: -145, z: -225, radius: 5.5, shoulder: 6, height: 5.3 },
  { id: 'sluice_2', x: 185, z: 115, radius: 5.5, shoulder: 6, height: 2.7 },
  { id: 'sluice_3', x: -100, z: 260, radius: 5.5, shoulder: 6, height: 0.8 },
  { id: 'tunnel_yard', x: 495, z: -37, radius: 21, shoulder: 14, height: 4.5 },
  { id: 'sanatorium_yard', x: SANATORIUM_YARD.x, z: SANATORIUM_YARD.z - 6, radius: 42, shoulder: 26, height: 9.4 },
  { id: 'radar_yard', x: RADAR_YARD.x, z: RADAR_YARD.z, radius: 40, shoulder: 26, height: 10.6 },
  { id: 'cemetery_gate', x: CEMETERY_GATE.x, z: CEMETERY_GATE.z, radius: 7, shoulder: 9, height: 6.15 },
  { id: 'fishing_mound', x: FISHING_MOUND.x, z: FISHING_MOUND.z, radius: 9, shoulder: 12, height: 2.9 },
  { id: 'katedra_nawa', x: CATHEDRAL_POS.x, z: CATHEDRAL_POS.z, radius: 48, shoulder: 26, height: 3.2 },
  { id: 'katedra_dziedziniec', x: -40, z: 996, radius: 18, shoulder: 16, height: 3.2 },
  { id: 'widmo_rynek', x: MIRROR_SQUARE.x, z: MIRROR_SQUARE.z, radius: 50, shoulder: 34, height: 6.4 },
  { id: 'bunkier_plac', x: -952, z: -862, radius: 44, shoulder: 30, height: 8.6 },
  { id: 'most_zachod', x: 968, z: 160, radius: 9, shoulder: 10, height: 7.0 },
  { id: 'most_wschod', x: 1196, z: 160, radius: 9, shoulder: 10, height: 7.0 },
  { id: 'wieza_czasu', x: TIME_TOWER.x, z: TIME_TOWER.z, radius: 22, shoulder: 26, height: 0.8 },
];

// ─────────────────────────────────────────────────────────────────────────────
//  Rdzeń obliczeń
// ─────────────────────────────────────────────────────────────────────────────

interface CorridorRuntime extends CorridorDef {
  bbMinX: number;
  bbMinZ: number;
  bbMaxX: number;
  bbMaxZ: number;
  outer: number;
}

const CORRIDORS: readonly CorridorRuntime[] = RAW_CORRIDORS.map((c) => {
  let minX = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxZ = -Infinity;
  for (const nd of c.nodes) {
    if (nd.x < minX) minX = nd.x;
    if (nd.z < minZ) minZ = nd.z;
    if (nd.x > maxX) maxX = nd.x;
    if (nd.z > maxZ) maxZ = nd.z;
  }
  const outer = c.halfWidth + c.shoulder;
  return { ...c, outer, bbMinX: minX - outer, bbMinZ: minZ - outer, bbMaxX: maxX + outer, bbMaxZ: maxZ + outer };
});

/** Szerokość przejścia w wodzie, do której gracz może brodzić (metry). */
export const WADE_DEPTH = 0.65;

const REGION_COUNT = REGION_ORDER.length;

interface InternalSample {
  height: number;
  baseHeight: number;
  bestRegion: number;
  bestT: number;
  weights: number[];
  wild: number;
  trail: number;
  road: number;
  rail: number;
  causeway: number;
  dyke: number;
  path: number;
  flat: number;
}

function makeInternal(): InternalSample {
  return {
    height: 0,
    baseHeight: 0,
    bestRegion: 0,
    bestT: Infinity,
    weights: new Array<number>(REGION_COUNT).fill(0),
    wild: 0,
    trail: 0,
    road: 0,
    rail: 0,
    causeway: 0,
    dyke: 0,
    path: 0,
    flat: 0,
  };
}

const scratch: InternalSample = makeInternal();

function evalCorridor(c: CorridorRuntime, x: number, z: number): number {
  // zwraca wysokość korytarza lub NaN, gdy poza zasięgiem
  const nodes = c.nodes;
  let bestD2 = Infinity;
  let bestH = 0;
  for (let i = 0; i < nodes.length - 1; i++) {
    const a = nodes[i];
    const b = nodes[i + 1];
    const abx = b.x - a.x;
    const abz = b.z - a.z;
    const len2 = abx * abx + abz * abz;
    let t = len2 > 0 ? ((x - a.x) * abx + (z - a.z) * abz) / len2 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const px = a.x + abx * t;
    const pz = a.z + abz * t;
    const dx = x - px;
    const dz = z - pz;
    const d2 = dx * dx + dz * dz;
    if (d2 < bestD2) {
      bestD2 = d2;
      bestH = a.h + (b.h - a.h) * t;
    }
  }
  const outer2 = c.outer * c.outer;
  if (bestD2 >= outer2) return NaN;
  const d = Math.sqrt(bestD2);
  const blend = 1 - smoothstep(c.halfWidth, c.outer, d);
  if (blend <= 0) return NaN;
  corridorBlendTmp = blend;
  return bestH;
}

let corridorBlendTmp = 0;

/** Ostatnie metry doliny schodzą na proste odcinki siatki krain za linią 1400 m (jej oczko ma 20 m). */
const EDGE_BLEND = 40;
const edgeNodes = [new Map<number, number>(), new Map<number, number>(), new Map<number, number>(), new Map<number, number>()];
let edgeScratch: InternalSample | null = null;
let edgeBusy = false;

function edgeFix(side: number, t: number): number {
  const axis = side < 2 ? 1 : 0, at = side % 2 ? -WORLD_HALF_SIZE : WORLD_HALF_SIZE;
  const raw = (v: number): number => {
    edgeScratch ??= makeInternal();
    if (axis) sampleRaw(at, v, edgeScratch);
    else sampleRaw(v, at, edgeScratch);
    return edgeScratch.height;
  };
  const node = (v: number): number => {
    let h = edgeNodes[side].get(v);
    if (h !== undefined) return h;
    // profil autostrady sam pyta o wysokość doliny: w środku tego liczenia wystarcza jej własny wzór
    if (edgeBusy) return raw(v);
    edgeBusy = true;
    h = axis ? landRimHeight(at, v) : landRimHeight(v, at);
    edgeBusy = false;
    edgeNodes[side].set(v, h);
    return h;
  };
  const [a, b] = landGridSpan(axis, t);
  return node(a) + ((node(b) - node(a)) * (t - a)) / (b - a) - raw(t);
}

function sampleInternal(x: number, z: number, out: InternalSample): void {
  const gx = WORLD_HALF_SIZE - Math.abs(x), gz = WORLD_HALF_SIZE - Math.abs(z);
  let fix = 0;
  if ((gx < EDGE_BLEND || gz < EDGE_BLEND) && gx >= 0 && gz >= 0) {
    if (gx < EDGE_BLEND) fix += edgeFix(x > 0 ? 0 : 1, z) * (1 - smoothstep(0, EDGE_BLEND, gx));
    if (gz < EDGE_BLEND) fix += edgeFix(z > 0 ? 2 : 3, x) * (1 - smoothstep(0, EDGE_BLEND, gz));
  }
  // poprawka przed próbką: węzeł brzegu pyta o teren obok i zapisałby cudzą wysokość w tym samym buforze
  sampleRaw(x, z, out);
  out.height += fix;
}

/** Zbocza doliny schodzą na tej szerokości do skarpy autostrady; bez tego kończyły się pionową ścianą na 45 m. */
const HIGHWAY_SLOPE = 120;

/** Wzór doliny z dociągnięciem do pasa autostrady, jeszcze bez wyrównania brzegu na linii 1400 m. */
function sampleRaw(x: number, z: number, out: InternalSample): void {
  const off = Math.abs(x - HIGHWAY_X) - ZONE_HALF;
  // profil autostrady też pyta o dolinę, więc idzie przed wypełnieniem bufora
  const road = off < HIGHWAY_SLOPE && z < CAUSEWAY_END ? getHighwayZoneHeight(off > 0 ? HIGHWAY_X + Math.sign(x - HIGHWAY_X) * (ZONE_HALF - 0.01) : x, z) : null;
  sampleFields(x, z, out);
  // droga nadbrzeżna i brzeg przy zaporze zostają na swoim miejscu
  if (road !== null) out.height += (road - out.height) * (1 - smoothstep(0, HIGHWAY_SLOPE, off)) * smoothstep(0, 60, CAUSEWAY_END - z);
}

function sampleFields(x: number, z: number, out: InternalSample): void {
  out.bestRegion = 0;
  out.bestT = Infinity;
  out.wild = 0;
  out.trail = 0;
  out.road = 0;
  out.rail = 0;
  out.causeway = 0;
  out.dyke = 0;
  out.path = 0;
  out.flat = 0;

  // 1) Regiony: mieszanka pól wysokości z gładkimi wagami + dzicz
  let wsum = 0;
  let hsum = 0;
  let outerGuard = 1;
  for (let i = 0; i < REGION_COUNT; i++) {
    // nowe regiony nie sięgają do środka doliny: ich waga gaśnie przy promieniach pierwszych ośmiu
    if (i === INNER_REGION_COUNT) outerGuard = smoothstep(1.0, 1.2, out.bestT);
    const def = REGION_DEFS[REGION_ORDER[i]];
    const dx = x - def.center.x;
    const dz = z - def.center.z;
    const dist = Math.sqrt(dx * dx + dz * dz);
    let t = dist / def.radius;
    let far = 1;
    // Domain warping wyłącznie na zewnątrz płaskiego rdzenia regionu:
    // zamienia okrągłe wyspy w naturalne półwyspy, zatoczki i cyple jak nad Soliną.
    const rawT = t;
    if (i >= FAR_REGION_START) {
      if (t > 1.55) {
        out.weights[i] = 0;
        continue;
      }
      if (t > 0.55) {
        const warpK = smoothstep(0.55, 0.86, t);
        const wOff =
          (fbm(x * 0.0055 + i * 3.7, z * 0.0055 - i * 5.3, 3, 205) - 0.5) * 0.58 +
          (fbm(x * 0.016 - i * 2.1, z * 0.016 + i * 4.4, 2, 206) - 0.5) * 0.24;
        t = rawT * (1 + wOff * warpK);
      }
      const farJitter = (fbm(x * 0.008 + 5.1, z * 0.008 - 3.2, 2, 207) - 0.5) * 44;
      far = smoothstep(702 + farJitter, 742 + farJitter, Math.max(Math.abs(x), Math.abs(z)));
    } else if (t > 0.56 && t < 1.55) {
      const warpK = smoothstep(0.56, 0.9, t);
      const lobe = (fbm(x * 0.0085 + i * 5.1, z * 0.0085 - i * 3.9, 3, 231 + i) - 0.5) * 0.48;
      const cove = (fbm(x * 0.021 - i * 2.7, z * 0.021 + i * 6.3, 2, 261 + i) - 0.5) * 0.2;
      const fine = (fbm(x * 0.044 + i * 1.3, z * 0.044 - i * 2.1, 2, 291 + i) - 0.5) * 0.09;
      t = rawT * (1 + (lobe + cove + fine) * warpK);
    }
    if (rawT < out.bestT) {
      out.bestT = rawT;
      out.bestRegion = i;
    }
    let w = 0;
    if (t < 1.1) {
      w = 1 - smoothstep(0.74, 1.1, t);
      if (i >= INNER_REGION_COUNT) w *= outerGuard * far;
    }
    out.weights[i] = w;
    if (w > 0) {
      wsum += w;
      hsum += w * REGION_FIELDS[i](x, z, rawT);
    }
  }
  if (wsum < 1) {
    const ww = 1 - wsum;
    wsum += ww;
    hsum += ww * fieldWild(x, z);
    out.wild = ww;
  }
  let h = hsum / wsum;

  // 2) Korytarze (nakładane sekwencyjnie; wysokość liczona z interpolacji węzłów)
  for (let i = 0; i < CORRIDORS.length; i++) {
    const c = CORRIDORS[i];
    if (x < c.bbMinX || x > c.bbMaxX || z < c.bbMinZ || z > c.bbMaxZ) continue;
    corridorBlendTmp = 0;
    const ch = evalCorridor(c, x, z);
    if (Number.isNaN(ch)) continue;
    const b = corridorBlendTmp;
    h += (ch - h) * b;
    switch (c.kind) {
      case 'trail':
        if (b > out.trail) out.trail = b;
        break;
      case 'road':
        if (b > out.road) out.road = b;
        break;
      case 'rail':
        if (b > out.rail) out.rail = b;
        break;
      case 'causeway':
        if (b > out.causeway) out.causeway = b;
        break;
      case 'dyke':
        if (b > out.dyke) out.dyke = b;
        break;
    }
  }

  // 3) Platformy / place (wyrównania terenu)
  for (let i = 0; i < FLAT_SPOTS.length; i++) {
    const f = FLAT_SPOTS[i];
    const dx = x - f.x;
    const dz = z - f.z;
    const outer = f.radius + f.shoulder;
    if (Math.abs(dx) >= outer || Math.abs(dz) >= outer) continue;
    const d = Math.sqrt(dx * dx + dz * dz);
    if (d >= outer) continue;
    const b = 1 - smoothstep(f.radius, outer, d);
    if (b > 0) {
      h += (f.height - h) * b;
      if (b > out.flat) out.flat = b;
    }
  }

  out.path = Math.max(out.trail, out.road, out.rail, out.causeway, out.dyke);
  const mountainProtect = 1 - Math.max(out.path, out.flat);
  if (mountainProtect > 0.001) {
    h += (mountainRim(x, z) + mountainMassif(x, z)) * mountainProtect;
  }
  out.baseHeight = h;

  // 4) Drobny szum (tłumiony na szlakach i placach)
  const microAmp = 1 - 0.86 * Math.max(out.path, out.flat * 0.4);
  const micro = (fbm(x * 0.17 + 31.7, z * 0.17 - 17.3, 2, 7) - 0.5) * 0.14 * microAmp;
  out.height = h + micro;
}

// ─────────────────────────────────────────────────────────────────────────────
//  API publiczne
// ─────────────────────────────────────────────────────────────────────────────

export interface TerrainSample {
  /** Wysokość końcowa z drobnym szumem (tej samej używa fizyka i siatka terenu). */
  height: number;
  /** Wysokość bez drobnego szumu (do wyrównań i debugowania). */
  baseHeight: number;
  region: RegionId;
  /** Znormalizowane udziały regionów (suma razem z wildWeight = 1). */
  influences: Partial<Record<RegionId, number>>;
  wildWeight: number;
  trailBlend: number;
  roadBlend: number;
  railBlend: number;
  causewayBlend: number;
  dykeBlend: number;
  /** Maksymalna z powyższych (0..1) — przydatne do czyszczenia terenu z rośli i kamieni. */
  pathBlend: number;
  /** 1 na wyrównanym placu, 0 poza nim. */
  flatBlend: number;
}

/** Pełna próbka terenu (wysokość, region, wpływy, maski szlaków). */
export function sampleTerrain(x: number, z: number): TerrainSample {
  sampleInternal(x, z, scratch);
  return makePublicSample(x, z);
}

function makePublicSample(_x: number, _z: number): TerrainSample {
  const total = scratch.weights.reduce((a, b) => a + b, 0) + scratch.wild;
  const influences: Partial<Record<RegionId, number>> = {};
  for (let i = 0; i < REGION_COUNT; i++) {
    const w = scratch.weights[i];
    if (w > 0) influences[REGION_ORDER[i]] = w / total;
  }
  return {
    height: scratch.height,
    baseHeight: scratch.baseHeight,
    region: REGION_ORDER[scratch.bestRegion],
    influences,
    wildWeight: scratch.wild / total,
    trailBlend: scratch.trail,
    roadBlend: scratch.road,
    railBlend: scratch.rail,
    causewayBlend: scratch.causeway,
    dykeBlend: scratch.dyke,
    pathBlend: scratch.path,
    flatBlend: scratch.flat,
  };
}

/** Oczka siatki gruntu doliny na jej boku (SceneBuilder składa z nich kafle). */
export const VALLEY_CELLS = 840;
/** Od tej odległości od środka zaczyna się stroma grań: tam wzór ciągły odstaje od trójkątów siatki nawet o 2,5 m. */
const RIM_FROM = 1160;
const rimNodes = new Map<number, number>();

function rimNode(i: number, j: number): number {
  const key = j * (VALLEY_CELLS + 1) + i;
  let h = rimNodes.get(key);
  if (h === undefined) {
    const step = (2 * WORLD_HALF_SIZE) / VALLEY_CELLS;
    sampleInternal(-WORLD_HALF_SIZE + i * step, -WORLD_HALF_SIZE + j * step, (rimScratch ??= makeInternal()));
    h = rimScratch.height;
    if (!edgeBusy) rimNodes.set(key, h); // w trakcie liczenia brzegu wynik jest tymczasowy
  }
  return h;
}
let rimScratch: InternalSample | null = null;

/** Wysokość widocznych trójkątów siatki doliny. */
function rimMeshHeight(x: number, z: number): number {
  const fx = ((x + WORLD_HALF_SIZE) / (2 * WORLD_HALF_SIZE)) * VALLEY_CELLS, fz = ((z + WORLD_HALF_SIZE) / (2 * WORLD_HALF_SIZE)) * VALLEY_CELLS;
  const i = Math.min(VALLEY_CELLS - 1, Math.floor(fx)), j = Math.min(VALLEY_CELLS - 1, Math.floor(fz));
  const u = fx - i, v = fz - j;
  const right = rimNode(i + 1, j), down = rimNode(i, j + 1);
  if (u + v <= 1) {
    const h = rimNode(i, j);
    return h + (right - h) * u + (down - h) * v;
  }
  const h = rimNode(i + 1, j + 1);
  return h + (down - h) * (1 - u) + (right - h) * (1 - v);
}

/** Wysokość terenu w punkcie (deterministyczna, ciągła). */
export function getTerrainHeight(x: number, z: number): number {
  const mtn = getMountainZoneHeight(x, z);
  if (mtn !== null) return mtn;
  const massif = getMassifHeight(x, z);
  if (massif !== null) return massif;
  const hw = getHighwayZoneHeight(x, z);
  if (hw !== null) return hw;
  const cap = getCapitalWorldHeight(x, z);
  if (cap !== null) return cap;
  const h = valleyHeight(x, z, scratch);
  return Math.max(h, causewaySlope(x, z) ?? h);
}

/** Sam grunt doliny, bez stref nałożonych na nią z zewnątrz. Pytana w trakcie liczenia innej próbki dostaje własny bufor. */
export function valleyHeight(x: number, z: number, scratch = makeInternal()): number {
  sampleInternal(x, z, scratch);
  const rim = smoothstep(RIM_FROM, RIM_FROM + 40, Math.max(Math.abs(x), Math.abs(z)));
  return rim > 0 ? scratch.height * (1 - rim) + rimMeshHeight(x, z) * rim : scratch.height;
}

/** Region, w którym leży punkt (najmniejsza znormalizowana odległość od środka). */
export function getRegionAt(x: number, z: number): RegionId {
  if (isInsideMountainBounds(x, z)) return 'osada_szyb_7';
  if (z < -2380 && Math.abs(x - HIGHWAY_X) < 260) return 'osada_szyb_7';
  if (z < -610 && z >= -2380 && Math.abs(x - HIGHWAY_X) < 200) return 'autostrada_solna';
  if (Math.abs(x) > 1420 || Math.abs(z) > 1420) return 'solnogrod';
  let best: RegionId = REGION_ORDER[0];
  let bestT = Infinity;
  for (let i = 0; i < REGION_COUNT; i++) {
    const def = REGION_DEFS[REGION_ORDER[i]];
    const dx = x - def.center.x;
    const dz = z - def.center.z;
    const t = Math.sqrt(dx * dx + dz * dz) / def.radius;
    if (t < bestT) {
      bestT = t;
      best = REGION_ORDER[i];
    }
  }
  return best;
}
