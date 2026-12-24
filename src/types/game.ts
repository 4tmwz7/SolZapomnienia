import type { JobsState } from '../data/jobs';
import type { PrlState } from '../data/prlFun';
export type RegionId =
  | 'stary_przyplaw'
  | 'nowy_brzeg'
  | 'archipelag_kapliczek'
  | 'wiezienie_solne'
  | 'zatopiona_stacja'
  | 'solne_wyrobiska'
  | 'cmentarzysko_barek'
  | 'dno_rzeki'
  | 'tunel_kolejowy'
  | 'sanatorium_brzezina'
  | 'elektrownia_wodna'
  | 'las_utopionych'
  | 'cmentarz_parafialny'
  | 'osada_rybacka'
  | 'wyspa_radarowa'
  | 'zatopiona_katedra'
  | 'miasteczko_widmo'
  | 'bunkier_hydrologii'
  | 'wielki_most'
  | 'solna_pustynia'
  | 'autostrada_solna'
  | 'osada_szyb_7'
  | 'solnogrod';

export type InteriorId =
  | 'dom_matki'
  | 'zakrystia'
  | 'kino_baltyk'
  | 'wiezienie_blok'
  | 'nastawnia_stacji'
  | 'posterunek_mo'
  | 'latarnia_wnetrze'
  | 'zatopiony_kosciol'
  | 'apteka_nowy_brzeg'
  | 'szacht_solny'
  | 'wagon_pocztowy'
  | 'krypta_katedry'
  | 'archiwum_obiektu_04'
  | 'ratusz_nowy_brzeg'
  | 'sanatorium_hol'
  | 'turbinownia_zapory'
  | 'baza_radarowa_centrum'
  | 'podziemne_miasto'
  | 'kopalnia_s47'
  | 'capital_ratusz'
  | 'capital_kawiarnia'
  | 'capital_redakcja'
  | 'capital_podsluchownia'
  | 'capital_warsztat';

export type WeatherKind = 'mist' | 'rain' | 'amber_dusk' | 'stillness' | 'salt_storm';

export type DayPhase = 'dawn' | 'day' | 'dusk' | 'night';

export type WaterLevel = 3 | 2 | 1 | 0;

export const WATER_HEIGHTS: Record<WaterLevel, number> = {
  3: 4.8,
  2: 2.3,
  1: 0.2,
  0: -2.4,
};

export const WATER_LABELS: Record<WaterLevel, { meter: string; title: string }> = {
  3: { meter: '+4,8 m', title: 'Wysoka Woda' },
  2: { meter: '+2,3 m', title: 'Pierwszy Odpływ' },
  1: { meter: '+0,2 m', title: 'Odsłonięte Progi' },
  0: { meter: '-2,4 m', title: 'Suche Dno Rzeki' },
};

export const WEATHER_LABELS: Record<WeatherKind, string> = {
  mist: 'Gęsta mgła',
  rain: 'Popielny deszcz',
  amber_dusk: 'Bursztynowy zmierzch',
  stillness: 'Cisza przed odpływem',
  salt_storm: 'Sztorm Solny',
};

export const DAY_PHASE_LABELS: Record<DayPhase, string> = {
  dawn: 'Świt nad doliną',
  day: 'Pochmurny dzień',
  dusk: 'Bursztynowy zmierzch',
  night: 'Mglista noc',
};

/** Ogromna dolina 2800 × 2800 jednostek (-1400..1400), 20 regionów */
export const WORLD_HALF_SIZE = 1400;

// ─────────────────────────────────────────────────────────────────────────────
// Walka, bronie, przeciwnicy, bossowie, sklep i progresja
// ─────────────────────────────────────────────────────────────────────────────

export type WeaponId = 'lom' | 'lampa_blysk' | 'rakietnica' | 'harpun';

export type VehicleId =
  | 'maluch'
  | 'fiat125p'
  | 'polonez'
  | 'wolga'
  | 'wsk125'
  // klasyki z Warsztatu Bogdana — tych nie ma w sklepie garażu
  | 'syrena_sport'
  | 'stratopolonez'
  | 'warszawa_210'
  | 'mercedes_w123'
  | 'porsche_911_pewex';

export interface VehicleDef {
  id: VehicleId;
  name: string;
  priceZloty: number;
  maxSpeed: number;
  fareMult: number;
  canDoTaxi: boolean;
  shortEffect: string;
  description: string;
  /** przyczepność i żwawość; brak = 1 */
  grip?: number;
  accel?: number;
}

export interface CourierJob {
  packageName: string;
  destinationName: string;
  destX: number;
  destZ: number;
  rewardZloty: number;
  timeLeftSec: number;
}

