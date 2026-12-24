/**
 * AirportBuilder.ts — Lotnisko „Solnogród-Północ”: pas 09/27, płyta, terminal, wieża, hangary,
 * sprzęt naziemny i ruch samolotów Aero-Sól (Tu-134, Ił-18, An-24) w cyklu co 90 s.
 * Statyka jest scalona w kilka siatek; drobiazgi i ludzie żyją tylko w pobliżu gracza.
 */

import * as THREE from 'three';
import { patchLanes } from './paving';
import { GROUND, type CollisionWorld, type LiveBox, type Shape } from './Collision';
import { applyAtmosphere } from './Shaders';
import { audioEngine } from '../systems/AudioEngine';
import { AERO_DESK, AIRPORT_Y, ROAD_X, airportHeight } from '../data/airport';
import { axle, box, cyl, lightPoints, makeAirliner, merge, paint, planform, sideProfile, solidMat, spinProp, strut, textTexture, type Airliner, type AirlinerType } from './airportModels';
import { getTerrainHeight } from './Terrain';

export { AIRPORT_MAP, PLANE_STATE } from '../data/airport';

const Y = AIRPORT_Y;
const RWY_Z = -9600;
const TAXI_Z = -9522;
const STAND_Z = -9466;
const CYCLE = 270;

// ─────────────────────────────────────────────────────────────────────────────
//  Trasy samolotów
// ─────────────────────────────────────────────────────────────────────────────

interface Pose { x: number; z: number; alt: number; pitch: number; yaw: number | null; rpm: number; gear: number; parked: number; noise: number }

const smooth = (v: number): number => {
  const t = v < 0 ? 0 : v > 1 ? 1 : v;
  return t * t * (3 - 2 * t);
};
const part = (t: number, a: number, b: number): number => (t - a) / (b - a);
const WEST = -Math.PI / 2;

/** Pozycja samolotu w chwili `t` cyklu; `yaw === null` → wynika z kierunku ruchu. */
function flightPose(t: number, sx: number, out: Pose): void {
  out.alt = 0;
  out.pitch = 0;
  out.yaw = null;
  out.rpm = 16;
  out.gear = 1;
  out.parked = 0;
  out.noise = 0.35;
  out.z = RWY_Z;
  const line = (a: number, b: number, x0: number, z0: number, x1: number, z1: number): void => {
    const u = smooth(part(t, a, b));
    out.x = x0 + (x1 - x0) * u;
    out.z = z0 + (z1 - z0) * u;
  };
  if (t < 30) {
    const u = t / 30;
    out.x = 8200 - 2900 * u;
    out.alt = 230 * Math.pow(1 - u, 1.4);
    out.pitch = u > 0.86 ? 0.07 : -0.035;
    out.yaw = WEST;
    out.rpm = 26;
    out.noise = 0.7;
  } else if (t < 50) {
    const u = part(t, 30, 50);
    out.x = 5300 - 1300 * u * (1.6 - 0.6 * u);
    out.pitch = 0.07 * Math.max(0, 1 - u * 5);
    out.yaw = WEST;
    out.rpm = 22;
    out.noise = 0.8 - u * 0.4;
  } else if (t < 58) line(50, 58, 4000, RWY_Z, 4000, TAXI_Z);
  else if (t < 75) line(58, 75, 4000, TAXI_Z, sx, TAXI_Z);
  else if (t < 82) line(75, 82, sx, TAXI_Z, sx, STAND_Z);
  else if (t < 126) {
    out.x = sx;
    out.z = STAND_Z;
    out.yaw = 0;
    out.rpm = t < 87 ? 16 * (1 - part(t, 82, 87)) : t > 119 ? 16 * part(t, 119, 126) : 0;
    out.parked = Math.min(smooth(part(t, 87, 94)), 1 - smooth(part(t, 112, 119)));
    out.noise = out.rpm / 50;
  } else if (t < 133) {
    out.x = sx;
    out.z = STAND_Z;
    out.yaw = Math.PI * smooth(part(t, 126, 133));
  } else if (t < 140) line(133, 140, sx, STAND_Z, sx, TAXI_Z);
  else if (t < 180) line(140, 180, sx, TAXI_Z, 4950, TAXI_Z);
  else if (t < 188) line(180, 188, 4950, TAXI_Z, 4950, RWY_Z);
  else if (t < 192) {
    out.x = 4950;
    out.yaw = WEST;
  } else if (t < 210) {
    const u = part(t, 192, 210);
    out.x = 4950 - 675 * u * u;
    out.pitch = 0.16 * smooth(part(u, 0.8, 1));
    out.yaw = WEST;
    out.rpm = 34;
    out.noise = 1;
  } else {
    const u = part(t, 210, 245);
    out.x = 4275 - 75 * (t - 210);
    out.alt = t < 245 ? 300 * Math.pow(u, 1.3) : 300 + (t - 245) * 9;
    out.pitch = 0.16;
    out.yaw = WEST;
    out.rpm = 32;
    out.noise = 0.85;
    out.gear = 1 - smooth(part(t, 214, 220));
  }
}

// ─────────────────────────────────────────────────────────────────────────────
//  Dźwięk
// ─────────────────────────────────────────────────────────────────────────────

