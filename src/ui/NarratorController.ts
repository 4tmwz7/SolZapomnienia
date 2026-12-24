import {
  buildContemplationParagraphs,
  type ContemplationContent,
  type ContemplationSpotDef,
} from '../data/monologues';
import { voiceSynth } from '../systems/VoiceSynth';
import { WATER_LABELS, type GameSnapshot } from '../types/game';

/**
 * NarratorController — wewnętrzny głos bohatera-hydrologa (1987)
 * oraz filmowy tryb „Chwila Zadumy” z kartką „Co już wiemy”.
 *
 * • Pasek myśli kolejkuje kwestie, nie urywa poprzedniej, pauzuje odliczanie
 *   po najechaniu myszą i nigdy nie blokuje ruchu ani kamery.
 * • „Chwila Zadumy” odsłania górne ~55% sceny 3D, nie zamyka się automatycznie
 *   i pozwala spokojnie przeczytać akapit po akapicie oraz przejrzeć fakty.
 */

export interface NarratorCallbacks {
  onContemplationChange?: (active: boolean) => void;
  onThoughtCue?: () => void;
}

interface QueuedThought {
  text: string;
  kicker: string;
  durationMs: number;
}

const STYLE_ID = 'sz-narrator-controller-style-1987';
const DEFAULT_KICKER = 'MYŚL HYDROLOGA · 1987';
const SPACE_ADVANCE_GRACE_MS = 1200;

