/**
 * PrlClassicsController — Klasyki PRL 1987
 *
 * 1. Wilk i Zając (Elektronika IM-02) — konsolka LCD z canvas, Q/A/P/L lub 1/2/3/4
 * 2. Gazeta „Głos Solnika” (Listopad 1987) — 4 numery, pierwszy gratis, reszta 50 zł
 * 3. Dzwoniąca Budka Telefoniczna TP — 5 wiadomości (głos 1947, GPS skrzyni, +450 zł)
 * 4. Saturator „Woda z sokiem · 20 zł” — CO₂ + leczenie +35 HP
 */

import { audioEngine } from '../systems/AudioEngine';

import { gameStore } from '../systems/GameStore';

export interface PrlClassicsCallbacks {
  onOverlayChange?: (open: boolean) => void;
  onSpendCash?: (amount: number) => boolean;
  onAddCash?: (amount: number, reason: string) => void;
  onHealPlayer?: (amount: number) => void;
  onSetGpsWaypoint?: (x: number, z: number, label: string) => void;
}

type PanelKind = 'wilk' | 'newspaper' | 'phone' | null;
type ChuteIndex = 0 | 1 | 2 | 3; // 0: góra-lewo, 1: dół-lewo, 2: góra-prawo, 3: dół-prawo

interface EggEntity {
  chute: ChuteIndex;
  step: number; // 0..4 (4 = koszyk lub stłuczenie)
}

interface NewspaperIssue {
  id: number;
  issueNo: string;
  date: string;
  price: number;
  headline: string;
  subhead: string;
  col1: string;
  col2: string;
  tip: string;
}

interface PhoneMessage {
  id: string;
  caller: string;
  yearTag: string;
  text: string;
  gps?: { x: number; z: number; label: string };
  rewardCash?: number;
  rewardReason?: string;
}

const STYLE_ID = 'prl-classics-styles';
const WILK_HS_KEY = 'sz_wilk_highscore_v1';
const NEWS_KEY = 'sz_glos_solnika_owned_v1';
const WILK_REWARD_THRESHOLD = 20;
const WILK_REWARD_CASH = 300;
const SATURATOR_COST = 20;
const SATURATOR_HEAL = 35;

const NEWSPAPERS: readonly NewspaperIssue[] = [
  {
    id: 0,
    issueNo: 'Nr 44 (1912)',
    date: '6 listopada 1987',
    price: 0,
    headline: 'PAMIĘĆ ROKU 1987 I OPADAJĄCA WODA W DOLINIE',
    subhead: 'Od tragedii w Lesie Kabackim po pierwsze oznaki odpływu w Starym Przypławiu',
    col1:
      'Kraj wciąż wraca myślami do tragicznej katastrofy samolotu Ił-62M „Tadeusz Kościuszko” w Lesie Kabackim (9 maja 1987 r.), w której zginęły 183 osoby. Kilka tygodni później, w dniach 8–14 czerwca 1987 r., Polskę odwiedził papież Jan Paweł II podczas swojej III pielgrzymki, odprawiając msze m.in. w Warszawie, Gdańsku i Krakowie.',
    col2:
      'Tymczasem w Starym Przypławiu służby hydrologiczne odnotowały niespodziewane opadanie lustra wody. Miejscowi kolejarze twierdzą, że przy niższym stanie rzeki w piwnicach znów słychać echo z zasypanej, podziemnej stacji Metra M-47.',
    tip: 'Wskazówka redakcji: sprawdź kanał K1 w krótkofalówce RADMOR [N] — przekaźnik na koronie Zapory 47, a po zejściu do Metra M-47 przełącz się na K3 (164.0 MHz).',
  },
  {
    id: 1,
    issueNo: 'Nr 45 (1913)',
    date: '13 listopada 1987',
    price: 50,
    headline: 'ECHA CZARNOBYLA, RZYM I NOWY BRZEG',
    subhead: 'Podsumowanie procesu w ZSRR, sportowe emocje i nowe paliwo na trasie',
    col1:
      'Światowe agencje komentują lipcowe zakończenie procesu osób odpowiedzialnych za katastrofę w Czarnobylu (1987). Z areny sportowej płyną jaśniejsze wieści: latem w Rzymie odbyły się II Mistrzostwa Świata w lekkoatletyce, a piłkarski Puchar Europy zdobyło portugalskie FC Porto.',
    col2:
      'Na Zaporze 47 ruszyła jesienna kontrola turbin i śluz. Dobra wiadomość dla kierowców taksówek i kurierów: w Nowym Brzegu otwarto nową stację CPN z Etyliną 94 — pełny bak wyraźnie podnosi osiągi na rajdowych odcinkach specjalnych.',
    tip: 'Wskazówka redakcji: zatankuj Etylinę 94 na stacji CPN w Nowym Brzegu, a w razie kłopotów z trasą odpal K2 (152.6 MHz) w RADMORZE.',
  },
  {
    id: 2,
    issueNo: 'Nr 46 (1914)',
    date: '20 listopada 1987',
    price: 50,
    headline: 'PIERWSZY RZECZNIK PRAW I POGŁOSKI O OBIEKCIE 04',
    subhead: 'Historyczna decyzja Sejmu i nowe tropy z archiwum 1947 roku',
    col1:
      '19 listopada 1987 r. Sejm powołał pierwszego w historii Polski Rzecznika Praw Obywatelskich — urząd objęła prof. Ewa Łętowska. Wcześniej, 25 października 1987 r., utworzono jawną Krajową Komisję Wykonawczą NSZZ „Solidarność”. Ze świata nadeszła też wiadomość o śmierci Rudolfa Heßa w berlińskim więzieniu Spandau (17 sierpnia 1987 r.).',
    col2:
      'Do naszej redakcji dotarł wyblakły kwit magazynowy z pieczęcią „Obiekt 04”. Starsi mieszkańcy Nowego Brzegu szeptają, że w 1947 roku dokumentację podzielono na trzy części i rozrzucono między Wyspę Radarową, zamknięte archiwum i zatopione korytarze.',
    tip: 'Wskazówka redakcji: łącz fakty na Tablicy Śledczej [B] i obniżaj wodę na śluzach, by odsłonić wejścia do zatopionych wnętrz.',
  },
  {
    id: 3,
    issueNo: 'Nr 47 (1915)',
    date: '27 listopada 1987',
    price: 50,
    headline: 'SZCZYT W WASZYNGTONIE, „NAD NIEMNEM” I SKARBY RZEKI',
    subhead: 'Nadzieja na układ INF, kinowy przebój roku i tajemnice krypt pod Katedrą',
    col1:
      'Dyplomacja szykuje się na historyczny szczyt Reagan–Gorbaczow w Waszyngtonie, na którym ma zostać podpisany układ rozbrojeniowy INF o likwidacji pocisków średniego zasięgu. W polskich kinach triumfuje ekranizacja „Nad Niemnem”. Jako ciekawostkę z USA prasa odnotowuje start nowej stacji telewizyjnej Fox i krótkie animowane skecze o rodzinie „Simpsonów”.',
    col2:
      'Po pierwszym odpływie na dnie rzeki i między kapliczkami Archipelagu ukazały się okute skrzynie z zapasami. Kościelni donoszą również o nieznanym wcześniej zejściu do krypt pod Katedrą — ponoć w środku wciąż leżą dzienniki z 1947 roku.',
    tip: 'Wskazówka redakcji: szukaj zatopionych skrzyń przy Archipelagu (-185, -145) oraz przy Nowym Brzegu (118, -125). Użyj sonaru!',
  },
];

