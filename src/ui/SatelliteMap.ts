/*
 * Mapa doliny z lotu ptaka: jeden arkusz całego świata (szybki podkład) i ostre kafle
 * dorabiane po kawałku tam, gdzie patrzy gracz (minimapa i arkusz [M]).
 */
import { INTERIORS } from '../data/world';
import { REGION_DEFS, getTerrainHeight, sampleTerrain, valleyMapAlpha, type TerrainSample } from '../engine/Terrain';
import { WATER_HEIGHTS, WORLD_HALF_SIZE, type RegionId, type WaterLevel } from '../types/game';

const TAU = Math.PI * 2;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

// ─────────────────────────────────────────────────────────────────────────────
// Ortofotomapa doliny — liczona z terenu raz, potem jedno drawImage na klatkę
// ─────────────────────────────────────────────────────────────────────────────

interface SatelliteGrid {
  size: number;
  height: Float32Array;
  /** Kolor lądu (RGB) z cieniowaniem rzeźby — niezależny od poziomu wody. */
  land: Uint8ClampedArray;
  /** Jasność z hillshadingu (także dla płycizn). */
  shade: Float32Array;
}

const satelliteGrids = new Map<number, SatelliteGrid>();
const satelliteImages = new Map<string, HTMLCanvasElement>();

/** Zabudowa rysowana jako drobne dachy: promień rozrzutu (ułamek regionu) i liczba. */
const SATELLITE_SETTLEMENTS: ReadonlyArray<{ id: RegionId; spread: number; count: number }> = [
  { id: 'stary_przyplaw', spread: 0.5, count: 46 },
  { id: 'nowy_brzeg', spread: 0.55, count: 110 },
  { id: 'osada_rybacka', spread: 0.3, count: 16 },
  { id: 'miasteczko_widmo', spread: 0.45, count: 60 },
  { id: 'wiezienie_solne', spread: 0.22, count: 14 },
  { id: 'sanatorium_brzezina', spread: 0.2, count: 6 },
  { id: 'zatopiona_stacja', spread: 0.25, count: 10 },
  { id: 'wyspa_radarowa', spread: 0.2, count: 7 },
  { id: 'elektrownia_wodna', spread: 0.2, count: 6 },
];

