/**
 * TouchUi — cały interfejs rozgrywki na telefonie: gałka, kamera pod prawym kciukiem, przyciski zależne
 * od tego, czym gracz jedzie, oraz menu pod przyciskiem w rogu. Zastępuje komputerową kartę, pasek
 * bojowy, oscyloskop i pasek skrótów (chowa je `mobile.css`).
 */

import type { GameEngine } from '../engine/Engine';
import { REGIONS, INTERIORS } from '../data/world';
import { formatZloty, VEHICLES, WEAPONS } from '../data/combat';
import type { Objective } from '../data/objectives';
import { WATER_LABELS, WEATHER_LABELS, type GameSnapshot, type InteractableTarget } from '../types/game';
import { androidBridge, applyScreenTurn, buzz, nextScreenTurn, screenTurn, SCREEN_TURN_LABEL, sendKey, tapKey, type ControlMode } from './device';
import { ICONS, type IconName } from './icons';
import { touchText } from './touchText';
import './mobile.css';

export interface TouchUiOptions {
  engine: GameEngine;
  /** Czy otwarte jest cokolwiek poza menu telefonu (dialog, kodeks, przerywnik…). */
  isOverlayOpen: () => boolean;
  /** Menu telefonu otwarte lub zamknięte: silnik ma przeliczyć blokadę wejścia. */
  onMenuChange: () => void;
  getObjective: () => Objective | null;
  describeTarget: (target: InteractableTarget) => string;
  onHeal: () => void;
  onCycleWeapon: () => void;
  onExitToTitle: () => void;
}

interface Button {
  id: string;
  icon: IconName;
  label: string;
  /** Kształt i miejsce w układzie (klasa CSS). */
  slot: string;
  press: () => void;
  release?: () => void;
}

/** Przytrzymywany klawisz pod przyciskiem. */
const hold = (code: string): Pick<Button, 'press' | 'release'> => ({
  press: () => sendKey('keydown', code),
  release: () => sendKey('keyup', code),
});

const STICK_RADIUS = 52;
const DEAD = 0.12;
/** Wychylenie „do oporu” włącza bieg. */
const RUN_AT = 0.98;
const LOOK_GAIN = 1.3;

const esc = (v: string): string =>
  v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);

export class TouchUi {
  private readonly o: TouchUiOptions;
  private readonly look = document.createElement('div');
  private readonly root = document.createElement('div');
  private readonly menuEl = document.createElement('div');

  private mode: ControlMode | null = null;
  private buttons: Button[] = [];
  private readonly held = new Map<number, Button>();
  private visible = false;
  private menuOpen = false;
  private goalOpen = false;
  private snapshot: GameSnapshot | null = null;
  /** Ostatnio wpisane wartości, żeby nie ruszać DOM-u bez potrzeby. */
  private readonly cache = new Map<string, string>();

  private stickId = -1;
  private stickX = 0;
  private stickY = 0;
  private readonly lookPointers = new Map<number, { x: number; y: number }>();
  private pinch = 0;
  private gasId = -1;
  private lastBack = 0;

