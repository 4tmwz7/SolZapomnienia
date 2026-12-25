/**
 * AmbientLife.ts — żywy świat zewnętrzny „Soli Zapomnienia” (PRL 1987).
 *
 * Dodaje do sceny zewnętrznej jedną grupę `group`:
 *   • 26 mieszkańców z rolami (`amb_0`…`amb_25`, spacerują po zamkniętych trasach, dają się zagadnąć):
 *       – 5 w Starym Przypławiu,
 *       – 8 w Nowym Brzegu,
 *       – 5 przy Zaporze 47 i Sanatorium „Brzezina”,
 *       – 4 przy Bazie R-47 i Obiekcie 04 (płaszcze techniczne / mundury),
 *       – 4 w Lustrzanym Mieście (powolny, cichy spacer),
 *   • 5 postaci specjalnych z `GUIDE_NPCS` ze wskaźnikiem 3D nad głową (sklep / informacja / transport),
 *   • 14 jeżdżących/pływających pojazdów PRL:
 *       – 3 autobusy PKS (Autosan H9) na trasach północnych i wschodniej,
 *       – 4 osobówki (Fiat 125p, Fiat 126p „Maluch”, Polonez) w klasycznych barwach,
 *       – 2 dostawczaki (Żuk + Nysa MO z migającą belką),
 *       – 2 ciężarówki (Star 266 z plandeką, Jelcz z workami soli) Nowy Brzeg ↔ Zapora ↔ Obiekt 04,
 *       – 1 ciągnik Ursus + 2 łodzie rybackie z bursztynowymi latarniami (gdy woda > 1.0),
 *   • 14 zaparkowanych aut PRL (Kino „Bałtyk”, Ratusz, Posterunek MO, Apteka, bloki,
 *     przystanek PKS, Sanatorium, Zapora 47, Baza R-47, Obiekt 04),
 *   • infrastruktura drogowa (3 draw calle: InstancedMesh + scalony mesh znaków):
 *       – biało-czerwone słupki U-1a po obu stronach szos (co ~24 u),
 *       – przerywana oś jezdni i pasy krawędziowe,
 *       – znaki drogowe PRL (ostrzegawcze, zakazu, informacyjne) i żółto-czarne drogowskazy.
 *
 * Optymalizacja (60 FPS):
 *   • distance culling 460 u od gracza (visible = false + pominięta aktualizacja),
 *   • zero PointLight — światła pojazdów to współdzielone MeshBasicMaterial,
 *   • każdy model scalony po materiałach z kolorem w wierzchołkach (`ModelBuilder`): postać to 5 draw calli,
 *     samochód 5–6 + koła; geometrie w cache współdzielą auta jeżdżące i zaparkowane, castShadow = false.
 */

import * as THREE from 'three';
import { parkOnSlope } from './uplands';
import { AMBIENT_BARKS, GUIDE_NPCS, type AmbientRole, type GuideNpcDef } from '../data/ambientDialogues';
import { WATER_HEIGHTS } from '../types/game';
import { getTerrainHeight, TERRAIN_CORRIDORS } from './Terrain';
import { boxesOverlap, detourLoop, GROUND, pushFromBox, pushFromCircle, type CollisionWorld, type RoutePoint, type Shape, WATER1, WATER2, WATER3 } from './Collision';
import {
  animatePersonIdle,
  animatePersonWalk,
  buildDetailedPerson,
  createDefaultPersonMaterials,
  disposePersonCache,
  updatePersonLod,
  walkPhaseStep,
  type DetailedPersonRig,
  type PersonGeoCache,
  type PersonMaterials,
} from './models/People';
import {
  buildDetailedVehicle,
  createDefaultVehicleMaterials,
  createVehicleCache,
  disposeVehicleCache,
  updateVehicleLod,
  type BuiltVehicle,
  type VehicleMaterials,
  type VehicleModelKind,
  type VehicleResourceCache,
} from './models/Vehicles';

/** Przesunięcie jadących aut w prawo od osi trasy — mijanka bez przenikania. */
const LANE_OFFSET = 1.75;
/** Pół cięciwy, z której liczony jest kierunek pasa; na nawrocie przesunięcie płynnie zanika. */
const LANE_CHORD = 3.5;
const WALKER_RADIUS = 0.38;

/** Gracz widziany przez świat ambientowy; Engine wypełnia to co klatkę. */
export interface AmbientActors {
  /** pieszo */
  foot: boolean;
  x: number;
  z: number;
  r: number;
  /** za kierownicą: prostokąt auta (środek, oś poprzeczna, połowy boków) i prędkość */
  car: boolean;
  cx: number;
  cz: number;
  ux: number;
  uz: number;
  hx: number;
  hz: number;
  vx: number;
  vz: number;
  /** w łodzi */
  boat: boolean;
  /** ktoś siedzi w aucie (pustemu po chwili przejeżdża się przez obrys, żeby nie stanąć na zawsze) */
  driven: boolean;
}

const CULL_DIST_SQ = 460 * 460;
const TWO_PI = Math.PI * 2;

function wrapAngle(a: number): number {
  a %= TWO_PI;
  if (a > Math.PI) a -= TWO_PI;
  if (a < -Math.PI) a += TWO_PI;
  return a;
}

function dampAngle(cur: number, target: number, lambda: number, dt: number): number {
  const d = wrapAngle(target - cur);
  return cur + d * (1 - Math.exp(-lambda * dt));
}

function makeRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ─────────────────────────────────────────────────────────────────────────────
//  Zamknięta trasa (łamana z parametrem długości łuku)
// ─────────────────────────────────────────────────────────────────────────────

type P2 = readonly [number, number];

function shadeHex(hex: number, k: number): number {
  return new THREE.Color(hex).multiplyScalar(k).getHex();
}

interface PathSample {
  x: number;
  z: number;
  tx: number;
  tz: number;
}

class LoopPath {
  readonly pts: readonly P2[];
  private readonly cum: number[];
  readonly total: number;

  constructor(pts: readonly P2[]) {
    this.pts = pts;
    const cum: number[] = [0];
    let total = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      total += Math.hypot(b[0] - a[0], b[1] - a[1]);
      cum.push(total);
    }
    this.cum = cum;
    this.total = total;
  }

  sample(s: number, out: PathSample): void {
    const total = this.total;
    if (total <= 1e-6) {
      out.x = this.pts[0][0];
      out.z = this.pts[0][1];
      out.tx = 0;
      out.tz = 1;
      return;
    }
    s = ((s % total) + total) % total;
    let lo = 0;
    let hi = this.pts.length;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (this.cum[mid] <= s) lo = mid;
      else hi = mid;
    }
    const a = this.pts[lo];
    const b = this.pts[(lo + 1) % this.pts.length];
    const segLen = this.cum[lo + 1] - this.cum[lo];
    const t = segLen > 1e-6 ? (s - this.cum[lo]) / segLen : 0;
    out.x = a[0] + (b[0] - a[0]) * t;
    out.z = a[1] + (b[1] - a[1]) * t;
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const l = Math.hypot(dx, dz) || 1;
    out.tx = dx / l;
    out.tz = dz / l;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
//  Trasy spacerowe mieszkańców
// ─────────────────────────────────────────────────────────────────────────────

interface NpcRouteDef {
  region: 'stary' | 'nowy' | 'zapora' | 'baza' | 'widmo';
  pts: readonly P2[];
  count: number;
  speedMin: number;
  speedMax: number;
}

const NPC_ROUTES: readonly NpcRouteDef[] = [
  // ── Stary Przypław (5 osób) ────────────────────────────────────────────────
  { region: 'stary', count: 1, speedMin: 1.25, speedMax: 1.4, pts: [[-16, -330], [-4, -336], [8, -332], [12, -322], [2, -313], [-10, -311], [-22, -317], [-24, -325]] },
  { region: 'stary', count: 1, speedMin: 1.2, speedMax: 1.35, pts: [[-25, -297], [-10, -302], [4, -310], [18, -316], [10, -326], [-6, -330], [-20, -318], [-27, -305]] },
  { region: 'stary', count: 1, speedMin: 1.15, speedMax: 1.3, pts: [[-13, -298], [-24, -297], [-40, -299], [-62, -306], [-50, -313], [-30, -308], [-14, -303]] },
  { region: 'stary', count: 1, speedMin: 1.3, speedMax: 1.45, pts: [[10, -316], [24, -310], [34, -300], [24, -291], [10, -296], [0, -304], [2, -311]] },
  { region: 'stary', count: 1, speedMin: 1.2, speedMax: 1.35, pts: [[0, -321], [26, -311], [52, -303], [70, -300], [60, -312], [36, -318], [10, -324]] },

  // ── Nowy Brzeg (8 osób) ────────────────────────────────────────────────────
  { region: 'nowy', count: 1, speedMin: 1.35, speedMax: 1.5, pts: [[240, -264], [247, -266.5], [254, -267], [258, -264.5], [255, -262.8], [246, -263]] },
  { region: 'nowy', count: 1, speedMin: 1.3, speedMax: 1.45, pts: [[238, -262], [244, -266], [252, -267.5], [259, -264], [256, -262], [248, -262.5], [240, -260.5]] },
  { region: 'nowy', count: 1, speedMin: 1.25, speedMax: 1.4, pts: [[140, -282], [164, -279], [192, -274], [218, -267], [238, -261], [220, -264], [192, -271], [164, -276], [140, -279]] },
  { region: 'nowy', count: 1, speedMin: 1.35, speedMax: 1.5, pts: [[256, -244], [264, -243], [274, -243], [288, -248], [286, -238], [274, -234], [262, -236], [254, -238]] },
  { region: 'nowy', count: 1, speedMin: 1.2, speedMax: 1.35, pts: [[236, -266], [244, -267], [256, -267], [266, -266], [272, -262], [264, -262.5], [252, -263], [240, -263.5]] },
  { region: 'nowy', count: 1, speedMin: 1.3, speedMax: 1.45, pts: [[296, -246], [306, -250], [310, -256], [306, -262], [296, -262], [290, -254]] },
  { region: 'nowy', count: 1, speedMin: 1.4, speedMax: 1.55, pts: [[248, -230], [258, -224], [264, -216], [271, -210], [268, -205], [256, -209], [246, -220]] },
  { region: 'nowy', count: 1, speedMin: 1.3, speedMax: 1.45, pts: [[240, -262], [255, -256], [274, -250], [270, -244], [254, -250], [238, -258]] },

  // ── Zapora 47 & Sanatorium „Brzezina” (5 osób) ─────────────────────────────
  { region: 'zapora', count: 1, speedMin: 1.2, speedMax: 1.35, pts: [[-328, -482], [-310, -490], [-284, -488], [-270, -474], [-286, -462], [-312, -460], [-334, -468]] },
  { region: 'zapora', count: 1, speedMin: 1.15, speedMax: 1.3, pts: [[56, -536], [42, -547], [20, -552], [-6, -554], [-6, -546], [20, -544], [42, -540], [56, -528]] },
  { region: 'zapora', count: 1, speedMin: 1.25, speedMax: 1.4, pts: [[-82, -322], [-100, -344], [-120, -367], [-142, -388], [-140, -396], [-116, -374], [-96, -350], [-78, -328]] },
  { region: 'zapora', count: 1, speedMin: 1.2, speedMax: 1.35, pts: [[-304, -466], [-344, -462], [-386, -470], [-420, -488], [-410, -498], [-380, -480], [-340, -472], [-302, -474]] },
  { region: 'zapora', count: 1, speedMin: 1.2, speedMax: 1.35, pts: [[-318, -464], [-300, -458], [-280, -460], [-266, -470], [-278, -480], [-298, -482], [-316, -474]] },

  // ── Baza R-47 & Obiekt 04 (4 osoby — płaszcze techniczne / mundury) ────────
  { region: 'baza', count: 1, speedMin: 1.3, speedMax: 1.45, pts: [[492, -452], [500, -466], [520, -472], [538, -462], [540, -442], [524, -424], [502, -428]] },
  { region: 'baza', count: 1, speedMin: 1.25, speedMax: 1.4, pts: [[462, -394], [484, -410], [500, -421], [510, -428], [506, -438], [496, -428], [478, -416], [456, -400]] },
  { region: 'baza', count: 1, speedMin: 1.2, speedMax: 1.35, pts: [[-980, -872], [-968, -885], [-948, -888], [-928, -876], [-926, -858], [-942, -844], [-966, -844], [-982, -856]] },
  { region: 'baza', count: 1, speedMin: 1.25, speedMax: 1.4, pts: [[-880, -794], [-900, -806], [-920, -818], [-936, -828], [-930, -840], [-912, -830], [-892, -818], [-874, -806]] },

  // ── Lustrzane Miasto (4 osoby — powolny, cichy spacer) ─────────────────────
  { region: 'widmo', count: 1, speedMin: 0.62, speedMax: 0.74, pts: [[950, -820], [960, -804], [980, -798], [1000, -804], [1010, -820], [1000, -836], [980, -842], [960, -836]] },
  { region: 'widmo', count: 1, speedMin: 0.58, speedMax: 0.7, pts: [[930, -840], [946, -856], [968, -860], [988, -850], [986, -832], [966, -824], [944, -828], [928, -834]] },
  { region: 'widmo', count: 1, speedMin: 0.62, speedMax: 0.72, pts: [[990, -790], [1010, -780], [1028, -792], [1030, -812], [1014, -824], [996, -816], [984, -800]] },
  { region: 'widmo', count: 1, speedMin: 0.55, speedMax: 0.68, pts: [[920, -800], [938, -788], [958, -780], [976, -776], [984, -790], [966, -796], [944, -800], [926, -808]] },
];

// ─────────────────────────────────────────────────────────────────────────────
//  Trasy pojazdów
// ─────────────────────────────────────────────────────────────────────────────

/** Północna szosa: Stary Przypław → Nowy Brzeg → Zapora 47 → Sanatorium (pętla z nawrotami). */
const BUS_ROUTE: readonly P2[] = [
  [-8, -322], [4, -316.4], [26, -310], [52, -303], [80, -296], [108, -289], [136, -284], [164, -279], [192, -275.3], [204, -275.4], [218, -272.8], [230, -268.8], [240, -263.4], [246, -265.2], [266, -265.4], [270, -266.3], [276, -266.3], [283, -258], [282, -250],
  // nawrót na skraju Nowego Brzegu
  [286, -248], [290, -242], [282, -240], [280, -247],
  [283, -258], [276, -266.3], [270, -266.3], [266, -265.4], [246, -265.2], [240, -263.4], [230, -268.8], [218, -272.8], [204, -275.4], [192, -275.3], [164, -279], [136, -284], [108, -289], [80, -296], [52, -303], [26, -310],
  // podjazd na Zaporę 47
  [31, -322], [33, -338], [32, -356], [28, -378], [24, -405], [24, -430], [30, -455], [42, -478], [55, -500], [62, -520], [56, -538], [42, -547.6], [20, -554],
  // nawrót na koronie zapory
  [11, -554], [8, -551], [11, -548], [20, -547],
  [42, -547.6], [56, -538], [62, -520], [55, -500], [42, -478], [30, -455], [24, -430], [24, -405], [28, -378], [32, -356], [33, -338], [31, -322], [26, -310], [10, -298], [-5, -296.5],
  // droga do Sanatorium
  [-13, -300], [-24, -299.6], [-40, -298], [-62, -306], [-82, -322], [-100, -344], [-120, -367], [-142, -388], [-168, -408], [-196, -425], [-222, -438], [-248, -448], [-270, -456], [-281, -461.5], [-293, -461],
  // nawrót przed gmachem Sanatorium
  [-302, -454], [-308, -462], [-300, -470],
  [-272, -455], [-248, -448], [-222, -438], [-196, -425], [-168, -408], [-142, -388], [-120, -367], [-100, -344], [-82, -322], [-62, -306], [-40, -298], [-24, -299.6], [-13, -300], [-8, -312],
];

