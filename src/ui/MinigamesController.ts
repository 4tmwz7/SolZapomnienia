import type { MinigameStationDef } from '../types/game';

export interface MinigameCallbacks {
  onOpen?: () => void;
  onClose?: () => void;
  onSolved?: (station: MinigameStationDef) => void;
  onMorseSignal?: (isDash: boolean) => void;
  onSafeClick?: (nearTarget: boolean) => void;
  onSafeUnlock?: () => void;
}

const STYLE_ID = 'sz-minigames-style-1987';
const MORSE_DASH_THRESHOLD_MS = 220;

const MORSE_MAP: Record<string, string> = {
  A: '.-',
  B: '-...',
  C: '-.-.',
  D: '-..',
  E: '.',
  F: '..-.',
  G: '--.',
  H: '....',
  I: '..',
  J: '.---',
  K: '-.-',
  L: '.-..',
  M: '--',
  N: '-.',
  O: '---',
  P: '.--.',
  Q: '--.-',
  R: '.-.',
  S: '...',
  T: '-',
  U: '..-',
  V: '...-',
  W: '.--',
  X: '-..-',
  Y: '-.--',
  Z: '--..',
  '0': '-----',
  '1': '.----',
  '2': '..---',
  '3': '...--',
  '4': '....-',
  '5': '.....',
  '6': '-....',
  '7': '--...',
  '8': '---..',
  '9': '----.',
};