  constructor(options: TouchUiOptions) {
    this.o = options;
    document.documentElement.classList.add('is-mobile');

    this.look.className = 'mui-look';
    document.getElementById('viewport')?.append(this.look);

    this.root.className = 'mui';
    this.root.hidden = true;
    this.root.innerHTML = `
      <div class="mui-left">
        <button type="button" class="mui-vitals" data-mui="character" aria-label="Postać i broń">
          <span class="mui-level" data-m="level"></span>
          <span class="mui-bars">
            <i class="mui-bar mui-bar--hp"><b data-m="hp"></b></i>
            <i class="mui-bar mui-bar--lamp"><b data-m="lamp"></b></i>
          </span>
          <span class="mui-hpval" data-m="hpval"></span>
        </button>
        <button type="button" class="mui-goal" data-mui="goal" data-m="goalbox" hidden>
          <span class="mui-goal__head"><span data-m="goalkick">CEL</span><i data-m="goalarrow">↑</i><b data-m="goaldist"></b></span>
          <span class="mui-goal__title" data-m="goaltitle"></span>
          <span class="mui-goal__more" data-m="goalmore"></span>
        </button>
      </div>
      <div class="mui-right">
        <button type="button" class="mui-key mui-key--menu" data-mui="menu" aria-label="Menu">${ICONS.menu}</button>
        <span class="mui-clock" data-m="clock"></span>
      </div>
      <div class="mui-stickzone"><div class="mui-stick"><i></i></div></div>
      <div class="mui-speed" data-m="speedbox" hidden><b data-m="speed"></b><span>km/h</span></div>
      <button type="button" class="mui-use" data-m="use" hidden>
        ${ICONS.use}<span><b data-m="uselabel"></b><small data-m="usesub"></small></span>
      </button>
      <div class="mui-pad" data-m="pad"></div>
      <div class="mui-throttle" data-m="throttle" hidden><i></i><span>GAZ</span></div>`;
    document.body.append(this.root);

    this.menuEl.className = 'mui-menu';
    this.menuEl.hidden = true;
    this.menuEl.setAttribute('role', 'dialog');
    this.menuEl.setAttribute('aria-label', 'Menu');
    document.body.append(this.menuEl);

    applyScreenTurn();

    this.bindStick();
    this.bindLook();
    this.bindButtons();
    this.bindThrottle();
    this.root.addEventListener('contextmenu', (e) => e.preventDefault());
    this.menuEl.addEventListener('click', this.onMenuClick);
    window.addEventListener('blur', () => this.releaseAll());
    document.addEventListener('visibilitychange', () => document.hidden && this.releaseAll());
    // „Wstecz” na Androidzie (MainActivity woła tę funkcję); zwraca, czy zamknąć aplikację
    (window as unknown as { solBack: () => void }).solBack = () => this.back();
  }

  isMenuOpen(): boolean {
    return this.menuOpen;
  }

  // ── Klatka ───────────────────────────────────────────────────────────────

  update(s: GameSnapshot): void {
    this.snapshot = s;
    const ui = document.getElementById('ui-root')?.dataset;
    const photo = ui?.photo === 'on';
    const mode = this.o.engine.controlMode;
    const show = ui?.screen === 'game' && !this.menuOpen && !this.o.isOverlayOpen();
    if (show !== this.visible) {
      this.visible = show;
      this.root.hidden = !show;
      if (!show) this.releaseAll();
    }
    this.root.classList.toggle('is-photo', photo);
    if (!show) return;
    if (mode !== this.mode || this.cache.get('vehicle') !== this.vehicleKey(s)) this.setMode(mode, s);

    const explo = !!s.exploration;
    const c = s.combat;
    const hp = explo ? 1 : clamp(c.hp / Math.max(1, c.maxHp), 0, 1);
    const lamp = explo ? 1 : clamp(c.lampEnergy / Math.max(1, c.maxLampEnergy), 0, 1);
    this.style('hp', 'width', `${Math.round(hp * 100)}%`);
    this.style('lamp', 'width', `${Math.round(lamp * 100)}%`);
    this.text('hpval', explo ? '∞' : String(Math.max(0, Math.round(c.hp))));
    this.text('level', String(s.progression.level));
    this.flag('level', 'has-points', s.progression.skillPoints > 0);
    this.root.classList.toggle('is-low', hp <= 0.3);
    this.root.classList.toggle('is-combat', c.inCombat);
    const hour = s.timeOfDay.hour;
    this.text('clock', `${String(Math.floor(hour)).padStart(2, '0')}:${String(Math.floor((hour % 1) * 60)).padStart(2, '0')}`);

    this.updateGoal(s);
    this.updateTarget(s, mode);
    this.updateSpeed(s, mode);
    if (mode === 'foot') this.updateFoot(s);
    if (mode === 'plane') {
      const st = this.o.engine.plane.status;
      this.style('throttle', '--v', String(Math.round(st.throttle * 100) / 100));
      this.btnFlag('exit', 'is-off', !st.canExit);
    }
  }

