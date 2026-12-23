/**
 * ProceduralTextures.ts — wszystkie tekstury świata zewnętrznego, malowane w locie (Canvas2D).
 *
 * Każda powierzchnia (`SurfaceMaps`) to dwie kafelkowalne mapy:
 *   • map — kolor (sRGB),
 *   • orm — dane liniowe: R = wysokość (bumpMap), G = chropowatość (roughnessMap), B = metaliczność
 *           (metalnessMap). Three.js czyta dokładnie te kanały, więc jedna tekstura obsługuje
 *           trzy sloty materiału i trafia do GPU tylko raz.
 *
 * Szum liczony jest raz (trzy kafelkowalne pola 512×512) i tylko próbkowany przez kolejne
 * generatory — całkowite mnożniki współrzędnych zachowują bezszwowość.
 */

import * as THREE from 'three';

// ─────────────────────────────────────────────────────────────────────────────
//  Typy publiczne
// ─────────────────────────────────────────────────────────────────────────────

export interface SurfaceMaps {
  map: THREE.Texture;
  orm: THREE.Texture;
  /** Rozmiar kafla w metrach (do mapowania UV w skali świata). */
  tile: number;
}

export interface TextureLibrary {
  plaster: SurfaceMaps;
  plasterDamp: SurfaceMaps;
  brick: SurfaceMaps;
  concrete: SurfaceMaps;
  /** Płyty betonowe 2×2 na kafel: chodniki i wielka płyta bloków. */
  paving: SurfaceMaps;
  stone: SurfaceMaps;
  wood: SurfaceMaps;
  woodDark: SurfaceMaps;
  roofRust: SurfaceMaps;
  roofTin: SurfaceMaps;
  roofSlate: SurfaceMaps;
  metal: SurfaceMaps;
  salt: SurfaceMaps;
  cloth: SurfaceMaps;
  bark: SurfaceMaps;
  /** RGBA = detal: R trawa, G glina, B szuter, A sól (dane liniowe). */
  ground: THREE.DataTexture;
  /** Zawilgocenie ścian; U = 6 m, V = 0..1 od podstawy. R = wilgoć, G = wykwity soli, B = zacieki spod okapu. */
  grime: THREE.Texture;
  /** Atlas okien 4×2: górny rząd (v 0.5–1) zapalone, dolny ciemne. */
  windows: THREE.Texture;
  /** Przeszklone drzwi z ciepłym światłem (UV 0..1). */
  litDoor: THREE.Texture;
  posters: THREE.Texture[];
  willow: THREE.DataTexture;
  twigs: THREE.DataTexture;
  reeds: THREE.DataTexture;
  grass: THREE.DataTexture;
  glow: THREE.Texture;
  smoke: THREE.Texture;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Szum kafelkowalny
// ─────────────────────────────────────────────────────────────────────────────

const N = 512;
const MASK = N - 1;

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function mix(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function sstep(a: number, b: number, x: number): number {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}

/** Pole fBm 512×512 o podstawowym okresie `period` komórek, znormalizowane do 0..1. */
function makeField(period: number, octaves: number, seed: number): Float32Array {
  const out = new Float32Array(N * N);
  let amp = 1;
  let p = period;
  for (let o = 0; o < octaves && p <= N; o++) {
    const rnd = rng(seed + o * 101);
    const grid = new Float32Array(p * p);
    for (let i = 0; i < grid.length; i++) grid[i] = rnd();
    const ix0 = new Int32Array(N);
    const ix1 = new Int32Array(N);
    const fx = new Float32Array(N);
    for (let x = 0; x < N; x++) {
      const u = (x * p) / N;
      const i = Math.floor(u);
      const f = u - i;
      ix0[x] = i % p;
      ix1[x] = (i + 1) % p;
      fx[x] = f * f * (3 - 2 * f);
    }
    for (let y = 0; y < N; y++) {
      const r0 = ix0[y] * p;
      const r1 = ix1[y] * p;
      const fy = fx[y];
      for (let x = 0; x < N; x++) {
        const a = grid[r0 + ix0[x]];
        const b = grid[r0 + ix1[x]];
        const c = grid[r1 + ix0[x]];
        const d = grid[r1 + ix1[x]];
        const t = fx[x];
        const top = a + (b - a) * t;
        out[y * N + x] += amp * (top + (c + (d - c) * t - top) * fy);
      }
    }
    amp *= 0.52;
    p *= 2;
  }
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < out.length; i++) {
    if (out[i] < lo) lo = out[i];
    if (out[i] > hi) hi = out[i];
  }
  const k = 1 / (hi - lo);
  for (let i = 0; i < out.length; i++) out[i] = (out[i] - lo) * k;
  return out;
}

interface Fields {
  /** duże plamy */
  a: Float32Array;
  /** średnia struktura */
  b: Float32Array;
  /** drobne ziarno */
  c: Float32Array;
}

function at(f: Float32Array, x: number, y: number): number {
  return f[((y & MASK) << 9) + (x & MASK)];
}

function hash2(x: number, y: number, s: number): number {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Rdzeń: malowanie powierzchni piksel po pikselu
// ─────────────────────────────────────────────────────────────────────────────

interface Px {
  r: number;
  g: number;
  b: number;
  h: number;
  rough: number;
  metal: number;
}

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d', { willReadFrequently: true })!];
}

function canvasTexture(c: HTMLCanvasElement, color: boolean, wrap: THREE.Wrapping = THREE.RepeatWrapping): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = wrap;
  t.wrapT = wrap;
  t.anisotropy = 4;
  t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.needsUpdate = true;
  return t;
}

/**
 * Maluje kafel `size`×`size`. Generator dostaje współrzędne w układzie 512×512 (y rośnie w dół —
 * na ścianie „w dół”, na dachu „ku okapowi”), więc mniejsze kafle nadal są bezszwowe.
 */
function paint(size: number, tile: number, fn: (x: number, y: number, o: Px) => void): SurfaceMaps {
  const [cc, cg] = canvas(size, size);
  const [oc, og] = canvas(size, size);
  const ci = cg.createImageData(size, size);
  const oi = og.createImageData(size, size);
  const o: Px = { r: 0, g: 0, b: 0, h: 0.5, rough: 0.9, metal: 0 };
  const k = N / size;
  for (let y = 0, i = 0; y < size; y++) {
    for (let x = 0; x < size; x++, i += 4) {
      o.h = 0.5;
      o.rough = 0.9;
      o.metal = 0;
      fn(x * k, y * k, o);
      ci.data[i] = o.r;
      ci.data[i + 1] = o.g;
      ci.data[i + 2] = o.b;
      ci.data[i + 3] = 255;
      oi.data[i] = o.h * 255;
      oi.data[i + 1] = o.rough * 255;
      oi.data[i + 2] = o.metal * 255;
      oi.data[i + 3] = 255;
    }
  }
  cg.putImageData(ci, 0, 0);
  og.putImageData(oi, 0, 0);
  return { map: canvasTexture(cc, true), orm: canvasTexture(oc, false), tile };
}

function set(o: Px, r: number, g: number, b: number): void {
  o.r = r;
  o.g = g;
  o.b = b;
}

function blend(o: Px, r: number, g: number, b: number, t: number): void {
  o.r += (r - o.r) * t;
  o.g += (g - o.g) * t;
  o.b += (b - o.b) * t;
}