const CSS = `
/* ── Pasek myśli wewnętrznych (Narrator) ─────────────────────────────── */
.sz-narrator{
  position:fixed;
  left:50%;
  bottom:clamp(118px, 14.5vh, 154px);
  transform:translate(-50%, 10px);
  z-index:2600;
  width:min(760px, calc(100vw - 36px));
  pointer-events:none;
  opacity:0;
  transition:opacity .38s ease, transform .38s cubic-bezier(.22,.8,.26,1);
}
.sz-narrator[hidden]{display:none !important}
.sz-narrator.is-visible{
  opacity:1;
  transform:translate(-50%, 0);
}
.sz-narrator__box{
  position:relative;
  pointer-events:auto;
  cursor:pointer;
  padding:13px 18px 14px 20px;
  border-radius:3px;
  background:linear-gradient(180deg, rgba(16, 15, 13, 0.88), rgba(11, 10, 9, 0.92));
  border:1px solid rgba(214, 195, 152, 0.32);
  border-left:3px solid #c9a86a;
  box-shadow:0 12px 34px rgba(0, 0, 0, 0.56), inset 0 1px 0 rgba(255, 245, 222, 0.06);
  -webkit-backdrop-filter:blur(6px);
  backdrop-filter:blur(6px);
  color:#f4ecd8;
  transition:border-color .22s ease, background .22s ease;
}
.sz-narrator__box:hover{
  border-color:rgba(229, 211, 168, 0.58);
  border-left-color:#e4c481;
}
.sz-narrator__head{
  display:flex;
  align-items:center;
  justify-content:space-between;
  gap:12px;
  margin-bottom:6px;
}
.sz-narrator__kicker{
  font:500 10.5px/1 'IBM Plex Mono', 'Courier New', monospace;
  letter-spacing:.2em;
  text-transform:uppercase;
  color:#d0ba88;
}
.sz-narrator__meta{
  display:inline-flex;
  align-items:center;
  gap:10px;
}
.sz-narrator__pause-tag{
  display:none;
  font:500 10px/1 'IBM Plex Mono', 'Courier New', monospace;
  letter-spacing:.12em;
  text-transform:uppercase;
  color:#e7cf96;
  padding:2px 6px;
  border:1px solid rgba(231, 207, 150, 0.35);
  border-radius:2px;
}
.sz-narrator.is-hover-paused .sz-narrator__pause-tag{
  display:inline-block;
}
.sz-narrator__next{
  appearance:none;
  display:inline-flex;
  align-items:center;
  gap:6px;
  padding:4px 8px;
  border:1px solid rgba(214, 195, 152, 0.3);
  border-radius:2px;
  background:rgba(214, 195, 152, 0.08);
  color:#e8dcc0;
  font:500 10px/1 'IBM Plex Mono', 'Courier New', monospace;
  letter-spacing:.1em;
  text-transform:uppercase;
  cursor:pointer;
  transition:background .18s ease, border-color .18s ease;
}
.sz-narrator__next:hover{
  background:rgba(214, 195, 152, 0.2);
  border-color:rgba(214, 195, 152, 0.62);
}
.sz-narrator__next kbd{
  font:600 9.5px/1 'IBM Plex Mono', 'Courier New', monospace;
  padding:1px 4px;
  border:1px solid rgba(232, 220, 192, 0.42);
  border-radius:2px;
  color:#f6eedc;
}
.sz-narrator__text{
  margin:0;
  font:italic 500 clamp(16px, 1.38vw, 19px)/1.44 'Cormorant Garamond', Georgia, serif;
  color:#f7f0df;
  text-shadow:0 1px 6px rgba(0, 0, 0, 0.75);
  letter-spacing:.01em;
}
.sz-narrator__track{
  position:absolute;
  left:0;
  right:0;
  bottom:0;
  height:2.5px;
  background:rgba(214, 195, 152, 0.14);
  overflow:hidden;
  border-radius:0 0 3px 0;
}
.sz-narrator__fill{
  height:100%;
  width:100%;
  transform-origin:0 50%;
  background:linear-gradient(90deg, #987f4f, #e5cf9b);
  transition:opacity .2s ease;
}
.sz-narrator.is-hover-paused .sz-narrator__fill{
  opacity:.48;
}

/* ── Tryb „Chwila Zadumy” (Contemplation Overlay) ────────────────────── */
.sz-contemplation{
  position:fixed;
  inset:0;
  z-index:4800;
  pointer-events:none;
  opacity:0;
  transition:opacity .45s ease;
  color:#f3ebd7;
  font-family:'Cormorant Garamond', Georgia, serif;
}
.sz-contemplation[hidden]{display:none !important}
.sz-contemplation.is-open{opacity:1}

/* Górne 55% pozostawia czysty, filmowy widok na świat 3D */
.sz-contemplation__top-veil{
  position:absolute;
  left:0;
  right:0;
  top:0;
  height:14vh;
  pointer-events:none;
  background:linear-gradient(180deg, rgba(6, 7, 8, 0.62) 0%, rgba(6, 7, 8, 0) 100%);
}
.sz-contemplation__sheet{
  position:absolute;
  left:0;
  right:0;
  bottom:0;
  min-height:34vh;
  max-height:46vh;
  pointer-events:auto;
  display:flex;
  flex-direction:column;
  justify-content:flex-end;
  padding:28px clamp(18px, 4vw, 56px) 22px;
  background:linear-gradient(
    180deg,
    rgba(9, 10, 11, 0) 0%,
    rgba(11, 11, 10, 0.78) 16%,
    rgba(11, 10, 9, 0.94) 38%,
    rgba(9, 8, 7, 0.97) 100%
  );
  border-top:1px solid rgba(214, 195, 152, 0.22);
  box-shadow:0 -18px 46px rgba(0, 0, 0, 0.52);
  -webkit-backdrop-filter:blur(5px);
  backdrop-filter:blur(5px);
  overflow-y:auto;
}
.sz-contemplation__grid{
  width:min(1180px, 100%);
  margin:0 auto;
  display:grid;
  grid-template-columns:minmax(0, 1.55fr) minmax(260px, 0.95fr);
  gap:24px;
  align-items:stretch;
}
.sz-contemplation__main{
  display:flex;
  flex-direction:column;
  justify-content:space-between;
  gap:14px;
  min-width:0;
}
.sz-contemplation__kicker{
  font:500 11px/1.2 'IBM Plex Mono', 'Courier New', monospace;
  letter-spacing:.24em;
  text-transform:uppercase;
  color:#cfb986;
}
.sz-contemplation__title{
  margin:5px 0 0;
  font:600 clamp(22px, 2.5vw, 33px)/1.1 'Cormorant Garamond', Georgia, serif;
  letter-spacing:.03em;
  color:#f7f0de;
}
.sz-contemplation__subtitle{
  margin:4px 0 0;
  font:italic 500 15px/1.25 'Cormorant Garamond', Georgia, serif;
  color:rgba(229, 214, 180, 0.78);
}
.sz-contemplation__body{
  margin:6px 0 0;
  min-height:4.6em;
  font:italic 500 clamp(18px, 1.75vw, 23px)/1.5 'Cormorant Garamond', Georgia, serif;
  color:#f5eddc;
  text-shadow:0 1px 8px rgba(0, 0, 0, 0.65);
  transition:opacity .26s ease, transform .26s ease;
}
.sz-contemplation__body.is-swapping{
  opacity:0;
  transform:translateY(4px);
}
.sz-contemplation__footer{
  display:flex;
  flex-wrap:wrap;
  align-items:center;
  justify-content:space-between;
  gap:12px;
  padding-top:10px;
  border-top:1px solid rgba(214, 195, 152, 0.18);
}
.sz-contemplation__dots{
  display:inline-flex;
  align-items:center;
  gap:8px;
  font:500 11px/1 'IBM Plex Mono', 'Courier New', monospace;
  letter-spacing:.14em;
  text-transform:uppercase;
  color:rgba(226, 211, 178, 0.74);
}
.sz-contemplation__pip{
  width:7px;
  height:7px;
  border-radius:50%;
  background:rgba(214, 195, 152, 0.25);
  transition:background .2s ease, transform .2s ease;
}
.sz-contemplation__pip.is-active{
  background:#e2c683;
  transform:scale(1.22);
}
.sz-contemplation__actions{
  display:inline-flex;
  flex-wrap:wrap;
  align-items:center;
  gap:8px;
}
.sz-contemplation__btn{
  appearance:none;
  display:inline-flex;
  align-items:center;
  gap:7px;
  padding:8px 13px;
  border-radius:2px;
  border:1px solid rgba(214, 195, 152, 0.34);
  background:rgba(214, 195, 152, 0.08);
  color:#efe4cb;
  font:500 11px/1 'IBM Plex Mono', 'Courier New', monospace;
  letter-spacing:.11em;
  text-transform:uppercase;
  cursor:pointer;
  transition:background .18s ease, border-color .18s ease, opacity .18s ease;
}
.sz-contemplation__btn:hover:not(:disabled){
  background:rgba(214, 195, 152, 0.2);
  border-color:rgba(229, 211, 168, 0.68);
}
.sz-contemplation__btn:disabled{
  opacity:.32;
  cursor:default;
}
.sz-contemplation__btn--primary{
  background:rgba(201, 168, 106, 0.22);
  border-color:rgba(226, 198, 131, 0.66);
  color:#fff7e5;
}
.sz-contemplation__btn--primary:hover:not(:disabled){
  background:rgba(201, 168, 106, 0.36);
}
.sz-contemplation__btn kbd{
  font:600 10px/1 'IBM Plex Mono', 'Courier New', monospace;
  padding:2px 5px;
  border:1px solid rgba(238, 226, 198, 0.44);
  border-radius:2px;
  color:#f9f2e1;
}

/* Kartka „Co już wiemy” (Zeszyt Hydrologa) */
.sz-contemplation__notes{
  display:flex;
  flex-direction:column;
  justify-content:space-between;
  gap:10px;
  padding:14px 16px;
  border-radius:3px;
  background:rgba(24, 21, 17, 0.86);
  border:1px solid rgba(214, 195, 152, 0.26);
  box-shadow:inset 0 0 0 1px rgba(255, 248, 230, 0.03);
}
.sz-contemplation__notes-head{
  display:flex;
  align-items:center;
  justify-content:space-between;
  gap:8px;
  padding-bottom:7px;
  border-bottom:1px dashed rgba(214, 195, 152, 0.26);
}
.sz-contemplation__notes-title{
  font:600 11px/1 'IBM Plex Mono', 'Courier New', monospace;
  letter-spacing:.2em;
  text-transform:uppercase;
  color:#d9c28e;
}
.sz-contemplation__notes-toggle{
  display:none;
  appearance:none;
  padding:3px 7px;
  border:1px solid rgba(214, 195, 152, 0.34);
  border-radius:2px;
  background:transparent;
  color:#e4d6b5;
  font:500 10px/1 'IBM Plex Mono', 'Courier New', monospace;
  letter-spacing:.08em;
  text-transform:uppercase;
  cursor:pointer;
}
.sz-contemplation__bullets{
  margin:0;
  padding:0;
  list-style:none;
  display:flex;
  flex-direction:column;
  gap:7px;
}
.sz-contemplation__bullets li{
  position:relative;
  padding-left:14px;
  font:500 14px/1.36 'Newsreader', 'Cormorant Garamond', Georgia, serif;
  color:#e9dfc8;
}
.sz-contemplation__bullets li::before{
  content:'—';
  position:absolute;
  left:0;
  color:#c9a86a;
}
.sz-contemplation__notes-foot{
  padding-top:7px;
  border-top:1px solid rgba(214, 195, 152, 0.14);
  font:500 10.5px/1.3 'IBM Plex Mono', 'Courier New', monospace;
  letter-spacing:.08em;
  color:rgba(218, 203, 169, 0.72);
}

/* Wyciszenie paska myśli podczas cutscenek / trybu foto */
body[data-cutscene="1"] .sz-narrator,
body[data-cutscene="1"] .sz-contemplation{
  opacity:0 !important;
  pointer-events:none !important;
}

@media (max-width:860px){
  .sz-contemplation__sheet{max-height:52vh; padding:20px 16px 16px}
  .sz-contemplation__grid{grid-template-columns:1fr; gap:14px}
  .sz-contemplation__notes-toggle{display:inline-block}
  .sz-contemplation__notes.is-collapsed .sz-contemplation__bullets,
  .sz-contemplation__notes.is-collapsed .sz-contemplation__notes-foot{display:none}
}
@media (max-width:600px){
  .sz-narrator{bottom:106px; width:calc(100vw - 20px)}
  .sz-narrator__box{padding:11px 14px 12px 15px}
  .sz-narrator__text{font-size:15.5px}
}
`;

