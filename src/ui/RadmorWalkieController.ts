/**
 * RadmorWalkieController — Krótkofalówka RADMOR 3121 (PRL 1987)
 *
 * Samowystarczalny komponent UI + Web Audio (squelch + roger-beep 1480→1860 Hz).
 * Kanały K1–K3: zadania radiowe z namierzaniem siły sygnału S1..S9.
 * Kanał K4: „CENTRALA · PODPOWIEDŹ” — kontekstowe wskazówki na bazie GameStore,
 *           SLUICES, TESTIMONIES, SIDE_QUESTS, ARTIFACTS i ECHOES.
 */

import { gameStore } from '../systems/GameStore';
import { audioEngine } from '../systems/AudioEngine';
import { ARTIFACTS, ECHOES, REGIONS } from '../data/world';
import { SIDE_QUESTS } from '../data/narrative';
import { getCurrentObjective, objectiveMemory } from '../data/objectives';
import type { RegionId } from '../types/game';

export interface RadmorCallbacks {
  onOverlayChange?: (open: boolean) => void;
  onSetGpsWaypoint?: (x: number, z: number, label: string) => void;
  onReward?: (cashZloty: number, xp: number, title: string, text: string) => void;
}

type ChannelId = 'K1' | 'K2' | 'K3' | 'K4';

interface WaypointStep {
  x: number;
  z: number;
  label: string;
  regionLabel: string;
  prompt: string;
  confirmReply: string;
}

interface QuestChannelDef {
  id: 'K1' | 'K2' | 'K3';
  freq: string;
  title: string;
  caller: string;
  requiresInterior?: string;
  rewardCash: number;
  rewardXp: number;
  rewardTitle: string;
  rewardSummary: string;
  intro: string;
  steps: WaypointStep[];
}

interface RadmorProgress {
  stepByChannel: Record<'K1' | 'K2' | 'K3', number>;
  completed: Record<'K1' | 'K2' | 'K3', boolean>;
}

interface HintResult {
  title: string;
  body: string;
  waypoint?: { x: number; z: number; label: string };
}

const STORAGE_KEY = 'sz_radmor_progress_v1';
const CHECKPOINT_RADIUS = 28;
const STYLE_ID = 'radmor-3121-styles';