function shade(o: Px, k: number): void {
  o.r *= k;
  o.g *= k;
  o.b *= k;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Powierzchnie
// ─────────────────────────────────────────────────────────────────────────────

/** Wątek cegły: 16 warstw × 8 cegieł na kafel. Zapisuje kolor i wysokość do `o`. */
function brickInto(o: Px, F: Fields, x: number, y: number, rows: number, cols: number): void {
  const rh = N / rows;
  const bw = N / cols;
  const row = Math.floor(y / rh);
  const wob = (at(F.b, x * 2, y * 2) - 0.5) * 3;
  const xx = x + (row % 2 ? bw / 2 : 0) + wob;
  const col = ((Math.floor(xx / bw) % cols) + cols) % cols;
  const fx = (((xx % bw) + bw) % bw) / bw;
  const fy = (y - row * rh) / rh;
  const ex = Math.min(fx, 1 - fx) * bw;
  const ey = Math.min(fy, 1 - fy) * rh;
  const inside = sstep(0.8, 3.2, Math.min(ex, ey));
  const id = hash2(col, row, 7);
  const g = at(F.c, x, y);
  set(o, mix(122, 164, id) - g * 22, mix(80, 106, id) - g * 14, mix(64, 84, id) - g * 10);
  if (id > 0.86) blend(o, 74, 54, 50, 0.7); // przepalone
  blend(o, 158, 148, 128, 1 - inside);
  shade(o, 0.86 + 0.22 * at(F.a, x, y));
  o.h = 0.25 + 0.5 * inside + (g - 0.5) * 0.16;
  o.rough = 0.92 - 0.06 * inside;
}

function makePlaster(F: Fields, peelAt: number, dirt: number, seed: number): SurfaceMaps {
  return paint(512, 4.2, (x, y, o) => {
    const a = at(F.a, x + seed, y + seed * 3);
    const b = at(F.b, x + seed * 5, y + seed);
    const c = at(F.c, x, y + seed);
    // pociągnięcia kielni / pędzla i wypłowiałe łaty
    const brush = at(F.b, x + seed, y * 3 + 40);
    const patch = sstep(0.52, 0.56, at(F.a, x * 2 + 90, y + 200 + seed));
    const v = 0.9 + 0.12 * (a - 0.5) + 0.1 * (brush - 0.5) + 0.05 * (c - 0.5);
    set(o, 214 * v, 205 * v, 184 * v);
    blend(o, 226, 221, 205, patch * 0.28);
    // pionowe, wąskie zacieki
    const run = sstep(0.6, 0.86, at(F.b, x * 4 + seed * 7, y)) * sstep(0.35, 0.7, a);
    blend(o, 128, 116, 92, run * dirt);
    blend(o, 116, 122, 92, sstep(0.66, 0.9, at(F.a, x + 300, y + 77 + seed)) * dirt * 0.7); // glony
    o.h = 0.66 + (brush - 0.5) * 0.16 + (c - 0.5) * 0.12;
    o.rough = 0.94;
    // pajęczyna mikropęknięć (grzbiety szumu)
    const crackN = Math.abs(at(F.b, x + 111 + seed, y + 57) - 0.5);
    const crack = (1 - sstep(0.004, 0.016, crackN)) * sstep(0.46, 0.7, at(F.a, x + 180, y + 20 + seed));
    blend(o, 92, 82, 68, crack * 0.75);
    o.h -= crack * 0.3;
    // odpadnięty tynk → cegła
    const peel = a * 0.62 + b * 0.38;
    const open = sstep(peelAt, peelAt + 0.018, peel);
    if (open > 0) {
      const pr = o.r;
      const pg = o.g;
      const pb = o.b;
      const ph = o.h;
      brickInto(o, F, x, y, 32, 14);
      shade(o, 0.9);
      const lip = 1 - sstep(peelAt + 0.018, peelAt + 0.05, peel);
      shade(o, 1 - lip * 0.42); // cień krawędzi tynku
      o.r = mix(pr, o.r, open);
      o.g = mix(pg, o.g, open);
      o.b = mix(pb, o.b, open);
      o.h = mix(ph, o.h * 0.45, open);
    } else {
      const rim = sstep(peelAt - 0.045, peelAt, peel);
      blend(o, 190, 176, 150, rim * 0.6);
      o.h += rim * 0.1;
    }
  });
}

function makeConcrete(F: Fields): SurfaceMaps {
  return paint(512, 3.4, (x, y, o) => {
    const board = Math.floor(y / 64);
    const fy = (y % 64) / 64;
    const a = at(F.a, x, y);
    const c = at(F.c, x, y);
    const grain = at(F.b, x + board * 97, y * 6); // odcisk słojów szalunku
    const v = 0.84 + (hash2(board, 3, 5) - 0.5) * 0.12 + (a - 0.5) * 0.26 + (grain - 0.5) * 0.1 + (c - 0.5) * 0.06;
    set(o, 176 * v, 172 * v, 160 * v);
    o.h = 0.6 + (grain - 0.5) * 0.24 + (hash2(board, 9, 1) - 0.5) * 0.12;
    o.rough = 0.93;
    // spoiny desek i pionowe styki
    const joint = 1 - sstep(0.01, 0.045, Math.min(fy, 1 - fy));
    const vx = (x + (board % 2) * 256) % 512;
    const vjoint = 1 - sstep(1, 3, Math.min(vx, 512 - vx));
    const j = Math.max(joint, vjoint * 0.8);
    blend(o, 98, 94, 84, j * 0.6);
    o.h -= j * 0.26;
    // pory powietrzne
    const pore = sstep(0.83, 0.9, at(F.c, x * 2 + 31, y * 2 + 11)) * sstep(0.4, 0.7, at(F.b, x + 17, y + 60));
    blend(o, 86, 82, 74, pore * 0.7);
    o.h -= pore * 0.3;
    // zacieki i rdza ze zbrojenia
    const run = sstep(0.55, 0.85, at(F.b, x * 4 + 33, y)) * sstep(0.4, 0.75, at(F.a, x + 60, y + 190));
    blend(o, 92, 88, 78, run * 0.5);
    const rust = sstep(0.76, 0.93, at(F.b, x * 3 + 210, y + 40)) * sstep(0.55, 0.75, at(F.a, x + 330, y + 90));
    blend(o, 142, 88, 52, rust * 0.55);
    const crackN = Math.abs(at(F.a, x + 250, y + 130) - 0.5);
    const crack = (1 - sstep(0.001, 0.007, crackN)) * sstep(0.5, 0.6, at(F.b, x, y + 300));
    blend(o, 70, 66, 58, crack * 0.8);
    o.h -= crack * 0.35;
  });
}

/** Prefabrykowane płyty 2×2 ze spoiną, wyszczerbionymi rogami i plamami wilgoci. */
function makePaving(F: Fields): SurfaceMaps {
  return paint(512, 2, (x, y, o) => {
    const id = hash2(Math.floor(x / 256), Math.floor(y / 256), 13);
    const a = at(F.a, x + 70, y + 30);
    const b = at(F.b, x, y + 90);
    const c = at(F.c, x, y);
    const v = 0.84 + (id - 0.5) * 0.12 + (a - 0.5) * 0.3 + (b - 0.5) * 0.1 + (c - 0.5) * 0.14;
    set(o, 170 * v, 166 * v, 154 * v);
    blend(o, 112, 106, 92, sstep(0.56, 0.78, at(F.a, x + 210, y + 330)) * 0.45);
    const ex = Math.min(x % 256, 256 - (x % 256));
    const ey = Math.min(y % 256, 256 - (y % 256));
    const chip = (b - 0.4) * 9;
    const joint = 1 - sstep(2, 6, Math.min(ex, ey) - Math.max(0, chip) * (ex + ey < 60 ? 2 : 0.5));
    blend(o, 74, 70, 58, joint * 0.75);
    const crackN = Math.abs(at(F.a, x + 120, y + 250) - 0.5);
    const crack = (1 - sstep(0.001, 0.006, crackN)) * sstep(0.5, 0.62, at(F.b, x + 40, y));
    blend(o, 82, 76, 64, crack * 0.7);
    o.h = 0.66 + (c - 0.5) * 0.14 + (b - 0.5) * 0.1 - joint * 0.4 - crack * 0.3;
    o.rough = 0.92;
  });
}

/** Nieregularny mur z kamienia (kafelkowalny Worley). */
function makeStone(F: Fields): SurfaceMaps {
  const nx = 7;
  const ny = 9;
  const cw = N / nx;
  const ch = N / ny;
  const px = new Float32Array(nx * ny);
  const py = new Float32Array(nx * ny);
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      px[j * nx + i] = (i + 0.18 + 0.64 * hash2(i, j, 21) + (j % 2) * 0.4) * cw;
      py[j * nx + i] = (j + 0.2 + 0.6 * hash2(i, j, 22)) * ch;
    }
  }
  return paint(512, 2.6, (x, y, o) => {
    const wx = x + (at(F.b, x, y) - 0.5) * 22;
    const wy = y + (at(F.b, x + 200, y + 90) - 0.5) * 18;
    const ci = Math.floor(wx / cw);
    const cj = Math.floor(wy / ch);
    let d1 = 1e9;
    let d2 = 1e9;
    let id = 0;
    for (let j = cj - 1; j <= cj + 1; j++) {
      for (let i = ci - 2; i <= ci + 1; i++) {
        const ii = ((i % nx) + nx) % nx;
        const jj = ((j % ny) + ny) % ny;
        const q = jj * nx + ii;
        const dx = px[q] + (i - ii) * cw - wx;
        const dy = (py[q] + (j - jj) * ch - wy) * 1.25;
        const d = dx * dx + dy * dy;
        if (d < d1) {
          d2 = d1;
          d1 = d;
          id = q;
        } else if (d < d2) d2 = d;
      }
    }
    const edge = Math.sqrt(d2) - Math.sqrt(d1);
    const inside = sstep(2, 13, edge);
    const t = hash2(id, 5, 31);
    const c = at(F.c, x, y);
    const b = at(F.b, x * 2, y * 2);
    const v = 0.72 + t * 0.34 + (c - 0.5) * 0.16 + (b - 0.5) * 0.26;
    set(o, 158 * v, 150 * v, 136 * v);
    if (t > 0.7) blend(o, 150 * v, 126 * v, 100 * v, 0.5);
    blend(o, 104, 98, 84, (1 - inside) * 0.8);
    const moss = sstep(0.58, 0.8, at(F.a, x + 90, y + 40)) * (1 - inside * 0.6);
    blend(o, 92, 98, 58, moss * 0.6);
    o.h = 0.2 + inside * 0.55 + (b - 0.5) * 0.3 + (c - 0.5) * 0.1;
    o.rough = 0.92;
  });
}