const STYLES = `
.sz-mg-backdrop {
  position: fixed;
  inset: 0;
  z-index: 1200;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 18px;
  background: rgba(24, 21, 17, 0.78);
  font-family: "Courier New", Courier, monospace;
  color: #2B2620;
  user-select: none;
  -webkit-user-select: none;
}

.sz-mg-panel {
  position: relative;
  width: 100%;
  max-width: 680px;
  max-height: calc(100vh - 36px);
  overflow-y: auto;
  background-color: #E6DEC8;
  background-image:
    linear-gradient(to right, rgba(36, 53, 74, 0.08) 1px, transparent 1px),
    linear-gradient(to bottom, rgba(36, 53, 74, 0.08) 1px, transparent 1px);
  background-size: 20px 20px;
  border: 3px solid #8F6F3E;
  box-shadow:
    0 0 0 2px #2B2620,
    0 18px 42px rgba(0, 0, 0, 0.58),
    inset 0 0 36px rgba(43, 38, 32, 0.16);
  padding: 20px 22px 22px;
}

.sz-mg-panel::before {
  content: "";
  position: absolute;
  inset: 6px;
  border: 1px solid rgba(143, 111, 62, 0.55);
  pointer-events: none;
}

.sz-mg-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px;
  border-bottom: 2px solid #8F6F3E;
  padding-bottom: 10px;
  margin-bottom: 14px;
}

.sz-mg-kicker {
  font-size: 11px;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: #8F6F3E;
  font-weight: 700;
  margin-bottom: 2px;
}

.sz-mg-title {
  margin: 0;
  font-size: 20px;
  line-height: 1.2;
  color: #2B2620;
  font-family: Georgia, "Times New Roman", serif;
  letter-spacing: 0.02em;
}

.sz-mg-subtitle {
  margin: 3px 0 0;
  font-size: 12px;
  color: #24354A;
}

.sz-mg-close {
  flex-shrink: 0;
  background: #2B2620;
  color: #E6DEC8;
  border: 1px solid #8F6F3E;
  padding: 6px 12px;
  font-family: inherit;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  cursor: pointer;
}

.sz-mg-close:hover {
  background: #3B342C;
  border-color: #B49055;
}

.sz-mg-clue {
  background: rgba(255, 250, 238, 0.55);
  border-left: 4px solid #24354A;
  padding: 9px 12px;
  font-size: 13px;
  line-height: 1.45;
  color: #2B2620;
  margin-bottom: 14px;
}

.sz-mg-clue strong {
  color: #24354A;
}

/* ── MORSE ── */

.sz-morse-sheet {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  justify-content: center;
  margin-bottom: 14px;
}

.sz-morse-cell {
  min-width: 74px;
  padding: 8px 10px;
  background: rgba(230, 222, 200, 0.9);
  border: 2px solid #8F6F3E;
  text-align: center;
  transition: background-color 140ms ease, border-color 140ms ease;
}

.sz-morse-cell.is-active {
  border-color: #24354A;
  background: rgba(36, 53, 74, 0.12);
  box-shadow: inset 0 0 0 1px #24354A;
}

.sz-morse-cell.is-done {
  border-color: #6E8F63;
  background: rgba(110, 143, 99, 0.24);
}

.sz-morse-cell.is-error {
  border-color: #8F3B2E;
  background: rgba(143, 59, 46, 0.18);
  animation: sz-mg-shake 220ms ease;
}

.sz-morse-char {
  display: block;
  font-size: 20px;
  font-weight: 700;
  color: #2B2620;
  line-height: 1.1;
}

.sz-morse-cell.is-done .sz-morse-char {
  color: #354F2E;
}

.sz-morse-pattern {
  display: block;
  margin-top: 4px;
  font-size: 14px;
  font-weight: 700;
  letter-spacing: 0.12em;
  color: #24354A;
}

.sz-morse-cell.is-done .sz-morse-pattern {
  color: #3E5C35;
}

.sz-morse-console {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  padding: 14px;
  background: #2B2620;
  border: 2px solid #8F6F3E;
  color: #E6DEC8;
}

.sz-morse-telemetry {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.sz-morse-lamp-wrap {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 11px;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: #CBBBA0;
}

.sz-morse-lamp {
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: #4A3923;
  border: 2px solid #8F6F3E;
  box-shadow: inset 0 2px 3px rgba(0, 0, 0, 0.6);
  transition: background-color 60ms linear, box-shadow 60ms linear;
}

.sz-morse-lamp.is-lit {
  background: #D9A441;
  border-color: #E6DEC8;
  box-shadow: 0 0 12px rgba(217, 164, 65, 0.72), inset 0 0 4px #FFF0C4;
}

.sz-morse-lamp.is-dash.is-lit {
  background: #C98A2E;
  box-shadow: 0 0 16px rgba(201, 138, 46, 0.8), inset 0 0 5px #FFE8AE;
}

.sz-morse-buffer {
  flex: 1;
  min-height: 36px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 4px 10px;
  background: #1E251D;
  border: 1px solid #6E8F63;
  color: #6E8F63;
  font-size: 18px;
  letter-spacing: 0.2em;
}

.sz-morse-sym-dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: #6E8F63;
  display: inline-block;
}

.sz-morse-sym-dash {
  width: 26px;
  height: 8px;
  border-radius: 2px;
  background: #6E8F63;
  display: inline-block;
}

.sz-morse-key-btn {
  width: 100%;
  max-width: 340px;
  padding: 13px 18px;
  font-family: inherit;
  font-size: 14px;
  font-weight: 700;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: #2B2620;
  background: linear-gradient(180deg, #B59156 0%, #8F6F3E 100%);
  border: 2px solid #E6DEC8;
  box-shadow: 0 5px 0 #564122;
  cursor: pointer;
}

.sz-morse-key-btn:active,
.sz-morse-key-btn.is-pressed {
  transform: translateY(3px);
  box-shadow: 0 2px 0 #564122;
  background: linear-gradient(180deg, #C7A266 0%, #9E7C47 100%);
}

.sz-morse-subbtns {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  justify-content: center;
}

.sz-mg-btn {
  background: #E6DEC8;
  color: #2B2620;
  border: 2px solid #8F6F3E;
  padding: 7px 14px;
  font-family: inherit;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.04em;
  cursor: pointer;
}

.sz-mg-btn:hover:not(:disabled) {
  background: #D8CEB3;
  border-color: #24354A;
}

.sz-mg-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.sz-mg-btn-primary {
  background: #24354A;
  color: #E6DEC8;
  border-color: #8F6F3E;
}

.sz-mg-btn-primary:hover:not(:disabled) {
  background: #2E445E;
  border-color: #C4A062;
}

.sz-mg-btn-dark {
  background: #3A3229;
  color: #E6DEC8;
  border-color: #8F6F3E;
}

.sz-mg-btn-dark:hover:not(:disabled) {
  background: #4B4034;
}

.sz-mg-hint {
  font-size: 11px;
  color: #B8A98E;
  text-align: center;
  line-height: 1.4;
}

.sz-mg-status {
  min-height: 18px;
  margin-top: 10px;
  font-size: 12px;
  font-weight: 700;
  color: #24354A;
  text-align: center;
}

.sz-mg-status.is-error {
  color: #8F3B2E;
}

.sz-mg-status.is-good {
  color: #46663C;
}

/* ── SAFE DIAL ── */

.sz-safe-layout {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
}

.sz-safe-canvas-wrap {
  position: relative;
  width: 260px;
  height: 260px;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: grab;
  touch-action: none;
}

.sz-safe-canvas-wrap:active {
  cursor: grabbing;
}

.sz-safe-canvas {
  width: 260px;
  height: 260px;
  display: block;
}

.sz-safe-slots {
  display: flex;
  gap: 10px;
  justify-content: center;
}

.sz-safe-slot {
  width: 68px;
  height: 52px;
  background: #2B2620;
  border: 2px solid #8F6F3E;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  color: #B8A98E;
}

.sz-safe-slot-label {
  font-size: 9px;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  opacity: 0.8;
}

.sz-safe-slot-val {
  font-size: 20px;
  font-weight: 700;
  color: #E6DEC8;
  line-height: 1.15;
}

.sz-safe-slot.is-active {
  border-color: #C99640;
  box-shadow: inset 0 0 0 1px #C99640;
}

.sz-safe-slot.is-locked {
  background: #1F291D;
  border-color: #6E8F63;
}

.sz-safe-slot.is-locked .sz-safe-slot-val {
  color: #6E8F63;
}

.sz-safe-slot.is-error {
  border-color: #8F3B2E;
  animation: sz-mg-shake 220ms ease;
}

.sz-safe-tension {
  width: 100%;
  max-width: 380px;
  background: #2B2620;
  border: 1px solid #8F6F3E;
  padding: 8px 12px;
  color: #E6DEC8;
}

.sz-safe-tension-head {
  display: flex;
  justify-content: space-between;
  font-size: 11px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  margin-bottom: 5px;
  color: #CBBBA0;
}

.sz-safe-tension-track {
  position: relative;
  height: 12px;
  background: #191612;
  border: 1px solid #8F6F3E;
  overflow: hidden;
}

.sz-safe-tension-fill {
  height: 100%;
  width: 8%;
  background: #8F6F3E;
  transition: width 90ms ease, background-color 110ms ease;
}

.sz-safe-tension-fill.is-near {
  background: #6E8F63;
}

.sz-safe-tension-fill.is-exact {
  background: #88AE7A;
}

.sz-safe-controls {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  justify-content: center;
  align-items: center;
}

.sz-safe-commit {
  width: 100%;
  max-width: 320px;
  padding: 10px 16px;
}

/* ── WINCH ── */

.sz-winch-layout {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
}

.sz-winch-canvas-wrap {
  position: relative;
  width: 260px;
  height: 260px;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  touch-action: none;
}

.sz-winch-canvas {
  width: 260px;
  height: 260px;
  display: block;
}

.sz-winch-pips {
  display: flex;
  gap: 10px;
  justify-content: center;
}

.sz-winch-pip {
  width: 42px;
  height: 42px;
  border-radius: 50%;
  border: 2px solid #8F6F3E;
  background: #2B2620;
  box-shadow: inset 0 2px 5px rgba(0, 0, 0, 0.65);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 13px;
  font-weight: 700;
  color: #8F6F3E;
  transition: background-color 160ms ease, border-color 160ms ease, color 160ms ease;
}

.sz-winch-pip.is-done {
  background: #D9A441;
  border-color: #FFF0C4;
  color: #2B2620;
  box-shadow: 0 0 14px rgba(217, 164, 65, 0.65), inset 0 0 4px rgba(255, 240, 196, 0.6);
}

.sz-winch-pull-btn {
  width: 100%;
  max-width: 320px;
  padding: 12px 18px;
  font-size: 14px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

/* ── SUCCESS ── */

.sz-mg-success {
  border: 2px solid #6E8F63;
  background: #1F261D;
  color: #E6DEC8;
  padding: 18px 20px;
  text-align: center;
}

.sz-mg-success-stamp {
  display: inline-block;
  padding: 3px 10px;
  border: 2px solid #6E8F63;
  color: #6E8F63;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  margin-bottom: 10px;
}

.sz-mg-success h3 {
  margin: 0 0 8px;
  font-family: Georgia, "Times New Roman", serif;
  font-size: 20px;
  color: #E6DEC8;
}

.sz-mg-success p {
  margin: 0 0 14px;
  font-size: 13px;
  line-height: 1.5;
  color: #D6CEB8;
}

.sz-mg-rewards {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  justify-content: center;
  margin-bottom: 16px;
}

.sz-mg-reward-pill {
  padding: 4px 10px;
  border: 1px solid #8F6F3E;
  background: rgba(143, 111, 62, 0.2);
  font-size: 12px;
  color: #E6DEC8;
}

@keyframes sz-mg-shake {
  0%, 100% { transform: translateX(0); }
  25% { transform: translateX(-5px); }
  75% { transform: translateX(5px); }
}

@media (max-width: 520px) {
  .sz-mg-panel { padding: 14px 14px 16px; }
  .sz-mg-title { font-size: 17px; }
  .sz-morse-cell { min-width: 58px; padding: 6px; }
  .sz-safe-canvas-wrap, .sz-safe-canvas { width: 230px; height: 230px; }
}
`;

function injectStylesOnce(): void {
  if (typeof document === 'undefined') return;
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = STYLES;
  document.head.appendChild(style);
}

function circularDist100(a: number, b: number): number {
  const raw = Math.abs(((a % 100) + 100) % 100 - (((b % 100) + 100) % 100));
  return Math.min(raw, 100 - raw);
}

function formatTwo(n: number): string {
  const v = ((Math.round(n) % 100) + 100) % 100;
  return v < 10 ? `0${v}` : `${v}`;
}

export class MinigamesController {
  private callbacks: MinigameCallbacks;
  private root: HTMLDivElement | null = null;
  private station: MinigameStationDef | null = null;
  private solved = false;
  private disposed = false;

  // Morse state
  private morseChars: Array<{ ch: string; code: string }> = [];
  private morseIndex = 0;
  private morseBuffer = '';
  private morseDownAt: number | null = null;
  private morseLampTimer: number | null = null;
  private morseKeyBtn: HTMLButtonElement | null = null;
  private morseLampEl: HTMLDivElement | null = null;
  private morseBufferEl: HTMLDivElement | null = null;
  private morseCells: HTMLDivElement[] = [];