function satHash(x: number, y: number): number {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Gładki szum wartości (deterministyczny). */
function satNoise(x: number, z: number, cell: number): number {
  const gx = x / cell;
  const gz = z / cell;
  const ix = Math.floor(gx);
  const iz = Math.floor(gz);
  const fx = gx - ix;
  const fz = gz - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const top = satHash(ix, iz) + (satHash(ix + 1, iz) - satHash(ix, iz)) * ux;
  const bottom = satHash(ix, iz + 1) + (satHash(ix + 1, iz + 1) - satHash(ix, iz + 1)) * ux;
  return top + (bottom - top) * uz;
}

type Rgb = [number, number, number];

function mixRgb(into: Rgb, r: number, g: number, b: number, t: number): void {
  const k = t <= 0 ? 0 : t >= 1 ? 1 : t;
  into[0] += (r - into[0]) * k;
  into[1] += (g - into[1]) * k;
  into[2] += (b - into[2]) * k;
}

/** Kolor lądu z lotu ptaka (bez cieniowania rzeźby i ziarna) w punkcie świata. */
function landColor(c: Rgb, x: number, z: number, t: TerrainSample, crown: number): void {
  const h = t.height;
  const coarse = satNoise(x, z, 130);

  // Łąki i działki pól (prostokątne parcele jak z lotu ptaka).
  const parcel = satHash(Math.floor((x + coarse * 30) / 62), Math.floor((z - coarse * 24) / 44));
  c[0] = 98; c[1] = 108; c[2] = 66;
  if (parcel > 0.72) mixRgb(c, 156, 132, 78, 0.85);
  else if (parcel > 0.55) mixRgb(c, 126, 122, 70, 0.8);
  else if (parcel < 0.2) mixRgb(c, 82, 100, 58, 0.8);

  // Korony lasów: dzicz i wzgórza.
  const inf = t.influences;
  const forestBias =
    t.wildWeight * 0.55 +
    clamp((h - 7) / 14, 0, 0.35) +
    (inf.las_utopionych ?? 0) * 0.6 +
    (inf.sanatorium_brzezina ?? 0) * 0.25;
  const forest = smoothstep(0.66, 0.84, coarse * 0.62 + satNoise(x - 523, z + 781, 52) * 0.38 + forestBias * 0.5);
  if (forest > 0) {
    
    mixRgb(c, 30 + crown * 30, 56 + crown * 34, 34 + crown * 16, forest * 0.95);
  }

  // Skały i solne szczyty w obrzeżnych górach.
  mixRgb(c, 116, 108, 94, smoothstep(26, 52, h));
  mixRgb(c, 202, 198, 186, smoothstep(72, 104, h));

  // Sól i muł.
  mixRgb(c, 214, 208, 190, (inf.solna_pustynia ?? 0) * 1.6);
  mixRgb(c, 184, 176, 158, (inf.solne_wyrobiska ?? 0) * 0.9);
  mixRgb(c, 112, 96, 72, (inf.dno_rzeki ?? 0) * 1.1);

  // Utwardzone place zabudowy.
  mixRgb(c, 146, 138, 116, t.flatBlend * 0.5);

  // Szlaki, groble, szosy, tory.
  mixRgb(c, 164, 146, 108, Math.max(t.trailBlend, t.pathBlend) * 0.55);
  mixRgb(c, 188, 176, 140, Math.max(t.causewayBlend, t.dykeBlend) * 0.9);
  mixRgb(c, 108, 108, 104, t.roadBlend * 1.25);
  mixRgb(c, 112, 70, 46, t.railBlend * 1.35);

}

/** Woda, piana, odsłonięte dno i brzeg — wspólne dla podkładu i kafli. */
function shadeWater(c: Rgb, water: number, h: number, x: number, z: number, light: number, shore: boolean): void {
  const depth = water - h;
  if (depth > 0) {
    // Batymetria: stalowo-turkusowe rozlewiska → granat głębokiego koryta.
    const [bedR, bedG, bedB] = c;
    c[0] = 72; c[1] = 118; c[2] = 124;
    mixRgb(c, 42, 84, 104, smoothstep(0.3, 3.2, depth));
    mixRgb(c, 12, 30, 52, smoothstep(3.6, 6.8, depth));
    // płytkie dno prześwituje przez wodę
    mixRgb(c, bedR, bedG, bedB, 0.38 * (1 - smoothstep(0, 1.1, depth)));
    // zatopione łąki i muł pod taflą + drobna zmarszczka fali
    const ripple = (satNoise(x, z, 4) - 0.5) * 7 + (satNoise(x, z, 116) - 0.5) * 16;
    c[0] += ripple; c[1] += ripple; c[2] += ripple;
    // biała piana przy linii brzegowej
    if (shore) mixRgb(c, 214, 224, 218, 0.62);
    return;
  }
  // odsłonięte dno po spuszczonej wodzie: muł i solny nalot zamiast świeżej zieleni
  const drained = smoothstep(0, 1.4, WATER_HEIGHTS[3] - h);
  if (drained > 0) {
    const lum = (0.62 + satNoise(x, z, 70) * 0.5) * light;
    mixRgb(c, 128 * lum, 112 * lum, 86 * lum, 0.6 * drained);
  }
  // piaszczysto-szary brzeg zalewowy
  mixRgb(c, 160 * light, 148 * light, 120 * light, 0.75 * (1 - smoothstep(0, 0.75, -depth)));
}

function buildSatelliteGrid(size: number): SatelliteGrid {
  const cached = satelliteGrids.get(size);
  if (cached) return cached;

  const step = (WORLD_HALF_SIZE * 2) / size;
  const count = size * size;
  const height = new Float32Array(count);
  const samples: TerrainSample[] = new Array(count);
  for (let j = 0; j < size; j++) {
    const z = -WORLD_HALF_SIZE + (j + 0.5) * step;
    for (let i = 0; i < size; i++) {
      const sample = sampleTerrain(-WORLD_HALF_SIZE + (i + 0.5) * step, z);
      samples[j * size + i] = sample;
      height[j * size + i] = sample.height;
    }
  }

  const land = new Uint8ClampedArray(count * 3);
  const shade = new Float32Array(count);
  // Słońce z południowego zachodu (−X = zachód, +Z = południe).
  const len = Math.hypot(0.58, 0.68, 0.58);
  const lx = -0.58 / len;
  const ly = 0.68 / len;
  const lz = 0.58 / len;
  const exaggerate = 2.4;
  const c: Rgb = [0, 0, 0];

  for (let j = 0; j < size; j++) {
    const z = -WORLD_HALF_SIZE + (j + 0.5) * step;
    for (let i = 0; i < size; i++) {
      const x = -WORLD_HALF_SIZE + (i + 0.5) * step;
      const idx = j * size + i;
      const t = samples[idx];

      const dhdx = ((height[j * size + Math.min(size - 1, i + 1)] - height[j * size + Math.max(0, i - 1)]) / (2 * step)) * exaggerate;
      const dhdz = ((height[Math.min(size - 1, j + 1) * size + i] - height[Math.max(0, j - 1) * size + i]) / (2 * step)) * exaggerate;
      const lit = (-dhdx * lx + ly - dhdz * lz) / Math.hypot(dhdx, 1, dhdz);
      shade[idx] = clamp(1 + (lit - ly) * 0.95, 0.52, 1.38);

      const fine = satNoise(x + 911, z - 337, 24);
      landColor(c, x, z, t, satHash(i, j));

      const grain = (fine - 0.5) * 18 + (satHash(i + 7, j + 13) - 0.5) * 9;
      const light = shade[idx];
      land[idx * 3] = (c[0] + grain) * light;
      land[idx * 3 + 1] = (c[1] + grain) * light;
      land[idx * 3 + 2] = (c[2] + grain * 0.8) * light;
    }
  }

  const grid: SatelliteGrid = { size, height, land, shade };
  satelliteGrids.set(size, grid);
  return grid;
}

/** Obrys budynku: [x, z, oś X, oś Z, pół szerokości, pół głębokości]. */
export type MapFootprint = readonly [number, number, number, number, number, number];
let footprints: readonly MapFootprint[] = [];

/** Prawdziwe obrysy zabudowy ze świata gry; bez nich mapa rysuje przybliżone dachy. */
export function setMapFootprints(list: readonly MapFootprint[]): void {
  footprints = list;
  satelliteImages.clear();
  for (const layer of Object.values(LAYERS)) layer.tiles.clear();
}

const ROOFS = ['#8a4a36', '#9a5c40', '#6d6a66', '#7b3f34', '#a39b8b', '#55524e'];

function drawFootprints(ctx: CanvasRenderingContext2D, level: WaterLevel, toX: (x: number) => number, toY: (z: number) => number, k: number, view: readonly [number, number, number, number] | null): void {
  const water = WATER_HEIGHTS[level];
  for (const [x, z, ux, uz, hx, hz] of footprints) {
    const reach = Math.hypot(hx, hz) + 3;
    if (view && (x + reach < view[0] || x - reach > view[2] || z + reach < view[1] || z - reach > view[3])) continue;
    if (getTerrainHeight(x, z) < water - 1.5) continue;
    const big = hx * hz > 14;
    const w = Math.max(1.2, hx * 2 * k);
    const d = Math.max(1.2, hz * 2 * k);
    ctx.save();
    ctx.translate(toX(x), toY(z));
    if (big) {
      // cień pada na północny wschód (słońce z płd.-zach.)
      ctx.save();
      ctx.translate(2.2 * k, -2.2 * k);
      ctx.rotate(Math.atan2(uz, ux));
      ctx.fillStyle = 'rgba(16, 18, 14, 0.42)';
      ctx.fillRect(-w / 2, -d / 2, w, d);
      ctx.restore();
    }
    ctx.rotate(Math.atan2(uz, ux));
    ctx.fillStyle = big ? ROOFS[Math.floor(satHash(Math.round(x), Math.round(z)) * ROOFS.length)] : '#6b6457';
    ctx.fillRect(-w / 2, -d / 2, w, d);
    if (big && Math.min(w, d) > 5) {
      // kalenica: jaśniejsza połać od słońca
      ctx.fillStyle = 'rgba(255, 240, 210, 0.16)';
      if (w >= d) ctx.fillRect(-w / 2, 0, w, d / 2);
      else ctx.fillRect(-w / 2, -d / 2, w / 2, d);
    }
    ctx.restore();
  }
}

function drawSatelliteRoofs(ctx: CanvasRenderingContext2D, size: number, level: WaterLevel): void {
  const k = size / (WORLD_HALF_SIZE * 2);
  const water = WATER_HEIGHTS[level];
  const palette = ['#8a4a36', '#9a5c40', '#6d6a66', '#7b3f34', '#a39b8b', '#55524e'];

  if (footprints.length > 0) {
    drawFootprints(ctx, level, (x) => (x + WORLD_HALF_SIZE) * k, (z) => (z + WORLD_HALF_SIZE) * k, k, null);
    return;
  }

  const roof = (x: number, z: number, w: number, d: number, color: string): void => {
    const rx = (x + WORLD_HALF_SIZE) * k;
    const ry = (z + WORLD_HALF_SIZE) * k;
    const rw = Math.max(1.2, w * k);
    const rd = Math.max(1.2, d * k);
    // cień pada na północny wschód (słońce z płd.-zach.)
    ctx.fillStyle = 'rgba(16, 18, 14, 0.45)';
    ctx.fillRect(rx - rw / 2 + 1, ry - rd / 2 - 1, rw, rd);
    ctx.fillStyle = color;
    ctx.fillRect(rx - rw / 2, ry - rd / 2, rw, rd);
  };

  SATELLITE_SETTLEMENTS.forEach((town, t) => {
    const region = REGION_DEFS[town.id];
    for (let n = 0; n < town.count; n++) {
      const angle = satHash(t * 97 + n, 11) * TAU;
      const dist = Math.sqrt(satHash(t * 97 + n, 23)) * region.radius * town.spread;
      const x = region.center.x + Math.cos(angle) * dist;
      const z = region.center.z + Math.sin(angle) * dist;
      if (getTerrainHeight(x, z) < water + 0.5) continue;
      const wide = satHash(n, t + 5) > 0.5;
      const long = 9 + satHash(n, t + 41) * 8;
      roof(x, z, wide ? long : 7, wide ? 7 : long, palette[Math.floor(satHash(n, t + 77) * palette.length)]);
    }
  });

  for (const def of Object.values(INTERIORS)) {
    // Dno i zalane wejścia chowają się pod wodą razem z terenem.
    if (getTerrainHeight(def.exteriorX, def.exteriorZ) < water) continue;
    roof(def.exteriorX, def.exteriorZ - 6, 16, 11, '#a2553c');
  }
}

/**
 * Ortofotomapa całej doliny (północ u góry, `size` × `size` px) dla zadanego poziomu wody.
 * Wynik jest cache'owany, więc wywołanie w każdej klatce nic nie kosztuje.
 */
export function getSatelliteMap(level: WaterLevel, size: number): HTMLCanvasElement {
  const key = `${level}:${size}`;
  const cached = satelliteImages.get(key);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const grid = buildSatelliteGrid(size);
  const water = WATER_HEIGHTS[level];
  const img = ctx.createImageData(size, size);
  const data = img.data;
  const c: Rgb = [0, 0, 0];
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const idx = j * size + i;
      const h = grid.height[idx];
      c[0] = grid.land[idx * 3];
      c[1] = grid.land[idx * 3 + 1];
      c[2] = grid.land[idx * 3 + 2];
      const shore =
        (i > 0 && grid.height[idx - 1] >= water) ||
        (i < size - 1 && grid.height[idx + 1] >= water) ||
        (j > 0 && grid.height[idx - size] >= water) ||
        (j < size - 1 && grid.height[idx + size] >= water);
      const cell = (WORLD_HALF_SIZE * 2) / size;
      shadeWater(c, water, h, (i + 0.5) * cell - WORLD_HALF_SIZE, (j + 0.5) * cell - WORLD_HALF_SIZE, grid.shade[idx], shore);
      const o = idx * 4;
      data[o] = c[0];
      data[o + 1] = c[1];
      data[o + 2] = c[2];
      data[o + 3] = 255 * valleyMapAlpha((i + 0.5) * cell - WORLD_HALF_SIZE, (j + 0.5) * cell - WORLD_HALF_SIZE);
    }
  }
  ctx.putImageData(img, 0, 0);
  drawSatelliteRoofs(ctx, size, level);
  satelliteImages.set(key, canvas);
  return canvas;
}

