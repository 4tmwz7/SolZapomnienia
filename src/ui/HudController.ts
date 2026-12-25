/**
 * HudController — cały diegetyczny interfejs „Soli Zapomnienia” w #ui-root.
 *
 * Zawiera: ekran tytułowy, HUD (region / wnętrze, poziom rzeki, trop, przyciski),
 * oscyloskop sonaru (Canvas2D), prompt interakcji, toasty, panel dialogowy NPC
 * (z warunkami wyborów i zakończeniami), Kodeks Zalanych z 4 zakładkami
 * (Artefakty i Echa, Dedukcja, Mapa Doliny 2800×2800 z szybką podróżą,
 * Kronika i Pomiary) oraz ekran epilogu.
 *
 * Użycie:
 *   const hud = new HudController({
 *     callbacks: {
 *       onNewExpedition: () => game.startNew(),
 *       onContinue: () => game.continueSave(),
 *       onFastTravel: (stop) => game.teleportPlayer(stop.x, stop.z, stop.region),
 *       onSluiceActivated: (sluice, newLevel) => world.setWaterLevel(newLevel),
 *     },
 *   });
 *   // HUD sam słucha gameStore, klawiszy J/Tab/M/Esc i rysuje mapę/oscyloskop.
 *   // Jeśli gra liczy snapshoty sama: hud.update(snapshot).
 *
 * Sterowanie w grze: E, SPACJA i ruch obsługuje silnik gry; HUD przechwytuje
 * J / Tab / M / Esc oraz klawisze paneli i blokuje ruch, gdy overlay jest otwarty
 * (callback `onOverlayChange`).
 */

import { UpdateController } from './UpdateController';
import { addFinaleTape, finaleEnd, resolveFinale } from '../data/finale';
import { IS_MOBILE } from '../mobile/device';
import {
  WATER_HEIGHTS,
  WATER_LABELS,
  WEATHER_LABELS,
  WORLD_HALF_SIZE,
  type ArtifactDef,
  type BoatState,
  type DialogueChoice,
  type DialogueNode,
  type EchoDef,
  type EndingDef,
  type EndingId,
  type FastTravelDef,
  type GameSnapshot,
  type InteriorDef,
  type InteriorId,
  type InteractableTarget,
  type NpcDef,
  type NpcId,
  type PoiDef,
  type RadioStationDef,
  type RegionId,
  type RegionMeta,
  type SideQuestDef,
  type SkillKey,
  type StorylineId,
  type SluiceDef,
  type SonarSignal,
  type TestimonyDef,
  type WaterLevel,
  type WeatherKind,
  type WeaponId,
} from '../types/game';
import { drawSatelliteTiles, getSatelliteMap, satelliteSheetStage } from './SatelliteMap';
import {
  CRAFT_RECIPES,
  ENEMY_SPAWNS,
  SKILL_ORDER,
  SKILLS,
  WEAPON_ORDER,
  WEAPON_TIER_LABELS,
  WEAPON_UPGRADE_COSTS,
  VEHICLES,
  WEAPONS,
  XP_THRESHOLDS,
  computeDerivedStats,
  formatZloty,
  getEffectiveWeaponStats,
  getXpForNextLevel,
} from '../data/combat';
import { carRadioPlayer, type CarRadioState } from '../systems/CarRadioPlayer';
import { voiceSynth, type VoiceRole } from '../systems/VoiceSynth';
import { CONTEMPLATION_SPOTS } from '../data/monologues';
import { computeLabyrinthLength, INTERIOR_LABYRINTHS } from '../data/labyrinths';
import { MINE_BOUNDS, MINE_CHAMBERS, MINE_HALLS } from '../data/mineData';
import { mineGround, minePlan, stationLevel } from '../engine/mineLevels';
import { getAftermathGreeting } from '../data/aftermath';
import { CHARACTER_BONDS } from '../data/characterBonds';
import { countValleyTestimonies } from '../data/objectives';
import {
  CAPITAL_CHARACTERS,
  evaluateCapitalChoice,
  getCapitalGreetingNode,
  type CapitalDialogueChoice,
} from '../data/capitalStory';
import {
  CAPITAL_SERVICE_SPOTS,
  CAPITAL_WORLD_HALF,
  PROVINCE_VILLAGES,
} from '../engine/CapitalWorldBuilder';
import { MOUNTAIN_SUMMIT } from '../engine/MountainZoneBuilder';
import { audioEngine, type AudioEngine, type RadioSignalType } from '../systems/AudioEngine';
import {
  gameStore,
  type GameStore,
} from '../systems/GameStore';
import {
  ACHIEVEMENTS,
  ARTIFACTS,
  ECHOES,
  FAST_TRAVEL_STOPS,
  INTERIOR_PROPS,
  INTERIORS,
  MINIGAMES,
  POIS,
  RADIO_STATIONS,
  REGIONS,
  SALVAGE_SPOTS,
  SLUICES,
} from '../data/world';
import {
  ENDINGS,
  MONOLITH_DIALOGUE,
  MONOLITH_START_NODE,
  NG_PLUS_BANNER,
  NPCS,
  SIDE_QUESTS,
  TESTIMONIES,
} from '../data/narrative';
import type { Objective } from '../data/objectives';
import { STORY_TITLES, isStoryFinished, resolveStoryEnding, type StoryEnding } from '../data/storyEndings';
import { addFoundThing } from '../data/foundThings';
import { storyRecap } from '../data/recap';
import { drawProvince } from './ProvinceMap';
import { areaName } from './Minimap';
import { navRoute } from '../engine/NavRoute';
import { SEA_MAP } from '../engine/SeaBuilder';
import { CITY_AREAS, CITY_RIVER } from '../data/cityStreets';
import { LAND_PONDS, LAND_RIVER } from '../data/landscape';
import { MASSIF_LAKES, MASSIF_PEAKS, MASSIF_PLACES } from '../data/massif';
import { WILD_LAKES, WILD_PLACES } from '../data/wildlands';
import type { GuideNpcDef } from '../data/ambientDialogues';

// ─────────────────────────────────────────────────────────────────────────────
// Typy publiczne
// ─────────────────────────────────────────────────────────────────────────────

export type CodexTab = 'evidence' | 'deduction' | 'map' | 'chronicle' | 'character';
export type OverlayKind = 'none' | 'codex' | 'map' | 'dialogue' | 'radio' | 'title' | 'ending';
export type ToastVariant = 'info' | 'echo' | 'clue' | 'testimony' | 'warning';

export interface ToastOptions {
  title?: string;
  text: string;
  kicker?: string;
  meta?: string;
  variant?: ToastVariant;
  duration?: number;
}

export interface HudCallbacks {
  /** „Nowa Ekspedycja” — store został już zresetowany, gra ma ustawić świat. */
  onNewExpedition?: (storyline?: StorylineId) => void;
  /** Przejście do kolejnej historii z zachowaniem ekwipunku i postępu. */
  onSwitchStoryline?: (storyline: StorylineId) => void;
  /** Pokazano kartę końcową Historii II lub III. */
  onStoryEnding?: () => void;
  /** Gracz zamknął kartę końcową i zostaje w świecie. */
  onStoryEndingClosed?: () => void;
  /** „Tryb Eksploracji” — wszystko odblokowane, bez zapisu. */
  onExplorationMode?: () => void;
  /** Teleport kliknięciem dowolnego miejsca na mapie [M] w Trybie Eksploracji. */
  onExplorationTeleport?: (x: number, z: number) => void;
  /** Teleport do wybranej komory w Kopalni Soli S-47 po kliknięciu na mapie [M]. */
  onMineChamberTeleport?: (x: number, z: number, label: string) => void;
  /** „Kontynuuj” — gra ma odtworzyć stan z save'a. */
  onContinue?: () => void;
  /** Zapis postępu do pliku .json; zwraca komunikat dla gracza. */
  onSaveToFile?: () => string;
  /** Wybór pliku i wczytanie; `null`, gdy gracz się rozmyślił. */
  onLoadFromFile?: () => Promise<{ ok: boolean; text: string } | null>;
  /** Włącza albo wyłącza autozapis do wskazanego pliku. */
  onToggleAutosave?: () => Promise<string | null>;
  /** Stan autozapisu: czy przeglądarka go umie i do jakiego pliku pisze. */
  getAutosave?: () => { available: boolean; file: string | null };
  /** Powrót do menu z Kodeksu / Epilogu. */
  onReturnToMenu?: () => void;
  /** Kliknięto przystanek szybkiej podróży (store już przeniósł gracza). */
  onFastTravel?: (stop: FastTravelDef) => void;
  onSluiceActivated?: (sluice: SluiceDef, newLevel: WaterLevel) => void;
  onEnding?: (endingId: EndingId) => void;
  /** Wejście do grywalnego epilogu po zakończeniu. */
  onEnterEpilogue?: (endingId: EndingId) => void;
  /** Uruchomienie Nowej Gry+ (Archiwum 1988). */
  onStartNewGamePlus?: () => void;
  onDialogueOpen?: (npc: NpcDef) => void;
  onDialogueClose?: (npcId?: NpcId) => void;
  onChoiceSelected?: (choice: DialogueChoice, npcId?: NpcId) => void;
  onMuteChanged?: (muted: boolean) => void;
  /** `[V]` lub klik w etykietę pogody — gra ma zmienić pogodę (i store.setWeather). */
  onCycleWeather?: () => void;
  /** Faza 3: wybór broni z paska HUD lub Kodeksu. */
  onSelectWeapon?: (id: WeaponId) => void;
  /** Ręczne postawienie / usunięcie punktu GPS na Mapie Satelitarnej [M]. */
  onSetGpsWaypoint?: (x: number, z: number) => void;
  onClearGpsWaypoint?: () => void;
  /** Faza 3: użycie ziół leczniczych `[H]`. */
  onUseHeal?: () => void;
  /** Faza 3: rozwój umiejętności w zakładce Postaci. */
  onUpgradeSkill?: (key: SkillKey) => void;
  /** Faza 3: odrodzenie przy obozie po śmierci. */
  onRespawn?: () => void;
  /** Faza 4: warsztat polowy — wytworzenie amunicji. */
  onCraftAmmo?: () => void;
  /** Faza 4: warsztat polowy — wytworzenie ziół. */
  onCraftHeal?: () => void;
  /** Faza 4: warsztat polowy — ulepszenie broni. */
  onUpgradeWeapon?: (id: WeaponId) => void;
  /** `none` = można sterować postacią; każda inna wartość = UI przejęło sterowanie. */
  onOverlayChange?: (overlay: OverlayKind) => void;
  onOpenHelp?: () => void;
  onOpenBenchmark?: () => void;
}

export interface HudData {
  regions: RegionMeta[];
  interiors: InteriorDef[];
  artifacts: ArtifactDef[];
  echoes: EchoDef[];
  pois: PoiDef[];
  sluices: SluiceDef[];
  fastTravelPoints: FastTravelDef[];
  radioStations: RadioStationDef[];
  sideQuests: SideQuestDef[];
  npcs: NpcDef[];
  testimonies: TestimonyDef[];
  endings: EndingDef[];
}

export interface HudControllerOptions {
  root?: HTMLElement;
  store?: GameStore;
  audio?: AudioEngine;
  data?: Partial<HudData>;
  callbacks?: HudCallbacks;
  /** Domyślnie true — pokaż ekran tytułowy. */
  showTitle?: boolean;
}

interface DialogueContext {
  name: string;
  role: string;
  coatColor: string;
  accentColor: string;
  npcId?: NpcId;
  npc?: NpcDef;
  nodes: Record<string, DialogueNode>;
  nodeId: string;
  /** Rozmowa z przewodnikiem: odznaka i indeksy opcji otwierających stragan. */
  badge?: GuideNpcDef['badge'];
  shopChoices?: ReadonlySet<number>;
  onOpenShop?: () => void;
}

interface ToastItem {
  id: number;
  title?: string;
  text: string;
  kicker?: string;
  meta?: string;
  variant: ToastVariant;
}

interface ConditionResult {
  ok: boolean;
  reason?: string;
}

interface MapStopHit {
  stop: FastTravelDef;
  x: number;
  y: number;
  active: boolean;
}

interface MapProjection {
  w: number;
  h: number;
  scale: number;
  ox: number;
  oy: number;
}

// ─────────────────────────────────────────────────────────────────────────────
// Stałe i pomocnicze
// ─────────────────────────────────────────────────────────────────────────────

const TAU = Math.PI * 2;
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI'];
const TABS: Array<{ id: CodexTab; label: string; short: string }> = [
  { id: 'evidence', label: 'Artefakty i Echa', short: 'Dowody' },
  { id: 'deduction', label: 'Zeznania', short: 'Zeznania' },
  { id: 'map', label: 'Mapa Doliny', short: 'Mapa' },
  { id: 'chronicle', label: 'Kronika i Pomiary', short: 'Kronika' },
  { id: 'character', label: 'Postać i Broń', short: 'Postać' },
];

const COLORS = {
  paper: '#E6DEC8',
  ink: '#2B2620',
  inkSoft: '#51483c',
  blue: '#24354A',
  brass: '#8F6F3E',
  copper: '#9C4E2E',
  phosphor: '#6E8F63',
} as const;

const SATELLITE_MAP_SIZE = 512;
const RADIO_MIN_MHZ = 87.5;
const RADIO_MAX_MHZ = 108.0;
const RADIO_TOLERANCE_MHZ = 0.4;
const WEATHER_ORDER: WeatherKind[] = ['amber_dusk', 'mist', 'rain', 'stillness', 'salt_storm'];
const SIGNAL_TYPE_LABELS: Record<RadioSignalType, string> = {
  voice: 'GŁOS',
  morse: 'MORSE',
  choir: 'CHÓR',
  numbers: 'LICZBY',
};

const DEFAULT_HUD_DATA: HudData = {
  regions: Object.values(REGIONS),
  interiors: Object.values(INTERIORS),
  artifacts: ARTIFACTS,
  echoes: ECHOES,
  pois: POIS,
  sluices: SLUICES,
  fastTravelPoints: FAST_TRAVEL_STOPS,
  radioStations: RADIO_STATIONS,
  sideQuests: SIDE_QUESTS,
  npcs: NPCS,
  testimonies: TESTIMONIES,
  endings: Object.values(ENDINGS),
};

const FEMALE_NPCS: ReadonlySet<string> = new Set([
  'irena', 'stanislawa', 'halina', 'zofia', 'archiwista', 'jadwiga', 'wanda', 'maja', 'helena',
]);

/** „Józef” i „Przewoźnik Józef” to ta sama osoba; liczy się wspólne słowo w nazwie. */
function sameSpeaker(speaker: string, name: string): boolean {
  const words = new Set(name.toLowerCase().split(/[^\p{L}]+/u).filter((w) => w.length > 2));
  return speaker.toLowerCase().split(/[^\p{L}]+/u).some((w) => w.length > 2 && words.has(w));
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function goalMarkup(goal: Objective): string {
  const p = goal.progress;
  const headLabel = goal.isSideQuest ? 'ZADANIE POBOCZNE' : 'CEL';
  return `<div class="goal${goal.isSideQuest ? ' goal--sidequest' : ''}" data-goal>
    ${goal.actLabel ? `<p class="goal__act" style="margin:0 0 3px;font:600 10.5px/1.2 'IBM Plex Mono',monospace;letter-spacing:.06em;text-transform:uppercase;color:${goal.isSideQuest ? '#8b5e1a' : '#2f4b66'}">${escapeHtml(goal.actLabel)}</p>` : ''}
    <div class="goal__head">
      <span class="hud-label">${headLabel}</span>
      <span class="goal__live" hidden><i class="goal__arrow" aria-hidden="true">↑</i><b class="goal__dist"></b></span>
    </div>
    <p class="goal__title">${escapeHtml(goal.title)}</p>
    <p class="goal__detail">${escapeHtml(goal.detail)}</p>
    ${goal.note ? `<p class="goal__note">${escapeHtml(goal.note)}</p>` : ''}
    ${p ? `<p class="goal__progress">${escapeHtml(p.label)} <b>${p.done}/${p.total}</b></p>` : ''}
    ${goal.isSideQuest ? `<button type="button" data-action="untrack-quest" style="margin-top:6px;padding:3px 8px;font:600 10.5px/1.2 'IBM Plex Mono',monospace;background:rgba(36,53,74,.09);border:1px solid rgba(36,53,74,.35);color:#24354a;cursor:pointer">← Wróć do głównej sprawy</button>` : ''}
  </div>`;
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatDuration(totalSeconds: number): string {
  const sec = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) return `${h} godz. ${String(m).padStart(2, '0')} min`;
  if (m > 0) return `${m} min ${String(s).padStart(2, '0')} s`;
  return `${s} s`;
}

/** Różnica kątów w zakresie (-PI, PI]. */
function angleDelta(a: number, b: number): number {
  let d = a - b;
  while (d > Math.PI) d -= TAU;
  while (d < -Math.PI) d += TAU;
  return d;
}

function formatFreq(mhz: number): string {
  return mhz.toFixed(1).replace('.', ',');
}

function hexToRgba(hex: string, alpha: number): string {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex.trim());
  if (!m) return `rgba(143, 111, 62, ${alpha})`;
  return `rgba(${parseInt(m[1], 16)}, ${parseInt(m[2], 16)}, ${parseInt(m[3], 16)}, ${alpha})`;
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawHaloText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  font: string,
  color: string,
  align: CanvasTextAlign = 'center',
  haloWidth = 3.5,
): void {
  if (!text) return;
  ctx.save();
  ctx.font = font;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(230, 222, 200, 0.9)';
  ctx.lineWidth = haloWidth;
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
  ctx.restore();
}

/** Nazwa na dużej mapie wraz z miejscami, w których może stanąć (od najlepszego). */
interface MapLabel {
  text: string;
  font: string;
  color: string;
  halo: number;
  /** Wysokość wiersza w pikselach arkusza. */
  size: number;
  /** Nazwa konieczna staje zawsze; zwykła znika, gdy nie ma na nią miejsca. */
  must: boolean;
  spots: [x: number, y: number, align: 'left' | 'center' | 'right'][];
}

type LabelBox = [x0: number, y0: number, x1: number, y1: number];

const boxOverlap = (a: LabelBox, b: LabelBox): number =>
  Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));

/** Rozstawia nazwy w podanej kolejności tak, by nie zachodziły na siebie, na znaki i na ramkę. */
function placeMapLabels(ctx: CanvasRenderingContext2D, labels: MapLabel[], taken: LabelBox[], x0: number, x1: number, h: number): void {
  for (const label of labels) {
    ctx.font = label.font;
    const tw = ctx.measureText(label.text).width;
    let best: { x: number; y: number; box: LabelBox; cost: number } | null = null;
    for (const [sx, sy, align] of label.spots) {
      const wanted = align === 'center' ? sx - tw / 2 : align === 'left' ? sx : sx - tw;
      const left = clamp(wanted, x0 + 6, Math.max(x0 + 6, x1 - 6 - tw));
      const y = clamp(sy, 8 + label.size / 2, h - 8 - label.size / 2);
      const box: LabelBox = [left - 3, y - label.size / 2 - 1, left + tw + 3, y + label.size / 2 + 1];
      const cost = taken.reduce((sum, other) => sum + boxOverlap(box, other), 0);
      if (!best || cost < best.cost) best = { x: left, y, box, cost };
      if (cost === 0) break;
    }
    if (!best || (best.cost > 0 && !label.must)) continue;
    taken.push(best.box);
    drawHaloText(ctx, label.text, best.x, best.y, label.font, label.color, 'left', label.halo);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// HudController
// ─────────────────────────────────────────────────────────────────────────────

export class HudController {
  private readonly root: HTMLElement;
  private readonly store: GameStore;
  private readonly audio: AudioEngine;
  private readonly data: HudData;
  private readonly callbacks: HudCallbacks;

  private readonly regionById = new Map<RegionId, RegionMeta>();
  private readonly interiorById = new Map<InteriorId, InteriorDef>();
  private readonly artifactById = new Map<string, ArtifactDef>();
  private readonly echoById = new Map<string, EchoDef>();
  private readonly testimonyById = new Map<string, TestimonyDef>();
  private readonly npcById = new Map<NpcId, NpcDef>();

  // Referencje DOM
  private hudEl!: HTMLElement;
  private hudCardEl!: HTMLElement;
  private promptEl!: HTMLElement;
  private toastsEl!: HTMLElement;
  private boatStatusEl!: HTMLElement;
  private taxiStatusEl!: HTMLElement;
  private spaceHintText!: HTMLElement;
  private carRadioEl!: HTMLElement;
  private carRadioFileEl!: HTMLInputElement;
  private carRadioState: CarRadioState = carRadioPlayer.getState();
  private unsubCarRadio: (() => void) | null = null;
  private lastTaxiSignature = '';
  private titleEl!: HTMLElement;
  private readonly updates = new UpdateController();
  private dialogueEl!: HTMLElement;
  private journalEl!: HTMLElement;
  private radioEl!: HTMLElement;
  private endingEl!: HTMLElement;
  private photoHintEl!: HTMLElement;
  private scopeCanvas!: HTMLCanvasElement;
  private scopeCtx: CanvasRenderingContext2D | null = null;
  private compassEl!: HTMLElement;
  private compassCanvas!: HTMLCanvasElement;
  private compassCtx: CanvasRenderingContext2D | null = null;
  private compassWeatherEl!: HTMLElement;
  private compassWeatherBtn!: HTMLElement;
  private compassReadoutEl!: HTMLElement;
  private combatHudEl!: HTMLElement;
  private damageVignetteEl!: HTMLElement;

  // Radio — referencje dynamiczne
  private radioSlider: HTMLInputElement | null = null;
  private radioFreqEl: HTMLElement | null = null;
  private radioNeedleEl: HTMLElement | null = null;
  private radioBarsEl: HTMLElement | null = null;
  private radioSignalTxtEl: HTMLElement | null = null;
  private radioLiveEl: HTMLElement | null = null;
  private radioStationEl: HTMLElement | null = null;
  private radioHeardMarksEl: HTMLElement | null = null;
  private radioHeardCountEl: HTMLElement | null = null;
  private radioPrevBtn: HTMLButtonElement | null = null;
  private radioNextBtn: HTMLButtonElement | null = null;

  // Stan UI
  private screen: 'title' | 'game' | 'ending' = 'title';
  private codexTab: CodexTab | null = null;
  private lastNonMapTab: CodexTab = 'evidence';
  private dialogue: DialogueContext | null = null;
  private radioOpen = false;
  private photoMode = false;
  private objective: Objective | null = null;
  private mapExploreAction: 'teleport' | 'gps' = 'teleport';
  private currentEnding: EndingId | null = null;
  private chronicleNotice = '';
  /** Komunikat pod menu tytułowym (plik zapisu, ostrzeżenie przed nową grą). */
  private titleNotice = '';
  private armedNew: StorylineId | null = null;
  private lastOverlayNotified: OverlayKind | null = null;
  private lastEndingSeen: EndingId | null = null;

  private latest: GameSnapshot;
  private latestHeading = 0;
  private viewHeading: number | null = null;
  private lastHudSignature = '';
  private lastPromptSignature = '';
  private lastProgressKey = '';
  private lastAudioEnvKey = '';
  private lastBoatAudioKey = '';
  private lastWeatherSig = '';
  private lastHeadingReadout = '';
  private lastCombatSignature = '';
  private lastVignetteOpacity = -1;
  private questCheckInFlight = false;

  // Radio — stan typowania i strojenia
  private radioUpdating = false;
  private radioShownStationId: string | null = null;
  private radioTypingTimer: ReturnType<typeof setTimeout> | null = null;
  private radioTypingFull = '';
  private radioTypingIndex = 0;
  private radioTypingEl: HTMLElement | null = null;

  // Dedukcja
  private deduction: {
    a: string | null;
    b: string | null;
    feedback: { kind: 'ok' | 'info' | 'error'; text: string } | null;
  } = { a: null, b: null, feedback: null };

  // Toasty
  private toasts: ToastItem[] = [];
  private toastSeq = 0;
  private toastTimers = new Map<number, ReturnType<typeof setTimeout>>();

  // Mapa
  private mapCanvas: HTMLCanvasElement | null = null;
  private mapBase: HTMLCanvasElement | null = null;
  private mapKey = '';
  private mapStops: MapStopHit[] = [];
  private planLines: ReturnType<typeof minePlan> | null = null;
  private get minePlanLines(): ReturnType<typeof minePlan> { return (this.planLines ??= minePlan(3)); }
  private mineChamberHits: Array<{ x: number; y: number; wx: number; wz: number; label: string }> = [];
  private mapHoverStop: string | null = null;
  private mapProjection: MapProjection = { w: 0, h: 0, scale: 1, ox: 0, oy: 0 };
  private mapShowValleyInInterior = false;
  private mapWorldScope: 'valley' | 'province' = 'valley';
  /** Flaga finału wybrana w rozmowie; karta końcowa pokazuje się po jej zamknięciu. */
  private pendingFinale: string | null = null;
  /** Przybliżenie arkusza wojewódzkiego; null = cały arkusz. */
  private mapView: { scale: number; cx: number; cz: number } | null = null;
  private mapDrag: { id: number; x: number; y: number; moved: boolean } | null = null;

  // Pętla animacji i nasłuchy
  private rafId = 0;
  private disposed = false;
  private unsubscribeStore: (() => void) | null = null;

  constructor(options?: HudControllerOptions);
  constructor(root: HTMLElement, options?: Omit<HudControllerOptions, 'root'>);
  constructor(
    store: GameStore,
    audio: AudioEngine,
    data?: Partial<HudData>,
    callbacks?: HudCallbacks,
  );
  constructor(
    arg1?:
      | HudControllerOptions
      | HTMLElement
      | GameStore,
    arg2?:
      | Omit<HudControllerOptions, 'root'>
      | AudioEngine,
    arg3?: Partial<HudData>,
    arg4?: HudCallbacks,
  ) {
    let opts: HudControllerOptions = {};
    if (arg1 && typeof arg1 === 'object' && 'getSnapshot' in arg1 && 'subscribe' in arg1) {
      opts = {
        store: arg1 as GameStore,
        audio: arg2 as AudioEngine | undefined,
        data: arg3,
        callbacks: arg4,
      };
    } else if (typeof HTMLElement !== 'undefined' && arg1 instanceof HTMLElement) {
      opts = { ...(arg2 as Omit<HudControllerOptions, 'root'> | undefined), root: arg1 };
    } else if (arg1) {
      opts = arg1 as HudControllerOptions;
    }

    this.store = opts.store ?? gameStore;
    this.audio = opts.audio ?? audioEngine;
    this.callbacks = opts.callbacks ?? {};
    this.data = { ...DEFAULT_HUD_DATA, ...(opts.data ?? {}) };

    const root =
      opts.root ??
      (typeof document !== 'undefined' ? document.getElementById('ui-root') : null);
    if (!root) {
      throw new Error('[HudController] Brak elementu #ui-root.');
    }
    this.root = root;

    this.indexData();

    this.latest = this.store.getSnapshot();
    this.latestHeading = this.store.getPlayerHeading();
    if (this.latest.muted || this.audio.isMuted) {
      this.latest.muted = true;
      this.audio.setMuted(true);
      this.store.setMuted(true);
      this.latest = this.store.getSnapshot();
    }
    this.lastEndingSeen = this.latest.endingReached;
    this.lastProgressKey = this.progressKey(this.latest);
    this.syncAudioEnvironment(this.latest);
    this.syncBoatAudio(this.latest);

    this.mountShell();
    this.bindEvents();

    this.unsubscribeStore = this.store.subscribe((snap) => this.handleStore(snap));

    if (opts.showTitle === false) {
      this.screen = 'game';
      this.titleEl.hidden = true;
      this.refreshHud(true);
    } else {
      this.screen = 'title';
      this.renderTitle();
    }
    this.syncOverlay(true);

    if (typeof document !== 'undefined' && 'fonts' in document) {
      void document.fonts.ready.then(() => {
        this.mapBase = null;
        this.mapKey = '';
      });
    }

    if (typeof requestAnimationFrame === 'function') {
      this.rafId = requestAnimationFrame(this.tick);
    }
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Publiczne API
  // ───────────────────────────────────────────────────────────────────────────

  /** Aktualizuje HUD gotowym snapshotem (alternatywa do automatycznej subskrypcji). */
  update(snapshot: GameSnapshot): void {
    this.handleStore(snapshot);
  }

  /** Tylko sonar (np. z pętli gry, gdy reszta stanu idzie przez store). */
  setSonar(signal: SonarSignal): void {
    this.latest = { ...this.latest, sonar: { ...signal } };
  }

  /** Obrót kamery: kompas pokazuje to, co widać na ekranie, a nie zwrot postaci. */
  setViewYaw(camYaw: number): void {
    if (Number.isFinite(camYaw)) this.viewHeading = camYaw + Math.PI;
  }

  /** Kierunek patrzenia gracza na mapie (radiany; 0 = północ). */
  setPlayerHeading(headingRad: number): void {
    if (Number.isFinite(headingRad)) this.latestHeading = headingRad;
  }

  setCallbacks(callbacks: Partial<HudCallbacks>): void {
    Object.assign(this.callbacks, callbacks);
  }

  showTitle(): void {
    this.screen = 'title';
    this.titleNotice = '';
    this.armedNew = null;
    this.dialogue = null;
    this.codexTab = null;
    this.photoMode = false;
    this.shutdownRadio();
    this.currentEnding = null;
    this.dialogueEl.innerHTML = '';
    this.journalEl.innerHTML = '';
    this.endingEl.innerHTML = '';
    this.renderTitle();
    this.syncOverlay();
  }

  /** Zamyka ekran tytułowy i pokazuje HUD (bez resetowania stanu). */
  startGame(): void {
    if (this.screen !== 'title') return;
    this.screen = 'game';
    this.latest = this.store.getSnapshot();
    this.latestHeading = this.store.getPlayerHeading();
    this.lastEndingSeen = this.latest.endingReached;
    this.refreshHud(true);
    this.syncOverlay();
  }

  /** Alias dla `startGame()` — wygodny, gdy gra wywołuje HUD po starcie. */
  hideTitle(): void {
    this.startGame();
  }

  /** Otwiera Kodeks Zalanych na wskazanej zakładce. */
  openCodex(tab: CodexTab = 'evidence', silent = false): void {
    if (this.screen !== 'game' || this.dialogue) return;
    if (!silent) this.audio.playUiClick();
    if (this.radioOpen) this.shutdownRadio();
    this.photoMode = false;
    this.codexTab = tab;
    if (tab === 'map') {
      this.mapShowValleyInInterior = false;
      // arkusz, na którym gracz naprawdę stoi
      const { playerX, playerZ } = this.latest;
      this.mapWorldScope = IS_MOBILE || Math.max(Math.abs(playerX), Math.abs(playerZ)) > WORLD_HALF_SIZE ? 'province' : 'valley';
      this.mapBase = null;
      this.mapKey = '';
      // telefon ma jedną mapę całego świata, otwartą na okolicy gracza
      this.mapView = IS_MOBILE ? { scale: 0.24, cx: playerX, cz: playerZ } : null;
    } else {
      this.lastNonMapTab = tab;
    }
    this.chronicleNotice = '';
    this.refreshHud(true);
    this.renderJournal();
    this.syncOverlay();
  }

  /** Zamyka Kodeks / Mapę / Radio / Dialog. */
  closeOverlay(silent = false): void {
    if (this.screen !== 'game') return;
    if (this.dialogue) {
      this.closeDialogue(silent);
      return;
    }
    if (this.radioOpen) {
      this.closeRadio(silent);
      return;
    }
    if (!this.codexTab) return;
    if (!silent) this.audio.playUiClick();
    this.codexTab = null;
    this.mapCanvas = null;
    this.mapBase = null;
    this.mapKey = '';
    this.mapHoverStop = null;
    this.journalEl.innerHTML = '';
    this.refreshHud(true);
    this.syncOverlay();
  }

  toggleCodex(): void {
    if (this.screen !== 'game' || this.dialogue) return;
    if (this.radioOpen || this.photoMode) {
      this.openCodex(this.lastNonMapTab);
      return;
    }
    if (this.codexTab === null) {
      this.openCodex(this.lastNonMapTab);
    } else if (this.codexTab === 'map') {
      this.openCodex(this.lastNonMapTab);
    } else {
      this.closeOverlay();
    }
  }

  toggleMap(): void {
    if (this.screen !== 'game' || this.dialogue) return;
    if (this.radioOpen || this.photoMode) {
      this.openCodex('map');
      return;
    }
    if (this.codexTab === 'map') this.closeOverlay();
    else this.openCodex('map');
  }

  /** Otwiera lub zamyka zakładkę „V · Postać i Broń” (klawisz K). */
  toggleCharacterCodex(): void {
    if (this.screen !== 'game' || this.dialogue) return;
    if (this.radioOpen || this.photoMode) {
      this.openCodex('character');
      return;
    }
    if (this.codexTab === 'character') this.closeOverlay();
    else this.openCodex('character');
  }

  // ── Radio krótkofalowe ───────────────────────────────────────────────────

  /** Otwiera odbiornik H-87 (klawisz F). */
  openRadio(): void {
    if (this.screen !== 'game' || this.dialogue) return;
    if (this.radioOpen) return;
    this.audio.playUiClick();
    this.photoMode = false;
    this.codexTab = null;
    this.mapCanvas = null;
    this.mapBase = null;
    this.mapKey = '';
    this.mapHoverStop = null;
    this.journalEl.innerHTML = '';
    this.radioOpen = true;
    this.renderRadio();
    this.refreshHud(true);
    this.syncOverlay();
    this.updateRadioUI(true);
  }

  closeRadio(silent = false): void {
    if (!this.radioOpen) return;
    this.shutdownRadio();
    if (!silent) this.audio.playUiClick();
    this.refreshHud(true);
    this.syncOverlay();
  }

  toggleRadio(): void {
    if (this.screen !== 'game' || this.dialogue) return;
    if (this.radioOpen) this.closeRadio();
    else this.openRadio();
  }

  isRadioOpen(): boolean {
    return this.radioOpen;
  }

  isPhotoMode(): boolean {
    return this.photoMode;
  }

  /** Tryb pocztówki: chowa cały HUD, zostawiając samą dolinę 3D. */
  togglePhotoMode(): void {
    if (this.screen !== 'game' || this.dialogue || this.radioOpen || this.codexTab !== null) {
      return;
    }
    this.photoMode = !this.photoMode;
    if (this.photoMode && this.photoHintEl) {
      this.photoHintEl.style.animation = 'none';
      void this.photoHintEl.offsetWidth;
      this.photoHintEl.style.animation = '';
    }
    this.syncOverlay();
  }

  /** Zmienia pogodę: callback gry albo bezpieczny fallback przez store. */
  cycleWeather(): void {
    if (this.screen !== 'game') return;
    this.audio.playUiClick();
    const before = this.latest.weather;
    if (this.callbacks.onCycleWeather) {
      this.callbacks.onCycleWeather();
    }
    if (this.store.getSnapshot().weather === before) {
      const idx = WEATHER_ORDER.indexOf(before);
      const next = WEATHER_ORDER[(idx + 1) % WEATHER_ORDER.length];
      this.store.setWeather(next);
    }
  }

  isJournalOpen(): boolean {
    return this.screen === 'game' && this.codexTab !== null;
  }

  isOverlayOpen(): boolean {
    return this.computeOverlay() !== 'none';
  }

  getOverlay(): OverlayKind {
    return this.computeOverlay();
  }

  showEnding(endingId: EndingId): void {
    const ending =
      this.data.endings.find((e) => e.id === endingId);
    if (!ending) return;

    const wasSameEnding = this.screen === 'ending' && this.currentEnding === endingId;
    this.screen = 'ending';
    this.currentEnding = endingId;
    this.photoMode = false;
    this.dialogue = null;
    this.codexTab = null;
    this.shutdownRadio();
    this.dialogueEl.innerHTML = '';
    this.journalEl.innerHTML = '';
    this.mapCanvas = null;
    this.latest = this.store.getSnapshot();
    this.lastEndingSeen = endingId;
    this.renderEnding(ending);
    this.syncOverlay();
    if (!wasSameEnding) {
      this.audio.playTestimonySolved();
      this.callbacks.onEnding?.(endingId);
    }
  }

  /** Karta końcowa Historii II lub III (Historia I ma własne finały w ENDINGS). */
  private showStoryEnding(flag: string): void {
    this.showEndingCard(resolveStoryEnding(flag, this.store.getSnapshot().flags));
  }

  /** Karta wspólnego finału trzech historii. */
  showFinale(): void {
    this.showEndingCard(resolveFinale(this.store.getSnapshot()));
  }

  private showEndingCard(end: StoryEnding | null): void {
    if (!end || this.screen !== 'game') return;
    this.screen = 'ending';
    this.currentEnding = null;
    this.photoMode = false;
    this.codexTab = null;
    this.shutdownRadio();
    this.journalEl.innerHTML = '';
    this.mapCanvas = null;
    this.latest = this.store.getSnapshot();
    this.renderEnding(end, end);
    this.syncOverlay();
    this.audio.playTestimonySolved();
    this.callbacks.onStoryEnding?.();
    this.store.saveNow();
  }

  /** Następna nieukończona historia; gdy wszystkie są ukończone, po prostu kolejna. */
  private nextStoryline(): StorylineId {
    const order: StorylineId[] = ['main', 'case2', 'capital'];
    const at = order.indexOf(this.latest.activeStoryline ?? 'main');
    const rest = [order[(at + 1) % 3], order[(at + 2) % 3]];
    return rest.find((id) => !isStoryFinished(id, this.latest)) ?? rest[0];
  }

  private switchStory(next: StorylineId): void {
    this.audio.playUiClick();
    this.currentEnding = null;
    this.endingEl.innerHTML = '';
    this.codexTab = null;
    this.journalEl.innerHTML = '';
    this.mapCanvas = null;
    this.screen = 'game';
    this.store.setActiveStoryline(next);
    this.latest = this.store.getSnapshot();
    this.refreshHud(true);
    this.syncOverlay();
    this.callbacks.onSwitchStoryline?.(next);
    this.store.saveNow();
  }

  /** Otwiera rozmowę z NPC. Bez `startNodeId` wybiera węzeł wg poziomu wody. */
  openDialogue(npc: NpcDef, startNodeId?: string): void {
    if (this.screen !== 'game') return;
    const water = this.latest.waterLevel;
    const capChar = CAPITAL_CHARACTERS.find((c) => c.id === npc.id);
    const preferred =
      startNodeId ??
      (capChar ? getCapitalGreetingNode(capChar, this.latest.flags) : undefined) ??
      npc.greetingNodeByWater?.[water] ??
      npc.defaultStartNode;

    const nodes: Record<string, DialogueNode> = { ...npc.nodes };
    const nodeId = this.resolveNodeId(nodes, preferred);
    if (!nodeId) return;
    const after = startNodeId || this.store.exploration ? null : getAftermathGreeting(npc.id, this.latest);
    if (after) {
      nodes.po_finale = {
        id: 'po_finale',
        speaker: npc.name,
        text: after,
        choices: [
          { text: 'Wróćmy jeszcze do dawnych spraw.', nextNodeId: nodeId },
          { text: '[Pożegnaj się.]', nextNodeId: null },
        ],
      };
    }

    const bondProfile = CHARACTER_BONDS.find((b) => b.npcId === npc.id);
    if (bondProfile && nodes[nodeId]) {
      const solvedCount =
        bondProfile.storyline === 'case2'
          ? this.latest.solvedTestimonies.filter((id) => id.startsWith('mine_test_')).length
          : this.latest.solvedTestimonies.filter((id) => !id.startsWith('mine_test_') && !id.startsWith('cap_test_')).length;
      const nextScene = bondProfile.scenes.find((sc, idx) => {
        if (this.latest.flags[`bond_done_${sc.id}`]) return false;
        if (idx > 0 && !this.latest.flags[`bond_done_${bondProfile.scenes[idx - 1].id}`]) return false;
        if (this.store.exploration) return true;
        if (sc.requiresTestimony && !this.latest.solvedTestimonies.includes(sc.requiresTestimony)) return false;
        return solvedCount >= sc.minTestimonies;
      });
      if (nextScene) {
        const entryId = `bond_entry_${nextScene.id}`;
        const replyChoices: DialogueChoice[] = nextScene.choices.map((ch, idx) => {
          const replyId = `bond_reply_${nextScene.id}_${idx}`;
          nodes[replyId] = {
            id: replyId,
            speaker: npc.name,
            text: `${ch.reply}\n\n[Myśl: ${ch.narratorThought}]`,
            choices: [{ text: 'Wróć do rozmowy', nextNodeId: nodeId }],
          };
          return {
            text: ch.label,
            nextNodeId: replyId,
            setsFlag: `bond_done_${nextScene.id}`,
          };
        });
        nodes[entryId] = {
          id: entryId,
          speaker: npc.name,
          text: `[${nextScene.locationLabel}]\n\n${nextScene.openingLines.join('\n\n')}`,
          choices: replyChoices,
        };
        const baseNode = nodes[nodeId];
        nodes[nodeId] = {
          ...baseNode,
          choices: [
            ...(baseNode.choices ?? []),
            {
              text: `[Więź · Etap ${nextScene.stage}] ${nextScene.title}`,
              nextNodeId: entryId,
            },
          ],
        };
      }
    }

    addFoundThing(nodes, npc.id, npc.name, nodeId, this.latest.flags);
    addFinaleTape(nodes, npc.id, npc.name, after ? 'po_finale' : nodeId, this.latest);

    this.photoMode = false;
    this.codexTab = null;
    this.journalEl.innerHTML = '';
    if (this.radioOpen) this.shutdownRadio();
    this.dialogue = {
      name: npc.name,
      role: npc.role,
      coatColor: npc.coatColor,
      accentColor: npc.accentColor,
      npcId: npc.id,
      npc,
      nodes,
      nodeId: after ? 'po_finale' : nodeId,
    };
    this.store.markNpcTalked(npc.id);
    this.audio.playUiClick();
    this.renderDialogue();
    this.syncOverlay();
    this.callbacks.onDialogueOpen?.(npc);
  }

  /** Rozmowa z Monolitem Paktu (wspólny panel dialogowy, sześć finałów). */
  openMonolithDialogue(startNodeId: string = MONOLITH_START_NODE): void {
    if (this.screen !== 'game') return;
    const nodeId = this.resolveNodeId(MONOLITH_DIALOGUE, startNodeId);
    if (!nodeId) return;
    this.photoMode = false;
    this.codexTab = null;
    this.journalEl.innerHTML = '';
    if (this.radioOpen) this.shutdownRadio();
    this.dialogue = {
      name: 'Monolit Paktu',
      role: 'Słone Źródło · kamień z 1947 roku',
      coatColor: '#4c463c',
      accentColor: COLORS.brass,
      nodes: MONOLITH_DIALOGUE,
      nodeId,
    };
    this.audio.playUiClick();
    this.renderDialogue();
    this.syncOverlay();
  }

  /** Przewodnik / sprzedawca: powitanie i 1–4 pytania, które można zadawać po kolei. */
  openGuideDialogue(guide: GuideNpcDef, onOpenShop?: () => void): void {
    if (this.screen !== 'game') return;
    const options = guide.options.slice(0, 4);
    const choices: DialogueChoice[] = options.map((opt, i) => ({ text: opt.label, nextNodeId: `reply_${i}` }));
    const nodes: Record<string, DialogueNode> = {
      greeting: { id: 'greeting', speaker: guide.name, text: guide.greeting, choices },
    };
    options.forEach((opt, i) => {
      nodes[`reply_${i}`] = { id: `reply_${i}`, speaker: guide.name, text: opt.reply, choices };
    });
    const hex = (color: number): string => `#${color.toString(16).padStart(6, '0')}`;

    this.photoMode = false;
    this.codexTab = null;
    this.journalEl.innerHTML = '';
    if (this.radioOpen) this.shutdownRadio();
    this.dialogue = {
      name: guide.name,
      role: guide.role,
      coatColor: hex(guide.coatColor),
      accentColor: hex(guide.accentColor),
      nodes,
      nodeId: 'greeting',
      badge: guide.badge,
      shopChoices: new Set(options.flatMap((opt, i) => (opt.opensShop ? [i] : []))),
      onOpenShop,
    };
    this.audio.playUiClick();
    this.renderDialogue();
    this.syncOverlay();
  }

  /** Rozmowa złożona z gotowych węzłów, bez postaci z fabuły (mieszkańcy wsi, finał). */
  openCustomDialogue(who: { name: string; role: string; coatColor: string; accentColor: string; nodes: Record<string, DialogueNode>; start: string }): void {
    if (this.screen !== 'game' || !who.nodes[who.start]) return;
    this.photoMode = false;
    this.codexTab = null;
    this.journalEl.innerHTML = '';
    if (this.radioOpen) this.shutdownRadio();
    const { start, ...rest } = who;
    this.dialogue = { ...rest, nodeId: start };
    this.audio.playUiClick();
    this.renderDialogue();
    this.syncOverlay();
  }

  closeDialogue(silent = false): void {
    if (!this.dialogue) return;
    voiceSynth.stop();
    const npcId = this.dialogue.npcId;
    this.dialogue = null;
    this.dialogueEl.innerHTML = '';
    if (!silent) this.audio.playUiClick();
    this.callbacks.onDialogueClose?.(npcId);
    this.refreshHud(true);
    this.syncOverlay();
    const finale = this.pendingFinale;
    this.pendingFinale = null;
    if (finale && !this.store.exploration) this.showStoryEnding(finale);
  }

  /** Pokazuje ulotny toast fabularny. */
  showToast(input: string | ToastOptions, options?: Omit<ToastOptions, 'text'>): void {
    const opts: ToastOptions =
      typeof input === 'string' ? { ...(options ?? {}), text: input } : input;
    if (!opts.text) return;
    const variant = opts.variant ?? 'info';
    const item: ToastItem = {
      id: ++this.toastSeq,
      title: opts.title,
      text: opts.text,
      kicker: opts.kicker,
      meta: opts.meta,
      variant,
    };
    this.toasts.push(item);
    while (this.toasts.length > 3) {
      const oldest = this.toasts[0];
      this.clearToastTimer(oldest.id);
      this.toasts.shift();
    }
    this.renderToasts();
    const totalChars = (opts.title?.length ?? 0) + opts.text.length + (opts.meta?.length ?? 0);
    const minReadingMs = Math.max(7000, Math.min(24000, Math.round(totalChars * 75 + 3400)));
    const baseDuration =
      opts.duration ??
      (variant === 'echo' ? 14000 : variant === 'warning' ? 8000 : variant === 'testimony' ? 9500 : 7500);
    const duration = Math.max(baseDuration, minReadingMs);
    const timer = setTimeout(() => this.dismissToast(item.id), duration);
    this.toastTimers.set(item.id, timer);
  }

  /** Toast z usłyszanym echem (transkrypcja + mówca + rok). */
  showEcho(echo: EchoDef | Pick<EchoDef, 'title' | 'speaker' | 'year' | 'transcript'>): void {
    voiceSynth.speak(echo.transcript, 'echo');
    this.showToast({
      kicker: `ECHO · ${echo.year}`,
      title: echo.title,
      meta: echo.speaker,
      text: echo.transcript,
      variant: 'echo',
    });
  }

  notifyEcho(echo: EchoDef | Pick<EchoDef, 'title' | 'speaker' | 'year' | 'transcript'>): void {
    this.showEcho(echo);
  }

  notifyArtifact(
    artifact: ArtifactDef | Pick<ArtifactDef, 'title' | 'shortDesc' | 'year'>,
  ): void {
    this.showToast({
      kicker: `POSZLAKA${artifact.year ? ` · ${artifact.year}` : ''}`,
      title: artifact.title,
      text: artifact.shortDesc,
      variant: 'clue',
    });
  }

  notifyPoi(poi: PoiDef | Pick<PoiDef, 'title' | 'inspectionText'>): void {
    this.showToast({
      kicker: 'ZAPIS TERENOWY',
      title: poi.title,
      text: poi.inspectionText,
      variant: 'info',
    });
  }

  /**
   * Próba uruchomienia śluzy: sprawdza liczbę zeznań, opuszcza wodę, gra
   * dzwon odpływu, pokazuje toast i woła `onSluiceActivated`.
   */
  tryActivateSluice(sluice: SluiceDef): boolean {
    const required = this.store.exploration ? 0 : Math.max(0, sluice.requiredTestimonies);
    if (countValleyTestimonies(this.latest.solvedTestimonies) < required) {
      this.audio.playMorseTick(0.09);
      this.showToast({
        kicker: 'ŚLUZA ZABLOKOWANA',
        title: sluice.title,
        text: sluice.lockedMessage,
        variant: 'warning',
      });
      return false;
    }
    const changed = this.store.activateSluice(sluice.id, sluice.targetWaterLevel);
    if (!changed) return false;
    this.audio.playWaterRecede();
    this.showToast({
      kicker: 'ODPŁYW',
      title: sluice.title,
      meta: `${WATER_LABELS[sluice.targetWaterLevel].meter} — ${WATER_LABELS[sluice.targetWaterLevel].title}`,
      text: sluice.activatedMessage,
      variant: 'testimony',
    });
    this.callbacks.onSluiceActivated?.(sluice, sluice.targetWaterLevel);
    return true;
  }

  destroy(): void {
    this.disposed = true;
    if (this.rafId && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.rafId);
    }
    this.unsubscribeStore?.();
    this.unsubscribeStore = null;
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', this.onKeyDown, true);
    }
    this.root.removeEventListener('click', this.onClick);
    this.root.removeEventListener('contextmenu', this.onContextMenu);
    this.root.removeEventListener('input', this.onInput);
    this.root.removeEventListener('pointermove', this.onPointerMove);
    this.root.removeEventListener('pointerdown', this.onMapPointerDown);
    this.root.removeEventListener('pointerup', this.onMapPointerUp);
    this.root.removeEventListener('pointercancel', this.onMapPointerUp);
    this.root.removeEventListener('wheel', this.onMapWheel);
    this.clearRadioTyping();
    this.audio.setRadioAudio(false, 0);
    this.audio.setBoatMotion(false, 0);
    for (const timer of this.toastTimers.values()) clearTimeout(timer);
    this.toastTimers.clear();
    this.root.innerHTML = '';
    this.root.classList.remove('sz-ui');
    this.root.removeAttribute('data-screen');
    this.root.removeAttribute('data-overlay');
    this.root.removeAttribute('data-codex-tab');
    this.root.removeAttribute('data-photo');
    this.root.removeAttribute('data-weather');
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Inicjalizacja
  // ───────────────────────────────────────────────────────────────────────────

  private indexData(): void {
    for (const r of this.data.regions) this.regionById.set(r.id, r);
    for (const i of this.data.interiors) this.interiorById.set(i.id, i);
    for (const a of this.data.artifacts) this.artifactById.set(a.id, a);
    for (const e of this.data.echoes) this.echoById.set(e.id, e);
    for (const t of this.data.testimonies) this.testimonyById.set(t.id, t);
    for (const n of this.data.npcs) this.npcById.set(n.id, n);
  }

  private mountShell(): void {
    this.root.classList.add('sz-ui');
    this.root.dataset.screen = this.screen;
    this.root.dataset.overlay = 'none';
    this.root.dataset.codexTab = 'none';
    this.root.innerHTML = `
      <div class="hud-layer" data-ref="hud">
        <section class="hud-card" data-ref="hudCard" aria-label="Stan ekspedycji"></section>
        <div class="compass" data-ref="compass" data-weather="${escapeHtml(this.latest.weather)}" aria-label="Kompas">
          <div class="compass__bezel">
            <canvas class="compass__canvas" data-ref="compassCanvas" aria-hidden="true"></canvas>
            <span class="compass__pointer" aria-hidden="true"></span>
          </div>
          <div class="compass__meta">
            <span class="compass__bearing" data-ref="compassReadout">N · 000°</span>
            <button type="button" class="compass__weather" data-ref="compassWeatherBtn" data-action="hud-weather" title="Zmień pogodę (V)">
              <kbd>V</kbd><i class="compass__weather-dot" aria-hidden="true"></i><span data-ref="compassWeather">${escapeHtml(WEATHER_LABELS[this.latest.weather] ?? this.latest.weather)}</span>
            </button>
          </div>
        </div>
        <aside class="scope" aria-label="Oscyloskop sonaru">
          <div class="scope__head">
            <span>OSCYLOSKOP S-87</span>
            <i class="scope__led" aria-hidden="true"></i>
            <span>LAMPA 6N8S</span>
          </div>
          <div class="scope__bezel">
            <div class="scope__screen">
              <canvas class="scope__canvas" data-ref="scope" aria-hidden="true"></canvas>
              <div class="scope__glass" aria-hidden="true"></div>
            </div>
          </div>
          <div class="scope__foot">
            <span>OSCYLOGRAFIA IMPULSOWA</span>
            <span>ZAKŁADY TELE-RADIO</span>
          </div>
          <button type="button" class="scope__toggle" data-action="hud-scope" aria-label="Włącz lub wyłącz oscyloskop i jego buczenie">
            <kbd>F8</kbd><span class="scope__toggle-on">Wyłącz oscyloskop</span><span class="scope__toggle-off">Włącz oscyloskop</span>
          </button>
        </aside>
        <div class="bottom-layer">
          <div class="toasts" data-ref="toasts" aria-live="polite" aria-atomic="false"></div>
          <div class="boat-status" data-ref="boatStatus" role="status" hidden>
            <span class="boat-status__label">NA POKŁADZIE ŁODZI</span>
            <span class="boat-status__rule" aria-hidden="true">—</span>
            <kbd>E</kbd><span>Wysiądź przy brzegu</span>
          </div>
          <div class="boat-status" data-ref="taxiStatus" role="status" style="flex-wrap:wrap;justify-content:center;border-left-color:#e8b422" hidden></div>
          <div class="boat-status" data-ref="carRadioBar" role="region" aria-label="Radio Samochodowe PRL" style="pointer-events:auto;gap:8px;flex-wrap:wrap;justify-content:center;border-left-color:#d98b26;padding:6px 12px;font-size:11px" hidden>
            <span data-ref="crTitle" style="font-weight:700;letter-spacing:.05em;color:#7a3d23">RADIO PRL</span>
            <span data-ref="crStatus" style="color:#4a4338"></span>
            <button type="button" data-act="cr-prev" title="Poprzednia stacja" style="background:rgba(238,230,210,.7);color:#2b2620;border:1px solid rgba(43,38,32,.35);border-radius:3px;padding:2px 7px;cursor:pointer">◀</button>
            <button type="button" data-act="cr-next" title="Następna stacja" style="background:rgba(238,230,210,.7);color:#2b2620;border:1px solid rgba(43,38,32,.35);border-radius:3px;padding:2px 7px;cursor:pointer">▶</button>
            <button type="button" data-act="cr-tape" title="Własne nagrania z dysku (pliki audio)" style="background:rgba(217,139,38,.24);color:#2b2620;border:1px solid rgba(217,139,38,.55);border-radius:3px;padding:2px 8px;cursor:pointer">Kaseta (własne nagrania)</button>
            <button type="button" data-act="cr-stop" title="Wyłącz radio" style="background:rgba(238,230,210,.7);color:#4a4338;border:1px solid rgba(43,38,32,.35);border-radius:3px;padding:2px 7px;cursor:pointer">Wył.</button>
            <input type="file" accept="audio/*" multiple data-ref="crFile" hidden />
          </div>
          <div class="prompt-slot" data-ref="prompt" aria-live="polite"></div>
          <div class="space-hint" data-ref="spaceHint">
            <kbd>SPACJA</kbd><span data-ref="spaceHintText">Puls Latarni Solnej</span>
          </div>
        </div>
        <aside class="combat-hud" data-ref="combatHud" aria-label="Stan bojowy i uzbrojenie"></aside>
        <div class="damage-vignette" data-ref="damageVignette" aria-hidden="true"></div>
      </div>
      <section class="title-screen" data-ref="title" aria-label="Ekran tytułowy" hidden></section>
      <div class="dialogue-layer" data-ref="dialogue" hidden></div>
      <div class="journal-overlay" data-ref="journal" hidden></div>
      <div class="radio-layer" data-ref="radio" hidden></div>
      <section class="ending-screen" data-ref="ending" aria-label="Epilog" hidden></section>
      <div class="photo-hint" data-ref="photoHint" aria-hidden="true">
        <kbd>P</kbd><span>Tryb pocztówki · powrót do HUD</span>
      </div>
    `;

    this.hudEl = this.q<HTMLElement>('hud');
    this.hudCardEl = this.q<HTMLElement>('hudCard');
    this.promptEl = this.q<HTMLElement>('prompt');
    this.toastsEl = this.q<HTMLElement>('toasts');
    this.boatStatusEl = this.q<HTMLElement>('boatStatus');
    this.taxiStatusEl = this.q<HTMLElement>('taxiStatus');
    this.spaceHintText = this.q<HTMLElement>('spaceHintText');
    this.carRadioEl = this.q<HTMLElement>('carRadioBar');
    this.carRadioFileEl = this.q<HTMLInputElement>('crFile');
    this.carRadioEl.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-act]');
      if (!btn) return;
      const act = btn.dataset.act;
      if (act === 'cr-prev') carRadioPlayer.prevStation();
      else if (act === 'cr-next') carRadioPlayer.nextStation();
      else if (act === 'cr-stop') carRadioPlayer.stop();
      else if (act === 'cr-tape') this.carRadioFileEl.click();
    });
    this.carRadioFileEl.addEventListener('change', () => {
      if (this.carRadioFileEl.files && this.carRadioFileEl.files.length > 0) {
        carRadioPlayer.loadCustomFiles(this.carRadioFileEl.files);
        this.carRadioFileEl.value = '';
      }
    });
    this.unsubCarRadio?.();
    this.unsubCarRadio = carRadioPlayer.subscribe((st) => {
      this.carRadioState = st;
      this.refreshCarRadioBar();
    });
    this.titleEl = this.q<HTMLElement>('title');
    this.dialogueEl = this.q<HTMLElement>('dialogue');
    this.journalEl = this.q<HTMLElement>('journal');
    this.radioEl = this.q<HTMLElement>('radio');
    this.endingEl = this.q<HTMLElement>('ending');
    this.photoHintEl = this.q<HTMLElement>('photoHint');
    this.scopeCanvas = this.q<HTMLCanvasElement>('scope');
    this.scopeCtx = this.scopeCanvas.getContext('2d');
    this.compassEl = this.q<HTMLElement>('compass');
    this.compassCanvas = this.q<HTMLCanvasElement>('compassCanvas');
    this.compassCtx = this.compassCanvas.getContext('2d');
    this.compassWeatherEl = this.q<HTMLElement>('compassWeather');
    this.compassWeatherBtn = this.q<HTMLElement>('compassWeatherBtn');
    this.compassReadoutEl = this.q<HTMLElement>('compassReadout');
    this.combatHudEl = this.q<HTMLElement>('combatHud');
    this.damageVignetteEl = this.q<HTMLElement>('damageVignette');
  }

  private q<T extends HTMLElement>(ref: string): T {
    const el = this.root.querySelector<T>(`[data-ref="${ref}"]`);
    if (!el) throw new Error(`[HudController] Brak elementu data-ref="${ref}".`);
    return el;
  }

  private bindEvents(): void {
    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', this.onKeyDown, true);
    }
    this.root.addEventListener('click', this.onClick);
    this.root.addEventListener('contextmenu', this.onContextMenu);
    this.root.addEventListener('input', this.onInput);
    this.root.addEventListener('pointermove', this.onPointerMove);
    this.root.addEventListener('pointerdown', this.onMapPointerDown);
    this.root.addEventListener('pointerup', this.onMapPointerUp);
    this.root.addEventListener('pointercancel', this.onMapPointerUp);
    this.root.addEventListener('wheel', this.onMapWheel, { passive: false });
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Stan / store
  // ───────────────────────────────────────────────────────────────────────────

  private handleStore(snapshot: GameSnapshot): void {
    if (this.disposed) return;
    this.latest = snapshot;
    this.latestHeading = this.store.getPlayerHeading();

    if (snapshot.muted !== this.audio.isMuted) {
      this.audio.setMuted(snapshot.muted);
    }
    this.syncAudioEnvironment(snapshot);
    this.syncBoatAudio(snapshot);

    const newProgressKey = this.progressKey(snapshot);
    const progressChanged = newProgressKey !== this.lastProgressKey;
    this.lastProgressKey = newProgressKey;

    this.refreshHud();

    if (this.screen === 'game') {
      if (this.codexTab && progressChanged) {
        this.renderJournal();
      } else if (this.radioOpen) {
        this.updateRadioUI();
      }
    }

    this.checkSideQuests(this.latest);

    if (!this.store.exploration && snapshot.endingReached && snapshot.endingReached !== this.lastEndingSeen) {
      this.lastEndingSeen = snapshot.endingReached;
      if (this.screen !== 'title' && this.screen !== 'ending') {
        this.showEnding(snapshot.endingReached);
      }
    } else if (!snapshot.endingReached) {
      this.lastEndingSeen = null;
    }
  }

  /** Automatycznie prowadzi tonację ambientu za regionem, wodą, pogodą i wnętrzem. */
  private syncAudioEnvironment(snapshot: GameSnapshot): void {
    const key = `${snapshot.currentRegion}|${snapshot.waterLevel}|${snapshot.currentInterior !== null ? 'in' : 'out'}|${snapshot.weather}`;
    if (key === this.lastAudioEnvKey) return;
    this.lastAudioEnvKey = key;
    this.audio.setInteriorMode(snapshot.currentInterior !== null);
    this.audio.setAmbient(snapshot.currentRegion, snapshot.waterLevel);
    this.audio.setWeather(snapshot.weather);
  }

  /** Kilwater i rytm łodzi podążają za stanem łodzi Józefa. */
  private syncBoatAudio(snapshot: GameSnapshot): void {
    const speed = snapshot.boat.speed;
    const key = `${snapshot.boat.boarded ? '1' : '0'}|${Math.round(speed * 10)}`;
    if (key === this.lastBoatAudioKey) return;
    this.lastBoatAudioKey = key;
    this.audio.setBoatMotion(snapshot.boat.boarded, speed);
  }

  /** Automatycznie domyka wątki poboczne, gdy zebrano wszystkie wymagane poszlaki. */
  private checkSideQuests(s: GameSnapshot): void {
    if (this.store.exploration || this.questCheckInFlight) return;
    for (const quest of this.data.sideQuests) {
      if (s.completedQuests.includes(quest.id)) continue;
      if (quest.requiredClues.length === 0) continue;
      if (!quest.requiredClues.every((id) => this.hasClue(id, s))) continue;
      this.questCheckInFlight = true;
      let added = false;
      try {
        added = this.store.completeQuest(quest.id);
      } finally {
        this.questCheckInFlight = false;
      }
      if (added) {
        this.audio.playClueFound();
        this.showToast({
          kicker: 'WĄTEK POBOCZNY UKOŃCZONY',
          title: quest.title,
          text: quest.completionText,
          meta: `${this.npcName(quest.giverNpc)} · ${this.regionName(quest.region)}`,
          variant: 'testimony',
          duration: 7600,
        });
      }
    }
  }

  private npcName(id: NpcId): string {
    return this.npcById.get(id)?.name ?? id;
  }

  /** Postać o podanym imieniu z kwestii dialogowej (scena z gościem). */
  private npcByName(name: string): NpcDef | undefined {
    return this.data.npcs.find((n) => sameSpeaker(name, n.name));
  }

  private progressKey(s: GameSnapshot): string {
    return [
      s.waterLevel,
      s.currentRegion,
      s.currentInterior ?? '',
      s.discoveredRegions.join(','),
      s.visitedInteriors.join(','),
      s.collectedArtifacts.join(','),
      s.heardEchoes.join(','),
      s.inspectedPois.join(','),
      s.activatedSluices.join(','),
      s.solvedTestimonies.join(','),
      s.heardStations.join(','),
      s.completedQuests.join(','),
      s.trackedQuestId ?? '',
      s.talkedNpcs.join(','),
      s.endingReached ?? '',
      s.progression.level,
      s.progression.xp,
      s.progression.skillPoints,
      SKILL_ORDER.map((k) => s.progression.skills[k]).join('.'),
      s.progression.unlockedWeapons.join(','),
      WEAPON_ORDER.map((w) => s.progression.weaponTiers?.[w] ?? 1).join('.'),
      s.progression.activeWeapon,
      s.progression.ammo,
      s.progression.heals,
      s.progression.saltDust ?? 0,
      s.progression.defeatedEnemies.length,
      s.progression.solvedMinigames?.length ?? 0,
      s.progression.unlockedAchievements?.length ?? 0,
      (s.progression.salvagedSpots ?? []).join(','),
      (s.progression.lootedProps ?? []).join(','),
      (s.progression.solvedBoardLinks ?? []).join(','),
      s.progression.ngPlusCount ?? 0,
      s.progression.cashZloty,
      s.progression.ownedSupplies.join(','),
    ].join('|');
  }

  private computeOverlay(): OverlayKind {
    if (this.screen === 'title') return 'title';
    if (this.screen === 'ending') return 'ending';
    if (this.dialogue) return 'dialogue';
    if (this.radioOpen) return 'radio';
    if (this.codexTab === 'map') return 'map';
    if (this.codexTab) return 'codex';
    return 'none';
  }

  private syncOverlay(force = false): void {
    const overlay = this.computeOverlay();
    this.root.dataset.screen = this.screen;
    this.root.dataset.overlay = overlay;
    this.root.dataset.codexTab = this.codexTab ?? 'none';
    this.root.dataset.photo = this.photoMode ? 'on' : 'off';
    this.root.dataset.weather = this.latest.weather;

    this.titleEl.hidden = this.screen !== 'title';
    this.endingEl.hidden = this.screen !== 'ending';
    this.dialogueEl.hidden = !(this.screen === 'game' && this.dialogue !== null);
    this.journalEl.hidden = !(this.screen === 'game' && this.codexTab !== null && !this.dialogue);
    this.radioEl.hidden = !(this.screen === 'game' && this.radioOpen && !this.dialogue);
    this.hudEl.hidden =
      this.screen !== 'game' ||
      this.photoMode ||
      ((this.codexTab !== null || this.radioOpen) && !this.dialogue);

    if (overlay !== this.lastOverlayNotified || force) {
      this.lastOverlayNotified = overlay;
      this.callbacks.onOverlayChange?.(overlay);
    }
  }

  private resolveNodeId(
    nodes: Record<string, DialogueNode>,
    preferred: string,
  ): string | null {
    if (nodes[preferred]) return preferred;
    const first = Object.keys(nodes)[0];
    return first ?? null;
  }

  // ───────────────────────────────────────────────────────────────────────────
  // HUD
  // ───────────────────────────────────────────────────────────────────────────

  /** Bieżący krok fabularny pokazywany w karcie „CEL”. */
  setObjective(objective: Objective | null): void {
    if (this.objective === objective) return;
    this.objective = objective;
    this.refreshHud();
  }

  private refreshHud(force = false): void {
    const s = this.latest;
    const explo = this.store.exploration;
    const interior = s.currentInterior ? this.interiorById.get(s.currentInterior) : undefined;
    const region = this.regionById.get(s.currentRegion);
    const area = !interior && s.currentRegion === 'solnogrod' ? areaName(s.playerX, s.playerZ) : null;
    const name = interior?.name ?? area?.name ?? region?.name ?? s.currentRegion;
    const subtitle = interior?.subtitle ?? area?.subtitle ?? region?.subtitle ?? '';
    const water = WATER_LABELS[s.waterLevel] ?? WATER_LABELS[3];
    const goal = explo ? null : this.objective;
    const muted = this.audio.isMuted;

    const signature = [
      name,
      subtitle,
      s.currentInterior ?? '',
      s.waterLevel,
      explo ? 'EXPLO' : '',
      goal ? [goal.title, goal.detail, goal.note ?? '', goal.key ?? '', goal.progress?.done, goal.progress?.total].join('~') : '',
      muted ? '1' : '0',
      interior ? 'in' : 'out',
      Math.max(Math.abs(s.playerX), Math.abs(s.playerZ)) > WORLD_HALF_SIZE ? 'woj' : 'dol',
    ].join('|');

    if (force || signature !== this.lastHudSignature) {
      this.lastHudSignature = signature;
      const outside = Math.max(Math.abs(s.playerX), Math.abs(s.playerZ)) > WORLD_HALF_SIZE;
      const regionLabel = interior
        ? `WNĘTRZE · ${region?.name ?? ''}`.trim()
        : outside
          ? 'WOJEWÓDZTWO · ARKUSZ 05'
          : 'DOLINA · ARKUSZ 04';
      const markerPercent = ((3 - s.waterLevel) / 3) * 100;
      const ticks = ([3, 2, 1, 0] as WaterLevel[])
        .map((lvl) => {
          const on = s.waterLevel === lvl;
          return `<span class="water-gauge__tick${on ? ' is-active' : ''}" style="--tick:${((3 - lvl) / 3) * 100}%"><i></i><b>${WATER_LABELS[lvl].meter}</b></span>`;
        })
        .join('');

      const goalHtml = explo
        ? `<div class="goal goal--exploration" data-goal>
            <div class="goal__head">
              <span class="hud-label">Eksploracja</span>
            </div>
            <p class="goal__title">Swobodne zwiedzanie doliny</p>
            <p class="goal__detail">Wszystko odblokowane · bez zapisu · <kbd>I</kbd> Panel Eksploracji</p>
          </div>`
        : goal
          ? goalMarkup(goal)
          : '';

      this.hudCardEl.innerHTML = `
        <span class="hud-card__pin" aria-hidden="true"></span>
        <p class="hud-card__kicker">${escapeHtml(regionLabel)}</p>
        <h1 class="hud-card__region">${escapeHtml(name)}</h1>
        <p class="hud-card__sub">${escapeHtml(subtitle)}</p>
        <div class="water-gauge"${outside ? ' hidden' : ''} role="img" aria-label="Poziom rzeki: ${escapeHtml(water.meter)}, ${escapeHtml(water.title)}">
          <div class="water-gauge__head">
            <span class="hud-label">POZIOM RZEKI</span>
            <strong class="water-gauge__value">${escapeHtml(water.meter)}</strong>
            <span class="water-gauge__title">${escapeHtml(water.title)}</span>
          </div>
          <div class="water-gauge__scale" aria-hidden="true">
            <span class="water-gauge__rail"></span>
            <span class="water-gauge__water" style="--level:${markerPercent}%"></span>
            <span class="water-gauge__marker" style="--level:${markerPercent}%"></span>
            ${ticks}
          </div>
        </div>
        ${goalHtml}
        <nav class="hud-card__actions" aria-label="Skróty Kodeksu">
          <button type="button" class="hud-btn" data-action="hud-codex" title="Kodeks Zalanych (J / Tab)"><kbd>J</kbd><span>Kodeks</span></button>
          <button type="button" class="hud-btn" data-action="hud-map" title="Mapa Doliny (M)"><kbd>M</kbd><span>Mapa</span></button>
          <button type="button" class="hud-btn" data-action="hud-radio" title="Radio krótkofalowe (F)"><kbd>F</kbd><span>Radio</span></button>
          <button type="button" class="hud-btn${muted ? ' is-muted' : ''}" data-action="hud-mute" aria-pressed="${muted}" title="Dźwięk (♪): ${muted ? 'wyciszony' : 'włączony'}"><kbd>♪</kbd><span>Dźwięk</span></button>
          <button type="button" class="hud-btn" data-action="open-help" title="O co chodzi i klawisze (F1)"><kbd>F1</kbd><span>Pomoc</span></button>
        </nav>
      `;
    }

    this.boatStatusEl.hidden = !s.boat.boarded;
    this.boatStatusEl.classList.toggle('is-subordinate', !!s.activeTarget);
    this.refreshCombatHud(s, force);
    this.refreshTaxiStatus(s, force);
    this.refreshDamageVignette(s);
    this.refreshCompassMeta(s, force);
    this.refreshPrompt(force);
  }

  private refreshCombatHud(s: GameSnapshot, force = false): void {
    const explo = this.store.exploration;
    const p = s.progression;
    const c = s.combat;
    const hp = Math.max(0, Math.round(c.hp));
    const maxHp = Math.max(1, Math.round(c.maxHp));
    const hpPct = explo ? 100 : clamp((hp / maxHp) * 100, 0, 100);
    const lamp = Math.max(0, Math.round(c.lampEnergy));
    const maxLamp = Math.max(1, Math.round(c.maxLampEnergy));
    const lampPct = explo ? 100 : clamp((lamp / maxLamp) * 100, 0, 100);
    const derived = computeDerivedStats(p);
    const lowHp = !explo && hpPct <= 30;
    const canHeal = explo || (p.heals > 0 && hp > 0 && hp < maxHp);
    const hasSp = p.skillPoints > 0;

    const sig = [
      explo ? '1' : '0',
      hp,
      maxHp,
      lamp,
      maxLamp,
      p.level,
      p.skillPoints,
      p.activeWeapon,
      p.unlockedWeapons.join(','),
      p.ammo,
      derived.maxAmmo,
      p.heals,
      derived.maxHeals,
      c.inCombat ? '1' : '0',
      p.cashZloty,
    ].join('|');

    if (!force && sig === this.lastCombatSignature) return;
    this.lastCombatSignature = sig;

    const slotsHtml = WEAPON_ORDER.map((id) => {
      const def = WEAPONS[id];
      const unlocked = p.unlockedWeapons.includes(id);
      const active = unlocked && p.activeWeapon === id;
      const ammoBadge =
        unlocked && def.usesAmmo
          ? `<span class="combat-slot__ammo${!explo && p.ammo <= 0 ? ' is-empty' : ''}">${explo ? '∞' : p.ammo}</span>`
          : '';
      const lockBadge = !unlocked
        ? `<span class="combat-slot__lock">Poz. ${def.unlockLevel}</span>`
        : '';
      const title = unlocked
        ? `${def.name} [${def.slot}]${def.usesAmmo ? ` · Amunicja: ${explo ? '∞' : `${p.ammo}/${derived.maxAmmo}`}` : ''}`
        : `${def.name} — odblokowanie na poziomie ${def.unlockLevel}`;

      return `<button
        type="button"
        class="combat-slot${active ? ' is-active' : ''}${unlocked ? '' : ' is-locked'}"
        data-action="hud-weapon"
        data-weapon-id="${id}"
        title="${escapeHtml(title)}"
        ${unlocked ? '' : 'disabled'}
        aria-pressed="${active}"
      >
        <kbd>${def.slot}</kbd>
        <span class="combat-slot__name">${escapeHtml(def.id === 'lampa_blysk' ? 'Błysk' : def.shortName)}</span>
        ${ammoBadge}${lockBadge}
      </button>`;
    }).join('');

    this.combatHudEl.classList.toggle('is-in-combat', c.inCombat);
    this.combatHudEl.innerHTML = `
      <div class="combat-hud__head">
        <button
          type="button"
          class="combat-lvl${hasSp ? ' has-points' : ''}"
          data-action="hud-character"
          title="Karta Postaci i Broń (K)${hasSp ? ` · Dostępne punkty: ${p.skillPoints}` : ''}"
        >
          <kbd>K</kbd>
          <span>POZ. ${p.level}</span>
          ${hasSp ? `<em class="combat-lvl__pts">+${p.skillPoints}</em>` : ''}
        </button>
        <button
          type="button"
          class="combat-heal${canHeal ? ' is-ready' : ''}${!explo && p.heals <= 0 ? ' is-empty' : ''}"
          data-action="hud-heal"
          title="Zioła lecznicze (+45 HP) [H]"
          ${!explo && p.heals <= 0 ? 'disabled' : ''}
        >
          <kbd>H</kbd>
          <span>Zioła</span>
          <b>${explo ? '∞' : p.heals}</b>
        </button>
        <span title="Portfel — złotówki z 1987 r." style="margin-left:auto;font:700 11px 'IBM Plex Mono',monospace;white-space:nowrap">${explo ? '∞ zł' : formatZloty(p.cashZloty)}</span>
      </div>
      <div class="combat-bars">
        <div class="combat-bar combat-bar--hp${lowHp ? ' is-low' : ''}" role="meter" aria-label="Zdrowie" aria-valuemin="0" aria-valuemax="${maxHp}" aria-valuenow="${hp}">
          <span class="combat-bar__label">HP</span>
          <div class="combat-bar__track"><i style="width:${hpPct.toFixed(1)}%"></i></div>
          <span class="combat-bar__val">${explo ? '∞' : `${hp}/${maxHp}`}</span>
        </div>
        <div class="combat-bar combat-bar--lamp" role="meter" aria-label="Energia latarni" aria-valuemin="0" aria-valuemax="${maxLamp}" aria-valuenow="${lamp}">
          <span class="combat-bar__label">LAMPA</span>
          <div class="combat-bar__track"><i style="width:${lampPct.toFixed(1)}%"></i></div>
          <span class="combat-bar__val">${explo ? '∞' : lamp}</span>
        </div>
      </div>
      <div class="combat-weapons" role="group" aria-label="Bronie">
        ${slotsHtml}
      </div>
    `;
  }

  private refreshCarRadioBar(): void {
    const titleEl = this.carRadioEl?.querySelector<HTMLElement>('[data-ref="crTitle"]');
    const statusEl = this.carRadioEl?.querySelector<HTMLElement>('[data-ref="crStatus"]');
    if (!titleEl || !statusEl) return;
    const st = this.carRadioState;
    const label = st.stationId === 'off' ? 'Radio wyłączone' : `${st.stationName} · ${st.freq}`;
    titleEl.textContent = label;
    statusEl.textContent = st.stationId === 'off' ? '' : (st.trackName && st.trackName !== st.stationName ? `${st.status} · ${st.trackName}` : st.status);
  }

  /** Pasek aktywnego kursu TAXI / kuriera / rajdu / paliwa + pasek Radia PRL (za kierownicą). */
  private refreshTaxiStatus(s: GameSnapshot, force = false): void {
    const taxi = s.taxi;
    const fare = taxi?.activeFare ?? null;
    const courier = taxi?.courier ?? null;
    const rally = taxi?.rally ?? null;
    const vId = taxi?.activeVehicle ?? s.progression.activeVehicle ?? 'maluch';
    const vDef = VEHICLES[vId] ?? VEHICLES.maluch;
    const boostSec = Math.ceil(taxi?.fuelBoostSec ?? 0);
    const highBeam = !!taxi?.highBeam;
    const boarded = !!taxi?.boarded;

    this.taxiStatusEl.hidden = !boarded;
    this.spaceHintText.textContent = boarded ? 'Hamulec ręczny' : 'Puls Latarni Solnej';
    this.carRadioEl.hidden = !boarded;
    if (boarded) this.refreshCarRadioBar();

    const sig = boarded
      ? `${vId}|${boostSec}|${highBeam ? 1 : 0}|${fare ? `${fare.destinationName}|${fare.timeLeftSec}` : ''}|${courier ? `${courier.destinationName}|${courier.timeLeftSec}` : ''}|${rally ? `${rally.stageId}|${rally.gateIndex}|${rally.elapsedSec.toFixed(1)}` : ''}`
      : '';
    if (!force && sig === this.lastTaxiSignature) return;
    this.lastTaxiSignature = sig;
    if (!boarded) {
      this.taxiStatusEl.innerHTML = '';
      return;
    }

    const parts: string[] = [];
    if (rally) {
      parts.push(`<span class="boat-status__label" style="color:#ff9352">OES: ${escapeHtml(rally.stageName)}</span>
        <strong>BRAMKA ${rally.gateIndex + 1}/${rally.totalGates}</strong>
        <span>${rally.elapsedSec.toFixed(1)} s</span>`);
    } else if (courier) {
      parts.push(`<span class="boat-status__label" style="color:#69d8ff">KURIER → ${escapeHtml(courier.destinationName)}</span>
        <span>${escapeHtml(courier.packageName)}</span>
        <strong>${formatZloty(courier.rewardZloty)}</strong>
        <span>${courier.timeLeftSec > 0 ? `${courier.timeLeftSec} s` : 'spóźniona'}</span>`);
    } else if (fare) {
      parts.push(`<span class="boat-status__label">TAXI → ${escapeHtml(fare.destinationName)}</span>
        <span>${escapeHtml(fare.passenger)}</span>
        <strong>${formatZloty(fare.rewardZloty)}</strong>
        <span>${fare.timeLeftSec > 0 ? `napiwek: ${fare.timeLeftSec} s` : 'bez napiwku'}</span>`);
    } else {
      parts.push(`<span class="boat-status__label">${escapeHtml(vDef.name)}</span><span>${vDef.canDoTaxi ? 'gotowy do kursu' : 'kurier / rajd'}</span>`);
    }
    if (boostSec > 0) parts.push(`<span style="color:#ffdf7a">CPN +15%: ${boostSec} s</span>`);
    if (highBeam) parts.push(`<span style="color:#bde4ff">DŁUGIE</span>`);

    // na telefonie te czynności mają własne przyciski
    if (IS_MOBILE) {
      this.taxiStatusEl.innerHTML = parts.join(' ');
      return;
    }

    const keys = vDef.canDoTaxi
      ? '<kbd>G</kbd><span>TAXI</span><kbd>Y</kbd><span>Kurier</span><kbd>H</kbd><span>Klakson</span><kbd>L</kbd><span>Światła</span><kbd>E</kbd><span>Wysiądź</span>'
      : '<kbd>Y</kbd><span>Kurier</span><kbd>H</kbd><span>Klakson</span><kbd>L</kbd><span>Światła</span><kbd>E</kbd><span>Wysiądź</span>';

    this.taxiStatusEl.innerHTML = `${parts.join(' ')}<span class="boat-status__rule" aria-hidden="true">—</span>${keys}`;
  }

  private refreshDamageVignette(s: GameSnapshot): void {
    if (!this.damageVignetteEl) return;
    const age = s.combat.lastDamageAge;
    const opacity = age >= 0 && age < 0.6 ? Math.pow(1 - age / 0.6, 1.35) * 0.92 : 0;
    const rounded = Math.round(opacity * 100) / 100;
    if (rounded === this.lastVignetteOpacity) return;
    this.lastVignetteOpacity = rounded;
    this.damageVignetteEl.style.opacity = rounded > 0 ? String(rounded) : '0';
    this.damageVignetteEl.classList.toggle('is-active', rounded > 0.01);
  }

  private refreshCompassMeta(s: GameSnapshot, force = false): void {
    const weather = WEATHER_LABELS[s.weather] ?? s.weather;
    const sig = `${s.weather}`;
    if (force || sig !== this.lastWeatherSig) {
      this.lastWeatherSig = sig;
      this.compassWeatherEl.textContent = weather;
      this.compassWeatherBtn.setAttribute('aria-label', `Pogoda: ${weather}. Zmień pogodę (V)`);
      this.compassEl.dataset.weather = s.weather;
      this.root.dataset.weather = s.weather;
    }
  }

  formatPromptLabel(target: InteractableTarget): string {
    const label = (target.label || '').trim();
    if (target.kind === 'door_enter') {
      if (/wejdź|wejdz|wejście|wejscie/i.test(label)) return label;
      return label ? `Wejdź do budynku: ${label}` : 'Wejdź do budynku';
    }
    if (target.kind === 'door_exit') {
      if (/wyjdź|wyjdz|wyjście|wyjscie/i.test(label)) return label;
      return 'Wyjdź na zewnątrz';
    }
    if (target.kind === 'boat_board') {
      if (/wsiądź|wsiadz|wsiąść|wsiasc|płyń|plyn|łod|łodz/i.test(label)) return label;
      return label ? `Wsiądź do łodzi: ${label}` : 'Wsiądź do łodzi Józefa';
    }
    if (target.kind === 'boat_disembark') {
      if (/wyjdź|wyjdz|wysiądź|wysiadz|wysiąść|wysiasc|brzeg/i.test(label)) return label;
      return label ? `Wyjdź na brzeg: ${label}` : 'Wysiądź na brzeg';
    }
    if (target.kind === 'handcar_board') {
      if (/wsiądź|wsiadz|drezyn/i.test(label)) return label;
      return label ? `Wsiądź do drezyny: ${label}` : 'Wsiądź do drezyny';
    }
    if (target.kind === 'handcar_disembark') {
      if (/wysiądź|wysiadz|zejdź|zejdz|drezyn/i.test(label)) return label;
      return label ? `Zejdź z drezyny: ${label}` : 'Zejdź z drezyny';
    }
    if (target.kind === 'minecart_board') {
      return label || 'Wsiądź do wagonika kopalnianego';
    }
    if (target.kind === 'minecart_disembark') {
      return label || 'Wysiądź z wagonika';
    }
    if (target.kind === 'capital_service') {
      return label || 'Skorzystaj z punktu';
    }
    if (target.kind === 'interior_prop') {
      return label || 'Sprawdź przedmiot';
    }
    if (target.kind === 'shop_open') {
      if (/kup|sklep|handel|wyposażenie|wyposazenie/i.test(label)) return label;
      return label ? `Handel: ${label}` : 'Otwórz handel';
    }
    if (target.kind === 'salvage_spot') {
      if (/wyłów|wylow|skrzyn|wrak/i.test(label)) return label;
      return label ? `Wyłów: ${label}` : 'Wyłów zatopioną skrzynię';
    }
    return label || 'Zbadaj';
  }

  private refreshPrompt(force = false): void {
    const target = this.latest.activeTarget;
    const signature = target
      ? `${target.kind}|${target.id}|${target.label}|${target.sublabel ?? ''}`
      : '';
    if (!force && signature === this.lastPromptSignature) return;
    this.lastPromptSignature = signature;

    if (!target) {
      this.promptEl.innerHTML = '';
      return;
    }
    this.promptEl.innerHTML = `
      <div class="interaction-prompt" role="status">
        <span class="keycap keycap--big" aria-hidden="true">E</span>
        <span class="interaction-prompt__body">
          <span class="interaction-prompt__label">${escapeHtml(this.formatPromptLabel(target))}</span>
          ${target.sublabel ? `<span class="interaction-prompt__sub">${escapeHtml(target.sublabel)}</span>` : ''}
        </span>
      </div>
    `;
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Toasty
  // ───────────────────────────────────────────────────────────────────────────

  private renderToasts(): void {
    this.toastsEl.innerHTML = this.toasts
      .map((t) => {
        const parts: string[] = [];
        if (t.kicker) parts.push(`<span class="toast__kicker">${escapeHtml(t.kicker)}</span>`);
        if (t.title) parts.push(`<h3 class="toast__title">${escapeHtml(t.title)}</h3>`);
        parts.push(`<p class="toast__text">${escapeHtml(t.text)}</p>`);
        if (t.meta) parts.push(`<span class="toast__meta">${escapeHtml(t.meta)}</span>`);
        return `
          <article class="toast toast--${t.variant}" data-action="toast-dismiss" data-toast-id="${t.id}" role="status" title="Kliknij, aby zamknąć">
            ${parts.join('')}
          </article>
        `;
      })
      .join('');
  }

  private dismissToast(id: number): void {
    const idx = this.toasts.findIndex((t) => t.id === id);
    if (idx === -1) return;
    this.toasts.splice(idx, 1);
    this.clearToastTimer(id);
    this.renderToasts();
  }

  private clearToastTimer(id: number): void {
    const timer = this.toastTimers.get(id);
    if (timer !== undefined) {
      clearTimeout(timer);
      this.toastTimers.delete(id);
    }
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Ekran tytułowy
  // ───────────────────────────────────────────────────────────────────────────

  /** Ekran startowy na telefon: tytuł po lewej, karty historii pod prawym kciukiem. */
  private mobileTitleMarkup(hasSave: boolean, continueMeta: string, muted: boolean): string {
    const card = (action: string, num: string, title: string, meta: string, cls = ''): string =>
      `<button type="button" class="mt-card ${cls}" data-action="${action}">
        <i aria-hidden="true">${num}</i><span><b>${title}</b><small>${escapeHtml(meta)}</small></span>
      </button>`;
    const fresh = hasSave ? 'Nowa gra · ' : '';
    return `
      <div class="mt">
        <div class="mt-copy">
          <p class="mt-over">Stary Przypław · rok 1987</p>
          <h1>Sól Zapomnienia</h1>
          <p class="mt-sub">Kronika Zalanych</p>
          <p class="mt-premise">Wracasz do wsi, w której rzeka zabrała imiona mieszkańców. I imię twojej matki.</p>
          <div class="mt-tools">
            <button type="button" data-action="open-help">Jak grać</button>
            <button type="button" data-action="open-bench">Test płynności</button>
            <button type="button" data-action="hud-mute" aria-pressed="${muted}">${muted ? 'Dźwięk wył.' : 'Dźwięk wł.'}</button>
          </div>
          <div class="upd" data-ref-upd hidden></div>
        </div>
        <nav class="mt-cards" aria-label="Menu główne">
          ${hasSave ? card('title-continue', '▶', 'Kontynuuj', continueMeta, 'mt-card--main') : ''}
          ${card('title-new', 'I', 'Kronika Zalanych', `${fresh}zatopiona dolina, 5 aktów`, hasSave ? '' : 'mt-card--main')}
          ${card('title-new-case2', 'II', 'Sprawa Szybu Siódmego', `${fresh}góry i kopalnia S-47`)}
          ${card('title-new-capital', 'III', 'Solnogród: Wybory w Cieniu', `${fresh}stolica województwa`)}
          ${card('title-exploration', '∞', 'Tryb Eksploracji', 'wszystko odblokowane, bez zapisu')}
        </nav>
      </div>`;
  }

  private renderTitle(): void {
    const hasSave = this.store.hasSave();
    let continueMeta = '';
    if (hasSave) {
      const save = this.store.getSaveData();
      const water = WATER_LABELS[save.waterLevel] ?? WATER_LABELS[3];
      continueMeta = `${water.title} · ${formatDuration(save.playTimeSec)}`;
    }
    const muted = this.audio.isMuted;

    if (IS_MOBILE) {
      this.titleEl.innerHTML = this.mobileTitleMarkup(hasSave, continueMeta, muted);
      this.updates.mount(this.titleEl.querySelector('[data-ref-upd]'));
      return;
    }

    this.titleEl.innerHTML = `
      <div class="title-screen__veil" aria-hidden="true"></div>
      <div class="title-screen__sheet">
        <header class="title-screen__masthead">
          <span>Instytut Hydrologii · Archiwum Terenowe</span>
          <span class="title-screen__masthead-mid">Zeszyt 04 / 1987</span>
          <button type="button" class="title-screen__mute" data-action="hud-mute" aria-pressed="${muted}" aria-label="${muted ? 'Włącz dźwięk' : 'Wycisz dźwięk'}">
            <kbd>♪</kbd><span>${muted ? 'Dźwięk wył.' : 'Dźwięk wł.'}</span>
          </button>
        </header>

        <div class="title-screen__body">
          <div class="title-screen__copy">
            <p class="title-screen__over">Stary Przypław · dolina zatopiona</p>
            <h1 class="title-screen__title">
              <span class="title-screen__title-main">Sól Zapomnienia</span>
              <span class="title-screen__title-sub">Kronika Zalanych</span>
            </h1>
            <p class="title-screen__premise">
              Jest rok 1987. Wracasz do wsi, w której rzeka zabrała imiona mieszkańców — i imię twojej matki.
              Sonar, latarnia i szkicownik hydrologa mają znów odsłonić dno.
            </p>

            <nav class="title-screen__menu" aria-label="Menu główne">
              ${
                hasSave
                  ? `<button type="button" class="title-btn title-btn--primary" data-action="title-continue">
                      <span class="title-btn__label">Kontynuuj</span>
                      <span class="title-btn__meta">${escapeHtml(continueMeta)}</span>
                    </button>`
                  : ''
              }
              <button type="button" class="title-btn ${hasSave ? '' : 'title-btn--primary'}" data-action="title-new">
                <span class="title-btn__label">Historia I · Kronika Zalanych</span>
                <span class="title-btn__meta">${hasSave ? 'Nowa gra — Grobla · rok 1987' : 'Grobla · Dolina Zatopiona · 5 Aktów'}</span>
              </button>
              <button type="button" class="title-btn" data-action="title-new-case2">
                <span class="title-btn__label">Historia II · Sprawa Szybu Siódmego</span>
                <span class="title-btn__meta">Autostrada A-47 · Kopalnia S-47 (61 km chodników, −350 m) · Góra 1000 m</span>
              </button>
              <button type="button" class="title-btn" data-action="title-new-capital">
                <span class="title-btn__label">Historia III · Solnogród: Wybory w Cieniu</span>
                <span class="title-btn__meta">Stolica 10×10 km · Pola Rolne · Firma &amp; Domy · 5 klasyków</span>
              </button>
              <button type="button" class="title-btn" data-action="title-exploration">
                <span class="title-btn__label">Tryb Eksploracji</span>
                <span class="title-btn__meta">wszystko odblokowane · bez zapisu</span>
              </button>
              ${
                hasSave
                  ? `<button type="button" class="title-btn title-btn--ghost title-btn--file" data-action="file-save">
                      <span class="title-btn__label">Zapisz do pliku</span>
                      <span class="title-btn__meta">kopia postępu w pliku .json</span>
                    </button>`
                  : ''
              }
              <button type="button" class="title-btn title-btn--ghost title-btn--file" data-action="file-load">
                <span class="title-btn__label">Wczytaj z pliku</span>
                <span class="title-btn__meta">${hasSave ? 'zastąpi obecny zapis' : 'dalszy ciąg gry z pliku .json'}</span>
              </button>
              <button type="button" class="title-btn title-btn--ghost" data-action="open-help">
                <span class="title-btn__label">Pomoc</span>
                <span class="title-btn__meta">klawisze i cel wyprawy · F1</span>
              </button>
              <button type="button" class="title-btn title-btn--ghost title-btn--file" data-action="open-bench">
                <span class="title-btn__label">Test płynności</span>
                <span class="title-btn__meta">minuta przelotu, potem gra dobiera grafikę</span>
              </button>
            </nav>
            <p class="title-screen__note" role="status">${escapeHtml(this.titleNotice)}</p>
            <div class="upd" data-ref-upd hidden></div>
          </div>

          <aside class="title-screen__plate" aria-hidden="true">
            <div class="title-plate__paper">
              <svg class="title-plate__svg" viewBox="0 0 360 400" role="presentation">
                <g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M24 76H336M24 136H336M24 196H336M24 256H336M24 316H336M72 28V352M132 28V352M192 28V352M252 28V352M312 28V352" opacity=".18" stroke-width="1"/>
                  <path d="M34 250C86 214 112 266 160 230S246 168 324 200" stroke-width="2.4"/>
                  <path d="M34 268C86 232 112 284 160 248S246 186 324 218" stroke-width="1" opacity=".55"/>
                  <path d="M62 196C96 162 140 158 170 176S232 214 282 180" stroke-width="1" opacity=".45"/>
                  <path d="M68 196C100 170 136 166 164 182S230 202 276 180" stroke-width="1" opacity=".3"/>
                  <ellipse cx="170" cy="178" rx="96" ry="74" stroke-width="1" opacity=".32"/>
                  <ellipse cx="170" cy="178" rx="70" ry="55" stroke-width="1" opacity=".3"/>
                  <ellipse cx="170" cy="178" rx="42" ry="34" stroke-width="1" opacity=".25"/>
                  <path d="M84 150l10-14 10 14zM240 150l10-14 10 14zM236 158v10M250 158v10M92 158v10M106 158v10" stroke-width="1.5"/>
                  <path d="M60 120l8-10 8 10M246 270l8-10 8 10M118 276l8-10 8 10" stroke-width="1.2" opacity=".65"/>
                  <circle cx="170" cy="178" r="4" fill="currentColor" stroke="none"/>
                  <circle cx="170" cy="178" r="12" stroke-width="1" opacity=".45"/>
                  <g transform="translate(292 82)">
                    <circle r="25" stroke-width="1.2"/>
                    <path d="M0-32V26M-24 0H24M-14-18L14 18M14-18L-14 18" stroke-width="1" opacity=".6"/>
                    <path d="M0-30L6 2L0-4L-6 2Z" fill="currentColor" stroke="none"/>
                  </g>
                </g>
                <g fill="currentColor" font-family="'IBM Plex Mono', monospace" font-size="9" letter-spacing="1.8">
                  <text x="34" y="366">ARKUSZ 04 · DOLINA RZEKI</text>
                  <text x="34" y="381" opacity=".65">SKALA 1 : 20 000 · 1987</text>
                </g>
                <g fill="currentColor" font-family="'Cormorant Garamond', Georgia, serif" font-size="15" font-style="italic" font-weight="600">
                  <text x="196" y="96">zatopione imiona</text>
                  <text x="62" y="302">Słone Źródło</text>
                </g>
              </svg>
              <div class="title-plate__stamp">
                <span>ARCHIWUM</span>
                <strong>1987</strong>
                <small>STARY PRZYPŁAW</small>
              </div>
            </div>
            <p class="title-screen__motto">„Woda opada tylko wtedy, gdy pamiętasz.”</p>
          </aside>
        </div>

        <footer class="title-screen__foot">
          <span>Gra narracyjna · ${this.data.regions.length} regionów · ${this.data.interiors.length} wnętrz · ${this.data.testimonies.length} zeznań · ${this.data.radioStations.length} audycji · ${this.data.sideQuests.length} wątków</span>
          <span>MCMLXXXVII</span>
        </footer>
      </div>
    `;
    this.updates.mount(this.titleEl.querySelector('[data-ref-upd]'));
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Dialogi
  // ───────────────────────────────────────────────────────────────────────────

  private hasClue(id: string, s: GameSnapshot = this.latest): boolean {
    if (s.collectedArtifacts.includes(id) || s.heardEchoes.includes(id)) return true;
    const art = this.data.artifacts.find((a) => a.id === id || a.clueTag === id);
    if (art && s.collectedArtifacts.includes(art.id)) return true;
    const echo = this.data.echoes.find((e) => e.id === id || e.clueTag === id);
    if (echo && s.heardEchoes.includes(echo.id)) return true;
    return false;
  }

  /** Opcje schowane przez fabułę (rozegrane sceny, tajemnice) nie zaśmiecają listy. */
  private isChoiceVisible(choice: DialogueChoice): boolean {
    if (choice.hideWhenLocked && !this.canChoose(choice).ok) return false;
    return evaluateCapitalChoice(choice as CapitalDialogueChoice, this.latest.flags).visible;
  }

  private canChoose(choice: DialogueChoice, s: GameSnapshot = this.latest): ConditionResult {
    if (this.store.exploration) {
      if (choice.triggersEnding) {
        return { ok: false, reason: 'Wyłączone w Eksploracji' };
      }
      return { ok: true };
    }
    if (choice.requiresClue && !this.hasClue(choice.requiresClue, s)) {
      return { ok: false, reason: 'Brakuje poszlaki' };
    }
    if (choice.requiresTestimony && !s.solvedTestimonies.includes(choice.requiresTestimony)) {
      return { ok: false, reason: 'Brakuje zeznania' };
    }
    if (
      choice.requiresWaterMax !== undefined &&
      s.waterLevel > choice.requiresWaterMax
    ) {
      return { ok: false, reason: 'Woda jeszcze za wysoka' };
    }
    const capEval = evaluateCapitalChoice(choice as CapitalDialogueChoice, s.flags);
    if (!capEval.ok) {
      return { ok: false, reason: capEval.reason ?? 'Zablokowane' };
    }
    return { ok: true };
  }

  private renderDialogue(): void {
    const ctx = this.dialogue;
    if (!ctx) {
      this.dialogueEl.innerHTML = '';
      return;
    }
    const node = ctx.nodes[ctx.nodeId];
    if (!node) {
      this.closeDialogue(true);
      return;
    }
    // W scenach zbiorowych i w finałach mówi czasem ktoś inny niż rozmówca z nagłówka.
    const narration = node.speaker === 'Narrator';
    const guest = !narration && !!node.speaker && node.speaker !== 'Zofia' && !sameSpeaker(node.speaker, ctx.name);
    const shownName = narration ? ctx.name : node.speaker === 'Zofia' ? 'Zofia' : guest ? node.speaker : ctx.name;
    const voiceRole: VoiceRole = narration
      ? 'narrator'
      : /^(irena|(aptekarka )?stanisława|halina|doktor krystyna|(jadwiga|wanda|maja|helena|nina|zofia)|dr wanda lis|dr helena)/i.test(node.speaker) ||
          (!guest && FEMALE_NPCS.has(ctx.npcId ?? ''))
        ? 'npc_female'
        : !ctx.npcId && /monolit/i.test(shownName)
          ? 'monolith'
          : 'npc_male';
    voiceSynth.speak(node.text, voiceRole);
    const choices = node.choices ?? [];
    const shown = choices.filter((c) => this.isChoiceVisible(c));
    let num = 0;
    // Gość ma własną rolę w nagłówku (Kowal nie jest „szefową sztabu” dlatego, że mówi u Heleny).
    const shownRole = shownName === ctx.name ? ctx.role : (this.npcByName(shownName)?.role ?? '');
    const initial = (shownName.match(/[A-Za-zĄĆĘŁŃÓŚŹŻąćęłńóśźż]/)?.[0] ?? '?').toUpperCase();
    const regionName = ctx.npc?.interiorId
      ? this.interiorById.get(ctx.npc.interiorId)?.name
      : this.regionById.get(ctx.npc?.region ?? this.latest.currentRegion)?.name;

    this.dialogueEl.innerHTML = `
      <div class="dialogue-panel" role="dialog" aria-modal="true" aria-label="Rozmowa: ${escapeHtml(ctx.name)}"
           style="--npc-coat:${escapeHtml(ctx.coatColor)};--npc-accent:${escapeHtml(ctx.accentColor)}">
        <div class="dialogue-panel__ribbon" aria-hidden="true"></div>
        <header class="dialogue-panel__head">
          <div class="dialogue-monogram" aria-hidden="true"><span>${escapeHtml(initial)}</span></div>
          <div class="dialogue-panel__who">
            <p class="dialogue-role">${ctx.badge ? `<span class="dialogue-choice__tag">${ctx.badge}</span> ` : ''}${escapeHtml([shownRole, regionName].filter(Boolean).join(' · '))}</p>
            <h2 class="dialogue-name">${escapeHtml(shownName)}</h2>
          </div>
          <button type="button" class="dialogue-close" data-action="dialogue-close" aria-label="Zakończ rozmowę">
            <kbd>Esc</kbd><span>Zakończ</span>
          </button>
        </header>

        <div class="dialogue-text${narration ? ' dialogue-text--narration' : ''}">
          ${narration ? '' : '<span class="dialogue-text__quote" aria-hidden="true">„</span>'}
          <p>${escapeHtml(node.text)}</p>
        </div>

        ${
          shown.length > 0
            ? `<ol class="dialogue-choices">
                ${choices
                  .map((choice, i) => {
                    if (!this.isChoiceVisible(choice)) return '';
                    num += 1;
                    const cond = this.canChoose(choice);
                    const tags: string[] = [];
                    if (cond.ok && choice.triggersEnding) tags.push('<span class="dialogue-choice__tag dialogue-choice__tag--ending">EPILOG</span>');
                    else if (cond.ok && (choice.requiresClue || choice.requiresTestimony || choice.requiresWaterMax !== undefined)) tags.push('<span class="dialogue-choice__tag">ODKRYTE</span>');
                    if (!cond.ok && cond.reason) tags.push(`<span class="dialogue-choice__lock">${escapeHtml(cond.reason)}</span>`);
                    return `
                      <li>
                        <button type="button" class="dialogue-choice${cond.ok ? '' : ' is-locked'}"
                          data-action="dialogue-choice" data-index="${i}"
                          ${cond.ok ? '' : 'disabled aria-disabled="true"'}>
                          <span class="dialogue-choice__num" aria-hidden="true">${num}</span>
                          <span class="dialogue-choice__text">${escapeHtml(choice.text)}</span>
                          ${tags.join('')}
                        </button>
                      </li>
                    `;
                  })
                  .join('')}
              </ol>`
            : `<div class="dialogue-choices dialogue-choices--empty"><button type="button" class="dialogue-choice" data-action="dialogue-close"><span class="dialogue-choice__num">1</span><span class="dialogue-choice__text">Zakończ rozmowę</span></button></div>`
        }
        <footer class="dialogue-panel__foot">
          <span>Klawisze 1–${Math.max(1, Math.min(9, shown.length))} albo kliknięcie</span>
          <span class="dialogue-panel__sig">${escapeHtml(regionName ?? 'Stary Przypław')} · 1987</span>
        </footer>
      </div>
    `;
  }

  private handleDialogueChoice(index: number): void {
    const ctx = this.dialogue;
    if (!ctx) return;
    const node = ctx.nodes[ctx.nodeId];
    if (!node) return;
    const choice = node.choices?.[index];
    if (!choice) return;
    if (!this.canChoose(choice).ok) return;

    this.audio.playUiClick();
    if (choice.setsFlag) {
      this.store.setFlag(choice.setsFlag, true);
      const finale = /^(case2|capital)_ending_/.exec(choice.setsFlag);
      if (finale) {
        this.pendingFinale = choice.setsFlag;
        // świat pamięta jeden, ostatni finał danej historii; `seen_` liczy wszystkie odkryte
        this.store.setFlag(`seen_${choice.setsFlag}`, true);
        for (const flag of Object.keys(this.store.getSnapshot().flags)) {
          if (flag.startsWith(finale[0]) && flag !== choice.setsFlag) this.store.setFlag(flag, false);
        }
      }
    }
    this.callbacks.onChoiceSelected?.(choice, ctx.npcId);

    if (ctx.shopChoices?.has(index)) {
      this.closeDialogue(true);
      ctx.onOpenShop?.();
      return;
    }

    if (choice.triggersEnding) {
      if (this.store.exploration) {
        this.closeDialogue();
        return;
      }
      const endingId = choice.triggersEnding;
      const npcId = ctx.npcId;
      this.dialogue = null;
      this.dialogueEl.innerHTML = '';
      this.callbacks.onDialogueClose?.(npcId);
      this.syncOverlay();
      this.store.reachEnding(endingId);
      if (this.screen !== 'ending') this.showEnding(endingId);
      return;
    }

    if (choice.nextNodeId && ctx.nodes[choice.nextNodeId]) {
      ctx.nodeId = choice.nextNodeId;
      this.renderDialogue();
    } else {
      this.closeDialogue();
    }
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Kodeks Zalanych
  // ───────────────────────────────────────────────────────────────────────────

  private renderJournal(): void {
    const tab = this.codexTab;
    if (!tab) {
      this.journalEl.innerHTML = '';
      return;
    }
    const s = this.latest;
    const water = WATER_LABELS[s.waterLevel] ?? WATER_LABELS[3];
    const prevScroll: number[] = [];
    this.journalEl.querySelectorAll<HTMLElement>('.journal__page').forEach((p) => prevScroll.push(p.scrollTop));

    const tabButtons = TABS.map((t) => {
      const active = t.id === tab;
      return `<button type="button" role="tab" aria-selected="${active}" class="journal-tab${active ? ' is-active' : ''}" data-action="journal-tab" data-tab="${t.id}">
        <span class="journal-tab__num">${ROMAN[TABS.findIndex((x) => x.id === t.id)]}</span>
        <span class="journal-tab__full">${escapeHtml(t.label)}</span>
        <span class="journal-tab__short">${escapeHtml(t.short)}</span>
      </button>`;
    }).join('');

    let spread = '';
    if (tab === 'evidence') spread = this.renderEvidenceTab();
    else if (tab === 'deduction') spread = this.renderDeductionTab();
    else if (tab === 'map') spread = this.renderMapTab();
    else if (tab === 'character') spread = this.renderCharacterTab();
    else spread = this.renderChronicleTab();

    this.journalEl.innerHTML = `
      <div class="journal" role="dialog" aria-modal="true" aria-label="Kodeks Zalanych" data-tab="${tab}">
        <header class="journal__top">
          <div class="journal__heading">
            <p class="journal__kicker">Zeszyt hydrologa · Stary Przypław · 1987</p>
            <h2 class="journal__title">Kodeks Zalanych</h2>
          </div>
          <div class="journal__stamp" aria-label="Aktualny stan wody">
            <span>${escapeHtml(water.meter)}</span>
            <small>${escapeHtml(water.title)}</small>
          </div>
          <button type="button" class="journal__close" data-action="journal-close" aria-label="Zamknij Kodeks">
            <kbd>Esc</kbd><span>Zamknij</span>
          </button>
        </header>
        <div class="journal__tabs" role="tablist" aria-label="Działy Kodeksu">${tabButtons}</div>
        <div class="journal__book">
          ${spread}
          <span class="journal__ribbon" aria-hidden="true"></span>
        </div>
      </div>
    `;

    if (tab === 'map') {
      this.cacheMapCanvas();
    } else {
      this.mapCanvas = null;
      this.journalEl.querySelectorAll<HTMLElement>('.journal__page').forEach((p, i) => {
        if (prevScroll[i] !== undefined) p.scrollTop = prevScroll[i];
      });
    }
  }

  private pageHead(title: string, meta: string): string {
    return `<header class="page-head"><h3>${escapeHtml(title)}</h3><span>${escapeHtml(meta)}</span></header>`;
  }

  private regionName(id: RegionId): string {
    return this.regionById.get(id)?.name ?? id;
  }

  private locationMeta(regionId: RegionId, interiorId?: InteriorId): string {
    const region = this.regionName(regionId);
    if (!interiorId) return region;
    const interior = this.interiorById.get(interiorId);
    return `${region} · ${interior?.name ?? interiorId}`;
  }

  private collectedClues(): Array<{
    id: string;
    title: string;
    kind: 'artifact' | 'echo';
    meta: string;
    ordinal: number;
  }> {
    const s = this.latest;
    const clues: Array<{ id: string; title: string; kind: 'artifact' | 'echo'; meta: string; ordinal: number }> = [];
    let n = 0;
    for (const a of this.data.artifacts) {
      if (s.collectedArtifacts.includes(a.id)) {
        clues.push({
          id: a.id,
          title: a.title,
          kind: 'artifact',
          meta: `Artefakt${a.year ? ` · ${a.year}` : ''}`,
          ordinal: ++n,
        });
      }
    }
    for (const e of this.data.echoes) {
      if (s.heardEchoes.includes(e.id)) {
        clues.push({
          id: e.id,
          title: e.title,
          kind: 'echo',
          meta: `Echo${e.year ? ` · ${e.year}` : ''}`,
          ordinal: ++n,
        });
      }
    }
    return clues;
  }

  // ── Zakładka 1: Artefakty i Echa ───────────────────────────────────────────

  private renderEvidenceTab(): string {
    const s = this.latest;
    const artifacts = this.data.artifacts.filter((a) => s.collectedArtifacts.includes(a.id));
    const echoes = this.data.echoes.filter((e) => s.heardEchoes.includes(e.id));

    const left =
      artifacts.length === 0
        ? `<div class="empty-note"><span class="empty-note__mark">∅</span><p>Jeszcze żaden przedmiot nie trafił do zeszytu. Rozejrzyj się po grobli, wejdź do domów i nasłuchuj sonaru.</p></div>`
        : artifacts
            .map(
              (a, i) => `
              <article class="record">
                <div class="record__head">
                  <span class="record__num">${String(i + 1).padStart(2, '0')}</span>
                  <h4>${escapeHtml(a.title)}</h4>
                  <span class="record__year">${escapeHtml(a.year ?? '—')}</span>
                </div>
                <p class="record__meta">${escapeHtml(this.locationMeta(a.region, a.interiorId))}</p>
                <p class="record__desc">${escapeHtml(a.shortDesc)}</p>
                <details class="record__more">
                  <summary>Wgląd w notatkę terenową</summary>
                  <p>${escapeHtml(a.loreText)}</p>
                </details>
              </article>`,
            )
            .join('');

    const right =
      echoes.length === 0
        ? `<div class="empty-note"><span class="empty-note__mark">)))</span><p>Echa milczą. Puls Latarni Solnej odsłania te, które wciąż mają coś do powiedzenia.</p></div>`
        : echoes
            .map(
              (e, i) => `
              <article class="record record--echo">
                <div class="record__head">
                  <span class="record__num">${String(i + 1).padStart(2, '0')}</span>
                  <h4>${escapeHtml(e.title)}</h4>
                  <span class="record__year">${escapeHtml(e.year)}</span>
                </div>
                <p class="record__meta">${escapeHtml(e.speaker)} · ${escapeHtml(this.locationMeta(e.region, e.interiorId))}</p>
                <blockquote class="record__transcript">„${escapeHtml(e.transcript)}”</blockquote>
              </article>`,
            )
            .join('');

    return `
      <div class="journal__spread">
        <section class="journal__page journal__page--left">
          ${this.pageHead('Artefakty', `${artifacts.length} / ${this.data.artifacts.length} wpiętych`)}
          <div class="records">${left}</div>
          ${
            artifacts.length > 0 && artifacts.length < this.data.artifacts.length
              ? `<p class="page-footnote">Brakuje jeszcze ${this.data.artifacts.length - artifacts.length} przedmiotów. Nie każdy leży na wierzchu — niektóre kryją wnętrza i odpływy.</p>`
              : ''
          }
        </section>
        <section class="journal__page journal__page--right">
          ${this.pageHead('Echa', `${echoes.length} / ${this.data.echoes.length} zasłyszanych`)}
          <div class="records">${right}</div>
          ${
            echoes.length > 0 && echoes.length < this.data.echoes.length
              ? `<p class="page-footnote">Brakuje jeszcze ${this.data.echoes.length - echoes.length} ech. Słuchaj uważnie przy kapliczkach, wodzie i kinie.</p>`
              : ''
          }
        </section>
      </div>
    `;
  }

  // ── Zakładka 2: Zeznania (dedukcja) ────────────────────────────────────────

  private toggleDeductionClue(id: string): void {
    this.audio.playUiClick();
    this.deduction.feedback = null;
    if (this.deduction.a === id) {
      this.deduction.a = this.deduction.b;
      this.deduction.b = null;
    } else if (this.deduction.b === id) {
      this.deduction.b = null;
    } else if (!this.deduction.a) {
      this.deduction.a = id;
    } else if (!this.deduction.b) {
      this.deduction.b = id;
    } else {
      this.deduction.a = this.deduction.b;
      this.deduction.b = id;
    }
    this.renderJournal();
  }

  private solveDeduction(): void {
    const { a, b } = this.deduction;
    if (!a || !b) return;
    const match = this.data.testimonies.find((t) => {
      const [x, y] = t.cluePair;
      return (x === a && y === b) || (x === b && y === a);
    });
    const wasSolved = match ? this.latest.solvedTestimonies.includes(match.id) : false;
    const result = this.store.trySolveTestimony(a, b, this.data.testimonies);

    if (result) {
      this.deduction.a = null;
      this.deduction.b = null;
      if (wasSolved) {
        this.deduction.feedback = {
          kind: 'info',
          text: `„${result.title}” jest już złożone w Kodeksie. Możesz szukać kolejnych par.`,
        };
        this.audio.playUiClick();
      } else {
        this.deduction.feedback = {
          kind: 'ok',
          text: `Zeznanie złożone: „${result.title}”. ${result.summary}`,
        };
        this.audio.playTestimonySolved();
      }
    } else {
      this.deduction.feedback = {
        kind: 'error',
        text: 'Te dwa ślady nie układają się w jedno zeznanie. Przeczytaj jeszcze raz opisy i spróbuj z inną parą.',
      };
      this.audio.playMorseTick(0.085);
    }
    this.renderJournal();
  }

  private renderDeductionTab(): string {
    const s = this.latest;
    const clues = this.collectedClues();
    const slotTitle = (id: string | null): string => {
      if (!id) return '';
      return this.artifactById.get(id)?.title ?? this.echoById.get(id)?.title ?? id;
    };
    const slots = [
      { key: 'a' as const, label: 'Poszlaka I', id: this.deduction.a },
      { key: 'b' as const, label: 'Poszlaka II', id: this.deduction.b },
    ];

    const slotsHtml = slots
      .map(
        (slot) => `
        <div class="deduction-slot${slot.id ? ' is-filled' : ''}">
          <span class="deduction-slot__label">${slot.label}</span>
          <span class="deduction-slot__value">${slot.id ? `„${escapeHtml(slotTitle(slot.id))}”` : '— wybierz poszlakę z listy —'}</span>
        </div>`,
      )
      .join('');

    const picker =
      clues.length === 0
        ? `<div class="empty-note"><span class="empty-note__mark">?</span><p>Najpierw zbierz artefakty i echa. Dopiero potem można łączyć je w zeznania.</p></div>`
        : `<div class="clue-picker" role="listbox" aria-label="Zebrane poszlaki">
            ${clues
              .map((c) => {
                const isA = this.deduction.a === c.id;
                const isB = this.deduction.b === c.id;
                const mark = isA ? 'I' : isB ? 'II' : '';
                return `<button type="button" role="option" aria-selected="${isA || isB}" class="clue-chip${isA || isB ? ' is-selected' : ''}${c.kind === 'echo' ? ' clue-chip--echo' : ''}" data-action="clue-toggle" data-clue-id="${escapeHtml(c.id)}">
                  <span class="clue-chip__kind">${c.kind === 'echo' ? 'ECHO' : 'ART.'}</span>
                  <span class="clue-chip__title">${escapeHtml(c.title)}</span>
                  ${mark ? `<span class="clue-chip__mark">${mark}</span>` : ''}
                </button>`;
              })
              .join('')}
          </div>`;

    const feedback = this.deduction.feedback
      ? `<p class="deduction-feedback deduction-feedback--${this.deduction.feedback.kind}" role="status">${escapeHtml(this.deduction.feedback.text)}</p>`
      : '';

    const left = `
      <section class="journal__page journal__page--left">
        ${this.pageHead('Łączenie poszlak', `${clues.length} zebranych śladów`)}
        <p class="page-intro">Dwa ślady, które mówią o tym samym zdarzeniu, tworzą zeznanie. Wybierz pierwszą i drugą poszlakę, a potem złóż wniosek.</p>
        <div class="deduction-slots">${slotsHtml}</div>
        <div class="deduction-actions">
          <button type="button" class="ink-btn ink-btn--primary" data-action="deduction-solve" ${this.deduction.a && this.deduction.b ? '' : 'disabled'}>
            Złóż zeznanie
          </button>
          <button type="button" class="ink-btn" data-action="deduction-clear" ${this.deduction.a || this.deduction.b ? '' : 'disabled'}>
            Wyczyść wybór
          </button>
        </div>
        ${feedback}
        <h4 class="section-label">Zebrane poszlaki</h4>
        ${picker}
      </section>
    `;

    const solved = s.solvedTestimonies
      .map((id) => this.testimonyById.get(id))
      .filter((t): t is TestimonyDef => !!t);
    const unsolved = this.data.testimonies.filter((t) => !s.solvedTestimonies.includes(t.id));

    const solvedHtml =
      solved.length === 0
        ? `<div class="empty-note empty-note--small"><span class="empty-note__mark">§</span><p>Jeszcze żadne zeznanie nie jest domknięte. Pierwsze otworzy śluzę przy grobli.</p></div>`
        : solved
            .map(
              (t, i) => `
              <article class="record record--testimony">
                <div class="record__head">
                  <span class="record__num">${String(i + 1).padStart(2, '0')}</span>
                  <h4>${escapeHtml(t.title)}</h4>
                  <span class="record__stamp">ZŁOŻONE</span>
                </div>
                <p class="record__meta">${escapeHtml(t.personName)} · ${escapeHtml(t.year)}</p>
                <p class="record__desc"><strong>${escapeHtml(t.summary)}</strong></p>
                <p class="record__fulltext">${escapeHtml(t.fullText)}</p>
              </article>`,
            )
            .join('');

    const hintsHtml =
      unsolved.length === 0
        ? `<p class="page-footnote page-footnote--sealed">Wszystkie piętnaście zeznań jest złożonych. Dno rzeki czeka na ciebie.</p>`
        : `<h4 class="section-label">Jeszcze nie złożone</h4>
           <ul class="hint-list">
             ${unsolved
               .map(
                 (t) => `<li><span class="hint-list__year">${escapeHtml(t.year)}</span><span>${escapeHtml(t.hint)}</span></li>`,
               )
               .join('')}
           </ul>`;

    const right = `
      <section class="journal__page journal__page--right">
        ${this.pageHead('Zeznania', `${solved.length} / ${this.data.testimonies.length} złożonych`)}
        <div class="records">${solvedHtml}</div>
        ${hintsHtml}
        <p class="page-footnote">Śluzy puszczają wodę przy 2, 5 i 7 złożonych zeznaniach. Ostatni próg to suche dno rzeki.</p>
      </section>
    `;

    return `<div class="journal__spread">${left}${right}</div>`;
  }

  // ── Zakładka 3: Mapa Doliny 1000 × 1000 ────────────────────────────────────

  private activeStopsForMap(): Array<{ stop: FastTravelDef; active: boolean }> {
    const s = this.latest;
    return this.data.fastTravelPoints
      .filter((stop) => this.store.exploration || s.discoveredRegions.includes(stop.region))
      .map((stop) => ({ stop, active: this.store.exploration || s.waterLevel <= stop.accessibleAtWater }));
  }

  private isFloorplanActive(): boolean {
    return this.latest.currentInterior !== null && !this.mapShowValleyInInterior;
  }

  private renderMapTab(): string {
    const s = this.latest;
    const water = WATER_LABELS[s.waterLevel] ?? WATER_LABELS[3];
    const interior = s.currentInterior ? this.interiorById.get(s.currentInterior) : undefined;
    const showFloorplan = !!interior && !this.mapShowValleyInInterior;

    const modeToggle = interior
      ? `<div style="margin:6px 0 10px;display:flex;gap:6px;flex-wrap:wrap">
          <button type="button" class="stop-btn${showFloorplan ? ' is-active' : ''}" style="flex:1;justify-content:center;padding:5px 8px;font-size:11px;color:#24354A;border-color:${showFloorplan ? '#24354A' : '#8F6F3E'};background:${showFloorplan ? 'rgba(36,53,74,0.12)' : 'transparent'}" data-action="map-toggle-mode">
            ${showFloorplan ? 'Rzut budynku · przełącz na Mapę świata' : 'Mapa świata · wróć do Rzutu budynku'}
          </button>
        </div>`
      : `<div style="margin:6px 0 10px;display:flex;gap:6px;flex-wrap:wrap">
          <button type="button" class="stop-btn${(IS_MOBILE ? this.mapView : this.mapWorldScope === 'valley') ? ' is-active' : ''}" style="flex:1;justify-content:center;padding:5px 8px;font-size:11px" data-action="map-scope-valley">
            Dolina (2,8 km)
          </button>
          <button type="button" class="stop-btn${(IS_MOBILE ? !this.mapView : this.mapWorldScope === 'province') ? ' is-active' : ''}" style="flex:1;justify-content:center;padding:5px 8px;font-size:11px" data-action="map-scope-province">
            Województwo (30×30 km)
          </button>
        </div>`;

    if (showFloorplan && interior) {
      const iArtifacts = this.data.artifacts.filter((a) => a.interiorId === interior.id);
      const iEchoes = this.data.echoes.filter((e) => e.interiorId === interior.id);
      const iPois = this.data.pois.filter((p) => p.interiorId === interior.id);
      const iNpcs = this.data.npcs.filter((n) => n.interiorId === interior.id);
      const iMinigames = MINIGAMES.filter((m) => m.interiorId === interior.id);
      const iProps = INTERIOR_PROPS.filter((p) => p.interiorId === interior.id);

      const collectedArt = iArtifacts.filter((a) => s.collectedArtifacts.includes(a.id)).length;
      const heardEcho = iEchoes.filter((e) => s.heardEchoes.includes(e.id)).length;
      const inspectedPoi = iPois.filter((p) => s.inspectedPois.includes(p.id)).length;
      const solvedMg = iMinigames.filter((m) => s.progression.solvedMinigames.includes(m.id)).length;
      const lootedPr = iProps.filter((p) => s.progression.lootedProps.includes(p.id)).length;

      const totalDiscover = iArtifacts.length + iEchoes.length + iPois.length + iMinigames.length + iProps.length;
      const foundDiscover = collectedArt + heardEcho + inspectedPoi + solvedMg + lootedPr;

      const row = (icon: string, label: string, meta: string, done: boolean, color: string): string =>
        `<li style="display:flex;align-items:flex-start;gap:7px;padding:3px 0;font-size:12px;border-bottom:1px dashed rgba(143,111,62,0.28);opacity:${done ? 0.62 : 1}">
          <span aria-hidden="true" style="color:${color};font-weight:700;min-width:14px;text-align:center">${icon}</span>
          <span style="flex:1;min-width:0">
            <span style="display:block;color:#2B2620;${done ? 'text-decoration:line-through;' : ''}">${escapeHtml(label)}</span>
            <span style="display:block;font:10px 'IBM Plex Mono',monospace;color:#51483c">${escapeHtml(meta)}</span>
          </span>
        </li>`;

      const itemsHtml: string[] = [];
      for (const n of iNpcs) {
        const talked = s.talkedNpcs.includes(n.id);
        itemsHtml.push(row('●', n.name, talked ? `NPC · rozmówiono` : `NPC · ${n.role}`, false, '#7A4F2B'));
      }
      for (const a of iArtifacts) {
        const done = s.collectedArtifacts.includes(a.id);
        itemsHtml.push(row(done ? '✓' : '◆', a.title, done ? 'Artefakt · zebrany' : 'Artefakt · do zebrania', done, done ? '#6E8F63' : '#9C4E2E'));
      }
      for (const e of iEchoes) {
        const done = s.heardEchoes.includes(e.id);
        itemsHtml.push(row(done ? '✓' : '◎', e.title, done ? 'Echo · odsłuchane' : 'Echo pamięci', done, '#6E8F63'));
      }
      for (const m of iMinigames) {
        const done = s.progression.solvedMinigames.includes(m.id);
        itemsHtml.push(row(done ? '✓' : '⚙', m.title, done ? 'Minigra · rozwiązana' : `Minigra · ${m.kind === 'morse' ? 'Morse' : 'Szyfr'}`, done, '#8F6F3E'));
      }
      for (const p of iPois) {
        const done = s.inspectedPois.includes(p.id);
        itemsHtml.push(row(done ? '✓' : '⊕', p.title, done ? 'POI · zbadane' : 'Punkt obserwacyjny', done, '#24354A'));
      }
      for (const pr of iProps) {
        const done = s.progression.lootedProps.includes(pr.id);
        const icon = pr.kind === 'gramophone' ? '♫' : pr.kind === 'switch' ? '⇅' : '▣';
        itemsHtml.push(row(done ? '✓' : icon, pr.label, done ? 'Rekwizyt · sprawdzony' : 'Rekwizyt interaktywny', done, '#51483c'));
      }

      const listBlock =
        itemsHtml.length === 0
          ? `<p class="map-side__empty">W tym pomieszczeniu nie oznaczono dodatkowych obiektów.</p>`
          : `<ul style="list-style:none;margin:6px 0 0;padding:0;max-height:220px;overflow:auto">${itemsHtml.join('')}</ul>`;

      return `
      <div class="journal__spread journal__spread--map">
        <div class="map-page">
          <div class="map-frame">
            <canvas class="valley-map" data-ref="mapCanvas" aria-label="Architektoniczny rzut piętra budynku ${escapeHtml(interior.name)}"></canvas>
          </div>
          <aside class="map-side">
            <div class="map-side__water">
              <span class="hud-label">${interior.id === 'kopalnia_s47' ? 'PLAN WYROBISK' : 'RZUT BUDYNKU · SKALA 1:50'}</span>
              <strong>${escapeHtml(interior.name)}</strong>
              <span>${interior.id === 'kopalnia_s47' ? 'do −350 m' : `${escapeHtml(interior.width)} m × ${escapeHtml(interior.depth)} m · wys. ${escapeHtml(interior.height)} m`}</span>
            </div>
            ${modeToggle}
            <div class="map-side__block">
              <h3>Odkryte w tym budynku: ${foundDiscover} / ${totalDiscover}</h3>
              <p class="map-side__hint">Wyjście na zewnątrz znajduje się przy zielonym otworze <strong>WYJŚCIE</strong> (klawisz E).</p>
              ${listBlock}
            </div>
            <div class="map-side__legend" aria-label="Legenda rzutu budynku">
              <h4>Legenda planu</h4>
              <ul>
                <li><i class="lg lg--player"></i>Twoja pozycja i kierunek</li>
                <li><i style="display:inline-block;width:9px;height:9px;border-radius:50%;background:#7A4F2B;margin-right:6px"></i>NPC / mieszkaniec</li>
                <li><i style="display:inline-block;width:9px;height:9px;background:#C2842D;transform:rotate(45deg);margin-right:6px"></i>Artefakt (✓ zebrany)</li>
                <li><i style="display:inline-block;width:9px;height:9px;border-radius:50%;border:1.5px solid #6E8F63;margin-right:6px"></i>Echo pamięci</li>
                <li><i style="display:inline-block;width:9px;height:9px;border-radius:2px;background:#8F6F3E;margin-right:6px"></i>Minigra / skrytka</li>
                <li><i style="display:inline-block;width:10px;height:4px;background:#3E7C4D;margin-right:6px"></i>Drzwi / WYJŚCIE</li>
              </ul>
            </div>
            <p class="map-side__note">${escapeHtml(interior.ambientNote)}</p>
          </aside>
        </div>
      </div>
      `;
    }

    const stops = this.activeStopsForMap();

    const stopList =
      stops.length === 0
        ? `<p class="map-side__empty">Żaden region nie jest jeszcze odkryty. Przystanki pojawią się tu wraz z pierwszymi krokami po dolinie.</p>`
        : `<ul class="stop-list">
            ${stops
              .map(({ stop, active }) => {
                const regionName = this.regionName(stop.region);
                return `<li>
                  <button type="button" class="stop-btn${active ? '' : ' is-submerged'}" data-action="fast-travel" data-stop-id="${escapeHtml(stop.id)}" ${active ? '' : 'disabled aria-disabled="true"'}>
                    <span class="stop-btn__dot" aria-hidden="true"></span>
                    <span class="stop-btn__body">
                      <span class="stop-btn__name">${escapeHtml(stop.name)}</span>
                      <span class="stop-btn__meta">${escapeHtml(regionName)} · ${active ? 'szybka podróż' : `pod wodą do ${escapeHtml(WATER_LABELS[stop.accessibleAtWater].meter)}`}</span>
                    </span>
                    <span class="stop-btn__arrow" aria-hidden="true">→</span>
                  </button>
                </li>`;
              })
              .join('')}
          </ul>`;

    const undiscovered = this.data.regions.filter((r) => !s.discoveredRegions.includes(r.id)).length;

    const exploMapToggle = this.store.exploration
      ? `<div style="margin:6px 0 10px;display:flex;gap:6px;flex-wrap:wrap">
          <button type="button" class="stop-btn${this.mapExploreAction === 'teleport' ? ' is-active' : ''}" style="flex:1;justify-content:center;padding:5px 8px;font-size:11px;border-color:${this.mapExploreAction === 'teleport' ? '#24354A' : '#8F6F3E'};background:${this.mapExploreAction === 'teleport' ? '#24354A' : 'transparent'}" data-action="map-explore-action" data-mode="teleport">Klik: Przenieś tutaj</button>
          <button type="button" class="stop-btn${this.mapExploreAction === 'gps' ? ' is-active' : ''}" style="flex:1;justify-content:center;padding:5px 8px;font-size:11px;border-color:${this.mapExploreAction === 'gps' ? '#24354A' : '#8F6F3E'};background:${this.mapExploreAction === 'gps' ? '#24354A' : 'transparent'}" data-action="map-explore-action" data-mode="gps">Klik: Znacznik trasy</button>
        </div>`
      : '';

    return `
      <div class="journal__spread journal__spread--map">
        <div class="map-page">
          <div class="map-frame">
            <canvas class="valley-map" data-ref="mapCanvas" aria-label="Ręcznie rysowana mapa Doliny Starego Przypławia z aktualną linią wody i przystankami szybkiej podróży"></canvas>
            <div class="map-zoom" role="group" aria-label="Powiększenie mapy">
              <button type="button" data-action="map-zoom-in" aria-label="Przybliż" title="Przybliż">+</button>
              <button type="button" data-action="map-zoom-out" aria-label="Oddal" title="Oddal">−</button>
              <button type="button" data-action="map-zoom-me" aria-label="Pokaż moją pozycję" title="Pokaż moją pozycję">◎</button>
            </div>
          </div>
          <aside class="map-side">
            <div class="map-side__water">
              <span class="hud-label">LINIA WODY · 1987</span>
              <strong>${escapeHtml(water.meter)}</strong>
              <span>${escapeHtml(water.title)}</span>
            </div>
            ${modeToggle}
            ${exploMapToggle}
            <div class="map-side__block">
              <h3>Przystanki</h3>
              <p class="map-side__hint">${interior ? `Jesteś wewnątrz: <em>${escapeHtml(interior.name)}</em>. Wyjście na zewnątrz — klawisz E. ` : ''}${this.store.exploration ? 'Kliknij dowolne miejsce na mapie, aby się tam przenieść (prawy przycisk stawia znacznik trasy). Wszystkie przystanki są aktywne.' : 'Kliknij mosiężny znacznik na mapie albo pozycję na liście. Przystanki regionów odkrytych są aktywne, gdy woda na to pozwala.'}</p>
              ${stopList}
            </div>
            <div class="map-side__legend" aria-label="Legenda mapy">
              <h4>Legenda</h4>
              <ul>
                <li><i class="lg lg--player"></i>Twoja pozycja i kierunek</li>
                <li><i class="lg lg--stop"></i>Przystanek szybkiej podróży</li>
                <li><i class="lg lg--building">⌂</i>Budynek z wnętrzem 3D</li>
                <li><i class="lg lg--poi"></i>Zbadane miejsce (POI)</li>
                <li><i class="lg lg--npc"></i>Rozmówiony mieszkaniec</li>
                <li><i class="lg lg--boat" aria-hidden="true"></i>Łódź Józefa</li>
                <li><i class="lg lg--sluice">⊓</i>Śluza (otwarta / zamknięta)</li>
                <li><i class="lg lg--water"></i>Linia brzegowa wody</li>
              </ul>
            </div>
            <p class="map-side__note">${undiscovered > 0 ? `Nieodkrytych regionów: ${undiscovered}. ` : 'Wszystkie regiony są na arkuszu. '}Woda opada tylko wtedy, gdy pamiętasz.</p>
          </aside>
        </div>
      </div>
    `;
  }

  private cacheMapCanvas(): void {
    this.mapCanvas = this.journalEl.querySelector<HTMLCanvasElement>('canvas.valley-map');
    this.mapBase = null;
    this.mapKey = '';
    this.mapHoverStop = null;
    this.mapStops = [];
    if (this.mapCanvas) this.mapCanvas.style.cursor = 'default';
  }

  private mapKeyFor(w: number, h: number, dpr: number): string {
    return this.progressKey(this.latest) + `|${w}x${h}@${dpr}|${satelliteSheetStage(this.latest.waterLevel)}`;
  }

  private buildMapBase(w: number, h: number, dpr: number): HTMLCanvasElement {
    const base = document.createElement('canvas');
    base.width = Math.max(1, Math.round(w * dpr));
    base.height = Math.max(1, Math.round(h * dpr));
    const ctx = base.getContext('2d');
    if (!ctx) return base;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const s = this.latest;
    const level = s.waterLevel;
    const compact = w < 460;
    const padL = compact ? 12 : 46;
    const padR = compact ? 12 : 42;
    const padT = compact ? 36 : 56;
    const padB = compact ? 50 : 64;
    const worldSize = WORLD_HALF_SIZE * 2;
    const scale = Math.min(
      (w - padL - padR) / worldSize,
      (h - padT - padB) / worldSize,
    );
    const drawW = worldSize * scale;
    const drawH = drawW;
    const ox = padL + (w - padL - padR - drawW) / 2;
    const oy = padT + (h - padT - padB - drawH) / 2;
    this.mapProjection = { w, h, scale, ox, oy };
    const px = (wx: number): number => ox + (wx + WORLD_HALF_SIZE) * scale;
    const py = (wz: number): number => oy + (wz + WORLD_HALF_SIZE) * scale;

    // ── Papier, kratka, winieta ───────────────────────────────────────────────
    ctx.fillStyle = COLORS.paper;
    ctx.fillRect(0, 0, w, h);
    const vignette = ctx.createRadialGradient(w * 0.5, h * 0.5, Math.min(w, h) * 0.25, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
    vignette.addColorStop(0, 'rgba(120, 98, 62, 0)');
    vignette.addColorStop(1, 'rgba(96, 74, 44, 0.2)');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, w, h);

    const grid = 22;
    ctx.lineWidth = 0.7;
    for (let x = (w % grid) / 2; x < w; x += grid) {
      ctx.strokeStyle = 'rgba(36, 53, 74, 0.085)';
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = (h % grid) / 2; y < h; y += grid) {
      ctx.strokeStyle = 'rgba(36, 53, 74, 0.085)';
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(36, 53, 74, 0.16)';
    ctx.lineWidth = 0.9;
    for (let x = (w % (grid * 4)) / 2; x < w; x += grid * 4) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = (h % (grid * 4)) / 2; y < h; y += grid * 4) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    // ── Ortofotomapa: teren, rzeźba, woda, drogi i dachy ──────────────────────
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(getSatelliteMap(level, SATELLITE_MAP_SIZE), ox, oy, drawW, drawH);
    drawSatelliteTiles(ctx, 'sheet', level, px, py, scale, [-WORLD_HALF_SIZE, -WORLD_HALF_SIZE, WORLD_HALF_SIZE, WORLD_HALF_SIZE], [s.playerX, s.playerZ], 0);
    ctx.restore();

    // ── Regiony: obrys nieodkrytych i nazwy ───────────────────────────────────
    const regionLabels: MapLabel[] = [];
    const interiorLabels: MapLabel[] = [];
    const stopLabels: MapLabel[] = [];
    const taken: LabelBox[] = compact ? [[0, 0, 170, 20]] : [[0, 0, 235, 48]];
    const boatX = px(s.boat.x);
    const boatY = py(s.boat.z);
    taken.push([boatX - 12, boatY - 12, boatX + 12, boatY + 12]);
    this.data.regions.forEach((region) => {
      const cx = px(region.center.x);
      const cy = py(region.center.z);
      const r = Math.max(8, region.radius * scale);
      const discovered = s.discoveredRegions.includes(region.id);
      if (!discovered) {
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, TAU);
        ctx.strokeStyle = 'rgba(230, 222, 200, 0.38)';
        ctx.lineWidth = 0.9;
        ctx.setLineDash([3, 4]);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      const up = Math.max(compact ? 21 : 30, r * (compact ? 0.62 : 0.72));
      const size = compact ? 12.5 : 17;
      regionLabels.push({
        text: region.name,
        font: `600 ${size}px "Cormorant Garamond", Georgia, serif`,
        color: discovered ? COLORS.ink : '#6a6050',
        halo: compact ? 3.2 : 4,
        size,
        must: true,
        spots: [1, 1.35, 0.6, -0.6, -1, 1.7, -1.35, 0.25, 2.1, -1.7].map((k) => [cx, cy - up * k, 'center']),
      });
    });

    // ── Ramka arkusza ─────────────────────────────────────────────────────────
    ctx.strokeStyle = 'rgba(43, 38, 32, 0.62)';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(ox - 9, oy - 9, drawW + 18, drawH + 18);
    ctx.strokeStyle = 'rgba(43, 38, 32, 0.24)';
    ctx.lineWidth = 0.8;
    ctx.strokeRect(ox - 13, oy - 13, drawW + 26, drawH + 26);

    // ── POI, śluzy, NPC, budynki ──────────────────────────────────────────────
    for (const poi of this.data.pois) {
      if (poi.interiorId || !s.inspectedPois.includes(poi.id)) continue;
      this.drawPoiIcon(ctx, px(poi.x), py(poi.z), poi.category);
    }

    for (const sluice of this.data.sluices) {
      if (!s.discoveredRegions.includes(sluice.region)) continue;
      const open = s.activatedSluices.includes(sluice.id);
      const x = px(sluice.x);
      const y = py(sluice.z);
      ctx.save();
      ctx.translate(x, y);
      ctx.fillStyle = hexToRgba(COLORS.paper, 0.82);
      ctx.strokeStyle = open ? COLORS.copper : COLORS.inkSoft;
      ctx.lineWidth = 1.35;
      ctx.beginPath();
      ctx.arc(0, 0, 7, 0, TAU);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-3.4, -3.2);
      ctx.lineTo(-3.4, 3.2);
      ctx.moveTo(3.4, -3.2);
      ctx.lineTo(3.4, 3.2);
      ctx.moveTo(-4.4, -3.2);
      ctx.lineTo(4.4, -3.2);
      if (!open) {
        ctx.moveTo(-3.4, 0);
        ctx.lineTo(3.4, 0);
      }
      ctx.stroke();
      ctx.restore();
    }

    for (const npc of this.data.npcs) {
      if (npc.interiorId || !s.talkedNpcs.includes(npc.id)) continue;
      const x = px(npc.x);
      const y = py(npc.z);
      ctx.save();
      ctx.fillStyle = COLORS.copper;
      ctx.strokeStyle = COLORS.paper;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(x, y, 5.5, 0, TAU);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = COLORS.paper;
      ctx.font = '600 8px "IBM Plex Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText((npc.name.match(/[A-Za-zĄĆĘŁŃÓŚŹŻąćęłńóśźż]/)?.[0] ?? '?').toUpperCase(), x, y + 0.5);
      ctx.restore();
    }

    // Znaczniki otwartych zadań pobocznych [!] i punktów zadumy [✦]
    for (const quest of this.data.sideQuests) {
      if (s.completedQuests.includes(quest.id)) continue;
      const giver = this.data.npcs.find((n) => n.id === quest.giverNpc);
      if (!giver) continue;
      const gx = giver.interiorId ? (this.interiorById.get(giver.interiorId)?.exteriorX ?? giver.x) : giver.x;
      const gz = giver.interiorId ? (this.interiorById.get(giver.interiorId)?.exteriorZ ?? giver.z) : giver.z;
      const tracked = s.trackedQuestId === quest.id;
      const x = px(gx);
      const y = py(gz);
      ctx.save();
      ctx.fillStyle = tracked ? '#c47b19' : '#9c6b1c';
      ctx.strokeStyle = COLORS.paper;
      ctx.lineWidth = tracked ? 2 : 1.3;
      ctx.beginPath();
      ctx.arc(x + 8, y - 8, tracked ? 7.5 : 6, 0, TAU);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fff9eb';
      ctx.font = '700 9px "IBM Plex Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('!', x + 8, y - 7.5);
      ctx.restore();
    }

    for (const spot of CONTEMPLATION_SPOTS) {
      if (spot.interiorId || (!this.store.exploration && spot.accessibleAtWater < s.waterLevel)) continue;
      const x = px(spot.x);
      const y = py(spot.z);
      ctx.save();
      ctx.fillStyle = 'rgba(245, 210, 139, 0.9)';
      ctx.strokeStyle = '#3b2e1e';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.arc(x, y, 4.2, 0, TAU);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    for (const interior of this.data.interiors) {
      const region = this.regionById.get(interior.region);
      const discovered = region ? s.discoveredRegions.includes(region.id) : false;
      const visited = s.visitedInteriors.includes(interior.id);
      const x = px(interior.exteriorX);
      const y = py(interior.exteriorZ);
      this.drawInteriorIcon(ctx, x, y, interior.theme, visited, discovered ? 1 : 0.42, compact ? 0.84 : 1);
      taken.push([x - 9, y - 9, x + 9, y + 9]);
      if (discovered && !compact) {
        interiorLabels.push({
          text: interior.name,
          font: '600 10px "IBM Plex Mono", monospace',
          color: COLORS.ink,
          halo: 3.2,
          size: 10,
          must: false,
          spots: [[x, y + 18, 'center'], [x + 13, y, 'left'], [x - 13, y, 'right'], [x, y - 18, 'center'], [x + 11, y + 13, 'left'], [x - 11, y + 13, 'right']],
        });
      }
    }

    // ── Przystanki szybkiej podróży ────────────────────────────────────────────
    this.mapStops = [];
    for (const { stop, active } of this.activeStopsForMap()) {
      const x = px(stop.x);
      const y = py(stop.z);
      this.mapStops.push({ stop, x, y, active });
      ctx.save();
      ctx.translate(x, y);
      ctx.strokeStyle = active ? COLORS.copper : hexToRgba(COLORS.blue, 0.55);
      ctx.fillStyle = active ? COLORS.paper : hexToRgba(COLORS.paper, 0.55);
      ctx.lineWidth = 1.7;
      if (active) {
        ctx.beginPath();
        ctx.arc(0, 0, 10.5, 0, TAU);
        ctx.strokeStyle = hexToRgba(COLORS.copper, 0.34);
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      ctx.strokeStyle = active ? COLORS.copper : hexToRgba(COLORS.blue, 0.55);
      ctx.lineWidth = 1.7;
      ctx.beginPath();
      ctx.arc(0, 0, active ? 6.2 : 5, 0, TAU);
      ctx.fill();
      ctx.stroke();
      if (active) {
        ctx.fillStyle = COLORS.copper;
        ctx.beginPath();
        ctx.arc(0, 0, 2.3, 0, TAU);
        ctx.fill();
      } else {
        ctx.strokeStyle = hexToRgba(COLORS.blue, 0.6);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(-3, 0.5);
        ctx.quadraticCurveTo(-1.8, -1.5, -0.5, 0.5);
        ctx.quadraticCurveTo(0.8, 2.3, 2, 0.5);
        ctx.stroke();
      }
      ctx.restore();
      taken.push([x - 8, y - 8, x + 8, y + 8]);
      if (active && !compact) {
        stopLabels.push({
          text: stop.name,
          font: '500 9px "IBM Plex Mono", monospace',
          color: '#7a3d23',
          halo: 3.2,
          size: 9,
          must: false,
          spots: [[x + 12, y - 10, 'left'], [x + 13, y, 'left'], [x - 13, y, 'right'], [x, y + 16, 'center'], [x, y - 16, 'center'], [x - 12, y - 10, 'right']],
        });
      }
    }
    placeMapLabels(ctx, [...regionLabels, ...interiorLabels, ...stopLabels], taken, ox, ox + drawW, h);

    // ── Kartusz, róża wiatrów, podziałka, opis wody ────────────────────────────
    ctx.fillStyle = COLORS.inkSoft;
    ctx.font = `600 ${compact ? 8 : 10}px "IBM Plex Mono", monospace`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('DOLINA STAREGO PRZYPŁAWU', compact ? 11 : 16, compact ? 15 : 19);
    if (!compact) {
      ctx.font = 'italic 600 15px "Cormorant Garamond", Georgia, serif';
      ctx.fillStyle = COLORS.ink;
      ctx.fillText('Arkusz hydrologiczny · rok 1987', 16, 37);
    }

    // Róża wiatrów
    const cr = compact ? 12 : 17;
    const compX = w - (compact ? 27 : 35);
    const compY = compact ? 25 : 36;
    ctx.save();
    ctx.translate(compX, compY);
    ctx.strokeStyle = 'rgba(43, 38, 32, 0.55)';
    ctx.fillStyle = 'rgba(43, 38, 32, 0.55)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(0, 0, cr, 0, TAU);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, -(cr + 8));
    ctx.lineTo(cr * 0.25, 0);
    ctx.lineTo(0, -3.2);
    ctx.lineTo(-cr * 0.25, 0);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(0, cr + 7);
    ctx.lineTo(cr * 0.18, 0);
    ctx.lineTo(-cr * 0.18, 0);
    ctx.closePath();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-(cr + 7), 0);
    ctx.lineTo(cr + 7, 0);
    ctx.moveTo(0, -cr);
    ctx.lineTo(0, cr);
    ctx.stroke();
    ctx.font = `600 ${compact ? 7.5 : 9}px "IBM Plex Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', 0, -(cr + 10));
    ctx.restore();

    // Podziałka
    const scaleBarW = 100 * scale;
    const barX = w - scaleBarW - (compact ? 12 : 18);
    const barY = h - (compact ? 15 : 17);
    ctx.strokeStyle = 'rgba(43, 38, 32, 0.7)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(barX, barY - 4);
    ctx.lineTo(barX, barY);
    ctx.lineTo(barX + scaleBarW, barY);
    ctx.lineTo(barX + scaleBarW, barY - 4);
    ctx.moveTo(barX + scaleBarW / 2, barY);
    ctx.lineTo(barX + scaleBarW / 2, barY - 3);
    ctx.stroke();
    ctx.fillStyle = COLORS.inkSoft;
    ctx.font = `500 ${compact ? 7.5 : 8.5}px "IBM Plex Mono", monospace`;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('0 — 100 m', barX + scaleBarW, barY - 6);

    // Opis linii wody
    const water = WATER_LABELS[level] ?? WATER_LABELS[3];
    ctx.textAlign = 'left';
    ctx.fillStyle = COLORS.blue;
    ctx.font = `600 ${compact ? 8.5 : 10}px "IBM Plex Mono", monospace`;
    ctx.fillText(
      compact
        ? `LINIA WODY · ${water.meter}`
        : `LINIA WODY · ${water.meter} · ${water.title.toUpperCase()}`,
      compact ? 11 : 16,
      h - (compact ? 15 : 17),
    );
    if (!compact) {
      ctx.fillStyle = COLORS.inkSoft;
      ctx.font = 'italic 500 13px "Cormorant Garamond", Georgia, serif';
      ctx.fillText(level === 0 ? 'dno suche — rzeka odeszła' : 'zasięg wody według pomiaru sonarem', 16, h - 34);

      // Koordynaty narożne arkusza
      ctx.fillStyle = 'rgba(43, 38, 32, 0.45)';
      ctx.font = '500 8px "IBM Plex Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('← 2,8 km →', ox + drawW / 2, oy - 15);
      ctx.save();
      ctx.translate(ox - 23, oy + drawH / 2);
      ctx.rotate(-Math.PI / 2);
      ctx.fillText('← 2,8 km →', 0, 0);
      ctx.restore();
    }

    return base;
  }

  private drawPoiIcon(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    category: PoiDef['category'],
  ): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = hexToRgba(COLORS.paper, 0.86);
    ctx.strokeStyle = COLORS.inkSoft;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(0, 0, 5, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    switch (category) {
      case 'shrine':
        ctx.moveTo(0, -3.2);
        ctx.lineTo(0, 3.2);
        ctx.moveTo(-2, -1);
        ctx.lineTo(2, -1);
        break;
      case 'ruin':
        ctx.moveTo(-2.6, 2.4);
        ctx.lineTo(-2.6, -1.2);
        ctx.lineTo(-0.8, -2.6);
        ctx.lineTo(0.8, -2.4);
        ctx.moveTo(1.2, -0.6);
        ctx.lineTo(2.6, -2.2);
        ctx.lineTo(2.6, 2.4);
        break;
      case 'sign':
        ctx.moveTo(0, 3);
        ctx.lineTo(0, -3);
        ctx.moveTo(-2.6, -2.2);
        ctx.lineTo(2.6, -2.2);
        ctx.lineTo(1.6, -0.8);
        ctx.lineTo(2.6, -0.8);
        break;
      case 'shortcut':
        ctx.moveTo(-2.6, 2);
        ctx.lineTo(0, -2.4);
        ctx.lineTo(2.6, 2);
        ctx.moveTo(-1.2, 2);
        ctx.lineTo(0, 0.2);
        ctx.lineTo(1.2, 2);
        break;
      case 'memory':
      default:
        ctx.moveTo(0, -2.8);
        ctx.lineTo(0, 2.8);
        ctx.moveTo(-2.4, 0);
        ctx.lineTo(2.4, 0);
        ctx.moveTo(-1.7, -1.7);
        ctx.lineTo(1.7, 1.7);
        ctx.moveTo(1.7, -1.7);
        ctx.lineTo(-1.7, 1.7);
        break;
    }
    ctx.strokeStyle = COLORS.blue;
    ctx.lineWidth = 1.05;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.restore();
  }

  private drawInteriorIcon(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    theme: InteriorDef['theme'],
    visited: boolean,
    alpha: number,
    scaleFactor = 1,
  ): void {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    ctx.scale(scaleFactor, scaleFactor);
    ctx.fillStyle = visited ? COLORS.ink : COLORS.paper;
    ctx.strokeStyle = COLORS.ink;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, 10.5, 0, TAU);
    ctx.fill();
    ctx.stroke();

    const glyph = visited ? COLORS.paper : COLORS.ink;
    ctx.strokeStyle = glyph;
    ctx.fillStyle = glyph;
    ctx.lineWidth = 1.25;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    switch (theme) {
      case 'underground_city':
        // „M” metra
        ctx.moveTo(-4.6, 4.2);
        ctx.lineTo(-4.6, -4.2);
        ctx.lineTo(0, 1.2);
        ctx.lineTo(4.6, -4.2);
        ctx.lineTo(4.6, 4.2);
        break;
      case 'house':
        ctx.moveTo(-5, -0.5);
        ctx.lineTo(0, -5);
        ctx.lineTo(5, -0.5);
        ctx.moveTo(-3.6, -1);
        ctx.lineTo(-3.6, 4.4);
        ctx.lineTo(3.6, 4.4);
        ctx.lineTo(3.6, -1);
        ctx.moveTo(-0.8, 4.4);
        ctx.lineTo(-0.8, 1.4);
        ctx.lineTo(0.8, 1.4);
        ctx.lineTo(0.8, 4.4);
        break;
      case 'church':
        ctx.moveTo(-5, 3.8);
        ctx.lineTo(-5, -1.5);
        ctx.lineTo(0, -5);
        ctx.lineTo(5, -1.5);
        ctx.lineTo(5, 3.8);
        ctx.closePath();
        ctx.moveTo(0, -5);
        ctx.lineTo(0, -8);
        ctx.moveTo(-1.8, -6.5);
        ctx.lineTo(1.8, -6.5);
        break;
      case 'cinema':
        ctx.rect(-5, -3.2, 10, 6.6);
        ctx.moveTo(-3.2, 0);
        ctx.lineTo(-0.8, -1.5);
        ctx.lineTo(-0.8, 1.5);
        ctx.closePath();
        ctx.moveTo(0.6, -1.2);
        ctx.lineTo(3.4, -2.4);
        ctx.moveTo(0.6, 1.2);
        ctx.lineTo(3.4, 2.4);
        break;
      case 'prison':
        ctx.rect(-4.6, -4.6, 9.2, 9.2);
        ctx.moveTo(-2.2, -4.6);
        ctx.lineTo(-2.2, 4.6);
        ctx.moveTo(0, -4.6);
        ctx.lineTo(0, 4.6);
        ctx.moveTo(2.2, -4.6);
        ctx.lineTo(2.2, 4.6);
        break;
      case 'police':
        ctx.moveTo(0, -5);
        ctx.lineTo(4.2, -3.4);
        ctx.lineTo(4.2, 0.4);
        ctx.quadraticCurveTo(3.8, 3.4, 0, 5);
        ctx.quadraticCurveTo(-3.8, 3.4, -4.2, 0.4);
        ctx.lineTo(-4.2, -3.4);
        ctx.closePath();
        ctx.moveTo(0, -2);
        ctx.lineTo(0, 2.2);
        ctx.moveTo(-2, -0.2);
        ctx.lineTo(2, -0.2);
        break;
      case 'lighthouse':
        ctx.moveTo(-2.6, 4.8);
        ctx.lineTo(-1.6, -1.8);
        ctx.lineTo(1.6, -1.8);
        ctx.lineTo(2.6, 4.8);
        ctx.closePath();
        ctx.moveTo(-2.8, -1.8);
        ctx.lineTo(2.8, -1.8);
        ctx.moveTo(-1.2, -1.8);
        ctx.lineTo(-1.2, -4.2);
        ctx.lineTo(1.2, -4.2);
        ctx.lineTo(1.2, -1.8);
        ctx.moveTo(-5.4, -3.2);
        ctx.lineTo(-3, -2.7);
        ctx.moveTo(5.4, -3.2);
        ctx.lineTo(3, -2.7);
        break;
      case 'sunken_church':
        ctx.moveTo(-4.4, 0.6);
        ctx.lineTo(-4.4, -2);
        ctx.lineTo(0, -5);
        ctx.lineTo(4.4, -2);
        ctx.lineTo(4.4, 0.6);
        ctx.moveTo(0, -5);
        ctx.lineTo(0, -7.2);
        ctx.moveTo(-1.5, -6.2);
        ctx.lineTo(1.5, -6.2);
        ctx.moveTo(-5, 3.4);
        ctx.quadraticCurveTo(-3.6, 1.8, -2.2, 3.4);
        ctx.quadraticCurveTo(-1.1, 4.7, 0, 3.4);
        ctx.quadraticCurveTo(1.1, 2.1, 2.2, 3.4);
        ctx.quadraticCurveTo(3.6, 4.9, 5, 3.4);
        break;
      case 'pharmacy':
        ctx.moveTo(-1.6, -4.8);
        ctx.lineTo(1.6, -4.8);
        ctx.lineTo(1.6, -1.6);
        ctx.lineTo(4.8, -1.6);
        ctx.lineTo(4.8, 1.6);
        ctx.lineTo(1.6, 1.6);
        ctx.lineTo(1.6, 4.8);
        ctx.lineTo(-1.6, 4.8);
        ctx.lineTo(-1.6, 1.6);
        ctx.lineTo(-4.8, 1.6);
        ctx.lineTo(-4.8, -1.6);
        ctx.lineTo(-1.6, -1.6);
        ctx.closePath();
        break;
      case 'salt_mine':
        ctx.moveTo(-4.2, -3.4);
        ctx.quadraticCurveTo(0, -5.6, 4.2, -3.4);
        ctx.moveTo(0, -4.4);
        ctx.lineTo(0, 4.8);
        ctx.moveTo(-3.2, 1.8);
        ctx.lineTo(-1.6, -0.4);
        ctx.lineTo(0, 1.4);
        ctx.lineTo(1.6, -0.4);
        ctx.lineTo(3.2, 1.8);
        ctx.closePath();
        break;
      case 'mail_wagon':
        // Wagon pocztowy z kopertą
        ctx.rect(-5.2, -3.6, 10.4, 6.2);
        ctx.moveTo(-5.2, -3.6);
        ctx.lineTo(0, 0.2);
        ctx.lineTo(5.2, -3.6);
        ctx.moveTo(-3.2, 2.6);
        ctx.lineTo(-3.2, 4.2);
        ctx.moveTo(3.2, 2.6);
        ctx.lineTo(3.2, 4.2);
        ctx.moveTo(-4.8, 4.2);
        ctx.lineTo(4.8, 4.2);
        break;
      case 'cathedral_crypt':
        // Gotycki łuk z krzyżem
        ctx.moveTo(-4.2, 4.6);
        ctx.lineTo(-4.2, -0.4);
        ctx.quadraticCurveTo(-4.2, -3.6, 0, -5.2);
        ctx.quadraticCurveTo(4.2, -3.6, 4.2, -0.4);
        ctx.lineTo(4.2, 4.6);
        ctx.closePath();
        ctx.moveTo(0, -2.4);
        ctx.lineTo(0, 3.2);
        ctx.moveTo(-2, -0.2);
        ctx.lineTo(2, -0.2);
        break;
      case 'bunker_archive':
        // Antena / taśma szpulowa
        ctx.arc(-2.4, 1.4, 2.2, 0, TAU);
        ctx.moveTo(4.6, 1.4);
        ctx.arc(2.4, 1.4, 2.2, 0, TAU);
        ctx.moveTo(-2.4, -0.8);
        ctx.lineTo(2.4, -0.8);
        ctx.moveTo(0, -0.8);
        ctx.lineTo(0, -5.2);
        ctx.moveTo(-2.8, -3.8);
        ctx.lineTo(0, -5.2);
        ctx.lineTo(2.8, -3.8);
        break;
      case 'town_hall':
        // Kolumnada ratusza z frontonem
        ctx.moveTo(-5.2, -1.6);
        ctx.lineTo(0, -5.0);
        ctx.lineTo(5.2, -1.6);
        ctx.closePath();
        for (const cx of [-3.6, -1.2, 1.2, 3.6]) {
          ctx.moveTo(cx, -1.6);
          ctx.lineTo(cx, 3.6);
        }
        ctx.moveTo(-5.0, 3.6);
        ctx.lineTo(5.0, 3.6);
        ctx.moveTo(-5.4, 4.8);
        ctx.lineTo(5.4, 4.8);
        break;
      case 'sanatorium':
        // Krzyż medyczny w okręgu
        ctx.arc(0, 0, 5.0, 0, TAU);
        ctx.moveTo(-2.8, 0);
        ctx.lineTo(2.8, 0);
        ctx.moveTo(0, -2.8);
        ctx.lineTo(0, 2.8);
        break;
      case 'power_plant':
        // Turbina / błyskawica hydroelektrowni
        ctx.arc(0, 0, 4.8, 0, TAU);
        ctx.moveTo(0.8, -3.6);
        ctx.lineTo(-2.0, 0.4);
        ctx.lineTo(0.6, 0.4);
        ctx.lineTo(-0.8, 3.6);
        break;
      case 'radar_ops':
        // Czasza radaru i fale
        ctx.arc(0, 1.2, 3.8, Math.PI * 1.12, Math.PI * 1.88);
        ctx.moveTo(0, 1.2);
        ctx.lineTo(0, 4.8);
        ctx.moveTo(-2.6, 4.8);
        ctx.lineTo(2.6, 4.8);
        ctx.moveTo(0, -1.8);
        ctx.lineTo(2.8, -4.6);
        break;
      case 'station':
      default:
        ctx.moveTo(-5.5, -2);
        ctx.lineTo(0, -5);
        ctx.lineTo(5.5, -2);
        ctx.moveTo(-4, -2);
        ctx.lineTo(-4, 2);
        ctx.lineTo(4, 2);
        ctx.lineTo(4, -2);
        ctx.moveTo(-3, 4.6);
        ctx.lineTo(3, 4.6);
        ctx.moveTo(-2, 2.6);
        ctx.lineTo(-3.2, 4.6);
        ctx.moveTo(2, 2.6);
        ctx.lineTo(3.2, 4.6);
        break;
    }
    ctx.stroke();
    ctx.restore();
  }

  /** Ręcznie rysowana łódź Józefa na mapie (parked or on water). */
  private drawBoatIcon(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    yaw: number,
    alpha = 1,
  ): void {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    ctx.fillStyle = 'rgba(230, 222, 200, 0.88)';
    ctx.beginPath();
    ctx.arc(0, 0, 10.5, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(156, 78, 46, 0.42)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.rotate(-yaw);
    ctx.fillStyle = '#9c4e2e';
    ctx.strokeStyle = '#2b2620';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, -6.8);
    ctx.quadraticCurveTo(4.8, -0.8, 3.2, 5.2);
    ctx.quadraticCurveTo(0, 3.4, -3.2, 5.2);
    ctx.quadraticCurveTo(-4.8, -0.8, 0, -6.8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, -5.6);
    ctx.lineTo(0, 2.8);
    ctx.stroke();
    ctx.fillStyle = '#e6dec8';
    ctx.beginPath();
    ctx.moveTo(0.8, -5);
    ctx.lineTo(4.2, -1.1);
    ctx.lineTo(0.8, -1.1);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  private cacheMapDims(): { w: number; h: number; dpr: number } | null {
    const canvas = this.mapCanvas;
    if (!canvas) return null;
    const w = Math.round(canvas.clientWidth);
    const h = Math.round(canvas.clientHeight);
    if (w < 20 || h < 20) return null;
    const dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
    return { w, h, dpr };
  }

  private drawMapScene(time: number): void {
    const canvas = this.mapCanvas;
    if (!canvas) return;
    const dims = this.cacheMapDims();
    if (!dims) return;
    const { w, h, dpr } = dims;
    const pw = Math.round(w * dpr);
    const ph = Math.round(h * dpr);
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const interior = this.latest.currentInterior
      ? this.interiorById.get(this.latest.currentInterior)
      : undefined;
    if (interior && !this.mapShowValleyInInterior) {
      this.mapStops = [];
      this.mapHoverStop = null;
      this.drawInteriorFloorplan(ctx, w, h, dpr, time, interior);
      return;
    }

    if (this.mapWorldScope === 'province') {
      this.drawProvinceMap(ctx, w, h, dpr, time);
      return;
    }

    // ostre kafle arkusza dolicza się po kawałku, dopóki mapa jest otwarta
    const flat = (v: number): number => v;
    drawSatelliteTiles(null, 'sheet', this.latest.waterLevel, flat, flat, 1, [-WORLD_HALF_SIZE, -WORLD_HALF_SIZE, WORLD_HALF_SIZE, WORLD_HALF_SIZE], [this.latest.playerX, this.latest.playerZ], 7);
    const key = this.mapKeyFor(w, h, dpr);
    if (!this.mapBase || this.mapKey !== key) {
      this.mapBase = this.buildMapBase(w, h, dpr);
      this.mapKey = key;
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, pw, ph);
    ctx.drawImage(this.mapBase, 0, 0);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const s = this.latest;
    const proj = this.mapProjection;
    const px = (wx: number): number => proj.ox + (wx + WORLD_HALF_SIZE) * proj.scale;
    const py = (wz: number): number => proj.oy + (wz + WORLD_HALF_SIZE) * proj.scale;

    // Parked boat of Józef — live icon (not baked into the cached base map).
    const boat = s.boat;
    if (!boat.boarded) {
      const bx = px(boat.x);
      const by = py(boat.z);
      this.drawBoatIcon(ctx, bx, by, boat.yaw, 1);
      const farFromPlayer =
        s.currentInterior !== null ||
        Math.hypot(s.playerX - boat.x, s.playerZ - boat.z) * proj.scale > 16;
      // Przy macierzystym pomoście jest już gęsto od nazw; łódź objaśnia tam legenda.
      const awayFromHome = Math.hypot(boat.x - 22, boat.z + 264) > 180;
      if (w >= 560 && farFromPlayer && awayFromHome) {
        drawHaloText(
          ctx,
          'Łódź Józefa',
          bx + 12,
          by + 1,
          '500 9px "IBM Plex Mono", monospace',
          '#7a3d23',
          'left',
          3.2,
        );
      }
    }

    // Cel kursu TAXI — żółto-czarny znacznik.
    const fare = s.taxi?.activeFare;
    if (fare) {
      const tx = px(fare.destX);
      const ty = py(fare.destZ);
      ctx.save();
      for (let i = 0; i < 12; i++) {
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.arc(tx, ty, 10, (i / 12) * TAU, ((i + 1) / 12) * TAU);
        ctx.closePath();
        ctx.fillStyle = i % 2 === 0 ? '#f2bd1f' : '#141311';
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(tx, ty, 4, 0, TAU);
      ctx.fillStyle = '#f2bd1f';
      ctx.fill();
      ctx.restore();
      drawHaloText(ctx, `TAXI: ${fare.destinationName}`, tx + 13, ty + 1, '600 9px "IBM Plex Mono", monospace', '#3a2c08', 'left', 3.2);
    }

    // Cel zlecenia kurierskiego — błękitny znacznik.
    const courier = s.taxi?.courier;
    if (courier) {
      const cx = px(courier.destX);
      const cy = py(courier.destZ);
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, 8, 0, TAU);
      ctx.fillStyle = '#38bdf8';
      ctx.fill();
      ctx.strokeStyle = '#0f2533';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
      drawHaloText(ctx, `KURIER: ${courier.destinationName}`, cx + 11, cy + 1, '600 9px "IBM Plex Mono", monospace', '#0e3447', 'left', 3.2);
    }

    // Ręczny punkt GPS postawiony kliknięciem na mapie.
    const wp = s.taxi?.gpsWaypoint;
    if (wp) {
      const wx = px(wp.x);
      const wy = py(wp.z);
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(wx, wy + 2);
      ctx.lineTo(wx - 7, wy - 10);
      ctx.lineTo(wx + 7, wy - 10);
      ctx.closePath();
      ctx.fillStyle = '#ffb830';
      ctx.fill();
      ctx.strokeStyle = '#2d1c05';
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(wx, wy - 10, 5, 0, TAU);
      ctx.fillStyle = '#fff3cf';
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      drawHaloText(ctx, wp.label ?? 'Cel', wx + 11, wy - 6, '700 9px "IBM Plex Mono", monospace', '#472a05', 'left', 3.2);
    }

    // Fale sonaru i strzałka gracza (poza wnętrzem).
    if (s.currentInterior === null) {
      const gx = px(s.playerX);
      const gy = py(s.playerZ);
      const t = time / 1000;
      ctx.save();
      ctx.beginPath();
      ctx.rect(
        proj.ox - 8,
        proj.oy - 8,
        WORLD_HALF_SIZE * 2 * proj.scale + 16,
        WORLD_HALF_SIZE * 2 * proj.scale + 16,
      );
      ctx.clip();
      for (let k = 0; k < 2; k++) {
        const phase = ((t * 0.42 + k * 0.5) % 1 + 1) % 1;
        const radius = 8 + phase * 64;
        const alpha = (1 - phase) * (0.36 + s.sonar.strength * 0.22);
        ctx.strokeStyle = hexToRgba(COLORS.blue, alpha);
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(gx, gy, radius, 0, TAU);
        ctx.stroke();
      }
      ctx.restore();

      const heading = this.store.getPlayerHeading();
      ctx.save();
      ctx.translate(gx, gy);
      ctx.rotate(Math.PI - heading);
      // Halo pod strzałką, żeby była czytelna na wodzie i kreskowaniu.
      ctx.fillStyle = hexToRgba(COLORS.paper, 0.82);
      ctx.beginPath();
      ctx.arc(0, 0, 9, 0, TAU);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(0, -12);
      ctx.lineTo(7.2, 8);
      ctx.lineTo(0, 4.2);
      ctx.lineTo(-7.2, 8);
      ctx.closePath();
      ctx.fillStyle = COLORS.copper;
      ctx.strokeStyle = COLORS.ink;
      ctx.lineWidth = 1.3;
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Podświetlenie przystanku pod kursorem + etykieta.
    if (this.mapHoverStop) {
      const hit = this.mapStops.find((m) => m.stop.id === this.mapHoverStop);
      if (hit) {
        ctx.save();
        ctx.strokeStyle = hit.active ? hexToRgba(COLORS.copper, 0.85) : hexToRgba(COLORS.blue, 0.6);
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(hit.x, hit.y, hit.active ? 13.5 : 10, 0, TAU);
        ctx.stroke();
        ctx.restore();

        const text = hit.active
          ? `Szybka podróż: ${hit.stop.name}`
          : `Zatopione: ${hit.stop.name}`;
        ctx.font = '500 10px "IBM Plex Mono", monospace';
        const tw = ctx.measureText(text).width + 16;
        const bh = 22;
        let bx = clamp(hit.x - tw / 2, 8, Math.max(8, w - tw - 8));
        let by = hit.y - 34;
        if (by < 8) by = hit.y + 16;
        ctx.save();
        roundRectPath(ctx, bx, by, tw, bh, 3);
        ctx.fillStyle = 'rgba(37, 32, 26, 0.93)';
        ctx.fill();
        ctx.strokeStyle = hexToRgba(COLORS.brass, 0.9);
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = COLORS.paper;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, bx + 8, by + bh / 2 + 0.5);
        ctx.restore();
      }
    }
  }

  /** Skala, przy której całe województwo mieści się w arkuszu. */
  private provinceFit(w: number, h: number): { scale: number; x: number; y: number; w: number; h: number } {
    const x = IS_MOBILE ? 0 : 24;
    const y = IS_MOBILE ? 0 : 52;
    const fw = w - x * 2;
    const fh = h - y - (IS_MOBILE ? 18 : 24);
    return { scale: Math.min(fw, fh) / (CAPITAL_WORLD_HALF * 2), x, y, w: fw, h: fh };
  }

  /** Zbliża lub oddala mapę, trzymając w miejscu punkt pod kursorem. Najdalej: całe województwo. */
  private zoomMap(factor: number, clientX?: number, clientY?: number): void {
    const canvas = this.mapCanvas;
    const proj = this.mapProjection;
    if (this.codexTab !== 'map' || this.isFloorplanActive() || !canvas || proj.scale <= 0) return;
    const rect = canvas.getBoundingClientRect();
    const fit = this.provinceFit(rect.width, rect.height);
    const mx = clientX === undefined ? fit.x + fit.w / 2 : clientX - rect.left;
    const my = clientY === undefined ? fit.y + fit.h / 2 : clientY - rect.top;
    const half = this.mapWorldScope === 'province' ? CAPITAL_WORLD_HALF : WORLD_HALF_SIZE;
    const wx = (mx - proj.ox) / proj.scale - half;
    const wz = (my - proj.oy) / proj.scale - half;
    const scale = clamp(proj.scale * factor, fit.scale, 3);
    const wasValley = this.mapWorldScope === 'valley';
    this.mapWorldScope = 'province';
    this.mapView =
      scale <= fit.scale * 1.02
        ? null
        : { scale, cx: wx - (mx - fit.x - fit.w / 2) / scale, cz: wz - (my - fit.y - fit.h / 2) / scale };
    // od razu, bo w jednej klatce może przyjść kilka zdarzeń kółka
    const now = this.mapView ?? { scale: fit.scale, cx: 0, cz: 0 };
    this.mapProjection = {
      w: rect.width,
      h: rect.height,
      scale: now.scale,
      ox: fit.x + fit.w / 2 - (now.cx + CAPITAL_WORLD_HALF) * now.scale,
      oy: fit.y + fit.h / 2 - (now.cz + CAPITAL_WORLD_HALF) * now.scale,
    };
    this.mapHoverStop = null;
    if (wasValley) {
      for (const btn of this.journalEl.querySelectorAll<HTMLElement>('[data-action^="map-scope-"]'))
        btn.classList.toggle('is-active', btn.dataset.action === 'map-scope-province');
    }
  }

  private drawProvinceMap(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    dpr: number,
    time: number,
  ): void {
    const s = this.latest;
    const H = CAPITAL_WORLD_HALF;
    const V = WORLD_HALF_SIZE;
    const fit = this.provinceFit(w, h);
    const zoomed = this.mapView;
    const scale = zoomed?.scale ?? fit.scale;
    // widok nie wyjeżdża poza świat
    const limX = Math.max(0, H - fit.w / 2 / scale);
    const limZ = Math.max(0, H - fit.h / 2 / scale);
    const cx = zoomed ? (zoomed.cx = clamp(zoomed.cx, -limX, limX)) : 0;
    const cz = zoomed ? (zoomed.cz = clamp(zoomed.cz, -limZ, limZ)) : 0;
    const ox = fit.x + fit.w / 2 - (cx + H) * scale;
    const oy = fit.y + fit.h / 2 - (cz + H) * scale;
    this.mapProjection = { w, h, ox, oy, scale };
    const px = (wx: number): number => ox + (wx + H) * scale;
    const py = (wz: number): number => oy + (wz + H) * scale;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#ddd4bc';
    ctx.fillRect(0, 0, w, h);

    // okno mapy: cały arkusz, ale nie dalej niż granice województwa
    const x0 = Math.max(fit.x, px(-H));
    const y0 = Math.max(fit.y, py(-H));
    const x1 = Math.min(fit.x + fit.w, px(H));
    const y1 = Math.min(fit.y + fit.h, py(H));
    const inside = (x: number, y: number, pad = 0): boolean => x >= x0 - pad && x <= x1 + pad && y >= y0 - pad && y <= y1 + pad;
    const view = [(x0 - ox) / scale - H, (y0 - oy) / scale - H, (x1 - ox) / scale - H, (y1 - oy) / scale - H] as const;

    ctx.save();
    ctx.beginPath();
    ctx.rect(x0, y0, x1 - x0, y1 - y0);
    ctx.clip();
    drawProvince(ctx, px, py, scale, view);

    // dolina: ta sama ortofotomapa co na jej arkuszu, z bliska ostre kafle
    if (view[0] < V && view[2] > -V && view[1] < V && view[3] > -V) {
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(getSatelliteMap(s.waterLevel, SATELLITE_MAP_SIZE), px(-V), py(-V), V * 2 * scale, V * 2 * scale);
      if (scale > 0.2) drawSatelliteTiles(ctx, 'sheet', s.waterLevel, px, py, scale, view, [clamp(cx, -V, V), clamp(cz, -V, V)], 7);
    }

    // trasa nawigacji: przejechany kawałek znika
    if (navRoute.active) {
      const p = { x: 0, z: 0, tx: 0, tz: 0 };
      ctx.beginPath();
      if (navRoute.ahead(0, p)) ctx.moveTo(px(p.x), py(p.z));
      for (let i = navRoute.seg; i < navRoute.xs.length; i++) ctx.lineTo(px(navRoute.xs[i]), py(navRoute.zs[i]));
      ctx.lineCap = ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(255,246,222,.95)';
      ctx.lineWidth = 6.5;
      ctx.stroke();
      ctx.strokeStyle = '#d6452c';
      ctx.lineWidth = 3.8;
      ctx.stroke();
    }

    // Napisy: ważniejsze pierwsze, kolejne ustępują miejsca.
    const taken: Array<[number, number, number, number]> = [];
    const label = (text: string, x: number, y: number, font: string, color: string, align: CanvasTextAlign = 'center'): void => {
      ctx.font = font;
      const tw = ctx.measureText(text).width;
      const size = Number(/(\d+(?:\.\d+)?)px/.exec(font)?.[1] ?? 10);
      const lx = align === 'center' ? x - tw / 2 : align === 'right' ? x - tw : x;
      if (lx + tw < x0 || lx > x1 || y < y0 || y - size > y1) return;
      if (taken.some((t) => lx < t[2] && lx + tw > t[0] && y - size < t[3] && y + 3 > t[1])) return;
      taken.push([lx - 4, y - size - 1, lx + tw + 4, y + 4]);
      drawHaloText(ctx, text, x, y, font, color, align, 3);
    };
    const big = IS_MOBILE ? 1.2 : 1;
    const mono = (px_: number): string => `700 ${px_ * big}px "IBM Plex Mono", monospace`;
    const serif = (px_: number): string => `italic 600 ${px_ * big}px "Cormorant Garamond", serif`;
    label('Morze Słone', px(-12900), py(SEA_MAP.seaLabel.z), serif(24), '#24475c');

    // ── znaczniki ──
    this.mapStops = [];
    const dot = (x: number, y: number, r: number, fill: string): void => {
      ctx.fillStyle = fill;
      ctx.strokeStyle = '#efe6d2';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.fill();
      ctx.stroke();
    };
    const spots = CAPITAL_SERVICE_SPOTS.filter((sp) => inside(px(sp.x), py(sp.z)) && (scale > 0.06 || (sp.kind !== 'cpn' && (sp.kind !== 'shop' || sp.id.startsWith('shop_gs_')))));
    for (const sp of spots) {
      ctx.fillStyle = sp.kind === 'garage_find' ? '#b83728' : sp.kind === 'cpn' ? '#c9741c' : '#24354a';
      ctx.fillRect(px(sp.x) - 3.5, py(sp.z) - 3.5, 7, 7);
    }
    const buildings = scale > 0.22 ? this.data.interiors.filter((d) => inside(px(d.exteriorX), py(d.exteriorZ))) : [];
    for (const d of buildings) {
      ctx.fillStyle = '#efe6d2';
      ctx.strokeStyle = '#24354a';
      ctx.lineWidth = 1.6;
      ctx.fillRect(px(d.exteriorX) - 4.5, py(d.exteriorZ) - 4.5, 9, 9);
      ctx.strokeRect(px(d.exteriorX) - 4.5, py(d.exteriorZ) - 4.5, 9, 9);
    }
    const stops = FAST_TRAVEL_STOPS.filter((stop) => inside(px(stop.x), py(stop.z)));
    for (const stop of stops) {
      const active = this.store.exploration || (s.discoveredRegions.includes(stop.region) && stop.accessibleAtWater >= s.waterLevel);
      this.mapStops.push({ stop, x: px(stop.x), y: py(stop.z), active });
      dot(px(stop.x), py(stop.z), active ? 5.4 : 3.6, active ? '#b83c24' : '#7b7466');
    }

    // cel fabularny, trasa, kursy
    const goal = this.objective?.target;
    const pins: Array<[number, number, string, string]> = [];
    if (goal && !this.store.exploration) pins.push([goal.world.x, goal.world.z, '#d9971f', `CEL: ${goal.label}`]);
    const wp = s.taxi?.gpsWaypoint;
    if (wp) pins.push([wp.x, wp.z, '#ffb830', wp.label ?? 'Znacznik trasy']);
    const fare = s.taxi?.activeFare;
    if (fare) pins.push([fare.destX, fare.destZ, '#f2bd1f', `TAXI: ${fare.destinationName}`]);
    const courier = s.taxi?.courier;
    if (courier) pins.push([courier.destX, courier.destZ, '#38bdf8', `KURIER: ${courier.destinationName}`]);
    for (const [wx, wz, color, text] of pins) {
      const x = px(wx);
      const y = py(wz);
      if (!inside(x, y)) continue;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - 7, y - 13);
      ctx.arc(x, y - 15, 7.4, Math.PI * 0.92, Math.PI * 0.08);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
      ctx.strokeStyle = '#2d1c05';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      label(text, x + 12, y - 11, mono(10.5), '#472a05', 'left');
    }

    // gracz: kierunek i pierścień
    const gx = px(s.playerX);
    const gy = py(s.playerZ);
    ctx.strokeStyle = 'rgba(196, 59, 43, .8)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(gx, gy, 14 + Math.sin(time * 0.005) * 2.5, 0, TAU);
    ctx.stroke();
    ctx.save();
    ctx.translate(gx, gy);
    ctx.rotate(Math.PI - this.store.getPlayerHeading());
    ctx.beginPath();
    ctx.moveTo(0, -11);
    ctx.lineTo(7, 8);
    ctx.lineTo(0, 4);
    ctx.lineTo(-7, 8);
    ctx.closePath();
    ctx.fillStyle = '#c43b2b';
    ctx.strokeStyle = '#fbf3df';
    ctx.lineWidth = 1.6;
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    taken.push([gx - 12, gy - 12, gx + 12, gy + 12]);

    // ── nazwy, coraz gęściej w miarę zbliżania ──
    if (scale < 0.12) {
      label('SOLNOGRÓD', px(6500), py(-5300), '700 22px "Cormorant Garamond", serif', '#1e2833');
      label('DOLINA STAREGO PRZYPŁAWU', px(-1550), py(100), mono(10), '#24354a', 'right');
      label('GÓRA SOLNA (1015 m)', px(-2300), py(MOUNTAIN_SUMMIT.z), mono(10), '#5a3a1e', 'right');
      label('OSADA SZYB-7 · KOPALNIA S-47', px(300), py(-3300), mono(10), '#7a3d23');
      label('POLA ROLNE „ZŁOTY KŁOS”', px(5200), py(7800), mono(11.5), '#4e4218');
    }
    for (const p of [...MASSIF_PEAKS].sort((a, b) => b.h - a.h)) if (scale > 0.045 || p.h >= 2000) label(`${p.name} (${p.h} m)`, px(p.x), py(p.z) - 11, mono(p.h >= 2000 ? 10.5 : 9.5), '#3a2c22');
    for (const l of MASSIF_LAKES) if (scale > 0.045) label(l.name, px(l.x), py(l.z) + 16, serif(12), '#1f3c4c');
    if (scale > 0.09) for (const p of MASSIF_PLACES) label(p.name, px(p.x) + 8, py(p.z) + 4, mono(9.5), '#7a2413', 'left');
    if (scale > 0.045) {
      for (const a of CITY_AREAS) {
        const n = a.poly.length;
        label(a.name, px(a.poly.reduce((q, v) => q + v[0], 0) / n), py(a.poly.reduce((q, v) => q + v[1], 0) / n), '700 13px "Cormorant Garamond", serif', '#3a3228');
      }
      const m = CITY_RIVER.pts[Math.floor(CITY_RIVER.pts.length * 0.8)];
      label(CITY_RIVER.name, px(m[0]), py(m[1]) + 13, serif(12), '#24506b');
    }
    if (scale > 0.13) for (const r of this.data.regions) if (Math.abs(r.center.x) < V && Math.abs(r.center.z) < V) label(r.name, px(r.center.x), py(r.center.z) - 14, '700 14px "Cormorant Garamond", serif', '#24354a');
    if (scale > 0.1) for (const stop of stops) label(stop.name, px(stop.x) + 10, py(stop.z) + 4, mono(9.5), '#7a2413', 'left');
    if (scale > 0.22) for (const d of buildings) label(d.name, px(d.exteriorX) + 9, py(d.exteriorZ) + 4, mono(9.5), '#24354a', 'left');
    if (scale > 0.1) for (const sp of spots) label(sp.name, px(sp.x) + 8, py(sp.z) + 4, mono(9), '#3b2f22', 'left');
    for (const v of PROVINCE_VILLAGES) label(v.name, px(v.x), py(v.z) - 6, serif(12), '#4a3520');
    for (const p of WILD_PLACES) label(scale > 0.05 ? p.name : p.name.replace(/ (Solnogrodzkie|nad|w|z|i|na|pod)( .*|$)| \(.*|,.*/, ''), px(p.x), py(p.z) + 15, serif(12.5), '#6b2f1b');
    label(LAND_RIVER.name, px(6800), py(4400) + 14, serif(13), '#24506b');
    if (scale > 0.09) for (const l of LAND_PONDS) label(l.name, px(l.x), py(l.z + l.r) + 12, serif(11), '#24506b');
    for (const l of WILD_LAKES) label(l.name, px(l.x), py(l.z + l.r) + 13, serif(12), '#24506b');

    const hover = this.mapHoverStop ? this.mapStops.find((m) => m.stop.id === this.mapHoverStop) : undefined;
    if (hover) {
      ctx.strokeStyle = 'rgba(156, 78, 46, .9)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(hover.x, hover.y, 11, 0, TAU);
      ctx.stroke();
      const text = hover.active ? `Szybka podróż: ${hover.stop.name}` : `Nieodkryte albo zalane: ${hover.stop.name}`;
      ctx.font = '500 11px "IBM Plex Mono", monospace';
      const tw = ctx.measureText(text).width + 16;
      const bx = clamp(hover.x - tw / 2, x0 + 4, Math.max(x0 + 4, x1 - tw - 4));
      const by = hover.y - 38 < y0 ? hover.y + 16 : hover.y - 38;
      ctx.fillStyle = 'rgba(37, 32, 26, .95)';
      ctx.fillRect(bx, by, tw, 23);
      ctx.fillStyle = COLORS.paper;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, bx + 8, by + 12);
      ctx.textBaseline = 'alphabetic';
    }
    ctx.restore();

    ctx.strokeStyle = COLORS.blue;
    ctx.lineWidth = 2;
    ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);

    // podziałka
    const steps = [50, 100, 200, 500, 1000, 2000, 5000];
    const step = steps.find((m) => m * scale > 60) ?? 5000;
    const bar = step * scale;
    const text = step < 1000 ? `${step} m` : `${step / 1000} km`;
    ctx.strokeStyle = COLORS.ink;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x1 - bar, y1 + 5);
    ctx.lineTo(x1 - bar, y1 + 10);
    ctx.lineTo(x1, y1 + 10);
    ctx.lineTo(x1, y1 + 5);
    ctx.stroke();
    ctx.fillStyle = COLORS.ink;
    ctx.textAlign = 'right';
    ctx.font = '600 10px "IBM Plex Mono", monospace';
    ctx.fillText(text, x1 - bar - 6, y1 + 12);

    if (IS_MOBILE) return;
    ctx.textAlign = 'left';
    ctx.font = '700 13px "IBM Plex Mono", monospace';
    ctx.fillText('ARKUSZ WOJEWÓDZKI · 30 × 30 km', 24, 24);
    ctx.font = '500 10.5px "IBM Plex Mono", monospace';
    ctx.fillStyle = COLORS.blue;
    ctx.fillText('Kółko: przybliżenie, przeciągnij: przesuwanie, czerwony punkt: podróż.', 24, 41);
  }

  private drawInteriorFloorplan(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    dpr: number,
    time: number,
    def: InteriorDef,
  ): void {
    const s = this.latest;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // 1. Papier kratkowy 1987
    ctx.fillStyle = COLORS.paper;
    ctx.fillRect(0, 0, w, h);

    // Siatka architektoniczna (drobna + grubsza)
    const minor = 14;
    ctx.strokeStyle = 'rgba(36, 53, 74, 0.11)';
    ctx.lineWidth = 0.75;
    ctx.beginPath();
    for (let x = 0; x <= w; x += minor) {
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, h);
    }
    for (let y = 0; y <= h; y += minor) {
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(w, y + 0.5);
    }
    ctx.stroke();

    ctx.strokeStyle = 'rgba(36, 53, 74, 0.22)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= w; x += minor * 4) {
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, h);
    }
    for (let y = 0; y <= h; y += minor * 4) {
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(w, y + 0.5);
    }
    ctx.stroke();

    // Ramka arkusza projektu
    ctx.strokeStyle = COLORS.blue;
    ctx.lineWidth = 2;
    ctx.strokeRect(10, 10, w - 20, h - 20);
    ctx.lineWidth = 0.8;
    ctx.strokeRect(14, 14, w - 28, h - 28);

    // Specjalny arkusz kartograficzny dla Gigantycznej Kopalni Soli S-47
    if (def.id === 'kopalnia_s47') {
      const { minX, maxX, minZ, maxZ } = MINE_BOUNDS;
      const spanX = maxX - minX;
      const spanZ = maxZ - minZ;
      const padX = 56;
      const padTop = 72;
      const padBottom = 46;
      const scale = Math.min(Math.max(80, w - padX * 2) / spanX, Math.max(80, h - padTop - padBottom) / spanZ);
      const ox = w / 2 - (spanX * scale) / 2;
      const oy = padTop + (Math.max(80, h - padTop - padBottom) - spanZ * scale) / 2;
      const mx = (wx: number): number => ox + (wx - minX) * scale;
      const mz = (wz: number): number => oy + (wz - minZ) * scale;
      // im głębiej, tym chłodniejszy kolor chodnika
      const depthColor = (y: number): string => {
        const t = Math.max(0, Math.min(1, -y / 330));
        return `rgb(${Math.round(176 - 142 * t)}, ${Math.round(96 + 4 * t)}, ${Math.round(34 + 100 * t)})`;
      };

      const small = w < 760;
      const line = (text: string, x: number, y: number): void => ctx.fillText(text, x, y, w - x - 24);
      ctx.fillStyle = COLORS.ink;
      ctx.font = `700 ${small ? 11 : 13}px "IBM Plex Mono", monospace`;
      ctx.textAlign = 'left';
      line(`KOPALNIA SOLI S-47 · 9,5 × 10,4 km · 61 km CHODNIKÓW · 0 do −350 m`, 28, 36);
      ctx.font = `500 ${small ? 9 : 10}px "IBM Plex Mono", monospace`;
      ctx.fillStyle = COLORS.blue;
      line(IS_MOBILE ? 'Dotknij miejsca, aby się przenieść' : 'Kliknij miejsce, aby się przenieść · [V] wagonik · [R] zawróć · [A/D] zwrotnice', 28, 50);
      line(`Jesteś na poziomie ${`${Math.round(mineGround(s.playerX, s.playerZ))} m`.replace('-', '−')}`, 28, 62);

      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      for (const axis of this.minePlanLines) {
        for (let i = 0; i < axis.length - 1; i++) {
          ctx.strokeStyle = depthColor(axis[i].y);
          ctx.beginPath();
          ctx.moveTo(mx(axis[i].x), mz(axis[i].z));
          ctx.lineTo(mx(axis[i + 1].x), mz(axis[i + 1].z));
          ctx.stroke();
        }
      }
      ctx.lineCap = 'butt';

      this.mineChamberHits = [];
      const boxes: Array<[number, number, number, number]> = [];
      const halls = new Set(MINE_HALLS.map((q) => q.id));
      const places = [...MINE_HALLS, ...MINE_CHAMBERS.filter((q) => !halls.has(q.id))].map((ch) => {
        const hall = halls.has(ch.id) || ch.id === 'ch_cavern';
        return { ch, hall, cx: mx(ch.x), cz: mz(ch.z), rw: Math.max(hall ? 12 : 8, ch.w * scale), rd: Math.max(hall ? 12 : 8, ch.d * scale) };
      });
      for (const { ch, hall, cx, cz, rw, rd } of places) {
        this.mineChamberHits.push({ x: cx, y: cz, wx: ch.x, wz: ch.z, label: ch.label });
        boxes.push([cx - rw / 2, cz - rd / 2, cx + rw / 2, cz + rd / 2]);
        ctx.fillStyle = hall ? 'rgba(30, 104, 132, 0.28)' : 'rgba(184, 60, 36, 0.25)';
        ctx.strokeStyle = hall ? '#1e6884' : '#9c3a20';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        if (hall) ctx.ellipse(cx, cz, rw / 2, rd / 2, 0, 0, Math.PI * 2);
        else ctx.rect(cx - rw / 2, cz - rd / 2, rw, rd);
        ctx.fill();
        ctx.stroke();
      }
      // podpisy: najpierw tuż przy miejscu, a gdy tam ciasno, dalej w bok z odnośnikiem
      for (const { ch, hall, cx, cz, rw } of places) {
        const text = `${ch.label.replace(/ — .*$/, '').replace(/ S-47$/, '')} ${`${stationLevel(ch.id)}`.replace('-', '−')} m`;
        ctx.font = `${hall ? 700 : 500} ${small ? (hall ? 8.5 : 8) : hall ? 10 : 9}px "IBM Plex Mono", monospace`;
        const tw = ctx.measureText(text).width;
        let best: [number, number, number] | null = null;
        for (const gap of [5, 22, 46, 80, 120, -1]) {
          for (const dy of [0, -11, 11, -22, 22, -33, 33, -44, 44]) {
            for (const right of cx < w / 2 - 40 ? [false, true] : [true, false]) {
              // −1: podpis wyśrodkowany nad albo pod miejscem, dosunięty do krawędzi arkusza
              const x = gap < 0 ? Math.max(21, Math.min(w - 21 - tw, cx - tw / 2)) : right ? cx + rw / 2 + gap : cx - rw / 2 - gap - tw, y = cz + 3 + dy;
              if (x < 20 || x + tw > w - 20 || y < 72 || y > h - 48) continue;
              if (boxes.some(([a, b, c, d]) => x - 2 < c && x + tw + 2 > a && y - 8 < d && y + 2 > b)) continue;
              const cost = Math.max(2, gap) + Math.abs(dy) * 1.3;
              if (!best || cost < best[2]) best = [x, y, cost];
            }
          }
        }
        if (!best) continue;
        const [x, y, cost] = best;
        boxes.push([x, y - 8, x + tw, y + 2]);
        if (cost > 16) {
          ctx.strokeStyle = 'rgba(40, 40, 40, 0.45)';
          ctx.lineWidth = 0.7;
          ctx.beginPath();
          ctx.moveTo(cx, cz);
          ctx.lineTo(x > cx ? x - 2 : x + tw + 2, y - 3);
          ctx.stroke();
        }
        ctx.fillStyle = 'rgba(232, 224, 200, 0.75)';
        ctx.fillRect(x - 1, y - 8, tw + 2, 10);
        ctx.fillStyle = hall ? '#123f52' : COLORS.ink;
        ctx.fillText(text, x, y);
      }

      // Skala głębokości
      const lx = 28;
      const ly = h - 34;
      for (let i = 0; i < 120; i++) {
        ctx.fillStyle = depthColor((-i / 119) * 330);
        ctx.fillRect(lx + i, ly, 1.2, 7);
      }
      ctx.fillStyle = COLORS.ink;
      ctx.font = '500 9px "IBM Plex Mono", monospace';
      ctx.fillText('0 m', lx, ly - 4);
      ctx.fillText('−330 m', lx + 88, ly - 4);
      ctx.fillText('okrąg = wielka grota · prostokąt = komora', lx + 134, ly + 7);

      const gx = mx(s.playerX);
      const gz = mz(s.playerZ);
      const pulse = 7 + Math.sin(time * 0.005) * 2.5;
      ctx.strokeStyle = '#c43b2b';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(gx, gz, pulse, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#c43b2b';
      ctx.beginPath();
      ctx.arc(gx, gz, 4, 0, Math.PI * 2);
      ctx.fill();
      return;
    }

    // Skala rzutu (uwzględnia ewentualny wielki labirynt tuneli)
    const lab = INTERIOR_LABYRINTHS[def.id];
    const minX = lab ? Math.min(-def.width / 2, lab.bounds.minX - 8) : -def.width / 2;
    const maxX = lab ? Math.max(def.width / 2, lab.bounds.maxX + 8) : def.width / 2;
    const minZ = lab ? Math.min(-def.depth / 2, lab.bounds.minZ - 8) : -def.depth / 2;
    const maxZ = lab ? Math.max(def.depth / 2, lab.bounds.maxZ + 8) : def.depth / 2;
    const spanW = Math.max(1, maxX - minX);
    const spanD = Math.max(1, maxZ - minZ);

    const padX = 72;
    const padTop = 76;
    const padBottom = 68;
    const availW = Math.max(80, w - padX * 2);
    const availH = Math.max(80, h - padTop - padBottom);
    const scale = Math.min(availW / spanW, availH / spanD);
    const ox = w / 2 - (spanW * scale) / 2;
    const oy = padTop + (availH - spanD * scale) / 2;

    const px = (wx: number): number => ox + (wx - minX) * scale;
    const py = (wz: number): number => oy + (wz - minZ) * scale;

    const cx = px(0);
    const cy = py(0);
    const rw = def.width * scale;
    const rd = def.depth * scale;
    const left = px(-def.width / 2);
    const top = py(-def.depth / 2);

    // 2. Nagłówek planu i tabela tytułowa 1987
    ctx.fillStyle = COLORS.blue;
    ctx.font = '700 10px "IBM Plex Mono", monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(
      lab
        ? `RZUT PODZIEMI · LABIRYNT ${computeLabyrinthLength(lab)} m KORYTARZY · INSTYTUT HYDROLOGII 1987`
        : 'RZUT BUDYNKU · SKALA 1:50 · INSTYTUT HYDROLOGII 1987',
      24,
      24,
    );
    ctx.fillStyle = COLORS.ink;
    ctx.font = '700 18px "Cormorant Garamond", Georgia, serif';
    ctx.fillText(def.name, 24, 38);
    ctx.fillStyle = COLORS.inkSoft;
    ctx.font = '500 10px "IBM Plex Mono", monospace';
    ctx.fillText(def.subtitle, 24, 59);

    // Róża kierunków (prawy górny róg)
    const rx = w - 42;
    const ry = 42;
    ctx.save();
    ctx.translate(rx, ry);
    ctx.strokeStyle = COLORS.blue;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(0, 0, 14, 0, TAU);
    ctx.stroke();
    ctx.fillStyle = COLORS.blue;
    ctx.beginPath();
    ctx.moveTo(0, -12);
    ctx.lineTo(3.5, 0);
    ctx.lineTo(0, -2.5);
    ctx.lineTo(-3.5, 0);
    ctx.closePath();
    ctx.fill();
    ctx.font = '700 8px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText('N', 0, -15);
    ctx.restore();

    // 3. Cień i tło podłogi budynku
    ctx.fillStyle = 'rgba(36, 53, 74, 0.12)';
    if (def.theme === 'lighthouse') {
      ctx.beginPath();
      ctx.arc(cx + 4, cy + 5, Math.min(rw, rd) / 2, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#EFE8D5';
      ctx.beginPath();
      ctx.arc(cx, cy, Math.min(rw, rd) / 2, 0, TAU);
      ctx.fill();
    } else {
      ctx.fillRect(left + 4, top + 5, rw, rd);
      ctx.fillStyle = '#EFE8D5';
      ctx.fillRect(left, top, rw, rd);
    }

    // 4. Strefowanie architektoniczne wg def.theme
    ctx.save();
    if (def.theme === 'lighthouse') {
      ctx.beginPath();
      ctx.arc(cx, cy, Math.min(rw, rd) / 2, 0, TAU);
      ctx.clip();
    } else {
      ctx.beginPath();
      ctx.rect(left, top, rw, rd);
      ctx.clip();
    }
    this.drawInteriorThemeZoning(ctx, def, left, top, rw, rd, cx, cy, scale);
    ctx.restore();

    // 5. Grube ściany obrysowe
    ctx.strokeStyle = COLORS.blue;
    ctx.lineWidth = 6;
    if (def.theme === 'lighthouse') {
      ctx.beginPath();
      ctx.arc(cx, cy, Math.min(rw, rd) / 2, 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = COLORS.ink;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(cx, cy, Math.min(rw, rd) / 2, 0, TAU);
      ctx.stroke();
    } else {
      ctx.strokeRect(left, top, rw, rd);
      ctx.strokeStyle = COLORS.ink;
      ctx.lineWidth = 1.4;
      ctx.strokeRect(left - 2.5, top - 2.5, rw + 5, rd + 5);
      ctx.strokeRect(left + 2.5, top + 2.5, rw - 5, rd - 5);
    }

    // 5b. Sieć podziemnych tuneli i komór (jeśli budynek ma labirynt)
    if (lab) {
      ctx.save();
      // Najpierw ciemny obrys korytarzy i komór
      ctx.fillStyle = COLORS.blue;
      for (const seg of lab.segments) {
        const sx0 = Math.min(seg.x0, seg.x1) - seg.width / 2;
        const sz0 = Math.min(seg.z0, seg.z1) - seg.width / 2;
        const sw = Math.abs(seg.x1 - seg.x0) + seg.width;
        const sd = Math.abs(seg.z1 - seg.z0) + seg.width;
        ctx.fillRect(px(sx0) - 2, py(sz0) - 2, sw * scale + 4, sd * scale + 4);
      }
      for (const ch of lab.chambers) {
        ctx.fillRect(px(ch.x - ch.w / 2) - 2.5, py(ch.z - ch.d / 2) - 2.5, ch.w * scale + 5, ch.d * scale + 5);
      }
      // Wnętrze korytarzy (jasny papier planu)
      ctx.fillStyle = '#EAE2CE';
      for (const seg of lab.segments) {
        const sx0 = Math.min(seg.x0, seg.x1) - seg.width / 2;
        const sz0 = Math.min(seg.z0, seg.z1) - seg.width / 2;
        const sw = Math.abs(seg.x1 - seg.x0) + seg.width;
        const sd = Math.abs(seg.z1 - seg.z0) + seg.width;
        ctx.fillRect(px(sx0), py(sz0), sw * scale, sd * scale);
      }
      for (const ch of lab.chambers) {
        ctx.fillStyle = ch.kind === 'salt_cavern' || ch.kind === 'crystal_vault' ? '#DFECEC' : '#F2EBD9';
        ctx.fillRect(px(ch.x - ch.w / 2), py(ch.z - ch.d / 2), ch.w * scale, ch.d * scale);
      }
      // Prześwit portalu w północnej ścianie hali
      const portW = Math.max(8, lab.portalWidth * scale);
      ctx.fillStyle = '#EAE2CE';
      ctx.fillRect(px(lab.portalX) - portW / 2, py(lab.portalZ) - 5, portW, 10);
      // Podpisy kluczowych komór
      for (const ch of lab.chambers) {
        drawHaloText(
          ctx,
          ch.label,
          px(ch.x),
          py(ch.z) - (ch.d * scale) / 2 - 7,
          '600 9px "IBM Plex Mono", monospace',
          COLORS.blue,
          'center',
          3,
        );
      }
      ctx.restore();
    }

    // 6. Linie wymiarowe (← W m →)
    ctx.strokeStyle = hexToRgba(COLORS.blue, 0.72);
    ctx.lineWidth = 1;
    const dimY = top - 16;
    ctx.beginPath();
    ctx.moveTo(left, dimY);
    ctx.lineTo(left + rw, dimY);
    ctx.moveTo(left, dimY - 5);
    ctx.lineTo(left, dimY + 5);
    ctx.moveTo(left + rw, dimY - 5);
    ctx.lineTo(left + rw, dimY + 5);
    ctx.stroke();
    drawHaloText(ctx, `← ${def.width} m →`, cx, dimY, '600 10px "IBM Plex Mono", monospace', COLORS.blue, 'center', 4);

    const dimX = left - 18;
    ctx.beginPath();
    ctx.moveTo(dimX, top);
    ctx.lineTo(dimX, top + rd);
    ctx.moveTo(dimX - 5, top);
    ctx.lineTo(dimX + 5, top);
    ctx.moveTo(dimX - 5, top + rd);
    ctx.lineTo(dimX + 5, top + rd);
    ctx.stroke();
    ctx.save();
    ctx.translate(dimX - 10, cy);
    ctx.rotate(-Math.PI / 2);
    drawHaloText(ctx, `${def.depth} m`, 0, 0, '600 10px "IBM Plex Mono", monospace', COLORS.blue, 'center', 4);
    ctx.restore();

    // 7. Otwór i podpis WYJŚCIE
    const ex = px(def.exitX);
    const ey = py(def.exitZ);
    const doorW = Math.max(26, scale * 2.1);
    const doorY = top + rd;
    ctx.fillStyle = '#EFE8D5';
    ctx.fillRect(ex - doorW / 2, doorY - 5, doorW, 11);
    ctx.fillStyle = '#3E7C4D';
    ctx.fillRect(ex - doorW / 2, doorY - 3, doorW, 6);
    ctx.strokeStyle = '#1E4A2A';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(ex - doorW / 2, doorY - 3, doorW, 6);
    // Łuk otwieranych drzwi
    ctx.strokeStyle = 'rgba(62, 124, 77, 0.7)';
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.arc(ex - doorW / 2, doorY, doorW * 0.65, -Math.PI / 2, 0);
    ctx.stroke();
    ctx.setLineDash([]);
    drawHaloText(ctx, 'WYJŚCIE', ex, Math.min(h - 24, doorY + 18), '700 10px "IBM Plex Mono", monospace', '#1E4A2A', 'center', 4);

    // 8. Obiekty wewnątrz budynku
    // Echa pamięci (zielone kręgi akustyczne)
    const iEchoes = this.data.echoes.filter((e) => e.interiorId === def.id);
    for (const e of iEchoes) {
      const done = s.heardEchoes.includes(e.id);
      const x = px(e.x);
      const y = py(e.z);
      ctx.save();
      ctx.strokeStyle = done ? 'rgba(110,143,99,0.55)' : COLORS.phosphor;
      ctx.lineWidth = done ? 1 : 1.5;
      for (let k = 1; k <= (done ? 1 : 2); k++) {
        const pulse = done ? 0 : ((time / 1000) * 0.7 + k * 0.35) % 1;
        ctx.beginPath();
        ctx.arc(x, y, 5 + k * 4.5 + pulse * 3, 0, TAU);
        ctx.stroke();
      }
      ctx.fillStyle = done ? 'rgba(110,143,99,0.55)' : COLORS.phosphor;
      ctx.beginPath();
      ctx.arc(x, y, 3.2, 0, TAU);
      ctx.fill();
      ctx.restore();
      drawHaloText(ctx, e.title.slice(0, 20), x, y + 14, '500 9px "IBM Plex Mono", monospace', '#3B5C35', 'center', 3);
    }

    // POI (celowniki)
    const iPois = this.data.pois.filter((p) => p.interiorId === def.id);
    for (const p of iPois) {
      const done = s.inspectedPois.includes(p.id);
      const x = px(p.x);
      const y = py(p.z);
      ctx.save();
      ctx.strokeStyle = done ? 'rgba(36,53,74,0.5)' : COLORS.blue;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(x, y, 6, 0, TAU);
      ctx.moveTo(x - 9, y);
      ctx.lineTo(x + 9, y);
      ctx.moveTo(x, y - 9);
      ctx.lineTo(x, y + 9);
      ctx.stroke();
      ctx.restore();
      drawHaloText(ctx, p.title.slice(0, 20), x, y + 15, '500 9px "IBM Plex Mono", monospace', COLORS.blue, 'center', 3);
    }

    // Interaktywne rekwizyty (szuflady / gramofony / zwrotnice)
    const iProps = INTERIOR_PROPS.filter((p) => p.interiorId === def.id);
    for (const pr of iProps) {
      const done = s.progression.lootedProps.includes(pr.id);
      const x = px(pr.x);
      const y = py(pr.z);
      ctx.save();
      ctx.fillStyle = done ? 'rgba(81,72,60,0.45)' : '#51483c';
      ctx.strokeStyle = COLORS.paper;
      ctx.lineWidth = 1.2;
      if (pr.kind === 'gramophone') {
        ctx.beginPath();
        ctx.arc(x, y, 5.5, 0, TAU);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = COLORS.paper;
        ctx.font = '700 8px "IBM Plex Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('♫', x, y + 0.5);
      } else {
        ctx.fillRect(x - 5, y - 4, 10, 8);
        ctx.strokeRect(x - 5, y - 4, 10, 8);
      }
      ctx.restore();
      drawHaloText(ctx, pr.label.slice(0, 18), x, y + 12, '500 8.5px "IBM Plex Mono", monospace', '#51483c', 'center', 3);
    }

    // Stanowiska minigrer (złote klucze/zębatki)
    const iMinigames = MINIGAMES.filter((m) => m.interiorId === def.id);
    for (const m of iMinigames) {
      const done = s.progression.solvedMinigames.includes(m.id);
      const x = px(m.x);
      const y = py(m.z);
      ctx.save();
      ctx.fillStyle = done ? '#6E8F63' : '#C2923A';
      ctx.strokeStyle = COLORS.ink;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(x, y, 7, 0, TAU);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = COLORS.paper;
      ctx.font = '700 9px "IBM Plex Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(done ? '✓' : '⚙', x, y + 0.5);
      ctx.restore();
      drawHaloText(ctx, m.title.slice(0, 22), x, y - 13, '700 9px "IBM Plex Mono", monospace', '#6E4F1B', 'center', 3);
    }

    // Artefakty (niezebrane: bursztynowe romby, zebrane: odhaczone)
    const iArtifacts = this.data.artifacts.filter((a) => a.interiorId === def.id);
    for (const a of iArtifacts) {
      const done = s.collectedArtifacts.includes(a.id);
      const x = px(a.x);
      const y = py(a.z);
      ctx.save();
      ctx.translate(x, y);
      if (done) {
        ctx.fillStyle = 'rgba(110, 143, 99, 0.85)';
        ctx.beginPath();
        ctx.arc(0, 0, 5.5, 0, TAU);
        ctx.fill();
        ctx.fillStyle = COLORS.paper;
        ctx.font = '700 8px "IBM Plex Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('✓', 0, 0.5);
      } else {
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = '#C2842D';
        ctx.strokeStyle = COLORS.ink;
        ctx.lineWidth = 1.3;
        ctx.fillRect(-5.5, -5.5, 11, 11);
        ctx.strokeRect(-5.5, -5.5, 11, 11);
      }
      ctx.restore();
      drawHaloText(ctx, a.title.slice(0, 20), x, y - 13, '600 9px "IBM Plex Mono", monospace', done ? '#3B5C35' : '#7A3D23', 'center', 3);
    }

    // NPC (brązowe kółka z podpisem imienia)
    const iNpcs = this.data.npcs.filter((n) => n.interiorId === def.id);
    for (const n of iNpcs) {
      const x = px(n.x);
      const y = py(n.z);
      ctx.save();
      ctx.fillStyle = '#7A4F2B';
      ctx.strokeStyle = COLORS.paper;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(x, y, 7, 0, TAU);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = COLORS.ink;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
      drawHaloText(ctx, n.name, x, y - 14, '700 10px "IBM Plex Mono", monospace', '#4E2F16', 'center', 3.5);
    }

    // 9. Gracz (czerwona strzałka z kierunkiem patrzenia)
    const gx = px(s.playerX);
    const gy = py(s.playerZ);
    const t = time / 1000;
    const pulse = (t * 0.65) % 1;
    ctx.save();
    ctx.strokeStyle = hexToRgba(COLORS.copper, (1 - pulse) * 0.45);
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(gx, gy, 8 + pulse * 18, 0, TAU);
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.translate(gx, gy);
    ctx.rotate(Math.PI - this.store.getPlayerHeading());
    ctx.fillStyle = hexToRgba(COLORS.paper, 0.9);
    ctx.beginPath();
    ctx.arc(0, 0, 10, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(0, -12);
    ctx.lineTo(7, 8);
    ctx.lineTo(0, 4);
    ctx.lineTo(-7, 8);
    ctx.closePath();
    ctx.fillStyle = '#B83624';
    ctx.strokeStyle = COLORS.ink;
    ctx.lineWidth = 1.3;
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  private drawInteriorThemeZoning(
    ctx: CanvasRenderingContext2D,
    def: InteriorDef,
    left: number,
    top: number,
    rw: number,
    rd: number,
    cx: number,
    cy: number,
    scale: number,
  ): void {
    const stroke = 'rgba(36, 53, 74, 0.42)';
    const fill = 'rgba(36, 53, 74, 0.08)';
    const labelColor = 'rgba(36, 53, 74, 0.58)';
    ctx.strokeStyle = stroke;
    ctx.fillStyle = fill;
    ctx.lineWidth = 1.2;

    switch (def.theme) {
      case 'underground_city': {
        // Strefy wg współrzędnych świata wnętrza (północ u góry, wejście od południa).
        const zy = (wz: number): number => cy + wz * scale;
        const zones: ReadonlyArray<{ z0: number; z1: number; label: string }> = [
          { z0: -def.depth / 2, z1: -36, label: 'DYSPOZYTORNIA' },
          { z0: -36, z1: 8, label: 'RYNEK PODZIEMNY' },
          { z0: 8, z1: 32, label: 'PERONY METRA M-47' },
          { z0: 32, z1: def.depth / 2, label: 'HALA BILETOWA' },
        ];
        zones.forEach((zone, i) => {
          if (i % 2 === 1) {
            ctx.fillStyle = fill;
            ctx.fillRect(left, zy(zone.z0), rw, zy(zone.z1) - zy(zone.z0));
          }
          ctx.strokeStyle = stroke;
          ctx.lineWidth = 1;
          ctx.setLineDash([6, 4]);
          ctx.beginPath();
          ctx.moveTo(left, zy(zone.z1));
          ctx.lineTo(left + rw, zy(zone.z1));
          ctx.stroke();
          ctx.setLineDash([]);
          drawHaloText(ctx, zone.label, left + 8, zy(zone.z0) + 10, '600 8px "IBM Plex Mono", monospace', labelColor, 'left', 2);
        });
        // torowisko M-47
        ctx.strokeStyle = 'rgba(143, 111, 62, 0.6)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        for (const wz of [17, 21]) {
          ctx.moveTo(left, zy(wz));
          ctx.lineTo(left + rw, zy(wz));
        }
        ctx.stroke();
        break;
      }
      case 'prison': {
        // Rzędy cel po bokach + korytarz główny
        const cellW = rw * 0.28;
        const cells = 4;
        const cellH = (rd * 0.78) / cells;
        const startY = top + rd * 0.06;
        for (let i = 0; i < cells; i++) {
          const y = startY + i * cellH;
          ctx.fillRect(left + 4, y, cellW, cellH - 3);
          ctx.strokeRect(left + 4, y, cellW, cellH - 3);
          ctx.fillRect(left + rw - cellW - 4, y, cellW, cellH - 3);
          ctx.strokeRect(left + rw - cellW - 4, y, cellW, cellH - 3);
          drawHaloText(ctx, `C${11 + i}`, left + 4 + cellW / 2, y + cellH / 2 - 1, '600 8px "IBM Plex Mono", monospace', labelColor, 'center', 2);
          drawHaloText(ctx, `C${15 + i}`, left + rw - cellW / 2 - 4, y + cellH / 2 - 1, '600 8px "IBM Plex Mono", monospace', labelColor, 'center', 2);
        }
        drawHaloText(ctx, 'KORYTARZ GŁÓWNY', cx, cy, '600 9px "IBM Plex Mono", monospace', labelColor, 'center', 2);
        break;
      }
      case 'cinema': {
        // Ekran u góry + rzędy foteli + budka operatora na dole
        ctx.fillStyle = 'rgba(36, 53, 74, 0.22)';
        ctx.fillRect(left + rw * 0.14, top + 12, rw * 0.72, 8);
        drawHaloText(ctx, 'EKRAN PROJEKCYJNY', cx, top + 30, '600 8.5px "IBM Plex Mono", monospace', labelColor, 'center', 2);
        ctx.fillStyle = fill;
        const rows = 5;
        for (let r = 0; r < rows; r++) {
          const y = top + rd * 0.22 + r * (rd * 0.1);
          ctx.fillRect(left + rw * 0.14, y, rw * 0.3, 10);
          ctx.strokeRect(left + rw * 0.14, y, rw * 0.3, 10);
          ctx.fillRect(left + rw * 0.56, y, rw * 0.3, 10);
          ctx.strokeRect(left + rw * 0.56, y, rw * 0.3, 10);
        }
        ctx.strokeRect(cx - rw * 0.2, top + rd * 0.76, rw * 0.4, rd * 0.12);
        drawHaloText(ctx, 'BUDKA OPERATORA', cx, top + rd * 0.82, '600 8px "IBM Plex Mono", monospace', labelColor, 'center', 2);
        break;
      }
      case 'lighthouse': {
        // Okrągły bęben wieży + klatka schodowa + soczewka centralna
        const rOuter = Math.min(rw, rd) / 2;
        ctx.beginPath();
        ctx.arc(cx, cy, rOuter * 0.72, 0, TAU);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(cx, cy, rOuter * 0.3, 0, TAU);
        ctx.fill();
        ctx.stroke();
        // Promienie schodów
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * TAU;
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(a) * rOuter * 0.72, cy + Math.sin(a) * rOuter * 0.72);
          ctx.lineTo(cx + Math.cos(a) * rOuter * 0.96, cy + Math.sin(a) * rOuter * 0.96);
          ctx.stroke();
        }
        drawHaloText(ctx, 'SOCZEWKA', cx, cy, '600 8px "IBM Plex Mono", monospace', labelColor, 'center', 2);
        break;
      }
      case 'sunken_church':
      case 'cathedral_crypt': {
        // Nawa z kolumnami + prezbiterium/ołtarz
        const cols = 4;
        for (let i = 0; i < cols; i++) {
          const y = top + rd * 0.24 + i * (rd * 0.16);
          for (const x of [left + rw * 0.24, left + rw * 0.76]) {
            ctx.beginPath();
            ctx.arc(x, y, Math.max(4, scale * 0.55), 0, TAU);
            ctx.fill();
            ctx.stroke();
          }
        }
        ctx.strokeRect(cx - rw * 0.22, top + 12, rw * 0.44, rd * 0.12);
        drawHaloText(ctx, def.theme === 'cathedral_crypt' ? 'NISZE Z URNAMI' : 'OŁTARZ', cx, top + 12 + rd * 0.06, '600 8.5px "IBM Plex Mono", monospace', labelColor, 'center', 2);
        drawHaloText(ctx, 'NAWA GŁÓWNA', cx, cy + rd * 0.08, '600 8.5px "IBM Plex Mono", monospace', labelColor, 'center', 2);
        break;
      }
      case 'mail_wagon': {
        // Wąskie przedziały wagonu pocztowego
        const parts = 3;
        for (let i = 1; i < parts; i++) {
          const x = left + (rw / parts) * i;
          ctx.beginPath();
          ctx.moveTo(x, top);
          ctx.lineTo(x, top + rd * 0.4);
          ctx.moveTo(x, top + rd * 0.6);
          ctx.lineTo(x, top + rd);
          ctx.stroke();
        }
        drawHaloText(ctx, 'SORTOWNIA', left + rw * 0.17, top + rd * 0.24, '600 8px "IBM Plex Mono", monospace', labelColor, 'center', 2);
        drawHaloText(ctx, 'WORKI', cx, top + rd * 0.24, '600 8px "IBM Plex Mono", monospace', labelColor, 'center', 2);
        drawHaloText(ctx, 'KONDUKTOR', left + rw * 0.83, top + rd * 0.24, '600 8px "IBM Plex Mono", monospace', labelColor, 'center', 2);
        break;
      }
      case 'bunker_archive': {
        // Kabina nagrań + regały akt + stół makiety
        ctx.fillRect(left + rw * 0.08, top + rd * 0.1, rw * 0.34, rd * 0.32);
        ctx.strokeRect(left + rw * 0.08, top + rd * 0.1, rw * 0.34, rd * 0.32);
        drawHaloText(ctx, 'KABINA NAGRAŃ', left + rw * 0.25, top + rd * 0.26, '600 8px "IBM Plex Mono", monospace', labelColor, 'center', 2);
        for (let i = 0; i < 3; i++) {
          const y = top + rd * 0.12 + i * (rd * 0.11);
          ctx.fillRect(left + rw * 0.56, y, rw * 0.36, 9);
          ctx.strokeRect(left + rw * 0.56, y, rw * 0.36, 9);
        }
        drawHaloText(ctx, 'ARCHIWUM AKT', left + rw * 0.74, top + rd * 0.48, '600 8px "IBM Plex Mono", monospace', labelColor, 'center', 2);
        ctx.strokeRect(cx - rw * 0.16, top + rd * 0.56, rw * 0.32, rd * 0.18);
        drawHaloText(ctx, 'MAKIETA DOLINY', cx, top + rd * 0.65, '600 8px "IBM Plex Mono", monospace', labelColor, 'center', 2);
        break;
      }
      case 'house': {
        // Ścianki działowe kuchni, sieni i spiżarki
        ctx.beginPath();
        ctx.moveTo(cx, top);
        ctx.lineTo(cx, top + rd * 0.55);
        ctx.moveTo(left, top + rd * 0.55);
        ctx.lineTo(left + rw * 0.38, top + rd * 0.55);
        ctx.moveTo(left + rw * 0.62, top + rd * 0.55);
        ctx.lineTo(left + rw, top + rd * 0.55);
        ctx.stroke();
        drawHaloText(ctx, 'KUCHNIA', left + rw * 0.25, top + rd * 0.26, '600 8px "IBM Plex Mono", monospace', labelColor, 'center', 2);
        drawHaloText(ctx, 'SPIŻARKA', left + rw * 0.75, top + rd * 0.26, '600 8px "IBM Plex Mono", monospace', labelColor, 'center', 2);
        drawHaloText(ctx, 'SIEŃ', cx, top + rd * 0.78, '600 8px "IBM Plex Mono", monospace', labelColor, 'center', 2);
        break;
      }
      case 'church': {
        ctx.strokeRect(cx - rw * 0.28, top + 12, rw * 0.56, rd * 0.14);
        drawHaloText(ctx, 'OŁTARZ', cx, top + 12 + rd * 0.07, '600 8px "IBM Plex Mono", monospace', labelColor, 'center', 2);
        for (let i = 0; i < 3; i++) {
          const y = top + rd * 0.38 + i * (rd * 0.13);
          ctx.strokeRect(left + rw * 0.14, y, rw * 0.28, 7);
          ctx.strokeRect(left + rw * 0.58, y, rw * 0.28, 7);
        }
        break;
      }
      case 'station':
      case 'police':
      case 'pharmacy': {
        ctx.strokeRect(left + rw * 0.1, top + rd * 0.16, rw * 0.8, rd * 0.12);
        const lbl =
          def.theme === 'station'
            ? 'PULPIT DŹWIGNI I SEMAFORÓW'
            : def.theme === 'police'
              ? 'DYŻURKA I TABLICA MELDUNKOWA'
              : 'LADA APTECZNA I REGAŁY';
        drawHaloText(ctx, lbl, cx, top + rd * 0.22, '600 8px "IBM Plex Mono", monospace', labelColor, 'center', 2);
        break;
      }
      case 'salt_mine': {
        // Szyb klatkowy pośrodku + filary solne
        ctx.strokeRect(cx - rw * 0.18, cy - rd * 0.18, rw * 0.36, rd * 0.36);
        drawHaloText(ctx, 'SZYB', cx, cy, '600 8.5px "IBM Plex Mono", monospace', labelColor, 'center', 2);
        for (const [fx, fy] of [
          [left + rw * 0.2, top + rd * 0.22],
          [left + rw * 0.8, top + rd * 0.22],
          [left + rw * 0.2, top + rd * 0.78],
          [left + rw * 0.8, top + rd * 0.78],
        ]) {
          ctx.fillRect(fx - 10, fy - 10, 20, 20);
          ctx.strokeRect(fx - 10, fy - 10, 20, 20);
        }
        break;
      }
      case 'town_hall': {
        // Hol + Sala Ślubów + Archiwum USC
        ctx.fillRect(left + rw * 0.06, top + rd * 0.08, rw * 0.36, rd * 0.42);
        ctx.strokeRect(left + rw * 0.06, top + rd * 0.08, rw * 0.36, rd * 0.42);
        drawHaloText(ctx, 'ARCHIWUM USC', left + rw * 0.24, top + rd * 0.29, '600 8px "IBM Plex Mono", monospace', labelColor, 'center', 2);
        ctx.fillRect(left + rw * 0.58, top + rd * 0.08, rw * 0.36, rd * 0.42);
        ctx.strokeRect(left + rw * 0.58, top + rd * 0.08, rw * 0.36, rd * 0.42);
        drawHaloText(ctx, 'SALA ŚLUBÓW', left + rw * 0.76, top + rd * 0.29, '600 8px "IBM Plex Mono", monospace', labelColor, 'center', 2);
        ctx.strokeRect(left + rw * 0.12, top + rd * 0.6, rw * 0.76, rd * 0.24);
        drawHaloText(ctx, 'HOL GŁÓWNY', cx, top + rd * 0.72, '600 8.5px "IBM Plex Mono", monospace', labelColor, 'center', 2);
        break;
      }
      case 'sanatorium': {
        // Recepcja + Hydroterapia + Sala 1979
        ctx.fillRect(left + rw * 0.06, top + rd * 0.08, rw * 0.36, rd * 0.44);
        ctx.strokeRect(left + rw * 0.06, top + rd * 0.08, rw * 0.36, rd * 0.44);
        drawHaloText(ctx, 'SALA 1979', left + rw * 0.24, top + rd * 0.3, '600 8px "IBM Plex Mono", monospace', labelColor, 'center', 2);
        ctx.fillRect(left + rw * 0.58, top + rd * 0.08, rw * 0.36, rd * 0.44);
        ctx.strokeRect(left + rw * 0.58, top + rd * 0.08, rw * 0.36, rd * 0.44);
        drawHaloText(ctx, 'HYDROTERAPIA', left + rw * 0.76, top + rd * 0.3, '600 8px "IBM Plex Mono", monospace', labelColor, 'center', 2);
        ctx.strokeRect(cx - rw * 0.24, top + rd * 0.64, rw * 0.48, rd * 0.16);
        drawHaloText(ctx, 'RECEPCJA', cx, top + rd * 0.72, '600 8.5px "IBM Plex Mono", monospace', labelColor, 'center', 2);
        break;
      }
      case 'power_plant': {
        // Sterownia + 3 turbiny
        ctx.fillRect(left + rw * 0.08, top + rd * 0.08, rw * 0.84, rd * 0.2);
        ctx.strokeRect(left + rw * 0.08, top + rd * 0.08, rw * 0.84, rd * 0.2);
        drawHaloText(ctx, 'STEROWNIA ZRZUTU', cx, top + rd * 0.18, '600 8px "IBM Plex Mono", monospace', labelColor, 'center', 2);
        for (let i = 0; i < 3; i++) {
          const tx = left + rw * (0.22 + i * 0.28);
          const ty = top + rd * 0.56;
          const r = Math.min(rw, rd) * 0.11;
          ctx.beginPath();
          ctx.arc(tx, ty, r, 0, TAU);
          ctx.fill();
          ctx.stroke();
          drawHaloText(ctx, `T${i + 1}`, tx, ty, '600 8px "IBM Plex Mono", monospace', labelColor, 'center', 2);
        }
        break;
      }
      case 'radar_ops': {
        // Kabina Szyfrantów + stół taktyczny
        ctx.fillRect(left + rw * 0.06, top + rd * 0.08, rw * 0.36, rd * 0.42);
        ctx.strokeRect(left + rw * 0.06, top + rd * 0.08, rw * 0.36, rd * 0.42);
        drawHaloText(ctx, 'KABINA SZYFRANTÓW', left + rw * 0.24, top + rd * 0.29, '600 7.5px "IBM Plex Mono", monospace', labelColor, 'center', 2);
        const tableR = Math.min(rw, rd) * 0.2;
        ctx.beginPath();
        ctx.arc(cx + rw * 0.16, cy - rd * 0.06, tableR, 0, TAU);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(cx + rw * 0.16, cy - rd * 0.06, tableR * 0.5, 0, TAU);
        ctx.stroke();
        drawHaloText(ctx, 'STÓŁ TAKTYCZNY', cx + rw * 0.16, cy + tableR * 0.72, '600 7.5px "IBM Plex Mono", monospace', labelColor, 'center', 2);
        break;
      }
    }
  }

  private mapHitAt(clientX: number, clientY: number): MapStopHit | null {
    const canvas = this.mapCanvas;
    if (!canvas || this.mapStops.length === 0 || this.isFloorplanActive()) return null;
    const rect = canvas.getBoundingClientRect();
    const mx = clientX - rect.left;
    const my = clientY - rect.top;
    let best: MapStopHit | null = null;
    // palec jest mniej dokładny niż kursor
    const reach = IS_MOBILE ? 1.7 : 1;
    let bestDist = 17 * reach;
    for (const hit of this.mapStops) {
      const d = Math.hypot(hit.x - mx, hit.y - my);
      const limit = (hit.active ? 15 : 11) * reach;
      if (d <= limit && d < bestDist) {
        best = hit;
        bestDist = d;
      }
    }
    return best;
  }

  private handleMapClick(event: MouseEvent): void {
    // Teleport do dowolnej komory lub groty w Kopalni Soli S-47
    if (this.latest.currentInterior === 'kopalnia_s47' && !this.mapShowValleyInInterior && this.mapCanvas) {
      const rect = this.mapCanvas.getBoundingClientRect();
      const mx = event.clientX - rect.left;
      const my = event.clientY - rect.top;
      let best: { wx: number; wz: number; label: string; d: number } | null = null;
      for (const ch of this.mineChamberHits) {
        const d = Math.hypot(ch.x - mx, ch.y - my);
        if (d <= 22 && (!best || d < best.d)) best = { wx: ch.wx, wz: ch.wz, label: ch.label, d };
      }
      if (best) {
        this.audio.playUiClick();
        this.audio.playSonarPing(0.45);
        this.closeOverlay(true);
        this.callbacks.onMineChamberTeleport?.(best.wx, best.wz, best.label);
        return;
      }
    }
    const hit = this.mapHitAt(event.clientX, event.clientY);
    if (hit) {
      if (!hit.active) {
        this.audio.playMorseTick(0.08);
        return;
      }
      this.travelToStop(hit.stop.id);
      return;
    }
    // Kliknięcie poza przystankiem PKS: stawia/usuwa ręczny punkt GPS
    if (this.isFloorplanActive() || !this.mapCanvas) return;
    const rect = this.mapCanvas.getBoundingClientRect();
    const mx = event.clientX - rect.left;
    const my = event.clientY - rect.top;
    const proj = this.mapProjection;
    if (!proj || proj.scale <= 0) return;
    const half = this.mapWorldScope === 'province' ? CAPITAL_WORLD_HALF : WORLD_HALF_SIZE;
    const wx = (mx - proj.ox) / proj.scale - half;
    const wz = (my - proj.oy) / proj.scale - half;
    if (Math.abs(wx) > half || Math.abs(wz) > half) return;
    if (this.store.exploration && this.mapExploreAction === 'teleport') {
      this.audio.playUiClick();
      this.audio.playSonarPing(0.45);
      this.closeOverlay(true);
      this.callbacks.onExplorationTeleport?.(wx, wz);
      return;
    }
    this.toggleMapWaypointAt(wx, wz);
  }

  private toggleMapWaypointAt(wx: number, wz: number): void {
    const existing = this.latest.taxi?.gpsWaypoint;
    if (existing && Math.hypot(existing.x - wx, existing.z - wz) < 55) {
      this.callbacks.onClearGpsWaypoint?.();
      this.audio.playUiClick();
      this.showToast({ kicker: 'Znacznik trasy', title: 'Punkt usunięty', text: 'Linia nawigacji wyłączona.', variant: 'info', duration: 2200 });
    } else {
      this.callbacks.onSetGpsWaypoint?.(wx, wz);
      this.audio.playUiClick();
      this.showToast({
        kicker: 'TRASA WYTYCZONA',
        title: `Cel: ${Math.round(wx)}, ${Math.round(wz)}`,
        text: 'Podążaj świetlistymi strzałkami na terenie. Kliknij ponownie w punkt na mapie, aby go usunąć.',
        variant: 'info',
        duration: 3200,
      });
    }
  }

  private onContextMenu = (event: MouseEvent): void => {
    if (this.codexTab !== 'map' || !this.store.exploration || this.isFloorplanActive() || !this.mapCanvas) return;
    const target = event.target as HTMLElement | null;
    if (!target || !target.closest('canvas.valley-map')) return;
    event.preventDefault();
    const rect = this.mapCanvas.getBoundingClientRect();
    const proj = this.mapProjection;
    if (!proj || proj.scale <= 0) return;
    const half = this.mapWorldScope === 'province' ? CAPITAL_WORLD_HALF : WORLD_HALF_SIZE;
    const wx = (event.clientX - rect.left - proj.ox) / proj.scale - half;
    const wz = (event.clientY - rect.top - proj.oy) / proj.scale - half;
    if (Math.abs(wx) > half || Math.abs(wz) > half) return;
    this.toggleMapWaypointAt(wx, wz);
  };

  private travelToStop(stopId: string): void {
    const stop = this.data.fastTravelPoints.find((p) => p.id === stopId);
    if (!stop) return;
    const s = this.latest;
    if (!this.store.exploration && !s.discoveredRegions.includes(stop.region)) return;
    if (!this.store.exploration && s.waterLevel > stop.accessibleAtWater) {
      this.audio.playMorseTick(0.08);
      return;
    }
    this.audio.playUiClick();
    this.audio.playSonarPing(0.45);
    this.store.fastTravel(stop.x, stop.z, stop.region);
    this.closeOverlay(true);
    this.showToast({
      kicker: 'SZYBKA PODRÓŻ',
      title: stop.name,
      text: `Jesteś na miejscu — ${this.regionName(stop.region)}.`,
      variant: 'info',
      duration: 3600,
    });
    this.callbacks.onFastTravel?.(stop);
  }

  // ── Zakładka 4: Kronika i Pomiary ──────────────────────────────────────────

  private renderChronicleTab(): string {
    const s = this.latest;
    const water = WATER_LABELS[s.waterLevel] ?? WATER_LABELS[3];
    const interior = s.currentInterior ? this.interiorById.get(s.currentInterior) : undefined;
    const locationName = interior?.name ?? this.regionName(s.currentRegion);
    const stats: Array<{ label: string; value: number; total: number }> = [
      { label: 'Regiony doliny', value: s.discoveredRegions.length, total: this.data.regions.length },
      { label: 'Wnętrza budynków', value: s.visitedInteriors.length, total: this.data.interiors.length },
      { label: 'Artefakty', value: s.collectedArtifacts.length, total: this.data.artifacts.length },
      { label: 'Echa', value: s.heardEchoes.length, total: this.data.echoes.length },
      { label: 'Punkty terenowe', value: s.inspectedPois.length, total: this.data.pois.length },
      { label: 'Śluzy', value: s.activatedSluices.length, total: this.data.sluices.length },
      { label: 'Zeznania', value: s.solvedTestimonies.length, total: this.data.testimonies.length },
      { label: 'Rozmówieni mieszkańcy', value: s.talkedNpcs.length, total: this.data.npcs.length },
      { label: 'Odebrane audycje', value: s.heardStations.length, total: this.data.radioStations.length },
      { label: 'Wyłowione skrzynie', value: s.progression.salvagedSpots.length, total: SALVAGE_SPOTS.length },
      {
        label: 'Wątki poboczne',
        value: this.data.sideQuests.filter((q) => s.completedQuests.includes(q.id)).length,
        total: this.data.sideQuests.length,
      },
    ];

    const statsHtml = stats
      .map((st) => {
        const pct = st.total > 0 ? Math.round((st.value / st.total) * 100) : 0;
        return `
          <div class="stat-row">
            <div class="stat-row__head"><span>${escapeHtml(st.label)}</span><strong>${st.value} / ${st.total}</strong></div>
            <div class="progress" role="presentation"><span style="width:${pct}%"></span></div>
          </div>`;
      })
      .join('');

    const visited = s.visitedInteriors
      .map((id) => this.interiorById.get(id))
      .filter((i): i is InteriorDef => !!i);
    const visitedHtml =
      visited.length === 0
        ? `<p class="page-footnote">Nie odwiedziłeś jeszcze żadnego wnętrza. Drzwi budynków są oznakowane na mapie.</p>`
        : `<ul class="visited-list">${visited
            .map(
              (i) =>
                `<li><span>${escapeHtml(i.name)}</span><small>${escapeHtml(i.subtitle)} · ${escapeHtml(this.regionName(i.region))}</small></li>`,
            )
            .join('')}</ul>`;

    const questsHtml =
      this.data.sideQuests.length === 0
        ? `<p class="page-footnote">Brak zapisanych wątków pobocznych.</p>`
        : this.data.sideQuests
            .map((quest) => {
              const req = quest.requiredClues ?? [];
              const got = req.filter((id) => this.hasClue(id, s)).length;
              const done =
                s.completedQuests.includes(quest.id) ||
                (req.length > 0 && got >= req.length);
              const pct = req.length > 0 ? Math.round((got / req.length) * 100) : done ? 100 : 0;
              const tracked = !done && s.trackedQuestId === quest.id;
              return `
                <article class="quest-card${done ? ' is-done' : ''}${tracked ? ' is-tracked' : ''}" style="${tracked ? 'border-color:#8b5e1a;box-shadow:0 0 0 1px rgba(139,94,26,.35)' : ''}">
                  <div class="quest-card__head">
                    <h5>${escapeHtml(quest.title)}</h5>
                    <span class="quest-card__status">${done ? 'UKOŃCZONY' : tracked ? 'ŚLEDZONE' : 'W TOKU'}</span>
                  </div>
                  <p class="quest-card__meta">${escapeHtml(this.npcName(quest.giverNpc))} · ${escapeHtml(this.regionName(quest.region))}</p>
                  <p class="quest-card__desc">${escapeHtml(done ? quest.completionText : quest.description)}</p>
                  <div class="quest-card__progress">
                    <div class="progress" role="presentation"><span style="width:${pct}%"></span></div>
                    <span class="quest-card__count">${got} / ${req.length} poszlak</span>
                    ${!done ? `<button type="button" class="ink-btn" data-action="track-quest" data-quest-id="${escapeHtml(quest.id)}" style="margin-left:auto;padding:3px 9px;font-size:11px">${tracked ? 'Przestań śledzić' : 'Śledź zadanie'}</button>` : ''}
                  </div>
                </article>`;
            })
            .join('');

    const radioHtml =
      this.data.radioStations.length === 0
        ? `<p class="page-footnote">Eter milczy — brak zapisanych częstotliwości.</p>`
        : `<ul class="radio-log">
            ${this.data.radioStations
              .map((st) => {
                const heard = s.heardStations.includes(st.id);
                const meta = [
                  SIGNAL_TYPE_LABELS[st.signalType] ?? st.signalType,
                  st.year,
                  st.regionHint ? this.regionName(st.regionHint) : '',
                ]
                  .filter(Boolean)
                  .join(' · ');
                return `<li class="radio-log__item${heard ? ' is-heard' : ''}">
                  <span class="radio-log__freq">${heard ? `${formatFreq(st.freqMhz)} MHz` : '· · ·'}</span>
                  <div class="radio-log__body">
                    <span class="radio-log__name">${heard ? escapeHtml(st.name) : 'szum · nieodkryta audycja'}</span>
                    ${heard ? `<small>${escapeHtml(meta)}</small>` : ''}
                  </div>
                  <span class="radio-log__mark" aria-hidden="true">${heard ? '●' : '○'}</span>
                </li>`;
              })
              .join('')}
          </ul>
          <p class="page-footnote">Odebrano ${s.heardStations.length} z ${this.data.radioStations.length} audycji. ${IS_MOBILE ? 'Radio znajdziesz w menu.' : 'Szukaj nośnej w eterze klawiszem <kbd>F</kbd>.'}</p>`;

    const activeStory = s.activeStoryline ?? 'main';
    const storiesHtml = this.store.exploration
      ? ''
      : `<h4 class="section-label">Historie</h4>
        <ul class="story-list">${(Object.keys(STORY_TITLES) as StorylineId[])
          .map((id) => {
            const active = id === activeStory;
            const done = isStoryFinished(id, s);
            return `<li class="story-list__row${active ? ' is-active' : ''}">
              <span class="story-list__name">${escapeHtml(STORY_TITLES[id])}<small>${done ? 'ukończona' : active ? 'w toku' : 'do rozegrania'}</small></span>
              ${active ? '<span class="story-list__here">Tu jesteś</span>' : `<button type="button" class="ink-btn" data-action="switch-story" data-story="${id}">Przejdź</button>`}
            </li>`;
          })
          .join('')}</ul>
        <p class="page-footnote">Przejście przenosi na miejsce tej historii. Ekwipunek, auta, pieniądze i postępy zostają.</p>`;

    const recap = storyRecap(activeStory, s, isStoryFinished(activeStory, s));
    const recapHtml = this.store.exploration
      ? ''
      : `<h4 class="section-label">Notatnik śledztwa</h4>
        <div class="recap">
          ${recap.paragraphs.map((p) => `<p>${escapeHtml(p)}</p>`).join('')}
          <p class="recap__open">${escapeHtml(recap.closing)}</p>
        </div>`;

    const unlockedAch = s.progression.unlockedAchievements ?? [];
    const achCount = ACHIEVEMENTS.filter((a) => unlockedAch.includes(a.id)).length;
    const achievementsHtml =
      ACHIEVEMENTS.length === 0
        ? `<p class="page-footnote">Brak zdefiniowanych odznaczeń Instytutu.</p>`
        : `<div class="achievements-grid">
            ${ACHIEVEMENTS.map((ach) => {
              const unlocked = unlockedAch.includes(ach.id);
              return `
                <article class="achievement-card${unlocked ? ' is-unlocked' : ' is-locked'}">
                  <div class="achievement-card__head">
                    <h5>${escapeHtml(ach.title)}</h5>
                    <span class="achievement-card__stamp">${unlocked ? escapeHtml(ach.stamp) : 'Brak'}</span>
                  </div>
                  <p class="achievement-card__desc">${escapeHtml(ach.description)}</p>
                  ${unlocked ? `<small class="achievement-card__date">Nadano · 1987</small>` : ''}
                </article>`;
            }).join('')}
          </div>`;

    const left = `
      <section class="journal__page journal__page--left">
        ${this.pageHead('Kronika ekspedycji', 'Pomiary terenowe')}
        ${recapHtml}
        ${storiesHtml}
        <div class="stats">${statsHtml}</div>
        <div class="time-card">
          <span class="hud-label">CZAS WYPRAWY</span>
          <strong>${escapeHtml(formatDuration(s.playTimeSec))}</strong>
          <span>${s.endingReached ? 'Epilog zapisany' : 'Ekspedycja w toku'}</span>
          ${s.progression.ngPlusCount > 0 ? `<span class="time-card__ng">Archiwum 1988 · Pętla #${s.progression.ngPlusCount}</span>` : ''}
        </div>
        <h4 class="section-label">Wątki poboczne · ${this.data.sideQuests.filter((q) => s.completedQuests.includes(q.id)).length} / ${this.data.sideQuests.length}</h4>
        <div class="quest-list">${questsHtml}</div>
        <h4 class="section-label">Odwiedzone wnętrza</h4>
        ${visitedHtml}
      </section>
    `;

    const right = `
      <section class="journal__page journal__page--right">
        ${this.pageHead('Pomiary i pieczęcie', 'Stan na rok 1987')}
        <div class="gauge-big" role="img" aria-label="Poziom rzeki: ${escapeHtml(water.meter)}, ${escapeHtml(water.title)}">
          <span class="hud-label">POZIOM RZEKI</span>
          <strong>${escapeHtml(water.meter)}</strong>
          <span class="gauge-big__title">${escapeHtml(water.title)}</span>
          <div class="gauge-big__bar" aria-hidden="true"><i style="--level:${((3 - s.waterLevel) / 3) * 100}%"></i></div>
          <div class="gauge-big__ticks" aria-hidden="true"><span>+4,8</span><span>+2,3</span><span>+0,2</span><span>-2,4</span></div>
        </div>
        <dl class="meta-list">
          <div><dt>Bieżąca pozycja</dt><dd>${escapeHtml(locationName)}</dd></div>
          <div><dt>Kodeks</dt><dd>${s.solvedTestimonies.length} z ${this.data.testimonies.length} zeznań</dd></div>
          <div><dt>Odpływy</dt><dd>${s.activatedSluices.length} z ${this.data.sluices.length} śluz otwartych</dd></div>
          <div><dt>Pogoda</dt><dd>${escapeHtml(WEATHER_LABELS[s.weather] ?? s.weather)}</dd></div>
          <div><dt>Archiwum</dt><dd>Stary Przypław · MCMLXXXVII</dd></div>
        </dl>
        <h4 class="section-label">Odznaczenia Instytutu · ${achCount} / ${ACHIEVEMENTS.length}</h4>
        ${achievementsHtml}
        <h4 class="section-label">Odebrane audycje radiowe · ${s.heardStations.length} / ${this.data.radioStations.length}</h4>
        ${radioHtml}
        <blockquote class="chronicle-quote">„Woda opada tylko wtedy, gdy pamiętasz.”</blockquote>
        <p class="page-intro">Szkicownik zapisuje się sam po każdej zmianie. Możesz też domknąć go pieczęcią i wrócić na chwilę na groblę.</p>
        <div class="chronicle-actions">
          <button type="button" class="ink-btn ink-btn--primary" data-action="chronicle-save">Zapisz szkicownik</button>
          <button type="button" class="ink-btn" data-action="chronicle-menu">Powrót do menu</button>
        </div>
        ${this.saveFileHtml()}
        ${this.chronicleNotice ? `<p class="deduction-feedback deduction-feedback--ok" role="status">${escapeHtml(this.chronicleNotice)}</p>` : ''}
        <p class="page-footnote">Nowa ekspedycja jest dostępna z menu głównego.</p>
      </section>
    `;

    return `<div class="journal__spread">${left}${right}</div>`;
  }

  // ── Zakładka V: Postać i Broń ────────────────────────────────────────────

  private renderCharacterTab(): string {
    const s = this.latest;
    const p = s.progression;
    const c = s.combat;
    const derived = computeDerivedStats(p);
    const prevThreshold = XP_THRESHOLDS[p.level - 1] ?? 0;
    const nextThreshold = getXpForNextLevel(p.level);
    const isMaxLevel = nextThreshold === null;
    const xpInLevel = isMaxLevel ? 1 : Math.max(0, p.xp - prevThreshold);
    const xpSpan = isMaxLevel ? 1 : Math.max(1, nextThreshold - prevThreshold);
    const xpPct = isMaxLevel ? 100 : clamp((xpInLevel / xpSpan) * 100, 0, 100);
    const dmgPct = Math.round(derived.damageMult * 100);
    const speedPct = Math.round(derived.speedMult * 100);
    const hpCur = Math.max(0, Math.round(c.hp));
    const hpMax = Math.max(1, Math.round(c.maxHp));
    const lampCur = Math.max(0, Math.round(c.lampEnergy));
    const lampMax = Math.max(1, Math.round(c.maxLampEnergy));
    const totalEnemies = ENEMY_SPAWNS.length;
    const defeatedCount = p.defeatedEnemies.length;
    const hasSp = p.skillPoints > 0;

    const skillsHtml = SKILL_ORDER.map((key) => {
      const def = SKILLS[key];
      const rank = p.skills[key] ?? 0;
      const maxed = rank >= def.maxRank;
      const canUpgrade = hasSp && !maxed;
      const pips = Array.from({ length: def.maxRank }, (_, i) =>
        `<i class="skill-pip${i < rank ? ' is-filled' : ''}" aria-hidden="true"></i>`,
      ).join('');
      return `
        <article class="skill-card${maxed ? ' is-maxed' : ''}">
          <div class="skill-card__head">
            <div>
              <h4>${escapeHtml(def.name)}</h4>
              <span class="skill-card__bonus">${escapeHtml(def.shortBonus)}</span>
            </div>
            <div class="skill-card__rank" aria-label="Ranga ${rank} z ${def.maxRank}">
              <span class="skill-pips">${pips}</span>
              <small>${rank}/${def.maxRank}</small>
            </div>
          </div>
          <p class="skill-card__desc">${escapeHtml(def.description)}</p>
          <div class="skill-card__foot">
            <button
              type="button"
              class="skill-upgrade-btn${canUpgrade ? ' is-available' : ''}"
              data-action="skill-upgrade"
              data-skill-key="${key}"
              ${canUpgrade ? '' : 'disabled'}
            >${maxed ? 'Maksimum' : '+ Rozwiń'}</button>
          </div>
        </article>
      `;
    }).join('');

    const explo = this.store.exploration;
    const saltDust = p.saltDust ?? 0;
    const canCraftAmmo = explo || (saltDust >= CRAFT_RECIPES.ammo.cost && p.ammo < derived.maxAmmo);
    const canCraftHeal = explo || (saltDust >= CRAFT_RECIPES.heal.cost && p.heals < derived.maxHeals);
    const tierRoman = ['', 'I', 'II', 'III'];

    const weaponsHtml = WEAPON_ORDER.map((id) => {
      const def = WEAPONS[id];
      const unlocked = p.unlockedWeapons.includes(id);
      const active = unlocked && p.activeWeapon === id;
      const tier = Math.max(1, Math.min(3, p.weaponTiers?.[id] ?? 1));
      const tierLabel = WEAPON_TIER_LABELS[id]?.[tier - 1] ?? '';
      const eff = getEffectiveWeaponStats(id, p);
      const upgradeCost = tier < 3 ? WEAPON_UPGRADE_COSTS[tier] : null;
      const canUpgradeWeapon = unlocked && upgradeCost !== null && saltDust >= upgradeCost;

      const tags: string[] = [
        `Obraż.: ${eff.damage}`,
        `Zasięg: ${def.range} m`,
        `Odn.: ${eff.cooldownSec.toFixed(2).replace('.', ',')} s`,
      ];
      if (def.stunSec > 0) {
        const stunTotal = def.stunSec + (def.kind === 'flash' ? derived.stunBonusSec : 0);
        tags.push(`Ogłusz.: ${stunTotal.toFixed(1).replace('.', ',')} s`);
      }
      if (def.burnDamage) tags.push(`Ogień: +${def.burnDamage}`);
      if (def.energyCost) tags.push(`Energia: ${def.energyCost}`);
      if (def.usesAmmo) tags.push(`Amunicja: ${p.ammo}/${derived.maxAmmo}`);

      return `
        <article class="weapon-card${active ? ' is-active' : ''}${unlocked ? '' : ' is-locked'}">
          <div class="weapon-card__head">
            <kbd>${def.slot}</kbd>
            <div class="weapon-card__title">
              <h4>${escapeHtml(def.name)}</h4>
              <span class="weapon-card__kind">
                ${def.kind === 'melee' ? 'Broń biała' : def.kind === 'flash' ? 'Impuls solny' : 'Broń dystansowa'}
                ${unlocked ? ` · <b class="weapon-tier-badge">Poz. ${tierRoman[tier]}${tierLabel ? ` — ${escapeHtml(tierLabel)}` : ''}</b>` : ''}
              </span>
            </div>
            ${
              unlocked
                ? `<button type="button" class="weapon-equip-btn${active ? ' is-active' : ''}" data-action="weapon-equip" data-weapon-id="${id}" ${active ? 'disabled' : ''}>${active ? 'Aktywna' : 'Wybierz'}</button>`
                : `<span class="weapon-card__lock">Poz. ${def.unlockLevel}</span>`
            }
          </div>
          <p class="weapon-card__desc">${escapeHtml(def.description)}</p>
          <div class="weapon-card__stats">${tags.map((t) => `<span>${escapeHtml(t)}</span>`).join('')}</div>
          ${
            unlocked
              ? `<div class="weapon-card__foot">
                  <button
                    type="button"
                    class="weapon-upgrade-btn${canUpgradeWeapon ? ' is-available' : ''}"
                    data-action="weapon-upgrade"
                    data-weapon-id="${id}"
                    ${canUpgradeWeapon ? '' : 'disabled'}
                  >${upgradeCost === null ? 'Maks. III' : `Ulepsz (${upgradeCost} Pyłu)`}</button>
                </div>`
              : ''
          }
        </article>
      `;
    }).join('');

    return `
      <div class="journal__spread journal__spread--character">
        <section class="journal__page journal__page--left">
          ${this.pageHead('Karta Hydrologa', `POZIOM ${p.level}`)}
          <div class="char-banner">
            <div class="char-banner__lvl">
              <span class="char-banner__num">${p.level}</span>
              <small>POZ.</small>
            </div>
            <div class="char-banner__xp">
              <div class="char-banner__xp-head">
                <strong>Doświadczenie (XP)</strong>
                <span>${isMaxLevel ? `${p.xp} · MAKS.` : `${p.xp} / ${nextThreshold}`}</span>
              </div>
              <div class="char-xp-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${xpSpan}" aria-valuenow="${xpInLevel}">
                <i style="width:${xpPct.toFixed(1)}%"></i>
              </div>
              <div class="char-banner__pts${hasSp ? ' is-active' : ''}">
                <span>Punkty rozwoju:</span>
                <strong>${p.skillPoints}</strong>
              </div>
            </div>
          </div>

          <div class="char-stats">
            <div class="char-stat"><span>Maks. HP</span><strong>${hpCur} / ${hpMax}</strong></div>
            <div class="char-stat"><span>Obrażenia</span><strong>${dmgPct}%</strong></div>
            <div class="char-stat"><span>Latarnia</span><strong>${lampCur} / ${lampMax}</strong></div>
            <div class="char-stat"><span>Regen. lampy</span><strong>${derived.lampRegenPerSec.toFixed(1).replace('.', ',')}/s</strong></div>
            <div class="char-stat"><span>Szybkość</span><strong>${speedPct}%</strong></div>
            <div class="char-stat"><span>Unik [C]</span><strong>${derived.dodgeCooldownSec.toFixed(2).replace('.', ',')} s</strong></div>
            <div class="char-stat"><span>Amunicja</span><strong>${explo ? '∞' : `${p.ammo} / ${derived.maxAmmo}`}</strong></div>
            <div class="char-stat"><span>Zioła [H]</span><strong>${explo ? '∞' : `${p.heals} / ${derived.maxHeals}`}</strong></div>
          </div>

          <h4 class="char-section-title">Umiejętności terenowe</h4>
          <div class="skill-list">${skillsHtml}</div>
        </section>

        <section class="journal__page journal__page--right">
          ${this.pageHead('Uzbrojenie i Zjawy', `POKONANE: ${defeatedCount} / ${totalEnemies}`)}
          <div class="enemy-tally">
            <span class="enemy-tally__label">Pokonane zjawy doliny</span>
            <div class="enemy-tally__bar"><i style="width:${clamp((defeatedCount / Math.max(1, totalEnemies)) * 100, 0, 100).toFixed(1)}%"></i></div>
            <strong class="enemy-tally__val">${defeatedCount} / ${totalEnemies}</strong>
          </div>
          <div class="workshop-box">
            <div class="workshop-box__head">
              <div>
                <h4 class="workshop-box__title">Warsztat Polowy Hydrologa</h4>
                <small class="workshop-box__sub">Przeróbka kryształów soli na flary, bełty i okłady</small>
              </div>
              <div class="workshop-salt">
                <span>Pył Solny</span>
                <strong>${explo ? '∞' : saltDust}</strong>
              </div>
            </div>
            <div class="workshop-actions">
              <button
                type="button"
                class="workshop-btn${canCraftAmmo ? ' is-available' : ''}"
                data-action="craft-ammo"
                ${canCraftAmmo ? '' : 'disabled'}
              >Wytwórz flary/bełty (${CRAFT_RECIPES.ammo.cost} Pyłu → +${CRAFT_RECIPES.ammo.amount})</button>
              <button
                type="button"
                class="workshop-btn${canCraftHeal ? ' is-available' : ''}"
                data-action="craft-heal"
                ${canCraftHeal ? '' : 'disabled'}
              >Wytwórz Zioła (${CRAFT_RECIPES.heal.cost} Pyłu → +${CRAFT_RECIPES.heal.amount})</button>
            </div>
          </div>
          <h4 class="char-section-title">Arsenał hydrologa</h4>
          <div class="weapon-list">${weaponsHtml}</div>
        </section>
      </div>
    `;
  }

  private handleSelectWeapon(id: WeaponId): void {
    if (!WEAPON_ORDER.includes(id)) return;
    if (!this.latest.progression.unlockedWeapons.includes(id)) return;
    this.audio.playUiClick();
    if (this.callbacks.onSelectWeapon) {
      this.callbacks.onSelectWeapon(id);
    } else {
      this.store.selectWeapon(id);
    }
  }

  private handleUseHeal(): void {
    if (this.callbacks.onUseHeal) {
      this.callbacks.onUseHeal();
      return;
    }
    const res = this.store.useHeal();
    if (res.healed) {
      this.audio.playHeal();
      this.showToast({
        kicker: 'ZIOŁA LECZNICZE',
        text: `Opatrzono rany (+45 HP). Stan: ${Math.round(res.newHp)} HP.`,
        variant: 'clue',
        duration: 2800,
      });
    } else {
      this.audio.playUiClick();
    }
  }

  private handleUpgradeSkill(key: SkillKey): void {
    if (!SKILL_ORDER.includes(key)) return;
    if (this.callbacks.onUpgradeSkill) {
      this.callbacks.onUpgradeSkill(key);
      return;
    }
    const ok = this.store.upgradeSkill(key);
    if (ok) {
      this.audio.playClueFound();
    }
  }

  private handleCraftAmmo(): void {
    if (this.callbacks.onCraftAmmo) {
      this.callbacks.onCraftAmmo();
      return;
    }
    const ok = this.store.craftAmmo();
    if (ok) {
      this.audio.playCraft();
      this.showToast({
        kicker: 'WARSZTAT POLOWY',
        text: `Wytworzono +${CRAFT_RECIPES.ammo.amount} flar/bełtów.`,
        variant: 'clue',
        duration: 2400,
      });
    } else {
      this.audio.playUiClick();
    }
  }

  private handleCraftHeal(): void {
    if (this.callbacks.onCraftHeal) {
      this.callbacks.onCraftHeal();
      return;
    }
    const ok = this.store.craftHeal();
    if (ok) {
      this.audio.playCraft();
      this.showToast({
        kicker: 'WARSZTAT POLOWY',
        text: `Przygotowano +${CRAFT_RECIPES.heal.amount} ziołowych okładów.`,
        variant: 'clue',
        duration: 2400,
      });
    } else {
      this.audio.playUiClick();
    }
  }

  private handleUpgradeWeapon(id: WeaponId): void {
    if (!WEAPON_ORDER.includes(id)) return;
    if (this.callbacks.onUpgradeWeapon) {
      this.callbacks.onUpgradeWeapon(id);
      return;
    }
    const res = this.store.upgradeWeapon(id);
    if (res.upgraded) {
      this.audio.playCraft();
      const label = WEAPON_TIER_LABELS[id]?.[res.newTier - 1] ?? `Poziom ${res.newTier}`;
      this.showToast({
        kicker: 'ULEPSZENIE BRONI',
        title: WEAPONS[id].name,
        text: `Modyfikacja: ${label}.`,
        variant: 'testimony',
        duration: 3000,
      });
    } else {
      this.audio.playUiClick();
    }
  }

  private handleRespawn(): void {
    this.audio.playUiClick();
    if (this.callbacks.onRespawn) {
      this.callbacks.onRespawn();
    } else {
      this.store.respawnAtCamp();
    }
  }

  private saveFileHtml(): string {
    if (this.store.exploration) return '';
    const auto = this.callbacks.getAutosave?.();
    return `<h4 class="section-label">Zapis w pliku</h4>
        <p class="page-intro">Plik .json zawiera cały postęp. Przyda się jako kopia albo do przeniesienia gry na inny komputer.</p>
        <div class="chronicle-actions">
          <button type="button" class="ink-btn" data-action="file-save">Zapisz do pliku</button>
          <button type="button" class="ink-btn" data-action="file-load">Wczytaj z pliku</button>
          ${auto?.available ? `<button type="button" class="ink-btn" data-action="file-autosave">${auto.file ? 'Wyłącz autozapis' : 'Autozapis do pliku'}</button>` : ''}
        </div>
        ${auto?.file ? `<p class="page-footnote">Gra co minutę zapisuje się do „${escapeHtml(auto.file)}”, dopóki nie zamkniesz karty.</p>` : ''}`;
  }

  private saveChronicle(): void {
    if (this.store.exploration) {
      this.chronicleNotice = 'Tryb Eksploracji nie zapisuje stanu — postęp zwykłej gry pozostaje nietknięty.';
      this.audio.playUiClick();
      this.renderJournal();
      return;
    }
    const ok = this.store.saveNow();
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    this.chronicleNotice = ok
      ? `Szkicownik zapisany o ${hh}:${mm}. Możesz kontynuować wyprawę.`
      : 'Nie udało się zapisać szkicownika — pamięć przeglądarki jest niedostępna.';
    this.audio.playUiClick();
    this.renderJournal();
  }

  returnToMenu(): void {
    this.audio.playUiClick();
    if (this.store.exploration) {
      this.screen = 'title';
      this.syncOverlay();
      this.callbacks.onReturnToMenu?.();
      this.store.exitExplorationMode();
      this.latest = this.store.getSnapshot();
      this.lastEndingSeen = this.latest.endingReached;
    } else {
      this.store.saveNow();
      this.callbacks.onReturnToMenu?.();
    }
    this.showTitle();
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Radio krótkofalowe H-87
  // ───────────────────────────────────────────────────────────────────────────

  private radioRef<T extends HTMLElement>(ref: string): T | null {
    return this.radioEl.querySelector<T>(`[data-ref="${ref}"]`);
  }

  private cacheRadioRefs(): void {
    this.radioSlider = null;
    this.radioFreqEl = null;
    this.radioNeedleEl = null;
    this.radioBarsEl = null;
    this.radioSignalTxtEl = null;
    this.radioLiveEl = null;
    this.radioStationEl = null;
    this.radioHeardMarksEl = null;
    this.radioHeardCountEl = null;
    this.radioPrevBtn = null;
    this.radioNextBtn = null;
    if (!this.radioEl.firstElementChild) return;
    this.radioSlider = this.radioRef<HTMLInputElement>('radioSlider');
    this.radioFreqEl = this.radioRef<HTMLElement>('radioFreq');
    this.radioNeedleEl = this.radioRef<HTMLElement>('radioNeedle');
    this.radioBarsEl = this.radioRef<HTMLElement>('radioBars');
    this.radioSignalTxtEl = this.radioRef<HTMLElement>('radioSignalTxt');
    this.radioLiveEl = this.radioRef<HTMLElement>('radioLive');
    this.radioStationEl = this.radioRef<HTMLElement>('radioStation');
    this.radioHeardMarksEl = this.radioRef<HTMLElement>('radioHeardMarks');
    this.radioHeardCountEl = this.radioRef<HTMLElement>('radioHeardCount');
    this.radioPrevBtn = this.radioRef<HTMLButtonElement>('radioPrev');
    this.radioNextBtn = this.radioRef<HTMLButtonElement>('radioNext');
  }

  private renderRadio(): void {
    const freq = clamp(this.latest.radioFreqMhz, RADIO_MIN_MHZ, RADIO_MAX_MHZ);
    const ticks: string[] = [];
    const labels: string[] = [];
    for (let i = 0; i <= 41; i++) {
      const f = RADIO_MIN_MHZ + i * 0.5;
      const pct = ((f - RADIO_MIN_MHZ) / (RADIO_MAX_MHZ - RADIO_MIN_MHZ)) * 100;
      const isWhole = Math.abs(f - Math.round(f)) < 1e-6;
      ticks.push(`<span class="radio__tick${isWhole ? ' is-major' : ''}" style="left:${pct}%"></span>`);
      // ostatnia etykieta (108) jest dosunięta do krawędzi, więc 107 już się nie mieści
      if (isWhole && Math.round(f) !== Math.round(RADIO_MAX_MHZ) - 1) {
        const n = Math.round(f);
        labels.push(`<span class="radio__dial-label${n % 2 !== 0 ? ' is-odd' : ''}${n === Math.round(RADIO_MAX_MHZ) ? ' is-last' : ''}" style="left:${pct}%">${n}</span>`);
      }
    }
    const bars = Array.from({ length: 10 }, () => '<i></i>').join('');
    const pct = ((freq - RADIO_MIN_MHZ) / (RADIO_MAX_MHZ - RADIO_MIN_MHZ)) * 100;

    this.radioEl.innerHTML = `
      <div class="radio" role="dialog" aria-modal="true" aria-label="Radio krótkofalowe H-87">
        <header class="radio__top">
          <div class="radio__heading">
            <p class="radio__kicker">Odbiornik hydrologa · pasmo UKF · archiwum 1987</p>
            <h2 class="radio__title">Radio Krótkofalowe <span>H-87</span></h2>
          </div>
          <button type="button" class="journal__close" data-action="radio-close" aria-label="Zamknij radio">
            <kbd>F</kbd><kbd>Esc</kbd><span>Zamknij</span>
          </button>
        </header>

        <div class="radio__case">
          <div class="radio__grille" aria-hidden="true">
            <div class="radio__grille-dots"></div>
            <div class="radio__grille-plate">
              <span>ZAKŁADY TELE-RADIOMECHANICZNE</span>
              <strong>H-87</strong>
              <small>WARSZAWA · 1987</small>
            </div>
          </div>

          <div class="radio__face">
            <div class="radio__scalehead">
              <span>SKALA STROJENIA · 87,5 — 108,0 MHz</span>
              <span class="radio__live" data-ref="radioLive" data-state="static"><i aria-hidden="true"></i><span>SZUM ETERU</span></span>
            </div>

            <div class="radio__dial">
              <div class="radio__scale">
                <div class="radio__dial-ticks" aria-hidden="true">
                  ${ticks.join('')}
                  ${labels.join('')}
                  <span class="radio__dial-unit" aria-hidden="true">MHz</span>
                </div>
                <div class="radio__heard-marks" data-ref="radioHeardMarks" aria-hidden="true"></div>
                <div class="radio__needle" data-ref="radioNeedle" style="left:${pct}%"><i></i></div>
                <input type="range" class="radio__slider" data-ref="radioSlider"
                  min="${RADIO_MIN_MHZ}" max="${RADIO_MAX_MHZ}" step="0.1" value="${freq.toFixed(1)}"
                  aria-label="Częstotliwość radiowa w MHz. Strojenie klawiszami [ i ]." />
              </div>
            </div>

            <div class="radio__controls">
              <button type="button" class="radio__step" data-ref="radioPrev" data-action="radio-step" data-delta="-0.1" aria-label="Zmień częstotliwość o minus 0,1 MHz">
                <kbd>[</kbd><span>−0,1</span>
              </button>
              <div class="radio__readout">
                <span class="radio__readout-label">CZĘSTOTLIWOŚĆ</span>
                <strong data-ref="radioFreq">${formatFreq(freq)}</strong>
                <span class="radio__readout-unit">MHz</span>
              </div>
              <button type="button" class="radio__step" data-ref="radioNext" data-action="radio-step" data-delta="0.1" aria-label="Zmień częstotliwość o plus 0,1 MHz">
                <span>+0,1</span><kbd>]</kbd>
              </button>
              <div class="radio__signal" aria-label="Wskaźnik siły sygnału">
                <span class="radio__signal-label">SIŁA SYGNAŁU</span>
                <div class="radio__bars" data-ref="radioBars">${bars}</div>
                <span class="radio__signal-txt" data-ref="radioSignalTxt">—</span>
              </div>
            </div>

            <div class="radio__screen" data-ref="radioStation" aria-live="polite"></div>
          </div>
        </div>

        <footer class="radio__foot">
          <span><kbd>[</kbd> <kbd>]</kbd> strojenie · przeciągnij skalę · <kbd>F</kbd>/<kbd>Esc</kbd> zamknij</span>
          <span data-ref="radioHeardCount">Odebrane audycje: 0 / ${this.data.radioStations.length}</span>
        </footer>
      </div>
    `;
    this.cacheRadioRefs();
  }

  private clearRadioTyping(): void {
    if (this.radioTypingTimer !== null) {
      clearTimeout(this.radioTypingTimer);
      this.radioTypingTimer = null;
    }
    this.radioTypingFull = '';
    this.radioTypingIndex = 0;
    this.radioTypingEl = null;
  }

  /** Zamyka radio bez dotykania UI (używane też przy przejściach ekranów). */
  private shutdownRadio(): void {
    this.radioOpen = false;
    this.radioShownStationId = null;
    this.clearRadioTyping();
    this.radioEl.innerHTML = '';
    this.cacheRadioRefs();
    this.audio.setRadioAudio(false, 0);
  }

  private radioInfoAt(freq: number): { station: RadioStationDef | null; strength: number; dist: number } {
    let nearest: RadioStationDef | null = null;
    let best = Number.POSITIVE_INFINITY;
    for (const st of this.data.radioStations) {
      // Częstotliwości są w krokach 0,1 MHz — zaokrąglamy różnicę, by ±0,4 MHz
      // działało dokładnie także na krawędziach (np. 94,6 ± 0,4 = 95,0).
      const d = Math.abs(Math.round((st.freqMhz - freq) * 10) / 10);
      if (d < best) {
        best = d;
        nearest = st;
      }
    }
    if (!nearest) return { station: null, strength: 0, dist: Number.POSITIVE_INFINITY };
    const strength = clamp(1 - best / 0.65, 0, 1);
    return {
      station: best <= RADIO_TOLERANCE_MHZ ? nearest : null,
      strength,
      dist: best,
    };
  }

  private startRadioTyping(text: string, animate: boolean): void {
    this.clearRadioTyping();
    if (!this.radioStationEl) return;
    const el = this.radioStationEl.querySelector<HTMLElement>('[data-ref="radioTranscript"]');
    if (!el) return;
    const reduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.radioTypingFull = text;
    this.radioTypingEl = el;
    el.classList.remove('is-typing');
    if (!animate || reduced || text.length === 0) {
      this.radioTypingIndex = text.length;
      el.textContent = text;
      return;
    }
    this.radioTypingIndex = 0;
    el.textContent = '';
    el.classList.add('is-typing');
    const step = (): void => {
      this.radioTypingTimer = null;
      if (!this.radioOpen || !this.radioTypingEl) return;
      const next = Math.min(this.radioTypingFull.length, this.radioTypingIndex + 2);
      this.radioTypingIndex = next;
      this.radioTypingEl.textContent = this.radioTypingFull.slice(0, next);
      if (next < this.radioTypingFull.length) {
        this.radioTypingTimer = setTimeout(step, 26);
      } else {
        this.radioTypingEl.classList.remove('is-typing');
      }
    };
    this.radioTypingTimer = setTimeout(step, 160);
  }

  private updateRadioHeardVisuals(): void {
    const s = this.latest;
    if (this.radioHeardMarksEl) {
      this.radioHeardMarksEl.innerHTML = this.data.radioStations
        .filter((st) => s.heardStations.includes(st.id))
        .map((st) => {
          const pct = ((st.freqMhz - RADIO_MIN_MHZ) / (RADIO_MAX_MHZ - RADIO_MIN_MHZ)) * 100;
          return `<span class="radio__heard-mark" style="left:${pct}%" title="${escapeHtml(st.name)}"></span>`;
        })
        .join('');
    }
    if (this.radioHeardCountEl) {
      this.radioHeardCountEl.textContent = `Odebrane audycje: ${s.heardStations.length} / ${this.data.radioStations.length}`;
    }
    const badge = this.radioStationEl?.querySelector<HTMLElement>('[data-ref="radioBadge"]');
    if (badge && this.radioShownStationId) {
      const heard = s.heardStations.includes(this.radioShownStationId);
      badge.textContent = heard ? 'ZAPISANA W KODEKSIE' : 'NOWA AUDYCJA';
      badge.classList.toggle('is-new', !heard);
    }
  }

  private updateRadioUI(force = false): void {
    if (!this.radioOpen || this.radioUpdating || !this.radioEl.firstElementChild) return;
    this.radioUpdating = true;
    try {
      const s = this.latest;
      const freq = clamp(s.radioFreqMhz, RADIO_MIN_MHZ, RADIO_MAX_MHZ);
      const info = this.radioInfoAt(freq);
      const pct = ((freq - RADIO_MIN_MHZ) / (RADIO_MAX_MHZ - RADIO_MIN_MHZ)) * 100;

      if (this.radioSlider) {
        const nextVal = freq.toFixed(1);
        if (this.radioSlider.value !== nextVal) this.radioSlider.value = nextVal;
        this.radioSlider.setAttribute(
          'aria-valuetext',
          `${formatFreq(freq)} MHz, ${info.station ? `stacja: ${info.station.name}` : 'szum eteru'}`,
        );
      }
      if (this.radioFreqEl) this.radioFreqEl.textContent = formatFreq(freq);
      if (this.radioNeedleEl) this.radioNeedleEl.style.left = `${pct}%`;

      const filled = Math.round(info.strength * 10);
      if (this.radioBarsEl) {
        const bars = this.radioBarsEl.children;
        for (let i = 0; i < bars.length; i++) {
          bars[i].classList.toggle('is-lit', i < filled);
          bars[i].classList.toggle('is-strong', i < 4 && i < filled);
        }
      }
      if (this.radioSignalTxtEl) {
        this.radioSignalTxtEl.textContent = info.station
          ? `${Math.round(info.strength * 100)}%`
          : info.strength > 0.06
            ? 'strojenie'
            : '—';
      }
      if (this.radioLiveEl) {
        const state = info.station ? 'locked' : info.strength > 0.1 ? 'tuning' : 'static';
        this.radioLiveEl.dataset.state = state;
        const label = this.radioLiveEl.querySelector<HTMLElement>('span:last-child');
        if (label) {
          label.textContent =
            state === 'locked' ? 'SYGNAŁ ZŁAPANY' : state === 'tuning' ? 'STROJENIE' : 'SZUM ETERU';
        }
      }
      if (this.radioPrevBtn) this.radioPrevBtn.disabled = freq <= RADIO_MIN_MHZ + 1e-6;
      if (this.radioNextBtn) this.radioNextBtn.disabled = freq >= RADIO_MAX_MHZ - 1e-6;

      const st = info.station;
      if (!st) {
        if (this.radioShownStationId !== null || force) {
          this.radioShownStationId = null;
          this.clearRadioTyping();
          if (this.radioStationEl) {
            this.radioStationEl.innerHTML = `
              <div class="radio__no-station">
                <span class="radio__static-mark" aria-hidden="true">≈</span>
                <div>
                  <p class="radio__station-kicker">BRAK NOŚNEJ · ${formatFreq(freq)} MHz</p>
                  <h3 class="radio__no-station-title">Sam szum eteru</h3>
                  <p class="radio__no-station-text">Przesuwaj skalę powoli — igła siły sygnału wychyla się w pobliżu nośnej. Audycję słychać w promieniu ±0,4 MHz.</p>
                </div>
              </div>`;
          }
        }
      } else {
        const changed = this.radioShownStationId !== st.id || force;
        if (changed) {
          this.radioShownStationId = st.id;
          this.clearRadioTyping();
          const wasHeard = s.heardStations.includes(st.id);
          const meta = [
            SIGNAL_TYPE_LABELS[st.signalType] ?? st.signalType,
            st.year,
            st.regionHint ? this.regionName(st.regionHint) : '',
          ]
            .filter(Boolean)
            .join(' · ');
          if (this.radioStationEl) {
            this.radioStationEl.innerHTML = `
              <div class="radio__station-head">
                <div>
                  <p class="radio__station-kicker">${escapeHtml(meta)}</p>
                  <h3 class="radio__station-name">${escapeHtml(st.name)}</h3>
                </div>
                <span class="radio__station-badge${wasHeard ? '' : ' is-new'}" data-ref="radioBadge">${wasHeard ? 'ZAPISANA W KODEKSIE' : 'NOWA AUDYCJA'}</span>
              </div>
              <p class="radio__transcript" data-ref="radioTranscript"></p>`;
          }
          this.startRadioTyping(st.transcript, !wasHeard);
        }
        if (!s.heardStations.includes(st.id)) {
          this.store.markStationHeard(st.id); // emisja od razu aktualizuje też this.latest
        }
        this.updateRadioHeardVisuals();
      }

      this.audio.setRadioAudio(true, info.strength, st ? st.signalType : 'voice');
    } finally {
      this.radioUpdating = false;
    }
  }

  private tuneRadio(freqMhz: number): void {
    if (!Number.isFinite(freqMhz)) return;
    const next = Math.round(clamp(freqMhz, RADIO_MIN_MHZ, RADIO_MAX_MHZ) * 10) / 10;
    if (next === this.latest.radioFreqMhz) return;
    this.store.setRadioFreq(next);
  }

  private stepRadio(delta: number): void {
    if (!this.radioOpen) return;
    const current = this.latest.radioFreqMhz;
    const next = Math.round(clamp(current + delta, RADIO_MIN_MHZ, RADIO_MAX_MHZ) * 10) / 10;
    if (next === current) return;
    this.tuneRadio(next);
  }

  private onInput = (event: Event): void => {
    const target = event.target as HTMLElement | null;
    if (!target || !(target instanceof HTMLInputElement)) return;
    if (!target.matches('[data-ref="radioSlider"]')) return;
    const val = Number.parseFloat(target.value);
    if (Number.isFinite(val)) this.tuneRadio(val);
  };

  // ───────────────────────────────────────────────────────────────────────────
  // Epilog
  // ───────────────────────────────────────────────────────────────────────────

  private renderEnding(ending: Omit<EndingDef, 'id'> & { id?: EndingId }, story?: StoryEnding): void {
    const s = this.latest;
    const water = WATER_LABELS[s.waterLevel] ?? WATER_LABELS[3];
    const next = this.nextStoryline();
    const prefix = story?.testimonyPrefix;
    const cases = this.data.testimonies.filter((t) => (prefix ? t.id.startsWith(prefix) : !/^(mine|cap)_test_/.test(t.id)));
    const body = [...(ending.epilogue ?? [])];
    for (const v of ending.epilogueVariants ?? []) if (s.flags[v.flag]) body[v.index] = v.text;
    const last = story?.series === 'Noc Obecności';
    const endings = story ? (last || story.series === 'Wybory w Cieniu' ? 4 : 3) : this.data.endings.length;
    const seenPrefix = last ? 'seen_final_end_' : story ? (story.series === 'Wybory w Cieniu' ? 'seen_capital_ending_' : 'seen_case2_ending_') : 'seen_ending_';
    const seen = Math.max(1, Object.keys(s.flags).filter((k) => k.startsWith(seenPrefix) && s.flags[k]).length);
    const paragraphs = body
      .map((p) => `<p>${escapeHtml(p)}</p>`)
      .join('');

    this.endingEl.innerHTML = `
      <div class="ending-screen__veil" aria-hidden="true"></div>
      <article class="ending-sheet">
        <header class="ending-sheet__head">
          <span class="ending-sheet__kicker">${story ? escapeHtml(story.kicker) : 'Historia I · epilog'}</span>
          <span class="ending-sheet__year">${story ? escapeHtml(story.place) : 'Stary Przypław'} · 1987</span>
        </header>
        <h1 class="ending-sheet__title">${escapeHtml(ending.title)}</h1>
        <p class="ending-sheet__subtitle">${escapeHtml(ending.subtitle)}</p>
        <blockquote class="ending-sheet__quote">${escapeHtml(ending.quote)}</blockquote>
        <div class="ending-sheet__body">${paragraphs}</div>
        <div class="ending-sheet__seal" aria-hidden="true">
          <span>KONIEC</span>
          <small>${story ? escapeHtml(story.series) : 'Kronika Zalanych'}</small>
        </div>
        <dl class="ending-sheet__stats">
          ${story ? '' : `<div><dt>Poziom wody</dt><dd>${escapeHtml(water.title)} <small>${escapeHtml(water.meter)}</small></dd></div>`}
          <div><dt>Zeznania</dt><dd>${cases.filter((t) => s.solvedTestimonies.includes(t.id)).length} / ${cases.length}</dd></div>
          <div><dt>Poznane zakończenia</dt><dd>${seen} / ${endings}</dd></div>
          <div><dt>Artefakty i echa</dt><dd>${s.collectedArtifacts.length + s.heardEchoes.length} / ${this.data.artifacts.length + this.data.echoes.length}</dd></div>
          <div><dt>Czas wyprawy</dt><dd>${escapeHtml(formatDuration(s.playTimeSec))}</dd></div>
        </dl>
        <div class="ending-sheet__actions">
          ${last ? '' : `<button type="button" class="ink-btn ink-btn--primary" data-action="ending-next-story">Przejdź do: ${escapeHtml(STORY_TITLES[next])} (zachowaj ekwipunek)</button>`}
          ${
            story
              ? '<button type="button" class="ink-btn" data-action="ending-stay">Zostań i zwiedzaj dalej</button>'
              : '<button type="button" class="ink-btn" data-action="ending-epilogue">Przejdź się po odmienionej dolinie (Epilog)</button>'
          }
          <button type="button" class="ink-btn" data-action="ending-ngplus">Nowa Gra+ · Archiwum 1988</button>
          <button type="button" class="ink-btn" data-action="ending-menu">Powrót do menu</button>
          <button type="button" class="ink-btn" data-action="ending-new">Nowa ekspedycja</button>
        </div>
        <footer class="ending-sheet__foot">
          <span>Kodeks Zalanych · strona ostatnia</span>
          <span>Woda opada tylko wtedy, gdy pamiętasz.</span>
        </footer>
      </article>
    `;
    this.endingEl.scrollTop = 0;
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Zdarzenia UI
  // ───────────────────────────────────────────────────────────────────────────

  private onClick = (event: MouseEvent): void => {
    const target = event.target as HTMLElement | null;
    if (!target) return;

    const mapCanvas = target.closest<HTMLCanvasElement>('canvas.valley-map');
    if (mapCanvas) {
      if (this.mapDrag?.moved) {
        this.mapDrag = null;
        return;
      }
      this.handleMapClick(event);
      return;
    }
    if (target === this.journalEl && this.codexTab) {
      this.closeOverlay();
      return;
    }
    if (target === this.radioEl && this.radioOpen) {
      this.closeRadio();
      return;
    }

    const el = target.closest<HTMLElement>('[data-action]');
    if (!el || !this.root.contains(el)) return;
    const action = el.dataset.action;

    switch (action) {
      case 'title-new':
        this.askNewExpedition('main', el);
        break;
      case 'title-new-case2':
        this.askNewExpedition('case2', el);
        break;
      case 'title-new-capital':
        this.askNewExpedition('capital', el);
        break;
      case 'file-save':
        this.audio.playUiClick();
        this.fileNotice(this.callbacks.onSaveToFile?.() ?? '');
        break;
      case 'file-load':
        this.audio.playUiClick();
        void this.callbacks.onLoadFromFile?.().then((r) => {
          if (!r) return;
          if (!r.ok) this.fileNotice(r.text);
          else this.showToast({ kicker: 'Zapis z pliku', title: 'Postęp wczytany', text: r.text, duration: 6000 });
        });
        break;
      case 'file-autosave':
        this.audio.playUiClick();
        void this.callbacks.onToggleAutosave?.().then((text) => {
          if (text) this.fileNotice(text);
        });
        break;
      case 'ending-next-story': {
        this.switchStory(this.nextStoryline());
        break;
      }
      case 'switch-story': {
        const next = el.dataset.story as StorylineId | undefined;
        if (next && next in STORY_TITLES && !this.store.exploration) this.switchStory(next);
        break;
      }
      case 'ending-stay':
        this.audio.playUiClick();
        this.screen = 'game';
        this.endingEl.innerHTML = '';
        this.refreshHud(true);
        this.syncOverlay();
        this.callbacks.onStoryEndingClosed?.();
        break;
      case 'title-exploration':
        this.startExplorationMode();
        break;
      case 'title-continue':
        this.continueExpedition();
        break;
      case 'open-help':
        this.callbacks.onOpenHelp?.();
        break;
      case 'open-bench':
        this.callbacks.onOpenBenchmark?.();
        break;
      case 'hud-codex':
        this.toggleCodex();
        break;
      case 'hud-map':
        this.toggleMap();
        break;
      case 'hud-radio':
        this.toggleRadio();
        break;
      case 'hud-weather':
        this.cycleWeather();
        break;
      case 'hud-scope':
        window.dispatchEvent(new Event('sol:toggle-scope'));
        break;
      case 'hud-mute':
        this.toggleMute();
        break;
      case 'hud-character':
        this.toggleCharacterCodex();
        break;
      case 'hud-weapon':
        if (el.dataset.weaponId) this.handleSelectWeapon(el.dataset.weaponId as WeaponId);
        break;
      case 'hud-heal':
        this.handleUseHeal();
        break;
      case 'hud-respawn':
        this.handleRespawn();
        break;
      case 'skill-upgrade':
        if (el.dataset.skillKey) this.handleUpgradeSkill(el.dataset.skillKey as SkillKey);
        break;
      case 'weapon-equip':
        if (el.dataset.weaponId) this.handleSelectWeapon(el.dataset.weaponId as WeaponId);
        break;
      case 'weapon-upgrade':
        if (el.dataset.weaponId) this.handleUpgradeWeapon(el.dataset.weaponId as WeaponId);
        break;
      case 'craft-ammo':
        this.handleCraftAmmo();
        break;
      case 'craft-heal':
        this.handleCraftHeal();
        break;
      case 'radio-close':
        this.closeRadio();
        break;
      case 'radio-step':
        this.stepRadio(Number(el.dataset.delta));
        break;
      case 'toast-dismiss':
        if (el.dataset.toastId) this.dismissToast(Number(el.dataset.toastId));
        break;
      case 'journal-close':
        this.closeOverlay();
        break;
      case 'journal-tab': {
        const tab = el.dataset.tab as CodexTab | undefined;
        if (tab && TABS.some((t) => t.id === tab) && tab !== this.codexTab) {
          this.openCodex(tab);
        }
        break;
      }
      case 'clue-toggle':
        if (el.dataset.clueId) this.toggleDeductionClue(el.dataset.clueId);
        break;
      case 'deduction-clear':
        this.audio.playUiClick();
        this.deduction = { a: null, b: null, feedback: null };
        this.renderJournal();
        break;
      case 'deduction-solve':
        this.solveDeduction();
        break;
      case 'chronicle-save':
        this.saveChronicle();
        break;
      case 'chronicle-menu':
        this.returnToMenu();
        break;
      case 'track-quest': {
        const qid = el.dataset.questId ?? '';
        if (qid) {
          const next = this.store.trackedQuest === qid ? null : qid;
          this.store.setTrackedQuest(next);
          this.audio.playUiClick();
          this.renderJournal();
          this.refreshHud(true);
          if (next) {
            const q = this.data.sideQuests.find((item) => item.id === next);
            if (q) {
              this.showToast({
                kicker: 'ZADANIE POBOCZNE',
                title: `Śledzisz: ${q.title}`,
                text: 'Strzałka celu i mapa [M] prowadzą teraz do kolejnych kroków tego zadania.',
                variant: 'info',
              });
            }
          }
        }
        break;
      }
      case 'untrack-quest':
        this.store.setTrackedQuest(null);
        this.audio.playUiClick();
        this.refreshHud(true);
        break;
      case 'dialogue-choice':
        this.handleDialogueChoice(Number(el.dataset.index));
        break;
      case 'dialogue-close':
        this.closeDialogue();
        break;
      case 'ending-epilogue': {
        const endingId = this.currentEnding ?? this.latest.endingReached;
        this.audio.playUiClick();
        this.screen = 'game';
        this.currentEnding = null;
        this.endingEl.innerHTML = '';
        this.refreshHud(true);
        this.syncOverlay();
        if (endingId) this.callbacks.onEnterEpilogue?.(endingId);
        break;
      }
      case 'ending-ngplus': {
        this.audio.playUiClick();
        this.screen = 'game';
        this.currentEnding = null;
        this.endingEl.innerHTML = '';
        this.lastEndingSeen = null;
        this.refreshHud(true);
        this.syncOverlay();
        if (this.callbacks.onStartNewGamePlus) {
          this.callbacks.onStartNewGamePlus();
        } else {
          this.store.startNewGamePlus();
          this.showToast({
            kicker: 'NOWA GRA+',
            title: NG_PLUS_BANNER.title,
            text: NG_PLUS_BANNER.text,
            variant: 'echo',
            duration: 6000,
          });
        }
        break;
      }
      case 'ending-menu':
        this.returnToMenu();
        break;
      case 'ending-new':
        this.startNewExpedition();
        break;
      case 'fast-travel':
        if (el.dataset.stopId) this.travelToStop(el.dataset.stopId);
        break;
      case 'map-toggle-mode':
        this.audio.playUiClick();
        this.mapShowValleyInInterior = !this.mapShowValleyInInterior;
        this.mapBase = null;
        this.mapKey = '';
        this.mapHoverStop = null;
        this.renderJournal();
        break;
      case 'map-zoom-in':
        this.zoomMap(1.6);
        break;
      case 'map-zoom-out':
        this.zoomMap(1 / 1.6);
        break;
      case 'map-zoom-me': {
        this.audio.playUiClick();
        if (this.mapWorldScope === 'valley') this.zoomMap(1);
        this.mapView = { scale: Math.max(this.mapView?.scale ?? 0, 0.35), cx: this.latest.playerX, cz: this.latest.playerZ };
        break;
      }
      case 'map-scope-valley':
        this.audio.playUiClick();
        this.mapWorldScope = IS_MOBILE ? 'province' : 'valley';
        this.mapView = IS_MOBILE ? { scale: 0.125, cx: 0, cz: 0 } : null;
        this.mapBase = null;
        this.mapKey = '';
        this.mapHoverStop = null;
        this.renderJournal();
        break;
      case 'map-scope-province':
        this.audio.playUiClick();
        this.mapWorldScope = 'province';
        this.mapView = null;
        this.mapBase = null;
        this.mapKey = '';
        this.mapHoverStop = null;
        this.renderJournal();
        break;
      case 'map-explore-action':
        this.audio.playUiClick();
        this.mapExploreAction = el.dataset.mode === 'gps' ? 'gps' : 'teleport';
        this.renderJournal();
        break;
    }
  };

  private onMapWheel = (event: WheelEvent): void => {
    if (this.codexTab !== 'map' || this.isFloorplanActive()) return;
    if (!(event.target as HTMLElement | null)?.closest('canvas.valley-map')) return;
    event.preventDefault();
    this.zoomMap(Math.exp(clamp(-event.deltaY * (event.deltaMode === 1 ? 32 : 1), -240, 240) * 0.0022), event.clientX, event.clientY);
  };

  /** Palce na mapie (telefon): dwa przybliżają i przesuwają naraz. */
  private readonly mapTouches = new Map<number, { x: number; y: number }>();

  private onMapPointerDown = (event: PointerEvent): void => {
    this.mapDrag = null;
    if (event.isPrimary) this.mapTouches.clear();
    if (event.pointerType === 'touch' && (event.target as HTMLElement | null)?.closest('canvas.valley-map')) {
      this.mapTouches.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (this.mapTouches.size > 1) return;
    }
    if (event.button !== 0 || this.codexTab !== 'map' || this.isFloorplanActive() || !this.mapView) return;
    if (!(event.target as HTMLElement | null)?.closest('canvas.valley-map')) return;
    this.mapDrag = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
  };

  private onMapPointerUp = (event: PointerEvent): void => {
    this.mapTouches.delete(event.pointerId);
    // `moved` zostaje do zdarzenia click, żeby przeciągnięcie nie postawiło znacznika
    if (this.mapDrag && !this.mapDrag.moved) this.mapDrag = null;
    else if (this.mapDrag) this.mapDrag.id = -1;
    if (this.mapCanvas) this.mapCanvas.style.cursor = 'default';
  };

  private onPointerMove = (event: PointerEvent): void => {
    if (this.codexTab !== 'map' || !this.mapCanvas || this.isFloorplanActive()) return;
    const finger = this.mapTouches.get(event.pointerId);
    if (finger && this.mapTouches.size === 2) {
      const mid = (): { x: number; y: number; d: number } => {
        const [a, b] = [...this.mapTouches.values()];
        return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) };
      };
      const before = mid();
      finger.x = event.clientX;
      finger.y = event.clientY;
      const after = mid();
      if (before.d < 12 || after.d < 12) return;
      this.zoomMap(after.d / before.d, before.x, before.y);
      if (this.mapView) {
        const k = this.mapView.scale;
        this.mapView.cx -= (after.x - before.x) / k;
        this.mapView.cz -= (after.y - before.y) / k;
        this.mapProjection.ox += after.x - before.x;
        this.mapProjection.oy += after.y - before.y;
      }
      return;
    }
    const drag = this.mapDrag;
    if (drag && drag.id === event.pointerId && this.mapView) {
      const dx = event.clientX - drag.x;
      const dy = event.clientY - drag.y;
      if (!(event.buttons & 1)) this.mapDrag = null;
      else if (drag.moved || Math.hypot(dx, dy) > 5) {
        drag.moved = true;
        drag.x = event.clientX;
        drag.y = event.clientY;
        this.mapView.cx -= dx / this.mapView.scale;
        this.mapView.cz -= dy / this.mapView.scale;
        this.mapCanvas.style.cursor = 'grabbing';
        return;
      }
    }
    const target = event.target as HTMLElement | null;
    if (!target || !target.closest('canvas.valley-map')) {
      if (this.mapHoverStop !== null) {
        this.mapHoverStop = null;
        if (this.mapCanvas) this.mapCanvas.style.cursor = 'default';
      }
      return;
    }
    const hit = this.mapHitAt(event.clientX, event.clientY);
    const id = hit?.stop.id ?? null;
    if (id !== this.mapHoverStop) {
      this.mapHoverStop = id;
      this.mapCanvas.style.cursor = hit?.active ? 'pointer' : 'default';
    }
  };

  /** Komunikat o pliku: na ekranie tytułowym pod menu, w grze w Kronice. */
  private fileNotice(text: string): void {
    if (this.screen === 'title') {
      this.titleNotice = text;
      this.renderTitle();
    } else {
      this.chronicleNotice = text;
      this.renderJournal();
    }
  }

  /** Nowa gra kasuje jedyny zapis, więc przy większym postępie trzeba kliknąć dwa razy. */
  private askNewExpedition(storyline: StorylineId, button: HTMLElement): void {
    const save = this.store.hasSave() ? this.store.getSaveData() : null;
    const worth = save && (save.playTimeSec > 300 || save.solvedTestimonies.length > 0);
    if (!worth || this.armedNew === storyline) {
      this.armedNew = null;
      this.titleNotice = '';
      this.startNewExpedition(storyline);
      return;
    }
    this.audio.playUiClick();
    this.armedNew = storyline;
    this.titleNotice = `Nowa gra skasuje obecny postęp (${formatDuration(save.playTimeSec)}). Kliknij jeszcze raz, żeby zacząć od nowa, albo najpierw zapisz go do pliku.`;
    const action = button.dataset.action;
    this.renderTitle();
    this.titleEl.querySelector<HTMLElement>(`[data-action="${action}"]`)?.focus();
  }

  /** Wejście do gry ze stanu, który store właśnie dostał z pliku. */
  resumeLoadedSave(): void {
    this.dialogue = null;
    this.codexTab = null;
    this.currentEnding = null;
    this.deduction = { a: null, b: null, feedback: null };
    this.chronicleNotice = '';
    this.titleNotice = '';
    this.armedNew = null;
    this.dialogueEl.innerHTML = '';
    this.journalEl.innerHTML = '';
    this.endingEl.innerHTML = '';
    this.continueExpedition();
  }

  private startNewExpedition(storyline: StorylineId = 'main'): void {
    this.audio.playUiClick();
    this.dialogue = null;
    this.codexTab = null;
    this.photoMode = false;
    this.shutdownRadio();
    this.currentEnding = null;
    this.deduction = { a: null, b: null, feedback: null };
    this.chronicleNotice = '';
    this.dialogueEl.innerHTML = '';
    this.journalEl.innerHTML = '';
    this.endingEl.innerHTML = '';
    this.store.resetGame();
    this.store.setActiveStoryline(storyline);
    this.screen = 'game';
    this.latest = this.store.getSnapshot();
    this.latestHeading = this.store.getPlayerHeading();
    this.lastEndingSeen = null;
    this.lastProgressKey = this.progressKey(this.latest);
    this.refreshHud(true);
    this.syncOverlay();
    this.callbacks.onNewExpedition?.(storyline);
    // Callback mógł zmienić store (spawn, region) — dociągnij świeży stan.
    this.latest = this.store.getSnapshot();
    this.lastProgressKey = this.progressKey(this.latest);
    this.refreshHud(true);
    // Nowa ekspedycja od razu otrzymuje własny zapis (Kontynuuj po powrocie).
    this.store.saveNow();
  }

  private startExplorationMode(): void {
    this.audio.playUiClick();
    this.dialogue = null;
    this.codexTab = null;
    this.photoMode = false;
    this.shutdownRadio();
    this.currentEnding = null;
    this.deduction = { a: null, b: null, feedback: null };
    this.chronicleNotice = '';
    this.mapExploreAction = 'teleport';
    this.dialogueEl.innerHTML = '';
    this.journalEl.innerHTML = '';
    this.endingEl.innerHTML = '';
    this.store.enterExplorationMode();
    this.screen = 'game';
    this.latest = this.store.getSnapshot();
    this.latestHeading = this.store.getPlayerHeading();
    this.lastEndingSeen = null;
    this.lastProgressKey = this.progressKey(this.latest);
    this.refreshHud(true);
    this.syncOverlay();
    this.callbacks.onExplorationMode?.();
    this.latest = this.store.getSnapshot();
    this.lastProgressKey = this.progressKey(this.latest);
    this.refreshHud(true);
  }

  private continueExpedition(): void {
    this.audio.playUiClick();
    this.photoMode = false;
    this.shutdownRadio();
    this.lastAudioEnvKey = '';
    this.lastBoatAudioKey = '';
    this.screen = 'game';
    this.latest = this.store.getSnapshot();
    this.lastEndingSeen = this.latest.endingReached;
    this.lastProgressKey = this.progressKey(this.latest);
    this.refreshHud(true);
    this.syncOverlay();
    this.callbacks.onContinue?.();
    this.latest = this.store.getSnapshot();
    this.lastProgressKey = this.progressKey(this.latest);
    this.syncAudioEnvironment(this.latest);
    this.syncBoatAudio(this.latest);
    this.refreshHud(true);
    if (this.latest.endingReached) {
      this.showEnding(this.latest.endingReached);
    }
  }

  private toggleMute(): void {
    const next = !this.audio.isMuted;
    if (!next) {
      this.audio.setMuted(false);
      void this.audio.init();
    } else {
      this.audio.playUiClick();
      this.audio.setMuted(true);
    }
    this.store.setMuted(next);
    this.callbacks.onMuteChanged?.(next);
    if (!next) this.audio.playUiClick();
    if (this.screen === 'title') this.renderTitle();
  }

  private onKeyDown = (event: KeyboardEvent): void => {
    // Zamknięte nakładki (cutscenka, minigra, Extras) mają pierwszeństwo nad skrótami HUD.
    if (
      document.body.dataset.cutscene === '1' ||
      document.querySelector('.sz-mg-backdrop') ||
      document.querySelector('.szx-overlay:not([hidden])') ||
      document.querySelector('.radmor-overlay:not([hidden])') ||
      document.querySelector('.prl-overlay:not([hidden])')
    ) {
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const key = event.key;
    const lower = key.toLowerCase();
    const target = event.target as HTMLElement | null;
    const onControl =
      !!target && /^(BUTTON|A|INPUT|SELECT|TEXTAREA)$/i.test(target.tagName);
    const swallow = (): void => {
      event.preventDefault();
      event.stopImmediatePropagation();
    };

    if (this.screen === 'title' || this.screen === 'ending') {
      if (onControl) return;
      if (
        lower === 'w' || lower === 'a' || lower === 's' || lower === 'd' ||
        lower === 'e' || lower === 'j' || lower === 'm' || lower === 'f' ||
        lower === 'v' || lower === 'p' || key === ' ' ||
        key === 'ArrowUp' || key === 'ArrowDown' || key === 'ArrowLeft' || key === 'ArrowRight'
      ) {
        swallow();
      }
      return;
    }

    if (this.dialogue) {
      if (lower === 'escape') {
        swallow();
        this.closeDialogue();
        return;
      }
      if (/^[1-9]$/.test(key) && !onControl) {
        swallow();
        {
          const list = this.dialogue.nodes[this.dialogue.nodeId]?.choices ?? [];
          const pick = list.filter((c) => this.isChoiceVisible(c))[Number(key) - 1];
          if (pick) this.handleDialogueChoice(list.indexOf(pick));
        }
        return;
      }
      if (
        lower === 'w' || lower === 'a' || lower === 's' || lower === 'd' ||
        lower === 'e' || lower === 'j' || lower === 'm' || lower === 'f' ||
        lower === 'v' || lower === 'p' || key === ' '
      ) {
        swallow();
      }
      return;
    }

    if (this.radioOpen) {
      if (lower === 'escape' || lower === 'f') {
        swallow();
        this.closeRadio();
        return;
      }
      const tuneStep = event.shiftKey ? 1.0 : 0.1;
      if (key === '[' || key === 'ArrowLeft') {
        swallow();
        this.stepRadio(-tuneStep);
        return;
      }
      if (key === ']' || key === 'ArrowRight') {
        swallow();
        this.stepRadio(tuneStep);
        return;
      }
      if (
        lower === 'w' || lower === 'a' || lower === 's' || lower === 'd' ||
        lower === 'e' || lower === 'j' || lower === 'm' || lower === 'v' ||
        lower === 'p' || key === ' '
      ) {
        swallow();
      }
      return;
    }

    if (this.codexTab) {
      if (lower === 'escape') {
        swallow();
        this.closeOverlay();
        return;
      }
      if (lower === 'j' || key === 'Tab') {
        swallow();
        this.toggleCodex();
        return;
      }
      if (lower === 'm') {
        swallow();
        this.toggleMap();
        return;
      }
      if (lower === 'k') {
        swallow();
        this.toggleCharacterCodex();
        return;
      }
      if (lower === 'f') {
        swallow();
        this.openRadio();
        return;
      }
      if (/^[1-5]$/.test(key)) {
        swallow();
        const tab = TABS[Number(key) - 1]?.id;
        if (tab && tab !== this.codexTab) this.openCodex(tab);
        return;
      }
      if (
        lower === 'w' || lower === 'a' || lower === 's' || lower === 'd' ||
        lower === 'e' || lower === 'v' || lower === 'p' || key === ' '
      ) {
        swallow();
      }
      return;
    }

    if (this.screen === 'game') {
      if (this.photoMode) {
        // W trybie pocztówki ruch postaci nadal działa; P / Esc przywraca HUD.
        if (lower === 'p' || lower === 'escape') {
          swallow();
          this.togglePhotoMode();
          return;
        }
        if (lower === 'j' || key === 'Tab') {
          swallow();
          this.toggleCodex();
          return;
        }
        if (lower === 'm') {
          swallow();
          this.toggleMap();
          return;
        }
        if (lower === 'k') {
          swallow();
          this.toggleCharacterCodex();
          return;
        }
        if (lower === 'f') {
          swallow();
          this.toggleRadio();
          return;
        }
        if (lower === 'v') {
          swallow();
          this.cycleWeather();
        }
        return;
      }

      if (lower === 'j' || key === 'Tab') {
        swallow();
        this.toggleCodex();
      } else if (lower === 'm') {
        swallow();
        this.toggleMap();
      } else if (lower === 'k') {
        swallow();
        this.toggleCharacterCodex();
      } else if (lower === 'f') {
        swallow();
        this.toggleRadio();
      } else if (lower === 'v') {
        // w Kopalni S-47 [V] przywołuje wagonik i obsługuje je silnik
        if (this.latest.currentInterior === 'kopalnia_s47') return;
        swallow();
        this.cycleWeather();
      } else if (lower === 'p') {
        swallow();
        this.togglePhotoMode();
      }
    }
  };

  // ───────────────────────────────────────────────────────────────────────────
  // Pętla rysująca
  // ───────────────────────────────────────────────────────────────────────────

  private lastHudDraw = 0;
  private hudFrame = 0;

  private tick = (time: number): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.tick);
    if (typeof document !== 'undefined' && document.hidden) return;
    // na ekranie 120 Hz HUD nie musi rysować się częściej niż świat gry
    if (time - this.lastHudDraw < 14) return;
    this.lastHudDraw = time;
    this.hudFrame++;

    if (
      this.screen === 'game' &&
      !this.hudEl.hidden &&
      this.codexTab === null &&
      !this.dialogue
    ) {
      if (this.hudFrame % 2 === 0) this.drawScope(time);
      this.drawCompass(time);
      this.refreshDamageVignette(this.latest);
    }
    if (this.screen === 'game' && this.codexTab === 'map' && this.mapCanvas) {
      this.drawMapScene(time);
    }
  };

  private readonly boxes = new Map<HTMLCanvasElement, { width: number; height: number; at: number }>();

  /** Rozmiar płótna odświeżany dwa razy na sekundę: odczyt co klatkę wymuszał przeliczanie układu strony. */
  private canvasBox(canvas: HTMLCanvasElement): { width: number; height: number } {
    const old = this.boxes.get(canvas);
    if (old && this.hudFrame - old.at < 30) return old;
    const { width, height } = canvas.getBoundingClientRect();
    const box = { width, height, at: this.hudFrame };
    this.boxes.set(canvas, box);
    return box;
  }

  /** Mosiężny kompas: płynna taśma kierunków + znaczniki regionów, łodzi i śluz. */
  private drawCompass(timeMs: number): void {
    const canvas = this.compassCanvas;
    const ctx = this.compassCtx;
    if (!ctx) return;
    const rect = this.canvasBox(canvas);
    if (rect.width < 10 || rect.height < 10) return;

    const dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
    const w = Math.round(rect.width);
    const h = Math.round(rect.height);
    const pw = Math.round(w * dpr);
    const ph = Math.round(h * dpr);
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    // Kąt czytamy wprost z runtime store (setPlayerPose aktualizuje go co klatkę,
    // nawet gdy emisja snapshotu jest dławiona) — taśma obraca się płynnie.
    const liveHeading = this.viewHeading ?? this.store.getPlayerHeading();
    const rawHeading = Number.isFinite(liveHeading) ? liveHeading : this.latestHeading;
    // Silnik: 0 = południe (+Z). Taśma i znaczniki używają azymutu z północy (−Z).
    const heading = Math.PI - rawHeading;
    const halfFov = 0.98; // ~±56° na taśmie
    const cx = w / 2;
    const usableW = Math.max(20, w - 30);
    const pxPerRad = usableW / (2 * halfFov);
    const step = Math.PI / 12; // 15°
    const names = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const start = Math.floor((heading - halfFov) / step);
    const end = Math.ceil((heading + halfFov) / step);
    for (let i = start; i <= end; i++) {
      const ang = i * step;
      const delta = angleDelta(ang, heading);
      if (Math.abs(delta) > halfFov + 0.02) continue;
      const x = cx + delta * pxPerRad;
      const edge = clamp(1 - Math.abs(delta) / halfFov, 0, 1);
      const alpha = smoothstep(0, 0.24, edge);
      if (alpha <= 0.01) continue;
      const idx = ((i % 24) + 24) % 24;
      const isCardinal = idx % 6 === 0;
      const isInter = idx % 3 === 0;
      const tickTop = isCardinal ? 4 : isInter ? 7 : 11;
      const tickLen = isCardinal ? 11 : isInter ? 8 : 4;
      ctx.strokeStyle = isCardinal
        ? `rgba(43, 38, 32, ${0.82 * alpha})`
        : isInter
          ? `rgba(43, 38, 32, ${0.55 * alpha})`
          : `rgba(43, 38, 32, ${0.32 * alpha})`;
      ctx.lineWidth = isCardinal ? 1.8 : isInter ? 1.25 : 0.9;
      ctx.beginPath();
      ctx.moveTo(x, tickTop);
      ctx.lineTo(x, tickTop + tickLen);
      ctx.stroke();

      if (isCardinal || isInter) {
        const name = names[Math.round(idx / 3) % 8];
        if (isCardinal) {
          ctx.font =
            name === 'N'
              ? '700 16px "Cormorant Garamond", Georgia, serif'
              : '600 14px "Cormorant Garamond", Georgia, serif';
          ctx.fillStyle =
            name === 'N'
              ? `rgba(156, 78, 46, ${0.95 * alpha})`
              : `rgba(43, 38, 32, ${0.88 * alpha})`;
          ctx.fillText(name, x, h - 10);
        } else {
          ctx.font = '600 7.5px "IBM Plex Mono", monospace';
          ctx.fillStyle = `rgba(43, 58, 74, ${0.62 * alpha})`;
          ctx.fillText(name, x, h - 9.5);
        }
      }
    }

    // Znaczniki świata (tylko na zewnątrz budynków).
    const s = this.latest;
    if (s.currentInterior === null) {
      type Marker = { angle: number; kind: 'region' | 'sluice' | 'boat' };
      const markers: Marker[] = [];
      for (const region of this.data.regions) {
        if (!s.discoveredRegions.includes(region.id)) continue;
        const dx = region.center.x - s.playerX;
        const dz = region.center.z - s.playerZ;
        const dist = Math.hypot(dx, dz);
        if (dist < Math.max(24, region.radius * 0.55)) continue;
        markers.push({ angle: Math.atan2(dx, -dz), kind: 'region' });
      }
      for (const sluice of this.data.sluices) {
        if (!s.discoveredRegions.includes(sluice.region)) continue;
        if (s.activatedSluices.includes(sluice.id)) continue;
        const dx = sluice.x - s.playerX;
        const dz = sluice.z - s.playerZ;
        if (Math.hypot(dx, dz) < 5) continue;
        markers.push({ angle: Math.atan2(dx, -dz), kind: 'sluice' });
      }
      if (!s.boat.boarded) {
        const dx = s.boat.x - s.playerX;
        const dz = s.boat.z - s.playerZ;
        if (Math.hypot(dx, dz) > 3) {
          markers.push({ angle: Math.atan2(dx, -dz), kind: 'boat' });
        }
      }

      const markerY = 21;
      for (const m of markers) {
        const delta = angleDelta(m.angle, heading);
        if (Math.abs(delta) > halfFov - 0.02) continue;
        const edge = clamp(1 - Math.abs(delta) / halfFov, 0, 1);
        const alpha = smoothstep(0.015, 0.22, edge) * 0.92;
        if (alpha <= 0.02) continue;
        const x = clamp(cx + delta * pxPerRad, 10, w - 10);
        ctx.save();
        ctx.globalAlpha = alpha;
        if (m.kind === 'region') {
          ctx.fillStyle = 'rgba(36, 53, 74, 0.92)';
          ctx.strokeStyle = 'rgba(230, 222, 200, 0.9)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(x, markerY - 4.2);
          ctx.lineTo(x + 3.2, markerY);
          ctx.lineTo(x, markerY + 4.2);
          ctx.lineTo(x - 3.2, markerY);
          ctx.closePath();
          ctx.stroke();
          ctx.fill();
        } else if (m.kind === 'sluice') {
          ctx.strokeStyle = '#7a3d23';
          ctx.lineWidth = 1.4;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(x - 3.4, markerY + 3.6);
          ctx.lineTo(x - 3.4, markerY - 3.4);
          ctx.lineTo(x + 3.4, markerY - 3.4);
          ctx.lineTo(x + 3.4, markerY + 3.6);
          ctx.moveTo(x - 3.4, markerY);
          ctx.lineTo(x + 3.4, markerY);
          ctx.stroke();
        } else {
          // Łódź Józefa: żagiel + kil.
          ctx.fillStyle = '#9c4e2e';
          ctx.strokeStyle = '#7a3d23';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(x, markerY - 4.6);
          ctx.lineTo(x + 4, markerY + 1.8);
          ctx.lineTo(x, markerY + 1.8);
          ctx.closePath();
          ctx.fill();
          ctx.beginPath();
          ctx.moveTo(x - 4.4, markerY + 3.2);
          ctx.quadraticCurveTo(x, markerY + 5.4, x + 4.4, markerY + 3.2);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    // Delikatny pulsujący pyłek na środku (żywy instrument, nie statyczny obrazek).
    const pulse = 0.55 + 0.25 * Math.sin(timeMs / 620);
    ctx.fillStyle = `rgba(156, 78, 46, ${pulse * 0.35})`;
    ctx.beginPath();
    ctx.arc(cx, 15, 6.5, 0, TAU);
    ctx.fill();
    ctx.restore();

    const deg = ((((heading * 180) / Math.PI) % 360) + 360) % 360;
    const rounded = Math.round(deg) % 360;
    const cardinal = names[Math.round(deg / 45) % 8];
    const text = `${cardinal} · ${String(rounded).padStart(3, '0')}°`;
    if (text !== this.lastHeadingReadout) {
      this.lastHeadingReadout = text;
      this.compassReadoutEl.textContent = text;
      this.compassReadoutEl.setAttribute('aria-label', `Kurs ${text}`);
    }
  }

  private drawScope(timeMs: number): void {
    const canvas = this.scopeCanvas;
    const ctx = this.scopeCtx;
    if (!ctx) return;
    const rect = this.canvasBox(canvas);
    if (rect.width < 10 || rect.height < 10) return;

    const dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
    const w = Math.round(rect.width);
    const h = Math.round(rect.height);
    const pw = Math.round(w * dpr);
    const ph = Math.round(h * dpr);
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const sig: SonarSignal = this.latest.sonar ?? {
      strength: 0,
      frequencyHz: 196,
      bearingRad: 0,
      nearestDist: Number.POSITIVE_INFINITY,
      pulseAge: Number.POSITIVE_INFINITY,
    };
    const strength = clamp(Number.isFinite(sig.strength) ? sig.strength : 0, 0, 1);
    const freq = clamp(
      Number.isFinite(sig.frequencyHz) && sig.frequencyHz > 0 ? sig.frequencyHz : 196,
      30,
      4000,
    );
    const pulseActive =
      Number.isFinite(sig.pulseAge) && sig.pulseAge >= 0 && sig.pulseAge < 5;
    const pulseEnv = pulseActive ? Math.exp(-Math.max(0, sig.pulseAge) * 1.3) : 0;
    const bearing = Number.isFinite(sig.bearingRad) ? sig.bearingRad : 0;
    const t = timeMs / 1000;

    // Szkło i poświata lampy.
    const bg = ctx.createRadialGradient(w * 0.5, h * 0.5, 4, w * 0.5, h * 0.5, w * 0.72);
    bg.addColorStop(0, '#152118');
    bg.addColorStop(0.7, '#0d1610');
    bg.addColorStop(1, '#080d09');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Siatka kineskopu.
    ctx.lineWidth = 0.6;
    ctx.strokeStyle = 'rgba(110, 143, 99, 0.18)';
    ctx.beginPath();
    for (let gx = 16; gx < w - 8; gx += 22) {
      ctx.moveTo(gx + 0.5, 20);
      ctx.lineTo(gx + 0.5, h - 24);
    }
    for (let gy = 28; gy < h - 20; gy += 18) {
      ctx.moveTo(10, gy + 0.5);
      ctx.lineTo(w - 10, gy + 0.5);
    }
    ctx.stroke();
    ctx.strokeStyle = 'rgba(110, 143, 99, 0.3)';
    ctx.setLineDash([2, 4]);
    ctx.beginPath();
    ctx.moveTo(12, Math.round(20 + (h - 50) * 0.54) + 0.5);
    ctx.lineTo(w - 12, Math.round(20 + (h - 50) * 0.54) + 0.5);
    ctx.stroke();
    ctx.setLineDash([]);

    // Przebieg: rezonans zależny od siły, częstotliwości i wieku pulsu.
    const plotLeft = 14;
    const plotRight = w - 14;
    const plotTop = 22;
    const plotBottom = h - 30;
    const traceW = Math.max(10, plotRight - plotLeft);
    const baseline = plotTop + (plotBottom - plotTop) * 0.54;
    const plotH = (plotBottom - plotTop) * 0.34;
    const cycles = clamp(1.2 + Math.log2(Math.max(40, freq) / 55) * 1.1, 1.1, 9.5);
    const amp = clamp(0.06 + strength * 0.64 + pulseEnv * 0.32 * (0.4 + strength), 0.05, 0.98);
    const clarity = clamp(0.25 + strength * 0.75 + pulseEnv * 0.25, 0, 1);

    ctx.save();
    ctx.beginPath();
    ctx.rect(10, 20, w - 20, h - 46);
    ctx.clip();
    ctx.beginPath();
    for (let px = 0; px <= traceW; px += 1) {
      const u = px / traceW;
      const env = Math.pow(Math.sin(clamp(u, 0, 1) * Math.PI), 0.38);
      const phase = u * TAU * cycles - t * (1.7 + freq * 0.0022);
      const wave =
        Math.sin(phase) * 0.64 +
        Math.sin(phase * 2.03 + 0.8) * 0.2 +
        Math.sin(phase * 3.12 - t * 0.7) * 0.09;
      const noise =
        Math.sin(u * 97 + t * 4.3) * 0.5 +
        Math.sin(u * 211 - t * 3.1) * 0.3 +
        Math.sin(u * 431 + t * 7.7) * 0.2;
      // Gdy puls jest świeży, w przebiegu wędruje pakiet fali.
      const packetPos = pulseActive ? clamp(sig.pulseAge / 2.4, 0, 1) : 0;
      const packet =
        pulseActive && sig.pulseAge < 2.4
          ? Math.exp(-Math.pow((u - packetPos) / 0.075, 2)) * 0.55
          : 0;
      const value = (wave * clarity + noise * (0.24 + (1 - clarity) * 0.7) + packet * Math.sin(phase * 2.7 - t * 9)) * env;
      const x = plotLeft + px;
      const y = baseline - value * amp * plotH;
      if (px === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(110, 143, 99, 0.25)';
    ctx.lineWidth = 5;
    ctx.shadowColor = 'rgba(110, 143, 99, 0.7)';
    ctx.shadowBlur = 14;
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(142, 177, 124, 0.58)';
    ctx.lineWidth = 2.1;
    ctx.stroke();
    ctx.strokeStyle = '#b1c89c';
    ctx.lineWidth = 1.05;
    ctx.stroke();
    ctx.restore();

    // Odczyty.
    ctx.textBaseline = 'middle';
    ctx.font = '600 8.5px "IBM Plex Mono", monospace';
    ctx.fillStyle = 'rgba(169, 196, 148, 0.88)';
    ctx.textAlign = 'left';
    ctx.fillText('KANAŁ I · 30–4000 Hz', 12, 11);
    ctx.textAlign = 'right';
    ctx.fillText(`${Math.round(freq)} Hz`, w - 12, 11);

    // Pasek wzmocnienia (8 pól).
    const barsX = 12;
    const barsY = h - 12;
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(110, 143, 99, 0.75)';
    ctx.font = '600 7.5px "IBM Plex Mono", monospace';
    ctx.fillText('WZM.', barsX, barsY - 7.5);
    const filled = Math.round(clamp(strength + pulseEnv * 0.3, 0, 1) * 8);
    for (let i = 0; i < 8; i++) {
      ctx.fillStyle =
        i < filled
          ? i > 5
            ? 'rgba(186, 133, 82, 0.95)'
            : 'rgba(169, 196, 148, 0.9)'
          : 'rgba(110, 143, 99, 0.2)';
      ctx.fillRect(barsX + i * 7, barsY - 2.5, 4.5, 5);
    }

    // Strzałka namiaru.
    const compassX = w - 28;
    const compassY = h - 21;
    const compassR = 13;
    const hot = strength > 0.02 || pulseEnv > 0.04;
    ctx.save();
    ctx.translate(compassX, compassY);
    ctx.strokeStyle = hot ? 'rgba(169, 196, 148, 0.62)' : 'rgba(110, 143, 99, 0.32)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(0, 0, compassR, 0, TAU);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-compassR - 3, 0);
    ctx.lineTo(-compassR + 2, 0);
    ctx.moveTo(compassR - 2, 0);
    ctx.lineTo(compassR + 3, 0);
    ctx.moveTo(0, -compassR - 3);
    ctx.lineTo(0, -compassR + 2);
    ctx.stroke();
    ctx.rotate(bearing);
    ctx.fillStyle = hot ? '#ba8552' : 'rgba(110, 143, 99, 0.34)';
    ctx.beginPath();
    ctx.moveTo(0, -compassR + 2.5);
    ctx.lineTo(4.4, compassR - 4);
    ctx.lineTo(0, compassR - 7);
    ctx.lineTo(-4.4, compassR - 4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(110, 143, 99, 0.7)';
    ctx.font = '600 7px "IBM Plex Mono", monospace';
    ctx.fillText(hot ? 'NAMIAR' : 'NASŁUCH', compassX - compassR - 7, compassY + 0.5);
  }
}

export default HudController;
