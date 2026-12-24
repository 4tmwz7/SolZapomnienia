/**
 * AudioEngine — w pełni proceduralna ścieżka dźwiękowa „Soli Zapomnienia”.
 *
 * Nie używa żadnych plików audio. Wszystkie dźwięki (szum rzeki, wiatr, dron
 * harmoniczny, mosiężny sonar, kroki, dzwon odpływu, dzwonki zagadek) powstają
 * na żywo w Web Audio API.
 *
 * Użycie:
 *   import { audioEngine } from './systems/AudioEngine';
 *   await audioEngine.init();                    // pierwszy gest użytkownika
 *   audioEngine.setAmbient('cmentarzysko_barek', 1); // 8 regionów + poziom wody
 *   audioEngine.setInteriorMode(true);          // kameralny pogłos wnętrza 3D
 *   audioEngine.playSonarPing(0.8);
 *
 * Silnik sam podczepia się pod pierwszy pointerdown / keydown, więc nawet bez
 * jawnego `init()` dźwięk wystartuje bezpiecznie po interakcji.
 */

import type { VehicleId } from '../types/game';
import type { RegionId, WaterLevel, WeatherKind, WeaponId } from '../types/game';
import { carRadioPlayer } from './CarRadioPlayer';
import { voiceSynth } from './VoiceSynth';

type Surface = 'wood' | 'mud' | 'water' | 'salt';
export type RadioSignalType = 'voice' | 'morse' | 'choir' | 'numbers';
const RADIO_TYPES: readonly RadioSignalType[] = ['voice', 'morse', 'choir', 'numbers'];
const WEATHER_KINDS: readonly WeatherKind[] = ['mist', 'rain', 'amber_dusk', 'stillness', 'salt_storm'];

/** Rodzaje jednorazowych, zlokalizowanych efektów 3D. */
export type SpatialCueKind = 'echo' | 'enemy' | 'bell' | 'creak';

type SpatialWorldId =
  | 'zapora_turbiny'
  | 'baza_radar'
  | 'dzwonnica'
  | 'stacja_wiatr'
  | 'latarnia_mgla'
  | 'katedra_chor'
  | 'obiekt_04'
  | 'monolit_dno';

interface SpatialWorldDef {
  id: SpatialWorldId;
  x: number;
  z: number;
  /** Poziom źródła przed panoramowaniem HRTF (0..1). */
  level: number;
}

interface SpatialWorldState {
  def: SpatialWorldDef;
  panner: PannerNode | null;
  gain: GainNode | null;
  /** Czy panner jest aktualnie podłączony do toru (oszczędzanie CPU). */
  connected: boolean;
  disconnectTimer: ReturnType<typeof setTimeout> | null;
}

/** Promień aktywacji źródeł 3D (jednostki świata). */
const SPATIAL_RANGE = 380;

/** 8 stałych, zlokalizowanych w 3D źródeł świata. */
const SPATIAL_WORLD: readonly SpatialWorldDef[] = [
  { id: 'zapora_turbiny', x: 10, z: -560, level: 0.34 },
  { id: 'baza_radar', x: 520, z: -440, level: 0.26 },
  { id: 'dzwonnica', x: -250, z: -76, level: 0.22 },
  { id: 'stacja_wiatr', x: 250, z: 20, level: 0.3 },
  { id: 'latarnia_mgla', x: 250, z: 236, level: 0.28 },
  { id: 'katedra_chor', x: -40, z: 1020, level: 0.3 },
  { id: 'obiekt_04', x: -960, z: -860, level: 0.36 },
  { id: 'monolit_dno', x: 20, z: 130, level: 0.32 },
];

interface Tonality {
  /** Częstotliwość podstawowa dronu (Hz). */
  root: number;
  /** Cztery głosy dronu (Hz) — celowo w układach molowych / otwartych kwintach. */
  chord: [number, number, number, number];
  /** Bazowe odcięcie filtra dronu (Hz). */
  cutoff: number;
  /** Względna głośność rzeki (0..1.4). */
  river: number;
  /** Względna głośność wiatru (0..1.4). */
  wind: number;
  /** Częstotliwość środka pasma wiatru (Hz). */
  windHz: number;
}

const TONALITIES: Record<RegionId, Tonality> = {
  // G-moll: rodzinna, ciepła, ale z nutą niepokoju.
  stary_przyplaw: {
    root: 98.0,
    chord: [98.0, 146.83, 196.0, 233.08],
    cutoff: 340,
    river: 0.95,
    wind: 0.75,
    windHz: 390,
  },
  // E-moll z miejskim pogłosem: Nowy Brzeg, beton, tramwaj i cyna.
  nowy_brzeg: {
    root: 82.41,
    chord: [82.41, 123.47, 164.81, 196.0],
    cutoff: 390,
    river: 0.85,
    wind: 0.7,
    windHz: 365,
  },
  // A-E-A-E: otwarte kwinty, jakby dzwon kapliczki odbijał się od wody.
  archipelag_kapliczek: {
    root: 110.0,
    chord: [110.0, 164.81, 220.0, 329.63],
    cutoff: 460,
    river: 0.8,
    wind: 1.0,
    windHz: 470,
  },
  // F-moll z metalicznym rozstrojeniem: zatopione perony, rdza i szkło.
  zatopiona_stacja: {
    root: 87.31,
    chord: [87.31, 130.81, 174.61, 207.65],
    cutoff: 300,
    river: 1.05,
    wind: 0.85,
    windHz: 330,
  },
  // D-moll bez wyjścia: Zakład Karny „Solnik”, żeliwo i kraty.
  wiezienie_solne: {
    root: 73.42,
    chord: [73.42, 110.0, 146.83, 174.61],
    cutoff: 255,
    river: 0.4,
    wind: 1.05,
    windHz: 295,
  },
  // C-moll, głęboko i pustelniczo: sól, kreda i pogłos wyrobisk.
  solne_wyrobiska: {
    root: 65.41,
    chord: [65.41, 98.0, 130.81, 155.56],
    cutoff: 250,
    river: 0.45,
    wind: 1.15,
    windHz: 280,
  },
  // Dis-moll zawieszone: Cmentarzysko Barek, woda, próchno i szkliwo.
  cmentarzysko_barek: {
    root: 77.78,
    chord: [77.78, 116.54, 155.56, 207.65],
    cutoff: 275,
    river: 0.72,
    wind: 1.12,
    windHz: 315,
  },
  // B-moll na granicy słyszalności: dno rzeki, źródło, pamięć.
  dno_rzeki: {
    root: 61.74,
    chord: [61.74, 92.5, 123.47, 146.83],
    cutoff: 215,
    river: 0.35,
    wind: 1.25,
    windHz: 235,
  },
  // Cis-moll: głuchy pogłos ceglanego tunelu kolejowego i przeciąg po szynach.
  tunel_kolejowy: {
    root: 69.3,
    chord: [69.3, 103.83, 138.59, 164.81],
    cutoff: 240,
    river: 0.28,
    wind: 1.2,
    windHz: 260,
  },
  // A-moll przygaszone: sanatorium Brzezina, pusty korytarz i las.
  sanatorium_brzezina: {
    root: 110.0,
    chord: [110.0, 130.81, 164.81, 196.0],
    cutoff: 320,
    river: 0.45,
    wind: 1.0,
    windHz: 420,
  },
  // H-moll industrialne: turbina elektrowni wodnej, beton i huk przelewu.
  elektrownia_wodna: {
    root: 61.74,
    chord: [61.74, 92.5, 123.47, 185.0],
    cutoff: 265,
    river: 1.35,
    wind: 0.9,
    windHz: 310,
  },
  // G-moll gęste i wilgotne: las utopionych, sitowie i stojąca woda.
  las_utopionych: {
    root: 98.0,
    chord: [98.0, 116.54, 146.83, 196.0],
    cutoff: 290,
    river: 0.78,
    wind: 1.12,
    windHz: 340,
  },
  // E-moll uroczyste i puste: cmentarz parafialny, kamień i dzwonek.
  cmentarz_parafialny: {
    root: 82.41,
    chord: [82.41, 98.0, 123.47, 164.81],
    cutoff: 260,
    river: 0.42,
    wind: 1.15,
    windHz: 380,
  },
  // D-moll nadbrzeżne: osada rybacka, trzeszczące pomosty i szuwary.
  osada_rybacka: {
    root: 73.42,
    chord: [73.42, 110.0, 146.83, 174.61],
    cutoff: 335,
    river: 1.12,
    wind: 0.88,
    windHz: 405,
  },
  // F-moll chłodne i wysokie: wyspa radarowa R-47, maszt i stal w wietrze.
  wyspa_radarowa: {
    root: 87.31,
    chord: [87.31, 130.81, 174.61, 261.63],
    cutoff: 310,
    river: 0.65,
    wind: 1.32,
    windHz: 520,
  },
  // D-moll sakralne i głębokie: zatopiona katedra, sklepienia i echo dzwonów.
  zatopiona_katedra: {
    root: 73.42,
    chord: [73.42, 110.0, 146.83, 220.0],
    cutoff: 295,
    river: 0.85,
    wind: 0.9,
    windHz: 320,
  },
  // Cis-moll widmowe: miasteczko widmo, rozstrojony wiatr między pustymi oknami.
  miasteczko_widmo: {
    root: 69.3,
    chord: [69.3, 103.83, 138.59, 207.65],
    cutoff: 250,
    river: 0.52,
    wind: 1.18,
    windHz: 410,
  },
  // B-moll industrialne i ciężkie: bunkier hydrologii Obiekt 04, beton i buczenie transformatorów.
  bunkier_hydrologii: {
    root: 58.27,
    chord: [58.27, 87.31, 116.54, 155.56],
    cutoff: 210,
    river: 0.35,
    wind: 0.95,
    windHz: 245,
  },
  // A-moll otwarte i wietrzne: wielki most stalowy, liny i przepaść nad wodą.
  wielki_most: {
    root: 110.0,
    chord: [110.0, 164.81, 220.0, 261.63],
    cutoff: 360,
    river: 0.92,
    wind: 1.38,
    windHz: 540,
  },
  // Dis-moll suche i rozżarzone: solna pustynia, świst kryształów i bezkres.
  solna_pustynia: {
    root: 77.78,
    chord: [77.78, 116.54, 155.56, 233.08],
    cutoff: 410,
    river: 0.12,
    wind: 1.35,
    windHz: 610,
  },
  // Autostrada Solna A-47: otwarta przestrzeń, daleki szum wiatru przez przełęcz.
  autostrada_solna: {
    root: 82.41,
    chord: [82.41, 123.47, 164.81, 246.94],
    cutoff: 440,
    river: 0.18,
    wind: 1.25,
    windHz: 520,
  },
  // Osada Szyb-7: ciężki przemysłowy bas szybu i niski pomruk wentylatorów kopalni.
  osada_szyb_7: {
    root: 65.41,
    chord: [65.41, 98.0, 130.81, 155.56],
    cutoff: 320,
    river: 0.14,
    wind: 0.95,
    windHz: 390,
  },
  // Stolica Solnogród: miejski pogłos neonów, szum obwodnicy i nocny akord noir.
  solnogrod: {
    root: 73.42,
    chord: [73.42, 110.0, 130.81, 164.81],
    cutoff: 440,
    river: 0.08,
    wind: 0.55,
    windHz: 460,
  },
};

const WATER_MOD: Record<
  WaterLevel,
  { river: number; wind: number; cutoff: number; drone: number; detune: number }
> = {
  3: { river: 1.0, wind: 0.8, cutoff: 1.0, drone: 0.86, detune: 3.0 },
  2: { river: 0.76, wind: 0.92, cutoff: 0.9, drone: 0.96, detune: 1.0 },
  1: { river: 0.5, wind: 1.06, cutoff: 0.76, drone: 1.06, detune: -1.5 },
  0: { river: 0.3, wind: 1.22, cutoff: 0.6, drone: 1.16, detune: -4.0 },
};

