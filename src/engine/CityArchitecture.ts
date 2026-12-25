/**
 * CityArchitecture.ts — bryły Solnogrodu: geometria z planu, shader elewacji i trzy poziomy szczegółu.
 *
 *  • detal (balkony, gzymsy, szyldy) — po jednej siatce na kwartał 250 m, tylko blisko gracza,
 *  • bryły — po jednej siatce na chunk 500 m w oknie 5 × 5,
 *  • sylwetka — kafle 2 × 2 km aż po horyzont.
 * Przejścia są ditherowane w shaderze osobno dla każdego budynku.
 */

import { SHOP_GLSL } from './shopDisplay';
import * as THREE from 'three';
import { arrival, sliceEnd } from './arrival';
import { applyAtmosphere } from './Shaders';
import { BLOCK, CITY_CELLS, partsOf, planBlock, type BlockPlan, type CityItem } from './CityPlan';
import { buildCityStreetsMesh } from './CityStreetsMesh';
import { cityY } from './uplands';
import { S, type Part, type V2 } from './CityTypes';

export { cityFootprints, cityKeepPoints, planBlock, type CityRect } from './CityPlan';

const CHUNK = 500;
const RADIUS = 2;
/** kwartały na kafel sylwetki */
const TILE = 8;
/** ile milisekund klatki wolno przeznaczyć na budowę brył */
const BUDGET = 4;

const uni = {
  uCityEye: { value: new THREE.Vector2(0, 0) },
  uCityR: { value: 280 },
  uCityNight: { value: 0.3 },
  uCityHole: { value: new THREE.Vector4(0, 0, 0, 0) },
};

/** 0 = dzień, 1 = noc (z zegara gry). */
export const cityNight = (): number => uni.uCityNight.value;

