/**
 * mineCaverns.ts — bryły wielkich grot Kopalni S-47: ściany, dno, filary, wloty chodników i światło.
 *
 * Kształt (obrys, dno, kładki) opisuje `mineLevels.ts`; tutaj powstaje z niego geometria. Groty budują się
 * po kawałku (`buildCavern` jest generatorem), gdy gracz się zbliża, więc wejście do kopalni nie trwa dłużej.
 * Wyposażenie i ludzi dokłada `mineWorks.ts`.
 *
 * Cienie: dla każdego wierzchołka dna i ścian sprawdzamy z góry, które z ośmiu reflektorów widzi.
 */

import * as THREE from 'three';
import { FLOODS, Kit, mat4, Signs, smooth, type Mats, type SignStyle } from './mineKit';
import { cavernDome, cavernFloor, cavernPorts, cavernQ, floorGrid, rockNoise, WALL_TOP, type MineCavern } from './mineLevels';
import { furnishCavern, prepareCavern } from './mineWorks';

/** Reflektor groty, współrzędne względem środka groty i poziomu torów. */
export interface FloodLamp {
  x: number; y: number; z: number;
  color: number;
  /** Światłość; przy 40 m daje mniej więcej `power / 1600`. */
  power: number;
  /** Maszt z oprawą i snopem skierowanym w ten punkt; bez tego samo światło (łuna wody, kryształy). */
  aim?: readonly [number, number, number];
}

export type MinerAct = 'pick' | 'drill' | 'shovel' | 'push' | 'walk' | 'stand' | 'sit' | 'point' | 'kneel';

export interface MinerSpec {
  x: number; z: number;
  /** Zwrot: 0 = +Z. */
  ry: number;
  act: MinerAct;
  /** Wysokość względem poziomu torów; bez niej grunt w tym miejscu. */
  y?: number;
  /** Druga końcówka trasy (idzie tam i z powrotem); przy `push` pcha wózek. */
  to?: readonly [number, number];
  female?: boolean;
  /** Bez kasku i roboczego drelichu. */
  civil?: boolean;
}

export interface CavernCtx {
  c: MineCavern;
  m: Mats;
  k: Kit;
  signs: Signs;
  rnd: () => number;
  group: THREE.Group;
  lamps: FloodLamp[];
  miners: MinerSpec[];
  /** Dno w punkcie lokalnym. */
  ground: (u: number, v: number) => number;
  sign: (lines: string[], w: number, h: number, x: number, y: number, z: number, ry: number, style?: SignStyle) => void;
  /** Belka między dwoma punktami. */
  strut: (mat: THREE.Material, a: readonly [number, number, number], b: readonly [number, number, number], w: number, h?: number) => void;
  block: (u: number, v: number, w: number, d: number) => void;
  /** Punkt dla wędrownej puli świateł (lampa, przy której się przechodzi). */
  light: (x: number, y: number, z: number, color: number, power: number, range: number) => void;
  tick: (fn: (t: number, dt: number) => void) => void;
}

export interface BuiltCavern {
  c: MineCavern;
  group: THREE.Group;
  lamps: FloodLamp[];
  miners: MinerSpec[];
  ticks: Array<(t: number, dt: number) => void>;
  blocks: MineBlock[];
  points: MinePoint[];
}

/** Przeszkoda na danej wysokości: ktoś na moście nie potyka się o skrzynię na dnie. */
export interface MineBlock { minX: number; maxX: number; minZ: number; maxZ: number; y: number }

export interface MinePoint {
  x: number; y: number; z: number;
  color: number; power: number; range: number;
  /** 0 = sprawna; inaczej ziarno migotania. */
  fault: number;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Siatka z cieniami
// ─────────────────────────────────────────────────────────────────────────────

/** Trójkąty z barwą warstw solnych i widocznością reflektorów w wierzchołkach. */
class Rock {
  private pos: number[] = [];
  private nor: number[] = [];
  private col: number[] = [];
  private va: number[] = [];
  private vb: number[] = [];