const FIAT_ROUTE: readonly P2[] = [
  [240, -263.4], [246, -265.2], [266, -265.4], [270, -266.3], [276, -266.3], [283, -258], [282, -250], [287, -258], [288.5, -268], [288, -278], [306, -284], [330, -292], [352, -304], [374, -321], [396, -340], [408, -352],
  [392, -360], [370, -342], [350, -320], [326, -298], [302, -290], [282, -282], [270, -264], [252, -256], [236, -258],
];

const ZUK_ROUTE: readonly P2[] = [
  [282, -250], [286, -258], [292, -276], [288, -290], [270, -296], [250, -288], [236, -274], [232, -258], [240, -246], [256, -240], [270, -242], [278, -246],
];

const NYSA_ROUTE: readonly P2[] = [
  [282, -250], [283, -258], [276, -266.3], [270, -266.3], [266, -265.4], [246, -265.2], [240, -263.4], [230, -268.8], [218, -272.8], [204, -275.4], [192, -275.3], [164, -279], [136, -284], [108, -289], [80, -296], [52, -303], [26, -310], [4, -316.4], [-8, -322],
  // nawrót przed punktem startu gry, żeby auto nie stawało przy graczu
  [-3, -327], [4, -328], [28, -318], [56, -310], [84, -303], [112, -296], [140, -290], [168, -285], [196, -280], [222, -274], [246, -266], [270, -256],
  [286, -250], [284, -240], [272, -236], [262, -244], [280, -247],
];

const TRACTOR_ROUTE: readonly P2[] = [
  [-304, -466], [-344, -462], [-386, -470], [-432, -492], [-444, -500], [-440, -512], [-426, -506], [-380, -484], [-338, -476], [-300, -478], [-292, -470],
];

/** Łódź rybacka nr 1 — otwarte jezioro na wschód od Monolitu (głębokość > 1 m już przy wodzie 1). */
const BOAT_ROUTE_A: readonly P2[] = [
  [-40, 30], [20, 30], [60, 40], [40, 80], [80, 110], [120, 140], [90, 170], [40, 180], [0, 140], [-40, 100], [-60, 60],
];

/** Łódź rybacka nr 2 — kanał między wyspami Archipelagu Kapliczek. */
const BOAT_ROUTE_B: readonly P2[] = [
  [-180, -140], [-165, -140], [-155, -120], [-170, -108], [-190, -118], [-195, -132],
];

/** Wschodnia trasa PKS: Nowy Brzeg ↔ Baza R-47. */
const EAST_BUS_ROUTE: readonly P2[] = [
  [240, -263.4], [246, -265.2], [266, -265.4], [270, -266.3], [276, -266.3], [283, -258], [282, -250], [287, -258], [288.5, -268], [288, -278],
  [306, -284], [330, -292], [352, -304], [374, -321], [396, -340], [418, -358], [440, -376], [462, -394], [484, -410], [500, -421], [512, -430],
  // nawrót pod bramą Bazy R-47
  [520, -433], [521.5, -440], [514, -442.5], [511, -436],
  [500, -421], [484, -410], [462, -394], [440, -376], [418, -358], [396, -340], [374, -321], [352, -304], [330, -292], [306, -284], [288, -278],
  [288.5, -268], [287, -258], [282, -250], [283, -258], [276, -266.3], [270, -266.3], [266, -265.4], [246, -265.2], [240, -263.4],
  // nawrót na skraju Nowego Brzegu
  [234, -261], [232.5, -252.5], [237.5, -250], [240, -257],
];

/** Pętla miejskiego „Malucha” po Nowym Brzegu. */
const MALUCH_ROUTE: readonly P2[] = [
  [240, -263.4], [246, -265.2], [266, -265.4], [270, -266.3], [276, -266.3], [283, -258], [282, -250], [286, -258], [292, -276], [288, -290], [270, -296], [250, -288], [236, -274], [232, -264],
];

/** Fiat 125p (zgniła zieleń) — przeciwny kierunek pętli w Nowym Brzegu. */
const FIAT_GREEN_ROUTE: readonly P2[] = [
  [270, -242], [256, -240], [240, -246], [232, -258], [236, -274], [250, -288], [270, -296], [288, -290], [292, -276], [288.5, -262], [282, -250], [278, -243],
];

/** Polonez — Stary Przypław ↔ Sanatorium „Brzezina”. */
const POLONEZ_ROUTE: readonly P2[] = [
  [-8, -322], [-13, -300], [-24, -299.6], [-40, -298], [-62, -306], [-82, -322], [-100, -344], [-120, -367], [-142, -388],
  [-168, -408], [-196, -425], [-222, -438], [-248, -448], [-270, -456], [-281, -461.5], [-293, -461],
  // nawrót przed gmachem Sanatorium
  [-301, -454], [-307, -462], [-298, -469],
  [-272, -455], [-248, -448], [-222, -438], [-196, -425], [-168, -408], [-142, -388], [-120, -367], [-100, -344], [-82, -322], [-62, -306], [-40, -298], [-24, -299.6], [-13, -300], [-8, -312],
];

/** Ciężarówki PKS/wojskowe: Nowy Brzeg ↔ Zapora 47 ↔ Obiekt 04. */
const TRUCK_ROUTE: readonly P2[] = [
  // Nowy Brzeg → Stary Przypław
  [282, -250], [283, -258], [276, -266.3], [270, -266.3], [266, -265.4], [246, -265.2], [240, -263.4], [230, -268.8], [218, -272.8], [204, -275.4], [192, -275.3], [164, -279], [136, -284], [108, -289], [80, -296], [52, -303], [26, -310],
  // podjazd na Zaporę 47
  [31, -322], [33, -338], [32, -356], [28, -378], [24, -405], [24, -430], [30, -455], [42, -478], [55, -500], [62, -520], [56, -538], [42, -549], [20, -554], [-6, -556],
  // korona zapory → rozstaj → Obiekt 04
  [-22, -551], [-36, -546], [-76, -546], [-92, -553], [-108, -569], [-132, -586], [-176, -606], [-232, -622], [-300, -632], [-376, -634], [-452, -626], [-528, -610], [-596, -600],
  [-660, -648], [-724, -694], [-790, -740], [-850, -778], [-900, -806], [-936, -826], [-948, -838],
  // nawrót przed bramą Obiektu 04
  [-957, -831], [-962, -839], [-955, -847], [-944, -842],
  [-936, -826], [-900, -806], [-850, -778], [-790, -740], [-724, -694], [-660, -648], [-596, -600],
  [-528, -610], [-452, -626], [-376, -634], [-300, -632], [-232, -622], [-176, -606], [-132, -586], [-108, -569], [-92, -553], [-76, -546], [-36, -546], [-22, -551], [-6, -556],
  // powrót z zapory do Nowego Brzegu
  [20, -554], [42, -549], [56, -538], [62, -520], [55, -500], [42, -478], [30, -455], [24, -430], [24, -405], [28, -378], [32, -356], [33, -338], [31, -322],
  [26, -310], [52, -303], [80, -296], [108, -289], [136, -284], [164, -279], [192, -275.3], [204, -275.4], [218, -272.8], [230, -268.8], [240, -263.4], [246, -265.2], [266, -265.4], [270, -266.3], [276, -266.3], [283, -258], [282, -250],
  // nawrót na skraju Nowego Brzegu
  [286, -248], [290, -242], [282, -240], [272, -246],
];

// ─────────────────────────────────────────────────────────────────────────────
//  Prosta geometria z kolorami wierzchołków (scalanie znaków / słupków)
// ─────────────────────────────────────────────────────────────────────────────

interface MergedPart {
  geometry: THREE.BufferGeometry;
  color: THREE.Color;
}

class GeoMerger {
  private readonly parts: MergedPart[] = [];
  private readonly base = new THREE.Matrix4();
  private readonly tmpMat = new THREE.Matrix4();
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpScale = new THREE.Vector3();
  private readonly tmpEuler = new THREE.Euler();
  private readonly tmpColor = new THREE.Color();
  private readonly tmpVec = new THREE.Vector3();
  /** Deformacja wierzchołków po ustawieniu części (np. zwężenie kabiny). */
  warp: ((v: THREE.Vector3) => void) | null = null;

  setBase(x: number, y: number, z: number, yaw: number): void {
    this.tmpEuler.set(0, yaw, 0, 'YXZ');
    this.tmpQuat.setFromEuler(this.tmpEuler);
    this.base.compose(this.tmpPos.set(x, y, z), this.tmpQuat, this.tmpScale.set(1, 1, 1));
  }

  private push(geometry: THREE.BufferGeometry, color: number, x: number, y: number, z: number, rx: number, ry: number, rz: number, sx = 1, sy = 1, sz = 1): void {
    const g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    if (g !== geometry) geometry.dispose();
    this.tmpEuler.set(rx, ry, rz, 'YXZ');
    this.tmpQuat.setFromEuler(this.tmpEuler);
    this.tmpMat.compose(this.tmpPos.set(x, y, z), this.tmpQuat, this.tmpScale.set(sx, sy, sz));
    this.tmpMat.premultiply(this.base);
    g.applyMatrix4(this.tmpMat);
    if (this.warp) {
      const pos = g.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        this.warp(this.tmpVec.fromBufferAttribute(pos, i));
        pos.setXYZ(i, this.tmpVec.x, this.tmpVec.y, this.tmpVec.z);
      }
    }
    this.tmpColor.set(color);
    this.parts.push({ geometry: g, color: this.tmpColor.clone() });
  }

  box(w: number, h: number, d: number, color: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): void {
    this.push(new THREE.BoxGeometry(w, h, d), color, x, y, z, rx, ry, rz);
  }

  cyl(radiusTop: number, radiusBottom: number, height: number, segments: number, color: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): void {
    this.push(new THREE.CylinderGeometry(radiusTop, radiusBottom, height, segments), color, x, y, z, rx, ry, rz);
  }

  circle(radius: number, segments: number, thetaStart: number, color: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): void {
    this.push(new THREE.CircleGeometry(radius, segments, thetaStart), color, x, y, z, rx, ry, rz);
  }

  /** Kula / elipsoida o promieniu `r` i skali osiowej. */
  ball(r: number, color: number, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0, seg = 10): void {
    this.push(new THREE.SphereGeometry(r, seg, Math.max(6, Math.round(seg * 0.7))), color, x, y, z, rx, ry, rz, sx, sy, sz);
  }

  /** Czasza (wycinek kuli od bieguna) — hełmy, chustki, klosze. */
  dome(r: number, theta: number, color: number, x: number, y: number, z: number, rx = 0, sx = 1, sy = 1, sz = 1, seg = 12): void {
    this.push(new THREE.SphereGeometry(r, seg, 7, 0, Math.PI * 2, 0, theta), color, x, y, z, rx, 0, 0, sx, sy, sz);
  }

  /** Bryła obrotowa z profilu [promień, y], spłaszczona w osiach X/Z. */
  lathe(pts: readonly P2[], color: number, x = 0, y = 0, z = 0, sx = 1, sz = 1, rz = 0, seg = 14): void {
    // ścianki patrzą na zewnątrz tylko dla obrysu przeciwnego do ruchu wskazówek zegara
    let area = 0;
    pts.forEach(([r, h], i) => {
      const [r2, h2] = pts[(i + 1) % pts.length];
      area += r * h2 - r2 * h;
    });
    const line = (area < 0 ? [...pts].reverse() : pts).map(([r, h]) => new THREE.Vector2(r, h));
    this.push(new THREE.LatheGeometry(line, seg), color, x, y, z, 0, 0, rz, sx, 1, sz);
  }

  torus(radius: number, tube: number, color: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, arc = TWO_PI, seg = 16): void {
    this.push(new THREE.TorusGeometry(radius, tube, 5, seg, arc), color, x, y, z, rx, ry, rz);
  }

  /** Zwężany pręt między punktami `a` i `b`. */
  rod(a: V3, b: V3, ra: number, rb: number, color: number, seg = 7): void {
    const dir = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const len = dir.length();
    const g = new THREE.CylinderGeometry(rb, ra, len, seg);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()));
    this.push(g, color, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, 0, 0, 0);
  }

  /** Listwa w płaszczyźnie boku (z, y) na stałym `x`: słupki szyb, zastrzały. */
  strut(x: number, z0: number, y0: number, z1: number, y1: number, w: number, d: number, color: number): void {
    const len = Math.hypot(z1 - z0, y1 - y0);
    this.box(w, len, d, color, x, (y0 + y1) / 2, (z0 + z1) / 2, Math.atan2(z1 - z0, y1 - y0), 0, 0);
  }

  private extrude(pts: readonly P2[], depth: number, bevel: number): THREE.BufferGeometry {
    const shape = new THREE.Shape(pts.map(([a, b]) => new THREE.Vector2(a, b)));
    const g = new THREE.ExtrudeGeometry(shape, {
      depth: depth - bevel * 2,
      bevelEnabled: bevel > 0,
      bevelSize: bevel,
      bevelThickness: bevel,
      bevelOffset: -bevel,
      bevelSegments: 2,
      steps: 1,
    });
    g.translate(0, 0, -(depth - bevel * 2) / 2);
    return g;
  }

  /** Sylwetka boczna [z, y] wyciągnięta na szerokość `w` (oś X). */
  side(pts: readonly P2[], w: number, color: number, bevel = 0.03, x = 0): void {
    const g = this.extrude(pts, w, bevel);
    g.rotateY(-Math.PI / 2);
    this.push(g, color, x, 0, 0, 0, 0, 0);
  }

  /** Przekrój poprzeczny [x, y] wyciągnięty na długość `len` (oś Z). */
  section(pts: readonly P2[], len: number, color: number, bevel = 0.04, z = 0): void {
    this.push(this.extrude(pts, len, bevel), color, 0, 0, z, 0, 0, 0);
  }

  /** Dowolna gotowa geometria. */
  add(geometry: THREE.BufferGeometry, color: number, x = 0, y = 0, z = 0): void {
    this.push(geometry, color, x, y, z, 0, 0, 0);
  }

  build(): THREE.BufferGeometry {
    let total = 0;
    for (const p of this.parts) total += p.geometry.getAttribute('position').count;
    const positions = new Float32Array(total * 3);
    const normals = new Float32Array(total * 3);
    const colors = new Float32Array(total * 3);
    let vertex = 0;
    for (const p of this.parts) {
      const pos = p.geometry.getAttribute('position');
      const nor = p.geometry.getAttribute('normal');
      const count = pos.count;
      for (let i = 0; i < count; i++) {
        const o = (vertex + i) * 3;
        positions[o] = pos.getX(i);
        positions[o + 1] = pos.getY(i);
        positions[o + 2] = pos.getZ(i);
        normals[o] = nor.getX(i);
        normals[o + 1] = nor.getY(i);
        normals[o + 2] = nor.getZ(i);
        colors[o] = p.color.r;
        colors[o + 1] = p.color.g;
        colors[o + 2] = p.color.b;
      }
      vertex += count;
      p.geometry.dispose();
    }
    this.parts.length = 0;
    const merged = new THREE.BufferGeometry();
    merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    merged.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    merged.computeBoundingSphere();
    return merged;
  }
}