function computeThoughtDurationMs(text: string): number {
  return Math.max(8500, Math.round(text.length * 78 + 3200));
}

export class NarratorController {
  public onContemplationChange?: (active: boolean) => void;
  public onThoughtCue?: () => void;

  // DOM — Narrator
  private readonly barRoot: HTMLDivElement;
  private readonly barBox: HTMLDivElement;
  private readonly barKicker: HTMLSpanElement;
  private readonly barText: HTMLParagraphElement;
  private readonly barFill: HTMLDivElement;
  private readonly barNextBtn: HTMLButtonElement;

  // DOM — Contemplation
  private readonly contRoot: HTMLDivElement;
  private readonly contKicker: HTMLDivElement;
  private readonly contTitle: HTMLHeadingElement;
  private readonly contSubtitle: HTMLParagraphElement;
  private readonly contBody: HTMLParagraphElement;
  private readonly contDots: HTMLDivElement;
  private readonly contPrevBtn: HTMLButtonElement;
  private readonly contNextBtn: HTMLButtonElement;
  private readonly contExitBtn: HTMLButtonElement;
  private readonly contNotesBox: HTMLDivElement;
  private readonly contNotesToggle: HTMLButtonElement;
  private readonly contBullets: HTMLUListElement;
  private readonly contNotesFoot: HTMLDivElement;

