/**
 * CapitalWorldBuilder.ts — otwarty świat 30 × 30 km ze Stolicą Województwa „Solnogród”.
 *
 * Świat jest strumieniowany: siatka chunków 500 × 500 m, w scenie żyje tylko okno 5 × 5 wokół
 * gracza. Każdy chunk powstaje deterministycznie z hasha (cx, cz): teren, nawierzchnie
 * (jedna scalona siatka), a wszystko powtarzalne idzie przez `InstancedMesh` z kolorem instancji.
 *
 * Kolizje budynków są „żywe” (`CollisionWorld.live`): trafiają tam tylko bryły w promieniu 90 m
 * od gracza, więc nic nie narasta przy zwiedzaniu. Na stałe dochodzą jedynie tafle jezior.
 *
 * Na południu leży ok. 200 km² przejezdnych pól (`CAPITAL_FARM_FIELDS`) bez przeszkód.
 *
 * Dolina, Autostrada A-47 i Góra Solna są wycięte — ich teren i wysokości pozostają nietknięte.
 */

import * as THREE from 'three';
import { TileLoader } from './arrival';
import { makeShrub } from './SceneBuilder';
import { makeTwigs } from './ProceduralTextures';
import { STREET_HALF, VILLAGES, villageFree, villageLots, villageRibbons, villageStreets, type VillageLot, type VillagePlan } from '../data/villages';
import { leafMaterial, treeKit, type TreeItem, type Wood } from './landTrees';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { patchLanes } from './paving';
import { twoFaced } from './twoFaced';
import { GROUND, type CollisionWorld, type LiveBox, type Shape } from './Collision';
import { applyAtmosphere } from './Shaders';
import { CAPITAL_LINK_ROADS } from '../data/linkRoads';
import { getHighwayZoneHeight } from './HighwayZoneBuilder';
import { mountainSeamHeight } from './MountainZoneBuilder';
import { getTerrainHeight } from './Terrain';
import { coastX, seaProfile, seaRoadDistance, seaRoadProfile, seaRoadZ, SEA_ROAD, seaTownGap, SEA_Y } from './SeaBuilder';
import { cityLook, createCrowd, CROWD_WALK, type Crowd } from './models/CrowdKit';
import { airportHeight, airportReserved, inAirport, AIRPORT_NAME } from '../data/airport';
import { buildAirport } from './AirportBuilder';
import { buildCityArchitecture, cityKeepPoints, cityNight, planBlock, makePoolMaterial } from './CityArchitecture';
import { WILD_LAKES } from '../data/wildlands';
import { setMassifBase } from './massifTerrain';
import { MASSIF_RECT } from '../data/massif';
import { lakeLevelOf, nearRoadDistance, polyDist, wildColor, wildDeck, wildHeight, wildReserved } from './wildTerrain';
import { CITY_RAIL, CITY_RING, CITY_RING_WIDTH, CITY_RIVER, CITY_SQUARES, CITY_STREETS, inCity, onRail, onRondo } from '../data/cityStreets';
import { CITY_AREAS, cityAreaAt, nearestStreet, pointInCityPoly, type CityStyle } from '../data/cityStreets';
import { plotAt } from '../data/landscape';
import { patchCityGround } from './CityGround';
import { onRoadway } from './CityPlan';
import { treadRect } from './footprints';
import { cityY, configureUplands, onCityGround, slopeAt, uplandAt } from './uplands';
import { configureLand, FARM_BRIDGES, FARM_TRACK_HALF, farmTrack, landDeck, landHeight, landPaint, patchFields, roadEdge, waterEdge } from './landTerrain';
import { inlandWater, lakeGeometry, quarryWater } from './InlandWater';
import { CAR_SHAPES, bodyPaint, carDistance, carModel } from './parkedCars';
import { buildFarmstead } from './farmstead';
import { buildHillShops } from './hillShops';
import { buildVillageSpots } from './villageSpots';
import { HILL_SHOPS, hillAt } from '../data/hillShops';
import { buildLandscape } from './LandscapeBuilder';
import { POIS, ECHOES, ARTIFACTS, SALVAGE_SPOTS } from '../data/world';
import { NPCS } from '../data/narrative';
import { WILD_CACHES } from '../data/wildlands';
import { WORLD_LIFE_POINTS } from '../data/worldLife';
import { CAPITAL_CONTEMPLATION_SPOTS, CAPITAL_INTERIORS, CAPITAL_NPCS } from '../data/capitalStory';

// ─────────────────────────────────────────────────────────────────────────────
//  Stałe i eksporty
// ─────────────────────────────────────────────────────────────────────────────

export const CAPITAL_WORLD_HALF = 15000;
export const CAPITAL_CENTER = { x: 6500, z: -2500 } as const;
export const CAPITAL_LANDMARKS = {
  ratusz: { x: 6500, z: -2560 },
  kawiarnia: { x: 6320, z: -2420 },
  redakcja: { x: 6720, z: -2380 },
  podsluchownia: { x: 5100, z: -4200 },
  warsztat: { x: 4200, z: -1800 },
} as const;

/** Prostokąt Solnogrodu (10 × 10 km). */
export const CAPITAL_CITY_BOUNDS = { minX: 1500, maxX: 11500, minZ: -7500, maxZ: 2500 } as const;
/** Oś obwodnicy (prostokąt). */
export const CAPITAL_RING = { minX: 1700, maxX: 11300, minZ: -7300, maxZ: 2300 } as const;
/** Pola rolne pod stolicą: 19,5 × 10,4 km ≈ 203 km². */
export const CAPITAL_FARM_FIELDS = { minX: -4500, maxX: 15000, minZ: 2600, maxZ: 13000 } as const;

export type CapitalServiceKind = 'cpn' | 'shop' | 'workshop' | 'garage_find' | 'salt_exchange' | 'press_office' | 'cargo_depot' | 'farm_hq';

export interface CapitalServiceSpot {
  id: string;
  kind: CapitalServiceKind;
  name: string;
  x: number;
  z: number;
  carId?: string;
}

const spot = (id: string, kind: CapitalServiceKind, name: string, x: number, z: number, carId?: string): CapitalServiceSpot =>
  carId ? { id, kind, name, x, z, carId } : { id, kind, name, x, z };

export const CAPITAL_SERVICE_SPOTS: CapitalServiceSpot[] = [
  // stacje paliw CPN — przy obwodnicy i w mieście
  spot('cpn_obw_pd_zach', 'cpn', 'CPN · Obwodnica Południowa I', 3540, 2250),
  spot('cpn_obw_pd_wsch', 'cpn', 'CPN · Obwodnica Południowa II', 7540, 2250),
  spot('cpn_obw_pn_zach', 'cpn', 'CPN · Obwodnica Północna I', 3540, -7250),
  spot('cpn_obw_pn_wsch', 'cpn', 'CPN · Obwodnica Północna II', 7540, -7250),
  spot('cpn_obw_wsch_1', 'cpn', 'CPN · Obwodnica Wschodnia I', 11210, -4540),
  spot('cpn_obw_wsch_2', 'cpn', 'CPN · Obwodnica Wschodnia II', 11210, -540),
  spot('cpn_obw_zach_1', 'cpn', 'CPN · Obwodnica Zachodnia I', 1790, -4540),
  spot('cpn_obw_zach_2', 'cpn', 'CPN · Obwodnica Zachodnia II', 1790, 210),
  spot('cpn_zachod', 'cpn', 'CPN · Aleja Solna', 3540, -2540),
  spot('cpn_handlowa', 'cpn', 'CPN · Strefa Handlowa', 4540, -1540),
  spot('cpn_wschod', 'cpn', 'CPN · Osiedle Tysiąclecia', 9540, -2540),
  spot('cpn_polnoc', 'cpn', 'CPN · Północna', 6540, -5540),
  spot('cpn_poludnie', 'cpn', 'CPN · Górników', 5540, 460),
  // sklepy
  spot('shop_spolem_rynek', 'shop', 'Sklep „Społem” · Śródmieście', 6860, -2620),
  spot('shop_pewex_centrum', 'shop', 'Pewex · Śródmieście', 6160, -2180),
  spot('shop_spolem_sloneczne', 'shop', 'Sklep „Społem” · Os. Słoneczne', 2880, -3120),
  spot('shop_spolem_tysiaclecia', 'shop', 'Sklep „Społem” · Os. Tysiąclecia', 8620, -3620),
  spot('shop_pewex_handlowa', 'shop', 'Pewex · Strefa Handlowa', 4620, -2120),
  spot('shop_spolem_gornikow', 'shop', 'Sklep „Społem” · Os. Górników', 4880, 380),
  spot('shop_spolem_polnoc', 'shop', 'Sklep „Społem” · Os. Północne', 6880, -5620),
  spot('shop_spolem_przedmiescia', 'shop', 'Sklep „Społem” · Przedmieścia', 9120, 880),
  // sklepy GS na wzgórzach (bryły stawia hillShops.ts)
  ...HILL_SHOPS.map((s) => spot(s.id, 'shop', s.name, s.x, s.z)),
  // zarobek
  spot('salt_exchange_salina', 'salt_exchange', 'Kantor Soli i Antyków „Salina”', 6370, -2310),
  spot('workshop_bogdan', 'workshop', 'Warsztat Renowacji Klasyków „Mistrz Bogdan”', 4200, -1800),
  spot('press_kurier', 'press_office', 'Redakcja „Kuriera Solnogrodzkiego”', 6720, -2380),
  spot('cargo_terminal', 'cargo_depot', 'Terminal Solanki i Przewozów VIP', 1880, -2380),
  spot('farm_zloty_klos', 'farm_hq', 'Gospodarstwo Rolne „Złoty Kłos”', 6120, 2820),
  // porzucone klasyki
  spot('find_syrena_sport', 'garage_find', 'Zarośnięta stodoła · Syrena Sport', 3200, -8900, 'syrena_sport'),
  spot('find_stratopolonez', 'garage_find', 'Opuszczony garaż · Stratopolonez', -4200, -6800, 'stratopolonez'),
  spot('find_warszawa_210', 'garage_find', 'Opuszczony garaż · Warszawa 210', 10800, -5400, 'warszawa_210'),
  spot('find_mercedes_w123', 'garage_find', 'Stary garaż · Mercedes W123', 9600, 1900, 'mercedes_w123'),
  spot('find_porsche_911', 'garage_find', 'Stodoła Pewexu · Porsche 911', 4800, 5200, 'porsche_911_pewex'),
];

/** 12 chatek w lesie (ganek od strony +z, punkt = próg). */
export const CAPITAL_FOREST_CABINS: ReadonlyArray<{ id: string; x: number; z: number }> = [
  [-3800, -4600], [-6900, -1200], [-5600, 2800], [-9200, -5200], [-2400, -9600], [1800, -12200],
  [7200, -10400], [12900, -6400], [-10400, 10200], [-7600, 12800], [-6400, 8400], [-9800, 4200],
].map(([x, z], i) => ({ id: `cabin_${String(i + 1).padStart(2, '0')}`, x, z }));

const LAKES = [
  { name: 'Jezioro Solne', x: -7000, z: 3000, r: 420 },
  { name: 'Jezioro Czarne', x: -7800, z: 11200, r: 350 },
  { name: 'Jezioro Północne', x: 5000, z: -11500, r: 500 },
  { name: 'Jezioro Żurawie', x: 13800, z: 1500, r: 300 },
  { name: 'Wielka Toń', x: -9200, z: -10200, r: 600 },
  { name: 'Jezioro Trzcinowe', x: -9500, z: 8000, r: 250 },
  { name: 'Glinianka', x: 13200, z: -3000, r: 260 },
  { name: 'Jezioro Leśne', x: -9300, z: 500, r: 350 },
] as const;

const CHUNK_SIZE = 500;
const RADIUS = 2;
const FLAT_Y = 11.2;
const HALF = CAPITAL_WORLD_HALF;

interface Rect { x0: number; x1: number; z0: number; z1: number }
const rect = (x0: number, x1: number, z0: number, z1: number): Rect => ({ x0, x1, z0, z1 });

/** Obszary, w których teren rysują istniejące strefy (moje siatki je omijają). */
const CUT_VALLEY = rect(-1400, 1400, -1400, 1400);
const CUT_HIGHWAY = rect(-240, 260, -2640, -545);
const CUT_MOUNTAIN = rect(-2260, -105, -3560, -1540);
const CUT_MASSIF = rect(MASSIF_RECT.x0, MASSIF_RECT.x1, MASSIF_RECT.z0, MASSIF_RECT.z1);
const CUTS = [CUT_VALLEY, CUT_HIGHWAY, CUT_MOUNTAIN, CUT_MASSIF];
const FARM = rect(CAPITAL_FARM_FIELDS.minX, CAPITAL_FARM_FIELDS.maxX, CAPITAL_FARM_FIELDS.minZ, CAPITAL_FARM_FIELDS.maxZ);
// krajobraz: punkty, które mają zostać suche i na swoim poziomie, oraz drogi tego modułu
configureLand({
  sample: (x, z) => wildHeight(x, z, naturalHeight),
  half: HALF,
  lake: (x, z) => hills(x, z),
  ring: CAPITAL_RING,
  cuts: CUTS,
  get keeps(): Array<readonly [number, number, number]> {
    const points = (list: ReadonlyArray<object>, r: number): Array<readonly [number, number, number]> =>
      list.flatMap((o) => {
        const p = o as { x?: number; z?: number; position?: { x: number; z: number } };
        const x = p.x ?? p.position?.x;
        const z = p.z ?? p.position?.z;
        return typeof x === 'number' && typeof z === 'number' ? [[x, z, r] as const] : [];
      });
    return [
      ...points(POIS, 9), ...points(ECHOES, 9), ...points(ARTIFACTS, 7), ...points(SALVAGE_SPOTS, 7), ...points(NPCS, 12), ...points(CAPITAL_NPCS, 12),
      ...points(CAPITAL_CONTEMPLATION_SPOTS, 9), ...points(CAPITAL_INTERIORS, 24), ...points(WILD_CACHES, 8), ...points(WORLD_LIFE_POINTS, 22),
      ...CAPITAL_SERVICE_SPOTS.map((s) => [s.x, s.z, s.kind === 'garage_find' ? 24 : s.kind === 'farm_hq' ? 60 : 36] as const),
      ...CAPITAL_FOREST_CABINS.map((c) => [c.x, c.z, 18] as const),
      ...VILLAGES.map((v) => [v.x, v.z, 140] as const),
      ...LAKES.map((l) => [l.x, l.z, l.r + 30] as const),
    ];
  },
  get roads(): Array<{ pts: ReadonlyArray<readonly [number, number]>; half: number }> {
    const R = CAPITAL_RING;
    return [
      ...CAPITAL_LINK_ROADS.map((pts) => ({ pts, half: 6.4 })),
      { pts: SEA_ROAD, half: 5.4 },
      { pts: CITY_RING, half: CITY_RING_WIDTH / 2 + 3 },
      ...CITY_STREETS.map((s) => ({ pts: s.pts, half: s.width / 2 + 2 })),
      { pts: CITY_RIVER.pts, half: CITY_RIVER.width / 2 + 3 },
      { pts: CITY_RAIL, half: 6 },
      // dojazd na lotnisko sięga do północnego łuku obwodnicy
      { pts: [[4500, -9325], [4500, R.minZ], [4500, Math.min(...CITY_RING.filter((p) => Math.abs(p[0] - 4500) < 250).map((p) => p[1]))]] as Array<[number, number]>, half: 7 },
      { pts: [[6120, R.maxZ], [6120, 2850]] as Array<[number, number]>, half: 5 },
      ...VILLAGES.flatMap((v) => villageStreets(v).map((s) => ({ pts: s.map(([x, z]) => [v.x + x, v.z + z] as [number, number]), half: STREET_HALF }))),
    ];
  },
});

/** złoto zboża, zaorana ziemia, rzepak, łąka, ściernisko */
const CROPS = [0xc7a648, 0x6b4c32, 0xd6c12c, 0x67863a, 0xb29a5e, 0xc7a648];

const PLAZA = rect(6380, 6620, -2640, -2380);
export type BlockStyle = 'center' | 'blocks' | 'industry' | 'commerce' | 'suburb' | 'park';

const boundsOf = (poly: ReadonlyArray<readonly [number, number]>): Rect => {
  const xs = poly.map((p) => p[0]);
  const zs = poly.map((p) => p[1]);
  return rect(Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs));
};
const DISTRICT_STYLE: Record<CityStyle, BlockStyle> = { oldtown: 'center', center: 'center', blocks: 'blocks', industry: 'industry', commerce: 'commerce', suburb: 'suburb', park: 'park', green: 'suburb', allotments: 'suburb' };
/** obrysy dzielnic jako prostokąty (dawny kształt danych); dokładne wielokąty: `CITY_AREAS` */
const DISTRICTS: Array<{ name: string; style: BlockStyle; area: Rect }> = CITY_AREAS.map((a) => ({ name: a.name, style: DISTRICT_STYLE[a.style], area: boundsOf(a.poly) }));

/** Dane dla map: te same obiekty, z których powstaje miasto. */
/** Wzgórza województwa bez jezior i zabudowy (poziom luster jezior). */
export const provinceHills = (x: number, z: number): number => hills(x, z);
export { DISTRICTS as CITY_DISTRICTS, PLAZA as CITY_PLAZA, VILLAGES as PROVINCE_VILLAGES, LAKES as PROVINCE_LAKES };
/** Dawny prosty kanał zastąpiła rzeka (`CITY_RIVER`); pusty, żeby stare mapy nic nie rysowały. */
export const CITY_CANAL = { z: -3375, half: 0, x0: 0, x1: 0 } as const;

// ─────────────────────────────────────────────────────────────────────────────
//  Matematyka
// ─────────────────────────────────────────────────────────────────────────────

const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const smooth = (v: number): number => {
  const t = clamp(v, 0, 1);
  return t * t * (3 - 2 * t);
};