  tri(p: readonly number[][], c: readonly number[][], vis: readonly Uint8Array[]): void {
    const [a, b, d] = p;
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    for (let i = 0; i < 3; i++) {
      this.pos.push(p[i][0], p[i][1], p[i][2]);
      this.nor.push(nx * 127, ny * 127, nz * 127);
      this.col.push(c[i][0] * 255, c[i][1] * 255, c[i][2] * 255);
      for (let k = 0; k < 4; k++) { this.va.push(vis[i][k]); this.vb.push(vis[i][k + 4]); }
    }
  }

  build(mat: THREE.Material): THREE.Mesh | null {
    if (this.pos.length === 0) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(Int8Array.from(this.nor), 3, true));
    g.setAttribute('color', new THREE.BufferAttribute(Uint8Array.from(this.col), 3, true));
    g.setAttribute('aVisA', new THREE.BufferAttribute(Uint8Array.from(this.va), 4, true));
    g.setAttribute('aVisB', new THREE.BufferAttribute(Uint8Array.from(this.vb), 4, true));
    this.pos = []; this.nor = []; this.col = []; this.va = []; this.vb = [];
    const mesh = new THREE.Mesh(g, mat);
    mesh.matrixAutoUpdate = false;
    return mesh;
  }
}

/** Barwa skały: poziome warstwy soli, miejscami rdzawe i różowe; `wet` ciemnieje przy wodzie. */
function strata(c: MineCavern, x: number, y: number, z: number, out: number[] = [0, 0, 0]): number[] {
  const wav = rockNoise(x / 31, z / 31, c.seed + 90) * 3;
  const band = 0.5 + 0.5 * Math.sin((y + wav) * 0.55 + c.seed);
  const thin = smooth(0.8, 1, 0.5 + 0.5 * Math.sin((y + wav * 1.4) * 1.9 + 1.3));
  const rust = smooth(0.25, 0.75, rockNoise(x / 24, (z + y * 2.2) / 24, c.seed + 60));
  const ice = c.kind === 'crystal' || c.kind === 'lake' ? 1 : 0;
  let r = 0.7 + band * 0.24, g = 0.67 + band * 0.24, b = 0.62 + band * 0.24;
  r = r - thin * 0.16 + rust * 0.1; g = g - thin * 0.17 - rust * 0.1; b = b - thin * 0.17 - rust * 0.2;
  if (ice) { r -= 0.13; g -= 0.02; b += 0.05; }
  if (c.water !== undefined && y < c.water + 1.6) { const k = 1 - 0.45 * smooth(c.water + 1.6, c.water + 0.3, y); r *= k; g *= k; b *= k; }
  out[0] = Math.min(1, Math.max(0, r)); out[1] = Math.min(1, Math.max(0, g)); out[2] = Math.min(1, Math.max(0, b));
  return out;
}

