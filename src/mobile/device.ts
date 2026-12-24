/**
 * Czy gra ma używać interfejsu telefonicznego.
 * Aplikacja na Androida dokleja `?mobile=1`; w przeglądarce rozstrzyga ekran dotykowy bez myszy.
 * `?mobile=0` wymusza wersję komputerową.
 *
 * Moduł celowo nie importuje niczego z gry (patrz „cykliczne importy” w docs/PROJEKT.md).
 */

import type { GameSettings } from '../types/game';

export type ControlMode =
  | 'foot'
  | 'car'
  | 'boat'
  | 'handcar'
  | 'minecart'
  | 'plane'
  | 'fly'
  | 'ride'
  | 'transit';

function detect(): boolean {
  if (typeof window === 'undefined') return false;
  const forced = new URLSearchParams(window.location.search).get('mobile');
  if (forced === '1') return true;
  if (forced === '0') return false;
  return (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches &&
    !window.matchMedia('(any-hover: hover)').matches
  );
}

export const IS_MOBILE: boolean = detect();

/** Ustawienia startowe na telefonie: lżejszy obraz, kamera i celowanie pod kciuk. */
export const MOBILE_SETTINGS: Partial<GameSettings> = {
  shadowQuality: 'low',
  rayTracing: 'off',
  resolutionMode: 'auto_drs',
  fpsLimit: 60,
  crowdDensity: 'low',
  filmGrainEnabled: false,
  hdr: 'off',
  oscilloscope: false,
  touchpadMode: true,
  mouseSensitivity: 1.25,
};

/** Most do powłoki androidowej (`MainActivity.java`); w przeglądarce go nie ma. */
export interface AndroidBridge {
  saveFile(name: string, text: string): void;
  exitApp(): void;
  /** od 1.4.0; `auto` idzie za czujnikiem i blokadą obrotu w telefonie */
  setOrientation?(mode: ScreenTurn): void;
}

export type ScreenTurn = 'auto' | 'pion' | 'poziom';
export const SCREEN_TURN_LABEL: Record<ScreenTurn, string> = { auto: 'jak telefon', pion: 'pion', poziom: 'poziom' };
const TURN_KEY = 'sol_ekran_obrot';

export function screenTurn(): ScreenTurn {
  try {
    const v = localStorage.getItem(TURN_KEY);
    return v === 'pion' || v === 'poziom' ? v : 'auto';
  } catch {
    return 'auto';
  }
}

export function applyScreenTurn(): void {
  androidBridge()?.setOrientation?.(screenTurn());
}

export function nextScreenTurn(): void {
  const order: ScreenTurn[] = ['auto', 'pion', 'poziom'];
  try {
    localStorage.setItem(TURN_KEY, order[(order.indexOf(screenTurn()) + 1) % 3]);
  } catch {
    /* bez pamięci wybór działa do zamknięcia */
  }
  applyScreenTurn();
}

export const androidBridge = (): AndroidBridge | undefined =>
  (window as unknown as { SolAndroid?: AndroidBridge }).SolAndroid;

/** Klawisz wysłany z przycisku dotykowego: trafia do tej samej obsługi co klawiatura. */
export function sendKey(type: 'keydown' | 'keyup', code: string): void {
  const key = code.startsWith('Key')
    ? code.slice(3).toLowerCase()
    : code.startsWith('Digit')
      ? code.slice(5)
      : code === 'Space'
        ? ' '
        : code;
  window.dispatchEvent(new KeyboardEvent(type, { key, code, bubbles: true, cancelable: true }));
}

export function tapKey(code: string): void {
  sendKey('keydown', code);
  sendKey('keyup', code);
}

export function buzz(ms: number): void {
  try {
    navigator.vibrate?.(ms);
  } catch {
    /* brak wibracji */
  }
}

/**
 * WebView gra dalej, gdy aplikacja schodzi w tło (`onPause` nie zatrzymuje Web Audio), więc dźwięk
 * wstrzymujemy sami. Wywołać przed utworzeniem pierwszego AudioContext.
 */
export function pauseAudioInBackground(): void {
  const all = new Set<AudioContext>();
  const Base = window.AudioContext;
  window.AudioContext = class extends Base {
    constructor(options?: AudioContextOptions) {
      super(options);
      all.add(this);
    }
  };
  const players = new Set<HTMLMediaElement>();
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
    players.add(this);
    return play.call(this);
  };
  let slept: Array<AudioContext | HTMLMediaElement> = [];
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      for (const c of all) {
        if (c.state === 'closed') all.delete(c);
        else if (c.state === 'running') {
          slept.push(c);
          void c.suspend().catch(() => undefined);
        }
      }
      for (const m of players) {
        if (m.paused) players.delete(m);
        else {
          slept.push(m);
          m.pause();
        }
      }
    } else {
      for (const x of slept) void (x instanceof HTMLMediaElement ? x.play() : x.resume()).catch(() => undefined);
      slept = [];
    }
  });
}