  // Stan kolejki myśli
  private readonly queue: QueuedThought[] = [];
  private activeThought: QueuedThought | null = null;
  private activeThoughtSpoken = false;
  private elapsedMs = 0;
  private shownAtPerf = 0;
  private hoverPaused = false;
  private rafId = 0;
  private lastTickPerf = 0;

  // Stan „Chwili Zadumy”
  private contemplating = false;
  private contContent: ContemplationContent | null = null;
  private contIndex = 0;
  private lastContCloseAt = 0;
  private swapTimer: number | null = null;

  private disposed = false;

  constructor(callbacks: NarratorCallbacks = {}) {
    this.onContemplationChange = callbacks.onContemplationChange;
    this.onThoughtCue = callbacks.onThoughtCue;
    injectStyles();

    // 1. Pasek myśli narratora
    this.barRoot = document.createElement('div');
    this.barRoot.className = 'sz-narrator';
    this.barRoot.hidden = true;
    this.barRoot.setAttribute('aria-live', 'polite');
    this.barRoot.innerHTML = `
      <div class="sz-narrator__box" title="Najedź, aby wstrzymać · Kliknij, aby przejść dalej">
        <div class="sz-narrator__head">
          <span class="sz-narrator__kicker"></span>
          <span class="sz-narrator__meta">
            <span class="sz-narrator__pause-tag">Wstrzymano</span>
            <button type="button" class="sz-narrator__next" tabindex="-1">
              <span>Dalej</span><kbd>Spacja</kbd>
            </button>
          </span>
        </div>
        <p class="sz-narrator__text"></p>
        <div class="sz-narrator__track"><div class="sz-narrator__fill"></div></div>
      </div>
    `;
    document.body.appendChild(this.barRoot);

    this.barBox = this.barRoot.querySelector('.sz-narrator__box') as HTMLDivElement;
    this.barKicker = this.barRoot.querySelector('.sz-narrator__kicker') as HTMLSpanElement;
    this.barText = this.barRoot.querySelector('.sz-narrator__text') as HTMLParagraphElement;
    this.barFill = this.barRoot.querySelector('.sz-narrator__fill') as HTMLDivElement;
    this.barNextBtn = this.barRoot.querySelector('.sz-narrator__next') as HTMLButtonElement;

    // 2. Overlay „Chwili Zadumy”
    this.contRoot = document.createElement('div');
    this.contRoot.className = 'sz-contemplation';
    this.contRoot.hidden = true;
    this.contRoot.setAttribute('role', 'dialog');
    this.contRoot.setAttribute('aria-modal', 'true');
    this.contRoot.setAttribute('aria-label', 'Chwila Zadumy');
    this.contRoot.innerHTML = `
      <div class="sz-contemplation__top-veil" aria-hidden="true"></div>
      <div class="sz-contemplation__sheet">
        <div class="sz-contemplation__grid">
          <div class="sz-contemplation__main">
            <div>
              <div class="sz-contemplation__kicker"></div>
              <h2 class="sz-contemplation__title"></h2>
              <p class="sz-contemplation__subtitle"></p>
            </div>
            <p class="sz-contemplation__body"></p>
            <div class="sz-contemplation__footer">
              <div class="sz-contemplation__dots"></div>
              <div class="sz-contemplation__actions">
                <button type="button" class="sz-contemplation__btn sz-cont-prev">
                  <kbd>←</kbd><span>Poprzednia</span>
                </button>
                <button type="button" class="sz-contemplation__btn sz-contemplation__btn--primary sz-cont-next">
                  <span class="sz-cont-next-label">Następna myśl</span><kbd>Spacja</kbd>
                </button>
                <button type="button" class="sz-contemplation__btn sz-cont-exit">
                  <span>Wstań</span><kbd>E</kbd>
                </button>
              </div>
            </div>
          </div>
          <aside class="sz-contemplation__notes">
            <div>
              <div class="sz-contemplation__notes-head">
                <span class="sz-contemplation__notes-title">Co już wiemy · Zeszyt 1987</span>
                <button type="button" class="sz-contemplation__notes-toggle">Zwiń</button>
              </div>
              <ul class="sz-contemplation__bullets"></ul>
            </div>
            <div class="sz-contemplation__notes-foot"></div>
          </aside>
        </div>
      </div>
    `;
    document.body.appendChild(this.contRoot);

    this.contKicker = this.contRoot.querySelector('.sz-contemplation__kicker') as HTMLDivElement;
    this.contTitle = this.contRoot.querySelector('.sz-contemplation__title') as HTMLHeadingElement;
    this.contSubtitle = this.contRoot.querySelector('.sz-contemplation__subtitle') as HTMLParagraphElement;
    this.contBody = this.contRoot.querySelector('.sz-contemplation__body') as HTMLParagraphElement;
    this.contDots = this.contRoot.querySelector('.sz-contemplation__dots') as HTMLDivElement;
    this.contPrevBtn = this.contRoot.querySelector('.sz-cont-prev') as HTMLButtonElement;
    this.contNextBtn = this.contRoot.querySelector('.sz-cont-next') as HTMLButtonElement;
    this.contExitBtn = this.contRoot.querySelector('.sz-cont-exit') as HTMLButtonElement;
    this.contNotesBox = this.contRoot.querySelector('.sz-contemplation__notes') as HTMLDivElement;
    this.contNotesToggle = this.contRoot.querySelector('.sz-contemplation__notes-toggle') as HTMLButtonElement;
    this.contBullets = this.contRoot.querySelector('.sz-contemplation__bullets') as HTMLUListElement;
    this.contNotesFoot = this.contRoot.querySelector('.sz-contemplation__notes-foot') as HTMLDivElement;

    // Zdarzenia paska narratora
    this.barBox.addEventListener('mouseenter', this.onBarEnter);
    this.barBox.addEventListener('mouseleave', this.onBarLeave);
    this.barBox.addEventListener('click', this.onBarClick);
    this.barNextBtn.addEventListener('click', this.onBarNextClick);

    // Zdarzenia „Chwili Zadumy”
    this.contPrevBtn.addEventListener('click', this.onContPrev);
    this.contNextBtn.addEventListener('click', this.onContNext);
    this.contExitBtn.addEventListener('click', this.onContExit);
    this.contNotesToggle.addEventListener('click', this.onToggleNotes);

    // Klawiatura
    window.addEventListener('keydown', this.onKeyDownCapture, true);
    window.addEventListener('keyup', this.onKeyUpCapture, true);
    window.addEventListener('keydown', this.onKeyDownBubble, false);
  }