export function setCityNight(night: number): void {
  uni.uCityNight.value = night;
}
/** Zasięg detalu zależny od ustawienia jakości. */
export function setCityQuality(q: 'low' | 'medium' | 'high'): void {
  uni.uCityR.value = q === 'low' ? 170 : q === 'high' ? 360 : 260;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Atlas napisów
// ─────────────────────────────────────────────────────────────────────────────

interface Word { u0: number; v0: number; u1: number; v1: number; aspect: number }

function makeAtlas() {
  const size = 1024, row = 48;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d')!;
  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 4;
  const font = 'bold 38px "Arial Narrow", "DejaVu Sans Condensed", Arial, sans-serif';
  const words = new Map<string, Word>();
  let x = 0, y = 0;
  const get = (text: string): Word => {
    let w = words.get(text);
    if (w) return w;
    g.font = font;
    const tw = Math.min(size, Math.ceil(g.measureText(text).width) + 12);
    if (x + tw > size) { x = 0; y += row; }
    if (y + row > size) y = 0;
    g.fillStyle = '#fff';
    g.textBaseline = 'middle';
    g.textAlign = 'center';
    g.fillText(text, x + tw / 2, y + row / 2 + 2, tw - 6);
    w = { u0: x / size, u1: (x + tw) / size, v0: 1 - (y + row) / size, v1: 1 - y / size, aspect: tw / row };
    words.set(text, w);
    x += tw + 4;
    texture.needsUpdate = true;
    return w;
  };
  return { texture, get };
}

type Atlas = ReturnType<typeof makeAtlas>;

// ─────────────────────────────────────────────────────────────────────────────
//  Siatka
// ─────────────────────────────────────────────────────────────────────────────

const col = new THREE.Color();

/** Poziom parteru na stoku: bliżej wyższego narożnika, żeby okna nie tonęły w ziemi; `sink` = ile zostaje pod spodem. */
const footings = new WeakMap<CityItem, { y: number; sink: number }>();
function footing(it: CityItem): { y: number; sink: number } {
  let f = footings.get(it);
  if (f) return f;
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  const grow = (x: number, z: number, r = 0): void => {
    x0 = Math.min(x0, x - r);
    x1 = Math.max(x1, x + r);
    z0 = Math.min(z0, z - r);
    z1 = Math.max(z1, z + r);
  };
  for (const p of partsOf(it)) {
    if (p.o.lod === 0 || p.k === 't' || p.k === 'h') continue;
    if (p.k === 'p') { if (p.y0 < 0.5) for (const [x, z] of p.pts) grow(x, z); }
    else if (p.k === 'l') { if (p.prof[0][1] < 0.5) grow(p.x, p.z, p.prof[0][0]); }
    else if (Math.min(p.a[1], p.b[1]) < 0.5) grow(p.a[0], p.a[2]);
  }
  if (x0 > x1) grow(0, 0, 1);
  const c = Math.cos(it.yaw), s = Math.sin(it.yaw);
  const at = (x: number, z: number): number => cityY(it.x + x * c + z * s, it.z - x * s + z * c);
  const front = at((x0 + x1) / 2, z1);
  let lo = front, hi = front;
  for (let i = 0; i <= 4; i++) {
    for (let j = 0; j <= 4; j++) {
      const y = at(x0 + ((x1 - x0) * i) / 4, z0 + ((z1 - z0) * j) / 4);
      lo = Math.min(lo, y);
      hi = Math.max(hi, y);
    }
  }
  const y = front + (hi - front) * 0.4;
  footings.set(it, (f = { y, sink: y - lo > 0.05 ? y - lo + 0.4 : 0 }));
  return f;
}

/** Liczb na wierzchołek: położenie, normalna, kolor (po 3), aFac i aB (po 4). */
const WIDTH = 17;
/** Bufory robocze wracają tu po zbudowaniu siatki: bez nich każdy kwartał zostawiał megabajty śmieci. */
const spare: Array<{ data: Float32Array; idx: Uint32Array }> = [];

class Mesher {
  private data: Float32Array;
  private idx: Uint32Array;
  private n = 0;
  private ni = 0;
  // bieżący budynek
  private ox = 0;
  private oz = 0;
  private cos = 1;
  private sin = 0;
  private b0 = 0;
  private b1 = 0;
  private seed = 0;
  private slot = 0;
  /** poziom parteru i głębokość podmurówki od strony spadku */
  private y0 = 0;
  private sink = 0;

  constructor(private readonly atlas: Atlas) {
    const old = spare.pop();
    this.data = old?.data ?? new Float32Array(WIDTH * 16384);
    this.idx = old?.idx ?? new Uint32Array(32768);
  }

  private tri(a: number, b: number, c: number): void {
    if (this.ni + 3 > this.idx.length) {
      const next = new Uint32Array(this.idx.length * 2);
      next.set(this.idx);
      this.idx = next;
    }
    this.idx[this.ni] = a;
    this.idx[this.ni + 1] = b;
    this.idx[this.ni + 2] = c;
    this.ni += 3;
  }

  begin(it: CityItem, slot: number): void {
    this.ox = it.x;
    this.oz = it.z;
    this.cos = Math.cos(it.yaw);
    this.sin = Math.sin(it.yaw);
    this.b0 = it.x;
    this.b1 = it.z;
    this.seed = (it.seed % 997) / 7;
    const g = footing(it);
    this.y0 = g.y;
    this.sink = g.sink;
    // poziom parteru jedzie do shadera razem z numerem kwartału (co 1/32 m)
    this.slot = slot + 4 * Math.round(g.y * 32);
  }

  private v(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, w: number, s: number): number {
    const c = this.cos, t = this.sin;
    let o = this.n * WIDTH;
    if (o + WIDTH > this.data.length) {
      const next = new Float32Array(this.data.length * 2);
      next.set(this.data);
      this.data = next;
    }
    const d = this.data;
    d[o++] = this.ox + x * c + z * t;
    d[o++] = this.y0 + y;
    d[o++] = this.oz - x * t + z * c;
    d[o++] = nx * c + nz * t;
    d[o++] = ny;
    d[o++] = -nx * t + nz * c;
    d[o++] = col.r;
    d[o++] = col.g;
    d[o++] = col.b;
    d[o++] = u;
    d[o++] = v;
    d[o++] = w;
    d[o++] = s;
    d[o++] = this.b0;
    d[o++] = this.b1;
    d[o++] = this.seed;
    d[o] = this.slot;
    return this.n++;
  }

  /** Pionowa ściana od (x0, z0) do (x1, z1); góra może być przesunięta (dachy, wieże). */
  private wall(x0: number, z0: number, x1: number, z1: number, x2: number, z2: number, x3: number, z3: number, y0: number, y1: number, ul: number, vh: number, w: number, s: number): void {
    // to samo co quad([p0, p3, p2, p1]), ale bez tablic pośrednich
    const h = y1 - y0;
    const ax = x2 - x0, az = z2 - z0, bx = x1 - x3, bz = z1 - z3;
    let nx = h * bz + az * h, ny = az * bx - ax * bz, nz = -ax * h - h * bx;
    const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    nx /= l; ny /= l; nz /= l;
    const base = this.v(x0, y0, z0, nx, ny, nz, 0, 0, w, s);
    this.v(x3, y1, z3, nx, ny, nz, 0, vh, w, s);
    this.v(x2, y1, z2, nx, ny, nz, ul, vh, w, s);
    this.v(x1, y0, z1, nx, ny, nz, ul, 0, w, s);
    this.tri(base, base + 1, base + 2);
    this.tri(base, base + 2, base + 3);
  }

  /** czworokąt p0-p1-p2-p3 przeciwnie do zegara od strony widzianej; uv = [u,v] na wierzchołek */
  private quad(p: number[][], uv: number[][], w: number, s: number, flip = false): void {
    const ax = p[2][0] - p[0][0], ay = p[2][1] - p[0][1], az = p[2][2] - p[0][2];
    const bx = p[3][0] - p[1][0], by = p[3][1] - p[1][1], bz = p[3][2] - p[1][2];
    let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
    const l = Math.hypot(nx, ny, nz) || 1;
    const f = flip ? -1 : 1;
    nx = (nx / l) * f; ny = (ny / l) * f; nz = (nz / l) * f;
    const base = this.n;
    for (let i = 0; i < 4; i++) this.v(p[i][0], p[i][1], p[i][2], nx, ny, nz, uv[i][0], uv[i][1], w, s);
    if (flip) {
      this.tri(base, base + 2, base + 1);
      this.tri(base, base + 3, base + 2);
    } else {
      this.tri(base, base + 1, base + 2);
      this.tri(base, base + 2, base + 3);
    }
  }

  private cap(ring: V2[], y: number, up: boolean, s: number): void {
    const contour = ring.map(([x, z]) => new THREE.Vector2(x, z));
    const tris = THREE.ShapeUtils.triangulateShape(contour, []);
    const base = this.n;
    for (const [x, z] of ring) this.v(x, y, z, 0, up ? 1 : -1, 0, x, z, 100, s);
    for (const [a, b, c] of tris) {
      const cross = (ring[b][0] - ring[a][0]) * (ring[c][1] - ring[a][1]) - (ring[b][1] - ring[a][1]) * (ring[c][0] - ring[a][0]);
      if (cross > 0 === up) this.tri(base + a, base + c, base + b);
      else this.tri(base + a, base + b, base + c);
    }
  }

  part(p: Part, far = false): void {
    if (p.k === 't') { this.text(p); return; }
    col.set(p.c);
    if (p.k === 'p') {
      const n = p.pts.length;
      let area = 0, cx = 0, cz = 0;
      for (let i = 0; i < n; i++) {
        const [x0, z0] = p.pts[i], [x1, z1] = p.pts[(i + 1) % n];
        area += x0 * z1 - x1 * z0;
        cx += x0 / n;
        cz += z0 / n;
      }
      const ring = area > 0 ? p.pts : [...p.pts].reverse();
      const t = p.o.top;
      const top: V2[] = t ? ring.map(([x, z]): V2 => [cx + (x - cx) * t[0] + (t[2] ?? 0), cz + (z - cz) * t[1] + (t[3] ?? 0)]) : ring;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const [x0, z0] = ring[i], [x1, z1] = ring[j], [x2, z2] = top[j], [x3, z3] = top[i];
        const len = Math.hypot(x1 - x0, z1 - z0), h = p.y1 - p.y0;
        this.wall(x0, z0, x1, z1, x2, z2, x3, z3, p.y0, p.y1, len, h, len, p.s);
        // na stoku ściana schodzi podmurówką do gruntu
        if (p.y0 < 0.1 && this.sink > 0.1) {
          this.wall(x0, z0, x1, z1, x1, z1, x0, z0, -this.sink, p.y0, 1, 1, 1, S.BLANK);
        }
      }
      col.set(p.o.cap ?? p.c);
      if (p.o.cap === undefined) col.multiplyScalar(0.72);
      if (!t || (t[0] > 0.06 && t[1] > 0.06)) this.cap(top, p.y1, true, p.o.capS ?? (p.s === S.PLAIN || p.s === S.NEON || p.s === S.CRYSTAL ? p.s : S.ROOF));
      if (p.y0 > 2 && !far) {
        col.set(p.c).multiplyScalar(0.6);
        this.cap(ring, p.y0, false, S.PLAIN);
      }
    } else if (p.k === 'l') {
      const seg = far ? Math.min(p.seg, 8) : p.seg;
      let rMax = 0;
      for (const [r] of p.prof) rMax = Math.max(rMax, r);
      const circ = Math.PI * 2 * rMax;
      const y0 = p.prof[0][1];
      const step = far && p.prof.length > 6 ? 2 : 1;
      if (y0 < 0.1 && this.sink > 0.1) {
        const r = p.prof[0][0];
        for (let i = 0; i < seg; i++) {
          const a = (i / seg) * Math.PI * 2, b = ((i + 1) / seg) * Math.PI * 2;
          const x0 = p.x + Math.cos(a) * r, z0 = p.z + Math.sin(a) * r, x1 = p.x + Math.cos(b) * r, z1 = p.z + Math.sin(b) * r;
          this.wall(x0, z0, x1, z1, x1, z1, x0, z0, -this.sink, y0, 1, 1, 1, S.BLANK);
        }
      }
      for (let k = 0; k < p.prof.length - 1; k += step) {
        const [ra, ya] = p.prof[k], [rb, yb] = p.prof[Math.min(k + step, p.prof.length - 1)];
        const dr = rb - ra, dy = yb - ya, l = Math.hypot(dr, dy) || 1;
        const nr = dy / l, ny = -dr / l;
        const base = this.n;
        for (let i = 0; i <= seg; i++) {
          const a = (i / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), u = (i / seg) * circ;
          this.v(p.x + c * ra, ya, p.z + s * ra, c * nr, ny, s * nr, u, ya - y0, circ, p.s);
          this.v(p.x + c * rb, yb, p.z + s * rb, c * nr, ny, s * nr, u, yb - y0, circ, p.s);
        }
        for (let i = 0; i < seg; i++) {
          const a = base + i * 2;
          this.tri(a, a + 1, a + 3);
          this.tri(a, a + 3, a + 2);
        }
      }
    } else if (p.k === 'h') {
      const nu = far ? Math.ceil(p.nu / 3) : p.nu, nv = far ? Math.ceil(p.nv / 3) : p.nv;
      const at = (i: number, j: number): number[] => p.f(i / nu, j / nv);
      const dist = (a: number[], b: number[]): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
      let lu = 0;
      for (let i = 0; i < nu; i++) lu += dist(p.f(i / nu, 0.5), p.f((i + 1) / nu, 0.5));
      const lv = dist(p.f(0.5, 0), p.f(0.5, 1));
      for (let i = 0; i < nu; i++) {
        for (let j = 0; j < nv; j++) {
          const q = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
          const uv = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(([a, b]) => [(a / nu) * lu, (b / nv) * lv]);
          this.quad(q, uv, lu, p.s);
          this.quad(q, uv, lu, p.s, true);
        }
      }
    } else {
      let [ax, ay, az] = p.a, [bx, by, bz] = p.b;
      // słupy i nogi sięgają gruntu także od strony spadku
      if (this.sink > 0.1 && Math.hypot(ax - bx, az - bz) < 0.05) {
        if (ay < 0.1 && ay <= by) ay = -this.sink;
        else if (by < 0.1) by = -this.sink;
      }
      let dx = bx - ax, dy = by - ay, dz = bz - az;
      const len = Math.hypot(dx, dy, dz) || 1;
      dx /= len; dy /= len; dz /= len;
      // dwa kierunki prostopadłe do osi
      let sx = Math.abs(dy) > 0.99 ? 1 : -dz, sy = 0, sz = Math.abs(dy) > 0.99 ? 0 : dx;
      const sl = Math.hypot(sx, sz) || 1;
      sx /= sl; sz /= sl;
      const tx = dy * sz - dz * sy, ty = dz * sx - dx * sz, tz = dx * sy - dy * sx;
      const h = p.t / 2;
      const ring = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([i, j]) => [(sx * i + tx * j) * h, (sy * i + ty * j) * h, (sz * i + tz * j) * h]);
      for (let i = 0; i < 4; i++) {
        const o0 = ring[i], o1 = ring[(i + 1) % 4];
        const q = [[ax + o0[0], ay + o0[1], az + o0[2]], [ax + o1[0], ay + o1[1], az + o1[2]], [bx + o1[0], by + o1[1], bz + o1[2]], [bx + o0[0], by + o0[1], bz + o0[2]]];
        this.quad(q, [[0, 0], [p.t, 0], [p.t, len], [0, len]], p.t, p.s);
      }
    }
  }

  private text(p: Extract<Part, { k: 't' }>): void {
    col.set(p.c);
    const c = Math.cos(p.yaw), s = Math.sin(p.yaw);
    const big = p.o.lod === 1;
    const face = (word: string, cx: number, cy: number, h: number, back: boolean): void => {
      const w = this.atlas.get(word);
      const hw = (h * w.aspect) / 2, dir = back ? -1 : 1;
      const at = (a: number, b: number): number[] => [p.x + cx * c + a * c * dir - (back ? 0.05 : 0) * s, cy + b, p.z - cx * s - a * s * dir - (back ? 0.05 : 0) * c];
      this.quad(
        [at(-hw, -h / 2), at(hw, -h / 2), at(hw, h / 2), at(-hw, h / 2)],
        [[w.u0, w.v0], [w.u1, w.v0], [w.u1, w.v1], [w.u0, w.v1]],
        big ? 0 : 1, S.TEXT,
      );
    };
    if (p.vertical) {
      [...p.word].forEach((ch, i) => { if (ch !== ' ') face(ch, 0, p.y - i * p.h * 0.95, p.h, false); });
      return;
    }
    face(p.word, 0, p.y, p.h, false);
    if (big) {
      face(p.word, 0, p.y, p.h, true);
      const half = (p.h * this.atlas.get(p.word).aspect) / 2;
      col.set(0x3c4042);
      for (const e of [-0.75, 0, 0.75]) {
        const x = p.x + e * half * c, z = p.z - e * half * s;
        this.part({ k: 'b', a: [x, p.y - p.h / 2 - 2.6, z], b: [x, p.y - p.h * 0.3, z], t: 0.18, c: 0x3c4042, s: S.PLAIN, o: {} });
      }
    }
  }

  build(mat: THREE.Material): THREE.Mesh | null {
    if (!this.n) return null;
    const g = new THREE.BufferGeometry();
    let from = 0;
    for (const [name, size] of [['position', 3], ['normal', 3], ['color', 3], ['aFac', 4], ['aB', 4]] as const) {
      const out = new Float32Array(this.n * size);
      for (let i = 0, k = 0, o = from; i < this.n; i++, o += WIDTH) for (let c = 0; c < size; c++) out[k++] = this.data[o + c];
      g.setAttribute(name, new THREE.BufferAttribute(out, size));
      from += size;
    }
    const idx = this.idx.subarray(0, this.ni);
    g.setIndex(new THREE.BufferAttribute(this.n > 65535 ? new Uint32Array(idx) : new Uint16Array(idx), 1));
    if (spare.length < 4) spare.push({ data: this.data, idx: this.idx });
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mat);
    m.matrixAutoUpdate = false;
    m.receiveShadow = true;
    return m;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