export interface RallyGate {
  x: number;
  z: number;
}

export interface RallyStageDef {
  id: string;
  name: string;
  subtitle: string;
  rewardZloty: number;
  gates: RallyGate[];
}

export interface RallyState {
  stageId: string;
  stageName: string;
  gateIndex: number;
  totalGates: number;
  elapsedSec: number;
}

export interface GpsWaypoint {
  x: number;
  z: number;
  label?: string;
}

export type EnemyKind =
  | 'topielec'
  | 'bezimie'
  | 'stroz_wyrobisk'
  | 'boss_dzwonnik'
  | 'boss_naczelnik';

export type SkillKey = 'wytrzymalosc' | 'sila' | 'latarnia' | 'kondycja';

export type ShopItemId =
  | 'wodery'
  | 'wzmacniacz_sonaru'
  | 'flary_magnezowe'
  | 'mapa_skrytek';

export interface ShopItemDef {
  id: ShopItemId;
  name: string;
  seller: 'stanislawa' | 'jozef';
  costSalt: number;
  shortEffect: string;
  description: string;
}

export type SupplyItemId =
  | 'supply_medkit'
  | 'supply_ammo'
  | 'supply_flashlight'
  | 'supply_taxi_tune'
  | 'supply_flaregun'
  | 'supply_vest'
  | 'supply_harpoon';

/** Pozycja Sklepu z Zaopatrzeniem (płatność w złotówkach z 1987 r.). */
export interface SupplyItemDef {
  id: SupplyItemId;
  name: string;
  priceZloty: number;
  repeatable?: boolean;
  shortEffect: string;
  description: string;
}

export interface TaxiFare {
  passenger: string;
  destinationName: string;
  destX: number;
  destZ: number;
  rewardZloty: number;
  timeLeftSec: number;
}

export interface TaxiState {
  boarded: boolean;
  activeFare: TaxiFare | null;
  activeVehicle?: VehicleId;
  highBeam?: boolean;
  fuelBoostSec?: number;
  courier?: CourierJob | null;
  rally?: RallyState | null;
  gpsWaypoint?: GpsWaypoint | null;
}

export interface WeaponDef {
  id: WeaponId;
  slot: 1 | 2 | 3 | 4;
  name: string;
  shortName: string;
  kind: 'melee' | 'flash' | 'projectile';
  damage: number;
  range: number;
  cooldownSec: number;
  knockback: number;
  stunSec: number;
  burnDamage?: number;
  energyCost?: number;
  usesAmmo?: boolean;
  unlockLevel: number;
  description: string;
}

export interface SkillDef {
  key: SkillKey;
  name: string;
  maxRank: number;
  shortBonus: string;
  description: string;
}

export interface EnemyArchetypeDef {
  kind: EnemyKind;
  name: string;
  maxHp: number;
  damage: number;
  speed: number;
  aggroRadius: number;
  leashRadius: number;
  attackRange: number;
  attackWindupSec: number;
  attackCooldownSec: number;
  xpReward: number;
  ammoDrop: number;
  isBoss?: boolean;
  description: string;
}

export interface EnemySpawnDef {
  id: string;
  kind: EnemyKind;
  region: RegionId;
  x: number;
  z: number;
  patrolRadius: number;
  accessibleAtWater: WaterLevel;
}

export interface PhotoEntry {
  id: string;
  timestamp: string;
  region: RegionId;
  caption: string;
  revealedGhostId?: string;
  dataUrl: string;
}

export interface EvidenceLinkDef {
  id: string;
  fromId: string;
  toId: string;
  title: string;
  insight: string;
  rewardXp: number;
  rewardSalt: number;
}