/** Pionowe deski (słoje wzdłuż V). `tone` 0 = smołowane, 1 = wypłowiałe, srebrne. */
function makeWood(F: Fields, tone: number, seed: number): SurfaceMaps {
  const planks = 8;
  const pw = N / planks;
  return paint(512, 1.9, (x, y, o) => {
    const p = Math.floor(x / pw);
    const fx = (x - p * pw) / pw;
    const id = hash2(p, seed, 3);
    const off = Math.floor(id * 512);
    // sęk: lokalne ugięcie słojów
    const kx = (p + 0.3 + 0.4 * hash2(p, seed, 8)) * pw;
    const ky = Math.floor(hash2(p, seed, 9) * 512);
    let dy = Math.abs(y - ky);
    dy = Math.min(dy, 512 - dy);
    const kd = Math.hypot((x - kx) * 1.5, dy * 0.55);
    const bend = Math.exp(-(kd * kd) / 420) * 26 * (x > kx ? 1 : -1);
    const grainA = at(F.b, Math.round((x + bend) * 5) + off, y + off);
    const grainB = at(F.c, Math.round((x + bend) * 2) + off, (y >> 3) + off);
    const g = grainA * 0.6 + grainB * 0.4;
    const v = 0.72 + id * 0.3 + (g - 0.5) * 0.62;
    set(o, mix(96, 176, tone) * v, mix(76, 156, tone) * v, mix(57, 128, tone) * v);
    // ciemne żyły pęknięć wzdłuż włókien
    const split = sstep(0.68, 0.84, at(F.b, Math.round((x + bend) * 7) + off * 3, y + 60));
    shade(o, 1 - split * 0.42);
    // sęk
    const knot = Math.exp(-(kd * kd) / 60);
    shade(o, 1 - knot * 0.55);
    // nalot soli i wypłowienie
    const bloom = sstep(0.56, 0.84, at(F.a, x + off, y + seed * 40)) * (0.35 + 0.65 * at(F.c, x, y));
    blend(o, 206, 202, 188, bloom * mix(0.3, 0.42, tone));
    // zielonkawa pleśń
    blend(o, 92, 98, 66, sstep(0.62, 0.86, at(F.a, x + 170, y + 260)) * 0.3);
    const gap = 1 - sstep(0.012, 0.055, Math.min(fx, 1 - fx));
    shade(o, 1 - gap * 0.82);
    o.h = 0.62 + (g - 0.5) * 0.5 - split * 0.2 - gap * 0.55 + (id - 0.5) * 0.14 - knot * 0.1;
    // łby gwoździ
    const ny = Math.min(Math.abs(y - 36), Math.abs(y - 292));
    const nd = Math.hypot(Math.min(Math.abs(fx - 0.2), Math.abs(fx - 0.8)) * pw, ny);
    if (nd < 3) {
      blend(o, 58, 40, 30, 0.85);
      o.h = 0.7;
    } else if (ny < 40 && Math.min(Math.abs(fx - 0.2), Math.abs(fx - 0.8)) * pw < 2 && y > 36) {
      blend(o, 84, 56, 38, 0.3 * (1 - ny / 40));
    }
    o.rough = 0.9;
  });
}