  /* ------------------------------------------------------------------ */
  /* Public API — Narrator (pasek myśli)                                */
  /* ------------------------------------------------------------------ */

  say(text: string, kicker = DEFAULT_KICKER): void {
    if (this.disposed) return;
    const clean = text.trim();
    if (!clean) return;

    // Nie duplikuj tej samej myśli, jeśli właśnie jest wyświetlana lub czeka w kolejce
    if (this.activeThought?.text === clean || this.queue.some((q) => q.text === clean)) {
      return;
    }

    this.queue.push({
      text: clean,
      kicker: kicker.trim() || DEFAULT_KICKER,
      durationMs: computeThoughtDurationMs(clean),
    });

    if (!this.activeThought) {
      this.presentNextThought();
    } else {
      this.refreshNextButtonLabel();
    }
  }

  clearQueue(): void {
    this.queue.length = 0;
    this.activeThought = null;
    this.activeThoughtSpoken = false;
    this.elapsedMs = 0;
    this.hoverPaused = false;
    this.stopRaf();
    voiceSynth.stop();
    this.barRoot.classList.remove('is-visible', 'is-hover-paused');
    this.barRoot.hidden = true;
  }

  /* ------------------------------------------------------------------ */
  /* Public API — Tryb „Chwila Zadumy”                                  */
  /* ------------------------------------------------------------------ */

