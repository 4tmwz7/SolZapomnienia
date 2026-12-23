/**
 * GamepadManager.ts — centralna obsługa gamepada (Standard Gamepad API) dla „Soli Zapomnienia”.
 *
 * Cechy:
 *   • nasłuch gamepadconnected / gamepaddisconnected + pętla rAF odpytywania navigator.getGamepads(),
 *   • rozróżnianie profilu przycisków (Xbox vs PlayStation) i atrybut body[data-gamepad],
 *   • bezpieczne wibracje (dual-rumble) z gotowymi presetami,
 *   • nawigacja po całym UI (ekran tytułowy, dialogi, kodeks, mapa, radio, sklep, tablica,
 *     ustawienia, wizjer Zenit, minigry, cutscenki) oraz skróty podczas rozgrywki.
 */

export type GamepadProfile = 'xbox' | 'ps';

export interface GamepadManagerCallbacks {
  onConnect?: (profile: GamepadProfile, id: string) => void;
  onDisconnect?: (profile: GamepadProfile) => void;
  /** Czy otwarta jest jakakolwiek nakładka / cutscenka / minigra (tryb UI pada). */
  isOverlayOpen?: () => boolean;
  /** RB — przełącz następną odblokowaną broń. */
  onCycleWeapon?: () => void;
  /** D-Pad Góra — użyj leczenia / ziół. */
  onUseHeal?: () => void;
  /** D-Pad Prawo — otwórz Tablicę Śledczą albo Sklep (gdy jesteś u sprzedawcy). */
  onOpenShopOrBoard?: () => void;
}

const STYLE_ID = 'sz-gamepad-focus-style';
const NAV_REPEAT_MS = 260;
const HORIZONTAL_REPEAT_MS = 160;
const STICK_NAV_THRESHOLD = 0.55;
const OFFSCREEN_SELECTOR = [
  '.title-screen:not([hidden])',
  '.dialogue-layer:not([hidden])',
  '.journal-overlay:not([hidden])',
  '.radio-layer:not([hidden])',
  '.szx-overlay:not([hidden])',
  '.radmor-overlay:not([hidden])',
  '.prl-overlay:not([hidden])',
  '.sz-mg-backdrop',
].join(', ');

function isPlayStationId(id: string): boolean {
  return /dualsense|dualshock|playstation|sony|054c/i.test(id);
}

function emitKey(key: string, code: string): void {
  try {
    window.dispatchEvent(
      new KeyboardEvent('keydown', { key, code, bubbles: true, cancelable: true }),
    );
  } catch {
    /* ignore */
  }
}

function isVisible(el: HTMLElement): boolean {
  if (!el.isConnected || el.hidden) return false;
  if (el.getClientRects().length === 0) return false;
  const style = window.getComputedStyle(el);
  return style.visibility !== 'hidden' && style.display !== 'none';
}

export class GamepadManager {
  private callbacks: GamepadManagerCallbacks = {};
  private started = false;
  private rafId = 0;
  private activeIndex: number | null = null;
  private connected = false;
  private profile: GamepadProfile = 'xbox';
  private prevButtons: boolean[] = [];

  // autopowtarzanie nawigacji w UI
  private navVDir = 0;
  private navVTime = 0;
  private navHDir = 0;
  private navHTime = 0;

  constructor(callbacks?: GamepadManagerCallbacks) {
    if (callbacks) this.callbacks = callbacks;
  }

  /** Ustawia callbacki i uruchamia nasłuch (idempotentne). */
  configure(callbacks: GamepadManagerCallbacks): void {
    this.callbacks = callbacks;
    this.start();
  }

  start(): void {
    if (this.started || typeof window === 'undefined') return;
    this.started = true;
    window.addEventListener('gamepadconnected', this.handleConnectEvent);
    window.addEventListener('gamepaddisconnected', this.handleDisconnectEvent);
    this.injectStyle();
    this.rafId = requestAnimationFrame(this.tick);
  }