  private updateGoal(s: GameSnapshot): void {
    const goal = s.exploration ? null : this.o.getObjective();
    this.hide('goalbox', !goal);
    if (!goal) return;
    this.text('goalkick', goal.isSideQuest ? 'POBOCZNE' : 'CEL');
    this.text('goaltitle', touchText(goal.title));
    const more = [goal.detail, goal.note, goal.progress ? `${goal.progress.label} ${goal.progress.done}/${goal.progress.total}` : '']
      .filter(Boolean)
      .join(' ');
    this.text('goalmore', touchText(more));
    this.flag('goalbox', 'is-open', this.goalOpen);
    const t = goal.target;
    this.hide('goalarrow', !t);
    if (!t) {
      this.text('goaldist', '');
      return;
    }
    const dx = t.x - s.playerX;
    const dz = t.z - s.playerZ;
    const yaw = this.o.engine.cameraYaw;
    const forward = -Math.sin(yaw) * dx - Math.cos(yaw) * dz;
    const right = Math.cos(yaw) * dx - Math.sin(yaw) * dz;
    this.style('goalarrow', 'transform', `rotate(${Math.atan2(right, forward).toFixed(1)}rad)`);
    const dist = Math.hypot(dx, dz);
    this.text('goaldist', dist >= 1000 ? `${(dist / 1000).toFixed(1).replace('.', ',')} km` : `${Math.round(dist)} m`);
  }

  private updateTarget(s: GameSnapshot, mode: ControlMode): void {
    const t = s.activeTarget;
    // z auta wysiada się osobnym przyciskiem
    const show = !!t && mode !== 'car' && mode !== 'plane' && mode !== 'transit';
    this.hide('use', !show);
    if (mode === 'car') this.btnFlag('exit', 'is-off', Math.abs(this.o.engine.driving.speed) >= 4);
    if (!show) return;
    const cart = mode === 'minecart' ? s.minecart : undefined;
    if (cart) {
      const turn = { '-1': 'w lewo', '0': 'prosto', '1': 'w prawo' }[String(cart.switchDir) as '-1' | '0' | '1'];
      const next = cart.upcomingBranches.map((b) => `${b.dir < 0 ? '◀' : b.dir > 0 ? '▶' : '▲'} ${b.label}`).join('  ');
      this.text('uselabel', 'Wysiądź z wagonika');
      this.text('usesub', `Zwrotnica: ${turn}${next ? ` · ${next}` : ''}`);
      return;
    }
    this.text('uselabel', touchText(this.o.describeTarget(t)));
    this.text('usesub', touchText(t.sublabel ?? ''));
  }

  private updateSpeed(s: GameSnapshot, mode: ControlMode): void {
    const v =
      mode === 'car'
        ? this.o.engine.driving.speed
        : mode === 'boat'
          ? s.boat.speed
          : mode === 'handcar'
            ? s.handcar.speed
            : mode === 'minecart'
              ? (s.minecart?.speed ?? 0)
              : null;
    this.hide('speedbox', v === null);
    if (v !== null) this.text('speed', String(Math.round(Math.abs(v) * 3.6)));
  }

  private updateFoot(s: GameSnapshot): void {
    const p = s.progression;
    const w = WEAPONS[p.activeWeapon];
    this.btnText('weapon', `${w.id === 'lampa_blysk' ? 'Błysk' : w.shortName}${w.usesAmmo ? ` ${s.exploration ? '∞' : p.ammo}` : ''}`);
    this.btnText('heal', `Zioła ${s.exploration ? '∞' : p.heals}`);
    this.btnFlag('heal', 'is-off', !s.exploration && p.heals <= 0);
    // pierścień latarni zastępuje oscyloskop: im pełniejszy, tym bliżej coś ukrytego
    const el = this.btn('lantern');
    const k = String(Math.round(clamp(s.sonar.strength, 0, 1) * 20) / 20);
    if (el && el.style.getPropertyValue('--sig') !== k) el.style.setProperty('--sig', k);
  }

  // ── Zestawy przycisków ───────────────────────────────────────────────────

  private vehicleKey(s: GameSnapshot): string {
    return `${s.taxi?.activeVehicle ?? s.progression.activeVehicle ?? ''}`;
  }