/** Blacha falista: fale wzdłuż V, zakłady arkuszy w poprzek. `rust` 0..1. */
function makeCorrugated(F: Fields, paintCol: [number, number, number], rustAmt: number, seed: number): SurfaceMaps {
  return paint(512, 2.4, (x, y, o) => {
    const wave = 0.5 + 0.5 * Math.sin((x / N) * Math.PI * 2 * 22);
    const sheet = Math.floor(y / 256);
    const sy = (y % 256) / 256;
    const a = at(F.a, x + seed + sheet * 131, y + seed);
    const b = at(F.b, x + seed, y + sheet * 70);
    const c = at(F.c, x, y);
    const v = 0.84 + 0.18 * (a - 0.5) + 0.12 * (c - 0.5) + (hash2(sheet, Math.floor(x / 128), seed) - 0.5) * 0.14;
    set(o, paintCol[0] * v, paintCol[1] * v, paintCol[2] * v);
    o.metal = 0.25;
    o.rough = 0.66;
    // rdza startuje od zakładów i spływa ku okapowi
    const run = at(F.b, x * 5 + seed, y);
    const fromLap = 1 - sstep(0, 0.65, sy);
    const r = clamp01(sstep(0.62 - rustAmt * 0.34, 0.92 - rustAmt * 0.3, a * 0.55 + b * 0.3 + fromLap * run * 0.45));
    blend(o, mix(120, 172, c), mix(62, 96, b), mix(36, 50, b), r * 0.92);
    blend(o, 66, 40, 30, sstep(0.72, 0.95, b) * r * 0.75);
    blend(o, 196, 190, 172, sstep(0.72, 0.9, at(F.b, x + 260, y + 100)) * (1 - r) * 0.28);
    o.rough = mix(o.rough, 0.95, r);
    o.metal *= 1 - r;
    shade(o, 0.74 + 0.34 * wave);
    const lap = 1 - sstep(0.004, 0.026, Math.min(sy, 1 - sy));
    shade(o, 1 - lap * 0.5);
    o.h = wave * 0.86 + sy * 0.1 + (b - 0.5) * r * 0.12 - lap * 0.1;
    // wkręty
    const wc = ((x + 11.6) % (N / 11)) - N / 22;
    const sd = Math.hypot(wc, (y % 256) - 26);
    if (sd < 3.2) blend(o, 60, 44, 36, 0.8);
  });
}

/** Karpiówka: zaokrąglone dachówki układane w łuskę, z mchem. */
function makeTiles(F: Fields): SurfaceMaps {
  const tw = 32;
  const th = 32;
  return paint(512, 2.7, (x, y, o) => {
    // dachówka z wyższego rzędu zachodzi na niższy: sprawdź, czy piksel leży w „języku”
    let row = Math.floor(y / th);
    let fy = (y - row * th) / th;
    let xx = x + (row % 2 ? tw / 2 : 0);
    let col = Math.floor(xx / tw);
    let fx = (xx - col * tw) / tw - 0.5;
    let arc = 0.66 + 0.32 * Math.sqrt(Math.max(0, 1 - 4 * fx * fx));
    let under = 0;
    if (fy > arc) {
      under = 1 - sstep(0, 0.3, fy - arc);
      row += 1;
      fy -= 1;
      xx = x + (row % 2 ? tw / 2 : 0);
      col = Math.floor(xx / tw);
      fx = (xx - col * tw) / tw - 0.5;
      arc = 0.66 + 0.32 * Math.sqrt(Math.max(0, 1 - 4 * fx * fx));
    }
    const id = hash2(((col % 16) + 16) % 16, row % 16, 17);
    const c = at(F.c, x, y);
    const a = at(F.a, x, y);
    const v = 0.72 + id * 0.42 + (c - 0.5) * 0.2;
    set(o, 112 * v, 92 * v, 80 * v);
    if (id > 0.72) blend(o, 132, 84, 62, 0.55);
    if (id < 0.16) blend(o, 72, 72, 74, 0.6);
    const lip = sstep(0.12, 0, arc - fy);
    blend(o, 158, 138, 116, lip * 0.35);
    shade(o, 1 - under * 0.62);
    const side = 1 - sstep(0.42, 0.5, Math.abs(fx));
    shade(o, 0.6 + 0.4 * side);
    const moss = sstep(0.54, 0.76, a * 0.7 + at(F.b, x, y) * 0.3);
    blend(o, 96 + c * 26, 104 + c * 24, 54, moss * (0.45 + 0.4 * (1 - side) + under * 0.2));
    o.h = 0.2 + 0.55 * clamp01(fy + 0.35) * side + (id - 0.5) * 0.12 + moss * 0.1 - under * 0.1;
    o.rough = 0.84 + moss * 0.12;
  });
}

function makeMetal(F: Fields): SurfaceMaps {
  return paint(256, 2.0, (x, y, o) => {
    const a = at(F.a, x, y);
    const b = at(F.b, x, y);
    const c = at(F.c, x, y);
    const v = 0.86 + (b - 0.5) * 0.3 + (c - 0.5) * 0.14;
    set(o, 206 * v, 204 * v, 200 * v);
    const run = sstep(0.55, 0.85, at(F.b, x * 4 + 50, y));
    const pit = sstep(0.5, 0.72, a * 0.6 + b * 0.4);
    blend(o, 176, 122, 84, pit * 0.75);
    blend(o, 112, 74, 54, clamp01(run * pit * 1.2) * 0.8);
    blend(o, 238, 234, 224, sstep(0.7, 0.88, at(F.b, x + 200, y + 99)) * (1 - pit) * 0.35);
    const seam = 1 - sstep(1.5, 4, Math.min(y % 256, 256 - (y % 256)));
    shade(o, 1 - seam * 0.5);
    const rv = Math.hypot((x % 32) - 16, ((y + 12) % 256) - 24);
    const rivet = 1 - sstep(3.5, 5.5, rv);
    o.h = 0.5 + (b - 0.5) * 0.22 - pit * 0.16 - seam * 0.3 + rivet * 0.4;
    shade(o, 1 + rivet * 0.12);
    o.rough = mix(0.72, 1, pit);
    o.metal = 1 - pit * 0.8;
  });
}

function makeSalt(F: Fields): SurfaceMaps {
  return paint(256, 1.6, (x, y, o) => {
    const a = at(F.a, x, y);
    const b = at(F.b, x * 2, y * 2);
    const c = at(F.c, x * 2, y * 2);
    const facet = Math.floor(b * 7) / 7;
    const v = 0.84 + facet * 0.16 + (c - 0.5) * 0.12;
    set(o, 236 * v, 234 * v, 224 * v);
    blend(o, 186, 202, 200, sstep(0.45, 0.75, a) * 0.4);
    blend(o, 188, 160, 122, sstep(0.72, 0.92, at(F.a, x + 200, y + 50)) * 0.4);
    o.h = 0.3 + facet * 0.6 + (c - 0.5) * 0.2;
    o.rough = 0.62 + c * 0.38;
  });
}

function makeCloth(F: Fields): SurfaceMaps {
  return paint(256, 0.55, (x, y, o) => {
    const twill = 0.5 + 0.5 * Math.sin(((x + y) / N) * Math.PI * 2 * 44);
    const warp = 0.5 + 0.5 * Math.sin((x / N) * Math.PI * 2 * 64);
    const a = at(F.a, x, y);
    const c = at(F.c, x, y);
    const v = 0.8 + twill * 0.12 + warp * 0.04 + (a - 0.5) * 0.24 + (c - 0.5) * 0.14;
    set(o, 235 * v, 232 * v, 226 * v);
    o.h = 0.3 + twill * 0.4 + (c - 0.5) * 0.3;
    o.rough = 1;
  });
}

function makeBark(F: Fields): SurfaceMaps {
  return paint(256, 1.4, (x, y, o) => {
    const warp = Math.round((at(F.a, x, y) - 0.5) * 60);
    const ridge = Math.abs(at(F.b, x * 3 + warp * 2, y + warp) * 2 - 1);
    const c = at(F.c, x, y);
    const groove = 1 - sstep(0.05, 0.4, ridge);
    const v = 0.78 + ridge * 0.36 + (c - 0.5) * 0.24;
    set(o, 172 * v, 158 * v, 138 * v);
    shade(o, 1 - groove * 0.55);
    blend(o, 152, 158, 116, sstep(0.55, 0.8, at(F.a, x + 99, y + 180)) * 0.45); // porost
    o.h = 0.2 + ridge * 0.6 + (c - 0.5) * 0.2;
    o.rough = 0.96;
  });
}