function hash2(ix: number, iz: number, salt = 0): number {
  let h = Math.imul(ix | 0, 374761393) ^ Math.imul(iz | 0, 668265263) ^ Math.imul(salt + 1, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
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

function noise(x: number, z: number, salt: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = smooth(x - ix);
  const fz = smooth(z - iz);
  return lerp(
    lerp(hash2(ix, iz, salt), hash2(ix + 1, iz, salt), fx),
    lerp(hash2(ix, iz + 1, salt), hash2(ix + 1, iz + 1, salt), fx),
    fz,
  );
}

const rectDist = (x: number, z: number, r: Rect): number => Math.hypot(Math.max(r.x0 - x, 0, x - r.x1), Math.max(r.z0 - z, 0, z - r.z1));
const inRect = (x: number, z: number, r: Rect, pad = 0): boolean => x > r.x0 - pad && x < r.x1 + pad && z > r.z0 - pad && z < r.z1 + pad;

function segDist(x: number, z: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax;
  const dz = bz - az;
  const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
  return Math.hypot(x - ax - dx * t, z - az - dz * t);
}

function linkDistance(x: number, z: number): number {
  if (x < -100 || x > 1850 || z < -2650 || z > -1350) return Infinity;
  let best = Infinity;
  for (const road of CAPITAL_LINK_ROADS) {
    for (let i = 1; i < road.length; i++) best = Math.min(best, segDist(x, z, road[i - 1][0], road[i - 1][1], road[i][0], road[i][1]));
  }
  return best;
}

/** Odcinki obwodnicy w kratach 200 m. */
const ringCells = new Map<number, number[]>();
for (let i = 1; i < CITY_RING.length; i++) {
  const [ax, az] = CITY_RING[i - 1];
  const [bx, bz] = CITY_RING[i];
  for (let cx = Math.floor((Math.min(ax, bx) - 100) / 200); cx <= Math.floor((Math.max(ax, bx) + 100) / 200); cx++) {
    for (let cz = Math.floor((Math.min(az, bz) - 100) / 200); cz <= Math.floor((Math.max(az, bz) + 100) / 200); cz++) {
      const k = cx * 100003 + cz;
      const list = ringCells.get(k);
      if (list) list.push(i);
      else ringCells.set(k, [i]);
    }
  }
}

/** Odległość od osi obwodnicy (Infinity, gdy dalej niż ok. 100 m). */
function ringDistance(x: number, z: number): number {
  let best = Infinity;
  for (const i of ringCells.get(Math.floor(x / 200) * 100003 + Math.floor(z / 200)) ?? []) best = Math.min(best, segDist(x, z, CITY_RING[i - 1][0], CITY_RING[i - 1][1], CITY_RING[i][0], CITY_RING[i][1]));
  return best;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Wysokość terenu
// ─────────────────────────────────────────────────────────────────────────────

function rolling(x: number, z: number): number {
  const n = noise(x / 1100, z / 1100, 11) * 0.72 + noise(x / 340, z / 340, 12) * 0.28;
  return 12 + 36 * smooth((n - 0.22) / 0.56);
}

/** Teren bez wyżyn: pofalowany, w pasie pól niższy i łagodniejszy. */
function gentle(x: number, z: number): number {
  const d = rectDist(x, z, FARM);
  const farm = d < 1400 ? FLAT_Y + 2.6 * noise(x / 620, z / 620, 91) : 0;
  return d <= 0 ? farm : d < 1400 ? lerp(farm, rolling(x, z), smooth(d / 1400)) : rolling(x, z);
}

/** Pagórki na wyżynach, bez jezior, polan i miasta. */
const hills = (x: number, z: number): number => gentle(x, z) + uplandAt(x, z);

/** Staw w parku: środek i promień (obrys faluje do ok. 1,44 r, w osi x jest 1,45 raza szerszy). */
const parkPond = (b: Rect): { x: number; z: number; r: number } => ({
  x: (b.x0 + b.x1) / 2 - (b.x1 - b.x0) * 0.16,
  z: (b.z0 + b.z1) / 2 + (b.z1 - b.z0) * 0.08,
  r: Math.min(48, Math.min(b.x1 - b.x0, b.z1 - b.z0) * 0.13),
});

configureUplands({
  base: gentle,
  get pads() {
    return VILLAGES.map((v) => [v.x, v.z, 130] as const);
  },
  get cityPads() {
    return CITY_AREAS.filter((a) => a.style === 'park').flatMap((a) => {
      const b = boundsOf(a.poly);
      const p = parkPond(b);
      return [[p.x, p.z, p.r * 2.1] as const, [(b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2, 14] as const];
    });
  },
});

/** Płaskie miejsca w lesie: wioski, chatki, garaże poza miastem. */
let flatSites: Array<{ x: number; z: number; r: number; fade: number; y: number }> | null = null;
function sites(): NonNullable<typeof flatSites> {
  if (flatSites) return flatSites;
  flatSites = [
    ...VILLAGES.map((v) => ({ x: v.x, z: v.z, r: 130, fade: 140, y: hills(v.x, v.z) })),
    ...CAPITAL_FOREST_CABINS.map((c) => ({ x: c.x, z: c.z, r: 16, fade: 50, y: hills(c.x, c.z) })),
    ...CAPITAL_SERVICE_SPOTS.filter((s) => s.kind === 'garage_find' && !inRect(s.x, s.z, rect(1500, 11500, -7500, 2500))).map((s) => ({ x: s.x, z: s.z, r: 24, fade: 60, y: hills(s.x, s.z) })),
  ];
  return flatSites;
}

const lakeLevel = (l: (typeof LAKES)[number]): number => hills(l.x, l.z);
/** Wysokość tafli jeziora prowincji. */
export const lakeSurface = (l: { x: number; z: number }): number => hills(l.x, l.z) + 0.12;
/** Obrysy jezior według x środka (wypełniane przy pierwszym użyciu: moduły importują się w kółko). */
const LAKE_POLY = {
  map: null as Map<number, (typeof WILD_LAKES)[number]['poly']> | null,
  get(x: number): (typeof WILD_LAKES)[number]['poly'] | undefined {
    return (this.map ??= new Map(WILD_LAKES.map((l) => [l.x, l.poly]))).get(x);
  },
};

/** Teren poza wpływem łączników: wzgórza → jeziora → polany → miasto → szwy ze strefami. */
function baseHeight(x: number, z: number): number {
  let h = hills(x, z);
  for (const l of LAKES) {
    const d = Math.hypot(x - l.x, z - l.z);
    if (d >= l.r + 180) continue;
    const level = lakeLevel(l);
    h = lerp(level, h, smooth((d - l.r - 20) / 160));
    // misa: dno, łagodny skłon przez linię wody i niski wał brzegu
    if (d < l.r + 50) {
      const sd = polyDist(x, z, LAKE_POLY.get(l.x)!);
      if (sd < -14) h = level - 1.1 - Math.min(1.8, (-14 - sd) / 22);
      else if (sd < 16) h = lerp(level - 1.1, level + 0.8, (sd + 14) / 30);
      else if (sd < 50) h = lerp(level + 0.8, h, smooth((sd - 16) / 34));
    }
  }
  for (const s of sites()) {
    if (Math.abs(x - s.x) > s.r + s.fade || Math.abs(z - s.z) > s.r + s.fade) continue;
    h = lerp(s.y, h, smooth((Math.hypot(x - s.x, z - s.z) - s.r) / s.fade));
  }
  const C = CAPITAL_CITY_BOUNDS;
  const dCity = rectDist(x, z, rect(C.minX, C.maxX, C.minZ, C.maxZ));
  if (dCity < 600) h = lerp(cityY(x, z), h, smooth(dCity / 600));
  if (x < -9000) h = seaProfile(x, z, h);

  // szwy: na krawędzi strefy wysokość równa jest wysokości sąsiada
  let sum = 0;
  let weights = 0;
  let pull = 0;
  const edge = (cut: Rect, reach: number, sample: (px: number, pz: number) => number | null): void => {
    const d = rectDist(x, z, cut);
    if (d >= reach) return;
    const v = sample(clamp(x, cut.x0, cut.x1), clamp(z, cut.z0, cut.z1));
    if (v === null) return;
    const k = smooth(1 - d / reach);
    const w = k / (d * d + 0.01);
    sum += v * w;
    weights += w;
    pull = Math.max(pull, k);
  };
  edge(CUT_VALLEY, 300, getTerrainHeight);
  edge(CUT_HIGHWAY, 260, (px, pz) => getHighwayZoneHeight(clamp(px, -240, 260), Math.min(pz, -1410)));
  edge(CUT_MOUNTAIN, 320, mountainSeamHeight);
  // w granicach miasta domy i ulice stoją na `cityY`; bez tego zbocze doliny zasypywało zachodnie osiedle
  if (dCity < 100) pull *= smooth(dCity / 100);
  if (weights > 0) h = lerp(h, sum / weights, pull);
  return h;
}

/** Profil wysokości łączników, próbkowany co ~5 m: [x, z, y]. */
let linkSamples: Float32Array[] | null = null;
function linkProfiles(): Float32Array[] {
  if (linkSamples) return linkSamples;
  linkSamples = CAPITAL_LINK_ROADS.map((road) => {
    const out: number[] = [];
    let exitY: number | null = null;
    for (let i = 1; i < road.length; i++) {
      const [ax, az] = road[i - 1];
      const [bx, bz] = road[i];
      const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 5));
      for (let k = i === 1 ? 0 : 1; k <= n; k++) {
        const x = lerp(ax, bx, k / n);
        const z = lerp(az, bz, k / n);
        let y: number;
        if (x <= 260) y = getHighwayZoneHeight(x, z) ?? FLAT_Y;
        else {
          exitY ??= getHighwayZoneHeight(260, z) ?? FLAT_Y;
          const grade = lerp(exitY, cityY(x, z), smooth((x - 260) / 900));
          y = lerp(baseHeight(x, z), grade, smooth((x - 260) / 120));
        }
        out.push(x, z, y);
      }
    }
    return Float32Array.from(out);
  });
  return linkSamples;
}

let seaRoadY: ((x: number) => number) | null = null;

/** Teren przed przeróbkami północy i zachodu (WildlandsBuilder). */
function naturalHeight(x: number, z: number): number {
  let h = airportHeight(x, z, baseHeight(x, z), baseHeight);
  const road = seaRoadDistance(x, z);
  if (road < 106) {
    seaRoadY ??= seaRoadProfile(baseHeight);
    h = lerp(seaRoadY(x), h, smooth((road - 16) / 90));
  }
  if (x > 260 && x < 1850 && z > -2620 && z < -1400) {
    let best = 100 * 100;
    let y = 0;
    for (const p of linkProfiles()) {
      for (let i = 0; i < p.length; i += 3) {
        const d = (p[i] - x) ** 2 + (p[i + 1] - z) ** 2;
        if (d < best) {
          best = d;
          y = p[i + 2];
        }
      }
    }
    // w mieście (od x = 1500) rządzi `cityY`; wyrównany pas podnosił tam trawę ponad ulice
    if (best < 100 * 100) {
      if (x > 1380) y = lerp(y, cityY(x, z), smooth((x - 1380) / 110));
      h = lerp(h, y, (1 - smooth((Math.sqrt(best) - 30) / 70)) * smooth((x - 260) / 120));
    }
  }
  return h;
}

/** Wysokość mojego terenu (także na samych krawędziach wycięć). */
/** Place sklepów na wzgórzach: równe podwórko na wysokości drogi, brzegi schodzą do stoku. */
let hillPads: Array<{ s: (typeof HILL_SHOPS)[number]; c: number; n: number; y: number }> | null = null;
function onHillPad(x: number, z: number, h: number): number {
  for (const s of HILL_SHOPS) {
    if (Math.abs(x - s.x) > 80 || Math.abs(z - s.z) > 80) continue;
    hillPads ??= HILL_SHOPS.map((q) => {
      const at = hillAt(q, 0, q.road);
      return { s: q, c: Math.cos(q.ry), n: Math.sin(q.ry), y: landHeight(at.x, at.z, wildHeight(at.x, at.z, naturalHeight)) };
    });
    const p = hillPads.find((q) => q.s === s)!;
    const lx = (x - s.x) * p.c - (z - s.z) * p.n, lz = (x - s.x) * p.n + (z - s.z) * p.c;
    const side = Math.max(0, -40 - lx, lx - 38), back = Math.max(0, -30 - lz), front = Math.max(0, lz - 20);
    h = lerp(p.y, h, smooth(Math.hypot(side, back) / 32 + front / 20));
  }
  return h;
}

function rawHeight(x: number, z: number): number {
  // na linii autostrady obie siatki mają te same wysokości
  if ((x === CUT_HIGHWAY.x0 || x === CUT_HIGHWAY.x1) && z >= CUT_HIGHWAY.z0 && z <= -1400) {
    const hw = getHighwayZoneHeight(x, z);
    if (hw !== null) return hw;
  }
  return onHillPad(x, z, landHeight(x, z, wildHeight(x, z, naturalHeight)));
}
// masyw północno-wschodni dokleja swoją górę do tego terenu
setMassifBase(rawHeight);

/** Wysokość gruntu na samym brzegu wycięcia, od strony województwa. */
export const landRimHeight = (x: number, z: number): number => rawHeight(x, z);

/** Oczko siatki terenu i kafel pamięci jej węzłów. */
const GRID = 20;
const TILE_NODES = 32;
const nodeTiles = new Map<number, Float32Array>();

/** Wysokość węzła siatki; liczona raz, potem z pamięci. */
function nodeHeight(i: number, j: number): number {
  const ti = Math.floor(i / TILE_NODES), tj = Math.floor(j / TILE_NODES);
  const key = (ti + 512) * 1024 + tj + 512;
  let tile = nodeTiles.get(key);
  if (!tile) nodeTiles.set(key, (tile = new Float32Array(TILE_NODES * TILE_NODES).fill(NaN)));
  const k = (j - tj * TILE_NODES) * TILE_NODES + i - ti * TILE_NODES;
  const v = tile[k];
  return Number.isNaN(v) ? (tile[k] = rawHeight(i * GRID, j * GRID)) : v;
}

/** Linie cięcia siatki poza jej oczkami: komórki przy sąsiednich strefach są przez nie dzielone. */
let gridCuts: [number[], number[]] | null = null;
const offGrid = (list: number[]): number[] => list.filter((v) => v % GRID !== 0);

/** Końce oczka siatki, w którym leży współrzędna `t` (oś 0 = x, 1 = z). Dolina kładzie na nich swój brzeg. */
export function landGridSpan(axis: 0 | 1, t: number): [number, number] {
  gridCuts ??= [offGrid(CUTS.flatMap((c) => [c.x0, c.x1])), offGrid([...CUTS.flatMap((c) => [c.z0, c.z1]), FARM.z0])];
  let a = Math.floor(t / GRID) * GRID, b = a + GRID;
  for (const c of gridCuts[axis]) if (c > a && c < b) { if (t < c) b = c; else a = c; }
  return [a, b];
}

/**
 * Wysokość widocznego gruntu: dokładnie te trójkąty, z których `terrain()` składa siatkę.
 * Wzór ciągły rozchodził się z nimi na stokach nawet o kilka metrów i wszystko, co na nim stało, wisiało albo tonęło.
 */
function meshHeight(x: number, z: number): number {
  const i = Math.floor(x / GRID), j = Math.floor(z / GRID);
  const [ax, bx] = landGridSpan(0, x), [az, bz] = landGridSpan(1, z);
  const u = (x - ax) / (bx - ax), v = (z - az) / (bz - az);
  const whole = bx - ax === GRID && bz - az === GRID;
  const right = whole ? nodeHeight(i + 1, j) : rawHeight(bx, az);
  const down = whole ? nodeHeight(i, j + 1) : rawHeight(ax, bz);
  if (u + v <= 1) {
    const h = whole ? nodeHeight(i, j) : rawHeight(ax, az);
    return h + (right - h) * u + (down - h) * v;
  }
  const h = whole ? nodeHeight(i + 1, j + 1) : rawHeight(bx, bz);
  return h + (down - h) * (1 - u) + (right - h) * (1 - v);
}

export function getCapitalWorldHeight(x: number, z: number): number | null {
  if (Math.abs(x) > HALF || Math.abs(z) > HALF) return null;
  if (Math.abs(x) <= 1400 && Math.abs(z) <= 1400) return null;
  if (z >= CUT_HIGHWAY.z0 && z <= CUT_HIGHWAY.z1 && Math.abs(x - 10) < 250) return null;
  if (x >= CUT_MOUNTAIN.x0 && x <= CUT_MOUNTAIN.x1 && z >= CUT_MOUNTAIN.z0 && z <= CUT_MOUNTAIN.z1) return null;
  if (x >= MASSIF_RECT.x0 && x <= MASSIF_RECT.x1 && z >= MASSIF_RECT.z0 && z <= MASSIF_RECT.z1) return null;
  const h = meshHeight(x, z);
  return wildDeck(x, z, h) ?? landDeck(x, z, h) ?? h;
}

/** Wysokość powierzchni z uwzględnieniem stref sąsiednich — dla nawierzchni łączników. */
function surfaceHeight(x: number, z: number): number {
  return getCapitalWorldHeight(x, z) ?? getHighwayZoneHeight(x, z) ?? FLAT_Y;
}

const riverDistance = (x: number, z: number): number => {
  let best = Infinity;
  const pts = CITY_RIVER.pts;
  for (let i = 1; i < pts.length; i++) {
    if (Math.abs(x - pts[i][0]) > 200) continue;
    best = Math.min(best, segDist(x, z, pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]));
  }
  return best;
};

/** Miejsca latarń przy ulicach, pogrupowane po chunkach świata. */
let lampMap: Map<string, Array<[number, number]>> | null = null;
function streetLamps(): Map<string, Array<[number, number]>> {
  if (lampMap) return lampMap;
  lampMap = new Map();
  const lamps = lampMap;
  const add = (x: number, z: number): void => {
    const k = `${Math.floor(x / CHUNK_SIZE)}:${Math.floor(z / CHUNK_SIZE)}`;
    const list = lamps.get(k);
    if (list) list.push([x, z]);
    else lamps.set(k, [[x, z]]);
  };
  const step = { aleja: 34, ulica: 46, uliczka: 34, bulwar: 30 } as const;
  for (const s of CITY_STREETS) {
    let run = 10;
    let side = 1;
    for (let i = 1; i < s.pts.length; i++) {
      const [ax, az] = s.pts[i - 1];
      const [bx, bz] = s.pts[i];
      const len = Math.hypot(bx - ax, bz - az);
      // wąskie uliczki na przedmieściach świecą rzadziej
      const gap = step[s.kind] * (s.kind === 'uliczka' && cityAreaAt(ax, az)?.style !== 'oldtown' ? 2 : 1);
      for (; run < len; run += gap) {
        const off = (s.width / 2 + 1.1) * side;
        const x = ax + ((bx - ax) * run) / len - ((bz - az) / len) * off;
        const z = az + ((bz - az) * run) / len + ((bx - ax) / len) * off;
        side = -side;
        if (onRoadway(x, z, 0.5)) continue;
        add(x, z);
      }
      run -= len;
    }
  }
  // rondo świeci dookoła, poza wlotami ulic
  for (const q of CITY_SQUARES) {
    if (q.kind !== 'rondo') continue;
    for (let i = 0; i < 12; i++) {
      const x = q.x + Math.cos((i * Math.PI) / 6) * (q.r + 1.4), z = q.z + Math.sin((i * Math.PI) / 6) * (q.r + 1.4);
      if (!onRoadway(x, z, 0.9)) add(x, z);
    }
  }
  return lampMap;
}

/** Przecięcia ulic z rzeką: środek mostu, kierunek i wymiary balustrad. */
let bridges: Array<{ x: number; z: number; tx: number; tz: number; half: number; length: number }> | null = null;
function riverBridges(): NonNullable<typeof bridges> {
  if (bridges) return bridges;
  bridges = [];
  const river = CITY_RIVER.pts;
  for (const s of CITY_STREETS) {
    if (s.kind === 'bulwar') continue;
    for (let i = 1; i < s.pts.length; i++) {
      const ax = s.pts[i - 1][0], az = s.pts[i - 1][1];
      const bx = s.pts[i][0], bz = s.pts[i][1];
      const x0 = Math.min(ax, bx), x1 = Math.max(ax, bx), z0 = Math.min(az, bz), z1 = Math.max(az, bz);
      for (let j = 1; j < river.length; j++) {
        const cx = river[j - 1][0], cz = river[j - 1][1];
        const dx = river[j][0], dz = river[j][1];
        // prawie wszystkie pary leżą daleko od siebie: szybkie odrzucenie po obrysach
        if ((cx < x0 && dx < x0) || (cx > x1 && dx > x1) || (cz < z0 && dz < z0) || (cz > z1 && dz > z1)) continue;
        const den = (bx - ax) * (dz - cz) - (bz - az) * (dx - cx);
        if (Math.abs(den) < 1e-6) continue;
        const t = ((cx - ax) * (dz - cz) - (cz - az) * (dx - cx)) / den;
        const u = ((cx - ax) * (bz - az) - (cz - az) * (bx - ax)) / den;
        if (t < 0 || t >= 1 || u < 0 || u >= 1) continue;
        const len = Math.hypot(bx - ax, bz - az);
        const tx = (bx - ax) / len;
        const tz = (bz - az) / len;
        // im skośniej, tym dłuższy most
        const sin = Math.max(0.35, Math.abs(tx * ((dz - cz) / Math.hypot(dx - cx, dz - cz)) - tz * ((dx - cx) / Math.hypot(dx - cx, dz - cz))));
        bridges.push({ x: ax + (bx - ax) * t, z: az + (bz - az) * t, tx, tz, half: s.width / 2 + 1.8, length: CITY_RIVER.width / sin + 4 });
      }
    }
  }
  return bridges;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Nazwy obszarów
// ─────────────────────────────────────────────────────────────────────────────

export function getCapitalDistrictAt(x: number, z: number): string | null {
  if (Math.abs(x) > HALF || Math.abs(z) > HALF) return null;
  if (linkDistance(x, z) < 16) return 'Obwodnica Solnogrodu';
  if (getCapitalWorldHeight(x, z) === null) return null;
  if (ringDistance(x, z) < 24) return 'Obwodnica Solnogrodu';
  if (inAirport(x, z)) return AIRPORT_NAME;
  const C = CAPITAL_CITY_BOUNDS;
  if (x >= C.minX && x <= C.maxX && z >= C.minZ && z <= C.maxZ) {
    if (inRect(x, z, PLAZA)) return 'Solnogród · Plac Wyborczy';
    const d = cityAreaAt(x, z);
    return `Solnogród · ${d ? d.name : 'Zielony Pierścień'}`;
  }
  if (x < -9500) {
    const d = x - coastX(z);
    if (d < 620 && Math.abs(z - 2400) < 930) return 'Kurort „Słone Piaski”';
    if (d < -4) return 'Morze';
    if (d < 180) return 'Wybrzeże';
  }
  const lake = LAKES.find((l) => Math.hypot(x - l.x, z - l.z) < l.r + 60);
  if (lake) return lake.name;
  const village = VILLAGES.find((v) => Math.hypot(x - v.x, z - v.z) < 200);
  if (village) return `Wieś ${village.name}`;
  if (inRect(x, z, FARM)) return 'Pola Solnogrodzkie';
  if (z < C.minZ) return 'Bory Północne';
  if (z > C.maxZ) return 'Bory Południowe';
  if (x > C.maxX) return 'Wzgórza Wschodnie';
  if (x < -2260) return 'Puszcza Zachodnia';
  return 'Lasy Podmiejskie';
}

// ─────────────────────────────────────────────────────────────────────────────
//  Geometrie wspólne
// ─────────────────────────────────────────────────────────────────────────────

/** Nieindeksowana kopia z jednolitym kolorem wierzchołków. */
function paint(geo: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (g !== geo) geo.dispose();
  const k = new THREE.Color(hex);
  const n = g.getAttribute('position').count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) col.set([k.r, k.g, k.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  if (!g.getAttribute('uv')) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  return g;
}

function merged(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const g = mergeGeometries(parts, false)!;
  for (const p of parts) p.dispose();
  g.computeBoundingSphere();
  return g;
}

/** Prostopadłościan z dołem na wysokości `y`. */
const bx = (w: number, h: number, d: number, x: number, y: number, z: number, hex: number): THREE.BufferGeometry =>
  paint(new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z), hex);

/** UV wskazujące kawałek gładkiej ściany w teksturze okien (dachy, balkony). */
function flatUv(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const uv = g.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.004, 0.004);
  return g;
}

const solidPart = (w: number, h: number, d: number, x: number, y: number, z: number, hex: number): THREE.BufferGeometry => flatUv(bx(w, h, d, x, y, z, hex));

/** Ściany z oknami: jeden kafel tekstury = 4 okna × 4 piętra (12,8 × 12 m). */
function walls(w: number, h: number, d: number, x = 0, y = 0, z = 0): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) {
    const face = Math.floor(i / 4);
    if (face === 2 || face === 3) uv.setXY(i, 0.004, 0.004);
    else uv.setXY(i, (uv.getX(i) * (face < 2 ? d : w)) / 12.8, (uv.getY(i) * h) / 12);
  }
  g.translate(x, y + h / 2, z);
  return paint(g, 0xffffff);
}

/** Dach dwuspadowy 1×1×1, kalenica wzdłuż X, podstawa na y = 0. */
function gable(): THREE.BufferGeometry {
  const A = [-0.5, 0, -0.5], B = [0.5, 0, -0.5], C = [0.5, 0, 0.5], D = [-0.5, 0, 0.5], E = [-0.5, 1, 0], F = [0.5, 1, 0];
  const tris = [A, E, F, A, F, B, C, F, E, C, E, D, A, D, E, B, F, C];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(tris.flat(), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(tris.length * 2), 2));
  g.computeVertexNormals();
  return g;
}

const roofPart = (w: number, h: number, d: number, y: number, hex: number): THREE.BufferGeometry => flatUv(paint(gable().scale(w, h, d).translate(0, y, 0), hex));

interface Prefab { geo: THREE.BufferGeometry; w: number; d: number; h: number }

