/**
 * ExtrasController — dodatki diegetyczne „Soli Zapomnienia” (1987):
 * wizjer Zenit-E z albumem, tablica śledcza, stragan polowy, ustawienia,
 * pasek skrótów, minimapa i pasek bossa.
 *
 * Samowystarczalny: własny kontener w document.body i własny <style> (raz).
 *
 *   const extras = new ExtrasController({ onOverlayChange, onTakePhoto, ... });
 *   extras.update(snapshot);   // co klatkę / po każdej zmianie stanu
 *
 * Skróty: X (Zenit), B (tablica), U (handel), O (opcje), T (pora dnia), Esc,
 * Spacja (migawka w wizjerze).
 */

import { androidBridge, IS_MOBILE } from '../mobile/device';
import {
  RALLY_STAGES,
  SHOP_ITEMS,
  SUPPLY_ITEMS,
  VEHICLES,
  VEHICLE_ORDER,
  computeDerivedStats,
  formatZloty,
} from '../data/combat';
import { NPCS, TESTIMONIES } from '../data/narrative';
import { drawProvince } from './ProvinceMap';
import { ARTIFACTS, ECHOES, FAST_TRAVEL_STOPS, INTERIORS, INVESTIGATION_LINKS, MINIGAMES, POIS, REGIONS } from '../data/world';
import { gameStore } from '../systems/GameStore';
import { voiceSynth } from '../systems/VoiceSynth';
import { INTERIOR_LABYRINTHS } from '../data/labyrinths';
import { MINE_CHAMBERS, MINE_RAIL_EDGES, MINE_RAIL_NODES } from '../data/mineData';
import {
  CAPITAL_SERVICE_SPOTS,
} from '../engine/CapitalWorldBuilder';
import { MOUNTAIN_ROAD, MOUNTAIN_SUMMIT } from '../engine/MountainZoneBuilder';
import { drawSatelliteTiles, getSatelliteMap } from './SatelliteMap';
import {
  DAY_PHASE_LABELS,
  WORLD_HALF_SIZE,
  type EvidenceLinkDef,
  type GameSettings,
  type GameSnapshot,
  type PhotoEntry,
  type ShopItemDef,
  type ShopItemId,
  type SupplyItemId,
  type VehicleId,
} from '../types/game';

export interface ExtrasCallbacks {
  onOpenHelp?: () => void;
  onReplayTutorial?: () => void;
  onSkipTutorial?: () => void;
  isTutorialActive?: () => boolean;
  getHdrStatus?: () => { active: boolean; displayIsHdr: boolean; supported: boolean };
  onOverlayChange?: (open: boolean) => void;
  onTakePhoto?: () => { dataUrl: string; revealedGhostId?: string } | null;
  onSavePhoto?: (photo: PhotoEntry) => void;
  onSolveBoardLink?: (link: EvidenceLinkDef) => boolean;
  onBuyShopItem?: (itemId: ShopItemId) => boolean;
  onBuySupplyItem?: (itemId: SupplyItemId) => boolean;
  onBuyVehicle?: (id: VehicleId) => boolean;
  onSelectVehicle?: (id: VehicleId) => boolean;
  onStartRallyStage?: (stageId: string) => void;
  onUpdateSettings?: (patch: Partial<GameSettings>) => void;
  onExportSave?: () => string;
  onImportSave?: (json: string) => boolean;
  onAdvanceTime?: () => void;
  onOpenRadmor?: () => void;
  onOpenNewspaper?: () => void;
  onOpenWilkIZajac?: () => void;
  onTriggerPhoneBooth?: () => void;
  onUseSaturator?: () => void;
  onOpenExploration?: () => void;
}

type Panel = 'zenit' | 'board' | 'shop' | 'settings';

const STYLE_ID = 'sz-extras-style';
const FILM_FRAMES = 36;
const PHOTO_MAX_WIDTH = 640;
/** jednostki rysowania; rozmiar na ekranie zależy od wysokości okna (minimapCssSize) */
const MINIMAP_SIZE = 230;
const MINIMAP_RANGE = 130;
const MINIMAP_SATELLITE_SIZE = 256;

/** Bok minimapy w pikselach CSS — ta sama reguła co `--ms` w stylach. */
function minimapCssSize(): number {
  return Math.min(440, Math.max(210, window.innerHeight * 0.25));
}

const DEFAULT_SETTINGS: GameSettings = {
  postProcessing: true,
  bloomEnabled: true,
  filmGrainEnabled: true,
  vignetteEnabled: true,
  shadowQuality: 'medium',
  rayTracing: 'off',
  resolutionMode: 'native',
  fsrSharpness: 0.55,
  fov: 60,
  invertY: false,
  reduceCameraShake: false,
  touchpadMode: false,
  oscilloscope: true,
  difficulty: 'balanced',
  hudScale: 1.0,
  crowdDensity: 'high',
  fpsLimit: 0,
  voiceWhispers: true,
  voiceSynthMode: 'auto',
  voiceVolume: 0.85,
  interiorFpp: true,
  ambientVolume: 0.7,
  sfxVolume: 0.8,
  radioVolume: 0.65,
  mouseSensitivity: 1,
  showMinimap: true,
  objectiveGuide: true,
  hdr: 'auto',
  hdrPeakNits: 600,
};

/** Profile graficzne: jedna lista dla kart w ustawieniach i dla ich zastosowania. */
const GRAPHICS_PRESETS: ReadonlyArray<{
  id: string;
  title: string;
  badge: string;
  desc: string;
  patch: Partial<GameSettings>;
}> = [
  {
    id: 'best_fsr',
    title: 'Najlepsza grafika + FSR',
    badge: 'RT + FSR + HDR',
    desc: 'Najwyższe RT i cienie, render 67% → pełna rozdzielczość przez FSR, HDR na ekranach HDR. Limit 60 FPS.',
    patch: {
      fpsLimit: 60,
      resolutionMode: 'fsr_quality',
      rayTracing: 'high',
      shadowQuality: 'high',
      postProcessing: true,
      bloomEnabled: true,
      filmGrainEnabled: true,
      vignetteEnabled: true,
      fsrSharpness: 0.6,
      crowdDensity: 'high',
      hdr: 'auto',
    },
  },
  {
    id: 'quality_30',
    title: 'Jakość · 30 FPS',
    badge: 'ULTRA 2.8K',
    desc: 'Natywne 2.8K (SSAA 1.25×), RT Wysokie, Cienie Wysokie, pełny post-FX',
    patch: {
      fpsLimit: 30,
      resolutionMode: 'native_ssaa',
      rayTracing: 'high',
      shadowQuality: 'high',
      postProcessing: true,
      bloomEnabled: true,
      filmGrainEnabled: true,
      vignetteEnabled: true,
      fsrSharpness: 0.55,
      crowdDensity: 'high',
    },
  },
  {
    id: 'balanced_45',
    title: 'Zbalansowany · 45 FPS',
    badge: '2.8K + RT',
    desc: 'Natywne 2.8K (FSR AA), RT Średnie, Cienie Średnie, pełny post-FX',
    patch: {
      fpsLimit: 45,
      resolutionMode: 'native',
      rayTracing: 'medium',
      shadowQuality: 'medium',
      postProcessing: true,
      bloomEnabled: true,
      filmGrainEnabled: true,
      vignetteEnabled: true,
      fsrSharpness: 0.5,
      crowdDensity: 'high',
    },
  },
  {
    id: 'performance_60',
    title: 'Płynność · 60 FPS',
    badge: '2.8K DRS',
    desc: 'Auto DRS + FSR, bez RT, Cienie Średnie, pełny ruch uliczny',
    patch: {
      fpsLimit: 60,
      resolutionMode: 'auto_drs',
      rayTracing: 'off',
      shadowQuality: 'medium',
      postProcessing: true,
      bloomEnabled: true,
      filmGrainEnabled: true,
      vignetteEnabled: true,
      fsrSharpness: 0.65,
      crowdDensity: 'high',
    },
  },
  {
    id: 'ultra_90',
    title: 'Ultra Płynność · 90 FPS',
    badge: 'FSR 1440→2.8K',
    desc: 'FSR 1440 → 2.8K, bez RT, Cienie Niskie, średni ruch (100+ FPS na Arc)',
    patch: {
      fpsLimit: 90,
      resolutionMode: 'fsr_1440',
      rayTracing: 'off',
      shadowQuality: 'low',
      postProcessing: true,
      bloomEnabled: true,
      filmGrainEnabled: false,
      vignetteEnabled: true,
      fsrSharpness: 0.78,
      crowdDensity: 'medium',
    },
  },
];

/** Profile na telefon: rozdzielczość ma tu największy wpływ, bo GPU liczy każdy piksel sceny. */
const MOBILE_PRESETS: typeof GRAPHICS_PRESETS = [
  {
    id: 'm_auto',
    title: 'Równowaga',
    badge: 'zalecane',
    desc: 'Rozdzielczość sama dopasowuje się do telefonu',
    patch: { fpsLimit: 60, resolutionMode: 'auto_drs', rayTracing: 'off', shadowQuality: 'low', postProcessing: true, bloomEnabled: true, filmGrainEnabled: false, vignetteEnabled: true, crowdDensity: 'low' },
  },
  {
    id: 'm_save',
    title: 'Oszczędny',
    badge: '30 FPS',
    desc: 'Słabszy telefon, mniej grzania i dłuższa bateria',
    patch: { fpsLimit: 30, resolutionMode: 'fsr_1440', rayTracing: 'off', shadowQuality: 'low', postProcessing: true, bloomEnabled: false, filmGrainEnabled: false, vignetteEnabled: false, crowdDensity: 'low' },
  },
  {
    id: 'm_quality',
    title: 'Jakość',
    badge: 'mocny telefon',
    desc: 'Ostrzejszy obraz, lepsze cienie, dalszy ruch uliczny',
    patch: { fpsLimit: 60, resolutionMode: 'fsr_quality', rayTracing: 'off', shadowQuality: 'medium', postProcessing: true, bloomEnabled: true, filmGrainEnabled: false, vignetteEnabled: true, crowdDensity: 'medium' },
  },
];
const PRESETS = IS_MOBILE ? MOBILE_PRESETS : GRAPHICS_PRESETS;

const fullscreenLabel = (): string =>
  document.fullscreenElement ? 'Wyjdź z pełnego ekranu' : 'Pełny ekran';

const HUD_SCALE_STYLE_ID = 'sz-hud-scale-journal-clamp';

/** Aplikuje skalę HUD-u na cały interfejs (#ui-root) oraz zmienną CSS --hud-scale. */
export function applyHudScale(scaleInput: number): void {
  const scale = [0.9, 1, 1.15, 1.25].reduce(
    (best, v) => (Math.abs(v - scaleInput) < Math.abs(best - scaleInput) ? v : best),
    1,
  );
  document.documentElement.style.setProperty('--hud-scale', String(scale));
  // na telefonie skala dotyczy tylko przycisków (mobile.css), okna i tak zajmują cały ekran
  if (IS_MOBILE) return;
  const uiRoot = document.getElementById('ui-root');
  if (uiRoot) {
    uiRoot.style.zoom = String(scale);
    uiRoot.style.fontSize = `${(16 * scale).toFixed(1)}px`;
  }

  // Przy zoom > 1 Kodeks (88vh) fizycznie przekracza ekran i ucina górę/dół.
  // Clamp w jednostkach zoomu trzyma go w granicach viewportu także po otwarciu.
  let styleEl = document.getElementById(HUD_SCALE_STYLE_ID) as HTMLStyleElement | null;
  if (scale > 1) {
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = HUD_SCALE_STYLE_ID;
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = `.journal{max-height:calc((100vh - 16px) / ${scale}) !important}`;
    document.querySelectorAll<HTMLElement>('.journal').forEach((el) => {
      el.style.maxHeight = `calc((100vh - 16px) / ${scale})`;
    });
  } else {
    if (styleEl) styleEl.textContent = '';
    document.querySelectorAll<HTMLElement>('.journal').forEach((el) => {
      el.style.maxHeight = '';
    });
  }
}