  dispose(): void {
    if (typeof window === 'undefined') return;
    if (this.started) {
      window.removeEventListener('gamepadconnected', this.handleConnectEvent);
      window.removeEventListener('gamepaddisconnected', this.handleDisconnectEvent);
    }
    this.started = false;
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.rafId = 0;
    this.connected = false;
    this.activeIndex = null;
    this.prevButtons = [];
    this.navVDir = 0;
    this.navHDir = 0;
    if (document.body) delete document.body.dataset.gamepad;
  }

  getProfile(): GamepadProfile {
    return this.profile;
  }

  isConnected(): boolean {
    return this.connected;
  }

  // ── Wibracje ─────────────────────────────────────────────────────────────

  /** Bezpieczne dual-rumble; nic nie robi, jeśli pad/przeglądarka nie wspiera haptics. */
  rumble(strong: number, weak: number, durationMs: number): void {
    const pad = this.currentPad();
    if (!pad) return;
    const actuator = (
      pad as unknown as {
        vibrationActuator?: {
          playEffect?: (
            type: string,
            params: { startDelay: number; duration: number; weakMagnitude: number; strongMagnitude: number },
          ) => Promise<unknown> | void;
        };
      }
    ).vibrationActuator;
    if (!actuator || typeof actuator.playEffect !== 'function') return;
    try {
      const res = actuator.playEffect('dual-rumble', {
        startDelay: 0,
        duration: Math.max(1, Math.round(durationMs)),
        weakMagnitude: Math.max(0, Math.min(1, weak)),
        strongMagnitude: Math.max(0, Math.min(1, strong)),
      });
      if (res && typeof (res as Promise<unknown>).catch === 'function') {
        (res as Promise<unknown>).catch(() => {
          /* ignore */
        });
      }
    } catch {
      /* przeglądarka bez haptics — ignorujemy */
    }
  }

  /** Krótki impuls: atak / wystrzał. */
  rumbleHit(): void {
    this.rumble(0.35, 0.55, 90);
  }

  /** Obrażenia gracza. */
  rumbleDamage(): void {
    this.rumble(0.9, 0.7, 260);
  }

  /** Sonar / puls latarni. */
  rumbleSonar(): void {
    this.rumble(0.15, 0.45, 180);
  }

  /** Migawka aparatu Zenit-E. */
  rumbleShutter(): void {
    this.rumble(0.45, 0.3, 70);
  }

  /** Ciężkie zdarzenie: śluza, boss, grzmot. */
  rumbleHeavy(): void {
    this.rumble(1.0, 0.85, 480);
  }

  // ── Połączenie / rozłączenie ─────────────────────────────────────────────

  private readPads(): Gamepad[] {
    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') return [];
    const out: Gamepad[] = [];
    const pads = navigator.getGamepads();
    for (const p of pads) {
      if (p && p.connected) out.push(p);
    }
    return out;
  }

  private currentPad(): Gamepad | null {
    const pads = this.readPads();
    if (pads.length === 0) return null;
    if (this.activeIndex !== null) {
      const active = pads.find((p) => p.index === this.activeIndex);
      if (active) return active;
    }
    return pads[0];
  }

  private adoptPad(pad: Gamepad): void {
    const wasConnected = this.connected;
    const profile: GamepadProfile = isPlayStationId(pad.id || '') ? 'ps' : 'xbox';
    const changedProfile = this.profile !== profile;
    this.activeIndex = pad.index;
    this.profile = profile;
    this.connected = true;
    if (document.body) document.body.dataset.gamepad = profile;
    this.injectStyle();
    if (!wasConnected || (changedProfile && !wasConnected)) {
      this.callbacks.onConnect?.(profile, pad.id || '');
    }
  }

  private dropConnection(): void {
    if (!this.connected) return;
    this.connected = false;
    this.activeIndex = null;
    this.prevButtons = [];
    this.navVDir = 0;
    this.navHDir = 0;
    if (document.body) delete document.body.dataset.gamepad;
    this.callbacks.onDisconnect?.(this.profile);
  }

