/**
 * GameStore — stan ekspedycji, autozapis i jednokierunkowy przepływ danych
 * dla „Soli Zapomnienia: Kronika Zalanych”.
 *
 * Cały stan trwały mieści się w `SaveData` (localStorage:
 * `sol_zapomnienia_save_v1`). Stan ulotny (region, prompt, sonar, cel, mute)
 * żyje w `runtime` i jest dokładany do snapshotu.
 *
 * Użycie:
 *   import { gameStore } from './systems/GameStore';
 *   const unsub = gameStore.subscribe((snap) => console.log(snap.waterLevel));
 *   gameStore.collectArtifact('art_latarnia');
 *   const solved = gameStore.trySolveTestimony('art_latarnia', 'echo_1947', testimonies);
 *   gameStore.enterInterior('dom_matki');       // wnętrza 3D
 *   gameStore.exitInterior(-32, -301);
 *   gameStore.fastTravel(-20, -300, 'stary_przyplaw');
 */

import { cloneJobs, explorationJobs, normalizeJobs, type JobsState } from '../data/jobs';
import { clonePrl, createDefaultPrl, normalizePrl, type PrlState } from '../data/prlFun';
import { PLANE_PRICE, PLANE_STATE } from '../data/airport';
import {
  accrueAgriIncome,
  normalizeAgriState,
  type AgriState,
} from '../data/agriBusiness';
import {
  WORLD_HALF_SIZE,
  type BoatState,
  type CombatRuntime,
  type DayPhase,
  type EndingId,
  type EvidenceLinkDef,
  type GameSettings,
  type GameSnapshot,
  type HandcarState,
  type InteriorId,
  type InteractableTarget,
  type MinecartState,
  type NpcId,
  type PhotoEntry,
  type PlayerProgression,
  type RegionId,
  type SaveData,
  type ShopItemId,
  type SupplyItemId,
  type TaxiState,
  type VehicleId,
  type SkillKey,
  type SonarSignal,
  type StorylineId,
  type TestimonyDef,
  type TimeOfDayState,
  type WaterLevel,
  type WeatherKind,
  type WeaponId,
} from '../types/game';
import {
  WEAPONS,
  WEAPON_ORDER,
  WEAPON_UPGRADE_COSTS,
  CRAFT_RECIPES,
  SHOP_ITEMS,
  SUPPLY_ITEMS,
  SUPPLY_WEAPONS,
  SKILLS,
  SKILL_ORDER,
  VEHICLES,
  CLASSIC_ORDER,
  VEHICLE_ORDER,
  XP_THRESHOLDS,
  computeDerivedStats,
  createDefaultProgression,
  createDefaultSettings,
} from '../data/combat';
import { ARTIFACTS, ECHOES, RADIO_STATIONS } from '../data/world';
import { TESTIMONIES } from '../data/narrative';

export const SAVE_KEY = 'sol_zapomnienia_save_v1';
export const SAVE_VERSION = 1;
export const DEFAULT_WEATHER: WeatherKind = 'amber_dusk';
export const DEFAULT_RADIO_FREQ_MHZ = 91.4;
export const RADIO_MIN_MHZ = 87.5;
export const RADIO_MAX_MHZ = 108.0;

/** Kanoniczny punkt startowy ekspedycji (grobla w Starym Przypławiu). */
export const DEFAULT_SPAWN: Readonly<{ x: number; z: number }> = Object.freeze({
  x: -10,
  z: -330,
});

/** Łódź Józefa stoi zacumowana przy grobli, dopóki gra nie ustawi innej pozycji. */
export const DEFAULT_BOAT: Readonly<BoatState> = Object.freeze({
  x: 22,
  z: -264,
  yaw: 0.6,
  speed: 0,
  boarded: false,
});

/** Drezyna ręczna na torach przy Stacji. */
export const DEFAULT_HANDCAR: Readonly<HandcarState> = Object.freeze({
  x: 235,
  z: 36,
  t: 0,
  speed: 0,
  boarded: false,
  branchToTunnel: false,
});

export const DEFAULT_TIME_OF_DAY: Readonly<TimeOfDayState> = Object.freeze({
  hour: 16.5,
  phase: 'dusk',
});

const DAY_PHASES: readonly DayPhase[] = ['dawn', 'day', 'dusk', 'night'];
const MAX_PHOTOS = 36;
const QUOTA_TRIM_PHOTOS = 6;
const SHOP_ITEM_IDS: readonly ShopItemId[] = [
  'wodery',
  'wzmacniacz_sonaru',
  'flary_magnezowe',
  'mapa_skrytek',
];

const REGION_IDS: readonly RegionId[] = [
  'stary_przyplaw',
  'nowy_brzeg',
  'archipelag_kapliczek',
  'wiezienie_solne',
  'zatopiona_stacja',
  'solne_wyrobiska',
  'cmentarzysko_barek',
  'dno_rzeki',
  'tunel_kolejowy',
  'sanatorium_brzezina',
  'elektrownia_wodna',
  'las_utopionych',
  'cmentarz_parafialny',
  'osada_rybacka',
  'wyspa_radarowa',
  'zatopiona_katedra',
  'miasteczko_widmo',
  'bunkier_hydrologii',
  'wielki_most',
  'solna_pustynia',
  'autostrada_solna',
  'osada_szyb_7',
  'solnogrod',
];

const INTERIOR_IDS: readonly InteriorId[] = [
  'dom_matki',
  'zakrystia',
  'kino_baltyk',
  'wiezienie_blok',
  'nastawnia_stacji',
  'posterunek_mo',
  'latarnia_wnetrze',
  'zatopiony_kosciol',
  'apteka_nowy_brzeg',
  'szacht_solny',
  'wagon_pocztowy',
  'krypta_katedry',
  'archiwum_obiektu_04',
  'ratusz_nowy_brzeg',
  'sanatorium_hol',
  'turbinownia_zapory',
  'baza_radarowa_centrum',
  'podziemne_miasto',
  'kopalnia_s47',
  'capital_ratusz',
  'capital_kawiarnia',
  'capital_redakcja',
  'capital_podsluchownia',
  'capital_warsztat',
];

const NPC_IDS: readonly NpcId[] = [
  'jozef',
  'halina',
  'marek',
  'tomasz',
  'zofia',
  'wladyslaw',
  'irena',
  'leon',
  'kowalczyk',
  'stanislawa',
  'boleslaw',
  'henryk',
  'ryszard',
  'archiwista',
  'przeor',
  'jadwiga',
  'zieba',
  'borowski',
  'kret',
  'wanda',
  'kazimierz',
  'kowal',
  'maja',
  'helena',
  'sowa',
  'radecki',
  'bogdan',
];

const WEATHER_KINDS: readonly WeatherKind[] = ['mist', 'rain', 'amber_dusk', 'stillness', 'salt_storm'];
const ENDING_IDS: readonly EndingId[] = [
  'uwolnienie_matki',
  'zamiana_imion',
  'przerwanie_paktu',
  'wieczna_cisza',
  'pociag_widmo',
  'prawda_obiektu_04',
];
const WATER_LEVELS: readonly WaterLevel[] = [3, 2, 1, 0];

export const DEFAULT_SONAR: SonarSignal = Object.freeze({
  strength: 0,
  frequencyHz: 196,
  bearingRad: 0,
  nearestDist: Number.POSITIVE_INFINITY,
  pulseAge: Number.POSITIVE_INFINITY,
});

export interface XpGainResult {
  leveledUp: boolean;
  newLevel: number;
  newlyUnlockedWeapons: WeaponId[];
}

export interface EnemyDefeatResult extends XpGainResult {
  /** true tylko przy pierwszym zgłoszeniu danego spawnu. */
  defeated: boolean;
}

/** Najwyższy poziom wynika wprost z tabeli progów XP (indeks = poziom). */
export const MAX_LEVEL = Math.max(1, XP_THRESHOLDS.length);

export interface RuntimeState {
  currentRegion: RegionId;
  activeTarget: InteractableTarget | null;
  sonar: SonarSignal;
  boat: BoatState;
  handcar: HandcarState;
  weather: WeatherKind;
  timeOfDay: TimeOfDayState;
  radioFreqMhz: number;
  combat: CombatRuntime;
  objectiveText: string;
  muted: boolean;
  /** Kierunek patrzenia gracza w radianach (0 = północ mapy / -Z). Ulotny. */
  playerHeadingRad: number;
  taxi?: TaxiState;
  minecart?: MinecartState;
}

export type SnapshotOverrides = Partial<RuntimeState>;
export type StoreListener = (snapshot: GameSnapshot) => void;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isRegionId(value: unknown): value is RegionId {
  return typeof value === 'string' && (REGION_IDS as readonly string[]).includes(value);
}

function isNpcId(value: unknown): value is NpcId {
  return typeof value === 'string' && (NPC_IDS as readonly string[]).includes(value);
}

function isInteriorId(value: unknown): value is InteriorId {
  return typeof value === 'string' && (INTERIOR_IDS as readonly string[]).includes(value);
}

function isWeatherKind(value: unknown): value is WeatherKind {
  return typeof value === 'string' && (WEATHER_KINDS as readonly string[]).includes(value);
}

function clampRadioFreq(value: unknown, fallback = DEFAULT_RADIO_FREQ_MHZ): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.round(clamp(value, RADIO_MIN_MHZ, RADIO_MAX_MHZ) * 10) / 10;
}

/** Granica całego województwa (świat 30 × 30 km z zapasem). */
const OPEN_WORLD_LIMIT = 15500;

function sanitizeBoat(value: unknown): BoatState {
  if (!isRecord(value)) return { ...DEFAULT_BOAT };
  const limit = WORLD_HALF_SIZE * 1.6;
  return {
    x: clamp(finiteNumber(value.x, DEFAULT_BOAT.x), -limit, limit),
    z: clamp(finiteNumber(value.z, DEFAULT_BOAT.z), -limit, limit),
    yaw: finiteNumber(value.yaw, DEFAULT_BOAT.yaw),
    speed: clamp(finiteNumber(value.speed, 0), 0, 100),
    boarded: value.boarded === true,
  };
}

function boatsEqual(a: BoatState, b: BoatState): boolean {
  return a.x === b.x && a.z === b.z && a.yaw === b.yaw && a.speed === b.speed && a.boarded === b.boarded;
}

function sanitizeHandcar(value: unknown): HandcarState {
  if (!isRecord(value)) return { ...DEFAULT_HANDCAR };
  const limit = WORLD_HALF_SIZE * 1.6;
  return {
    x: clamp(finiteNumber(value.x, DEFAULT_HANDCAR.x), -limit, limit),
    z: clamp(finiteNumber(value.z, DEFAULT_HANDCAR.z), -limit, limit),
    t: finiteNumber(value.t, DEFAULT_HANDCAR.t),
    speed: clamp(finiteNumber(value.speed, 0), -40, 40),
    boarded: value.boarded === true,
    branchToTunnel: value.branchToTunnel === true,
  };
}

function handcarsEqual(a: HandcarState, b: HandcarState): boolean {
  return (
    a.x === b.x &&
    a.z === b.z &&
    a.t === b.t &&
    a.speed === b.speed &&
    a.boarded === b.boarded &&
    a.branchToTunnel === b.branchToTunnel
  );
}

function isDayPhase(value: unknown): value is DayPhase {
  return typeof value === 'string' && (DAY_PHASES as readonly string[]).includes(value);
}

function sanitizeTimeOfDay(value: unknown): TimeOfDayState {
  if (!isRecord(value)) return { ...DEFAULT_TIME_OF_DAY };
  const rawHour = finiteNumber(value.hour, DEFAULT_TIME_OF_DAY.hour);
  const hour = ((rawHour % 24) + 24) % 24;
  const phase = isDayPhase(value.phase) ? value.phase : DEFAULT_TIME_OF_DAY.phase;
  return { hour, phase };
}

function isShopItemId(value: unknown): value is ShopItemId {
  return typeof value === 'string' && (SHOP_ITEM_IDS as readonly string[]).includes(value);
}