const SELLER_NAMES: Record<ShopItemDef['seller'], string> = {
  stanislawa: 'u Stanisławy',
  jozef: 'u Józefa',
};

const LINKS: EvidenceLinkDef[] = Object.values(INVESTIGATION_LINKS);
const SHOP: ShopItemDef[] = Object.values(SHOP_ITEMS);

/** Czytelne nazwy kart tablicy — z danych gry, a w ostateczności z id. */
const CARD_INFO = new Map<string, { title: string; kind: string }>();
for (const r of Object.values(REGIONS)) CARD_INFO.set(r.id, { title: r.name, kind: 'MIEJSCE' });
for (const p of POIS) CARD_INFO.set(p.id, { title: p.title, kind: 'ŚLAD' });
for (const e of ECHOES) CARD_INFO.set(e.id, { title: e.title, kind: 'ECHO' });
for (const a of ARTIFACTS) CARD_INFO.set(a.id, { title: a.title, kind: 'DOWÓD' });
for (const t of TESTIMONIES) CARD_INFO.set(t.id, { title: t.title, kind: 'ZEZNANIE' });
for (const n of NPCS) CARD_INFO.set(n.id, { title: n.name, kind: 'OSOBA' });

/** Podpisy solnych widm na odbitkach (identyfikatory z Engine.GHOSTS_1947). */
const GHOST_TITLES: Record<string, string> = {
  widmo_dzwonnica: 'Widmo przy Dzwonnicy',
  widmo_spacerniak: 'Widmo na Spacerniaku',
  widmo_peron: 'Widmo na Peronie',
  widmo_kino_baltyk: 'Widmo przy Kinie „Bałtyk”',
  widmo_przystan: 'Widmo na Przystani',
  widmo_monolit: 'Widmo przy Monolicie',
};

function cardInfo(id: string): { title: string; kind: string } {
  const ghost = GHOST_TITLES[id];
  if (ghost) return { title: ghost, kind: 'WIDMO' };
  const known = CARD_INFO.get(id);
  if (known) return known;
  const words = id.replace(/^[a-z]{1,4}_/, '').replace(/[_-]+/g, ' ');
  return { title: words.charAt(0).toUpperCase() + words.slice(1), kind: 'AKTA' };
}