/** Które reflektory widzi punkt: promień po siatce dna i po filarach. */
function visibility(c: MineCavern, lamps: readonly FloodLamp[], x: number, y: number, z: number): Uint8Array {
  const out = new Uint8Array(FLOODS);
  for (let i = 0; i < lamps.length && i < FLOODS; i++) {
    const l = lamps[i];
    const dx = l.x - x, dy = l.y - y, dz = l.z - z;
    const len = Math.hypot(dx, dy, dz);
    const n = Math.min(26, Math.max(5, Math.ceil(len / 6)));
    let v = 1;
    for (let s = 1; s < n && v > 0.02; s++) {
      const t = s / n;
      const px = x + dx * t, py = y + dy * t, pz = z + dz * t;
      const over = py - cavernFloor(c, px, pz);
      // miękki półcień: im dalej od punktu, tym większy prześwit potrzebny do pełnego światła
      if (over < 1.4) v = Math.min(v, Math.max(0, (over + 0.5) / 1.9));
    }
    for (const p of c.pillars) {
      if (v < 0.02 || p.r < 1.5) continue;
      const k = Math.max(0, Math.min(1, ((p.x - x) * dx + (p.z - z) * dz) / (dx * dx + dz * dz || 1)));
      const near = Math.hypot(x + dx * k - p.x, z + dz * k - p.z);
      // własny filar pomijamy: jego nieoświetloną stronę daje już kąt padania światła (inaczej powstają pionowe pasy)
      const self = Math.hypot(x - p.x, z - p.z) < p.r * 1.95;
      if (!self && k > 0.01 && k < 0.98 && near < p.r + 1.2) v = Math.min(v, Math.max(0, (near - p.r + 0.8) / 2));
    }
    out[i] = Math.round(v * 255);
  }
  return out;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Bryła groty
// ─────────────────────────────────────────────────────────────────────────────

function* shell(ctx: CavernCtx): Generator<void> {
  const { c, m, lamps, group } = ctx;
  const g = floorGrid(c);
  let low = 0;
  for (const h of g.h) low = Math.min(low, h);
  const ports = cavernPorts(c);
  const nt = Math.max(72, Math.round(((c.w + c.d) * 1.6) / 4.6));
  const ys: Array<{ y: number; q: number }> = [];
  const wallRows = Math.max(3, Math.ceil((WALL_TOP - low + 1) / 4.5));
  for (let j = 0; j <= wallRows; j++) ys.push({ y: low - 1 + ((WALL_TOP - low + 1) * j) / wallRows, q: 1 });
  const dome = Math.max(12, Math.round((c.w / 2 + c.roof) / 7));
  for (let j = 1; j <= dome; j++) {
    const f = (j / dome) * (Math.PI / 2), e = 2 / 2.3;
    ys.push({ y: WALL_TOP + (c.roof - WALL_TOP) * Math.pow(Math.sin(f), e), q: Math.pow(Math.max(0, Math.cos(f)), e) });
  }
  const rough = c.kind === 'chapel' ? 0.35 : c.w > 200 ? 3.4 : 2.4;
  const P: number[][][] = [], C: number[][][] = [], V: Uint8Array[][] = [];
  for (let j = 0; j < ys.length; j++) {
    const pr: number[][] = [], cr: number[][] = [], vr: Uint8Array[] = [];
    for (let i = 0; i < nt; i++) {
      const a = (i / nt) * Math.PI * 2;
      const dx = Math.cos(a) * c.w, dz = Math.sin(a) * c.d;
      const t = ys[j].q / cavernQ(c, dx, dz);
      let x = dx * t, z = dz * t, y = ys[j].y;
      // przy wlotach chodników ściana jest równa, dalej faluje i ma półki warstw
      let calm = 1;
      for (const p of ports) {
        const along = p.alongX ? x : z, across = Math.abs((p.alongX ? z : x) - p.off);
        if (along * p.side < 0) continue;
        calm = Math.min(calm, smooth(0.8, 7, Math.max(across - p.hw, y - p.h, -y - 0.5)));
      }
      // szum liczony w metrach, nie w kątach: na środku sklepienia nie zbiegają się promieniste fałdy
      const n = 0.5 + 0.42 * rockNoise((x + y * 0.85) / 15, (z - y * 0.7) / 15, c.seed) + 0.26 * rockNoise((x - y * 0.8) / 6.5, (z + y * 0.9) / 6.5, c.seed + 1);
      const ledge = 0.35 * smooth(0.55, 0.9, 0.5 + 0.5 * Math.sin(y * 0.8 + rockNoise(x / 37, z / 37, c.seed) * 3));
      const pull = Math.max(0, n * rough + ledge * rough * 0.6) * calm;
      const len = Math.hypot(x, z) || 1;
      const flat = Math.min(1, ys[j].q * 1.4);
      x -= (x / len) * pull * flat; z -= (z / len) * pull * flat;
      if (j > wallRows) y -= pull * (1 - ys[j].q) * 2;
      pr.push([x, y, z]);
      cr.push(strata(c, x, y, z));
      // punkt odsunięty od ściany, żeby nie zasłaniał się sam
      vr.push(visibility(c, lamps, x - (x / len) * 1.2, y, z - (z / len) * 1.2));
    }
    P.push(pr); C.push(cr); V.push(vr);
    yield;
  }
  const r = new Rock();
  for (let j = 0; j < ys.length - 1; j++) for (let i = 0; i < nt; i++) {
    const k = (i + 1) % nt;
    // przekątna na zmianę: bez ukośnych pasów na ścianie
    const q: Array<[number, number]> = [[j, i], [j, k], [j + 1, k], [j + 1, i]];
    const tris = (i + j) % 2 ? [[0, 1, 2], [0, 2, 3]] : [[0, 1, 3], [1, 2, 3]];
    for (const t of tris) r.tri(t.map((s) => P[q[s][0]][q[s][1]]), t.map((s) => C[q[s][0]][q[s][1]]), t.map((s) => V[q[s][0]][q[s][1]]));
  }
  const at = new THREE.Vector3(c.x, c.level, c.z);
  const cut = ports.map((p) => {
    const s = p.side * ((p.alongX ? c.w : c.d) / 2);
    return {
      c: new THREE.Vector3(p.alongX ? s : p.off, p.h / 2, p.alongX ? p.off : s).add(at),
      h: p.alongX ? new THREE.Vector3(9, p.h / 2, p.hw) : new THREE.Vector3(p.hw, p.h / 2, 9),
    };
  });
  // zawsze cztery otwory: jeden program shadera dla wszystkich grot
  while (cut.length < 4) cut.push({ c: new THREE.Vector3(), h: new THREE.Vector3(-1, -1, -1) });
  const mesh = r.build(m.bigWall(cut));
  if (mesh) { mesh.name = 'jaskinia-sciany'; group.add(mesh); }
}

function* ground(ctx: CavernCtx): Generator<void> {
  const { c, m, lamps, group } = ctx;
  const g = floorGrid(c);
  const steep = new Rock(), flat = new Rock();
  const V: Array<Uint8Array | null> = new Array(g.nx * g.nz).fill(null);
  const C: number[][] = new Array(g.nx * g.nz);
  const q = new Float32Array(g.nx * g.nz);
  // wierzchołki na urwiskach zsuwają się na krawędź albo do podnóża: ściana jest gładka, a nie w zęby siatki
  const X = new Float32Array(g.nx * g.nz), Y = Float32Array.from(g.h), Z = new Float32Array(g.nx * g.nz);
  const snap = (k: number, x: number, z: number): void => {
    X[k] = x; Z[k] = z;
    const e = g.step / 2, gx = c.floor(x + e, z) - c.floor(x - e, z), gz = c.floor(x, z + e) - c.floor(x, z - e);
    const s = Math.hypot(gx, gz);
    if (s < g.step * 0.9) return;
    const dx = gx / s, dz = gz / s, N = 6, reach = g.step * 0.62;
    const h = Array.from({ length: N * 2 + 1 }, (_, i) => c.floor(x + dx * reach * (i / N - 1), z + dz * reach * (i / N - 1)));
    const lo = Math.min(...h), hi = Math.max(...h), eps = (hi - lo) * 0.09;
    const up = h[N] - lo > hi - h[N];
    let best = N;
    // w górę zbocza szukamy pierwszego punktu na półce, w dół — pierwszego u podnóża
    if (up) { for (let i = 0; i <= N * 2; i++) if (h[i] >= hi - eps) { best = i; break; } }
    else for (let i = N * 2; i >= 0; i--) if (h[i] <= lo + eps) { best = i; break; }
    X[k] = x + dx * reach * (best / N - 1);
    Z[k] = z + dz * reach * (best / N - 1);
    Y[k] = h[best];
  };
  for (let j = 0; j < g.nz; j++) {
    for (let i = 0; i < g.nx; i++) {
      const k = j * g.nx + i;
      snap(k, g.x0 + i * g.step, g.z0 + j * g.step);
      const x = X[k], z = Z[k], y = Y[k];
      q[k] = cavernQ(c, x, z);
      if (q[k] > 1.12) continue;
      V[k] = visibility(c, lamps, x, y + 0.7, z);
      C[k] = strata(c, x, y, z);
      // zagłębienia i podnóża urwisk są ciemniejsze (światło odbite tam nie dochodzi)
      let hi = 0;
      for (const [a, b] of [[3, 0], [-3, 0], [0, 3], [0, -3]]) {
        const n = Math.max(0, Math.min(g.nx - 1, i + a)) + Math.max(0, Math.min(g.nz - 1, j + b)) * g.nx;
        hi = Math.max(hi, g.h[n] - y);
      }
      const dim = 1 - 0.3 * smooth(1, 9, hi);
      C[k] = C[k].map((v) => v * dim);
    }
    if (j % 4 === 0) yield;
  }
  for (let j = 0; j < g.nz - 1; j++) for (let i = 0; i < g.nx - 1; i++) {
    const a = j * g.nx + i, b = a + 1, d = a + g.nx, e = d + 1;
    if (Math.min(q[a], q[b], q[d], q[e]) > 1.03) continue;
    const P = (k: number): number[] => [X[k], Y[k] - 0.03, Z[k]];
    // podział jak w `cavernFloor`: przekątna (0,1)–(1,0)
    for (const t of [[a, d, b], [e, b, d]]) {
      if (t.some((k) => !V[k])) continue;
      const hs = t.map((k) => Y[k]);
      const cliff = Math.max(...hs) - Math.min(...hs) > g.step * 0.85;
      (cliff ? steep : flat).tri(t.map(P), t.map((k) => C[k]), t.map((k) => V[k]!));
    }
    if (i === 0 && j % 10 === 0) yield;
  }
  for (const [r, mat, name] of [[flat, m.bigFloor, 'dno'], [steep, m.bigRock, 'urwiska']] as const) {
    const mesh = r.build(mat);
    if (mesh) { mesh.name = `jaskinia-${name}`; group.add(mesh); }
    yield;
  }
}

/** Filary solne pozostawione przez górników: grube, rozszerzone u stropu i u podstawy. */
function* columns(ctx: CavernCtx): Generator<void> {
  const { c, m, lamps, group } = ctx;
  if (c.kind === 'chapel' || c.kind === 'lake') return;
  const r = new Rock();
  for (const p of c.pillars) {
    if (p.r < 3) continue;
    const y0 = ctx.ground(p.x, p.z) - 2.5, y1 = cavernDome(c, cavernQ(c, p.x, p.z)) + 1;
    const rows = Math.max(5, Math.ceil((y1 - y0) / 4)), seg = 24;
    const P: number[][][] = [], C: number[][][] = [], V: Uint8Array[][] = [];
    for (let j = 0; j <= rows; j++) {
      const t = j / rows, y = y0 + (y1 - y0) * t;
      const flare = 0.86 + 0.9 * Math.pow(t, 7) + 0.3 * Math.pow(1 - t, 5);
      const pr: number[][] = [], cr: number[][] = [], vr: Uint8Array[] = [];
      for (let i = 0; i < seg; i++) {
        const a = (i / seg) * Math.PI * 2;
        const rad = p.r * flare * (0.92 + 0.13 * rockNoise(a * 2.2 + p.x, y / 4, c.seed + 5) + 0.05 * Math.sin(y * 1.7));
        const x = p.x + Math.cos(a) * rad, z = p.z + Math.sin(a) * rad;
        pr.push([x, y, z]); cr.push(strata(c, x, y, z));
        vr.push(visibility(c, lamps, p.x + Math.cos(a) * (rad + 0.8), Math.max(y, ctx.ground(x, z) + 0.6), p.z + Math.sin(a) * (rad + 0.8)));
      }
      P.push(pr); C.push(cr); V.push(vr);
    }
    for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) {
      const k = (i + 1) % seg;
      const q = [[j, i], [j + 1, i], [j + 1, k], [j, k]];
      for (const t of [[0, 1, 2], [0, 2, 3]]) r.tri(t.map((s) => P[q[s][0]][q[s][1]]), t.map((s) => C[q[s][0]][q[s][1]]), t.map((s) => V[q[s][0]][q[s][1]]));
    }
    yield;
  }
  const mesh = r.build(m.bigRock);
  if (mesh) { mesh.name = 'jaskinia-filary'; group.add(mesh); }
}

