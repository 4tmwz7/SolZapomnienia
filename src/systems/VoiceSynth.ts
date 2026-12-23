/**
 * VoiceSynth — dwuwarstwowy syntezator mowy dla gry „Sól Zapomnienia”.
 *
 * Warstwa 1: Web Speech API (`window.speechSynthesis`) z automatycznym wyborem
 * najlepszego głosu polskiego (`pl-PL` / `pl`) oraz profilami barwy dla narratora,
 * cutscenek, ech, Monolitu i postaci.
 *
 * Warstwa 2 (fallback offline / brak głosów pl-PL w systemie):
 * wbudowany syntezator formantowy Web Audio API (wzór Klatta F1–F3 dla polskich
 * samogłosek + szumy spółgłoskowe + filtr taśmy 1987), dzięki czemu mowa i lektor
 * działają zawsze, nawet na systemach Linux bez speech-dispatcher.
 */

export type VoiceRole =
  | 'narrator'
  | 'cutscene'
  | 'contemplation'
  | 'echo'
  | 'npc_male'
  | 'npc_female'
  | 'monolith';

export type VoiceSynthMode = 'auto' | 'browser' | 'formant' | 'off';

interface RoleProfile {
  pitch: number;
  rate: number;
  preferFemale?: boolean;
  /** Bazowa częstotliwość krtani (Hz) dla syntezatora formantowego. */
  baseHz: number;
  /** Mnożnik tempa sylab dla syntezatora formantowego. */
  syllableMs: number;
  /** Efekt radiowo-taśmowy (echo / Monolit). */
  tapeFilter?: boolean;
  monolithChorus?: boolean;
}

const PROFILES: Record<VoiceRole, RoleProfile> = {
  narrator: { pitch: 0.88, rate: 0.93, baseHz: 112, syllableMs: 128 },
  cutscene: { pitch: 0.82, rate: 0.88, baseHz: 102, syllableMs: 142, tapeFilter: true },
  contemplation: { pitch: 0.85, rate: 0.87, baseHz: 106, syllableMs: 145 },
  echo: { pitch: 0.98, rate: 0.86, baseHz: 148, syllableMs: 135, tapeFilter: true },
  npc_male: { pitch: 0.86, rate: 0.96, baseHz: 118, syllableMs: 118 },
  npc_female: { pitch: 1.08, rate: 0.96, preferFemale: true, baseHz: 205, syllableMs: 115 },
  monolith: { pitch: 0.62, rate: 0.78, baseHz: 74, syllableMs: 175, tapeFilter: true, monolithChorus: true },
};

/** Formanty [F1, F2, F3] dla polskich samogłosek (Hz). */
const VOWEL_FORMANTS: Record<string, [number, number, number]> = {
  a: [730, 1180, 2500],
  ą: [620, 980, 2400],
  e: [530, 1840, 2480],
  ę: [560, 1720, 2450],
  i: [280, 2290, 3010],
  y: [360, 1950, 2580],
  o: [500, 880, 2410],
  ó: [310, 740, 2240],
  u: [310, 740, 2240],
};

const FRICATIVES = new Set(['s', 'ś', 'z', 'ź', 'ż', 'c', 'ć', 'f', 'w', 'h', 'r']);
const PLOSIVES = new Set(['p', 'b', 't', 'd', 'k', 'g']);

/** Dzieli dłuższy tekst na zdania <= 200 znaków (Chromium ucina dłuższe wypowiedzi SpeechSynthesis). */
function splitSpeechChunks(text: string): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const sentences = clean.match(/[^.!?…]+[.!?…]*\s*/g) ?? [clean];
  const chunks: string[] = [];
  let buf = '';
  for (const raw of sentences) {
    const s = raw.trim();
    if (!s) continue;
    if ((buf + ' ' + s).trim().length > 190 && buf) {
      chunks.push(buf.trim());
      buf = s;
    } else {
      buf = buf ? `${buf} ${s}` : s;
    }
  }
  if (buf.trim()) chunks.push(buf.trim());
  return chunks;
}

class VoiceSynthEngine {
  private mode: VoiceSynthMode = 'auto';
  private volume = 0.82;
  private muted = false;
  private voices: SpeechSynthesisVoice[] = [];
  private activeToken = 0;
  private audioCtx: AudioContext | null = null;
  private formantTimers: number[] = [];
  private activeNodes: AudioNode[] = [];