  openContemplation(spot: ContemplationSpotDef, snap: GameSnapshot): void {
    if (this.disposed) return;
    const content = buildContemplationParagraphs(spot, snap);
    this.contContent = content;
    this.contIndex = 0;
    this.contemplating = true;

    // Ukryj pasek narratora na czas zadumy (zegar zostanie wstrzymany, nie zgubi kolejki)
    this.barRoot.classList.remove('is-visible');
    voiceSynth.stop();

    this.contKicker.textContent = `CHWILA ZADUMY · ${content.actLabel}`;
    this.contTitle.textContent = content.heading;
    this.contSubtitle.textContent = spot.subtitle;

    this.contBullets.innerHTML = '';
    for (const bullet of content.summaryBullets) {
      const li = document.createElement('li');
      li.textContent = bullet;
      this.contBullets.appendChild(li);
    }

    const waterInfo = WATER_LABELS[snap.waterLevel];
    this.contNotesFoot.textContent =
      `Zeznania: ${snap.solvedTestimonies.length} · Stan wody: ${waterInfo.meter} (${waterInfo.title})`;

    this.contNotesBox.classList.remove('is-collapsed');
    this.contNotesToggle.textContent = 'Zwiń';

    this.renderContemplationStep(false);

    this.contRoot.hidden = false;
    void this.contRoot.offsetWidth;
    this.contRoot.querySelector('.sz-contemplation__sheet')?.scrollTo(0, 0);
    this.contRoot.classList.add('is-open');

    this.onThoughtCue?.();
    this.onContemplationChange?.(true);
  }

  closeContemplation(): void {
    if (!this.contemplating) return;
    this.contemplating = false;
    this.contContent = null;
    this.lastContCloseAt = performance.now();
    voiceSynth.stop();
    if (this.swapTimer !== null) {
      clearTimeout(this.swapTimer);
      this.swapTimer = null;
    }

    this.contRoot.classList.remove('is-open');
    window.setTimeout(() => {
      if (!this.contemplating && !this.disposed) {
        this.contRoot.hidden = true;
      }
    }, 320);

    // Wznów widoczność paska narratora, jeśli myśl czekała w tle
    if (this.activeThought && !this.isCutsceneActive()) {
      this.barRoot.hidden = false;
      void this.barRoot.offsetWidth;
      this.barRoot.classList.add('is-visible');
      this.lastTickPerf = performance.now();
    }

    this.onContemplationChange?.(false);
  }