//  Shader
// ─────────────────────────────────────────────────────────────────────────────

const FOG_LINE = 'float d = uAtDensity * dist * mix(0.92, 1.42, low);';

/** 0 = bryły bez zaniku, 1 = detal, 2 = bryły ustępujące detalowi, 3 = sylwetka */
type Mode = 0 | 1 | 2 | 3;

const VERT_HEAD = /* glsl */ `
attribute vec4 aFac;
attribute vec4 aB;
uniform vec2 uCityEye;
uniform float uCityR;
uniform vec4 uCityHole;
uniform vec4 uReady;
varying vec4 vFac;
varying vec4 vCity; // ziarno, udział detalu, wysokość nad gruntem, x+z
`;

const VERT_BODY = /* glsl */ `
  vFac = aFac;
  float cityK = clamp((uCityR - distance(aB.xy, uCityEye)) / 30.0, 0.0, 1.0);
  #if CITY_MODE == 2
    cityK *= dot(uReady, vec4(equal(ivec4(int(mod(aB.w + 0.5, 4.0))), ivec4(0, 1, 2, 3))));
    if (cityK >= 1.0) gl_Position = vec4(0.0);
  #elif CITY_MODE == 1
    if (cityK <= 0.0) gl_Position = vec4(0.0);
  #elif CITY_MODE == 3
    if (aB.x > uCityHole.x && aB.x < uCityHole.y && aB.y > uCityHole.z && aB.y < uCityHole.w) gl_Position = vec4(0.0);
  #endif
  vCity = vec4(aB.z, cityK, position.y - floor((aB.w + 0.5) / 4.0) / 32.0, position.x + position.z);
`;

