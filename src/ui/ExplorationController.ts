/**
 * ExplorationController — Panel Eksploracji pod klawiszem [I] w Trybie Eksploracji.
 * Styl istniejących paneli (.szx-sheet), Esc zamyka, wszystko po polsku (>= 11 px).
 * Jedno źródło prawdy: `gameStore.exploration` (stan runtime, nigdy nie zapisuje).
 */

import { IS_MOBILE } from '../mobile/device';
import { CLASSIC_ORDER, VEHICLE_ORDER, VEHICLES } from '../data/combat';
import { INTERIORS, REGIONS } from '../data/world';
import { gameStore } from '../systems/GameStore';
import {
  DAY_PHASE_LABELS,
  WATER_LABELS,
  WEATHER_LABELS,
  type DayPhase,
  type InteriorId,
  type RegionId,
  type VehicleId,
  type WaterLevel,
  type WeatherKind,
} from '../types/game';

export interface ExplorationStateView {
  waterLevel: WaterLevel;
  hour: number;
  phase: DayPhase;
  phaseLabel: string;
  weather: WeatherKind;
  flying: boolean;
  enemiesDisabled: boolean;
  activeVehicle: VehicleId;
  currentRegion: RegionId;
  currentInterior: InteriorId | null;
}

export interface ExplorationCallbacks {
  getState: () => ExplorationStateView;
  canOpen: () => boolean;
  onOverlayChange: (open: boolean) => void;
  onSetWaterLevel: (level: WaterLevel) => void;
  onSetTimeHour: (hour: number) => void;
  onAdvanceTime: () => void;
  onSetWeather: (weather: WeatherKind) => void;
  onSpawnVehicle: (id: VehicleId) => void;
  onSpawnBoat: () => void;
  onTeleportRegion: (id: RegionId) => void;
  onEnterInterior: (id: InteriorId) => void;
  onExitInterior: () => void;
  onToggleFly: () => void;
  onToggleEnemies: () => void;
}

const STYLE_ID = 'sz-explo-styles';

const EXPLO_STYLES = `
.sz-explo .szx-sheet{width:min(980px,95vw);max-height:92vh}
.sz-explo-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(175px,1fr));gap:6px;margin-top:8px}
.sz-explo-grid--wide{grid-template-columns:repeat(auto-fill,minmax(200px,1fr))}
.sz-explo-pills{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
.sz-explo button.is-on{background:var(--a);border-color:var(--a);color:#f4eedd;box-shadow:0 0 0 1px var(--m)}
.sz-explo button.is-on:hover{background:#2d425c}
.sz-explo-sub{display:block;font:400 11px/1.3 var(--mono);opacity:.82;margin-top:2px}
.sz-explo-item{text-align:left;padding:7px 9px;font:600 12px/1.25 var(--mono)}
.sz-explo-hint{margin:8px 0 0;font:12px/1.4 var(--mono);color:rgba(43,38,32,.85)}
.sz-explo-badge{display:inline-block;padding:3px 9px;border:1px solid var(--m);background:#f4eedd;font:700 11px var(--mono);letter-spacing:.08em;color:var(--a)}
`;

const WATER_LEVELS: readonly WaterLevel[] = [3, 2, 1, 0];
const WEATHER_LIST: readonly WeatherKind[] = ['mist', 'rain', 'amber_dusk', 'stillness', 'salt_storm'];
const TIME_PRESETS: ReadonlyArray<{ label: string; hour: number; phase: DayPhase }> = [
  { label: 'Świt (06:30)', hour: 6.5, phase: 'dawn' },
  { label: 'Dzień (13:00)', hour: 13, phase: 'day' },
  { label: 'Zmierzch (17:30)', hour: 17.5, phase: 'dusk' },
  { label: 'Noc (23:30)', hour: 23.5, phase: 'night' },
];

const REGION_LIST = Object.values(REGIONS);
const INTERIOR_LIST = Object.values(INTERIORS);