/** Okno wiejskie: rama, dwie szyby, szprosy i parapet; ściana patrzy na +z (ry obraca wokół środka domu). */
function cottageWindow(x: number, y: number, z: number, w: number, h: number, ry = 0, frame = 0xf4f0e4, shutters = 0): THREE.BufferGeometry[] {
  const parts = [
    solidPart(w + 0.24, h + 0.24, 0.08, x, y - 0.12, z, frame),
    solidPart(w, h, 0.1, x, y, z + 0.01, 0x26323a),
    solidPart(0.07, h, 0.13, x, y, z + 0.01, frame),
    solidPart(w, 0.06, 0.13, x, y + h * 0.62, z + 0.01, frame),
    solidPart(w + 0.4, 0.08, 0.26, x, y - 0.2, z + 0.06, 0xd8d0bd),
  ];
  if (shutters) for (const s of [-1, 1]) parts.push(solidPart(w * 0.46, h + 0.16, 0.07, x + s * (w * 0.75 + 0.14), y - 0.08, z + 0.02, shutters));
  return parts.map((g) => g.rotateY(ry));
}

/** Dach dwuspadowy z grubością, okapem, wiatrownicami i kalenicą; `rows` łamie połać na pasy dachówki. */
function tiledRoof(w: number, h: number, d: number, y: number, hex: number, rows = 7): THREE.BufferGeometry[] {
  const parts: THREE.BufferGeometry[] = [];
  const run = d / 2, slope = Math.atan2(h, run), len = Math.hypot(run, h);
  const c = new THREE.Color();
  for (const s of [-1, 1]) {
    for (let i = 0; i < rows; i++) {
      const t = (i + 0.5) / rows;
      c.setHex(hex).multiplyScalar(0.86 + ((i * 7) % 5) * 0.055);
      parts.push(flatUv(paint(new THREE.BoxGeometry(w, 0.1, len / rows + 0.1).rotateX(s * (slope + 0.035)).translate(0, y + h * t + 0.06, s * run * (1 - t)), c.getHex())));
    }
    for (const e of [-1, 1]) parts.push(flatUv(paint(new THREE.BoxGeometry(0.1, 0.24, len + 0.1).rotateX(s * slope).translate(e * (w / 2 + 0.02), y + h / 2, s * run / 2), 0xe9e2d0)));
  }
  parts.push(solidPart(w + 0.1, 0.16, 0.34, 0, y + h + 0.04, 0, new THREE.Color(hex).multiplyScalar(0.7).getHex()));
  return parts;
}

/** Trójkątny szczyt pod dachem. */
const gableEnd = (w: number, h: number, d: number, y: number, hex: number): THREE.BufferGeometry => flatUv(paint(gable().scale(w, h, d).translate(0, y, 0), hex));

function cottage(): THREE.BufferGeometry {
  const W = 10.4, D = 7, H = 2.7, y0 = 0.45;
  const parts = [solidPart(W + 0.3, y0, D + 0.3, 0, 0, 0, 0x77706a)];
  // bale na zrąb: ciemne drewno i jasna polepa w szparach
  const logs = 9;
  for (let i = 0; i < logs; i++) {
    const y = y0 + (i * H) / logs;
    parts.push(solidPart(W, H / logs - 0.05, D, 0, y, 0, i % 3 === 1 ? 0xc9a477 : i % 3 === 2 ? 0xb58f63 : 0xbf9a6d));
    parts.push(solidPart(W - 0.08, 0.06, D - 0.08, 0, y + H / logs - 0.055, 0, 0xf6f1e4));
    // ostatki bali na węgłach
    if (i % 2 === 0) for (const sx of [-1, 1]) for (const sz of [-1, 1]) parts.push(solidPart(0.5, H / logs - 0.07, 0.22, sx * (W / 2 + 0.12), y, sz * (D / 2 - 0.2), 0xa9845a));
    else for (const sx of [-1, 1]) for (const sz of [-1, 1]) parts.push(solidPart(0.22, H / logs - 0.07, 0.5, sx * (W / 2 - 0.2), y, sz * (D / 2 + 0.12), 0xa9845a));
  }
  const top = y0 + H;
  parts.push(gableEnd(W, 3.3, D, top, 0xa07a50), ...tiledRoof(W + 1.3, 3.5, D + 1.5, top - 0.15, 0x7c3f30));
  // deski szczytu
  for (const sx of [-1, 1]) for (let k = -2; k <= 2; k++) parts.push(solidPart(0.06, 3.1 - Math.abs(k) * 1.05, 0.09, sx * (W / 2 + 0.03), top, k * 1.05, 0x7a5a3a));
  for (const x of [-3.6, -1.5, 3.9]) parts.push(...cottageWindow(x, 1.35, D / 2 + 0.03, 0.95, 1.15, 0, 0xf4f0e4, 0x3f6e78));
  for (const x of [-3, 0, 3]) parts.push(...cottageWindow(x, 1.35, D / 2 + 0.03, 0.95, 1.15, Math.PI));
  for (const ry of [Math.PI / 2, -Math.PI / 2]) {
    parts.push(...cottageWindow(-1.5, 1.35, W / 2 + 0.03, 0.95, 1.15, ry), ...cottageWindow(1.5, 1.35, W / 2 + 0.03, 0.95, 1.15, ry), ...cottageWindow(0, 3.75, W / 2 + 0.05, 0.7, 0.8, ry));
  }
  // ganek: schodki, słupki, daszek, drzwi
  const gx = 1.35;
  parts.push(solidPart(2.4, y0, 1.7, gx, 0, D / 2 + 0.85, 0x8a8278), solidPart(1.4, y0 * 0.5, 0.5, gx, 0, D / 2 + 1.95, 0x8a8278));
  for (const s of [-1, 1]) {
    parts.push(solidPart(0.13, 2.2, 0.13, gx + s * 1.05, y0, D / 2 + 1.5, 0xf0ead8), solidPart(0.07, 0.8, 1.4, gx + s * 1.05, y0 + 0.1, D / 2 + 0.8, 0xf0ead8));
  }
  parts.push(...tiledRoof(1.9, 0.75, 2.9, 0, 0x7c3f30, 3).map((g) => g.rotateY(Math.PI / 2).translate(gx, y0 + 2.2, D / 2 + 0.85)));
  parts.push(solidPart(1.15, 2.15, 0.08, gx, y0, D / 2 + 0.02, 0xf0ead8), solidPart(0.95, 2.02, 0.12, gx, y0, D / 2 + 0.03, 0x35555c), solidPart(0.5, 0.55, 0.14, gx, y0 + 1.3, D / 2 + 0.03, 0x26323a));
  // komin z czapą, rynna, ława pod oknem
  parts.push(solidPart(0.75, 2.1, 0.75, -1.6, top + 2.1, 0.4, 0x8d4b3a), solidPart(0.95, 0.14, 0.95, -1.6, top + 4.2, 0.4, 0xb9b2a4));
  for (const s of [-1, 1]) parts.push(flatUv(paint(new THREE.CylinderGeometry(0.07, 0.07, W + 1.2, 6).rotateZ(Math.PI / 2).translate(0, top - 0.02, s * (D / 2 + 0.82)), 0x9a9d98)));
  parts.push(solidPart(1.8, 0.07, 0.36, -2.6, 0.5, D / 2 + 0.5, 0x8a6a44));
  for (const x of [-3.3, -1.9]) parts.push(solidPart(0.08, 0.5, 0.3, x, 0, D / 2 + 0.5, 0x6b5138));
  return merged(parts);
}

function cubeHouse(): THREE.BufferGeometry {
  const W = 9.4, D = 9, base = 0.9, H = 5.6;
  const parts = [solidPart(W + 0.16, base, D + 0.16, 0, 0, 0, 0x6d675f), solidPart(W, H, D, 0, base, 0, 0xffffff)];
  // lastryko i szkło: pionowe pasy tłuczonych talerzyków na narożach
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) parts.push(solidPart(0.7, H, 0.7, sx * (W / 2 - 0.3), base, sz * (D / 2 - 0.3), 0xc9c4b4));
  parts.push(solidPart(W + 0.7, 0.32, D + 0.7, 0, base + H, 0, 0xd9d4c6), solidPart(W + 0.3, 0.2, D + 0.3, 0, base + H + 0.32, 0, 0x4a4743));
  parts.push(solidPart(W + 0.06, 0.16, D + 0.06, 0, base + 2.75, 0, 0xc9c4b4));
  for (const floor of [0, 1]) {
    const y = base + 0.95 + floor * 2.8;
    parts.push(...cottageWindow(-2.4, y, D / 2 + 0.03, 1.9, 1.35));
    if (floor === 0) parts.push(...cottageWindow(3.3, y, D / 2 + 0.03, 0.9, 1.35));
    for (const x of [-2.8, 0, 2.8]) parts.push(...cottageWindow(x, y, D / 2 + 0.03, 1.3, 1.35, Math.PI));
    for (const ry of [Math.PI / 2, -Math.PI / 2]) for (const x of [-2.2, 2.2]) parts.push(...cottageWindow(x, y, W / 2 + 0.03, 1.4, 1.35, ry));
  }
  // balkon i drzwi balkonowe
  parts.push(solidPart(3.8, 0.18, 1.35, 2.2, base + 2.8, D / 2 + 0.65, 0xb9b4a8), solidPart(0.95, 2.1, 0.12, 2.2, base + 2.98, D / 2 + 0.03, 0x26323a));
  for (let k = 0; k <= 12; k++) parts.push(solidPart(0.035, 0.85, 0.035, 0.4 + k * 0.3, base + 2.98, D / 2 + 1.28, 0x3c5a48));
  parts.push(solidPart(3.8, 0.07, 0.09, 2.2, base + 3.83, D / 2 + 1.28, 0x3c5a48));
  // schody i drzwi wejściowe
  for (let k = 0; k < 4; k++) parts.push(solidPart(1.7, base - k * 0.22, 0.36, 1.2, 0, D / 2 + 0.75 + k * 0.34, 0x9a948a));
  parts.push(solidPart(1.1, 2.1, 0.12, 1.2, base, D / 2 + 0.03, 0x6e4a2c), solidPart(0.55, 1.2, 0.14, 1.2, base + 0.6, D / 2 + 0.03, 0xb39a6a));
  parts.push(solidPart(0.7, 1.5, 0.7, -1.8, base + H, -1.4, 0x8d4b3a), solidPart(0.9, 0.12, 0.9, -1.8, base + H + 1.5, -1.4, 0xb9b2a4));
  // antena telewizyjna
  parts.push(solidPart(0.05, 2.6, 0.05, 2.6, base + H, -2.4, 0x9a9d98));
  for (let k = 0; k < 4; k++) parts.push(solidPart(1.1 - k * 0.16, 0.03, 0.03, 2.6, base + H + 1.7 + k * 0.24, -2.4, 0x9a9d98));
  return merged(parts);
}

function barn(): THREE.BufferGeometry {
  const W = 13, D = 7.6, H = 3.9;
  const parts = [solidPart(W + 0.2, 0.5, D + 0.2, 0, 0, 0, 0x6f6a62), solidPart(W, H - 0.4, D, 0, 0.4, 0, 0x5f4a36)];
  // pionowe deski w różnych odcieniach, ze szparami
  for (const sz of [-1, 1]) {
    for (let k = 0; k < 32; k++) {
      const x = -W / 2 + 0.2 + k * 0.406;
      if (sz > 0 && Math.abs(x) < 1.9) continue;
      parts.push(solidPart(0.36, H - 0.45, 0.08, x, 0.45, sz * (D / 2 + 0.02), [0x7b6248, 0x6d563f, 0x84694c, 0x73604c][(k * 5) % 4]));
    }
  }
  for (const sx of [-1, 1]) for (let k = 0; k < 18; k++) parts.push(solidPart(0.08, H - 0.45, 0.36, sx * (W / 2 + 0.02), 0.45, -D / 2 + 0.24 + k * 0.42, [0x73604c, 0x7b6248, 0x6d563f][k % 3]));
  parts.push(gableEnd(W, 3.4, D, H, 0x66503a), ...tiledRoof(W + 1, 3.6, D + 1.2, H - 0.12, 0x6b6a62, 8));
  // wrota: jedno skrzydło uchylone, w środku ciemno
  parts.push(solidPart(3.6, 3.3, 0.1, 0, 0.3, D / 2 + 0.03, 0x15120f));
  parts.push(solidPart(1.75, 3.2, 0.1, -0.92, 0.35, D / 2 + 0.1, 0x7d5a3c), solidPart(2.2, 0.16, 0.06, -0.92, 1.6, D / 2 + 0.17, 0x5a4029).rotateY(0));
  parts.push(solidPart(0.1, 3.2, 1.7, 1.86, 0.35, D / 2 + 0.95, 0x86623f));
  return merged(parts);
}

/** Płot sztachetowy: przęsło 3 m, oś wzdłuż X. */
function picketFence(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 15; k++) {
    parts.push(solidPart(0.11, 0.98 + ((k * 7) % 3) * 0.03, 0.03, -1.4 + k * 0.2, 0.08, 0.05, 0xffffff));
    parts.push(paint(new THREE.ConeGeometry(0.078, 0.12, 4).rotateY(Math.PI / 4).scale(1, 1, 0.3).translate(-1.4 + k * 0.2, 1.13 + ((k * 7) % 3) * 0.03, 0.05), 0xffffff));
  }
  for (const y of [0.3, 0.8]) parts.push(solidPart(3, 0.08, 0.05, 0, y, 0, 0xd8d2c4));
  parts.push(solidPart(0.12, 1.15, 0.12, -1.5, 0, 0, 0xcfc8b8));
  return merged(parts);
}

/** Studnia z daszkiem, wałem i wiadrem. */
function wellGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [paint(new THREE.CylinderGeometry(1, 1.08, 0.95, 14, 1, true).translate(0, 0.47, 0), 0x9a9488), paint(new THREE.CylinderGeometry(0.98, 0.98, 0.06, 14).translate(0, 0.6, 0), 0x14181a), paint(new THREE.TorusGeometry(1, 0.1, 6, 16).rotateX(Math.PI / 2).translate(0, 0.96, 0), 0x857f74)];
  for (const s of [-1, 1]) parts.push(solidPart(0.14, 2.3, 0.14, s * 1.05, 0, 0, 0x6b4a30));
  parts.push(paint(new THREE.CylinderGeometry(0.11, 0.11, 2.1, 8).rotateZ(Math.PI / 2).translate(0, 1.75, 0), 0x7d5a3c), solidPart(0.05, 0.45, 0.05, 1.25, 1.5, 0, 0x34383a), solidPart(0.3, 0.05, 0.05, 1.4, 1.5, 0, 0x34383a));
  parts.push(solidPart(0.03, 0.55, 0.03, 0, 1.2, 0, 0x9a8f78), paint(new THREE.CylinderGeometry(0.17, 0.13, 0.3, 10).translate(0, 1.05, 0), 0x8f9698));
  parts.push(...tiledRoof(2.7, 0.75, 1.9, 2.25, 0x7c3f30, 3));
  return merged(parts);
}

function buildingPrefabs(): Record<string, Prefab> {
  const roof = 0x55504a;
  const tenement = (w: number, floors: number, d: number, roofHex: number): Prefab => {
    const h = floors * 3;
    const parts = [
      solidPart(w + 0.3, 3.4, d + 0.3, 0, 0, 0, 0x8f8578),
      walls(w, h, d, 0, 3.4),
      solidPart(w + 0.7, 0.4, d + 0.7, 0, h + 3.4, 0, 0xd8d0c0),
      roofPart(w + 0.6, 3.6, d + 0.6, h + 3.8, roofHex),
    ];
    for (let x = -w / 2 + 3; x <= w / 2 - 2; x += 4.4) parts.push(solidPart(2.6, 2.2, 0.2, x, 0.5, d / 2 + 0.18, 0x2b3238));
    parts.push(solidPart(w, 0.25, 1.1, 0, 2.95, d / 2 + 0.55, 0x7a3a2e));
    for (const x of [-w / 4, w / 4]) parts.push(solidPart(0.9, 2.2, 0.9, x, h + 5.4, 0, 0x6b4a3c));
    return { geo: merged(parts), w, d, h: h + 7.4 };
  };
  const out: Record<string, Prefab> = {
    tenA: tenement(22, 4, 13, 0x8a4a38),
    tenB: tenement(16, 5, 13, 0x4d5a5e),
    house: {
      geo: merged([walls(10, 3, 8), solidPart(10.3, 0.4, 8.3, 0, 0, 0, 0x6f6a62), roofPart(11, 3, 9, 3, 0x8a4a38), solidPart(1.3, 2.2, 0.2, 2.6, 0, 4.05, 0x3f4a3a), solidPart(0.7, 2, 0.7, -2.6, 4, 0, 0x7a4a38)]),
      w: 10, d: 8, h: 6.4,
    },
    // drewniana chata: podmurówka, białe pasy między balami, ganek na słupkach, wysoki dach z naczółkiem
    chata: { geo: cottage(), w: 11, d: 8, h: 7.6 },
    // „kostka” z lat 70.: dwie kondygnacje, płaski dach, balkon, garaż w przyziemiu
    kostka: { geo: cubeHouse(), w: 10, d: 10, h: 7.6 },
    stodola: { geo: barn(), w: 14, d: 8.5, h: 8 },
    pav: {
      geo: merged([solidPart(24, 4.4, 12, 0, 0, 0, 0xe4dfd2), solidPart(21, 2.4, 0.2, -0.5, 0.4, 6.05, 0x22303a), solidPart(25, 0.35, 14, 0, 3.2, 0.9, 0x9c3b2e), solidPart(24.4, 0.5, 12.4, 0, 4.4, 0, roof)]),
      w: 24, d: 12, h: 4.9,
    },
  };
  return out;
}

/** Krzew z kart liści, w wymiarach dawnej bryłki (ok. 1,8 m szerokości). */
const bushGeometry = (): THREE.BufferGeometry => makeShrub(303).scale(1.9, 1.25, 1.9);

// ─────────────────────────────────────────────────────────────────────────────
//  Materiały, tekstury, zestawy instancji
// ─────────────────────────────────────────────────────────────────────────────

function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, repeat = false): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function windowTextures(): { map: THREE.CanvasTexture; glow: THREE.CanvasTexture } {
  const rnd = makeRng(1976);
  const lit: boolean[] = Array.from({ length: 16 }, () => rnd() < 0.24);
  const each = (fn: (x: number, y: number, on: boolean) => void): void => {
    for (let i = 0; i < 16; i++) fn((i % 4) * 64, Math.floor(i / 4) * 64, lit[i]);
  };
  const map = canvasTexture(256, 256, (g) => {
    g.fillStyle = '#dcd7cc';
    g.fillRect(0, 0, 256, 256);
    each((x, y) => {
      g.fillStyle = 'rgba(90,80,70,0.18)';
      g.fillRect(x, y + 60, 64, 4);
      g.fillStyle = '#f0ece0';
      g.fillRect(x + 14, y + 13, 36, 38);
      g.fillStyle = '#35424e';
      g.fillRect(x + 17, y + 16, 30, 32);
      g.fillStyle = '#f0ece0';
      g.fillRect(x + 31, y + 16, 2, 32);
    });
  }, true);
  const glow = canvasTexture(256, 256, (g) => {
    g.fillStyle = '#000';
    g.fillRect(0, 0, 256, 256);
    each((x, y, on) => {
      if (!on) return;
      g.fillStyle = '#c98f4a';
      g.fillRect(x + 17, y + 16, 14, 32);
      g.fillRect(x + 33, y + 16, 14, 32);
    });
  }, true);
  return { map, glow };
}

interface Kind { geo: THREE.BufferGeometry; far?: THREE.BufferGeometry; mat: THREE.Material; cast: boolean }

/** Drobnica, której z dalszego pierścienia chunków i tak nie widać. */
const DETAIL_KINDS = new Set(['deco', 'crystal', 'bush', 'plot']);