function sanitizeSettings(raw: unknown): GameSettings {
  const base = createDefaultSettings();
  if (!isRecord(raw)) return base;
  const shadowQuality =
    raw.shadowQuality === 'low' || raw.shadowQuality === 'medium' || raw.shadowQuality === 'high'
      ? raw.shadowQuality
      : base.shadowQuality;
  const rayTracing =
    raw.rayTracing === 'off' || raw.rayTracing === 'medium' || raw.rayTracing === 'high'
      ? raw.rayTracing
      : base.rayTracing ?? 'off';
  const resolutionMode =
    raw.resolutionMode === 'native' ||
    raw.resolutionMode === 'native_ssaa' ||
    raw.resolutionMode === 'fsr_quality' ||
    raw.resolutionMode === 'fsr_1440' ||
    raw.resolutionMode === 'auto_drs'
      ? raw.resolutionMode
      : base.resolutionMode ?? 'native';
  const difficulty =
    raw.difficulty === 'story' || raw.difficulty === 'balanced' || raw.difficulty === 'harsh'
      ? raw.difficulty
      : base.difficulty ?? 'balanced';
  const crowdDensity =
    raw.crowdDensity === 'low' || raw.crowdDensity === 'medium' || raw.crowdDensity === 'high'
      ? raw.crowdDensity
      : base.crowdDensity ?? 'high';
  const rawHudScale = finiteNumber(raw.hudScale, base.hudScale ?? 1.0);
  const hudScale = [0.9, 1, 1.15, 1.25].reduce(
    (best, v) => (Math.abs(v - rawHudScale) < Math.abs(best - rawHudScale) ? v : best),
    1,
  );
  const rawFpsLimit = finiteNumber(raw.fpsLimit, base.fpsLimit ?? 0);
  const fpsLimit: 0 | 30 | 45 | 60 | 90 =
    rawFpsLimit === 30
      ? 30
      : rawFpsLimit === 45
        ? 45
        : rawFpsLimit === 60
          ? 60
          : rawFpsLimit === 90
            ? 90
            : 0;
  return {
    postProcessing: raw.postProcessing !== undefined ? !!raw.postProcessing : base.postProcessing,
    bloomEnabled: raw.bloomEnabled !== undefined ? !!raw.bloomEnabled : base.bloomEnabled ?? true,
    filmGrainEnabled: raw.filmGrainEnabled !== undefined ? !!raw.filmGrainEnabled : base.filmGrainEnabled ?? true,
    vignetteEnabled: raw.vignetteEnabled !== undefined ? !!raw.vignetteEnabled : base.vignetteEnabled ?? true,
    shadowQuality,
    rayTracing,
    resolutionMode,
    fsrSharpness: clamp(finiteNumber(raw.fsrSharpness, base.fsrSharpness ?? 0.55), 0, 1),
    hdr: raw.hdr === 'off' || raw.hdr === 'auto' || raw.hdr === 'on' ? raw.hdr : base.hdr ?? 'auto',
    hdrPeakNits: clamp(finiteNumber(raw.hdrPeakNits, base.hdrPeakNits ?? 600), 300, 2000),
    fov: clamp(finiteNumber(raw.fov, base.fov ?? 60), 50, 80),
    invertY: raw.invertY !== undefined ? !!raw.invertY : base.invertY ?? false,
    reduceCameraShake:
      raw.reduceCameraShake !== undefined ? !!raw.reduceCameraShake : base.reduceCameraShake ?? false,
    touchpadMode: raw.touchpadMode !== undefined ? !!raw.touchpadMode : base.touchpadMode ?? false,
    oscilloscope: raw.oscilloscope !== undefined ? !!raw.oscilloscope : base.oscilloscope ?? true,
    difficulty,
    hudScale,
    crowdDensity,
    fpsLimit,
    voiceWhispers: raw.voiceWhispers !== undefined ? !!raw.voiceWhispers : base.voiceWhispers ?? true,
    voiceSynthMode:
      raw.voiceSynthMode === 'auto' ||
      raw.voiceSynthMode === 'browser' ||
      raw.voiceSynthMode === 'formant' ||
      raw.voiceSynthMode === 'off'
        ? raw.voiceSynthMode
        : base.voiceSynthMode ?? 'auto',
    voiceVolume: clamp(finiteNumber(raw.voiceVolume, base.voiceVolume ?? 0.85), 0, 1),
    interiorFpp: raw.interiorFpp !== undefined ? !!raw.interiorFpp : base.interiorFpp ?? true,
    ambientVolume: clamp(finiteNumber(raw.ambientVolume, base.ambientVolume), 0, 1),
    sfxVolume: clamp(finiteNumber(raw.sfxVolume, base.sfxVolume), 0, 1),
    radioVolume: clamp(finiteNumber(raw.radioVolume, base.radioVolume), 0, 1),
    mouseSensitivity: clamp(finiteNumber(raw.mouseSensitivity, base.mouseSensitivity), 0.25, 3.0),
    showMinimap: raw.showMinimap !== undefined ? !!raw.showMinimap : base.showMinimap,
    minimapRotate: raw.minimapRotate !== undefined ? !!raw.minimapRotate : true,
    objectiveGuide: raw.objectiveGuide !== undefined ? !!raw.objectiveGuide : true,
  };
}

function sanitizePhotos(raw: unknown): PhotoEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: PhotoEntry[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    if (typeof item.id !== 'string' || !item.id) continue;
    if (typeof item.dataUrl !== 'string' || !item.dataUrl) continue;
    out.push({
      id: item.id,
      timestamp: typeof item.timestamp === 'string' ? item.timestamp : '',
      region: isRegionId(item.region) ? item.region : 'stary_przyplaw',
      caption: typeof item.caption === 'string' ? item.caption : '',
      ...(typeof item.revealedGhostId === 'string' && item.revealedGhostId
        ? { revealedGhostId: item.revealedGhostId }
        : {}),
      dataUrl: item.dataUrl,
    });
  }
  return out.length > MAX_PHOTOS ? out.slice(-MAX_PHOTOS) : out;
}

// ── Progresja i walka: pomocnicze ──────────────────────────────────────────

function isWeaponId(value: unknown): value is WeaponId {
  return typeof value === 'string' && (WEAPON_ORDER as readonly string[]).includes(value);
}

function isSkillKey(value: unknown): value is SkillKey {
  return typeof value === 'string' && (SKILL_ORDER as readonly string[]).includes(value);
}

function weaponsUnlockedAt(level: number): WeaponId[] {
  return WEAPON_ORDER.filter((id) => WEAPONS[id].unlockLevel <= level);
}

/** Poziom wynika z sumarycznego XP i tabeli XP_THRESHOLDS (indeks = poziom). */
function levelFromXp(xp: number): number {
  let level = 1;
  while (level < XP_THRESHOLDS.length && xp >= XP_THRESHOLDS[level]) level += 1;
  return level;
}

function isVehicleId(value: unknown): value is VehicleId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(VEHICLES, value);
}

function sanitizeRallyRecords(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!isRecord(raw)) return out;
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
      out[k] = Math.round(v * 100) / 100;
    }
  }
  return out;
}

export function cloneProgression(p: PlayerProgression): PlayerProgression {
  return {
    level: p.level,
    xp: p.xp,
    skillPoints: p.skillPoints,
    skills: {
      wytrzymalosc: p.skills.wytrzymalosc,
      sila: p.skills.sila,
      latarnia: p.skills.latarnia,
      kondycja: p.skills.kondycja,
    },
    unlockedWeapons: [...p.unlockedWeapons],
    weaponTiers: {
      lom: p.weaponTiers?.lom ?? 1,
      lampa_blysk: p.weaponTiers?.lampa_blysk ?? 1,
      rakietnica: p.weaponTiers?.rakietnica ?? 1,
      harpun: p.weaponTiers?.harpun ?? 1,
    },
    activeWeapon: p.activeWeapon,
    ammo: p.ammo,
    heals: p.heals,
    saltDust: p.saltDust ?? 0,
    ownedGear: [...(p.ownedGear ?? [])],
    defeatedEnemies: [...p.defeatedEnemies],
    solvedMinigames: [...(p.solvedMinigames ?? [])],
    unlockedAchievements: [...(p.unlockedAchievements ?? [])],
    solvedBoardLinks: [...(p.solvedBoardLinks ?? [])],
    lootedProps: [...(p.lootedProps ?? [])],
    triggeredEvents: [...(p.triggeredEvents ?? [])],
    salvagedSpots: [...(p.salvagedSpots ?? [])],
    ngPlusCount: p.ngPlusCount ?? 0,
    photos: (p.photos ?? []).map((ph) => ({ ...ph })),
    cashZloty: p.cashZloty ?? 0,
    ownedSupplies: [...(p.ownedSupplies ?? [])],
    taxiFaresCompleted: p.taxiFaresCompleted ?? 0,
    ownedVehicles: p.ownedVehicles?.length ? [...p.ownedVehicles] : ['maluch'],
    activeVehicle: isVehicleId(p.activeVehicle) ? p.activeVehicle : 'maluch',
    ownsSafehouse: !!p.ownsSafehouse,
    ownsPlane: !!p.ownsPlane,
    rallyRecords: { ...(p.rallyRecords ?? {}) },
  };
}

/** Naprawia dowolny (także stary lub uszkodzony) zapis progresji. */
export function sanitizeProgression(raw: unknown): PlayerProgression {
  const base = createDefaultProgression();
  if (!isRecord(raw)) return base;

  const xp = Math.max(0, Math.floor(finiteNumber(raw.xp, 0)));
  const level = levelFromXp(xp);
  const skillPoints = clamp(Math.floor(finiteNumber(raw.skillPoints, base.skillPoints)), 0, 99);

  const rawSkills = isRecord(raw.skills) ? raw.skills : {};
  const skills: Record<SkillKey, number> = {
    wytrzymalosc: 0,
    sila: 0,
    latarnia: 0,
    kondycja: 0,
  };
  for (const key of SKILL_ORDER) {
    skills[key] = clamp(
      Math.floor(finiteNumber(rawSkills[key], 0)),
      0,
      SKILLS[key]?.maxRank ?? 3,
    );
  }

  const rawTiers = isRecord(raw.weaponTiers) ? raw.weaponTiers : {};
  const weaponTiers: Record<WeaponId, number> = {
    lom: clamp(Math.floor(finiteNumber(rawTiers.lom, base.weaponTiers.lom ?? 1)), 1, 3),
    lampa_blysk: clamp(
      Math.floor(finiteNumber(rawTiers.lampa_blysk, base.weaponTiers.lampa_blysk ?? 1)),
      1,
      3,
    ),
    rakietnica: clamp(
      Math.floor(finiteNumber(rawTiers.rakietnica, base.weaponTiers.rakietnica ?? 1)),
      1,
      3,
    ),
    harpun: clamp(Math.floor(finiteNumber(rawTiers.harpun, base.weaponTiers.harpun ?? 1)), 1, 3),
  };

  const ownedSupplies: SupplyItemId[] = [];
  if (Array.isArray(raw.ownedSupplies)) {
    for (const item of raw.ownedSupplies) {
      const def = SUPPLY_ITEMS.find((i) => i.id === item);
      if (def && !def.repeatable && !ownedSupplies.includes(def.id)) ownedSupplies.push(def.id);
    }
  }

  // bronie kupione w sklepie przeżywają wczytanie zapisu mimo niższego poziomu
  const levelWeapons = weaponsUnlockedAt(level);
  const boughtWeapons = ownedSupplies.map((id) => SUPPLY_WEAPONS[id]);
  const unlockedWeapons = WEAPON_ORDER.filter((id) => levelWeapons.includes(id) || boughtWeapons.includes(id));
  const activeWeapon =
    isWeaponId(raw.activeWeapon) && unlockedWeapons.includes(raw.activeWeapon)
      ? raw.activeWeapon
      : unlockedWeapons.includes('lom')
        ? 'lom'
        : (unlockedWeapons[0] ?? base.activeWeapon);

  const saltDust = Math.max(0, Math.floor(finiteNumber(raw.saltDust, base.saltDust ?? 0)));

  const ownedGear: ShopItemId[] = [];
  if (Array.isArray(raw.ownedGear)) {
    for (const item of raw.ownedGear) {
      if (isShopItemId(item) && !ownedGear.includes(item)) ownedGear.push(item);
    }
  }

  const ownedVehicles: VehicleId[] = ['maluch'];
  if (Array.isArray(raw.ownedVehicles)) {
    for (const v of raw.ownedVehicles) {
      if (isVehicleId(v) && !ownedVehicles.includes(v)) ownedVehicles.push(v);
    }
  }
  const activeVehicle: VehicleId =
    isVehicleId(raw.activeVehicle) && ownedVehicles.includes(raw.activeVehicle)
      ? raw.activeVehicle
      : 'maluch';
  const ownsSafehouse = raw.ownsSafehouse === true;
  const ownsPlane = raw.ownsPlane === true;
  const rallyRecords = sanitizeRallyRecords(raw.rallyRecords);

  const progression: PlayerProgression = {
    level,
    xp,
    skillPoints,
    skills,
    unlockedWeapons,
    weaponTiers,
    activeWeapon,
    ammo: 0,
    heals: 0,
    saltDust,
    ownedGear,
    defeatedEnemies: uniqueStrings(raw.defeatedEnemies),
    solvedMinigames: uniqueStrings(raw.solvedMinigames),
    unlockedAchievements: uniqueStrings(raw.unlockedAchievements),
    solvedBoardLinks: uniqueStrings(raw.solvedBoardLinks),
    lootedProps: uniqueStrings(raw.lootedProps),
    triggeredEvents: uniqueStrings(raw.triggeredEvents),
    salvagedSpots: uniqueStrings(raw.salvagedSpots),
    ngPlusCount: Math.max(0, Math.floor(finiteNumber(raw.ngPlusCount, 0))),
    photos: sanitizePhotos(raw.photos),
    cashZloty: Math.max(0, Math.floor(finiteNumber(raw.cashZloty, base.cashZloty))),
    ownedSupplies,
    taxiFaresCompleted: Math.max(0, Math.floor(finiteNumber(raw.taxiFaresCompleted, 0))),
    ownedVehicles,
    activeVehicle,
    ownsSafehouse,
    ownsPlane,
    rallyRecords,
  };
  const derived = computeDerivedStats(progression);
  progression.ammo = clamp(Math.floor(finiteNumber(raw.ammo, base.ammo)), 0, derived.maxAmmo);
  progression.heals = clamp(Math.floor(finiteNumber(raw.heals, base.heals)), 0, derived.maxHeals);
  return progression;
}