function esc(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatHour(hour: number): string {
  const total = Math.round((((hour % 24) + 24) % 24) * 60) % 1440;
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

const PHASE_SHORT: Record<GameSnapshot['timeOfDay']['phase'], string> = {
  dawn: 'Świt',
  day: 'Dzień',
  dusk: 'Zmierzch',
  night: 'Noc',
};

/** Filtr kliszy 1987: sepia, ziarno, winieta, pomniejszenie (zapis trafia do localStorage). */
function developFilm(dataUrl: string): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, PHOTO_MAX_WIDTH / (img.width || PHOTO_MAX_WIDTH));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return resolve(dataUrl);
      ctx.drawImage(img, 0, 0, w, h);
      const frame = ctx.getImageData(0, 0, w, h);
      const d = frame.data;
      for (let i = 0; i < d.length; i += 4) {
        const lum = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
        const v = (lum - 128) * 1.08 + 132 + (Math.random() - 0.5) * 30;
        d[i] = v * 1.07;
        d[i + 1] = v * 0.96;
        d[i + 2] = v * 0.77;
      }
      ctx.putImageData(frame, 0, 0);
      const vignette = ctx.createRadialGradient(w / 2, h / 2, h * 0.3, w / 2, h / 2, w * 0.68);
      vignette.addColorStop(0, 'rgba(20,14,8,0)');
      vignette.addColorStop(1, 'rgba(20,14,8,0.62)');
      ctx.fillStyle = vignette;
      ctx.fillRect(0, 0, w, h);
      resolve(canvas.toDataURL('image/jpeg', 0.72));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

const STYLES = `
.szx{--p:#e6dec8;--pd:#d5c9ac;--s:#2b2620;--a:#24354a;--m:#8f6f3e;--ml:#c9ab72;--r:#9c4e2e;--f:#6e8f63;
  --mono:'IBM Plex Mono','Courier New',monospace;--serif:'Cormorant Garamond',Georgia,serif;
  color:var(--s);font-family:var(--serif);line-height:1.35}
.szx *{box-sizing:border-box}
.szx [hidden]{display:none!important}
.szx button{font:600 12px var(--mono);letter-spacing:.04em;color:var(--s);background:var(--p);border:1px solid var(--m);
  border-radius:2px;padding:6px 10px;cursor:pointer;box-shadow:0 2px 0 rgba(43,38,32,.35)}
.szx button:hover:not(:disabled){background:#f1ead6}
.szx button:active:not(:disabled){transform:translateY(1px);box-shadow:none}
.szx button:disabled{opacity:.5;cursor:default}
.szx button:focus-visible,.szx input:focus-visible,.szx select:focus-visible,.szx textarea:focus-visible{outline:2px solid var(--a);outline-offset:2px}
.szx kbd{font:700 11px var(--mono);color:var(--a)}
.szx-corner{position:fixed;top:12px;right:12px;z-index:40;display:flex;flex-direction:column;align-items:flex-end;gap:8px;pointer-events:none}
.szx-bar{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:4px;max-width:min(430px,46vw);padding:5px;background:var(--p);
  border:1px solid var(--m);box-shadow:0 3px 10px rgba(10,8,6,.45);pointer-events:auto}
.szx-bar button{padding:3px 7px;font-size:11px;box-shadow:none}
.szx-clock{width:100%;text-align:right;font:600 11px var(--mono);color:var(--a);border-top:1px dashed var(--m);padding-top:3px}
.szx-map{--ms:clamp(210px,25vh,440px);width:calc(var(--ms) + 10px);height:calc(var(--ms) + 10px);padding:4px;background:var(--p);border:1px solid var(--m);
  box-shadow:0 3px 10px rgba(10,8,6,.45)}
.szx-map canvas{display:block;width:var(--ms);height:var(--ms)}
.szx-boss{position:fixed;top:100px;left:50%;transform:translateX(-50%);z-index:41;width:min(520px,60vw);text-align:center;pointer-events:none}
.szx-boss-name{display:inline-block;background:var(--p);border:1px solid var(--m);padding:2px 14px;font:700 13px var(--mono);letter-spacing:.14em;text-transform:uppercase}
.szx-boss-track{height:14px;margin-top:3px;background:#1c1712;border:2px solid var(--m);box-shadow:0 0 0 1px #3d2e1c,0 4px 10px rgba(10,8,6,.5)}
.szx-boss-fill{height:100%;background:repeating-linear-gradient(90deg,#9c4e2e 0 18px,#8a4126 18px 20px);transition:width .2s linear}
.szx-overlay{position:fixed;inset:0;z-index:1100;display:flex;align-items:center;justify-content:center;pointer-events:auto;background:rgba(14,11,8,.74)}
.szx-overlay.is-zenit{background:none}
.szx-sheet{position:relative;width:min(940px,94vw);max-height:92vh;overflow:auto;padding:20px 24px;background-color:var(--p);
  background-image:linear-gradient(rgba(36,53,74,.13) 1px,transparent 1px),linear-gradient(90deg,rgba(36,53,74,.13) 1px,transparent 1px);
  background-size:20px 20px;border:1px solid var(--m);box-shadow:0 18px 50px rgba(0,0,0,.6)}
.szx-head{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;border-bottom:2px solid var(--s);padding-bottom:8px;margin-bottom:14px}
.szx-head h2{margin:0;font-size:28px;line-height:1.1;color:var(--a)}
.szx-head p{margin:2px 0 0;font:12px var(--mono)}
.szx-head>div:last-child{display:flex;align-items:center;gap:14px;flex:none}
.szx-msg{min-height:18px;margin:10px 0 0;font:600 12px var(--mono);color:var(--r)}
/* Zenit */
.szx-finder{position:absolute;inset:0;overflow:hidden}
.szx-window{position:absolute;left:50%;top:46%;transform:translate(-50%,-50%);width:min(78vw,108vh);aspect-ratio:3/2;border-radius:14px;
  box-shadow:0 0 0 200vmax #070605,inset 0 0 60px rgba(0,0,0,.75);cursor:crosshair;
  background:radial-gradient(circle at center,transparent 55%,rgba(20,14,8,.35)),repeating-radial-gradient(circle at 37% 61%,rgba(230,222,200,.05) 0 1px,transparent 1px 3px)}
.szx-ring,.szx-ring::before,.szx-ring::after{position:absolute;border-radius:50%}
.szx-ring{left:50%;top:50%;width:132px;height:132px;margin:-66px 0 0 -66px;border:1px solid rgba(230,222,200,.55)}
.szx-ring::before{content:'';inset:42px;border:1px solid rgba(20,14,8,.8);
  background:repeating-conic-gradient(rgba(230,222,200,.22) 0 12deg,rgba(20,14,8,.22) 12deg 24deg)}
.szx-ring::after{content:'';left:42px;right:42px;top:64px;height:2px;border-radius:0;background:rgba(20,14,8,.75)}
.szx-meter{position:absolute;right:14px;top:18%;height:64%;width:20px;border-left:1px solid rgba(230,222,200,.6);font:700 13px var(--mono);color:var(--p);text-align:center}
.szx-meter span{position:absolute;left:4px}
.szx-needle{position:absolute;left:-7px;width:18px;height:2px;background:#d98a3a;transition:top .6s}
.szx-flash{position:absolute;inset:0;border-radius:14px;background:#fff8e6;opacity:0;pointer-events:none}
.szx-flash.go{animation:szx-flash .45s ease-out}
@keyframes szx-flash{0%{opacity:.95}100%{opacity:0}}
@media (prefers-reduced-motion:reduce){.szx-flash.go{animation:none}}
.szx-camfoot{position:absolute;left:0;right:0;bottom:2vh;display:flex;flex-wrap:wrap;gap:10px;justify-content:center;align-items:center;padding:0 12px}
.szx-film{font:700 12px var(--mono);letter-spacing:.12em;color:var(--ml)}
.szx-camnote{position:absolute;left:0;right:0;top:2vh;text-align:center;font:12px var(--mono);color:var(--p)}
.szx-album{position:absolute;right:0;top:0;bottom:0;width:min(340px,90vw);overflow:auto;padding:14px;background:#171310;border-left:3px solid var(--m);color:var(--p)}
.szx-album h3{margin:0 0 10px;font-size:22px}
@media (min-width:700px){.szx-camfoot:has(~ .szx-album),.szx-camnote:has(~ .szx-album){right:min(340px,90vw)}}
.szx-photo{margin:0 0 16px;padding:8px;background:var(--p);color:var(--s);transform:rotate(-1deg)}
.szx-photo:nth-child(even){transform:rotate(1.2deg)}
.szx-photo img{display:block;width:100%}
.szx-photo figcaption{font-size:15px;font-style:italic;margin-top:5px}
.szx-photo small{display:block;font:10px var(--mono);font-style:normal}
.szx-ghost{display:block;margin-top:4px;font:700 11px var(--mono);font-style:normal;color:var(--r)}
/* Tablica */
.szx-cork{position:relative;padding:22px;display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:34px 30px;
  background-color:#9a7148;background-image:radial-gradient(rgba(60,38,18,.45) 1px,transparent 1.6px),radial-gradient(rgba(230,200,150,.35) 1px,transparent 1.4px);
  background-size:9px 9px,13px 13px;border:9px solid #4b3320}
.szx-cork svg{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2;overflow:visible}
.szx .szx-card{position:relative;min-height:86px;padding:16px 10px 10px;text-align:left;font:600 16px/1.2 var(--serif);letter-spacing:0;
  background:var(--p);border:0;box-shadow:0 5px 9px rgba(20,10,0,.45);transform:rotate(-1.3deg)}
.szx .szx-card:nth-of-type(3n){transform:rotate(1.6deg)}
.szx .szx-card:nth-of-type(3n+1){transform:rotate(.5deg)}
.szx .szx-card small{display:block;font:700 9px var(--mono);letter-spacing:.14em;color:var(--a);margin-bottom:4px}
.szx .szx-card.is-sel{outline:3px solid var(--a);outline-offset:2px}
.szx .szx-card.is-locked{filter:grayscale(.65);opacity:.62}
.szx .szx-card-lock{display:block;margin-top:5px;font:600 8.5px/1.25 var(--mono);letter-spacing:.04em;color:var(--r)}
.szx-card i{position:absolute;top:4px;left:50%;width:10px;height:10px;margin-left:-5px;border-radius:50%;background:var(--m);box-shadow:1px 2px 2px rgba(0,0,0,.5)}
.szx-notes{display:grid;gap:8px;margin-top:12px}
.szx-note{padding:9px 12px;background:#f0e9d6;border-left:4px solid #a3362a;font-size:16px}
.szx-note b{display:block;font:700 12px var(--mono);color:var(--a)}
/* Sklep */
.szx-salt{font:700 15px var(--mono);white-space:nowrap}
.szx-goods{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:14px}
.szx-good{display:flex;flex-direction:column;gap:6px;padding:12px 14px;background:rgba(240,233,214,.92);border:1px solid var(--m)}
.szx-good h3{margin:0;font-size:21px}
.szx-good p{margin:0;font-size:15px}
.szx-good footer{display:flex;justify-content:space-between;align-items:center;margin-top:auto;font:600 12px var(--mono)}
.szx-stamp{padding:3px 9px;border:2px solid var(--r);color:var(--r);font:700 12px var(--mono);letter-spacing:.16em;transform:rotate(-6deg)}
/* Ustawienia */
.szx-row{display:grid;grid-template-columns:minmax(150px,1fr) 2fr 56px;gap:12px;align-items:center;padding:8px 0;border-bottom:1px dashed var(--m);font:600 13px var(--mono)}
.szx-row input[type=range]{width:100%;accent-color:var(--m)}
.szx-row input[type=checkbox]{width:20px;height:20px;accent-color:var(--f)}
.szx-row select{font:600 13px var(--mono);background:var(--p);border:1px solid var(--m);padding:4px}
.szx-row output{font:700 12px var(--mono);text-align:right;white-space:nowrap}
.szx-group{margin:14px 0 4px;padding:10px 14px 4px;background:rgba(240,233,214,.55);border:1px solid var(--m);border-top:3px solid var(--m)}
.szx-group:first-of-type{margin-top:0}
.szx-group h3{margin:0 0 4px;font:700 13px var(--mono);letter-spacing:.14em;text-transform:uppercase;color:var(--a)}
.szx-hdr-status{margin:8px 0 0;font:600 13px/1.4 var(--mono);color:var(--a)}
.szx-actions--hdr{margin:8px 0 10px}
.szx-group-note{margin:0 0 6px;font:11px var(--mono);color:rgba(43,38,32,.72)}
.szx-presets{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:8px 0 6px}
.szx-presets .szx-preset:first-child{grid-column:1/-1;border-width:2px}
.szx .szx-preset{display:flex;flex-direction:column;gap:3px;text-align:left;padding:9px 11px;background:#f4eedd;border:1px solid var(--m);color:var(--i);letter-spacing:0;text-transform:none}
.szx .szx-preset strong{font:700 12px var(--mono);letter-spacing:.08em;text-transform:uppercase;color:var(--a)}
.szx .szx-preset small{font:13px/1.35 var(--mono);color:rgba(43,38,32,.78)}
.szx .szx-preset.is-active{background:var(--a);border-color:var(--a);color:#f4eedd;box-shadow:0 0 0 2px var(--m)}
.szx .szx-preset.is-active strong,.szx .szx-preset.is-active small{color:#f4eedd}
.szx-group .szx-row:last-child{border-bottom:0}
.szx-sheet{overscroll-behavior:contain}
.szx-actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:14px}
.szx textarea{width:100%;height:90px;margin-top:10px;font:11px var(--mono);background:#f4eedd;border:1px solid var(--m);padding:6px}
@media (max-width:640px){.szx-presets{grid-template-columns:1fr}.szx-bar{max-width:62vw}.szx-map{display:none}.szx-row{grid-template-columns:1fr 1fr 44px}}
`;

export class ExtrasController {
  private readonly callbacks: ExtrasCallbacks;
  private readonly root: HTMLDivElement;
  private readonly corner: HTMLDivElement;
  private readonly exploBtn: HTMLButtonElement;
  private readonly clockEl: HTMLDivElement;
  private readonly mapWrap: HTMLDivElement;
  private readonly mapCanvas: HTMLCanvasElement;
  private readonly bossEl: HTMLDivElement;
  private readonly bossNameEl: HTMLSpanElement;
  private readonly bossFillEl: HTMLDivElement;
  private readonly overlay: HTMLDivElement;
  private readonly observer: MutationObserver | null = null;

  private snapshot: GameSnapshot | null = null;
  private panel: Panel | null = null;
  private signature = '';
  private lastMapDraw = 0;
  private lastPlayTime = 0;

  private albumOpen = false;
  private shooting = false;
  private pendingPhotos: PhotoEntry[] = [];
  private selectedCard: string | null = null;
  private optimisticLinks = new Set<string>();
  private optimisticGear = new Set<ShopItemId>();
  private message = '';
  private shopTab: 'supplies' | 'salt' | 'garage' = 'supplies';
  private settingsDraft: GameSettings = { ...DEFAULT_SETTINGS };

  constructor(callbacks: ExtrasCallbacks = {}) {
    this.callbacks = callbacks;
    if (!document.getElementById(STYLE_ID)) {
      const style = document.createElement('style');
      style.id = STYLE_ID;
      style.textContent = STYLES;
      document.head.appendChild(style);
    }

    this.root = document.createElement('div');
    this.root.className = 'szx';
    this.root.innerHTML = `
      <div class="szx-corner" hidden>
        <nav class="szx-bar" aria-label="Skróty polowe">
          <button type="button" data-act="open-exploration" hidden><kbd>[I]</kbd> Eksploracja</button>
          <button type="button" data-act="open-zenit"><kbd>[X]</kbd> Zenit</button>
          <button type="button" data-act="open-radmor"><kbd>[N]</kbd> Radmor</button>
          <button type="button" data-act="open-board"><kbd>[B]</kbd> Tablica</button>
          <button type="button" data-act="open-shop"><kbd>[U]</kbd> Handel</button>
          <button type="button" data-act="time"><kbd>[T]</kbd> Pora</button>
          <button type="button" data-act="open-settings"><kbd>[O]</kbd> Opcje</button>
          <div class="szx-clock"></div>
        </nav>
        <div class="szx-map" hidden><canvas aria-label="Minimapa"></canvas></div>
      </div>
      <div class="szx-boss" hidden>
        <span class="szx-boss-name"></span>
        <div class="szx-boss-track"><div class="szx-boss-fill"></div></div>
      </div>
      <div class="szx-overlay" role="dialog" aria-modal="true" hidden></div>`;
    document.body.appendChild(this.root);

    const q = <T extends Element>(sel: string): T => this.root.querySelector(sel) as T;
    this.corner = q('.szx-corner');
    this.exploBtn = q('[data-act="open-exploration"]');
    this.clockEl = q('.szx-clock');
    this.mapWrap = q('.szx-map');
    this.mapCanvas = q('.szx-map canvas');
    this.bossEl = q('.szx-boss');
    this.bossNameEl = q('.szx-boss-name');
    this.bossFillEl = q('.szx-boss-fill');
    this.overlay = q('.szx-overlay');

    this.root.addEventListener('click', this.onClick);
    this.root.addEventListener('input', this.onInput);
    this.root.addEventListener('change', this.onChange);
    window.addEventListener('keydown', this.onKeyDown, true);
    window.addEventListener('resize', this.drawThreads);
    document.addEventListener('fullscreenchange', this.onFullscreenChange);

    // HUD główny (#ui-root) otwiera tytuł/kodeks/dialog — wtedy ustępujemy miejsca.
    const uiRoot = document.getElementById('ui-root');
    if (uiRoot) {
      this.observer = new MutationObserver(() => {
        if (this.panel && !this.isGameClear()) this.closeAll();
        this.syncHudVisibility();
      });
      this.observer.observe(uiRoot, {
        attributes: true,
        attributeFilter: ['data-screen', 'data-overlay', 'data-photo'],
      });
    }
  }

  // ── API ──────────────────────────────────────────────────────────────────

  update(snapshot: GameSnapshot): void {
    this.snapshot = snapshot;
    if (snapshot.playTimeSec < this.lastPlayTime) this.pendingPhotos = [];
    this.lastPlayTime = snapshot.playTimeSec;
    this.optimisticLinks.clear();
    this.optimisticGear.clear();

    this.syncHudVisibility();
    this.updateHud(snapshot);
    if (this.panel === 'settings') this.refreshHdrStatus();

    if (this.panel) {
      const next = this.computeSignature();
      if (next !== this.signature) this.render();
      else if (this.panel === 'zenit') this.updateMeter();
    }
  }

  openZenit(): void {
    this.albumOpen = false;
    this.open('zenit');
  }

  openBoard(): void {
    this.selectedCard = null;
    this.open('board');
  }

  openShop(tab: 'supplies' | 'salt' | 'garage' = 'supplies'): void {
    this.shopTab = tab;
    this.open('shop');
  }

  openGarage(): void {
    this.openShop('garage');
  }

  openSettings(): void {
    this.settingsDraft = { ...DEFAULT_SETTINGS, ...gameStore.getSnapshot().settings };
    this.open('settings');
  }

  closeAll(): void {
    if (!this.panel) return;
    this.panel = null;
    this.message = '';
    this.overlay.hidden = true;
    this.overlay.innerHTML = '';
    this.syncHudVisibility();
    this.callbacks.onOverlayChange?.(false);
  }

  isOpen(): boolean {
    return this.panel !== null;
  }

  dispose(): void {
    this.closeAll();
    this.observer?.disconnect();
    window.removeEventListener('keydown', this.onKeyDown, true);
    window.removeEventListener('resize', this.drawThreads);
    document.removeEventListener('fullscreenchange', this.onFullscreenChange);
    this.root.remove();
    document.getElementById(STYLE_ID)?.remove();
  }

  // ── Stan i HUD ───────────────────────────────────────────────────────────

  private isGameClear(): boolean {
    if (document.querySelector('.sz-mg-backdrop')) return false;
    if (document.querySelector('.radmor-overlay:not([hidden])')) return false;
    if (document.querySelector('.prl-overlay:not([hidden])')) return false;
    const ds = document.getElementById('ui-root')?.dataset;
    if (!ds) return true;
    return (ds.screen ?? 'game') === 'game' && (ds.overlay ?? 'none') === 'none';
  }

  private syncHudVisibility(): void {
    const photoMode = document.getElementById('ui-root')?.dataset.photo === 'on';
    const visible = !!this.snapshot && !this.panel && !photoMode && this.isGameClear();
    this.corner.hidden = !visible;
    const boss = this.snapshot?.combat.activeBossName;
    this.bossEl.hidden = !visible || !boss;
  }

  private updateHud(s: GameSnapshot): void {
    this.exploBtn.hidden = !s.exploration;
    if (s.timeOfDay) {
      const text = `${formatHour(s.timeOfDay.hour)} · ${PHASE_SHORT[s.timeOfDay.phase]}`;
      if (this.clockEl.textContent !== text) {
        this.clockEl.textContent = text;
        this.clockEl.title = DAY_PHASE_LABELS[s.timeOfDay.phase];
      }
    }

    const boss = s.combat.activeBossName;
    if (boss) {
      if (this.bossNameEl.textContent !== boss) this.bossNameEl.textContent = boss;
      const ratio = Math.min(1, Math.max(0, s.combat.activeBossHpRatio ?? 1));
      this.bossFillEl.style.width = `${(ratio * 100).toFixed(1)}%`;
    }

    const showMap = !!s.settings?.showMinimap;
    this.mapWrap.hidden = !showMap;
    const now = performance.now();
    if (showMap && !this.corner.hidden && now - this.lastMapDraw > 48) {
      this.lastMapDraw = now;
      if (s.currentInterior) this.drawInteriorMinimap(s);
      else this.drawMinimap(s);
    }
  }

  private drawInteriorMinimap(s: GameSnapshot): void {
    const def = s.currentInterior ? INTERIORS[s.currentInterior] : undefined;
    if (!def) {
      this.drawMinimap(s);
      return;
    }
    const size = MINIMAP_SIZE;
    const backing = Math.round(minimapCssSize() * Math.min(2, window.devicePixelRatio || 1));
    if (this.mapCanvas.width !== backing || this.mapCanvas.height !== backing) {
      this.mapCanvas.width = backing;
      this.mapCanvas.height = backing;
    }
    const dpr = backing / size;
    const ctx = this.mapCanvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = '#e6dec8';
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = 'rgba(36,53,74,0.16)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 10; i < size; i += 15) {
      ctx.moveTo(i + 0.5, 0);
      ctx.lineTo(i + 0.5, size);
      ctx.moveTo(0, i + 0.5);
      ctx.lineTo(size, i + 0.5);
    }
    ctx.stroke();

    const lab = INTERIOR_LABYRINTHS[def.id];
    if (def.id === 'kopalnia_s47') {
      const viewRadius = 320;
      const scale = (size / 2 - 8) / viewRadius;
      const cx = size / 2;
      const cy = size / 2 + 2;
      const mx = (x: number): number => cx + (x - s.playerX) * scale;
      const mz = (z: number): number => cy + (z - s.playerZ) * scale;

      ctx.fillStyle = '#14171d';
      ctx.fillRect(0, 0, size, size);
      ctx.strokeStyle = 'rgba(210,175,110,0.12)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let i = 15; i < size; i += 20) {
        ctx.moveTo(i + 0.5, 0);
        ctx.lineTo(i + 0.5, size);
        ctx.moveTo(0, i + 0.5);
        ctx.lineTo(size, i + 0.5);
      }
      ctx.stroke();

      // Tory 26 km (widok radarowy wokół gracza)
      const nodeById = new Map(MINE_RAIL_NODES.map((n) => [n.id, n]));
      ctx.strokeStyle = '#c89b4b';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (const e of MINE_RAIL_EDGES) {
        const a = nodeById.get(e.from);
        const b = nodeById.get(e.to);
        if (!a || !b) continue;
        if (
          Math.min(Math.abs(a.x - s.playerX), Math.abs(b.x - s.playerX)) > viewRadius * 1.4 &&
          Math.min(Math.abs(a.z - s.playerZ), Math.abs(b.z - s.playerZ)) > viewRadius * 1.4
        ) continue;
        ctx.moveTo(mx(a.x), mz(a.z));
        ctx.lineTo(mx(b.x), mz(b.z));
      }
      ctx.stroke();

      // Komory kopalni
      for (const ch of MINE_CHAMBERS) {
        const x = mx(ch.x);
        const z = mz(ch.z);
        if (x < -30 || x > size + 30 || z < -30 || z > size + 30) continue;
        const rw = Math.max(5, ch.w * scale);
        const rd = Math.max(5, ch.d * scale);
        ctx.fillStyle = 'rgba(235, 198, 125, 0.28)';
        ctx.strokeStyle = '#f2cf83';
        ctx.lineWidth = 1.2;
        ctx.fillRect(x - rw / 2, z - rd / 2, rw, rd);
        ctx.strokeRect(x - rw / 2, z - rd / 2, rw, rd);
      }

      // Gracz na środku
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(0);
      ctx.fillStyle = '#ff6b4a';
      ctx.beginPath();
      ctx.moveTo(0, -6);
      ctx.lineTo(4.5, 5);
      ctx.lineTo(0, 2.5);
      ctx.lineTo(-4.5, 5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      const depthLabel = s.minecart?.boarded
        ? `WAGONIK · ${Math.round(Math.abs(s.minecart.speed) * 3.6)} km/h`
        : 'KOPALNIA S-47 (RADAR)';
      ctx.fillStyle = 'rgba(20, 23, 29, 0.85)';
      ctx.fillRect(0, 0, size, 16);
      ctx.fillStyle = '#f2d99b';
      ctx.font = 'bold 8.5px "IBM Plex Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(depthLabel, size / 2, 11);
      return;
    }
    const pad = 20;
    const scale = lab
      ? 1.55
      : Math.min((size - pad * 2) / def.width, (size - pad * 2) / def.depth);
    const cx = size / 2;
    const cy = size / 2 + 2;
    const px = lab ? (x: number): number => cx + (x - s.playerX) * scale : (x: number): number => cx + x * scale;
    const pz = lab ? (z: number): number => cy + (z - s.playerZ) * scale : (z: number): number => cy + z * scale;
    const rw = def.width * scale;
    const rd = def.depth * scale;
    const left = px(-def.width / 2);
    const top = pz(-def.depth / 2);

    // Podłoga i obrys ścian (w tym korytarze labiryntu)
    ctx.fillStyle = '#efe8d5';
    ctx.strokeStyle = '#24354a';
    ctx.lineWidth = 3;
    if (def.theme === 'lighthouse') {
      const r = Math.min(rw, rd) / 2;
      ctx.beginPath();
      ctx.arc(px(0), pz(0), r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.fillRect(left, top, rw, rd);
      ctx.strokeRect(left, top, rw, rd);
    }
    if (lab) {
      ctx.fillStyle = '#24354a';
      for (const seg of lab.segments) {
        const sx0 = Math.min(seg.x0, seg.x1) - seg.width / 2;
        const sz0 = Math.min(seg.z0, seg.z1) - seg.width / 2;
        const sw = Math.abs(seg.x1 - seg.x0) + seg.width;
        const sd = Math.abs(seg.z1 - seg.z0) + seg.width;
        ctx.fillRect(px(sx0) - 1.5, pz(sz0) - 1.5, sw * scale + 3, sd * scale + 3);
      }
      for (const ch of lab.chambers) {
        ctx.fillRect(px(ch.x - ch.w / 2) - 2, pz(ch.z - ch.d / 2) - 2, ch.w * scale + 4, ch.d * scale + 4);
      }
      ctx.fillStyle = '#efe8d5';
      for (const seg of lab.segments) {
        const sx0 = Math.min(seg.x0, seg.x1) - seg.width / 2;
        const sz0 = Math.min(seg.z0, seg.z1) - seg.width / 2;
        const sw = Math.abs(seg.x1 - seg.x0) + seg.width;
        const sd = Math.abs(seg.z1 - seg.z0) + seg.width;
        ctx.fillRect(px(sx0), pz(sz0), sw * scale, sd * scale);
      }
      for (const ch of lab.chambers) {
        ctx.fillRect(px(ch.x - ch.w / 2), pz(ch.z - ch.d / 2), ch.w * scale, ch.d * scale);
      }
      const pw = Math.max(6, lab.portalWidth * scale);
      ctx.fillRect(px(lab.portalX) - pw / 2, pz(lab.portalZ) - 3, pw, 6);
    }

    // Zielony znacznik WYJŚCIE
    const ex = px(def.exitX);
    const ez = pz(def.exitZ);
    ctx.fillStyle = '#3e7c4d';
    ctx.fillRect(ex - 9, top + rd - 2.5, 18, 5);
    ctx.font = "700 7px 'IBM Plex Mono', monospace";
    ctx.textAlign = 'center';
    ctx.fillStyle = '#1e4a2a';
    ctx.fillText('WYJŚCIE', ex, Math.min(size - 4, top + rd + 10));

    // Nazwa pokoju
    ctx.fillStyle = '#24354a';
    ctx.font = "700 8px 'IBM Plex Mono', monospace";
    ctx.fillText(def.name.slice(0, 18), cx, 11);

    // Nieodkryte artefakty (bursztynowy romb)
    for (const a of ARTIFACTS) {
      if (a.interiorId !== def.id || s.collectedArtifacts.includes(a.id)) continue;
      ctx.save();
      ctx.translate(px(a.x), pz(a.z));
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = '#c2842d';
      ctx.fillRect(-3, -3, 6, 6);
      ctx.restore();
    }

    // Nieodkryte echa (zielone kółko)
    for (const e of ECHOES) {
      if (e.interiorId !== def.id || s.heardEchoes.includes(e.id)) continue;
      ctx.strokeStyle = '#6e8f63';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(px(e.x), pz(e.z), 3.2, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Nierozwiązane minigry (złota kropka)
    for (const m of MINIGAMES) {
      if (m.interiorId !== def.id || s.progression.solvedMinigames.includes(m.id)) continue;
      ctx.fillStyle = '#8f6f3e';
      ctx.strokeStyle = '#2b2620';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(px(m.x), pz(m.z), 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // NPC (brązowe kółka)
    for (const n of NPCS) {
      if (n.interiorId !== def.id) continue;
      ctx.fillStyle = '#7a4f2b';
      ctx.strokeStyle = '#e6dec8';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(px(n.x), pz(n.z), 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Żywa strzałka gracza z kierunkiem patrzenia
    ctx.save();
    ctx.translate(px(s.playerX), pz(s.playerZ));
    ctx.rotate(Math.PI - gameStore.getPlayerHeading());
    ctx.fillStyle = '#b83624';
    ctx.strokeStyle = '#2b2620';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.lineTo(4, 5);
    ctx.lineTo(0, 2.5);
    ctx.lineTo(-4, 5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  private drawMinimap(s: GameSnapshot): void {
    const size = MINIMAP_SIZE;
    const backing = Math.round(minimapCssSize() * Math.min(2, window.devicePixelRatio || 1));
    if (this.mapCanvas.width !== backing || this.mapCanvas.height !== backing) {
      this.mapCanvas.width = backing;
      this.mapCanvas.height = backing;
    }
    const dpr = backing / size;
    const ctx = this.mapCanvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const half = size / 2;
    const k = half / MINIMAP_RANGE;
    const px = (x: number): number => half + (x - s.playerX) * k;
    const pz = (z: number): number => half + (z - s.playerZ) * k;

    // ortofotomapa; poza granicą doliny zostaje ciemne tło
    ctx.fillStyle = '#1c261c';
    ctx.fillRect(0, 0, size, size);
    const worldPx = WORLD_HALF_SIZE * 2 * k;
    // województwo pod spodem, a ortofotomapa doliny przechodzi w nie miękkim, nieregularnym brzegiem
    if (Math.max(Math.abs(s.playerX), Math.abs(s.playerZ)) + MINIMAP_RANGE > 780) {
      drawProvince(ctx, px, pz, k, [s.playerX - MINIMAP_RANGE, s.playerZ - MINIMAP_RANGE, s.playerX + MINIMAP_RANGE, s.playerZ + MINIMAP_RANGE]);
    }
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(
      getSatelliteMap(s.waterLevel, MINIMAP_SATELLITE_SIZE),
      px(-WORLD_HALF_SIZE),
      pz(-WORLD_HALF_SIZE),
      worldPx,
      worldPx,
    );
    ctx.imageSmoothingQuality = 'high';
    drawSatelliteTiles(
      ctx,
      'near',
      s.waterLevel,
      px,
      pz,
      k,
      [s.playerX - MINIMAP_RANGE - 25, s.playerZ - MINIMAP_RANGE - 25, s.playerX + MINIMAP_RANGE + 25, s.playerZ + MINIMAP_RANGE + 25],
      [s.playerX, s.playerZ],
      3,
    );

    // Otwarty świat poza doliną: teren, ulice Solnogrodu, obwodnica, A-47, serpentyny
    {
      // Szczyt Góry Solnej 1015 m
      ctx.fillStyle = '#f2e8cf';
      ctx.beginPath();
      ctx.arc(px(MOUNTAIN_SUMMIT.x), pz(MOUNTAIN_SUMMIT.z), 4, 0, Math.PI * 2);
      ctx.fill();
      // Punkty usługowe Solnogrodu (CPN, Sklepy, Warsztat, Kantor, Gospodarstwo)
      for (const sp of CAPITAL_SERVICE_SPOTS) {
        const sx = px(sp.x);
        const sz = pz(sp.z);
        if (sx < -6 || sx > size + 6 || sz < -6 || sz > size + 6) continue;
        ctx.fillStyle =
          sp.kind === 'cpn' ? '#e59a3a'
            : sp.kind === 'farm_hq' ? '#79b851'
              : sp.kind === 'salt_exchange' ? '#d8e6f2'
                : sp.kind === 'garage_find' ? '#e05848'
                  : '#f2cf7e';
        ctx.fillRect(sx - 2.5, sz - 2.5, 5, 5);
      }
    }

    // napis z jasną obwódką, czytelny na zdjęciu
    const label = (text: string, x: number, y: number): void => {
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(230,222,200,0.92)';
      ctx.lineWidth = 3;
      ctx.strokeText(text, x, y);
      ctx.fillStyle = '#2b2620';
      ctx.fillText(text, x, y);
    };

    ctx.font = "600 9px 'IBM Plex Mono', monospace";
    ctx.textAlign = 'center';
    for (const r of Object.values(REGIONS)) {
      if (Math.hypot(r.center.x - s.playerX, r.center.z - s.playerZ) > r.radius + MINIMAP_RANGE * 1.5) continue;
      const x = px(r.center.x);
      const y = pz(r.center.z) - 4;
      if (x < 0 || x > size || y < 0 || y > size) continue;
      // pełna nazwa, w razie potrzeby w dwóch wierszach i dosunięta od krawędzi mapy
      const lines: string[] = [];
      for (const word of r.name.split(' ')) {
        const last = lines[lines.length - 1];
        if (last !== undefined && last.length + word.length < 18) lines[lines.length - 1] = `${last} ${word}`;
        else lines.push(word);
      }
      const half = Math.max(...lines.map((t) => ctx.measureText(t).width)) / 2 + 3;
      const cx = Math.min(size - half, Math.max(half, x));
      let top = Math.min(size - 4 - (lines.length - 1) * 10, Math.max(22, y));
      // nazwa nie może zasłaniać strzałki gracza na środku
      if (Math.abs(cx - size / 2) < half + 8 && Math.abs(top - size / 2) < 20) top = size / 2 - 24;
      lines.forEach((t, i) => label(t, cx, top + i * 10));
    }

    // wejścia do budynków (kwadrat) i metra („M”)
    ctx.textBaseline = 'middle';
    for (const def of Object.values(INTERIORS)) {
      if (!s.exploration && def.accessibleAtWater < s.waterLevel) continue;
      const x = px(def.exteriorX);
      const y = pz(def.exteriorZ);
      if (x < 0 || x > size || y < 0 || y > size) continue;
      const metro = def.theme === 'underground_city';
      const half2 = metro ? 6 : 3;
      ctx.fillStyle = metro ? '#b83624' : '#e6dec8';
      ctx.strokeStyle = '#2b2620';
      ctx.lineWidth = 1;
      ctx.fillRect(x - half2, y - half2, half2 * 2, half2 * 2);
      ctx.strokeRect(x - half2, y - half2, half2 * 2, half2 * 2);
      if (metro) {
        ctx.fillStyle = '#f4ecd6';
        ctx.fillText('M', x, y + 0.5);
      }
    }
    ctx.textBaseline = 'alphabetic';

    // przystanki PKS
    for (const stop of FAST_TRAVEL_STOPS) {
      if (!s.exploration && stop.accessibleAtWater < s.waterLevel) continue;
      ctx.fillStyle = '#e6dec8';
      ctx.strokeStyle = '#9c4e2e';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(px(stop.x), pz(stop.z), 3.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    const dot = (x: number, z: number, color: string): void => {
      ctx.fillStyle = color;
      ctx.strokeStyle = '#e6dec8';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(px(x), pz(z), 2.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    };
    for (const a of ARTIFACTS) {
      if (a.interiorId || a.hiddenUntilSonar || (!s.exploration && a.accessibleAtWater < s.waterLevel)) continue;
      if (!s.collectedArtifacts.includes(a.id)) dot(a.x, a.z, '#9c4e2e');
    }
    for (const e of ECHOES) {
      if (e.interiorId || (!s.exploration && e.accessibleAtWater < s.waterLevel)) continue;
      if (!s.heardEchoes.includes(e.id)) dot(e.x, e.z, '#6e8f63');
    }
    if (s.activeTarget) {
      ctx.strokeStyle = '#f4ecd6';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(px(s.activeTarget.x) - 4, pz(s.activeTarget.z) - 4, 8, 8);
    }

    if (s.boat && !s.boat.boarded) {
      ctx.save();
      // łódź poza zasięgiem przypinamy do krawędzi arkusza
      const clamp = (v: number): number => Math.min(size - 7, Math.max(7, v));
      ctx.translate(clamp(px(s.boat.x)), clamp(pz(s.boat.z)));
      ctx.rotate(-s.boat.yaw);
      ctx.fillStyle = '#9c4e2e';
      ctx.strokeStyle = '#e6dec8';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(0, 0, 2.8, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // cel kursu TAXI (przy krawędzi, gdy poza zasięgiem minimapy)
    const fare = s.taxi?.activeFare;
    if (fare) {
      const ox = (fare.destX - s.playerX) * k;
      const oz = (fare.destZ - s.playerZ) * k;
      const fit = Math.min(1, (half - 8) / Math.max(1, Math.hypot(ox, oz)));
      ctx.save();
      ctx.fillStyle = '#f2bd1f';
      ctx.strokeStyle = '#141311';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(half + ox * fit, half + oz * fit, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // gracz: kierunek = (sin h, cos h) w płaszczyźnie XZ, północ (−Z) u góry
    ctx.save();
    ctx.translate(half, half);
    ctx.rotate(Math.PI - gameStore.getPlayerHeading());
    ctx.fillStyle = '#b83624';
    ctx.strokeStyle = '#f4ecd6';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(5, 6);
    ctx.lineTo(0, 3);
    ctx.lineTo(-5, 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.font = "700 9px 'IBM Plex Mono', monospace";
    label('N', half, 10);
  }

  // ── Nakładki ─────────────────────────────────────────────────────────────

  private open(panel: Panel): void {
    const wasOpen = this.panel !== null;
    this.panel = panel;
    this.message = '';
    this.overlay.hidden = false;
    this.syncHudVisibility();
    this.render();
    if (!wasOpen) this.callbacks.onOverlayChange?.(true);
    this.overlay.querySelector<HTMLElement>('[data-autofocus]')?.focus({ preventScroll: true });
  }

  private photos(): PhotoEntry[] {
    const saved = this.snapshot?.progression.photos ?? [];
    const ids = new Set(saved.map((p) => p.id));
    return [...saved, ...this.pendingPhotos.filter((p) => !ids.has(p.id))];
  }

  private solvedLinks(): Set<string> {
    return new Set([...(this.snapshot?.progression.solvedBoardLinks ?? []), ...this.optimisticLinks]);
  }

  /** Czy gracz zdobył źródło połączenia (zeznanie, artefakt lub echo). */
  private hasLinkSource(id: string, s: GameSnapshot | null = this.snapshot): boolean {
    if (!s || !id) return false;
    if (s.solvedTestimonies.includes(id)) return true;
    if (s.collectedArtifacts.includes(id) || s.heardEchoes.includes(id)) return true;
    const art = ARTIFACTS.find((a) => a.id === id || a.clueTag === id);
    if (art && s.collectedArtifacts.includes(art.id)) return true;
    const echo = ECHOES.find((e) => e.id === id || e.clueTag === id);
    if (echo && s.heardEchoes.includes(echo.id)) return true;
    return false;
  }

  private ownedGear(): Set<ShopItemId> {
    return new Set([...(this.snapshot?.progression.ownedGear ?? []), ...this.optimisticGear]);
  }

  /** Tylko to, co wpływa na treść otwartego panelu (ustawienia nie przerysowują się w locie). */
  private computeSignature(): string {
    switch (this.panel) {
      case 'zenit':
        return this.photos().map((p) => p.id).join();
      case 'board':
        return [
          ...[...this.solvedLinks()].join(),
          this.snapshot?.solvedTestimonies.join(',') ?? '',
          this.snapshot?.collectedArtifacts.join(',') ?? '',
          this.snapshot?.heardEchoes.join(',') ?? '',
        ].join('|');
      case 'shop':
      {
        const p = this.snapshot?.progression;
        return `${this.snapshot?.exploration ? 1 : 0}|${this.shopTab}|${p?.saltDust ?? 0}|${[...this.ownedGear()].join()}|${p?.cashZloty ?? 0}|${p?.ownedSupplies.join() ?? ''}|${p?.heals ?? 0}|${p?.ammo ?? 0}|${p?.activeVehicle ?? 'maluch'}|${(p?.ownedVehicles ?? []).join()}|${p?.ownsSafehouse ? 1 : 0}|${JSON.stringify(p?.rallyRecords ?? {})}`;
      }
      default:
        return this.panel ?? '';
    }
  }

  private render(): void {
    if (!this.panel) return;
    this.signature = this.computeSignature();
    const scroll = this.overlay.querySelector('.szx-sheet, .szx-album')?.scrollTop ?? 0;
    this.overlay.classList.toggle('is-zenit', this.panel === 'zenit');
    const views: Record<Panel, () => string> = {
      zenit: () => this.viewZenit(),
      board: () => this.viewBoard(),
      shop: () => this.viewShop(),
      settings: () => this.viewSettings(),
    };
    this.overlay.innerHTML = views[this.panel]();
    const scroller = this.overlay.querySelector('.szx-sheet, .szx-album');
    if (scroller) scroller.scrollTop = scroll;
    if (this.panel === 'zenit') this.updateMeter();
    if (this.panel === 'board') this.drawThreads();
  }

  private sheet(title: string, sub: string, body: string, side = ''): string {
    return `<div class="szx-sheet">
      <header class="szx-head">
        <div><h2>${title}</h2><p>${sub}</p></div>
        <div>${side} <button type="button" data-act="close" data-autofocus><kbd>Esc</kbd> Zamknij</button></div>
      </header>
      ${body}
      <p class="szx-msg" aria-live="polite">${esc(this.message)}</p>
    </div>`;
  }

  private setMessage(text: string): void {
    this.message = text;
    const el = this.overlay.querySelector('.szx-msg, .szx-camnote');
    if (el) el.textContent = text;
  }

  // ── Zenit-E ──────────────────────────────────────────────────────────────

  private viewZenit(): string {
    const photos = this.photos();
    const left = Math.max(0, FILM_FRAMES - photos.length);
    const album = !this.albumOpen
      ? ''
      : `<aside class="szx-album" aria-label="Album zdjęć">
          <h3>Album 1987</h3>
          ${
            photos.length === 0
              ? '<p>Czarny karton czeka. Żadnej odbitki.</p>'
              : [...photos]
                  .reverse()
                  .map(
                    (p) => `<figure class="szx-photo">
                      <img src="${esc(p.dataUrl)}" alt="${esc(p.caption)}">
                      <figcaption>${esc(p.caption)}<small>${esc(p.timestamp)}</small>
                      ${p.revealedGhostId ? `<span class="szx-ghost">SOLNE WIDMO · 1947 — ${esc(cardInfo(p.revealedGhostId).title)}</span>` : ''}
                      </figcaption>
                    </figure>`,
                  )
                  .join('')
          }
        </aside>`;

    return `<div class="szx-finder">
      <div class="szx-window" data-act="shoot" aria-label="Matówka wizjera">
        <div class="szx-ring"></div>
        <div class="szx-meter" aria-hidden="true"><span style="top:-8px">+</span><span style="bottom:-8px">−</span><div class="szx-needle"></div></div>
        <div class="szx-flash"></div>
      </div>
      <div class="szx-camnote" aria-live="polite">${esc(this.message)}</div>
      <div class="szx-camfoot">
        <span class="szx-film">ZENIT-E · KLISZA ORWO NP20 · ${FILM_FRAMES} · ZOSTAŁO ${left}</span>
        <button type="button" data-act="shoot" data-autofocus ${left === 0 ? 'disabled' : ''}>${IS_MOBILE ? 'Zrób zdjęcie' : '[SPACJA / KLIK] Zrób zdjęcie'}</button>
        <button type="button" data-act="album">Album (${photos.length})</button>
        <button type="button" data-act="close"><kbd>Esc</kbd> Opuść aparat</button>
      </div>
      ${album}
    </div>`;
  }

  private updateMeter(): void {
    const needle = this.overlay.querySelector<HTMLElement>('.szx-needle');
    if (!needle) return;
    const hour = this.snapshot?.timeOfDay?.hour ?? 16.5;
    // najjaśniej w południe; wskazówka u góry = dużo światła
    const light = Math.max(0.08, Math.min(0.92, 0.5 + 0.42 * Math.cos(((hour - 12.5) / 12) * Math.PI)));
    needle.style.top = `${((1 - light) * 100).toFixed(1)}%`;
  }

  private shoot(): void {
    const s = this.snapshot;
    if (this.panel !== 'zenit' || this.shooting || !s) return;
    if (this.photos().length >= FILM_FRAMES) {
      this.setMessage('Klisza się skończyła.');
      return;
    }
    const shot = this.callbacks.onTakePhoto?.() ?? null;
    if (!shot) {
      this.setMessage('Migawka się zacięła — zdjęcie nie wyszło.');
      return;
    }
    this.shooting = true;
    const flash = this.overlay.querySelector<HTMLElement>('.szx-flash');
    if (flash) {
      flash.classList.remove('go');
      void flash.offsetWidth;
      flash.classList.add('go');
    }
    const region = s.currentRegion;
    const clock = s.timeOfDay ? formatHour(s.timeOfDay.hour) : '16:30';
    void developFilm(shot.dataUrl).then((dataUrl) => {
      const photo: PhotoEntry = {
        id: `foto_${Date.now().toString(36)}_${Math.floor(Math.random() * 1e4)}`,
        timestamp: `1987 · ${clock}`,
        region,
        caption: `${REGIONS[region]?.name ?? 'Dolina'}, godz. ${clock}`,
        revealedGhostId: shot.revealedGhostId,
        dataUrl,
      };
      this.pendingPhotos.push(photo);
      this.callbacks.onSavePhoto?.(photo);
      this.shooting = false;
      this.message = shot.revealedGhostId
        ? 'Na odbitce ktoś stoi. Sól zapamiętała rok 1947.'
        : 'Klatka naświetlona.';
      if (this.panel !== 'zenit') return;
      this.signature = this.computeSignature();
      // nie przerysowujemy całości, żeby błysk dograł się do końca
      const temp = document.createElement('div');
      temp.innerHTML = this.viewZenit();
      for (const sel of ['.szx-camfoot', '.szx-camnote', '.szx-album']) {
        const oldEl = this.overlay.querySelector(sel);
        const newEl = temp.querySelector(sel);
        if (oldEl && newEl) oldEl.replaceWith(newEl);
      }
    });
  }

  // ── Tablica śledcza ──────────────────────────────────────────────────────

  private viewBoard(): string {
    const solved = this.solvedLinks();
    const ids = [...new Set(LINKS.flatMap((l) => [l.fromId, l.toId]))].sort((a, b) =>
      cardInfo(a).title.localeCompare(cardInfo(b).title, 'pl'),
    );
    const cards = ids
      .map((id) => {
        const info = cardInfo(id);
        const sel = this.selectedCard === id;
        const locked =
          LINKS.some((l) => l.fromId === id) && !this.hasLinkSource(id);
        const lockLabel = 'Najpierw odkryj zeznanie/poszlakę';
        return `<button type="button" class="szx-card${sel ? ' is-sel' : ''}${locked ? ' is-locked' : ''}" data-act="card" data-id="${esc(id)}" aria-pressed="${sel}"${locked ? ` disabled title="${lockLabel}"` : ''}>
          <i></i><small>${info.kind}</small>${esc(info.title)}${locked ? `<span class="szx-card-lock">${lockLabel}</span>` : ''}</button>`;
      })
      .join('');
    const found = LINKS.filter((l) => solved.has(l.id));
    const notes = found
      .map((l) => `<div class="szx-note"><b>${esc(l.title)}</b>${esc(l.insight)}</div>`)
      .join('');
    return this.sheet(
      'Tablica Śledcza',
      `Wskaż dwie karty, które łączy ta sama sprawa · nitki: ${found.length} / ${LINKS.length}`,
      `<div class="szx-cork">${cards}<svg aria-hidden="true"></svg></div><div class="szx-notes">${notes}</div>`,
    );
  }

  private readonly drawThreads = (): void => {
    if (this.panel !== 'board') return;
    const cork = this.overlay.querySelector<HTMLElement>('.szx-cork');
    const svg = cork?.querySelector('svg');
    if (!cork || !svg) return;
    const pins = new Map<string, { x: number; y: number }>();
    cork.querySelectorAll<HTMLElement>('.szx-card').forEach((el) => {
      pins.set(el.dataset.id ?? '', { x: el.offsetLeft + el.offsetWidth / 2, y: el.offsetTop + 9 });
    });
    const solved = this.solvedLinks();
    svg.innerHTML = LINKS.filter((l) => solved.has(l.id))
      .map((l) => {
        const a = pins.get(l.fromId);
        const b = pins.get(l.toId);
        if (!a || !b) return '';
        const d = `M${a.x} ${a.y} Q${(a.x + b.x) / 2} ${(a.y + b.y) / 2 + 26} ${b.x} ${b.y}`;
        const pin = (p: { x: number; y: number }): string =>
          `<circle cx="${p.x}" cy="${p.y}" r="6" fill="#8f6f3e" stroke="#2b2620"/><circle cx="${p.x - 2}" cy="${p.y - 2}" r="1.6" fill="#e6dec8"/>`;
        return `<path d="${d}" fill="none" stroke="rgba(20,8,4,.35)" stroke-width="2.5" transform="translate(2 4)"/>
          <path d="${d}" fill="none" stroke="#a3362a" stroke-width="2.2"/>${pin(a)}${pin(b)}`;
      })
      .join('');
  };

  private pickCard(id: string): void {
    const first = this.selectedCard;
    this.message = '';
    if (!first || first === id) {
      this.selectedCard = first === id ? null : id;
    } else {
      this.selectedCard = null;
      const link = LINKS.find(
        (l) => (l.fromId === first && l.toId === id) || (l.fromId === id && l.toId === first),
      );
      if (!link) {
        this.message = 'Te karty nie chcą się połączyć.';
      } else if (this.solvedLinks().has(link.id)) {
        this.message = 'Ta nitka już wisi.';
      } else if (!this.hasLinkSource(link.fromId)) {
        this.message = 'Najpierw odkryj zeznanie/poszlakę.';
      } else if (this.callbacks.onSolveBoardLink?.(link)) {
        this.optimisticLinks.add(link.id);
        this.message = `Nitka napięta: ${link.title} (+${link.rewardXp} PD, +${link.rewardSalt} pyłu)`;
      } else {
        this.message = 'Jeszcze za mało dowodów, by to połączyć.';
      }
    }
    this.render();
    this.overlay.querySelector<HTMLElement>(`.szx-card[data-id="${CSS.escape(id)}"]`)?.focus({ preventScroll: true });
  }

  // ── Stragan ──────────────────────────────────────────────────────────────

  private shopTabs(): string {
    const tab = (id: 'supplies' | 'salt' | 'garage', label: string): string =>
      `<button type="button" data-act="shop-tab" data-tab="${id}" aria-pressed="${this.shopTab === id}" style="${this.shopTab === id ? 'background:var(--a);color:#f4eedd' : ''}">${label}</button>`;
    return `<div class="szx-actions" style="margin:0 0 14px;flex-wrap:wrap">${tab('supplies', 'Sklep z Zaopatrzeniem (zł)')}${tab('salt', 'Stragan Polowy (Pył Solny)')}${tab('garage', 'Garaż PRL (Pojazdy)')}</div>`;
  }

  private viewGarage(): string {
    const p = this.snapshot?.progression;
    if (!p) return '';
    const explo = !!this.snapshot?.exploration;
    const cash = p.cashZloty;
    const owned = p.ownedVehicles ?? ['maluch'];
    const active = p.activeVehicle ?? 'maluch';
    const records = p.rallyRecords ?? {};

    const cards = VEHICLE_ORDER.map((id) => {
      const v = VEHICLES[id];
      const has = owned.includes(id);
      const isAct = active === id;
      return `<article class="szx-good">
        <h3>${esc(v.name)}</h3>
        <p><b>${esc(v.shortEffect)}</b></p>
        <p>${esc(v.description)}</p>
        <footer>
          <span>${v.canDoTaxi ? `Stawka TAXI: ×${v.fareMult.toFixed(2)}` : 'Tylko Kurier / Rajd'}</span>
          ${
            isAct
              ? '<span class="szx-stamp">AKTYWNY</span>'
              : has
                ? `<button type="button" data-act="select-vehicle" data-id="${v.id}">Wybierz do jazdy</button>`
                : `<button type="button" data-act="buy-vehicle" data-id="${v.id}" ${!explo && cash < v.priceZloty ? 'disabled' : ''}>Kup za ${formatZloty(v.priceZloty)}</button>`
          }
        </footer>
      </article>`;
    }).join('');

    const stages = RALLY_STAGES.map((st) => {
      const rec = records[st.id];
      const recTxt = rec !== undefined ? `Rekord: ${rec.toFixed(1)} s` : 'Brak rekordu';
      return `<article class="szx-good">
        <h3>${esc(st.name)}</h3>
        <p>${esc(st.subtitle)}</p>
        <footer>
          <span>${recTxt} · Nagroda: ${formatZloty(st.rewardZloty)}</span>
          <button type="button" data-act="start-rally" data-id="${st.id}">Start OES</button>
        </footer>
      </article>`;
    }).join('');

    const houseBadge = p.ownsSafehouse
      ? 'Kryjówka Garaż nr 4: WŁASNOŚĆ (darmowy odpoczynek przy 220, -214)'
      : 'Kryjówka Garaż nr 4: do kupienia w Nowym Brzegu za 15 000 zł (220, -214)';

    return this.sheet(
      'Garaż PRL & Rajd',
      houseBadge,
      `${this.shopTabs()}
       <div class="szx-goods">${cards}</div>
       <h3 style="margin:18px 0 10px;font-family:var(--mono);font-size:.82rem;letter-spacing:.12em;text-transform:uppercase;color:var(--a)">Odcinki Specjalne Rajdu PRL (5 bramek ze strzałkami)</h3>
       <div class="szx-goods">${stages}</div>`,
      `<span class="szx-salt">PORTFEL: ${explo ? '∞ zł' : formatZloty(cash)}</span>`,
    );
  }

  private viewSupplies(): string {
    const p = this.snapshot?.progression;
    if (!p) return '';
    const explo = !!this.snapshot?.exploration;
    const cash = p.cashZloty;
    const derived = computeDerivedStats(p);
    const goods = SUPPLY_ITEMS.map((item) => {
      const has = !item.repeatable && p.ownedSupplies.includes(item.id);
      const full = !explo && ((item.id === 'supply_medkit' && p.heals >= derived.maxHeals) || (item.id === 'supply_ammo' && p.ammo >= derived.maxAmmo));
      const stock = item.id === 'supply_medkit' ? (explo ? 'Zapas ∞' : `Zapas ${p.heals}/${derived.maxHeals}`) : item.id === 'supply_ammo' ? (explo ? 'Zapas ∞' : `Zapas ${p.ammo}/${derived.maxAmmo}`) : has ? 'Kupione' : 'Zakup na stałe';
      return `<article class="szx-good">
        <h3>${esc(item.name)}</h3>
        <p><b>${esc(item.shortEffect)}</b></p>
        <p>${esc(item.description)}</p>
        <footer>
          <span>${stock}</span>
          ${
            has
              ? '<span class="szx-stamp">POSIADANE</span>'
              : `<button type="button" data-act="buy-supply" data-id="${item.id}" ${(!explo && cash < item.priceZloty) || full ? 'disabled' : ''}>${full ? 'Pełny zapas' : explo ? 'Weź (∞)' : `Kup za ${formatZloty(item.priceZloty)}`}</button>`
          }
        </footer>
      </article>`;
    }).join('');
    return this.sheet(
      'Sklep z Zaopatrzeniem',
      'Za złotówki z 1987 roku. Zarobisz je kursami taksówki przy szosie w Starym Przypławiu.',
      `${this.shopTabs()}
      <div style="margin:0 0 14px;padding:10px 12px;background:rgba(240,233,214,.92);border:1px dashed var(--m);">
        <div style="font:700 11px var(--mono);letter-spacing:.1em;text-transform:uppercase;color:var(--a);margin-bottom:8px;">Kiosk RUCH &amp; PRL 1987</div>
        <div style="display:flex;flex-wrap:wrap;gap:6px;">
          <button type="button" data-act="prl-newspaper">Gazeta „Głos Solnika” <kbd>[Z]</kbd></button>
          <button type="button" data-act="prl-wilk">Gra LCD „Wilk i Zając”</button>
          <button type="button" data-act="prl-phone">Budka Telefoniczna TP</button>
          <button type="button" data-act="prl-saturator">Saturator (20 zł)</button>
        </div>
      </div>
      <div class="szx-goods">${goods}</div>`,
      `<span class="szx-salt">PORTFEL: ${explo ? '∞ zł' : formatZloty(cash)}</span>`,
    );
  }

  private buySupply(id: SupplyItemId): void {
    this.message = this.callbacks.onBuySupplyItem?.(id) ? 'Zapłacone i zapakowane.' : 'Nie dobili targu.';
    this.render();
  }

  private viewShop(): string {
    if (this.shopTab === 'supplies') return this.viewSupplies();
    if (this.shopTab === 'garage') return this.viewGarage();
    const explo = !!this.snapshot?.exploration;
    const salt = this.snapshot?.progression.saltDust ?? 0;
    const owned = this.ownedGear();
    const goods = SHOP.map((item) => {
      const has = owned.has(item.id);
      return `<article class="szx-good">
        <h3>${esc(item.name)}</h3>
        <p><b>${esc(item.shortEffect)}</b></p>
        <p>${esc(item.description)}</p>
        <footer>
          <span>${item.costSalt} pyłu · ${SELLER_NAMES[item.seller]}</span>
          ${
            has
              ? '<span class="szx-stamp">POSIADANE</span>'
              : `<button type="button" data-act="buy" data-id="${esc(item.id)}" ${!explo && salt < item.costSalt ? 'disabled' : ''}>Wymień</button>`
          }
        </footer>
      </article>`;
    }).join('');
    return this.sheet(
      'Stragan Polowy',
      'Stanisława i Józef biorą tylko pył solny. Październik 1987.',
      `${this.shopTabs()}<div class="szx-goods">${goods}</div>`,
      `<span class="szx-salt">PYŁ SOLNY: ${explo ? '∞' : salt}</span>`,
    );
  }

  private buy(id: ShopItemId): void {
    if (this.ownedGear().has(id)) return;
    if (this.callbacks.onBuyShopItem?.(id)) {
      this.optimisticGear.add(id);
      this.message = 'Dobita wymiana.';
    } else {
      this.message = 'Nie dobili targu.';
    }
    this.render();
  }

  // ── Ustawienia ───────────────────────────────────────────────────────────

  private viewSettings(): string {
    const s = this.settingsDraft;
    const slider = (
      key: keyof GameSettings,
      label: string,
      min: number,
      max: number,
      opts: { step?: number; unit?: 'percent' | 'deg' } = {},
    ): string => {
      const value = Number(s[key]);
      const step = opts.step ?? 0.05;
      const unit = opts.unit ?? 'percent';
      const shown = unit === 'deg' ? `${Math.round(value)}°` : `${Math.round(value * 100)}%`;
      return `<label class="szx-row"><span>${label}</span>
        <input type="range" data-setting="${key}" data-unit="${unit}" min="${min}" max="${max}" step="${step}" value="${value}">
        <output data-out="${key}">${shown}</output></label>`;
    };
    const check = (
      key:
        | 'postProcessing'
        | 'bloomEnabled'
        | 'filmGrainEnabled'
        | 'vignetteEnabled'
        | 'invertY'
        | 'reduceCameraShake'
        | 'touchpadMode'
        | 'oscilloscope'
        | 'showMinimap'
        | 'objectiveGuide'
        | 'voiceWhispers'
        | 'interiorFpp',
      label: string,
    ): string =>
      `<label class="szx-row"><span>${label}</span><span><input type="checkbox" data-setting="${key}" ${s[key] ? 'checked' : ''}></span><span></span></label>`;
    const select = (
      key: keyof GameSettings,
      options: ReadonlyArray<readonly [string | number, string]>,
    ): string => {
      const current = String(s[key] ?? '');
      return `<select data-setting="${key}">${options
        .map(
          ([v, label]) =>
            `<option value="${v}" ${current === String(v) ? 'selected' : ''}>${label}</option>`,
        )
        .join('')}</select>`;
    };
    const quality = select('shadowQuality', [
      ['low', 'Niska'],
      ['medium', 'Średnia'],
      ['high', 'Wysoka'],
    ]);
    const rtOptions = select('rayTracing', [
      ['off', 'Wyłączone (60 FPS)'],
      ['medium', 'Średnie (SSR+GI)'],
      ['high', 'Wysokie (Ultra)'],
    ]);
    const resolutionOptions = select('resolutionMode', IS_MOBILE ? [
      ['auto_drs', 'Automatyczna'],
      ['fsr_1440', 'Niska'],
      ['fsr_quality', 'Wysoka'],
      ['native', 'Pełna (najcięższa)'],
    ] : [
      ['native', 'Natywna 2.8K (FSR Native AA)'],
      ['fsr_quality', 'FSR Jakość 67% → natywna'],
      ['native_ssaa', 'Ultra AA: SSAA 1.25× → 2.8K (FSR)'],
      ['fsr_1440', 'FSR 1440 → 2.8K (Wydajność)'],
      ['auto_drs', 'Auto (DRS + FSR)'],
    ]);
    const hdrOptions = select('hdr', [
      ['off', 'Wyłączony'],
      ['auto', 'Auto (gdy ekran HDR)'],
      ['on', 'Zawsze włączony'],
    ]);
    const hdrPeak = select('hdrPeakNits', [
      [400, '400 nitów'],
      [600, '600 nitów'],
      [800, '800 nitów'],
      [1000, '1000 nitów'],
    ]);
    const difficulty = select('difficulty', [
      ['story', 'Fabularny'],
      ['balanced', 'Zbalansowany'],
      ['harsh', 'Surowy 1987'],
    ]);
    const hudScale = select('hudScale', [
      [0.9, '90%'],
      [1, '100%'],
      [1.15, '115%'],
      [1.25, '125%'],
    ]);
    const crowdDensity = select('crowdDensity', [
      ['low', 'Niska'],
      ['medium', 'Średnia'],
      ['high', 'Wysoka'],
    ]);
    const fpsLimit = select('fpsLimit', [
      [0, 'Bez limitu'],
      [90, '90 FPS'],
      [60, '60 FPS'],
      [45, '45 FPS'],
      [30, '30 FPS'],
    ]);
    const voiceSynthOptions = select('voiceSynthMode', [
      ['auto', 'Auto (głos pl-PL / formantowy 1987)'],
      ['browser', 'Głos przeglądarki (pl-PL)'],
      ['formant', 'Syntezator formantowy 1987 (Web Audio)'],
      ['off', 'Wyłączony'],
    ]);
    const matchesPreset = (p: Partial<GameSettings>): boolean =>
      p.fpsLimit === s.fpsLimit &&
      p.resolutionMode === s.resolutionMode &&
      p.rayTracing === s.rayTracing &&
      p.shadowQuality === s.shadowQuality &&
      p.crowdDensity === s.crowdDensity &&
      (p.hdr === undefined || p.hdr === s.hdr);
    const presetCards = PRESETS
      .map(
        (p) =>
          `<button type="button" class="szx-preset${matchesPreset(p.patch) ? ' is-active' : ''}" data-act="preset" data-preset="${p.id}">
             <strong>${p.title} · ${p.badge}</strong>
             <small>${p.desc}</small>
           </button>`,
      )
      .join('');
    return this.sheet(
      'Ustawienia',
      'Karta nastaw aparatury · 1987',
      `<section class="szx-group">
         <h3>${IS_MOBILE ? 'Grafika' : 'Tryby graficzne (presety jak na konsoli)'}</h3>
         ${IS_MOBILE ? '' : '<p class="szx-group-note">Jedno kliknięcie dobiera rozdzielczość, RT, cienie i limit klatek. Każdą opcję poniżej możesz nadal zmienić ręcznie.</p>'}
         <div class="szx-presets">${presetCards}</div>
       </section>
       <section class="szx-group">
         <h3>Obraz i post-processing</h3>
         ${check('postProcessing', 'Post-processing (efekty „1987”)')}
         ${check('bloomEnabled', 'Bloom (światła)')}
         ${check('filmGrainEnabled', 'Ziarno kliszy 35 mm')}
         ${check('vignetteEnabled', 'Winieta')}
         ${slider('fsrSharpness', 'Ostrość FSR / RCAS', 0, 1)}
         <label class="szx-row"><span>Jakość cieni</span>${quality}<span></span></label>
         ${IS_MOBILE ? '' : `<label class="szx-row"><span>Śledzenie promieni (SSR / SSGI)</span>${rtOptions}<span></span></label>`}
         <label class="szx-row"><span>${IS_MOBILE ? 'Rozdzielczość' : 'Rozdzielczość / Upscaling (FSR)'}</span>${resolutionOptions}<span></span></label>
         ${IS_MOBILE ? '' : `<label class="szx-row"><span>HDR</span>${hdrOptions}<span></span></label>
         <label class="szx-row"><span>Szczytowa jasność HDR</span>${hdrPeak}<span></span></label>
         <p class="szx-hdr-status" data-hdr-status role="status">${this.hdrStatusText()}</p>
         <div class="szx-actions szx-actions--hdr">
           <button type="button" data-act="fullscreen">${fullscreenLabel()}</button>
         </div>`}
       </section>
       <section class="szx-group">
         <h3>Kamera i sterowanie</h3>
         ${slider('fov', 'Pole widzenia (FOV)', 50, 80, { step: 1, unit: 'deg' })}
         ${check('invertY', 'Odwróć oś Y')}
         ${check('reduceCameraShake', 'Ogranicz wstrząsy kamery')}
         ${check('interiorFpp', 'Widok z 1. osoby (FPP) w budynkach i podziemiach [F2]')}
         ${check('touchpadMode', IS_MOBILE ? 'Kamera podąża za marszem, celowanie pomaga' : 'Tryb Touchpada (Laptop)')}
         ${IS_MOBILE ? '' : '<p class="szx-group-note">2 palce = obrót kamery · Pinch/Ctrl+scroll = zoom · R/Enter = atak bez klikania · auto-podążanie kamery</p>'}
         ${slider('mouseSensitivity', IS_MOBILE ? 'Czułość kamery' : 'Czułość myszy', 0.25, 3.0)}
       </section>
       <section class="szx-group">
         <h3>Rozgrywka i interfejs</h3>
         <label class="szx-row"><span>Poziom trudności</span>${difficulty}<span></span></label>
         <label class="szx-row"><span>${IS_MOBILE ? 'Wielkość przycisków' : 'Skala HUD'}</span>${hudScale}<span></span></label>
         ${check('showMinimap', 'Minimapa')}
         ${IS_MOBILE ? '' : check('oscilloscope', 'Oscyloskop i jego buczenie [F8]')}
       </section>
       <section class="szx-group">
         <h3>Pomoc i samouczek</h3>
         ${check('objectiveGuide', 'Prowadzenie do celu (linia i znacznik)')}
         <div class="szx-actions">
           <button type="button" data-act="help"><kbd>[F1]</kbd> Pomoc</button>
           <button type="button" data-act="tutorial-replay">Powtórz samouczek</button>
           ${this.callbacks.isTutorialActive?.() ? '<button type="button" data-act="tutorial-skip">Pomiń samouczek</button>' : ''}
         </div>
       </section>
       <section class="szx-group">
         <h3>Wydajność i ruch uliczny</h3>
         <label class="szx-row"><span>Gęstość ruchu (NPC/pojazdy)</span>${crowdDensity}<span></span></label>
         <label class="szx-row"><span>Limit FPS</span>${fpsLimit}<span></span></label>
       </section>
       <section class="szx-group">
         <h3>Dźwięk i syntezator mowy</h3>
         ${slider('ambientVolume', 'Głośność: otoczenie', 0, 1)}
         ${slider('sfxVolume', 'Głośność: efekty', 0, 1)}
         ${slider('radioVolume', 'Głośność: radio', 0, 1)}
         <label class="szx-row"><span>Syntezator mowy (narrator, dialogi, echa)</span>${voiceSynthOptions}<span></span></label>
         ${slider('voiceVolume', 'Głośność mowy / lektora', 0, 1)}
         <p class="szx-group-note">Aktywny silnik mowy: <strong>${voiceSynth.getStatusLabel()}</strong></p>
         <div class="szx-actions">
           <button type="button" data-act="test-voice">Przetestuj głos lektora</button>
         </div>
         ${check('voiceWhispers', 'Głosowe szepty taśmy i radia (pl-PL)')}
       </section>
       <div class="szx-actions">
         <button type="button" data-act="export" ${this.snapshot?.exploration ? 'disabled' : ''}>Eksportuj Zapis (JSON)</button>
         <button type="button" data-act="import" ${this.snapshot?.exploration ? 'disabled' : ''}>Importuj Zapis (JSON)</button>
         <button type="button" data-act="import-file" ${this.snapshot?.exploration ? 'disabled' : ''}>Wczytaj z pliku…</button>
         <button type="button" data-act="time"><kbd>[T]</kbd> Przesuń porę dnia</button>
         <input type="file" accept="application/json,.json" data-file hidden>
       </div>
       ${this.snapshot?.exploration ? '<p class="szx-group-note">Tryb Eksploracji nie zapisuje ani nie nadpisuje zapisów gry.</p>' : ''}
       <textarea data-json aria-label="Zapis gry w formacie JSON" placeholder="Tu pojawi się eksport. Aby importować, wklej zapis i naciśnij „Importuj”."></textarea>`,
    );
  }

  private hdrStatusText(): string {
    const { hdr = 'auto', postProcessing } = this.settingsDraft;
    const status = this.callbacks.getHdrStatus?.();
    if (hdr === 'off') return 'HDR wyłączony';
    if (status && !status.supported) return 'Ta przeglądarka nie obsługuje HDR (działa w Chromium, np. Brave)';
    if (!postProcessing) return 'HDR wymaga włączonego post-processingu';
    if (status?.active) return 'HDR działa';
    if (hdr === 'auto' && !status?.displayIsHdr) {
      return 'Przeglądarka nie zgłasza ekranu HDR – włącz pełny ekran albo wybierz Zawsze włączony';
    }
    return 'HDR nie jest jeszcze aktywny';
  }

  /** Włączanie HDR jest asynchroniczne, więc linię stanu odświeżamy przy każdej aktualizacji. */
  private refreshHdrStatus(): void {
    const line = this.overlay.querySelector('[data-hdr-status]');
    const text = this.hdrStatusText();
    if (line && line.textContent !== text) line.textContent = text;
  }

  private toggleFullscreen(): void {
    const fail = (): void => this.setMessage('Przeglądarka nie pozwoliła przełączyć pełnego ekranu.');
    if (document.fullscreenElement) void document.exitFullscreen().catch(fail);
    else if (document.documentElement.requestFullscreen) {
      void document.documentElement.requestFullscreen().catch(fail);
    } else fail();
  }

  private readonly onFullscreenChange = (): void => {
    const button = this.overlay.querySelector('[data-act="fullscreen"]');
    if (button) button.textContent = fullscreenLabel();
    this.refreshHdrStatus();
  };

  private applyGraphicsPreset(presetId: string): void {
    const chosen = PRESETS.find((p) => p.id === presetId);
    if (!chosen) return;
    this.settingsDraft = { ...this.settingsDraft, ...chosen.patch };
    this.callbacks.onUpdateSettings?.(chosen.patch);
    this.message = `Ustawiono profil: ${chosen.title} (${chosen.badge}).`;
    this.render();
  }

  private exportSave(): void {
    const json = this.callbacks.onExportSave?.();
    if (!json) {
      this.setMessage('Nie udało się wyeksportować zapisu.');
      return;
    }
    const area = this.overlay.querySelector<HTMLTextAreaElement>('[data-json]');
    if (area) area.value = json;
    const bridge = androidBridge();
    if (bridge) {
      bridge.saveFile('sol-zapomnienia-zapis.json', json);
      return;
    }
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'sol-zapomnienia-zapis.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    this.setMessage('Zapis wyeksportowany do pliku.');
  }

  private importSave(json: string): void {
    if (this.snapshot?.exploration) {
      this.setMessage('W Trybie Eksploracji import zapisu jest wyłączony.');
      return;
    }
    if (!json.trim()) {
      this.setMessage('Najpierw wklej zapis w pole poniżej.');
      return;
    }
    if (!this.callbacks.onImportSave?.(json)) {
      this.setMessage('Ten zapis jest nieczytelny — nic nie zmieniono.');
      return;
    }
    this.pendingPhotos = [];
    this.snapshot = gameStore.getSnapshot();
    this.settingsDraft = { ...DEFAULT_SETTINGS, ...this.snapshot.settings };
    this.message = 'Zapis wczytany.';
    this.render();
  }

  // ── Zdarzenia ────────────────────────────────────────────────────────────

  private readonly onClick = (event: Event): void => {
    const el = (event.target as Element).closest<HTMLElement>('[data-act]');
    if (!el) return;
    switch (el.dataset.act) {
      case 'open-exploration':
        el.blur();
        this.closeAll();
        this.callbacks.onOpenExploration?.();
        break;
      case 'open-zenit':
        el.blur();
        this.openZenit();
        break;
      case 'open-radmor':
        el.blur();
        this.closeAll();
        this.callbacks.onOpenRadmor?.();
        break;
      case 'prl-newspaper':
        el.blur();
        this.closeAll();
        this.callbacks.onOpenNewspaper?.();
        break;
      case 'prl-wilk':
        el.blur();
        this.closeAll();
        this.callbacks.onOpenWilkIZajac?.();
        break;
      case 'prl-phone':
        el.blur();
        this.closeAll();
        this.callbacks.onTriggerPhoneBooth?.();
        break;
      case 'prl-saturator':
        el.blur();
        this.callbacks.onUseSaturator?.();
        this.render();
        break;
      case 'open-board':
        el.blur();
        this.openBoard();
        break;
      case 'open-shop':
        el.blur();
        this.openShop();
        break;
      case 'open-settings':
        el.blur();
        this.openSettings();
        break;
      case 'close':
        this.closeAll();
        break;
      case 'time':
        if (!this.panel) el.blur();
        this.callbacks.onAdvanceTime?.();
        break;
      case 'shoot':
        this.shoot();
        break;
      case 'album':
        this.albumOpen = !this.albumOpen;
        this.render();
        break;
      case 'card':
        this.pickCard(el.dataset.id ?? '');
        break;
      case 'shop-tab':
        this.shopTab = el.dataset.tab === 'salt' ? 'salt' : el.dataset.tab === 'garage' ? 'garage' : 'supplies';
        this.message = '';
        this.render();
        break;
      case 'buy-vehicle':
        this.message = this.callbacks.onBuyVehicle?.(el.dataset.id as VehicleId)
          ? 'Kluczyki odebrane! Pojazd gotowy do jazdy.'
          : 'Za mało złotówek w portfelu.';
        this.render();
        break;
      case 'select-vehicle':
        this.message = this.callbacks.onSelectVehicle?.(el.dataset.id as VehicleId)
          ? 'Pojazd podstawiony na szosę.'
          : 'Nie udało się zmienić pojazdu.';
        this.render();
        break;
      case 'start-rally':
        this.callbacks.onStartRallyStage?.(el.dataset.id ?? '');
        this.closeAll();
        break;
      case 'buy-supply':
        this.buySupply(el.dataset.id as SupplyItemId);
        break;
      case 'buy':
        this.buy(el.dataset.id as ShopItemId);
        break;
      case 'fullscreen':
        this.toggleFullscreen();
        break;
      case 'help':
        this.closeAll();
        this.callbacks.onOpenHelp?.();
        break;
      case 'tutorial-replay':
        this.closeAll();
        this.callbacks.onReplayTutorial?.();
        break;
      case 'tutorial-skip':
        this.closeAll();
        this.callbacks.onSkipTutorial?.();
        break;
      case 'preset':
        this.applyGraphicsPreset(el.dataset.preset ?? '');
        break;
      case 'export':
        this.exportSave();
        break;
      case 'import':
        this.importSave(this.overlay.querySelector<HTMLTextAreaElement>('[data-json]')?.value ?? '');
        break;
      case 'import-file':
        this.overlay.querySelector<HTMLInputElement>('[data-file]')?.click();
        break;
      case 'test-voice':
        voiceSynth.speak('Woda opada tylko wtedy, gdy pamiętasz. Stary Przypław, listopad osiemdziesiątego siódmego.', 'narrator');
        break;
    }
  };

  private applySetting(el: HTMLInputElement | HTMLSelectElement): void {
    const key = el.dataset.setting as keyof GameSettings;
    const numericSelect = key === 'hudScale' || key === 'fpsLimit' || key === 'hdrPeakNits';
    const value =
      el instanceof HTMLInputElement
        ? el.type === 'checkbox'
          ? el.checked
          : Number(el.value)
        : numericSelect
          ? Number(el.value)
          : el.value;
    const patch = { [key]: value } as Partial<GameSettings>;
    Object.assign(this.settingsDraft, patch);
    const out = this.overlay.querySelector(`[data-out="${key}"]`);
    if (out) {
      const deg = el instanceof HTMLInputElement && el.dataset.unit === 'deg';
      out.textContent = deg ? `${Math.round(Number(value))}°` : `${Math.round(Number(value) * 100)}%`;
    }
    if (key === 'hudScale') applyHudScale(Number(value));
    this.callbacks.onUpdateSettings?.(patch);
  }

  private readonly onInput = (event: Event): void => {
    const el = event.target as HTMLInputElement;
    if (el.dataset.setting && el.type === 'range') this.applySetting(el);
  };

  private readonly onChange = (event: Event): void => {
    const el = event.target as HTMLInputElement;
    if (el.dataset.setting && el.type !== 'range') this.applySetting(el);
    else if (el.hasAttribute('data-file')) {
      void el.files?.[0]?.text().then((text) => this.importSave(text));
    }
  };

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const target = event.target as HTMLElement | null;
    const typing =
      !!target &&
      (target.isContentEditable ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        (target.tagName === 'INPUT' && (target as HTMLInputElement).type === 'text'));
    const swallow = (): void => {
      event.preventDefault();
      event.stopImmediatePropagation();
    };

    if (event.key === 'Escape') {
      if (this.panel) {
        swallow();
        this.closeAll();
      }
      return;
    }
    // suwak lub pole wyboru z fokusem też blokuje skróty literowe
    if (typing || target?.tagName === 'INPUT') return;

    if (this.panel === 'zenit' && event.code === 'Space') {
      swallow();
      if (!event.repeat) this.shoot();
      return;
    }

    const actions: Record<string, [Panel | null, () => void]> = {
      KeyX: ['zenit', () => this.openZenit()],
      KeyB: ['board', () => this.openBoard()],
      KeyU: ['shop', () => this.openShop()],
      KeyO: ['settings', () => this.openSettings()],
      KeyT: [null, () => this.callbacks.onAdvanceTime?.()],
    };
    const action = actions[event.code];
    if (action) {
      if (!this.panel && (!this.snapshot || !this.isGameClear())) return;
      swallow();
      if (event.repeat) return;
      const [panel, run] = action;
      if (panel && panel === this.panel) this.closeAll();
      else run();
      return;
    }

    // przy otwartej nakładce klawisze gry nie przechodzą dalej (Tab i Enter zostają dla fokusu)
    if (this.panel && event.key !== 'Tab' && event.key !== 'Enter' && event.code !== 'Space') {
      event.stopImmediatePropagation();
    }
  };
}