const FRAG_HEAD = /* glsl */ `
varying vec4 vFac;
varying vec4 vCity;
uniform float uCityNight;
uniform sampler2D uAtlas;
float cH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float cN(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(cH(i), cH(i + vec2(1.0, 0.0)), f.x), mix(cH(i + vec2(0.0, 1.0)), cH(i + vec2(1.0, 1.0)), f.x), f.y);
}
// zapalone grupy okien na siatce c: x = światło, y = odcień lampy
vec2 cDots(vec2 c, float seed, float p) {
  vec2 id = floor(c), q = abs(fract(c) - 0.5);
  return vec2(step(1.0 - p, cH(id * 1.7 + seed)) * (1.0 - smoothstep(0.24, 0.44, max(q.x, q.y))), cH(id * 2.3 + seed));
}
${SHOP_GLSL}`;

const FRAG_COLOR = /* glsl */ `
  #if CITY_MODE == 1 || CITY_MODE == 2
  {
    float dth = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    #if CITY_MODE == 1
      if (dth >= vCity.y) discard;
    #else
      if (dth < vCity.y) discard;
    #endif
  }
  #endif
  vec3 cityGlow = vec3(0.0);
  {
    int st = int(vFac.w + 0.5);
    float u = vFac.x, v = vFac.y, w = vFac.z;
    // interpolacja gubi ostatnie bity, a skrót z sinusem robił z tego kod kreskowy na szybach
    float seed = floor(vCity.x * 128.0 + 0.5) / 128.0;
    vec3 wall = diffuseColor.rgb;
    if (st == ${S.TEXT}) {
      float a = texture2D(uAtlas, vec2(u, v)).a;
      if (w < 0.5) {
        if (a < 0.4) discard;
        diffuseColor.rgb = wall * 0.45;
        cityGlow = wall * (0.3 + 1.25 * uCityNight);
      } else {
        diffuseColor.rgb = mix(vec3(0.018, 0.02, 0.028), wall * 0.55, a);
        cityGlow = wall * a * (0.25 + 1.2 * uCityNight);
      }
    } else if (st == ${S.NEON}) {
      diffuseColor.rgb = wall * 0.4;
      cityGlow = wall * (0.25 + 1.2 * uCityNight);
    } else if (st == ${S.CRYSTAL}) {
      float f = cH(floor(vec2(u / 2.5, v / 3.5)) + seed);
      diffuseColor.rgb = wall * (0.55 + 0.55 * f);
      cityGlow = wall * (0.06 + 0.45 * uCityNight) * (0.4 + f);
    } else if (st == ${S.ROOF}) {
      diffuseColor.rgb = wall * (0.82 + 0.3 * cN(vec2(u, v) * 0.35 + seed)) * (0.94 + 0.12 * step(0.06, fract(u / 3.0)));
    } else if (st == ${S.TILE}) {
      float rows = mix(step(0.22, fract(v * 2.6)), 0.78, clamp(fwidth(v * 2.6) * 1.6, 0.0, 1.0));
      diffuseColor.rgb = wall * (0.72 + 0.34 * rows) * (0.9 + 0.2 * cN(vec2(u, v) * 1.3 + seed));
    } else if (st == ${S.METAL}) {
      float rib = mix(step(0.12, fract(u / 0.9)), 0.88, clamp(fwidth(u) * 1.5, 0.0, 1.0));
      diffuseColor.rgb = wall * (0.78 + 0.24 * rib) * (0.9 + 0.18 * cN(vec2(u * 0.6, v * 0.1) + seed));
    } else if (st == ${S.MURAL}) {
      vec2 cell = floor(vec2(u, v) / 2.4);
      vec2 f = fract(vec2(u, v) / 2.4) - 0.5;
      float h = cH(cell + floor(seed));
      vec3 alt = h < 0.3 ? vec3(0.02, 0.09, 0.2) : h < 0.55 ? vec3(0.55, 0.05, 0.03) : h < 0.75 ? vec3(0.75, 0.42, 0.03) : vec3(0.72, 0.68, 0.55);
      float shape = cH(cell * 1.7 + 3.0) < 0.5 ? step(length(f), 0.45) : step(abs(f.x) + abs(f.y), 0.55);
      diffuseColor.rgb = mix(wall, alt, shape);
    } else if (st != ${S.PLAIN}) {
      // parametry: rozstaw, piętro, połowa okna (x, y), środek y, odsetek zapalonych
      float pw = 3.3, fh = 3.0, sx = 0.27, sy = 0.27, cy = 0.55, litP = 0.3;
      if (st == ${S.TENEMENT}) { pw = 2.7; fh = 3.4; sx = 0.2; sy = 0.3; cy = 0.52; litP = 0.27; }
      else if (st == ${S.CURTAIN}) { pw = 1.8; fh = 3.3; sx = 0.46; sy = 0.42; cy = 0.54; litP = 0.2; }
      else if (st == ${S.RIBBON}) { pw = 1.6; fh = 3.0; sx = 0.5; sy = 0.24; cy = 0.56; litP = 0.28; }
      else if (st == ${S.FINS}) { pw = 2.6; fh = 3.6; sx = 0.22; sy = 0.36; litP = 0.24; }
      else if (st == ${S.INDUSTRIAL}) { pw = 5.2; fh = 5.0; sx = 0.31; sy = 0.32; litP = 0.14; }
      else if (st == ${S.SHOP}) { pw = 3.4; fh = 4.4; sx = 0.42; sy = 0.31; cy = 0.4; litP = 0.72; }
      else if (st == ${S.ROUND}) { pw = 3.0; fh = 3.0; sx = 0.3; sy = 0.3; cy = 0.52; }
      else if (st == ${S.HOUSE}) { pw = 3.4; fh = 3.0; sx = 0.17; sy = 0.23; litP = 0.3; }
      else if (st == ${S.GALLERY}) { pw = 3.2; fh = 3.0; sx = 0.5; sy = 0.3; cy = 0.66; litP = 0.3; }
      else if (st == ${S.GARAGE}) { pw = 3.2; fh = 3.0; sx = 0.0; sy = 0.0; }
      else if (st == ${S.DECK}) { pw = 6.0; fh = 3.0; sx = 0.46; sy = 0.32; cy = 0.62; litP = 0.08; }
      float n = max(1.0, floor(w / pw + 0.5));
      vec2 g = vec2(u / max(w, 0.01) * n, v / fh);
      vec2 id = floor(g), f = fract(g);
      vec2 fw = fwidth(g) + 1e-4;
      float far = smoothstep(0.22, 0.6, max(fw.x, fw.y));
      vec2 d = abs(f - vec2(0.5, cy)) - vec2(sx, sy);
      if (st == ${S.ROUND}) d = vec2(length(max(abs(f - vec2(0.5, cy)) - 0.12, 0.0)) - 0.19);
      float glass = (1.0 - smoothstep(-fw.x, fw.x, d.x)) * (1.0 - smoothstep(-fw.y, fw.y, d.y));
      vec2 df = d - vec2(0.045, 0.045);
      float frame = (1.0 - smoothstep(-fw.x, fw.x, df.x)) * (1.0 - smoothstep(-fw.y, fw.y, df.y)) - glass;
      float cover = min(1.0, 4.0 * sx * sy);
      if (w < 1.7 || st == ${S.BLANK} || st == ${S.GARAGE}) { glass = 0.0; frame = 0.0; cover = 0.0; litP = 0.0; }
      vec3 c = wall;
      if (st == ${S.PANEL}) c *= 1.0 - 0.22 * (1.0 - far) * max(1.0 - step(0.025, f.x), 1.0 - step(0.03, f.y));
      else if (st == ${S.BLANK}) c *= 1.0 - 0.14 * (1.0 - far) * max(1.0 - step(0.02, f.x), 1.0 - step(0.025, f.y));
      else if (st == ${S.TENEMENT}) {
        c *= 1.0 + 0.22 * (1.0 - far) * step(abs(f.x - 0.5), sx + 0.08) * step(cy + sy + 0.04, f.y) * step(f.y, cy + sy + 0.11);
        c *= 1.0 - 0.18 * (1.0 - far) * (1.0 - step(0.05, f.y));
      } else if (st == ${S.FINS}) c *= mix(1.0 + 0.2 * step(f.x, 0.16) - 0.14 * step(0.16, f.x) * step(f.x, 0.21), 1.0, far);
      else if (st == ${S.INDUSTRIAL}) c *= 0.93 + 0.14 * mix(step(0.14, fract(v * 3.2)) * cN(vec2(u * 2.0, v * 3.2)) , 0.45, clamp(fwidth(v * 3.2), 0.0, 1.0));
      else if (st == ${S.GARAGE}) c *= 0.86 + 0.2 * step(0.5, fract(u * 4.0)) * (1.0 - far);
      else if (st == ${S.SHOP}) c *= v < 0.45 ? 0.6 : 1.0;
      // zacieki, brud u dołu, wykwity soli
      float streak = cN(vec2(u * 0.8 + seed, v * 0.09)) * cN(vec2(u * 0.23, v * 0.31 + seed));
      c *= 1.0 - 0.34 * smoothstep(0.25, 0.7, streak);
      c *= 0.9 + 0.2 * cN(vec2(u, v) * 0.11 + seed * 3.0);
      // ziarno tynku i drobne odpryski z bliska
      float grain = 1.0 - smoothstep(0.02, 0.09, fwidth(u) + fwidth(v));
      c *= mix(1.0, 0.86 + 0.18 * cN(vec2(u, v) * 9.0 + seed) + 0.1 * cN(vec2(u, v) * 31.0), grain);
      c *= 1.0 - 0.2 * grain * smoothstep(0.7, 0.76, cN(vec2(u, v) * 1.7 + seed * 2.0) * 0.8 + cN(vec2(u, v) * 7.0) * 0.2);
      if (st == ${S.BLANK} && w > 1.7) {
        // ślepa ściana: płaty odpadłego tynku, pod nimi cegła w wiązaniu
        float peel = cN(vec2(u, v) * 0.55 + seed * 5.0) * 0.72 + cN(vec2(u, v) * 2.6 + seed) * 0.2 + cN(vec2(u, v) * 9.0) * 0.08;
        float bare = smoothstep(0.585, 0.60 + fwidth(u), peel);
        if (peel > 0.54) {
          float row = floor(v / 0.085), px = clamp(fwidth(u) * 14.0, 0.0, 1.0);
          vec2 bq = vec2(fract(u / 0.27 + mod(row, 2.0) * 0.5), fract(v / 0.085));
          float mortar = mix(max(step(bq.x, 0.05), step(bq.y, 0.14)), 0.18, px);
          vec3 brick = vec3(0.24, 0.085, 0.05) * (0.7 + 0.6 * mix(cH(vec2(floor(u / 0.27 + mod(row, 2.0) * 0.5), row)), 0.5, px));
          brick = mix(brick, vec3(0.26, 0.24, 0.20), mortar);
          c *= 1.0 - 0.35 * smoothstep(0.54, 0.585, peel) * (1.0 - far);
          c = mix(c, brick, bare);
        }
      }
      float yg = vCity.z;
      c *= 0.72 + 0.28 * smoothstep(0.0, 2.6, yg);
      float salt = smoothstep(0.56, 0.92, cN(vec2(vCity.w * 0.9, yg * 1.7)) * 0.7 + cN(vec2(vCity.w * 4.0, yg * 5.0)) * 0.3) * (1.0 - smoothstep(0.3, 1.9, yg));
      c = mix(c, c * 0.45 + vec3(0.32, 0.32, 0.30), salt * 0.6);
      // szkło i światła
      float h = cH(id + vec2(seed, seed * 1.7));
      vec3 glassC = mix(vec3(0.012, 0.022, 0.034), vec3(0.075, 0.11, 0.15), mix(cH(id * 1.31 + seed) * 0.6 + f.y * 0.4, 0.5, far));
      if (st == ${S.CURTAIN}) glassC = mix(glassC, wall * 0.75 + vec3(0.04, 0.07, 0.09), 0.55 + 0.3 * cN(id * 0.21 + seed));
      if (st == ${S.SHOP}) glassC = mix(glassC, vec3(0.1, 0.08, 0.05), 0.5);
      vec2 q = (f - vec2(0.5, cy)) / max(vec2(sx, sy), 0.01);
      float close = 1.0 - smoothstep(0.03, 0.1, max(fw.x, fw.y));
      vec3 inside = vec3(1.0);
      bool home = st == ${S.PANEL} || st == ${S.TENEMENT} || st == ${S.HOUSE} || st == ${S.GALLERY} || st == ${S.ROUND};
      if (home && close > 0.0) {
        // zasłony z fałdami, rolety i kwiaty na parapecie
        float t = cH(id * 3.7 + seed + 5.0), k = cH(id * 5.3 + seed + 1.0);
        vec3 cloth = mix(vec3(0.42, 0.4, 0.35), k < 0.4 ? vec3(0.34, 0.2, 0.12) : vec3(0.3, 0.34, 0.26), step(0.62, k));
        if (t < 0.56) glassC = mix(glassC, cloth * (0.78 + 0.22 * sin(q.x * 34.0 + k * 9.0)), smoothstep(0.0, 0.06, abs(q.x) - 0.3 - 0.45 * k) * 0.8 * close);
        else if (t < 0.76) glassC = mix(glassC, cloth * (0.8 + 0.2 * step(0.35, fract(q.y * 7.0))), step(0.9 - 1.5 * k, q.y) * 0.85 * close);
        if (t > 0.42 && t < 0.9) {
          vec2 leaf = (q - vec2(k * 1.2 - 0.6, -0.68)) * vec2(1.0, sy * fh / (sx * pw));
          float bush = step(length(leaf), 0.24 + 0.1 * cN(leaf * 13.0 + k * 40.0));
          glassC = mix(glassC, vec3(0.03, 0.075, 0.02) * (0.7 + 0.9 * cN(leaf * 22.0 + 7.0)), bush * close);
        }
      } else if (st == ${S.SHOP} && close > 0.0) {
        // wystawa w metrach od środka szyby; sklep zajmuje dwa okna, jego rodzaj daje los
        vec2 m = q * vec2(sx * pw, sy * fh);
        vec2 shop = vec2(floor(id.x / 2.0), seed * 1.3 + 2.0);
        float kind = cH(shop), hue = cH(shop + 7.7);
        vec3 view = shopDisplay(m, q.y, kind, hue, id, seed, uCityNight);
        glassC = mix(glassC, view, 0.85 * close);
        // wieczorem widać oświetloną wystawę, a nie jednolitą plamę światła
        inside = mix(vec3(1.0), view * 3.4 + 0.08, close);
      }
      float lit = step(1.0 - litP * mix(0.45, 1.25, uCityNight) * (0.55 + 0.9 * cH(vec2(id.y, seed))), h);
      // z daleka okna są mniejsze od piksela: świecą ich grupy, a nie cała ściana równą poświatą
      float tone = cH(id * 2.3 + seed);
      if (far > 0.0) {
        vec2 lv = log2(max(fw * 3.0, vec2(1.0)));
        vec2 k = exp2(floor(lv));
        float p = min(0.9, litP * mix(0.7, 1.9, uCityNight));
        vec2 dots = mix(cDots(g / k, seed, p), cDots(g / (k * 2.0), seed, p), max(fract(lv.x), fract(lv.y)));
        lit = mix(lit, dots.x * 0.75 / max(cover, 0.3), far);
        tone = mix(tone, dots.y, far);
      }
      vec3 lamp = h > 0.985 && far < 0.5 ? vec3(0.25, 0.45, 0.9) : mix(vec3(0.95, 0.45, 0.13), vec3(0.95, 0.72, 0.4), tone);
      if (st == ${S.DECK}) glassC = vec3(0.012);
      float gl = mix(glass, cover, far);
      vec3 frameC = st == ${S.CURTAIN} || st == ${S.DECK} ? c : mix(c, vec3(0.72, 0.7, 0.62), 0.7);
      c = mix(c, frameC, frame * (1.0 - far));
      c = mix(c, glassC, gl);
      if (home && cover > 0.0) {
        // parapet i jego cień
        float side = step(abs(f.x - 0.5), sx + 0.06) * (1.0 - far), low = cy - sy - f.y;
        c *= 1.0 + side * (0.24 * step(0.045, low) * step(low, 0.08) - 0.24 * step(0.08, low) * step(low, 0.125));
      }
      // szprosy
      float bar = (1.0 - smoothstep(0.012, 0.012 + fw.x, abs(f.x - 0.5))) * glass * (1.0 - far);
      if (st == ${S.INDUSTRIAL}) bar = max(1.0 - step(0.08, fract(f.x * 7.0)), 1.0 - step(0.08, fract(f.y * 7.0))) * glass * (1.0 - far);
      if (st != ${S.ROUND} && st != ${S.CURTAIN} && st != ${S.GALLERY} && st != ${S.DECK}) c = mix(c, frameC * 0.8, bar);
      if (st == ${S.GALLERY}) {
        float rail = step(f.y, 0.5) * step(0.36, f.y) * (1.0 - far);
        c = mix(c, wall * 1.05, rail * (0.4 + 0.6 * step(0.5, fract(u * 3.0))));
      }
      diffuseColor.rgb = c;
      cityGlow = lamp * inside * gl * lit * (0.1 + 0.95 * uCityNight) * (1.0 - bar);
    }
  }
`;