const PHONE_MESSAGES: readonly PhoneMessage[] = [
  {
    id: 'msg_1947',
    caller: 'Linia przerywana · 1947',
    yearTag: 'ECHO Z 1947 R.',
    text:
      '„…halo? Słyszysz mnie przez ten szum? Nie podpisuj listy na śluzie, dopóki nie znajdziesz drugiej taśmy. Woda pamięta imiona, nawet gdy zmyje napisy z murów…”',
  },
  {
    id: 'msg_crate_arch',
    caller: 'Anonimowy rozmówca',
    yearTag: 'CYNK · SKRZYNIA',
    text:
      '„Słuchaj uważnie, nie powtórzę. Między kapliczkami Archipelagu woda odsłoniła blaszaną skrzynię z nabojami i notatką z 1947. Zapisz punkt na mapie i nie świeć po oczach.”',
    gps: { x: -185, z: -145, label: 'Skrzynia wotywna (Archipelag)' },
  },
  {
    id: 'msg_job_payout',
    caller: 'Dyspozytor Giełdy Transportowej',
    yearTag: 'ZLECENIE · +450 ZŁ',
    text:
      '„Dobrze, że odebrałeś w tej budce! Przekazałeś nam ostatnio kluczowy meldunek z trasy. Premia dyspozytorska +450 zł została właśnie dopisana do Twojego portfela.”',
    rewardCash: 450,
    rewardReason: 'Premia z budki telefonicznej TP',
  },
  {
    id: 'msg_crate_mail',
    caller: 'Głos emerytowanego listonosza',
    yearTag: 'CYNK · KUFER POCZTOWY',
    text:
      '„Między Starym Przypławiem a Stacją przywiązałem worek pocztowy do semafora. Pieczęć z listopada 1987 powinna jeszcze trzymać. Zostawiam namiar.”',
    gps: { x: 118, z: -125, label: 'Kufer pocztowy (Nowy Brzeg)' },
  },
  {
    id: 'msg_zapora',
    caller: 'Centrala Hydrologiczna',
    yearTag: 'KOMUNIKAT NOCNY',
    text:
      '„Uwaga, pomiar na Zaporze 47 wykazał rezonans w przewodzie wentylacyjnym. Zanim zejdziesz na dno rzeki, sprawdź częstotliwość 168.5 MHz w krótkofalówce RADMOR — Centrala da Ci namiar.”',
    gps: { x: 12, z: -530, label: 'Zapora 47 (pomiar)' },
  },
];