const MASTER_LEVEL = 0.88;
const AMBIENT_FADE = 1.8;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function rand(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private initPromise: Promise<void> | null = null;
  private disposed = false;

  private outMaster!: GainNode;
  private master!: GainNode;
  /** Wejście wspólnej szyny pogłosowej (zasila pogłos zewnętrzny i kameralny). */
  private reverb!: GainNode;
  private outdoorWet!: GainNode;
  private roomWet!: GainNode;
  private ambientBus!: GainNode;
  private noiseBuffer!: AudioBuffer;

  // 3D Spatial Audio: źródła świata + stan słuchacza.
  private spatialOuterGain!: GainNode;
  private spatialSources: SpatialWorldState[] = [];
  private listenerX = 0;
  private listenerZ = 0;
  private listenerYaw = 0;
  private spatialInterior = false;

  private ambientVolume = 1;
  private sfxVolume = 1;
  private radioVolume = 1;

  private riverGain!: GainNode;
  private riverLp!: BiquadFilterNode;
  private riverLfoDepth!: GainNode;
  private windGain!: GainNode;
  private windBp!: BiquadFilterNode;
  private windLfoDepth!: GainNode;
  private droneGain!: GainNode;
  private droneLp!: BiquadFilterNode;
  private droneOscs: OscillatorNode[] = [];

  // Faza 2: deszcz, łódź, radio
  private weather: WeatherKind = 'amber_dusk';
  private rainGain!: GainNode;
  private rainLp!: BiquadFilterNode;
  private rainLfoDepth!: GainNode;
  private rainDropsTimer: ReturnType<typeof setTimeout> | null = null;

  // Sztorm Solny: sypki szum kryształów soli.
  private saltGain!: GainNode;
  private saltBp!: BiquadFilterNode;
  private saltLfoDepth!: GainNode;

  private boatOnBoard = false;
  private boatSpeed = 0;
  private wakeGain!: GainNode;
  private wakeLp!: BiquadFilterNode;
  private wakeLfoDepth!: GainNode;
  private boatRhythmTimer: ReturnType<typeof setTimeout> | null = null;

  private radioOpen = false;
  private radioSignal = 0;
  private radioType: RadioSignalType = 'voice';
  private radioBus!: GainNode;
  private radioEtherGain!: GainNode;
  private radioEtherBp!: BiquadFilterNode;
  private radioCarrierOsc!: OscillatorNode;
  private radioCarrierGain!: GainNode;
  private radioProgramSum!: GainNode;
  private radioProgramLp!: BiquadFilterNode;
  private radioProgramGain!: GainNode;
  private radioProgramOscs: OscillatorNode[] = [];
  private radioProgramVoiceGains: GainNode[] = [];
  private radioMorseTimer: ReturnType<typeof setTimeout> | null = null;

  private ambientStarted = false;
  private muted = false;
  private voiceWhispersEnabled = true;
  private droneEnabled = true;
  /** Osobna bramka: `droneGain` ma własne LFO, więc jego zero nadal by buczało. */
  private droneGate?: GainNode;
  private region: RegionId = 'stary_przyplaw';
  private water: WaterLevel = 3;
  private interior = false;
  private stepFlip = false;

  private readonly unlockEvents: Array<keyof WindowEventMap> = [
    'pointerdown',
    'keydown',
    'touchstart',
  ];

  private readonly unlockHandler = (): void => {
    if (this.ctx && this.ctx.state === 'running') return;
    void this.init();
  };

  constructor() {
    // Autoplay policy: pierwsza interakcja użytkownika odblokowuje kontekst.
    if (typeof window !== 'undefined') {
      for (const ev of this.unlockEvents) {
        window.addEventListener(ev, this.unlockHandler, {
          capture: true,
          passive: true,
        });
      }
    }
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Publiczny stan / sterowanie
  // ───────────────────────────────────────────────────────────────────────────

  get isMuted(): boolean {
    return this.muted;
  }

  get isReady(): boolean {
    return !!this.ctx && this.ctx.state === 'running';
  }

  get contextState(): AudioContextState | 'uninitialized' {
    return this.ctx ? this.ctx.state : 'uninitialized';
  }

  /** Tworzy graf audio i wznawia kontekst. Bezpieczne wielokrotne wywołanie. */
  async init(): Promise<void> {
    if (this.disposed) return;
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      try {
        if (!this.ctx) {
          const Ctor =
            window.AudioContext ??
            (window as unknown as { webkitAudioContext?: typeof AudioContext })
              .webkitAudioContext;
          if (!Ctor) return;
          this.ctx = new Ctor({ latencyHint: 'interactive' });
          try {
            this.buildGraph(this.ctx);
          } catch (err) {
            // Nie zostawiaj połowicznie zbudowanego grafu.
            const broken = this.ctx;
            this.ctx = null;
            this.ambientStarted = false;
            void broken.close().catch(() => undefined);
            throw err;
          }
        }
        if (this.ctx.state === 'suspended') {
          await this.ctx.resume();
        }
      } catch (err) {
        // Audio nie może nigdy wywrócić gry — np. brak urządzenia, stary WebView.
        console.warn('[AudioEngine] Inicjalizacja dźwięku nie powiodła się:', err);
      }
    })();

    try {
      await this.initPromise;
    } finally {
      // Nie blokuj ponownej próby, jeśli kontekst pozostał zawieszony.
      if (!this.ctx || this.ctx.state !== 'running') {
        this.initPromise = null;
      }
    }
  }

  /** Wycisza / przywraca cały dźwięk z krótkim przejściem. */
  private cancelSpeech(): void {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis?.cancel();
      } catch {
        /* ignore */
      }
    }
  }

  /** Włącza/wyłącza głosowe szepty taśmy (Web Speech API). */
  setVoiceWhispers(enabled: boolean): void {
    this.voiceWhispersEnabled = !!enabled;
    if (!this.voiceWhispersEnabled) this.cancelSpeech();
  }

  /** Ciągłe niskie buczenie tła, wyłączane razem z oscyloskopem. */
  setDroneEnabled(enabled: boolean): void {
    this.droneEnabled = enabled;
    if (this.ctx && this.droneGate) {
      this.droneGate.gain.setTargetAtTime(enabled ? 1 : 0, this.ctx.currentTime, 0.12);
    }
  }

  setMuted(muted: boolean): void {
    this.muted = !!muted;
    carRadioPlayer.setMuted(this.muted);
    voiceSynth.setMuted(this.muted);
    if (this.muted) this.cancelSpeech();
    if (!this.muted) {
      if (!this.ctx) {
        void this.init();
      } else if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => undefined);
      }
    }
    if (!this.ctx || !this.outMaster) return;
    const t = this.ctx.currentTime;
    const param = this.outMaster.gain;
    if (typeof param.cancelAndHoldAtTime === 'function') {
      param.cancelAndHoldAtTime(t);
    } else {
      param.cancelScheduledValues(t);
    }
    param.setTargetAtTime(this.muted ? 0 : MASTER_LEVEL, t, 0.045);
  }

  /** Szyna SFX dla zewnętrznych, ciągłych źródeł (samoloty na lotnisku). */
  sfxBus(): { ctx: AudioContext; out: AudioNode; noise: AudioBuffer } | null {
    if (!this.ctx || this.ctx.state !== 'running' || !this.master || !this.noiseBuffer) return null;
    return { ctx: this.ctx, out: this.master, noise: this.noiseBuffer };
  }

  /** Dzwonek starego telefonu z tarczą, gdzieś blisko i pod gołym niebem. */
  playPhoneRing(): void {
    const bus = this.sfxBus();
    if (!bus) return;
    const { ctx, out } = bus, t = ctx.currentTime, len = 1.15, loud = 0.075 * this.sfxVolume;
    const gain = ctx.createGain(), tremolo = ctx.createOscillator(), depth = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(loud, t + 0.02);
    gain.gain.setValueAtTime(loud, t + len);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + len + 0.45);
    tremolo.type = 'square';
    tremolo.frequency.value = 23;
    depth.gain.value = loud * 0.55;
    tremolo.connect(depth).connect(gain.gain);
    tremolo.start(t);
    tremolo.stop(t + len);
    gain.connect(out);
    for (const [freq, level] of [[1180, 0.6], [1490, 0.5], [3120, 0.18], [4700, 0.08]] as const) {
      const osc = ctx.createOscillator(), g = ctx.createGain();
      osc.frequency.value = freq;
      g.gain.value = level;
      osc.connect(g).connect(gain);
      osc.start(t);
      osc.stop(t + len + 0.5);
    }
  }

  /** Pojedynczy dźwięk instrumentu dla zabaw we wsiach: harmonia, bas i dzwonek. */
  playNote(freq: number, seconds: number, voice: 'harmonia' | 'bas' | 'dzwon'): void {
    const bus = this.sfxBus();
    if (!bus) return;
    const { ctx, out } = bus, t = ctx.currentTime, end = t + seconds;
    const gain = ctx.createGain(), tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = voice === 'bas' ? 700 : voice === 'dzwon' ? 9000 : 2600;
    const loud = (voice === 'bas' ? 0.16 : voice === 'dzwon' ? 0.1 : 0.055) * this.sfxVolume;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(loud, t + (voice === 'dzwon' ? 0.004 : 0.022));
    gain.gain.exponentialRampToValueAtTime(voice === 'harmonia' ? Math.max(0.0001, loud * 0.7) : 0.0001, end);
    gain.gain.linearRampToValueAtTime(0.0001, end + 0.05);
    tone.connect(gain).connect(out);
    const parts: ReadonlyArray<readonly [OscillatorType, number, number]> =
      voice === 'harmonia' ? [['sawtooth', 1, -7], ['sawtooth', 1, 8], ['square', 0.5, 0]] : voice === 'bas' ? [['triangle', 1, 0]] : [['sine', 1, 0], ['sine', 2.76, 0], ['sine', 5.4, 0]];
    for (const [type, ratio, detune] of parts) {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.value = freq * ratio;
      osc.detune.value = detune;
      osc.connect(tone);
      osc.start(t);
      osc.stop(end + 0.08);
    }
  }

  /** Ustawia niezależne mnożniki głośności (0..1) dla ambientu, efektów SFX i radia. */
  applyVolumes(ambient: number, sfx: number, radio: number): void {
    this.ambientVolume = clamp(Number.isFinite(ambient) ? ambient : 1, 0, 1);
    this.sfxVolume = clamp(Number.isFinite(sfx) ? sfx : 1, 0, 1);
    this.radioVolume = clamp(Number.isFinite(radio) ? radio : 1, 0, 1);
    if (!this.ctx || !this.ambientStarted) return;
    const t = this.ctx.currentTime;
    this.ambientBus.gain.setTargetAtTime(0.9 * this.ambientVolume, t, 0.06);
    this.master.gain.setTargetAtTime(this.sfxVolume, t, 0.06);
    this.radioBus.gain.setTargetAtTime(0.95 * this.radioVolume, t, 0.06);
  }

  toggleMuted(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  /**
   * Ustawia tonację i natężenie ambientu. Można wołać przy każdej zmianie
   * regionu lub poziomu wody — przejścia są płynne (kilka sekund).
   */
  setAmbient(region: RegionId, waterLevel: WaterLevel): void {
    this.region = region in TONALITIES ? region : 'stary_przyplaw';
    this.water = waterLevel;
    if (this.ctx && this.ambientStarted) {
      this.applyTonality(1.6);
    }
  }

  /**
   * Przełącza akustykę między otwartą doliną a wnętrzem budynku 3D.
   * Wewnątrz wiatr i rzeka prawie znikają, dron staje się cieplejszy,
   * a pogłos zewnętrzny ustępuje krótkiemu, kameralnemu pogłosowi sali.
   */
  setInteriorMode(inInterior: boolean): void {
    const next = !!inInterior;
    if (this.interior === next) return;
    this.interior = next;
    this.spatialInterior = next;
    if (this.ctx && this.ambientStarted) {
      this.applyTonality(0.7);
      if (this.spatialOuterGain) {
        this.spatialOuterGain.gain.setTargetAtTime(
          next ? 0 : 1,
          this.ctx.currentTime,
          0.35,
        );
      }
      this.updateSpatialWorld(this.ctx);
    }
  }

  get isInteriorMode(): boolean {
    return this.interior;
  }

  /**
   * Aktualizuje pozycję i orientację słuchacza 3D (HRTF).
   * Forward = (sin yaw, 0, -cos yaw), up = (0, 1, 0), wysokość uszu 1.7.
   * We wnętrzu (`inInterior`) zewnętrzne źródła 3D są płynnie wyciszane,
   * zostawiając kameralny pogłos sali.
   */
  updateListener3D(x: number, z: number, yawRad: number, inInterior: boolean): void {
    this.listenerX = Number.isFinite(x) ? x : 0;
    this.listenerZ = Number.isFinite(z) ? z : 0;
    this.listenerYaw = Number.isFinite(yawRad) ? yawRad : 0;
    this.spatialInterior = !!inInterior;
    const ctx = this.ctx;
    if (!ctx || !this.ambientStarted) return;
    this.applyListener3D(ctx);
    if (this.spatialOuterGain) {
      this.spatialOuterGain.gain.setTargetAtTime(
        this.spatialInterior ? 0 : 1,
        ctx.currentTime,
        0.35,
      );
    }
    this.updateSpatialWorld(ctx);
  }

  /**
   * Pogoda doliny: `rain` włącza miękki, popielny deszcz z kroplami,
   * `stillness` całkowicie wycisza wiatr (oddech wstrzymany przed odpływem).
   */
  setWeather(weather: WeatherKind): void {
    const next = WEATHER_KINDS.includes(weather) ? weather : 'mist';
    const changed = next !== this.weather;
    this.weather = next;
    if (this.ctx && this.ambientStarted) {
      this.applyTonality(changed ? 1.4 : 0.8);
    }
    if (this.ctx && this.ambientStarted) {
      if (next === 'rain') this.startRainDrops();
      else this.stopRainDrops();
    }
  }

  get currentWeather(): WeatherKind {
    return this.weather;
  }

  /**
   * Łódź Józefa: kojący kilwater + miękki rytm wiosła/silnika proporcjonalny
   * do prędkości. `speed` w jednostkach świata na sekundę (0 = dryf/postój).
   */
  setBoatMotion(boarded: boolean, speed: number): void {
    this.boatOnBoard = !!boarded;
    this.boatSpeed = clamp(Number.isFinite(speed) ? speed : 0, 0, 100);
    if (this.ctx && this.ambientStarted) {
      this.applyBoat(0.35);
      if (this.boatOnBoard) this.startBoatRhythm();
      else this.stopBoatRhythm();
    }
  }

  /**
   * Odbiornik krótkofalowy: szum eteru + gwizd nośnej przy strojeniu,
   * a przy silnym sygnale delikatne piknięcia Morse'a lub akord chóralny.
   */
  setRadioAudio(
    open: boolean,
    signalStrength: number,
    signalType: RadioSignalType = 'voice',
  ): void {
    this.radioOpen = !!open;
    this.radioSignal = clamp(Number.isFinite(signalStrength) ? signalStrength : 0, 0, 1);
    this.radioType = RADIO_TYPES.includes(signalType) ? signalType : 'voice';
    if (this.ctx && this.ambientStarted) {
      this.configureRadioProgram();
      this.applyRadio(0.16);
    }
    this.updateRadioTimers();
  }

  get isRadioOpen(): boolean {
    return this.radioOpen;
  }

  /**
   * 1987 Szepty Magnetofonowe / Komunikaty Radiowe: synteza mowy pl-PL
   * (Web Speech API) z równoległym, cichym trzaskiem taśmy szpulowej.
   */
  speakTapeWhisper(
    text: string,
    style: 'radio' | 'echo' | 'narrator' = 'radio',
  ): void {
    if (
      typeof window === 'undefined' ||
      !('speechSynthesis' in window) ||
      !this.voiceWhispersEnabled ||
      this.muted
    ) {
      return;
    }
    const trimmed = String(text ?? '').trim().slice(0, 180);
    if (!trimmed) return;
    try {
      const synth = window.speechSynthesis;
      const UtteranceCtor =
        typeof SpeechSynthesisUtterance !== 'undefined'
          ? SpeechSynthesisUtterance
          : null;
      if (!synth || !UtteranceCtor) return;
      const utter = new UtteranceCtor(trimmed);
      utter.lang = 'pl-PL';
      const voices = synth.getVoices?.() ?? [];
      const polish =
        voices.find((v) => v.lang?.toLowerCase() === 'pl-pl') ??
        voices.find((v) => v.lang?.toLowerCase().startsWith('pl'));
      if (polish) utter.voice = polish;
      utter.rate = style === 'radio' ? 0.92 : 0.84;
      utter.pitch = style === 'echo' ? 0.78 : 0.88;
      const busVolume = style === 'radio' ? this.radioVolume : this.sfxVolume;
      utter.volume = Math.min(0.65, busVolume * 0.75);
      this.cancelSpeech();
      synth.speak(utter);
    } catch {
      /* Web Speech API może być zablokowane — gra działa dalej */
    }
    this.playTapeCrackle(style);
  }

  /** Krótki, cichy trzask taśmy szpulowej przy starcie szeptu/komunikatu. */
  private playTapeCrackle(style: 'radio' | 'echo' | 'narrator'): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || !this.master || !this.noiseBuffer) return;
    if (this.muted) return;
    const t = ctx.currentTime + 0.008;
    const level = style === 'echo' ? 0.75 : 1;
    const crackle = this.noiseBurst(ctx, t, {
      type: 'bandpass',
      freq: 2400,
      q: 1.1,
      gain: 0.02 * level,
      attack: 0.002,
      decay: 0.055,
      sweepTo: 1400,
    });
    if (crackle) {
      crackle.connect(this.master);
      this.sendToReverb(crackle, 0.08);
    }
    const hiss = this.noiseBurst(ctx, t + 0.012, {
      type: 'bandpass',
      freq: 3400,
      q: 0.9,
      gain: 0.012 * level,
      attack: 0.01,
      decay: 0.14,
      sweepTo: 2200,
    });
    if (hiss) hiss.connect(this.master);
    this.toneBlip(ctx, t, 86, 0.09, 0.022 * level, 'triangle', 0.004, 58);
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Budowa grafu
  // ───────────────────────────────────────────────────────────────────────────

  private buildGraph(ctx: AudioContext): void {
    // OutMaster -> delikatny kompresor -> wyjście.
    this.outMaster = ctx.createGain();
    this.outMaster.gain.value = 0;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.knee.value = 24;
    comp.ratio.value = 2.6;
    comp.attack.value = 0.006;
    comp.release.value = 0.28;
    this.outMaster.connect(comp);
    comp.connect(ctx.destination);

    // Master pełni rolę szyny SFX (działa niezależnie od ambientu i radia).
    this.master = ctx.createGain();
    this.master.gain.value = this.sfxVolume;
    this.master.connect(this.outMaster);

    // Pogłos: wspólna szyna -> convolver zewnętrzny (dolina) + kameralny (wnętrze).
    this.reverb = ctx.createGain();
    this.reverb.gain.value = 1;
    const outdoorConv = ctx.createConvolver();
    outdoorConv.buffer = this.createImpulse(ctx, 3.0, 2.7);
    this.outdoorWet = ctx.createGain();
    this.outdoorWet.gain.value = 0.62;
    this.reverb.connect(outdoorConv);
    outdoorConv.connect(this.outdoorWet);
    this.outdoorWet.connect(this.outMaster);

    const roomConv = ctx.createConvolver();
    roomConv.buffer = this.createImpulse(ctx, 0.85, 2.1, 0.009);
    this.roomWet = ctx.createGain();
    this.roomWet.gain.value = 0;
    this.reverb.connect(roomConv);
    roomConv.connect(this.roomWet);
    this.roomWet.connect(this.outMaster);

    this.noiseBuffer = this.createNoiseBuffer(ctx, 5.0);

    // ── Ambient ──────────────────────────────────────────────────────────────
    this.ambientBus = ctx.createGain();
    this.ambientBus.gain.value = 0;
    this.ambientBus.connect(this.outMaster);

    // ── 3D Spatial Audio: wspólny tor zewnętrznych źródeł HRTF ────────────────
    // Przy wnętrzu gain płynnie schodzi do zera, a pannery są odłączane.
    this.spatialInterior = this.interior;
    this.spatialOuterGain = ctx.createGain();
    this.spatialOuterGain.gain.value = this.interior ? 0 : 1;
    this.spatialOuterGain.connect(this.ambientBus);
    this.spatialSources = SPATIAL_WORLD.map((def) => ({
      def,
      panner: null,
      gain: null,
      connected: false,
      disconnectTimer: null,
    }));

    // Rzeka: szum -> górnoprzepustowy -> dolnoprzepustowy -> gain.
    const riverSrc = ctx.createBufferSource();
    riverSrc.buffer = this.noiseBuffer;
    riverSrc.loop = true;
    const riverHp = ctx.createBiquadFilter();
    riverHp.type = 'highpass';
    riverHp.frequency.value = 150;
    riverHp.Q.value = 0.5;
    this.riverLp = ctx.createBiquadFilter();
    this.riverLp.type = 'lowpass';
    this.riverLp.frequency.value = 1050;
    this.riverLp.Q.value = 0.6;
    this.riverGain = ctx.createGain();
    this.riverGain.gain.value = 0.0001;
    riverSrc.connect(riverHp);
    riverHp.connect(this.riverLp);
    this.riverLp.connect(this.riverGain);
    this.riverGain.connect(this.ambientBus);
    // Wolny oddech rzeki — modulacja głośności i barwy.
    this.riverLfoDepth = this.modulate(ctx, this.riverGain.gain, 0.071, 0.016);
    this.modulate(ctx, this.riverLp.frequency, 0.047, 280);
    // Drugi, węższy strumień: szemranie wysokie, bardzo ciche.
    const brookSrc = ctx.createBufferSource();
    brookSrc.buffer = this.noiseBuffer;
    brookSrc.loop = true;
    brookSrc.playbackRate.value = 1.37;
    const brookBp = ctx.createBiquadFilter();
    brookBp.type = 'bandpass';
    brookBp.frequency.value = 2400;
    brookBp.Q.value = 0.8;
    const brookGain = ctx.createGain();
    brookGain.gain.value = 0.0001;
    brookSrc.connect(brookBp);
    brookBp.connect(brookGain);
    brookGain.connect(this.riverGain);
    this.modulate(ctx, brookGain.gain, 0.19, 0.05, 0.09);
    riverSrc.start(0);

    // Wiatr: szum -> pasmo -> gain, z wędrującym środkiem pasma.
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = this.noiseBuffer;
    windSrc.loop = true;
    windSrc.playbackRate.value = 0.83;
    this.windBp = ctx.createBiquadFilter();
    this.windBp.type = 'bandpass';
    this.windBp.frequency.value = 420;
    this.windBp.Q.value = 0.85;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0.0001;
    windSrc.connect(this.windBp);
    this.windBp.connect(this.windGain);
    this.windGain.connect(this.ambientBus);
    this.windLfoDepth = this.modulate(ctx, this.windGain.gain, 0.093, 0.028);
    this.modulate(ctx, this.windBp.frequency, 0.053, 170);
    // Drugi oddech wiatru — smugi wysokie.
    const gustSrc = ctx.createBufferSource();
    gustSrc.buffer = this.noiseBuffer;
    gustSrc.loop = true;
    gustSrc.playbackRate.value = 1.12;
    const gustBp = ctx.createBiquadFilter();
    gustBp.type = 'bandpass';
    gustBp.frequency.value = 1300;
    gustBp.Q.value = 1.2;
    const gustGain = ctx.createGain();
    gustGain.gain.value = 0.0001;
    gustSrc.connect(gustBp);
    gustBp.connect(gustGain);
    gustGain.connect(this.windGain);
    this.modulate(ctx, gustGain.gain, 0.13, 0.055, 0.07);
    windSrc.start(0);

    // Dron: cztery głosy, lekkie rozstrojenie i panoramowanie.
    this.droneLp = ctx.createBiquadFilter();
    this.droneLp.type = 'lowpass';
    this.droneLp.frequency.value = 330;
    this.droneLp.Q.value = 0.7;
    this.droneGain = ctx.createGain();
    this.droneGain.gain.value = 0.0001;
    this.droneLp.connect(this.droneGain);
    this.droneGate = ctx.createGain();
    this.droneGate.gain.value = this.droneEnabled ? 1 : 0;
    this.droneGain.connect(this.droneGate);
    this.droneGate.connect(this.ambientBus);
    this.modulate(ctx, this.droneLp.frequency, 0.037, 75);
    this.modulate(ctx, this.droneGain.gain, 0.061, 0.035, 0.11);

    const droneVoices: Array<{ gain: number; type: OscillatorType; pan: number }> = [
      { gain: 0.055, type: 'sine', pan: 0 },
      { gain: 0.04, type: 'triangle', pan: -0.28 },
      { gain: 0.032, type: 'sine', pan: 0.26 },
      { gain: 0.022, type: 'triangle', pan: -0.12 },
    ];
    this.droneOscs = droneVoices.map((voice, i) => {
      const osc = ctx.createOscillator();
      osc.type = voice.type;
      osc.frequency.value = TONALITIES[this.region].chord[i];
      osc.detune.value = (i - 1.5) * 1.8;
      const g = ctx.createGain();
      g.gain.value = voice.gain;
      const pan = ctx.createStereoPanner();
      pan.pan.value = voice.pan;
      osc.connect(g);
      g.connect(pan);
      pan.connect(this.droneLp);
      this.modulate(ctx, g.gain, 0.043 + i * 0.017, voice.gain * 0.28, 0.07 + i * 0.03);
      osc.start(0);
      return osc;
    });

    // Delikatny pogłos dla ambientu (oddech przestrzeni).
    const ambSend = ctx.createGain();
    ambSend.gain.value = 0.22;
    this.ambientBus.connect(ambSend);
    ambSend.connect(this.reverb);

    // ── Popielny deszcz: miękkie pasmo szumu + osobne krople w timerze ────────
    const rainSrc = ctx.createBufferSource();
    rainSrc.buffer = this.noiseBuffer;
    rainSrc.loop = true;
    rainSrc.playbackRate.value = 1.21;
    const rainHp = ctx.createBiquadFilter();
    rainHp.type = 'highpass';
    rainHp.frequency.value = 560;
    rainHp.Q.value = 0.5;
    this.rainLp = ctx.createBiquadFilter();
    this.rainLp.type = 'lowpass';
    this.rainLp.frequency.value = 3900;
    this.rainLp.Q.value = 0.45;
    this.rainGain = ctx.createGain();
    this.rainGain.gain.value = 0.0001;
    rainSrc.connect(rainHp);
    rainHp.connect(this.rainLp);
    this.rainLp.connect(this.rainGain);
    this.rainGain.connect(this.ambientBus);
    // Głębokość LFO sterujemy w applyTonality — przy braku deszczu musi być zero.
    this.rainLfoDepth = this.modulate(ctx, this.rainGain.gain, 0.103, 0);
    this.modulate(ctx, this.rainLp.frequency, 0.061, 420);
    rainSrc.start(0);

    // ── Sztorm Solny: sypki szum kryształów soli (wysokie pasmo, szorstki flutter)
    const saltSrc = ctx.createBufferSource();
    saltSrc.buffer = this.noiseBuffer;
    saltSrc.loop = true;
    saltSrc.playbackRate.value = 1.73;
    this.saltBp = ctx.createBiquadFilter();
    this.saltBp.type = 'bandpass';
    this.saltBp.frequency.value = 4200;
    this.saltBp.Q.value = 1.35;
    this.saltGain = ctx.createGain();
    this.saltGain.gain.value = 0.0001;
    saltSrc.connect(this.saltBp);
    this.saltBp.connect(this.saltGain);
    this.saltGain.connect(this.ambientBus);
    this.saltLfoDepth = this.modulate(ctx, this.saltGain.gain, 0.47, 0);
    this.modulate(ctx, this.saltBp.frequency, 0.19, 950);
    saltSrc.start(0);

    // ── Łódź Józefa: niski kilwater (szum dolnoprzepustowy) ───────────────────
    const wakeSrc = ctx.createBufferSource();
    wakeSrc.buffer = this.noiseBuffer;
    wakeSrc.loop = true;
    wakeSrc.playbackRate.value = 0.56;
    this.wakeLp = ctx.createBiquadFilter();
    this.wakeLp.type = 'lowpass';
    this.wakeLp.frequency.value = 280;
    this.wakeLp.Q.value = 0.85;
    this.wakeGain = ctx.createGain();
    this.wakeGain.gain.value = 0.0001;
    wakeSrc.connect(this.wakeLp);
    this.wakeLp.connect(this.wakeGain);
    this.wakeGain.connect(this.ambientBus);
    this.wakeLfoDepth = this.modulate(ctx, this.wakeGain.gain, 0.43, 0);
    wakeSrc.start(0);

    // ── Radio krótkofalowe: eter, nośna i program (chór/głos/liczby) ──────────
    this.radioBus = ctx.createGain();
    this.radioBus.gain.value = 0.95 * this.radioVolume;
    this.radioBus.connect(this.outMaster);

    const etherSrc = ctx.createBufferSource();
    etherSrc.buffer = this.noiseBuffer;
    etherSrc.loop = true;
    etherSrc.playbackRate.value = 0.93;
    this.radioEtherBp = ctx.createBiquadFilter();
    this.radioEtherBp.type = 'bandpass';
    this.radioEtherBp.frequency.value = 1900;
    this.radioEtherBp.Q.value = 0.65;
    this.radioEtherGain = ctx.createGain();
    this.radioEtherGain.gain.value = 0;
    etherSrc.connect(this.radioEtherBp);
    this.radioEtherBp.connect(this.radioEtherGain);
    this.radioEtherGain.connect(this.radioBus);
    this.modulate(ctx, this.radioEtherBp.frequency, 0.23, 220);
    etherSrc.start(0);

    this.radioCarrierOsc = ctx.createOscillator();
    this.radioCarrierOsc.type = 'sine';
    this.radioCarrierOsc.frequency.value = 1200;
    this.radioCarrierGain = ctx.createGain();
    this.radioCarrierGain.gain.value = 0;
    this.radioCarrierOsc.connect(this.radioCarrierGain);
    this.radioCarrierGain.connect(this.radioBus);
    this.radioCarrierOsc.start(0);

    this.radioProgramSum = ctx.createGain();
    this.radioProgramSum.gain.value = 1;
    this.radioProgramLp = ctx.createBiquadFilter();
    this.radioProgramLp.type = 'lowpass';
    this.radioProgramLp.frequency.value = 1300;
    this.radioProgramLp.Q.value = 0.5;
    this.radioProgramGain = ctx.createGain();
    this.radioProgramGain.gain.value = 0;
    this.radioProgramSum.connect(this.radioProgramLp);
    this.radioProgramLp.connect(this.radioProgramGain);
    this.radioProgramGain.connect(this.radioBus);
    const programDefaults = [220, 277.18, 329.63, 440];
    this.radioProgramOscs = [];
    this.radioProgramVoiceGains = [];
    for (let i = 0; i < 4; i++) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = programDefaults[i];
      osc.detune.value = (i - 1.5) * 2.5;
      const g = ctx.createGain();
      g.gain.value = 0;
      osc.connect(g);
      g.connect(this.radioProgramSum);
      osc.start(0);
      this.radioProgramOscs.push(osc);
      this.radioProgramVoiceGains.push(g);
    }

    this.ambientStarted = true;

    // Start: master i ambient łagodnie wchodzą.
    const t = ctx.currentTime;
    this.outMaster.gain.setValueAtTime(0, t);
    this.outMaster.gain.linearRampToValueAtTime(
      this.muted ? 0 : MASTER_LEVEL,
      t + 0.12,
    );
    this.ambientBus.gain.setValueAtTime(0, t);
    this.ambientBus.gain.linearRampToValueAtTime(0.9 * this.ambientVolume, t + AMBIENT_FADE);
    this.configureRadioProgram();
    this.applyBoat(0.35);
    this.applyRadio(0.35);
    this.applyTonality(0.6);
    this.applyListener3D(ctx);
    this.updateSpatialWorld(ctx, 0.4);
    if (this.weather === 'rain') this.startRainDrops();
    if (this.boatOnBoard) this.startBoatRhythm();
    this.updateRadioTimers();
  }

  private applyTonality(timeConstant = 1.6): void {
    const ctx = this.ctx;
    if (!ctx || !this.ambientStarted) return;
    const tonal = TONALITIES[this.region] ?? TONALITIES.stary_przyplaw;
    const wm = WATER_MOD[this.water] ?? WATER_MOD[3];
    const t = ctx.currentTime;
    const inside = this.interior;

    tonal.chord.forEach((freq, i) => {
      const osc = this.droneOscs[i];
      if (osc) osc.frequency.setTargetAtTime(freq, t, timeConstant);
    });

    // Wewnątrz: wiatr i rzeka to ledwie wspomnienie za ścianą.
    // Pogoda kształtuje nastrój: cisza zabiera wiatr, deszcz przytłumia powietrze.
    const mood =
      this.weather === 'stillness'
        ? { wind: 0, river: 0.82, drone: 0.92 }
        : this.weather === 'rain'
          ? { wind: 0.72, river: 0.95, drone: 0.96 }
          : this.weather === 'salt_storm'
            ? { wind: 1.55, river: 0.38, drone: 0.84 }
            : this.weather === 'amber_dusk'
              ? { wind: 0.74, river: 0.92, drone: 0.9 }
              : { wind: 0.86, river: 0.95, drone: 0.94 };
    const riverLevel = inside
      ? 0.008 * wm.river * mood.river
      : 0.068 * tonal.river * wm.river * mood.river;
    const windLevel = inside
      ? mood.wind <= 0
        ? 0
        : 0.0055 * wm.wind
      : 0.052 * tonal.wind * wm.wind * mood.wind;
    const riverMod = inside ? 0.0012 : 0.016 * mood.river;
    const windMod = inside
      ? mood.wind <= 0
        ? 0
        : 0.0012
      : this.weather === 'salt_storm'
        ? 0.062
        : 0.028 * mood.wind;
    this.riverGain.gain.setTargetAtTime(riverLevel, t, timeConstant);
    this.riverLfoDepth.gain.setTargetAtTime(riverMod, t, timeConstant);
    this.riverLp.frequency.setTargetAtTime(
      clamp(1050 * (0.72 + 0.28 * tonal.river) * wm.cutoff, 420, 2200),
      t,
      timeConstant,
    );
    this.windGain.gain.setTargetAtTime(windLevel, t, timeConstant);
    this.windLfoDepth.gain.setTargetAtTime(windMod, t, timeConstant);
    this.windBp.frequency.setTargetAtTime(
      inside ? tonal.windHz * 0.72 : tonal.windHz,
      t,
      timeConstant * 1.2,
    );
    this.droneLp.frequency.setTargetAtTime(
      clamp(tonal.cutoff * wm.cutoff * (inside ? 0.78 : 1), 95, 900),
      t,
      timeConstant,
    );
    this.droneGain.gain.setTargetAtTime((inside ? 0.96 : 0.82) * wm.drone * mood.drone, t, timeConstant);
    this.droneOscs.forEach((osc, i) => {
      osc.detune.setTargetAtTime((i - 1.5) * 1.8 + wm.detune * (i % 2 === 0 ? 1 : -0.6), t, timeConstant);
    });

    // Popielny deszcz: szum tylko przy pogodzie `rain`; LFO głębokości też gaśnie.
    if (this.rainGain && this.rainLfoDepth) {
      const raining = this.weather === 'rain';
      const rainLevel = raining ? (inside ? 0.014 : 0.07) : 0;
      this.rainGain.gain.setTargetAtTime(rainLevel, t, timeConstant * 0.8);
      this.rainLfoDepth.gain.setTargetAtTime(
        raining ? (inside ? 0.004 : 0.012) : 0,
        t,
        timeConstant * 0.8,
      );
      this.rainLp.frequency.setTargetAtTime(inside ? 1550 : 3900, t, timeConstant);
    }

    // Sztorm Solny: sypki, szorstki szum kryształów soli.
    if (this.saltGain && this.saltLfoDepth && this.saltBp) {
      const storm = this.weather === 'salt_storm';
      const saltLevel = storm ? (inside ? 0.012 : 0.058) : 0;
      this.saltGain.gain.setTargetAtTime(saltLevel, t, timeConstant * 0.7);
      this.saltLfoDepth.gain.setTargetAtTime(
        storm ? (inside ? 0.004 : 0.02) : 0,
        t,
        timeConstant * 0.7,
      );
      this.saltBp.frequency.setTargetAtTime(inside ? 2500 : 4200, t, timeConstant);
    }

    // Pogłos: otwarta dolina ↔ kameralna sala.
    this.outdoorWet.gain.setTargetAtTime(inside ? 0.16 : 0.62, t, 0.55);
    this.roomWet.gain.setTargetAtTime(inside ? 0.5 : 0, t, 0.55);
    if (this.wakeGain) {
      this.applyBoat(0.35);
    }
  }

  private modulate(
    ctx: AudioContext,
    param: AudioParam,
    rateHz: number,
    depth: number,
    offset = 0,
  ): GainNode {
    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = rateHz;
    const amp = ctx.createGain();
    amp.gain.value = depth;
    lfo.connect(amp);
    amp.connect(param);
    if (offset !== 0) {
      // Stała składowa przez drugi, równoległy gain (AudioParam sumuje wejścia).
      const dc = ctx.createConstantSource();
      dc.offset.value = offset;
      dc.connect(param);
      dc.start(0);
    }
    lfo.start(0);
    return amp;
  }

  // ───────────────────────────────────────────────────────────────────────────
  // 3D Spatial Audio (HRTF): słuchacz, źródła świata, jednorazowe cue
  // ───────────────────────────────────────────────────────────────────────────

  private applyListener3D(ctx: AudioContext): void {
    const listener = ctx.listener;
    const t = ctx.currentTime;
    const px = this.listenerX;
    const py = 1.7;
    const pz = this.listenerZ;
    const fx = Math.sin(this.listenerYaw);
    const fz = -Math.cos(this.listenerYaw);
    const posX = listener.positionX as AudioParam | undefined;

    if (posX && typeof posX.setTargetAtTime === 'function') {
      posX.setTargetAtTime(px, t, 0.03);
      listener.positionY.setTargetAtTime(py, t, 0.03);
      listener.positionZ.setTargetAtTime(pz, t, 0.03);
      listener.forwardX.setTargetAtTime(fx, t, 0.03);
      listener.forwardY.setTargetAtTime(0, t, 0.03);
      listener.forwardZ.setTargetAtTime(fz, t, 0.03);
      listener.upX.setTargetAtTime(0, t, 0.03);
      listener.upY.setTargetAtTime(1, t, 0.03);
      listener.upZ.setTargetAtTime(0, t, 0.03);
    } else {
      // Starsze przeglądarki / WebView: metody z ery AudioListener v1.
      const legacy = listener as unknown as {
        setPosition?: (x: number, y: number, z: number) => void;
        setOrientation?: (
          x: number,
          y: number,
          z: number,
          upX: number,
          upY: number,
          upZ: number,
        ) => void;
      };
      legacy.setPosition?.(px, py, pz);
      legacy.setOrientation?.(fx, 0, fz, 0, 1, 0);
    }
  }

  private createSpatialPanner(
    ctx: AudioContext,
    x: number,
    y: number,
    z: number,
  ): PannerNode {
    const panner = ctx.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'inverse';
    panner.refDistance = 24;
    panner.maxDistance = 360;
    panner.rolloffFactor = 1.1;
    const t = ctx.currentTime;
    const posX = panner.positionX as AudioParam | undefined;
    if (posX && typeof posX.setValueAtTime === 'function') {
      posX.setValueAtTime(x, t);
      panner.positionY.setValueAtTime(y, t);
      panner.positionZ.setValueAtTime(z, t);
    } else {
      const legacy = panner as unknown as {
        setPosition?: (x: number, y: number, z: number) => void;
      };
      legacy.setPosition?.(x, y, z);
    }
    return panner;
  }

  /** Buduje leniwie źródło 3D dopiero, gdy gracz zbliży się na < 380u. */
  private ensureSpatialSource(ctx: AudioContext, state: SpatialWorldState): void {
    if (state.panner) return;
    const panner = this.createSpatialPanner(ctx, state.def.x, 1.5, state.def.z);
    const gain = ctx.createGain();
    gain.gain.value = 0.0001;
    panner.connect(gain);
    gain.connect(this.spatialOuterGain);
    this.buildSpatialVoice(ctx, state.def.id, panner);
    state.panner = panner;
    state.gain = gain;
    state.connected = true;
  }

  /**
   * Aktywuje / dezaktywuje źródła świata w zależności od odległości.
   * Poza zasięgiem panner jest odłączany (HRTF nieżre zasobów CPU),
   * a we wnętrzu wszystko wycisza `spatialOuterGain`.
   */
  private updateSpatialWorld(ctx: AudioContext, timeConstant = 0.7): void {
    if (!this.spatialOuterGain) return;
    const t = ctx.currentTime;
    for (const state of this.spatialSources) {
      const dist = Math.hypot(this.listenerX - state.def.x, this.listenerZ - state.def.z);
      const inRange = dist < SPATIAL_RANGE && !this.spatialInterior;

      if (inRange) {
        if (state.disconnectTimer !== null) {
          clearTimeout(state.disconnectTimer);
          state.disconnectTimer = null;
        }
        this.ensureSpatialSource(ctx, state);
        if (state.panner && !state.connected) {
          state.panner.connect(state.gain as GainNode);
          state.connected = true;
        }
        state.gain?.gain.setTargetAtTime(state.def.level, t, timeConstant);
      } else if (state.panner && state.connected) {
        state.gain?.gain.setTargetAtTime(0.0001, t, 0.45);
        if (state.disconnectTimer === null) {
          state.disconnectTimer = setTimeout(() => {
            state.disconnectTimer = null;
            if (!state.connected || !state.panner) return;
            const d = Math.hypot(this.listenerX - state.def.x, this.listenerZ - state.def.z);
            if (d >= SPATIAL_RANGE || this.spatialInterior) {
              try {
                state.panner.disconnect();
              } catch {
                /* ignore */
              }
              state.connected = false;
            }
          }, 1800);
        }
      }
    }
  }

  /** Proceduralne brzmienie każdego z 8 stałych źródeł świata. */
  private buildSpatialVoice(
    ctx: AudioContext,
    id: SpatialWorldId,
    panner: PannerNode,
  ): void {
    const osc = (
      type: OscillatorType,
      freq: number,
      peak: number,
      dest: AudioNode = panner,
    ): { osc: OscillatorNode; gain: GainNode } => {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = freq;
      const g = ctx.createGain();
      g.gain.value = peak;
      o.connect(g);
      g.connect(dest);
      o.start(0);
      return { osc: o, gain: g };
    };

    const noise = (
      type: BiquadFilterType,
      freq: number,
      q: number,
      peak: number,
      rate = 1,
      dest: AudioNode = panner,
    ): { filter: BiquadFilterNode; gain: GainNode } => {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.loop = true;
      src.playbackRate.value = rate;
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = freq;
      f.Q.value = q;
      const g = ctx.createGain();
      g.gain.value = peak;
      src.connect(f);
      f.connect(g);
      g.connect(dest);
      src.start(0);
      return { filter: f, gain: g };
    };

    const lowpass = (freq: number, q = 0.7): BiquadFilterNode => {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = freq;
      f.Q.value = q;
      f.connect(panner);
      return f;
    };

    switch (id) {
      case 'zapora_turbiny': {
        // Głęboki, rytmiczny szum i buczenie turbin wodnych.
        const lp = lowpass(150, 0.9);
        const hum = osc('sawtooth', 43, 0.24, lp);
        this.modulate(ctx, hum.gain.gain, 2.1, 0.07);
        osc('sine', 86, 0.1, lp);
        const rush = noise('lowpass', 260, 0.8, 0.11, 0.72);
        this.modulate(ctx, rush.gain.gain, 2.4, 0.09);
        this.modulate(ctx, rush.filter.frequency, 0.13, 90);
        const whine = noise('bandpass', 540, 1.4, 0.05, 0.92);
        this.modulate(ctx, whine.gain.gain, 0.37, 0.035);
        break;
      }
      case 'baza_radar': {
        // Powolny mechaniczny obrót czaszy + cichy puls radiowy.
        const lp = lowpass(170, 0.8);
        osc('sawtooth', 46, 0.08, lp);
        osc('sine', 92, 0.045, lp);
        const whirr = noise('bandpass', 420, 2.2, 0.09, 0.62);
        this.modulate(ctx, whirr.gain.gain, 0.21, 0.07);
        this.modulate(ctx, whirr.filter.frequency, 0.21, 85);
        const pulseLp = lowpass(1800, 0.8);
        const pulse = osc('sine', 880, 0.001, pulseLp);
        this.modulate(ctx, pulse.gain.gain, 1.12, 0.032, 0.032);
        const pulse2 = osc('sine', 660, 0.001, pulseLp);
        this.modulate(ctx, pulse2.gain.gain, 1.12, 0.016, 0.016);
        break;
      }
      case 'dzwonnica': {
        // Subtelny, wietrzny rezonans brązowego dzwonu.
        const partials: Array<[number, number, number, number]> = [
          [196, 0.075, 0.11, 0.022],
          [233.1, 0.048, 0.07, 0.014],
          [293.7, 0.036, 0.13, 0.01],
          [392, 0.02, 0.09, 0.006],
          [587, 0.008, 0.17, 0.003],
        ];
        for (const [freq, gain, rate, depth] of partials) {
          const voice = osc('sine', freq, gain);
          this.modulate(ctx, voice.gain.gain, rate, depth);
          this.modulate(ctx, voice.osc.detune, rate * 1.7, 4);
        }
        const wind = noise('bandpass', 760, 3.2, 0.05, 0.78);
        this.modulate(ctx, wind.filter.frequency, 0.09, 150);
        this.modulate(ctx, wind.gain.gain, 0.11, 0.03);
        break;
      }
      case 'stacja_wiatr': {
        // Metaliczny świst wiatru w pustych wagonach.
        const a = noise('bandpass', 960, 6, 0.16, 0.95);
        this.modulate(ctx, a.filter.frequency, 0.07, 190);
        this.modulate(ctx, a.gain.gain, 0.17, 0.1);
        const b = noise('bandpass', 1480, 9, 0.1, 1.12);
        this.modulate(ctx, b.filter.frequency, 0.11, 260);
        this.modulate(ctx, b.gain.gain, 0.23, 0.065);
        const c = noise('bandpass', 2360, 12, 0.035, 1.3);
        this.modulate(ctx, c.filter.frequency, 0.19, 300);
        this.modulate(ctx, c.gain.gain, 0.31, 0.025);
        break;
      }
      case 'latarnia_mgla': {
        // Niski, odległy buczek mgłowy latarni rzecznej.
        const lp = lowpass(440, 1.2);
        // Długie, powolne wdechy i wydechy buczka (cykl ok. 12 s).
        const throat = ctx.createGain();
        throat.gain.value = 0.5;
        throat.connect(lp);
        this.modulate(ctx, throat.gain, 0.082, 0.5);
        osc('sawtooth', 98, 0.09, throat);
        osc('sawtooth', 147, 0.05, throat);
        osc('triangle', 49, 0.06, throat);
        this.modulate(ctx, lp.frequency, 0.082, 70);
        break;
      }
      case 'katedra_chor': {
        // Eteryczny, niski akord chóralny z głębi katedry.
        const lp = lowpass(1150, 0.6);
        const bus = ctx.createGain();
        bus.gain.value = 0.55;
        bus.connect(lp);
        const chord: Array<[number, number, number, OscillatorType]> = [
          [110, 0.07, 4.1, 'triangle'],
          [164.81, 0.052, 4.6, 'triangle'],
          [220, 0.045, 5.2, 'sine'],
          [277.18, 0.03, 5.9, 'sine'],
          [329.63, 0.026, 6.4, 'sine'],
          [440, 0.014, 7.1, 'sine'],
        ];
        chord.forEach(([freq, gain, vib, type], i) => {
          const voice = osc(type, freq, gain, bus);
          voice.osc.detune.value = (i - 2.5) * 3;
          this.modulate(ctx, voice.osc.detune, vib, 5.5);
          this.modulate(ctx, voice.gain.gain, 0.07 + i * 0.017, gain * 0.35);
        });
        // Powolne falowanie chóru.
        this.modulate(ctx, bus.gain, 0.061, 0.16);
        const air = noise('bandpass', 900, 0.8, 0.025, 0.7, bus);
        this.modulate(ctx, air.gain.gain, 0.12, 0.012);
        break;
      }
      case 'obiekt_04': {
        // Ciężkie buczenie transformatorów i szum rur chłodniczych.
        const lp = lowpass(260, 0.9);
        const hum = osc('sawtooth', 50, 0.2, lp);
        this.modulate(ctx, hum.gain.gain, 6, 0.035);
        osc('sine', 100, 0.13, lp);
        osc('sine', 150, 0.065, lp);
        osc('triangle', 25, 0.08, lp);
        const hiss = noise('highpass', 1800, 0.6, 0.065, 0.85);
        this.modulate(ctx, hiss.gain.gain, 0.27, 0.02);
        const pipes = noise('bandpass', 600, 1.1, 0.05, 0.72);
        this.modulate(ctx, pipes.filter.frequency, 0.15, 120);
        break;
      }
      case 'monolit_dno':
      default: {
        // Pulsujący, sub-basowy rezonans soli.
        const lp = lowpass(130, 1.1);
        const sub = osc('sine', 36, 0.22, lp);
        this.modulate(ctx, sub.gain.gain, 0.27, 0.17);
        const sub2 = osc('sine', 54, 0.085, lp);
        this.modulate(ctx, sub2.gain.gain, 0.27, 0.065);
        const bloom = osc('triangle', 72, 0.035, lp);
        this.modulate(ctx, bloom.gain.gain, 0.135, 0.028);
        const grain = noise('bandpass', 180, 2.4, 0.045, 0.5, lp);
        this.modulate(ctx, grain.gain.gain, 0.41, 0.03);
        break;
      }
    }
  }

  /**
   * Jednorazowy, przestrzennie zlokalizowany dźwięk 3D (HRTF) w punkcie (x, 1.5, z).
   * Węzły są automatycznie odpinane po `onended` najdłuższego źródła.
   */
  /** Szyna efektów i bufor szumu dla dźwięków budowanych poza tym plikiem (morze). */
  getSfxBus(): { ctx: AudioContext; out: GainNode; noise: AudioBuffer } | null {
    const ctx = this.getContext();
    if (!ctx || !this.master || !this.noiseBuffer) return null;
    return { ctx, out: this.master, noise: this.noiseBuffer };
  }

  playSpatialCue(x: number, z: number, kind: SpatialCueKind): void {
    const ctx = this.getContext();
    if (!ctx || !this.master || !this.noiseBuffer) return;
    const t = ctx.currentTime + 0.01;

    const panner = this.createSpatialPanner(ctx, x, 1.5, z);
    const bus = ctx.createGain();
    bus.gain.value = 1;
    panner.connect(bus);
    bus.connect(this.master);
    const send = ctx.createGain();
    send.gain.value = 0.42;
    bus.connect(send);
    send.connect(this.reverb);

    const nodes: AudioNode[] = [panner, bus, send];
    const sources: AudioScheduledSourceNode[] = [];
    let lastSrc: AudioScheduledSourceNode | null = null;
    let lastEnd = t;

    const track = (src: AudioScheduledSourceNode, end: number): void => {
      sources.push(src);
      if (end >= lastEnd) {
        lastEnd = end;
        lastSrc = src;
      }
    };

    const oscTone = (
      type: OscillatorType,
      freq: number,
      peak: number,
      attack: number,
      decay: number,
      opts: {
        start?: number;
        endFreq?: number;
        dest?: AudioNode;
        detune?: number;
      } = {},
    ): void => {
      const start = opts.start ?? t;
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.setValueAtTime(Math.max(20, freq), start);
      if (opts.endFreq !== undefined) {
        o.frequency.exponentialRampToValueAtTime(
          Math.max(20, opts.endFreq),
          start + attack + decay,
        );
      }
      if (opts.detune !== undefined) o.detune.value = opts.detune;
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, start);
      env.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), start + attack);
      env.gain.exponentialRampToValueAtTime(0.0001, start + attack + decay);
      o.connect(env);
      env.connect(opts.dest ?? bus);
      nodes.push(env);
      o.start(start);
      o.stop(start + attack + decay + 0.06);
      track(o, start + attack + decay + 0.06);
    };

    const noiseTone = (
      type: BiquadFilterType,
      freq: number,
      q: number,
      peak: number,
      attack: number,
      decay: number,
      opts: {
        start?: number;
        dest?: AudioNode;
        sweepTo?: number;
      } = {},
    ): void => {
      const start = opts.start ?? t;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.loop = true;
      src.playbackRate.value = rand(0.9, 1.1);
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.setValueAtTime(Math.max(30, freq), start);
      f.Q.value = q;
      if (opts.sweepTo !== undefined) {
        f.frequency.exponentialRampToValueAtTime(
          Math.max(30, opts.sweepTo),
          start + attack + decay,
        );
      }
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, start);
      env.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), start + attack);
      env.gain.exponentialRampToValueAtTime(0.0001, start + attack + decay);
      src.connect(f);
      f.connect(env);
      env.connect(opts.dest ?? bus);
      nodes.push(f, env);
      const dur = attack + decay + 0.1;
      const offset = rand(0, Math.max(0.01, this.noiseBuffer.duration - dur - 0.2));
      src.start(start, offset, dur);
      src.stop(start + dur + 0.04);
      track(src, start + dur + 0.04);
    };

    switch (kind) {
      case 'echo': {
        // Cichy, jękliwy ton echa + oddech szeptu i dwie odpowiedzi.
        const whisper = noiseTone('bandpass', 1050, 1.3, 0.06, 0.12, 0.95, {
          sweepTo: 720,
        });
        void whisper;
        oscTone('sine', 520, 0.085, 0.1, 1.15, { endFreq: 505, detune: -4 });
        oscTone('sine', 780, 0.045, 0.14, 1.0, { start: t + 0.09, endFreq: 768 });
        oscTone('sine', 520, 0.045, 0.12, 0.9, { start: t + 0.36, detune: 6 });
        oscTone('sine', 390, 0.032, 0.16, 0.95, { start: t + 0.55 });
        break;
      }
      case 'enemy': {
        // Mroczny, gardłowy pomruk wroga.
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(320, t);
        lp.frequency.exponentialRampToValueAtTime(160, t + 0.95);
        lp.Q.value = 1.4;
        lp.connect(bus);
        nodes.push(lp);
        oscTone('sawtooth', 62, 0.16, 0.05, 0.9, {
          endFreq: 41,
          dest: lp,
        });
        oscTone('sawtooth', 93, 0.07, 0.07, 0.8, {
          endFreq: 58,
          start: t + 0.03,
          dest: lp,
          detune: 12,
        });
        noiseTone('lowpass', 340, 1.2, 0.11, 0.05, 0.85, {
          sweepTo: 140,
          dest: lp,
        });
        break;
      }
      case 'bell': {
        // Odległy, rozkołysany dzwon (nieharmoniczne partiale).
        const partials: Array<[number, number, number]> = [
          [196, 0.13, 2.9],
          [392, 0.075, 2.3],
          [587.3, 0.05, 1.7],
          [784, 0.03, 1.25],
          [1046, 0.016, 0.9],
        ];
        for (const [freq, peak, decay] of partials) {
          oscTone('sine', freq * 1.004, peak, 0.012, decay, {
            endFreq: freq,
            detune: (freq % 3) - 1,
          });
        }
        noiseTone('bandpass', 920, 2.2, 0.055, 0.004, 0.13, {
          sweepTo: 260,
        });
        break;
      }
      case 'creak':
      default: {
        // Odległe skrzypienie drewna: dwa zgrzyty z opadającym tonem.
        const bp1 = ctx.createBiquadFilter();
        bp1.type = 'bandpass';
        bp1.frequency.value = 620;
        bp1.Q.value = 3.5;
        bp1.connect(bus);
        nodes.push(bp1);
        oscTone('triangle', 175, 0.1, 0.05, 0.5, {
          endFreq: 118,
          dest: bp1,
        });
        oscTone('sawtooth', 172, 0.04, 0.07, 0.44, {
          endFreq: 112,
          start: t + 0.02,
          dest: bp1,
          detune: 9,
        });
        noiseTone('bandpass', 720, 4.2, 0.075, 0.06, 0.55, {
          sweepTo: 380,
        });
        oscTone('triangle', 148, 0.06, 0.05, 0.4, {
          endFreq: 102,
          start: t + 0.32,
          dest: bp1,
        });
        break;
      }
    }

    const cleanup = (): void => {
      for (const src of sources) {
        try {
          src.onended = null;
        } catch {
          /* ignore */
        }
      }
      for (const node of nodes) {
        try {
          node.disconnect();
        } catch {
          /* ignore */
        }
      }
    };

    if (lastSrc) {
      (lastSrc as AudioScheduledSourceNode).onended = cleanup;
    } else {
      cleanup();
    }
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Sonar / latarnia
  // ───────────────────────────────────────────────────────────────────────────

  /**
   * Mosiężny gong sonaru z opóźnionym echem. `strength` 0..1 steruje głośnością,
   * jasnością i ilością pogłosu.
   */
  playSonarPing(strength = 0.7): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const s = clamp(strength, 0.05, 1);
    const t = ctx.currentTime + 0.012;
    const base = (TONALITIES[this.region] ?? TONALITIES.stary_przyplaw).root * 4;

    const bus = ctx.createGain();
    bus.gain.value = 0.24 + s * 0.34;
    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = 1500 + s * 2800;
    tone.Q.value = 0.6;
    bus.connect(tone);
    tone.connect(this.master);
    this.sendToReverb(tone, 0.5 + s * 0.28);

    const partials: Array<[ratio: number, gain: number, decay: number]> = [
      [1.0, 0.34, 3.8],
      [1.5, 0.2, 3.0],
      [2.02, 0.16, 2.4],
      [2.74, 0.12, 1.9],
      [3.56, 0.085, 1.35],
      [4.93, 0.06, 0.95],
      [6.31, 0.04, 0.62],
    ];
    for (const [ratio, gain, decay] of partials) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      const freq = base * ratio;
      osc.frequency.setValueAtTime(freq * 1.009, t);
      osc.frequency.exponentialRampToValueAtTime(freq, t + 0.12);
      const env = ctx.createGain();
      const peak = Math.max(0.0002, gain * (0.6 + 0.4 * s));
      env.gain.setValueAtTime(0.0001, t);
      env.gain.exponentialRampToValueAtTime(peak, t + 0.007 + ratio * 0.002);
      env.gain.exponentialRampToValueAtTime(0.0001, t + decay * (0.78 + 0.35 * s));
      osc.connect(env);
      env.connect(bus);
      osc.start(t);
      osc.stop(t + decay * 1.25 + 0.1);
    }

    // Ciepłe, niskie ciało dzwonu.
    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(base * 0.5, t);
    const subEnv = ctx.createGain();
    subEnv.gain.setValueAtTime(0.0001, t);
    subEnv.gain.exponentialRampToValueAtTime(0.14 * (0.5 + s * 0.5), t + 0.025);
    subEnv.gain.exponentialRampToValueAtTime(0.0001, t + 2.4);
    sub.connect(subEnv);
    subEnv.connect(bus);
    sub.start(t);
    sub.stop(t + 2.5);

    // Uderzenie w mosiądz.
    const strike = this.noiseBurst(ctx, t, {
      type: 'bandpass',
      freq: clamp(base * 2.8 + rand(-120, 160), 600, 4200),
      q: 1.8,
      gain: 0.13 + s * 0.08,
      attack: 0.003,
      decay: 0.075,
    });
    if (strike) strike.connect(bus);

    // Opóźnione echo: linia delay z tłumionym sprzężeniem zwrotnym.
    const delay = ctx.createDelay(1.2);
    delay.delayTime.value = 0.34 + s * 0.06;
    const echoLp = ctx.createBiquadFilter();
    echoLp.type = 'lowpass';
    echoLp.frequency.value = 1150 + s * 900;
    const feedback = ctx.createGain();
    feedback.gain.value = 0.3 + s * 0.13;
    const echoOut = ctx.createGain();
    echoOut.gain.value = 0.26 + s * 0.26;
    tone.connect(delay);
    delay.connect(echoLp);
    echoLp.connect(feedback);
    feedback.connect(delay);
    echoLp.connect(echoOut);
    echoOut.connect(this.master);
    this.sendToReverb(echoOut, 0.5);

    // Po wybrzmieniu echa odłącz pętlę delay → echoLp → feedback, żeby nie
    // zostawała w grafie audio i nie podbijała CPU przy kolejnych pulsach.
    setTimeout(() => {
      for (const node of [delay, echoLp, feedback, echoOut]) {
        try {
          node.disconnect();
        } catch {
          /* ignore */
        }
      }
    }, 3800);
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Kroki
  // ───────────────────────────────────────────────────────────────────────────

  /** Krótki, naturalny krok zależny od podłoża. */
  playFootstep(surface: Surface = 'mud'): void {
    const ctx = this.getContext();
    if (!ctx) return;
    this.stepFlip = !this.stepFlip;
    const t = ctx.currentTime + 0.006;
    const vary = this.stepFlip ? 1 : 0.93;
    const jitter = rand(0.94, 1.07);

    switch (surface) {
      case 'wood': {
        // Głuchy stuk + skrzypnięcie deski.
        this.toneBlip(ctx, t, 92 * vary * jitter, 0.085, 0.11, 'sine', 0.004, 62);
        const knock = this.noiseBurst(ctx, t, {
          type: 'bandpass',
          freq: 520 * vary * jitter,
          q: 2.6,
          gain: 0.075,
          attack: 0.002,
          decay: 0.045,
        });
        if (knock) {
          knock.connect(this.master);
          this.sendToReverb(knock, 0.08);
        }
        const creak = this.noiseBurst(ctx, t + 0.012, {
          type: 'bandpass',
          freq: 1350 * jitter,
          q: 8,
          gain: 0.028,
          attack: 0.018,
          decay: 0.07,
        });
        if (creak) {
          creak.connect(this.master);
          this.sendToReverb(creak, 0.12);
        }
        break;
      }
      case 'mud': {
        // Mlasnięcie: niski, wilgotny szum + krótki glut.
        const squelch = this.noiseBurst(ctx, t, {
          type: 'lowpass',
          freq: 340 * vary,
          q: 1.1,
          gain: 0.15,
          attack: 0.006,
          decay: 0.14,
          sweepTo: 130,
        });
        if (squelch) squelch.connect(this.master);
        const wet = this.noiseBurst(ctx, t + 0.008, {
          type: 'bandpass',
          freq: 680 * vary * jitter,
          q: 1.7,
          gain: 0.055,
          attack: 0.008,
          decay: 0.11,
          sweepTo: 260,
        });
        if (wet) {
          wet.connect(this.master);
          this.sendToReverb(wet, 0.07);
        }
        this.toneBlip(ctx, t, 62 * jitter, 0.065, 0.06, 'sine', 0.005, 44);
        break;
      }
      case 'water': {
        // Plusk: szum z opadającym pasmem + kropelka.
        const splash = this.noiseBurst(ctx, t, {
          type: 'bandpass',
          freq: 980 * vary * jitter,
          q: 0.9,
          gain: 0.11,
          attack: 0.004,
          decay: 0.2,
          sweepTo: 420,
        });
        if (splash) {
          splash.connect(this.master);
          this.sendToReverb(splash, 0.2);
        }
        const fizz = this.noiseBurst(ctx, t + 0.02, {
          type: 'highpass',
          freq: 2600,
          q: 0.6,
          gain: 0.038,
          attack: 0.01,
          decay: 0.12,
        });
        if (fizz) fizz.connect(this.master);
        const drop = ctx.createOscillator();
        drop.type = 'sine';
        drop.frequency.setValueAtTime(760 * vary * jitter, t + 0.035);
        drop.frequency.exponentialRampToValueAtTime(380 * vary, t + 0.12);
        const dg = ctx.createGain();
        dg.gain.setValueAtTime(0.0001, t + 0.035);
        dg.gain.exponentialRampToValueAtTime(0.035, t + 0.045);
        dg.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);
        drop.connect(dg);
        dg.connect(this.master);
        this.sendToReverb(dg, 0.2);
        drop.start(t + 0.035);
        drop.stop(t + 0.17);
        break;
      }
      case 'salt': {
        // Chrupanie: trzy ziarniste trzaski + głuchy stęp.
        const grains: Array<[delay: number, freq: number, gain: number, decay: number]> = [
          [0, 1750 * jitter, 0.085, 0.055],
          [0.024, 2350 * vary, 0.065, 0.045],
          [0.052, 1450 * jitter, 0.05, 0.07],
        ];
        for (const [delay, freq, gain, decay] of grains) {
          const crunch = this.noiseBurst(ctx, t + delay, {
            type: 'bandpass',
            freq,
            q: 1.1,
            gain,
            attack: 0.002,
            decay,
            sweepTo: freq * 0.72,
          });
          if (crunch) {
            crunch.connect(this.master);
            this.sendToReverb(crunch, 0.1);
          }
        }
        this.toneBlip(ctx, t, 128 * vary, 0.065, 0.055, 'sine', 0.003, 82);
        break;
      }
    }
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Wydarzenia fabularne
  // ───────────────────────────────────────────────────────────────────────────

  /** Głęboki dzwon + szum odpływającej wody (aktywacja śluzy / nowy poziom wody). */
  playWaterRecede(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const t = ctx.currentTime + 0.015;

    // Dzwon: niski, przeciągły, z żałobnym rozstrojeniem.
    const bellBus = ctx.createGain();
    bellBus.gain.value = 0.66;
    const bellLp = ctx.createBiquadFilter();
    bellLp.type = 'lowpass';
    bellLp.frequency.setValueAtTime(2200, t);
    bellLp.frequency.exponentialRampToValueAtTime(520, t + 5.5);
    bellBus.connect(bellLp);
    bellLp.connect(this.master);
    this.sendToReverb(bellLp, 0.75);

    const base = 65.41;
    const partials: Array<[ratio: number, gain: number, decay: number]> = [
      [1.0, 0.42, 7.5],
      [2.0, 0.24, 5.8],
      [2.74, 0.17, 4.2],
      [3.76, 0.11, 2.8],
      [5.18, 0.075, 1.9],
      [6.62, 0.045, 1.25],
    ];
    for (const [ratio, gain, decay] of partials) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      const freq = base * ratio;
      osc.frequency.setValueAtTime(freq * 1.006, t);
      osc.frequency.exponentialRampToValueAtTime(freq, t + 0.16);
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.exponentialRampToValueAtTime(gain, t + 0.016 + ratio * 0.004);
      env.gain.exponentialRampToValueAtTime(0.0001, t + decay);
      osc.connect(env);
      env.connect(bellBus);
      osc.start(t);
      osc.stop(t + decay + 0.15);
    }

    // Miotełkowe uderzenie w serce dzwonu.
    const thud = this.noiseBurst(ctx, t, {
      type: 'lowpass',
      freq: 520,
      q: 0.7,
      gain: 0.17,
      attack: 0.004,
      decay: 0.22,
      sweepTo: 140,
    });
    if (thud) thud.connect(bellBus);

    // Odpływ: szum z opadającym pasmem, narastający i gasnący.
    const drain = ctx.createBufferSource();
    drain.buffer = this.noiseBuffer;
    drain.loop = true;
    const drainBp = ctx.createBiquadFilter();
    drainBp.type = 'bandpass';
    drainBp.Q.value = 0.7;
    drainBp.frequency.setValueAtTime(1250, t + 0.25);
    drainBp.frequency.exponentialRampToValueAtTime(150, t + 4.4);
    const drainGain = ctx.createGain();
    drainGain.gain.setValueAtTime(0.0001, t);
    drainGain.gain.exponentialRampToValueAtTime(0.17, t + 0.9);
    drainGain.gain.setValueAtTime(0.17, t + 1.6);
    drainGain.gain.exponentialRampToValueAtTime(0.0001, t + 4.6);
    drain.connect(drainBp);
    drainBp.connect(drainGain);
    drainGain.connect(this.master);
    this.sendToReverb(drainGain, 0.38);
    drain.start(t);
    drain.stop(t + 4.8);

    // Niski pomruk ustępującej wody.
    const rumble = ctx.createBufferSource();
    rumble.buffer = this.noiseBuffer;
    rumble.loop = true;
    rumble.playbackRate.value = 0.55;
    const rumbleLp = ctx.createBiquadFilter();
    rumbleLp.type = 'lowpass';
    rumbleLp.frequency.setValueAtTime(420, t);
    rumbleLp.frequency.exponentialRampToValueAtTime(110, t + 4.8);
    const rumbleGain = ctx.createGain();
    rumbleGain.gain.setValueAtTime(0.0001, t);
    rumbleGain.gain.exponentialRampToValueAtTime(0.2, t + 0.6);
    rumbleGain.gain.exponentialRampToValueAtTime(0.0001, t + 5.0);
    rumble.connect(rumbleLp);
    rumbleLp.connect(rumbleGain);
    rumbleGain.connect(this.master);
    rumble.start(t);
    rumble.stop(t + 5.2);

    // Opadający ton — jakby poziom wody dosłownie się obniżał.
    const gliss = ctx.createOscillator();
    gliss.type = 'sine';
    gliss.frequency.setValueAtTime(138, t + 0.2);
    gliss.frequency.exponentialRampToValueAtTime(48, t + 4.1);
    const glissGain = ctx.createGain();
    glissGain.gain.setValueAtTime(0.0001, t + 0.2);
    glissGain.gain.exponentialRampToValueAtTime(0.055, t + 0.8);
    glissGain.gain.exponentialRampToValueAtTime(0.0001, t + 4.2);
    gliss.connect(glissGain);
    glissGain.connect(this.master);
    this.sendToReverb(glissGain, 0.4);
    gliss.start(t + 0.2);
    gliss.stop(t + 4.4);
  }

  /** Delikatny, papierowo-metaliczny sygnał znalezionej poszlaki. */
  playClueFound(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const t = ctx.currentTime + 0.012;
    const root = (TONALITIES[this.region] ?? TONALITIES.stary_przyplaw).root;

    // Papierowy szelest.
    const paper = this.noiseBurst(ctx, t, {
      type: 'highpass',
      freq: 2600,
      q: 0.6,
      gain: 0.05,
      attack: 0.02,
      decay: 0.2,
      sweepTo: 4200,
    });
    if (paper) {
      paper.connect(this.master);
      this.sendToReverb(paper, 0.15);
    }

    // Trzy miękkie dzwonki (kwinta + oktawa).
    const notes: Array<[freq: number, delay: number, gain: number, decay: number, type: OscillatorType]> = [
      [root * 3, 0.0, 0.13, 1.6, 'sine'],
      [root * 4.5, 0.085, 0.105, 1.5, 'sine'],
      [root * 6, 0.175, 0.075, 1.8, 'triangle'],
    ];
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2800;
    lp.connect(this.master);
    this.sendToReverb(lp, 0.55);
    for (const [freq, delay, gain, decay, type] of notes) {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.value = freq;
      const env = ctx.createGain();
      const start = t + delay;
      env.gain.setValueAtTime(0.0001, start);
      env.gain.exponentialRampToValueAtTime(gain, start + 0.016);
      env.gain.exponentialRampToValueAtTime(0.0001, start + decay);
      osc.connect(env);
      env.connect(lp);
      osc.start(start);
      osc.stop(start + decay + 0.08);
    }
  }

  /** Ciepły, rozwiązany akord + pieczęć — złożone zeznanie. */
  playTestimonySolved(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const t = ctx.currentTime + 0.012;
    const root = (TONALITIES[this.region] ?? TONALITIES.stary_przyplaw).root * 2;

    const bus = ctx.createGain();
    bus.gain.value = 0.9;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1900;
    lp.Q.value = 0.5;
    bus.connect(lp);
    lp.connect(this.master);
    this.sendToReverb(lp, 0.68);

    // Akord: pryma, kwinta, oktawa, duodecyma + czysta tercja wielka.
    const chord: Array<[ratio: number, gain: number, delay: number, decay: number, type: OscillatorType]> = [
      [1.0, 0.16, 0.0, 2.9, 'sine'],
      [1.5, 0.11, 0.11, 2.6, 'sine'],
      [2.0, 0.095, 0.21, 2.3, 'triangle'],
      [2.5, 0.062, 0.3, 2.0, 'sine'],
      [3.0, 0.06, 0.4, 2.4, 'sine'],
    ];
    for (const [ratio, gain, delay, decay, type] of chord) {
      const osc = ctx.createOscillator();
      osc.type = type;
      const freq = root * ratio;
      osc.frequency.setValueAtTime(freq * 0.998, t + delay);
      osc.frequency.exponentialRampToValueAtTime(freq, t + delay + 0.28);
      const env = ctx.createGain();
      const start = t + delay;
      env.gain.setValueAtTime(0.0001, start);
      env.gain.exponentialRampToValueAtTime(gain, start + 0.06);
      env.gain.exponentialRampToValueAtTime(0.0001, start + decay);
      osc.connect(env);
      env.connect(bus);
      osc.start(start);
      osc.stop(start + decay + 0.1);
    }

    // Pieczęć: niski stempel i szelest laku.
    this.toneBlip(ctx, t, 74, 0.32, 0.2, 'sine', 0.006, 48).connect(bus);
    const wax = this.noiseBurst(ctx, t, {
      type: 'lowpass',
      freq: 700,
      q: 1.4,
      gain: 0.08,
      attack: 0.004,
      decay: 0.1,
      sweepTo: 220,
    });
    if (wax) wax.connect(bus);

    // Wysoki, odległy błysk.
    const shimmer = ctx.createOscillator();
    shimmer.type = 'sine';
    shimmer.frequency.setValueAtTime(root * 6, t + 0.42);
    shimmer.frequency.exponentialRampToValueAtTime(root * 6.02, t + 2.8);
    const sg = ctx.createGain();
    sg.gain.setValueAtTime(0.0001, t + 0.42);
    sg.gain.exponentialRampToValueAtTime(0.03, t + 0.6);
    sg.gain.exponentialRampToValueAtTime(0.0001, t + 3.0);
    shimmer.connect(sg);
    sg.connect(bus);
    shimmer.start(t + 0.42);
    shimmer.stop(t + 3.1);
  }

  /** Krótki, mechaniczny klik interfejsu (przycisk, zakładka, wybór). */
  playUiClick(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const t = ctx.currentTime + 0.004;

    const click = this.noiseBurst(ctx, t, {
      type: 'highpass',
      freq: 1900,
      q: 0.8,
      gain: 0.055,
      attack: 0.001,
      decay: 0.018,
    });
    if (click) click.connect(this.master);

    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1150, t);
    osc.frequency.exponentialRampToValueAtTime(640, t + 0.03);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(0.05, t + 0.003);
    env.gain.exponentialRampToValueAtTime(0.0001, t + 0.048);
    osc.connect(env);
    env.connect(this.master);
    osc.start(t);
    osc.stop(t + 0.06);
  }

  /** Mechaniczny klik migawki aparatu Zenit-E (podwójna kurtyna + naciąg sprężyny). */
  playCameraShutter(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const t = ctx.currentTime + 0.004;

    // Pierwszy klik: zwolnienie lustra.
    const mirror = this.noiseBurst(ctx, t, {
      type: 'bandpass',
      freq: 2100,
      q: 1.4,
      gain: 0.12,
      attack: 0.001,
      decay: 0.022,
    });
    if (mirror) mirror.connect(this.master);

    // Drugi klik: opadnięcie kurtyny migawki ~42 ms później.
    const curtain = this.noiseBurst(ctx, t + 0.042, {
      type: 'highpass',
      freq: 1600,
      q: 0.9,
      gain: 0.1,
      attack: 0.001,
      decay: 0.028,
    });
    if (curtain) curtain.connect(this.master);

    // Metaliczny rezonans obudowy.
    const body = ctx.createOscillator();
    body.type = 'triangle';
    body.frequency.setValueAtTime(460, t);
    body.frequency.exponentialRampToValueAtTime(190, t + 0.055);
    const bodyEnv = ctx.createGain();
    bodyEnv.gain.setValueAtTime(0.0001, t);
    bodyEnv.gain.exponentialRampToValueAtTime(0.08, t + 0.003);
    bodyEnv.gain.exponentialRampToValueAtTime(0.0001, t + 0.065);
    body.connect(bodyEnv);
    bodyEnv.connect(this.master);
    body.start(t);
    body.stop(t + 0.08);
    this.sendToReverb(bodyEnv, 0.14);
  }

  /** Krótki trzask winylu i archiwalna melodia ze starego gramofonu. */
  playGramophoneNote(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const t = ctx.currentTime + 0.01;

    // Trzask igły na szelaku.
    const crackle = this.noiseBurst(ctx, t, {
      type: 'bandpass',
      freq: 2800,
      q: 1.1,
      gain: 0.05,
      attack: 0.002,
      decay: 0.035,
    });
    if (crackle) crackle.connect(this.master);

    // Krótka, ciepła fraza walcowa przez filtr „tuby” gramofonu.
    const horn = ctx.createBiquadFilter();
    horn.type = 'bandpass';
    horn.frequency.value = 1150;
    horn.Q.value = 1.4;
    const hornGain = ctx.createGain();
    hornGain.gain.value = 0.085;
    horn.connect(hornGain);
    hornGain.connect(this.master);
    this.sendToReverb(hornGain, 0.32);

    const notes = [392.0, 466.16, 523.25, 466.16];
    notes.forEach((freq, i) => {
      const start = t + 0.06 + i * 0.28;
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, start);
      osc.detune.value = (Math.random() - 0.5) * 14;
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, start);
      env.gain.exponentialRampToValueAtTime(0.24, start + 0.025);
      env.gain.exponentialRampToValueAtTime(0.0001, start + 0.27);
      osc.connect(env);
      env.connect(horn);
      osc.start(start);
      osc.stop(start + 0.3);
    });
  }

  /** Telegraficzny tik — do transkrypcji ech i efektu telegrafu. */
  playMorseTick(duration = 0.038): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const t = ctx.currentTime + 0.004;
    const dur = clamp(duration, 0.015, 0.3);
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = 760 + rand(-18, 18);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 850;
    bp.Q.value = 1.6;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(0.055, t + 0.004);
    env.gain.setValueAtTime(0.055, Math.max(t + 0.005, t + dur - 0.006));
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(bp);
    bp.connect(env);
    env.connect(this.master);
    this.sendToReverb(env, 0.12);
    osc.start(t);
    osc.stop(t + dur + 0.03);
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Faza 3: dźwięki walki i progresji
  // ───────────────────────────────────────────────────────────────────────────

  /** Atak bronią: łom (świst + brzęk), błysk latarni, rakietnica, harpun. */
  playWeaponAttack(weaponId: WeaponId): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const t = ctx.currentTime + 0.008;

    switch (weaponId) {
      case 'lom': {
        const whoosh = this.noiseBurst(ctx, t, {
          type: 'bandpass',
          freq: 900,
          q: 1.1,
          gain: 0.085,
          attack: 0.035,
          decay: 0.18,
          sweepTo: 2400,
        });
        if (whoosh) {
          whoosh.connect(this.master);
          this.sendToReverb(whoosh, 0.25);
        }
        const base = 310 + rand(-10, 10);
        const ratios = [1, 1.48, 2.13, 2.92, 3.8, 5.1];
        const gains = [0.12, 0.08, 0.065, 0.045, 0.03, 0.02];
        const decays = [0.42, 0.34, 0.28, 0.22, 0.16, 0.1];
        ratios.forEach((ratio, i) => {
          const osc = ctx.createOscillator();
          osc.type = 'triangle';
          const f = base * ratio;
          osc.frequency.setValueAtTime(f * 1.02, t);
          osc.frequency.exponentialRampToValueAtTime(f, t + 0.06);
          const env = ctx.createGain();
          env.gain.setValueAtTime(0.0001, t);
          env.gain.exponentialRampToValueAtTime(gains[i], t + 0.006);
          env.gain.exponentialRampToValueAtTime(0.0001, t + decays[i]);
          osc.connect(env);
          env.connect(this.master);
          this.sendToReverb(env, 0.32);
          osc.start(t);
          osc.stop(t + decays[i] + 0.05);
        });
        this.toneBlip(ctx, t, 96, 0.14, 0.08, 'sine', 0.004, 58);
        break;
      }

      case 'lampa_blysk': {
        // Głęboki wybuch światła: sub-opadanie, jasny błysk i szklane partiale.
        const sub = ctx.createOscillator();
        sub.type = 'sine';
        sub.frequency.setValueAtTime(118, t);
        sub.frequency.exponentialRampToValueAtTime(38, t + 0.55);
        const sg = ctx.createGain();
        sg.gain.setValueAtTime(0.0001, t);
        sg.gain.exponentialRampToValueAtTime(0.32, t + 0.02);
        sg.gain.exponentialRampToValueAtTime(0.0001, t + 0.8);
        sub.connect(sg);
        sg.connect(this.master);
        this.sendToReverb(sg, 0.25);
        sub.start(t);
        sub.stop(t + 0.85);

        const burst = this.noiseBurst(ctx, t, {
          type: 'bandpass',
          freq: 1500,
          q: 0.7,
          gain: 0.14,
          attack: 0.003,
          decay: 0.26,
          sweepTo: 4500,
        });
        if (burst) {
          burst.connect(this.master);
          this.sendToReverb(burst, 0.55);
        }
        [1318.5, 1661.2, 2217.5, 2793.8].forEach((f, i) => {
          const osc = ctx.createOscillator();
          osc.type = 'sine';
          const st = t + 0.02 + i * 0.012;
          osc.frequency.setValueAtTime(f, st);
          const env = ctx.createGain();
          env.gain.setValueAtTime(0.0001, st);
          env.gain.exponentialRampToValueAtTime([0.055, 0.042, 0.03, 0.02][i], st + 0.022 + i * 0.01);
          env.gain.exponentialRampToValueAtTime(0.0001, st + 2.2 + i * 0.3);
          osc.connect(env);
          env.connect(this.master);
          this.sendToReverb(env, 0.8);
          osc.start(st);
          osc.stop(st + 3.1);
        });
        this.toneBlip(ctx, t + 0.06, 740, 0.18, 0.035, 'triangle', 0.004, 1480);
        break;
      }

      case 'rakietnica': {
        // Trzask zapłonu, niski odrzut i świst wznoszącej się flary.
        const crack = this.noiseBurst(ctx, t, {
          type: 'bandpass',
          freq: 2200,
          q: 0.8,
          gain: 0.17,
          attack: 0.002,
          decay: 0.09,
          sweepTo: 900,
        });
        if (crack) {
          crack.connect(this.master);
          this.sendToReverb(crack, 0.3);
        }
        this.toneBlip(ctx, t, 150, 0.16, 0.2, 'triangle', 0.003, 55);

        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(420, t + 0.03);
        osc.frequency.exponentialRampToValueAtTime(1850, t + 0.38);
        osc.frequency.exponentialRampToValueAtTime(1100, t + 0.95);
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 1400;
        bp.Q.value = 1.2;
        const env = ctx.createGain();
        env.gain.setValueAtTime(0.0001, t + 0.03);
        env.gain.exponentialRampToValueAtTime(0.05, t + 0.09);
        env.gain.exponentialRampToValueAtTime(0.0001, t + 1.05);
        osc.connect(bp);
        bp.connect(env);
        env.connect(this.master);
        this.sendToReverb(env, 0.4);
        osc.start(t + 0.03);
        osc.stop(t + 1.12);

        const hiss = this.noiseBurst(ctx, t + 0.03, {
          type: 'highpass',
          freq: 1400,
          q: 0.7,
          gain: 0.07,
          attack: 0.05,
          decay: 0.75,
          sweepTo: 3200,
        });
        if (hiss) {
          hiss.connect(this.master);
          this.sendToReverb(hiss, 0.3);
        }
        break;
      }

      case 'harpun':
      default: {
        // Metaliczny trzask mechanizmu, brzęk grota i świst liny.
        this.toneBlip(ctx, t, 180, 0.12, 0.16, 'triangle', 0.003, 70);
        const twang = this.noiseBurst(ctx, t, {
          type: 'bandpass',
          freq: 1800,
          q: 2.4,
          gain: 0.13,
          attack: 0.002,
          decay: 0.06,
          sweepTo: 700,
        });
        if (twang) {
          twang.connect(this.master);
          this.sendToReverb(twang, 0.25);
        }
        [523, 781, 1187, 1633, 2380].forEach((f, i) => {
          const osc = ctx.createOscillator();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(f * 1.025, t);
          osc.frequency.exponentialRampToValueAtTime(f, t + 0.08);
          const env = ctx.createGain();
          const peak = [0.085, 0.06, 0.04, 0.028, 0.018][i];
          env.gain.setValueAtTime(0.0001, t);
          env.gain.exponentialRampToValueAtTime(peak, t + 0.006);
          env.gain.exponentialRampToValueAtTime(0.0001, t + 0.75 + i * 0.15);
          osc.connect(env);
          env.connect(this.master);
          this.sendToReverb(env, 0.45);
          osc.start(t);
          osc.stop(t + 1.4);
        });
        const whoosh = this.noiseBurst(ctx, t + 0.02, {
          type: 'bandpass',
          freq: 700,
          q: 1.4,
          gain: 0.08,
          attack: 0.025,
          decay: 0.34,
          sweepTo: 2800,
        });
        if (whoosh) {
          whoosh.connect(this.master);
          this.sendToReverb(whoosh, 0.3);
        }
        this.toneBlip(ctx, t, 74, 0.16, 0.12, 'sine', 0.003, 44);
        break;
      }
    }
  }

  /** Trafienie przeciwnika: wilgotny cios, chrzęst soli, cięższy przy `heavy`. */
  playEnemyHit(heavy = false): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const t = ctx.currentTime + 0.006;
    const k = heavy ? 1.35 : 1;
    this.toneBlip(ctx, t, heavy ? 68 : 86, 0.16, 0.16 * k, 'sine', 0.003, heavy ? 38 : 48);

    const thud = this.noiseBurst(ctx, t, {
      type: 'lowpass',
      freq: heavy ? 420 : 560,
      q: 0.9,
      gain: 0.14 * k,
      attack: 0.004,
      decay: heavy ? 0.2 : 0.14,
      sweepTo: 110,
    });
    if (thud) {
      thud.connect(this.master);
      this.sendToReverb(thud, 0.16);
    }
    const crunch = this.noiseBurst(ctx, t + 0.012, {
      type: 'bandpass',
      freq: heavy ? 1100 : 1650,
      q: 1.3,
      gain: 0.055 * k,
      attack: 0.003,
      decay: 0.075,
      sweepTo: 650,
    });
    if (crunch) {
      crunch.connect(this.master);
      this.sendToReverb(crunch, 0.12);
    }
    if (heavy) {
      this.toneBlip(ctx, t + 0.01, 190, 0.28, 0.065, 'triangle', 0.008, 95);
    }
  }

  /** Obrażenia gracza: głuchy cios, krótki dzwon w uszach i opadający oddech. */
  playPlayerHurt(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const t = ctx.currentTime + 0.005;
    this.toneBlip(ctx, t, 74, 0.3, 0.24, 'sine', 0.004, 40);

    const thud = this.noiseBurst(ctx, t, {
      type: 'lowpass',
      freq: 520,
      q: 0.8,
      gain: 0.17,
      attack: 0.004,
      decay: 0.16,
      sweepTo: 100,
    });
    if (thud) {
      thud.connect(this.master);
      this.sendToReverb(thud, 0.18);
    }

    const ring = ctx.createOscillator();
    ring.type = 'sine';
    ring.frequency.setValueAtTime(1760, t);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.032, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
    ring.connect(g);
    g.connect(this.master);
    this.sendToReverb(g, 0.3);
    ring.start(t);
    ring.stop(t + 1);

    this.toneBlip(ctx, t + 0.08, 132, 0.4, 0.07, 'triangle', 0.02, 92);
  }

  /** Pokonanie zjawiska: rozsypywanie soli i cichy, żałobny akord D-moll. */
  playEnemyDefeated(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const t = ctx.currentTime + 0.01;

    for (let i = 0; i < 7; i++) {
      const tt = t + i * rand(0.035, 0.075);
      const salt = this.noiseBurst(ctx, tt, {
        type: 'bandpass',
        freq: rand(1500, 3400),
        q: rand(1.2, 3),
        gain: rand(0.025, 0.06) * (1 - i / 10),
        attack: 0.004,
        decay: rand(0.07, 0.16),
        sweepTo: rand(700, 1800),
      });
      if (salt) {
        salt.connect(this.master);
        this.sendToReverb(salt, 0.25);
      }
    }

    const root = 146.83; // D3
    [1, 1.5, 2.378].forEach((ratio, i) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = root * ratio;
      const env = ctx.createGain();
      const st = t + 0.1 + i * 0.07;
      const peak = [0.07, 0.05, 0.04][i];
      env.gain.setValueAtTime(0.0001, st);
      env.gain.exponentialRampToValueAtTime(peak, st + 0.06);
      env.gain.exponentialRampToValueAtTime(0.0001, st + 2.6 + i * 0.3);
      osc.connect(env);
      env.connect(this.master);
      this.sendToReverb(env, 0.65);
      osc.start(st);
      osc.stop(st + 3.3);
    });
    this.toneBlip(ctx, t, 92, 0.25, 0.09, 'sine', 0.006, 58);
  }

  /** Awans: ciepły, mosiężny akord D-dur z dzwonem i jasnym błyskiem. */
  playLevelUp(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const t = ctx.currentTime + 0.02;

    const bus = ctx.createGain();
    bus.gain.value = 0.9;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(900, t);
    lp.frequency.exponentialRampToValueAtTime(2600, t + 0.9);
    lp.Q.value = 0.5;
    bus.connect(lp);
    lp.connect(this.master);
    this.sendToReverb(lp, 0.6);

    const notes = [146.83, 220, 293.66, 369.99, 440];
    const delays = [0, 0.09, 0.18, 0.28, 0.4];
    const gains = [0.1, 0.085, 0.075, 0.06, 0.05];
    notes.forEach((f, i) => {
      const st = t + delays[i];
      const dur = 3.2 - i * 0.25;
      const osc = ctx.createOscillator();
      osc.type = i < 2 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(f * 0.995, st);
      osc.frequency.exponentialRampToValueAtTime(f, st + 0.25);
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, st);
      env.gain.exponentialRampToValueAtTime(gains[i], st + 0.09);
      env.gain.exponentialRampToValueAtTime(0.0001, st + dur);
      osc.connect(env);
      env.connect(bus);
      osc.start(st);
      osc.stop(st + dur + 0.1);

      const harmonic = ctx.createOscillator();
      harmonic.type = 'sine';
      harmonic.frequency.value = f * 2;
      const hg = ctx.createGain();
      hg.gain.setValueAtTime(0.0001, st);
      hg.gain.exponentialRampToValueAtTime(0.024, st + 0.08);
      hg.gain.exponentialRampToValueAtTime(0.0001, st + dur * 0.6);
      harmonic.connect(hg);
      hg.connect(bus);
      harmonic.start(st);
      harmonic.stop(st + dur + 0.1);
    });

    this.toneBlip(ctx, t + 0.05, 73.42, 0.9, 0.16, 'sine', 0.02, 55);

    const shimmer = this.noiseBurst(ctx, t + 0.35, {
      type: 'highpass',
      freq: 2600,
      q: 0.6,
      gain: 0.03,
      attack: 0.1,
      decay: 0.9,
    });
    if (shimmer) {
      shimmer.connect(this.master);
      this.sendToReverb(shimmer, 0.6);
    }
  }

  /** Zioła: szelest papieru, dwa miękkie dzwonki i ciepły oddech ulgi. */
  playHeal(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const t = ctx.currentTime + 0.01;

    const rustle = this.noiseBurst(ctx, t, {
      type: 'highpass',
      freq: 2300,
      q: 0.7,
      gain: 0.045,
      attack: 0.03,
      decay: 0.25,
      sweepTo: 3400,
    });
    if (rustle) {
      rustle.connect(this.master);
      this.sendToReverb(rustle, 0.2);
    }
    [587.33, 880].forEach((f, i) => {
      const st = t + 0.05 + i * 0.16;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = f;
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, st);
      env.gain.exponentialRampToValueAtTime(i === 0 ? 0.085 : 0.06, st + 0.03);
      env.gain.exponentialRampToValueAtTime(0.0001, st + 1.5 + i * 0.2);
      osc.connect(env);
      env.connect(this.master);
      this.sendToReverb(env, 0.55);
      osc.start(st);
      osc.stop(st + 1.8);
    });
    this.toneBlip(ctx, t, 146.83, 0.55, 0.055, 'sine', 0.05, 163);
  }

  /** Unik: krótki świst płaszcza i miękki obrót powietrza. */
  playDodge(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const t = ctx.currentTime + 0.008;
    const whoosh = this.noiseBurst(ctx, t, {
      type: 'bandpass',
      freq: 1200,
      q: 1.2,
      gain: 0.09,
      attack: 0.018,
      decay: 0.22,
      sweepTo: 420,
    });
    if (whoosh) {
      whoosh.connect(this.master);
      this.sendToReverb(whoosh, 0.2);
    }
    this.toneBlip(ctx, t, 86, 0.12, 0.065, 'sine', 0.004, 48);
    const cloth = this.noiseBurst(ctx, t + 0.02, {
      type: 'highpass',
      freq: 2200,
      q: 0.8,
      gain: 0.035,
      attack: 0.03,
      decay: 0.18,
      sweepTo: 1400,
    });
    if (cloth) cloth.connect(this.master);
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Faza 4: telegraf Morse'a, sejf, warsztat, odznaczenia
  // ───────────────────────────────────────────────────────────────────────────

  /** Czysty dźwięk klucza telegraficznego PKP (680 Hz): 90 ms kropka / 240 ms kreska. */
  playMorseTone(isDash: boolean): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const t = ctx.currentTime + 0.008;
    const dur = isDash ? 0.24 : 0.09;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(680, t);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 680;
    bp.Q.value = 2.4;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(0.11, t + 0.006);
    env.gain.setValueAtTime(0.11, Math.max(t + 0.007, t + dur - 0.01));
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(bp);
    bp.connect(env);
    env.connect(this.master);
    this.sendToReverb(env, 0.16);
    osc.start(t);
    osc.stop(t + dur + 0.03);
  }

  /** Metaliczne kliknięcie zapadki sejfu — głębsze i wyraźniejsze blisko celu. */
  playSafeClick(nearTarget: boolean): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const t = ctx.currentTime + 0.004;
    if (nearTarget) {
      const click = this.noiseBurst(ctx, t, {
        type: 'bandpass',
        freq: 920,
        q: 4.5,
        gain: 0.16,
        attack: 0.002,
        decay: 0.055,
        sweepTo: 420,
      });
      if (click) {
        click.connect(this.master);
        this.sendToReverb(click, 0.22);
      }
      this.toneBlip(ctx, t, 310, 0.085, 0.095, 'triangle', 0.002, 145);
      this.toneBlip(ctx, t + 0.022, 620, 0.05, 0.05, 'sine', 0.002, 480);
    } else {
      const click = this.noiseBurst(ctx, t, {
        type: 'bandpass',
        freq: 1950,
        q: 5.5,
        gain: 0.07,
        attack: 0.001,
        decay: 0.028,
        sweepTo: 1200,
      });
      if (click) click.connect(this.master);
      this.toneBlip(ctx, t, 760, 0.03, 0.032, 'triangle', 0.001, 460);
    }
  }

  /** Otwarcie sejfu: ciężkie rygle + ciepły akord sukcesu. */
  playSafeUnlock(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const t = ctx.currentTime + 0.01;
    // Ciężkie rygle (dwa zgrzyty i uderzenie)
    const slide = this.noiseBurst(ctx, t, {
      type: 'bandpass',
      freq: 280,
      q: 1.6,
      gain: 0.14,
      attack: 0.02,
      decay: 0.28,
      sweepTo: 130,
    });
    if (slide) {
      slide.connect(this.master);
      this.sendToReverb(slide, 0.3);
    }
    this.toneBlip(ctx, t + 0.08, 128, 0.18, 0.12, 'triangle', 0.004, 62);
    this.toneBlip(ctx, t + 0.22, 96, 0.24, 0.14, 'sine', 0.004, 48);
    // Akord sukcesu (mosiężne D-dur)
    const chord = [293.66, 369.99, 440.0, 587.33];
    chord.forEach((f, i) => {
      const st = t + 0.3 + i * 0.07;
      const osc = ctx.createOscillator();
      osc.type = i % 2 === 0 ? 'triangle' : 'sine';
      osc.frequency.value = f;
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, st);
      env.gain.exponentialRampToValueAtTime(0.07 - i * 0.008, st + 0.025);
      env.gain.exponentialRampToValueAtTime(0.0001, st + 1.35 + i * 0.15);
      osc.connect(env);
      env.connect(this.master);
      this.sendToReverb(env, 0.5);
      osc.start(st);
      osc.stop(st + 1.65);
    });
  }

  /** Warsztat polowy: brzęk mosiężnych narzędzi i szelest ziół / soli. */
  playCraft(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const t = ctx.currentTime + 0.008;
    const rustle = this.noiseBurst(ctx, t, {
      type: 'bandpass',
      freq: 2600,
      q: 1.1,
      gain: 0.065,
      attack: 0.015,
      decay: 0.2,
      sweepTo: 1600,
    });
    if (rustle) rustle.connect(this.master);
    this.toneBlip(ctx, t + 0.04, 1480, 0.18, 0.045, 'triangle', 0.002, 1390);
    this.toneBlip(ctx, t + 0.11, 1980, 0.22, 0.038, 'sine', 0.002, 1880);
    const clink = this.noiseBurst(ctx, t + 0.13, {
      type: 'highpass',
      freq: 3400,
      q: 1.5,
      gain: 0.04,
      attack: 0.003,
      decay: 0.09,
    });
    if (clink) {
      clink.connect(this.master);
      this.sendToReverb(clink, 0.24);
    }
  }

  /** Odznaczenie Instytutu: elegancki dwudźwięk mosiężny. */
  playAchievement(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const t = ctx.currentTime + 0.01;
    const notes = [440.0, 659.25];
    notes.forEach((f, idx) => {
      const st = t + idx * 0.16;
      const osc1 = ctx.createOscillator();
      osc1.type = 'triangle';
      osc1.frequency.value = f;
      const osc2 = ctx.createOscillator();
      osc2.type = 'sine';
      osc2.frequency.value = f * 2;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 1800;
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, st);
      env.gain.exponentialRampToValueAtTime(idx === 0 ? 0.085 : 0.1, st + 0.02);
      env.gain.exponentialRampToValueAtTime(0.0001, st + (idx === 0 ? 0.75 : 1.45));
      const g2 = ctx.createGain();
      g2.gain.value = 0.25;
      osc1.connect(lp);
      osc2.connect(g2);
      g2.connect(lp);
      lp.connect(env);
      env.connect(this.master);
      this.sendToReverb(env, 0.52);
      osc1.start(st);
      osc2.start(st);
      osc1.stop(st + 1.6);
      osc2.stop(st + 1.6);
    });
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Faza 6: dramatyczne efekty dźwiękowe WOW („Drugi Brzeg”)
  // ───────────────────────────────────────────────────────────────────────────

  /** Mrożący gwizd parowozu z 1947 r. z efektem Dopplera i stukotem kół. */
  playGhostTrainWhistle(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const t = ctx.currentTime + 0.02;

    // Trójgłosowy akord gwizdu parowozu (mroczny, lekko rozstrojony dysonans)
    const freqs = [311.13, 392.0, 466.16];
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1400, t);
    lp.frequency.exponentialRampToValueAtTime(720, t + 3.4);

    const bus = ctx.createGain();
    bus.gain.setValueAtTime(0.0001, t);
    bus.gain.exponentialRampToValueAtTime(0.14, t + 0.55);
    bus.gain.setValueAtTime(0.13, t + 1.85);
    bus.gain.exponentialRampToValueAtTime(0.0001, t + 3.5);
    lp.connect(bus);
    bus.connect(this.master);
    this.sendToReverb(bus, 0.85);

    freqs.forEach((base, i) => {
      const osc = ctx.createOscillator();
      osc.type = i === 1 ? 'sawtooth' : 'triangle';
      // Efekt Dopplera: narasta lekko przy zbliżaniu, potem opada o ~18%
      osc.frequency.setValueAtTime(base * 1.03, t);
      osc.frequency.exponentialRampToValueAtTime(base * 1.06, t + 1.25);
      osc.frequency.exponentialRampToValueAtTime(base * 0.84, t + 3.45);
      osc.detune.value = (i - 1) * 7;

      const g = ctx.createGain();
      g.gain.value = i === 1 ? 0.28 : 0.42;
      osc.connect(g);
      g.connect(lp);
      osc.start(t);
      osc.stop(t + 3.6);
    });

    // Para z zaworu
    const steam = this.noiseBurst(ctx, t, {
      type: 'bandpass',
      freq: 2200,
      q: 0.9,
      gain: 0.08,
      attack: 0.25,
      decay: 2.9,
      sweepTo: 650,
    });
    if (steam) {
      steam.connect(this.master);
      this.sendToReverb(steam, 0.72);
    }

    // Stukot kół na złączach szyn (ta-dam... ta-dam...)
    const hits = [0.2, 0.42, 0.92, 1.12, 1.62, 1.81, 2.34, 2.52, 3.05, 3.24];
    hits.forEach((offset, idx) => {
      const ht = t + offset;
      const vol = 0.095 * (1 - Math.abs(idx - 4.5) / 8);
      const clack = this.noiseBurst(ctx, ht, {
        type: 'bandpass',
        freq: idx % 2 === 0 ? 185 : 220,
        q: 2.4,
        gain: Math.max(0.02, vol),
        attack: 0.004,
        decay: 0.085,
        sweepTo: 95,
      });
      if (clack) {
        clack.connect(this.master);
        this.sendToReverb(clack, 0.35);
      }
      this.toneBlip(ctx, ht, idx % 2 === 0 ? 78 : 88, 0.09, vol * 0.65, 'triangle', 0.002, 42);
    });
  }

  /** Potężny, głęboki dzwon katedralny z długim rezonansem harmonicznym. */
  playCathedralBell(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const t = ctx.currentTime + 0.015;
    const root = 110.0; // Głębokie A2

    // Składowe nieharmoniczne prawdziwego dzwonu (hum, prime, tierce, quint, nominal)
    const partials: Array<{ ratio: number; gain: number; decay: number }> = [
      { ratio: 0.5, gain: 0.14, decay: 6.2 },
      { ratio: 1.0, gain: 0.22, decay: 5.4 },
      { ratio: 1.183, gain: 0.11, decay: 4.1 },
      { ratio: 1.506, gain: 0.08, decay: 3.4 },
      { ratio: 2.0, gain: 0.12, decay: 2.9 },
      { ratio: 2.756, gain: 0.055, decay: 2.1 },
      { ratio: 4.07, gain: 0.032, decay: 1.4 },
    ];

    partials.forEach((p, idx) => {
      const osc = ctx.createOscillator();
      osc.type = idx === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(root * p.ratio, t);
      osc.detune.value = (idx % 2 === 0 ? -1 : 1) * 1.4;

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.exponentialRampToValueAtTime(p.gain, t + 0.012);
      env.gain.exponentialRampToValueAtTime(0.0001, t + p.decay);

      osc.connect(env);
      env.connect(this.master);
      this.sendToReverb(env, 0.92);
      osc.start(t);
      osc.stop(t + p.decay + 0.12);
    });

    // Metaliczne uderzenie serca dzwonu
    const strike = this.noiseBurst(ctx, t, {
      type: 'bandpass',
      freq: 920,
      q: 2.2,
      gain: 0.15,
      attack: 0.002,
      decay: 0.14,
      sweepTo: 240,
    });
    if (strike) {
      strike.connect(this.master);
      this.sendToReverb(strike, 0.7);
    }
  }

  /** Niski, przetaczający się grzmot burzy nad doliną. */
  playThunder(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const t = ctx.currentTime + 0.01;

    // Początkowy trzask błyskawicy
    const crack = this.noiseBurst(ctx, t, {
      type: 'bandpass',
      freq: 1450,
      q: 0.85,
      gain: 0.18,
      attack: 0.004,
      decay: 0.34,
      sweepTo: 210,
    });
    if (crack) {
      crack.connect(this.master);
      this.sendToReverb(crack, 0.75);
    }

    // Głębokie dudnienie (sub-boom + echo po zboczach doliny)
    this.toneBlip(ctx, t + 0.04, 62, 1.8, 0.2, 'sine', 0.025, 28);
    const rumble = this.noiseBurst(ctx, t + 0.08, {
      type: 'lowpass',
      freq: 210,
      q: 1.1,
      gain: 0.26,
      attack: 0.14,
      decay: 3.6,
      sweepTo: 65,
    });
    if (rumble) {
      rumble.connect(this.master);
      this.sendToReverb(rumble, 0.9);
    }
    const echo = this.noiseBurst(ctx, t + 1.15, {
      type: 'lowpass',
      freq: 140,
      q: 0.8,
      gain: 0.14,
      attack: 0.22,
      decay: 2.8,
      sweepTo: 52,
    });
    if (echo) {
      echo.connect(this.master);
      this.sendToReverb(echo, 0.88);
    }
  }

  /** Przeszywający, filmowy dysonansowy akord basowo-mosiężny (Obiekt 04). */
  playPlotTwistStinger(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const t = ctx.currentTime + 0.01;

    // Potężny basowy "BRAAAM" + dysonansowa mała sekunda / tryton
    const brassFreqs = [46.25, 51.91, 92.5, 130.81, 138.59, 185.0];
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1800, t);
    lp.frequency.exponentialRampToValueAtTime(240, t + 3.2);
    lp.Q.value = 1.6;

    const bus = ctx.createGain();
    bus.gain.setValueAtTime(0.0001, t);
    bus.gain.exponentialRampToValueAtTime(0.24, t + 0.06);
    bus.gain.exponentialRampToValueAtTime(0.11, t + 1.1);
    bus.gain.exponentialRampToValueAtTime(0.0001, t + 3.4);
    lp.connect(bus);
    bus.connect(this.master);
    this.sendToReverb(bus, 0.88);

    brassFreqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      osc.type = idx < 3 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(f * 1.008, t);
      osc.frequency.exponentialRampToValueAtTime(f * 0.985, t + 3.2);
      osc.detune.value = (idx - 2.5) * 6;
      const g = ctx.createGain();
      g.gain.value = idx < 2 ? 0.34 : 0.2;
      osc.connect(g);
      g.connect(lp);
      osc.start(t);
      osc.stop(t + 3.5);
    });

    // Metaliczny zgrzyt wysokiego napięcia
    const screech = this.noiseBurst(ctx, t, {
      type: 'highpass',
      freq: 2600,
      q: 3.2,
      gain: 0.09,
      attack: 0.01,
      decay: 0.85,
      sweepTo: 1100,
    });
    if (screech) {
      screech.connect(this.master);
      this.sendToReverb(screech, 0.65);
    }
  }

  /** Niepokojące odwrócone dzwoneczki dla Lustrzanego Miasta i Zaćmienia Soli. */
  playMirrorChime(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const t = ctx.currentTime + 0.015;
    // Odwrócona obwiednia (długi atak, nagłe ucięcie) — wrażenie cofania czasu
    const notes = [587.33, 622.25, 880.0, 1108.73, 1244.51];
    notes.forEach((f, idx) => {
      const st = t + idx * 0.22;
      const dur = 0.62 + (idx % 2) * 0.14;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f * 0.98, st);
      osc.frequency.exponentialRampToValueAtTime(f * 1.015, st + dur);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, st);
      env.gain.exponentialRampToValueAtTime(0.095 - idx * 0.01, st + dur - 0.025);
      env.gain.exponentialRampToValueAtTime(0.0001, st + dur);

      osc.connect(env);
      env.connect(this.master);
      this.sendToReverb(env, 0.95);
      osc.start(st);
      osc.stop(st + dur + 0.06);
    });
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Faza 2: deszcz, łódź, radio — realizacja
  // ───────────────────────────────────────────────────────────────────────────

  private startRainDrops(): void {
    if (this.rainDropsTimer !== null) return;
    const loop = (): void => {
      this.rainDropsTimer = null;
      if (this.weather !== 'rain') return;
      this.playRainDrop();
      this.rainDropsTimer = setTimeout(loop, rand(85, 240));
    };
    this.rainDropsTimer = setTimeout(loop, rand(140, 320));
  }

  private stopRainDrops(): void {
    if (this.rainDropsTimer !== null) {
      clearTimeout(this.rainDropsTimer);
      this.rainDropsTimer = null;
    }
  }

  /** Pojedyncza, delikatna kropla: wysokie cyknięcie albo plink na blasze. */
  private playRainDrop(): void {
    const ctx = this.ctx;
    if (!ctx || !this.ambientStarted || ctx.state !== 'running') return;
    const t = ctx.currentTime + 0.004;
    const insideMul = this.interior ? 0.28 : 1;
    if (Math.random() < 0.8) {
      const freq = rand(1500, 3900);
      const drop = this.noiseBurst(ctx, t, {
        type: 'bandpass',
        freq,
        q: rand(2.2, 6),
        gain: rand(0.018, 0.04) * insideMul,
        attack: 0.002,
        decay: rand(0.022, 0.06),
        sweepTo: freq * rand(0.7, 0.92),
      });
      if (drop) {
        drop.connect(this.master);
        if (!this.interior) this.sendToReverb(drop, 0.12);
      }
    } else {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      const f = rand(900, 1500);
      const dur = rand(0.06, 0.11);
      osc.frequency.setValueAtTime(f, t);
      osc.frequency.exponentialRampToValueAtTime(f * 0.82, t + dur);
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.exponentialRampToValueAtTime(rand(0.007, 0.017) * insideMul, t + 0.006);
      env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(env);
      env.connect(this.master);
      if (!this.interior) this.sendToReverb(env, 0.16);
      osc.start(t);
      osc.stop(t + dur + 0.03);
    }
  }

  private startBoatRhythm(): void {
    if (this.boatRhythmTimer !== null) return;
    if (!this.ctx || !this.ambientStarted) return;
    const loop = (): void => {
      this.boatRhythmTimer = null;
      if (!this.boatOnBoard) return;
      this.scheduleBoatStroke();
      const norm = clamp(this.boatSpeed / 8, 0, 1);
      const interval =
        this.boatSpeed < 0.25 ? rand(1750, 2200) : 960 - 520 * norm + rand(-65, 65);
      this.boatRhythmTimer = setTimeout(loop, Math.max(340, interval));
    };
    this.boatRhythmTimer = setTimeout(loop, 260);
  }

  private stopBoatRhythm(): void {
    if (this.boatRhythmTimer !== null) {
      clearTimeout(this.boatRhythmTimer);
      this.boatRhythmTimer = null;
    }
  }

  private applyBoat(timeConstant = 0.3): void {
    const ctx = this.ctx;
    if (!ctx || !this.ambientStarted || !this.wakeGain) return;
    const t = ctx.currentTime;
    const norm = clamp(this.boatSpeed / 8, 0, 1);
    const active = this.boatOnBoard;
    const inside = this.interior;
    const base = active ? (inside ? 0.008 : 0.02 + 0.075 * norm) : 0;
    const mod = active ? (inside ? 0.003 : 0.012 * (0.35 + 0.65 * norm)) : 0;
    this.wakeGain.gain.setTargetAtTime(base, t, timeConstant);
    this.wakeLfoDepth.gain.setTargetAtTime(mod, t, timeConstant);
    this.wakeLp.frequency.setTargetAtTime(235 + 265 * norm, t, timeConstant);
  }

  /** Miękki plusk wiosła + niski stęp silnika, tempo zależne od prędkości. */
  private scheduleBoatStroke(): void {
    const ctx = this.ctx;
    if (!ctx || !this.ambientStarted || ctx.state !== 'running') return;
    const t = ctx.currentTime + 0.03;
    const norm = clamp(this.boatSpeed / 8, 0, 1);
    const insideMul = this.interior ? 0.35 : 1;

    const wash = this.noiseBurst(ctx, t, {
      type: 'bandpass',
      freq: 500 + 200 * norm,
      q: 0.85,
      gain: (0.02 + 0.034 * norm) * insideMul,
      attack: 0.055,
      decay: 0.34,
      sweepTo: 250 - 60 * norm,
    });
    if (wash) {
      wash.connect(this.master);
      if (!this.interior) this.sendToReverb(wash, 0.2);
    }

    if (this.boatSpeed > 0.3) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      const f = 96 - 22 * norm;
      const start = t + 0.02;
      osc.frequency.setValueAtTime(f, start);
      osc.frequency.exponentialRampToValueAtTime(f * 0.72, start + 0.23);
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, start);
      env.gain.exponentialRampToValueAtTime((0.018 + 0.032 * norm) * insideMul, start + 0.05);
      env.gain.exponentialRampToValueAtTime(0.0001, start + 0.29);
      osc.connect(env);
      env.connect(this.master);
      osc.start(start);
      osc.stop(start + 0.32);

      const knock = this.noiseBurst(ctx, t + 0.025, {
        type: 'bandpass',
        freq: 290 + 90 * norm,
        q: 2.6,
        gain: (0.02 + 0.018 * norm) * insideMul,
        attack: 0.006,
        decay: 0.075,
      });
      if (knock) {
        knock.connect(this.master);
        if (!this.interior) this.sendToReverb(knock, 0.1);
      }
    }
  }

  private configureRadioProgram(): void {
    const ctx = this.ctx;
    if (!ctx || this.radioProgramOscs.length === 0) return;
    const t = ctx.currentTime;
    type ProgramDef = { type: OscillatorType; f: number; g: number };
    let defs: ProgramDef[];
    let lp = 1300;
    switch (this.radioType) {
      case 'choir':
        defs = [
          { type: 'sine', f: 220, g: 0.042 },
          { type: 'triangle', f: 277.18, g: 0.028 },
          { type: 'sine', f: 329.63, g: 0.026 },
          { type: 'triangle', f: 440, g: 0.017 },
        ];
        lp = 1500;
        break;
      case 'numbers':
        defs = [
          { type: 'sine', f: 587.33, g: 0.022 },
          { type: 'sine', f: 880, g: 0.006 },
          { type: 'sine', f: 293.66, g: 0.008 },
          { type: 'sine', f: 440, g: 0.004 },
        ];
        lp = 1400;
        break;
      case 'morse':
        defs = [
          { type: 'sine', f: 760, g: 0 },
          { type: 'sine', f: 760, g: 0 },
          { type: 'sine', f: 760, g: 0 },
          { type: 'sine', f: 760, g: 0 },
        ];
        lp = 900;
        break;
      case 'voice':
      default:
        defs = [
          { type: 'sawtooth', f: 146.83, g: 0.016 },
          { type: 'triangle', f: 220, g: 0.012 },
          { type: 'sine', f: 293.66, g: 0.008 },
          { type: 'sine', f: 110, g: 0.015 },
        ];
        lp = 540;
        break;
    }
    this.radioProgramOscs.forEach((osc, i) => {
      const d = defs[i] ?? defs[0];
      osc.type = d.type;
      osc.frequency.setTargetAtTime(d.f, t, 0.08);
      osc.detune.setTargetAtTime((i - 1.5) * 2.5, t, 0.1);
      this.radioProgramVoiceGains[i]?.gain.setTargetAtTime(d.g, t, 0.12);
    });
    this.radioProgramLp.frequency.setTargetAtTime(lp, t, 0.15);
  }

  private applyRadio(timeConstant = 0.16): void {
    const ctx = this.ctx;
    if (!ctx || !this.ambientStarted || !this.radioBus) return;
    const t = ctx.currentTime;
    const open = this.radioOpen;
    const s = clamp(this.radioSignal, 0, 1);
    const strong = s > 0.55;
    this.radioEtherGain.gain.setTargetAtTime(open ? 0.028 + 0.05 * (1 - s) : 0, t, timeConstant);
    this.radioEtherBp.frequency.setTargetAtTime(open ? 1500 + 1100 * (1 - s) : 1900, t, timeConstant);
    // Gwizd nośnej najsilniejszy w połowie strojenia, cichnie przy złapaniu stacji.
    this.radioCarrierGain.gain.setTargetAtTime(
      open ? 0.022 * 4 * s * (1 - s) + 0.003 * s : 0,
      t,
      timeConstant,
    );
    this.radioCarrierOsc.frequency.setTargetAtTime(900 + 560 * (1 - s), t, timeConstant);
    const programTarget =
      open && strong && this.radioType !== 'morse'
        ? clamp((s - 0.45) / 0.55, 0, 1) * 0.9
        : 0;
    this.radioProgramGain.gain.setTargetAtTime(programTarget, t, timeConstant);
  }

  private updateRadioTimers(): void {
    const wantMorse = this.radioOpen && this.radioSignal >= 0.62 && this.radioType === 'morse';
    if (wantMorse) this.startRadioMorse();
    else this.stopRadioMorse();
  }

  private startRadioMorse(): void {
    if (this.radioMorseTimer !== null) return;
    if (!this.ctx || !this.ambientStarted) return;
    const loop = (): void => {
      this.radioMorseTimer = null;
      if (!(this.radioOpen && this.radioSignal >= 0.62 && this.radioType === 'morse')) return;
      const c = this.ctx;
      if (c && c.state === 'running' && this.ambientStarted) {
        this.scheduleRadioMorseGroup(c);
      }
      this.radioMorseTimer = setTimeout(loop, rand(700, 1250));
    };
    this.radioMorseTimer = setTimeout(loop, 180);
  }

  private stopRadioMorse(): void {
    if (this.radioMorseTimer !== null) {
      clearTimeout(this.radioMorseTimer);
      this.radioMorseTimer = null;
    }
  }

  private scheduleRadioMorseGroup(ctx: AudioContext): void {
    const strength = clamp((this.radioSignal - 0.55) / 0.45, 0, 1);
    const level = 0.026 + 0.032 * strength;
    const count = 3 + Math.floor(Math.random() * 3);
    let t = ctx.currentTime + 0.03;
    for (let i = 0; i < count; i++) {
      const long = Math.random() < 0.42;
      const dur = long ? 0.125 : 0.048;
      this.radioMorseBeep(ctx, t, dur, level * (0.8 + 0.2 * Math.random()));
      t += dur + rand(0.045, 0.075) + (i === count - 1 ? 0 : rand(0.03, 0.06));
    }
  }

  private radioMorseBeep(ctx: AudioContext, t: number, dur: number, gain: number): void {
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = 760 + rand(-5, 5);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 800;
    bp.Q.value = 3.2;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(gain, t + 0.006);
    env.gain.setValueAtTime(gain, Math.max(t + 0.007, t + dur - 0.008));
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(bp);
    bp.connect(env);
    env.connect(this.radioBus);
    osc.start(t);
    osc.stop(t + dur + 0.03);
  }

  /** Zwalnia zasoby (przy hot-reloadzie / zamykaniu). */
  dispose(): void {
    this.disposed = true;
    this.stopRainDrops();
    this.stopBoatRhythm();
    this.stopRadioMorse();
    this.weather = 'amber_dusk';
    this.boatOnBoard = false;
    this.boatSpeed = 0;
    this.radioOpen = false;
    this.radioSignal = 0;
    this.radioType = 'voice';
    this.radioProgramOscs = [];
    this.radioProgramVoiceGains = [];
    for (const state of this.spatialSources) {
      if (state.disconnectTimer !== null) {
        clearTimeout(state.disconnectTimer);
        state.disconnectTimer = null;
      }
    }
    this.spatialSources = [];
    if (typeof window !== 'undefined') {
      for (const ev of this.unlockEvents) {
        window.removeEventListener(ev, this.unlockHandler, true);
      }
    }
    const ctx = this.ctx;
    this.ctx = null;
    this.initPromise = null;
    this.ambientStarted = false;
    this.interior = false;
    this.droneOscs = [];
    if (ctx) {
      void ctx.close().catch(() => undefined);
    }
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Pomocnicze
  // ───────────────────────────────────────────────────────────────────────────

  private getContext(): AudioContext | null {
    const ctx = this.ctx;
    if (!ctx) {
      void this.init();
      return null;
    }
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined);
    }
    if (ctx.state === 'closed') return null;
    return ctx;
  }

  private sendToReverb(node: AudioNode, amount: number): void {
    if (!this.ctx || !this.reverb) return;
    const send = this.ctx.createGain();
    send.gain.value = clamp(amount, 0, 1.2);
    node.connect(send);
    send.connect(this.reverb);
  }

  /** Krótki, obwiedniowany ton z opcjonalnym zjazdem częstotliwości. */
  private toneBlip(
    ctx: AudioContext,
    t: number,
    freq: number,
    decay: number,
    peak: number,
    type: OscillatorType = 'sine',
    attack = 0.004,
    endFreq?: number,
  ): GainNode {
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + decay);
    }
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    osc.connect(env);
    env.connect(this.master);
    osc.start(t);
    osc.stop(t + decay + 0.05);
    return env;
  }

  /**
   * Krótki wybuch szumu z filtrem. Zwraca wyjściowy GainNode (już z obwiednią),
   * ale nie podłącza go do master — decyduje wywołujący.
   */
  private noiseBurst(
    ctx: AudioContext,
    t: number,
    opts: {
      type: BiquadFilterType;
      freq: number;
      q: number;
      gain: number;
      attack: number;
      decay: number;
      sweepTo?: number;
    },
  ): GainNode | null {
    if (!this.noiseBuffer) return null;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.playbackRate.value = rand(0.92, 1.08);
    const filter = ctx.createBiquadFilter();
    filter.type = opts.type;
    filter.frequency.setValueAtTime(clamp(opts.freq, 30, 12000), t);
    filter.Q.value = opts.q;
    if (opts.sweepTo !== undefined) {
      filter.frequency.exponentialRampToValueAtTime(
        clamp(opts.sweepTo, 30, 12000),
        t + opts.decay,
      );
    }
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(Math.max(0.0002, opts.gain), t + opts.attack);
    env.gain.exponentialRampToValueAtTime(0.0001, t + opts.decay + opts.attack);
    src.connect(filter);
    filter.connect(env);
    const offset = rand(0, Math.max(0.01, this.noiseBuffer.duration - opts.decay - 0.2));
    src.start(t, offset, opts.decay + opts.attack + 0.08);
    src.stop(t + opts.decay + opts.attack + 0.12);
    return env;
  }

  /** Różowy szum stereo — łagodniejszy i bardziej „naturalny” niż biały. */
  private createNoiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      let b3 = 0;
      let b4 = 0;
      let b5 = 0;
      let b6 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.969 * b2 + white * 0.153852;
        b3 = 0.8665 * b3 + white * 0.3104856;
        b4 = 0.55 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.016898;
        const pink = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
        b6 = white * 0.115926;
        data[i] = clamp(pink * 0.16, -1, 1);
      }
      // Delikatne wygładzenie krawędzi pętli, żeby nie było kliknięcia.
      const fade = Math.min(2048, Math.floor(length / 8));
      for (let i = 0; i < fade; i++) {
        const k = i / fade;
        data[i] *= k;
        data[length - 1 - i] *= k;
      }
    }
    return buffer;
  }

  /** Krótki impuls pogłosowy: wykładniczo gasnący szum stereo. */
  private createImpulse(
    ctx: AudioContext,
    seconds: number,
    decay: number,
    preDelaySec = 0.018,
  ): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
    const preDelay = Math.min(
      Math.floor(ctx.sampleRate * preDelaySec),
      Math.floor(length * 0.2),
    );
    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < length; i++) {
        if (i < preDelay) {
          data[i] = 0;
          continue;
        }
        const p = (i - preDelay) / (length - preDelay);
        const env = Math.pow(1 - p, decay);
        const white = Math.random() * 2 - 1;
        // Tłumienie wysokich częstotliwości w miarę wybrzmiewania ogona.
        lp += (white - lp) * (0.5 - 0.36 * p);
        data[i] = lp * env * 0.6;
      }
    }
    return buffer;
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Pojazdy PRL: silnik z obrotami, klakson, przełącznik świateł, kasa
  // ───────────────────────────────────────────────────────────────────────────

  private vehicleEngineOsc: OscillatorNode | null = null;
  private vehicleEngineSub: OscillatorNode | null = null;
  private vehicleEngineFilter: BiquadFilterNode | null = null;
  private vehicleEngineGain: GainNode | null = null;
  private vehicleEngineStopTimer: ReturnType<typeof setTimeout> | null = null;

  /**
   * Ciągły, leniwie tworzony generator dźwięku silnika pojazdu podpięty do szyny SFX.
   * `speedRatio` w zakresie 0..1+ skaluje obroty (częstotliwość i barwę filtra).
   */
  setVehicleEngine(
    active: boolean,
    speedRatio: number,
    vehicleId: VehicleId,
  ): void {
    // klasyki brzmią jak najbliższy im silnik
    const vehicleKind =
      vehicleId === 'syrena_sport' ? 'maluch'
        : vehicleId === 'stratopolonez' || vehicleId === 'porsche_911_pewex' ? 'wsk125'
          : vehicleId === 'warszawa_210' ? 'wolga'
            : vehicleId === 'mercedes_w123' ? 'polonez'
              : vehicleId;
    const ctx = this.ctx;
    if (!active) {
      if (ctx && this.vehicleEngineGain) {
        const t = ctx.currentTime;
        this.vehicleEngineGain.gain.cancelScheduledValues(t);
        this.vehicleEngineGain.gain.setTargetAtTime(0, t, 0.08);
        if (this.vehicleEngineStopTimer === null) {
          this.vehicleEngineStopTimer = setTimeout(() => {
            this.vehicleEngineStopTimer = null;
            this.stopVehicleEngineNodes();
          }, 420);
        }
      } else {
        this.stopVehicleEngineNodes();
      }
      return;
    }

    if (this.vehicleEngineStopTimer !== null) {
      clearTimeout(this.vehicleEngineStopTimer);
      this.vehicleEngineStopTimer = null;
    }

    if (!ctx || ctx.state !== 'running' || !this.master) return;

    if (!this.vehicleEngineOsc || !this.vehicleEngineFilter || !this.vehicleEngineGain) {
      const osc = ctx.createOscillator();
      const sub = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      const subGain = ctx.createGain();

      osc.type = 'sawtooth';
      sub.type = 'triangle';
      filter.type = 'lowpass';
      filter.Q.value = 1.4;
      subGain.gain.value = 0.45;
      gain.gain.value = 0.0001;

      osc.connect(filter);
      sub.connect(subGain);
      subGain.connect(filter);
      filter.connect(gain);
      gain.connect(this.master);

      osc.start();
      sub.start();

      this.vehicleEngineOsc = osc;
      this.vehicleEngineSub = sub;
      this.vehicleEngineFilter = filter;
      this.vehicleEngineGain = gain;
    }

    const r = clamp(Number.isFinite(speedRatio) ? speedRatio : 0, 0, 1.35);
    const profiles: Record<
      'maluch' | 'fiat125p' | 'polonez' | 'wolga' | 'wsk125',
      { base: number; top: number; wave: OscillatorType; cutoffBase: number; cutoffTop: number; vol: number }
    > = {
      wsk125: { base: 72, top: 240, wave: 'sawtooth', cutoffBase: 320, cutoffTop: 1100, vol: 0.068 },
      maluch: { base: 54, top: 165, wave: 'sawtooth', cutoffBase: 240, cutoffTop: 760, vol: 0.072 },
      fiat125p: { base: 48, top: 155, wave: 'triangle', cutoffBase: 210, cutoffTop: 680, vol: 0.07 },
      polonez: { base: 48, top: 155, wave: 'triangle', cutoffBase: 210, cutoffTop: 690, vol: 0.072 },
      wolga: { base: 38, top: 120, wave: 'triangle', cutoffBase: 165, cutoffTop: 520, vol: 0.082 },
    };

    const p = profiles[vehicleKind] ?? profiles.fiat125p;
    const freq = p.base + (p.top - p.base) * Math.min(1, r);
    const cutoff = p.cutoffBase + (p.cutoffTop - p.cutoffBase) * Math.min(1, r);
    const targetVol = this.muted ? 0 : p.vol * (0.62 + 0.38 * Math.min(1, r));
    const t = ctx.currentTime;

    if (this.vehicleEngineOsc.type !== p.wave) {
      this.vehicleEngineOsc.type = p.wave;
    }
    this.vehicleEngineOsc.frequency.setTargetAtTime(freq, t, 0.06);
    if (this.vehicleEngineSub) {
      this.vehicleEngineSub.frequency.setTargetAtTime(
        vehicleKind === 'maluch' || vehicleKind === 'wsk125' ? freq * 0.5 : freq * 0.75,
        t,
        0.06,
      );
    }
    this.vehicleEngineFilter.frequency.setTargetAtTime(cutoff, t, 0.07);
    this.vehicleEngineGain.gain.setTargetAtTime(targetVol, t, 0.06);
  }

  private stopVehicleEngineNodes(): void {
    const osc = this.vehicleEngineOsc;
    const sub = this.vehicleEngineSub;
    const filter = this.vehicleEngineFilter;
    const gain = this.vehicleEngineGain;
    this.vehicleEngineOsc = null;
    this.vehicleEngineSub = null;
    this.vehicleEngineFilter = null;
    this.vehicleEngineGain = null;
    try {
      osc?.stop();
      osc?.disconnect();
    } catch {
      /* ignore */
    }
    try {
      sub?.stop();
      sub?.disconnect();
    } catch {
      /* ignore */
    }
    try {
      filter?.disconnect();
      gain?.disconnect();
    } catch {
      /* ignore */
    }
  }

  /** Odgłosy „żywego świata” (zwierzęta, ptaki, klakson ulicy) — krótka synteza, `volume` 0…1. */
  playLife(kind: 'moo' | 'cluck' | 'bark' | 'meow' | 'wings' | 'honk' | 'crow', volume = 1): void {
    if (kind === 'honk') {
      this.playHorn('car', volume * 0.6);
      return;
    }
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || !this.master || this.muted || volume <= 0.02) return;
    const t = ctx.currentTime + 0.01;
    const out = ctx.createGain();
    out.gain.value = Math.min(1, volume) * this.sfxVolume;
    out.connect(this.master);
    this.sendToReverb(out, 0.2);
    const tone = (type: OscillatorType, at: number, dur: number, f0: number, f1: number, peak: number, cut: number): void => {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const env = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(f0, t + at);
      osc.frequency.exponentialRampToValueAtTime(f1, t + at + dur);
      filter.type = 'lowpass';
      filter.frequency.value = cut;
      env.gain.setValueAtTime(0.0001, t + at);
      env.gain.exponentialRampToValueAtTime(peak, t + at + dur * 0.2);
      env.gain.exponentialRampToValueAtTime(0.0001, t + at + dur);
      osc.connect(filter).connect(env).connect(out);
      osc.start(t + at);
      osc.stop(t + at + dur + 0.02);
    };
    if (kind === 'moo') tone('sawtooth', 0, 1.3, 128, 92, 0.12, 520);
    else if (kind === 'cluck') for (let i = 0; i < 3; i++) tone('square', i * 0.14, 0.07, 620, 380, 0.035, 1800);
    else if (kind === 'bark') for (let i = 0; i < 2; i++) tone('sawtooth', i * 0.24, 0.13, 420, 190, 0.09, 1200);
    else if (kind === 'meow') tone('triangle', 0, 0.55, 760, 480, 0.07, 2200);
    else if (kind === 'crow') for (let i = 0; i < 2; i++) tone('sawtooth', i * 0.3, 0.2, 560, 430, 0.04, 1500);
    else for (let i = 0; i < 9; i++) tone('triangle', i * 0.055, 0.045, 180 - i * 6, 90, 0.05, 700);
  }

  /** Krótki, klasyczny dwutonowy klakson PRL (albo wyższy brzęczyk w WSK-125). */
  playHorn(vehicleKind: 'wsk125' | 'car' = 'car', volume = 1): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || !this.master || this.muted) return;

    const t = ctx.currentTime + 0.005;
    const dur = vehicleKind === 'wsk125' ? 0.24 : 0.34;
    const freqs = vehicleKind === 'wsk125' ? [680, 910] : [392, 494];

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(vehicleKind === 'wsk125' ? 1400 : 980, t);
    filter.Q.value = 1.2;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime((vehicleKind === 'wsk125' ? 0.11 : 0.14) * volume, t + 0.015);
    env.gain.setValueAtTime((vehicleKind === 'wsk125' ? 0.1 : 0.125) * volume, t + dur - 0.05);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    filter.connect(env);
    env.connect(this.master);
    this.sendToReverb(env, 0.14);

    for (const f of freqs) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, t);
      osc.connect(filter);
      osc.start(t);
      osc.stop(t + dur + 0.03);
    }
  }

  /** Uderzenie auta: głuchy łomot blachy, tym głośniejszy, im mocniej (`strength` 0…1). */
  playCollision(strength: number): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || !this.master || this.muted) return;

    const t = ctx.currentTime + 0.004;
    const k = clamp(strength, 0, 1);
    this.toneBlip(ctx, t, 96, 0.16, 0.1 + 0.12 * k, 'triangle', 0.003, 48);
    const crunch = this.noiseBurst(ctx, t, { type: 'lowpass', freq: 900, q: 0.8, gain: 0.07 + 0.13 * k, attack: 0.003, decay: 0.2, sweepTo: 220 });
    if (crunch) crunch.connect(this.master);
  }

  /** Mechaniczny klik przełącznika długich świateł na desce rozdzielczej. */
  playHeadlightClick(): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || !this.master || this.muted) return;

    const t = ctx.currentTime + 0.004;
    this.toneBlip(ctx, t, 540, 0.028, 0.09, 'square', 0.002, 220);
    this.toneBlip(ctx, t + 0.022, 1180, 0.02, 0.045, 'triangle', 0.002, 720);
    const snap = this.noiseBurst(ctx, t, {
      type: 'highpass',
      freq: 2200,
      q: 1.0,
      gain: 0.045,
      attack: 0.002,
      decay: 0.022,
    });
    if (snap) snap.connect(this.master);
  }

  /** Krótki, satysfakcjonujący dźwięk kasy/monet przy zarobieniu złotówek lub zakupie. */
  playCashRegister(): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || !this.master || this.muted) return;

    const t = ctx.currentTime + 0.005;
    // Mechaniczne "ka-czing": dwa szybkie metaliczne dzwonki + krótki szum szuflady
    const drawer = this.noiseBurst(ctx, t, {
      type: 'bandpass',
      freq: 1800,
      q: 1.3,
      gain: 0.032,
      attack: 0.004,
      decay: 0.07,
      sweepTo: 950,
    });
    if (drawer) drawer.connect(this.master);

    const bell1 = this.toneBlip(ctx, t + 0.04, 1568, 0.22, 0.085, 'sine', 0.003);
    const bell2 = this.toneBlip(ctx, t + 0.11, 2093, 0.34, 0.11, 'sine', 0.003);
    this.toneBlip(ctx, t + 0.11, 3136, 0.26, 0.04, 'triangle', 0.003);
    this.sendToReverb(bell1, 0.18);
    this.sendToReverb(bell2, 0.24);
  }
}

/** Wspólny singleton używany przez grę i HUD. */
export const audioEngine = new AudioEngine();
export default audioEngine;