function makeMaterial(atlas: Atlas, mode: Mode, ready: { value: THREE.Vector4 }): THREE.MeshStandardMaterial {
  const m = applyAtmosphere(new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.88, metalness: 0 }));
  const base = m.onBeforeCompile;
  const baseKey = m.customProgramCacheKey.bind(m);
  m.onBeforeCompile = (shader, renderer) => {
    base.call(m, shader, renderer);
    Object.assign(shader.uniforms, uni, { uReady: ready, uAtlas: { value: atlas.texture } });
    const def = `#define CITY_MODE ${mode}\n`;
    shader.vertexShader = def + VERT_HEAD + shader.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n' + VERT_BODY);
    shader.fragmentShader = def + FRAG_HEAD + shader.fragmentShader
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + FRAG_COLOR)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += cityGlow;')
      // wieże przebijają mgłę: sylwetka miasta i punkty orientacyjne czytają się z obwodnicy
      .replace(FOG_LINE, `${FOG_LINE}\n  d *= mix(1.0, 0.05, smoothstep(24.0, 75.0, vCity.z));`);
  };
  m.customProgramCacheKey = () => `${baseKey()}|city${mode}`;
  return m;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Strumieniowanie
// ─────────────────────────────────────────────────────────────────────────────

interface ChunkMesh { cx: number; cz: number; mesh: THREE.Mesh | null; mat: THREE.Material; ready: { value: THREE.Vector4 } }