  constructor() {
    this.initVoices();
  }

  private initVoices(): void {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const refresh = (): void => {
      try {
        this.voices = window.speechSynthesis.getVoices() ?? [];
      } catch {
        this.voices = [];
      }
    };
    refresh();
    try {
      window.speechSynthesis.addEventListener?.('voiceschanged', refresh);
    } catch {
      /* ignore */
    }
  }

  setMode(mode: VoiceSynthMode): void {
    this.mode = mode;
    if (mode === 'off') this.stop();
  }

  getMode(): VoiceSynthMode {
    return this.mode;
  }

  setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, Number.isFinite(vol) ? vol : 0.82));
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) this.stop();
  }

  /** Zwraca opis aktywnego silnika mowy (do wyświetlenia w Opcjach). */
  getStatusLabel(): string {
    if (this.mode === 'off') return 'Wyłączony';
    const plVoice = this.pickPolishVoice(false);
    if (this.mode === 'formant') return 'Syntezator formantowy 1987 (Web Audio)';
    if (plVoice) return `Głos przeglądarki: ${plVoice.name} (${plVoice.lang})`;
    if (this.mode === 'browser') return 'Brak głosów pl-PL w przeglądarce';
    return 'Syntezator formantowy 1987 (auto-fallback)';
  }

  hasPolishBrowserVoice(): boolean {
    return this.pickPolishVoice(false) !== null;
  }

  private pickPolishVoice(preferFemale: boolean): SpeechSynthesisVoice | null {
    if (this.voices.length === 0 && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        this.voices = window.speechSynthesis.getVoices() ?? [];
      } catch {
        this.voices = [];
      }
    }
    const pl = this.voices.filter((v) => /^pl\b/i.test(v.lang) || /polish|polski/i.test(v.name));
    if (pl.length === 0) return null;

    const score = (v: SpeechSynthesisVoice): number => {
      let s = 0;
      const n = v.name.toLowerCase();
      if (/natural|neural|google|online|marek|zofia|paulina|agnieszka|adam/.test(n)) s += 20;
      if (!v.localService) s += 5;
      const isFem = /zofia|paulina|agnieszka|ewa|maja|kasia|female|kobieta/.test(n);
      const isMale = /marek|adam|krzysztof|jacek|male|mężczyzna/.test(n);
      if (preferFemale && isFem) s += 12;
      if (!preferFemale && isMale) s += 12;
      if (v.default) s += 2;
      return s;
    };
    return [...pl].sort((a, b) => score(b) - score(a))[0] ?? pl[0];
  }

  stop(): void {
    this.activeToken++;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        /* ignore */
      }
    }
    for (const t of this.formantTimers) clearTimeout(t);
    this.formantTimers = [];
    for (const node of this.activeNodes) {
      try {
        if ('stop' in node && typeof (node as OscillatorNode).stop === 'function') {
          (node as OscillatorNode).stop();
        }
        node.disconnect();
      } catch {
        /* ignore */
      }
    }
    this.activeNodes = [];
  }

  speak(text: string, role: VoiceRole = 'narrator', opts?: { interrupt?: boolean }): void {
    if (this.muted || this.mode === 'off' || this.volume <= 0.01) return;
    const clean = text.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    if (!clean) return;

    const interrupt = opts?.interrupt ?? true;
    if (interrupt) this.stop();
    const token = this.activeToken;
    const profile = PROFILES[role] ?? PROFILES.narrator;

    const plVoice = this.pickPolishVoice(Boolean(profile.preferFemale));
    const useBrowser =
      (this.mode === 'browser' || (this.mode === 'auto' && plVoice !== null)) &&
      typeof window !== 'undefined' &&
      'speechSynthesis' in window &&
      plVoice !== null;

    if (useBrowser && plVoice) {
      this.speakBrowser(clean, plVoice, profile, token);
      return;
    }
    if (this.mode === 'browser') return;
    this.speakFormant(clean, profile, token);
  }

  private speakBrowser(
    text: string,
    voice: SpeechSynthesisVoice,
    profile: RoleProfile,
    token: number,
  ): void {
    const chunks = splitSpeechChunks(text);
    if (chunks.length === 0) return;

    const speakNext = (idx: number): void => {
      if (token !== this.activeToken || idx >= chunks.length) return;
      try {
        const utt = new SpeechSynthesisUtterance(chunks[idx]);
        utt.voice = voice;
        utt.lang = voice.lang || 'pl-PL';
        utt.pitch = profile.pitch;
        utt.rate = profile.rate;
        utt.volume = Math.max(0.05, Math.min(1, this.volume));
        utt.onend = () => {
          if (token === this.activeToken) speakNext(idx + 1);
        };
        utt.onerror = () => {
          // Jeśli przeglądarka zawiedzie na pierwszym kawałku, przełącz na formantowy
          if (token === this.activeToken && idx === 0 && this.mode === 'auto') {
            this.speakFormant(text, profile, token);
          }
        };
        window.speechSynthesis.speak(utt);
      } catch {
        if (this.mode === 'auto') this.speakFormant(text, profile, token);
      }
    };

    speakNext(0);
  }

  private ensureAudio(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    try {
      if (!this.audioCtx) {
        const AC =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AC) return null;
        this.audioCtx = new AC();
      }
      if (this.audioCtx.state === 'suspended') {
        void this.audioCtx.resume().catch(() => {});
      }
      return this.audioCtx;
    } catch {
      return null;
    }
  }

  /**
   * Syntezator formantowy Web Audio (1987): analizuje tekst na sylaby,
   * odtwarza polskie samogłoski przez równoległy bank 3 filtrów formantowych (F1–F3)
   * zasilany falą krtaniową z naturalną intonacją oraz delikatnymi spółgłoskami.
   */
  private speakFormant(text: string, profile: RoleProfile, token: number): void {
    const ctx = this.ensureAudio();
    if (!ctx) return;

    const words = text
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 32); // limit długości dla lekkiego, nienatarczywego brzmienia

    const master = ctx.createGain();
    master.gain.value = Math.min(0.42, this.volume * 0.36);

    // Filtr taśmowo-radiowy dla ciepłego brzmienia 1987
    const toneFilter = ctx.createBiquadFilter();
    toneFilter.type = profile.tapeFilter ? 'bandpass' : 'lowpass';
    toneFilter.frequency.value = profile.tapeFilter ? 1450 : 2800;
    toneFilter.Q.value = profile.tapeFilter ? 0.95 : 0.7;

    master.connect(toneFilter);
    toneFilter.connect(ctx.destination);
    this.activeNodes.push(master, toneFilter);

    // Szum biały dla delikatnych spółgłosek szczelinowych
    const noiseLen = Math.floor(ctx.sampleRate * 0.25);
    const noiseBuf = ctx.createBuffer(1, noiseLen, ctx.sampleRate);
    const ch = noiseBuf.getChannelData(0);
    for (let i = 0; i < noiseLen; i++) ch[i] = Math.random() * 2 - 1;

    let cursorMs = 20;
    const sylBase = profile.syllableMs;

    for (let wi = 0; wi < words.length; wi++) {
      const rawWord = words[wi];
      const endsSentence = /[.!?…]$/.test(rawWord);
      const endsComma = /[,;:—–]$/.test(rawWord);
      const cleanWord = rawWord.replace(/[^a-ząćęłńóśźż]/g, '');
      if (!cleanWord) continue;

      // Wyodrębnij samogłoski jako rdzenie sylab (max 4 sylaby na słowo)
      const vowels: Array<{ ch: string; pre: string }> = [];
      let prevC = '';
      for (const c of cleanWord) {
        if (VOWEL_FORMANTS[c]) {
          vowels.push({ ch: c, pre: prevC });
          prevC = '';
        } else {
          prevC = c;
        }
      }
      if (vowels.length === 0) {
        vowels.push({ ch: 'e', pre: cleanWord[0] ?? '' });
      }

      const maxSyl = Math.min(4, vowels.length);
      for (let si = 0; si < maxSyl; si++) {
        const { ch: vCh, pre } = vowels[si];
        const formants = VOWEL_FORMANTS[vCh] ?? VOWEL_FORMANTS.a;
        const durMs = sylBase * (si === maxSyl - 1 && endsSentence ? 1.35 : 0.92 + ((wi + si) % 3) * 0.08);
        const startOffsetMs = cursorMs;

        // Melodia zdania: lekkie wzniesienie w środku, opadanie na końcu
        const phraseProgress = (wi + si * 0.25) / Math.max(1, words.length);
        let pitchMult = 1.0 + Math.sin(phraseProgress * Math.PI) * 0.07 - phraseProgress * 0.09;
        if (endsSentence && si === maxSyl - 1) pitchMult *= 0.86;
        if (rawWord.endsWith('?') && si === maxSyl - 1) pitchMult *= 1.16;
        // Akcent polski (przedostatnia sylaba)
        if (maxSyl >= 2 && si === maxSyl - 2) pitchMult *= 1.05;

        const f0 = profile.baseHz * pitchMult;

        const timerId = window.setTimeout(() => {
          if (token !== this.activeToken || this.muted || this.mode === 'off') return;
          const now = ctx.currentTime;
          const dur = durMs / 1000;

          // Krótka spółgłoska poprzedzająca
          if (pre && (FRICATIVES.has(pre) || PLOSIVES.has(pre))) {
            const ns = ctx.createBufferSource();
            ns.buffer = noiseBuf;
            const nf = ctx.createBiquadFilter();
            nf.type = FRICATIVES.has(pre) ? 'highpass' : 'bandpass';
            nf.frequency.value = FRICATIVES.has(pre) ? 3200 : 1200;
            const ng = ctx.createGain();
            const cDur = FRICATIVES.has(pre) ? 0.036 : 0.018;
            ng.gain.setValueAtTime(0.001, now);
            ng.gain.linearRampToValueAtTime(0.11, now + 0.006);
            ng.gain.exponentialRampToValueAtTime(0.001, now + cDur);
            ns.connect(nf);
            nf.connect(ng);
            ng.connect(master);
            ns.start(now);
            ns.stop(now + cDur + 0.005);
            this.activeNodes.push(ns, nf, ng);
          }

          // Źródło krtaniowe (piła + sub-harmonika dla głębi)
          const osc = ctx.createOscillator();
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(f0, now);
          osc.frequency.exponentialRampToValueAtTime(Math.max(45, f0 * (endsSentence ? 0.88 : 0.97)), now + dur);

          // Lekkie wibrato ludzkiego głosu
          const vib = ctx.createOscillator();
          const vibGain = ctx.createGain();
          vib.frequency.value = 5.2;
          vibGain.gain.value = f0 * 0.014;
          vib.connect(vibGain);
          vibGain.connect(osc.frequency);

          // Bank 3 filtrów formantowych F1, F2, F3
          const env = ctx.createGain();
          env.gain.setValueAtTime(0.001, now);
          env.gain.linearRampToValueAtTime(0.75, now + Math.min(0.025, dur * 0.25));
          env.gain.setValueAtTime(0.65, now + dur * 0.72);
          env.gain.exponentialRampToValueAtTime(0.001, now + dur);

          const weights = [0.65, 0.38, 0.16];
          const qs = [6.5, 9.0, 11.0];
          for (let fi = 0; fi < 3; fi++) {
            const bp = ctx.createBiquadFilter();
            bp.type = 'bandpass';
            bp.frequency.value = formants[fi];
            bp.Q.value = qs[fi];
            const fg = ctx.createGain();
            fg.gain.value = weights[fi];
            osc.connect(bp);
            bp.connect(fg);
            fg.connect(env);
            this.activeNodes.push(bp, fg);
          }

          if (profile.monolithChorus) {
            const sub = ctx.createOscillator();
            sub.type = 'triangle';
            sub.frequency.value = f0 * 0.5;
            const sg = ctx.createGain();
            sg.gain.value = 0.28;
            sub.connect(sg);
            sg.connect(env);
            sub.start(now);
            sub.stop(now + dur + 0.02);
            this.activeNodes.push(sub, sg);
          }

          env.connect(master);
          osc.start(now);
          vib.start(now);
          osc.stop(now + dur + 0.02);
          vib.stop(now + dur + 0.02);
          this.activeNodes.push(osc, vib, vibGain, env);
        }, startOffsetMs);

        this.formantTimers.push(timerId);
        cursorMs += durMs + 14;
      }

      cursorMs += endsSentence ? 270 : endsComma ? 140 : 52;
    }
  }
}

export const voiceSynth = new VoiceSynthEngine();
export default voiceSynth;