function makeAssets() {
  const textures: THREE.Texture[] = [];
  const track = <T extends THREE.Texture>(t: T): T => {
    textures.push(t);
    return t;
  };
  const materials: THREE.Material[] = [];
  const std = (o: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial => {
    const m = applyAtmosphere(new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, ...o }));
    materials.push(m);
    return m;
  };
  const grain = track(canvasTexture(128, 128, (g) => {
    const rnd = makeRng(7);
    g.fillStyle = '#e4e4e4';
    g.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 1400; i++) {
      const v = Math.round(225 + (rnd() - 0.5) * 80);
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.fillRect(rnd() * 128, rnd() * 128, 1 + rnd() * 3, 1 + rnd() * 2);
    }
  }, true));
  const win = windowTextures();
  track(win.map);
  track(win.glow);
  const glowSprite = track(canvasTexture(64, 64, (g) => {
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.3, 'rgba(255,255,255,0.4)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
  }));

  const plain = std({ color: 0xffffff, map: grain });
  const tinted = std({ color: 0xffffff, vertexColors: true, flatShading: true });
  const facade = std({ color: 0xffffff, vertexColors: true, map: win.map, emissive: 0xffffff, emissiveMap: win.glow, emissiveIntensity: 0.75 });
  const carPaint = bodyPaint(std({ color: 0xffffff, vertexColors: true, roughness: 0.42, metalness: 0.2 }));
  const salt = std({ color: 0xf2efe6, emissive: 0x2c3438, roughness: 0.3, flatShading: true });
  const glow = applyAtmosphere(new THREE.MeshBasicMaterial({ color: 0xffffff }));
  // klosze latarń gasną w dzień, szyldy i tablice świecą zawsze
  const bulb = applyAtmosphere(new THREE.MeshBasicMaterial({ color: 0xffffff }));
  materials.push(glow, bulb);

  const ground = patchCityGround(patchFields(std({ vertexColors: true, map: grain, roughness: 1 })));
  const surface = patchLanes(std({ vertexColors: true, map: grain, roughness: 0.86, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  const marking = patchLanes(std({ vertexColors: true, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
  const water = std({ color: 0x2c4a52, roughness: 0.12, metalness: 0.35, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });

  const points = (color: number, size: number, opacity: number): THREE.PointsMaterial => {
    const m = new THREE.PointsMaterial({ map: glowSprite, color, size, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    materials.push(m);
    return m;
  };

  const prefabs = buildingPrefabs();
  const foliage = leafMaterial(track(makeTwigs()), 0.1, { value: new THREE.Vector2(0, 260) });
  materials.push(foliage);
  const unit = (g: THREE.BufferGeometry): THREE.BufferGeometry => {
    g.computeBoundingSphere();
    return g;
  };
  const kinds: Record<string, Kind> = {
    box: { geo: unit(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0)), mat: plain, cast: true },
    deco: { geo: unit(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0)), mat: plain, cast: false },
    glow: { geo: unit(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0)), mat: glow, cast: false },
    bulb: { geo: unit(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0)), mat: bulb, cast: false },
    cyl: { geo: unit(new THREE.CylinderGeometry(0.5, 0.5, 1, 10).translate(0, 0.5, 0)), mat: plain, cast: true },
    cone: { geo: unit(new THREE.ConeGeometry(0.5, 1, 8).translate(0, 0.5, 0)), mat: plain, cast: true },
    gable: { geo: unit(gable()), mat: plain, cast: true },
    crystal: { geo: unit(new THREE.OctahedronGeometry(0.5, 0).translate(0, 0.35, 0)), mat: salt, cast: false },
    rock: { geo: unit(new THREE.DodecahedronGeometry(1, 0)), mat: plain, cast: false },
    bush: { geo: unit(bushGeometry()), mat: foliage, cast: false },
    plot: { geo: unit(picketFence()), mat: tinted, cast: false },
    studnia: { geo: unit(wellGeometry()), mat: tinted, cast: true },
    car: { geo: carModel(CAR_SHAPES.duzy_fiat), far: carModel(CAR_SHAPES.duzy_fiat, true), mat: carPaint, cast: true },
  };
  for (const [name, p] of Object.entries(prefabs)) kinds[name] = { geo: p.geo, mat: facade, cast: true };
  for (const [name, c] of Object.entries(CAR_SHAPES)) kinds[name] = { geo: carModel(c), far: carModel(c, true), mat: carPaint, cast: true };

  const signCache = new Map<string, { geo: THREE.BufferGeometry; mat: THREE.Material }>();
  const sign = (lines: string[], w: number, h: number, bg: string, fg: string): { geo: THREE.BufferGeometry; mat: THREE.Material } => {
    const key = `${lines.join('|')}:${w}:${h}:${bg}:${fg}`;
    let s = signCache.get(key);
    if (s) return s;
    const cw = 512;
    const ch = clamp(Math.round((cw * h) / w), 48, 768);
    const tex = track(canvasTexture(cw, ch, (g) => {
      g.fillStyle = bg;
      g.fillRect(0, 0, cw, ch);
      g.strokeStyle = fg;
      g.lineWidth = 5;
      g.strokeRect(9, 9, cw - 18, ch - 18);
      g.fillStyle = fg;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      const size = Math.min((ch * 0.74) / lines.length, (cw * 1.6) / Math.max(...lines.map((l) => l.length)));
      g.font = `bold ${size}px "Arial Narrow", "DejaVu Sans Condensed", Arial, sans-serif`;
      lines.forEach((line, i) => g.fillText(line, cw / 2, ch / 2 + (i - (lines.length - 1) / 2) * size * 1.14, cw * 0.92));
    }));
    s = { geo: twoFaced(new THREE.PlaneGeometry(w, h)), mat: std({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.45 }) };
    signCache.set(key, s);
    return s;
  };

  const dispose = (): void => {
    for (const k of Object.values(kinds)) k.geo.dispose();
    for (const s of signCache.values()) s.geo.dispose();
    for (const m of materials) m.dispose();
    for (const t of textures) t.dispose();
    signCache.clear();
  };

  const lampPool = makePoolMaterial();
  materials.push(lampPool);
  textures.push(lampPool.map!);

  return {
    kinds, prefabs, sign, dispose, ground, surface, marking, water,
    bulb,
    lampPoints: points(0xffa640, 3.2, 0.8),
    lampPool,
    glintPoints: points(0xfff6d8, 1.4, 0.9),
    beaconPoints: points(0xff3020, 9, 0.9),
  };
}

type Assets = ReturnType<typeof makeAssets>;

// ─────────────────────────────────────────────────────────────────────────────
//  Budowa jednego chunku
// ─────────────────────────────────────────────────────────────────────────────

interface Walker { i: number; x0: number; z0: number; x1: number; z1: number; y: number; speed: number; phase: number }

interface Chunk {
  cx: number;
  cz: number;
  group: THREE.Group;
  boxes: LiveBox[];
  /** geometrie należące tylko do tego chunku */
  own: THREE.BufferGeometry[];
  instanced: THREE.InstancedMesh[];
  wood: Wood | null;
  /** drobnica i szyldy chowane poza sąsiedztwem 3 × 3 */
  details: THREE.Object3D[];
  walkers: Walker[];
  people: Crowd | null;
}

interface Inst { x: number; y: number; z: number; ry: number; sx: number; sy: number; sz: number; color: number; pitch?: number; roll?: number }
const countryTmp = new THREE.Color();
/** Kolor gruntu poza miastem; masyw przechodzi w niego na swojej granicy. */
export function countryColor(x: number, y: number, z: number, c: THREE.Color): void {
  const n = noise(x / 90, z / 90, 31), other = countryTmp;
  c.set(0x39482a).lerp(other.set(0x66703a), smooth((n - 0.3) / 0.45));
  // na wyżynach trawa jest suchsza i jaśniejsza, skała zaczyna się dopiero pod górami
  c.lerp(other.set(0x7b7a45), 0.55 * smooth((y - 50) / 70));
  c.lerp(other.set(0x7a7369), smooth((y - 170) / 60));
  for (const l of WILD_LAKES) {
    if (Math.abs(x - l.x) > l.r + 80 || Math.abs(z - l.z) > l.r + 80) continue;
    const d = polyDist(x, z, l.poly);
    if (d < 30) c.lerp(other.set(l.id === 'zalew' ? 0x8f8a5e : 0xb3a67e), 1 - smooth((d - 8) / 22));
  }
  // białe łaty soli w gruncie
  c.lerp(other.set(0xb3ad92), 0.38 * smooth((noise(x / 140, z / 140, 77) - 0.82) / 0.14));
  wildColor(x, z, c);
}

const tilt = { pitch: 0, roll: 0 };

/** Nawierzchnia rozpoznawana po kolorze, którym jest rysowana. */
const LANE_KIND: Readonly<Record<number, number>> = { 0x3a3937: 6, 0x6f695c: 4, 0x8a8478: 1, 0x8a775a: 7, 0x93805c: 7, 0x7f7a70: 3, 0xe4e0d0: 8 };

class Surface {
  pos: number[] = [];
  col: number[] = [];
  /** droga wzdłuż, odległość od osi, połowa szerokości, rodzaj (`SURF` w paving.ts) */
  lane: number[] = [];
  private readonly c = new THREE.Color();

  private put(p: number[], kind: number): void {
    this.pos.push(p[0], p[1], p[2]);
    this.col.push(this.c.r, this.c.g, this.c.b);
    // plac bez osi: rodzaj nawierzchni z koloru, bez kolein i krawężnika
    this.lane.push(p[0], p[2], 1e5, kind);
  }

  /** Czworokąt a-b-c-d (przeciwnie do zegara patrząc z góry). */
  quad(a: number[], b: number[], c: number[], d: number[], hex: number): void {
    this.c.set(hex);
    for (const p of [a, b, c, a, c, d]) this.put(p, LANE_KIND[hex] ?? 0);
  }

  tri(a: number[], b: number[], c: number[], hex: number): void {
    this.c.set(hex);
    for (const p of [a, b, c]) this.put(p, LANE_KIND[hex] ?? 0);
  }

  /** Wstęga wzdłuż odcinka; `off` przesuwa ją w bok, wysokość z `height` co `step` metrów. */
  ribbon(ax: number, az: number, bx_: number, bz: number, half: number, hex: number, lift: number, height: (x: number, z: number) => number, off = 0, step = 10): void {
    const len = Math.hypot(bx_ - ax, bz - az);
    if (len < 0.05) return;
    const nx = -(bz - az) / len;
    const nz = (bx_ - ax) / len;
    const n = Math.ceil(len / step);
    const at = (t: number, side: number): number[] => {
      const x = lerp(ax, bx_, t) + nx * (off + side * half);
      const z = lerp(az, bz, t) + nz * (off + side * half);
      return [x, height(x, z) + lift, z];
    };
    for (let i = 0; i < n; i++) {
      const t0 = i / n;
      const t1 = (i + 1) / n;
      this.quad(at(t0, -1), at(t0, 1), at(t1, 1), at(t1, -1), hex);
      // droga wzdłuż liczona z położenia, więc kolejne odcinki łączą się bez szwu
      const alongX = Math.abs(bx_ - ax) > Math.abs(bz - az);
      const run = (t: number): number => (alongX ? lerp(ax, bx_, t) : lerp(az, bz, t));
      const a = run(t0), b = run(t1), kind = LANE_KIND[hex] ?? 0;
      this.lane.length -= 24;
      for (const [u, s] of [[a, -1], [a, 1], [b, 1], [a, -1], [b, 1], [b, -1]]) this.lane.push(u, off + s * half, half, kind);
    }
  }

  /** Ciągła wstęga po łamanej: na zakrętach wspólne brzegi zamiast nakładających się końcówek. */
  strip(pts: ReadonlyArray<readonly [number, number]>, half: number, hex: number, lift: number, height: (x: number, z: number) => number): void {
    const kind = LANE_KIND[hex] ?? 0;
    let run = 0;
    const row = (i: number, n: number, t: number): { p: number[][]; u: number } => {
      const [ax, az] = pts[i], [bx, bz] = pts[Math.min(i + 1, pts.length - 1)];
      const x = lerp(ax, bx, t / n), z = lerp(az, bz, t / n);
      const dir = (k: number): [number, number] => {
        const j = Math.max(0, Math.min(pts.length - 2, k)), dx = pts[j + 1][0] - pts[j][0], dz = pts[j + 1][1] - pts[j][1], l = Math.hypot(dx, dz) || 1;
        return [dx / l, dz / l];
      };
      const own = dir(i), other = t === 0 ? dir(i - 1) : t === n ? dir(i + 1) : own;
      const dx = own[0] + other[0], dz = own[1] + other[1], l = Math.hypot(dx, dz) || 1, wide = half / Math.max(0.5, (own[0] * dx + own[1] * dz) / l);
      return { u: run + Math.hypot(x - ax, z - az), p: [-1, 1].map((e) => { const px = x - (dz / l) * wide * e, pz = z + (dx / l) * wide * e; return [px, height(px, pz) + lift, pz]; }) };
    };
    for (let i = 0; i < pts.length - 1; i++) {
      const len = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]), n = Math.max(1, Math.ceil(len / 8));
      for (let t = 0; t < n; t++) {
        const a = row(i, n, t), b = row(i, n, t + 1);
        this.quad(a.p[0], a.p[1], b.p[1], b.p[0], hex);
        this.lane.length -= 24;
        for (const [u, e] of [[a.u, -1], [a.u, 1], [b.u, 1], [a.u, -1], [b.u, 1], [b.u, -1]]) this.lane.push(u, e * half, half, kind);
      }
      run += len;
    }
  }

  build(mat: THREE.Material): THREE.Mesh | null {
    if (!this.pos.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    const uv = new Float32Array((this.pos.length / 3) * 2);
    for (let i = 0, j = 0; i < this.pos.length; i += 3, j += 2) {
      uv[j] = this.pos[i] / 6;
      uv[j + 1] = this.pos[i + 2] / 6;
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setAttribute('aLane', new THREE.Float32BufferAttribute(this.lane, 4));
    g.computeVertexNormals();
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mat);
    m.receiveShadow = true;
    m.matrixAutoUpdate = false;
    return m;
  }
}

const PASTELS = [0xd8c49a, 0xc9c6bb, 0xb9c4a8, 0xd2a98e, 0xc4b7a0, 0xa9bac2, 0xdcccae, 0xc7a27c];
class ChunkBuilder {
  readonly chunk: Chunk;
  private readonly buckets = new Map<string, Inst[]>();
  private readonly surf = new Surface();
  private readonly marks = new Surface();
  private readonly wet = new Surface();
  private readonly lamps: number[] = [];
  private readonly pools: number[] = [];
  private readonly poolUv: number[] = [];
  private readonly glints: number[] = [];
  private readonly trees: TreeItem[] = [];
  private readonly rnd: () => number;
  private readonly x0: number;
  private readonly z0: number;
  private readonly x1: number;
  private readonly z1: number;
  private readonly reserved: Array<{ x: number; z: number; r: number }> = [];

  constructor(private readonly a: Assets, cx: number, cz: number) {
    this.x0 = cx * CHUNK_SIZE;
    this.z0 = cz * CHUNK_SIZE;
    this.x1 = this.x0 + CHUNK_SIZE;
    this.z1 = this.z0 + CHUNK_SIZE;
    this.rnd = makeRng(Math.floor(hash2(cx, cz, 5) * 4294967296));
    const group = new THREE.Group();
    group.name = `capital-chunk-${cx}:${cz}`;
    this.chunk = { cx, cz, group, boxes: [], own: [], instanced: [], wood: null, details: [], walkers: [], people: null };

    const reserve = (x: number, z: number, r: number): void => {
      if (x + r > this.x0 - 60 && x - r < this.x1 + 60 && z + r > this.z0 - 60 && z - r < this.z1 + 60) this.reserved.push({ x, z, r });
    };
    for (const s of CAPITAL_SERVICE_SPOTS) reserve(s.x, s.z, s.kind === 'garage_find' ? 22 : s.kind === 'farm_hq' ? 44 : 34);
    for (const c of CAPITAL_FOREST_CABINS) reserve(c.x, c.z, 16);
    for (const v of VILLAGES) reserve(v.x, v.z, 130);
    reserve(6500, -2590, 70);
    reserve(6320, -2432, 24);
    reserve(6720, -2394, 26);
    reserve(5100, -4215, 55);
    reserve(6440, -2420, 14);
    reserve(5600, -4380, 80);
  }

  private here(x: number, z: number): boolean {
    return x >= this.x0 && x < this.x1 && z >= this.z0 && z < this.z1;
  }

  /** Czy w kole o promieniu `r` można coś postawić. */
  private free(x: number, z: number, r: number): boolean {
    if (Math.abs(x) > HALF - r || Math.abs(z) > HALF - r) return false;
    for (const c of CUTS) if (inRect(x, z, c, r + 2)) return false;
    for (const q of this.reserved) if ((x - q.x) ** 2 + (z - q.z) ** 2 < (q.r + r) ** 2) return false;
    if (ringDistance(x, z) < 20 + r) return false;
    if (airportReserved(x, z, r)) return false;
    // zjazd z obwodnicy do gospodarstwa
    if (Math.abs(x - 6120) < 8 + r && z > CAPITAL_RING.maxZ && z < 2850) return false;
    if (linkDistance(x, z) < 12 + r) return false;
    if (seaRoadDistance(x, z) < 8 + r) return false;
    if (x < -9500) {
      const d = x - coastX(z);
      if (d < 68 + r) return false;
      if (seaTownGap(x, z) < 6 + r) return false;
    }
    const street = nearestStreet(x, z, 14 + r);
    if ((street && street.dist < street.street.width / 2 + 1 + r) || onRondo(x, z, 1 + r)) return false;
    if (riverDistance(x, z) < CITY_RIVER.width / 2 + 3 + r) return false;
    for (const l of LAKES) if (Math.hypot(x - l.x, z - l.z) < l.r + 8 + r) return false;
    if (onRail(x, z, 3.2 + r)) return false;
    if (wildReserved(x, z, r)) return false;
    return true;
  }

  private put(kind: string, x: number, y: number, z: number, sx: number, sy: number, sz: number, color: number, ry = 0): void {
    let list = this.buckets.get(kind);
    if (!list) this.buckets.set(kind, (list = []));
    list.push({ x, y, z, ry, sx, sy, sz, color });
  }

  private box(x: number, y: number, z: number, w: number, h: number, d: number, color: number, ry = 0): void {
    this.put(h < 0.6 || Math.max(w, d) < 0.5 ? 'deco' : 'box', x, y, z, w, h, d, color, ry);
  }

  private glow(x: number, y: number, z: number, w: number, h: number, d: number, color: number, ry = 0): void {
    this.put('glow', x, y, z, w, h, d, color, ry);
  }

  private cyl(x: number, y: number, z: number, r: number, h: number, color: number): void {
    this.put('cyl', x, y, z, r * 2, h, r * 2, color);
  }

  /** Kolizja prostokąta o osiach świata. */
  private solid(x: number, z: number, w: number, d: number): void {
    this.chunk.boxes.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });
    if (inCity(x, z)) treadRect(x, z, w / 2, d / 2, 0);
  }

  private sign(lines: string[], x: number, y: number, z: number, w: number, h: number, ry = 0, bg = '#17202a', fg = '#f1efe4'): void {
    const s = this.a.sign(lines, w, h, bg, fg);
    const m = new THREE.Mesh(s.geo, s.mat);
    m.position.set(x, y, z);
    m.rotation.y = ry;
    m.updateMatrix();
    m.matrixAutoUpdate = false;
    this.chunk.group.add(m);
    this.chunk.details.push(m);
  }

  private tree(kind: 'pine' | 'birch' | 'oak', x: number, y: number, z: number, s: number): void {
    this.trees.push({ x, y, z, s: s * 0.95, kind: kind === 'pine' ? 'sosna' : kind === 'birch' ? 'brzoza' : this.rnd() < 0.6 ? 'lipa' : 'dab' });
    this.solid(x, z, 0.55 * s, 0.55 * s);
  }

  /**
   * Plama światła pod latarnią: siatka 2 × 2 dopasowana do spadku ulicy, z miękkim brzegiem z tekstury.
   * Zastępuje prawdziwe światła, których liczba musi być stała.
   */
  private pool(x: number, z: number, r: number, y?: number, ground: (x: number, z: number) => number = cityY): void {
    const at = (i: number, j: number): void => {
      const px = x + (i - 1) * r, pz = z + (j - 1) * r;
      this.pools.push(px, (y ?? ground(px, pz)) + 0.14, pz);
      this.poolUv.push(i / 2, j / 2);
    };
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
      at(i, j); at(i, j + 1); at(i + 1, j);
      at(i + 1, j); at(i, j + 1); at(i + 1, j + 1);
    }
  }

  private lamp(x: number, z: number, y?: number, park = false, glow = park ? 5.5 : 10, gx = x, gz = z): void {
    this.pool(gx, gz, glow, y);
    y ??= cityY(x, z);
    const h = park ? 3.6 : 7.5;
    this.box(x, y, z, 0.18, h, 0.18, 0x3c4042);
    this.put('bulb', x, y + h, z, park ? 0.36 : 0.7, 0.22, park ? 0.36 : 0.45, park ? 0xfff0c8 : 0xffb04a);
    this.lamps.push(x, y + h - 0.1, z);
    this.solid(x, z, 0.3, 0.3);
  }

  private bench(x: number, z: number, ry: number, y = cityY(x, z)): void {
    this.box(x, y + 0.42, z, 1.8, 0.09, 0.5, 0x7a5532, ry);
    this.box(x - Math.sin(ry) * 0.22, y + 0.55, z - Math.cos(ry) * 0.22, 1.8, 0.45, 0.07, 0x7a5532, ry);
    this.box(x, y, z, 1.5, 0.42, 0.12, 0x34383a, ry);
    this.solid(x, z, Math.abs(Math.cos(ry)) > 0.5 ? 1.8 : 0.55, Math.abs(Math.cos(ry)) > 0.5 ? 0.55 : 1.8);
  }

  private parkedCar(x: number, z: number, ry: number, color: number, kind = 'car', y = cityY(x, z)): void {
    this.put(kind, x, y + 0.02, z, 1, 1, 1, color, ry);
    slopeAt(cityY, x, z, ry, 1.4, 0.7, tilt);
    const list = this.buckets.get(kind)!;
    Object.assign(list[list.length - 1], tilt);
    this.solidAlong(x, z, Math.sin(ry), Math.cos(ry), 2.3, 0.95);
  }

  /** Wykwit solny: kępka kryształów. */
  private saltCluster(x: number, y: number, z: number, s: number): void {
    for (let i = 0; i < 4; i++) {
      const k = s * (i === 0 ? 1 : 0.35 + this.rnd() * 0.4);
      const ox = i === 0 ? 0 : (this.rnd() - 0.5) * s * 1.6;
      const oz = i === 0 ? 0 : (this.rnd() - 0.5) * s * 1.6;
      this.put('crystal', x + ox, y - k * 0.1, z + oz, k * 0.7, k * 1.5, k * 0.7, 0xffffff, this.rnd() * 3);
    }
  }

  private walker(x0: number, z0: number, x1: number, z1: number): void {
    this.chunk.walkers.push({ i: this.chunk.walkers.length, x0, z0, x1, z1, y: meshHeight(x0, z0), speed: 0.8 + this.rnd() * 0.7, phase: this.rnd() });
    this.rnd(); // zachowuje kolejność losowania reszty chunku (dawniej kolor płaszcza)
  }

  // ── teren ──

  private *terrain(): Generator<void, void, void> {
    const axis = (from: number, to: number, cuts: number[]): number[] => {
      const set = new Set<number>();
      for (let v = from; v <= to; v += 20) set.add(v);
      for (const c of cuts) if (c > from && c < to) set.add(c);
      return [...set].sort((p, q) => p - q);
    };
    const xs = axis(Math.max(this.x0, -HALF), Math.min(this.x1, HALF), CUTS.flatMap((c) => [c.x0, c.x1]));
    const zs = axis(Math.max(this.z0, -HALF), Math.min(this.z1, HALF), [...CUTS.flatMap((c) => [c.z0, c.z1]), FARM.z0]);
    const nx = xs.length;
    const cut = (i: number, j: number): boolean => {
      const x = (xs[i] + xs[i + 1]) / 2;
      const z = (zs[j] + zs[j + 1]) / 2;
      return CUTS.some((c) => inRect(x, z, c));
    };
    const pos = new Float32Array(nx * zs.length * 3);
    const col = new Float32Array(nx * zs.length * 3);
    const uv = new Float32Array(nx * zs.length * 2);
    const done = new Uint8Array(nx * zs.length);
    const c = new THREE.Color();
    const other = new THREE.Color();
    const C = CAPITAL_CITY_BOUNDS;
    const vertex = (i: number, j: number): number => {
      const v = j * nx + i;
      if (done[v]) return v;
      done[v] = 1;
      const x = xs[i];
      const z = zs[j];
      const y = (x % GRID || z % GRID ? rawHeight(x, z) : nodeHeight(x / GRID, z / GRID)) - 0.04;
      pos.set([x, y, z], v * 3);
      uv.set([x / 9, z / 9], v * 2);
      const n = noise(x / 90, z / 90, 31);
      if (x >= C.minX && x <= C.maxX && z >= C.minZ && z <= C.maxZ && ringDistance(x, z) > 30) {
        const style = cityAreaAt(x, z)?.style ?? 'green';
        if (inRect(x, z, PLAZA, 1)) c.set(0x8a8478);
        else if (style === 'park') c.set(0x45602f).lerp(other.set(0x5d7638), n);
        else if (style === 'center' || style === 'commerce' || style === 'oldtown') c.set(0x6d6a62).lerp(other.set(0x7c776c), n);
        else if (style === 'green') c.set(0x4c6330).lerp(other.set(0x687c3c), n);
        else if (style === 'industry') c.set(0x5c544a).lerp(other.set(0x6e675c), n);
        else c.set(0x55623a).lerp(other.set(0x736d55), n);
      } else {
        countryColor(x, y, z, c);
        if (inAirport(x, z, 30)) c.set(0x55663a).lerp(other.set(0x737a45), noise(x / 45, z / 160, 33));
      }
      // morze: piaszczyste dno i plaża, na wydmach piach przerasta trawą
      if (x < -9500) {
        const d = x - coastX(z);
        const flat = Math.abs(z - 2400) < 910 && d < 120;
        if (d < 190) {
          const sand = d < -30 ? 0x8d8262 : d < 2.5 ? 0xa48a5e : 0xd9bd85;
          other.set(sand).offsetHSL(0, 0, (noise(x / 23, z / 23, 61) - 0.5) * 0.07);
          c.lerp(other, flat || d < 80 ? 1 : 1 - smooth((d - 80 - 60 * noise(x / 40, z / 40, 62)) / 50));
        }
        // koszony trawnik ośrodka za promenadą
        if (d >= 120 && seaTownGap(x, z) < 5) c.set(0x6d7a42).lerp(other.set(0x8a8a50), noise(x / 26, z / 26, 63));
      }
      col.set([c.r, c.g, c.b], v * 3);
      return v;
    };
    const index: number[] = [];
    const skirt: number[] = [];
    /** pole: cztery własne wierzchołki komórki, żeby granice upraw były ostre */
    const fieldCells: Array<[number, number, number]> = [];
    for (let j = 0; j < zs.length - 1; j++) {
      if (j % 4 === 3) yield;
      for (let i = 0; i < nx - 1; i++) {
        if (cut(i, j)) continue;
        const mx = (xs[i] + xs[i + 1]) / 2;
        const mz = (zs[j] + zs[j + 1]) / 2;
        if (inRect(mx, mz, FARM) && plotAt(mx, mz).inside) {
          const crop = Math.floor(hash2(Math.floor(mx / 500), Math.floor(mz / 250), 63) * CROPS.length);
          fieldCells.push([i, j, crop]);
          continue;
        }
        const a = vertex(i, j);
        const b = vertex(i + 1, j);
        const d = vertex(i, j + 1);
        const e = vertex(i + 1, j + 1);
        index.push(a, d, b, d, e, b);
        // fartuch w dół przy krawędzi wycięcia zasłania szczeliny między siatkami
        if (i > 0 && cut(i - 1, j)) skirt.push(a, d);
        if (i < nx - 2 && cut(i + 1, j)) skirt.push(e, b);
        if (j > 0 && cut(i, j - 1)) skirt.push(b, a);
        if (j < zs.length - 2 && cut(i, j + 1)) skirt.push(d, e);
      }
    }
    if (!index.length && !fieldCells.length) return;
    for (const [i, j] of fieldCells) {
      vertex(i, j);
      vertex(i + 1, j);
      vertex(i, j + 1);
      vertex(i + 1, j + 1);
    }
    yield;
    let base = nx * zs.length;
    const total = base + fieldCells.length * 4 + skirt.length;
    const P = new Float32Array(total * 3), K = new Float32Array(total * 3), U = new Float32Array(total * 2);
    P.set(pos);
    K.set(col);
    U.set(uv);
    /** kopia wierzchołka `v` na końcu tablic: obniżona o `drop`, z kolorem (r, g, b) */
    let at = base;
    const copy = (v: number, drop: number, r: number, g: number, b: number): void => {
      P[at * 3] = pos[v * 3];
      P[at * 3 + 1] = pos[v * 3 + 1] - drop;
      P[at * 3 + 2] = pos[v * 3 + 2];
      K[at * 3] = r;
      K[at * 3 + 1] = g;
      K[at * 3 + 2] = b;
      U[at * 2] = uv[v * 2];
      U[at * 2 + 1] = uv[v * 2 + 1];
      at++;
    };
    for (const [i, j, crop] of fieldCells) {
      base = at;
      // bruzdy i ścieżki technologiczne: co drugi pas odrobinę ciemniejszy
      const stripe = (crop === 1 ? 0.84 : 0.94) + ((i % 2) * (crop === 1 ? 0.16 : 0.06));
      c.set(CROPS[crop]).multiplyScalar(stripe * (0.96 + 0.08 * noise(xs[i] / 130, zs[j] / 130, 64)));
      for (const v of [j * nx + i, j * nx + i + 1, (j + 1) * nx + i, (j + 1) * nx + i + 1]) {
        copy(v, 0, c.r, c.g, c.b);
      }
      index.push(base, base + 2, base + 1, base + 2, base + 3, base + 1);
    }
    for (let s = 0; s < skirt.length; s += 2) {
      const a = skirt[s];
      const b = skirt[s + 1];
      base = at;
      for (const v of [a, b]) copy(v, 4, col[v * 3], col[v * 3 + 1], col[v * 3 + 2]);
      index.push(a, b, base, b, base + 1, base);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(P, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(K, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(U, 2));
    geo.setIndex(index);
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    yield;
    landPaint(geo);
    const mesh = new THREE.Mesh(geo, this.a.ground);
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    this.chunk.own.push(geo);
    this.chunk.group.add(mesh);
  }

  // ── drogi miejskie, obwodnica i rzeka ──

  /** Latarnie przy ulicach, tablice przy obwodnicy. Jezdnie rysuje CityStreetsMesh. */
  private streetside(): void {
    for (const [x, z] of streetLamps().get(`${Math.floor(this.x0 / CHUNK_SIZE)}:${Math.floor(this.z0 / CHUNK_SIZE)}`) ?? []) {
      const n = nearestStreet(x, z, 20);
      if ((n && n.dist < n.street.width / 2 + 0.3) || this.occupied(x, z, 0.2) || inRect(x, z, PLAZA, 1) || riverDistance(x, z) < CITY_RIVER.width / 2 + 1) continue;
      // przy alei światło sięga środka jezdni, inaczej szesnaście metrów asfaltu ginie w nocy
      const wide = n?.street.kind === 'aleja', k = n ? (wide ? 5 : 2) / Math.max(1, n.dist) : 0;
      this.lamp(x, z, undefined, false, wide ? 21 : 13, n ? x + (n.x - x) * k : x, n ? z + (n.z - z) * k : z);
    }
    // we wsiach świeci się tam, gdzie wieczorem są ludzie
    for (const v of VILLAGES) {
      const x = v.x + v.fun[0], z = v.z + v.fun[1];
      if (this.here(x, z)) this.pool(x, z, 13, undefined, surfaceHeight);
    }
    // przed nadajnikiem RTCN ktoś czeka całą noc
    for (const [x, z] of [[7021.5, -12197], [7032.5, -12197]] as const) if (this.here(x, z)) this.lamp(x, z, surfaceHeight(x, z), true, 7);
    // tablice kierunkowe
    for (const [x, z, text] of [[1760, -1580, '← AUTOSTRADA A-47'], [1760, -2390, '← A-47 · OSADA SZYB-7'], [6500, 2268, 'OBWODNICA SOLNOGRODU'], [6600, -7130, 'OBWODNICA SOLNOGRODU'], [11220, -2500, 'CENTRUM · ŚRÓDMIEŚCIE']] as const) {
      if (!this.here(x, z)) continue;
      const n = nearestStreet(x, z, 200);
      if (!n) continue;
      const off = n.street.width / 2 + 5;
      const side = (x - n.x) * -n.tz + (z - n.z) * n.tx >= 0 ? 1 : -1;
      const px = n.x - n.tz * off * side;
      const pz = n.z + n.tx * off * side;
      const ry = Math.atan2(n.tx, n.tz);
      const g = cityY(px, pz);
      this.sign([text], px, g + 5, pz, 9, 2, ry, '#1d5a3a');
      for (const k of [-3.4, 3.4]) this.box(px + Math.cos(ry) * k, g - 0.5, pz - Math.sin(ry) * k, 0.25, 4.5, 0.25, 0x9a9d98);
    }
  }

  /** Obrócony prostokąt kolizji: środek, oś wzdłuż (ux, uz), połowy boków. */
  private solidAlong(x: number, z: number, ux: number, uz: number, hx: number, hz: number): void {
    const ex = Math.abs(ux) * hx + Math.abs(uz) * hz;
    const ez = Math.abs(uz) * hx + Math.abs(ux) * hz;
    this.chunk.boxes.push({ minX: x - ex, maxX: x + ex, minZ: z - ez, maxZ: z + ez, ux, uz, hx, hz });
  }

  /** Woda, nabrzeża i bariery Słonki; mosty tam, gdzie przecina ją ulica. */
  private river(): void {
    const flat = (): number => FLAT_Y;
    const half = CITY_RIVER.width / 2;
    const pts = CITY_RIVER.pts;
    for (let i = 1; i < pts.length; i++) {
      const [ax, az] = pts[i - 1];
      const [bx, bz] = pts[i];
      if (!this.here((ax + bx) / 2, (az + bz) / 2)) continue;
      const len = Math.hypot(bx - ax, bz - az);
      const ux = (bx - ax) / len;
      const uz = (bz - az) / len;
      this.wet.ribbon(ax, az, bx, bz, half, 0xffffff, 0.045, flat, 0, 250);
      const n = Math.ceil(len / 6);
      for (let k = 0; k < n; k++) {
        const x = ax + ux * len * ((k + 0.5) / n);
        const z = az + uz * len * ((k + 0.5) / n);
        const near = riverBridges().filter((b) => Math.hypot(b.x - x, b.z - z) < b.length / 2 + half + 12);
        if (!near.length) this.solidAlong(x, z, ux, uz, len / n / 2 + 0.3, half + 0.6);
        else {
          // przy mostach woda blokowana kratką, żeby skośne pasy nie wchodziły niewidzialną ścianą na jezdnię
          for (let off = -half + 1.2; off < half; off += 3) {
            for (const v of [-len / n / 4, len / n / 4]) {
              const wx = x + ux * v - uz * off, wz = z + uz * v + ux * off;
              if (near.some((b) => Math.abs((wx - b.x) * b.tx + (wz - b.z) * b.tz) < b.length / 2 + 8 && Math.abs((wz - b.z) * b.tx - (wx - b.x) * b.tz) < b.half + 2.3)) continue;
              this.solidAlong(wx, wz, ux, uz, len / n / 4 + 0.1, 1.55);
            }
          }
        }
        for (const s of [-1, 1]) {
          const ex = x - uz * s * (half + 0.6);
          const ez = z + ux * s * (half + 0.6);
          const road = nearestStreet(ex, ez, 20);
          if (road && road.dist < road.street.width / 2 + 2) continue;
          this.box(ex, FLAT_Y - 0.1, ez, len / n + 0.15, 0.7, 1, 0x8f897c, Math.atan2(-uz, ux));
          if (this.rnd() < 0.22) this.saltCluster(ex, FLAT_Y + 0.5, ez, 0.3 + this.rnd() * 0.5);
        }
      }
    }
    for (const b of riverBridges()) {
      if (!this.here(b.x, b.z)) continue;
      const ry = Math.atan2(-b.tz, b.tx);
      for (const s of [-1, 1]) {
        const x = b.x - b.tz * s * b.half;
        const z = b.z + b.tx * s * b.half;
        this.box(x, FLAT_Y, z, b.length, 0.35, 0.6, 0x9a948a, ry);
        this.box(x, FLAT_Y + 1.05, z, b.length, 0.1, 0.12, 0x3f5a4d, ry);
        for (let u = -b.length / 2; u <= b.length / 2; u += 2.6) this.box(x + b.tx * u, FLAT_Y + 0.35, z + b.tz * u, 0.1, 0.75, 0.1, 0x3f5a4d, ry);
        this.solidAlong(x, z, b.tx, b.tz, b.length / 2, 0.35);
        this.lamp(x + b.tx * (b.length / 2), z + b.tz * (b.length / 2), FLAT_Y, true);
      }
    }
  }

  // ── kwartały miasta ──

  private block(bx0: number, bz0: number): void {
    const pick = (): number => PASTELS[Math.floor(this.rnd() * PASTELS.length)];
    // budynki rysuje CityArchitecture — tu tylko kolizje i drobiazgi według tego samego planu
    const plan = planBlock(bx0 / 250, bz0 / 250);
    for (const q of plan.rects) this.chunk.boxes.push({ minX: q.x0, maxX: q.x1, minZ: q.z0, maxZ: q.z1, ux: q.ux, uz: q.uz, hx: q.hx, hz: q.hz });
    for (const [x, z, ry] of plan.parked) this.parkedCar(x, z, ry, pick());
    for (const [x0, z0, x1, z1] of plan.walks) this.walker(x0, z0, x1, z1);
    if (plan.kiosk) this.kiosk(plan.kiosk[0], plan.kiosk[1]);
    if (plan.playground) this.playground(plan.playground[0], plan.playground[1]);
    const birchy = plan.style === 'industry';
    const kinds: Array<'oak' | 'birch' | 'pine'> = birchy ? ['birch', 'pine'] : plan.style === 'green' ? ['oak', 'birch', 'pine'] : ['oak', 'birch', 'oak'];
    // poza zabudową (kliny zieleni) rosną zagajniki
    const count = plan.style === 'green' ? (hash2(bx0, bz0, 71) < 0.55 ? 90 : 14) : plan.style === 'park' ? 0 : Math.round(plan.trees * 1.7);
    // na osiedlach drzewa stoją w ogródkach, a nie w zagajnikach
    const herd = plan.style === 'suburb' || plan.style === 'allotments' ? 2 : 5;
    let cx = 0;
    let cz = 0;
    for (let i = 0; i < count; i++) {
      // kępami po kilka drzew
      if (i % herd === 0) {
        cx = bx0 + 6 + this.rnd() * 238;
        cz = bz0 + 6 + this.rnd() * 238;
      }
      const x = cx + (this.rnd() - 0.5) * 16;
      const z = cz + (this.rnd() - 0.5) * 16;
      if (!this.here(x, z) || !this.free(x, z, 2) || this.occupied(x, z, 2) || inRect(x, z, PLAZA, 4)) continue;
      this.tree(kinds[Math.floor(this.rnd() * kinds.length)], x, cityY(x, z), z, 0.65 + this.rnd() * 0.55);
    }
  }

  private occupied(x: number, z: number, pad: number): boolean {
    return this.chunk.boxes.some((b) => x > b.minX - pad && x < b.maxX + pad && z > b.minZ - pad && z < b.maxZ + pad);
  }

  /** Parki: gęste kępy i aleje, staw o nierównym brzegu z mostkiem, pagórki, ławki. */
  private parks(): void {
    for (const area of CITY_AREAS) {
      if (area.style !== 'park') continue;
      const b = boundsOf(area.poly);
      if (b.x1 < this.x0 || b.x0 > this.x1 || b.z1 < this.z0 || b.z0 > this.z1) continue;
      const cx = (b.x0 + b.x1) / 2;
      const cz = (b.z0 + b.z1) / 2;
      const rnd = makeRng(Math.round(cx * 7 + cz * 13));
      const keep = (x: number, z: number, r: number): boolean => cityKeepPoints().every((k) => Math.hypot(k.x - x, k.z - z) > k.r + r);
      // staw
      const { x: px, z: pz, r: pr } = parkPond(b);
      const water = cityY(px, pz);
      const rim = Array.from({ length: 30 }, (_, i): [number, number] => {
        const a = (i / 30) * Math.PI * 2;
        const k = 1 + 0.28 * Math.sin(a * 3 + cx) + 0.16 * Math.sin(a * 5 + cz);
        return [px + Math.cos(a) * pr * 1.45 * k, pz + Math.sin(a) * pr * k];
      });
      const pondOk = rim.every(([x, z]) => keep(x, z, 3));
      if (pondOk && this.here(px, pz)) {
        for (let i = 0; i < rim.length; i++) {
          const p = rim[i];
          const q = rim[(i + 1) % rim.length];
          this.wet.quad([px, water + 0.16, pz], [q[0], water + 0.16, q[1]], [p[0], water + 0.16, p[1]], [px, water + 0.16, pz], 0xffffff);
          const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
          const ry = Math.atan2(-(q[1] - p[1]), q[0] - p[0]);
          if (Math.abs((p[0] + q[0]) / 2 - px) > 3.4) this.box((p[0] + q[0]) / 2, water, (p[1] + q[1]) / 2, len + 0.3, 0.3, 0.9, 0x8f897c, ry);
          if (i % 4 === 0) this.saltCluster(p[0], water + 0.2, p[1], 0.35);
        }
        // kolizja stawu pasami, z przerwą na mostek
        let zMin = Infinity;
        let zMax = -Infinity;
        for (const p of rim) {
          zMin = Math.min(zMin, p[1]);
          zMax = Math.max(zMax, p[1]);
        }
        for (let z = zMin + 1; z < zMax; z += 2) {
          let lo = Infinity;
          let hi = -Infinity;
          for (let i = 0; i < rim.length; i++) {
            const p = rim[i];
            const q = rim[(i + 1) % rim.length];
            if ((p[1] - z) * (q[1] - z) > 0 || p[1] === q[1]) continue;
            const x = p[0] + ((q[0] - p[0]) * (z - p[1])) / (q[1] - p[1]);
            lo = Math.min(lo, x);
            hi = Math.max(hi, x);
          }
          if (lo < px - 2.4) this.solid((lo + px - 2.4) / 2, z, px - 2.4 - lo, 2);
          if (hi > px + 2.4) this.solid((px + 2.4 + hi) / 2, z, hi - px - 2.4, 2);
        }
        // mostek
        const len = zMax - zMin + 6;
        const mid = (zMin + zMax) / 2;
        this.box(px, water + 0.18, mid, 4, 0.16, len, 0x8a6a48);
        for (let z = mid - len / 2; z <= mid + len / 2; z += 1.2) this.box(px, water + 0.34, z, 4.1, 0.05, 0.5, 0x7a5532);
        for (const s of [-1, 1]) {
          this.box(px + s * 2.1, water + 1.2, mid, 0.14, 0.12, len, 0xe6e2d5);
          for (let z = mid - len / 2; z <= mid + len / 2; z += 2.4) this.box(px + s * 2.1, water + 0.3, z, 0.14, 0.95, 0.14, 0xe6e2d5);
          this.solid(px + s * 2.3, mid, 0.25, len - 4);
        }
      }
      // fontanna solankowa pośrodku
      if (this.here(cx, cz) && keep(cx, cz, 12)) {
        const g = cityY(cx, cz);
        this.cyl(cx, g, cz, 9, 0.7, 0xb8b2a4);
        this.cyl(cx, g + 0.55, cz, 8.2, 0.18, 0x4d8a96);
        this.cyl(cx, g, cz, 1, 3, 0xd8d4c8);
        this.saltCluster(cx, g + 3, cz, 2);
        this.solid(cx, cz, 16, 16);
      }
      // ławki i latarnie wzdłuż pętli
      area.poly.forEach(([x, z], i) => {
        const lx = cx + (x - cx) * 0.69;
        const lz = cz + (z - cz) * 0.69;
        if (!this.here(lx, lz) || !this.free(lx, lz, 1) || !keep(lx, lz, 2)) return;
        if (i % 2) this.lamp(lx, lz, undefined, true);
        else this.bench(lx, lz, Math.atan2(cx - lx, cz - lz));
      });
      // gęste kępy, między nimi polany; wzdłuż pętli szpaler
      const dPond = (x: number, z: number): number => Math.hypot((x - px) / 1.45, z - pz);
      const plant = (x: number, z: number, kind: 'oak' | 'birch' | 'pine', sc: number): void => {
        if (!this.here(x, z) || !pointInCityPoly(x, z, area.poly) || (pondOk && dPond(x, z) < pr * 1.5) || Math.hypot(x - cx, z - cz) < 16) return;
        if (!this.free(x, z, 2) || this.occupied(x, z, 1.5) || !keep(x, z, 2)) return;
        this.tree(kind, x, cityY(x, z), z, sc);
      };
      const clumps = Math.round(((b.x1 - b.x0) * (b.z1 - b.z0)) / 2600);
      for (let c = 0; c < clumps; c++) {
        const gx = b.x0 + rnd() * (b.x1 - b.x0);
        const gz = b.z0 + rnd() * (b.z1 - b.z0);
        const kind = (['oak', 'birch', 'pine'] as const)[Math.floor(rnd() * 3)];
        const n = 7 + Math.floor(rnd() * 9);
        for (let i = 0; i < n; i++) {
          const a = rnd() * 6.283;
          const d = Math.sqrt(rnd()) * 14;
          plant(gx + Math.cos(a) * d, gz + Math.sin(a) * d, rnd() < 0.8 ? kind : 'oak', 0.7 + rnd() * 0.7);
        }
      }
      for (let i = 1; i < area.poly.length; i++) {
        const [ax, az] = area.poly[i - 1];
        const [bx, bz] = area.poly[i];
        const len = Math.hypot(bx - ax, bz - az);
        for (let u = 0; u < len; u += 9) {
          const x = ax + ((bx - ax) * u) / len;
          const z = az + ((bz - az) * u) / len;
          for (const k of [0.6, 0.72]) plant(cx + (x - cx) * k, cz + (z - cz) * k, 'birch', 0.85);
        }
      }
    }
  }

  /** Płat nawierzchni ułożony na stoku. */
  private carpet(x: number, z: number, w: number, d: number, lift: number, hex: number): void {
    treadRect(x, z, w / 2, d / 2, 0);
    onCityGround([[x - w / 2, z - d / 2], [x - w / 2, z + d / 2], [x + w / 2, z + d / 2], [x + w / 2, z - d / 2]], (p) => {
      const at = (i: number): number[] => [p[i][0], cityY(p[i][0], p[i][1]) + lift, p[i][1]];
      for (let i = 2; i < p.length; i++) this.surf.tri(at(0), at(i - 1), at(i), hex);
    });
  }

  private playground(x: number, z: number): void {
    if (!this.free(x, z, 14)) return;
    const g = cityY(x, z);
    this.carpet(x, z, 22, 16, 0.08, 0xc7b184);
    for (const s of [-2, 2]) this.box(x - 6 + s, g, z, 0.15, 2.6, 0.15, 0x35587a);
    this.box(x - 6, g + 2.55, z, 4.3, 0.12, 0.12, 0x35587a);
    this.box(x - 6, g + 0.6, z, 0.7, 0.08, 0.35, 0x9c2f26);
    for (const s of [-0.32, 0.32]) this.box(x - 6 + s, g + 0.66, z, 0.035, 1.9, 0.035, 0x5a5e62);
    this.box(x + 5, g, z - 2, 1.4, 1.8, 1.4, 0xd9a02a);
    this.put('gable', x + 5, g + 1.8, z - 2, 1.8, 0.9, 1.8, 0x9c2f26);
    this.box(x + 6.6, g + 0.6, z - 2, 2.2, 0.15, 0.8, 0xa9a9a4);
    this.box(x + 2, g, z + 4, 4, 0.35, 4, 0xe0cf9a);
    this.solid(x - 6, z, 4.4, 0.6);
    this.solid(x + 5, z - 2, 1.5, 1.5);
    this.walker(x - 9, z + 6, x + 9, z + 6);
  }

  private kiosk(x: number, z: number): void {
    if (!this.free(x, z, 3)) return;
    const g = cityY(x, z);
    this.box(x, g - 0.4, z, 3.2, 2.9, 2.4, 0x3f7a58);
    this.box(x, g + 2.5, z, 3.8, 0.3, 3, 0xe6e2d5);
    this.glow(x, g + 1.1, z + 1.21, 2.2, 0.8, 0.04, 0xc79a5a);
    this.sign(['KIOSK „RUCH”'], x, g + 2.15, z + 1.24, 2.8, 0.45, 0, '#1d5a3a');
    this.solid(x, z, 3.3, 2.5);
  }

  private tank(x: number, z: number, r: number, h: number): void {
    const g = cityY(x, z);
    this.cyl(x, g, z, r, h, 0xb7bab4);
    this.put('cone', x, g + h, z, r * 2, 2.6, r * 2, 0x8a8f8c);
    this.cyl(x, g + h * 0.55, z, r + 0.15, 1.4, 0x35587a);
    this.sign(['SOLANKA'], x, g + h * 0.55 + 0.7, z + r + 0.4, 7, 1.2, 0, '#35587a');
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      this.saltCluster(x + Math.cos(a) * (r + 0.6), g, z + Math.sin(a) * (r + 0.6), 0.6 + this.rnd() * 0.9);
    }
    this.solid(x, z, r * 1.8, r * 1.8);
  }

  private railSiding(x0: number, x1: number, z: number): void {
    if (!this.free(x0 + 20, z, 3) || !this.free(x1 - 20, z, 3)) return;
    this.box((x0 + x1) / 2, FLAT_Y, z, x1 - x0, 0.1, 3.4, 0x6f665a);
    for (const s of [-0.75, 0.75]) this.box((x0 + x1) / 2, FLAT_Y + 0.14, z + s, x1 - x0, 0.14, 0.1, 0x5a5f62);
    for (let x = x0 + 1; x < x1; x += 2.2) this.box(x, FLAT_Y + 0.08, z, 0.3, 0.1, 2.4, 0x4a3a2c);
    for (let i = 0; i < 3; i++) {
      const x = x0 + 30 + i * 15;
      this.box(x, FLAT_Y + 0.8, z, 13, 0.3, 2.6, 0x2c2e30);
      this.box(x, FLAT_Y + 1.1, z, 12.4, 2.4, 2.8, i % 2 ? 0x7c4a33 : 0x556052);
      this.saltCluster(x, FLAT_Y + 3.4, z, 1.1);
      this.solid(x, z, 13, 2.8);
    }
  }

  // ── punkty usług i landmarki ──

  private services(): void {
    for (const s of CAPITAL_SERVICE_SPOTS) {
      if (!this.here(s.x, s.z)) continue;
      if (s.kind === 'cpn') this.cpn(s.x, s.z);
      else if (s.kind === 'shop') {
        if (!s.id.startsWith('shop_gs_')) this.shop(s.x, s.z, s.name);
      }
      else if (s.kind === 'workshop') this.workshop(s.x, s.z);
      else if (s.kind === 'salt_exchange') this.saltExchange(s.x, s.z);
      else if (s.kind === 'cargo_depot') this.cargoDepot(s.x, s.z);
      else if (s.kind === 'press_office') this.pressOffice(s.x, s.z);
      else if (s.kind === 'farm_hq') this.farmBase(s.x, s.z);
      else if (s.carId) this.garageFind(s.x, s.z);
    }
  }

  /** Punkt stacji leży na placu między dystrybutorami a kioskiem. */
  private cpn(x: number, z: number): void {
    const y = cityY(x, z);
    this.box(x, y, z, 34, 0.08, 26, 0x6a6964);
    this.box(x, y + 4.8, z + 5, 18, 0.7, 10, 0xf1efe4);
    this.box(x, y + 4.82, z + 5, 18.2, 0.3, 10.2, 0xe8701a);
    for (const sx of [-7.5, 7.5]) {
      this.box(x + sx, y, z + 5, 0.45, 4.8, 0.45, 0xe8701a);
      this.solid(x + sx, z + 5, 0.5, 0.5);
    }
    for (const sx of [-4, 0, 4]) {
      this.box(x + sx, y, z + 6, 2.2, 0.2, 1, 0xa9a498);
      this.box(x + sx, y + 0.2, z + 6, 0.8, 1.6, 0.6, 0xe8701a);
      this.glow(x + sx, y + 1.35, z + 6.31, 0.55, 0.3, 0.02, 0xfff0c8);
      this.solid(x + sx, z + 6, 0.9, 0.7);
      this.glow(x + sx, y + 4.75, z + 5, 1.6, 0.06, 0.5, 0xfff4d6);
    }
    this.box(x, y, z - 8, 12, 3.6, 6, 0xf1efe4);
    this.box(x, y + 3.6, z - 8, 12.6, 0.5, 6.6, 0xe8701a);
    this.glow(x - 2, y + 0.9, z - 4.98, 6, 1.7, 0.04, 0xc79a5a);
    this.box(x + 3.8, y, z - 4.97, 1.3, 2.4, 0.06, 0x3f4f55);
    this.solid(x, z - 8, 12, 6);
    this.sign(['CPN', 'ETYLINA 94 · ON'], x - 15, y + 7.2, z + 10, 4.4, 3, 0, '#e8701a', '#ffffff');
    this.box(x - 15, y, z + 9.9, 0.4, 5.8, 0.15, 0x9a9d98);
    this.solid(x - 15, z + 9.9, 0.5, 0.5);
    this.sign(['CPN'], x, y + 5.15, z + 10.15, 4, 0.66, 0, '#e8701a', '#ffffff');
    this.lamp(x + 15, z + 11, y);
    this.lamps.push(x, y + 4.5, z + 5);
  }

  private shop(x: number, z: number, name: string): void {
    const y = cityY(x, z);
    const pewex = name.startsWith('Pewex');
    this.put('pav', x, y, z - 11, 1, 1, 1, pewex ? 0xf3d9a0 : 0xffffff);
    this.solid(x, z - 11, 24, 12);
    this.sign([pewex ? 'PEWEX' : 'SPOŁEM'], x, y + 5.9, z - 4.8, 10, 1.8, 0, pewex ? '#1d3f7a' : '#8a2a22', '#fff4d6');
    this.box(x, y, z, 24, 0.08, 9, 0x8f897c);
    for (const s of [-1, 1]) this.lamp(x + s * 14, z - 2);
  }

  private workshop(x: number, z: number): void {
    const y = cityY(x, z);
    this.box(x, y, z + 2, 36, 0.08, 20, 0x5a5750);
    this.box(x, y, z - 17, 30, 7, 14, 0x9a6a4e);
    this.put('gable', x, y + 7, z - 17, 31, 3, 15, 0x6d6f6a);
    this.solid(x, z - 17, 30, 14);
    for (const sx of [-9, 0, 9]) {
      this.box(x + sx, y, z - 9.95, 6.4, 4.6, 0.12, sx === 0 ? 0x1b1b1d : 0x3f5a4d);
      if (sx === 0) this.glow(x, y + 3.9, z - 9.85, 5.6, 0.2, 0.05, 0xfff0c8);
      else for (let k = 0.6; k < 4.4; k += 0.75) this.box(x + sx, y + k, z - 9.86, 6.4, 0.08, 0.04, 0x2c3f36);
    }
    this.sign(['WARSZTAT RENOWACJI KLASYKÓW', '„MISTRZ BOGDAN”'], x, y + 6, z - 9.8, 18, 2.4, 0, '#24415e', '#ffd98a');
    for (const [dx, kind, color] of [[-13, 'warszawa_210', 0x35587a], [13, 'syrena_sport', 0xb03a30]] as const) this.parkedCar(x + dx, z - 2, 0, color, kind);
    for (const [dx, dz] of [[-17, -8], [-17, -6], [17, -8]] as const) {
      this.cyl(x + dx, y, z + dz, 0.45, 1.1, 0x7c4a33);
      this.solid(x + dx, z + dz, 0.9, 0.9);
    }
    this.lamp(x - 17, z + 9);
    this.lamp(x + 17, z + 9);
  }

  private saltExchange(x: number, z: number): void {
    const y = cityY(x, z);
    this.box(x, y, z - 10, 18, 9, 11, 0xd8d4c8);
    this.box(x, y + 9, z - 10, 19, 0.6, 12, 0x5a7a80);
    this.solid(x, z - 10, 18, 11);
    this.glow(x - 4.5, y + 0.8, z - 4.45, 6, 2.4, 0.05, 0x9fd4dc);
    this.glow(x + 4.5, y + 0.8, z - 4.45, 6, 2.4, 0.05, 0x9fd4dc);
    this.box(x, y, z - 4.47, 2, 3, 0.1, 0x3a2c22);
    this.sign(['KANTOR SOLI I ANTYKÓW', '„SALINA”'], x, y + 6, z - 4.3, 15, 2.8, 0, '#0f3038', '#bff4ff');
    this.sign(['SKUP KRYSZTAŁÓW · ZNALEZISK'], x, y + 3.9, z - 4.35, 12, 0.8, 0, '#d8cfb4', '#3a2c22');
    for (const s of [-1, 1]) {
      this.box(x + s * 10.2, y, z - 4, 1.6, 0.8, 1.6, 0x8f897c);
      this.saltCluster(x + s * 10.2, y + 0.8, z - 4, 1.6);
      this.solid(x + s * 10.2, z - 4, 1.6, 1.6);
    }
    this.put('crystal', x, y + 9.6, z - 10, 3, 5, 3, 0xffffff);
    this.lamps.push(x, y + 10.5, z - 10);
  }

  private pressOffice(x: number, z: number): void {
    const y = cityY(x, z);
    this.put('tenA', x, y, z - 11, 1, 1, 1, 0xc99e86);
    this.solid(x, z - 11, 22, 13);
    this.sign(['REDAKCJA', '„KURIERA SOLNOGRODZKIEGO”'], x, y + 4.4, z - 4.35, 14, 2.1, 0, '#1b1b1d', '#f1efe4');
    this.sign(['SZUKAMY FOTOREPORTERÓW', 'ZENIT-E MILE WIDZIANY'], x + 7, y + 1.7, z - 4.33, 4, 1.4, 0, '#d8cfb4', '#6e1f1b');
    this.box(x - 8, y, z - 2.5, 1, 1.3, 0.7, 0x9c2f26);
    this.solid(x - 8, z - 2.5, 1, 0.7);
  }

  private cargoDepot(x: number, z: number): void {
    const y = cityY(x, z);
    this.box(x, y, z, 70, 0.08, 56, 0x55534f);
    this.box(x - 16, y, z - 20, 26, 6, 11, 0xb9bfa4);
    this.box(x - 16, y + 6, z - 20, 27, 0.5, 12, 0x55504a);
    this.glow(x - 16, y + 1.4, z - 14.45, 18, 1.4, 0.05, 0xc79a5a);
    this.solid(x - 16, z - 20, 26, 11);
    this.sign(['TERMINAL SOLANKI I PRZEWOZÓW VIP'], x - 16, y + 4.6, z - 14.3, 22, 1.8, 0, '#0f3038', '#bff4ff');
    this.tank(x + 17, z - 17, 7, 9);
    this.tank(x + 33, z - 17, 7, 9);
    for (let i = 0; i < 2; i++) {
      const tz = z + 6 + i * 11;
      this.box(x + 18, y + 0.9, tz, 3, 2.4, 2.6, 0x35587a);
      this.box(x + 24.5, y + 0.9, tz, 9, 0.3, 2.4, 0x2c2e30);
      for (let k = 0; k < 5; k++) this.put('cyl', x + 21 + k * 1.8, y + 1.2, tz, 2.5, 2.2, 2.5, 0xc9ccc6);
      for (const wx of [18, 22, 27]) for (const s of [-1.2, 1.2]) this.box(x + wx, y, tz + s, 1, 1, 0.4, 0x141414);
      this.solid(x + 22.7, tz, 13, 2.8);
    }
    this.parkedCar(x - 18, z + 10, Math.PI / 2, 0x141416, 'mercedes_w123');
    this.parkedCar(x - 18, z + 16, Math.PI / 2, 0x141416, 'mercedes_w123');
    this.sign(['POSTÓJ VIP'], x - 18, y + 2.8, z + 21, 5, 1, 0, '#1b1b1d', '#e6d3a4');
    this.box(x - 18, y, z + 20.9, 0.15, 2.4, 0.15, 0x9a9d98);
    this.lamp(x - 32, z + 24);
    this.lamp(x + 32, z + 24);
  }

  /** Otwarta od +z szopa z porzuconym klasykiem pośrodku (auto stoi dokładnie w punkcie). */
  private garageFind(x: number, z: number): void {
    const y = meshHeight(x, z);
    this.box(x, y, z, 8, 0.06, 9, 0x5c5446);
    this.box(x, y, z - 4.4, 8, 3.4, 0.3, 0x6b5138);
    for (const s of [-1, 1]) {
      this.box(x + s * 3.9, y, z, 0.3, 3.4, 9, 0x6b5138);
      this.box(x + s * 3.6, y, z + 4.5, 0.35, 3.5, 0.35, 0x4a3a2c);
      this.solid(x + s * 3.9, z, 0.3, 9);
    }
    this.solid(x, z - 4.4, 8, 0.3);
    this.put('gable', x, y + 3.4, z, 9.6, 1.8, 9, 0x7c4a33, Math.PI / 2);
    // przekrzywiona brama oparta o ścianę
    this.box(x + 5, y, z + 4.6, 2.4, 2.8, 0.14, 0x7c4a33, 0.35);
    // sam wrak stawia engine/JobsWorld.ts — znika, gdy trafi do warsztatu
    for (let i = 0; i < 46; i++) {
      const a = this.rnd() * Math.PI * 2;
      const r = 6 + this.rnd() * 13;
      const px = x + Math.cos(a) * r;
      const pz = z + Math.sin(a) * r;
      // od frontu zostaje dojście
      if (pz > z + 3 && Math.abs(px - x) < 4) continue;
      const s = 0.6 + this.rnd() * 1.1;
      this.put('bush', px, meshHeight(px, pz), pz, s, s * (0.7 + this.rnd()), s, a % 0.4 < 0.2 ? 0xb4c884 : 0xccb876, a);
    }
    for (const [dx, dz] of [[-6, -5], [5.5, -6], [-7, 2]] as const) this.tree('birch', x + dx, meshHeight(x + dx, z + dz), z + dz, 0.9);
    this.saltCluster(x - 4.6, y, z + 3.6, 0.8);
  }

  private landmarks(): void {
    const y = cityY(6440, -2420);
    const L = CAPITAL_LANDMARKS;
    if (this.here(L.ratusz.x, L.ratusz.z)) this.townHall(L.ratusz.x, L.ratusz.z);
    if (this.here(L.kawiarnia.x, L.kawiarnia.z)) this.cafe(L.kawiarnia.x, L.kawiarnia.z);
    if (this.here(L.podsluchownia.x, L.podsluchownia.z)) this.listeningStation(L.podsluchownia.x, L.podsluchownia.z);
    // zejście do Metra M-47 z kryształowymi pylonami
    if (this.here(6440, -2420)) {
      this.box(6440, y, -2424, 8, 0.6, 0.4, 0x8f897c);
      for (const s of [-1, 1]) {
        this.box(6440 + s * 4, y, -2420, 0.4, 1.1, 8, 0x8f897c);
        this.put('crystal', 6440 + s * 4, y + 1.1, -2416.5, 0.9, 2.4, 0.9, 0xffffff);
        this.solid(6440 + s * 4, -2420, 0.5, 8);
        this.lamps.push(6440 + s * 4, y + 2.4, -2416.5);
      }
      this.solid(6440, -2424, 8, 0.5);
      this.box(6440, y, -2421, 7.4, 0.05, 6, 0x141414);
      this.sign(['METRO M-47', 'PLAC WYBORCZY'], 6440, y + 3.4, -2416, 6, 1.6, 0, '#6e1f1b', '#f1efe4');
      for (const s of [-3.1, 3.1]) this.box(6440 + s, y, -2416.1, 0.2, 3.2, 0.2, 0x3c4042);
    }
    // Stacja Wodociągowa i Huta: baterie zbiorników solanki
    if (this.here(5600, -4380)) {
      for (const [dx, dz] of [[-40, 0], [0, 0], [40, 0], [-20, 40], [20, 40]] as const) this.tank(5600 + dx, -4380 + dz, 15, 13);
      const g = cityY(5600, -4316);
      this.sign(['STACJA WODOCIĄGOWA · HUTA SOLNA'], 5600, g + 5, -4316, 30, 2.6, 0, '#24415e', '#e8f7ff');
      for (const s of [-13, 13]) this.box(5600 + s, g, -4316.2, 0.4, 4, 0.4, 0x9a9d98);
    }
  }

  private townHall(x: number, z: number): void {
    const y = cityY(x, z);
    const front = z - 8;
    const cz = front - 14;
    const stone = 0xd9cdb0;
    this.box(x, y, cz, 66, 1.2, 30, 0x8f897c);
    this.box(x, y + 1.2, cz, 62, 17, 26, stone);
    this.box(x, y + 18.2, cz, 64, 1.2, 28, 0xbdb29a);
    this.put('gable', x, y + 19.4, cz, 62, 6, 27, 0x6a4638);
    this.solid(x, cz, 66, 30);
    for (let k = -27; k <= 27; k += 6) {
      for (const h of [3, 8, 13]) {
        if (Math.abs(k) < 12) continue;
        this.glow(x + k, y + h, front - 0.96, 2, 2.8, 0.08, h === 8 ? 0xc99a5a : 0x4a5660);
      }
    }
    // portyk z kolumnami
    for (let k = -10; k <= 10; k += 4) {
      this.cyl(x + k, y + 1.2, front + 1.6, 0.7, 13, 0xeae4d4);
      this.solid(x + k, front + 1.6, 1.4, 1.4);
    }
    this.box(x, y + 14.2, front + 0.6, 24, 1.6, 4, 0xeae4d4);
    this.put('gable', x, y + 15.8, front + 0.6, 4, 4, 24, 0xeae4d4, Math.PI / 2);
    this.box(x, y + 1.2, front - 0.9, 5, 6, 0.2, 0x3a2c22);
    this.sign(['RATUSZ WOJEWÓDZKI · SOLNOGRÓD'], x, y + 15, front + 2.7, 21, 1.3, 0, '#2f2a24', '#e6d3a4');
    // wieża zegarowa zwieńczona kryształem soli
    this.box(x, y + 19, cz, 9, 24, 9, stone);
    this.box(x, y + 43, cz, 10.4, 1, 10.4, 0xbdb29a);
    this.glow(x, y + 36, cz + 4.55, 4.4, 4.4, 0.1, 0xfff0c8);
    this.box(x, y + 38.2, cz + 4.66, 0.25, 1.7, 0.06, 0x17171a);
    this.box(x + 0.6, y + 38, cz + 4.66, 1.4, 0.25, 0.06, 0x17171a);
    this.put('cone', x, y + 44, cz, 9, 9, 9, 0x4d5a5e);
    this.put('crystal', x, y + 52.5, cz, 3.4, 7, 3.4, 0xffffff);
    this.lamps.push(x, y + 56, cz);
    // plakaty wyborcze na fasadzie i słupach ogłoszeniowych
    const kowal = ['KOWAL', 'SOLNOGRÓD BEZ STRACHU', 'GŁOSUJ!'];
    const radecki = ['RADECKI', 'PORZĄDEK I PRACA', 'GŁOSUJ!'];
    this.sign(kowal, x - 20, y + 7, front - 0.8, 6, 8, 0, '#8a2a22', '#fff4d6');
    this.sign(radecki, x + 20, y + 7, front - 0.8, 6, 8, 0, '#1d3f7a', '#fff4d6');
    for (const [i, dx] of [-44, -26, 26, 44].entries()) {
      const pz = z + 14;
      this.cyl(x + dx, y, pz, 1, 3.6, 0x8f897c);
      this.cyl(x + dx, y + 3.6, pz, 1.25, 0.3, 0x3f5a4d);
      this.sign(i % 2 ? radecki : kowal, x + dx, y + 2, pz + 1.06, 1.7, 2.4, 0, i % 2 ? '#1d3f7a' : '#8a2a22', '#fff4d6');
      this.solid(x + dx, pz, 2.1, 2.1);
    }
    // pomnik Solidarności Solnej: cokół i kryształ
    const mz = z + 90;
    this.box(x, y, mz, 12, 0.8, 12, 0x8f897c);
    this.box(x, y + 0.8, mz, 6, 2.4, 6, 0x77716a);
    this.put('crystal', x, y + 3.2, mz, 4.5, 13, 4.5, 0xffffff);
    for (let i = 0; i < 4; i++) this.saltCluster(x + (i % 2 ? 4.4 : -4.4), y + 0.8, mz + (i < 2 ? 4.4 : -4.4), 1.5);
    this.sign(['SÓL TEJ ZIEMI', 'MIESZKAŃCOM SOLNOGRODU'], x, y + 2, mz + 3.1, 4.6, 1.4, 0, '#2f2a24', '#d9c79a');
    this.solid(x, mz, 12, 12);
    this.lamps.push(x, y + 16, mz);
    for (const s of [-1, 1]) {
      for (let k = 30; k <= 150; k += 24) {
        this.lamp(x + s * 46, z + k, y, true);
        this.bench(x + s * 40, z + k + 12, s > 0 ? -Math.PI / 2 : Math.PI / 2);
      }
      this.cyl(x + s * 36, y, front + 6, 0.15, 14, 0x9a9d98);
      this.box(x + s * 36 + 1.6, y + 11.8, front + 6, 3, 1, 0.08, 0xf1efe4);
      this.box(x + s * 36 + 1.6, y + 10.8, front + 6, 3, 1, 0.08, 0x9c2f26);
      this.solid(x + s * 36, front + 6, 0.4, 0.4);
    }
    for (let i = 0; i < 6; i++) this.walker(x - 60 + i * 8, z + 30 + i * 17, x + 30 + i * 6, z + 30 + i * 17);
  }

  private cafe(x: number, z: number): void {
    const y = cityY(x, z);
    this.put('tenB', x, y, z - 12, 1, 1, 1, 0xdcccae);
    this.solid(x, z - 12, 16, 13);
    this.sign(['KAWIARNIA „MOZAIKA”'], x, y + 4.3, z - 5.25, 12, 1.5, 0, '#3a1f2c', '#ffd98a');
    const tiles = [0x9c2f26, 0x35587a, 0xd9a02a, 0x3f7a58, 0xf1efe4];
    for (let i = 0; i < 32; i++) {
      for (let j = 0; j < 3; j++) this.glow(x - 7.75 + i * 0.5, y + 2.9 + j * 0.24, z - 5.3, 0.46, 0.22, 0.06, tiles[(i * 3 + j * 7) % tiles.length]);
    }
    for (const dx of [-6, -2, 2, 6]) {
      this.cyl(x + dx, y, z + 1.5, 0.06, 0.75, 0x34383a);
      this.cyl(x + dx, y + 0.75, z + 1.5, 0.6, 0.06, 0xe6e2d5);
      this.cyl(x + dx, y, z + 1.5, 0.04, 2.3, 0x9a9d98);
      this.put('cone', x + dx, y + 2.2, z + 1.5, 2.4, 0.6, 2.4, dx % 4 ? 0x9c2f26 : 0x3f7a58);
      this.solid(x + dx, z + 1.5, 1.2, 1.2);
    }
  }

  private listeningStation(x: number, z: number): void {
    const y = cityY(x, z);
    this.box(x, y, z - 15, 40, 9, 18, 0x8b8a80);
    this.box(x, y + 9, z - 15, 41, 0.6, 19, 0x55524c);
    this.solid(x, z - 15, 40, 18);
    for (let k = -16; k <= 16; k += 8) this.glow(x + k, y + 7, z - 5.95, 2.4, 0.5, 0.05, k === 8 ? 0xc99a5a : 0x1b252b);
    this.box(x - 12, y, z - 5.95, 2.2, 3, 0.1, 0x2c3f36);
    this.sign(['ŁĄCZNOŚĆ WOJEWÓDZKA', 'WSTĘP WZBRONIONY'], x, y + 4.4, z - 5.8, 12, 2.2, 0, '#d8cfb4', '#6e1f1b');
    for (const [dx, dz] of [[-14, -18], [-6, -13], [13, -17]] as const) {
      this.cyl(x + dx, y + 9.6, z + dz, 0.15, 1.6, 0x9a9d98);
      this.put('cone', x + dx, y + 11.2, z + dz, 4, 1.2, 4, 0xe6e2d5);
    }
    // ogrodzenie
    for (const s of [-1, 1]) {
      this.box(x + s * 28, y, z - 20, 0.2, 2.2, 40, 0x5a5f62);
      this.solid(x + s * 28, z - 20, 0.3, 40);
    }
    this.box(x, y, z - 40, 56, 2.2, 0.2, 0x5a5f62);
    this.solid(x, z - 40, 56, 0.3);
  }

  // ── poza miastem ──

  private cabin(x: number, z: number): void {
    const y = meshHeight(x, z);
    const cz = z - 4.5;
    this.box(x, y, cz, 7.4, 0.35, 6.2, 0x77716a);
    this.box(x, y + 0.35, cz, 7, 2.8, 5.8, 0x6b4a30);
    for (let h = 0.8; h < 3; h += 0.5) this.box(x, y + h, cz, 7.12, 0.07, 5.92, 0x4a321f);
    this.put('gable', x, y + 3.15, cz, 8.2, 2.6, 7, 0xa0522d);
    this.box(x + 2.2, y + 3.4, cz, 0.8, 2.7, 0.8, 0x7a4a38);
    this.box(x, y, z - 0.6, 7, 0.25, 2, 0x7a5a3c);
    this.box(x, y + 2.75, z - 0.6, 7.4, 0.14, 2.3, 0xa0522d);
    for (const s of [-3.3, 3.3]) {
      this.box(x + s, y, z + 0.3, 0.18, 2.8, 0.18, 0x4a321f);
      this.solid(x + s, z + 0.3, 0.2, 0.2);
    }
    this.box(x - 0.6, y + 0.35, z - 1.56, 1.1, 2.2, 0.1, 0x3f4a3a);
    this.glow(x + 1.9, y + 1.3, z - 1.57, 1.3, 1, 0.06, 0xffc070);
    this.glow(x + 0.45, y + 1.9, z - 1.45, 0.2, 0.28, 0.2, 0xfff0c8);
    this.lamps.push(x + 0.45, y + 2, z - 1.3);
    this.solid(x, cz, 7.2, 6);
    for (let i = 0; i < 6; i++) this.put('cyl', x - 4.6, y + Math.floor(i / 3) * 0.34, cz - 0.6 + (i % 3) * 0.4, 0.36, 0.34, 0.36, 0x8a6a44);
    this.saltCluster(x + 4.8, y, z + 0.5, 0.6);
  }

  private village(v: VillagePlan): void {
    const { x, z } = v;
    const h = (px: number, pz: number): number => meshHeight(px, pz);
    const y = h(x, z);
    villageRibbons(v).forEach((s, i) => {
      this.surf.strip(s.map(([lx, lz]) => [x + lx, z + lz] as const), STREET_HALF, 0x8a775a, 0.2 + i * 0.012, h);
    });
    for (const lot of villageLots(v)) this.homestead(v, lot, h);
    for (const [kind, lx, lz, size] of v.trees) {
      // działki wyliczają się z ulic i potrafią trafić na drzewo z planu wsi
      if (villageLots(v).some((o) => Math.hypot(o.x - lx, o.z - lz) < 6.3)) continue;
      this.trees.push({ x: x + lx, y: h(x + lx, z + lz), z: z + lz, s: size, kind });
      this.solid(x + lx, z + lz, 0.6 * size, 0.6 * size);
    }
    if (v.id === 'kamionka') {
      // bruk rynku: fugi i łaty dorysowuje shader nawierzchni
      treadRect(x, z, 27, 19, 0);
      this.surf.quad([x - 26, y + 0.1, z - 18], [x - 26, y + 0.1, z + 18], [x + 26, y + 0.1, z + 18], [x + 26, y + 0.1, z - 18], 0x7f7a70);
    }
    // kapliczka, studnia, tablice wjazdowe
    const cx = x + v.chapel[0], cz = z + v.chapel[1];
    this.box(cx, y, cz, 7, 5, 9, 0xe6e2d5);
    for (const e of [-1, 1]) {
      this.box(cx + e * 3.55, y, cz, 0.25, 5, 9.3, 0xcfc8b6);
      for (const dz of [-2.6, 0.4]) this.glow(cx + e * 3.7, y + 1.7, cz + dz, 0.06, 2, 0.9, 0xc99a5a);
    }
    this.put('gable', cx, y + 5, cz, 10, 2.8, 8, 0x8a4a38, Math.PI / 2);
    this.box(cx, y + 5, cz + 3, 2, 4, 2, 0xe6e2d5);
    this.put('cone', cx, y + 9, cz + 3, 2.8, 3, 2.8, 0x4d5a5e);
    this.box(cx, y + 12, cz + 3, 0.08, 1.1, 0.08, 0xc9ab52);
    this.box(cx, y + 12.65, cz + 3, 0.55, 0.08, 0.08, 0xc9ab52);
    this.box(cx, y, cz + 4.58, 1.5, 2.6, 0.12, 0x5a3a26);
    this.solid(cx, cz, 7, 9);
    const wx = x + v.well[0], wz = z + v.well[1];
    this.put('studnia', wx, h(wx, wz), wz, 1, 1, 1, 0xffffff, 0.3);
    this.solid(wx, wz, 2.3, 2.3);
    for (const e of [-1, 1]) {
      const sx = x + e * 126, sz = z + e * -6, sy = h(sx, sz);
      this.sign([v.name.toUpperCase()], sx, sy + 2.5, sz, 5, 1.1, (e * Math.PI) / 2, '#f1efe4', '#17171a');
      this.sign([v.motto], sx, sy + 1.55, sz, 5, 0.6, (e * Math.PI) / 2, '#2f4a24', '#f1efe4');
      for (const d of [-2.2, 2.2]) {
        this.box(sx - e * 0.08, sy, sz + d, 0.12, 3.1, 0.12, 0x9a9d98);
        this.solid(sx, sz + d, 0.2, 0.2);
      }
    }
    // latarnie po jednej stronie ulic, słupy z drutami po drugiej
    villageStreets(v).forEach((s, si) => {
      let run = si ? 20 : 8;
      let k = si;
      for (let i = 1; i < s.length; i++) {
        const [ax, az] = s[i - 1], [bx, bz] = s[i];
        const len = Math.hypot(bx - ax, bz - az), tx = (bx - ax) / len, tz = (bz - az) / len;
        for (; run < len; run += 17) {
          const lamp = k++ % 2 === 0, off = lamp ? 4.4 : -5.2;
          const lx = ax + tx * run - tz * off, lz = az + tz * run + tx * off;
          if (!villageFree(v, lx, lz, 1) || Math.hypot(lx, lz) > 124) continue;
          const px = x + lx, pz = z + lz, py = h(px, pz);
          if (lamp) {
            this.lamp(px, pz, py, true);
            continue;
          }
          this.cyl(px, py, pz, 0.13, 7, 0x6b5138);
          this.box(px, py + 6.4, pz, 0.1, 0.12, 1.5, 0x5a4530, Math.atan2(-tz, tx));
          this.solid(px, pz, 0.3, 0.3);
        }
        run -= len;
      }
    });
  }

  /** Zagroda: dom frontem do ulicy, sztachety z furtką, sad, warzywnik, drewutnia, a co drugie stodoła w głębi. */
  private homestead(v: VillagePlan, lot: VillageLot, h: (x: number, z: number) => number): void {
    const { nx, nz, k } = lot;
    const tx = nz, tz = -nx;
    const flat = Math.atan2(-tz, tx), front = Math.atan2(-nx, -nz);
    /** `a` wzdłuż ulicy, `b` w głąb działki od osi ulicy; `null` = to już nie nasza ziemia */
    const at = (a: number, b: number, r = 0.2): [number, number] | null => {
      const lx = lot.sx + tx * a + nx * b, lz = lot.sz + tz * a + nz * b;
      if (Math.hypot(lx, lz) > 130 - r || !villageFree(v, lx, lz, r, lot)) return null;
      const own = Math.hypot(lx - lot.x, lz - lot.z);
      if (villageLots(v).some((o) => o !== lot && Math.hypot(o.x - lx, o.z - lz) < own - 2.5)) return null;
      return [v.x + lx, v.z + lz];
    };
    const deep = 17 + this.rnd() * 2.2;
    const home = at((this.rnd() - 0.5) * 2, deep, 0) ?? [v.x + lot.x, v.z + lot.z];
    const [px, pz] = home;
    const roll = this.rnd(), brick = roll < 0.34;
    const walls = [0xf3ead2, 0xe6d3b0, 0xdfe5dc, 0xf0dcc8, 0xd9dde2, 0xe9e0b8];
    // drewno zostaje w swoim kolorze, tynk „kostki” bierze jeden z pasteli
    const tone = 0.88 + this.rnd() * 0.14;
    const paintWall = brick ? walls[Math.floor(this.rnd() * walls.length)] : new THREE.Color(tone, tone * (0.95 + this.rnd() * 0.05), tone * 0.95).getHex();
    this.put(brick ? 'kostka' : 'chata', px, h(px, pz), pz, 1, 1, 1, paintWall, front);
    this.solidAlong(px, pz, tx, tz, brick ? 4.8 : 5.4, brick ? 4.6 : 3.7);

    const paintHex = [0xe8e2d2, 0x5f7f5a, 0x8a6a44, 0xb9c4c6][Math.floor(this.rnd() * 4)];
    // front z przerwą na furtkę, po jednym boku płot sięga za dom
    for (const i of [-3, -2, -1, 1, 2, 3]) {
      const p = at(i * 3.05, 6.6, 1.4);
      if (!p) continue;
      this.put('plot', p[0], h(p[0], p[1]) - 0.04, p[1], 1, 1, 1, paintHex, flat);
      this.solidAlong(p[0], p[1], tx, tz, 1.5, 0.1);
    }
    for (let i = 0; i < 9; i++) {
      const p = at(10.8, 8.1 + i * 3.05, 1.2);
      if (!p) continue;
      this.put('plot', p[0], h(p[0], p[1]) - 0.04, p[1], 1, 1, 1, paintHex, flat + Math.PI / 2);
      this.solidAlong(p[0], p[1], nx, nz, 1.5, 0.1);
    }
    for (let i = 0; i < 4; i++) {
      const p = at(-8 + (i % 2) * 6 + this.rnd() * 2, deep + 11 + Math.floor(i / 2) * 6 + this.rnd() * 2, 2.2);
      if (p) this.tree('oak', p[0], h(p[0], p[1]), p[1], 0.42 + this.rnd() * 0.16);
    }
    // warzywnik: grządki kapusty i pomidorów przy palikach
    if (at(6.5, deep + 13.5, 3.6)) for (let r = 0; r < 4; r++) {
      const bed = at(6.5, deep + 11.5 + r * 1.35)!;
      if (!bed) continue;
      this.put('deco', bed[0], h(bed[0], bed[1]) - 0.02, bed[1], 6.4, 0.16, 0.85, 0x4f3a28, flat);
      for (let i = 0; i < 9; i++) {
        const o = -2.8 + i * 0.7, gx = bed[0] + tx * o, gz = bed[1] + tz * o, tall = r === 3;
        this.put('bush', gx, h(gx, gz) + 0.05, gz, tall ? 0.26 : 0.3, tall ? 0.95 : 0.34, tall ? 0.26 : 0.3, [0xbfe08a, 0x9fd0a0, 0xd8f090, 0xa8c878][r], i);
      }
    }
    const barn = k % 2 ? null : at(-1, deep + 26, 7.6);
    if (barn) {
      this.put('stodola', barn[0], h(barn[0], barn[1]) - 0.1, barn[1], 1, 1, 1, 0xf4ece0, front);
      this.solidAlong(barn[0], barn[1], tx, tz, 6.6, 3.9);
    } else {
      // drewutnia i kurnik
      const shed = at(8.4, deep + 3, 1.9);
      if (shed) {
        const [bx, bz] = shed, by = h(bx, bz);
        this.box(bx, by, bz, 3, 2, 2.4, 0x7b6248, flat);
        this.put('gable', bx, by + 2, bz, 3.5, 0.9, 3, 0x6b6a62, flat);
        this.solidAlong(bx, bz, tx, tz, 1.5, 1.2);
        for (let i = 0; i < 9; i++) {
          const o = -1.9, q = -0.5 + (i % 3) * 0.33;
          this.put('cyl', bx + tx * o + nx * q, by + Math.floor(i / 3) * 0.3, bz + tz * o + nz * q, 0.3, 0.28, 0.3, 0xb08a5a);
        }
      }
    }
    // ścieżka od furtki do drzwi
    for (let b = 4; b < deep - 5; b += 0.9) {
      const p = at((this.rnd() - 0.5) * 0.2, b, 0);
      if (p) this.put('deco', p[0], h(p[0], p[1]) - 0.02, p[1], 0.85, 0.07, 0.62, 0x9a948a, flat + (this.rnd() - 0.5) * 0.3);
    }
  }

  private dirtRoadDistance(x: number, z: number): number {
    const kx = Math.round((x - 300) / 1000);
    const kz = Math.round((z - 700) / 1500);
    return Math.min(
      Math.abs(x - (kx * 1000 + 300 + 70 * Math.sin(z / 310 + kx))),
      Math.abs(z - (kz * 1500 + 700 + 80 * Math.sin(x / 410 + kz))),
    );
  }

  /** Proste drogi polne co 1 km i pojedyncze słupki — nic z tego nie koliduje. Miedze maluje shader pól. */
  private fields(): void {
    const p = Math.max(this.x0, FARM.x0);
    const q = Math.min(this.x1, FARM.x1);
    const a = Math.max(this.z0, FARM.z0);
    const b = Math.min(this.z1, FARM.z1);
    if (q <= p || b <= a) return;
    const h = (x: number, z: number): number => { const y = meshHeight(x, z); return landDeck(x, z, y) ?? y; };
    for (let z = Math.ceil(a / 1000) * 1000; z < b || (z === b && b === FARM.z1); z += 1000) {
      // nad strumieniem droga idzie nasypem z przepustem, ta równoległa do rzeki urywa się przed brzegiem; przez wodę prowadzą tylko mosty z północy na południe
      for (let x = p; x < q; x += 20) if (roadEdge(x, z) < 0 && roadEdge(Math.min(q, x + 20), z) < 0) this.surf.ribbon(x, z, Math.min(q, x + 20), z, FARM_TRACK_HALF, 0x93805c, 0.14, h, 0, 20);
      for (let x = p + 20; x < q; x += 60) if (waterEdge(x, z + 4) > 3 && roadEdge(x, z + 4) > 1) this.put('deco', x, h(x, z + 4), z + 4, 0.14, 1.1, 0.14, 0x6b5138);
    }
    const road = farmTrack(Math.floor(this.x0 / 1000));
    if (road >= p && road < q) this.surf.ribbon(road, a, road, b, FARM_TRACK_HALF, 0x93805c, 0.15, h, 0, a < FARM_BRIDGES.maxZ && b > FARM_BRIDGES.minZ ? 5 : 20);
  }

  private farmBase(x: number, z: number): void {
    const y = meshHeight(x, z);
    const h = (px: number, pz: number): number => meshHeight(px, pz);
    // zjazd z obwodnicy prosto przez podwórze w pola
    this.surf.ribbon(x, CAPITAL_RING.maxZ + 11, x, FARM.z0 + 20, 3.4, 0x93805c, 0.22, h);
    // podwórze: żwir, a pod silosami, stodołą i maszynami beton; budynki stawia farmstead.ts
    const pad = (x0: number, x1: number, z0: number, z1: number, lift: number, hex: number): void => {
      for (let px = x0; px < x1; px += 8) for (let pz = z0; pz < z1; pz += 8) {
        const ex = Math.min(x1, px + 8), ez = Math.min(z1, pz + 8);
        const at = (vx: number, vz: number): number[] => [vx, h(vx, vz) + lift, vz];
        this.surf.quad(at(px, pz), at(px, ez), at(ex, ez), at(ex, pz), hex);
      }
    };
    pad(x - 38, x + 38, z - 23, z + 23, 0.07, 0x6f695c);
    pad(x - 37, x - 4.5, z - 19, z - 4, 0.11, 0x8a8478);
    pad(x + 11, x + 37, z - 1.4, z + 17.5, 0.11, 0x8a8478);
    this.sign(['GOSPODARSTWO ROLNE', '„ZŁOTY KŁOS”'], x - 12, y + 3.6, z + 23.4, 9, 2.3, 0, '#2f4a24', '#ffe9a8');
    for (const s of [-4.6, 4.6]) {
      this.box(x - 12 + s * 0.8, y, z + 23.3, 0.22, 4.6, 0.15, 0x6b5138);
      this.solid(x - 12 + s * 0.8, z + 23.3, 0.3, 0.3);
    }
    this.lamp(x - 36, z + 20, y);
    this.lamp(x + 36, z + 20, y);
  }

  private wilderness(): void {
    const C = CAPITAL_CITY_BOUNDS;
    const R = CAPITAL_RING;
    const inCityRing = (x: number, z: number): boolean => x > R.minX - 24 && x < R.maxX + 24 && z > R.minZ - 24 && z < R.maxZ + 24;
    const inCity = (x: number, z: number): boolean => x > C.minX && x < C.maxX && z > C.minZ && z < C.maxZ;
    // polne drogi (w kawałkach po 10 m, z pominięciem miasta i stref); przy moście wchodzą na nasyp
    const h = (x: number, z: number): number => { const y = meshHeight(x, z); return landDeck(x, z, y) ?? y; };
    // koleiny kończą się na skraju asfaltu, zamiast leżeć w poprzek szosy
    const open = (x: number, z: number): boolean =>
      x >= coastX(z) + 130 && !inRect(x, z, FARM) && !inCityRing(x, z) && this.free(x, z, -3.6) && waterEdge(x, z) >= 3 && !onRoadway(x, z, -3.6);
    const dirt = (ax: number, az: number, ex: number, ez: number): void => {
      if (open(ax, az) && open((ax + ex) / 2, (az + ez) / 2) && open(ex, ez)) {
        this.surf.ribbon(ax, az, ex, ez, 2.3, 0x8a775a, 0.25, h);
        return;
      }
      // przy skrzyżowaniu, strefie albo wodzie: krótkie odcinki aż do krawędzi, bez kilkumetrowej przerwy
      for (let i = 0; i < 5; i++) {
        const p = i / 5, q = (i + 1) / 5, x = ax + (ex - ax) * p, z = az + (ez - az) * p, u = ax + (ex - ax) * q, v = az + (ez - az) * q;
        if (open((x + u) / 2, (z + v) / 2)) this.surf.ribbon(x, z, u, v, 2.3, 0x8a775a, 0.25, h);
      }
    };
    for (let k = Math.floor((this.x0 - 370) / 1000); k <= Math.ceil((this.x1 - 230) / 1000); k++) {
      const fx = (z: number): number => k * 1000 + 300 + 70 * Math.sin(z / 310 + k);
      for (let z = this.z0; z < this.z1; z += 10) if (fx(z) >= this.x0 && fx(z) < this.x1) dirt(fx(z), z, fx(z + 10), z + 10);
    }
    for (let k = Math.floor((this.z0 - 780) / 1500); k <= Math.ceil((this.z1 - 620) / 1500); k++) {
      const fz = (x: number): number => k * 1500 + 700 + 80 * Math.sin(x / 410 + k);
      for (let x = this.x0; x < this.x1; x += 10) if (fz(x) >= this.z0 && fz(x) < this.z1) dirt(x, fz(x), x + 10, fz(x + 10));
    }
    this.fields();
    if (this.x0 >= FARM.x0 && this.x1 <= FARM.x1 && this.z0 >= FARM.z0 && this.z1 <= FARM.z1) return;
    // drzewa, krzewy i głazy poza miastem sadzi LandscapeBuilder
    // solne wychodnie na polanach
    if (this.rnd() < 0.35) {
      const x = this.x0 + 60 + this.rnd() * 380;
      const z = this.z0 + 60 + this.rnd() * 380;
      if (!inCityRing(x, z) && !inRect(x, z, FARM) && this.free(x, z, 6) && roadEdge(x, z) > 5) {
        this.saltCluster(x, meshHeight(x, z), z, 2.2 + this.rnd() * 2);
        this.solid(x, z, 3, 3);
      }
    }
  }

  /** Droga Nadmorska: asfalt od obwodnicy do parkingu kurortu. */
  private seaRoad(): void {
    if (this.z1 < 2300 || this.z0 > 2600) return;
    const x0 = Math.max(this.x0, SEA_ROAD[SEA_ROAD.length - 1][0]);
    const x1 = Math.min(this.x1, SEA_ROAD[0][0]);
    const h = (x: number, z: number): number => meshHeight(x, z);
    for (let x = x0; x < x1; x += 10) {
      const e = Math.min(x + 10, x1);
      const az = seaRoadZ(x);
      const ez = seaRoadZ(e);
      this.surf.ribbon(x, az, e, ez, 5.4, 0x6f695c, 0.22, h);
      this.surf.ribbon(x, az, e, ez, 4.1, 0x3a3937, 0.29, h);
      for (const off of [-3.7, 3.7]) this.marks.ribbon(x, az, e, ez, 0.1, 0xe4e0d0, 0.33, h, off);
      if (Math.round(x / 10) % 2 === 0) this.marks.ribbon(x, az, e, ez, 0.1, 0xe4e0d0, 0.33, h);
      // słupki drogowe
      if (Math.round(x / 10) % 5 === 0) {
        for (const s of [-6.2, 6.2]) if (nearRoadDistance(x, az + s).d > 7) this.put('deco', x, h(x, az + s), az + s, 0.16, 1, 0.16, 0xe9e4d6);
      }
    }
    for (const sx of [1300, -3600, -8200]) {
      const z = seaRoadZ(sx) - 8;
      if (!this.here(sx, z)) continue;
      const y = meshHeight(sx, z);
      for (const k of [-2, 2]) this.box(sx, y, z + k, 0.16, 2.6, 0.16, 0x9a9d98);
      // tablica zwrócona na wschód — czyta ją jadący nad morze
      this.sign(['KURORT „SŁONE PIASKI”', `${Math.round((sx + 10450) / 1000)} km · plaża i molo`], sx, y + 3.2, z, 5.6, 1.5, Math.PI / 2, '#1d4a7a', '#fbf4dc');
    }
  }

  // ── złożenie ──

  /** Kafel powstaje porcjami (`yield`), żeby nie zatrzymywać klatki. */
  *build(): Generator<void, Chunk, void> {
    const R = CAPITAL_RING;
    const chunk = this.chunk;
    if (this.x1 <= -HALF || this.x0 >= HALF || this.z1 <= -HALF || this.z0 >= HALF) return chunk;
    yield* this.terrain();
    yield;
    for (const s of CAPITAL_FOREST_CABINS) if (this.here(s.x, s.z)) this.cabin(s.x, s.z);
    for (const v of VILLAGES) if (this.here(v.x, v.z)) this.village(v);
    this.services();
    this.landmarks();
    yield;
    const city = this.x1 > R.minX && this.x0 < R.maxX && this.z1 > R.minZ && this.z0 < R.maxZ;
    if (city) {
      this.river();
      yield;
      this.parks();
      yield;
      for (const dx of [0, 250]) {
        for (const dz of [0, 250]) {
          this.block(this.x0 + dx, this.z0 + dz);
          yield;
        }
      }
    }
    this.streetside();
    this.seaRoad();
    yield;
    if (!(this.x0 >= R.minX && this.x1 <= R.maxX && this.z0 >= R.minZ && this.z1 <= R.maxZ)) this.wilderness();
    yield;
    yield* this.flush();
    return chunk;
  }

  private *flush(): Generator<void, void, void> {
    const chunk = this.chunk;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const euler = new THREE.Euler();
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();
    const c = new THREE.Color();
    for (const [name, list] of this.buckets) {
      const kind = this.a.kinds[name];
      const im = new THREE.InstancedMesh(kind.geo, kind.mat, list.length);
      for (let i = 0; i < list.length; i++) {
        const it = list[i];
        m.compose(p.set(it.x, it.y, it.z), it.pitch === undefined ? q.setFromAxisAngle(up, it.ry) : q.setFromEuler(euler.set(it.pitch, it.ry, it.roll!, 'YXZ')), s.set(it.sx, it.sy, it.sz));
        im.setMatrixAt(i, m);
        im.setColorAt(i, c.set(it.color));
      }
      im.computeBoundingSphere();
      im.castShadow = kind.cast;
      im.receiveShadow = true;
      im.matrixAutoUpdate = false;
      chunk.group.add(im);
      chunk.instanced.push(im);
      if (DETAIL_KINDS.has(name)) chunk.details.push(im);
      if (kind.far) {
        const low = carDistance(im, kind.far);
        chunk.group.add(low);
        chunk.instanced.push(low);
      }
      if (list.length > 60) yield;
    }
    // od tego miejsca bez przerw: drzewa i tłum rejestrują się we wspólnych zestawach
    if (this.trees.length) {
      chunk.wood = treeKit().wood(this.trees);
      chunk.group.add(chunk.wood.group);
    }
    if (chunk.walkers.length) {
      const crowd = createCrowd(chunk.walkers.length);
      for (const w of chunk.walkers) {
        // wygląd z hasha, żeby nie przesuwać losowania reszty chunku
        const look = cityLook(makeRng(Math.floor(hash2(chunk.cx * 977 + w.i, chunk.cz, 77) * 4294967296)));
        crowd.dress(w.i, look, CROWD_WALK, w.phase * 6.283, w.speed * 4.5);
        crowd.place(w.i, w.x0, w.y, w.z0, 0);
      }
      crowd.commit();
      crowd.setBounds((this.x0 + this.x1) / 2, cityY((this.x0 + this.x1) / 2, (this.z0 + this.z1) / 2), (this.z0 + this.z1) / 2, 660);
      chunk.people = crowd;
      chunk.group.add(crowd.group);
      chunk.details.push(crowd.group);
    }
    for (const [surface, mat] of [[this.surf, this.a.surface], [this.marks, this.a.marking], [this.wet, this.a.water]] as const) {
      const mesh = surface.build(mat);
      if (!mesh) continue;
      chunk.own.push(mesh.geometry);
      chunk.group.add(mesh);
    }
    if (this.pools.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(this.pools, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(this.poolUv, 2));
      g.computeBoundingSphere();
      const mesh = new THREE.Mesh(g, this.a.lampPool);
      mesh.matrixAutoUpdate = false;
      mesh.renderOrder = 2;
      chunk.own.push(g);
      chunk.group.add(mesh);
      chunk.details.push(mesh);
    }
    for (const [list, mat] of [[this.lamps, this.a.lampPoints], [this.glints, this.a.glintPoints]] as const) {
      if (!list.length) continue;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(list, 3));
      g.computeBoundingSphere();
      const points = new THREE.Points(g, mat);
      points.renderOrder = 3;
      chunk.own.push(g);
      chunk.group.add(points);
    }
  }
}