  isContemplating(): boolean {
    return this.contemplating;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stopRaf();
    voiceSynth.stop();
    if (this.swapTimer !== null) clearTimeout(this.swapTimer);

    this.barBox.removeEventListener('mouseenter', this.onBarEnter);
    this.barBox.removeEventListener('mouseleave', this.onBarLeave);
    this.barBox.removeEventListener('click', this.onBarClick);
    this.barNextBtn.removeEventListener('click', this.onBarNextClick);

    this.contPrevBtn.removeEventListener('click', this.onContPrev);
    this.contNextBtn.removeEventListener('click', this.onContNext);
    this.contExitBtn.removeEventListener('click', this.onContExit);
    this.contNotesToggle.removeEventListener('click', this.onToggleNotes);

    window.removeEventListener('keydown', this.onKeyDownCapture, true);
    window.removeEventListener('keyup', this.onKeyUpCapture, true);
    window.removeEventListener('keydown', this.onKeyDownBubble, false);

    this.barRoot.remove();
    this.contRoot.remove();
  }

  /* ------------------------------------------------------------------ */
  /* Wewnętrzna logika kolejki myśli                                    */
  /* ------------------------------------------------------------------ */

  private presentNextThought(stoppedByUser = false): void {
    const next = this.queue.shift() ?? null;
    this.activeThought = next;
    this.activeThoughtSpoken = false;
    this.elapsedMs = 0;

    if (!next) {
      this.stopRaf();
      this.hoverPaused = false;
      if (stoppedByUser) voiceSynth.stop();
      this.barRoot.classList.remove('is-visible', 'is-hover-paused');
      window.setTimeout(() => {
        if (!this.activeThought && !this.disposed) {
          this.barRoot.hidden = true;
        }
      }, 380);
      return;
    }

    this.barKicker.textContent = next.kicker;
    this.barText.textContent = next.text;
    this.barFill.style.transform = 'scaleX(1)';
    this.refreshNextButtonLabel();

    this.shownAtPerf = performance.now();
    this.lastTickPerf = this.shownAtPerf;

    if (!this.contemplating && !this.isCutsceneActive()) {
      this.barRoot.hidden = false;
      void this.barRoot.offsetWidth;
      this.barRoot.classList.add('is-visible');
      this.activeThoughtSpoken = true;
      this.onThoughtCue?.();
      voiceSynth.speak(next.text, 'narrator');
    }

    this.startRaf();
  }

  private refreshNextButtonLabel(): void {
    const labelSpan = this.barNextBtn.querySelector('span');
    if (!labelSpan) return;
    labelSpan.textContent = this.queue.length > 0 ? `Dalej (${this.queue.length})` : 'Dalej';
  }

  private startRaf(): void {
    if (this.rafId) return;
    this.lastTickPerf = performance.now();
    this.rafId = requestAnimationFrame(this.tickThought);
  }

  private stopRaf(): void {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
  }

  private readonly tickThought = (now: number): void => {
    this.rafId = 0;
    if (this.disposed || !this.activeThought) return;

    const dt = Math.min(250, Math.max(0, now - this.lastTickPerf));
    this.lastTickPerf = now;

    const pausedExternally = this.contemplating || this.isCutsceneActive() || document.hidden;

    if (!pausedExternally && this.barRoot.hidden) {
      this.barRoot.hidden = false;
      void this.barRoot.offsetWidth;
      this.barRoot.classList.add('is-visible');
      if (!this.activeThoughtSpoken) {
        this.activeThoughtSpoken = true;
        this.onThoughtCue?.();
        voiceSynth.speak(this.activeThought.text, 'narrator');
      }
    }

    if (!this.hoverPaused && !pausedExternally) {
      this.elapsedMs += dt;
      const remainingRatio = Math.max(0, 1 - this.elapsedMs / this.activeThought.durationMs);
      this.barFill.style.transform = `scaleX(${remainingRatio.toFixed(4)})`;

      if (this.elapsedMs >= this.activeThought.durationMs) {
        this.presentNextThought();
        return;
      }
    }

    this.rafId = requestAnimationFrame(this.tickThought);
  };

  private isCutsceneActive(): boolean {
    return document.body?.dataset?.cutscene === '1';
  }

  /* ------------------------------------------------------------------ */
  /* Renderowanie akapitów „Chwili Zadumy”                              */
  /* ------------------------------------------------------------------ */