type V3 = readonly [number, number, number];

/** Kanał = jeden współdzielony materiał; części jednego kanału scalane są w jedną bryłę. */
type Channel = 'npc' | 'paint' | 'matte' | 'glass' | 'head' | 'tail' | 'lantern' | 'blue';

/** Model złożony z części scalonych po materiałach (1 kanał = 1 draw call). */
class ModelBuilder {
  private readonly channels = new Map<Channel, GeoMerger>();
  private warp: ((v: THREE.Vector3) => void) | null = null;

  on(channel: Channel): GeoMerger {
    let m = this.channels.get(channel);
    if (!m) {
      m = new GeoMerger();
      m.warp = this.warp;
      this.channels.set(channel, m);
    }
    return m;
  }

  /** Deformacja nakładana na kolejne części (np. zwężenie kabiny ku dachowi). */
  setWarp(warp: ((v: THREE.Vector3) => void) | null): void {
    this.warp = warp;
    for (const m of this.channels.values()) m.warp = warp;
  }

  finish(): Array<readonly [Channel, THREE.BufferGeometry]> {
    return [...this.channels].map(([c, m]) => [c, m.build()] as const);
  }
}

const CHROME = 0xb9bdba;
const BLACK = 0x17191b;
const RUBBER = 0x1a1b1c;
const BONE = 0xc9bea2;
const BRASS = 0xb98f45;

/** Dolny obrys nadwozia z wyciętymi nadkolami, domknięty punktami `top` (od przodu do tyłu). */
function bodyOutline(rear: number, front: number, sill: number, wheelZs: readonly number[], wheelR: number, archR: number, top: readonly P2[]): P2[] {
  const pts: P2[] = [[rear, sill]];
  const a0 = Math.asin(Math.max(-0.9, Math.min(0.9, (sill - wheelR) / archR)));
  for (const wz of [...wheelZs].sort((a, b) => a - b)) {
    for (let i = 0; i <= 10; i++) {
      const a = Math.PI - a0 - ((Math.PI - 2 * a0) * i) / 10;
      pts.push([wz + Math.cos(a) * archR, wheelR + Math.sin(a) * archR]);
    }
  }
  pts.push([front, sill], ...top);
  return pts;
}

/** Wyprofilowany kadłub łodzi: `inner` buduje wewnętrzną stronę poszycia. */
function hullGeometry(inner: boolean): THREE.BufferGeometry {
  const N = 14;
  const k = inner ? 0.045 : 0;
  const rows: V3[][] = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N; // 0 = rufa, 1 = dziób
    const z = -2.15 + t * 5.05 - (inner ? (t - 0.5) * 0.12 : 0);
    const beam = Math.max(0.03, 0.86 * (t < 0.45 ? 0.8 + 0.2 * Math.sin((t / 0.45) * (Math.PI / 2)) : Math.cos(((t - 0.45) / 0.55) * (Math.PI / 2)) ** 0.72) - k);
    const rail = 0.66 + 0.42 * Math.max(0, t - 0.45) ** 1.6 * 2.2 + 0.05 * (1 - t);
    const keel = -0.2 + 0.62 * Math.max(0, t - 0.72) ** 1.5 * 4 + k;
    const row: V3[] = [];
    for (const [bx, by] of [[-1, 1], [-0.96, 0.62], [-0.8, 0.26], [-0.45, 0.06], [0, 0], [0.45, 0.06], [0.8, 0.26], [0.96, 0.62], [1, 1]] as const) {
      row.push([bx * beam, keel + (rail - keel) * by, z]);
    }
    rows.push(row);
  }
  const pos: number[] = [];
  const tri = (a: V3, b: V3, c: V3): void => {
    if (inner) pos.push(...a, ...c, ...b);
    else pos.push(...a, ...b, ...c);
  };
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < 8; j++) {
      const [a, b, c, d] = [rows[i][j], rows[i][j + 1], rows[i + 1][j], rows[i + 1][j + 1]];
      tri(a, b, c);
      tri(b, d, c);
    }
  }
  // pawęż rufowa
  for (let j = 0; j < 7; j++) tri(rows[0][0], rows[0][j + 2], rows[0][j + 1]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

interface CorridorLikeNode {
  x: number;
  z: number;
}

function buildCumulative(nodes: readonly CorridorLikeNode[]): { cum: number[]; total: number } {
  const cum: number[] = [0];
  let total = 0;
  for (let i = 0; i < nodes.length - 1; i++) {
    total += Math.hypot(nodes[i + 1].x - nodes[i].x, nodes[i + 1].z - nodes[i].z);
    cum.push(total);
  }
  return { cum, total };
}

function sampleOpenPath(nodes: readonly CorridorLikeNode[], cum: readonly number[], s: number, out: PathSample): void {
  const total = cum[cum.length - 1];
  if (total <= 1e-6) {
    out.x = nodes[0].x;
    out.z = nodes[0].z;
    out.tx = 0;
    out.tz = 1;
    return;
  }
  s = Math.max(0, Math.min(total, s));
  let lo = 0;
  while (lo + 2 < cum.length && cum[lo + 1] <= s) lo++;
  const a = nodes[lo];
  const b = nodes[lo + 1];
  const segLen = cum[lo + 1] - cum[lo];
  const t = segLen > 1e-6 ? (s - cum[lo]) / segLen : 0;
  out.x = a.x + (b.x - a.x) * t;
  out.z = a.z + (b.z - a.z) * t;
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const l = Math.hypot(dx, dz) || 1;
  out.tx = dx / l;
  out.tz = dz / l;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Typy runtime
// ─────────────────────────────────────────────────────────────────────────────

/** Ruchome części postaci: pełny szkielet z kolanami, stopami, łokciami i LOD > 60 m. */
type PersonRig = DetailedPersonRig;

interface Walker extends PersonRig {
  id: string;
  role: AmbientRole;
  label: string;
  path: LoopPath;
  s: number;
  speed: number;
  phase: number;
  /** wykrok nóg w radianach */
  stride: number;
  heading: number;
  pause: number;
  pauseIn: number;
  /** kierunek do rozmówcy podczas zagadnięcia */
  faceHeading: number | null;
  moving01: number;
  x: number;
  z: number;
  rng: () => number;
  /** boczne odsunięcie od trasy przy omijaniu */
  off: number;
  /** kierunek marszu po pętli (zawraca, gdy długo nie ma przejścia) */
  dir: 1 | -1;
  blockedT: number;
  /** dokąd uskoczyć, gdy auto stoi i czeka */
  flee?: { s: number; off: number };
  /** po uskoku stoi, aż auto przejedzie */
  holdT?: number;
}

interface Guide extends PersonRig {
  def: GuideNpcDef;
  marker: THREE.Group;
  baseY: number;
  /** kierunek spoczynkowy */
  home: number;
  heading: number;
  target: number;
  /** sekundy do powrotu do kierunku spoczynkowego */
  engaged: number;
  phase: number;
}

/** Wysokość wskaźnika nad gruntem i czas, przez jaki przewodnik patrzy na gracza po rozmowie. */
const MARKER_HEIGHT = 2.62;
const GUIDE_ATTENTION = 14;

/** Dokąd patrzą przewodnicy, gdy nikt z nimi nie rozmawia. */
const GUIDE_HEADINGS: Record<string, number> = {
  guide_przewodnik_przyplaw: Math.PI * 0.95,
  guide_kioskarka_nowy_brzeg: Math.PI * 0.6,
  guide_mechanik_pks: -Math.PI * 0.45,
  guide_handlarz_barki: Math.PI * 0.9,
  guide_dyzurny_sanatorium: Math.PI * 0.8,
};

type VehicleKind = 'bus' | 'car' | 'van' | 'truck' | 'tractor' | 'boat';

interface Vehicle {
  kind: VehicleKind;
  root: THREE.Group;
  lodHigh?: THREE.Object3D;
  lodLow?: THREE.Object3D;
  isFar?: boolean;
  wheels: THREE.Object3D[];
  frontPivots?: THREE.Object3D[];
  wheelRadius: number;
  path: LoopPath;
  s: number;
  speed: number;
  heading: number;
  bob: number;
  x: number;
  z: number;
  waterOnly: boolean;
  /** połowy boków z bounding boxa modelu i przesunięcie jego środka wzdłuż osi */
  hx: number;
  hz: number;
  oz: number;
  curSpeed: number;
  /** pas ruchu na prawo od linii trasy (0, gdy objazd ma go już wliczony) */
  lane?: number;
  /** istnieje w świecie (gęstość ruchu, poziom wody, zasięg) */
  active: boolean;
  /** kto zatrzymuje: −1 nikt, −2 gracz, −3 przechodzień, −4 puste auto gracza, ≥0 indeks auta */
  blocker: number;
  waitT: number;
  playerT: number;
  honkT: number;
  /** po uderzeniu przez gracza */
  stopT: number;
  /** przechodzień, na którego auto czeka, i jak długo */
  walker?: number;
  walkerT?: number;
  /** przejazd przez inne auto po zakleszczeniu */
  ghostT: number;
}

interface ParkedVehicle {
  root: THREE.Group;
  lodHigh?: THREE.Object3D;
  lodLow?: THREE.Object3D;
  isFar?: boolean;
  x: number;
  z: number;
  yaw: number;
  hx: number;
  hz: number;
  oz: number;
}

/** Prostokąt obrysu modelu w rzucie z góry (model stoi w zerze, przodem do +Z). */
export function footprint(root: THREE.Object3D): { hx: number; hz: number; oz: number } {
  root.updateMatrixWorld(true);
  const all = new THREE.Box3();
  const one = new THREE.Box3();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    // stożki świateł i poświaty nie są częścią karoserii
    if (!mesh.isMesh || (mesh.material as THREE.Material).transparent) return;
    const geo = mesh.geometry;
    if (!geo.boundingBox) geo.computeBoundingBox();
    all.union(one.copy(geo.boundingBox!).applyMatrix4(o.matrixWorld));
  });
  return { hx: Math.max(-all.min.x, all.max.x), hz: (all.max.z - all.min.z) / 2, oz: (all.max.z + all.min.z) / 2 };
}

type HatKind = 'cap' | 'beret' | 'fedora' | 'kerchief' | 'helmet' | 'mo' | 'nurse' | 'none';
type PropKind = 'none' | 'siatka' | 'teczka' | 'latarnia' | 'klucz' | 'wiadro' | 'wedka' | 'torba' | 'karabin' | 'palka' | 'notes';

/** Wygląd postaci: sylwetka składana z tych samych części, różna barwą i dodatkami. */
interface PersonLook {
  coat: number;
  accent: number;
  legs: number;
  hat: HatKind;
  hatColor: number;
  prop: PropKind;
  female?: boolean;
  /** płaszcz do kolan (inaczej kurtka) */
  long?: boolean;
  apron?: number;
  hair?: number;
  skin?: number;
  mustache?: boolean;
  glasses?: boolean;
  /** pas z koalicyjką i pagony */
  uniform?: boolean;
}

interface WalkerDef {
  role: AmbientRole;
  look: PersonLook;
}

const UMBRA = 0x4b3a2a;
const TIN = 0x5c7482;
const OLIVE = 0x5f6445;
const GRAPHITE = 0x34383e;
const MUSTARD = 0x9c7a38;
const MAROON = 0x7a3530;
const WHITE = 0xd2d1c6;
const NAVY = 0x2f3d52;
const MO_BLUE = 0x566a7c;

const GUARD = (prop: PropKind): PersonLook => ({ coat: OLIVE, accent: 0x3d4230, legs: 0x4a4f37, hat: 'helmet', hatColor: 0x474d36, prop, long: true, uniform: true });
const SHADE = (coat: number, accent: number, hat: HatKind, prop: PropKind, female = false): PersonLook => ({
  coat, accent, legs: 0x23272d, hat, hatColor: accent, prop, female, long: true, hair: 0x4a525a, skin: 0x8f9ba3,
});