// ─────────────────────────────────────────────────────────────────────────────
//  Elementy stałe: łączniki z A-47, jeziora, maszt
// ─────────────────────────────────────────────────────────────────────────────

/** Jezdnie łączników leżą na profilu terenu (w pasie autostrady — na jej skarpach). */
function buildLinks(a: Assets): THREE.Mesh[] {
  const asphalt = new Surface();
  const lines = new Surface();
  const profile = linkProfiles();
  profile.forEach((p) => {
    for (let i = 3; i < p.length; i += 3) {
      const ax = p[i - 3], az = p[i - 2], ex = p[i], ez = p[i + 1];
      const h = (x: number, z: number): number => surfaceHeight(x, z);
      asphalt.ribbon(ax, az, ex, ez, 6.4, 0x6f695c, 0.3, h);
      asphalt.ribbon(ax, az, ex, ez, 5, 0x3a3937, 0.38, h);
      for (const off of [-4.5, 4.5]) lines.ribbon(ax, az, ex, ez, 0.1, 0xe4e0d0, 0.42, h, off);
      if (i % 9 === 0) lines.ribbon(ax, az, ex, ez, 0.1, 0xe4e0d0, 0.42, h);
      // załamanie trasy: klin między taśmami dwóch odcinków
      if (i + 3 < p.length) {
        const turn = (ex - ax) * (p[i + 4] - ez) - (ez - az) * (p[i + 3] - ex);
        const side = turn > 0 ? 1 : -1, l0 = Math.hypot(ex - ax, ez - az) || 1, l1 = Math.hypot(p[i + 3] - ex, p[i + 4] - ez) || 1;
        for (const [half, hex, lift] of [[6.4, 0x6f695c, 0.3], [5, 0x3a3937, 0.38]] as const) {
          const at = (nx: number, nz: number): number[] => [ex + nx * half * side, h(ex + nx * half * side, ez + nz * half * side) + lift, ez + nz * half * side];
          const q0 = at((ez - az) / l0, -(ex - ax) / l0), q1 = at((p[i + 4] - ez) / l1, -(p[i + 3] - ex) / l1), mid = [ex, h(ex, ez) + lift, ez];
          if (side > 0) asphalt.tri(mid, q1, q0, hex);
          else asphalt.tri(mid, q0, q1, hex);
        }
      }
    }
  });
  return [asphalt.build(a.surface)!, lines.build(a.marking)!];
}