  private readonly handleConnectEvent = (e: Event): void => {
    const pad = (e as GamepadEvent).gamepad;
    if (!pad) return;
    if (!this.connected || this.activeIndex === null) {
      this.adoptPad(pad);
    }
  };

  private readonly handleDisconnectEvent = (e: Event): void => {
    const pad = (e as GamepadEvent).gamepad;
    if (!pad) return;
    if (this.activeIndex !== null && pad.index !== this.activeIndex) return;
    const next = this.readPads().find((p) => p.connected && p.index !== pad.index) ?? null;
    if (next) {
      this.adoptPad(next);
    } else {
      this.dropConnection();
    }
  };

  /** Wybiera aktywny pad i synchronizuje stan połączenia (także bez eventów przeglądarki). */
  private pickPad(): Gamepad | null {
    const pads = this.readPads();
    let pad: Gamepad | null = null;
    if (this.activeIndex !== null) {
      pad = pads.find((p) => p.index === this.activeIndex) ?? null;
    }
    if (!pad) pad = pads[0] ?? null;
    if (pad) {
      this.adoptPad(pad);
    } else if (this.connected) {
      this.dropConnection();
    }
    return pad;
  }

  private injectStyle(): void {
    if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
body[data-gamepad] button:focus-visible,
body[data-gamepad] button:focus {
  outline: 2px solid #c9a45c;
  outline-offset: 2px;
}
body[data-gamepad] input[type="range"]:focus-visible,
body[data-gamepad] input[type="range"]:focus,
body[data-gamepad] input[type="checkbox"]:focus-visible,
body[data-gamepad] input[type="checkbox"]:focus,
body[data-gamepad] select:focus-visible,
body[data-gamepad] select:focus {
  outline: 2px solid #c9a45c;
  outline-offset: 2px;
}
`;
    document.head.appendChild(style);
  }

  // ── Pętla ────────────────────────────────────────────────────────────────

  private readonly tick = (now: number): void => {
    if (!this.started) return;
    this.rafId = requestAnimationFrame(this.tick);

    const pad = this.pickPad();
    if (!pad) {
      this.prevButtons = [];
      return;
    }

    const buttons = pad.buttons;
    const down = (i: number): boolean => {
      const b = buttons[i];
      return !!b && (b.pressed || b.value > 0.5);
    };
    const pressed = (i: number): boolean => down(i) && !this.prevButtons[i];
    const axes = pad.axes;
    const nextButtons: boolean[] = [];

    const isCutscene = document.body?.dataset.cutscene === '1';
    const overlayOpen = this.callbacks.isOverlayOpen?.() ?? false;

    if (isCutscene) {
      // A / B / Start pomijają cutscenkę.
      if (pressed(0) || pressed(1) || pressed(9)) emitKey('Escape', 'Escape');
      this.navVDir = 0;
      this.navHDir = 0;
    } else if (overlayOpen) {
      this.handleOverlay(now, down, pressed, axes);
    } else {
      this.navVDir = 0;
      this.navHDir = 0;
      this.handleGameplay(pressed);
    }

    for (let i = 0; i < 16; i++) nextButtons[i] = down(i);
    this.prevButtons = nextButtons;
  };

  // ── Tryb rozgrywki ───────────────────────────────────────────────────────

  private handleGameplay(pressed: (i: number) => boolean): void {
    if (pressed(5)) this.callbacks.onCycleWeapon?.(); // RB — następna broń
    if (pressed(6)) emitKey('x', 'KeyX'); // LT — wizjer Zenit-E
    if (pressed(8)) emitKey('m', 'KeyM'); // Select / View — Mapa Doliny
    if (pressed(9)) emitKey('o', 'KeyO'); // Start / Menu — Ustawienia
    if (pressed(12)) this.callbacks.onUseHeal?.(); // D-Pad Góra — leczenie
    if (pressed(13)) emitKey('f', 'KeyF'); // D-Pad Dół — Radio H-87
    if (pressed(14)) emitKey('j', 'KeyJ'); // D-Pad Lewo — Kodeks
    if (pressed(15)) this.callbacks.onOpenShopOrBoard?.(); // D-Pad Prawo — Tablica / Sklep
    if (pressed(11)) emitKey('t', 'KeyT'); // R3 — pora dnia
  }

  // ── Tryb UI / nakładek ────────────────────────────────────────────────────

  private getFocusables(): HTMLElement[] {
    const scopes = Array.from(document.querySelectorAll<HTMLElement>(OFFSCREEN_SELECTOR)).filter(isVisible);
    if (scopes.length === 0) return [];
    const selector =
      'button:not([disabled]):not([hidden]), input[type="range"]:not([disabled]), input[type="checkbox"]:not([disabled]), select:not([disabled])';
    const out: HTMLElement[] = [];
    const seen = new Set<HTMLElement>();
    for (const scope of scopes) {
      if (scope.matches(selector) && isVisible(scope) && !seen.has(scope)) {
        seen.add(scope);
        out.push(scope);
      }
      for (const el of Array.from(scope.querySelectorAll<HTMLElement>(selector))) {
        if (seen.has(el) || !isVisible(el)) continue;
        // pomijamy elementy oznaczone jako ukryte w nakładce (np. album Zenita)
        if (el.closest('[hidden]')) continue;
        seen.add(el);
        out.push(el);
      }
    }
    return out;
  }

  private moveFocus(dir: number): void {
    const list = this.getFocusables();
    if (list.length === 0) return;
    const active = document.activeElement as HTMLElement | null;
    let idx = active ? list.indexOf(active) : -1;
    if (idx < 0) {
      idx = dir > 0 ? 0 : list.length - 1;
    } else {
      idx = (idx + dir + list.length) % list.length;
    }
    const target = list[idx];
    try {
      target.focus({ preventScroll: false });
    } catch {
      target.focus();
    }
  }

  private handleOverlay(
    now: number,
    down: (i: number) => boolean,
    pressed: (i: number) => boolean,
    axes: GamepadAxisMap,
  ): void {
    // B — zamknij / cofnij
    if (pressed(1)) {
      emitKey('Escape', 'Escape');
      return;
    }

    // A — aktywuj / zrób zdjęcie / pociągnij wciągarkę / wyślij telegraf
    if (pressed(0)) {
      this.activateOverlay();
    }

    // D-Pad Lewo / Prawo
    const hDir = down(14) ? -1 : down(15) ? 1 : 0;
    if (hDir === 0) {
      this.navHDir = 0;
    } else if (hDir !== this.navHDir || now - this.navHTime >= HORIZONTAL_REPEAT_MS) {
      this.navHDir = hDir;
      this.navHTime = now;
      this.handleHorizontal(hDir);
    }

    // D-Pad Góra / Dół lub lewa gałka Y (z autorepeat 260 ms)
    const stickY = axes[1] ?? 0;
    const vDir = down(12) ? -1 : down(13) ? 1 : stickY < -STICK_NAV_THRESHOLD ? -1 : stickY > STICK_NAV_THRESHOLD ? 1 : 0;
    if (vDir === 0) {
      this.navVDir = 0;
    } else if (vDir !== this.navVDir || now - this.navVTime >= NAV_REPEAT_MS) {
      this.navVDir = vDir;
      this.navVTime = now;
      this.moveFocus(vDir);
    }
  }

  private activateOverlay(): void {
    // Wizjer Zenit — A robi zdjęcie (syntetyczny Space).
    if (document.querySelector('.szx-overlay.is-zenit:not([hidden])')) {
      emitKey(' ', 'Space');
      return;
    }

    const minigame = document.querySelector<HTMLElement>('.sz-mg-backdrop');
    if (minigame) {
      const kicker = minigame.querySelector('.sz-mg-kicker')?.textContent ?? '';
      if (kicker.includes('Wciągarka') || kicker.includes('Telegrafisty')) {
        emitKey(' ', 'Space');
      } else {
        emitKey('Enter', 'Enter');
      }
      return;
    }

    const list = this.getFocusables();
    if (list.length === 0) return;
    const active = document.activeElement as HTMLElement | null;
    if (active && list.includes(active)) {
      if (active instanceof HTMLButtonElement) {
        active.click();
      } else if (active instanceof HTMLInputElement && active.type === 'checkbox') {
        active.click();
      } else if (active instanceof HTMLInputElement && active.type === 'range') {
        // suwak — A nie zmienia wartości
      } else if (active instanceof HTMLSelectElement) {
        active.focus();
      } else {
        active.click();
      }
      return;
    }
    // Nic nie jest zaznaczone — ustaw fokus na pierwszej opcji.
    try {
      list[0].focus();
    } catch {
      list[0].focus();
    }
  }

  private handleHorizontal(dir: number): void {
    const active = document.activeElement as HTMLElement | null;

    // Suwak <input type="range"> — zmiana wartości.
    if (active instanceof HTMLInputElement && active.type === 'range' && isVisible(active)) {
      this.adjustRange(active, dir);
      return;
    }

    // Radio H-87 — strojenie.
    if (document.querySelector('.radio-layer:not([hidden])')) {
      emitKey(dir < 0 ? '[' : ']', dir < 0 ? 'BracketLeft' : 'BracketRight');
      return;
    }

    // Kodeks — przełączanie zakładek.
    if (document.querySelector('.journal-overlay:not([hidden]) .journal')) {
      this.switchCodexTab(dir);
      return;
    }

    // W ustawieniach może być aktywne <select> — strzałki zmieniają opcję.
    if (active instanceof HTMLSelectElement && isVisible(active)) {
      const opts = active.options;
      if (opts.length > 0) {
        const next = Math.max(0, Math.min(opts.length - 1, active.selectedIndex + dir));
        if (next !== active.selectedIndex) {
          active.selectedIndex = next;
          active.dispatchEvent(new Event('change', { bubbles: true }));
        }
      }
    }
  }

  private adjustRange(el: HTMLInputElement, dir: number): void {
    const min = Number.isFinite(Number(el.min)) && el.min !== '' ? Number(el.min) : 0;
    const max = Number.isFinite(Number(el.max)) && el.max !== '' ? Number(el.max) : 100;
    const rawStep = Number(el.step);
    const step = Number.isFinite(rawStep) && rawStep > 0 ? rawStep : (max - min) / 20;
    const current = Number(el.value);
    const next = Math.max(min, Math.min(max, current + dir * step));
    if (next === current) return;
    // eliminacja błędu zmiennoprzecinkowego
    el.value = String(Math.round(next * 10000) / 10000);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    const key = el.dataset.setting;
    if (key) {
      const refocus = (): void => {
        if (!this.started) return;
        const again = document.querySelector<HTMLInputElement>(`input[data-setting="${key}"]`);
        if (again && isVisible(again) && document.activeElement !== again) {
          try {
            again.focus();
          } catch {
            again.focus();
          }
        }
      };
      queueMicrotask(refocus);
      // Render ustawień może nastąpić po aktualizacji snapshotu w następnej klatce.
      window.setTimeout(refocus, 60);
    }
  }

  private switchCodexTab(dir: number): void {
    const tabs = Array.from(
      document.querySelectorAll<HTMLButtonElement>('.journal-overlay:not([hidden]) .journal-tab'),
    ).filter(isVisible);
    if (tabs.length === 0) return;
    let idx = tabs.findIndex((t) => t.classList.contains('is-active'));
    if (idx < 0) idx = 0;
    else idx = (idx + dir + tabs.length) % tabs.length;
    const target = tabs[idx];
    if (target) {
      target.click();
      queueMicrotask(() => {
        const active = document.querySelector<HTMLButtonElement>(
          '.journal-overlay:not([hidden]) .journal-tab.is-active',
        );
        if (active && isVisible(active)) {
          try {
            active.focus();
          } catch {
            active.focus();
          }
        }
      });
    }
  }
}

/** Prosty typ pomocniczy dla osi gałki (Gamepad.axes). */
type GamepadAxisMap = { readonly [index: number]: number };

export const gamepadManager = new GamepadManager();

export default gamepadManager;