export interface GameSettings {
  postProcessing: boolean;
  bloomEnabled?: boolean;
  filmGrainEnabled?: boolean;
  vignetteEnabled?: boolean;
  shadowQuality: 'low' | 'medium' | 'high';
  rayTracing?: 'off' | 'medium' | 'high';
  resolutionMode?: 'native' | 'native_ssaa' | 'fsr_quality' | 'fsr_1440' | 'auto_drs';
  fsrSharpness?: number;
  /** Wyjście HDR: 'auto' = gdy przeglądarka zgłasza ekran HDR. */
  hdr?: 'off' | 'auto' | 'on';
  /** Szczytowa jasność ekranu w nitach (400–1000). */
  hdrPeakNits?: number;
  fov?: number;
  invertY?: boolean;
  reduceCameraShake?: boolean;
  touchpadMode?: boolean;
  /** Oscyloskop w rogu ekranu razem z ciągłym niskim buczeniem tła. */
  oscilloscope?: boolean;
  difficulty?: 'story' | 'balanced' | 'harsh';
  hudScale?: number;
  crowdDensity?: 'low' | 'medium' | 'high';
  fpsLimit?: 0 | 30 | 45 | 60 | 90;
  voiceWhispers?: boolean;
  /** Tryb syntezatora mowy (lektor, narrator, dialogi, echa). */
  voiceSynthMode?: 'auto' | 'browser' | 'formant' | 'off';
  /** Głośność syntezatora mowy (0..1). */
  voiceVolume?: number;
  /** Domyślny widok z 1. osoby (FPP) w budynkach i podziemiach. */
  interiorFpp?: boolean;
  ambientVolume: number;
  sfxVolume: number;
  radioVolume: number;
  mouseSensitivity: number;
  showMinimap: boolean;
  /** Minimapa za kierownicą obraca się z autem (inaczej północ zawsze u góry). */
  minimapRotate?: boolean;
  /** Linia i znacznik prowadzące do bieżącego celu. */
  objectiveGuide?: boolean;
}

export interface TimeOfDayState {
  /** Godzina 0..24 (start ~16.5 — późne popołudnie) */
  hour: number;
  phase: DayPhase;
}

export interface HandcarState {
  x: number;
  z: number;
  t: number;
  speed: number;
  boarded: boolean;
  branchToTunnel: boolean;
}

export interface PlayerProgression {
  level: number;
  xp: number;
  skillPoints: number;
  skills: Record<SkillKey, number>;
  unlockedWeapons: WeaponId[];
  weaponTiers: Record<WeaponId, number>;
  activeWeapon: WeaponId;
  ammo: number;
  heals: number;
  saltDust: number;
  ownedGear: ShopItemId[];
  defeatedEnemies: string[];
  solvedMinigames: string[];
  unlockedAchievements: string[];
  solvedBoardLinks: string[];
  lootedProps: string[];
  triggeredEvents: string[];
  salvagedSpots: string[];
  ngPlusCount: number;
  photos: PhotoEntry[];
  /** Portfel: złotówki przeddenominacyjne (1987). */
  cashZloty: number;
  ownedSupplies: SupplyItemId[];
  taxiFaresCompleted: number;
  ownedVehicles: VehicleId[];
  activeVehicle: VehicleId;
  ownsSafehouse: boolean;
  /** Własna awionetka PZL-104 z aeroklubu. */
  ownsPlane?: boolean;
  rallyRecords: Record<string, number>;
}

export interface CombatRuntime {
  hp: number;
  maxHp: number;
  lampEnergy: number;
  maxLampEnergy: number;
  inCombat: boolean;
  nearestEnemyDist: number;
  nearestEnemyName: string | null;
  dodgeCooldownRatio: number;
  weaponCooldownRatio: number;
  lastDamageAge: number;
  activeBossName?: string | null;
  activeBossHpRatio?: number;
}

// ─────────────────────────────────────────────────────────────────────────────
// Świat, wnętrza, fabuła
// ─────────────────────────────────────────────────────────────────────────────

export interface RegionMeta {
  id: RegionId;
  name: string;
  subtitle: string;
  center: { x: number; z: number };
  radius: number;
  requiredWaterLevel: WaterLevel;
  description: string;
  ambientHint: string;
  mapColor: string;
}

export interface InteriorDef {
  id: InteriorId;
  name: string;
  subtitle: string;
  region: RegionId;
  exteriorX: number;
  exteriorZ: number;
  returnX: number;
  returnZ: number;
  accessibleAtWater: WaterLevel;
  width: number;
  depth: number;
  height: number;
  spawnX: number;
  spawnZ: number;
  exitX: number;
  exitZ: number;
  theme:
    | 'house'
    | 'church'
    | 'cinema'
    | 'prison'
    | 'station'
    | 'police'
    | 'lighthouse'
    | 'sunken_church'
    | 'pharmacy'
    | 'salt_mine'
    | 'mail_wagon'
    | 'cathedral_crypt'
    | 'bunker_archive'
    | 'town_hall'
    | 'sanatorium'
    | 'power_plant'
    | 'radar_ops'
    | 'underground_city'
    | 'giant_mine';
  /** Automatyczna kamera z 1. osoby (FPP) pod ziemią */
  firstPerson?: boolean;
  ambientNote: string;
}

export interface FastTravelDef {
  id: string;
  name: string;
  region: RegionId;
  x: number;
  z: number;
  accessibleAtWater: WaterLevel;
}