/** Mieszkańcy w kolejności tras z `NPC_ROUTES` (amb_0 … amb_25). */
const WALKERS: readonly WalkerDef[] = [
  // Stary Przypław
  { role: 'rybak', look: { coat: 0x5a5a3c, accent: MUSTARD, legs: 0x2e3430, hat: 'cap', hatColor: UMBRA, prop: 'wedka', mustache: true } },
  { role: 'rybak', look: { coat: 0x8a6d2f, accent: BONE, legs: 0x2b2f2c, hat: 'beret', hatColor: NAVY, prop: 'wiadro', long: true } },
  { role: 'emerytka', look: { coat: GRAPHITE, accent: MAROON, legs: 0x3a2f2c, hat: 'kerchief', hatColor: MAROON, prop: 'siatka', female: true, long: true, hair: 0x9a958c } },
  { role: 'rybak', look: { coat: TIN, accent: BONE, legs: 0x2f3337, hat: 'cap', hatColor: GRAPHITE, prop: 'latarnia', mustache: true, hair: 0x8d877c } },
  { role: 'robotnik', look: { coat: 0x46586a, accent: MAROON, legs: 0x3c4c5c, hat: 'beret', hatColor: 0x2a2c30, prop: 'klucz' } },
  // Nowy Brzeg
  { role: 'ekspedientka', look: { coat: TIN, accent: MUSTARD, legs: 0x4c3a34, hat: 'none', hatColor: BONE, prop: 'siatka', female: true, apron: WHITE, hair: 0x6b4527 } },
  { role: 'milicjant', look: { coat: MO_BLUE, accent: 0x39495a, legs: 0x3f4f60, hat: 'mo', hatColor: MO_BLUE, prop: 'palka', uniform: true } },
  { role: 'kierowca', look: { coat: UMBRA, accent: BONE, legs: 0x33363a, hat: 'cap', hatColor: 0x3a3f46, prop: 'torba', mustache: true } },
  { role: 'listonosz', look: { coat: NAVY, accent: MAROON, legs: 0x2a3444, hat: 'mo', hatColor: NAVY, prop: 'torba' } },
  { role: 'emerytka', look: { coat: 0x7d5a4a, accent: TIN, legs: 0x44372f, hat: 'beret', hatColor: 0x6d3f4a, prop: 'siatka', female: true, long: true, hair: 0xa8a399, glasses: true } },
  { role: 'ekspedientka', look: { coat: MAROON, accent: BONE, legs: 0x2f2a2c, hat: 'kerchief', hatColor: BONE, prop: 'teczka', female: true, long: true, hair: 0x3a281c } },
  { role: 'milicjant', look: { coat: MO_BLUE, accent: 0x39495a, legs: 0x3f4f60, hat: 'mo', hatColor: MO_BLUE, prop: 'teczka', uniform: true, long: true, mustache: true } },
  { role: 'kierowca', look: { coat: 0x4a4038, accent: OLIVE, legs: 0x2f3236, hat: 'fedora', hatColor: 0x3a3129, prop: 'teczka', long: true, glasses: true } },
  // Zapora 47 i Sanatorium „Brzezina”
  { role: 'pielegniarka', look: { coat: WHITE, accent: TIN, legs: 0xb9b4a6, hat: 'nurse', hatColor: WHITE, prop: 'notes', female: true, apron: 0xdcdbd2, hair: 0x5a3a22 } },
  { role: 'technik', look: { coat: 0x4c6272, accent: MUSTARD, legs: 0x3b4650, hat: 'helmet', hatColor: 0xb98f2e, prop: 'klucz' } },
  { role: 'technik', look: { coat: GRAPHITE, accent: MUSTARD, legs: 0x3a3d40, hat: 'helmet', hatColor: 0xc9c4b2, prop: 'torba', mustache: true } },
  { role: 'pielegniarka', look: { coat: TIN, accent: WHITE, legs: 0xb0a898, hat: 'nurse', hatColor: WHITE, prop: 'siatka', female: true, long: true, hair: 0x2f2520 } },
  { role: 'pielegniarka', look: { coat: WHITE, accent: MAROON, legs: 0xb9b4a6, hat: 'nurse', hatColor: WHITE, prop: 'teczka', female: true, hair: 0x8a6234, glasses: true } },
  // Baza R-47 i Obiekt 04
  { role: 'wartownik', look: GUARD('karabin') },
  { role: 'wartownik', look: { ...GUARD('latarnia'), hat: 'mo', hatColor: OLIVE } },
  { role: 'wartownik', look: { ...GUARD('karabin'), coat: 0x4d5240, mustache: true } },
  { role: 'wartownik', look: { ...GUARD('teczka'), hat: 'mo', hatColor: 0x4d5240 } },
  // Lustrzane Miasto
  { role: 'cien', look: SHADE(0x33383f, 0x6d7780, 'fedora', 'none') },
  { role: 'cien', look: SHADE(0x4a5a66, 0x8d979c, 'kerchief', 'siatka', true) },
  { role: 'cien', look: SHADE(0x2c3036, 0x55636e, 'beret', 'teczka') },
  { role: 'cien', look: SHADE(0x858b8c, 0x3e444b, 'kerchief', 'latarnia', true) },
];

/** Dodatki przewodników (barwy i nakrycie głowy pochodzą z `GUIDE_NPCS`). */
const GUIDE_LOOKS: Record<string, Partial<PersonLook>> = {
  guide_przewodnik_przyplaw: { prop: 'teczka', long: true, glasses: true, mustache: true, legs: 0x3a3a34 },
  guide_kioskarka_nowy_brzeg: { prop: 'siatka', female: true, apron: 0xcfc7b0, legs: 0x3b2c2c, hair: 0x7a4a2a },
  guide_mechanik_pks: { prop: 'klucz', mustache: true, legs: 0x323f4b },
  guide_handlarz_barki: { prop: 'latarnia', long: true, mustache: true, hair: 0x9a958a, legs: 0x2c302e },
  guide_dyzurny_sanatorium: { prop: 'notes', long: true, glasses: true, legs: 0xa7aaa4 },
};

/** Barwa kryształu wskaźnika nad głową. */
const BADGE_COLORS: Record<GuideNpcDef['badge'], number> = { SKLEP: 0xffc93c, INFO: 0xff9a3d, TRANSPORT: 0x7fb4d4 };

// ─────────────────────────────────────────────────────────────────────────────
//  System
// ─────────────────────────────────────────────────────────────────────────────

export class AmbientLifeSystem {
  readonly group = new THREE.Group();

  private readonly geos = new Map<string, THREE.BufferGeometry>();
  private readonly mats = new Map<string, THREE.Material>();
  private readonly models = new Map<string, Array<readonly [Channel, THREE.BufferGeometry]>>();
  private readonly textures: THREE.Texture[] = [];
  private readonly channelMats: Record<Channel, THREE.Material>;
  private readonly walkers: Walker[] = [];
  private readonly guides: Guide[] = [];
  private readonly vehicles: Vehicle[] = [];
  private readonly parked: ParkedVehicle[] = [];
  private readonly instanced: THREE.InstancedMesh[] = [];
  private readonly sampleOut: PathSample = { x: 0, z: 0, tx: 0, tz: 0 };
  private readonly roadOut: PathSample = { x: 0, z: 0, tx: 0, tz: 0 };

  private readonly headlightMat: THREE.MeshBasicMaterial;
  private readonly taillightMat: THREE.MeshBasicMaterial;
  private readonly lanternMat: THREE.MeshBasicMaterial;
  private readonly lanternGlowMat: THREE.SpriteMaterial;
  private glowMap: THREE.Texture | null = null;
  private readonly policeBlueMat: THREE.MeshBasicMaterial;
  private readonly personMats: PersonMaterials;
  private readonly personCache: PersonGeoCache = new Map();
  private readonly vehicleMats: VehicleMaterials;
  private readonly vehicleCache: VehicleResourceCache = createVehicleCache();

  readonly actors: AmbientActors = { foot: false, x: 0, z: 0, r: 0.5, car: false, cx: 0, cz: 0, ux: 1, uz: 0, hx: 1, hz: 2, vx: 0, vz: 0, boat: false, driven: false };
  /** ktoś długo blokuje drogę */
  onHonk: ((x: number, z: number) => void) | null = null;
  /** ile razy auto przejechało przez auto po zakleszczeniu (diagnostyka) */
  ghostPasses = 0;
  private world: CollisionWorld | null = null;
  private readonly signSpots: Array<[number, number]> = [];
  private readonly bollardSpots: Array<[number, number]> = [];
  private readonly pose = { x: 0, z: 0, h: 0 };
  private readonly point = { x: 0, z: 0 };
  private readonly dyn = { x: 0, z: 0, hit: false, vehicle: -1 };

  private disposed = false;
  private crowdDensity: 'low' | 'medium' | 'high' = 'high';

  /** Ustawia gęstość ruchu: niska = co 3. obiekt, średnia = co 2., wysoka = wszystkie. */
  setDensity(density: 'low' | 'medium' | 'high'): void {
    this.crowdDensity = density;
  }

  private densityAllows(index: number): boolean {
    if (this.crowdDensity === 'low') return index % 3 === 0;
    if (this.crowdDensity === 'medium') return index % 2 === 0;
    return true;
  }