/** Detal gruntu: cztery niezależne wzory w kanałach RGBA. */
function makeGround(F: Fields): THREE.DataTexture {
  const data = new Uint8Array(N * N * 4);
  // źdźbła trawy malowane pociągnięciami
  const [gc, g] = canvas(N, N);
  g.fillStyle = '#4a4a4a';
  g.fillRect(0, 0, N, N);
  const rnd = rng(515);
  g.lineCap = 'round';
  for (let i = 0; i < 9000; i++) {
    const x = rnd() * N;
    const y = rnd() * N;
    const clump = at(F.a, x | 0, y | 0);
    const len = 7 + rnd() * 17;
    const an = -Math.PI / 2 + (rnd() - 0.5) * 1.9;
    const v = Math.round(40 + clump * 110 + rnd() * 95);
    g.strokeStyle = `rgba(${v},${v},${v},0.62)`;
    g.lineWidth = 0.8 + rnd() * 1.4;
    for (const ox of [0, x > N - 26 ? -N : x < 26 ? N : 0]) {
      for (const oy of [0, y > N - 26 ? -N : y < 26 ? N : 0]) {
        g.beginPath();
        g.moveTo(x + ox, y + oy);
        g.quadraticCurveTo(x + ox + Math.cos(an) * len * 0.4, y + oy + Math.sin(an) * len * 0.7, x + ox + Math.cos(an) * len, y + oy + Math.sin(an) * len);
        g.stroke();
      }
    }
  }
  const gd = g.getImageData(0, 0, N, N).data;
  gc.width = 0;
  // otoczaki: Worley na siatce 32×32
  const cells = 32;
  const cs = N / cells;
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const i = (y * N + x) * 4;
      const a = at(F.a, x, y);
      const b = at(F.b, x, y);
      const c = at(F.c, x, y);
      const mudRidge = 1 - Math.abs(at(F.b, x * 2 + 77, y * 2) * 2 - 1);
      const mudCrack = 1 - sstep(0.004, 0.03, Math.abs(at(F.b, x + 33, y + 61) - 0.5));
      const ci = Math.floor(x / cs);
      const cj = Math.floor(y / cs);
      let d1 = 1e9;
      let d2 = 1e9;
      let id = 0;
      for (let j = cj - 1; j <= cj + 1; j++) {
        for (let k = ci - 1; k <= ci + 1; k++) {
          const ii = (k + cells) % cells;
          const jj = (j + cells) % cells;
          const dx = (k + 0.15 + 0.7 * hash2(ii, jj, 41)) * cs - x;
          const dy = (j + 0.15 + 0.7 * hash2(ii, jj, 42)) * cs - y;
          const d = dx * dx + dy * dy;
          if (d < d1) {
            d2 = d1;
            d1 = d;
            id = hash2(ii, jj, 43);
          } else if (d < d2) d2 = d;
        }
      }
      const peb = sstep(0.6, 5, Math.sqrt(d2) - Math.sqrt(d1));
      const saltPlate = sstep(0.008, 0.05, Math.abs(at(F.a, x * 2 + 10, y * 2 + 200) - 0.5));
      data[i] = gd[i] * 0.9 + c * 24;
      data[i + 1] = 255 * clamp01(0.2 + mudRidge * 0.42 + (c - 0.5) * 0.22 + (a - 0.5) * 0.35 - mudCrack * 0.22);
      data[i + 2] = 255 * clamp01(0.12 + peb * (0.38 + id * 0.42) + (c - 0.5) * 0.18);
      data[i + 3] = 255 * clamp01(0.4 + saltPlate * 0.2 + (b - 0.5) * 0.36 + (c - 0.5) * 0.3 + (1 - saltPlate) * 0.35);
    }
  }
  const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