export interface RadioStationDef {
  id: string;
  freqMhz: number;
  name: string;
  regionHint?: RegionId;
  year: string;
  signalType: 'voice' | 'morse' | 'choir' | 'numbers';
  transcript: string;
}

export interface SideQuestDef {
  id: string;
  title: string;
  giverNpc: NpcId;
  region: RegionId;
  description: string;
  requiredClues: string[];
  completionText: string;
}

export interface ArtifactDef {
  id: string;
  title: string;
  region: RegionId;
  interiorId?: InteriorId;
  x: number;
  z: number;
  accessibleAtWater: WaterLevel;
  hiddenUntilSonar?: boolean;
  year?: string;
  shortDesc: string;
  loreText: string;
  clueTag: string;
  visualType: 'lantern' | 'box' | 'tape' | 'document' | 'relic' | 'key';
}

export interface EchoDef {
  id: string;
  title: string;
  speaker: string;
  year: string;
  region: RegionId;
  interiorId?: InteriorId;
  x: number;
  z: number;
  accessibleAtWater: WaterLevel;
  transcript: string;
  clueTag: string;
  frequencyHz: number;
}

export interface PoiDef {
  id: string;
  title: string;
  region: RegionId;
  interiorId?: InteriorId;
  x: number;
  z: number;
  accessibleAtWater: WaterLevel;
  category: 'shrine' | 'ruin' | 'sign' | 'memory' | 'shortcut';
  inspectionText: string;
}

export interface SluiceDef {
  id: string;
  title: string;
  region: RegionId;
  x: number;
  z: number;
  targetWaterLevel: WaterLevel;
  requiredTestimonies: number;
  lockedMessage: string;
  activatedMessage: string;
}

export type NpcId =
  | 'jozef'
  | 'halina'
  | 'marek'
  | 'tomasz'
  | 'zofia'
  | 'wladyslaw'
  | 'irena'
  | 'leon'
  | 'kowalczyk'
  | 'stanislawa'
  | 'boleslaw'
  | 'henryk'
  | 'ryszard'
  | 'archiwista'
  | 'przeor'
  | 'jadwiga'
  | 'zieba'
  | 'borowski'
  | 'kret'
  | 'wanda'
  | 'kazimierz'
  | 'kowal'
  | 'maja'
  | 'helena'
  | 'sowa'
  | 'radecki'
  | 'bogdan';

export interface DialogueChoice {
  text: string;
  nextNodeId: string | null;
  requiresClue?: string;
  requiresTestimony?: string;
  requiresWaterMax?: WaterLevel;
  setsFlag?: string;
  triggersEnding?: EndingId;
  requiresFlag?: string;
  /** Opcja znika, gdy flaga jest ustawiona. */
  hiddenIfFlag?: string;
  /** Nie pokazuj opcji, dopóki jest zablokowana (zamiast wyszarzenia). */
  hideWhenLocked?: boolean;
  lockedHint?: string;
}

export interface DialogueNode {
  id: string;
  speaker: string;
  text: string;
  choices: DialogueChoice[];
}

export interface NpcDef {
  id: NpcId;
  name: string;
  role: string;
  region: RegionId;
  interiorId?: InteriorId;
  x: number;
  z: number;
  accessibleAtWater: WaterLevel;
  coatColor: string;
  accentColor: string;
  greetingNodeByWater?: Partial<Record<WaterLevel, string>>;
  defaultStartNode: string;
  nodes: Record<string, DialogueNode>;
}

export interface TestimonyDef {
  id: string;
  title: string;
  personName: string;
  year: string;
  cluePair: [string, string];
  summary: string;
  fullText: string;
  hint: string;
}

export type EndingId =
  | 'uwolnienie_matki'
  | 'zamiana_imion'
  | 'przerwanie_paktu'
  | 'wieczna_cisza'
  | 'pociag_widmo'
  | 'prawda_obiektu_04';

export interface EndingDef {
  id: EndingId;
  title: string;
  subtitle: string;
  epilogue: string[];
  /** Akapity podmieniane, gdy gracz przeżył daną scenę (`index` w `epilogue`). */
  epilogueVariants?: Array<{ index: number; flag: string; text: string }>;
  quote: string;
}

export type MinigameKind = 'morse' | 'safe_dial' | 'winch';

export interface SalvageSpotDef {
  id: string;
  title: string;
  region: RegionId;
  x: number;
  z: number;
  minWaterLevel: WaterLevel;
  rewardXp: number;
  rewardSalt: number;
  rewardAmmo: number;
  loreText: string;
}

