/**
 * SeaAudio.ts — szum fal, gwar plaży, mewy i pluski. Głośność zależy od odległości; gdy przestaje
 * być odświeżana (wnętrze, pauza, daleko od morza), sama wygasa.
 */

import { audioEngine } from './AudioEngine';

interface Nodes {
  ctx: AudioContext;
  noise: AudioBuffer;
  out: GainNode;
  waves: GainNode;
  chatter: GainNode;
}

let nodes: Nodes | null = null;
let nextGull = 0;
let nextSet = 0;

function ensure(): Nodes | null {
  const bus = audioEngine.getSfxBus();
  if (!bus) return null;
  if (nodes?.ctx === bus.ctx) return nodes;
  const { ctx, out, noise } = bus;
  const loop = (rate: number): AudioBufferSourceNode => {
    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.loop = true;
    src.playbackRate.value = rate;
    src.start(0, Math.random() * noise.duration * 0.5);
    return src;
  };
  const gain = (v: number, to: AudioNode): GainNode => {
    const g = ctx.createGain();
    g.gain.value = v;
    g.connect(to);
    return g;
  };
  const filter = (type: BiquadFilterType, freq: number, q: number, to: AudioNode): BiquadFilterNode => {
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    f.connect(to);
    return f;
  };
  const lfo = (freq: number, depth: number, target: AudioParam): void => {
    const osc = ctx.createOscillator();
    osc.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.value = depth;
    osc.connect(g);
    g.connect(target);
    osc.start();
  };

  const waves = gain(0, out);
  // przybój: dwie warstwy o różnych okresach, żeby fala nie tykała jak metronom
  for (const [rate, freq, period] of [[0.7, 520, 0.11], [1.0, 1300, 0.173]] as const) {
    const swell = gain(0.55, waves);
    lfo(period, 0.45, swell.gain);
    loop(rate).connect(filter('lowpass', freq, 0.4, swell));
  }
  const chatter = gain(0, out);
  for (const [rate, freq, period] of [[0.85, 620, 2.3], [1.15, 1150, 3.1]] as const) {
    const syll = gain(0.5, chatter);
    lfo(period, 0.3, syll.gain);
    lfo(period * 1.73, 0.2, syll.gain);
    loop(rate).connect(filter('bandpass', freq, 3.2, syll));
  }
  nodes = { ctx, noise, out, waves, chatter };
  return nodes;
}

function hold(g: GainNode, value: number, now: number): void {
  g.gain.cancelScheduledValues(now);
  g.gain.setTargetAtTime(value, now, 0.25);
  g.gain.setTargetAtTime(0, now + 0.8, 0.3);
}

function gullCry(n: Nodes, level: number): void {
  const t = n.ctx.currentTime + 0.02;
  const count = 2 + Math.floor(Math.random() * 3);
  for (let i = 0; i < count; i++) {
    const s = t + i * 0.27;
    const osc = n.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1150, s);
    osc.frequency.linearRampToValueAtTime(1750, s + 0.05);
    osc.frequency.exponentialRampToValueAtTime(900, s + 0.22);
    const g = n.ctx.createGain();
    g.gain.setValueAtTime(0, s);
    g.gain.linearRampToValueAtTime(level, s + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, s + 0.23);
    osc.connect(g);
    g.connect(n.out);
    osc.start(s);
    osc.stop(s + 0.25);
  }
}

/** Poziomy 0..1; wołać co klatkę w pobliżu morza. */
export function updateSeaAudio(waves: number, chatter: number, gulls: number): void {
  if (waves <= 0.001 && chatter <= 0.001) return;
  const n = ensure();
  if (!n || n.ctx.state !== 'running') return;
  const now = n.ctx.currentTime;
  if (now >= nextSet) {
    nextSet = now + 0.2;
    hold(n.waves, waves * 0.2, now);
    hold(n.chatter, chatter * 0.11, now);
  }
  if (gulls > 0.05 && now >= nextGull) {
    if (nextGull > 0) gullCry(n, 0.035 * gulls);
    nextGull = now + 4 + Math.random() * 9;
  }
}

export function splash(strength = 1): void {
  const n = ensure();
  if (!n || n.ctx.state !== 'running') return;
  const t = n.ctx.currentTime + 0.01;
  const src = n.ctx.createBufferSource();
  src.buffer = n.noise;
  const f = n.ctx.createBiquadFilter();
  f.type = 'bandpass';
  f.Q.value = 0.8;
  f.frequency.setValueAtTime(1900, t);
  f.frequency.exponentialRampToValueAtTime(450, t + 0.32);
  const g = n.ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(0.16 * strength, t + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.38);
  src.connect(f);
  f.connect(g);
  g.connect(n.out);
  src.start(t, Math.random());
  src.stop(t + 0.4);
}