// ─────────────────────────────────────────────────────────────────────────────
// Ostre kafle: liczone przyrostowo (budżet w ms), dopóki ich nie ma — widać podkład
// ─────────────────────────────────────────────────────────────────────────────

interface Tile {
  canvas: HTMLCanvasElement;
  level: WaterLevel;
  used: number;
}
interface TileLayer {
  /** bok kafla w metrach świata / w pikselach / liczba oczek próbkowania terenu */
  span: number;
  px: number;
  nodes: number;
  max: number;
  tiles: Map<string, Tile>;
  job: { key: string; run: Generator<void, HTMLCanvasElement> } | null;
}
const LAYERS: Record<'near' | 'sheet', TileLayer> = {
  near: { span: 140, px: 160, nodes: 56, max: 60, tiles: new Map(), job: null },
  sheet: { span: 280, px: 160, nodes: 56, max: 120, tiles: new Map(), job: null },
};
let tileClock = 0;
/** Rośnie z każdym gotowym kaflem. */
export let satelliteVersion = 0;

function* renderTile(layer: TileLayer, tx: number, tz: number, level: WaterLevel): Generator<void, HTMLCanvasElement> {
  const { span, px, nodes } = layer;
  const x0 = tx * span;
  const z0 = tz * span;
  const s = span / nodes;
  const n = nodes + 3; // margines jednego oczka z każdej strony
  const height = new Float32Array(n * n);
  const color = new Float32Array(n * n * 3);
  const shade = new Float32Array(n * n);
  const c: Rgb = [0, 0, 0];
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = x0 + (i - 1) * s;
      const z = z0 + (j - 1) * s;
      const t = sampleTerrain(x, z);
      const k = j * n + i;
      height[k] = t.height;
      landColor(c, x, z, t, 0.5);
      color[k * 3] = c[0];
      color[k * 3 + 1] = c[1];
      color[k * 3 + 2] = c[2];
    }
    yield;
  }
  const len = Math.hypot(0.58, 0.68, 0.58);
  const ly = 0.68 / len;
  const lx = -0.58 / len;
  const lz = 0.58 / len;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const gx = ((height[j * n + Math.min(n - 1, i + 1)] - height[j * n + Math.max(0, i - 1)]) / (2 * s)) * 1.9;
      const gz = ((height[Math.min(n - 1, j + 1) * n + i] - height[Math.max(0, j - 1) * n + i]) / (2 * s)) * 1.9;
      shade[j * n + i] = clamp(1 + ((-gx * lx + ly - gz * lz) / Math.hypot(gx, 1, gz) - ly) * 0.95, 0.55, 1.35);
    }
  }
  yield;

  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = px;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(px, px);
  const water = WATER_HEIGHTS[level];
  const mpp = span / px;
  for (let j = 0; j < px; j++) {
    const v = ((j + 0.5) / px) * nodes + 1;
    const jv = Math.floor(v);
    const fv = v - jv;
    for (let i = 0; i < px; i++) {
      const u = ((i + 0.5) / px) * nodes + 1;
      const iu = Math.floor(u);
      const fu = u - iu;
      const a = jv * n + iu;
      const w00 = (1 - fu) * (1 - fv);
      const w10 = fu * (1 - fv);
      const w01 = (1 - fu) * fv;
      const w11 = fu * fv;
      const mix = (arr: Float32Array, stride: number, off: number): number =>
        arr[a * stride + off] * w00 + arr[(a + 1) * stride + off] * w10 + arr[(a + n) * stride + off] * w01 + arr[(a + n + 1) * stride + off] * w11;
      const x = x0 + (i + 0.5) * mpp;
      const z = z0 + (j + 0.5) * mpp;
      const h = mix(height, 1, 0);
      const light = mix(shade, 1, 0);
      const grain = (satNoise(x + 911, z - 337, 24) - 0.5) * 14 + (satNoise(x, z, 3.2) - 0.5) * 15;
      c[0] = (mix(color, 3, 0) + grain) * light;
      c[1] = (mix(color, 3, 1) + grain) * light;
      c[2] = (mix(color, 3, 2) + grain * 0.8) * light;
      shadeWater(c, water, h, x, z, light, water > h && water - h < 0.1 + mpp * 0.06);
      const o = (j * px + i) * 4;
      img.data[o] = c[0];
      img.data[o + 1] = c[1];
      img.data[o + 2] = c[2];
      img.data[o + 3] = 255 * valleyMapAlpha(x, z);
    }
    if (j % 4 === 3) yield;
  }
  ctx.putImageData(img, 0, 0);
  const k = px / span;
  drawFootprints(ctx, level, (x) => (x - x0) * k, (z) => (z - z0) * k, k, [x0, z0, x0 + span, z0 + span]);
  return canvas;
}