  private setMode(mode: ControlMode, s: GameSnapshot): void {
    this.releaseAll();
    document.documentElement.classList.remove('mui-radio-open');
    this.mode = mode;
    this.cache.set('vehicle', this.vehicleKey(s));
    const engine = this.o.engine;
    const exit: Button = { id: 'exit', icon: 'exit', label: 'Wysiądź', slot: 'top1', press: () => tapKey('KeyE') };
    const lantern: Button = { id: 'lantern', icon: 'lantern', label: 'Latarnia', slot: 'second', press: () => engine.triggerSonar() };
    const vehicle = VEHICLES[s.taxi?.activeVehicle ?? s.progression.activeVehicle ?? 'maluch'] ?? VEHICLES.maluch;

    const sets: Record<ControlMode, Button[]> = {
      foot: [
        { id: 'attack', icon: 'attack', label: 'Atak', slot: 'main', press: () => void engine.attackWithActiveWeapon() },
        lantern,
        { id: 'dodge', icon: 'dodge', label: 'Unik', slot: 'third', press: () => void engine.triggerDodge() },
        { id: 'weapon', icon: 'weapon', label: '', slot: 'top1', press: this.o.onCycleWeapon },
        { id: 'heal', icon: 'heal', label: '', slot: 'top2', press: this.o.onHeal },
      ],
      car: [
        { id: 'gas', icon: 'up', label: 'Gaz', slot: 'gas', press: () => (engine.touch.gas = 1), release: () => (engine.touch.gas = 0) },
        { id: 'brake', icon: 'down', label: 'Hamulec', slot: 'brake', press: () => (engine.touch.brake = 1), release: () => (engine.touch.brake = 0) },
        { id: 'handbrake', icon: 'handbrake', label: 'Ręczny', slot: 'hand', ...hold('Space') },
        exit,
        { id: 'lights', icon: 'lights', label: 'Długie', slot: 'top2', press: () => tapKey('KeyL') },
        { id: 'horn', icon: 'horn', label: 'Klakson', slot: 'top3', press: () => tapKey('KeyH') },
        { id: 'courier', icon: 'parcel', label: 'Kurier', slot: 'top4', press: () => tapKey('KeyY') },
        { id: 'radio', icon: 'radio', label: 'Radio', slot: 'top6', press: () => void document.documentElement.classList.toggle('mui-radio-open') },
        ...(vehicle.canDoTaxi
          ? [{ id: 'taxi', icon: 'taxi', label: 'Taxi', slot: 'top5', press: () => tapKey('KeyG') } satisfies Button]
          : []),
      ],
      boat: [{ ...lantern, slot: 'main' }],
      handcar: [{ ...lantern, slot: 'main' }],
      ride: [],
      minecart: [
        { id: 'brake', icon: 'brake', label: 'Hamulec', slot: 'main', ...hold('Space') },
        { id: 'swr', icon: 'right', label: 'Zwrotnica', slot: 'second', press: () => tapKey('KeyD') },
        { id: 'swl', icon: 'left', label: 'Zwrotnica', slot: 'secondl', press: () => tapKey('KeyA') },
        { id: 'rev', icon: 'reverse', label: 'Zawróć', slot: 'top1', press: () => tapKey('KeyR') },
        { id: 'lamp', icon: 'lights', label: 'Reflektor', slot: 'top2', press: () => tapKey('KeyL') },
        { id: 'bell', icon: 'horn', label: 'Dzwonek', slot: 'top3', press: () => tapKey('KeyH') },
      ],
      plane: [
        { id: 'brake', icon: 'brake', label: 'Hamulec', slot: 'planebrake', ...hold('KeyB') },
        { id: 'view', icon: 'view', label: 'Kabina', slot: 'top2', press: () => tapKey('KeyV') },
        exit,
      ],
      fly: [
        { id: 'up', icon: 'up', label: 'W górę', slot: 'gas', ...hold('Space') },
        { id: 'down', icon: 'down', label: 'W dół', slot: 'brake', ...hold('KeyC') },
        { id: 'panel', icon: 'explore', label: 'Panel', slot: 'top1', press: () => tapKey('KeyI') },
      ],
      transit: [{ id: 'skip', icon: 'right', label: 'Pomiń', slot: 'main', press: () => tapKey('Space') }],
    };
    this.buttons = sets[mode];
    this.root.dataset.mode = mode;
    this.ref('pad').innerHTML = this.buttons
      .map(
        (b) =>
          `<button type="button" class="mui-btn mui-btn--${b.slot}" data-btn="${b.id}" aria-label="${esc(b.label || b.id)}">${ICONS[b.icon]}<span>${esc(b.label)}</span></button>`,
      )
      .join('');
    this.hide('throttle', mode !== 'plane');
  }

  // ── Dotyk ────────────────────────────────────────────────────────────────