/** Ciągły głos silnika: dwa piłokształtne oscylatory i przefiltrowany szum. */
export class EngineVoice {
  private nodes: { gain: GainNode; a: OscillatorNode; b: OscillatorNode; n: AudioBufferSourceNode; lp: BiquadFilterNode; ctx: AudioContext } | null = null;

  /** `gain` 0 wycisza; głos sam gaśnie, gdy przestaje być odświeżany (wnętrza, pauza). */
  set(gain: number, pitch: number, bright: number): void {
    if (!this.nodes) {
      if (gain < 0.002) return;
      const bus = audioEngine.sfxBus();
      if (!bus) return;
      const { ctx } = bus;
      const out = ctx.createGain();
      out.gain.value = 0;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      const a = ctx.createOscillator();
      const b = ctx.createOscillator();
      a.type = b.type = 'sawtooth';
      const n = ctx.createBufferSource();
      n.buffer = bus.noise;
      n.loop = true;
      const ng = ctx.createGain();
      ng.gain.value = 0.9;
      a.connect(lp);
      b.connect(lp);
      n.connect(ng).connect(lp);
      lp.connect(out).connect(bus.out);
      a.start();
      b.start();
      n.start();
      this.nodes = { gain: out, a, b, n, lp, ctx };
    }
    const { ctx, gain: g, a, b, lp } = this.nodes;
    const now = ctx.currentTime;
    g.gain.cancelScheduledValues(now);
    g.gain.setTargetAtTime(gain, now, 0.12);
    g.gain.setTargetAtTime(0, now + 0.6, 0.25);
    a.frequency.setTargetAtTime(pitch, now, 0.1);
    b.frequency.setTargetAtTime(pitch * 1.507, now, 0.1);
    lp.frequency.setTargetAtTime(bright, now, 0.15);
  }