/** Wilgoć, linia powodzi, wykwity soli i zacieki spod okapu. */
function makeGrime(F: Fields): THREE.Texture {
  const w = 512;
  const h = 256;
  const [c, g] = canvas(w, h);
  const img = g.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    const v = 1 - y / (h - 1); // 0 = grunt
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const n = at(F.a, x, 40);
      const n2 = at(F.b, x * 2, y * 2);
      const n3 = at(F.b, x * 5, 9);
      // linia powodzi: niemal pozioma, lekko poszarpana
      const line = 0.6 + (n - 0.5) * 0.07 + (n2 - 0.5) * 0.05;
      const below = 1 - sstep(line - 0.03, line + 0.02, v);
      const tide = Math.exp(-Math.pow((v - line) / 0.022, 2));
      const tide2 = Math.exp(-Math.pow((v - line + 0.17) / 0.016, 2)) * 0.55;
      const rising = (1 - sstep(0.05, 0.5, v + (n - 0.5) * 0.3)) * 0.55;
      const damp = clamp01(below * (0.42 + 0.3 * n2) + tide * 0.55 + tide2 + rising);
      const saltBand = Math.exp(-Math.pow((v - line - 0.05) / 0.05, 2)) * sstep(0.4, 0.75, at(F.c, x, y * 2) * 0.5 + n2 * 0.5);
      const drip = sstep(0.42, 0.95, n3) * sstep(0.1 + (1 - n3) * 0.6, 1, v) * (0.6 + 0.4 * n2);
      img.data[i] = damp * 255;
      img.data[i + 1] = clamp01(saltBand + below * sstep(0.68, 0.86, n2) * 0.5) * 255;
      img.data[i + 2] = clamp01(drip + sstep(0.9, 1, v) * 0.35) * 255;
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const t = canvasTexture(c, false);
  t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Okna, drzwi, plakaty
// ─────────────────────────────────────────────────────────────────────────────

function makeWindows(): THREE.Texture {
  const cw = 256;
  const ch = 320;
  const [c, g] = canvas(cw * 4, ch * 2);
  const rnd = rng(88);
  const palettes: Array<[string, string, string]> = [
    ['#ffe9b4', '#f7ae55', '#7a3a16'],
    ['#ffdc9a', '#ee9a45', '#6a2f14'],
    ['#fff0c8', '#f6bd6c', '#86481f'],
    ['#ffd79a', '#e58a3c', '#532411'],
  ];
  for (let k = 0; k < 4; k++) {
    // ── zapalone ──
    g.save();
    g.beginPath();
    g.rect(k * cw, 0, cw, ch);
    g.clip();
    g.translate(k * cw, 0);
    const [hot, midc, low] = palettes[k];
    g.fillStyle = low;
    g.fillRect(0, 0, cw, ch);
    // głębia pokoju: tylna ściana i sufit w świetle lampy
    const lx = cw * [0.42, 0.64, 0.5, 0.33][k];
    const ly = ch * [0.3, 0.36, 0.24, 0.42][k];
    const rg = g.createRadialGradient(lx, ly, 4, lx, ly, ch * 0.78);
    rg.addColorStop(0, hot);
    rg.addColorStop(0.28, midc);
    rg.addColorStop(1, low);
    g.fillStyle = rg;
    g.fillRect(0, 0, cw, ch);
    // abażur
    g.fillStyle = 'rgba(255,246,214,0.95)';
    g.beginPath();
    g.moveTo(lx - 12, ly - 12);
    g.lineTo(lx + 12, ly - 12);
    g.lineTo(lx + 26, ly + 12);
    g.lineTo(lx - 26, ly + 12);
    g.fill();
    g.strokeStyle = 'rgba(70,34,14,0.6)';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(lx, 0);
    g.lineTo(lx, ly - 12);
    g.stroke();
    // sylwetki: szafa / kredens / pelargonie / ktoś przy stole
    g.fillStyle = 'rgba(58,26,12,0.62)';
    if (k === 0) g.fillRect(cw * 0.62, ch * 0.42, cw * 0.3, ch * 0.6);
    if (k === 1) {
      g.beginPath();
      g.arc(cw * 0.36, ch * 0.62, 19, 0, 7);
      g.ellipse(cw * 0.36, ch * 0.9, 46, 74, 0, 0, 7);
      g.fill();
    }
    if (k === 2) for (let i = 0; i < 3; i++) g.fillRect(cw * (0.12 + i * 0.27), ch * 0.5, cw * 0.17, ch * 0.2);
    for (let p = 0; p < (k === 3 ? 3 : 1); p++) {
      const px = cw * (0.24 + p * 0.27);
      g.fillStyle = 'rgba(66,30,14,0.85)';
      g.fillRect(px - 13, ch - 38, 26, 30);
      g.fillStyle = 'rgba(46,44,18,0.8)';
      for (let i = 0; i < 16; i++) {
        g.beginPath();
        g.ellipse(px + (rnd() - 0.5) * 44, ch - 44 - rnd() * 38, 8, 5, rnd() * 3, 0, 7);
        g.fill();
      }
    }
    // firanki: miękkie, pionowe fałdy, zebrane na boki
    for (const side of [-1, 1]) {
      const spread = cw * [0.34, 0.3, 0.5, 0.26][k];
      for (let i = 0; i < 20; i++) {
        const t = i / 19;
        const topX = side < 0 ? t * spread : cw - t * spread;
        const botX = side < 0 ? t * spread * (k === 2 ? 1 : 0.55) : cw - t * spread * (k === 2 ? 1 : 0.55);
        const fold = 0.5 + 0.5 * Math.sin(i * 1.9 + k);
        g.strokeStyle = `rgba(255,${228 - fold * 40},${176 - fold * 60},${(k === 2 ? 0.2 : 0.3) + fold * 0.16})`;
        g.lineWidth = spread / 13;
        g.beginPath();
        g.moveTo(topX, -4);
        g.quadraticCurveTo(topX, ch * 0.5, botX, ch + 4);
        g.stroke();
      }
    }
    // koronkowa zazdrostka u góry
    g.fillStyle = 'rgba(255,236,190,0.34)';
    g.fillRect(0, 0, cw, 26);
    for (let i = 0; i < 11; i++) {
      g.beginPath();
      g.arc((i + 0.5) * (cw / 11), 26, cw / 22, 0, Math.PI);
      g.fill();
    }
    // winieta — światło gaśnie ku krawędziom i ku dołowi
    const vg = g.createLinearGradient(0, 0, 0, ch);
    vg.addColorStop(0, 'rgba(60,22,8,0.38)');
    vg.addColorStop(0.22, 'rgba(60,22,8,0)');
    vg.addColorStop(0.7, 'rgba(60,22,8,0.05)');
    vg.addColorStop(1, 'rgba(46,16,6,0.6)');
    g.fillStyle = vg;
    g.fillRect(0, 0, cw, ch);
    g.restore();

    // ── ciemne ──
    g.save();
    g.beginPath();
    g.rect(k * cw, ch, cw, ch);
    g.clip();
    g.translate(k * cw, ch);
    const dg = g.createLinearGradient(0, 0, cw * 0.5, ch);
    dg.addColorStop(0, ['#8a8a80', '#75808a', '#94866e', '#6c7780'][k]);
    dg.addColorStop(0.45, '#3d4a50');
    dg.addColorStop(1, '#1a2226');
    g.fillStyle = dg;
    g.fillRect(0, 0, cw, ch);
    // odbicie chmur i linii horyzontu
    for (let i = 0; i < 9; i++) {
      g.fillStyle = `rgba(226,206,170,${0.05 + rnd() * 0.08})`;
      g.beginPath();
      g.ellipse(rnd() * cw, rnd() * ch * 0.5, 40 + rnd() * 80, 7 + rnd() * 16, -0.12, 0, 7);
      g.fill();
    }
    g.fillStyle = 'rgba(18,24,24,0.55)';
    g.beginPath();
    g.moveTo(0, ch);
    for (let i = 0; i <= 12; i++) g.lineTo((i / 12) * cw, ch * (0.66 + 0.06 * Math.sin(i * 1.7 + k * 2) + rnd() * 0.03));
    g.lineTo(cw, ch);
    g.fill();
    // zaciągnięta firanka w głębi
    for (let i = 0; i < 26; i++) {
      const t = i / 25;
      const x = k % 2 ? t * cw : (t < 0.5 ? t * 0.7 : 1 - (1 - t) * 0.7) * cw;
      g.strokeStyle = `rgba(190,190,176,${0.05 + 0.09 * (0.5 + 0.5 * Math.sin(i * 2.3))})`;
      g.lineWidth = 9;
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x, ch);
      g.stroke();
    }
    // brud w narożnikach i zaciek
    for (const [ex, ey] of [[0, ch], [cw, ch], [0, 0], [cw, 0]]) {
      const eg = g.createRadialGradient(ex, ey, 4, ex, ey, 120);
      eg.addColorStop(0, 'rgba(120,112,92,0.5)');
      eg.addColorStop(1, 'rgba(120,112,92,0)');
      g.fillStyle = eg;
      g.fillRect(0, 0, cw, ch);
    }
    if (k === 3) {
      // pęknięta szyba
      g.strokeStyle = 'rgba(232,230,216,0.6)';
      g.lineWidth = 1.6;
      for (let i = 0; i < 9; i++) {
        const an = rnd() * 6.28;
        g.beginPath();
        g.moveTo(cw * 0.6, ch * 0.4);
        g.lineTo(cw * 0.6 + Math.cos(an) * (40 + rnd() * 90), ch * 0.4 + Math.sin(an) * (40 + rnd() * 90));
        g.stroke();
      }
    }
    g.restore();
  }
  return canvasTexture(c, true, THREE.ClampToEdgeWrapping);
}

function makeLitDoor(): THREE.Texture {
  const w = 256;
  const h = 512;
  const [c, g] = canvas(w, h);
  g.fillStyle = '#4a2c17';
  g.fillRect(0, 0, w, h);
  const rnd = rng(31);
  for (let i = 0; i < 240; i++) {
    g.fillStyle = `rgba(${rnd() < 0.5 ? '20,10,4' : '128,82,46'},${0.06 + rnd() * 0.1})`;
    g.fillRect(rnd() * w, 0, 1 + rnd() * 2, h);
  }
  for (const x0 of [22, 140]) {
    // szyby u góry
    for (let r = 0; r < 3; r++) {
      const y0 = 26 + r * 98;
      const gg = g.createLinearGradient(0, 0, 0, 330);
      gg.addColorStop(0, '#ffe7b0');
      gg.addColorStop(0.55, '#f8b25a');
      gg.addColorStop(1, '#c86a28');
      g.fillStyle = gg;
      g.fillRect(x0, y0, 94, 86);
      g.fillStyle = 'rgba(255,240,206,0.24)';
      for (let i = 0; i < 6; i++) g.fillRect(x0 + 4 + i * 16, y0, 7, 86);
      g.strokeStyle = 'rgba(38,18,8,0.7)';
      g.lineWidth = 5;
      g.strokeRect(x0, y0, 94, 86);
    }
    // płyciny u dołu, z odblaskiem
    g.fillStyle = '#5c381e';
    g.fillRect(x0, 336, 94, 146);
    g.strokeStyle = 'rgba(20,9,4,0.75)';
    g.lineWidth = 6;
    g.strokeRect(x0, 336, 94, 146);
    g.strokeStyle = 'rgba(186,120,66,0.5)';
    g.lineWidth = 2;
    g.strokeRect(x0 + 13, 350, 68, 118);
  }
  g.fillStyle = '#1f1008';
  g.fillRect(w / 2 - 3, 0, 6, h);
  g.fillStyle = '#e8bd6e';
  g.fillRect(w / 2 + 8, 288, 6, 40);
  return canvasTexture(c, true, THREE.ClampToEdgeWrapping);
}