function cloneCombat(c: CombatRuntime): CombatRuntime {
  return {
    hp: c.hp,
    maxHp: c.maxHp,
    lampEnergy: c.lampEnergy,
    maxLampEnergy: c.maxLampEnergy,
    inCombat: c.inCombat,
    nearestEnemyDist: c.nearestEnemyDist,
    nearestEnemyName: c.nearestEnemyName,
    dodgeCooldownRatio: c.dodgeCooldownRatio,
    weaponCooldownRatio: c.weaponCooldownRatio,
    lastDamageAge: c.lastDamageAge,
  };
}

function createDefaultCombat(progression: PlayerProgression): CombatRuntime {
  const derived = computeDerivedStats(progression);
  return {
    hp: derived.maxHp,
    maxHp: derived.maxHp,
    lampEnergy: derived.maxLampEnergy,
    maxLampEnergy: derived.maxLampEnergy,
    inCombat: false,
    nearestEnemyDist: Number.POSITIVE_INFINITY,
    nearestEnemyName: null,
    dodgeCooldownRatio: 0,
    weaponCooldownRatio: 0,
    lastDamageAge: 999,
  };
}

function combatsEqual(a: CombatRuntime, b: CombatRuntime): boolean {
  return (
    a.hp === b.hp &&
    a.maxHp === b.maxHp &&
    a.lampEnergy === b.lampEnergy &&
    a.maxLampEnergy === b.maxLampEnergy &&
    a.inCombat === b.inCombat &&
    a.nearestEnemyDist === b.nearestEnemyDist &&
    a.nearestEnemyName === b.nearestEnemyName &&
    a.dodgeCooldownRatio === b.dodgeCooldownRatio &&
    a.weaponCooldownRatio === b.weaponCooldownRatio &&
    a.lastDamageAge === b.lastDamageAge
  );
}

/**
 * Łączy patch runtime walki z bieżącym stanem. Wartości maksymalne nigdy nie
 * spadają poniżej wyniku computeDerivedStats(progression) — dzięki temu
 * nadchodzące co klatkę snapshoty z silnika nie cofną ulepszeń umiejętności.
 */
function mergeCombat(
  current: CombatRuntime,
  patch: Partial<CombatRuntime>,
  progression: PlayerProgression,
): CombatRuntime {
  const derived = computeDerivedStats(progression);
  const floorMaxHp = Math.max(1, Math.round(derived.maxHp));
  const floorLamp = Math.max(1, Math.round(derived.maxLampEnergy));

  const maxHp = clamp(
    Math.round(finiteNumber(patch.maxHp, current.maxHp)),
    floorMaxHp,
    9999,
  );
  const hp = clamp(finiteNumber(patch.hp, current.hp), 0, maxHp);
  const maxLampEnergy = clamp(
    Math.round(finiteNumber(patch.maxLampEnergy, current.maxLampEnergy)),
    floorLamp,
    9999,
  );
  const lampEnergy = clamp(finiteNumber(patch.lampEnergy, current.lampEnergy), 0, maxLampEnergy);

  let nearestEnemyDist = current.nearestEnemyDist;
  if (patch.nearestEnemyDist !== undefined) {
    nearestEnemyDist =
      finiteNumber(patch.nearestEnemyDist, Number.POSITIVE_INFINITY) >= 0
        ? finiteNumber(patch.nearestEnemyDist, Number.POSITIVE_INFINITY)
        : Number.POSITIVE_INFINITY;
  }

  return {
    hp,
    maxHp,
    lampEnergy,
    maxLampEnergy,
    inCombat: patch.inCombat !== undefined ? !!patch.inCombat : current.inCombat,
    nearestEnemyDist,
    nearestEnemyName:
      patch.nearestEnemyName !== undefined
        ? typeof patch.nearestEnemyName === 'string' && patch.nearestEnemyName.length > 0
          ? patch.nearestEnemyName
          : null
        : current.nearestEnemyName,
    dodgeCooldownRatio: clamp(
      finiteNumber(patch.dodgeCooldownRatio, current.dodgeCooldownRatio),
      0,
      1,
    ),
    weaponCooldownRatio: clamp(
      finiteNumber(patch.weaponCooldownRatio, current.weaponCooldownRatio),
      0,
      1,
    ),
    lastDamageAge: Math.max(0, finiteNumber(patch.lastDamageAge, current.lastDamageAge)),
  };
}

function isEndingId(value: unknown): value is EndingId {
  return typeof value === 'string' && (ENDING_IDS as readonly string[]).includes(value);
}

function isWaterLevel(value: unknown): value is WaterLevel {
  return typeof value === 'number' && (WATER_LEVELS as readonly number[]).includes(value);
}

function asWaterLevel(value: unknown, fallback: WaterLevel = 3): WaterLevel {
  return isWaterLevel(value) ? value : fallback;
}

function uniqueStrings(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const item of value) {
    if (typeof item === 'string' && item.length > 0 && !out.includes(item)) {
      out.push(item);
    }
  }
  return out;
}

function finiteNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function sanitizeSonar(value: unknown): SonarSignal {
  if (!isRecord(value)) return { ...DEFAULT_SONAR };
  const nearest = finiteNumber(value.nearestDist, Number.POSITIVE_INFINITY);
  const pulseAge = finiteNumber(value.pulseAge, Number.POSITIVE_INFINITY);
  return {
    strength: clamp(finiteNumber(value.strength, 0), 0, 1),
    frequencyHz: clamp(finiteNumber(value.frequencyHz, 196), 20, 8000),
    bearingRad: finiteNumber(value.bearingRad, 0),
    nearestDist: nearest < 0 ? Number.POSITIVE_INFINITY : nearest,
    pulseAge: pulseAge < 0 ? 0 : pulseAge,
  };
}

export function createDefaultSave(): SaveData {
  return {
    version: SAVE_VERSION,
    activeStoryline: 'main',
    playerX: DEFAULT_SPAWN.x,
    playerZ: DEFAULT_SPAWN.z,
    currentInterior: null,
    waterLevel: 3,
    discoveredRegions: [],
    visitedInteriors: [],
    collectedArtifacts: [],
    heardEchoes: [],
    inspectedPois: [],
    activatedSluices: [],
    solvedTestimonies: [],
    heardStations: [],
    completedQuests: [],
    flags: {},
    talkedNpcs: [],
    endingReached: null,
    playTimeSec: 0,
    progression: createDefaultProgression(),
    settings: createDefaultSettings(),
  };
}

function defaultRuntime(progression: PlayerProgression = createDefaultProgression()): RuntimeState {
  return {
    currentRegion: 'stary_przyplaw',
    activeTarget: null,
    sonar: { ...DEFAULT_SONAR },
    boat: { ...DEFAULT_BOAT },
    handcar: { ...DEFAULT_HANDCAR },
    weather: DEFAULT_WEATHER,
    timeOfDay: { ...DEFAULT_TIME_OF_DAY },
    radioFreqMhz: DEFAULT_RADIO_FREQ_MHZ,
    combat: createDefaultCombat(progression),
    objectiveText: '',
    muted: false,
    playerHeadingRad: 0,
  };
}

function asStoryline(value: unknown): StorylineId {
  return value === 'case2' || value === 'capital' ? value : 'main';
}

function cloneSave(data: SaveData): SaveData {
  return {
    version: SAVE_VERSION,
    activeStoryline: asStoryline(data.activeStoryline),
    agri: data.agri === undefined ? undefined : normalizeAgriState(data.agri),
    jobs: data.jobs ? cloneJobs(data.jobs) : undefined,
    prl: data.prl ? clonePrl(data.prl) : undefined,
    playerX: data.playerX,
    playerZ: data.playerZ,
    currentInterior: data.currentInterior,
    waterLevel: data.waterLevel,
    discoveredRegions: [...data.discoveredRegions],
    visitedInteriors: [...data.visitedInteriors],
    collectedArtifacts: [...data.collectedArtifacts],
    heardEchoes: [...data.heardEchoes],
    inspectedPois: [...data.inspectedPois],
    activatedSluices: [...data.activatedSluices],
    solvedTestimonies: [...data.solvedTestimonies],
    heardStations: [...data.heardStations],
    completedQuests: [...data.completedQuests],
    flags: { ...data.flags },
    talkedNpcs: [...data.talkedNpcs],
    endingReached: data.endingReached,
    playTimeSec: data.playTimeSec,
    progression: cloneProgression(data.progression),
    settings: { ...data.settings },
  };
}

/** Waliduje i normalizuje surowy zapis z localStorage. */
export function sanitizeSave(raw: unknown): SaveData | null {
  if (!isRecord(raw)) return null;
  const base = createDefaultSave();
  const limit = OPEN_WORLD_LIMIT;

  const discoveredRegions: RegionId[] = [];
  if (Array.isArray(raw.discoveredRegions)) {
    for (const item of raw.discoveredRegions) {
      if (isRegionId(item) && !discoveredRegions.includes(item)) discoveredRegions.push(item);
    }
  }

  const talkedNpcs: NpcId[] = [];
  if (Array.isArray(raw.talkedNpcs)) {
    for (const item of raw.talkedNpcs) {
      if (isNpcId(item) && !talkedNpcs.includes(item)) talkedNpcs.push(item);
    }
  }

  const visitedInteriors: InteriorId[] = [];
  if (Array.isArray(raw.visitedInteriors)) {
    for (const item of raw.visitedInteriors) {
      if (isInteriorId(item) && !visitedInteriors.includes(item)) visitedInteriors.push(item);
    }
  }

  const flags: Record<string, boolean> = {};
  if (isRecord(raw.flags)) {
    for (const [key, value] of Object.entries(raw.flags)) {
      if (value === true || value === false) flags[key] = value;
    }
  }

  return {
    version: SAVE_VERSION,
    activeStoryline: asStoryline(raw.activeStoryline),
    agri: raw.agri === undefined ? undefined : normalizeAgriState(raw.agri),
    jobs: normalizeJobs(raw.jobs, flags),
    prl: raw.prl === undefined ? undefined : normalizePrl(raw.prl),
    playerX: clamp(finiteNumber(raw.playerX, base.playerX), -limit, limit),
    playerZ: clamp(finiteNumber(raw.playerZ, base.playerZ), -limit, limit),
    currentInterior: isInteriorId(raw.currentInterior) ? raw.currentInterior : null,
    waterLevel: asWaterLevel(raw.waterLevel, base.waterLevel),
    discoveredRegions,
    visitedInteriors,
    collectedArtifacts: uniqueStrings(raw.collectedArtifacts),
    heardEchoes: uniqueStrings(raw.heardEchoes),
    inspectedPois: uniqueStrings(raw.inspectedPois),
    activatedSluices: uniqueStrings(raw.activatedSluices),
    solvedTestimonies: uniqueStrings(raw.solvedTestimonies),
    heardStations: uniqueStrings(raw.heardStations),
    completedQuests: uniqueStrings(raw.completedQuests),
    flags,
    talkedNpcs,
    endingReached: isEndingId(raw.endingReached) ? raw.endingReached : null,
    playTimeSec: Math.max(0, finiteNumber(raw.playTimeSec, 0)),
    progression: sanitizeProgression(raw.progression),
    settings: sanitizeSettings(raw.settings),
  };
}

export class GameStore {
  private state: SaveData = createDefaultSave();
  private runtime: RuntimeState = defaultRuntime();
  private listeners = new Set<StoreListener>();
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private poseEmitTimer: ReturnType<typeof setTimeout> | null = null;
  private inFrame = false;
  private frameDirty = false;
  private lastFrameEmitAt = 0;
  private lastPoseEmitAt = 0;
  private readonly ownBrowser = typeof window !== 'undefined';
  private disposed = false;
  /** Jedno źródło prawdy dla Trybu Eksploracji (stan runtime, nigdy w SaveData). */
  private explorationMode = false;
  /** Aktywnie śledzone zadanie poboczne (stan runtime). */
  private trackedQuestId: string | null = null;

  get exploration(): boolean {
    return this.explorationMode;
  }

  get trackedQuest(): string | null {
    return this.trackedQuestId;
  }

  setTrackedQuest(id: string | null): void {
    const next = id && id.length > 0 ? id : null;
    if (this.trackedQuestId === next) return;
    this.trackedQuestId = next;
    this.emit();
  }

  /** Przełącza aktywny główny questline ('main' = Historia I, 'case2' = Historia II, 'capital' = Historia III: Solnogród). */
  setActiveStoryline(storyline: StorylineId): void {
    const next: StorylineId = storyline === 'case2' ? 'case2' : storyline === 'capital' ? 'capital' : 'main';
    if (this.state.activeStoryline === next) return;
    this.state.activeStoryline = next;
    this.trackedQuestId = null;
    this.commit();
  }

  getAgriState(): AgriState {
    return normalizeAgriState(this.state.agri);
  }

  setAgriState(next: AgriState): void {
    this.state.agri = normalizeAgriState(next);
    this.commit();
  }

  getJobs(): JobsState {
    return this.state.jobs ? cloneJobs(this.state.jobs) : normalizeJobs(undefined, this.state.flags);
  }