/**
 * Dorysowuje ostre kafle na podkładzie i liczy brakujące, najbliższe `center` najpierw,
 * przez najwyżej `budgetMs` (0 = tylko rysowanie, ctx null = tylko liczenie). `view` = [minX, minZ, maxX, maxZ] w metrach świata.
 */
export function drawSatelliteTiles(
  ctx: CanvasRenderingContext2D | null,
  layerId: 'near' | 'sheet',
  level: WaterLevel,
  toX: (x: number) => number,
  toY: (z: number) => number,
  scale: number,
  view: readonly [number, number, number, number],
  center: readonly [number, number],
  budgetMs: number,
): void {
  const layer = LAYERS[layerId];
  const { span } = layer;
  const edge = Math.round(WORLD_HALF_SIZE / span);
  const first = (v: number): number => Math.max(-edge, Math.floor(v / span));
  const last = (v: number): number => Math.min(edge - 1, Math.floor(v / span));
  tileClock++;
  let next: { key: string; tx: number; tz: number } | null = null;
  let nextD = Infinity;
  const wanted = new Set<string>();
  for (let tz = first(view[1]); tz <= last(view[3]); tz++) {
    for (let tx = first(view[0]); tx <= last(view[2]); tx++) {
      const id = `${tx}:${tz}`;
      wanted.add(`${id}:${level}`);
      const tile = layer.tiles.get(id);
      if (tile) {
        tile.used = tileClock;
        // stary poziom wody zostaje na ekranie, dopóki nie ma nowego kafla
        const x = Math.floor(toX(tx * span));
        const y = Math.floor(toY(tz * span));
        ctx?.drawImage(tile.canvas, x, y, Math.ceil(toX(tx * span) + span * scale) - x, Math.ceil(toY(tz * span) + span * scale) - y);
      }
      if (!tile || tile.level !== level) {
        const d = Math.hypot((tx + 0.5) * span - center[0], (tz + 0.5) * span - center[1]);
        if (d < nextD) {
          nextD = d;
          next = { key: `${id}:${level}`, tx, tz };
        }
      }
    }
  }

  if (budgetMs <= 0) return;
  if (layer.job && !wanted.has(layer.job.key)) layer.job = null;
  if (!layer.job && next) layer.job = { key: next.key, run: renderTile(layer, next.tx, next.tz, level) };
  const job = layer.job;
  if (!job) return;
  const until = performance.now() + budgetMs;
  do {
    const step = job.run.next();
    if (step.done) {
      const id = job.key.slice(0, job.key.lastIndexOf(':'));
      layer.tiles.set(id, { canvas: step.value, level, used: tileClock });
      layer.job = null;
      satelliteVersion++;
      if (layer.tiles.size > layer.max) {
        let oldest = '';
        let age = Infinity;
        for (const [k, t] of layer.tiles) if (t.used < age) [oldest, age] = [k, t.used];
        layer.tiles.delete(oldest);
      }
      return;
    }
  } while (performance.now() < until);
}

/** Rośnie co kilka gotowych kafli arkusza — znak, że podkład mapy [M] warto przerysować. */
export function satelliteSheetStage(level: WaterLevel): number {
  let n = 0;
  for (const t of LAYERS.sheet.tiles.values()) if (t.level === level) n++;
  return Math.floor(n / 10);
}
