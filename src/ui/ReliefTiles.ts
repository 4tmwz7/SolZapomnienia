/**
 * Kafle rzeźby terenu dla minimapy: barwy pól i łąk oraz osobno cień zboczy z warstwicami.
 * Liczą się porcjami z prawdziwego terenu gry (najbliższe środka pierwsze) i zostają w pamięci.
 */
import { CROP_COLORS, CROP_KINDS, cropAt } from '../data/landscape';
import { getTerrainHeight } from '../engine/Terrain';

interface Layer {
  span: number;
  /** próbki wysokości na bok, piksele cienia i piksele barw */
  nodes: number;
  px: number;
  tint: number;
  max: number;
  tiles: Map<string, Tile>;
}
interface Tile { color: HTMLCanvasElement; shade: HTMLCanvasElement; used: number }

const layer = (span: number, nodes: number, px: number, tint: number, max: number): Layer => ({ span, nodes, px, tint, max, tiles: new Map() });
/** `near`: jazda i spacer; `far`: podkład pod spodem i widok z samolotu */
const LAYERS = { near: layer(400, 64, 256, 100, 80), far: layer(2400, 80, 256, 128, 40) };
export type ReliefLayer = keyof typeof LAYERS;

let job: { key: string; run: Generator<void, Tile> } | null = null;
let clock = 0;
/** Rośnie z każdym gotowym kaflem — znak, że podkład warto złożyć na nowo. */
export let reliefVersion = 0;

const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);

function meadow(h: number, c: [number, number, number]): void {
  const up = clamp(h / 130, 0, 1);
  const t = clamp((h - 60) / 700, 0, 1);
  const rock = clamp((h - 700) / 900, 0, 1);
  c[0] = (134 + 76 * t + 14 * rock) * (0.9 + 0.18 * up);
  c[1] = (150 + 38 * t + 34 * rock) * (0.96 + 0.07 * up);
  c[2] = (98 + 78 * t + 48 * rock) * (0.92 + 0.1 * up);
}

function* render(l: Layer, tx: number, tz: number): Generator<void, Tile> {
  const { span, nodes, px, tint } = l;
  const x0 = tx * span, z0 = tz * span;
  const n = nodes + 3;
  const step = span / nodes;
  const H = new Float32Array(n * n);
  let lo = Infinity, hi = -Infinity;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const h = getTerrainHeight(x0 + (i - 1) * step, z0 + (j - 1) * step);
      H[j * n + i] = h;
      if (h < lo) lo = h;
      if (h > hi) hi = h;
    }
    yield;
  }

  const make = (size: number): [HTMLCanvasElement, CanvasRenderingContext2D, ImageData] => {
    const cv = document.createElement('canvas');
    cv.width = cv.height = size;
    const ctx = cv.getContext('2d')!;
    return [cv, ctx, ctx.createImageData(size, size)];
  };

  // ── barwy: działki pól, łąki, hale i skały ──
  const [color, cctx, cimg] = make(tint);
  const c: [number, number, number] = [0, 0, 0];
  for (let j = 0; j < tint; j++) {
    const z = z0 + ((j + 0.5) / tint) * span;
    for (let i = 0; i < tint; i++) {
      const x = x0 + ((i + 0.5) / tint) * span;
      const h = H[(1 + Math.round((j / tint) * nodes)) * n + 1 + Math.round((i / tint) * nodes)];
      meadow(h, c);
      const crop = cropAt(x, z);
      if (crop) {
        const v = CROP_COLORS[CROP_KINDS.indexOf(crop)];
        // przygaszone i rozjaśnione: ma to być papierowa mapa, nie zdjęcie
        c[0] = 92 + ((v >> 16) & 255) * 0.52;
        c[1] = 92 + ((v >> 8) & 255) * 0.5;
        c[2] = 66 + (v & 255) * 0.5;
      }
      const q = (j * tint + i) * 4;
      cimg.data[q] = c[0];
      cimg.data[q + 1] = c[1];
      cimg.data[q + 2] = c[2];
      cimg.data[q + 3] = 255;
    }
    yield; // wiersz działek pól kosztuje kilka milisekund
  }
  cctx.putImageData(cimg, 0, 0);

  // ── cień i warstwice (rzadsze tam, gdzie stromo, żeby się nie zlewały) ──
  const [shade, sctx, simg] = make(px);
  const range = hi - lo;
  const every = l === LAYERS.far ? (range > 500 ? 100 : range > 160 ? 50 : 20) : range > 160 ? 20 : range > 45 ? 10 : 5;
  const lift = l === LAYERS.far ? 1.7 : 1.15;
  const row = new Float32Array(px + 1);
  const prev = new Float32Array(px + 1);
  const heights = (j: number, out: Float32Array): void => {
    const v = (j / px) * nodes + 1, jv = Math.floor(v), fv = v - jv;
    for (let i = 0; i <= px; i++) {
      const u = (i / px) * nodes + 1, iu = Math.floor(u), fu = u - iu;
      const a = jv * n + iu;
      out[i] = (H[a] * (1 - fu) + H[a + 1] * fu) * (1 - fv) + (H[a + n] * (1 - fu) + H[a + n + 1] * fu) * fv;
    }
  };
  const mpp = span / px;
  heights(0, row);
  for (let j = 0; j < px; j++) {
    prev.set(row);
    heights(j + 1, row);
    for (let i = 0; i < px; i++) {
      // światło z północnego zachodu, jak na papierowych mapach
      const gx = (prev[i + 1] - prev[i]) / mpp, gz = (row[i] - prev[i]) / mpp;
      const s = clamp((-gx - gz) * 0.7071 * lift, -0.5, 0.62);
      let r = 28, g = 30, b = 46, al = s;
      if (s < 0) {
        r = 255; g = 246; b = 214;
        al = -s * 0.75;
      }
      const f = Math.floor(prev[i] / every);
      if (f !== Math.floor(prev[i + 1] / every) || f !== Math.floor(row[i] / every)) {
        const top = Math.max(prev[i], prev[i + 1], row[i]);
        const line = Math.floor(top / every) % 5 === 0 ? 0.5 : 0.24;
        const mix = line / (line + al * (1 - line) + 1e-4);
        r += (104 - r) * mix;
        g += (66 - g) * mix;
        b += (34 - b) * mix;
        al = line + al * (1 - line);
      }
      const q = (j * px + i) * 4;
      simg.data[q] = r;
      simg.data[q + 1] = g;
      simg.data[q + 2] = b;
      simg.data[q + 3] = al * 255;
    }
    if (j % 12 === 11) yield;
  }
  sctx.putImageData(simg, 0, 0);
  return { color, shade, used: clock };
}

