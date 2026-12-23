/**
 * CarRadioPlayer — system Radia Samochodowego z prawdziwymi polskimi stacjami
 * na żywo, własną kasetą MP3/OGG/WAV oraz wbudowanym fallbackiem offline 1987
 * (4-taktowy automat perkusyjny + analogowy bas + akordy synth-pop w Web Audio).
 */

export type CarRadioStationKind = 'off' | 'stream' | 'synth' | 'custom';

export interface CarRadioStationDef {
  id: string;
  name: string;
  freq: string;
  kind: CarRadioStationKind;
  url?: string;
}

export interface CarRadioState {
  stationId: string;
  stationName: string;
  freq: string;
  status: string;
  trackName: string;
  playing: boolean;
  customCount: number;
}

export type CarRadioListener = (state: CarRadioState) => void;

export const CAR_RADIO_STATIONS: readonly CarRadioStationDef[] = [
  { id: 'off', name: 'Radio wyłączone', freq: '—', kind: 'off' },
  {
    id: 'dawne_przeboje',
    name: 'Radio Dawne Przeboje (PL Retro)',
    freq: '101.4 MHz',
    kind: 'stream',
    url: 'https://s3.slotex.pl:7052/stream/;',
  },
  {
    id: 'radio_pogoda',
    name: 'Radio Pogoda (Klasyki PRL)',
    freq: '98.8 MHz',
    kind: 'stream',
    url: 'http://radiostream.pl/tuba145-1.mp3',
  },
  {
    id: 'polski_rock',
    name: 'Eska Rock · Teraz Polski Rock',
    freq: '93.6 MHz',
    kind: 'stream',
    url: 'https://ic2.smcdn.pl/6090-1.aac',
  },
  {
    id: 'rmf_80s',
    name: 'RMF 80s (Hity lat 80.)',
    freq: '96.2 MHz',
    kind: 'stream',
    url: 'http://195.150.20.9/80S',
  },
  {
    id: 'italo4you',
    name: 'Italo4you (80s Synth / Italo)',
    freq: '104.2 MHz',
    kind: 'stream',
    url: 'https://ssl-1.radiohost.pl:8018/stream',
  },
  {
    id: 'heart_80s_uk',
    name: 'Heart 80s (UK · Angielskie Hity 80.)',
    freq: '105.6 MHz',
    kind: 'stream',
    url: 'https://media-ssl.musicradio.com/Heart80sMP3',
  },
  {
    id: 'japan_city_pop',
    name: 'Japan City Pop (Japońskie Hity 80.)',
    freq: '106.8 MHz',
    kind: 'stream',
    url: 'https://play.streamafrica.net/japancitypop',
  },
  {
    id: 'prl_synth_offline',
    name: 'Polskie Hity PRL · Kaseta 1987 (Offline)',
    freq: '89.5 MHz',
    kind: 'synth',
  },
  {
    id: 'custom_tape',
    name: 'Kaseta (własne nagrania)',
    freq: 'KASETA',
    kind: 'custom',
  },
] as const;

interface CustomTrack {
  name: string;
  url: string;
}

const STREAM_TIMEOUT_MS = 5000;
const FALLBACK_STATUS = 'Offline — kaseta zapasowa 1987';
const OFFLINE_TRACK_NAME = 'Strona A · Noc nad Solnikiem (1987)';

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.min(1, Math.max(0, v));
}

function stripExtension(filename: string): string {
  return filename.replace(/\.[^/.]+$/, '').trim() || filename;
}

export class CarRadioPlayer {
  private stationIndex = 0;
  private status = 'Wyłączone';
  private trackName = '';
  private playing = false;
  private volume = 0.65;
  private muted = false;
  private disposed = false;

  private audio: HTMLAudioElement | null = null;
  private streamTimer: ReturnType<typeof setTimeout> | null = null;
  private playbackToken = 0;

  private customTracks: CustomTrack[] = [];
  private customIndex = 0;