function injectStyles(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    .prl-overlay {
      position: fixed;
      inset: 0;
      z-index: 9250;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 16px;
      background: rgba(8, 10, 11, 0.76);
      backdrop-filter: blur(4px);
      font-family: 'Courier New', ui-monospace, monospace;
      color: #f0eadc;
    }
    .prl-overlay[hidden] { display: none !important; }

    /* ── Wilk i Zając (Elektronika IM-02) ── */
    .wilk-shell {
      width: min(560px, 100%);
      background: linear-gradient(160deg, #b83028 0%, #8e1f19 55%, #6d1510 100%);
      border: 3px solid #d9d2c5;
      border-radius: 22px;
      padding: 16px 18px 18px;
      box-shadow: 0 24px 60px rgba(0,0,0,0.75), inset 0 2px 0 rgba(255,255,255,0.22);
      user-select: none;
    }
    .wilk-top {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 10px;
    }
    .wilk-brand strong { font-size: 15px; letter-spacing: 2px; color: #fff2db; }
    .wilk-brand span { display: block; font-size: 10px; color: #f6c9a8; letter-spacing: 1px; }
    .prl-close {
      background: rgba(0,0,0,0.35);
      color: #f5ecdc;
      border: 1px solid rgba(255,255,255,0.35);
      border-radius: 7px;
      width: 30px;
      height: 30px;
      cursor: pointer;
      font-size: 16px;
    }
    .prl-close:hover { background: rgba(0,0,0,0.58); }

    .wilk-face {
      display: grid;
      grid-template-columns: 74px 1fr 74px;
      gap: 10px;
      align-items: center;
      background: linear-gradient(180deg, #d7d2c6 0%, #bcb5a7 100%);
      border-radius: 14px;
      padding: 12px 10px;
      border: 2px solid #574e46;
      box-shadow: inset 0 2px 6px rgba(0,0,0,0.25);
    }
    .wilk-col-btns {
      display: flex;
      flex-direction: column;
      gap: 24px;
    }
    .wilk-btn {
      height: 52px;
      border-radius: 50%;
      border: 3px solid #6b1510;
      background: radial-gradient(circle at 35% 30%, #e0473c, #991f17);
      color: #fff3df;
      font-family: inherit;
      font-size: 12px;
      font-weight: 700;
      cursor: pointer;
      box-shadow: 0 4px 0 #4d0e0a, 0 6px 10px rgba(0,0,0,0.35);
      transition: transform 0.06s;
    }
    .wilk-btn:active, .wilk-btn.active {
      transform: translateY(3px);
      box-shadow: 0 1px 0 #4d0e0a;
      filter: brightness(1.15);
    }
    .wilk-screen-frame {
      background: #9ead96;
      border: 3px solid #44493f;
      border-radius: 10px;
      padding: 6px;
      box-shadow: inset 0 2px 10px rgba(25, 38, 22, 0.35);
    }
    .wilk-canvas {
      width: 100%;
      height: auto;
      display: block;
      border-radius: 6px;
      background: #a5b59d;
    }
    .wilk-hud {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
      margin-top: 10px;
      font-size: 11px;
      color: #ffe9d6;
      flex-wrap: wrap;
    }
    .wilk-start-btn {
      background: linear-gradient(180deg, #f3d27a, #c79630);
      color: #261904;
      border: 1px solid #fff0c2;
      border-radius: 7px;
      padding: 6px 14px;
      font-family: inherit;
      font-weight: 700;
      font-size: 11px;
      cursor: pointer;
    }

    /* ── Gazeta „Głos Solnika” ── */
    .news-sheet {
      width: min(690px, 100%);
      max-height: 88vh;
      overflow-y: auto;
      background:
        radial-gradient(circle at 20% 10%, rgba(255,255,255,0.28), transparent 55%),
        #e6dcc4;
      color: #1f1c16;
      border: 2px solid #75684e;
      border-radius: 4px;
      padding: 18px 22px;
      box-shadow: 0 24px 60px rgba(0,0,0,0.75);
      font-family: Georgia, 'Times New Roman', serif;
    }
    .news-masthead {
      border-top: 4px double #1f1c16;
      border-bottom: 3px double #1f1c16;
      padding: 8px 0;
      margin-bottom: 12px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 10px;
    }
    .news-masthead h2 {
      margin: 0;
      font-size: 26px;
      letter-spacing: 2px;
      text-transform: uppercase;
    }
    .news-meta {
      font-family: 'Courier New', monospace;
      font-size: 11px;
      color: #463e30;
    }
    .news-tabs {
      display: flex;
      gap: 6px;
      flex-wrap: wrap;
      margin-bottom: 14px;
    }
    .news-tab {
      background: #d3c5a6;
      border: 1px solid #6f6248;
      color: #262016;
      padding: 5px 10px;
      font-family: 'Courier New', monospace;
      font-size: 11px;
      cursor: pointer;
      border-radius: 3px;
    }
    .news-tab.active { background: #1f1c16; color: #f2e8cf; }
    .news-headline {
      margin: 0 0 4px;
      font-size: 20px;
      letter-spacing: 0.4px;
      line-height: 1.2;
    }
    .news-subhead {
      margin: 0 0 12px;
      font-style: italic;
      color: #4a4030;
      font-size: 14px;
    }
    .news-cols {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 18px;
      font-size: 13.5px;
      line-height: 1.55;
      text-align: justify;
    }
    @media (max-width: 560px) {
      .news-cols { grid-template-columns: 1fr; }
    }
    .news-tip {
      margin-top: 14px;
      padding: 9px 12px;
      border: 1px dashed #5d5139;
      background: #dcd0b2;
      font-family: 'Courier New', monospace;
      font-size: 11.5px;
      color: #2b2418;
    }
    .news-locked {
      padding: 26px 14px;
      text-align: center;
      border: 1px dashed #6b5e43;
      background: #ded2b6;
      font-family: 'Courier New', monospace;
    }
    .news-buy-btn {
      margin-top: 10px;
      background: #2b2418;
      color: #f4e9cd;
      border: none;
      padding: 8px 16px;
      font-family: inherit;
      font-size: 12px;
      font-weight: 700;
      cursor: pointer;
      border-radius: 3px;
    }

    /* ── Budka Telefoniczna TP ── */
    .phone-box {
      width: min(440px, 100%);
      background: linear-gradient(165deg, #27323b 0%, #171f26 100%);
      border: 2px solid #5a7487;
      border-radius: 12px;
      padding: 16px 18px;
      box-shadow: 0 24px 60px rgba(0,0,0,0.75);
      color: #e4eef5;
    }
    .phone-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      border-bottom: 1px solid rgba(255,255,255,0.14);
      padding-bottom: 8px;
      margin-bottom: 12px;
    }
    .phone-badge {
      font-size: 10px;
      letter-spacing: 1.4px;
      color: #93cbe8;
      text-transform: uppercase;
    }
    .phone-caller { font-size: 15px; font-weight: 700; color: #f6e7c2; margin-top: 2px; }
    .phone-body {
      background: #10161b;
      border: 1px solid #354959;
      border-radius: 8px;
      padding: 12px 14px;
      font-size: 13px;
      line-height: 1.55;
      color: #dcebf5;
      margin-bottom: 12px;
      white-space: pre-line;
    }
    .phone-actions { display: flex; gap: 8px; flex-wrap: wrap; }
    .phone-btn {
      flex: 1 1 150px;
      padding: 9px 12px;
      border-radius: 8px;
      border: 1px solid #76b2d6;
      background: linear-gradient(180deg, #2f5773, #1d394d);
      color: #e8f6ff;
      font-family: inherit;
      font-size: 11.5px;
      font-weight: 700;
      cursor: pointer;
    }
    .phone-btn.hangup {
      background: linear-gradient(180deg, #8c2d23, #611b14);
      border-color: #d4796f;
    }

    /* ── Toast Saturatora ── */
    .sat-toast {
      position: fixed;
      left: 50%;
      bottom: 88px;
      transform: translateX(-50%);
      z-index: 9300;
      background: rgba(18, 34, 42, 0.94);
      border: 1px solid #7bc9e3;
      color: #e8f9ff;
      padding: 10px 18px;
      border-radius: 999px;
      font-family: 'Courier New', monospace;
      font-size: 12.5px;
      box-shadow: 0 10px 26px rgba(0,0,0,0.55);
      pointer-events: none;
    }
  `;
  document.head.appendChild(style);
}

function readHighScore(): number {
  try {
    const raw = window.localStorage.getItem(WILK_HS_KEY);
    const n = raw ? Number(raw) : 0;
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  } catch {
    return 0;
  }
}

function writeHighScore(val: number): void {
  if (gameStore.exploration) return;
  try {
    window.localStorage.setItem(WILK_HS_KEY, String(Math.floor(val)));
  } catch {
    /* ignore */
  }
}

function readOwnedIssues(): Set<number> {
  const owned = new Set<number>([0]); // Nr 1 zawsze gratis
  try {
    const raw = window.localStorage.getItem(NEWS_KEY);
    if (!raw) return owned;
    const arr = JSON.parse(raw) as unknown;
    if (Array.isArray(arr)) {
      for (const id of arr) {
        if (typeof id === 'number' && Number.isFinite(id)) owned.add(id);
      }
    }
  } catch {
    /* ignore */
  }
  return owned;
}

function writeOwnedIssues(owned: Set<number>): void {
  if (gameStore.exploration) return;
  try {
    window.localStorage.setItem(NEWS_KEY, JSON.stringify([...owned]));
  } catch {
    /* ignore */
  }
}

export class PrlClassicsController {
  private readonly callbacks: PrlClassicsCallbacks;
  private readonly overlay: HTMLDivElement;
  private audioCtx: AudioContext | null = null;
  private panel: PanelKind = null;
  private activeIssue = 0;
  private ownedIssues: Set<number>;
  private boothCounter = 0;
  private toastTimer: number | null = null;
  private toastEl: HTMLDivElement | null = null;

  // Stan gry Wilk i Zając
  private wilkCanvas: HTMLCanvasElement | null = null;
  private wilkScoreEl: HTMLElement | null = null;
  private wilkBestEl: HTMLElement | null = null;
  private wilkLivesEl: HTMLElement | null = null;
  private wilkStatusEl: HTMLElement | null = null;
  private wilkWolfPos: ChuteIndex = 0;
  private wilkEggs: EggEntity[] = [];
  private wilkScore = 0;
  private wilkLives = 3;
  private wilkHighScore = 0;
  private wilkRunning = false;
  private wilkRewardClaimedThisRun = false;
  private wilkTickTimer: number | null = null;
  private wilkSpawnStep = 0;

  private readonly onKeyDown: (ev: KeyboardEvent) => void;

  constructor(callbacks: PrlClassicsCallbacks = {}) {
    this.callbacks = callbacks;
    this.ownedIssues = readOwnedIssues();
    this.wilkHighScore = readHighScore();
    injectStyles();

    this.overlay = document.createElement('div');
    this.overlay.className = 'prl-overlay';
    this.overlay.hidden = true;
    this.overlay.addEventListener('click', (ev) => {
      if (ev.target === this.overlay) this.close();
    });
    document.body.appendChild(this.overlay);

    this.onKeyDown = (ev: KeyboardEvent) => {
      if (!this.panel) return;
      if (ev.key === 'Escape') {
        ev.preventDefault();
        ev.stopPropagation();
        this.close();
        return;
      }
      if (this.panel === 'wilk') {
        const k = ev.key.toLowerCase();
        if (k === 'q' || k === '1') this.moveWolf(0);
        else if (k === 'a' || k === '2') this.moveWolf(1);
        else if (k === 'p' || k === '3') this.moveWolf(2);
        else if (k === 'l' || k === '4') this.moveWolf(3);
      }
    };
    window.addEventListener('keydown', this.onKeyDown);
  }

  public isOpen(): boolean {
    return this.panel !== null;
  }

  public reloadFromStorage(): void {
    this.ownedIssues = readOwnedIssues();
    this.wilkHighScore = readHighScore();
  }

  public close(): void {
    if (!this.panel) return;
    this.stopWilkLoop();
    this.panel = null;
    this.overlay.hidden = true;
    this.overlay.innerHTML = '';
    this.wilkCanvas = null;
    this.callbacks.onOverlayChange?.(false);
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    this.stopWilkLoop();
    if (this.toastTimer !== null) {
      window.clearTimeout(this.toastTimer);
      this.toastTimer = null;
    }
    this.toastEl?.remove();
    if (this.panel) {
      this.panel = null;
      this.callbacks.onOverlayChange?.(false);
    }
    this.overlay.remove();
    if (this.audioCtx) {
      void this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
  }

  // ───────────────────────────────────────────────────────────────────────────
  // 1. Wilk i Zając (Elektronika IM-02)
  // ───────────────────────────────────────────────────────────────────────────

  public openWilkIZajac(): void {
    this.stopWilkLoop();
    const wasClosed = this.panel === null;
    this.panel = 'wilk';
    this.overlay.hidden = false;

    this.overlay.innerHTML = `
      <div class="wilk-shell">
        <div class="wilk-top">
          <div class="wilk-brand">
            <strong>WILK I ZAJĄC · IM-02</strong>
            <span>Elektronika LCD · Q/A/P/L lub 1/2/3/4</span>
          </div>
          <button type="button" class="prl-close" data-close>×</button>
        </div>
        <div class="wilk-face">
          <div class="wilk-col-btns">
            <button type="button" class="wilk-btn" data-chute="0">Q / 1</button>
            <button type="button" class="wilk-btn" data-chute="1">A / 2</button>
          </div>
          <div class="wilk-screen-frame">
            <canvas class="wilk-canvas" width="320" height="210"></canvas>
          </div>
          <div class="wilk-col-btns">
            <button type="button" class="wilk-btn" data-chute="2">P / 3</button>
            <button type="button" class="wilk-btn" data-chute="3">L / 4</button>
          </div>
        </div>
        <div class="wilk-hud">
          <span>Wynik: <strong data-score>0</strong></span>
          <span>Rekord: <strong data-best>${this.wilkHighScore}</strong></span>
          <span>Życia: <strong data-lives>♥♥♥</strong></span>
          <span data-status>Próg nagrody: ${WILK_REWARD_THRESHOLD} pkt (+${WILK_REWARD_CASH} zł)</span>
          <button type="button" class="wilk-start-btn" data-start>Start / Od nowa</button>
        </div>
      </div>
    `;

    this.wilkCanvas = this.overlay.querySelector('.wilk-canvas') as HTMLCanvasElement;
    this.wilkScoreEl = this.overlay.querySelector('[data-score]') as HTMLElement;
    this.wilkBestEl = this.overlay.querySelector('[data-best]') as HTMLElement;
    this.wilkLivesEl = this.overlay.querySelector('[data-lives]') as HTMLElement;
    this.wilkStatusEl = this.overlay.querySelector('[data-status]') as HTMLElement;

    this.overlay.querySelector('[data-close]')?.addEventListener('click', () => this.close());
    this.overlay.querySelector('[data-start]')?.addEventListener('click', () => this.startWilkRun());
    this.overlay.querySelectorAll<HTMLButtonElement>('[data-chute]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.chute) as ChuteIndex;
        this.moveWolf(idx);
      });
    });

    this.startWilkRun();
    if (wasClosed) this.callbacks.onOverlayChange?.(true);
  }

  private startWilkRun(): void {
    this.stopWilkLoop();
    this.wilkEggs = [];
    this.wilkScore = 0;
    this.wilkLives = 3;
    this.wilkWolfPos = 0;
    this.wilkRunning = true;
    this.wilkRewardClaimedThisRun = false;
    this.wilkSpawnStep = 0;
    this.updateWilkHud(`Cel: ${WILK_REWARD_THRESHOLD} pkt (+${WILK_REWARD_CASH} zł)`);
    this.drawWilkCanvas();
    this.scheduleNextWilkTick();
  }

  private stopWilkLoop(): void {
    this.wilkRunning = false;
    if (this.wilkTickTimer !== null) {
      window.clearTimeout(this.wilkTickTimer);
      this.wilkTickTimer = null;
    }
  }

  private scheduleNextWilkTick(): void {
    if (!this.wilkRunning) return;
    // Przyspieszające tempo wraz ze wzrostem wyniku
    const delay = Math.max(240, 740 - this.wilkScore * 16);
    this.wilkTickTimer = window.setTimeout(() => {
      this.stepWilk();
      if (this.wilkRunning) this.scheduleNextWilkTick();
    }, delay);
  }

  private moveWolf(pos: ChuteIndex): void {
    this.wilkWolfPos = pos;
    this.playPiezo(980, 0.035);
    this.drawWilkCanvas();
  }

  private stepWilk(): void {
    if (!this.wilkRunning) return;

    const survivors: EggEntity[] = [];
    let caught = false;
    let dropped = false;

    for (const egg of this.wilkEggs) {
      egg.step += 1;
      if (egg.step >= 4) {
        if (egg.chute === this.wilkWolfPos) {
          this.wilkScore += 1;
          caught = true;
          if (this.wilkScore > this.wilkHighScore) {
            this.wilkHighScore = this.wilkScore;
            writeHighScore(this.wilkHighScore);
          }
          if (!this.wilkRewardClaimedThisRun && this.wilkScore >= WILK_REWARD_THRESHOLD) {
            this.wilkRewardClaimedThisRun = true;
            this.callbacks.onAddCash?.(WILK_REWARD_CASH, 'Rekord w Wilk i Zając (IM-02)');
            this.updateWilkHud(`★ Nagroda +${WILK_REWARD_CASH} zł wypłacona!`);
          }
        } else {
          this.wilkLives -= 1;
          dropped = true;
        }
      } else {
        survivors.push(egg);
      }
    }
    this.wilkEggs = survivors;

    if (caught) this.playPiezo(1640, 0.06);
    if (dropped) this.playPiezo(260, 0.18);

    if (this.wilkLives <= 0) {
      this.wilkRunning = false;
      this.updateWilkHud(`Koniec gry! Wynik: ${this.wilkScore} pkt`);
      this.drawWilkCanvas();
      return;
    }

    // Spawn nowego jajka
    this.wilkSpawnStep += 1;
    const spawnModulo = this.wilkScore >= 12 ? 1 : 2;
    if (this.wilkSpawnStep % spawnModulo === 0 || this.wilkEggs.length === 0) {
      const chute = Math.floor(Math.random() * 4) as ChuteIndex;
      this.wilkEggs.push({ chute, step: 0 });
      this.playPiezo(660, 0.025);
    }

    this.updateWilkHud();
    this.drawWilkCanvas();
  }

  private updateWilkHud(status?: string): void {
    if (this.wilkScoreEl) this.wilkScoreEl.textContent = String(this.wilkScore);
    if (this.wilkBestEl) this.wilkBestEl.textContent = String(this.wilkHighScore);
    if (this.wilkLivesEl) {
      this.wilkLivesEl.textContent = '♥'.repeat(Math.max(0, this.wilkLives)) + '·'.repeat(Math.max(0, 3 - this.wilkLives));
    }
    if (status && this.wilkStatusEl) {
      this.wilkStatusEl.textContent = status;
    }
  }

  private drawWilkCanvas(): void {
    const c = this.wilkCanvas;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;

    const w = c.width;
    const h = c.height;
    ctx.clearRect(0, 0, w, h);

    // Tło LCD
    ctx.fillStyle = '#a5b59d';
    ctx.fillRect(0, 0, w, h);

    const ink = '#1e271c';
    const ghost = 'rgba(30, 39, 28, 0.14)';

    // 4 rynny
    const chutes: Array<{ sx: number; sy: number; ex: number; ey: number }> = [
      { sx: 14, sy: 42, ex: 96, ey: 82 },   // 0: góra-lewo
      { sx: 14, sy: 120, ex: 96, ey: 158 }, // 1: dół-lewo
      { sx: w - 14, sy: 42, ex: w - 96, ey: 82 },   // 2: góra-prawo
      { sx: w - 14, sy: 120, ex: w - 96, ey: 158 }, // 3: dół-prawo
    ];

    ctx.lineWidth = 4;
    ctx.strokeStyle = ink;
    for (const ch of chutes) {
      ctx.beginPath();
      ctx.moveTo(ch.sx, ch.sy);
      ctx.lineTo(ch.ex, ch.ey);
      ctx.stroke();
    }

    // Duchy wszystkich pozycji jajek (efekt prawdziwego ekranu LCD)
    for (const ch of chutes) {
      for (let s = 0; s < 4; s++) {
        const t = (s + 0.3) / 4;
        const x = ch.sx + (ch.ex - ch.sx) * t;
        const y = ch.sy + (ch.ey - ch.sy) * t - 8;
        ctx.fillStyle = ghost;
        ctx.beginPath();
        ctx.ellipse(x, y, 6, 8, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Aktywne jajka
    for (const egg of this.wilkEggs) {
      const ch = chutes[egg.chute];
      const t = (egg.step + 0.3) / 4;
      const x = ch.sx + (ch.ex - ch.sx) * t;
      const y = ch.sy + (ch.ey - ch.sy) * t - 8;
      ctx.fillStyle = ink;
      ctx.beginPath();
      ctx.ellipse(x, y, 6.5, 8.5, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Wilk (korpus pośrodku)
    ctx.fillStyle = ink;
    ctx.fillRect(w / 2 - 14, 108, 28, 48); // tułów
    ctx.beginPath();
    ctx.arc(w / 2, 92, 14, 0, Math.PI * 2); // głowa
    ctx.fill();
    // uszy
    ctx.fillRect(w / 2 - 12, 72, 6, 12);
    ctx.fillRect(w / 2 + 6, 72, 6, 12);
    // nogi
    ctx.fillRect(w / 2 - 14, 156, 10, 24);
    ctx.fillRect(w / 2 + 4, 156, 10, 24);

    // Koszyk w jednej z 4 pozycji
    const basketCenters: Array<[number, number]> = [
      [104, 88],
      [104, 162],
      [w - 104, 88],
      [w - 104, 162],
    ];
    for (let i = 0; i < 4; i++) {
      const [bx, by] = basketCenters[i];
      ctx.strokeStyle = i === this.wilkWolfPos ? ink : ghost;
      ctx.lineWidth = i === this.wilkWolfPos ? 4 : 2;
      ctx.beginPath();
      ctx.arc(bx, by, 14, 0.1 * Math.PI, 0.9 * Math.PI);
      ctx.stroke();
    }
    // Ramię łączące
    const [abx, aby] = basketCenters[this.wilkWolfPos];
    ctx.strokeStyle = ink;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(w / 2, 118);
    ctx.lineTo(abx, aby + 2);
    ctx.stroke();

    // Zając w lewym górnym rogu (smaczek LCD)
    ctx.fillStyle = ink;
    ctx.font = 'bold 11px monospace';
    ctx.fillText('IM-02', w / 2 - 18, 22);
    ctx.fillText(String(this.wilkScore).padStart(3, '0'), w / 2 - 12, 38);
  }

  // ───────────────────────────────────────────────────────────────────────────
  // 2. Gazeta „Głos Solnika” (Listopad 1987)
  // ───────────────────────────────────────────────────────────────────────────

  public openNewspaper(): void {
    this.stopWilkLoop();
    const wasClosed = this.panel === null;
    this.panel = 'newspaper';
    this.overlay.hidden = false;
    this.renderNewspaper();
    if (wasClosed) this.callbacks.onOverlayChange?.(true);
  }

  private renderNewspaper(): void {
    const issue = NEWSPAPERS[this.activeIssue] ?? NEWSPAPERS[0];
    const owned = gameStore.exploration || this.ownedIssues.has(issue.id);

    const tabsHtml = NEWSPAPERS.map((n) => {
      const isOwned = gameStore.exploration || this.ownedIssues.has(n.id);
      const label = isOwned ? `${n.issueNo}` : `${n.issueNo} (${n.price} zł)`;
      return `<button type="button" class="news-tab ${n.id === issue.id ? 'active' : ''}" data-issue="${n.id}">${label}</button>`;
    }).join('');

    const bodyHtml = owned
      ? `
        <h3 class="news-headline">${issue.headline}</h3>
        <p class="news-subhead">${issue.subhead}</p>
        <div class="news-cols">
          <div>
            <div style="font-family:'Courier New',monospace;font-size:10px;font-weight:700;letter-spacing:1.2px;border-bottom:1px solid #6f6248;margin-bottom:6px;padding-bottom:2px;">Z KRAJU I ZE ŚWIATA</div>
            <p style="margin:0;">${issue.col1}</p>
          </div>
          <div>
            <div style="font-family:'Courier New',monospace;font-size:10px;font-weight:700;letter-spacing:1.2px;border-bottom:1px solid #6f6248;margin-bottom:6px;padding-bottom:2px;">Z DOLINY PRZYPŁAWU</div>
            <p style="margin:0;">${issue.col2}</p>
          </div>
        </div>
        <div class="news-tip">${issue.tip}</div>
      `
      : `
        <div class="news-locked">
          <div>Ten numer „Głosu Solnika” (${issue.date}) kosztuje <strong>${issue.price} zł</strong>.</div>
          <button type="button" class="news-buy-btn" data-buy="${issue.id}">Kup numer za ${issue.price} zł</button>
          <div data-buy-err style="margin-top:8px;color:#8c2a18;font-size:11px;"></div>
        </div>
      `;

    this.overlay.innerHTML = `
      <div class="news-sheet">
        <div class="news-masthead">
          <div>
            <h2>Głos Solnika</h2>
            <div class="news-meta">Dziennik Doliny · ${issue.date} · ${issue.issueNo}</div>
          </div>
          <button type="button" class="prl-close" style="color:#1f1c16;border-color:#6f6248;" data-close>×</button>
        </div>
        <div class="news-tabs">${tabsHtml}</div>
        ${bodyHtml}
      </div>
    `;

    this.overlay.querySelector('[data-close]')?.addEventListener('click', () => this.close());
    this.overlay.querySelectorAll<HTMLButtonElement>('[data-issue]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeIssue = Number(btn.dataset.issue) || 0;
        this.renderNewspaper();
      });
    });
    this.overlay.querySelector<HTMLButtonElement>('[data-buy]')?.addEventListener('click', (ev) => {
      const id = Number((ev.currentTarget as HTMLButtonElement).dataset.buy);
      const target = NEWSPAPERS[id];
      if (!target) return;
      const ok = this.callbacks.onSpendCash ? this.callbacks.onSpendCash(target.price) : true;
      if (!ok) {
        const errEl = this.overlay.querySelector('[data-buy-err]');
        if (errEl) errEl.textContent = `Brakuje gotówki — potrzeba ${target.price} zł.`;
        return;
      }
      this.ownedIssues.add(target.id);
      writeOwnedIssues(this.ownedIssues);
      this.renderNewspaper();
    });
  }

  // ───────────────────────────────────────────────────────────────────────────
  // 3. Dzwoniąca Budka Telefoniczna TP
  // ───────────────────────────────────────────────────────────────────────────

  public triggerPhoneBooth(boothId: string): void {
    this.stopWilkLoop();
    const wasClosed = this.panel === null;
    this.panel = 'phone';
    this.overlay.hidden = false;

    this.playRotaryRing();

    let hash = 0;
    for (let i = 0; i < boothId.length; i++) {
      hash = (hash * 31 + boothId.charCodeAt(i)) >>> 0;
    }
    const msg = PHONE_MESSAGES[(hash + this.boothCounter++) % PHONE_MESSAGES.length];

    if (msg.rewardCash && msg.rewardReason) {
      this.callbacks.onAddCash?.(msg.rewardCash, msg.rewardReason);
    }

    this.overlay.innerHTML = `
      <div class="phone-box">
        <div class="phone-head">
          <div>
            <div class="phone-badge">Budka TP · ${msg.yearTag}</div>
            <div class="phone-caller">${msg.caller}</div>
          </div>
          <button type="button" class="prl-close" data-close>×</button>
        </div>
        <div class="phone-body">${msg.text}${msg.rewardCash ? `\n\n★ Dopisano +${msg.rewardCash} zł!` : ''}</div>
        <div class="phone-actions">
          ${msg.gps ? `<button type="button" class="phone-btn" data-gps>Zaznacz trasę: ${msg.gps.label}</button>` : ''}
          <button type="button" class="phone-btn hangup" data-close>Odłóż słuchawkę</button>
        </div>
      </div>
    `;

    this.overlay.querySelectorAll('[data-close]').forEach((el) => {
      el.addEventListener('click', () => this.close());
    });
    if (msg.gps) {
      const gps = msg.gps;
      this.overlay.querySelector('[data-gps]')?.addEventListener('click', () => {
        this.callbacks.onSetGpsWaypoint?.(gps.x, gps.z, gps.label);
        this.showToast(`Trasa zaznaczona → ${gps.label}`);
        this.close();
      });
    }

    if (wasClosed) this.callbacks.onOverlayChange?.(true);
  }

  // ───────────────────────────────────────────────────────────────────────────
  // 4. Saturator „Woda z sokiem · 20 zł”
  // ───────────────────────────────────────────────────────────────────────────

  public useSaturator(): void {
    const ok = this.callbacks.onSpendCash ? this.callbacks.onSpendCash(SATURATOR_COST) : true;
    if (!ok) {
      this.showToast(`Brakuje ${SATURATOR_COST} zł na wodę z sokiem.`);
      return;
    }
    this.playCo2Hiss();
    this.callbacks.onHealPlayer?.(SATURATOR_HEAL);
    this.showToast(`Saturator: woda z sokiem (-${SATURATOR_COST} zł, +${SATURATOR_HEAL} HP)`);
  }

  private showToast(text: string): void {
    if (!this.toastEl) {
      this.toastEl = document.createElement('div');
      this.toastEl.className = 'sat-toast';
      document.body.appendChild(this.toastEl);
    }
    this.toastEl.textContent = text;
    this.toastEl.style.opacity = '1';
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      if (this.toastEl) this.toastEl.style.opacity = '0';
    }, 2800);
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Web Audio helpers
  // ───────────────────────────────────────────────────────────────────────────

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

  private playPiezo(freq: number, dur: number): void {
    if (audioEngine.isMuted) return;
    const ctx = this.ensureAudio();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.05, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.01);
  }

  private playRotaryRing(): void {
    if (audioEngine.isMuted) return;
    const ctx = this.ensureAudio();
    if (!ctx) return;
    const now = ctx.currentTime;
    for (let burst = 0; burst < 2; burst++) {
      const start = now + burst * 0.42;
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const gain = ctx.createGain();
      osc1.type = 'sine';
      osc2.type = 'sine';
      osc1.frequency.setValueAtTime(425, start);
      osc2.frequency.setValueAtTime(450, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.08, start + 0.02);
      gain.gain.setValueAtTime(0.08, start + 0.28);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.31);
      osc1.connect(gain);
      osc2.connect(gain);
      gain.connect(ctx.destination);
      osc1.start(start);
      osc2.start(start);
      osc1.stop(start + 0.32);
      osc2.stop(start + 0.32);
    }
  }

  private playCo2Hiss(): void {
    if (audioEngine.isMuted) return;
    const ctx = this.ensureAudio();
    if (!ctx) return;
    const now = ctx.currentTime;
    const dur = 0.55;
    const size = Math.floor(ctx.sampleRate * dur);
    const buffer = ctx.createBuffer(1, size, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < size; i++) {
      data[i] = (Math.random() * 2 - 1) * 0.5;
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 2600;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(hp);
    hp.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
    src.stop(now + dur);
  }
}

export default PrlClassicsController;