  // Safe dial state
  private safeCombo: [number, number, number] = [0, 0, 0];
  private safeStep = 0;
  private safeValue = 0;
  private safeVisualValue = 0;
  private safeCanvas: HTMLCanvasElement | null = null;
  private safeSlots: HTMLDivElement[] = [];
  private safeTensionFill: HTMLDivElement | null = null;
  private safeTensionLabel: HTMLSpanElement | null = null;
  private safeRafId: number | null = null;
  private safeDragging = false;
  private safeLastDragAngle = 0;

  // Winch state
  private winchCanvas: HTMLCanvasElement | null = null;
  private winchRafId: number | null = null;
  private winchAngle = -Math.PI / 2 + 0.9;
  private winchSpeed = 2.05;
  private winchPulls = 0;
  private winchCooldown = 0;
  private winchResult: 'good' | 'miss' | null = null;
  private winchResultTimer = 0;
  private winchPips: HTMLDivElement[] = [];

  // Shared UI
  private statusEl: HTMLDivElement | null = null;

  private boundKeyDown: (e: KeyboardEvent) => void;
  private boundKeyUp: (e: KeyboardEvent) => void;

  constructor(callbacks: MinigameCallbacks = {}) {
    this.callbacks = callbacks;
    this.boundKeyDown = (e) => this.handleKeyDown(e);
    this.boundKeyUp = (e) => this.handleKeyUp(e);
    injectStylesOnce();
  }

  open(station: MinigameStationDef): void {
    if (this.disposed) return;
    if (this.root) {
      this.teardownOverlay(false);
    }

    injectStylesOnce();
    this.station = station;
    this.solved = false;

    const backdrop = document.createElement('div');
    backdrop.className = 'sz-mg-backdrop';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-label', station.title);

    const panel = document.createElement('div');
    panel.className = 'sz-mg-panel';
    backdrop.appendChild(panel);

    const header = document.createElement('div');
    header.className = 'sz-mg-header';

    const titleWrap = document.createElement('div');
    const kicker = document.createElement('div');
    kicker.className = 'sz-mg-kicker';
    kicker.textContent =
      station.kind === 'morse'
        ? 'PKP Łączność • Instrukcja Telegrafisty (1987)'
        : station.kind === 'winch'
          ? 'Wciągarka Łodzi Józefa • Wyławianie Skrzyni (1987)'
          : 'Urządzenie Szyfrowe • Zamek Tarczowy (1987)';
    const title = document.createElement('h2');
    title.className = 'sz-mg-title';
    title.textContent = station.title;
    const subtitle = document.createElement('p');
    subtitle.className = 'sz-mg-subtitle';
    subtitle.textContent = station.subtitle;
    titleWrap.append(kicker, title, subtitle);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'sz-mg-close';
    closeBtn.textContent = 'Zamknij [Esc]';
    closeBtn.addEventListener('click', () => this.close());

    header.append(titleWrap, closeBtn);
    panel.appendChild(header);

    const body = document.createElement('div');
    body.className = 'sz-mg-body';
    panel.appendChild(body);

    const clue = document.createElement('div');
    clue.className = 'sz-mg-clue';
    const clueStrong = document.createElement('strong');
    clueStrong.textContent = 'Wskazówka: ';
    clue.append(clueStrong, document.createTextNode(station.clueText));
    body.appendChild(clue);

    if (station.kind === 'morse') {
      this.buildMorseUI(body, station);
    } else if (station.kind === 'winch') {
      this.buildWinchUI(body, station);
    } else {
      this.buildSafeUI(body, station);
    }

    const status = document.createElement('div');
    status.className = 'sz-mg-status';
    body.appendChild(status);
    this.statusEl = status;

    this.root = backdrop;
    document.body.appendChild(backdrop);

    window.addEventListener('keydown', this.boundKeyDown, true);
    window.addEventListener('keyup', this.boundKeyUp, true);

    this.callbacks.onOpen?.();
  }

  close(): void {
    if (!this.root) return;
    this.teardownOverlay(true);
  }

  isOpen(): boolean {
    return this.root !== null;
  }

  dispose(): void {
    if (this.root) {
      this.teardownOverlay(false);
    }
    this.disposed = true;
  }

  private teardownOverlay(notifyClose: boolean): void {
    window.removeEventListener('keydown', this.boundKeyDown, true);
    window.removeEventListener('keyup', this.boundKeyUp, true);

    if (this.morseLampTimer !== null) {
      window.clearTimeout(this.morseLampTimer);
      this.morseLampTimer = null;
    }
    if (this.safeRafId !== null) {
      window.cancelAnimationFrame(this.safeRafId);
      this.safeRafId = null;
    }
    if (this.winchRafId !== null) {
      window.cancelAnimationFrame(this.winchRafId);
      this.winchRafId = null;
    }

    this.root?.remove();
    this.root = null;
    this.station = null;
    this.solved = false;

    this.morseDownAt = null;
    this.morseKeyBtn = null;
    this.morseLampEl = null;
    this.morseBufferEl = null;
    this.morseCells = [];

    this.safeCanvas = null;
    this.safeSlots = [];
    this.safeTensionFill = null;
    this.safeTensionLabel = null;
    this.safeDragging = false;
    this.winchCanvas = null;
    this.winchPips = [];
    this.winchPulls = 0;
    this.winchAngle = -Math.PI / 2 + 0.9;
    this.winchSpeed = 2.05;
    this.winchCooldown = 0;
    this.winchResult = null;
    this.winchResultTimer = 0;
    this.statusEl = null;

    if (notifyClose) {
      this.callbacks.onClose?.();
    }
  }

  private setStatus(text: string, tone: 'neutral' | 'error' | 'good' = 'neutral'): void {
    if (!this.statusEl) return;
    this.statusEl.textContent = text;
    this.statusEl.className = 'sz-mg-status';
    if (tone === 'error') this.statusEl.classList.add('is-error');
    if (tone === 'good') this.statusEl.classList.add('is-good');
  }