/** Betonowa brama tam, gdzie chodnik wchodzi do groty; zakrywa styk rury chodnika ze ścianą. */
function portals(ctx: CavernCtx): void {
  const { c, k, m } = ctx;
  for (const p of cavernPorts(c)) {
    const edge = p.side * ((p.alongX ? c.w : c.d) / 2 - 1.4);
    const at = (along: number, across: number): [number, number] => (p.alongX ? [along, p.off + across] : [p.off + across, along]);
    const size = (l: number, a: number): [number, number] => (p.alongX ? [l, a] : [a, l]);
    for (const s of [-1, 1]) {
      const [x, z] = at(edge, s * (p.hw + 0.62)), [w, d] = size(4.4, 1.3);
      k.box(m.concrete, w, p.h + 1.6, d, x, -0.6, z);
      const [bx, bz] = at(edge - p.side * 2.35, s * (p.hw + 0.62)), [bw, bd] = size(0.5, 1.9);
      k.box(m.concrete, bw, p.h + 2, bd, bx, -0.6, bz);
    }
    const [x, z] = at(edge, 0), [w, d] = size(4.4, p.hw * 2 + 2.5);
    k.box(m.concrete, w, 1.5, d, x, p.h - 0.02, z);
    const [ix, iz] = at(edge - p.side * 2.4, 0), [iw, id] = size(0.5, p.hw * 2 + 4.2);
    k.box(m.concrete, iw, 1.9, id, ix, p.h + 0.04, iz);
    const face = p.alongX ? (p.side > 0 ? -Math.PI / 2 : Math.PI / 2) : p.side > 0 ? Math.PI : 0;
    const [sx, sz] = at(edge - p.side * 2.68, 0);
    ctx.sign([c.label.split(' — ')[0].toUpperCase(), `POZIOM ${Math.round(c.level)} m`], 8, 1.35, sx, p.h + 1, sz, face, { glow: 0.75 });
    for (const s of [-1, 1]) {
      const [lx, lz] = at(edge - p.side * 2.9, s * (p.hw + 1.1));
      k.ball(m.bulb, 0.2, lx, p.h - 0.4, lz);
    }
    const [px, pz] = at(edge - p.side * 5, 0);
    ctx.light(px, 5, pz, 0xffbe76, 90, 34);
  }
}