  private bindStick(): void {
    const zone = this.root.querySelector<HTMLElement>('.mui-stickzone')!;
    const stick = zone.querySelector<HTMLElement>('.mui-stick')!;
    const knob = stick.firstElementChild as HTMLElement;
    const move = (e: PointerEvent): void => {
      const dx = (e.clientX - this.stickX) / STICK_RADIUS;
      const dy = (e.clientY - this.stickY) / STICK_RADIUS;
      const len = Math.hypot(dx, dy);
      const k = len > 1 ? 1 / len : 1;
      knob.style.transform = `translate(${(dx * k * STICK_RADIUS).toFixed(1)}px, ${(dy * k * STICK_RADIUS).toFixed(1)}px)`;
      const t = this.o.engine.touch;
      const live = len < DEAD ? 0 : (Math.min(1, len) - DEAD) / (1 - DEAD) / Math.max(len, 1e-3);
      t.moveX = dx * live;
      t.moveY = dy * live;
      t.run = len >= RUN_AT;
      stick.classList.toggle('is-run', t.run);
    };
    zone.addEventListener('pointerdown', (e) => {
      if (this.stickId !== -1) return;
      e.preventDefault();
      this.stickId = e.pointerId;
      zone.setPointerCapture(e.pointerId);
      // gałka pojawia się tam, gdzie padł kciuk
      const box = zone.getBoundingClientRect();
      this.stickX = clamp(e.clientX, box.left + STICK_RADIUS, box.right - STICK_RADIUS);
      this.stickY = clamp(e.clientY, box.top + STICK_RADIUS, box.bottom - STICK_RADIUS);
      stick.style.left = `${this.stickX - box.left}px`;
      stick.style.top = `${this.stickY - box.top}px`;
      stick.classList.add('is-held');
      move(e);
    });
    zone.addEventListener('pointermove', (e) => {
      if (e.pointerId === this.stickId) move(e);
    });
    const end = (e: PointerEvent): void => {
      if (e.pointerId === this.stickId) this.resetStick();
    };
    zone.addEventListener('pointerup', end);
    zone.addEventListener('pointercancel', end);
  }

  private resetStick(): void {
    this.stickId = -1;
    const stick = this.root.querySelector<HTMLElement>('.mui-stick')!;
    stick.classList.remove('is-held', 'is-run');
    stick.style.left = stick.style.top = '';
    (stick.firstElementChild as HTMLElement).style.transform = '';
    Object.assign(this.o.engine.touch, { moveX: 0, moveY: 0, run: false });
  }

  /** Reszta ekranu: jeden palec obraca kamerę, dwa przybliżają. */
  private bindLook(): void {
    const pts = this.lookPointers;
    const spread = (): number => {
      const [a, b] = [...pts.values()];
      return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
    };
    this.look.addEventListener('pointerdown', (e) => {
      if (!this.visible) return;
      e.preventDefault();
      this.look.setPointerCapture(e.pointerId);
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.pinch = spread();
    });
    this.look.addEventListener('pointermove', (e) => {
      const p = pts.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x;
      const dy = e.clientY - p.y;
      p.x = e.clientX;
      p.y = e.clientY;
      if (pts.size === 1) this.o.engine.rotateCameraBy(dx * LOOK_GAIN, dy * LOOK_GAIN);
      else if (pts.size === 2) {
        const now = spread();
        if (this.pinch > 10 && now > 10) this.o.engine.zoomCameraBy(this.pinch / now);
        this.pinch = now;
      }
    });
    const end = (e: PointerEvent): void => {
      pts.delete(e.pointerId);
      this.pinch = spread();
    };
    this.look.addEventListener('pointerup', end);
    this.look.addEventListener('pointercancel', end);
  }

  private bindButtons(): void {
    this.root.addEventListener('pointerdown', (e) => {
      const el = e.target as HTMLElement;
      const pad = el.closest<HTMLElement>('[data-btn]');
      if (pad) {
        e.preventDefault();
        const b = this.buttons.find((x) => x.id === pad.dataset.btn);
        if (!b) return;
        pad.setPointerCapture(e.pointerId);
        pad.classList.add('is-down');
        this.held.set(e.pointerId, b);
        buzz(8);
        b.press();
        return;
      }
      if (el.closest('.mui-use')) {
        e.preventDefault();
        buzz(12);
        this.o.engine.interact();
      }
    });
    const end = (e: PointerEvent): void => {
      const b = this.held.get(e.pointerId);
      if (!b) return;
      this.held.delete(e.pointerId);
      this.btn(b.id)?.classList.remove('is-down');
      b.release?.();
    };
    this.root.addEventListener('pointerup', end);
    this.root.addEventListener('pointercancel', end);
    this.root.addEventListener('click', (e) => {
      const act = (e.target as HTMLElement).closest<HTMLElement>('[data-mui]')?.dataset.mui;
      if (act === 'menu') this.openMenu();
      else if (act === 'character') tapKey('KeyK');
      else if (act === 'goal') this.goalOpen = !this.goalOpen;
    });
    // minimapa otwiera dużą mapę; w trybie pocztówki dotknięcie przywraca interfejs
    document.addEventListener('click', (e) => {
      if (!this.visible) return;
      const el = e.target as HTMLElement;
      if (el.closest('.szx-map')) tapKey('KeyM');
      else if (el.closest('.photo-hint')) tapKey('KeyP');
    });
  }