  private showSuccessScreen(station: MinigameStationDef): void {
    if (!this.root) return;
    this.solved = true;
    if (this.safeRafId !== null) {
      window.cancelAnimationFrame(this.safeRafId);
      this.safeRafId = null;
    }
    if (this.winchRafId !== null) {
      window.cancelAnimationFrame(this.winchRafId);
      this.winchRafId = null;
    }

    const body = this.root.querySelector('.sz-mg-body');
    if (!body) return;
    body.innerHTML = '';

    const box = document.createElement('div');
    box.className = 'sz-mg-success';

    const stamp = document.createElement('div');
    stamp.className = 'sz-mg-success-stamp';
    stamp.textContent =
      station.kind === 'morse'
        ? 'TRANSMISJA POTWIERDZONA'
        : station.kind === 'winch'
          ? 'SKRZYNIA WYŁOWIONA'
          : 'ZAMEK ODBLOKOWANY';

    const heading = document.createElement('h3');
    heading.textContent = station.rewardTitle;

    const lore = document.createElement('p');
    lore.textContent = station.rewardLore;

    const rewards = document.createElement('div');
    rewards.className = 'sz-mg-rewards';
    if (station.rewardXp > 0) {
      const el = document.createElement('span');
      el.className = 'sz-mg-reward-pill';
      el.textContent = `+${station.rewardXp} PD`;
      rewards.appendChild(el);
    }
    if (station.rewardSalt > 0) {
      const el = document.createElement('span');
      el.className = 'sz-mg-reward-pill';
      el.textContent = `+${station.rewardSalt} Pył solny`;
      rewards.appendChild(el);
    }
    if (station.rewardAmmo > 0) {
      const el = document.createElement('span');
      el.className = 'sz-mg-reward-pill';
      el.textContent = `+${station.rewardAmmo} Amunicja`;
      rewards.appendChild(el);
    }

    const doneBtn = document.createElement('button');
    doneBtn.type = 'button';
    doneBtn.className = 'sz-mg-btn sz-mg-btn-primary';
    doneBtn.textContent = 'Zamknij i wróć [Esc / Enter]';
    doneBtn.addEventListener('click', () => this.close());

    box.append(stamp, heading, lore);
    if (rewards.childElementCount > 0) box.appendChild(rewards);
    box.appendChild(doneBtn);
    body.appendChild(box);

    this.callbacks.onSolved?.(station);
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Minigra 1: Telegraf Morse'a
  // ───────────────────────────────────────────────────────────────────────────

  private buildMorseUI(container: HTMLElement, station: MinigameStationDef): void {
    const rawCode = (station.morseCode || 'SOL').toUpperCase().replace(/\s+/g, '');
    this.morseChars = [];
    for (const ch of rawCode) {
      const pattern = MORSE_MAP[ch];
      if (pattern) {
        this.morseChars.push({ ch, code: pattern });
      }
    }
    if (this.morseChars.length === 0) {
      this.morseChars = [
        { ch: 'S', code: '...' },
        { ch: 'O', code: '---' },
        { ch: 'L', code: '.-..' },
      ];
    }
    this.morseIndex = 0;
    this.morseBuffer = '';
    this.morseDownAt = null;
    this.morseCells = [];

    const sheet = document.createElement('div');
    sheet.className = 'sz-morse-sheet';

    this.morseChars.forEach((item, idx) => {
      const cell = document.createElement('div');
      cell.className = 'sz-morse-cell';
      if (idx === 0) cell.classList.add('is-active');

      const chSpan = document.createElement('span');
      chSpan.className = 'sz-morse-char';
      chSpan.textContent = item.ch;

      const patSpan = document.createElement('span');
      patSpan.className = 'sz-morse-pattern';
      patSpan.textContent = item.code.replace(/-/g, '—').replace(/\./g, '•');

      cell.append(chSpan, patSpan);
      sheet.appendChild(cell);
      this.morseCells.push(cell);
    });
    container.appendChild(sheet);

    const consoleBox = document.createElement('div');
    consoleBox.className = 'sz-morse-console';

    const telemetry = document.createElement('div');
    telemetry.className = 'sz-morse-telemetry';

    const lampWrap = document.createElement('div');
    lampWrap.className = 'sz-morse-lamp-wrap';
    const lamp = document.createElement('div');
    lamp.className = 'sz-morse-lamp';
    const lampLabel = document.createElement('span');
    lampLabel.textContent = 'Kontrolka';
    lampWrap.append(lamp, lampLabel);
    this.morseLampEl = lamp;

    const bufferEl = document.createElement('div');
    bufferEl.className = 'sz-morse-buffer';
    this.morseBufferEl = bufferEl;

    telemetry.append(lampWrap, bufferEl);
    consoleBox.appendChild(telemetry);

    const keyBtn = document.createElement('button');
    keyBtn.type = 'button';
    keyBtn.className = 'sz-morse-key-btn';
    keyBtn.textContent = 'KLUCZ TELEGRAFU [Przytrzymaj / Spacja]';
    keyBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.startMorsePress();
    });
    keyBtn.addEventListener('pointerup', (e) => {
      e.preventDefault();
      this.endMorsePress();
    });
    keyBtn.addEventListener('pointercancel', () => this.cancelMorsePress());
    keyBtn.addEventListener('pointerleave', () => {
      if (this.morseDownAt !== null) this.endMorsePress();
    });
    this.morseKeyBtn = keyBtn;
    consoleBox.appendChild(keyBtn);

    const subBtns = document.createElement('div');
    subBtns.className = 'sz-morse-subbtns';

    const dotBtn = document.createElement('button');
    dotBtn.type = 'button';
    dotBtn.className = 'sz-mg-btn';
    dotBtn.textContent = '• Kropka';
    dotBtn.addEventListener('click', () => this.pushMorseSymbol(false));

    const dashBtn = document.createElement('button');
    dashBtn.type = 'button';
    dashBtn.className = 'sz-mg-btn';
    dashBtn.textContent = '— Kreska';
    dashBtn.addEventListener('click', () => this.pushMorseSymbol(true));

    const undoBtn = document.createElement('button');
    undoBtn.type = 'button';
    undoBtn.className = 'sz-mg-btn sz-mg-btn-dark';
    undoBtn.textContent = 'Cofnij [Backspace]';
    undoBtn.addEventListener('click', () => this.undoMorseSymbol());

    subBtns.append(dotBtn, dashBtn, undoBtn);
    consoleBox.appendChild(subBtns);

    const hint = document.createElement('div');
    hint.className = 'sz-mg-hint';
    hint.textContent =
      'Krótkie naciśnięcie (< 220 ms) = kropka (•)   |   Długie (>= 220 ms) = kreska (—)';
    consoleBox.appendChild(hint);