export interface MinigameStationDef {
  id: string;
  kind: MinigameKind;
  title: string;
  subtitle: string;
  region: RegionId;
  interiorId?: InteriorId;
  x: number;
  z: number;
  accessibleAtWater: WaterLevel;
  morseCode?: string;
  safeCombination?: [number, number, number];
  clueText: string;
  rewardXp: number;
  rewardSalt: number;
  rewardAmmo: number;
  rewardTitle: string;
  rewardLore: string;
}

export interface AchievementDef {
  id: string;
  title: string;
  description: string;
  stamp: string;
}

export interface InteriorPropDef {
  id: string;
  interiorId: InteriorId;
  kind: 'drawer' | 'gramophone' | 'switch';
  label: string;
  x: number;
  z: number;
  rewardSalt?: number;
  rewardAmmo?: number;
  noteText: string;
}

export interface InteractableTarget {
  kind:
    | 'artifact'
    | 'echo'
    | 'poi'
    | 'npc'
    | 'sluice'
    | 'monolith'
    | 'door_enter'
    | 'door_exit'
    | 'boat_board'
    | 'boat_disembark'
    | 'handcar_board'
    | 'handcar_disembark'
    | 'taxi_board'
    | 'taxi_disembark'
    | 'cpn_fuel'
    | 'safehouse_garage'
    | 'minigame'
    | 'interior_prop'
    | 'shop_open'
    | 'salvage_spot'
    | 'ambient_npc'
    | 'guide_npc'
    | 'contemplation'
    | 'minecart_board'
    | 'minecart_disembark'
    | 'capital_service'
    | 'airport'
    | 'resort';
  id: string;
  label: string;
  sublabel?: string;
  role?: string;
  x: number;
  z: number;
  distance: number;
}

export interface SonarSignal {
  strength: number;
  frequencyHz: number;
  bearingRad: number;
  nearestDist: number;
  pulseAge: number;
}

export interface BoatState {
  x: number;
  z: number;
  yaw: number;
  speed: number;
  boarded: boolean;
}

export type StorylineId = 'main' | 'case2' | 'capital';

export interface SaveData {
  version: number;
  /** Aktywny główny wątek fabularny ('main' = Kronika Zalanych, 'case2' = Sprawa Szybu Siódmego, 'capital' = Solnogród). */
  activeStoryline?: StorylineId;
  /** Stan firmy rolniczej, nieruchomości i sprzedaży soli (serializowany obiekt AgriState). */
  agri?: unknown;
  /** Zarobki w Solnogrodzie: klasyki, chatki, zdjęcia dla Kuriera, przewozy (data/jobs.ts). */
  jobs?: JobsState;
  /** Klasyki PRL z podwórek GS: historyjki, butelki, kapsle, flipper (data/prlFun.ts). */
  prl?: PrlState;
  playerX: number;
  playerZ: number;
  currentInterior: InteriorId | null;
  waterLevel: WaterLevel;
  discoveredRegions: RegionId[];
  visitedInteriors: InteriorId[];
  collectedArtifacts: string[];
  heardEchoes: string[];
  inspectedPois: string[];
  activatedSluices: string[];
  solvedTestimonies: string[];
  heardStations: string[];
  completedQuests: string[];
  flags: Record<string, boolean>;
  talkedNpcs: NpcId[];
  endingReached: EndingId | null;
  playTimeSec: number;
  progression: PlayerProgression;
  settings: GameSettings;
}

export interface MinecartState {
  boarded: boolean;
  speed: number;
  headlamp: boolean;
  /** Nazwa najbliższej stacji/komory na trasie. */
  nextStation: string;
  /** Wybrana zwrotnica na kolejnym rozjeździe (-1 lewo, 0 prosto, 1 prawo). */
  switchDir: -1 | 0 | 1;
  /** Dostępne kierunki na nadchodzącym rozjeździe (puste, jeśli brak rozjazdu). */
  upcomingBranches: Array<{ dir: -1 | 0 | 1; label: string }>;
  /** Odległość od wejścia do kopalni (w metrach). */
  depthMeters: number;
}

export interface GameSnapshot extends SaveData {
  currentRegion: RegionId;
  activeTarget: InteractableTarget | null;
  sonar: SonarSignal;
  boat: BoatState;
  handcar: HandcarState;
  combat: CombatRuntime;
  weather: WeatherKind;
  timeOfDay: TimeOfDayState;
  radioFreqMhz: number;
  objectiveText: string;
  muted: boolean;
  taxi?: TaxiState;
  minecart?: MinecartState;
  /** Stan runtime Trybu Eksploracji (nigdy nie trafia do SaveData / localStorage). */
  exploration?: boolean;
  /** Aktywnie śledzone zadanie poboczne (null = główna sprawa fabularna). */
  trackedQuestId?: string | null;
}