function esc(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatHour(hour: number): string {
  const h = ((Math.floor(hour) % 24) + 24) % 24;
  const m = Math.floor((hour - Math.floor(hour)) * 60);
  return `${String(h).padStart(2, '0')}:${String(Math.max(0, Math.min(59, m))).padStart(2, '0')}`;
}

export class ExplorationController {
  private readonly callbacks: ExplorationCallbacks;
  private readonly root: HTMLDivElement;
  private readonly overlay: HTMLDivElement;
  private openState = false;

  constructor(callbacks: ExplorationCallbacks) {
    this.callbacks = callbacks;
    if (!document.getElementById(STYLE_ID)) {
      const style = document.createElement('style');
      style.id = STYLE_ID;
      style.textContent = EXPLO_STYLES;
      document.head.appendChild(style);
    }

    this.root = document.createElement('div');
    this.root.className = 'szx sz-explo';
    this.overlay = document.createElement('div');
    this.overlay.className = 'szx-overlay';
    this.overlay.setAttribute('role', 'dialog');
    this.overlay.setAttribute('aria-modal', 'true');
    this.overlay.setAttribute('aria-label', 'Panel Eksploracji');
    this.overlay.hidden = true;
    this.root.appendChild(this.overlay);
    document.body.appendChild(this.root);

    this.overlay.addEventListener('click', this.onClick);
    window.addEventListener('keydown', this.onKeyDown, true);
  }

  isOpen(): boolean {
    return this.openState;
  }

  open(): void {
    if (!gameStore.exploration) return;
    if (this.openState) {
      this.render();
      return;
    }
    this.openState = true;
    this.overlay.hidden = false;
    this.render();
    this.callbacks.onOverlayChange(true);
  }

  close(): void {
    if (!this.openState) return;
    this.openState = false;
    this.overlay.hidden = true;
    this.overlay.innerHTML = '';
    this.callbacks.onOverlayChange(false);
  }

  toggle(): void {
    if (!gameStore.exploration) return;
    if (this.openState) this.close();
    else if (this.callbacks.canOpen()) this.open();
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown, true);
    this.overlay.removeEventListener('click', this.onClick);
    this.root.remove();
  }

  render(): void {
    if (!this.openState) return;
    const st = this.callbacks.getState();

    const waterBtns = WATER_LEVELS.map((lvl) => {
      const w = WATER_LABELS[lvl];
      const on = st.waterLevel === lvl;
      return `<button type="button" class="${on ? 'is-on' : ''}" data-ex="water" data-val="${lvl}" aria-pressed="${on}">${esc(w.meter)} · ${esc(w.title)}</button>`;
    }).join('');

    const timeBtns = TIME_PRESETS.map((p) => {
      const on = st.phase === p.phase;
      return `<button type="button" class="${on ? 'is-on' : ''}" data-ex="time" data-val="${p.hour}" aria-pressed="${on}">${esc(p.label)}</button>`;
    }).join('');

    const weatherBtns = WEATHER_LIST.map((w) => {
      const on = st.weather === w;
      return `<button type="button" class="${on ? 'is-on' : ''}" data-ex="weather" data-val="${w}" aria-pressed="${on}">${esc(WEATHER_LABELS[w])}</button>`;
    }).join('');

    const vehicleBtns = [...VEHICLE_ORDER, ...CLASSIC_ORDER].map((id) => {
      const v = VEHICLES[id];
      const on = st.activeVehicle === id;
      return `<button type="button" class="${on ? 'is-on' : ''}" data-ex="vehicle" data-val="${id}">${esc(v.name)}</button>`;
    }).join('');

    const regionBtns = REGION_LIST.map((r) => {
      const on = st.currentInterior === null && st.currentRegion === r.id;
      return `<button type="button" class="sz-explo-item${on ? ' is-on' : ''}" data-ex="region" data-val="${r.id}">
        <span>${esc(r.name)}</span>
        <span class="sz-explo-sub">${esc(WATER_LABELS[r.requiredWaterLevel].meter)}</span>
      </button>`;
    }).join('');

    const interiorBtns = INTERIOR_LIST.map((i) => {
      const on = st.currentInterior === i.id;
      const regName = REGIONS[i.region]?.name ?? i.region;
      return `<button type="button" class="sz-explo-item${on ? ' is-on' : ''}" data-ex="interior" data-val="${i.id}">
        <span>${esc(i.name)}</span>
        <span class="sz-explo-sub">${esc(regName)}</span>
      </button>`;
    }).join('');

    this.overlay.innerHTML = `
      <div class="szx-sheet">
        <header class="szx-head">
          <div>
            <h2>Panel Eksploracji</h2>
            <p>Tryb swobodny · wszystko odblokowane · bez zapisywania · skrót [I]</p>
          </div>
          <div>
            <span class="sz-explo-badge">${esc(formatHour(st.hour))} · ${esc(st.phaseLabel || DAY_PHASE_LABELS.day)}</span>
            <button type="button" data-ex="close">Zamknij [Esc]</button>
          </div>
        </header>

        <section class="szx-group">
          <h3>Poziom rzeki</h3>
          <div class="sz-explo-pills">${waterBtns}</div>
          <p class="sz-explo-hint">Część obiektów i dno rzeki (-2,4 m) odsłaniają się dopiero przy niższej wodzie.</p>
        </section>

        <section class="szx-group">
          <h3>Pora dnia i pogoda</h3>
          <div class="sz-explo-pills">
            ${timeBtns}
            <button type="button" data-ex="time-step">+3 godz. [T]</button>
          </div>
          <div class="sz-explo-pills">${weatherBtns}</div>
        </section>

        <section class="szx-group">
          <h3>Lot i przeciwnicy</h3>
          <div class="sz-explo-pills">
            <button type="button" class="${st.flying ? 'is-on' : ''}" data-ex="fly" aria-pressed="${st.flying}">
              Swobodny lot / przenikanie: ${st.flying ? 'WŁĄCZONY' : 'WYŁĄCZONY'}
            </button>
            <button type="button" class="${st.enemiesDisabled ? '' : 'is-on'}" data-ex="enemies" aria-pressed="${!st.enemiesDisabled}">
              Przeciwnicy: ${st.enemiesDisabled ? 'WYŁĄCZENI' : 'WŁĄCZENI'}
            </button>
          </div>
          <p class="sz-explo-hint">${IS_MOBILE ? 'Lot: gałka leci tam, gdzie patrzysz, strzałki w górę i w dół, do oporu szybciej.' : 'Lot: W/S/A/D ruch, Spacja w górę, C w dół, Shift szybciej.'} Wyłączenie lotu bezpiecznie stawia na wolnym gruncie.</p>
        </section>

        <section class="szx-group">
          <h3>Pojazdy i łódź przy mnie</h3>
          <div class="sz-explo-pills">
            ${vehicleBtns}
            <button type="button" data-ex="boat">Postaw łódź Józefa przy mnie</button>
          </div>
        </section>

        <section class="szx-group">
          <h3>Przenieś do regionu (${REGION_LIST.length})</h3>
          <div class="sz-explo-grid">${regionBtns}</div>
        </section>

        <section class="szx-group">
          <h3>Wejdź do wnętrza (${INTERIOR_LIST.length})${st.currentInterior ? ' · <button type="button" data-ex="exit-interior" style="margin-left:8px;padding:2px 8px;font-size:11px">Wyjdź na zewnątrz</button>' : ''}</h3>
          <div class="sz-explo-grid sz-explo-grid--wide">${interiorBtns}</div>
        </section>
      </div>
    `;
  }

  private readonly onClick = (ev: Event): void => {
    const target = ev.target as HTMLElement | null;
    if (!target) return;
    if (target === this.overlay) {
      this.close();
      return;
    }
    const btn = target.closest<HTMLElement>('[data-ex]');
    if (!btn) return;
    const act = btn.dataset.ex;
    const val = btn.dataset.val ?? '';
    switch (act) {
      case 'close':
        this.close();
        return;
      case 'water': {
        const lvl = Number(val) as WaterLevel;
        if (lvl === 0 || lvl === 1 || lvl === 2 || lvl === 3) {
          this.callbacks.onSetWaterLevel(lvl);
          this.render();
        }
        return;
      }
      case 'time':
        this.callbacks.onSetTimeHour(Number(val));
        this.render();
        return;
      case 'time-step':
        this.callbacks.onAdvanceTime();
        this.render();
        return;
      case 'weather':
        this.callbacks.onSetWeather(val as WeatherKind);
        this.render();
        return;
      case 'fly':
        this.callbacks.onToggleFly();
        this.render();
        return;
      case 'enemies':
        this.callbacks.onToggleEnemies();
        this.render();
        return;
      case 'vehicle':
        this.callbacks.onSpawnVehicle(val as VehicleId);
        this.close();
        return;
      case 'boat':
        this.callbacks.onSpawnBoat();
        this.close();
        return;
      case 'region':
        this.callbacks.onTeleportRegion(val as RegionId);
        this.close();
        return;
      case 'interior':
        this.callbacks.onEnterInterior(val as InteriorId);
        this.close();
        return;
      case 'exit-interior':
        this.callbacks.onExitInterior();
        this.close();
        return;
    }
  };

  private readonly onKeyDown = (ev: KeyboardEvent): void => {
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    const target = ev.target as HTMLElement | null;
    const typing =
      !!target &&
      (target.isContentEditable ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.tagName === 'INPUT');

    if (this.openState) {
      if (ev.key === 'Escape' || ev.code === 'KeyI') {
        if (!typing || ev.key === 'Escape') {
          ev.preventDefault();
          ev.stopImmediatePropagation();
          if (!ev.repeat) this.close();
        }
        return;
      }
      if (ev.key !== 'Tab' && ev.key !== 'Enter' && ev.code !== 'Space') {
        ev.stopImmediatePropagation();
      }
      return;
    }

    if (typing || !gameStore.exploration) return;
    if (ev.code === 'KeyI' && !ev.repeat) {
      if (!this.callbacks.canOpen()) return;
      ev.preventDefault();
      ev.stopImmediatePropagation();
      this.open();
    }
  };
}