    container.appendChild(consoleBox);
    this.renderMorseBuffer();
    this.setStatus(
      `Nadaj literę „${this.morseChars[0].ch}” (${this.morseChars[0].code
        .replace(/-/g, '—')
        .replace(/\./g, '•')}).`,
    );
  }

  private startMorsePress(): void {
    if (this.solved || !this.station || this.station.kind !== 'morse') return;
    if (this.morseDownAt !== null) return;
    this.morseDownAt = performance.now();
    this.morseKeyBtn?.classList.add('is-pressed');
    if (this.morseLampTimer !== null) {
      window.clearTimeout(this.morseLampTimer);
      this.morseLampTimer = null;
    }
    this.morseLampEl?.classList.add('is-lit');
    this.morseLampEl?.classList.remove('is-dash');
  }

  private endMorsePress(): void {
    if (this.morseDownAt === null) return;
    const heldMs = performance.now() - this.morseDownAt;
    this.morseDownAt = null;
    this.morseKeyBtn?.classList.remove('is-pressed');
    const isDash = heldMs >= MORSE_DASH_THRESHOLD_MS;
    this.pushMorseSymbol(isDash);
  }

  private cancelMorsePress(): void {
    this.morseDownAt = null;
    this.morseKeyBtn?.classList.remove('is-pressed');
    this.morseLampEl?.classList.remove('is-lit', 'is-dash');
  }

  private flashMorseLamp(isDash: boolean): void {
    if (!this.morseLampEl) return;
    if (this.morseLampTimer !== null) {
      window.clearTimeout(this.morseLampTimer);
    }
    this.morseLampEl.classList.add('is-lit');
    this.morseLampEl.classList.toggle('is-dash', isDash);
    this.morseLampTimer = window.setTimeout(() => {
      this.morseLampEl?.classList.remove('is-lit', 'is-dash');
      this.morseLampTimer = null;
    }, isDash ? 240 : 120);
  }

  private pushMorseSymbol(isDash: boolean): void {
    if (this.solved || !this.station || this.station.kind !== 'morse') return;
    this.flashMorseLamp(isDash);
    this.callbacks.onMorseSignal?.(isDash);

    const target = this.morseChars[this.morseIndex];
    if (!target) return;

    this.morseBuffer += isDash ? '-' : '.';
    this.renderMorseBuffer();

    if (this.morseBuffer === target.code) {
      const doneCell = this.morseCells[this.morseIndex];
      doneCell?.classList.remove('is-active', 'is-error');
      doneCell?.classList.add('is-done');
      this.morseIndex += 1;
      this.morseBuffer = '';
      this.renderMorseBuffer();

      if (this.morseIndex >= this.morseChars.length) {
        this.showSuccessScreen(this.station);
        return;
      }

      const next = this.morseChars[this.morseIndex];
      this.morseCells[this.morseIndex]?.classList.add('is-active');
      this.setStatus(
        `Poprawnie! Następna litera: „${next.ch}” (${next.code
          .replace(/-/g, '—')
          .replace(/\./g, '•')}).`,
        'good',
      );
      return;
    }

    if (!target.code.startsWith(this.morseBuffer)) {
      const activeCell = this.morseCells[this.morseIndex];
      activeCell?.classList.remove('is-error');
      if (activeCell) {
        void activeCell.offsetWidth;
        activeCell.classList.add('is-error');
      }
      this.morseBuffer = '';
      this.renderMorseBuffer();
      this.setStatus(
        `Zła sekwencja dla „${target.ch}” — spróbuj ponownie.`,
        'error',
      );
      return;
    }

    this.setStatus(
      `Litera „${target.ch}”: wpisano ${this.morseBuffer.length}/${target.code.length}.`,
    );
  }

  private undoMorseSymbol(): void {
    if (this.solved || !this.station || this.station.kind !== 'morse') return;
    if (this.morseBuffer.length === 0) return;
    this.morseBuffer = this.morseBuffer.slice(0, -1);
    this.renderMorseBuffer();
    const target = this.morseChars[this.morseIndex];
    if (target) {
      this.setStatus(
        `Cofnięto sygnał. Litera „${target.ch}”: ${this.morseBuffer.length}/${target.code.length}.`,
      );
    }
  }

  private renderMorseBuffer(): void {
    if (!this.morseBufferEl) return;
    this.morseBufferEl.innerHTML = '';
    if (this.morseBuffer.length === 0) {
      const empty = document.createElement('span');
      empty.style.fontSize = '12px';
      empty.style.letterSpacing = '0.08em';
      empty.style.opacity = '0.65';
      empty.textContent = 'OCZEKUJĘ NA SYGNAŁ';
      this.morseBufferEl.appendChild(empty);
      return;
    }
    for (const sym of this.morseBuffer) {
      const span = document.createElement('span');
      span.className = sym === '-' ? 'sz-morse-sym-dash' : 'sz-morse-sym-dot';
      this.morseBufferEl.appendChild(span);
    }
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Minigra 2: Mosiężny Zamek Tarczowy
  // ───────────────────────────────────────────────────────────────────────────

  private buildSafeUI(container: HTMLElement, station: MinigameStationDef): void {
    const combo = station.safeCombination ?? [19, 47, 87];
    this.safeCombo = [
      ((Math.round(combo[0]) % 100) + 100) % 100,
      ((Math.round(combo[1]) % 100) + 100) % 100,
      ((Math.round(combo[2]) % 100) + 100) % 100,
    ];
    this.safeStep = 0;
    this.safeValue = 0;
    this.safeVisualValue = 0;
    this.safeSlots = [];

    const layout = document.createElement('div');
    layout.className = 'sz-safe-layout';

    const canvasWrap = document.createElement('div');
    canvasWrap.className = 'sz-safe-canvas-wrap';
    const canvas = document.createElement('canvas');
    canvas.className = 'sz-safe-canvas';
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const size = 260;
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    canvasWrap.appendChild(canvas);
    this.safeCanvas = canvas;

    canvasWrap.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.stepSafeDial(e.deltaY > 0 ? 1 : -1);
    });

    canvasWrap.addEventListener('pointerdown', (e) => {
      this.safeDragging = true;
      this.safeLastDragAngle = this.pointerAngleOnCanvas(e, canvasWrap);
      canvasWrap.setPointerCapture?.(e.pointerId);
    });
    canvasWrap.addEventListener('pointermove', (e) => {
      if (!this.safeDragging) return;
      const angle = this.pointerAngleOnCanvas(e, canvasWrap);
      let delta = angle - this.safeLastDragAngle;
      if (delta > Math.PI) delta -= Math.PI * 2;
      if (delta < -Math.PI) delta += Math.PI * 2;
      const stepRad = (Math.PI * 2) / 100;
      const steps = Math.trunc(delta / stepRad);
      if (steps !== 0) {
        this.safeLastDragAngle += steps * stepRad;
        this.stepSafeDial(-steps);
      }
    });
    canvasWrap.addEventListener('pointerup', () => {
      this.safeDragging = false;
    });
    canvasWrap.addEventListener('pointercancel', () => {
      this.safeDragging = false;
    });

    layout.appendChild(canvasWrap);

    const slotsRow = document.createElement('div');
    slotsRow.className = 'sz-safe-slots';
    for (let i = 0; i < 3; i += 1) {
      const slot = document.createElement('div');
      slot.className = 'sz-safe-slot';
      if (i === 0) slot.classList.add('is-active');

      const label = document.createElement('span');
      label.className = 'sz-safe-slot-label';
      label.textContent = `Nr ${i + 1}`;
      const val = document.createElement('span');
      val.className = 'sz-safe-slot-val';
      val.textContent = '--';

      slot.append(label, val);
      slotsRow.appendChild(slot);
      this.safeSlots.push(slot);
    }
    layout.appendChild(slotsRow);

    const tensionBox = document.createElement('div');
    tensionBox.className = 'sz-safe-tension';
    const tensionHead = document.createElement('div');
    tensionHead.className = 'sz-safe-tension-head';
    const tTitle = document.createElement('span');
    tTitle.textContent = 'Opór zapadki (akustyczny)';
    const tVal = document.createElement('span');
    tVal.textContent = 'CISZA';
    this.safeTensionLabel = tVal;
    tensionHead.append(tTitle, tVal);

    const track = document.createElement('div');
    track.className = 'sz-safe-tension-track';
    const fill = document.createElement('div');
    fill.className = 'sz-safe-tension-fill';
    track.appendChild(fill);
    this.safeTensionFill = fill;

    tensionBox.append(tensionHead, track);
    layout.appendChild(tensionBox);

    const controls = document.createElement('div');
    controls.className = 'sz-safe-controls';
    const steps: Array<{ label: string; delta: number }> = [
      { label: '-10', delta: -10 },
      { label: '-1', delta: -1 },
      { label: '+1', delta: 1 },
      { label: '+10', delta: 10 },
    ];
    for (const s of steps) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sz-mg-btn';
      btn.textContent = s.label;
      btn.addEventListener('click', () => this.stepSafeDial(s.delta));
      controls.appendChild(btn);
    }
    layout.appendChild(controls);

    const commitBtn = document.createElement('button');
    commitBtn.type = 'button';
    commitBtn.className = 'sz-mg-btn sz-mg-btn-primary sz-safe-commit';
    commitBtn.textContent = 'Zatwierdź liczbę [Enter / E]';
    commitBtn.addEventListener('click', () => this.confirmSafeNumber());
    layout.appendChild(commitBtn);

    const hint = document.createElement('div');
    hint.className = 'sz-mg-hint';
    hint.textContent = 'Obrót: ← / → lub A / D (Shift = ×10) • Przeciągnij tarczę lub użyj przycisków';
    layout.appendChild(hint);

    container.appendChild(layout);

    this.updateSafeTensionUI();
    this.setStatus('Obracaj tarczą i nasłuchuj oporu zapadki (±4 od celu).');
    this.startSafeRenderLoop();
  }

  private pointerAngleOnCanvas(e: PointerEvent, wrap: HTMLElement): number {
    const rect = wrap.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    return Math.atan2(e.clientY - cy, e.clientX - cx);
  }

  private stepSafeDial(delta: number): void {
    if (this.solved || !this.station || this.station.kind !== 'safe_dial') return;
    if (delta === 0) return;

    this.safeValue = ((this.safeValue + delta) % 100 + 100) % 100;
    const target = this.safeCombo[this.safeStep];
    const dist = circularDist100(this.safeValue, target);
    const nearTarget = dist <= 4;

    this.callbacks.onSafeClick?.(nearTarget);
    this.updateSafeTensionUI();

    if (dist === 0) {
      this.setStatus('Wyraźne kliknięcie! Zapadka leży dokładnie w wycięciu.', 'good');
    } else if (nearTarget) {
      this.setStatus('Słychać cięższy opór zapadki — jesteś bardzo blisko.', 'good');
    } else {
      this.setStatus(`Pozycja tarczy: ${formatTwo(this.safeValue)}`);
    }
  }

  private updateSafeTensionUI(): void {
    if (!this.safeTensionFill || !this.safeTensionLabel) return;
    const target = this.safeCombo[this.safeStep];
    const dist = circularDist100(this.safeValue, target);

    this.safeTensionFill.classList.remove('is-near', 'is-exact');

    if (dist === 0) {
      this.safeTensionFill.style.width = '100%';
      this.safeTensionFill.classList.add('is-exact');
      this.safeTensionLabel.textContent = 'ZAPADKA!';
    } else if (dist <= 4) {
      const pct = Math.round(92 - dist * 10);
      this.safeTensionFill.style.width = `${pct}%`;
      this.safeTensionFill.classList.add('is-near');
      this.safeTensionLabel.textContent = 'SILNY OPÓR';
    } else if (dist <= 12) {
      const pct = Math.round(48 - (dist - 4) * 4);
      this.safeTensionFill.style.width = `${Math.max(16, pct)}%`;
      this.safeTensionLabel.textContent = 'LEKKI STUK';
    } else {
      this.safeTensionFill.style.width = '8%';
      this.safeTensionLabel.textContent = 'CISZA';
    }
  }

  private confirmSafeNumber(): void {
    if (this.solved || !this.station || this.station.kind !== 'safe_dial') return;
    const target = this.safeCombo[this.safeStep];

    if (this.safeValue === target) {
      const slot = this.safeSlots[this.safeStep];
      if (slot) {
        slot.classList.remove('is-active', 'is-error');
        slot.classList.add('is-locked');
        const valEl = slot.querySelector('.sz-safe-slot-val');
        if (valEl) valEl.textContent = formatTwo(target);
      }

      this.safeStep += 1;
      if (this.safeStep >= 3) {
        this.callbacks.onSafeUnlock?.();
        this.showSuccessScreen(this.station);
        return;
      }

      this.safeSlots[this.safeStep]?.classList.add('is-active');
      this.updateSafeTensionUI();
      this.setStatus(
        `Cyfra ${this.safeStep}/3 zatwierdzona! Szukaj kolejnej pozycji.`,
        'good',
      );
      return;
    }

    const activeSlot = this.safeSlots[this.safeStep];
    if (activeSlot) {
      activeSlot.classList.remove('is-error');
      void activeSlot.offsetWidth;
      activeSlot.classList.add('is-error');
    }
    this.setStatus('Zapadka nie zaskoczyła — nasłuchuj oporu i spróbuj ponownie.', 'error');
  }

  private startSafeRenderLoop(): void {
    const draw = () => {
      if (!this.safeCanvas || !this.station || this.solved) {
        this.safeRafId = null;
        return;
      }
      // Shortest circular interpolation toward safeValue
      let diff = this.safeValue - this.safeVisualValue;
      if (diff > 50) diff -= 100;
      if (diff < -50) diff += 100;
      if (Math.abs(diff) < 0.02) {
        this.safeVisualValue = this.safeValue;
      } else {
        this.safeVisualValue = ((this.safeVisualValue + diff * 0.28) % 100 + 100) % 100;
      }

      this.drawSafeDial(this.safeCanvas, this.safeVisualValue);
      this.safeRafId = window.requestAnimationFrame(draw);
    };
    this.safeRafId = window.requestAnimationFrame(draw);
  }

  private drawSafeDial(canvas: HTMLCanvasElement, value: number): void {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = canvas.width / 260;
    const size = 260;
    const cx = size / 2;
    const cy = size / 2;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);

    const target = this.safeCombo[this.safeStep] ?? 0;
    const dist = circularDist100(this.safeValue, target);
    const isNear = dist <= 4;
    const isExact = dist === 0;

    // Outer shadow ring
    ctx.beginPath();
    ctx.arc(cx, cy + 3, 118, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(20, 17, 13, 0.42)';
    ctx.fill();

    // Knurled brass bezel
    ctx.beginPath();
    ctx.arc(cx, cy, 116, 0, Math.PI * 2);
    const outerGrad = ctx.createLinearGradient(cx - 90, cy - 90, cx + 90, cy + 90);
    outerGrad.addColorStop(0, '#B8955A');
    outerGrad.addColorStop(0.5, '#8F6F3E');
    outerGrad.addColorStop(1, '#5A4322');
    ctx.fillStyle = outerGrad;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#2B2620';
    ctx.stroke();

    // Knurling notches around rim
    const rotRad = -(value / 100) * Math.PI * 2;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rotRad);
    for (let i = 0; i < 60; i += 1) {
      const a = (i / 60) * Math.PI * 2;
      const x1 = Math.cos(a) * 109;
      const y1 = Math.sin(a) * 109;
      const x2 = Math.cos(a) * 115;
      const y2 = Math.sin(a) * 115;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.strokeStyle = i % 2 === 0 ? 'rgba(43, 38, 32, 0.48)' : 'rgba(230, 222, 200, 0.25)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }

    // Main brushed-brass dial face
    ctx.beginPath();
    ctx.arc(0, 0, 105, 0, Math.PI * 2);
    const faceGrad = ctx.createRadialGradient(-22, -26, 8, 0, 0, 106);
    faceGrad.addColorStop(0, '#443B30');
    faceGrad.addColorStop(0.65, '#2B2620');
    faceGrad.addColorStop(1, '#1E1A16');
    ctx.fillStyle = faceGrad;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#8F6F3E';
    ctx.stroke();

    // Scale ring
    ctx.beginPath();
    ctx.arc(0, 0, 99, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(143, 111, 62, 0.65)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Ticks 0..99 and numerals every 10
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 12px "Courier New", monospace';

    for (let i = 0; i < 100; i += 1) {
      const a = (i / 100) * Math.PI * 2 - Math.PI / 2;
      const isMajor = i % 10 === 0;
      const isMid = i % 5 === 0 && !isMajor;
      const rOuter = 98;
      const rInner = isMajor ? 83 : isMid ? 88 : 92;

      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * rInner, Math.sin(a) * rInner);
      ctx.lineTo(Math.cos(a) * rOuter, Math.sin(a) * rOuter);
      ctx.strokeStyle = isMajor ? '#E6DEC8' : isMid ? '#B5945A' : 'rgba(230, 222, 200, 0.42)';
      ctx.lineWidth = isMajor ? 2.1 : isMid ? 1.4 : 0.9;
      ctx.stroke();

      if (isMajor) {
        const tx = Math.cos(a) * 69;
        const ty = Math.sin(a) * 69;
        ctx.save();
        ctx.translate(tx, ty);
        ctx.rotate(a + Math.PI / 2);
        ctx.fillStyle = '#E6DEC8';
        ctx.fillText(String(i), 0, 0);
        ctx.restore();
      }
    }

    // Center brass grip wheel
    ctx.beginPath();
    ctx.arc(0, 0, 50, 0, Math.PI * 2);
    const hubGrad = ctx.createRadialGradient(-12, -14, 4, 0, 0, 52);
    hubGrad.addColorStop(0, '#C7A366');
    hubGrad.addColorStop(0.58, '#8F6F3E');
    hubGrad.addColorStop(1, '#584121');
    ctx.fillStyle = hubGrad;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#2B2620';
    ctx.stroke();

    // Decorative rivets
    for (let r = 0; r < 6; r += 1) {
      const a = (r / 6) * Math.PI * 2;
      const rx = Math.cos(a) * 39;
      const ry = Math.sin(a) * 39;
      ctx.beginPath();
      ctx.arc(rx, ry, 2.8, 0, Math.PI * 2);
      ctx.fillStyle = '#2B2620';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(rx - 0.6, ry - 0.6, 1.3, 0, Math.PI * 2);
      ctx.fillStyle = '#D1B37D';
      ctx.fill();
    }

    ctx.restore();

    // Fixed center readout window
    ctx.beginPath();
    ctx.arc(cx, cy, 29, 0, Math.PI * 2);
    ctx.fillStyle = isExact ? '#1D291B' : '#E6DEC8';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = isNear ? '#6E8F63' : '#2B2620';
    ctx.stroke();

    ctx.fillStyle = isExact ? '#6E8F63' : '#2B2620';
    ctx.font = 'bold 21px "Courier New", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(formatTwo(this.safeValue), cx, cy + 1);

    // Vintage crimson top indicator arrow
    ctx.beginPath();
    ctx.moveTo(cx, cy - 97);
    ctx.lineTo(cx - 9, cy - 122);
    ctx.lineTo(cx + 9, cy - 122);
    ctx.closePath();
    ctx.fillStyle = '#8F3B2E';
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = '#2B2620';
    ctx.stroke();

    ctx.restore();
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Minigra 3: Wciągarka Łodzi Józefa
  // ───────────────────────────────────────────────────────────────────────────

  private static readonly WINCH_ZONE_CENTER = -Math.PI / 2;
  private static readonly WINCH_ZONE_HALF = 0.36;

  private buildWinchUI(container: HTMLElement, station: MinigameStationDef): void {
    void station;
    this.winchPulls = 0;
    this.winchAngle = -Math.PI / 2 + 0.9;
    this.winchSpeed = 2.05;
    this.winchCooldown = 0;
    this.winchResult = null;
    this.winchResultTimer = 0;
    this.winchPips = [];

    const layout = document.createElement('div');
    layout.className = 'sz-winch-layout';

    const canvasWrap = document.createElement('div');
    canvasWrap.className = 'sz-winch-canvas-wrap';
    const canvas = document.createElement('canvas');
    canvas.className = 'sz-winch-canvas';
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const size = 260;
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    canvasWrap.appendChild(canvas);
    this.winchCanvas = canvas;

    canvasWrap.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.pullWinch();
    });
    layout.appendChild(canvasWrap);

    const pipsRow = document.createElement('div');
    pipsRow.className = 'sz-winch-pips';
    for (let i = 0; i < 3; i += 1) {
      const pip = document.createElement('div');
      pip.className = 'sz-winch-pip';
      pip.textContent = `${i + 1}`;
      pipsRow.appendChild(pip);
      this.winchPips.push(pip);
    }
    layout.appendChild(pipsRow);

    const pullBtn = document.createElement('button');
    pullBtn.type = 'button';
    pullBtn.className = 'sz-mg-btn sz-mg-btn-primary sz-winch-pull-btn';
    pullBtn.textContent = 'Ciągnij linę [Spacja]';
    pullBtn.addEventListener('click', () => this.pullWinch());
    layout.appendChild(pullBtn);

    const hint = document.createElement('div');
    hint.className = 'sz-mg-hint';
    hint.textContent =
      'Wskazówka krąży wokół tarczy. Pociągnij linę, gdy wejdzie w bursztynową strefę napięcia — 3 udane zaciągi wyciągną skrzynię z dna.';
    layout.appendChild(hint);

    container.appendChild(layout);

    this.setStatus('Naciągnij linę w bursztynowej strefie napięcia (0/3).');
    this.startWinchRenderLoop();
  }

  private pullWinch(): void {
    if (this.solved || !this.station || this.station.kind !== 'winch') return;
    if (this.winchCooldown > 0) return;
    this.winchCooldown = 0.24;

    const diff = Math.atan2(
      Math.sin(this.winchAngle - MinigamesController.WINCH_ZONE_CENTER),
      Math.cos(this.winchAngle - MinigamesController.WINCH_ZONE_CENTER),
    );
    if (Math.abs(diff) <= MinigamesController.WINCH_ZONE_HALF) {
      this.winchPulls += 1;
      this.winchResult = 'good';
      this.winchResultTimer = 0.28;
      this.winchPips[this.winchPulls - 1]?.classList.add('is-done');
      if (this.winchPulls >= 3) {
        this.callbacks.onSafeUnlock?.();
        this.showSuccessScreen(this.station);
        return;
      }
      this.winchSpeed = Math.min(4.2, this.winchSpeed * 1.16);
      this.setStatus(
        `Dobry zaciąg! Lina trzeszczy, skrzynia się unosi (${this.winchPulls}/3).`,
        'good',
      );
      return;
    }

    this.winchResult = 'miss';
    this.winchResultTimer = 0.24;
    this.setStatus('Lina ślizga się z bębna — poczekaj na bursztynową strefę napięcia.', 'error');
  }

  private startWinchRenderLoop(): void {
    let last = performance.now();
    const draw = (now: number) => {
      if (!this.winchCanvas || !this.station || this.station.kind !== 'winch' || this.solved) {
        this.winchRafId = null;
        return;
      }
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;
      const raw = this.winchAngle + this.winchSpeed * dt;
      this.winchAngle = Math.atan2(Math.sin(raw), Math.cos(raw));
      this.winchCooldown = Math.max(0, this.winchCooldown - dt);
      if (this.winchResultTimer > 0) {
        this.winchResultTimer = Math.max(0, this.winchResultTimer - dt);
        if (this.winchResultTimer === 0) this.winchResult = null;
      }
      this.drawWinchGauge(this.winchCanvas, this.winchAngle);
      this.winchRafId = window.requestAnimationFrame(draw);
    };
    this.winchRafId = window.requestAnimationFrame(draw);
  }

  private drawWinchGauge(canvas: HTMLCanvasElement, angle: number): void {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = canvas.width / 260;
    const size = 260;
    const cx = size / 2;
    const cy = size / 2;
    const zoneCenter = MinigamesController.WINCH_ZONE_CENTER;
    const zoneHalf = MinigamesController.WINCH_ZONE_HALF;
    const inZone =
      Math.abs(Math.atan2(Math.sin(angle - zoneCenter), Math.cos(angle - zoneCenter))) <= zoneHalf;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);

    // outer shadow
    ctx.beginPath();
    ctx.arc(cx, cy + 3, 118, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(20, 17, 13, 0.42)';
    ctx.fill();

    // brass bezel
    ctx.beginPath();
    ctx.arc(cx, cy, 116, 0, Math.PI * 2);
    const bezelGrad = ctx.createLinearGradient(cx - 90, cy - 90, cx + 90, cy + 90);
    bezelGrad.addColorStop(0, '#C4A062');
    bezelGrad.addColorStop(0.5, '#8F6F3E');
    bezelGrad.addColorStop(1, '#523D1E');
    ctx.fillStyle = bezelGrad;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#2B2620';
    ctx.stroke();

    // knurling notches
    ctx.save();
    ctx.translate(cx, cy);
    for (let i = 0; i < 72; i += 1) {
      const a = (i / 72) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 109, Math.sin(a) * 109);
      ctx.lineTo(Math.cos(a) * 115, Math.sin(a) * 115);
      ctx.strokeStyle = i % 2 === 0 ? 'rgba(43, 38, 32, 0.5)' : 'rgba(230, 222, 200, 0.22)';
      ctx.lineWidth = 1.3;
      ctx.stroke();
    }

    // dark dial face
    ctx.beginPath();
    ctx.arc(0, 0, 105, 0, Math.PI * 2);
    const faceGrad = ctx.createRadialGradient(-22, -26, 8, 0, 0, 106);
    faceGrad.addColorStop(0, '#463D31');
    faceGrad.addColorStop(0.65, '#2B2620');
    faceGrad.addColorStop(1, '#1B1713');
    ctx.fillStyle = faceGrad;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#8F6F3E';
    ctx.stroke();

    // scale ring + ticks
    ctx.beginPath();
    ctx.arc(0, 0, 99, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(143, 111, 62, 0.6)';
    ctx.lineWidth = 1;
    ctx.stroke();

    for (let i = 0; i < 36; i += 1) {
      const a = (i / 36) * Math.PI * 2;
      const major = i % 3 === 0;
      const rOuter = 98;
      const rInner = major ? 86 : 92;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * rInner, Math.sin(a) * rInner);
      ctx.lineTo(Math.cos(a) * rOuter, Math.sin(a) * rOuter);
      ctx.strokeStyle = major ? '#E6DEC8' : 'rgba(230, 222, 200, 0.4)';
      ctx.lineWidth = major ? 2 : 1;
      ctx.stroke();
    }

    // amber tension zone arc
    ctx.save();
    ctx.shadowColor = inZone ? '#FFD27A' : '#D9A441';
    ctx.shadowBlur = inZone ? 22 : 10;
    ctx.beginPath();
    ctx.arc(0, 0, 82, zoneCenter - zoneHalf, zoneCenter + zoneHalf);
    ctx.strokeStyle = inZone && this.winchResult !== 'miss' ? '#FFD27A' : '#D9A441';
    ctx.lineWidth = inZone ? 20 : 16;
    ctx.lineCap = 'butt';
    ctx.stroke();
    ctx.restore();
    // inner edge of the zone
    ctx.beginPath();
    ctx.arc(0, 0, 72, zoneCenter - zoneHalf, zoneCenter + zoneHalf);
    ctx.strokeStyle = 'rgba(255, 240, 196, 0.55)';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // result flash ring
    if (this.winchResultTimer > 0) {
      ctx.beginPath();
      ctx.arc(0, 0, 103, 0, Math.PI * 2);
      ctx.strokeStyle =
        this.winchResult === 'good'
          ? `rgba(136, 174, 122, ${0.3 + this.winchResultTimer})`
          : `rgba(143, 59, 46, ${0.3 + this.winchResultTimer})`;
      ctx.lineWidth = 4;
      ctx.stroke();
    }

    // rotating needle
    ctx.save();
    ctx.rotate(angle);
    ctx.shadowColor = inZone ? '#FFD27A' : 'rgba(0, 0, 0, 0.6)';
    ctx.shadowBlur = inZone ? 14 : 6;
    ctx.beginPath();
    ctx.moveTo(-11, -9);
    ctx.lineTo(90, 0);
    ctx.lineTo(-11, 9);
    ctx.lineTo(-18, 0);
    ctx.closePath();
    const needleGrad = ctx.createLinearGradient(-18, 0, 90, 0);
    needleGrad.addColorStop(0, '#8F6F3E');
    needleGrad.addColorStop(0.45, '#E6DEC8');
    needleGrad.addColorStop(1, inZone ? '#FFD27A' : '#D9A441');
    ctx.fillStyle = needleGrad;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = '#2B2620';
    ctx.stroke();
    ctx.restore();

    // center hub
    ctx.beginPath();
    ctx.arc(0, 0, 19, 0, Math.PI * 2);
    const hubGrad = ctx.createRadialGradient(-6, -7, 2, 0, 0, 20);
    hubGrad.addColorStop(0, '#D1B37D');
    hubGrad.addColorStop(0.55, '#8F6F3E');
    hubGrad.addColorStop(1, '#4E3A1C');
    ctx.fillStyle = hubGrad;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#2B2620';
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 5, 0, Math.PI * 2);
    ctx.fillStyle = '#2B2620';
    ctx.fill();

    // readout under hub
    ctx.fillStyle = '#E6DEC8';
    ctx.font = 'bold 13px "Courier New", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${this.winchPulls}/3`, 0, 54);

    // small rope-coil motif below
    ctx.strokeStyle = 'rgba(180, 154, 104, 0.75)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 3; i += 1) {
      ctx.beginPath();
      ctx.arc(-14 + i * 14, 70, 5, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
    ctx.restore();
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Obsługa klawiatury
  // ───────────────────────────────────────────────────────────────────────────

  private handleKeyDown(e: KeyboardEvent): void {
    if (!this.root || !this.station) return;

    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      this.close();
      return;
    }

    if (this.solved) {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        this.close();
      }
      return;
    }

    if (this.station.kind === 'morse') {
      if (e.code === 'Space') {
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) {
          this.startMorsePress();
        }
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        e.stopPropagation();
        this.undoMorseSymbol();
      }
      return;
    }

    if (this.station.kind === 'winch') {
      if (e.code === 'Space' || e.key === 'Enter' || e.key === 'e' || e.key === 'E') {
        e.preventDefault();
        e.stopPropagation();
        this.pullWinch();
      }
      return;
    }

    // safe_dial
    const step = e.shiftKey ? 10 : 1;
    if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
      e.preventDefault();
      e.stopPropagation();
      this.stepSafeDial(-step);
    } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
      e.preventDefault();
      e.stopPropagation();
      this.stepSafeDial(step);
    } else if (e.key === 'Enter' || e.key === 'e' || e.key === 'E') {
      e.preventDefault();
      e.stopPropagation();
      this.confirmSafeNumber();
    }
  }

  private handleKeyUp(e: KeyboardEvent): void {
    if (!this.root || !this.station) return;
    if (this.station.kind === 'morse' && e.code === 'Space') {
      e.preventDefault();
      e.stopPropagation();
      this.endMorsePress();
    }
  }
}