  private renderContemplationStep(animate: boolean): void {
    const content = this.contContent;
    if (!content) return;
    const total = content.paragraphs.length;
    const text = content.paragraphs[this.contIndex] ?? '';

    const applyText = (): void => {
      this.contBody.textContent = text;
      this.contBody.classList.remove('is-swapping');
    };

    if (text) {
      voiceSynth.speak(text, 'contemplation');
    }

    if (animate) {
      this.contBody.classList.add('is-swapping');
      if (this.swapTimer !== null) clearTimeout(this.swapTimer);
      this.swapTimer = window.setTimeout(() => {
        this.swapTimer = null;
        applyText();
      }, 150);
    } else {
      applyText();
    }

    // Kropki postępu i licznik
    this.contDots.innerHTML = '';
    const counter = document.createElement('span');
    counter.textContent = `Myśl ${this.contIndex + 1} / ${total}`;
    this.contDots.appendChild(counter);
    for (let i = 0; i < total; i++) {
      const pip = document.createElement('span');
      pip.className = `sz-contemplation__pip${i === this.contIndex ? ' is-active' : ''}`;
      this.contDots.appendChild(pip);
    }

    this.contPrevBtn.disabled = this.contIndex <= 0;
    const isLast = this.contIndex >= total - 1;
    const nextLabel = this.contNextBtn.querySelector('.sz-cont-next-label');
    if (nextLabel) {
      nextLabel.textContent = isLast ? 'Wstań i idź dalej' : 'Następna myśl';
    }
  }

  /* ------------------------------------------------------------------ */
  /* Obsługa myszy i klawiatury                                         */
  /* ------------------------------------------------------------------ */

  private readonly onBarEnter = (): void => {
    this.hoverPaused = true;
    this.barRoot.classList.add('is-hover-paused');
  };

  private readonly onBarLeave = (): void => {
    this.hoverPaused = false;
    this.barRoot.classList.remove('is-hover-paused');
    this.lastTickPerf = performance.now();
  };

  private readonly onBarClick = (): void => {
    if (!this.activeThought) return;
    this.presentNextThought(true);
  };

  private readonly onBarNextClick = (e: MouseEvent): void => {
    e.stopPropagation();
    if (!this.activeThought) return;
    this.presentNextThought(true);
  };

  private readonly onContPrev = (): void => {
    if (!this.contemplating || !this.contContent) return;
    if (this.contIndex > 0) {
      this.contIndex -= 1;
      this.renderContemplationStep(true);
    }
  };

  private readonly onContNext = (): void => {
    if (!this.contemplating || !this.contContent) return;
    if (this.contIndex < this.contContent.paragraphs.length - 1) {
      this.contIndex += 1;
      this.renderContemplationStep(true);
    } else {
      this.closeContemplation();
    }
  };

  private readonly onContExit = (): void => {
    this.closeContemplation();
  };

  private readonly onToggleNotes = (): void => {
    const collapsed = this.contNotesBox.classList.toggle('is-collapsed');
    this.contNotesToggle.textContent = collapsed ? 'Pokaż' : 'Zwiń';
  };

  private readonly onKeyDownCapture = (e: KeyboardEvent): void => {
    if (!this.contemplating) return;

    e.preventDefault();
    e.stopPropagation();
    if (typeof e.stopImmediatePropagation === 'function') {
      e.stopImmediatePropagation();
    }

    if (e.code === 'Escape' || e.code === 'KeyE' || e.key === 'Escape') {
      this.closeContemplation();
      return;
    }
    if (e.code === 'Space' || e.code === 'Enter' || e.code === 'ArrowRight' || e.key === ' ') {
      this.onContNext();
      return;
    }
    if (e.code === 'ArrowLeft' || e.code === 'Backspace') {
      this.onContPrev();
    }
  };

  private readonly onKeyUpCapture = (e: KeyboardEvent): void => {
    if (this.contemplating) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (
      (e.code === 'Space' || e.code === 'KeyE' || e.code === 'Escape') &&
      performance.now() - this.lastContCloseAt < 500
    ) {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  private readonly onKeyDownBubble = (e: KeyboardEvent): void => {
    if (this.contemplating || !this.activeThought || this.isCutsceneActive()) return;
    if (e.defaultPrevented) return;

    const target = e.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
    ) {
      return;
    }

    if (e.code === 'Space' || e.key === ' ') {
      // Krótka ochrona po pojawieniu się myśli, by sonar nie skasował jej w pierwszej sekundzie
      if (performance.now() - this.shownAtPerf >= SPACE_ADVANCE_GRACE_MS) {
        this.presentNextThought(true);
      }
    }
  };
}

function injectStyles(): void {
  if (typeof document === 'undefined') return;
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = CSS;
  document.head.appendChild(style);
}