  setJobs(next: JobsState): void {
    this.state.jobs = cloneJobs(next);
    this.commit();
  }

  getPrl(): PrlState {
    return this.state.prl ? clonePrl(this.state.prl) : createDefaultPrl();
  }

  setPrl(next: PrlState): void {
    this.state.prl = clonePrl(next);
    this.commit();
  }

  /** Klasyk z warsztatu trafia do garażu i staje się aktywnym pojazdem. */
  grantVehicle(id: VehicleId): void {
    if (!isVehicleId(id)) return;
    const prog = this.state.progression;
    if (!prog.ownedVehicles.includes(id)) prog.ownedVehicles.push(id);
    prog.activeVehicle = id;
    this.commit();
  }

  accrueAgriSeconds(seconds: number): void {
    if (!Number.isFinite(seconds) || seconds <= 0) return;
    const cur = this.getAgriState();
    const updated = accrueAgriIncome(cur, seconds);
    if (updated.pendingPayout !== cur.pendingPayout || updated.totalEarned !== cur.totalEarned) {
      this.state.agri = updated;
      this.scheduleSave();
    }
  }

  spendZloty(amount: number): boolean {
    if (!Number.isFinite(amount) || amount <= 0) return true;
    if (this.exploration) return true;
    const cost = Math.floor(amount);
    if (this.state.progression.saltDust < cost) return false;
    this.state.progression.saltDust -= cost;
    this.commit();
    return true;
  }

  addZloty(amount: number): void {
    if (!Number.isFinite(amount) || amount <= 0) return;
    this.state.progression.saltDust += Math.floor(amount);
    this.commit();
  }