/** Zdejmuje kolizje bariery i drzew autostrady tam, gdzie wchodzą na łączniki. */
function openHighwayJunctions(collision: CollisionWorld): void {
  const count = collision.shapes.length;
  for (let i = 0; i < count; i++) {
    const s = collision.shapes[i];
    if (!(s.mask & GROUND) || s.x < -240 || s.x > 260 || s.z < -2630 || s.z > -1410) continue;
    if (s.round) {
      // sosny i głazy na skarpie
      if (s.hx < 2.7 && linkDistance(s.x, s.z) < 5.5 + s.hx) s.mask = 0;
    } else if (Math.abs(s.x - 18.2) < 0.02 && Math.abs(s.hx - 0.18) < 0.001 && s.maxZ > -1509 && s.minZ < -1491) {
      // wschodnia bariera A-47 przy MOP: wycinamy bramę szeroką na 18 m
      s.mask = 0;
      for (const [z0, z1] of [[s.minZ, -1509], [-1491, s.maxZ]]) {
        if (z1 - z0 > 0.2) collision.addBox(s.x, (z0 + z1) / 2, 1, 0, 0.18, (z1 - z0) / 2, GROUND);
      }
    }
  }
}

// ─────────────────────────────────────────────────────────────────────────────
//  Całość
// ─────────────────────────────────────────────────────────────────────────────