const QUEST_CHANNELS: readonly QuestChannelDef[] = [
  {
    id: 'K1',
    freq: '148.2 MHz',
    title: 'Sygnał z Wieży',
    caller: 'Kapral Ryszard',
    rewardCash: 3200,
    rewardXp: 120,
    rewardTitle: 'Przekaźnik R-47 spięty',
    rewardSummary:
      'Kapral Ryszard potwierdza czystą nośną od Zapory 47 aż po Bazę R-47. Żołd przekazany na konto.',
    intro:
      'Tu Ryszard na kanale pierwszym. Trzeba sprawdzić trzy przekaźniki: Zaporę 47, Stary Przypław i Bazę R-47. Trzymaj się skali S-metra — im bliżej masztu, tym mocniej świecą diody.',
    steps: [
      {
        x: 12,
        z: -544,
        label: 'Zapora 47 (Przekaźnik 1/3)',
        regionLabel: 'Elektrownia Wodna · Zapora 47',
        prompt: 'Pierwszy punkt: korona Zapory 47. Podejdź bliżej i wciśnij PTT, żeby potwierdzić nośną.',
        confirmReply:
          'Mam cię czysto z Zapory 47! Słychać tylko szum turbin. Przejdź teraz na Stary Przypław — drugi przekaźnik.',
      },
      {
        x: -15,
        z: -310,
        label: 'Stary Przypław (Przekaźnik 2/3)',
        regionLabel: 'Stary Przypław',
        prompt: 'Drugi punkt: grobla w Starym Przypławiu. Sygnał odbija się od dachu domu matki.',
        confirmReply:
          'Odebrano ze Starego Przypławia. Jeszcze ostatni skok: wzgórze przy Bazie Radarowej R-47.',
      },
      {
        x: 495,
        z: -425,
        label: 'Baza R-47 (Przekaźnik 3/3)',
        regionLabel: 'Wyspa Radarowa · Baza R-47',
        prompt: 'Trzeci punkt: Baza R-47 na wschodnim grzbiecie. Zamknij pętlę radiową przyciskiem PTT.',
        confirmReply:
          'Pętla zamknięta! Wszystkie trzy maszty trzymają synchronizację. Bez odbioru — nagroda już leci.',
      },
    ],
  },
  {
    id: 'K2',
    freq: '152.6 MHz',
    title: 'Nocny Konwój na Solniku',
    caller: 'Sierżant Kowalczyk',
    rewardCash: 3800,
    rewardXp: 140,
    rewardTitle: 'Konwój zameldowany',
    rewardSummary:
      'Sierżant Kowalczyk kwituje czystą trasę Nowy Brzeg → ZK Solnik. Premia służbowa wypłacona.',
    intro:
      'Zgłasza się Kowalczyk. Mamy cichy transport z Nowego Brzegu do Zakładu Karnego Solnik. Sprawdź oba posterunki na trasie i nadaj meldunek z bliska.',
    steps: [
      {
        x: 255,
        z: -245,
        label: 'Posterunek Nowy Brzeg (1/2)',
        regionLabel: 'Nowy Brzeg',
        prompt: 'Pierwszy punkt kontrolny: rogatka w Nowym Brzegu. Sprawdź łączność przy ulicy.',
        confirmReply:
          'Nowy Brzeg czysty. Kolumna może ruszać za mgłą. Ostatni meldunek z bramy ZK Solnik.',
      },
      {
        x: -290,
        z: 175,
        label: 'Brama ZK Solnik (2/2)',
        regionLabel: 'Więzienie Solne · ZK Solnik',
        prompt: 'Drugi punkt kontrolny: pod murami ZK Solnik. Wciśnij PTT w zasięgu bramy.',
        confirmReply:
          'Zrozumiałem, brama otwarta. Dobra robota, obywatelu — Kowalczyk kończy nadawanie.',
      },
    ],
  },
  {
    id: 'K3',
    freq: '164.0 MHz',
    title: 'Głos z Tunelu M-47',
    caller: 'Dyspozytor Metra',
    requiresInterior: 'podziemne_miasto',
    rewardCash: 4500,
    rewardXp: 180,
    rewardTitle: 'Tunel M-47 odblokowany radiowo',
    rewardSummary:
      'Dyspozytor Metra potwierdza ciągłość łączności na linii M-47 (Peron → Dyspozytornia). Premia wypłacona.',
    intro:
      'Kanał trzeci, częstotliwość podziemna 164.0 MHz. Nadajnik przebija tylko z wnętrza Podziemnego Miasta (M-47). Zrób test na peronie i w dyspozytorni.',
    steps: [
      {
        x: 0,
        z: 26,
        label: 'Peron M-47 (1/2)',
        regionLabel: 'Podziemne Miasto · Peron',
        prompt: 'Zejdź do Podziemnego Miasta i podejdź pod płytę peronu M-47, potem wciśnij PTT.',
        confirmReply:
          'Głos z peronu czysty, echo minimalne! Teraz ruszaj korytarzem w stronę Dyspozytorni.',
      },
      {
        x: 0,
        z: -40,
        label: 'Dyspozytornia M-47 (2/2)',
        regionLabel: 'Podziemne Miasto · Dyspozytornia',
        prompt: 'Ostatni punkt: Dyspozytornia M-47 na końcu linii. Zamknij test łączności.',
        confirmReply:
          'Szafa rozdzielcza mruczy jak w czterdziestym siódmym! Wszystkie zegary na peronie ruszyły.',
      },
    ],
  },
];

const QUEST_BY_ID: Record<'K1' | 'K2' | 'K3', QuestChannelDef> = {
  K1: QUEST_CHANNELS[0],
  K2: QUEST_CHANNELS[1],
  K3: QUEST_CHANNELS[2],
};

function defaultProgress(): RadmorProgress {
  return {
    stepByChannel: { K1: 0, K2: 0, K3: 0 },
    completed: { K1: false, K2: false, K3: false },
  };
}

function loadProgress(): RadmorProgress {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultProgress();
    const parsed = JSON.parse(raw) as Partial<RadmorProgress>;
    const base = defaultProgress();
    for (const key of ['K1', 'K2', 'K3'] as const) {
      const def = QUEST_BY_ID[key];
      const step = parsed.stepByChannel?.[key];
      if (typeof step === 'number' && Number.isFinite(step)) {
        base.stepByChannel[key] = Math.max(0, Math.min(def.steps.length, Math.floor(step)));
      }
      base.completed[key] = Boolean(parsed.completed?.[key]);
      if (base.completed[key]) {
        base.stepByChannel[key] = def.steps.length;
      }
    }
    return base;
  } catch {
    return defaultProgress();
  }
}

function saveProgress(progress: RadmorProgress): void {
  if (gameStore.exploration) return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
  } catch {
    /* ignore storage quota errors */
  }
}

function regionName(id: RegionId): string {
  return REGIONS[id]?.name ?? id;
}

function dist2D(ax: number, az: number, bx: number, bz: number): number {
  return Math.hypot(ax - bx, az - bz);
}

/**
 * Skala S-metra S1..S9:
 *   <= 28 u  → S9 (zasięg zaliczenia PTT)
 *   <= 65 u  → S8
 *   <= 110 u → S7
 *   <= 165 u → S6
 *   <= 235 u → S5
 *   <= 320 u → S4
 *   <= 440 u → S3
 *   <= 620 u → S2
 *   > 620 u  → S1
 */