  private bindThrottle(): void {
    const bar = this.ref('throttle');
    const set = (e: PointerEvent): void => {
      const r = bar.getBoundingClientRect();
      this.o.engine.plane.setThrottle(1 - (e.clientY - r.top) / r.height);
    };
    bar.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.gasId = e.pointerId;
      bar.setPointerCapture(e.pointerId);
      set(e);
    });
    bar.addEventListener('pointermove', (e) => e.pointerId === this.gasId && set(e));
    const end = (): void => void (this.gasId = -1);
    bar.addEventListener('pointerup', end);
    bar.addEventListener('pointercancel', end);
  }

  private releaseAll(): void {
    for (const b of this.held.values()) {
      this.btn(b.id)?.classList.remove('is-down');
      b.release?.();
    }
    this.held.clear();
    this.lookPointers.clear();
    this.gasId = -1;
    this.o.engine.touch.gas = this.o.engine.touch.brake = 0;
    this.resetStick();
  }

  // ── Menu ─────────────────────────────────────────────────────────────────

  private openMenu(): void {
    const s = this.snapshot;
    if (!s || this.menuOpen) return;
    const region = REGIONS[s.currentRegion];
    const interior = s.currentInterior ? INTERIORS[s.currentInterior] : undefined;
    const goal = s.exploration ? null : this.o.getObjective();
    const water = WATER_LABELS[s.waterLevel];
    const tiles: ReadonlyArray<readonly [string, IconName, string]> = [
      ...(s.exploration ? [['KeyI', 'explore', 'Eksploracja'] as const] : []),
      ['KeyJ', 'codex', 'Kodeks'],
      ['KeyM', 'map', 'Mapa'],
      ['KeyK', 'person', 'Postać'],
      ['KeyB', 'board', 'Tablica'],
      ['KeyU', 'shop', 'Handel'],
      ['KeyF', 'radio', 'Radio'],
      ['KeyN', 'walkie', 'Radmor'],
      ['KeyX', 'camera', 'Aparat'],
      ['F4', 'farm', 'Firma'],
      ['KeyZ', 'paper', 'Gazeta'],
      ['KeyV', 'weather', s.currentInterior === 'kopalnia_s47' ? 'Wagonik' : 'Pogoda'],
      ['KeyT', 'clock', 'Pora dnia'],
      ['KeyP', 'photo', 'Pocztówka'],
    ];
    this.menuEl.innerHTML = `
      <aside class="mui-menu__side">
        <p class="mui-menu__kick">${interior ? 'Wnętrze' : 'Tu jesteś'}</p>
        <h2>${esc(interior?.name ?? region?.name ?? '')}</h2>
        <p class="mui-menu__sub">${esc(interior?.subtitle ?? region?.subtitle ?? '')}</p>
        <dl>
          <div><dt>Rzeka</dt><dd>${esc(water.meter)}</dd></div>
          <div><dt>Pogoda</dt><dd>${esc(WEATHER_LABELS[s.weather] ?? '')}</dd></div>
          <div><dt>Portfel</dt><dd>${s.exploration ? '∞ zł' : esc(formatZloty(s.progression.cashZloty))}</dd></div>
        </dl>
        ${goal ? `<p class="mui-menu__kick">${goal.isSideQuest ? 'Zadanie poboczne' : 'Cel'}</p><p class="mui-menu__goal"><b>${esc(touchText(goal.title))}</b> ${esc(touchText(goal.detail))}</p>` : ''}
      </aside>
      <div class="mui-menu__main">
        <div class="mui-menu__grid">
          ${tiles.map(([code, icon, label]) => `<button type="button" data-key="${code}">${ICONS[icon]}<span>${label}</span></button>`).join('')}
        </div>
        <div class="mui-menu__foot">
          <button type="button" data-do="mute">${s.muted ? ICONS.mute : ICONS.sound}<span>${s.muted ? 'Włącz dźwięk' : 'Wycisz'}</span></button>
          ${androidBridge()?.setOrientation ? `<button type="button" data-do="turn">${ICONS.turn}<span>Ekran: ${SCREEN_TURN_LABEL[screenTurn()]}</span></button>` : ''}
          <button type="button" data-key="KeyO">${ICONS.settings}<span>Opcje</span></button>
          <button type="button" data-key="F1">${ICONS.help}<span>Pomoc</span></button>
          <button type="button" data-do="title">${ICONS.home}<span>${s.exploration ? 'Do menu' : 'Zapisz i wyjdź'}</span></button>
          <button type="button" class="is-primary" data-do="close"><span>Wróć do gry</span></button>
        </div>
      </div>`;
    this.menuOpen = true;
    this.menuEl.hidden = false;
    this.o.onMenuChange();
  }

  private closeMenu(): void {
    if (!this.menuOpen) return;
    this.menuOpen = false;
    this.menuEl.hidden = true;
    this.o.onMenuChange();
  }

  private readonly onMenuClick = (e: Event): void => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!b) return;
    if (b.dataset.do === 'turn') {
      nextScreenTurn();
      b.querySelector('span')!.textContent = `Ekran: ${SCREEN_TURN_LABEL[screenTurn()]}`;
      return;
    }
    this.closeMenu();
    if (b.dataset.key) tapKey(b.dataset.key);
    else if (b.dataset.do === 'mute') document.querySelector<HTMLElement>('#ui-root [data-action="hud-mute"]')?.click();
    else if (b.dataset.do === 'title') this.o.onExitToTitle();
  };

  /** Systemowe „wstecz”: zamyka to, co na wierzchu; na ekranie tytułowym dwa razy = wyjście. */
  private back(): void {
    if (this.menuOpen) {
      this.closeMenu();
      return;
    }
    const ui = document.getElementById('ui-root')?.dataset;
    if (ui?.screen === 'title' && !document.querySelector('.help-overlay:not([hidden])')) {
      const now = performance.now();
      if (now - this.lastBack < 2500) androidBridge()?.exitApp();
      else {
        this.lastBack = now;
        const note = document.createElement('div');
        note.className = 'mui-note';
        note.textContent = 'Jeszcze raz „wstecz”, żeby wyjść z gry';
        document.body.append(note);
        window.setTimeout(() => note.remove(), 2400);
      }
      return;
    }
    if (this.visible && ui?.photo !== 'on') {
      if (this.mode === 'transit') tapKey('Space');
      else this.openMenu();
      return;
    }
    tapKey('Escape');
  }

  // ── Drobne pomocniki DOM ─────────────────────────────────────────────────

  private readonly refs = new Map<string, HTMLElement>();

  private ref(name: string): HTMLElement {
    let el = this.refs.get(name);
    if (!el) {
      el = this.root.querySelector<HTMLElement>(`[data-m="${name}"]`)!;
      this.refs.set(name, el);
    }
    return el;
  }

  private changed(key: string, value: string): boolean {
    if (this.cache.get(key) === value) return false;
    this.cache.set(key, value);
    return true;
  }

  private text(name: string, value: string): void {
    if (this.changed(`t:${name}`, value)) this.ref(name).textContent = value;
  }

  private style(name: string, prop: string, value: string): void {
    if (this.changed(`s:${name}:${prop}`, value)) this.ref(name).style.setProperty(prop, value);
  }

  private hide(name: string, hidden: boolean): void {
    if (this.changed(`h:${name}`, String(hidden))) this.ref(name).hidden = hidden;
  }

  private flag(name: string, cls: string, on: boolean): void {
    if (this.changed(`f:${name}:${cls}`, String(on))) this.ref(name).classList.toggle(cls, on);
  }

  private btn(id: string): HTMLElement | null {
    return this.root.querySelector<HTMLElement>(`[data-btn="${id}"]`);
  }

  private btnText(id: string, value: string): void {
    const span = this.btn(id)?.querySelector('span');
    if (span && span.textContent !== value) span.textContent = value;
  }

  private btnFlag(id: string, cls: string, on: boolean): void {
    this.btn(id)?.classList.toggle(cls, on);
  }
}