/** Dwa plakaty w duchu polskiej szkoły plakatu. */
function makePosters(): THREE.Texture[] {
  const out: THREE.Texture[] = [];
  for (let k = 0; k < 2; k++) {
    const w = 256;
    const h = 380;
    const [c, g] = canvas(w, h);
    const rnd = rng(700 + k);
    g.fillStyle = k ? '#c9b78c' : '#1e3a40';
    g.fillRect(0, 0, w, h);
    if (k === 0) {
      // zatopiona wieża pod wielkim słońcem
      g.fillStyle = '#d9713a';
      g.beginPath();
      g.arc(128, 132, 78, 0, 7);
      g.fill();
      g.fillStyle = '#14252a';
      g.beginPath();
      g.moveTo(128, 60);
      g.lineTo(152, 152);
      g.lineTo(152, 260);
      g.lineTo(104, 260);
      g.lineTo(104, 152);
      g.fill();
      for (let i = 0; i < 7; i++) {
        g.strokeStyle = i % 2 ? '#d9713a' : '#7fa79c';
        g.lineWidth = 7;
        g.beginPath();
        for (let x = 0; x <= w; x += 8) g.lineTo(x, 228 + i * 13 + Math.sin(x * 0.05 + i) * 6);
        g.stroke();
      }
    } else {
      // oko-dzwon
      g.fillStyle = '#8c2f24';
      g.beginPath();
      g.moveTo(60, 250);
      g.quadraticCurveTo(84, 70, 128, 62);
      g.quadraticCurveTo(172, 70, 196, 250);
      g.fill();
      g.fillStyle = '#efe3c4';
      g.beginPath();
      g.ellipse(128, 178, 48, 26, 0, 0, 7);
      g.fill();
      g.fillStyle = '#1d1a17';
      g.beginPath();
      g.arc(128, 178, 18, 0, 7);
      g.arc(128, 274, 14, 0, 7);
      g.fill();
    }
    g.fillStyle = k ? '#2a201a' : '#ead9ae';
    g.textAlign = 'center';
    g.font = 'bold 30px Georgia, serif';
    g.fillText(k ? 'DZWON' : 'WIELKA WODA', 128, 338, 220);
    g.font = 'italic 15px Georgia, serif';
    g.fillText(k ? 'dramat · prod. polskiej' : 'seans 18:00 i 20:00', 128, 362);
    for (let i = 0; i < 90; i++) {
      g.fillStyle = `rgba(${rnd() < 0.5 ? '240,230,204' : '30,22,16'},${0.04 + rnd() * 0.08})`;
      g.fillRect(rnd() * w, rnd() * h, 2 + rnd() * 30, 1 + rnd() * 5);
    }
    out.push(canvasTexture(c, true, THREE.ClampToEdgeWrapping));
  }
  return out;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Wycinanki roślinne (alphaTest)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Canvas → DataTexture z kolorem „rozlanym” pod przezroczyste piksele. Canvas trzyma alfę
 * premultiplikowaną, więc bez tego mipmapy dawałyby czarne obwódki wokół liści.
 */
function cutout(c: HTMLCanvasElement, g: CanvasRenderingContext2D, bg: [number, number, number]): THREE.DataTexture {
  const w = c.width;
  const h = c.height;
  const src = g.getImageData(0, 0, w, h).data;
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const s = (y * w + x) * 4;
      const d = ((h - 1 - y) * w + x) * 4;
      const a = src[s + 3] / 255;
      for (let k = 0; k < 3; k++) data[d + k] = bg[k] + (src[s + k] - bg[k]) * Math.min(1, a * 1.4);
      data[d + 3] = src[s + 3];
    }
  }
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

function leaf(g: CanvasRenderingContext2D, x: number, y: number, an: number, len: number, wid: number, col: string): void {
  g.fillStyle = col;
  g.beginPath();
  const cx = Math.cos(an);
  const sy = Math.sin(an);
  g.moveTo(x, y);
  g.quadraticCurveTo(x + cx * len * 0.5 - sy * wid, y + sy * len * 0.5 + cx * wid, x + cx * len, y + sy * len);
  g.quadraticCurveTo(x + cx * len * 0.5 + sy * wid, y + sy * len * 0.5 - cx * wid, x, y);
  g.fill();
}

function autumn(r: () => number, base: Array<[number, number, number]>): string {
  const c = base[Math.floor(r() * base.length)];
  const v = 0.72 + r() * 0.5;
  return `rgb(${Math.min(255, c[0] * v) | 0},${Math.min(255, c[1] * v) | 0},${Math.min(255, c[2] * v) | 0})`;
}

/** Zwisające witki wierzby z resztką listopadowych liści. */
export function makeWillow(): THREE.DataTexture {
  const w = 256;
  const h = 512;
  const [c, g] = canvas(w, h);
  const r = rng(12);
  const cols: Array<[number, number, number]> = [[176, 158, 86], [148, 146, 82], [196, 160, 78], [118, 124, 74]];
  for (let i = 0; i < 17; i++) {
    let x = 14 + ((i + r() * 0.8) / 17) * (w - 28);
    let y = 0;
    const len = h * (0.55 + r() * 0.43);
    let dx = (r() - 0.5) * 0.5;
    g.lineCap = 'round';
    while (y < len) {
      const nx = x + dx * 12;
      const ny = y + 12;
      const t = y / len;
      g.strokeStyle = '#6b5b3a';
      g.lineWidth = 3.6 * (1 - t) + 1.4;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(nx, ny);
      g.stroke();
      if (t > 0.06) {
        for (const s of [-1, 1]) if (r() < 0.86) leaf(g, nx, ny, Math.PI / 2 + s * (0.35 + r() * 0.55), 17 + r() * 15, 3.4 + r() * 1.6, autumn(r, cols));
      }
      dx += (r() - 0.5) * 0.24;
      dx *= 0.9;
      x = Math.min(w - 8, Math.max(8, nx));
      y = ny;
    }
  }
  return cutout(c, g, [146, 134, 76]);
}

