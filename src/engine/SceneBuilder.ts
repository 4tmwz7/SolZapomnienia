/**
 * SceneBuilder.ts — buduje cały zewnętrzny świat „Soli Zapomnienia” (2800 × 2800, 20 regionów)
 * w jednym wywołaniu `buildExteriorWorld(params)`.
 *
 * Zawiera:
 *   • siatkę terenu 2800×2800 (14×14 kafli z trzema poziomami detalu i cullingiem do zasięgu mgły + górskie obrzeże) z kolorem wierzchołków i detalem trawy/gliny/szutru/soli z shadera,
 *   • wodę, niebo, drobinki popiołu i pierścień sonaru (materiały z Shaders.ts),
 *   • 8 gęsto zabudowanych regionów z landmarkami (wieża dzwonna, kino „Bałtyk”, ZK „Solnik”,
 *     parowóz z wagonami, latarnia rzeczna z obracającym się snopem, Monolit Paktu, iglica kościoła…),
 *   • 7 regionów obrzeża: portal tunelu z Pociągiem nr 47, Sanatorium „Brzezina”, Zapora 47 z halą
 *     turbin i linią wysokiego napięcia, Odwrócony Las z ambonami, Stary Cmentarz, Osada „Mielizna”
 *     na palach i Baza Radarowa R-47 z obracającą się czaszą,
 *   • 5 regionów „drugiego brzegu”: Zatopiona Katedra, Lustrzane Miasto z odwróconym odbiciem na niebie,
 *     Obiekt 04, Zawalony Most „Krakus” i Solna Pustynia z Wieżą Zatrzymanego Czasu,
 *   • snopy słońca, niską mgłę dolinną i stożki światła pod latarniami (po jednym draw callu),
 *   • statyczne bryły scalane przed startem w siatki po materiale i komórce 140 m (`StaticBaker`),
 *     roślinność, głazy i kryształy jako instancje dzielone na komórki z frustum cullingiem,
 *   • stałą pulę świateł punktowych przenoszoną do źródeł najbliższych graczowi,
 *   • postać gracza z mosiężną latarnią, markery interakcji, drzwi wnętrz, przystanki PKS,
 *   • kolizje AABB tylko dla dużych budynków/murów — z automatyczną ochroną dojść do wszystkich
 *     celów interakcji (min. ~4,4–4,6 jednostki luzu).
 *
 * Kolizje ze światem: każdy dodany collider jest sprawdzany względem listy punktów chronionych
 * (artefakty, echa, POI, NPC, śluzy, drzwi/wejścia wnętrz, przystanki, spawn) — jeśli naruszałby
 * wymagany luz, zostaje pominięty (`addCollider`) albo przycięty wokół wejścia (`addColliderCarved`).
 */

import * as THREE from 'three';
import { boulderSkin } from './weathering';
import type {
  ArtifactDef,
  EchoDef,
  FastTravelDef,
  InteriorDef,
  InteriorId,
  NpcDef,
  PoiDef,
  RegionId,
  SluiceDef,
} from '../types/game';
import { WATER_HEIGHTS } from '../types/game';
import { CollisionWorld, DECK, GROUND, ShapeGenerator, WATER_MASKS, type Band } from './Collision';
import {
  animatePersonIdle,
  animatePersonWalk,
  buildDetailedPerson,
  setPersonShadows,
  updatePersonLod,
  playerPhaseStep,
  playerStride,
  type DetailedPersonRig,
  type PersonMaterials,
} from './models/People';
import { storyPersonSpec } from './models/StoryLooks';
import {
  ARCHIPELAGO_ISLANDS,
  BRIDGE_AXIS,
  BUNKER_GATE,
  CATHEDRAL_POS,
  CEMETERY_GATE,
  DAM_FACE,
  MIRROR_SQUARE,
  MONOLITH_POS,
  PLAYER_SPAWN,
  REGION_DEFS,
  TERRAIN_CORRIDORS,
  TIME_TOWER,
  TUNNEL_PORTAL,
  WADE_DEPTH,
  WORLD_HALF_SIZE,
  getTerrainHeight,
  sampleTerrain,
  VALLEY_CELLS,
  type CorridorDef,
  type TerrainSample,
  HANDCAR_PATH,
} from './Terrain';
import { createTextureLibrary, type SurfaceMaps, type TextureLibrary } from './ProceduralTextures';
import { shareTextureLibrary } from './InteriorBuilder';
import { buildHighwayZone, getHighwayZoneHeight } from './HighwayZoneBuilder';
import { buildMountainZone, getMountainZoneHeight } from './MountainZoneBuilder';
import { buildCapitalWorld } from './CapitalWorldBuilder';
import { buildWildlands } from './WildlandsBuilder';
import { treeKit, type TreeItem } from './landTrees';
import { hash2 } from './wildTerrain';
import { openWater } from './landTerrain';
import { buildMassif, type Massif } from './MassifBuilder';
import {
  ATMOSPHERE,
  FOG_DENSITY,
  applyAtmosphere,
  createGodRaysGeometry,
  createGodRaysMaterial,
  createGroundMistGeometry,
  createGroundMistMaterial,
  createHeightTextureFromGrid,
  createLampConeGeometry,
  createLampConeMaterial,
  createMotesGeometry,
  createMotesMaterial,
  createSkyGeometry,
  createSkyMaterial,
  createSmokeGeometry,
  createSmokeMaterial,
  createSonarRingMaterial,
  createWaterGeometry,
  createWaterMaterial,
  syncAtmosphere,
  type GodRaySource,
  type LampConeSource,
} from './Shaders';
import { SEA_Y, SEA_ZONE_X } from './SeaBuilder';
import { inMassif, lakeAt } from './massifTerrain';

// ─────────────────────────────────────────────────────────────────────────────
//  KONTRAKT (wspólny z Engine.ts)
// ─────────────────────────────────────────────────────────────────────────────

export interface BuiltExteriorWorld {
  group: THREE.Group;
  waterMesh: THREE.Mesh;
  waterMaterial: THREE.ShaderMaterial;
  skyMesh: THREE.Mesh;
  skyMaterial: THREE.ShaderMaterial;
  motesPoints: THREE.Points;
  motesMaterial: THREE.ShaderMaterial;
  sonarRingMesh: THREE.Mesh;
  sonarRingMaterial: THREE.ShaderMaterial;
  playerGroup: THREE.Group;
  playerLanternLight: THREE.PointLight;
  colliders: Array<{ minX: number; maxX: number; minZ: number; maxZ: number }>;
  /** pełne kolizje świata (kształty z geometrii + resztki starych AABB) */
  collision: CollisionWorld;
  /** masyw północno-wschodni: silnik sam woła update (potrzebuje kamery) */
  massif: Massif;
  update: (params: {
    elapsed: number;
    dt: number;
    waterHeight: number;
    playerX: number;
    playerZ: number;
    sonarOrigin: THREE.Vector3;
    sonarRadius: number;
    sonarAlpha: number;
    collectedArtifacts: Set<string>;
    heardEchoes: Set<string>;
    activatedSluices: Set<string>;
    attack?: PlayerAttack;
  }) => void;
}

/** Atak bohatera: broń i sekundy od zadania ciosu. */
export interface PlayerAttack {
  weapon: string;
  age: number;
}

export interface BuildExteriorWorldParams {
  artifacts: ArtifactDef[];
  echoes: EchoDef[];
  pois: PoiDef[];
  sluices: SluiceDef[];
  npcs: NpcDef[];
  interiors: Record<InteriorId, InteriorDef>;
  fastTravelStops: FastTravelDef[];
  /** wysokość pokładu estakady drezyny (albo null) — do kolizji na pokładzie */
  deckAt?: (x: number, z: number) => number | null;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Typy pomocnicze
// ─────────────────────────────────────────────────────────────────────────────

interface Collider {
  /** obrys rekwizytu instancjonowanego (kolizję gry daje jego bryła) */
  kit?: boolean;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

interface ProtectedPoint {
  x: number;
  z: number;
  pad: number;
}

interface InstanceList {
  matrices: THREE.Matrix4[];
  colors: THREE.Color[] | null;
}

interface MeshOpts {
  cast?: boolean;
  receive?: boolean;
  rx?: number;
  ry?: number;
  rz?: number;
}

type CorridorIndex = Record<string, CorridorDef>;

/** Indeks korytarzy terenu po identyfikatorze (do budowy torów, słupów, kładek, latarni). */
let corridors: CorridorIndex | null = null;
// dopiero przy użyciu: moduły terenu i scen importują się nawzajem, więc przy ładowaniu danych może jeszcze nie być
const corridorIndex = (): CorridorIndex => (corridors ??= Object.fromEntries(TERRAIN_CORRIDORS.map((c) => [c.id, c])));

// ─────────────────────────────────────────────────────────────────────────────
//  Drobne narzędzia matematyczne / losowe (deterministyczne)
// ─────────────────────────────────────────────────────────────────────────────

function clamp(v: number, a: number, b: number): number {
  return v < a ? a : v > b ? b : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(a: number, b: number, x: number): number {
  if (a === b) return x < a ? 0 : 1;
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function hashInt(ix: number, iz: number, seed: number): number {
  let h = Math.imul(ix | 0, 374761393) ^ Math.imul(iz | 0, 668265263) ^ Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}

/** Gładki szum 2D w [0, 1] (do kolorowania terenu). */
function noise2(x: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hashInt(ix, iz, seed);
  const b = hashInt(ix + 1, iz, seed);
  const c = hashInt(ix, iz + 1, seed);
  const d = hashInt(ix + 1, iz + 1, seed);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Współdzielone geometrie i materiały
// ─────────────────────────────────────────────────────────────────────────────

const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
const UNIT_CYL = new THREE.CylinderGeometry(1, 1, 1, 14);
const UNIT_CYL6 = new THREE.CylinderGeometry(1, 1, 1, 8);
const UNIT_CYL28 = new THREE.CylinderGeometry(1, 1, 1, 28);
const UNIT_SPHERE = new THREE.SphereGeometry(0.5, 18, 12);
const UNIT_PLANE = new THREE.PlaneGeometry(1, 1);

type V3 = [number, number, number];

/** Płaskie wielokąty (CCW od zewnątrz) → nieindeksowana geometria z ostrymi krawędziami. */
function polyGeometry(polys: V3[][]): THREE.BufferGeometry {
  const v: number[] = [];
  for (const p of polys) for (let i = 1; i < p.length - 1; i++) v.push(...p[0], ...p[i], ...p[i + 1]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  geo.computeVertexNormals();
  return geo;
}

/** Dwuspadowy dach — jednostkowy pryzmat: x ∈ [-.5,.5] (kalenica), z ∈ [-.5,.5], y ∈ [0,1]. */
const UNIT_GABLE = (() => {
  const A: V3 = [-0.5, 0, -0.5];
  const B: V3 = [0.5, 0, -0.5];
  const C: V3 = [0.5, 0, 0.5];
  const D: V3 = [-0.5, 0, 0.5];
  const E: V3 = [-0.5, 1, 0];
  const F: V3 = [0.5, 1, 0];
  return polyGeometry([[A, E, F, B], [C, F, E, D], [A, D, E], [B, F, C], [A, B, C, D]]);
})();

/** Metadane używane przy wypieku statycznej geometrii (skala UV, słoje, zawilgocenie). */
interface BakeInfo {
  /** Metry na kafel tekstury; 0 = zachowaj oryginalne UV geometrii. */
  tile: number;
  /** Obracaj teksturę tak, by słoje biegły wzdłuż najdłuższej krawędzi. */
  grain?: boolean;
  /** Materiał ma atrybut `aWall` (wilgoć, zacieki). */
  wall?: boolean;
}

function bakeInfo(mat: THREE.Material): BakeInfo | undefined {
  return mat.userData.bake as BakeInfo | undefined;
}

function makeMaterials(tex: TextureLibrary) {
  /** Materiał PBR z kompletem map; `color` tylko barwi teksturę. */
  const surf = (
    s: SurfaceMaps,
    color: number,
    bump: number,
    o: Partial<THREE.MeshStandardMaterialParameters> = {},
    info: Partial<BakeInfo> = {},
    grime = 0,
  ): THREE.MeshStandardMaterial => {
    const m = new THREE.MeshStandardMaterial({
      color, map: s.map, bumpMap: s.orm, bumpScale: bump, roughnessMap: s.orm, roughness: 1, metalness: 0, vertexColors: true, ...o,
    });
    if (m.metalness > 0) m.metalnessMap = s.orm;
    m.userData.bake = { tile: info.tile ?? s.tile, grain: info.grain ?? false, wall: grime > 0 } satisfies BakeInfo;
    return applyAtmosphere(m, grime > 0 ? { grime: tex.grime, grimeStrength: grime } : {});
  };
  const wood = (s: SurfaceMaps, color: number, o: Partial<THREE.MeshStandardMaterialParameters> = {}) => surf(s, color, 3.2, o, { grain: true });
  const plain = (color: number, o: Partial<THREE.MeshStandardMaterialParameters> = {}): THREE.MeshStandardMaterial => {
    const m = new THREE.MeshStandardMaterial({ color, roughness: 0.9, metalness: 0, vertexColors: true, ...o });
    m.userData.bake = { tile: 1 } satisfies BakeInfo;
    return applyAtmosphere(m, {});
  };
  const basic = (color: number): THREE.MeshBasicMaterial => {
    const m = new THREE.MeshBasicMaterial({ color, vertexColors: true });
    m.userData.bake = { tile: 1 } satisfies BakeInfo;
    return applyAtmosphere(m, {});
  };
  const unitMapped = (map: THREE.Texture): THREE.MeshBasicMaterial => {
    const m = new THREE.MeshBasicMaterial({ map, vertexColors: true });
    m.userData.bake = { tile: 0 } satisfies BakeInfo;
    return applyAtmosphere(m, {});
  };
  const windowDark = new THREE.MeshStandardMaterial({ map: tex.windows, roughness: 0.22, metalness: 0.1, vertexColors: true });
  windowDark.userData.bake = { tile: 0 } satisfies BakeInfo;
  applyAtmosphere(windowDark, { rim: 0.35 });

  return {
    woodDark: wood(tex.woodDark, 0xb9a894),
    woodMid: wood(tex.wood, 0xb39a7c),
    woodPale: wood(tex.wood, 0xf2e6cf),
    timber: wood(tex.woodDark, 0xe2cba6),
    painted: wood(tex.wood, 0xffffff),
    plaster: surf(tex.plaster, 0xffffff, 3.0, {}, {}, 1),
    plasterDim: surf(tex.plasterDamp, 0xd4cdbd, 3.2, {}, {}, 1),
    trim: surf(tex.plaster, 0xf4ecda, 1.6, {}, { tile: 7 }),
    brick: surf(tex.brick, 0xe6d6c8, 3.4, {}, {}, 0.85),
    plasterRed: surf(tex.plaster, 0xc4745a, 3.0, {}, {}, 1),
    panel: surf(tex.paving, 0xe9dfc8, 3, {}, { tile: 5.72 }, 0.95),
    paving: surf(tex.paving, 0xd8d2c4, 3),
    stone: surf(tex.stone, 0xffffff, 5.0, {}, {}, 0.6),
    stoneDark: surf(tex.stone, 0xa39c90, 5.0),
    concrete: surf(tex.concrete, 0xf2eee2, 3.6, {}, {}, 0.9),
    concreteDark: surf(tex.concrete, 0xaaa69a, 3.6, {}, {}, 0.7),
    asphalt: surf(tex.concrete, 0x77746c, 2.4),
    rust: surf(tex.metal, 0xb56a44, 2.6, { metalness: 0.35 }),
    rustDark: surf(tex.metal, 0x83523c, 2.6, { metalness: 0.3 }),
    iron: surf(tex.metal, 0x53534f, 1.4, { metalness: 0.6, roughness: 0.72 }),
    ironPale: surf(tex.metal, 0x92958e, 1.4, { metalness: 0.5, roughness: 0.72 }),
    brass: plain(0xc8a258, { roughness: 0.34, metalness: 0.78, emissive: 0x2a1a06 }),
    brassDim: plain(0x94773f, { roughness: 0.46, metalness: 0.62 }),
    salt: surf(tex.salt, 0xf4f1e6, 3.4, { roughness: 0.7, emissive: 0x10140f }),
    saltBlue: surf(tex.salt, 0xc9d6d4, 3.4, { roughness: 0.6, emissive: 0x0c1316 }),
    roofSlate: surf(tex.roofSlate, 0xf0e8dc, 6.0),
    roofRust: surf(tex.roofRust, 0xffffff, 7.0, { metalness: 0.4 }),
    roofTin: surf(tex.roofTin, 0xf2f2ec, 7.0, { metalness: 0.5 }),
    roofCopper: surf(tex.metal, 0x7fb09a, 2.4, { metalness: 0.3 }, { tile: 1.1 }),
    canvas: surf(tex.cloth, 0x9c8d70, 1.4, { side: THREE.DoubleSide }),
    canvasRed: surf(tex.cloth, 0xb2604a, 1.4, { side: THREE.DoubleSide }),
    hull: wood(tex.woodDark, 0xcdb89a),
    hullRust: surf(tex.metal, 0x9c5f45, 3.2, { metalness: 0.3 }),
    glassDark: plain(0x2a3a40, { roughness: 0.16, metalness: 0.35 }),
    paper: plain(0xd6cdb4),
    rope: surf(tex.cloth, 0xa8946e, 2),
    skin: plain(0xa9805f, { roughness: 0.72 }),
    felt: surf(tex.cloth, 0x3d352c, 1.2),
    leather: surf(tex.cloth, 0x5a3b26, 0.8, { roughness: 0.75 }),
    hair: plain(0x54483b, { roughness: 1 }),
    glowWarm: basic(0xffc477),
    glowAmber: basic(0xffd58a),
    glowDim: basic(0x9a6c38),
    litDoor: unitMapped(tex.litDoor),
    windowLit: unitMapped(tex.windows),
    windowDark,
    posterA: unitMapped(tex.posters[0]),
    posterB: unitMapped(tex.posters[1]),
  };
}

type Materials = ReturnType<typeof makeMaterials>;

/** Odcienie tynków w wiosce i mieście (wyblakłe wapno, ochra, łosoś, szałwia, błękit). */
const HOUSE_TINTS = [0xf3e9d2, 0xe9cf9c, 0xdfb79c, 0xc8d0b4, 0xb9c8cd, 0xf0e2c0];
/** Farba olejna na drzwiach i okiennicach. */
const PAINT_TINTS = [0x5d7a68, 0x7c4334, 0x46627a, 0x8a6a35, 0x4d5a44];
const FRAME_WHITE = new THREE.Color(0xe9e1cf);

/** Włącza materiał spoza `makeMaterials` do wypieku i wspólnej atmosfery. */
function worldMaterial<T extends THREE.Material>(mat: T, tile = 1): T {
  mat.vertexColors = true;
  mat.userData.bake = { tile } satisfies BakeInfo;
  return applyAtmosphere(mat, {});
}

// ─────────────────────────────────────────────────────────────────────────────
//  Kadłuby łodzi (przekroje rozpięte wzdłuż stępki, dziób w stronę −Z)
// ─────────────────────────────────────────────────────────────────────────────

interface HullOpts {
  len: number;
  wid: number;
  depth: number;
  /** szerokość dziobu i rufy względem śródokręcia */
  bow: number;
  stern: number;
  sheer: number;
  rise: number;
  /** grubość burty; 0 = kadłub pełny (barka z pokładem) */
  wall: number;
}

function makeHull(o: HullOpts): { shell: THREE.BufferGeometry; deck: THREE.BufferGeometry } {
  const N = 14;
  const section = (t: number, inset: number): V3[] => {
    const k = t < 0.45 ? lerp(o.bow, 1, Math.pow(Math.sin((t / 0.45) * Math.PI * 0.5), 0.85)) : t > 0.6 ? lerp(1, o.stern, Math.pow((t - 0.6) / 0.4, 2)) : 1;
    const w = Math.max(0.01, (o.wid / 2) * k - inset);
    const c = 2 * t - 1;
    const topY = o.depth + o.sheer * c * c;
    const keel = o.rise * Math.pow(Math.abs(c), 3) + inset;
    const z = (t - 0.5) * (o.len - inset * 2);
    const mid = lerp(keel, topY, 0.42);
    return [[-w, topY, z], [-w * 0.9, mid, z], [-w * 0.6, keel, z], [w * 0.6, keel, z], [w * 0.9, mid, z], [w, topY, z]];
  };
  const shell: V3[][] = [];
  const deck: V3[][] = [];
  const skin = (inset: number, flip: boolean): V3[][] => {
    const rows = Array.from({ length: N + 1 }, (_, i) => section(i / N, inset));
    for (let i = 0; i < N; i++) {
      for (let k = 0; k < 5; k++) {
        const q: V3[] = [rows[i][k], rows[i][k + 1], rows[i + 1][k + 1], rows[i + 1][k]];
        shell.push(flip ? q : [...q].reverse());
      }
    }
    // pawęż i dziobnica
    shell.push(flip ? [...rows[N]].reverse() : rows[N]);
    shell.push(flip ? rows[0] : [...rows[0]].reverse());
    return rows;
  };
  const outer = skin(0, false);
  if (o.wall > 0) {
    const inner = skin(o.wall, true);
    for (let i = 0; i < N; i++) {
      shell.push([outer[i][0], outer[i + 1][0], inner[i + 1][0], inner[i][0]]);
      shell.push([inner[i][5], inner[i + 1][5], outer[i + 1][5], outer[i][5]]);
    }
    shell.push([inner[0][0], inner[0][5], outer[0][5], outer[0][0]], [outer[N][0], outer[N][5], inner[N][5], inner[N][0]]);
  }
  for (let i = 0; i < N; i++) {
    const y = (p: V3): V3 => [p[0], p[1] - 0.1, p[2]];
    deck.push([y(outer[i][0]), y(outer[i + 1][0]), y(outer[i + 1][5]), y(outer[i][5])]);
  }
  const s = polyGeometry(shell);
  s.userData.grainFlat = true;
  return { shell: s, deck: polyGeometry(deck) };
}


// ─────────────────────────────────────────────────────────────────────────────
//  Szyldy (canvas)
// ─────────────────────────────────────────────────────────────────────────────

interface SignOpts {
  w?: number;
  h?: number;
  bg?: string;
  fg?: string;
  border?: string;
  font?: string;
  sub?: string;
}

function makeSignTexture(lines: string[], opts: SignOpts = {}): THREE.CanvasTexture {
  const w = opts.w ?? 512;
  const h = opts.h ?? 128;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  g.fillStyle = opts.bg ?? '#3b3128';
  g.fillRect(0, 0, w, h);
  // ślady rdzy / zabrudzenia
  const rnd = makeRng(w * 7 + h * 13 + lines.length);
  for (let i = 0; i < 26; i++) {
    g.fillStyle = `rgba(${20 + Math.floor(rnd() * 40)},${16 + Math.floor(rnd() * 30)},${10 + Math.floor(rnd() * 20)},${0.05 + rnd() * 0.1})`;
    const rx = rnd() * w;
    const ry = rnd() * h;
    g.fillRect(rx, ry, 4 + rnd() * 30, 2 + rnd() * 14);
  }
  const border = opts.border ?? '#c8a258';
  g.strokeStyle = border;
  g.lineWidth = Math.max(3, h * 0.035);
  g.strokeRect(g.lineWidth * 1.5, g.lineWidth * 1.5, w - g.lineWidth * 3, h - g.lineWidth * 3);
  g.fillStyle = opts.fg ?? '#ecdcb8';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const family = opts.font ?? '"Courier New", "DejaVu Sans Mono", monospace';
  const n = lines.length;
  const availH = h * 0.68;
  let size = Math.min(h * 0.5, (availH / n) * 0.9, (w * 1.72) / Math.max(6, Math.max(...lines.map((l) => l.length))));
  size = Math.max(10, size);
  g.font = `bold ${size}px ${family}`;
  const totalH = size * 1.12 * n;
  lines.forEach((line, i) => {
    const y = h / 2 + (i - (n - 1) / 2) * size * 1.12 - totalH * 0.02;
    g.fillText(line, w / 2, y, w * 0.88);
  });
  if (opts.sub) {
    g.font = `italic ${Math.max(9, size * 0.42)}px Georgia, serif`;
    g.fillStyle = opts.border ?? '#c8a258';
    g.fillText(opts.sub, w / 2, h - size * 0.42);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Podstawowe konstruktory meshy
// ─────────────────────────────────────────────────────────────────────────────

function addBox(
  parent: THREE.Object3D,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  ry = 0,
  o: MeshOpts = {},
): THREE.Mesh {
  const m = new THREE.Mesh(UNIT_BOX, mat);
  m.position.set(x, y, z);
  m.scale.set(w, h, d);
  m.rotation.set(o.rx ?? 0, o.ry ?? ry, o.rz ?? 0, 'YXZ');
  m.castShadow = o.cast ?? true;
  m.receiveShadow = o.receive ?? true;
  parent.add(m);
  return m;
}

/** Ścięty walec / stożek: rBot u dołu, rTop u góry, h — wysokość, środek w (x,y,z). */
function addCyl(
  parent: THREE.Object3D,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  rBot: number,
  rTop: number,
  h: number,
  seg = 8,
  o: MeshOpts = {},
): THREE.Mesh {
  let geo: THREE.BufferGeometry;
  let sx = 1;
  let sy = 1;
  let sz = 1;
  const big = Math.max(rBot, rTop);
  if (Math.abs(rBot - rTop) < 1e-4) {
    geo = big > 0.95 ? UNIT_CYL28 : seg <= 6 ? UNIT_CYL6 : UNIT_CYL;
    sx = rBot;
    sy = h;
    sz = rBot;
  } else {
    // strzeliste hełmy zostają graniaste, resztę zaokrąglamy
    const faceted = seg <= 8 && rBot > 2;
    geo = new THREE.CylinderGeometry(rTop, rBot, h, faceted ? seg : big > 0.95 ? 28 : Math.max(seg, big > 0.2 ? 14 : 8), 1);
    if (faceted) {
      geo = geo.toNonIndexed();
      geo.computeVertexNormals();
    }
  }
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.scale.set(sx, sy, sz);
  m.rotation.set(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0, 'YXZ');
  m.castShadow = o.cast ?? true;
  m.receiveShadow = o.receive ?? true;
  parent.add(m);
  return m;
}

function addSphere(
  parent: THREE.Object3D,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  r: number,
  sx = 1,
  sy = 1,
  sz = 1,
  o: MeshOpts = {},
): THREE.Mesh {
  const m = new THREE.Mesh(UNIT_SPHERE, mat);
  m.position.set(x, y, z);
  m.scale.set(r * 2 * sx, r * 2 * sy, r * 2 * sz);
  m.rotation.set(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0, 'YXZ');
  m.castShadow = o.cast ?? true;
  m.receiveShadow = o.receive ?? true;
  parent.add(m);
  return m;
}

function addGable(
  parent: THREE.Object3D,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  ry = 0,
  o: MeshOpts = {},
): THREE.Mesh {
  const m = new THREE.Mesh(UNIT_GABLE, mat);
  m.position.set(x, y, z);
  m.scale.set(w, h, d);
  m.rotation.set(o.rx ?? 0, o.ry ?? ry, o.rz ?? 0, 'YXZ');
  m.castShadow = o.cast ?? true;
  m.receiveShadow = o.receive ?? true;
  parent.add(m);
  return m;
}

function addTorus(
  parent: THREE.Object3D,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  radius: number,
  tube: number,
  o: MeshOpts = {},
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.TorusGeometry(radius, tube, 8, 28), mat);
  m.position.set(x, y, z);
  m.rotation.set(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0, 'YXZ');
  m.castShadow = o.cast ?? true;
  m.receiveShadow = o.receive ?? true;
  parent.add(m);
  return m;
}

function addHalo(
  parent: THREE.Object3D,
  tex: THREE.Texture,
  color: THREE.ColorRepresentation,
  x: number,
  y: number,
  z: number,
  sx: number,
  sy: number,
  opacity: number,
): THREE.Sprite {
  const mat = new THREE.SpriteMaterial({
    map: tex,
    color,
    transparent: true,
    opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  applyAtmosphere(mat, { additive: true });
  const s = new THREE.Sprite(mat);
  s.position.set(x, y, z);
  s.scale.set(sx, sy, 1);
  s.renderOrder = 3;
  parent.add(s);
  return s;
}

/** Teksturowany szyld (płaska tablica w lokalnym układzie grupy). */
function addSignBoard(
  parent: THREE.Object3D,
  tex: THREE.Texture,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  ry = 0,
  o: { doubleSided?: boolean; emissiveBoost?: boolean; rx?: number } = {},
): THREE.Mesh {
  const side = o.doubleSided === false ? THREE.FrontSide : THREE.DoubleSide;
  const mat = applyAtmosphere(
    o.emissiveBoost
      ? new THREE.MeshBasicMaterial({ map: tex, side, color: 0xf2e8d4 })
      : new THREE.MeshStandardMaterial({ map: tex, side, roughness: 0.8, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.16 }),
    {},
  );
  const m = new THREE.Mesh(UNIT_PLANE, mat);
  m.position.set(x, y, z);
  m.scale.set(w, h, 1);
  m.rotation.set(o.rx ?? 0, ry, 0, 'YXZ');
  parent.add(m);
  return m;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Instancjonowanie
// ─────────────────────────────────────────────────────────────────────────────

function makeList(withColors: boolean): InstanceList {
  return { matrices: [], colors: withColors ? [] : null };
}

const _instPos = new THREE.Vector3();
const _instQuat = new THREE.Quaternion();
const _instScale = new THREE.Vector3();
const _instEuler = new THREE.Euler();

function pushInstance(
  list: InstanceList,
  x: number,
  y: number,
  z: number,
  sx: number,
  sy: number,
  sz: number,
  ry = 0,
  rx = 0,
  rz = 0,
  color?: THREE.Color,
): void {
  _instPos.set(x, y, z);
  _instEuler.set(rx, ry, rz, 'YXZ');
  _instQuat.setFromEuler(_instEuler);
  _instScale.set(sx, sy, sz);
  const m = new THREE.Matrix4();
  m.compose(_instPos, _instQuat, _instScale);
  list.matrices.push(m);
  if (list.colors) list.colors.push(color ? color.clone() : new THREE.Color(1, 1, 1));
}

const INST_CELL = 125;

/** Teren rysuje się po bryłach, a przed niebem: jego shader jest najdroższy, więc liczy się tylko tam, gdzie widać grunt. */
const TERRAIN_ORDER = 900;

/**
 * Przesuwa na początek listy instancje leżące bliżej niż `reach` i tylko tyle każe rysować.
 * Kafel drzew ma 200 m, więc bez tego pełna geometria dalekich drzew przechodziła przez vertex shader
 * po to, żeby `withLod` ją tam odrzucił.
 */
function drawNearest(im: THREE.InstancedMesh, x: number, z: number, reach: number): void {
  const total = im.instanceMatrix.count;
  const mats = im.instanceMatrix.array as Float32Array;
  const cols = im.instanceColor?.array as Float32Array | undefined;
  const isNear = (i: number): boolean => (mats[i * 16 + 12] - x) ** 2 + (mats[i * 16 + 14] - z) ** 2 < reach * reach;
  let lo = 0;
  let hi = total - 1;
  let moved = false;
  while (lo <= hi) {
    if (isNear(lo)) lo++;
    else if (!isNear(hi)) hi--;
    else {
      for (let k = 0; k < 16; k++) {
        const v = mats[lo * 16 + k];
        mats[lo * 16 + k] = mats[hi * 16 + k];
        mats[hi * 16 + k] = v;
      }
      if (cols) {
        for (let k = 0; k < 3; k++) {
          const v = cols[lo * 3 + k];
          cols[lo * 3 + k] = cols[hi * 3 + k];
          cols[hi * 3 + k] = v;
        }
      }
      moved = true;
    }
  }
  im.count = lo;
  if (moved) {
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
  }
}

/** Dzieli listę na komórki mapy, żeby kamera i mapa cieni rysowały tylko okolicę. */
function buildChunks(list: InstanceList, geo: THREE.BufferGeometry, mat: THREE.Material, cast: boolean, cell = INST_CELL): THREE.InstancedMesh[] {
  const cells = new Map<string, number[]>();
  list.matrices.forEach((m, i) => {
    const key = `${Math.floor(m.elements[12] / cell)},${Math.floor(m.elements[14] / cell)}`;
    const c = cells.get(key);
    if (c) c.push(i);
    else cells.set(key, [i]);
  });
  return [...cells.values()].map((ids) => {
    const im = new THREE.InstancedMesh(geo, mat, ids.length);
    ids.forEach((src, i) => {
      im.setMatrixAt(i, list.matrices[src]);
      if (list.colors) im.setColorAt(i, list.colors[src]);
    });
    im.castShadow = cast;
    im.receiveShadow = true;
    im.matrixAutoUpdate = false;
    return im;
  });
}

// ─────────────────────────────────────────────────────────────────────────────
//  Wypiek statycznej geometrii
//
//  Świat opisują tysiące małych brył (addBox/addCyl/…). Przed pierwszym renderem scalamy je
//  w siatki pogrupowane po materiale i komórce 140×140 m: znikają setki draw calli, frustum
//  culling działa komórkami, a przy okazji każda bryła dostaje fazowane krawędzie, UV w skali
//  świata, odcień i atrybuty zawilgocenia ścian.
// ─────────────────────────────────────────────────────────────────────────────

const BAKE_CELL = 140;

/** Widoczna wielkość bryły [m]: średnia geometryczna dwóch największych wymiarów (żerdź 6×0,1 m to ledwie 0,8). */
function pieceSize(geo: THREE.BufferGeometry, scale: { x: number; y: number; z: number }): number {
  if (!geo.boundingBox) geo.computeBoundingBox();
  const bb = geo.boundingBox!;
  const d = [(bb.max.x - bb.min.x) * Math.abs(scale.x), (bb.max.y - bb.min.y) * Math.abs(scale.y), (bb.max.z - bb.min.z) * Math.abs(scale.z)].sort((a, b) => b - a);
  return Math.sqrt(d[0] * d[1]);
}
/** Dalej niż tyle własnych wielkości bryła ma niecałe dwa piksele; bliżej niż `PIECE_MIN` nie znika nic. */
const PIECE_REACH = 480;
const PIECE_MIN = 700;

/** 24 wierzchołki (po 4 na ścianę, z normalną ściany) + fazy i narożniki rozpięte między nimi. */
const BEVEL = (() => {
  const verts: Array<{ axis: number; sign: number; s: V3 }> = [];
  const lookup = new Map<string, number>();
  for (let axis = 0; axis < 3; axis++) {
    for (const sign of [-1, 1]) {
      for (const a of [-1, 1]) {
        for (const b of [-1, 1]) {
          const s: V3 = [0, 0, 0];
          s[axis] = sign;
          s[(axis + 1) % 3] = a;
          s[(axis + 2) % 3] = b;
          lookup.set(axis + ':' + s.join(), verts.length);
          verts.push({ axis, sign, s });
        }
      }
    }
  }
  const id = (axis: number, s: V3): number => lookup.get(axis + ':' + s.join())!;
  const idx: number[] = [];
  const outward = (q: number[]): void => {
    // orientacja względem środka bryły: pozycje liczone z małą fazą
    const pt = (i: number): THREE.Vector3 => {
      const v = verts[i];
      return new THREE.Vector3(...(v.s.map((c, k) => (k === v.axis ? c : c * 0.8)) as V3));
    };
    const [p0, p1, p2] = [pt(q[0]), pt(q[1]), pt(q[2])];
    const n = p1.clone().sub(p0).cross(p2.clone().sub(p0));
    const c = q.reduce((acc, i) => acc.add(pt(i)), new THREE.Vector3());
    if (n.dot(c) < 0) q.reverse();
    for (let i = 1; i < q.length - 1; i++) idx.push(q[0], q[i], q[i + 1]);
  };
  for (let axis = 0; axis < 3; axis++) {
    const u = (axis + 1) % 3;
    const w = (axis + 2) % 3;
    const mk = (sa: number, su: number, sw: number): V3 => {
      const s: V3 = [0, 0, 0];
      s[axis] = sa;
      s[u] = su;
      s[w] = sw;
      return s;
    };
    for (const sign of [-1, 1]) outward([id(axis, mk(sign, -1, -1)), id(axis, mk(sign, 1, -1)), id(axis, mk(sign, 1, 1)), id(axis, mk(sign, -1, 1))]);
    // fazy wzdłuż osi `axis`, między ścianami u i w
    for (const su of [-1, 1]) {
      for (const sw of [-1, 1]) outward([id(u, mk(-1, su, sw)), id(u, mk(1, su, sw)), id(w, mk(1, su, sw)), id(w, mk(-1, su, sw))]);
    }
  }
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) outward([id(0, [x, y, z]), id(1, [x, y, z]), id(2, [x, y, z])]);
  return { verts, idx };
})();

interface Bucket {
  parent: THREE.Object3D;
  mat: THREE.Material;
  cast: boolean;
  receive: boolean;
  pos: number[];
  nor: number[];
  uv: number[];
  col: number[];
  wall: number[] | null;
  idx: number[];
  /** największa widoczna bryła [m] */
  piece: number;
}

interface BakeOpts {
  cast?: boolean;
  receive?: boolean;
  tint?: THREE.Color;
  /** bez faz (drobnica przy ziemi) */
  plain?: boolean;
  /** kolizja: false = brak, 'water' = tylko dla łodzi */
  solid?: false | 'water';
  /** zatrzymuje ludzi, ale nie auta */
  soft?: boolean;
}

const _bkP = new THREE.Vector3();
const _bkN = new THREE.Vector3();
const _bkM = new THREE.Matrix4();
const _bkNM = new THREE.Matrix3();
const _bkOne = new THREE.Vector3(1, 1, 1);
const _bkWhite = new THREE.Color(1, 1, 1);

class StaticBaker {
  private readonly buckets = new Map<string, Bucket>();
  /** Duże bryły budynków; gdy kamera wejdzie do środka, shader chowa cały dom. */
  readonly rooms: Array<{ inv: THREE.Matrix4; size: THREE.Vector3 }> = [];
  /** Każda nieprzezroczysta, nieświecąca bryła trafia też do kolizji. */
  solids: ShapeGenerator | null = null;
  /** jak `solids`, ale tylko w pasmach wody (deski kładek chodzone od spodu) */
  wetSolids: ShapeGenerator | null = null;

  private collide(parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, matrix: THREE.Matrix4, scale: THREE.Vector3, o: BakeOpts): void {
    const gen = o.solid === 'water' ? this.wetSolids : this.solids;
    if (!gen || o.solid === false || o.plain || geo.type === 'PlaneGeometry' || mat.transparent || (mat as THREE.MeshBasicMaterial).isMeshBasicMaterial) return;
    let m = matrix;
    if (parent.userData.dynamic) {
      // grupy ruchome są w układzie lokalnym; kolizję dostają tylko te stojące w miejscu
      if (!parent.userData.solid) return;
      parent.updateWorldMatrix(true, false);
      m = _bkM.multiplyMatrices(parent.matrixWorld, matrix);
    }
    gen.add(geo, m, scale.x, scale.y, scale.z, o.soft, mat.side === THREE.BackSide);
  }

  /**
   * Dokłada bryłę. `scale` jest nakładane przed macierzą (lokalne metry), dzięki czemu UV
   * i fazy liczone są z rzeczywistych wymiarów, a nie z rozciągniętej kostki 1×1×1.
   */
  add(
    parent: THREE.Object3D,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    matrix: THREE.Matrix4,
    scale: THREE.Vector3,
    o: BakeOpts = {},
  ): void {
    this.collide(parent, geo, mat, matrix, scale, o);
    const info = bakeInfo(mat) ?? { tile: 1 };
    const e = matrix.elements;
    const cell = parent.userData.dynamic ? '0' : `${Math.floor(e[12] / BAKE_CELL)},${Math.floor(e[14] / BAKE_CELL)}`;
    const cast = o.cast ?? true;
    const receive = o.receive ?? true;
    const key = `${parent.id}|${mat.id}|${cast ? 1 : 0}${receive ? 1 : 0}|${cell}`;
    let b = this.buckets.get(key);
    if (!b) {
      b = { parent, mat, cast, receive, pos: [], nor: [], uv: [], col: [], wall: info.wall ? [] : null, idx: [], piece: 0 };
      this.buckets.set(key, b);
    }
    b.piece = Math.max(b.piece, pieceSize(geo, scale));
    const h1 = hashInt(Math.round(e[12] * 13), Math.round(e[14] * 13), Math.round(e[13] * 17));
    const h2 = hashInt(Math.round(e[14] * 11), Math.round(e[12] * 7), 5);
    const tint = o.tint ?? _bkWhite;
    const lum = info.tile > 0 && !info.wall ? 0.9 + h1 * 0.2 : 1;
    const nm = _bkNM.getNormalMatrix(matrix);
    const first = b.pos.length / 3;

    const isBox = geo === UNIT_BOX;
    // odbicie lustrzane (ujemna skala) odwraca nawinięcie trójkątów; kostka bierze |scale|, więc liczy się sama macierz
    const mirrored = matrix.determinant() * (isBox ? 1 : scale.x * scale.y * scale.z) < 0;
    const firstIdx = b.idx.length;
    const fixWinding = (): void => {
      if (!mirrored) return;
      for (let i = firstIdx; i + 2 < b.idx.length; i += 3) {
        const t = b.idx[i + 1];
        b.idx[i + 1] = b.idx[i + 2];
        b.idx[i + 2] = t;
      }
    };
    if (isBox && cast && !parent.userData.dynamic && scale.x > 4.5 && scale.z > 4.5 && scale.y > 2.4) {
      const inv = matrix.clone().scale(scale).invert();
      this.rooms.push({ inv, size: scale.clone() });
    }
    let minY = -scale.y / 2;
    let maxY = scale.y / 2;
    if (b.wall && !isBox) {
      geo.computeBoundingBox();
      minY = geo.boundingBox!.min.y * scale.y;
      maxY = geo.boundingBox!.max.y * scale.y;
    }
    const isWallPiece = maxY - minY > 1.5 && !geo.userData.noWall;
    // wilgoć ciągnie od gruntu, nie od dołu pojedynczej bryły
    const lift = b.wall ? (parent.userData.dynamic ? -minY : e[13] - getTerrainHeight(e[12], e[14])) : 0;

    const put = (px: number, py: number, pz: number, nx: number, ny: number, nz: number, u: number, v: number): void => {
      _bkP.set(px, py, pz).applyMatrix4(matrix);
      _bkN.set(nx, ny, nz).applyMatrix3(nm).normalize();
      b.pos.push(_bkP.x, _bkP.y, _bkP.z);
      b.nor.push(_bkN.x, _bkN.y, _bkN.z);
      b.uv.push(u, v);
      b.col.push(tint.r * lum, tint.g * lum, tint.b * lum);
      if (b.wall) {
        if (isWallPiece) b.wall.push(py + lift, maxY - py);
        else b.wall.push(50, 50);
      }
    };

    const k = info.tile > 0 ? 1 / info.tile : 0;
    const swapFor = (uLen: number, vLen: number): boolean => !!info.grain && uLen > vLen * 1.15;

    if (isBox) {
      const hx = scale.x / 2;
      const hy = scale.y / 2;
      const hz = scale.z / 2;
      const half = [Math.abs(hx), Math.abs(hy), Math.abs(hz)];
      const bev = Math.min(0.035, Math.min(half[0], half[1], half[2]) * 0.32);
      const dims = [half[0] * 2, half[1] * 2, half[2] * 2];
      for (const vt of BEVEL.verts) {
        const p: V3 = [0, 0, 0];
        for (let a = 0; a < 3; a++) p[a] = vt.s[a] * (a === vt.axis ? half[a] : half[a] - bev);
        const n: V3 = [0, 0, 0];
        n[vt.axis] = vt.sign;
        let u: number;
        let v: number;
        if (k === 0) {
          // UV jednostkowe: obraz na ścianach ±Z / ±X, pionowo wzdłuż Y
          u = vt.axis === 0 ? (vt.sign > 0 ? 0.5 - p[2] / dims[2] : 0.5 + p[2] / dims[2]) : vt.sign > 0 ? 0.5 + p[0] / dims[0] : 0.5 - p[0] / dims[0];
          v = vt.axis === 1 ? 0.01 : 0.5 + p[1] / dims[1];
        } else {
          let ul: number;
          let vl: number;
          if (vt.axis === 0) {
            u = p[2] * -vt.sign;
            v = p[1];
            ul = dims[2];
            vl = dims[1];
          } else if (vt.axis === 2) {
            u = p[0] * vt.sign;
            v = p[1];
            ul = dims[0];
            vl = dims[1];
          } else {
            u = p[0];
            v = -p[2];
            ul = dims[0];
            vl = dims[2];
          }
          if (swapFor(ul, vl)) [u, v] = [v, u];
          u = u * k + h1;
          v = v * k + (info.wall ? 0 : h2);
        }
        put(p[0], p[1], p[2], n[0], n[1], n[2], u, v);
      }
      if (o.plain || bev < 0.004) {
        for (let i = 0; i < 36; i++) b.idx.push(first + BEVEL_FACES[i]);
      } else for (const i of BEVEL.idx) b.idx.push(first + i);
      fixWinding();
      return;
    }

    const gp = geo.attributes.position as THREE.BufferAttribute;
    const gn = geo.attributes.normal as THREE.BufferAttribute;
    const gu = geo.attributes.uv as THREE.BufferAttribute | undefined;
    // bryły obrotowe: U po obwodzie, V wzdłuż osi
    const round = !!gu && (geo.userData.round === true || /Cylinder|Cone|Sphere|Torus|Lathe|Tube/.test(geo.type));
    let girth = 1;
    let axial = 1;
    if (round && k > 0) {
      geo.computeBoundingBox();
      const bb = geo.boundingBox!;
      const rx = ((bb.max.x - bb.min.x) / 2) * scale.x;
      girth = Math.max(1, Math.round(rx * 2 * Math.PI * k)) / k;
      axial = geo.type.includes('Torus') ? 0.4 : (bb.max.y - bb.min.y) * scale.y;
    }
    for (let i = 0; i < gp.count; i++) {
      const px = gp.getX(i) * scale.x;
      const py = gp.getY(i) * scale.y;
      const pz = gp.getZ(i) * scale.z;
      _bkN.set(gn.getX(i) / scale.x, gn.getY(i) / scale.y, gn.getZ(i) / scale.z).normalize();
      const nx = _bkN.x;
      const ny = _bkN.y;
      const nz = _bkN.z;
      let u: number;
      let v: number;
      if (k === 0) {
        u = gu ? gu.getX(i) : 0;
        v = gu ? gu.getY(i) : 0;
      } else if (round && Math.abs(ny) < 0.93) {
        u = gu!.getX(i) * girth * k + h1;
        v = gu!.getY(i) * axial * k + h2;
      } else if (Math.abs(ny) > 0.93) {
        u = px * k + h1;
        v = -pz * k + h2;
      } else {
        // rzut na płaszczyznę ściany: U poziomo, V w górę stoku
        const tl = Math.hypot(nx, nz) || 1;
        const tx = nz / tl;
        const tz = -nx / tl;
        const bx = ny * tz;
        const by = nz * tx - nx * tz;
        const bz = -ny * tx;
        u = (px * tx + pz * tz) * k + h1;
        v = (px * bx + py * by + pz * bz) * k + h2;
        if (info.grain && geo.userData.grainFlat) [u, v] = [v, u];
      }
      put(px, py, pz, nx, ny, nz, u, v);
    }
    if (geo.index) for (let i = 0; i < geo.index.count; i++) b.idx.push(first + geo.index.getX(i));
    else for (let i = 0; i < gp.count; i++) b.idx.push(first + i);
    fixWinding();
  }

  /** Zbiera statyczne meshe spod `node`; grupy `userData.dynamic` pieczone są osobno, we własnym układzie. */
  collect(node: THREE.Object3D, owner: THREE.Object3D = node, rel: THREE.Matrix4 = new THREE.Matrix4()): void {
    for (const child of [...node.children]) {
      child.updateMatrix();
      const mesh = child as THREE.Mesh;
      const mat = mesh.material as THREE.Material;
      const bakeable = mesh.isMesh && !(mesh as THREE.InstancedMesh).isInstancedMesh && !child.userData.keep && mat && bakeInfo(mat) !== undefined;
      if (bakeable) {
        const m = new THREE.Matrix4().compose(child.position, child.quaternion, _bkOne).premultiply(rel);
        this.add(owner, mesh.geometry, mat, m, child.scale, { cast: child.castShadow, receive: child.receiveShadow, tint: child.userData.tint as THREE.Color | undefined });
        node.remove(child);
      } else if (mesh.isMesh && !(mesh as THREE.InstancedMesh).isInstancedMesh && !child.userData.keep && mat && !Array.isArray(mat) && mesh.geometry.type !== 'PlaneGeometry') {
        // bryły spoza wypieku (kratownice, czasze) też są przeszkodami; teren i tafle są za duże
        if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
        if (mesh.geometry.boundingSphere!.radius * Math.max(child.scale.x, child.scale.z) < 25) {
          const m = new THREE.Matrix4().compose(child.position, child.quaternion, _bkOne).premultiply(rel);
          this.collide(owner, mesh.geometry, mat, m, child.scale, {});
        }
      }
      if (!bakeable && child.children.length > 0) {
        if (child.userData.dynamic) this.collect(child, child, new THREE.Matrix4());
        else {
          this.collect(child, owner, rel.clone().multiply(child.matrix));
          if (child.children.length === 0) node.remove(child);
        }
      }
    }
  }

  flush(): void {
    for (const b of this.buckets.values()) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
      if (b.wall) geo.setAttribute('aWall', new THREE.Float32BufferAttribute(b.wall, 2));
      geo.setIndex(b.idx);
      geo.computeBoundingSphere();
      const m = new THREE.Mesh(geo, b.mat);
      m.castShadow = b.cast;
      m.receiveShadow = b.receive;
      m.userData.keep = true;
      m.userData.piece = b.piece;
      b.parent.add(m);
    }
    this.buckets.clear();
  }
}

/** Same ściany (bez faz) — dla listewek cieńszych niż kilka milimetrów. */
const BEVEL_FACES = (() => {
  const out: number[] = [];
  // w BEVEL.idx każda oś dokłada najpierw 2 ściany (12 indeksów), potem 4 fazy (24)
  for (let axis = 0; axis < 3; axis++) out.push(...BEVEL.idx.slice(axis * 36, axis * 36 + 12));
  return out;
})();

// ─────────────────────────────────────────────────────────────────────────────
//  Roślinność: prototypy geometrii (instancjonowane)
// ─────────────────────────────────────────────────────────────────────────────

export interface GeoParts {
  pos: number[];
  nor: number[];
  uv: number[];
  col: number[];
  sway: number[];
  idx: number[];
}

export function newParts(): GeoParts {
  return { pos: [], nor: [], uv: [], col: [], sway: [], idx: [] };
}

export function partsGeometry(p: GeoParts): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(p.nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(p.uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(p.col, 3));
  g.setAttribute('aSway', new THREE.Float32BufferAttribute(p.sway, 1));
  g.setIndex(p.idx);
  return g;
}

/** Zwężająca się rura wzdłuż łamanej (konar). */
export function pushTube(p: GeoParts, pts: THREE.Vector3[], radii: number[], seg: number, shade: number, swayTop: number, height: number): void {
  const up = new THREE.Vector3(0.31, 0.12, 0.94);
  const t = new THREE.Vector3();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const first = p.pos.length / 3;
  let len = 0;
  for (let i = 0; i < pts.length; i++) {
    t.copy(pts[Math.min(i + 1, pts.length - 1)]).sub(pts[Math.max(i - 1, 0)]).normalize();
    a.crossVectors(t, up).normalize();
    b.crossVectors(a, t);
    if (i > 0) len += pts[i].distanceTo(pts[i - 1]);
    for (let s = 0; s <= seg; s++) {
      const an = (s / seg) * Math.PI * 2;
      const c = Math.cos(an);
      const d = Math.sin(an);
      const nx = a.x * c + b.x * d;
      const ny = a.y * c + b.y * d;
      const nz = a.z * c + b.z * d;
      p.pos.push(pts[i].x + nx * radii[i], pts[i].y + ny * radii[i], pts[i].z + nz * radii[i]);
      p.nor.push(nx, ny, nz);
      p.uv.push((s / seg) * Math.max(1, Math.round(radii[0] * 4.5)), len / 1.4);
      const k = shade * (0.72 + 0.28 * clamp(pts[i].y / 1.2, 0, 1));
      p.col.push(k, k, k);
      p.sway.push(swayTop * Math.pow(clamp(pts[i].y / height, 0, 1), 2));
    }
  }
  const row = seg + 1;
  for (let i = 0; i < pts.length - 1; i++) {
    for (let s = 0; s < seg; s++) {
      const q = first + i * row + s;
      p.idx.push(q, q + row, q + 1, q + 1, q + row, q + row + 1);
    }
  }
}

/** Zakrzywiona karta liści; normalne „kuliste” względem środka korony dają miękkie światło. */
export function pushCard(
  p: GeoParts,
  root: THREE.Vector3,
  right: THREE.Vector3,
  along: THREE.Vector3,
  bend: THREE.Vector3,
  w: number,
  len: number,
  centre: THREE.Vector3,
  shade: number,
  hang: boolean,
  rows = 3,
): void {
  const first = p.pos.length / 3;
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (let i = 0; i <= rows; i++) {
    const t = i / rows;
    for (const s of [-0.5, 0.5]) {
      v.copy(root).addScaledVector(along, t * len).addScaledVector(bend, t * t * len).addScaledVector(right, s * w);
      n.copy(v).sub(centre);
      n.y = n.y * 0.7 + 0.55;
      n.normalize();
      p.pos.push(v.x, v.y, v.z);
      p.nor.push(n.x, n.y, n.z);
      p.uv.push(s + 0.5, hang ? 1 - t : t);
      const k = shade * (hang ? 1.08 - t * 0.3 : 0.62 + t * 0.42);
      p.col.push(k, k, k);
      p.sway.push(t * t);
    }
  }
  for (let i = 0; i < rows; i++) {
    const q = first + i * 2;
    p.idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2);
  }
}

interface Branching {
  height: number;
  radius: number;
  lean: number;
  levels: number;
  children: number;
  spread: number;
  /** >0 ciągnie konary ku górze, <0 ku ziemi */
  lift: number;
  gnarl: number;
}

/** Rozgałęzia pień rekurencyjnie; zwraca końce gałęzi (miejsca na liście). */
export function growBranches(p: GeoParts, rnd: () => number, o: Branching): THREE.Vector3[] {
  const tips: THREE.Vector3[] = [];
  const grow = (start: THREE.Vector3, dir: THREE.Vector3, len: number, rad: number, level: number): void => {
    const steps = level === 0 ? 6 : level === 1 ? 4 : 2;
    const pts = [start.clone()];
    const radii = [rad * (level === 0 ? 1.5 : 1)];
    const d = dir.clone();
    const cur = start.clone();
    for (let i = 1; i <= steps; i++) {
      d.x += (rnd() - 0.5) * o.gnarl;
      d.z += (rnd() - 0.5) * o.gnarl;
      d.y += (rnd() - 0.5) * o.gnarl * 0.5 + (level > 0 ? o.lift * 0.13 : 0);
      d.normalize();
      cur.addScaledVector(d, len / steps);
      pts.push(cur.clone());
      radii.push(rad * lerp(1, level >= o.levels ? 0.12 : 0.5, i / steps) * (level === 0 && i === 1 ? 1.08 : 1));
    }
    if (level < o.levels) {
      // zaślepka: kikut pod rozwidleniem
      pts.push(cur.clone().addScaledVector(d, radii[steps] * 0.7));
      radii.push(0.004);
    }
    pushTube(p, pts, radii, level === 0 ? 9 : level === 1 ? 6 : 3, 1, 0.1, o.height * 1.8);
    if (level >= o.levels) {
      tips.push(cur.clone());
      return;
    }
    const n = o.children + (rnd() < 0.4 ? 1 : 0) + (level === 0 ? 1 : 0);
    const a0 = rnd() * 6.28;
    for (let i = 0; i < n; i++) {
      const at = level === 0 ? 0.55 + 0.45 * ((i + 1) / n) : 0.35 + 0.65 * rnd();
      const j = Math.min(steps - 1, Math.floor(at * steps));
      const f = at * steps - j;
      const from = pts[j].clone().lerp(pts[j + 1], Math.min(1, f));
      const an = a0 + (i / n) * 6.28 + (rnd() - 0.5) * 0.9;
      const nd = d.clone().multiplyScalar(1 - o.spread * 0.55).add(new THREE.Vector3(Math.cos(an) * o.spread, o.lift * 0.35, Math.sin(an) * o.spread)).normalize();
      grow(from, nd, len * (0.5 + rnd() * 0.24), radii[j] * 0.6, level + 1);
    }
  };
  grow(new THREE.Vector3(0, -0.35, 0), new THREE.Vector3(o.lean, 1, o.lean * 0.5).normalize(), o.height, o.radius, 0);
  return tips;
}

export interface TreeProto {
  wood: THREE.BufferGeometry;
  leaves: THREE.BufferGeometry | null;
}

/** Wierzba płacząca: kopuła konarów i kurtyny witek opadające niemal do ziemi. */
export function makeWeepingWillow(seed: number): TreeProto {
  const rnd = makeRng(seed);
  const wood = newParts();
  const leaves = newParts();
  const tips = growBranches(wood, rnd, { height: 2.9, radius: 0.34, lean: 0.14, levels: 2, children: 3, spread: 0.92, lift: 0.55, gnarl: 0.34 });
  const centre = new THREE.Vector3(0.2, 3.4, 0);
  const up = new THREE.Vector3(0, 1, 0);
  for (const tip of tips) {
    for (let k = 0; k < 3; k++) {
      const an = Math.atan2(tip.x - centre.x, tip.z - centre.z) + (rnd() - 0.5) * 1.5;
      const out = new THREE.Vector3(Math.sin(an), 0, Math.cos(an));
      const right = new THREE.Vector3().crossVectors(up, out).normalize();
      const root = tip.clone().addScaledVector(out, (rnd() - 0.65) * 0.9);
      root.y += 0.35 + rnd() * 0.35;
      const len = Math.min(root.y - 0.25, 2.1 + rnd() * 1.7);
      pushCard(leaves, root, right, new THREE.Vector3(out.x * 0.42, -0.7, out.z * 0.42), new THREE.Vector3(-out.x * 0.3, -0.3, -out.z * 0.3), 1.25 + rnd() * 0.5, len, centre, 0.78 + rnd() * 0.34, true);
    }
  }
  return { wood: partsGeometry(wood), leaves: partsGeometry(leaves) };
}

/** Wierzba głowiasta — krępy, sękaty pień z „głową” i pióropuszem cienkich odrostów. */
export function makePollardWillow(seed: number): TreeProto {
  const rnd = makeRng(seed);
  const p = newParts();
  const leaves = newParts();
  const bendX = (rnd() - 0.3) * 0.5;
  const pts: THREE.Vector3[] = [];
  const radii: number[] = [];
  const prof = [0.66, 0.46, 0.4, 0.42, 0.52, 0.74, 0.7, 0.3];
  for (let i = 0; i < prof.length; i++) {
    const t = i / (prof.length - 1);
    pts.push(new THREE.Vector3(bendX * t * t * 1.4 + (rnd() - 0.5) * 0.1, -0.4 + t * 3.0, (rnd() - 0.5) * 0.12));
    radii.push(prof[i] * (0.94 + rnd() * 0.12));
  }
  pushTube(p, pts, radii, 11, 1, 0, 6);
  // guzy na głowie
  const head = pts[5];
  for (let i = 0; i < 6; i++) {
    const an = (i / 6) * 6.28 + rnd();
    const c = head.clone().add(new THREE.Vector3(Math.cos(an) * 0.5, 0.05 + rnd() * 0.22, Math.sin(an) * 0.5));
    pushTube(p, [c.clone().add(new THREE.Vector3(0, -0.24, 0)), c, c.clone().add(new THREE.Vector3(0, 0.26, 0))], [0.12, 0.27, 0.06], 6, 0.94, 0, 6);
  }
  const centre = head.clone().add(new THREE.Vector3(0, 1, 0));
  for (let i = 0; i < 84; i++) {
    const an = i * 2.4 + rnd() * 0.5;
    const tilt = Math.pow(rnd(), 0.7) * 1.35;
    const dir = new THREE.Vector3(Math.cos(an) * Math.sin(tilt), Math.cos(tilt), Math.sin(an) * Math.sin(tilt));
    const from = head.clone().add(new THREE.Vector3(dir.x * 0.55, 0.22 + rnd() * 0.2, dir.z * 0.55));
    const len = (1.5 + rnd() * 1.5) * (1.08 - tilt * 0.28);
    const mid = from.clone().addScaledVector(dir, len * 0.5);
    const end = from.clone().addScaledVector(dir, len);
    end.y += len * 0.22;
    pushTube(p, [from, mid, end], [0.032, 0.021, 0.004], 3, 1.25, 0.3, 6);
    if (i % 5 === 0) {
      const right = new THREE.Vector3(-Math.sin(an), 0, Math.cos(an));
      pushCard(leaves, mid.clone().addScaledVector(dir, -len * 0.18), right, dir, new THREE.Vector3(0, 0.08, 0), 0.5, len * 0.85, centre, 0.7 + rnd() * 0.45, false);
    }
  }
  return { wood: partsGeometry(p), leaves: partsGeometry(leaves) };
}

/** Topola włoska: strzelista sylwetka ze stromych gałęzi, prześwitująca w listopadzie. */
export function makePoplar(seed: number): TreeProto {
  const rnd = makeRng(seed);
  const wood = newParts();
  const leaves = newParts();
  const H = 9;
  const trunk: THREE.Vector3[] = [];
  const rad: number[] = [];
  for (let i = 0; i <= 7; i++) {
    const t = i / 7;
    trunk.push(new THREE.Vector3(Math.sin(t * 5 + seed) * 0.09, -0.3 + t * H, Math.cos(t * 4 + seed) * 0.09));
    rad.push(lerp(0.24, 0.02, t) + (i === 0 ? 0.1 : 0));
  }
  pushTube(wood, trunk, rad, 7, 1, 0.24, H);
  for (let i = 0; i < 42; i++) {
    const t = 0.14 + (i / 42) * 0.8;
    const y = t * H;
    const an = i * 2.4 + rnd() * 0.5;
    const reach = 1.05 * Math.sin(Math.pow(1 - (t - 0.1), 0.8) * Math.PI * 0.82) + 0.16;
    const out = new THREE.Vector3(Math.cos(an), 0, Math.sin(an));
    const from = new THREE.Vector3(0, y, 0);
    const end = from.clone().addScaledVector(out, reach).add(new THREE.Vector3(0, reach * 1.7 + 0.5, 0));
    const mid = from.clone().lerp(end, 0.45).addScaledVector(out, reach * 0.2);
    pushTube(wood, [from, mid, end], [0.055 * (1.2 - t), 0.034 * (1.2 - t), 0.006], 3, 1.05, 0.24, H);
    const right = new THREE.Vector3(-out.z, 0, out.x);
    const centre = new THREE.Vector3(0, y - 0.4, 0);
    pushCard(leaves, mid.clone().addScaledVector(out, -0.15), right, new THREE.Vector3(out.x * 0.3, 1, out.z * 0.3), new THREE.Vector3(-out.x * 0.2, 0, -out.z * 0.2), 0.92, 1.6 + rnd() * 0.6, centre, 0.5 + rnd() * 0.65, false);
  }
  return { wood: partsGeometry(wood), leaves: partsGeometry(leaves) };
}

/** Brzoza: smukły biały pień z czarnymi spękaniami i zwisające, złote gałązki. */
export function makeBirch(seed: number): TreeProto {
  const rnd = makeRng(seed);
  const wood = newParts();
  const leaves = newParts();
  const H = 8.6;
  const bend = (rnd() - 0.5) * 0.9;
  const at = (t: number): THREE.Vector3 => new THREE.Vector3(bend * t * t + Math.sin(t * 6 + seed) * 0.07, -0.3 + t * H, Math.cos(t * 5 + seed) * 0.08);
  const rad = (t: number): number => lerp(0.2, 0.025, Math.pow(t, 0.8)) + (t < 0.03 ? 0.07 : 0);
  // pień z krótkich odcinków: jasna kora poprzecinana ciemnymi pasami, ciemniejsza u nasady
  let t = 0;
  let dark = true;
  while (t < 1) {
    const next = Math.min(1, t + (dark ? 0.008 + rnd() * 0.012 : 0.05 + rnd() * 0.07));
    const shade = t < 0.05 ? 0.45 : dark ? 0.24 + rnd() * 0.3 : 1.05 - t * 0.2;
    pushTube(wood, [at(t), at(next)], [rad(t), rad(next)], 7, shade, 0.2, H);
    t = next;
    dark = !dark;
  }
  for (let i = 0; i < 24; i++) {
    const k = 0.3 + (i / 24) * 0.68;
    const an = i * 2.4 + rnd() * 0.8;
    const out = new THREE.Vector3(Math.cos(an), 0, Math.sin(an));
    const reach = (1 - k) * 2.3 + 0.45 + rnd() * 0.35;
    const from = at(k);
    const mid = from.clone().addScaledVector(out, reach * 0.55).add(new THREE.Vector3(0, reach * 0.7, 0));
    const end = from.clone().addScaledVector(out, reach).add(new THREE.Vector3(0, reach * 0.5, 0));
    pushTube(wood, [from, mid, end], [0.05 * (1.25 - k), 0.026 * (1.25 - k), 0.004], 3, 0.42, 0.2, H);
    // zwisające witki: po dwie karty na konarze i jedna przy pniu
    for (let c = 0; c < 3; c++) {
      const root = c === 2 ? from.clone().lerp(mid, 0.6) : mid.clone().lerp(end, c * 0.9 + 0.1);
      root.y += 0.16 + rnd() * 0.3;
      const a2 = an + (rnd() - 0.5) * 2.2;
      const o2 = new THREE.Vector3(Math.cos(a2), 0, Math.sin(a2));
      const centre = at(k).add(new THREE.Vector3(0, -0.8, 0));
      pushCard(leaves, root, new THREE.Vector3(-o2.z, 0, o2.x), new THREE.Vector3(o2.x * 0.42, -0.42, o2.z * 0.42), new THREE.Vector3(-o2.x * 0.22, -0.46, -o2.z * 0.22), 0.8 + rnd() * 0.45, 1.0 + rnd() * 0.75, centre, 0.62 + rnd() * 0.5, true);
    }
  }
  return { wood: partsGeometry(wood), leaves: partsGeometry(leaves) };
}

/** Świerk: piętra opadających, zachodzących na siebie łap. */
export function makeSpruce(seed: number): TreeProto {
  const rnd = makeRng(seed);
  const wood = newParts();
  const leaves = newParts();
  const H = 11;
  pushTube(wood, [new THREE.Vector3(0, -0.4, 0), new THREE.Vector3(0.03, 1, 0.02), new THREE.Vector3(-0.03, H * 0.5, 0.03), new THREE.Vector3(0, H, 0)], [0.34, 0.24, 0.13, 0.015], 6, 0.85, 0.16, H);
  const layers = 11;
  for (let l = 0; l < layers; l++) {
    const t = l / (layers - 1);
    const y = lerp(H * 0.2, H * 0.985, Math.pow(t, 0.92));
    const r = lerp(2.5, 0.34, Math.pow(t, 0.85)) * (0.9 + rnd() * 0.2);
    const n = Math.round(lerp(8, 4, t));
    const centre = new THREE.Vector3(0, y - r * 0.9, 0);
    for (let i = 0; i < n; i++) {
      const an = ((i + (l % 2) * 0.5 + (rnd() - 0.5) * 0.3) / n) * 6.283;
      const out = new THREE.Vector3(Math.cos(an), 0, Math.sin(an));
      const len = (r / 0.84) * (0.86 + rnd() * 0.28);
      const root = new THREE.Vector3(0, y + 0.1 + rnd() * 0.15, 0);
      pushCard(leaves, root, new THREE.Vector3(-out.z, 0, out.x), new THREE.Vector3(out.x * 0.84, -0.5, out.z * 0.84), new THREE.Vector3(0, -0.12, 0), ((6.283 * r) / n) * 1.3, len, centre, (0.78 + t * 0.4) * (0.8 + rnd() * 0.36), false, 2);
    }
  }
  return { wood: partsGeometry(wood), leaves: partsGeometry(leaves) };
}

/** Sosna zwyczajna: długi, ceglasty pień i płaska, postrzępiona korona. */
export function makePine(seed: number): TreeProto {
  const rnd = makeRng(seed);
  const wood = newParts();
  const leaves = newParts();
  const H = 11;
  const bend = (rnd() - 0.5) * 0.9;
  const at = (t: number): THREE.Vector3 => new THREE.Vector3(bend * t * t + Math.sin(t * 4 + seed) * 0.12, -0.4 + t * H, Math.cos(t * 3.4 + seed) * 0.1);
  pushTube(wood, [0, 0.05, 0.25, 0.5, 0.75, 1].map(at), [0.38, 0.25, 0.2, 0.16, 0.11, 0.02], 7, 1, 0.18, H);
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < 17; i++) {
    const t = 0.54 + (i / 17) * 0.45;
    const an = i * 2.4 + rnd() * 0.7;
    const out = new THREE.Vector3(Math.cos(an), 0, Math.sin(an));
    const reach = lerp(2.3, 0.7, Math.pow((t - 0.54) / 0.46, 1.6)) * (0.7 + rnd() * 0.5);
    const from = at(t);
    const end = from.clone().addScaledVector(out, reach).addScaledVector(up, reach * 0.38);
    pushTube(wood, [from, from.clone().lerp(end, 0.5).addScaledVector(up, 0.12), end], [0.07, 0.045, 0.012], 3, 1, 0.18, H);
    const centre = from.clone().lerp(end, 0.5).addScaledVector(up, -0.7);
    for (let c = 0; c < 3; c++) {
      const a2 = an + (c - 1) * 1.05 + (rnd() - 0.5) * 0.4;
      const o2 = new THREE.Vector3(Math.cos(a2), 0, Math.sin(a2));
      const root = from.clone().lerp(end, 0.36 + c * 0.16);
      pushCard(leaves, root, new THREE.Vector3(-o2.z, (c - 1) * 0.35, o2.x), new THREE.Vector3(o2.x * 0.86, 0.34 - c * 0.1, o2.z * 0.86), new THREE.Vector3(0, c === 1 ? 0.18 : -0.06, 0), 1.6 + rnd() * 0.5, 1.5 + rnd() * 0.6, centre, 0.74 + rnd() * 0.4, false, 2);
    }
  }
  // górna część pnia łuszczy się na rudo
  for (let i = 0; i < wood.pos.length; i += 3) {
    const k = smoothstep(2.4, 5.5, wood.pos[i + 1]);
    wood.col[i] *= lerp(1, 1.75, k);
    wood.col[i + 1] *= lerp(1, 1.02, k);
    wood.col[i + 2] *= lerp(1, 0.62, k);
  }
  return { wood: partsGeometry(wood), leaves: partsGeometry(leaves) };
}

/** Gałąź iglasta z alfą; nasada przy v = 0. Kolor tła jest zielony, żeby mipmapy nie ciemniały na krawędzi. */
export function makeNeedleTexture(): THREE.DataTexture {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  const rnd = makeRng(5150);
  g.lineCap = 'round';
  const twig = (x0: number, y0: number, x1: number, y1: number, len: number): void => {
    const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 1.7);
    const dir = Math.atan2(y1 - y0, x1 - x0);
    for (let i = 0; i < n; i++) {
      const t = i / n;
      const x = lerp(x0, x1, t);
      const y = lerp(y0, y1, t);
      for (const s of [-1, 1]) {
        const a = dir + s * (0.75 + rnd() * 0.5);
        const l = len * (0.7 + rnd() * 0.5) * (1 - t * 0.45);
        const v = 0.5 + rnd() * 0.75;
        g.strokeStyle = `rgb(${96 * v},${122 * v},${64 * v})`;
        g.lineWidth = 2.1;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
        g.stroke();
      }
    }
    g.strokeStyle = '#4a3a28';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(x0, y0);
    g.lineTo(x1, y1);
    g.stroke();
  };
  // cztery długie łapy obok siebie: nierówna krawędź zamiast jednego owalnego liścia
  for (const [x0, x1, y1] of [[128, 130, 250], [118, 74, 224], [138, 190, 236], [108, 26, 178], [150, 236, 170]]) {
    twig(x0, 0, x1, y1, 15);
    const n = Math.round(y1 / 27);
    for (let i = 1; i < n; i++) {
      const t = i / n;
      const x = lerp(x0, x1, t);
      const y = y1 * t;
      const reach = 34 * (1.15 - t) + 9;
      for (const s of [-1, 1]) twig(x, y, clamp(x + s * reach * (0.8 + rnd() * 0.4), 8, S - 8), Math.min(S - 8, y + reach * (0.8 + rnd() * 0.4)), 11);
    }
  }
  const src = g.getImageData(0, 0, S, S).data;
  const data = new Uint8Array(src.length);
  for (let i = 0; i < src.length; i += 4) {
    const a = src[i + 3];
    const k = a / 255;
    data[i] = lerp(74, src[i], k);
    data[i + 1] = lerp(94, src[i + 1], k);
    data[i + 2] = lerp(50, src[i + 2], k);
    data[i + 3] = a;
  }
  const t = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  t.colorSpace = THREE.SRGBColorSpace;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

/** Część zestawu: gotowa bryła i jej kolor. */
type KitPart = [THREE.BufferGeometry, number];
const _kitEuler = new THREE.Euler();
const _kitMatrix = new THREE.Matrix4();
/** x, y, z = środek bryły */
const kitBox = (color: number, x: number, y: number, z: number, w: number, h: number, d: number, ry = 0, rx = 0, rz = 0): KitPart => [boxesGeometry([[x, y, z, w, h, d, ry, rx, rz]], 1.8), color];
const kitCyl = (color: number, x: number, y: number, z: number, rt: number, rb: number, h: number, seg = 8, rx = 0, rz = 0, ry = 0): KitPart => {
  const m = _kitMatrix.makeRotationFromEuler(_kitEuler.set(rx, ry, rz, 'YXZ')).setPosition(x, y, z);
  const geo = new THREE.CylinderGeometry(rt, rb, h, seg).applyMatrix4(m);
  geo.userData.cyl = m.clone();
  return [geo, color];
};
/** Dach dwuspadowy wzdłuż osi x: dwie połacie i szczyty. */
const kitGable = (roof: number, wall: number, y: number, w: number, d: number, h: number, eave = 0.35): KitPart[] => {
  const a = Math.atan2(h, d / 2);
  const len = Math.hypot(h, d / 2) + eave;
  const gable = polyGeometry([
    [[-w / 2, y, d / 2], [-w / 2, y + h, 0], [-w / 2, y, -d / 2]],
    [[w / 2, y, -d / 2], [w / 2, y + h, 0], [w / 2, y, d / 2]],
  ]);
  const slope = (s: number): KitPart => kitBox(roof, 0, y + h - (Math.sin(a) * len) / 2 + 0.06, s * ((Math.cos(a) * len) / 2), w + eave * 2, 0.12, len, 0, s * a);
  return [slope(1), slope(-1), [gable, wall]];
};

/** Skleja części w jedną geometrię z kolorem wierzchołków: cały rekwizyt to jedna instancja. */
function kitGeometry(parts: KitPart[]): THREE.BufferGeometry {
  const out: Record<string, number[]> = { position: [], normal: [], uv: [], color: [] };
  const c = new THREE.Color();
  for (const [src, hex] of parts) {
    const g = src.index ? src.toNonIndexed() : src;
    if (!g.attributes.normal) g.computeVertexNormals();
    c.setHex(hex);
    const n = g.attributes.position.count;
    for (const k of ['position', 'normal']) for (let i = 0; i < n * 3; i++) out[k].push(g.attributes[k].array[i]);
    for (let i = 0; i < n; i++) {
      out.uv.push(g.attributes.uv ? g.attributes.uv.getX(i) : g.attributes.position.getZ(i) / 1.8, g.attributes.uv ? g.attributes.uv.getY(i) : g.attributes.position.getY(i) / 1.8);
      out.color.push(c.r, c.g, c.b);
    }
  }
  const geo = new THREE.BufferGeometry();
  for (const [k, size] of [['position', 3], ['normal', 3], ['uv', 2], ['color', 3]] as const) geo.setAttribute(k, new THREE.Float32BufferAttribute(out[k], size));
  geo.userData.parts = parts;
  return geo;
}

// ── poziomy szczegółowości drzew ─────────────────────────────────────────────

const enum Tree { Spruce, Pine, Birch, Willow, Poplar, Dead }
/** Do tej odległości drzewa mają pełną geometrię… */
const LOD_NEAR = 200;
/** …do tej proste bryły, a dalej jedną sylwetkę na drzewo. */
const LOD_MID = 560;
/** Bok kafla roślinności: 14×14 na mapie, tyle co kafel terenu. */
const TREE_CELL = 200;
/** Drzewa giną w mgle wolniej niż grunt, więc linia lasu zostaje na horyzoncie. */
const TREE_FOG = 0.8;

/** Próg przełączenia jest rozrzucony losowo o ±6%, żeby las nie zmieniał się całym frontem. */
const LOD_EDGE_GLSL = /* glsl */ `
float lodEdge(vec2 p) { return 0.94 + 0.12 * fract(sin(dot(p, vec2(12.9898, 78.233))) * 437.5453); }
`;

/** Wpina w materiał instancji zakres widzialności liczony osobno dla każdego drzewa. */
function withLod<T extends THREE.Material>(mat: T, near: number, far: number, ownFog = false): T {
  const base = mat.onBeforeCompile;
  const key = mat.customProgramCacheKey;
  mat.onBeforeCompile = (shader, renderer) => {
    base.call(mat, shader, renderer);
    shader.uniforms.uLodRange = { value: new THREE.Vector2(near, far) };
    if (ownFog) {
      shader.uniforms.uAtRange = { value: 1e5 };
      shader.uniforms.uAtDensity = { get value() { return ATMOSPHERE.uAtDensity.value * TREE_FOG; } };
    }
    shader.vertexShader = `uniform vec2 uLodRange;\n${LOD_EDGE_GLSL}` + shader.vertexShader.replace(
      '#include <project_vertex>',
      /* glsl */ `#include <project_vertex>
  {
    float lodD = distance(instanceMatrix[3].xz, cameraPosition.xz) / lodEdge(instanceMatrix[3].xz);
    if (lodD < uLodRange.x || lodD >= uLodRange.y) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  }`,
    );
  };
  mat.customProgramCacheKey = () => key.call(mat) + '|lod';
  return mat;
}

/** Uproszczone bryły w skali prototypów LOD 0: 16–46 trójkątów na drzewo. */
export function makeTreeLod1(kind: Tree): THREE.BufferGeometry {
  const parts: KitPart[] = [];
  const bark = 0x4a4036;
  const cone = (r: number, h: number, y: number, c: number): void => void parts.push([new THREE.ConeGeometry(r, h, 7, 1, true).rotateY(y).translate(0, y + h / 2, 0), c]);
  const blob = (x: number, y: number, z: number, rx: number, ry: number, rz: number, c: number, seg = 6): void => {
    const g = new THREE.SphereGeometry(1, seg, 4);
    const p = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const k = 0.84 + 0.32 * hashInt(Math.round(p.getX(i) * 9), Math.round(p.getZ(i) * 9 + p.getY(i) * 31), kind + 3);
      p.setXYZ(i, p.getX(i) * k * rx + x, p.getY(i) * k * ry + y, p.getZ(i) * k * rz + z);
    }
    parts.push([g, c]);
  };
  const trunk = (h: number, r: number, c = bark): void => void parts.push([new THREE.CylinderGeometry(r * 0.5, r, h, 4, 1, true).translate(0, h / 2 - 0.3, 0), c]);
  if (kind === Tree.Spruce) {
    trunk(2.6, 0.26);
    cone(2.35, 4.6, 1.5, 0x3a4a2e);
    cone(1.75, 4.2, 4.3, 0x43552f);
    cone(1.05, 3.9, 7.2, 0x4e6236);
  } else if (kind === Tree.Pine) {
    trunk(9, 0.27, 0x7a5236);
    blob(0.1, 8.2, 0, 2.1, 1.5, 2.0, 0x46562f);
    blob(-0.2, 10, 0.2, 1.4, 1.1, 1.4, 0x536638, 5);
  } else if (kind === Tree.Birch) {
    trunk(7.6, 0.17, 0xc9c4b4);
    blob(0, 4.6, 0, 1.55, 1.9, 1.55, 0x8f7434);
    blob(0.1, 7, 0, 1.05, 1.6, 1.05, 0xa58840, 5);
  } else if (kind === Tree.Willow) {
    trunk(2.4, 0.4);
    blob(0.1, 3, 0, 2.5, 1.9, 2.5, 0x77763f, 7);
  } else if (kind === Tree.Poplar) {
    trunk(2.4, 0.2);
    blob(0, 5.3, 0, 0.95, 4.2, 0.95, 0x6b6c3e);
  } else {
    trunk(3.3, 0.2, 0x5d554a);
    for (const [a, y, l] of [[0.4, 1.5, 1.5], [2.5, 1.9, 1.3], [4.4, 2.2, 1.1]]) {
      const g = new THREE.CylinderGeometry(0.02, 0.1, l, 3, 1, true).translate(0, l / 2, 0).rotateZ(-0.8).rotateY(a).translate(0, y, 0);
      parts.push([g, 0x5d554a]);
    }
  }
  return kitGeometry(parts);
}

/**
 * Daleki plan: sylwetki rysowane ciemną farbą na niebie, zanikające wykładniczo i u podnóża.
 * Kopuła nieba ma promień 820 m, więc dalsze wierzchołki są przysuwane do kamery wzdłuż promienia
 * widzenia — obraz pozostaje ten sam, zmienia się tylko głębia.
 */
function createHorizonMaterial(trees: boolean): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: trees ? 'SolHorizonTrees' : 'SolHorizonLand',
    defines: trees ? { TREES: 1 } : {},
    uniforms: { uAtFog: ATMOSPHERE.uAtFog, uAtDensity: ATMOSPHERE.uAtDensity, uAtWater: ATMOSPHERE.uAtWater },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
    vertexShader: /* glsl */ `
uniform float uAtDensity;
uniform float uAtWater;
varying float vAlpha;
varying float vTone;
${LOD_EDGE_GLSL}
#ifdef TREES
attribute vec4 aTree;  // x, y, z podstawy, wysokosc
attribute vec2 aShape; // polszerokosc korony, 0 = iglaste .. 1 = kopulaste
#else
attribute float aFoot; // metry nad podnozem bryly; < 0: grunt
#endif
void main() {
#ifdef TREES
  float d = distance(aTree.xz, cameraPosition.xz);
  if (d / lodEdge(aTree.xz) < ${LOD_MID.toFixed(1)}) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec2 to = (aTree.xz - cameraPosition.xz) / d;
  float w = mix(position.y, position.z, aShape.y) * aShape.x;
  vec3 wp = vec3(aTree.x - to.y * position.x * w, aTree.y + uv.y * aTree.w, aTree.z + to.x * position.x * w);
  float foot = smoothstep(uAtWater - 1.0, uAtWater + 6.0, wp.y);
  vTone = 0.0;
#else
  vec3 wp = (modelMatrix * vec4(position, 1.0)).xyz;
  float d = distance(wp.xz, cameraPosition.xz);
  float foot = aFoot < 0.0 ? smoothstep(uAtWater + 1.0, uAtWater + 34.0, wp.y) * 0.8 : 0.35 + 0.65 * smoothstep(0.0, 26.0, aFoot);
  foot *= smoothstep(${LOD_MID.toFixed(1)}, ${(LOD_MID + 220).toFixed(1)}, d);
  vTone = aFoot < 0.0 ? 1.0 : 0.0;
#endif
  float k = uAtDensity * ${TREE_FOG.toFixed(2)};
  float near = k * min(d, ${LOD_MID.toFixed(1)});
  vAlpha = foot * exp(-near * near - k * 0.5 * max(d - ${LOD_MID.toFixed(1)}, 0.0));
  vec3 rel = wp - cameraPosition;
  float len = length(rel);
  if (len > 700.0) rel *= (700.0 + 100.0 * (1.0 - exp(-(len - 700.0) / 450.0))) / len;
  gl_Position = projectionMatrix * viewMatrix * vec4(cameraPosition + rel, 1.0);
}`,
    fragmentShader: /* glsl */ `
uniform vec3 uAtFog;
varying float vAlpha;
varying float vTone;
void main() {
  if (vAlpha < 0.004) discard;
  gl_FragColor = vec4(uAtFog * mix(vec3(0.15, 0.18, 0.17), vec3(0.30, 0.36, 0.42), vTone), vAlpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  });
}

/** Pasek 2 segmentów: x = strona, y = profil iglasty, z = profil kopulasty, uv.y = wysokość. */
function horizonTreeGeometry(sites: ReadonlyArray<{ x: number; y: number; z: number; h: number; w: number; round: number }>): THREE.InstancedBufferGeometry {
  const g = new THREE.InstancedBufferGeometry();
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  [[0.1, 1, 0.42], [0.52, 0.56, 1], [1, 0.02, 0.3]].forEach(([t, spike, dome], i) => {
    for (const s of [-1, 1]) {
      pos.push(s, spike, dome);
      uv.push(0, t);
    }
    if (i < 2) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  });
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  const tree = new Float32Array(sites.length * 4);
  const shape = new Float32Array(sites.length * 2);
  sites.forEach((s, i) => {
    tree.set([s.x, s.y, s.z, s.h], i * 4);
    shape.set([s.w, s.round], i * 2);
  });
  g.setAttribute('aTree', new THREE.InstancedBufferAttribute(tree, 4));
  g.setAttribute('aShape', new THREE.InstancedBufferAttribute(shape, 2));
  g.instanceCount = sites.length;
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
  return g;
}

/** Prostopadłościany (x, y, z, w, h, d, ry, rx, rz) scalone w jedną geometrię z UV w metrach / `tile`. */
function boxesGeometry(boxes: number[][], tile: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const m = new THREE.Matrix4();
  const e = new THREE.Euler();
  const v = new THREE.Vector3();
  for (const [x, y, z, w, h, d, ry = 0, rx = 0, rz = 0] of boxes) {
    const g = new THREE.BoxGeometry(w, h, d).toNonIndexed();
    m.makeRotationFromEuler(e.set(rx, ry, rz, 'YXZ')).setPosition(x, y, z);
    const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
    for (let i = 0; i < 36; i++) {
      const [du, dv] = dims[Math.floor(i / 6)];
      v.fromBufferAttribute(g.attributes.position as THREE.BufferAttribute, i).applyMatrix4(m);
      pos.push(v.x, v.y, v.z);
      v.fromBufferAttribute(g.attributes.normal as THREE.BufferAttribute, i).transformDirection(m);
      nor.push(v.x, v.y, v.z);
      uv.push((g.attributes.uv.getX(i) * du) / tile + x * 0.37, (g.attributes.uv.getY(i) * dv) / tile + y * 0.21);
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  out.userData.boxes = boxes;
  return out;
}

/** Kratownica: pręty między punktami jako jedna geometria. */
function latticeGeometry(bars: Array<[V3, V3, number]>): THREE.BufferGeometry {
  return boxesGeometry(
    bars.map(([a, b, t]) => {
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const dz = b[2] - a[2];
      const len = Math.hypot(dx, dy, dz);
      return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, t, t, len, Math.atan2(dx, dz), -Math.asin(dy / len), 0];
    }),
    1.2,
  );
}

// ─────────────────────────────────────────────────────────────────────────────
//  Gotyk, koła zębate i kratownice nowych krain
// ─────────────────────────────────────────────────────────────────────────────

type Path2 = Array<[number, number]>;

/** Kontur ostrołuku o świetle `w`: od lewej podstawy przez klucz do prawej podstawy (`rise` ≥ w/2). */
function ogive(w: number, y0: number, spring: number, rise: number, x = 0, n = 7): Path2 {
  const a = w / 2;
  const k = (rise * rise - a * a) / (2 * a);
  const th = Math.atan2(rise, k);
  const right: Path2 = Array.from({ length: n + 1 }, (_, i) => {
    const t = th * (1 - i / n);
    return [-k + (a + k) * Math.cos(t), spring + (a + k) * Math.sin(t)];
  });
  const left = right.slice(1).reverse().map(([px, py]): [number, number] => [-px, py]);
  return [[-a, y0], ...left, ...right, [a, y0]].map(([px, py]): [number, number] => [px + x, py]);
}

function pathOf<T extends THREE.Path>(target: T, pts: Path2): T {
  pts.forEach(([x, y], i) => (i ? target.lineTo(x, y) : target.moveTo(x, y)));
  target.closePath();
  return target;
}

/** Płyta o obrysie `outline` z otworami, grubość `d`, wyśrodkowana w osi Z. */
function slabGeometry(outline: Path2, holes: Path2[], d: number): THREE.BufferGeometry {
  const s = pathOf(new THREE.Shape(), outline);
  for (const h of holes) s.holes.push(pathOf(new THREE.Path(), h));
  return new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false }).translate(0, 0, -d / 2);
}

const rectPath = (w: number, y0: number, y1: number): Path2 => [[-w / 2, y0], [w / 2, y0], [w / 2, y1], [-w / 2, y1]];
const circlePath = (r: number, y: number, n = 28): Path2 => Array.from({ length: n }, (_, i) => [Math.cos((i / n) * Math.PI * 2) * r, y + Math.sin((i / n) * Math.PI * 2) * r]);

/** Opaska wokół ostrołuku (archiwolta, żebro sklepienia) otwarta u dołu. */
function archBand(w: number, y0: number, spring: number, rise: number, band: number, d: number, n = 7): THREE.BufferGeometry {
  const inner = ogive(w, y0, spring, rise, 0, n);
  const outer = ogive(w + band * 2, y0, spring, rise + band * 1.15, 0, n);
  return slabGeometry([...outer, ...inner.reverse()], [], d);
}

/** Szyba w kształcie otworu, UV 0..1 — pod witraż z tekstury. */
function paneGeometry(outline: Path2): THREE.BufferGeometry {
  const geo = new THREE.ShapeGeometry(pathOf(new THREE.Shape(), outline));
  geo.computeBoundingBox();
  const b = geo.boundingBox!;
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) - b.min.x) / (b.max.x - b.min.x), (uv.getY(i) - b.min.y) / (b.max.y - b.min.y));
  return geo;
}

/** Koło zębate w płaszczyźnie XY. */
function gearGeometry(R: number, teeth: number, thick: number, spokes: number): THREE.BufferGeometry {
  const out: Path2 = [];
  for (let i = 0; i < teeth; i++) {
    for (const [k, r] of [[-0.3, 0.88], [-0.17, 1], [0.17, 1], [0.3, 0.88]]) {
      const a = ((i + k) / teeth) * Math.PI * 2;
      out.push([Math.cos(a) * R * r, Math.sin(a) * R * r]);
    }
  }
  const s = pathOf(new THREE.Shape(), out);
  for (let i = 0; i < spokes; i++) {
    const a0 = ((i + 0.12) / spokes) * Math.PI * 2;
    const a1 = ((i + 0.88) / spokes) * Math.PI * 2;
    const arc = (r: number, from: number, to: number): Path2 => Array.from({ length: 6 }, (_, q) => [Math.cos(lerp(from, to, q / 5)) * R * r, Math.sin(lerp(from, to, q / 5)) * R * r]);
    s.holes.push(pathOf(new THREE.Path(), [...arc(0.73, a0, a1), ...arc(0.27, a1 - 0.12, a0 + 0.12)]));
  }
  s.holes.push(pathOf(new THREE.Path(), circlePath(R * 0.09, 0, 14)));
  const b = Math.min(0.14, R * 0.02);
  return new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelSegments: 1 }).translate(0, 0, -thick / 2);
}

/** Dźwigar kratowy wzdłuż osi X: od 0 do `len`, jezdnia na y = 0, szerokość `w` w osi Z. */
function trussBars(len: number, w: number, h: number, panels: number, missing: (i: number, side: number) => boolean = () => false): Array<[V3, V3, number]> {
  const bars: Array<[V3, V3, number]> = [];
  const X = (i: number): number => (i / panels) * len;
  const top = (i: number): number => h * (0.82 + 0.18 * Math.sin((i / panels) * Math.PI));
  for (const s of [-1, 1]) {
    const z = (s * w) / 2;
    bars.push([[0, 0, z], [len, 0, z], 0.62]);
    for (let i = 0; i <= panels; i++) {
      if (missing(i, s)) continue;
      if (i > 0 && i < panels) bars.push([[X(i), 0, z], [X(i), top(i), z], 0.34]);
      if (i < panels) {
        bars.push(i === 0 ? [[0, 0, z], [X(1), top(1), z], 0.56] : i === panels - 1 ? [[X(i), top(i), z], [len, 0, z], 0.56] : [[X(i), top(i), z], [X(i + 1), top(i + 1), z], 0.56]);
        if (i > 0 && i < panels - 1) {
          bars.push([[X(i), 0, z], [X(i + 1), top(i + 1), z], 0.26]);
          bars.push([[X(i), top(i), z], [X(i + 1), 0, z], 0.26]);
        }
      }
    }
  }
  for (let i = 0; i <= panels; i++) {
    bars.push([[X(i), -0.1, -w / 2], [X(i), -0.1, w / 2], 0.46]);
    if (i > 0 && i < panels && !missing(i, 1) && !missing(i, -1)) {
      bars.push([[X(i), top(i), -w / 2], [X(i), top(i), w / 2], 0.28]);
      if (i < panels - 1) bars.push([[X(i), top(i), -w / 2], [X(i + 1), top(i + 1), w / 2], 0.18], [[X(i), top(i), w / 2], [X(i + 1), top(i + 1), -w / 2], 0.18]);
    }
  }
  return bars;
}

/** Witraż: ołowiana siatka i szkło w barwach soli, bursztynu i głębokiej wody. */
function makeStainedGlass(rose: boolean): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  const W = rose ? 512 : 256;
  const H = 512;
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  const rnd = makeRng(rose ? 1947 : 308);
  const glass = ['#e8a83c', '#f0c668', '#c8502c', '#8c2a2c', '#2f8c8a', '#1f5f7c', '#5fb0a4', '#f4e2b0', '#3a4f96'];
  g.fillStyle = '#120e0b';
  g.fillRect(0, 0, W, H);
  g.lineWidth = 4;
  g.strokeStyle = '#120e0b';
  const cell = (pts: Path2, col: string): void => {
    g.beginPath();
    pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.closePath();
    g.fillStyle = col;
    g.fill();
    g.stroke();
  };
  if (rose) {
    const p = (a: number, r: number): [number, number] => [256 + Math.cos(a) * r * 254, 256 + Math.sin(a) * r * 254];
    const rings = [0.12, 0.3, 0.52, 0.76, 0.98];
    for (let k = 0; k < 4; k++) {
      const n = k === 0 ? 12 : 24;
      for (let i = 0; i < n; i++) {
        const a0 = (i / n) * Math.PI * 2;
        const a1 = ((i + 1) / n) * Math.PI * 2;
        const m = (a0 + a1) / 2;
        const petal = k % 2 === 0;
        cell(petal ? [p(a0, rings[k]), p(m, rings[k + 1]), p(a1, rings[k])] : [p(a0, rings[k]), p(a0, rings[k + 1]), p(a1, rings[k + 1]), p(a1, rings[k])], glass[petal ? (i % 2 ? 0 : 4) : (i + k) % 3 === 0 ? 2 : 5]);
        if (petal) cell([p(a0, rings[k]), p(a0, rings[k + 1]), p(m, rings[k + 1])], glass[8]), cell([p(a1, rings[k]), p(a1, rings[k + 1]), p(m, rings[k + 1])], glass[3]);
      }
    }
    cell(circlePath(30, 0, 16).map(([x, y]): [number, number] => [256 + x, 256 + y]), glass[7]);
  } else {
    const n = 5;
    const s = W / n;
    for (let r = -1; r < H / s + 1; r++) {
      for (let i = -1; i <= n; i++) {
        const x = i * s + (r % 2 ? s / 2 : 0);
        const y = r * s;
        const mid = Math.abs(x + s / 2 - W / 2) < s * 0.9;
        cell([[x + s / 2, y - s * 0.55], [x + s, y + s * 0.5], [x + s / 2, y + s * 1.55], [x, y + s * 0.5]], glass[mid ? [0, 1, 7, 2][Math.floor(rnd() * 4)] : [4, 5, 6, 8, 3][Math.floor(rnd() * 5)]]);
      }
    }
    // postać z aureolą
    g.fillStyle = '#f4e2b0';
    g.beginPath();
    g.arc(W / 2, 170, 44, 0, 7);
    g.fill();
    g.stroke();
    cell([[W / 2 - 30, 180], [W / 2 + 30, 180], [W / 2 + 62, 420], [W / 2 - 62, 420]], '#1f5f7c');
    cell([[W / 2 - 14, 200], [W / 2 + 14, 200], [W / 2 + 24, 420], [W / 2 - 24, 420]], '#c8502c');
    g.fillStyle = '#7a5a3c';
    g.beginPath();
    g.ellipse(W / 2, 172, 21, 27, 0, 0, 7);
    g.fill();
    g.stroke();
  }
  // osad soli i brud w narożach
  for (let i = 0; i < 500; i++) {
    g.fillStyle = rnd() < 0.5 ? 'rgba(18,14,11,0.10)' : 'rgba(255,240,205,0.07)';
    g.fillRect(rnd() * W, rnd() * H, 3 + rnd() * 26, 3 + rnd() * 26);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Wysokości poprzeczek słupa energetycznego i ich półrozpiętość. */
const PYLON_ARMS: Array<[number, number]> = [[14.4, 5.2], [17.4, 4.2], [20.2, 3.2]];

/** Stalowy słup wysokiego napięcia: zwężany trzon z krzyżulcami i trzy poprzeczniki (wzdłuż X). */
function makePylonGeometry(): THREE.BufferGeometry {
  const bars: Array<[V3, V3, number]> = [];
  const half = (y: number): number => (y < 13 ? lerp(2.2, 0.62, y / 13) : lerp(0.62, 0.16, (y - 13) / 9));
  const levels = [-0.6, 2.6, 5.4, 7.9, 10.1, 12, 13.6, 15.2, 16.8, 18.4, 20, 22];
  const corner = (y: number, k: number): V3 => {
    const h = half(Math.max(0, y));
    return [k === 0 || k === 3 ? -h : h, y, k < 2 ? -h : h];
  };
  for (let i = 0; i < levels.length - 1; i++) {
    for (let k = 0; k < 4; k++) {
      const n = (k + 1) % 4;
      bars.push([corner(levels[i], k), corner(levels[i + 1], k), 0.17]);
      bars.push([corner(levels[i], k), corner(levels[i + 1], n), 0.08]);
      if (i < 7) bars.push([corner(levels[i], n), corner(levels[i + 1], k), 0.08]);
      if (i > 0) bars.push([corner(levels[i], k), corner(levels[i], n), 0.08]);
    }
  }
  for (const [y, w] of PYLON_ARMS) {
    const h = half(y);
    for (const s of [-1, 1]) {
      for (const z of [-h, h]) {
        bars.push([[s * h, y, z], [s * w, y + 0.1, 0], 0.11]);
        bars.push([[s * h, y + 1.1, z * 0.8], [s * w, y + 0.1, 0], 0.08]);
      }
      bars.push([[s * (h + w) * 0.5, y + 0.05, -h * 0.5], [s * (h + w) * 0.5, y + 0.6, 0], 0.07]);
      // łańcuch izolatorów
      bars.push([[s * w, y, 0], [s * w, y - 1.2, 0], 0.16]);
    }
  }
  return latticeGeometry(bars);
}

/** Sześciometrowy człon masztu radiowego o boku 1,1 m. */
function makeMastSection(): THREE.BufferGeometry {
  const bars: Array<[V3, V3, number]> = [];
  const h = 0.55;
  const c: Array<[number, number]> = [[-h, -h], [h, -h], [h, h], [-h, h]];
  for (let i = 0; i < 4; i++) {
    const y = i * 1.5;
    for (let k = 0; k < 4; k++) {
      const n = (k + 1) % 4;
      if (i === 0) bars.push([[c[k][0], 0, c[k][1]], [c[k][0], 6, c[k][1]], 0.1]);
      bars.push([[c[k][0], y, c[k][1]], [c[n][0], y, c[n][1]], 0.055]);
      const [p, q] = i % 2 === 0 ? [k, n] : [n, k];
      bars.push([[c[p][0], y, c[p][1]], [c[q][0], y + 1.5, c[q][1]], 0.055]);
    }
  }
  return latticeGeometry(bars);
}

/** Napis malowany wprost na betonie (przezroczyste tło, wyblakła farba). */
function makeStencilTexture(text: string, color: string, w = 1024, h = 192): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  g.fillStyle = color;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  let size = h * 0.86;
  do {
    g.font = `900 ${size}px "Arial Narrow", Arial, sans-serif`;
    size *= 0.95;
  } while (g.measureText(text).width > w * 0.95);
  g.fillText(text, w / 2, h * 0.53);
  // odpryski farby
  g.globalCompositeOperation = 'destination-out';
  const rnd = makeRng(text.length * 977 + 5);
  for (let i = 0; i < 900; i++) {
    g.globalAlpha = 0.25 + rnd() * 0.7;
    g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * rnd() * 16, 1 + rnd() * 5);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Sieć rybacka: romby ze sznurka na przezroczystym tle. */
function makeNetTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.strokeStyle = '#8d8262';
  g.lineWidth = 5;
  for (let i = -128; i <= 256; i += 32) {
    g.beginPath();
    g.moveTo(i, 0);
    g.lineTo(i + 128, 128);
    g.moveTo(i + 128, 0);
    g.lineTo(i, 128);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/** Drzewo wyrwane z korzeniami; w lesie stoi do góry nogami, wachlarzem korzeni ku niebu. */
function makeUprooted(seed: number): THREE.BufferGeometry {
  const rnd = makeRng(seed);
  const p = newParts();
  growBranches(p, rnd, { height: 2.5, radius: 0.19, lean: 0.1, levels: 3, children: 2, spread: 0.8, lift: 0.3, gnarl: 0.42 });
  for (let i = 0; i < 13; i++) {
    const a = i * 2.4 + rnd();
    const r = 0.55 + rnd() * 0.75;
    const drop = 0.25 + rnd() * 0.75;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const pts = [
      new THREE.Vector3(c * 0.08, -0.12, s * 0.08),
      new THREE.Vector3(c * r * 0.42, -0.42 - rnd() * 0.12, s * r * 0.42),
      new THREE.Vector3(c * r * 0.8 + (rnd() - 0.5) * 0.2, -0.45 - drop * 0.6, s * r * 0.8 + (rnd() - 0.5) * 0.2),
      new THREE.Vector3(c * r, -0.45 - drop, s * r),
    ];
    pushTube(p, pts, [0.15, 0.085, 0.04, 0.005], 5, 1, 0, 8);
  }
  // bryła ziemi trzymana przez korzenie
  pushTube(p, [new THREE.Vector3(0, -0.62, 0), new THREE.Vector3(0, -0.4, 0), new THREE.Vector3(0, -0.16, 0), new THREE.Vector3(0, -0.05, 0)], [0.01, 0.34, 0.38, 0.12], 9, 0.75, 0, 8);
  return partsGeometry(p);
}

function makeDeadTree(seed: number, spread: number): THREE.BufferGeometry {
  const p = newParts();
  const rnd = makeRng(seed);
  const tips = growBranches(p, rnd, { height: 2.1, radius: 0.135, lean: 0.14, levels: 3, children: 2, spread, lift: 0.4, gnarl: 0.42 });
  // drobne gałązki na końcach: bez nich korona wygląda jak kolce
  for (const tip of tips) {
    const out = new THREE.Vector3(tip.x, 0.35, tip.z).normalize();
    for (let k = 0; k < 3; k++) {
      const dir = out.clone().add(new THREE.Vector3((rnd() - 0.5) * 1.5, (rnd() - 0.35) * 1.1, (rnd() - 0.5) * 1.5)).normalize();
      const from = tip.clone().addScaledVector(out, -k * 0.07), len = 0.24 + rnd() * 0.32;
      pushTube(p, [from, from.clone().addScaledVector(dir, len * 0.55), from.clone().addScaledVector(dir, len).add(new THREE.Vector3(0, len * 0.16, 0))], [0.009, 0.006, 0.002], 3, 1, 0.3, 6);
    }
  }
  return partsGeometry(p);
}

/** Pęk kart skrzyżowanych w jednym punkcie (trzciny, trawa, krzewy). */
export function makeTuft(cards: number, w: number, h: number, splay: number, seed: number): THREE.BufferGeometry {
  const rnd = makeRng(seed);
  const p = newParts();
  const centre = new THREE.Vector3(0, -h * 0.4, 0);
  for (let i = 0; i < cards; i++) {
    const an = (i / cards) * Math.PI + rnd() * 0.4;
    const right = new THREE.Vector3(Math.cos(an), 0, Math.sin(an));
    const out = new THREE.Vector3(-Math.sin(an), 0, Math.cos(an)).multiplyScalar(i % 2 ? 1 : -1);
    const root = out.clone().multiplyScalar(splay * 0.3);
    pushCard(p, root, right, new THREE.Vector3(out.x * splay * 0.5, 1, out.z * splay * 0.5), new THREE.Vector3(out.x * splay * 0.25, -0.05, out.z * splay * 0.25), w * (0.85 + rnd() * 0.3), h * (0.85 + rnd() * 0.3), centre, 0.86 + rnd() * 0.24, false);
  }
  return partsGeometry(p);
}

/** Krzew: rozłożyste gałązki wyrastające z kilku pędów, gęstsze ku środkowi. */
export function makeShrub(seed: number): THREE.BufferGeometry {
  const rnd = makeRng(seed);
  const p = newParts();
  const centre = new THREE.Vector3(0, 0.1, 0);
  for (let i = 0; i < 13; i++) {
    const an = i * 2.4 + rnd() * 0.6;
    const r = Math.sqrt(i / 13) * 0.42;
    const out = new THREE.Vector3(Math.cos(an), 0, Math.sin(an));
    const face = an + Math.PI / 2 + (rnd() - 0.5) * 1.8;
    const root = out.clone().multiplyScalar(r);
    pushCard(p, root, new THREE.Vector3(Math.cos(face), 0, Math.sin(face)), new THREE.Vector3(out.x * r * 0.9, 1, out.z * r * 0.9), new THREE.Vector3(out.x * 0.12, -0.12, out.z * 0.12), 0.62 + rnd() * 0.2, (1 - r * 0.9) * (0.8 + rnd() * 0.35), centre, 0.6 + rnd() * 0.5, false);
  }
  return partsGeometry(p);
}

/** Powalony pień z kikutami gałęzi, leżący wzdłuż osi x. */
export function makeLog(seed: number): THREE.BufferGeometry {
  const rnd = makeRng(seed);
  const p = newParts();
  const at = (x: number): THREE.Vector3 => new THREE.Vector3(x, 0.14 + Math.sin(x) * 0.05, Math.sin(x * 0.7) * 0.12);
  pushTube(p, [at(-2.6), at(-2.55), at(-1), at(0.8), at(2.4), at(2.45)], [0.01, 0.3, 0.27, 0.22, 0.15, 0.01], 8, 1.1, 0, 8);
  for (const x of [-1.2, 0.2, 1.3, 1.9]) {
    const a = rnd() * 2.6 + 0.3;
    pushTube(p, [at(x), at(x).add(new THREE.Vector3(0.25, Math.sin(a) * 0.8, Math.cos(a) * 0.8))], [0.08, 0.012], 4, 1, 0, 8);
  }
  return partsGeometry(p);
}

/** Głaz: sfera pocięta płaszczyznami (płaskie, wyświecone powierzchnie) z drobną nierównością. */
export function makeRock(seed: number, detail = 2): THREE.BufferGeometry {
  const rnd = makeRng(seed);
  const src = new THREE.IcosahedronGeometry(0.5, detail);
  const planes: Array<[THREE.Vector3, number]> = [];
  for (let i = 0; i < 9; i++) planes.push([new THREE.Vector3(rnd() - 0.5, rnd() - 0.4, rnd() - 0.5).normalize(), 0.3 + rnd() * 0.14]);
  const pos = src.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  const uv = src.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    for (const [n, d] of planes) {
      const over = v.dot(n) - d;
      if (over > 0) v.addScaledVector(n, -over);
    }
    const k = 1 + (noise2(v.x * 7 + 9, v.z * 7 + v.y * 5, seed) - 0.5) * 0.16;
    pos.setXYZ(i, v.x * k, v.y * k, v.z * k);
    uv.setXY(i, uv.getX(i) * 2, uv.getY(i));
  }
  src.computeVertexNormals();
  return src;
}

/** Druza soli: kilka sześciobocznych słupów o ściętych czubkach. */
function makeCrystalCluster(seed: number): THREE.BufferGeometry {
  const rnd = makeRng(seed);
  const pos: number[] = [];
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const one = new THREE.Vector3(1, 1, 1);
  const n = 6;
  for (let i = 0; i < n; i++) {
    const main = i === 0;
    const h = main ? 1.05 : 0.35 + rnd() * 0.5;
    const r = main ? 0.2 : 0.09 + rnd() * 0.09;
    const an = rnd() * 6.28;
    const tilt = main ? 0.1 : 0.35 + rnd() * 0.5;
    const body = new THREE.CylinderGeometry(r * 0.92, r, h, 6, 1, true);
    body.translate(0, h / 2, 0);
    const cap = new THREE.ConeGeometry(r * 0.92, r * 1.7, 6, 1, true);
    cap.translate(0, h + r * 0.85, 0);
    q.setFromEuler(new THREE.Euler(Math.cos(an) * tilt, rnd() * 3, Math.sin(an) * tilt));
    m.compose(new THREE.Vector3(Math.sin(an) * -0.1, -0.45, Math.cos(an) * 0.1), q, one);
    for (const g of [body, cap]) {
      const ng = g.toNonIndexed().applyMatrix4(m);
      pos.push(...(ng.attributes.position.array as Float32Array));
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.computeVertexNormals();
  return out;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Korytarze — próbkowanie długości łuku (tory, słupy, kładki, latarnie)
// ─────────────────────────────────────────────────────────────────────────────

interface CorridorSample {
  x: number;
  z: number;
  h: number;
  /** kąt kierunku w radianach: atan2(dx, dz) (obrót wokół Y dla obiektu patrzącego +z) */
  angle: number;
  s: number;
}

function makeCorridorSampler(c: CorridorDef) {
  const cum: number[] = [0];
  for (let i = 0; i < c.nodes.length - 1; i++) {
    const a = c.nodes[i];
    const b = c.nodes[i + 1];
    cum.push(cum[i] + Math.hypot(b.x - a.x, b.z - a.z));
  }
  const total = cum[cum.length - 1];
  function at(s: number): CorridorSample {
    const ss = clamp(s, 0, total);
    let i = 0;
    while (i < cum.length - 2 && cum[i + 1] < ss) i++;
    const a = c.nodes[i];
    const b = c.nodes[i + 1];
    const segLen = cum[i + 1] - cum[i];
    const t = segLen > 0 ? (ss - cum[i]) / segLen : 0;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    return {
      x: lerp(a.x, b.x, t),
      z: lerp(a.z, b.z, t),
      h: lerp(a.h, b.h, t),
      angle: Math.atan2(dx, dz),
      s: ss,
    };
  }
  /** przesunięcie boczne w prawo względem kierunku marszu (lokalny +x obiektu) */
  function offsetAt(s: number, lateral: number): CorridorSample {
    const p = at(s);
    // kierunek: (sin a, cos a); prawo = (cos a, -sin a)
    return { x: p.x + Math.cos(p.angle) * lateral, z: p.z - Math.sin(p.angle) * lateral, h: p.h, angle: p.angle, s: p.s };
  }
  return { at, offsetAt, total };
}

// ─────────────────────────────────────────────────────────────────────────────
//  Kolorowanie wierzchołków terenu
// ─────────────────────────────────────────────────────────────────────────────

const _tcA = new THREE.Color();
const _tcB = new THREE.Color();
const _tcC = new THREE.Color();

/** Grunt regionów obrzeża: barwa ciemna, jasna, łata oraz udziały detalu [trawa, glina, szuter, sól]. */
const OUTER_GROUND: Partial<Record<RegionId, { a: number; b: number; patch: number; amount: number; splat: [number, number, number, number] }>> = {
  tunel_kolejowy: { a: 0x58553f, b: 0x7a7358, patch: 0x4b463a, amount: 0.5, splat: [0.75, 0.15, 0.35, 0] },
  sanatorium_brzezina: { a: 0x63633f, b: 0x948554, patch: 0xa88742, amount: 0.55, splat: [1.05, 0, 0, 0] },
  elektrownia_wodna: { a: 0x62614f, b: 0x7f7a66, patch: 0x55514a, amount: 0.45, splat: [0.6, 0.15, 0.45, 0] },
  las_utopionych: { a: 0x4b4c38, b: 0x6a6343, patch: 0x3a372b, amount: 0.65, splat: [0.6, 0.85, 0, 0] },
  cmentarz_parafialny: { a: 0x63664c, b: 0x8a8468, patch: 0xc4bda8, amount: 0.5, splat: [0.8, 0.1, 0.15, 0.35] },
  osada_rybacka: { a: 0x7a705a, b: 0x9d9174, patch: 0x5b5141, amount: 0.45, splat: [0.42, 0.45, 0.25, 0] },
  wyspa_radarowa: { a: 0x5a5e47, b: 0x7b775e, patch: 0x6f6d64, amount: 0.5, splat: [0.95, 0, 0.18, 0] },
  zatopiona_katedra: { a: 0x7b7a68, b: 0xa7a28d, patch: 0xd3ccb8, amount: 0.65, splat: [0.42, 0.2, 0.2, 0.75] },
  miasteczko_widmo: { a: 0x55604f, b: 0x7f8168, patch: 0x7c8a8c, amount: 0.5, splat: [0.95, 0, 0.15, 0] },
  bunkier_hydrologii: { a: 0x565b4a, b: 0x777461, patch: 0x6d6c66, amount: 0.5, splat: [0.85, 0.1, 0.2, 0] },
  wielki_most: { a: 0x5f5a4b, b: 0x857a64, patch: 0x574d41, amount: 0.55, splat: [0.5, 0.25, 0.5, 0] },
  solna_pustynia: { a: 0xd2ccbc, b: 0xeae5d8, patch: 0xc3bcaa, amount: 0.4, splat: [0, 0, 0.04, 0] },
};
const OUTER_IDS = Object.keys(OUTER_GROUND) as RegionId[];

/** `setHex` z pamięcią: przeliczanie sRGB przy każdym z 700 tys. wierzchołków dna doliny trwało pół sekundy. */
const hexCache = new Map<number, THREE.Color>();
function hexed(out: THREE.Color, hex: number): THREE.Color {
  let c = hexCache.get(hex);
  if (!c) hexCache.set(hex, (c = new THREE.Color(hex)));
  return out.copy(c);
}

function terrainVertexColor(s: TerrainSample, x: number, z: number, slope: number, out: THREE.Color): void {
  const n1 = noise2(x * 0.045, z * 0.045, 3);
  const n2 = noise2(x * 0.13 + 7.1, z * 0.13 - 3.4, 5);
  const h = s.height;
  const inf = s.influences;

  out.setRGB(0, 0, 0);
  let wsum = 0;
  const acc = (col: THREE.Color, w: number) => {
    if (w > 0.001) {
      out.r += col.r * w;
      out.g += col.g * w;
      out.b += col.b * w;
      wsum += w;
    }
  };

  // dzicz — podmokłe łąki i rozlewisko
  if (s.wildWeight > 0.001) {
    hexed(_tcA, 0x66684a).lerp(hexed(_tcB, 0x54563c), n1);
    _tcA.lerp(hexed(_tcB, 0x7d7452), smoothstep(0.6, 0.86, n2) * 0.4);
    acc(_tcA, s.wildWeight);
  }

  const wStary = inf.stary_przyplaw ?? 0;
  if (wStary > 0.001) {
    hexed(_tcA, 0x5b5f47).lerp(hexed(_tcB, 0x8a7f5c), n1);
    _tcA.lerp(hexed(_tcB, 0x55493b), smoothstep(0.6, 0.88, n2) * 0.55);
    acc(_tcA, wStary);
  }

  const wNB = inf.nowy_brzeg ?? 0;
  if (wNB > 0.001) {
    hexed(_tcA, 0x5b5f47).lerp(hexed(_tcB, 0x7b755f), n1);
    const dCity = Math.hypot(x - 262, z + 248);
    if (dCity < 60) {
      hexed(_tcC, 0x757061).lerp(hexed(_tcB, 0x8b8779), n2);
      _tcA.lerp(_tcC, (1 - smoothstep(47, 60, dCity)) * 0.92);
    }
    acc(_tcA, wNB);
  }

  const wArch = inf.archipelag_kapliczek ?? 0;
  if (wArch > 0.001) {
    if (h > 2.85) {
      hexed(_tcA, 0x9d9683).lerp(hexed(_tcB, 0x817b6e), n2);
      _tcA.lerp(hexed(_tcB, 0x566049), smoothstep(0.45, 0.8, n1) * 0.55);
      _tcA.lerp(hexed(_tcB, 0xc7c0ac), smoothstep(0.7, 0.9, n2) * 0.25);
    } else {
      hexed(_tcA, 0x5a5245).lerp(hexed(_tcB, 0x463f35), n2);
    }
    acc(_tcA, wArch);
  }

  const wPrison = inf.wiezienie_solne ?? 0;
  if (wPrison > 0.001) {
    hexed(_tcA, 0x6f6e69).lerp(hexed(_tcB, 0x8b897f), n1);
    _tcA.lerp(hexed(_tcB, 0x4f4d48), smoothstep(0.55, 0.85, n2) * 0.5);
    acc(_tcA, wPrison);
  }

  const wStation = inf.zatopiona_stacja ?? 0;
  if (wStation > 0.001) {
    hexed(_tcA, 0x5a5245).lerp(hexed(_tcB, 0x463f35), n1);
    _tcA.lerp(hexed(_tcB, 0x6c5c49), smoothstep(0.5, 0.85, n2) * 0.45);
    acc(_tcA, wStation);
  }

  const wSalt = inf.solne_wyrobiska ?? 0;
  if (wSalt > 0.001) {
    hexed(_tcA, 0x7d8067).lerp(hexed(_tcB, 0xcfc9b7), smoothstep(0.66, 0.9, s.baseHeight + (n1 - 0.5) * 0.28));
    _tcA.lerp(hexed(_tcB, 0x6c6455), smoothstep(0.62, 0.86, n2) * 0.35);
    acc(_tcA, wSalt);
  }

  const wCment = inf.cmentarzysko_barek ?? 0;
  if (wCment > 0.001) {
    hexed(_tcA, 0x7a7464).lerp(hexed(_tcB, 0x524b3f), smoothstep(0.4, 0.85, n1));
    if (s.baseHeight > 2.6) _tcA.lerp(hexed(_tcB, 0x8d8776), 0.6);
    else _tcA.lerp(hexed(_tcB, 0x463f35), smoothstep(0.55, 0.85, n2) * 0.4);
    acc(_tcA, wCment);
  }

  const wDno = inf.dno_rzeki ?? 0;
  if (wDno > 0.001) {
    hexed(_tcA, 0x463f35).lerp(hexed(_tcB, 0x5a5245), n1);
    _tcA.lerp(hexed(_tcB, 0xbfb9a6), smoothstep(0.58, 0.84, n2 + (s.baseHeight + 1.2) * 0.35) * 0.6);
    const md = Math.hypot(x - MONOLITH_POS.x, z - MONOLITH_POS.z);
    _tcA.lerp(hexed(_tcB, 0x6f8f5f), (1 - smoothstep(5, 30, md)) * 0.32);
    acc(_tcA, wDno);
  }

  for (const id of OUTER_IDS) {
    const w = inf[id] ?? 0;
    if (w <= 0.001) continue;
    const g = OUTER_GROUND[id]!;
    _tcA.setHex(g.a).lerp(_tcB.setHex(g.b), n1);
    _tcA.lerp(_tcB.setHex(g.patch), smoothstep(0.55, 0.88, n2) * g.amount);
    acc(_tcA, w);
  }

  out.multiplyScalar(1 / Math.max(wsum, 1e-4));

  // strome zbocza → goły kamień
  out.lerp(hexed(_tcA, 0x817b6e), smoothstep(0.55, 1.2, slope) * (0.5 + 0.3 * n2));

  // skraj doliny: jaśniejsza, sucha trawa przechodzi w ciemną zieleń krain dookoła (poza doliną autostrady)
  const rim = smoothstep(1255, 1385, Math.max(Math.abs(x), Math.abs(z)) + (n2 - 0.5) * 60) * (z < -1200 ? smoothstep(200, 300, Math.abs(x - 10)) : 1);
  if (rim > 0) {
    out.r *= 1 - 0.42 * rim;
    out.g *= 1 - 0.24 * rim;
    out.b *= 1 - 0.46 * rim;
  }

  // szlaki, drogi, nasypy, groble, kładki
  if (s.roadBlend > 0.01) {
    hexed(_tcA, 0x5c5a55).lerp(hexed(_tcB, 0x6b6860), n2);
    out.lerp(_tcA, smoothstep(0.12, 0.88, s.roadBlend) * 0.92);
    out.lerp(hexed(_tcB, 0x9a8f78), smoothstep(0.03, 0.32, s.roadBlend) * (1 - smoothstep(0.32, 0.7, s.roadBlend)) * 0.35);
  }
  if (s.railBlend > 0.01) {
    hexed(_tcA, 0x6a5b49).lerp(hexed(_tcB, 0x7a5c44), n2);
    out.lerp(_tcA, smoothstep(0.15, 0.85, s.railBlend) * 0.9);
  }
  if (s.trailBlend > 0.01) {
    hexed(_tcA, 0x7c6f58).lerp(hexed(_tcB, 0x6e634f), n2);
    out.lerp(_tcA, smoothstep(0.15, 0.85, s.trailBlend) * 0.85);
  }
  const bog = 1 - smoothstep(0.1, 0.5, inf.las_utopionych ?? 0); // w lesie kładka stoi na palach, bez kamiennego nasypu
  if (s.causewayBlend * bog > 0.01) {
    hexed(_tcA, 0x8d887a).lerp(hexed(_tcB, 0x9d9785), n2);
    out.lerp(_tcA, smoothstep(0.12, 0.78, s.causewayBlend * bog) * 0.86);
  }
  if (s.dykeBlend > 0.01) {
    hexed(_tcA, 0x6b675a).lerp(hexed(_tcB, 0x7c7668), n2);
    out.lerp(_tcA, smoothstep(0.12, 0.78, s.dykeBlend) * 0.82);
  }

  // place i podłogi (utwardzenia)
  if (s.flatBlend > 0.05) {
    let fc = -1;
    let strength = 0.45;
    if (Math.hypot(x - 262, z + 248) < 58) fc = -1; // miasto ma własną kolorystykę
    else if (Math.hypot(x + 10, z + 324) < 25) { fc = 0x7a6f59; strength = 0.38; }
    else if (Math.hypot(x - 252, z - 12) < 15 || Math.hypot(x - 232, z - 7) < 9) { fc = 0x8a877c; strength = 0.6; }
    else if (Math.hypot(x + 304, z - 170) < 20) { fc = 0x7c7b74; strength = 0.62; }
    else if (Math.hypot(x + 115, z - 290) < 15) { fc = 0xc6c0ad; strength = 0.6; }
    else if (Math.hypot(x - 258, z - 246) < 10) { fc = 0x8c8676; strength = 0.5; }
    else if (Math.hypot(x + 250, z + 76) < 9) { fc = 0x8a8578; strength = 0.55; }
    else if (Math.hypot(x - 495, z + 37) < 26) { fc = 0x716858; strength = 0.6; }
    else if (Math.abs(x + 300) < 34 && z > -487 && z < -464) { fc = 0x86816f; strength = 0.5; }
    else if (Math.hypot(x - 519, z + 442) < 44) { fc = 0x7d7c72; strength = 0.3; }
    else if (Math.hypot(x - CEMETERY_GATE.x, z - CEMETERY_GATE.z) < 14) { fc = 0x7f7a68; strength = 0.5; }
    else if (Math.abs(x - CATHEDRAL_POS.x) < 74 && z > 960 && z < 1124) { fc = 0xbab3a0; strength = 0.62; }
    else if (Math.hypot(x - MIRROR_SQUARE.x, z - MIRROR_SQUARE.z) < 84) { fc = 0x6f7272; strength = 0.85; }
    else if (Math.hypot(x - BUNKER_GATE.x, z - BUNKER_GATE.z + 12) < 74) { fc = 0x7b7a72; strength = 0.72; }
    if (fc >= 0) out.lerp(_tcA.setHex(fc), s.flatBlend * strength);
  }

  // korona Zapory 47: płyty betonu
  const crest = damCrest(s, h);
  if (crest > 0) out.lerp(hexed(_tcA, 0x8b887d).lerp(hexed(_tcB, 0x716e65), n2), crest * 0.85);

  // góry wokół doliny: hala i ściółka na stokach, goła skała tylko na stromiznach i szczytach
  const alp = smoothstep(13, 30, h);
  if (alp > 0) {
    const n3 = noise2(x * 0.017 + 3.3, z * 0.017 - 8.1, 9);
    hexed(_tcA, 0x545f3a).lerp(hexed(_tcB, 0x7d8150), smoothstep(0.35, 0.75, n3)).lerp(hexed(_tcC, 0x6e6440), smoothstep(0.6, 0.9, n1) * 0.4);
    out.lerp(_tcA, alp * 0.9);
    const bare = alpineRock(h, slope, n1, n2);
    if (bare > 0) out.lerp(hexed(_tcA, 0x6a6c66).lerp(hexed(_tcB, 0x96948a), n1 * 0.6 + n2 * 0.4), bare);
  }

  // wilgotne strefy zalewowe (ślady wysokiej / średniej / niskiej wody)
  for (const wl of [4.8, 2.3, 0.2]) {
    const band = 1 - smoothstep(0, 0.55, Math.abs(h - wl) + (n2 - 0.5) * 0.3);
    out.lerp(hexed(_tcA, 0x2c2b26), band * 0.42 * (1 - (inf.solna_pustynia ?? 0) * 0.9)); // na pustyni sól nie ciemnieje
  }

  // drobne zróżnicowanie jasności
  const k = 0.92 + 0.16 * n2;
  out.r *= k;
  out.g *= k;
  out.b *= k;
}

/** Udział gołej skały na stokach gór wokół doliny. */
function alpineRock(h: number, slope: number, n1: number, n2: number): number {
  return smoothstep(13, 30, h) * Math.max(smoothstep(1.05, 1.6, slope + (n2 - 0.5) * 0.3 + (n1 - 0.5) * 0.35), smoothstep(84, 116, h + (n1 - 0.5) * 34) * 0.85);
}

/** Udział betonowej nawierzchni korony zapory w punkcie. */
function damCrest(s: TerrainSample, h: number): number {
  return smoothstep(0.35, 0.7, s.influences.elektrownia_wodna ?? 0) * smoothstep(DAM_FACE.crest - 0.7, DAM_FACE.crest - 0.15, h);
}

const _turf = new THREE.Vector4();
/** Ile trawy rośnie w punkcie doliny (0–1): od wierzchołków gruntu, bez dróg, placów, błota i soli. */
export function valleyTurf(x: number, z: number, slope: number): number {
  const s = sampleTerrain(x, z);
  const g = terrainSplat(s, x, z, slope, _turf);
  return smoothstep(0.12, 0.42, g.x / (g.x + g.y + g.z + g.w)) * (1 - smoothstep(0.12, 0.4, s.pathBlend)) * (1 - smoothstep(0.55, 0.92, s.flatBlend));
}

/** Udziały detalu gruntu: trawa, glina, szuter, sól (mieszane w shaderze terenu). */
function terrainSplat(s: TerrainSample, x: number, z: number, slope: number, out: THREE.Vector4): THREE.Vector4 {
  const inf = s.influences;
  const h = s.height;
  const n1 = noise2(x * 0.045, z * 0.045, 3);
  const n2 = noise2(x * 0.13 + 7.1, z * 0.13 - 3.4, 5);
  const high = smoothstep(2.4, 3.1, h);
  let grass =
    (inf.stary_przyplaw ?? 0) + (inf.nowy_brzeg ?? 0) * 0.9 + (inf.archipelag_kapliczek ?? 0) * (0.15 + 0.75 * high) + s.wildWeight * 1.05 +
    (inf.wiezienie_solne ?? 0) * 0.45 + (inf.zatopiona_stacja ?? 0) * 0.45 + (inf.cmentarzysko_barek ?? 0) * 0.35 + (inf.solne_wyrobiska ?? 0) * 0.25;
  let mud = 0.3 - 0.17 * high + (inf.dno_rzeki ?? 0) * 0.75 + (inf.zatopiona_stacja ?? 0) * 0.4 + (inf.cmentarzysko_barek ?? 0) * 0.5 + smoothstep(0.55, 0.85, n2) * 0.35;
  let gravel = 0.12 + (inf.wiezienie_solne ?? 0) * 0.6;
  let salt = (inf.solne_wyrobiska ?? 0) * smoothstep(0.45, 0.95, s.baseHeight + (n1 - 0.5) * 0.4) * 1.3 + (inf.dno_rzeki ?? 0) * smoothstep(0.5, 0.85, n2) * 0.7;
  for (const id of OUTER_IDS) {
    const w = inf[id] ?? 0;
    if (w <= 0.001) continue;
    const [g, m, gr, sa] = OUTER_GROUND[id]!.splat;
    grass += g * w;
    mud += m * w;
    gravel += gr * w;
    salt += sa * w * smoothstep(0.55, 0.85, n2);
  }
  salt += (inf.solna_pustynia ?? 0) * 2.4;
  const crest = damCrest(s, h);
  grass *= 1 - crest * 0.9;
  gravel += crest;
  if (Math.hypot(x - 262, z + 248) < 58) {
    const k = 1 - smoothstep(46, 58, Math.hypot(x - 262, z + 248));
    gravel += k;
    grass *= 1 - k * 0.85;
  }
  const hard = Math.max(s.roadBlend, s.railBlend, s.causewayBlend * (1 - smoothstep(0.1, 0.5, inf.las_utopionych ?? 0)), s.dykeBlend);
  const steep = Math.max(smoothstep(0.55, 1.1, slope) * (1 - smoothstep(13, 30, h)), alpineRock(h, slope, n1, n2));
  grass = Math.max(grass, smoothstep(13, 30, h) * 0.9);
  let wet = 0;
  for (const wl of [4.8, 2.3, 0.2]) wet = Math.max(wet, 1 - smoothstep(0.1, 0.75, Math.abs(h - wl)));
  grass *= (1 - smoothstep(0.15, 0.75, hard)) * (1 - smoothstep(0.25, 0.85, s.trailBlend) * 0.85) * (1 - steep) * (1 - wet * (0.65 - 0.4 * s.wildWeight)) * (1 - s.flatBlend * 0.45) * smoothstep(0.25 - 0.15 * s.wildWeight, 0.8 - 0.3 * s.wildWeight, h);
  gravel += hard * 1.3 + steep * (h > 20 ? 0.45 : 0.9) + s.flatBlend * 0.25;
  mud += s.trailBlend * 0.6 + wet * 0.6;
  return out.set(grass * (0.7 + n1 * 0.6), mud, gravel, salt);
}

// ─────────────────────────────────────────────────────────────────────────────
//  GŁÓWNA FUNKCJA BUDUJĄCA
// ─────────────────────────────────────────────────────────────────────────────

/** Wejścia do ratusza, sanatorium, turbinowni zapory, bazy radarowej i metra. */
const NEW_DOORS = [{ x: 250.5, z: -265.5 }, { x: -300, z: -485 }, { x: 16, z: -548 }, { x: 520, z: -434 }, { x: 272, z: -212 }];
/** Zejście do metra: punkt drzwi oraz prostokąt szybu schodów (pawilon stoi za drzwiami, w stronę −Z). */
const METRO = { x: 272, z: -212, pit: { minX: 269.2, maxX: 274.8, minZ: -225.4, maxZ: -218.1 } };
/** Promień wolny od roślin i rekwizytów wokół drzwi. */
const DOOR_CLEAR = 4.6;

export function buildExteriorWorld(params: BuildExteriorWorldParams): BuiltExteriorWorld {
  const root = new THREE.Group();
  root.name = 'ExteriorWorld';

  const tex = createTextureLibrary();
  shareTextureLibrary(tex);
  const mats = makeMaterials(tex);
  const clockMat = worldMaterial(new THREE.MeshBasicMaterial({ color: 0xe4d3aa }));
  const glowTex = tex.glow;
  const baker = new StaticBaker();
  const smokeSources: Array<{ x: number; y: number; z: number; strength: number }> = [];
  const colliders: Collider[] = [];

  // ── pełne kolizje: kształty z geometrii brył w pasmach gruntu, wody i pokładu ──
  const collision = new CollisionWorld();
  // grunt dla kolizji w siatce 0,5 m z pamięcią: tysiące brył pyta o te same miejsca
  const heights = new Map<number, number>();
  const groundAt = (x: number, z: number): number => {
    const i = Math.round(x * 2);
    const j = Math.round(z * 2);
    const key = (i + 8192) * 16384 + (j + 8192);
    let h = heights.get(key);
    if (h === undefined) {
      h = getTerrainHeight(i / 2, j / 2);
      heights.set(key, h);
    }
    return h;
  };
  const waterBands: Band[] = ([3, 2, 1] as const).map((l) => ({
    mask: WATER_MASKS[l],
    lo: -0.4,
    hi: 1.2,
    level: WATER_HEIGHTS[l],
    floor: (x: number, z: number) => (groundAt(x, z) < WATER_HEIGHTS[l] - 0.3 ? WATER_HEIGHTS[l] : null),
  }));
  const solids = new ShapeGenerator(collision, [
    { mask: GROUND, lo: 0.45, hi: 1.8, floor: groundAt },
    ...waterBands,
    { mask: DECK, lo: 0.45, hi: 1.8, floor: params.deckAt ?? (() => null) },
  ]);
  baker.solids = solids;
  baker.wetSolids = new ShapeGenerator(collision, waterBands);

  // ── punkty chronione (luz kolizji wokół celów interakcji) ──────────────────
  const extArtifacts = params.artifacts.filter((a) => !a.interiorId);
  const extEchoes = params.echoes.filter((e) => !e.interiorId);
  const extPois = params.pois.filter((p) => !p.interiorId);
  const extNpcs = params.npcs.filter((n) => !n.interiorId);
  const protectedPts: ProtectedPoint[] = [];
  for (const a of extArtifacts) protectedPts.push({ x: a.x, z: a.z, pad: 4.4 });
  for (const e of extEchoes) protectedPts.push({ x: e.x, z: e.z, pad: 4.4 });
  for (const p of extPois) protectedPts.push({ x: p.x, z: p.z, pad: 4.6 });
  for (const s of params.sluices) protectedPts.push({ x: s.x, z: s.z, pad: 4.6 });
  for (const n of extNpcs) protectedPts.push({ x: n.x, z: n.z, pad: 4.4 });
  for (const it of Object.values(params.interiors)) {
    protectedPts.push({ x: it.exteriorX, z: it.exteriorZ, pad: 4.6 });
    protectedPts.push({ x: it.returnX, z: it.returnZ, pad: 4.6 });
  }
  for (const f of params.fastTravelStops) protectedPts.push({ x: f.x, z: f.z, pad: 4.3 });
  protectedPts.push({ x: PLAYER_SPAWN.x, z: PLAYER_SPAWN.z, pad: 4.0 });
  for (const d of NEW_DOORS) protectedPts.push({ ...d, pad: 4.6 });
  /** Przed drzwiami nie rośnie nic, nawet trzcina czy głaz. */
  const doorways = [...NEW_DOORS, ...Object.values(params.interiors).map((it) => ({ x: it.exteriorX, z: it.exteriorZ }))];

  function boxPointDist(px: number, pz: number, minX: number, maxX: number, minZ: number, maxZ: number): number {
    const dx = px < minX ? minX - px : px > maxX ? px - maxX : 0;
    const dz = pz < minZ ? minZ - pz : pz > maxZ ? pz - maxZ : 0;
    return Math.hypot(dx, dz);
  }

  function addCollider(minX: number, maxX: number, minZ: number, maxZ: number): boolean {
    for (const p of protectedPts) {
      if (boxPointDist(p.x, p.z, minX, maxX, minZ, maxZ) < p.pad) return false;
    }
    colliders.push({ minX, maxX, minZ, maxZ });
    return true;
  }

  /** Collider budynku z wejściem: zamiast pomijać całość, wycina kwadrat luzu wokół punktów chronionych. */
  function addColliderCarved(minX: number, maxX: number, minZ: number, maxZ: number): void {
    let rects: Collider[] = [{ minX, maxX, minZ, maxZ }];
    for (const p of protectedPts) {
      rects = rects.flatMap((r) => {
        if (boxPointDist(p.x, p.z, r.minX, r.maxX, r.minZ, r.maxZ) >= p.pad) return [r];
        const x0 = p.x - p.pad - 0.01;
        const x1 = p.x + p.pad + 0.01;
        const z0 = p.z - p.pad - 0.01;
        const z1 = p.z + p.pad + 0.01;
        const inX0 = Math.max(r.minX, x0);
        const inX1 = Math.min(r.maxX, x1);
        return [
          { ...r, maxX: Math.min(r.maxX, x0) },
          { ...r, minX: Math.max(r.minX, x1) },
          { minX: inX0, maxX: inX1, minZ: r.minZ, maxZ: Math.min(r.maxZ, z0) },
          { minX: inX0, maxX: inX1, minZ: Math.max(r.minZ, z1), maxZ: r.maxZ },
        ].filter((q) => q.maxX - q.minX > 0.6 && q.maxZ - q.minZ > 0.6);
      });
    }
    for (const r of rects) addCollider(r.minX, r.maxX, r.minZ, r.maxZ);
  }

  function isClearArea(x: number, z: number, r: number): boolean {
    if (z < -535 && Math.abs(x - 10) < 34 + r) return false;
    if (getHighwayZoneHeight(x, z) !== null || getMountainZoneHeight(x, z) !== null) return false;
    for (const p of protectedPts) {
      if (Math.hypot(p.x - x, p.z - z) < r) return false;
    }
    return true;
  }

  function hitsCollider(x: number, z: number, pad = 0): boolean {
    for (const c of colliders) {
      if (x > c.minX - pad && x < c.maxX + pad && z > c.minZ - pad && z < c.maxZ + pad) return true;
    }
    return false;
  }

  const cxOf = (name: string): CorridorDef => {
    const c = corridorIndex()[name];
    if (!c) throw new Error('Brak korytarza: ' + name);
    return c;
  };

  // ── listy animowanych obiektów ─────────────────────────────────────────────
  interface FlickerItem {
    mat: THREE.SpriteMaterial;
    base: number;
    amp: number;
    speed: number;
    phase: number;
  }
  const flickers: FlickerItem[] = [];

  interface ArtMarker {
    id: string;
    obj: THREE.Group;
    haloMat: THREE.SpriteMaterial;
    halo: THREE.Sprite;
    x: number;
    z: number;
    phase: number;
    boost: number;
  }
  const artMarkers: ArtMarker[] = [];

  interface EchoMarker {
    id: string;
    haloMat: THREE.SpriteMaterial;
    wispMat: THREE.SpriteMaterial;
    halo: THREE.Sprite;
    wisp: THREE.Sprite;
    chime: THREE.Object3D;
    x: number;
    z: number;
    phase: number;
    boost: number;
  }
  const echoMarkers: EchoMarker[] = [];

  interface SluiceMarker {
    id: string;
    wheel: THREE.Object3D;
    lampMat: THREE.MeshStandardMaterial;
    haloMat: THREE.SpriteMaterial;
    spin: number;
    activeBlend: number;
  }
  const sluiceMarkers: SluiceMarker[] = [];

  interface FloatItem {
    obj: THREE.Object3D;
    x: number;
    z: number;
    phase: number;
    rock: number;
  }
  const floats: FloatItem[] = [];

  interface SwayItem {
    obj: THREE.Object3D;
    baseY: number;
    phase: number;
  }
  const sways: SwayItem[] = [];

  interface BeamItem {
    obj: THREE.Object3D;
    mode: 'spin' | 'sweep';
    speed: number;
    amp: number;
    phase: number;
    baseRot: number;
  }
  const beams: BeamItem[] = [];

  interface PendulumItem {
    obj: THREE.Object3D;
    axis: 'x' | 'z';
    amp: number;
    speed: number;
    phase: number;
  }
  /** Huśtawki, wiszące latarnie, dzwonek, tablice na łańcuchach. */
  const pendulums: PendulumItem[] = [];

  interface BlinkItem {
    mat: THREE.SpriteMaterial;
    lamp: THREE.MeshBasicMaterial;
    period: number;
    phase: number;
  }
  /** Czerwone światła ostrzegawcze na masztach. */
  const blinkers: BlinkItem[] = [];

  /** Wskazówki zegarów: ujemna prędkość = czas biegnie wstecz. */
  const clockHands: Array<{ obj: THREE.Object3D; speed: number; base: number }> = [];
  const godRays: GodRaySource[] = [];
  const lampCones: LampConeSource[] = [];

  // ── listy instancji ────────────────────────────────────────────────────────
  const inst = {
    fencePost: makeList(false),
    fenceRail: makeList(false),
    bridgePlank: makeList(true),
    bridgePost: makeList(false),
    pole: makeList(false),
    crossarm: makeList(false),
    railSteel: makeList(false),
    sleeper: makeList(false),
    mooring: makeList(false),
  };
  const wirePts: number[] = [];
  let winSeq = 0;

  // ── okna ───────────────────────────────────────────────────────────────────
  interface WindowStyle {
    frame?: THREE.Color;
    shutter?: THREE.Color;
    /** bez ościeżnicy (okna za kratą, pasy przeszkleń) */
    bare?: boolean;
  }
  /** Osiem kadrów atlasu: 0–3 zapalone, 4–7 ciemne. */
  const paneGeos = Array.from({ length: 8 }, (_, i) => {
    const geo = new THREE.PlaneGeometry(1, 1);
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    const u0 = (i % 4) / 4;
    const v0 = i < 4 ? 0.5 : 0;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, u0 + 0.004 + uv.getX(k) * 0.242, v0 + 0.006 + uv.getY(k) * 0.488);
    return geo;
  });
  const _wm = new THREE.Matrix4();
  const _wl = new THREE.Matrix4();
  const _ws = new THREE.Vector3();
  const wallGlow = makeList(true);
  const groundGlow = makeList(true);

  /** Okno o środku (wx, wy, wz) wysuniętym ok. 0,1 m przed lico ściany; `ry` = kierunek na zewnątrz. */
  function addWindowAt(wx: number, wy: number, wz: number, w: number, h: number, ry: number, lit: boolean, style: WindowStyle = {}): void {
    const rnd = hashInt(Math.round(wx * 7) + winSeq, Math.round(wz * 11), 17);
    winSeq++;
    _wm.makeRotationY(ry).setPosition(wx, wy, wz);
    const put = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, sx: number, sy: number, sz: number, tint?: THREE.Color): void => {
      _wl.makeTranslation(x, y, z).premultiply(_wm);
      baker.add(root, geo, mat, _wl, _ws.set(sx, sy, sz), { cast: false, tint });
    };
    // skrzydła: szerokie okna dzielą się na kilka kadrów
    const n = Math.max(1, Math.round(w / 1.25));
    for (let i = 0; i < n; i++) {
      const pick = Math.floor(rnd * 97 + i * 3) % 4;
      const v = 0.86 + ((rnd * 53) % 1) * 0.26;
      put(paneGeos[lit ? pick : 4 + pick], lit ? mats.windowLit : mats.windowDark, -w / 2 + ((i + 0.5) / n) * w, 0, -0.055, w / n, h, 1, new THREE.Color(v, v, v));
    }
    const ft = style.frame ?? FRAME_WHITE;
    const cw = 0.085;
    if (!style.bare) {
      for (const s of [-1, 1]) put(UNIT_BOX, mats.painted, s * (w / 2 + cw / 2 - 0.02), 0, -0.05, cw, h + 0.06, 0.15, ft);
      put(UNIT_BOX, mats.painted, 0, h / 2 + cw / 2 - 0.02, -0.045, w + cw * 2, cw, 0.17, ft);
      // parapet z kapinosem
      put(UNIT_BOX, mats.trim, 0, -h / 2 - 0.05, 0.03, w + 0.34, 0.075, 0.3, ft);
    }
    // szprosy: słupek + ślemię w kształcie litery T
    const mt = 0.045;
    for (let i = 0; i < n; i++) {
      const cx = -w / 2 + ((i + 0.5) / n) * w;
      put(UNIT_BOX, mats.painted, cx, -h * 0.12, -0.035, mt, h * 0.76, 0.045, ft);
      if (i > 0) put(UNIT_BOX, mats.painted, -w / 2 + (i / n) * w, 0, -0.03, 0.08, h, 0.07, ft);
    }
    put(UNIT_BOX, mats.painted, 0, h * 0.26, -0.035, w, mt * 1.2, 0.05, ft);
    if (style.shutter) {
      for (const s of [-1, 1]) {
        const x = s * (w / 2 + 0.1 + w * 0.25);
        put(UNIT_BOX, mats.painted, x, 0, -0.045, w * 0.48, h + 0.02, 0.05, style.shutter);
        for (const y of [-0.34, 0.34]) put(UNIT_BOX, mats.painted, x, y * h, -0.012, w * 0.44, 0.08, 0.03, new THREE.Color().copy(style.shutter).multiplyScalar(0.72));
      }
    }
    if (lit && w > 0.5) {
      const nx = Math.sin(ry);
      const nz = Math.cos(ry);
      const col = new THREE.Color(0xffa24e);
      pushInstance(wallGlow, wx - nx * 0.075, wy - h * 0.06, wz - nz * 0.075, w * 3.1, h * 2.5, 1, ry, 0, 0, col);
      const px = wx + nx * 2.0;
      const pz = wz + nz * 2.0;
      const gy = getTerrainHeight(px, pz);
      if (wy - gy < 3.2 && wy - gy > 0.4) {
        // plama światła ułożona na nachyleniu terenu
        const e = 1.2;
        const sf = (getTerrainHeight(px + nx * e, pz + nz * e) - getTerrainHeight(px - nx * e, pz - nz * e)) / (2 * e);
        pushInstance(groundGlow, px, gy + 0.09, pz, w * 3.0, 5.0, 1, ry, -Math.PI / 2 - Math.atan(sf), 0, col);
      }
    }
  }

  // ── światła punktowe: wiele źródeł w świecie, kilka prawdziwych lamp ───────
  interface LightAnchor {
    x: number;
    y: number;
    z: number;
    color: THREE.Color;
    intensity: number;
    distance: number;
    /** kwadrat odległości od gracza, liczony co klatkę */
    rank: number;
  }
  const lightAnchors: LightAnchor[] = [];

  /**
   * Rejestruje źródło światła. Każdy PointLight kosztuje w każdym pikselu sceny, dlatego świat ma
   * stałą pulę lamp, które `update()` przenosi (z wygaszeniem) do źródeł najbliższych graczowi.
   */
  function addPointLight(x: number, y: number, z: number, color: number, intensity: number, distance: number): void {
    lightAnchors.push({ x, y, z, color: new THREE.Color(color), intensity, distance, rank: 0 });
  }

  /** Snop światła: jasny przy źródle, gasnący ku końcowi. */
  function makeBeam(radius: number, length: number, opacity: number): THREE.Group {
    const g = new THREE.Group();
    for (const [rk, ok] of [[1, 1], [0.45, 0.8]] as const) {
      const geo = new THREE.ConeGeometry(radius * rk, length, 28, 6, true);
      const pos = geo.attributes.position as THREE.BufferAttribute;
      const col = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) col.fill(Math.pow(clamp(pos.getY(i) / length + 0.5, 0, 1), 1.6), i * 3, i * 3 + 3);
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      const mat = applyAtmosphere(
        new THREE.MeshBasicMaterial({ color: 0xffd7a6, vertexColors: true, transparent: true, opacity: opacity * ok, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
        { additive: true, beam: true },
      );
      const cone = new THREE.Mesh(geo, mat);
      cone.rotation.x = -Math.PI / 2;
      cone.position.z = length / 2;
      cone.renderOrder = 2;
      g.add(cone);
    }
    return g;
  }

  /** Otwarte skrzydło bramy z prętów (zawias w punkcie x,z; skrzydło biegnie wzdłuż lokalnej osi X). */
  function addGateLeaf(x: number, z: number, ry: number, w: number, h: number): void {
    const g = new THREE.Group();
    g.position.set(x, getTerrainHeight(x, z) + 0.12, z);
    g.rotation.y = ry;
    root.add(g);
    for (const y of [0.08, h * 0.5, h]) addBox(g, mats.iron, w / 2, y, 0, w, 0.09, 0.07);
    for (const px of [0, w]) addBox(g, mats.iron, px, h / 2, 0, 0.1, h + 0.1, 0.09);
    const n = Math.round(w / 0.32);
    for (let i = 1; i < n; i++) addCyl(g, mats.iron, (i / n) * w, h / 2 + 0.1, 0, 0.024, 0.024, h + 0.3, 6);
    addBox(g, mats.iron, w / 2, h * 0.27, 0.02, Math.hypot(w, h * 0.45), 0.06, 0.04, 0, { rz: Math.atan2(h * 0.45, w), cast: false });
  }

  interface LightSlot {
    light: THREE.PointLight;
    anchor: LightAnchor | null;
    fade: number;
  }
  const LIGHT_POOL = 3;
  const lightSlots: LightSlot[] = [];

  // ── roślinność i kamienie: prototypy + listy instancji ─────────────────────
  interface FloraBatch {
    geo: THREE.BufferGeometry;
    mat: THREE.Material;
    list: InstanceList;
    cast: boolean;
    /** ukrywaj komórki dalsze niż tyle metrów (0 = nigdy) */
    far: number;
    /** drzewa: duże kafle, przełączanie LOD osobno dla każdej instancji */
    tree?: boolean;
  }
  const flora: FloraBatch[] = [];
  /** Obiekty ukrywane, gdy gracz jest dalej niż `far` — i tak toną we mgle. */
  const farChunks: Array<{ mesh: THREE.Object3D; x: number; z: number; far: number; rad: number; tall: boolean; /** LOD 1: kafel w całości bliższy niż tyle jest zbędny */ near?: number; /** drzewa: rysuj tylko instancje bliższe niż tyle */ trim?: number; /** największa bryła w paczce [m] — ze szczytu i z samolotu drobnica znika wcześniej */ piece?: number }> = [];
  interface TreeSite {
    kind: Tree;
    m: THREE.Matrix4;
    /** wysokość i połowa szerokości korony przed skalowaniem */
    h: number;
    w: number;
    tint: THREE.Color;
  }
  const treeSites: TreeSite[] = [];
  /** Drzewa poza mapą, od razu jako sylwetki. */
  const horizonTrees: Array<{ x: number; y: number; z: number; h: number; w: number; round: number }> = [];
  const horizonMeshes: THREE.Mesh[] = [];
  /** Zagrody i pojazdy: x, z, promień. */
  const yards: Array<[number, number, number]> = [];
  const batch = (geo: THREE.BufferGeometry, mat: THREE.Material, cast: boolean, far = 0): InstanceList => {
    const list = makeList(true);
    flora.push({ geo, mat, list, cast, far });
    return list;
  };
  const leafMat = (map: THREE.Texture, color: number, sway: number): THREE.MeshStandardMaterial =>
    applyAtmosphere(
      new THREE.MeshStandardMaterial({ map, color, alphaTest: 0.35, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 0.92, vertexColors: true }),
      { foliage: true, sway },
    );
  const barkMat = applyAtmosphere(
    new THREE.MeshStandardMaterial({ map: tex.bark.map, bumpMap: tex.bark.orm, bumpScale: 5, roughness: 0.95, vertexColors: true }),
    { sway: 0.05, moss: 0.35 },
  );
  const rockMat = applyAtmosphere(
    new THREE.MeshStandardMaterial({ color: 0x8d887c, roughness: 0.95 }),
    { moss: 0.65 },
  );
  boulderSkin(rockMat);
  const crystalMat = applyAtmosphere(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.24, metalness: 0.04, emissive: 0x131a18 }), { rim: 0.55 });
  const near = <T extends THREE.Material>(m: T): T => withLod(m, 0, LOD_NEAR);
  const willowLeaf = near(leafMat(tex.willow, 0xffffff, 0.24));
  const twigLeaf = near(leafMat(tex.twigs, 0xffffff, 0.12));
  const needleLeaf = near(leafMat(makeNeedleTexture(), 0xffffff, 0.09));
  /** Kora drzew z poziomami LOD; powalone i odwrócone pnie używają `barkMat` bez limitu. */
  const treeBark = near(applyAtmosphere(barkMat.clone(), { sway: 0.05, moss: 0.35 }));
  interface TreeBatch {
    kind: Tree;
    h: number;
    w: number;
    wood: InstanceList;
    leaves: InstanceList | null;
  }
  const treeList = (geo: THREE.BufferGeometry, mat: THREE.Material): InstanceList => {
    const list = batch(geo, mat, true, LOD_NEAR + 16);
    flora[flora.length - 1].tree = true;
    return list;
  };
  const treeBatch = (kind: Tree, h: number, w: number, p: TreeProto, leaf: THREE.Material, bark: THREE.Material = treeBark): TreeBatch => ({
    kind, h, w,
    wood: treeList(p.wood, bark),
    leaves: p.leaves ? treeList(p.leaves, leaf) : null,
  });
  const spruce = [121, 122].map((seed) => treeBatch(Tree.Spruce, 11, 2.4, makeSpruce(seed), needleLeaf));
  const pines = [131, 132].map((seed) => treeBatch(Tree.Pine, 11, 2.4, makePine(seed), needleLeaf));
  const weeping = [71, 72].map((seed) => treeBatch(Tree.Willow, 5, 2.6, makeWeepingWillow(seed), willowLeaf));
  const pollard = [81, 82].map((seed) => treeBatch(Tree.Willow, 5, 2.4, makePollardWillow(seed), twigLeaf));
  const poplar = [91, 92].map((seed) => treeBatch(Tree.Poplar, 9.4, 1.2, makePoplar(seed), twigLeaf));
  const deadTrees = [[61, 0.7], [62, 0.95], [63, 0.8]].map(([seed, spread]) => treeList(makeDeadTree(seed, spread), treeBark));
  const birchBark = applyAtmosphere(
    new THREE.MeshStandardMaterial({ map: tex.plaster.map, bumpMap: tex.bark.orm, bumpScale: 1.6, roughness: 0.88, vertexColors: true, color: 0xf6f2e6 }),
    { sway: 0.05, moss: 0.1 },
  );
  near(birchBark);
  const birchLeaf = near(leafMat(tex.willow, 0xffffff, 0.2));
  const birch = [101, 102, 103].map((seed) => treeBatch(Tree.Birch, 8.6, 1.7, makeBirch(seed), birchLeaf, birchBark));
  const uprooted = [111, 112, 113].map((seed) => batch(makeUprooted(seed), barkMat, true, 680));
  const rockLists = [31, 32, 33].map((seed) => batch(makeRock(seed), rockMat, true, 420));
  const crystalLists = [41, 42].map((seed) => batch(makeCrystalCluster(seed), crystalMat, true));
  const reedLists = [51, 52].map((seed) => batch(makeTuft(5, 1.15, 1, 0.42, seed), leafMat(tex.reeds, 0xffffff, 0.16), false, 330));
  const grassLists = [55, 56].map((seed) => batch(makeTuft(4, 1.0, 1, 0.38, seed), leafMat(tex.grass, 0xffffff, 0.1), false, 95));
  const bushList = batch(makeShrub(57), twigLeaf, false, LOD_NEAR + 16);
  const fernList = batch(makeTuft(6, 0.8, 0.9, 1.5, 58), twigLeaf, false, 150);
  const smallRocks = batch(makeRock(34, 1), rockMat, false, 260);
  const logList = batch(makeLog(35), barkMat, false, 200);

  /** Skrajnia toru drezyny: żadnego drzewa bliżej niż `r` od osi. */
  function nearHandcar(x: number, z: number, r: number): boolean {
    for (let i = 0; i < HANDCAR_PATH.length - 1; i++) {
      const [ax, az] = HANDCAR_PATH[i];
      const [bx, bz] = HANDCAR_PATH[i + 1];
      const dx = bx - ax;
      const dz = bz - az;
      const k = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
      if (Math.hypot(x - ax - dx * k, z - az - dz * k) < r) return true;
    }
    return false;
  }

  function plant(t: TreeBatch, x: number, z: number, scale: number, seed: number, leafTint: THREE.Color): void {
    if (z < -535 && Math.abs(x - 10) < 34) return;
    if (getHighwayZoneHeight(x, z) !== null || getMountainZoneHeight(x, z) !== null) return;
    if (nearHandcar(x, z, 3.5)) return;
    const y = getTerrainHeight(x, z);
    const r = hashInt(Math.round(x * 3), Math.round(z * 3), seed);
    const ry = r * 6.28;
    const sy = scale * (0.92 + ((r * 7) % 1) * 0.2);
    pushInstance(t.wood, x, y, z, scale, sy, scale, ry, 0, 0, new THREE.Color(0xffffff).multiplyScalar(0.8 + ((r * 13) % 1) * 0.3));
    const shade = leafTint.clone().multiplyScalar(0.88 + ((r * 5) % 1) * 0.24);
    if (t.leaves) pushInstance(t.leaves, x, y, z, scale, sy, scale, ry, 0, 0, shade);
    treeSites.push({ kind: t.kind, m: t.wood.matrices[t.wood.matrices.length - 1], h: t.h, w: t.w, tint: shade });
  }

  // ── renderowalne obiekty rdzenia (kontrakt) ────────────────────────────────
  // Niebo
  const skyMaterial = createSkyMaterial();
  const skyMesh = new THREE.Mesh(createSkyGeometry(820), skyMaterial);
  skyMesh.name = 'SkyDome';
  skyMesh.renderOrder = 1000; // na końcu listy nieprzezroczystych: chmury liczone tylko tam, gdzie widać niebo
  skyMesh.frustumCulled = false;
  root.add(skyMesh);

  // Rysowany jako pierwszy, niewidzialny trójkąt: przed resztą świata przepisuje pogodę
  // ze `scene.fog` do wspólnych uniformów atmosfery.
  const syncGeo = new THREE.BufferGeometry();
  syncGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0, 0], 3));
  const syncMesh = new THREE.Mesh(syncGeo, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
  syncMesh.name = 'AtmosphereSync';
  syncMesh.renderOrder = -1000;
  syncMesh.frustumCulled = false;
  const eye = new THREE.Vector3();
  const eyeLocal = new THREE.Vector3();
  syncMesh.onBeforeRender = (_renderer, scene, camera) => {
    syncAtmosphere(scene.fog);
    // kamera gry nie zna ścian: jeśli stoi w środku budynku, cała jego bryła jest ukrywana
    eye.setFromMatrixPosition(camera.matrixWorld);
    ATMOSPHERE.uAtRoomSize.value.set(0, 0, 0);
    for (const room of baker.rooms) {
      eyeLocal.copy(eye).applyMatrix4(room.inv);
      if (Math.abs(eyeLocal.x) > 0.5 || Math.abs(eyeLocal.y) > 0.5 || Math.abs(eyeLocal.z) > 0.5) continue;
      ATMOSPHERE.uAtRoom.value.copy(room.inv);
      ATMOSPHERE.uAtRoomSize.value.copy(room.size);
      break;
    }
  };
  root.add(syncMesh);

  // ── TEREN 2800×2800 ────────────────────────────────────────────────────────
  // Oczko siatki to 3⅓ m: przy rzadszej siatce drogi i progi rozjeżdżałyby się z getTerrainHeight,
  // po którym chodzi gracz. Świat dzieli się na 14×14 kafli; dalsze kafle przełączają się na co drugi
  // i co czwarty węzeł (te same wierzchołki, inny indeks), a za kurtyną mgły znikają. Fartuch wokół
  // kafla zasłania szczeliny między poziomami detalu.
  const TERRAIN_TILES = 14;
  const TILE_SEG = VALLEY_CELLS / TERRAIN_TILES;
  const TERRAIN_SIDE = TERRAIN_TILES * TILE_SEG + 1;
  const terrainMat = applyAtmosphere(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0 }), { ground: tex.ground });
  const terrainHeights = new Float32Array(TERRAIN_SIDE * TERRAIN_SIDE);
  interface TerrainTile {
    mesh: THREE.Mesh;
    minX: number;
    minZ: number;
    /** szczyty widać dalej niż niziny */
    high: boolean;
    lod: number;
    /** własne indeksy (kafel z otworem w gruncie) zamiast wspólnych `tileLods` */
    lods?: THREE.BufferAttribute[];
  }
  const TILE_SIZE = (WORLD_HALF_SIZE * 2) / TERRAIN_TILES;
  const terrainTiles: TerrainTile[] = [];
  const tileLods: THREE.BufferAttribute[] = [];
  {
    const side = TERRAIN_SIDE;
    const step = (WORLD_HALF_SIZE * 2) / (side - 1);
    const heights = terrainHeights;
    const rowOf = (row: number): TerrainSample[] => {
      const out: TerrainSample[] = new Array(side);
      const z = -WORLD_HALF_SIZE + row * step;
      for (let col = 0; col < side; col++) {
        const x = -WORLD_HALF_SIZE + col * step;
        const s = sampleTerrain(x, z);
        const mtn = getMountainZoneHeight(x, z);
        const hw = mtn ?? getHighwayZoneHeight(x, z);
        if (hw !== null) s.height = hw - 1.6;
        out[col] = s;
        heights[row * side + col] = out[col].height;
      }
      return out;
    };

    // ── indeksy trzech poziomów detalu, wspólne dla wszystkich kafli ──
    const tileSide = TILE_SEG + 1;
    const inner = tileSide * tileSide;
    /** wierzchołki obwodu (cztery krawędzie po tileSide), dla nich istnieją opuszczone kopie */
    const edge: number[] = [];
    for (let i = 0; i < tileSide; i++) edge.push(i);
    for (let i = 0; i < tileSide; i++) edge.push(TILE_SEG * tileSide + i);
    for (let i = 0; i < tileSide; i++) edge.push(i * tileSide);
    for (let i = 0; i < tileSide; i++) edge.push(i * tileSide + TILE_SEG);
    for (const st of [1, 2, 4]) {
      const index: number[] = [];
      for (let r = 0; r < TILE_SEG; r += st) {
        for (let c = 0; c < TILE_SEG; c += st) {
          const a = r * tileSide + c;
          const dn = tileSide * st;
          index.push(a, a + dn, a + st, a + dn, a + dn + st, a + st);
        }
      }
      for (let e = 0; e < 4; e++) {
        for (let i = 0; i < TILE_SEG; i += st) {
          const k = e * tileSide + i;
          const [a, b, c, d] = [edge[k], edge[k + st], inner + k, inner + k + st];
          index.push(a, b, c, b, d, c, a, c, b, b, c, d);
        }
      }
      tileLods.push(new THREE.Uint16BufferAttribute(index, 1));
    }

    // ── bufory kafli wypełniane wierszami, żeby nie trzymać 700 tys. próbek naraz ──
    const total = inner + edge.length;
    const tiles = Array.from({ length: TERRAIN_TILES * TERRAIN_TILES }, () => ({
      pos: new Float32Array(total * 3),
      nor: new Int8Array(total * 4),
      col: new Uint16Array(total * 4),
      spl: new Uint8Array(total * 4),
      top: -Infinity,
    }));
    const sp = new THREE.Vector4();
    const tmp = new THREE.Color();
    let cur = rowOf(0);
    let next = rowOf(1);
    for (let row = 0; row < side; row++) {
      const rowU = Math.max(row - 1, 0);
      const rowD = Math.min(row + 1, side - 1);
      const z = -WORLD_HALF_SIZE + row * step;
      for (let col = 0; col < side; col++) {
        const i = row * side + col;
        const colL = Math.max(col - 1, 0);
        const colR = Math.min(col + 1, side - 1);
        // normalne liczone z całej mapy, więc na szwach kafli nie ma załamań światła
        const gx = (heights[row * side + colR] - heights[row * side + colL]) / ((colR - colL) * step);
        const gz = (heights[rowD * side + col] - heights[rowU * side + col]) / ((rowD - rowU) * step);
        const slope = Math.hypot(gx, gz);
        const x = -WORLD_HALF_SIZE + col * step;
        const inv = 127 / Math.hypot(slope, 1);
        terrainVertexColor(cur[col], x, z, slope, tmp);
        terrainSplat(cur[col], x, z, slope, sp);
        const spMax = Math.max(sp.x, sp.y, sp.z, sp.w, 1e-3); // shader normalizuje udziały, liczą się proporcje
        const tz1 = Math.min(TERRAIN_TILES - 1, Math.floor(row / TILE_SEG));
        const tx1 = Math.min(TERRAIN_TILES - 1, Math.floor(col / TILE_SEG));
        const tz0 = row > 0 && row % TILE_SEG === 0 ? row / TILE_SEG - 1 : tz1;
        const tx0 = col > 0 && col % TILE_SEG === 0 ? col / TILE_SEG - 1 : tx1;
        for (let tz = tz0; tz <= tz1; tz++) {
          for (let tx = tx0; tx <= tx1; tx++) {
            const t = tiles[tz * TERRAIN_TILES + tx];
            const k = (row - tz * TILE_SEG) * tileSide + (col - tx * TILE_SEG);
            t.pos[k * 3] = x;
            t.pos[k * 3 + 1] = heights[i];
            t.pos[k * 3 + 2] = z;
            t.nor[k * 4] = Math.round(-gx * inv);
            t.nor[k * 4 + 1] = Math.round(inv);
            t.nor[k * 4 + 2] = Math.round(-gz * inv);
            t.col[k * 4] = clamp(tmp.r, 0, 1) * 65535;
            t.col[k * 4 + 1] = clamp(tmp.g, 0, 1) * 65535;
            t.col[k * 4 + 2] = clamp(tmp.b, 0, 1) * 65535;
            t.spl[k * 4] = (sp.x / spMax) * 255;
            t.spl[k * 4 + 1] = (sp.y / spMax) * 255;
            t.spl[k * 4 + 2] = (sp.z / spMax) * 255;
            t.spl[k * 4 + 3] = (sp.w / spMax) * 255;
            if (heights[i] > t.top) t.top = heights[i];
          }
        }
      }
      cur = next;
      if (row + 2 < side) next = rowOf(row + 2);
    }
    tiles.forEach((t, id) => {
      edge.forEach((src, q) => {
        const k = inner + q;
        for (let a = 0; a < 3; a++) {
          t.pos[k * 3 + a] = t.pos[src * 3 + a] - (a === 1 ? 2.5 : 0);
          t.nor[k * 4 + a] = t.nor[src * 4 + a];
          t.col[k * 4 + a] = t.col[src * 4 + a];
        }
        for (let a = 0; a < 4; a++) t.spl[k * 4 + a] = t.spl[src * 4 + a];
      });
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(t.pos, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(t.nor, 4, true));
      geo.setAttribute('color', new THREE.BufferAttribute(t.col, 4, true));
      geo.setAttribute('aSplat', new THREE.BufferAttribute(t.spl, 4, true));
      geo.setIndex(tileLods[0]);
      geo.computeBoundingSphere();
      const m = new THREE.Mesh(geo, terrainMat);
      m.name = 'Terrain';
      m.renderOrder = TERRAIN_ORDER;
      m.receiveShadow = true;
      m.matrixAutoUpdate = false;
      root.add(m);
      const tx = id % TERRAIN_TILES;
      const tz = Math.floor(id / TERRAIN_TILES);
      terrainTiles.push({ mesh: m, minX: -WORLD_HALF_SIZE + tx * TILE_SIZE, minZ: -WORLD_HALF_SIZE + tz * TILE_SIZE, high: t.top > 15, lod: 0 });
    });

    // ── otwór na schody metra: z najbliższego poziomu detalu wypadają oczka nad szybem ──
    {
      const { pit } = METRO;
      const tx = Math.floor((METRO.x + WORLD_HALF_SIZE) / TILE_SIZE);
      const tz = Math.floor((pit.minZ + WORLD_HALF_SIZE) / TILE_SIZE);
      const tile = terrainTiles[tz * TERRAIN_TILES + tx];
      const pos = tile.mesh.geometry.attributes.position as THREE.BufferAttribute;
      const src = tileLods[0];
      const kept: number[] = [];
      for (let i = 0; i < src.count; i += 3) {
        const v = [src.getX(i), src.getX(i + 1), src.getX(i + 2)];
        const xs = v.map((k) => pos.getX(k));
        const zs = v.map((k) => pos.getZ(k));
        // obrys trójkąta wystarcza: oba trójkąty oczka mają ten sam prostokąt
        const over = Math.max(...xs) > pit.minX && Math.min(...xs) < pit.maxX && Math.max(...zs) > pit.minZ && Math.min(...zs) < pit.maxZ;
        if (!over) kept.push(...v);
      }
      tile.lods = [new THREE.Uint16BufferAttribute(kept, 1), tileLods[1], tileLods[2]];
      tile.mesh.geometry.setIndex(tile.lods[0]);
    }

    // ── skraj doliny: pas zszywający jej siatkę z rzadszą siatką krain dookoła ──
    // Leży na trójkątach sąsiedniej siatki (węzły co 5 m trafiają w jej oczko 20 m) i na zewnątrz
    // rozpływa się w jej kolorze, zamiast kończyć się ostrą krawędzią na linii 1400 m.
    const rings = [-0.4, 0, 5, 10, 15, 20, 25, 30, 35, 40, 45];
    const H = WORLD_HALF_SIZE;
    const N = (2 * H) / 5;
    const EXTRA = 9; // rogi: pas sąsiedniego boku zachodzi za narożnik
    const rimMat = applyAtmosphere(
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
      { ground: tex.ground },
    );
    for (let sideId = 0; sideId < 4; sideId++) {
      const pos: number[] = [];
      const nor: number[] = [];
      const col: number[] = [];
      const spl: number[] = [];
      const idx: number[] = [];
      // boki północny i południowy biorą też narożniki, wschodni i zachodni tylko swoją krawędź
      const from = sideId % 2 ? 0 : -EXTRA, to = sideId % 2 ? N : N + EXTRA, row = to - from + 1;
      const sign = sideId === 0 || sideId === 3 ? -1 : 1;
      rings.forEach((ring, r) => {
        for (let i = from; i <= to; i++) {
          const along = -H + i * 5;
          const px = sideId % 2 ? sign * (H + ring) : along;
          const pz = sideId % 2 ? along : sign * (H + ring);
          const s = sampleTerrain(px, pz);
          const e = 6;
          const gx = (getTerrainHeight(px + e, pz) - getTerrainHeight(px - e, pz)) / (2 * e);
          const gz = (getTerrainHeight(px, pz + e) - getTerrainHeight(px, pz - e)) / (2 * e);
          const slope = Math.hypot(gx, gz);
          s.height = getTerrainHeight(px, pz);
          terrainVertexColor(s, px, pz, slope, tmp);
          terrainSplat(s, px, pz, slope, sp);
          // pierwszy rząd pod kaflem doliny
          pos.push(px, s.height + (r === 0 ? -0.9 : 0.05), pz);
          const inv = 1 / Math.hypot(slope, 1);
          nor.push(-gx * inv, inv, -gz * inv);
          // zanik liczony od krawędzi doliny (narożnik ma dwie), poszarpany szumem
          const out = Math.max(Math.abs(px), Math.abs(pz)) - H;
          const start = 4 + noise2(px / 17, pz / 17, 77) * 13 + noise2(px / 6, pz / 6, 78) * 5;
          col.push(tmp.r, tmp.g, tmp.b, 1 - smoothstep(start, 45, out));
          spl.push(sp.x, sp.y, sp.z, sp.w);
        }
      });
      for (let r = 0; r < rings.length - 1; r++) {
        for (let k = 0; k < row - 1; k++) {
          const along = -H + (k + from + 0.5) * 5;
          // na autostradzie grunt układa jej własna siatka
          if (sideId === 0 && Math.abs(along - 10) < 240) continue;
          if (r === 0 && Math.abs(along) > H) continue;
          const p0 = r * row + k, p1 = p0 + 1, q0 = p0 + row, q1 = q0 + 1;
          // a: mniejsze x i z; przekątna b–d jak w siatce krain
          const [a, b, d, f] = sideId === 0 ? [q0, q1, p0, p1] : sideId === 1 ? [p0, q0, p1, q1] : sideId === 2 ? [p0, p1, q0, q1] : [q0, p0, q1, p1];
          idx.push(a, d, b, d, f, b);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
      geo.setAttribute('aSplat', new THREE.Float32BufferAttribute(spl, 4));
      geo.setIndex(idx);
      geo.computeBoundingSphere();
      const m = new THREE.Mesh(geo, rimMat);
      m.receiveShadow = true;
      m.name = 'TerrainRim';
      m.renderOrder = TERRAIN_ORDER;
      m.matrixAutoUpdate = false;
      root.add(m);
      // pas o długości 2,8 km: liczy się odległość od linii, nie od środka
      terrainTiles.push({
        mesh: m, high: true, lod: -1,
        minX: sideId === 1 ? H : sideId === 3 ? -H - TILE_SIZE : NaN,
        minZ: sideId === 0 ? -H - TILE_SIZE : sideId === 2 ? H : NaN,
      });
    }
  }

  // Daleki plan doliny: te same wierzchołki co kafle najdalszego poziomu, złożone po 4 × 4 w jedną bryłę.
  // Stoki rysują się z każdej odległości; bez tego las na nich, widoczny z całego województwa, wisiałby nad mgłą.
  const terrainFar = ((): Array<{ mesh: THREE.Mesh; tiles: TerrainTile[]; high: boolean }> => {
    const SPAN = 4;
    const src = tileLods[2];
    const used = [...new Set(Array.from(src.array))].sort((x, y) => x - y);
    const slot = new Map(used.map((v, i) => [v, i]));
    const n = used.length;
    const groups = new Map<number, TerrainTile[]>();
    terrainTiles.forEach((q, id) => {
      if (q.lod < 0) return;
      const key = Math.floor(Math.floor(id / TERRAIN_TILES) / SPAN) * 100 + Math.floor((id % TERRAIN_TILES) / SPAN);
      groups.set(key, [...(groups.get(key) ?? []), q]);
    });
    return [...groups.values()].map((tiles) => {
      const total = tiles.length * n;
      const parts = [
        { name: 'position', out: new Float32Array(total * 3), size: 3, norm: false },
        { name: 'normal', out: new Int8Array(total * 4), size: 4, norm: true },
        { name: 'color', out: new Uint16Array(total * 4), size: 4, norm: true },
        { name: 'aSplat', out: new Uint8Array(total * 4), size: 4, norm: true },
      ];
      const index = new Uint32Array(tiles.length * src.count);
      tiles.forEach((q, t) => {
        for (const part of parts) {
          const from = q.mesh.geometry.attributes[part.name].array;
          for (let i = 0; i < n; i++) for (let c = 0; c < part.size; c++) part.out[(t * n + i) * part.size + c] = from[used[i] * part.size + c];
        }
        for (let i = 0; i < src.count; i++) index[t * src.count + i] = t * n + slot.get(src.getX(i))!;
      });
      const geo = new THREE.BufferGeometry();
      for (const part of parts) geo.setAttribute(part.name, new THREE.BufferAttribute(part.out, part.size, part.norm));
      geo.setIndex(new THREE.BufferAttribute(index, 1));
      geo.computeBoundingSphere();
      const m = new THREE.Mesh(geo, terrainMat);
      m.name = 'TerrainFar';
      m.renderOrder = TERRAIN_ORDER;
      m.receiveShadow = true;
      m.matrixAutoUpdate = false;
      m.visible = false;
      root.add(m);
      return { mesh: m, tiles, high: tiles.some((q) => q.high) };
    });
  })();

  // Woda
  // Tafla jest większa od świata (fale liczone są z pozycji w świecie) i jedzie za graczem skokami
  // o oczko siatki, więc widać ją po horyzont także z samej krawędzi mapy.
  const WATER_STEP = 8;
  const heightTexture = createHeightTextureFromGrid(terrainHeights, TERRAIN_SIDE);
  const waterMaterial = createWaterMaterial({ heightTexture, heightHalfSize: WORLD_HALF_SIZE, heightVertices: TERRAIN_SIDE });
  {
    // szyb metra schodzi poniżej lustra wody, ale jest suchy
    const { pit } = METRO;
    const f = (v: number): string => v.toFixed(2);
    waterMaterial.fragmentShader = waterMaterial.fragmentShader.replace(
      /void main\(\)\s*\{/,
      `void main() {
  if (vWorldPos.x > ${f(pit.minX - 0.3)} && vWorldPos.x < ${f(pit.maxX + 0.3)} && vWorldPos.z > ${f(pit.minZ - 0.3)} && vWorldPos.z < ${f(pit.maxZ + 0.3)}) discard;`,
    );
  }
  const waterMesh = new THREE.Mesh(createWaterGeometry(WATER_STEP * 200, 200), waterMaterial);
  waterMesh.name = 'WaterPlane';
  waterMesh.position.y = 4.8; // start: wysoka woda; dalej aktualizuje update()
  waterMesh.frustumCulled = false;
  waterMesh.renderOrder = 0;
  root.add(waterMesh);

  // Cząsteczki
  const motesMaterial = createMotesMaterial({ volume: { x: 130, y: 30, z: 130 } });
  const motesPoints = new THREE.Points(createMotesGeometry(1700, 20261122), motesMaterial);
  motesPoints.name = 'AshMotes';
  motesPoints.frustumCulled = false;
  motesPoints.renderOrder = 4;
  root.add(motesPoints);

  // Pierścień sonaru
  const sonarRingMaterial = createSonarRingMaterial();
  const sonarRingMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), sonarRingMaterial);
  sonarRingMesh.name = 'SonarRing';
  sonarRingMesh.rotation.x = -Math.PI / 2;
  sonarRingMesh.frustumCulled = false;
  sonarRingMesh.visible = false;
  sonarRingMesh.renderOrder = 6;
  root.add(sonarRingMesh);

  // ═══════════════════════════════════════════════════════════════════════════
  //  POMOCNIKI BUDOWLANE (domy, latarnie, kapliczki, płoty, kładki, tory, słupy)
  // ═══════════════════════════════════════════════════════════════════════════

  // ── dachy ──────────────────────────────────────────────────────────────────
  interface RoofOpts {
    x?: number;
    y: number;
    z?: number;
    w: number;
    d: number;
    h: number;
    ry?: number;
    /** wysunięcie za ścianę szczytową / okap */
    side?: number;
    eave?: number;
    sag?: number;
    gable?: THREE.Material | null;
    gableTint?: THREE.Color;
    tint?: THREE.Color;
    gutter?: boolean;
    rafters?: boolean;
  }

  /**
   * Dach dwuspadowy z prawdziwą grubością: połacie z załamaniem przy okapie, lekko ugięta kalenica,
   * podbitka, krokwie, gąsior, rynny i ściany szczytowe. Kalenica biegnie wzdłuż lokalnej osi X.
   */
  function addRoof(parent: THREE.Object3D, roofMat: THREE.Material, o: RoofOpts): void {
    const g = new THREE.Group();
    g.position.set(o.x ?? 0, o.y, o.z ?? 0);
    g.rotation.y = o.ry ?? 0;
    parent.add(g);
    const side = o.side ?? 0.5;
    const eave = o.eave ?? 0.7;
    const sag = o.sag ?? Math.min(0.16, o.w * 0.011);
    const tan = o.h / (o.d / 2);
    const len = o.w + side * 2;
    const n = Math.max(4, Math.round(len / 2.2));
    const th = 0.15;
    const eaveY = -eave * tan + 0.1 + eave * 0.1; // okap lekko podgięty
    const eaveZ = o.d / 2 + eave;
    const dip = (x: number): number => sag * (1 - Math.pow((2 * x) / len, 2));
    const top: V3[][] = [];
    const under: V3[][] = [];
    for (const s of [-1, 1]) {
      for (let i = 0; i < n; i++) {
        const x0 = -len / 2 + (i / n) * len;
        const x1 = -len / 2 + ((i + 1) / n) * len;
        const prof = (x: number): V3[] => [
          [x, o.h + th - dip(x), 0],
          [x, th - dip(x) * 0.45, (s * o.d) / 2],
          [x, eaveY + th, s * eaveZ],
        ];
        const a = prof(x0);
        const b = prof(x1);
        for (let k = 0; k < 2; k++) {
          const q: V3[] = [a[k], a[k + 1], b[k + 1], b[k]];
          top.push(s > 0 ? q : [...q].reverse());
          const u = q.map(([x, y, z]): V3 => [x, y - th, z]);
          under.push(s > 0 ? [...u].reverse() : u);
        }
        const lip: V3[] = [[x0, eaveY, s * eaveZ], [x1, eaveY, s * eaveZ], [x1, eaveY + th, s * eaveZ], [x0, eaveY + th, s * eaveZ]];
        under.push(s > 0 ? lip : [...lip].reverse());
      }
      // deski wiatrowe
      for (const e of [-1, 1]) {
        const x = (e * len) / 2;
        const drop = 0.1;
        for (const [z0, y0, z1, y1] of [[0, o.h, (s * o.d) / 2, 0], [(s * o.d) / 2, 0, s * eaveZ, eaveY]] as const) {
          const q: V3[] = [[x, y0 + th, z0], [x, y0 - drop, z0], [x, y1 - drop, z1], [x, y1 + th, z1]];
          under.push(e * s > 0 ? q : [...q].reverse());
        }
      }
    }
    const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material, tint?: THREE.Color): THREE.Mesh => {
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = true;
      m.receiveShadow = true;
      if (tint) m.userData.tint = tint;
      g.add(m);
      return m;
    };
    mesh(polyGeometry(top), roofMat, o.tint);
    mesh(polyGeometry(under), mats.woodDark).castShadow = false;
    // gąsior — krótkie, lekko przesunięte odcinki
    for (let i = 0; i < n; i++) {
      const x = -len / 2 + ((i + 0.5) / n) * len;
      const m = addCyl(g, roofMat, x, o.h + th - dip(x) + 0.0, 0, 0.115, 0.115, len / n + 0.03, 8, { rz: Math.PI / 2, cast: false });
      if (o.tint) m.userData.tint = o.tint;
    }
    if (o.rafters !== false) {
      const cnt = Math.max(3, Math.round(o.w / 0.95));
      const ang = Math.atan2(-eaveY, eave);
      for (let i = 0; i <= cnt; i++) {
        const x = -o.w / 2 + (i / cnt) * o.w;
        for (const s of [-1, 1]) {
          addBox(g, mats.woodDark, x, eaveY / 2 - 0.09, s * (o.d / 2 + eave * 0.5), 0.09, 0.13, eave * 1.02, 0, { rx: s * ang, cast: false });
        }
      }
    }
    if (o.gutter !== false) {
      for (const s of [-1, 1]) {
        addCyl(g, mats.ironPale, 0, eaveY + 0.03, s * (eaveZ + 0.07), 0.075, 0.075, len, 8, { rz: Math.PI / 2, cast: false });
        const px = s * (o.w / 2 - 0.12);
        addCyl(g, mats.ironPale, px, eaveY - 0.12, s * (o.d / 2 + eave * 0.5), 0.05, 0.05, eave * 1.15, 8, { rx: Math.PI / 2 - s * 0.25, cast: false });
        addCyl(g, mats.ironPale, px, eaveY - 1.45, s * (o.d / 2 + 0.09), 0.05, 0.05, 2.5, 8, { cast: false });
      }
    }
    if (o.gable !== null) {
      for (const e of [-1, 1]) {
        const x = (e * o.w) / 2;
        const tri: V3[] = [[x, -0.02, (e * o.d) / 2], [x, -0.02, (-e * o.d) / 2], [x, o.h - 0.02, 0]];
        const geo = polyGeometry([tri]);
        geo.userData.noWall = true;
        mesh(geo, o.gable ?? mats.woodMid, o.gableTint);
      }
    }
  }

  // ── drzwi ──────────────────────────────────────────────────────────────────
  /** Drzwi z ościeżnicą, płycinami, klamką i progiem. `y0` = próg, `z` = lico ściany. */
  function addDoor(
    parent: THREE.Object3D, x: number, y0: number, z: number, w: number, h: number,
    o: { lit?: boolean; tint?: THREE.Color; steps?: number; ry?: number } = {},
  ): void {
    const g = new THREE.Group();
    g.position.set(x, y0, z);
    g.rotation.y = o.ry ?? 0;
    parent.add(g);
    for (const s of [-1, 1]) addBox(g, mats.woodDark, s * (w / 2 + 0.08), h / 2 + 0.04, 0.06, 0.17, h + 0.1, 0.24, 0, { cast: false });
    addBox(g, mats.woodDark, 0, h + 0.13, 0.08, w + 0.5, 0.18, 0.3);
    if (o.lit) {
      addBox(g, mats.litDoor, 0, h / 2, 0.05, w, h, 0.08, 0, { cast: false });
    } else {
      const slab = addBox(g, mats.painted, 0, h / 2, 0.03, w, h, 0.08, 0, { cast: false });
      slab.userData.tint = o.tint ?? new THREE.Color(0x6d5a44);
      const trimTint = (o.tint ?? new THREE.Color(0x6d5a44)).clone().multiplyScalar(0.72);
      for (const [py, ph] of [[h * 0.27, h * 0.36], [h * 0.72, h * 0.4]] as const) {
        for (const s of [-1, 1]) addBox(g, mats.painted, s * w * 0.3, py, 0.085, 0.07, ph, 0.05, 0, { cast: false }).userData.tint = trimTint;
        for (const s of [-1, 1]) addBox(g, mats.painted, 0, py + (s * ph) / 2, 0.085, w * 0.66, 0.07, 0.05, 0, { cast: false }).userData.tint = trimTint;
      }
    }
    addBox(g, mats.brass, w * 0.36, h * 0.46, 0.12, 0.045, 0.2, 0.05, 0, { cast: false });
    const steps = o.steps ?? 1;
    for (let i = 0; i < steps; i++) {
      addBox(g, mats.stone, 0, -0.07 - i * 0.18, 0.42 + i * 0.34, w + 0.6 + i * 0.3, 0.2, 0.84 + i * 0.1, 0, { cast: false });
    }
  }

  interface HouseOpts {
    x: number;
    z: number;
    w: number;
    d: number;
    h: number;
    rotY?: number;
    roofH?: number;
    roofMat?: THREE.Material;
    wallMat?: THREE.Material;
    frameMat?: THREE.Material;
    baseMat?: THREE.Material;
    floors?: number;
    litRatio?: number;
    windows?: boolean;
    porch?: boolean;
    chimney?: boolean;
    darkDoor?: boolean;
    litDoor?: boolean;
    stiltH?: number;
    collider?: boolean;
    seed?: number;
    tint?: number;
  }

  function addHouse(o: HouseOpts): THREE.Group {
    const rot = o.rotY ?? 0;
    const gy = getTerrainHeight(o.x, o.z);
    const g = new THREE.Group();
    g.position.set(o.x, gy, o.z);
    g.rotation.y = rot;
    root.add(g);
    const wallMat = o.wallMat ?? mats.plaster;
    const frameMat = o.frameMat ?? mats.woodDark;
    const roofMat = o.roofMat ?? mats.roofSlate;
    const baseMat = o.baseMat ?? mats.stone;
    const wooden = wallMat === mats.woodDark || wallMat === mats.woodMid;
    const seed = o.seed ?? 1;
    const rnd = makeRng(seed * 7919 + Math.round(o.x * 3) + Math.round(o.z * 5));
    const wallTint = new THREE.Color(o.tint ?? (wooden ? 0xffffff : HOUSE_TINTS[seed % HOUSE_TINTS.length]));
    const paint = new THREE.Color(PAINT_TINTS[(seed * 3) % PAINT_TINTS.length]);
    const stilt = o.stiltH ?? 0;
    const floorY = stilt > 0 ? stilt : 0;
    const w = o.w;
    const d = o.d;
    const h = o.h;
    const roofH = o.roofH ?? Math.min(w, d) * 0.42;
    const floors = o.floors ?? (h > 4.6 ? 2 : 1);

    if (stilt > 0) {
      addBox(g, mats.woodMid, 0, floorY - 0.12, 0, w + 1.3, 0.2, d + 1.3);
      const nx = Math.max(2, Math.round(w / 2.4));
      const nz = Math.max(2, Math.round(d / 2.4));
      for (let ix = 0; ix <= nx; ix++) {
        for (let iz = 0; iz <= nz; iz++) {
          const px = (-w / 2 + (ix / nx) * w) * 1.08;
          const pz = (-d / 2 + (iz / nz) * d) * 1.08;
          addCyl(g, mats.woodDark, px, floorY / 2 - 0.7, pz, 0.14, 0.11, floorY + 1.8, 6);
        }
      }
      for (const s of [-1, 1]) {
        addBox(g, frameMat, s * (w / 2 + 0.25), floorY * 0.5, d / 2 + 0.05, 0.1, 0.1, Math.hypot(floorY, 1.6), 0, { rx: -0.45 * s, cast: false });
        // balustrada tarasu
        addBox(g, mats.woodPale, s * (w / 2 + 0.58), floorY + 0.8, 0, 0.07, 0.07, d + 1.2, 0, { cast: false });
        for (let i = 0; i <= 3; i++) addBox(g, mats.woodPale, s * (w / 2 + 0.58), floorY + 0.4, -d / 2 - 0.5 + (i / 3) * (d + 1), 0.07, 0.84, 0.07, 0, { cast: false });
      }
    } else {
      addBox(g, baseMat, 0, -0.95, 0, w + 0.36, 2.3, d + 0.36);
    }

    const wallCenterY = floorY + h / 2;
    addBox(g, wallMat, 0, wallCenterY, 0, w, h, d).userData.tint = wallTint;
    if (wooden) {
      // zrąb: ostatki belek na narożach
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        for (let i = 0; i < Math.floor(h / 0.32); i++) {
          const along = i % 2 === 0;
          addBox(g, mats.woodMid, sx * (w / 2 + (along ? 0.1 : 0)), floorY + 0.18 + i * 0.32, sz * (d / 2 + (along ? 0 : 0.1)), along ? 0.34 : 0.2, 0.24, along ? 0.2 : 0.34, 0, { cast: false });
        }
      }
    } else {
      // bielone naroża i gzyms zamiast ciemnych belek
      const quoin = wallTint.clone().lerp(new THREE.Color(1, 1, 1), 0.55);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) addBox(g, mats.trim, sx * (w / 2 - 0.12), wallCenterY, sz * (d / 2 - 0.12), 0.36, h, 0.36, 0, { cast: false }).userData.tint = quoin;
      addBox(g, mats.trim, 0, floorY + h - 0.14, 0, w + 0.18, 0.2, d + 0.18, 0, { cast: false }).userData.tint = quoin;
      if (floors >= 2) addBox(g, mats.trim, 0, floorY + h * 0.5, 0, w + 0.12, 0.13, d + 0.12, 0, { cast: false }).userData.tint = quoin;
    }

    const plankGable = wooden || seed % 3 !== 0;
    addRoof(g, roofMat, {
      y: floorY + h, w, d, h: roofH, side: 0.55, eave: stilt > 0 ? 0.55 : 0.8,
      gable: plankGable ? mats.woodMid : wallMat, gableTint: plankGable ? undefined : wallTint, gutter: !wooden,
    });

    const cosR = Math.cos(rot);
    const sinR = Math.sin(rot);
    const toWorld = (lx: number, lz: number): [number, number] => [o.x + lx * cosR + lz * sinR, o.z - lx * sinR + lz * cosR];

    if (o.chimney !== false) {
      const cy = floorY + h + roofH * 0.72;
      addBox(g, mats.brick, w * 0.24, cy + 0.3, -d * 0.12, 0.66, 2.1, 0.66);
      addBox(g, mats.concreteDark, w * 0.24, cy + 1.4, -d * 0.12, 0.84, 0.13, 0.84, 0, { cast: false });
      addCyl(g, mats.brick, w * 0.24, cy + 1.6, -d * 0.12, 0.16, 0.13, 0.36, 8, { cast: false });
      const [sx, sz] = toWorld(w * 0.24, -d * 0.12);
      smokeSources.push({ x: sx, y: gy + cy + 1.75, z: sz, strength: 0.55 + rnd() * 0.45 });
    }
    // antena telewizyjna — 1987, każdy łapie drugi program
    if (!wooden && seed % 2 === 0) {
      const ax = -w * 0.28;
      const ay = floorY + h + roofH;
      addCyl(g, mats.ironPale, ax, ay + 0.8, 0, 0.025, 0.025, 1.9, 6, { cast: false });
      for (let i = 0; i < 5; i++) addBox(g, mats.ironPale, ax + (i - 2) * 0.16, ay + 1.62, 0, 0.02, 0.02, 0.9 - i * 0.12, 0, { cast: false });
      addBox(g, mats.ironPale, ax, ay + 1.62, 0, 0.9, 0.025, 0.025, 0, { cast: false });
    }

    const hasDoor = !!(o.darkDoor || o.litDoor);
    if (o.windows !== false) {
      const lit = o.litRatio ?? 0.42;
      const rows = floors >= 2 ? [floorY + 1.55, floorY + h * 0.5 + 1.45] : [floorY + Math.min(1.65, h * 0.55)];
      const winH = 1.28;
      const winW = 0.96;
      const style: WindowStyle = { frame: wooden ? new THREE.Color(0xd8cbb0) : FRAME_WHITE, shutter: floors === 1 && seed % 2 === 1 ? paint : undefined };
      for (const face of [1, -1]) {
        const cols = Math.max(1, Math.floor((w - 1.4) / 2.5));
        for (let r = 0; r < rows.length; r++) {
          for (let c = 0; c < cols; c++) {
            const lx = cols === 1 ? 0 : lerp(-(w - 2.2) / 2, (w - 2.2) / 2, c / (cols - 1));
            const isLit = rnd() < (face > 0 ? lit : lit * 0.7);
            if (face > 0 && r === 0 && hasDoor && Math.abs(lx) < 1.35) continue; // tu są drzwi
            const [wx, wz] = toWorld(lx, face * (d / 2 + 0.09));
            addWindowAt(wx, gy + rows[r], wz, winW, winH, rot + (face > 0 ? 0 : Math.PI), isLit, style);
          }
        }
      }
      const sideCols = Math.max(1, Math.floor((d - 1.6) / 2.8));
      for (const face of [1, -1]) {
        for (let r = 0; r < rows.length; r++) {
          for (let c = 0; c < sideCols; c++) {
            const lz = sideCols === 1 ? 0 : lerp(-(d - 2.4) / 2, (d - 2.4) / 2, c / (sideCols - 1));
            const [wx, wz] = toWorld(face * (w / 2 + 0.09), lz);
            addWindowAt(wx, gy + rows[r], wz, winW, winH, rot + (face * Math.PI) / 2, rnd() < lit * 0.8, style);
          }
        }
        // okienko na strychu
        if (roofH > 2) {
          const [wx, wz] = toWorld(face * (w / 2 + 0.09), 0);
          addWindowAt(wx, gy + floorY + h + roofH * 0.36, wz, 0.62, 0.74, rot + (face * Math.PI) / 2, rnd() < 0.3, { frame: style.frame });
        }
      }
    }

    if (hasDoor) addDoor(g, 0, floorY + 0.16, d / 2, o.litDoor ? 1.2 : 1.05, 2.15, { lit: o.litDoor, tint: paint, steps: 2 });

    if (o.porch) {
      const pz = d / 2 + 1.35;
      for (const sx of [-1, 1]) {
        addBox(g, mats.woodPale, sx * 1.45, floorY + 1.35, pz, 0.15, 2.7, 0.15);
        addBox(g, mats.woodPale, sx * 1.45, floorY + 2.45, pz - 0.32, 0.1, 0.1, 0.8, 0, { rx: 0.7, cast: false });
        addBox(g, mats.woodPale, sx * 1.45, floorY + 0.85, d / 2 + 0.7, 0.08, 0.08, 1.3, 0, { cast: false });
        for (let i = 0; i < 4; i++) addBox(g, mats.woodPale, sx * 1.45, floorY + 0.48, d / 2 + 0.22 + i * 0.32, 0.05, 0.7, 0.05, 0, { cast: false });
      }
      addBox(g, mats.woodPale, 0, floorY + 2.62, pz, 3.2, 0.14, 0.14, 0, { cast: false });
      addRoof(g, roofMat, { y: floorY + 2.7, z: d / 2 + 0.72, w: 1.5, d: 2.9, h: 0.85, ry: Math.PI / 2, side: 0.22, eave: 0.28, sag: 0, gable: mats.woodMid, gutter: false, rafters: false });
      addBox(g, mats.stone, 0, 0.02, d / 2 + 1.0, 3.2, 0.26, 2.1, 0, { cast: false });
    }

    if (o.collider !== false) {
      const hx = Math.abs((w / 2 + 0.3) * cosR) + Math.abs((d / 2 + 0.3) * sinR);
      const hz = Math.abs((w / 2 + 0.3) * sinR) + Math.abs((d / 2 + 0.3) * cosR);
      addColliderCarved(o.x - hx, o.x + hx, o.z - hz, o.z + hz);
    }
    return g;
  }

  /** Stożek światła w wilgotnym powietrzu i plama na gruncie pod lampą. */
  function addLampCone(x: number, y: number, z: number, color: THREE.ColorRepresentation, radius = 0): void {
    const height = y - getTerrainHeight(x, z);
    if (height < 1.2) return;
    const r = radius || clamp(height * 0.52, 1.1, 5);
    const c = new THREE.Color(color);
    lampCones.push({ x, y, z, height, radius: r, color: c });
    const e = 1.2;
    const sx = (getTerrainHeight(x + e, z) - getTerrainHeight(x - e, z)) / (2 * e);
    const sz = (getTerrainHeight(x, z + e) - getTerrainHeight(x, z - e)) / (2 * e);
    pushInstance(groundGlow, x, y - height + 0.1, z, r * 3.1, r * 3.1, 1, 0, -Math.PI / 2 - Math.atan(sz), Math.atan(sx), c);
  }

  function addLampPost(
    x: number,
    z: number,
    opts: { h?: number; color?: number; halo?: number; poleMat?: THREE.Material; opacity?: number; arm?: number; flicker?: boolean } = {},
  ): THREE.Group {
    const gy = getTerrainHeight(x, z);
    const h = opts.h ?? 3.6;
    const arm = opts.arm ?? 0.55;
    const g = new THREE.Group();
    g.position.set(x, gy, z);
    root.add(g);
    const poleMat = opts.poleMat ?? mats.woodDark;
    addCyl(g, mats.stone, 0, 0.06, 0, 0.2, 0.15, 0.3, 8, { cast: false });
    addCyl(g, poleMat, 0, h / 2, 0, 0.1, 0.065, h, 8);
    addBox(g, poleMat, arm * 0.5, h - 0.06, 0, arm + 0.15, 0.07, 0.07);
    addBox(g, poleMat, arm * 0.3, h - 0.3, 0, 0.05, 0.62, 0.05, 0, { rz: -0.85, cast: false });
    // klosz: daszek, szyba, dno
    addCyl(g, mats.iron, arm, h - 0.2, 0, 0.22, 0.05, 0.14, 10);
    addCyl(g, mats.glowAmber, arm, h - 0.4, 0, 0.085, 0.12, 0.26, 8, { cast: false });
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.78;
      addBox(g, mats.iron, arm + Math.sin(a) * 0.125, h - 0.4, Math.cos(a) * 0.125, 0.02, 0.3, 0.02, 0, { cast: false });
    }
    addCyl(g, mats.iron, arm, h - 0.55, 0, 0.09, 0.12, 0.05, 10, { cast: false });
    addPointLight(x + arm, gy + h - 0.7, z, opts.color ?? 0xffb56a, 17, 15);
    addLampCone(x + arm, gy + h - 0.52, z, opts.color ?? 0xffb56a);
    const halo = addHalo(g, glowTex, opts.color ?? 0xffb56a, arm, h - 0.44, 0, opts.halo ?? 2.5, opts.halo ?? 2.5, opts.opacity ?? 0.55);
    if (opts.flicker !== false) {
      flickers.push({
        mat: halo.material as THREE.SpriteMaterial,
        base: opts.opacity ?? 0.55,
        amp: 0.07,
        speed: 2.6 + (((x * 13 + z * 7) % 20) + 20) % 20 * 0.12,
        phase: x * 0.37 + z * 0.11,
      });
    }
    return g;
  }

  function addShrine(x: number, z: number, opts: { rot?: number; h?: number; wood?: boolean; tilt?: number; halo?: boolean } = {}): void {
    const gy = getTerrainHeight(x, z);
    const g = new THREE.Group();
    g.position.set(x, gy, z);
    g.rotation.y = opts.rot ?? 0;
    root.add(g);
    const h = opts.h ?? 2.1;
    const tilt = opts.tilt ?? 0.06;
    const body = new THREE.Group();
    body.rotation.z = tilt;
    body.rotation.x = tilt * 0.5;
    g.add(body);
    const post = opts.wood ? mats.woodDark : mats.plaster;
    addBox(body, mats.stone, 0, 0.12, 0, 0.74, 0.32, 0.74);
    addBox(body, post, 0, 0.28 + (h - 0.28) / 2, 0, 0.34, h - 0.28, 0.34);
    addBox(body, mats.stoneDark, 0, h - 0.42, 0.07, 0.24, 0.36, 0.2, 0, { cast: false });
    addBox(body, mats.glowWarm, 0, h - 0.58, 0.17, 0.09, 0.12, 0.05, 0, { cast: false });
    addCyl(body, mats.plaster, 0, h - 0.37, 0.17, 0.055, 0.035, 0.2, 6, { cast: false });
    addBox(body, mats.woodMid, 0, h - 0.02, 0.05, 0.62, 0.06, 0.6, 0, { cast: false });
    addRoof(body, opts.wood ? mats.roofRust : mats.roofTin, { y: h, z: 0.03, w: 0.62, d: 0.6, h: 0.34, side: 0.12, eave: 0.12, sag: 0, gutter: false, rafters: false });
    addBox(body, mats.woodDark, 0, h + 0.38, 0, 0.07, 0.36, 0.07);
    addBox(body, mats.woodDark, 0, h + 0.45, 0, 0.28, 0.07, 0.07);
    if (opts.halo !== false) {
      const halo = addHalo(g, glowTex, 0xffb56a, 0, h - 0.42, 0.34, 1.05, 1.05, 0.5);
      flickers.push({
        mat: halo.material as THREE.SpriteMaterial,
        base: 0.5,
        amp: 0.11,
        speed: 2.4 + (((x * 7 + z * 3) % 9) + 9) % 9 * 0.21,
        phase: x * 0.5 + z * 0.3,
      });
    }
  }

  function addFenceRun(
    ax: number,
    az: number,
    bx: number,
    bz: number,
    opts: { spacing?: number; postH?: number; rails?: number; skipChance?: number } = {},
  ): void {
    const spacing = opts.spacing ?? 2.4;
    const postH = opts.postH ?? 1.05;
    const rails = opts.rails ?? 2;
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 0.5) return;
    const n = Math.max(1, Math.round(len / spacing));
    const rnd = makeRng(Math.round(ax * 31 + az * 17 + bx * 7 + bz * 3));
    let prev: { x: number; z: number; top: number } | null = null;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const x = lerp(ax, bx, t);
      const z = lerp(az, bz, t);
      if (opts.skipChance && rnd() < opts.skipChance) {
        prev = null;
        continue;
      }
      const gy = getTerrainHeight(x, z);
      const h = postH * (0.9 + rnd() * 0.2);
      pushInstance(inst.fencePost, x, gy + h * 0.5 - 0.08, z, 0.13, h, 0.13, 0, (rnd() - 0.5) * 0.12, (rnd() - 0.5) * 0.12);
      if (prev) {
        const dx = x - prev.x;
        const dz = z - prev.z;
        const segLen = Math.hypot(dx, dz);
        const segAng = Math.atan2(dx, dz);
        for (let r = 0; r < rails; r++) {
          const f = rails === 1 ? 0.62 : 0.36 + (r / (rails - 1)) * 0.44;
          const y = lerp(prev.top, gy + h, f);
          pushInstance(inst.fenceRail, (x + prev.x) / 2, y, (z + prev.z) / 2, 0.07, 0.09, segLen + 0.06, segAng, 0, 0);
        }
      }
      prev = { x, z, top: gy + h };
    }
  }

  function addBridgeDeck(c: CorridorDef, opts: { width?: number; posts?: boolean; plankStep?: number } = {}): void {
    const width = opts.width ?? 2.7;
    const sampler = makeCorridorSampler(c);
    const stepPlank = opts.plankStep ?? 0.92;
    const count = Math.max(1, Math.floor(sampler.total / stepPlank));
    const colA = new THREE.Color(0x8d7c62);
    const colB = new THREE.Color(0x61523e);
    const tint = new THREE.Color();
    for (let i = 0; i < count; i++) {
      const s = ((i + 0.5) * sampler.total) / count;
      const p = sampler.at(s);
      const rnd = hashInt(i, Math.round(c.nodes[0].x), 91);
      const gy = getTerrainHeight(p.x, p.z);
      tint.copy(colA).lerp(colB, rnd);
      pushInstance(inst.bridgePlank, p.x, Math.max(gy, p.h) + 0.065, p.z, width * (0.94 + rnd * 0.1), 0.11, stepPlank * 0.9, p.angle + (rnd - 0.5) * 0.08, (rnd - 0.5) * 0.05, 0, tint);
    }
    if (opts.posts !== false) {
      const postStep = 3.4;
      const nPosts = Math.floor(sampler.total / postStep);
      for (let i = 0; i <= nPosts; i++) {
        const s = Math.min(sampler.total, i * postStep + 0.5);
        const p = sampler.at(s);
        for (const side of [-1, 1]) {
          const q = sampler.offsetAt(s, side * (width / 2 + 0.05));
          const gy = getTerrainHeight(q.x, q.z);
          pushInstance(inst.bridgePost, q.x, Math.max(gy, p.h) + 0.58, q.z, 0.12, 1.3, 0.12, p.angle);
        }
      }
    }
  }

  function addTelegraphAlong(c: CorridorDef, opts: { offset: number; spacing?: number; poleH?: number; start?: number; end?: number }): void {
    const sampler = makeCorridorSampler(c);
    const spacing = opts.spacing ?? 24;
    const poleH = opts.poleH ?? 7.2;
    const start = opts.start ?? spacing * 0.5;
    const end = Math.min(opts.end ?? sampler.total - 4, sampler.total - 2);
    let prev: { x: number; y: number; z: number; rx: number; rz: number } | null = null;
    for (let s = start; s <= end; s += spacing) {
      const q = sampler.offsetAt(s, opts.offset);
      if (!isClearArea(q.x, q.z, 2.4)) {
        prev = null;
        continue;
      }
      const gy = getTerrainHeight(q.x, q.z);
      const lean = (hashInt(Math.round(q.x), Math.round(q.z), 5) - 0.5) * 0.09;
      pushInstance(inst.pole, q.x, gy + poleH / 2 - 0.25, q.z, 0.12, poleH, 0.12, 0, lean, lean * 0.6);
      const rx = Math.cos(q.angle);
      const rz = -Math.sin(q.angle);
      pushInstance(inst.crossarm, q.x, gy + poleH - 0.8, q.z, 1.55, 0.1, 0.1, q.angle);
      pushInstance(inst.crossarm, q.x, gy + poleH - 1.35, q.z, 1.1, 0.09, 0.09, q.angle);
      const top = { x: q.x, y: gy + poleH - 0.66, z: q.z, rx, rz };
      if (prev) {
        for (const off of [-0.62, 0.62]) {
          const ax = prev.x + prev.rx * off;
          const ay = prev.y;
          const az = prev.z + prev.rz * off;
          const bx = top.x + top.rx * off;
          const by = top.y;
          const bz = top.z + top.rz * off;
          const segs = 6;
          const span = Math.hypot(bx - ax, bz - az);
          const sag = Math.min(1.5, 0.35 + span * 0.014);
          let lx = ax;
          let ly = ay;
          let lz = az;
          for (let k = 1; k <= segs; k++) {
            const t = k / segs;
            const x = lerp(ax, bx, t);
            const z = lerp(az, bz, t);
            const y = lerp(ay, by, t) - Math.sin(t * Math.PI) * sag;
            wirePts.push(lx, ly, lz, x, y, z);
            lx = x;
            ly = y;
            lz = z;
          }
        }
      }
      prev = top;
    }
  }

  function addRailsAlong(c: CorridorDef, opts: { start?: number; end?: number; sleepers?: boolean; gauge?: number } = {}): void {
    const sampler = makeCorridorSampler(c);
    const start = opts.start ?? 0;
    const end = opts.end ?? sampler.total;
    const gauge = opts.gauge ?? 1.52;
    const segLen = 2.4;
    const nSeg = Math.max(1, Math.round((end - start) / segLen));
    for (let i = 0; i < nSeg; i++) {
      const s0 = start + ((end - start) * i) / nSeg;
      const s1 = start + ((end - start) * (i + 1)) / nSeg;
      for (const side of [-1, 1]) {
        const a = sampler.offsetAt(s0, side * gauge * 0.5);
        const b = sampler.offsetAt(s1, side * gauge * 0.5);
        const ay = getTerrainHeight(a.x, a.z) + 0.21;
        const by = getTerrainHeight(b.x, b.z) + 0.21;
        const mx = (a.x + b.x) / 2;
        const mz = (a.z + b.z) / 2;
        const my = (ay + by) / 2;
        const horiz = Math.hypot(b.x - a.x, b.z - a.z);
        const len = Math.hypot(horiz, by - ay);
        const ry = Math.atan2(b.x - a.x, b.z - a.z);
        const rx = -Math.atan2(by - ay, Math.max(horiz, 0.001));
        pushInstance(inst.railSteel, mx, my, mz, 0.13, 0.16, len + 0.06, ry, rx, 0);
      }
    }
    if (opts.sleepers !== false) {
      const spacing = 1.2;
      const n = Math.floor((end - start) / spacing);
      for (let i = 0; i <= n; i++) {
        const s = start + i * spacing;
        const p = sampler.at(s);
        const gy = getTerrainHeight(p.x, p.z);
        pushInstance(inst.sleeper, p.x, gy + 0.075, p.z, 2.72, 0.14, 0.26, p.angle + (hashInt(i, 3, 11) - 0.5) * 0.07);
      }
    }
  }

  const ROWBOAT = makeHull({ len: 3.7, wid: 1.4, depth: 0.52, bow: 0.05, stern: 0.68, sheer: 0.2, rise: 0.2, wall: 0.06 });

  /** Mała łódź (pusta, stylizowana) — domyślnie pływa z wodą. */
  function addRowboat(x: number, z: number, o: { ry?: number; scale?: number; hullMat?: THREE.Material; float?: boolean; noFloat?: boolean } = {}): THREE.Group {
    const gy = getTerrainHeight(x, z);
    const g = new THREE.Group();
    g.position.set(x, gy + 0.1, z);
    g.rotation.y = o.ry ?? 0;
    const sc = o.scale ?? 1;
    g.scale.setScalar(sc);
    const hullMat = o.hullMat ?? mats.hull;
    const shell = new THREE.Mesh(ROWBOAT.shell, hullMat);
    shell.castShadow = true;
    shell.receiveShadow = true;
    g.add(shell);
    // ławki, denko, wiosła, polery
    addBox(g, mats.woodPale, 0, 0.4, 0.35, 1.16, 0.05, 0.3, 0, { cast: false });
    addBox(g, mats.woodPale, 0, 0.4, -0.7, 1.02, 0.05, 0.28, 0, { cast: false });
    addBox(g, mats.woodPale, 0, 0.42, 1.45, 0.86, 0.05, 0.34, 0, { cast: false });
    for (const sx of [-0.24, 0, 0.24]) addBox(g, mats.woodMid, sx, 0.13, 0.1, 0.2, 0.03, 2.5, 0, { cast: false });
    for (const s of [-1, 1]) {
      addCyl(g, mats.woodPale, s * 0.34, 0.5, 0.1, 0.028, 0.028, 2.3, 8, { rx: Math.PI / 2 + 0.05, ry: s * 0.09, cast: false });
      addBox(g, mats.woodPale, s * 0.24, 0.55, -1.15, 0.13, 0.025, 0.46, s * 0.09, { cast: false });
      addCyl(g, mats.iron, s * 0.62, 0.62, 0.05, 0.02, 0.02, 0.14, 6, { cast: false });
    }
    addTorus(g, mats.rope, 0, 0.18, -1.15, 0.17, 0.035, { rx: Math.PI / 2, cast: false });
    root.add(g);
    if (o.float !== false && !o.noFloat) {
      // łódka pływa razem z wodą: zajmuje grunt i każde pasmo, w którym tu jest toń
      let mask = GROUND;
      for (const b of waterBands) if (b.floor(x, z) !== null) mask |= b.mask;
      collision.addBox(x, z, Math.cos(o.ry ?? 0), -Math.sin(o.ry ?? 0), 0.68 * sc, 1.75 * sc, mask);
      g.userData.dynamic = true;
      floats.push({ obj: g, x, z, phase: x * 0.31 + z * 0.17, rock: 0.04 });
    }
    return g;
  }

  /** Wrak barki (półzatopiony kadłub). */
  function addBargeHull(
    x: number,
    z: number,
    o: { ry?: number; len?: number; wid?: number; roll?: number; sink?: number; mat?: THREE.Material; cabin?: boolean; collider?: boolean } = {},
  ): THREE.Group {
    const gy = getTerrainHeight(x, z);
    const ry = o.ry ?? 0;
    const len = o.len ?? 12.5;
    const wid = o.wid ?? 4.1;
    const hullMat = o.mat ?? mats.hullRust;
    const g = new THREE.Group();
    g.position.set(x, gy - (o.sink ?? 0.45), z);
    g.rotation.set(0, ry, o.roll ?? 0.12, 'YXZ');
    root.add(g);
    const hull = makeHull({ len: len + 3.4, wid, depth: 2.0, bow: 0.22, stern: 0.72, sheer: 0.45, rise: 0.75, wall: 0 });
    for (const [geo, mat] of [[hull.shell, hullMat], [hull.deck, mats.woodMid]] as const) {
      const part = new THREE.Mesh(geo, mat);
      part.castShadow = true;
      part.receiveShadow = true;
      g.add(part);
    }
    // odbojnica i luk ładowni
    for (const s of [-1, 1]) addBox(g, mats.woodDark, s * wid * 0.5, 1.62, 0.4, 0.14, 0.2, len * 0.5, 0, { cast: false });
    addBox(g, mats.rustDark, 0, 2.05, -len * 0.12, wid * 0.62, 0.34, len * 0.36);
    addBox(g, mats.woodDark, 0, 2.23, -len * 0.12, wid * 0.52, 0.06, len * 0.32, 0, { cast: false });
    // wręgi / ławy
    for (let i = -2; i <= 2; i++) {
      addBox(g, mats.woodDark, 0, 1.96, i * len * 0.16, wid * 0.86, 0.14, 0.24, 0, { cast: false });
    }
    // rdzawe łaty na burcie
    for (let i = 0; i < 4; i++) {
      addBox(g, i % 2 ? mats.rustDark : mats.rust, wid * 0.462, 0.95 + (i % 2) * 0.25, -len * 0.1 + i * len * 0.1, 0.12, 0.4 + (i % 3) * 0.1, 0.9 + (i % 2) * 0.4, 0, { rz: -0.1, cast: false });
    }
    if (o.cabin) {
      addBox(g, mats.woodPale, 0, 3.05, len * 0.26, wid * 0.5, 2.0, 2.6);
      addBox(g, mats.rustDark, 0, 4.12, len * 0.26, wid * 0.56, 0.16, 2.9, 0, { cast: false });
      addBox(g, mats.glassDark, 0, 3.4, len * 0.26 - 1.33, 1.2, 0.55, 0.08, 0, { cast: false });
    }
    // reling – słupki
    for (const sx of [-1, 1]) {
      for (let i = 0; i < 5; i++) {
        addCyl(g, mats.iron, sx * wid * 0.44, 2.35, -len * 0.4 + i * len * 0.2, 0.055, 0.055, 0.8, 5, { cast: false });
      }
    }
    if (o.collider) {
      const hx = Math.abs((wid / 2 + 0.4) * Math.cos(ry)) + Math.abs((len / 2 + 0.6) * Math.sin(ry));
      const hz = Math.abs((wid / 2 + 0.4) * Math.sin(ry)) + Math.abs((len / 2 + 0.6) * Math.cos(ry));
      addColliderCarved(x - hx, x + hx, z - hz, z + hz);
    }
    return g;
  }

  const beaconSpots: Array<[number, number]> = [];

  /** Świecący słupek światła przy punkcie interakcji (drzwi wnętrz, przystanki). */
  function addBeacon(x: number, z: number, color: number, sx: number, sy: number, opacity: number, yLift = 2.2, pulseAmp = 0.06): THREE.Sprite {
    const gy = getTerrainHeight(x, z);
    beaconSpots.push([x, z]);
    const s = addHalo(root, glowTex, color, x, gy + yLift, z, sx, sy, opacity);
    flickers.push({ mat: s.material as THREE.SpriteMaterial, base: opacity, amp: pulseAmp, speed: 1.7 + ((x * 3 + z * 5) % 7 + 7) % 7 * 0.13, phase: x * 0.21 + z * 0.13 });
    return s;
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  1. STARY PRZYPŁAW
  // ═══════════════════════════════════════════════════════════════════════════
  function buildStary(): void {
    // ── Dom Rodzinny Matki (wejście do wnętrza: exterior (-32,-310), powrót (-32,-301)) ──
    {
      const ex = -32;
      const ez = -310;
      const gap = 5.1;
      const w = 12.2;
      const d = 11.6;
      const cz = ez - gap - d / 2;
      const baseY = getTerrainHeight(ex, cz);
      const g = addHouse({
        x: ex, z: cz, w, d, h: 5.9, rotY: 0, roofH: 3.3, wallMat: mats.plaster, frameMat: mats.woodDark,
        roofMat: mats.roofRust, floors: 2, litRatio: 0.62, porch: true, chimney: true, litDoor: true, seed: 3, tint: 0xf1ddb0,
      });
      addHalo(g, glowTex, 0xffbe76, 0, 2.0, d / 2 + 0.9, 2.9, 2.9, 0.42);
      addPointLight(ex, baseY + 2.7, ez - gap + 1.1, 0xffb066, 28, 19);
      addBeacon(ex, ez, 0xffc27a, 2.1, 5.4, 0.38, 2.6);
      // tabliczka z numerem i skrzynka na listy
      addBox(g, mats.woodDark, 2.05, 1.75, d / 2 + 0.12, 0.45, 0.5, 0.1, 0, { cast: false });
      addBox(g, mats.brassDim, 2.05, 1.82, d / 2 + 0.19, 0.12, 0.2, 0.05, 0, { cast: false });
      // ogrodzenie obejścia (bez kolizji)
      addFenceRun(-40.5, -313.2, -40.5, -303.5, { postH: 0.95, skipChance: 0.1 });
      addFenceRun(-23.5, -313.2, -23.5, -303.5, { postH: 0.95, skipChance: 0.1 });
      addFenceRun(-40.5, -303.5, -36.4, -303.1, { postH: 0.95 });
      addFenceRun(-27.6, -303.1, -23.5, -303.5, { postH: 0.95 });
      // sterta drewna, beczka, wózek
      const wy = baseY;
      for (let i = 0; i < 4; i++) for (let j = 0; j < 3 - Math.floor(i / 2); j++) {
        addCyl(g, mats.woodPale, 7.15, 0.22 + j * 0.36, -2.6 + (i - 1.5) * 0.36 + (j % 2) * 0.1, 0.17, 0.17, 1.9, 6, { rx: Math.PI / 2, cast: false });
      }
      addCyl(g, mats.woodMid, -7.6, 0.55, 1.3, 0.48, 0.48, 1.0, 8);
      addCyl(g, mats.iron, -7.6, 0.55, 1.3, 0.5, 0.5, 0.08, 8, { cast: false });
      // wózek dwukołowy przy płocie
      addBox(g, mats.woodMid, -9.4, 0.95, 2.6, 1.5, 0.14, 2.6, 0.35);
      addTorus(g, mats.woodDark, -10.2, 0.62, 3.4, 0.55, 0.09, { ry: 0.35 + Math.PI / 2, cast: false });
      addTorus(g, mats.woodDark, -8.9, 0.62, 2.0, 0.55, 0.09, { ry: 0.35 + Math.PI / 2, cast: false });
      void wy;
    }

    // ── chaty wioski (na wyżynie) ──
    const staryHouses: Array<[number, number, number, number, number, number, THREE.Material, THREE.Material, number]> = [
      [-15, -341, 0.14, 8.2, 7.0, 3.6, mats.plaster, mats.roofRust, 21],
      [5, -342, -0.1, 9.0, 7.4, 3.8, mats.plasterDim, mats.roofSlate, 22],
      [14, -322, -0.38, 8.0, 6.8, 3.5, mats.plaster, mats.roofSlate, 23],
      [-2, -304.5, 0.3, 8.6, 7.0, 3.9, mats.plasterDim, mats.roofRust, 24],
      [-47, -331, 0.5, 7.6, 6.4, 3.4, mats.plaster, mats.roofSlate, 25],
      [-26, -346, -0.2, 7.8, 6.4, 3.5, mats.plasterDim, mats.roofSlate, 26],
    ];
    for (const [x, z, rot, w, d, h, wall, roof, seed] of staryHouses) {
      if (!isClearArea(x, z, 6.2)) continue;
      addHouse({ x, z, w, d, h, rotY: rot, roofH: 2.6, wallMat: wall, roofMat: roof, frameMat: mats.woodDark, litRatio: 0.46, darkDoor: true, seed });
    }

    // ── sezonowa przystań rybacka na palach przy grobli (S1) ──
    addHouse({ x: -95, z: -219, w: 4.6, d: 3.8, h: 2.5, rotY: 0.45, stiltH: 2.5, wallMat: mats.woodDark, frameMat: mats.timber, roofMat: mats.roofRust, floors: 1, litRatio: 0.95, chimney: false, collider: false, seed: 11 });
    addHouse({ x: -110, z: -237, w: 4.2, d: 3.6, h: 2.4, rotY: -0.35, stiltH: 2.7, wallMat: mats.woodDark, frameMat: mats.timber, roofMat: mats.roofSlate, floors: 1, litRatio: 0.85, chimney: false, collider: false, seed: 12 });
    {
      // pomost z desek przy pierwszej chacie
      const pierY = getTerrainHeight(-95, -219) + 2.42;
      for (let i = 0; i < 6; i++) {
        const pz = -214.6 + i * 0.95;
        addBox(root, i % 2 ? mats.woodPale : mats.woodMid, -98.6 + i * 0.12, pierY + Math.sin(i * 0.8) * 0.02, pz, 2.2, 0.13, 0.86, 0.2 + (i % 3 - 1) * 0.04, { cast: false });
      }
      for (const [px, pz] of [[-99.6, -214.2], [-98.4, -218.6], [-97.2, -214.2], [-96.0, -216.4]] as const) {
        addCyl(root, mats.woodDark, px, pierY - 1.5, pz, 0.13, 0.11, 3.6, 6);
      }
      addHalo(root, glowTex, 0xffb56a, -96.8, pierY + 1.2, -215.4, 1.8, 1.8, 0.5);
      addBox(root, mats.woodDark, -96.6, pierY + 0.9, -215.2, 0.1, 1.7, 0.1);
      addBox(root, mats.glowWarm, -96.6, pierY + 1.62, -215.2, 0.2, 0.26, 0.2, 0, { cast: false });
      addRowboat(-102.2, -211.5, { ry: 0.9, hullMat: mats.hullRust });
      addRowboat(-113.6, -242.5, { ry: -1.15, hullMat: mats.hull });
      addRowboat(-92.2, -213.0, { ry: 2.3, scale: 0.9, hullMat: mats.hull });
    }

    // ── przystanek PKS ──
    {
      // na poboczu, przodem do drogi do Sanatorium
      const sx = -27;
      const sz = -289;
      const gy = getTerrainHeight(sx, sz);
      const g = new THREE.Group();
      g.position.set(sx, gy, sz);
      g.rotation.y = Math.PI + 0.1;
      root.add(g);
      addBox(g, mats.concrete, 0, 0.09, 0, 3.6, 0.18, 2.0, 0, { cast: false });
      for (const px of [-1.55, 1.55]) addBox(g, mats.woodDark, px, 1.25, -0.72, 0.15, 2.5, 0.15);
      addBox(g, mats.woodMid, 0, 1.28, -0.86, 3.5, 2.4, 0.12);
      addBox(g, mats.roofRust, 0, 2.58, -0.05, 3.9, 0.16, 2.3, 0, { rz: 0.07 });
      addBox(g, mats.woodMid, 0, 0.56, -0.42, 2.6, 0.1, 0.42);
      addBox(g, mats.woodDark, -1.2, 0.28, -0.42, 0.12, 0.5, 0.42, 0, { cast: false });
      addBox(g, mats.woodDark, 1.2, 0.28, -0.42, 0.12, 0.5, 0.42, 0, { cast: false });
      addCyl(g, mats.iron, 2.05, 1.32, 0.35, 0.05, 0.05, 2.65, 6);
      const pksTex = makeSignTexture(['PKS', 'PRZYSTANEK'], { w: 256, h: 170, bg: '#c8bfa6', fg: '#3a2d22', border: '#7a4a31' });
      addSignBoard(g, pksTex, 2.05, 2.38, 0.43, 0.72, 0.5, 0, { emissiveBoost: true });
    }

    // ── studnia z żurawiem ──
    {
      // obok jezdni, żeby nie stała na linii pasa
      const wx = -3.8;
      const wz = -312.2;
      const wy = getTerrainHeight(wx, wz);
      addCyl(root, mats.stone, wx, wy + 0.42, wz, 1.05, 1.12, 0.95, 8);
      addCyl(root, mats.stoneDark, wx, wy + 0.86, wz, 0.86, 0.86, 0.1, 8, { cast: false });
      for (const s of [-1, 1]) addBox(root, mats.woodDark, wx + s * 1.15, wy + 1.75, wz, 0.16, 2.7, 0.16);
      addRoof(root, mats.roofRust, { x: wx, y: wy + 3.02, z: wz, w: 2.6, d: 1.3, h: 0.62, side: 0.25, eave: 0.25, sag: 0.04, gutter: false, rafters: false });
      addCyl(root, mats.woodMid, wx, wy + 2.55, wz, 0.11, 0.11, 2.3, 6, { rx: 0, ry: 0, rz: Math.PI / 2 });
      addCyl(root, mats.woodDark, wx + 0.5, wy + 1.9, wz, 0.03, 0.03, 1.3, 5, { cast: false });
      addCyl(root, mats.woodMid, wx + 0.5, wy + 1.12, wz, 0.17, 0.2, 0.32, 7);
    }

    // ── krzyż przydrożny ──
    {
      const kx = -21.5;
      const kz = -291.5;
      const ky = getTerrainHeight(kx, kz);
      addBox(root, mats.stone, kx, ky + 0.22, kz, 0.8, 0.5, 0.8);
      addBox(root, mats.woodDark, kx, ky + 1.75, kz, 0.16, 2.9, 0.16, 0, { rz: 0.05 });
      addBox(root, mats.woodDark, kx, ky + 2.35, kz, 1.15, 0.15, 0.14, 0, { rz: 0.05 });
      addCyl(root, mats.roofTin, kx, ky + 3.22, kz, 0.05, 0.02, 0.55, 5, { rz: 0.05 });
    }

    // ── latarnie ──
    for (const [lx, lz] of [[-17, -322], [-22, -313], [-8.6, -305], [6, -310], [-36, -304.2], [-10, -334.5]] as const) {
      addLampPost(lx, lz, { h: 3.5 + ((lx * 7 + lz * 3) % 3) * 0.2 });
    }

    // ── płoty, sąsiedzkie obejścia ──
    addFenceRun(-18, -334, -8, -337, { postH: 0.95, skipChance: 0.25 });
    addFenceRun(9, -333, 19, -327, { postH: 0.95, skipChance: 0.2 });
    addFenceRun(-52, -322, -52, -311, { postH: 0.9 });
    addFenceRun(-44, -338, -34, -340, { postH: 0.9, skipChance: 0.15 });
    addShrine(-28, -292.5, { wood: true, h: 1.9, rot: 0.5, tilt: 0.05 });
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  2. NOWY BRZEG — miasto PRL
  // ═══════════════════════════════════════════════════════════════════════════
  function buildTown(): void {
    // ── KINO „BAŁTYK” (hero, exterior (268,-242)) ──
    {
      const ex = 268;
      const ez = -242;
      const gap = 5.1;
      const w = 16;
      const d = 14.2;
      const cz = ez - gap - d / 2;
      const wallZ = ez - gap;
      const baseY = getTerrainHeight(ex, cz);
      const g = new THREE.Group();
      g.position.set(ex, baseY, cz);
      root.add(g);
      addBox(g, mats.plaster, 0, 4.1, 0, w, 8.2, d);
      addBox(g, mats.plasterDim, 0, 0.1, 0, w + 0.5, 2.2, d + 0.5);
      addBox(g, mats.concreteDark, 0, 8.35, 0, w + 0.7, 0.5, d + 0.7);
      for (const px of [-7.6, -4.35, 4.35, 7.6]) addBox(g, mats.plasterDim, px, 4.6, d / 2 + 0.12, 0.55, 8.0, 0.36);
      addBox(g, mats.woodDark, 0, 6.65, d / 2 + 0.22, w + 0.2, 0.28, 0.46);
      // wejście — szklane drzwi w ciepłym świetle
      for (const px of [-0.62, 0.62]) addBox(g, mats.litDoor, px, 1.72, d / 2 + 0.14, 1.24, 3.05, 0.12, 0, { cast: false });
      for (const px of [-1.32, 0, 1.32]) addBox(g, mats.woodDark, px, 1.72, d / 2 + 0.22, 0.12, 3.1, 0.1, 0, { cast: false });
      addBox(g, mats.woodDark, 0, 3.3, d / 2 + 0.22, 2.9, 0.22, 0.22);
      addBox(g, mats.stone, 0, 0.14, d / 2 + 0.95, 4.4, 0.28, 1.9, 0, { cast: false });
      // daszek (marquee) z podświetleniem
      addBox(g, mats.roofSlate, 0, 4.2, d / 2 + 1.5, 8.8, 0.28, 3.3, 0, { rx: 0.05 });
      addBox(g, mats.glowWarm, 0, 4.0, d / 2 + 1.5, 7.7, 0.08, 2.7, 0, { cast: false });
      addBox(g, mats.brassDim, -4.2, 3.3, d / 2 + 1.3, 0.12, 0.12, 3.0, 0, { rx: 0.75, cast: false });
      addBox(g, mats.brassDim, 4.2, 3.3, d / 2 + 1.3, 0.12, 0.12, 3.0, 0, { rx: 0.75, cast: false });
      // szyld na fasadzie + wielki szyld dachowy
      const kinoFacade = makeSignTexture(['KINO', 'BAŁTYK'], { w: 768, h: 192, bg: '#2b2620', fg: '#ffd38c', border: '#c8a258', font: 'Georgia, "Times New Roman", serif' });
      addBox(g, mats.woodDark, 0, 5.5, d / 2 + 0.14, 6.6, 1.5, 0.16);
      addSignBoard(g, kinoFacade, 0, 5.5, d / 2 + 0.24, 6.5, 1.42, 0, { doubleSided: false, emissiveBoost: true });
      const kinoRoof = makeSignTexture(['KINO', 'BAŁTYK'], { w: 768, h: 288, bg: '#2b2620', fg: '#ffd792', border: '#c8a258', font: 'Georgia, "Times New Roman", serif' });
      for (const px of [-3.3, 0, 3.3]) addBox(g, mats.iron, px, 9.7, d / 2 - 1.15, 0.16, 2.9, 0.16);
      addBox(g, mats.woodDark, 0, 10.25, d / 2 - 1.2, 8.0, 3.1, 0.18);
      addSignBoard(g, kinoRoof, 0, 10.25, d / 2 - 1.08, 7.8, 2.95, 0, { doubleSided: false, emissiveBoost: true });
      // plakaty
      for (const px of [-2.2, 2.2]) {
        addBox(g, mats.woodDark, px, 2.35, d / 2 + 0.1, 1.35, 1.9, 0.1);
        addBox(g, px < 0 ? mats.posterA : mats.posterB, px, 2.35, d / 2 + 0.16, 1.12, 1.66, 0.05, 0, { cast: false });
      }
      // okna (boczne na parterze, górne)
      addWindowAt(ex - 6.3, baseY + 2.0, wallZ + 0.1, 1.5, 2.3, 0, true);
      addWindowAt(ex + 6.3, baseY + 2.0, wallZ + 0.1, 1.5, 2.3, 0, false);
      addWindowAt(ex - 6.3, baseY + 6.9, wallZ + 0.1, 1.15, 1.3, 0, true);
      addWindowAt(ex + 6.3, baseY + 6.9, wallZ + 0.1, 1.15, 1.3, 0, false);
      for (const sx of [-1, 1]) {
        for (const lz of [-3.2, 1.6]) addWindowAt(ex + sx * (w / 2 + 0.1), baseY + 2.1, cz + lz, 1.4, 2.0, sx * Math.PI / 2, lz > 0);
        for (const lz of [-3.2, 1.6]) addWindowAt(ex + sx * (w / 2 + 0.1), baseY + 6.7, cz + lz, 1.1, 1.2, sx * Math.PI / 2, false);
      }
      // światło i słupek
      addHalo(g, glowTex, 0xffb266, 0, 2.5, d / 2 + 1.3, 5.6, 4.6, 0.34);
      addPointLight(ex, baseY + 3.5, wallZ + 1.9, 0xffb066, 34, 25);
      addBeacon(ex, ez, 0xffc27a, 2.2, 5.6, 0.4, 2.7);
      addBox(root, mats.paving, ex, baseY + 0.08, wallZ + 1.9, w + 1.4, 0.16, 3.4, 0, { cast: false });
      addCollider(ex - 8.3, ex + 8.3, cz - 7.4, cz + 7.4);
    }

    // ── Ratusz / Urząd Miejski z zegarem ──
    {
      const cx = 250.5;
      const cz = -275.5; // cofnięty od szosy, żeby minęły się tu dwa autobusy
      const w = 23;
      const d = 13;
      const baseY = getTerrainHeight(cx, cz);
      const g = new THREE.Group();
      g.position.set(cx, baseY, cz);
      root.add(g);
      addBox(g, mats.concrete, 0, -0.3, 0, w + 0.5, 2.6, d + 0.5);
      addBox(g, mats.plasterDim, 0, 4.7, 0, w, 7.4, d);
      addBox(g, mats.plaster, 0, 1.25, 0, w + 0.14, 0.5, d + 0.14);
      addBox(g, mats.roofSlate, 0, 8.55, 0, w + 0.8, 0.36, d + 0.8);
      // wieża zegarowa
      const tz = d / 2 - 2.3;
      addBox(g, mats.plasterDim, 0, 13.1, tz, 4.8, 9.4, 4.8);
      addBox(g, mats.plaster, 0, 16.9, tz, 5.2, 0.4, 5.2);
      // tarcze zegara
      const addClock = (face: 'front' | 'back' | 'left' | 'right') => {
        if (face === 'front' || face === 'back') {
          const s = face === 'front' ? 1 : -1;
          addCyl(g, clockMat, 0, 14.7, tz + s * 2.49, 1.18, 1.18, 0.12, 18, { rx: Math.PI / 2, cast: false });
          addTorus(g, mats.brassDim, 0, 14.7, tz + s * 2.56, 1.18, 0.1, { cast: false });
          addBox(g, mats.iron, 0, 14.95, tz + s * 2.6, 0.09, 0.75, 0.04, 0, { rz: 0.4, cast: false });
          addBox(g, mats.iron, 0.24, 14.72, tz + s * 2.6, 0.62, 0.09, 0.04, 0, { rz: 0.1, cast: false });
        } else {
          const s = face === 'right' ? 1 : -1;
          addCyl(g, clockMat, s * 2.49, 14.7, tz, 1.18, 1.18, 0.12, 18, { rz: Math.PI / 2, cast: false });
          addTorus(g, mats.brassDim, s * 2.56, 14.7, tz, 1.18, 0.1, { ry: Math.PI / 2, cast: false });
        }
      };
      addClock('front');
      addClock('back');
      addClock('left');
      addClock('right');
      // hełm wieży
      addCyl(g, mats.roofCopper, 0, 19.35, tz, 3.7, 0, 3.3, 4, { ry: Math.PI / 4 });
      addCyl(g, mats.brass, 0, 21.6, tz, 0.07, 0.03, 1.6, 5);
      addSphere(g, mats.brass, 0, 22.2, tz, 0.18);
      // wejście i szyld
      addBox(g, mats.woodDark, 0, 1.85, d / 2 + 0.06, 2.5, 3.0, 0.16);
      for (const px of [-0.43, 0.43]) addBox(g, mats.litDoor, px, 1.95, d / 2 + 0.14, 0.86, 2.4, 0.08, 0, { cast: false });
      addBox(g, mats.stone, 0, 0.18, d / 2 + 1.0, 4.6, 0.26, 2.0, 0, { cast: false });
      const urzadTex = makeSignTexture(['URZĄD MIEJSKI'], { w: 1024, h: 160, bg: '#3b3128', fg: '#ecdcb8', border: '#c8a258' });
      addBox(g, mats.woodDark, 0, 5.35, d / 2 + 0.1, 6.8, 1.25, 0.16);
      addSignBoard(g, urzadTex, 0, 5.35, d / 2 + 0.19, 6.7, 1.15, 0, { doubleSided: false });
      // okna
      for (const lx of [-9.4, -6.3, 6.3, 9.4]) addWindowAt(cx + lx, baseY + 2.0, cz + d / 2 + 0.1, 1.15, 1.7, 0, true);
      for (const lx of [-9.4, -6.3, -3.3, 3.3, 6.3, 9.4]) addWindowAt(cx + lx, baseY + 6.35, cz + d / 2 + 0.1, 1.15, 1.5, 0, (Math.abs(lx) < 5));
      for (const sx of [-1, 1]) {
        for (const lz of [-3.6, 0, 3.6]) {
          addWindowAt(cx + sx * (w / 2 + 0.1), baseY + 2.0, cz + lz, 1.1, 1.6, sx * Math.PI / 2, false);
          addWindowAt(cx + sx * (w / 2 + 0.1), baseY + 6.35, cz + lz, 1.1, 1.5, sx * Math.PI / 2, lz === 0);
        }
      }
      addHalo(g, glowTex, 0xffb56a, 0, 2.3, d / 2 + 0.7, 3.2, 3.0, 0.34);
      addBox(root, mats.paving, cx, baseY + 0.08, cz + d / 2 + 1.4, w + 1.0, 0.16, 2.8, 0, { cast: false });
      addColliderCarved(cx - w / 2 - 0.3, cx + w / 2 + 0.3, cz - d / 2 - 0.3, cz + d / 2 + 0.3);
    }

    // ── Posterunek Milicji Obywatelskiej ──
    {
      const cx = 219;
      const cz = -260;
      const w = 14;
      const d = 12;
      const baseY = getTerrainHeight(cx, cz);
      const g = new THREE.Group();
      g.position.set(cx, baseY, cz);
      root.add(g);
      addBox(g, mats.brick, 0, 0.55, 0, w + 0.3, 2.3, d + 0.3);
      addBox(g, mats.plasterDim, 0, 3.65, 0, w, 5.4, d);
      addBox(g, mats.roofSlate, 0, 6.5, 0, w + 0.7, 0.34, d + 0.7);
      addDoor(g, 0, 0.55, d / 2 + 0.15, 1.3, 2.3, { lit: true, steps: 3 });
      addBox(g, mats.concrete, 0, 3.3, d / 2 + 0.7, 2.6, 0.14, 1.4);
      addBox(g, mats.glowAmber, 0, 3.17, d / 2 + 0.6, 0.5, 0.12, 0.2, 0, { cast: false });
      addPointLight(cx, baseY + 2.9, cz + d / 2 + 1.4, 0xffb870, 24, 18);
      const halo = addHalo(g, glowTex, 0xffc27a, 0, 3.0, d / 2 + 0.5, 1.7, 1.7, 0.5);
      flickers.push({ mat: halo.material as THREE.SpriteMaterial, base: 0.5, amp: 0.1, speed: 3.1, phase: 1.2 });
      const moTex = makeSignTexture(['MILICJA OBYWATELSKA'], { w: 1024, h: 144, bg: '#2f3640', fg: '#e6dcc2', border: '#c8a258' });
      addBox(g, mats.woodDark, 0, 5.05, d / 2 + 0.1, 6.6, 1.1, 0.14);
      addSignBoard(g, moTex, 0, 5.05, d / 2 + 0.19, 6.5, 1.02, 0, { doubleSided: false });
      for (const lx of [-5.2, -2.7, 2.7, 5.2]) addWindowAt(cx + lx, baseY + 1.95, cz + d / 2 + 0.1, 1.05, 1.55, 0, Math.abs(lx) < 3);
      for (const lx of [-5.2, -2.6, 0, 2.6, 5.2]) lx !== 0 && addWindowAt(cx + lx, baseY + 4.65, cz + d / 2 + 0.1, 1.05, 1.45, 0, false);
      for (const sx of [-1, 1]) for (const lz of [-3.2, 0, 3.2]) addWindowAt(cx + sx * (w / 2 + 0.1), baseY + 3.9, cz + lz, 1.0, 1.4, sx * Math.PI / 2, false);
      addColliderCarved(cx - w / 2 - 0.3, cx + w / 2 + 0.3, cz - d / 2 - 0.3, cz + d / 2 + 0.3);
      // maszt z flagą przed posterunkiem
      const fx = 211.6;
      const fz = -252.2;
      const fy = getTerrainHeight(fx, fz);
      addCyl(root, mats.ironPale, fx, fy + 4.6, fz, 0.07, 0.045, 9.4, 6);
      addBox(root, mats.paper, fx + 0.62, fy + 8.75, fz, 1.15, 0.45, 0.05, 0, { cast: false });
      addBox(root, worldMaterial(new THREE.MeshStandardMaterial({ color: 0x9c3b2e, roughness: 0.9 })), fx + 0.62, fy + 8.3, fz, 1.15, 0.45, 0.05, 0, { cast: false });
    }

    // ── Apteka ──
    {
      const cx = 318;
      const cz = -264.5;
      const w = 13;
      const d = 11;
      const baseY = getTerrainHeight(cx, cz);
      const g = new THREE.Group();
      g.position.set(cx, baseY, cz);
      root.add(g);
      addBox(g, mats.concrete, 0, -0.4, 0, w + 0.4, 2.4, d + 0.4);
      addBox(g, mats.plaster, 0, 2.7, 0, w, 5.2, d);
      addBox(g, mats.roofTin, 0, 5.42, 0, w + 0.5, 0.26, d + 0.5);
      for (const [px, pz, pw, pd] of [[0, d / 2, w + 0.5, 0.22], [0, -d / 2, w + 0.5, 0.22], [w / 2, 0, 0.22, d + 0.5], [-w / 2, 0, 0.22, d + 0.5]] as const) {
        addBox(g, mats.concrete, px, 5.74, pz, pw, 0.4, pd);
      }
      const aptTex = makeSignTexture(['APTEKA'], { w: 640, h: 160, bg: '#2f3a34', fg: '#eadfc2', border: '#c8a258', font: 'Georgia, "Times New Roman", serif' });
      addBox(g, mats.woodDark, 0, 4.45, d / 2 + 0.1, 4.8, 1.15, 0.14);
      addSignBoard(g, aptTex, 0, 4.45, d / 2 + 0.19, 4.7, 1.06, 0, { doubleSided: false, emissiveBoost: true });
      addDoor(g, 0, 0.72, d / 2, 1.4, 2.4, { lit: true, steps: 3 });
      addWindowAt(cx - 3.6, baseY + 1.95, cz + d / 2 + 0.1, 2.3, 1.9, 0, true);
      addWindowAt(cx + 3.6, baseY + 1.95, cz + d / 2 + 0.1, 2.3, 1.9, 0, true);
      addColliderCarved(cx - w / 2 - 0.3, cx + w / 2 + 0.3, cz - d / 2 - 0.3, cz + d / 2 + 0.3);
    }

    // ── Bloki z wielkiej płyty ──
    const addBlock = (
      bx0: number, bx1: number, bz0: number, bz1: number, floors: number, cols: number, seed: number, balconies: boolean,
    ) => {
      const cx = (bx0 + bx1) / 2;
      const cz = (bz0 + bz1) / 2;
      const w = bx1 - bx0;
      const d = bz1 - bz0;
      const h = floors * 2.86 + 1.1;
      const baseY = getTerrainHeight(cx, cz);
      const g = new THREE.Group();
      g.position.set(cx, baseY, cz);
      root.add(g);
      const rnd = makeRng(seed * 131);
      addBox(g, mats.concreteDark, 0, -0.6, 0, w + 0.4, 2.6, d + 0.4);
      addBox(g, mats.panel, 0, h / 2, 0, w, h, d);
      // żebra płyt
      for (let i = 0; i <= 6; i++) {
        const px = -w / 2 + 0.4 + (i / 6) * (w - 0.8);
        addBox(g, mats.concrete, px, h / 2, d / 2 + 0.05, 0.42, h, 0.14, 0, { cast: false });
        addBox(g, mats.concrete, px, h / 2, -d / 2 - 0.05, 0.42, h, 0.14, 0, { cast: false });
      }
      addBox(g, mats.concreteDark, 0, h + 0.15, 0, w + 0.5, 0.32, d + 0.5);
      // okna na obu elewacjach
      for (let f = 0; f < floors; f++) {
        const rowY = baseY + 2.0 + f * 2.86;
        for (let c = 0; c < cols; c++) {
          const lx = cols === 1 ? 0 : lerp(-(w / 2 - 1.5), w / 2 - 1.5, c / (cols - 1));
          addWindowAt(cx + lx, rowY, cz + d / 2 + 0.1, 1.22, 1.36, 0, rnd() < 0.38);
          addWindowAt(cx + lx, rowY, cz - d / 2 - 0.1, 1.22, 1.36, Math.PI, rnd() < 0.24);
        }
      }
      // balkony na froncie
      if (balconies) {
        const colsB = Math.max(2, Math.floor(cols / 3));
        for (let f = 1; f < floors; f++) {
          // współrzędne lokalne grupy (bez baseY — inaczej balkony lecą nad dach)
          const rowY = 2.0 + f * 2.86;
          for (let b = 0; b < colsB; b++) {
            const lx = lerp(-(w / 2 - 3.2), w / 2 - 3.2, colsB === 1 ? 0.5 : b / (colsB - 1)) + ((f % 2) * 0.9 - 0.45);
            addBox(g, mats.concrete, lx, rowY - 0.86, d / 2 + 0.58, 2.25, 0.13, 1.15);
            addBox(g, mats.ironPale, lx, rowY - 0.42, d / 2 + 1.12, 2.25, 0.78, 0.06, 0, { cast: false });
            addBox(g, mats.ironPale, lx - 1.1, rowY - 0.42, d / 2 + 0.58, 0.06, 0.78, 1.1, 0, { cast: false });
            addBox(g, mats.ironPale, lx + 1.1, rowY - 0.42, d / 2 + 0.58, 0.06, 0.78, 1.1, 0, { cast: false });
          }
        }
        // klatki schodowe / wejścia
        for (const lx of [-w / 4, w / 4]) {
          addDoor(g, lx, 0.1, d / 2 + 0.05, 1.3, 2.2, { lit: lx < 0, steps: 1 });
          addBox(g, mats.concrete, lx, 2.65, d / 2 + 0.5, 2.2, 0.14, 1.0, 0, { cast: false });
          const halo = addHalo(g, glowTex, 0xffb56a, lx, 2.5, d / 2 + 0.4, 1.8, 1.8, 0.42);
          flickers.push({ mat: halo.material as THREE.SpriteMaterial, base: 0.42, amp: 0.08, speed: 2.9, phase: lx });
        }
      }
      // maszynownie i anteny
      for (const lx of [-w * 0.26, w * 0.28]) {
        addBox(g, mats.concrete, lx, h + 1.2, -0.6, 4.0, 2.1, 3.4);
        addBox(g, mats.ironPale, lx + 1.1, h + 3.6, -0.6, 0.06, 2.9, 0.06, 0, { cast: false });
        addBox(g, mats.ironPale, lx + 1.1, h + 4.6, -0.6, 1.3, 0.05, 0.05, 0, { cast: false });
        addBox(g, mats.ironPale, lx + 1.1, h + 4.1, -0.6, 0.95, 0.05, 0.05, 0, { cast: false });
      }
      addColliderCarved(bx0 - 0.4, bx1 + 0.4, bz0 - 0.4, bz1 + 0.4);
    };
    addBlock(212, 246, -242, -232, 5, 10, 7, true);
    addBlock(278, 308, -304, -294, 4, 9, 9, false);

    // ── domki jednorodzinne ──
    const townHouses: Array<[number, number, number, number, number, number, THREE.Material]> = [
      [284, -226, 0.05, 9, 8, 3.9, mats.roofSlate],
      [300, -240, -0.06, 8, 7, 3.6, mats.roofRust],
      [206, -261, 0.12, 8, 7, 3.5, mats.roofSlate],
      [222, -292, -0.1, 8, 7, 3.6, mats.roofRust],
    ];
    let thSeed = 40;
    for (const [x, z, rot, w, d, h, roof] of townHouses) {
      if (!isClearArea(x, z, 6.4) || hitsCollider(x, z, 5.0)) continue;
      addHouse({ x, z, w, d, h, rotY: rot, roofH: 2.4, wallMat: mats.plaster, roofMat: roof, frameMat: mats.woodDark, litRatio: 0.5, darkDoor: true, seed: thSeed++ });
    }

    // ── rynek: studnia, stragany, ławki ──
    {
      const wx = 251;
      const wz = -258.5;
      const wy = getTerrainHeight(wx, wz);
      addCyl(root, mats.stone, wx, wy + 0.42, wz, 2.05, 2.3, 0.9, 8);
      addCyl(root, mats.stoneDark, wx, wy + 0.82, wz, 1.6, 1.6, 0.1, 8, { cast: false });
      addCyl(root, mats.stone, wx, wy + 1.5, wz, 0.34, 0.24, 2.3, 8);
      addTorus(root, mats.brassDim, wx, wy + 2.9, wz, 0.48, 0.09, { rx: Math.PI / 2 });
      addSphere(root, mats.brass, wx, wy + 3.08, wz, 0.2);
      const addStall = (sx: number, sz: number, ry: number, cloth: THREE.Material) => {
        const sy = getTerrainHeight(sx, sz);
        const g = new THREE.Group();
        g.position.set(sx, sy, sz);
        g.rotation.y = ry;
        root.add(g);
        for (const [px, pz] of [[-1.15, -0.65], [1.15, -0.65], [-1.15, 0.65], [1.15, 0.65]] as const) addBox(g, mats.woodDark, px, 1.1, pz, 0.11, 2.2, 0.11);
        addBox(g, mats.woodMid, 0, 0.82, 0.1, 2.5, 0.12, 1.15);
        addBox(g, mats.woodDark, 0, 0.4, 0.55, 2.5, 0.8, 0.1);
        addGable(g, cloth, 0, 2.15, 0, 3.1, 0.62, 1.9);
        addBox(g, mats.woodPale, -0.5, 1.0, 0.1, 0.5, 0.26, 0.4, 0.2);
        addBox(g, mats.woodPale, 0.35, 1.0, -0.05, 0.44, 0.22, 0.36, -0.2);
        addCyl(g, mats.woodPale, 0.7, 1.02, 0.2, 0.24, 0.17, 0.3, 7);
      };
      addStall(247.5, -251.5, 0.35, mats.canvasRed);
      addStall(244.6, -255.4, 1.1, mats.canvas);
      addStall(256.6, -255.2, -0.5, mats.canvasRed);
    }

    // ── latarnie uliczne ──
    const townLamps: Array<[number, number]> = [
      [241, -256.8], [255.5, -260.4], [226.8, -250], [256.8, -245.6], [278.2, -246.0], [254.8, -232.6],
      [281.2, -229.6], [262, -218.5], [251.5, -215.5], [229.5, -222.5],
    ];
    for (const [lx, lz] of townLamps) {
      if (!isClearArea(lx, lz, 2.6)) continue;
      addLampPost(lx, lz, { h: 4.1, poleMat: mats.ironPale, halo: 2.9, opacity: 0.58 });
    }

    // ── szyld miasta przy szosie ──
    {
      const sx = 214;
      const sz = -280;
      const sy = getTerrainHeight(sx, sz);
      const g = new THREE.Group();
      g.position.set(sx, sy, sz);
      g.rotation.y = 0.42;
      root.add(g);
      for (const px of [-2.2, 2.2]) addBox(g, mats.woodDark, px, 1.45, -0.12, 0.2, 3.0, 0.2);
      const townTex = makeSignTexture(['NOWY BRZEG'], { w: 1024, h: 224, bg: '#3b3128', fg: '#ecdcb8', border: '#c8a258', sub: 'miasto · osiedla · zakłady' });
      addBox(g, mats.woodDark, 0, 2.45, -0.08, 5.3, 1.45, 0.16);
      addSignBoard(g, townTex, 0, 2.45, 0.02, 5.2, 1.36, 0, { emissiveBoost: true });
    }

    // ── wrak autobusu PKS (przy POI (315,-220)) ──
    if (isClearArea(318.2, -223, 3.6)) {
      const gy = getTerrainHeight(318.2, -223);
      const g = new THREE.Group();
      g.position.set(318.2, gy + 1.35, -223);
      g.rotation.set(0.05, 0.55, 0.09);
      root.add(g);
      addBox(g, mats.hullRust, 0, 0.2, 0, 9.6, 2.55, 2.55);
      addBox(g, mats.rustDark, 0, 1.55, 0, 9.2, 0.25, 2.3, 0, { cast: false });
      addBox(g, mats.glassDark, 2.4, 0.55, 0, 2.2, 1.0, 2.6, 0, { cast: false });
      for (const pz of [-1.3, 1.3]) {
        for (const px of [-3.3, 3.2]) {
          addCyl(g, mats.iron, px, -1.0, pz, 0.62, 0.62, 0.34, 10, { rx: Math.PI / 2 });
        }
      }
      for (let i = 0; i < 5; i++) {
        addBox(g, mats.glassDark, -2.7 + i * 1.32, 0.55, 1.3, 0.95, 0.78, 0.06, 0, { cast: false });
        addBox(g, mats.glassDark, -2.7 + i * 1.32, 0.55, -1.3, 0.95, 0.78, 0.06, 0, { cast: false });
      }
      addBox(g, mats.glowDim, 4.82, -0.4, 0.7, 0.08, 0.4, 0.4, 0, { cast: false });
      addBox(g, mats.glowDim, 4.82, -0.4, -0.7, 0.08, 0.4, 0.4, 0, { cast: false });
    }

    // ── chodniki i krawężniki ──
    addBox(root, mats.paving, 262, getTerrainHeight(262, -236) + 0.07, -236, 3.0, 0.14, 20, 0, { cast: false });
    addBox(root, mats.paving, 272, getTerrainHeight(272, -236) + 0.07, -236.7, 3.0, 0.14, 18.6, 0, { cast: false });
    addBox(root, mats.paving, 230.5, getTerrainHeight(230.5, -267) + 0.07, -267.2, 24, 0.14, 2.6, 0, { cast: false });
    // ławki
    for (const [bx, bz, ry] of [[252.5, -252.8, 0.5], [247.2, -256.4, -0.2], [260.4, -240.0, 0.0], [264.2, -240.2, 0.0]] as const) {
      const gy = getTerrainHeight(bx, bz);
      addBox(root, mats.woodMid, bx, gy + 0.5, bz, 1.8, 0.1, 0.48, ry);
      // oparcie na dwóch żelaznych słupkach, odsunięte w tył także przy skręconej ławce
      const px = bx - Math.sin(ry) * 0.21, pz = bz - Math.cos(ry) * 0.21;
      addBox(root, mats.woodMid, px, gy + 0.86, pz, 1.8, 0.4, 0.08, ry);
      for (const s of [-0.7, 0.7]) addBox(root, mats.iron, px + s * Math.cos(ry) - Math.sin(ry) * 0.05, gy + 0.75, pz - s * Math.sin(ry) - Math.cos(ry) * 0.05, 0.07, 0.56, 0.04, ry, { cast: false });
      for (const s of [-0.7, 0.7]) addBox(root, mats.iron, bx + s * Math.cos(ry), gy + 0.26, bz - s * Math.sin(ry), 0.1, 0.52, 0.44, ry, { cast: false });
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  2c. NOWY BRZEG — STACJA „CPN · ETYLINA 94” I „GARAŻ NR 4 · KRYJÓWKA”
  // ═══════════════════════════════════════════════════════════════════════════
  /**
   * Punkty interakcji (wolne od kolizji):
   *   • przed dystrybutorami CPN — (224.5, -277.8), twarzą w stronę −Z,
   *   • przed bramą garażu nr 4  — (220.2, -214), twarzą w stronę −X.
   */
  function buildCpnAndGarage(): void {
    const sans = '"Arial Black", Arial, "DejaVu Sans", sans-serif';
    const ORANGE = 0xe0641c;
    const orangePaint = worldMaterial(new THREE.MeshStandardMaterial({ color: ORANGE, roughness: 0.5, metalness: 0.1 }));
    const whitePaint = worldMaterial(new THREE.MeshStandardMaterial({ color: 0xe8e2d2, roughness: 0.55, metalness: 0.05 }));
    const rubber = worldMaterial(new THREE.MeshStandardMaterial({ color: 0x1d1c1a, roughness: 0.92 }));
    const tube = (parent: THREE.Object3D, mat: THREE.Material, pts: V3[], r: number): void => {
      const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), 18, r, 7), mat);
      parent.add(m);
    };
    const canister = (parent: THREE.Object3D, x: number, y: number, z: number, ry: number, color: number): void => {
      const c = new THREE.Group();
      c.position.set(x, y, z);
      c.rotation.y = ry;
      parent.add(c);
      const paint = new THREE.Color(color);
      addBox(c, mats.painted, 0, 0.22, 0, 0.34, 0.44, 0.17).userData.tint = paint;
      for (const s of [-1, 1]) addBox(c, mats.painted, 0, 0.22, s * 0.09, 0.4, 0.05, 0.012, 0, { rz: s * 0.9, cast: false }).userData.tint = paint;
      addBox(c, mats.iron, -0.05, 0.49, 0, 0.18, 0.03, 0.05, 0, { cast: false });
      addCyl(c, mats.iron, 0.12, 0.47, 0, 0.035, 0.035, 0.07, 8, { cast: false });
    };
    const tyre = (parent: THREE.Object3D, x: number, y: number, z: number, o: MeshOpts = {}): void => {
      addTorus(parent, rubber, x, y, z, 0.25, 0.1, o);
    };

    // ── STACJA CPN: front w stronę szosy (+Z) ──
    {
      const cx = 224.5;
      const cz = -279.9;
      const baseY = getTerrainHeight(cx, cz);
      const g = new THREE.Group();
      g.position.set(cx, baseY, cz);
      root.add(g);

      // plac z płyt, zjazd od szosy i krawężnik od strony domu
      addBox(g, mats.asphalt, 0, -0.02, 0.2, 13.4, 0.24, 7.4, 0, { cast: false });
      addBox(g, mats.asphalt, 0, -0.04, 4.3, 11.0, 0.2, 1.4, 0, { cast: false, rx: 0.05 });
      for (const px of [-2.6, 2.6]) addCyl(g, mats.rustDark, px, 0.11, 2.9, 0.34, 0.34, 0.03, 14, { cast: false });

      // wysepka z biało-pomarańczowym krawężnikiem
      addBox(g, mats.concrete, 0, 0.16, 0, 8.0, 0.3, 1.2);
      for (const s of [-1, 1]) for (let i = 0; i < 8; i++) addBox(g, i % 2 ? whitePaint : orangePaint, -3.5 + i, 0.2, s * 0.605, 1.0, 0.18, 0.03, 0, { cast: false });

      // wiata wspornikowa na dwóch stalowych słupach
      const W = 10.4;
      const D = 6.0;
      const roofY = 4.5;
      for (const s of [-1, 1]) {
        addBox(g, mats.ironPale, s * 3.3, roofY / 2 + 0.2, 0, 0.26, roofY, 0.34);
        addBox(g, mats.iron, s * 3.3, 0.36, 0, 0.55, 0.12, 0.62, 0, { cast: false });
        addBox(g, orangePaint, s * 3.3, 1.0, 0, 0.29, 0.5, 0.37, 0, { cast: false });
        for (const t of [-1, 1]) addBox(g, mats.ironPale, s * 3.3, roofY - 0.42, t * 1.0, 0.14, 0.14, 2.0, 0, { rx: -t * 0.36, cast: false });
      }
      addBox(g, whitePaint, 0, roofY + 0.1, 0, W - 0.2, 0.16, D - 0.2);
      addBox(g, mats.roofTin, 0, roofY + 0.78, 0, W - 0.3, 0.1, D - 0.3);
      for (const s of [-1, 1]) {
        addBox(g, orangePaint, 0, roofY + 0.48, s * (D / 2), W, 0.9, 0.16);
        addBox(g, orangePaint, s * (W / 2 - 0.08), roofY + 0.48, 0, 0.16, 0.9, D);
        addBox(g, whitePaint, 0, roofY + 0.05, s * (D / 2 + 0.01), W + 0.06, 0.12, 0.2, 0, { cast: false });
        addBox(g, whitePaint, s * (W / 2 - 0.07), roofY + 0.05, 0, 0.2, 0.12, D + 0.06, 0, { cast: false });
      }
      // podświetlany pas z logotypem
      const logoTex = (w: number, h: number, frame: boolean): THREE.CanvasTexture => {
        const t = makeSignTexture([''], { w, h, bg: '#ea6a1c', border: frame ? '#fffaf0' : '#ea6a1c' });
        const c = (t.image as HTMLCanvasElement).getContext('2d')!;
        c.font = `900 ${Math.round(h * (frame ? 0.78 : 1.02))}px ${sans}`;
        c.textAlign = 'center';
        c.textBaseline = 'alphabetic';
        c.fillStyle = '#fffaf0';
        c.fillText('CPN', w / 2, h * (frame ? 0.78 : 0.87), w * 0.84);
        return t;
      };
      const bandTex = logoTex(1536, 118, false);
      const bandSideTex = logoTex(896, 118, false);
      const cpnTex = logoTex(384, 192, true);
      for (const s of [-1, 1]) {
        const ry = s > 0 ? 0 : Math.PI;
        addSignBoard(g, bandTex, 0, roofY + 0.52, s * (D / 2 + 0.09), W - 0.1, 0.78, ry, { doubleSided: false, emissiveBoost: true });
        addSignBoard(g, bandSideTex, s * (W / 2 + 0.01), roofY + 0.52, 0, D - 0.1, 0.78, (s * Math.PI) / 2, { doubleSided: false, emissiveBoost: true });
      }
      // wielki kaseton nad wiatą, od strony szosy
      addBox(g, mats.iron, -3.2, roofY + 1.15, D / 2 - 0.5, 0.1, 0.8, 0.1);
      addBox(g, mats.iron, -1.8, roofY + 1.15, D / 2 - 0.5, 0.1, 0.8, 0.1);
      addBox(g, whitePaint, -2.5, roofY + 1.85, D / 2 - 0.5, 2.7, 1.4, 0.2);
      for (const s of [-1, 1]) addSignBoard(g, cpnTex, -2.5, roofY + 1.85, D / 2 - 0.5 + s * 0.11, 2.56, 1.28, s > 0 ? 0 : Math.PI, { doubleSided: false, emissiveBoost: true });

      // oprawy pod wiatą i ciepłe światło na podjeździe
      for (const px of [-3.1, 0, 3.1]) {
        for (const pz of [-1.7, 1.7]) {
          addBox(g, mats.ironPale, px, roofY - 0.02, pz, 1.5, 0.08, 0.34, 0, { cast: false });
          addBox(g, mats.glowAmber, px, roofY - 0.08, pz, 1.36, 0.06, 0.22, 0, { cast: false });
        }
      }
      const canopyHalo = addHalo(g, glowTex, 0xffc27a, 0, roofY - 0.35, 1.7, 5.2, 2.6, 0.34);
      flickers.push({ mat: canopyHalo.material as THREE.SpriteMaterial, base: 0.34, amp: 0.05, speed: 3.4, phase: 0.8 });
      addPointLight(cx, baseY + roofY - 0.6, cz + 1.9, 0xffc27e, 34, 20);
      addLampCone(cx, baseY + roofY - 0.1, cz + 1.7, 0xffbe74, 3.6);

      // dystrybutory: liczniki po obu stronach, wąż na bocznym haku
      const pumps: Array<[number, number, string, string]> = [[-1.35, -1, 'ETYLINA 94', '047,3 L'], [1.35, 1, 'ON', '019,8 L']];
      for (const [px, side, fuel, litres] of pumps) {
        const p = new THREE.Group();
        p.position.set(px, 0.31, 0);
        g.add(p);
        addBox(p, mats.iron, 0, 0.05, 0, 0.94, 0.1, 0.6);
        addBox(p, orangePaint, 0, 0.55, 0, 0.88, 0.92, 0.54);
        addBox(p, whitePaint, 0, 1.36, 0, 0.88, 0.7, 0.54);
        addBox(p, mats.ironPale, 0, 1.75, 0, 0.94, 0.08, 0.6);
        addBox(p, whitePaint, 0, 1.95, 0, 0.76, 0.32, 0.2);
        const dial = makeSignTexture([litres, fuel === 'ON' ? '45 ZŁ/L' : '60 ZŁ/L'], { w: 256, h: 176, bg: '#171a17', fg: '#ffdf9a', border: '#9a9484' });
        const label = makeSignTexture([fuel], { w: 320, h: 128, bg: '#fff3dc', fg: '#c8480c', border: '#ea6a1c', font: sans });
        for (const s of [-1, 1]) {
          const ry = s > 0 ? 0 : Math.PI;
          addBox(p, mats.iron, 0, 1.38, s * 0.275, 0.72, 0.52, 0.03, 0, { cast: false });
          addSignBoard(p, dial, 0, 1.38, s * 0.297, 0.66, 0.46, ry, { doubleSided: false, emissiveBoost: true });
          addSignBoard(p, label, 0, 1.95, s * 0.106, 0.72, 0.28, ry, { doubleSided: false, emissiveBoost: true });
          addBox(p, whitePaint, 0, 0.62, s * 0.275, 0.66, 0.1, 0.02, 0, { cast: false });
        }
        // wąż: od głowicy łukiem do ziemi i z powrotem do pistoletu
        const hx = side * 0.44;
        addBox(p, mats.iron, hx + side * 0.06, 1.12, 0.1, 0.12, 0.26, 0.14, 0, { cast: false });
        tube(p, rubber, [[hx, 1.62, -0.12], [hx + side * 0.22, 1.5, -0.12], [hx + side * 0.34, 0.8, -0.06], [hx + side * 0.3, 0.2, 0.06], [hx + side * 0.2, 0.42, 0.14], [hx + side * 0.13, 1.0, 0.12]], 0.028);
        addBox(p, mats.ironPale, hx + side * 0.14, 1.14, 0.12, 0.05, 0.3, 0.07, 0, { rz: side * 0.25, cast: false });
        tube(p, mats.ironPale, [[hx + side * 0.17, 1.27, 0.12], [hx + side * 0.13, 1.36, 0.14], [hx + side * 0.04, 1.34, 0.16]], 0.018);
      }
      addBox(g, mats.rustDark, 0, 0.72, 0, 0.34, 0.8, 0.34); // kosz między dystrybutorami
      addCyl(g, worldMaterial(new THREE.MeshStandardMaterial({ color: 0xa82a1c, roughness: 0.5 })), 2.55, 0.6, 0.2, 0.09, 0.09, 0.5, 10); // gaśnica

      // pawilon obsługi: przeszklony z trzech stron, świecące wnętrze
      {
        const pw = 4.0;
        const pd = 3.2;
        const px = 3.7;
        const pz = -4.7;
        const p = new THREE.Group();
        p.position.set(px, 0.1, pz);
        g.add(p);
        const glass = worldMaterial(new THREE.MeshStandardMaterial({ color: 0xffdca8, roughness: 0.12, metalness: 0.1, transparent: true, opacity: 0.2, depthWrite: false }));
        const lining = worldMaterial(new THREE.MeshBasicMaterial({ color: 0xb98146 }));
        addBox(p, mats.concrete, 0, -0.2, 0, pw + 0.3, 0.5, pd + 0.3);
        addBox(p, mats.plaster, 0, 1.4, -pd / 2 + 0.1, pw, 2.7, 0.2);
        addBox(p, lining, 0, 1.45, -pd / 2 + 0.215, pw - 0.24, 2.5, 0.02, 0, { cast: false });
        addBox(p, whitePaint, 0, 2.86, 0, pw + 0.5, 0.22, pd + 0.5);
        addBox(p, orangePaint, 0, 3.08, 0, pw + 0.6, 0.26, pd + 0.6);
        // cokoły, słupki i szyby; drzwi z prawej strony frontu
        addBox(p, orangePaint, -0.6, 0.42, pd / 2 - 0.06, pw - 1.2, 0.74, 0.12);
        addBox(p, glass, -0.6, 1.77, pd / 2 - 0.06, pw - 1.2, 1.96, 0.03, 0, { cast: false });
        addBox(p, glass, 1.4, 1.4, pd / 2 - 0.06, 1.0, 2.6, 0.03, 0, { cast: false });
        addBox(p, mats.ironPale, 1.4, 0.2, pd / 2 - 0.05, 1.0, 0.24, 0.07, 0, { cast: false });
        addBox(p, mats.brass, 1.02, 1.2, pd / 2 + 0.02, 0.04, 0.34, 0.05, 0, { cast: false });
        for (const s of [-1, 1]) {
          addBox(p, orangePaint, s * (pw / 2 - 0.06), 0.42, 0, 0.12, 0.74, pd - 0.1);
          addBox(p, glass, s * (pw / 2 - 0.06), 1.77, 0, 0.03, 1.96, pd - 0.2, 0, { cast: false });
          addBox(p, whitePaint, s * (pw / 2 - 0.06), 1.77, 0, 0.08, 1.96, 0.07, 0, { cast: false });
        }
        for (const mx of [-1.95, -0.6, 0.84, 1.95]) addBox(p, whitePaint, mx, 1.42, pd / 2 - 0.06, 0.1, 2.7, 0.12, 0, { cast: false });
        // wnętrze: lada, kasa, regał z olejem, świetlówki
        addBox(p, mats.concreteDark, 0, 0.08, 0, pw - 0.2, 0.06, pd - 0.3, 0, { cast: false });
        addBox(p, mats.woodMid, -0.7, 0.55, 0.35, 2.0, 0.9, 0.5, 0, { cast: false });
        addBox(p, mats.woodPale, -0.7, 1.02, 0.35, 2.1, 0.06, 0.6, 0, { cast: false });
        addBox(p, mats.ironPale, -1.1, 1.18, 0.35, 0.36, 0.28, 0.34, 0, { cast: false });
        for (const [i, y] of [0.7, 1.25, 1.8].entries()) {
          addBox(p, mats.woodDark, 0, y, -pd / 2 + 0.42, pw - 0.6, 0.05, 0.36, 0, { cast: false });
          for (let k = 0; k < 9; k++) {
            if ((k * 5 + i * 3) % 7 === 0) continue;
            addCyl(p, k % 3 === 0 ? orangePaint : k % 3 === 1 ? whitePaint : mats.roofCopper, -1.5 + k * 0.375, y + 0.17, -pd / 2 + 0.42, 0.1, 0.1, 0.28, 10, { cast: false });
          }
        }
        for (const lx of [-0.9, 0.9]) addBox(p, mats.glowAmber, lx, 2.7, 0, 1.2, 0.06, 0.16, 0, { cast: false });
        const nameTex = makeSignTexture(['CPN · ETYLINA 94'], { w: 1024, h: 144, bg: '#fff3dc', fg: '#c8480c', border: '#ea6a1c', font: sans });
        addSignBoard(p, nameTex, 0, 3.08, pd / 2 + 0.315, 3.6, 0.24 * 2, 0, { doubleSided: false, emissiveBoost: true });
        addHalo(p, glowTex, 0xffb866, 0, 1.6, pd / 2 + 0.25, 5.0, 3.6, 0.24);
        addPointLight(cx + px, baseY + 2.3, cz + pz + 0.5, 0xffbd74, 16, 11);
        addColliderCarved(cx + px - pw / 2 - 0.15, cx + px + pw / 2 + 0.15, cz + pz - pd / 2 - 0.15, cz + pz + pd / 2 + 0.15);
      }

      // tablica cenowa przy wjeździe
      {
        const tx = 5.9;
        const tz = 3.1;
        const t = new THREE.Group();
        t.position.set(tx, getTerrainHeight(cx + tx, cz + tz) - baseY, tz);
        t.rotation.y = -0.3;
        g.add(t);
        addBox(t, mats.concrete, 0, 0.12, 0, 1.9, 0.3, 0.5);
        for (const s of [-1, 1]) addBox(t, mats.ironPale, s * 0.72, 1.7, 0, 0.12, 3.2, 0.12);
        addBox(t, orangePaint, 0, 3.35, 0, 1.9, 0.85, 0.22);
        addBox(t, whitePaint, 0, 2.2, 0, 1.9, 1.35, 0.2);
        const priceTex = makeSignTexture(['ETYLINA 94 · 60 ZŁ', 'ON · 45 ZŁ'], { w: 640, h: 440, bg: '#fff3dc', fg: '#23201b', border: '#ea6a1c', font: sans });
        for (const s of [-1, 1]) {
          const ry = s > 0 ? 0 : Math.PI;
          addSignBoard(t, cpnTex, 0, 3.35, s * 0.116, 1.78, 0.76, ry, { doubleSided: false, emissiveBoost: true });
          addSignBoard(t, priceTex, 0, 2.2, s * 0.106, 1.8, 1.26, ry, { doubleSided: false, emissiveBoost: true });
        }
        addHalo(t, glowTex, 0xff9a4c, 0, 2.8, 0.2, 3.4, 3.4, 0.2);
        addColliderCarved(cx + tx - 0.95, cx + tx + 0.95, cz + tz - 0.45, cz + tz + 0.45);
      }

      addColliderCarved(cx - 4.05, cx + 4.05, cz - 0.65, cz + 0.65);
      yards.push([cx, cz, 6.8], [cx + 3.7, cz - 4.7, 3.4]);
    }

    // ── GARAŻ NR 4: brama w stronę +X (lokalne +Z), wjazd od strony osiedla ──
    {
      const cx = 215;
      const cz = -214;
      const W = 6.0;
      const D = 6.0;
      const H = 3.7;
      const T = 0.3;
      const GW = 3.0;
      const GH = 2.5;
      // posadzka ponad najwyższym punktem gruntu w obrysie
      let baseY = -Infinity;
      for (const sx of [-1, 0, 1]) for (const sz of [-1, 0, 1]) baseY = Math.max(baseY, getTerrainHeight(cx + (sx * D) / 2, cz + (sz * W) / 2));
      baseY += 0.05;
      const g = new THREE.Group();
      g.position.set(cx, baseY, cz);
      g.rotation.y = Math.PI / 2; // lokalne (x, z) → świat (cx + z, cz − x)
      root.add(g);

      addBox(g, mats.concreteDark, 0, -0.5, 0, W + 0.24, 1.0, D + 0.24);
      // ściany: ceglany dół i narożniki, wyżej odparzony tynk
      const wall = (x: number, z: number, w: number, d: number): void => {
        addBox(g, mats.brick, x, 0.6, z, w + 0.06, 1.2, d + 0.06);
        addBox(g, mats.plasterDim, x, 1.2 + (H - 1.2) / 2, z, w, H - 1.2, d);
      };
      wall(0, -D / 2 + T / 2, W, T);
      for (const s of [-1, 1]) {
        wall(s * (W / 2 - T / 2), 0, T, D - T * 2);
        wall(s * (GW / 2 + (W - GW) / 4), D / 2 - T / 2, (W - GW) / 2, T);
        for (const t of [-1, 1]) addBox(g, mats.brick, s * (W / 2 - 0.16), H / 2, t * (D / 2 - 0.16), 0.46, H, 0.46);
        addBox(g, mats.brick, s * (GW / 2 + 0.13), GH / 2, D / 2 - 0.1, 0.28, GH, 0.34, 0, { cast: false });
      }
      addBox(g, mats.plasterDim, 0, (GH + H) / 2, D / 2 - T / 2, GW, H - GH, T);
      addBox(g, mats.iron, 0, GH + 0.08, D / 2 - 0.06, GW + 0.5, 0.18, 0.2, 0, { cast: false });
      // stropodach z papą, obróbka i komin wentylacyjny
      addBox(g, mats.concrete, 0, H + 0.1, 0, W + 0.5, 0.22, D + 0.6);
      addBox(g, mats.roofRust, 0, H + 0.26, 0, W + 0.4, 0.1, D + 0.5, 0, { rx: 0.012 });
      addCyl(g, mats.rustDark, -1.7, H + 0.7, -1.6, 0.11, 0.11, 0.9, 8);
      addCyl(g, mats.rust, -1.7, H + 1.2, -1.6, 0.24, 0.04, 0.16, 10);

      // wrota: lewe skrzydło zamknięte, prawe uchylone na podjazd
      const green = new THREE.Color(0x4f7350);
      const greenDark = new THREE.Color(0x3a5640);
      const leafW = GW / 2 - 0.03;
      const leaf = (hinge: number, ry: number): void => {
        const l = new THREE.Group();
        l.position.set(hinge * (GW / 2), 0.05, D / 2 + 0.02);
        l.rotation.y = ry;
        g.add(l);
        const mid = (-hinge * leafW) / 2;
        for (let i = 0; i < 5; i++) addBox(l, mats.painted, -hinge * leafW * ((i + 0.5) / 5), GH / 2, 0, leafW / 5 - 0.015, GH - 0.06, 0.06).userData.tint = i % 2 ? green : greenDark;
        for (const s of [-1, 1]) {
          addBox(l, mats.rustDark, mid, 0.16, s * 0.035, leafW, 0.3, 0.02, 0, { cast: false });
          for (const y of [0.55, GH - 0.35]) addBox(l, mats.rust, mid, y, s * 0.045, leafW, 0.11, 0.03, 0, { cast: false });
          addBox(l, mats.rust, mid, GH / 2 + 0.1, s * 0.045, Math.hypot(leafW, GH - 0.9) - 0.1, 0.09, 0.025, 0, { rz: hinge * Math.atan2(GH - 0.9, leafW), cast: false });
        }
        for (const y of [0.55, GH - 0.35]) addCyl(l, mats.iron, 0, y, 0.03, 0.05, 0.05, 0.26, 8, { cast: false });
        addBox(l, mats.brass, -hinge * (leafW - 0.14), 1.15, 0.07, 0.05, 0.26, 0.06, 0, { cast: false });
      };
      leaf(-1, 0);
      leaf(1, 1.95);

      // szyld i mosiężna lampa na wysięgniku
      const garTex = makeSignTexture(['GARAŻ NR 4'], { w: 768, h: 144, bg: '#2f4a38', fg: '#f3e4bd', border: '#c8a258' });
      addBox(g, mats.woodDark, 0, 3.06, D / 2 + 0.05, 3.3, 0.66, 0.1);
      addSignBoard(g, garTex, 0, 3.06, D / 2 + 0.11, 3.2, 0.58, 0, { doubleSided: false, emissiveBoost: true });
      const lampZ = D / 2 + 0.78;
      addCyl(g, mats.brassDim, 0, H - 0.16, D / 2 + 0.02, 0.11, 0.11, 0.05, 12, { rx: Math.PI / 2, cast: false });
      tube(g, mats.brass, [[0, H - 0.16, D / 2], [0, H + 0.06, D / 2 + 0.36], [0, H + 0.06, lampZ - 0.12], [0, H - 0.08, lampZ]], 0.032);
      addCyl(g, mats.brass, 0, H - 0.16, lampZ, 0.27, 0.06, 0.2, 16);
      addSphere(g, mats.glowAmber, 0, H - 0.3, lampZ, 0.1, 1, 1, 1, { cast: false });
      const lampHalo = addHalo(g, glowTex, 0xffb867, 0, H - 0.32, lampZ, 2.4, 2.4, 0.55);
      flickers.push({ mat: lampHalo.material as THREE.SpriteMaterial, base: 0.55, amp: 0.09, speed: 2.9, phase: 2.1 });
      addPointLight(cx + lampZ + 0.3, baseY + H - 0.5, cz, 0xffb666, 24, 15);
      addLampCone(cx + lampZ, baseY + H - 0.3, cz, 0xffb666);

      // okna z ciepłym światłem w obu ścianach bocznych
      for (const s of [-1, 1]) addWindowAt(cx - 0.4, baseY + 2.1, cz + s * (W / 2 + 0.1), 1.35, 1.0, s > 0 ? 0 : Math.PI, true);

      // kanał naprawczy w posadzce: okute krawędzie, drabinka i odsunięte deski
      const inside = worldMaterial(new THREE.MeshBasicMaterial({ color: 0x0f0c09 }));
      addBox(g, inside, 0.55, 0.012, 0.1, 0.9, 0.02, 3.8, 0, { cast: false });
      for (const s of [-1, 1]) {
        addBox(g, mats.rust, 0.55 + s * 0.49, 0.04, 0.1, 0.08, 0.08, 3.96, 0, { cast: false });
        addBox(g, mats.rust, 0.55, 0.04, 0.1 + s * 1.94, 1.06, 0.08, 0.08, 0, { cast: false });
      }
      for (let i = 0; i < 4; i++) addBox(g, mats.woodPale, 0.55 + (i % 2) * 0.05, 0.1, -1.6 + i * 0.27, 1.25, 0.05, 0.23, (i % 2 ? 1 : -1) * 0.04, { cast: false });
      for (const s of [-1, 1]) addBox(g, mats.ironPale, 0.55 + s * 0.17, 0.2, 1.72, 0.04, 0.4, 0.04, 0, { cast: false });

      // regał z kanistrami i oponami na tylnej ścianie
      const rz = -D / 2 + T + 0.3;
      for (const sx of [-1.2, 0.4, 2.0]) for (const dz of [-0.2, 0.2]) addBox(g, mats.iron, sx, 1.15, rz + dz, 0.05, 2.3, 0.05, 0, { cast: false });
      for (const y of [0.4, 1.12, 1.84]) addBox(g, mats.woodMid, 0.4, y, rz, 3.35, 0.05, 0.5, 0, { cast: false });
      for (const [i, x] of [-0.95, -0.5, 0.0].entries()) canister(g, x, 1.15, rz, 0.1 * (i - 1), [0x55603a, 0x8a3a28, 0x55603a][i]);
      for (const x of [0.75, 1.0, 1.25, 1.5]) tyre(g, x, 1.5, rz, { ry: Math.PI / 2, cast: false });
      for (const x of [-0.8, -0.55, -0.3]) tyre(g, x, 0.78, rz, { ry: Math.PI / 2, cast: false });
      for (const x of [0.75, 1.25]) canister(g, x, 0.43, rz, 0.12, 0x6d6a4a);
      addBox(g, mats.woodPale, -0.6, 2.05, rz, 0.7, 0.36, 0.4, 0, { cast: false });
      for (const x of [0.3, 0.6, 0.9]) addCyl(g, mats.brassDim, x, 2.0, rz, 0.1, 0.1, 0.26, 10, { cast: false });
      // żarówka nad kanałem
      addCyl(g, mats.iron, 0.55, H - 0.35, 0.2, 0.012, 0.012, 0.7, 6, { cast: false });
      addSphere(g, mats.glowAmber, 0.55, H - 0.76, 0.2, 0.09, 1, 1, 1, { cast: false });
      addHalo(g, glowTex, 0xffb867, 0.55, H - 0.76, 0.2, 2.2, 2.2, 0.5);
      addPointLight(cx + 0.2, baseY + 2.6, cz - 0.55, 0xffb060, 26, 9);

      // łańcuch w świetle bramy, podjazd i zapasowe opony przy murze
      tube(g, mats.iron, [[0.02, 0.95, D / 2 - 0.05], [0.4, 0.78, D / 2 - 0.05], [0.75, 0.73, D / 2 - 0.05], [1.1, 0.78, D / 2 - 0.05], [1.48, 0.95, D / 2 - 0.05]], 0.022);
      const rampLen = 1.8;
      const drop = baseY - (getTerrainHeight(cx + D / 2 + rampLen, cz) + 0.03);
      const rampA = Math.atan2(drop, rampLen);
      addBox(g, mats.concrete, 0, -drop / 2 - 0.15 * Math.cos(rampA), D / 2 + 0.1 + rampLen / 2, GW + 0.5, 0.3, Math.hypot(rampLen, drop), 0, { rx: rampA, cast: false });
      const sideX = cx + D / 2 + 0.45;
      const sideY = getTerrainHeight(sideX, cz + 2.45) - baseY;
      for (let i = 0; i < 3; i++) tyre(g, -2.45 + (i % 2) * 0.04, sideY + 0.1 + i * 0.19, D / 2 + 0.45, { rx: Math.PI / 2 });
      canister(g, -1.95, sideY, D / 2 + 0.3, 0.3, 0x8a3a28);

      addColliderCarved(cx - D / 2 - 0.12, cx + D / 2 + 0.12, cz - W / 2 - 0.12, cz + W / 2 + 0.12);
      addColliderCarved(cx + D / 2, cx + D / 2 + 1.45, cz - GW / 2 - 0.65, cz - GW / 2 + 0.05); // otwarte skrzydło
      addColliderCarved(cx + D / 2, cx + D / 2 + 0.8, cz + 1.75, cz + 2.8); // opony i kanister
      yards.push([cx, cz, 5.2]);
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  2b. NOWY BRZEG — PAWILON ZEJŚCIA DO METRA „SOLNIK-BIS · M-47”
  // ═══════════════════════════════════════════════════════════════════════════
  /**
   * Drzwi (punkt interakcji) leżą w METRO.x, METRO.z; pawilon stoi za nimi, w stronę −Z, a schody
   * naprawdę schodzą pod ziemię: siatka terenu ma tu otwór (`cutTerrainHole`), którego krawędzie
   * kryje płyta posadzki, a lustro wody pomija szyb (`waterMaterial`).
   */
  function buildMetro(): void {
    const { x: X, pit } = METRO;
    const G = getTerrainHeight(X, METRO.z);
    const g = new THREE.Group();
    g.position.set(X, G, 0);
    root.add(g);
    const px0 = pit.minX - X;
    const px1 = pit.maxX - X;
    const pw = px1 - px0;
    const zF = pit.maxZ; // próg schodów
    const zB = pit.minZ; // ściana z wylotem tunelu
    const slab = { x0: -5.8, x1: 5.8, z0: -227.3, z1: -216.2 };
    const TOP = 0.08;
    const DEPTH = 3.4;

    // ── posadzka wokół szybu, próg i chodnik do drzwi ──
    const floor = (x0: number, x1: number, z0: number, z1: number): void => {
      addBox(g, mats.paving, (x0 + x1) / 2, TOP - 0.3, (z0 + z1) / 2, x1 - x0, 0.6, z1 - z0, 0, { cast: false });
    };
    floor(slab.x0, px0, slab.z0, slab.z1);
    floor(px1, slab.x1, slab.z0, slab.z1);
    floor(px0, px1, zF, slab.z1);
    floor(px0, px1, slab.z0, zB);
    addBox(g, mats.paving, 0, 0.03, -212.9, 6.4, 0.1, 6.8, 0, { cast: false });
    for (const s of [-1, 1]) addBox(g, mats.concrete, s * 3.3, 0.07, -212.9, 0.2, 0.18, 6.8, 0, { cast: false });
    addBox(g, mats.brassDim, 0, TOP + 0.015, zF + 0.16, pw, 0.03, 0.1, 0, { cast: false });

    // ── szyb: okładzina, stopnie z mosiężnymi noskami, spocznik ──
    const wallH = DEPTH + 0.3;
    for (const s of [-1, 1]) {
      // okładzina zaczyna się pod posadzką: górne 60 cm szybu to krawędź jej płyt
      addBox(g, mats.panel, s * (pw / 2 + 0.12), TOP - 0.6 - (wallH - 0.6) / 2, (zF + zB) / 2, 0.24, wallH - 0.6, zF - zB, 0, { cast: false });
      // pas ciepłego światła wzdłuż biegu schodów
      addBox(g, mats.glowAmber, s * (pw / 2 - 0.02), TOP - 0.42, (zF + zB) / 2, 0.05, 0.07, zF - zB - 0.3, 0, { cast: false });
      addBox(g, mats.brassDim, s * (pw / 2 - 0.02), TOP - 0.52, (zF + zB) / 2, 0.06, 0.04, zF - zB - 0.3, 0, { cast: false });
    }
    const STEPS = 17;
    const rise = DEPTH / STEPS;
    const run = 0.36;
    for (let i = 0; i < STEPS; i++) {
      const y = TOP - rise * (i + 1);
      const z = zF - run * (i + 0.5);
      addBox(g, mats.concrete, 0, y - 0.35, z, pw, 0.7, run + 0.02, 0, { cast: false });
      addBox(g, mats.brassDim, 0, y + 0.006, z + run / 2 - 0.03, pw - 0.1, 0.02, 0.05, 0, { cast: false });
    }
    const landF = zF - run * STEPS;
    addBox(g, mats.paving, 0, TOP - DEPTH - 0.2, (landF + zB) / 2, pw, 0.4, landF - zB + 0.1, 0, { cast: false });
    // poręcze: środkowa na słupkach i dwie przyścienne
    const pitch = Math.atan2(DEPTH, run * STEPS);
    const flight = Math.hypot(DEPTH, run * STEPS);
    for (const hx of [-pw / 2 + 0.16, 0, pw / 2 - 0.16]) {
      addCyl(g, mats.brass, hx, TOP + 0.92 - DEPTH / 2, zF - (run * STEPS) / 2, 0.035, 0.035, flight, 8, { rx: Math.PI / 2 - pitch, cast: false });
    }
    for (let i = 0; i <= 4; i++) {
      const k = i / 4;
      addCyl(g, mats.brassDim, 0, TOP + 0.45 - DEPTH * k, zF - run * STEPS * k, 0.028, 0.028, 0.95, 8, { cast: false });
    }

    // ── wylot tunelu: ściana czołowa, portal i coraz jaśniejsze ramy w głąb ──
    const PW = 3.5;
    const PH = 2.45;
    const by = TOP - DEPTH;
    for (const s of [-1, 1]) addBox(g, mats.panel, s * (PW / 2 + (pw - PW) / 4), by + wallH / 2, zB - 0.1, (pw - PW) / 2, wallH, 0.3, 0, { cast: false });
    addBox(g, mats.panel, 0, by + PH + (wallH - PH) / 2, zB - 0.1, PW, wallH - PH, 0.3, 0, { cast: false });
    addBox(g, mats.glowWarm, 0, by + PH / 2, zB - 0.24, PW, PH, 0.06, 0, { cast: false });
    for (const s of [-1, 1]) {
      addBox(g, mats.brass, s * (PW / 2), by + PH / 2, zB + 0.08, 0.14, PH, 0.14, 0, { cast: false });
      // zarys korytarza w świetle: słupy peronu
      for (const [k, t] of [[0.72, 0.2], [0.5, 0.13], [0.34, 0.09]] as const) addBox(g, mats.brassDim, s * (PW / 2) * k, by + PH * 0.5, zB - 0.2, t, PH * (0.45 + k * 0.6), 0.04, 0, { cast: false });
    }
    addBox(g, mats.brass, 0, by + PH, zB + 0.08, PW + 0.14, 0.14, 0.14, 0, { cast: false });
    const downTex = makeSignTexture(['DO POCIĄGÓW ↓'], { w: 640, h: 96, bg: '#20303a', fg: '#ffe2a6', border: '#c8a258' });
    addSignBoard(g, downTex, 0, by + PH + 0.42, zB + 0.07, 2.6, 0.4, 0, { doubleSided: false, emissiveBoost: true });
    addHalo(g, glowTex, 0xffb45a, 0, by + 1.4, zB + 0.7, 5.6, 4.4, 0.62);
    const breath = addHalo(g, glowTex, 0xffa548, 0, 0.1, zF - 2.6, 6.8, 4.6, 0.3);
    flickers.push({ mat: breath.material as THREE.SpriteMaterial, base: 0.3, amp: 0.05, speed: 1.3, phase: 0.7 });

    // ── murki i balustrady wokół szybu ──
    for (const s of [-1, 1]) {
      const wx = s * (pw / 2 + 0.3);
      addBox(g, mats.concrete, wx, TOP + 0.42, (zF + zB) / 2, 0.36, 0.84, zF - zB + 0.5);
      addBox(g, mats.stoneDark, wx, TOP + 0.88, (zF + zB) / 2, 0.48, 0.09, zF - zB + 0.62, 0, { cast: false });
      addCyl(g, mats.brass, wx, TOP + 1.24, (zF + zB) / 2, 0.04, 0.04, zF - zB + 0.4, 8, { rx: Math.PI / 2, cast: false });
      for (let i = 0; i <= 5; i++) addCyl(g, mats.brassDim, wx, TOP + 1.07, lerp(zF + 0.15, zB - 0.1, i / 5), 0.026, 0.026, 0.34, 8, { cast: false });
      // kule na cokołach przy zejściu
      addBox(g, mats.concrete, wx, TOP + 0.55, zF + 0.42, 0.56, 1.1, 0.5);
      addSphere(g, mats.glowAmber, wx, TOP + 1.34, zF + 0.42, 0.2, 1, 1, 1, { cast: false });
      addCyl(g, mats.brass, wx, TOP + 1.13, zF + 0.42, 0.14, 0.1, 0.08, 12, { cast: false });
      addHalo(g, glowTex, 0xffbe70, wx, TOP + 1.34, zF + 0.5, 1.7, 1.7, 0.5);
    }

    // ── betonowy daszek wspornikowy na ścianie tylnej i dwóch skośnych żebrach ──
    const RH = 4.0;
    const backZ = slab.z0 + 0.45;
    addBox(g, mats.concrete, 0, RH / 2, backZ, 9.2, RH, 0.7);
    for (let i = 0; i <= 8; i++) addBox(g, mats.concreteDark, -4.2 + i * 1.05, RH / 2 + 0.2, backZ + 0.38, 0.16, RH - 0.5, 0.1, 0, { cast: false });
    for (const s of [-1, 1]) {
      addBox(g, mats.concrete, s * 4.15, RH / 2, backZ + 1.1, 0.55, RH, 1.7);
      addBox(g, mats.concrete, s * 4.15, RH - 0.25, backZ + 3.6, 0.5, 0.55, 5.6, 0, { rx: 0.09 });
    }
    // płyta pochylona ku przodowi: nad wejściem wyżej, bez żadnej podpory
    const rl = 11.0;
    const rz = backZ - 0.6 + rl / 2;
    addBox(g, mats.concrete, 0, RH + 0.42, rz, 11.0, 0.38, rl, 0, { rx: -0.055 });
    addBox(g, mats.concreteDark, 0, RH + 0.64, rz, 10.4, 0.1, rl - 0.6, 0, { rx: -0.055, cast: false });
    const front = rz + rl / 2;
    const fy = RH + 0.42 + Math.sin(0.055) * (rl / 2);
    // kasetony świetlne w podniebieniu
    for (let i = 0; i < 4; i++) {
      const z = rz - 3.4 + i * 2.5;
      const y = RH + 0.42 + Math.sin(0.055) * (z - rz) - 0.23;
      for (const x of [-2.6, 0, 2.6]) {
        addBox(g, mats.brassDim, x, y, z, 1.9, 0.07, 0.62, 0, { rx: -0.055, cast: false });
        addBox(g, mats.glowWarm, x, y - 0.03, z, 1.7, 0.05, 0.44, 0, { rx: -0.055, cast: false });
      }
    }
    // attyka z podświetlanym napisem
    addBox(g, mats.concrete, 0, fy + 0.12, front + 0.02, 11.2, 1.12, 0.3);
    for (const dy of [-0.47, 0.71]) addBox(g, mats.brass, 0, fy + dy, front + 0.16, 11.2, 0.07, 0.1, 0, { cast: false });
    const nameTex = makeSignTexture(['METRO SOLNIK-BIS · M-47'], { w: 1536, h: 144, bg: '#2a1d0e', fg: '#ffcf73', border: '#d9a94e', font: 'Georgia, "Times New Roman", serif' });
    addBox(g, mats.brassDim, 0, fy + 0.12, front + 0.18, 9.7, 0.98, 0.06, 0, { cast: false });
    addSignBoard(g, nameTex, 0, fy + 0.12, front + 0.22, 9.5, 0.89, 0, { doubleSided: false, emissiveBoost: true });
    addHalo(g, glowTex, 0xffb14e, 0, fy + 0.1, front + 0.7, 11.5, 3.2, 0.26);

    // ── wielka litera „M” na dachu: podświetlany kaseton w mosiężnej ramie, czytelny z obu stron ──
    const mTex = makeMetroLetter();
    const mz = front - 1.2;
    const my = fy + 2.35;
    for (const s of [-1, 1]) addBox(g, mats.iron, s * 0.85, fy + 0.9, mz, 0.14, 1.1, 0.14);
    addBox(g, mats.brass, 0, my, mz, 2.5, 2.5, 0.5);
    addBox(g, mats.iron, 0, my, mz, 2.62, 2.62, 0.34, 0, { cast: false });
    addSignBoard(g, mTex, 0, my, mz + 0.27, 2.24, 2.24, 0, { doubleSided: false, emissiveBoost: true });
    addSignBoard(g, mTex, 0, my, mz - 0.27, 2.24, 2.24, Math.PI, { doubleSided: false, emissiveBoost: true });
    const mHalo = addHalo(g, glowTex, 0xffa93d, 0, my, mz, 5.6, 5.6, 0.5);
    flickers.push({ mat: mHalo.material as THREE.SpriteMaterial, base: 0.5, amp: 0.06, speed: 1.9, phase: 2.2 });

    // ── drobiazgi: tablica z planem linii, zegar, kosz i kasownik ──
    const mapTex = makeSignTexture(['LINIA M-47', 'SOLNIK-BIS — ZAPORA', 'SÓL · WODA · PRACA'], { w: 512, h: 320, bg: '#d3c8a8', fg: '#3a2c1c', border: '#7a4a2a' });
    addBox(g, mats.woodDark, -4.75, TOP + 1.6, -217.4, 0.12, 1.5, 2.1);
    addSignBoard(g, mapTex, -4.68, TOP + 1.65, -217.4, 1.95, 1.22, Math.PI / 2, { doubleSided: false });
    for (const z of [-218.3, -216.5]) addBox(g, mats.iron, -4.75, TOP + 0.45, z, 0.08, 0.9, 0.08);
    addBox(g, mats.iron, 4.6, TOP + 0.55, -217.2, 0.36, 1.1, 0.3);
    addBox(g, mats.brass, 4.6, TOP + 1.0, -217.03, 0.24, 0.16, 0.04, 0, { cast: false });
    addCyl(g, mats.ironPale, 4.75, TOP + 0.42, -218.4, 0.2, 0.25, 0.84, 12);
    // zegar peronowy pod daszkiem
    for (const x of [-0.3, 0.3]) addCyl(g, mats.iron, x, fy - 0.42, front - 0.9, 0.02, 0.02, 0.5, 6, { cast: false });
    addCyl(g, mats.brass, 0, fy - 0.92, front - 0.9, 0.42, 0.42, 0.2, 20, { rx: Math.PI / 2, cast: false });
    addCyl(g, mats.glowAmber, 0, fy - 0.92, front - 0.89, 0.36, 0.36, 0.21, 20, { rx: Math.PI / 2, cast: false });
    addBox(g, mats.woodDark, 0.05, fy - 0.83, front - 0.77, 0.03, 0.24, 0.02, 0, { rz: -0.5, cast: false });
    addBox(g, mats.woodDark, -0.1, fy - 0.9, front - 0.77, 0.03, 0.2, 0.02, 0, { rz: 1.3, cast: false });

    // ── światło bijące z tunelu i spod daszku ──
    addPointLight(X, G - 1.0, zF - 3.4, 0xffa94e, 40, 17);
    addPointLight(X, G + 2.9, zF + 2.2, 0xffb866, 26, 19);
    addBeacon(X, METRO.z, 0xffc27a, 2.2, 5.6, 0.4, 2.7);

    // sam szyb jest zawsze zamknięty kolizją; punkty chronione wycinają tylko dojście
    addColliderCarved(X + slab.x0, X + slab.x1, slab.z0, slab.z1 - 0.5);
    yards.push([X, (slab.z0 + slab.z1) / 2, 8.2]);
  }

  /** Bursztynowy kaseton z literą „M” w stylu znaku metra. */
  function makeMetroLetter(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const ctx = c.getContext('2d')!;
    const bg = ctx.createRadialGradient(128, 118, 20, 128, 128, 180);
    bg.addColorStop(0, '#ffd77e');
    bg.addColorStop(0.6, '#f0a63a');
    bg.addColorStop(1, '#a8641c');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#3a220b';
    ctx.lineWidth = 7;
    ctx.strokeRect(12, 12, 232, 232);
    ctx.fillStyle = '#2a1708';
    ctx.beginPath();
    for (const [i, [x, y]] of ([[42, 210], [42, 48], [88, 48], [128, 128], [168, 48], [214, 48], [214, 210], [176, 210], [176, 112], [128, 200], [80, 112], [80, 210]] as const).entries()) {
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  3. ARCHIPELAG KAFLICZEK (kapliczek)
  // ═══════════════════════════════════════════════════════════════════════════
  function addDeadTree(x: number, z: number, o: { h?: number; lean?: number; color?: number } = {}): void {
    if (z < -535 && Math.abs(x - 10) < 34) return;
    if (getHighwayZoneHeight(x, z) !== null || getMountainZoneHeight(x, z) !== null) return;
    const r = hashInt(Math.round(x * 3), Math.round(z * 5), 7);
    const s = (o.h ?? 3.4) / 3.3;
    if (nearHandcar(x, z, 3.5 + s)) return; // suche konary sięgają daleko
    const lean = (o.lean ?? 0.18) * 0.55;
    // kolor z wywołania ma jasność ciemnej kory; tekstura kory niesie resztę
    const col = new THREE.Color(o.color ?? 0x4a4238).multiplyScalar(10);
    const list = deadTrees[Math.floor(r * 97) % deadTrees.length];
    pushInstance(list, x, getTerrainHeight(x, z), z, s, s, s, r * 6.28, lean * Math.sin(r * 31), lean * Math.cos(r * 31), col);
    treeSites.push({ kind: Tree.Dead, m: list.matrices[list.matrices.length - 1], h: 3.4, w: 0.7, tint: new THREE.Color(0xffffff) });
  }

  /** Parzysty `tint` = wierzba głowiasta przy grobli, nieparzysty = płacząca nad wodą. */
  function addWillow(x: number, z: number, scale = 1, tint = 0): void {
    const k = hashInt(Math.round(x), Math.round(z), 9);
    const set = tint % 2 === 0 ? pollard : weeping;
    plant(set[Math.floor(k * 19) % set.length], x, z, scale * (tint % 2 === 0 ? 1.15 : 1.2 + k * 0.25), 15, new THREE.Color(tint % 2 === 0 ? 0xcfcaa4 : 0xdcdcae));
  }

  function addPoplar(x: number, z: number, scale = 1): void {
    const k = hashInt(Math.round(x), Math.round(z), 31);
    plant(poplar[Math.floor(k * 23) % poplar.length], x, z, scale * (0.85 + k * 0.28), 33, new THREE.Color(0xd2cfa2));
  }

  function buildArchipelago(): void {
    // ── Kościół / Zakrystia (hero): exterior (-250,-76) ──
    {
      const ex = -250;
      const ez = -76;
      const gap = 5.1;
      const w = 20;
      const d = 8.4;
      const wallZ = ez - gap;
      const cz = wallZ - d / 2;
      const baseY = getTerrainHeight(ex, cz);
      const g = new THREE.Group();
      g.position.set(ex, baseY, cz);
      root.add(g);
      addBox(g, mats.stone, 0, -0.7, 0, w + 0.9, 2.6, d + 0.9);
      addBox(g, mats.plaster, 0, 3.5, 0, w, 6.0, d);
      for (const px of [-9.4, -4.6, 4.6, 9.4]) addBox(g, mats.plasterDim, px, 2.1, d / 2 + 0.28, 0.9, 4.2, 0.72);
      addRoof(g, mats.roofSlate, { y: 6.5, w, d, h: 4.1, side: 0.7, eave: 0.9, gable: mats.plaster });
      addBox(g, mats.trim, 0, 6.32, 0, w + 0.24, 0.26, d + 0.24, 0, { cast: false });
      // sygnaturka z dzwonem
      const tz = d / 2 - 1.3;
      for (const [px, pz] of [[-0.8, -0.8], [0.8, -0.8], [-0.8, 0.8], [0.8, 0.8]] as const) addBox(g, mats.woodDark, px, 9.3, tz + pz, 0.17, 3.9, 0.17);
      addBox(g, mats.woodDark, 0, 11.25, tz, 2.1, 0.2, 2.1);
      addCyl(g, mats.brass, 0, 10.7, tz, 0.36, 0.24, 0.62, 8);
      addGable(g, mats.roofCopper, 0, 11.35, tz, 2.5, 1.3, 2.4);
      addBox(g, mats.iron, 0, 13.35, tz, 0.08, 1.5, 0.08);
      addBox(g, mats.iron, 0, 13.62, tz, 0.64, 0.08, 0.08);
      // drzwi w ciepłym świetle
      addBox(g, mats.woodDark, 0, 1.85, d / 2 + 0.06, 2.35, 3.2, 0.16);
      for (const px of [-0.44, 0.44]) addBox(g, mats.litDoor, px, 1.9, d / 2 + 0.14, 0.88, 2.75, 0.1, 0, { cast: false });
      addBox(g, mats.stone, 0, 0.14, d / 2 + 1.25, 4.2, 0.3, 2.3, 0, { cast: false });
      // okna
      for (const px of [-6.6, 6.6]) addWindowAt(ex + px, baseY + 3.6, wallZ + 0.1, 0.95, 2.5, 0, true);
      for (const px of [-2.9, 2.9]) addWindowAt(ex + px, baseY + 3.9, wallZ + 0.1, 0.8, 1.9, 0, true);
      for (const sx of [-1, 1]) for (const lz of [-2.2, 1.5]) addWindowAt(ex + sx * (w / 2 + 0.1), baseY + 3.7, cz + lz, 0.9, 2.2, (sx * Math.PI) / 2, true);
      addHalo(g, glowTex, 0xffb266, 0, 2.3, d / 2 + 0.9, 3.6, 3.4, 0.4);
      addPointLight(ex, baseY + 2.9, ez - 4.2, 0xffb066, 27, 21);
      addBeacon(ex, ez, 0xffc27a, 2.1, 5.4, 0.4, 2.6);
      addCollider(ex - w / 2 - 0.4, ex + w / 2 + 0.4, cz - d / 2 - 0.4, cz + d / 2 + 0.4);
    }

    // ── Wysoka dzwonnica na Wyspie Dzwonnicy (landmark widoczny z drugiego brzegu) ──
    {
      const tx = -283;
      const tz = -101.5;
      const ty = getTerrainHeight(tx, tz);
      const g = new THREE.Group();
      g.position.set(tx, ty, tz);
      root.add(g);
      addBox(g, mats.stone, 0, -1.0, 0, 6.3, 3.2, 6.3);
      addBox(g, mats.stone, 0, 1.15, 0, 5.0, 2.2, 5.0);
      addBox(g, mats.plaster, 0, 8.4, 0, 4.0, 12.4, 4.0);
      addBox(g, mats.plasterDim, 0, 6.7, 0, 4.26, 0.32, 4.26);
      addBox(g, mats.plasterDim, 0, 14.55, 0, 4.7, 0.34, 4.7);
      for (const [wx, wz, ry] of [[0, 2.07, 0], [0, -2.07, Math.PI], [2.07, 0, Math.PI / 2], [-2.07, 0, -Math.PI / 2]] as const) {
        addWindowAt(tx + wx, ty + 11.3, tz + wz, 0.62, 1.9, ry, true);
        addWindowAt(tx + wx * 0.97, ty + 4.9, tz + wz * 0.97, 0.55, 1.4, ry, false);
      }
      // belfry
      for (const [px, pz] of [[-1.9, -1.9], [1.9, -1.9], [-1.9, 1.9], [1.9, 1.9]] as const) addBox(g, mats.woodDark, px, 16.5, pz, 0.36, 4.0, 0.36);
      addBox(g, mats.woodDark, 0, 14.9, 0, 4.6, 0.28, 4.6);
      addBox(g, mats.woodDark, 0, 18.55, 0, 4.6, 0.3, 4.6);
      addBox(g, mats.woodDark, 0, 17.1, 1.86, 3.9, 0.22, 0.2);
      addBox(g, mats.woodDark, 0, 17.1, -1.86, 3.9, 0.22, 0.2);
      addCyl(g, mats.brass, 0, 16.65, 0, 0.64, 0.44, 1.2, 10);
      addSphere(g, mats.brass, 0, 16.05, 0, 0.2);
      addHalo(g, glowTex, 0xffb866, 0, 16.75, 0, 5.0, 4.4, 0.44);
      // hełm i krzyż
      addCyl(g, mats.roofCopper, 0, 18.7 + 2.7, 0, 3.7, 0, 5.4, 8);
      addCyl(g, mats.brass, 0, 24.9, 0, 0.09, 0.04, 2.4, 5);
      addBox(g, mats.iron, 0, 25.9, 0, 1.15, 0.12, 0.12);
      addBox(g, mats.iron, 0, 26.2, 0, 0.12, 1.6, 0.12);
      addCollider(tx - 3.35, tx + 3.35, tz - 3.35, tz + 3.35);
    }

    // ── kapliczki (krzywe, drewniane i murowane) ──
    const shrines: Array<[number, number, number, boolean]> = [
      [-206.5, -162, 0.6, false], [-212.5, -160.5, 2.2, true], [-229.5, -161.8, 1.4, false], [-246.2, -141.2, 1.0, true],
      [-247.8, -68.6, 3.1, false], [-240.8, -70.8, 3.0, true], [-236.8, -87.2, 2.6, false], [-258.2, -89.4, 3.4, false],
      [-292.4, -103.2, 1.5, false], [-303.6, -113.4, 2.8, true], [-287.2, -130.2, 0.3, false], [-292.4, -86.6, 1.2, false],
      [-262.2, 19.6, 0.4, false], [-250.8, 12.4, 2.4, true], [-273.2, 22.2, 1.2, false], [-242.4, -29.6, 2.9, false],
      [-248.2, -36.2, 3.0, true], [-221.8, -16.4, 0.4, false], [-296.2, -31.4, 1.8, true], [-212.2, -132.2, 2.0, false],
    ];
    for (const [sx, sz, rot, wood] of shrines) {
      if (!isClearArea(sx, sz, 1.6)) continue;
      addShrine(sx, sz, {
        rot,
        wood,
        tilt: 0.04 + Math.abs(Math.sin(sx * 0.37)) * 0.075,
        h: 1.9 + Math.abs(Math.cos(sz * 0.21)) * 0.4,
      });
    }

    // ── zatopiony sad (martwe drzewa na wyspach) ──
    for (const isl of ARCHIPELAGO_ISLANDS) {
      if (isl.r < 15) continue;
      const count = isl.high ? 13 : 7;
      const rnd = makeRng(Math.round(isl.x * 13 + isl.z * 7 + 99));
      for (let i = 0; i < count * 3 && count > 0; i++) {
        const a = rnd() * Math.PI * 2;
        const rr = (0.16 + rnd() * 0.5) * isl.r;
        const x = isl.x + Math.cos(a) * rr;
        const z = isl.z + Math.sin(a) * rr;
        const sm = sampleTerrain(x, z);
        if (sm.pathBlend > 0.12 || sm.flatBlend > 0.16 || hitsCollider(x, z, 1.3) || !isClearArea(x, z, 2.8)) continue;
        if (sm.height < 3.3) continue;
        addDeadTree(x, z, { h: 2.7 + rnd() * 2.2, lean: 0.12 + rnd() * 0.28, color: 0x463d32 });
        if (rnd() < 0.28) addDeadTree(x + 2.2 * (rnd() - 0.5), z + 2.2 * (rnd() - 0.5), { h: 1.9 + rnd() * 1.2, lean: 0.2 + rnd() * 0.3, color: 0x463d32 });
      }
    }

    // ── kładki na wszystkich niskich przejściach ──
    for (const c of TERRAIN_CORRIDORS) {
      if (c.kind === 'dyke') addBridgeDeck(c, { width: 2.8 });
    }

    // ── latarnie na groblach (czytelna linia świateł nad wodą) ──
    const lampLine = (id: string, spacing: number, start = 14): void => {
      const c = corridorIndex()[id];
      if (!c) return;
      const sampler = makeCorridorSampler(c);
      let side = 1;
      for (let s = start; s < sampler.total - 6; s += spacing) {
        const q = sampler.offsetAt(s, side * 2.2);
        side = -side;
        if (!isClearArea(q.x, q.z, 2.4)) continue;
        addLampPost(q.x, q.z, { h: 3.4, opacity: 0.56, halo: 2.7 });
      }
    };
    lampLine('causeway_sluice1_brama', 27, 12);
    lampLine('causeway_brama_kosciol', 24, 12);
    lampLine('causeway_kosciol_dzwonnica', 22, 12);
    lampLine('causeway_dzwonnica_kapliczki', 20, 10);
    lampLine('causeway_kapliczki_prom', 21, 10);
    lampLine('causeway_kosciol_poludniowa', 22, 12);

    // ── wierzby nad brzegami wysp ──
    const archWillows: Array<[number, number, number, number]> = [
      [-238, -70, 1.1, 0], [-262, -72, 0.95, 1], [-226, -84, 1.05, 0], [-206, -148, 0.9, 1],
      [-300, -92, 1.0, 0], [-318, -54, 0.95, 1], [-335, 12, 1.1, 0], [-272, 30, 1.0, 1],
      [-158, -20, 0.95, 0], [-192, 2, 1.0, 1], [-348, -10, 1.0, 0], [-204, -180, 0.9, 1],
    ];
    for (const [wx, wz, sc, tint] of archWillows) {
      if (isClearArea(wx, wz, 2.6) && !hitsCollider(wx, wz, 1.6) && getTerrainHeight(wx, wz) > 2.2) addWillow(wx, wz, sc, tint);
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  4. ZAKŁAD KARNY „SOLNIK”
  // ═══════════════════════════════════════════════════════════════════════════
  function buildPrison(): void {
    const CELL_WINDOW: WindowStyle = { frame: new THREE.Color(0x6d6a62) };
    const redLen = (a: [number, number], b: [number, number]) => Math.hypot(b[0] - a[0], b[1] - a[1]);
    const addWall = (ax: number, az: number, bx: number, bz: number, h = 3.1, thickness = 0.55) => {
      const mx = (ax + bx) / 2;
      const mz = (az + bz) / 2;
      const gy = getTerrainHeight(mx, mz);
      const len = redLen([ax, az], [bx, bz]);
      const ry = Math.atan2(bx - ax, bz - az);
      addBox(root, mats.concrete, mx, gy + h / 2 - 0.15, mz, thickness, h, len, ry);
      addBox(root, mats.concreteDark, mx, gy + h - 0.1, mz, thickness + 0.3, 0.26, len + 0.1, ry, { cast: false });
      // drut kolczasty
      addBox(root, mats.iron, mx, gy + h + 0.3, mz, 0.05, 0.05, len, ry, { cast: false });
      addBox(root, mats.iron, mx, gy + h + 0.52, mz, 0.05, 0.05, len, ry, { cast: false });
      const n = Math.max(2, Math.round(len / 2.6));
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const px = lerp(ax, bx, t);
        const pz = lerp(az, bz, t);
        addCyl(root, mats.iron, px, gy + h + 0.25, pz, 0.055, 0.04, 0.9, 5, { rz: 0.2, cast: false });
      }
    };

    // ── Blok Cel (hero): exterior (-304,170) ──
    {
      const ex = -304;
      const ez = 170;
      const gap = 5.0;
      const w = 28;
      const d = 13;
      const wallZ = ez - gap; // 165
      const cz = wallZ - d / 2; // 158.5
      const baseY = getTerrainHeight(ex, cz);
      const g = new THREE.Group();
      g.position.set(ex, baseY, cz);
      root.add(g);
      addBox(g, mats.concreteDark, 0, -1.2, 0, w + 0.6, 2.8, d + 0.6);
      addBox(g, mats.concrete, 0, 5.4, 0, w, 10.8, d);
      for (const sx of [-1, 1]) {
        for (let i = 0; i <= 5; i++) addBox(g, mats.concreteDark, sx * (w / 2 + 0.02), 5.4, -d / 2 + (i / 5) * d, 0.22, 10.8, 0.5, 0, { cast: false });
      }
      addBox(g, mats.concreteDark, 0, 5.4, d / 2 + 0.02, w + 0.1, 0.42, 0.2, 0, { cast: false });
      addBox(g, mats.concreteDark, 0, 8.3, d / 2 + 0.02, w + 0.1, 0.34, 0.2, 0, { cast: false });
      addBox(g, mats.concreteDark, 0, 11.0, 0, w + 0.7, 0.4, d + 0.7);
      // drut na dachu
      for (const sx of [-1, 1]) {
        addBox(g, mats.iron, 0, 11.55, sx * (d / 2 + 0.1), w + 0.6, 0.06, 0.06, 0, { cast: false });
        for (let i = 0; i <= 9; i++) addCyl(g, mats.iron, -w / 2 + (i / 9) * w, 11.5, sx * (d / 2 + 0.08), 0.05, 0.035, 0.85, 5, { cast: false });
      }
      // ryzalit wejściowy
      addBox(g, mats.concreteDark, 0, 2.25, d / 2 + 0.35, 5.6, 4.5, 1.3);
      addBox(g, mats.concrete, 0, 4.7, d / 2 + 0.45, 6.2, 0.35, 1.7);
      addBox(g, mats.stoneDark, 0, 1.75, d / 2 + 1.02, 2.5, 3.1, 0.14, 0, { cast: false });
      addBox(g, mats.litDoor, 0, 1.85, d / 2 + 1.1, 1.9, 2.5, 0.06, 0, { cast: false });
      for (let i = -2; i <= 2; i++) addBox(g, mats.iron, i * 0.42, 1.85, d / 2 + 1.16, 0.07, 2.6, 0.07, 0, { cast: false });
      addBox(g, mats.stone, 0, 0.12, d / 2 + 1.9, 5.2, 0.26, 1.8, 0, { cast: false });
      // lampa nad wejściem
      addBox(g, mats.iron, 0, 4.72, d / 2 + 1.25, 0.6, 0.24, 0.4);
      addBox(g, mats.glowWarm, 0, 4.56, d / 2 + 1.3, 0.42, 0.1, 0.26, 0, { cast: false });
      addHalo(g, glowTex, 0xffbe76, 0, 4.2, d / 2 + 1.6, 3.6, 3.2, 0.4);
      // szyld
      const zkTex = makeSignTexture(['ZAKŁAD KARNY', '"SOLNIK"'], { w: 1024, h: 224, bg: '#2d2f31', fg: '#e4d9bf', border: '#8e897c' });
      addBox(g, mats.concreteDark, 0, 6.0, d / 2 + 0.12, 8.8, 1.75, 0.16);
      addSignBoard(g, zkTex, 0, 6.0, d / 2 + 0.21, 8.7, 1.66, 0, { doubleSided: false });
      // okna z kratami (3 piętra)
      const rows = [2.3, 5.5, 8.8];
      for (const wy of rows) {
        for (const lx of [-12.2, -9.2, -6.2, 6.2, 9.2, 12.2]) {
          const lit = hashInt(Math.round(lx * 3), Math.round(wy * 7), 41) < (wy < 3 ? 0.25 : 0.14);
          addWindowAt(ex + lx, baseY + wy, wallZ + 0.1, 0.86, 1.18, 0, lit, CELL_WINDOW);
          for (const bx of [-0.22, 0, 0.22]) addCyl(root, mats.iron, ex + lx + bx, baseY + wy, wallZ + 0.2, 0.03, 0.03, 1.24, 6, { cast: false });
        }
      }
      for (const sx of [-1, 1]) {
        for (const wy of rows) {
          for (const lz of [-3.8, 0, 3.8]) addWindowAt(ex + sx * (w / 2 + 0.1), baseY + wy, cz + lz, 0.82, 1.12, (sx * Math.PI) / 2, false, CELL_WINDOW);
        }
      }
      // tylna elewacja
      for (const wy of rows) for (const lx of [-11, -6.6, -2.2, 2.2, 6.6, 11]) addWindowAt(ex + lx, baseY + wy, wallZ - d - 0.1, 0.82, 1.12, Math.PI, false, CELL_WINDOW);
      // wieżyczka na dachu
      addBox(g, mats.concreteDark, -8.5, 12.4, 0.2, 3.4, 2.5, 3.4);
      addCyl(g, mats.roofSlate, -8.5, 14.5, 0.2, 2.5, 0.05, 1.5, 4, { ry: Math.PI / 4 });
      addBox(g, mats.glowWarm, -8.5, 13.5, 1.94, 1.7, 0.22, 0.08, 0, { cast: false });
      // reflektor nad wejściem (prawdziwe światło)
      addPointLight(ex, baseY + 4.3, wallZ + 1.4, 0xffc07a, 24, 21);
      addBeacon(ex, ez, 0xffc27a, 2.0, 5.0, 0.36, 2.5);
      addCollider(ex - w / 2 - 0.28, ex + w / 2 + 0.28, cz - d / 2 - 0.28, cz + d / 2 + 0.28);
    }

    // ── mury dziedzińca z bramą zachodnią (wejście) i południową ──
    addWall(-322, 163.5, -322, 171);
    addWall(-322, 179, -322, 192.4);
    addWall(-322.4, 192, -307.2, 192);
    addWall(-300.8, 192, -285.6, 192);
    addWall(-286, 164.5, -286, 192.4);
    addCollider(-322.45, -321.55, 163.4, 171.05);
    addCollider(-322.45, -321.55, 178.95, 192.45);
    addCollider(-322.45, -307.15, 191.6, 192.4);
    addCollider(-300.85, -285.55, 191.6, 192.4);
    addCollider(-286.45, -285.55, 164.45, 192.45);

    // ── brama zachodnia (przez nią wchodzi gracz z traktu) ──
    {
      const gz = 171.5;
      for (const [px, pz] of [[-322, 170.2], [-322, 179.8]] as const) {
        const gy = getTerrainHeight(px, pz);
        addBox(root, mats.concrete, px, gy + 2.4, pz, 1.15, 5.4, 1.15);
        addBox(root, mats.concreteDark, px, gy + 5.2, pz, 1.45, 0.36, 1.45);
        const halo = addHalo(root, glowTex, 0xffc27a, px - 0.7, gy + 4.5, pz, 2.2, 2.2, 0.5);
        flickers.push({ mat: halo.material as THREE.SpriteMaterial, base: 0.5, amp: 0.08, speed: 2.7, phase: pz });
      }
      // otwarte wrota (przechylone do wewnątrz)
      addGateLeaf(-321.6, 171.2, -0.35, 4.0, 3.3);
      addGateLeaf(-321.6, 178.8, 0.3, 4.0, 3.3);
            void gz;
    }
    // ── brama południowa ──
    {
      for (const px of [-307.9, -300.1]) {
        const gy = getTerrainHeight(px, 192);
        addBox(root, mats.concrete, px, gy + 2.5, 192, 1.3, 5.6, 1.3);
        addBox(root, mats.concreteDark, px, gy + 5.45, 192, 1.6, 0.4, 1.6);
      }
      const gy = getTerrainHeight(-304, 192);
      addBox(root, mats.concreteDark, -304, gy + 5.9, 192, 9.2, 0.7, 0.8);
      addGateLeaf(-307.1, 192.5, -1.35, 3.2, 3.4);
      addGateLeaf(-300.9, 192.5, -1.8, 3.2, 3.4);
      const gateTex = makeSignTexture(['ZAKŁAD KARNY "SOLNIK"'], { w: 1024, h: 112, bg: '#2d2f31', fg: '#e4d9bf', border: '#8e897c' });
      addSignBoard(root, gateTex, -304, gy + 5.9, 192.44, 7.4, 0.72, 0);
    }

    // ── wieżyczki strażnicze ──
    const addTower = (tx: number, tz: number, ry: number, withBeam: boolean) => {
      const ty = getTerrainHeight(tx, tz);
      const g = new THREE.Group();
      g.position.set(tx, ty, tz);
      g.rotation.y = ry;
      root.add(g);
      addBox(g, mats.concreteDark, 0, 0.0, 0, 4.2, 2.2, 4.2);
      for (const [px, pz] of [[-1.35, -1.35], [1.35, -1.35], [-1.35, 1.35], [1.35, 1.35]] as const) {
        addBox(g, mats.concrete, px * (1.0 + 0.14), 3.0, pz * (1.0 + 0.14), 0.3, 5.6, 0.3, 0, { rx: pz * 0.05, rz: -px * 0.05 });
      }
      addBox(g, mats.woodDark, 0, 3.4, 0, 3.9, 0.16, 0.14, 0, { rz: 0.55 });
      addBox(g, mats.woodDark, 0, 3.4, 1.5, 3.6, 0.16, 0.14);
      addBox(g, mats.woodDark, 0, 3.4, -1.5, 3.6, 0.16, 0.14);
      addBox(g, mats.concreteDark, 0, 5.9, 0, 3.6, 0.32, 3.6);
      addBox(g, mats.concrete, 0, 7.2, -0.2, 3.1, 2.3, 3.0);
      addBox(g, mats.glassDark, 0, 7.5, 1.32, 2.5, 0.95, 0.08, 0, { cast: false });
      addBox(g, mats.glassDark, 1.57, 7.5, -0.2, 0.08, 0.95, 2.3, 0, { cast: false });
      addBox(g, mats.glassDark, -1.57, 7.5, -0.2, 0.08, 0.95, 2.3, 0, { cast: false });
      addBox(g, mats.woodDark, 0, 8.62, -0.2, 4.0, 0.18, 3.9);
      addCyl(g, mats.roofSlate, 0, 8.7 + 0.6, -0.2, 2.9, 0.08, 1.35, 4, { ry: Math.PI / 4 });
      // reflektor
      addCyl(g, mats.iron, 0.9, 9.0, 1.35, 0.34, 0.42, 0.7, 10, { rx: Math.PI / 2 - 0.25 });
      addCyl(g, mats.glowWarm, 0.9, 8.95, 1.72, 0.3, 0.3, 0.08, 10, { rx: Math.PI / 2 - 0.25, cast: false });
      const halo = addHalo(g, glowTex, 0xffd29a, 0.9, 9.0, 1.85, 3.0, 3.0, 0.5);
      flickers.push({ mat: halo.material as THREE.SpriteMaterial, base: 0.5, amp: 0.1, speed: 2.1, phase: tx * 0.3 });
      addCyl(g, mats.iron, 0, 6.2, 0, 0.1, 0.07, 2.8, 6);
      if (withBeam) {
        const pivot = new THREE.Group();
        pivot.position.set(0.9, 9.0, 1.85);
        pivot.rotation.y = ry * 0.3;
        g.add(pivot);
        pivot.add(makeBeam(4.2, 46, 0.45));
        pivot.userData.dynamic = true;
        beams.push({ obj: pivot, mode: 'sweep', speed: 0.33, amp: 1.05, phase: tx * 0.11 + tz * 0.07, baseRot: pivot.rotation.y });
      }
      addColliderCarved(tx - 2.2, tx + 2.2, tz - 2.2, tz + 2.2);
    };
    addTower(-323.6, 196.2, 0.3, true);
    addTower(-282.6, 196.2, -0.4, true);
    addTower(-281.6, 161.2, 2.4, false);
    addTower(-338.6, 139.4, 0.6, false);
    addTower(-340.5, 210.5, -0.2, false);

    // ── zewnętrzny mur na krawędzi klifu (dekoracja, gospodarka przestrzenią) ──
    for (const ang of [0.35, 0.72, 1.08, 1.45, 1.82, 2.2, 2.62, 3.02, 3.5, 4.0, 4.55, 5.1, 5.62]) {
      const r = 104;
      const x = -310 + Math.sin(ang) * r;
      const z = 175 + Math.cos(ang) * r;
      if (!isClearArea(x, z, 4.2)) continue;
      const gy = getTerrainHeight(x, z);
      if (gy < 2.2) continue;
      const seg = 7.5;
      const ry = ang + Math.PI / 2;
      addBox(root, mats.concrete, x, gy + 1.35, z, 0.5, 3.1, seg, ry);
      addBox(root, mats.concreteDark, x, gy + 2.95, z, 0.8, 0.26, seg, ry, { cast: false });
      addBox(root, mats.iron, x, gy + 3.4, z, 0.05, 0.05, seg, ry, { cast: false });
      for (let i = -1; i <= 1; i++) {
        const px = x + Math.cos(ry) * i * 2.6;
        const pz = z - Math.sin(ry) * i * 2.6;
        addCyl(root, mats.iron, px, gy + 3.35, pz, 0.055, 0.04, 0.95, 5, { rz: 0.22, cast: false });
      }
    }

    // ── latarnie na dziedzińcu, budka wartownika, ławki ──
    addLampPost(-313.5, 175, { h: 4.6, poleMat: mats.ironPale, color: 0xffc78a, halo: 3.0 });
    addLampPost(-293.5, 184, { h: 4.6, poleMat: mats.ironPale, color: 0xffc78a, halo: 3.0 });
    {
      const bx = -297.8;
      const bz = 194.2;
      const gy = getTerrainHeight(bx, bz);
      addBox(root, mats.concrete, bx, gy + 0.9, bz, 2.4, 1.8, 2.0);
      addBox(root, mats.concreteDark, bx, gy + 2.05, bz, 2.9, 0.22, 2.5);
      addBox(root, mats.glassDark, bx, gy + 1.35, bz - 1.0, 1.5, 0.6, 0.08, 0, { cast: false });
      const halo = addHalo(root, glowTex, 0xffc27a, bx, gy + 2.0, bz - 1.2, 1.8, 1.8, 0.45);
      flickers.push({ mat: halo.material as THREE.SpriteMaterial, base: 0.45, amp: 0.08, speed: 2.5, phase: 2.2 });
    }
    // drzewa i głazy na zboczach (dodatkowo, poza sadzeniem)
    for (const [bx, bz] of [[-336, 118], [-328, 102], [-352, 182], [-276, 220], [-332, 232], [-366, 150]] as const) {
      if (isClearArea(bx, bz, 2.6) && !hitsCollider(bx, bz, 1.2)) addDeadTree(bx, bz, { h: 3.2, lean: 0.26, color: 0x463e35 });
    }
  }

  // ── tabor i urządzenia kolejowe (stacja, tunel) ─────────────────────────────
  const makeLoco = (): THREE.Group => {
    const g = new THREE.Group();
    addBox(g, mats.rustDark, 0, 1.02, 0, 2.45, 0.34, 8.9);
    addBox(g, mats.iron, 0, 1.28, 0.15, 2.8, 0.12, 8.5);
    addCyl(g, mats.iron, 0, 2.2, 0.75, 1.24, 1.24, 5.2, 14, { rx: Math.PI / 2 });
    addCyl(g, mats.iron, 0, 2.2, 3.45, 1.3, 1.3, 0.5, 14, { rx: Math.PI / 2 });
    addCyl(g, mats.brassDim, 0, 2.2, 3.74, 1.06, 1.06, 0.14, 14, { rx: Math.PI / 2 });
    for (const bz of [-1.3, -0.2, 1.0, 2.2]) addCyl(g, mats.brassDim, 0, 2.2, bz, 1.27, 1.27, 0.14, 14, { rx: Math.PI / 2 });
    addCyl(g, mats.iron, 0, 3.95, 2.75, 0.32, 0.4, 1.35, 10);
    addCyl(g, mats.rust, 0, 4.72, 2.75, 0.44, 0.55, 0.28, 10);
    addCyl(g, mats.brass, 0, 3.62, 0.75, 0.46, 0.36, 0.85, 10);
    addSphere(g, mats.brass, 0, 4.1, 0.75, 0.36, 1, 0.7, 1);
    // kabina
    addBox(g, mats.rustDark, 0, 2.95, -3.2, 2.72, 2.6, 2.75);
    addBox(g, mats.iron, 0, 4.36, -3.2, 3.05, 0.2, 3.1);
    addBox(g, mats.glassDark, 1.38, 3.55, -2.8, 0.06, 0.85, 1.0, 0, { cast: false });
    addBox(g, mats.glowWarm, -1.38, 3.55, -2.8, 0.06, 0.85, 1.0, 0, { cast: false });
    addBox(g, mats.glassDark, 0.65, 3.6, -1.81, 0.7, 0.75, 0.06, 0, { cast: false });
    addBox(g, mats.glassDark, -0.65, 3.6, -1.81, 0.7, 0.75, 0.06, 0, { cast: false });
    // koła
    for (const wz of [2.1, 0.25, -1.6]) {
      for (const wx of [-1.32, 1.32]) {
        addCyl(g, mats.iron, wx, 0.82, wz, 0.82, 0.82, 0.22, 16, { rz: Math.PI / 2 });
        addCyl(g, mats.brassDim, wx * 1.09, 0.82, wz, 0.24, 0.24, 0.09, 8, { rz: Math.PI / 2 });
      }
      addBox(g, mats.brassDim, 1.47, 0.82, 0.25, 0.09, 0.2, 3.9);
      addBox(g, mats.brassDim, -1.47, 0.82, 0.25, 0.09, 0.2, 3.9);
    }
    for (const wx of [-1.12, 1.12]) addCyl(g, mats.iron, wx, 0.48, 3.0, 0.48, 0.48, 0.18, 12, { rz: Math.PI / 2 });
    // zderzak, bufory, reflektor
    addBox(g, mats.rust, 0, 1.28, 4.32, 2.95, 0.5, 0.3);
    for (const bx of [-0.88, 0.88]) {
      addCyl(g, mats.iron, bx, 1.28, 4.62, 0.17, 0.17, 0.45, 8, { rx: Math.PI / 2 });
      addCyl(g, mats.ironPale, bx, 1.28, 4.86, 0.24, 0.24, 0.07, 10, { rx: Math.PI / 2 });
    }
    addBox(g, mats.iron, 0, 3.78, 3.62, 0.46, 0.52, 0.42);
    addCyl(g, mats.glowWarm, 0, 3.8, 3.85, 0.19, 0.19, 0.07, 10, { rx: Math.PI / 2, cast: false });
    const halo = addHalo(g, glowTex, 0xffd08a, 0, 3.8, 4.2, 3.6, 3.6, 0.5);
    flickers.push({ mat: halo.material as THREE.SpriteMaterial, base: 0.5, amp: 0.06, speed: 4.2, phase: 0.4 });
    return g;
  };

  const wagonBase = (g: THREE.Group): void => {
    addBox(g, mats.rustDark, 0, 1.02, 0, 2.4, 0.28, 6.7);
    for (const sz of [-1, 1]) {
      addBox(g, mats.iron, 0, 1.16, sz * 3.38, 2.55, 0.32, 0.2);
      for (const bx of [-0.8, 0.8]) addCyl(g, mats.iron, bx, 1.16, sz * 3.62, 0.15, 0.15, 0.36, 8, { rx: Math.PI / 2 });
      for (const wx of [-1.2, 1.2]) addCyl(g, mats.iron, wx, 0.5, sz * 2.2, 0.5, 0.5, 0.2, 12, { rz: Math.PI / 2 });
    }
  };

  const makeWagonBox = (): THREE.Group => {
    const g = new THREE.Group();
    wagonBase(g);
    addBox(g, mats.hullRust, 0, 2.38, 0, 2.7, 2.34, 6.3);
    addBox(g, mats.woodDark, 1.38, 2.35, 0.3, 0.07, 1.9, 1.35, 0, { cast: false });
    addBox(g, mats.rust, -1.38, 2.35, -0.4, 0.07, 1.9, 1.35, 0, { cast: false });
    for (const lx of [-0.88, 0, 0.88]) addBox(g, mats.rustDark, lx, 2.38, 3.17, 0.09, 2.34, 0.07, 0, { cast: false });
    addGable(g, mats.roofTin, 0, 3.55, 0, 6.8, 0.55, 3.0, Math.PI / 2);
    addBox(g, mats.woodPale, 1.2, 1.22, 2.4, 0.5, 0.12, 1.0, 0, { cast: false });
    return g;
  };
  const makeWagonCoal = (): THREE.Group => {
    const g = new THREE.Group();
    wagonBase(g);
    addBox(g, mats.hullRust, 0, 1.42, 0, 2.6, 0.18, 6.2);
    for (const sx of [-1, 1]) {
      addBox(g, mats.rust, sx * 1.3, 1.95, 0, 0.14, 1.3, 6.3);
      addBox(g, mats.rustDark, sx * 1.31, 2.5, 0, 0.2, 0.16, 6.34, 0, { cast: false });
    }
    for (const sz of [-1, 1]) addBox(g, mats.rust, 0, 1.95, sz * 3.12, 2.72, 1.3, 0.14);
    for (let i = -3; i <= 3; i++) {
      addBox(g, mats.rustDark, 1.38, 1.95, i * 0.9, 0.07, 1.3, 0.12, 0, { cast: false });
      addBox(g, mats.rustDark, -1.38, 1.95, i * 0.9, 0.07, 1.3, 0.12, 0, { cast: false });
    }
    addSphere(g, mats.stoneDark, 0, 2.4, 0.2, 1.25, 1.05, 0.55, 2.5);
    return g;
  };
  const makeWagonTank = (): THREE.Group => {
    const g = new THREE.Group();
    wagonBase(g);
    addCyl(g, mats.ironPale, 0, 2.65, 0, 1.28, 1.28, 6.2, 14, { rx: Math.PI / 2 });
    for (const bz of [-2.1, 0, 2.1]) addCyl(g, mats.rustDark, 0, 2.65, bz, 1.32, 1.32, 0.12, 14, { rx: Math.PI / 2 });
    addCyl(g, mats.rust, 0, 3.95, 0.6, 0.42, 0.42, 0.34, 10);
    for (const sz of [-2, 2]) addBox(g, mats.rustDark, 0, 1.5, sz, 2.1, 0.6, 0.4);
    addBox(g, mats.brassDim, 1.3, 2.1, -2.8, 0.08, 1.8, 0.08, 0, { cast: false });
    return g;
  };

  /** Semafor kształtowy: maszt na betonowym bloku, ramię pod kątem `arm`, latarnia. */
  function placeSemaphore(x: number, z: number, angle: number, arm: number): void {
    const g = new THREE.Group();
    g.position.set(x, getTerrainHeight(x, z), z);
    g.rotation.y = angle;
    root.add(g);
    addBox(g, mats.concrete, 0, 0.2, 0, 0.7, 0.8, 0.7);
    addCyl(g, mats.iron, 0, 3.5, 0, 0.1, 0.07, 6.6, 6);
    addCyl(g, mats.ironPale, 0, 6.75, 0, 0.14, 0.14, 0.3, 8);
    addBox(g, mats.roofRust, 0.78, 5.5, 0.08, 1.55, 0.3, 0.08, 0, { rz: arm });
    addBox(g, mats.iron, -0.25, 5.1, 0.08, 0.22, 0.5, 0.1, 0, { cast: false });
    addBox(g, mats.iron, 0, 4.45, 0.14, 0.42, 0.52, 0.3);
    addCyl(g, mats.glowWarm, 0, 4.47, 0.3, 0.12, 0.12, 0.06, 8, { rx: Math.PI / 2, cast: false });
    addHalo(g, glowTex, 0xffc27a, 0, 4.47, 0.46, 1.5, 1.5, 0.55);
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  5. ZATOPIONA STACJA „PRZYPŁAW-WSCHÓD”
  // ═══════════════════════════════════════════════════════════════════════════
  function buildStation(): void {
    const findArcNear = (sampler: ReturnType<typeof makeCorridorSampler>, x: number, z: number): number => {
      let best = 0;
      let bd = Infinity;
      for (let s = 0; s <= sampler.total; s += 0.8) {
        const p = sampler.at(s);
        const d = Math.hypot(p.x - x, p.z - z);
        if (d < bd) {
          bd = d;
          best = s;
        }
      }
      return best;
    };

    const railC = corridorIndex()['rail_nowy_brzeg_stacja'];
    if (railC) {
      addRailsAlong(railC, {});
      const sampler = makeCorridorSampler(railC);
      {
        // kozioł oporowy na końcu toru w Nowym Brzegu (zamiast szyn urwanych na bruku)
        const p = sampler.at(0.35);
        const gy = getTerrainHeight(p.x, p.z);
        const g = new THREE.Group();
        g.position.set(p.x, gy, p.z);
        g.rotation.y = p.angle; // lokalne +z = w stronę stacji
        root.add(g);
        for (const sx of [-0.76, 0.76]) {
          addBox(g, mats.iron, sx, 0.62, 0, 0.14, 1.0, 0.16);
          addBox(g, mats.iron, sx, 0.56, -0.42, 0.12, 1.3, 0.12, 0, { rx: 0.72 });
        }
        addBox(g, mats.woodDark, 0, 0.98, 0.06, 2.3, 0.34, 0.24);
        addBox(g, mats.roofRust, 0, 0.98, 0.2, 0.5, 0.26, 0.05, 0, { cast: false });
        for (const sx of [-0.85, 0.85]) addCyl(g, mats.iron, sx, 0.98, 0.26, 0.15, 0.15, 0.18, 8, { rx: Math.PI / 2 });
        addColliderCarved(p.x - 1.25, p.x + 1.25, p.z - 0.5, p.z + 0.4);
      }

      const sL = findArcNear(sampler, 233.4, -40.5);
      const placeCar = (grp: THREE.Group, s: number): void => {
        const p = sampler.at(s);
        grp.position.set(p.x, getTerrainHeight(p.x, p.z) + 0.02, p.z);
        grp.rotation.y = p.angle;
        root.add(grp);
      };
      placeCar(makeLoco(), sL);
      placeCar(makeWagonBox(), sL - 9.05);
      placeCar(makeWagonCoal(), sL - 16.75);
      placeCar(makeWagonTank(), sL - 24.45);

      // semafory przy torze
      const addSemaphore = (s: number, lateral: number, arm: number): void => {
        const q = sampler.offsetAt(s, lateral);
        placeSemaphore(q.x, q.z, q.angle, arm);
      };
      addSemaphore(findArcNear(sampler, 238, -26) + 1.5, 4.9, -0.42);
      addSemaphore(findArcNear(sampler, 231, -64), -4.9, 0.2);
      addSemaphore(findArcNear(sampler, 255, 12) - 3, 5.2, -0.35);

      // słupy telegraficzne wzdłuż torów
      addTelegraphAlong(railC, { offset: 5.8, spacing: 27, poleH: 7.0, start: 10 });
    }

    // ── Nastawnia (hero): exterior (244,16) ──
    {
      const ex = 244;
      const ez = 16;
      const gap = 5.0;
      const w = 14;
      const d = 10.5;
      const wallZ = ez - gap; // 11
      const cz = wallZ - d / 2; // 5.75
      const baseY = getTerrainHeight(ex - 1.5, cz);
      const g = new THREE.Group();
      g.position.set(ex, baseY, cz);
      root.add(g);
      addBox(g, mats.brick, 0, 2.55, 0, w, 5.5, d);
      addBox(g, mats.stone, 0, -0.9, 0, w + 0.6, 2.4, d + 0.6);
      // nadwieszana izba nastawnicza z przeszklonym pasem
      addBox(g, mats.woodDark, 0, 5.35, 0, w + 0.9, 0.28, d + 0.8);
      addBox(g, mats.hullRust, 0, 6.55, 0, w + 0.6, 2.2, d + 0.5);
      addBox(g, mats.woodDark, 0, 7.74, 0, w + 1.6, 0.2, d + 1.5);
      addRoof(g, mats.roofSlate, { y: 7.84, w: w + 0.6, d: d + 0.5, h: 1.7, side: 0.8, eave: 0.9, gable: mats.woodMid });
      addBox(g, mats.brick, 4.2, 9.5, -2.2, 0.7, 2.6, 0.7);
      smokeSources.push({ x: ex + 4.2, y: baseY + 10.9, z: cz - 2.2, strength: 0.7 });
      // rozległe okna (świecące)
      for (let i = 0; i < 8; i++) {
        const lx = -5.9 + i * 1.69;
        addWindowAt(ex + lx, baseY + 6.5, cz + (d + 0.5) / 2 + 0.1, 1.42, 1.35, 0, i % 3 !== 1);
        addWindowAt(ex + lx, baseY + 6.5, cz - (d + 0.5) / 2 - 0.1, 1.42, 1.35, Math.PI, false);
      }
      for (const sx of [-1, 1]) {
        for (let i = 0; i < 4; i++) addWindowAt(ex + sx * ((w + 0.6) / 2 + 0.1), baseY + 6.5, cz - 3.6 + i * 2.4, 1.42, 1.35, (sx * Math.PI) / 2, i === 2);
      }
      // drzwi w ogniu (parter)
      addDoor(g, 2.6, 0.3, d / 2 + 0.05, 1.15, 2.2, { lit: true, steps: 2 });
      addPointLight(ex + 2.6, baseY + 2.8, wallZ + 1.4, 0xffb870, 24, 18);
      addHalo(g, glowTex, 0xffbe76, 2.6, 2.0, d / 2 + 0.9, 3.0, 3.0, 0.42);
      // okna parteru
      for (const lx of [-5.0, -2.2, 5.3]) addWindowAt(ex + lx, baseY + 2.1, wallZ + 0.1, 1.0, 1.5, 0, lx < 0);
      for (const lx of [-3.6, 0, 3.6]) addWindowAt(ex + lx, baseY + 2.1, cz - d / 2 - 0.1, 1.0, 1.5, Math.PI, false);
      // zewnętrzne schody wschodnie + dźwignie
      for (let i = 0; i < 8; i++) addBox(g, mats.woodMid, w / 2 + 0.65, 0.35 + i * 0.5, -d / 2 + 1.1 + i * 0.62, 1.25, 0.12, 0.42, 0, { cast: false });
      addBox(g, mats.woodDark, w / 2 + 1.35, 2.3, -1.2, 0.1, 4.6, 0.1, 0, { rx: 0, rz: 0.72 });
      addBox(g, mats.woodDark, w / 2 + 0.02, 2.2, -0.9, 0.1, 4.4, 0.1);
      addBox(g, mats.woodMid, w / 2 + 0.65, 4.1, 2.2, 1.3, 0.14, 1.7);
      // tabliczka
      const nastTex = makeSignTexture(['NASTAWNIA'], { w: 512, h: 128, bg: '#3b3128', fg: '#ecdcb8', border: '#c8a258' });
      addBox(g, mats.woodDark, -2.2, 3.55, d / 2 + 0.1, 4.4, 0.95, 0.14);
      addSignBoard(g, nastTex, -2.2, 3.55, d / 2 + 0.19, 4.3, 0.86, 0, { doubleSided: false });
      // dźwignie i pręty przy ścianie wschodniej
      for (let i = 0; i < 5; i++) {
        addBox(g, mats.brassDim, w / 2 + 0.35, 1.15, -3.6 + i * 0.55, 0.08, 0.8, 0.08, 0, { rz: -0.35 + i * 0.12, cast: false });
        addBox(g, mats.iron, w / 2 + 1.2, 0.14, -3.6 + i * 0.55, 2.4, 0.06, 0.06, 0, { cast: false });
      }
      addBeacon(ex, ez, 0xffc27a, 2.1, 5.4, 0.4, 2.6);
      addCollider(ex - w / 2 - 0.3, ex + w / 2 + 0.3, cz - d / 2 - 0.3, wallZ + 0.3);
    }

    // ── wieża wodna ──
    {
      const tx = 237;
      const tz = -1;
      const ty = getTerrainHeight(tx, tz);
      const g = new THREE.Group();
      g.position.set(tx, ty, tz);
      root.add(g);
      addBox(g, mats.stone, 0, 0.2, 0, 5.6, 1.4, 5.6);
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
        addBox(g, mats.woodDark, sx * 1.8, 4.6, sz * 1.8, 0.34, 8.6, 0.34, 0, { rx: -sz * 0.075, rz: sx * 0.075 });
      }
      for (const [ax, az, bx, bz] of [[-1.9, -1.9, 1.9, -1.45], [1.9, -1.9, -1.9, -1.45]] as const) {
        addBox(g, mats.timber, 0, 4.4, (az + bz) / 2 - 0.25, Math.hypot(bx - ax, 4.2), 0.14, 0.14, Math.atan2(bx - ax, 4.2));
      }
      for (const [ax, az, bx, bz] of [[-1.9, 1.9, 1.9, 1.45], [1.9, 1.9, -1.9, 1.45]] as const) {
        addBox(g, mats.timber, 0, 4.4, (az + bz) / 2 + 0.25, Math.hypot(bx - ax, 4.2), 0.14, 0.14, Math.atan2(bx - ax, 4.2));
      }
      addBox(g, mats.woodMid, 0, 8.35, 0, 4.2, 0.26, 4.2);
      addCyl(g, mats.woodMid, 0, 10.35, 0, 2.5, 2.5, 4.0, 16);
      for (const ry of [8.85, 10.3, 11.78]) addCyl(g, mats.iron, 0, ry, 0, 2.56, 2.56, 0.12, 16);
      addCyl(g, mats.roofTin, 0, 12.4 + 0.75, 0, 2.85, 0.1, 1.5, 14);
      addCyl(g, mats.brass, 0, 14.15, 0, 0.08, 0.04, 1.0, 5);
      // rura i koryto
      addCyl(g, mats.ironPale, 2.35, 6.6, 1.0, 0.15, 0.15, 6.2, 7);
      addCyl(g, mats.ironPale, 2.9, 3.5, 1.0, 0.14, 0.14, 1.6, 7, { rz: Math.PI / 2 });
      addBox(g, mats.stone, 3.9, 0.5, 1.0, 1.9, 0.9, 1.0);
      addBox(g, mats.glassDark, 3.9, 0.86, 1.0, 1.5, 0.2, 0.66, 0, { cast: false });
      // drabina
      for (const dz of [-0.25, 0.25]) addBox(g, mats.iron, -2.3, 4.6, dz, 0.06, 8.2, 0.06, 0, { cast: false });
      addCollider(tx - 2.7, tx + 2.7, tz - 2.7, tz + 2.7);
    }

    // ── peron z wiatą, zegarem i tablicą ──
    {
      const px = 261;
      const pz = 8.5;
      const py = getTerrainHeight(px, pz);
      addBox(root, mats.paving, px, py + 0.16, pz, 10.8, 0.42, 5.6);
      for (const [cx, cz] of [[256.8, 6.3], [256.8, 10.7], [265.2, 6.3], [265.2, 10.7]] as const) {
        addBox(root, mats.woodDark, cx, py + 1.95, cz, 0.19, 3.3, 0.19);
      }
      addBox(root, mats.roofTin, px, py + 3.78, pz, 10.8, 0.16, 5.9, 0, { rx: 0.05 });
      addBox(root, mats.woodDark, px, py + 3.6, pz + 2.9, 10.8, 0.2, 0.14);
      // zegar pod dachem
      addCyl(root, clockMat, 260.5, py + 3.2, pz, 0.5, 0.5, 0.12, 16, { rx: Math.PI / 2 });
      addBox(root, mats.iron, 260.5, py + 3.32, pz + 0.08, 0.05, 0.32, 0.04, 0, { cast: false });
      addBox(root, mats.iron, 260.62, py + 3.2, pz + 0.08, 0.26, 0.05, 0.04, 0, { cast: false });
      // tablica stacyjna
      const stTex = makeSignTexture(['PRZYPŁAW-WSCHÓD'], { w: 1024, h: 160, bg: '#c8bfa6', fg: '#2c2620', border: '#5a4a3a' });
      addBox(root, mats.woodDark, 255.3, py + 3.12, pz, 0.16, 1.15, 6.4);
      addSignBoard(root, stTex, 255.2, py + 3.12, pz, 1.08, 6.3, -Math.PI / 2, { doubleSided: false });
      addSignBoard(root, stTex, 255.4, py + 3.12, pz, 1.08, 6.3, Math.PI / 2, { doubleSided: false });
      // ławki i kosz
      for (const bz of [7.2, 9.8]) {
        addBox(root, mats.woodMid, 260.6, py + 0.86, bz, 1.9, 0.1, 0.46);
        addBox(root, mats.woodMid, 260.6, py + 1.22, bz + 0.2, 1.9, 0.42, 0.08);
        for (const bx of [-0.7, 0.7]) addBox(root, mats.iron, 260.6 + bx, py + 1.1, bz + 0.25, 0.07, 0.6, 0.04, 0, { cast: false });
        for (const s of [-0.7, 0.7]) addBox(root, mats.iron, 260.6 + s, py + 0.62, bz, 0.1, 0.5, 0.42, 0, { cast: false });
      }
      addHalo(root, glowTex, 0xffb86c, 261, py + 3.15, pz, 6.6, 4.4, 0.3);
      addLampPost(256.2, 12.4, { h: 3.9, poleMat: mats.ironPale, halo: 2.8, opacity: 0.58 });
      addLampPost(266.0, 4.8, { h: 3.9, poleMat: mats.ironPale, halo: 2.8, opacity: 0.58 });
      addPointLight(260, py + 3.4, 8.5, 0xffb066, 26, 22);
    }

    // ── Dworzec „Przypław-Wschód” (podtopiony, przy POI (295,25)) ──
    {
      const bx0 = 300;
      const bx1 = 314.4;
      const bz0 = 11.6;
      const bz1 = 25.4;
      const cx = (bx0 + bx1) / 2;
      const cz = (bz0 + bz1) / 2;
      const w = bx1 - bx0;
      const d = bz1 - bz0;
      const by = getTerrainHeight(cx, cz);
      addBox(root, mats.stone, cx, by - 0.4, cz, w + 0.6, 3.0, d + 0.6);
      addBox(root, mats.brick, cx, by + 3.6, cz, w, 7.2, d);
      addBox(root, mats.plasterDim, cx, by + 1.1, cz, w + 0.16, 0.5, d + 0.16);
      addBox(root, mats.concreteDark, cx, by + 7.3, cz, w + 0.8, 0.36, d + 0.8);
      addRoof(root, mats.roofRust, { x: cx, y: by + 7.45, z: cz, w: d, d: w, h: 3.2, ry: Math.PI / 2, side: 0.6, eave: 1.0, gable: mats.brick });
      // okna na elewacji zachodniej (front od peronu)
      for (const wz of [13.6, 16.2, 20.8, 23.4]) {
        addWindowAt(bx0 - 0.1, by + 1.85, wz, 1.4, 2.0, -Math.PI / 2, wz < 17);
        addWindowAt(bx0 - 0.1, by + 5.5, wz, 1.15, 1.5, -Math.PI / 2, wz > 20);
      }
      // wejście (od zachodu, blisko POI)
      addBox(root, mats.woodDark, bx0 - 0.08, by + 1.55, 22.0, 0.18, 2.9, 1.9);
      addBox(root, mats.litDoor, bx0 - 0.14, by + 1.6, 22.0, 0.08, 2.5, 1.5, 0, { cast: false });
      addBox(root, mats.roofTin, bx0 - 0.9, by + 3.55, 21.8, 2.0, 0.16, 4.2);
      for (const pz of [19.9, 23.6]) addBox(root, mats.woodDark, bx0 - 1.7, by + 1.85, pz, 0.14, 3.5, 0.14);
      const dwTex = makeSignTexture(['DWORZEC', 'PRZYPŁAW-WSCHÓD'], { w: 768, h: 224, bg: '#3b3128', fg: '#ecdcb8', border: '#c8a258' });
      addBox(root, mats.woodDark, bx0 - 0.1, by + 4.85, 18.5, 0.16, 1.55, 7.6);
      addSignBoard(root, dwTex, bx0 - 0.19, by + 4.85, 18.5, 1.46, 7.4, -Math.PI / 2, { doubleSided: false });
      // zegar
      addCyl(root, clockMat, bx0 - 0.2, by + 5.6, 22.0, 0.78, 0.78, 0.12, 18, { rz: Math.PI / 2 });
      addTorus(root, mats.brassDim, bx0 - 0.26, by + 5.6, 22.0, 0.8, 0.08, { ry: Math.PI / 2, cast: false });
      addBox(root, mats.iron, bx0 - 0.3, by + 5.82, 22.0, 0.04, 0.5, 0.06, 0, { rz: 0, ry: 0, rx: 0.35, cast: false });
      addBox(root, mats.iron, bx0 - 0.3, by + 5.6, 22.0, 0.04, 0.06, 0.42, 0, { cast: false });
      addHalo(root, glowTex, 0xffb56a, bx0 - 0.8, by + 2.4, 22.0, 3.2, 3.2, 0.42);
      addCollider(bx0 - 0.25, bx1 + 0.25, bz0 - 0.25, bz1 + 0.25);
    }

    // ── latarnie, skrzynie, beczki, wózki ──
    for (const [lx, lz] of [[249.2, 17.2], [243.4, -8.6], [251.6, -14], [235.2, 14.2]] as const) {
      if (isClearArea(lx, lz, 2.4)) addLampPost(lx, lz, { h: 3.9, poleMat: mats.ironPale, halo: 2.8, opacity: 0.56 });
    }
    for (const [cx, cz, r] of [[258.2, 15.6, 0.4], [257.2, 16.4, -0.2], [266.2, 12.4, 0.9], [237.6, 18.6, 0.2], [265.5, 1.8, 0.5]] as const) {
      if (!isClearArea(cx, cz, 2.6)) continue;
      const gy = getTerrainHeight(cx, cz);
      addBox(root, mats.woodMid, cx, gy + 0.34, cz, 0.9, 0.68, 0.8, r);
      addBox(root, mats.woodPale, cx, gy + 0.72, cz, 0.98, 0.1, 0.88, r, { cast: false });
    }
    for (const [bx, bz] of [[255.4, -3.2], [254.6, -4.4], [236.8, 20.6], [271.2, 10.4]] as const) {
      if (!isClearArea(bx, bz, 2.6)) continue;
      const gy = getTerrainHeight(bx, bz);
      addCyl(root, mats.woodMid, bx, gy + 0.52, bz, 0.4, 0.4, 1.04, 9);
      addCyl(root, mats.iron, bx, gy + 0.55, bz, 0.42, 0.42, 0.07, 9, { cast: false });
      addCyl(root, mats.iron, bx, gy + 0.96, bz, 0.42, 0.42, 0.07, 9, { cast: false });
    }

    // ── słupy telegraficzne wzdłuż szosy, grobli do śluzy 1 i traktu na południe ──
    const roadC = corridorIndex()['road_stary_nowy_brzeg'];
    if (roadC) addTelegraphAlong(roadC, { offset: 8.8, spacing: 31, poleH: 7.4, start: 14 });
    const s1 = corridorIndex()['trail_stary_sluice1'];
    if (s1) addTelegraphAlong(s1, { offset: 4.9, spacing: 23, poleH: 6.6, start: 12 });
    const s4 = corridorIndex()['trail_sluice2_salt'];
    if (s4) addTelegraphAlong(s4, { offset: -4.9, spacing: 27, poleH: 6.6, start: 26, end: 300 });
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  6. SOLNE WYROBISKA
  // ═══════════════════════════════════════════════════════════════════════════
  function buildSaltMine(): void {
    // ── osada górnicza przy hubie (-115,290) ──
    const sheds: Array<[number, number, number, THREE.Material, number]> = [
      [-124.5, 295.5, 0.35, mats.roofSlate, 51],
      [-105.5, 298.0, -0.25, mats.roofRust, 52],
      [-121.0, 283.0, 0.85, mats.roofSlate, 53],
    ];
    for (const [x, z, rot, roof, seed] of sheds) {
      if (!isClearArea(x, z, 6.4) || hitsCollider(x, z, 5.0)) continue;
      addHouse({ x, z, w: 6.2, d: 4.2, h: 2.6, rotY: rot, roofH: 1.35, wallMat: mats.woodDark, frameMat: mats.timber, roofMat: roof, floors: 1, litRatio: 0.8, chimney: false, darkDoor: true, seed });
    }
    // sól workowana przy szopach (pale worków)
    for (const [bx, bz] of [[-128.4, 292.4], [-127.6, 292.6], [-103.0, 294.6], [-118.2, 285.6]] as const) {
      if (!isClearArea(bx, bz, 2.4)) continue;
      const gy = getTerrainHeight(bx, bz);
      addBox(root, mats.salt, bx, gy + 0.26, bz, 0.8, 0.5, 0.55, 0.4);
      addBox(root, mats.saltBlue, bx + 0.1, gy + 0.7, bz - 0.05, 0.72, 0.42, 0.5, 0.52, { cast: false });
    }

    // ── szyb windowy: wieża wyciągowa (landmark, ok. 9 km widoczna? — 13 m) ──
    {
      const hx = -150.5;
      const hz = 322.5;
      const hy = getTerrainHeight(hx, hz);
      const g = new THREE.Group();
      g.position.set(hx, hy, hz);
      g.rotation.y = 0.5;
      root.add(g);
      addBox(g, mats.concrete, 0, 0.0, 0, 7.6, 1.6, 7.6);
      addBox(g, mats.stoneDark, 0, 0.75, 0, 4.4, 0.3, 4.4);
      addBox(g, mats.glassDark, 0, 0.92, 0, 3.4, 0.14, 3.4, 0, { cast: false });
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
        addBox(g, mats.timber, sx * 2.25, 6.2, sz * 2.25, 0.36, 10.6, 0.36, 0, { rx: -sz * 0.085, rz: sx * 0.085 });
      }
      for (const y of [3.6, 7.0, 10.4]) {
        for (const s of [-1, 1]) {
          addBox(g, mats.timber, 0, y, s * 2.3, 4.9, 0.24, 0.24, 0, { cast: false });
          addBox(g, mats.timber, s * 2.3, y, 0, 0.24, 0.24, 4.9, 0, { cast: false });
        }
      }
      // zastrzały ukośne
      for (const s of [-1, 1]) {
        addBox(g, mats.timber, 0, 5.3, s * 2.3, 0.16, 5.4, 0.16, 0, { rz: 0.72, rx: 0, cast: false });
        addBox(g, mats.timber, 0, 5.3, s * 2.3, 0.16, 5.4, 0.16, 0, { rz: -0.72, cast: false });
      }
      addBox(g, mats.timber, 0, 11.3, 0, 5.6, 0.32, 5.6);
      // wieżyczka maszyny wyciągowej
      addBox(g, mats.hullRust, 0, 12.6, -0.9, 2.8, 2.2, 2.6);
      addBox(g, mats.roofTin, 0, 13.82, -0.9, 3.2, 0.18, 3.0, 0, { rx: 0.08 });
      // koło linowe
      addCyl(g, mats.brassDim, 0, 13.3, 1.5, 2.0, 2.0, 0.28, 20, { rz: Math.PI / 2 });
      addTorus(g, mats.iron, 0, 13.3, 1.5, 1.95, 0.12, { ry: Math.PI / 2 });
      addCyl(g, mats.iron, 0, 13.3, 1.5, 0.42, 0.42, 0.5, 10, { rz: Math.PI / 2 });
      for (const a of [0, 0.785, 1.57, 2.356]) addBox(g, mats.iron, 0, 13.3, 1.5, 0.1, 3.75, 0.14, 0, { rx: a, cast: false });
      for (const sx of [-1.5, 1.5]) addBox(g, mats.timber, sx, 12.3, 1.5, 0.22, 2.4, 0.22, 0, { rz: -sx * 0.12 });
      // lina i kubeł
      addBox(g, mats.iron, 0, 7.3, 1.5, 0.055, 12.0, 0.055, 0, { cast: false });
      addCyl(g, mats.iron, 0, 1.75, 1.5, 0.42, 0.5, 0.8, 9);
      addSphere(g, mats.brassDim, 0, 13.3, 1.5, 0.2);
      addColliderCarved(hx - 4.1, hx + 4.1, hz - 4.1, hz + 4.1);
    }

    // ── kołowroty / żurawie szybowe ──
    for (const [dx, dz, ry] of [[-82, 280, 0.4], [-148, 282, -0.6]] as const) {
      if (!isClearArea(dx, dz, 5.0) || hitsCollider(dx, dz, 3.0)) continue;
      const gy = getTerrainHeight(dx, dz);
      const g = new THREE.Group();
      g.position.set(dx, gy, dz);
      g.rotation.y = ry;
      root.add(g);
      addBox(g, mats.timber, -1.25, 2.55, 0, 0.24, 5.3, 0.24, 0, { rz: 0.27 });
      addBox(g, mats.timber, 1.25, 2.55, 0, 0.24, 5.3, 0.24, 0, { rz: -0.27 });
      addBox(g, mats.timber, 0, 2.55, 1.0, 0.22, 5.2, 0.22, 0, { rx: -0.33 });
      addBox(g, mats.timber, 0, 5.05, 0.1, 3.9, 0.26, 0.26);
      addCyl(g, mats.woodMid, 0, 3.5, 0.45, 0.42, 0.42, 1.1, 10, { rz: Math.PI / 2 });
      addCyl(g, mats.brassDim, 1.9, 5.05, 0.1, 0.32, 0.32, 0.2, 10, { rz: Math.PI / 2 });
      addBox(g, mats.iron, 1.9, 3.3, 0.1, 0.05, 3.6, 0.05, 0, { cast: false });
      addCyl(g, mats.iron, 1.9, 1.25, 0.1, 0.3, 0.36, 0.6, 8);
      addBox(g, mats.iron, -1.35, 3.5, 0.45, 0.09, 1.3, 0.09, 0, { rz: 0.85, cast: false });
      addCollider(dx - 2.4, dx + 2.4, dz - 2.4, dz + 2.4);
    }

    // ── wagonik na boku (przy POI (-170,270)) i resztki torowiska ──
    if (isClearArea(-176.2, 265.2, 4.8)) {
      const gy = getTerrainHeight(-176.2, 265.2);
      const ang = 0.7;
      for (const side of [-0.5, 0.5]) {
        addBox(root, mats.iron, -176.2 + Math.cos(ang) * side, gy + 0.12, 265.2 - Math.sin(ang) * side, 0.1, 0.14, 6.2, ang);
      }
      for (let i = 0; i < 6; i++) {
        addBox(root, mats.woodDark, -176.2 + Math.sin(ang) * (i * 0.95 - 2.4), gy + 0.07, 265.2 + Math.cos(ang) * (i * 0.95 - 2.4), 1.5, 0.1, 0.22, ang, { cast: false });
      }
      const cart = new THREE.Group();
      cart.position.set(-175.4, gy + 0.72, 265.9);
      cart.rotation.set(0.35, ang + 0.3, 1.02, 'YXZ');
      root.add(cart);
      addBox(cart, mats.rustDark, 0, 0, 0, 1.05, 0.72, 1.55);
      addBox(cart, mats.iron, 0, 0.26, 0, 1.18, 0.1, 1.68);
      addBox(cart, mats.rust, 0, -0.1, 1.0, 1.05, 0.5, 0.08, 0, { rx: 0.6, cast: false });
      for (const wz of [-0.45, 0.45]) addCyl(cart, mats.iron, 0.62, -0.5, wz, 0.25, 0.25, 0.12, 10, { rz: Math.PI / 2 });
      for (const wz of [-0.45, 0.45]) addCyl(cart, mats.iron, -0.62, -0.5, wz, 0.25, 0.25, 0.12, 10, { rz: Math.PI / 2 });
      // rozsypana sól
      addSphere(root, mats.salt, -173.8, gy + 0.2, 266.4, 0.9, 1.2, 0.42, 0.9);
      addSphere(root, mats.saltBlue, -172.6, gy + 0.12, 266.9, 0.55, 1.2, 0.4, 1.0);
    }

    // ── latarnie w osadzie ──
    for (const [lx, lz] of [[-111, 288.4], [-118.6, 293.2], [-104.2, 283.6], [-124.4, 290.2]] as const) {
      if (isClearArea(lx, lz, 2.4) && !hitsCollider(lx, lz, 1.2)) addLampPost(lx, lz, { h: 3.3, opacity: 0.58, halo: 2.8 });
    }
    addPointLight(-112.5, getTerrainHeight(-112.5, 289) + 3.1, 289, 0xffb866, 24, 22);

    // ── tablica kopalni przy trakcie ──
    {
      const sx = -104.6;
      const sz = 271.6;
      if (isClearArea(sx, sz, 2.6)) {
        const sy = getTerrainHeight(sx, sz);
        const g = new THREE.Group();
        g.position.set(sx, sy, sz);
        g.rotation.y = 0.55;
        root.add(g);
        for (const px of [-1.55, 1.55]) addBox(g, mats.woodDark, px, 1.2, -0.08, 0.16, 2.4, 0.16);
        const tex = makeSignTexture(['KOPALNIA SOLI', '"SŁONA"'], { w: 768, h: 224, bg: '#3b3128', fg: '#ecdcb8', border: '#c8a258' });
        addBox(g, mats.woodDark, 0, 1.95, -0.05, 3.7, 1.15, 0.14);
        addSignBoard(g, tex, 0, 1.95, 0.04, 3.6, 1.06, 0);
      }
    }
    // pordzewiałe szyny górnicze wiodące ku wyrobiskom
    for (const [rx, rz, ry] of [[-92, 276, 0.5], [-96, 272.5, 0.45], [-131.5, 278.5, -0.4], [-136, 275.5, -0.5]] as const) {
      if (!isClearArea(rx, rz, 2.2)) continue;
      const gy = getTerrainHeight(rx, rz);
      const g = new THREE.Group();
      g.position.set(rx, gy, rz);
      g.rotation.y = ry;
      root.add(g);
      addBox(g, mats.iron, 0.5, 0.12, 0, 0.09, 0.12, 6.4);
      addBox(g, mats.iron, -0.5, 0.12, 0, 0.09, 0.12, 6.4);
      for (let i = 0; i < 5; i++) addBox(g, mats.woodDark, 0, 0.05 + 0, i * 1.35 - 2.7, 1.45, 0.1, 0.2, 0, { cast: false });
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  7. CMENTARZYSKO BAREK I LATARNIA RZECZNA
  // ═══════════════════════════════════════════════════════════════════════════
  function buildBargeyard(): void {
    // ── Latarnia Rzeczna na cyplu (258,246) ──
    {
      const lx = 250;
      const lz = 236;
      const ly = getTerrainHeight(lx, lz);
      const g = new THREE.Group();
      g.position.set(lx, ly, lz);
      root.add(g);
      const redMat = mats.plasterRed;
      addBox(g, mats.stone, 0, -0.4, 0, 5.6, 3.4, 5.6);
      addCyl(g, mats.plaster, 0, 1.3 + 7.6, 0, 2.3, 1.58, 15.2, 16);
      addCyl(g, redMat, 0, 8.3, 0, 2.02, 1.86, 2.8, 16);
      addCyl(g, mats.concreteDark, 0, 16.62, 0, 2.42, 2.42, 0.28, 16);
      addTorus(g, mats.iron, 0, 17.42, 0, 2.28, 0.055, { rx: Math.PI / 2 });
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        addCyl(g, mats.iron, Math.sin(a) * 2.28, 17.05, Math.cos(a) * 2.28, 0.045, 0.045, 0.85, 5, { cast: false });
      }
      addCyl(g, mats.iron, 0, 17.02, 0, 1.36, 1.36, 0.72, 12);
      addCyl(g, mats.glowAmber, 0, 18.2, 0, 1.18, 1.18, 1.55, 12, { cast: false });
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        addBox(g, mats.iron, Math.sin(a) * 1.2, 18.2, Math.cos(a) * 1.2, 0.09, 1.6, 0.09, a, { cast: false });
      }
      addCyl(g, mats.roofCopper, 0, 19.15 + 0.92, 0, 1.78, 0.08, 1.85, 12);
      addCyl(g, mats.brass, 0, 20.95, 0, 0.07, 0.03, 1.3, 5);
      addSphere(g, mats.brass, 0, 20.85, 0, 0.17);
      // drzwi
      addBox(g, mats.plaster, 0, 1.4, 2.3, 2.1, 3.1, 1.2);
      addRoof(g, mats.roofCopper, { y: 2.95, z: 2.35, w: 1.3, d: 2.1, h: 0.75, ry: Math.PI / 2, side: 0.2, eave: 0.22, sag: 0, gable: mats.plaster, gutter: false, rafters: false });
      addDoor(g, 0, 0.2, 2.9, 1.15, 2.2, { lit: true, steps: 2 });
      const doorHalo = addHalo(g, glowTex, 0xffbe76, 0, 2.0, 3.5, 2.6, 2.6, 0.42);
      flickers.push({ mat: doorHalo.material as THREE.SpriteMaterial, base: 0.42, amp: 0.07, speed: 2.9, phase: 0.8 });
      const lampHalo = addHalo(g, glowTex, 0xffd28a, 0, 18.2, 0, 8.5, 8.5, 0.5);
      flickers.push({ mat: lampHalo.material as THREE.SpriteMaterial, base: 0.5, amp: 0.05, speed: 1.6, phase: 0.3 });
      // obracający się snop
      const beamHolder = new THREE.Group();
      beamHolder.position.set(0, 18.2, 0);
      g.add(beamHolder);
      beamHolder.userData.dynamic = true;
      for (const dir of [0, Math.PI]) {
        const beam = makeBeam(3.4, 58, 0.75);
        beam.rotation.y = dir;
        beamHolder.add(beam);
      }
      beams.push({ obj: beamHolder, mode: 'spin', speed: 0.42, amp: 0, phase: 0, baseRot: 0 });
      addPointLight(lx, ly + 2.7, lz + 3.5, 0xffb56a, 22, 19);
      addColliderCarved(lx - 2.9, lx + 2.9, lz - 2.9, lz + 2.9);
    }
    // domek latarnika
    if (isClearArea(265, 250.6, 5.0) && !hitsCollider(265, 250.6, 4.0)) {
      addHouse({ x: 265, z: 250.6, w: 5.2, d: 4.2, h: 2.6, rotY: 0.22, roofH: 1.5, wallMat: mats.plaster, frameMat: mats.woodDark, roofMat: mats.roofSlate, floors: 1, litRatio: 0.95, chimney: true, darkDoor: true, seed: 77 });
    }

    // ── dźwig portowy ──
    if (isClearArea(203, 223, 4.6) && !hitsCollider(203, 223, 3.2)) {
      const cy = getTerrainHeight(203, 223);
      const g = new THREE.Group();
      g.position.set(203, cy, 223);
      g.rotation.y = 0.72;
      root.add(g);
      addBox(g, mats.concrete, 0, 0.25, 0, 5.2, 1.5, 5.2);
      addCyl(g, mats.iron, 0, 2.2, 0, 1.15, 0.85, 2.4, 8);
      addBox(g, mats.rust, 0, 3.95, 0, 3.0, 2.4, 3.0);
      addBox(g, mats.woodDark, 0, 5.25, 0, 3.4, 0.22, 3.4);
      addBox(g, mats.glassDark, 0, 4.3, 1.52, 1.8, 0.8, 0.08, 0, { cast: false });
      const halo = addHalo(g, glowTex, 0xffd08a, 0, 4.4, 1.8, 2.4, 2.4, 0.42);
      flickers.push({ mat: halo.material as THREE.SpriteMaterial, base: 0.42, amp: 0.08, speed: 2.6, phase: 0.9 });
      const boom = new THREE.Group();
      boom.position.set(0, 4.7, 0.6);
      boom.rotation.x = -0.62;
      g.add(boom);
      for (const [bx, by] of [[-0.36, -0.36], [0.36, -0.36], [-0.36, 0.36], [0.36, 0.36]] as const) {
        addBox(boom, mats.timber, bx, by, 7.6, 0.15, 0.15, 15.4);
      }
      for (let i = 0; i < 6; i++) {
        addBox(boom, mats.timber, 0, 0, 2.2 + i * 2.3, 0.86, 0.1, 0.1, 0, { rz: i % 2 ? 0.74 : -0.74, cast: false });
        addBox(boom, mats.timber, 0, 0.36, 2.2 + i * 2.3, 0.9, 0.1, 0.1, 0, { rz: i % 2 ? 0.74 : -0.74, cast: false });
      }
      // liny nośne od wierzchołka do kabiny
      addBox(g, mats.iron, 0, 9.2, -1.4, 0.07, 0.07, 13.4, 0, { rx: -0.34, cast: false });
      addBox(g, mats.iron, 0, 9.2, -1.4, 0.07, 0.07, 13.4, 0, { rx: -0.34, cast: false });
      // lina pionowa i hak z ładunkiem
      addBox(g, mats.iron, 0, 8.15, 13.0, 0.06, 10.7, 0.06, 0, { cast: false });
      addTorus(g, mats.iron, 0, 2.6, 13.0, 0.32, 0.07, { cast: false });
      addBox(g, mats.woodMid, 0, 1.95, 13.0, 1.25, 0.82, 1.05, 0.2);
      addBox(g, mats.woodPale, 0, 2.4, 13.0, 1.3, 0.1, 1.1, 0.2, { cast: false });
      addBox(g, mats.stoneDark, -1.1, 4.9, -1.1, 1.3, 1.0, 1.3);
      addCollider(200.25, 205.75, 220.25, 225.75);
    }

    // ── wraki barek na mieliźnie ──
    const barges: Array<[number, number, number, number, number, number, boolean, THREE.Material?]> = [
      // x, z, ry, len, wid, roll, cabin, mat
      [228, 264, 0.7, 13.5, 4.2, 0.2, true, mats.hullRust],
      [291, 221, -0.45, 11.5, 3.8, -0.1, false, mats.hull],
      [203, 252, 1.15, 10.5, 3.6, 0.3, false, mats.hull],
      [269, 289, 0.25, 12.5, 4.0, 0.08, true, mats.hullRust],
      [239, 281, -0.85, 9.5, 3.4, -0.28, false, mats.hullRust],
    ];
    for (const [bx, bz, ry, len, wid, roll, cabin, mat] of barges) {
      if (!isClearArea(bx, bz, 6.2)) continue;
      addBargeHull(bx, bz, { ry, len, wid, roll, sink: 0.55, cabin, mat: mat ?? mats.hullRust, collider: true });
    }
    // małe łodzie w soli
    const stuckBoats: Array<[number, number, number]> = [[244, 252, 1.2], [272, 255, -0.4], [236, 250.5, 2.4], [260, 270, 0.8]];
    for (const [bx, bz, ry] of stuckBoats) {
      if (!isClearArea(bx, bz, 2.8)) continue;
      const b = addRowboat(bx, bz, { ry, float: false, noFloat: true, hullMat: mats.hullRust });
      b.rotation.z = 0.16;
    }

    // ── pomost cumowniczy (płaski na mule) + słupki ──
    for (let i = 0; i < 5; i++) {
      const t = i / 4;
      const px = lerp(292, 305, t);
      const pz = lerp(278.5, 288.5, t);
      const gy = getTerrainHeight(px, pz);
      addBox(root, i % 2 ? mats.woodPale : mats.woodMid, px, gy + 0.1, pz, 2.3, 0.14, 2.5, 0.67, { cast: false });
    }
    const moor = (x: number, z: number, hgt = 1.5) => {
      const gy = getTerrainHeight(x, z);
      pushInstance(inst.mooring, x, gy + hgt * 0.5 - 0.3, z, 0.13, hgt, 0.13, 0, (hashInt(Math.round(x * 3), Math.round(z * 3), 13) - 0.5) * 0.24, (hashInt(Math.round(x * 5), Math.round(z * 2), 17) - 0.5) * 0.24);
    };
    // paliska wokół cypla
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + 0.2;
      const r = 26.5 + (i % 3) * 2.2;
      moor(258 + Math.sin(a) * r, 246 + Math.cos(a) * r, 1.3 + (i % 2) * 0.3);
    }
    // stary pomost – dwie linie pali wchodzące w muł
    for (let i = 0; i < 7; i++) {
      for (const s of [-1, 1]) moor(268 + i * 2.1 + s * 0.9, 255 + i * 1.5 - s * 0.7, 1.5);
    }
    for (let i = 0; i < 5; i++) {
      for (const s of [-1, 1]) moor(293 + i * 2.8 + s * 0.95, 278 + i * 2.4 - s * 0.8, 1.1);
    }
    // latarnie portowe
    for (const [lx, lz] of [[256.4, 253.2], [270.5, 242.8], [299.5, 281.2]] as const) {
      if (isClearArea(lx, lz, 2.4) && !hitsCollider(lx, lz, 1.0)) addLampPost(lx, lz, { h: 3.8, poleMat: mats.ironPale, opacity: 0.55, halo: 2.9 });
    }
    // sieci i skrzynie na cyplu
    for (const [sx, sz, ry] of [[262.6, 245.2, 0.3], [254.2, 247.8, -0.5]] as const) {
      if (isClearArea(sx, sz, 2.4) && !hitsCollider(sx, sz, 1.4)) {
        const gy = getTerrainHeight(sx, sz);
        addBox(root, mats.woodMid, sx, gy + 0.36, sz, 1.3, 0.72, 0.95, ry);
        addBox(root, mats.rope, sx, gy + 0.8, sz, 1.1, 0.16, 0.8, ry + 0.4, { cast: false });
        addCyl(root, mats.woodDark, sx + 0.9, gy + 0.3, sz - 0.4, 0.3, 0.3, 0.9, 8, { rz: Math.PI / 2 });
      }
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  8. DNO RZEKI — Monolit Paktu, iglica kościoła, wraki
  // ═══════════════════════════════════════════════════════════════════════════
  function buildRiverbed(): void {
    // ── Monolit Paktu z 1947 r. ──
    {
      const mx = MONOLITH_POS.x;
      const mz = MONOLITH_POS.z;
      const my = getTerrainHeight(mx, mz);
      const g = new THREE.Group();
      g.position.set(mx, my, mz);
      root.add(g);
      const stoneMat = worldMaterial(new THREE.MeshStandardMaterial({ color: 0x6b655c, map: tex.stone.map, bumpMap: tex.stone.orm, bumpScale: 6, roughness: 0.8, emissive: 0x0b0a08 }), tex.stone.tile);
      const glowMat = worldMaterial(new THREE.MeshBasicMaterial({ color: 0xffc66e }));
      const greenMat = worldMaterial(new THREE.MeshBasicMaterial({ color: 0x9cc48b }));
      addBox(g, mats.stoneDark, 0, 0.25, 0, 5.2, 0.9, 3.6, 0.35);
      addBox(g, stoneMat, 0.1, 4.35, 0, 2.55, 8.7, 1.55, 0.35, { rz: 0.045, rx: -0.03 });
      addBox(g, stoneMat, 0.28, 9.25, 0, 1.75, 1.7, 1.25, 0.42, { rz: 0.08, rx: -0.04 });
      // solne narośla
      addBox(g, mats.salt, -0.75, 2.1, 0.42, 0.9, 0.7, 0.55, 0.35, { rz: -0.15, rx: 0.2 });
      addBox(g, mats.saltBlue, 0.62, 6.9, -0.32, 0.8, 0.5, 0.5, 0.42, { rz: 0.2 });
      addBox(g, mats.salt, -0.4, 8.0, 0.3, 0.55, 0.85, 0.45, 0.4);
      // świecące linie paktu (na przedniej ścianie)
      const zf = 0.86;
      const lines: Array<[number, number, number, number]> = [
        [0.05, 5.9, 1.15, 0.09], [-0.18, 5.2, 0.11, 1.25], [0.22, 4.55, 0.1, 0.8],
        [0.15, 3.6, 0.95, 0.09], [-0.25, 2.9, 0.1, 0.95], [0.1, 2.25, 0.75, 0.09],
      ];
      for (const [lx, ly, lw, lh] of lines) addBox(g, glowMat, lx, ly, zf, lw, lh, 0.06, 0.35, { cast: false });
      addTorus(g, glowMat, 0.05, 6.55, zf + 0.02, 0.42, 0.055, { ry: 0.35, cast: false });
      addBox(g, greenMat, 0.05, 7.65, zf - 0.06, 0.55, 0.08, 0.05, 0.38, { cast: false });
      addBox(g, glowMat, 0.05, 7.45, zf - 0.02, 0.3, 0.075, 0.05, 0.38, { cast: false });
      // złote/brązowe okucia z monetami
      for (let i = 0; i < 5; i++) addCyl(g, mats.brass, -1.0 + i * 0.5, 1.05, 0.55 - i * 0.16, 0.11, 0.11, 0.05, 8, { rx: Math.PI / 2, cast: false });
      // kamienie wokół
      for (let i = 0; i < 6; i++) {
        const a = 0.4 + i * 1.07;
        const rr = 4.4 + (i % 2) * 0.7;
        addBox(g, mats.stoneDark, Math.sin(a) * rr, 0.8, Math.cos(a) * rr, 0.62, 2.1 + (i % 3) * 0.4, 0.5, a, { rz: (i % 2 ? 0.1 : -0.12) });
      }
      const haloA = addHalo(g, glowTex, 0xffc27a, 0.1, 5.6, 0.9, 7.5, 9.5, 0.4);
      flickers.push({ mat: haloA.material as THREE.SpriteMaterial, base: 0.4, amp: 0.08, speed: 1.5, phase: 0.2 });
      const haloB = addHalo(g, glowTex, 0x9cc48b, 0.1, 1.8, 0.6, 7.0, 3.6, 0.3);
      flickers.push({ mat: haloB.material as THREE.SpriteMaterial, base: 0.3, amp: 0.09, speed: 1.1, phase: 1.6 });
      addPointLight(mx, my + 3.3, mz + 1.6, 0xffc27a, 24, 26);
      addCollider(mx - 1.65, mx + 1.85, mz - 1.05, mz + 1.05);
      // kryształy solne wokół monolitu (dodatkowe, poza globalnym scatterem)
      for (let i = 0; i < 10; i++) {
        const a = i * 0.63 + 0.2;
        const rr = 3.2 + (i % 4) * 0.9;
        const cx = mx + Math.sin(a) * rr;
        const cz = mz + Math.cos(a) * rr;
        const gy = getTerrainHeight(cx, cz);
        const s = 0.45 + (i % 3) * 0.28;
        pushInstance(crystalLists[i % 2], cx, gy + s * 0.6, cz, s * 1.3, s * 1.5, s * 1.3, a * 1.7, 0.12, 0.14, new THREE.Color(0xd6d9cf).multiplyScalar(0.92 + (i % 3) * 0.05));
      }
    }

    // ── zatopiona iglica kościoła ──
    {
      const sx = 38;
      const sz = 112;
      const sy = getTerrainHeight(sx, sz);
      const g = new THREE.Group();
      g.position.set(sx, sy, sz);
      root.add(g);
      const relic = new THREE.Group();
      relic.rotation.set(-0.035, 0.2, 0.065);
      g.add(relic);
      addBox(relic, mats.stoneDark, 0, 0.35, 0, 7.6, 1.3, 7.2);
      addBox(relic, mats.stone, 0, 1.2, 0, 6.4, 0.9, 6.0);
      addBox(relic, mats.plasterDim, 0, 6.4, 0, 6.1, 9.6, 5.7);
      addBox(relic, mats.stone, 0, 11.35, 0, 6.7, 0.42, 6.3);
      // otwory po oknach
      for (const rz of [2.86, -2.86]) {
        for (const ox of [-1.5, 1.5]) addBox(relic, mats.glassDark, ox, 8.4, rz, 1.05, 3.4, 0.14, 0, { rx: 0.5, cast: false });
      }
      for (const ox of [3.06, -3.06]) addBox(relic, mats.glassDark, ox, 8.4, 0, 0.14, 3.4, 1.25, 0, { cast: false });
      // przełamana attyka
      addBox(relic, mats.stone, -2.0, 12.0, 0.8, 2.4, 0.9, 4.0, 0.2, { rz: 0.12 });
      // iglica
      addCyl(relic, mats.roofCopper, 0, 11.6 + 6.2, 0, 3.55, 0.06, 12.4, 8);
      addCyl(relic, mats.brassDim, 0, 24.0, 0, 0.07, 0.04, 1.9, 5);
      addBox(relic, mats.iron, 0, 24.6, 0, 1.25, 0.13, 0.13);
      addBox(relic, mats.iron, 0, 24.9, 0, 0.13, 1.8, 0.13);
      // portal: ciepłe światło spod wody, stopnie z płyt nagrobnych
      addBox(relic, mats.stone, 0, 3.15, 2.9, 2.5, 3.3, 0.5);
      addDoor(relic, 0, 1.6, 3.16, 1.4, 2.7, { lit: true, steps: 0 });
      addBox(g, mats.stone, 0.6, 0.72, 3.75, 2.8, 0.5, 0.9, 0.2, { cast: false });
      addBox(g, mats.stone, 0.7, 0.28, 4.35, 3.2, 0.5, 0.9, 0.2, { cast: false });
      addHalo(g, glowTex, 0xffbe76, 0.6, 2.9, 4.0, 3.2, 3.6, 0.36);
      addPointLight(sx + 0.7, sy + 2.9, sz + 4.6, 0xffb870, 24, 19);
      // belki, gruz
      addBox(g, mats.timber, 3.6, 1.4, 2.2, 0.35, 0.35, 7.2, 0.9, { rz: 0.4, rx: 0.2 });
      addBox(g, mats.timber, -3.4, 1.0, -2.6, 0.3, 0.3, 5.4, -0.6, { rz: -0.25, rx: 0.15 });
      addBox(g, mats.stone, 4.3, 0.7, -1.6, 1.8, 1.2, 1.5, 0.4, { rz: 0.2 });
      addBox(g, mats.stone, -4.1, 0.6, 2.4, 1.4, 1.0, 1.2, -0.3, { rz: -0.2 });
      // ślad świecy w oknie
      addBox(g, mats.glowWarm, -1.5, 8.1, 2.95, 0.2, 0.34, 0.08, 0, { cast: false });
      const halo = addHalo(g, glowTex, 0xffb56a, -1.5, 8.1, 3.3, 2.3, 2.3, 0.42);
      flickers.push({ mat: halo.material as THREE.SpriteMaterial, base: 0.42, amp: 0.12, speed: 3.4, phase: 0.7 });
      addColliderCarved(sx - 4.3, sx + 4.3, sz - 4.1, sz + 4.1);
    }

    // ── wrak promu ──
    if (isClearArea(69.4, 101.2, 4.8)) addBargeHull(69.4, 101.2, { ry: 0.62, len: 12.0, wid: 5.0, roll: 0.22, sink: 0.5, mat: mats.hullRust, cabin: true, collider: true });

    // ── małe wraki łodzi w soli ──
    const tinyWrecks: Array<[number, number, number]> = [[48, 62, 0.8], [-8, 88, 2.2], [78, 119, -0.6], [32, 92, 1.9], [-2, 128, 0.4]];
    for (const [bx, bz, ry] of tinyWrecks) {
      if (!isClearArea(bx, bz, 2.6)) continue;
      const b = addRowboat(bx, bz, { ry, float: false, noFloat: true, hullMat: bx > 0 ? mats.hullRust : mats.hull });
      b.rotation.z = (hashInt(Math.round(bx), Math.round(bz), 23) - 0.5) * 0.7;
    }

    // ── słupy/pale dawnych pomostów na dnie ──
    for (let i = 0; i < 12; i++) {
      const px = 8 + i * 3.4 + (i % 2) * 0.8;
      const pz = 136 - i * 1.6;
      if (!isClearArea(px, pz, 2.2)) continue;
      const gy = getTerrainHeight(px, pz);
      pushInstance(inst.mooring, px, gy + 0.45, pz, 0.14, 1.7, 0.14, 0, (hashInt(i, 3, 5) - 0.5) * 0.3, (hashInt(i, 7, 9) - 0.5) * 0.3);
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  MARKERY INTERAKCJI: artefakty, echa, POI, śluzy, NPC, drzwi, PKS
  // ═══════════════════════════════════════════════════════════════════════════
  function addArtifactObject(obj: THREE.Group, type: ArtifactDef['visualType']): void {
    switch (type) {
      case 'lantern': {
        addCyl(obj, mats.iron, 0, 0.04, 0, 0.2, 0.24, 0.06, 8);
        addCyl(obj, mats.glowWarm, 0, 0.22, 0, 0.13, 0.15, 0.3, 8, { cast: false });
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * Math.PI * 2 + 0.4;
          addBox(obj, mats.brass, Math.sin(a) * 0.17, 0.22, Math.cos(a) * 0.17, 0.035, 0.32, 0.035, a, { cast: false });
        }
        addCyl(obj, mats.brass, 0, 0.42, 0, 0.2, 0.1, 0.1, 8);
        addTorus(obj, mats.brass, 0, 0.53, 0, 0.11, 0.022, { cast: false });
        break;
      }
      case 'box': {
        addBox(obj, mats.woodMid, 0, 0.22, 0, 0.62, 0.4, 0.44);
        addBox(obj, mats.woodDark, 0, 0.46, 0, 0.66, 0.1, 0.47);
        for (const bx of [-0.18, 0.18]) addBox(obj, mats.brassDim, bx, 0.3, 0, 0.07, 0.46, 0.48, 0, { cast: false });
        addBox(obj, mats.brass, 0, 0.34, 0.24, 0.1, 0.13, 0.05, 0, { cast: false });
        break;
      }
      case 'tape': {
        addBox(obj, mats.iron, 0, 0.16, 0, 0.6, 0.3, 0.42);
        for (const bx of [-0.16, 0.16]) {
          addCyl(obj, mats.brass, bx, 0.43, 0, 0.15, 0.15, 0.09, 12, { rx: Math.PI / 2 });
          addCyl(obj, mats.iron, bx, 0.43, 0.04, 0.05, 0.05, 0.11, 8, { rx: Math.PI / 2, cast: false });
        }
        addBox(obj, mats.woodDark, 0, 0.12, 0.225, 0.32, 0.08, 0.04, 0, { cast: false });
        break;
      }
      case 'document': {
        addBox(obj, mats.woodDark, 0, 0.05, 0, 0.38, 0.1, 0.32);
        addBox(obj, mats.woodDark, 0, 0.27, 0, 0.58, 0.05, 0.44, 0, { rx: -0.55 });
        addBox(obj, mats.paper, 0, 0.32, 0.03, 0.5, 0.022, 0.38, 0, { rx: -0.55, cast: false });
        addBox(obj, mats.iron, 0.2, 0.32, 0.05, 0.05, 0.05, 0.12, 0, { rx: -0.55, cast: false });
        break;
      }
      case 'relic': {
        addCyl(obj, mats.woodDark, 0, 0.06, 0, 0.26, 0.24, 0.12, 8);
        addCyl(obj, mats.saltBlue, 0, 0.38, 0, 0.16, 0.035, 0.62, 6, { rz: 0.14, rx: 0.06 });
        addCyl(obj, mats.salt, -0.14, 0.28, 0.06, 0.1, 0.03, 0.4, 6, { rz: -0.3 });
        addTorus(obj, mats.brass, 0.02, 0.14, 0, 0.2, 0.035, { rx: Math.PI / 2, cast: false });
        break;
      }
      case 'key': {
        addBox(obj, mats.woodDark, 0, 0.07, 0, 0.22, 0.14, 0.22);
        addCyl(obj, mats.brass, 0, 0.34, 0, 0.045, 0.045, 0.52, 7);
        addTorus(obj, mats.brass, 0, 0.64, 0, 0.1, 0.035);
        addBox(obj, mats.brass, 0.09, 0.18, 0, 0.13, 0.06, 0.05, 0, { cast: false });
        addBox(obj, mats.brass, 0.09, 0.26, 0, 0.13, 0.06, 0.05, 0, { cast: false });
        break;
      }
    }
  }

  for (const def of extArtifacts) {
    const gy = getTerrainHeight(def.x, def.z);
    const g = new THREE.Group();
    g.position.set(def.x, gy, def.z);
    root.add(g);
    addCyl(g, mats.stone, 0, 0.1, 0, 0.62, 0.56, 0.2, 8);
    addCyl(g, mats.stoneDark, 0, 0.22, 0, 0.44, 0.42, 0.08, 8, { cast: false });
    const obj = new THREE.Group();
    obj.userData.dynamic = true;
    obj.position.y = 0.3;
    g.add(obj);
    addArtifactObject(obj, def.visualType);
    const halo = addHalo(obj, glowTex, 0xffc074, 0, 0.38, 0, 2.0, 2.0, 0.5);
    artMarkers.push({
      id: def.id,
      obj,
      haloMat: halo.material as THREE.SpriteMaterial,
      halo,
      x: def.x,
      z: def.z,
      phase: hashInt(Math.round(def.x * 3), Math.round(def.z * 5), 61) * 6.28,
      boost: 0,
    });
  }

  for (const def of extEchoes) {
    const gy = getTerrainHeight(def.x, def.z);
    const g = new THREE.Group();
    g.position.set(def.x, gy, def.z);
    root.add(g);
    addBox(g, mats.stoneDark, 0, 0.1, 0, 0.66, 0.26, 0.66, 0.3);
    addCyl(g, mats.iron, 0, 1.05, 0, 0.07, 0.045, 2.0, 6, { rz: 0.09, rx: 0.05 });
    addBox(g, mats.iron, 0.3, 2.08, 0.06, 0.64, 0.06, 0.06, 0, { rz: -0.26 });
    const chime = new THREE.Group();
    chime.position.set(0.56, 2.0, 0.06);
    chime.userData.dynamic = true;
    g.add(chime);
    addBox(chime, mats.iron, 0, -0.14, 0, 0.025, 0.28, 0.025, 0, { cast: false });
    addCyl(chime, mats.brass, 0, -0.42, 0, 0.16, 0.07, 0.3, 8);
    addSphere(chime, mats.brassDim, 0, -0.62, 0, 0.06);
    const halo = addHalo(g, glowTex, 0x86b87f, 0.34, 1.6, 0.1, 2.2, 2.2, 0.3);
    const wisp = addHalo(g, glowTex, 0x9cc991, 0.26, 1.95, 0.1, 0.9, 3.4, 0.14);
    echoMarkers.push({
      id: def.id,
      haloMat: halo.material as THREE.SpriteMaterial,
      wispMat: wisp.material as THREE.SpriteMaterial,
      halo,
      wisp,
      chime,
      x: def.x,
      z: def.z,
      phase: hashInt(Math.round(def.x * 7), Math.round(def.z * 3), 67) * 6.28,
      boost: 0,
    });
  }

  for (const def of extPois) {
    const gy = getTerrainHeight(def.x, def.z);
    const rot = (hashInt(Math.round(def.x * 5), Math.round(def.z * 3), 73) - 0.5) * 1.1;
    if (def.category === 'shrine') {
      addShrine(def.x, def.z, { rot, wood: hashInt(Math.round(def.x), Math.round(def.z), 79) > 0.5, h: 2.05, tilt: 0.035 });
      continue;
    }
    const g = new THREE.Group();
    // tablica przy posterunku odsunięta od jezdni (punkt interakcji bez zmian)
    g.position.set(def.x, gy, def.z + (def.id === 'poi_posterunek_mo' ? 1 : 0));
    g.rotation.y = rot;
    root.add(g);
    switch (def.category) {
      case 'ruin': {
        addBox(g, mats.stone, -0.45, 0.58, 0, 1.35, 1.15, 0.46, 0.25);
        addBox(g, mats.stoneDark, 0.42, 0.36, 0.26, 0.95, 0.72, 0.5, -0.35);
        addBox(g, mats.stone, 0.1, 0.14, -0.4, 0.5, 0.28, 0.42, 0.4);
        addBox(g, mats.timber, -0.95, 0.72, 0.45, 0.14, 1.6, 0.14, 0.5, { rz: 0.42, rx: 0.2 });
        addBox(g, mats.stone, 0.62, 0.12, 0.64, 0.42, 0.24, 0.38, 0.7);
        addBox(g, mats.stoneDark, -0.3, 0.1, 0.72, 0.36, 0.2, 0.3, -0.2);
        break;
      }
      case 'sign': {
        addCyl(g, mats.woodDark, 0, 1.02, 0, 0.075, 0.06, 2.05, 6);
        addBox(g, mats.woodDark, 0, 0.1, 0, 0.5, 0.2, 0.5);
        const label = def.title.toUpperCase();
        const bw = clamp(0.19 * label.length, 1.25, 2.75);
        const tex = makeSignTexture([label], { w: 512, h: 128, bg: '#c3b99f', fg: '#2e261e', border: '#6b5642' });
        addBox(g, mats.woodDark, 0, 1.72, 0.045, bw + 0.12, bw * 0.28 + 0.12, 0.09);
        addSignBoard(g, tex, 0, 1.72, 0.1, bw, bw * 0.28, 0, { emissiveBoost: true });
        addBox(g, mats.woodPale, 0.36, 1.24, 0.04, 0.62, 0.16, 0.06, 0.35);
        break;
      }
      case 'memory': {
        addBox(g, mats.stone, 0, 0.08, 0, 1.15, 0.22, 0.72, 0.1);
        addBox(g, mats.stoneDark, 0, 0.66, 0.02, 0.95, 1.15, 0.4, 0.12, { rz: 0.035 });
        addBox(g, mats.brass, 0, 0.98, 0.26, 0.28, 0.16, 0.05, 0.12, { cast: false });
        addBox(g, mats.brassDim, 0.05, 0.66, 0.25, 0.42, 0.07, 0.05, 0.12, { cast: false });
        const halo = addHalo(g, glowTex, 0xffb56a, 0.06, 1.0, 0.5, 1.2, 1.2, 0.42);
        flickers.push({ mat: halo.material as THREE.SpriteMaterial, base: 0.42, amp: 0.1, speed: 2.3, phase: def.x * 0.4 });
        break;
      }
      case 'shortcut':
      default: {
        addCyl(g, mats.woodMid, 0, 0.95, 0, 0.08, 0.065, 1.9, 6);
        addBox(g, mats.woodPale, 0.27, 1.56, 0.03, 0.78, 0.22, 0.07, 0.08);
        addBox(g, mats.brass, 0.1, 1.14, 0.085, 0.2, 0.2, 0.05, 0, { cast: false });
        addBox(g, mats.woodPale, -0.2, 1.82, 0.03, 0.5, 0.17, 0.06, -0.3);
        break;
      }
    }
  }

  // ── śluzy ──────────────────────────────────────────────────────────────────
  const SLUICE_STRUCT_OFFSET: Record<string, [number, number]> = {
    sluice_1: [-145.6, -222.2],
    sluice_2: [187.6, 116.3],
    sluice_3: [-102.5, 260.6],
  };
  for (const def of params.sluices) {
    const [ox, oz] = SLUICE_STRUCT_OFFSET[def.id] ?? [def.x, def.z - 2.4];
    const gy = getTerrainHeight(ox, oz);
    const g = new THREE.Group();
    g.position.set(ox, gy, oz);
    g.rotation.y = Math.atan2(def.x - ox, def.z - oz);
    root.add(g);
    addBox(g, mats.stone, 0, 0.1, 0, 3.6, 0.28, 2.4);
    for (const sx of [-1.35, 1.35]) {
      addBox(g, mats.timber, sx, 2.05, -0.25, 0.34, 3.9, 0.34);
      addBox(g, mats.timber, sx * 0.72, 3.2, -0.25, 0.16, 2.0, 0.16, 0, { rz: sx * 0.62, cast: false });
    }
    addBox(g, mats.timber, 0, 4.02, -0.25, 3.5, 0.32, 0.36);
    addBox(g, mats.woodMid, 0, 1.5, -0.92, 2.74, 2.65, 0.18);
    for (const iy of [0.75, 2.25]) addBox(g, mats.iron, 0, iy, -0.8, 2.78, 0.12, 0.08, 0, { cast: false });
    // liny: od wsporników na oczepie w dół na bęben na osi koła
    for (const sx of [-0.22, 0.22]) {
      addBox(g, mats.iron, sx, 3.04, 0.2, 0.04, 1.8, 0.04, 0, { cast: false });
      addBox(g, mats.iron, sx, 3.93, 0.03, 0.1, 0.14, 0.44, 0, { cast: false });
    }
    // belka łożyskowa, oś, łożyska i bęben linowy
    addBox(g, mats.timber, 0, 2.15, -0.25, 2.7, 0.28, 0.26);
    addBox(g, mats.iron, 0, 2.15, -0.1, 0.46, 0.46, 0.1, 0, { cast: false });
    addCyl(g, mats.iron, 0, 2.15, 0.13, 0.085, 0.085, 0.86, 8, { rx: Math.PI / 2 });
    addCyl(g, mats.iron, 0, 2.15, 0.0, 0.17, 0.17, 0.12, 10, { rx: Math.PI / 2, cast: false });
    addCyl(g, mats.timber, 0, 2.15, 0.2, 0.22, 0.22, 0.16, 10, { rx: Math.PI / 2, cast: false });
    // koło zębate
    const wheel = new THREE.Group();
    wheel.position.set(0, 2.15, 0.42);
    wheel.userData.dynamic = true;
    wheel.userData.solid = true;
    g.add(wheel);
    addTorus(wheel, mats.brass, 0, 0, 0, 1.02, 0.11);
    for (let i = 0; i < 4; i++) {
      addBox(wheel, mats.brass, 0, 0, 0, 0.11, 2.0, 0.09, 0, { rz: (i * Math.PI) / 4 });
    }
    addCyl(wheel, mats.brass, 0, 0, 0.02, 0.23, 0.23, 0.3, 10, { rx: Math.PI / 2 });
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      addBox(wheel, mats.brass, Math.sin(a) * 1.19, Math.cos(a) * 1.19, 0, 0.17, 0.22, 0.13, 0, { rz: -a });
    }
    addBox(wheel, mats.iron, 0.52, 0.5, 0.24, 0.09, 1.24, 0.09, 0, { rz: -0.68 });
    addCyl(wheel, mats.brassDim, 0.98, 0.86, 0.36, 0.07, 0.07, 0.3, 8, { rx: Math.PI / 2 });
    // latarnia śluzy
    addCyl(g, mats.iron, 1.9, 1.7, -0.3, 0.07, 0.055, 3.4, 6);
    addBox(g, mats.iron, 1.9, 3.42, -0.3, 0.44, 0.14, 0.44);
    addCyl(g, mats.iron, 1.9, 3.68, -0.3, 0.26, 0.06, 0.24, 6);
    const lampMat = applyAtmosphere(new THREE.MeshStandardMaterial({ color: 0x6b4a2a, emissive: 0x7a3d16, emissiveIntensity: 0.75, roughness: 0.5 }), {});
    addBox(g, lampMat, 1.9, 3.2, -0.3, 0.3, 0.44, 0.3, 0, { cast: false });
    const halo = addHalo(g, glowTex, 0xffb56a, 1.9, 3.2, -0.05, 3.2, 3.2, 0.48);
    // tabliczka
    const tex = makeSignTexture([def.title.toUpperCase()], { w: 640, h: 112, bg: '#3b3128', fg: '#ecdcb8', border: '#c8a258' });
    addBox(g, mats.woodDark, 0, 4.5, -0.2, 3.4, 0.72, 0.14);
    addSignBoard(g, tex, 0, 4.5, -0.11, 3.3, 0.64, 0);
    sluiceMarkers.push({
      id: def.id,
      wheel,
      lampMat,
      haloMat: halo.material as THREE.SpriteMaterial,
      spin: 0,
      activeBlend: 0,
    });
  }

  // ── postacie ───────────────────────────────────────────────────────────────
  /** Fałdzista szata: rzędy [y, promień x, promień z, amplituda fałd]; `drop` wydłuża tył. */
  function robeGeometry(rows: Array<[number, number, number, number]>, folds: number, seed: number, drop = 0): THREE.BufferGeometry {
    const seg = 44;
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    const y0 = rows[0][0];
    const y1 = rows[rows.length - 1][0];
    for (const [y, rx, rz, amp] of rows) {
      const hem = Math.pow(clamp((y1 - y) / (y1 - y0), 0, 1), 1.5);
      for (let s = 0; s <= seg; s++) {
        const a = (s / seg) * Math.PI * 2;
        const back = 0.5 - 0.5 * Math.cos(a);
        const f = Math.sin(a * folds + seed) * 0.62 + Math.sin(a * (folds * 2 + 1) + seed * 2.3) * 0.38;
        const k = 1 + amp * f + amp * 0.5 * back;
        pos.push(Math.sin(a) * rx * k, y - drop * hem * back + Math.sin(a * folds + seed) * amp * 0.12, Math.cos(a) * rz * k);
        uv.push(s / seg, (y - y0) / (y1 - y0));
      }
    }
    const row = seg + 1;
    for (let r = 0; r < rows.length - 1; r++) {
      for (let s = 0; s < seg; s++) {
        const q = r * row + s;
        idx.push(q, q + 1, q + row, q + 1, q + row + 1, q + row);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.userData.round = true; // wypiek: UV po obwodzie
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const nor = geo.attributes.normal as THREE.BufferAttribute;
    for (let r = 0; r < rows.length; r++) {
      const i = r * row;
      const j = i + seg;
      _figN.set(nor.getX(i) + nor.getX(j), nor.getY(i) + nor.getY(j), nor.getZ(i) + nor.getZ(j)).normalize();
      nor.setXYZ(i, _figN.x, _figN.y, _figN.z);
      nor.setXYZ(j, _figN.x, _figN.y, _figN.z);
    }
    return geo;
  }
  const _figN = new THREE.Vector3();

  const COAT_GEO = robeGeometry(
    [[0.3, 0.4, 0.37, 0.12], [0.48, 0.385, 0.35, 0.1], [0.7, 0.345, 0.31, 0.075], [0.9, 0.295, 0.26, 0.04], [1.02, 0.262, 0.225, 0.015],
      [1.08, 0.262, 0.222, 0.01], [1.2, 0.285, 0.235, 0.012], [1.36, 0.305, 0.235, 0.01], [1.48, 0.285, 0.21, 0], [1.57, 0.17, 0.15, 0], [1.63, 0.1, 0.1, 0]],
    7, 0.6, 0.08,
  );
  const CAPE_GEO = robeGeometry(
    [[0.86, 0.455, 0.375, 0.1], [1.0, 0.445, 0.36, 0.085], [1.16, 0.42, 0.335, 0.06], [1.32, 0.382, 0.3, 0.035], [1.46, 0.31, 0.245, 0.02],
      [1.555, 0.2, 0.17, 0.01], [1.62, 0.125, 0.12, 0]],
    8, 2.1, 0.34,
  );
  const HAT_GEO = (() => {
    const p: Array<[number, number]> = [[0.0, 0.158], [0.05, 0.156], [0.095, 0.172], [0.122, 0.15], [0.136, 0.08], [0.146, 0.012], [0.19, 0.0], [0.27, -0.004], [0.318, 0.006], [0.322, -0.004], [0.27, -0.016], [0.13, -0.014]];
    const geo = new THREE.LatheGeometry(p.reverse().map(([x, y]) => new THREE.Vector2(x, y)), 36);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const r = Math.hypot(x, z);
      let y = pos.getY(i);
      if (r > 0.15) y += ((r - 0.15) / 0.17) * (0.05 * Math.pow(Math.abs(x) / r, 2) - 0.055 * Math.pow(z / r, 2)); // rondo opuszczone z przodu i z tyłu
      else if (y > 0.1) y -= Math.exp(-Math.pow(x / 0.035, 2)) * 0.035; // wgniecenie korony
      pos.setY(i, y);
    }
    geo.computeVertexNormals();
    return geo;
  })();

  const KERCHIEF_GEO = new THREE.SphereGeometry(0.137, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.68);

  interface FigureRig {
    rig: DetailedPersonRig;
    legs: THREE.Object3D[];
    freeArm: THREE.Object3D;
    torso: THREE.Object3D;
    head: THREE.Object3D;
  }

  const personMats: PersonMaterials = {
    npc: applyAtmosphere(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.87, metalness: 0.04 }), { rim: 0.45 }),
    lantern: mats.glowAmber,
  };
  const npcRigs: Array<{ rig: DetailedPersonRig; x: number; z: number; phase: number }> = [];

  interface CoatMats {
    /** poły płaszcza i peleryny (falują w shaderze) */
    robe: THREE.Material;
    sleeve: THREE.Material;
    /** klapy, kołnierz i mankiety */
    trim: THREE.Material;
  }
  const makeCloth = (color: THREE.ColorRepresentation, move?: { value: number }): THREE.MeshStandardMaterial => {
    const m = new THREE.MeshStandardMaterial({
      color, map: tex.cloth.map, bumpMap: tex.cloth.orm, bumpScale: 1.1, roughness: 0.95, side: THREE.DoubleSide, vertexColors: true,
    });
    m.userData.bake = { tile: tex.cloth.tile } satisfies BakeInfo;
    return applyAtmosphere(m, { cloth: move, rim: 0.5 });
  };
  const makeCoat = (color: THREE.ColorRepresentation, move: { value: number }): CoatMats => ({
    robe: makeCloth(color, move),
    sleeve: makeCloth(color),
    trim: makeCloth(new THREE.Color(color).multiplyScalar(0.72)),
  });
  const makeAccent = (color: THREE.ColorRepresentation): THREE.Material => makeCloth(color);

  /** Postać gracza: płaszcz z peleryną, fedora, torba i ręka uniesiona do latarni (People.ts). */
  function addPlayerFigure(parent: THREE.Group, coat: CoatMats, accent: THREE.Material, scale: number): FigureRig {
    const coatHex = (coat.robe as THREE.MeshStandardMaterial).color?.getHex() ?? 0x75684f;
    const accentHex = (accent as THREE.MeshStandardMaterial).color?.getHex() ?? 0xb05a34;
    const rig = buildDetailedPerson(
      'player',
      {
        coat: coatHex,
        accent: accentHex,
        legs: 0x2a2724,
        hat: 'fedora',
        hatColor: 0x3a3026,
        prop: 'none',
        long: true,
        cape: true,
        satchel: true,
        hair: 0x3a2a1e,
        beard: true,
        lanternPose: true,
        age: 'middle',
        build: 'average',
      },
      personMats,
    );
    rig.root.scale.setScalar(scale);
    setPersonShadows(rig, true, true);
    parent.add(rig.root);
    return {
      rig,
      legs: [rig.legL, rig.legR],
      freeArm: rig.armL,
      torso: rig.torso,
      head: rig.head,
    };
  }

  const NPC_MARK_Y = 2.5;
  const markMat = worldMaterial(new THREE.MeshBasicMaterial({ color: 0xf08a24 }));
  const npcMarks: Array<{ obj: THREE.Object3D; phase: number }> = [];
  for (const def of extNpcs) {
    const gy = getTerrainHeight(def.x, def.z);
    const g = new THREE.Group();
    g.position.set(def.x, gy, def.z);
    const c = REGION_DEFS[def.region].center;
    g.rotation.y = Math.atan2(c.x - def.x, c.z - def.z);
    root.add(g);
    g.userData.dynamic = true;
    collision.addCircle(def.x, def.z, 0.45, GROUND);
    g.name = `story-npc-${def.id}`;
    const seed = hashInt(Math.round(def.x), Math.round(def.z), 131) * 1e6;
    const spec = storyPersonSpec(def.id, new THREE.Color(def.coatColor).getHex(), new THREE.Color(def.accentColor).getHex(), seed);
    const npcRig = buildDetailedPerson(`story_${def.id}`, spec, personMats);
    npcRig.root.scale.setScalar(spec.female ? 0.99 : 1.04);
    npcRig.body.rotation.x = 0.025;
    setPersonShadows(npcRig, true, true);
    g.add(npcRig.root);
    npcRigs.push({ rig: npcRig, x: def.x, z: def.z, phase: hashInt(Math.round(def.x), Math.round(def.z), 97) * 6.28 });
    // mały bursztynowy znacznik nad głową: odróżnia postać fabularną od przechodnia
    const mark = new THREE.Group();
    mark.userData.dynamic = true;
    mark.position.y = NPC_MARK_Y;
    g.add(mark);
    addTorus(mark, mats.brass, 0, 0, 0, 0.13, 0.011, { rx: Math.PI / 2, cast: false });
    for (const up of [-1, 1]) {
      const cone = addCyl(mark, markMat, 0, up * 0.07, 0, up > 0 ? 0.075 : 0.001, up > 0 ? 0.001 : 0.075, 0.14, 8, { cast: false });
      cone.receiveShadow = false;
      addSphere(mark, mats.brass, 0, up * 0.155, 0, 0.016, 1, 1, 1, { cast: false });
    }
    addHalo(mark, glowTex, 0xffb347, 0, 0, 0, 0.75, 0.75, 0.34);
    npcMarks.push({ obj: mark, phase: def.x * 0.7 + def.z * 0.3 });
    const halo = addHalo(g, glowTex, def.accentColor, 0, 1.35, 0.3, 1.7, 1.7, 0.26);
    flickers.push({ mat: halo.material as THREE.SpriteMaterial, base: 0.26, amp: 0.05, speed: 1.7, phase: def.x * 0.3 });
    sways.push({ obj: g, baseY: gy, phase: hashInt(Math.round(def.x), Math.round(def.z), 97) * 6.28 });
  }

  // ── słupy światła przy wejściach, które nie dostały ich razem z budynkiem ──
  for (const it of Object.values(params.interiors)) {
    if (beaconSpots.some(([bx, bz]) => Math.hypot(bx - it.exteriorX, bz - it.exteriorZ) < 1.5)) continue;
    addBeacon(it.exteriorX, it.exteriorZ, 0xffc27a, 2.1, 5.4, 0.38, 2.6);
  }

  // ── przystanki Fast Travel ──
  for (const ft of params.fastTravelStops) {
    const gy = getTerrainHeight(ft.x, ft.z);
    addCyl(root, mats.stone, ft.x, gy + 0.07, ft.z, 0.95, 0.9, 0.16, 8, { cast: false });
    addCyl(root, mats.brassDim, ft.x, gy + 0.17, ft.z, 0.52, 0.48, 0.06, 8, { cast: false });
    addBeacon(ft.x, ft.z, 0xd9c48f, 1.6, 4.4, 0.3, 2.25, 0.045);
  }

  // ── POSTAĆ GRACZA (płaszcz, kapelusz, mosiężna latarnia) ──────────────────
  const playerGroup = new THREE.Group();
  playerGroup.name = 'Player';
  root.add(playerGroup);
  const playerVisual = new THREE.Group();
  playerGroup.add(playerVisual);
  const cloakMove = { value: 0 };
  const rig = addPlayerFigure(playerVisual, makeCoat(0x75684f, cloakMove), makeAccent(0xb05a34), 1.04);
  // broń w lewej dłoni: widać ją w walce i chwilę po niej (oś broni wzdłuż przedramienia, -y to wylot)
  const heldWeapons = new Map<string, THREE.Group>();
  for (const id of ['lom', 'rakietnica', 'harpun']) {
    const w = new THREE.Group();
    w.userData.dynamic = true; // inaczej scalanie nieruchomych brył przykleiłoby broń do świata
    w.position.set(0, -0.27, 0.015);
    w.visible = false;
    if (id === 'lom') {
      w.rotation.x = -1.25;
      addCyl(w, mats.brass, 0, -0.26, 0, 0.017, 0.017, 0.74, 8);
      addCyl(w, mats.brassDim, 0, 0.02, 0, 0.023, 0.023, 0.2, 8);
      const hook = addCyl(w, mats.brass, 0, -0.64, 0.045, 0.012, 0.019, 0.13, 8);
      hook.rotation.x = -0.95;
    } else {
      const long = id === 'harpun';
      addCyl(w, mats.brassDim, 0, long ? -0.3 : -0.13, 0, long ? 0.026 : 0.034, long ? 0.026 : 0.03, long ? 0.8 : 0.3, 10);
      addCyl(w, mats.brass, 0, long ? -0.69 : -0.28, 0, long ? 0.034 : 0.042, long ? 0.034 : 0.042, 0.03, 10);
      const grip = addCyl(w, mats.woodDark, 0, 0.02, -0.05, 0.02, 0.024, 0.13, 8);
      grip.rotation.x = 1.3;
      if (long) addCyl(w, mats.brass, 0, -0.8, 0, 0.002, 0.016, 0.24, 6);
    }
    rig.rig.elbowL.add(w);
    heldWeapons.set(id, w);
  }
  // mosiężna latarnia: wahadło zawieszone dokładnie w prawej dłoni gracza
  const lanternG = new THREE.Group();
  lanternG.userData.dynamic = true;
  playerVisual.updateMatrixWorld(true);
  const handWorld = new THREE.Vector3();
  rig.rig.handRAnchor.getWorldPosition(handWorld);
  rig.torso.worldToLocal(handWorld);
  lanternG.position.copy(handWorld);
  rig.torso.add(lanternG);
  addTorus(lanternG, mats.brass, 0, -0.07, 0, 0.085, 0.011, { cast: false });
  addCyl(lanternG, mats.brass, 0, -0.17, 0, 0.1, 0.03, 0.07, 14);
  addCyl(lanternG, mats.brass, 0, -0.215, 0, 0.115, 0.115, 0.025, 14, { cast: false });
  addCyl(lanternG, mats.glowAmber, 0, -0.32, 0, 0.066, 0.076, 0.18, 12, { cast: false });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.78;
    addCyl(lanternG, mats.brass, Math.sin(a) * 0.1, -0.32, Math.cos(a) * 0.1, 0.009, 0.009, 0.2, 6, { cast: false });
  }
  addCyl(lanternG, mats.brass, 0, -0.44, 0, 0.13, 0.115, 0.06, 14);
  const lanternHalo = addHalo(lanternG, glowTex, 0xffbd72, 0, -0.32, 0, 1.9, 1.9, 0.52);
  const lanternHaloMat = lanternHalo.material as THREE.SpriteMaterial;
  const playerLanternLight = new THREE.PointLight(0xffc078, 19, 21, 2);
  playerLanternLight.position.set(-0.7, 0.85, 1.15); // przed dłonią, żeby nie wypalać płaszcza
  playerLanternLight.castShadow = false;
  playerGroup.add(playerLanternLight);
  playerGroup.position.set(PLAYER_SPAWN.x, getTerrainHeight(PLAYER_SPAWN.x, PLAYER_SPAWN.z), PLAYER_SPAWN.z);

  // ═══════════════════════════════════════════════════════════════════════════
  //  ROŚLINNOŚĆ, GŁAZY, KRYSZTAŁY (instancje)
  // ═══════════════════════════════════════════════════════════════════════════
  /** x, z, promień — okolice osad i wejść. */
  const GRASS_HUBS: Array<[number, number, number]> = [[-20, -320, 75], [250, -250, 85], [-250, -75, 60], [-285, -105, 45], [-304, 175, 60], [250, 10, 55], [-60, -250, 60], [-255, 15, 45]];

  function buildScatter(): void {
    const rnd = makeRng(987654321);
    const tint = new THREE.Color();
    const reedColA = new THREE.Color(0xc4cc9a);
    const reedColB = new THREE.Color(0xffe9b8);
    const reedColC = new THREE.Color(0xe2d8a6);

    // ── trzciny i tatarak ──
    let reedsMade = 0;
    const catCount = [0, 0, 0, 0];
    const quotas = [1650, 430, 250, 320];
    const totalQuota = quotas[0] + quotas[1] + quotas[2] + quotas[3];
    const tryReed = (x: number, z: number, category: number): boolean => {
      const sm = sampleTerrain(x, z);
      if (sm.pathBlend > 0.12 || sm.flatBlend > 0.4) return false;
      const h = sm.height;
      if (category === 0) {
        if (h < 0.34 || h > 0.98) return false;
        if ((sm.influences.solne_wyrobiska ?? 0) > 0.4 || (sm.influences.dno_rzeki ?? 0) > 0.62) return false;
        if (Math.hypot(x - 262, z + 248) < 56) return false;
      } else if (category === 1) {
        if (h < 4.04 || h > 4.74) return false;
      } else if (category === 2) {
        if (h < 2.36 || h > 2.98) return false;
      } else {
        if (h < 0.98 || h > 1.56) return false;
        const inStation = (sm.influences.zatopiona_stacja ?? 0) > 0.5;
        const inCment = (sm.influences.cmentarzysko_barek ?? 0) > 0.5;
        if (!inStation && !inCment) return false;
      }
      if (!isClearArea(x, z, 1.5)) return false;
      const clumpH = 1.5 + rnd() * 1.1 + (category === 1 ? 0.3 : 0);
      const clumps = 1 + (rnd() < 0.45 ? 1 : 0);
      for (let b = 0; b < clumps; b++) {
        const ox = b * (rnd() - 0.5) * 2.2;
        const oz = b * (rnd() - 0.5) * 2.2;
        const bh = clumpH * (0.8 + rnd() * 0.35);
        const bw = 1.05 + rnd() * 0.6;
        tint.copy(reedColA).lerp(reedColB, rnd() * 0.95).lerp(reedColC, rnd() * 0.45);
        pushInstance(reedLists[b], x + ox, getTerrainHeight(x + ox, z + oz) - 0.1, z + oz, bw, bh, bw, rnd() * 6.28, (rnd() - 0.5) * 0.12, (rnd() - 0.5) * 0.12, tint);
      }
      reedsMade++;
      return true;
    };
    for (let i = 0; i < 26000 && reedsMade < totalQuota; i++) {
      const x = (rnd() * 2 - 1) * 496;
      const z = (rnd() * 2 - 1) * 496;
      if (catCount[0] < quotas[0]) {
        if (tryReed(x, z, 0)) catCount[0]++;
      }
      const nearStary = Math.hypot(x + 20, z + 320) < 178;
      const nearArch = Math.hypot(x + 260, z + 80) < 198;
      if (catCount[1] < quotas[1] && (nearStary || nearArch)) {
        if (tryReed(x, z, 1)) catCount[1]++;
      }
      if (catCount[2] < quotas[2] && nearArch) {
        if (tryReed(x, z, 2)) catCount[2]++;
      }
      if (catCount[3] < quotas[3] && z > 80 && x > 110) {
        if (tryReed(x, z, 3)) catCount[3]++;
      }
    }

    // ── głazy ──
    let rocksMade = 0;
    for (let i = 0; i < 6000 && rocksMade < 520; i++) {
      const x = (rnd() * 2 - 1) * 498;
      const z = (rnd() * 2 - 1) * 498;
      const sm = sampleTerrain(x, z);
      if (sm.pathBlend > 0.18 || sm.flatBlend > 0.25) continue;
      if (Math.hypot(x - 262, z + 248) < 62) continue;
      if ((sm.influences.solne_wyrobiska ?? 0) > 0.55) continue;
      if (!isClearArea(x, z, 1.5) || hitsCollider(x, z, 0.5)) continue;
      if (Math.hypot(x - MONOLITH_POS.x, z - MONOLITH_POS.z) < 9) continue;
      if (sm.height < 0.25) continue;
      const big = rnd() < 0.16;
      const s = big ? 1.4 + rnd() * 1.5 : 0.35 + rnd() * 0.75;
      tint.setHex(rnd() < 0.3 ? 0xf2ead8 : 0xd2cabb).multiplyScalar(0.8 + rnd() * 0.32);
      if ((sm.influences.dno_rzeki ?? 0) > 0.5) tint.lerp(new THREE.Color(0xf4efdf), 0.35);
      pushInstance(rockLists[rocksMade % 3], x, sm.height + s * 0.16, z, s * (0.85 + rnd() * 0.5), s * (0.6 + rnd() * 0.42), s * (0.85 + rnd() * 0.5), rnd() * 6.28, rnd() * 0.5, rnd() * 0.5, tint.clone());
      rocksMade++;
    }

    // ── kryształy soli (wyrobiska + dno rzeki) ──
    let crystalsMade = 0;
    for (let i = 0; i < 5200 && crystalsMade < 440; i++) {
      let x: number;
      let z: number;
      if (i % 5 !== 0) {
        const a = rnd() * Math.PI * 2;
        const r = Math.sqrt(rnd()) * 155;
        x = -115 + Math.cos(a) * r;
        z = 290 + Math.sin(a) * r;
      } else {
        const a = rnd() * Math.PI * 2;
        const r = Math.sqrt(rnd()) * 130;
        x = 20 + Math.cos(a) * r;
        z = 120 + Math.sin(a) * r;
      }
      const sm = sampleTerrain(x, z);
      const inSalt = (sm.influences.solne_wyrobiska ?? 0) > 0.55;
      const inDno = (sm.influences.dno_rzeki ?? 0) > 0.55;
      if (!inSalt && !inDno) continue;
      if (sm.pathBlend > 0.14 || sm.flatBlend > 0.3) continue;
      if (inDno && sm.height > -0.5) continue;
      if (inSalt && !inDno && (sm.height < 0.55 || sm.height > 2.16)) continue;
      if (!isClearArea(x, z, 1.6) || hitsCollider(x, z, 0.6)) continue;
      const peak = inSalt && !inDno ? smoothstep(1.0, 1.7, sm.baseHeight + (rnd() - 0.5) * 0.25) : 0.15;
      const big = rnd() < peak * 0.9 || (inDno && rnd() < 0.22);
      const s = big ? 0.9 + rnd() * 0.95 : 0.28 + rnd() * 0.5;
      const hx = s * (0.55 + rnd() * 0.3);
      const hy = s * (1.2 + rnd() * 0.9);
      tint.setHex(rnd() < 0.3 ? 0xc8d0cb : 0xdcd9cc).multiplyScalar(0.86 + rnd() * 0.22);
      if (inDno && !inSalt) tint.lerp(new THREE.Color(0xcfc3a4), 0.3);
      pushInstance(crystalLists[crystalsMade % 2], x, sm.height + hy * 0.36, z, hx * 1.5, hy * 0.85, hx * 1.5, rnd() * 6.28, (rnd() - 0.5) * 0.6, (rnd() - 0.5) * 0.6, tint.clone());
      crystalsMade++;
    }

    // ── krzewy ──
    let bushesMade = 0;
    for (let i = 0; i < 3000 && bushesMade < 190; i++) {
      const x = (rnd() * 2 - 1) * 480;
      const z = (rnd() * 2 - 1) * 480;
      const sm = sampleTerrain(x, z);
      const wRegion =
        (sm.influences.stary_przyplaw ?? 0) + (sm.influences.nowy_brzeg ?? 0) + (sm.influences.archipelag_kapliczek ?? 0) + (sm.influences.wiezienie_solne ?? 0);
      if (wRegion < 0.45) continue;
      if (sm.pathBlend > 0.2 || sm.flatBlend > 0.25) continue;
      if (Math.hypot(x - 262, z + 248) < 56) continue;
      if (sm.height < 2.6) continue;
      if (!isClearArea(x, z, 2.2) || hitsCollider(x, z, 1.2)) continue;
      const sw = 1.0 + rnd() * 1.6;
      const sh = 0.6 + rnd() * 0.7;
      tint.setHex(rnd() < 0.5 ? 0xb4bd98 : 0xd2caa0).multiplyScalar(0.75 + rnd() * 0.3);
      pushInstance(bushList, x, sm.height - 0.1, z, sw * 1.25, sh * 2.1, sw * 1.25, rnd() * 6.28, 0, 0, tint.clone());
      bushesMade++;
    }

    // ── kępy jesiennej trawy ──
    const splat = new THREE.Vector4();
    let grassMade = 0;
    for (let i = 0; i < 60000 && grassMade < 9000; i++) {
      // gęściej tam, gdzie gracz spędza najwięcej czasu
      const near = i % 3 !== 0;
      const hub = near ? GRASS_HUBS[i % GRASS_HUBS.length] : null;
      const a = rnd() * Math.PI * 2;
      const r = Math.sqrt(rnd()) * (hub ? hub[2] : 0);
      const x = hub ? hub[0] + Math.cos(a) * r : (rnd() * 2 - 1) * 480;
      const z = hub ? hub[1] + Math.sin(a) * r : (rnd() * 2 - 1) * 480;
      const sm = sampleTerrain(x, z);
      if (sm.pathBlend > 0.3 || sm.height < 0.6) continue;
      terrainSplat(sm, x, z, 0, splat);
      if (splat.x < 0.34 + rnd() * 0.5 || hitsCollider(x, z, 0.1)) continue;
      const gh = 0.34 + rnd() * rnd() * 0.6;
      const gw = 0.7 + rnd() * 0.7;
      tint.setHex(rnd() < 0.55 ? 0xf2dca6 : 0xc2c890).multiplyScalar(0.72 + rnd() * 0.34);
      pushInstance(grassLists[grassMade % 2], x, sm.height - 0.04, z, gw, gh, gw, rnd() * 6.28, 0, 0, tint);
      grassMade++;
    }

    // ── topole (aleje miejskie, wioska, szosa) ──
    const poplars: Array<[number, number, number]> = [
      [233, -248, 1.0], [239, -257, 0.92], [247, -243, 1.05], [236, -236, 1.0], [266, -221, 1.05], [256, -217, 0.95],
      [270, -229, 1.0], [246, -279, 0.95], [259, -284, 1.0], [292, -271, 1.0], [311, -250, 0.95], [292, -238, 1.05],
      [217, -240, 0.95], [205, -262, 1.0], [-18, -316.5, 0.95], [-6, -314, 1.0], [-26, -336, 0.95], [4, -328, 0.9],
      [-46, -298, 1.0], [-14, -352, 0.95], [16, -350, 0.95], [118, -279, 1.0], [152, -267, 0.95], [186, -261, 1.0],
      [88, -279, 0.95], [66, -289, 1.0], [210, -282, 0.95], [226, -284, 0.9], [298, -282, 1.0],
    ];
    for (const [px, pz, sc] of poplars) {
      const sm = sampleTerrain(px, pz);
      if (sm.pathBlend > 0.5 || sm.flatBlend > 0.65) continue;
      if (!isClearArea(px, pz, 2.8) || hitsCollider(px, pz, 1.8) || sm.height < 3.0) continue;
      addPoplar(px, pz, sc);
    }

    // ── wierzby nad wodą ──
    const willows: Array<[number, number, number, number]> = [
      [-78, -227, 0.95, 0], [-107, -217.5, 0.9, 1], [-122, -239, 0.9, 0], [-66, -247, 0.95, 1], [-36, -228, 0.95, 0],
      [213, 263, 1.0, 0], [280, 300, 0.95, 1], [247, 294, 0.95, 0], [268, 208, 0.9, 1], [205, 246, 0.85, 1],
      [232, 232, 0.9, 0], [300, 250, 0.85, 1], [188, 118, 0.8, 0], [318, 300, 0.9, 0],
    ];
    for (const [wx, wz, sc, tn] of willows) {
      const sm = sampleTerrain(wx, wz);
      if (sm.pathBlend > 0.12 || sm.flatBlend > 0.35) continue;
      if (!isClearArea(wx, wz, 2.8) || hitsCollider(wx, wz, 1.8)) continue;
      if (sm.height < 0.45) continue;
      addWillow(wx, wz, sc, tn);
    }

    // ── martwe drzewa (pola, klif, dno rzeki, dzicz) ──
    const bareSpots: Array<[number, number]> = [
      [-58, -301], [-30, -263], [24, -297], [32, -351], [-64, -345], [-12, -363], [45, -318], [-72, -309],
      [-340, 118], [-352, 160], [-288, 96], [8, 152], [48, 126], [34, 96], [92, 132], [72, 152],
      [-42, -232], [-136, -290], [60, -232], [120, -330], [176, -236], [-224, 246], [150, 236], [96, 180],
      [46, 166], [-24, 168], [-80, 122], [-198, 120], [322, -150], [300, 160], [-342, -222], [-140, 20],
    ];
    for (const [bx, bz] of bareSpots) {
      const sm = sampleTerrain(bx, bz);
      if (sm.pathBlend > 0.15 || sm.flatBlend > 0.3) continue;
      if (!isClearArea(bx, bz, 2.6) || hitsCollider(bx, bz, 1.2)) continue;
      if (sm.height < 0.4) continue;
      const inDno = (sm.influences.dno_rzeki ?? 0) > 0.5;
      addDeadTree(bx, bz, { h: 3.0 + Math.abs(Math.sin(bx * 0.7)) * 2.1, lean: 0.14 + Math.abs(Math.cos(bz * 0.31)) * 0.24, color: inDno ? 0x6f685c : 0x463d33 });
      if (Math.abs(Math.sin(bx * 1.3 + bz)) > 0.45 && isClearArea(bx + 2.1, bz + 1.4, 2.4)) {
        addDeadTree(bx + 2.1, bz + 1.4, { h: 2.2 + Math.abs(Math.cos(bx)) * 1.2, lean: 0.2, color: inDno ? 0x6a6357 : 0x433a31 });
      }
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  REGIONY OBRZEŻA — wspólne pomocniki
  // ═══════════════════════════════════════════════════════════════════════════
  type XZ = readonly [number, number];

  /** Materiał PBR dla brył instancjonowanych (bez koloru wierzchołków). */
  const instMat = (s: SurfaceMaps, color: number, bump: number, o: THREE.MeshStandardMaterialParameters = {}, moss = 0): THREE.MeshStandardMaterial =>
    applyAtmosphere(new THREE.MeshStandardMaterial({ map: s.map, bumpMap: s.orm, bumpScale: bump, roughnessMap: s.orm, roughness: 1, metalness: 0, color, ...o }), moss > 0 ? { moss } : {});

  /** Lina lub przewód: `sag` to zwis w połowie rozpiętości. */
  function addWire(a: V3, b: V3, sag: number, segs = 8): void {
    let prev = a;
    for (let k = 1; k <= segs; k++) {
      const t = k / segs;
      const p: V3 = [lerp(a[0], b[0], t), lerp(a[1], b[1], t) - Math.sin(t * Math.PI) * sag, lerp(a[2], b[2], t)];
      wirePts.push(...prev, ...p);
      prev = p;
    }
  }

  function addBarrel(x: number, z: number, mat: THREE.Material = mats.rustDark, y = getTerrainHeight(x, z)): void {
    addCyl(root, mat, x, y + 0.42, z, 0.3, 0.3, 0.86, 12);
    for (const dy of [0.14, 0.42, 0.7]) addCyl(root, mats.iron, x, y + dy, z, 0.315, 0.315, 0.05, 12, { cast: false });
  }

  function addCrate(x: number, z: number, s: number, ry: number, y = getTerrainHeight(x, z)): void {
    addBox(root, mats.woodPale, x, y + s / 2, z, s, s, s, ry);
    for (const k of [0.12, 0.88]) addBox(root, mats.woodDark, x, y + s * k, z, s + 0.05, s * 0.12, s + 0.05, ry, { cast: false });
  }

  /** Latarnia wisząca na haku w (x, y, z); kołysze się na wietrze. */
  function addHangingLantern(x: number, y: number, z: number, o: { color?: number; halo?: number; amp?: number; light?: boolean } = {}): void {
    const color = o.color ?? 0xffb867;
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.userData.dynamic = true;
    root.add(g);
    addCyl(g, mats.iron, 0, -0.17, 0, 0.012, 0.012, 0.34, 6, { cast: false });
    addCyl(g, mats.iron, 0, -0.38, 0, 0.17, 0.04, 0.12, 10);
    addCyl(g, mats.glowAmber, 0, -0.54, 0, 0.08, 0.1, 0.22, 8, { cast: false });
    for (let i = 0; i < 4; i++) addBox(g, mats.iron, Math.sin(i * 1.571 + 0.78) * 0.115, -0.54, Math.cos(i * 1.571 + 0.78) * 0.115, 0.02, 0.26, 0.02, 0, { cast: false });
    addCyl(g, mats.iron, 0, -0.68, 0, 0.12, 0.13, 0.05, 10, { cast: false });
    const halo = addHalo(g, glowTex, color, 0, -0.54, 0, o.halo ?? 2.1, o.halo ?? 2.1, 0.55);
    flickers.push({ mat: halo.material as THREE.SpriteMaterial, base: 0.55, amp: 0.09, speed: 2.4 + (Math.abs(x) % 7) * 0.13, phase: x * 0.31 + z * 0.17 });
    pendulums.push({ obj: g, axis: Math.abs(Math.round(x)) % 2 ? 'x' : 'z', amp: o.amp ?? 0.14, speed: 1.35 + (Math.abs(z) % 5) * 0.08, phase: x * 0.7 + z * 0.3 });
    if (o.light !== false) addPointLight(x, y - 0.6, z, color, 14, 13);
  }

  /** Czerwona lampa ostrzegawcza widoczna z kilkuset metrów. */
  function addWarningLamp(x: number, y: number, z: number, size: number, period: number, phase: number): void {
    const lamp = applyAtmosphere(new THREE.MeshBasicMaterial({ color: 0xff3a20 }), {});
    addSphere(root, lamp, x, y, z, 0.24, 1, 1, 1, { cast: false });
    const halo = addHalo(root, glowTex, 0xff4a2a, x, y, z, size, size, 0.9);
    blinkers.push({ mat: halo.material as THREE.SpriteMaterial, lamp, period, phase });
  }

  /** Rozsiewa drzewa w elipsie, omijając drogi, budynki i punkty interakcji. */
  function scatterTrees(
    o: { x: number; z: number; rx: number; rz: number; inner?: number; n: number; seed: number; clear?: number; minH?: number; skip?: (x: number, z: number) => boolean },
    put: (x: number, z: number, r: number, i: number) => void,
  ): void {
    const rnd = makeRng(o.seed);
    for (let i = 0, made = 0; i < o.n * 9 && made < o.n; i++) {
      const a = rnd() * Math.PI * 2;
      const r = Math.sqrt(lerp((o.inner ?? 0) ** 2, 1, rnd()));
      const x = o.x + Math.cos(a) * o.rx * r;
      const z = o.z + Math.sin(a) * o.rz * r;
      const q = rnd();
      if (o.skip?.(x, z) || sampleTerrain(x, z).pathBlend > 0.12 || getTerrainHeight(x, z) < (o.minH ?? 0.6)) continue;
      if (!isClearArea(x, z, o.clear ?? 3) || hitsCollider(x, z, 1.5)) continue;
      put(x, z, q, made);
      made++;
    }
  }

  function addBirch(x: number, z: number, scale: number, r: number): void {
    plant(birch[Math.floor(r * 91) % birch.length], x, z, scale, 41, new THREE.Color(r > 0.5 ? 0xf2cf74 : 0xdcb35c));
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  9. TUNEL KOLEJOWY — portal z 1928 r. i Pociąg nr 47
  // ═══════════════════════════════════════════════════════════════════════════
  function buildTunnel(): void {
    const rail = cxOf('rail_stacja_tunel');
    const total = makeCorridorSampler(rail).total;
    addRailsAlong(rail, { start: 3.5 });
    addTelegraphAlong(rail, { offset: 5.4, spacing: 28, poleH: 7.0, start: 34, end: total - 44 });

    // ── portal ──
    const px = TUNNEL_PORTAL.x;
    const pz = TUNNEL_PORTAL.z;
    const py = getTerrainHeight(px - 4, pz);
    {
      const g = new THREE.Group();
      g.position.set(px, py, pz);
      g.rotation.y = -Math.PI / 2; // lokalne +z patrzy na zachód, ku stacji
      root.add(g);
      const head = new THREE.Shape();
      head.moveTo(-11.5, -1.6);
      for (const [x, y] of [[11.5, -1.6], [11.5, 8.2], [8.2, 8.2], [8.2, 10.4], [-8.2, 10.4], [-8.2, 8.2], [-11.5, 8.2]]) head.lineTo(x, y);
      head.closePath();
      const hole = new THREE.Path();
      hole.moveTo(-2.9, -1.6);
      hole.lineTo(-2.9, 3.3);
      hole.absarc(0, 3.3, 2.9, Math.PI, 0, true);
      hole.lineTo(2.9, -1.6);
      hole.closePath();
      head.holes.push(hole);
      const wall = new THREE.Mesh(new THREE.ExtrudeGeometry(head, { depth: 1.7, bevelEnabled: false, curveSegments: 14 }), mats.concrete);
      wall.castShadow = true;
      wall.receiveShadow = true;
      g.add(wall);
      // czerń wnętrza tuż za licem
      addBox(g, worldMaterial(new THREE.MeshBasicMaterial({ color: 0x060505 })), 0, 2.6, -0.25, 6.4, 8.6, 0.2, 0, { cast: false });
      // kamienne ościeże i kliniec
      for (let i = 0; i < 13; i++) {
        const a = Math.PI * ((i + 0.5) / 13);
        const key = i === 6;
        addBox(g, i % 2 ? mats.stone : mats.stoneDark, Math.cos(a) * 3.3, 3.3 + Math.sin(a) * (key ? 3.5 : 3.3), 1.72, key ? 1.35 : 0.95, key ? 0.95 : 0.76, key ? 0.7 : 0.44, 0, { rz: key ? 0 : a });
      }
      for (const s of [-1, 1]) {
        for (let i = 0; i < 6; i++) addBox(g, i % 2 ? mats.stoneDark : mats.stone, s * (3.3 + (i % 2) * 0.08), 0.3 + i * 0.56, 1.72, i % 2 ? 0.95 : 0.78, 0.54, 0.44);
        // przypory z daszkami
        for (const [bx, bh] of [[5.6, 10], [10.4, 7.9]] as const) {
          addBox(g, mats.concreteDark, s * bx, bh / 2 - 0.8, 1.95, 1.3, bh + 1.6, 1.1);
          addBox(g, mats.stone, s * bx, bh + 0.08, 1.95, 1.6, 0.3, 1.45);
        }
        addBox(g, mats.stone, s * 9.9, 8.32, 1.0, 3.7, 0.34, 2.4);
        addPointLight(px - 3, py + 4.6, pz + s * 4.4, 0xffb56a, 14, 14);
        // latarnie na portalu
        addBox(g, mats.iron, s * 4.35, 4.9, 2.1, 0.08, 0.08, 1.1, 0, { cast: false });
        addCyl(g, mats.iron, s * 4.35, 4.72, 2.55, 0.26, 0.07, 0.2, 10);
        addCyl(g, mats.glowAmber, s * 4.35, 4.52, 2.55, 0.1, 0.13, 0.26, 8, { cast: false });
        const halo = addHalo(g, glowTex, 0xffb56a, s * 4.35, 4.5, 2.6, 3, 3, 0.55);
        flickers.push({ mat: halo.material as THREE.SpriteMaterial, base: 0.55, amp: 0.12, speed: 3.3 + s, phase: s });
      }
      addBox(g, mats.stone, 0, 10.55, 1.0, 17.4, 0.42, 2.5);
      addBox(g, mats.concrete, 0, 11.2, 0.95, 6.2, 1.1, 1.5);
      addBox(g, mats.stone, 0, 11.86, 0.95, 6.8, 0.28, 1.9);
      addSignBoard(g, makeSignTexture(['PRZYPŁAW — PÓŁNOC', '1928'], { w: 1024, h: 224, bg: '#6d675b', fg: '#241f1a', border: '#4a443a', font: 'Georgia, serif' }), 0, 8.55, 1.76, 7.6, 1.66);
      addBox(g, mats.brassDim, 0, 11.2, 1.74, 0.9, 0.9, 0.08, 0, { rz: 0.785, cast: false });
      const deep = addHalo(g, glowTex, 0xc23a22, 0.7, 1.7, -0.05, 1.5, 1.5, 0.35);
      flickers.push({ mat: deep.material as THREE.SpriteMaterial, base: 0.3, amp: 0.2, speed: 0.9, phase: 2 });
      // mury oporowe schodzące ku dolinie
      for (const s of [-1, 1]) {
        for (let i = 0; i < 4; i++) {
          const top = 6.9 - i * 1.55;
          addBox(g, i % 2 ? mats.concrete : mats.concreteDark, s * (14.5 + i * 6), top / 2 - 1.3, 0.8 - i * 0.12, 6.1, top + 2.6, 1.3);
          addBox(g, mats.stone, s * (14.5 + i * 6), top + 0.1, 0.8 - i * 0.12, 6.3, 0.26, 1.7, 0, { cast: false });
        }
      }
      addCollider(px - 2.7, px + 2, pz - 35.5, pz + 35.5);
      addCollider(px + 2, px + 14, pz - 30, pz + 30);
    }
    // szyb wentylacyjny na grzbiecie: dymi, choć od czterdziestu lat nic tędy nie jeździ
    {
      const vx = 552;
      const vz = -45;
      const vy = getTerrainHeight(vx, vz);
      addCyl(root, mats.brick, vx, vy + 3.2, vz, 2.7, 2.3, 8, 20);
      for (const [y, r] of [[0.2, 2.95], [6.2, 2.6], [7.3, 2.65]]) addCyl(root, mats.stone, vx, vy + y, vz, r, r, 0.4, 20);
      addCyl(root, mats.iron, vx, vy + 8.9, vz, 2.7, 0.3, 1.1, 20);
      for (let i = 0; i < 8; i++) addCyl(root, mats.iron, vx + Math.sin(i * 0.785) * 2.1, vy + 7.9, vz + Math.cos(i * 0.785) * 2.1, 0.07, 0.07, 1.2, 6, { cast: false });
      smokeSources.push({ x: vx, y: vy + 8.6, z: vz, strength: 1.5 });
      addCollider(vx - 2.8, vx + 2.8, vz - 2.8, vz + 2.8);
    }

    // ── Pociąg nr 47 ──
    const wx = 496;
    const ty = getTerrainHeight(wx, pz) + 0.02;
    const tender = makeWagonCoal();
    tender.position.set(507.0, ty, pz);
    tender.rotation.y = Math.PI / 2;
    root.add(tender);
    const loco = makeLoco();
    loco.position.set(515.6, ty, pz);
    loco.rotation.y = Math.PI / 2;
    root.add(loco);
    addPointLight(521, py + 3.6, pz, 0xffd08a, 16, 16);
    {
      const olive = new THREE.Color(0x66734c);
      const oliveDark = new THREE.Color(0x414a32);
      const g = new THREE.Group();
      g.position.set(wx, ty, pz);
      root.add(g);
      addBox(g, mats.rustDark, 0, 1.0, 0, 13.4, 0.32, 2.5);
      for (const bx of [-4.5, 4.5]) {
        for (const s of [-1, 1]) {
          addBox(g, mats.iron, bx, 0.62, s * 1.08, 3.3, 0.3, 0.14);
          for (const dx of [-1.05, 1.05]) {
            addCyl(g, mats.iron, bx + dx, 0.5, s * 0.86, 0.5, 0.5, 0.2, 12, { rx: Math.PI / 2 });
            addCyl(g, mats.ironPale, bx + dx, 0.5, s * 1.17, 0.13, 0.13, 0.12, 8, { rx: Math.PI / 2, cast: false });
          }
        }
      }
      addBox(g, mats.iron, 0, 0.72, 0, 3.6, 0.4, 1.5);
      const body = addBox(g, mats.painted, 0, 2.38, 0, 13.1, 2.42, 2.82);
      body.userData.tint = olive;
      for (const s of [-1, 1]) {
        for (let i = 0; i <= 20; i++) {
          const x = -6.5 + i * 0.65;
          if (s > 0 && Math.abs(x) < 0.8) continue;
          addBox(g, mats.painted, x, 1.78, s * 1.425, 0.05, 1.2, 0.04, 0, { cast: false }).userData.tint = oliveDark;
        }
        addBox(g, mats.brassDim, 0, 2.42, s * 1.43, 13.12, 0.07, 0.05, 0, { cast: false });
        addBox(g, mats.painted, 0, 3.52, s * 1.44, 13.3, 0.2, 0.1, 0, { cast: false }).userData.tint = oliveDark;
        for (const e of [-1, 1]) {
          addBox(g, mats.iron, e * 6.52, 2.38, s * 1.4, 0.1, 2.44, 0.1, 0, { cast: false });
          addCyl(g, mats.iron, e * 6.92, 1.12, s * 0.8, 0.15, 0.15, 0.4, 8, { rz: Math.PI / 2 });
          addCyl(g, mats.ironPale, e * 7.14, 1.12, s * 0.8, 0.23, 0.23, 0.06, 10, { rz: Math.PI / 2 });
        }
        for (const x of [-5.2, -3.4, 3.4, 5.2]) addWindowAt(wx + x, ty + 2.92, pz + s * 1.5, 0.95, 0.72, s > 0 ? 0 : Math.PI, x !== 5.2, { frame: new THREE.Color(0x5a4a34) });
        addSignBoard(g, makeSignTexture(['POCZTA · POCIĄG Nr 47'], { w: 1024, h: 96, bg: '#39432b', fg: '#dcb665', border: '#39432b', font: 'Georgia, serif' }), s * -4.3, 2.16, s * 1.47, 3.9, 0.36, s > 0 ? 0 : Math.PI);
      }
      // dach beczkowy z wywietrznikami
      const roof = addCyl(g, mats.roofTin, 0, 3.6, 0, 1.58, 1.58, 13.6, 20, { rz: Math.PI / 2 });
      roof.scale.set(0.62, 13.6, 1.6);
      roof.userData.tint = new THREE.Color(0x8d8b80);
      for (const x of [-4.6, -1.6, 4.6]) {
        addCyl(g, mats.iron, x, 4.28, 0, 0.14, 0.14, 0.34, 8);
        addCyl(g, mats.iron, x, 4.5, 0, 0.27, 0.08, 0.16, 10);
      }
      addCyl(g, mats.iron, 2.4, 4.5, -0.7, 0.11, 0.11, 0.95, 8);
      addCyl(g, mats.iron, 2.4, 5.0, -0.7, 0.2, 0.08, 0.14, 8);
      smokeSources.push({ x: wx + 2.4, y: ty + 5.05, z: pz - 0.7, strength: 0.5 });
      // mosiężna trąbka pocztowa
      addTorus(g, mats.brass, -1.5, 2.95, 1.47, 0.2, 0.045, { cast: false });
      addCyl(g, mats.brass, -1.2, 2.82, 1.48, 0.05, 0.12, 0.3, 10, { rz: 1.2, cast: false });
      // wejście: drzwi przesuwne, latarnie, schodki i peron z podkładów
      addDoor(g, 0, 1.16, 1.42, 1.3, 2.15, { lit: true, steps: 0 });
      addBox(g, mats.iron, 0.2, 3.44, 1.5, 3.4, 0.08, 0.08, 0, { cast: false });
      addBox(g, mats.painted, 1.5, 2.26, 1.49, 1.4, 2.1, 0.07, 0, { cast: false }).userData.tint = oliveDark;
      for (let i = 0; i < 4; i++) addBox(g, mats.woodPale, 0, 1.0 - i * 0.24, 1.72 + i * 0.3, 1.7, 0.09, 0.32);
      for (const s of [-1, 1]) addBox(g, mats.woodDark, s * 0.8, 0.56, 2.15, 0.09, 0.16, 1.5, 0, { rx: 0.67, cast: false });
      for (let i = 0; i < 9; i++) addBox(g, i % 2 ? mats.woodMid : mats.woodPale, 0, 0.02, 3.05 + i * 0.36, 4.6 - (i % 3) * 0.16, 0.14, 0.33, (i % 3 - 1) * 0.012, { cast: false });
      for (const s of [-1, 1]) {
        addCyl(g, mats.iron, s * 1.05, 3.3, 1.62, 0.13, 0.04, 0.12, 8, { cast: false });
        addCyl(g, mats.glowAmber, s * 1.05, 3.15, 1.62, 0.07, 0.09, 0.18, 8, { cast: false });
      }
      const halo = addHalo(g, glowTex, 0xffb867, 0, 2.7, 1.9, 5.2, 4.2, 0.42);
      flickers.push({ mat: halo.material as THREE.SpriteMaterial, base: 0.42, amp: 0.07, speed: 2.2, phase: 1 });
      addPointLight(wx, ty + 3.0, pz + 3.2, 0xffb867, 24, 17);
      // worki i skrzynki, których nikt już nie załadował
      for (const [sx, sz, r] of [[2.6, 2.5, 0.36], [3.25, 2.7, 0.33], [2.95, 2.55, 0.3]]) addSphere(g, mats.canvas, sx, sx === 2.95 ? 0.86 : 0.32, sz, r, 1, 1.25, 1);
      addCrate(wx - 3.0, pz + 2.6, 0.8, 0.2);
      addCrate(wx - 3.9, pz + 2.9, 0.62, -0.3);
    }
    addColliderCarved(489.2, 502.9, pz - 1.5, pz + 1.5);
    addCollider(502.9, 521.4, pz - 1.5, pz + 1.5);

    // ── plac przed portalem ──
    placeSemaphore(470.2, -26.6, Math.PI / 2, -0.45);
    placeSemaphore(481, -36.6, -Math.PI / 2, 0.3);
    addHouse({ x: 510, z: -22.5, w: 5.6, d: 4.6, h: 2.9, rotY: Math.PI, wallMat: mats.brick, roofMat: mats.roofTin, darkDoor: true, seed: 7, litRatio: 0.9 });
    // żuraw wodny
    {
      const g = new THREE.Group();
      g.position.set(506.5, getTerrainHeight(506.5, -47.6), -47.6);
      root.add(g);
      addCyl(g, mats.concreteDark, 0, 0.15, 0, 0.6, 0.5, 0.5, 12);
      addCyl(g, mats.rustDark, 0, 2.1, 0, 0.2, 0.16, 4.0, 12);
      addBox(g, mats.rustDark, 0, 4.0, 1.3, 0.24, 0.24, 3.0);
      addCyl(g, mats.canvas, 0, 3.4, 2.7, 0.11, 0.13, 1.2, 10);
      addTorus(g, mats.brassDim, 0.2, 1.5, 0, 0.26, 0.03, { ry: Math.PI / 2, cast: false });
    }
    // hałda węgla, stosy podkładów, skrzynie
    addSphere(root, mats.stoneDark, 511, 4.6, -52, 2.4, 1.4, 0.55, 1);
    for (const [sx, sz, ry] of [[483, -57, 0.3], [474, -36, 1.3]] as const) {
      const sy = getTerrainHeight(sx, sz);
      for (let l = 0; l < 3; l++) for (let i = 0; i < 4 - l; i++) addBox(root, mats.woodDark, sx + Math.cos(ry) * (i - 1.5 + l / 2) * 0.34, sy + 0.12 + l * 0.2, sz - Math.sin(ry) * (i - 1.5 + l / 2) * 0.34, 0.27, 0.19, 2.6, ry);
    }
    addLampPost(486.5, -32.8, { h: 4.4, poleMat: mats.iron, halo: 3 });
    addLampPost(504.5, -31.5, { h: 4.4, poleMat: mats.iron, halo: 3 });
    addBarrel(505.4, -24.6);
    addBarrel(506.2, -25.2, mats.rust);
    // las na grzbiecie
    scatterTrees({ x: 556, z: -42, rx: 34, rz: 58, n: 46, seed: 4701, minH: 5 }, (x, z, r, i) => {
      if (i % 3 === 0) addDeadTree(x, z, { h: 3.6 + r * 2.4, lean: 0.2 });
      else addBirch(x, z, 0.75 + r * 0.45, r);
    });
    scatterTrees({ x: 488, z: -44, rx: 50, rz: 42, inner: 0.62, n: 22, seed: 4702, minH: 2.7 }, (x, z, r) => addDeadTree(x, z, { h: 3 + r * 2.4, lean: 0.25 }));
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  10. SANATORIUM „BRZEZINA”
  // ═══════════════════════════════════════════════════════════════════════════
  function buildSanatorium(): void {
    const cx = -300;
    const front = -488;
    const D = 13;
    const cz = front - D / 2;
    const y0 = getTerrainHeight(cx, front);
    const FL = 3.35;
    const g = new THREE.Group();
    g.position.set(cx, y0, cz);
    root.add(g);
    const cream = new THREE.Color(0xe8e2ce);
    const panelTints = [0x7fa9a2, 0xe0d6b8, 0xc7985a, 0xe0d6b8].map((c) => new THREE.Color(c));
    const winFrame = new THREE.Color(0xd9d6c8);
    const H = FL * 4 + 0.7;
    const rnd = makeRng(1958);

    addBox(g, mats.stoneDark, 0, -0.5, 0, 57, 1.9, D + 0.9);
    for (const s of [-1, 1]) {
      addBox(g, mats.plaster, s * 16.6, H / 2 + 0.3, 0, 23.2, H, D).userData.tint = cream;
      addBox(g, mats.concreteDark, s * 16.6, H + 0.42, 0, 24.0, 0.3, D + 1.1);
      for (const [x, z, w, d] of [[s * 16.6, D / 2 + 0.3, 23.8, 0.2], [s * 16.6, -D / 2 - 0.3, 23.8, 0.2], [s * 28.4, 0, 0.2, D + 0.8]]) addBox(g, mats.plasterDim, x, H + 0.95, z, w, 0.8, d);
      for (let f = 1; f < 4; f++) addBox(g, mats.trim, s * 16.6, f * FL + 0.42, 0, 23.36, 0.16, D + 0.16, 0, { cast: false });
    }
    // trzon wejściowy — wyższy o piętro, z pionem okien klatki schodowej
    addBox(g, mats.plasterDim, 0, 9.4, 0.2, 10.2, 18.6, D + 1.6);
    addBox(g, mats.concreteDark, 0, 18.85, 0.2, 11.2, 0.34, D + 2.6);
    const zc = D / 2 + 1.0;
    for (const s of [-1, 1]) addBox(g, mats.concrete, s * 2.6, 10.8, zc + 0.14, 0.5, 12.6, 0.5);
    for (let i = 0; i < 4; i++) addWindowAt(cx, y0 + 6.2 + i * 3.1, cz + zc + 0.1, 4.4, 2.75, 0, i === 1, { bare: true });

    // balkony: skrzydła po sześć osi na trzech piętrach
    for (const s of [-1, 1]) {
      for (let c = 0; c < 6; c++) {
        const bx = s * (7.1 + c * 3.8);
        for (let f = 1; f < 4; f++) {
          const by = f * FL + 0.42;
          const q = rnd();
          const lit = q > 0.86;
          addWindowAt(cx + bx - 0.5, y0 + by + 1.5, front + 0.1, 1.9, 1.95, 0, lit, { frame: winFrame });
          addBox(g, mats.woodDark, bx + 1.12, by + 1.2, D / 2 + 0.05, 0.86, 2.25, 0.1, 0, { cast: false });
          if (s > 0 && c === 4 && f === 3) continue; // oberwany balkon
          const tilt = s > 0 && c === 4 && f === 2 ? -0.1 : 0;
          addBox(g, mats.concrete, bx, by - 0.02, D / 2 + 0.82, 3.72, 0.17, 1.66, 0, { rx: -tilt });
          addBox(g, mats.plasterDim, bx - 1.83, by + 1.2, D / 2 + 0.78, 0.12, 2.4, 1.5, 0, { cast: false });
          if (c === 5) addBox(g, mats.plasterDim, bx + 1.83, by + 1.2, D / 2 + 0.78, 0.12, 2.4, 1.5, 0, { cast: false });
          if (q < 0.17) {
            // wypadła płyta: zostały pręty
            for (let i = 0; i < 9; i++) addBox(g, mats.rust, bx - 1.6 + i * 0.4, by + 0.5, D / 2 + 1.6, 0.04, 0.95, 0.04, 0, { cast: false });
          } else {
            addBox(g, mats.trim, bx, by + 0.52, D / 2 + 1.6, 3.5, 0.86, 0.09, 0, { rx: tilt * 0.6 }).userData.tint = panelTints[(c + f * (s > 0 ? 3 : 1)) % 4];
          }
          addBox(g, mats.iron, bx, by + 1.06, D / 2 + 1.6, 3.62, 0.07, 0.09, 0, { cast: false });
          if (q > 0.4 && q < 0.55) addBox(g, mats.canvasRed, bx + 0.6, by + 0.7, D / 2 + 1.67, 0.9, 1.0, 0.03, 0, { cast: false });
        }
      }
      // parter: wysokie okna sal
      for (let c = 0; c < 5; c++) addWindowAt(cx + s * (8.2 + c * 4.4), y0 + 2.05, front + 0.1, 3.0, 2.3, 0, s < 0 && c % 2 === 0, { frame: winFrame });
      // szczyty i tył
      for (let f = 0; f < 4; f++) addWindowAt(cx + s * 28.3, y0 + f * FL + 2.05, cz, 1.6, 1.7, (s * Math.PI) / 2, false, { frame: winFrame });
      for (let c = 0; c < 6; c++) for (let f = 0; f < 4; f++) addWindowAt(cx + s * (7.4 + c * 3.8), y0 + f * FL + 2.1, cz - D / 2 - 0.1, 2.2, 1.5, Math.PI, rnd() > 0.93, { frame: winFrame });
    }

    // weranda zachodnia: płyta na słupach, leżaki
    addBox(g, mats.concrete, -16.6, 3.42, D / 2 + 1.75, 23.2, 0.22, 3.4);
    for (let i = 0; i <= 6; i++) addCyl(g, mats.concrete, -27.8 + i * 3.72, 1.6, D / 2 + 3.2, 0.15, 0.15, 3.7, 10);
    addBox(g, mats.paving, -16.6, 0.02, D / 2 + 1.8, 23.4, 0.2, 3.6, 0, { cast: false });
    for (let i = 0; i < 6; i++) {
      const x = -26 + i * 3.7;
      const lying = i === 3;
      addBox(g, mats.woodPale, x, lying ? 0.2 : 0.42, D / 2 + 1.6, 0.66, 0.06, 1.3, 0.05 * i, { rx: 0.1, cast: false });
      addBox(g, mats.canvas, x, lying ? 0.28 : 0.78, D / 2 + 0.85, 0.6, 0.05, 0.85, 0.05 * i, { rx: 0.9, cast: false });
      for (const s of [-1, 1]) if (!lying) addBox(g, mats.woodPale, x + s * 0.3, 0.22, D / 2 + 1.6, 0.05, 0.42, 1.0, 0, { cast: false });
    }
    // wejście główne pod daszkiem
    addBox(g, mats.concrete, 0, 3.75, zc + 2.0, 8.4, 0.26, 4.2, 0, { rx: -0.05 });
    for (const s of [-1, 1]) addCyl(g, mats.iron, s * 3.4, 1.75, zc + 3.4, 0.11, 0.11, 3.8, 8, { rz: s * 0.16 });
    for (const s of [-1, 1]) addDoor(g, s * 0.95, 0.42, zc, 1.7, 2.5, { lit: true, steps: 0 });
    for (let i = 0; i < 3; i++) addBox(g, mats.stone, 0, 0.28 - i * 0.17, zc + 0.8 + i * 0.45, 6.4 + i * 0.7, 0.2, 1.7, 0, { cast: false });
    addPointLight(cx, y0 + 3.1, front + 3.4, 0xffc58a, 22, 18);
    const door = addHalo(g, glowTex, 0xffc58a, 0, 2.2, zc + 0.8, 6.4, 4.2, 0.36);
    flickers.push({ mat: door.material as THREE.SpriteMaterial, base: 0.36, amp: 0.09, speed: 3.7, phase: 0.6 });
    addSignBoard(g, makeSignTexture(['SANATORIUM „BRZEZINA”'], { w: 1024, h: 120, bg: '#d8d0b8', fg: '#33504c', border: '#d8d0b8', font: 'Arial, sans-serif' }), 0, 4.4, zc + 0.12, 8.6, 1.0);
    // neon na dachu: litery na stelażu, połowa zgasła
    {
      const letters = 'BRZEZINA';
      for (let i = 0; i < letters.length; i++) {
        const dead = i === 2 || i === 5;
        const x = -10.5 + i * 3;
        const m = new THREE.MeshBasicMaterial({ map: makeStencilTexture(letters[i], '#ffffff', 192, 224), transparent: true, alphaTest: 0.25, side: THREE.DoubleSide, color: dead ? 0x5d6660 : 0xa9e8d2 });
        const s = new THREE.Mesh(UNIT_PLANE, applyAtmosphere(m, {}));
        s.position.set(x, 20.9 + (i === 5 ? -0.35 : 0), 5.2);
        s.scale.set(2.6, 3.1, 1);
        s.rotation.z = i === 5 ? -0.22 : 0;
        g.add(s);
        addBox(g, mats.rustDark, x, 20.6, 5.05, 0.08, 3.6, 0.08, 0, { cast: false });
        if (!dead) addHalo(g, glowTex, 0x8fe0c8, x, 20.9, 5.4, 4.4, 4.6, 0.16);
      }
      for (const y of [19.5, 22.3]) addBox(g, mats.rustDark, 0, y, 5.05, 23.6, 0.1, 0.1, 0, { cast: false });
      for (const x of [-10.5, -6.2]) addCyl(g, mats.rustDark, x, 16.9, 5.0, 0.07, 0.07, 5.4, 6, { cast: false });
      for (const x of [6.2, 10.5]) addCyl(g, mats.rustDark, x, 16.9, 5.0, 0.07, 0.07, 5.4, 6, { cast: false });
    }
    // dach: zbiornik, maszynownia windy, kominy, antena
    addCyl(g, mats.rust, -15, H + 2.0, -1.5, 1.7, 1.7, 2.6, 18);
    for (const [x, z] of [[-16.2, -2.6], [-13.8, -2.6], [-16.2, -0.4], [-13.8, -0.4]]) addBox(g, mats.iron, x, H + 0.6, z, 0.12, 0.9, 0.12, 0, { cast: false });
    addBox(g, mats.brick, 14, H + 1.7, -2, 1.1, 2.6, 2.4);
    addBox(g, mats.concreteDark, 14, H + 3.05, -2, 1.4, 0.18, 2.7);
    addBox(g, mats.plasterDim, 22, H + 1.3, 1, 3, 1.7, 2.6);
    addCyl(g, mats.ironPale, 3.6, 21.2, -3, 0.05, 0.03, 4.6, 6, { cast: false });
    // gruz pod oberwanym balkonem
    for (let i = 0; i < 9; i++) addBox(g, i % 3 ? mats.concrete : mats.brick, 21.2 + rnd() * 3, 0.15 + rnd() * 0.25, D / 2 + 1 + rnd() * 2.2, 0.5 + rnd() * 1.1, 0.25 + rnd() * 0.25, 0.4 + rnd() * 0.7, rnd() * 3, { rx: rnd() * 0.5, rz: rnd() * 0.5 });
    addColliderCarved(cx - 28.6, cx + 28.6, cz - D / 2 - 0.5, front + 0.35);

    // ── wyschnięty basen ──
    {
      const bx = -254;
      const bz = -470.5;
      const floor = getTerrainHeight(bx - 9.5, bz) + 0.14;
      const b = new THREE.Group();
      b.position.set(bx, floor, bz);
      root.add(b);
      const tile = new THREE.Color(0xa9d3cd).multiplyScalar(1.7);
      addBox(b, mats.paving, 0, -0.5, 0, 18, 1.0, 8.6, 0, { cast: false }).userData.tint = tile;
      for (const s of [-1, 1]) {
        addBox(b, mats.paving, 0, 0.1, s * 4.4, 18.6, 2.6, 0.36).userData.tint = tile;
        addBox(b, mats.paving, s * 9.15, 0.1, 0, 0.36, 2.6, 8.8).userData.tint = tile;
        addBox(b, mats.concrete, 0, 1.45, s * 4.62, 19.6, 0.16, 0.95);
        addBox(b, mats.concrete, s * 9.4, 1.45, 0, 0.95, 0.16, 10.2);
        addBox(b, mats.concreteDark, 0, -0.6, s * 5.0, 19.4, 3.9, 0.3);
        addBox(b, mats.concreteDark, s * 9.75, -0.6, 0, 0.3, 3.9, 10.2);
      }
      const line = new THREE.Color(0x39545c);
      for (const z of [-2.2, 0, 2.2]) addBox(b, mats.trim, 0, 0.02, z, 16.4, 0.03, 0.22, 0, { cast: false }).userData.tint = line;
      // liście i sól na dnie, przewrócony leżak
      for (let i = 0; i < 14; i++) addSphere(b, i % 4 ? mats.rope : mats.salt, -8 + rnd() * 16, 0, -3.6 + rnd() * 7.2, 0.5 + rnd() * 0.7, 1.3, 0.13, 1, { cast: false });
      for (const s of [-1, 1]) {
        addCyl(b, mats.ironPale, 8.75, 0.9, s * 0.32 - 2.6, 0.035, 0.035, 2.3, 8, { cast: false });
        addTorus(b, mats.ironPale, 9.1, 2.0, s * 0.32 - 2.6, 0.35, 0.035, { cast: false });
      }
      for (let i = 0; i < 4; i++) addBox(b, mats.ironPale, 8.72, 0.25 + i * 0.36, -2.6, 0.06, 0.04, 0.6, 0, { cast: false });
      // wieżyczka do skoków
      for (const s of [-1, 1]) {
        addBox(b, mats.concrete, -10.6, 1.4, s * 0.75, 0.3, 4.8, 0.3);
        addCyl(b, mats.rust, -10.2, 4.35, s * 0.75, 0.03, 0.03, 0.95, 6, { cast: false });
        addBox(b, mats.rust, -9.6, 4.8, s * 0.75, 2.4, 0.05, 0.05, 0, { cast: false });
      }
      addBox(b, mats.concrete, -10.2, 3.8, 0, 2.0, 0.2, 1.9);
      addBox(b, mats.woodPale, -8.2, 3.94, 0, 3.6, 0.08, 0.55, 0, { rz: -0.05 });
      for (let i = 0; i < 8; i++) addBox(b, mats.rust, -11.2, 0.0 + i * 0.48, 0, 0.05, 0.05, 1.3, 0, { cast: false });
      addSignBoard(b, makeSignTexture(['GŁĘBOKOŚĆ 1,80'], { w: 512, h: 96, bg: '#d5dfd8', fg: '#2f5560', border: '#2f5560' }), 0, 0.92, 4.2, 2.6, 0.48, Math.PI);
      addCollider(bx - 11.6, bx + 10, bz - 5.2, bz + 5.2);
    }

    // ── plac zabaw: rdzewiejąca huśtawka i karuzela ──
    {
      const sx = -343;
      const sz = -478;
      const sy = getTerrainHeight(sx, sz);
      const f = new THREE.Group();
      f.position.set(sx, sy, sz);
      f.rotation.y = 0.35;
      root.add(f);
      const HB = 2.75;
      for (const s of [-1, 1]) {
        for (const e of [-1, 1]) addCyl(f, mats.rust, s * 2.35, HB / 2, e * 0.62, 0.055, 0.055, HB + 0.35, 8, { rx: -e * 0.44 });
        addBox(f, mats.rustDark, s * 2.35, 1.0, 0, 0.06, 0.06, 1.6, 0, { cast: false });
      }
      addCyl(f, mats.rust, 0, HB, 0, 0.06, 0.06, 4.9, 8, { rz: Math.PI / 2 });
      for (const [k, x] of [-1.15, 1.15].entries()) {
        const p = new THREE.Group();
        p.position.set(x, HB - 0.05, 0);
        p.userData.dynamic = true;
        f.add(p);
        for (const s of [-1, 1]) addCyl(p, mats.rust, s * 0.26, -1.05, 0, 0.014, 0.014, 2.1, 6, { cast: false });
        addBox(p, k ? mats.woodMid : mats.woodPale, 0, -2.12, 0, 0.62, 0.05, 0.26);
        pendulums.push({ obj: p, axis: 'x', amp: k ? 0.36 : 0.12, speed: 1.9, phase: k * 1.3 });
      }
      const kx = -347;
      const kz = -472;
      const kc = new THREE.Group();
      kc.position.set(kx, getTerrainHeight(kx, kz) + 0.35, kz);
      kc.userData.dynamic = true;
      kc.userData.solid = true;
      root.add(kc);
      addCyl(kc, mats.rustDark, 0, 0, 0, 1.5, 1.5, 0.1, 20);
      addCyl(kc, mats.rust, 0, 0.5, 0, 0.09, 0.09, 1.1, 8);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        addCyl(kc, mats.rust, Math.sin(a) * 1.35, 0.42, Math.cos(a) * 1.35, 0.03, 0.03, 0.84, 6, { cast: false });
        addBox(kc, mats.rust, Math.sin(a) * 0.7, 0.84, Math.cos(a) * 0.7, 0.05, 0.05, 1.35, a, { cast: false });
      }
      beams.push({ obj: kc, mode: 'sweep', speed: 0.21, amp: 0.9, phase: 1, baseRot: 0 });
    }

    // ── żeliwna altana ──
    {
      const ax = -312;
      const az = -454;
      const a = new THREE.Group();
      a.position.set(ax, getTerrainHeight(ax, az), az);
      root.add(a);
      addCyl(a, mats.paving, 0, 0.0, 0, 3.4, 3.4, 0.14, 8, { cast: false });
      for (let i = 0; i < 8; i++) {
        const an = ((i + 0.5) / 8) * Math.PI * 2;
        const x = Math.sin(an) * 2.95;
        const z = Math.cos(an) * 2.95;
        addCyl(a, mats.iron, x, 1.45, z, 0.075, 0.06, 2.9, 10);
        addCyl(a, mats.iron, x, 0.15, z, 0.15, 0.1, 0.3, 10, { cast: false });
        const an2 = ((i + 1) / 8) * Math.PI * 2;
        const mx = Math.sin(an2) * 2.72;
        const mz = Math.cos(an2) * 2.72;
        addBox(a, mats.iron, mx, 2.82, mz, 2.2, 0.22, 0.06, an2, { cast: false });
        if (i % 4 !== 1) {
          for (const y of [0.3, 0.92]) addBox(a, mats.iron, mx, y, mz, 2.2, 0.06, 0.05, an2, { cast: false });
          for (let k = -3; k <= 3; k++) addBox(a, mats.iron, mx + Math.cos(an2) * k * 0.3, 0.6, mz - Math.sin(an2) * k * 0.3, 0.03, 0.6, 0.03, an2 + 0.78, { cast: false });
        }
      }
      addCyl(a, mats.roofCopper, 0, 3.65, 0, 3.6, 0.3, 1.5, 8);
      addSphere(a, mats.brassDim, 0, 4.6, 0, 0.2);
      addCyl(a, mats.brassDim, 0, 5.1, 0, 0.04, 0.02, 0.9, 6, { cast: false });
      addHangingLantern(ax, getTerrainHeight(ax, az) + 3.0, az, { amp: 0.09 });
    }
    // źródełko: kamienna nisza w skarpie
    {
      const nx = -270.4;
      const nz = -476.4;
      const ny = getTerrainHeight(nx, nz);
      addBox(root, mats.stone, nx, ny + 0.8, nz, 2.6, 2.0, 0.7, -0.6);
      addGable(root, mats.stoneDark, nx, ny + 1.8, nz, 3.0, 0.7, 1.0, -0.6);
      addCyl(root, mats.brassDim, nx - 0.3, ny + 1.0, nz + 0.45, 0.05, 0.05, 0.5, 8, { rx: 1.4, cast: false });
      addBox(root, mats.stoneDark, nx - 0.55, ny + 0.2, nz + 0.75, 1.3, 0.5, 0.8, -0.6);
    }
    addLampPost(-306.5, -468.5, { h: 3.9, poleMat: mats.iron, color: 0xffd6a0 });
    addLampPost(-281.5, -466.5, { h: 3.9, poleMat: mats.iron, color: 0xffd6a0 });
    addLampPost(-300.5, -447.5, { h: 3.9, poleMat: mats.iron, color: 0xffd6a0 });
    for (const [bx, bz, r] of [[-316, -466.5, 0.05], [-284.5, -471, -0.1], [-319.5, -474.5, 0.4]] as const) {
      const by = getTerrainHeight(bx, bz);
      for (const s of [-1, 1]) addBox(root, mats.concrete, bx + Math.cos(r) * s * 0.8, by + 0.2, bz - Math.sin(r) * s * 0.8, 0.16, 0.44, 0.5, r);
      for (const k of [-0.15, 0.05, 0.25]) addBox(root, mats.woodPale, bx + Math.sin(r) * k, by + 0.45, bz + Math.cos(r) * k, 2.1, 0.05, 0.16, r, { cast: false });
    }
    // ── brzezina ──
    const lawn = (x: number, z: number): boolean => Math.abs(x + 300) < 30 && z > -487 && z < -462;
    scatterTrees({ x: -302, z: -478, rx: 98, rz: 74, inner: 0.3, n: 165, seed: 1958, clear: 3.4, minH: 5, skip: lawn }, (x, z, r) => addBirch(x, z, 0.85 + r * 0.55, r));
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  11. ELEKTROWNIA WODNA — Zapora 47
  // ═══════════════════════════════════════════════════════════════════════════
  function buildDam(): void {
    const { x0, x1, z: faceZ, crest } = DAM_FACE;
    const len = x1 - x0;
    const TH = 4.4;
    const midX = (x0 + x1) / 2;
    const bays = 8;
    const bw = len / bays;
    // ── mur czołowy ──
    for (let i = 0; i < bays; i++) {
      const x = x0 + (i + 0.5) * bw;
      addBox(root, i % 2 ? mats.concrete : mats.concreteDark, x, crest / 2 - 0.4, faceZ - TH / 2, bw, crest + 0.9, TH);
      // szwy szalunku
      for (const y of [3.2, 5.8, 8.4]) addBox(root, mats.concreteDark, x, y, faceZ + 0.02, bw, 0.1, 0.1, 0, { cast: false });
    }
    addBox(root, mats.concrete, midX, crest + 0.16, faceZ - TH / 2 + 0.25, len + 0.8, 0.34, TH + 0.9);
    addBox(root, mats.concrete, midX, crest + 0.86, faceZ + 0.42, len + 0.8, 1.1, 0.34);
    addBox(root, mats.stone, midX, crest + 1.46, faceZ + 0.42, len + 1, 0.14, 0.56, 0, { cast: false });
    // przypory
    const profile = polyGeometry([
      [[-0.9, 0, 0], [-0.9, 0, 4.2], [-0.9, crest - 0.2, 0.5], [-0.9, crest - 0.2, 0]],
      [[0.9, 0, 4.2], [0.9, 0, 0], [0.9, crest - 0.2, 0], [0.9, crest - 0.2, 0.5]],
      [[-0.9, 0, 4.2], [0.9, 0, 4.2], [0.9, crest - 0.2, 0.5], [-0.9, crest - 0.2, 0.5]],
      [[-0.9, crest - 0.2, 0.5], [0.9, crest - 0.2, 0.5], [0.9, crest - 0.2, 0], [-0.9, crest - 0.2, 0]],
    ]);
    for (let i = 0; i <= bays; i++) {
      const m = new THREE.Mesh(profile, mats.concrete);
      m.position.set(x0 + i * bw + (i === 0 ? 0.9 : i === bays ? -0.9 : 0), 0.2, faceZ);
      m.castShadow = true;
      m.receiveShadow = true;
      root.add(m);
    }
    // trzy przelewy z zasuwami w środku muru
    for (const i of [2, 3, 4]) {
      const x = x0 + (i + 0.5) * bw;
      addBox(root, mats.iron, x, 8.6, faceZ + 0.12, 11.4, 4.6, 0.3);
      addBox(root, mats.rust, x, 8.5, faceZ + 0.32, 10.6, 4.0, 0.24);
      for (let k = -4; k <= 4; k++) addBox(root, mats.rustDark, x + k * 1.25, 8.5, faceZ + 0.5, 0.18, 4.0, 0.22, 0, { cast: false });
      for (const y of [6.9, 8.5, 10.1]) addBox(root, mats.rustDark, x, y, faceZ + 0.56, 10.6, 0.22, 0.2, 0, { cast: false });
      // próg zrzutowy i mokry język glonów
      addBox(root, mats.concrete, x, 6.0, faceZ + 0.8, 12, 0.5, 1.8);
      addBox(root, mats.concreteDark, x, 3.0, faceZ + 0.5, 9.4, 5.8, 0.9, 0, { rx: -0.1 }).userData.tint = new THREE.Color(0x7d8a70);
      // wyciągarka na koronie
      const wy = crest + 0.33;
      for (const s of [-1, 1]) addBox(root, mats.iron, x + s * 2.6, wy + 1.3, faceZ - 1.4, 0.3, 2.6, 0.3);
      addBox(root, mats.iron, x, wy + 2.65, faceZ - 1.4, 6.0, 0.36, 0.7);
      addCyl(root, mats.rustDark, x, wy + 3.15, faceZ - 1.4, 0.42, 0.42, 1.8, 14, { rz: Math.PI / 2 });
      addTorus(root, mats.brassDim, x + 1.3, wy + 1.4, faceZ - 1.4, 0.62, 0.06, { ry: Math.PI / 2 });
      for (const s of [-1, 1]) addCyl(root, mats.iron, x + s * 1.9, wy + 0.8, faceZ + 0.1, 0.05, 0.05, 4.6, 6, { cast: false });
    }
    // napis widoczny z drogi
    {
      const m = applyAtmosphere(
        new THREE.MeshStandardMaterial({ map: makeStencilTexture('ZAPORA 47', '#ded6bf'), transparent: true, depthWrite: false, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
        {},
      );
      for (const x of [x0 + 1.5 * bw, x0 + 6.5 * bw]) {
        const s = new THREE.Mesh(UNIT_PLANE, m);
        s.position.set(x, 7.6, faceZ + 0.06);
        s.scale.set(11.6, 2.4, 1);
        s.receiveShadow = true;
        root.add(s);
      }
    }
    // barierka od strony zbiornika i lampy
    for (let i = 0; i <= 56; i++) {
      const x = x0 + (i / 56) * len;
      addBox(root, mats.ironPale, x, crest + 0.86, faceZ - TH - 0.1, 0.06, 1.1, 0.06, 0, { cast: false });
    }
    for (const y of [0.85, 1.4]) addBox(root, mats.ironPale, midX, crest + y, faceZ - TH - 0.1, len, 0.06, 0.06, 0, { cast: false });
    for (const x of [-86, -52, -30, 34]) addLampPost(x, faceZ - TH - 1.1, { h: 4.6, poleMat: mats.ironPale, color: 0xffcf96, halo: 3 });
    addColliderCarved(x0 - 0.3, x1 + 0.3, faceZ - TH, faceZ + 0.6);
    // odcinki muru przy przyczółkach: skrzydła schodzące w skarpę
    for (const [x, s] of [[x0, -1], [x1, 1]] as const) {
      for (let i = 0; i < 3; i++) addBox(root, mats.concrete, x + s * (1.6 + i * 3.2), crest - 2.4 - i * 1.5, faceZ - TH / 2, 3.2, crest - 3.2, TH - 0.6);
    }

    // ── wieże zasuw i kraty ──
    // suwnica przechodzi nad A-47 (x 3–17), a krata kończy się przed barierą drogi
    const tz = -583.5;
    const towers: XZ[] = [[-22, tz], [22.4, tz]];
    const grateEnd = 1.6;
    for (const [tx, z] of towers) {
      const g = new THREE.Group();
      g.position.set(tx, crest, z);
      root.add(g);
      addBox(g, mats.concrete, 0, 4.4, 0, 5.4, 12.8, 6.6);
      for (const s of [-1, 1]) addBox(g, mats.concreteDark, s * 1.9, 4.6, 3.4, 0.5, 12.4, 0.5);
      addBox(g, mats.concreteDark, 0, 10.95, 0, 7.0, 0.4, 8.2);
      addBox(g, mats.plasterDim, 0, 12.5, 0, 6.2, 2.9, 7.4);
      addBox(g, mats.concreteDark, 0, 14.1, 0, 7.2, 0.32, 8.4);
      for (const [x, z2, ry, w] of [[0, 3.8, 0, 5.4], [0, -3.8, Math.PI, 5.4], [3.2, 0, Math.PI / 2, 6.6], [-3.2, 0, -Math.PI / 2, 6.6]] as const) addWindowAt(tx + x, crest + 12.6, z + z2, w, 1.4, ry, z2 > 0, { bare: true });
      addDoor(g, 0, 0.1, 3.32, 1.2, 2.2, { tint: new THREE.Color(0x5d6b60), steps: 1 });
      addBox(g, mats.iron, 0, 6.6, 3.36, 1.5, 1.5, 0.08, 0, { cast: false });
      addCyl(g, mats.ironPale, 2.4, 15.7, -2.5, 0.06, 0.03, 3.2, 6, { cast: false });
      addCollider(tx - 2.8, tx + 2.8, z - 3.5, z + 3.5);
    }
    addWarningLamp(24.8, crest + 17.4, tz - 2.5, 5, 3.4, 1.2);
    {
      // stalowy pomost suwnicy między wieżami
      const a = towers[0][0] + 2.7;
      const b = towers[1][0] - 2.7;
      const w = b - a;
      const x = (a + b) / 2;
      for (const s of [-1, 1]) {
        for (const y of [7.4, 9.2]) addBox(root, mats.rust, x, crest + y, tz + s * 1.3, w, 0.24, 0.2);
        const n = 14;
        for (let i = 0; i < n; i++) addBox(root, mats.rustDark, a + ((i + 0.5) / n) * w, crest + 8.3, tz + s * 1.3, Math.hypot(w / n, 1.8), 0.12, 0.1, 0, { rz: (i % 2 ? 1 : -1) * Math.atan2(1.8, w / n), cast: false });
      }
      addBox(root, mats.ironPale, x, crest + 9.36, tz, w, 0.1, 2.8);
      addBox(root, mats.rustDark, x - 8, crest + 9.9, tz, 2.4, 1.0, 2.2);
      for (const s of [-1, 1]) addCyl(root, mats.iron, x - 8 + s * 0.3, crest + 6.6, tz, 0.03, 0.03, 5.6, 6, { cast: false });
      addBox(root, mats.iron, x - 8, crest + 3.6, tz, 0.9, 0.7, 0.5);
      // kraty przelewu
      const gw = grateEnd - a;
      for (let i = 0; i <= 40; i++) addBox(root, mats.iron, a + 0.3 + (i / 40) * (gw - 0.6), crest + 1.1, tz + 1.4, 0.09, 3.2, 0.09, 0, { rx: -0.16, cast: i % 2 === 0 });
      for (const y of [0.3, 1.5, 2.6]) addBox(root, mats.rustDark, a + gw / 2, crest + y, tz + 1.4 + (y - 1.1) * -0.16, gw, 0.16, 0.18);
      addBox(root, mats.concrete, grateEnd, crest + 1.2, tz + 1.2, 0.5, 3.6, 0.6);
      addCollider(a, grateEnd + 0.25, tz - 1, tz + 2);
    }

    // ── hala turbin ──
    {
      const hx = -56;
      const hz = -565;
      const w = 40;
      const d = 21;
      const h = 12.4;
      const y = getTerrainHeight(hx, hz);
      const g = new THREE.Group();
      g.position.set(hx, y, hz);
      root.add(g);
      addBox(g, mats.stoneDark, 0, 0.1, 0, w + 0.9, 2.2, d + 0.9);
      addBox(g, mats.brick, 0, h / 2, 0, w, h, d);
      addBox(g, mats.concrete, 0, h - 0.55, 0, w + 0.7, 1.2, d + 0.7);
      addBox(g, mats.concrete, 0, 1.8, 0, w + 0.3, 0.4, d + 0.3, 0, { cast: false });
      addRoof(g, mats.roofTin, { y: h, w: w - 1, d: d - 0.6, h: 2.9, side: 0.5, eave: 0.5, gable: mats.brick, rafters: false, gutter: false });
      // świetlik kalenicowy
      addBox(g, mats.rustDark, 0, h + 3.4, 0, 26, 1.4, 3.2);
      addGable(g, mats.roofTin, 0, h + 4.1, 0, 27, 0.7, 4);
      for (const s of [-1, 1]) addWindowAt(hx, y + h + 3.45, hz + s * 1.68, 24, 0.9, s > 0 ? 0 : Math.PI, true, { bare: true });
      const n = 7;
      for (let i = 0; i <= n; i++) {
        const x = -w / 2 + 1 + (i / n) * (w - 2);
        for (const s of [-1, 1]) addBox(g, mats.concrete, x, h / 2, s * (d / 2 + 0.2), 1.1, h, 0.7);
        if (i === n) continue;
        const wx = hx + x + (w - 2) / n / 2;
        for (const s of [-1, 1]) for (let k = 0; k < 3; k++) addWindowAt(wx, y + 3.5 + k * 2.62, hz + s * (d / 2 + 0.1), 3.4, 2.5, s > 0 ? 0 : Math.PI, (i * 3 + k + (s > 0 ? 0 : 1)) % 4 !== 0, { bare: true });
      }
      // brama montażowa od wschodu
      addBox(g, mats.iron, w / 2 + 0.08, 3.1, 1.5, 0.3, 5.6, 5.4);
      for (const s of [-1, 1]) {
        addBox(g, mats.painted, w / 2 + 0.26, 2.95, 1.5 + s * 1.25, 0.12, 5.1, 2.4, 0, { cast: false }).userData.tint = new THREE.Color(0x5b7568);
        for (const k of [0.9, 2.9, 4.9]) addBox(g, mats.iron, w / 2 + 0.34, k, 1.5 + s * 1.25, 0.06, 0.12, 2.4, 0, { cast: false });
      }
      addSignBoard(g, makeSignTexture(['HALA TURBIN'], { w: 768, h: 112, bg: '#3a4640', fg: '#e6dcc0', border: '#c8a258', font: 'Arial, sans-serif' }), w / 2 + 0.42, 6.9, 1.5, 5.4, 0.8, Math.PI / 2);
      addSignBoard(g, makeSignTexture(['WYSOKIE NAPIĘCIE', 'NIE DOTYKAĆ'], { w: 512, h: 200, bg: '#d8b63a', fg: '#241c12', border: '#241c12', font: 'Arial, sans-serif' }), w / 2 + 0.42, 2.2, -4.2, 1.7, 0.66, Math.PI / 2);
      for (const x of [-12, 12]) {
        addCyl(g, mats.rust, x, h + 3.0, -5.6, 0.5, 0.5, 3.6, 12);
        addCyl(g, mats.rustDark, x, h + 5.0, -5.6, 0.85, 0.3, 0.6, 12);
      }
      addPointLight(hx + w / 2 + 2, y + 4.5, hz + 1.5, 0xffc78a, 20, 18);
      addColliderCarved(hx - w / 2 - 0.6, hx + w / 2 + 0.6, hz - d / 2 - 0.7, hz + d / 2 + 0.7);
    }

    // ── rozdzielnia: transformatory, izolatory, ogrodzenie ──
    const yard: XZ[] = [[35.5, -561.5], [35.5, -567]];
    for (const [x, z] of yard) {
      const g = new THREE.Group();
      g.position.set(x, getTerrainHeight(x, z), z);
      root.add(g);
      addBox(g, mats.concrete, 0, 0.1, 0, 4.4, 0.6, 3.2);
      addBox(g, mats.painted, 0, 1.6, 0, 2.6, 2.4, 1.7).userData.tint = new THREE.Color(0x6d7a72);
      for (const s of [-1, 1]) for (let i = 0; i < 8; i++) addBox(g, mats.ironPale, -1.05 + i * 0.3, 1.5, s * 1.06, 0.07, 1.9, 0.42, 0, { cast: false });
      addCyl(g, mats.rust, 1.5, 3.3, 0, 0.36, 0.36, 1.5, 12, { rx: Math.PI / 2 });
      for (const k of [-0.8, 0, 0.8]) for (let i = 0; i < 5; i++) addCyl(g, mats.brassDim, k, 2.95 + i * 0.2, 0, 0.17 - i * 0.012, 0.1, 0.16, 10, { cast: false });
      addCollider(x - 2.2, x + 2.2, z - 1.7, z + 1.7);
    }
    for (const x of [39.5, 45.5]) {
      const gy = getTerrainHeight(x, -564);
      addBox(root, mats.concrete, x, gy + 3.2, -564, 0.34, 6.8, 0.34);
    }
    addBox(root, mats.rustDark, 42.5, crest + 6.5, -564, 7.4, 0.26, 0.3);
    for (const x of [40.4, 42.5, 44.6]) {
      addCyl(root, mats.brassDim, x, crest + 6.0, -564, 0.14, 0.09, 0.8, 10, { cast: false });
      addWire([x, crest + 5.6, -564], [35.5 + (x - 42.5) * 0.38, crest + 4.0, -561.5], 0.4, 5);
    }

    // ── linia wysokiego napięcia ku miastu ──
    const pylon = batch(makePylonGeometry(), instMat(tex.metal, 0x8a8d86, 1.4, { metalness: 0.35, roughness: 0.8 }), true, 900);
    const line: XZ[] = [[54, -572], [84, -528], [118, -482], [150, -430], [178, -376], [196, -322]];
    let prev: { x: number; y: number; z: number; a: number } | null = null;
    line.forEach(([x, z], i) => {
      const n = line[Math.min(i + 1, line.length - 1)];
      const p = line[Math.max(i - 1, 0)];
      const a = Math.atan2(n[0] - p[0], n[1] - p[1]);
      const y = getTerrainHeight(x, z);
      const lean = i === 3 ? 0.07 : 0;
      pushInstance(pylon, x, y, z, 1, 1, 1, a, 0, lean, new THREE.Color(1, 1, 1));
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const ox = Math.cos(a) * sx * 2.2 + Math.sin(a) * sz * 2.2;
        const oz = -Math.sin(a) * sx * 2.2 + Math.cos(a) * sz * 2.2;
        addBox(root, mats.concrete, x + ox, getTerrainHeight(x + ox, z + oz) - 0.05, z + oz, 0.8, 1.1, 0.8, a, { cast: false });
      }
      addCollider(x - 2, x + 2, z - 2, z + 2);
      const here = { x, y, z, a };
      const from = prev;
      if (from) {
        for (const [ay, aw] of PYLON_ARMS) for (const s of [-1, 1]) {
          addWire(
            [from.x + Math.cos(from.a) * s * aw, from.y + ay - 1.2, from.z - Math.sin(from.a) * s * aw],
            [x + Math.cos(a) * s * aw, y + ay - 1.2, z - Math.sin(a) * s * aw],
            2.6, 9,
          );
        }
      }
      prev = here;
    });
    addWarningLamp(54, getTerrainHeight(54, -572) + 22.4, -572, 4.5, 2.9, 0);
    // przewody z rozdzielni na pierwszy słup
    for (const s of [-1, 0, 1]) addWire([42.5 + s * 2.1, crest + 6.4, -564], [54 + s * 2, crest + 13.2, -571], 0.7, 6);

    scatterTrees({ x: -20, z: -500, rx: 110, rz: 74, inner: 0.35, n: 52, seed: 4747, minH: 5.6, skip: (x, z) => z < -500 && x < 46 }, (x, z, r, i) => {
      if (i % 4 === 0) addDeadTree(x, z, { h: 3 + r * 2.4, lean: 0.2 });
      else if (i % 4 === 1) addPoplar(x, z, 0.85 + r * 0.3);
      else addBirch(x, z, 0.8 + r * 0.5, r);
    });
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  12. LAS UTOPIONYCH („Odwrócony Las”)
  // ═══════════════════════════════════════════════════════════════════════════
  function buildDrownedForest(): void {
    const paths = [cxOf('causeway_prom_las'), cxOf('causeway_las_petla')];
    addBridgeDeck(paths[0], { width: 2.5 });
    addBridgeDeck(paths[1], { width: 2.1 });
    // słupki z latarniami nad kładką
    for (const [k, c] of paths.entries()) {
      const sampler = makeCorridorSampler(c);
      let side = 1;
      for (let s = k ? 10 : 24; s < sampler.total - 8; s += k ? 27 : 34) {
        const p = sampler.offsetAt(s, side * (k ? 1.35 : 1.6));
        const gy = getTerrainHeight(p.x, p.z);
        const lean = side * 0.05;
        addCyl(root, mats.woodDark, p.x, gy + 1.5, p.z, 0.1, 0.075, 3.9, 8, { ry: p.angle, rz: lean });
        const q = sampler.offsetAt(s, side * (k ? 0.62 : 0.85));
        addBox(root, mats.woodDark, (p.x + q.x) / 2, gy + 3.34, (p.z + q.z) / 2, 1.0, 0.09, 0.09, p.angle, { cast: false });
        addHangingLantern(q.x, gy + 3.3, q.z);
        side = -side;
      }
    }

    // ── ambony ──
    const tower = (x: number, z: number, ry: number, h: number, lean: number): void => {
      const gy = getTerrainHeight(x, z);
      const g = new THREE.Group();
      g.position.set(x, gy, z);
      g.rotation.set(lean * 0.6, ry, lean, 'YXZ');
      root.add(g);
      const F = h;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        addCyl(g, mats.woodDark, sx * 1.12, F / 2 - 0.5, sz * 1.12, 0.12, 0.09, F + 1.3, 8, { rz: sx * 0.07, rx: -sz * 0.07 });
      }
      for (const s of [-1, 1]) {
        const dl = Math.hypot(2.1, F * 0.52);
        const da = Math.atan2(F * 0.52, 2.1);
        addBox(g, mats.woodMid, 0, F * 0.36, s * 1.18, dl, 0.1, 0.07, 0, { rz: s * da, cast: false });
        addBox(g, mats.woodMid, s * 1.18, F * 0.36, 0, 0.07, 0.1, dl, 0, { rx: s * da, cast: false });
      }
      addBox(g, mats.woodMid, 0, F, 0, 2.8, 0.14, 2.8);
      // kabina z desek: szpary strzelnicze z trzech stron, wejście od drabiny
      for (let i = 0; i < 9; i++) {
        const o = -1.08 + i * 0.27;
        for (const [px, pz, a] of [[o, -1.14, 0], [-1.14, o, Math.PI / 2], [1.14, o, Math.PI / 2]] as const) {
          if ((i * 7 + Math.round(x)) % 11 === 0) continue;
          addBox(g, i % 2 ? mats.woodPale : mats.woodMid, px, F + 0.62, pz, 0.24, 1.1 + (i % 3) * 0.05, 0.05, a, { cast: i % 2 === 0 });
          addBox(g, mats.woodMid, px, F + 1.88, pz, 0.24, 0.36, 0.05, a, { cast: false });
        }
      }
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) addBox(g, mats.woodDark, sx * 1.12, F + 1.05, sz * 1.12, 0.12, 2.1 + sz * -0.12, 0.12);
      addBox(g, mats.roofRust, 0, F + 2.16, 0, 3.1, 0.07, 3.2, 0, { rx: 0.12 });
      // drabina
      const L = F + 0.5;
      const la = 0.3;
      for (const s of [-1, 1]) addBox(g, mats.woodPale, s * 0.3, F / 2 - 0.1, 1.35 + F * 0.15, 0.07, L * 1.06, 0.08, 0, { rx: -la });
      for (let i = 1; i < Math.floor(F / 0.38); i++) {
        if (i % 5 === 3) continue;
        const y = i * 0.38;
        addBox(g, mats.woodPale, 0, y, 1.35 + (F - y) * 0.309 , 0.62, 0.05, 0.06, 0, { cast: false });
      }
      addCollider(x - 1.4, x + 1.4, z - 1.4, z + 1.4);
    };
    tower(-551, -178, 0.5, 5.6, 0.07);
    tower(-528, -212, 2.7, 4.8, -0.13);
    tower(-586, -187, -1.3, 6.2, 0.05);
    tower(-481, -150, 2.2, 5.0, -0.06);
    tower(-466, -176, 1.0, 4.4, 0.16);
    tower(-566, -138, 3.0, 5.4, 0.1);
    tower(-616, -214, 1.6, 5.8, -0.08);

    // ── odwrócone drzewa: korony w torfie, nasady pni ku niebu ──
    const upside = makeRng(4712);
    scatterTrees({ x: -535, z: -186, rx: 88, rz: 62, n: 62, seed: 4711, clear: 3.2, minH: 4 }, (x, z, r, i) => {
      const s = 1.05 + r * 1.05;
      pushInstance(uprooted[i % uprooted.length], x, getTerrainHeight(x, z) + 3.35 * s, z, s, s * 1.12, s, upside() * 6.28, Math.PI + (upside() - 0.5) * 0.3, (upside() - 0.5) * 0.3, new THREE.Color(0x4a4238).multiplyScalar(8.5));
    });
    // ── wierzby i brzozy ──
    scatterTrees({ x: -530, z: -184, rx: 104, rz: 82, n: 78, seed: 4713, clear: 3.6, minH: 4 }, (x, z, r, i) => addWillow(x, z, 0.8 + r * 0.5, i % 3 ? 1 : 0));
    scatterTrees({ x: -530, z: -186, rx: 112, rz: 88, n: 120, seed: 4714, clear: 3.2, minH: 4.9 }, (x, z, r) => addBirch(x, z, 0.8 + r * 0.55, r));
    // powalone pnie i tratwa
    for (const [x, z, a, l] of [[-548, -206, 0.4, 7], [-524, -190, 2.0, 6], [-572, -196, 1.2, 8], [-498, -204, 2.7, 6.5], [-500, -152, 0.9, 5.5]] as const) {
      const y = Math.max(getTerrainHeight(x, z), getTerrainHeight(x + Math.sin(a) * l * 0.4, z + Math.cos(a) * l * 0.4));
      addCyl(root, mats.woodDark, x, y + 0.24, z, 0.34, 0.22, l, 10, { rx: Math.PI / 2, ry: a });
    }
    for (let i = 0; i < 7; i++) addCyl(root, mats.woodMid, -541.2 + i * 0.42, getTerrainHeight(-540, -197.6) + 0.16, -197.6 + (i % 2) * 0.3, 0.2, 0.18, 4.4 + (i % 3) * 0.5, 8, { rx: Math.PI / 2, ry: 0.15 });
    for (const s of [-1, 1]) addBox(root, mats.rope, -540, getTerrainHeight(-540, -197.6) + 0.37, -197.6 + s * 1.3, 3.1, 0.07, 0.12, 0.15, { cast: false });
    // błędne ogniki nad oczkami
    const wisps: XZ[] = [[-556, -190], [-524, -200], [-574, -178], [-498, -186], [-590, -200], [-544, -166]];
    for (const [i, [x, z]] of wisps.entries()) {
      const halo = addHalo(root, glowTex, 0xa7d79a, x, Math.max(getTerrainHeight(x, z), 4.8) + 0.8 + (i % 3) * 0.4, z, 1.5, 1.5, 0.3);
      flickers.push({ mat: halo.material as THREE.SpriteMaterial, base: 0.24, amp: 0.24, speed: 0.55 + i * 0.07, phase: i * 1.9 });
    }
    addRowboat(-514, -190, { ry: 1.1 });
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  13. STARY CMENTARZ PARAFIALNY
  // ═══════════════════════════════════════════════════════════════════════════
  function buildCemetery(): void {
    const X0 = -566;
    const X1 = -481;
    const Z0 = CEMETERY_GATE.z;
    const Z1 = 456;
    // ── mur ceglany: w całości albo jako rumowisko tam, gdzie trzeba przejść ──
    const wallRnd = makeRng(1723);
    const wallRun = (ax: number, az: number, bx: number, bz: number): void => {
      const len = Math.hypot(bx - ax, bz - az);
      const n = Math.max(1, Math.round(len / 5.4));
      const along = Math.abs(bx - ax) > Math.abs(bz - az);
      for (let i = 0; i < n; i++) {
        const x = lerp(ax, bx, (i + 0.5) / n);
        const z = lerp(az, bz, (i + 0.5) / n);
        const seg = len / n;
        const hx = along ? seg / 2 : 0.35;
        const hz = along ? 0.35 : seg / 2;
        const gy = Math.min(getTerrainHeight(x - hx, z - hz), getTerrainHeight(x + hx, z + hz));
        const onPath = sampleTerrain(x, z).pathBlend > 0.3;
        const solid = !onPath && wallRnd() > 0.14 && addCollider(x - hx, x + hx, z - hz, z + hz);
        const w = along ? seg : 0.5;
        const d = along ? 0.5 : seg;
        if (solid) {
          const h = 2.1 + (wallRnd() - 0.5) * 0.25;
          addBox(root, mats.brick, x, gy + h / 2 - 0.35, z, w, h + 0.7, d);
          addBox(root, mats.stoneDark, x, gy + h + 0.08, z, w + (along ? 0 : 0.24), 0.16, d + (along ? 0.24 : 0), 0, { cast: false });
          addBox(root, mats.brick, along ? x - seg / 2 : x, gy + 1.05, along ? z : z - seg / 2, 0.76, 2.9, 0.76);
          addGable(root, mats.stoneDark, along ? x - seg / 2 : x, gy + 2.5, along ? z : z - seg / 2, 0.92, 0.34, 0.92);
        } else if (!onPath && isClearArea(x, z, 1.7)) {
          for (let k = 0; k < 3; k++) {
            const o = (k - 1) * seg * 0.3;
            addBox(root, mats.brick, x + (along ? o : 0), gy + 0.1, z + (along ? 0 : o), along ? seg * 0.3 : 0.5, 0.5 + wallRnd() * 0.5, along ? 0.5 : seg * 0.3, 0, { cast: false });
          }
        }
      }
    };
    wallRun(X0, Z0, CEMETERY_GATE.x - 3.4, Z0);
    wallRun(CEMETERY_GATE.x + 3.4, Z0, X1, Z0);
    wallRun(X0, Z1, X1, Z1);
    wallRun(X0, Z0, X0, Z1);
    wallRun(X1, Z0, X1, Z1);

    // ── kuta brama ──
    {
      const gx = CEMETERY_GATE.x;
      const gy = getTerrainHeight(gx, Z0);
      const g = new THREE.Group();
      g.position.set(gx, gy, Z0);
      root.add(g);
      for (const s of [-1, 1]) {
        addBox(g, mats.brick, s * 3.0, 1.75, 0, 1.05, 4.3, 1.05);
        addBox(g, mats.stone, s * 3.0, 3.98, 0, 1.35, 0.24, 1.35);
        addBox(g, mats.salt, s * 3.0, 4.2, 0, 0.95, 0.24, 0.95);
        addSphere(g, mats.stone, s * 3.0, 4.62, 0, 0.36);
        addGateLeaf(gx + s * 2.42, Z0, s > 0 ? -1.15 : Math.PI + 1.15, 2.1, 2.5);
      }
      const n = 12;
      for (let i = 0; i < n; i++) {
        const a0 = Math.PI * (i / n);
        const a1 = Math.PI * ((i + 1) / n);
        for (const [r, t] of [[2.5, 0.09], [2.95, 0.07]]) {
          const ax = Math.cos(a0) * r;
          const ay = 3.3 + Math.sin(a0) * r * 0.62;
          const bx = Math.cos(a1) * r;
          const by = 3.3 + Math.sin(a1) * r * 0.62;
          addBox(g, mats.iron, (ax + bx) / 2, (ay + by) / 2, 0, Math.hypot(bx - ax, by - ay) + 0.05, t, 0.08, 0, { rz: Math.atan2(by - ay, bx - ax), cast: false });
        }
        addBox(g, mats.iron, Math.cos(a0) * 2.72, 3.3 + Math.sin(a0) * 2.72 * 0.62, 0, 0.42, 0.04, 0.05, 0, { rz: a0, cast: false });
      }
      addBox(g, mats.iron, 0, 5.75, 0, 0.11, 1.5, 0.11);
      addBox(g, mats.iron, 0, 5.95, 0, 0.8, 0.11, 0.11);
      addSignBoard(g, makeSignTexture(['CMENTARZ PARAFIALNY'], { w: 768, h: 96, bg: '#26231f', fg: '#c9bd9c', border: '#26231f', font: 'Georgia, serif' }), 0, 3.62, -0.05, 3.9, 0.46, Math.PI, { doubleSided: false });
      addBox(g, mats.iron, 0, 3.62, 0, 4.0, 0.54, 0.07, 0, { cast: false });
      addHangingLantern(gx, gy + 4.6, Z0, { halo: 2.6, amp: 0.1 });
    }

    // ── nagrobki: trzy kształty × płyta grobu, wszystko instancjami ──
    const stoneMat = instMat(tex.stone, 0xfff8ea, 3.6, {}, 0.2);
    const saltMat = instMat(tex.salt, 0xf2eee2, 3.2, { roughness: 0.75 });
    const T = 2.2;
    const kinds = [
      // stela z zaokrąglonym szczytem
      boxesGeometry([[0, 0.12, 0, 0.95, 0.3, 0.42], [0, 0.72, 0, 0.74, 0.95, 0.16], [0, 1.24, 0, 0.58, 0.14, 0.16], [0, 1.33, 0, 0.34, 0.08, 0.16]], T),
      // krzyż na postumencie
      boxesGeometry([[0, 0.16, 0, 0.8, 0.42, 0.6], [0, 0.46, 0, 0.5, 0.24, 0.4], [0, 1.2, 0, 0.19, 1.4, 0.16], [0, 1.45, 0, 0.82, 0.19, 0.155]], T),
      // obelisk złamanego życia
      boxesGeometry([[0, 0.2, 0, 0.72, 0.5, 0.72], [0, 0.52, 0, 0.56, 0.16, 0.56], [0, 1.15, 0, 0.4, 1.15, 0.4], [0.04, 1.75, 0, 0.32, 0.14, 0.36, 0.2, 0, 0.3]], T),
    ];
    const graves = kinds.map((geo) => [batch(geo, stoneMat, true, 420), batch(geo, saltMat, true, 420)]);
    const slab = batch(boxesGeometry([[0, 0.02, -0.98, 1.06, 0.34, 0.14], [0, 0.02, 0.98, 1.06, 0.34, 0.14], [-0.5, 0.02, 0, 0.12, 0.34, 2], [0.5, 0.02, 0, 0.12, 0.34, 2], [0, 0.05, 0, 0.9, 0.16, 1.9]], T), stoneMat, false, 260);
    const MX = -541;
    const MZ = 421;
    const rnd = makeRng(1846);
    const tint = new THREE.Color();
    let n = 0;
    for (let gz = Z0 + 6; gz < Z1 - 3; gz += 3.9) {
      for (let gx = X0 + 4; gx < X1 - 3; gx += 2.75) {
        const x = gx + (rnd() - 0.5) * 0.7;
        const z = gz + (rnd() - 0.5) * 0.6;
        const q = rnd();
        const lean = rnd() - 0.5;
        const pitch = rnd() - 0.5;
        if (q < 0.13 || sampleTerrain(x, z).pathBlend > 0.18) continue;
        if (!isClearArea(x, z, 2.5) || (Math.abs(x - MX) < 7.5 && Math.abs(z - MZ) < 7)) continue;
        const y = getTerrainHeight(x, z);
        // im dalej od bramy, tym więcej soli
        const salted = rnd() < 0.18 + 0.5 * smoothstep(20, 80, Math.hypot(x - CEMETERY_GATE.x, z - Z0));
        const kind = q > 0.62 ? 1 : q > 0.3 ? 0 : 2;
        const fallen = rnd() < 0.05;
        tint.setHex(rnd() < 0.5 ? 0xffffff : 0xcfc8b8).multiplyScalar(0.72 + rnd() * 0.34);
        const s = 0.86 + rnd() * 0.36;
        pushInstance(graves[kind][salted ? 1 : 0], x, y + (fallen ? 0.12 : -0.06), z, s, s * (0.9 + rnd() * 0.3), s, (rnd() - 0.5) * 0.24, fallen ? -1.35 : pitch * 0.2, lean * 0.22, tint);
        pushInstance(slab, x, y, z + 1.25, 1, 1, 1, lean * 0.1, 0, 0, tint);
        if (n % 9 === 4) addCyl(root, mats.glowAmber, x + 0.25, y + 0.24, z + 0.75, 0.06, 0.05, 0.16, 8, { cast: false });
        if (n % 27 === 4) {
          const halo = addHalo(root, glowTex, 0xff9a52, x + 0.25, y + 0.34, z + 0.8, 1.5, 1.5, 0.5);
          flickers.push({ mat: halo.material as THREE.SpriteMaterial, base: 0.46, amp: 0.16, speed: 4.1, phase: n });
        }
        if (salted && n % 5 === 0) pushInstance(crystalLists[n % 2], x + 0.55, y + 0.12, z + 0.2, 0.42, 0.5, 0.42, rnd() * 6, 0.1, 0.1, new THREE.Color(0xe8e4d6));
        n++;
      }
    }

    // ── mauzoleum ──
    {
      const g = new THREE.Group();
      g.position.set(MX, getTerrainHeight(MX, MZ), MZ);
      g.rotation.y = Math.PI / 2; // portyk ku bramie i alei
      root.add(g);
      for (let i = 0; i < 3; i++) addBox(g, mats.stone, 0, 0.7 - i * 0.28, 0.4 + i * 0.35, 8.6 + i * 0.8, 0.3, 10.2 + i * 0.7);
      addBox(g, mats.stoneDark, 0, -0.5, 0, 8.4, 2.3, 9.6);
      const wall = new THREE.Color(0xd9d0bb);
      addBox(g, mats.plasterDim, -3.3, 3.1, -1.2, 0.7, 4.6, 6.4).userData.tint = wall;
      addBox(g, mats.plasterDim, 3.3, 2.5, -1.9, 0.7, 3.4, 5.0).userData.tint = wall;
      addBox(g, mats.plasterDim, 0, 3.1, -4.2, 7.3, 4.6, 0.7).userData.tint = wall;
      for (const s of [-1, 1]) addBox(g, mats.plasterDim, s * 2.2, 3.1, 1.85, 2.2, 4.6, 0.6).userData.tint = wall;
      addBox(g, mats.plasterDim, 0, 4.75, 1.85, 2.4, 1.3, 0.6).userData.tint = wall;
      addBox(g, worldMaterial(new THREE.MeshBasicMaterial({ color: 0x0c0d0b })), 0, 2.4, 1.7, 2.2, 3.4, 0.1, 0, { cast: false });
      addBox(g, mats.iron, -0.62, 2.3, 2.02, 1.1, 3.0, 0.08, 0.5);
      const glow = addHalo(g, glowTex, 0x9fcf92, 0.2, 2.0, 1.95, 2.6, 3.6, 0.3);
      flickers.push({ mat: glow.material as THREE.SpriteMaterial, base: 0.28, amp: 0.14, speed: 0.8, phase: 0.4 });
      addPointLight(MX + 3.4, getTerrainHeight(MX, MZ) + 2.2, MZ, 0x9fcf92, 11, 12);
      // kolumnada; trzecia kolumna pękła i leży w bębnach
      for (const [i, x] of [-3.3, -1.15, 1.15, 3.3].entries()) {
        const broken = i === 2;
        const h = broken ? 1.5 : 4.4;
        addBox(g, mats.stone, x, 1.0, 4.2, 0.95, 0.3, 0.95);
        addCyl(g, mats.stone, x, 1.1 + h / 2, 4.2, 0.38, broken ? 0.36 : 0.31, h, 16);
        if (!broken) addBox(g, mats.stone, x, 5.6, 4.2, 0.9, 0.26, 0.9);
      }
      for (const [x, z, a] of [[2.1, 7.0, 0.4], [3.2, 6.6, 1.5]]) addCyl(g, mats.stone, x, 0.32, z, 0.36, 0.36, 1.3, 16, { rx: Math.PI / 2, ry: a });
      addBox(g, mats.stone, -1.2, 5.98, 4.1, 5.6, 0.5, 1.1);
      addBox(g, mats.stone, 0.2, 5.6, -1.2, 7.9, 0.4, 7.0, 0, { rz: -0.02 });
      // tympanon: prawa połowa się osunęła
      const tymp = polyGeometry([
        [[-4.1, 0, 0.5], [1.4, 0, 0.5], [0.9, 1.2, 0.5], [0, 1.9, 0.5]],
        [[1.4, 0, -0.5], [-4.1, 0, -0.5], [0, 1.9, -0.5], [0.9, 1.2, -0.5]],
        [[-4.1, 0, -0.5], [-4.1, 0, 0.5], [0, 1.9, 0.5], [0, 1.9, -0.5]],
        [[0, 1.9, -0.5], [0, 1.9, 0.5], [0.9, 1.2, 0.5], [0.9, 1.2, -0.5]],
        [[0.9, 1.2, -0.5], [0.9, 1.2, 0.5], [1.4, 0, 0.5], [1.4, 0, -0.5]],
      ]);
      const tm = new THREE.Mesh(tymp, mats.stone);
      tm.position.set(0, 6.22, 4.1);
      tm.castShadow = true;
      g.add(tm);
      addBox(g, mats.stone, 3.6, 0.5, 5.6, 2.2, 0.9, 1.0, 0.4, { rz: 0.5 });
      // spękana kopuła
      const dome = new THREE.Mesh(new THREE.SphereGeometry(2.7, 20, 9, 0.5, 5.0, 0, Math.PI / 2), worldMaterial(new THREE.MeshStandardMaterial({ map: tex.metal.map, bumpMap: tex.metal.orm, bumpScale: 2.4, color: 0x7fb09a, roughness: 0.7, side: THREE.DoubleSide }), 1.1));
      dome.position.set(0, 6.3, -1.2);
      dome.castShadow = true;
      g.add(dome);
      addCyl(g, mats.stone, 0, 6.0, -1.2, 2.9, 2.9, 0.7, 24);
      addBox(g, mats.iron, 0, 9.6, -1.2, 0.1, 1.5, 0.1);
      addBox(g, mats.iron, 0, 9.8, -1.2, 0.7, 0.1, 0.1);
      addSignBoard(g, makeSignTexture(['RODZINA PRZYPŁAWSKICH', '1846 — 1947'], { w: 768, h: 160, bg: '#8d8676', fg: '#2c2720', border: '#6d6759', font: 'Georgia, serif' }), -1.2, 5.98, 4.68, 3.6, 0.42);
      // sól wykwita na stopniach i pod ścianami
      for (const [dx, dz, k] of [[5.6, -3.4, 1.0], [5.2, 3.9, 0.8], [-2.4, 4.9, 0.9], [2.0, -4.9, 0.7], [6.4, 2.6, 0.5]]) {
        pushInstance(crystalLists[k > 0.75 ? 0 : 1], MX + dx, getTerrainHeight(MX + dx, MZ + dz) + 0.35 * k, MZ + dz, k, k * 1.1, k, dx * 3, 0.1, -0.1, new THREE.Color(0xe8e4d6));
      }
      addColliderCarved(MX - 5, MX + 5.4, MZ - 4.6, MZ + 4.6);
    }
    // ── wielki krzyż obrosły solą, dzwonnica przy alei ──
    {
      const kx = -520;
      const kz = 390.4;
      const ky = getTerrainHeight(kx, kz);
      addBox(root, mats.stone, kx, ky + 0.3, kz, 1.7, 1.2, 1.7);
      addBox(root, mats.iron, kx, ky + 3.2, kz, 0.24, 5.4, 0.24);
      addBox(root, mats.iron, kx, ky + 4.7, kz, 2.4, 0.24, 0.24);
      for (const [dx, y, k, rz] of [[0.1, 1.0, 0.95, 0.1], [-0.25, 1.1, 0.7, 0.5], [0.12, 2.2, 0.42, -0.4], [0.75, 4.75, 0.34, 0.2], [-1.0, 4.75, 0.3, -0.2], [0.05, 5.75, 0.4, 0]]) {
        pushInstance(crystalLists[k > 0.5 ? 0 : 1], kx + dx, ky + y, kz + 0.05, k, k, k, y, 0.1, rz, new THREE.Color(0xe8e4d6));
      }
      const bx = -486.5;
      const bz = 396;
      const by = getTerrainHeight(bx, bz);
      for (const s of [-1, 1]) addBox(root, mats.woodDark, bx + s * 1.0, by + 1.9, bz, 0.22, 4.2, 0.22, 0, { rz: s * 0.06 });
      addBox(root, mats.woodDark, bx, by + 3.8, bz, 2.4, 0.2, 0.24);
      addGable(root, mats.roofRust, bx, by + 4.0, bz, 3.0, 0.8, 1.7);
      const bell = new THREE.Group();
      bell.position.set(bx, by + 3.7, bz);
      bell.userData.dynamic = true;
      root.add(bell);
      addCyl(bell, mats.brassDim, 0, -0.5, 0, 0.46, 0.2, 0.7, 16);
      addSphere(bell, mats.iron, 0, -0.9, 0, 0.08);
      pendulums.push({ obj: bell, axis: 'z', amp: 0.13, speed: 1.6, phase: 0.8 });
    }
    addLampPost(-505.5, 389.5, { h: 3.4, poleMat: mats.iron, color: 0xffa860 });
    addLampPost(-522.5, 412.5, { h: 3.4, poleMat: mats.iron, color: 0xffa860 });
    const inside = (x: number, z: number): boolean => x > X0 + 5 && x < X1 - 5 && z > Z0 + 5 && z < Z1 - 5;
    scatterTrees({ x: -522, z: 416, rx: 74, rz: 66, n: 44, seed: 1848, clear: 3.6, minH: 3.2, skip: (x, z) => inside(x, z) }, (x, z, r, i) => {
      if (i % 3 === 0) addPoplar(x, z, 0.85 + r * 0.35);
      else if (i % 3 === 1) addBirch(x, z, 0.8 + r * 0.4, r);
      else addDeadTree(x, z, { h: 3.4 + r * 2.4, lean: 0.24 });
    });
    for (const [x, z, h] of [[-552, 392, 5.6], [-490, 432, 5.2], [-528, 446, 6]] as const) addDeadTree(x, z, { h, lean: 0.14 });
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  14. OSADA RYBACKA „MIELIZNA”
  // ═══════════════════════════════════════════════════════════════════════════
  function buildFishingVillage(): void {
    // ── chaty na palach ──
    const hut = (x: number, z: number, ry: number, w: number, d: number, stilt: number, seed: number): void => {
      const gy = getTerrainHeight(x, z);
      const stiltH = Math.max(stilt, 5.35 - gy); // podłoga zawsze nad najwyższą wodą
      const g = addHouse({ x, z, w, d, h: 2.55, rotY: ry, stiltH, wallMat: seed % 2 ? mats.woodDark : mats.woodMid, roofMat: [mats.roofRust, mats.roofTin, mats.roofSlate][seed % 3], litDoor: seed % 3 === 0, darkDoor: seed % 3 !== 0, seed, litRatio: 0.55, roofH: 1.9 });
      // schody z tarasu na piasek
      const n = Math.round(stiltH / 0.34);
      const run = n * 0.27;
      const top = d / 2 + 0.62;
      for (let i = 0; i < n; i++) addBox(g, mats.woodPale, -w * 0.3, stiltH - 0.12 - (i + 0.5) * (stiltH / n), top + (i + 0.5) * 0.27, 1.0, 0.06, 0.28, 0, { cast: i % 2 === 0 });
      for (const s of [-1, 1]) addBox(g, mats.woodDark, -w * 0.3 + s * 0.5, stiltH / 2 - 0.1, top + run / 2, 0.08, 0.2, Math.hypot(run, stiltH), 0, { rx: Math.atan2(stiltH, run) });
      // sieć przewieszona przez poręcz i koło ratunkowe
      addTorus(g, mats.canvasRed, w * 0.3, stiltH + 1.4, d / 2 + 0.08, 0.3, 0.07, { cast: false });
      addBarrel(x + Math.cos(ry) * (w / 2 + 1), z - Math.sin(ry) * (w / 2 + 1), mats.woodMid);
    };
    hut(477, 379, 1.35, 5.4, 4.4, 2.3, 3);
    hut(484, 357, 0.35, 5.0, 4.2, 2.4, 4);
    hut(513.5, 359, -0.2, 6.0, 4.6, 2.4, 6);
    hut(536, 361, -0.7, 5.2, 4.4, 2.6, 5);
    hut(541, 381.5, -1.5, 5.4, 4.6, 2.8, 9);
    hut(536, 398, -2.3, 5.0, 4.2, 2.8, 8);
    hut(507, 402, 3.0, 6.2, 4.6, 2.4, 12);
    hut(490, 407, 2.6, 5.0, 4.2, 3.0, 7);
    hut(470, 396, 1.9, 4.8, 4.2, 3.2, 10);

    // ── stara wędzarnia ──
    {
      const x = 520.5;
      const z = 396.4;
      const y = getTerrainHeight(x, z);
      const g = new THREE.Group();
      g.position.set(x, y, z);
      root.add(g);
      addBox(g, mats.stone, 0, 0.1, 0, 4.6, 1.5, 4.8);
      addBox(g, mats.woodDark, 0, 2.9, 0, 4.1, 4.4, 4.3);
      for (let i = 0; i < 13; i++) for (const s of [-1, 1]) {
        addBox(g, i % 3 ? mats.woodDark : mats.woodMid, -1.98 + i * 0.33, 2.9, s * 2.18, 0.28, 4.3, 0.06, 0, { cast: false });
        addBox(g, i % 3 ? mats.woodDark : mats.woodMid, s * 2.08, 2.9, -2.0 + i * 0.334, 0.06, 4.3, 0.28, 0, { cast: false });
      }
      addRoof(g, mats.roofRust, { y: 5.1, w: 4.1, d: 4.3, h: 2.3, side: 0.5, eave: 0.6, gable: mats.woodDark, gutter: false });
      // żaluzjowa wieżyczka dymna
      addBox(g, mats.woodDark, 0, 7.7, 0, 1.9, 0.9, 1.1);
      for (const s of [-1, 1]) for (let i = 0; i < 3; i++) addBox(g, mats.woodPale, 0, 7.45 + i * 0.26, s * 0.62, 1.8, 0.05, 0.2, 0, { rx: s * 0.6, cast: false });
      addGable(g, mats.roofRust, 0, 8.15, 0, 2.4, 0.6, 1.7);
      addDoor(g, 0, 0.75, -2.22, 1.2, 2.1, { lit: true, steps: 3, ry: Math.PI });
      addPointLight(x, y + 2.4, z - 3.6, 0xff9d52, 18, 14);
      smokeSources.push({ x: x - 0.5, y: y + 8.2, z, strength: 1.7 }, { x: x + 0.6, y: y + 8.0, z: z + 0.3, strength: 1.3 });
      addCollider(x - 2.4, x + 2.4, z - 2.5, z + 2.5);
      // drążki z rybami
      const rx = 526.4;
      const rz = 391.5;
      const ry = getTerrainHeight(rx, rz);
      for (const s of [-1, 1]) for (const e of [-1, 1]) addCyl(root, mats.woodDark, rx + s * 1.5, ry + 1.05, rz + e * 0.45, 0.06, 0.05, 2.4, 8, { rx: -e * 0.2 });
      for (const [k, fy] of [2.1, 1.45].entries()) {
        addCyl(root, mats.woodPale, rx, ry + fy, rz + (k ? 0.24 : 0), 0.035, 0.035, 3.3, 8, { rz: Math.PI / 2, cast: false });
        for (let i = 0; i < 13; i++) {
          const f = addSphere(root, mats.ironPale, rx - 1.45 + i * 0.24, ry + fy - 0.24, rz + (k ? 0.24 : 0), 0.05, 0.6, 4.2, 1.6, { ry: i * 0.7 });
          f.userData.tint = new THREE.Color(i % 3 ? 0xc89a58 : 0xa87a44);
        }
      }
    }

    // ── suszarnie sieci ──
    const netMat = applyAtmosphere(new THREE.MeshStandardMaterial({ map: makeNetTexture(), alphaTest: 0.14, side: THREE.DoubleSide, roughness: 1 }), {});
    const netRack = (x: number, z: number, ry: number, bays: number): void => {
      const w = 3.2;
      for (let i = 0; i <= bays; i++) {
        const lx = (i - bays / 2) * w;
        const wx = x + Math.cos(ry) * lx;
        const wz = z - Math.sin(ry) * lx;
        const gy = getTerrainHeight(wx, wz);
        addCyl(root, mats.woodDark, wx, gy + 1.5, wz, 0.08, 0.06, 3.5, 8, { rx: (i % 2 - 0.5) * 0.06 });
        for (const e of [-1, 1]) addBox(root, mats.woodMid, wx + Math.sin(ry) * e * 0.55, gy + 1.0, wz + Math.cos(ry) * e * 0.55, 0.06, 2.4, 0.06, ry, { rx: -e * 0.46, cast: false });
        if (i === bays) break;
        const nx = x + Math.cos(ry) * (lx + w / 2);
        const nz = z - Math.sin(ry) * (lx + w / 2);
        const ny = getTerrainHeight(nx, nz);
        addCyl(root, mats.woodPale, nx, ny + 3.0, nz, 0.045, 0.045, w + 0.2, 8, { rz: Math.PI / 2, ry });
        // sieć z brzuchem między słupkami
        const geo = new THREE.PlaneGeometry(w, 2.5, 8, 6);
        const p = geo.attributes.position as THREE.BufferAttribute;
        for (let k = 0; k < p.count; k++) {
          const u = p.getX(k) / w;
          const v = 0.5 - p.getY(k) / 2.5;
          p.setZ(k, Math.sin(v * 2.6 + i) * 0.2 + Math.cos(u * Math.PI) * v * 0.3);
          p.setY(k, p.getY(k) - Math.cos(u * Math.PI) * 0.3 * (1 - v * 0.5));
        }
        const uv = geo.attributes.uv as THREE.BufferAttribute;
        for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * 5, uv.getY(k) * 4);
        geo.computeVertexNormals();
        const net = new THREE.Mesh(geo, netMat);
        net.position.set(nx, ny + 1.8, nz);
        net.rotation.y = ry;
        net.castShadow = true;
        net.receiveShadow = true;
        root.add(net);
        for (let k = 0; k < 6; k++) addSphere(root, k % 2 ? mats.canvasRed : mats.woodPale, nx + Math.cos(ry) * (k - 2.5) * 0.52, ny + 0.62, nz - Math.sin(ry) * (k - 2.5) * 0.52, 0.09, 1, 1, 1, { cast: false });
      }
    };
    netRack(494.5, 379.8, 0.1, 2);
    netRack(514, 368.6, 0.5, 2);
    netRack(483.5, 385, 1.1, 1);
    netRack(530.5, 384, 1.3, 2);

    // ── falochron ──
    {
      const a: XZ = [546, 393];
      const b: XZ = [604, 442];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const ry = Math.atan2(b[0] - a[0], b[1] - a[1]);
      const nx = Math.cos(ry);
      const nz = -Math.sin(ry);
      const rnd = makeRng(808);
      const n = Math.round(len / 1.25);
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const x = lerp(a[0], b[0], t);
        const z = lerp(a[1], b[1], t);
        for (const s of [-1, 1]) {
          if (rnd() < 0.07) continue;
          const px = x + nx * s * 0.95;
          const pz = z + nz * s * 0.95;
          const gy = getTerrainHeight(px, pz);
          const top = 5.35 + rnd() * 0.5;
          addCyl(root, mats.woodDark, px, (gy - 0.6 + top) / 2, pz, 0.2, 0.17, top - gy + 0.6, 8, { rz: (rnd() - 0.5) * 0.09, rx: (rnd() - 0.5) * 0.09 });
        }
        {
          const s = 0.95 + rnd() * 0.85;
          tintRock.setHex(0xc9c1b0).multiplyScalar(0.7 + rnd() * 0.3);
          pushInstance(rockLists[i % 3], x + (rnd() - 0.5), getTerrainHeight(x, z) + 0.4 + rnd() * 1.1, z + (rnd() - 0.5), s * 1.2, s, s * 1.2, rnd() * 6, rnd(), rnd(), tintRock);
        }
        if (i % 4 === 0 && i < n) {
          const mx = lerp(a[0], b[0], (i + 2) / n);
          const mz = lerp(a[1], b[1], (i + 2) / n);
          for (const s of [-1, 1]) for (const [hy, hh] of [[4.75, 0.28], [3.1, 0.24], [2.1, 0.5], [1.5, 0.5]]) addBox(root, hh > 0.4 ? mats.woodDark : mats.woodMid, mx + nx * s * 1.2, hy, mz + nz * s * 1.2, 0.16, hh, (len / n) * 4.1, ry);
          addCollider(Math.min(x, 2 * mx - x) - 0.9, Math.max(x, 2 * mx - x) + 0.9, Math.min(z, 2 * mz - z) - 0.9, Math.max(z, 2 * mz - z) + 0.9);
        }
      }
      // główka z lampą nawigacyjną
      const ey = getTerrainHeight(b[0], b[1]);
      for (let i = 0; i < 8; i++) addCyl(root, mats.woodDark, b[0] + Math.sin(i * 0.785) * 1.7, (ey + 5.6) / 2 - 0.3, b[1] + Math.cos(i * 0.785) * 1.7, 0.24, 0.2, 6.2 - ey, 8);
      addCyl(root, mats.woodPale, b[0], 5.75, b[1], 2.0, 2.0, 0.2, 12);
      addCyl(root, mats.rust, b[0], 7.6, b[1], 0.3, 0.2, 3.6, 10);
      addCyl(root, mats.rustDark, b[0], 9.95, b[1], 0.42, 0.08, 0.4, 10);
      addWarningLamp(b[0], 9.6, b[1], 4.6, 4.2, 0.6);
      addCollider(b[0] - 1.9, b[0] + 1.9, b[1] - 1.9, b[1] + 1.9);
    }

    // ── pomosty: deski na palach ku otwartej wodzie ──
    const pier = (nodes: XZ[], width: number): void => {
      addBridgeDeck({ id: 'pier', kind: 'causeway', halfWidth: width / 2, shoulder: 1, nodes: nodes.map(([x, z]) => ({ x, z, h: 0 })) }, { width });
    };
    pier([[500, 366], [496, 350], [500, 332], [497, 318]], 2.2);
    pier([[523, 380], [545, 374], [566, 370], [580, 371]], 2.0);
    pier([[484, 391], [468, 408], [462, 424]], 1.9);
    for (const [x, z, ry, sc] of [[493.5, 330, 0.3, 1.1], [502.6, 322, -0.2, 1], [572, 366.6, 1.5, 1.15], [562, 374, 1.7, 1], [459, 418, 0.2, 1.05]] as const) addRowboat(x, z, { ry, scale: sc });
    addRowboat(511, 376.5, { ry: 0.9, float: false, scale: 1.1 });
    for (const [x, z] of [[498.4, 331], [498.6, 319], [566, 371.8], [579, 372.4]]) pushInstance(inst.mooring, x, getTerrainHeight(x, z) + 1.0, z, 0.16, 3.2, 0.16);
    // odwrócona łódź przy wędzarni, beczki, skrzynki, kosze
    for (const [x, z] of [[515.5, 392.5], [516.3, 393.3], [498.5, 383.5], [532, 368.5]]) addBarrel(x, z, mats.woodMid);
    for (const [x, z, s, r] of [[513.6, 384.4, 0.7, 0.3], [514.5, 385.2, 0.55, 1.0], [530.8, 370.8, 0.8, 0.2], [488.5, 371.5, 0.65, 0.7]]) addCrate(x, z, s, r);
    addLampPost(499, 379, { h: 3.4 });
    addLampPost(517, 381.5, { h: 3.4 });
    addLampPost(497.8, 352, { h: 3.6 });
    addLampPost(481, 374.5, { h: 3.2 });
    scatterTrees({ x: 502, z: 384, rx: 62, rz: 46, inner: 0.5, n: 16, seed: 811, minH: 1.2 }, (x, z, r, i) => {
      if (i % 2) addWillow(x, z, 0.8 + r * 0.3, 1);
      else addDeadTree(x, z, { h: 2.8 + r * 2, lean: 0.4 });
    });
  }
  const tintRock = new THREE.Color();

  // ═══════════════════════════════════════════════════════════════════════════
  //  15. WYSPA RADAROWA — Baza R-47
  // ═══════════════════════════════════════════════════════════════════════════
  function buildRadarBase(): void {
    const army = new THREE.Color(0x707b56);
    const armyDark = new THREE.Color(0x4b5439);
    const dishMat = worldMaterial(
      new THREE.MeshStandardMaterial({ map: tex.metal.map, bumpMap: tex.metal.orm, bumpScale: 1.2, roughnessMap: tex.metal.orm, color: 0xb7bda8, roughness: 0.85, metalness: 0.2, side: THREE.DoubleSide }),
      tex.metal.tile,
    );

    // ── stacja radiolokacyjna ──
    {
      const rx = 523.5;
      const rz = -458.5;
      const y = getTerrainHeight(rx, rz);
      const g = new THREE.Group();
      g.position.set(rx, y, rz);
      root.add(g);
      const H = 8.4;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        addBox(g, mats.concrete, sx * 2.6, 0.15, sz * 2.6, 1.2, 0.9, 1.2);
        addBox(g, mats.painted, sx * 2.25, H / 2 + 0.2, sz * 2.25, 0.3, H + 0.1, 0.3, 0, { rz: sx * 0.08, rx: -sz * 0.08 }).userData.tint = armyDark;
      }
      for (let k = 0; k < 3; k++) {
        const y0 = 0.6 + k * 2.6;
        const hw = 2.5 - k * 0.22;
        const dl = Math.hypot(hw * 2, 2.6);
        const da = Math.atan2(2.6, hw * 2);
        for (const s of [-1, 1]) for (const e of [-1, 1]) {
          addBox(g, mats.iron, 0, y0 + 1.3, s * hw, dl, 0.1, 0.08, 0, { rz: e * da, cast: e > 0 });
          addBox(g, mats.iron, s * hw, y0 + 1.3, 0, 0.08, 0.1, dl, 0, { rx: e * da, cast: e > 0 });
        }
        for (const s of [-1, 1]) {
          addBox(g, mats.iron, 0, y0 + 2.6, s * hw, hw * 2, 0.14, 0.14, 0, { cast: false });
          addBox(g, mats.iron, s * hw, y0 + 2.6, 0, 0.14, 0.14, hw * 2, 0, { cast: false });
        }
      }
      addBox(g, mats.ironPale, 0, H + 0.42, 0, 5.8, 0.2, 5.8);
      for (const s of [-1, 1]) {
        for (const yy of [0.98, 1.44]) {
          addBox(g, mats.iron, 0, H + yy, s * 2.85, 5.7, 0.06, 0.06, 0, { cast: false });
          addBox(g, mats.iron, s * 2.85, H + yy, 0, 0.06, 0.06, 5.7, 0, { cast: false });
        }
        for (let i = 0; i <= 4; i++) {
          addBox(g, mats.iron, -2.85 + i * 1.425, H + 0.96, s * 2.85, 0.06, 1.0, 0.06, 0, { cast: false });
          addBox(g, mats.iron, s * 2.85, H + 0.96, -2.85 + i * 1.425, 0.06, 1.0, 0.06, 0, { cast: false });
        }
      }
      for (const s of [-1, 1]) addBox(g, mats.rust, s * 0.26, H / 2, 2.75, 0.06, H, 0.06, 0, { cast: false });
      for (let i = 1; i < 21; i++) addBox(g, mats.rust, 0, i * 0.4, 2.75, 0.52, 0.04, 0.05, 0, { cast: false });

      // obrotowa głowica: kabina, czasza paraboliczna, promiennik, przeciwwaga
      const head = new THREE.Group();
      head.position.set(0, H + 0.52, 0);
      head.userData.dynamic = true;
      g.add(head);
      addCyl(head, mats.iron, 0, 0.35, 0, 1.25, 1.15, 0.7, 20);
      addBox(head, mats.painted, 0, 1.7, -0.5, 2.5, 2.0, 2.4).userData.tint = army;
      addBox(head, mats.painted, 0, 2.76, -0.5, 2.7, 0.12, 2.6).userData.tint = armyDark;
      addBox(head, mats.glassDark, 1.28, 1.95, -0.5, 0.06, 0.6, 1.2, 0, { cast: false });
      addBox(head, mats.glowDim, -1.28, 1.95, -0.5, 0.06, 0.5, 0.9, 0, { cast: false });
      addBox(head, mats.rustDark, 0, 1.6, -2.5, 1.9, 1.0, 1.0);
      const R = 5.4;
      const depth = 1.75;
      const dish = new THREE.Group();
      dish.position.set(0, 4.6, 0.9);
      dish.rotation.x = -0.16;
      head.add(dish);
      const curve = Array.from({ length: 13 }, (_, i) => new THREE.Vector2((i / 12) * R + 0.001, (i / 12) ** 2 * depth));
      const bowl = new THREE.Mesh(new THREE.LatheGeometry(curve, 36), dishMat);
      bowl.rotation.x = Math.PI / 2;
      bowl.scale.set(1.25, 1, 0.82);
      bowl.castShadow = true;
      bowl.receiveShadow = true;
      dish.add(bowl);
      // żebra i obręcz z tyłu czaszy
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        for (const [r0, r1] of [[0.4, 2.8], [2.8, 5.3]]) {
          const p0: V3 = [Math.cos(a) * r0 * 1.25, Math.sin(a) * r0 * 0.82, (r0 / R) ** 2 * depth - 0.16];
          const p1: V3 = [Math.cos(a) * r1 * 1.25, Math.sin(a) * r1 * 0.82, (r1 / R) ** 2 * depth - 0.1];
          const m = new THREE.Mesh(latticeGeometry([[p0, p1, 0.13]]), mats.iron);
          m.castShadow = true;
          dish.add(m);
        }
        const b = ((i + 1) / 12) * Math.PI * 2;
        for (const r of [2.8, 5.35]) {
          const z = (r / R) ** 2 * depth - 0.1;
          dish.add(new THREE.Mesh(latticeGeometry([[[Math.cos(a) * r * 1.25, Math.sin(a) * r * 0.82, z], [Math.cos(b) * r * 1.25, Math.sin(b) * r * 0.82, z], 0.12]]), mats.iron));
        }
      }
      for (const s of [-1, 1]) {
        dish.add(new THREE.Mesh(latticeGeometry([[[s * 3.4, -1.6, 0.8], [0, 0, 4.3], 0.09]]), mats.iron));
        const strut = new THREE.Mesh(latticeGeometry([[[s * 1.0, -1.9, -1.6], [s * 2.2, 0.4, 0.2], 0.16], [[s * 1.0, -1.9, -0.2], [s * 1.6, -1.4, 0.4], 0.16]]), mats.rustDark);
        dish.add(strut);
      }
      dish.add(new THREE.Mesh(latticeGeometry([[[0, 3.6, 1.0], [0, 0.1, 4.3], 0.09]]), mats.iron));
      addCyl(dish, mats.brassDim, 0, 0, 4.1, 0.36, 0.2, 0.9, 14, { rx: -Math.PI / 2 });
      addBox(head, mats.iron, 0, 3.2, 0.1, 0.8, 1.6, 0.8);
      beams.push({ obj: head, mode: 'spin', speed: 0.42, amp: 0, phase: 0, baseRot: 0 });
      addWarningLamp(rx + 2.7, y + H + 1.9, rz + 2.7, 3.2, 2.2, 0.4);
      addCollider(rx - 3.2, rx + 3.2, rz - 3.2, rz + 3.2);
    }

    // ── maszt radiowy ──
    {
      const mx = 494;
      const mz = -473;
      const y = getTerrainHeight(mx, mz);
      const sections = 7;
      const mast = batch(makeMastSection(), instMat(tex.metal, 0xffffff, 1.2, { metalness: 0.25, roughness: 0.8 }), true, 1000);
      addBox(root, mats.concrete, mx, y + 0.2, mz, 2.6, 1.1, 2.6);
      const base = y + 0.7;
      // malowanie przeszkodowe: czerwone i białe człony
      for (let i = 0; i < sections; i++) pushInstance(mast, mx, base + i * 6, mz, 1, 1, 1, 0, 0, 0, new THREE.Color(i % 2 ? 0xd9d4c6 : 0xb5442e));
      const top = base + sections * 6;
      addCyl(root, mats.ironPale, mx, top + 1.6, mz, 0.07, 0.03, 3.4, 8, { cast: false });
      for (const [h, w] of [[16, 1.8], [27, 1.5], [36, 1.2]]) {
        for (const s of [-1, 1]) {
          addBox(root, mats.ironPale, mx + s * w * 0.75, base + h, mz, w, 0.06, 0.06, 0, { cast: false });
          for (let k = -2; k <= 2; k++) addBox(root, mats.ironPale, mx + s * (0.7 + Math.abs(k) * 0.24), base + h, mz, 0.04, 0.04, 1.3 - Math.abs(k) * 0.14, 0, { cast: false });
        }
      }
      for (const [h, r] of [[18, 13], [30, 17], [41, 20]]) for (let i = 0; i < 3; i++) {
        const a = 0.5 + (i / 3) * Math.PI * 2;
        const ax = mx + Math.sin(a) * r;
        const az = mz + Math.cos(a) * r;
        const ay = getTerrainHeight(ax, az);
        addWire([mx, base + h, mz], [ax, ay + 0.3, az], 0.5, 6);
        if (isClearArea(ax, az, 1.4)) addBox(root, mats.concrete, ax, ay + 0.1, az, 0.7, 0.7, 0.7, a);
      }
      addWarningLamp(mx, top + 3.4, mz, 9, 2.4, 0);
      addWarningLamp(mx + 0.6, base + 24, mz + 0.6, 5, 2.4, 1.2);
      addCollider(mx - 1.4, mx + 1.4, mz - 1.4, mz + 1.4);
    }

    // ── bunkier nasłuchowy ──
    {
      const bx0 = 543;
      const bx1 = 560;
      const bz = -430;
      const y = getTerrainHeight(544, bz);
      const g = new THREE.Group();
      g.position.set((bx0 + bx1) / 2, y, bz);
      root.add(g);
      const w = bx1 - bx0;
      addBox(g, mats.concrete, 0, 1.7, 0, w, 4.6, 19);
      addBox(g, mats.concreteDark, 0, 4.15, 0, w + 1.4, 0.7, 20.4);
      addBox(g, mats.concrete, 0.8, 4.9, 0, w - 3.4, 1.0, 16);
      addBox(g, mats.concreteDark, 1.4, 5.7, 0, w - 7, 0.7, 11);
      // skośne przypory i ślady szalunku
      for (const z of [-9.2, -4.6, 4.6, 9.2]) addBox(g, mats.concreteDark, -w / 2 - 0.35, 1.5, z, 1.0, 5.0, 1.0, 0, { rz: -0.14 });
      for (const yy of [1.0, 2.3, 3.5]) addBox(g, mats.concreteDark, 0, yy, 0, w + 0.06, 0.05, 19.06, 0, { cast: false });
      // strzelnice
      for (const z of [-6.9, 6.9]) {
        addBox(g, mats.concreteDark, -w / 2 - 0.12, 2.5, z, 0.4, 0.95, 2.8);
        addBox(g, worldMaterial(new THREE.MeshBasicMaterial({ color: 0x0b0c0a })), -w / 2 - 0.3, 2.5, z, 0.12, 0.34, 2.0, 0, { cast: false });
      }
      // stalowe wrota od zachodu
      addBox(g, mats.concreteDark, -w / 2 - 0.45, 1.75, 0, 1.3, 4.1, 0.7, 0);
      for (const s of [-1, 1]) addBox(g, mats.concrete, -w / 2 - 0.7, 1.6, s * 1.75, 1.6, 4.0, 0.7);
      addBox(g, mats.concrete, -w / 2 - 0.9, 3.7, 0, 2.2, 0.5, 4.6);
      addBox(g, mats.painted, -w / 2 - 1.18, 1.62, 0, 0.24, 3.2, 2.7).userData.tint = new THREE.Color(0x5d6b52);
      for (const yy of [0.7, 1.7, 2.7]) addBox(g, mats.rustDark, -w / 2 - 1.34, yy, 0, 0.1, 0.14, 2.6, 0, { cast: false });
      addTorus(g, mats.brassDim, -w / 2 - 1.42, 1.75, 0.5, 0.36, 0.045, { ry: Math.PI / 2, cast: false });
      addSignBoard(g, makeSignTexture(['OBIEKT R-47', 'WSTĘP WZBRONIONY'], { w: 640, h: 200, bg: '#b0a78c', fg: '#6e1f16', border: '#6e1f16', font: 'Arial, sans-serif' }), -w / 2 - 0.1, 2.35, 3.7, 2.2, 0.7, -Math.PI / 2);
      addCyl(g, mats.glowWarm, -w / 2 - 1.75, 3.36, 0, 0.12, 0.16, 0.2, 10, { cast: false });
      const halo = addHalo(g, glowTex, 0xffb867, -w / 2 - 1.9, 3.2, 0, 3.4, 3.4, 0.5);
      flickers.push({ mat: halo.material as THREE.SpriteMaterial, base: 0.5, amp: 0.13, speed: 5.1, phase: 2 });
      addPointLight(bx0 - 2.6, y + 3, bz, 0xffb867, 20, 16);
      // dach: czerpnie powietrza, peryskop, mała antena kierunkowa
      for (const [x, z] of [[-3, -6], [3, 5], [5, -3]]) {
        addCyl(g, mats.rust, x, 6.0, z, 0.26, 0.26, 2.0, 10);
        addCyl(g, mats.rustDark, x, 7.05, z, 0.55, 0.14, 0.32, 10);
      }
      const small = new THREE.Mesh(new THREE.LatheGeometry(Array.from({ length: 8 }, (_, i) => new THREE.Vector2((i / 7) * 1.7 + 0.001, (i / 7) ** 2 * 0.6)), 24), dishMat);
      small.position.set(-1, 8.0, 0);
      small.rotation.set(0.95, 0, 0.2);
      small.castShadow = true;
      g.add(small);
      addCyl(g, mats.iron, -1, 6.9, 0, 0.13, 0.1, 2.2, 8);
      addColliderCarved(bx0 - 0.1, bx1 + 0.3, bz - 9.9, bz + 9.9);
    }

    // ── baraki załogi ──
    for (const [z, seed] of [[-436, 2], [-455, 4]] as const) {
      const g = addHouse({ x: 484, z, w: 14, d: 6, h: 2.9, rotY: Math.PI / 2, wallMat: mats.plasterDim, tint: 0x9ba182, roofMat: mats.roofTin, roofH: 1.5, darkDoor: true, chimney: seed === 2, seed, litRatio: seed === 2 ? 0.5 : 0.1 });
      addSignBoard(g, makeSignTexture([seed === 2 ? 'BARAK 1' : 'BARAK 2'], { w: 256, h: 80, bg: '#4b5439', fg: '#dcd3b4', border: '#4b5439', font: 'Arial, sans-serif' }), 1.6, 2.45, 3.08, 1.3, 0.4);
    }

    // ── ciężarówka z aparatownią ──
    {
      const x = 508;
      const z = -466;
      const g = new THREE.Group();
      g.position.set(x, getTerrainHeight(x, z), z);
      g.rotation.y = 0.5;
      root.add(g);
      addBox(g, mats.iron, 0, 0.85, 0, 2.1, 0.26, 7.0);
      addBox(g, mats.painted, 0, 2.2, -1.1, 2.4, 2.2, 4.4).userData.tint = army;
      addBox(g, mats.painted, 0, 3.36, -1.1, 2.5, 0.14, 4.5, 0, { cast: false }).userData.tint = armyDark;
      addBox(g, mats.painted, 0, 1.95, 2.0, 2.2, 1.6, 1.5).userData.tint = army;
      addBox(g, mats.painted, 0, 1.5, 3.25, 1.7, 0.95, 1.3).userData.tint = army;
      addBox(g, mats.glassDark, 0, 2.3, 2.77, 1.8, 0.6, 0.06, 0, { cast: false });
      for (const s of [-1, 1]) {
        addBox(g, mats.glassDark, s * 1.21, 2.5, -1.1, 0.05, 0.5, 1.2, 0, { cast: false });
        for (const wz of [2.9, -1.3, -2.5]) {
          addCyl(g, mats.felt, s * 1.0, 0.52, wz, 0.52, 0.52, 0.34, 14, { rz: Math.PI / 2 });
          addCyl(g, mats.rust, s * 1.18, 0.52, wz, 0.24, 0.24, 0.05, 10, { rz: Math.PI / 2, cast: false });
        }
        addCyl(g, mats.ironPale, s * 0.65, 1.4, 3.93, 0.15, 0.15, 0.08, 10, { rx: Math.PI / 2, cast: false });
      }
      addCollider(x - 2.4, x + 2.4, z - 3.4, z + 3.4);
    }

    // ── brama, szlaban, budka ──
    {
      const gx = 495;
      const gz = -417.6;
      const a = Math.atan2(16, -11); // kierunek szosy
      const nx = Math.cos(a);
      const nz = -Math.sin(a);
      const y = getTerrainHeight(gx, gz);
      for (const s of [-1, 1]) {
        const x = gx + nx * s * 4.6;
        const z = gz + nz * s * 4.6;
        const py = getTerrainHeight(x, z);
        addBox(root, mats.concrete, x, py + 1.4, z, 0.8, 3.6, 0.8, a);
        for (let i = 0; i < 3; i++) addBox(root, mats.painted, x, py + 0.5 + i * 0.9, z, 0.84, 0.42, 0.84, a, { cast: false }).userData.tint = new THREE.Color(0xb5442e);
      }
      // uniesiony szlaban
      const x = gx + nx * 3.7;
      const z = gz + nz * 3.7;
      addBox(root, mats.iron, x, y + 0.6, z, 0.3, 1.3, 0.3, a);
      for (let i = 0; i < 8; i++) {
        const t = i * 0.78;
        const m = addBox(root, mats.painted, x - nx * t * 0.42, y + 1.2 + t * 0.9, z - nz * t * 0.42, 0.8, 0.13, 0.13, a, { rz: Math.PI - Math.atan2(0.9, 0.42), cast: i % 2 === 0 });
        m.userData.tint = new THREE.Color(i % 2 ? 0xe4dfd0 : 0xb5442e);
      }
      addSignBoard(root, makeSignTexture(['BAZA R-47', 'STÓJ! STREFA WOJSKOWA'], { w: 768, h: 220, bg: '#c3b99f', fg: '#6e1f16', border: '#6e1f16', font: 'Arial, sans-serif' }), gx - nx * 6.8, y + 1.9, gz - nz * 6.8, 2.8, 0.8, a + Math.PI);
      for (const s of [-1, 1]) addCyl(root, mats.iron, gx - nx * (6.8 + s * 1.1), y + 0.9, gz - nz * (6.8 + s * 1.1), 0.05, 0.05, 2.2, 6, { cast: false });
      const kx = gx + nx * 7.4;
      const kz = gz + nz * 7.4;
      const ky = getTerrainHeight(kx, kz);
      const box = new THREE.Group();
      box.position.set(kx, ky, kz);
      box.rotation.y = a;
      root.add(box);
      addBox(box, mats.painted, 0, 1.25, 0, 1.9, 2.5, 1.9).userData.tint = army;
      addBox(box, mats.roofTin, 0, 2.62, 0, 2.5, 0.12, 2.5, 0, { rx: 0.06 });
      addBox(box, mats.glowDim, -0.97, 1.6, 0, 0.05, 0.7, 1.1, 0, { cast: false });
      addBox(box, mats.glassDark, 0, 1.6, -0.97, 1.1, 0.7, 0.05, 0, { cast: false });
      addCollider(kx - 1.3, kx + 1.3, kz - 1.3, kz + 1.3);
    }
    // ── ogrodzenie z drutu kolczastego ──
    const fence: XZ[] = [[500, -404], [532, -399], [566, -408], [572, -442], [562, -478], [528, -490], [490, -488], [473, -468], [472, -428], [487, -412]];
    let last: V3[] | null = null;
    for (let i = 0; i < fence.length - 1; i++) {
      const [ax, az] = fence[i];
      const [bx, bz] = fence[i + 1];
      const n = Math.round(Math.hypot(bx - ax, bz - az) / 4);
      for (let k = 0; k < n; k++) {
        const x = lerp(ax, bx, k / n);
        const z = lerp(az, bz, k / n);
        const gy = getTerrainHeight(x, z);
        const out = Math.atan2(x - 520, z + 442);
        const broken = hashInt(i, k, 47) > 0.93;
        addBox(root, mats.concrete, x, gy + 1.15, z, 0.16, 2.6, 0.16, out, { rx: broken ? 0.5 : 0 });
        addBox(root, mats.concrete, x + Math.sin(out) * 0.2, gy + 2.6, z + Math.cos(out) * 0.2, 0.14, 0.62, 0.14, out, { rx: 0.7, cast: false });
        const pts: V3[] = [0.4, 0.95, 1.5, 2.05, 2.75].map((h, q): V3 => [x + (q === 4 ? Math.sin(out) * 0.35 : 0), gy + h, z + (q === 4 ? Math.cos(out) * 0.35 : 0)]);
        if (last && !broken) for (let q = 0; q < 5; q++) addWire(last[q], pts[q], 0.05 + (q % 2) * 0.06, 2);
        last = broken ? null : pts;
      }
    }
    addLampPost(505, -441, { h: 5, poleMat: mats.ironPale, color: 0xffd2a0, halo: 3.2 });
    addLampPost(531.5, -441, { h: 5, poleMat: mats.ironPale, color: 0xffd2a0, halo: 3.2 });
    addLampPost(502.5, -424.8, { h: 5, poleMat: mats.ironPale, color: 0xffd2a0, halo: 3.2 });
    for (const [x, z] of [[533, -420.5], [533.8, -421.3], [532.6, -421.8], [541.2, -441.5]]) addBarrel(x, z, mats.rust);
    addCrate(541, -418.6, 1.0, 0.3);
    addCrate(541.4, -417.2, 0.8, 0.9);
    scatterTrees({ x: 520, z: -444, rx: 92, rz: 74, inner: 0.62, n: 58, seed: 4700, minH: 5.5 }, (x, z, r, i) => {
      if (i % 3 === 0) addDeadTree(x, z, { h: 3 + r * 2.6, lean: 0.24 });
      else addBirch(x, z, 0.8 + r * 0.45, r);
    });
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  ROZLEWISKO I ŁĄKI OBRZEŻA (trzciny, głazy, krzewy, trawa, drzewa)
  // ═══════════════════════════════════════════════════════════════════════════
  /** Pierwotne 1000×1000 obsiewa buildScatter; tutaj tylko nowe regiony i pas za dawną granicą. */
  function buildOuterScatter(): void {
    const rnd = makeRng(140014);
    const tint = new THREE.Color();
    const E = 694; // dawna granica świata; dalej sieje buildFarScatter
    const outerWeight = (s: TerrainSample): number => {
      let w = 0;
      for (const id of OUTER_IDS) w += s.influences[id] ?? 0;
      return w;
    };
    const inOuter = (x: number, z: number, s: TerrainSample): boolean => Math.abs(x) > 496 || Math.abs(z) > 496 || outerWeight(s) > 0.5;

    // trzciny: płycizny przy każdym z trzech stanów wody
    for (let i = 0, made = 0; i < 26000 && made < 1500; i++) {
      const x = (rnd() * 2 - 1) * E;
      const z = (rnd() * 2 - 1) * E;
      const sm = sampleTerrain(x, z);
      const h = sm.height;
      const forest = (sm.influences.las_utopionych ?? 0) > 0.4;
      if (!inOuter(x, z, sm) || sm.pathBlend > 0.12 || sm.flatBlend > 0.4) continue;
      const shore = h > 0.34 && h < 0.98 ? 0.55 : h > 4.05 && h < 4.76 ? (forest ? 1 : 0.7) : h > 1.7 && h < 2.6 ? 0.5 : 0;
      if (rnd() > shore || !isClearArea(x, z, 1.6) || hitsCollider(x, z, 0.4)) continue;
      const bh = (1.4 + rnd() * 1.3) * (forest ? 0.85 : 1);
      const bw = 1.05 + rnd() * 0.6;
      tint.setHex(rnd() < 0.5 ? 0xffe9b8 : 0xc4cc9a).lerp(_tcC.setHex(0xe2d8a6), rnd() * 0.5);
      pushInstance(reedLists[made % 2], x, h - 0.1, z, bw, bh, bw, rnd() * 6.28, (rnd() - 0.5) * 0.12, (rnd() - 0.5) * 0.12, tint);
      made++;
    }
    // głazy
    for (let i = 0, made = 0; i < 6000 && made < 340; i++) {
      const x = (rnd() * 2 - 1) * E;
      const z = (rnd() * 2 - 1) * E;
      const sm = sampleTerrain(x, z);
      if (!inOuter(x, z, sm) || sm.pathBlend > 0.18 || sm.flatBlend > 0.25 || sm.height < 0.3 || damCrest(sm, sm.height) > 0.2) continue;
      if (!isClearArea(x, z, 1.8) || hitsCollider(x, z, 0.6)) continue;
      const s = rnd() < 0.18 ? 1.4 + rnd() * 1.7 : 0.35 + rnd() * 0.8;
      tint.setHex(rnd() < 0.3 ? 0xf2ead8 : 0xd2cabb).multiplyScalar(0.8 + rnd() * 0.32);
      pushInstance(rockLists[made % 3], x, sm.height + s * 0.16, z, s * (0.85 + rnd() * 0.5), s * (0.6 + rnd() * 0.42), s * (0.85 + rnd() * 0.5), rnd() * 6.28, rnd() * 0.5, rnd() * 0.5, tint);
      made++;
    }
    // krzewy na suchszych wzgórzach
    for (let i = 0, made = 0; i < 5000 && made < 230; i++) {
      const x = (rnd() * 2 - 1) * E;
      const z = (rnd() * 2 - 1) * E;
      const sm = sampleTerrain(x, z);
      if (outerWeight(sm) < 0.45 || sm.pathBlend > 0.2 || sm.flatBlend > 0.3 || sm.height < 2.6 || damCrest(sm, sm.height) > 0.2) continue;
      if (!isClearArea(x, z, 2.4) || hitsCollider(x, z, 1.2)) continue;
      const sw = 1.0 + rnd() * 1.6;
      tint.setHex(rnd() < 0.5 ? 0xb4bd98 : 0xd2caa0).multiplyScalar(0.75 + rnd() * 0.3);
      pushInstance(bushList, x, sm.height - 0.1, z, sw * 1.25, (0.6 + rnd() * 0.7) * 2.1, sw * 1.25, rnd() * 6.28, 0, 0, tint);
      made++;
    }
    // jesienna trawa wokół celów wędrówki
    const hubs: Array<[number, number, number]> = [
      [495, -38, 48], [-300, -470, 72], [-250, -462, 40], [30, -470, 60], [-520, -180, 70], [-524, 414, 60], [-500, 380, 40], [506, 378, 46], [518, -440, 62],
    ];
    const splat = new THREE.Vector4();
    for (let i = 0, made = 0; i < 42000 && made < 7600; i++) {
      const hub = hubs[i % hubs.length];
      const a = rnd() * Math.PI * 2;
      const r = Math.sqrt(rnd()) * hub[2];
      const x = hub[0] + Math.cos(a) * r;
      const z = hub[1] + Math.sin(a) * r;
      const sm = sampleTerrain(x, z);
      if (sm.pathBlend > 0.3 || sm.height < 0.6) continue;
      terrainSplat(sm, x, z, 0, splat);
      if (splat.x < 0.3 + rnd() * 0.5 || hitsCollider(x, z, 0.1)) continue;
      const gw = 0.7 + rnd() * 0.7;
      tint.setHex(rnd() < 0.55 ? 0xf2dca6 : 0xc2c890).multiplyScalar(0.72 + rnd() * 0.34);
      pushInstance(grassLists[made % 2], x, sm.height - 0.04, z, gw, 0.34 + rnd() * rnd() * 0.65, gw, rnd() * 6.28, 0, 0, tint);
      made++;
    }
    // samotne drzewa wzdłuż nowych dróg
    for (const id of ['road_stary_sanatorium', 'road_stary_elektrownia', 'road_nowy_brzeg_radar', 'trail_wiezienie_cmentarz', 'trail_barki_osada']) {
      const sampler = makeCorridorSampler(cxOf(id));
      for (let s = 30, k = 0; s < sampler.total - 24; s += 17, k++) {
        const q = sampler.offsetAt(s, (k % 2 ? 1 : -1) * (6.5 + rnd() * 3.5));
        const sm = sampleTerrain(q.x, q.z);
        const roll = rnd();
        if (sm.pathBlend > 0.3 || sm.height < 0.8 || !isClearArea(q.x, q.z, 3.2) || hitsCollider(q.x, q.z, 1.5) || Math.hypot(q.x - 262, q.z + 248) < 60) continue;
        if (roll < 0.36) addPoplar(q.x, q.z, 0.85 + roll * 0.4);
        else if (roll < 0.62) addWillow(q.x, q.z, 0.9, k % 2);
        else if (roll < 0.84) addDeadTree(q.x, q.z, { h: 3 + roll * 2, lean: 0.22 });
      }
      // co któryś słup z latarnią, żeby drogę było widać o zmierzchu
      for (let s = 46, k = 0; s < sampler.total - 30; s += 52, k++) {
        const q = sampler.offsetAt(s, (k % 2 ? 1 : -1) * 4.6);
        if (getTerrainHeight(q.x, q.z) > 1.1 && isClearArea(q.x, q.z, 2.4) && !hitsCollider(q.x, q.z, 0.8)) addLampPost(q.x, q.z);
      }
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  DRUGI BRZEG: pięć krain za dawną granicą mapy
  // ═══════════════════════════════════════════════════════════════════════════
  const place = (x: number, y: number, z: number, ry = 0, parent: THREE.Object3D = root): THREE.Group => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = ry;
    parent.add(g);
    return g;
  };
  const put = (parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0, ry = 0, o: MeshOpts = {}): THREE.Mesh => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(o.rx ?? 0, ry, o.rz ?? 0, 'YXZ');
    m.castShadow = o.cast ?? true;
    m.receiveShadow = o.receive ?? true;
    parent.add(m);
    return m;
  };
  const glassMat = (map: THREE.Texture, color: number): THREE.MeshBasicMaterial => worldMaterial(new THREE.MeshBasicMaterial({ map, color, side: THREE.DoubleSide }), 0);
  const saltStone = worldMaterial(
    new THREE.MeshStandardMaterial({ map: tex.stone.map, bumpMap: tex.stone.orm, bumpScale: 5, roughnessMap: tex.stone.orm, color: new THREE.Color(0xe9e2d0).multiplyScalar(1.5), roughness: 1, metalness: 0 }),
    tex.stone.tile * 1.5,
  );
  /** Kryształy soli wyrastające z gruntu. */
  function addCrystals(x: number, z: number, s: number, seed = 0, y = getTerrainHeight(x, z)): void {
    const r = hashInt(Math.round(x * 5), Math.round(z * 7), 61 + seed);
    pushInstance(crystalLists[seed % 2], x, y + s * 0.42, z, s * 0.95, s * (1 + r * 0.7), s * 0.95, r * 6.28, (r - 0.5) * 0.5, (0.5 - r) * 0.4, new THREE.Color(0xe6e4da));
  }
  /**
   * Tarcza zegara patrząca wzdłuż +Z grupy `parent`. `speed` = 0 zatrzymuje wskazówki na 3:08,
   * wartość ujemna cofa czas.
   */
  function addClockFace(parent: THREE.Object3D, x: number, y: number, z: number, ry: number, R: number, speed: number, rim: THREE.Material = mats.brassDim): void {
    const f = place(x, y, z, ry, parent);
    addCyl(f, clockMat, 0, 0, 0, R, R, 0.16, 28, { rx: Math.PI / 2, cast: false });
    addTorus(f, rim, 0, 0, 0.08, R, R * 0.07, { cast: false });
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const big = i % 3 === 0;
      addBox(f, mats.iron, Math.sin(a) * R * 0.82, Math.cos(a) * R * 0.82, 0.1, R * (big ? 0.075 : 0.045), R * (big ? 0.2 : 0.12), 0.05, 0, { rz: -a, cast: false });
    }
    for (const [len, w, turn, v] of [[0.56, 0.1, (3 + 8 / 60) / 12, speed / 12], [0.84, 0.06, 8 / 60, speed]] as const) {
      const h = new THREE.Group();
      h.position.z = 0.16 + w * 0.6;
      h.rotation.z = -turn * Math.PI * 2;
      if (speed !== 0) {
        h.userData.dynamic = true;
        clockHands.push({ obj: h, speed: v, base: h.rotation.z });
      }
      f.add(h);
      addBox(h, mats.iron, 0, (R * len) / 2 - R * 0.09, 0, R * w, R * (len + 0.18), 0.05, 0, { cast: false });
      addCyl(h, mats.brass, 0, 0, 0.02, R * 0.085, R * 0.085, 0.07, 12, { rx: Math.PI / 2, cast: false });
    }
  }
  /** Garść snopów słońca wokół punktu. */
  function addRays(x: number, z: number, y: number, rx: number, rz: number, n: number, o: { w?: number; len?: number; power?: number } = {}): void {
    const rnd = makeRng(Math.round(x * 3 + z * 7 + n));
    for (let i = 0; i < n; i++) {
      godRays.push({ x: x + (rnd() * 2 - 1) * rx, y, z: z + (rnd() * 2 - 1) * rz, width: (o.w ?? 5) * (0.55 + rnd() * 0.9), length: (o.len ?? 42) * (0.75 + rnd() * 0.5), power: (o.power ?? 0.8) * (0.55 + rnd() * 0.45) });
    }
  }
  /** Zakapturzona figura z solnego kamienia. */
  const robeGeo = new THREE.LatheGeometry([[0.78, 0], [0.7, 0.25], [0.5, 1.1], [0.42, 1.7], [0.5, 2.15], [0.34, 2.5], [0.2, 2.62], [0.27, 2.85], [0.2, 3.12], [0.001, 3.26]].map(([r, y]) => new THREE.Vector2(r, y)), 14);
  function addMourner(parent: THREE.Object3D, x: number, y: number, z: number, s: number, ry: number, mat: THREE.Material = mats.trim): void {
    const g = place(x, y, z, ry, parent);
    g.scale.setScalar(s);
    put(g, robeGeo, mat);
    for (const e of [-1, 1]) addBox(g, mat, e * 0.26, 1.72, 0.4, 0.2, 0.95, 0.24, 0, { rx: -0.75, rz: e * -0.32 });
    addSphere(g, mats.stoneDark, 0, 2.88, 0.13, 0.15, 1, 1.25, 1, { cast: false });
  }

  // ── 16. ZATOPIONA KATEDRA SOLNA ────────────────────────────────────────────
  function buildCathedral(): void {
    const X = CATHEDRAL_POS.x;
    const Z0 = 1016; // lico fasady; nawa biegnie ku +Z
    const Y = getTerrainHeight(X, 1040);
    const g = place(X, Y, Z0);
    const lancet = glassMat(makeStainedGlass(false), 0xffe9cc);
    const lancetDim = glassMat(lancet.map!, 0x6b6660);
    const roseGlass = glassMat(makeStainedGlass(true), 0xfff0d8);
    const rnd = makeRng(1016);
    // ciosy w skali budowli: ten sam kamień co w wiosce, ale większe bloki i jaśniejsza zaprawa solna
    const ashlar = worldMaterial(
      new THREE.MeshStandardMaterial({ map: tex.stone.map, bumpMap: tex.stone.orm, bumpScale: 6, roughnessMap: tex.stone.orm, color: new THREE.Color(0xf6ecd8).multiplyScalar(1.7), roughness: 1, metalness: 0 }),
      tex.stone.tile * 2.6,
    );

    const pinnacle = (p: THREE.Object3D, x: number, y: number, z: number, s: number): void => {
      addBox(p, saltStone, x, y + s * 0.9, z, s, s * 1.8, s);
      addCyl(p, mats.salt, x, y + s * 3.1, z, s * 0.62, 0.03, s * 2.7, 6, { ry: 0.78 });
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) addGable(p, saltStone, x + a * s * 0.3, y + s * 1.7, z + b * s * 0.3, s * 0.9, s * 0.62, s * 0.7, b ? Math.PI / 2 : 0, { cast: false });
      addSphere(p, mats.salt, x, y + s * 4.5, z, s * 0.16, 1, 1, 1, { cast: false });
    };
    /** Okno ostrołukowe w ścianie patrzącej ku +Z grupy: szkło, opaska, laskowanie. */
    const gothicWindow = (p: THREE.Object3D, x: number, y0: number, w: number, spring: number, rise: number, z: number, lit: boolean, band = 0.34): void => {
      put(p, paneGeometry(ogive(w, y0, spring, rise)), lit ? lancet : lancetDim, x, 0, z, 0, { cast: false, receive: false });
      put(p, archBand(w, y0, spring, rise, band, 0.42), mats.salt, x, 0, z + 0.08, 0, { cast: false });
      if (w > 1.8) {
        for (const s of w > 3.6 ? [-0.25, 0, 0.25] : [0]) addBox(p, saltStone, x + s * w, (y0 + spring + rise * 0.55) / 2, z + 0.06, 0.16, spring + rise * 0.55 - y0, 0.24, 0, { cast: false });
        for (let y = y0 + 1.6; y < spring; y += 1.7) addBox(p, mats.iron, x, y, z + 0.05, w, 0.06, 0.08, 0, { cast: false });
        addTorus(p, saltStone, x, spring + rise * 0.3, z + 0.06, w * 0.2, 0.09, { cast: false });
      }
      addBox(p, mats.salt, x, y0 - 0.12, z + 0.16, w + 0.9, 0.26, 0.6, 0, { cast: false });
    };

    // ── wieże fasady: północna cała, południowa bez hełmu ──
    const TW = 11;
    for (const s of [-1, 1]) {
      const broken = s > 0;
      const H = broken ? 33 : 37;
      const t = place(s * 15, 0, TW / 2, 0, g);
      addBox(t, ashlar, 0, H / 2 - 1, 0, TW, H + 2, TW);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        for (const [w, h] of [[2.5, H * 0.42], [1.95, H * 0.74], [1.45, H]]) addBox(t, saltStone, (sx * TW) / 2, h / 2 - 1, (sz * TW) / 2, w, h + 2, w);
      }
      for (const y of [1.4, 9.6, 19.4, 28.4, H]) addBox(t, mats.salt, 0, y, 0, TW + 0.7, 0.42, TW + 0.7, 0, { cast: y === H });
      for (let k = 0; k < 4; k++) {
        const face = place(0, 0, 0, (k * Math.PI) / 2, t);
        for (const x of [-2.2, 2.2]) {
          if (k !== 0) gothicWindow(face, x, 11.2, 1.7, 15.2, 2.1, TW / 2 + 0.05, (k + x + s) % 3 !== 0);
          gothicWindow(face, x, 21, 1.7, 24.8, 2.1, TW / 2 + 0.05, k === 2);
        }
        // ślepe arkady cokołu
        for (const x of [-2.9, 0, 2.9]) put(face, archBand(1.7, 2.4, 5.4, 1.9, 0.26, 0.3), mats.salt, x, 0, TW / 2 + 0.08, 0, { cast: false });
        // dzwonnica: przezrocza na cztery strony
        if (!broken || k < 2) {
          const top = broken ? 9 - k * 2.2 : 12.5;
          put(face, slabGeometry(broken ? [[-5.1, H], [5.1, H], [5.1, H + top - 3.4], [2.9, H + top - 1], [1, H + top - 2], [-2.4, H + top + 1.2], [-5.1, H + top]] : rectPath(TW - 0.8, H, H + top), broken ? [] : [ogive(2.7, H + 1.4, H + 7, 2.7, -2.3), ogive(2.7, H + 1.4, H + 7, 2.7, 2.3)], 1.0), ashlar, 0, 0, TW / 2 - 0.9);
          if (!broken) for (const x of [-2.3, 2.3]) put(face, archBand(2.7, H + 1.4, H + 7, 2.7, 0.3, 0.5), mats.salt, x, 0, TW / 2 - 0.25, 0, { cast: false });
        }
      }
      if (!broken) {
        const B = H + 12.5;
        addBox(t, mats.salt, 0, B + 0.2, 0, TW + 0.6, 0.6, TW + 0.6);
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) pinnacle(t, (sx * TW) / 2, B + 0.4, (sz * TW) / 2, 1.5);
        addCyl(t, mats.roofCopper, 0, B + 14, 0, 5.3, 0.12, 27, 8, { ry: Math.PI / 8 });
        for (let e = 0; e < 8; e++) for (let i = 1; i < 9; i++) {
          const k = i / 9.4;
          const a = (e / 8) * Math.PI * 2 + Math.PI / 8;
          addBox(t, mats.salt, Math.sin(a) * 5.3 * (1 - k), B + 0.5 + k * 27, Math.cos(a) * 5.3 * (1 - k), 0.34, 0.5, 0.34, a, { cast: false });
        }
        addSphere(t, mats.brass, 0, B + 27.8, 0, 0.55);
        addBox(t, mats.brass, 0, B + 30, 0, 0.2, 3.8, 0.2);
        addBox(t, mats.brass, 0, B + 30.7, 0, 1.8, 0.2, 0.2);
        addWarningLamp(X - 15, Y + B + 26, Z0 + TW / 2, 7, 5.2, 0.7);
        // dzwon Zofia
        put(t, new THREE.LatheGeometry([[1.75, 0], [1.6, 0.3], [1.25, 1.2], [1.05, 2.1], [0.7, 2.6], [0.001, 2.75]].map(([r, y]) => new THREE.Vector2(r, y)), 22), mats.brass, 0, H + 4.4, 0);
        for (const dx of [-0.6, 0.6]) addBox(t, mats.woodDark, 0, H + 7.4 + dx * 0.2, dx, 9.4, 0.4, 0.4);
      } else {
        for (let i = 0; i < 16; i++) {
          const a = rnd() * 6.28;
          addBox(t, i % 3 ? ashlar : saltStone, Math.cos(a) * 4.9, H + 0.4 + rnd() * 1.1, Math.sin(a) * 4.9, 0.8 + rnd(), 0.8 + rnd() * 1.8, 0.8 + rnd(), rnd() * 3, { rz: rnd() * 0.5 });
        }
        for (let i = 0; i < 5; i++) addCrystals(X + 11 + rnd() * 8, Z0 + 1.5 + rnd() * 8, 1.6 + rnd() * 1.6, i, Y + H + 0.3);
      }
      addCollider(X + s * 15 - 6.4, X + s * 15 + 6.4, Z0 - 1.2, Z0 + TW + 0.8);
    }
    // zerwany hełm leży na dziedzińcu
    {
      const fx = 12;
      const fz = 1000;
      const f = place(fx, getTerrainHeight(fx, fz) + 2.6, fz, 0.35);
      addCyl(f, mats.roofCopper, 0, 0, 0, 5.0, 1.9, 15, 8, { rx: Math.PI / 2 - 0.12 });
      addCyl(f, mats.roofCopper, 1.8, -1.0, 12.4, 1.7, 0.1, 8.6, 6, { rx: Math.PI / 2 + 0.08, rz: 0.3 });
      // wyłamana podstawa: ciemne wnętrze i poszarpane krokwie zamiast gładkiego denka
      addCyl(f, mats.woodDark, 0, -0.91, -7.54, 4.3, 4.3, 0.12, 8, { rx: Math.PI / 2 - 0.12, cast: false });
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2;
        const len = 1.2 + hashInt(i, 7, 3) * 2.6;
        const r = 4.45 + hashInt(i, 2, 9) * 0.3;
        const along = -7.45 - len * 0.35;
        addBox(f, i % 3 ? mats.woodDark : mats.timber, Math.cos(a) * r, -0.9 + Math.sin(a) * r + (along + 7.45) * 0.12, along, 0.34 + hashInt(i, 5, 1) * 0.3, 0.22, len, (hashInt(i, 1, 4) - 0.5) * 0.3, { rx: -0.12 + (hashInt(i, 8, 2) - 0.5) * 0.3 });
      }
      for (let i = 0; i < 13; i++) addBox(root, i % 2 ? ashlar : saltStone, fx - 13 + rnd() * 22, Y + 0.25, fz - 8 + rnd() * 26, 0.6 + rnd() * 1.6, 0.6 + rnd(), 0.6 + rnd() * 1.4, rnd() * 3, { rx: rnd() * 0.6, rz: rnd() * 0.6 });
      addCollider(fx - 5.6, fx + 6.2, fz - 8, fz + 8.6);
    }

    // ── fasada środkowa: portal, galeria królów, rozeta ──
    const PW = 7.2;
    put(g, slabGeometry([[-10, -1.5], [10, -1.5], [10, 31], [0, 43], [-10, 31]], [ogive(PW, -1.2, 5.6, 6.2), circlePath(5.2, 22.6)], 2.4), ashlar, 0, 0, 1.4);
    for (let i = 0; i < 5; i++) put(g, archBand(PW - 0.08 + i * 0.95, -0.8, 5.6, 6.16 + i * 0.5, 0.42, 0.7), i % 2 ? ashlar : mats.salt, 0, 0, 0.35 - i * 0.42);
    addGable(g, saltStone, 0, 12.6, -1.0, 1.6, 5.4, 9, Math.PI / 2, { cast: false });
    for (let i = 0; i < 7; i++) {
      const x = -7.8 + i * 2.6;
      if (Math.abs(x) < 4) continue;
      put(g, archBand(1.5, 13.2, 15.2, 1.4, 0.2, 0.5), mats.salt, x, 0, -0.1, 0, { cast: false });
      addMourner(g, x, 13.2, -0.05, 0.62, Math.PI);
    }
    addBox(g, mats.salt, 0, 12.9, -0.1, 20, 0.4, 1.0, 0, { cast: false });
    put(g, new THREE.CircleGeometry(5.25, 40), roseGlass, 0, 22.6, 1.3, Math.PI, { cast: false, receive: false });
    for (const [r, tube] of [[5.35, 0.5], [3.9, 0.17], [2.65, 0.17], [1.35, 0.2], [0.62, 0.14]]) addTorus(g, r > 5 ? mats.salt : saltStone, 0, 22.6, r > 5 ? 0.15 : 0.95, r, tube, { cast: false });
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const r0 = i % 2 ? 2.65 : 0.62;
      const rm = (r0 + 5.2) / 2;
      addBox(g, saltStone, Math.cos(a) * rm, 22.6 + Math.sin(a) * rm, 0.95, 5.2 - r0, 0.15, 0.24, 0, { rz: a, cast: false });
    }
    for (const s of [-1, 1]) addBox(g, mats.salt, s * 5, 37.2, 0.1, 15.9, 0.6, 1.1, 0, { rz: s * -0.876, cast: false });
    addBox(g, mats.salt, 0, 44.6, 1.2, 0.36, 4.2, 0.36);
    addBox(g, mats.salt, 0, 45.4, 1.2, 2.2, 0.36, 0.36);
    for (const s of [-1, 1]) addCollider(X + s * 6.75 - 3.0, X + s * 6.75 + 3.0, Z0 - 0.6, Z0 + 2.8);
    const roseHalo = addHalo(g, glowTex, 0xffc98a, 0, 22.6, -1.2, 19, 19, 0.3);
    flickers.push({ mat: roseHalo.material as THREE.SpriteMaterial, base: 0.3, amp: 0.05, speed: 0.7, phase: 0 });

    // ── nawa bez dachu: arkady, clerestorium, żebra sklepień, przypory ──
    const BAY = 7.5;
    const N = 7;
    const z1 = 2.6;
    const full = [[1, 1], [1, 1], [1, 1], [1, 0], [1, 0], [0, 1], [1, 1]];
    const bayWall = (tall: boolean): THREE.BufferGeometry =>
      slabGeometry(
        tall ? rectPath(BAY, -1.2, 27) : [[-BAY / 2, -1.2], [BAY / 2, -1.2], [BAY / 2, 16], [BAY * 0.28, 14.4], [0.4, 15.6], [-BAY * 0.2, 13.6], [-BAY / 2, 14.8]],
        tall ? [ogive(5.3, -1.0, 6.6, 4.4), ogive(3.0, 16.2, 20.6, 3.0)] : [ogive(5.3, -1.0, 6.6, 4.4)],
        1.3,
      );
    const wallTall = bayWall(true);
    const wallLow = bayWall(false);
    // opaski są o 4 cm węższe od otworów w murze: ta sama płaszczyzna podniebienia migotałaby
    const arcadeBand = archBand(5.22, 6.4, 6.6, 4.36, 0.44, 1.6);
    const clearBand = archBand(2.92, 16.2, 20.6, 2.96, 0.36, 1.6);
    const aisleWall = slabGeometry(rectPath(BAY, -1.2, 12.6), [ogive(3.4, 3, 6.8, 3.2)], 1.1);
    const ribT = archBand(16.8, 18.6, 19.4, 9.6, 0.8, 0.85, 12);
    const ribD = archBand(Math.hypot(16.8, BAY) - 0.8, 18.6, 19.4, 9.6, 0.5, 0.5, 12);
    const flyer = slabGeometry([[0, 0], [1.6, 3.4], [4.2, 5.8], [9, 7.4], [9, 9.4], [0, 3.2]], [], 0.85);
    for (let i = 0; i <= N; i++) {
      const z = z1 + i * BAY;
      for (const s of [-1, 1]) {
        const tallHere = (full[Math.min(i, N - 1)][s < 0 ? 0 : 1] || (i > 0 && full[i - 1][s < 0 ? 0 : 1])) === 1;
        const h = tallHere ? 19 : 12;
        // filar wiązkowy
        addCyl(g, ashlar, s * 9, h / 2 - 1, z, 0.95, 0.95, h + 2, 14);
        for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) addCyl(g, saltStone, s * 9 + a * 0.95, h / 2 - 1, z + b * 0.95, 0.26, 0.26, h + 2, 8, { cast: false });
        addCyl(g, mats.salt, s * 9, 0.35, z, 1.65, 1.35, 0.8, 14);
        addCyl(g, mats.salt, s * 9, 6.5, z, 1.25, 1.6, 0.7, 14, { cast: false });
        if (tallHere) addCyl(g, mats.salt, s * 9, 19.1, z, 1.1, 1.5, 0.8, 14, { cast: false });
        addCollider(X + s * 9 - 1.1, X + s * 9 + 1.1, Z0 + z - 1.1, Z0 + z + 1.1);
        // skarpa z pinaklem i łuk przyporowy
        if (i > 1) {
          addBox(g, ashlar, s * 19, 5.2, z, 2.8, 13, 1.35);
          addBox(g, ashlar, s * 18.8, 14, z, 2.1, 5.2, 1.2);
          pinnacle(g, s * 18.8, 16.4, z, 1.25);
          if (tallHere) put(g, flyer, saltStone, s * 18.4, 13.4, z, s > 0 ? Math.PI : 0);
          addCollider(X + s * 19 - 1.6, X + s * 19 + 1.6, Z0 + z - 0.9, Z0 + z + 0.9);
        }
        if (i === N) continue;
        const zc = z + BAY / 2;
        const tall = full[i][s < 0 ? 0 : 1] === 1;
        put(g, tall ? wallTall : wallLow, ashlar, s * 9, 0, zc, Math.PI / 2);
        put(g, arcadeBand, mats.salt, s * 9, 0, zc, Math.PI / 2, { cast: false });
        if (tall) {
          put(g, clearBand, mats.salt, s * 9, 0, zc, Math.PI / 2, { cast: false });
          addBox(g, mats.salt, s * 9, 27.1, zc, 1.9, 0.5, BAY, 0, { cast: false });
          addBox(g, mats.salt, s * 9, 14.6, zc, 1.8, 0.34, BAY, 0, { cast: false });
          if (i % 2 === 0) put(g, paneGeometry(ogive(3.0, 16.2, 20.6, 3.0)), lancet, s * 9, 0, zc, Math.PI / 2, { cast: false, receive: false });
        }
        if (i > 0) {
          put(g, aisleWall, ashlar, s * 17, 0, zc, Math.PI / 2);
          const face = place(s * 17, 0, zc, (s * Math.PI) / 2, g);
          gothicWindow(face, 0, 3, 3.4, 6.8, 3.2, 0.2, (i + (s > 0 ? 1 : 0)) % 3 !== 0);
          addBox(g, mats.salt, s * 17, 12.7, zc, 1.7, 0.4, BAY, 0, { cast: false });
          if (i < 4 && (s < 0 || i < 3)) addBox(g, mats.roofSlate, s * 13.4, 14.4, zc, 8.6, 0.28, BAY + 0.1, 0, { rz: s * -0.36 });
          addCollider(X + s * 17 - 0.8, X + s * 17 + 0.8, Z0 + z, Z0 + z + BAY);
        }
      }
      if (i < N && full[i][0] && full[i][1]) {
        put(g, ribT, saltStone, 0, 0, z);
        if (i !== 1) for (const e of [-1, 1]) put(g, ribD, mats.salt, 0, 0, z + BAY / 2, e * Math.atan2(BAY, 16.8), { cast: false });
      }
    }

    // ── absyda ──
    const za = z1 + N * BAY;
    const seg = 2 * 9.2 * Math.tan(Math.PI / 10) + 0.5;
    for (let k = -2; k <= 2; k++) {
      const a = (k * Math.PI) / 5;
      const f = place(Math.sin(a) * 9.2, 0, za + Math.cos(a) * 9.2, a, g);
      put(f, slabGeometry(rectPath(seg, -1.2, 25), [ogive(3.7, 4, 16, 3.6)], 1.2), mats.stone);
      gothicWindow(f, 0, 4, 3.7, 16, 3.6, 0.2, true);
      put(f, paneGeometry(ogive(3.7, 4, 16, 3.6)), lancet, 0, 0, -0.1, Math.PI, { cast: false, receive: false });
      addBox(f, mats.salt, 0, 25.2, 0, seg, 0.5, 1.8);
      const b = a + Math.PI / 10;
      if (k < 2) {
        addBox(g, saltStone, Math.sin(b) * 10.4, 10, za + Math.cos(b) * 10.4, 1.2, 23, 2.2, b);
        pinnacle(g, Math.sin(b) * 10.4, 21.4, za + Math.cos(b) * 10.4, 1.3);
      }
      const wx = X + Math.sin(a) * 9.2;
      const wz = Z0 + za + Math.cos(a) * 9.2;
      const ex = Math.abs(Math.cos(a)) * 3 + 0.6;
      const ez = Math.abs(Math.sin(a)) * 3 + 0.6;
      addCollider(wx - ex, wx + ex, wz - ez, wz + ez);
    }
    // posadzka, stopnie i ołtarz z bryły soli
    addBox(g, mats.paving, 0, -0.16, z1 + (N * BAY) / 2, 17, 0.4, N * BAY + 3, 0, { cast: false });
    for (let i = 0; i < 3; i++) addCyl(g, saltStone, 0, 0.05 + i * 0.2, za + 1.2, 7.4 - i * 1.1, 7.4 - i * 1.1, 0.22, 28, { cast: false });
    addBox(g, mats.salt, 0, 1.3, za + 2.4, 4.6, 1.5, 1.7);
    addBox(g, saltStone, 0, 2.12, za + 2.4, 5.2, 0.24, 2.1);
    addCollider(X - 2.8, X + 2.8, Z0 + za + 1.2, Z0 + za + 3.6);
    for (let i = 0; i < 9; i++) addCrystals(X - 4 + i, Z0 + za + 4.6 + Math.sin(i * 2.1) * 0.7, 2.0 + 2.4 * Math.sin(((i + 0.5) / 9) * Math.PI), i, Y + 0.4);
    addTorus(g, mats.brass, 0, 6.4, za + 3.4, 1.5, 0.1, { cast: false });
    for (let i = 0; i < 16; i++) addBox(g, mats.brass, Math.cos(i * 0.3927) * 2.1, 6.4 + Math.sin(i * 0.3927) * 2.1, za + 3.4, i % 2 ? 0.7 : 1.2, 0.07, 0.07, 0, { rz: i * 0.3927, cast: false });
    addHalo(g, glowTex, 0xffd9a0, 0, 6.4, za + 3.1, 9, 9, 0.55);
    addPointLight(X, Y + 4.4, Z0 + za + 0.6, 0xffc98a, 30, 24);
    for (let i = 0; i < 26; i++) {
      const x = (i % 13) * 0.42 - 2.5;
      const h = 0.18 + rnd() * 0.4;
      const z = za + (i < 13 ? 1.75 : 2.9);
      addCyl(g, mats.paper, x, 2.24 + h / 2, z, 0.05, 0.05, h, 6, { cast: false });
      addSphere(g, mats.glowAmber, x, 2.3 + h, z, 0.045, 1, 1.9, 1, { cast: false });
    }
    // ławki zostawione w dniu zalania
    for (let r = 0; r < 9; r++) {
      const z = 11 + r * 3.9;
      if (Math.abs(z - 24) < 3.4) continue;
      for (const s of [-1, 1]) {
        if (rnd() < 0.18) continue;
        const b = place(s * 4.7 + rnd() * 0.3, 0.05, z + rnd() * 0.5, (rnd() - 0.5) * 0.25, g);
        addBox(b, mats.woodDark, 0, 0.5, 0, 5, 0.09, 0.5);
        addBox(b, mats.woodDark, 0, 0.86, -0.27, 5, 0.6, 0.07, 0, { rx: 0.12 });
        for (const e of [-1, 1]) addBox(b, mats.woodMid, e * 2.5, 0.5, -0.05, 0.1, 1.05, 0.7);
        addCollider(X + s * 4.7 - 2.4, X + s * 4.7 + 2.4, Z0 + z - 0.35, Z0 + z + 0.45);
      }
    }
    // żyrandole-korony na łańcuchach
    for (const z of [z1 + BAY, z1 + BAY * 2]) {
      const c = new THREE.Group();
      c.position.set(X, Y + 28.2, Z0 + z);
      c.userData.dynamic = true;
      root.add(c);
      addCyl(c, mats.iron, 0, -8, 0, 0.04, 0.04, 16, 6, { cast: false });
      addTorus(c, mats.brassDim, 0, -17, 0, 2.2, 0.1, { rx: Math.PI / 2 });
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        addCyl(c, mats.paper, Math.cos(a) * 2.2, -16.7, Math.sin(a) * 2.2, 0.06, 0.06, 0.5, 6, { cast: false });
        addSphere(c, mats.glowAmber, Math.cos(a) * 2.2, -16.35, Math.sin(a) * 2.2, 0.08, 1, 1.8, 1, { cast: false });
        if (i % 3 === 0) addCyl(c, mats.iron, Math.cos(a) * 1.1, -16.5, Math.sin(a) * 1.1, 0.025, 0.025, 2.45, 6, { rz: Math.cos(a) * 1.13, rx: -Math.sin(a) * 1.13, cast: false });
      }
      addHalo(c, glowTex, 0xffbd72, 0, -16.6, 0, 7, 5, 0.5);
      pendulums.push({ obj: c, axis: 'z', amp: 0.035, speed: 0.6, phase: z });
      addPointLight(X, Y + 11, Z0 + z, 0xffbd72, 26, 22);
    }

    // ── zejście do krypty na dziedzińcu ──
    {
      const cz = 1002;
      const c = place(X, getTerrainHeight(X, cz), cz, Math.PI);
      addBox(c, mats.stone, 0, 1.9, -2.1, 5.6, 4.8, 3.2);
      addGable(c, mats.roofCopper, 0, 4.2, -2.0, 4.2, 2.5, 6.6, Math.PI / 2);
      put(c, slabGeometry([[-3.1, -0.8], [3.1, -0.8], [3.1, 4.4], [0, 7.2], [-3.1, 4.4]], [ogive(2.5, -0.6, 2.3, 1.9)], 0.8), saltStone, 0, 0, -0.35);
      for (let i = 0; i < 3; i++) put(c, archBand(2.42 + i * 0.5, 0, 2.3, 1.86 + i * 0.25, 0.24, 0.4), i % 2 ? mats.stone : mats.salt, 0, 0, 0.12 + i * 0.14, 0, { cast: false });
      put(c, paneGeometry(ogive(2.5, 0, 2.3, 1.9)), mats.litDoor, 0, 0, -0.45, 0, { cast: false });
      addTorus(c, mats.salt, 0, 5.4, 0.1, 0.55, 0.09, { cast: false });
      for (const s of [-1, 1]) {
        pinnacle(c, s * 3.1, 4.2, -0.35, 0.6);
        addMourner(c, s * 4.3, 0, 0.6, 0.95, 0);
        addCrystals(X + s * 3.5, cz + 3.2, 1.3, s + 1);
      }
      const halo = addHalo(c, glowTex, 0xffb867, 0, 2.1, 0.7, 4.6, 5.2, 0.5);
      flickers.push({ mat: halo.material as THREE.SpriteMaterial, base: 0.5, amp: 0.1, speed: 3.1, phase: 1 });
      addPointLight(X, Y + 2.6, cz - 1.8, 0xffb867, 20, 14);
      // punkt wejścia leży w progu, więc zwykły margines ochronny nie zostawiłby żadnej ściany
      colliders.push({ minX: X - 2.9, maxX: X + 2.9, minZ: cz + 1.4, maxZ: cz + 3.8 });
    }

    // ── droga procesyjna: płaczki i słupy z solnym światłem ──
    for (let i = 0; i < 6; i++) {
      const z = 984 - i * 16;
      for (const s of [-1, 1]) {
        const x = X + s * (i === 0 ? 9 : 5.4);
        const y = getTerrainHeight(x, z);
        if (i % 2) {
          addBox(root, saltStone, x, y + 0.5, z, 1.7, 1.6, 1.7);
          addMourner(root, x, y + 1.3, z, 1.15, s < 0 ? Math.PI / 2 : -Math.PI / 2);
        } else {
          addBox(root, saltStone, x, y + 0.3, z, 1.2, 1.2, 1.2);
          addCyl(root, mats.stone, x, y + 2.3, z, 0.36, 0.28, 3.4, 10);
          addCyl(root, mats.salt, x, y + 4.1, z, 0.3, 0.55, 0.4, 10, { cast: false });
          addSphere(root, mats.glowWarm, x, y + 4.62, z, 0.3, 1, 1.25, 1, { cast: false });
          const halo = addHalo(root, glowTex, 0xffc27a, x, y + 4.6, z, 3.6, 3.6, 0.55);
          flickers.push({ mat: halo.material as THREE.SpriteMaterial, base: 0.55, amp: 0.08, speed: 2.2 + i * 0.2, phase: x + z });
          addLampCone(x, y + 4.4, z, 0xffc27a, 3);
          addPointLight(x, y + 4.4, z, 0xffc27a, 18, 16);
        }
        addCollider(x - 0.7, x + 0.7, z - 0.7, z + 0.7);
      }
    }
    // sól wspina się na mury
    for (let i = 0; i < 46; i++) {
      const s = i % 2 ? 1 : -1;
      const x = X + s * (20.5 + rnd() * 9);
      const z = Z0 - 6 + rnd() * 74;
      if (isClearArea(x, z, 3) && !hitsCollider(x, z, 0.4)) addCrystals(x, z, 0.7 + rnd() * rnd() * 3.2, i);
    }
    addRays(X, Z0 + 28, Y, 7, 24, 11, { w: 4.2, len: 44, power: 1 });
    addRays(X, Z0 + za + 2, Y, 4, 2, 3, { w: 3.2, len: 36, power: 1 });
    addRays(X, Z0 - 10, Y, 34, 12, 8, { w: 8, len: 60, power: 0.65 });
  }

  // ── 17. LUSTRZANE MIASTO „STARY BRZEG” ─────────────────────────────────────
  /** Lampy, które oderwały się od bruku; wysokość liczy `update()`. */
  interface FloatingLamp {
    x: number;
    y: number;
    z: number;
    phase: number;
    lift: number;
    ry: number;
  }
  const floatingLamps: FloatingLamp[] = [];
  const floatingLampMeshes: THREE.InstancedMesh[] = [];
  let floatingHalos: THREE.Points | null = null;
  let skyWater: THREE.Mesh | null = null;

  interface Tenement {
    x: number;
    z: number;
    w: number;
    d: number;
    floors: number;
    ry: number;
    tint: number;
    roof?: THREE.Material;
    lit?: number;
    shop?: string;
  }

  function buildMirrorTown(): void {
    const X = MIRROR_SQUARE.x;
    const Z = MIRROR_SQUARE.z;
    const Y = getTerrainHeight(X, Z);
    /** Tafla, w której miasto odbija się do góry nogami. */
    const SKY = Y + 86;
    const rnd = makeRng(820);
    const S = Math.PI;
    const E = Math.PI / 2;
    const list: Tenement[] = [
      // północ rynku: drukarnia i kamienice patrzące ku −Z
      { x: 950, z: -756, w: 18, d: 10, floors: 2, ry: S, tint: 0xc8b48e, shop: 'DRUKARNIA' },
      { x: 973, z: -757, w: 15, d: 10, floors: 3, ry: S, tint: 0xb9c8cd, shop: 'APTEKA' },
      // południe
      { x: 958, z: -879, w: 18, d: 10, floors: 3, ry: 0, tint: 0xdfb79c, shop: 'KSIĘGARNIA' },
      { x: 979, z: -881, w: 16, d: 11, floors: 4, ry: 0, tint: 0xc8d0b4, shop: 'ZEGARMISTRZ' },
      { x: 1000, z: -881, w: 17, d: 10, floors: 3, ry: 0, tint: 0xf0e2c0 },
      { x: 1022, z: -879, w: 16, d: 10, floors: 2, ry: 0, tint: 0xb9c8cd, shop: 'FRYZJER' },
      // zachód
      { x: 925, z: -838, w: 17, d: 10, floors: 3, ry: E, tint: 0xe9cf9c, shop: 'KAWIARNIA' },
      { x: 924, z: -817, w: 18, d: 11, floors: 4, ry: E, tint: 0xc9a08c },
      { x: 925, z: -795, w: 17, d: 10, floors: 3, ry: E, tint: 0xc8d0b4, shop: 'KINO ODBICIE' },
      // wschód
      { x: 1056, z: -836, w: 18, d: 11, floors: 3, ry: -E, tint: 0xf3e9d2, shop: 'ROWERY' },
      { x: 1057, z: -859, w: 18, d: 10, floors: 4, ry: -E, tint: 0xdfb79c },
      { x: 1066, z: -771, w: 16, d: 11, floors: 3, ry: -E, tint: 0xb9c8cd },
    ];

    /** Kamienica; `flip` buduje ją głową w dół pod taflą nieba (uproszczoną). */
    const tenement = (o: Tenement, flip: boolean): void => {
      const FH = 3.5;
      const h = o.floors * FH + 0.8;
      const gy = flip ? SKY : getTerrainHeight(o.x, o.z);
      const g = place(o.x, gy, o.z, o.ry);
      if (flip) g.rotation.set(0, o.ry, Math.PI, 'YXZ');
      const wall = new THREE.Color(o.tint);
      const trim = wall.clone().lerp(new THREE.Color(1, 1, 1), 0.5);
      if (!flip) addBox(g, mats.stone, 0, -0.5, 0, o.w + 0.3, 2.2, o.d + 0.3);
      addBox(g, mats.plaster, 0, h / 2, 0, o.w, h, o.d).userData.tint = wall;
      for (let f = 1; f <= o.floors; f++) addBox(g, mats.trim, 0, f * FH + (f === o.floors ? 0.7 : 0.45), 0, o.w + (f === o.floors ? 0.9 : 0.24), f === o.floors ? 0.42 : 0.16, o.d + (f === o.floors ? 0.9 : 0.24), 0, { cast: f === o.floors }).userData.tint = trim;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) addBox(g, mats.trim, sx * (o.w / 2 - 0.2), h / 2, sz * (o.d / 2 - 0.2), 0.62, h, 0.62, 0, { cast: false }).userData.tint = trim;
      addRoof(g, o.roof ?? (o.floors % 2 ? mats.roofSlate : mats.roofRust), { y: h, w: o.w, d: o.d, h: 3.4, side: 0.3, eave: 0.6, gable: mats.plaster, gableTint: wall, gutter: false, rafters: false });
      for (const s of [-1, 1]) addBox(g, mats.brick, s * o.w * 0.28, h + 3.1, -o.d * 0.16, 0.8, 2.6, 0.8);
      const cols = Math.floor((o.w - 1.6) / 2.6);
      const winMat = (lit: boolean): THREE.Material => (lit ? mats.windowLit : mats.windowDark);
      for (let f = 0; f < o.floors; f++) for (const face of [1, -1]) {
        for (let c = 0; c < cols; c++) {
          const lx = lerp(-(o.w - 2.6) / 2, (o.w - 2.6) / 2, c / (cols - 1));
          const lit = rnd() < (o.lit ?? 0.42);
          const wy = f * FH + 2.0;
          if (flip) {
            if (face < 0) continue;
            put(g, paneGeos[lit ? c % 4 : 4 + (c % 4)], winMat(lit), lx, wy, face * (o.d / 2 + 0.05), 0, { cast: false }).scale.set(1.25, 1.75, 1);
            continue;
          }
          if (f === 0 && face > 0 && (o.shop || c === (cols >> 1))) continue;
          const cs = Math.cos(o.ry);
          const sn = Math.sin(o.ry);
          const lz = face * (o.d / 2 + 0.1);
          addWindowAt(o.x + lx * cs + lz * sn, gy + wy, o.z - lx * sn + lz * cs, 1.15, 1.7, o.ry + (face > 0 ? 0 : Math.PI), lit, {});
          // naczółki nad oknami piano nobile
          if (f === 1 && face > 0) addGable(g, mats.trim, lx, wy + 1.0, lz, 0.34, 0.42, 1.9, Math.PI / 2, { cast: false }).userData.tint = trim;
        }
      }
      if (flip) return;
      if (o.shop) {
        const f = o.d / 2;
        addBox(g, mats.woodDark, 0, 1.75, f + 0.05, o.w - 2.4, 3.0, 0.22);
        for (const s of [-1, 1]) {
          addBox(g, s < 0 || rnd() > 0.4 ? mats.windowLit : mats.windowDark, s * (o.w * 0.24), 1.75, f + 0.14, o.w * 0.29, 1.9, 0.1, 0, { cast: false });
          addBox(g, mats.canvasRed, s * (o.w * 0.24), 3.1, f + 0.75, o.w * 0.32, 0.06, 1.5, 0, { rx: 0.42 });
        }
        addDoor(g, 0, 0.1, f + 0.16, 1.2, 2.3, { lit: true, steps: 1 });
        // szyld czytany od prawej: miasto jest odbiciem
        const board = addSignBoard(g, makeSignTexture([o.shop], { w: 768, h: 110, bg: '#1f2a2a', fg: '#e4cf96', border: '#c8a258', font: 'Georgia, serif' }), 0, 3.72, f + 0.24, o.w * 0.7, 0.86, 0);
        board.scale.x *= -1;
      } else addDoor(g, 0, 0.1, o.d / 2, 1.5, 2.6, { lit: true, steps: 2 });
      const hx = Math.abs((o.w / 2) * Math.cos(o.ry)) + Math.abs((o.d / 2) * Math.sin(o.ry)) + 0.3;
      const hz = Math.abs((o.w / 2) * Math.sin(o.ry)) + Math.abs((o.d / 2) * Math.cos(o.ry)) + 0.3;
      addColliderCarved(o.x - hx, o.x + hx, o.z - hz, o.z + hz);
    };
    for (const t of list) {
      tenement(t, false);
      tenement(t, true);
    }

    // ── ratusz z wieżą, na której czas idzie wstecz ──
    const hall = (flip: boolean): void => {
      const g = place(1054, flip ? SKY : getTerrainHeight(1052, -802), -802, -E);
      if (flip) g.rotation.set(0, -E, Math.PI, 'YXZ');
      const cream = new THREE.Color(0xe6d3a8);
      const white = new THREE.Color(0xf4ecda);
      const box = (mat: THREE.Material, tint: THREE.Color | null, x: number, y: number, z: number, w: number, h: number, d: number, cast = true): void => {
        const m = addBox(g, mat, x, y, z, w, h, d, 0, { cast });
        if (tint) m.userData.tint = tint;
      };
      box(mats.plaster, cream, 0, 5, -1, 24, 11, 11);
      box(mats.trim, white, 0, 10.6, -1, 25.2, 0.6, 12.2);
      box(mats.trim, white, 0, 5.2, -1, 24.4, 0.26, 11.4, false);
      addRoof(g, mats.roofCopper, { y: 10.9, z: -1, w: 24, d: 11, h: 4.6, side: 0.4, eave: 0.7, gable: mats.plaster, gableTint: cream, gutter: false, rafters: false });
      // wieża
      box(mats.plaster, cream, 0, 13, 4.6, 7.4, 28, 7.4);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(mats.trim, white, sx * 3.6, 13, 4.6 + sz * 3.6, 0.8, 28, 0.8, false);
      for (const y of [11.4, 18.6, 27.2]) box(mats.trim, white, 0, y, 4.6, 8.5, 0.5, 8.5, y > 20);
      for (let k = 0; k < 4; k++) addClockFace(g, Math.sin(k * E) * 3.78, 23, 4.6 + Math.cos(k * E) * 3.78, k * E, 2.7, k === 2 ? 0 : -0.42 - k * 0.05);
      for (let k = 0; k < 4; k++) {
        const f = place(Math.sin(k * E) * 3.0, 0, 4.6 + Math.cos(k * E) * 3.0, k * E, g);
        put(f, slabGeometry(rectPath(6.6, 27.4, 33), [ogive(2.6, 28, 30.2, 1.6)], 0.7), mats.plaster).userData.tint = cream;
      }
      box(mats.trim, white, 0, 33.2, 4.6, 7.6, 0.5, 7.6);
      addCyl(g, mats.roofCopper, 0, 35.4, 4.6, 4.4, 2.0, 4, 8, { ry: Math.PI / 8 });
      addCyl(g, mats.roofCopper, 0, 38.4, 4.6, 1.5, 1.4, 2.2, 8);
      addCyl(g, mats.roofCopper, 0, 41.5, 4.6, 1.9, 0.06, 4.2, 8, { ry: Math.PI / 8 });
      addSphere(g, mats.brass, 0, 43.7, 4.6, 0.32);
      for (let i = 0; i < 8; i++) for (const y of [2.9, 8.0]) {
        const x = -10.2 + i * 2.92;
        if (Math.abs(x) < 4.4) continue;
        put(g, paneGeos[(i * 3 + (y > 5 ? 1 : 0)) % 8], (i * 3 + (y > 5 ? 1 : 0)) % 8 < 4 ? mats.windowLit : mats.windowDark, x, y, 4.56, 0, { cast: false }).scale.set(1.3, y > 5 ? 2.6 : 2.0, 1);
        addBox(g, mats.trim, x, y - (y > 5 ? 1.4 : 1.1), 4.65, 1.8, 0.14, 0.4, 0, { cast: false });
      }
      if (flip) return;
      // podcień i schody
      put(g, slabGeometry(rectPath(7.8, -0.5, 6.4), [ogive(3.2, -0.4, 2.6, 1.8)], 1.0), mats.stone, 0, 0, 8.7);
      addDoor(g, 0, 0.35, 8.4, 2.3, 3.4, { lit: true, steps: 0 });
      for (let i = 0; i < 3; i++) addBox(g, mats.stone, 0, 0.05 + (2 - i) * 0.14, 9.9 + i * 0.4, 6 + i * 0.8, 0.3, 0.6, 0, { cast: false });
      const sign = addSignBoard(g, makeSignTexture(['RATUSZ MIASTA STARY BRZEG'], { w: 1024, h: 110, bg: '#2a211a', fg: '#e8cf96', border: '#c8a258', font: 'Georgia, serif' }), 0, 7.4, 8.4, 6.6, 0.7, 0);
      sign.scale.x *= -1;
      addColliderCarved(1048, 1062, -814.4, -789.6);
      addPointLight(1043, Y + 4, -802, 0xffc27a, 24, 18);
      addHalo(g, glowTex, 0xffe0a8, 0, 23, 8.6, 9, 9, 0.35);
    };
    hall(false);
    hall(true);

    // ── szkoła ──
    {
      const g = addHouse({ x: 912, z: -862, w: 21, d: 9, h: 7.4, rotY: Math.PI, floors: 2, seed: 8, tint: 0xd8b48a, roofMat: mats.roofRust, roofH: 3.4, litDoor: true, litRatio: 0.7 });
      const sign = addSignBoard(g, makeSignTexture(['SZKOŁA NR 1'], { w: 640, h: 110, bg: '#e2d6b8', fg: '#3a2c20', border: '#7a5a3c', font: 'Georgia, serif' }), 0, 3.55, 4.62, 4.2, 0.72, 0);
      sign.scale.x *= -1;
    }

    // ── studnia na rynku, pomnik-lustro, bruk ──
    {
      const wx = 1005;
      const wz = -857;
      const g = place(wx, getTerrainHeight(wx, wz), wz);
      put(g, new THREE.CylinderGeometry(2.1, 2.3, 1.1, 24, 1, true), mats.stone, 0, 0.5);
      addTorus(g, mats.trim, 0, 1.08, 0, 2.1, 0.2, { rx: Math.PI / 2 });
      addCyl(g, mats.glassDark, 0, 0.8, 0, 1.95, 1.95, 0.05, 20, { cast: false });
      for (const s of [-1, 1]) addBox(g, mats.woodDark, s * 1.9, 2.2, 0, 0.24, 3.2, 0.24);
      addCyl(g, mats.woodMid, 0, 3.0, 0, 0.18, 0.18, 3.7, 10, { rz: E });
      addRoof(g, mats.roofRust, { y: 3.8, w: 4.4, d: 3.4, h: 1.5, side: 0.2, eave: 0.3, gutter: false });
      addCollider(wx - 2.4, wx + 2.4, wz - 2.4, wz + 2.4);
      // krąg na rynku: posadzka z gwiazdą kierunków
      const m = place(X, Y + 0.02, Z);
      for (const [r, mat] of [[13, mats.paving], [9.4, saltStone], [8.6, mats.paving], [3.2, saltStone]] as const) addCyl(m, mat, 0, r * -0.004, 0, r, r, 0.12, 28, { cast: false });
      for (let i = 0; i < 8; i++) addGable(m, i % 2 ? mats.stoneDark : mats.brassDim, Math.sin(i * 0.785) * 5.6, -0.01, Math.cos(i * 0.785) * 5.6, 5.4, 0.12, i % 2 ? 0.6 : 1.1, i * 0.785 + E, { cast: false });
    }

    // ── drzewa i ławki; ich odbicia wiszą z tafli ──
    const trees: XZ[] = [[960, -800], [958, -838], [1000, -798], [1006, -833], [982, -857], [952, -858], [1022, -815], [1024, -845]];
    for (const [x, z] of trees) {
      if (isClearArea(x, z, 3) && !hitsCollider(x, z, 1)) {
        addPoplar(x, z, 0.9);
        addCyl(root, mats.stone, x, getTerrainHeight(x, z) + 0.15, z, 1.1, 1.0, 0.5, 14, { cast: false });
      }
      const set = poplar[(x + 3) % poplar.length];
      for (const l of [set.wood, set.leaves]) if (l) pushInstance(l, x, SKY, z, 1, 1, 1, x, Math.PI, 0, new THREE.Color(0xd2cfa2));
    }
    for (const [x, z, ry] of [[968, -806, 0], [992, -806, 0], [966, -834, S], [994, -834, S]] as const) {
      const b = place(x, getTerrainHeight(x, z), z, ry);
      for (let i = 0; i < 4; i++) addBox(b, mats.woodPale, 0, 0.48, -0.2 + i * 0.13, 2.2, 0.05, 0.1, 0, { cast: i === 0 });
      for (let i = 0; i < 3; i++) addBox(b, mats.woodPale, 0, 0.66 + i * 0.15, -0.31, 2.2, 0.1, 0.05, 0, { cast: i === 0 });
      for (const s of [-1, 1]) addBox(b, mats.iron, s * 0.95, 0.42, -0.08, 0.08, 0.9, 0.5);
    }

    // ── tafla nieba: pierścienie fal widziane od spodu ──
    {
      const c = document.createElement('canvas');
      c.width = c.height = 512;
      const q = c.getContext('2d')!;
      const grad = q.createRadialGradient(256, 256, 20, 256, 256, 256);
      grad.addColorStop(0, 'rgba(255,255,255,0.75)');
      grad.addColorStop(0.62, 'rgba(255,255,255,0.42)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      q.fillStyle = grad;
      q.fillRect(0, 0, 512, 512);
      // koncentryczne kręgi z trzech „kropli”: miękkie, jasne grzbiety fal
      const img = q.getImageData(0, 0, 512, 512);
      for (let y = 0; y < 512; y++) for (let x = 0; x < 512; x++) {
        let w = 0;
        for (const [px, py, f, k] of [[256, 256, 0.21, 1], [150, 330, 0.29, 0.6], [370, 170, 0.25, 0.7]]) w += Math.sin(Math.hypot(x - px, y - py) * f + noise2(x * 0.02, y * 0.02, 5) * 3) * k;
        const o = (y * 512 + x) * 4;
        const ridge = Math.pow(clamp(w / 4.6 + 0.5, 0, 1), 3);
        img.data[o] = 168 + ridge * 87;
        img.data[o + 1] = 190 + ridge * 62;
        img.data[o + 2] = 196 + ridge * 46;
        img.data[o + 3] *= 0.45 + ridge * 0.8;
      }
      q.putImageData(img, 0, 0);
      const map = new THREE.CanvasTexture(c);
      map.colorSpace = THREE.SRGBColorSpace;
      const mat = applyAtmosphere(new THREE.MeshBasicMaterial({ map, color: 0xb4c6c4, transparent: true, opacity: 0.62, depthWrite: false, side: THREE.DoubleSide }), {});
      skyWater = new THREE.Mesh(new THREE.CircleGeometry(118, 48), mat);
      skyWater.rotation.x = E;
      skyWater.position.set(X + 8, SKY + 0.3, Z);
      skyWater.renderOrder = 1;
      skyWater.userData.keep = true;
      skyWater.geometry.computeBoundingSphere();
      root.add(skyWater);
    }

    // ── lewitujące latarnie ──
    {
      const spots: XZ[] = [
        [958, -812], [963, -846], [976, -838], [990, -845], [1016, -838], [1022, -826], [1012, -806], [990, -790], [968, -786], [944, -790], [944, -826], [944, -852],
        [1034, -852], [1036, -826], [1028, -768], [1005, -770], [935, -773], [1030, -868], [938, -870], [993, -866], [1000, -738], [1008, -716], [986, -736], [1026, -690],
      ];
      for (const [x, z] of spots) {
        const y = getTerrainHeight(x, z);
        floatingLamps.push({ x, y, z, phase: rnd() * 6.28, lift: 1.4 + rnd() * 4.4, ry: rnd() * 6.28 });
        pushInstance(groundGlow, x, y + 0.1, z, 11, 11, 1, 0, -E, 0, new THREE.Color(0xffb56a));
        addPointLight(x, y + 5.4, z, 0xffbe78, 20, 17);
      }
      // słup z ramieniem, kloszem i bryłą wyrwanego bruku
      const parts: number[][] = [[0, 1.9, 0, 0.14, 3.8, 0.14], [0, 0.5, 0, 0.3, 1.0, 0.3], [0, 3.55, 0, 1.5, 0.08, 0.08], [0, 4.62, 0, 0.62, 0.1, 0.62], [0, 4.78, 0, 0.34, 0.2, 0.34], [0, 3.9, 0, 0.4, 0.08, 0.4]];
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) parts.push([a * 0.24, 4.26, b * 0.24, 0.04, 0.66, 0.04]);
      const stones: number[][] = [];
      for (let i = 0; i < 17; i++) {
        const a = i * 2.4;
        const r = 0.62 * Math.sqrt((i % 9) / 9);
        const s = 0.24 + rnd() * 0.24;
        stones.push([Math.cos(a) * r, -0.08 - (i / 17) * 0.75, Math.sin(a) * r, s, s * 0.9, s, rnd() * 3, rnd(), rnd()]);
      }
      const meshes: Array<[THREE.BufferGeometry, THREE.Material]> = [
        [boxesGeometry(parts, 1.2), instMat(tex.metal, 0x5a5c58, 1.4, { metalness: 0.5, roughness: 0.75 })],
        [boxesGeometry(stones, 1.6), instMat(tex.stone, 0xcfc6b4, 4)],
        [boxesGeometry([[0, 4.24, 0, 0.34, 0.56, 0.34]], 1), applyAtmosphere(new THREE.MeshBasicMaterial({ color: 0xffd08a }), {})],
      ];
      for (const [geo, mat] of meshes) {
        const im = new THREE.InstancedMesh(geo, mat, spots.length);
        im.castShadow = mat !== meshes[2][1];
        im.receiveShadow = true;
        im.boundingSphere = new THREE.Sphere(new THREE.Vector3(X, Y + 6, Z + 20), 160);
        im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        root.add(im);
        floatingLampMeshes.push(im);
      }
      const pts = new THREE.BufferGeometry();
      pts.setAttribute('position', new THREE.BufferAttribute(new Float32Array(spots.length * 3), 3).setUsage(THREE.DynamicDrawUsage));
      floatingHalos = new THREE.Points(pts, new THREE.PointsMaterial({ map: tex.glow, color: 0xffb867, size: 5.2, sizeAttenuation: true, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      pts.boundingSphere = new THREE.Sphere(new THREE.Vector3(X, Y + 6, Z + 20), 160);
      floatingHalos.renderOrder = 3;
      root.add(floatingHalos);
    }
    addRays(X, Z, Y, 34, 30, 9, { w: 6, len: 60, power: 0.6 });
    scatterTrees({ x: X, z: Z, rx: 190, rz: 170, inner: 0.62, n: 90, seed: 1717, minH: 5 }, (x, z, r, i) => {
      if (i % 3 === 0) addDeadTree(x, z, { h: 3.4 + r * 3, lean: 0.24 });
      else if (i % 3 === 1) addBirch(x, z, 0.85 + r * 0.5, r);
      else addPoplar(x, z, 0.8 + r * 0.4);
    });
  }

  // ── 18. TAJNY BUNKIER „OBIEKT 04” ──────────────────────────────────────────
  function buildBunker04(): void {
    const X = BUNKER_GATE.x;
    const Z = BUNKER_GATE.z;
    const Y = getTerrainHeight(X, Z);
    const cold = 0xcfe0ee;
    const slot = worldMaterial(new THREE.MeshBasicMaterial({ color: 0x0b0c0a }));
    const hazard = [new THREE.Color(0xd9a72c), new THREE.Color(0x24221e)];
    const steel = new THREE.Color(0x5d6b62);
    const dishMat = worldMaterial(
      new THREE.MeshStandardMaterial({ map: tex.metal.map, bumpMap: tex.metal.orm, bumpScale: 1.2, roughnessMap: tex.metal.orm, color: 0xc4c8bc, roughness: 0.85, metalness: 0.2, side: THREE.DoubleSide }),
      tex.metal.tile,
    );

    // ── bryła: cokół, przewieszone piętro, wieża z żyletkami ──
    {
      const g = place(X, Y, Z);
      const box = (mat: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number, o: MeshOpts = {}): THREE.Mesh => addBox(g, mat, x, y, z, w, h, d, 0, o);
      for (const s of [-1, 1]) box(mats.concrete, s * 17.5, 3.4, -20, 26, 9.6, 35);
      box(mats.concrete, 0, 7.4, -20, 9.4, 1.9, 35);
      box(mats.concrete, 0, 3.4, -23, 9.4, 9.6, 29);
      box(mats.concreteDark, 0, 12.2, -17.5, 56, 6.6, 38);
      box(mats.concrete, 0, 8.7, -17.5, 53, 0.7, 36);
      box(mats.concrete, 0, 15.9, -19, 50, 0.9, 32);
      // rytm pionowych żyletek i pas okien nad wejściem
      for (let i = 0; i <= 18; i++) {
        const x = -27 + i * 3;
        box(mats.concrete, x, 12.2, 1.9, 0.7, 7.6, 1.3);
        if (i < 18) box(i % 5 === 2 || i % 7 === 4 ? mats.glowWarm : mats.glassDark, x + 1.5, 12.6, 1.56, 2.1, 2.3, 0.1, { cast: false });
      }
      for (const y of [1.6, 3.4, 5.2, 7.0]) for (const s of [-1, 1]) box(mats.concreteDark, s * 17.5, y, -20, 26.08, 0.06, 35.08, { cast: false });
      // wieża nasłuchu
      box(mats.concrete, 17, 22, -27, 12, 30, 12);
      for (let i = 0; i < 5; i++) for (const s of [-1, 1]) {
        box(mats.concreteDark, 11.8 + i * 2.6, 24, -27 + s * 6.3, 0.8, 25, 1.4);
        box(mats.concreteDark, 17 + s * 6.3, 24, -32.2 + i * 2.6, 1.4, 25, 0.8);
      }
      box(mats.concreteDark, 17, 37.8, -27, 15.4, 2.4, 15.4);
      box(mats.glassDark, 17, 35.4, -27, 13, 2.0, 13, { cast: false });
      for (let i = 0; i < 5; i++) box(mats.glowWarm, 12.4 + i * 2.3, 35.4, -20.44, 1.3, 1.1, 0.1, { cast: false });
      for (let i = 0; i < 4; i++) {
        const mx = 13 + (i % 2) * 8;
        const mz = -31 + (i >> 1) * 8;
        addCyl(g, mats.ironPale, mx, 44, mz, 0.12, 0.04, 10.4, 6, { cast: false });
        for (let k = 0; k < 5; k++) box(mats.ironPale, mx, 41 + k * 1.5, mz, 2.6 - k * 0.4, 0.06, 0.06, { cast: false });
      }
      addWarningLamp(X + 17, Y + 40, Z - 27, 11, 2.6, 0);
      const num = new THREE.Mesh(UNIT_PLANE, applyAtmosphere(new THREE.MeshStandardMaterial({ map: makeStencilTexture('04', '#c8462c', 512, 384), transparent: true, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2 }), {}));
      num.position.set(-19, 4.2, -2.44);
      num.scale.set(8.6, 6.2, 1);
      num.receiveShadow = true;
      g.add(num);
      addSignBoard(g, makeSignTexture(['INSTYTUT HYDROLOGII — OBIEKT 04', 'TEREN ZAMKNIĘTY. NASŁUCH TRWA'], { w: 1024, h: 210, bg: '#b9b09a', fg: '#6e1f16', border: '#6e1f16', font: 'Arial, sans-serif' }), 14.5, 4.2, -2.4, 8.4, 1.7, 0);
      for (const [x, z] of [[-21, -8], [-12, -26], [-3, -12], [4, -30]]) {
        addCyl(g, mats.rust, x, 17.6, z, 0.7, 0.7, 3.2, 14);
        addCyl(g, mats.rustDark, x, 19.4, z, 1.15, 0.25, 0.7, 14);
      }

      // wrota przeciwpodmuchowe: rama z pasami, jedno skrzydło uchylone
      for (const s of [-1, 1]) box(mats.concreteDark, s * 4.9, 3.2, -1.0, 1.7, 8.0, 4.6);
      box(mats.concreteDark, 0, 7.0, -1.0, 11.5, 1.4, 4.8);
      for (let i = 0; i < 15; i++) box(mats.painted, -5.25 + i * 0.75, 6.62, 1.44, 0.75, 0.62, 0.1, { cast: false, rz: 0 }).userData.tint = hazard[i % 2];
      for (const s of [-1, 1]) for (let i = 0; i < 8; i++) box(mats.painted, s * 4.36, 0.45 + i * 0.75, 1.36, 0.62, 0.75, 0.1, { cast: false }).userData.tint = hazard[i % 2];
      box(slot, 0, 3, -2.7, 8, 6.4, 0.2, { cast: false });
      box(mats.glowWarm, 1.25, 2.9, -2.5, 1.15, 5.4, 0.1, { cast: false });
      const leaf = (x: number, z: number, ry: number): void => {
        const l = place(x, 0, z, ry, g);
        const slab = addBox(l, mats.painted, 0, 3.1, 0, 3.9, 6.1, 0.8);
        slab.userData.tint = steel;
        for (const y of [0.8, 2.4, 4.0, 5.5]) addBox(l, mats.rustDark, 0, y, 0.45, 3.7, 0.3, 0.2, 0, { cast: false });
        for (const e of [-1, 1]) addBox(l, mats.rustDark, e * 1.75, 3.1, 0.45, 0.26, 5.9, 0.18, 0, { cast: false });
        addTorus(l, mats.brassDim, 0, 3.2, 0.72, 0.8, 0.09, { cast: false });
        for (let i = 0; i < 3; i++) addBox(l, mats.brassDim, 0, 3.2, 0.7, 1.6, 0.09, 0.09, 0, { rz: (i * Math.PI) / 3, cast: false });
      };
      leaf(-2.05, -1.9, 0);
      leaf(3.5, -0.9, -0.95);
      for (const s of [-1, 1]) {
        addCyl(g, mats.ironPale, s * 5.2, 7.9, 1.3, 0.5, 0.2, 0.9, 14, { rx: Math.PI / 2 });
        addLampCone(X + s * 3.4, Y + 6.2, Z + 1.7, 0xffd9a8, 2.8);
      }
      const halo = addHalo(g, glowTex, 0xffc27a, 1.2, 3.4, -0.6, 6, 8, 0.5);
      flickers.push({ mat: halo.material as THREE.SpriteMaterial, base: 0.5, amp: 0.16, speed: 6.1, phase: 0 });
      addPointLight(X, Y + 4.4, Z + 2.4, 0xffc98a, 26, 20);
      addColliderCarved(X - 30.4, X + 30.4, Z - 37.4, Z - 2.6);
      colliders.push({ minX: X - 30.4, maxX: X + 30.4, minZ: Z - 37.4, maxZ: Z - 2.7 });
      for (const s of [-1, 1]) colliders.push({ minX: X + s * 4.9 - 0.9, maxX: X + s * 4.9 + 0.9, minZ: Z - 3, maxZ: Z + 1.3 });
    }

    // ── wielkie czasze nasłuchowe ──
    const bigDish = (x: number, z: number, R: number, tilt: number, turn: number, sweep: number): void => {
      const y = getTerrainHeight(x, z);
      const g = place(x, y, z);
      const H = R * 1.05;
      addCyl(g, mats.concrete, 0, 0.2, 0, R * 0.62, R * 0.56, 2.4, 24);
      addCyl(g, mats.concreteDark, 0, H / 2, 0, R * 0.34, R * 0.2, H, 24);
      const head = place(0, H, 0, turn, g);
      head.userData.dynamic = true;
      addCyl(head, mats.iron, 0, 0.3, 0, R * 0.27, R * 0.27, 1.0, 20);
      for (const s of [-1, 1]) addBox(head, mats.rustDark, s * R * 0.27, R * 0.24, 0, R * 0.09, R * 0.56, R * 0.3);
      addBox(head, mats.rustDark, 0, R * 0.12, -R * 0.4, R * 0.36, R * 0.26, R * 0.36);
      const d = new THREE.Group();
      d.position.set(0, R * 0.46, 0);
      d.rotation.x = -tilt;
      head.add(d);
      const deep = R * 0.3;
      const curve = Array.from({ length: 15 }, (_, i) => new THREE.Vector2((i / 14) * R + 0.001, (i / 14) ** 2 * deep));
      put(d, new THREE.LatheGeometry(curve, 44), dishMat, 0, 0, 0, 0, { rx: Math.PI / 2 });
      const ribs: Array<[V3, V3, number]> = [];
      const at = (a: number, r: number, off: number): V3 => [Math.cos(a) * r, Math.sin(a) * r, (r / R) ** 2 * deep - off];
      for (let i = 0; i < 20; i++) {
        const a = (i / 20) * Math.PI * 2;
        const b = ((i + 1) / 20) * Math.PI * 2;
        ribs.push([at(a, R * 0.05, 0.5), at(a, R * 0.55, 0.7), 0.16], [at(a, R * 0.55, 0.7), at(a, R * 0.99, 0.14), 0.16]);
        for (const r of [0.3, 0.55, 0.8, 0.995]) ribs.push([at(a, R * r, r > 0.9 ? 0.05 : 0.6), at(b, R * r, r > 0.9 ? 0.05 : 0.6), r > 0.9 ? 0.22 : 0.12]);
      }
      put(d, latticeGeometry(ribs), mats.ironPale);
      const focus = R * 0.78;
      put(d, latticeGeometry([0.5, 2.6, 4.7].map((a): [V3, V3, number] => [at(a, R * 0.82, 0), [0, 0, focus], 0.16])), mats.iron);
      addCyl(d, mats.brassDim, 0, 0, focus - 0.3, R * 0.075, R * 0.05, 1.5, 14, { rx: -Math.PI / 2 });
      beams.push({ obj: head, mode: 'sweep', speed: sweep, amp: 0.55, phase: x, baseRot: turn });
      farChunks.push({ mesh: head, x, z, far: Infinity, rad: R, tall: true });
      addCollider(x - R * 0.6, x + R * 0.6, z - R * 0.6, z + R * 0.6);
    };
    bigDish(-899, -851, 13, 0.62, 0.5, 0.055);
    bigDish(-1019, -859, 10.5, 0.85, 0.9, 0.07);
    bigDish(-993, -930, 16, 0.5, -0.4, 0.04);
    bigDish(-880, -893, 8.5, 0.95, 0.2, 0.09);

    // ── chłodnia hiperboliczna i baseny ──
    {
      const cx = -912;
      const cz = -926;
      const y = getTerrainHeight(cx, cz);
      const prof = (t: number): number => 9.2 * Math.sqrt(1 + ((t - 0.72) / 0.52) ** 2 * 0.9);
      const shell = (inset: number): THREE.LatheGeometry => new THREE.LatheGeometry(Array.from({ length: 19 }, (_, i) => new THREE.Vector2(prof(i / 18) - inset, 4.6 + (i / 18) * 36)), 40);
      const inner = worldMaterial(new THREE.MeshStandardMaterial({ map: tex.concrete.map, color: 0x8a867b, roughness: 1, side: THREE.BackSide }), tex.concrete.tile);
      put(root, shell(0), mats.concrete, cx, y, cz);
      put(root, shell(0.4), inner, cx, y, cz, 0, { cast: false });
      const legs: Array<[V3, V3, number]> = [];
      for (let i = 0; i < 28; i++) {
        const a = (i / 28) * Math.PI * 2;
        const b = ((i + (i % 2 ? 1 : -1)) / 28) * Math.PI * 2;
        const r0 = prof(0) + 1.2;
        legs.push([[Math.cos(a) * r0, -1, Math.sin(a) * r0], [Math.cos(b) * prof(0), 4.8, Math.sin(b) * prof(0)], 0.6]);
      }
      put(root, latticeGeometry(legs), mats.concreteDark, cx, y, cz);
      addTorus(root, mats.concreteDark, cx, y + 40.6, cz, prof(1), 0.45, { rx: Math.PI / 2 });
      for (let i = 0; i < 9; i++) smokeSources.push({ x: cx + Math.cos(i * 0.7) * (2 + (i % 3) * 2.6), y: y + 38 + (i % 2), z: cz + Math.sin(i * 0.7) * (2 + (i % 3) * 2.6), strength: 2.6 });
      addWarningLamp(cx - prof(1), y + 41.6, cz, 6, 2.6, 1.3);
      addCollider(cx - 15, cx + 15, cz - 15, cz + 15);
    }
    const pool = worldMaterial(new THREE.MeshStandardMaterial({ color: 0x1f4f4c, roughness: 0.08, metalness: 0.4, emissive: 0x0b2a26 }));
    for (const [px, pz, w, d] of [[-990, -826, 26, 13], [-990, -806, 26, 13]] as const) {
      const y = getTerrainHeight(px, pz);
      const g = place(px, y, pz);
      for (const s of [-1, 1]) {
        addBox(g, mats.concrete, 0, 0.2, (s * d) / 2, w + 1.6, 2.6, 0.8);
        addBox(g, mats.concrete, (s * w) / 2, 0.2, 0, 0.8, 2.6, d);
        for (let i = 0; i <= 6; i++) addCyl(g, mats.painted, -w / 2 + (i / 6) * w, 2.0, (s * d) / 2, 0.05, 0.05, 1.1, 6, { cast: false }).userData.tint = hazard[0];
        for (const yy of [2.0, 2.5]) addBox(g, mats.painted, 0, yy, (s * d) / 2, w, 0.07, 0.07, 0, { cast: false }).userData.tint = hazard[0];
      }
      addBox(g, pool, 0, 1.0, 0, w, 0.1, d, 0, { cast: false });
      for (let i = 0; i < 3; i++) {
        addCyl(g, mats.rust, -w / 2 + 5 + i * 8, 1.7, -d / 2 - 1.3, 0.5, 0.5, 3.4, 12);
        addTorus(g, mats.rust, -w / 2 + 5 + i * 8, 3.3, -d / 2 - 0.2, 1.1, 0.42, { ry: Math.PI / 2, cast: false });
      }
      smokeSources.push({ x: px - 6, y: y + 1.2, z: pz, strength: 1.5 }, { x: px + 7, y: y + 1.2, z: pz + 2, strength: 1.3 });
      addCollider(px - w / 2 - 0.6, px + w / 2 + 0.6, pz - d / 2 - 1.8, pz + d / 2 + 0.6);
    }
    // rurociąg od basenów do bryły
    for (const dz of [0, 1.5]) {
      const py = getTerrainHeight(-984, -845) + 1.5;
      addCyl(root, mats.rust, -984, py, -845 + dz, 0.55, 0.55, 13, 14, { rz: Math.PI / 2 });
      for (const x of [-989, -984, -979]) addTorus(root, mats.rustDark, x, py, -845 + dz, 0.58, 0.11, { ry: Math.PI / 2, cast: false });
    }

    // ── wentylator z POI, syreny, płot, lampy ──
    {
      const g = place(-1010, getTerrainHeight(-1010, -891), -891);
      addBox(g, mats.concrete, 0, 1.6, 0, 6, 4.2, 3.6);
      addTorus(g, mats.rustDark, 0, 2.0, 1.86, 1.5, 0.16);
      addCyl(g, slot, 0, 2.0, 1.8, 1.5, 1.5, 0.1, 20, { rx: Math.PI / 2, cast: false });
      const fan = new THREE.Group();
      fan.position.set(0, 2.0, 1.95);
      fan.userData.dynamic = true;
      g.add(fan);
      for (let i = 0; i < 6; i++) addBox(fan, mats.ironPale, Math.cos(i * 1.047) * 0.72, Math.sin(i * 1.047) * 0.72, 0, 1.3, 0.42, 0.04, 0, { rz: i * 1.047, rx: 0.4, cast: false });
      clockHands.push({ obj: fan, speed: 1.6, base: 0 });
      for (let i = -3; i <= 3; i++) addBox(g, mats.iron, i * 0.42, 2.0, 2.04, 0.05, 2.8, 0.05, 0, { cast: false });
      addCollider(-1013, -1007, -892.8, -889.7);
    }
    for (const [x, z] of [[-1001, -911], [-921, -826]] as const) {
      const y = getTerrainHeight(x, z);
      addCyl(root, mats.ironPale, x, y + 5, z, 0.16, 0.1, 10.4, 10);
      for (let i = 0; i < 4; i++) addCyl(root, mats.rust, x + Math.cos(i * 1.571) * 0.7, y + 9.6, z + Math.sin(i * 1.571) * 0.7, 0.16, 0.5, 1.0, 12, { rz: Math.cos(i * 1.571) * -1.4, rx: Math.sin(i * 1.571) * 1.4, cast: false });
      addWarningLamp(x, y + 10.6, z, 3.4, 1.8, x * 0.1);
      addCollider(x - 0.4, x + 0.4, z - 0.4, z + 0.4);
    }
    for (const [x, z] of [[-968, -838], [-936, -838], [-966, -814], [-932, -822], [-912, -812], [-1002, -872], [-1020, -912], [-974, -800]] as const) addLampPost(x, z, { h: 6, poleMat: mats.ironPale, color: cold, halo: 3.4 });
    for (let i = 0; i < 10; i++) {
      const s = i % 2 ? 1 : -1;
      const z = -838 + Math.floor(i / 2) * 7;
      const x = X + s * 13;
      if (sampleTerrain(x, z).pathBlend > 0.4 || !isClearArea(x, z, 3)) continue;
      addBox(root, mats.concrete, x, getTerrainHeight(x, z) + 0.5, z, 2.6, 1.3, 0.8, 0.2 * s);
      addCollider(x - 1.4, x + 1.4, z - 0.6, z + 0.6);
    }
    addRays(X, Z - 6, Y, 60, 46, 9, { w: 8, len: 60, power: 0.55 });
    scatterTrees({ x: -960, z: -866, rx: 200, rz: 170, inner: 0.6, n: 110, seed: 404, minH: 6 }, (x, z, r, i) => {
      if (i % 4 === 0) addDeadTree(x, z, { h: 3.6 + r * 3, lean: 0.2 });
      else if (i % 4 === 1) addPoplar(x, z, 0.9 + r * 0.4);
      else addBirch(x, z, 0.9 + r * 0.5, r);
    });
  }

  // ── 19. ZAWALONY MOST „KRAKUS” ─────────────────────────────────────────────
  function buildKrakusBridge(): void {
    const Z = BRIDGE_AXIS.z;
    const DECK = 25;
    const W = 8.6;
    const Hh = 9;
    const west = BRIDGE_AXIS.west;
    const east = BRIDGE_AXIS.east;
    const P1 = 1026;
    const P2 = 1138;
    const deckParts = (g: THREE.Object3D, len: number, gap: (x: number) => boolean = () => false): void => {
      for (const s of [-1, 1]) {
        addBox(g, mats.rustDark, len / 2, 0.42, s * 0.75, len, 0.18, 0.12, 0, { cast: false });
        addBox(g, mats.rustDark, len / 2, 0.05, s * 2.2, len, 0.5, 0.3);
        addBox(g, mats.woodPale, len / 2, 0.36, s * 3.4, len, 0.1, 1.3, 0, { cast: false });
      }
      for (let x = 0.5; x < len; x += 1.05) if (!gap(x)) addBox(g, mats.woodDark, x, 0.24, 0, 0.36, 0.22, 4.6, (hashInt(Math.round(x * 9), len, 3) - 0.5) * 0.06);
    };
    /** Przęsło kratowe; `rz` pochyla je w osi mostu, `rx` skręca. */
    const span = (x: number, y: number, z: number, len: number, panels: number, rz: number, rx = 0, ry = 0, missing?: (i: number, s: number) => boolean, gap?: (x: number) => boolean): THREE.Group => {
      const g = place(x, y, z);
      g.rotation.set(rx, ry, rz, 'YZX');
      put(g, latticeGeometry(trussBars(len, W, Hh, panels, missing)), mats.rust);
      deckParts(g, len, gap);
      return g;
    };
    const pier = (x: number, top: number, w: number, d: number): void => {
      const y0 = Math.min(getTerrainHeight(x, Z - d / 2), getTerrainHeight(x, Z), getTerrainHeight(x, Z + d / 2)) - 2;
      const h = top - y0;
      addBox(root, mats.stone, x, y0 + h / 2, Z, w, h, d);
      for (const s of [-1, 1]) {
        addCyl(root, mats.stone, x, y0 + h * 0.36, Z + (s * d) / 2, w * 0.5, w * 0.44, h * 0.72, 18);
        addCyl(root, mats.stoneDark, x, y0 + h * 0.75, Z + (s * d) / 2, w * 0.52, 0.2, h * 0.1, 18);
      }
      for (const k of [0.36, 0.72, 0.97]) addBox(root, mats.stoneDark, x, y0 + h * k, Z, w + 0.7, 0.7, d + 0.7, 0, { cast: k > 0.9 });
      addCollider(x - w / 2 - 0.3, x + w / 2 + 0.3, Z - d / 2 - w * 0.5, Z + d / 2 + w * 0.5);
    };

    // ── wiadukty dojazdowe: kamienne arkady po obu brzegach ──
    const viaduct = (x0: number, x1: number, n: number): void => {
      const bay = (x1 - x0) / n;
      const geo = slabGeometry(rectPath(bay, -3, DECK - 0.5), [[...ogive(bay - 4.4, -2.8, 10.5, (bay - 4.4) / 2 + 0.01, 0, 10)]], 7.4);
      const y = getTerrainHeight(x0, Z) - 1.4;
      for (let i = 0; i < n; i++) {
        const cx = x0 + (i + 0.5) * bay;
        put(root, geo, mats.brick, cx, 0, Z);
        put(root, archBand(bay - 4.48, 10.4, 10.5, (bay - 4.48) / 2 + 0.01, 0.84, 7.8, 10), mats.stone, cx, 0, Z, 0, { cast: false });
      }
      for (let i = 0; i <= n; i++) {
        const x = x0 + i * bay;
        addBox(root, mats.stone, x, (DECK - 3) / 2 + y / 2, Z, 3.6, DECK - 2 - y, 8.8);
        addColliderCarved(x - 2, x + 2, Z - 4.6, Z + 4.6);
      }
      addBox(root, mats.stoneDark, (x0 + x1) / 2, DECK - 0.2, Z, x1 - x0 + 1, 0.8, 9);
      for (const s of [-1, 1]) addBox(root, mats.stone, (x0 + x1) / 2, DECK + 0.7, Z + s * 4.2, x1 - x0 + 1, 1.1, 0.5);
      const d = place(x0, DECK, Z);
      deckParts(d, x1 - x0);
    };
    viaduct(west - 52, west, 4);
    viaduct(east, east + 52, 4);
    pier(west + 1, DECK - 0.4, 7, 12);
    pier(east - 1, DECK - 0.4, 7, 12);
    pier(P1, DECK - 0.4, 6, 11);
    pier(P2, DECK - 0.4, 6, 11);
    // portale z tablicami
    for (const [x, ry] of [[west, -Math.PI / 2], [east, Math.PI / 2]] as const) {
      const g = place(x, DECK, Z, ry);
      for (const s of [-1, 1]) {
        addBox(g, mats.stone, s * 5.4, 6, 0, 2.6, 13, 4);
        addBox(g, mats.stoneDark, s * 5.4, 12.8, 0, 3.2, 0.8, 4.6);
        addCyl(g, mats.roofCopper, s * 5.4, 15, 0, 1.9, 0.1, 3.8, 8);
      }
      addBox(g, mats.rustDark, 0, 11.2, 0, 9, 1.8, 1.0);
      addSignBoard(g, makeSignTexture(['KRAKUS · 1931'], { w: 768, h: 150, bg: '#2f2a24', fg: '#d9c79a', border: '#8a6a35', font: 'Georgia, serif' }), 0, 11.2, 0.56, 7.2, 1.4, 0);
    }

    // ── przęsła: całe, zwisający wspornik, zerwane i skręcone w korycie ──
    span(west, DECK, Z, P1 - west, 7, 0);
    span(P1, DECK, Z, 47, 6, -0.235, 0.03, 0, (i, s) => i === 6 || (i === 5 && s > 0), (x) => x > 41 && Math.sin(x * 7) > 0);
    span(P2, DECK, Z, east - P2, 7, 0);
    {
      const fallen = span(1132, 17.2, Z - 2, 49, 6, Math.PI + 0.36, 0, 0.16, (i, s) => i === 6 || (i === 2 && s < 0), (x) => Math.sin(x * 3.1) > 0.7);
      fallen.scale.y = -1; // jezdnia zostaje na wierzchu przęsła odwróconego kierunkiem
      const cx = 1106;
      addCollider(cx - 17, cx + 8, Z - 6.5, Z + 3);
    }
    // powyrywane pręty na złamanym końcu
    {
      const tip: V3 = [P1 + 47 * Math.cos(0.235), DECK - 47 * Math.sin(0.235), Z];
      const bars: Array<[V3, V3, number]> = [];
      const rnd = makeRng(47);
      for (let i = 0; i < 16; i++) {
        const y = rnd() * 7;
        const z = (rnd() * 2 - 1) * 4.2;
        bars.push([[-2, y, z], [1 + rnd() * 3.4, y - 1 - rnd() * 4, z + (rnd() - 0.5) * 2.4], 0.12 + rnd() * 0.16]);
      }
      put(root, latticeGeometry(bars), mats.rustDark, ...tip);
      for (let i = 0; i < 7; i++) addWire([tip[0] - 1, tip[1] + 0.4, Z - 3.6 + i * 1.2], [tip[0] + 1 + i * 0.3, tip[1] - 5 - (i % 3) * 2.4, Z - 3.6 + i * 1.3], -0.4, 5);
      // pociąg: jeden wagon trzyma się torów, dwa wiszą na sprzęgach nad wodą
      const deckAt = (s: number): V3 => [P1 + s * Math.cos(0.235), DECK - s * Math.sin(0.235) + 0.5, Z];
      const onDeck = (car: THREE.Group, s: number): void => {
        car.position.set(...deckAt(s));
        car.rotation.set(-0.235 * -1, Math.PI / 2, 0, 'YXZ');
        root.add(car);
      };
      onDeck(makeWagonTank(), 22);
      onDeck(makeWagonBox(), 31);
      const hang = new THREE.Group();
      hang.position.set(tip[0] - 1.6, tip[1] + 1.3, Z);
      hang.userData.dynamic = true;
      root.add(hang);
      const wagon = (car: THREE.Group, x: number, y: number, rz: number): void => {
        const w = place(x, y, 0, 0, hang);
        w.rotation.z = rz;
        car.rotation.y = Math.PI / 2;
        w.add(car);
      };
      wagon(makeWagonCoal(), 1.5, -3.9, -1.32);
      addCyl(hang, mats.iron, 0.3, -0.2, 0, 0.1, 0.1, 1.6, 8, { rz: 0.5 });
      pendulums.push({ obj: hang, axis: 'x', amp: 0.075, speed: 0.55, phase: 1.1 });
      // drugi wagon wypadł przez podłogę i wisi pod pomostem na łańcuchach
      const under = new THREE.Group();
      under.position.set(P1 + 13, DECK - 13 * Math.tan(0.235) - 0.4, Z + 1.2);
      under.userData.dynamic = true;
      root.add(under);
      for (const e of [-1, 1]) addCyl(under, mats.iron, e * 0.9, -1.3, 0, 0.06, 0.06, 2.7, 6);
      const box = place(0, -5.9, 0, 0, under);
      box.rotation.z = -1.42;
      const boxCar = makeWagonBox();
      boxCar.rotation.y = Math.PI / 2;
      box.add(boxCar);
      pendulums.push({ obj: under, axis: 'x', amp: 0.06, speed: 0.62, phase: 0.2 });
      const wreck = makeWagonBox();
      wreck.position.set(1096, getTerrainHeight(1096, Z + 9) + 0.2, Z + 9);
      wreck.rotation.set(0.25, 0.9, 0.5, 'YXZ');
      root.add(wreck);
      addCollider(1092.6, 1099.6, Z + 5.6, Z + 12.4);
      const loco = makeLoco();
      loco.position.set(1103, getTerrainHeight(1103, 143) + 2.6, 143);
      loco.rotation.set(0.72, 2.2, 0.24, 'YXZ');
      if (sampleTerrain(1103, 143).pathBlend < 0.5) {
        root.add(loco);
        addCollider(1099.6, 1106.4, 139.8, 146.4);
      }
    }

    // ── maszty trakcyjne z zerwanymi linami ──
    const mast = (x: number, z: number, base: number, h: number, lean: number): V3 => {
      const bars: Array<[V3, V3, number]> = [];
      const half = (y: number): number => lerp(0.9, 0.22, y / h);
      const n = Math.round(h / 2.4);
      const c = (y: number, k: number): V3 => [half(y) * [-1, 1, 1, -1][k], y, half(y) * [-1, -1, 1, 1][k]];
      for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) {
        const y0 = (i / n) * h;
        const y1 = ((i + 1) / n) * h;
        bars.push([c(y0, k), c(y1, k), 0.15], [c(y0, k), c(y1, (k + 1) % 4), 0.08], [c(y1, k), c(y1, (k + 1) % 4), 0.08]);
      }
      bars.push([[0, h - 1, -3.4], [0, h - 1, 3.4], 0.16], [[0, h - 4, -2.6], [0, h - 4, 2.6], 0.14]);
      put(root, latticeGeometry(bars), mats.ironPale, x, base, z, 0, { rz: lean });
      return [x - Math.sin(lean) * h, base + Math.cos(lean) * h, z];
    };
    const tops = [mast(west - 6, Z + 5.4, DECK, 26, 0), mast(P1, Z + 5.4, DECK - 0.5, 28, -0.05), mast(P2, Z + 5.4, DECK - 0.5, 28, 0.13), mast(east + 6, Z + 5.4, DECK, 26, 0)];
    for (const [a, b, sag] of [[0, 1, 4], [2, 3, 3.4]] as const) for (const dz of [-3.3, 3.3]) addWire([tops[a][0], tops[a][1] - 1, tops[a][2] + dz], [tops[b][0], tops[b][1] - 1, tops[b][2] + dz], sag, 12);
    for (const dz of [-3.3, 3.3]) {
      addWire([tops[1][0], tops[1][1] - 1, tops[1][2] + dz], [P1 + 34, 6, Z + 7 + dz], 3, 12);
      addWire([tops[2][0], tops[2][1] - 1, tops[2][2] + dz], [P2 - 20, 2, Z + 9 + dz], 4, 12);
    }
    tops.forEach((p, i) => addWarningLamp(p[0], p[1] + 0.5, p[2], 8, 2.8, i * 0.7));
    const base2 = getTerrainHeight(1012, 128);
    mast(1012, 128, base2 - 0.4, 22, 0);
    addWarningLamp(1012, base2 + 22.4, 128, 5, 2.8, 2.1);

    // ── rumowisko, latarnie brzegowe, łodzie ──
    const rnd = makeRng(1931);
    for (let i = 0; i < 46; i++) {
      const x = 1030 + rnd() * 106;
      const z = Z + (rnd() * 2 - 1) * 15;
      if (!isClearArea(x, z, 4) || hitsCollider(x, z, 1) || sampleTerrain(x, z).pathBlend > 0.2) continue;
      const s = 0.7 + rnd() * 2.1;
      addBox(root, i % 3 ? mats.stone : mats.rustDark, x, getTerrainHeight(x, z) + s * 0.2, z, s * 1.4, s, i % 3 ? s : s * 0.3, rnd() * 3, { rx: rnd() * 0.7, rz: rnd() * 0.7 });
    }
    for (const [x, z] of [[1036, 214], [1066, 188], [1130, 216], [1030, 100], [1106, 96], [958, 150], [1204, 150], [1090, 232]] as const) if (!hitsCollider(x, z, 0.6) && isClearArea(x, z, 2)) addLampPost(x, z, { h: 4.4, halo: 3 });
    addRowboat(1084, 196, { ry: 0.6 });
    addRowboat(1062, 108, { ry: 2.1 });
    addRays(1080, Z, 2, 56, 20, 12, { w: 6, len: 54, power: 0.85 });
    scatterTrees({ x: 1084, z: 160, rx: 190, rz: 170, inner: 0.45, n: 90, seed: 1160, minH: 3 }, (x, z, r, i) => {
      if (i % 3 === 0) addDeadTree(x, z, { h: 3.2 + r * 3, lean: 0.26 });
      else if (i % 3 === 1) addWillow(x, z, 0.95 + r * 0.3, i);
      else addBirch(x, z, 0.8 + r * 0.5, r);
    });
  }

  // ── 20. SOLNA PUSTYNIA I WIEŻA ZATRZYMANEGO CZASU ──────────────────────────
  function buildTimeDesert(): void {
    const X = TIME_TOWER.x;
    const Z = TIME_TOWER.z;
    const Y = getTerrainHeight(X, Z);
    const verdigris = worldMaterial(
      new THREE.MeshStandardMaterial({ map: tex.metal.map, bumpMap: tex.metal.orm, bumpScale: 2, roughnessMap: tex.metal.orm, color: 0xb98a4e, roughness: 0.7, metalness: 0.55, metalnessMap: tex.metal.orm }),
      tex.metal.tile,
    );
    const g = place(X, Y - 0.6, Z);
    g.rotation.z = 0.045;
    const box = (mat: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number, o: MeshOpts = {}): THREE.Mesh => addBox(g, mat, x, y, z, w, h, d, 0, o);
    // cokół z zasypanymi solą schodami
    box(mats.stoneDark, 0, 0.8, 0, 13, 3.6, 13);
    box(mats.salt, 0, 2.7, 0, 13.6, 0.5, 13.6);
    for (let i = 0; i < 5; i++) box(mats.stone, 0, 2.3 - i * 0.44, 7 + i * 0.6, 5, 0.5, 0.8, { cast: false });
    // trzon z pilastrami i szczelinami okien
    box(mats.brick, 0, 16.6, 0, 8.6, 28, 8.6);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(saltStone, sx * 4.2, 16.6, sz * 4.2, 1.5, 28.4, 1.5);
    for (const y of [9.4, 16.4, 23.4]) box(mats.salt, 0, y, 0, 9.6, 0.4, 9.6, { cast: false });
    for (let k = 0; k < 4; k++) {
      const f = place(0, 0, 0, (k * Math.PI) / 2, g);
      for (const [y, lit] of [[5, k === 0 ? 1 : 0], [11.4, 0], [18.4, (k + 1) % 2], [25.2, 0]] as const) {
        put(f, paneGeometry(ogive(1.3, y, y + 2.2, 1.2)), lit ? mats.windowLit : mats.windowDark, 0, 0, 4.36, 0, { cast: false });
        put(f, archBand(1.3, y, y + 2.2, 1.2, 0.32, 0.4), saltStone, 0, 0, 4.4, 0, { cast: false });
      }
      // piętro zegarowe: tarcze stoją na 3:08
      addClockFace(f, 0, 36, 5.62, 0, 4.1, 0, verdigris);
      put(f, slabGeometry(rectPath(3, 44, 53.4), [ogive(1.7, 44.2, 49, 1.6)], 0.8), saltStone, -3.2, 0, 4.4);
      put(f, slabGeometry(rectPath(3, 44, 53.4), [ogive(1.7, 44.2, 49, 1.6)], 0.8), saltStone, 3.2, 0, 4.4);
    }
    box(mats.brick, 0, 36, 0, 11, 11, 11);
    for (const y of [30.4, 41.6]) box(mats.salt, 0, y, 0, 12.4, 0.8, 12.4);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      box(saltStone, sx * 5.4, 36, sz * 5.4, 1.3, 11, 1.3);
      addCyl(g, mats.salt, sx * 5.6, 44.2, sz * 5.6, 0.9, 0.05, 4.6, 6);
    }
    box(mats.stoneDark, 0, 43, 0, 10, 2, 10);
    // serce wieży: mechanizm widoczny przez przezrocza
    put(g, gearGeometry(3.1, 22, 0.5, 5), verdigris, 0.6, 48.4, 0.4, 0.4);
    put(g, gearGeometry(1.7, 14, 0.5, 4), mats.brass, -1.9, 46.2, 1.2, 0.4);
    box(mats.salt, 0, 53.8, 0, 10.4, 0.8, 10.4);
    // hełm pękł w chwili katastrofy i zastygł w powietrzu, każdy odłam wyżej
    const cone: Array<[number, number, number, number, number, number]> = [[5.4, 4.2, 4, 0.6, 0.05, 0], [4.0, 2.9, 4, 1.9, -0.09, 0.4], [2.7, 1.7, 3.8, 3.6, 0.14, -0.7], [1.5, 0.08, 5, 6, -0.12, 0.9]];
    let cy = 54.4;
    for (const [r0, r1, h, gap, tilt, dx] of cone) {
      addCyl(g, mats.roofCopper, dx, cy + gap + h / 2, dx * 0.6, r0, r1, h, 8, { rz: tilt, rx: tilt * 0.7 });
      cy += h;
    }
    addHalo(g, glowTex, 0xdfe9e2, 0, 48.6, 0, 20, 20, 0.5);
    for (const [hx, hz] of [[0, 7.4], [0, -7.4], [7.4, 0], [-7.4, 0]]) addHalo(g, glowTex, 0xffe2b0, hx, 36, hz, 12, 12, 0.26);
    addCollider(X - 6.8, X + 6.8, Z - 6.8, Z + 7);
    addPointLight(X, Y + 5, Z + 11, 0xffe0b0, 24, 20);

    const oldIron = worldMaterial(
      new THREE.MeshStandardMaterial({ map: tex.metal.map, bumpMap: tex.metal.orm, bumpScale: 2.4, roughnessMap: tex.metal.orm, color: 0x8e8272, roughness: 0.85, metalness: 0.35 }),
      tex.metal.tile * 2,
    );

    // ── gruz zawieszony w pół lotu: spirala wokół wieży ──
    const rnd = makeRng(308);
    for (let i = 0; i < 150; i++) {
      const k = i / 150;
      const a = k * 19 + rnd() * 0.7;
      const r = 9 + k * 9 + rnd() * 5;
      const x = X + Math.cos(a) * r;
      const z = Z + Math.sin(a) * r;
      const y = Y + 3.4 + k * 56 + rnd() * 3;
      const s = 0.25 + rnd() * rnd() * 2.1;
      if (i % 5 === 0) addBox(root, i % 2 ? mats.brick : saltStone, x, y, z, s * 1.3, s * 0.8, s, rnd() * 3, { rx: rnd() * 3, rz: rnd() * 3 });
      else if (i % 17 === 0) put(root, gearGeometry(0.6 + rnd() * 1.1, 14, 0.2, 4), verdigris, x, y, z, rnd() * 3, { rx: rnd() * 3 });
      else pushInstance(rockLists[i % 3], x, y, z, s, s * 0.8, s, rnd() * 6, rnd() * 6, rnd() * 6, new THREE.Color(0xe6decb));
    }

    // ── wielkie koła zegara z 1947 r. ──
    const gear = (x: number, z: number, R: number, o: { ry?: number; rx?: number; rz?: number; lift?: number; mat?: THREE.Material; teeth?: number }): void => {
      const y = getTerrainHeight(x, z);
      const upright = Math.abs(o.rx ?? 0) < 0.9;
      const cyy = y + (upright ? R * (o.lift ?? 0.45) : 0.6 + R * Math.abs(Math.cos(o.rx ?? 0)) * 0.5);
      const h = place(x, cyy, z);
      h.rotation.set(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0, 'YXZ');
      const th = R * 0.13;
      put(h, gearGeometry(R, o.teeth ?? Math.round(16 + R), th, 6), o.mat ?? verdigris);
      addCyl(h, mats.rustDark, 0, 0, 0, R * 0.2, R * 0.2, th * 2.1, 24, { rx: Math.PI / 2 });
      addCyl(h, mats.brass, 0, 0, 0, R * 0.09, R * 0.09, th * 2.9, 16, { rx: Math.PI / 2 });
      for (let i = 0; i < 8; i++) addSphere(h, mats.brassDim, Math.cos(i * 0.785) * R * 0.8, Math.sin(i * 0.785) * R * 0.8, th * 0.55, R * 0.03, 1, 1, 0.6, { cast: false });
      const wx = Math.abs(Math.cos(o.ry ?? 0)) * R + Math.abs(Math.sin(o.ry ?? 0)) * th;
      const wz = Math.abs(Math.sin(o.ry ?? 0)) * R + Math.abs(Math.cos(o.ry ?? 0)) * th;
      if (!upright) addColliderCarved(x - R * 0.8, x + R * 0.8, z - R * 0.8, z + R * 0.8);
      else {
        // smukłe pudełka wzdłuż koła, żeby skośne koło nie blokowało pustego gruntu
        const n = Math.max(3, Math.round(R / 1.6));
        for (let i = 0; i < n; i++) {
          const t = ((i + 0.5) / n) * 2 - 1;
          const px = x + Math.cos(o.ry ?? 0) * t * R * 0.88;
          const pz = z - Math.sin(o.ry ?? 0) * t * R * 0.88;
          addCollider(px - wx / n - 0.4, px + wx / n + 0.4, pz - wz / n - 0.4, pz + wz / n + 0.4);
        }
      }
      for (let i = 0; i < 6; i++) {
        const a = rnd() * 6.28;
        const px = x + Math.cos(a) * (wx + 1.4);
        const pz = z + Math.sin(a) * (wz + 1.4);
        if (isClearArea(px, pz, 3)) addCrystals(px, pz, 0.7 + rnd() * 1.6, i);
      }
    };
    gear(-1064, 893, 15, { ry: 0.5, rx: 0.16, rz: 0.2, lift: 0.42 });
    gear(-984, 934, 11, { ry: -0.7, rx: -0.2, rz: 0.1, lift: 0.5, mat: oldIron });
    gear(-1046, 962, 8, { ry: 0.3, rx: -1.32, rz: 0.4 });
    gear(-934, 912, 18, { ry: 1.15, rx: 0.12, rz: 0.4, lift: 0.3 });
    gear(-1140, 922, 13, { ry: 1.3, rx: -0.26, lift: 0.5, mat: oldIron });
    gear(-1002, 984, 5.4, { ry: 1.0, rx: 0.3, lift: 0.62 });
    gear(-1046, 846, 9.4, { ry: -0.25, rx: 0.34, lift: 0.4, mat: oldIron });
    gear(-916, 962, 6, { ry: 0, rx: 1.45, mat: oldIron });
    gear(-1105, 1040, 16, { ry: 0.2, rx: -0.22, rz: 0.6, lift: 0.26 });
    gear(-968, 1062, 10, { ry: -0.9, rx: 0.3, lift: 0.36, mat: oldIron });
    // rocznik wybity na największym kole
    {
      const plate = new THREE.Mesh(UNIT_PLANE, applyAtmosphere(new THREE.MeshStandardMaterial({ map: makeStencilTexture('1947', '#3a2416', 512, 192), transparent: true, roughness: 0.9, side: THREE.DoubleSide }), {}));
      const h = place(-1064, getTerrainHeight(-1064, 893) + 15 * 0.42, 893);
      h.rotation.set(0.16, 0.5, 0, 'YXZ');
      plate.position.set(0, 12.05, 1.16);
      plate.scale.set(5.2, 1.9, 1);
      h.add(plate);
    }

    // ── karawana, która nie doszła: wraki, słupy, sanie z solą ──
    for (let i = 0; i < 17; i++) {
      const t = i / 16;
      const x = lerp(-1150, -950, t);
      const z = 1012 - Math.sin(t * 2.4) * 26;
      if (!isClearArea(x, z, 2)) continue;
      const y = getTerrainHeight(x, z);
      const lean = (hashInt(i, 47, 5) - 0.5) * 0.5;
      addCyl(root, mats.woodDark, x, y + 2.8, z, 0.14, 0.1, 6.4, 8, { rz: lean });
      addBox(root, mats.woodDark, x - Math.sin(lean) * 2.6, y + 2.8 + Math.cos(lean) * 2.6, z, 0.1, 0.12, 1.8, 0.4, { rz: lean });
    }
    for (const [x, z, ry, roll] of [[-1100, 905, 0.7, 0.36], [-930, 1012, 2.1, -0.3], [-1034, 1046, 1.2, 0.24]] as const) if (isClearArea(x, z, 8)) addBargeHull(x, z, { ry, roll, len: 14, wid: 4.6, cabin: true, collider: true, sink: 0.8 });
    for (const [x, z, ry] of [[-1080, 992, 0.4], [-1002, 860, 1.9], [-1092, 868, 2.6], [-962, 948, 0.9]] as const) addRowboat(x, z, { ry, noFloat: true });
    for (let i = 0; i < 90; i++) {
      const a = rnd() * 6.28;
      const r = 30 + Math.sqrt(rnd()) * 190;
      const x = -1020 + Math.cos(a) * r;
      const z = 920 + Math.sin(a) * r;
      if (!isClearArea(x, z, 4) || hitsCollider(x, z, 1) || sampleTerrain(x, z).pathBlend > 0.1) continue;
      const s = 0.8 + rnd() * rnd() * 4.6;
      addCrystals(x, z, s, i);
      if (s > 2.6) addCollider(x - s * 0.5, x + s * 0.5, z - s * 0.5, z + s * 0.5);
    }
    addRays(X, Z + 6, Y, 60, 60, 11, { w: 9, len: 64, power: 0.6 });
  }

  // ── PAS ZA DAWNĄ GRANICĄ: trzciny, głazy, krzewy, drzewa i lampy przy traktach ──
  function buildFarScatter(): void {
    const rnd = makeRng(280028);
    const tint = new THREE.Color();
    const spot = (): XZ => {
      for (;;) {
        const x = (rnd() * 2 - 1) * 1290;
        const z = (rnd() * 2 - 1) * 1290;
        if (Math.abs(x) > 694 || Math.abs(z) > 694) return [x, z];
      }
    };
    const free = (x: number, z: number, sm: TerrainSample, r: number): boolean => sm.pathBlend < 0.14 && sm.flatBlend < 0.3 && isClearArea(x, z, r) && !hitsCollider(x, z, r * 0.4);
    for (let i = 0, made = 0; i < 60000 && made < 3200; i++) {
      const [x, z] = spot();
      const sm = sampleTerrain(x, z);
      const h = sm.height;
      if ((sm.influences.solna_pustynia ?? 0) > 0.25) continue;
      const shore = h > 0.3 && h < 0.98 ? 0.8 : h > 4.0 && h < 4.78 ? 0.9 : h > 1.7 && h < 2.7 ? 0.7 : 0;
      if (rnd() > shore || !free(x, z, sm, 1.6)) continue;
      const bh = 1.4 + rnd() * 1.5;
      const bw = 1.1 + rnd() * 0.8;
      tint.setHex(rnd() < 0.5 ? 0xffe9b8 : 0xc4cc9a).lerp(_tcC.setHex(0xe2d8a6), rnd() * 0.5);
      pushInstance(reedLists[made % 2], x, h - 0.1, z, bw, bh, bw, rnd() * 6.28, (rnd() - 0.5) * 0.12, (rnd() - 0.5) * 0.12, tint);
      made++;
    }
    for (let i = 0, made = 0; i < 16000 && made < 1000; i++) {
      const [x, z] = spot();
      const sm = sampleTerrain(x, z);
      if (sm.height < 0.3 || sm.height > 60 || !free(x, z, sm, 1.8)) continue;
      const s = sm.height > 14 ? 2 + rnd() * 5 : rnd() < 0.2 ? 1.4 + rnd() * 2.2 : 0.35 + rnd() * 0.9;
      tint.setHex(rnd() < 0.3 ? 0xf2ead8 : 0xd2cabb).multiplyScalar(0.8 + rnd() * 0.32);
      pushInstance(rockLists[made % 3], x, sm.height + s * 0.12, z, s * (0.85 + rnd() * 0.5), s * (0.6 + rnd() * 0.42), s * (0.85 + rnd() * 0.5), rnd() * 6.28, rnd() * 0.5, rnd() * 0.5, tint);
      made++;
    }
    for (let i = 0, made = 0; i < 24000 && made < 1500; i++) {
      const [x, z] = spot();
      const sm = sampleTerrain(x, z);
      if (sm.height < 2.7 || sm.height > 34 || (sm.influences.solna_pustynia ?? 0) > 0.1 || noise2(x * 0.02, z * 0.02, 9) < 0.42 || !free(x, z, sm, 3)) continue;
      const roll = rnd();
      if (roll < 0.36) {
        const sw = 1 + rnd() * 1.8;
        tint.setHex(rnd() < 0.5 ? 0xb4bd98 : 0xd2caa0).multiplyScalar(0.75 + rnd() * 0.3);
        pushInstance(bushList, x, sm.height - 0.1, z, sw * 1.25, (0.6 + rnd() * 0.7) * 2.1, sw * 1.25, rnd() * 6.28, 0, 0, tint);
      } else if (roll < 0.58) addBirch(x, z, 0.9 + rnd() * 0.6, rnd());
      else if (roll < 0.76) addPoplar(x, z, 0.85 + rnd() * 0.5);
      else if (roll < 0.9) addDeadTree(x, z, { h: 3 + rnd() * 3.4, lean: 0.24 });
      else addWillow(x, z, 0.95 + rnd() * 0.3, i);
      made++;
    }
    // trawa przy celach wędrówki (rysowana tylko z bliska)
    const splat = new THREE.Vector4();
    for (const [hx, hz, hr] of [[980, -820, 130], [-952, -856, 120], [1080, 165, 120], [-40, 960, 70], [966, 150, 60], [700, -500, 50], [-660, -650, 50]] as const) {
      const n = Math.round(hr * hr * 0.12);
      for (let i = 0; i < n; i++) {
        const a = rnd() * Math.PI * 2;
        const r = Math.sqrt(rnd()) * hr;
        const x = hx + Math.cos(a) * r;
        const z = hz + Math.sin(a) * r;
        const sm = sampleTerrain(x, z);
        if (sm.pathBlend > 0.3 || sm.flatBlend > 0.75 || sm.height < 0.6) continue;
        terrainSplat(sm, x, z, 0, splat);
        if (splat.x < 0.3 + rnd() * 0.4 || hitsCollider(x, z, 0.1)) continue;
        const gw = 0.7 + rnd() * 0.8;
        tint.setHex(rnd() < 0.55 ? 0xf2dca6 : 0xc2c890).multiplyScalar(0.72 + rnd() * 0.34);
        pushInstance(grassLists[i % 2], x, sm.height - 0.04, z, gw, 0.34 + rnd() * rnd() * 0.7, gw, rnd() * 6.28, 0, 0, tint);
      }
    }
    // aleje i lampy wzdłuż nowych traktów
    for (const [id, lampH] of [['road_radar_widmo', 5], ['road_sanatorium_bunkier', 5], ['road_zapora_bunkier', 4.4], ['trail_tunel_most', 3.8], ['trail_widmo_most', 3.8], ['causeway_wyrobiska_katedra', 3.4], ['trail_cmentarz_pustynia', 3.4], ['trail_wyrobiska_pustynia', 3.4]] as const) {
      const c = cxOf(id);
      const sampler = makeCorridorSampler(c);
      const edge = c.halfWidth + 1.2;
      const desert = id.includes('pustynia');
      for (let s = 40, k = 0; s < sampler.total - 30; s += 15 + rnd() * 9, k++) {
        const q = sampler.offsetAt(s, (k % 2 ? 1 : -1) * (edge + 3 + rnd() * 4));
        const sm = sampleTerrain(q.x, q.z);
        if (sm.pathBlend > 0.25 || sm.height < 0.7 || !isClearArea(q.x, q.z, 3) || hitsCollider(q.x, q.z, 1.6) || (sm.influences.solna_pustynia ?? 0) > 0.2) continue;
        const roll = rnd();
        if (roll < 0.34) addPoplar(q.x, q.z, 0.9 + rnd() * 0.4);
        else if (roll < 0.56) addBirch(q.x, q.z, 1, rnd());
        else if (roll < 0.76) addDeadTree(q.x, q.z, { h: 3 + rnd() * 2.6, lean: 0.24 });
      }
      for (let s = 60, k = 0; s < sampler.total - 26; s += desert ? 110 : 74, k++) {
        const q = sampler.offsetAt(s, (k % 2 ? 1 : -1) * edge);
        if (Math.abs(q.x) < 640 && Math.abs(q.z) < 640) continue;
        if (getTerrainHeight(q.x, q.z) > 0.2 && isClearArea(q.x, q.z, 2.4) && !hitsCollider(q.x, q.z, 0.8)) addLampPost(q.x, q.z, { h: lampH });
      }
      for (let s = 90; s < sampler.total; s += 130) {
        const q = sampler.offsetAt(s, (rnd() - 0.5) * 30);
        addRays(q.x, q.z, getTerrainHeight(q.x, q.z), 10, 10, 1, { w: 8, len: 56, power: 0.6 });
      }
    }
    addTelegraphAlong(cxOf('road_radar_widmo'), { offset: 6.4, spacing: 34, poleH: 7, start: 60, end: makeCorridorSampler(cxOf('road_radar_widmo')).total - 80 });
    addTelegraphAlong(cxOf('road_sanatorium_bunkier'), { offset: -6.2, spacing: 34, poleH: 7, start: 60, end: makeCorridorSampler(cxOf('road_sanatorium_bunkier')).total - 90 });
    // snopy światła także w starych krainach: rynek, wioska, katedralna grobla, wąwozy
    for (const [x, z, rx, rz, n] of [[-20, -320, 70, 60, 5], [250, -250, 60, 50, 6], [-250, -75, 80, 80, 6], [-115, 290, 90, 80, 6], [20, 120, 90, 90, 6], [-520, -180, 90, 90, 8], [-524, 414, 60, 50, 5], [506, 378, 50, 50, 4], [495, -38, 40, 30, 4], [-300, -470, 60, 40, 4], [30, -500, 70, 40, 4], [520, -440, 60, 50, 4]] as const) {
      const rays = makeRng(Math.round(x * 5 + z));
      for (let i = 0; i < n; i++) {
        const px = x + (rays() * 2 - 1) * rx;
        const pz = z + (rays() * 2 - 1) * rz;
        godRays.push({ x: px, y: getTerrainHeight(px, pz), z: pz, width: 4 + rays() * 6, length: 34 + rays() * 26, power: 0.4 + rays() * 0.4 });
      }
    }
  }


  // ═══════════════════════════════════════════════════════════════════════════
  //  DOLINA MIĘDZY REGIONAMI: lasy, zagajniki, pola, zagrody i daleki horyzont
  // ═══════════════════════════════════════════════════════════════════════════
  const kitWood = applyAtmosphere(new THREE.MeshStandardMaterial({ map: tex.wood.map, bumpMap: tex.wood.orm, bumpScale: 2, roughness: 0.94, vertexColors: true }), { moss: 0.3 });
  const kitMetal = applyAtmosphere(new THREE.MeshStandardMaterial({ map: tex.metal.map, bumpMap: tex.metal.orm, bumpScale: 2, roughness: 0.7, metalness: 0.15, vertexColors: true }), { moss: 0.12 });
  const kitPlaster = applyAtmosphere(new THREE.MeshStandardMaterial({ map: tex.plaster.map, bumpMap: tex.plaster.orm, bumpScale: 2, roughness: 0.95, vertexColors: true }), { moss: 0.2 });
  interface Kit {
    list: InstanceList;
    geo: THREE.BufferGeometry;
    mat: THREE.Material;
    cast: boolean;
    far: number;
  }
  const kits: Kit[] = [];
  const kit = (parts: KitPart[], mat: THREE.Material, cast: boolean, far: number): InstanceList => {
    const k: Kit = { list: makeList(true), geo: kitGeometry(parts), mat, cast, far };
    kits.push(k);
    return k.list;
  };

  function buildWilds(): void {
    const rnd = makeRng(19870914);
    const tint = new THREE.Color();
    const ground = (s: TerrainSample): number => {
      let w = 0;
      for (const id in s.influences) w += s.influences[id as RegionId] ?? 0;
      return Math.min(1, w);
    };
    const salty = (s: TerrainSample): number => (s.influences.solna_pustynia ?? 0) + (s.influences.solne_wyrobiska ?? 0) + (s.influences.dno_rzeki ?? 0);
    /** Czy dookoła punktu jest wolne: drogi, place, budynki i punkty interakcji. */
    const roomy = (x: number, z: number, r: number): boolean => {
      if (!isClearArea(x, z, r + 2) || hitsCollider(x, z, r * 0.7)) return false;
      for (const [dx, dz] of [[r, 0], [-r, 0], [0, r], [0, -r]]) if (sampleTerrain(x + dx, z + dz).pathBlend > 0.12) return false;
      return true;
    };
    const steep = (x: number, z: number, r: number): number => {
      const h = [getTerrainHeight(x + r, z), getTerrainHeight(x - r, z), getTerrainHeight(x, z + r), getTerrainHeight(x, z - r)];
      return Math.max(...h) - Math.min(...h);
    };
    const wood = (x: number, z: number): number => noise2(x * 0.0072, z * 0.0072, 311) * 0.62 + noise2(x * 0.021, z * 0.021, 77) * 0.38;

    // ── lasy: na lądzie, na zalanym dnie (pnie stoją w wodzie) i na stokach gór ──
    const grow = (x: number, z: number, sm: TerrainSample): void => {
      const roll = rnd();
      const stand = noise2(x * 0.0055 + 40, z * 0.0055, 505);
      const size = 0.82 + rnd() * rnd() * 0.8;
      const low = sm.height < 3.4;
      const r = rnd();
      if (salty(sm) > 0.25) return addDeadTree(x, z, { h: 3.4 + r * 3.2, lean: 0.3, color: 0x6f685c });
      if (low && roll < 0.24) return addDeadTree(x, z, { h: 7.5 + r * 4, lean: 0.24, color: 0x5b5348 });
      const emerge = low ? 1.3 : 1;
      if (sm.height > 26 || stand < 0.4) {
        if (roll < 0.84) plant(spruce[r < 0.5 ? 0 : 1], x, z, size * emerge * 1.12, 61, tint.setHex(0xffffff).lerp(_tcC.setHex(0xc9d8c4), r));
        else addBirch(x, z, size * emerge, r);
      } else if (stand < 0.56) {
        if (roll < 0.74) plant(pines[r < 0.5 ? 0 : 1], x, z, size * emerge * 1.1, 62, tint.setHex(0xffffff).lerp(_tcC.setHex(0xe2dcae), r));
        else if (roll < 0.88) plant(spruce[r < 0.5 ? 0 : 1], x, z, size * emerge * 0.86, 61, tint.setHex(0xe8efe0));
        else addBirch(x, z, size * emerge, r);
      } else if (roll < 0.62 || low) addBirch(x, z, size * emerge * 1.12, r);
      else if (roll < 0.84) addWillow(x, z, size * 1.1, r < 0.4 ? 0 : 1);
      else addPoplar(x, z, size * 1.15);
    };
    // co drugi strzał pada w pas lasu okalający któryś z regionów, żeby z każdego placu widać było ścianę drzew
    const regions = Object.values(REGION_DEFS);
    const taken = new Set<string>();
    const crowd = new Map<string, number>();
    /** Odstęp między pniami i limit zagęszczenia (drzewa na kwadrat 40×40 m). */
    const spaced = (x: number, z: number, cap: number): boolean => {
      const gx = Math.round(x / 3.4);
      const gz = Math.round(z / 3.4);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (taken.has(`${gx + a},${gz + b}`)) return false;
      const k = `${Math.floor(x / 40)},${Math.floor(z / 40)}`;
      const n = crowd.get(k) ?? 0;
      if (n >= cap) return false;
      crowd.set(k, n + 1);
      taken.add(`${gx},${gz}`);
      return true;
    };
    for (let i = 0, made = 0; i < 130000 && made < 12500; i++) {
      const belt = i % 2 === 0;
      const reg = regions[(i >> 1) % regions.length];
      const a = rnd() * 6.283;
      const far = reg.radius * (0.86 + 0.75 * rnd());
      const x = belt ? reg.center.x + Math.cos(a) * far : (rnd() * 2 - 1) * 1392;
      const z = belt ? reg.center.z + Math.sin(a) * far : (rnd() * 2 - 1) * 1392;
      if (Math.abs(x) > 1392 || Math.abs(z) > 1392) continue;
      const sm = sampleTerrain(x, z);
      if (sm.height < 0.25 || sm.pathBlend > 0.06 || sm.flatBlend > 0.3 || damCrest(sm, sm.height) > 0.2) continue;
      const w = ground(sm);
      const mask = salty(sm) > 0.25 ? 0.05 : 1 - 0.72 * smoothstep(0.55, 0.95, w);
      const dry = sm.height > 4.9 ? 1 : 0.62;
      const dens = 0.1 + 0.9 * smoothstep(belt ? 0.3 : 0.38, belt ? 0.5 : 0.56, wood(x, z));
      if (rnd() > dens * mask * dry || !roomy(x, z, 3.4) || !spaced(x, z, w > 0.8 ? 8 : 19)) continue;
      grow(x, z, sm);
      made++;
    }
    // zwarte lasy na stokach otoczenia: sylwetki ze wspólnego zestawu, kafle po 280 m
    const slopes = new Map<string, TreeItem[]>();
    const SLOPE_STEP = 9.5;
    for (let gx = -1385; gx < 1385; gx += SLOPE_STEP) {
      for (let gz = -1385; gz < 1385; gz += SLOPE_STEP) {
        if (Math.max(Math.abs(gx), Math.abs(gz)) < 700) continue;
        const h1 = hash2(gx | 0, gz | 0, 811), h2 = hash2(gz | 0, gx | 0, 812);
        const x = gx + h1 * SLOPE_STEP, z = gz + h2 * SLOPE_STEP;
        // rzut okiem na las, zanim policzy się teren
        const stand = wood(x, z);
        if (stand < 0.4 - h1 * 0.1) continue;
        const y = getTerrainHeight(x, z);
        if (y < 9 || y > 92 + h2 * 16) continue;
        const slope = Math.hypot(getTerrainHeight(x + 3, z) - y, getTerrainHeight(x, z + 3) - y) / 3;
        if (slope > 1.25 + h1 * 0.2 || !isClearArea(x, z, 5) || hitsCollider(x, z, 3)) continue;
        if (!spaced(x, z, 17)) continue;
        const sm = sampleTerrain(x, z);
        if (sm.pathBlend > 0.06 || sm.flatBlend > 0.2) continue;
        const key = `${Math.floor(x / 280)}:${Math.floor(z / 280)}`;
        const kind = y > 48 || stand > 0.6 ? (h1 < 0.86 ? 'swierk' : 'sosna') : h1 < 0.42 ? 'swierk' : h1 < 0.66 ? 'sosna' : h1 < 0.82 ? 'brzoza' : 'dab';
        (slopes.get(key) ?? slopes.set(key, []).get(key)!).push({ x, y, z, s: (0.75 + h2 * 0.5) * (y > 70 ? 0.75 : 1), kind });
        collision.addCircle(x, z, 0.3, GROUND);
      }
    }
    // ta sama mgła co na gruncie pod nimi: w rzadszej, górskiej, stały ciemne na bieli
    for (const items of slopes.values()) root.add(treeKit().wood(items).group);
    // stoki za granicą mapy: widać je tylko z daleka
    for (let i = 0; i < 6800; i++) {
      const side = Math.floor(rnd() * 4);
      const along = (rnd() * 2 - 1) * 1640;
      const out = 1396 + rnd() * 230;
      const x = side === 0 ? along : side === 1 ? out : side === 2 ? along : -out;
      const z = side === 0 ? -out : side === 1 ? along : side === 2 ? out : along;
      const y = getTerrainHeight(x, z);
      const h = 10 + rnd() * 9;
      if (wood(x, z) > 0.36) horizonTrees.push({ x, y: y - 0.5, z, h, w: h * 0.23, round: rnd() < 0.8 ? 0.1 : 0.9 });
    }

    // ── podszyt: krzewy, paprocie, trzciny, głazy, zwalone pnie ──
    let bushes = 0;
    let ferns = 0;
    let reeds = 0;
    let stones = 0;
    let trunks = 0;
    for (let i = 0; i < 110000 && bushes + ferns + reeds + stones + trunks < 7000; i++) {
      const x = (rnd() * 2 - 1) * 1340;
      const z = (rnd() * 2 - 1) * 1340;
      const sm = sampleTerrain(x, z);
      const h = sm.height;
      if (h < 0.3 || h > 46 || sm.pathBlend > 0.1 || sm.flatBlend > 0.3 || salty(sm) > 0.3 || damCrest(sm, h) > 0.2) continue;
      const w = wood(x, z);
      const roll = rnd();
      const ry = rnd() * 6.28;
      const shore = (h > 3.9 && h < 4.8) || h < 0.95;
      if (!isClearArea(x, z, 3) || hitsCollider(x, z, 0.8)) continue;
      if (shore && roll < 0.5 && reeds < 2100) {
        const s = 1.2 + rnd() * 0.9;
        tint.setHex(rnd() < 0.5 ? 0xffe9b8 : 0xc4cc9a);
        pushInstance(reedLists[reeds % 2], x, h - 0.1, z, s, 1.7 + rnd() * 1.5, s, ry, (rnd() - 0.5) * 0.12, (rnd() - 0.5) * 0.12, tint);
        reeds++;
      } else if (roll < 0.62 && h > 4.85 && bushes < 2300) {
        const s = 1.1 + rnd() * rnd() * 2;
        tint.setHex(rnd() < 0.66 ? 0x8fb87c : rnd() < 0.72 ? 0xc2c48a : 0xc9a06e).multiplyScalar(0.72 + rnd() * 0.32);
        pushInstance(bushList, x, h - 0.12, z, s * 1.2, s * (0.9 + rnd() * 0.5), s * 1.2, ry, 0, 0, tint);
        bushes++;
      } else if (roll < 0.86 && h > 4.85 && w > 0.44 && ferns < 1700) {
        const s = 0.5 + rnd() * 0.5;
        tint.setHex(rnd() < 0.4 ? 0xc99a58 : 0x9fae6a).multiplyScalar(0.7 + rnd() * 0.35);
        pushInstance(fernList, x, h - 0.05, z, s, s * 0.8, s, ry, 0, 0, tint);
        ferns++;
      } else if (roll > 0.93 && trunks < 420 && roomy(x, z, 2)) {
        const s = 0.8 + rnd() * 0.8;
        pushInstance(logList, x, h + 0.12, z, s, s, s, ry, (rnd() - 0.5) * 0.12, 0, tint.setHex(0xffffff).multiplyScalar(0.7 + rnd() * 0.4));
        trunks++;
      } else if (roll > 0.86 && stones < 900) {
        const s = rnd() < 0.2 ? 1.5 + rnd() * 2 : 0.4 + rnd() * 0.9;
        tint.setHex(rnd() < 0.3 ? 0xf2ead8 : 0xd2cabb).multiplyScalar(0.78 + rnd() * 0.32);
        pushInstance(smallRocks, x, h + s * 0.12, z, s * (0.85 + rnd() * 0.5), s * (0.6 + rnd() * 0.42), s * (0.85 + rnd() * 0.5), ry, rnd() * 0.5, rnd() * 0.5, tint);
        stones++;
      }
    }

    // ── zagrody, wiaty, stogi i wraki na suchym lądzie ──
    const W = 0x8a745a;
    const D = 0x54443a;
    const RUST = 0x8c4a2c;
    const straw = 0xd9b566;
    const cottage = kit(
      [
        kitBox(0x77716a, 0, 0.1, 0, 8.4, 0.9, 5.6),
        kitBox(0xcdbb95, 0, 1.75, 0, 8, 2.6, 5.2),
        ...[-4, 4].flatMap((x) => [-2.6, 2.6].map((z) => kitBox(D, x, 1.75, z, 0.24, 2.6, 0.24))),
        ...kitGable(0x5c4a3c, 0x7c6248, 3.05, 8, 5.2, 2.7, 0.5),
        kitBox(0x8f5b42, 1.7, 5.4, 0.5, 0.7, 1.8, 0.7),
        kitBox(D, -0.6, 1.45, 2.62, 1, 2, 0.1),
        ...[-2.6, 1.4, 2.9].flatMap((x) => [kitBox(0xe6dcc4, x, 1.95, 2.62, 1.1, 1.2, 0.08), kitBox(0x1b2026, x, 1.95, 2.65, 0.86, 0.96, 0.08), kitBox(0xe6dcc4, x, 1.95, 2.68, 0.07, 0.96, 0.08)]),
        ...[-2, 2].flatMap((x) => [kitBox(0xe6dcc4, x, 1.95, -2.62, 1.1, 1.2, 0.08), kitBox(0x1b2026, x, 1.95, -2.65, 0.86, 0.96, 0.08)]),
      ],
      kitPlaster, true, 620,
    );
    const barn = kit(
      [
        kitBox(0x6f675c, 0, 0.05, 0, 11.2, 0.7, 6.8),
        kitBox(W, 0, 2.1, 0, 11, 3.5, 6.5),
        ...kitGable(0x6b4a38, W, 3.85, 11, 6.5, 3.3, 0.5),
        kitBox(D, 0, 1.75, 3.27, 3.2, 2.9, 0.1),
        kitBox(W, 0, 1.75, 3.34, 0.12, 2.9, 0.06),
        ...[-5.4, -2.6, 2.6, 5.4].map((x) => kitBox(D, x, 2.1, 3.28, 0.18, 3.5, 0.1)),
      ],
      kitWood, true, 620,
    );
    const mill = kit(
      [
        ...[0, 1.571].map((a) => kitBox(D, 0, 1, 0, 6, 0.4, 0.4, a)),
        ...[0.785, 2.356, 3.927, 5.498].map((a) => kitBox(D, Math.sin(a) * 1.1, 1.7, Math.cos(a) * 1.1, 0.3, 3, 0.3, a, -0.6)),
        kitBox(W, 0, 6.2, 0, 4.2, 6.4, 4.6),
        ...kitGable(0x5b4a3e, W, 9.4, 4.2, 4.6, 2.2, 0.35),
        kitCyl(D, 0, 8.4, 2.9, 0.22, 0.22, 1.6, 8, Math.PI / 2),
        ...[0.4, 1.971, 3.542, 5.113].flatMap((a) => [
          kitBox(D, Math.sin(a) * -3.4, 8.4 + Math.cos(a) * 3.4, 3.6, 0.2, 6.8, 0.16, 0, 0, a),
          kitBox(W, Math.sin(a) * -4.2 + Math.cos(a) * 0.55, 8.4 + Math.cos(a) * 4.2 + Math.sin(a) * 0.55, 3.6, 1, 5, 0.05, 0, 0, a),
        ]),
        kitBox(D, 0, 3.1, -4, 0.24, 0.24, 6.5, 0, -0.55),
      ],
      kitWood, true, 620,
    );
    const hay = kit(
      [
        kitCyl(straw, 0, 0.9, 0, 1.85, 1.6, 1.9, 11),
        kitCyl(0xc9a258, 0, 2.5, 0, 0.95, 1.85, 1.4, 11),
        kitCyl(0xb8924e, 0, 3.6, 0, 0.08, 0.95, 0.9, 11),
        kitCyl(D, 0, 4.1, 0, 0.05, 0.05, 0.9, 5),
        ...[0.3, 2.4, 4.4].map((a) => kitCyl(D, Math.cos(a) * 1.75, 1.2, Math.sin(a) * 1.75, 0.045, 0.05, 2.8, 5, Math.sin(a) * -0.24, Math.cos(a) * 0.24)),
      ],
      kitPlaster, true, 480,
    );
    const shed = kit(
      [
        ...[-2.4, 2.4].flatMap((x) => [-1.6, 1.6].map((z) => kitCyl(D, x, 1.4, z, 0.11, 0.13, 3.2, 6))),
        ...[-1.6, 1.6].map((z) => kitBox(D, 0, 2.9, z, 5.2, 0.16, 0.16)),
        ...kitGable(0x7d4a34, W, 2.95, 5, 3.4, 1.3, 0.4),
        kitBox(straw, 0.4, 0.75, 0, 3.6, 1.6, 2.4),
        kitBox(0xc9a258, 0.2, 1.75, -0.1, 2.9, 0.7, 1.9, 0.1),
      ],
      kitWood, true, 420,
    );
    const wheel = (x: number, y: number, z: number, r: number, w: number): KitPart[] => [kitCyl(0x1c1b1a, x, y, z, r, r, w, 14, 0, Math.PI / 2), kitCyl(0xa3552e, x, y, z, r * 0.56, r * 0.56, w + 0.03, 10, 0, Math.PI / 2)];
    const tractor = kit(
      [
        kitBox(0x9c4a2a, 0, 1.12, 0.85, 0.72, 0.62, 1.7),
        kitBox(0x5a5650, 0, 1.05, 1.74, 0.66, 0.6, 0.08),
        kitBox(0x3c3835, 0, 0.78, 0.1, 0.5, 0.46, 2.6),
        kitBox(0x9c4a2a, 0, 1.18, -0.62, 0.9, 0.34, 0.9),
        ...[-1, 1].flatMap((s) => [
          kitBox(0x8a4427, s * 0.74, 1.5, -0.72, 0.42, 0.08, 1.15),
          ...wheel(s * 0.78, 0.68, -0.72, 0.74, 0.34),
          ...wheel(s * 0.62, 0.36, 1.35, 0.4, 0.2),
        ]),
        kitBox(0x2b2724, 0, 1.62, -0.5, 0.46, 0.08, 0.42),
        kitBox(0x2b2724, 0, 1.86, -0.72, 0.46, 0.42, 0.07),
        kitCyl(0x2b2724, 0, 1.72, 0.16, 0.025, 0.025, 0.7, 5, -0.7),
        kitCyl(0x2b2724, 0, 1.96, -0.08, 0.2, 0.2, 0.04, 12, -0.7),
        kitCyl(RUST, 0.24, 1.8, 1.1, 0.04, 0.045, 0.9, 6),
      ],
      kitMetal, true, 260,
    );
    const trailer = kit(
      [
        kitBox(0x4b4038, 0, 0.72, 0, 1.9, 0.14, 3.8),
        kitBox(RUST, -0.95, 1.05, 0, 0.06, 0.56, 3.8),
        kitBox(RUST, 0.98, 0.72, 0.2, 0.06, 0.56, 3.4, 0, 0, 0.5),
        kitBox(0x7a4a30, 0, 1.05, -1.9, 1.9, 0.56, 0.06),
        kitBox(0x3c3835, 0, 0.62, 2.5, 0.12, 0.1, 1.5, 0, 0.14),
        ...[-1, 1].flatMap((s) => [...wheel(s * 0.86, 0.38, -1.1, 0.4, 0.2), ...wheel(s * 0.86, 0.38, 1.1, 0.4, 0.2)]),
      ],
      kitMetal, true, 260,
    );
    const shrine = kit(
      [
        kitBox(0x8d877b, 0, 0.12, 0, 1.3, 0.5, 1.3),
        kitBox(0xe9e2d0, 0, 1.25, 0, 0.86, 1.9, 0.86),
        kitBox(0xd8cfb8, 0, 2.24, 0, 1.06, 0.12, 1.06),
        kitBox(0x3a5a78, 0, 1.6, 0.42, 0.5, 0.74, 0.06),
        kitBox(0xe8c98a, 0, 1.52, 0.46, 0.16, 0.46, 0.05),
        ...kitGable(0x7d3f2c, 0xe9e2d0, 2.3, 1, 1, 0.55, 0.14),
        kitBox(0x2f2b28, 0, 3.2, 0, 0.05, 0.6, 0.05),
        kitBox(0x2f2b28, 0, 3.28, 0, 0.3, 0.05, 0.05),
      ],
      kitPlaster, true, 260,
    );
    const cross = kit(
      [
        kitBox(D, 0, 2.1, 0, 0.2, 4.4, 0.18),
        kitBox(D, 0, 3.3, 0, 1.7, 0.18, 0.16),
        kitBox(0xb9a98a, 0, 3, 0.12, 0.2, 0.85, 0.08),
        kitBox(0xb9a98a, 0, 3.24, 0.12, 0.8, 0.09, 0.07),
        kitBox(0x7d3f2c, 0, 4.25, 0.1, 0.9, 0.05, 0.5, 0, 0.3),
        ...[-0.7, 0.7].flatMap((x) => [kitBox(0xd9d2bf, x, 0.4, 0, 0.05, 0.9, 1.4), kitBox(0xd9d2bf, 0, 0.4, x, 1.4, 0.08, 0.05)]),
      ],
      kitWood, false, 260,
    );
    const fence = kit(
      [
        kitCyl(D, 0, 0.55, -1.5, 0.07, 0.085, 1.5, 5, 0.05, 0.04),
        kitBox(W, 0.09, 0.95, 0, 0.06, 0.13, 3.1, 0, 0.015),
        kitBox(W, 0.09, 0.5, 0, 0.06, 0.12, 3.1, 0, -0.03),
      ],
      kitWood, false, 240,
    );
    const brokenFence = kit(
      [kitCyl(D, 0, 0.45, -1.5, 0.07, 0.085, 1.3, 5, 0.2, 0.16), kitBox(W, 0.09, 0.5, -0.3, 0.06, 0.12, 2.6, 0.05, 0.36), kitBox(W, 0.4, 0.09, 0.3, 0.06, 0.1, 2.2, 0.5, 0.03)],
      kitWood, false, 240,
    );
    const post = kit(
      [kitCyl(0xe6e0d2, 0, 0.42, 0, 0.09, 0.11, 1.1, 7), kitCyl(0x2a2624, 0, 0.72, 0, 0.1, 0.1, 0.2, 7), kitCyl(0xb03a24, 0, 0.72, 0.03, 0.08, 0.08, 0.1, 7)],
      kitPlaster, false, 240,
    );
    const milestone = kit([kitBox(0xcfc8b8, 0, 0.35, 0, 0.42, 1, 0.26), kitCyl(0xcfc8b8, 0, 0.85, 0, 0.21, 0.21, 0.26, 10, Math.PI / 2), kitBox(0x3a3632, 0, 0.6, 0.135, 0.26, 0.14, 0.01)], kitPlaster, false, 240);

    /** Stawia rekwizyt z kolizją w miejscu płaskim i wolnym; `half` = połowy obrysu przed obrotem. */
    const stand = (list: InstanceList, x: number, z: number, ry: number, half: XZ, o: { tilt?: number; tint?: number; slope?: number } = {}): boolean => {
      const c = Math.abs(Math.cos(ry));
      const s = Math.abs(Math.sin(ry));
      const hx = half[0] * c + half[1] * s;
      const hz = half[0] * s + half[1] * c;
      const r = Math.hypot(hx, hz);
      if (z < -535 && Math.abs(x - 10) < 34 + r) return false;
      if (getHighwayZoneHeight(x, z) !== null || getMountainZoneHeight(x, z) !== null) return false;
      if (steep(x, z, Math.max(hx, hz)) > (o.slope ?? 0.5) || !roomy(x, z, r + 1.2)) return false;
      if (sampleTerrain(x + hx, z + hz).pathBlend + sampleTerrain(x - hx, z - hz).pathBlend + sampleTerrain(x + hx, z - hz).pathBlend + sampleTerrain(x - hx, z + hz).pathBlend > 0.1) return false;
      if (!addCollider(x - hx, x + hx, z - hz, z + hz)) return false;
      colliders[colliders.length - 1].kit = true; // kształt da sama bryła rekwizytu
      pushInstance(list, x, getTerrainHeight(x, z) - 0.05, z, 1, 1, 1, ry, 0, o.tilt ?? 0, tint.setHex(o.tint ?? 0xffffff));
      yards.push([x, z, r + 1.6]);
      return true;
    };
    const quota: Array<[number, (x: number, z: number, r: number) => boolean]> = [
      [5, (x, z, r) => stand(mill, x, z, r * 6.28, [2.3, 2.5], { slope: 1.1 })],
      [26, (x, z, r) => {
        const ry = Math.round(r * 4) * 1.571 + (r - 0.5) * 0.2;
        if (!stand(cottage, x, z, ry, [4.1, 2.7], { tint: HOUSE_TINTS[Math.floor(r * 60) % HOUSE_TINTS.length], slope: 0.8 })) return false;
        // zagroda: stodoła, stóg i sztachety obok chaty
        const px = Math.cos(ry);
        const pz = -Math.sin(ry);
        stand(barn, x + px * 15 - pz * 5, z + pz * 15 + px * 5, ry + 1.571, [5.6, 3.4], { slope: 1 });
        stand(hay, x - px * 9, z - pz * 9, 0, [1.8, 1.8], { slope: 1 });
        for (let k = -4; k <= 4; k++) setFence(x + pz * 7 + px * k * 3, z - px * 7 + pz * k * 3, ry + 1.571, k * 7 + r * 100);
        return true;
      }],
      [20, (x, z, r) => stand(barn, x, z, Math.round(r * 4) * 1.571, [5.6, 3.4], { slope: 0.9 })],
      [34, (x, z, r) => stand(shed, x, z, Math.round(r * 4) * 1.571 + 0.1, [2.7, 1.9], { slope: 0.6 })],
      [130, (x, z) => stand(hay, x, z, 0, [1.8, 1.8], { slope: 0.8 })],
      [34, (x, z, r) => stand(tractor, x, z, r * 6.28, [1, 1.9], { tilt: (r - 0.5) * 0.16, tint: r < 0.4 ? 0x9fb3a0 : 0xffffff })],
      [34, (x, z, r) => stand(trailer, x, z, r * 6.28, [1.1, 2.4], { tilt: (r - 0.5) * 0.12 })],
    ];
    function setFence(x: number, z: number, ry: number, k: number): void {
      const dx = Math.sin(ry) * 1.5;
      const dz = Math.cos(ry) * 1.5;
      const a = getTerrainHeight(x - dx, z - dz);
      const b = getTerrainHeight(x + dx, z + dz);
      if (Math.abs(b - a) > 1.1 || Math.min(a, b) < 0.4 || sampleTerrain(x, z).pathBlend > 0.4 || sampleTerrain(x - dx, z - dz).pathBlend > 0.45 || sampleTerrain(x + dx, z + dz).pathBlend > 0.45) return;
      if (!isClearArea(x, z, 5.2) || hitsCollider(x, z, 1.2)) return;
      const r = hashInt(Math.round(x * 3), Math.round(z * 3), 88 + Math.round(k));
      pushInstance(r < 0.16 ? brokenFence : fence, x, (a + b) / 2 - 0.08, z, 1, 0.9 + r * 0.25, 1, ry, -Math.atan2(b - a, 3), 0, tint.setHex(0xffffff).multiplyScalar(0.72 + r * 0.45));
    }
    for (const [k, [n, make]] of quota.entries()) {
      for (let i = 0, made = 0; i < n * 260 && made < n; i++) {
        const x = (rnd() * 2 - 1) * 1290;
        const z = (rnd() * 2 - 1) * 1290;
        const r = rnd();
        const sm = sampleTerrain(x, z);
        if (sm.height < 5.05 || sm.height > 24 || sm.flatBlend > 0.3 || sm.pathBlend > 0.05 || salty(sm) > 0.2 || damCrest(sm, sm.height) > 0.2) continue;
        if (k < 3 && ground(sm) > 0.6) continue; // budynki stoją na skraju regionów, nie w ich środku
        if (yards.some((q) => Math.hypot(q[0] - x, q[1] - z) < q[2] + 4)) continue;
        if (make(x, z, r)) made++;
      }
    }

    // ── przy traktach: płoty, słupki, kamienie milowe, krzyże i kapliczki ──
    for (const c of TERRAIN_CORRIDORS) {
      if (c.kind === 'rail') continue;
      const sampler = makeCorridorSampler(c);
      if (sampler.total < 90) continue;
      const edge = c.halfWidth + 1.1;
      const beside = (s: number, side: number, off: number): CorridorSample | null => {
        const q = sampler.offsetAt(s, side * (edge + off));
        const h = getTerrainHeight(q.x, q.z);
        return Math.abs(h - q.h) < 1 && h > 0.5 && isClearArea(q.x, q.z, 5) && !hitsCollider(q.x, q.z, 1) && salty(sampleTerrain(q.x, q.z)) < 0.4 ? { ...q, h } : null;
      };
      for (let s = 20, k = 0; s < sampler.total - 16; s += 26, k++) {
        const q = beside(s, k % 2 ? 1 : -1, 0.5);
        if (q) pushInstance(k % 9 === 4 ? milestone : post, q.x, q.h - 0.05, q.z, 1, 1, 1, q.angle + (k % 9 === 4 ? 1.571 : 0), 0.05 - rnd() * 0.1, 0.05 - rnd() * 0.12, tint.setHex(0xffffff).multiplyScalar(0.8 + rnd() * 0.25));
      }
      for (let s = 30; s < sampler.total - 40; s += 30 + rnd() * 60) {
        const side = rnd() < 0.5 ? 1 : -1;
        const n = 5 + Math.floor(rnd() * 12);
        for (let j = 0; j < n && s < sampler.total - 20; j++, s += 3) {
          const q = beside(s, side, 1.3);
          if (q) setFence(q.x, q.z, q.angle, j);
        }
      }
      for (let s = 60 + rnd() * 60, k = 0; s < sampler.total - 40; s += 130 + rnd() * 110, k++) {
        const side = rnd() < 0.5 ? 1 : -1;
        const q = beside(s, side, 2.6);
        if (q && isClearArea(q.x, q.z, 6)) pushInstance(k % 2 ? cross : shrine, q.x, q.h - 0.05, q.z, 1.1, 1.1, 1.1, q.angle - side * 1.571, 0, (rnd() - 0.5) * 0.06, tint.setHex(0xffffff));
      }
    }
    // Stara tekturowa obręcz gór `buildHorizon()` przy r ≈ 1450 m została zastąpiona
    // prawdziwym otwartym światem 30 × 30 km (CapitalWorldBuilder + MountainZoneBuilder).
  }

  // ── DALEKI HORYZONT (LOD 2) ────────────────────────────────────────────────
  // Zgrubna rzeźba całej mapy z górami oraz wieże, kominy, maszty i wiatraki sąsiednich miejscowości.
  function buildHorizon(): void {
    const pos: number[] = [];
    const foot: number[] = [];
    const idx: number[] = [];
    const N = 96;
    const R = 1680;
    for (let j = 0; j <= N; j++) {
      for (let i = 0; i <= N; i++) {
        const x = -R + (i / N) * 2 * R;
        const z = -R + (j / N) * 2 * R;
        pos.push(x, getTerrainHeight(x, z) - 1.5, z);
        foot.push(-1);
        if (i < N && j < N) {
          const a = j * (N + 1) + i;
          if (Math.max(Math.abs(x), Math.abs(z)) > 1180 || getTerrainHeight(x + 17, z + 17) > 7) idx.push(a, a + N + 1, a + 1, a + 1, a + N + 1, a + N + 2);
        }
      }
    }
    const rnd = makeRng(4747);
    const v = new THREE.Vector3();
    const add = (g: THREE.BufferGeometry, m: THREE.Matrix4, base: number): void => {
      const first = pos.length / 3;
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p as THREE.BufferAttribute, i).applyMatrix4(m);
        pos.push(v.x, v.y, v.z);
        foot.push(Math.max(0, v.y - base));
      }
      if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(first + g.index.getX(i));
      else for (let i = 0; i < p.count; i++) idx.push(first + i);
    };
    const tube = (x: number, y0: number, h: number, rb: number, rt: number, seg = 7, z = 0): THREE.BufferGeometry => new THREE.CylinderGeometry(rt, rb, h, seg, 1, true).translate(x, y0 + h / 2, z);
    const slab = (x: number, y0: number, w: number, h: number, d: number, z = 0): THREE.BufferGeometry => new THREE.BoxGeometry(w, h, d).translate(x, y0 + h / 2, z);
    const kinds: Array<() => THREE.BufferGeometry[]> = [
      // fabryka: kominy i hale
      () => [tube(-16, 0, 104, 4.4, 2.6), tube(10, 0, 82, 3.8, 2.3), tube(28, 0, 58, 3, 2), slab(0, 0, 74, 17, 24), slab(-40, 0, 22, 27, 20), slab(46, 0, 18, 34, 18)],
      // miasteczko z kościołem
      () => [
        slab(0, 0, 11, 38, 11), new THREE.ConeGeometry(7.4, 32, 4).rotateY(0.785).translate(0, 54, 0), slab(18, 0, 28, 19, 13), new THREE.ConeGeometry(13, 11, 4).scale(1.5, 1, 0.7).rotateY(0.785).translate(18, 24, 0),
        ...Array.from({ length: 11 }, (_, i) => slab(-80 + i * 17 + rnd() * 8, -4, 10 + rnd() * 9, 11 + rnd() * 9, 10, rnd() * 24)),
      ],
      // maszt radiowy z odciągami
      () => [tube(0, 0, 148, 1.7, 1.1, 4), tube(0, 146, 16, 0.7, 0.5, 4), slab(0, 60, 5, 2.4, 5), slab(0, 112, 5, 2.4, 5), ...[-1, 1].flatMap((s) => [[112, 74], [62, 48]].map(([h, r]) => {
        const len = Math.hypot(h, r);
        return new THREE.CylinderGeometry(0.34, 0.34, len, 3, 1, true).rotateZ(s * Math.atan2(r, h)).translate((s * r) / 2, h / 2, 0);
      }))],
      // wiatraki na wzgórzu
      () => [-34, 0, 38].flatMap((x, i) => {
        const h = 21 + (i % 2) * 5;
        return [tube(x, 0, h, 5.6, 3.4, 8), new THREE.ConeGeometry(4.2, 5.4, 8).translate(x, h + 2.6, 0), ...[0, 1].map((k) => new THREE.BoxGeometry(2, 33, 0.5).rotateZ(0.5 + i * 0.4 + k * 1.571).translate(x, h, 5))];
      }),
      // elektrociepłownia: chłodnie i komin
      () => {
        const cool = (x: number): THREE.BufferGeometry => new THREE.LatheGeometry([[24, 0], [18.5, 24], [15.6, 46], [15.4, 56], [17, 72]].map(([r, y]) => new THREE.Vector2(r, y)), 14).translate(x, 0, 0);
        return [cool(-34), cool(16), tube(56, 0, 120, 4.6, 2.8), slab(84, 0, 44, 32, 24)];
      },
      // wieża ciśnień i silosy
      () => [tube(0, 0, 30, 4, 3.6, 8), tube(0, 30, 13, 7.6, 8, 10), new THREE.ConeGeometry(8.6, 7, 10).translate(0, 46.5, 0), ...[0, 1, 2, 3].map((i) => tube(26 + i * 9, 0, 28, 4.2, 4.2, 9)), slab(39, 28, 38, 5, 5)],
      // linia wysokiego napięcia
      () => [-120, -40, 40, 120].flatMap((x) => [tube(x, 0, 46, 3.4, 0.6, 4), slab(x, 30, 22, 1, 1), slab(x, 38, 15, 1, 1)]),
    ];
    const count = 34;
    const m = new THREE.Matrix4();
    for (let i = 0; i < count; i++) {
      const a = ((i + (rnd() - 0.5) * 0.5) / count) * Math.PI * 2;
      const q = Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a)));
      const r = 1385 + rnd() * 46;
      const x = (Math.cos(a) / q) * r;
      const z = (Math.sin(a) / q) * r;
      const y = getTerrainHeight(x, z);
      m.makeRotationY(-a + Math.PI / 2 + (rnd() - 0.5) * 0.8).setPosition(x, y - 4, z);
      for (const g of kinds[i % kinds.length]()) add(g, m, y);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('aFoot', new THREE.Float32BufferAttribute(foot, 1));
    geo.setIndex(idx);
    const land = new THREE.Mesh(geo, createHorizonMaterial(false));
    land.name = 'HorizonLand';
    horizonMeshes.push(land);
  }


  // ── budowa regionów ─────────────────────────────────────────────────────────
  buildStary();
  buildTown();
  buildMetro();
  buildCpnAndGarage();
  buildArchipelago();
  buildPrison();
  buildStation();
  buildSaltMine();
  buildBargeyard();
  buildRiverbed();
  buildTunnel();
  buildSanatorium();
  buildDam();
  buildDrownedForest();
  buildCemetery();
  buildFishingVillage();
  buildRadarBase();
  buildScatter();
  buildOuterScatter();
  buildCathedral();
  buildMirrorTown();
  buildBunker04();
  buildKrakusBridge();
  buildTimeDesert();
  buildFarScatter();
  buildWilds();

  // ═══════════════════════════════════════════════════════════════════════════
  //  FINALIZACJA: WYPIEK BRYŁ, INSTANCJE, PRZEWODY, DYM
  // ═══════════════════════════════════════════════════════════════════════════
  {
    const bPos = new THREE.Vector3();
    const bQuat = new THREE.Quaternion();
    const bScale = new THREE.Vector3();
    const bMat = new THREE.Matrix4();
    const bOne = new THREE.Vector3(1, 1, 1);
    /** Bryły po wypieku, poświaty i ruchome drobiazgi: każdy z własnym zasięgiem widzenia. */
    const collectFar = (): void => {
      const owned = new Set<THREE.Object3D>([...artMarkers.map((m) => m.obj), ...beams.map((b) => b.obj), playerGroup]);
      root.updateMatrixWorld(true);
      const visit = (o: THREE.Object3D): void => {
        if (owned.has(o)) return;
        const add = (far: number): void => {
          bPos.setFromMatrixPosition(o.matrixWorld);
          farChunks.push({ mesh: o, x: bPos.x, z: bPos.z, far, rad: 0, tall: bPos.y > 24 });
        };
        if ((o as THREE.Sprite).isSprite) add(o.scale.x >= 4 ? 900 : 380);
        else if (o.userData.dynamic) add(320);
        else if (o.userData.keep) {
          const s = (o as THREE.Mesh).geometry.boundingSphere!;
          bPos.copy(s.center).applyMatrix4(o.matrixWorld);
          farChunks.push({ mesh: o, x: bPos.x, z: bPos.z, far: Infinity, rad: s.radius, tall: s.center.y + s.radius * 0.6 > 34, piece: o.userData.piece as number | undefined });
        } else for (const c of o.children) visit(c);
      };
      visit(root);
    };
    const bakeList = (list: InstanceList, geo: THREE.BufferGeometry, mat: THREE.Material, o: BakeOpts = {}): void => {
      list.matrices.forEach((m, i) => {
        m.decompose(bPos, bQuat, bScale);
        baker.add(root, geo, mat, bMat.compose(bPos, bQuat, bOne), bScale, { ...o, tint: list.colors ? list.colors[i] : o.tint });
      });
    };
    bakeList(inst.fencePost, UNIT_BOX, mats.woodDark, { soft: true });
    bakeList(inst.fenceRail, UNIT_BOX, mats.woodDark, { cast: false, soft: true });
    bakeList(inst.bridgePlank, UNIT_BOX, mats.woodPale, { cast: false, solid: 'water' });
    bakeList(inst.bridgePost, UNIT_BOX, mats.woodDark);
    bakeList(inst.pole, UNIT_CYL6, mats.woodDark);
    bakeList(inst.crossarm, UNIT_BOX, mats.woodDark, { cast: false });
    bakeList(inst.railSteel, UNIT_BOX, mats.rustDark, { cast: false, solid: false });
    bakeList(inst.sleeper, UNIT_BOX, mats.woodDark, { cast: false, plain: true });
    bakeList(inst.mooring, UNIT_CYL6, mats.woodDark);
    baker.collect(root);
    baker.flush();

    // nic nie zarasta drzwi: ani nowe nasadzenia, ani wcześniejsze regionów
    const atDoor = (m: THREE.Matrix4): boolean => doorways.some((d) => Math.hypot(d.x - m.elements[12], d.z - m.elements[14]) < DOOR_CLEAR);
    const inYard = (m: THREE.Matrix4): boolean => {
      const x = m.elements[12], z = m.elements[14];
      for (const q of yards) if ((q[0] - x) * (q[0] - x) + (q[1] - z) * (q[1] - z) < q[2] * q[2]) return true;
      return false;
    };
    const prune = (list: InstanceList, drop: (m: THREE.Matrix4) => boolean): void => {
      const keep = list.matrices.map((m) => !drop(m));
      list.matrices = list.matrices.filter((_, i) => keep[i]);
      if (list.colors) list.colors = list.colors.filter((_, i) => keep[i]);
    };
    for (const b of flora) prune(b.list, (m) => atDoor(m) || inYard(m));
    for (const k of kits) prune(k.list, atDoor);

    // rekwizyty instancjonowane: każda część osobno
    for (const k of kits) {
      const parts = k.geo.userData.parts as KitPart[];
      for (const m of k.list.matrices) for (const [geo] of parts) solids.add(geo, m);
    }
    // głazy, kryształy i kłody, jeśli wystają ponad pół metra; trawa, trzcina i krzaki nie zatrzymują
    const lump = (list: InstanceList, long: boolean): void => {
      const geo = flora.find((b) => b.list === list)!.geo;
      geo.computeBoundingBox();
      const bb = geo.boundingBox!;
      for (const m of list.matrices) {
        m.decompose(bPos, bQuat, bScale);
        const ground = getTerrainHeight(bPos.x, bPos.z);
        const top = bPos.y + bb.max.y * bScale.y;
        if (top - ground < 0.5) continue;
        let mask = bPos.y + bb.min.y * bScale.y < ground + 1.8 ? GROUND : 0;
        for (const b of waterBands) if (b.floor(bPos.x, bPos.z) !== null && top > b.level! - 0.4 && bPos.y < b.level! + 1.2) mask |= b.mask;
        if (!mask) continue;
        const hx = ((bb.max.x - bb.min.x) / 2) * bScale.x;
        const hz = ((bb.max.z - bb.min.z) / 2) * bScale.z;
        if (long) {
          const e = m.elements;
          const n = Math.hypot(e[0], e[2]) || 1;
          collision.addBox(bPos.x, bPos.z, e[0] / n, e[2] / n, hx * 0.9, hz * 0.8, mask);
        } else collision.addCircle(bPos.x, bPos.z, (hx + hz) * 0.4, mask);
      }
    };
    for (const l of [...rockLists, smallRocks, ...crystalLists, ...uprooted]) lump(l, false);
    lump(logList, true);

    // LOD 1 i LOD 2 drzew
    const standing = treeSites.filter((t) => !atDoor(t.m) && !inYard(t.m));
    // pnie drzew (kolejność jak w `enum Tree`)
    const trunk = [0.3, 0.3, 0.22, 0.4, 0.28, 0.25];
    for (const t of standing) {
      t.m.decompose(bPos, bQuat, bScale);
      let mask = GROUND;
      for (const b of waterBands) if (b.floor(bPos.x, bPos.z) !== null) mask |= b.mask;
      collision.addCircle(bPos.x, bPos.z, clamp(trunk[t.kind] * bScale.x, 0.18, 0.45), mask);
    }
    const blockMat = withLod(applyAtmosphere(new THREE.MeshLambertMaterial({ vertexColors: true }), {}), LOD_NEAR, LOD_MID, true);
    for (const kind of [Tree.Spruce, Tree.Pine, Tree.Birch, Tree.Willow, Tree.Poplar, Tree.Dead]) {
      const mine = standing.filter((t) => t.kind === kind);
      for (const im of buildChunks({ matrices: mine.map((t) => t.m), colors: mine.map((t) => t.tint) }, makeTreeLod1(kind), blockMat, false, TREE_CELL)) {
        im.name = 'TreesLod1';
        im.receiveShadow = false;
        root.add(im);
        im.computeBoundingSphere();
        const s = im.boundingSphere!;
        farChunks.push({ mesh: im, x: s.center.x, z: s.center.z, far: LOD_MID * 1.06 + 16, rad: s.radius, tall: false, near: LOD_NEAR * 0.94 - 16 });
      }
    }
    for (const t of standing) {
      t.m.decompose(bPos, bQuat, bScale);
      horizonTrees.push({ x: bPos.x, y: bPos.y, z: bPos.z, h: t.h * bScale.y, w: t.w * bScale.x, round: [0, 0.75, 0.8, 1, 0.5, 0.2][t.kind] });
    }
    horizonMeshes.push(new THREE.Mesh(horizonTreeGeometry(horizonTrees), createHorizonMaterial(true)));
    for (const m of horizonMeshes) {
      m.frustumCulled = false;
      m.matrixAutoUpdate = false;
      m.renderOrder = 1; // po wodzie i niebie
      root.add(m);
    }
    for (const k of kits) {
      for (const im of buildChunks(k.list, k.geo, k.mat, k.cast, 350)) {
        im.name = 'FieldProps';
        root.add(im);
        im.computeBoundingSphere();
        farChunks.push({ mesh: im, x: im.boundingSphere!.center.x, z: im.boundingSphere!.center.z, far: k.far, rad: im.boundingSphere!.radius, tall: false });
      }
    }

    for (const b of flora) {
      let top = 0;
      for (const m of b.list.matrices) top = Math.max(top, m.getMaxScaleOnAxis());
      const piece = pieceSize(b.geo, bScale.setScalar(top));
      for (const im of buildChunks(b.list, b.geo, b.mat, b.cast, b.tree ? TREE_CELL : INST_CELL)) {
        root.add(im);
        im.computeBoundingSphere();
        farChunks.push({ mesh: im, x: im.boundingSphere!.center.x, z: im.boundingSphere!.center.z, far: b.far > 0 ? b.far : Infinity, rad: im.boundingSphere!.radius, tall: im.boundingSphere!.center.y > 26, trim: b.tree ? LOD_NEAR * 1.06 + 45 : undefined, piece });
      }
    }

    // stare AABB zostają tylko tam, gdzie dają coś, czego nie widać w geometrii
    for (const c of colliders) {
      if (c.kit) continue;
      let all = 0;
      let covered = 0;
      for (let x = c.minX + 0.25; x < c.maxX; x += 0.5) {
        for (let z = c.minZ + 0.25; z < c.maxZ; z += 0.5) {
          all++;
          if (collision.overlaps(x, z, 0.3, GROUND)) covered++;
        }
      }
      if (all === 0 || covered < all * 0.85) collision.addAabb(c.minX, c.maxX, c.minZ, c.maxZ, GROUND);
    }
    collision.prune();

    collectFar();
    for (const m of [...floatingLampMeshes, floatingHalos, skyWater]) if (m) farChunks.push({ mesh: m, x: MIRROR_SQUARE.x, z: MIRROR_SQUARE.z, far: 460, rad: 0, tall: false });

    // poświata okien na tynku i na ziemi
    const spill = (opacity: number): THREE.MeshBasicMaterial =>
      applyAtmosphere(
        new THREE.MeshBasicMaterial({ map: tex.glow, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
        { additive: true },
      );
    for (const [list, opacity] of [[wallGlow, 0.2], [groundGlow, 0.17]] as const) {
      for (const im of buildChunks(list, UNIT_PLANE, spill(opacity), false)) {
        im.receiveShadow = false;
        im.renderOrder = 1;
        root.add(im);
        im.computeBoundingSphere();
        farChunks.push({ mesh: im, x: im.boundingSphere!.center.x, z: im.boundingSphere!.center.z, far: 260, rad: im.boundingSphere!.radius, tall: false });
      }
    }

    if (wirePts.length > 0) {
      const wireGeo = new THREE.BufferGeometry();
      wireGeo.setAttribute('position', new THREE.Float32BufferAttribute(wirePts, 3));
      const wires = new THREE.LineSegments(wireGeo, applyAtmosphere(new THREE.LineBasicMaterial({ color: 0x26241f, transparent: true, opacity: 0.82 }), {}));
      wires.frustumCulled = false;
      wires.name = 'TelegraphWires';
      root.add(wires);
    }

    if (smokeSources.length > 0) {
      const smoke = new THREE.Mesh(createSmokeGeometry(smokeSources), createSmokeMaterial(tex.smoke));
      smoke.name = 'ChimneySmoke';
      smoke.frustumCulled = false;
      smoke.renderOrder = 3;
      root.add(smoke);
    }

    // trzy efekty atmosferyczne, każdy jednym draw callem; dalekie instancje odrzuca vertex shader
    const effect = (name: string, geo: THREE.BufferGeometry, mat: THREE.Material, order: number): void => {
      const m = new THREE.Mesh(geo, mat);
      m.name = name;
      m.frustumCulled = false;
      m.renderOrder = order;
      root.add(m);
    };
    const mist = createGroundMistMaterial({
      surface: (x, z) => { const h = getTerrainHeight(x, z); return x < SEA_ZONE_X ? Math.max(h, SEA_Y) : inMassif(x, z) ? Math.max(h, lakeAt(x, z, 2)?.y ?? h) : Math.max(h, openWater(x, z)); },
      atReservoir: (x, z) => Math.max(Math.abs(x), Math.abs(z)) < WORLD_HALF_SIZE,
    });
    effect('GroundMist', createGroundMistGeometry(), mist.material, 2);
    root.children[root.children.length - 1].onBeforeRender = (_r, _s, camera) => mist.follow(camera.matrixWorld.elements[12], camera.matrixWorld.elements[14]);
    if (lampCones.length > 0) effect('LampCones', createLampConeGeometry(lampCones), createLampConeMaterial(), 3);
    if (godRays.length > 0) effect('GodRays', createGodRaysGeometry(godRays), createGodRaysMaterial(), 4);
  }
  for (let i = 0; i < LIGHT_POOL; i++) {
    const light = new THREE.PointLight(0xffb066, 0, 20, 2);
    root.add(light);
    lightSlots.push({ light, anchor: null, fade: 0 });
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  ANIMACJE (update)
  // ═══════════════════════════════════════════════════════════════════════════
  const motesPixelRatio = typeof window !== 'undefined' ? Math.min(1.75, window.devicePixelRatio || 1) : 1;
  const playerState = { prevX: PLAYER_SPAWN.x, prevZ: PLAYER_SPAWN.z, speed: 0, bob: 0, swing: 0, swingVel: 0, side: 0, sideVel: 0 };
  const farFrom = new THREE.Vector2(1e6, 1e6);
  /** Najdalszy zasięg rysowania nizin; dalej widać tylko szczyty i niebo. */
  const VIEW_RANGE = Math.min(640, 1.6 / FOG_DENSITY);
  let culledAt = 0;
  const lampEuler = new THREE.Euler();
  const lampMatrix = new THREE.Matrix4();
  const cOffLamp = new THREE.Color(0x6b4a2a);
  const cOnLamp = new THREE.Color(0xc8a258);
  const eOffLamp = new THREE.Color(0x7a3d16);
  const eOnLamp = new THREE.Color(0x9fe07a);
  const hOffLamp = new THREE.Color(0xffb56a);
  const hOnLamp = new THREE.Color(0xa8e48c);
  const echoBoostColor = new THREE.Color(0xdff3c2);
  const echoBaseColor = new THREE.Color(0x9cc991);

  const highwayZone = buildHighwayZone(collision);
  root.add(highwayZone.group);
  const mountainZone = buildMountainZone(collision);
  root.add(mountainZone.group);
  const capitalWorld = buildCapitalWorld(collision);
  root.add(capitalWorld.group);
  const wildlands = buildWildlands(collision);
  root.add(wildlands.group);
  root.add(treeKit().near);
  const massif = buildMassif(collision);
  root.add(massif.group);

  // Panoramiczna płaszczyzna dalekiego województwa (34 × 34 km, 1 draw call) — daje widoki 360° ze szczytu Góry Solnej 1035 m aż po horyzont
  {
    const segs = 68;
    const span = 34000;
    const pGeo = new THREE.PlaneGeometry(span, span, segs, segs);
    pGeo.rotateX(-Math.PI / 2);
    const pos = pGeo.attributes.position as THREE.BufferAttribute;
    const cols = new Float32Array(pos.count * 3);
    const cTmp = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vz = pos.getZ(i);
      const inValley = Math.abs(vx) < 1460 && Math.abs(vz) < 1460;
      const inCity = vx > 1500 && vx < 11500 && vz > -7500 && vz < 2500;
      const inFarm = vx > -4500 && vx < 15000 && vz > 2600 && vz < 13000;
      // wzgórza za granicą mapy rosną od krawędzi, tak samo w narożnikach (liczone od środka miały tam 1000 m)
      const rim = Math.max(0, (2200 + clamp(Math.max(Math.abs(vx), Math.abs(vz)) - 15000, -2200, 2000)) / 4200);
      const hill =
        rim > 0
          ? rim * rim * (260 + 180 * Math.sin(vx * 0.00055) * Math.cos(vz * 0.00048) + 95 * Math.sin((vx + vz) * 0.0011))
          : 0;
      // lekko poniżej aktywnych chunków (11.2 m), żeby nigdy nie było z-fightingu
      // nad morzem panorama chowa się pod taflę (tam rysuje SeaBuilder)
      // w narożniku masywu panorama leży płasko pod nim (inaczej jej pagórki przebijałyby doliny)
      // w granicach mapy grunt rysują kafle i daleki plan, a jest tam niżej położony kraj: płaszczyzna
      // na 7,4 m zalewała doliny rzek ciemną taflą, więc schodzi głęboko pod teren
      const onMap = Math.abs(vx) < 14600 && Math.abs(vz) < 14600;
      const vy = onMap ? -60 : vx > 7800 && vz < -8600 && vx < 15100 && vz > -15100 ? -18 : inValley || vx < -10900 ? -18 : vx < -10400 ? 4 : 7.4 + hill;
      pos.setY(i, vy);
      if (inCity) cTmp.setHex(0x6c6b66);
      else if (inFarm) cTmp.setHex(0x9a8c4a);
      else if (rim > 0.25) cTmp.setHex(0x4b5c58);
      else cTmp.setHex(0x3a4d36);
      cols[i * 3] = cTmp.r;
      cols[i * 3 + 1] = cTmp.g;
      cols[i * 3 + 2] = cTmp.b;
    }
    pGeo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    pGeo.computeVertexNormals();
    const pMat = applyAtmosphere(
      new THREE.MeshLambertMaterial({ vertexColors: true, fog: true }),
    );
    const panoramaMesh = new THREE.Mesh(pGeo, pMat);
    panoramaMesh.name = 'ProvincePanoramaHorizon';
    panoramaMesh.frustumCulled = false;
    root.add(panoramaMesh);
  }

  /** Zamach łomem, strzał albo uniesiona latarnia, nałożone na chód. */
  const armRestZ = rig.rig.armL.rotation.z;
  function poseAttack(attack?: PlayerAttack): void {
    rig.rig.armL.rotation.z = armRestZ;
    const age = attack?.age ?? Infinity;
    for (const [id, w] of heldWeapons) w.visible = attack?.weapon === id && age < 2.2;
    if (!attack || age > 2.2) return;
    const { armL, elbowL, torso, body } = rig.rig;
    const ease = (a: number, b: number): number => { const k = clamp((age - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
    // gotowość gaśnie w ostatniej pół sekundzie
    const ready = 1 - ease(1.7, 2.2);
    const to = (from: number, target: number): number => from + (target - from) * ready;
    if (attack.weapon === 'lom') {
      const strike = ease(0.02, 0.18), back = ease(0.26, 0.55);
      armL.rotation.x = to(armL.rotation.x, -2.6 + 2.0 * strike - 0.75 * back);
      armL.rotation.z = to(armL.rotation.z, 0.5 - 0.95 * strike + 0.6 * back);
      elbowL.rotation.x = to(elbowL.rotation.x, -0.9 + 0.8 * strike - 1.3 * back);
      torso.rotation.y += (-0.45 + 0.95 * strike - 0.5 * back) * -ready * (1 - back * 0.6);
      body.rotation.x += 0.16 * strike * (1 - back);
    } else if (attack.weapon === 'lampa_blysk') {
      const k = ease(0, 0.1) * (1 - ease(0.35, 0.8));
      body.rotation.x -= 0.14 * k;
      torso.rotation.y += 0.3 * k;
      armL.rotation.x = armL.rotation.x + (-1.9 - armL.rotation.x) * k; // dłoń osłania oczy
      elbowL.rotation.x = elbowL.rotation.x + (-1.7 - elbowL.rotation.x) * k;
    } else {
      const kick = Math.exp(-age * 9) * Math.min(1, age * 40);
      armL.rotation.x = to(armL.rotation.x, -1.5 - 0.42 * kick);
      armL.rotation.z = to(armL.rotation.z, -0.12);
      elbowL.rotation.x = to(elbowL.rotation.x, -0.08 - 0.35 * kick);
      torso.rotation.y += -0.28 * ready;
      body.rotation.x -= 0.07 * kick;
    }
  }

  function update(p: {
    elapsed: number;
    dt: number;
    waterHeight: number;
    playerX: number;
    playerZ: number;
    sonarOrigin: THREE.Vector3;
    sonarRadius: number;
    sonarAlpha: number;
    collectedArtifacts: Set<string>;
    heardEchoes: Set<string>;
    activatedSluices: Set<string>;
    attack?: PlayerAttack;
  }): void {
    const dt = clamp(p.dt, 0, 0.1);
    const t = p.elapsed;
    const groundY = getTerrainHeight(p.playerX, p.playerZ);

    // woda
    // spoza doliny (Góra Solna, samolot, wzgórza) widać całe rozlewisko: siatka staje wtedy nad doliną
    // i rozciąga się na nią, zamiast sięgać 800 m od gracza i zostawiać suche dno
    const overlook = Math.max(Math.abs(p.playerX), Math.abs(p.playerZ)) > 1440;
    if (overlook) waterMesh.position.set(0, p.waterHeight, 0);
    else waterMesh.position.set(Math.round(p.playerX / WATER_STEP) * WATER_STEP, p.waterHeight, Math.round(p.playerZ / WATER_STEP) * WATER_STEP);
    const spread = overlook ? 2860 / (WATER_STEP * 200) : 1;
    waterMesh.scale.set(spread, 1, spread);
    waterMesh.visible = p.playerX > -9000; // nad morzem tafla rzeki przeświecałaby pod falami
    const wu = waterMaterial.uniforms;
    wu.uTime.value = t;
    wu.uWaterLevel.value = p.waterHeight;
    wu.uSonarOrigin.value.copy(p.sonarOrigin);
    wu.uSonarRadius.value = p.sonarRadius;
    wu.uSonarAlpha.value = p.sonarAlpha;
    ATMOSPHERE.uAtTime.value = t;
    ATMOSPHERE.uAtWater.value = p.waterHeight;
    ATMOSPHERE.uAtFocus.value.set(p.playerX, Math.max(groundY, p.waterHeight - WADE_DEPTH), p.playerZ);
    ATMOSPHERE.uAtSonar.value.set(p.sonarOrigin.x, p.sonarOrigin.z, p.sonarRadius, p.sonarAlpha);

    // niebo, cząsteczki (słońce i niebo półsferyczne należą do Engine)
    skyMesh.position.set(p.playerX, groundY + 2, p.playerZ);
    skyMaterial.uniforms.uTime.value = t;
    motesMaterial.uniforms.uTime.value = t;
    motesMaterial.uniforms.uCameraPos.value.set(p.playerX, groundY + 6.5, p.playerZ);
    motesMaterial.uniforms.uPixelRatio.value = motesPixelRatio;

    // pierścień sonaru
    if (p.sonarAlpha > 0.004 && p.sonarRadius > 0.4) {
      sonarRingMesh.visible = true;
      const ox = p.sonarOrigin.x;
      const oz = p.sonarOrigin.z;
      const ringY = Math.max(p.waterHeight, getTerrainHeight(ox, oz), p.sonarOrigin.y) + 0.24;
      sonarRingMesh.position.set(ox, ringY, oz);
      sonarRingMesh.scale.set(p.sonarRadius, p.sonarRadius, 1);
      const su = sonarRingMaterial.uniforms;
      su.uTime.value = t;
      su.uRadius.value = p.sonarRadius;
      su.uOpacity.value = clamp(p.sonarAlpha * 0.95, 0, 1);
      su.uProgress.value = clamp(p.sonarRadius / 75, 0, 1);
    } else {
      sonarRingMesh.visible = false;
    }

    // gracz — pozycja, kołysanie, latarnia
    playerGroup.position.set(p.playerX, groundY, p.playerZ);
    const vx = p.playerX - playerState.prevX;
    const vz = p.playerZ - playerState.prevZ;
    const instSpeed = dt > 0.0001 ? Math.hypot(vx, vz) / dt : 0;
    playerState.prevX = p.playerX;
    playerState.prevZ = p.playerZ;
    const prevSpeed = playerState.speed;
    playerState.speed += (Math.min(instSpeed, 18) - playerState.speed) * Math.min(1, dt * 8);
    const sp = playerState.speed;
    // głębiej niż da się brodzić = gracz stoi w łodzi, więc nie przebiera nogami
    // nad morzem (x < -9000) pływanie obsługuje silnik, a na molo nogi mają chodzić
    const aboard = p.playerX > -9000 && p.waterHeight - groundY > WADE_DEPTH + 0.3;
    const moveAmt = aboard ? 0 : clamp(sp / 4.2, 0, 1);
    const strideRad = playerStride(sp);
    if (sp > 0.12 && !aboard) playerState.bob += playerPhaseStep(sp, dt, rig.rig.legLength);
    const step = playerState.bob;
    playerVisual.position.y = 0;
    playerVisual.rotation.z = 0;
    playerVisual.rotation.x = 0.04 * clamp((sp - 10) / 8, 0, 1);
    animatePersonWalk(rig.rig, step, moveAmt, strideRad, t, { holdRightArm: true });
    poseAttack(p.attack);
    cloakMove.value += (0.1 + moveAmt * 0.9 - cloakMove.value) * Math.min(1, dt * 5);
    // NPC fabularni: spokojny oddech + LOD > 60 m
    for (let i = 0; i < npcRigs.length; i++) {
      const n = npcRigs[i];
      const dSq = (n.x - p.playerX) ** 2 + (n.z - p.playerZ) ** 2;
      updatePersonLod(n.rig, dSq);
      if (!n.rig.isFar) animatePersonIdle(n.rig, t, n.phase, 0.025);
    }
    // latarnia jako tłumione wahadło pobudzane krokiem i zmianą tempa
    const kick = dt > 0.0001 ? clamp((sp - prevSpeed) / dt, -40, 40) : 0;
    playerState.swingVel += (-52 * playerState.swing - 3.2 * playerState.swingVel + kick * 0.55 + Math.sin(step * 2) * 7 * moveAmt) * dt;
    playerState.swing = clamp(playerState.swing + playerState.swingVel * dt, -0.7, 0.7);
    playerState.sideVel += (-46 * playerState.side - 3.0 * playerState.sideVel + Math.sin(step) * 6 * moveAmt + Math.sin(t * 0.9) * 0.5) * dt;
    playerState.side = clamp(playerState.side + playerState.sideVel * dt, -0.5, 0.5);
    lanternG.rotation.set(playerState.swing - playerVisual.rotation.x, 0, playerState.side);
    const wading = p.waterHeight - groundY > 0.05;
    const fl = 0.86 + 0.1 * Math.sin(t * 11.3) + 0.05 * Math.sin(t * 23.7 + 1.3) + 0.04 * Math.sin(t * 5.1 + 0.4);
    playerLanternLight.intensity = 19 * fl;
    lanternHaloMat.opacity = clamp(0.5 + 0.1 * Math.sin(t * 9.1) + (wading ? 0.08 : 0), 0, 1);

    // pula świateł: zawsze te same lampy, przenoszone do najbliższych źródeł
    for (const a of lightAnchors) a.rank = (a.x - p.playerX) ** 2 + (a.z - p.playerZ) ** 2;
    lightAnchors.sort((a, b) => a.rank - b.rank);
    for (const slot of lightSlots) {
      const wanted = slot.anchor !== null && lightAnchors.indexOf(slot.anchor) < LIGHT_POOL && slot.anchor.rank < 6400;
      slot.fade = clamp(slot.fade + (wanted ? dt : -dt) * 2.5, 0, 1);
      if (!wanted && slot.fade <= 0) {
        slot.anchor = null;
        for (let i = 0; i < LIGHT_POOL && i < lightAnchors.length; i++) {
          const a = lightAnchors[i];
          if (a.rank >= 6400 || lightSlots.some((o) => o.anchor === a)) continue;
          slot.anchor = a;
          slot.light.position.set(a.x, a.y, a.z);
          slot.light.color.copy(a.color);
          slot.light.distance = a.distance;
          break;
        }
      }
      slot.light.intensity = slot.anchor ? slot.anchor.intensity * slot.fade * (0.95 + 0.05 * Math.sin(t * 7.3 + slot.anchor.x)) : 0;
    }
    // zasięg widzenia wynika z gęstości mgły: w gęstej mgle świat rysuje się tylko w najbliższej okolicy
    const range = clamp(1.65 / Math.max(ATMOSPHERE.uAtDensity.value, 1e-4), 300, VIEW_RANGE);
    ATMOSPHERE.uAtRange.value += (range - ATMOSPHERE.uAtRange.value) * Math.min(1, dt * 1.5);
    const seen = ATMOSPHERE.uAtRange.value;
    if (Math.hypot(farFrom.x - p.playerX, farFrom.y - p.playerZ) > 5 || Math.abs(culledAt - seen) > 12) {
      farFrom.set(p.playerX, p.playerZ);
      culledAt = seen;
      const highBoost = getTerrainHeight(p.playerX, p.playerZ) > 120 ? 5200 : 0;
      const reach = Math.max(seen + 16, highBoost); // kamera stoi za graczem; ze szczytu widać całą dolinę
      for (const c of farChunks) {
        const d = Math.hypot(c.x - p.playerX, c.z - p.playerZ);
        c.mesh.visible = c.near === undefined ? d - c.rad < Math.min(c.far, c.tall ? reach * 1.5 : reach) : d - c.rad < c.far && d + c.rad > c.near;
        if (c.piece !== undefined && d - c.rad > Math.max(PIECE_MIN, c.piece * PIECE_REACH)) c.mesh.visible = false;
        // 45 m zapasu: przejście LOD liczy się od kamery, a ta stoi za graczem i zdąży się ruszyć do następnego przeliczenia
        if (c.trim !== undefined && c.mesh.visible) {
          if (d + c.rad < c.trim) (c.mesh as THREE.InstancedMesh).count = (c.mesh as THREE.InstancedMesh).instanceMatrix.count;
          else drawNearest(c.mesh as THREE.InstancedMesh, p.playerX, p.playerZ, c.trim);
        }
      }
      // w gęstej mgle nie widać ani średniego, ani dalekiego planu
      for (const m of horizonMeshes) m.visible = ATMOSPHERE.uAtDensity.value < 0.0056;
      const gapTo = (q: TerrainTile): number => Math.hypot(
        Number.isNaN(q.minX) ? 0 : Math.max(q.minX - p.playerX, 0, p.playerX - q.minX - TILE_SIZE),
        Number.isNaN(q.minZ) ? 0 : Math.max(q.minZ - p.playerZ, 0, p.playerZ - q.minZ - TILE_SIZE),
      );
      // dalej niż 330 m kafel i tak ma najdalszy poziom, więc podmiana czterech na cztery na jedną bryłę jest niewidoczna
      const outside = ATMOSPHERE.uAtOpen.value > 0.3;
      // stoki widać przez mgłę ponad dwa razy dalej niż niziny (`clearHill` w atmosAmount)
      const horizon = Math.min(9000, 5 / ATMOSPHERE.uAtDensity.value);
      const merged = new Set<TerrainTile>();
      for (const g of terrainFar) {
        const d = Math.min(...g.tiles.map(gapTo));
        g.mesh.visible = d > 340 && d < (outside || g.high ? Math.max(horizon, reach) : reach);
        if (d > 340) for (const q of g.tiles) merged.add(q);
      }
      for (const q of terrainTiles) {
        const d = gapTo(q);
        q.mesh.visible = !merged.has(q) && d < (q.high ? Math.max(horizon, reach) : reach);
        if (q.lod < 0) continue;
        const lod = d > 330 ? 2 : d > 130 ? 1 : 0;
        if (lod !== q.lod) {
          q.lod = lod;
          q.mesh.geometry.setIndex((q.lods ?? tileLods)[lod]);
        }
      }
    }
    for (const h of clockHands) h.obj.rotation.z = h.base - t * h.speed;
    highwayZone.update(t);
    mountainZone.update(t);
    capitalWorld.update(t, p.playerX, p.playerZ);
    treeKit().roam(p.playerX, p.playerZ);
    wildlands.update(t, p.playerX, p.playerZ);

    // lustrzane miasto: latarnie powoli wznoszą się i opadają, tafla nieba faluje
    if (Math.hypot(p.playerX - MIRROR_SQUARE.x, p.playerZ - MIRROR_SQUARE.z) < 460) {
      const halo = floatingHalos!.geometry.attributes.position as THREE.BufferAttribute;
      floatingLamps.forEach((l, i) => {
        const y = l.y + l.lift + Math.sin(t * 0.32 + l.phase) * l.lift * 0.42 + Math.sin(t * 0.9 + l.phase * 2) * 0.12;
        lampEuler.set(Math.sin(t * 0.41 + l.phase) * 0.1, l.ry + t * 0.05, Math.cos(t * 0.37 + l.phase * 1.3) * 0.1);
        lampMatrix.makeRotationFromEuler(lampEuler).setPosition(l.x, y, l.z);
        for (const im of floatingLampMeshes) im.setMatrixAt(i, lampMatrix);
        halo.setXYZ(i, l.x, y + 4.2, l.z);
      });
      halo.needsUpdate = true;
      for (const im of floatingLampMeshes) im.instanceMatrix.needsUpdate = true;
      skyWater!.rotation.z = t * 0.006;
      skyWater!.scale.setScalar(1 + Math.sin(t * 0.21) * 0.012);
    }

    // migotanie świateł
    for (const f of flickers) {
      f.mat.opacity = clamp(f.base + f.amp * (Math.sin(t * f.speed + f.phase) * 0.7 + Math.sin(t * f.speed * 2.3 + f.phase * 1.7) * 0.3), 0, 1);
    }

    // artefakty
    for (const m of artMarkers) {
      const collected = p.collectedArtifacts.has(m.id);
      m.obj.visible = !collected;
      if (collected) continue;
      const d = Math.hypot(m.x - p.sonarOrigin.x, m.z - p.sonarOrigin.z);
      const wave = p.sonarAlpha > 0.01 ? p.sonarAlpha * Math.exp(-((d - p.sonarRadius) * (d - p.sonarRadius)) / 64) : 0;
      m.boost = Math.max(m.boost * Math.exp(-dt * 1.8), wave);
      m.haloMat.opacity = clamp(0.5 + 0.14 * Math.sin(t * 2.1 + m.phase) + m.boost * 0.5, 0, 1);
      const sc = 2.0 + 0.25 * Math.sin(t * 2.1 + m.phase) + m.boost * 1.6;
      m.halo.scale.set(sc, sc, 1);
      m.obj.position.y = 0.3 + Math.sin(t * 1.4 + m.phase) * 0.035;
      m.obj.rotation.y = Math.sin(t * 0.5 + m.phase) * 0.22;
    }

    // echa pamięci
    for (const m of echoMarkers) {
      const heard = p.heardEchoes.has(m.id);
      const d = Math.hypot(m.x - p.sonarOrigin.x, m.z - p.sonarOrigin.z);
      const wave = p.sonarAlpha > 0.01 ? p.sonarAlpha * Math.exp(-((d - p.sonarRadius) * (d - p.sonarRadius)) / 81) : 0;
      m.boost = Math.max(m.boost * Math.exp(-dt * 1.35), wave);
      const b = clamp(m.boost, 0, 1);
      const base = heard ? 0.07 : 0.3 + 0.08 * Math.sin(t * 1.8 + m.phase);
      m.haloMat.opacity = clamp(base + b * 0.75, 0, 1);
      const sc = (heard ? 1.5 : 2.2) + 0.2 * Math.sin(t * 1.8 + m.phase) + b * 1.8;
      m.halo.scale.set(sc, sc, 1);
      m.wispMat.opacity = clamp((heard ? 0.03 : 0.13) + b * 0.42, 0, 1);
      m.wisp.scale.set(0.9 + b * 0.9, 3.4 + b * 1.7, 1);
      m.chime.rotation.z = Math.sin(t * 1.5 + m.phase) * (0.16 + b * 0.32);
      m.wispMat.color.copy(echoBaseColor).lerp(echoBoostColor, b);
      m.haloMat.color.copy(echoBaseColor).lerp(echoBoostColor, b);
    }

    // śluzy
    for (const m of sluiceMarkers) {
      const target = p.activatedSluices.has(m.id) ? 1 : 0;
      m.activeBlend += (target - m.activeBlend) * Math.min(1, dt * 1.5);
      const b = m.activeBlend;
      m.spin += dt * (0.12 * b + 1.3 * b * b);
      m.wheel.rotation.z = m.spin;
      m.lampMat.color.lerpColors(cOffLamp, cOnLamp, b);
      m.lampMat.emissive.lerpColors(eOffLamp, eOnLamp, b);
      m.lampMat.emissiveIntensity = 0.75 + b * 1.15 + 0.14 * Math.sin(t * 3.1 + m.spin);
      m.haloMat.opacity = clamp(0.46 + b * 0.3 + 0.07 * Math.sin(t * 2.6 + m.spin), 0, 1);
      m.haloMat.color.lerpColors(hOffLamp, hOnLamp, b);
    }

    // pływające łodzie
    for (const f of floats) {
      const gy = getTerrainHeight(f.x, f.z);
      f.obj.position.y = Math.max(p.waterHeight + 0.03, gy + 0.04) + Math.sin(t * 1.15 + f.phase) * 0.035;
      f.obj.rotation.z = Math.sin(t * 0.9 + f.phase * 1.3) * f.rock;
      f.obj.rotation.x = Math.sin(t * 0.7 + f.phase * 0.7) * f.rock * 0.6;
    }

    // NPC — oddech / kołysanie
    for (const s of sways) {
      s.obj.position.y = s.baseY + Math.sin(t * 1.05 + s.phase) * 0.022;
      s.obj.rotation.z = Math.sin(t * 0.62 + s.phase) * 0.016;
    }

    for (const m of npcMarks) {
      m.obj.position.y = NPC_MARK_Y + Math.sin(t * 1.6 + m.phase) * 0.045;
      m.obj.rotation.y = t * 0.8 + m.phase;
    }

    // huśtawki i wiszące latarnie: wiatr z porywami
    for (const s of pendulums) {
      const gust = 0.65 + 0.35 * Math.sin(t * 0.23 + s.phase * 1.7);
      s.obj.rotation[s.axis] = Math.sin(t * s.speed + s.phase) * s.amp * gust;
    }

    // lampy ostrzegawcze: krótki błysk, żarzenie, ciemność
    for (const b of blinkers) {
      const k = ((t + b.phase) % b.period) / b.period;
      const on = k < 0.1 ? smoothstep(0, 0.1, k) : 1 - smoothstep(0.34, 0.62, k);
      b.mat.opacity = 0.05 + on * 0.95;
      b.lamp.color.setRGB(0.25 + on * 1.6, 0.03 + on * 0.16, 0.02 + on * 0.08);
    }

    // światła obrotowe (latarnia, reflektory więzienia, czasza radaru)
    for (const b of beams) {
      if (b.mode === 'spin') b.obj.rotation.y = b.baseRot + t * b.speed;
      else b.obj.rotation.y = b.baseRot + Math.sin(t * b.speed + b.phase) * b.amp;
    }
  }

  return {
    group: root,
    waterMesh,
    waterMaterial,
    skyMesh,
    skyMaterial,
    motesPoints,
    motesMaterial,
    sonarRingMesh,
    sonarRingMaterial,
    playerGroup,
    playerLanternLight,
    colliders,
    collision,
    massif,
    update,
  };
}