  dispose(): void {
    if (!this.nodes) return;
    const { gain, a, b, n } = this.nodes;
    a.stop();
    b.stop();
    n.stop();
    gain.disconnect();
    this.nodes = null;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
//  Lotnisko
// ─────────────────────────────────────────────────────────────────────────────

export function buildAirport(collision: CollisionWorld): { group: THREE.Group; update(t: number, px: number, pz: number): void; dispose(): void } {
  const group = new THREE.Group();
  group.name = 'airport';
  const near = new THREE.Group();
  group.add(near);
  const mat = solidMat();
  const glassMat = solidMat(0.18, 0.35);
  const fixed: Shape[] = [];
  const solid = (x: number, z: number, w: number, d: number): void => {
    collision.addBox(x, z, 1, 0, w / 2, d / 2, GROUND);
    fixed.push(collision.shapes[collision.shapes.length - 1]);
  };
  const paved: THREE.BufferGeometry[] = [];
  const marks: THREE.BufferGeometry[] = [];
  const builds: THREE.BufferGeometry[] = [];
  const glass: THREE.BufferGeometry[] = [];
  const small: THREE.BufferGeometry[] = [];

  /** Płaski prostokąt nawierzchni. */
  const slab = (into: THREE.BufferGeometry[], x0: number, x1: number, z0: number, z1: number, lift: number, hex: number): void => {
    into.push(paint(new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, Y + lift, (z0 + z1) / 2), hex));
  };

  // ── pas startowy ──
  slab(paved, 3270, 5530, -9632, -9568, 0.03, 0x77705f);
  slab(paved, 3300, 5500, RWY_Z - 22.5, RWY_Z + 22.5, 0.07, 0x3b3b3a);
  for (const s of [-1, 1]) slab(marks, 3305, 5495, RWY_Z + s * 20.6 - 0.45, RWY_Z + s * 20.6 + 0.45, 0.1, 0xe6e2d2);
  for (let x = 3420; x < 5370; x += 55) slab(marks, x, x + 30, RWY_Z - 0.45, RWY_Z + 0.45, 0.1, 0xe6e2d2);
  for (const [x, dir] of [[3308, 1], [5492, -1]] as const) {
    for (let k = -7; k <= 7; k++) {
      if (Math.abs(k) < 1) continue;
      const z = RWY_Z + k * 2.6;
      slab(marks, Math.min(x, x + dir * 34), Math.max(x, x + dir * 34), z - 0.7, z + 0.7, 0.1, 0xe6e2d2);
    }
    for (const s of [-1, 1]) slab(marks, Math.min(x + dir * 190, x + dir * 235), Math.max(x + dir * 190, x + dir * 235), RWY_Z + s * 9 - 3, RWY_Z + s * 9 + 3, 0.1, 0xe6e2d2);
  }
  // drogi kołowania i płyta
  slab(paved, 3992, 4008, RWY_Z, TAXI_Z, 0.055, 0x4a4946);
  slab(paved, 4942, 4958, RWY_Z, TAXI_Z, 0.055, 0x4a4946);
  slab(paved, 3900, 4960, TAXI_Z - 9, TAXI_Z + 9, 0.05, 0x4a4946);
  slab(paved, 3840, 4560, -9515, -9420, 0.04, 0x7d796e);
  for (let x = 3860; x < 4560; x += 20) slab(marks, x - 0.06, x + 0.06, -9513, -9420, 0.075, 0x5d5a52);
  for (let z = -9500; z < -9420; z += 20) slab(marks, 3842, 4558, z - 0.06, z + 0.06, 0.075, 0x5d5a52);
  const Yl = 0xd9a92c;
  slab(marks, 4000, 4950, TAXI_Z - 0.18, TAXI_Z + 0.18, 0.09, Yl);
  for (const x of [4000, 4950]) slab(marks, x - 0.18, x + 0.18, RWY_Z, TAXI_Z, 0.09, Yl);
  for (const x of [4150, 4300, 4450]) {
    slab(marks, x - 0.18, x + 0.18, TAXI_Z, STAND_Z + 8, 0.09, Yl);
    slab(marks, x - 3, x + 3, STAND_Z + 12, STAND_Z + 12.4, 0.09, Yl);
  }

  // parking i droga dojazdowa z obwodnicy
  slab(paved, 4280, 4480, -9352, -9300, 0.05, 0x45433f);
  slab(paved, 4440, 4510, -9331, -9319, 0.06, 0x45433f);
  for (let x = 4290; x <= 4430; x += 3.4) slab(marks, x, x + 0.12, -9351, -9343, 0.085, 0xd9d5c6);
  {
    const ground = (x: number, z: number): number => airportHeight(x, z, getTerrainHeight(x, z), getTerrainHeight);
    const ribbon = (into: THREE.BufferGeometry[], half: number, off: number, z0: number, z1: number, lift: number, hex: number): void => {
      const n = Math.ceil((z1 - z0) / 10);
      const g = new THREE.PlaneGeometry(half * 2, z1 - z0, 1, n).rotateX(-Math.PI / 2).translate(ROAD_X + off, 0, (z0 + z1) / 2);
      const p = g.getAttribute('position');
      for (let i = 0; i < p.count; i++) p.setY(i, ground(p.getX(i), p.getZ(i)) + lift);
      g.computeVertexNormals();
      into.push(paint(g, hex));
    };
    ribbon(paved, 7, 0, -9325, -7313, 0.1, 0x6f695c);
    ribbon(paved, 5, 0, -9325, -7313, 0.16, 0x3a3937);
    for (const off of [-4.5, 4.5]) ribbon(marks, 0.1, off, -9318, -7316, 0.2, 0xe4e0d0);
    for (let z = -9310; z < -7325; z += 12) ribbon(marks, 0.1, 0, z, z + 4, 0.2, 0xe4e0d0);
  }

  // ── terminal (lata 70.): przeszklona hala pod wysuniętym dachem ──
  const T = { x: 4330, z: -9388, w: 96, d: 26 };
  builds.push(box(T.w + 2, 0.5, T.d + 2, T.x, Y + 0.25, T.z, 0x8d877b));
  builds.push(box(T.w, 1.1, T.d, T.x, Y + 1, T.z, 0xb5a98f));
  glass.push(box(T.w - 0.6, 5.4, T.d - 0.6, T.x, Y + 4.2, T.z, 0x2e4a55));
  for (let x = T.x - T.w / 2; x <= T.x + T.w / 2 + 0.1; x += 4) for (const s of [-1, 1]) builds.push(box(0.35, 5.5, 0.4, x, Y + 4.2, T.z + s * (T.d / 2 - 0.2), 0xd8d1bd));
  for (let z = T.z - T.d / 2; z <= T.z + T.d / 2; z += 4.3) for (const s of [-1, 1]) builds.push(box(0.4, 5.5, 0.35, T.x + s * (T.w / 2 - 0.2), Y + 4.2, z, 0xd8d1bd));
  builds.push(box(T.w - 0.2, 0.18, T.d - 0.2, T.x, Y + 4.4, T.z, 0x8a8474));
  const roofShape = (w: number, d: number, r: number): number[][] => {
    const pts: number[][] = [];
    for (const [cx, cz, a0] of [[w / 2 - r, d / 2 - r, 0], [-w / 2 + r, d / 2 - r, 1], [-w / 2 + r, -d / 2 + r, 2], [w / 2 - r, -d / 2 + r, 3]] as const) {
      for (let i = 0; i <= 6; i++) {
        const a = (a0 + i / 6) * (Math.PI / 2);
        pts.push([T.x + cx + Math.cos(a) * r, T.z + cz + Math.sin(a) * r]);
      }
    }
    return pts;
  };
  builds.push(planform(roofShape(T.w + 8, T.d + 9, 6), 1.3, Y + 6.9, 0xe2dcc8, 0.35));
  builds.push(planform(roofShape(T.w + 8.3, T.d + 9.3, 6), 0.3, Y + 7.3, 0x9c3b2e, 0.05));
  builds.push(box(30, 3.2, 14, T.x, Y + 9.7, T.z + 2, 0xc9bfa6), box(31, 0.5, 15, T.x, Y + 11.5, T.z + 2, 0x6d665a));
  glass.push(box(28, 1.5, 14.2, T.x, Y + 9.9, T.z + 2, 0x2e4a55));
  // wejścia od parkingu i od płyty
  for (const s of [-1, 1]) {
    for (const dx of [-24, 0, 24]) {
      const z = T.z + s * (T.d / 2);
      builds.push(box(5.4, 3.6, 0.5, T.x + dx, Y + 2.2, z, 0x5b4636), box(7, 0.35, 3, T.x + dx, Y + 4.2, z + s * 1.4, 0x9c3b2e));
      glass.push(box(4.6, 3, 0.56, T.x + dx, Y + 2, z, 0x8fb0b4));
    }
  }
  solid(T.x, T.z, T.w + 0.4, T.d + 0.4);
  const neon = (text: string, w: number, h: number, x: number, y: number, z: number, ry: number, fg: string): void => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: textTexture(text, 1024, Math.round((1024 * h) / w), fg, null, undefined, true), transparent: true, depthWrite: false, toneMapped: false }));
    m.position.set(x, y, z);
    m.rotation.y = ry;
    group.add(m);
  };
  for (const s of [-1, 1]) {
    const z = T.z + s * (T.d / 2 + 2.2);
    builds.push(box(46, 3, 0.3, T.x, Y + 10, z, 0x1d2630));
    for (const dx of [-20, 20]) builds.push(box(0.25, 1.6, 0.25, T.x + dx, Y + 8.6, z, 0x55595c));
    neon('LOTNISKO SOLNOGRÓD-PÓŁNOC', 44, 2.6, T.x, Y + 10, z + s * 0.2, s > 0 ? 0 : Math.PI, '#ff8a5c');
  }

  // ── wieża ──
  const W = { x: 4478, z: -9396 };
  builds.push(paint(new THREE.LatheGeometry([[5, 0], [3.6, 4], [3, 14], [2.9, 22], [3.8, 24.5]].map(([r, y]) => new THREE.Vector2(r, y)), 24).translate(W.x, Y, W.z), 0xd5cfbd));
  for (let y = 7; y < 21; y += 4.5) glass.push(box(1.1, 1.8, 0.4, W.x, Y + y, W.z - 3.15, 0x2e4a55));
  builds.push(cyl(6, 4, 0.8, W.x, Y + 24.6, W.z, 0x9c3b2e, 8), cyl(5.4, 5.4, 0.4, W.x, Y + 29.4, W.z, 0xe2dcc8, 8), cyl(2.2, 5.6, 0.9, W.x, Y + 30, W.z, 0x6d665a, 8));
  glass.push(cyl(6, 4.9, 4.2, W.x, Y + 27.1, W.z, 0x35586a, 8));
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    builds.push(strut([W.x + Math.sin(a) * 4.95, Y + 25, W.z + Math.cos(a) * 4.95], [W.x + Math.sin(a) * 6.05, Y + 29.2, W.z + Math.cos(a) * 6.05], 0.14, 0xd8d1bd));
  }
  builds.push(strut([W.x + 1.5, Y + 30, W.z], [W.x + 1.5, Y + 37, W.z], 0.1, 0x55595c));
  solid(W.x, W.z, 9, 9);
  const radar = new THREE.Mesh(merge([box(4.6, 1.1, 0.18, 0, 0.9, 0, 0xc8392e), box(0.25, 0.9, 0.25, 0, 0, 0, 0x55595c)]), mat);
  radar.position.set(W.x - 1, Y + 30.9, W.z);
  group.add(radar);

  // ── hangary łukowe ──
  const hangar = (hx: number, hz: number, hex: number, label: string): void => {
    const R = 19;
    const H = 10.5;
    const D = 30;
    const shell = (r: number, h: number, depth: number, c: number, flip: boolean): THREE.BufferGeometry => {
      const g = new THREE.CylinderGeometry(1, 1, depth, 32, 1, true, -Math.PI / 2, Math.PI).rotateX(-Math.PI / 2).scale(r, h, 1);
      if (flip) {
        const idx = g.getIndex()!;
        for (let i = 0; i < idx.count; i += 3) {
          const a = idx.getX(i);
          idx.setX(i, idx.getX(i + 1));
          idx.setX(i + 1, a);
        }
        g.computeVertexNormals();
      }
      return paint(g.translate(hx, Y, hz), c);
    };
    builds.push(shell(R, H, D, hex, false), shell(R - 0.3, H - 0.3, D, 0x6f6c62, true));
    for (let z = -D / 2; z <= D / 2; z += 6) builds.push(shell(R + 0.18, H + 0.18, 0.5, 0x7d7a70, false).translate(0, 0, z));
    const end = new THREE.Shape();
    end.absellipse(0, 0, R - 0.15, H - 0.15, 0, Math.PI, false, 0);
    builds.push(paint(new THREE.ExtrudeGeometry(end, { depth: 0.4, bevelEnabled: false, curveSegments: 32 }).translate(hx, Y, hz + D / 2 - 0.4), 0xb8ae94));
    // rozsunięte wrota i posadzka
    for (const s of [-1, 1]) builds.push(box(6, 6.2, 0.35, hx + s * 14.2, Y + 3.1, hz - D / 2 - 0.25, 0x56707a));
    builds.push(box(34, 0.35, 0.5, hx, Y + 6.45, hz - D / 2 - 0.25, 0x3d4245), box(34, 1.9, 0.25, hx, Y + 7.7, hz - D / 2 - 0.1, 0x1f3147));
    slab(paved, hx - R, hx + R, hz - D / 2, hz + D / 2, 0.06, 0x6a665c);
    for (const s of [-1, 1]) solid(hx + s * (R - 0.6), hz, 1.2, D);
    solid(hx, hz + D / 2 - 0.2, R * 2, 0.6);
    neon(label, 30, 1.6, hx, Y + 7.7, hz - D / 2 - 0.26, Math.PI, '#ede5d0');
  };
  hangar(3872, -9402, 0x9aa39a, 'AEROKLUB SOLNOGRODZKI');
  hangar(3936, -9402, 0xa59a86, 'HANGAR TECHNICZNY');

  // kasa aeroklubu: budka z daszkiem i tablicą
  {
    const { x, z } = AERO_DESK;
    builds.push(box(2.6, 1.1, 0.9, x, Y + 0.55, z, 0x7a5532), box(2.8, 0.1, 1.1, x, Y + 1.15, z, 0x4a3220));
    builds.push(box(2.6, 2.2, 0.15, x, Y + 1.1, z + 1.2, 0xcbbf9f), box(3.2, 0.18, 2.4, x, Y + 2.75, z + 0.4, 0x9c3b2e));
    for (const s of [-1.45, 1.45]) builds.push(cyl(0.07, 0.07, 2.7, x + s, Y + 1.35, z - 0.6, 0x55595c, 8));
    builds.push(box(0.5, 0.18, 0.35, x - 0.6, Y + 1.29, z, 0x2b2d30));
    solid(x, z, 2.8, 1.1);
    neon('KASA AEROKLUBU', 3, 0.5, x, Y + 2.4, z + 1.1, Math.PI, '#201c17');
  }

  // ── ogrodzenie od strony lądu (z bramą na drogę i przejściem przy terminalu) ──
  const fenceRun = (x0: number, z0: number, x1: number, z1: number): void => {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const n = Math.ceil(len / 6);
    for (let i = 0; i <= n; i++) builds.push(box(0.14, 2, 0.14, x0 + ((x1 - x0) * i) / n, Y + 1, z0 + ((z1 - z0) * i) / n, 0x8b8a82));
    for (const y of [0.45, 1.05, 1.65, 1.95]) builds.push(strut([x0, Y + y, z0], [x1, Y + y, z1], 0.025, 0x77787a));
    solid((x0 + x1) / 2, (z0 + z1) / 2, Math.abs(x1 - x0) + 0.2, Math.abs(z1 - z0) + 0.2);
  };
  fenceRun(3262, -9296, 4270, -9296);
  fenceRun(4515, -9296, 5540, -9296);
  fenceRun(3262, -9672, 3262, -9296);
  fenceRun(5540, -9672, 5540, -9296);
  fenceRun(3262, -9672, 5540, -9672);

  // ── sprzęt naziemny ──
  const wheels = (into: THREE.BufferGeometry[], x: number, z: number, hw: number, hl: number, r: number): void => {
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) into.push(axle(r, 0.3, x + sz * hl, Y + r, z + sx * hw, 0x1d1d1f, 'z'), axle(r * 0.45, 0.33, x + sz * hl, Y + r, z + sx * hw, 0xb8b4a6, 'z'));
  };
  /** Pojazd z profilu bocznego, długością wzdłuż świata X. */
  const profileX = (pts: number[][], w: number, x: number, z: number, hex: number, t = 0.18): THREE.BufferGeometry => sideProfile(pts, w, hex, t).rotateY(Math.PI / 2).translate(x, Y, z);
  // wóz paliwowy (przód w +x)
  {
    const x = 4085;
    const z = -9432;
    small.push(box(7.6, 0.35, 2, x, Y + 0.95, z, 0x3a3d3f));
    small.push(profileX([[2, 1], [2.1, 1.9], [1.8, 2.9], [3.6, 2.9], [3.9, 2], [3.9, 1]].map(([a, y]) => [-a, y]), 2.4, x, z, 0xc8852c));
    small.push(box(0.1, 0.7, 2, x + 3.88, Y + 2.45, z, 0x26303a));
    small.push(axle(1.1, 4.6, x - 1, Y + 2.2, z, 0xd9d4c2, 'x', 24));
    for (const dx of [-2.6, -1, 0.6]) small.push(axle(1.13, 0.18, x + dx, Y + 2.2, z, 0xa83a2c, 'x', 24));
    wheels(small, x, z, 1.05, 2.9, 0.6);
    solid(x, z, 8, 2.6);
  }
  // wózki bagażowe za ciągnikiem
  {
    const z = -9428;
    let x = 4228;
    small.push(profileX([[-1.4, 0.45], [-1.4, 1.2], [-0.2, 1.25], [0, 1.9], [0.8, 1.9], [1, 1.15], [1.4, 1], [1.4, 0.45]], 1.5, x, z, 0x2f6a5a, 0.14));
    wheels(small, x, z, 0.75, 0.9, 0.34);
    for (let i = 0; i < 3; i++) {
      x -= 3.4;
      small.push(box(2.6, 0.18, 1.6, x, Y + 0.7, z, 0x4a4d50), strut([x + 1.3, Y + 0.6, z], [x + 2.1, Y + 0.6, z], 0.05, 0x333));
      for (const s of [-1.2, 1.2]) small.push(box(0.08, 0.6, 1.6, x + s, Y + 1.05, z, 0x4a4d50));
      const bags = [0x7a3f36, 0x4a5a72, 0x6b5a3a, 0x3c3c44, 0x8a7a62];
      for (let k = 0; k < 4; k++) small.push(sideProfile([[-0.3, 0], [0.3, 0], [0.3, 0.42], [-0.3, 0.42]], 0.55, bags[(i * 3 + k) % 5], 0.08).translate(x - 0.8 + k * 0.53, Y + 0.8, z + ((k % 2) - 0.5) * 0.45));
      wheels(small, x, z, 0.8, 0.95, 0.28);
    }
    solid(4221, z, 17, 1.8);
  }
  // samochody na parkingu
  {
    const paints = [0xc9c6bb, 0x8fa7b0, 0xb04a36, 0xd9c36a, 0x6d8a5e, 0xe4e0d0, 0x3f5a7a];
    for (let i = 0; i < 17; i++) {
      if (i % 5 === 3) continue;
      const x = 4291.8 + i * 6.8;
      const car: THREE.BufferGeometry[] = [
        sideProfile([[-1.9, 0.35], [-1.95, 0.85], [-1.25, 0.95], [-0.8, 1.42], [0.5, 1.42], [1.05, 0.95], [1.9, 0.8], [1.9, 0.35]], 1.6, paints[i % 7], 0.16),
        sideProfile([[-1.1, 0.98], [-0.76, 1.33], [0.46, 1.33], [0.9, 0.98]], 1.63, 0x26303a, 0.03),
      ];
      for (const sz of [-1.25, 1.25]) for (const sx of [-0.74, 0.74]) car.push(axle(0.32, 0.22, sx, 0.32, sz, 0x1d1d1f));
      for (const s of [-0.5, 0.5]) car.push(box(0.26, 0.16, 0.06, s, 0.66, 1.94, 0xf2e6b0), box(0.3, 0.14, 0.06, s, 0.66, -1.96, 0xa02a20));
      small.push(merge(car).translate(x, Y, -9346));
      solid(x, -9346, 1.8, 4);
    }
  }
  // maszty oświetleniowe i wiatrowskaz
  const floods: number[] = [];
  for (let x = 4100; x <= 4500; x += 100) {
    builds.push(cyl(0.16, 0.3, 14, x, Y + 7, -9416, 0x6f7275, 8), box(2.4, 0.5, 0.5, x, Y + 14, -9416, 0x3c4042));
    floods.push(x - 0.8, Y + 14, -9416.4, x + 0.8, Y + 14, -9416.4);
    solid(x, -9416, 0.6, 0.6);
  }
  const SOCK = { x: 5230, z: -9550 };
  builds.push(cyl(0.12, 0.18, 7, SOCK.x, Y + 3.5, SOCK.z, 0xd9d6ca, 8));
  const sock = new THREE.Group();
  {
    const cones: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 5; i++) cones.push(paint(new THREE.CylinderGeometry(0.55 - (i + 1) * 0.07, 0.55 - i * 0.07, 0.8, 14, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5 + i * 0.8), i % 2 ? 0xf0ead8 : 0xd8541f));
    const m = new THREE.Mesh(merge(cones), solidMat());
    m.material.side = THREE.DoubleSide;
    sock.add(m);
    sock.position.set(SOCK.x, Y + 6.8, SOCK.z);
    group.add(sock);
  }

  // ── światła ──
  const white: number[] = [];
  const green: number[] = [];
  const red: number[] = [];
  const blue: number[] = [];
  for (let x = 3300; x <= 5500; x += 50) for (const s of [-1, 1]) white.push(x, Y + 0.4, RWY_Z + s * 23.5);
  for (let k = -8; k <= 8; k++) {
    green.push(5503, Y + 0.4, RWY_Z + k * 2.7);
    red.push(3297, Y + 0.4, RWY_Z + k * 2.7);
  }
  for (let x = 3900; x <= 4960; x += 30) for (const s of [-1, 1]) blue.push(x, Y + 0.4, TAXI_Z + s * 9.6);
  const lights = [lightPoints(white, 0xfff2c8, 3), lightPoints(green, 0x40ff70, 4), lightPoints(red, 0xff3828, 4), lightPoints(blue, 0x4a7cff, 3), lightPoints(floods, 0xfff0c0, 5), lightPoints([W.x + 1.5, Y + 37.2, W.z], 0xff3020, 8)];
  group.add(...lights);

  // numery pasa
  for (const [text, x, ry] of [['27', 5445, Math.PI / 2], ['09', 3355, -Math.PI / 2]] as const) {
    const g = new THREE.PlaneGeometry(18, 16).rotateX(-Math.PI / 2).rotateY(ry);
    const m = new THREE.Mesh(g, applyAtmosphere(new THREE.MeshStandardMaterial({ map: textTexture(text, 256, 228, '#e6e2d2', null), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })));
    m.position.set(x, Y + 0.12, RWY_Z);
    group.add(m);
  }

  const offsetMat = (factor: number): THREE.MeshStandardMaterial => {
    const m = solidMat(0.94, 0);
    m.polygonOffset = true;
    m.polygonOffsetFactor = m.polygonOffsetUnits = factor;
    return m;
  };
  const addMesh = (parts: THREE.BufferGeometry[], m: THREE.Material, parent: THREE.Group, cast: boolean): void => {
    const mesh = new THREE.Mesh(merge(parts), m);
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    parent.add(mesh);
  };
  // dojazd ma pobocze i koleiny, reszta to płyty bez osi
  addMesh(paved, patchLanes(offsetMat(-1), `(abs(vLaneXZ.x - ${ROAD_X.toFixed(1)}) < 7.05 && vLaneXZ.y > -9325.5)
      ? vec4(vLaneXZ.y, vLaneXZ.x - ${ROAD_X.toFixed(1)}, 5.0, 6.0) : vec4(vLaneXZ, 1.0e5, 6.0)`), group, false);
  addMesh(marks, patchLanes(offsetMat(-3), 'vec4(0.0, 0.0, 1000.0, 8.0)'), group, false);
  addMesh(builds, mat, group, true);
  addMesh(glass, glassMat, group, false);
  addMesh(small, mat, near, true);

  // ── ludzie: pasażerowie przed terminalem i obsługa na płycie ──
  const personGeo = merge([
    paint(new THREE.CapsuleGeometry(0.24, 0.55, 4, 10).scale(1, 1, 0.7).translate(0, 1.1, 0), 0xffffff),
    paint(new THREE.SphereGeometry(0.16, 12, 10).translate(0, 1.73, 0), 0xc99a78),
    paint(new THREE.SphereGeometry(0.17, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 1.76, 0), 0x3a2c22),
    cyl(0.09, 0.08, 0.72, -0.11, 0.36, 0, 0x33343a, 8),
    cyl(0.09, 0.08, 0.72, 0.11, 0.36, 0, 0x33343a, 8),
  ]);
  // [x0, z0, x1, z1] — stojący mają oba końce w tym samym punkcie
  const walks: number[][] = [
    [4300, -9368, 4362, -9369], [4352, -9371, 4296, -9371], [4320, -9366, 4320, -9366], [4321.2, -9366.4, 4321.2, -9366.4],
    [4340, -9358, 4420, -9357], [4380, -9372, 4380, -9355], [4290, -9408, 4355, -9408], [4100, -9431, 4100, -9431],
    [4230, -9431, 4245, -9436], [4160, -9418, 4280, -9419], [3890, -9432, 3890, -9432], [3868, -9447, 3852, -9430], [4436, -9368, 4470, -9340],
  ];
  const people = new THREE.InstancedMesh(personGeo, mat, walks.length);
  const coats = [0x4a5a72, 0x7a3f36, 0x56644a, 0x8a7a62, 0x3c3c44, 0xa88a4a, 0xd8641f];
  walks.forEach((_, i) => people.setColorAt(i, new THREE.Color(coats[i === 7 || i === 8 ? 6 : i % 6])));
  people.frustumCulled = false;
  near.add(people);

  // ── samoloty i schodki ──
  interface Craft { model: Airliner; offset: number; stand: number; voice: EngineVoice; stairs: THREE.Mesh; box: LiveBox; yaw: number; pitch: number }
  const stairsGeo = (): THREE.BufferGeometry => {
    // schodki wznoszą się ku -x (ku drzwiom); początek układu przy kadłubie
    const parts = [box(3.4, 0.5, 1.5, 2, 0.75, 0, 0xd9a92c)];
    for (let i = 0; i < 9; i++) parts.push(box(0.42, 0.09, 1.3, 0.25 + i * 0.4, 2.55 - i * 0.22, 0, 0xb8bbb6));
    for (const s of [-0.68, 0.68]) parts.push(strut([0, 3.5, s], [3.6, 1.55, s], 0.05, 0x8b8a82), strut([0, 2.55, s], [3.5, 0.65, s], 0.07, 0xd9a92c), strut([0.3, 2.3, s], [0.3, 0.8, s], 0.06, 0x8b8a82));
    for (const x of [0.6, 3.4]) for (const s of [-0.8, 0.8]) parts.push(axle(0.36, 0.25, x, 0.36, s, 0x1d1d1f, 'z'));
    return merge(parts);
  };
  const crafts: Craft[] = (['tu134', 'il18', 'an24'] as AirlinerType[]).map((type, i) => {
    const model = makeAirliner(type, mat);
    const stairs = new THREE.Mesh(stairsGeo(), mat);
    stairs.scale.y = (model.door.y - 0.2) / 2.5;
    group.add(model.root, stairs);
    const live: LiveBox = { minX: 0, maxX: 0, minZ: 0, maxZ: 0 };
    return { model, offset: i * 90 + 100, stand: 4150 + i * 150, voice: new EngineVoice(), stairs, box: live, yaw: 0, pitch: 0 };
  });
  collision.live = [...collision.live, ...crafts.map((c) => c.box)];

  const pose: Pose = { x: 0, z: 0, alt: 0, pitch: 0, yaw: null, rpm: 0, gear: 1, parked: 0, noise: 0 };
  const ahead: Pose = { ...pose };
  const matrix = new THREE.Matrix4();
  const quat = new THREE.Quaternion();
  const vec = new THREE.Vector3();
  const one = new THREE.Vector3(1, 1, 1);
  const up = new THREE.Vector3(0, 1, 0);
  let lastT = -1;

  const update = (t: number, px: number, pz: number): void => {
    const dt = lastT < 0 ? 0 : Math.min(0.1, Math.max(0, t - lastT));
    lastT = t;
    const dist = Math.hypot(px - 4350, pz - -9480);
    group.visible = dist < 9000;
    near.visible = dist < 900;
    const blink = t % 1.2 < 0.12;
    for (const c of crafts) {
      const local = (t + c.offset) % CYCLE;
      flightPose(local, c.stand, pose);
      let yaw = pose.yaw;
      if (yaw === null) {
        flightPose(local + 0.4, c.stand, ahead);
        const dx = ahead.x - pose.x;
        const dz = ahead.z - pose.z;
        yaw = dx * dx + dz * dz > 0.01 ? Math.atan2(dx, dz) : c.yaw;
      }
      const d = Math.atan2(Math.sin(yaw - c.yaw), Math.cos(yaw - c.yaw));
      const snapYaw = dt === 0 || Math.abs(pose.x - c.model.root.position.x) > 100;
      c.yaw += d * (snapYaw ? 1 : Math.min(1, dt * 3));
      c.pitch += (pose.pitch - c.pitch) * (snapYaw ? 1 : Math.min(1, dt * 2));
      const root = c.model.root;
      root.position.set(pose.x, Y + pose.alt + 0.08, pose.z);
      root.rotation.set(-c.pitch, c.yaw, 0);
      c.model.gear.visible = pose.gear > 0.04;
      c.model.gear.position.y = (1 - pose.gear) * 1.8;
      c.model.gear.scale.y = 0.25 + 0.75 * pose.gear;
      const here = Math.hypot(px - pose.x, pz - pose.z);
      root.visible = here < 7000;
      if (here < 1500) for (const p of c.model.props) spinProp(p, pose.rpm * 1.3, dt);
      c.model.beacon.visible = blink && pose.rpm > 0;
      for (const n of c.model.nav) n.visible = here < 3000;

      // schodki dojeżdżają z boku, gdy silniki staną
      const dz = c.model.door.z;
      c.stairs.visible = near.visible;
      c.stairs.position.set(c.stand + c.model.door.x + 0.1 + (1 - pose.parked) * 9, Y, STAND_Z + dz);
      // kolizja kadłuba tylko nisko przy ziemi
      const along = Math.abs(Math.sin(c.yaw));
      const hx = c.model.halfL * along + c.model.halfW * (1 - along);
      const hz = c.model.halfW * along + c.model.halfL * (1 - along);
      const solidNow = pose.alt < 2 && pose.rpm < 1;
      c.box.minX = solidNow ? pose.x - hx : 0;
      c.box.maxX = solidNow ? pose.x + hx : 0;
      c.box.minZ = solidNow ? pose.z - hz : 0;
      c.box.maxZ = solidNow ? pose.z + hz : 0;

      const far = Math.hypot(here, pose.alt);
      const jet = c.model.props.length === 0;
      const gain = far < 2500 ? (0.16 * pose.noise) / (1 + (far / 220) ** 2) : 0;
      c.voice.set(gain, jet ? 120 + pose.rpm * 6 : 42 + pose.rpm * 1.6, jet ? 2600 : 700);
    }

    if (dist > 2600) return;
    radar.rotation.y = t * 1.4;
    lights[5].visible = blink;
    sock.rotation.set(0.12 + Math.sin(t * 3.1) * 0.05, WEST + Math.sin(t * 0.7) * 0.2, 0);
    if (!near.visible) return;
    for (let i = 0; i < walks.length; i++) {
      const [x0, z0, x1, z1] = walks[i];
      const len = Math.hypot(x1 - x0, z1 - z0);
      let x = x0;
      let z = z0;
      let h = i * 1.9;
      let bob = 0;
      if (len > 0.1) {
        const cycle = ((t * 1.1) / (len * 2) + i * 0.137) % 1;
        const f = cycle < 0.5 ? cycle * 2 : 2 - cycle * 2;
        x += (x1 - x0) * f;
        z += (z1 - z0) * f;
        h = Math.atan2(x1 - x0, z1 - z0) + (cycle < 0.5 ? 0 : Math.PI);
        bob = Math.abs(Math.sin(t * 5.5 + i)) * 0.05;
      }
      people.setMatrixAt(i, matrix.compose(vec.set(x, Y + 0.06 + bob, z), quat.setFromAxisAngle(up, h), one));
    }
    people.instanceMatrix.needsUpdate = true;
  };

  const dispose = (): void => {
    for (const s of fixed) s.mask = 0;
    const boxes = new Set(crafts.map((c) => c.box));
    collision.live = collision.live.filter((b) => !boxes.has(b));
    for (const c of crafts) c.voice.dispose();
    group.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      const material = m.material as (THREE.Material & { map?: THREE.Texture }) | undefined;
      material?.map?.dispose();
      material?.dispose();
    });
    people.dispose();
    group.clear();
    group.removeFromParent();
  };

  return { group, update, dispose };
}