/** Gałązka: rozwidlone patyczki + liście (krzewy, topole). */
export function makeTwigs(): THREE.DataTexture {
  const s = 256;
  const [c, g] = canvas(s, s);
  const r = rng(77);
  const cols: Array<[number, number, number]> = [[158, 134, 78], [126, 122, 76], [150, 108, 66], [104, 110, 70], [178, 152, 92]];
  g.lineCap = 'round';
  const grow = (x: number, y: number, an: number, len: number, wd: number, d: number): void => {
    const steps = 5;
    for (let i = 0; i < steps; i++) {
      const nx = x + (Math.cos(an) * len) / steps;
      const ny = y + (Math.sin(an) * len) / steps;
      g.strokeStyle = '#57462f';
      g.lineWidth = wd * (1 - (i / steps) * 0.4);
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(nx, ny);
      g.stroke();
      x = nx;
      y = ny;
      an += (r() - 0.5) * 0.36;
      if (d < 3 && r() < 0.72) grow(x, y, an + (r() < 0.5 ? -1 : 1) * (0.4 + r() * 0.6), len * 0.62, wd * 0.62, d + 1);
      if (d > 0) for (let k = 0; k < 2; k++) if (r() < 0.7) leaf(g, x, y, an + (r() - 0.5) * 2.6, 13 + r() * 12, 4 + r() * 3, autumn(r, cols));
    }
  };
  for (let i = 0; i < 6; i++) grow(s / 2 + (r() - 0.5) * 50, s - 2, -Math.PI / 2 + (i - 2.5) * 0.24 + (r() - 0.5) * 0.2, 128 + r() * 40, 5, 0);
  return cutout(c, g, [128, 108, 62]);
}

export function makeReeds(): THREE.DataTexture {
  const w = 256;
  const h = 512;
  const [c, g] = canvas(w, h);
  const r = rng(5);
  const cols: Array<[number, number, number]> = [[190, 164, 104], [166, 148, 92], [206, 180, 122], [138, 132, 84]];
  g.lineCap = 'round';
  for (let i = 0; i < 26; i++) {
    const x0 = 34 + r() * (w - 68);
    const top = h * (0.05 + r() * 0.45);
    const lean = (r() - 0.5) * 74;
    const x1 = Math.min(w - 12, Math.max(12, x0 + lean));
    const col = autumn(r, cols);
    g.strokeStyle = col;
    g.lineWidth = 3 + r() * 2;
    g.beginPath();
    g.moveTo(x0, h);
    g.quadraticCurveTo(x0 + lean * 0.2, (h + top) * 0.5, x1, top);
    g.stroke();
    // długie liście
    for (let k = 0; k < 3; k++) {
      const t = 0.2 + r() * 0.5;
      const lx = x0 + (x1 - x0) * t * t;
      const ly = h + (top - h) * t;
      leaf(g, lx, ly, -Math.PI / 2 + (r() < 0.5 ? -1 : 1) * (0.25 + r() * 0.5), 70 + r() * 90, 5, autumn(r, cols));
    }
    if (i % 5 === 0) {
      // pałka
      g.strokeStyle = '#57341f';
      g.lineWidth = 11;
      g.beginPath();
      g.moveTo(x1, top + 16);
      g.lineTo(x1 - lean * 0.05, top + 62);
      g.stroke();
    } else {
      // pióropusz trzciny
      for (let k = 0; k < 16; k++) leaf(g, x1, top + k * 4, Math.PI / 2 + (r() - 0.5) * 1.5 + lean * 0.012, 18 + r() * 12, 2.4, autumn(r, [[150, 118, 88], [178, 146, 112]]));
    }
  }
  return cutout(c, g, [172, 148, 94]);
}

export function makeGrassTuft(): THREE.DataTexture {
  const w = 256;
  const h = 128;
  const [c, g] = canvas(w, h);
  const r = rng(9);
  const cols: Array<[number, number, number]> = [[150, 142, 78], [118, 122, 66], [182, 160, 96], [98, 104, 58], [164, 134, 78]];
  for (let i = 0; i < 74; i++) {
    const x = 20 + r() * (w - 40);
    const an = -Math.PI / 2 + ((x - w / 2) / w) * 1.3 + (r() - 0.5) * 0.6;
    leaf(g, x, h, an, 44 + r() * 76, 3.4 + r() * 1.8, autumn(r, cols));
  }
  return cutout(c, g, [136, 128, 72]);
}

function makeGlow(): THREE.Texture {
  const [c, g] = canvas(128, 128);
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  // miękki, fotograficzny spadek bez widocznego dysku
  for (let i = 0; i <= 16; i++) {
    const t = i / 16;
    const a = Math.pow(1 - t, 2.6) * 0.72 + Math.exp(-t * t * 60) * 0.28;
    grad.addColorStop(t, `rgba(255,255,255,${i === 16 ? 0 : a})`);
  }
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return canvasTexture(c, true, THREE.ClampToEdgeWrapping);
}

function makeSmoke(F: Fields): THREE.Texture {
  const s = 128;
  const [c, g] = canvas(s, s);
  const img = g.createImageData(s, s);
  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      const i = (y * s + x) * 4;
      const d = Math.hypot(x - 63.5, y - 63.5) / 64;
      const n = at(F.a, x * 3, y * 3) * 0.65 + at(F.b, x * 2, y * 2) * 0.35;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = clamp01(0.55 + (0.5 - y / s) * 0.5 + (n - 0.5) * 0.6) * 255;
      img.data[i + 3] = clamp01((1 - sstep(0.15, 1, d)) * sstep(0.18, 0.72, n + (1 - d) * 0.35)) * 255;
    }
  }
  g.putImageData(img, 0, 0);
  return canvasTexture(c, false, THREE.ClampToEdgeWrapping);
}

// ─────────────────────────────────────────────────────────────────────────────
//  Biblioteka
// ─────────────────────────────────────────────────────────────────────────────

/** Buduje komplet tekstur świata zewnętrznego (raz na scenę; zwalnia je `disposeTextureLibrary`). */
export function createTextureLibrary(): TextureLibrary {
  const F: Fields = { a: makeField(4, 6, 1), b: makeField(12, 5, 2), c: makeField(64, 4, 3) };
  return {
    plaster: makePlaster(F, 0.735, 0.42, 0),
    plasterDamp: makePlaster(F, 0.695, 0.72, 37),
    brick: paint(512, 2.1, (x, y, o) => {
      brickInto(o, F, x, y, 28, 8);
      const white = sstep(0.62, 0.86, at(F.a, x + 44, y + 210));
      blend(o, 200, 190, 170, white * 0.4 * at(F.c, x, y)); // wykwity soli
    }),
    concrete: makeConcrete(F),
    paving: makePaving(F),
    stone: makeStone(F),
    wood: makeWood(F, 0.86, 4),
    woodDark: makeWood(F, 0.3, 11),
    roofRust: makeCorrugated(F, [146, 74, 54], 0.62, 5),
    roofTin: makeCorrugated(F, [142, 150, 144], 0.3, 60),
    roofSlate: makeTiles(F),
    metal: makeMetal(F),
    salt: makeSalt(F),
    cloth: makeCloth(F),
    bark: makeBark(F),
    ground: makeGround(F),
    grime: makeGrime(F),
    windows: makeWindows(),
    litDoor: makeLitDoor(),
    posters: makePosters(),
    willow: makeWillow(),
    twigs: makeTwigs(),
    reeds: makeReeds(),
    grass: makeGrassTuft(),
    glow: makeGlow(),
    smoke: makeSmoke(F),
  };
}

export function disposeTextureLibrary(lib: TextureLibrary): void {
  for (const v of Object.values(lib) as unknown[]) {
    if (v instanceof THREE.Texture) v.dispose();
    else if (Array.isArray(v)) for (const t of v as THREE.Texture[]) t.dispose();
    else {
      const s = v as SurfaceMaps;
      s.map.dispose();
      s.orm.dispose();
    }
  }
}