  private readonly beforeUnloadHandler = (): void => {
    this.flushSave();
  };
  private readonly visibilityHandler = (): void => {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      this.flushSave();
    }
  };

  constructor() {
    this.state = createDefaultSave();
    this.runtime = defaultRuntime(this.state.progression);
    this.runtime.currentRegion = 'stary_przyplaw';

    if (this.ownBrowser) {
      window.addEventListener('pagehide', this.beforeUnloadHandler);
      window.addEventListener('beforeunload', this.beforeUnloadHandler);
      document.addEventListener('visibilitychange', this.visibilityHandler);
    }
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Odczyt
  // ───────────────────────────────────────────────────────────────────────────

  /**
   * Wczytuje zapis z localStorage; `main.ts` woła to raz, na początku `bootstrap()`.
   * Nie w konstruktorze: singleton powstaje w trakcie ładowania modułów, a `sanitizeSave` sięga do
   * danych (np. `CAPITAL_SERVICE_SPOTS`), które mogą wtedy jeszcze nie istnieć.
   */
  load(): void {
    const saved = this.readSave();
    if (!saved) return;
    this.state = saved;
    this.runtime = defaultRuntime(saved.progression);
    this.runtime.currentRegion = saved.discoveredRegions[0] ?? 'stary_przyplaw';
  }

  /** Czy w localStorage znajduje się poprawny zapis możliwy do kontynuowania. */
  hasSave(): boolean {
    return this.readSave() !== null;
  }

  getSaveData(): SaveData {
    return cloneSave(this.state);
  }

  getRuntime(): RuntimeState {
    return {
      ...this.runtime,
      activeTarget: this.runtime.activeTarget ? { ...this.runtime.activeTarget } : null,
      sonar: { ...this.runtime.sonar },
      boat: { ...this.runtime.boat },
      handcar: { ...this.runtime.handcar },
      timeOfDay: { ...this.runtime.timeOfDay },
      combat: cloneCombat(this.runtime.combat),
    };
  }

  getPlayerHeading(): number {
    return this.runtime.playerHeadingRad;
  }

  getPlayerPose(): { x: number; z: number; headingRad: number } {
    return {
      x: this.state.playerX,
      z: this.state.playerZ,
      headingRad: this.runtime.playerHeadingRad,
    };
  }

  /**
   * Pełny snapshot stanu. Można podać nadpisania ulotne jako obiekt:
   *   getSnapshot({ sonar, activeTarget })
   * albo pozycyjnie (zgodnie z kolejnością pól GameSnapshot):
   *   getSnapshot(currentRegion, activeTarget, sonar, objectiveText, muted)
   */
  getSnapshot(overrides?: SnapshotOverrides): GameSnapshot;
  getSnapshot(
    currentRegion?: RegionId,
    activeTarget?: InteractableTarget | null,
    sonar?: SonarSignal,
    objectiveText?: string,
    muted?: boolean,
  ): GameSnapshot;
  getSnapshot(
    arg1?: RegionId | SnapshotOverrides,
    activeTarget?: InteractableTarget | null,
    sonar?: SonarSignal,
    objectiveText?: string,
    muted?: boolean,
  ): GameSnapshot {
    let runtime = this.runtime;
    if (typeof arg1 === 'string') {
      runtime = {
        ...runtime,
        currentRegion: isRegionId(arg1) ? arg1 : runtime.currentRegion,
        activeTarget: activeTarget !== undefined ? activeTarget : runtime.activeTarget,
        sonar: sonar ? sanitizeSonar(sonar) : runtime.sonar,
        objectiveText: objectiveText !== undefined ? objectiveText : runtime.objectiveText,
        muted: muted !== undefined ? !!muted : runtime.muted,
      };
    } else if (isRecord(arg1)) {
      const o = arg1 as SnapshotOverrides;
      runtime = {
        ...runtime,
        currentRegion: o.currentRegion && isRegionId(o.currentRegion) ? o.currentRegion : runtime.currentRegion,
        activeTarget: o.activeTarget !== undefined ? o.activeTarget : runtime.activeTarget,
        sonar: o.sonar ? sanitizeSonar(o.sonar) : runtime.sonar,
        boat: o.boat ? sanitizeBoat(o.boat) : runtime.boat,
        handcar: o.handcar ? sanitizeHandcar(o.handcar) : runtime.handcar,
        weather: o.weather && isWeatherKind(o.weather) ? o.weather : runtime.weather,
        timeOfDay: o.timeOfDay ? sanitizeTimeOfDay(o.timeOfDay) : runtime.timeOfDay,
        radioFreqMhz: o.radioFreqMhz !== undefined ? clampRadioFreq(o.radioFreqMhz, runtime.radioFreqMhz) : runtime.radioFreqMhz,
        combat: o.combat ? mergeCombat(runtime.combat, o.combat, this.state.progression) : runtime.combat,
        objectiveText: o.objectiveText !== undefined ? o.objectiveText : runtime.objectiveText,
        muted: o.muted !== undefined ? !!o.muted : runtime.muted,
        playerHeadingRad: o.playerHeadingRad !== undefined ? o.playerHeadingRad : runtime.playerHeadingRad,
      };
    }

    return {
      ...cloneSave(this.state),
      currentRegion: runtime.currentRegion,
      activeTarget: runtime.activeTarget ? { ...runtime.activeTarget } : null,
      sonar: { ...runtime.sonar },
      boat: { ...runtime.boat },
      handcar: { ...runtime.handcar },
      combat: cloneCombat(runtime.combat),
      weather: runtime.weather,
      timeOfDay: { ...runtime.timeOfDay },
      radioFreqMhz: runtime.radioFreqMhz,
      objectiveText: runtime.objectiveText,
      muted: runtime.muted,
      taxi: runtime.taxi ? { boarded: runtime.taxi.boarded, activeFare: runtime.taxi.activeFare ? { ...runtime.taxi.activeFare } : null } : undefined,
      minecart: runtime.minecart ? { ...runtime.minecart, upcomingBranches: [...runtime.minecart.upcomingBranches] } : undefined,
      exploration: this.explorationMode,
      trackedQuestId: this.trackedQuestId,
    };
  }

  /**
   * Subskrypcja zmian. Zwraca funkcję odsubskrybowania.
   * `immediate = true` wywoła listener od razu z bieżącym snapshotem.
   */
  subscribe(listener: StoreListener, immediate = false): () => void {
    this.listeners.add(listener);
    if (immediate) {
      try {
        listener(this.getSnapshot());
      } catch (err) {
        console.error('[GameStore] Błąd listenera:', err);
      }
    }
    return () => {
      this.listeners.delete(listener);
    };
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Mutacje stanu trwałego (każda zmiana = autozapis + powiadomienie)
  // ───────────────────────────────────────────────────────────────────────────

  collectArtifact(id: string): boolean {
    if (!id || this.state.collectedArtifacts.includes(id)) return false;
    this.state.collectedArtifacts.push(id);
    this.commit();
    return true;
  }

  hearEcho(id: string): boolean {
    if (!id || this.state.heardEchoes.includes(id)) return false;
    this.state.heardEchoes.push(id);
    this.commit();
    return true;
  }

  inspectPoi(id: string): boolean {
    if (!id || this.state.inspectedPois.includes(id)) return false;
    this.state.inspectedPois.push(id);
    this.commit();
    return true;
  }

  /**
   * Aktywuje śluzę i opuszcza poziom wody do `newLevel` (woda nigdy nie wraca).
   * Zwraca true, jeśli cokolwiek się zmieniło.
   */
  activateSluice(id: string, newLevel: WaterLevel): boolean {
    if (!id) return false;
    const target = asWaterLevel(newLevel, this.state.waterLevel);
    const firstTime = !this.state.activatedSluices.includes(id);
    const waterChanged = target < this.state.waterLevel;
    if (!firstTime && !waterChanged) return false;

    if (firstTime) this.state.activatedSluices.push(id);
    if (waterChanged) {
      this.state.waterLevel = target;
      // Każdy odpływ jest wart odnotowania w flagach (np. dla dialogów).
      this.state.flags[`water_receded_${target}`] = true;
    }
    this.commit();
    return true;
  }

  /**
   * Próbuje złożyć zeznanie z dwóch zebranych poszlak (ID artefaktu lub echa).
   * Zwraca dopasowane zeznanie (także jeśli było już złożone) albo null.
   */
  trySolveTestimony(
    clueA: string,
    clueB: string,
    testimonies: readonly TestimonyDef[],
  ): TestimonyDef | null {
    if (!clueA || !clueB || clueA === clueB) return null;
    if (!this.hasClue(clueA) || !this.hasClue(clueB)) return null;

    const match = testimonies.find((t) => {
      const [a, b] = t.cluePair;
      return (a === clueA && b === clueB) || (a === clueB && b === clueA);
    });
    if (!match) return null;

    if (!this.state.solvedTestimonies.includes(match.id)) {
      this.state.solvedTestimonies.push(match.id);
      this.state.flags[`testimony_${match.id}`] = true;
      this.commit();
    }
    return match;
  }

  setFlag(key: string, value: boolean): boolean {
    if (!key) return false;
    const next = !!value;
    if (this.state.flags[key] === next) return false;
    this.state.flags[key] = next;
    this.commit();
    return true;
  }

  markNpcTalked(id: NpcId): boolean {
    if (!isNpcId(id) || this.state.talkedNpcs.includes(id)) return false;
    this.state.talkedNpcs.push(id);
    this.commit();
    return true;
  }

  discoverRegion(id: RegionId): boolean {
    if (!isRegionId(id) || this.state.discoveredRegions.includes(id)) return false;
    this.state.discoveredRegions.push(id);
    this.commit();
    return true;
  }

  reachEnding(id: EndingId): boolean {
    if (this.explorationMode) return false;
    if (!isEndingId(id)) return false;
    const changed = this.state.endingReached !== id;
    if (changed) this.state.endingReached = id;
    this.state.flags[`seen_ending_${id}`] = true;
    // Finał zapisujemy natychmiast, bez debounce.
    this.emit();
    this.saveNow();
    return changed;
  }

  /**
   * Uruchamia Tryb Eksploracji w pamięci, bez dotykania localStorage.
   * Zachowuje bieżące ustawienia gracza, odblokowuje cały świat, pojazdy i zasoby.
   */
  enterExplorationMode(): void {
    this.cancelPendingSave();
    if (this.poseEmitTimer !== null) {
      clearTimeout(this.poseEmitTimer);
      this.poseEmitTimer = null;
    }
    const saved = this.readSave();
    const playerSettings = saved ? { ...saved.settings } : { ...this.state.settings };
    const muted = this.runtime.muted;

    // Blokada zapisu WŁĄCZONA przed jakąkolwiek mutacją stanu w pamięci.
    this.explorationMode = true;

    const allSkills: Record<SkillKey, number> = {
      wytrzymalosc: SKILLS.wytrzymalosc.maxRank,
      sila: SKILLS.sila.maxRank,
      latarnia: SKILLS.latarnia.maxRank,
      kondycja: SKILLS.kondycja.maxRank,
    };
    const allSupplies: SupplyItemId[] = SUPPLY_ITEMS.filter((i) => !i.repeatable).map((i) => i.id);
    const prog: PlayerProgression = {
      level: MAX_LEVEL,
      xp: XP_THRESHOLDS[XP_THRESHOLDS.length - 1] ?? 0,
      skillPoints: 0,
      skills: allSkills,
      unlockedWeapons: [...WEAPON_ORDER],
      weaponTiers: { lom: 3, lampa_blysk: 3, rakietnica: 3, harpun: 3 },
      activeWeapon: 'lom',
      ammo: 999,
      heals: 999,
      saltDust: 999999,
      ownedGear: [...SHOP_ITEM_IDS],
      defeatedEnemies: [],
      solvedMinigames: [],
      unlockedAchievements: [],
      solvedBoardLinks: [],
      lootedProps: [],
      triggeredEvents: [],
      salvagedSpots: [],
      ngPlusCount: 0,
      photos: [],
      cashZloty: 9999999,
      ownedSupplies: allSupplies,
      taxiFaresCompleted: 0,
      ownedVehicles: [...VEHICLE_ORDER, ...CLASSIC_ORDER],
      activeVehicle: 'maluch',
      ownsSafehouse: true,
      ownsPlane: true,
      rallyRecords: {},
    };

    this.state = {
      version: SAVE_VERSION,
      playerX: DEFAULT_SPAWN.x,
      playerZ: DEFAULT_SPAWN.z,
      currentInterior: null,
      waterLevel: 3,
      discoveredRegions: [...REGION_IDS],
      visitedInteriors: [...INTERIOR_IDS],
      collectedArtifacts: ARTIFACTS.map((a) => a.id),
      heardEchoes: ECHOES.map((e) => e.id),
      inspectedPois: [],
      activatedSluices: [],
      solvedTestimonies: TESTIMONIES.map((t) => t.id),
      heardStations: RADIO_STATIONS.map((r) => r.id),
      completedQuests: [],
      flags: {
        tutorial_done: true,
        seen_monolith_cutscene: true,
        hint_enemy: true,
        hint_boat: true,
        hint_interior: true,
        hint_water: true,
        hint_pair: true,
        hint_sluice: true,
      },
      talkedNpcs: [],
      endingReached: null,
      playTimeSec: 0,
      progression: prog,
      settings: playerSettings,
      jobs: explorationJobs(),
    };

    this.runtime = defaultRuntime(this.state.progression);
    this.runtime.muted = muted;
    this.runtime.currentRegion = 'stary_przyplaw';
    this.emit();
  }

  /**
   * Kończy Tryb Eksploracji: wczytuje prawdziwy zapis z dysku i dopiero PO tym
   * zdejmuje blokadę zapisu (anulując ewentualne zaległe timery).
   */
  exitExplorationMode(): void {
    if (!this.explorationMode) return;
    this.cancelPendingSave();
    if (this.poseEmitTimer !== null) {
      clearTimeout(this.poseEmitTimer);
      this.poseEmitTimer = null;
    }
    const muted = this.runtime.muted;
    const saved = this.readSave();
    this.state = saved ?? createDefaultSave();
    this.runtime = defaultRuntime(this.state.progression);
    this.runtime.muted = muted;
    this.runtime.currentRegion = this.state.discoveredRegions[0] ?? 'stary_przyplaw';
    // Blokada zdejmuje się dopiero PO pełnym przywróceniu prawdziwego stanu.
    this.explorationMode = false;
    this.emit();
  }

  /** Czyści zapis i stan ulotny (poza wyciszeniem i ustawieniami użytkownika). */
  resetGame(): void {
    this.cancelPendingSave();
    if (this.poseEmitTimer !== null) {
      clearTimeout(this.poseEmitTimer);
      this.poseEmitTimer = null;
    }
    const keptSettings = { ...this.state.settings };
    this.state = createDefaultSave();
    this.state.settings = keptSettings;
    const muted = this.runtime.muted;
    this.runtime = defaultRuntime(this.state.progression);
    this.runtime.muted = muted;
    this.removeStoredSave();
    this.emit();
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Wnętrza i szybka podróż (świat 1000 × 1000)
  // ───────────────────────────────────────────────────────────────────────────

  /**
   * Wejście do budynku 3D. Zapisuje `currentInterior` i dopisuje do
   * `visitedInteriors`. Koordynaty zewnętrzne zostają w stanie nietknięte.
   */
  enterInterior(id: InteriorId): boolean {
    if (!isInteriorId(id)) return false;
    const firstVisit = !this.state.visitedInteriors.includes(id);
    if (this.state.currentInterior === id && !firstVisit) return false;
    this.state.currentInterior = id;
    if (firstVisit) this.state.visitedInteriors.push(id);
    this.commit();
    return true;
  }

  /**
   * Wyjście z budynku na zewnątrz. Ustawia pozycję powrotną (returnX/returnZ
   * z InteriorDef) i czyści `currentInterior`.
   */
  exitInterior(x: number, z: number): boolean {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
    const limit = OPEN_WORLD_LIMIT;
    const nx = clamp(x, -limit, limit);
    const nz = clamp(z, -limit, limit);
    const changed =
      this.state.currentInterior !== null ||
      this.state.playerX !== nx ||
      this.state.playerZ !== nz;
    if (!changed) return false;
    this.state.currentInterior = null;
    this.state.playerX = nx;
    this.state.playerZ = nz;
    this.commit();
    return true;
  }

  /**
   * Szybka podróż do przystanku na mapie. Zamyka wnętrze, przenosi gracza;
   * opcjonalny `region` ustawia bieżący region i odkrywa go.
   */
  fastTravel(x: number, z: number, region?: RegionId): boolean {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
    const limit = OPEN_WORLD_LIMIT;
    const nx = clamp(x, -limit, limit);
    const nz = clamp(z, -limit, limit);
    this.state.currentInterior = null;
    this.state.playerX = nx;
    this.state.playerZ = nz;
    if (region && isRegionId(region)) {
      this.runtime.currentRegion = region;
      if (!this.state.discoveredRegions.includes(region)) {
        this.state.discoveredRegions.push(region);
      }
    }
    this.commit();
    return true;
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Stan ulotny (runtime)
  // ───────────────────────────────────────────────────────────────────────────

  setCurrentRegion(region: RegionId): boolean {
    if (!isRegionId(region) || this.runtime.currentRegion === region) return false;
    this.runtime.currentRegion = region;
    this.emit();
    return true;
  }

  setActiveTarget(target: InteractableTarget | null): boolean {
    const prev = this.runtime.activeTarget;
    const same =
      (prev === null && target === null) ||
      (prev !== null &&
        target !== null &&
        prev.kind === target.kind &&
        prev.id === target.id &&
        prev.label === target.label &&
        prev.sublabel === target.sublabel &&
        prev.distance === target.distance &&
        prev.x === target.x &&
        prev.z === target.z);
    if (same) return false;
    this.runtime.activeTarget = target ? { ...target } : null;
    this.emit();
    return true;
  }

  setSonar(signal: SonarSignal): void {
    this.runtime.sonar = sanitizeSonar(signal);
    this.emit();
  }

  // ── Faza 2: radio, pogoda, łódź ──────────────────────────────────────────

  /** Zapisuje usłyszaną audycję radiową (raz na stację). */
  markStationHeard(id: string): boolean {
    if (!id || this.state.heardStations.includes(id)) return false;
    this.state.heardStations.push(id);
    this.commit();
    return true;
  }

  /** Oznacza wątek poboczny jako ukończony (raz na wątek). */
  completeQuest(id: string): boolean {
    if (!id || this.state.completedQuests.includes(id)) return false;
    this.state.completedQuests.push(id);
    if (this.trackedQuestId === id) this.trackedQuestId = null;
    this.commit();
    return true;
  }

  /** Aktualizuje stan łodzi Józefa (pozycja, kurs, prędkość, na pokładzie). */
  setBoatState(boat: BoatState): boolean {
    const next = sanitizeBoat(boat);
    if (boatsEqual(this.runtime.boat, next)) return false;
    this.runtime.boat = next;
    this.emit();
    return true;
  }

  /** Aktualizuje stan drezyny ręcznej. */
  setHandcarState(handcar: HandcarState): void {
    const next = sanitizeHandcar(handcar);
    if (handcarsEqual(this.runtime.handcar, next)) return;
    this.runtime.handcar = next;
    this.emit();
  }

  /** Aktualizuje stan podziemnego wagonika w Kopalni S-47. */
  setMinecartState(minecart: MinecartState | undefined): void {
    const prev = this.runtime.minecart;
    if (!minecart && !prev) return;
    if (
      minecart &&
      prev &&
      minecart.boarded === prev.boarded &&
      Math.abs(minecart.speed - prev.speed) < 0.2 &&
      minecart.headlamp === prev.headlamp &&
      minecart.nextStation === prev.nextStation &&
      minecart.switchDir === prev.switchDir &&
      Math.abs(minecart.depthMeters - prev.depthMeters) < 5 &&
      minecart.upcomingBranches.length === prev.upcomingBranches.length
    ) {
      return;
    }
    this.runtime.minecart = minecart
      ? { ...minecart, upcomingBranches: [...minecart.upcomingBranches] }
      : undefined;
    this.emit();
  }

  /** Aktualizuje porę dnia i godzinę w dolinie. */
  setTimeOfDay(timeOfDay: TimeOfDayState): void {
    const next = sanitizeTimeOfDay(timeOfDay);
    if (
      next.hour === this.runtime.timeOfDay.hour &&
      next.phase === this.runtime.timeOfDay.phase
    ) {
      return;
    }
    this.runtime.timeOfDay = next;
    this.emit();
  }

  /** Aktualizuje ustawienia gry (grafika, audio, czułość, minimapa). */
  updateSettings(patch: Partial<GameSettings>): void {
    if (!patch || typeof patch !== 'object') return;
    const next = sanitizeSettings({ ...this.state.settings, ...patch });
    const prev = this.state.settings;
    if (
      next.postProcessing === prev.postProcessing &&
      next.bloomEnabled === prev.bloomEnabled &&
      next.filmGrainEnabled === prev.filmGrainEnabled &&
      next.vignetteEnabled === prev.vignetteEnabled &&
      next.shadowQuality === prev.shadowQuality &&
      next.rayTracing === prev.rayTracing &&
      next.resolutionMode === prev.resolutionMode &&
      next.fsrSharpness === prev.fsrSharpness &&
      next.hdr === prev.hdr &&
      next.hdrPeakNits === prev.hdrPeakNits &&
      next.fov === prev.fov &&
      next.invertY === prev.invertY &&
      next.reduceCameraShake === prev.reduceCameraShake &&
      next.touchpadMode === prev.touchpadMode &&
      next.oscilloscope === prev.oscilloscope &&
      next.difficulty === prev.difficulty &&
      next.hudScale === prev.hudScale &&
      next.crowdDensity === prev.crowdDensity &&
      next.fpsLimit === prev.fpsLimit &&
      next.voiceWhispers === prev.voiceWhispers &&
      next.ambientVolume === prev.ambientVolume &&
      next.sfxVolume === prev.sfxVolume &&
      next.radioVolume === prev.radioVolume &&
      next.mouseSensitivity === prev.mouseSensitivity &&
      next.showMinimap === prev.showMinimap &&
      next.minimapRotate === prev.minimapRotate &&
      next.objectiveGuide === prev.objectiveGuide
    ) {
      return;
    }
    this.state.settings = next;
    this.commit();
  }

  /** Zakup przedmiotu u Stanisławy lub Józefa za Pył Solny. */
  buyShopItem(itemId: ShopItemId): boolean {
    if (!isShopItemId(itemId)) return false;
    const def = SHOP_ITEMS.find((i) => i.id === itemId);
    if (!def) return false;
    const prog = this.state.progression;
    if (this.explorationMode) {
      if (!prog.ownedGear.includes(itemId)) prog.ownedGear.push(itemId);
      this.commit();
      return true;
    }
    if (prog.ownedGear.includes(itemId)) return false;
    if (prog.saltDust < def.costSalt) return false;
    prog.saltDust -= def.costSalt;
    prog.ownedGear.push(itemId);
    if (itemId === 'flary_magnezowe') {
      const maxAmmo = computeDerivedStats(prog).maxAmmo;
      prog.ammo = Math.min(maxAmmo, prog.ammo + 4);
    }
    this.commit();
    return true;
  }

  /** Dodaje (lub przy ujemnej kwocie odejmuje) złotówki; portfel nie schodzi poniżej zera. */
  addCash(amount: number): void {
    if (!Number.isFinite(amount)) return;
    const gain = Math.trunc(amount);
    if (gain === 0) return;
    const prog = this.state.progression;
    prog.cashZloty = Math.max(0, prog.cashZloty + gain);
    this.commit();
  }

  /** Rozliczenie kursu taksówką: zapłata, licznik kursów i +45 XP. */
  completeTaxiFare(reward: number): XpGainResult {
    const prog = this.state.progression;
    if (Number.isFinite(reward) && reward > 0) prog.cashZloty += Math.floor(reward);
    prog.taxiFaresCompleted += 1;
    const result = this.applyXpGain(45);
    this.commit();
    return result;
  }

  /** Zakup w Sklepie z Zaopatrzeniem za złotówki. */
  buySupplyItem(id: SupplyItemId): boolean {
    const def = SUPPLY_ITEMS.find((i) => i.id === id);
    if (!def) return false;
    const prog = this.state.progression;
    if (this.explorationMode) {
      if (!def.repeatable && !prog.ownedSupplies.includes(id)) prog.ownedSupplies.push(id);
      const weapon = SUPPLY_WEAPONS[id];
      if (weapon && !prog.unlockedWeapons.includes(weapon)) {
        prog.unlockedWeapons = WEAPON_ORDER.filter((w) => w === weapon || prog.unlockedWeapons.includes(w));
      }
      this.commit();
      return true;
    }
    if (!def.repeatable && prog.ownedSupplies.includes(id)) return false;
    if (prog.cashZloty < def.priceZloty) return false;
    const derived = computeDerivedStats(prog);
    // pełny zapas — nie bierzemy pieniędzy za nic
    if (id === 'supply_medkit') {
      if (prog.heals >= derived.maxHeals) return false;
      prog.heals = Math.min(derived.maxHeals, prog.heals + 2);
    } else if (id === 'supply_ammo') {
      if (prog.ammo >= derived.maxAmmo) return false;
      prog.ammo = Math.min(derived.maxAmmo, prog.ammo + 6);
    }
    prog.cashZloty -= def.priceZloty;
    if (!def.repeatable) prog.ownedSupplies.push(id);
    const weapon = SUPPLY_WEAPONS[id];
    if (weapon && !prog.unlockedWeapons.includes(weapon)) {
      prog.unlockedWeapons = WEAPON_ORDER.filter((w) => w === weapon || prog.unlockedWeapons.includes(w));
    }
    this.commit();
    return true;
  }

  /** Ulotny stan taksówki / pojazdu (pasek kursu, kuriera, rajdu, GPS i paliwa w HUD). */
  setTaxiState(taxi: TaxiState): void {
    const prev = this.runtime.taxi;
    const a = prev?.activeFare ?? null;
    const b = taxi.activeFare;
    const sameFare =
      a === b ||
      (a !== null && b !== null && a.destX === b.destX && a.destZ === b.destZ && a.passenger === b.passenger && a.timeLeftSec === b.timeLeftSec);
    const ca = prev?.courier ?? null;
    const cb = taxi.courier ?? null;
    const sameCourier =
      ca === cb ||
      (ca !== null && cb !== null && ca.destX === cb.destX && ca.destZ === cb.destZ && ca.timeLeftSec === cb.timeLeftSec);
    const ra = prev?.rally ?? null;
    const rb = taxi.rally ?? null;
    const sameRally =
      ra === rb ||
      (ra !== null && rb !== null && ra.stageId === rb.stageId && ra.gateIndex === rb.gateIndex && Math.floor(ra.elapsedSec * 5) === Math.floor(rb.elapsedSec * 5));
    const wa = prev?.gpsWaypoint ?? null;
    const wb = taxi.gpsWaypoint ?? null;
    const sameWp =
      wa === wb ||
      (wa !== null && wb !== null && wa.x === wb.x && wa.z === wb.z && wa.label === wb.label);
    if (
      prev &&
      prev.boarded === taxi.boarded &&
      sameFare &&
      sameCourier &&
      sameRally &&
      sameWp &&
      prev.activeVehicle === taxi.activeVehicle &&
      prev.highBeam === taxi.highBeam &&
      Math.ceil(prev.fuelBoostSec ?? 0) === Math.ceil(taxi.fuelBoostSec ?? 0)
    ) {
      return;
    }
    this.runtime.taxi = {
      boarded: taxi.boarded,
      activeFare: b ? { ...b } : null,
      activeVehicle: taxi.activeVehicle,
      highBeam: taxi.highBeam,
      fuelBoostSec: taxi.fuelBoostSec,
      courier: cb ? { ...cb } : null,
      rally: rb ? { ...rb } : null,
      gpsWaypoint: wb ? { ...wb } : null,
    };
    this.emit();
  }

  /** Pobiera opłatę w złotówkach, zwraca false jeśli brak środków. */
  spendCash(amount: number): boolean {
    if (!Number.isFinite(amount) || amount <= 0) return false;
    if (this.explorationMode) return true;
    const cost = Math.floor(amount);
    const prog = this.state.progression;
    if (prog.cashZloty < cost) return false;
    prog.cashZloty -= cost;
    this.commit();
    return true;
  }

  /** Kupuje pojazd do Garażu PRL i automatycznie go aktywuje. */
  buyVehicle(id: VehicleId): boolean {
    if (!isVehicleId(id)) return false;
    const def = VEHICLES[id];
    const prog = this.state.progression;
    if (!prog.ownedVehicles) prog.ownedVehicles = ['maluch'];
    if (prog.ownedVehicles.includes(id)) return this.selectVehicle(id);
    if (CLASSIC_ORDER.includes(id)) return false; // tylko z warsztatu
    if (this.explorationMode) {
      prog.ownedVehicles.push(id);
      prog.activeVehicle = id;
      this.commit();
      return true;
    }
    if (prog.cashZloty < def.priceZloty) return false;
    prog.cashZloty -= def.priceZloty;
    prog.ownedVehicles.push(id);
    prog.activeVehicle = id;
    this.commit();
    return true;
  }

  /** Stan bez klonowania zapisu (odpytywany z pętli gry). */
  get ownsPlane(): boolean {
    return !!this.state.progression.ownsPlane;
  }

  get cashZloty(): number {
    return this.state.progression.cashZloty;
  }

  /** Jednorazowy zakup awionetki w aeroklubie. */
  buyPlane(): boolean {
    const prog = this.state.progression;
    if (prog.ownsPlane) return true;
    if (!this.explorationMode) {
      if (prog.cashZloty < PLANE_PRICE) return false;
      prog.cashZloty -= PLANE_PRICE;
    }
    prog.ownsPlane = true;
    this.commit();
    return true;
  }

  /** Zmienia aktywny pojazd (jeśli jest już w garażu). */
  selectVehicle(id: VehicleId): boolean {
    if (!isVehicleId(id)) return false;
    const prog = this.state.progression;
    if (!prog.ownedVehicles?.includes(id)) return false;
    if (prog.activeVehicle === id) return true;
    prog.activeVehicle = id;
    this.commit();
    return true;
  }

  /** Kupuje Kryjówkę (Garaż nr 4). */
  buySafehouse(cost = 15000): boolean {
    const prog = this.state.progression;
    if (prog.ownsSafehouse) return false;
    if (this.explorationMode) {
      prog.ownsSafehouse = true;
      this.commit();
      return true;
    }
    if (prog.cashZloty < cost) return false;
    prog.cashZloty -= cost;
    prog.ownsSafehouse = true;
    this.commit();
    return true;
  }

  /** Rozlicza zlecenie kurierskie. */
  completeCourierJob(reward: number): XpGainResult {
    const prog = this.state.progression;
    if (Number.isFinite(reward) && reward > 0) prog.cashZloty += Math.floor(reward);
    const result = this.applyXpGain(35);
    this.commit();
    return result;
  }

  /** Zapisuje czas Odcinka Specjalnego Rajdu PRL i wypłaca nagrodę. */
  recordRallyFinish(stageId: string, timeSec: number, rewardZloty: number): { isRecord: boolean; xpResult: XpGainResult } {
    const prog = this.state.progression;
    if (!prog.rallyRecords) prog.rallyRecords = {};
    const rounded = Math.round(Math.max(0.1, timeSec) * 100) / 100;
    const prev = prog.rallyRecords[stageId];
    const isRecord = prev === undefined || rounded < prev;
    if (isRecord) prog.rallyRecords[stageId] = rounded;
    if (Number.isFinite(rewardZloty) && rewardZloty > 0) prog.cashZloty += Math.floor(rewardZloty);
    const xpResult = this.applyXpGain(60);
    this.commit();
    return { isRecord, xpResult };
  }

  /** Zapisuje rozwiązane połączenie na tablicy śledczej i przyznaje nagrodę. */
  solveBoardLink(link: EvidenceLinkDef): boolean {
    if (!link?.id) return false;
    const prog = this.state.progression;
    if (prog.solvedBoardLinks.includes(link.id)) return false;
    prog.solvedBoardLinks.push(link.id);
    if (Number.isFinite(link.rewardXp) && link.rewardXp > 0) {
      this.applyXpGain(link.rewardXp);
    }
    if (Number.isFinite(link.rewardSalt) && link.rewardSalt > 0) {
      prog.saltDust += Math.floor(link.rewardSalt);
    }
    this.commit();
    return true;
  }

  /** Zapisuje zdjęcie w albumie aparatu Zenit-E (maks. 36 zdjęć). */
  savePhoto(photo: PhotoEntry): void {
    if (!photo?.id || !photo.dataUrl) return;
    const prog = this.state.progression;
    const next: PhotoEntry = {
      id: photo.id,
      timestamp: photo.timestamp || new Date().toISOString(),
      region: isRegionId(photo.region) ? photo.region : this.runtime.currentRegion,
      caption: photo.caption || '',
      ...(photo.revealedGhostId ? { revealedGhostId: photo.revealedGhostId } : {}),
      dataUrl: photo.dataUrl,
    };
    const existingIdx = prog.photos.findIndex((p) => p.id === next.id);
    if (existingIdx !== -1) {
      prog.photos[existingIdx] = next;
    } else {
      prog.photos.push(next);
    }
    if (prog.photos.length > MAX_PHOTOS) {
      prog.photos = prog.photos.slice(-MAX_PHOTOS);
    }
    this.commit();
  }

  /** Oznacza rekwizyt we wnętrzu jako przeszukany i przyznaje opcjonalne nagrody. */
  markPropLooted(propId: string, salt = 0, ammo = 0): boolean {
    if (!propId) return false;
    const prog = this.state.progression;
    if (prog.lootedProps.includes(propId)) return false;
    prog.lootedProps.push(propId);
    if (Number.isFinite(salt) && salt > 0) {
      prog.saltDust += Math.floor(salt);
    }
    if (Number.isFinite(ammo) && ammo > 0) {
      const maxAmmo = computeDerivedStats(prog).maxAmmo;
      prog.ammo = Math.min(maxAmmo, prog.ammo + Math.floor(ammo));
    }
    this.commit();
    return true;
  }

  /** Eksportuje pełny stan zapisu do JSON. */
  exportSaveJson(): string {
    return JSON.stringify(this.state, null, 2);
  }

  /** Importuje zapis z JSON, sanitizuje go i zapisuje do localStorage. */
  importSaveJson(raw: string): boolean {
    if (this.explorationMode) return false;
    try {
      const parsed = JSON.parse(raw);
      const sanitized = sanitizeSave(parsed);
      if (!sanitized) return false;
      this.state = sanitized;
      this.runtime.currentRegion = sanitized.discoveredRegions[0] ?? 'stary_przyplaw';
      this.runtime.combat = createDefaultCombat(this.state.progression);
      this.runtime.activeTarget = null;
      this.runtime.boat = { ...DEFAULT_BOAT };
      this.runtime.handcar = { ...DEFAULT_HANDCAR };
      this.runtime.weather = DEFAULT_WEATHER;
      this.emit();
      this.saveNow();
      return true;
    } catch {
      return false;
    }
  }

  /** Zmienia pogodę doliny (ulotna, nie zapisuje się w SaveData). */
  setWeather(weather: WeatherKind): boolean {
    if (!isWeatherKind(weather) || this.runtime.weather === weather) return false;
    this.runtime.weather = weather;
    this.emit();
    return true;
  }

  /** Ustawia częstotliwość odbiornika (87,5–108,0 MHz, krok 0,1 MHz). */
  setRadioFreq(freqMhz: number): boolean {
    const next = clampRadioFreq(freqMhz, this.runtime.radioFreqMhz);
    if (next === this.runtime.radioFreqMhz) return false;
    this.runtime.radioFreqMhz = next;
    this.emit();
    return true;
  }

  // ── Faza 3: progresja, bronie, walka ─────────────────────────────────────

  /** Wewnętrzne naliczenie XP (bez emisji/zapisu) — używane też przy dropie z wroga. */
  private applyXpGain(amount: number): XpGainResult {
    const prog = this.state.progression;
    const gain = Math.floor(Number.isFinite(amount) ? Math.max(0, amount) : 0);
    const oldLevel = prog.level;
    if (gain <= 0) {
      return { leveledUp: false, newLevel: oldLevel, newlyUnlockedWeapons: [] };
    }

    prog.xp += gain;
    const targetLevel = Math.min(MAX_LEVEL, levelFromXp(prog.xp));
    while (prog.level < targetLevel) {
      prog.level += 1;
      prog.skillPoints += 1;
    }

    const newlyUnlockedWeapons: WeaponId[] = [];
    for (const id of WEAPON_ORDER) {
      const def = WEAPONS[id];
      if (def && def.unlockLevel <= prog.level && !prog.unlockedWeapons.includes(id)) {
        prog.unlockedWeapons.push(id);
        newlyUnlockedWeapons.push(id);
      }
    }
    // Porządek slotów [1..4] niezależnie od kolejności odblokowywania.
    prog.unlockedWeapons = WEAPON_ORDER.filter((id) => prog.unlockedWeapons.includes(id));

    const leveledUp = prog.level > oldLevel;
    if (leveledUp) {
      const derived = computeDerivedStats(prog);
      prog.heals = derived.maxHeals; // odpoczynek po awansie odnawia zioła
    }

    return { leveledUp, newLevel: prog.level, newlyUnlockedWeapons };
  }

  /**
   * Dodaje XP, automatycznie przelicza poziomy wg XP_THRESHOLDS, przyznaje
   * +1 punkt rozwoju za każdy nowy poziom, odnawia zioła i odblokowuje bronie.
   */
  addXp(amount: number): XpGainResult {
    if (!Number.isFinite(amount) || amount <= 0) {
      return { leveledUp: false, newLevel: this.state.progression.level, newlyUnlockedWeapons: [] };
    }
    const result = this.applyXpGain(amount);
    this.commit();
    return result;
  }

  /**
   * Wydaje 1 punkt rozwoju na umiejętność. Podnosi rangę do maxRank i od razu
   * przelicza combat.maxHp / maxLampEnergy (oraz bieżące wartości, jeśli żywy).
   */
  upgradeSkill(key: SkillKey): boolean {
    if (!isSkillKey(key)) return false;
    const prog = this.state.progression;
    const def = SKILLS[key];
    if (!def) return false;
    if (prog.skillPoints <= 0) return false;
    const rank = prog.skills[key] ?? 0;
    if (rank >= def.maxRank) return false;

    const oldDerived = computeDerivedStats(prog);
    prog.skills[key] = rank + 1;
    prog.skillPoints -= 1;
    const newDerived = computeDerivedStats(prog);

    const c = this.runtime.combat;
    const hpGain = newDerived.maxHp - oldDerived.maxHp;
    const lampGain = newDerived.maxLampEnergy - oldDerived.maxLampEnergy;
    const wasAlive = c.hp > 0;
    c.maxHp = newDerived.maxHp;
    if (wasAlive && hpGain !== 0) {
      c.hp = clamp(c.hp + hpGain, 0, c.maxHp);
    } else {
      c.hp = clamp(c.hp, 0, c.maxHp);
    }
    c.maxLampEnergy = newDerived.maxLampEnergy;
    if (lampGain !== 0) {
      c.lampEnergy = clamp(c.lampEnergy + lampGain, 0, c.maxLampEnergy);
    } else {
      c.lampEnergy = clamp(c.lampEnergy, 0, c.maxLampEnergy);
    }

    this.commit();
    return true;
  }

  /** Wybiera aktywną broń, jeśli jest odblokowana. */
  selectWeapon(id: WeaponId): boolean {
    if (!isWeaponId(id)) return false;
    if (!WEAPONS[id]) return false;
    const prog = this.state.progression;
    if (!prog.unlockedWeapons.includes(id)) return false;
    if (prog.activeWeapon === id) return false;
    prog.activeWeapon = id;
    this.commit();
    return true;
  }

  /** Zużywa naboje (domyślnie 1). Zwraca false, jeśli brakuje amunicji. */
  consumeAmmo(count = 1): boolean {
    if (this.explorationMode) return true;
    const n = Math.max(1, Math.floor(Number.isFinite(count) ? count : 1));
    const prog = this.state.progression;
    if (prog.ammo < n) return false;
    prog.ammo -= n;
    this.commit();
    return true;
  }

  /** Dodaje naboje z ograniczeniem do maksimum wynikającego z Kondycji. */
  addAmmo(count: number): void {
    if (this.explorationMode) return;
    if (!Number.isFinite(count) || count <= 0) return;
    const prog = this.state.progression;
    const maxAmmo = computeDerivedStats(prog).maxAmmo;
    const next = Math.min(maxAmmo, prog.ammo + Math.floor(count));
    if (next === prog.ammo) return;
    prog.ammo = next;
    this.commit();
  }

  /** Zużywa 1 zioło i leczy +45 HP (do maximum). */
  useHeal(): { healed: boolean; newHp: number } {
    const prog = this.state.progression;
    const c = this.runtime.combat;
    const currentHp = clamp(c.hp, 0, c.maxHp);
    if (this.explorationMode) {
      c.hp = c.maxHp;
      this.emit();
      return { healed: true, newHp: c.maxHp };
    }
    if (prog.heals <= 0 || currentHp <= 0 || currentHp >= c.maxHp) {
      return { healed: false, newHp: currentHp };
    }
    prog.heals -= 1;
    const newHp = Math.min(c.maxHp, Math.round(currentHp + 45));
    c.hp = newHp;
    this.commit();
    return { healed: true, newHp };
  }

  /** Zadaje graczowi obrażenia; ustawia lastDamageAge = 0 (winieta HUD). */
  applyPlayerDamage(amount: number): { dead: boolean; newHp: number } {
    const c = this.runtime.combat;
    if (this.explorationMode) {
      c.hp = c.maxHp;
      return { dead: false, newHp: c.maxHp };
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      return { dead: c.hp <= 0, newHp: Math.max(0, c.hp) };
    }
    const newHp = Math.max(0, Math.min(c.maxHp, Math.round((c.hp - amount) * 10) / 10));
    if (newHp === c.hp) {
      return { dead: newHp <= 0, newHp };
    }
    c.hp = newHp;
    c.lastDamageAge = 0;
    c.inCombat = newHp > 0;
    if (newHp <= 0) {
      c.nearestEnemyDist = Number.POSITIVE_INFINITY;
      c.nearestEnemyName = null;
    }
    this.emit();
    return { dead: newHp <= 0, newHp };
  }

  /**
   * Powrót do obozu przy grobli: pełne HP i energia latarni, min. 4 naboje
   * i 3 zioła, wyjście z wnętrza, pozycja DEFAULT_SPAWN. Postępy zostają.
   */
  respawnAtCamp(): void {
    const prog = this.state.progression;
    const derived = computeDerivedStats(prog);
    const c = this.runtime.combat;
    c.hp = c.maxHp;
    c.lampEnergy = c.maxLampEnergy;
    c.inCombat = false;
    c.nearestEnemyDist = Number.POSITIVE_INFINITY;
    c.nearestEnemyName = null;
    c.dodgeCooldownRatio = 0;
    c.weaponCooldownRatio = 0;
    c.lastDamageAge = 999;

    prog.ammo = Math.min(derived.maxAmmo, Math.max(prog.ammo, 4));
    prog.heals = Math.min(derived.maxHeals, Math.max(prog.heals, 3));

    this.state.playerX = DEFAULT_SPAWN.x;
    this.state.playerZ = DEFAULT_SPAWN.z;
    this.state.currentInterior = null;
    this.runtime.currentRegion = 'stary_przyplaw';
    this.runtime.activeTarget = null;
    this.runtime.playerHeadingRad = 0;
    this.runtime.boat = { ...this.runtime.boat, boarded: false, speed: 0 };
    this.runtime.sonar = { ...DEFAULT_SONAR };
    this.commit();
    this.saveNow();
  }

  /**
   * Rejestruje pokonanego przeciwnika (raz na spawn): dodaje XP, amunicję
   * z dropu i zwraca informację o ewentualnym awansie.
   */
  markEnemyDefeated(id: string, xpReward: number, ammoDrop: number): EnemyDefeatResult {
    const prog = this.state.progression;
    if (!id || prog.defeatedEnemies.includes(id)) {
      return { defeated: false, leveledUp: false, newLevel: prog.level, newlyUnlockedWeapons: [] };
    }
    prog.defeatedEnemies.push(id);

    const drop = Math.floor(finiteNumber(ammoDrop, 0));
    if (drop > 0) {
      const maxAmmo = computeDerivedStats(prog).maxAmmo;
      prog.ammo = Math.min(maxAmmo, prog.ammo + drop);
    }
    const gain = this.applyXpGain(finiteNumber(xpReward, 0));
    this.commit();
    return { defeated: true, ...gain };
  }

  // ── Faza 4: warsztat, ulepszenia broni, minigry, odznaczenia ──────────────

  /** Dodaje Pył Solny (surowiec warsztatu polowego). */
  addSaltDust(amount: number): void {
    if (!Number.isFinite(amount) || amount <= 0) return;
    const gain = Math.floor(amount);
    if (gain <= 0) return;
    this.state.progression.saltDust += gain;
    this.commit();
  }

  /** Wytwarza amunicję z Pyłu Solnego wg CRAFT_RECIPES.ammo. */
  craftAmmo(): boolean {
    if (this.explorationMode) {
      this.commit();
      return true;
    }
    const prog = this.state.progression;
    const recipe = CRAFT_RECIPES.ammo;
    const maxAmmo = computeDerivedStats(prog).maxAmmo;
    if (prog.saltDust < recipe.cost || prog.ammo >= maxAmmo) return false;
    prog.saltDust -= recipe.cost;
    prog.ammo = Math.min(maxAmmo, prog.ammo + recipe.amount);
    this.commit();
    return true;
  }

  /** Wytwarza zioła lecznicze z Pyłu Solnego wg CRAFT_RECIPES.heal. */
  craftHeal(): boolean {
    if (this.explorationMode) {
      this.commit();
      return true;
    }
    const prog = this.state.progression;
    const recipe = CRAFT_RECIPES.heal;
    const maxHeals = computeDerivedStats(prog).maxHeals;
    if (prog.saltDust < recipe.cost || prog.heals >= maxHeals) return false;
    prog.saltDust -= recipe.cost;
    prog.heals = Math.min(maxHeals, prog.heals + recipe.amount);
    this.commit();
    return true;
  }

  /**
   * Ulepsza broń (poziom I -> II -> III) za Pył Solny wg WEAPON_UPGRADE_COSTS.
   */
  upgradeWeapon(id: WeaponId): { upgraded: boolean; newTier: number } {
    if (!isWeaponId(id)) return { upgraded: false, newTier: 1 };
    const prog = this.state.progression;
    const tier = prog.weaponTiers[id] ?? 1;
    if (!prog.unlockedWeapons.includes(id) || tier >= 3) {
      return { upgraded: false, newTier: tier };
    }
    if (this.explorationMode) {
      const newTier = tier + 1;
      prog.weaponTiers[id] = newTier;
      this.commit();
      return { upgraded: true, newTier };
    }
    const cost = WEAPON_UPGRADE_COSTS[tier];
    if (typeof cost !== 'number' || !Number.isFinite(cost) || prog.saltDust < cost) {
      return { upgraded: false, newTier: tier };
    }
    prog.saltDust -= cost;
    const newTier = tier + 1;
    prog.weaponTiers[id] = newTier;
    this.commit();
    return { upgraded: true, newTier };
  }

  /** Oznacza minigrę jako rozwiązaną (raz na ID) i przyznaje nagrody. */
  markMinigameSolved(
    id: string,
    rewardXp: number,
    rewardSalt: number,
    rewardAmmo: number,
  ): boolean {
    const prog = this.state.progression;
    if (!id || prog.solvedMinigames.includes(id)) return false;
    prog.solvedMinigames.push(id);

    const salt = Math.floor(finiteNumber(rewardSalt, 0));
    if (salt > 0) prog.saltDust += salt;

    const ammo = Math.floor(finiteNumber(rewardAmmo, 0));
    if (ammo > 0) {
      const maxAmmo = computeDerivedStats(prog).maxAmmo;
      prog.ammo = Math.min(maxAmmo, prog.ammo + ammo);
    }

    const xp = finiteNumber(rewardXp, 0);
    if (xp > 0) this.applyXpGain(xp);

    this.commit();
    return true;
  }

  /** Odblokowuje odznaczenie Instytutu (raz na ID). */
  unlockAchievement(id: string): boolean {
    const prog = this.state.progression;
    if (!id || prog.unlockedAchievements.includes(id)) return false;
    prog.unlockedAchievements.push(id);
    this.commit();
    return true;
  }

  /** Rejestruje wyzwolone wydarzenie fabularne/WOW (raz na ID). */
  markEventTriggered(id: string): boolean {
    const prog = this.state.progression;
    if (!id || prog.triggeredEvents.includes(id)) return false;
    prog.triggeredEvents.push(id);
    this.commit();
    return true;
  }

  /** Rejestruje wyłowioną skrzynię z wody (raz na ID) i przyznaje nagrody. */
  markSalvaged(id: string, xp: number, salt: number, ammo: number): boolean {
    const prog = this.state.progression;
    if (!id || prog.salvagedSpots.includes(id)) return false;
    prog.salvagedSpots.push(id);

    const saltGain = Math.floor(finiteNumber(salt, 0));
    if (saltGain > 0) prog.saltDust += saltGain;

    const ammoGain = Math.floor(finiteNumber(ammo, 0));
    if (ammoGain > 0) {
      const maxAmmo = computeDerivedStats(prog).maxAmmo;
      prog.ammo = Math.min(maxAmmo, prog.ammo + ammoGain);
    }

    const xpGain = finiteNumber(xp, 0);
    if (xpGain > 0) this.applyXpGain(xpGain);

    this.commit();
    return true;
  }

  /**
   * Rozpoczyna Nową Grę+ (Archiwum 1988). Zwiększa `ngPlusCount`, zachowuje
   * poziom, XP, umiejętności, bronie, ulepszenia, ekwipunek, zdjęcia,
   * osiągnięcia i pył solny, a resetuje świat i śledztwo do początku pętli.
   */
  startNewGamePlus(): void {
    this.cancelPendingSave();
    if (this.poseEmitTimer !== null) {
      clearTimeout(this.poseEmitTimer);
      this.poseEmitTimer = null;
    }

    const prevProg = this.state.progression;
    const derived = computeDerivedStats(prevProg);

    this.state.playerX = DEFAULT_SPAWN.x;
    this.state.playerZ = DEFAULT_SPAWN.z;
    this.state.currentInterior = null;
    this.state.waterLevel = 3;
    this.state.discoveredRegions = [];
    this.state.visitedInteriors = [];
    this.state.collectedArtifacts = [];
    this.state.heardEchoes = [];
    this.state.inspectedPois = [];
    this.state.activatedSluices = [];
    this.state.solvedTestimonies = [];
    this.state.heardStations = [];
    this.state.completedQuests = [];
    this.state.flags = {};
    this.state.talkedNpcs = [];
    this.state.endingReached = null;
    this.state.playTimeSec = 0;

    this.state.progression = {
      level: prevProg.level,
      xp: prevProg.xp,
      skillPoints: prevProg.skillPoints,
      skills: { ...prevProg.skills },
      unlockedWeapons: [...prevProg.unlockedWeapons],
      weaponTiers: { ...prevProg.weaponTiers },
      activeWeapon: prevProg.activeWeapon,
      ammo: Math.min(derived.maxAmmo, Math.max(prevProg.ammo, 6)),
      heals: derived.maxHeals,
      saltDust: prevProg.saltDust,
      ownedGear: [...prevProg.ownedGear],
      defeatedEnemies: [],
      solvedMinigames: [],
      unlockedAchievements: [...prevProg.unlockedAchievements],
      solvedBoardLinks: [],
      lootedProps: [],
      triggeredEvents: [],
      salvagedSpots: [],
      ngPlusCount: (prevProg.ngPlusCount ?? 0) + 1,
      photos: (prevProg.photos ?? []).map((ph) => ({ ...ph })),
      cashZloty: prevProg.cashZloty,
      ownedSupplies: [...prevProg.ownedSupplies],
      taxiFaresCompleted: prevProg.taxiFaresCompleted,
      ownedVehicles: [...(prevProg.ownedVehicles ?? ['maluch'])],
      activeVehicle: prevProg.activeVehicle ?? 'maluch',
      ownsSafehouse: !!prevProg.ownsSafehouse,
      ownsPlane: !!prevProg.ownsPlane,
      rallyRecords: { ...(prevProg.rallyRecords ?? {}) },
    };

    const muted = this.runtime.muted;
    this.runtime = defaultRuntime(this.state.progression);
    this.runtime.muted = muted;

    this.emit();
    this.saveNow();
  }

  /** Scalony patch runtime walki (HP, latarnia, kooldowny, najbliższy wróg). */
  setCombatRuntime(patch: Partial<CombatRuntime>): void {
    if (!patch || typeof patch !== 'object') return;
    const next = mergeCombat(this.runtime.combat, patch, this.state.progression);
    if (combatsEqual(this.runtime.combat, next)) return;
    this.runtime.combat = next;
    this.emit();
  }

  setObjectiveText(text: string): boolean {
    const next = text ?? '';
    if (this.runtime.objectiveText === next) return false;
    this.runtime.objectiveText = next;
    this.emit();
    return true;
  }

  setMuted(muted: boolean): boolean {
    const next = !!muted;
    if (this.runtime.muted === next) return false;
    this.runtime.muted = next;
    this.emit();
    return true;
  }

  /** Ustawia kilka pól runtime w jednej emisji. */
  setRuntime(patch: Partial<RuntimeState>): void {
    let changed = false;
    if (patch.currentRegion !== undefined && isRegionId(patch.currentRegion) && patch.currentRegion !== this.runtime.currentRegion) {
      this.runtime.currentRegion = patch.currentRegion;
      changed = true;
    }
    if (patch.activeTarget !== undefined) {
      const prev = this.runtime.activeTarget;
      const next = patch.activeTarget;
      const same =
        (prev === null && next === null) ||
        (prev !== null &&
          next !== null &&
          prev.kind === next.kind &&
          prev.id === next.id &&
          prev.label === next.label &&
          prev.sublabel === next.sublabel &&
          prev.distance === next.distance);
      if (!same) {
        this.runtime.activeTarget = next ? { ...next } : null;
        changed = true;
      }
    }
    if (patch.sonar !== undefined) {
      this.runtime.sonar = sanitizeSonar(patch.sonar);
      changed = true;
    }
    if (patch.boat !== undefined) {
      const nextBoat = sanitizeBoat(patch.boat);
      if (!boatsEqual(this.runtime.boat, nextBoat)) {
        this.runtime.boat = nextBoat;
        changed = true;
      }
    }
    if (patch.weather !== undefined && isWeatherKind(patch.weather) && patch.weather !== this.runtime.weather) {
      this.runtime.weather = patch.weather;
      changed = true;
    }
    if (patch.radioFreqMhz !== undefined) {
      const nextFreq = clampRadioFreq(patch.radioFreqMhz, this.runtime.radioFreqMhz);
      if (nextFreq !== this.runtime.radioFreqMhz) {
        this.runtime.radioFreqMhz = nextFreq;
        changed = true;
      }
    }
    if (patch.combat !== undefined) {
      const nextCombat = mergeCombat(this.runtime.combat, patch.combat, this.state.progression);
      if (!combatsEqual(this.runtime.combat, nextCombat)) {
        this.runtime.combat = nextCombat;
        changed = true;
      }
    }
    if (patch.objectiveText !== undefined && patch.objectiveText !== this.runtime.objectiveText) {
      this.runtime.objectiveText = patch.objectiveText;
      changed = true;
    }
    if (patch.muted !== undefined && !!patch.muted !== this.runtime.muted) {
      this.runtime.muted = !!patch.muted;
      changed = true;
    }
    if (patch.playerHeadingRad !== undefined && Number.isFinite(patch.playerHeadingRad)) {
      this.runtime.playerHeadingRad = patch.playerHeadingRad;
    }
    if (changed) this.emit();
  }

  updateRuntime(patch: Partial<RuntimeState>): void {
    this.setRuntime(patch);
  }

  /**
   * Aktualizuje pozycję gracza bez emisji (wywoływane co klatkę). Zapis jest
   * debounced. HUD może czytać pozycję przez getPlayerPose().
   */
  setPlayerPose(x: number, z: number, headingRad?: number): void {
    let changed = false;
    if (Number.isFinite(x) && x !== this.state.playerX) {
      this.state.playerX = x;
      changed = true;
    }
    if (Number.isFinite(z) && z !== this.state.playerZ) {
      this.state.playerZ = z;
      changed = true;
    }
    if (
      headingRad !== undefined &&
      Number.isFinite(headingRad) &&
      headingRad !== this.runtime.playerHeadingRad
    ) {
      this.runtime.playerHeadingRad = headingRad;
      changed = true;
    }
    if (changed) {
      // Pozycja żyje w SaveData, ale HUD (mapa, strzałka) potrzebuje jej na żywo.
      // Emitujemy z throttle ~12 Hz + trailing, żeby nie zalewać listenerów.
      const now = Date.now();
      const elapsed = now - this.lastPoseEmitAt;
      if (elapsed >= 80) {
        this.lastPoseEmitAt = now;
        this.emit();
      } else if (this.poseEmitTimer === null) {
        this.poseEmitTimer = setTimeout(() => {
          this.poseEmitTimer = null;
          this.lastPoseEmitAt = Date.now();
          this.emit();
        }, 80 - elapsed);
      }
      this.scheduleSave();
    }
  }

  setPlayerPosition(x: number, z: number): void {
    this.setPlayerPose(x, z);
  }

  /** Zapisuje czas gry (sekundy) i planuje autozapis. */
  updatePlayTime(seconds: number): void {
    if (!Number.isFinite(seconds) || seconds < 0) return;
    if (Math.abs(seconds - this.state.playTimeSec) < 0.05) return;
    this.state.playTimeSec = seconds;
    this.scheduleSave();
  }

  /** Dodaje czas gry (sekundy). */
  addPlayTime(deltaSeconds: number): void {
    if (!Number.isFinite(deltaSeconds) || deltaSeconds <= 0) return;
    this.state.playTimeSec += deltaSeconds;
    this.scheduleSave();
  }

  /** Bezpośrednie ustawienie poziomu wody (np. wczytanie zapisu / debug). */
  setWaterLevel(level: WaterLevel): boolean {
    if (!isWaterLevel(level) || this.state.waterLevel === level) return false;
    this.state.waterLevel = level;
    this.commit();
    return true;
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Zapis
  // ───────────────────────────────────────────────────────────────────────────

  /** Natychmiastowy zapis do localStorage. Zwraca true przy powodzeniu. */
  saveNow(): boolean {
    this.cancelPendingSave();
    if (this.explorationMode) return false;
    return this.writeStorage();
  }

  /** Zapisz teraz, jeśli oczekuje debounced autozapis. */
  flushSave(): void {
    if (this.explorationMode) {
      this.cancelPendingSave();
      return;
    }
    if (this.saveTimer !== null) {
      this.saveNow();
    }
  }

  /** Usuwa zapis z localStorage (nie resetuje bieżącego stanu w pamięci). */
  clearSave(): void {
    this.cancelPendingSave();
    if (this.explorationMode) return;
    this.removeStoredSave();
  }

  /** Zwalnia nasłuchy i anuluje oczekujący zapis. */
  dispose(): void {
    this.disposed = true;
    this.flushSave();
    if (this.poseEmitTimer !== null) {
      clearTimeout(this.poseEmitTimer);
      this.poseEmitTimer = null;
    }
    this.listeners.clear();
    if (this.ownBrowser) {
      window.removeEventListener('pagehide', this.beforeUnloadHandler);
      window.removeEventListener('beforeunload', this.beforeUnloadHandler);
      document.removeEventListener('visibilitychange', this.visibilityHandler);
    }
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Wewnętrzne
  // ───────────────────────────────────────────────────────────────────────────

  private hasClue(id: string): boolean {
    return (
      this.state.collectedArtifacts.includes(id) ||
      this.state.heardEchoes.includes(id)
    );
  }

  private commit(): void {
    this.emit();
    this.scheduleSave();
  }

  /**
   * Zbiera zmiany z jednej klatki silnika w jedno powiadomienie (najwyżej ~30 na sekundę). Bez tego każda
   * klatka kopiowała cały stan i odświeżała HUD osobno dla pozycji, sonaru, zegara, walki i pojazdów.
   */
  frame(update: () => void): void {
    this.inFrame = true;
    try {
      update();
    } finally {
      this.inFrame = false;
    }
    const now = Date.now();
    if (this.frameDirty && now - this.lastFrameEmitAt >= 30) {
      this.lastFrameEmitAt = now;
      this.emit();
    }
  }

  private emit(): void {
    if (this.inFrame) {
      this.frameDirty = true;
      return;
    }
    this.frameDirty = false;
    if (this.listeners.size === 0) return;
    const snapshot = this.getSnapshot();
    for (const listener of [...this.listeners]) {
      try {
        listener(snapshot);
      } catch (err) {
        console.error('[GameStore] Błąd listenera:', err);
      }
    }
  }

  private scheduleSave(): void {
    if (this.disposed || this.explorationMode) return;
    this.cancelPendingSave();
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      this.writeStorage();
    }, 180);
  }

  /** W locie zapisujemy pilota przy hangarze, nie w powietrzu. */
  private serialize(): string {
    return JSON.stringify(PLANE_STATE.flying ? { ...this.state, playerX: PLANE_STATE.saveX, playerZ: PLANE_STATE.saveZ } : this.state);
  }

  private writeStorage(): boolean {
    if (this.explorationMode) return false;
    const storage = this.getStorage();
    if (!storage) return false;
    try {
      storage.setItem(SAVE_KEY, this.serialize());
      return true;
    } catch (err) {
      const isQuota =
        (err instanceof DOMException &&
          (err.name === 'QuotaExceededError' || err.name === 'NS_ERROR_DOM_QUOTA_REACHED')) ||
        (typeof err === 'object' &&
          err !== null &&
          'name' in err &&
          (err as { name?: string }).name === 'QuotaExceededError');
      if (isQuota && this.state.progression.photos.length > QUOTA_TRIM_PHOTOS) {
        this.state.progression.photos = this.state.progression.photos.slice(-QUOTA_TRIM_PHOTOS);
        try {
          storage.setItem(SAVE_KEY, this.serialize());
          return true;
        } catch (retryErr) {
          console.warn('[GameStore] Zapis po przycięciu zdjęć nie powiódł się:', retryErr);
          return false;
        }
      }
      console.warn('[GameStore] Nie udało się zapisać stanu:', err);
      return false;
    }
  }

  private cancelPendingSave(): void {
    if (this.saveTimer !== null) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
  }

  private getStorage(): Storage | null {
    try {
      if (typeof localStorage === 'undefined') return null;
      return localStorage;
    } catch {
      return null;
    }
  }

  private readSave(): SaveData | null {
    try {
      const storage = this.getStorage();
      if (!storage) return null;
      const raw = storage.getItem(SAVE_KEY);
      if (!raw) return null;
      return sanitizeSave(JSON.parse(raw));
    } catch (err) {
      console.error('[GameStore] Zapis jest nieczytelny:', err);
      return null;
    }
  }

  private removeStoredSave(): void {
    if (this.explorationMode) return;
    try {
      this.getStorage()?.removeItem(SAVE_KEY);
    } catch {
      // ignore
    }
  }
}

/** Wspólny singleton. */
export const gameStore = new GameStore();
export default gameStore;