type View = readonly [number, number, number, number];

/** Rysuje gotowe kafle jednej warstwy (`part`: barwy albo cień). */
export function drawRelief(ctx: CanvasRenderingContext2D, id: ReliefLayer, part: 'color' | 'shade', px: (x: number) => number, pz: (z: number) => number, view: View): void {
  const l = LAYERS[id];
  clock++;
  for (let tz = Math.floor(view[1] / l.span); tz <= Math.floor(view[3] / l.span); tz++) {
    for (let tx = Math.floor(view[0] / l.span); tx <= Math.floor(view[2] / l.span); tx++) {
      const t = l.tiles.get(`${tx}:${tz}`);
      if (!t) continue;
      t.used = clock;
      const x = Math.round(px(tx * l.span)), y = Math.round(pz(tz * l.span));
      ctx.drawImage(t[part], x, y, Math.round(px((tx + 1) * l.span)) - x, Math.round(pz((tz + 1) * l.span)) - y);
    }
  }
}

/** Czy kafel pod punktem jest gotowy (inaczej potrzebny jest podkład grubszej warstwy). */
export function reliefReady(id: ReliefLayer, view: View): boolean {
  const l = LAYERS[id];
  for (let tz = Math.floor(view[1] / l.span); tz <= Math.floor(view[3] / l.span); tz++) {
    for (let tx = Math.floor(view[0] / l.span); tx <= Math.floor(view[2] / l.span); tx++) if (!l.tiles.has(`${tx}:${tz}`)) return false;
  }
  return true;
}

/** Liczy brakujące kafle przez najwyżej `ms`; false, gdy wszystko w widoku jest gotowe. */
export function stepRelief(ids: ReadonlyArray<ReliefLayer>, view: View, cx: number, cz: number, ms: number): boolean {
  const until = performance.now() + ms;
  if (!job) {
    for (const id of ids) {
      const l = LAYERS[id];
      let best = Infinity, bx = 0, bz = 0;
      for (let tz = Math.floor(view[1] / l.span); tz <= Math.floor(view[3] / l.span); tz++) {
        for (let tx = Math.floor(view[0] / l.span); tx <= Math.floor(view[2] / l.span); tx++) {
          if (l.tiles.has(`${tx}:${tz}`)) continue;
          const d = Math.hypot((tx + 0.5) * l.span - cx, (tz + 0.5) * l.span - cz);
          if (d < best) [best, bx, bz] = [d, tx, tz];
        }
      }
      if (best === Infinity) continue;
      job = { key: `${id}|${bx}:${bz}`, run: render(l, bx, bz) };
      break;
    }
  }
  if (!job) return false;
  do {
    const r = job.run.next();
    if (!r.done) continue;
    const [id, key] = job.key.split('|') as [ReliefLayer, string];
    const l = LAYERS[id];
    l.tiles.set(key, r.value);
    r.value.used = clock;
    job = null;
    reliefVersion++;
    if (l.tiles.size > l.max) {
      let oldest = '', age = Infinity;
      for (const [k, t] of l.tiles) if (t.used < age) [oldest, age] = [k, t.used];
      l.tiles.delete(oldest);
    }
    break;
  } while (performance.now() < until);
  return true;
}