  // Offline Web Audio 80s synth
  private synthCtx: AudioContext | null = null;
  private synthMaster: GainNode | null = null;
  private synthNoiseBuffer: AudioBuffer | null = null;
  private synthTimer: ReturnType<typeof setInterval> | null = null;
  private synthStep = 0;
  private synthActive = false;

  private listeners = new Set<CarRadioListener>();

  // ───────────────────────────────────────────────────────────────────────────
  // Public API
  // ───────────────────────────────────────────────────────────────────────────

  selectStation(id: string): void {
    if (this.disposed) return;
    const idx = CAR_RADIO_STATIONS.findIndex((s) => s.id === id);
    if (idx === -1) return;
    this.stationIndex = idx;
    this.startCurrentStation();
  }

  nextStation(): void {
    if (this.disposed) return;
    this.stationIndex = (this.stationIndex + 1) % CAR_RADIO_STATIONS.length;
    this.startCurrentStation();
  }

  prevStation(): void {
    if (this.disposed) return;
    this.stationIndex =
      (this.stationIndex - 1 + CAR_RADIO_STATIONS.length) % CAR_RADIO_STATIONS.length;
    this.startCurrentStation();
  }

  nextTrack(): void {
    if (this.disposed) return;
    if (this.customTracks.length === 0) return;
    this.customIndex = (this.customIndex + 1) % this.customTracks.length;
    if (this.currentStation().kind === 'custom') {
      this.playCustomTrack();
    } else {
      this.selectStation('custom_tape');
    }
  }

  prevTrack(): void {
    if (this.disposed) return;
    if (this.customTracks.length === 0) return;
    this.customIndex =
      (this.customIndex - 1 + this.customTracks.length) % this.customTracks.length;
    if (this.currentStation().kind === 'custom') {
      this.playCustomTrack();
    } else {
      this.selectStation('custom_tape');
    }
  }

  stop(): void {
    this.playbackToken += 1;
    this.clearStreamTimer();
    this.stopAudioElement();
    this.stopSynth();
    this.stationIndex = 0;
    this.status = 'Wyłączone';
    this.trackName = '';
    this.playing = false;
    this.emit();
  }

  setVolume(v: number): void {
    this.volume = clamp01(v);
    this.applyOutputGain();
  }

  setMuted(m: boolean): void {
    this.muted = !!m;
    this.applyOutputGain();
  }

  loadCustomFiles(files: FileList | File[]): void {
    if (this.disposed) return;
    const list = Array.from(files ?? []);
    if (list.length === 0) return;

    this.revokeCustomTracks();
    this.customTracks = list.map((file) => ({
      name: stripExtension(file.name),
      url: URL.createObjectURL(file),
    }));
    this.customIndex = 0;

    const customIdx = CAR_RADIO_STATIONS.findIndex((s) => s.id === 'custom_tape');
    if (customIdx !== -1) {
      this.stationIndex = customIdx;
    }
    this.startCurrentStation();
  }

  getState(): CarRadioState {
    const station = this.currentStation();
    return {
      stationId: station.id,
      stationName: station.name,
      freq: station.freq,
      status: this.status,
      trackName: this.trackName,
      playing: this.playing,
      customCount: this.customTracks.length,
    };
  }