  constructor() {
    this.group.name = 'ambient-life';

    // ── współdzielone materiały świetlne (MeshBasicMaterial, toneMapped = false)
    this.headlightMat = new THREE.MeshBasicMaterial({ color: 0xfff0c4 });
    this.headlightMat.toneMapped = false;
    this.taillightMat = new THREE.MeshBasicMaterial({ color: 0xd42a1e });
    this.taillightMat.toneMapped = false;
    this.lanternMat = new THREE.MeshBasicMaterial({ color: 0xffb347 });
    this.lanternMat.toneMapped = false;
    this.lanternGlowMat = this.glowMaterial(0xffb347, 0.22);
    this.policeBlueMat = new THREE.MeshBasicMaterial({ color: 0x5a86ff });
    this.policeBlueMat.toneMapped = false;

    // ── materiały modeli: kolor siedzi w wierzchołkach, więc wystarcza po jednym na rodzaj powierzchni
    const surface = (key: string, roughness: number, metalness: number): THREE.Material =>
      this.mat(`surface:${key}`, () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness, metalness }));
    this.channelMats = {
      npc: surface('npc', 0.88, 0),
      paint: surface('paint', 0.42, 0.18),
      matte: surface('matte', 0.92, 0),
      glass: this.std('glass', 0x1f2c35, 0.16, 0.35),
      head: this.headlightMat,
      tail: this.taillightMat,
      lantern: this.lanternMat,
      blue: this.policeBlueMat,
    };
    this.personMats = createDefaultPersonMaterials();
    this.personMats.lantern = this.lanternMat;
    this.vehicleMats = createDefaultVehicleMaterials({
      head: this.headlightMat,
      tail: this.taillightMat,
      lantern: this.lanternMat,
      blue: this.policeBlueMat,
    });

    this.buildNpcs();
    this.buildGuides();
    this.buildVehicles();
    this.buildParkedCars();
    this.buildRoadInfrastructure();
  }

  // ── cache zasobów ──────────────────────────────────────────────────────────

  private geo<T extends THREE.BufferGeometry>(key: string, make: () => T): T {
    let g = this.geos.get(key);
    if (!g) {
      g = make();
      this.geos.set(key, g);
    }
    return g as T;
  }

  private mat(key: string, make: () => THREE.Material): THREE.Material {
    let m = this.mats.get(key);
    if (!m) {
      m = make();
      this.mats.set(key, m);
    }
    return m;
  }

  private std(key: string, color: number, roughness = 0.86, metalness = 0): THREE.Material {
    return this.mat(key, () => new THREE.MeshStandardMaterial({ color, roughness, metalness }));
  }

  private mesh(parent: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0): THREE.Mesh {
    const m = new THREE.Mesh(geometry, material);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    m.castShadow = false;
    m.receiveShadow = false;
    parent.add(m);
    return m;
  }

  /** Miękka poświata zwrócona do kamery (jedna tekstura gradientu na cały system). */
  private glowMaterial(color: number, opacity: number): THREE.SpriteMaterial {
    if (!this.glowMap) {
      const c = document.createElement('canvas');
      c.width = c.height = 64;
      const ctx = c.getContext('2d')!;
      const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
      grad.addColorStop(0, 'rgba(255,255,255,1)');
      grad.addColorStop(0.35, 'rgba(255,255,255,0.38)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 64, 64);
      this.glowMap = new THREE.CanvasTexture(c);
      this.textures.push(this.glowMap);
    }
    return new THREE.SpriteMaterial({ map: this.glowMap, color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false });
  }

  /** Zwraca nowy egzemplarz modelu; geometria budowana jest raz na klucz. */
  private model(key: string, build: (m: ModelBuilder) => void): THREE.Group {
    let parts = this.models.get(key);
    if (!parts) {
      const m = new ModelBuilder();
      build(m);
      parts = m.finish();
      this.models.set(key, parts);
      for (const [channel, geometry] of parts) this.geos.set(`model:${key}:${channel}`, geometry);
    }
    const g = new THREE.Group();
    for (const [channel, geometry] of parts) this.mesh(g, geometry, this.channelMats[channel]);
    return g;
  }

  // ── postacie ───────────────────────────────────────────────────────────────

  /** Sylwetka człowieka (ok. 1,76 m w proporcjach ~7,5 głowy, twarzą do +Z) z pełnym rigiem i LOD. */
  private buildPerson(key: string, look: PersonLook): PersonRig {
    const older = look.hair !== undefined && look.hair > 0x7a7670;
    return buildDetailedPerson(
      key,
      {
        coat: look.coat,
        accent: look.accent,
        legs: look.legs,
        hat: look.hat,
        hatColor: look.hatColor,
        prop: look.prop,
        female: look.female,
        long: look.long,
        apron: look.apron,
        hair: look.hair,
        skin: look.skin,
        mustache: look.mustache,
        stubble: !look.female && !look.uniform && (look.prop === 'wedka' || look.prop === 'wiadro' || look.prop === 'klucz'),
        glasses: look.glasses,
        uniform: look.uniform,
        age: older ? 'older' : look.prop === 'notes' ? 'young' : 'middle',
        build: look.female ? (older ? 'elder' : 'slim') : look.uniform ? 'broad' : 'average',
      },
      this.personMats,
      this.personCache,
    );
  }

  private buildNpcs(): void {
    const rng = makeRng(1987047);
    let index = 0;
    for (const route of NPC_ROUTES) {
      const path = new LoopPath(route.pts);
      for (let k = 0; k < route.count; k++) {
        const def = WALKERS[index % WALKERS.length];
        const id = `amb_${index}`;
        const rig = this.buildPerson(id, def.look);
        rig.root.name = id;
        rig.root.scale.setScalar((def.look.female ? 0.98 : 1.03) + rng() * 0.07);
        const walker: Walker = {
          ...rig,
          id,
          role: def.role,
          label: AMBIENT_BARKS[def.role].roleLabel,
          path,
          speed: route.speedMin + rng() * (route.speedMax - route.speedMin),
          // równomierne rozłożenie po trasie z drobnym przesunięciem
          s: (index * 0.37 + rng() * 0.4) * path.total,
          phase: rng() * TWO_PI,
          stride: def.look.long || def.look.female ? 0.4 : 0.52,
          heading: 0,
          pause: 0,
          pauseIn: 8 + rng() * 26,
          faceHeading: null,
          moving01: 0,
          x: 0,
          z: 0,
          rng,
          off: 0,
          dir: 1,
          blockedT: 0,
        };
        path.sample(walker.s, this.sampleOut);
        walker.x = this.sampleOut.x;
        walker.z = this.sampleOut.z;
        walker.heading = Math.atan2(this.sampleOut.tx, this.sampleOut.tz);
        walker.root.position.set(walker.x, getTerrainHeight(walker.x, walker.z), walker.z);
        walker.root.rotation.y = walker.heading;
        this.group.add(walker.root);
        this.walkers.push(walker);
        index++;
      }
    }
  }

  /** Pięć postaci specjalnych: stoją w miejscu, nad głową obraca się mosiężny wskaźnik. */
  private buildGuides(): void {
    for (const def of GUIDE_NPCS) {
      const look: PersonLook = {
        coat: def.coatColor,
        accent: def.accentColor,
        legs: GRAPHITE,
        hat: def.hatKind,
        hatColor: def.hatKind === 'kerchief' ? def.accentColor : new THREE.Color(def.coatColor).multiplyScalar(0.7).getHex(),
        prop: 'none',
        ...GUIDE_LOOKS[def.id],
      };
      const rig = this.buildPerson(def.id, look);
      rig.root.name = def.id;
      rig.root.scale.setScalar(look.female ? 1.02 : 1.07);
      const y = getTerrainHeight(def.x, def.z);
      rig.root.position.set(def.x, y, def.z);
      const heading = GUIDE_HEADINGS[def.id] ?? 0;
      rig.root.rotation.y = heading;
      this.group.add(rig.root);

      const marker = this.buildMarker(def.badge);
      marker.position.set(def.x, y + MARKER_HEIGHT, def.z);
      this.group.add(marker);

      this.guides.push({ ...rig, def, marker, baseY: y, home: heading, heading, target: heading, engaged: 0, phase: this.guides.length * 1.7 });
    }
  }

  /** Wskaźnik z epoki: mosiężna rama rombu w pierścieniu z nitami i barwny kryształ w środku. */
  private buildMarker(badge: GuideNpcDef['badge']): THREE.Group {
    const g = this.model('marker:frame', (m) => {
      const b = m.on('paint');
      b.torus(0.27, 0.02, BRASS, 0, 0, 0, Math.PI / 2, 0, 0, TWO_PI, 28);
      for (let i = 0; i < 8; i++) b.ball(0.028, 0xd9b565, Math.sin((i / 8) * TWO_PI) * 0.27, 0, Math.cos((i / 8) * TWO_PI) * 0.27, 1, 1, 1, 0, 0, 0, 6);
      const tips: V3[] = [[0.2, 0, 0], [0, 0, 0.2], [-0.2, 0, 0], [0, 0, -0.2]];
      tips.forEach((t, i) => {
        b.rod(t, [0, 0.33, 0], 0.013, 0.013, BRASS, 5);
        b.rod(t, [0, -0.33, 0], 0.013, 0.013, BRASS, 5);
        b.rod(t, tips[(i + 1) % 4], 0.013, 0.013, BRASS, 5);
        b.rod(t, [t[0] * 1.35, 0, t[2] * 1.35], 0.013, 0.013, BRASS, 5);
      });
      b.ball(0.035, 0xd9b565, 0, 0.35, 0);
      b.cyl(0.026, 0.002, 0.13, 6, 0xd9b565, 0, -0.39, 0);
    });
    const color = BADGE_COLORS[badge];
    const core = this.mat(`marker:${badge}`, () => {
      const m = new THREE.MeshBasicMaterial({ color });
      m.toneMapped = false;
      return m;
    });
    const crystal = this.mesh(g, this.geo('marker:crystal', () => new THREE.OctahedronGeometry(1, 0)), core);
    crystal.scale.set(0.155, 0.26, 0.155);
    const glow = this.mat(`markerGlow:${badge}`, () => this.glowMaterial(color, 0.42)) as THREE.SpriteMaterial;
    const halo = new THREE.Sprite(glow);
    halo.scale.setScalar(1.5);
    halo.renderOrder = 3;
    g.add(halo);
    return g;
  }

  // ── pojazdy (budowane w src/engine/models/Vehicles.ts z LOD > 60 m) ────────

  private spawnVehicle(
    kind: VehicleKind,
    modelKind: VehicleModelKind,
    opts: Parameters<typeof buildDetailedVehicle>[2],
    path: LoopPath,
    s: number,
    speed: number,
    bob = 0,
    waterOnly = false,
  ): void {
    const built = buildDetailedVehicle(modelKind, this.vehicleMats, { ...opts, hasDriver: modelKind !== 'boat' }, this.vehicleCache);
    if (modelKind === 'boat') {
      const halo = new THREE.Sprite(this.lanternGlowMat);
      halo.position.set(0, 1.71, 3.02);
      halo.scale.setScalar(1.7);
      halo.renderOrder = 3;
      built.lodHigh.add(halo);
    }
    this.addVehicle({
      kind,
      root: built.root,
      lodHigh: built.lodHigh,
      lodLow: built.lodLow,
      isFar: built.isFar,
      wheels: built.wheels,
      frontPivots: built.frontPivots,
      wheelRadius: built.wheelRadius,
      path,
      s,
      speed,
      heading: 0,
      bob,
      waterOnly,
    });
  }

  private addVehicle(
    vehicle: Pick<
      Vehicle,
      'kind' | 'root' | 'lodHigh' | 'lodLow' | 'isFar' | 'wheels' | 'frontPivots' | 'wheelRadius' | 'path' | 's' | 'speed' | 'bob' | 'waterOnly'
    > & { heading: number },
  ): void {
    const v: Vehicle = {
      ...vehicle,
      ...footprint(vehicle.root),
      x: 0,
      z: 0,
      curSpeed: vehicle.speed,
      active: false,
      blocker: -1,
      waitT: 0,
      playerT: 0,
      honkT: 0,
      stopT: 0,
      ghostT: 0,
    };
    this.posePath(v, v.s);
    v.x = this.pose.x;
    v.z = this.pose.z;
    v.heading = this.pose.h;
    v.root.position.set(v.x, getTerrainHeight(v.x, v.z), v.z);
    v.root.rotation.order = 'YXZ';
    v.root.rotation.y = v.heading;
    this.group.add(v.root);
    this.vehicles.push(v);
  }

  /** Pozycja i kierunek auta w punkcie `s` trasy, z przesunięciem na prawy pas; wynik w `pose`. */
  private posePath(v: Vehicle, s: number): void {
    const out = this.sampleOut;
    v.path.sample(s - LANE_CHORD, out);
    const ax = out.x;
    const az = out.z;
    v.path.sample(s + LANE_CHORD, out);
    const cx = (out.x - ax) / (LANE_CHORD * 2);
    const cz = (out.z - az) / (LANE_CHORD * 2);
    v.path.sample(s, out);
    const lane = v.lane ?? (v.kind === 'boat' ? 0 : LANE_OFFSET);
    this.pose.x = out.x - cz * lane;
    this.pose.z = out.z + cx * lane;
    this.pose.h = cx * cx + cz * cz > 0.02 ? Math.atan2(cx, cz) : Math.atan2(out.tx, out.tz);
  }

  private buildVehicles(): void {
    const busRoute = new LoopPath(BUS_ROUTE);
    const busRouteRev = new LoopPath([...BUS_ROUTE].reverse());
    const eastBusRoute = new LoopPath(EAST_BUS_ROUTE);

    // ── 3 autobusy PKS (Autosan H9-21) — północ + wschód
    this.spawnVehicle('bus', 'autosan', { color: 0xd6d9d4, stripe: 0x3f5f86, label: 'PRZYPŁAW – ZAPORA 47' }, busRoute, 0, 8.6);
    this.spawnVehicle('bus', 'autosan', { color: 0xd2c39c, stripe: 0x8a4a2c, label: 'SANATORIUM – N. BRZEG' }, busRouteRev, busRouteRev.total * 0.45, 8.2);
    this.spawnVehicle('bus', 'autosan', { color: 0xd7caa8, stripe: 0x9a3b2c, label: 'NOWY BRZEG – BAZA R-47' }, eastBusRoute, eastBusRoute.total * 0.12, 8.8);

    // ── 4 osobówki PRL: Fiat 125p (kość słoniowa), Maluch 126p, Polonez, Fiat 125p (zgniła zieleń)
    {
      const path = new LoopPath(FIAT_ROUTE);
      this.spawnVehicle('car', 'fiat125p', { color: 0xc9c0a6 }, path, path.total * 0.2, 11.5);
    }
    {
      const path = new LoopPath(MALUCH_ROUTE);
      this.spawnVehicle('car', 'maluch', { color: 0x7d97a8 }, path, path.total * 0.35, 9.8);
    }
    {
      const path = new LoopPath(POLONEZ_ROUTE);
      this.spawnVehicle('car', 'polonez', { color: 0x6a2824 }, path, path.total * 0.18, 11.2);
    }
    {
      const path = new LoopPath(FIAT_GREEN_ROUTE);
      this.spawnVehicle('car', 'fiat125p', { color: 0x5c6a45 }, path, path.total * 0.6, 10.6);
    }

    // ── 2 dostawczaki: Żuk + Nysa MO (migająca belka)
    {
      const path = new LoopPath(ZUK_ROUTE);
      this.spawnVehicle('van', 'zuk', { color: 0x5b6147 }, path, path.total * 0.55, 9.5);
    }
    {
      const path = new LoopPath(NYSA_ROUTE);
      this.spawnVehicle('van', 'nysa', { color: 0xd4d6d0, stripe: 0x2f5a94 }, path, path.total * 0.1, 12.5);
    }

    // ── 2 ciężarówki: Star 266 z plandeką i Jelcz z workami soli (Nowy Brzeg ↔ Zapora 47 ↔ Obiekt 04)
    {
      const truckRoute = new LoopPath(TRUCK_ROUTE);
      this.spawnVehicle('truck', 'star266', { bundled: true }, truckRoute, truckRoute.total * 0.03, 8.4);
      this.spawnVehicle('truck', 'jelcz', {}, truckRoute, truckRoute.total * 0.24, 7.8);
    }

    // ── 1 ciągnik Ursus przy Sanatorium
    {
      const path = new LoopPath(TRACTOR_ROUTE);
      this.spawnVehicle('tractor', 'ursus', {}, path, path.total * 0.3, 4.8);
    }

    // ── 2 łodzie rybackie (tylko gdy waterHeight > 1.0)
    {
      const path = new LoopPath(BOAT_ROUTE_A);
      this.spawnVehicle('boat', 'boat', {}, path, path.total * 0.25, 3.2, 0.7, true);
    }
    {
      const path = new LoopPath(BOAT_ROUTE_B);
      this.spawnVehicle('boat', 'boat', {}, path, path.total * 0.6, 2.4, 2.1, true);
    }
  }

  // ── zaparkowane auta PRL (statyczne, culling 460 u, LOD > 60 m) ────────────

  private addParked(built: BuiltVehicle, x: number, z: number, yaw: number): void {
    const root = built.root;
    const fp = footprint(root);
    root.position.set(x, 0, z);
    parkOnSlope(root, getTerrainHeight, x, z, yaw, fp.hz * 0.62, fp.hx * 0.8);
    root.updateMatrix();
    root.traverse((o) => {
      o.matrixAutoUpdate = false;
      o.updateMatrix();
    });
    root.updateMatrixWorld(true);
    this.group.add(root);
    this.parked.push({ root, lodHigh: built.lodHigh, lodLow: built.lodLow, isFar: built.isFar, x, z, yaw, ...fp });
  }

  private buildParkedCars(): void {
    const IVORY = 0xc9c0a6;
    const CHERRY = 0x6a2824;
    const GREEN = 0x5c6a45;
    const PIGEON = 0x7d97a8;
    const park = (kind: VehicleModelKind, opts: Parameters<typeof buildDetailedVehicle>[2], x: number, z: number, yaw: number): void =>
      this.addParked(buildDetailedVehicle(kind, this.vehicleMats, { ...opts, hasDriver: false }, this.vehicleCache), x, z, yaw);
    const add125 = (color: number, x: number, z: number, yaw: number): void => park('fiat125p', { color }, x, z, yaw);
    const add126 = (color: number, x: number, z: number, yaw: number): void => park('maluch', { color }, x, z, yaw);
    const addPolonez = (color: number, x: number, z: number, yaw: number): void => park('polonez', { color }, x, z, yaw);
    const addNysa = (x: number, z: number, yaw: number): void => park('nysa', { color: 0xd4d6d0, stripe: 0x2f5a94, parked: true }, x, z, yaw);
    const addStar = (x: number, z: number, yaw: number): void => park('star266', { bundled: false }, x, z, yaw);
    const addJelcz = (x: number, z: number, yaw: number): void => park('jelcz', {}, x, z, yaw);
    const HALF_PI = Math.PI / 2;

    // Nowy Brzeg (7): pod Kinem „Bałtyk” (2), Ratuszem, Posterunkiem MO, Apteką, blokami (2)
    add126(PIGEON, 262.4, -244.3, HALF_PI);
    add125(IVORY, 273.6, -244.4, -HALF_PI);
    add125(CHERRY, 224, -246.6, HALF_PI);
    addNysa(215.5, -251.7, HALF_PI);
    add126(GREEN, 314.0, -256.8, HALF_PI);
    addPolonez(IVORY, 221.0, -228.9, HALF_PI);
    add126(CHERRY, 291.0, -291.0, HALF_PI);

    // Stary Przypław (1): przy przystanku PKS
    add125(GREEN, -40.0, -291.6, -1.63);

    // Sanatorium „Brzezina” (1): przed gmachem
    addPolonez(PIGEON, -279.0, -468.5, HALF_PI);

    // Zapora 47 (2): na koronie
    add126(IVORY, 4.0, -542.6, HALF_PI);
    add125(PIGEON, 33.0, -545.2, HALF_PI);

    // Baza R-47 (1): wojskowy Star przed bramą
    addStar(502.5, -427.2, 2.21);

    // Obiekt 04 (2): wojskowy Star i Jelcz przed bramą
    addStar(-936.0, -846.0, -2.2);
    addJelcz(-972.0, -846.0, -2.2);
  }

  // ── infrastruktura drogowa (słupki U-1a, malowanie, znaki) ───────────────────

  private buildRoadInfrastructure(): void {
    const out = this.roadOut;
    const euler = new THREE.Euler(0, 0, 0, 'YXZ');
    const quat = new THREE.Quaternion();
    const tmpMat = new THREE.Matrix4();
    const unitScale = new THREE.Vector3(1, 1, 1);
    const bollardMatrices: THREE.Matrix4[] = [];
    const markMatrices: THREE.Matrix4[] = [];
    // rynek Nowego Brzegu: szosa przechodzi przez bruk, ale nikt nie maluje linii między straganami
    const onMarket = (x: number, z: number): boolean => Math.hypot(x - 250, z + 254) < 19;

    // najbliższa szosa doliny (bez `skip`): odległość od krawędzi i kierunek od osi
    const roads = TERRAIN_CORRIDORS.filter((c) => c.kind === 'road');
    const near = { edge: 0, nx: 0, nz: 0 };
    const nearRoad = (x: number, z: number, skip: unknown = null): typeof near => {
      near.edge = Infinity;
      for (const c of roads) {
        if (c === skip) continue;
        for (let i = 1; i < c.nodes.length; i++) {
          const a = c.nodes[i - 1], b = c.nodes[i], dx = b.x - a.x, dz = b.z - a.z;
          const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)));
          const ox = x - a.x - dx * t, oz = z - a.z - dz * t, d = Math.hypot(ox, oz);
          if (d - c.halfWidth >= near.edge) continue;
          near.edge = d - c.halfWidth;
          const l = Math.hypot(dx, dz), side = ox * dz - oz * dx > 0 ? 1 : -1;
          near.nx = d > 0.3 ? ox / d : (dz / l) * side;
          near.nz = d > 0.3 ? oz / d : (-dx / l) * side;
        }
      }
      return near;
    };
    const crossing = (x: number, z: number, skip: unknown): boolean => nearRoad(x, z, skip).edge < -0.9;

    for (const c of roads) {
      const nodes = c.nodes;
      const { cum, total } = buildCumulative(nodes);

      // ── biało-czerwone słupki U-1a po obu stronach szos (co ~24 u)
      for (let s = 10; s < total - 6; s += 24) {
        sampleOpenPath(nodes, cum, s, out);
        const yaw = Math.atan2(out.tx, out.tz);
        for (const side of [-1, 1]) {
          const px = out.x + out.tz * side * (c.halfWidth + 1.15);
          const pz = out.z - out.tx * side * (c.halfWidth + 1.15);
          if (nearRoad(px, pz, c).edge < 0.6 || onMarket(px, pz)) continue;
          const py = getTerrainHeight(px, pz);
          euler.set(0, yaw, 0, 'YXZ');
          quat.setFromEuler(euler);
          tmpMat.compose(new THREE.Vector3(px, py, pz), quat, unitScale);
          bollardMatrices.push(tmpMat.clone());
          this.bollardSpots.push([px, pz]);
        }
      }

      // ── przerywana oś jezdni (kreska ~3,1 u co 9 u)
      for (let s = 4; s < total - 3.2; s += 9) {
        sampleOpenPath(nodes, cum, s, out);
        const x1 = out.x;
        const z1 = out.z;
        const y1 = getTerrainHeight(x1, z1);
        sampleOpenPath(nodes, cum, s + 3.1, out);
        const x2 = out.x;
        const z2 = out.z;
        const y2 = getTerrainHeight(x2, z2);
        const len = Math.hypot(x2 - x1, z2 - z1);
        if (len < 0.6 || onMarket(x1, z1) || onMarket(x2, z2) || (roads.indexOf(c) > 0 && (crossing(x1, z1, c) || crossing(x2, z2, c)))) continue;
        euler.set(-Math.atan2(y2 - y1, len), Math.atan2(x2 - x1, z2 - z1), 0, 'YXZ');
        quat.setFromEuler(euler);
        tmpMat.compose(new THREE.Vector3((x1 + x2) / 2, (y1 + y2) / 2 + 0.075, (z1 + z2) / 2), quat, new THREE.Vector3(0.16, 0.035, len));
        markMatrices.push(tmpMat.clone());
      }

      // ── ciągłe pasy krawędziowe po obu stronach
      const edgeOffset = Math.max(1.1, c.halfWidth - 0.8);
      for (const side of [-1, 1]) {
        for (let s = 2; s < total - 2; s += 5.5) {
          sampleOpenPath(nodes, cum, s, out);
          const ax = out.x + out.tz * side * edgeOffset;
          const az = out.z - out.tx * side * edgeOffset;
          sampleOpenPath(nodes, cum, Math.min(total, s + 5.5), out);
          const bx = out.x + out.tz * side * edgeOffset;
          const bz = out.z - out.tx * side * edgeOffset;
          const dx = bx - ax;
          const dz = bz - az;
          const len = Math.hypot(dx, dz);
          if (len < 0.4 || onMarket(ax, az) || onMarket(bx, bz) || crossing(ax, az, c) || crossing(bx, bz, c)) continue;
          const ya = getTerrainHeight(ax, az);
          const yb = getTerrainHeight(bx, bz);
          euler.set(-Math.atan2(yb - ya, len), Math.atan2(dx, dz), 0, 'YXZ');
          quat.setFromEuler(euler);
          tmpMat.compose(new THREE.Vector3((ax + bx) / 2, (ya + yb) / 2 + 0.065, (az + bz) / 2), quat, new THREE.Vector3(0.13, 0.03, len * 0.99));
          markMatrices.push(tmpMat.clone());
        }
      }
    }

    // ── słupki U-1a: InstancedMesh #1
    const bm = new GeoMerger();
    bm.box(0.17, 0.95, 0.17, 0xe4e0d2, 0, 0.475, 0);
    bm.box(0.19, 0.2, 0.19, 0xbe3328, 0, 0.72, 0);
    bm.box(0.21, 0.06, 0.21, 0x2b2b27, 0, 0.98, 0);
    const bollardGeo = bm.build();
    this.geos.set('infra:bollards', bollardGeo);
    const bollardMat = this.mat('infraBollard', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0 }));
    const bollardIM = new THREE.InstancedMesh(bollardGeo, bollardMat, bollardMatrices.length);
    for (let i = 0; i < bollardMatrices.length; i++) bollardIM.setMatrixAt(i, bollardMatrices[i]);
    bollardIM.instanceMatrix.needsUpdate = true;
    bollardIM.frustumCulled = false;
    bollardIM.castShadow = false;
    bollardIM.receiveShadow = false;
    this.group.add(bollardIM);
    this.instanced.push(bollardIM);

    // ── malowanie jezdni: InstancedMesh #2
    const markGeo = this.geo('infraMarkUnit', () => new THREE.BoxGeometry(1, 1, 1));
    const markMat = this.mat('infraMarking', () => new THREE.MeshStandardMaterial({ color: 0xd9d5c3, roughness: 0.94, metalness: 0, emissive: 0x3a382d, emissiveIntensity: 0.3 }));
    const markIM = new THREE.InstancedMesh(markGeo, markMat, markMatrices.length);
    for (let i = 0; i < markMatrices.length; i++) markIM.setMatrixAt(i, markMatrices[i]);
    markIM.instanceMatrix.needsUpdate = true;
    markIM.frustumCulled = false;
    markIM.castShadow = false;
    markIM.receiveShadow = false;
    this.group.add(markIM);
    this.instanced.push(markIM);

    // ── znaki drogowe PRL + żółto-czarne drogowskazy: scalony mesh #3 (1 draw call)
    const sm = new GeoMerger();
    const addAssembly = (x: number, z: number, yaw: number, build: () => void): void => {
      // znak stoi na poboczu: z jezdni (i ze skrzyżowania) wychodzi w bok
      for (let i = 0; i < 12 && nearRoad(x, z).edge < 1.3; i++) {
        const k = Math.min(2, 1.4 - near.edge);
        x += near.nx * k;
        z += near.nz * k;
      }
      sm.setBase(x, getTerrainHeight(x, z), z, yaw);
      this.signSpots.push([x, z]);
      build();
    };
    const post = (h: number): void => {
      sm.cyl(0.055, 0.07, h, 6, 0x73756e, 0, h / 2, 0);
    };
    // A-7 „skrzyżowanie” — żółty trójkąt z czerwoną obwódką
    const warning = (): void => {
      post(2.75);
      sm.circle(0.64, 3, Math.PI / 2, 0xb3281f, 0, 2.28, 0.06);
      sm.circle(0.48, 3, Math.PI / 2, 0xe3bd3c, 0, 2.28, 0.078);
      sm.box(0.07, 0.28, 0.02, 0x1b1a17, 0, 2.25, 0.092);
      sm.box(0.3, 0.07, 0.02, 0x1b1a17, 0, 2.17, 0.092);
      // rewers znaku
      sm.circle(0.64, 3, Math.PI / 2, 0x6e706a, 0, 2.28, 0.0, 0, Math.PI, 0);
    };
    // B-1 „zakaz ruchu” — biały dysk z czerwoną obwódką (awers + rewers)
    const prohibit = (): void => {
      post(2.55);
      sm.circle(0.44, 16, 0, 0xb3281f, 0, 2.2, 0.06);
      sm.circle(0.33, 16, 0, 0xe8e2d2, 0, 2.2, 0.075);
      sm.circle(0.44, 16, 0, 0xb3281f, 0, 2.2, 0.0, 0, Math.PI, 0);
      sm.circle(0.33, 16, 0, 0xe8e2d2, 0, 2.2, -0.015, 0, Math.PI, 0);
    };
    // B-2 „zakaz wjazdu” — czerwony dysk z białym pasem
    const ban = (): void => {
      post(2.55);
      sm.circle(0.44, 16, 0, 0xb3281f, 0, 2.2, 0.06);
      sm.box(0.58, 0.13, 0.02, 0xe8e2d2, 0, 2.2, 0.078);
      sm.circle(0.44, 16, 0, 0xb3281f, 0, 2.2, 0.0, 0, Math.PI, 0);
      sm.box(0.58, 0.13, 0.02, 0xe8e2d2, 0, 2.2, -0.018);
    };
    // D-? — niebieska tablica informacyjna
    const info = (): void => {
      post(2.65);
      sm.box(0.72, 0.72, 0.05, 0x1f4a80, 0, 2.25, 0.05);
      sm.box(0.6, 0.6, 0.03, 0x2b62a2, 0, 2.25, 0.08);
      sm.box(0.1, 0.36, 0.02, 0xe6e0d0, -0.1, 2.25, 0.1);
      sm.box(0.26, 0.1, 0.02, 0xe6e0d0, 0.02, 2.34, 0.1);
      sm.box(0.26, 0.1, 0.02, 0xe6e0d0, 0.02, 2.16, 0.1);
    };
    // PRL-owski żółto-czarny drogowskaz (dwie tablice w przeciwne strony)
    const finger = (): void => {
      sm.cyl(0.075, 0.09, 3.3, 6, 0x5a5c55, 0, 1.65, 0);
      const board = (side: number, y: number, len: number): void => {
        const bx = side * (len / 2 + 0.12);
        sm.box(len, 0.34, 0.08, 0x1b1a17, bx, y, 0.02);
        sm.box(len - 0.08, 0.26, 0.09, 0xe0b83a, bx, y, 0.035);
        sm.box(len * 0.52, 0.055, 0.02, 0x1b1a17, bx - side * len * 0.06, y + 0.05, 0.085);
        sm.box(len * 0.3, 0.055, 0.02, 0x1b1a17, bx - side * len * 0.15, y - 0.05, 0.085);
        sm.circle(0.24, 3, 0, 0x1b1a17, side * (len + 0.22), y, 0.02, 0, 0, side > 0 ? 0 : Math.PI);
        sm.circle(0.15, 3, 0, 0xe0b83a, side * (len + 0.19), y, 0.06, 0, 0, side > 0 ? 0 : Math.PI);
      };
      board(1, 3.02, 1.0);
      board(-1, 2.6, 0.9);
    };

    // Stary Przypław (skrzyżowanie + przystanek PKS)
    addAssembly(-33, -291.5, 0.35, warning);
    addAssembly(-17.5, -304, -0.45, finger);
    addAssembly(29, -304.5, 0.65, warning);
    addAssembly(35, -306.5, 0.65, finger);
    // Nowy Brzeg (wloty od Starego Przypławia i w stronę Bazy R-47)
    addAssembly(208.5, -272.5, 0.35, warning);
    addAssembly(213, -275, 0.35, info);
    addAssembly(230, -270, 0.32, finger);
    addAssembly(281.5, -263, 0.45, finger);
    addAssembly(286, -253, 0.15, info);
    addAssembly(327, -270, -0.3, prohibit);
    // Zapora 47 (podjazd + korona)
    addAssembly(56, -534.5, 0.45, warning);
    addAssembly(50.5, -541.5, 0.9, finger);
    addAssembly(-72, -551, -1.15, finger);
    addAssembly(-88, -559.5, -0.95, warning);
    // Sanatorium „Brzezina”
    addAssembly(-289, -456.5, 0.3, warning);
    addAssembly(-297, -450.5, 0.55, finger);
    addAssembly(-283, -449.5, 0.55, info);
    // Baza R-47
    addAssembly(507, -425, -0.65, ban);
    addAssembly(501.5, -432.5, -0.7, finger);
    addAssembly(436, -371.5, -0.55, finger);
    // Obiekt 04
    addAssembly(-942, -840.5, 0.55, ban);
    addAssembly(-961.5, -837, -2.5, finger);

    const signGeo = sm.build();
    this.geos.set('infra:signs', signGeo);
    const signMat = this.mat('infraSigns', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0.05 }));
    const signs = new THREE.Mesh(signGeo, signMat);
    signs.name = 'road-signs';
    signs.castShadow = false;
    signs.receiveShadow = false;
    signs.frustumCulled = false;
    this.group.add(signs);
  }

  // ── kolizje ────────────────────────────────────────────────────────────────

  /** Dokłada do świata to, co w tej grupie stoi w miejscu: auta, przewodników, słupki i znaki. */
  addStatic(world: CollisionWorld): void {
    this.world = world;
    for (const p of this.parked) {
      const sin = Math.sin(p.yaw);
      const cos = Math.cos(p.yaw);
      world.addBox(p.x + sin * p.oz, p.z + cos * p.oz, cos, -sin, p.hx, p.hz, GROUND);
    }
    for (const { def } of this.guides) world.addCircle(def.x, def.z, 0.4, GROUND);
    for (const [x, z] of this.bollardSpots) world.addCircle(x, z, 0.12, GROUND, true);
    for (const [x, z] of this.signSpots) world.addCircle(x, z, 0.1, GROUND, true);
    this.clearRoutes(world);
  }

  /** Raz po zbudowaniu świata: trasy aut, łodzi i spacerowiczów dostają objazdy. */
  private clearRoutes(world: CollisionWorld): void {
    for (const v of this.vehicles) {
      const boat = v.kind === 'boat';
      const share = v.s / v.path.total;
      const line: RoutePoint[] = [];
      for (let s = 0; s < v.path.total; s += 1) {
        this.posePath(v, s);
        line.push([this.pose.x, this.pose.z]);
      }
      const r = v.hx + 0.65;
      const mask = boat ? WATER1 | WATER2 | WATER3 : GROUND;
      // kształty, o które zawadził dziób albo ogon — kolejny objazd obchodzi je szerzej
      const wide = new Map<Shape, number>();
      const free = (x: number, z: number): boolean => {
        if (world.overlaps(x, z, boat ? r + 0.3 : r, mask, true)) return false;
        if (boat && getTerrainHeight(x, z) >= WATER_HEIGHTS[1] - 0.6) return false;
        for (const [shape, extra] of wide) if (world.touches(shape, x, z, r + extra)) return false;
        return true;
      };
      const hits = new Set<Shape>();
      let best = line;
      let fewest = Infinity;
      for (let pass = 0; pass < 5; pass++) {
        const fixed = detourLoop(line, free);
        v.path = new LoopPath(fixed);
        v.lane = 0;
        hits.clear();
        for (let s = 0; s < v.path.total; s += 0.7) {
          this.posePath(v, s);
          const sin = Math.sin(this.pose.h);
          const cos = Math.cos(this.pose.h);
          world.boxHits(this.pose.x + sin * v.oz, this.pose.z + cos * v.oz, cos, -sin, v.hx, v.hz, mask, hits);
        }
        if (hits.size < fewest) {
          fewest = hits.size;
          best = fixed;
        }
        if (!hits.size) break;
        for (const shape of hits) wide.set(shape, Math.min(1.6, (wide.get(shape) ?? 0) + 0.8));
      }
      v.path = new LoopPath(best);
      v.lane = 0;
      v.s = share * v.path.total;
      this.posePath(v, v.s);
      v.x = this.pose.x;
      v.z = this.pose.z;
      v.heading = this.pose.h;
    }
    const at = this.sampleOut;
    for (const w of this.walkers) {
      const line: RoutePoint[] = [];
      for (let s = 0; s < w.path.total; s += 0.6) {
        w.path.sample(s, at);
        line.push([at.x, at.z]);
      }
      const share = w.s / w.path.total;
      w.path = new LoopPath(detourLoop(line, (x, z) => !world.overlaps(x, z, WALKER_RADIUS + 0.15, GROUND)));
      w.s = share * w.path.total;
      w.path.sample(w.s, at);
      w.x = at.x;
      w.z = at.z;
    }
  }

  /**
   * Wypycha koło z ruchomych przeszkód: aut i przechodniów, a na wodzie — łodzi rybackich.
   * Wynik (współdzielony) zawiera też indeks dotkniętego auta.
   */
  resolveDynamic(x: number, z: number, r: number, water = false): { x: number; z: number; hit: boolean; vehicle: number } {
    const d = this.dyn;
    const out = this.point;
    d.hit = false;
    d.vehicle = -1;
    if (!water) {
      for (let i = 0; i < this.walkers.length; i++) {
        const w = this.walkers[i];
        if (!w.root.visible || !pushFromCircle(x, z, r, w.x, w.z, WALKER_RADIUS, out)) continue;
        x = out.x;
        z = out.z;
        d.hit = true;
      }
    }
    for (let i = 0; i < this.vehicles.length; i++) {
      const v = this.vehicles[i];
      if (!v.active || (v.kind === 'boat') !== water) continue;
      if ((v.x - x) ** 2 + (v.z - z) ** 2 > 100) continue;
      const sin = Math.sin(v.heading);
      const cos = Math.cos(v.heading);
      if (!pushFromBox(x, z, r, v.x + sin * v.oz, v.z + cos * v.oz, cos, -sin, v.hx, v.hz, out)) continue;
      x = out.x;
      z = out.z;
      d.hit = true;
      d.vehicle = i;
    }
    d.x = x;
    d.z = z;
    return d;
  }

  /** Czy prostokąt auta w (x, z, yaw) najeżdża na przechodnia (zbliża się do niego od (fromX, fromZ)). */
  walkerUnder(x: number, z: number, yaw: number, hx: number, hz: number, fromX: number, fromZ: number): boolean {
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    return this.walkers.some(
      (w) => w.root.visible && (w.x - x) ** 2 + (w.z - z) ** 2 < (w.x - fromX) ** 2 + (w.z - fromZ) ** 2 && pushFromBox(w.x, w.z, WALKER_RADIUS - 0.06, x, z, cos, -sin, hx, hz, this.point),
    );
  }

  /** Uderzone auto staje na chwilę. */
  hitVehicle(index: number): void {
    const v = this.vehicles[index];
    if (!v) return;
    v.stopT = 2;
    v.curSpeed = 0;
  }

  /** Czy auto `v` w pozie (x, z, h) zachodziłoby na kogoś; zwraca kod jak `Vehicle.blocker`. */
  private blockedPose(i: number, v: Vehicle, x: number, z: number, h: number): number {
    const sin = Math.sin(h);
    const cos = Math.cos(h);
    const bx = x + sin * v.oz;
    const bz = z + cos * v.oz;
    const a = this.actors;
    const out = this.point;
    // jeśli już się zachodzi (np. po teleportacji), wolno tylko oddalać się
    const nearer = (px: number, pz: number): boolean => (px - bx) ** 2 + (pz - bz) ** 2 < (px - v.x - Math.sin(v.heading) * v.oz) ** 2 + (pz - v.z - Math.cos(v.heading) * v.oz) ** 2;
    if (v.kind === 'boat') {
      return a.boat && pushFromBox(a.x, a.z, 1.8, bx, bz, cos, -sin, v.hx, v.hz, out) && nearer(a.x, a.z) ? -2 : -1;
    }
    if (a.foot && pushFromBox(a.x, a.z, a.r, bx, bz, cos, -sin, v.hx, v.hz, out) && nearer(a.x, a.z)) return -2;
    if (a.car && (a.driven || v.ghostT <= 0) && boxesOverlap(bx, bz, cos, -sin, v.hx, v.hz, a.cx, a.cz, a.ux, a.uz, a.hx, a.hz) && nearer(a.cx, a.cz)) return a.driven ? -2 : -4;
    for (let k = 0; k < this.walkers.length; k++) {
      const w = this.walkers[k];
      if (w.root.visible && (w.x - bx) ** 2 + (w.z - bz) ** 2 < 60 && pushFromBox(w.x, w.z, WALKER_RADIUS, bx, bz, cos, -sin, v.hx, v.hz, out) && nearer(w.x, w.z)) {
        v.walker = k;
        return -3;
      }
    }
    if (v.ghostT > 0) return -1;
    for (let j = 0; j < this.vehicles.length; j++) {
      const o = this.vehicles[j];
      if (j === i || !o.active || o.ghostT > 0 || o.kind === 'boat' || (o.x - bx) ** 2 + (o.z - bz) ** 2 > 130) continue;
      const os = Math.sin(o.heading);
      const oc = Math.cos(o.heading);
      const ox = o.x + os * o.oz;
      const oz = o.z + oc * o.oz;
      if (boxesOverlap(bx, bz, cos, -sin, v.hx, v.hz, ox, oz, oc, -os, o.hx, o.hz) && nearer(ox, oz)) return j;
    }
    return -1;
  }

  /** Wolna droga przed autem: odległość od zderzaka do pierwszej przeszkody (albo `look`). */
  private gapAhead(i: number, v: Vehicle, look: number): number {
    const a = this.actors;
    const out = this.point;
    const r = v.hx + 0.15;
    v.blocker = -1;
    for (let d = 0; d <= look; d += 0.9) {
      this.posePath(v, v.s + v.hz + v.oz + d);
      const x = this.pose.x;
      const z = this.pose.z;
      if (v.kind === 'boat') {
        if (a.boat && pushFromCircle(x, z, r, a.x, a.z, 1.8, out)) v.blocker = -2;
      } else if (a.foot && pushFromCircle(x, z, r, a.x, a.z, a.r, out)) v.blocker = -2;
      else if (a.car && (a.driven || v.ghostT <= 0) && pushFromBox(x, z, r, a.cx, a.cz, a.ux, a.uz, a.hx, a.hz, out)) v.blocker = a.driven ? -2 : -4;
      if (v.blocker === -1 && v.kind !== 'boat') {
        for (let k = 0; k < this.walkers.length; k++) {
          const w = this.walkers[k];
          if (w.root.visible && pushFromCircle(x, z, r, w.x, w.z, WALKER_RADIUS, out)) {
            v.blocker = -3;
            v.walker = k;
            break;
          }
        }
        for (let j = 0; v.blocker === -1 && v.ghostT <= 0 && j < this.vehicles.length; j++) {
          const o = this.vehicles[j];
          if (j === i || !o.active || o.ghostT > 0 || o.kind === 'boat' || (o.x - x) ** 2 + (o.z - z) ** 2 > 80) continue;
          if (o.blocker === i && i < j) continue; // pierwszeństwo wg indeksu
          const os = Math.sin(o.heading);
          const oc = Math.cos(o.heading);
          if (pushFromBox(x, z, v.hx + 0.02, o.x + os * o.oz, o.z + oc * o.oz, oc, -os, o.hx, o.hz, out)) v.blocker = j;
        }
      }
      if (v.blocker !== -1) return d;
    }
    return look;
  }

  /** Czy łańcuch czekających na siebie aut wraca do `i` (prawdziwe zakleszczenie, nie kolejka). */
  private deadlocked(i: number): boolean {
    let j = this.vehicles[i].blocker;
    for (let n = 0; n < this.vehicles.length && j >= 0; n++) {
      if (j === i) return true;
      j = this.vehicles[j].blocker;
    }
    return j >= 0;
  }

  private driveVehicle(i: number, v: Vehicle, dt: number): void {
    v.honkT = Math.max(0, v.honkT - dt);
    const look = 5 + (v.curSpeed * v.curSpeed) / 10;
    const gap = this.gapAhead(i, v, look);
    let target = gap >= look ? v.speed : Math.min(v.speed, Math.sqrt(Math.max(0, gap - 1.5) * 9));
    if (v.stopT > 0) {
      v.stopT -= dt;
      target = 0;
    }
    v.curSpeed = target > v.curSpeed ? Math.min(target, v.curSpeed + 3 * dt) : Math.max(target, v.curSpeed - 14 * dt);

    if (v.curSpeed > 0.01) {
      const s = v.s + v.curSpeed * dt;
      this.posePath(v, s);
      const lambda = v.kind === 'boat' ? 2.2 : v.kind === 'tractor' ? 3.2 : 5;
      const h = dampAngle(v.heading, this.pose.h, lambda, dt);
      const block = this.blockedPose(i, v, this.pose.x, this.pose.z, h);
      if (block === -1) {
        v.s = s;
        v.x = this.pose.x;
        v.z = this.pose.z;
        v.heading = h;
      } else {
        v.blocker = block;
        v.curSpeed = 0;
      }
    }

    const stuck = v.curSpeed < 0.4;
    v.playerT = stuck && v.blocker === -2 ? v.playerT + dt : 0;
    if (v.playerT > 2 && v.honkT <= 0) {
      v.honkT = 7;
      this.onHonk?.(v.x, v.z);
    }
    v.walkerT = stuck && v.blocker === -3 ? (v.walkerT ?? 0) + dt : 0;
    if (v.walkerT > 1.5 && v.walker !== undefined) {
      v.walkerT = 0;
      this.shoo(this.walkers[v.walker], v);
    }
    if (v.ghostT > 0) {
      v.ghostT -= dt;
      if (v.ghostT <= 0 && (this.touchesVehicle(i) || this.onEmptyCar(v))) v.ghostT = 0.5;
    } else if (stuck && (v.blocker === -4 || (v.blocker >= 0 && this.deadlocked(i)))) {
      v.waitT += dt;
      if (v.waitT > 4) {
        v.waitT = 0;
        v.ghostT = 3;
        this.ghostPasses++;
      }
    } else v.waitT = 0;
  }

  /** Czy punkt leży na drodze auta: pod nim albo na `reach` metrów toru przed nim. */
  private inWay(v: Vehicle, x: number, z: number, reach: number, margin: number): boolean {
    if ((v.x - x) ** 2 + (v.z - z) ** 2 > (v.hz + reach + 4) ** 2) return false;
    const sin = Math.sin(v.heading);
    const cos = Math.cos(v.heading);
    if (pushFromBox(x, z, WALKER_RADIUS + margin, v.x + sin * v.oz, v.z + cos * v.oz, cos, -sin, v.hx, v.hz, this.point)) return true;
    // te same próbki, którymi auto patrzy przed siebie (`gapAhead`)
    const r = v.hx + 0.15 + WALKER_RADIUS + margin;
    for (let d = 0; d <= reach; d += 0.9) {
      this.posePath(v, v.s + v.hz + v.oz + d);
      if ((this.pose.x - x) ** 2 + (this.pose.z - z) ** 2 < r * r) return true;
    }
    return false;
  }

  /** Szuka najbliższego miejsca przy trasie poza obrysem czekających aut i każe tam uskoczyć. */
  private shoo(w: Walker, v: Vehicle): void {
    const out = this.sampleOut;
    let best = Infinity;
    for (let ds = -10; ds <= 10; ds += 0.5) {
      for (let off = -4.4; off <= 4.4; off += 0.4) {
        const s = w.s + ds;
        w.path.sample(s, out);
        const x = out.x - out.tz * off;
        const z = out.z + out.tx * off;
        const d = Math.hypot(x - w.x, z - w.z);
        if (d >= best || this.world?.overlaps(x, z, 0.3, GROUND)) continue;
        // poza obrysem auta teraz i na kilku metrach jego drogi
        if (this.inWay(v, x, z, 6.3, 0.7)) continue;
        if (this.vehicles.some((o) => o !== v && o.active && o.kind !== 'boat' && (Math.hypot(o.x - x, o.z - z) < o.hx + 0.5 || this.inWay(o, x, z, 4.5, 0.25)))) continue;
        best = d;
        w.flee = { s, off };
      }
    }
  }

  private onEmptyCar(v: Vehicle): boolean {
    const a = this.actors;
    const sin = Math.sin(v.heading);
    const cos = Math.cos(v.heading);
    return a.car && !a.driven && boxesOverlap(v.x + sin * v.oz, v.z + cos * v.oz, cos, -sin, v.hx, v.hz, a.cx, a.cz, a.ux, a.uz, a.hx, a.hz);
  }

  private touchesVehicle(i: number): boolean {
    const v = this.vehicles[i];
    const sin = Math.sin(v.heading);
    const cos = Math.cos(v.heading);
    return this.vehicles.some((o, j) => {
      if (j === i || !o.active) return false;
      const os = Math.sin(o.heading);
      const oc = Math.cos(o.heading);
      return boxesOverlap(v.x + sin * v.oz, v.z + cos * v.oz, cos, -sin, v.hx, v.hz, o.x + os * o.oz, o.z + oc * o.oz, oc, -os, o.hx, o.hz);
    });
  }

  /** Omijanie gracza, ludzi i aut płynnym odsunięciem w bok; gdy się nie da — postój i nawrót. */
  private walkStep(i: number, w: Walker, dt: number): boolean {
    const out = this.sampleOut;
    const a = this.actors;
    if (w.flee) {
      // uskok: prosto do wybranego miejsca, byle nie przez gracza
      const ds = w.flee.s - w.s;
      const doff = w.flee.off - w.off;
      const len = Math.hypot(ds, doff);
      const k = len > 1e-3 ? Math.min(1, (2.2 * dt) / len) : 1;
      w.path.sample(w.s + ds * k, out);
      const x = out.x - out.tz * (w.off + doff * k);
      const z = out.z + out.tx * (w.off + doff * k);
      const intoCar = a.car && this.entersBox(w, x, z, a.cx, a.cz, a.ux, a.uz, a.hx, a.hz);
      if (intoCar || (a.foot && Math.hypot(a.x - x, a.z - z) < a.r + WALKER_RADIUS)) w.flee = undefined;
      else {
        w.s += ds * k;
        w.off += doff * k;
        w.x = x;
        w.z = z;
        w.pause = 0;
        if (k >= 1) {
          w.flee = undefined;
          w.holdT = 4;
        }
        return true;
      }
    }
    w.path.sample(w.s, out);
    if (w.holdT && w.holdT > 0 && !(a.car && a.vx * a.vx + a.vz * a.vz > 1)) {
      w.holdT -= dt;
      return false;
    }
    const bx = out.x;
    const bz = out.z;
    const tx = out.tx;
    const tz = out.tz;
    let want = 0;
    let rate = 1.2;

    /** przeszkoda w (px, pz) o promieniu `r`: czy i w którą stronę zejść z drogi */
    const avoid = (px: number, pz: number, r: number, reach: number, max: number): void => {
      const along = ((px - bx) * tx + (pz - bz) * tz) * w.dir;
      const lat = -(px - bx) * tz + (pz - bz) * tx;
      const sum = r + WALKER_RADIUS;
      if (along < -0.7 || along > reach || Math.abs(lat - w.off) > sum + 0.2) return;
      const side = w.off - lat > 0.05 ? 1 : w.off - lat < -0.05 ? -1 : w.dir;
      want = Math.max(-max, Math.min(max, lat + side * (sum + 0.25)));
    };
    if (a.foot) avoid(a.x, a.z, a.r, 2.6, 1.3);
    for (let k = 0; k < this.walkers.length; k++) {
      const o = this.walkers[k];
      if (k !== i && o.root.visible && (o.x - bx) ** 2 + (o.z - bz) ** 2 < 12) avoid(o.x, o.z, WALKER_RADIUS, 2.2, 1.3);
    }
    for (let k = 0; k < this.vehicles.length; k++) {
      const v = this.vehicles[k];
      if (v.active && v.curSpeed < 1 && v.kind !== 'boat' && (v.x - bx) ** 2 + (v.z - bz) ** 2 < 36) avoid(v.x, v.z, v.hx, v.hz + 2, 2.2);
    }
    // nadjeżdżający gracz: odskok, gdy do zderzenia mniej niż 1,2 s
    if (a.car) {
      const rx = w.x - a.cx;
      const rz = w.z - a.cz;
      const speed = Math.hypot(a.vx, a.vz);
      if (speed > 1) {
        const ahead = (rx * a.vx + rz * a.vz) / speed;
        const lat = (-rx * a.vz + rz * a.vx) / speed;
        if (ahead > 0 && (ahead - a.hz) / speed < 1.2 && Math.abs(lat) < a.hx + WALKER_RADIUS + 0.6) {
          // strona, po której już stoi względem toru auta, w układzie swojej trasy
          const nx = (-a.vz / speed) * (lat >= 0 ? 1 : -1);
          const nz = (a.vx / speed) * (lat >= 0 ? 1 : -1);
          want = w.off + (-nx * tz + nz * tx >= 0 ? 2.2 : -2.2);
          want = Math.max(-2.4, Math.min(2.4, want));
          rate = 5;
        }
      }
    }

    const off = w.off + Math.max(-rate * dt, Math.min(rate * dt, want - w.off));
    const s = w.pause > 0 ? w.s : w.s + w.speed * dt * w.dir;
    if (this.tryWalk(i, w, s, off)) return w.pause <= 0;
    if (s !== w.s && this.tryWalk(i, w, w.s, off)) return false;
    if (off !== w.off) this.tryWalk(i, w, s, w.off);
    return false;
  }

  /** Czy krok do (x, z) wszedłby w prostokąt auta (kto już w nim stoi, może się tylko oddalać). */
  private entersBox(w: Walker, x: number, z: number, cx: number, cz: number, ux: number, uz: number, hx: number, hz: number): boolean {
    if (!pushFromBox(x, z, WALKER_RADIUS, cx, cz, ux, uz, hx, hz, this.point)) return false;
    return !pushFromBox(w.x, w.z, WALKER_RADIUS, cx, cz, ux, uz, hx, hz, this.point) || (cx - x) ** 2 + (cz - z) ** 2 < (cx - w.x) ** 2 + (cz - w.z) ** 2;
  }

  private tryWalk(i: number, w: Walker, s: number, off: number): boolean {
    const out = this.sampleOut;
    w.path.sample(s, out);
    const x = out.x - out.tz * off;
    const z = out.z + out.tx * off;
    const a = this.actors;
    const hits = (px: number, pz: number, r: number): boolean => {
      const sum = r + WALKER_RADIUS;
      const d = (px - x) ** 2 + (pz - z) ** 2;
      return d < sum * sum && d < (px - w.x) ** 2 + (pz - w.z) ** 2;
    };
    if (a.foot && hits(a.x, a.z, a.r)) return false;
    if (a.car && this.entersBox(w, x, z, a.cx, a.cz, a.ux, a.uz, a.hx, a.hz)) return false;
    for (let k = 0; k < this.walkers.length; k++) {
      if (k !== i && this.walkers[k].root.visible && hits(this.walkers[k].x, this.walkers[k].z, WALKER_RADIUS)) return false;
    }
    for (let k = 0; k < this.vehicles.length; k++) {
      const v = this.vehicles[k];
      if (!v.active || v.kind === 'boat' || (v.x - x) ** 2 + (v.z - z) ** 2 > 60) continue;
      const sin = Math.sin(v.heading);
      const cos = Math.cos(v.heading);
      const vx = v.x + sin * v.oz;
      const vz = v.z + cos * v.oz;
      if (this.entersBox(w, x, z, vx, vz, cos, -sin, v.hx, v.hz)) return false;
      // nie wchodź przed maskę: poczekaj, aż auto przejedzie
      const reach = 4.5 + v.curSpeed * 0.8;
      if (this.inWay(v, x, z, reach, 0.15) && !this.inWay(v, w.x, w.z, reach, 0.15)) return false;
    }
    // zejście z trasy nie może wepchnąć w ścianę
    if (Math.abs(off) > 0.05 && Math.abs(off) >= Math.abs(w.off) && this.world?.overlaps(x, z, 0.3, GROUND)) return false;
    w.s = s;
    w.off = off;
    w.x = x;
    w.z = z;
    return true;
  }

  // ── zaczepianie postaci (Engine) ───────────────────────────────────────────

  /** Najbliższy widoczny przechodzień w promieniu `maxDist`. */
  findNearestAmbientNpc(x: number, z: number, maxDist: number): { id: string; role: AmbientRole; label: string; x: number; z: number } | null {
    let best: Walker | null = null;
    let bestSq = maxDist * maxDist;
    for (let i = 0; i < this.walkers.length; i++) {
      if (!this.densityAllows(i)) continue;
      const w = this.walkers[i];
      const d = (w.x - x) ** 2 + (w.z - z) ** 2;
      if (d <= bestSq) {
        best = w;
        bestSq = d;
      }
    }
    return best && { id: best.id, role: best.role, label: best.label, x: best.x, z: best.z };
  }

  /** Najbliższa postać specjalna (`GUIDE_NPCS`) w promieniu `maxDist`. */
  findNearestGuideNpc(x: number, z: number, maxDist: number): { id: string; name: string; role: string; badge: 'SKLEP' | 'INFO' | 'TRANSPORT'; x: number; z: number } | null {
    let best: GuideNpcDef | null = null;
    let bestSq = maxDist * maxDist;
    for (const { def } of this.guides) {
      const d = (def.x - x) ** 2 + (def.z - z) ** 2;
      if (d <= bestSq) {
        best = def;
        bestSq = d;
      }
    }
    return best && { id: best.id, name: best.name, role: best.role, badge: best.badge, x: best.x, z: best.z };
  }

  /** Zatrzymuje przechodnia na `pauseSec` sekund i obraca go twarzą do gracza. */
  engageAmbientNpc(id: string, playerX: number, playerZ: number, pauseSec = 5): void {
    const w = this.walkers.find((o) => o.id === id);
    if (!w) return;
    w.pause = Math.max(w.pause, pauseSec);
    w.faceHeading = Math.atan2(playerX - w.x, playerZ - w.z);
  }

  /** Obraca postać specjalną do gracza; po chwili bez rozmowy wraca do swojego ustawienia. */
  engageGuideNpc(id: string, playerX: number, playerZ: number): void {
    const g = this.guides.find((o) => o.def.id === id);
    if (!g) return;
    g.target = Math.atan2(playerX - g.def.x, playerZ - g.def.z);
    g.engaged = GUIDE_ATTENTION;
  }

  // ── aktualizacja ───────────────────────────────────────────────────────────

  update(dt: number, elapsed: number, playerX: number, playerZ: number, waterHeight: number, isNight: boolean): void {
    if (this.disposed) return;
    // światła: mocniejsze nocą (jeden współdzielony materiał na wszystkie pojazdy)
    // migająca belka Nysy MO (współdzielony materiał policeBlueMat)
    const beaconOn = Math.sin(elapsed * 9.5) > 0.1;
    if (isNight) {
      this.headlightMat.color.setRGB(1.0, 0.94, 0.76);
      this.taillightMat.color.setRGB(1.0, 0.14, 0.1);
      this.lanternMat.color.setRGB(1.0, 0.68, 0.24);
      this.lanternGlowMat.opacity = 0.4;
      if (beaconOn) this.policeBlueMat.color.setRGB(0.5, 0.72, 1.35);
      else this.policeBlueMat.color.setRGB(0.05, 0.08, 0.2);
    } else {
      this.headlightMat.color.setRGB(0.48, 0.44, 0.33);
      this.taillightMat.color.setRGB(0.5, 0.09, 0.07);
      this.lanternMat.color.setRGB(0.62, 0.42, 0.16);
      this.lanternGlowMat.opacity = 0.14;
      if (beaconOn) this.policeBlueMat.color.setRGB(0.32, 0.5, 0.95);
      else this.policeBlueMat.color.setRGB(0.08, 0.1, 0.22);
    }

    // ── mieszkańcy
    const out = this.sampleOut;
    for (let i = 0; i < this.walkers.length; i++) {
      const w = this.walkers[i];
      if (!this.densityAllows(i)) {
        if (w.root.visible) w.root.visible = false;
        continue;
      }
      const dx = w.x - playerX;
      const dz = w.z - playerZ;
      const distSq = dx * dx + dz * dz;
      if (distSq > CULL_DIST_SQ) {
        if (w.root.visible) w.root.visible = false;
        continue;
      }
      if (!w.root.visible) w.root.visible = true;
      updatePersonLod(w, distSq);

      if (w.pause > 0) {
        w.pause -= dt;
        if (w.pause <= 0) {
          w.pause = 0;
          w.faceHeading = null;
          w.pauseIn = 16 + w.rng() * 26;
        }
      } else {
        w.pauseIn -= dt;
        if (w.pauseIn <= 0) {
          w.pause = 2 + w.rng() * 3;
          w.pauseIn = 16 + w.rng() * 26;
        }
      }

      const walking = this.walkStep(i, w, dt);
      if (walking) w.blockedT = Math.max(0, w.blockedT - dt * 2);
      else if (w.pause <= 0) {
        w.blockedT += dt;
        if (w.blockedT > 3) {
          w.blockedT = 0;
          w.dir = w.dir > 0 ? -1 : 1;
        }
      }
      const ground = getTerrainHeight(w.x, w.z);
      w.root.position.set(w.x, ground, w.z);
      w.path.sample(w.s, out);

      const targetHeading = w.faceHeading ?? Math.atan2(out.tx * w.dir, out.tz * w.dir);
      w.heading = dampAngle(w.heading, targetHeading, 6.5, dt);
      w.root.rotation.y = w.heading;

      // amplituda i krok ściśle zsynchronizowane z prędkością (stopa płasko, bez ślizgania)
      const ampTarget = walking ? 1 : 0;
      w.moving01 += (ampTarget - w.moving01) * Math.min(1, dt * 5);
      if (!w.isFar) {
        const amp = w.moving01;
        if (amp > 0.01) w.phase += walkPhaseStep(w.speed * amp, dt, w.stride, w.legLength);
        animatePersonWalk(w, w.phase, amp, w.stride, elapsed, { idleSeed: i });
      }
    }

    // ── postacie specjalne: stoją, oddychają, obracają się do rozmówcy; nad głową wskaźnik
    for (const g of this.guides) {
      const dist = Math.hypot(g.def.x - playerX, g.def.z - playerZ);
      const shown = dist * dist <= CULL_DIST_SQ;
      g.root.visible = shown;
      g.marker.visible = shown;
      if (!shown) continue;
      updatePersonLod(g, dist * dist);
      if (g.engaged > 0) {
        g.engaged -= dt;
        if (g.engaged <= 0) g.target = g.home;
      }
      g.heading = dampAngle(g.heading, g.target, 5, dt);
      g.root.rotation.y = g.heading;
      if (!g.isFar) animatePersonIdle(g, elapsed, g.phase);
      // z daleka wskaźnik rośnie, żeby pozostał czytelny
      const size = Math.min(2.4, Math.max(1, dist / 26));
      g.marker.scale.setScalar(size);
      g.marker.position.y = g.baseY + MARKER_HEIGHT + (size - 1) * 0.5 + Math.sin(elapsed * 1.7 + g.phase) * 0.07;
      g.marker.rotation.y = elapsed * 0.9 + g.phase;
    }

    // ── pojazdy
    for (let i = 0; i < this.vehicles.length; i++) {
      const v = this.vehicles[i];
      const distSq = (v.x - playerX) ** 2 + (v.z - playerZ) ** 2;
      v.active = this.densityAllows(i) && !(v.waterOnly && waterHeight <= 1.0) && distSq <= CULL_DIST_SQ;
      if (v.root.visible !== v.active) v.root.visible = v.active;
      if (v.active) updateVehicleLod(v, distSq);
    }
    for (let i = 0; i < this.vehicles.length; i++) {
      const v = this.vehicles[i];
      if (!v.active) continue;
      const prevH = v.heading;
      this.driveVehicle(i, v, dt);
      v.root.rotation.y = v.heading;

      if (v.kind === 'boat') {
        const bob = v.bob;
        const y = waterHeight + 0.04 + Math.sin(elapsed * 1.15 + bob) * 0.07;
        v.root.position.set(v.x, y, v.z);
        v.root.rotation.z = Math.sin(elapsed * 0.95 + bob) * 0.045;
        v.root.rotation.x = Math.sin(elapsed * 0.7 + bob * 1.7) * 0.025;
      } else {
        v.root.position.set(v.x, 0, v.z);
        parkOnSlope(v.root, getTerrainHeight, v.x, v.z, v.heading, v.hz * 0.62, v.hx * 0.8);
        if (!v.isFar) {
          const spin = (v.curSpeed * dt) / Math.max(0.1, v.wheelRadius);
          for (let k = 0; k < v.wheels.length; k++) v.wheels[k].rotation.x += spin * ((v.wheels[k].userData.spin as number | undefined) ?? 1);
          if (v.frontPivots && v.frontPivots.length > 0 && dt > 0.0001) {
            const steer = Math.max(-0.36, Math.min(0.36, (wrapAngle(v.heading - prevH) / dt) * 0.28));
            for (let k = 0; k < v.frontPivots.length; k++) {
              v.frontPivots[k].rotation.y += (steer - v.frontPivots[k].rotation.y) * Math.min(1, dt * 8);
            }
          }
        }
      }
    }

    // ── zaparkowane auta (statyczne, culling 460 u, LOD > 60 m)
    for (let i = 0; i < this.parked.length; i++) {
      const p = this.parked[i];
      const dx = p.x - playerX;
      const dz = p.z - playerZ;
      const distSq = dx * dx + dz * dz;
      const shouldShow = distSq <= CULL_DIST_SQ;
      if (p.root.visible !== shouldShow) p.root.visible = shouldShow;
      if (shouldShow) updateVehicleLod(p, distSq);
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.group.removeFromParent();
    this.group.clear();
    for (const im of this.instanced) im.dispose();
    this.instanced.length = 0;
    for (const g of this.geos.values()) g.dispose();
    this.geos.clear();
    this.models.clear();
    for (const t of this.textures) t.dispose();
    this.textures.length = 0;
    for (const m of this.mats.values()) m.dispose();
    this.mats.clear();
    disposePersonCache(this.personCache);
    disposeVehicleCache(this.vehicleCache);
    this.personMats.npc.dispose();
    this.vehicleMats.paint.dispose();
    this.vehicleMats.chrome.dispose();
    this.vehicleMats.matte.dispose();
    this.vehicleMats.glass.dispose();
    this.headlightMat.dispose();
    this.taillightMat.dispose();
    this.lanternMat.dispose();
    this.lanternGlowMat.dispose();
    this.policeBlueMat.dispose();
    this.walkers.length = 0;
    this.guides.length = 0;
    this.vehicles.length = 0;
    this.parked.length = 0;
  }
}