function computeSignalLevel(distance: number, interiorMismatch: boolean): number {
  if (interiorMismatch) return 1;
  if (distance <= CHECKPOINT_RADIUS) return 9;
  if (distance <= 65) return 8;
  if (distance <= 110) return 7;
  if (distance <= 165) return 6;
  if (distance <= 235) return 5;
  if (distance <= 320) return 4;
  if (distance <= 440) return 3;
  if (distance <= 620) return 2;
  return 1;
}

function injectStyles(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    .radmor-overlay {
      position: fixed;
      inset: 0;
      z-index: 9200;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 16px;
      background: rgba(9, 11, 10, 0.72);
      backdrop-filter: blur(4px);
      font-family: 'Courier New', ui-monospace, SFMono-Regular, Menlo, monospace;
      color: #e6dfd0;
    }
    .radmor-overlay[hidden] { display: none !important; }

    .radmor-unit {
      width: min(460px, 100%);
      border-radius: 14px;
      background:
        linear-gradient(165deg, #434744 0%, #2d302e 45%, #202221 100%);
      border: 2px solid #5a5e5a;
      box-shadow:
        0 26px 64px rgba(0, 0, 0, 0.72),
        inset 0 1px 0 rgba(255, 255, 255, 0.14),
        inset 0 -3px 10px rgba(0, 0, 0, 0.55);
      padding: 16px 18px 18px;
      position: relative;
      user-select: none;
    }

    .radmor-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      border-bottom: 1px solid rgba(255, 255, 255, 0.1);
      padding-bottom: 8px;
      margin-bottom: 12px;
    }
    .radmor-brand {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .radmor-brand strong {
      font-size: 16px;
      letter-spacing: 2.2px;
      color: #f0e6cc;
      text-transform: uppercase;
    }
    .radmor-brand span {
      font-size: 10px;
      letter-spacing: 1.5px;
      color: #b7ad93;
      text-transform: uppercase;
    }
    .radmor-close {
      background: #1b1d1c;
      color: #d6ccba;
      border: 1px solid #636763;
      border-radius: 6px;
      width: 30px;
      height: 30px;
      cursor: pointer;
      font-size: 16px;
      line-height: 1;
    }
    .radmor-close:hover { background: #3b2d23; color: #ffcf87; border-color: #c89d54; }

    .radmor-grille {
      height: 22px;
      border-radius: 6px;
      background:
        repeating-linear-gradient(
          90deg,
          #161817 0px,
          #161817 4px,
          #2a2d2b 4px,
          #2a2d2b 8px
        );
      border: 1px solid #121413;
      box-shadow: inset 0 2px 5px rgba(0,0,0,0.65);
      margin-bottom: 12px;
    }

    .radmor-screen {
      background: #131c15;
      border: 2px solid #0d120e;
      box-shadow:
        inset 0 0 18px rgba(0, 0, 0, 0.8),
        inset 0 0 0 1px rgba(132, 189, 106, 0.16);
      border-radius: 8px;
      padding: 12px 13px;
      margin-bottom: 12px;
      min-height: 158px;
    }
    .radmor-screen-top {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 8px;
      border-bottom: 1px dashed rgba(154, 212, 118, 0.25);
      padding-bottom: 6px;
      margin-bottom: 8px;
    }
    .radmor-freq {
      font-size: 20px;
      font-weight: 700;
      color: #a9f089;
      text-shadow: 0 0 8px rgba(169, 240, 137, 0.45);
      letter-spacing: 1px;
    }
    .radmor-ch-title {
      font-size: 11px;
      color: #f3c469;
      text-transform: uppercase;
      letter-spacing: 0.9px;
      text-align: right;
    }
    .radmor-caller {
      font-size: 11px;
      color: #88b87b;
      margin-bottom: 6px;
      letter-spacing: 0.6px;
    }
    .radmor-msg {
      font-size: 12.5px;
      line-height: 1.48;
      color: #dcefd0;
      min-height: 64px;
      white-space: pre-line;
      user-select: text;
    }
    .radmor-target-line {
      margin-top: 8px;
      padding-top: 6px;
      border-top: 1px dashed rgba(154, 212, 118, 0.2);
      font-size: 11px;
      color: #f4cc7b;
      display: flex;
      justify-content: space-between;
      gap: 8px;
    }

    .radmor-smeter-wrap {
      background: #1a1d1b;
      border: 1px solid #3c403c;
      border-radius: 7px;
      padding: 8px 10px;
      margin-bottom: 12px;
    }
    .radmor-smeter-head {
      display: flex;
      justify-content: space-between;
      font-size: 10px;
      letter-spacing: 1.1px;
      color: #b7ad93;
      margin-bottom: 6px;
      text-transform: uppercase;
    }
    .radmor-smeter-head strong {
      color: #f5c66b;
      font-size: 11px;
    }
    .radmor-leds {
      display: grid;
      grid-template-columns: repeat(9, 1fr);
      gap: 5px;
    }
    .radmor-led {
      height: 12px;
      border-radius: 3px;
      background: #232724;
      border: 1px solid #0e100f;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 10.5px;
      color: #555b56;
      transition: background 0.14s, box-shadow 0.14s, color 0.14s;
    }
    .radmor-led.on-green {
      background: linear-gradient(180deg, #98f06e, #4ea632);
      color: #0e1d0a;
      box-shadow: 0 0 8px rgba(124, 235, 84, 0.72);
      font-weight: 700;
    }
    .radmor-led.on-amber {
      background: linear-gradient(180deg, #ffd46a, #d1861d);
      color: #241403;
      box-shadow: 0 0 9px rgba(255, 191, 74, 0.8);
      font-weight: 700;
    }

    .radmor-dial-label {
      font-size: 10px;
      color: #c5b592;
      text-transform: uppercase;
      letter-spacing: 1.2px;
      margin-bottom: 5px;
    }
    .radmor-channels {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 6px;
      margin-bottom: 12px;
    }
    .radmor-ch-btn {
      background: linear-gradient(180deg, #755b33 0%, #523e1f 100%);
      border: 1px solid #b59254;
      border-radius: 7px;
      padding: 7px 4px;
      color: #f8e8c6;
      cursor: pointer;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 2px;
      font-family: inherit;
      box-shadow: inset 0 1px 0 rgba(255, 238, 199, 0.35), 0 2px 4px rgba(0, 0, 0, 0.45);
      transition: transform 0.08s, filter 0.12s;
    }
    .radmor-ch-btn:hover { filter: brightness(1.12); }
    .radmor-ch-btn:active { transform: translateY(1px); }
    .radmor-ch-btn.active {
      background: linear-gradient(180deg, #c99d4a 0%, #8c6622 100%);
      color: #1c1304;
      border-color: #ffe3a3;
      box-shadow: 0 0 12px rgba(235, 184, 82, 0.48), inset 0 1px 0 rgba(255, 250, 232, 0.65);
    }
    .radmor-ch-btn strong { font-size: 13px; letter-spacing: 0.8px; }
    .radmor-ch-btn span { font-size: 11px; opacity: 0.88; }
    .radmor-ch-btn.done::after {
      content: 'OK';
      font-size: 10.5px;
      padding: 1px 4px;
      border-radius: 3px;
      background: rgba(114, 212, 92, 0.28);
      color: #a9f089;
      margin-top: 1px;
    }
    .radmor-ch-btn.active.done::after {
      background: #1d3514;
      color: #a9f089;
    }

    .radmor-actions {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
    }
    .radmor-ptt {
      flex: 1 1 200px;
      background: linear-gradient(180deg, #c24b33 0%, #8c2a18 100%);
      border: 2px solid #e0826c;
      border-radius: 9px;
      padding: 11px 14px;
      color: #fff3e6;
      font-family: inherit;
      font-size: 13px;
      font-weight: 700;
      letter-spacing: 1px;
      text-transform: uppercase;
      cursor: pointer;
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.5), inset 0 1px 0 rgba(255, 215, 200, 0.45);
      transition: transform 0.08s, filter 0.12s;
    }
    .radmor-ptt:hover { filter: brightness(1.09); }
    .radmor-ptt:active { transform: translateY(1px); }
    .radmor-ptt.ready {
      background: linear-gradient(180deg, #49a13a 0%, #2b6c21 100%);
      border-color: #9ff286;
      box-shadow: 0 0 16px rgba(118, 224, 92, 0.55);
    }

    .radmor-gps-btn {
      flex: 1 1 160px;
      background: linear-gradient(180deg, #2d4c63 0%, #1c3142 100%);
      border: 1px solid #6faad1;
      border-radius: 9px;
      padding: 10px 12px;
      color: #d9f1ff;
      font-family: inherit;
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.6px;
      text-transform: uppercase;
      cursor: pointer;
    }
    .radmor-gps-btn:hover { filter: brightness(1.14); }
    .radmor-gps-btn[hidden] { display: none !important; }

    .radmor-foot {
      margin-top: 10px;
      display: flex;
      justify-content: space-between;
      font-size: 11.25px;
      color: #8c918b;
      letter-spacing: 0.6px;
    }
  `;
  document.head.appendChild(style);
}

export class RadmorWalkieController {
  private readonly callbacks: RadmorCallbacks;
  private readonly overlay: HTMLDivElement;
  private readonly freqEl: HTMLElement;
  private readonly chTitleEl: HTMLElement;
  private readonly callerEl: HTMLElement;
  private readonly msgEl: HTMLElement;
  private readonly targetLineEl: HTMLElement;
  private readonly signalLabelEl: HTMLElement;
  private readonly ledEls: HTMLElement[] = [];
  private readonly chBtns = new Map<ChannelId, HTMLButtonElement>();
  private readonly pttBtn: HTMLButtonElement;
  private readonly gpsBtn: HTMLButtonElement;

  private audioCtx: AudioContext | null = null;
  private progress: RadmorProgress;
  private activeChannel: ChannelId = 'K1';
  private openState = false;
  private playerX = -10;
  private playerZ = -330;
  private interiorId: string | null = null;
  private statusOverride: string | null = null;
  private currentWaypoint: { x: number; z: number; label: string } | null = null;
  private readonly onKeyDown: (ev: KeyboardEvent) => void;

  constructor(callbacks: RadmorCallbacks = {}) {
    this.callbacks = callbacks;
    this.progress = loadProgress();
    injectStyles();

    this.overlay = document.createElement('div');
    this.overlay.className = 'radmor-overlay';
    this.overlay.hidden = true;
    this.overlay.setAttribute('role', 'dialog');
    this.overlay.setAttribute('aria-label', 'Krótkofalówka RADMOR 3121');

    this.overlay.innerHTML = `
      <div class="radmor-unit">
        <div class="radmor-header">
          <div class="radmor-brand">
            <strong>RADMOR 3121</strong>
            <span>Radiotelefon UKF · Gdynia 1987</span>
          </div>
          <button type="button" class="radmor-close" data-radmor-close aria-label="Zamknij">×</button>
        </div>
        <div class="radmor-grille" aria-hidden="true"></div>
        <div class="radmor-screen">
          <div class="radmor-screen-top">
            <div class="radmor-freq" data-radmor-freq>148.2 MHz</div>
            <div class="radmor-ch-title" data-radmor-chtitle>Sygnał z Wieży</div>
          </div>
          <div class="radmor-caller" data-radmor-caller>Kapral Ryszard</div>
          <div class="radmor-msg" data-radmor-msg></div>
          <div class="radmor-target-line" data-radmor-target></div>
        </div>
        <div class="radmor-smeter-wrap">
          <div class="radmor-smeter-head">
            <span>Poziom sygnału (S-metr)</span>
            <strong data-radmor-slabel>S1 · Szum</strong>
          </div>
          <div class="radmor-leds" data-radmor-leds></div>
        </div>
        <div class="radmor-dial-label">Mosiężny przełącznik kanałów</div>
        <div class="radmor-channels" data-radmor-channels></div>
        <div class="radmor-actions">
          <button type="button" class="radmor-ptt" data-radmor-ptt>PTT · Nadawaj / Odpowiedz</button>
          <button type="button" class="radmor-gps-btn" data-radmor-gps hidden>Wyznacz namiar na mapie</button>
        </div>
        <div class="radmor-foot">
          <span>Zasięg zaliczenia: &lt; ${CHECKPOINT_RADIUS} m</span>
          <span>ESC — schowaj radio</span>
        </div>
      </div>
    `;

    this.freqEl = this.overlay.querySelector('[data-radmor-freq]') as HTMLElement;
    this.chTitleEl = this.overlay.querySelector('[data-radmor-chtitle]') as HTMLElement;
    this.callerEl = this.overlay.querySelector('[data-radmor-caller]') as HTMLElement;
    this.msgEl = this.overlay.querySelector('[data-radmor-msg]') as HTMLElement;
    this.targetLineEl = this.overlay.querySelector('[data-radmor-target]') as HTMLElement;
    this.signalLabelEl = this.overlay.querySelector('[data-radmor-slabel]') as HTMLElement;
    this.pttBtn = this.overlay.querySelector('[data-radmor-ptt]') as HTMLButtonElement;
    this.gpsBtn = this.overlay.querySelector('[data-radmor-gps]') as HTMLButtonElement;

    const ledsWrap = this.overlay.querySelector('[data-radmor-leds]') as HTMLElement;
    for (let i = 1; i <= 9; i++) {
      const led = document.createElement('div');
      led.className = 'radmor-led';
      led.textContent = `S${i}`;
      ledsWrap.appendChild(led);
      this.ledEls.push(led);
    }

    const chWrap = this.overlay.querySelector('[data-radmor-channels]') as HTMLElement;
    const chSpecs: Array<{ id: ChannelId; sub: string }> = [
      { id: 'K1', sub: '148.2' },
      { id: 'K2', sub: '152.6' },
      { id: 'K3', sub: '164.0' },
      { id: 'K4', sub: '168.5' },
    ];
    for (const spec of chSpecs) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'radmor-ch-btn';
      btn.innerHTML = `<strong>${spec.id}</strong><span>${spec.sub}</span>`;
      btn.addEventListener('click', () => {
        this.activeChannel = spec.id;
        this.statusOverride = null;
        this.playSquelchBeep(false);
        this.render();
      });
      chWrap.appendChild(btn);
      this.chBtns.set(spec.id, btn);
    }

    this.overlay.querySelector('[data-radmor-close]')?.addEventListener('click', () => this.close());
    this.overlay.addEventListener('click', (ev) => {
      if (ev.target === this.overlay) this.close();
    });
    this.pttBtn.addEventListener('click', () => this.handlePtt());
    this.gpsBtn.addEventListener('click', () => {
      if (!this.currentWaypoint) return;
      this.playSquelchBeep(true);
      this.callbacks.onSetGpsWaypoint?.(
        this.currentWaypoint.x,
        this.currentWaypoint.z,
        this.currentWaypoint.label,
      );
      this.statusOverride = `Wyznaczono namiar na mapie → ${this.currentWaypoint.label}.`;
      this.render();
    });

    this.onKeyDown = (ev: KeyboardEvent) => {
      if (this.openState && ev.key === 'Escape') {
        ev.preventDefault();
        ev.stopPropagation();
        this.close();
      }
    };
    window.addEventListener('keydown', this.onKeyDown);
    document.body.appendChild(this.overlay);

    const snap = gameStore.getSnapshot();
    this.playerX = snap.playerX;
    this.playerZ = snap.playerZ;
    this.interiorId = snap.currentInterior;
    this.render();
  }

  public isOpen(): boolean {
    return this.openState;
  }

  public reloadFromStorage(): void {
    this.progress = loadProgress();
    this.render();
  }

  public toggle(): void {
    if (this.openState) this.close();
    else this.open();
  }

  public open(): void {
    if (this.openState) return;
    const snap = gameStore.getSnapshot();
    this.playerX = snap.playerX;
    this.playerZ = snap.playerZ;
    this.interiorId = snap.currentInterior;
    this.openState = true;
    this.overlay.hidden = false;
    this.playSquelchBeep(false);
    this.render();
    this.callbacks.onOverlayChange?.(true);
  }

  public close(): void {
    if (!this.openState) return;
    this.openState = false;
    this.overlay.hidden = true;
    this.callbacks.onOverlayChange?.(false);
  }

  public updatePosition(x: number, z: number, interiorId: string | null): void {
    this.playerX = x;
    this.playerZ = z;
    this.interiorId = interiorId;
    if (this.openState) {
      this.render();
    }
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    if (this.openState) {
      this.openState = false;
      this.callbacks.onOverlayChange?.(false);
    }
    this.overlay.remove();
    if (this.audioCtx) {
      void this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
  }

  private ensureAudio(): AudioContext | null {
    try {
      if (!this.audioCtx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return null;
        this.audioCtx = new AudioCtx();
      }
      if (this.audioCtx.state === 'suspended') {
        void this.audioCtx.resume().catch(() => {});
      }
      return this.audioCtx;
    } catch {
      return null;
    }
  }

  /** Krótki szum UKF (squelch) + dwutonowy roger-beep 1480 Hz → 1860 Hz. */
  private playSquelchBeep(strong: boolean): void {
    if (audioEngine.isMuted) return;
    const ctx = this.ensureAudio();
    if (!ctx) return;
    const now = ctx.currentTime;

    // 1. Szum squelch (biały szum przez filtr pasmowy)
    const dur = 0.085;
    const bufferSize = Math.floor(ctx.sampleRate * dur);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * 0.4;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1800;
    bp.Q.value = 1.6;
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.001, now);
    nGain.gain.linearRampToValueAtTime(strong ? 0.1 : 0.06, now + 0.01);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    noise.connect(bp);
    bp.connect(nGain);
    nGain.connect(ctx.destination);
    noise.start(now);
    noise.stop(now + dur);

    // 2. Roger-beep 1480 Hz -> 1860 Hz
    const osc = ctx.createOscillator();
    const oGain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(1480, now + 0.06);
    osc.frequency.setValueAtTime(1860, now + 0.125);
    oGain.gain.setValueAtTime(0.001, now + 0.055);
    oGain.gain.linearRampToValueAtTime(strong ? 0.075 : 0.045, now + 0.065);
    oGain.gain.setValueAtTime(strong ? 0.075 : 0.045, now + 0.185);
    oGain.gain.exponentialRampToValueAtTime(0.001, now + 0.215);
    osc.connect(oGain);
    oGain.connect(ctx.destination);
    osc.start(now + 0.055);
    osc.stop(now + 0.22);
  }

  private handlePtt(): void {
    if (this.activeChannel === 'K4') {
      this.playSquelchBeep(true);
      const hint = this.computeContextualHint();
      this.statusOverride = `${hint.title}\n\n${hint.body}`;
      this.currentWaypoint = hint.waypoint ?? null;
      this.render();
      return;
    }

    const q = QUEST_BY_ID[this.activeChannel];
    if (this.progress.completed[q.id]) {
      this.playSquelchBeep(false);
      this.statusOverride = `[ZAKOŃCZONO] ${q.rewardTitle}. Częstotliwość ${q.freq} w stanie czuwania.`;
      this.render();
      return;
    }

    const stepIdx = this.progress.stepByChannel[q.id];
    const step = q.steps[stepIdx];
    if (!step) return;

    if (q.requiresInterior && this.interiorId !== q.requiresInterior) {
      this.playSquelchBeep(false);
      this.statusOverride =
        'Brak zasięgu! Ten przekaźnik działa wyłącznie w Podziemnym Mieście (Metro M-47). Zejdź pod ziemię i spróbuj ponownie.';
      this.render();
      return;
    }

    const dist = dist2D(this.playerX, this.playerZ, step.x, step.z);
    if (dist <= CHECKPOINT_RADIUS) {
      this.playSquelchBeep(true);
      const nextIdx = stepIdx + 1;
      this.progress.stepByChannel[q.id] = nextIdx;
      if (nextIdx >= q.steps.length) {
        this.progress.completed[q.id] = true;
        saveProgress(this.progress);
        this.statusOverride = `${step.confirmReply}\n\n★ Nagroda: +${q.rewardCash.toLocaleString('pl-PL')} zł · +${q.rewardXp} XP`;
        this.currentWaypoint = null;
        this.callbacks.onReward?.(q.rewardCash, q.rewardXp, q.rewardTitle, q.rewardSummary);
      } else {
        saveProgress(this.progress);
        const nextStep = q.steps[nextIdx];
        this.statusOverride = `${step.confirmReply}\n\nKolejny punkt: ${nextStep.label}`;
        this.currentWaypoint = { x: nextStep.x, z: nextStep.z, label: nextStep.label };
      }
    } else {
      this.playSquelchBeep(false);
      const sLevel = computeSignalLevel(dist, false);
      this.statusOverride = `Sygnał za słaby (S${sLevel}, ok. ${Math.round(dist)} m do celu). Podejdź w promień ${CHECKPOINT_RADIUS} m od: ${step.label}.`;
    }
    this.render();
  }

  private computeContextualHint(): HintResult {
    const snap = gameStore.getSnapshot();
    // 1. To samo źródło co karta „CEL” w HUD-zie, żeby podpowiedzi się nie rozjeżdżały.
    const objective = getCurrentObjective(snap, objectiveMemory.testimonyId);
    if (objective.id !== 'epilogue' && objective.id !== 'explore') {
      const t = objective.target;
      const body = [objective.title, objective.detail];
      if (objective.progress) {
        body.push(`${objective.progress.label}: ${objective.progress.done}/${objective.progress.total}`);
      }
      if (objective.note) body.push(objective.note);
      return {
        title: 'CENTRALA · BIEŻĄCY CEL',
        body: body.join('\n'),
        waypoint: t ? { x: t.world.x, z: t.world.z, label: t.label } : undefined,
      };
    }

    const collected = new Set(snap.collectedArtifacts);
    const heard = new Set(snap.heardEchoes);
    const completedQuests = new Set(snap.completedQuests);

    // 3. Aktywne zadanie poboczne
    const activeQuest = SIDE_QUESTS.find((sq) => !completedQuests.has(sq.id));
    if (activeQuest) {
      const cluesSet = new Set<string>();
      for (const a of ARTIFACTS) {
        if (collected.has(a.id)) cluesSet.add(a.clueTag);
      }
      for (const e of ECHOES) {
        if (heard.has(e.id)) cluesSet.add(e.clueTag);
      }
      const missingClue = activeQuest.requiredClues.find((c) => !cluesSet.has(c));
      if (missingClue) {
        const artForClue = ARTIFACTS.find((a) => a.clueTag === missingClue && !collected.has(a.id));
        if (artForClue) {
          return {
            title: `CENTRALA · ZADANIE: ${activeQuest.title}`,
            body: `${activeQuest.description}\nBrakujący ślad znajdziesz przy „${artForClue.title}” w regionie ${regionName(artForClue.region)}.`,
            waypoint: { x: artForClue.x, z: artForClue.z, label: artForClue.title },
          };
        }
        const echoForClue = ECHOES.find((e) => e.clueTag === missingClue && !heard.has(e.id));
        if (echoForClue) {
          return {
            title: `CENTRALA · ZADANIE: ${activeQuest.title}`,
            body: `${activeQuest.description}\nNasłuchuj echa „${echoForClue.title}” (${regionName(echoForClue.region)}).`,
            waypoint: { x: echoForClue.x, z: echoForClue.z, label: echoForClue.title },
          };
        }
      }
      const reg = REGIONS[activeQuest.region];
      return {
        title: `CENTRALA · ZADANIE: ${activeQuest.title}`,
        body: `${activeQuest.description}\nSprawdź region ${regionName(activeQuest.region)}.`,
        waypoint: reg
          ? { x: reg.center.x, z: reg.center.z, label: `${activeQuest.title} (${reg.name})` }
          : undefined,
      };
    }

    // 4. Najbliższy nieodkryty artefakt lub echo
    const nearestEcho = ECHOES
      .filter((e) => !heard.has(e.id) && e.accessibleAtWater >= snap.waterLevel && !e.interiorId)
      .sort(
        (a, b) =>
          dist2D(snap.playerX, snap.playerZ, a.x, a.z) -
          dist2D(snap.playerX, snap.playerZ, b.x, b.z),
      )[0];
    if (nearestEcho) {
      const d = Math.round(dist2D(snap.playerX, snap.playerZ, nearestEcho.x, nearestEcho.z));
      return {
        title: 'CENTRALA · WYKRYTO ECHO',
        body: `Najbliższe nieodsłuchane echo to „${nearestEcho.title}” (${nearestEcho.year}, ${nearestEcho.speaker}) w regionie ${regionName(nearestEcho.region)}, ok. ${d} m stąd.`,
        waypoint: { x: nearestEcho.x, z: nearestEcho.z, label: nearestEcho.title },
      };
    }

    return {
      title: 'CENTRALA · CZYSTA FALA',
      body: 'Wszystkie główne śluzy i echa naziemne są opracowane. Sprawdź kanały K1–K3 lub zejdź do Podziemnego Miasta M-47.',
    };
  }

  private render(): void {
    for (const [id, btn] of this.chBtns) {
      btn.classList.toggle('active', id === this.activeChannel);
      const isDone = id !== 'K4' && this.progress.completed[id];
      btn.classList.toggle('done', isDone);
    }

    if (this.activeChannel === 'K4') {
      this.freqEl.textContent = '168.5 MHz';
      this.chTitleEl.textContent = 'CENTRALA · PODPOWIEDŹ';
      this.callerEl.textContent = 'Dyspozytor Centrali (automat)';
      this.msgEl.textContent =
        this.statusOverride ??
        'Kanał pomocniczy Centrali. Wciśnij PTT („Poproś o podpowiedź”), aby otrzymać konkretną wskazówkę na podstawie Twoich zeznań, śluz i najbliższych śladów.';
      this.targetLineEl.innerHTML = '<span>Tryb: Analiza akt śledztwa</span><span>Namiar: dostępny</span>';
      this.pttBtn.textContent = 'PTT · Poproś o podpowiedź';
      this.pttBtn.classList.add('ready');
      this.setLeds(7, 'S7 · Centrala');
      this.gpsBtn.hidden = !this.currentWaypoint;
      return;
    }

    const q = QUEST_BY_ID[this.activeChannel];
    const done = this.progress.completed[q.id];
    const stepIdx = this.progress.stepByChannel[q.id];
    const step = q.steps[stepIdx];

    this.freqEl.textContent = q.freq;
    this.chTitleEl.textContent = q.title;
    this.callerEl.textContent = `${q.caller} · nagroda ${q.rewardCash.toLocaleString('pl-PL')} zł + ${q.rewardXp} XP`;

    if (done || !step) {
      this.msgEl.textContent =
        this.statusOverride ?? `★ ${q.rewardTitle}\n${q.rewardSummary}`;
      this.targetLineEl.innerHTML = '<span>Status: UKOŃCZONO</span><span>Łączność czysta</span>';
      this.pttBtn.textContent = 'PTT · Sprawdź nośną';
      this.pttBtn.classList.remove('ready');
      this.setLeds(9, 'S9 · Czysta nośna');
      this.currentWaypoint = null;
      this.gpsBtn.hidden = true;
      return;
    }

    const interiorMismatch = Boolean(q.requiresInterior && this.interiorId !== q.requiresInterior);
    const dist = dist2D(this.playerX, this.playerZ, step.x, step.z);
    const sLevel = computeSignalLevel(dist, interiorMismatch);
    const inRange = !interiorMismatch && dist <= CHECKPOINT_RADIUS;

    if (!this.statusOverride) {
      this.msgEl.textContent = `${q.intro}\n\n• ${step.prompt}`;
    } else {
      this.msgEl.textContent = this.statusOverride;
    }

    if (interiorMismatch) {
      this.targetLineEl.innerHTML = `<span>Cel: ${step.label}</span><span>Wymagane: Metro M-47</span>`;
      this.setLeds(1, 'S1 · Brak zasięgu (podziemia)');
      this.currentWaypoint = null;
      this.gpsBtn.hidden = true;
    } else {
      this.targetLineEl.innerHTML = `<span>Cel: ${step.label}</span><span>Dystans: ${Math.round(dist)} m</span>`;
      this.setLeds(
        sLevel,
        inRange ? `S9 · W ZASIĘGU! (${Math.round(dist)} m)` : `S${sLevel} · ${Math.round(dist)} m`,
      );
      this.currentWaypoint = { x: step.x, z: step.z, label: step.label };
      this.gpsBtn.hidden = false;
    }

    this.pttBtn.textContent = inRange
      ? 'PTT · Zalicz przekaźnik!'
      : 'PTT · Nadawaj / Odpowiedz';
    this.pttBtn.classList.toggle('ready', inRange);
  }

  private setLeds(level: number, label: string): void {
    this.signalLabelEl.textContent = label;
    for (let i = 0; i < this.ledEls.length; i++) {
      const idx = i + 1;
      const el = this.ledEls[i];
      el.classList.remove('on-green', 'on-amber');
      if (idx <= level) {
        el.classList.add(idx >= 7 ? 'on-amber' : 'on-green');
      }
    }
  }
}

export default RadmorWalkieController;