  subscribe(fn: CarRadioListener): () => void {
    this.listeners.add(fn);
    fn(this.getState());
    return () => {
      this.listeners.delete(fn);
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.playbackToken += 1;
    this.clearStreamTimer();
    this.stopAudioElement();
    this.audio = null;
    this.stopSynth(true);
    this.revokeCustomTracks();
    this.listeners.clear();
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Station switching
  // ───────────────────────────────────────────────────────────────────────────

  private currentStation(): CarRadioStationDef {
    return CAR_RADIO_STATIONS[this.stationIndex] ?? CAR_RADIO_STATIONS[0];
  }

  private emit(): void {
    const snapshot = this.getState();
    for (const fn of this.listeners) {
      try {
        fn(snapshot);
      } catch {
        /* listener errors must not break playback */
      }
    }
  }

  private startCurrentStation(): void {
    const token = ++this.playbackToken;
    this.clearStreamTimer();
    this.stopAudioElement();
    this.stopSynth();

    const station = this.currentStation();
    if (station.kind === 'off') {
      this.status = 'Wyłączone';
      this.trackName = '';
      this.playing = false;
      this.emit();
      return;
    }

    if (station.kind === 'synth') {
      this.startSynth('Gra (Offline)', OFFLINE_TRACK_NAME);
      return;
    }

    if (station.kind === 'custom') {
      if (this.customTracks.length === 0) {
        this.status = 'Brak plików na kasecie';
        this.trackName = '';
        this.playing = false;
        this.emit();
        return;
      }
      this.playCustomTrack();
      return;
    }

    // Stream mode
    if (!station.url) {
      this.fallbackToOfflineSynth(token);
      return;
    }

    const audio = this.ensureAudioElement();
    if (!audio) {
      this.fallbackToOfflineSynth(token);
      return;
    }

    this.status = 'Strojenie…';
    this.trackName = station.name;
    this.playing = false;
    this.emit();

    let settled = false;
    const onFallback = () => {
      if (settled || token !== this.playbackToken || this.disposed) return;
      settled = true;
      this.clearStreamTimer();
      this.fallbackToOfflineSynth(token);
    };

    const onPlaying = () => {
      if (settled || token !== this.playbackToken || this.disposed) return;
      settled = true;
      this.clearStreamTimer();
      this.status = 'Na żywo';
      this.playing = true;
      this.emit();
    };

    audio.onplaying = onPlaying;
    audio.onerror = onFallback;
    audio.onended = null;

    this.streamTimer = setTimeout(onFallback, STREAM_TIMEOUT_MS);

    try {
      audio.src = station.url;
      this.applyOutputGain();
      const promise = audio.play();
      if (promise && typeof promise.catch === 'function') {
        promise.catch(onFallback);
      }
    } catch {
      onFallback();
    }
  }

  private playCustomTrack(): void {
    const token = ++this.playbackToken;
    this.clearStreamTimer();
    this.stopSynth();

    const track = this.customTracks[this.customIndex];
    if (!track) {
      this.status = 'Brak plików na kasecie';
      this.trackName = '';
      this.playing = false;
      this.emit();
      return;
    }

    const audio = this.ensureAudioElement();
    if (!audio) {
      this.status = 'Brak obsługi audio';
      this.trackName = track.name;
      this.playing = false;
      this.emit();
      return;
    }

    audio.onplaying = () => {
      if (token !== this.playbackToken || this.disposed) return;
      this.status = `Kaseta ${this.customIndex + 1}/${this.customTracks.length}`;
      this.trackName = track.name;
      this.playing = true;
      this.emit();
    };

    audio.onerror = () => {
      if (token !== this.playbackToken || this.disposed) return;
      if (this.customTracks.length > 1) {
        this.nextTrack();
      } else {
        this.status = 'Błąd odczytu kasety';
        this.playing = false;
        this.emit();
      }
    };

    audio.onended = () => {
      if (token !== this.playbackToken || this.disposed) return;
      if (this.customTracks.length > 0) {
        this.customIndex = (this.customIndex + 1) % this.customTracks.length;
        this.playCustomTrack();
      }
    };

    this.status = `Kaseta ${this.customIndex + 1}/${this.customTracks.length}`;
    this.trackName = track.name;
    this.playing = false;
    this.emit();

    try {
      audio.src = track.url;
      this.applyOutputGain();
      const promise = audio.play();
      if (promise && typeof promise.catch === 'function') {
        promise.catch(() => {
          if (token !== this.playbackToken || this.disposed) return;
          this.status = 'Kliknij, aby odtworzyć kasetę';
          this.playing = false;
          this.emit();
        });
      }
    } catch {
      this.status = 'Błąd odczytu kasety';
      this.playing = false;
      this.emit();
    }
  }

  private fallbackToOfflineSynth(token: number): void {
    if (token !== this.playbackToken || this.disposed) return;
    this.stopAudioElement();
    this.startSynth(FALLBACK_STATUS, OFFLINE_TRACK_NAME);
  }

  // ───────────────────────────────────────────────────────────────────────────
  // HTMLAudioElement helpers
  // ───────────────────────────────────────────────────────────────────────────

  private ensureAudioElement(): HTMLAudioElement | null {
    if (typeof Audio === 'undefined') return null;
    if (!this.audio) {
      const el = new Audio();
      el.preload = 'none';
      el.volume = this.muted ? 0 : this.volume;
      el.muted = this.muted;
      this.audio = el;
    }
    return this.audio;
  }

  private stopAudioElement(): void {
    if (!this.audio) return;
    this.audio.onplaying = null;
    this.audio.onerror = null;
    this.audio.onended = null;
    try {
      this.audio.pause();
      this.audio.removeAttribute('src');
      this.audio.load();
    } catch {
      /* ignore teardown errors */
    }
  }

  private clearStreamTimer(): void {
    if (this.streamTimer !== null) {
      clearTimeout(this.streamTimer);
      this.streamTimer = null;
    }
  }

  private revokeCustomTracks(): void {
    for (const track of this.customTracks) {
      try {
        URL.revokeObjectURL(track.url);
      } catch {
        /* ignore */
      }
    }
    this.customTracks = [];
    this.customIndex = 0;
  }

  private applyOutputGain(): void {
    const target = this.muted ? 0 : this.volume;
    if (this.audio) {
      this.audio.muted = this.muted;
      this.audio.volume = target;
    }
    if (this.synthMaster && this.synthCtx) {
      this.synthMaster.gain.setTargetAtTime(target * 0.28, this.synthCtx.currentTime, 0.04);
    }
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Offline 80s Synth-Pop (Web Audio API)
  // ───────────────────────────────────────────────────────────────────────────

  private ensureSynthContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.synthCtx) {
      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      try {
        this.synthCtx = new Ctor();
        this.synthMaster = this.synthCtx.createGain();
        this.synthMaster.gain.value = (this.muted ? 0 : this.volume) * 0.28;
        this.synthMaster.connect(this.synthCtx.destination);
        this.synthNoiseBuffer = this.createNoiseBuffer(this.synthCtx);
      } catch {
        this.synthCtx = null;
        this.synthMaster = null;
        return null;
      }
    }
    if (this.synthCtx.state === 'suspended') {
      void this.synthCtx.resume().catch(() => undefined);
    }
    return this.synthCtx;
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const len = Math.floor(ctx.sampleRate * 0.4);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  private startSynth(statusText: string, trackText: string): void {
    this.stopSynth();
    const ctx = this.ensureSynthContext();
    this.status = statusText;
    this.trackName = trackText;
    this.playing = !!ctx;
    this.synthActive = !!ctx;
    this.emit();

    if (!ctx || !this.synthMaster) return;

    this.synthStep = 0;
    const stepMs = 135; // ~111 BPM (16th-note pulse)
    this.playSynthStep(ctx, 0);
    this.synthTimer = setInterval(() => {
      if (!this.synthActive || this.disposed || !this.synthCtx) return;
      this.synthStep = (this.synthStep + 1) % 64; // 4 bars * 16 steps
      this.playSynthStep(this.synthCtx, this.synthStep);
    }, stepMs);
  }

  private stopSynth(closeContext = false): void {
    this.synthActive = false;
    if (this.synthTimer !== null) {
      clearInterval(this.synthTimer);
      this.synthTimer = null;
    }
    if (closeContext && this.synthCtx) {
      const ctx = this.synthCtx;
      this.synthCtx = null;
      this.synthMaster = null;
      this.synthNoiseBuffer = null;
      void ctx.close().catch(() => undefined);
    }
  }

  private playSynthStep(ctx: AudioContext, step: number): void {
    if (!this.synthMaster || this.muted || this.volume <= 0.001) return;
    if (ctx.state !== 'running') return;

    const t = ctx.currentTime + 0.01;
    const bar = Math.floor(step / 16); // 0..3
    const beatStep = step % 16;

    // 4-bar nostalgic 80s progression: Am -> F -> C -> G
    const bassRoots = [110.0, 87.31, 130.81, 98.0];
    const chords: number[][] = [
      [220.0, 261.63, 329.63], // Am
      [174.61, 220.0, 261.63], // F
      [196.0, 261.63, 329.63], // C
      [196.0, 246.94, 293.66], // G
    ];

    // Warm 4-on-the-floor kick
    if (beatStep % 4 === 0) {
      this.triggerKick(ctx, t);
    }
    // Soft snare on 2 and 4
    if (beatStep === 4 || beatStep === 12) {
      this.triggerSnare(ctx, t);
    }
    // Subtle hi-hat on off-beats
    if (beatStep % 2 === 1) {
      this.triggerHat(ctx, t, beatStep % 4 === 2 ? 0.06 : 0.04);
    }

    // Driving analog 8th-note bass
    if (beatStep % 2 === 0) {
      const root = bassRoots[bar];
      const freq = beatStep % 4 === 2 ? root * 2 : root;
      this.triggerBass(ctx, t, freq * (beatStep === 14 ? 1.122 : 1));
    }

    // Lush warm synth pad chord at bar start
    if (beatStep === 0) {
      this.triggerChord(ctx, t, chords[bar], 2.05);
    }
  }

  private triggerKick(ctx: AudioContext, t: number): void {
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(125, t);
    osc.frequency.exponentialRampToValueAtTime(42, t + 0.14);
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(0.45, t + 0.006);
    env.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    osc.connect(env);
    env.connect(this.synthMaster!);
    osc.start(t);
    osc.stop(t + 0.24);
  }

  private triggerSnare(ctx: AudioContext, t: number): void {
    if (!this.synthNoiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.synthNoiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1500, t);
    bp.Q.value = 0.85;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(0.16, t + 0.005);
    env.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
    src.connect(bp);
    bp.connect(env);
    env.connect(this.synthMaster!);
    src.start(t);
    src.stop(t + 0.16);
  }

  private triggerHat(ctx: AudioContext, t: number, level: number): void {
    if (!this.synthNoiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.synthNoiseBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(6500, t);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(level, t + 0.002);
    env.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
    src.connect(hp);
    hp.connect(env);
    env.connect(this.synthMaster!);
    src.start(t);
    src.stop(t + 0.06);
  }

  private triggerBass(ctx: AudioContext, t: number, freq: number): void {
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, t);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(520, t);
    lp.frequency.exponentialRampToValueAtTime(190, t + 0.18);
    lp.Q.value = 1.6;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(0.22, t + 0.01);
    env.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    osc.connect(lp);
    lp.connect(env);
    env.connect(this.synthMaster!);
    osc.start(t);
    osc.stop(t + 0.25);
  }

  private triggerChord(ctx: AudioContext, t: number, notes: number[], dur: number): void {
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1150, t);
    lp.Q.value = 0.7;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(0.11, t + 0.18);
    env.gain.exponentialRampToValueAtTime(0.065, t + dur * 0.6);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    lp.connect(env);
    env.connect(this.synthMaster!);

    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      osc.type = i % 2 === 0 ? 'triangle' : 'sawtooth';
      osc.frequency.setValueAtTime(freq, t);
      osc.detune.setValueAtTime((i - 1) * 4, t);
      osc.connect(lp);
      osc.start(t);
      osc.stop(t + dur + 0.05);
    });
  }
}

export const carRadioPlayer = new CarRadioPlayer();
export default carRadioPlayer;