export interface CityRenderer {
  group: THREE.Group;
  update(playerX: number, playerZ: number): void;
  dispose(): void;
}

// ── światło witryn i latarni na chodniku ──

const SHOPFRONT = new Set<string>(['kamienica', 'secesja', 'mansarda', 'waska', 'naroznik', 'bramaPrzelotowa', 'pawilon', 'domTowarowy', 'pasaz', 'palacUrzedowy', 'rotunda', 'kino', 'kiosk', 'schodkowiec', 'okraglak', 'dworzec']);

export function makePoolMaterial(): THREE.MeshBasicMaterial {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const r = g.createRadialGradient(32, 32, 2, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(0.3, 'rgba(255,255,255,0.72)');
  r.addColorStop(0.6, 'rgba(255,255,255,0.26)');
  r.addColorStop(0.82, 'rgba(255,255,255,0.06)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  const map = new THREE.CanvasTexture(c);
  const mat = new THREE.MeshBasicMaterial({ map, color: 0xffb468, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 });
  // mgła ma gasić plamę, a nie dodawać do niej swój kolor
  mat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <fog_fragment>', 'vec3 lampLight = gl_FragColor.rgb;\n#include <fog_fragment>\n#ifdef USE_FOG\n  gl_FragColor.rgb = lampLight;\n  gl_FragColor.a *= 1.0 - fogFactor;\n#endif');
  };
  return mat;
}

/** Plamy światła przed parterami z witrynami jednego kwartału. */
function makePools(plan: BlockPlan, mat: THREE.Material): THREE.Mesh | null {
  const pos: number[] = [];
  const uv: number[] = [];
  for (const it of plan.items) {
    if (!SHOPFRONT.has(it.type)) continue;
    let minX = Infinity, maxX = -Infinity, front = -Infinity;
    for (const p of partsOf(it)) {
      if (p.k !== 'p' || p.y0 > 0.5 || p.o.lod === 0) continue;
      for (const [x, z] of p.pts) {
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        front = Math.max(front, z);
      }
    }
    const cos = Math.cos(it.yaw), sin = Math.sin(it.yaw);
    for (let x0 = minX; x0 < maxX - 2; x0 += 7) {
      const x1 = Math.min(maxX, x0 + 7);
      const corners: Array<[number, number, number, number]> = [[x0 - 0.8, front - 0.8, 0, 0], [x1 + 0.8, front - 0.8, 1, 0], [x1 + 0.8, front + 4.2, 1, 1], [x0 - 0.8, front + 4.2, 0, 1]];
      for (const i of [0, 2, 1, 0, 3, 2]) {
        const [lx, lz, u, v] = corners[i];
        pos.push(it.x + lx * cos + lz * sin, cityY(it.x + lx * cos + lz * sin, it.z - lx * sin + lz * cos) + 0.13, it.z - lx * sin + lz * cos);
        uv.push(u, v);
      }
    }
  }
  if (!pos.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeBoundingSphere();
  return new THREE.Mesh(g, mat);
}

const inCity = (bi: number, bj: number): boolean => bi >= CITY_CELLS.i0 && bi <= CITY_CELLS.i1 && bj >= CITY_CELLS.j0 && bj <= CITY_CELLS.j1;

export function buildCityArchitecture(): CityRenderer {
  const group = new THREE.Group();
  group.name = 'city-architecture';
  const streets = buildCityStreetsMesh();
  group.add(streets.group);
  const atlas = makeAtlas();
  const zero = { value: new THREE.Vector4() };
  const detailMat = makeMaterial(atlas, 1, zero);
  const farMat = makeMaterial(atlas, 3, zero);
  const chunks = new Map<string, ChunkMesh>();
  const details = new Map<string, { bi: number; bj: number; mesh: THREE.Mesh | null; pools: THREE.Mesh | null }>();
  const poolMat = makePoolMaterial();
  const tiles: THREE.Mesh[] = [];
  let todo: Array<[number, number]> | null = null;
  let farMesher: Mesher | null = null;
  let farTile = '';
  let farItems: CityItem[] = [];
  let lastX = Infinity;
  let lastZ = Infinity;
  let rush = false;

  const add = (mesher: Mesher, mat: THREE.Material, cast: boolean): THREE.Mesh | null => {
    const mesh = mesher.build(mat);
    if (!mesh) return null;
    mesh.castShadow = cast;
    group.add(mesh);
    return mesh;
  };
  const drop = (mesh: THREE.Mesh | null): void => {
    if (!mesh) return;
    group.remove(mesh);
    mesh.geometry.dispose();
  };

  /* Budowa brył idzie w porcjach (generatory): po jednym budynku, aż skończy się budżet klatki. */
  function* chunkJob(cx: number, cz: number): Generator<void, void> {
    const mesher = new Mesher(atlas);
    for (let k = 0; k < 4; k++) {
      const bi = cx * 2 + (k & 1), bj = cz * 2 + (k >> 1);
      if (!inCity(bi, bj)) continue;
      const plan = planBlock(bi, bj);
      yield;
      for (const it of plan.items) {
        mesher.begin(it, k);
        for (const p of partsOf(it)) if (p.o.lod !== 0) mesher.part(p);
        yield;
      }
    }
    const ready = { value: new THREE.Vector4() };
    const mat = makeMaterial(atlas, 2, ready);
    chunks.set(`${cx}:${cz}`, { cx, cz, mesh: add(mesher, mat, false), mat, ready });
  }

  function* detailJob(bi: number, bj: number): Generator<void, void> {
    const mesher = new Mesher(atlas);
    const plan: BlockPlan = planBlock(bi, bj);
    yield;
    for (const it of plan.items) {
      mesher.begin(it, 0);
      for (const p of partsOf(it)) mesher.part(p);
      yield;
    }
    const pools = makePools(plan, poolMat);
    if (pools) {
      pools.visible = poolMat.opacity > 0;
      group.add(pools);
    }
    details.set(`${bi}:${bj}`, { bi, bj, mesh: add(mesher, detailMat, true), pools });
  }

  /** zadania w toku: przerwane bliższym zadaniem wracają później w to samo miejsce */
  const jobs = new Map<string, Generator<void, void>>();
  const step = (key: string, make: () => Generator<void, void>, until: number): boolean => {
    let job = jobs.get(key);
    if (!job) jobs.set(key, (job = make()));
    for (;;) {
      if (job.next().done) {
        jobs.delete(key);
        return true;
      }
      if (performance.now() >= until) return false;
    }
  };

  const blockDist = (bi: number, bj: number, x: number, z: number): number =>
    Math.hypot(Math.max(bi * BLOCK - x, 0, x - (bi + 1) * BLOCK), Math.max(bj * BLOCK - z, 0, z - (bj + 1) * BLOCK));

  /** Sylwetka: budowana porcjami, po kilka milisekund na klatkę. */
  const buildFar = (px: number, pz: number, until: number): void => {
    if (!todo) {
      todo = [];
      for (let bi = CITY_CELLS.i0; bi <= CITY_CELLS.i1; bi++) {
        for (let bj = CITY_CELLS.j0; bj <= CITY_CELLS.j1; bj++) todo.push([bi, bj]);
      }
      // kafel po kaflu, od najbliższego (kolejka zdejmowana od końca)
      const key = ([bi, bj]: [number, number]): number => {
        const tx = Math.floor(bi / TILE), tz = Math.floor(bj / TILE);
        return Math.hypot((tx + 0.5) * TILE * BLOCK - px, (tz + 0.5) * TILE * BLOCK - pz) * 1000 + tx * 7 + tz * 0.11;
      };
      todo.sort((a, b) => key(b) - key(a));
    }
    if (!todo.length && !farMesher && !farItems.length) return;
    do {
      const next = todo[todo.length - 1];
      const tile = next ? `${Math.floor(next[0] / TILE)}:${Math.floor(next[1] / TILE)}` : '';
      if (farMesher && !farItems.length && tile !== farTile) {
        const mesh = add(farMesher, farMat, false);
        if (mesh) {
          mesh.receiveShadow = false;
          tiles.push(mesh);
        }
        farMesher = null;
      }
      if (!farItems.length) {
        if (!next) break;
        todo.pop();
        farTile = tile;
        farMesher ??= new Mesher(atlas);
        farItems = planBlock(next[0], next[1]).items.slice();
        continue;
      }
      {
        const it = farItems.pop()!;
        farMesher!.begin(it, 0);
        if (it.top >= 13) {
          for (const p of partsOf(it)) {
            if (p.o.lod === 0 || p.k === 't') continue;
            // drobnica na dachach nie buduje sylwetki
            if (p.k === 'p' && p.y1 - p.y0 < 1.5 && it.type !== 'budowa') continue;
            if (p.k === 'b' && p.t < 0.6 && Math.abs(p.a[1] - p.b[1]) < 14) continue;
            farMesher!.part(p, true);
          }
        } else {
          // niska zabudowa: jedna bryła o obrysie największej części
          let best: Extract<Part, { k: 'p' }> | null = null, size = 60;
          for (const p of partsOf(it)) {
            if (p.k !== 'p' || p.o.lod === 0) continue;
            const a = Math.hypot(p.pts[1][0] - p.pts[0][0], p.pts[1][1] - p.pts[0][1]) * Math.hypot(p.pts[2][0] - p.pts[1][0], p.pts[2][1] - p.pts[1][1]);
            if (a > size) { size = a; best = p; }
          }
          if (best) farMesher!.part({ ...best, y0: 0, y1: it.top, o: { cap: best.o.cap } }, true);
        }
      }
    } while (performance.now() < until);
  };

  const update = (playerX: number, playerZ: number): void => {
    uni.uCityEye.value.set(playerX, playerZ);
    const glow = Math.max(0, uni.uCityNight.value - 0.35) * 0.5;
    if (glow !== poolMat.opacity) {
      poolMat.opacity = glow;
      for (const d of details.values()) if (d.pools) d.pools.visible = glow > 0;
    }
    const pcx = Math.floor(playerX / CHUNK), pcz = Math.floor(playerZ / CHUNK);
    const jumped = Math.abs(playerX - lastX) > 250 || Math.abs(playerZ - lastZ) > 250;
    lastX = playerX;
    lastZ = playerZ;

    for (const [key, c] of chunks) {
      if (Math.max(Math.abs(c.cx - pcx), Math.abs(c.cz - pcz)) <= RADIUS) continue;
      drop(c.mesh);
      c.mat.dispose();
      chunks.delete(key);
    }
    // po teleporcie od razu 3 × 3, potem po kawałku w budżecie klatki
    rush = jumped || (rush && arrival.on);
    /** pilna część (3 × 3 i detale pod nogami) nie zmieściła się w tej klatce */
    let late = false;
    const hurry = (key: string, make: () => Generator<void, void>): void => {
      if (late || !step(key, make, arrival.on ? arrival.end : Infinity)) late = true;
    };
    const until = sliceEnd(BUDGET);
    let holeReady = true;
    let wanted: [number, number] | null = null;
    for (let ring = 0; ring <= RADIUS; ring++) {
      for (let dx = -ring; dx <= ring; dx++) {
        for (let dz = -ring; dz <= ring; dz++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== ring) continue;
          const cx = pcx + dx, cz = pcz + dz;
          if (chunks.has(`${cx}:${cz}`) || !(inCity(cx * 2, cz * 2) || inCity(cx * 2 + 1, cz * 2 + 1))) continue;
          if (rush && ring <= 1) {
            hurry(`c${cx}:${cz}`, () => chunkJob(cx, cz));
            if (late) holeReady = false;
          } else {
            holeReady = false;
            wanted ??= [cx, cz];
          }
        }
      }
    }
    // sylwetka znika dopiero, gdy całe okno ma swoje bryły
    const x0 = (pcx - RADIUS) * CHUNK, z0 = (pcz - RADIUS) * CHUNK, span = (RADIUS * 2 + 1) * CHUNK;
    if (holeReady) uni.uCityHole.value.set(x0, x0 + span, z0, z0 + span);
    else {
      const n = (pcx - 1) * CHUNK, m = (pcz - 1) * CHUNK;
      uni.uCityHole.value.set(n, n + 3 * CHUNK, m, m + 3 * CHUNK);
    }

    const radius = uni.uCityR.value;
    for (const [key, d] of details) {
      if (blockDist(d.bi, d.bj, playerX, playerZ) <= radius + 90) continue;
      drop(d.mesh);
      drop(d.pools);
      details.delete(key);
    }
    const bi0 = Math.floor((playerX - radius) / BLOCK), bi1 = Math.floor((playerX + radius) / BLOCK);
    const bj0 = Math.floor((playerZ - radius) / BLOCK), bj1 = Math.floor((playerZ + radius) / BLOCK);
    let bestI = 0, bestJ = 0, best = Infinity;
    for (let bi = bi0; bi <= bi1; bi++) {
      for (let bj = bj0; bj <= bj1; bj++) {
        const d = blockDist(bi, bj, playerX, playerZ);
        if (d >= radius || details.has(`${bi}:${bj}`) || !inCity(bi, bj)) continue;
        if (rush && d < radius * 0.6) hurry(`d${bi}:${bj}`, () => detailJob(bi, bj));
        else if (d < best) {
          best = d;
          bestI = bi;
          bestJ = bj;
        }
      }
    }
    // kolejność: szczegóły pod nogami, brakujące chunki, dalsze szczegóły, na końcu sylwetka
    const near = best < 140;
    if (late) arrival.pending = true;
    else if (near) step(`d${bestI}:${bestJ}`, () => detailJob(bestI, bestJ), until);
    else if (wanted) {
      const [cx, cz] = wanted;
      step(`c${cx}:${cz}`, () => chunkJob(cx, cz), until);
    } else if (best < Infinity) step(`d${bestI}:${bestJ}`, () => detailJob(bestI, bestJ), until);
    else buildFar(playerX, playerZ, until);
    if (!late) rush = false;
    // porzucone zadania nie mogą zalegać w pamięci
    if (jumped || jobs.size > 8) for (const key of [...jobs.keys()].slice(0, -4)) jobs.delete(key);
    for (const c of chunks.values()) {
      const r = c.ready.value;
      for (let k = 0; k < 4; k++) r.setComponent(k, details.has(`${c.cx * 2 + (k & 1)}:${c.cz * 2 + (k >> 1)}`) ? 1 : 0);
    }
  };

  const dispose = (): void => {
    for (const c of chunks.values()) {
      drop(c.mesh);
      c.mat.dispose();
    }
    chunks.clear();
    for (const d of details.values()) {
      drop(d.mesh);
      drop(d.pools);
    }
    poolMat.map?.dispose();
    poolMat.dispose();
    details.clear();
    jobs.clear();
    for (const t of tiles) drop(t);
    tiles.length = 0;
    detailMat.dispose();
    farMat.dispose();
    atlas.texture.dispose();
    streets.dispose();
  };

  return { group, update, dispose };
}