let coneMat: THREE.ShaderMaterial | null = null;

/** Snop światła w pyle: stożek gasnący ku końcowi i przy krawędziach. */
function beamMaterial(): THREE.ShaderMaterial {
  return (coneMat ??= new THREE.ShaderMaterial({
    name: 'SolMineBeam',
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false,
    vertexShader: /* glsl */ `
      attribute vec3 aTint; varying vec3 vN; varying vec3 vV; varying float vT; varying vec3 vTint;
      void main() {
        vT = uv.y; vTint = aTint;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vN; varying vec3 vV; varying float vT; varying vec3 vTint;
      void main() {
        float e = pow(abs(dot(normalize(vN), normalize(vV))), 2.2);
        gl_FragColor = vec4(vTint * e * pow(vT, 2.4) * 0.17, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
}

function masts(ctx: CavernCtx): void {
  const { k, m, lamps, ground } = ctx;
  const cones: THREE.BufferGeometry[] = [];
  const up = new THREE.Vector3(0, 1, 0);
  for (const l of lamps) {
    if (!l.aim) continue;
    const y0 = ground(l.x, l.z);
    const head = new THREE.Vector3(l.x, l.y, l.z), aim = new THREE.Vector3(...l.aim);
    const dir = aim.clone().sub(head);
    const reach = Math.min(70, dir.length() * 0.8);
    dir.normalize();
    // kratowy maszt i oprawa z czterech lamp; światło liczymy metr przed nią
    for (const [a, b] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]]) ctx.strut(m.steel, [l.x + a, y0 - 0.3, l.z + b], [l.x + a * 0.35, l.y - 0.4, l.z + b * 0.35], 0.11);
    for (let y = y0 + 1; y < l.y - 1; y += 1.7) {
      const f = 1 - (0.65 * (y - y0)) / (l.y - y0);
      ctx.strut(m.steel, [l.x - 0.5 * f, y, l.z - 0.5 * f], [l.x + 0.5 * f, y + 1.4, l.z + 0.5 * f], 0.05);
      ctx.strut(m.steel, [l.x + 0.5 * f, y, l.z - 0.5 * f], [l.x - 0.5 * f, y + 1.4, l.z + 0.5 * f], 0.05);
    }
    const ry = Math.atan2(dir.x, dir.z), rx = -Math.asin(dir.y);
    const M = mat4(l.x, l.y, l.z, ry, 1, 1, 1, rx);
    const part = (mat: THREE.Material, g: THREE.BufferGeometry): void => k.geo(mat, g, M);
    part(m.iron, new THREE.BoxGeometry(2.3, 1.5, 0.35));
    for (const [a, b] of [[-0.55, 0.34], [0.55, 0.34], [-0.55, -0.34], [0.55, -0.34]]) part(m.bulbCold, new THREE.CircleGeometry(0.27, 14).translate(a, b, 0.19));
    ctx.block(l.x, l.z, 1.3, 1.3);
    const cone = new THREE.CylinderGeometry(0.9, reach * 0.33, reach, 22, 1, true);
    cone.applyMatrix4(new THREE.Matrix4().compose(head.clone().addScaledVector(dir, reach / 2 + 0.3), new THREE.Quaternion().setFromUnitVectors(up, dir.clone().negate()), new THREE.Vector3(1, 1, 1)));
    const col = new THREE.Color(l.color), n = cone.attributes.position.count, tint = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) tint.set([col.r, col.g, col.b], i * 3);
    cone.setAttribute('aTint', new THREE.BufferAttribute(tint, 3));
    cones.push(cone);
  }
  for (const g of cones) {
    const mesh = new THREE.Mesh(g, beamMaterial());
    mesh.matrixAutoUpdate = false;
    mesh.renderOrder = 6;
    ctx.group.add(mesh);
  }
}

/** Pusty plac budowy: grupa w punkcie `at`, narzędzia i listy, które zapełnia wyposażenie. */
export function openSite(m: Mats, signs: Signs, rnd: () => number, name: string, at: { x: number; y: number; z: number }, ground: (u: number, v: number) => number, c: MineCavern): { ctx: CavernCtx; built: BuiltCavern } {
  const group = new THREE.Group();
  group.name = name;
  group.position.set(at.x, at.y, at.z);
  const k = new Kit();
  const built: BuiltCavern = { c, group, lamps: [], miners: [], ticks: [], blocks: [], points: [] };
  const A = new THREE.Vector3(), B = new THREE.Vector3(), Z = new THREE.Vector3(0, 0, 1), one = new THREE.Vector3(1, 1, 1);
  const ctx: CavernCtx = {
    c, m, k, signs, rnd, group, lamps: built.lamps, miners: built.miners, ground,
    sign: (lines, w, h, x, y, z, ry, style) => k.plane(signs.of(lines, w / h, style), w, h, x, y, z, { ry }),
    strut: (mat, a, b, w, h = w) => {
      A.set(...a); B.set(...b).sub(A);
      const len = B.length();
      if (len < 0.01) return;
      A.addScaledVector(B, 0.5);
      B.divideScalar(len);
      // belka trzyma pion: obrót najpierw wokół osi pionowej, potem pochylenie
      const q = Math.abs(B.y) > 0.999
        ? new THREE.Quaternion().setFromUnitVectors(Z, B)
        : new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.asin(B.y), Math.atan2(B.x, B.z), 0, 'YXZ'));
      k.geo(mat, new THREE.BoxGeometry(w, h, len), new THREE.Matrix4().compose(A, q, one));
    },
    block: (u, v, w, d) => built.blocks.push({ minX: at.x + u - w / 2, maxX: at.x + u + w / 2, minZ: at.z + v - d / 2, maxZ: at.z + v + d / 2, y: at.y + ground(u, v) }),
    light: (x, y, z, color, power, range) => built.points.push({ x: at.x + x, y: at.y + y, z: at.z + z, color, power, range, fault: 0 }),
    tick: (fn) => built.ticks.push(fn),
  };
  return { ctx, built };
}

/** Buduje grotę po kawałku; ostatni krok oddaje gotową grupę. */
export function* buildCavern(c: MineCavern, m: Mats, signs: Signs, rnd: () => number): Generator<void, BuiltCavern> {
  const { ctx, built } = openSite(m, signs, rnd, `jaskinia-${c.id}`, { x: c.x, y: c.level, z: c.z }, (u, v) => cavernFloor(c, u, v), c);
  const { group, k } = ctx;
  floorGrid(c);
  yield;
  yield* prepareCavern(ctx);
  furnishCavern(ctx);
  yield;
  portals(ctx);
  masts(ctx);
  yield;
  group.add(k.finish());
  yield;
  yield* shell(ctx);
  yield* ground(ctx);
  yield* columns(ctx);
  group.updateMatrix();
  group.matrixAutoUpdate = false;
  return built;
}