const LIVE_RADIUS = 90;
const MAST = { x: 5135, z: -4225, h: 130 } as const;

export function buildCapitalWorld(collision: CollisionWorld): { group: THREE.Group; update(t: number, playerX: number, playerZ: number): void; dispose(): void } {
  const assets = makeAssets();
  const group = new THREE.Group();
  group.name = 'capital-world';
  const fixedGeos: THREE.BufferGeometry[] = [];
  const fixedShapes: Shape[] = [];

  openHighwayJunctions(collision);
  for (const mesh of buildLinks(assets)) {
    fixedGeos.push(mesh.geometry);
    group.add(mesh);
  }

  // jeziora: tafle stałe, widoczne z daleka
  const lakes: Array<{ mesh: THREE.Mesh; x: number; z: number; r: number }> = [];
  for (const l of WILD_LAKES) {
    const zalew = l.id === 'zalew';
    // za zaporą grunt opada pod lustro, więc tafla kończy się na jej koronie
    const geo = lakeGeometry(l.poly, lakeLevelOf(l, hills(l.x, l.z)) + 0.12, l.r > 300 ? 14 : 9, 46, zalew ? (x) => x > -4640 : undefined);
    fixedGeos.push(geo);
    const mesh = new THREE.Mesh(geo, l.id === 'turkus' ? quarryWater() : inlandWater());
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
    lakes.push({ mesh, x: l.x, z: l.z, r: l.r });
    // kolizja wody: pasy co 8 m przez wnętrze obrysu
    const zs = l.poly.map((p) => p[1]);
    for (let z = Math.min(...zs) + 4; z < Math.max(...zs); z += 8) {
      const cross: number[] = [];
      for (let i = 0, j = l.poly.length - 1; i < l.poly.length; j = i++) {
        const [ax, az] = l.poly[j];
        const [ex, ez] = l.poly[i];
        if (az > z !== ez > z) cross.push(ax + ((ex - ax) * (z - az)) / (ez - az));
      }
      cross.sort((p, q) => p - q);
      for (let i = 0; i + 1 < cross.length; i += 2) {
        // korona zapory jest jezdnią: woda zaczyna się dopiero za balustradą
        if (zalew) cross[i] = Math.max(cross[i], -4632);
        if (cross[i + 1] - cross[i] < 3) continue;
        collision.addAabb(cross[i] + 1, cross[i + 1] - 1, z - 4, z + 4, GROUND);
        fixedShapes.push(collision.shapes[collision.shapes.length - 1]);
      }
    }
  }

  // maszt Tajnej Podsłuchowni — punkt orientacyjny
  const mast = new THREE.Group();
  {
    const parts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 13; i++) {
      const y = i * 10;
      const half = 4 - i * 0.26;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) parts.push(bx(0.35, 10, 0.35, sx * half, y, sz * half, i % 2 ? 0xd9d6ca : 0x9c2f26));
      for (const s of [-1, 1]) {
        parts.push(bx(half * 2, 0.2, 0.2, 0, y + 9.8, s * half, 0x55595c), bx(0.2, 0.2, half * 2, s * half, y + 9.8, 0, 0x55595c));
      }
    }
    for (const y of [92, 108]) parts.push(paint(new THREE.CylinderGeometry(3, 3, 0.8, 12).rotateX(Math.PI / 2).translate(0, y, 2.6), 0xe6e2d5));
    const geo = merged(parts);
    fixedGeos.push(geo);
    mast.add(new THREE.Mesh(geo, assets.kinds.plot.mat));
    const beaconGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, MAST.h + 1, 0, 0, 70, 0], 3));
    fixedGeos.push(beaconGeo);
    mast.add(new THREE.Points(beaconGeo, assets.beaconPoints));
    mast.position.set(MAST.x, cityY(MAST.x, MAST.z), MAST.z);
    group.add(mast);
    collision.addBox(MAST.x, MAST.z, 1, 0, 4.2, 4.2, GROUND);
    fixedShapes.push(collision.shapes[collision.shapes.length - 1]);
  }

  const airport = buildAirport(collision);
  group.add(airport.group);
  const farmSpot = CAPITAL_SERVICE_SPOTS.find((s) => s.kind === 'farm_hq')!;
  const farmstead = buildFarmstead(collision, farmSpot.x, farmSpot.z);
  group.add(farmstead.group);
  const hillShops = buildHillShops(collision);
  group.add(hillShops.group);
  const villageSpots = buildVillageSpots(collision);
  group.add(villageSpots.group);
  const city = buildCityArchitecture();
  group.add(city.group);
  const landscape = buildLandscape(collision);
  group.add(landscape.group);

  const chunks = new Map<string, Chunk>();
  let centerKey = '';
  let lastX = Infinity;
  let lastZ = Infinity;
  let dirty = true;
  const owned = new Set<LiveBox>();

  const drop = (chunk: Chunk): void => {
    group.remove(chunk.group);
    chunk.people?.dispose();
    chunk.wood?.dispose();
    for (const im of chunk.instanced) im.dispose();
    for (const g of chunk.own) g.dispose();
    chunk.group.clear();
  };

  const setNear = (chunk: Chunk, near: boolean): void => {
    for (const o of chunk.details) o.visible = near;
  };

  let pcx = 0, pcz = 0;
  const loader = new TileLoader<Chunk>(
    (cx, cz) => new ChunkBuilder(assets, cx, cz).build(),
    (cx, cz, chunk) => {
      chunks.set(`${cx}:${cz}`, chunk);
      group.add(chunk.group);
      setNear(chunk, Math.max(Math.abs(cx - pcx), Math.abs(cz - pcz)) <= 1);
      dirty = true;
    },
  );

  const retarget = (): void => {
    for (const [key, chunk] of chunks) {
      if (Math.max(Math.abs(chunk.cx - pcx), Math.abs(chunk.cz - pcz)) <= RADIUS) continue;
      drop(chunk);
      chunks.delete(key);
      dirty = true;
    }
    loader.retarget(pcx, pcz, RADIUS, (key) => chunks.has(key));
    for (const chunk of chunks.values()) {
      const near = Math.max(Math.abs(chunk.cx - pcx), Math.abs(chunk.cz - pcz)) <= 1;
      setNear(chunk, near);
    }
  };

  const refreshCollision = (x: number, z: number): void => {
    const others = collision.live.filter((b) => !owned.has(b));
    owned.clear();
    for (const chunk of chunks.values()) {
      for (const b of chunk.boxes) {
        if (b.minX > x + LIVE_RADIUS || b.maxX < x - LIVE_RADIUS || b.minZ > z + LIVE_RADIUS || b.maxZ < z - LIVE_RADIUS) continue;
        owned.add(b);
      }
    }
    collision.live = [...others, ...owned];
  };

  const update = (t: number, playerX: number, playerZ: number): void => {
    pcx = Math.floor(playerX / CHUNK_SIZE);
    pcz = Math.floor(playerZ / CHUNK_SIZE);
    const key = `${pcx}:${pcz}`;
    const jumped = Math.abs(playerX - lastX) > 250 || Math.abs(playerZ - lastZ) > 250;
    if (key !== centerKey) {
      centerKey = key;
      retarget();
    }
    // po starcie i teleporcie od razu 3 × 3, potem porcjami w budżecie klatki
    loader.run(pcx, pcz, jumped, 4);
    if (dirty || jumped || Math.abs(playerX - lastX) > 15 || Math.abs(playerZ - lastZ) > 15) {
      refreshCollision(playerX, playerZ);
      lastX = playerX;
      lastZ = playerZ;
      dirty = false;
    }

    for (const chunk of chunks.values()) {
      if (!chunk.people || Math.abs(chunk.cx - pcx) > 1 || Math.abs(chunk.cz - pcz) > 1) continue;
      for (const w of chunk.walkers) {
        const len = Math.hypot(w.x1 - w.x0, w.z1 - w.z0);
        const cycle = ((t * w.speed) / (len * 2) + w.phase) % 1;
        const f = cycle < 0.5 ? cycle * 2 : 2 - cycle * 2;
        const heading = Math.atan2(w.x1 - w.x0, w.z1 - w.z0) + (cycle < 0.5 ? 0 : Math.PI);
        chunk.people.place(w.i, lerp(w.x0, w.x1, f), w.y, lerp(w.z0, w.z1, f), heading);
      }
      chunk.people.tick(t);
      chunk.people.commit();
    }

    airport.update(t, playerX, playerZ);
    farmstead.update(playerX, playerZ);
    hillShops.update(t, playerX, playerZ);
    villageSpots.update(t, playerX, playerZ);

    city.update(playerX, playerZ);
    landscape.update(t, playerX, playerZ);

    for (const l of lakes) l.mesh.visible = Math.hypot(playerX - l.x, playerZ - l.z) - l.r < 2000;
    mast.visible = Math.hypot(playerX - MAST.x, playerZ - MAST.z) < 2600;
    assets.beaconPoints.opacity = Math.sin(t * 2.6) > 0.2 ? 0.95 : 0.15;
    const lit = THREE.MathUtils.smoothstep(cityNight(), 0.3, 0.6);
    assets.lampPoints.opacity = 0.8 * lit;
    assets.lampPoints.visible = lit > 0.01;
    assets.lampPool.opacity = 0.3 * lit;
    assets.lampPool.visible = lit > 0.01;
    assets.bulb.color.setScalar(0.38 + 0.62 * lit);
    assets.glintPoints.opacity = 0.2 + 0.8 * Math.pow(Math.max(0, Math.sin(t * 2.1)), 6);
  };

  const dispose = (): void => {
    for (const chunk of chunks.values()) drop(chunk);
    chunks.clear();
    loader.clear();
    centerKey = '';
    collision.live = collision.live.filter((b) => !owned.has(b));
    owned.clear();
    airport.dispose();
    city.dispose();
    landscape.dispose();
    for (const s of fixedShapes) s.mask = 0;
    for (const g of fixedGeos) g.dispose();
    assets.dispose();
    group.clear();
    group.removeFromParent();
  };

  return { group, update, dispose };
}
