/**
 * Engine.ts — silnik gry „Sól Zapomnienia: Kronika Zalanych” (Three.js / WebGL2).
 *
 * Odpowiada za:
 *   • renderer (ACES Filmic, sRGB, cień kierunkowego bursztynowego słońca, mgła),
 *   • trzecioosobową kamerę orbitalną (WASD względem kamery, Shift = bieg,
 *     przeciąganie myszą lub strzałki = obrót, kółko = zoom),
 *   • fizykę gracza: brodzenie do WADE_DEPTH ze ślizgiem po brzegu, kolizje AABB
 *     (zewnątrz z SceneBuilder, wewnątrz z InteriorBuilder), granice świata,
 *   • płynne przełączanie Zewnątrz ↔ Wnętrze 3D (cache scen z InteriorBuilder,
 *     markery artefaktów/ech/POI/NPC, sylwetka gracza z latarnią, wewnętrzny sonar),
 *   • wykrywanie interakcji (activeTarget) i wywoływanie callbacków,
 *   • sonar: fala 95 u (zewnątrz) / 28 u (wnętrze) przez 2.4 s, ujawnianie ukrytych
 *     artefaktów (hiddenUntilSonar) i ech, ciągły SonarSignal dla oscyloskopu CRT,
 *   • sterowalną łódź przewoźnika Józefa: drewniana łódź z mosiężną latarnią (dom: pomost
 *     (22, -264)), wsiadanie/zejście na brzeg (boat_board / boat_disembark), żegluga
 *     z bezwładnością (W/S gaz, A/D skręt, Shift = szybszy silnik, maks. ~24 u/s),
 *     kołysanie na falach, biały kilwater piany, tylko tam gdzie głębokość > 0.30 m;
 *     auto-wysadzenie przy zejściu wody do 0 (Suche Dno),
 *   • dynamiczną pogodę (WeatherKind): 'amber_dusk' | 'mist' | 'rain' (3D ukośne smugi
 *     deszczu z LineSegments) | 'stillness' — płynne przejścia, autocykl co ~180 s
 *     na zewnątrz, V = cycleWeather(),
 *   • żywą przyrodę: 24 wrony (InstancedMesh z machającymi skrzydłami) krążące nad
 *     Archipelagiem, ZK „Solnik” i Latarnią Rzeczną,
 *   • pętlę gry z dt (clamp 0.05 s), pauzę, syncProgress, dispose.
 *   • filmowy post-processing „1987” (bloom + ziarno 35 mm + winieta; applySettings()),
 *   • cykl dnia i nocy (start 16:30, doba ≈ 24 min; T lub advanceTimeOfDay()),
 *   • drezynę kolejową na estakadzie w Zatopionej Stacji (W/S, E),
 *   • bossów: Dzwonnika (fala dźwięku) i Naczelnika (reflektor, szarże, faza 2),
 *   • aparat „Zenit-E” (captureZenitPhoto), rekwizyty wnętrz, sklep (B), gamepad.
 *
 * Użycie:
 *   const engine = new GameEngine(canvasEl, {
 *     artifacts: ARTIFACTS, echoes: ECHOES, pois: POIS, sluices: SLUICES,
 *     npcs: NPCS, interiors: INTERIORS, fastTravelStops: FAST_TRAVEL_STOPS,
 *   }, {
 *     onInteract: (target) => { ... },
 *     onSonarPulse: (signal) => { ... },
 *     onRegionChange: (region) => { ... },
 *     onStep: (surface) => { ... },
 *     onTick: (info) => { ... },
 *   });
 *   engine.start();
 *
 * Sterowanie: W/A/S/D — ruch; Shift — bieg; strzałki / mysz (przeciąganie) — obrót
 * kamery; kółko myszy — zoom; E — interakcja; Spacja / R — puls latarni solnej (sonar);
 * V — zmiana pogody (cycleWeather); na łodzi: W/S — gaz/wstecz, A/D — skręt, Shift — szybszy silnik,
 * E — zejście na brzeg gdy w zasięgu jest suchy grunt.
 *
 * Uwaga o łodzi: pomost Józefa (22, -264) leży na wzniesieniu (terenu nie zmieniamy), więc
 * łódź stoi tam zacumowana na brzegu; po wejściu na pokład jest wodowana w najbliższym
 * żeglownym miejscu (głębokość > 0.30 m) i dalej pływa już swobodnie po wodzie. Po zejściu
 * na brzeg zostaje przy tym brzegu (można na nią wsiąść ponownie w promieniu 6 u).
 */

import * as THREE from 'three';
import { arrival, beginFrameBudget } from './arrival';
import { HdrOutput } from './HdrOutput';
import { PostPipeline } from './PostPipeline';
import { patchThreeShaders, sortOpaque } from './ShaderPatches';
import { packGeometries } from './packGeometry';
import { creatureSkin } from './models/creatureSkin';
import { rainOnRoads } from './paving';
import { updateSceneMatrices } from './SceneMatrices';
import { updateInstanceCulling } from './InstanceCulling';
import {
  WATER_HEIGHTS,
  WORLD_HALF_SIZE,
  type ArtifactDef,
  type BoatState,
  type CombatRuntime,
  type CourierJob,
  type DayPhase,
  type GameSettings,
  type GpsWaypoint,
  type HandcarState,
  type MinecartState,
  type InteriorPropDef,
  type RallyStageDef,
  type RallyState,
  type TimeOfDayState,
  type EchoDef,
  type EnemyArchetypeDef,
  type EnemyKind,
  type EnemySpawnDef,
  type FastTravelDef,
  type InteriorDef,
  type InteriorId,
  type InteractableTarget,
  type MinigameStationDef,
  type NpcDef,
  type EndingId,
  type PlayerProgression,
  type PoiDef,
  type RegionId,
  type SalvageSpotDef,
  type SluiceDef,
  type SonarSignal,
  type SupplyItemId,
  type TaxiFare,
  type TaxiState,
  type VehicleId,
  type WaterLevel,
  type WeaponDef,
  type WeaponId,
  type WeatherKind,
} from '../types/game';
import {
  COURIER_PACKAGES,
  COURIER_STOPS,
  CPN_SPOT,
  RALLY_STAGES,
  SAFEHOUSE_SPOT,
  VEHICLES,
  computeDerivedStats,
  createDefaultProgression,
  getSupplyWeaponDamageMult,
  ENEMY_ARCHETYPES,
  ENEMY_SPAWNS,
  WEAPON_ORDER,
  WEAPONS,
} from '../data/combat';
import { audioEngine } from '../systems/AudioEngine';
import { carRadioPlayer } from '../systems/CarRadioPlayer';
import { CONTEMPLATION_SPOTS } from '../data/monologues';
import { WILD_CACHES } from '../data/wildlands';
import { getRegionAt, getTerrainHeight, HANDCAR_PATH, MONOLITH_POS, PLAYER_SPAWN, REGION_DEFS, sampleTerrain, WADE_DEPTH } from './Terrain';
import { isInsideHighwayBounds } from './HighwayZoneBuilder';
import { inMountainGully, getMountainDeckHeight, isInsideMountainBounds } from './MountainZoneBuilder';
import { inMassif, lakeAt, massifBlocks, queryRoadLine, queryTrailLine, lineHit } from './massifTerrain';
import { MASSIF_CACHES } from '../data/massif';
import { PROVINCE_STOPS, reachable } from '../data/fares';
import { CAPITAL_SERVICE_SPOTS, CAPITAL_WORLD_HALF } from './CapitalWorldBuilder';
import { setCityNight, setCityQuality } from './CityArchitecture';
import { navRoute } from './NavRoute';
import { CAR_SPECS, CAR_SUBSTEP, createCarState, resetCar, stepCar, SURFACES, type CarEnv, type CarInput, type SurfaceId } from './VehiclePhysics';
import { surfaceAt } from './VehicleSurface';
import { prepareVehicleParts, VehicleFx, type VehicleParts } from './VehicleFx';
import { updateInlandWater } from './InlandWater';
import { buildSea, coastX, pierDeck, seaDepth, SEA_WEST_LIMIT, SEA_Y, SEA_ZONE_X, type Sea } from './SeaBuilder';
import { buildResort, type Resort } from './ResortBuilder';
import { buildSeasideTown, type SeasideTown } from './SeasideTown';
import { buildResortLife, type ResortAction, type ResortLife, type ResortPlayer, type SeaCraft } from './ResortLife';
import { splash } from '../systems/SeaAudio';
import { PlaneSystem } from './PlaneSystem';
import { ATMOSPHERE, FOG_COLOR, FOG_DENSITY, PALETTE, SUN_DIRECTION } from './Shaders';
import { buildInteriorScene, type InteriorSceneHandle } from './InteriorBuilder';
import { MinecartSystem } from './MinecartSystem';
import { mineCameraClamp, mineCanStep, mineCaverns, mineCeiling, mineGround, mineSafeSpot, mineSlide } from './mineLevels';
import { addSceneShapes, CollisionWorld, DECK, GROUND, pushFromBox, pushFromCircle, ShapeGenerator, WATER_MASKS } from './Collision';
import type { LiveBox } from './Collision';
import { newSteer, steerTo, type Steer } from './LocalSteer';
import { buildExteriorWorld, type BuiltExteriorWorld } from './SceneBuilder';
import { WorldEvents, type WorldEventPayload } from './WorldEvents';
import { AmbientLifeSystem, footprint } from './AmbientLife';
import { WorldLife } from './WorldLife';
import { IS_MOBILE, type ControlMode } from '../mobile/device';
import { animatePersonWalk, buildDetailedPerson, createDefaultPersonMaterials, playerPhaseStep, playerStride, setPersonShadows, type DetailedPersonRig, type PersonHatKind } from './models/People';
import { storyPersonSpec } from './models/StoryLooks';
import { crystalCluster, drape, sculpt, sculpted, strand, type Lump } from './models/Sculpt';
import {
  buildDetailedVehicle,
  createDefaultVehicleMaterials,
  createVehicleCache,
  setVehicleShadows,
  type VehicleBuildOptions,
  type VehicleModelKind,
} from './models/Vehicles';

// ─────────────────────────────────────────────────────────────────────────────
//  Interfejsy publiczne
// ─────────────────────────────────────────────────────────────────────────────

export interface EngineCallbacks {
  onInteract: (target: InteractableTarget) => void;
  onSonarPulse: (signal: SonarSignal) => void;
  onRegionChange: (region: RegionId) => void;
  onStep: (surface: 'wood' | 'mud' | 'water' | 'salt') => void;
  onPlayerDamaged?: (amount: number, sourceName: string) => void;
  onEnemyKilled?: (info: { id: string; kind: EnemyKind; name: string; xpReward: number; ammoDrop: number; x: number; z: number }) => void;
  /** Wyprowadzony atak / wystrzał (tu zużywa się amunicję). */
  onWeaponAttack?: (weaponId: WeaponId, hit: boolean) => void;
  /** Pocisk (flara / harpun) trafił przeciwnika — sam dźwięk, bez zużycia amunicji. */
  onProjectileHit?: (weaponId: WeaponId) => void;
  onSelectWeapon?: (weaponId: WeaponId) => void;
  onUseHeal?: () => void;
  onDodge?: () => void;
  /** Wywoływane, gdy sztorm solny ustępuje (zmiana pogody lub koniec sztormu). */
  onSaltStormCleared?: () => void;
  /** Kurs taksówką zakończony — `earnedZloty` zawiera już ewentualny napiwek. */
  onTaxiFareComplete?: (fare: TaxiFare, earnedZloty: number, gotTip: boolean) => void;
  /** Próba wzięcia kursu TAXI na motocyklu WSK-125. */
  onTaxiDeniedWsk?: () => void;
  /** Nowe zlecenie kurierskie przyjęte. */
  onCourierJobStart?: (job: CourierJob) => void;
  /** Zlecenie kurierskie dostarczone. */
  onCourierJobComplete?: (job: CourierJob, earnedZloty: number, gotTip: boolean) => void;
  /** Przejazd przez bramkę Odcinka Specjalnego Rajdu PRL. */
  onRallyGate?: (stage: RallyStageDef, gateIndex: number, totalGates: number) => void;
  /** Ukończenie Odcinka Specjalnego Rajdu PRL. */
  onRallyFinish?: (stage: RallyStageDef, timeSec: number) => void;
  /** Dotarcie do ręcznego punktu GPS. */
  onGpsArrived?: (wp: GpsWaypoint) => void;
  /** Klakson użyty w pojeździe. */
  onHorn?: (vehicleId: VehicleId, scaredCount: number) => void;
  /** Reżyserowane wydarzenie (baner + dźwięk). `once` = warto zapisać id w progresji. */
  onWorldEvent?: (ev: WorldEventPayload) => void;
  onTick: (info: {
    playerX: number;
    playerZ: number;
    playerYaw: number;
    currentRegion: RegionId;
    currentInterior: InteriorId | null;
    activeTarget: InteractableTarget | null;
    sonar: SonarSignal;
    boat: BoatState;
    combat: CombatRuntime;
    weather: WeatherKind;
    handcar: HandcarState;
    minecart?: MinecartState;
    timeOfDay: TimeOfDayState;
    taxi: TaxiState;
    dt: number;
  }) => void;
}

export interface EngineWorldData {
  artifacts: ArtifactDef[];
  echoes: EchoDef[];
  pois: PoiDef[];
  sluices: SluiceDef[];
  npcs: NpcDef[];
  interiors: Record<InteriorId, InteriorDef>;
  fastTravelStops: FastTravelDef[];
  minigames?: MinigameStationDef[];
  interiorProps?: InteriorPropDef[];
  /** Punkty wyławiania skrzyń z łodzi (wciągarka Józefa). */
  salvageSpots?: SalvageSpotDef[];
}

export interface EngineOptions {
  /** Pozycja startowa w świecie zewnętrznym (domyślnie PLAYER_SPAWN). */
  x?: number;
  z?: number;
  /** Poziom wody na start (domyślnie 3). */
  waterLevel?: WaterLevel;
  /** Czy wejście ma być aktywne od razu (domyślnie true). */
  inputEnabled?: boolean;
  /** Maksymalny devicePixelRatio (domyślnie 2). */
  maxPixelRatio?: number;
  /** Pogoda początkowa (domyślnie 'amber_dusk'). */
  weather?: WeatherKind;
  /** Godzina startowa 0..24 (domyślnie 16.5). */
  hour?: number;
  /** Ustawienia gracza (to samo co applySettings). */
  settings?: GameSettings;
}

export interface SonarProgress {
  collectedArtifacts: Iterable<string>;
  heardEchoes: Iterable<string>;
  activatedSluices: Iterable<string>;
  solvedMinigames?: Iterable<string>;
  /** Jednorazowe wydarzenia, które już się odbyły. */
  triggeredEvents?: Iterable<string>;
  /** Wyłowione skrzynie z łodzi. */
  salvagedSpots?: Iterable<string>;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Stałe
// ─────────────────────────────────────────────────────────────────────────────

const WALK_SPEED = 4.6;
const RUN_SPEED = 7.8;
const WALK_SPEED_INTERIOR = 3.2;
const RUN_SPEED_INTERIOR = 5.2;

const INTERACT_RADIUS_OUTSIDE = 4.8;
const INTERACT_RADIUS_INSIDE = 2.8;
/** Niezabrany trop liczy się jak bliższy, żeby biurko z rozmówcą albo mebel nie zasłaniały podpowiedzi. */
const CLUE_PULL = 0.55;
/** Drzwi wygrywają z opisem miejsca stojącym tuż obok. */
const DOOR_PULL = 0.8;
const EXIT_RADIUS_INSIDE = 2.8;
const MONOLITH_RADIUS = 5.2;

const SONAR_DURATION = 2.4;
const SONAR_RADIUS_OUTSIDE = 95;
const SONAR_RADIUS_INSIDE = 28;
const SONAR_COOLDOWN = 0.22;

const OUTSIDE_CAM_DISTANCE = 7.4;
const INSIDE_CAM_DISTANCE = 4.6;
const OUTSIDE_ZOOM_MIN = 3.2;
const OUTSIDE_ZOOM_MAX = 16.5;
const INSIDE_ZOOM_MIN = 2.0;
const INSIDE_ZOOM_MAX = 7.0;
/** Mgła we wnętrzach; wielkie groty kopalni rozrzedzają ją same. */
const INDOOR_FOG = 0.011;
const OUTSIDE_PITCH = 0.24;
const INSIDE_PITCH = 0.28;
/** Kamera z 1. osoby pod ziemią: wysokość oczu, zakres pochylenia (±86°), amplituda kroku. */
const FPP_EYE_HEIGHT = 1.65;
const FPP_PITCH_LIMIT = 1.5;
/** Kamera zza pleców: ujemne pochylenie = patrzenie w górę (stropy grot, szczyty, niebo). */
const TPP_PITCH_MIN = -1.2;
const FPP_BOB_HEIGHT = 0.045;
const FPP_LANTERN_AHEAD = 0.7;

/** najdłuższy czas planszy po przeniesieniu; dalsza okolica i tak dobudowuje się w tle */
const VEIL_LIMIT_MS = 9000;
const HEMI_OUTSIDE = 0.85;
const HEMI_INSIDE = 0.3;
const EXPOSURE_OUTSIDE = 1.06;
const EXPOSURE_INSIDE = 1.08;
const INSIDE_TARGET_HEIGHT = 1.3;

const PLAYER_RADIUS_OUTSIDE = 0.5;
const PLAYER_RADIUS_INSIDE = 0.3;
const WORLD_MARGIN = 3;

const STEP_STRIDE_OUTSIDE = 1.65;
const STEP_STRIDE_INSIDE = 1.35;

// ── łódź przewoźnika Józefa
const BOAT_HOME = { x: 22, z: -264 };
const BOAT_BOARD_RADIUS = 6;
const BOAT_DISEMBARK_RADIUS = 6.5;
const BOAT_MAX_SPEED = 24;
const BOAT_RUN_MULT = 1.4;
const BOAT_REVERSE_MULT = 0.42;
const BOAT_MIN_DEPTH = 0.3;
const BOAT_SHORE_DRY_MARGIN = 0.5;
const BOAT_WAKE_COUNT = 36;

// ── pogoda
// --- taksówka Fiat 125p
const TAXI_HOME = { x: 18, z: -304, yaw: Math.PI / 2 };
const TAXI_BOARD_RADIUS = 5.5;
const TAXI_MAX_SPEED = 24;
const TAXI_TUNED_SPEED = 30;
const TAXI_REVERSE_MULT = 0.35;
const TAXI_MAX_DEPTH = 0.5;
const TAXI_EXIT_SPEED = 4;
const TAXI_ARRIVE_RADIUS = 16;
const TAXI_MIN_FARE_DIST = 120;
/** dopłata za każdy kilometr trasy powyżej 800 m [zł] */
const FARE_PER_KM = 1000;
const TAXI_TIP = 400;
const TAXI_NEXT_FARE_DELAY = 2;
const ARROW_YAW_SPEED = 2.1;
const ARROW_PITCH_SPEED = 1.3;

const TAXI_DESTINATIONS: ReadonlyArray<{ name: string; x: number; z: number; accessibleAtWater: WaterLevel }> = [
  { name: 'Rynek w Nowym Brzegu', x: 260, z: -248, accessibleAtWater: 3 },
  { name: 'Kino „Bałtyk”', x: 295, z: -252, accessibleAtWater: 3 },
  { name: 'Stary Przypław — przystanek PKS', x: -18, z: -304, accessibleAtWater: 3 },
  { name: 'Zapora 47', x: 12, z: -530, accessibleAtWater: 3 },
  { name: 'Sanatorium „Brzezina”', x: -285, z: -455, accessibleAtWater: 3 },
  { name: 'Baza R-47', x: 490, z: -420, accessibleAtWater: 3 },
  { name: 'Zakład Karny „Solnik”', x: -285, z: 175, accessibleAtWater: 2 },
  { name: 'Zatopiona Stacja', x: 235, z: 15, accessibleAtWater: 2 },
  ...PROVINCE_STOPS.map(([name, x, z]) => ({ name, x, z, accessibleAtWater: 3 as WaterLevel })),
];
const PARCEL_STOPS = [...COURIER_STOPS, ...PROVINCE_STOPS.map(([name, x, z]) => ({ name, x, z }))];

const TAXI_PASSENGERS = [
  'Pani Halina z siatkami',
  'Inżynier z zapory',
  'Kolejarz po nocnej zmianie',
  'Kuracjuszka z Brzeziny',
  'Delegat z województwa',
  'Listonosz bez roweru',
  'Student z plecakiem',
  'Milczący pan w prochowcu',
];

/** Interakcja [E] dokładana przez zarobki; id zaczyna się od `job:`. */
export interface JobSpot {
  id: string;
  x: number;
  z: number;
  radius: number;
  interiorId: InteriorId | null;
  label: string;
  sublabel: string;
}

interface TaxiModel {
  id: VehicleId;
  group: THREE.Group;
  wheels: THREE.Object3D[];
  frontPivots: THREE.Object3D[];
  wheelRadius: number;
  wheelBaseHalf: number;
  parts: VehicleParts;
  /** obrys do kolizji (dopisywany po zbudowaniu modelu) */
  hx?: number;
  hz?: number;
  oz?: number;
  circles?: Array<[number, number, number]>;
  headLight: THREE.SpotLight;
  beamMat: THREE.ShaderMaterial;
  /** postać gracza na motocyklu (w autach kierowca siedzi w modelu) */
  rider: THREE.Object3D | null;
  beamCones: THREE.Object3D[];
  leanPivot: THREE.Object3D;
}

const playerVehicleCache = createVehicleCache();
const playerVehicleMats = createDefaultVehicleMaterials();

/** Buduje realistyczny model 3D (Vehicles.ts) pojazdu gracza. */
function buildVehicleModel(id: VehicleId): TaxiModel {
  const group = new THREE.Group();
  group.name = `vehicle-${id}`;
  const leanPivot = new THREE.Group();
  group.add(leanPivot);

  const classic = (kind: VehicleId & VehicleModelKind, lightY: number, lightZ: number, x: number) => ({
    kind,
    opts: { wear: 0.12 },
    lightY,
    lightZ,
    coneXs: [-x, x],
  });
  const cfg: Record<VehicleId, { kind: VehicleModelKind; opts: VehicleBuildOptions; lightY: number; lightZ: number; coneXs: number[] }> = {
    syrena_sport: classic('syrena_sport', 0.72, 2.02, 0.55),
    stratopolonez: classic('stratopolonez', 0.5, 2.1, 0.52),
    warszawa_210: classic('warszawa_210', 0.71, 2.42, 0.68),
    mercedes_w123: classic('mercedes_w123', 0.7, 2.37, 0.63),
    porsche_911_pewex: classic('porsche_911_pewex', 0.7, 2.06, 0.56),
    wsk125: { kind: 'wsk125', opts: {}, lightY: 0.78, lightZ: 0.80, coneXs: [0] },
    maluch: {
      kind: 'maluch',
      opts: { color: 0xd96b2b, stripe: 0xf0e5c2, taxi: true, hasDriver: true, label: 'TAXI' },
      lightY: 0.62,
      lightZ: 1.54,
      coneXs: [-0.47, 0.47],
    },
    polonez: {
      kind: 'polonez',
      opts: { color: 0x7a2626, taxi: true, hasDriver: true, label: 'TAXI' },
      lightY: 0.64,
      lightZ: 2.16,
      coneXs: [-0.58, 0.58],
    },
    wolga: {
      kind: 'wolga',
      opts: { color: 0x1b1e24, taxi: true, hasDriver: true, label: 'VIP TAXI' },
      lightY: 0.75,
      lightZ: 2.38,
      coneXs: [-0.68, 0.68],
    },
    fiat125p: {
      kind: 'fiat125p',
      opts: { color: 0xe8b422, stripe: 0xefe3bd, taxi: true, hasDriver: true, label: 'TAXI' },
      lightY: 0.72,
      lightZ: 2.14,
      coneXs: [-0.56, 0.56],
    },
  };
  const spec = cfg[id] ?? cfg.fiat125p;
  const built = buildDetailedVehicle(spec.kind, playerVehicleMats, spec.opts, playerVehicleCache);
  setVehicleShadows(built, true, true);
  leanPivot.add(built.root);

  // przednie światła: prawdziwy reflektor + mglisty snop
  const headLight = new THREE.SpotLight(0xffe9b0, 40, 48, 0.52, 0.55, 1.35);
  headLight.position.set(0, spec.lightY, spec.lightZ);
  headLight.target.position.set(0, 0.1, spec.lightZ + 14);
  leanPivot.add(headLight);
  leanPivot.add(headLight.target);
  const beamMat = buildHeadlightBeamMaterial();
  const rider = id === 'wsk125' ? buildMotorcycleRider() : null;
  if (rider) {
    rider.visible = false;
    leanPivot.add(rider);
  }
  const beamCones: THREE.Object3D[] = [];
  for (const x of spec.coneXs) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(1.0, 7.5, 28, 1, true), beamMat);
    cone.renderOrder = 11;
    cone.position.set(x, spec.lightY - 0.12, spec.lightZ + 3.6);
    cone.rotation.x = -Math.PI / 2;
    leanPivot.add(cone);
    beamCones.push(cone);
  }
  return {
    id,
    group,
    wheels: built.wheels,
    frontPivots: built.frontPivots,
    wheelRadius: built.wheelRadius,
    wheelBaseHalf: built.wheelBaseHalf,
    parts: prepareVehicleParts(built.lodHigh, built.wheels, built.frontPivots, playerVehicleMats.tail, id === 'wsk125'),
    headLight,
    beamMat,
    beamCones,
    leanPivot,
    rider,
  };
}

/** Mgiełka w snopie reflektora: jasna przy lampie, gaśnie ku końcowi i ku krawędziom stożka. */
function buildHeadlightBeamMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(0xffe6a8) }, uOpacity: { value: 0.07 } },
    vertexShader: /* glsl */ `
      varying vec3 vN; varying vec3 vV; varying float vH;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal);
        vV = -mv.xyz;
        vH = uv.y;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uOpacity;
      varying vec3 vN; varying vec3 vV; varying float vH;
      void main() {
        float edge = abs(dot(normalize(vN), normalize(vV)));
        float a = uOpacity * smoothstep(0.0, 0.75, edge) * vH * vH * 2.2;
        gl_FragColor = vec4(uColor * a, a);
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
}

/** Gracz w siodle WSK: krótka kurtka zamiast płaszcza, dłonie na kierownicy, stopy na podnóżkach. */
function buildMotorcycleRider(): THREE.Object3D {
  const rig = buildDetailedPerson(
    'wsk-rider',
    { coat: 0x75684f, accent: 0xb05a34, legs: 0x2b2622, hat: 'fedora', hatColor: 0x3b3127, prop: 'none', satchel: true, beard: true },
    createDefaultPersonMaterials(),
  );
  rig.root.name = 'wsk-rider';
  rig.root.position.set(0, -0.05, -0.17);
  rig.torso.rotation.x = 0.32;
  rig.head.rotation.x = -0.24;
  for (const [s, leg, knee, foot, arm, elbow] of [
    [1, rig.legL, rig.kneeL, rig.footL, rig.armL, rig.elbowL],
    [-1, rig.legR, rig.kneeR, rig.footR, rig.armR, rig.elbowR],
  ] as const) {
    leg.rotation.set(-1.2, 0, s * 0.2);
    knee.rotation.x = 1.5;
    foot.rotation.x = -0.25;
    arm.rotation.set(-1.04, 0, s * 0.12);
    elbow.rotation.x = -0.26;
  }
  setPersonShadows(rig, true, true);
  return rig.root;
}

const GPS_CHEVRON_COUNT = 26;
const NAV_POINT = { x: 0, z: 0, tx: 0, tz: 1 };
/** Józef na grobli: w jego stronę patrzy kamera na starcie nowej gry. */
export const START_LOOK = { x: 18, z: -280 };

interface GpsStripHandle {
  group: THREE.Group;
  chevrons: THREE.Mesh[];
  mats: THREE.MeshBasicMaterial[];
}

/** Wstęga świetlistych strzałek GPS jak w Forzie (układana wzdłuż terenu). */
function buildGpsStrip(): GpsStripHandle {
  const group = new THREE.Group();
  group.name = 'gps-chevron-strip';
  const chevrons: THREE.Mesh[] = [];
  const mats: THREE.MeshBasicMaterial[] = [];
  const shape = new THREE.Shape();
  shape.moveTo(0, 1.35);
  shape.lineTo(1.25, -0.55);
  shape.lineTo(0.62, -0.55);
  shape.lineTo(0, 0.45);
  shape.lineTo(-0.62, -0.55);
  shape.lineTo(-1.25, -0.55);
  shape.closePath();
  const geo = new THREE.ShapeGeometry(shape);
  // grot w stronę +Z, bo tam celuje obrót o kąt atan2(dx, dz)
  geo.rotateX(Math.PI / 2);
  for (let i = 0; i < GPS_CHEVRON_COUNT; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffb830,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
      toneMapped: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.visible = false;
    mesh.renderOrder = 12;
    group.add(mesh);
    chevrons.push(mesh);
    mats.push(mat);
  }
  return { group, chevrons, mats };
}

/** Świetlista bramka Odcinka Specjalnego Rajdu PRL. */
function buildRallyGateArch(): THREE.Group {
  const g = new THREE.Group();
  const poleMat = stdMat(0xe8e2d0, 0.45, 0.25);
  const glowMat = basicGlow(0xff6f20, 0.85, false);
  glowMat.fog = false;
  const barMat = basicGlow(0xffb830, 0.65, true);
  barMat.fog = false;
  barMat.side = THREE.DoubleSide;
  const poleGeo = new THREE.CylinderGeometry(0.18, 0.22, 6.2, 8);
  const l = new THREE.Mesh(poleGeo, poleMat);
  l.position.set(-4.6, 3.1, 0);
  const r = new THREE.Mesh(poleGeo, poleMat);
  r.position.set(4.6, 3.1, 0);
  const top = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.55, 0.45), glowMat);
  top.position.set(0, 6.2, 0);
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 4.4, 24, 16, 1, true), barMat);
  beam.position.set(0, 12, 0);
  g.add(l, r, top, beam);
  return g;
}

/** Słup światła i pierścień nad celem kursu. */
const BEACON_PILLAR = 0.5;
const BEACON_CORE = 0.85;

function buildTaxiBeacon(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'taxi-beacon';
  // Miękki snop: jasny w osi, zanika ku krawędziom i ku górze; krycie steruje updateGpsVisual.
  const beam = (color: number, opacity: number, power: number): THREE.ShaderMaterial =>
    new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(color) }, uOpacity: { value: opacity } },
      vertexShader: /* glsl */ `
        varying vec3 vN; varying vec3 vV; varying float vH;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vN = normalize(mat3(modelMatrix) * vec3(normal.x, 0.0, normal.z));
          vV = cameraPosition - wp.xyz;
          vH = uv.y;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor; uniform float uOpacity;
        varying vec3 vN; varying vec3 vV; varying float vH;
        void main() {
          float axis = abs(dot(normalize(vN.xz), normalize(vV.xz)));
          float a = uOpacity * pow(axis, ${power.toFixed(1)}) * pow(clamp(1.0 - vH, 0.0, 1.0), 1.6);
          gl_FragColor = vec4(uColor * a, a);
        }`,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.FrontSide,
      toneMapped: false,
    });
  const core = basicGlow(0xffb45a, 0.3, true);
  core.fog = false;
  const pillar = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 1.7, 90, 24, 1, true), beam(0xff9a2e, BEACON_PILLAR, 3));
  pillar.position.y = 45;
  pillar.name = 'pillar';
  const inner = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 90, 12, 1, true), beam(0xffd89a, BEACON_CORE, 2));
  inner.position.y = 45;
  inner.name = 'core';
  const ringMat = core.clone();
  const ring = new THREE.Mesh(new THREE.TorusGeometry(7, 0.35, 8, 48), ringMat);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.6;
  ring.name = 'ring';
  group.add(pillar, inner, ring);
  group.visible = false;
  return group;
}

const WEATHER_ORDER: WeatherKind[] = ['amber_dusk', 'mist', 'rain', 'stillness', 'salt_storm'];
const WEATHER_AUTO_SECONDS = 180;
const SALT_STORM_MAX_SECONDS = 55;
const RAIN_DROPS = 460;
const RAIN_BOX = { w: 46, h: 26, d: 46 };

// ── epilog: punkt startowy na grobli Starego Przypławia
const EPILOGUE_SPAWN = { x: -95, z: -280 };

interface WeatherPreset {
  fogColor: number;
  fogDensity: number;
  sunColor: number;
  sunIntensity: number;
  sunElev: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  exposure: number;
  rain: number;
}

const WEATHER_PRESETS: Record<WeatherKind, WeatherPreset> = {
  amber_dusk: {
    fogColor: FOG_COLOR,
    fogDensity: FOG_DENSITY,
    sunColor: 0xffd9a2,
    sunIntensity: 2.3,
    sunElev: 1.0,
    hemiSky: 0xa8b7c4,
    hemiGround: 0x4a3b2c,
    hemiIntensity: HEMI_OUTSIDE,
    exposure: 1.06,
    rain: 0,
  },
  mist: {
    fogColor: 0xaab3b1,
    fogDensity: 0.0076,
    sunColor: 0xd2d8d2,
    sunIntensity: 1.15,
    sunElev: 1.5,
    hemiSky: 0xbcc6c6,
    hemiGround: 0x4a473f,
    hemiIntensity: 1.0,
    exposure: 1.0,
    rain: 0,
  },
  rain: {
    fogColor: 0x6d787e,
    fogDensity: 0.0052,
    sunColor: 0x9fb0bd,
    sunIntensity: 0.95,
    sunElev: 0.95,
    hemiSky: 0x8a99a6,
    hemiGround: 0x33312e,
    hemiIntensity: 0.8,
    exposure: 0.92,
    rain: 1,
  },
  stillness: {
    fogColor: 0xc7cbc4,
    fogDensity: 0.0011,
    sunColor: 0xe2e8e6,
    sunIntensity: 2.05,
    sunElev: 0.92,
    hemiSky: 0xc0d0d8,
    hemiGround: 0x4c463c,
    hemiIntensity: 1.02,
    exposure: 1.05,
    rain: 0,
  },
  salt_storm: {
    fogColor: 0xd7ddd4,
    fogDensity: 0.052,
    sunColor: 0xdde3de,
    sunIntensity: 0.55,
    sunElev: 0.8,
    hemiSky: 0xdde6e2,
    hemiGround: 0x6a6f68,
    hemiIntensity: 1.25,
    exposure: 0.96,
    rain: 0,
  },
};

function isWeatherKind(v: unknown): v is WeatherKind {
  return v === 'mist' || v === 'rain' || v === 'amber_dusk' || v === 'stillness' || v === 'salt_storm';
}

const _weatherTmpA = new THREE.Color();
const _skyZenithColor = new THREE.Color(PALETTE.skyZenith);
const _wakeColor = new THREE.Color();

const POI_SUBLABEL: Record<PoiDef['category'], string> = {
  shrine: 'Kapliczka',
  ruin: 'Ruina',
  sign: 'Znak',
  memory: 'Pamięć',
  shortcut: 'Skrót',
};

const HIDDEN_ARTIFACT_FREQS = [196, 220, 247, 262, 294, 330, 349, 392];

// ── cykl dnia i nocy
const START_HOUR = 16.5;
/** Pełna doba ≈ 24 minuty realne. */
const DAY_HOURS_PER_SEC = 1 / 60;

interface DayKey {
  hour: number;
  az: number;
  el: number;
  sunTint: number;
  sunMul: number;
  hemiTint: number;
  hemiMul: number;
  fogTint: number;
  fogMul: number;
  expoMul: number;
  zenith: number;
  horizon: number;
  night: number;
}

const NIGHT_KEY: Omit<DayKey, 'hour'> = {
  az: 0.9, el: 0.55, sunTint: 0x7f9cd8, sunMul: 0.22, hemiTint: 0x8099d0, hemiMul: 0.5,
  fogTint: 0x414e74, fogMul: 1.25, expoMul: 0.97, zenith: 0x0a1224, horizon: 0x1d2a44, night: 1,
};

/** Klucz 16:30 jest tożsamościowy — zachowuje dotychczasowy bursztynowy zmierzch. */
const DAY_KEYS: DayKey[] = [
  { hour: 0, ...NIGHT_KEY },
  { hour: 4.5, ...NIGHT_KEY },
  { hour: 6, az: 1.6, el: 0.13, sunTint: 0xffb39a, sunMul: 0.6, hemiTint: 0xd8b8c0, hemiMul: 0.75, fogTint: 0xc0a8b0, fogMul: 1.5, expoMul: 1, zenith: 0x31466a, horizon: 0xd89a84, night: 0.35 },
  { hour: 8.5, az: 0.9, el: 0.42, sunTint: 0xfff0da, sunMul: 0.88, hemiTint: 0xffffff, hemiMul: 1, fogTint: 0xdde6ea, fogMul: 1.12, expoMul: 1, zenith: 0x47708c, horizon: 0xc8c2ac, night: 0 },
  { hour: 12.5, az: 0, el: 0.78, sunTint: 0xf4f6ff, sunMul: 0.92, hemiTint: 0xf4f8ff, hemiMul: 1.08, fogTint: 0xe6eef4, fogMul: 0.85, expoMul: 0.98, zenith: 0x3f6a8a, horizon: 0xc4c4b4, night: 0 },
  { hour: 16.5, az: Math.atan2(SUN_DIRECTION.x, SUN_DIRECTION.z), el: SUN_DIRECTION.y, sunTint: 0xffffff, sunMul: 1, hemiTint: 0xffffff, hemiMul: 1, fogTint: 0xffffff, fogMul: 1, expoMul: 1, zenith: PALETTE.skyZenith, horizon: PALETTE.skyHorizon, night: 0 },
  { hour: 18.5, az: -1.35, el: 0.14, sunTint: 0xffb27a, sunMul: 0.84, hemiTint: 0xe8c0b0, hemiMul: 0.88, fogTint: 0xe8c0a8, fogMul: 1.1, expoMul: 1, zenith: 0x2c3c60, horizon: 0xd08856, night: 0.15 },
  { hour: 20, az: -1.7, el: 0.11, sunTint: 0x9a86c0, sunMul: 0.32, hemiTint: 0x9aa0cc, hemiMul: 0.66, fogTint: 0x6a6a90, fogMul: 1.2, expoMul: 0.98, zenith: 0x151e3a, horizon: 0x55486a, night: 0.7 },
  { hour: 21.5, ...NIGHT_KEY },
  { hour: 24, ...NIGHT_KEY },
];

function dayPhaseAt(hour: number): DayPhase {
  if (hour >= 5 && hour < 8) return 'dawn';
  if (hour >= 8 && hour < 16) return 'day';
  if (hour >= 16 && hour < 20.5) return 'dusk';
  return 'night';
}

const _todColor = new THREE.Color();
const _cloudLit = new THREE.Color(PALETTE.cloudLit);
const _cloudShade = new THREE.Color(PALETTE.cloudShade);
const _sunBase = new THREE.Color(PALETTE.sunColor);
const _waterDeep = new THREE.Color(PALETTE.waterDeep);
const _waterShallow = new THREE.Color(PALETTE.waterShallow);
const _foam = new THREE.Color(PALETTE.foam);

// ── drezyna kolejowa i estakada
const HANDCAR_BOARD_RADIUS = 5.5;
const HANDCAR_MAX_SPEED = 17;
const HANDCAR_RUN_SPEED = 22;
const DECK_HALF_WIDTH = 1.7;
const DECK_MIN_Y = 2.65;
const DECK_STEP_UP = 0.9;
const DECK_SAMPLE = 2;

/** Dodatkowa głębokość brodzenia w woderach. */
const WADERS_BONUS = 0.9;
const SONAR_AMP_MULT = 1.35;

// ── bossowie
const DZWONNIK_WAVE_PERIOD = 7;
const DZWONNIK_WAVE_TELEGRAPH = 1.0;
const DZWONNIK_WAVE_RADIUS = 19;
const DZWONNIK_WAVE_SPEED = 11;
const CHARGE_WINDUP = 0.7;
const CHARGE_TIME = 0.65;
const CHARGE_SPEED = 19;

// ── solne widma 1947 (widoczne tylko na kliszy Zenita)
const GHOSTS_1947: ReadonlyArray<{ id: string; x: number; z: number }> = [
  { id: 'widmo_dzwonnica', x: -296, z: -100 },
  { id: 'widmo_spacerniak', x: -301, z: 181 },
  { id: 'widmo_peron', x: 241, z: 27 },
  { id: 'widmo_kino_baltyk', x: 250, z: -246 },
  { id: 'widmo_przystan', x: 16, z: -270 },
  { id: 'widmo_monolit', x: 24, z: 126 },
];

const PAD_DEADZONE = 0.18;

// ─────────────────────────────────────────────────────────────────────────────
//  Funkcje pomocnicze
// ─────────────────────────────────────────────────────────────────────────────

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function damp(current: number, target: number, lambda: number, dt: number): number {
  return target + (current - target) * Math.exp(-lambda * dt);
}

function wrapAngle(a: number): number {
  const twoPi = Math.PI * 2;
  a %= twoPi;
  if (a > Math.PI) a -= twoPi;
  if (a < -Math.PI) a += twoPi;
  return a;
}

function angleDelta(from: number, to: number): number {
  return wrapAngle(to - from);
}

function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function hash01(s: string): number {
  return (hashString(s) % 10000) / 10000;
}

function hiddenArtifactFreq(id: string): number {
  return HIDDEN_ARTIFACT_FREQS[hashString(id + ':freq') % HIDDEN_ARTIFACT_FREQS.length];
}

function isWaterLevel(v: unknown): v is WaterLevel {
  return v === 0 || v === 1 || v === 2 || v === 3;
}

function disposeMaterial(mat: THREE.Material, seen: Set<THREE.Material>, seenTex: Set<THREE.Texture>): void {
  if (seen.has(mat)) return;
  seen.add(mat);
  const rec = mat as unknown as Record<string, unknown>;
  for (const key of ['map', 'alphaMap', 'emissiveMap', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'bumpMap', 'specularMap', 'lightMap', 'envMap', 'gradientMap']) {
    const tex = rec[key] as THREE.Texture | null | undefined;
    if (tex && typeof tex.dispose === 'function' && !seenTex.has(tex)) {
      seenTex.add(tex);
      tex.dispose();
    }
  }
  mat.dispose();
}

function disposeObject3D(root: THREE.Object3D): void {
  const seenMat = new Set<THREE.Material>();
  const seenTex = new Set<THREE.Texture>();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    const instanced = o as unknown as THREE.InstancedMesh;
    if (instanced.isInstancedMesh && typeof instanced.dispose === 'function') instanced.dispose();
    if (mesh.geometry && typeof mesh.geometry.dispose === 'function') mesh.geometry.dispose();
    const mat = (mesh as unknown as { material?: THREE.Material | THREE.Material[] }).material;
    if (Array.isArray(mat)) {
      for (const m of mat) disposeMaterial(m, seenMat, seenTex);
    } else if (mat) {
      disposeMaterial(mat, seenMat, seenTex);
    }
  });
}

// ─────────────────────────────────────────────────────────────────────────────
//  Wnętrza: runtime, markery, sylwetka gracza
// ─────────────────────────────────────────────────────────────────────────────

interface MarkerRuntime {
  kind: 'artifact' | 'echo' | 'poi' | 'npc' | 'minigame' | 'prop';
  id: string;
  x: number;
  z: number;
  obj: THREE.Group;
  baseY: number;
  phase: number;
  spin: number;
  hiddenUntilSonar: boolean;
}

interface InteriorRuntime {
  def: InteriorDef;
  handle: InteriorSceneHandle;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  grid: CollisionWorld;
  root: THREE.Group;
  markers: MarkerRuntime[];
  avatar: THREE.Group;
  avatarLight: THREE.PointLight;
  avatarRig: DetailedPersonRig;
  avatarStep: { phase: number; speed: number };
  sonarRing: THREE.Mesh;
  sonarMat: THREE.MeshBasicMaterial;
}

function stdMat(color: number | string, roughness = 0.85, metalness = 0, extra: Partial<THREE.MeshStandardMaterialParameters> = {}): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
}

/** Delikatne światło krawędzi (Fresnel) w emisji — ciemna szata nie zlewa się w plamę, bez nowego światła. */
function addRimGlow(mat: THREE.MeshStandardMaterial, color: number, strength: number): void {
  const rim = { value: new THREE.Color(color).multiplyScalar(strength) };
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uRim = rim;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uRim;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += uRim * (0.12 + pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 2.5));');
  };
  mat.customProgramCacheKey = () => 'rim-glow';
}

/** Miękka plamka światła dla cząsteczek walki (zamiast ostrych brył). */
function makeSoftDotTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.3, 'rgba(255,255,255,0.65)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Stożek błysku jako miękka fala: gaśnie przy wierzchołku i na czole, a ku sylwetce robi się przezroczysty (Fresnel). */
function buildFlashWaveGeometry(): THREE.BufferGeometry {
  const geo = new THREE.ConeGeometry(1, 1, 48, 16, true);
  const p = geo.attributes.position;
  const col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const t = 0.5 - p.getY(i); // 0 = wierzchołek, 1 = czoło fali
    const v = THREE.MathUtils.smoothstep(t, 0, 0.45) * (1 - THREE.MathUtils.smoothstep(t, 0.62, 1));
    col.set([v, v, v], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}

function softenEdges(mat: THREE.MeshBasicMaterial): void {
  mat.vertexColors = true;
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSoftN;\nvarying vec3 vSoftV;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvSoftN = normalMatrix * normal;\nvSoftV = -mvPosition.xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSoftN;\nvarying vec3 vSoftV;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= mix(0.12, 1.0, pow(abs(dot(normalize(vSoftN), normalize(vSoftV))), 1.5));');
  };
  mat.customProgramCacheKey = () => 'flash-soft-edges';
}

function basicGlow(color: number, opacity = 1, additive = false): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({
    color,
    transparent: opacity < 1 || additive,
    opacity,
    depthWrite: opacity >= 1 && !additive,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  m.toneMapped = false;
  return m;
}

/** Realistyczna sylwetka gracza z latarnią (do wnętrz 3D i drezyny). */
function buildInteriorAvatar(): { group: THREE.Group; light: THREE.PointLight; glowMat: THREE.MeshBasicMaterial; rig: DetailedPersonRig } {
  const g = new THREE.Group();
  g.name = 'interior-avatar';
  const glowMat = basicGlow(0xffd489);
  const mats = createDefaultPersonMaterials();
  mats.lantern = glowMat;
  const rig = buildDetailedPerson(
    'interior-player',
    {
      coat: 0x75684f,
      accent: 0xb05a34,
      legs: 0x2b2622,
      hat: 'fedora',
      hatColor: 0x3b3127,
      prop: 'latarnia',
      long: true,
      cape: true,
      satchel: true,
      beard: true,
      lanternPose: true,
    },
    mats,
  );
  g.add(rig.root);

  rig.root.updateMatrixWorld(true);
  const handPos = new THREE.Vector3();
  rig.handRAnchor.getWorldPosition(handPos);
  const light = new THREE.PointLight(0xffb45c, 12, 9.5, 2);
  light.position.set(handPos.x, handPos.y - 0.18, handPos.z);
  g.add(light);

  return { group: g, light, glowMat, rig };
}

// ─────────────────────────────────────────────────────────────────────────────
//  Łódź przewoźnika, kilwater, deszcz, ptaki — budowa modeli 3D
// ─────────────────────────────────────────────────────────────────────────────

interface BoatModel {
  group: THREE.Group;
  lanternMat: THREE.MeshBasicMaterial;
  light: THREE.PointLight;
}

/** Drewniana łódź Józefa (dziób w lokalnym +z) z mosiężną latarnią na dziobie. */
function buildBoatModel(): BoatModel {
  const g = new THREE.Group();
  g.name = 'jozef-boat';
  g.rotation.order = 'YXZ';
  const woodDark = stdMat(0x3a2716, 0.85);
  const wood = stdMat(0x6b4626, 0.82);
  const woodLight = stdMat(0x8f673c, 0.8);
  const woodPale = stdMat(0xb08a5a, 0.8);
  const iron = stdMat(0x22252a, 0.55, 0.7);
  const brass = stdMat(0xb8933f, 0.35, 0.8);
  const brassDark = stdMat(0x7a6128, 0.42, 0.8);
  const rope = stdMat(0xb49a68, 0.95);
  const cloth = stdMat(0x3d5663, 0.95);

  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): THREE.Mesh => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    m.castShadow = false;
    g.add(m);
    return m;
  };
  const bx = (w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): THREE.Mesh =>
    add(new THREE.BoxGeometry(w, h, d), mat, x, y, z, rx, ry, rz);

  // stępka, dno, pokład
  bx(0.18, 0.14, 4.0, woodDark, 0, 0.06, 0);
  bx(1.25, 0.16, 3.7, woodDark, 0, 0.17, -0.05);
  bx(1.06, 0.05, 3.5, woodPale, 0, 0.3, -0.05);
  for (let i = 0; i < 5; i++) bx(0.16, 0.012, 3.4, wood, -0.42 + i * 0.21, 0.332, -0.05);
  // burty (rozchylone na zewnątrz)
  for (const sx of [-1, 1] as const) {
    bx(0.14, 0.62, 3.75, wood, sx * 0.72, 0.42, -0.08, 0, 0, sx * -0.17);
    bx(0.09, 0.08, 3.8, woodDark, sx * 0.83, 0.7, -0.08);
    // poszycie z desek
    for (let k = 0; k < 2; k++) bx(0.035, 0.015, 3.7, woodDark, sx * (0.775 + k * 0.035), 0.4 + k * 0.18, -0.08, 0, 0, sx * -0.17);
    // dziób — zwężające się deski
    bx(0.13, 0.62, 1.72, wood, sx * 0.4, 0.43, 1.82, 0, sx * -0.42, sx * -0.1);
    bx(0.09, 0.08, 1.78, woodDark, sx * 0.46, 0.71, 1.8, 0, sx * -0.42);
  }
  // stewa dziobowa i pawęż
  bx(0.14, 0.9, 0.2, woodDark, 0, 0.6, 2.32, 0.22);
  bx(1.42, 0.56, 0.14, wood, 0, 0.4, -1.92);
  bx(1.5, 0.09, 0.16, woodDark, 0, 0.7, -1.92);
  // pawęż z tyłu + stery
  bx(0.07, 0.78, 0.36, woodDark, 0, 0.3, -2.12, -0.1);
  // ławeczki dla wioślarzy
  bx(1.55, 0.07, 0.32, woodLight, 0, 0.62, -0.55);
  bx(1.5, 0.07, 0.3, woodLight, 0, 0.62, 0.5);
  bx(0.95, 0.06, 0.42, woodLight, 0, 0.63, 1.62);
  for (const sz of [-0.55, 0.5]) bx(0.07, 0.32, 0.07, woodDark, 0, 0.32, sz);
  // wiosła złożone wzdłuż burt
  for (const sx of [-1, 1] as const) {
    add(new THREE.CylinderGeometry(0.028, 0.032, 2.9, 8), woodLight, sx * 0.38, 0.7, -0.2, Math.PI / 2, 0, 0);
    bx(0.15, 0.025, 0.62, woodPale, sx * 0.38, 0.7, 1.5, 0.06);
    bx(0.09, 0.09, 0.14, iron, sx * 0.5, 0.72, -0.3);
  }
  // lina zwinięta na dziobie
  for (let i = 0; i < 3; i++) add(new THREE.TorusGeometry(0.17 - i * 0.03, 0.04, 6, 16), rope, 0.05, 0.68 + i * 0.065, 1.45, Math.PI / 2, 0, 0);
  // skrzynka i tobół na rufie
  bx(0.46, 0.34, 0.4, wood, -0.24, 0.5, -1.35);
  bx(0.5, 0.05, 0.44, woodDark, -0.24, 0.69, -1.35);
  for (const oz of [-0.12, 0.12]) bx(0.47, 0.35, 0.045, brassDark, -0.24, 0.5, -1.35 + oz);
  const sack = add(new THREE.SphereGeometry(0.24, 12, 9), cloth, 0.28, 0.52, -1.3);
  sack.scale.set(1.15, 0.7, 1.0);
  add(new THREE.TorusGeometry(0.1, 0.025, 6, 12), rope, 0.28, 0.64, -1.3, Math.PI / 2, 0, 0);
  // maszt dziobowy z mosiężną latarnią
  const poleZ = 2.1;
  add(new THREE.CylinderGeometry(0.028, 0.04, 1.62, 10), brassDark, 0, 1.42, poleZ);
  add(new THREE.CylinderGeometry(0.06, 0.08, 0.08, 10), brass, 0, 0.68, poleZ);
  bx(0.045, 0.045, 0.42, brassDark, 0, 2.14, poleZ - 0.2);
  // trójkątna chorągiewka na szczycie
  bx(0.02, 0.16, 0.34, cloth, 0, 2.2, poleZ - 0.36);
  // latarnia (wisząca pod ramieniem)
  const lanZ = poleZ - 0.36;
  add(new THREE.CylinderGeometry(0.012, 0.012, 0.16, 5), iron, 0, 2.04, lanZ);
  add(new THREE.CylinderGeometry(0.07, 0.1, 0.05, 10), brass, 0, 1.94, lanZ);
  add(new THREE.CylinderGeometry(0.1, 0.085, 0.05, 10), iron, 0, 1.66, lanZ);
  for (const [ox, oz] of [
    [-0.075, -0.075],
    [0.075, -0.075],
    [-0.075, 0.075],
    [0.075, 0.075],
  ] as const) {
    bx(0.02, 0.24, 0.02, brass, ox, 1.8, lanZ + oz);
  }
  const lanternMat = basicGlow(0xffd489);
  add(new THREE.SphereGeometry(0.075, 10, 8), lanternMat, 0, 1.78, lanZ);
  add(new THREE.SphereGeometry(0.16, 10, 8), basicGlow(0xffb347, 0.16, true), 0, 1.78, lanZ);
  const light = new THREE.PointLight(0xffb45c, 18, 16, 2);
  light.position.set(0, 1.8, lanZ);
  g.add(light);
  return { group: g, lanternMat, light };
}

interface WakePack {
  mesh: THREE.InstancedMesh;
  mat: THREE.MeshBasicMaterial;
}

/** Miękka, poszarpana plama piany (bez tekstury cząstki są ostrymi kwadratami). */
function makeFoamTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, size, size);
  ctx.globalCompositeOperation = 'lighter';
  const r = makeRng(4127);
  for (let i = 0; i < 46; i++) {
    const a = r() * Math.PI * 2;
    const d = Math.sqrt(r()) * 19;
    const rad = 3 + r() * 8;
    const x = size / 2 + Math.cos(a) * d;
    const y = size / 2 + Math.sin(a) * d;
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
    const v = 0.16 + 0.3 * r() * (1 - d / 24);
    g.addColorStop(0, `rgba(255,255,255,${v.toFixed(3)})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildWake(): WakePack {
  const mat = new THREE.MeshBasicMaterial({ map: makeFoamTexture(), color: 0xffffff, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  mat.toneMapped = false;
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), mat, BOAT_WAKE_COUNT);
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const dummy = new THREE.Object3D();
  dummy.position.set(0, -999, 0);
  dummy.scale.setScalar(0.0001);
  dummy.updateMatrix();
  const black = new THREE.Color(0, 0, 0);
  for (let i = 0; i < BOAT_WAKE_COUNT; i++) {
    mesh.setMatrixAt(i, dummy.matrix);
    mesh.setColorAt(i, black);
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  return { mesh, mat };
}

interface RainPack {
  lines: THREE.LineSegments;
  mat: THREE.LineBasicMaterial;
  positions: Float32Array;
  posAttr: THREE.BufferAttribute;
  data: Float32Array;
}

function buildRain(): RainPack {
  const positions = new Float32Array(RAIN_DROPS * 6);
  const data = new Float32Array(RAIN_DROPS * 5);
  const r = makeRng(9102);
  for (let i = 0; i < RAIN_DROPS; i++) {
    const o = i * 5;
    data[o] = (r() - 0.5) * RAIN_BOX.w;
    data[o + 1] = r() * RAIN_BOX.h;
    data[o + 2] = (r() - 0.5) * RAIN_BOX.d;
    data[o + 3] = 24 + r() * 14;
    data[o + 4] = 1.0 + r() * 1.1;
  }
  const geo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(positions, 3);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', posAttr);
  const mat = new THREE.LineBasicMaterial({ color: 0xc9d6dc, transparent: true, opacity: 0, depthWrite: false });
  mat.toneMapped = false;
  const lines = new THREE.LineSegments(geo, mat);
  lines.frustumCulled = false;
  lines.visible = false;
  lines.renderOrder = 4;
  return { lines, mat, positions, posAttr, data };
}

interface BirdRuntime {
  cx: number;
  cz: number;
  baseY: number;
  radius: number;
  height: number;
  omega: number;
  phase: number;
  flapSpeed: number;
  size: number;
}

interface BirdsPack {
  group: THREE.Group;
  bodyIM: THREE.InstancedMesh;
  wingIM: THREE.InstancedMesh;
  birds: BirdRuntime[];
}

/** 24 wrony krążące wysoko nad Archipelagiem, ZK „Solnik” i Latarnią Rzeczną. */
function buildBirds(): BirdsPack {
  const r = makeRng(9313);
  const birds: BirdRuntime[] = [];
  const flocks: Array<[number, number, number]> = [
    [-260, -80, 34],
    [-310, 175, 32],
    [255, 255, 34],
  ];
  flocks.forEach(([cx, cz, y], fi) => {
    for (let k = 0; k < 8; k++) {
      birds.push({
        cx,
        cz,
        baseY: y,
        radius: 16 + r() * 30,
        height: r() * 9,
        omega: (0.13 + r() * 0.1) * (fi % 2 === 0 ? 1 : -1),
        phase: r() * Math.PI * 2,
        flapSpeed: 4.4 + r() * 2.4,
        size: 0.85 + r() * 0.55,
      });
    }
  });
  const n = birds.length;
  // sylwetka: wydłużone ciało + skrzydła (trójkąty)
  const bodyGeo = new THREE.BoxGeometry(0.22, 0.14, 0.95);
  bodyGeo.translate(0, 0, 0.02);
  const wingGeo = new THREE.BufferGeometry();
  wingGeo.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([0, 0, 0.28, 1.55, 0.06, -0.06, 0.3, 0.02, -0.42, 0, 0, 0.28, 0.3, 0.02, -0.42, 1.55, 0.06, -0.06], 3),
  );
  wingGeo.computeVertexNormals();
  const bodyMat = new THREE.MeshBasicMaterial({ color: 0x1b1d20 });
  const wingMat = new THREE.MeshBasicMaterial({ color: 0x1d1f22, side: THREE.DoubleSide });
  const bodyIM = new THREE.InstancedMesh(bodyGeo, bodyMat, n);
  const wingIM = new THREE.InstancedMesh(wingGeo, wingMat, n * 2);
  bodyIM.frustumCulled = false;
  wingIM.frustumCulled = false;
  bodyIM.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  wingIM.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const group = new THREE.Group();
  group.name = 'birds';
  group.add(bodyIM);
  group.add(wingIM);
  return { group, bodyIM, wingIM, birds };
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
//  WALKA: stałe, modele przeciwników, pasek HP, pociski, cząsteczki
// ─────────────────────────────────────────────────────────────────────────────

const DODGE_TIME = 0.3;
const DODGE_SPEED = 26;
const DODGE_INVULN = 0.38;
const HP_REGEN_DELAY = 6;
const FX_COUNT = 160;

interface EnemyTraits {
  radius: number;
  chestY: number;
  height: number;
  barHeight: number;
  mass: number;
  maxDepth: number;
}

const ENEMY_TRAITS: Record<EnemyKind, EnemyTraits> = {
  boss_dzwonnik: { radius: 1.45, chestY: 2.5, height: 4.1, barHeight: 2.35, mass: 0.12, maxDepth: 2.0 },
  boss_naczelnik: { radius: 0.85, chestY: 2.1, height: 3.2, barHeight: 2.35, mass: 0.18, maxDepth: 1.2 },
  topielec: { radius: 0.74, chestY: 1.15, height: 1.95, barHeight: 2.55, mass: 1.2, maxDepth: 1.6 },
  bezimie: { radius: 0.5, chestY: 1.45, height: 2.3, barHeight: 2.9, mass: 0.85, maxDepth: 1.0 },
  stroz_wyrobisk: { radius: 0.98, chestY: 1.75, height: 3.25, barHeight: 4.05, mass: 0.42, maxDepth: 1.0 },
};

interface GlowEntry {
  mat: THREE.MeshBasicMaterial;
  r: number;
  g: number;
  b: number;
}

interface EnemyRig {
  root: THREE.Group;
  body: THREE.Group;
  armL: THREE.Group;
  armR: THREE.Group;
  armRestX: number;
  armWindupX: number;
  armSwing: number;
  armStun: number;
  armSpread: number;
  armWindupSpread: number;
  leanBase: number;
  leanWindup: number;
  leanSwing: number;
  glow: GlowEntry[];
  auraMat: THREE.MeshBasicMaterial | null;
  auraBase: number;
  burnGlow: THREE.Mesh;
  ring: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  glitch: boolean;
}

/** Geometrie brył wspólnych liczą się raz (models/Sculpt), materiały ma każda sztuka własne. */
function buildEnemyRig(kind: EnemyKind): EnemyRig {
  const root = new THREE.Group();
  root.name = `enemy-${kind}`;
  const body = new THREE.Group();
  root.add(body);
  const glow: GlowEntry[] = [];
  const addGlow = (mat: THREE.MeshBasicMaterial, r: number, g: number, b: number): THREE.MeshBasicMaterial => {
    mat.color.setRGB(r, g, b);
    glow.push({ mat, r, g, b });
    return mat;
  };
  const mk = (
    parent: THREE.Object3D,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x = 0,
    y = 0,
    z = 0,
    rx = 0,
    ry = 0,
    rz = 0,
    sx = 1,
    sy = 1,
    sz = 1,
  ): THREE.Mesh => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    m.scale.set(sx, sy, sz);
    parent.add(m);
    return m;
  };
  let armL = new THREE.Group();
  let armR = new THREE.Group();
  let armRestX = -0.25;
  let armWindupX = -2.3;
  let armSwing = 1.5;
  let armStun = 0.5;
  let armSpread = 0.14;
  let armWindupSpread = 0.3;
  let leanBase = 0.05;
  let leanWindup = -0.22;
  let leanSwing = 0.26;
  let auraMat: THREE.MeshBasicMaterial | null = null;
  let auraBase = 0;
  let glitch = false;

  /** bryły z rzeźbiarni mają kolor w wierzchołkach */
  const skin = (roughness: number, metalness = 0, rim = 0, rimStrength = 0.2, side: THREE.Side = THREE.FrontSide): THREE.MeshStandardMaterial => {
    const m = stdMat(0xffffff, roughness, metalness, { vertexColors: true, side });
    if (rim) addRimGlow(m, rim, rimStrength);
    return m;
  };

  if (kind === 'topielec') {
    // ── TOPIELEC SOLNY: ciężka, przygarbiona sylwetka z mułu i soli, żarzące się pęknięcia
    const flesh = creatureSkin(skin(0.5, 0.05, 0x6f9a86, 0.16), 'szlam');
    const wet = skin(0.8, 0, 0, 0, THREE.DoubleSide);
    const crystal = skin(0.28, 0.05, 0xbfe0d0, 0.2);
    const tooth = stdMat(0xcfc7ab, 0.7);
    const glowGreen = basicGlow(0x7fa872);
    const glowAmber = basicGlow(0xc8a258);
    const MUD = 0x3f4534, DARK = 0x262c24, WET = 0x35443e, PALE = 0x7d8472;

    // jedna ciągła bryła: napuchnięty brzuch, żebra, garb i kark wrośnięty w barki
    mk(body, sculpted('topielec-tors', () => {
      const lumps: Lump[] = [
        { a: [0, -0.18, 0.04], b: [0, 0.3, 0.02], ra: 0.47, rb: 0.5, flat: 0.9, hex: MUD },
        { a: [0.05, 0.02, 0.24], ra: 0.36, hex: PALE },
        { a: [-0.42, 0.62, -0.06], b: [0.42, 0.66, -0.06], ra: 0.3, hex: DARK },
        { a: [0.05, 0.76, -0.24], ra: 0.4, hex: DARK },
        { a: [-0.28, 0.7, -0.34], ra: 0.24, hex: WET },
        { a: [0, 0.6, 0.18], b: [0, 0.6, 0.44], ra: 0.2, rb: 0.24, hex: WET },
        // brew i szczęka
        { a: [-0.13, 0.74, 0.58], b: [0.13, 0.74, 0.58], ra: 0.07, hex: DARK },
        { a: [0, 0.4, 0.5], b: [0, 0.42, 0.6], ra: 0.13, rb: 0.1, hex: PALE },
        { a: [0, 0.505, 0.66], ra: 0.105, flat: 1.3, cut: true, hex: 0 },
        { a: [-0.11, 0.645, 0.7], ra: 0.062, cut: true, hex: 0 },
        { a: [0.11, 0.645, 0.7], ra: 0.056, cut: true, hex: 0 },
      ];
      for (const sx of [-1, 1]) {
        lumps.push({ a: [sx * 0.24, -0.4, 0.02], b: [sx * 0.29, -0.72, 0.08], ra: 0.23, rb: 0.17, hex: MUD });
        lumps.push({ a: [sx * 0.29, -0.72, 0.08], b: [sx * 0.3, -1.0, -0.02], ra: 0.16, rb: 0.15, hex: DARK });
        lumps.push({ a: [sx * 0.3, -1.06, 0], b: [sx * 0.34, -1.08, 0.28], ra: 0.12, rb: 0.09, hex: DARK });
        // żebra prześwitujące przez skórę
        for (let r = 0; r < 4; r++) lumps.push({ a: [sx * 0.12, 0.46 - r * 0.12, 0.44 - r * 0.005], b: [sx * 0.42, 0.38 - r * 0.12, 0.2], ra: 0.035, hex: PALE });
      }
      return sculpt(lumps, { cell: 0.045, blend: 0.17, bump: 0.035, bumpScale: 7, crust: 0xd9d6c4, crustAmount: 0.34, cavity: 0.75, seed: 4 });
    }), flesh);
    for (const [ox, oy, oz, size, seed, rx, rz] of [
      [-0.26, 1.0, -0.36, 0.5, 3, -0.5, 0.35],
      [0.14, 1.1, -0.3, 0.66, 8, -0.3, -0.2],
      [0.46, 0.88, -0.2, 0.4, 13, -0.2, -0.7],
      [-0.52, 0.82, -0.08, 0.34, 21, 0, 0.8],
    ] as const) mk(body, sculpted(`druza-${size}-${seed}`, () => crystalCluster(size, 7, seed)), crystal, ox, oy, oz, rx, 0, rz);
    for (let k = 0; k < 7; k++) mk(body, new THREE.ConeGeometry(0.014, 0.06 + (k % 3) * 0.02, 5), tooth, -0.075 + k * 0.025, k % 2 ? 0.545 : 0.47, 0.665 - Math.abs(k - 3) * 0.008, k % 2 ? Math.PI : 0);
    mk(body, new THREE.SphereGeometry(0.036, 10, 8), addGlow(glowGreen, 0.62, 0.86, 0.55), -0.11, 0.645, 0.63);
    mk(body, new THREE.SphereGeometry(0.03, 10, 8), addGlow(glowAmber, 0.95, 0.76, 0.4), 0.11, 0.645, 0.635);
    // żarzące się pęknięcia: łamane żyłki na brzuchu i boku
    for (const [ox, oy, oz, len, rz, ry] of [
      [-0.1, 0.17, 0.585, 0.2, 0.5, -0.1], [-0.03, 0.02, 0.605, 0.17, -0.5, 0], [0.06, -0.12, 0.59, 0.16, 0.7, 0.1], [0.15, 0.08, 0.575, 0.13, -0.9, 0.25],
      [0.33, 0.22, 0.42, 0.18, 0.3, 0.8], [-0.36, 0.1, 0.4, 0.16, -0.4, -0.8],
    ] as const) mk(body, new THREE.OctahedronGeometry(0.5, 0), addGlow(basicGlow(0x7fa872), 0.42, 0.66, 0.38), ox, oy, oz, 0, ry, rz, 0.026, len, 0.02);
    // wodorosty i strzępy sieci zwisające z barków i bioder
    for (let k = 0; k < 15; k++) {
      const a = k * 2.4, high = k % 3 !== 0;
      mk(body, sculpted(`wodorost-${k % 5}`, () => strand(0.62 + (k % 5) * 0.11, 0.035, [0x5c6340, 0x46512f, 0x6e6c3e][k % 3], k * 1.3)), wet, Math.sin(a) * (high ? 0.52 : 0.44), high ? 0.66 : -0.1, Math.cos(a) * 0.34 - (high ? 0.1 : 0), 0, a, 0);
    }
    // ciężkie ramiona (pivoty w barkach): jedno zmutowane, z naroślą soli
    for (const side of [-1, 1] as const) {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.64, 0.46, 0.12);
      body.add(pivot);
      mk(pivot, sculpted(`topielec-ramie-${side}`, () => {
        const big = side > 0 ? 1.18 : 1;
        const lumps: Lump[] = [
          { a: [-side * 0.1, 0.1, -0.08], ra: 0.23, hex: DARK },
          { a: [0, 0, 0], b: [side * 0.07, -0.44, -0.03], ra: 0.17 * big, rb: 0.12 * big, hex: MUD },
          { a: [side * 0.07, -0.44, -0.03], b: [0, -0.84, 0.1], ra: 0.125 * big, rb: 0.17 * big, hex: MUD },
          { a: [0, -0.92, 0.13], ra: 0.15 * big, flat: 0.8, hex: WET },
        ];
        for (let k = 0; k < 4; k++) {
          const x = (k - 1.5) * 0.085 * big;
          lumps.push({ a: [x, -1.0, 0.16], b: [x * 1.35, -1.17, 0.21], ra: 0.05 * big, rb: 0.038, hex: DARK });
          lumps.push({ a: [x * 1.35, -1.17, 0.21], b: [x * 1.3, -1.29, 0.31], ra: 0.036, rb: 0.012, hex: PALE });
        }
        return sculpt(lumps, { cell: 0.036, blend: 0.1, bump: 0.024, bumpScale: 8, crust: 0xd9d6c4, crustAmount: 0.3, cavity: 0.7, seed: 11 + side });
      }), flesh);
      mk(pivot, sculpted(`druza-b${side}`, () => crystalCluster(0.26, 5, 40 + side)), crystal, side * 0.16, -0.58, -0.04, 0, 0, -side * 1.2);
      mk(pivot, new THREE.OctahedronGeometry(0.5, 0), addGlow(basicGlow(0x7fa872), 0.42, 0.66, 0.38), side * 0.05, -0.3, 0.15, 0, 0, side * 0.25, 0.026, 0.26, 0.02);
      for (let k = 0; k < 3; k++) mk(pivot, sculpted(`wodorost-${k}`, () => strand(0.6, 0.035, 0x5c6340, k)), wet, side * 0.06, -0.35 - k * 0.1, -0.08, 0, k * 2, 0, 1, 0.7, 1);
      if (side < 0) armL = pivot;
      else armR = pivot;
    }
    armRestX = -0.42;
    armWindupX = -2.35;
    armSwing = 1.75;
    armStun = 0.6;
    armSpread = 0.16;
    armWindupSpread = 0.26;
    leanBase = 0.16;
    leanWindup = -0.3;
    leanSwing = 0.34;
  } else if (kind === 'bezimie') {
    // ── BEZIMIĘ Z EWIDENCJI: wysoka, smukła, przemoczony płaszcz, brak twarzy, mglista aureola
    const cloth = creatureSkin(skin(0.6, 0.08, 0x7f98a6, 0.17, THREE.DoubleSide), 'tkanina');
    const voidMat = new THREE.MeshBasicMaterial({ color: 0x020304 });
    const paper = stdMat(0x8f8872, 0.95, 0, { side: THREE.DoubleSide });
    const pale = skin(0.7, 0, 0x9fb4be, 0.12);
    const brass = stdMat(0xb8933f, 0.35, 0.8);
    const aura = basicGlow(0xa9bcc4, 0.12, true);
    // aureola gaśnie ku krawędzi kuli — bez tego wyglądała jak szklany hełm
    aura.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying float vRim;')
        .replace('#include <project_vertex>', '#include <project_vertex>\n  vRim = abs(dot(normalize(normalMatrix * normal), normalize(mvPosition.xyz)));');
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vRim;')
        .replace('#include <opaque_fragment>', 'diffuseColor.a *= vRim * vRim * vRim;\n#include <opaque_fragment>');
    };
    aura.customProgramCacheKey = () => 'aura-miekka';
    auraMat = aura;
    auraBase = 0.12;

    // przemoczony płaszcz: fałdy pogłębiają się ku dołowi, brzeg w strzępach
    mk(body, sculpted('bezimie-plaszcz', () => drape([
      [0.98, 0.13, 0.12, 0], [0.9, 0.34, 0.17, 0.02], [0.7, 0.37, 0.2, 0.05], [0.3, 0.27, 0.2, 0.09], [-0.1, 0.32, 0.27, 0.13], [-0.6, 0.45, 0.4, 0.16], [-1.02, 0.56, 0.52, 0.19],
    ], { folds: 11, hex: 0x28313a, hem: 0x0f1317, ragged: 0.4, slit: 0.32, seed: 3, lean: -0.05 })), cloth);
    // pelerynka na barkach
    mk(body, sculpted('bezimie-pelerynka', () => drape([
      [1.06, 0.12, 0.12, 0], [0.98, 0.34, 0.2, 0.03], [0.82, 0.47, 0.27, 0.08], [0.56, 0.5, 0.32, 0.12],
    ], { folds: 9, hex: 0x323d47, hem: 0x171d22, ragged: 0.2, slit: 0.25, seed: 8 })), cloth);
    // dokumenty wszyte w płaszcz, odgięte jak mokre kartki
    for (let k = 0; k < 13; k++) {
      const an = (k % 2 ? 1 : -1) * (0.15 + (k * 0.37) % 1.1), y = 0.5 - k * 0.115;
      const r = 0.27 + Math.max(0, 0.45 - y) * 0.2;
      const g = new THREE.PlaneGeometry(0.13, 0.18, 1, 3);
      const gp = g.getAttribute('position');
      for (let i = 0; i < gp.count; i++) gp.setZ(i, (0.09 - gp.getY(i)) ** 2 * 1.6);
      g.computeVertexNormals();
      const m = mk(body, g, paper, Math.sin(an) * r * 1.12, y, Math.cos(an) * r * 1.1, 0, an, ((k * 0.7) % 1 - 0.5) * 0.7);
      m.rotation.order = 'YXZ';
      mk(body, new THREE.SphereGeometry(0.013, 6, 5), brass, Math.sin(an) * (r * 1.12 + 0.012), y + 0.07, Math.cos(an) * (r * 1.1 + 0.012));
    }
    // kaptur z pustką zamiast twarzy: wydrążona bryła, w środku tylko czerń
    mk(body, sculpted('bezimie-kaptur', () => sculpt([
      { a: [0, 1.36, -0.02], b: [0, 1.5, -0.08], ra: 0.23, rb: 0.2, hex: 0x323d47 },
      { a: [0, 1.6, -0.12], b: [0, 1.62, -0.3], ra: 0.13, rb: 0.04, hex: 0x28313a },
      { a: [0, 1.06, -0.04], b: [0, 1.22, -0.03], ra: 0.17, rb: 0.2, hex: 0x28313a },
      { a: [0, 1.33, 0.2], b: [0, 1.46, 0.2], ra: 0.15, rb: 0.12, flat: 1.5, cut: true, hex: 0 },
    ], { cell: 0.032, blend: 0.12, bump: 0.012, bumpScale: 9, cavity: 0.8, seed: 6 })), cloth);
    mk(body, new THREE.SphereGeometry(0.17, 16, 12), voidMat, 0, 1.38, 0.0, 0, 0, 0, 0.92, 1.25, 0.8);
    // dwa ledwie widoczne odblaski w głębi kaptura
    for (const sx of [-0.055, 0.055]) mk(body, new THREE.SphereGeometry(0.011, 6, 5), addGlow(basicGlow(0xb9d2dc), 0.7, 0.85, 0.92), sx, 1.41, 0.142);
    // strzępy ciągnące się za rąbkiem
    for (let k = 0; k < 10; k++) {
      const a = k * 0.63 + 0.3;
      mk(body, sculpted(`strzep-${k % 4}`, () => strand(0.34 + (k % 4) * 0.08, 0.05, 0x1b2228, k * 2.1)), cloth, Math.sin(a) * 0.5, -0.78, Math.cos(a) * 0.45 - 0.05, 0, a, 0);
    }
    // mglista aureola
    mk(body, new THREE.SphereGeometry(0.52, 16, 12), aura, 0, 1.38, 0, 0, 0, 0, 1.0, 1.2, 1.0);
    mk(body, new THREE.SphereGeometry(0.86, 14, 10), basicGlow(0xa9bcc4, 0.05, true), 0, 1.25, 0, 0, 0, 0, 1.0, 1.15, 1.0);
    // długie, chude ramiona w luźnych rękawach, z nienaturalnie długimi palcami
    for (const side of [-1, 1] as const) {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.42, 0.86, 0);
      body.add(pivot);
      mk(pivot, sculpted('bezimie-rekaw', () => drape([
        [0.08, 0.05, 0.06, 0], [0.02, 0.11, 0.12, 0.03], [-0.4, 0.09, 0.1, 0.1], [-0.75, 0.11, 0.13, 0.14], [-0.98, 0.16, 0.19, 0.2],
      ], { folds: 6, hex: 0x28313a, hem: 0x12171b, ragged: 0.25, seed: 5, lean: 0.06 })), cloth);
      mk(pivot, sculpted('bezimie-dlon', () => {
        const lumps: Lump[] = [{ a: [0, -0.8, 0.04], b: [0, -1.08, 0.06], ra: 0.035, rb: 0.04, hex: 0xa9a593 }, { a: [0, -1.14, 0.07], ra: 0.055, flat: 0.6, hex: 0xbfb8a4 }];
        for (let k = 0; k < 4; k++) {
          const x = (k - 1.5) * 0.028;
          lumps.push({ a: [x, -1.18, 0.075], b: [x * 1.6, -1.34, 0.1], ra: 0.014, rb: 0.012, hex: 0xbfb8a4 }, { a: [x * 1.6, -1.34, 0.1], b: [x * 1.7, -1.5, 0.17], ra: 0.012, rb: 0.005, hex: 0x6e6a5c });
        }
        return sculpt(lumps, { cell: 0.013, blend: 0.03, cavity: 0.5, seed: 2 });
      }), pale);
      if (side < 0) armL = pivot;
      else armR = pivot;
    }
    armRestX = -0.18;
    armWindupX = -2.2;
    armSwing = 1.9;
    armStun = 0.55;
    armSpread = 0.12;
    armWindupSpread = 0.3;
    leanBase = 0.04;
    leanWindup = -0.16;
    leanSwing = 0.2;
    glitch = true;
    body.position.y = 0.04;
  } else if (kind === 'boss_dzwonnik') {
    // ── DZWONNIK ZATOPIONEJ WIEŻY: habit z wodorostów, mosiężny dzwon na plecach i w dłoniach
    const habit = creatureSkin(skin(0.85, 0, 0x5f8f80, 0.2, THREE.DoubleSide), 'tkanina');
    const wet = skin(0.85, 0, 0, 0, THREE.DoubleSide);
    const crystal = skin(0.28, 0.05, 0xbfe0d0, 0.2);
    const brass = stdMat(0xc19a45, 0.32, 0.85, { emissive: 0x241803 });
    const brassDark = stdMat(0x7a6128, 0.42, 0.8);
    mk(body, sculpted('dzwonnik-habit', () => drape([
      [1.12, 0.3, 0.26, 0], [0.98, 0.7, 0.42, 0.03], [0.6, 0.6, 0.46, 0.06], [0.12, 0.5, 0.44, 0.09], [-0.4, 0.62, 0.58, 0.12], [-1.14, 0.84, 0.8, 0.15],
    ], { folds: 13, hex: 0x3a4a3e, hem: 0x141b17, ragged: 0.35, slit: 0.2, seed: 12 })), habit);
    mk(body, sculpted('dzwonnik-kaptur', () => sculpt([
      { a: [-0.5, 0.98, -0.12], b: [0.5, 0.98, -0.12], ra: 0.32, hex: 0x26322a },
      { a: [0, 1.16, -0.2], ra: 0.4, hex: 0x222c26 },
      { a: [0, 1.32, 0.12], b: [0, 1.46, 0.08], ra: 0.32, rb: 0.27, hex: 0x3a4a3e },
      { a: [0, 1.66, -0.02], b: [0, 1.62, -0.24], ra: 0.14, rb: 0.05, hex: 0x3a4a3e },
      { a: [0, 1.3, 0.42], b: [0, 1.44, 0.4], ra: 0.19, rb: 0.16, flat: 1.4, cut: true, hex: 0 },
    ], { cell: 0.05, blend: 0.2, bump: 0.03, bumpScale: 6, crust: 0xcfcdb8, crustAmount: 0.24, cavity: 0.8, seed: 14 })), habit);
    mk(body, new THREE.SphereGeometry(0.2, 14, 10), new THREE.MeshBasicMaterial({ color: 0x030504 }), 0, 1.36, 0.17);
    for (const sx of [-0.08, 0.08]) mk(body, new THREE.SphereGeometry(0.038, 10, 8), addGlow(basicGlow(0xffc457), 1.0, 0.74, 0.3), sx, 1.4, 0.35);
    // sznur z węzłami w pasie
    mk(body, new THREE.TorusGeometry(0.5, 0.035, 8, 36), brassDark, 0, 0.12, 0, Math.PI / 2, 0, 0, 1.04, 0.94, 1);
    for (const [x, len] of [[0.12, 0.62], [0.2, 0.48]] as const) mk(body, sculpted(`sznur-${len}`, () => strand(len, 0.03, 0x8a7846, len * 9)), wet, x, 0.1, 0.5);
    // wielki dzwon na jarzmie nad plecami
    mk(body, new THREE.BoxGeometry(1.5, 0.14, 0.16), brassDark, 0, 1.78, -0.55);
    for (const sx of [-0.62, 0.62]) mk(body, new THREE.BoxGeometry(0.11, 1.0, 0.11), brassDark, sx, 1.3, -0.52);
    mk(body, new THREE.LatheGeometry([[0, 0.5], [0.1, 0.49], [0.19, 0.43], [0.235, 0.3], [0.26, 0.05], [0.33, -0.16], [0.46, -0.32], [0.56, -0.38], [0.57, -0.42], [0.5, -0.42], [0.36, -0.24], [0.2, 0.2]].map(([x, y]) => new THREE.Vector2(x, y)), 40), brass, 0, 1.32, -0.68);
    for (const y of [0.3, 0.24, -0.2]) mk(body, new THREE.TorusGeometry(y > 0 ? 0.245 : 0.37, 0.014, 6, 36), brassDark, 0, 1.32 + y, -0.68, Math.PI / 2);
    mk(body, new THREE.TorusGeometry(0.07, 0.025, 8, 16), brassDark, 0, 1.84, -0.62);
    mk(body, new THREE.SphereGeometry(0.11, 10, 8), addGlow(basicGlow(0xd89a3c), 0.7, 0.5, 0.2), 0, 0.92, -0.62);
    for (let i = 0; i < 22; i++) {
      const a = i * 2.4, r = i % 2 ? 0.62 : 0.5;
      mk(body, sculpted(`dz-wodorost-${i % 6}`, () => strand(0.7 + (i % 6) * 0.13, 0.045, [0x56603a, 0x3f4a2c, 0x6a6a3c][i % 3], i * 1.9)), wet, Math.sin(a) * r, i % 2 ? 0.98 : 0.05, Math.cos(a) * r * 0.72 - 0.05, 0, a, 0);
    }
    for (const [ox, oy, size, seed, rz] of [[-0.66, 1.22, 0.5, 51, 0.6], [0.68, 1.2, 0.44, 57, -0.65], [0.36, 1.32, 0.3, 63, -0.2]] as const) {
      mk(body, sculpted(`druza-${size}-${seed}`, () => crystalCluster(size, 7, seed)), crystal, ox, oy, -0.08, 0, 0, rz);
    }
    for (const side of [-1, 1] as const) {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.74, 0.9, 0.05);
      body.add(pivot);
      mk(pivot, sculpted('dzwonnik-rekaw', () => drape([
        [0.14, 0.1, 0.1, 0], [0.04, 0.21, 0.22, 0.03], [-0.4, 0.19, 0.21, 0.09], [-0.86, 0.27, 0.31, 0.15],
      ], { folds: 7, hex: 0x3a4a3e, hem: 0x18201b, ragged: 0.25, seed: 9 })), habit);
      mk(pivot, sculpted('dzwonnik-dlon', () => {
        const lumps: Lump[] = [{ a: [0, -0.6, 0], b: [0, -0.92, 0.06], ra: 0.09, rb: 0.1, hex: 0x5a6654 }, { a: [0, -0.99, 0.08], ra: 0.14, flat: 0.85, hex: 0x6c7763 }];
        for (let k = 0; k < 4; k++) lumps.push({ a: [(k - 1.5) * 0.07, -1.05, 0.16], b: [(k - 1.5) * 0.075, -1.14, 0.06], ra: 0.042, rb: 0.035, hex: 0x4c5646 });
        return sculpt(lumps, { cell: 0.03, blend: 0.07, bump: 0.015, bumpScale: 9, crust: 0xd9d6c4, crustAmount: 0.25, cavity: 0.7, seed: 3 });
      }), habit);
      if (side < 0) armL = pivot;
      else {
        armR = pivot;
        // ręczny dzwon-młot
        mk(pivot, new THREE.CylinderGeometry(0.045, 0.045, 0.62, 10), brassDark, 0, -1.02, 0.12, 0.7);
        mk(pivot, new THREE.LatheGeometry([[0, 0.24], [0.1, 0.235], [0.15, 0.18], [0.17, 0.05], [0.22, -0.12], [0.33, -0.22], [0.35, -0.25], [0.3, -0.25], [0.2, -0.1], [0.12, 0.15]].map(([x, y]) => new THREE.Vector2(x, y)), 28), brass, 0, -1.3, 0.36, 0.7);
      }
    }
    armRestX = -0.2;
    armWindupX = -2.7;
    armSwing = 2.1;
    armStun = 0.4;
    armSpread = 0.12;
    armWindupSpread = 0.2;
    leanBase = 0.08;
    leanWindup = -0.26;
    leanSwing = 0.36;
    root.scale.setScalar(1.8);
  } else if (kind === 'boss_naczelnik') {
    // ── NACZELNIK BEZ TWARZY: wysoki płaszcz służbowy, czapka z otokiem, gładka twarz
    const coat = stdMat(0x2a3138, 0.7, 0.08);
    const coatDark = stdMat(0x161b20, 0.75, 0.1);
    const belt = stdMat(0x120d09, 0.6);
    const face = stdMat(0xcfc9b8, 0.55);
    const red = stdMat(0x6e1f1a, 0.8);
    const brass = stdMat(0xb8933f, 0.35, 0.8);
    const cloth = creatureSkin(skin(0.72, 0.06, 0x7f98a6, 0.14, THREE.DoubleSide), 'tkanina');
    mk(body, sculpted('naczelnik-plaszcz', () => drape([
      [1.3, 0.13, 0.12, 0], [1.22, 0.42, 0.2, 0], [1.0, 0.45, 0.25, 0.02], [0.44, 0.33, 0.27, 0.05], [0.2, 0.38, 0.32, 0.08], [-0.4, 0.5, 0.45, 0.11], [-1.12, 0.62, 0.58, 0.14],
    ], { folds: 10, hex: 0x36404a, hem: 0x1a2026, ragged: 0.05, slit: 0.22, seed: 17 })), cloth);
    // postawiony kołnierz i klapy
    mk(body, sculpted('naczelnik-kolnierz', () => drape([[1.5, 0.235, 0.22, 0.02], [1.36, 0.19, 0.18, 0.02], [1.24, 0.2, 0.17, 0]], { folds: 5, hex: 0x1d242b, hem: 0x2a3138, slit: 0, seed: 2 })), cloth);
    for (const side of [-1, 1]) mk(body, new THREE.BoxGeometry(0.13, 0.46, 0.025), coatDark, side * 0.09, 1.02, 0.27, 0.1, side * 0.25, side * 0.3);
    for (const side of [-1, 1]) mk(body, new THREE.BoxGeometry(0.24, 0.05, 0.3), red, side * 0.4, 1.29, 0);
    mk(body, new THREE.CylinderGeometry(0.37, 0.37, 0.12, 16), belt, 0, 0.42, 0);
    mk(body, new THREE.BoxGeometry(0.14, 0.11, 0.05), brass, 0, 0.42, 0.37);
    for (let i = 0; i < 4; i++) mk(body, new THREE.SphereGeometry(0.032, 8, 6), brass, 0.07, 1.06 - i * 0.17, 0.39 - i * 0.015);
    mk(body, sculpted('naczelnik-glowa', () => sculpt([
      { a: [0, 1.6, 0], ra: 0.2, hex: 0xcfc9b8 },
      { a: [0, 1.46, 0.05], ra: 0.145, hex: 0xc4bdab },
      { a: [0, 1.25, -0.02], b: [0, 1.42, 0], ra: 0.1, hex: 0xb5ae9c },
      { a: [0, 1.52, 0.19], b: [0, 1.6, 0.16], ra: 0.028, hex: 0xcfc9b8 },
      { a: [-0.19, 1.54, 0], ra: 0.04, hex: 0xc4bdab }, { a: [0.19, 1.54, 0], ra: 0.04, hex: 0xc4bdab },
      // zarys oczodołów pod gładką skórą
      { a: [-0.075, 1.575, 0.235], ra: 0.05, cut: true, hex: 0 }, { a: [0.075, 1.575, 0.235], ra: 0.05, cut: true, hex: 0 },
    ], { cell: 0.026, blend: 0.09, bump: 0.004, bumpScale: 9, cavity: 0.9, seed: 1 })), skin(0.5, 0, 0xcfd6da, 0.08));
    mk(body, new THREE.LatheGeometry([[0.225, -0.1], [0.23, -0.02], [0.33, 0.07], [0.34, 0.1], [0.3, 0.13], [0, 0.15]].map(([x, y]) => new THREE.Vector2(x, y)), 32), coatDark, 0, 1.8, 0, -0.08);
    mk(body, new THREE.CylinderGeometry(0.238, 0.234, 0.06, 32), red, 0, 1.745, 0);
    mk(body, new THREE.CylinderGeometry(0.25, 0.27, 0.022, 24, 1, false, -1.05, 2.1), belt, 0, 1.69, 0.09, 0.28);
    mk(body, new THREE.SphereGeometry(0.04, 8, 6), addGlow(basicGlow(0xffdc8a), 0.95, 0.78, 0.4), 0, 1.82, 0.28);
    for (const sx of [-0.17, 0.17]) mk(body, new THREE.BoxGeometry(0.2, 0.3, 0.3), belt, sx, -1.0, 0.04);
    for (const side of [-1, 1] as const) {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.52, 1.08, 0);
      body.add(pivot);
      mk(pivot, sculpted('naczelnik-rekaw', () => drape([
        [0.14, 0.05, 0.06, 0], [0.06, 0.12, 0.13, 0.02], [-0.35, 0.1, 0.12, 0.06], [-0.62, 0.095, 0.115, 0.1], [-1.16, 0.105, 0.12, 0.05],
      ], { folds: 5, hex: 0x36404a, hem: 0x1a2026, seed: 21, lean: 0.05 })), cloth);
      mk(pivot, new THREE.CylinderGeometry(0.115, 0.12, 0.1, 20), red, 0, -1.08, 0.05);
      mk(pivot, sculpted('naczelnik-dlon', () => {
        const lumps: Lump[] = [{ a: [0, -1.1, 0.05], b: [0, -1.26, 0.06], ra: 0.055, rb: 0.065, hex: 0x15110d }];
        for (let k = 0; k < 4; k++) lumps.push({ a: [(k - 1.5) * 0.034, -1.3, 0.07], b: [(k - 1.5) * 0.036, -1.42, 0.1], ra: 0.021, rb: 0.017, hex: 0x1d1712 });
        lumps.push({ a: [-0.05, -1.24, 0.08], b: [-0.06, -1.33, 0.14], ra: 0.022, rb: 0.018, hex: 0x1d1712 });
        return sculpt(lumps, { cell: 0.018, blend: 0.035, cavity: 0.6, seed: 2 });
      }), skin(0.45, 0.05));
      if (side < 0) armL = pivot;
      else {
        armR = pivot;
        mk(pivot, new THREE.CylinderGeometry(0.035, 0.035, 0.8, 8), belt, 0, -1.5, 0.18, 0.65);
      }
    }
    armRestX = -0.14;
    armWindupX = -2.4;
    armSwing = 1.9;
    armStun = 0.5;
    armSpread = 0.1;
    armWindupSpread = 0.34;
    leanBase = 0.02;
    leanWindup = -0.14;
    leanSwing = 0.3;
    root.scale.setScalar(1.36);
  } else {
    // ── STRÓŻ WYROBISK: masywna elitarna sylwetka (skala 1.38×), kryształy soli, mosiężny łańcuch z dzwonem
    const rock = creatureSkin(skin(0.94, 0, 0x8fa39b, 0.1), 'skala');
    const crystal = skin(0.22, 0.08, 0xcfeee6, 0.3);
    const brass = stdMat(0xb8933f, 0.35, 0.8);
    const brassDark = stdMat(0x7a6128, 0.42, 0.8);
    const iron = stdMat(0x22252a, 0.55, 0.7);
    const glowEye = basicGlow(0xffb347);
    const STONE = 0x4a453a, LIGHT = 0x6a6350, DEEP = 0x2c2a25;

    // skalne cielsko: zlepione, popękane bloki z jednego odlewu
    mk(body, sculpted('stroz-tors', () => {
      const lumps: Lump[] = [
        { a: [0, 0.62, -0.02], box: [0.6, 0.42, 0.36], ra: 0.14, hex: STONE },
        { a: [0, 0.16, 0], box: [0.44, 0.24, 0.29], ra: 0.1, hex: DEEP },
        { a: [0, -0.12, 0], box: [0.52, 0.17, 0.34], ra: 0.08, hex: LIGHT },
        { a: [-0.28, 0.72, 0.32], box: [0.25, 0.22, 0.13], ra: 0.09, hex: LIGHT },
        { a: [0.28, 0.72, 0.32], box: [0.25, 0.22, 0.13], ra: 0.09, hex: LIGHT },
        { a: [0, 1.02, -0.22], box: [0.42, 0.22, 0.26], ra: 0.14, hex: STONE },
        { a: [0, 1.2, 0.1], box: [0.2, 0.18, 0.2], ra: 0.08, hex: DEEP },
        { a: [0, 1.36, 0.22], box: [0.23, 0.055, 0.1], ra: 0.03, hex: LIGHT },
        { a: [0, 1.06, 0.24], box: [0.17, 0.07, 0.1], ra: 0.04, hex: STONE },
        // szczelina wzroku i pęknięcia piersi
        { a: [-0.16, 1.27, 0.34], b: [0.16, 1.27, 0.34], ra: 0.05, cut: true, hex: 0 },
        { a: [-0.02, 1.0, 0.5], b: [0.04, 0.46, 0.46], ra: 0.045, cut: true, hex: 0 },
        { a: [0.04, 0.5, 0.48], b: [0.42, 0.34, 0.42], ra: 0.035, cut: true, hex: 0 },
      ];
      for (const sx of [-1, 1]) {
        lumps.push({ a: [sx * 0.76, 1.0, -0.02], box: [0.29, 0.24, 0.31], ra: 0.11, hex: LIGHT });
        lumps.push({ a: [sx * 0.32, -0.44, 0], box: [0.19, 0.25, 0.21], ra: 0.08, hex: STONE });
        lumps.push({ a: [sx * 0.33, -0.86, 0.02], box: [0.2, 0.24, 0.23], ra: 0.08, hex: LIGHT });
        lumps.push({ a: [sx * 0.35, -1.08, 0.1], box: [0.23, 0.1, 0.32], ra: 0.05, hex: DEEP });
      }
      return sculpt(lumps, { cell: 0.06, blend: 0.07, bump: 0.05, bumpScale: 4.5, crust: 0xd2d6cc, crustAmount: 0.26, cavity: 0.8, flat: true, seed: 23 });
    }), rock);
    // solne żyły świecące w pęknięciach
    for (const [x, y, len, rz] of [[0, 0.86, 0.26, 0.05], [0.02, 0.6, 0.24, -0.1], [0.15, 0.44, 0.2, 1.1], [0.32, 0.37, 0.16, 1.2]] as const) {
      mk(body, new THREE.OctahedronGeometry(0.5, 0), addGlow(basicGlow(0xffb347), 0.75, 0.5, 0.2), x, y, 0.425, 0, 0, rz, 0.045, len, 0.05);
    }
    // żelazne okucia i fartuch z blach
    mk(body, new THREE.CylinderGeometry(0.5, 0.52, 0.12, 8, 1, true), stdMat(0x22252a, 0.55, 0.7, { side: THREE.DoubleSide }), 0, 0.06, 0, 0, Math.PI / 8, 0, 1.08, 1, 0.74);
    for (const sx of [-0.33, 0, 0.33]) {
      mk(body, new THREE.BoxGeometry(0.29, 0.4, 0.035), iron, sx, -0.2, 0.41 - Math.abs(sx) * 0.1, 0.12, sx * 0.4);
      for (const k of [-1, 1]) mk(body, new THREE.SphereGeometry(0.02, 6, 5), brassDark, sx + k * 0.1, -0.06, 0.445 - Math.abs(sx) * 0.1);
    }
    // druzy soli wyrastające z barków i pleców
    for (const [x, y, z, size, seed, rx, rz] of [
      [0.72, 1.2, -0.02, 0.72, 71, 0, -0.25], [-0.74, 1.2, 0, 0.6, 77, 0, 0.3], [0.98, 1.05, 0.08, 0.4, 83, 0.2, -0.9], [-0.98, 1.05, -0.05, 0.46, 89, -0.2, 0.9],
      [0.2, 1.18, -0.4, 0.62, 95, -0.7, -0.15], [-0.26, 1.1, -0.42, 0.5, 101, -0.8, 0.2],
    ] as const) mk(body, sculpted(`druza-${size}-${seed}`, () => crystalCluster(size, 8, seed)), crystal, x, y, z, rx, 0, rz);
    // oczy w szczelinie
    mk(body, new THREE.SphereGeometry(0.5, 10, 8), addGlow(glowEye, 1.0, 0.7, 0.28), -0.085, 1.27, 0.285, 0, 0, 0, 0.075, 0.045, 0.04);
    mk(body, new THREE.SphereGeometry(0.5, 10, 8), addGlow(basicGlow(0xffb347), 1.0, 0.7, 0.28), 0.085, 1.27, 0.285, 0, 0, 0, 0.075, 0.045, 0.04);
    // mosiężny łańcuch przez pierś (od lewego barku do prawego boku)
    for (let k = 0; k < 6; k++) {
      const tt = k / 5;
      mk(body, new THREE.TorusGeometry(0.095, 0.032, 7, 12), brass, -0.52 + tt * 0.86, 1.06 - tt * 0.78, 0.42 + Math.sin(tt * Math.PI) * 0.08, k % 2 === 0 ? 0.1 : 1.3, 0, k % 2 === 0 ? 0.6 : -0.5);
    }
    // dzwon na łańcuchu przy prawym boku
    mk(body, new THREE.CylinderGeometry(0.02, 0.02, 0.26, 6), brassDark, 0.42, 0.16, 0.46, 0, 0, 0.1);
    mk(body, new THREE.CylinderGeometry(0.05, 0.16, 0.22, 12), brass, 0.45, 0.0, 0.48);
    mk(body, new THREE.SphereGeometry(0.045, 8, 6), brassDark, 0.45, -0.12, 0.48);
    // ramiona (pivoty w barkach)
    for (const side of [-1, 1] as const) {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.84, 0.94, 0);
      body.add(pivot);
      mk(pivot, sculpted(`stroz-ramie-${side}`, () => {
        const lumps: Lump[] = [
          { a: [0, -0.02, 0], ra: 0.2, hex: DEEP },
          { a: [0, -0.34, 0], box: [0.16, 0.26, 0.18], ra: 0.07, hex: STONE },
          { a: [0, -0.68, 0.01], ra: 0.17, hex: DEEP },
          { a: [side * 0.02, -1.0, 0.03], box: [0.23, 0.27, 0.25], ra: 0.09, hex: LIGHT },
          { a: [side * 0.02, -1.36, 0.06], box: [0.21, 0.14, 0.2], ra: 0.06, hex: STONE },
        ];
        for (let k = 0; k < 3; k++) lumps.push({ a: [side * 0.02 + (k - 1) * 0.14, -1.44, 0.2], box: [0.062, 0.1, 0.09], ra: 0.03, hex: LIGHT });
        return sculpt(lumps, { cell: 0.052, blend: 0.05, bump: 0.04, bumpScale: 5, crust: 0xd2d6cc, crustAmount: 0.24, cavity: 0.8, flat: true, seed: 31 + side });
      }), rock);
      for (const y of [-0.82, -1.2]) {
        mk(pivot, new THREE.BoxGeometry(0.52, 0.09, 0.56), iron, side * 0.02, y, 0.03);
        for (const k of [-1, 1]) mk(pivot, new THREE.SphereGeometry(0.03, 7, 6), brassDark, side * 0.02 + k * 0.17, y, 0.315);
      }
      mk(pivot, sculpted(`druza-stroz-${side}`, () => crystalCluster(0.36, 6, 110 + side)), crystal, side * 0.17, -0.45, -0.08, 0, 0, -side * 1.1);
      if (side < 0) armL = pivot;
      else armR = pivot;
    }
    armRestX = -0.12;
    armWindupX = -2.55;
    armSwing = 2.0;
    armStun = 0.45;
    armSpread = 0.1;
    armWindupSpread = 0.24;
    leanBase = 0.04;
    leanWindup = -0.24;
    leanSwing = 0.32;
    root.scale.setScalar(1.38);
  }

  // wspólny ogień podpalenia (widoczny gdy burnTimer > 0)
  const burnGlow = new THREE.Mesh(new THREE.ConeGeometry(0.36, 0.95, 8, 1, true), basicGlow(0xff8a3a, 0.55, true));
  burnGlow.position.set(0, 0.55, 0);
  burnGlow.visible = false;
  body.add(burnGlow);
  // wspólny pierścień telegrafu zamachu (na ziemi)
  const ringMat = basicGlow(0xffb04a, 0, true);
  ringMat.side = THREE.DoubleSide;
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.82, 1.0, 30), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = kind === 'boss_dzwonnik' || kind === 'boss_naczelnik' ? -1.05 : 0.12;
  ring.visible = false;
  root.add(ring);

  return {
    root,
    body,
    armL,
    armR,
    armRestX,
    armWindupX,
    armSwing,
    armStun,
    armSpread,
    armWindupSpread,
    leanBase,
    leanWindup,
    leanSwing,
    glow,
    auraMat,
    auraBase,
    burnGlow,
    ring,
    ringMat,
    glitch,
  };
}

interface EnemyHpBar {
  group: THREE.Group;
  fill: THREE.Mesh;
  fillMat: THREE.MeshBasicMaterial;
}

function buildEnemyHpBar(): EnemyHpBar {
  const group = new THREE.Group();
  const frameMat = new THREE.MeshBasicMaterial({ color: 0xd6c9a8, transparent: true, opacity: 0.9, depthWrite: false });
  frameMat.toneMapped = false;
  const bgMat = new THREE.MeshBasicMaterial({ color: 0x15110c, transparent: true, opacity: 0.88, depthWrite: false });
  bgMat.toneMapped = false;
  const fillMat = new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0.97, depthWrite: false });
  fillMat.toneMapped = false;
  const frame = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.21), frameMat);
  frame.position.z = -0.002;
  group.add(frame);
  const bg = new THREE.Mesh(new THREE.PlaneGeometry(1.22, 0.13), bgMat);
  group.add(bg);
  const fill = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.085), fillMat);
  fill.position.z = 0.003;
  group.add(fill);
  group.visible = false;
  group.renderOrder = 20;
  return { group, fill, fillMat };
}

/** Sygnaturowa flara — świecący pocisk z własnym światłem (model wzdłuż +Z). */
function buildRocketMesh(): { mesh: THREE.Group; light: THREE.PointLight } {
  const g = new THREE.Group();
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), basicGlow(0xffe6b0));
  g.add(core);
  const halo = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 8), basicGlow(0xffb45c, 0.34, true));
  g.add(halo);
  const bodyMat = stdMat(0x3a3f42, 0.5, 0.6);
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.068, 0.74, 8), bodyMat);
  body.rotation.x = Math.PI / 2;
  body.position.z = -0.34;
  g.add(body);
  const finMat = stdMat(0xb8933f, 0.4, 0.7);
  for (let k = 0; k < 3; k++) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.18, 0.22), finMat);
    const a = (k / 3) * Math.PI * 2;
    fin.position.set(Math.cos(a) * 0.1, Math.sin(a) * 0.1, -0.66);
    fin.rotation.z = a;
    g.add(fin);
  }
  const light = new THREE.PointLight(0xffb45c, 18, 15, 2);
  light.position.set(0, 0, -0.2);
  g.add(light);
  return { mesh: g, light };
}

/** Stalowy bełt harpunowy (model wzdłuż +Z). */
function buildHarpoonMesh(): THREE.Group {
  const g = new THREE.Group();
  const steel = stdMat(0xc4ccd0, 0.3, 0.85);
  const steelDark = stdMat(0x6d777c, 0.4, 0.8);
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.036, 1.5, 8), steel);
  shaft.rotation.x = Math.PI / 2;
  shaft.position.z = -0.25;
  g.add(shaft);
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.078, 0.32, 8), steel);
  tip.rotation.x = Math.PI / 2;
  tip.position.z = 0.66;
  g.add(tip);
  for (const s of [-1, 1] as const) {
    const barb = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.22, 6), steelDark);
    barb.position.set(s * 0.08, 0, 0.4);
    barb.rotation.z = s * 2.25;
    barb.rotation.x = 0;
    g.add(barb);
  }
  const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.7, 5), stdMat(0xb49a68, 0.95));
  rope.rotation.x = Math.PI / 2;
  rope.position.z = -1.32;
  g.add(rope);
  return g;
}

interface EnemyRuntime {
  spawn: EnemySpawnDef;
  arche: EnemyArchetypeDef;
  traits: EnemyTraits;
  homeX: number;
  homeZ: number;
  x: number;
  z: number;
  yaw: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  aggro: boolean;
  windupTimer: number;
  windupTotal: number;
  attackCooldownTimer: number;
  stunTimer: number;
  /** Po przerwanym ataku zwykłe ciosy przez chwilę go nie zatrzymają. */
  poiseTimer: number;
  burnTimer: number;
  burnDps: number;
  burnAccum: number;
  knockVx: number;
  knockVz: number;
  hitFlash: number;
  swingTimer: number;
  patrolPhase: number;
  patrolSpeed: number;
  patrolDir: 1 | -1;
  bobPhase: number;
  phase: number;
  poseWindup: number;
  poseStun: number;
  rig: EnemyRig;
  bar: EnemyHpBar;
  boss: BossRuntime | null;
}

interface ProjectileRuntime {
  id: WeaponId;
  kind: 'rakietnica' | 'harpun';
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  trailTimer: number;
  target: EnemyRuntime | null;
  mesh: THREE.Object3D;
  damage: number;
  knockback: number;
  stun: number;
  burn: number;
  prevX: number;
  prevZ: number;
}

interface FxParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  size: number;
  r: number;
  g: number;
  b: number;
  gravity: number;
  drag: number;
}

// ─────────────────────────────────────────────────────────────────────────────
//  FAZA 5: drezyna + estakada, solne widma, dodatki bossów
// ─────────────────────────────────────────────────────────────────────────────

interface RailSample {
  x: number;
  z: number;
  yaw: number;
}

/** Łamana toru parametryzowana długością łuku + profil wysokości pokładu. */
class RailLine {
  readonly total: number;
  private readonly starts: number[] = [];
  private readonly deck: number[] = [];

  constructor() {
    let acc = 0;
    for (let i = 0; i < HANDCAR_PATH.length - 1; i++) {
      this.starts.push(acc);
      acc += Math.hypot(HANDCAR_PATH[i + 1][0] - HANDCAR_PATH[i][0], HANDCAR_PATH[i + 1][1] - HANDCAR_PATH[i][1]);
    }
    this.starts.push(acc);
    this.total = acc;

    const n = Math.ceil(acc / DECK_SAMPLE) + 1;
    const ground: number[] = [];
    const out = { x: 0, z: 0, yaw: 0 };
    for (let i = 0; i < n; i++) {
      this.sample(Math.min(acc, i * DECK_SAMPLE), out);
      ground.push(getTerrainHeight(out.x, out.z));
    }
    // obwiednia i dwukrotne wygładzenie — łagodne wzniesienia zamiast schodków terenu
    let prof = ground.map((_, i) => Math.max(...ground.slice(Math.max(0, i - 3), i + 4)));
    for (let pass = 0; pass < 2; pass++) {
      prof = prof.map((_, i) => {
        const w = prof.slice(Math.max(0, i - 3), i + 4);
        return w.reduce((a, b) => a + b, 0) / w.length;
      });
    }
    this.deck = prof.map((v, i) => Math.max(v, ground[i] + 0.12, DECK_MIN_Y));
  }

  sample(s: number, out: RailSample): RailSample {
    const cs = clamp(s, 0, this.total);
    let i = 0;
    while (i < HANDCAR_PATH.length - 2 && cs > this.starts[i + 1]) i++;
    const [ax, az] = HANDCAR_PATH[i];
    const [bx, bz] = HANDCAR_PATH[i + 1];
    const k = (cs - this.starts[i]) / Math.max(0.001, this.starts[i + 1] - this.starts[i]);
    out.x = ax + (bx - ax) * k;
    out.z = az + (bz - az) * k;
    out.yaw = Math.atan2(bx - ax, bz - az);
    return out;
  }

  deckY(s: number): number {
    const u = clamp(s, 0, this.total) / DECK_SAMPLE;
    const i = Math.min(this.deck.length - 1, Math.floor(u));
    const j = Math.min(this.deck.length - 1, i + 1);
    return this.deck[i] + (this.deck[j] - this.deck[i]) * (u - i);
  }

  /** Długość łuku, od której zaczyna się odcinek tunelowy. */
  get branchStart(): number {
    return this.starts[HANDCAR_PATH.length - 2];
  }

  /** Wysokość pokładu estakady nad punktem (x, z) albo null. */
  walkableY(x: number, z: number, pad = 0): number | null {
    if (x < 232 || x > 490 || z < -41 || z > 40) return null;
    let best: number | null = null;
    for (let i = 0; i < HANDCAR_PATH.length - 1; i++) {
      const [ax, az] = HANDCAR_PATH[i];
      const [bx, bz] = HANDCAR_PATH[i + 1];
      const dx = bx - ax;
      const dz = bz - az;
      const k = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
      if (Math.hypot(x - ax - dx * k, z - az - dz * k) > DECK_HALF_WIDTH + pad) continue;
      const y = this.deckY(this.starts[i] + k * (this.starts[i + 1] - this.starts[i]));
      if (best === null || y > best) best = y;
    }
    return best;
  }
}

/** Drewniana estakada z szynami wzdłuż toru drezyny (instancje). */
function buildTrestle(line: RailLine): THREE.Group {
  const group = new THREE.Group();
  group.name = 'handcar-trestle';
  const unit = new THREE.BoxGeometry(1, 1, 1);
  const wood = stdMat(0x5a4029, 0.9);
  const woodDark = stdMat(0x35261a, 0.92);
  const steel = stdMat(0x5d564c, 0.45, 0.75);
  const dummy = new THREE.Object3D();
  dummy.rotation.order = 'YXZ';
  const lists: Record<'plank' | 'rail' | 'post', THREE.Matrix4[]> = { plank: [], rail: [], post: [] };
  const push = (list: THREE.Matrix4[], x: number, y: number, z: number, sx: number, sy: number, sz: number, ry = 0, rx = 0): void => {
    dummy.position.set(x, y, z);
    dummy.scale.set(sx, sy, sz);
    dummy.rotation.set(rx, ry, 0);
    dummy.updateMatrix();
    list.push(dummy.matrix.clone());
  };
  const a: RailSample = { x: 0, z: 0, yaw: 0 };
  const b: RailSample = { x: 0, z: 0, yaw: 0 };

  for (let s = 0; s <= line.total; s += 0.62) {
    line.sample(s, a);
    push(lists.plank, a.x, line.deckY(s) - 0.07, a.z, DECK_HALF_WIDTH * 2, 0.12, 0.42, a.yaw);
  }
  for (let s = 0; s < line.total; s += DECK_SAMPLE) {
    const e = Math.min(line.total, s + DECK_SAMPLE);
    line.sample(s, a);
    line.sample(e, b);
    line.sample((s + e) / 2, a);
    const y0 = line.deckY(s);
    const y1 = line.deckY(e);
    const pitch = -Math.atan2(y1 - y0, e - s);
    for (const side of [-0.72, 0.72]) {
      push(lists.rail, a.x + Math.cos(a.yaw) * side, (y0 + y1) / 2 + 0.07, a.z - Math.sin(a.yaw) * side, 0.11, 0.13, e - s + 0.08, a.yaw, pitch);
    }
  }
  for (let s = 0; s <= line.total; s += 5) {
    line.sample(s, a);
    const top = line.deckY(s);
    // oczep wystający spod podkładów — żeby było widać, na czym tor stoi nad wodą
    if (top - getTerrainHeight(a.x, a.z) > 0.5) push(lists.post, a.x, top - 0.27, a.z, 3.9, 0.22, 0.34, a.yaw);
    for (const side of [-1.45, 1.45]) {
      const x = a.x + Math.cos(a.yaw) * side;
      const z = a.z - Math.sin(a.yaw) * side;
      const bottom = getTerrainHeight(x, z) - 0.4;
      if (top - bottom > 0.5) {
        push(lists.post, x, (top + bottom) / 2 - 0.08, z, 0.24, top - bottom - 0.1, 0.24, a.yaw);
        (group.userData.posts ??= []).push([x, z]);
      }
    }
  }
  // kozły oporowe na obu końcach toru
  for (const s of [-1.1, line.total + 1.1]) {
    line.sample(s, a);
    const off = s < 0 ? -1.1 : 1.1;
    push(lists.post, a.x + Math.sin(a.yaw) * off, line.deckY(s) + 0.4, a.z + Math.cos(a.yaw) * off, 2.1, 0.34, 0.3, a.yaw);
  }

  for (const [list, mat] of [
    [lists.plank, wood],
    [lists.rail, steel],
    [lists.post, woodDark],
  ] as const) {
    const im = new THREE.InstancedMesh(unit, mat, list.length);
    list.forEach((m, i) => im.setMatrixAt(i, m));
    im.instanceMatrix.needsUpdate = true;
    im.receiveShadow = true;
    im.computeBoundingSphere();
    group.add(im);
  }
  return group;
}

interface HandcarModel {
  group: THREE.Group;
  lever: THREE.Group;
  wheels: THREE.Object3D[];
  rider: THREE.Group;
  /** Dłonie jeźdźca idą za poprzeczką dźwigni. */
  poseRider(swing: number): void;
}

const HANDCAR_LEVER_SWING = 0.34;

/** Drewniano-żelazna drezyna z dźwignią (przód w lokalnym +z, koła na y = 0). */
function buildHandcarModel(): HandcarModel {
  const g = new THREE.Group();
  g.name = 'drezyna-47';
  g.rotation.order = 'YXZ';
  const wood = stdMat(0x7a5431, 0.82);
  const woodDark = stdMat(0x3d2917, 0.88);
  const iron = stdMat(0x26292e, 0.5, 0.75);
  const brass = stdMat(0xb8933f, 0.35, 0.8);
  const add = (parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): THREE.Mesh => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    m.castShadow = true;
    parent.add(m);
    return m;
  };
  const wheels: THREE.Object3D[] = [];
  for (const z of [-0.95, 0.95]) {
    add(g, new THREE.CylinderGeometry(0.06, 0.06, 1.62, 8), iron, 0, 0.34, z, 0, 0, Math.PI / 2);
    for (const x of [-0.72, 0.72]) {
      const wheel = new THREE.Group();
      wheel.position.set(x, 0.34, z);
      add(wheel, new THREE.CylinderGeometry(0.34, 0.34, 0.11, 16), iron, 0, 0, 0, 0, 0, Math.PI / 2);
      add(wheel, new THREE.BoxGeometry(0.14, 0.54, 0.07), brass, 0, 0, 0);
      add(wheel, new THREE.BoxGeometry(0.14, 0.07, 0.54), brass, 0, 0, 0);
      g.add(wheel);
      wheels.push(wheel);
    }
  }
  add(g, new THREE.BoxGeometry(2.0, 0.14, 2.7), wood, 0, 0.6, 0);
  for (const x of [-0.95, 0.95]) add(g, new THREE.BoxGeometry(0.12, 0.2, 2.8), woodDark, x, 0.56, 0);
  for (const z of [-1.36, 1.36]) add(g, new THREE.BoxGeometry(2.04, 0.2, 0.12), iron, 0, 0.56, z);
  for (const x of [-0.2, 0.2]) add(g, new THREE.BoxGeometry(0.1, 1.0, 0.12), woodDark, x, 1.12, 0.15, 0, 0, x * 0.5);
  add(g, new THREE.CylinderGeometry(0.07, 0.07, 0.56, 8), brass, 0, 1.62, 0.15, 0, 0, Math.PI / 2);
  const lever = new THREE.Group();
  lever.position.set(0, 1.64, 0.15);
  add(lever, new THREE.BoxGeometry(0.11, 0.11, 2.1), iron, 0, 0, 0);
  for (const z of [-1.02, 1.02]) add(lever, new THREE.CylinderGeometry(0.045, 0.045, 0.9, 8), woodDark, 0, 0, z, 0, 0, Math.PI / 2);
  g.add(lever);
  add(g, new THREE.BoxGeometry(0.5, 0.34, 0.42), wood, 0.6, 0.84, 1.0);
  // pompujący: sylwetka gracza bez własnego światła (latarnię daje postać główna)
  const rig = buildDetailedPerson(
    'handcar-rider',
    { coat: 0x75684f, accent: 0xb05a34, legs: 0x2b2622, hat: 'fedora', hatColor: 0x3b3127, prop: 'none', long: true, satchel: true, beard: true },
    createDefaultPersonMaterials(),
  );
  setPersonShadows(rig, true, true);
  const deckY = 0.67;
  const standZ = -1.3;
  rig.root.updateMatrixWorld(true);
  const shoulderH = rig.armL.getWorldPosition(new THREE.Vector3()).y;
  const elbowDrop = shoulderH - rig.elbowL.getWorldPosition(new THREE.Vector3()).y;
  const foreArm = elbowDrop * 1.12;
  rig.root.position.set(0, deckY, standZ);
  rig.root.rotation.order = 'YXZ';
  rig.legL.rotation.x = -0.12;
  rig.legR.rotation.x = 0.1;
  g.add(rig.root);
  const poseRider = (swing: number): void => {
    const lean = 0.2 - swing * 0.14;
    const angle = swing * HANDCAR_LEVER_SWING;
    rig.root.rotation.x = lean;
    // poprzeczka dźwigni względem barku, w płaszczyźnie ruchu
    const dy = 1.64 + 1.02 * Math.sin(angle) - (deckY + shoulderH * Math.cos(lean));
    const dz = 0.15 - 1.02 * Math.cos(angle) - (standZ + shoulderH * Math.sin(lean));
    const reach = clamp(Math.hypot(dy, dz), 0.12, (elbowDrop + foreArm) * 0.995);
    const upper = Math.acos(clamp((elbowDrop ** 2 + reach ** 2 - foreArm ** 2) / (2 * elbowDrop * reach), -1, 1));
    const bend = Math.PI - Math.acos(clamp((elbowDrop ** 2 + foreArm ** 2 - reach ** 2) / (2 * elbowDrop * foreArm), -1, 1));
    const aim = Math.atan2(dz, -dy) - upper;
    for (const [arm, elbow] of [[rig.armL, rig.elbowL], [rig.armR, rig.elbowR]] as const) {
      arm.rotation.x = -aim - lean;
      elbow.rotation.x = -bend;
    }
  };
  poseRider(0);
  return { group: g, lever, wheels, rider: rig.root, poseRider };
}

/** Prześwitująca solna sylwetka z 1947 r. */
function buildGhost(): THREE.Group {
  const g = new THREE.Group();
  const mat = basicGlow(0xd4ece6, 0.62);
  const pale = basicGlow(0xf4fffb, 0.8);
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, rz = 0): void => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    mesh.rotation.z = rz;
    g.add(mesh);
  };
  add(new THREE.CylinderGeometry(0.24, 0.52, 1.5, 12, 1, true), mat, 0, 0.82, 0);
  add(new THREE.CylinderGeometry(0.22, 0.28, 0.45, 12), mat, 0, 1.72, 0);
  add(new THREE.SphereGeometry(0.21, 14, 10), pale, 0, 2.16, 0);
  add(new THREE.CylinderGeometry(0.3, 0.3, 0.05, 14), mat, 0, 2.32, 0);
  for (const side of [-1, 1]) add(new THREE.BoxGeometry(0.12, 0.92, 0.14), mat, side * 0.38, 1.4, 0, side * 0.16);
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4;
    add(new THREE.OctahedronGeometry(0.05 + (i % 3) * 0.02, 0), pale, Math.cos(a) * 0.55, 0.3 + i * 0.22, Math.sin(a) * 0.55);
  }
  g.scale.setScalar(1.25);
  g.visible = false;
  return g;
}

interface BossRuntime {
  /** Czas do następnej fali / szarży. */
  cooldown: number;
  telegraph: number;
  waveActive: boolean;
  waveRadius: number;
  waveHit: boolean;
  waveX: number;
  waveZ: number;
  wave: THREE.Group | null;
  waveMat: THREE.MeshBasicMaterial | null;
  beam: THREE.Group | null;
  beamAngle: number;
  chargeTime: number;
  chargeDirX: number;
  chargeDirZ: number;
  chargeHit: boolean;
}

/** Rozszerzający się pierścień fali dźwięku (promień 1 — skalowany w pętli). */
function buildSoundWave(): { group: THREE.Group; mat: THREE.MeshBasicMaterial } {
  const group = new THREE.Group();
  const mat = basicGlow(0xffd27a, 0.8, true);
  mat.side = THREE.DoubleSide;
  const floor = new THREE.Mesh(new THREE.RingGeometry(0.91, 1.0, 72), mat);
  floor.rotation.x = -Math.PI / 2;
  group.add(floor);
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1.1, 72, 1, true), mat);
  wall.position.y = 0.55;
  group.add(wall);
  group.visible = false;
  return { group, mat };
}

/** Snop reflektora Naczelnika (bez prawdziwego światła — nie przekompilowuje materiałów). */
function buildSearchBeam(): THREE.Group {
  const g = new THREE.Group();
  const mat = basicGlow(0xfff1c2, 0.13, true);
  mat.side = THREE.DoubleSide;
  const len = 17;
  const cone = new THREE.Mesh(new THREE.ConeGeometry(2.6, len, 24, 1, true), mat);
  cone.rotation.x = -Math.PI / 2 + 0.17;
  cone.position.set(0, -Math.sin(0.17) * len * 0.5, len * 0.5);
  g.add(cone);
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.19, 12, 9), basicGlow(0xfff6d8));
  g.add(lamp);
  return g;
}

// ─────────────────────────────────────────────────────────────────────────────
//  GameEngine
// ─────────────────────────────────────────────────────────────────────────────

interface TargetCandidate {
  kind: InteractableTarget['kind'];
  id: string;
  label: string;
  sublabel?: string;
  role?: string;
  x: number;
  z: number;
  dist: number;
}

type CinematicCutsceneId =
  | 'intro'
  | 'dom_matki'
  | 'sluice'
  | 'sanatorium_1979'
  | 'obiekt04'
  | 'sluice_2'
  | 'podziemne_miasto'
  | 'krypta_imion'
  | 'sluice_3'
  | 'monolith'
  | 'case2_intro'
  | 'case2_1962'
  | 'case2_0312'
  | 'cap_intro'
  | 'cap_nina'
  | 'cap_klarowka'
  | 'cap_noc';

/** Przelot kamery spoza przerywników: test wydajności i finał. */
export interface FlightPath {
  pos: Array<[number, number, number]>;
  look: Array<[number, number, number]>;
  hour: number;
  weather: WeatherKind;
}
const CINEMATIC_PATHS: Record<CinematicCutsceneId, { pos: Array<[number, number, number]>; look: Array<[number, number, number]> }> = {
  intro: {
    pos: [
      [-195, 34, -130],
      [-115, 22, -210],
      [-35, 16, -260],
      [48, 15, -295],
      [24, 12.5, -342],
      [-16, 10.5, -356],
    ],
    look: [
      [-60, 8, -265],
      [-35, 7.5, -300],
      [-20, 7.5, -315],
      [-22, 7.5, -312],
      [-26, 7.2, -315],
      [-28, 7.2, -312],
    ],
  },
  dom_matki: {
    pos: [
      [-65, 16, -355],
      [-45, 12, -325],
      [-15, 10, -295],
      [-22, 13, -255],
      [-40, 15, -285],
    ],
    look: [
      [-26, 7.5, -312],
      [-26, 7.5, -312],
      [-20, 7, -300],
      [-18, 6.5, -278],
      [-26, 7.5, -312],
    ],
  },
  sluice: {
    pos: [
      [-185, 15, -260],
      [-140, 12, -195],
      [-95, 22, -275],
      [-35, 34, -415],
      [35, 28, -505],
    ],
    look: [
      [-145, 5, -225],
      [-145, 5, -225],
      [-70, 8, -360],
      [10, 12, -550],
      [10, 14, -560],
    ],
  },
  sanatorium_1979: {
    pos: [
      [-355, 28, -410],
      [-310, 18, -455],
      [-255, 22, -495],
      [-120, 32, -525],
      [20, 26, -535],
    ],
    look: [
      [-295, 12, -475],
      [-295, 11, -475],
      [-210, 12, -495],
      [-15, 12, -555],
      [10, 12, -560],
    ],
  },
  obiekt04: {
    pos: [
      [-880, 24, -790],
      [-918, 15, -825],
      [-945, 12, -845],
      [-988, 16, -895],
      [-952, 11, -875],
    ],
    look: [
      [-960, 8, -860],
      [-960, 8, -860],
      [-960, 7.5, -860],
      [-960, 7.5, -860],
      [-960, 7, -860],
    ],
  },
  sluice_2: {
    pos: [
      [145, 18, 85],
      [195, 14, 145],
      [265, 22, 120],
      [275, 24, 30],
      [215, 18, 65],
    ],
    look: [
      [185, 4, 115],
      [185, 4, 115],
      [245, 5, 55],
      [245, 4, 20],
      [200, 4, 90],
    ],
  },
  podziemne_miasto: {
    pos: [
      [210, 24, -295],
      [255, 17, -255],
      [285, 14, -225],
      [245, 18, -195],
      [260, 12, -238],
    ],
    look: [
      [260, 8, -235],
      [260, 7.5, -235],
      [260, 7, -235],
      [260, 7, -235],
      [260, 6.5, -235],
    ],
  },
  krypta_imion: {
    pos: [
      [-115, 30, 935],
      [-65, 22, 975],
      [-25, 16, 1020],
      [25, 20, 1015],
      [-40, 14, 985],
    ],
    look: [
      [-40, 10, 1005],
      [-40, 10, 1005],
      [-40, 9, 1005],
      [-40, 9, 1005],
      [-40, 8, 1005],
    ],
  },
  sluice_3: {
    pos: [
      [-150, 20, 230],
      [-105, 14, 285],
      [-45, 24, 225],
      [15, 28, 165],
      [25, 18, 100],
    ],
    look: [
      [-100, 3, 260],
      [-100, 3, 260],
      [-35, 3, 180],
      [18, 2, 125],
      [20, 2, 125],
    ],
  },
  monolith: {
    pos: [
      [105, 38, 45],
      [75, 24, 135],
      [15, 17, 175],
      [-35, 14, 135],
      [2, 10.5, 96],
    ],
    look: [
      [20, 4, 120],
      [20, 5, 120],
      [20, 5.5, 120],
      [20, 5.5, 120],
      [20, 5.5, 120],
    ],
  },
  case2_intro: {
    pos: [
      [10, 40, -2060],
      [12, 30, -2190],
      [24, 24, -2320],
      [52, 21, -2400],
      [70, 17, -2452],
    ],
    look: [
      [30, 20, -2420],
      [60, 22, -2480],
      [96, 26, -2505],
      [110, 32, -2505],
      [104, 24, -2505],
    ],
  },
  case2_1962: {
    pos: [
      [74, 14.6, -2478],
      [62, 18, -2466],
      [36, 30, -2440],
      [-8, 52, -2404],
    ],
    look: [
      [93, 14, -2505],
      [95, 16, -2505],
      [100, 22, -2505],
      [96, 20, -2500],
    ],
  },
  case2_0312: {
    pos: [
      [-1216, 1029, -2524],
      [-1204, 1033, -2518],
      [-1192, 1036, -2513],
      [-1180, 1036, -2508],
    ],
    look: [
      [-200, 720, -2720],
      [-200, 690, -2640],
      [-300, 520, -2520],
      [-420, 430, -2480],
    ],
  },
  cap_intro: {
    pos: [
      [6590, 74, -2300],
      [6545, 60, -2345],
      [6490, 48, -2392],
      [6458, 38, -2436],
    ],
    look: [
      [6500, 34, -2560],
      [6500, 38, -2560],
      [6500, 40, -2560],
      [6500, 42, -2562],
    ],
  },
  cap_nina: {
    pos: [
      [1850, 92, -12140],
      [1836, 86, -12164],
      [1822, 80, -12180],
      [1814, 77.5, -12188],
    ],
    look: [
      [1802, 76, -12198],
      [1801, 76, -12198],
      [1800, 75.5, -12198],
      [1800, 75.5, -12199],
    ],
  },
  cap_klarowka: {
    pos: [
      [5480, 64, -4210],
      [5512, 50, -4240],
      [5540, 40, -4268],
      [5566, 33, -4286],
    ],
    look: [
      [5590, 28, -4320],
      [5596, 28, -4320],
      [5600, 30, -4322],
      [5604, 32, -4324],
    ],
  },
  cap_noc: {
    pos: [
      [6470, 30, -2440],
      [6440, 60, -2400],
      [6400, 110, -2340],
      [6340, 170, -2250],
    ],
    look: [
      [6500, 36, -2560],
      [6510, 34, -2580],
      [6540, 30, -2640],
      [6620, 20, -2760],
    ],
  },
};

/**
 * Telefon trzymany pionowo: `fov` to kąt w pionie, więc na wąskim ekranie zostałby widok jak przez
 * lunetę. Macierz dostaje wtedy szerszy kąt (co najmniej 46° w poziomie), a `camera.fov` zostaje bez zmian.
 */
function widenForPortrait(cam: THREE.PerspectiveCamera): void {
  const base = cam.updateProjectionMatrix.bind(cam);
  cam.updateProjectionMatrix = () => {
    const fov = cam.fov;
    if (cam.aspect < 1) {
      const across = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(Math.min(fov, 60) * 0.42)) / cam.aspect);
      cam.fov = Math.max(fov, Math.min(88, THREE.MathUtils.radToDeg(across)));
    }
    base();
    cam.fov = fov;
  };
}

export class GameEngine {
  // --- zależności
  private readonly data: EngineWorldData;
  private readonly callbacks: EngineCallbacks;
  private maxPixelRatio: number;

  // --- renderer / scena / kamera / światła
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly sunLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly outdoorFog: THREE.FogExp2;
  private readonly indoorFog: THREE.FogExp2;
  private readonly outdoorBackground: THREE.Color;
  private readonly indoorBackground: THREE.Color;
  private readonly sunTarget = new THREE.Vector3();

  // --- zewnątrz
  private readonly exterior: BuiltExteriorWorld;
  private readonly collision: CollisionWorld;
  private readonly walkOut = { x: 0, z: 0 };
  private readonly pushed = { x: 0, z: 0, hit: false, vehicle: -1 };
  private crashCooldown = 0;
  private crashCount = 0;
  // --- zarobki w Solnogrodzie (ui/JobsController.ts)
  private jobSpots: ReadonlyArray<JobSpot> = [];
  private jobMarker: { x: number; z: number } | null = null;
  private jobDecorate: ((id: InteriorId, root: THREE.Group) => void) | null = null;
  private jobBoxes: LiveBox[] = [];
  private readonly sonarOrigin = new THREE.Vector3();

  // --- wnętrza
  private readonly interiors = new Map<InteriorId, InteriorRuntime>();
  private currentInterior: InteriorId | null = null;
  private currentDef: InteriorDef | null = null;

  // --- stan gracza
  private playerX: number;
  private playerZ: number;
  private playerY = 0;
  private velX = 0;
  private velZ = 0;
  private playerHeading = 0;
  private stepDistance = 0;

  // --- kamera
  private camYaw = 0;
  private camPitch = OUTSIDE_PITCH;
  private firstPersonActive = false;
  private interiorFppPreferred = true;
  private contemplationActive = false;
  private contemplationElapsed = 0;
  private fppBobPhase = 0;
  private fppBobAmp = 0;
  private camDist = OUTSIDE_CAM_DISTANCE;
  /** ułamek odległości kamery po dojechaniu do stoku */
  private camNear = 1;
  private camDistTarget = OUTSIDE_CAM_DISTANCE;
  private readonly camTarget = new THREE.Vector3();

  // --- woda / region / sonar
  private waterLevelValue: WaterLevel;
  private currentWaterHeight: number;
  private currentRegion: RegionId;
  private activeTarget: InteractableTarget | null = null;
  private sonarSignal: SonarSignal = { strength: 0, frequencyHz: 196, bearingRad: 0, nearestDist: Number.POSITIVE_INFINITY, pulseAge: Number.POSITIVE_INFINITY };
  private pulseActive = false;
  private pulseTime = 0;
  private pulseRadius = 0;
  private pulseMax = SONAR_RADIUS_OUTSIDE;
  private pulseOriginX = 0;
  private pulseOriginZ = 0;
  private sonarCooldown = 0;

  // --- postęp (z GameStore)
  private collected = new Set<string>();
  private heardEchoes = new Set<string>();
  private activatedSluices = new Set<string>();
  private solvedMinigames = new Set<string>();
  private salvagedSpots = new Set<string>();
  private revealedHidden = new Set<string>();
  private revealedEchoes = new Set<string>();

  // --- pętla / wejście / stan
  private readonly keys = new Set<string>();
  private inputEnabled: boolean;
  private pausedFlag = false;
  private running = false;
  private disposed = false;
  private rafId = 0;
  private lastTime = 0;
  private elapsed = 0;
  private dragging = false;
  private dragPointerId = -1;
  private dragX = 0;
  private dragY = 0;
  private sizeW = 0;
  private sizeH = 0;
  private dpr = 1;
  private baseDpr = 1;

  // --- wydajność: adaptive DRS, throttling cieni, licznik F3
  private dynamicScale = 1;
  private emaFrameMs = 16.7;
  private drsTimerMs = 0;
  private shadowFrame = 0;
  private lastShadowX = Number.NaN;
  private lastShadowZ = Number.NaN;
  private perfHudVisible = false;
  private perfHudEl: HTMLDivElement | null = null;
  private perfHudTimerMs = 0;

  private readonly moveOut = { x: 0, z: 0 };

  // --- łódź przewoźnika Józefa
  // --- morze: pływanie i wypożyczony sprzęt
  private readonly sea: Sea;
  private readonly resort: Resort;
  private readonly seasideTown: SeasideTown;
  private readonly resortLife: ResortLife;
  private readonly seaPlayer: ResortPlayer = { x: 0, y: 0, z: 0, heading: 0, speed: 0, swimming: false, surface: SEA_Y, craft: null };
  private seaCraft: SeaCraft | null = null;
  private seaHidden = false;

  private boatX = BOAT_HOME.x;
  private boatZ = BOAT_HOME.z;
  private boatYaw = 0.6;
  private boatSpeed = 0;
  private boatBoarded = false;
  private boatVisualY = 0;
  private boatLanternBaseY = 0;
  private shorePoint: { x: number; z: number } | null = null;
  private shoreDirty = true;
  private shoreTimer = 0;
  private readonly boatGroup: THREE.Group;
  private readonly boatLanternMat: THREE.MeshBasicMaterial;
  private readonly boatLight: THREE.PointLight;
  private readonly boatWake: THREE.InstancedMesh;
  private readonly wakeMat: THREE.MeshBasicMaterial;
  private readonly wakeParts: Array<{ x: number; z: number; rot: number; age: number; life: number; size: number; active: boolean }> = [];
  private wakeCursor = 0;
  private wakeTimer = 0;
  private wakeSide = 1;

  // --- pogoda
  private weatherKind: WeatherKind;
  private weatherTimer = 0;
  /** Czy trwający sztorm solny przyszedł sam z autocyklu (tylko taki daje Pył Solny). */
  private stormNatural = false;
  private readonly wxFogColor = new THREE.Color();
  private readonly wxSunColor = new THREE.Color();
  private readonly wxHemiSky = new THREE.Color();
  private readonly wxHemiGround = new THREE.Color();
  private wxFogDensity = FOG_DENSITY;
  private wxSunIntensity = 2.3;
  private wxSunElev = 1;
  private wxHemiIntensity = HEMI_OUTSIDE;
  private wxExposure = EXPOSURE_OUTSIDE;
  private wxRain = 0;
  private readonly rainLines: THREE.LineSegments;
  private readonly rainMat: THREE.LineBasicMaterial;
  private readonly rainPositions: Float32Array;
  private readonly rainPosAttr: THREE.BufferAttribute;
  private readonly rainData: Float32Array;
  private saltStormBlend = 0;
  private lightningTimer = 5;
  private lightningFlash = 0;
  private readonly lightningColor = new THREE.Color(0xf2f6ff);

  // --- punkty wyławiania skrzyń (boje na tafli) i epilog
  private readonly salvageGroup: THREE.Group;
  private readonly salvageVisuals: Array<{
    spot: SalvageSpotDef;
    group: THREE.Group;
    ringMat: THREE.MeshBasicMaterial;
    innerMat: THREE.MeshBasicMaterial;
    ring: THREE.Mesh;
    inner: THREE.Mesh;
    buoy: THREE.Group;
    phase: number;
  }> = [];
  private epilogueEnding: EndingId | null = null;
  private absentNpcs: ReadonlySet<string> = new Set();

  // --- żywy świat: mieszkańcy i pojazdy
  private readonly ambientLife: AmbientLifeSystem;
  private readonly worldLife: WorldLife;

  // --- ptaki
  private readonly birdsGroup: THREE.Group;
  private readonly birdBodyIM: THREE.InstancedMesh;
  private readonly birdWingIM: THREE.InstancedMesh;
  private readonly birds: BirdRuntime[];
  private readonly birdDummy = new THREE.Object3D();
  private readonly birdMat = new THREE.Matrix4();
  private readonly birdLocal = new THREE.Matrix4();
  private readonly birdOut = new THREE.Matrix4();
  private readonly birdPos = new THREE.Vector3();
  private readonly birdQuat = new THREE.Quaternion();
  private readonly birdScale = new THREE.Vector3();
  private readonly birdEuler = new THREE.Euler();

  // --- walka: gracz
  private readonly combatGroup: THREE.Group;
  private hp = 100;
  private maxHp = 100;
  private lampEnergy = 100;
  private maxLampEnergy = 100;
  private damageMult = 1;
  private stunBonusSec = 0;
  private hpRegenPerSec = 1.2;
  private lampRegenPerSec = 12;
  private dodgeCooldownSec = 2.2;
  private speedMult = 1;
  private weaponCooldown = 0;
  private weaponCooldownMax = 0.5;
  private dodgeCooldown = 0;
  private dodgeTimer = 0;
  private dodgeDirX = 0;
  private dodgeDirZ = 1;
  private invulnTimer = 0;
  private lastDamageAge = 999;
  private activeWeapon: WeaponId = 'lom';
  private readonly unlockedWeapons = new Set<WeaponId>(['lom']);
  private readonly weaponOrder: WeaponId[] = ['lom', 'lampa_blysk', 'rakietnica', 'harpun'];
  private ammo = 0;
  private saltDust = 0;
  private weaponTiers: Partial<Record<WeaponId, number>> = {};
  private defeatedEnemies = new Set<string>();
  private readonly enemies: EnemyRuntime[] = [];
  /** obchodzenie ścian przez goniących wrogów */
  private readonly enemySteer = new WeakMap<EnemyRuntime, Steer>();
  private enemySteerRadius = 0.5;
  private readonly enemyFree = (x: number, z: number): boolean => !this.collision.overlaps(x, z, this.enemySteerRadius, GROUND);
  private readonly projectiles: ProjectileRuntime[] = [];
  private anyEnemyAggro = false;
  private nearestEnemyDist = Number.POSITIVE_INFINITY;
  private nearestEnemyName: string | null = null;

  // --- Tryb Eksploracji (runtime, bez wpływu na zwykłą grę)
  private explorationMode = false;
  private flyMode = false;
  plane!: PlaneSystem;
  private flyVelY = 0;
  private enemiesDisabledFlag = false;

  // --- walka: efekty (cząsteczki soli, łuk łomu, błysk lampy, światła)
  private readonly fxMesh: THREE.InstancedMesh;
  private readonly fxMat: THREE.MeshBasicMaterial;
  private readonly fxParts: FxParticle[] = [];
  private fxCursor = 0;
  private readonly fxDummy = new THREE.Object3D();
  private readonly fxColor = new THREE.Color();
  private readonly swingGroup: THREE.Group;
  private readonly swingPivot: THREE.Group;
  private readonly swingMatA: THREE.MeshBasicMaterial;
  private readonly swingMatB: THREE.MeshBasicMaterial;
  /** ostatni atak bohatera, dla pozy ręki i widocznej broni */
  private readonly playerAttack = { weapon: '', age: Infinity };
  private swingTimer = 0;
  private swingYaw = 0;
  private swingRange = 3.2;
  private readonly flashGroup: THREE.Group;
  private readonly flashMatA: THREE.MeshBasicMaterial;
  private readonly flashMatB: THREE.MeshBasicMaterial;
  private readonly flashLight: THREE.PointLight;
  private flashTimer = 0;
  private flashYaw = 0;
  private flashRange = 9;
  private flashHalfAngle = 0.62;
  private readonly fxLight: THREE.PointLight;
  private fxLightTimer = 0;
  private fxLightLife = 0.2;
  private fxLightBase = 0;

  // --- walka: mysz (rozróżnienie kliknięcia LPM od przeciągania kamery)
  private pointerDownX = 0;
  private pointerDownY = 0;
  private pointerDownTime = 0;
  private pointerDownButton = -1;

  // --- post-processing i ustawienia
  private pipeline: PostPipeline | null = null;
  private readonly hdr: HdrOutput;
  private hdrPeakNits = 600;
  private resolutionMode: 'native' | 'native_ssaa' | 'fsr_quality' | 'fsr_1440' | 'auto_drs' = 'native';
  private postEnabled = true;
  private mouseSensitivity = 1;
  private fsrSharpness = 0.55;
  private baseFov = 60;
  private invertY = false;
  private reduceCameraShake = false;
  private touchpadMode = false;
  /** Sterowanie dotykowe (telefon): -1..1, dodatnie Y = drążek do siebie. Ustawia je `src/mobile/TouchUi`. */
  readonly touch = { moveX: 0, moveY: 0, run: false, gas: 0, brake: 0 };
  /** Po obniżeniu rozdzielczości na telefonie nie podnosimy jej od razu (każda zmiana to przycięcie). */
  private drsHoldMs = 0;
  private lastManualCamTime = -999;
  private difficultyMult = 1;
  private crowdDensity: 'low' | 'medium' | 'high' = 'high';
  private fpsLimit = 0;
  private lastRenderTime = 0;

  // --- cykl dnia i nocy
  private hour = START_HOUR;
  /** Godzina pokazywana na niebie — płynnie dogania `hour` po przeskoku. */
  private hourShown = START_HOUR;
  private readonly todSunDir = new THREE.Vector3().copy(SUN_DIRECTION);
  private readonly todSunTint = new THREE.Color(1, 1, 1);
  private readonly todHemiTint = new THREE.Color(1, 1, 1);
  private readonly todFogTint = new THREE.Color(1, 1, 1);
  private readonly todZenith = new THREE.Color(PALETTE.skyZenith);
  private readonly todHorizon = new THREE.Color(PALETTE.skyHorizon);
  private todSunMul = 1;
  private todHemiMul = 1;
  private todFogMul = 1;
  private todExpoMul = 1;
  private nightFactor = 0;

  // --- drezyna
  private readonly rail = new RailLine();
  private readonly trestle: THREE.Group;
  private readonly handcarModel: HandcarModel;
  private readonly railSample: RailSample = { x: 0, z: 0, yaw: 0 };
  private handcarS = 0;
  private handcarSpeed = 0;
  private handcarBoarded = false;
  /** numer kabiny kolejki, którą jedzie gracz */
  private massifRide: number | null = null;
  private rideLeft = false;
  private readonly rideProbe = new THREE.Vector3();
  /** metry spadania po urwisku od ostatniego oparcia stóp */
  private fallHeight = 0;
  private handcarPump = 0;
  private minecarts: MinecartSystem | null = null;
  private minecartSwitchDir: -1 | 0 | 1 = 0;

  // --- taksówka Fiat 125p
  private taxiModel: TaxiModel;
  private readonly vehicleModels: Partial<Record<VehicleId, TaxiModel>> = {};
  private activeVehicle: VehicleId = 'maluch';
  private highBeam = false;
  private fuelBoostSec = 0;
  private ownsSafehouse = false;
  private courierJob: CourierJob | null = null;
  private courierLastStop = -1;
  private rallyStage: RallyStageDef | null = null;
  private rallyGateIndex = 0;
  private rallyElapsedSec = 0;
  private readonly rallyGatesGroup = new THREE.Group();
  private readonly gpsStrip: GpsStripHandle;
  private gpsWaypoint: GpsWaypoint | null = null;
  /** Cel fabularny: linia na ziemi, gdy gracz nie ma własnego GPS, kursu ani rajdu. Nie znika po dojściu. */
  private objectiveMarker: { x: number; z: number } | null = null;
  private readonly taxiBeacon: THREE.Group;
  private taxiX = TAXI_HOME.x;
  private taxiZ = TAXI_HOME.z;
  private taxiY = getTerrainHeight(TAXI_HOME.x, TAXI_HOME.z);
  private taxiVelY = 0;
  private taxiAirborne = false;
  private taxiPitch = 0;
  private taxiBounce = 0;
  private taxiBounceVel = 0;
  private taxiGroundPrev = getTerrainHeight(TAXI_HOME.x, TAXI_HOME.z);
  private taxiYaw = TAXI_HOME.yaw;
  /** prędkości auta (układ auta) — model w VehiclePhysics.ts */
  private readonly car = createCarState();
  private get taxiSpeed(): number { return this.car.u; }
  private set taxiSpeed(value: number) { this.car.u = value; }
  private readonly carInput: CarInput = { throttle: 0, steer: 0, handbrake: false, analog: false };
  private readonly carEnv: CarEnv = { vmax: 20, grip: 1, accel: 1, surface: 'asphalt', wet: false, grade: 0, bank: 0, load: 1, air: false };
  private carSurface: SurfaceId = 'asphalt';
  private carSurfaceTimer = 0;
  private carZoom = 0;
  /** ziemia pod czterema kołami: wysokość środka, nachylenie wzdłuż i w poprzek oraz odchyłki kół od płaszczyzny */
  private readonly carGround = { h: 0, grade: 0, bank: 0, twist: 0, wheels: [0, 0, 0, 0] };
  private carSlopeVy = 0;
  private carLoad = 1;
  private taxiRoll = 0;
  /** ile kamera już pochyliła się za stokiem i o ile rozszerzyła kadr */
  private carCamTilt = 0;
  private carFov = 0;
  private carStuck = 0;
  private carStuckX = 0;
  private carStuckZ = 0;
  private vehicleFx!: VehicleFx;
  private padGas = 0;
  private padBrake = 0;
  private taxiBoarded = false;
  private taxiFare: TaxiFare | null = null;
  private taxiCooldown = 0;
  private taxiLastDestination = -1;

  // --- sprzęt ze Sklepu z Zaopatrzeniem
  private readonly ownedSupplies = new Set<SupplyItemId>();

  // --- wydarzenia reżyserowane i wstrząs kamery
  private readonly worldEvents: WorldEvents;
  private shakeTime = 0;
  private shakeDuration = 1;
  private shakeAmplitude = 0;

  // --- tryb filmowy (cutscenki reżyserowane w prawdziwym silniku 3D)
  private cinematicActive = false;
  private cinematicDuration = 16;
  private cinematicElapsed = 0;
  private cinematicPosCurve: THREE.CatmullRomCurve3 | null = null;
  private cinematicLookCurve: THREE.CatmullRomCurve3 | null = null;
  /** gęstość mgły przy ziemi, zanim rozrzedzi ją wysokość patrzącego */
  private groundFogDensity = FOG_DENSITY;
  private readonly cinematicPos = new THREE.Vector3();
  private readonly cinematicLook = new THREE.Vector3();
  private transitActive = false;
  private transitKind: 'bus' | 'metro' | null = null;
  private transitDuration = 0;
  private transitElapsed = 0;
  private transitSavedFov = 60;
  private transitPosCurve: THREE.CatmullRomCurve3 | null = null;
  private transitLookCurve: THREE.CatmullRomCurve3 | null = null;
  private transitDestX = 0;
  private transitDestZ = 0;
  private transitOnComplete: (() => void) | null = null;
  private transitOverlayEl: HTMLDivElement | null = null;
  /** plansza zasłaniająca świat, gdy po przeniesieniu gracza powstaje nowa okolica */
  private veilEl: HTMLDivElement | null = null;
  private veilSince = 0;
  /** ile klatek z gotową okolicą narysowano już pod planszą */
  private veilReady = 0;
  /** ostatnie miejsce, wokół którego zbudowano świat */
  private builtX = Infinity;
  private builtZ = Infinity;
  private transitKeyHandler: ((ev: KeyboardEvent) => void) | null = null;
  private transitAudioTimer: number | null = null;
  private transitAudioCtx: AudioContext | null = null;
  private cinematicSaved: {
    fov: number;
    weather: WeatherKind;
    hour: number;
    hourShown: number;
    weatherTimer: number;
    stormNatural: boolean;
    waterLevelValue: WaterLevel;
    currentWaterHeight: number;
    interiorId: InteriorId | null;
    playerGroupVisible: boolean;
    combatGroupVisible: boolean;
    exteriorVisible: boolean;
    sunVisible: boolean;
    hemiIntensity: number;
    sceneFog: THREE.Fog | THREE.FogExp2 | null;
    sceneBackground: THREE.Color | THREE.Texture | null;
    exposure: number;
    lanternIntensity: number;
    lanternDistance: number;
    extraVisibility: Array<{ obj: THREE.Object3D; visible: boolean }>;
    interiorRoot: THREE.Object3D | null;
    interiorRootVisible: boolean;
    shadowLastX: number;
    shadowLastZ: number;
  } | null = null;

  // --- ekwipunek / sklep / rekwizyty
  private readonly ownedGear = new Set<string>();
  private lootedProps = new Set<string>();

  // --- aparat Zenit-E
  private readonly ghostGroup = new THREE.Group();

  // --- gamepad
  private padMoveX = 0;
  private padMoveY = 0;
  private padRun = false;
  private padButtons: boolean[] = [];

  private shadersReady = false;

  constructor(canvas: HTMLCanvasElement | string, data: EngineWorldData, callbacks: EngineCallbacks, options: EngineOptions = {}) {
    const el = typeof canvas === 'string' ? document.getElementById(canvas) ?? document.querySelector<HTMLCanvasElement>(canvas) : canvas;
    if (!el || !(el instanceof HTMLCanvasElement)) {
      throw new Error('GameEngine: nie znaleziono elementu <canvas> dla renderera.');
    }
    this.data = data;
    this.callbacks = callbacks;
    this.maxPixelRatio = options.maxPixelRatio ?? 2;
    this.inputEnabled = options.inputEnabled ?? true;

    // --- renderer
    // Bez MSAA na samym canvasie: trafia tam gotowy obraz, a krawędzie wygładza bufor sceny (PostPipeline).
    patchThreeShaders();
    this.renderer = new THREE.WebGLRenderer({ canvas: el, antialias: false, powerPreference: 'high-performance' });
    // Sprawdzanie dzienników shaderów wstrzymuje kartę na długie sekundy; potrzebne tylko przy pracy nad grą.
    this.renderer.debug.checkShaderErrors = Boolean((import.meta as { env?: { DEV?: boolean } }).env?.DEV);
    this.renderer.setOpaqueSort(sortOpaque);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = EXPOSURE_OUTSIDE;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    // Statystyki rysowania (F3) sumujemy ręcznie przez wszystkie przebiegi potoku obrazu.
    this.renderer.info.autoReset = false;
    this.renderer.setClearColor(PALETTE.skyZenith, 1);
    el.style.touchAction = 'none';
    this.hdr = new HdrOutput(this.renderer, () => {
      this.applyRenderScale();
      this.applyHdrHeadroom();
    });

    // --- scena, kamera, mgła
    this.scene = new THREE.Scene();
    this.outdoorFog = new THREE.FogExp2(FOG_COLOR, FOG_DENSITY);
    this.indoorFog = new THREE.FogExp2(0x17110c, INDOOR_FOG);
    this.outdoorBackground = new THREE.Color(PALETTE.skyZenith);
    this.indoorBackground = new THREE.Color(0x090706);
    this.scene.fog = this.outdoorFog;
    this.scene.background = this.outdoorBackground;

    this.camera = new THREE.PerspectiveCamera(60, 1, 0.15, 1800);
    widenForPortrait(this.camera);
    this.camera.position.set(0, 8, 12);

    // --- światła zewnętrzne
    this.hemiLight = new THREE.HemisphereLight(0xa8b7c4, 0x4a3b2c, HEMI_OUTSIDE);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(PALETTE.sunColor, 2.3);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 420;
    this.sunLight.shadow.camera.left = -48;
    this.sunLight.shadow.camera.right = 48;
    this.sunLight.shadow.camera.top = 48;
    this.sunLight.shadow.camera.bottom = -48;
    this.sunLight.shadow.bias = -0.00015;
    this.sunLight.shadow.normalBias = 0.035;
    // Throttling: mapa cieni słońca odświeżana co 2. klatkę lub po większym ruchu gracza.
    this.sunLight.shadow.autoUpdate = false;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // --- świat zewnętrzny (SceneBuilder)
    this.exterior = buildExteriorWorld({
      artifacts: data.artifacts,
      echoes: data.echoes,
      pois: data.pois,
      sluices: data.sluices,
      npcs: data.npcs,
      interiors: data.interiors,
      fastTravelStops: data.fastTravelStops,
      deckAt: (x, z) => this.rail.walkableY(x, z, 0.6),
    });
    this.scene.add(this.exterior.group);
    // morze i kurort „Słone Piaski” na zachodnim krańcu świata
    this.sea = buildSea();
    this.resort = buildResort(this.exterior.collision);
    this.seasideTown = buildSeasideTown(this.exterior.collision);
    this.resortLife = buildResortLife();
    this.exterior.group.add(this.sea.group, this.resort.group, this.seasideTown.group, this.resortLife.group);
    this.collision = this.exterior.collision;
    this.plane = new PlaneSystem(
      this.exterior.group,
      this.collision,
      () => this.inputEnabled && !this.pausedFlag && !this.disposed && this.currentInterior === null,
      (x, z, yaw) => {
        this.exterior.playerGroup.visible = true;
        this.keys.clear();
        this.camYaw = wrapAngle(yaw + Math.PI);
        this.placePlayerExterior(x, z, true);
      },
    );
    this.ambientLife = new AmbientLifeSystem();
    this.ambientLife.addStatic(this.collision);
    this.ambientLife.onHonk = (x, z) => {
      if (Math.hypot(x - this.playerX, z - this.playerZ) < 60) audioEngine.playHorn('car', 0.4);
    };
    this.exterior.group.add(this.ambientLife.group);
    this.worldLife = new WorldLife(this.collision);
    this.worldLife.onSound = (kind, volume) => audioEngine.playLife(kind, volume);
    this.exterior.group.add(this.worldLife.group);

    // --- boje i bąbelkowe pierścienie punktów wyławiania skrzyń
    this.salvageGroup = new THREE.Group();
    this.salvageGroup.name = 'salvage-spots';
    this.scene.add(this.salvageGroup);
    this.buildSalvageVisuals();

    if (Number.isFinite(options.hour)) this.hour = (((options.hour as number) % 24) + 24) % 24;
    this.hourShown = this.hour;
    this.computeTimeOfDay();

    // --- stan początkowy
    this.waterLevelValue = isWaterLevel(options.waterLevel) ? options.waterLevel : 3;
    this.currentWaterHeight = WATER_HEIGHTS[this.waterLevelValue];
    const startX = Number.isFinite(options.x) ? (options.x as number) : PLAYER_SPAWN.x;
    const startZ = Number.isFinite(options.z) ? (options.z as number) : PLAYER_SPAWN.z;
    this.playerX = 0;
    this.playerZ = 0;
    this.placePlayerExterior(startX, startZ, true);
    this.currentRegion = getRegionAt(this.playerX, this.playerZ);

    // --- łódź Józefa + kilwater
    const boatPack = buildBoatModel();
    this.boatGroup = boatPack.group;
    this.boatLanternMat = boatPack.lanternMat;
    this.boatLight = boatPack.light;
    this.scene.add(this.boatGroup);
    const wakePack = buildWake();
    this.boatWake = wakePack.mesh;
    this.wakeMat = wakePack.mat;
    this.scene.add(this.boatWake);
    for (let i = 0; i < BOAT_WAKE_COUNT; i++) {
      this.wakeParts.push({ x: 0, z: 0, rot: 0, age: 0, life: 1, size: 0.5, active: false });
    }

    // --- deszcz (3D smugi) i ptaki
    const rainPack = buildRain();
    this.rainLines = rainPack.lines;
    this.rainMat = rainPack.mat;
    this.rainPositions = rainPack.positions;
    this.rainPosAttr = rainPack.posAttr;
    this.rainData = rainPack.data;
    this.scene.add(this.rainLines);
    const birdsPack = buildBirds();
    this.birdsGroup = birdsPack.group;
    this.birdBodyIM = birdsPack.bodyIM;
    this.birdWingIM = birdsPack.wingIM;
    this.birds = birdsPack.birds;
    this.scene.add(this.birdsGroup);

    // --- drezyna z estakadą i widma 1947
    this.trestle = buildTrestle(this.rail);
    this.scene.add(this.trestle);
    for (const [x, z] of (this.trestle.userData.posts ?? []) as Array<[number, number]>) this.collision.addBox(x, z, 1, 0, 0.12, 0.12, GROUND);
    this.handcarModel = buildHandcarModel();
    this.scene.add(this.handcarModel.group);
    this.updateHandcarVisual();
    for (const g of GHOSTS_1947) {
      const ghost = buildGhost();
      ghost.name = g.id;
      this.ghostGroup.add(ghost);
    }
    this.scene.add(this.ghostGroup);

    // --- pojazdy Garażu PRL, słup światła, bramki rajdu i linia GPS (w grupie zewnętrznej)
    const defaultVehicle: VehicleId = 'maluch';
    this.activeVehicle = defaultVehicle;
    this.taxiModel = this.getOrCreateVehicleModel(defaultVehicle);
    this.exterior.group.add(this.taxiModel.group);
    this.taxiBeacon = buildTaxiBeacon();
    this.exterior.group.add(this.taxiBeacon);
    this.gpsStrip = buildGpsStrip();
    this.exterior.group.add(this.gpsStrip.group);
    this.vehicleFx = new VehicleFx(getTerrainHeight);
    this.exterior.group.add(this.vehicleFx.group);
    this.rallyGatesGroup.name = 'rally-gates';
    this.exterior.group.add(this.rallyGatesGroup);
    this.updateTaxiVisual(0);

    // --- pogoda (stan początkowy = preset od razu)
    this.weatherKind = isWeatherKind(options.weather) ? options.weather : 'amber_dusk';
    this.initWeatherState();
    this.applyWeatherToScene();
    this.boatVisualY = this.computeBoatFloatY();
    this.updateBoatVisual(0, 0);
    this.updateBirds(0);

    // --- walka: grupa, cząsteczki, efekty broni, przeciwnicy, progresja startowa
    this.combatGroup = new THREE.Group();
    this.combatGroup.name = 'combat';
    this.scene.add(this.combatGroup);

    // pula cząsteczek (sól, iskry, dym)
    this.fxMat = new THREE.MeshBasicMaterial({ color: 0xffffff, map: makeSoftDotTexture(), transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false });
    this.fxMat.toneMapped = false;
    this.fxMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(3.2, 3.2), this.fxMat, FX_COUNT);
    this.fxMesh.frustumCulled = false;
    this.fxMesh.renderOrder = 6;
    this.fxMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.fxDummy.position.set(0, -999, 0);
    this.fxDummy.scale.setScalar(0.0001);
    this.fxDummy.updateMatrix();
    this.fxColor.setRGB(0, 0, 0);
    for (let i = 0; i < FX_COUNT; i++) {
      this.fxParts.push({ active: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 1, size: 0.1, r: 1, g: 1, b: 1, gravity: 0, drag: 0 });
      this.fxMesh.setMatrixAt(i, this.fxDummy.matrix);
      this.fxMesh.setColorAt(i, this.fxColor);
    }
    this.fxMesh.instanceMatrix.needsUpdate = true;
    if (this.fxMesh.instanceColor) this.fxMesh.instanceColor.needsUpdate = true;
    this.combatGroup.add(this.fxMesh);

    // łuk zamachu łomu
    this.swingGroup = new THREE.Group();
    this.swingGroup.visible = false;
    this.swingPivot = new THREE.Group();
    this.swingGroup.add(this.swingPivot);
    this.swingMatA = basicGlow(0xffd9a0, 0, true);
    this.swingMatA.side = THREE.DoubleSide;
    this.swingMatB = basicGlow(0xfff2d0, 0, true);
    this.swingMatB.side = THREE.DoubleSide;
    // smuga za łomem: najjaśniejsza przy czubku, gaśnie ku ogonowi i ku środkowi
    const arcGeo = new THREE.RingGeometry(0.62, 1.0, 28, 4, Math.PI / 2 - 0.95, 1.9);
    const arcAt = arcGeo.getAttribute('position');
    const arcCol: number[] = [];
    for (let i = 0; i < arcAt.count; i++) {
      const along = clamp((Math.atan2(arcAt.getY(i), arcAt.getX(i)) - Math.PI / 2 + 0.95) / 1.9, 0, 1);
      const across = (Math.hypot(arcAt.getX(i), arcAt.getY(i)) - 0.62) / 0.38;
      const v = along ** 1.6 * across * (across > 0.9 ? 0.35 : 1);
      arcCol.push(v, v, v);
    }
    arcGeo.setAttribute('color', new THREE.Float32BufferAttribute(arcCol, 3));
    this.swingMatA.vertexColors = this.swingMatB.vertexColors = true;
    this.swingGroup.rotation.z = 0.5; // cios idzie z góry, znad lewego ramienia
    for (const mat of [this.swingMatA, this.swingMatB]) {
      const arc = new THREE.Mesh(arcGeo, mat);
      arc.rotation.x = Math.PI / 2;
      this.swingPivot.add(arc);
    }
    this.swingGroup.renderOrder = 7;
    this.combatGroup.add(this.swingGroup);

    // błysk latarni solnej (stożek + światło)
    this.flashGroup = new THREE.Group();
    this.flashGroup.visible = false;
    this.flashMatA = basicGlow(0xffe0a0, 0, true);
    this.flashMatA.side = THREE.DoubleSide;
    this.flashMatB = basicGlow(0xfff4d6, 0, true);
    this.flashMatB.side = THREE.DoubleSide;
    const coneGeo = buildFlashWaveGeometry();
    softenEdges(this.flashMatA);
    softenEdges(this.flashMatB);
    for (const mat of [this.flashMatA, this.flashMatB]) {
      const cone = new THREE.Mesh(coneGeo, mat);
      cone.rotation.x = -Math.PI / 2;
      cone.position.z = 0.5;
      this.flashGroup.add(cone);
    }
    this.combatGroup.add(this.flashGroup);
    this.flashLight = new THREE.PointLight(0xffd890, 0, 30, 2);
    this.combatGroup.add(this.flashLight);

    this.fxLight = new THREE.PointLight(0xffb45c, 0, 16, 2);
    this.combatGroup.add(this.fxLight);

    // punkty zadumy (zewnętrzne) — delikatny ciepły krąg latarni
    for (const spot of CONTEMPLATION_SPOTS) {
      if (spot.interiorId) continue;
      const sy = getTerrainHeight(spot.x, spot.z);
      const g = new THREE.Group();
      g.name = `contemplation-${spot.id}`;
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.65, 0.035, 8, 28),
        basicGlow(0xf5d28b, 0.55, true),
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.08;
      g.add(ring);
      const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), basicGlow(0xffe7b0, 0.85, true));
      orb.position.y = 1.05;
      g.add(orb);
      g.position.set(spot.x, sy, spot.z);
      this.exterior.group.add(g);
    }

    this.worldEvents = new WorldEvents({
      scene: this.scene,
      camera: this.camera,
      renderer: this.renderer,
      hemiLight: this.hemiLight,
      sunLight: this.sunLight,
      fog: this.outdoorFog,
      background: this.outdoorBackground,
      skyUniforms: this.exterior.skyMaterial.uniforms,
      waterUniforms: this.exterior.waterMaterial.uniforms,
      groundAt: getTerrainHeight,
      emit: (ev) => this.callbacks.onWorldEvent?.(ev),
      shake: (intensity, duration) => this.cameraShake(intensity, duration),
    });

    this.buildEnemies();
    try {
      this.syncProgression(createDefaultProgression());
    } catch {
      /* bezpiecznik: zostają wartości domyślne */
    }

    this.camPitch = OUTSIDE_PITCH;
    this.camDistTarget = OUTSIDE_CAM_DISTANCE;
    this.camDist = OUTSIDE_CAM_DISTANCE;
    this.faceTowards(START_LOOK.x, START_LOOK.z);
    this.activeTarget = this.computeActiveTarget(null);

    // --- zdarzenia
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerUp);
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('blur', this.handleBlur);
    document.addEventListener('visibilitychange', this.handleVisibility);
    el.addEventListener('pointerdown', this.handlePointerDown);
    el.addEventListener('wheel', this.handleWheel, { passive: false });
    el.addEventListener('contextmenu', this.handleContextMenu);

    packGeometries(this.scene);
    this.initPostProcessing();
    this.sizeW = 0;
    if (options.settings) this.applySettings(options.settings);
    this.resize();
    // Pre-kompilacja shaderów świata zewnętrznego przy starcie — brak mikro-przycięć
    // przy pierwszym przelocie nad nowymi regionami.
    try {
      // Sterownik kompiluje w tle, a pierwsza klatka czeka na wynik (najwyżej 15 s) zamiast blokować kartę.
      const compiled = this.pipeline ? this.pipeline.compile(this.scene, this.camera) : this.renderer.compileAsync(this.scene, this.camera);
      void Promise.race([compiled, new Promise((done) => setTimeout(done, 15000))])
        .catch(() => undefined)
        .then(() => (this.shadersReady = true));
    } catch (err) {
      console.warn('GameEngine: pre-kompilacja shaderów nie powiodła się.', err);
      this.shadersReady = true;
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  Właściwości tylko do odczytu
  // ═══════════════════════════════════════════════════════════════════════════

  get canvas(): HTMLCanvasElement {
    return this.renderer.domElement;
  }

  get interiorId(): InteriorId | null {
    return this.currentInterior;
  }

  get region(): RegionId {
    return this.currentRegion;
  }

  get waterLevel(): WaterLevel {
    return this.waterLevelValue;
  }

  get waterHeight(): number {
    return this.currentWaterHeight;
  }

  get position(): { x: number; y: number; z: number } {
    return { x: this.playerX, y: this.playerY, z: this.playerZ };
  }

  get heading(): number {
    return this.playerHeading;
  }

  /** Liczniki pojazdu dla deski rozdzielczej i minimapy (null = pieszo). */
  get driveView(): { speed: number; rpm: number; gear: number; reversing: boolean; handbrake: boolean } | null {
    if (!this.taxiBoarded) return null;
    const c = this.car;
    return { speed: Math.hypot(c.u, c.v), rpm: c.rpm, gear: c.gear, reversing: c.reversing, handbrake: this.carInput.handbrake };
  }

  get cameraYaw(): number {
    return this.camYaw;
  }

  get sonar(): SonarSignal {
    return this.sonarSignal;
  }

  get currentTarget(): InteractableTarget | null {
    return this.activeTarget;
  }

  get paused(): boolean {
    return this.pausedFlag;
  }

  get isRunning(): boolean {
    return this.running;
  }

  get isDisposed(): boolean {
    return this.disposed;
  }

  /** Bieżący stan łodzi przewoźnika Józefa (kopia). */
  get boat(): BoatState {
    return { x: this.boatX, z: this.boatZ, yaw: this.boatYaw, speed: this.boatSpeed, boarded: this.boatBoarded };
  }

  get isBoarded(): boolean {
    return this.boatBoarded;
  }

  /** Bieżąca pogoda zewnętrzna. */
  get weather(): WeatherKind {
    return this.weatherKind;
  }

  /** Ustawia pogodę (płynne przejście wizualne ~2–3 s). */
  setWeather(weather: WeatherKind): void {
    if (!isWeatherKind(weather)) return;
    this.weatherKind = weather;
    this.weatherTimer = 0;
    if (weather !== 'salt_storm') {
      this.lightningFlash = 0;
      this.lightningTimer = 4 + Math.random() * 4;
    }
    // ręczna / scenariuszowa zmiana pogody nie liczy się jako naturalny sztorm
    this.stormNatural = false;
    if (this.currentInterior === null) this.sunLight.visible = true;
  }

  /** Przełącza pogodę na następną w kolejności i ją zwraca. */
  cycleWeather(): WeatherKind {
    const idx = WEATHER_ORDER.indexOf(this.weatherKind);
    const next = WEATHER_ORDER[(idx + 1) % WEATHER_ORDER.length];
    this.setWeather(next);
    return next;
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  Tryb filmowy: płynne przeloty kamery po prawdziwym świecie 3D
  // ═══════════════════════════════════════════════════════════════════════════

  /** Czy trwa filmowy przelot kamery (cutscenka w silniku). */
  isCinematicActive(): boolean {
    return this.cinematicActive;
  }

  /**
   * Rozpoczyna filmowy przelot kamery w głównym silniku 3D.
   * Zapisuje pełny poprzedni stan świata (pogoda, pora dnia, woda, wnętrze, widoczności),
   * ustawia klimat scenki i buduje płynne krzywe Catmull-Rom nad prawdziwymi landmarkami.
   */
  startCinematicCutscene(id: CinematicCutsceneId, durationSec: number, own?: FlightPath): void {
    if (this.disposed) return;
    if (this.cinematicActive) this.stopCinematicCutscene();
    const path = own ?? CINEMATIC_PATHS[id];
    if (!path) return;
    const dur = Number.isFinite(durationSec) && durationSec > 0.1 ? durationSec : 28;

    const interiorId = this.currentInterior;
    const interiorRoot = interiorId ? this.interiors.get(interiorId)?.root ?? null : null;
    const extraObjs: THREE.Object3D[] = [
      this.boatGroup,
      this.boatWake,
      this.trestle,
      this.handcarModel.group,
      this.ghostGroup,
      this.birdsGroup,
      this.rainLines,
      this.salvageGroup,
      this.taxiBeacon,
      this.gpsStrip.group,
    ];

    this.cinematicSaved = {
      fov: this.camera.fov,
      weather: this.weatherKind,
      hour: this.hour,
      hourShown: this.hourShown,
      weatherTimer: this.weatherTimer,
      stormNatural: this.stormNatural,
      waterLevelValue: this.waterLevelValue,
      currentWaterHeight: this.currentWaterHeight,
      interiorId,
      playerGroupVisible: this.exterior.playerGroup.visible,
      combatGroupVisible: this.combatGroup.visible,
      exteriorVisible: this.exterior.group.visible,
      sunVisible: this.sunLight.visible,
      hemiIntensity: this.hemiLight.intensity,
      sceneFog: this.scene.fog,
      sceneBackground: this.scene.background,
      exposure: this.renderer.toneMappingExposure,
      lanternIntensity: this.exterior.playerLanternLight.intensity,
      lanternDistance: this.exterior.playerLanternLight.distance,
      extraVisibility: extraObjs.map((obj) => ({ obj, visible: obj.visible })),
      interiorRoot,
      interiorRootVisible: interiorRoot ? interiorRoot.visible : false,
      shadowLastX: this.lastShadowX,
      shadowLastZ: this.lastShadowZ,
    };

    // tymczasowo pokaż zewnętrzny świat 3D (nawet gdy gracz był we wnętrzu)
    if (interiorRoot) interiorRoot.visible = false;
    this.exterior.group.visible = true;
    for (const obj of extraObjs) {
      // znacznik celu i strzałki trasy nie należą do kadru
      obj.visible = obj !== this.rainLines && obj !== this.taxiBeacon && obj !== this.gpsStrip.group;
    }
    this.combatGroup.visible = false;
    this.exterior.playerGroup.visible = false;
    this.sunLight.visible = true;
    this.hemiLight.intensity = HEMI_OUTSIDE;
    this.scene.fog = this.outdoorFog;
    this.scene.background = this.outdoorBackground;
    this.renderer.toneMappingExposure = EXPOSURE_OUTSIDE;

    // klimat dopasowany do scenki
    let hour = 17.35;
    let weather: WeatherKind = 'amber_dusk';
    switch (id) {
      case 'intro':
        hour = 17.35;
        weather = 'amber_dusk';
        this.waterLevelValue = 3;
        this.currentWaterHeight = WATER_HEIGHTS[3];
        break;
      case 'dom_matki':
        hour = 18.2;
        weather = 'amber_dusk';
        break;
      case 'sluice':
        hour = 16.6;
        weather = 'mist';
        break;
      case 'sanatorium_1979':
        hour = 19.6;
        weather = 'mist';
        break;
      case 'obiekt04':
        hour = 21.2;
        weather = 'mist';
        break;
      case 'sluice_2':
        hour = 15.8;
        weather = 'rain';
        break;
      case 'podziemne_miasto':
        hour = 22.0;
        weather = 'mist';
        break;
      case 'krypta_imion':
        hour = 20.4;
        weather = 'stillness';
        break;
      case 'sluice_3':
        hour = 17.8;
        weather = 'amber_dusk';
        break;
      case 'monolith':
        hour = 18.4;
        weather = 'amber_dusk';
        this.waterLevelValue = 0;
        this.currentWaterHeight = WATER_HEIGHTS[0];
        break;
      case 'case2_intro':
        hour = 16.4;
        weather = 'mist';
        break;
      case 'case2_1962':
        hour = 5.6;
        weather = 'rain';
        break;
      case 'case2_0312':
        hour = 3.2;
        weather = 'stillness';
        break;
      case 'cap_intro':
        hour = 17.2;
        weather = 'amber_dusk';
        break;
      case 'cap_nina':
        hour = 15.4;
        weather = 'mist';
        break;
      case 'cap_klarowka':
        hour = 20.6;
        weather = 'mist';
        break;
      case 'cap_noc':
        hour = 21.4;
        weather = 'stillness';
        break;
    }
    if (own) { hour = own.hour; weather = own.weather; }
    this.hour = ((hour % 24) + 24) % 24;
    this.hourShown = this.hour;
    this.computeTimeOfDay();
    this.setWeather(weather);
    this.initWeatherState();
    this.weatherTimer = 0;
    this.applyWeatherToScene();

    this.cinematicPosCurve = new THREE.CatmullRomCurve3(
      path.pos.map((p) => new THREE.Vector3(p[0], p[1], p[2])),
      false,
      'centripetal',
      0.5,
    );
    this.cinematicLookCurve = new THREE.CatmullRomCurve3(
      path.look.map((p) => new THREE.Vector3(p[0], p[1], p[2])),
      false,
      'centripetal',
      0.5,
    );
    this.cinematicDuration = dur;
    this.cinematicElapsed = 0;
    this.cinematicActive = true;
    this.shoreDirty = true;
    // kadr daleko od gracza: okolica powstaje na czarnym ekranie, scena czeka (`isWorldArriving`)
    const [sx, , sz] = path.pos[0];
    this.beginArrival(sx, sz, true);
    this.builtX = sx;
    this.builtZ = sz;
    this.applyCinematicFrame(0);
  }

  /** Czasy klatek (ms) od włączenia pomiaru; pod planszą nic się nie zapisuje. */
  private frameLog: number[] | null = null;

  /** Zaczyna nowy pomiar i oddaje poprzedni; `false` kończy. */
  measureFrames(on: boolean): number[] {
    const done = this.frameLog ?? [];
    this.frameLog = on ? [] : null;
    return done;
  }

  /** Grota pod Szybem Siódmym dla testu wydajności: kamera stoi i powoli się obraca. */
  setBenchMine(on: boolean): void {
    if (on === this.benchMine) return;
    this.benchMine = on;
    if (on) {
      this.benchReturn = [this.playerX, this.playerZ, this.camYaw];
      this.enterInterior('kopalnia_s47');
      const cave = mineCaverns().find((c) => c.id === 'cv_osada');
      if (cave) this.teleportInterior(cave.x, cave.z);
    } else {
      this.exitInterior(this.benchReturn[0], this.benchReturn[1]);
      this.camYaw = this.benchReturn[2];
    }
  }
  private benchMine = false;
  private benchReturn: [number, number, number] = [0, 0, 0];

  /** Nazwa karty graficznej i rozmiar obrazu do raportu z testu. */
  describeOutput(): { gpu: string; canvas: string; scene: string } {
    const gl = this.renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info');
    const px = (r: number): string => `${Math.round(this.sizeW * r)}×${Math.round(this.sizeH * r)}`;
    return {
      gpu: String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER)),
      canvas: px(this.baseDpr),
      scene: px(this.postEnabled ? this.dpr : this.baseDpr),
    };
  }

  /** Czy świat wokół nowego miejsca jeszcze powstaje pod planszą. */
  isWorldArriving(): boolean {
    return arrival.on;
  }

  /** Ustawia czas trwania przelotu (sekundy od startu) i natychmiast ustawia kamerę. */
  setCinematicTime(elapsedSec: number): void {
    if (!this.cinematicActive) return;
    this.cinematicElapsed = Number.isFinite(elapsedSec) ? Math.max(0, elapsedSec) : 0;
    this.applyCinematicFrame(0);
  }

  /** Kończy przelot i przywraca dokładnie zapisany stan świata. */
  stopCinematicCutscene(): void {
    if (!this.cinematicActive) return;
    const saved = this.cinematicSaved;
    this.cinematicActive = false;
    this.cinematicPosCurve = null;
    this.cinematicLookCurve = null;
    this.cinematicSaved = null;
    this.cinematicElapsed = 0;

    if (saved) {
      for (const entry of saved.extraVisibility) entry.obj.visible = entry.visible;
      this.exterior.group.visible = saved.exteriorVisible;
      if (saved.interiorRoot) saved.interiorRoot.visible = saved.interiorRootVisible;
      this.exterior.playerGroup.visible = saved.playerGroupVisible;
      this.combatGroup.visible = saved.combatGroupVisible;

      this.hour = saved.hour;
      this.hourShown = saved.hourShown;
      this.computeTimeOfDay();
      this.setWeather(saved.weather);
      this.stormNatural = saved.stormNatural;
      this.initWeatherState();
      this.weatherTimer = saved.weatherTimer;
      this.waterLevelValue = saved.waterLevelValue;
      this.currentWaterHeight = saved.currentWaterHeight;
      this.shoreDirty = true;
      if (saved.interiorId === null) this.applyWeatherToScene();

      this.sunLight.visible = saved.sunVisible;
      this.hemiLight.intensity = saved.hemiIntensity;
      this.scene.fog = saved.sceneFog;
      this.scene.background = saved.sceneBackground;
      this.renderer.toneMappingExposure = saved.exposure;
      this.exterior.playerLanternLight.intensity = saved.lanternIntensity;
      this.exterior.playerLanternLight.distance = saved.lanternDistance;
      this.camera.fov = saved.fov;
      this.camera.updateProjectionMatrix();
      this.lastShadowX = saved.shadowLastX;
      this.lastShadowZ = saved.shadowLastZ;
      this.renderer.shadowMap.needsUpdate = true;
      this.sunLight.shadow.needsUpdate = true;
      if (saved.interiorId === null) this.beginArrival(this.playerX, this.playerZ);
    }
    this.updateCamera(0, true);
  }

  private applyCinematicFrame(dt: number): void {
    const posCurve = this.cinematicPosCurve;
    const lookCurve = this.cinematicLookCurve;
    if (!posCurve || !lookCurve) return;
    const dur = Math.max(0.001, this.cinematicDuration);
    const t = clamp(this.cinematicElapsed / dur, 0, 1);
    const s = t * t * (3 - 2 * t);
    const u = 0.72 * t + 0.28 * s;

    const pos = this.cinematicPos.copy(posCurve.getPoint(u));
    const look = this.cinematicLook.copy(lookCurve.getPoint(u));
    pos.y = Math.max(pos.y, getTerrainHeight(pos.x, pos.z) + 3.4, this.currentWaterHeight + 2.4);
    // delikatny, filmowy oddech kamery (zero drgawek)
    pos.y += Math.sin(this.cinematicElapsed * 0.7) * 0.08 + Math.sin(this.cinematicElapsed * 0.31 + 1.4) * 0.04;

    this.camera.fov = 48 - 4 * u;
    this.camera.updateProjectionMatrix();
    this.camera.position.copy(pos);
    this.camera.lookAt(look);

    // żywy świat wokół kamery: LOD0 drzew, światła, dymy, autobusy PKS
    const fx = pos.x;
    const fz = pos.z;
    this.syncExteriorCinematic(dt, fx, fz);
    this.ambientLife.update(dt, this.elapsed, fx, fz, this.currentWaterHeight, this.timeOfDay.phase === 'night');
    this.worldLife.update(dt, this.elapsed, fx, fz, this.camera, this.hour, this.weatherKind, this.ambientLife.actors);
    this.updateBirds(this.elapsed);

    // cel cieni i słońca podąża za punktem kadru (landmark)
    const d = this.todSunDir;
    const el = this.wxSunElev;
    const baseY = Math.max(getTerrainHeight(look.x, look.z), this.currentWaterHeight);
    this.sunLight.position.set(look.x + d.x * 140, baseY + d.y * 140 * el + 12, look.z + d.z * 140);
    this.sunTarget.set(look.x, baseY + 2, look.z);
    this.sunLight.target.position.copy(this.sunTarget);
    this.sunLight.target.updateMatrixWorld();
  }

  private syncExteriorCinematic(dt: number, fx: number, fz: number): void {
    this.sonarOrigin.set(fx, this.currentWaterHeight + 0.06, fz);
    this.exterior.update({
      elapsed: this.elapsed,
      dt,
      waterHeight: inMassif(fx, fz) ? -100 : this.waterAt(fx, fz),
      playerX: fx,
      playerZ: fz,
      sonarOrigin: this.sonarOrigin,
      sonarRadius: 0,
      sonarAlpha: 0,
      collectedArtifacts: this.collected,
      heardEchoes: this.heardEchoes,
      activatedSluices: this.activatedSluices,
    });
    this.outdoorFog.density = this.groundFogDensity;
    this.applyAltitudeView(fx, this.cinematicPos.y, fz);
    this.sea.update(this.elapsed, fx, fz, this.nightFactor);
    updateInlandWater(this.elapsed, this.nightFactor);
    this.resort.update(this.elapsed, this.nightFactor);
    this.seasideTown.update(this.elapsed, this.nightFactor, this.playerX, this.playerZ);
    // ukryty gracz nie rzuca własnej latarni w kadr
    this.exterior.playerLanternLight.intensity = 0;
  }

  /**
   * Grywalny epilog: przenosi gracza na groblę Starego Przypławia (wychodzi z wnętrza/łodzi),
   * ustawia niebo, światło i poziom wody dopasowane do zakończenia i wycisza przeciwników.
   */
  enterEpilogueMode(endingId: EndingId): void {
    if (this.disposed) return;
    this.epilogueEnding = endingId;

    let hour = 17.2;
    let weather: WeatherKind = 'amber_dusk';
    let water: WaterLevel = 2;
    switch (endingId) {
      case 'przerwanie_paktu':
      case 'uwolnienie_matki':
      case 'prawda_obiektu_04':
        hour = 7.1;
        weather = 'stillness';
        water = 0;
        break;
      case 'wieczna_cisza':
        hour = 8.6;
        weather = 'mist';
        water = 2;
        break;
      case 'pociag_widmo':
        hour = 19.1;
        weather = 'amber_dusk';
        water = 2;
        break;
      case 'zamiana_imion':
      default:
        hour = 17.0;
        weather = 'mist';
        water = 1;
        break;
    }

    this.hour = ((hour % 24) + 24) % 24;
    this.hourShown = this.hour;
    this.computeTimeOfDay();
    this.setWeather(weather);
    this.initWeatherState();
    this.setWaterLevel(water, true);
    this.teleportExterior(EPILOGUE_SPAWN.x, EPILOGUE_SPAWN.z);
    this.shoreDirty = true;
    this.applyWeatherToScene();

    this.calmEnemies();
    for (const e of this.enemies) {
      e.aggro = false;
      e.windupTimer = 0;
      e.rig.root.visible = false;
      e.bar.group.visible = false;
    }
    this.clearProjectiles();
    this.updateRegion(getRegionAt(this.playerX, this.playerZ));
    this.activeTarget = this.computeActiveTarget(null);
    this.sonarSignal = this.computeSonarSignal();
    this.syncExterior(0);
  }

  /** Kończy tryb epilogu: zdejmuje barwienie nieba i przywraca przeciwników. */
  exitEpilogueMode(): void {
    if (this.disposed) return;
    this.epilogueEnding = null;
    const outside = this.currentInterior === null;
    this.combatGroup.visible = outside;
    if (outside) this.applyWeatherToScene();
  }

  /**
   * Czyści ulotny stan świata przed nową grą / NG+ / importem zapisu. Wywołujący
   * musi potem zsynchronizować postęp i ustawić pozycję oraz poziom wody.
   */
  /**
   * Kinowy kurs PKS (Fast Travel): 4.8 s lotu kamerą filmową (FOV 46°, CatmullRomCurve3)
   * nisko wzdłuż trasy + letterbox 2.39:1 + napis. Pomijalny Space/Escape.
   */
  playCinematicBusRide(
    fromX: number,
    fromZ: number,
    toX: number,
    toZ: number,
    destName: string,
    onComplete: () => void,
  ): void {
    if (this.disposed) return;
    if (this.transitActive) this.finishTransitRide(false);
    if (this.cinematicActive) this.stopCinematicCutscene();

    const mid1X = fromX + (toX - fromX) * 0.33;
    const mid1Z = fromZ + (toZ - fromZ) * 0.33;
    const mid2X = fromX + (toX - fromX) * 0.67;
    const mid2Z = fromZ + (toZ - fromZ) * 0.67;
    const dist = Math.hypot(toX - fromX, toZ - fromZ);
    const nx = dist > 0.01 ? -(toZ - fromZ) / dist : 0;
    const nz = dist > 0.01 ? (toX - fromX) / dist : 0;
    const sway = Math.min(24, dist * 0.08);
    const groundY = (x: number, z: number) => Math.max(getTerrainHeight(x, z), this.currentWaterHeight);

    const p0 = new THREE.Vector3(fromX, groundY(fromX, fromZ) + 6.5, fromZ);
    const p1 = new THREE.Vector3(mid1X + nx * sway, groundY(mid1X, mid1Z) + 11.5, mid1Z + nz * sway);
    const p2 = new THREE.Vector3(mid2X - nx * sway * 0.6, groundY(mid2X, mid2Z) + 13.5, mid2Z - nz * sway * 0.6);
    const p3 = new THREE.Vector3(toX, groundY(toX, toZ) + 7.2, toZ);

    const l0 = new THREE.Vector3(mid1X, groundY(mid1X, mid1Z) + 3.0, mid1Z);
    const l1 = new THREE.Vector3(mid2X, groundY(mid2X, mid2Z) + 3.5, mid2Z);
    const l2 = new THREE.Vector3(toX, groundY(toX, toZ) + 2.4, toZ);
    const l3 = new THREE.Vector3(toX + (toX - fromX) * 0.06, groundY(toX, toZ) + 2.0, toZ + (toZ - fromZ) * 0.06);

    this.transitKind = 'bus';
    this.transitDuration = 4.8;
    this.transitElapsed = 0;
    this.transitSavedFov = this.camera.fov;
    this.transitPosCurve = new THREE.CatmullRomCurve3([p0, p1, p2, p3], false, 'centripetal', 0.5);
    this.transitLookCurve = new THREE.CatmullRomCurve3([l0, l1, l2, l3], false, 'centripetal', 0.5);
    this.transitDestX = toX;
    this.transitDestZ = toZ;
    this.transitOnComplete = onComplete;
    this.transitActive = true;
    this.exterior.playerGroup.visible = false;
    this.mountTransitOverlay(`KURS PKS · AUTOSAN H9 → ${destName.toUpperCase()} · [SPACJA] Pomiń`);
    this.applyTransitFrame(0);
  }

  /**
   * Kinowy przejazd Metrem M-47 na peronie w `podziemne_miasto`: 5.8 s,
   * kamera wzdłuż tunelu (x: -54 → +54, y: 2.8, z: 15), letterbox 2.39:1 + stukot szyn.
   * Z innych stacji kamera najpierw przenosi się do tunelu. `onArrive` = koniec jazdy albo pominięcie.
   */
  playCinematicMetroRide(onArrive: () => void): void {
    if (this.disposed || this.transitActive) return;
    if (this.currentInterior !== 'podziemne_miasto') this.enterInterior('podziemne_miasto');
    if (this.cinematicActive) this.stopCinematicCutscene();

    const p0 = new THREE.Vector3(-54, 2.8, 15);
    const p1 = new THREE.Vector3(-18, 2.8, 15);
    const p2 = new THREE.Vector3(18, 2.8, 15);
    const p3 = new THREE.Vector3(54, 2.8, 15);

    const l0 = new THREE.Vector3(-34, 2.5, 15);
    const l1 = new THREE.Vector3(2, 2.5, 15);
    const l2 = new THREE.Vector3(38, 2.5, 15);
    const l3 = new THREE.Vector3(64, 2.5, 15);

    this.transitKind = 'metro';
    this.transitDuration = 5.8;
    this.transitElapsed = 0;
    this.transitSavedFov = this.camera.fov;
    this.transitPosCurve = new THREE.CatmullRomCurve3([p0, p1, p2, p3], false, 'centripetal', 0.5);
    this.transitLookCurve = new THREE.CatmullRomCurve3([l0, l1, l2, l3], false, 'centripetal', 0.5);
    this.transitDestX = this.playerX;
    this.transitDestZ = this.playerZ;
    this.transitOnComplete = onArrive;
    this.transitActive = true;
    this.mountTransitOverlay('LINIA M-47 · PRZEJAZD TUNELOWY · [SPACJA] Pomiń');
    this.startMetroClackAudio();
    this.applyTransitFrame(0);
  }

  /**
   * Przeniesienie daleko od zbudowanej okolicy: świat powstaje porcjami pod planszą,
   * więc gra ani na chwilę nie staje. Przy starcie (bez obrazu) budowa idzie od razu.
   */
  private beginArrival(x: number, z: number, cinematic = false): void {
    if (!this.shadersReady || !this.running || this.transitActive || (this.cinematicActive && !cinematic)) return;
    if (Math.abs(x - this.builtX) < 250 && Math.abs(z - this.builtZ) < 250) return;
    arrival.on = true;
    this.veilSince = performance.now();
    this.veilReady = 0;
    beginFrameBudget();
    if (!this.veilEl) {
      this.veilEl = document.createElement('div');
      this.veilEl.className = 'sz-veil';
      document.body.appendChild(this.veilEl);
    }
    this.veilEl.classList.remove('is-gone');
  }

  /** Koniec klatki pod planszą; true = tej klatki nie trzeba rysować. */
  private stepArrival(): boolean {
    if (!arrival.on) return false;
    if (arrival.pending && performance.now() - this.veilSince < VEIL_LIMIT_MS) {
      this.veilReady = 0;
      return true;
    }
    // dwie klatki pod planszą: karta graficzna dostaje nowe siatki i shadery, zanim gracz je zobaczy
    if (this.veilReady++ >= 2) {
      arrival.on = false;
      this.veilEl?.classList.add('is-gone');
    }
    return false;
  }

  private mountTransitOverlay(caption: string): void {
    this.unmountTransitOverlay();
    const wrap = document.createElement('div');
    wrap.style.cssText =
      'position:fixed;inset:0;z-index:9400;pointer-events:none;display:flex;flex-direction:column;justify-content:space-between;';
    const barStyle = 'height:12vh;min-height:48px;background:#050606;width:100%;';
    const top = document.createElement('div');
    top.style.cssText = barStyle;
    const bot = document.createElement('div');
    bot.style.cssText =
      `${barStyle}display:flex;align-items:center;justify-content:center;padding:0 16px;color:#ead9b0;font-family:"Courier New",monospace;font-size:13px;letter-spacing:1.6px;text-transform:uppercase;text-align:center;`;
    bot.textContent = caption;
    wrap.appendChild(top);
    wrap.appendChild(bot);
    document.body.appendChild(wrap);
    this.transitOverlayEl = wrap;

    const onKey = (ev: KeyboardEvent): void => {
      if (ev.code === 'Space' || ev.key === 'Escape') {
        ev.preventDefault();
        ev.stopPropagation();
        this.finishTransitRide(true);
      }
    };
    this.transitKeyHandler = onKey;
    window.addEventListener('keydown', onKey, true);
  }

  private unmountTransitOverlay(): void {
    if (this.transitKeyHandler) {
      window.removeEventListener('keydown', this.transitKeyHandler, true);
      this.transitKeyHandler = null;
    }
    if (this.transitOverlayEl) {
      this.transitOverlayEl.remove();
      this.transitOverlayEl = null;
    }
    this.stopMetroClackAudio();
  }

  private startMetroClackAudio(): void {
    this.stopMetroClackAudio();
    if (audioEngine.isMuted) return;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      this.transitAudioCtx = ctx;
      const hit = () => {
        if (audioEngine.isMuted || !this.transitAudioCtx) return;
        const now = ctx.currentTime;
        for (const offset of [0, 0.14]) {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(92, now + offset);
          osc.frequency.exponentialRampToValueAtTime(42, now + offset + 0.08);
          gain.gain.setValueAtTime(0.001, now + offset);
          gain.gain.linearRampToValueAtTime(0.11, now + offset + 0.008);
          gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.09);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now + offset);
          osc.stop(now + offset + 0.095);
        }
      };
      hit();
      this.transitAudioTimer = window.setInterval(hit, 720);
    } catch {
      /* ignore audio errors */
    }
  }

  private stopMetroClackAudio(): void {
    if (this.transitAudioTimer !== null) {
      window.clearInterval(this.transitAudioTimer);
      this.transitAudioTimer = null;
    }
    if (this.transitAudioCtx) {
      void this.transitAudioCtx.close().catch(() => {});
      this.transitAudioCtx = null;
    }
  }

  private applyTransitFrame(dt: number): void {
    const posCurve = this.transitPosCurve;
    const lookCurve = this.transitLookCurve;
    if (!posCurve || !lookCurve) return;
    const u = clamp(this.transitElapsed / Math.max(0.001, this.transitDuration), 0, 1);
    const s = u * u * (3 - 2 * u);
    const t = this.transitKind === 'metro' ? u : 0.65 * u + 0.35 * s;
    const pos = this.cinematicPos.copy(posCurve.getPoint(t));
    const look = this.cinematicLook.copy(lookCurve.getPoint(t));
    if (this.transitKind === 'bus') {
      pos.y = Math.max(pos.y, getTerrainHeight(pos.x, pos.z) + 6, this.currentWaterHeight + 6);
      this.camera.fov = 46;
      this.syncExteriorCinematic(dt, pos.x, pos.z);
    } else {
      // delikatne drżenie wagonu metra na łączeniach szyn
      pos.y += Math.sin(this.transitElapsed * 18) * 0.035;
      this.camera.fov = 48;
    }
    this.camera.updateProjectionMatrix();
    this.camera.position.copy(pos);
    this.camera.lookAt(look);
  }

  private finishTransitRide(runCallback: boolean): void {
    const kind = this.transitKind;
    const destX = this.transitDestX;
    const destZ = this.transitDestZ;
    const cb = this.transitOnComplete;
    const savedFov = this.transitSavedFov;

    this.transitActive = false;
    this.transitKind = null;
    this.transitPosCurve = null;
    this.transitLookCurve = null;
    this.transitOnComplete = null;
    this.unmountTransitOverlay();

    this.camera.fov = savedFov;
    this.camera.updateProjectionMatrix();

    if (kind === 'bus') {
      this.exterior.playerGroup.visible = this.currentInterior === null;
      this.teleportExterior(destX, destZ);
    } else {
      this.updateCamera(0, true);
    }
    if (runCallback && cb) cb();
  }

  resetWorldForNewRun(): void {
    if (this.disposed) return;
    if (this.transitActive) this.finishTransitRide(false);
    this.stopCinematicCutscene();
    this.exitEpilogueMode();
    this.courierJob = null;
    this.cancelRallyStage();
    this.clearGpsWaypoint();
    this.fuelBoostSec = 0;
    this.highBeam = false;
    this.clearProjectiles();
    this.calmEnemies();
    this.defeatedEnemies.clear();
    for (const e of this.enemies) this.reviveEnemy(e);

    this.revealedHidden.clear();
    this.revealedEchoes.clear();
    this.pulseActive = false;
    this.pulseTime = 0;
    this.pulseRadius = 0;
    this.sonarCooldown = 0;
    this.worldEvents.setTriggered([]);

    this.boatX = BOAT_HOME.x;
    this.boatZ = BOAT_HOME.z;
    this.boatYaw = 0.6;
    this.boatSpeed = 0;
    this.boatBoarded = false;
    this.shoreDirty = true;
    this.boatVisualY = this.computeBoatFloatY();
    this.updateBoatVisual(this.elapsed, 0);

    this.leaveTaxi();
    this.parkTaxiAtHome();

    this.handcarS = 0;
    this.handcarPump = 0;
    this.setHandcarBoarded(false);
    this.updateHandcarVisual();

    this.hour = START_HOUR;
    this.hourShown = START_HOUR;
    this.computeTimeOfDay();
    this.setWeather('amber_dusk');
    this.initWeatherState();
    if (this.currentInterior === null) this.applyWeatherToScene();

    this.hp = this.maxHp;
    this.lampEnergy = this.maxLampEnergy;
    this.weaponCooldown = 0;
    this.dodgeCooldown = 0;
    this.dodgeTimer = 0;
    this.invulnTimer = 0;
    this.lastDamageAge = 999;
    this.flyMode = false;
    this.flyVelY = 0;
    this.enemiesDisabledFlag = false;
  }

  /** Włącza lub wyłącza Tryb Eksploracji po stronie silnika (nieśmiertelność, brak barier, lot). */
  setExplorationMode(enabled: boolean): void {
    this.explorationMode = enabled;
    if (!enabled) {
      this.flyMode = false;
      this.flyVelY = 0;
      this.enemiesDisabledFlag = false;
    }
  }

  get isExplorationMode(): boolean {
    return this.explorationMode;
  }

  get isFlying(): boolean {
    return this.flyMode;
  }

  get enemiesDisabled(): boolean {
    return this.enemiesDisabledFlag;
  }

  /** Wyłącza lub przywraca wszystkich przeciwników na mapie (Tryb Eksploracji). */
  setEnemiesDisabled(disabled: boolean): void {
    this.enemiesDisabledFlag = disabled;
    if (disabled) {
      this.calmEnemies();
      this.clearProjectiles();
      for (const e of this.enemies) {
        e.rig.root.visible = false;
        e.bar.group.visible = false;
        e.aggro = false;
        this.resetBoss(e);
      }
      this.anyEnemyAggro = false;
      this.nearestEnemyDist = Number.POSITIVE_INFINITY;
      this.nearestEnemyName = null;
    }
  }

  /** Przełącza swobodny lot / przenikanie w Trybie Eksploracji; przy wyłączeniu ląduje przez findFree. */
  setFlyMode(enabled: boolean): boolean {
    if (!this.explorationMode) {
      this.flyMode = false;
      this.flyVelY = 0;
      return false;
    }
    if (enabled) {
      if (this.currentInterior !== null) {
        const def = this.data.interiors[this.currentInterior];
        this.exitInterior(def ? def.returnX : PLAYER_SPAWN.x, def ? def.returnZ : PLAYER_SPAWN.z);
      }
      if (this.boatBoarded) {
        this.boatBoarded = false;
        this.boatSpeed = 0;
        this.camDistTarget = OUTSIDE_CAM_DISTANCE;
      }
      if (this.handcarBoarded) this.setHandcarBoarded(false);
    this.massifRide = null;
    this.rideLeft = false;
      if (this.taxiBoarded) this.leaveTaxi();
      this.flyMode = true;
      this.velX = 0;
      this.velZ = 0;
      this.flyVelY = 0;
      const ground = getTerrainHeight(this.playerX, this.playerZ);
      this.playerY = Math.max(this.playerY + 1.5, ground + 1.5);
      this.exterior.playerGroup.position.set(this.playerX, this.playerY, this.playerZ);
      this.syncExterior(0);
      return true;
    }
    if (!this.flyMode) return false;
    this.flyMode = false;
    this.flyVelY = 0;
    this.landFromFly();
    return false;
  }

  /** Bezpieczne lądowanie z lotu przez CollisionWorld.findFree (nigdy w bryle ani pod terenem). */
  private landFromFly(): void {
    const limit = CAPITAL_WORLD_HALF - WORLD_MARGIN;
    const rawX = Number.isFinite(this.playerX) ? this.playerX : PLAYER_SPAWN.x;
    const rawZ = Number.isFinite(this.playerZ) ? this.playerZ : PLAYER_SPAWN.z;
    let nx = clamp(rawX, -limit, limit);
    let nz = clamp(rawZ, -limit, limit);
    const padR = PLAYER_RADIUS_OUTSIDE + 0.14;
    const free = (px: number, pz: number): boolean =>
      Math.abs(px) <= limit &&
      Math.abs(pz) <= limit &&
      !this.pushDynamic(px, pz, padR, GROUND).hit;

    if (this.collision.overlaps(nx, nz, padR, GROUND) || !free(nx, nz)) {
      let found = this.collision.findFree(nx, nz, padR, GROUND, free, 40);
      if (!found) found = this.collision.findFree(nx, nz, padR, GROUND, free, 180);
      if (found) {
        nx = this.collision.out.x;
        nz = this.collision.out.z;
      } else {
        nx = PLAYER_SPAWN.x;
        nz = PLAYER_SPAWN.z;
      }
    }

    this.playerX = nx;
    this.playerZ = nz;
    const terrainY = getTerrainHeight(nx, nz);
    const deck = this.explorationMode || this.waterLevelValue <= 2 ? this.rail.walkableY(nx, nz) : null;
    this.playerY =
      deck !== null && deck > terrainY && !this.collision.overlaps(nx, nz, padR, DECK)
        ? deck
        : terrainY;
    this.velX = 0;
    this.velZ = 0;
    this.stepDistance = 0;
    this.exterior.playerGroup.position.set(this.playerX, this.playerY, this.playerZ);
    this.exterior.playerGroup.rotation.y = this.playerHeading;
    this.updateRegion(getRegionAt(this.playerX, this.playerZ));
    this.activeTarget = this.computeActiveTarget(null);
    this.snapCamera();
    this.syncExterior(0);
  }

  /** Ustawia dokładną godzinę dnia (0..24) natychmiast. */
  setTimeOfDayHour(hour: number): TimeOfDayState {
    if (Number.isFinite(hour)) {
      this.hour = ((hour % 24) + 24) % 24;
      this.hourShown = this.hour;
      this.computeTimeOfDay();
    }
    return this.timeOfDay;
  }

  /** Stawia wskazany pojazd obok gracza (albo podmienia w locie, gdy gracz już jedzie). */
  spawnVehicleNearPlayer(id: VehicleId): boolean {
    if (this.disposed || !(id in VEHICLES)) return false;
    if (this.currentInterior !== null) {
      const def = this.data.interiors[this.currentInterior];
      this.exitInterior(def ? def.returnX : PLAYER_SPAWN.x, def ? def.returnZ : PLAYER_SPAWN.z);
    }
    if (this.flyMode) this.setFlyMode(false);
    if (this.boatBoarded) {
      this.boatBoarded = false;
      this.boatSpeed = 0;
      this.camDistTarget = OUTSIDE_CAM_DISTANCE;
    }
    if (this.handcarBoarded) this.setHandcarBoarded(false);
    this.massifRide = null;
    this.rideLeft = false;

    this.swapVehicleModel(id);
    if (this.taxiBoarded) {
      this.placeInTaxi();
      this.updateTaxiVisual(0);
      return true;
    }

    const limit = CAPITAL_WORLD_HALF - 12;
    const yaw = this.playerHeading;
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const rx = Math.cos(yaw);
    const rz = -Math.sin(yaw);
    const candidates: Array<[number, number]> = [
      [this.playerX + fx * 4.8, this.playerZ + fz * 4.8],
      [this.playerX + rx * 4.8, this.playerZ + rz * 4.8],
      [this.playerX - rx * 4.8, this.playerZ - rz * 4.8],
      [this.playerX - fx * 4.8, this.playerZ - fz * 4.8],
    ];
    let placed = false;
    for (const [cx, cz] of candidates) {
      if (Math.abs(cx) > limit || Math.abs(cz) > limit) continue;
      if (this.carBlocked(cx, cz, yaw) === 0) {
        this.taxiX = cx;
        this.taxiZ = cz;
        placed = true;
        break;
      }
    }
    if (!placed) {
      const found = this.collision.findFree(
        this.playerX + fx * 4.5,
        this.playerZ + fz * 4.5,
        2.5,
        GROUND,
        (px, pz) => Math.abs(px) <= limit && Math.abs(pz) <= limit && this.carBlocked(px, pz, yaw) === 0,
        45,
      );
      if (found) {
        this.taxiX = this.collision.out.x;
        this.taxiZ = this.collision.out.z;
      } else {
        this.taxiX = clamp(this.playerX + fx * 4.5, -limit, limit);
        this.taxiZ = clamp(this.playerZ + fz * 4.5, -limit, limit);
      }
    }
    this.taxiYaw = yaw;
    resetCar(this.car);
    this.updateTaxiVisual(0);
    this.activeTarget = this.computeActiveTarget(null);
    return true;
  }

  /** Przywołuje łódź Józefa obok gracza (na wodę w pobliżu albo tuż przed graczem). */
  spawnBoatNearPlayer(): boolean {
    if (this.disposed) return false;
    if (this.currentInterior !== null) {
      const def = this.data.interiors[this.currentInterior];
      this.exitInterior(def ? def.returnX : PLAYER_SPAWN.x, def ? def.returnZ : PLAYER_SPAWN.z);
    }
    if (this.flyMode) this.setFlyMode(false);
    if (this.taxiBoarded) this.leaveTaxi();
    if (this.handcarBoarded) this.setHandcarBoarded(false);
    this.massifRide = null;
    this.rideLeft = false;

    const limit = WORLD_HALF_SIZE - 12;
    const fx = Math.sin(this.playerHeading);
    const fz = Math.cos(this.playerHeading);
    let bx = clamp(this.playerX + fx * 4.6, -limit, limit);
    let bz = clamp(this.playerZ + fz * 4.6, -limit, limit);
    if (this.waterLevelValue > 0) {
      const nearWater = this.findNearestNavigableWater(this.playerX, this.playerZ, 0.45, 24);
      if (nearWater) {
        bx = nearWater.x;
        bz = nearWater.z;
      } else if (this.collision.overlaps(bx, bz, 1.8, GROUND)) {
        if (this.collision.findFree(bx, bz, 1.8, GROUND, undefined, 25)) {
          bx = this.collision.out.x;
          bz = this.collision.out.z;
        }
      }
    }
    this.boatX = bx;
    this.boatZ = bz;
    this.boatYaw = this.playerHeading;
    this.boatSpeed = 0;
    this.boatBoarded = false;
    this.shoreDirty = true;
    this.boatVisualY = this.computeBoatFloatY();
    this.updateBoatVisual(this.elapsed, 0);
    this.activeTarget = this.computeActiveTarget(null);
    return true;
  }

  /** Czy aktywny jest tryb epilogu (świat bez wrogów). */
  get epilogue(): EndingId | null {
    return this.epilogueEnding;
  }

  /** Bieżący stan walki (do HUD / snapshotu). */
  get combat(): CombatRuntime {
    return this.getCombatRuntime();
  }

  get activeWeaponId(): WeaponId {
    return this.activeWeapon;
  }

  /** Bieżący stan drezyny (kopia). `branchToTunnel` = drezyna jest na odcinku prowadzącym do tunelu. */
  get handcar(): HandcarState {
    this.rail.sample(this.handcarS, this.railSample);
    return {
      x: this.railSample.x,
      z: this.railSample.z,
      t: this.handcarS / this.rail.total,
      speed: this.handcarSpeed,
      boarded: this.handcarBoarded,
      branchToTunnel: this.handcarS > this.rail.branchStart,
    };
  }

  get timeOfDay(): TimeOfDayState {
    return { hour: this.hour, phase: dayPhaseAt(this.hour) };
  }

  /** Przesuwa zegar (klawisz T: +3 h); niebo dogania go płynnie. */
  advanceTimeOfDay(hours = 3): TimeOfDayState {
    if (Number.isFinite(hours)) this.hour = (((this.hour + hours) % 24) + 24) % 24;
    return this.timeOfDay;
  }

  /** Stosuje ustawienia gracza: post-processing, jakość cieni, czułość myszy. */
  applySettings(settings: GameSettings): void {
    if (this.disposed || !settings) return;
    const prevPostEnabled = this.postEnabled;
    const prevResolutionMode = this.resolutionMode;
    const prevDynamicScale = this.dynamicScale;
    this.postEnabled = settings.postProcessing !== false;
    // Tryb rozdzielczości / upscalingu: natywny (100% 2.8K), FSR 1440→2.8K lub auto DRS.
    const resolutionMode =
      settings.resolutionMode === 'native_ssaa' ||
      settings.resolutionMode === 'fsr_quality' ||
      settings.resolutionMode === 'fsr_1440' ||
      settings.resolutionMode === 'auto_drs'
        ? settings.resolutionMode
        : 'native';
    this.resolutionMode = resolutionMode;
    if (IS_MOBILE) this.maxPixelRatio = resolutionMode === 'fsr_1440' ? 1 : resolutionMode === 'auto_drs' ? 1.5 : 2;
    if (resolutionMode !== 'auto_drs') this.dynamicScale = 1;
    if (this.pipeline) this.pipeline.effects = this.postEnabled;
    if (
      prevPostEnabled !== this.postEnabled ||
      prevResolutionMode !== this.resolutionMode ||
      prevDynamicScale !== this.dynamicScale
    ) {
      this.applyRenderScale();
    }
    // Screen-space ray tracing (SSR + SSGI + SSAO): 'off' = przebiegi wyłączone (zero kosztu GPU).
    this.pipeline?.rt.setRayTracingMode(settings.rayTracing === 'medium' || settings.rayTracing === 'high' ? settings.rayTracing : 'off');
    const sens = Number(settings.mouseSensitivity);
    this.mouseSensitivity = Number.isFinite(sens) && sens > 0 ? clamp(sens, 0.15, 4) : 1;
    // Ostrość FSR / RCAS (0..1)
    const rawSharp = Number(settings.fsrSharpness);
    this.fsrSharpness = Number.isFinite(rawSharp) ? clamp(rawSharp, 0, 1) : 0.55;
    this.pipeline?.fsr.setSharpness(this.fsrSharpness);
    // HDR działa tylko z post-processingiem, bo podbicie świateł siedzi w PostPipeline
    const nits = Number(settings.hdrPeakNits);
    this.hdrPeakNits = Number.isFinite(nits) ? clamp(nits, 300, 2000) : 600;
    this.hdr.setMode(this.postEnabled && this.pipeline ? (settings.hdr ?? 'auto') : 'off');
    this.applyHdrHeadroom();
    // Osobne przełączniki efektów „1987”: bloom niezależnie od ziarna i winiety
    if (this.pipeline) {
      this.pipeline.bloomEnabled = settings.bloomEnabled !== false;
      this.pipeline.fsr.setFilm(this.postEnabled, settings.filmGrainEnabled !== false ? 0.045 : 0, settings.vignetteEnabled !== false ? 0.3 : 0);
    }
    // Pole widzenia i sterowanie kamerą
    const rawFov = Number(settings.fov);
    this.baseFov = Number.isFinite(rawFov) ? clamp(rawFov, 50, 80) : 60;
    this.camera.fov = this.baseFov;
    this.carFov = 0;
    this.camera.updateProjectionMatrix();
    this.worldEvents.setBaseFov(this.baseFov);
    this.invertY = settings.invertY === true;
    this.reduceCameraShake = settings.reduceCameraShake === true;
    this.touchpadMode = settings.touchpadMode === true;
    if (settings.interiorFpp !== undefined) {
      this.interiorFppPreferred = !!settings.interiorFpp;
      if (this.currentInterior) this.applyInteriorCameraMode(this.interiorFppPreferred);
    }
    // Poziom trudności → mnożnik obrażeń zadawanych graczowi
    this.difficultyMult =
      settings.difficulty === 'story' ? 0.45 : settings.difficulty === 'harsh' ? 1.45 : 1.0;
    // Gęstość ruchu NPC / pojazdów
    this.crowdDensity =
      settings.crowdDensity === 'low' || settings.crowdDensity === 'medium' ? settings.crowdDensity : 'high';
    this.ambientLife.setDensity(this.crowdDensity);
    this.worldLife.setDensity(this.crowdDensity);
    // Limit klatek (0 = bez limitu)
    const rawLimit = Number(settings.fpsLimit);
    const nextFpsLimit =
      rawLimit === 30 || rawLimit === 45 || rawLimit === 60 || rawLimit === 90 ? rawLimit : 0;
    if (nextFpsLimit !== this.fpsLimit) this.lastRenderTime = 0;
    this.fpsLimit = nextFpsLimit;
    const wanted = settings.shadowQuality === 'low' ? 512 : settings.shadowQuality === 'high' ? 4096 : 1024;
    const size = Math.min(wanted, this.renderer.capabilities.maxTextureSize);
    const shadow = this.sunLight.shadow;
    if (shadow.mapSize.x !== size) {
      shadow.mapSize.set(size, size);
      shadow.map?.dispose();
      shadow.map = null;
    }
    shadow.radius = settings.shadowQuality === 'high' ? 2 : 1;
    setCityQuality(settings.shadowQuality);
    this.renderer.shadowMap.needsUpdate = true;
    this.sunLight.shadow.needsUpdate = true;
    // poniżej 'high' tniemy zasięg: kopuła nieba (r = 820) i tak zasłania dalszą geometrię
    const far = settings.shadowQuality === 'high' ? 1800 : 950;
    if (this.camera.far !== far) {
      this.camera.far = far;
      this.camera.updateProjectionMatrix();
    }
  }

  /**
   * Bliska płaszczyzna kamery. Z widokiem na kilkanaście kilometrów 15 cm to za mało precyzji głębi:
   * rzeki i morze oglądane z gór migotały, przebijając się przez grunt. Gdy kamera stoi za bohaterem,
   * nic nie jest tak blisko obiektywu, więc płaszczyznę można odsunąć.
   */
  private updateNearPlane(): void {
    const cam = this.camera;
    let near = 0.15;
    if (this.currentInterior === null && !this.firstPersonActive) {
      const gap = Math.hypot(cam.position.x - this.playerX, cam.position.y - this.playerY - 1.4, cam.position.z - this.playerZ);
      const high = clamp((this.playerY - 60) / 300, 0, 1);
      if (gap > 2) near = Math.min(0.25 + high * 0.75, Math.round(gap * 4) / 20);
    }
    if (Math.abs(cam.near - near) < 0.04) return;
    cam.near = near;
    cam.updateProjectionMatrix();
  }

  /** Przełącza widok 1. / 3. osoby wewnątrz budynków i podziemi (klawisz F2). */
  toggleInteriorCameraMode(): boolean {
    this.interiorFppPreferred = !this.interiorFppPreferred;
    if (this.currentInterior) {
      this.applyInteriorCameraMode(this.interiorFppPreferred);
    }
    return this.interiorFppPreferred;
  }

  /** Uruchamia powolny, filmowy obrót kamery dla „Chwili Zadumy”. */
  startContemplationCamera(): void {
    this.contemplationActive = true;
    this.contemplationElapsed = 0;
    this.velX = 0;
    this.velZ = 0;
    this.keys.clear();
  }

  /** Kończy kamerę „Chwili Zadumy” i wraca do normalnego sterowania. */
  stopContemplationCamera(): void {
    if (!this.contemplationActive) return;
    this.contemplationActive = false;
    this.snapCamera();
  }

  private syncInteriorAvatarForFpp(rt: InteriorRuntime, fpp: boolean): void {
    for (const child of rt.avatar.children) {
      child.visible = fpp ? child === rt.avatarLight : true;
    }
    const inv = 1 / (rt.avatar.scale.x || 1);
    if (fpp) {
      rt.avatarLight.position.set(0, FPP_EYE_HEIGHT * inv, FPP_LANTERN_AHEAD * inv);
      rt.avatarLight.distance = 24;
      rt.avatarLight.userData.baseDistance = 24;
    } else {
      const defPos = rt.avatarLight.userData.defaultPos as THREE.Vector3 | undefined;
      const defDist = (rt.avatarLight.userData.defaultDist as number | undefined) ?? 15;
      if (defPos) rt.avatarLight.position.copy(defPos);
      rt.avatarLight.distance = defDist;
      rt.avatarLight.userData.baseDistance = defDist;
    }
  }

  private applyInteriorCameraMode(fpp: boolean): void {
    const rt = this.currentInterior ? this.interiors.get(this.currentInterior) : undefined;
    if (!rt) return;
    this.firstPersonActive = fpp;
    this.fppBobPhase = 0;
    this.fppBobAmp = 0;
    this.exterior.playerGroup.visible = !this.firstPersonActive;
    this.syncInteriorAvatarForFpp(rt, this.firstPersonActive);
    this.camPitch = this.firstPersonActive ? 0 : INSIDE_PITCH;
    this.snapCamera();
  }

  /** Czy w zasięgu stoi handlarz (Stanisława / Józef) — dla przycisku sklepu. */
  get nearbyShopSeller(): 'stanislawa' | 'jozef' | null {
    const n = this.findShopSeller();
    return n ? (n.id as 'stanislawa' | 'jozef') : null;
  }

  /** Otwiera sklep (B): zgłasza onInteract z celem `shop_open`. */
  openShop(): boolean {
    const n = this.findShopSeller();
    if (!n || this.disposed) return false;
    this.callbacks.onInteract({
      kind: 'shop_open',
      id: n.id,
      label: `Sklep: ${n.name}`,
      sublabel: n.role,
      x: n.x,
      z: n.z,
      distance: Math.hypot(n.x - this.playerX, n.z - this.playerZ),
    });
    return true;
  }

  /**
   * Zdjęcie aparatem „Zenit-E”: na jedną klatkę ujawnia solne widma z 1947 r., zwraca kadr JPEG
   * (pomniejszony do 960 px, żeby zmieścił się w zapisie) i id widma, które wpadło w obiektyw.
   */
  captureZenitPhoto(): { dataUrl: string; revealedGhostId?: string } {
    if (this.disposed) return { dataUrl: '' };
    let revealedGhostId: string | undefined;
    const outside = this.currentInterior === null;
    if (outside) {
      this.camera.updateMatrixWorld();
      const v = new THREE.Vector3();
      let best = 60;
      for (let i = 0; i < GHOSTS_1947.length; i++) {
        const g = GHOSTS_1947[i];
        const ghost = this.ghostGroup.children[i];
        const y = Math.max(this.groundAt(g.x, g.z), this.currentWaterHeight);
        ghost.position.set(g.x, y, g.z);
        ghost.rotation.y = Math.atan2(this.camera.position.x - g.x, this.camera.position.z - g.z);
        ghost.visible = true;
        const d = Math.hypot(g.x - this.playerX, g.z - this.playerZ);
        v.set(g.x, y + 1.6, g.z).project(this.camera);
        if (d < best && v.z > -1 && v.z < 1 && Math.abs(v.x) < 0.92 && Math.abs(v.y) < 0.95) {
          best = d;
          revealedGhostId = g.id;
        }
      }
    }
    this.resize();
    if (this.pipeline) this.pipeline.hdrHeadroom.value = 1;
    this.renderFrame();
    // kopia w tej samej turze pętli zdarzeń — bufor WebGL jest jeszcze nienaruszony
    const src = this.renderer.domElement;
    const srcW = Math.min(src.width, Math.floor(this.sizeW * this.baseDpr));
    const srcH = Math.min(src.height, Math.floor(this.sizeH * this.baseDpr));
    const scale = Math.min(1, 960 / Math.max(1, srcW));
    const out = document.createElement('canvas');
    out.width = Math.max(1, Math.round(srcW * scale));
    out.height = Math.max(1, Math.round(srcH * scale));
    const ctx = out.getContext('2d');
    ctx?.drawImage(src, 0, 0, srcW, srcH, 0, 0, out.width, out.height);
    const dataUrl = ctx ? out.toDataURL('image/jpeg', 0.86) : src.toDataURL('image/jpeg', 0.86);
    for (const ghost of this.ghostGroup.children) ghost.visible = false;
    this.applyHdrHeadroom();
    this.renderFrame();
    return revealedGhostId ? { dataUrl, revealedGhostId } : { dataUrl };
  }

  get playerHealth(): number {
    return this.hp;
  }

  /** Synchronizuje progresję postaci: broń, odblokowane bronie, statystyki, amunicję, pokonanych wrogów. */
  syncProgression(prog: PlayerProgression): void {
    if (this.disposed || !prog) return;
    const stats = computeDerivedStats(prog);
    this.maxHp = Math.max(1, stats.maxHp);
    this.maxLampEnergy = Math.max(1, stats.maxLampEnergy);
    this.lampRegenPerSec = Math.max(0, stats.lampRegenPerSec);
    this.damageMult = Math.max(0.1, stats.damageMult);
    this.stunBonusSec = Math.max(0, stats.stunBonusSec);
    this.hpRegenPerSec = Math.max(0, stats.hpRegenPerSec);
    this.dodgeCooldownSec = Math.max(0.3, stats.dodgeCooldownSec);
    this.speedMult = Math.max(0.5, stats.speedMult);
    if (this.hp > this.maxHp) this.hp = this.maxHp;
    if (this.lampEnergy > this.maxLampEnergy) this.lampEnergy = this.maxLampEnergy;

    // bronie i tiery ulepszeń
    this.unlockedWeapons.clear();
    const unlocked = Array.isArray(prog.unlockedWeapons) ? prog.unlockedWeapons : [];
    for (const w of unlocked) if (w in WEAPONS) this.unlockedWeapons.add(w);
    this.unlockedWeapons.add('lom');
    const nextTiers: Partial<Record<WeaponId, number>> = {};
    if (prog.weaponTiers && typeof prog.weaponTiers === 'object') {
      for (const w of WEAPON_ORDER) {
        const raw = Number(prog.weaponTiers[w]);
        if (Number.isFinite(raw) && raw >= 1) nextTiers[w] = Math.floor(raw);
      }
    }
    this.weaponTiers = nextTiers;
    const active = prog.activeWeapon;
    if (active && this.unlockedWeapons.has(active)) this.activeWeapon = active;
    else if (!this.unlockedWeapons.has(this.activeWeapon)) this.activeWeapon = 'lom';
    this.weaponCooldownMax = Math.max(0.2, this.getWeaponTierCooldown(this.activeWeapon));

    this.ownedGear.clear();
    for (const item of prog.ownedGear ?? []) this.ownedGear.add(item);
    this.lootedProps = new Set(prog.lootedProps ?? []);
    this.ownedSupplies.clear();
    for (const item of prog.ownedSupplies ?? []) this.ownedSupplies.add(item);
    this.ownsSafehouse = !!prog.ownsSafehouse;
    const nextVehicle: VehicleId =
      prog.activeVehicle && prog.activeVehicle in VEHICLES ? prog.activeVehicle : 'maluch';
    if (nextVehicle !== this.activeVehicle) {
      this.swapVehicleModel(nextVehicle);
    }
    if (Array.isArray(prog.salvagedSpots)) this.salvagedSpots = new Set(prog.salvagedSpots);
    this.worldEvents.setTriggered(prog.triggeredEvents ?? []);
    this.ammo = Math.max(0, Math.floor(Number.isFinite(prog.ammo) ? prog.ammo : 0));
    this.saltDust = Math.max(0, Math.floor(Number.isFinite(prog.saltDust) ? prog.saltDust : 0));
    if (Array.isArray(prog.solvedMinigames)) {
      this.solvedMinigames = new Set(prog.solvedMinigames);
    }
    const defeated = Array.isArray(prog.defeatedEnemies) ? prog.defeatedEnemies : [];
    this.defeatedEnemies = new Set(defeated);
    for (const e of this.enemies) {
      if (this.defeatedEnemies.has(e.spawn.id)) {
        e.alive = false;
        e.aggro = false;
        e.windupTimer = 0;
        e.rig.root.visible = false;
        e.bar.group.visible = false;
        this.resetBoss(e);
      } else if (!e.alive) {
        this.reviveEnemy(e);
      }
    }
  }

  /** Stawia przeciwnika od nowa: pełne HP, pozycja startowa, czyste timery. */
  private reviveEnemy(e: EnemyRuntime): void {
    const h = hash01(e.spawn.id);
    e.alive = true;
    e.hp = e.maxHp;
    e.x = e.homeX;
    e.z = e.homeZ;
    e.yaw = h * Math.PI * 2;
    e.aggro = false;
    e.windupTimer = 0;
    e.attackCooldownTimer = 0.4 + h * 0.6;
    e.stunTimer = 0;
    e.poiseTimer = 0;
    e.burnTimer = 0;
    e.burnDps = 0;
    e.burnAccum = 0;
    e.knockVx = 0;
    e.knockVz = 0;
    e.hitFlash = 0;
    e.swingTimer = 0;
    e.rig.root.position.set(e.x, getTerrainHeight(e.x, e.z) + e.traits.height * 0.5, e.z);
    // widoczność (zależną od poziomu wody) przywraca updateEnemies
    this.resetBoss(e);
  }

  /** Ustawia bieżące HP gracza (np. po leczeniu [H] lub respawnie). */
  setPlayerHp(hp: number): void {
    if (!Number.isFinite(hp)) return;
    this.hp = clamp(hp, 0, this.maxHp);
  }

  /** Wybiera aktywną broń (jeśli odblokowana). */
  selectWeapon(id: WeaponId): boolean {
    if (this.disposed || !this.unlockedWeapons.has(id) || !(id in WEAPONS)) return false;
    if (this.activeWeapon === id) return true;
    this.activeWeapon = id;
    this.weaponCooldownMax = Math.max(0.2, this.getWeaponTierCooldown(id));
    this.weaponCooldown = Math.min(this.weaponCooldown, 0.12);
    this.callbacks.onSelectWeapon?.(id);
    return true;
  }

  /** Atak aktywną bronią (G / LPM). Zwraca true, jeśli atak został wyprowadzony. */
  attackWithActiveWeapon(): boolean {
    if (this.disposed || this.weaponCooldown > 0) return false;
    if (this.currentInterior !== null || this.boatBoarded || this.handcarBoarded || this.taxiBoarded || this.hp <= 0) return false;
    const id = this.activeWeapon;
    const def = this.getWeaponDef(id);
    // Tryb touchpada: delikatny auto-aim na najbliższego żywego wroga w pobliżu.
    let aimTarget: EnemyRuntime | null = null;
    if (this.touchpadMode) {
      const maxAim = Math.max(def.range + 4, 14);
      let bestDist = Number.POSITIVE_INFINITY;
      for (const e of this.enemies) {
        if (!e.alive || !e.rig.root.visible) continue;
        const dxE = e.x - this.playerX;
        const dzE = e.z - this.playerZ;
        const distE = Math.hypot(dxE, dzE);
        if (distE < 0.25 || distE > maxAim) continue;
        if (distE < bestDist) {
          bestDist = distE;
          aimTarget = e;
        }
      }
    }
    let ax: number;
    let az: number;
    if (aimTarget) {
      const dxT = aimTarget.x - this.playerX;
      const dzT = aimTarget.z - this.playerZ;
      const distT = Math.hypot(dxT, dzT) || 1;
      ax = dxT / distT;
      az = dzT / distT;
      const desired = Math.atan2(ax, az);
      this.playerHeading = wrapAngle(
        this.playerHeading + angleDelta(this.playerHeading, desired) * 0.65,
      );
    } else {
      // kierunek ataku: przód kamery (bohater odwraca się w stronę zamachu)
      ax = -Math.sin(this.camYaw);
      az = -Math.cos(this.camYaw);
      this.playerHeading = Math.atan2(ax, az);
    }

    if (def.kind === 'flash' && !this.explorationMode) {
      const cost = Math.max(0, def.energyCost ?? 24);
      if (this.lampEnergy < cost) return false;
      this.lampEnergy -= cost;
    }
    if (def.usesAmmo && !this.explorationMode) {
      if (this.ammo <= 0) return false;
      this.ammo -= 1;
    }

    this.weaponCooldown = Math.max(0.15, this.getWeaponTierCooldown(id));
    this.weaponCooldownMax = this.weaponCooldown;
    this.playerAttack.weapon = id;
    this.playerAttack.age = 0;
    const dmg = def.damage * this.damageMult * this.getWeaponTierDamageMult(id) * getSupplyWeaponDamageMult(id, this.ownedSupplies);
    const flares = def.kind === 'flash' && this.ownedGear.has('flary_magnezowe') ? 0.8 : 0;
    const stun = def.stunSec > 0 ? def.stunSec + this.stunBonusSec + flares : 0;
    const knock = def.knockback ?? 0;
    const px = this.playerX;
    const pz = this.playerZ;

    if (def.kind === 'melee') {
      const range = Math.max(1.6, def.range);
      const hits = this.enemiesInCone(px, pz, ax, az, range, 0.95, 0.4);
      for (const e of hits) {
        this.damageEnemy(e, dmg, { sourceId: id, stun, knockback: knock, sourceX: px, sourceZ: pz });
      }
      this.startSwingFx(ax, az, range);
      this.callbacks.onWeaponAttack?.(id, hits.length > 0);
      return true;
    }

    if (def.kind === 'flash') {
      const range = Math.max(3, def.range);
      const half = 0.62;
      const hits = this.enemiesInCone(px, pz, ax, az, range, half, 0.5);
      for (const e of hits) {
        this.damageEnemy(e, dmg, { sourceId: id, stun, knockback: knock, sourceX: px, sourceZ: pz });
        // oślepienie: drobne iskry solne
        this.spawnFxBurst(e.x, getTerrainHeight(e.x, e.z) + e.traits.chestY, e.z, 4, 1.0, { r: 1.0, g: 0.82, b: 0.5 }, 2.2, 0.09);
      }
      this.startFlashFx(ax, az, range, half);
      this.callbacks.onWeaponAttack?.(id, hits.length > 0);
      return true;
    }

    // pociski: rakietnica / harpun
    const rocket = id === 'rakietnica';
    const speed = rocket ? 36 : 64;
    const range = Math.max(8, def.range);
    const startX = px + ax * 0.95;
    const startY = this.playerY + 1.35;
    const startZ = pz + az * 0.95;
    let dirX = ax;
    let dirY = 0;
    let dirZ = az;
    let target: EnemyRuntime | null = null;
    if (rocket) {
      // lekkie auto-naprowadzanie w stożku 18° na najbliższego przeciwnika przed graczem
      target = this.findAimEnemy(px, pz, ax, az, Math.cos((18 * Math.PI) / 180), Math.min(range, 78), true);
      if (target) {
        const ty = getTerrainHeight(target.x, target.z) + target.traits.chestY;
        const tx = target.x - startX;
        const tyy = ty - startY;
        const tz = target.z - startZ;
        const tl = Math.hypot(tx, tyy, tz) || 1;
        dirX = tx / tl;
        dirY = tyy / tl;
        dirZ = tz / tl;
      }
    } else {
      // harpun: wąski stożek 7° — pomocne namierzanie przy TPP
      target = this.findAimEnemy(px, pz, ax, az, Math.cos((7 * Math.PI) / 180), range, true);
      if (target) {
        const ty = getTerrainHeight(target.x, target.z) + target.traits.chestY;
        const tx = target.x - startX;
        const tyy = ty - startY;
        const tz = target.z - startZ;
        const tl = Math.hypot(tx, tyy, tz) || 1;
        dirX = tx / tl;
        dirY = tyy / tl;
        dirZ = tz / tl;
      }
    }

    let mesh: THREE.Object3D;
    if (rocket) {
      const pack = buildRocketMesh();
      mesh = pack.mesh;
    } else {
      mesh = buildHarpoonMesh();
    }
    mesh.position.set(startX, startY, startZ);
    this.combatGroup.add(mesh);
    this.projectiles.push({
      id,
      kind: rocket ? 'rakietnica' : 'harpun',
      x: startX,
      y: startY,
      z: startZ,
      vx: dirX * speed,
      vy: dirY * speed,
      vz: dirZ * speed,
      life: range / speed,
      trailTimer: 0,
      target,
      mesh,
      damage: dmg,
      knockback: knock,
      stun,
      burn: def.burnDamage ?? 0,
      prevX: startX,
      prevZ: startZ,
    });
    // błysk wystrzału
    this.startFxLight(startX, startY, startZ, rocket ? 0xffb45c : 0xffe0b0, rocket ? 26 : 12, 0.16, 14);
    this.spawnFxBurst(startX, startY, startZ, 4, 0.9, rocket ? { r: 1.0, g: 0.7, b: 0.35 } : { r: 0.8, g: 0.85, b: 0.9 }, 1.5, 0.07);
    this.callbacks.onWeaponAttack?.(id, false);
    return true;
  }

  /** Szybki unik z chwilową nietykalnością 0.38 s (C). Zwraca true, jeśli wykonany. */
  triggerDodge(): boolean {
    if (this.disposed || this.dodgeCooldown > 0 || this.dodgeTimer > 0) return false;
    if (this.currentInterior !== null || this.boatBoarded || this.handcarBoarded || this.taxiBoarded || this.hp <= 0) return false;
    const dir = this.readMoveInput();
    let dx = dir.x;
    let dz = dir.z;
    if (dx === 0 && dz === 0) {
      dx = Math.sin(this.playerHeading);
      dz = Math.cos(this.playerHeading);
    }
    this.dodgeDirX = dx;
    this.dodgeDirZ = dz;
    this.dodgeTimer = DODGE_TIME;
    this.dodgeCooldown = this.dodgeCooldownSec;
    this.invulnTimer = DODGE_INVULN;
    this.callbacks.onDodge?.();
    this.spawnFxBurst(this.playerX, this.playerY + 0.25, this.playerZ, 5, 0.85, { r: 0.72, g: 0.68, b: 0.56 }, 1.4, 0.1);
    return true;
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  Metody publiczne
  // ═══════════════════════════════════════════════════════════════════════════

  /** Uruchamia pętlę renderującą (idempotentne). */
  start(): void {
    if (this.disposed || this.running) return;
    this.running = true;
    this.ensureNotStranded();
    this.lastTime = 0;
    this.lastRenderTime = 0;
    this.resize();
    this.rafId = requestAnimationFrame(this.frame);
  }

  /** Zatrzymuje pętlę (można wznowić przez start()). */
  stop(): void {
    this.running = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
  }

  /** Krótki, wygasający wstrząs kamery (amplituda w jednostkach świata). Silniejszy wstrząs wygrywa. */
  cameraShake(intensity: number, duration: number): void {
    if (!(intensity > 0) || !(duration > 0)) return;
    const k = this.shakeTime / this.shakeDuration;
    if (intensity < this.shakeAmplitude * k * k) return;
    this.shakeAmplitude = Math.min(1, intensity);
    this.shakeDuration = duration;
    this.shakeTime = duration;
  }

  /** Pauza: symulacja i wejście zamrożone, scena nadal renderowana w tle. */
  setPaused(value: boolean): void {
    this.pausedFlag = !!value;
    if (this.pausedFlag) {
      this.keys.clear();
      this.dragging = false;
      this.dragPointerId = -1;
    }
    this.lastTime = 0;
  }

  /** Włącza/wyłącza sterowanie (np. gdy HUD otwiera overlay). */
  setInputEnabled(value: boolean): void {
    this.inputEnabled = !!value;
    if (!this.inputEnabled) {
      this.keys.clear();
      this.dragging = false;
      this.dragPointerId = -1;
    }
  }

  /** Ustawia poziom wody; `instant` pomija płynne opadanie/podnoszenie tafli. */
  setWaterLevel(level: WaterLevel, instant = false): void {
    if (!isWaterLevel(level)) return;
    this.waterLevelValue = level;
    if (instant) this.currentWaterHeight = WATER_HEIGHTS[level];
    this.shoreDirty = true;
    // Suche Dno: wysadź gracza z łodzi, jeśli był na pokładzie
    if (level === 0 && this.boatBoarded) {
      const refWater = Math.min(this.currentWaterHeight, WATER_HEIGHTS[0]);
      this.disembarkBoat(refWater, 90);
    }
    if (this.activeTarget) {
      this.activeTarget = this.computeActiveTarget(this.activeTarget);
    }
    if (this.pulseActive) this.pulseMax = (this.currentInterior ? SONAR_RADIUS_INSIDE : SONAR_RADIUS_OUTSIDE) * this.sonarRangeMult();
  }

  /** Synchronizuje postęp z GameStore (zebrane artefakty, wysłuchane echa, śluzy, minigry). */
  syncProgress(progress: SonarProgress): void {
    this.collected = new Set(progress.collectedArtifacts);
    this.heardEchoes = new Set(progress.heardEchoes);
    this.activatedSluices = new Set(progress.activatedSluices);
    if (progress.solvedMinigames) {
      this.solvedMinigames = new Set(progress.solvedMinigames);
    }
    if (progress.triggeredEvents) this.worldEvents.setTriggered(progress.triggeredEvents);
    if (progress.salvagedSpots) this.salvagedSpots = new Set(progress.salvagedSpots);
    if (this.activeTarget) this.activeTarget = this.computeActiveTarget(this.activeTarget);
  }

  /** Postacie, których po finale już tu nie ma (np. echo Tomasza): znikają z rozmów i ze świata. */
  setAbsentNpcs(ids: readonly string[]): void {
    const next = this.explorationMode ? [] : ids;
    if (next.length === this.absentNpcs.size && next.every((id) => this.absentNpcs.has(id))) return;
    this.absentNpcs = new Set(next);
    for (const n of this.data.npcs) {
      if (n.interiorId) continue;
      const g = this.scene.getObjectByName(`story-npc-${n.id}`);
      if (g) g.visible = !this.absentNpcs.has(n.id);
    }
  }

  /** Wchodzi do wnętrza 3D (buduje scenę z cache lub po raz pierwszy). */
  enterInterior(id: InteriorId): void {
    if (this.disposed) return;
    const def = this.data.interiors[id];
    if (!def) return;
    if (this.currentInterior === id) return;
    const rt = this.getOrBuildInterior(id);

    // gracz schodzi z łodzi (jeśli na niej był), chowamy zewnętrzne dodatki
    this.flyMode = false;
    this.flyVelY = 0;
    this.boatBoarded = false;
    this.boatSpeed = 0;
    this.leaveTaxi();
    this.setHandcarBoarded(false);
    this.trestle.visible = false;
    this.handcarModel.group.visible = false;
    this.ghostGroup.visible = false;
    this.boatGroup.visible = false;
    this.boatWake.visible = false;
    this.birdsGroup.visible = false;
    this.rainLines.visible = false;
    this.salvageGroup.visible = false;
    // walka tylko na zewnątrz — zamroź i ukryj przeciwników, pociski i efekty
    this.combatGroup.visible = false;
    this.calmEnemies();
    this.clearProjectiles();
    this.swingTimer = 0;
    this.flashTimer = 0;
    this.flashLight.intensity = 0;
    this.fxLight.intensity = 0;
    this.fxLightTimer = 0;

    // ukryj poprzednie wnętrze / zewnątrz
    if (this.currentInterior) {
      const prev = this.interiors.get(this.currentInterior);
      if (prev) prev.root.visible = false;
    }
    this.exterior.group.visible = false;
    this.sunLight.visible = false;
    this.hemiLight.intensity = HEMI_INSIDE;
    this.scene.fog = this.indoorFog;
    this.scene.background = this.indoorBackground;
    this.renderer.toneMappingExposure = EXPOSURE_INSIDE;
    rt.root.visible = true;

    this.currentInterior = id;
    this.currentDef = def;

    // pozycja gracza wewnątrz (lokalne współrzędne pokoju + ewentualnego labiryntu)
    const bnd = rt.bounds;
    const bx = Math.max(0.3, def.width / 2 - 0.8);
    const bz = Math.max(0.3, def.depth / 2 - 0.8);
    this.playerX = clamp(Number.isFinite(def.spawnX) ? def.spawnX : 0, bnd.minX, bnd.maxX);
    const useFpp = def.firstPerson === true || this.interiorFppPreferred;
    const entryZ = useFpp ? bz : Math.min(bz, Math.max(0.3, def.depth / 2 - 3.2));
    this.playerZ = clamp(Number.isFinite(def.spawnZ) ? def.spawnZ : 0, bnd.minZ, entryZ);
    if (rt.grid.overlaps(this.playerX, this.playerZ, PLAYER_RADIUS_INSIDE, GROUND)) {
      rt.grid.findFree(this.playerX, this.playerZ, PLAYER_RADIUS_INSIDE, GROUND, (x, z) => x >= bnd.minX && x <= bnd.maxX && z >= bnd.minZ && z <= bnd.maxZ);
      this.playerX = rt.grid.out.x;
      this.playerZ = rt.grid.out.z;
    }
    this.playerY = this.insideGround(this.playerX, this.playerZ);
    this.velX = 0;
    this.velZ = 0;
    this.stepDistance = 0;
    this.playerHeading = Math.PI; // twarzą w głąb pokoju (wejście jest od +z)
    this.firstPersonActive = useFpp;
    this.fppBobPhase = 0;
    this.fppBobAmp = 0;
    this.exterior.playerGroup.visible = !this.firstPersonActive;
    this.syncInteriorAvatarForFpp(rt, this.firstPersonActive);
    rt.avatar.position.set(this.playerX, this.playerY, this.playerZ);
    rt.avatar.rotation.y = this.playerHeading;

    // kamera kameralna, tuż za plecami
    // FPP: patrzymy poziomo w -Z, w głąb podziemi
    this.camYaw = 0;
    this.camPitch = this.firstPersonActive ? 0 : INSIDE_PITCH;
    this.camDistTarget = INSIDE_CAM_DISTANCE;
    this.camDist = INSIDE_CAM_DISTANCE;
    this.snapCamera();

    // reset sonaru i celu
    this.pulseActive = false;
    this.pulseTime = 0;
    this.pulseRadius = 0;
    this.pulseMax = SONAR_RADIUS_INSIDE;
    this.sonarCooldown = 0;
    this.keys.clear();

    this.updateRegion(def.region);
    this.updateInteriorVisuals(rt, this.elapsed, 0);
    this.activeTarget = this.computeActiveTarget(null);
    this.sonarSignal = this.computeSonarSignal();
  }

  /** Wychodzi na zewnątrz w miejsce (x, z) — zwykle returnX/returnZ budynku. */
  exitInterior(x: number, z: number): void {
    if (this.disposed) return;
    this.boatBoarded = false;
    this.boatSpeed = 0;
    this.leaveTaxi();
    if (this.currentInterior) {
      if (this.currentInterior === 'kopalnia_s47' && this.minecarts?.isBoarded) {
        this.minecarts.disembark();
        this.minecartSwitchDir = 0;
      }
      const rt = this.interiors.get(this.currentInterior);
      if (rt) rt.root.visible = false;
    }
    this.currentInterior = null;
    this.currentDef = null;
    this.firstPersonActive = false;
    this.camPitch = OUTSIDE_PITCH;
    this.exterior.playerGroup.visible = true;
    this.exterior.group.visible = true;
    this.boatGroup.visible = true;
    this.trestle.visible = true;
    this.handcarModel.group.visible = true;
    this.ghostGroup.visible = true;
    this.setHandcarBoarded(false);
    this.birdsGroup.visible = true;
    this.salvageGroup.visible = true;
    this.combatGroup.visible = true;
    this.sunLight.visible = true;
    this.hemiLight.intensity = HEMI_OUTSIDE;
    this.scene.fog = this.outdoorFog;
    this.scene.background = this.outdoorBackground;
    this.renderer.toneMappingExposure = EXPOSURE_OUTSIDE;
    this.applyWeatherToScene();

    this.pulseActive = false;
    this.pulseTime = 0;
    this.pulseRadius = 0;
    this.pulseMax = SONAR_RADIUS_OUTSIDE;
    this.sonarCooldown = 0;
    this.keys.clear();
    this.shoreDirty = true;

    this.placePlayerExterior(x, z, true);
    this.ensureNotStranded();
    this.updateRegion(getRegionAt(this.playerX, this.playerZ));
    this.activeTarget = this.computeActiveTarget(null);
    this.sonarSignal = this.computeSonarSignal();
    this.syncExterior(0);
  }

  /** Obraca gracza i kamerę w stronę punktu, np. ku pierwszemu celowi na starcie. */
  faceTowards(x: number, z: number): void {
    this.playerHeading = Math.atan2(x - this.playerX, z - this.playerZ);
    this.camYaw = wrapAngle(this.playerHeading + Math.PI);
    this.snapCamera();
  }

  /** Przenosi gracza do wybranej komory wewnątrz aktualnego wnętrza (np. teleport między komorami i grotami Kopalni S-47). */
  teleportInterior(x: number, z: number): void {
    if (this.disposed || !this.currentInterior) return;
    if (this.currentInterior === 'kopalnia_s47' && this.minecarts?.isBoarded) {
      this.minecarts.disembark();
      this.minecartSwitchDir = 0;
    }
    const mine = this.currentInterior === 'kopalnia_s47';
    const at = mine ? mineSafeSpot(x, z) : { x, z };
    this.playerX = at.x;
    this.playerZ = at.z;
    this.playerY = this.insideGround(at.x, at.z);
    this.velX = 0;
    this.velZ = 0;
    const rt = this.interiors.get(this.currentInterior);
    if (rt) {
      this.updateInteriorVisuals(rt, this.elapsed, 0);
      // sprzęt groty wczytuje się dopiero teraz: gdyby stał w tym miejscu, robimy krok obok
      if (mine && rt.grid.overlaps(at.x, at.z, PLAYER_RADIUS_INSIDE, GROUND) && rt.grid.findFree(at.x, at.z, PLAYER_RADIUS_INSIDE, GROUND, (px, pz) => Math.abs(mineGround(px, pz) - this.playerY) < 1)) {
        this.playerX = rt.grid.out.x;
        this.playerZ = rt.grid.out.z;
        this.playerY = this.insideGround(this.playerX, this.playerZ);
      }
      rt.avatar.position.set(this.playerX, this.playerY, this.playerZ);
    }
    this.snapCamera();
  }

  /** Podłoga wnętrza: płaska wszędzie poza kopalnią. `y` = obecna wysokość stóp (most liczy się temu, kto na nim stoi). */
  private insideGround(x: number, z: number, y = Infinity): number {
    return this.currentInterior === 'kopalnia_s47' ? mineGround(x, z, y) : 0;
  }

  /** Teleportuje gracza w świecie zewnętrznym (kończy wnętrze, jeśli było otwarte). */
  teleportExterior(x: number, z: number): void {
    if (this.disposed) return;
    this.plane.abort();
    this.exterior.playerGroup.visible = true;
    if (this.currentInterior) {
      this.exitInterior(x, z);
      return;
    }
    this.boatBoarded = false;
    this.boatSpeed = 0;
    this.flyMode = false;
    this.flyVelY = 0;
    this.setHandcarBoarded(false);
    this.leaveTaxi();
    // szybka podróż / powrót do obozu: daleko porzucona taksówka wraca na postój
    if (Math.hypot(x - this.taxiX, z - this.taxiZ) > 60) this.parkTaxiAtHome();
    this.shoreDirty = true;
    this.placePlayerExterior(x, z, true);
    this.pulseActive = false;
    this.pulseTime = 0;
    this.pulseRadius = 0;
    this.keys.clear();
    this.ensureNotStranded();
    this.updateRegion(getRegionAt(this.playerX, this.playerZ));
    this.activeTarget = this.computeActiveTarget(null);
    this.sonarSignal = this.computeSonarSignal();
    this.syncExterior(0);
  }

  /**
   * Bezpiecznik przed soft-lockiem: gracz postawiony w wodzie głębszej niż zasięg brodzenia
   * (np. zapis na pokładzie łodzi) dostaje łódź pod nogi; bez wody do pływania wraca na brzeg.
   */
  private ensureNotStranded(): void {
    if (this.currentInterior !== null || this.boatBoarded || this.handcarBoarded || this.taxiBoarded) return;
    if (this.playerX < SEA_ZONE_X || this.playerY >= this.currentWaterHeight - this.wadeDepth) return;
    if (this.waterLevelValue === 0) {
      this.placePlayerExterior(PLAYER_SPAWN.x, PLAYER_SPAWN.z, true);
      return;
    }
    this.boatX = this.playerX;
    this.boatZ = this.playerZ;
    this.boardBoat();
    this.boatVisualY = this.computeBoatFloatY();
    this.updateBoatVisual(this.elapsed, 0);
    this.camDist = this.camDistTarget;
    this.snapCamera();
  }

  /** Ręczna interakcja z aktualnym celem (to samo, co naciśnięcie E). */
  interact(): void {
    if (this.disposed) return;
    const target = this.activeTarget;
    if (!target) return;
    if (target.kind === 'door_enter') {
      this.enterInterior(target.id as InteriorId);
    } else if (target.kind === 'door_exit') {
      const def = this.data.interiors[target.id as InteriorId];
      if (def) this.exitInterior(def.returnX, def.returnZ);
    } else if (target.kind === 'boat_board') {
      this.boardBoat();
    } else if (target.kind === 'boat_disembark') {
      this.disembarkBoat();
    } else if (target.kind === 'handcar_board') {
      this.boardHandcar();
    } else if (target.kind === 'handcar_disembark') {
      this.disembarkHandcar();
    } else if (target.kind === 'taxi_board') {
      this.boardTaxi();
    } else if (target.kind === 'taxi_disembark') {
      if (!this.disembarkTaxi()) return;
    } else if (target.kind === 'minecart_board') {
      if (this.minecarts?.board(target.id)) {
        this.minecartSwitchDir = 0;
        const pos = this.minecarts.currentPos;
        if (pos) {
          this.playerX = pos.x;
          this.playerZ = pos.z;
          this.playerHeading = pos.yaw;
          this.camYaw = wrapAngle(pos.yaw + Math.PI);
        }
      }
    } else if (target.kind === 'minecart_disembark') {
      const pos = this.minecarts?.disembark();
      this.minecartSwitchDir = 0;
      if (pos) {
        this.playerX = pos.x;
        this.playerZ = pos.z;
      }
    }
    if (target.kind === 'airport') {
      this.plane.interact(target.id);
      return;
    }
    this.callbacks.onInteract(target);
  }

  /** Przechodzień zatrzymuje się i odwraca do gracza. */
  engageAmbientNpc(id: string): void {
    if (this.disposed) return;
    this.ambientLife.engageAmbientNpc(id, this.playerX, this.playerZ);
  }

  /** Przewodnik / sprzedawca odwraca się do gracza. */
  engageGuideNpc(id: string): void {
    if (this.disposed) return;
    this.ambientLife.engageGuideNpc(id, this.playerX, this.playerZ);
  }

  /** Odpala puls latarni solnej (sonar). */
  triggerSonar(): void {
    if (this.disposed) return;
    if (this.sonarCooldown > 0) return;
    this.sonarCooldown = SONAR_COOLDOWN;
    const inside = this.currentInterior !== null;
    this.pulseActive = true;
    this.pulseTime = 0;
    this.pulseRadius = 0;
    this.pulseMax = (inside ? SONAR_RADIUS_INSIDE : SONAR_RADIUS_OUTSIDE) * this.sonarRangeMult();
    this.pulseOriginX = this.playerX;
    this.pulseOriginZ = this.playerZ;
    if (inside && this.currentInterior) {
      const rt = this.interiors.get(this.currentInterior);
      if (rt) rt.sonarRing.position.set(this.pulseOriginX, 0.07, this.pulseOriginZ);
    }
    const signal = this.computeSonarSignal();
    this.sonarSignal = signal;
    this.callbacks.onSonarPulse(signal);
  }

  /** Zwalnia zasoby i zdejmuje wszystkie nasłuchy. */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stop();
    arrival.on = false;
    this.veilEl?.remove();
    window.removeEventListener('keydown', this.handleKeyDown);
    this.plane.dispose();
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerUp);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('blur', this.handleBlur);
    document.removeEventListener('visibilitychange', this.handleVisibility);
    const el = this.renderer.domElement;
    el.removeEventListener('pointerdown', this.handlePointerDown);
    el.removeEventListener('wheel', this.handleWheel);
    el.removeEventListener('contextmenu', this.handleContextMenu);

    for (const rt of this.interiors.values()) {
      this.scene.remove(rt.root);
      disposeObject3D(rt.root);
    }
    this.interiors.clear();
    this.worldEvents.dispose();
    this.ambientLife.dispose();
    this.worldLife.dispose();
    this.scene.remove(this.exterior.group);
    disposeObject3D(this.exterior.group);
    this.pipeline?.dispose();
    this.pipeline = null;
    this.hdr.dispose();
    for (const extra of [this.boatGroup, this.boatWake, this.rainLines, this.birdsGroup, this.combatGroup, this.trestle, this.handcarModel.group, this.ghostGroup, this.salvageGroup]) {
      this.scene.remove(extra);
      disposeObject3D(extra);
    }
    this.projectiles.length = 0;
    this.enemies.length = 0;
    this.scene.clear();
    this.keys.clear();
    if (this.perfHudEl) {
      this.perfHudEl.remove();
      this.perfHudEl = null;
    }
    this.perfHudVisible = false;
    this.renderer.dispose();
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  Zdarzenia wejścia
  // ═══════════════════════════════════════════════════════════════════════════

  private readonly handleKeyDown = (e: KeyboardEvent): void => {
    if (e.code === 'F3') {
      e.preventDefault();
      if (!e.repeat && !this.disposed) this.togglePerfHud();
      return;
    }
    if (e.code === 'F2') {
      e.preventDefault();
      if (!e.repeat && !this.disposed && this.currentInterior) this.toggleInteriorCameraMode();
      return;
    }
    if (!this.inputEnabled || this.pausedFlag || this.disposed) return;
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const code = e.code;
    // Tryb touchpada: R / Enter atakują aktywną bronią (bez klikania touchpada).
    if (this.touchpadMode && (code === 'KeyR' || code === 'Enter')) {
      e.preventDefault();
      if (!e.repeat) this.attackWithActiveWeapon();
      return;
    }
    switch (code) {
      case 'KeyW':
      case 'KeyA':
      case 'KeyS':
      case 'KeyD':
      case 'KeyE':
      case 'KeyR':
      case 'ArrowUp':
      case 'ArrowDown':
      case 'ArrowLeft':
      case 'ArrowRight':
      case 'ShiftLeft':
      case 'ShiftRight':
      case 'Space':
      case 'PageUp':
      case 'PageDown':
      case 'KeyV':
      case 'KeyG':
      case 'KeyC':
      case 'KeyH':
      case 'KeyL':
      case 'KeyY':
      case 'KeyT':
      case 'KeyB':
      case 'Digit1':
      case 'Digit2':
      case 'Digit3':
      case 'Digit4':
        break;
      default:
        return;
    }
    if (code === 'Space' || code.startsWith('Arrow')) e.preventDefault();
    if (e.repeat) return;
    this.keys.add(code);
    // w podziemnym wagoniku Kopalni S-47: Spacja = hamulec, A/D = zwrotnica, R = zawróć 180°, L = reflektor, H = dzwonek
    if (this.currentInterior === 'kopalnia_s47' && this.minecarts?.isBoarded) {
      if (code === 'Space') return;
      if (code === 'KeyA') {
        this.minecartSwitchDir = this.minecartSwitchDir === 1 ? 0 : -1;
        this.minecarts.setSwitchDir(this.minecartSwitchDir);
        audioEngine.playSafeClick(true);
        return;
      }
      if (code === 'KeyD') {
        this.minecartSwitchDir = this.minecartSwitchDir === -1 ? 0 : 1;
        this.minecarts.setSwitchDir(this.minecartSwitchDir);
        audioEngine.playSafeClick(true);
        return;
      }
      if (code === 'KeyR') {
        const rev = this.minecarts.reverseHeading();
        if (rev) {
          this.playerHeading = rev.yaw;
          this.camYaw = wrapAngle(rev.yaw + Math.PI);
          audioEngine.playSafeClick(true);
        }
        return;
      }
      if (code === 'KeyL') {
        this.minecarts.toggleHeadlamp();
        audioEngine.playSafeClick(true);
        return;
      }
      if (code === 'KeyH') {
        audioEngine.playSafeUnlock();
        return;
      }
    }
    // Pieszo w Kopalni S-47: [V] despawnuje stary i przywołuje wagonik na najbliższy tor przy graczu
    if (this.currentInterior === 'kopalnia_s47' && code === 'KeyV' && this.minecarts && !this.minecarts.isBoarded) {
      const res = this.minecarts.summonNear(this.playerX, this.playerZ);
      if (res) {
        audioEngine.playSafeUnlock();
      }
      return;
    }
    // w pojeździe: Spacja = hamulec, G = kurs TAXI (nie na WSK!), H = klakson, L = długie światła, Y = kurier
    if (this.taxiBoarded) {
      if (code === 'Space') return;
      if (code === 'KeyG') {
        this.startTaxiFare();
        return;
      }
      if (code === 'KeyH') {
        this.honkVehicleHorn();
        return;
      }
      if (code === 'KeyL') {
        this.toggleHighBeam();
        return;
      }
      if (code === 'KeyY') {
        this.startCourierJob();
        return;
      }
    }
    if (code === 'KeyE') this.interact();
    else if (code === 'Space') { if (!this.flyMode) this.triggerSonar(); }
    else if (code === 'KeyR') this.triggerSonar();
    else if (code === 'KeyV') this.cycleWeather();
    else if (code === 'KeyG') this.attackWithActiveWeapon();
    else if (code === 'KeyC') { if (!this.flyMode) this.triggerDodge(); }
    else if (code === 'KeyH') this.callbacks.onUseHeal?.();
    else if (code === 'KeyT') this.advanceTimeOfDay();
    else if (code === 'KeyB') this.openShop();
    else if (code === 'Digit1') this.selectWeapon(WEAPON_ORDER[0]);
    else if (code === 'Digit2') this.selectWeapon(WEAPON_ORDER[1]);
    else if (code === 'Digit3') this.selectWeapon(WEAPON_ORDER[2]);
    else if (code === 'Digit4') this.selectWeapon(WEAPON_ORDER[3]);
  };

  private readonly handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private readonly handlePointerDown = (e: PointerEvent): void => {
    if (!this.inputEnabled || this.pausedFlag || this.disposed) return;
    if (e.button !== 0 && e.button !== 2) return;
    this.dragging = true;
    this.dragPointerId = e.pointerId;
    this.dragX = e.clientX;
    this.dragY = e.clientY;
    this.pointerDownX = e.clientX;
    this.pointerDownY = e.clientY;
    this.pointerDownTime = performance.now();
    this.pointerDownButton = e.button;
    try {
      this.renderer.domElement.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  };

  private readonly handlePointerMove = (e: PointerEvent): void => {
    if (!this.dragging || e.pointerId !== this.dragPointerId) return;
    const dx = e.clientX - this.dragX;
    const dy = e.clientY - this.dragY;
    this.dragX = e.clientX;
    this.dragY = e.clientY;
    if (dx === 0 && dy === 0) return;
    this.camYaw = wrapAngle(this.camYaw - dx * 0.005 * this.mouseSensitivity);
    const pitchDy = this.invertY ? -dy : dy;
    this.tiltCamera(pitchDy * 0.0035 * this.mouseSensitivity);
    this.lastManualCamTime = this.elapsed;
  };

  private readonly handlePointerUp = (e: PointerEvent): void => {
    if (e.pointerId === this.dragPointerId) {
      if (this.pointerDownButton === 0 && e.button === 0 && this.inputEnabled && !this.pausedFlag && !this.disposed) {
        const dtMs = performance.now() - this.pointerDownTime;
        const distPx = Math.hypot(e.clientX - this.pointerDownX, e.clientY - this.pointerDownY);
        if (dtMs < 200 && distPx < 6) {
          this.attackWithActiveWeapon();
        }
      }
      this.dragging = false;
      this.dragPointerId = -1;
      this.pointerDownButton = -1;
    }
  };

  private readonly handleWheel = (e: WheelEvent): void => {
    if (!this.inputEnabled || this.pausedFlag || this.disposed) return;
    e.preventDefault();
    // Tryb touchpada: dwupalcowy scroll obraca kamerę; pinch (ctrlKey) i zwykły scroll zoomują.
    if (this.touchpadMode && !e.ctrlKey) {
      const dx = clamp(e.deltaX, -160, 160);
      const dy = clamp(e.deltaY, -160, 160);
      if (dx !== 0 || dy !== 0) {
        const k = 0.0042 * this.mouseSensitivity;
        this.camYaw = wrapAngle(this.camYaw - dx * k);
        const pitchDy = this.invertY ? -dy : dy;
        this.tiltCamera(pitchDy * k * 0.7);
        this.lastManualCamTime = this.elapsed;
      }
      return;
    }
    const inside = this.currentInterior !== null;
    const min = inside ? INSIDE_ZOOM_MIN : OUTSIDE_ZOOM_MIN;
    const max = inside ? INSIDE_ZOOM_MAX : OUTSIDE_ZOOM_MAX;
    const factor = Math.exp(clamp(e.deltaY, -240, 240) * 0.0014);
    this.camDistTarget = clamp(this.camDistTarget * factor, min, max);
  };

  private readonly handleContextMenu = (e: Event): void => {
    e.preventDefault();
  };

  private readonly handleResize = (): void => {
    this.resize();
  };

  private readonly handleBlur = (): void => {
    this.keys.clear();
    this.dragging = false;
    this.dragPointerId = -1;
  };

  private readonly handleVisibility = (): void => {
    if (document.hidden) {
      this.keys.clear();
      this.dragging = false;
      this.dragPointerId = -1;
    }
    this.lastTime = 0;
  };

  // ═══════════════════════════════════════════════════════════════════════════
  //  Pętla
  // ═══════════════════════════════════════════════════════════════════════════

  private readonly frame = (now: number): void => {
    if (!this.running || this.disposed) return;
    this.rafId = requestAnimationFrame(this.frame);
    // Limit klatek: pomijamy klatkę, jeśli od poprzedniego renderu minęło za mało czasu.
    // Mnożnik 0.96 daje lekki zapas względem vsync (np. 60 Hz przy limicie 30/45/60).
    if (this.fpsLimit > 0) {
      const minInterval = (1000 / this.fpsLimit) * 0.96;
      if (this.lastRenderTime > 0 && now - this.lastRenderTime < minInterval) return;
    }
    // w pauzie świat stoi, więc tłu wystarcza ok. 30 klatek na sekundę
    if (this.pausedFlag && this.lastRenderTime > 0 && now - this.lastRenderTime < 30) return;
    this.lastRenderTime = now;
    const rawMs = this.lastTime > 0 ? Math.max(0, now - this.lastTime) : 16.7;
    const dt = this.lastTime > 0 ? clamp(rawMs / 1000, 0, 0.05) : 0.016;
    this.lastTime = now;
    this.elapsed += dt;
    if (this.frameLog && !arrival.on) this.frameLog.push(rawMs);
    if (this.benchMine) this.camYaw += dt * 0.35;
    // Wygładzona średnia czasu klatki (EMA) + adaptacyjne skalowanie rozdzielczości.
    if (rawMs > 0 && rawMs < 500 && !this.pausedFlag) {
      this.emaFrameMs += (rawMs - this.emaFrameMs) * 0.08;
      this.drsTimerMs += rawMs;
      this.perfHudTimerMs += rawMs;
      if (this.drsTimerMs >= 1500) {
        this.drsTimerMs = 0;
        this.updateDynamicResolution();
      }
    }
    beginFrameBudget();
    // pod planszą gracz stoi, a walka czeka
    if (arrival.on) this.keys.clear();
    this.pollGamepad(dt);
    this.applyTouch();
    // przenosiny kończą się także w pauzie (menu otwarte tuż po podróży)
    if (!this.pausedFlag || arrival.on) this.simulate(dt);
    this.resize();
    if (!this.shadersReady) return;
    if (this.stepArrival()) return;
    if (!this.pausedFlag || !this.sunLight.shadow.map) this.updateShadowThrottle();
    this.renderFrame();
    if (this.perfHudVisible) this.updatePerfHud();
  };

  /** Adaptive Dynamic Resolution Scaling (tylko w trybie `auto_drs`): dba o min. ~30–32 FPS. */
  private updateDynamicResolution(): void {
    if (this.resolutionMode !== 'auto_drs') {
      if (this.dynamicScale !== 1) {
        this.dynamicScale = 1;
        this.applyRenderScale();
      }
      return;
    }
    const prev = this.dynamicScale;
    if (IS_MOBILE) {
      // telefon: schodzimy niżej (50%), celujemy w limit FPS i wracamy w górę dopiero po dłuższym spokoju
      const target = this.fpsLimit > 0 ? 1000 / this.fpsLimit : 16.7;
      this.drsHoldMs = Math.max(0, this.drsHoldMs - 1500);
      if (this.emaFrameMs > Math.max(25, target * 1.2)) {
        this.dynamicScale = Math.max(0.5, Math.round((this.dynamicScale - 0.1) * 100) / 100);
        this.drsHoldMs = 20000;
      } else if (this.drsHoldMs === 0 && this.emaFrameMs < Math.max(17.6, target * 1.06)) {
        this.dynamicScale = Math.min(1, Math.round((this.dynamicScale + 0.1) * 100) / 100);
      }
    } else if (this.emaFrameMs > 19.5) {
      if (this.dynamicScale > 0.75) this.dynamicScale = Math.max(0.75, Math.round((this.dynamicScale - 0.1) * 100) / 100);
    } else if (this.emaFrameMs < 13.5) {
      if (this.dynamicScale < 1) this.dynamicScale = Math.min(1, Math.round((this.dynamicScale + 0.1) * 100) / 100);
    }
    if (this.dynamicScale !== prev) {
      // Lekka histereza czasowa: po zmianie skali dajemy GPU ~1,5 s na ustabilizowanie pomiaru.
      this.emaFrameMs = (this.emaFrameMs + 16.7) * 0.5;
      this.applyRenderScale();
    }
  }

  /** Skala wewnętrznego bufora sceny względem natywnej rozdzielczości (1 = 100%). */
  private effectiveResolutionScale(baseDpr: number, w = this.sizeW, h = this.sizeH): number {
    if (w <= 0 || h <= 0) return 1;
    if (this.resolutionMode === 'native_ssaa') {
      // Supersampling 1.25× z bezpiecznym capem rozmiaru tekstury GL (max 4096).
      const gl = this.renderer.getContext();
      const maxTexSize = Math.min(4096, gl.getParameter(gl.MAX_TEXTURE_SIZE) as number);
      const nativeW = w * baseDpr;
      const nativeH = h * baseDpr;
      return Math.max(1, Math.min(1.25, maxTexSize / nativeW, maxTexSize / nativeH));
    }
    // FSR „Jakość”: 67% na oś (np. 1920×1200 → 2880×1800), reszta budżetu GPU idzie w RT i cienie.
    if (this.resolutionMode === 'fsr_quality') return 1 / 1.5;
    if (this.resolutionMode === 'fsr_1440') {
      const nativeW = w * baseDpr;
      const nativeH = h * baseDpr;
      return Math.min(1, 1440 / nativeW, 900 / nativeH);
    }
    if (this.resolutionMode === 'auto_drs') return this.dynamicScale;
    return 1;
  }

  /**
   * Ustawia rozdzielczości: canvas zawsze w pełnej natywnej (np. 2.8K), scena i efekty wg skali trybu,
   * a FSR na końcu potoku sprowadza jedno do drugiego.
   */
  private applyRenderScale(): void {
    if (this.disposed) return;
    const baseDpr = this.baseDpr > 0 ? this.baseDpr : Math.min(window.devicePixelRatio || 1, this.maxPixelRatio);
    const scale = this.effectiveResolutionScale(baseDpr);
    this.dpr = Math.max(0.5, baseDpr * scale);
    if (this.sizeW <= 0 || this.sizeH <= 0) {
      this.renderer.setPixelRatio(baseDpr);
      return;
    }
    this.hdr.resize(this.sizeW, this.sizeH, baseDpr);
    if (!this.pipeline) return;
    // bez post-processingu obraz jest zawsze natywny
    const dpr = this.postEnabled ? this.dpr : baseDpr;
    const px = (v: number, ratio: number): number => Math.max(1, Math.floor(v * ratio));
    this.pipeline.setSize({
      innerW: px(this.sizeW, dpr),
      innerH: px(this.sizeH, dpr),
      outW: px(this.sizeW, baseDpr),
      outH: px(this.sizeH, baseDpr),
      // tryb natywny używa FSR 1:1 jako wygładzania i wyostrzania
      upscale: this.postEnabled && !(this.resolutionMode === 'auto_drs' && this.dynamicScale > 0.999),
      // SSAA 1,25× sam daje 1,56 próbki na piksel, więc 2× MSAA wystarcza (razem ponad 3)
      samples: IS_MOBILE || (this.postEnabled && this.resolutionMode === 'native_ssaa') ? 2 : 4,
    });
  }

  /** Zapas jasności ponad biel dla mapowania tonów (1 = SDR). */
  private applyHdrHeadroom(): void {
    if (this.pipeline) this.pipeline.hdrHeadroom.value = this.postEnabled ? this.hdr.headroom(this.hdrPeakNits) : 1;
  }

  /** Stan wyjścia HDR do panelu ustawień. */
  get hdrStatus(): { active: boolean; displayIsHdr: boolean; supported: boolean } {
    return { active: this.hdr.backend !== 'none', displayIsHdr: this.hdr.displayIsHdr, supported: this.hdr.supported };
  }

  /** Throttling shadow-mapy słońca: co 2. klatkę lub gdy gracz wyraźnie się przesunie. */
  private updateShadowThrottle(): void {
    this.shadowFrame++;
    const sx = this.cinematicActive ? this.cinematicLook.x : this.playerX;
    const sz = this.cinematicActive ? this.cinematicLook.z : this.playerZ;
    const dx = sx - this.lastShadowX;
    const dz = sz - this.lastShadowZ;
    const moved = !(dx * dx + dz * dz < 0.16); // > 0.4 u od ostatniej aktualizacji cienia
    if (this.shadowFrame % 2 === 0 || moved) {
      this.renderer.shadowMap.needsUpdate = true;
      this.sunLight.shadow.needsUpdate = true;
      this.lastShadowX = sx;
      this.lastShadowZ = sz;
    }
  }

  private togglePerfHud(): void {
    this.perfHudVisible = !this.perfHudVisible;
    if (this.perfHudVisible) {
      if (!this.perfHudEl) {
        const el = document.createElement('div');
        el.id = 'perf-hud-f3';
        el.title = 'F3 — diagnostyka wydajności';
        el.style.cssText = [
          'position:fixed',
          'left:10px',
          'top:10px',
          'z-index:60',
          'pointer-events:none',
          'user-select:none',
          'font:11px/1.35 "Courier New",ui-monospace,monospace',
          'letter-spacing:0.08em',
          'color:#f0c778',
          'background:rgba(12,9,6,0.52)',
          'border:1px solid rgba(240,199,120,0.22)',
          'padding:3px 8px',
          'border-radius:2px',
          'text-shadow:0 0 6px rgba(240,160,70,0.35)',
          'white-space:nowrap',
        ].join(';');
        el.textContent = 'FPS ...';
        document.body.appendChild(el);
        this.perfHudEl = el;
      }
      this.perfHudEl.style.display = 'block';
      this.perfHudTimerMs = 1000;
      this.updatePerfHud();
    } else if (this.perfHudEl) {
      this.perfHudEl.style.display = 'none';
    }
  }

  private updatePerfHud(): void {
    if (!this.perfHudEl || this.perfHudTimerMs < 250) return;
    this.perfHudTimerMs = 0;
    const fps = this.emaFrameMs > 0 ? Math.round(1000 / this.emaFrameMs) : 0;
    const info = this.renderer.info.render;
    const tris = info.triangles >= 1_000_000 ? `${(info.triangles / 1_000_000).toFixed(2)}M` : info.triangles >= 1000 ? `${Math.round(info.triangles / 1000)}k` : `${info.triangles}`;
    const nativeW = this.sizeW * (this.baseDpr > 0 ? this.baseDpr : 1);
    const resK = nativeW >= 1024 ? `${(nativeW / 1024).toFixed(1)}K` : `${Math.round(nativeW)}px`;
    const modeLabel =
      this.resolutionMode === 'native'
        ? `${resK} FSR-AA`
        : this.resolutionMode === 'native_ssaa'
          ? `SSAA 1.25×→${resK}`
          : this.resolutionMode === 'fsr_quality'
            ? `FSR Jakość 67%→${resK}`
            : this.resolutionMode === 'fsr_1440'
            ? `FSR 1440→${resK}`
            : `DRS ${Math.round(this.dynamicScale * 100)}%`;
    this.perfHudEl.textContent = `${fps} FPS · ${this.emaFrameMs.toFixed(1)} ms · DC: ${info.calls} · TRI: ${tris} · ${modeLabel}`;
  }

  private simulate(dt: number): void {
    if (this.transitActive) {
      this.transitElapsed += dt;
      if (this.transitElapsed >= this.transitDuration) {
        this.finishTransitRide(true);
      } else {
        this.applyTransitFrame(dt);
      }
      return;
    }
    if (this.cinematicActive) {
      this.applyWeatherToScene();
      this.applyCinematicFrame(dt);
      this.sonarSignal = this.computeSonarSignal();
      this.callbacks.onTick({
        playerX: this.playerX,
        playerZ: this.playerZ,
        playerYaw: this.playerHeading,
        currentRegion: this.currentRegion,
        currentInterior: this.currentInterior,
        activeTarget: this.activeTarget,
        sonar: this.sonarSignal,
        boat: { x: this.boatX, z: this.boatZ, yaw: this.boatYaw, speed: this.boatSpeed, boarded: this.boatBoarded },
        combat: this.getCombatRuntime(),
        weather: this.weatherKind,
        handcar: this.handcar,
        minecart: this.currentInterior === 'kopalnia_s47' ? this.minecarts?.getState() : undefined,
        timeOfDay: this.timeOfDay,
        taxi: this.taxi,
        dt,
      });
      return;
    }
    this.sonarCooldown = Math.max(0, this.sonarCooldown - dt);

    this.rotateCameraByArrows(dt);

    // fala sonaru
    if (this.pulseActive) {
      this.pulseTime += dt;
      const k = clamp(this.pulseTime / SONAR_DURATION, 0, 1);
      const eased = 1 - (1 - k) * (1 - k);
      this.pulseRadius = this.pulseMax * eased;
      this.revealInPulse(this.pulseOriginX, this.pulseOriginZ, this.pulseRadius);
      if (this.pulseTime >= SONAR_DURATION) {
        this.pulseActive = false;
        this.pulseRadius = 0;
      }
    }

    this.updateTimeOfDay(dt);

    // pogoda (płynne przejście + automatyczna zmiana co ~180 s na zewnątrz)
    this.updateWeatherBlend(dt);

    // walka: odnowienia, energia latarni, czas od ostatnich obrażeń
    this.weaponCooldown = Math.max(0, this.weaponCooldown - dt);
    this.dodgeCooldown = Math.max(0, this.dodgeCooldown - dt);
    this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    this.lastDamageAge = Math.min(999, this.lastDamageAge + dt);
    if (this.explorationMode) {
      this.hp = this.maxHp;
      this.lampEnergy = this.maxLampEnergy;
    } else if (this.lampEnergy < this.maxLampEnergy) {
      this.lampEnergy = Math.min(this.maxLampEnergy, this.lampEnergy + this.lampRegenPerSec * dt);
    }

    if (this.currentInterior !== null) {
      this.stepInterior(dt);
      this.anyEnemyAggro = false;
      this.nearestEnemyDist = Number.POSITIVE_INFINITY;
      this.nearestEnemyName = null;
    } else {
      this.updateWaterHeight(dt);
      this.updateSalvageVisuals();
      // Suche Dno: bezpiecznik — wysadź z łodzi, gdyby woda zeszła do 0
      if (this.waterLevelValue === 0 && this.boatBoarded) {
        this.disembarkBoat(Math.min(this.currentWaterHeight, WATER_HEIGHTS[0]), 90);
      }
      if (!this.explorationMode && this.handcarBoarded && this.waterLevelValue > 2) this.disembarkHandcar();
      this.plane.frame(dt, this.playerX, this.playerZ);
      if (this.plane.flying) this.stepPlane(dt);
      else if (this.flyMode) this.stepFly(dt);
      else if (this.boatBoarded) this.stepBoat(dt);
      else if (this.handcarBoarded) this.stepHandcar(dt);
      else if (this.massifRide !== null) this.stepRide(dt);
      else if (this.taxiBoarded) this.stepTaxi(dt);
      else this.stepExterior(dt);
      // pod nakładkami (tytuł, dialog, kodeks, minigra, panele) walka stoi
      if (this.inputEnabled && !arrival.on) {
        this.updateEnemies(dt);
        this.updateProjectiles(dt);
      }
      this.updateCombatFx(dt);
      this.updateBoatVisual(this.elapsed, dt);
      this.updateTaxiVisual(dt);
      this.updateWake(dt);
      this.updateRain(dt, this.elapsed);
      this.updateBirds(this.elapsed);
      this.syncActors();
      this.ambientLife.update(
        dt,
        this.elapsed,
        this.playerX,
        this.playerZ,
        this.currentWaterHeight,
        this.timeOfDay.phase === 'night',
      );
      this.worldLife.update(dt, this.elapsed, this.playerX, this.playerZ, this.camera, this.hour, this.weatherKind, this.ambientLife.actors);
    }

    // powolna regeneracja HP poza walką (po 6 s od ostatnich obrażeń)
    if (!this.anyEnemyAggro && this.lastDamageAge >= HP_REGEN_DELAY && this.hp > 0 && this.hp < this.maxHp) {
      this.hp = Math.min(this.maxHp, this.hp + this.hpRegenPerSec * dt);
    }

    // po pogodzie i symulacji: wydarzenia nadpisują atmosferę tylko na tę klatkę
    this.worldEvents.update({
      dt,
      playerX: this.playerX,
      playerY: this.playerY,
      playerZ: this.playerZ,
      region: this.currentRegion,
      interior: this.currentInterior,
      interiorRoot: this.currentInterior ? this.interiors.get(this.currentInterior)?.root ?? null : null,
      waterLevel: this.waterLevelValue,
      waterHeight: this.currentWaterHeight,
      weather: this.weatherKind,
    });

    this.updateCamera(dt, false);
    this.sonarSignal = this.computeSonarSignal();

    this.callbacks.onTick({
      playerX: this.playerX,
      playerZ: this.playerZ,
      playerYaw: this.playerHeading,
      currentRegion: this.currentRegion,
      currentInterior: this.currentInterior,
      activeTarget: this.activeTarget,
      sonar: this.sonarSignal,
      boat: { x: this.boatX, z: this.boatZ, yaw: this.boatYaw, speed: this.boatSpeed, boarded: this.boatBoarded },
      combat: this.getCombatRuntime(),
      weather: this.weatherKind,
      handcar: this.handcar,
      minecart: this.currentInterior === 'kopalnia_s47' ? this.minecarts?.getState() : undefined,
      timeOfDay: this.timeOfDay,
      taxi: this.taxi,
      dt,
    });
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  Symulacja: zewnątrz
  // ═══════════════════════════════════════════════════════════════════════════

  /** Płynne podnoszenie / opadanie tafli wody (zewnątrz). */
  private updateWaterHeight(dt: number): void {
    const targetWater = WATER_HEIGHTS[this.waterLevelValue];
    if (this.currentWaterHeight !== targetWater) {
      this.currentWaterHeight = damp(this.currentWaterHeight, targetWater, 1.6, dt);
      if (Math.abs(targetWater - this.currentWaterHeight) < 0.003) this.currentWaterHeight = targetWater;
      this.shoreDirty = true;
    }
  }

  /** Swobodny lot / przenikanie w Trybie Eksploracji (W/S/A/D, Spacja/C góra-dół, Shift szybciej). */
  private stepFly(dt: number): void {
    const dir = this.readMoveInput();
    const k = this.keys;
    const up = (k.has('Space') || k.has('PageUp') ? 1 : 0) - (k.has('KeyC') || k.has('PageDown') ? 1 : 0);
    const speed = this.isRunHeld() ? 92 : 28;
    const lambda = 10;
    this.velX = damp(this.velX, dir.x * speed, lambda, dt);
    this.velZ = damp(this.velZ, dir.z * speed, lambda, dt);
    this.flyVelY = damp(this.flyVelY, up * speed * 0.72, lambda, dt);

    const limit = CAPITAL_WORLD_HALF - WORLD_MARGIN;
    const rawX = this.playerX + this.velX * dt;
    const rawZ = this.playerZ + this.velZ * dt;
    this.playerX = clamp(rawX, -limit, limit);
    this.playerZ = clamp(rawZ, -limit, limit);
    const minGroundY = getTerrainHeight(this.playerX, this.playerZ) + 0.3;
    // szczyty masywu mają ponad 1800 m; niższy pułap wciskał nad nimi gracza pod ziemię
    this.playerY = clamp(this.playerY + this.flyVelY * dt, minGroundY, Math.max(1280, minGroundY + 600));

    const hSpeed = Math.hypot(this.velX, this.velZ);
    if (hSpeed > 0.8) {
      const desired = Math.atan2(this.velX, this.velZ);
      this.playerHeading = wrapAngle(this.playerHeading + angleDelta(this.playerHeading, desired) * (1 - Math.exp(-dt * 12)));
    }
    this.exterior.playerGroup.position.set(this.playerX, this.playerY, this.playerZ);
    this.exterior.playerGroup.rotation.y = this.playerHeading;
    this.updateRegion(getRegionAt(this.playerX, this.playerZ));
    this.activeTarget = this.computeActiveTarget(this.activeTarget);
    this.updateSun();
    this.syncExterior(dt);
  }

  /** Lot własną awionetką: gracz „siedzi” w samolocie. */
  private stepPlane(dt: number): void {
    this.plane.step(dt);
    if (this.plane.flying) {
      this.playerX = this.plane.x;
      this.playerY = this.plane.y;
      this.playerZ = this.plane.z;
      this.playerHeading = this.plane.yaw;
      this.camYaw = wrapAngle(this.plane.yaw + Math.PI);
      this.velX = 0;
      this.velZ = 0;
      this.exterior.playerGroup.visible = false;
      this.activeTarget = null;
      this.plane.updateFar();
    }
    this.updateRegion(getRegionAt(this.playerX, this.playerZ));
    this.updateSun();
    this.syncExterior(dt);
  }

  private stepExterior(dt: number): void {
    const dir = this.readMoveInput();
    const running = this.isRunHeld();
    const seaMult = this.seaCraft === 'kajak' ? (running ? 0.75 : 0.95) : this.seaCraft === 'rower' ? (running ? 0.5 : 0.68) : this.seaPlayer.swimming ? 0.55 : 1;
    const maxSpeed = (running ? RUN_SPEED : WALK_SPEED) * this.speedMult * seaMult;
    if (this.dodgeTimer > 0) {
      this.dodgeTimer = Math.max(0, this.dodgeTimer - dt);
      this.velX = this.dodgeDirX * DODGE_SPEED;
      this.velZ = this.dodgeDirZ * DODGE_SPEED;
    } else {
      const lambda = this.seaCraft ? 1.6 : this.seaPlayer.swimming ? 4 : 15;
      this.velX = damp(this.velX, dir.x * maxSpeed, lambda, dt);
      this.velZ = damp(this.velZ, dir.z * maxSpeed, lambda, dt);
    }

    const prevX = this.playerX;
    const prevZ = this.playerZ;
    const dx = this.velX * dt;
    const dz = this.velZ * dt;

    if (dx !== 0 || dz !== 0) {
      // w morzu się pływa, więc głębokość nie zatrzymuje
      const wade = prevX < SEA_ZONE_X ? 999 : this.wadeDepth;
      const water = this.waterAt(prevX, prevZ);
      const depthNow = water - this.groundAt(prevX, prevZ);
      let t = 1;
      if (depthNow > wade) {
        // woda wezbrała nad graczem: pozwól tylko iść w stronę płytszej wody
        const depthAt = (tt: number): number => water - this.groundAt(prevX + dx * tt, prevZ + dz * tt);
        if (depthAt(1) >= depthNow - 0.02) {
          t = 0;
          for (let i = 1; i <= 8; i++) {
            const tt = 1 - i / 8;
            if (depthAt(tt) < depthNow - 0.02) {
              t = tt;
              break;
            }
          }
        }
      } else {
        const okAt = (tt: number): boolean => water - this.groundAt(prevX + dx * tt, prevZ + dz * tt) <= wade;
        if (!okAt(1)) {
          // ślizg po brzegu: najdalszy dopuszczalny punkt wzdłuż wektora ruchu
          let lo = 0;
          let hi = 1;
          for (let i = 0; i < 8; i++) {
            const mid = (lo + hi) / 2;
            if (okAt(mid)) lo = mid;
            else hi = mid;
          }
          t = lo;
        }
      }

      if (t > 0) {
        const wantX = prevX + dx * t;
        const wantZ = prevZ + dz * t;
        this.walkTo(prevX, prevZ, wantX, wantZ);
        // Subtelny odrzut (recoil) przy wbiegnięciu w przeszkodę
        const blockedDx = this.walkOut.x - wantX;
        const blockedDz = this.walkOut.z - wantZ;
        const blockedDist = Math.hypot(blockedDx, blockedDz);
        if (blockedDist > 0.04 && Math.hypot(this.velX, this.velZ) > 4.2) {
          const bx = blockedDx / blockedDist;
          const bz = blockedDz / blockedDist;
          const into = this.velX * bx + this.velZ * bz;
          if (into < -1.5) {
            this.velX -= bx * into * 1.28;
            this.velZ -= bz * into * 1.28;
          }
        }
        // Miękkie, stopniowe wyhamowanie przy granicy świata 30×30 km (bez nagłej ściany)
        const softEdge = CAPITAL_WORLD_HALF - 140;
        const hardEdge = CAPITAL_WORLD_HALF - WORLD_MARGIN;
        let nx = this.walkOut.x;
        let nz = this.walkOut.z;
        if (Math.abs(nx) > softEdge) {
          const k = clamp((Math.abs(nx) - softEdge) / (hardEdge - softEdge), 0, 1);
          const push = Math.sign(nx) * k * k * 14 * dt;
          nx -= push;
          if (Math.sign(this.velX) === Math.sign(nx)) this.velX *= 1 - k * 0.45;
        }
        if (Math.abs(nz) > softEdge) {
          const k = clamp((Math.abs(nz) - softEdge) / (hardEdge - softEdge), 0, 1);
          const push = Math.sign(nz) * k * k * 14 * dt;
          nz -= push;
          if (Math.sign(this.velZ) === Math.sign(nz)) this.velZ *= 1 - k * 0.45;
        }
        nx = clamp(nx, -hardEdge, hardEdge);
        if (nx < SEA_WEST_LIMIT) nx = SEA_WEST_LIMIT;
        // kajakiem i rowerem wodnym nie wjeżdża się na piasek
        if (this.seaCraft && seaDepth(nx, nz) < 0.35) {
          nx = prevX;
          nz = prevZ;
        }
        nz = clamp(nz, -hardEdge, hardEdge);
        // ściany skalne: pod górę stromiej niż ok. 52° (poza masywem 61°) się nie wejdzie — można się po nich tylko ześlizgnąć
        if (this.cliffBlocks(prevX, prevZ, nx, nz, this.playerY)) {
          if (!this.cliffBlocks(prevX, prevZ, nx, prevZ, this.playerY)) nz = prevZ;
          else if (!this.cliffBlocks(prevX, prevZ, prevX, nz, this.playerY)) nx = prevX;
          else {
            nx = prevX;
            nz = prevZ;
          }
        }
        const depthNew = water - this.groundAt(nx, nz);
        if (depthNow <= wade || depthNew < depthNow) {
          this.playerX = nx;
          this.playerZ = nz;
        } else {
          this.velX = 0;
          this.velZ = 0;
        }
      } else {
        this.velX = 0;
        this.velZ = 0;
      }
    }

    const prevY = this.playerY;
    this.playerY = this.groundAt(this.playerX, this.playerZ);
    if (inMassif(this.playerX, this.playerZ)) this.settleFall(prevY, Math.hypot(this.playerX - prevX, this.playerZ - prevZ));
    else this.fallHeight = 0;
    // unoszenie na wodzie: nad dnem głębszym niż po pas, o ile nie stoi się na molo
    if (this.seaCraft) this.playerY = SEA_Y - 0.5;
    else {
      const surface = this.swimSurface(this.playerX, this.playerZ);
      if (surface !== null && this.playerY < surface - 1.15) this.playerY = surface - 1.2;
    }
    const speed = Math.hypot(this.velX, this.velZ);
    const moved = Math.hypot(this.playerX - prevX, this.playerZ - prevZ);

    if (speed > 0.8) {
      const desired = Math.atan2(this.velX, this.velZ);
      this.playerHeading = wrapAngle(this.playerHeading + angleDelta(this.playerHeading, desired) * (1 - Math.exp(-dt * 12)));
      // Tryb touchpada: miękkie auto-podążanie kamery za kierunkiem marszu.
      if (this.touchpadMode && this.inputEnabled && !this.cinematicActive && this.elapsed - this.lastManualCamTime > 0.4) {
        const desiredCamYaw = wrapAngle(this.playerHeading + Math.PI);
        const k = clamp(1.1 * dt, 0, 1);
        this.camYaw = wrapAngle(this.camYaw + angleDelta(this.camYaw, desiredCamYaw) * k);
      }
    }
    this.exterior.playerGroup.position.set(this.playerX, this.playerY, this.playerZ);
    this.exterior.playerGroup.rotation.y = this.playerHeading;

    this.updateRegion(getRegionAt(this.playerX, this.playerZ));
    this.activeTarget = this.computeActiveTarget(this.activeTarget);

    // kroki
    if (moved > 0.25 * Math.max(speed, 1) * dt && moved > 1e-5) {
      this.stepDistance += moved;
      const stride = running ? 2.9 : STEP_STRIDE_OUTSIDE;
      if (this.stepDistance >= stride) {
        this.stepDistance = 0;
        if (this.seaPlayer.swimming) splash(0.35);
        else if (!this.seaCraft) this.callbacks.onStep(this.exteriorSurface());
      }
    } else {
      this.stepDistance = Math.min(this.stepDistance, 0.8);
    }

    this.updateSun();
    this.syncExterior(dt);
  }

  /** Pasmo kolizji pod nogami: pokład estakady albo grunt. */
  private footMask(x: number, z: number): number {
    return this.groundAt(x, z) > getTerrainHeight(x, z) + 0.4 ? DECK : GROUND;
  }

  /** Wypycha pieszego z ruchomych rzeczy: przechodniów, aut, łodzi, drezyny i (miękko) wrogów. */
  private pushDynamic(x: number, z: number, r: number, mask: number): { x: number; z: number; hit: boolean } {
    const out = this.pushed;
    out.hit = false;
    if (mask === DECK) {
      out.x = x;
      out.z = z;
      if (!this.handcarBoarded && this.handcarModel && this.waterLevelValue <= 2) {
        this.rail.sample(this.handcarS, this.railSample);
        const { x: hx, z: hz, yaw } = this.railSample;
        out.hit = pushFromBox(x, z, r, hx, hz, Math.cos(yaw), -Math.sin(yaw), 0.85, 1.25, out);
      }
      return out;
    }
    const d = this.dynAt(x, z, r);
    out.x = d.x;
    out.z = d.z;
    out.hit = d.hit;
    const m = this.taxiModel;
    if (m && !this.taxiBoarded) {
      const sin = Math.sin(this.taxiYaw);
      const cos = Math.cos(this.taxiYaw);
      const oz = m.oz ?? 0;
      if (pushFromBox(out.x, out.z, r, this.taxiX + sin * oz, this.taxiZ + cos * oz, cos, -sin, m.hx ?? 1, m.hz ?? 2, out)) out.hit = true;
    }
    // łódź Józefa na mieliźnie albo na suchym
    if (this.boatGroup && !this.boatBoarded && this.currentWaterHeight - getTerrainHeight(this.boatX, this.boatZ) < 0.6) {
      if (pushFromBox(out.x, out.z, r, this.boatX, this.boatZ, Math.cos(this.boatYaw), -Math.sin(this.boatYaw), 0.7, 1.8, out)) out.hit = true;
    }
    if (this.enemies) {
      for (const e of this.enemies) {
        if (!e.alive || !e.rig.root.visible) continue;
        const fx = out.x;
        const fz = out.z;
        if (!pushFromCircle(fx, fz, r, e.x, e.z, e.traits.radius, out)) continue;
        out.x = (fx + out.x) / 2;
        out.z = (fz + out.z) / 2;
      }
    }
    return out;
  }

  /** Ruchome przeszkody: świat ambientowy + żywy świat (ruch uliczny, ludzie). */
  private dynAt(x: number, z: number, r: number): ReturnType<AmbientLifeSystem['resolveDynamic']> {
    return this.worldLife.push(this.ambientLife.resolveDynamic(x, z, r), r);
  }

  /** Krok pieszego w porcjach do 0,35 m; ściany zawsze wygrywają z ruchomymi. Wynik w `walkOut`. */
  private walkTo(fromX: number, fromZ: number, toX: number, toZ: number): void {
    const n = Math.max(1, Math.ceil(Math.hypot(toX - fromX, toZ - fromZ) / 0.35));
    const sx = (toX - fromX) / n;
    const sz = (toZ - fromZ) / n;
    let x = fromX;
    let z = fromZ;
    for (let i = 0; i < n; i++) {
      const mask = this.footMask(x + sx, z + sz);
      const d = this.pushDynamic(x + sx, z + sz, PLAYER_RADIUS_OUTSIDE, mask);
      this.collision.resolveCircle(d.x, d.z, PLAYER_RADIUS_OUTSIDE, mask);
      const { x: nx, z: nz } = this.collision.out;
      // wąski klin: lepiej stanąć, niż wejść w ścianę
      if (this.collision.overlaps(nx, nz, PLAYER_RADIUS_OUTSIDE, mask, false, 0.08) && !this.collision.overlaps(x, z, PLAYER_RADIUS_OUTSIDE, mask, false, 0.08)) break;
      // między dwoma autami wypchnięcie z jednego może wcisnąć w drugie
      const r = PLAYER_RADIUS_OUTSIDE - 0.05;
      if (mask === GROUND && this.dynAt(nx, nz, r).hit && !this.dynAt(x, z, r).hit) break;
      x = nx;
      z = nz;
    }
    this.walkOut.x = x;
    this.walkOut.z = z;
  }

  /** Stan gracza dla ruchu ulicznego i przechodniów. */
  private syncActors(): void {
    const a = this.ambientLife.actors;
    a.foot = !this.boatBoarded && !this.handcarBoarded && !this.taxiBoarded && this.footMask(this.playerX, this.playerZ) === GROUND;
    a.boat = this.boatBoarded;
    a.x = this.playerX;
    a.z = this.playerZ;
    a.r = PLAYER_RADIUS_OUTSIDE;
    const m = this.taxiModel;
    const sin = Math.sin(this.taxiYaw);
    const cos = Math.cos(this.taxiYaw);
    // auto gracza jest przeszkodą także wtedy, gdy stoi puste
    a.car = true;
    a.driven = this.taxiBoarded;
    a.cx = this.taxiX + sin * (m.oz ?? 0);
    a.cz = this.taxiZ + cos * (m.oz ?? 0);
    a.ux = cos;
    a.uz = -sin;
    a.hx = m.hx ?? 1;
    a.hz = m.hz ?? 2;
    a.vx = sin * this.taxiSpeed + cos * this.car.v;
    a.vz = cos * this.taxiSpeed - sin * this.car.v;
  }

  /** Słońce i cień podążają za graczem (_z uwzględnieniem wysokości słońca wg pogody). */
  private updateSun(): void {
    const el = this.wxSunElev;
    const baseY = this.boatBoarded ? this.currentWaterHeight : this.playerY;
    const d = this.todSunDir;
    this.sunLight.position.set(this.playerX + d.x * 140, baseY + d.y * 140 * el + 12, this.playerZ + d.z * 140);
    this.sunTarget.set(this.playerX, baseY, this.playerZ);
    this.sunLight.target.position.copy(this.sunTarget);
    this.sunLight.target.updateMatrixWorld();
  }

  /** Przejrzystość powietrza, zasięg i panorama zależnie od miejsca i wysokości patrzącego (gracz albo kamera scen). */
  private applyAltitudeView(x: number, y: number, z: number): void {
    // Na Górze Solnej (do 1035 m) i w otwartym świecie 30×30 km rozszerzamy zasięg widzenia, kopułę nieba i przejrzystość powietrza
    // z awionetki widać daleko już od kilkunastu metrów nad ziemią
    const viewY = this.plane.flying ? Math.max(y, 60 + Math.min(1, this.plane.agl / 80) * 340) : y;
    const altK = clamp((viewY - 60) / 680, 0, 1);
    const inOpenWorld = y > 35 || Math.abs(x) > 1200 || Math.abs(z) > 1200;
    // z zapasem ponad kopułę nieba (opóźnioną o 0,2 skali) — ucięty kawałek nieba wyglądał jak szara góra na horyzoncie
    const targetFar = altK > 0.05 ? Math.round(5400 + altK * 13200) : inOpenWorld ? 6500 : 4600;
    if (Math.abs(this.camera.far - targetFar) > 200) {
      this.camera.far = targetFar;
      this.camera.updateProjectionMatrix();
    }
    // kopuła musi leżeć za przeciwległymi stokami doliny (do 3,7 km): bliższa zamalowywała grunt pod ich lasem na biało
    const wantSkyScale = altK > 0.05 ? 6 + altK * 12 : inOpenWorld ? 7 : 5;
    if (Math.abs(this.exterior.skyMesh.scale.x - wantSkyScale) > 0.2) {
      this.exterior.skyMesh.scale.setScalar(wantSkyScale);
    }
    this.exterior.skyMesh.position.set(x, Math.max(0, y * 0.2), z);
    // w otwartym kraju panorama domyka horyzont za załadowanymi kaflami (lasy, pola, woda)
    if (!this.plane.flying) this.plane.updateFarFromGround(x, z, inOpenWorld ? Math.max(1, y - 110) : y - 110);
    this.exterior.massif.update(this.elapsed, x, z, this.camera, this.nightFactor);
    // stoki i grań wokół doliny: im wyżej, tym więcej jej dna widać (bez tego las stał na białej kurtynie)
    if (!this.plane.flying && Math.max(Math.abs(x), Math.abs(z)) < 1650) {
      ATMOSPHERE.uAtRange.value = Math.max(ATMOSPHERE.uAtRange.value, clamp(640 + (y - 18) * 46, 640, 2200));
    }
    if (altK > 0.01) {
      this.outdoorFog.density = Math.max(0.00012, this.outdoorFog.density * (1 - altK * 0.88));
      // z powietrza mgła przyziemna zostaje pod nami — inaczej miasta nie widać
      // to samo na Górze Solnej: im wyżej na serpentynach, tym dalej widać województwo
      const above = this.plane.flying ? this.plane.agl : clamp((y - 110) / 2.6, 0, 90);
      if (above > 0) {
        this.outdoorFog.density = Math.max(0.00012, this.outdoorFog.density * (1 - 0.75 * Math.min(1, above / 90)));
        ATMOSPHERE.uAtDensity.value = this.outdoorFog.density;
        // kurtyna zasięgu z poziomu gruntu (kilkaset metrów) zasłaniałaby cały widok z góry
        if (above > 8) ATMOSPHERE.uAtRange.value = Math.max(ATMOSPHERE.uAtRange.value, 9000 * Math.min(1, above / (this.plane.flying ? 9 : 90)));
      }
    }
  }

  /** Wywołuje exterior.update z bieżącym stanem (woda, gracz, sonar, postęp). */
  private syncExterior(dt: number): void {
    this.builtX = this.playerX;
    this.builtZ = this.playerZ;
    const pulseAlpha = this.pulseActive ? Math.max(0, 1 - this.pulseTime / SONAR_DURATION) : 0;
    this.sonarOrigin.set(this.playerX, this.currentWaterHeight + 0.06, this.playerZ);
    const night = this.nightFactor;
    this.exterior.update({
      elapsed: this.elapsed,
      dt,
      waterHeight: inMassif(this.playerX, this.playerZ) ? -100 : this.waterAt(this.playerX, this.playerZ),
      playerX: this.playerX,
      playerZ: this.playerZ,
      sonarOrigin: this.sonarOrigin,
      sonarRadius: this.pulseActive ? this.pulseRadius : 0,
      sonarAlpha: Math.min(1, pulseAlpha * (1 + 0.6 * night)),
      collectedArtifacts: this.collected,
      heardEchoes: this.heardEchoes,
      activatedSluices: this.activatedSluices,
      attack: this.playerAttack,
    });
    this.playerAttack.age += dt;
    this.applyAltitudeView(this.playerX, this.playerY, this.playerZ);

    // nocą latarnia świeci mocniej i dalej
    const halogen = this.ownedSupplies.has('supply_flashlight');
    // w aucie i na motocyklu drogę oświetlają reflektory, latarnia jest schowana
    this.exterior.playerLanternLight.intensity *= this.taxiBoarded ? 0 : (1 + 0.9 * night) * (halogen ? 2 : 1);
    this.exterior.playerLanternLight.distance = 21 * (1 + 0.35 * night) * (halogen ? 1.6 : 1);
    // SceneBuilder stawia postać na terenie — na estakadzie i drezynie poprawiamy wysokość
    if (!this.boatBoarded && this.currentInterior === null) {
      this.exterior.playerGroup.position.y = this.playerY;
    }
    this.syncSea(dt);
    // płynąc łodzią, gracz stoi na pokładzie (SceneBuilder ustawiłby go na dnie rzeki)
    if (this.boatBoarded && this.currentInterior === null) {
      this.exterior.playerGroup.position.set(this.boatX, this.boatVisualY + 0.32, this.boatZ);
      this.exterior.playerGroup.rotation.y = this.boatYaw;
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  PUNKTY WYŁAWIANIA SKRZYŃ (boje, pierścienie bąbelków)
  // ═══════════════════════════════════════════════════════════════════════════

  private buildSalvageVisuals(): void {
    const spots = this.data.salvageSpots ?? [];
    for (const spot of spots) {
      const g = new THREE.Group();
      g.name = `salvage-${spot.id}`;
      g.position.set(spot.x, 0, spot.z);

      const ringMat = basicGlow(0x8fd4c8, 0.5, true);
      ringMat.side = THREE.DoubleSide;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(2.4, 0.07, 8, 48), ringMat);
      ring.rotation.x = -Math.PI / 2;
      g.add(ring);

      const innerMat = basicGlow(0xd9e8d4, 0.42, true);
      innerMat.side = THREE.DoubleSide;
      const inner = new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.05, 6, 36), innerMat);
      inner.rotation.x = -Math.PI / 2;
      g.add(inner);

      // unosząca się boja z mosiężnym czubkiem
      const buoy = new THREE.Group();
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.15, 0.72, 10), stdMat(0x6b4626, 0.85));
      post.position.y = 0.36;
      buoy.add(post);
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.1, 10), stdMat(0xb8933f, 0.35, 0.8));
      band.position.y = 0.56;
      buoy.add(band);
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), basicGlow(0xffd489, 0.95));
      lamp.position.y = 0.82;
      buoy.add(lamp);
      const halo = new THREE.Mesh(new THREE.SphereGeometry(0.26, 10, 8), basicGlow(0xffb347, 0.15, true));
      halo.position.y = 0.82;
      buoy.add(halo);
      g.add(buoy);

      this.salvageGroup.add(g);
      this.salvageVisuals.push({
        spot,
        group: g,
        ringMat,
        innerMat,
        ring,
        inner,
        buoy,
        phase: hash01(spot.id) * Math.PI * 2,
      });
    }
  }

  private updateSalvageVisuals(): void {
    if (this.currentInterior !== null) return;
    for (const v of this.salvageVisuals) {
      const visible =
        !this.salvagedSpots.has(v.spot.id) &&
        (this.explorationMode ? this.waterLevelValue > 0 : this.waterLevelValue >= v.spot.minWaterLevel);
      v.group.visible = visible;
      if (!visible) continue;
      const wy = this.currentWaterHeight + 0.08;
      const p1 = (this.elapsed * 0.55 + v.phase) % 1;
      const s1 = 1 + p1 * 1.5;
      v.ring.position.y = wy;
      v.ring.scale.set(s1, s1, 1);
      v.ringMat.opacity = Math.max(0, 0.58 * (1 - p1) * (1 - p1));
      const p2 = (this.elapsed * 0.55 + v.phase + 0.5) % 1;
      const s2 = 1 + p2 * 1.05;
      v.inner.position.y = wy + 0.02;
      v.inner.scale.set(s2, s2, 1);
      v.innerMat.opacity = Math.max(0, 0.46 * (1 - p2) * (1 - p2));
      v.buoy.position.y = wy + Math.sin(this.elapsed * 2.2 + v.phase) * 0.09;
      v.buoy.rotation.z = Math.sin(this.elapsed * 1.5 + v.phase) * 0.13;
    }
  }

  /** Najbliższy nie-wyłowiony punkt w promieniu 12 u od łodzi (gdy poziom wody go odsłania). */
  private findBoatSalvageCandidate(): TargetCandidate | null {
    const spots = this.data.salvageSpots;
    if (!spots || spots.length === 0) return null;
    let best: TargetCandidate | null = null;
    let bestD = 12;
    for (const spot of spots) {
      if (this.salvagedSpots.has(spot.id)) continue;
      if (!this.explorationMode && this.waterLevelValue < spot.minWaterLevel) continue;
      const d = Math.hypot(spot.x - this.boatX, spot.z - this.boatZ);
      if (d <= bestD) {
        bestD = d;
        best = {
          kind: 'salvage_spot',
          id: spot.id,
          label: `Wyłów: ${spot.title}`,
          sublabel: 'Wciągarka Józefa · 3 zaciągi liny',
          x: spot.x,
          z: spot.z,
          dist: d,
        };
      }
    }
    return best;
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  ŁÓDŹ PRZEWOŹNIKA JÓZEFA
  // ═══════════════════════════════════════════════════════════════════════════

  private computeBoatFloatY(): number {
    const ground = getTerrainHeight(this.boatX, this.boatZ);
    const depth = this.currentWaterHeight - ground;
    return depth > 0.08 ? this.currentWaterHeight + 0.02 : ground + 0.06;
  }

  /** Animuje łódź (kołysanie, latarnia) — także stojącą przy pomoście. */
  private updateBoatVisual(t: number, dt: number): void {
    const ground = getTerrainHeight(this.boatX, this.boatZ);
    const depth = this.currentWaterHeight - ground;
    const afloat = depth > 0.1;
    const floatY = afloat ? this.currentWaterHeight + 0.02 : ground + 0.06;
    this.boatVisualY = floatY;
    const stormRock = 1 + this.saltStormBlend * 2.2;
    const bob = afloat
      ? (Math.sin(t * 1.35) * 0.05 + Math.sin(t * 0.77 + 1.2) * 0.025) * (1 + this.saltStormBlend * 1.8) +
        Math.sin(t * 3.1 + 0.4) * 0.035 * this.saltStormBlend
      : 0;
    this.boatGroup.position.set(this.boatX, floatY + bob, this.boatZ);
    // samo światło zostaje: zmiana liczby lamp wymusiłaby przebudowę shaderów
    const boatSeen = Math.hypot(this.playerX - this.boatX, this.playerZ - this.boatZ) < Math.min(ATMOSPHERE.uAtRange.value + 60, 700);
    for (const c of this.boatGroup.children) if (!(c as THREE.Light).isLight) c.visible = boatSeen;
    const speedNorm = clamp(this.boatSpeed / BOAT_MAX_SPEED, -1, 1);
    let steer = 0;
    if (this.boatBoarded) {
      if (this.keys.has('KeyD')) steer += 1;
      if (this.keys.has('KeyA')) steer -= 1;
    }
    this.boatGroup.rotation.y = this.boatYaw;
    this.boatGroup.rotation.z = (afloat ? Math.sin(t * 1.05 + 0.5) * 0.045 * stormRock : 0.13) + steer * Math.abs(speedNorm) * 0.11;
    this.boatGroup.rotation.x =
      (afloat ? Math.sin(t * 0.83 + 1.1) * 0.028 * stormRock + Math.sin(t * 2.4 + 0.3) * 0.05 * this.saltStormBlend : 0) +
      speedNorm * 0.028;
    // latarnia na dziobie
    const fl = 0.86 + 0.1 * Math.sin(t * 10.7) + 0.05 * Math.sin(t * 23.3 + 0.6);
    this.boatLanternMat.color.setRGB(1, 0.74 + 0.12 * fl, 0.4 + 0.12 * fl);
    this.boatLight.intensity = 18 * fl * (1 + 0.8 * this.nightFactor);
    // spawn kilwateru (tempo zależne od prędkości, ograniczone do 3 cząstek na klatkę)
    if (afloat && Math.abs(this.boatSpeed) > 2.2) {
      this.wakeTimer -= dt * (0.55 + Math.abs(this.boatSpeed) * 0.16);
      let guard = 0;
      while (this.wakeTimer <= 0 && guard < 3) {
        this.wakeTimer += 0.085;
        this.spawnWakeParticle();
        guard++;
      }
      if (this.wakeTimer < 0) this.wakeTimer = 0;
    } else {
      this.wakeTimer = 0;
    }
  }

  private spawnWakeParticle(): void {
    const p = this.wakeParts[this.wakeCursor % BOAT_WAKE_COUNT];
    this.wakeCursor++;
    const fx = Math.sin(this.boatYaw);
    const fz = Math.cos(this.boatYaw);
    const rx = -fz;
    const rz = fx;
    this.wakeSide *= -1;
    const side = this.wakeSide;
    const back = 1.6 + Math.abs(this.boatSpeed) * 0.02;
    p.x = this.boatX - fx * back + rx * side * 0.42;
    p.z = this.boatZ - fz * back + rz * side * 0.42;
    p.rot = Math.random() * Math.PI;
    p.age = 0;
    p.life = 0.9 + Math.random() * 0.5;
    p.size = 1.0 + Math.random() * 0.6;
    p.active = true;
  }

  /** Animuje białe pasma piany za rufą (kilwater). */
  private updateWake(dt: number): void {
    let any = false;
    const wy = this.currentWaterHeight + 0.07;
    const dummy = this.birdDummy;
    const col = _wakeColor;
    for (let i = 0; i < BOAT_WAKE_COUNT; i++) {
      const p = this.wakeParts[i];
      if (p.active) {
        p.age += dt;
        if (p.age >= p.life) p.active = false;
      }
      if (!p.active) {
        dummy.position.set(0, -999, 0);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(0.0001);
        dummy.updateMatrix();
        this.boatWake.setMatrixAt(i, dummy.matrix);
        col.setRGB(0, 0, 0);
        this.boatWake.setColorAt(i, col);
        continue;
      }
      any = true;
      const k = p.age / p.life;
      const s = p.size + k * 2.2;
      dummy.position.set(p.x, wy, p.z);
      dummy.rotation.set(-Math.PI / 2, 0, p.rot + k * 0.4);
      dummy.scale.set(s, s * 0.62, 1);
      dummy.updateMatrix();
      this.boatWake.setMatrixAt(i, dummy.matrix);
      const fade = Math.pow(1 - k, 1.4) * 0.62;
      col.setRGB(0.55 * fade, 0.68 * fade, 0.7 * fade);
      this.boatWake.setColorAt(i, col);
    }
    this.boatWake.instanceMatrix.needsUpdate = true;
    if (this.boatWake.instanceColor) this.boatWake.instanceColor.needsUpdate = true;
    this.boatWake.visible = any;
  }

  /** Szuka najbliższego suchego punktu brzegu (w promieniu maxR) od łodzi. */
  private findDisembarkPoint(waterRef: number, maxR: number): { x: number; z: number } | null {
    const step = 0.85;
    for (let r = 1.0; r <= maxR; r += step) {
      const n = Math.max(8, Math.round(r * 5));
      let best: { x: number; z: number } | null = null;
      let bestD = Infinity;
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2;
        let x = this.boatX + Math.cos(a) * r;
        let z = this.boatZ + Math.sin(a) * r;
        if (Math.abs(x) > WORLD_HALF_SIZE - WORLD_MARGIN || Math.abs(z) > WORLD_HALF_SIZE - WORLD_MARGIN) continue;
        if (getTerrainHeight(x, z) <= waterRef - BOAT_SHORE_DRY_MARGIN) continue;
        // punkt musi być wolny od kolizji i nadal suchy po wypchnięciu z przeszkód
        this.collision.resolveCircle(x, z, PLAYER_RADIUS_OUTSIDE, GROUND);
        x = this.collision.out.x;
        z = this.collision.out.z;
        if (this.collision.overlaps(x, z, PLAYER_RADIUS_OUTSIDE, GROUND)) continue;
        if (Math.abs(x) > WORLD_HALF_SIZE - WORLD_MARGIN || Math.abs(z) > WORLD_HALF_SIZE - WORLD_MARGIN) continue;
        if (getTerrainHeight(x, z) <= waterRef - BOAT_SHORE_DRY_MARGIN) continue;
        const d = Math.hypot(x - this.boatX, z - this.boatZ);
        if (d <= maxR + 1.2 && d < bestD) {
          bestD = d;
          best = { x, z };
        }
      }
      if (best) return best;
    }
    return null;
  }

  /** Odświeża (z throttlingiem) informację, czy w zasięgu jest suchy brzeg. */
  private updateShoreCache(dt: number, force = false): void {
    this.shoreTimer -= dt;
    if (!force && !this.shoreDirty && this.shoreTimer > 0) return;
    this.shoreTimer = 0.22;
    this.shoreDirty = false;
    this.shorePoint = this.findDisembarkPoint(this.currentWaterHeight, BOAT_DISEMBARK_RADIUS);
  }

  private computeBoatTarget(reuse: InteractableTarget | null): InteractableTarget | null {
    const salvage = this.findBoatSalvageCandidate();
    if (salvage) {
      if (
        reuse &&
        reuse.kind === salvage.kind &&
        reuse.id === salvage.id &&
        reuse.label === salvage.label &&
        reuse.sublabel === salvage.sublabel &&
        reuse.x === salvage.x &&
        reuse.z === salvage.z
      ) {
        reuse.distance = salvage.dist;
        return reuse;
      }
      return {
        kind: salvage.kind,
        id: salvage.id,
        label: salvage.label,
        sublabel: salvage.sublabel,
        x: salvage.x,
        z: salvage.z,
        distance: salvage.dist,
      };
    }
    if (!this.shorePoint) return null;
    const label = 'Wysiądź na brzeg';
    if (reuse && reuse.kind === 'boat_disembark' && reuse.id === 'jozef_boat' && reuse.label === label && reuse.x === this.boatX && reuse.z === this.boatZ) {
      reuse.distance = 0;
      return reuse;
    }
    return { kind: 'boat_disembark', id: 'jozef_boat', label, sublabel: 'Łódź przewoźnika Józefa', x: this.boatX, z: this.boatZ, distance: 0 };
  }

  /** Najbliższy punkt żeglowny (głębokość > minDepth) w promieniu maxR od (x0, z0). */
  private findNearestNavigableWater(x0: number, z0: number, minDepth: number, maxR: number): { x: number; z: number } | null {
    for (let r = 5; r <= maxR; r += 4) {
      const n = Math.max(12, Math.min(48, Math.round((r * Math.PI) / 5)));
      let best: { x: number; z: number } | null = null;
      let bestD = Infinity;
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2 + r * 0.37;
        const x = x0 + Math.cos(a) * r;
        const z = z0 + Math.sin(a) * r;
        if (Math.abs(x) > WORLD_HALF_SIZE - 8 || Math.abs(z) > WORLD_HALF_SIZE - 8) continue;
        if (this.currentWaterHeight - getTerrainHeight(x, z) <= minDepth) continue;
        if (this.collision.overlaps(x, z, 1.4, WATER_MASKS[this.waterLevelValue])) continue;
        // wolimy miejsce, w pobliżu którego można stanąć (brzeg lub płycizna do brodzenia)
        const d = Math.hypot(x - x0, z - z0);
        if (d < bestD) {
          bestD = d;
          best = { x, z };
        }
      }
      if (best) return best;
    }
    return null;
  }

  /** Wsiada do łodzi (wywoływane przez interakcję z boat_board). */
  private boardBoat(): void {
    if (this.boatBoarded || this.currentInterior !== null) return;
    this.boatBoarded = true;
    this.boatSpeed = 0;
    this.velX = 0;
    this.velZ = 0;
    this.keys.clear();
    this.stepDistance = 0;
    // jeśli łódź stoi na suchej ziemi (np. przy pomoście na wzniesieniu), woduj ją
    // w najbliższym żeglownym miejscu — dalej płynie się już swobodnie po wodzie
    if (this.currentWaterHeight - getTerrainHeight(this.boatX, this.boatZ) <= BOAT_MIN_DEPTH + 0.05) {
      const launch = this.findNearestNavigableWater(this.boatX, this.boatZ, 0.75, 320);
      if (launch) {
        this.boatX = launch.x;
        this.boatZ = launch.z;
      }
    }
    this.playerX = this.boatX;
    this.playerZ = this.boatZ;
    this.playerY = this.currentWaterHeight;
    this.playerHeading = this.boatYaw;
    this.camDistTarget = 13.5;
    this.shoreDirty = true;
    this.updateShoreCache(0, true);
    this.activeTarget = this.computeBoatTarget(null);
  }

  /**
   * Wysadza gracza na najbliższy suchy brzeg. `waterRef` = poziom wody przyjęty
   * do oceny „suchości” (domyślnie bieżąca wysokość tafli), `maxRadius` = zasięg szukania.
   */
  private disembarkBoat(waterRef: number = this.currentWaterHeight, maxRadius: number = BOAT_DISEMBARK_RADIUS): boolean {
    if (!this.boatBoarded) return false;
    const point = this.findDisembarkPoint(waterRef, maxRadius);
    if (!point) return false;
    // przybij łódź do brzegu: znajdź wodę (gł. > 0.42 m) najbliżej wybranego punktu
    {
      const ox = this.boatX;
      const oz = this.boatZ;
      const dx = ox - point.x;
      const dz = oz - point.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.2) {
        const ux = dx / dist;
        const uz = dz / dist;
        for (let s = 0.4; s <= Math.min(dist, 7); s += 0.25) {
          const tx = point.x + ux * s;
          const tz = point.z + uz * s;
          if (waterRef - getTerrainHeight(tx, tz) > BOAT_MIN_DEPTH + 0.14) {
            this.boatX = tx;
            this.boatZ = tz;
            break;
          }
        }
      }
    }
    this.boatBoarded = false;
    this.boatSpeed = 0;
    this.keys.clear();
    this.shoreDirty = true;
    this.placePlayerExterior(point.x, point.z, false);
    this.playerY = getTerrainHeight(this.playerX, this.playerZ);
    this.camDistTarget = OUTSIDE_CAM_DISTANCE;
    this.boatVisualY = this.computeBoatFloatY();
    this.stepDistance = 0;
    this.activeTarget = this.computeActiveTarget(null);
    return true;
  }

  /** Łódź: dziób i rufa jako koła; domy, słupy, mosty i inne łodzie — ślizg zamiast postoju. */
  private collideBoat(prevX: number, prevZ: number, dt: number, afloat: (x: number, z: number) => boolean): void {
    const mask = WATER_MASKS[this.waterLevelValue];
    if (!mask) return;
    const fx = Math.sin(this.boatYaw);
    const fz = Math.cos(this.boatYaw);
    let x = this.boatX;
    let z = this.boatZ;
    for (const off of [1, -1, 0]) {
      const cx = x + fx * off;
      const cz = z + fz * off;
      const d = this.ambientLife.resolveDynamic(cx, cz, 0.75, true);
      this.collision.resolveCircle(d.x, d.z, 0.75, mask);
      x += this.collision.out.x - cx;
      z += this.collision.out.z - cz;
    }
    const px = x - this.boatX;
    const pz = z - this.boatZ;
    const push = Math.hypot(px, pz);
    if (push < 0.002) return;
    const impact = Math.max(0, -Math.sign(this.boatSpeed) * ((fx * px + fz * pz) / push));
    this.boatSpeed *= Math.exp(-3 * impact * impact * dt);
    if (afloat(x, z)) {
      this.boatX = x;
      this.boatZ = z;
    } else {
      this.boatX = prevX;
      this.boatZ = prevZ;
    }
  }

  /** Sterowanie łodzią: gaz/wstecz (W/S), skręt (A/D), Shift = szybszy silnik; bezwładność. */
  private stepBoat(dt: number): void {
    const k = this.keys;
    let throttle = 0;
    let steer = 0;
    if (k.has('KeyW')) throttle += 1;
    if (k.has('KeyS')) throttle -= 1;
    if (k.has('KeyD')) steer += 1;
    if (k.has('KeyA')) steer -= 1;
    throttle = clamp(throttle - this.padMoveY, -1, 1);
    steer = clamp(steer + this.padMoveX, -1, 1);
    const running = this.isRunHeld();
    const maxSpeed = BOAT_MAX_SPEED * (running ? BOAT_RUN_MULT : 1);
    const targetSpeed = maxSpeed * throttle * (throttle < 0 ? BOAT_REVERSE_MULT : 1);
    // bezwładność: łódź rozpędza się i wybiega powoli
    const lambda = throttle !== 0 ? 0.78 : 0.5;
    this.boatSpeed = damp(this.boatSpeed, targetSpeed, lambda, dt);
    if (throttle === 0 && Math.abs(this.boatSpeed) < 0.03) this.boatSpeed = 0;

    const speedFactor = clamp(Math.abs(this.boatSpeed) / 11, 0, 1);
    if (steer !== 0) {
      const dirSign = this.boatSpeed >= -0.4 ? 1 : -1;
      const turnRate = 0.5 + 1.08 * speedFactor;
      this.boatYaw = wrapAngle(this.boatYaw + steer * dirSign * turnRate * dt);
    }

    const fx = Math.sin(this.boatYaw);
    const fz = Math.cos(this.boatYaw);
    const stepX = fx * this.boatSpeed * dt;
    const stepZ = fz * this.boatSpeed * dt;
    const prevX = this.boatX;
    const prevZ = this.boatZ;
    if (stepX !== 0 || stepZ !== 0) {
      const canAt = (x: number, z: number): boolean => {
        if (Math.abs(x) > WORLD_HALF_SIZE - 6 || Math.abs(z) > WORLD_HALF_SIZE - 6) return false;
        // sprawdź dziób (1.15 u przed środkiem) i środek: woda musi mieć > 0.30 m głębokości
        if (this.currentWaterHeight - getTerrainHeight(x + fx * 1.15, z + fz * 1.15) <= BOAT_MIN_DEPTH) return false;
        return this.currentWaterHeight - getTerrainHeight(x, z) > BOAT_MIN_DEPTH;
      };
      const nx = prevX + stepX;
      const nz = prevZ + stepZ;
      if (canAt(nx, nz)) {
        this.boatX = nx;
        this.boatZ = nz;
      } else if (canAt(nx, prevZ)) {
        this.boatX = nx;
        this.boatSpeed *= 0.9;
      } else if (canAt(prevX, nz)) {
        this.boatZ = nz;
        this.boatSpeed *= 0.9;
      } else {
        // płycizna / brzeg: łódź hamuje i delikatnie odbija
        this.boatSpeed *= Math.exp(-dt * 9);
        if (Math.abs(this.boatSpeed) < 0.35) this.boatSpeed = 0;
      }
    }
    this.collideBoat(prevX, prevZ, dt, (x, z) => this.currentWaterHeight - getTerrainHeight(x, z) > BOAT_MIN_DEPTH);
    this.boatX = clamp(this.boatX, -WORLD_HALF_SIZE + 6, WORLD_HALF_SIZE - 6);
    this.boatZ = clamp(this.boatZ, -WORLD_HALF_SIZE + 6, WORLD_HALF_SIZE - 6);

    // gracz na pokładzie
    this.playerX = this.boatX;
    this.playerZ = this.boatZ;
    this.playerY = this.currentWaterHeight;
    this.playerHeading = this.boatYaw;
    this.updateRegion(getRegionAt(this.boatX, this.boatZ));
    this.updateShoreCache(dt);
    this.activeTarget = this.computeBoatTarget(this.activeTarget);

    // plusk wody przy ruchu
    const moved = Math.hypot(this.boatX - prevX, this.boatZ - prevZ);
    if (moved > 0.4 * Math.max(Math.abs(this.boatSpeed), 1) * dt && moved > 1e-5) {
      this.stepDistance += moved;
      if (this.stepDistance >= 3.2) {
        this.stepDistance = 0;
        this.callbacks.onStep('water');
      }
    } else {
      this.stepDistance = Math.min(this.stepDistance, 1.0);
    }

    this.updateSun();
    this.syncExterior(dt);
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  POGODA: mgła, deszcz, bursztynowy zmierzch, cisza
  // ═══════════════════════════════════════════════════════════════════════════

  private initWeatherState(): void {
    const p = WEATHER_PRESETS[this.weatherKind];
    this.wxFogColor.setHex(p.fogColor);
    this.wxSunColor.setHex(p.sunColor);
    this.wxHemiSky.setHex(p.hemiSky);
    this.wxHemiGround.setHex(p.hemiGround);
    this.wxFogDensity = p.fogDensity;
    this.wxSunIntensity = p.sunIntensity;
    this.wxSunElev = p.sunElev;
    this.wxHemiIntensity = p.hemiIntensity;
    this.wxExposure = p.exposure;
    this.wxRain = p.rain;
    this.saltStormBlend = this.weatherKind === 'salt_storm' ? 1 : 0;
    this.lightningFlash = 0;
  }

  /** Płynnie zbliża parametry atmosfery do presetu pogody (i autocykl po ~180 s). */
  private updateWeatherBlend(dt: number): void {
    const p = WEATHER_PRESETS[this.weatherKind];
    const k = 1 - Math.exp(-dt * 0.8);
    this.wxFogColor.lerp(_weatherTmpA.setHex(p.fogColor), k);
    this.wxSunColor.lerp(_weatherTmpA.setHex(p.sunColor), k);
    this.wxHemiSky.lerp(_weatherTmpA.setHex(p.hemiSky), k);
    this.wxHemiGround.lerp(_weatherTmpA.setHex(p.hemiGround), k);
    this.wxFogDensity += (p.fogDensity - this.wxFogDensity) * k;
    this.wxSunIntensity += (p.sunIntensity - this.wxSunIntensity) * k;
    this.wxSunElev += (p.sunElev - this.wxSunElev) * k;
    this.wxHemiIntensity += (p.hemiIntensity - this.wxHemiIntensity) * k;
    this.wxExposure += (p.exposure - this.wxExposure) * k;
    this.wxRain += (p.rain - this.wxRain) * k;
    // jezdnie mokną w kilka sekund, schną w minutę
    const soak = this.weatherKind === 'rain' ? 1 : 0;
    rainOnRoads.wet.value += (soak - rainOnRoads.wet.value) * Math.min(1, dt * (soak ? 0.25 : 0.03));
    const stormTarget = this.weatherKind === 'salt_storm' ? 1 : 0;
    this.saltStormBlend += (stormTarget - this.saltStormBlend) * k;

    if (this.currentInterior === null) {
      // Sztorm Solny: okazjonalne błyskawice (wnętrze budynku = bezpieczeństwo)
      if (this.saltStormBlend > 0.25) {
        this.lightningTimer -= dt;
        if (this.lightningTimer <= 0) {
          this.lightningTimer = 2.4 + Math.random() * 5.5;
          this.lightningFlash = 1;
          this.cameraShake(0.1, 0.26);
        }
      } else if (this.lightningTimer > 6) {
        this.lightningTimer = 4 + Math.random() * 3;
      }
    }
    this.lightningFlash = Math.max(0, this.lightningFlash - dt * 3.8);

    if (this.currentInterior === null) {
      this.applyWeatherToScene();
      this.weatherTimer += dt;
      const limit = this.weatherKind === 'salt_storm' ? SALT_STORM_MAX_SECONDS : WEATHER_AUTO_SECONDS;
      if (this.weatherTimer >= limit) {
        const stormEnded = this.weatherKind === 'salt_storm' && this.stormNatural && this.epilogueEnding === null;
        this.cycleWeather();
        this.stormNatural = this.weatherKind === 'salt_storm';
        if (stormEnded) this.callbacks.onSaltStormCleared?.();
      }
    }
  }

  /** Nakłada pogodę zmodulowaną porą dnia na światła, mgłę, niebo i wodę (zewnątrz). */
  private applyWeatherToScene(): void {
    const night = this.nightFactor;
    setCityNight(night);
    this.outdoorFog.color.copy(this.wxFogColor).multiply(this.todFogTint);
    // w otwartym województwie powietrze jest przejrzystsze, żeby było widać wzgórza i doliny
    const at = this.cinematicActive ? this.cinematicPos : { x: this.playerX, z: this.playerZ };
    const open = clamp((Math.max(Math.abs(at.x), Math.abs(at.z)) - 1400) / 900, 0, 1);
    ATMOSPHERE.uAtOpen.value = open;
    this.outdoorFog.density = this.wxFogDensity * this.todFogMul * (1 - 0.6 * open);
    this.sunLight.color.copy(this.wxSunColor).multiply(this.todSunTint);
    this.sunLight.intensity = this.wxSunIntensity * this.todSunMul;
    this.hemiLight.color.copy(this.wxHemiSky).multiply(this.todHemiTint);
    this.hemiLight.groundColor.copy(this.wxHemiGround).multiply(this.todHemiTint);
    this.hemiLight.intensity = this.wxHemiIntensity * this.todHemiMul;
    this.renderer.toneMappingExposure = this.wxExposure * this.todExpoMul;
    this.outdoorBackground.copy(this.outdoorFog.color).lerp(this.todZenith, 0.5);
    rainOnRoads.sky.value.copy(this.outdoorBackground);

    // wspólna atmosfera, niebo i woda (ShaderMaterial — nie reagują na światła sceny)
    const glare = 1 - 0.7 * night;
    ATMOSPHERE.uAtSunDir.value.copy(this.todSunDir);
    ATMOSPHERE.uAtSunColor.value.copy(_sunBase).multiply(this.todSunTint).multiplyScalar(glare);
    // to samo mieszanie co `skyGradient` ok. 14 stopni nad horyzontem
    const tint = ATMOSPHERE.uAtTint.value, up = ATMOSPHERE.uAtUp.value;
    const top = (z: number, t: number): number => z * (0.25 + 0.75 * t);
    up.setRGB(
      THREE.MathUtils.lerp(this.todHorizon.r * tint.r * 0.76, top(this.todZenith.r, tint.r), 0.32),
      THREE.MathUtils.lerp(this.todHorizon.g * tint.g * 0.72, top(this.todZenith.g, tint.g), 0.32),
      THREE.MathUtils.lerp(this.todHorizon.b * tint.b * 0.7, top(this.todZenith.b, tint.b), 0.32),
    );
    // deszcz i burza zasnuwają całe niebo, mgła tylko je przyćmiewa; góry i domy giną wtedy w tym samym kolorze co pułap
    const veil = Math.max(0.94 * this.saltStormBlend, 0.88 * this.wxRain, 0.55 * THREE.MathUtils.smoothstep(this.wxFogDensity, 0.004, 0.0076));
    ATMOSPHERE.uAtVeil.value = veil;
    up.lerp(ATMOSPHERE.uAtDeck.value.copy(this.outdoorFog.color).multiplyScalar(1 + 0.22 * this.wxRain * (1 - night)), veil);
    const sky = this.exterior.skyMaterial.uniforms;
    (sky.uSunDirection.value as THREE.Vector3).copy(this.todSunDir);
    (sky.uSunColor.value as THREE.Color).copy(ATMOSPHERE.uAtSunColor.value);
    (sky.uZenith.value as THREE.Color).copy(this.todZenith);
    (sky.uHorizon.value as THREE.Color).copy(this.todHorizon);
    (sky.uCloudLit.value as THREE.Color).copy(_cloudLit).multiply(this.todFogTint);
    (sky.uCloudShade.value as THREE.Color).copy(_cloudShade).multiply(this.todFogTint);
    const water = this.exterior.waterMaterial.uniforms;
    const shade = 1 - 0.62 * night;
    (water.uSunDirection.value as THREE.Vector3).copy(this.todSunDir);
    (water.uSunColor.value as THREE.Color).copy(ATMOSPHERE.uAtSunColor.value);
    (water.uSkyZenith.value as THREE.Color).copy(this.todZenith);
    (water.uSkyHorizon.value as THREE.Color).copy(this.todHorizon);
    (water.uDeepColor.value as THREE.Color).copy(_waterDeep).multiplyScalar(shade);
    (water.uShallowColor.value as THREE.Color).copy(_waterShallow).multiplyScalar(shade);
    (water.uFoamColor.value as THREE.Color).copy(_foam).multiplyScalar(shade);

    // Sztorm Solny: błyskawice rozjaśniają niebo, mgłę i światła
    const flash = this.lightningFlash;
    if (flash > 0) {
      const f = Math.min(1, flash * (0.65 + Math.random() * 0.35));
      this.sunLight.intensity += 7.5 * f;
      this.hemiLight.intensity += 2.4 * f;
      this.outdoorFog.color.lerp(this.lightningColor, 0.55 * f);
      this.outdoorBackground.lerp(this.lightningColor, 0.5 * f);
      this.outdoorFog.density *= 1 - 0.18 * f;
      (sky.uHorizon.value as THREE.Color).lerp(this.lightningColor, 0.5 * f);
      (sky.uZenith.value as THREE.Color).lerp(this.lightningColor, 0.35 * f);
    }

    this.applyEpilogueGrade();
    this.groundFogDensity = this.outdoorFog.density;
  }

  /** Klimatyczne barwienie nieba i świateł dopasowane do wybranego epilogu. */
  private applyEpilogueGrade(): void {
    const ending = this.epilogueEnding;
    if (!ending) return;
    const sky = this.exterior.skyMaterial.uniforms;
    switch (ending) {
      case 'przerwanie_paktu':
      case 'uwolnienie_matki':
      case 'prawda_obiektu_04':
        // złoty poranek nad suchą doliną
        this.sunLight.color.lerp(_weatherTmpA.setHex(0xffdfa6), 0.55);
        this.sunLight.intensity *= 1.28;
        this.outdoorFog.color.lerp(_weatherTmpA.setHex(0xf2d7a0), 0.24);
        this.outdoorBackground.lerp(_weatherTmpA.setHex(0xf4d9a4), 0.22);
        (sky.uHorizon.value as THREE.Color).lerp(_weatherTmpA.setHex(0xffd79a), 0.4);
        (sky.uZenith.value as THREE.Color).lerp(_weatherTmpA.setHex(0x6f9fc4), 0.3);
        this.renderer.toneMappingExposure *= 1.05;
        break;
      case 'wieczna_cisza':
        // wieczna, cicha, wyblakła mgła
        this.outdoorFog.color.lerp(_weatherTmpA.setHex(0xb9c4c2), 0.45);
        this.outdoorFog.density *= 1.35;
        this.hemiLight.intensity *= 0.92;
        this.outdoorBackground.lerp(_weatherTmpA.setHex(0xb8c2c0), 0.35);
        (sky.uHorizon.value as THREE.Color).lerp(_weatherTmpA.setHex(0xc4cecb), 0.5);
        (sky.uZenith.value as THREE.Color).lerp(_weatherTmpA.setHex(0x95a3a4), 0.45);
        this.renderer.toneMappingExposure *= 0.94;
        break;
      case 'pociag_widmo':
        // fioletowo-bursztynowy zmierzch
        this.outdoorFog.color.lerp(_weatherTmpA.setHex(0xb98e74), 0.3);
        this.sunLight.color.lerp(_weatherTmpA.setHex(0xffb680), 0.45);
        this.sunLight.intensity *= 0.9;
        (sky.uHorizon.value as THREE.Color).lerp(_weatherTmpA.setHex(0xd08a62), 0.4);
        (sky.uZenith.value as THREE.Color).lerp(_weatherTmpA.setHex(0x2c3c60), 0.35);
        break;
      case 'zamiana_imion':
        this.outdoorFog.color.lerp(_weatherTmpA.setHex(0xcbd1cc), 0.25);
        (sky.uHorizon.value as THREE.Color).lerp(_weatherTmpA.setHex(0xccd4cf), 0.25);
        break;
    }
  }

  /** 3D ukośne smugi deszczu / gęste wirujące smugi soli (LineSegments). */
  private updateRain(dt: number, t: number): void {
    const inside = this.currentInterior !== null;
    const storm = inside ? 0 : this.saltStormBlend;
    const amount = inside ? 0 : Math.max(this.wxRain, storm);
    const vis = amount > 0.015;
    this.rainLines.visible = vis;
    if (!vis) return;
    this.rainMat.opacity = clamp((0.46 * this.wxRain + 0.62 * storm) * (0.86 + 0.14 * Math.sin(t * 2.7)), 0, 0.82);
    this.rainMat.color.setRGB(0.79 + 0.14 * storm, 0.84 + 0.11 * storm, 0.86 + 0.04 * storm);
    const pos = this.rainPositions;
    const d = this.rainData;
    const px = this.playerX;
    const pz = this.playerZ;
    const baseY = Math.max(this.camTarget.y - 5.5, this.currentWaterHeight - 2.5);
    const wX = 0.34 + storm * 0.66;
    const wZ = 0.14 - storm * 0.52;
    const H = RAIN_BOX.h;
    const speedMul = 1 + storm * 0.9;
    for (let i = 0; i < RAIN_DROPS; i++) {
      const o = i * 5;
      let y = d[o + 1] - d[o + 3] * dt * speedMul;
      if (y < 0) y += H;
      d[o + 1] = y;
      const len = d[o + 4] * (1 + storm * 0.55);
      const swirlX = storm * Math.sin(t * 2.3 + i * 0.61 + y * 0.25) * 2.6;
      const swirlZ = storm * Math.cos(t * 1.9 + i * 1.07 + y * 0.22) * 2.2;
      const wx = px + d[o] + wX * (y - H * 0.5) + swirlX;
      const wz = pz + d[o + 2] + wZ * (y - H * 0.5) + swirlZ;
      const v = i * 6;
      pos[v] = wx;
      pos[v + 1] = baseY + y + len;
      pos[v + 2] = wz;
      pos[v + 3] = wx - wX * len;
      pos[v + 4] = baseY + y;
      pos[v + 5] = wz - wZ * len;
    }
    this.rainPosAttr.needsUpdate = true;
  }

  /** 24 wrony krążące wysoko nad Archipelagiem, ZK „Solnik” i Latarnią. */
  private updateBirds(t: number): void {
    const birds = this.birds;
    const body = this.birdBodyIM;
    const wings = this.birdWingIM;
    for (let i = 0; i < birds.length; i++) {
      const b = birds[i];
      const a = b.phase + b.omega * t;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const x = b.cx + ca * b.radius + Math.sin(t * 0.23 + b.phase) * 3.5;
      const z = b.cz + sa * b.radius * 0.86 + Math.cos(t * 0.19 + b.phase * 1.7) * 3.5;
      const y = b.baseY + b.height + Math.sin(t * 0.4 + b.phase) * 2.4;
      const vx = -sa * b.radius * b.omega;
      const vz = ca * b.radius * 0.86 * b.omega;
      const yaw = Math.atan2(vx, vz);
      const bank = -0.26 * Math.sign(b.omega);
      // ciało
      this.birdPos.set(x, y, z);
      this.birdEuler.set(0, yaw, bank, 'YXZ');
      this.birdQuat.setFromEuler(this.birdEuler);
      this.birdScale.setScalar(b.size);
      this.birdMat.compose(this.birdPos, this.birdQuat, this.birdScale);
      body.setMatrixAt(i, this.birdMat);
      // skrzydła: trzepot z okresami szybowania
      const glide = 0.5 + 0.5 * Math.sin(t * 0.31 + b.phase * 2.1);
      const flap = Math.sin(t * b.flapSpeed + b.phase * 3.0) * (0.18 + 0.42 * glide) + 0.1;
      for (const side of [1, -1] as const) {
        // lokalna macierz skrzydła: przesunięcie na bok, obrót wokół osi Z, lustro dla lewego
        this.birdLocal.makeRotationZ(side > 0 ? flap : -flap);
        this.birdLocal.setPosition(side * 0.1 * b.size, 0.02, 0.04);
        if (side < 0) this.birdLocal.scale(this.birdScale.set(-1, 1, 1));
        else this.birdLocal.scale(this.birdScale.set(1, 1, 1));
        this.birdOut.multiplyMatrices(this.birdMat, this.birdLocal);
        wings.setMatrixAt(i * 2 + (side > 0 ? 0 : 1), this.birdOut);
      }
    }
    body.instanceMatrix.needsUpdate = true;
    wings.instanceMatrix.needsUpdate = true;
  }

  private exteriorSurface(): 'wood' | 'mud' | 'water' | 'salt' {
    const ground = this.playerY;
    if (this.waterAt(this.playerX, this.playerZ) - ground > 0.08) return 'water';
    if (this.playerX < SEA_ZONE_X) return pierDeck(this.playerX, this.playerZ) !== null ? 'wood' : 'mud';
    const s = sampleTerrain(this.playerX, this.playerZ);
    if (s.causewayBlend + s.dykeBlend > 0.3) return 'wood';
    if (s.region === 'solne_wyrobiska' || s.region === 'dno_rzeki') return 'salt';
    return 'mud';
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  Symulacja: wnętrze
  // ═══════════════════════════════════════════════════════════════════════════

  private stepInterior(dt: number): void {
    const id = this.currentInterior;
    const rt = id ? this.interiors.get(id) : undefined;
    const def = this.currentDef;
    if (!rt || !def) return;

    // Jazda podziemnym wagonikiem po ponad 60-km sieci torów w Kopalni Soli S-47
    if (id === 'kopalnia_s47' && this.minecarts?.isBoarded) {
      const throttle = clamp(
        (this.keys.has('KeyW') ? 1 : 0) - (this.keys.has('KeyS') ? 1 : 0) - this.padMoveY,
        -1,
        1,
      );
      const brake = this.keys.has('Space');
      const res = this.minecarts.step(dt, throttle, brake, () => {
        this.callbacks.onStep('wood');
      });
      if (res) {
        this.playerX = res.x;
        this.playerZ = res.z;
        this.playerY = res.y;
        this.playerHeading = res.yaw;
        if (!this.dragging && Math.abs(res.speed) > 0.6) {
          const targetYaw = wrapAngle(res.yaw + Math.PI);
          this.camYaw = wrapAngle(this.camYaw + angleDelta(this.camYaw, targetYaw) * (1 - Math.exp(-dt * 4.5)));
        }
        this.fppBobAmp = damp(this.fppBobAmp, Math.min(1, Math.abs(res.speed) / 28) * 0.45, 8, dt);
        this.fppBobPhase = (this.fppBobPhase + Math.abs(res.speed) * dt * 0.85) % (Math.PI * 2);
        rt.avatar.position.set(this.playerX, res.y + 0.35, this.playerZ);
        rt.avatar.rotation.y = this.playerHeading;
      }
      this.updateRegion(def.region);
      this.activeTarget = this.computeActiveTarget(this.activeTarget);
      this.updateInteriorVisuals(rt, this.elapsed, dt);
      return;
    }

    const dir = this.readMoveInput();
    const running = this.isRunHeld();
    const maxSpeed = running ? RUN_SPEED_INTERIOR : WALK_SPEED_INTERIOR;
    const lambda = 16;
    this.velX = damp(this.velX, dir.x * maxSpeed, lambda, dt);
    this.velZ = damp(this.velZ, dir.z * maxSpeed, lambda, dt);

    const prevX = this.playerX;
    const prevZ = this.playerZ;
    const dx = this.velX * dt;
    const dz = this.velZ * dt;
    const bnd = rt.bounds;

    if (dx !== 0 || dz !== 0) {
      const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.2));
      for (let i = 0; i < n; i++) {
        rt.grid.resolveCircle(this.playerX + dx / n, this.playerZ + dz / n, PLAYER_RADIUS_INSIDE, GROUND);
        const cx = clamp(rt.grid.out.x, bnd.minX, bnd.maxX);
        const cz = clamp(rt.grid.out.z, bnd.minZ, bnd.maxZ);
        // dodatkowa korekta po przycięciu do granic pokoju / labiryntu
        rt.grid.resolveCircle(cx, cz, PLAYER_RADIUS_INSIDE, GROUND);
        const nx = clamp(rt.grid.out.x, bnd.minX, bnd.maxX);
        const nz = clamp(rt.grid.out.z, bnd.minZ, bnd.maxZ);
        if (rt.grid.overlaps(nx, nz, PLAYER_RADIUS_INSIDE, GROUND, false, 0.08) && !rt.grid.overlaps(this.playerX, this.playerZ, PLAYER_RADIUS_INSIDE, GROUND, false, 0.08)) break;
        if (id !== 'kopalnia_s47') {
          this.playerX = nx;
          this.playerZ = nz;
          continue;
        }
        // ściany chodników, krawędzie i strome zbocza grot: gdy krok wprost się nie uda, ślizg w jednej osi
        for (const [tx, tz] of [[nx, nz], [nx, this.playerZ], [this.playerX, nz]] as const) {
          const p = mineSlide(tx, tz, PLAYER_RADIUS_INSIDE);
          if (!mineCanStep(this.playerX, this.playerZ, this.playerY, p.x, p.z, PLAYER_RADIUS_INSIDE)) continue;
          this.playerX = p.x;
          this.playerZ = p.z;
          this.playerY = mineGround(p.x, p.z, this.playerY);
          break;
        }
      }
    }

    const speed = Math.hypot(this.velX, this.velZ);
    const moved = Math.hypot(this.playerX - prevX, this.playerZ - prevZ);
    if (this.firstPersonActive) {
      // ciało (i latarnia) obraca się razem ze wzrokiem
      this.playerHeading = wrapAngle(this.camYaw + Math.PI);
      const walking = moved > 0.15 * dt && speed > 0.3;
      if (walking) this.fppBobPhase = (this.fppBobPhase + moved * (Math.PI / STEP_STRIDE_INSIDE)) % (Math.PI * 2);
      this.fppBobAmp = damp(this.fppBobAmp, walking ? 1 : 0, 10, dt);
    } else if (speed > 0.6) {
      const desired = Math.atan2(this.velX, this.velZ);
      this.playerHeading = wrapAngle(this.playerHeading + angleDelta(this.playerHeading, desired) * (1 - Math.exp(-dt * 14)));
    }
    rt.avatar.position.set(this.playerX, this.playerY, this.playerZ);
    rt.avatar.rotation.y = this.playerHeading;
    const gait = rt.avatarStep;
    gait.speed = damp(gait.speed, dt > 0.0001 ? Math.min(moved / dt, 12) : 0, 8, dt);
    if (gait.speed > 0.12) gait.phase += playerPhaseStep(gait.speed, dt, rt.avatarRig.legLength);
    animatePersonWalk(rt.avatarRig, gait.phase, clamp(gait.speed / 3.4, 0, 1), playerStride(gait.speed), this.elapsed, { holdRightArm: true });

    this.updateRegion(def.region);
    this.activeTarget = this.computeActiveTarget(this.activeTarget);

    if (moved > 0.25 * Math.max(speed, 1) * dt && moved > 1e-5) {
      this.stepDistance += moved;
      if (this.stepDistance >= STEP_STRIDE_INSIDE) {
        this.stepDistance = 0;
        const wood = def.theme === 'house' || def.theme === 'station' || def.theme === 'cinema';
        this.callbacks.onStep(wood ? 'wood' : 'mud');
      }
    } else {
      this.stepDistance = Math.min(this.stepDistance, 0.6);
    }

    this.updateInteriorVisuals(rt, this.elapsed, dt);
  }

  /** Animuje markerów, pierścień sonaru, latarnię i scenę wnętrza. */
  private updateInteriorVisuals(rt: InteriorRuntime, t: number, dt: number): void {
    void dt;
    rt.handle.update(t, this.playerX, this.playerZ, this.playerY);
    this.indoorFog.density = rt.handle.fogDensity?.() ?? INDOOR_FOG;
    rt.sonarRing.position.set(rt.sonarRing.position.x, this.playerY + 0.07, rt.sonarRing.position.z);

    for (const m of rt.markers) {
      let visible = true;
      switch (m.kind) {
        case 'artifact':
          visible = !this.collected.has(m.id) && (!m.hiddenUntilSonar || this.revealedHidden.has(m.id));
          break;
        case 'echo':
          visible = this.revealedEchoes.has(m.id) && !this.heardEchoes.has(m.id);
          break;
        case 'npc':
          visible = !this.absentNpcs.has(m.id);
          break;
        case 'poi':
          visible = true;
          break;
        case 'minigame':
          visible = !this.solvedMinigames.has(m.id);
          break;
        case 'prop':
          visible = !this.lootedProps.has(m.id);
          break;
      }
      m.obj.visible = visible;
      if (!visible) continue;
      if (m.kind === 'artifact') {
        m.obj.rotation.y = t * m.spin + m.phase;
        m.obj.position.y = m.baseY + Math.sin(t * 1.9 + m.phase) * 0.07;
      } else if (m.kind === 'echo') {
        m.obj.rotation.y = -t * m.spin + m.phase;
        const k = 1 + Math.sin(t * 3.1 + m.phase) * 0.09;
        m.obj.scale.setScalar(k);
      } else if (m.kind === 'poi') {
        m.obj.position.y = m.baseY + Math.sin(t * 1.4 + m.phase) * 0.045;
      } else if (m.kind === 'prop') {
        m.obj.rotation.y = t * m.spin + m.phase;
        m.obj.scale.setScalar(1 + Math.sin(t * 2.6 + m.phase) * 0.18);
      } else if (m.kind === 'minigame') {
        m.obj.rotation.y = t * m.spin + m.phase;
        m.obj.position.y = m.baseY + Math.sin(t * 2.4 + m.phase) * 0.06;
        const k = 1 + Math.sin(t * 3.4 + m.phase) * 0.06;
        m.obj.scale.setScalar(k);
      }
    }

    // złote znaczniki w skupisku: świeci tylko ten najbliżej gracza
    const gold = rt.markers
      .filter((m) => m.obj.visible && (m.kind === 'artifact' || m.kind === 'poi' || m.kind === 'prop'))
      .sort((a, b) => Math.hypot(a.x - this.playerX, a.z - this.playerZ) - Math.hypot(b.x - this.playerX, b.z - this.playerZ));
    for (let i = 1; i < gold.length; i++) {
      const m = gold[i];
      for (let j = 0; j < i; j++) {
        if (gold[j].obj.visible && Math.hypot(gold[j].x - m.x, gold[j].z - m.z) < 3.2) {
          m.obj.visible = false;
          break;
        }
      }
    }

    // pierścień sonaru na posadzce
    if (this.pulseActive) {
      const k = clamp(this.pulseTime / SONAR_DURATION, 0, 1);
      const r = Math.max(0.5, this.pulseRadius);
      rt.sonarRing.scale.set(r, r, 1);
      rt.sonarMat.opacity = Math.min(1, 0.72 * Math.pow(1 - k, 1.25) * (1 + 0.35 * this.nightFactor));
      rt.sonarRing.visible = true;
    } else {
      rt.sonarRing.visible = false;
    }

    // migotanie latarni gracza
    const halogen = this.ownedSupplies.has('supply_flashlight');
    const baseReach = (rt.avatarLight.userData.baseDistance ??= rt.avatarLight.distance) as number;
    rt.avatarLight.distance = baseReach * (halogen ? 1.7 : 1);
    // w wagoniku mosiężna lampa jest o krok od latarni gracza: pełne światło robiło z niej białą kulę
    const inCart = this.currentInterior === 'kopalnia_s47' && this.minecarts?.isBoarded ? 0.1 : 1;
    rt.avatarLight.intensity = inCart * (rt.handle.lantern ?? 1) * (halogen ? 2 : 1) * (this.firstPersonActive ? 22 : 12) * (1 + 0.3 * this.nightFactor) * (0.88 + 0.07 * Math.sin(t * 9.7) + 0.05 * Math.sin(t * 21.3 + 1.1));
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  Wejście / kamera / ruch
  // ═══════════════════════════════════════════════════════════════════════════

  private readMoveInput(): { x: number; z: number } {
    const k = this.keys;
    let f = 0;
    let r = 0;
    if (k.has('KeyW')) f += 1;
    if (k.has('KeyS')) f -= 1;
    if (k.has('KeyD')) r += 1;
    if (k.has('KeyA')) r -= 1;
    f -= this.padMoveY;
    r += this.padMoveX;
    if (f === 0 && r === 0) {
      this.moveOut.x = 0;
      this.moveOut.z = 0;
      return this.moveOut;
    }
    const sinY = Math.sin(this.camYaw);
    const cosY = Math.cos(this.camYaw);
    // przód = od kamery w stronę gracza: (-sin, -cos); prawo: (cos, -sin)
    let dx = -sinY * f + cosY * r;
    let dz = -cosY * f - sinY * r;
    // długość > 1 (dwa klawisze) przycinamy; wychylenie gałki zachowuje analogową prędkość
    const len = Math.max(1, Math.hypot(dx, dz));
    dx /= len;
    dz /= len;
    this.moveOut.x = dx;
    this.moveOut.z = dz;
    return this.moveOut;
  }

  private placePlayerExterior(x: number, z: number, snapCamera: boolean): void {
    const rawX = Number.isFinite(x) ? x : PLAYER_SPAWN.x;
    const rawZ = Number.isFinite(z) ? z : PLAYER_SPAWN.z;
    let nx = clamp(rawX, -CAPITAL_WORLD_HALF + WORLD_MARGIN, CAPITAL_WORLD_HALF - WORLD_MARGIN);
    let nz = clamp(rawZ, -CAPITAL_WORLD_HALF + WORLD_MARGIN, CAPITAL_WORLD_HALF - WORLD_MARGIN);
    // miejsce zajęte (stary zapis, auto na drodze): najbliższy wolny i suchy punkt po spirali
    const deckY = this.explorationMode || this.waterLevelValue <= 2 ? this.rail.walkableY(nx, nz) : null;
    const onPier = nx < SEA_ZONE_X && pierDeck(nx, nz) !== null && seaDepth(nx, nz) > 0;
    const mask = onPier || (deckY !== null && deckY > getTerrainHeight(nx, nz) + 0.4) ? DECK : GROUND;
    const free = (px: number, pz: number): boolean => !this.pushDynamic(px, pz, PLAYER_RADIUS_OUTSIDE, mask).hit;
    const dry = (px: number, pz: number): boolean => this.currentWaterHeight - getTerrainHeight(px, pz) <= this.wadeDepth && free(px, pz);
    if (this.collision.overlaps(nx, nz, PLAYER_RADIUS_OUTSIDE, mask) || !free(nx, nz)) {
      if (!this.collision.findFree(nx, nz, PLAYER_RADIUS_OUTSIDE, mask, dry)) {
        if (!this.collision.findFree(nx, nz, PLAYER_RADIUS_OUTSIDE, mask, free)) {
          this.collision.findFree(nx, nz, PLAYER_RADIUS_OUTSIDE, mask, free, 160);
        }
      }
      nx = this.collision.out.x;
      nz = this.collision.out.z;
    }
    this.beginArrival(nx, nz);
    this.playerX = nx;
    this.playerZ = nz;
    const deck = this.explorationMode || this.waterLevelValue <= 2 ? this.rail.walkableY(nx, nz) : null;
    this.playerY = deck === null ? getTerrainHeight(nx, nz) : Math.max(deck, getTerrainHeight(nx, nz));
    const pier = nx < SEA_ZONE_X ? pierDeck(nx, nz) : null;
    if (pier !== null) this.playerY = Math.max(this.playerY, pier);
    this.velX = 0;
    this.velZ = 0;
    this.stepDistance = 0;
    this.exterior.playerGroup.position.set(this.playerX, this.playerY, this.playerZ);
    this.exterior.playerGroup.rotation.y = this.playerHeading;
    if (snapCamera) {
      this.camDistTarget = OUTSIDE_CAM_DISTANCE;
      this.camDist = OUTSIDE_CAM_DISTANCE;
      this.snapCamera();
    }
  }

  private updateRegion(region: RegionId): void {
    if (region !== this.currentRegion) {
      this.currentRegion = region;
      this.callbacks.onRegionChange(region);
    }
  }

  private snapCamera(): void {
    const inside = this.currentInterior !== null;
    const ty = this.playerY + (inside ? INSIDE_TARGET_HEIGHT : 1.75);
    this.camTarget.set(this.playerX, ty, this.playerZ);
    this.camDist = this.camDistTarget;
    this.updateCamera(0, true);
  }

  /** Pochylenie kamery od myszy / touchpada / gałki (dodatnie = „w dół” na ekranie). */
  private tiltCamera(delta: number): void {
    // W FPP camPitch > 0 oznacza patrzenie w górę, w TPP — kamerę wyżej (patrzącą w dół).
    this.camPitch = this.firstPersonActive
      ? clamp(this.camPitch - delta, -FPP_PITCH_LIMIT, FPP_PITCH_LIMIT)
      : clamp(this.camPitch + delta, TPP_PITCH_MIN, 1.15);
  }

  /** Strzałki obracają kamerę (TPP, FPP i wokół pojazdów); góra/dół respektuje invertY. */
  private rotateCameraByArrows(dt: number): void {
    const k = this.keys;
    const yaw = (k.has('ArrowLeft') ? 1 : 0) - (k.has('ArrowRight') ? 1 : 0);
    const pitch = (k.has('ArrowDown') ? 1 : 0) - (k.has('ArrowUp') ? 1 : 0);
    if (yaw === 0 && pitch === 0) return;
    if (yaw !== 0) this.camYaw = wrapAngle(this.camYaw + yaw * ARROW_YAW_SPEED * this.mouseSensitivity * dt);
    if (pitch !== 0) this.tiltCamera((this.invertY ? -pitch : pitch) * ARROW_PITCH_SPEED * this.mouseSensitivity * dt);
    this.lastManualCamTime = this.elapsed;
  }

  private updateFirstPersonCamera(): void {
    const bobScale = this.reduceCameraShake ? 0 : this.fppBobAmp;
    const eyeY = this.playerY + FPP_EYE_HEIGHT + Math.sin(this.fppBobPhase) * FPP_BOB_HEIGHT * bobScale;
    const cp = Math.cos(this.camPitch);
    this.camera.position.set(this.playerX, eyeY, this.playerZ);
    this.camera.lookAt(
      this.playerX - Math.sin(this.camYaw) * cp,
      eyeY + Math.sin(this.camPitch),
      this.playerZ - Math.cos(this.camYaw) * cp,
    );
  }

  private applyCameraShake(dt: number, snap: boolean): void {
    if (this.shakeTime <= 0 || snap) return;
    this.shakeTime = Math.max(0, this.shakeTime - dt);
    const k = this.shakeTime / this.shakeDuration;
    const a = this.shakeAmplitude * k * k * (this.reduceCameraShake ? 0.2 : 1);
    const t = this.elapsed;
    this.camera.position.x += Math.sin(t * 47) * a;
    this.camera.position.y += Math.sin(t * 61 + 1.3) * a * 0.7;
    this.camera.position.z += Math.sin(t * 53 + 2.1) * a;
  }

  private updateCamera(dt: number, snap: boolean): void {
    if (this.cinematicActive) return;
    if (this.plane.flying) {
      this.plane.updateCamera(this.camera, dt);
      return;
    }
    if (this.contemplationActive) {
      this.contemplationElapsed += dt;
      const inside = this.currentInterior !== null;
      const baseY = this.playerY + (inside ? 1.55 : 1.85);
      const orbitDist = inside ? 3.2 : 9.5;
      const angle = this.camYaw + this.contemplationElapsed * 0.14;
      const cx = this.playerX + Math.sin(angle) * orbitDist;
      const cz = this.playerZ + Math.cos(angle) * orbitDist;
      const cy = inside ? Math.min(this.playerY + (this.currentDef?.height ?? 4) - 0.6, baseY + 0.45) : Math.max(getTerrainHeight(cx, cz) + 1.4, baseY + 1.8 + Math.sin(this.contemplationElapsed * 0.35) * 0.45);
      const kC = 1 - Math.exp(-dt * 2.2);
      this.camera.position.x += (cx - this.camera.position.x) * kC;
      this.camera.position.y += (cy - this.camera.position.y) * kC;
      this.camera.position.z += (cz - this.camera.position.z) * kC;
      this.camera.lookAt(this.playerX, this.playerY + (inside ? 1.35 : 1.55), this.playerZ);
      return;
    }
    if (this.firstPersonActive) {
      this.updateFirstPersonCamera();
      this.applyCameraShake(dt, snap);
      return;
    }
    const inside = this.currentInterior !== null;
    // w skoku kamera leci razem z autem
    const lift = this.taxiBoarded ? Math.max(0, this.taxiY - this.playerY) * 0.75 : 0;
    const targetY = this.playerY + (inside ? 0 : lift) + (inside ? INSIDE_TARGET_HEIGHT : 1.75);
    // za autem kamera spóźnia się odrobinę bardziej
    const kT = snap ? 1 : 1 - Math.exp(-dt * (this.taxiBoarded && !this.reduceCameraShake ? 11 : 16));
    this.camTarget.x += (this.playerX - this.camTarget.x) * kT;
    this.camTarget.y += (targetY - this.camTarget.y) * kT;
    this.camTarget.z += (this.playerZ - this.camTarget.z) * kT;

    const kD = snap ? 1 : 1 - Math.exp(-dt * 11);
    this.camDist += (this.camDistTarget - this.camDist) * kD;

    // za kierownicą kamera pochyla się razem ze stokiem, więc pod górę widać drogę, a nie samo niebo
    const pitch = this.taxiBoarded ? clamp(this.camPitch - (this.camPitch > 0 ? this.carCamTilt : 0), TPP_PITCH_MIN, 1.3) : this.camPitch;
    const cp = Math.cos(pitch);
    const sp = Math.sin(pitch);
    const dirX = Math.sin(this.camYaw);
    const dirZ = Math.cos(this.camYaw);
    const dist = this.camDist + (this.taxiBoarded ? this.carZoom : 0);
    this.updateDriveFov(dt);
    let cx = this.camTarget.x + dirX * cp * dist;
    let cy = this.camTarget.y + sp * dist;
    let cz = this.camTarget.z + dirZ * cp * dist;

    if (inside && this.currentDef) {
      const def = this.currentDef;
      const rt = this.currentInterior ? this.interiors.get(this.currentInterior) : undefined;
      const bnd = rt?.bounds ?? {
        minX: -(def.width / 2 - 0.4),
        maxX: def.width / 2 - 0.4,
        minZ: -(def.depth / 2 - 0.4),
        maxZ: def.depth / 2 - 0.4,
      };
      const mine = def.id === 'kopalnia_s47';
      const floor = this.playerY;
      const ceil = mine ? mineCeiling(this.playerX, this.playerZ) - 0.5 : Math.max(0.7, def.height - 0.35);
      const tx0 = clamp(this.camTarget.x, bnd.minX, bnd.maxX);
      const tz0 = clamp(this.camTarget.z, bnd.minZ, bnd.maxZ);
      const horizFull = cp * dist;
      const vertFull = sp * dist;
      let maxH = Infinity;
      if (Math.abs(dirX) > 1e-4) maxH = Math.min(maxH, Math.max(0, ((dirX > 0 ? bnd.maxX : bnd.minX) - tx0) / dirX));
      if (Math.abs(dirZ) > 1e-4) maxH = Math.min(maxH, Math.max(0, ((dirZ > 0 ? bnd.maxZ : bnd.minZ) - tz0) / dirZ));
      const h = Math.max(0, Math.min(horizFull, maxH));
      const total = Math.hypot(horizFull, vertFull);
      const maxV = Math.max(0.25, ceil - this.camTarget.y);
      const v = vertFull < 0 ? vertFull : Math.min(maxV, Math.max(vertFull, Math.sqrt(Math.max(0, total * total - h * h))));
      cx = clamp(tx0 + dirX * h, bnd.minX, bnd.maxX);
      cz = clamp(tz0 + dirZ * h, bnd.minZ, bnd.maxZ);
      cy = clamp(this.camTarget.y + v, floor + 0.35, ceil);
      if (mine) {
        const p = mineCameraClamp(cx, cz, this.playerX, this.playerZ);
        cx = p.x;
        cz = p.z;
        cy = clamp(cy, mineGround(cx, cz, cy + 1) + 0.4, Math.max(floor + 0.8, mineCeiling(cx, cz) - 0.5));
      }
    } else {
      // stok za plecami: kamera wspina się po nim, a gdy musiałaby patrzeć niemal pionowo — podjeżdża bliżej
      let near = 1;
      for (; near > 0.35; near -= 0.13) if (this.cameraRise(dirX * cp * dist * near, dirZ * cp * dist * near) <= cp * dist * near * 1.5) break;
      this.camNear = snap ? near : damp(this.camNear, near, near < this.camNear ? 14 : 4, dt);
      if (this.camNear < 0.995) {
        cx = this.camTarget.x + dirX * cp * dist * this.camNear;
        cy = this.camTarget.y + sp * dist * this.camNear;
        cz = this.camTarget.z + dirZ * cp * dist * this.camNear;
      }
      const ground = this.camTarget.y + this.cameraRise(cx - this.camTarget.x, cz - this.camTarget.z);
      const water = this.waterAt(cx, cz) + 0.35;
      cy = this.flyMode ? Math.max(cy, ground) : Math.max(cy, ground, water);
    }

    this.camera.position.set(cx, cy, cz);
    // dociśnięta do ściany kamera celuje przed gracza, żeby widać było pokój, a nie samą podłogę
    const squeeze = inside ? Math.max(0, cp * dist - Math.hypot(cx - this.camTarget.x, cz - this.camTarget.z)) * 0.35 : 0;
    // patrzenie w górę: kamera nie zejdzie pod grunt, więc od poziomu obraca się sama, zamiast celować w gracza
    if (pitch < 0) this.camera.lookAt(cx - dirX * cp, cy - sp, cz - dirZ * cp);
    else this.camera.lookAt(this.camTarget.x - dirX * squeeze, this.camTarget.y, this.camTarget.z - dirZ * squeeze);
    this.applyCameraShake(dt, snap);
  }

  /** O ile nad celem musi być kamera odsunięta o (dx, dz), żeby grunt nie zasłaniał gracza i nie wszedł w kadr. */
  private cameraRise(dx: number, dz: number): number {
    const { x, y, z } = this.camTarget;
    let rise = getTerrainHeight(x + dx, z + dz) + 0.7 - y;
    for (let t = 0.4; t < 0.9; t += 0.2) rise = Math.max(rise, (getTerrainHeight(x + dx * t, z + dz * t) + 0.25 - y) / t);
    return rise;
  }

  /** Przy dużej prędkości kadr lekko się rozszerza. Nie rusza pola widzenia, gdy steruje nim ktoś inny. */
  private updateDriveFov(dt: number): void {
    const to = this.taxiBoarded && !this.reduceCameraShake ? 9 * THREE.MathUtils.smoothstep(Math.abs(this.car.u), 12, 42) : 0;
    if (to === 0 && this.carFov === 0) return;
    if (Math.abs(this.camera.fov - this.baseFov - this.carFov) > 0.01) {
      this.carFov = 0;
      return;
    }
    this.carFov = damp(this.carFov, to, 2.2, dt);
    if (to === 0 && this.carFov < 0.02) this.carFov = 0;
    this.camera.fov = this.baseFov + this.carFov;
    this.camera.updateProjectionMatrix();
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  Sonar
  // ═══════════════════════════════════════════════════════════════════════════

  private revealInPulse(ox: number, oz: number, radius: number): void {
    const ctx = this.currentInterior; // null = zewnątrz
    const wl = this.waterLevelValue;
    for (const a of this.data.artifacts) {
      if (!a.hiddenUntilSonar || this.collected.has(a.id) || this.revealedHidden.has(a.id)) continue;
      if ((a.interiorId ?? null) !== ctx) continue;
      if (!this.explorationMode && a.accessibleAtWater < wl) continue;
      const dx = a.x - ox;
      const dz = a.z - oz;
      if (dx * dx + dz * dz <= radius * radius) this.revealedHidden.add(a.id);
    }
    for (const e of this.data.echoes) {
      if (this.heardEchoes.has(e.id) || this.revealedEchoes.has(e.id)) continue;
      if ((e.interiorId ?? null) !== ctx) continue;
      if (!this.explorationMode && e.accessibleAtWater < wl) continue;
      const dx = e.x - ox;
      const dz = e.z - oz;
      if (dx * dx + dz * dz <= radius * radius) this.revealedEchoes.add(e.id);
    }
  }

  private computeSonarSignal(): SonarSignal {
    const inside = this.currentInterior !== null;
    const ctx = this.currentInterior;
    const wl = this.waterLevelValue;
    let bestDist = Number.POSITIVE_INFINITY;
    let bestFreq = 196;
    let bestX = 0;
    let bestZ = 0;

    for (const a of this.data.artifacts) {
      // wzmacniacz sonaru namierza też zwykłe, jeszcze niezebrane artefakty
      if (a.hiddenUntilSonar ? this.revealedHidden.has(a.id) : !this.ownedGear.has('wzmacniacz_sonaru')) continue;
      if (this.collected.has(a.id)) continue;
      if ((a.interiorId ?? null) !== ctx) continue;
      if (!this.explorationMode && a.accessibleAtWater < wl) continue;
      const d = Math.hypot(a.x - this.playerX, a.z - this.playerZ);
      if (d < bestDist) {
        bestDist = d;
        bestFreq = hiddenArtifactFreq(a.id);
        bestX = a.x;
        bestZ = a.z;
      }
    }
    for (const e of this.data.echoes) {
      if (this.heardEchoes.has(e.id)) continue;
      if ((e.interiorId ?? null) !== ctx) continue;
      if (!this.explorationMode && e.accessibleAtWater < wl) continue;
      const d = Math.hypot(e.x - this.playerX, e.z - this.playerZ);
      if (d < bestDist) {
        bestDist = d;
        bestFreq = Number.isFinite(e.frequencyHz) && e.frequencyHz > 0 ? e.frequencyHz : 220;
        bestX = e.x;
        bestZ = e.z;
      }
    }

    const pulseAge = this.pulseActive ? this.pulseTime : Number.POSITIVE_INFINITY;
    if (!Number.isFinite(bestDist)) {
      return { strength: 0, frequencyHz: 196, bearingRad: 0, nearestDist: Number.POSITIVE_INFINITY, pulseAge };
    }
    const maxRange = (inside ? SONAR_RADIUS_INSIDE : SONAR_RADIUS_OUTSIDE) * this.sonarRangeMult();
    const prox = clamp(1 - bestDist / maxRange, 0, 1);
    let strength = Math.pow(prox, 0.85) * 0.85;
    if (this.pulseActive) {
      const env = 1 - clamp(this.pulseTime / SONAR_DURATION, 0, 1);
      strength += env * 0.25 * (0.35 + 0.65 * prox);
    }
    return {
      strength: clamp(strength, 0, 1),
      frequencyHz: bestFreq,
      bearingRad: Math.atan2(bestZ - this.playerZ, bestX - this.playerX),
      nearestDist: bestDist,
      pulseAge,
    };
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  Wykrywanie interakcji
  // ═══════════════════════════════════════════════════════════════════════════

  private computeActiveTarget(reuse: InteractableTarget | null): InteractableTarget | null {
    const cand: TargetCandidate | null = this.currentInterior ? this.findInteriorCandidate() : this.findExteriorCandidate();
    if (!cand) return null;
    if (
      reuse &&
      reuse.kind === cand.kind &&
      reuse.id === cand.id &&
      reuse.label === cand.label &&
      reuse.role === cand.role &&
      reuse.sublabel === cand.sublabel &&
      (cand.kind === 'ambient_npc' || (reuse.x === cand.x && reuse.z === cand.z))
    ) {
      reuse.x = cand.x;
      reuse.z = cand.z;
      reuse.distance = cand.dist;
      return reuse;
    }
    return { kind: cand.kind, id: cand.id, label: cand.label, sublabel: cand.sublabel, role: cand.role, x: cand.x, z: cand.z, distance: cand.dist };
  }

  private findExteriorCandidate(): TargetCandidate | null {
    const px = this.playerX;
    const pz = this.playerZ;
    const wl = this.waterLevelValue;
    let bd = INTERACT_RADIUS_OUTSIDE;
    let best: TargetCandidate | null = null;

    // Płynąc łodzią: wyławianie skrzyń w promieniu 12 u lub zejście na brzeg (gdy w zasięgu jest suchy grunt)
    if (this.boatBoarded) {
      this.updateShoreCache(0);
      const salvage = this.findBoatSalvageCandidate();
      if (salvage) return salvage;
      if (!this.shorePoint) return null;
      return { kind: 'boat_disembark', id: 'jozef_boat', label: 'Wysiądź na brzeg', sublabel: 'Łódź przewoźnika Józefa', x: this.boatX, z: this.boatZ, dist: 0 };
    }

    if (this.taxiBoarded) {
      const vDef = VEHICLES[this.activeVehicle];
      const sublabel = Math.abs(this.taxiSpeed) < TAXI_EXIT_SPEED
        ? (vDef.canDoTaxi ? '[G] kurs TAXI · [Y] kurier · [H] klakson · [L] światła' : '[Y] kurier · [H] klakson · [L] światła · [U] Garaż')
        : 'Zwolnij, żeby wysiąść';
      return { kind: 'taxi_disembark', id: 'fiat_125p_taxi', label: `Wysiądź (${vDef.name})`, sublabel, x: px, z: pz, dist: 0 };
    }

    if (this.massifRide !== null) return null;
    if (!this.flyMode && !this.taxiBoarded && inMassif(px, pz)) {
      const spot = this.exterior.massif.candidate(px, pz, this.elapsed);
      if (spot) return { kind: 'resort', ...spot };
    }

    if (px < SEA_ZONE_X && !this.flyMode) {
      const spot = this.resortLife.candidate(px, pz, this.seaCraft);
      if (spot) return { kind: 'resort', ...spot };
    }

    const taxiDist = Math.hypot(this.taxiX - px, this.taxiZ - pz);
    if (taxiDist < TAXI_BOARD_RADIUS) {
      const vDef = VEHICLES[this.activeVehicle];
      bd = taxiDist;
      best = {
        kind: 'taxi_board',
        id: 'fiat_125p_taxi',
        label: vDef.name,
        sublabel: vDef.canDoTaxi ? 'Wsiądź · kursy TAXI, kurier i radio PRL' : 'Wsiądź · kurier [Y], rajd i radio PRL',
        x: this.taxiX,
        z: this.taxiZ,
        dist: taxiDist,
      };
    }

    // Stacja CPN (224.5, -277.8) — Etylina 94 (+15% Vmax na 3 min)
    const cpnDist = Math.hypot(CPN_SPOT.x - px, CPN_SPOT.z - pz);
    if (cpnDist < 8.5 && (!best || cpnDist < bd)) {
      bd = cpnDist;
      best = {
        kind: 'cpn_fuel',
        id: 'cpn_etylina',
        label: `Stacja CPN · Etylina 94 (${CPN_SPOT.fuelCostZloty} zł)`,
        sublabel: 'Zatankuj: +15% prędkości pojazdu na 3 min',
        x: CPN_SPOT.x,
        z: CPN_SPOT.z,
        dist: cpnDist,
      };
    }

    // Garaż nr 4 / Kryjówka (220.2, -214)
    const garageDist = Math.hypot(SAFEHOUSE_SPOT.x - px, SAFEHOUSE_SPOT.z - pz);
    if (garageDist < 8.5 && (!best || garageDist < bd)) {
      bd = garageDist;
      best = {
        kind: 'safehouse_garage',
        id: 'garaz_nr_4',
        label: this.ownsSafehouse ? 'Garaż nr 4 · Kryjówka (Odpoczynek)' : 'Garaż nr 4 · Kryjówka (15 000 zł)',
        sublabel: this.ownsSafehouse ? 'Pełne HP, +6 godz. i otwarcie Garażu PRL' : 'Kup własną kryjówkę z darmowym odpoczynkiem',
        x: SAFEHOUSE_SPOT.x,
        z: SAFEHOUSE_SPOT.z,
        dist: garageDist,
      };
    }

    if (this.handcarBoarded) {
      return { kind: 'handcar_disembark', id: 'drezyna_47', label: 'Zejdź z drezyny', sublabel: 'W/S pompuj i hamuj', x: px, z: pz, dist: 0 };
    }

    if (this.explorationMode || wl <= 2) {
      this.rail.sample(this.handcarS, this.railSample);
      const d = Math.hypot(this.railSample.x - px, this.railSample.z - pz);
      if (d < HANDCAR_BOARD_RADIUS) {
        bd = d;
        best = { kind: 'handcar_board', id: 'drezyna_47', label: 'Wsiądź na drezynę kolejową', sublabel: 'Drezyna nr 47 · W/S pompuj', x: this.railSample.x, z: this.railSample.z, dist: d };
      }
    }

    // Łódź Józefa przy pomoście (lub tam, gdzie ją zostawiono) — wsiadanie pieszo
    if (wl > 0) {
      const d = Math.hypot(this.boatX - px, this.boatZ - pz);
      if (d < BOAT_BOARD_RADIUS && (!best || d < bd)) {
        bd = d;
        best = {
          kind: 'boat_board',
          id: 'jozef_boat',
          label: 'Wsiądź do łodzi Józefa',
          sublabel: 'Łódź przewoźnika · W/S gaz, A/D skręt',
          x: this.boatX,
          z: this.boatZ,
          dist: d,
        };
      }
    }

    for (const a of this.data.artifacts) {
      if (a.interiorId) continue;
      if (this.collected.has(a.id) || (!this.explorationMode && a.accessibleAtWater < wl)) continue;
      if (a.hiddenUntilSonar && !this.revealedHidden.has(a.id)) continue;
      const d = Math.hypot(a.x - px, a.z - pz);
      if (d < INTERACT_RADIUS_OUTSIDE && d * CLUE_PULL < bd) {
        bd = d * CLUE_PULL;
        best = { kind: 'artifact', id: a.id, label: a.title, sublabel: a.year ? `Artefakt · ${a.year}` : 'Artefakt', x: a.x, z: a.z, dist: d };
      }
    }
    for (const e of this.data.echoes) {
      if (e.interiorId) continue;
      if (this.heardEchoes.has(e.id) || !this.revealedEchoes.has(e.id) || (!this.explorationMode && e.accessibleAtWater < wl)) continue;
      const d = Math.hypot(e.x - px, e.z - pz);
      if (d < INTERACT_RADIUS_OUTSIDE && d * CLUE_PULL < bd) {
        bd = d * CLUE_PULL;
        best = { kind: 'echo', id: e.id, label: `Echo: ${e.title}`, sublabel: `${e.speaker} · ${e.year}`, x: e.x, z: e.z, dist: d };
      }
    }
    for (const c of MASSIF_CACHES) {
      if (c.requires && !c.requires.every((id) => this.lootedProps.has(id))) continue;
      const d = Math.hypot(c.x - px, c.z - pz);
      if (d < bd) {
        bd = d;
        best = { kind: 'interior_prop', id: c.id, label: c.label, sublabel: this.lootedProps.has(c.id) ? 'Już przeszukane' : 'Skrzynka z solą', x: c.x, z: c.z, dist: d };
      }
    }
    for (const c of WILD_CACHES) {
      const d = Math.hypot(c.x - px, c.z - pz);
      if (d < bd) {
        bd = d;
        best = { kind: 'interior_prop', id: c.id, label: c.label, sublabel: this.lootedProps.has(c.id) ? 'Już przeszukane' : 'Skrzynka z solą', x: c.x, z: c.z, dist: d };
      }
    }
    for (const p of this.data.pois) {
      if (p.interiorId || (!this.explorationMode && p.accessibleAtWater < wl)) continue;
      const d = Math.hypot(p.x - px, p.z - pz);
      if (d < bd) {
        bd = d;
        best = { kind: 'poi', id: p.id, label: p.title, sublabel: POI_SUBLABEL[p.category] ?? 'Miejsce', x: p.x, z: p.z, dist: d };
      }
    }
    for (const n of this.data.npcs) {
      if (this.absentNpcs.has(n.id) || n.interiorId || (!this.explorationMode && n.accessibleAtWater < wl)) continue;
      const d = Math.hypot(n.x - px, n.z - pz);
      if (d < bd) {
        bd = d;
        best = { kind: 'npc', id: n.id, label: n.name, sublabel: this.npcSublabel(n), x: n.x, z: n.z, dist: d };
      }
    }
    for (const s of this.data.sluices) {
      if (this.activatedSluices.has(s.id)) continue;
      // śluzy leżą w regionach; gdy region jest jeszcze pod wodą (requiredWaterLevel < wl) — niedostępne
      if (!this.explorationMode && (REGION_DEFS[s.region]?.requiredWaterLevel ?? 3) < wl) continue;
      const d = Math.hypot(s.x - px, s.z - pz);
      if (d < bd) {
        bd = d;
        best = { kind: 'sluice', id: s.id, label: s.title, sublabel: 'Śluza', x: s.x, z: s.z, dist: d };
      }
    }
    for (const mg of this.data.minigames ?? []) {
      if (mg.interiorId) continue;
      if (this.solvedMinigames.has(mg.id) || (!this.explorationMode && mg.accessibleAtWater < wl)) continue;
      const d = Math.hypot(mg.x - px, mg.z - pz);
      if (d < bd) {
        bd = d;
        best = { kind: 'minigame', id: mg.id, label: `Użyj: ${mg.title}`, sublabel: mg.subtitle, x: mg.x, z: mg.z, dist: d };
      }
    }
    const interiors = Object.values(this.data.interiors);
    for (const def of interiors) {
      if (!def || (!this.explorationMode && def.accessibleAtWater < wl)) continue;
      const d = Math.hypot(def.exteriorX - px, def.exteriorZ - pz);
      if (d < INTERACT_RADIUS_OUTSIDE && d * DOOR_PULL < bd) {
        bd = d * DOOR_PULL;
        best = { kind: 'door_enter', id: def.id, label: `Wejdź: ${def.name}`, sublabel: def.subtitle, x: def.exteriorX, z: def.exteriorZ, dist: d };
      }
    }
    if (this.explorationMode || wl === 0) {
      const d = Math.hypot(MONOLITH_POS.x - px, MONOLITH_POS.z - pz);
      if (d < bd && d < MONOLITH_RADIUS) {
        bd = d;
        best = { kind: 'monolith', id: 'monolith', label: 'Monolit Paktu', sublabel: 'Dno rzeki · próg Paktu', x: MONOLITH_POS.x, z: MONOLITH_POS.z, dist: d };
      }
    }
    for (const spot of CONTEMPLATION_SPOTS) {
      if (spot.interiorId || (!this.explorationMode && spot.accessibleAtWater < wl)) continue;
      const d = Math.hypot(spot.x - px, spot.z - pz);
      if (d < bd) {
        bd = d;
        best = { kind: 'contemplation', id: spot.id, label: `Zatrzymaj się i pomyśl: ${spot.title}`, sublabel: 'Chwila zadumy · podsumowanie śledztwa', x: spot.x, z: spot.z, dist: d };
      }
    }
    const air = this.plane.candidate(px, pz);
    if (air) return air;
    // Punkty usługowe i zarobkowe w Stolicy Solnogród + Pola Rolne + Opuszczone garaże
    for (const sp of CAPITAL_SERVICE_SPOTS) {
      const d = Math.hypot(sp.x - px, sp.z - pz);
      if (d < 8.5 && (!best || d < bd)) {
        bd = d;
        const sub =
          sp.kind === 'farm_hq' ? 'Załóż firmę rolniczą, zatrudniaj ludzi i maszyny [F4]'
            : sp.kind === 'salt_exchange' ? 'Sprzedaj kryształy soli po kursie dnia [F4]'
              : sp.kind === 'workshop' ? 'Renowacja klasyków i handel'
                : sp.kind === 'press_office' ? 'Zlecenia fotograficzne Zenit-E'
                  : sp.kind === 'cargo_depot' ? 'Przewozy solanki i kursy VIP'
                    : sp.kind === 'garage_find' ? 'Odkryj porzucone kultowe auto!'
                      : sp.kind === 'cpn' ? 'Tankowanie i dopalacz paliwa'
                        : 'Sklep i zaopatrzenie';
        best = { kind: 'capital_service', id: sp.id, label: sp.name, sublabel: sub, role: sp.kind, x: sp.x, z: sp.z, dist: d };
      }
    }
    for (const sp of this.jobSpots) {
      if (sp.interiorId) continue;
      const d = Math.hypot(sp.x - px, sp.z - pz);
      if (d < sp.radius && (!best || d < bd)) {
        bd = d;
        best = { kind: 'capital_service', id: sp.id, label: sp.label, sublabel: sp.sublabel, x: sp.x, z: sp.z, dist: d };
      }
    }
    // Stacja Metra M-47 · Solnogród-Centrum (pętla łącząca Nowy Brzeg, Kopalnię S-47 i Solnogród)
    {
      const d = Math.hypot(6460 - px, -2490 - pz);
      if (d < 7.5 && (!best || d < bd)) {
        bd = d;
        best = {
          kind: 'poi',
          id: 'metro_cinematic_ride',
          label: 'Stacja Metra M-47 · Solnogród-Centrum',
          sublabel: 'Przejazd linią M-47 do Nowego Brzegu i Kopalni S-47',
          x: 6460,
          z: -2490,
          dist: d,
        };
      }
    }
    // Drzwi, artefakty i postacie fabularne mają pierwszeństwo przed przewodnikami i przechodniami.
    const guide = this.findGuideCandidate(px, pz);
    // rozmówca stojący tuż przy miejscu zadumy byłby inaczej nie do zagadnięcia
    if (guide && best && (best.kind === 'contemplation' || best.kind === 'poi') && guide.dist < best.dist) return guide;
    return best ?? guide ?? this.findAmbientCandidate(px, pz);
  }

  private findGuideCandidate(px: number, pz: number): TargetCandidate | null {
    const g = this.ambientLife.findNearestGuideNpc(px, pz, 5.2);
    if (!g) return null;
    return {
      kind: 'guide_npc',
      id: g.id,
      label: `${g.name} · ${g.role}`,
      sublabel: g.badge === 'SKLEP' ? 'Handel i informacje' : 'Informator',
      x: g.x,
      z: g.z,
      dist: Math.hypot(g.x - px, g.z - pz),
    };
  }

  private findAmbientCandidate(px: number, pz: number): TargetCandidate | null {
    const n = this.ambientLife.findNearestAmbientNpc(px, pz, 4.2);
    if (!n) return null;
    return { kind: 'ambient_npc', id: n.id, label: n.label, sublabel: 'Krótka rozmowa', role: n.role, x: n.x, z: n.z, dist: Math.hypot(n.x - px, n.z - pz) };
  }

  private findInteriorCandidate(): TargetCandidate | null {
    const def = this.currentDef;
    if (!def) return null;
    const px = this.playerX;
    const pz = this.playerZ;
    if (def.id === 'kopalnia_s47' && this.minecarts?.isBoarded) {
      const st = this.minecarts.getState();
      const swText =
        st?.switchDir === -1 ? '◀ LEWO' : st?.switchDir === 1 ? 'PRAWO ▶' : '▲ PROSTO';
      const brText =
        st && st.upcomingBranches.length > 0
          ? ` · Rozjazd: ${st.upcomingBranches.map((b) => `${b.dir === -1 ? '◀' : b.dir === 1 ? '▶' : '▲'} ${b.label}`).join(' | ')}`
          : '';
      const spd = st ? Math.round(Math.abs(st.speed) * 3.6) : 0;
      return {
        kind: 'minecart_disembark',
        id: 'minecart',
        label: `Wagonik · ${spd} km/h · ZWROTNICA: ${swText}`,
        sublabel: `[W/S] gaz · [A/D] zwrotnica · [R] zawróć 180° · [L] lampa · [E] wysiądź${brText}`,
        x: px,
        z: pz,
        dist: 0,
      };
    }
    const wl = this.waterLevelValue;
    let bd = INTERACT_RADIUS_INSIDE;
    let best: TargetCandidate | null = null;
    if (def.id === 'kopalnia_s47' && this.minecarts) {
      const cart = this.minecarts.findNearestCart(px, pz, 4.6);
      if (cart) {
        bd = cart.dist;
        best = {
          kind: 'minecart_board',
          id: cart.id,
          label: 'Wsiądź do wagonika kopalnianego',
          sublabel: 'Sieć torów Kopalni S-47 (61 km)',
          x: cart.x,
          z: cart.z,
          dist: cart.dist,
        };
      }
    }

    for (const a of this.data.artifacts) {
      if (a.interiorId !== def.id) continue;
      if (this.collected.has(a.id) || (!this.explorationMode && a.accessibleAtWater < wl)) continue;
      if (a.hiddenUntilSonar && !this.revealedHidden.has(a.id)) continue;
      const d = Math.hypot(a.x - px, a.z - pz);
      if (d < INTERACT_RADIUS_INSIDE && d * CLUE_PULL < bd) {
        bd = d * CLUE_PULL;
        best = { kind: 'artifact', id: a.id, label: a.title, sublabel: a.year ? `Artefakt · ${a.year}` : 'Artefakt', x: a.x, z: a.z, dist: d };
      }
    }
    for (const e of this.data.echoes) {
      if (e.interiorId !== def.id) continue;
      if (this.heardEchoes.has(e.id) || !this.revealedEchoes.has(e.id) || (!this.explorationMode && e.accessibleAtWater < wl)) continue;
      const d = Math.hypot(e.x - px, e.z - pz);
      if (d < INTERACT_RADIUS_INSIDE && d * CLUE_PULL < bd) {
        bd = d * CLUE_PULL;
        best = { kind: 'echo', id: e.id, label: `Echo: ${e.title}`, sublabel: `${e.speaker} · ${e.year}`, x: e.x, z: e.z, dist: d };
      }
    }
    for (const p of this.data.pois) {
      if (p.interiorId !== def.id || (!this.explorationMode && p.accessibleAtWater < wl)) continue;
      const d = Math.hypot(p.x - px, p.z - pz);
      if (d < bd) {
        bd = d;
        best = { kind: 'poi', id: p.id, label: p.title, sublabel: POI_SUBLABEL[p.category] ?? 'Miejsce', x: p.x, z: p.z, dist: d };
      }
    }
    for (const n of this.data.npcs) {
      if (this.absentNpcs.has(n.id) || n.interiorId !== def.id || (!this.explorationMode && n.accessibleAtWater < wl)) continue;
      const d = Math.hypot(n.x - px, n.z - pz);
      if (d < bd) {
        bd = d;
        best = { kind: 'npc', id: n.id, label: n.name, sublabel: this.npcSublabel(n), x: n.x, z: n.z, dist: d };
      }
    }
    for (const p of this.data.interiorProps ?? []) {
      if (p.interiorId !== def.id) continue;
      const d = Math.hypot(p.x - px, p.z - pz);
      if (d < bd) {
        bd = d;
        const sub = this.lootedProps.has(p.id) ? 'Już przeszukane' : p.kind === 'drawer' ? 'Przeszukaj' : p.kind === 'gramophone' ? 'Gramofon' : 'Przełącznik';
        best = { kind: 'interior_prop', id: p.id, label: p.label, sublabel: sub, x: p.x, z: p.z, dist: d };
      }
    }
    for (const mg of this.data.minigames ?? []) {
      if (mg.interiorId !== def.id) continue;
      if (this.solvedMinigames.has(mg.id) || (!this.explorationMode && mg.accessibleAtWater < wl)) continue;
      const d = Math.hypot(mg.x - px, mg.z - pz);
      if (d < 3.2 && (!best || d < bd)) {
        bd = d;
        best = { kind: 'minigame', id: mg.id, label: `Użyj: ${mg.title}`, sublabel: mg.subtitle, x: mg.x, z: mg.z, dist: d };
      }
    }
    for (const spot of CONTEMPLATION_SPOTS) {
      if (spot.interiorId !== def.id || (!this.explorationMode && spot.accessibleAtWater < wl)) continue;
      const d = Math.hypot(spot.x - px, spot.z - pz);
      if (d < bd) {
        bd = d;
        best = { kind: 'contemplation', id: spot.id, label: `Zatrzymaj się i pomyśl: ${spot.title}`, sublabel: 'Chwila zadumy · podsumowanie śledztwa', x: spot.x, z: spot.z, dist: d };
      }
    }
    for (const sp of this.jobSpots) {
      if (sp.interiorId !== def.id) continue;
      const d = Math.hypot(sp.x - px, sp.z - pz);
      if (d < sp.radius && d < bd) {
        bd = d;
        best = { kind: 'capital_service', id: sp.id, label: sp.label, sublabel: sp.sublabel, x: sp.x, z: sp.z, dist: d };
      }
    }
    {
      const d = Math.hypot(def.exitX - px, def.exitZ - pz);
      if (d < Math.min(bd, EXIT_RADIUS_INSIDE)) {
        bd = d;
        best = { kind: 'door_exit', id: def.id, label: 'Wyjdź na zewnątrz', sublabel: def.name, x: def.exitX, z: def.exitZ, dist: d };
      }
    }
    if (!best && def.id === 'podziemne_miasto' && pz >= 18 && pz <= 30 && px >= -22 && px <= 22) {
      best = {
        kind: 'poi',
        id: 'metro_cinematic_ride',
        label: 'Stacja Metra M-47 · Nowy Brzeg',
        sublabel: 'Przejazd linią M-47 (Kopalnia S-47 / Solnogród)',
        x: 0,
        z: 22,
        dist: Math.abs(pz - 22),
      };
    }
    if (!best && def.id === 'kopalnia_s47' && Math.hypot(px - 16, pz - 8) <= 6.5) {
      best = {
        kind: 'poi',
        id: 'metro_cinematic_ride',
        label: 'Stacja Metra M-47 · Kopalnia S-47',
        sublabel: 'Przejazd linią M-47 (Nowy Brzeg / Solnogród)',
        x: 16,
        z: 8,
        dist: Math.hypot(px - 16, pz - 8),
      };
    }
    return best;
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  Wnętrza: budowa z cache, markery
  // ═══════════════════════════════════════════════════════════════════════════

  private getOrBuildInterior(id: InteriorId): InteriorRuntime {
    const cached = this.interiors.get(id);
    if (cached) return cached;
    const def = this.data.interiors[id];
    if (!def) throw new Error(`GameEngine: brak definicji wnętrza „${id}”.`);

    const handle = buildInteriorScene(def);
    const root = new THREE.Group();
    root.name = `interior-root-${id}`;
    root.add(handle.group);
    // do handle.group, żeby rekwizyty weszły też w siatkę kolizji budowaną niżej
    this.jobDecorate?.(id, handle.group);
    if (id === 'kopalnia_s47') {
      this.minecarts = new MinecartSystem();
      root.add(this.minecarts.root);
    }

    const markers: MarkerRuntime[] = [];
    for (const a of this.data.artifacts) {
      if (a.interiorId === id) markers.push(this.makeArtifactMarker(root, a));
    }
    for (const e of this.data.echoes) {
      if (e.interiorId === id) markers.push(this.makeEchoMarker(root, e));
    }
    for (const p of this.data.pois) {
      if (p.interiorId === id) markers.push(this.makePoiMarker(root, p));
    }
    for (const n of this.data.npcs) {
      if (n.interiorId === id) markers.push(this.makeNpcMarker(root, n));
    }
    for (const mg of this.data.minigames ?? []) {
      if (mg.interiorId === id) markers.push(this.makeMinigameMarker(root, mg));
    }

    for (const p of this.data.interiorProps ?? []) {
      if (p.interiorId !== id) continue;
      const glint = new THREE.Group();
      glint.name = `marker-prop-${p.id}`;
      glint.add(new THREE.Mesh(new THREE.OctahedronGeometry(0.07, 0), basicGlow(0xffd489)));
      glint.add(new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), basicGlow(0xffb347, 0.12, true)));
      glint.position.set(p.x, 1.25, p.z);
      root.add(glint);
      markers.push({ kind: 'prop', id: p.id, x: p.x, z: p.z, obj: glint, baseY: 1.25, phase: hash01(p.id) * Math.PI * 2, spin: 1.3, hiddenUntilSonar: false });
    }

    for (const spot of CONTEMPLATION_SPOTS) {
      if (spot.interiorId !== id) continue;
      const g = new THREE.Group();
      g.name = `contemplation-${spot.id}`;
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.55, 0.03, 8, 24),
        basicGlow(0xf5d28b, 0.55, true),
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.06;
      g.add(ring);
      const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.12, 0), basicGlow(0xffe7b0, 0.85, true));
      orb.position.y = 1.05;
      g.add(orb);
      g.position.set(spot.x, id === 'kopalnia_s47' ? mineGround(spot.x, spot.z) : 0, spot.z);
      root.add(g);
    }

    if (id === 'kopalnia_s47') {
      for (const m of markers) {
        const g = mineGround(m.x, m.z);
        m.baseY += g;
        m.obj.position.y += g;
      }
    }

    const avatarPack = buildInteriorAvatar();
    avatarPack.group.position.set(def.spawnX, 0, def.spawnZ);
    avatarPack.light.userData.defaultPos = avatarPack.light.position.clone();
    avatarPack.light.userData.defaultDist = avatarPack.light.distance;
    root.add(avatarPack.group);

    // pierścień sonaru wnętrza
    const sonarMat = basicGlow(0xe0b860, 0, true);
    sonarMat.opacity = 0;
    sonarMat.side = THREE.DoubleSide;
    const sonarRing = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.0, 72), sonarMat);
    sonarRing.rotation.x = -Math.PI / 2;
    sonarRing.position.y = 0.07;
    sonarRing.visible = false;
    sonarRing.renderOrder = 4;
    root.add(sonarRing);

    root.visible = false;
    this.scene.add(root);

    // ręczne kolidery (bywają ruchome) plus kształty wprost z brył pokoju
    const grid = new CollisionWorld();
    grid.live = handle.colliders;
    addSceneShapes(new ShapeGenerator(grid, [{ mask: GROUND, lo: 0.3, hi: 1.6, level: 0, floor: () => 0 }], 0.2), handle.group);
    // postacie we wnętrzu stoją w znacznikach, nie w bryłach pokoju
    for (const n of this.data.npcs) {
      if (n.interiorId === id) grid.addCircle(n.x, n.z, 0.35, GROUND);
    }
    grid.prune();

    const handleBounds = (handle as { bounds?: { minX: number; maxX: number; minZ: number; maxZ: number } }).bounds;
    const defaultBx = Math.max(0.3, def.width / 2 - 0.8);
    const defaultBz = Math.max(0.3, def.depth / 2 - 0.8);
    const rt: InteriorRuntime = {
      def,
      handle,
      bounds: handleBounds ?? { minX: -defaultBx, maxX: defaultBx, minZ: -defaultBz, maxZ: defaultBz },
      grid,
      root,
      markers,
      avatar: avatarPack.group,
      avatarLight: avatarPack.light,
      avatarRig: avatarPack.rig,
      avatarStep: { phase: 0, speed: 0 },
      sonarRing,
      sonarMat,
    };
    this.syncInteriorAvatarForFpp(rt, def.firstPerson === true || this.interiorFppPreferred);
    this.interiors.set(id, rt);
    return rt;
  }

  private makeArtifactMarker(parent: THREE.Group, a: ArtifactDef): MarkerRuntime {
    const g = new THREE.Group();
    g.name = `marker-artifact-${a.id}`;

    const gemMat = basicGlow(0xffc46a);
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.2, 0), gemMat);
    gem.scale.set(0.85, 1.3, 0.85);
    g.add(gem);

    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.02, 8, 28), stdMat(0xb8933f, 0.35, 0.85));
    ring.rotation.x = Math.PI / 2;
    g.add(ring);

    const halo = new THREE.Mesh(new THREE.SphereGeometry(0.4, 14, 10), basicGlow(0xffb347, 0.14, true));
    g.add(halo);

    const baseY = 1.0;
    g.position.set(a.x, baseY, a.z);
    parent.add(g);
    return {
      kind: 'artifact',
      id: a.id,
      x: a.x,
      z: a.z,
      obj: g,
      baseY,
      phase: hash01(a.id) * Math.PI * 2,
      spin: 0.9,
      hiddenUntilSonar: !!a.hiddenUntilSonar,
    };
  }

  private makeEchoMarker(parent: THREE.Group, e: EchoDef): MarkerRuntime {
    const g = new THREE.Group();
    g.name = `marker-echo-${e.id}`;

    const core = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 10), basicGlow(0xb9d8a8, 0.9));
    g.add(core);

    const ringMat = basicGlow(0x9cc491, 0.72, true);
    ringMat.side = THREE.DoubleSide;
    const ring1 = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.018, 6, 30), ringMat);
    ring1.rotation.x = Math.PI / 2;
    g.add(ring1);
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.014, 6, 30), ringMat);
    ring2.rotation.x = Math.PI / 2;
    ring2.position.y = 0.14;
    g.add(ring2);
    const halo = new THREE.Mesh(new THREE.SphereGeometry(0.34, 12, 10), basicGlow(0x6e8f63, 0.16, true));
    g.add(halo);

    const baseY = 1.35;
    g.position.set(e.x, baseY, e.z);
    parent.add(g);
    return {
      kind: 'echo',
      id: e.id,
      x: e.x,
      z: e.z,
      obj: g,
      baseY,
      phase: hash01(e.id) * Math.PI * 2,
      spin: 0.7,
      hiddenUntilSonar: true,
    };
  }

  private makePoiMarker(parent: THREE.Group, p: PoiDef): MarkerRuntime {
    const g = new THREE.Group();
    g.name = `marker-poi-${p.id}`;
    const colors: Record<PoiDef['category'], number> = {
      shrine: 0xffc46a,
      ruin: 0xc98a5a,
      sign: 0x86a8b4,
      memory: 0x9cc491,
      shortcut: 0xd8b25e,
    };
    const col = colors[p.category] ?? 0xd8b25e;

    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), basicGlow(col, 0.92));
    gem.scale.set(0.9, 1.35, 0.9);
    g.add(gem);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.016, 6, 24), stdMat(0xb8933f, 0.35, 0.85));
    ring.rotation.x = Math.PI / 2;
    g.add(ring);
    const halo = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 10), basicGlow(col, 0.1, true));
    g.add(halo);

    const baseY = 0.95;
    g.position.set(p.x, baseY, p.z);
    parent.add(g);
    return {
      kind: 'poi',
      id: p.id,
      x: p.x,
      z: p.z,
      obj: g,
      baseY,
      phase: hash01(p.id) * Math.PI * 2,
      spin: 0.55,
      hiddenUntilSonar: false,
    };
  }

  private makeNpcMarker(parent: THREE.Group, n: NpcDef): MarkerRuntime {
    const g = new THREE.Group();
    g.name = `marker-npc-${n.id}`;
    let coatColor: THREE.Color;
    let accentColor: THREE.Color;
    try {
      coatColor = new THREE.Color(n.coatColor || '#6b5a44');
    } catch {
      coatColor = new THREE.Color(0x6b5a44);
    }
    try {
      accentColor = new THREE.Color(n.accentColor || '#b8933f');
    } catch {
      accentColor = new THREE.Color(0xb8933f);
    }
    const rig = buildDetailedPerson(
      `int-${n.id}`,
      storyPersonSpec(n.id, coatColor.getHex(), accentColor.getHex(), hashString(n.id)),
      createDefaultPersonMaterials(),
    );
    g.add(rig.root);
    // zwrócony w stronę środka pokoju
    g.rotation.y = Math.atan2(-n.x, -n.z);
    g.position.set(n.x, 0, n.z);
    parent.add(g);
    return {
      kind: 'npc',
      id: n.id,
      x: n.x,
      z: n.z,
      obj: g,
      baseY: 0,
      phase: 0,
      spin: 0,
      hiddenUntilSonar: false,
    };
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  Walka: przeciwnicy, bronie, pociski, efekty
  // ═══════════════════════════════════════════════════════════════════════════

  private makeMinigameMarker(parent: THREE.Group, mg: MinigameStationDef): MarkerRuntime {
    const g = new THREE.Group();
    g.name = `marker-minigame-${mg.id}`;

    const brassMat = stdMat(0xcfa14b, 0.28, 0.88);
    const phosphorMat = basicGlow(0xa8f0c8, 0.9, true);
    phosphorMat.side = THREE.DoubleSide;

    // Zewnętrzny mosiężny pierścień + obrócony fosforowy pierścień sygnału
    const outerRing = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.022, 8, 32), brassMat);
    outerRing.rotation.x = Math.PI / 2;
    g.add(outerRing);

    const innerRing = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.018, 6, 28), phosphorMat);
    innerRing.rotation.x = Math.PI / 2 - 0.55;
    g.add(innerRing);

    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), basicGlow(0xd6ffdf, 0.95));
    g.add(core);

    const halo = new THREE.Mesh(new THREE.SphereGeometry(0.36, 12, 10), basicGlow(0x7ee0a8, 0.14, true));
    g.add(halo);

    const baseY = 1.45;
    g.position.set(mg.x, baseY, mg.z);
    parent.add(g);
    return {
      kind: 'minigame',
      id: mg.id,
      x: mg.x,
      z: mg.z,
      obj: g,
      baseY,
      phase: hash01(mg.id) * Math.PI * 2,
      spin: 1.15,
      hiddenUntilSonar: false,
    };
  }

  private getWeaponDef(id: WeaponId): WeaponDef {
    return WEAPONS[id] ?? WEAPONS.lom;
  }

  private getWeaponTier(id: WeaponId): number {
    const raw = this.weaponTiers[id] ?? 1;
    return Number.isFinite(raw) && raw >= 1 ? Math.floor(raw) : 1;
  }

  private getWeaponTierDamageMult(id: WeaponId): number {
    const tier = this.getWeaponTier(id);
    return 1 + (tier - 1) * 0.2;
  }

  private getWeaponTierCooldown(id: WeaponId): number {
    const def = this.getWeaponDef(id);
    const tier = this.getWeaponTier(id);
    const mult = Math.max(0.4, 1 - (tier - 1) * 0.1);
    return def.cooldownSec * mult;
  }

  private getCombatRuntime(): CombatRuntime {
    const boss = this.currentInterior === null ? this.enemies.find((e) => e.boss && e.alive && e.aggro) : undefined;
    return {
      activeBossName: boss ? boss.arche.name : null,
      activeBossHpRatio: boss ? clamp(boss.hp / boss.maxHp, 0, 1) : 0,
      hp: this.hp,
      maxHp: this.maxHp,
      lampEnergy: this.lampEnergy,
      maxLampEnergy: this.maxLampEnergy,
      inCombat: this.anyEnemyAggro,
      nearestEnemyDist: this.nearestEnemyDist,
      nearestEnemyName: this.nearestEnemyName,
      dodgeCooldownRatio: this.dodgeCooldownSec > 0 ? clamp(this.dodgeCooldown / this.dodgeCooldownSec, 0, 1) : 0,
      weaponCooldownRatio: this.weaponCooldownMax > 0 ? clamp(this.weaponCooldown / this.weaponCooldownMax, 0, 1) : 0,
      lastDamageAge: this.lastDamageAge,
    };
  }

  private buildEnemies(): void {
    for (let i = 0; i < ENEMY_SPAWNS.length; i++) {
      const spawn = ENEMY_SPAWNS[i];
      const arche = ENEMY_ARCHETYPES[spawn.kind];
      const traits = ENEMY_TRAITS[spawn.kind];
      const rig = buildEnemyRig(spawn.kind);
      const bar = buildEnemyHpBar();
      bar.group.position.set(0, traits.barHeight, 0);
      rig.root.add(bar.group);
      let boss: BossRuntime | null = null;
      if (arche.isBoss || spawn.kind === 'boss_dzwonnik' || spawn.kind === 'boss_naczelnik') {
        boss = {
          cooldown: 3.5, telegraph: 0, waveActive: false, waveRadius: 0, waveHit: false, waveX: 0, waveZ: 0,
          wave: null, waveMat: null, beam: null, beamAngle: 0, chargeTime: 0, chargeDirX: 0, chargeDirZ: 1, chargeHit: false,
        };
        if (spawn.kind === 'boss_dzwonnik') {
          const wave = buildSoundWave();
          boss.wave = wave.group;
          boss.waveMat = wave.mat;
          this.combatGroup.add(wave.group);
        } else {
          boss.beam = buildSearchBeam();
          boss.beam.position.set(0, 1.0, 0);
          rig.root.add(boss.beam);
        }
      }
      const y = getTerrainHeight(spawn.x, spawn.z);
      rig.root.position.set(spawn.x, y + traits.height * 0.5, spawn.z);
      const active = !this.defeatedEnemies.has(spawn.id) && this.waterLevelValue <= spawn.accessibleAtWater;
      rig.root.visible = active;
      this.combatGroup.add(rig.root);

      const h = hash01(spawn.id);
      this.enemies.push({
        spawn,
        arche,
        traits,
        homeX: spawn.x,
        homeZ: spawn.z,
        x: spawn.x,
        z: spawn.z,
        yaw: h * Math.PI * 2,
        hp: arche.maxHp,
        maxHp: arche.maxHp,
        alive: !this.defeatedEnemies.has(spawn.id),
        aggro: false,
        windupTimer: 0,
        windupTotal: arche.attackWindupSec,
        attackCooldownTimer: 0.4 + h * 0.6,
        stunTimer: 0,
        poiseTimer: 0,
        burnTimer: 0,
        burnDps: 0,
        burnAccum: 0,
        knockVx: 0,
        knockVz: 0,
        hitFlash: 0,
        swingTimer: 0,
        patrolPhase: h * Math.PI * 2,
        patrolSpeed: 0.16 + hash01(spawn.id + ':p') * 0.12,
        patrolDir: i % 2 === 0 ? 1 : -1,
        bobPhase: h * Math.PI * 2,
        phase: h * Math.PI * 2,
        poseWindup: 0,
        poseStun: 0,
        rig,
        bar,
        boss,
      });
    }
  }

  private calmEnemies(): void {
    this.anyEnemyAggro = false;
    this.nearestEnemyDist = Number.POSITIVE_INFINITY;
    this.nearestEnemyName = null;
    for (const e of this.enemies) {
      e.aggro = false;
      e.windupTimer = 0;
      e.stunTimer = 0;
      e.swingTimer = 0;
      e.rig.ring.visible = false;
      e.bar.group.visible = false;
      this.resetBoss(e);
    }
  }

  private clearProjectiles(): void {
    for (const p of this.projectiles) {
      this.combatGroup.remove(p.mesh);
      disposeObject3D(p.mesh);
    }
    this.projectiles.length = 0;
  }

  private enemiesInCone(
    ox: number,
    oz: number,
    ax: number,
    az: number,
    range: number,
    halfAngleRad: number,
    margin: number,
  ): EnemyRuntime[] {
    const cosHalf = Math.cos(halfAngleRad);
    const out: EnemyRuntime[] = [];
    for (const e of this.enemies) {
      if (!e.alive || !e.rig.root.visible) continue;
      const dx = e.x - ox;
      const dz = e.z - oz;
      const dist = Math.hypot(dx, dz);
      const maxD = range + e.traits.radius + margin;
      if (dist > maxD) continue;
      if (dist <= 1.85) {
        out.push(e);
        continue;
      }
      const dot = (dx * ax + dz * az) / dist;
      if (dot >= cosHalf) out.push(e);
    }
    return out;
  }

  private findAimEnemy(
    ox: number,
    oz: number,
    ax: number,
    az: number,
    cosHalfAngle: number,
    maxRange: number,
    requireVisible: boolean,
  ): EnemyRuntime | null {
    let best: EnemyRuntime | null = null;
    let bestScore = Number.POSITIVE_INFINITY;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      if (requireVisible && !e.rig.root.visible) continue;
      const dx = e.x - ox;
      const dz = e.z - oz;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.25 || dist > maxRange) continue;
      const dot = (dx * ax + dz * az) / dist;
      if (dot < cosHalfAngle) continue;
      const score = dist * (1.25 - 0.35 * dot);
      if (score < bestScore) {
        bestScore = score;
        best = e;
      }
    }
    return best;
  }

  private damageEnemy(
    e: EnemyRuntime,
    rawDamage: number,
    opts: { sourceId: WeaponId; stun: number; knockback: number; sourceX: number; sourceZ: number; burnDamage?: number },
  ): void {
    if (!e.alive) return;
    // Pancerz Stróża Wyrobisk redukuje obrażenia od broni innych niż harpun
    const armorMult = e.spawn.kind === 'stroz_wyrobisk' && opts.sourceId !== 'harpun' ? 0.72 : 1;
    const dmg = Math.max(1, Math.round(rawDamage * armorMult));
    e.hp = Math.max(0, e.hp - dmg);
    e.aggro = true;
    e.hitFlash = 0.2;
    let knockback = opts.knockback;
    if (opts.stun > 0) {
      // bossów nie da się trzymać w nieustannym ogłuszeniu
      // zwykły cios przerywa atak raz na jakiś czas, inaczej seria łomem nie dopuszcza wroga do głosu;
      // lampa ogłusza zawsze, bo kosztuje energię
      if (e.poiseTimer <= 0 || opts.sourceId === 'lampa_blysk') {
        e.stunTimer = Math.max(e.stunTimer, e.boss ? opts.stun * 0.3 : opts.stun);
        e.windupTimer = 0;
        e.poiseTimer = e.boss ? 5 : e.spawn.kind === 'stroz_wyrobisk' ? 3.4 : 2.4;
      } else {
        knockback *= 0.35;
      }
    }
    if (opts.burnDamage && opts.burnDamage > 0) {
      e.burnTimer = Math.max(e.burnTimer, 4.0);
      e.burnDps = Math.max(e.burnDps, opts.burnDamage / 4.0);
    }
    if (knockback > 0) {
      const dx = e.x - opts.sourceX;
      const dz = e.z - opts.sourceZ;
      const len = Math.hypot(dx, dz) || 1;
      const kb = knockback * e.traits.mass;
      e.knockVx += (dx / len) * kb;
      e.knockVz += (dz / len) * kb;
    }

    const gy = getTerrainHeight(e.x, e.z) + e.traits.chestY;
    this.spawnFxBurst(e.x, gy, e.z, 6, 3.4, { r: 0.92, g: 0.86, b: 0.68 }, 6.5, 0.085);

    if (e.hp <= 0) {
      e.alive = false;
      e.aggro = false;
      e.windupTimer = 0;
      e.rig.root.visible = false;
      e.bar.group.visible = false;
      this.resetBoss(e);
      this.defeatedEnemies.add(e.spawn.id);
      // rozpad na drobinki soli
      this.spawnFxBurst(e.x, gy, e.z, 22, 5.2, { r: 0.9, g: 0.88, b: 0.78 }, 5.0, 0.14);
      this.spawnFxBurst(e.x, gy, e.z, 10, 3.8, { r: 0.95, g: 0.72, b: 0.36 }, 2.5, 0.11);
      this.startFxLight(e.x, gy, e.z, 0xffd088, 16, 0.25, 12);
      this.callbacks.onEnemyKilled?.({
        id: e.spawn.id,
        kind: e.spawn.kind,
        name: e.arche.name,
        xpReward: e.arche.xpReward,
        ammoDrop: e.arche.ammoDrop,
        x: e.x,
        z: e.z,
      });
    }
  }

  private applyPlayerDamage(amount: number, sourceName: string): void {
    if (this.explorationMode) return;
    if (this.invulnTimer > 0 || this.hp <= 0 || this.currentInterior !== null || this.boatBoarded || this.handcarBoarded || this.taxiBoarded) return;
    const vest = this.ownedSupplies.has('supply_vest') ? 0.7 : 1;
    const dmg = Math.max(1, Math.round(amount * this.difficultyMult * vest));
    this.hp = Math.max(0, this.hp - dmg);
    this.lastDamageAge = 0;
    this.invulnTimer = 0.28;
    this.spawnFxBurst(this.playerX, this.playerY + 1.2, this.playerZ, 8, 3.2, { r: 0.98, g: 0.52, b: 0.28 }, 5.5, 0.085);
    this.callbacks.onPlayerDamaged?.(dmg, sourceName);
  }

  private updateEnemies(dt: number): void {
    const px = this.playerX;
    const pz = this.playerZ;
    const wl = this.waterLevelValue;
    if (this.epilogueEnding !== null || this.enemiesDisabledFlag) {
      for (const e of this.enemies) {
        if (e.rig.root.visible) {
          e.rig.root.visible = false;
          e.bar.group.visible = false;
          e.aggro = false;
        }
      }
      this.anyEnemyAggro = false;
      this.nearestEnemyDist = Number.POSITIVE_INFINITY;
      this.nearestEnemyName = null;
      return;
    }
    const canEngagePlayer = !this.flyMode && !this.boatBoarded && !this.handcarBoarded && !this.taxiBoarded && !this.plane.flying && this.hp > 0 && this.currentInterior === null;

    let anyAggro = false;
    let nearestDist = Number.POSITIVE_INFINITY;
    let nearestName: string | null = null;

    for (const e of this.enemies) {
      const shouldExist = e.alive && !this.defeatedEnemies.has(e.spawn.id) && wl <= e.spawn.accessibleAtWater;
      if (!shouldExist) {
        e.rig.root.visible = false;
        e.bar.group.visible = false;
        e.aggro = false;
        this.resetBoss(e);
        continue;
      }
      // za kurtyną mgły i z daleka (kilka pikseli) i tak go nie widać, a to kilkadziesiąt wywołań na postać
      e.rig.root.visible = Math.hypot(px - e.x, pz - e.z) < Math.min(ATMOSPHERE.uAtRange.value + 60, 260 * e.traits.height);

      e.attackCooldownTimer = Math.max(0, e.attackCooldownTimer - dt);
      e.hitFlash = Math.max(0, e.hitFlash - dt);
      e.poiseTimer = Math.max(0, e.poiseTimer - dt);
      e.swingTimer = Math.max(0, e.swingTimer - dt);

      // podpalenie solą
      if (e.burnTimer > 0) {
        e.burnTimer = Math.max(0, e.burnTimer - dt);
        e.burnAccum += e.burnDps * dt;
        if (Math.random() < dt * 8) {
          this.spawnFxBurst(e.x, getTerrainHeight(e.x, e.z) + e.traits.chestY, e.z, 1, 1.4, { r: 1.0, g: 0.65, b: 0.26 }, -1.5, 0.09);
        }
        if (e.burnAccum >= 1) {
          const tickDmg = Math.floor(e.burnAccum);
          e.burnAccum -= tickDmg;
          this.damageEnemy(e, tickDmg, { sourceId: 'rakietnica', stun: 0, knockback: 0, sourceX: e.x, sourceZ: e.z });
          if (!e.alive) continue;
        }
      }
      e.rig.burnGlow.visible = e.burnTimer > 0;

      const dxP = px - e.x;
      const dzP = pz - e.z;
      const distP = Math.hypot(dxP, dzP);
      const distHome = Math.hypot(e.x - e.homeX, e.z - e.homeZ);

      if (distP < nearestDist) {
        nearestDist = distP;
        nearestName = e.arche.name;
      }

      // odrzut
      const kbSpeed = Math.hypot(e.knockVx, e.knockVz);
      let moveX = 0;
      let moveZ = 0;
      if (kbSpeed > 0.05) {
        moveX += e.knockVx;
        moveZ += e.knockVz;
        const dampK = Math.exp(-8.5 * dt);
        e.knockVx *= dampK;
        e.knockVz *= dampK;
      } else {
        e.knockVx = 0;
        e.knockVz = 0;
      }

      // AI (bossowie: najpierw umiejętność specjalna — może przejąć ruch)
      const special = e.boss !== null && this.updateBoss(e, dt, distP, canEngagePlayer);
      const speedMul = e.spawn.kind === 'boss_naczelnik' && e.hp < e.maxHp * 0.5 ? 1.5 : 1;
      if (e.boss && e.boss.chargeTime > 0) {
        moveX += e.boss.chargeDirX * CHARGE_SPEED;
        moveZ += e.boss.chargeDirZ * CHARGE_SPEED;
      } else if (special) {
        e.windupTimer = 0;
      } else if (e.stunTimer > 0) {
        e.stunTimer = Math.max(0, e.stunTimer - dt);
        e.windupTimer = 0;
      } else if (e.windupTimer > 0) {
        // obracaj się lekko za graczem podczas telegrafu
        if (canEngagePlayer && distP > 0.1) {
          const wantYaw = Math.atan2(dxP, dzP);
          e.yaw = wrapAngle(e.yaw + angleDelta(e.yaw, wantYaw) * (1 - Math.exp(-6 * dt)));
        }
        e.windupTimer -= dt;
        if (e.windupTimer <= 0) {
          e.windupTimer = 0;
          e.swingTimer = 0.28;
          e.attackCooldownTimer = e.arche.attackCooldownSec;
          if (canEngagePlayer && distP <= e.arche.attackRange + 0.85) {
            this.applyPlayerDamage(e.arche.damage, e.arche.name);
          }
        }
      } else {
        if (canEngagePlayer) {
          if (distP <= e.arche.aggroRadius && distHome < e.arche.leashRadius) {
            e.aggro = true;
          }
          if (distHome > e.arche.leashRadius || distP > e.arche.leashRadius * 1.15) {
            e.aggro = false;
          }
        } else {
          e.aggro = false;
        }

        if (e.aggro) {
          if (distP <= e.arche.attackRange) {
            if (e.attackCooldownTimer <= 0) {
              e.windupTotal = e.arche.attackWindupSec;
              e.windupTimer = e.windupTotal;
            }
          } else if (distP > 0.05) {
            let steer = this.enemySteer.get(e);
            if (!steer) this.enemySteer.set(e, (steer = newSteer()));
            this.enemySteerRadius = e.traits.radius;
            steerTo(this.enemyFree, e.x, e.z, px, pz, steer, dt);
            const dS = Math.hypot(steer.x - e.x, steer.z - e.z) || 1;
            moveX += ((steer.x - e.x) / dS) * e.arche.speed * speedMul;
            moveZ += ((steer.z - e.z) / dS) * e.arche.speed * speedMul;
          }
          if (distP > 0.1) {
            // w biegu patrzy tam, dokąd idzie (obejście), z bliska na gracza
            const wantYaw = distP > e.arche.attackRange && (moveX || moveZ) ? Math.atan2(moveX, moveZ) : Math.atan2(dxP, dzP);
            e.yaw = wrapAngle(e.yaw + angleDelta(e.yaw, wantYaw) * (1 - Math.exp(-9 * dt)));
          }
        } else {
          // powrót / patrol
          let tx = e.homeX;
          let tz = e.homeZ;
          if (distHome <= e.spawn.patrolRadius + 4) {
            e.patrolPhase += e.patrolSpeed * e.patrolDir * dt;
            tx = e.homeX + Math.cos(e.patrolPhase) * e.spawn.patrolRadius * 0.72;
            tz = e.homeZ + Math.sin(e.patrolPhase) * e.spawn.patrolRadius * 0.72;
          }
          const dxT = tx - e.x;
          const dzT = tz - e.z;
          const distT = Math.hypot(dxT, dzT);
          if (distT > 0.6) {
            const pSpeed = distHome > e.spawn.patrolRadius + 4 ? e.arche.speed * 0.85 : e.arche.speed * 0.42;
            moveX += (dxT / distT) * pSpeed;
            moveZ += (dzT / distT) * pSpeed;
            const wantYaw = Math.atan2(dxT, dzT);
            e.yaw = wrapAngle(e.yaw + angleDelta(e.yaw, wantYaw) * (1 - Math.exp(-4.5 * dt)));
          }
        }
      }

      if (e.aggro) anyAggro = true;

      // ruch i kolizje
      {
        let nx = clamp(e.x + moveX * dt, -WORLD_HALF_SIZE + WORLD_MARGIN, WORLD_HALF_SIZE - WORLD_MARGIN);
        let nz = clamp(e.z + moveZ * dt, -WORLD_HALF_SIZE + WORLD_MARGIN, WORLD_HALF_SIZE - WORLD_MARGIN);
        // rozpychanie: pozostali wrogowie po połowie, na gracza nie wchodzą wcale
        const apart = this.walkOut;
        for (const o of this.enemies) {
          if (o === e || !o.alive || !o.rig.root.visible || !pushFromCircle(nx, nz, e.traits.radius, o.x, o.z, o.traits.radius, apart)) continue;
          nx = (nx + apart.x) / 2;
          nz = (nz + apart.z) / 2;
        }
        if (canEngagePlayer && pushFromCircle(nx, nz, e.traits.radius, px, pz, PLAYER_RADIUS_OUTSIDE, apart)) {
          nx = apart.x;
          nz = apart.z;
        }
        this.collision.resolveCircle(nx, nz, e.traits.radius, GROUND);
        nx = this.collision.out.x;
        nz = this.collision.out.z;
        const depth = this.currentWaterHeight - getTerrainHeight(nx, nz);
        if (depth <= e.traits.maxDepth || depth < this.currentWaterHeight - getTerrainHeight(e.x, e.z)) {
          e.x = nx;
          e.z = nz;
        }
      }

      // animacja rig-a
      const gy = getTerrainHeight(e.x, e.z);
      e.bobPhase += dt * (e.aggro ? 6.2 : 2.6);
      const bob = Math.sin(e.bobPhase) * 0.06;
      const jitterX = e.rig.glitch && e.aggro ? (Math.random() - 0.5) * 0.08 : 0;
      const jitterZ = e.rig.glitch && e.aggro ? (Math.random() - 0.5) * 0.08 : 0;
      e.rig.root.position.set(e.x + jitterX, gy + e.traits.height * 0.5 + bob, e.z + jitterZ);
      e.rig.root.rotation.y = e.yaw;

      const windK = e.boss && e.boss.telegraph > 0 ? 1 : e.windupTimer > 0 && e.windupTotal > 0 ? 1 - e.windupTimer / e.windupTotal : 0;
      const swingK = e.swingTimer > 0 ? e.swingTimer / 0.28 : 0;
      const stunK = e.stunTimer > 0 ? 1 : 0;
      e.poseWindup = damp(e.poseWindup, windK, 14, dt);
      e.poseStun = damp(e.poseStun, stunK, 12, dt);

      const armX =
        e.rig.armRestX +
        (e.rig.armWindupX - e.rig.armRestX) * e.poseWindup +
        e.rig.armSwing * swingK +
        (e.rig.armStun - e.rig.armRestX) * e.poseStun;
      const spread = e.rig.armSpread + (e.rig.armWindupSpread - e.rig.armSpread) * e.poseWindup;
      e.rig.armL.rotation.set(armX, 0, spread);
      e.rig.armR.rotation.set(armX, 0, -spread);
      e.rig.body.rotation.x =
        e.rig.leanBase + (e.rig.leanWindup - e.rig.leanBase) * e.poseWindup + e.rig.leanSwing * swingK - 0.14 * e.poseStun;

      // pierścień telegrafu
      if (e.windupTimer > 0 || (e.boss && e.boss.telegraph > 0)) {
        e.rig.ring.visible = true;
        const pulse = 0.9 + 0.18 * Math.sin(this.elapsed * 26);
        const s = Math.max(0.8, e.arche.attackRange * 0.52) * pulse;
        e.rig.ring.scale.set(s, s, 1);
        e.rig.ringMat.opacity = clamp(0.32 + 0.58 * windK, 0, 0.92);
      } else {
        e.rig.ring.visible = false;
      }

      // błysk trafienia / ogłuszenia na żarzących elementach
      const glowMult = e.hitFlash > 0 ? 2.1 : e.windupTimer > 0 ? 1.55 : e.stunTimer > 0 ? 0.45 : 1.0;
      for (const gl of e.rig.glow) {
        gl.mat.color.setRGB(Math.min(1, gl.r * glowMult), Math.min(1, gl.g * glowMult), Math.min(1, gl.b * glowMult));
      }
      if (e.rig.auraMat) {
        e.rig.auraMat.opacity = clamp(e.rig.auraBase * (e.hitFlash > 0 ? 2.2 : e.aggro ? 1.45 : 1), 0, 0.45);
      }

      // diegetyczny pasek HP — widoczny TYLKO gdy przeciwnik jest ranny lub w walce
      const showBar = e.aggro || e.hp < e.maxHp;
      e.bar.group.visible = showBar;
      if (showBar) {
        const ratio = clamp(e.hp / e.maxHp, 0.001, 1);
        e.bar.group.scale.setScalar(e.boss ? 1.5 : 1);
        e.bar.fill.scale.x = ratio;
        e.bar.fill.position.x = -0.6 * (1 - ratio);
        e.bar.fillMat.color.setHex(e.stunTimer > 0 ? 0xffe4a8 : e.windupTimer > 0 ? 0xff7a3a : 0xffb347);
        e.bar.group.quaternion.copy(this.camera.quaternion);
      }
    }

    this.anyEnemyAggro = anyAggro;
    this.nearestEnemyDist = nearestDist;
    this.nearestEnemyName = nearestName;
  }

  private resetBoss(e: EnemyRuntime): void {
    const b = e.boss;
    if (!b) return;
    b.cooldown = 3.5;
    b.telegraph = 0;
    b.chargeTime = 0;
    b.waveActive = false;
    if (b.wave) b.wave.visible = false;
  }

  /** Umiejętności bossów. Zwraca true, gdy zwykły ruch i atak mają być w tej klatce wstrzymane. */
  private updateBoss(e: EnemyRuntime, dt: number, distP: number, canEngage: boolean): boolean {
    const b = e.boss;
    if (!b) return false;
    const dxP = this.playerX - e.x;
    const dzP = this.playerZ - e.z;

    // fala dźwięku biegnie niezależnie od stanu Dzwonnika
    if (b.waveActive && b.wave && b.waveMat) {
      const prevR = b.waveRadius;
      b.waveRadius += DZWONNIK_WAVE_SPEED * dt;
      const ground = Math.max(getTerrainHeight(b.waveX, b.waveZ), this.currentWaterHeight);
      b.wave.position.set(b.waveX, ground + 0.15, b.waveZ);
      b.wave.scale.set(b.waveRadius, 1, b.waveRadius);
      b.waveMat.opacity = 0.75 * (1 - 0.7 * clamp(b.waveRadius / DZWONNIK_WAVE_RADIUS, 0, 1));
      const d = Math.hypot(this.playerX - b.waveX, this.playerZ - b.waveZ);
      if (!b.waveHit && canEngage && d >= prevR - 0.45 && d <= b.waveRadius + 0.45) {
        // czoło fali mija gracza: unik [C] (nietykalność) pozwala ją przeskoczyć
        b.waveHit = true;
        this.applyPlayerDamage(e.arche.damage, e.arche.name);
      }
      if (b.waveRadius >= DZWONNIK_WAVE_RADIUS) {
        b.waveActive = false;
        b.wave.visible = false;
      }
    }

    if (b.beam) {
      const enraged = e.hp < e.maxHp * 0.5;
      b.beamAngle = wrapAngle(b.beamAngle + (enraged ? 1.7 : 0.75) * dt);
      b.beam.rotation.y = b.beamAngle - e.yaw;
    }

    if (!canEngage || !e.aggro) {
      b.telegraph = 0;
      b.chargeTime = 0;
      b.cooldown = Math.max(b.cooldown, 2.5);
      return false;
    }
    if (e.stunTimer > 0) {
      b.telegraph = 0;
      b.chargeTime = 0;
      return false;
    }

    if (e.spawn.kind === 'boss_dzwonnik') {
      if (b.telegraph > 0) {
        b.telegraph -= dt;
        if (b.telegraph <= 0) {
          b.telegraph = 0;
          b.waveActive = true;
          b.waveRadius = 1.2;
          b.waveHit = false;
          b.waveX = e.x;
          b.waveZ = e.z;
          if (b.wave) b.wave.visible = true;
          e.swingTimer = 0.28;
          e.attackCooldownTimer = e.arche.attackCooldownSec;
          this.spawnFxBurst(e.x, getTerrainHeight(e.x, e.z) + 0.4, e.z, 20, 4.5, { r: 1.0, g: 0.8, b: 0.4 }, 6, 0.13);
        }
        return true;
      }
      b.cooldown -= dt;
      if (b.cooldown <= 0 && e.windupTimer <= 0) {
        b.cooldown = DZWONNIK_WAVE_PERIOD;
        b.telegraph = DZWONNIK_WAVE_TELEGRAPH;
        return true;
      }
      return false;
    }

    // Naczelnik: szarża; w fazie 2 dwa razy częściej, a snop na graczu przyspiesza kolejną
    const phase2 = e.hp < e.maxHp * 0.5;
    if (b.chargeTime > 0) {
      b.chargeTime = Math.max(0, b.chargeTime - dt);
      if (!b.chargeHit && distP <= 2.0) {
        b.chargeHit = true;
        this.applyPlayerDamage(e.arche.damage * 1.15, e.arche.name);
      }
      return true;
    }
    if (b.telegraph > 0) {
      b.telegraph -= dt;
      if (distP > 0.1) e.yaw = wrapAngle(e.yaw + angleDelta(e.yaw, Math.atan2(dxP, dzP)) * (1 - Math.exp(-8 * dt)));
      if (b.telegraph <= 0) {
        b.telegraph = 0;
        b.chargeTime = CHARGE_TIME;
        b.chargeHit = false;
        b.chargeDirX = Math.sin(e.yaw);
        b.chargeDirZ = Math.cos(e.yaw);
      }
      return true;
    }
    const lit = Math.abs(angleDelta(b.beamAngle, Math.atan2(dxP, dzP))) < 0.2 && distP < 22;
    b.cooldown -= dt * (lit ? 2 : 1);
    if (b.cooldown <= 0 && e.windupTimer <= 0 && distP > 4 && distP < 22) {
      b.cooldown = phase2 ? 3.6 : 8;
      b.telegraph = phase2 ? CHARGE_WINDUP * 0.75 : CHARGE_WINDUP;
      return true;
    }
    return false;
  }

  private updateProjectiles(dt: number): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      p.prevX = p.x;
      p.prevZ = p.z;

      // lekkie naprowadzanie flary
      if (p.kind === 'rakietnica' && p.target && p.target.alive) {
        const tx = p.target.x - p.x;
        const ty = getTerrainHeight(p.target.x, p.target.z) + p.target.traits.chestY - p.y;
        const tz = p.target.z - p.z;
        const tl = Math.hypot(tx, ty, tz);
        const speed = Math.hypot(p.vx, p.vy, p.vz) || 36;
        if (tl > 0.2) {
          const steer = 1 - Math.exp(-5.5 * dt);
          p.vx += ((tx / tl) * speed - p.vx) * steer;
          p.vy += ((ty / tl) * speed - p.vy) * steer;
          p.vz += ((tz / tl) * speed - p.vz) * steer;
        }
      }

      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.mesh.position.set(p.x, p.y, p.z);
      p.mesh.lookAt(p.x + p.vx, p.y + p.vy, p.z + p.vz);

      // smuga dymu / iskier
      p.trailTimer -= dt;
      if (p.trailTimer <= 0) {
        p.trailTimer = p.kind === 'rakietnica' ? 0.025 : 0.035;
        this.spawnFxParticle(
          p.x,
          p.y,
          p.z,
          (Math.random() - 0.5) * 0.6,
          0.35 + Math.random() * 0.4,
          (Math.random() - 0.5) * 0.6,
          p.kind === 'rakietnica' ? 0.45 : 0.22,
          p.kind === 'rakietnica' ? 0.14 : 0.06,
          p.kind === 'rakietnica' ? 1.0 : 0.85,
          p.kind === 'rakietnica' ? 0.68 : 0.88,
          p.kind === 'rakietnica' ? 0.3 : 0.9,
          -0.6,
          2.0,
        );
      }

      // ściana zatrzymuje pocisk tam, gdzie go trafił (górą przelatuje)
      let hitWall = false;
      if (p.y - getTerrainHeight(p.x, p.z) < 2.5) {
        const t = this.collision.segmentHit(p.prevX, p.prevZ, p.x, p.z, this.footMask(this.playerX, this.playerZ));
        if (t < 1) {
          hitWall = true;
          p.x = p.prevX + (p.x - p.prevX) * t;
          p.z = p.prevZ + (p.z - p.prevZ) * t;
        }
      }

      let hitEnemy: EnemyRuntime | null = null;
      const extraR = p.kind === 'rakietnica' ? 0.65 : 0.4;
      for (const e of this.enemies) {
        if (!e.alive || !e.rig.root.visible) continue;
        const d = Math.hypot(p.x - e.x, p.z - e.z);
        if (d <= e.traits.radius + extraR) {
          hitEnemy = e;
          break;
        }
      }

      const groundY = getTerrainHeight(p.x, p.z);
      const hitGround = p.y <= groundY + 0.1;

      if (hitEnemy || hitGround || hitWall || p.life <= 0) {
        if (hitEnemy) {
          this.damageEnemy(hitEnemy, p.damage, {
            sourceId: p.id,
            stun: p.stun,
            knockback: p.knockback,
            sourceX: p.prevX,
            sourceZ: p.prevZ,
            burnDamage: p.burn,
          });
        }
        if (p.kind === 'rakietnica') {
          this.spawnFxBurst(p.x, Math.max(p.y, groundY + 0.4), p.z, 16, 4.8, { r: 1.0, g: 0.72, b: 0.34 }, 3.2, 0.14);
          this.startFxLight(p.x, Math.max(p.y, groundY + 0.6), p.z, 0xffaa44, 30, 0.28, 18);
          for (const e of this.enemies) {
            if (!e.alive || !e.rig.root.visible || e === hitEnemy) continue;
            const d = Math.hypot(p.x - e.x, p.z - e.z);
            if (d <= 4.5 + e.traits.radius) {
              this.damageEnemy(e, p.damage * 0.55, {
                sourceId: p.id,
                stun: p.stun * 0.5,
                knockback: p.knockback * 0.6,
                sourceX: p.x,
                sourceZ: p.z,
                burnDamage: p.burn * 0.8,
              });
            }
          }
        } else if (hitGround) {
          this.spawnFxBurst(p.x, groundY + 0.25, p.z, 6, 2.4, { r: 0.82, g: 0.8, b: 0.72 }, 6.0, 0.07);
        }
        if (hitEnemy) this.callbacks.onProjectileHit?.(p.id);
        this.combatGroup.remove(p.mesh);
        disposeObject3D(p.mesh);
        this.projectiles.splice(i, 1);
      }
    }
  }

  private startSwingFx(ax: number, az: number, range: number): void {
    this.swingTimer = 0.22;
    this.swingYaw = Math.atan2(ax, az);
    this.swingRange = range;
    this.swingGroup.visible = true;
    this.swingGroup.position.set(this.playerX, this.playerY + 1.15, this.playerZ);
    this.swingGroup.rotation.y = this.swingYaw;
    this.swingGroup.scale.setScalar(range * 0.92);
  }

  private startFlashFx(ax: number, az: number, range: number, halfAngle: number): void {
    this.flashTimer = 0.34;
    this.flashYaw = Math.atan2(ax, az);
    this.flashRange = range;
    this.flashHalfAngle = halfAngle;
    this.flashGroup.visible = true;
    this.flashGroup.position.set(this.playerX + ax * 0.4, this.playerY + 1.35, this.playerZ + az * 0.4);
    this.flashGroup.rotation.y = this.flashYaw;
    const rad = Math.tan(halfAngle) * range;
    this.flashGroup.scale.set(rad, rad * 0.65, range);
    this.flashLight.position.set(this.playerX + ax * 2.1, this.playerY + 1.7, this.playerZ + az * 2.1);
    this.flashLight.intensity = 42;
  }

  private startFxLight(x: number, y: number, z: number, color: number, intensity: number, life: number, distance: number): void {
    this.fxLight.color.setHex(color);
    this.fxLight.distance = distance;
    this.fxLight.position.set(x, y, z);
    this.fxLight.intensity = intensity;
    this.fxLightBase = intensity;
    this.fxLightLife = Math.max(0.05, life);
    this.fxLightTimer = this.fxLightLife;
  }

  private spawnFxBurst(
    x: number,
    y: number,
    z: number,
    count: number,
    speed: number,
    color: { r: number; g: number; b: number },
    gravity: number,
    size: number,
  ): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const up = 0.3 + Math.random() * 0.85;
      const sp = speed * (0.45 + Math.random() * 0.75);
      this.spawnFxParticle(
        x,
        y,
        z,
        Math.cos(a) * sp,
        up * sp * 0.8,
        Math.sin(a) * sp,
        0.35 + Math.random() * 0.45,
        size * (0.7 + Math.random() * 0.6),
        color.r,
        color.g,
        color.b,
        gravity,
        1.8,
      );
    }
  }

  private spawnFxParticle(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    size: number,
    r: number,
    g: number,
    b: number,
    gravity: number,
    drag: number,
  ): void {
    const p = this.fxParts[this.fxCursor % FX_COUNT];
    this.fxCursor++;
    p.active = true;
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.life = life;
    p.maxLife = Math.max(0.05, life);
    p.size = size;
    p.r = r;
    p.g = g;
    p.b = b;
    p.gravity = gravity;
    p.drag = drag;
  }

  private updateCombatFx(dt: number): void {
    // łuk łomu
    if (this.swingTimer > 0) {
      this.swingTimer = Math.max(0, this.swingTimer - dt);
      const k = 1 - this.swingTimer / 0.22;
      this.swingPivot.rotation.y = 0.95 - k * 1.9;
      this.swingMatA.opacity = (1 - k) * 0.65;
      this.swingMatB.opacity = (1 - k) * 0.45;
      this.swingGroup.position.set(this.playerX, this.playerY + 1.15, this.playerZ);
      this.swingGroup.scale.setScalar(this.swingRange * (0.85 + 0.12 * k));
      this.swingGroup.visible = this.swingTimer > 0;
    } else {
      this.swingGroup.visible = false;
    }

    // błysk latarni solnej
    if (this.flashTimer > 0) {
      this.flashTimer = Math.max(0, this.flashTimer - dt);
      const k = 1 - this.flashTimer / 0.34;
      const fade = Math.pow(1 - k, 1.6);
      this.flashMatA.opacity = fade * 0.5;
      this.flashMatB.opacity = fade * 0.3;
      this.flashLight.intensity = 42 * fade;
      const rad = Math.tan(this.flashHalfAngle) * this.flashRange * (0.85 + 0.22 * k);
      this.flashGroup.scale.set(rad, rad * 0.65, this.flashRange * (0.88 + 0.12 * k));
      this.flashGroup.visible = this.flashTimer > 0;
    } else {
      this.flashGroup.visible = false;
      this.flashLight.intensity = 0;
    }

    // krótkie światło efektu
    if (this.fxLightTimer > 0) {
      this.fxLightTimer = Math.max(0, this.fxLightTimer - dt);
      this.fxLight.intensity = this.fxLightBase * (this.fxLightTimer / this.fxLightLife);
    } else {
      this.fxLight.intensity = 0;
    }

    // cząsteczki soli / ognia / dymu
    let any = false;
    for (let i = 0; i < FX_COUNT; i++) {
      const p = this.fxParts[i];
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        this.fxDummy.position.set(0, -999, 0);
        this.fxDummy.scale.setScalar(0.0001);
        this.fxDummy.updateMatrix();
        this.fxMesh.setMatrixAt(i, this.fxDummy.matrix);
        this.fxColor.setRGB(0, 0, 0);
        this.fxMesh.setColorAt(i, this.fxColor);
        continue;
      }
      any = true;
      p.vy -= p.gravity * dt;
      const d = Math.exp(-p.drag * dt);
      p.vx *= d;
      p.vy *= d;
      p.vz *= d;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const alpha = p.life / p.maxLife;
      const s = p.size * (0.45 + 0.75 * alpha);
      this.fxDummy.position.set(p.x, p.y, p.z);
      this.fxDummy.quaternion.copy(this.camera.quaternion); // zawsze twarzą do kamery
      this.fxDummy.scale.setScalar(s);
      this.fxDummy.updateMatrix();
      this.fxMesh.setMatrixAt(i, this.fxDummy.matrix);
      this.fxColor.setRGB(p.r * alpha, p.g * alpha, p.b * alpha);
      this.fxMesh.setColorAt(i, this.fxColor);
    }
    if (any || this.fxCursor > 0) {
      this.fxMesh.instanceMatrix.needsUpdate = true;
      if (this.fxMesh.instanceColor) this.fxMesh.instanceColor.needsUpdate = true;
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  Ekwipunek, teren chodzony, sklep
  // ═══════════════════════════════════════════════════════════════════════════

  private get wadeDepth(): number {
    if (this.explorationMode) return 999;
    return WADE_DEPTH + (this.ownedGear.has('wodery') ? WADERS_BONUS : 0);
  }

  private sonarRangeMult(): number {
    return this.ownedGear.has('wzmacniacz_sonaru') ? SONAR_AMP_MULT : 1;
  }

  /** Grunt pod nogami: teren, pokład estakady albo schody/taras Wieży Obserwacyjnej i Schroniska na Górze Solnej. */
  private groundAt(x: number, z: number): number {
    const terrain = getTerrainHeight(x, z);
    const pier = x < SEA_ZONE_X ? pierDeck(x, z) : null;
    // z wody nie wskakuje się na molo — tylko z pomostu i z płycizny pod nim
    if (pier !== null && pier > terrain && pier - this.playerY <= DECK_STEP_UP) return pier;
    const mtnDeck = getMountainDeckHeight(x, z, this.playerY);
    if (mtnDeck !== null && mtnDeck >= terrain - 0.15 && mtnDeck - this.playerY <= DECK_STEP_UP + 0.5) {
      return Math.max(terrain, mtnDeck);
    }
    if (!this.explorationMode && this.waterLevelValue > 2) return terrain;
    const deck = this.rail.walkableY(x, z);
    if (deck === null || deck <= terrain || deck - this.playerY > DECK_STEP_UP) return terrain;
    return deck;
  }

  /** Poziom wody w punkcie: stałe morze na zachodzie, fabularna rzeka w dolinie. */
  private waterAt(x: number, z: number): number {
    if (x < SEA_ZONE_X) return SEA_Y;
    // jeziora w masywie mają własne, stałe lustro
    if (inMassif(x, z)) return lakeAt(x, z, 2)?.y ?? -100;
    return this.currentWaterHeight;
  }

  /** Lustro wody, w której się pływa, albo null. W dolinie bez łodzi pływa się tylko w Trybie Eksploracji (fabuła pozwala brodzić). */
  private swimSurface(x: number, z: number): number | null {
    if (x < SEA_ZONE_X) return seaDepth(x, z) > 1.15 ? SEA_Y : null;
    if (!this.explorationMode) return null;
    const water = this.waterAt(x, z);
    return water - getTerrainHeight(x, z) > 1.15 ? water : null;
  }

  /** Jazda kabiną kolejki: gracz stoi na podłodze kabiny, na drugiej stacji wysiada. */
  private stepRide(dt: number): void {
    const side = this.massifRide!;
    const state = this.exterior.massif.cable.cabin(this.elapsed, side, this.rideProbe);
    this.playerX = this.rideProbe.x;
    this.playerZ = this.rideProbe.z;
    this.playerY = this.rideProbe.y - 5.62;
    this.fallHeight = 0;
    this.rotateCameraByArrows(dt);
    const g = this.exterior.playerGroup.position;
    g.set(this.playerX, this.playerY, this.playerZ);
    // kabina ruszyła z naszej stacji i dojechała do drugiej
    if (!state.docked) this.rideLeft = true;
    else if (this.rideLeft) {
      this.rideLeft = false;
      this.massifRide = null;
      this.playerX += state.station ? -1 : 5;
      this.playerZ += state.station ? 6 : 5;
      this.playerY = getTerrainHeight(this.playerX, this.playerZ);
      g.set(this.playerX, this.playerY, this.playerZ);
    }
    this.updateCamera(dt, false);
  }

  /** Upadek po urwisku: zbieramy wysokość traconą na stromiźnie i rozliczamy po zatrzymaniu. */
  private settleFall(prevY: number, run: number): void {
    const drop = prevY - this.playerY;
    let steep = drop > Math.max(0.12, run) * 1.35 && drop < 80;
    if (steep && inMassif(this.playerX, this.playerZ)) {
      if (queryTrailLine(this.playerX, this.playerZ) && lineHit.d < 1.8) steep = false;
      else if (queryRoadLine(this.playerX, this.playerZ) && lineHit.d < 4.5) steep = false;
    }
    if (steep) {
      this.fallHeight += drop;
      return;
    }
    if (this.fallHeight > 7) this.applyPlayerDamage((this.fallHeight - 7) * 4.5, 'Upadek z urwiska');
    this.fallHeight = 0;
  }

  /** Stan pływania i sprzętu; chowa postać gracza, gdy rysuje ją ResortLife. */
  private syncSea(dt: number): void {
    const x = this.playerX;
    const z = this.playerZ;
    const busy = this.flyMode || this.taxiBoarded || this.boatBoarded || this.handcarBoarded || this.currentInterior !== null;
    // teleport albo przesiadka na ląd kończy wypożyczenie
    if (this.seaCraft && (busy || seaDepth(x, z) < 0.2)) this.seaCraft = null;
    const surface = busy || this.seaCraft ? null : this.swimSurface(x, z);
    const swimming = surface !== null && this.playerY < surface;
    const s = this.seaPlayer;
    if (swimming && !s.swimming) splash(1);
    s.x = x;
    s.y = this.playerY;
    s.z = z;
    s.heading = this.playerHeading;
    s.speed = Math.hypot(this.velX, this.velZ);
    s.swimming = swimming;
    s.surface = surface ?? SEA_Y;
    s.craft = this.seaCraft;
    const hidden = swimming || this.seaCraft !== null;
    if (hidden !== this.seaHidden) {
      this.seaHidden = hidden;
      if (!busy) this.setPlayerBodyVisible(!hidden);
    }
    this.sea.update(this.elapsed, x, z, this.nightFactor);
    updateInlandWater(this.elapsed, this.nightFactor);
    this.resort.update(this.elapsed, this.nightFactor);
    this.seasideTown.update(this.elapsed, this.nightFactor, this.playerX, this.playerZ);
    this.resortLife.update(this.elapsed, dt, s, this.hour, this.wxRain);
  }

  /** Interakcja [E] w kurorcie — zwraca, co ma się stać (pieniądze rozlicza main.ts). */
  resortAct(id: string): (ResortAction & { ride?: number }) | null {
    if (id.startsWith('massif:')) return this.exterior.massif.act(id, this.elapsed);
    return this.resortLife.act(id);
  }

  /** Stosuje opłaconą interakcję: leczenie i wsiadanie/oddawanie sprzętu. */
  resortApply(action: ResortAction & { ride?: number }): void {
    if (action.heal) this.hp = Math.min(this.maxHp, this.hp + action.heal);
    if (action.ride !== undefined) {
      this.massifRide = action.ride;
      this.velX = 0;
      this.velZ = 0;
      this.activeTarget = null;
    }
    if (action.craft === undefined) return;
    this.seaCraft = action.craft;
    if (action.craft) {
      this.playerX = coastX(this.playerZ) - 16;
      this.playerY = SEA_Y - 0.5;
      this.playerHeading = -Math.PI / 2;
      this.camYaw = Math.PI / 2;
      this.velX = 0;
      this.velZ = 0;
      splash(0.8);
      this.syncSea(0);
      this.snapCamera();
    }
    this.activeTarget = this.computeActiveTarget(null);
  }

  private findShopSeller(): NpcDef | null {
    const radius = this.currentInterior ? INTERACT_RADIUS_INSIDE : INTERACT_RADIUS_OUTSIDE;
    for (const n of this.data.npcs) {
      if (n.id !== 'stanislawa' && n.id !== 'jozef') continue;
      if ((n.interiorId ?? null) !== this.currentInterior || (!this.explorationMode && n.accessibleAtWater < this.waterLevelValue)) continue;
      if (Math.hypot(n.x - this.playerX, n.z - this.playerZ) <= radius) return n;
    }
    return null;
  }

  private npcSublabel(n: NpcDef): string {
    return n.id === 'stanislawa' || n.id === 'jozef' ? `${n.role} · [U] sklep` : n.role;
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  Drezyna
  // ═══════════════════════════════════════════════════════════════════════════

  private setHandcarBoarded(value: boolean): void {
    this.handcarBoarded = value;
    this.handcarSpeed = 0;
    this.setPlayerBodyVisible(!value);
    this.handcarModel.rider.visible = value;
  }

  /** Na drezynie i w taksówce postać z SceneBuildera jest ukryta (zostaje tylko jej latarnia). */
  private setPlayerBodyVisible(visible: boolean): void {
    for (const child of this.exterior.playerGroup.children) {
      if (child !== this.exterior.playerLanternLight) child.visible = visible;
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  Taksówka Fiat 125p
  // ═══════════════════════════════════════════════════════════════════════════

  private getOrCreateVehicleModel(id: VehicleId): TaxiModel {
    let model = this.vehicleModels[id];
    if (!model) {
      model = buildVehicleModel(id);
      Object.assign(model, footprint(model.group));
      this.vehicleModels[id] = model;
    }
    return model;
  }

  /** Podmienia model 3D pojazdu na żywo po zmianie w Garażu PRL. */
  private swapVehicleModel(id: VehicleId): void {
    if (this.activeVehicle === id && this.taxiModel.id === id) return;
    this.exterior.group.remove(this.taxiModel.group);
    this.activeVehicle = id;
    this.taxiModel = this.getOrCreateVehicleModel(id);
    this.exterior.group.add(this.taxiModel.group);
    if (!VEHICLES[id].canDoTaxi && this.taxiFare) {
      this.taxiFare = null;
      this.taxiCooldown = 0;
    }
    this.updateTaxiVisual(0);
    this.activeTarget = this.computeActiveTarget(null);
  }

  /** Interakcje [E] z zadań zarobkowych (chatki, stanowiska w biurach). */
  setJobSpots(spots: ReadonlyArray<JobSpot>): void {
    this.jobSpots = spots;
    this.activeTarget = this.computeActiveTarget(null);
  }

  /** Cel przewozu: strzałki GPS prowadzą do niego, dopóki nie zostanie wyczyszczony. */
  setJobMarker(target: { x: number; z: number } | null): void {
    this.jobMarker = target;
    this.updateGpsVisual();
  }

  /** Stan auta dla zleceń: pozycja, prędkość, licznik stłuczek. */
  get driving(): { boarded: boolean; x: number; z: number; speed: number; bumps: number; vehicle: VehicleId } {
    return { boarded: this.taxiBoarded, x: this.taxiX, z: this.taxiZ, speed: Math.abs(this.taxiSpeed), bumps: this.crashCount, vehicle: this.activeVehicle };
  }

  /** Gdzie stoi postać i w którą stronę (w poziomie) patrzy aparat. */
  cameraAim(): { x: number; z: number; fx: number; fz: number; interior: InteriorId | null } {
    const v = this.camera.getWorldDirection(new THREE.Vector3());
    const len = Math.hypot(v.x, v.z) || 1;
    return { x: this.playerX, z: this.playerZ, fx: v.x / len, fz: v.z / len, interior: this.currentInterior };
  }

  /** Grupa świata i dekorator wnętrz dla rekwizytów zarobkowych. */
  setJobScenery(decorate: (id: InteriorId, root: THREE.Group) => void): THREE.Group {
    this.jobDecorate = decorate;
    for (const [id, rt] of this.interiors) decorate(id, rt.root);
    return this.exterior.group;
  }

  /** Ruchome przeszkody (wraki stoją, dopóki ktoś ich nie zabierze). */
  setJobBoxes(boxes: LiveBox[]): void {
    const old = new Set(this.jobBoxes);
    this.jobBoxes = boxes;
    this.collision.live = [...this.collision.live.filter((b) => !old.has(b)), ...boxes];
  }

  /** Ustawia ręczny punkt GPS (z Mapy Satelitarnej [M]). */
  setGpsWaypoint(x: number, z: number, label?: string): void {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return;
    this.gpsWaypoint = { x, z, label };
    this.updateGpsVisual();
  }

  /** Usuwa ręczny punkt GPS. */
  /** Znacznik bieżącego celu fabularnego (null = brak). */
  setObjectiveMarker(target: { x: number; z: number } | null): void {
    this.objectiveMarker = target && Number.isFinite(target.x) && Number.isFinite(target.z) ? { x: target.x, z: target.z } : null;
  }

  /**
   * Punkt świata (na wysokości `lift` nad gruntem lub wodą) w pikselach CSS ekranu.
   * `behind` = za kamerą; współrzędne są wtedy odbite, żeby dało się wskazać kierunek przy krawędzi.
   */
  projectToScreen(x: number, z: number, lift = 2.6): { x: number; y: number; behind: boolean } {
    const y = this.currentInterior ? this.insideGround(x, z) + lift : Math.max(getTerrainHeight(x, z), this.currentWaterHeight) + lift;
    const v = new THREE.Vector3(x, y, z).applyMatrix4(this.camera.matrixWorldInverse);
    const behind = v.z >= 0;
    v.applyMatrix4(this.camera.projectionMatrix);
    const s = behind ? -1 : 1;
    return { x: (v.x * s * 0.5 + 0.5) * this.sizeW, y: (-v.y * s * 0.5 + 0.5) * this.sizeH, behind };
  }

  clearGpsWaypoint(): void {
    this.gpsWaypoint = null;
    this.updateGpsVisual();
  }

  /** Aktywuje 3-minutowy boost prędkości z CPN (Etylina 94). */
  activateFuelBoost(seconds: number = CPN_SPOT.boostSec): void {
    this.fuelBoostSec = Math.max(this.fuelBoostSec, Math.max(0, seconds));
  }

  /** Przesuwa porę dnia o zadaną liczbę godzin (np. odpoczynek w Garażu nr 4). */
  advanceTimeHours(hours: number): void {
    this.advanceTimeOfDay(hours);
  }

  /** Rozpoczyna wybrane Zlecenie Kurierskie (działa także na WSK-125!). */
  startCourierJob(): void {
    if (!this.taxiBoarded) return;
    const pool = reachable(PARCEL_STOPS.map((s, i) => ({ s, i, dist: Math.hypot(s.x - this.taxiX, s.z - this.taxiZ) }))
      .filter((c) => c.dist > 110));
    if (pool.length === 0) return;
    const fresh = pool.filter((c) => c.i !== this.courierLastStop);
    const from = fresh.length > 0 ? fresh : pool;
    const pick = from[Math.floor(Math.random() * from.length)];
    this.courierLastStop = pick.i;
    const k = clamp((pick.dist - 110) / 700, 0, 1);
    const job: CourierJob = {
      packageName: COURIER_PACKAGES[Math.floor(Math.random() * COURIER_PACKAGES.length)],
      destinationName: pick.s.name,
      destX: pick.s.x,
      destZ: pick.s.z,
      rewardZloty: Math.round((900 + 1000 * k) / 50) * 50,
      timeLeftSec: pick.dist / 16 + 12,
    };
    this.courierJob = job;
    const road = this.routeLength(pick.dist);
    job.timeLeftSec = road / 16 + 12;
    job.rewardZloty += FARE_PER_KM * THREE.MathUtils.clamp(Math.round(road / 100 - 8) / 10, 0, 15);
    this.callbacks.onCourierJobStart?.(job);
    this.updateGpsVisual();
  }

  /** Rozpoczyna jeden z 3 Odcinków Specjalnych Rajdu PRL. */
  startRallyStage(stageId: string): boolean {
    const stage = RALLY_STAGES.find((s) => s.id === stageId);
    if (!stage) return false;
    this.rallyStage = stage;
    this.rallyGateIndex = 0;
    this.rallyElapsedSec = 0;
    this.rebuildRallyGates();
    this.updateGpsVisual();
    return true;
  }

  cancelRallyStage(): void {
    this.rallyStage = null;
    this.rallyGateIndex = 0;
    this.rallyElapsedSec = 0;
    this.rebuildRallyGates();
    this.updateGpsVisual();
  }

  private rebuildRallyGates(): void {
    while (this.rallyGatesGroup.children.length > 0) {
      const child = this.rallyGatesGroup.children[0];
      disposeObject3D(child);
      this.rallyGatesGroup.remove(child);
    }
    const stage = this.rallyStage;
    if (!stage) return;
    stage.gates.forEach((gate, idx) => {
      const arch = buildRallyGateArch();
      const y = Math.max(getTerrainHeight(gate.x, gate.z), this.currentWaterHeight);
      arch.position.set(gate.x, y, gate.z);
      const next = stage.gates[Math.min(idx + 1, stage.gates.length - 1)];
      const prev = stage.gates[Math.max(idx - 1, 0)];
      arch.rotation.y = Math.atan2(next.x - prev.x, next.z - prev.z);
      arch.visible = idx >= this.rallyGateIndex;
      this.rallyGatesGroup.add(arch);
    });
  }

  private honkVehicleHorn(): void {
    audioEngine.playHorn(this.activeVehicle === 'wsk125' ? 'wsk125' : 'car');
    let scared = 0;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const dx = e.x - this.taxiX;
      const dz = e.z - this.taxiZ;
      const dist = Math.hypot(dx, dz);
      if (dist < 28) {
        e.stunTimer = Math.max(e.stunTimer, 2.0);
        e.windupTimer = 0;
        if (dist > 0.1) {
          e.x += (dx / dist) * 2.5;
          e.z += (dz / dist) * 2.5;
        }
        scared += 1;
      }
    }
    this.callbacks.onHorn?.(this.activeVehicle, scared);
  }

  private toggleHighBeam(): void {
    this.highBeam = !this.highBeam;
    audioEngine.playHeadlightClick();
  }

  /** Obrysy budynków i większych brył do map: [x, z, oś X, oś Z, pół szerokości, pół głębokości]. */
  mapFootprints(): Array<[number, number, number, number, number, number]> {
    return this.collision.shapes
      .filter((o) => !o.round && !o.soft && (o.mask & GROUND) !== 0 && Math.min(o.hx, o.hz) > 1 && o.hx * o.hz > 2.5)
      .map((o) => [o.x, o.z, o.ux, o.uz, o.hx, o.hz]);
  }

  /** Bieżący stan pojazdu (kopia; czas na napiwek w pełnych sekundach). */
  get taxi(): TaxiState {
    const f = this.taxiFare;
    const c = this.courierJob;
    const r = this.rallyStage;
    return {
      boarded: this.taxiBoarded,
      activeFare: f ? { ...f, timeLeftSec: Math.ceil(f.timeLeftSec) } : null,
      activeVehicle: this.activeVehicle,
      highBeam: this.highBeam,
      fuelBoostSec: this.fuelBoostSec,
      courier: c ? { ...c, timeLeftSec: Math.ceil(c.timeLeftSec) } : null,
      rally: r
        ? {
            stageId: r.id,
            stageName: r.name,
            gateIndex: this.rallyGateIndex,
            totalGates: r.gates.length,
            elapsedSec: this.rallyElapsedSec,
          }
        : null,
      gpsWaypoint: this.gpsWaypoint ? { ...this.gpsWaypoint } : null,
    };
  }

  private boardTaxi(): void {
    if (this.taxiBoarded || this.boatBoarded || this.handcarBoarded || this.currentInterior !== null) return;
    this.taxiBoarded = true;
    resetCar(this.car);
    this.vehicleFx.lift();
    this.carStuck = 0;
    this.carSurfaceTimer = 0;
    this.sampleCarGround();
    this.taxiY = this.taxiGroundPrev = this.carGround.h;
    this.taxiVelY = this.carSlopeVy = 0;
    this.taxiAirborne = false;
    this.carLoad = 1;
    this.velX = 0;
    this.velZ = 0;
    this.dodgeTimer = 0;
    this.stepDistance = 0;
    this.keys.clear();
    this.setPlayerBodyVisible(false);
    this.camYaw = wrapAngle(this.taxiYaw + Math.PI);
    this.camDistTarget = this.activeVehicle === 'wsk125' ? 9.5 : 12;
    this.lastManualCamTime = -999;
    this.placeInTaxi();
    if (VEHICLES[this.activeVehicle].canDoTaxi) {
      this.startTaxiFare();
    }
    this.activeTarget = this.computeActiveTarget(null);
  }

  /** Wysiadanie obok auta; false, gdy taksówka jedzie za szybko. */
  private disembarkTaxi(): boolean {
    if (!this.taxiBoarded || Math.abs(this.taxiSpeed) >= TAXI_EXIT_SPEED) return false;
    const rx = Math.cos(this.taxiYaw);
    const rz = -Math.sin(this.taxiYaw);
    let spot = { x: this.taxiX, z: this.taxiZ };
    for (const side of [2.2, -2.2]) {
      const x = this.taxiX + rx * side;
      const z = this.taxiZ + rz * side;
      const dry = this.currentWaterHeight - getTerrainHeight(x, z) <= this.wadeDepth;
      if (dry) {
        spot = { x, z };
        if (!this.collision.overlaps(x, z, PLAYER_RADIUS_OUTSIDE, GROUND)) break;
      }
    }
    this.leaveTaxi();
    this.keys.clear();
    this.placePlayerExterior(spot.x, spot.z, false);
    this.activeTarget = this.computeActiveTarget(null);
    return true;
  }

  /** Zwalnia miejsce za kierownicą i porzuca kurs (auto zostaje tam, gdzie stoi). */
  private leaveTaxi(): void {
    if (!this.taxiBoarded) return;
    this.taxiBoarded = false;
    resetCar(this.car);
    this.carZoom = 0;
    this.carCamTilt = 0;
    this.taxiBounce = this.taxiBounceVel = 0;
    navRoute.clear();
    this.taxiFare = null;
    this.taxiCooldown = 0;
    this.taxiModel.leanPivot.rotation.z = 0;
    audioEngine.setVehicleEngine(false, 0, this.activeVehicle);
    carRadioPlayer.stop();
    this.setPlayerBodyVisible(true);
    this.camDistTarget = OUTSIDE_CAM_DISTANCE;
    this.updateGpsVisual();
  }

  private parkTaxiAtHome(): void {
    this.taxiX = TAXI_HOME.x;
    this.taxiZ = TAXI_HOME.z;
    this.taxiYaw = TAXI_HOME.yaw;
    resetCar(this.car);
    this.updateTaxiVisual(0);
  }

  /** Losuje nowy kurs spośród celów dostępnych przy obecnym poziomie wody. */
  private startTaxiFare(): void {
    if (!this.taxiBoarded || this.taxiCooldown > 0) return;
    const vDef = VEHICLES[this.activeVehicle];
    if (!vDef.canDoTaxi) {
      this.callbacks.onTaxiDeniedWsk?.();
      return;
    }
    const pool = reachable(TAXI_DESTINATIONS.map((d, i) => ({ d, i, dist: Math.hypot(d.x - this.taxiX, d.z - this.taxiZ) })).filter(
      (c) => c.d.accessibleAtWater >= this.waterLevelValue && c.dist > TAXI_MIN_FARE_DIST,
    ));
    if (pool.length === 0) return;
    const fresh = pool.filter((c) => c.i !== this.taxiLastDestination);
    const from = fresh.length > 0 ? fresh : pool;
    const pick = from[Math.floor(Math.random() * from.length)];
    this.taxiLastDestination = pick.i;
    const k = clamp((pick.dist - TAXI_MIN_FARE_DIST) / (800 - TAXI_MIN_FARE_DIST), 0, 1);
    const baseReward = Math.round((1200 + 1600 * k) / 50) * 50;
    this.taxiFare = {
      passenger: TAXI_PASSENGERS[Math.floor(Math.random() * TAXI_PASSENGERS.length)],
      destinationName: pick.d.name,
      destX: pick.d.x,
      destZ: pick.d.z,
      rewardZloty: Math.round((baseReward * vDef.fareMult) / 50) * 50,
      timeLeftSec: pick.dist / 13 + 10,
    };
    const road = this.routeLength(pick.dist);
    this.taxiFare.timeLeftSec = road / 13 + 10;
    this.taxiFare.rewardZloty += FARE_PER_KM * THREE.MathUtils.clamp(Math.round(road / 100 - 8) / 10, 0, 15);
    this.updateGpsVisual();
  }

  /** Długość trasy po drogach do bieżącego celu; bez trasy (woda, bezdroże) liczy się odległość w linii prostej. */
  private routeLength(straight: number): number {
    this.updateGpsVisual();
    return navRoute.active ? Math.max(straight, navRoute.length) : straight;
  }

  private updateTaxiFare(dt: number): void {
    if (!this.inputEnabled) return;
    if (this.fuelBoostSec > 0) {
      this.fuelBoostSec = Math.max(0, this.fuelBoostSec - dt);
    }

    // Zlecenie kurierskie
    if (this.courierJob) {
      this.courierJob.timeLeftSec = Math.max(0, this.courierJob.timeLeftSec - dt);
      if (Math.hypot(this.courierJob.destX - this.taxiX, this.courierJob.destZ - this.taxiZ) <= TAXI_ARRIVE_RADIUS) {
        const job = this.courierJob;
        const gotTip = job.timeLeftSec > 0;
        this.courierJob = null;
        this.callbacks.onCourierJobComplete?.(job, job.rewardZloty + (gotTip ? 400 : 0), gotTip);
      }
    }

    // Odcinek Specjalny Rajdu PRL
    if (this.rallyStage) {
      this.rallyElapsedSec += dt;
      const gate = this.rallyStage.gates[this.rallyGateIndex];
      if (gate && Math.hypot(gate.x - this.taxiX, gate.z - this.taxiZ) <= 15) {
        this.rallyGateIndex += 1;
        this.rebuildRallyGates();
        if (this.rallyGateIndex >= this.rallyStage.gates.length) {
          const done = this.rallyStage;
          const timeSec = this.rallyElapsedSec;
          this.rallyStage = null;
          this.rallyGateIndex = 0;
          this.rallyElapsedSec = 0;
          this.rebuildRallyGates();
          this.callbacks.onRallyFinish?.(done, timeSec);
        } else {
          this.callbacks.onRallyGate?.(this.rallyStage, this.rallyGateIndex, this.rallyStage.gates.length);
        }
      }
    }

    // Kurs TAXI
    const fare = this.taxiFare;
    if (!fare) {
      if (this.taxiCooldown > 0 && VEHICLES[this.activeVehicle].canDoTaxi) {
        this.taxiCooldown = Math.max(0, this.taxiCooldown - dt);
        if (this.taxiCooldown === 0) this.startTaxiFare();
      }
      return;
    }
    fare.timeLeftSec = Math.max(0, fare.timeLeftSec - dt);
    if (Math.hypot(fare.destX - this.taxiX, fare.destZ - this.taxiZ) > TAXI_ARRIVE_RADIUS) return;
    const gotTip = fare.timeLeftSec > 0;
    this.taxiFare = null;
    this.taxiCooldown = TAXI_NEXT_FARE_DELAY;
    this.callbacks.onTaxiFareComplete?.(fare, fare.rewardZloty + (gotTip ? TAXI_TIP : 0), gotTip);
  }

  private placeInTaxi(): void {
    this.playerX = this.taxiX;
    this.playerZ = this.taxiZ;
    this.playerY = getTerrainHeight(this.taxiX, this.taxiZ);
    this.playerHeading = this.taxiYaw;
    this.exterior.playerGroup.position.set(this.playerX, this.playerY, this.playerZ);
    this.exterior.playerGroup.rotation.y = this.playerHeading;
  }

  /** W/S gaz i hamulec/wsteczny, A/D skręt kół, Spacja hamulec ręczny (pad: gałka, spusty, B). */
  private stepTaxi(dt: number): void {
    const k = this.keys;
    const inp = this.carInput;
    let throttle = (k.has('KeyW') ? 1 : 0) - (k.has('KeyS') ? 1 : 0);
    let steer = (k.has('KeyA') ? 1 : 0) - (k.has('KeyD') ? 1 : 0);
    inp.analog = false;
    if (throttle === 0) throttle = clamp(this.padGas - this.padBrake - this.padMoveY, -1, 1);
    if (steer === 0 && this.padMoveX !== 0) {
      // lekka krzywa na gałce: drobne poprawki bez nerwowości
      steer = -this.padMoveX * (0.55 + 0.45 * Math.abs(this.padMoveX));
      inp.analog = true;
    }
    inp.throttle = throttle;
    inp.steer = steer;
    inp.handbrake = k.has('Space') || !!this.padButtons[1];

    const tuned = this.ownedSupplies.has('supply_taxi_tune');
    const boostMult = this.fuelBoostSec > 0 ? CPN_SPOT.speedMult : 1;
    const spec = CAR_SPECS[this.activeVehicle];
    const env = this.carEnv;
    env.vmax = VEHICLES[this.activeVehicle].maxSpeed * (tuned ? 1.18 : 1) * boostMult;
    env.grip = tuned ? 1.18 : 1;
    env.accel = tuned ? 1.15 : 1;
    this.carSurfaceTimer -= dt;
    if (this.carSurfaceTimer <= 0) {
      this.carSurfaceTimer = 0.1;
      this.carSurface = surfaceAt(this.taxiX, this.taxiZ, this.taxiY);
    }
    env.surface = this.carSurface;
    env.wet = this.weatherKind === 'rain';
    // tuż nad ziemią koła na rozprężonych resorach wciąż jej sięgają
    env.air = this.taxiAirborne && this.taxiY - this.taxiGroundPrev > 0.18;
    this.sampleCarGround();
    env.grade = this.carGround.grade;
    env.bank = this.carGround.bank;
    env.load = this.carLoad;

    this.crashCooldown = Math.max(0, this.crashCooldown - dt);
    const n = Math.max(1, Math.ceil(dt / CAR_SUBSTEP - 1e-6));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      stepCar(this.car, spec, env, inp, h);
      if (this.car.u !== 0 || this.car.v !== 0 || this.car.r !== 0) this.driveStep(h);
    }
    this.rescueStuckCar(dt, throttle);

    // Miękka granica świata 30×30 km dla pojazdów
    const carSoft = CAPITAL_WORLD_HALF - 160;
    const carHard = CAPITAL_WORLD_HALF - 10;
    const overX = Math.max(0, Math.abs(this.taxiX) - carSoft);
    const overZ = Math.max(0, Math.abs(this.taxiZ) - carSoft);
    if (overX > 0 || overZ > 0) {
      const k = clamp(Math.max(overX, overZ) / (carHard - carSoft), 0, 1);
      const toCenterYaw = Math.atan2(-this.taxiX, -this.taxiZ);
      this.taxiYaw = wrapAngle(this.taxiYaw + angleDelta(this.taxiYaw, toCenterYaw) * k * k * 2.2 * dt);
      this.taxiSpeed *= Math.exp(-k * k * 3.5 * dt);
      if (overX > 0) this.taxiX -= Math.sign(this.taxiX) * k * k * 10 * dt;
      if (overZ > 0) this.taxiZ -= Math.sign(this.taxiZ) * k * k * 10 * dt;
    }

    // Fizyka skoków, lotu i zawieszenia pojazdu (nie jest przyklejony do ziemi!)
    this.sampleCarGround();
    const groundH = this.carGround.h;
    const GRAVITY = 18;
    const slopeVy = clamp((groundH - this.taxiGroundPrev) / Math.max(dt, 0.004), -14, 14);

    if (!this.taxiAirborne) {
      // docisk: na szczycie górki auto robi się lekkie, w dołku resory siadają, a opony trzymają mocniej
      const bend = clamp((slopeVy - this.carSlopeVy) / Math.max(dt, 0.008) / GRAVITY, -0.6, 0.6);
      // przyczepność zmienia się łagodnie, żeby na nierównym auto dalej słuchało kierownicy
      this.carLoad = damp(this.carLoad, 1 + clamp(bend, -0.22, 0.25), 9, dt);
      this.taxiBounceVel -= bend * 2.4 * dt;
      // Wybicie w powietrze: ziemia ucieka spod kół szybciej, niż resory zdążą się rozprężyć
      if (Math.abs(this.taxiSpeed) > 9 && this.taxiVelY - slopeVy > 3.4) {
        this.taxiAirborne = true;
        this.taxiVelY = Math.min(12, this.taxiVelY + 0.4);
      } else {
        this.taxiY = groundH;
        this.taxiVelY = damp(this.taxiVelY, slopeVy, 14, dt);
      }
    }
    this.carSlopeVy = slopeVy;

    if (this.taxiAirborne) {
      this.taxiVelY -= GRAVITY * dt;
      this.taxiY += this.taxiVelY * dt;
      if (this.taxiY <= groundH) {
        // liczy się prędkość względem ziemi: lądowanie na zjeździe jest miękkie, w przeciwstok — twarde
        const impactVy = Math.max(0, slopeVy - this.taxiVelY);
        this.taxiY = groundH;
        this.taxiVelY = slopeVy;
        this.taxiAirborne = false;
        this.carLoad = 1;
        this.taxiBounceVel -= clamp(impactVy * 0.16, 0.1, 1.5);
        this.vehicleFx.kick(clamp(impactVy * 0.012, 0, 0.09));
        if (impactVy > 3.8) {
          const str = clamp((impactVy - 3.5) / 10, 0.15, 0.75);
          this.cameraShake(0.08 + 0.16 * str, 0.24);
          audioEngine.playCollision(str * 0.65);
        }
      }
    }
    this.taxiGroundPrev = groundH;

    // nierówna nawierzchnia trzęsie resorami
    const rumble = SURFACES[this.carSurface].rumble;
    if (rumble > 0 && !this.taxiAirborne) this.taxiBounceVel += (Math.random() - 0.5) * rumble * Math.min(1, Math.abs(this.taxiSpeed) / 16) * dt * 14;

    // Sprężyna zawieszenia (kompresja przy lądowaniu i odbiciu)
    // amortyzator prawie krytyczny: jedno ugięcie i spokój, bez bujania
    const springF = -60 * this.taxiBounce - 14 * this.taxiBounceVel;
    this.taxiBounceVel += springF * Math.min(dt, 1 / 30);
    this.taxiBounce = clamp(this.taxiBounce + this.taxiBounceVel * dt, -0.32, 0.28);

    // kamera wraca za bagażnik, gdy gracz jej sam nie obraca; w poślizgu patrzy trochę w stronę jazdy
    if (!this.dragging && this.taxiSpeed > 1 && this.elapsed - this.lastManualCamTime > 1.5) {
      // w zakręcie zagląda w jego głąb, zanim auto się obróci
      const lead = this.reduceCameraShake ? 0 : clamp(this.car.r * 0.22, -0.2, 0.2);
      const behind = wrapAngle(this.taxiYaw + Math.atan2(this.car.v, this.taxiSpeed) * 0.6 + lead + Math.PI);
      const rate = 2.6 + Math.min(1.8, this.taxiSpeed * 0.07);
      this.camYaw = wrapAngle(this.camYaw + angleDelta(this.camYaw, behind) * (1 - Math.exp(-rate * dt)));
    }
    // cos: patrząc na auto od przodu, stok ma przeciwny znak
    const tiltTo = this.taxiAirborne ? this.carCamTilt : Math.atan(clamp(this.carGround.grade, -0.5, 0.5)) * 0.7 * -Math.cos(this.camYaw - this.taxiYaw);
    this.carCamTilt = damp(this.carCamTilt, tiltTo, 2.6, dt);
    const zoomTo = this.reduceCameraShake ? 0 : clamp(Math.abs(this.taxiSpeed) / 44, 0, 1) * 4.2;
    this.carZoom = damp(this.carZoom, zoomTo, 2.5, dt);

    this.placeInTaxi();
    this.updateTaxiFare(dt);
    audioEngine.setVehicleEngine(true, this.car.rpm, this.activeVehicle);
    this.updateRegion(getRegionAt(this.playerX, this.playerZ));
    this.activeTarget = this.computeActiveTarget(this.activeTarget);
    this.updateSun();
    this.syncExterior(dt);
  }

  /** Ziemia pod kołami: płaszczyzna z czterech punktów, brzuch auta nie wchodzi w garb między osiami. */
  private sampleCarGround(): void {
    const m = this.taxiModel;
    const g = this.carGround;
    const w = g.wheels;
    const fx = Math.sin(this.taxiYaw);
    const fz = Math.cos(this.taxiYaw);
    const hb = m.wheelBaseHalf;
    const tr = m.parts.track;
    // kolejność: lewy przód, prawy przód, lewy tył, prawy tył (lewa strona = +x auta)
    for (let i = 0; i < 4; i++) {
      const along = i < 2 ? hb : -hb;
      const side = i % 2 === 0 ? tr : -tr;
      w[i] = tr === 0 && i % 2 === 1 ? w[i - 1] : getTerrainHeight(this.taxiX + fx * along + fz * side, this.taxiZ + fz * along - fx * side);
    }
    const mean = (w[0] + w[1] + w[2] + w[3]) / 4;
    g.grade = (w[0] + w[1] - w[2] - w[3]) / (4 * hb);
    g.bank = tr > 0 ? (w[0] + w[2] - w[1] - w[3]) / (4 * tr) : 0;
    // skręcenie: na nierównym jedno koło wisi, a sąsiednie się chowa
    g.twist = (w[0] - w[1] - w[2] + w[3]) / 4;
    g.h = Math.max(mean, getTerrainHeight(this.taxiX, this.taxiZ) - 0.1);
  }

  /** Koła obrysu auta: (bok, wzdłuż, promień) — 2–3 na długości i małe w narożnikach. */
  private carCircles(): ReadonlyArray<readonly [number, number, number]> {
    const m = this.taxiModel;
    if (!m.circles) {
      const hx = m.hx ?? 1;
      const hz = m.hz ?? 2;
      const oz = m.oz ?? 0;
      const r = Math.min(hx, hz);
      const half = hz - r;
      const list: Array<[number, number, number]> = hz * 2 > 4.2 ? [[0, oz - half, r], [0, oz, r], [0, oz + half, r]] : [[0, oz - half, r], [0, oz + half, r]];
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) list.push([sx * (hx - 0.2), oz + sz * (hz - 0.2), 0.2]);
      m.circles = list;
    }
    return m.circles;
  }

  /** Czy auto gracza w (x, z, yaw) zachodzi na ścianę (maska 1) albo na kogoś (maska 2). */
  private carBlocked(x: number, z: number, yaw: number): number {
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    let hit = 0;
    for (const [side, along, r] of this.carCircles()) {
      const cx = x + sin * along + cos * side;
      const cz = z + cos * along - sin * side;
      if (this.collision.overlaps(cx, cz, r, GROUND, true, 0.08)) hit |= 1;
      // głęboka woda zatrzymuje auto jak ściana
      if (cx < SEA_ZONE_X && seaDepth(cx, cz) > 0.32) hit |= 1;
      if (this.dynAt(cx, cz, r - 0.08).hit) hit |= 2;
    }
    return hit;
  }

  /** Jedna porcja ruchu auta gracza: przesunięcie, wypchnięcie kółek z przeszkód, ślizg lub odbicie. */
  private driveStep(dt: number): void {
    const m = this.taxiModel;
    const car = this.car;
    const oldYaw = this.taxiYaw;
    let yaw = oldYaw + car.r * dt;
    let fx = Math.sin(yaw);
    let fz = Math.cos(yaw);
    const prevX = this.taxiX;
    const prevZ = this.taxiZ;
    const vx = fx * car.u + fz * car.v;
    const vz = fz * car.u - fx * car.v;
    let nx = prevX + vx * dt;
    let nz = prevZ + vz * dt;
    let pushX = 0;
    let pushZ = 0;
    let vehicle = -1;
    const circles = this.carCircles();
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < circles.length; i++) {
        const side = circles[i][0];
        const along = circles[i][1];
        const r = circles[i][2];
        const cx = nx + fx * along + fz * side;
        const cz = nz + fz * along - fx * side;
        const d = this.dynAt(cx, cz, r);
        if (d.vehicle >= 0) vehicle = d.vehicle;
        this.collision.resolveCircle(d.x, d.z, r, GROUND, true);
        const dx = this.collision.out.x - cx;
        const dz = this.collision.out.z - cz;
        nx += dx;
        nz += dz;
        pushX += dx;
        pushZ += dz;
      }
    }
    const push = Math.hypot(pushX, pushZ);
    const speed = Math.hypot(vx, vz);
    const ex = push > 0.002 ? pushX / push : 0;
    const ez = push > 0.002 ? pushZ / push : 0;
    // jak bardzo jedziemy w przeszkodę: 1 = czołowo, 0 = wzdłuż ściany
    let impact = push > 0.002 && speed > 0.01 ? Math.max(0, -(vx * ex + vz * ez) / speed) : 0;
    // przy ślizgu nos sam ustawia się wzdłuż ściany
    if (impact > 0 && impact < 0.82) yaw += Math.sign(fz * ex - fx * ez) * Math.sign(car.u) * impact * 4 * dt;

    // ściana ani człowiek nie mogą zostać najechani: najpierw bez obrotu, w klinie wracamy na miejsce
    const oz = m.oz ?? 0;
    const before = this.carBlocked(prevX, prevZ, oldYaw);
    const blocked = (x: number, z: number, a: number): boolean =>
      (this.carBlocked(x, z, a) & ~before) !== 0 ||
      this.ambientLife.walkerUnder(x + Math.sin(a) * oz, z + Math.cos(a) * oz, a, m.hx ?? 1, m.hz ?? 2, prevX + Math.sin(oldYaw) * oz, prevZ + Math.cos(oldYaw) * oz);
    if (blocked(nx, nz, yaw)) {
      yaw = oldYaw;
      if (blocked(nx, nz, yaw)) {
        nx = prevX;
        nz = prevZ;
        impact = 1;
      }
    }
    fx = Math.sin(yaw);
    fz = Math.cos(yaw);

    if (impact > 0.3) {
      const hit = speed * impact;
      if (hit > 4.5 && this.crashCooldown <= 0) {
        this.crashCooldown = 0.55;
        this.crashCount++;
        const strength = clamp(hit / 22, 0.18, 1);
        this.cameraShake(0.1 + 0.24 * strength, 0.28);
        audioEngine.playCollision(strength);
        this.taxiBounceVel -= 0.45 * strength;
      }
      if (vehicle >= 0) this.ambientLife.hitVehicle(vehicle);
    }
    if (impact > 0.82) {
      // blacha pochłania uderzenie: auto staje, cofa się najwyżej o krok i od razu słucha kierownicy
      const preSpd = car.u;
      if (Math.abs(preSpd) > 2.5) {
        car.u = -Math.sign(preSpd) * Math.min(1.3, Math.abs(preSpd) * 0.06);
        this.vehicleFx.kick(Math.sign(preSpd) * clamp(Math.abs(preSpd) / 60, 0.03, 0.09));
      } else {
        car.u = 0;
      }
      car.v = 0;
      // nos oparty o ścianę daje się odkręcić samym gazem i kierownicą
      car.r = this.carInput.throttle !== 0 ? car.steer * 0.9 * Math.sign(this.carInput.throttle) : 0;
    } else if (impact > 0) {
      // ślizg wzdłuż przeszkody: znika tylko składowa w ścianę
      const dot = vx * ex + vz * ez;
      const keep = Math.exp(-1.6 * impact * dt);
      const sx = (vx - dot * ex) * keep;
      const sz = (vz - dot * ez) * keep;
      car.u = sx * fx + sz * fz;
      car.v = sx * fz - sz * fx;
      // odrywać się od ściany wolno bez oporu, tylko wkręcanie się w nią gaśnie
      if (car.r * (fz * ex - fx * ez) * Math.sign(car.u) < 0) car.r *= Math.exp(-6 * dt);
    }

    nx = clamp(nx, -CAPITAL_WORLD_HALF + 6, CAPITAL_WORLD_HALF - 6);
    nz = clamp(nz, -CAPITAL_WORLD_HALF + 6, CAPITAL_WORLD_HALF - 6);
    // głębia pod przodem (tyłem przy cofaniu) i środkiem; płycej niż dotąd zawsze wolno
    const dir = car.u >= 0 ? 1.9 : -1.9;
    const next = this.carDepth(nx, nz, fx * dir, fz * dir);
    // w Eksploracji dolinę da się objechać także po dnie rzeki, ale nie morze i górskie jeziora
    const maxCarDepth = this.explorationMode && nx >= SEA_ZONE_X && !inMassif(nx, nz) ? 999 : TAXI_MAX_DEPTH;
    const nose = car.u >= 0 ? 1.5 : -1.5;
    if (this.cliffBlocks(prevX + fx * nose, prevZ + fz * nose, nx + fx * nose, nz + fz * nose, this.playerY)) {
      // ściana skalna: auto odbija się od niej jak od muru, zamiast wjeżdżać pionowo z rozpędu
      const hit = Math.abs(car.u);
      if (hit > 4.5 && this.crashCooldown <= 0) {
        this.crashCooldown = 0.55;
        this.crashCount++;
        this.cameraShake(0.1 + 0.24 * clamp(hit / 22, 0.18, 1), 0.28);
        audioEngine.playCollision(clamp(hit / 22, 0.18, 1));
      }
      car.u = -Math.sign(car.u) * Math.min(1.3, hit * 0.06);
      car.v = 0;
      this.taxiYaw = wrapAngle(yaw);
    } else if (next <= maxCarDepth || next < this.carDepth(prevX, prevZ, fx * dir, fz * dir)) {
      this.taxiX = nx;
      this.taxiZ = nz;
      this.taxiYaw = wrapAngle(yaw);
    } else {
      car.u *= Math.exp(-9 * dt);
      car.v = car.r = 0;
      if (Math.abs(car.u) < 0.5) car.u = 0;
    }
  }

  /** Czy krok (auta: ruch zderzaka) z a do b to wjazd pod niemal pionową ścianę: skałę, przyczółek mostu, lico zapory. */
  private cliffBlocks(ax: number, az: number, bx: number, bz: number, y: number): boolean {
    if (inMassif(bx, bz)) return massifBlocks(ax, az, bx, bz);
    const run = Math.hypot(bx - ax, bz - az);
    if (run < 1e-4) return false;
    const probe = Math.max(run, 0.6);
    const top = getTerrainHeight(ax + ((bx - ax) / run) * probe, az + ((bz - az) / run) * probe);
    return top - Math.max(getTerrainHeight(ax, az), y) > probe * 1.8 && !inMountainGully(ax, az);
  }

  private carDepth(x: number, z: number, dx: number, dz: number): number {
    return this.waterAt(x + dx, z + dz) - Math.min(getTerrainHeight(x, z), getTerrainHeight(x + dx, z + dz));
  }

  /** Ratunek: kilka sekund z gazem w dole albo w klinie → auto ląduje na najbliższym wolnym miejscu. */
  private rescueStuckCar(dt: number, throttle: number): void {
    if (Math.abs(throttle) < 0.5 || this.taxiAirborne || Math.hypot(this.taxiX - this.carStuckX, this.taxiZ - this.carStuckZ) > 2.5) {
      this.carStuckX = this.taxiX;
      this.carStuckZ = this.taxiZ;
      // krótkie puszczenie gazu (zmiana W na S) nie zeruje licznika
      this.carStuck = Math.abs(throttle) < 0.5 ? Math.max(0, this.carStuck - dt * 2) : 0;
      return;
    }
    this.carStuck += dt;
    if (this.carStuck < 4) return;
    this.carStuck = 0;
    const x = this.taxiX;
    const z = this.taxiZ;
    const yaw = this.taxiYaw;
    const ground = getTerrainHeight(x, z);
    let walls = 0;
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      if (getTerrainHeight(x + Math.sin(a) * 5, z + Math.cos(a) * 5) > ground + 1.3) walls++;
    }
    const fx = Math.sin(yaw) * 0.6;
    const fz = Math.cos(yaw) * 0.6;
    const pinned = this.carBlocked(x + fx, z + fz, yaw) !== 0 && this.carBlocked(x - fx, z - fz, yaw) !== 0;
    if (walls < 5 && !pinned) return;
    let best = -Infinity;
    let bx = x;
    let bz = z;
    for (let r = 5; r <= 20; r += 3) {
      for (let i = 0; i < 16; i++) {
        const a = yaw + Math.PI + (i * Math.PI) / 8;
        const px = x + Math.sin(a) * r;
        const pz = z + Math.cos(a) * r;
        const h = getTerrainHeight(px, pz);
        const score = Math.min(h - ground, 4) * 2 - r * 0.3;
        if (score <= best || this.carBlocked(px, pz, yaw) !== 0 || this.currentWaterHeight - h > TAXI_MAX_DEPTH) continue;
        best = score;
        bx = px;
        bz = pz;
      }
    }
    if (best === -Infinity) return;
    this.taxiX = bx;
    this.taxiZ = bz;
    this.taxiY = this.taxiGroundPrev = getTerrainHeight(bx, bz);
    this.taxiVelY = 0;
    resetCar(this.car);
    this.vehicleFx.lift();
  }

  private getActiveGpsTarget(): { x: number; z: number; color: number } | null {
    if (this.rallyStage) {
      const gate = this.rallyStage.gates[this.rallyGateIndex];
      if (gate) return { x: gate.x, z: gate.z, color: 0xff6b24 };
    }
    if (this.courierJob) {
      return { x: this.courierJob.destX, z: this.courierJob.destZ, color: 0x4ad6ff };
    }
    if (this.taxiFare) {
      return { x: this.taxiFare.destX, z: this.taxiFare.destZ, color: 0xffb830 };
    }
    if (this.jobMarker) return { ...this.jobMarker, color: 0x7ee08a };
    if (this.gpsWaypoint) {
      return { x: this.gpsWaypoint.x, z: this.gpsWaypoint.z, color: 0xffb830 };
    }
    if (this.objectiveMarker) return { ...this.objectiveMarker, color: 0xff7a3a };
    return null;
  }

  private updateGpsVisual(): void {
    if (this.cinematicActive) return;
    const target = this.getActiveGpsTarget();
    const ox = this.taxiBoarded ? this.taxiX : this.playerX;
    const oz = this.taxiBoarded ? this.taxiZ : this.playerZ;

    // Ręczny punkt GPS znika sam po dojechaniu < 14 u
    if (this.gpsWaypoint && !this.rallyStage && !this.courierJob && !this.taxiFare) {
      if (Math.hypot(this.gpsWaypoint.x - ox, this.gpsWaypoint.z - oz) < 14) {
        const arrived = this.gpsWaypoint;
        this.gpsWaypoint = null;
        this.callbacks.onGpsArrived?.(arrived);
      }
    }

    if (!target || this.currentInterior !== null) {
      navRoute.clear();
      this.taxiBeacon.visible = false;
      for (const ch of this.gpsStrip.chevrons) ch.visible = false;
      return;
    }

    const ty = Math.max(getTerrainHeight(target.x, target.z), this.currentWaterHeight);
    this.taxiBeacon.position.set(target.x, ty, target.z);
    this.taxiBeacon.visible = true;
    const pulse = 1 + 0.14 * Math.sin(this.elapsed * 3.6);
    this.taxiBeacon.getObjectByName('ring')?.scale.set(pulse, pulse, 1);
    this.taxiBeacon.scale.set(pulse, 1, pulse);

    const dx = target.x - ox;
    const dz = target.z - oz;
    const totalDist = Math.hypot(dx, dz);
    // Z bliska słup gaśnie, żeby nie zasłaniał postaci; zostaje pierścień na ziemi.
    const far = THREE.MathUtils.smoothstep(totalDist, 9, 32);
    for (const [name, opacity] of [['pillar', BEACON_PILLAR], ['core', BEACON_CORE]] as const) {
      const mesh = this.taxiBeacon.getObjectByName(name) as THREE.Mesh;
      mesh.visible = far > 0.01;
      (mesh.material as THREE.ShaderMaterial).uniforms.uOpacity.value = opacity * far;
    }
    if (totalDist < 6) {
      for (const ch of this.gpsStrip.chevrons) ch.visible = false;
      return;
    }
    const yaw = Math.atan2(dx, dz);
    // za kierownicą strzałki prowadzą drogami; rajd ma własne bramki na wprost
    if (this.taxiBoarded && !this.rallyStage) navRoute.update(ox, oz, this.taxiYaw, target.x, target.z, this.elapsed);
    else navRoute.clear();
    const guided = navRoute.active;
    const spacing = guided ? 11 : Math.max(5.5, Math.min(18, totalDist / (GPS_CHEVRON_COUNT + 1)));
    const phase = (this.elapsed * 4.5) % 1;

    for (let i = 0; i < GPS_CHEVRON_COUNT; i++) {
      const mesh = this.gpsStrip.chevrons[i];
      const mat = this.gpsStrip.mats[i];
      const d = (i + 0.5 + phase) * spacing;
      if (guided ? !navRoute.ahead(d, NAV_POINT) : d > totalDist - 4) {
        mesh.visible = false;
        continue;
      }
      // na drodze strzałki leżą na prawym pasie, nie na osi
      const nx = guided ? NAV_POINT.x - NAV_POINT.tz * 2.2 : ox + (dx / totalDist) * d;
      const nz = guided ? NAV_POINT.z + NAV_POINT.tx * 2.2 : oz + (dz / totalDist) * d;
      const ny = Math.max(getTerrainHeight(nx, nz), this.currentWaterHeight) + 0.22;
      mesh.position.set(nx, ny, nz);
      mesh.rotation.y = guided ? Math.atan2(NAV_POINT.tx, NAV_POINT.tz) : yaw;
      mesh.scale.setScalar(this.taxiBoarded ? 1 : 0.45);
      mesh.visible = true;
      const wave = 0.5 + 0.5 * Math.sin(this.elapsed * 7 - i * 0.65);
      const fade = Math.min(1, d / 12) * Math.min(1, ((guided ? GPS_CHEVRON_COUNT * spacing : totalDist) - d) / (guided ? 60 : 14));
      mat.color.setHex(target.color);
      mat.opacity = (0.28 + 0.62 * wave) * Math.max(0.25, fade);
    }
  }

  private updateTaxiVisual(dt: number): void {
    const m = this.taxiModel;
    const parts = m.parts;
    const ground = this.carGround;
    this.sampleCarGround();
    // resory uginają samo nadwozie; motocykl nie ma go osobno, więc siada cały
    const bounce = this.taxiBoarded && !parts.body ? this.taxiBounce : 0;
    const visY = this.taxiBoarded ? Math.max(ground.h, this.taxiY) + bounce : ground.h;
    const air = this.taxiAirborne;
    const targetPitch = air
      ? -clamp(Math.atan2(this.taxiVelY, Math.max(10, Math.abs(this.taxiSpeed))) * 0.65, -0.35, 0.35)
      : -Math.atan(ground.grade);
    const pitch0 = this.taxiPitch;
    const roll0 = this.taxiRoll;
    const settleDt = this.taxiBoarded ? Math.max(dt, 0.016) : 1;
    this.taxiPitch = damp(pitch0, targetPitch, air ? 4 : 20, settleDt);
    this.taxiRoll = damp(roll0, air ? roll0 * 0.6 : Math.atan(ground.bank), air ? 1.5 : 20, settleDt);
    m.group.position.set(this.taxiX, visY, this.taxiZ);
    m.group.rotation.set(this.taxiPitch, this.taxiYaw, this.taxiRoll, 'YXZ');
    if (this.taxiBoarded && !air) this.vehicleFx.follow(this.taxiPitch - pitch0, this.taxiRoll - roll0);
    // każde koło dosięga ziemi z osobna
    const twist = air ? -0.05 : clamp(ground.twist, -0.1, 0.1);
    for (const list of [m.frontPivots, parts.rearWheels]) {
      for (const w of list) {
        const rest: number = (w.userData.restY ??= w.position.y);
        const along = list === m.frontPivots ? 1 : -1;
        w.position.y = rest + (air ? twist : parts.track > 0 ? twist * along * Math.sign(w.position.x) : 0);
      }
    }
    const car = this.car;
    const locked = this.taxiBoarded && this.carInput.handbrake;
    for (const w of m.wheels) {
      if (!locked || !parts.rearWheels.includes(w)) w.rotation.x += (car.u * dt) / m.wheelRadius;
    }
    for (const p of m.frontPivots) p.rotation.y = car.delta;
    const tail = playerVehicleMats.tail as THREE.MeshBasicMaterial;
    if (this.taxiBoarded) {
      this.vehicleFx.drive(dt, car, CAR_SPECS[m.id], parts, tail, m.leanPivot, this.taxiX, this.taxiZ, this.taxiYaw, this.carSurface, this.taxiAirborne, this.weatherKind === 'rain', this.taxiBounce);
    } else {
      this.vehicleFx.settle(parts);
      m.leanPivot.rotation.z = 0;
      tail.color.setHex(0xd42a1e);
    }
    const pixelScale = this.renderer.domElement.height / (2 * Math.tan((this.camera.fov * Math.PI) / 360));
    this.vehicleFx.update(dt, pixelScale, 1 - 0.8 * this.nightFactor);
    const night = this.nightFactor;
    const beamMult = this.highBeam ? 2.4 : 1.0;
    m.headLight.intensity = (this.taxiBoarded ? 30 + 90 * night : 6 + 30 * night) * beamMult;
    m.headLight.distance = this.highBeam ? 96 : 48;
    m.headLight.angle = this.highBeam ? 0.68 : 0.5;
    if (m.rider) m.rider.visible = this.taxiBoarded;
    m.beamMat.uniforms.uOpacity.value = ((this.taxiBoarded ? 0.05 : 0.02) + 0.08 * night) * (this.highBeam ? 2.1 : 1.0);
    for (const cone of m.beamCones) {
      cone.scale.set(this.highBeam ? 1.35 : 1, this.highBeam ? 1.6 : 1, this.highBeam ? 1.35 : 1);
    }
    this.updateGpsVisual();
  }

  private boardHandcar(): void {
    if (this.handcarBoarded || this.boatBoarded || this.taxiBoarded || this.currentInterior !== null || (!this.explorationMode && this.waterLevelValue > 2)) return;
    this.setHandcarBoarded(true);
    this.velX = 0;
    this.velZ = 0;
    this.dodgeTimer = 0;
    this.stepDistance = 0;
    this.keys.clear();
    this.rail.sample(this.handcarS, this.railSample);
    // kamera za plecami, w stronę dłuższego odcinka toru
    const face = this.handcarS < this.rail.total * 0.5 ? this.railSample.yaw : this.railSample.yaw + Math.PI;
    this.camYaw = wrapAngle(face + Math.PI);
    this.camDistTarget = 12.5;
    this.placeOnHandcar();
    this.activeTarget = this.computeActiveTarget(null);
  }

  private disembarkHandcar(): void {
    if (!this.handcarBoarded) return;
    this.setHandcarBoarded(false);
    this.keys.clear();
    this.rail.sample(this.handcarS, this.railSample);
    const { x, z, yaw } = this.railSample;
    // obok toru, na pokładzie estakady (strona bez przeszkody)
    let bestX = x;
    let bestZ = z;
    for (const side of [1.4, -1.4]) {
      const nx = x + Math.cos(yaw) * side;
      const nz = z - Math.sin(yaw) * side;
      if (!this.collision.overlaps(nx, nz, PLAYER_RADIUS_OUTSIDE, this.footMask(nx, nz))) {
        bestX = nx;
        bestZ = nz;
        break;
      }
    }
    this.playerX = bestX;
    this.playerZ = bestZ;
    const terrain = getTerrainHeight(bestX, bestZ);
    this.playerY = this.waterLevelValue <= 2 ? Math.max(terrain, this.rail.walkableY(bestX, bestZ) ?? terrain) : terrain;
    this.camDistTarget = OUTSIDE_CAM_DISTANCE;
    this.stepDistance = 0;
    this.activeTarget = this.computeActiveTarget(null);
  }

  private placeOnHandcar(): void {
    this.rail.sample(this.handcarS, this.railSample);
    this.playerX = this.railSample.x;
    this.playerZ = this.railSample.z;
    this.playerY = this.rail.deckY(this.handcarS) + 0.68;
    this.playerHeading = this.railSample.yaw;
    this.exterior.playerGroup.position.set(this.playerX, this.playerY, this.playerZ);
    this.exterior.playerGroup.rotation.y = this.playerHeading;
  }

  private updateHandcarVisual(): void {
    const s = this.handcarS;
    this.rail.sample(s, this.railSample);
    const m = this.handcarModel;
    m.group.position.set(this.railSample.x, this.rail.deckY(s) + 0.13, this.railSample.z);
    const pitch = -Math.atan2(this.rail.deckY(s + 1.2) - this.rail.deckY(s - 1.2), 2.4);
    m.group.rotation.set(pitch, this.railSample.yaw, 0);
    const swing = Math.sin(this.handcarPump);
    m.lever.rotation.x = swing * HANDCAR_LEVER_SWING;
    for (const w of m.wheels) w.rotation.x = s / 0.34;
    m.poseRider(swing);
    const seen = Math.hypot(this.playerX - this.railSample.x, this.playerZ - this.railSample.z) < Math.min(ATMOSPHERE.uAtRange.value + 60, 700);
    for (const c of m.group.children) if (!(c as THREE.Light).isLight) c.visible = seen;
    m.rider.visible = this.handcarBoarded;
  }

  /** Czy coś ruchomego stoi na torze w punkcie `s` (tylko tam, gdzie pokład jest nisko). */
  private trackBlocked(s: number): boolean {
    if (s <= 0 || s >= this.rail.total) return false;
    this.rail.sample(s, this.railSample);
    const { x, z } = this.railSample;
    const height = this.rail.deckY(s) - getTerrainHeight(x, z);
    if (height > 2.8) return false;
    if (this.pushDynamic(x, z, 0.7, GROUND).hit) return true;
    return height < 1.8 && this.enemies.some((e) => e.alive && e.rig.root.visible && Math.hypot(e.x - x, e.z - z) < e.traits.radius + 0.7);
  }

  /** W pompuje w stronę, w którą patrzy kamera, S w przeciwną (hamuje, gdy drezyna jedzie). */
  private stepHandcar(dt: number): void {
    const k = this.keys;
    let input = 0;
    if (k.has('KeyW')) input += 1;
    if (k.has('KeyS')) input -= 1;
    input = clamp(input - this.padMoveY, -1, 1);
    this.rail.sample(this.handcarS, this.railSample);
    const look = -Math.sin(this.camYaw) * Math.sin(this.railSample.yaw) - Math.cos(this.camYaw) * Math.cos(this.railSample.yaw);
    const throttle = input * (look >= 0 ? 1 : -1);
    const maxSpeed = this.isRunHeld() ? HANDCAR_RUN_SPEED : HANDCAR_MAX_SPEED;

    if (throttle !== 0) {
      const braking = this.handcarSpeed * throttle < 0;
      const accel = braking ? 15 : 7.5 * (0.7 + 0.5 * Math.abs(Math.sin(this.handcarPump)));
      this.handcarSpeed = clamp(this.handcarSpeed + throttle * accel * dt, -maxSpeed, maxSpeed);
    } else {
      this.handcarSpeed *= Math.exp(-0.4 * dt);
      if (Math.abs(this.handcarSpeed) < 0.08) this.handcarSpeed = 0;
    }

    const prev = this.handcarS;
    // przeszkoda na torze: hamulec, zanim do niej dojedzie
    if (this.handcarSpeed !== 0) {
      const sign = Math.sign(this.handcarSpeed);
      const reach = 1.8 + (this.handcarSpeed * this.handcarSpeed) / 24;
      for (let d = 1.8; d <= reach + 0.4; d += 0.6) {
        if (!this.trackBlocked(prev + sign * d)) continue;
        this.handcarSpeed = d <= 2.4 ? 0 : sign * Math.max(0, Math.abs(this.handcarSpeed) - 30 * dt);
        break;
      }
    }
    this.handcarS = clamp(prev + this.handcarSpeed * dt, 0, this.rail.total);
    if (this.handcarS === 0 || this.handcarS === this.rail.total) this.handcarSpeed = 0;
    const moved = Math.abs(this.handcarS - prev);
    this.handcarPump += moved * 0.5 + (throttle !== 0 ? 2.4 * dt : 0);
    this.stepDistance += moved;
    if (this.stepDistance >= 3.4) {
      this.stepDistance = 0;
      this.callbacks.onStep('wood');
    }

    this.placeOnHandcar();
    this.updateHandcarVisual();
    this.updateRegion(getRegionAt(this.playerX, this.playerZ));
    this.activeTarget = this.computeActiveTarget(this.activeTarget);
    this.updateSun();
    this.syncExterior(dt);
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  Pora dnia
  // ═══════════════════════════════════════════════════════════════════════════

  private updateTimeOfDay(dt: number): void {
    // czas płynie tylko na zewnątrz
    if (this.currentInterior === null) this.hour = (this.hour + dt * DAY_HOURS_PER_SEC) % 24;
    const ahead = (this.hour - this.hourShown + 24) % 24;
    // po przeskoku (T) niebo przewija się w ok. sekundę; zwykły upływ czasu jest natychmiastowy
    this.hourShown = ahead < 0.05 ? this.hour : (this.hourShown + ahead * (1 - Math.exp(-3 * dt))) % 24;
    this.computeTimeOfDay();
  }

  private computeTimeOfDay(): void {
    const h = this.hourShown;
    let i = 0;
    while (i < DAY_KEYS.length - 2 && h >= DAY_KEYS[i + 1].hour) i++;
    const a = DAY_KEYS[i];
    const b = DAY_KEYS[i + 1];
    const k = clamp((h - a.hour) / Math.max(0.001, b.hour - a.hour), 0, 1);
    const mix = (x: number, y: number): number => x + (y - x) * k;
    const color = (out: THREE.Color, x: number, y: number): void => {
      out.setHex(x).lerp(_todColor.setHex(y), k);
    };
    const az = a.az + angleDelta(a.az, b.az) * k;
    const el = mix(a.el, b.el);
    const flat = Math.sqrt(Math.max(0, 1 - el * el));
    this.todSunDir.set(Math.sin(az) * flat, el, Math.cos(az) * flat);
    color(this.todSunTint, a.sunTint, b.sunTint);
    color(this.todHemiTint, a.hemiTint, b.hemiTint);
    color(this.todFogTint, a.fogTint, b.fogTint);
    color(this.todZenith, a.zenith, b.zenith);
    color(this.todHorizon, a.horizon, b.horizon);
    this.todSunMul = mix(a.sunMul, b.sunMul);
    this.todHemiMul = mix(a.hemiMul, b.hemiMul);
    this.todFogMul = mix(a.fogMul, b.fogMul);
    this.todExpoMul = mix(a.expoMul, b.expoMul);
    this.nightFactor = mix(a.night, b.night);
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  Gamepad
  // ═══════════════════════════════════════════════════════════════════════════

  private isRunHeld(): boolean {
    return this.padRun || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
  }

  /** Dotyk idzie tymi samymi torami co pad: gałka, gaz, hamulec i bieg. */
  private applyTouch(): void {
    if (!IS_MOBILE || !this.inputEnabled || this.pausedFlag) return;
    const t = this.touch;
    this.padMoveX = clamp(this.padMoveX + t.moveX, -1, 1);
    // w aucie gałka tylko skręca, gazem i hamulcem są pedały
    if (!this.taxiBoarded) this.padMoveY = clamp(this.padMoveY + t.moveY, -1, 1);
    this.padRun = this.padRun || t.run;
    this.padGas = Math.max(this.padGas, t.gas);
    this.padBrake = Math.max(this.padBrake, t.brake);
    const flying = this.plane.flying;
    this.plane.touchRoll = flying ? t.moveX : 0;
    this.plane.touchPull = flying ? t.moveY : 0;
  }

  /** Obrót kamery palcem; przesunięcie w pikselach CSS. */
  rotateCameraBy(dx: number, dy: number): void {
    if (!this.inputEnabled || this.pausedFlag || this.disposed) return;
    this.camYaw = wrapAngle(this.camYaw - dx * 0.005 * this.mouseSensitivity);
    this.tiltCamera((this.invertY ? -dy : dy) * 0.0035 * this.mouseSensitivity);
    this.lastManualCamTime = this.elapsed;
  }

  /** Przybliżanie dwoma palcami (mnożnik odległości kamery). */
  zoomCameraBy(factor: number): void {
    if (!this.inputEnabled || this.pausedFlag || this.disposed || !(factor > 0)) return;
    const inside = this.currentInterior !== null;
    this.camDistTarget = clamp(
      this.camDistTarget * factor,
      inside ? INSIDE_ZOOM_MIN : OUTSIDE_ZOOM_MIN,
      inside ? INSIDE_ZOOM_MAX : OUTSIDE_ZOOM_MAX,
    );
  }

  /** Czym gracz teraz steruje — od tego zależy zestaw przycisków na telefonie. */
  get controlMode(): ControlMode {
    if (this.transitActive) return 'transit';
    if (this.currentInterior) return this.currentInterior === 'kopalnia_s47' && this.minecarts?.isBoarded ? 'minecart' : 'foot';
    if (this.plane.flying) return 'plane';
    if (this.flyMode) return 'fly';
    if (this.boatBoarded) return 'boat';
    if (this.handcarBoarded) return 'handcar';
    if (this.massifRide !== null) return 'ride';
    if (this.taxiBoarded) return 'car';
    return 'foot';
  }

  /**
   * Lewa gałka = ruch (także łódź i drezyna), prawa = kamera z krzywą nieliniową;
   * LB + prawa gałka Y = zoom; A interakcja, B unik, X/RT atak, Y sonar, LB/L3 bieg.
   * Nawigacja UI (Select = mapa, Start = opcje, D-Pad = leczenie/radio/kodeks/sklep) jest w GamepadManager.
   */
  private pollGamepad(dt: number): void {
    const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
    let pad: Gamepad | null = null;
    for (const p of pads) {
      if (p && p.connected) {
        pad = p;
        break;
      }
    }
    this.padMoveX = 0;
    this.padMoveY = 0;
    this.padRun = false;
    this.padGas = 0;
    this.padBrake = 0;
    if (!pad) {
      this.padButtons.length = 0;
      return;
    }
    const down = pad.buttons.map((b) => b.pressed || b.value > 0.5);
    const was = this.padButtons;
    this.padButtons = down;
    if (!this.inputEnabled || this.pausedFlag) return;
    const axis = (i: number): number => {
      const v = pad?.axes[i] ?? 0;
      return Math.abs(v) < PAD_DEADZONE ? 0 : (v - Math.sign(v) * PAD_DEADZONE) / (1 - PAD_DEADZONE);
    };
    // Krzywa nieliniowa: precyzja przy małych wychyleniach, pełna szybkość przy dużych.
    const curve = (v: number): number => Math.sign(v) * v * v;
    this.padMoveX = axis(0);
    this.padMoveY = axis(1);
    // spusty jako analogowy gaz i hamulec w aucie
    this.padGas = pad.buttons[7]?.value ?? 0;
    this.padBrake = pad.buttons[6]?.value ?? 0;
    this.padRun = !!(down[4] || down[10]);
    const lx = curve(axis(2));
    const ly = curve(axis(3));
    if (lx !== 0) this.camYaw = wrapAngle(this.camYaw - lx * 2.6 * this.mouseSensitivity * dt);
    if (ly !== 0) {
      // LB + prawa gałka Y = zoom kamery (bez zmiany pochylenia).
      if (down[4] && !down[10]) {
        const inside = this.currentInterior !== null;
        const min = inside ? INSIDE_ZOOM_MIN : OUTSIDE_ZOOM_MIN;
        const max = inside ? INSIDE_ZOOM_MAX : OUTSIDE_ZOOM_MAX;
        this.camDistTarget = clamp(this.camDistTarget * Math.exp(-ly * 2.4 * dt), min, max);
      } else {
        const pitchLy = this.invertY ? -ly : ly;
        this.tiltCamera(pitchLy * 1.6 * this.mouseSensitivity * dt);
      }
    }
    const pressed = (i: number): boolean => !!down[i] && !was[i];
    if (pressed(0)) this.interact();
    if (pressed(1)) this.triggerDodge();
    if (this.taxiBoarded) {
      if (pressed(2)) this.startTaxiFare();
    } else if (pressed(2) || pressed(7)) this.attackWithActiveWeapon();
    if (pressed(3)) this.triggerSonar();
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  Post-processing
  // ═══════════════════════════════════════════════════════════════════════════

  private initPostProcessing(): void {
    try {
      this.pipeline = new PostPipeline(this.renderer);
    } catch (err) {
      console.warn('GameEngine: post-processing niedostępny, zostaje zwykły render.', err);
      this.pipeline = null;
    }
  }

  private renderFrame(): void {
    this.renderer.info.reset();
    // pod ziemią też: tłum górników korzysta z tego samego odcinania
    if (this.exterior.group.visible || this.currentInterior === 'kopalnia_s47') updateInstanceCulling(this.camera, this.sunLight);
    updateSceneMatrices(this.scene);
    this.updateNearPlane();
    if (this.pipeline) this.pipeline.render(this.scene, this.camera, this.elapsed);
    else this.renderer.render(this.scene, this.camera);
    this.hdr.present();
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  Rozmiar / render
  // ═══════════════════════════════════════════════════════════════════════════

  private resize(): void {
    if (this.disposed) return;
    const canvas = this.renderer.domElement;
    // w trybie HDR canvas jest większy od obrazu, więc rozmiar bierzemy z kontenera
    const host = canvas.parentElement ?? canvas;
    const w = host.clientWidth || window.innerWidth || 1280;
    const h = host.clientHeight || window.innerHeight || 720;
    if (w <= 0 || h <= 0) return;
    const baseDpr = Math.min(window.devicePixelRatio || 1, this.maxPixelRatio);
    const scale = this.effectiveResolutionScale(baseDpr, w, h);
    const dpr = Math.max(0.5, baseDpr * scale);
    if (this.sizeW === w && this.sizeH === h && this.baseDpr === baseDpr && this.dpr === dpr) return;
    this.sizeW = w;
    this.sizeH = h;
    this.baseDpr = baseDpr;
    this.applyRenderScale();
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }
}

export default GameEngine;
