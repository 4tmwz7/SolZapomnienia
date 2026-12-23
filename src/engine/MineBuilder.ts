/**
 * MineBuilder.ts — Kopalnia Soli S-47: 16 komór i ponad 26 km chodników na planie 5,6 × 5,6 km.
 *
 * Jak to działa:
 *   • Plan. Komory i chodniki to prostokąty. Ściany są brzegiem ich SUMY: z każdej krawędzi
 *     prostokąta wycinamy odcinki, za którymi leży inny prostokąt. Skrzyżowania i wejścia do komór
 *     otwierają się więc same, a ściana i jej kolider pochodzą z tego samego odcinka.
 *   • Geometria. Wszystko, co się powtarza, trafia do `InstancedMesh`ów pociętych na sektory
 *     240 × 240 m; `update` chowa sektory i komory, których i tak nie widać we mgle.
 *   • Światło. Stała pula 8 `PointLight`ów wędruje po ~700 punktach świetlnych. Najdalsze z ósemki
 *     są wygaszone do zera, więc przełożenia światła nie widać.
 *   • Kolizje. Grupa ma `userData.live`, żeby `addSceneShapes` nie mieliło setek tysięcy brył;
 *     komplet AABB jest w `colliders`.
 */

import * as THREE from 'three';
import type { InteriorDef } from '../types/game';
import type { InteriorCollider, InteriorSceneHandle } from './InteriorBuilder';
import {
  MINE_1962_NAMES,
  MINE_BOUNDS,
  MINE_CHAMBERS,
  MINE_RAIL_EDGES,
  MINE_RAIL_NODES,
  MINE_TUNNELS,
  type MineChamber,
  type RailNode,
} from '../data/mineData';

/** Uchwyt kopalni: `update` przyjmuje pozycję gracza (bez niej widać wszystko, a światła stoją przy wejściu). */
export interface GiantMineHandle extends InteriorSceneHandle {
  update: (t: number, playerX?: number, playerZ?: number) => void;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Stałe
// ─────────────────────────────────────────────────────────────────────────────

const SECTOR = 240;
/** Przy mgle 0,011 dalej niż 250 m zostaje mniej niż 0,1% koloru. */
const VIEW = 250;
const MODULE = 10;
const LAMP_STEP = 40;
const POOL = 8;
/** O tyle kolider wystaje ze ściany do środka: mieści stemple, występy skał i kryształy. */
const WALL_INSET = 0.45;
const WALL_THICK = 1;
const RAIL_TOP = 0.16;
const GAUGE = 0.45;
const TURN_R = 1.9;
const SODIUM = 0xffbe76;

// ─────────────────────────────────────────────────────────────────────────────
//  Pomocnicze
// ─────────────────────────────────────────────────────────────────────────────

type Rng = () => number;

function makeRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function smooth(a: number, b: number, v: number): number {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

function mat4(x: number, y: number, z: number, ry = 0, sx = 1, sy = 1, sz = 1, rx = 0, rz = 0): THREE.Matrix4 {
  return new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')),
    new THREE.Vector3(sx, sy, sz),
  );
}

type Span = [number, number];

function subtract(spans: Span[], a: number, b: number): Span[] {
  const out: Span[] = [];
  for (const [p, q] of spans) {
    if (b <= p || a >= q) {
      out.push([p, q]);
      continue;
    }
    if (a > p) out.push([p, a]);
    if (b < q) out.push([b, q]);
  }
  return out.filter(([p, q]) => q - p > 1e-4);
}

/** Skleja geometrie (pozycja, normalna, uv) w jedną. */
function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let nv = 0;
  let ni = 0;
  for (const g of parts) {
    nv += g.attributes.position.count;
    ni += g.index ? g.index.count : g.attributes.position.count;
  }
  const pos = new Float32Array(nv * 3);
  const nor = new Float32Array(nv * 3);
  const uv = new Float32Array(nv * 2);
  const idx = new Uint32Array(ni);
  let v = 0;
  let i = 0;
  for (const g of parts) {
    pos.set(g.attributes.position.array as Float32Array, v * 3);
    nor.set(g.attributes.normal.array as Float32Array, v * 3);
    uv.set(g.attributes.uv.array as Float32Array, v * 2);
    const n = g.attributes.position.count;
    if (g.index) for (let k = 0; k < g.index.count; k++) idx[i++] = v + g.index.getX(k);
    else for (let k = 0; k < n; k++) idx[i++] = v + k;
    v += n;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  return out;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Tekstury
// ─────────────────────────────────────────────────────────────────────────────

function canvas(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext('2d');
  if (!ctx) throw new Error('MineBuilder: brak kontekstu 2D');
  draw(ctx);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

const TEX = 512;

/** Kafelkowalny szum wartości 0..1; `cx`, `cy` to liczba oczek kratki na kafel. */
function field(rnd: Rng, cx: number, cy: number): (x: number, y: number) => number {
  const g = new Float32Array(cx * cy);
  for (let i = 0; i < g.length; i++) g[i] = rnd();
  return (x, y) => {
    const fx = (x / TEX) * cx;
    const fy = (y / TEX) * cy;
    const ix = Math.floor(fx);
    const iy = Math.floor(fy);
    const u = smooth(0, 1, fx - ix);
    const v = smooth(0, 1, fy - iy);
    const at = (a: number, b: number): number => g[(((b % cy) + cy) % cy) * cx + (((a % cx) + cx) % cx)];
    const top = at(ix, iy) * (1 - u) + at(ix + 1, iy) * u;
    const bot = at(ix, iy + 1) * (1 - u) + at(ix + 1, iy + 1) * u;
    return top * (1 - v) + bot * v;
  };
}

type Rgb = [number, number, number];

function surface(paint: (x: number, y: number) => Rgb): THREE.CanvasTexture {
  const tex = canvas(TEX, TEX, (ctx) => {
    const img = ctx.createImageData(TEX, TEX);
    for (let y = 0; y < TEX; y++) {
      for (let x = 0; x < TEX; x++) {
        const c = paint(x, y);
        const i = (y * TEX + x) * 4;
        img.data[i] = c[0];
        img.data[i + 1] = c[1];
        img.data[i + 2] = c[2];
        img.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  });
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function mix(a: Rgb, b: Rgb, t: number): Rgb {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function scaleRgb(a: Rgb, k: number): Rgb {
  return [a[0] * k, a[1] * k, a[2] * k];
}

/** Ściana solna: szare i rdzawe warstwy, białe żyły halitu, ciemne szczeliny. */
function rockTexture(rnd: Rng): THREE.CanvasTexture {
  const big = field(rnd, 4, 4);
  const mid = field(rnd, 14, 18);
  const fine = field(rnd, 170, 170);
  const vein = field(rnd, 7, 11);
  return surface((x, y) => {
    const b = big(x, y);
    const m = mid(x, y);
    const f = fine(x, y);
    const layer = Math.sin(((y / TEX) * 4 + b * 0.9) * Math.PI * 2) * 0.5 + 0.5;
    let c = mix([160, 157, 150], [218, 212, 199], layer * 0.55 + m * 0.45);
    c = mix(c, [168, 128, 98], smooth(0.62, 0.9, b) * 0.45);
    const v = 1 - Math.min(1, Math.abs(vein(x, y) - 0.5) * 11);
    c = mix(c, [244, 241, 232], v * v * 0.6);
    c = mix(c, [96, 88, 78], (1 - Math.min(1, Math.abs(m - 0.42) * 30)) * 0.26);
    return scaleRgb(c, 0.72 + f * 0.42);
  });
}

function speckTexture(rnd: Rng, a: Rgb, b: Rgb, cells: number, grit: number): THREE.CanvasTexture {
  const big = field(rnd, cells, cells);
  const mid = field(rnd, cells * 5, cells * 5);
  const fine = field(rnd, 240, 240);
  return surface((x, y) => scaleRgb(mix(a, b, big(x, y) * 0.6 + mid(x, y) * 0.4), 1 - grit / 2 + fine(x, y) * grit));
}

/** Drewno: słoje biegną wzdłuż V albo (`flat`) wzdłuż U. */
function woodTexture(rnd: Rng, flat: boolean): THREE.CanvasTexture {
  const board = field(rnd, 8, 1);
  const grain = field(rnd, 70, 3);
  const wave = field(rnd, 18, 5);
  return surface((px, py) => {
    const [x, y] = flat ? [py, px] : [px, py];
    const c = mix([84, 62, 42], [150, 118, 80], board(x, y) * 0.35 + grain(x, y) * 0.4 + wave(x, y) * 0.25);
    return scaleRgb(c, x % 64 < 2 ? 0.45 : 1);
  });
}

function tileTexture(): THREE.CanvasTexture {
  const rnd = makeRng(88);
  const dirt = field(rnd, 5, 5);
  return surface((x, y) => {
    const g = x % 64 < 3 || y % 64 < 3;
    return scaleRgb(g ? [120, 116, 104] : [214, 213, 200], 0.78 + dirt(x, y) * 0.24);
  });
}

// ─────────────────────────────────────────────────────────────────────────────
//  Materiały
// ─────────────────────────────────────────────────────────────────────────────

/** UV w metrach liczone z pozycji w świecie: ten sam kafel na instancjach o dowolnej skali. */
function metric(mat: THREE.MeshStandardMaterial, tile: number, bump: number): THREE.MeshStandardMaterial {
  mat.bumpMap = mat.map;
  mat.bumpScale = bump;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.mineTile = { value: 1 / tile };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float mineTile;')
      .replace(
        '#include <uv_vertex>',
        /* glsl */ `#include <uv_vertex>
	{
		vec4 mineP = vec4( position, 1.0 );
		vec3 mineN = normal;
		#ifdef USE_INSTANCING
			mineP = instanceMatrix * mineP;
			mineN = mat3( instanceMatrix ) * mineN;
		#endif
		mineP = modelMatrix * mineP;
		mineN = abs( mat3( modelMatrix ) * mineN );
		vec2 mineUv = mineN.y > max( mineN.x, mineN.z ) ? mineP.xz : ( mineN.x > mineN.z ? mineP.zy : mineP.xy );
		mineUv *= mineTile;
		#ifdef USE_MAP
			vMapUv = mineUv;
		#endif
		#ifdef USE_BUMPMAP
			vBumpMapUv = mineUv;
		#endif
	}`,
      );
  };
  mat.customProgramCacheKey = () => 'mine-metric';
  return mat;
}

function glow(color: number, opacity = 1): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, depthWrite: opacity >= 1 });
  m.toneMapped = false;
  return m;
}

function makeMaterials() {
  const rnd = makeRng(4704);
  const std = (color: number, roughness: number, metalness = 0, extra: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
  const concrete = speckTexture(rnd, [112, 109, 101], [150, 146, 136], 4, 0.3);
  const metalTex = speckTexture(rnd, [150, 150, 150], [230, 230, 230], 5, 0.22);
  const metal = (color: number, roughness: number, metalness: number): THREE.MeshStandardMaterial =>
    metric(std(color, roughness, metalness, { map: metalTex }), 1.6, 0.6);
  return {
    rock: metric(std(0xffffff, 0.86, 0, { map: rockTexture(rnd), flatShading: true }), 5.5, 3),
    floor: metric(std(0xffffff, 0.95, 0, { map: speckTexture(rnd, [104, 98, 88], [172, 166, 154], 4, 0.62) }), 3.6, 2.5),
    wood: metric(std(0xffffff, 0.88, 0, { map: woodTexture(rnd, false) }), 1.6, 1.4),
    woodH: metric(std(0xffffff, 0.88, 0, { map: woodTexture(rnd, true) }), 1.6, 1.4),
    concrete: metric(std(0xffffff, 0.95, 0, { map: concrete }), 3, 1.6),
    tile: metric(std(0xffffff, 0.38, 0, { map: tileTexture() }), 1.2, 0.8),
    rail: metal(0x8a6f5c, 0.45, 0.6),
    iron: metal(0x34373b, 0.6, 0.55),
    steel: metal(0x7d878b, 0.5, 0.55),
    rust: metal(0x8d5030, 0.88, 0.2),
    green: metal(0x54705a, 0.6, 0.2),
    blue: metal(0x3f6277, 0.6, 0.2),
    red: metal(0x96301f, 0.6, 0.15),
    yellow: metal(0xd09a24, 0.6, 0.1),
    white: metal(0xdedace, 0.55, 0.05),
    brass: std(0xc09a45, 0.3, 0.85),
    black: std(0x0c0b0a, 0.9),
    paper: std(0xd8caa6, 0.95),
    cloth: std(0x6d6a58, 0.98),
    linen: std(0xc9c4b2, 0.98),
    blood: std(0x2a0a06, 0.7, 0, { polygonOffset: true, polygonOffsetFactor: -2 }),
    crystal: std(0xdfe9e4, 0.16, 0.05, { flatShading: true, emissive: 0x3f5f5a, emissiveIntensity: 0.32 }),
    glass: std(0xa8c4c2, 0.12, 0.1, { transparent: true, opacity: 0.28, depthWrite: false }),
    brine: std(0x2f6f63, 0.06, 0.25, { emissive: 0x0d3a33, emissiveIntensity: 0.55 }),
    void: new THREE.MeshBasicMaterial({ color: 0x020202 }),
    bulb: glow(0xffd08a),
    bulbCold: glow(0xdff2ff),
    bulbRed: glow(0xff4a30),
    bulbGreen: glow(0x7dffa0),
    ember: glow(0xff7a2c),
    door: glow(0xffd9a0),
  };
}

type Mats = ReturnType<typeof makeMaterials>;

// ─────────────────────────────────────────────────────────────────────────────
//  Tablice
// ─────────────────────────────────────────────────────────────────────────────

interface SignStyle {
  bg?: string;
  fg?: string;
  border?: string;
  /** Własne świecenie: tablicę da się przeczytać poza kręgiem lampy. */
  glow?: number;
}

class Signs {
  private readonly cache = new Map<string, THREE.MeshStandardMaterial>();

  of(lines: string[], aspect: number, style: SignStyle = {}): THREE.MeshStandardMaterial {
    const key = `${lines.join('|')}:${aspect.toFixed(2)}:${style.bg ?? ''}`;
    const hit = this.cache.get(key);
    if (hit) return hit;
    const w = 512;
    const h = Math.max(48, Math.round(w / aspect));
    const tex = canvas(w, h, (ctx) => {
      ctx.fillStyle = style.bg ?? '#1d2b26';
      ctx.fillRect(0, 0, w, h);
      const r = makeRng(key.length * 31 + h);
      for (let i = 0; i < 90; i++) {
        ctx.fillStyle = `rgba(${r() > 0.5 ? '255,245,220' : '0,0,0'},${0.02 + r() * 0.05})`;
        ctx.fillRect(r() * w, r() * h, 3 + r() * 40, 1 + r() * 4);
      }
      ctx.strokeStyle = style.border ?? '#b8903d';
      ctx.lineWidth = 6;
      ctx.strokeRect(7, 7, w - 14, h - 14);
      ctx.fillStyle = style.fg ?? '#f2dfae';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const row = (h - 26) / lines.length;
      lines.forEach((line, i) => {
        let size = row * (i === 0 ? 0.72 : 0.58);
        const font = (): string => `700 ${size}px "Arial Narrow", Arial, sans-serif`;
        ctx.font = font();
        const wide = ctx.measureText(line).width;
        if (wide > w - 44) {
          size *= (w - 44) / wide;
          ctx.font = font();
        }
        ctx.fillText(line, w / 2, 13 + row * (i + 0.54));
      });
    });
    return this.lit(key, tex, style.glow ?? 0.4);
  }

  lit(key: string, tex: THREE.Texture, power: number): THREE.MeshStandardMaterial {
    const m = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: power });
    this.cache.set(key, m);
    return m;
  }
}

/** Plan całej kopalni rysowany wprost z danych. `secret` dokłada komorę, której nie ma w urzędzie. */
function planTexture(secret: boolean): THREE.CanvasTexture {
  return canvas(512, 512, (ctx) => {
    const px = (x: number): number => 256 + (x / 5600) * 470;
    const py = (z: number): number => 484 + (z / 5600) * 456;
    ctx.fillStyle = secret ? '#cdbb90' : '#10211d';
    ctx.fillRect(0, 0, 512, 512);
    const ink = secret ? '#3a2a18' : '#76c9a4';
    ctx.strokeStyle = ink;
    ctx.lineWidth = secret ? 3 : 4;
    for (const t of MINE_TUNNELS) {
      ctx.beginPath();
      ctx.moveTo(px(t.x0), py(t.z0));
      ctx.lineTo(px(t.x1), py(t.z1));
      ctx.stroke();
    }
    ctx.textAlign = 'center';
    ctx.font = '700 11px Arial, sans-serif';
    for (const c of MINE_CHAMBERS) {
      const erased = !secret && c.kind === 'old_workings';
      ctx.fillStyle = erased ? '#10211d' : secret ? '#6d3a20' : '#ffc25e';
      ctx.fillRect(px(c.x) - 8, py(c.z) - 8, 16, 16);
      if (erased) continue;
      ctx.fillStyle = ink;
      const text = c.label.split(/ — | S-47/)[0];
      const half = ctx.measureText(text).width / 2;
      ctx.fillText(text, Math.max(half + 6, Math.min(506 - half, px(c.x))), py(c.z) + 20);
    }
    if (secret) {
      ctx.strokeStyle = '#a02a1c';
      ctx.lineWidth = 3;
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      ctx.arc(px(-1250), py(-5000), 20, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#a02a1c';
      ctx.fillText('?  Szyb Siódmy', px(-1250), py(-5000) + 34);
    }
  });
}

// ─────────────────────────────────────────────────────────────────────────────
//  Plan: prostokąty, ściany, przęsła
// ─────────────────────────────────────────────────────────────────────────────

interface Rect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  h: number;
  chamber: MineChamber | null;
  /** Oś chodnika; dla komory bez znaczenia. */
  alongX: boolean;
}

interface WallRun {
  /** Ściana biegnie wzdłuż X (stałe z = `at`) albo wzdłuż Z. */
  alongX: boolean;
  at: number;
  from: number;
  to: number;
  /** Zwrot do środka wyrobiska na osi prostopadłej. */
  inward: 1 | -1;
  y0: number;
  y1: number;
}

function layoutRects(): Rect[] {
  const rects: Rect[] = MINE_CHAMBERS.map((c) => ({
    minX: c.x - c.w / 2, maxX: c.x + c.w / 2, minZ: c.z - c.d / 2, maxZ: c.z + c.d / 2, h: c.height, chamber: c, alongX: true,
  }));
  for (const t of MINE_TUNNELS) {
    const alongX = t.z0 === t.z1;
    // koniec w osi innego chodnika dociągamy do jego przeciwległej ściany, żeby narożnik był pełny
    const reach = (x: number, z: number): number => {
      let ext = 0;
      for (const o of MINE_TUNNELS) {
        if (o === t || (o.z0 === o.z1) === alongX) continue;
        const on = alongX
          ? o.x0 === x && z >= Math.min(o.z0, o.z1) && z <= Math.max(o.z0, o.z1)
          : o.z0 === z && x >= Math.min(o.x0, o.x1) && x <= Math.max(o.x0, o.x1);
        if (on) ext = Math.max(ext, o.width / 2);
      }
      return ext;
    };
    const flip = alongX ? t.x0 > t.x1 : t.z0 > t.z1;
    const [ax, az, bx, bz] = flip ? [t.x1, t.z1, t.x0, t.z0] : [t.x0, t.z0, t.x1, t.z1];
    const ea = reach(ax, az);
    const eb = reach(bx, bz);
    const hw = t.width / 2;
    rects.push(
      alongX
        ? { minX: ax - ea, maxX: bx + eb, minZ: az - hw, maxZ: az + hw, h: t.height, chamber: null, alongX }
        : { minX: ax - hw, maxX: ax + hw, minZ: az - ea, maxZ: bz + eb, h: t.height, chamber: null, alongX },
    );
  }
  return rects;
}

function layoutWalls(rects: Rect[]): WallRun[] {
  const runs: WallRun[] = [];
  const eps = 0.01;
  rects.forEach((r, ri) => {
    const sides: Array<{ alongX: boolean; at: number; a: number; b: number; inward: 1 | -1 }> = [
      { alongX: true, at: r.minZ, a: r.minX, b: r.maxX, inward: 1 },
      { alongX: true, at: r.maxZ, a: r.minX, b: r.maxX, inward: -1 },
      { alongX: false, at: r.minX, a: r.minZ, b: r.maxZ, inward: 1 },
      { alongX: false, at: r.maxX, a: r.minZ, b: r.maxZ, inward: -1 },
    ];
    for (const s of sides) {
      let open: Span[] = [[s.a, s.b]];
      const beyond = s.at - s.inward * eps;
      rects.forEach((q, qi) => {
        if (qi === ri) return;
        const [lo, hi, a, b] = s.alongX ? [q.minZ, q.maxZ, q.minX, q.maxX] : [q.minX, q.maxX, q.minZ, q.maxZ];
        const covers = beyond > lo && beyond < hi;
        // dwie krawędzie w tej samej linii (narożnik): ścianę stawia prostokąt o niższym numerze
        const twin = qi < ri && Math.abs((s.inward === 1 ? lo : hi) - s.at) < 1e-6;
        if (!covers && !twin) return;
        open = subtract(open, a, b);
        const from = Math.max(a, s.a);
        const to = Math.min(b, s.b);
        // nadproże: wyższa komora nad niższym chodnikiem
        if (covers && to - from > 0.01 && r.h - q.h > 0.05) {
          runs.push({ alongX: s.alongX, at: s.at, from, to, inward: s.inward, y0: q.h, y1: r.h });
        }
      });
      for (const [from, to] of open) runs.push({ alongX: s.alongX, at: s.at, from, to, inward: s.inward, y0: 0, y1: r.h });
    }
  });
  return runs;
}

/** Odcinki osi chodnika wolne od komór i chodników poprzecznych (z marginesem `pad`). */
function clearSpans(r: Rect, rects: Rect[], pad: number, onlyOwned: boolean): Span[] {
  let spans: Span[] = [r.alongX ? [r.minX, r.maxX] : [r.minZ, r.maxZ]];
  for (const q of rects) {
    if (q === r || (!q.chamber && q.alongX === r.alongX)) continue;
    // przy podłodze i stropie skrzyżowanie należy do chodnika poziomego
    if (onlyOwned && !q.chamber && r.alongX) continue;
    const crosses = r.alongX ? q.minZ < r.maxZ && q.maxZ > r.minZ : q.minX < r.maxX && q.maxX > r.minX;
    if (!crosses) continue;
    spans = r.alongX ? subtract(spans, q.minX - pad, q.maxX + pad) : subtract(spans, q.minZ - pad, q.maxZ + pad);
  }
  return spans;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Geometrie modułów
// ─────────────────────────────────────────────────────────────────────────────

/** Płat skały 1 × 1 wypukły ku +Z; na brzegach płaski, więc moduły stykają się bez szczelin. */
function rockPanel(seed: number, nx: number, ny: number): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(1, 1, nx, ny);
  g.translate(0, 0.5, 0);
  const rnd = makeRng(seed);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    if (Math.abs(x) > 0.499 || y < 0.001 || y > 0.999) continue;
    p.setZ(i, 0.06 + rnd() * 0.26);
    p.setX(i, x + ((rnd() - 0.5) * 0.45) / nx);
    p.setY(i, y + ((rnd() - 0.5) * 0.45) / ny);
  }
  // normalne zostają płaskie (0, 0, 1): światło liczy `flatShading`, a z normalnej korzysta tylko
  // wybór osi UV w `metric` — przechylona rozciągałaby kafel
  return g;
}

/** Słup halitu: sześciokątny graniastosłup z zaostrzonym czubem, podstawa w y = 0, wysokość 1. */
function crystalGeometry(): THREE.BufferGeometry {
  const body = new THREE.CylinderGeometry(0.82, 1, 0.74, 6, 1, true).translate(0, 0.37, 0);
  const tip = new THREE.ConeGeometry(0.82, 0.26, 6, 1, true).translate(0, 0.87, 0);
  return merge([body, tip]);
}

function lampGeometry(): THREE.BufferGeometry {
  return merge([
    new THREE.CylinderGeometry(0.1, 0.34, 0.2, 14, 1, true).translate(0, 0.02, 0),
    new THREE.CylinderGeometry(0.1, 0.1, 0.14, 10).translate(0, 0.17, 0),
    new THREE.CylinderGeometry(0.014, 0.014, 0.5, 5).translate(0, 0.48, 0),
  ]);
}

function crateGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [new THREE.BoxGeometry(1.1, 0.62, 0.66).translate(0, 0.33, 0)];
  for (const y of [0.1, 0.56]) parts.push(new THREE.BoxGeometry(1.16, 0.09, 0.72).translate(0, y, 0));
  return merge(parts);
}

function barrelGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [new THREE.CylinderGeometry(0.3, 0.3, 0.9, 16).translate(0, 0.45, 0)];
  for (const y of [0.04, 0.32, 0.6, 0.87]) parts.push(new THREE.CylinderGeometry(0.325, 0.325, 0.045, 16).translate(0, y, 0));
  return merge(parts);
}

function moduleSet(m: Mats) {
  const bar = (r: number): THREE.BufferGeometry => new THREE.CylinderGeometry(r, r, 1, 8, 1, true).rotateZ(Math.PI / 2);
  return {
    wall: { geo: rockPanel(11, 9, 5), mat: m.rock },
    ceil: { geo: rockPanel(23, 7, 7), mat: m.rock },
    floor: { geo: new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), mat: m.floor },
    post: { geo: new THREE.CylinderGeometry(0.14, 0.16, 1, 9).translate(0, 0.5, 0), mat: m.wood },
    beam: { geo: new THREE.BoxGeometry(1, 0.3, 0.28), mat: m.woodH },
    brace: { geo: new THREE.BoxGeometry(1.15, 0.15, 0.14), mat: m.woodH },
    rail: { geo: merge([new THREE.BoxGeometry(1, 0.035, 0.07).translate(0, 0.142, 0), new THREE.BoxGeometry(1, 0.075, 0.025).translate(0, 0.09, 0), new THREE.BoxGeometry(1, 0.02, 0.11).translate(0, 0.055, 0)]), mat: m.rail },
    sleeper: { geo: new THREE.BoxGeometry(0.2, 0.07, 1.5).translate(0, 0.02, 0), mat: m.woodH },
    plate: { geo: new THREE.CylinderGeometry(TURN_R, TURN_R, 0.06, 28).translate(0, 0.03, 0), mat: m.iron },
    lamp: { geo: lampGeometry(), mat: m.green },
    bulb: { geo: new THREE.SphereGeometry(0.12, 10, 7), mat: m.bulb },
    crystal: { geo: crystalGeometry(), mat: m.crystal },
    cable: { geo: bar(0.03), mat: m.black },
    pipe: { geo: bar(0.1), mat: m.rust },
    crate: { geo: crateGeometry(), mat: m.woodH },
    barrel: { geo: barrelGeometry(), mat: m.blue },
  } satisfies Record<string, { geo: THREE.BufferGeometry; mat: THREE.Material }>;
}

type ModuleKind = keyof ReturnType<typeof moduleSet>;

interface Zone {
  group: THREE.Group;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/** Zbiera macierze modułów w sektorach i zamienia je na `InstancedMesh`e. */
class Sectors {
  private readonly cells = new Map<string, { ox: number; oz: number; lists: Map<ModuleKind, THREE.Matrix4[]> } & Omit<Zone, 'group'>>();

  add(kind: ModuleKind, m: THREE.Matrix4): void {
    const e = m.elements;
    const x = e[12];
    const z = e[14];
    const cx = Math.floor(x / SECTOR + 0.5);
    const cz = Math.floor(z / SECTOR + 0.5);
    const key = `${cx}:${cz}`;
    let cell = this.cells.get(key);
    if (!cell) {
      cell = { ox: cx * SECTOR, oz: cz * SECTOR, lists: new Map(), minX: x, maxX: x, minZ: z, maxZ: z };
      this.cells.set(key, cell);
    }
    cell.minX = Math.min(cell.minX, x);
    cell.maxX = Math.max(cell.maxX, x);
    cell.minZ = Math.min(cell.minZ, z);
    cell.maxZ = Math.max(cell.maxZ, z);
    e[12] = x - cell.ox; // współrzędne lokalne sektora: pełna precyzja float32 także 5 km od wejścia
    e[14] = z - cell.oz;
    const list = cell.lists.get(kind);
    if (list) list.push(m);
    else cell.lists.set(kind, [m]);
  }

  build(set: ReturnType<typeof moduleSet>, parent: THREE.Group): Zone[] {
    const zones: Zone[] = [];
    for (const [key, cell] of this.cells) {
      const group = new THREE.Group();
      group.name = `mine-sector-${key}`;
      group.position.set(cell.ox, 0, cell.oz);
      for (const [kind, list] of cell.lists) {
        const { geo, mat } = set[kind];
        const im = new THREE.InstancedMesh(geo, mat, list.length);
        im.name = `mine-${kind}`;
        list.forEach((m, i) => im.setMatrixAt(i, m));
        im.computeBoundingSphere();
        im.matrixAutoUpdate = false;
        group.add(im);
      }
      parent.add(group);
      zones.push({ group, minX: cell.minX - 12, maxX: cell.maxX + 12, minZ: cell.minZ - 12, maxZ: cell.maxZ + 12 });
    }
    return zones;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
//  Warsztat brył: scala nieruchome części po materiale
// ─────────────────────────────────────────────────────────────────────────────

interface Rot {
  rx?: number;
  ry?: number;
  rz?: number;
}

class Kit {
  readonly group = new THREE.Group();
  private readonly parts = new Map<THREE.Material, THREE.BufferGeometry[]>();

  geo(mat: THREE.Material, g: THREE.BufferGeometry, m?: THREE.Matrix4): void {
    if (m) g.applyMatrix4(m);
    const list = this.parts.get(mat);
    if (list) list.push(g);
    else this.parts.set(mat, [g]);
  }

  /** Prostopadłościan stojący na wysokości `y` (spód). */
  box(mat: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number, r: Rot = {}): void {
    this.geo(mat, new THREE.BoxGeometry(w, h, d), mat4(x, y + h / 2, z, r.ry, 1, 1, 1, r.rx, r.rz));
  }

  /** Walec o środku w (x, y, z). */
  cyl(mat: THREE.Material, rt: number, rb: number, h: number, x: number, y: number, z: number, r: Rot & { seg?: number; open?: boolean } = {}): void {
    this.geo(mat, new THREE.CylinderGeometry(rt, rb, h, r.seg ?? 14, 1, r.open ?? false), mat4(x, y, z, r.ry, 1, 1, 1, r.rx, r.rz));
  }

  ball(mat: THREE.Material, rad: number, x: number, y: number, z: number, sy = 1): void {
    this.geo(mat, new THREE.SphereGeometry(rad, 12, 9), mat4(x, y, z, 0, 1, sy, 1));
  }

  ring(mat: THREE.Material, rad: number, tube: number, x: number, y: number, z: number, r: Rot = {}): void {
    this.geo(mat, new THREE.TorusGeometry(rad, tube, 8, 24), mat4(x, y, z, r.ry, 1, 1, 1, r.rx, r.rz));
  }

  plane(mat: THREE.Material, w: number, h: number, x: number, y: number, z: number, r: Rot = {}): void {
    this.geo(mat, new THREE.PlaneGeometry(w, h), mat4(x, y, z, r.ry, 1, 1, 1, r.rx, r.rz));
  }

  finish(): THREE.Group {
    for (const [mat, list] of this.parts) {
      const mesh = new THREE.Mesh(merge(list), mat);
      mesh.matrixAutoUpdate = false;
      this.group.add(mesh);
      for (const g of list) g.dispose();
    }
    this.parts.clear();
    return this.group;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
//  Wagonik
// ─────────────────────────────────────────────────────────────────────────────

let cartMats: ReturnType<typeof makeCartMaterials> | null = null;

function makeCartMaterials() {
  const std = (color: number, roughness: number, metalness: number, side: THREE.Side = THREE.FrontSide): THREE.MeshStandardMaterial =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness, side });
  return {
    tub: std(0x6f7a72, 0.62, 0.45),
    inner: std(0x4a4640, 0.85, 0.3),
    trim: std(0x33383a, 0.55, 0.6),
    cast: std(0x2a2623, 0.6, 0.6),
    tread: std(0xa39c92, 0.3, 0.85),
    brass: std(0xc79f47, 0.26, 0.9),
    wood: std(0x5d4128, 0.9, 0),
    plate: new Signs().of(['S-47'], 2.2, { bg: '#d9d2b8', fg: '#22201b', border: '#22201b', glow: 0.12 }),
  };
}

/** Żeliwne koło z obrzeżem i pięcioma ramionami; oś obrotu = X, więc toczenie to `rotation.x`. */
function wheelGeometry(outer: 1 | -1): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const disc = (r: number, w: number, x: number, seg = 26): void => {
    parts.push(new THREE.CylinderGeometry(r, r, w, seg).rotateZ(Math.PI / 2).translate(x, 0, 0));
  };
  parts.push(new THREE.TorusGeometry(0.165, 0.035, 8, 26).rotateY(Math.PI / 2));
  parts.push(new THREE.CylinderGeometry(0.2, 0.2, 0.075, 26, 1, true).rotateZ(Math.PI / 2));
  disc(0.235, 0.018, -outer * 0.045); // obrzeże od wewnątrz toru
  disc(0.055, 0.13, 0, 14);
  disc(0.03, 0.17, 0, 6);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    parts.push(new THREE.BoxGeometry(0.035, 0.15, 0.04).translate(0, 0.1, 0).rotateX(a));
  }
  return merge(parts);
}

/** Nadwozie z kołami. `lamp` = false: z uchwytu odkręcono reflektor (wagonik nr 14). */
function cartBody(lamp: boolean): { group: THREE.Group; wheels: THREE.Mesh[]; lampZ: number } {
  const m = (cartMats ??= makeCartMaterials());
  const k = new Kit();
  const L = 1.9;

  // ── koleba: przekrój litery U z grubością blachy, wyciągnięty wzdłuż Z
  const outer: Array<[number, number]> = [[-0.64, 1.34], [-0.6, 0.94], [-0.34, 0.6], [0.34, 0.6], [0.6, 0.94], [0.64, 1.34]];
  const inner: Array<[number, number]> = [[0.6, 1.34], [0.56, 0.955], [0.32, 0.64], [-0.32, 0.64], [-0.56, 0.955], [-0.6, 1.34]];
  const profile = new THREE.Shape([...outer, ...inner].map(([x, y]) => new THREE.Vector2(x, y)));
  k.geo(m.tub, new THREE.ExtrudeGeometry(profile, { depth: L, bevelEnabled: false }).translate(0, 0, -L / 2));
  const end = new THREE.Shape(outer.map(([x, y]) => new THREE.Vector2(x, y)));
  for (const s of [-1, 1]) k.geo(m.tub, new THREE.ExtrudeGeometry(end, { depth: 0.04, bevelEnabled: false }).translate(0, 0, s * (L / 2) - 0.02));
  k.box(m.inner, 0.62, 0.02, L - 0.06, 0, 0.64, 0);
  k.box(m.wood, 1.02, 0.05, 0.3, 0, 0.9, -0.62); // ławeczka
  // okucie burt i pasy wzmacniające
  for (const s of [-1, 1]) {
    k.box(m.trim, 0.07, 0.06, L + 0.1, s * 0.635, 1.32, 0);
    k.box(m.trim, 1.34, 0.06, 0.07, 0, 1.32, s * (L / 2));
    for (const z of [-0.62, 0, 0.62]) {
      k.box(m.trim, 0.022, 0.4, 0.08, s * 0.636, 0.94, z, { rz: -s * 0.1 });
      k.box(m.trim, 0.022, 0.44, 0.08, s * 0.485, 0.55, z, { rz: -s * 0.653 });
    }
  }
  // nity
  const rivet = (x: number, y: number, z: number): void => k.geo(m.tread, new THREE.SphereGeometry(0.017, 6, 4), mat4(x, y, z));
  for (const s of [-1, 1]) {
    for (let i = 0; i < 13; i++) rivet(s * 0.643, 1.27, -0.87 + i * 0.145);
    for (const z of [-0.62, 0, 0.62]) for (const y of [0.98, 1.08, 1.18]) rivet(s * (0.62 + (y - 0.98) * 0.1), y, z);
    for (let i = 0; i < 9; i++) rivet(-0.52 + i * 0.13, 1.26, s * (L / 2 + 0.022));
    for (let i = 0; i < 5; i++) rivet(-0.24 + i * 0.12, 0.67, s * (L / 2 + 0.022));
  }

  // ── rama, resory, zderzaki, sprzęg
  for (const s of [-1, 1]) {
    k.box(m.trim, 0.09, 0.13, 2.1, s * 0.3, 0.44, 0);
    k.box(m.trim, 0.86, 0.13, 0.09, 0, 0.44, s * 1.02);
    k.box(m.cast, 0.34, 0.1, 0.12, 0, 0.44, s * 1.13);
    k.cyl(m.cast, 0.1, 0.1, 0.05, 0, 0.5, s * 1.21, { rx: Math.PI / 2 });
    k.ring(m.cast, 0.055, 0.014, 0, 0.37, s * 1.24, { ry: Math.PI / 2 });
    for (const z of [-0.55, 0.55]) {
      k.box(m.cast, 0.1, 0.16, 0.18, s * 0.33, 0.29, z); // maźnica
      for (let i = 0; i < 3; i++) k.box(m.cast, 0.05, 0.016, 0.42 - i * 0.1, s * 0.3, 0.42 - i * 0.022, z);
    }
  }
  for (const z of [-0.55, 0.55]) k.cyl(m.tread, 0.032, 0.032, 0.9, 0, 0.36, z, { rz: Math.PI / 2 });

  // ── hamulec z rączką, tylny uchwyt
  k.box(m.trim, 0.035, 0.85, 0.05, 0.7, 0.55, -0.35, { rx: -0.22 });
  k.cyl(m.wood, 0.028, 0.028, 0.2, 0.7, 1.46, -0.45, { rx: -0.22 });
  k.cyl(m.trim, 0.02, 0.02, 1.0, 0, 1.5, -L / 2 - 0.04, { rz: Math.PI / 2 });
  for (const s of [-1, 1]) k.cyl(m.trim, 0.02, 0.02, 0.2, s * 0.5, 1.41, -L / 2 - 0.02);

  // ── mosiężny dzwonek na pałąku
  k.box(m.trim, 0.03, 0.24, 0.03, 0.42, 1.36, L / 2);
  k.box(m.trim, 0.03, 0.03, 0.16, 0.42, 1.58, L / 2 + 0.06);
  k.geo(
    m.brass,
    new THREE.LatheGeometry([[0.012, 0.13], [0.045, 0.12], [0.06, 0.07], [0.07, 0.03], [0.098, 0], [0.09, -0.004]].map(([x, y]) => new THREE.Vector2(x, y)), 18),
    mat4(0.42, 1.44, L / 2 + 0.12),
  );
  k.ball(m.cast, 0.02, 0.42, 1.435, L / 2 + 0.12);

  // ── reflektor
  const lampZ = L / 2 + 0.1;
  k.box(m.trim, 0.05, 0.2, 0.05, 0, 1.34, L / 2);
  k.box(m.trim, 0.05, 0.05, 0.14, 0, 1.48, L / 2 + 0.04);
  if (lamp) {
    k.cyl(m.brass, 0.155, 0.1, 0.17, 0, 1.55, lampZ, { rx: Math.PI / 2, seg: 20 });
    k.ring(m.brass, 0.15, 0.018, 0, 1.55, lampZ + 0.09);
    k.cyl(m.brass, 0.05, 0.06, 0.07, 0, 1.73, lampZ - 0.02, { seg: 12 });
    k.box(m.brass, 0.27, 0.012, 0.03, 0, 1.544, lampZ + 0.105);
    k.box(m.brass, 0.012, 0.27, 0.03, 0, 1.415, lampZ + 0.105);
  } else {
    for (const s of [-0.05, 0.05]) k.cyl(m.tread, 0.012, 0.012, 0.09, s, 1.5, lampZ, { rx: Math.PI / 2, seg: 6 }); // gołe gwinty
  }
  // tabliczki numerowe
  k.plane(m.plate, 0.36, 0.165, 0, 1.08, L / 2 + 0.026);
  k.plane(m.plate, 0.36, 0.165, 0, 1.08, -L / 2 - 0.026, { ry: Math.PI });

  const group = k.finish();
  group.name = 'mine-cart';

  const wheels: THREE.Mesh[] = [];
  for (const s of [-1, 1] as const) {
    const geo = wheelGeometry(s);
    for (const z of [0.55, -0.55]) {
      const wheel = new THREE.Mesh(geo, m.cast);
      wheel.name = 'mine-cart-wheel';
      wheel.position.set(s * GAUGE, RAIL_TOP + 0.2, z);
      group.add(wheel);
      wheels.push(wheel);
    }
  }

  return { group, wheels, lampZ };
}

/**
 * Wagonik górniczy (koleba). Przód = +Z, punkt zerowy na podłodze w osi toru; koła stoją
 * na główce szyny (y = 0,16), dno koleby jest na 0,62, burta na 1,34.
 * Toczenie kół: `wheel.rotation.x += droga / 0.2`.
 */
export function buildMinecartMesh(): { group: THREE.Group; headlamp: THREE.SpotLight; wheels: THREE.Mesh[]; lampGlow: THREE.Mesh } {
  const { group, wheels, lampZ } = cartBody(true);

  const lampGlow = new THREE.Mesh(new THREE.CircleGeometry(0.138, 22), glow(0xffe2a6));
  lampGlow.name = 'mine-cart-glow';
  lampGlow.position.set(0, 1.55, lampZ + 0.088);
  group.add(lampGlow);

  const headlamp = new THREE.SpotLight(0xffdca0, 420, 95, 0.52, 0.55, 1.55);
  headlamp.name = 'mine-cart-headlamp';
  headlamp.position.set(0, 1.55, lampZ + 0.14);
  headlamp.target.position.set(0, 0.7, lampZ + 14);
  headlamp.castShadow = false;
  group.add(headlamp, headlamp.target);

  return { group, headlamp, wheels, lampGlow };
}

// ─────────────────────────────────────────────────────────────────────────────
//  Graf torów: rozjazdy i drogowskazy
// ─────────────────────────────────────────────────────────────────────────────

type Dir = 'n' | 's' | 'e' | 'w';
const DIRS: Record<Dir, { x: number; z: number }> = { n: { x: 0, z: -1 }, s: { x: 0, z: 1 }, e: { x: 1, z: 0 }, w: { x: -1, z: 0 } };

function dirOf(a: RailNode, b: RailNode): Dir {
  return a.x === b.x ? (b.z < a.z ? 'n' : 's') : b.x > a.x ? 'e' : 'w';
}

interface RailInfo {
  node: RailNode;
  exits: Map<Dir, RailNode>;
  /** Rozjazd albo zakręt: stoi tu obrotnica. */
  turn: boolean;
}

function railInfo(): Map<string, RailInfo> {
  const info = new Map<string, RailInfo>(MINE_RAIL_NODES.map((n) => [n.id, { node: n, exits: new Map(), turn: false }]));
  for (const e of MINE_RAIL_EDGES) {
    const a = info.get(e.from);
    const b = info.get(e.to);
    if (!a || !b) throw new Error(`MineBuilder: tor ${e.from} → ${e.to} nie ma węzła.`);
    a.exits.set(dirOf(a.node, b.node), b.node);
    b.exits.set(dirOf(b.node, a.node), a.node);
  }
  for (const i of info.values()) {
    const d = [...i.exits.keys()].sort().join('');
    i.turn = d.length > 1 && d !== 'ns' && d !== 'ew';
  }
  return info;
}

/** Najbliższa komora, do której prowadzi tor wychodzący z `from` w stronę `via`. */
function destination(info: Map<string, RailInfo>, from: RailNode, via: RailNode): { chamber: MineChamber; dist: number } | null {
  const dist = new Map<string, number>([[from.id, 0]]);
  const queue: Array<{ n: RailNode; d: number }> = [{ n: via, d: Math.abs(via.x - from.x) + Math.abs(via.z - from.z) }];
  while (queue.length > 0) {
    queue.sort((a, b) => a.d - b.d);
    const { n, d } = queue.shift()!;
    if (dist.has(n.id)) continue;
    dist.set(n.id, d);
    const chamber = MINE_CHAMBERS.find((c) => c.id === n.id);
    if (chamber) return { chamber, dist: d };
    for (const next of info.get(n.id)!.exits.values()) queue.push({ n: next, d: d + Math.abs(next.x - n.x) + Math.abs(next.z - n.z) });
  }
  return null;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Światła
// ─────────────────────────────────────────────────────────────────────────────

interface LightPoint {
  x: number;
  y: number;
  z: number;
  color: number;
  power: number;
  range: number;
  /** > 0: lampa z wadą, miga. */
  fault: number;
}

class LightPool {
  private readonly lights: THREE.PointLight[] = [];
  private readonly held: Array<LightPoint | null> = [];
  private readonly level: number[] = [];

  constructor(private readonly points: LightPoint[], parent: THREE.Group) {
    for (let i = 0; i < POOL; i++) {
      const l = new THREE.PointLight(SODIUM, 0, 30, 2);
      l.name = `mine-pool-light-${i}`;
      parent.add(l);
      this.lights.push(l);
      this.held.push(null);
      this.level.push(0);
    }
  }

  /** Przydziela światła ośmiu najbliższym punktom; zasięg wygaszania wyznacza dziewiąty. */
  assign(px: number, pz: number): void {
    const best: Array<{ p: LightPoint; d: number }> = [];
    for (const p of this.points) {
      const d = Math.hypot(p.x - px, p.z - pz);
      if (best.length > POOL && d >= best[POOL].d) continue;
      let i = best.length;
      while (i > 0 && best[i - 1].d > d) i--;
      best.splice(i, 0, { p, d });
      if (best.length > POOL + 1) best.pop();
    }
    const edge = best.length > POOL ? best[POOL].d : Infinity;
    const wanted = best.slice(0, POOL);
    for (let i = 0; i < POOL; i++) if (this.held[i] && !wanted.some((w) => w.p === this.held[i])) this.held[i] = null;
    for (const { p, d } of wanted) {
      let i = this.held.indexOf(p);
      if (i < 0) {
        i = this.held.indexOf(null);
        this.held[i] = p;
        this.lights[i].position.set(p.x, p.y, p.z);
        this.lights[i].color.setHex(p.color);
        this.lights[i].distance = p.range;
      }
      this.level[i] = Number.isFinite(edge) ? 1 - smooth(edge * 0.68, edge * 0.98, d) : 1;
    }
    for (let i = 0; i < POOL; i++) if (!this.held[i]) this.level[i] = 0;
  }

  flicker(t: number): void {
    for (let i = 0; i < POOL; i++) {
      const p = this.held[i];
      if (!p) {
        this.lights[i].intensity = 0;
        continue;
      }
      let k = 0.97 + 0.03 * Math.sin(t * 11 + p.x + p.z);
      if (p.fault > 0) {
        const s = Math.sin(t * 7.3 + p.fault * 40) + Math.sin(t * 17.1 + p.fault * 90) + Math.sin(t * 2.3 + p.fault);
        if (s > 1.5) k *= 0.18;
      }
      this.lights[i].intensity = p.power * this.level[i] * k;
    }
  }
}

// ─────────────────────────────────────────────────────────────────────────────
//  Wyposażenie komór
// ─────────────────────────────────────────────────────────────────────────────

interface Room {
  c: MineChamber;
  k: Kit;
  m: Mats;
  signs: Signs;
  rnd: Rng;
  exits: Set<Dir>;
  def: InteriorDef;
  /** Kolider prostokąta o środku (x, z) we współrzędnych komory. */
  block: (x: number, z: number, w: number, d: number) => void;
  lamp: (x: number, z: number, o?: { color?: number; power?: number; bulb?: THREE.Material; y?: number }) => void;
  /** Samo światło, bez oprawy (palenisko, drzwi, kryształ). */
  light: (x: number, y: number, z: number, color: number, power: number, range: number) => void;
  tick: (fn: (t: number) => void) => void;
}

function sign(r: Room, lines: string[], w: number, h: number, x: number, y: number, z: number, ry: number, style?: SignStyle): void {
  r.k.plane(r.signs.of(lines, w / h, style), w, h, x, y, z, { ry });
}

function table(r: Room, x: number, z: number, w: number, d: number, ry = 0, top: THREE.Material = r.m.woodH): void {
  const c = Math.cos(ry);
  const s = Math.sin(ry);
  r.k.box(top, w, 0.06, d, x, 0.74, z, { ry });
  for (const a of [-1, 1]) {
    for (const b of [-1, 1]) {
      const lx = a * (w / 2 - 0.1);
      const lz = b * (d / 2 - 0.1);
      r.k.box(r.m.wood, 0.08, 0.74, 0.08, x + lx * c + lz * s, 0, z - lx * s + lz * c, { ry });
    }
  }
  r.block(x, z, Math.abs(w * c) + Math.abs(d * s), Math.abs(w * s) + Math.abs(d * c));
}

function crates(r: Room, x: number, z: number, nx: number, nz: number, ny: number, label: THREE.Material | null): void {
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < nz; j++) {
      const top = ny - Math.floor(r.rnd() * 2);
      for (let y = 0; y < top; y++) {
        const cx = x + (i - (nx - 1) / 2) * 1.22;
        const cz = z + (j - (nz - 1) / 2) * 0.78;
        r.k.geo(r.m.woodH, crateGeometry(), mat4(cx, y * 0.64, cz, (r.rnd() - 0.5) * 0.07));
        if (label && j === nz - 1) r.k.plane(label, 0.7, 0.3, cx, y * 0.64 + 0.33, cz + 0.4);
        if (label && j === 0) r.k.plane(label, 0.7, 0.3, cx, y * 0.64 + 0.33, cz - 0.4, { ry: Math.PI });
      }
    }
  }
  r.block(x, z, nx * 1.22 + 0.1, nz * 0.78 + 0.1);
}

function rubble(r: Room, x: number, z: number, w: number, d: number, h: number): void {
  const n = Math.round(w * d * 0.55) + 8;
  for (let i = 0; i < n; i++) {
    const a = (r.rnd() - 0.5) * 0.92;
    const b = (r.rnd() - 0.5) * 0.92;
    const heap = 1 - Math.max(Math.abs(a), Math.abs(b)) * 1.5;
    const s = 0.35 + r.rnd() * 0.75;
    const g = new THREE.DodecahedronGeometry(s, 0);
    r.k.geo(r.m.rock, g, mat4(x + a * w, Math.max(0.1, heap * h * r.rnd()), z + b * d, r.rnd() * 6, 1, 0.7 + r.rnd() * 0.4, 1, r.rnd() * 3));
  }
  r.block(x, z, w * 0.94, d * 0.94);
}

function safe(r: Room, x: number, z: number, body: THREE.Material): void {
  r.k.box(body, 1.5, 1.9, 1.1, x, 0.08, z);
  r.k.box(r.m.iron, 1.58, 0.1, 1.18, x, 0, z);
  r.k.box(r.m.iron, 1.3, 1.68, 0.05, x, 0.18, z + 0.56);
  r.k.cyl(r.m.brass, 0.13, 0.15, 0.07, x - 0.15, 1.15, z + 0.61, { rx: Math.PI / 2, seg: 22 });
  r.k.ring(r.m.steel, 0.15, 0.02, x + 0.32, 1.08, z + 0.63);
  for (let i = 0; i < 3; i++) r.k.box(r.m.steel, 0.34, 0.025, 0.025, x + 0.32, 1.07, z + 0.63, { rz: (i * Math.PI) / 3 });
  r.block(x, z, 1.6, 1.2);
}

/** Okładzina ścian (glazura, beton) omijająca wloty chodników. */
function wainscot(r: Room, mat: THREE.Material, h: number): void {
  const { w, d } = r.c;
  const lip = 0.36;
  const run = (dir: Dir, len: number): void => {
    const spans: Span[] = r.exits.has(dir) ? [[-len / 2, -5.3], [5.3, len / 2]] : [[-len / 2, len / 2]];
    for (const [a, b] of spans) {
      const mid = (a + b) / 2;
      if (dir === 'n' || dir === 's') r.k.box(mat, b - a, h, 0.08, mid, 0, DIRS[dir].z * (d / 2 - lip));
      else r.k.box(mat, 0.08, h, b - a, DIRS[dir].x * (w / 2 - lip), 0, mid);
    }
  };
  run('n', w);
  run('s', w);
  run('e', d);
  run('w', d);
}

function shelf(r: Room, x: number, z: number, len: number, fill: (x: number, y: number, z: number) => void): void {
  for (const e of [-len / 2, 0, len / 2]) for (const s of [-0.3, 0.3]) r.k.box(r.m.iron, 0.06, 2.4, 0.06, x + e, 0, z + s);
  for (const y of [0.25, 0.95, 1.65, 2.35]) {
    r.k.box(r.m.woodH, len + 0.1, 0.05, 0.72, x, y, z);
    if (y < 2) fill(x, y + 0.05, z);
  }
  r.block(x, z, len + 0.2, 0.8);
}

/** Stół z magnetofonem szpulowym; szpule kręcą się przez cały czas. */
function recorder(r: Room, x: number, y: number, z: number): void {
  r.k.box(r.m.green, 0.74, 0.2, 0.5, x, y, z);
  r.k.box(r.m.steel, 0.7, 0.02, 0.46, x, y + 0.2, z);
  r.k.box(r.m.black, 0.2, 0.06, 0.1, x, y + 0.21, z + 0.14);
  for (const s of [-1, 1]) {
    const reel = new THREE.Mesh(
      merge([
        new THREE.CylinderGeometry(0.15, 0.15, 0.012, 24),
        new THREE.CylinderGeometry(0.03, 0.03, 0.05, 10),
        new THREE.BoxGeometry(0.28, 0.02, 0.03).translate(0, 0.012, 0),
        new THREE.BoxGeometry(0.03, 0.02, 0.28).translate(0, 0.012, 0),
      ]),
      r.m.brass,
    );
    reel.position.set(x + s * 0.18, y + 0.24, z - 0.06);
    r.k.group.add(reel);
    r.tick((t) => {
      reel.rotation.y = -t * (s > 0 ? 1.9 : 1.5);
    });
  }
  r.k.ball(r.m.bulbRed, 0.018, x + 0.3, y + 0.23, z + 0.18);
}

function wallMap(r: Room, secret: boolean, size: number, x: number, y: number, z: number, ry: number): void {
  const mat = r.signs.lit(`plan-${secret}`, planTexture(secret), secret ? 0.3 : 0.75);
  const nx = Math.sin(ry);
  const nz = Math.cos(ry);
  r.k.box(r.m.woodH, size + 0.24, size + 0.24, 0.1, x - nx * 0.06, y - size / 2 - 0.12, z - nz * 0.06, { ry });
  r.k.plane(mat, size, size, x, y, z, { ry });
}

/** Odstawczy tor (wzdłuż Z) z załadowanymi wagonikami; nie należy do grafu jazdy. */
function siding(r: Room, x: number, z0: number, z1: number, wagons: number[]): void {
  const mid = (z0 + z1) / 2;
  for (const s of [-GAUGE, GAUGE]) r.k.box(r.m.rail, 0.07, 0.11, z1 - z0, x + s, 0.05, mid);
  for (let z = z0 + 0.4; z < z1; z += 0.95) r.k.box(r.m.woodH, 1.5, 0.07, 0.2, x, 0, z);
  for (const z of wagons) {
    const { group } = cartBody(true);
    group.position.set(x, 0, z);
    r.k.group.add(group);
    for (let i = 0; i < 26; i++) {
      const s = 0.12 + r.rnd() * 0.2;
      r.k.geo(r.m.rock, new THREE.DodecahedronGeometry(s, 0), mat4(x + (r.rnd() - 0.5) * 0.85, 1.22 + r.rnd() * 0.26, z + (r.rnd() - 0.5) * 1.5, r.rnd() * 6, 1, 1, 1, r.rnd() * 6));
    }
    r.block(x, z, 1.4, 2.5);
  }
}

/** Hałda soli: stożek kruszywa z bryłami. */
function saltHeap(r: Room, x: number, z: number, rad: number): void {
  const g = new THREE.ConeGeometry(rad, rad * 0.62, 18, 4);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) if (p.getY(i) < rad * 0.3) p.setXYZ(i, p.getX(i) * (0.9 + r.rnd() * 0.2), p.getY(i) + (r.rnd() - 0.5) * 0.12 * rad, p.getZ(i) * (0.9 + r.rnd() * 0.2));
  r.k.geo(r.m.rock, g, mat4(x, rad * 0.29, z));
  for (let i = 0; i < 14; i++) {
    const a = r.rnd() * Math.PI * 2;
    const d = rad * (0.75 + r.rnd() * 0.45);
    r.k.geo(r.m.rock, new THREE.DodecahedronGeometry(0.1 + r.rnd() * 0.22, 0), mat4(x + Math.cos(a) * d, 0.08, z + Math.sin(a) * d, r.rnd() * 6));
  }
  r.block(x, z, rad * 1.5, rad * 1.5);
}

const FURNISH: Record<MineChamber['kind'], (r: Room) => void> = {
  depot(r) {
    const { k, m } = r;
    const back = r.c.d / 2;
    const ex = r.def.exitX;
    // ── wyjście na powierzchnię
    k.box(m.concrete, 8.4, 6.4, 0.9, ex, 0, back - 0.5);
    k.plane(m.door, 4.4, 4.2, ex, 2.1, back - 0.97, { ry: Math.PI });
    for (const s of [-1, 1]) {
      k.box(m.iron, 0.4, 4.6, 0.5, ex + s * 2.4, 0, back - 1.1);
      k.box(m.steel, 2.1, 4.1, 0.1, ex + s * 3.3, 0, back - 1.5, { ry: s * 0.9 });
      k.box(m.yellow, 0.42, 0.5, 0.52, ex + s * 2.4, 1.1, back - 1.1);
    }
    k.box(m.iron, 5.4, 0.4, 0.6, ex, 4.3, back - 1.1);
    sign(r, ['WYJŚCIE NA POWIERZCHNIĘ', 'OSADA SZYB-7'], 5.6, 1.2, ex, 5.5, back - 1.0, Math.PI, { bg: '#14502f', fg: '#fff4d2', glow: 0.9 });
    r.light(ex, 3.2, back - 3.6, 0xffcf8a, 70, 24);
    r.block(ex, back - 0.8, 8.4, 1.4);
    // ── nadszybie: wieża klatki z kołami linowymi
    const [tx, tz] = [13.5, 9.5];
    for (const a of [-1, 1]) {
      for (const b of [-1, 1]) k.box(m.rust, 0.34, 9.6, 0.34, tx + a * 2.4, 0, tz + b * 2.4);
      for (const y of [2.6, 5.4, 8.6]) {
        k.box(m.rust, 5.1, 0.22, 0.22, tx, y, tz + a * 2.4);
        k.box(m.rust, 0.22, 0.22, 5.1, tx + a * 2.4, y, tz);
      }
      k.box(m.rust, 0.14, 6.2, 0.14, tx, 2.4, tz + a * 2.4, { rz: 0.9 });
    }
    k.box(m.steel, 3.2, 2.5, 3.2, tx, 0.15, tz);
    k.box(m.void, 2.6, 2.1, 0.05, tx, 0.25, tz - 1.63);
    for (let i = 0; i < 9; i++) k.box(m.yellow, 0.04, 2.1, 0.04, tx - 1.2 + i * 0.3, 0.25, tz - 1.68);
    k.cyl(m.black, 0.03, 0.03, 5.6, tx, 5.4, tz);
    const wheel = new THREE.Mesh(
      merge([
        new THREE.TorusGeometry(1.15, 0.09, 8, 32),
        ...[0, 1, 2, 3].map((i) => new THREE.BoxGeometry(2.3, 0.08, 0.08).rotateZ((i * Math.PI) / 4)),
      ]),
      m.iron,
    );
    wheel.position.set(tx, 8.2, tz);
    k.group.add(wheel);
    r.tick((t) => {
      wheel.rotation.z = t * 0.5;
    });
    r.block(tx, tz, 5.4, 5.4);
    // ── tablica znaczków
    const wx = -r.c.w / 2 + 0.5;
    k.box(m.woodH, 0.12, 2.6, 7.2, wx, 0.9, 4);
    for (let row = 0; row < 9; row++) {
      for (let i = 0; i < 26; i++) {
        if (row !== 8 && (row * 7 + i * 5) % 4 === 0) continue;
        if (row === 8 && i >= 11) continue;
        k.cyl(m.brass, 0.055, 0.055, 0.015, wx + 0.075, 3.05 - row * 0.24, 0.9 + i * 0.25, { rz: Math.PI / 2, seg: 8 });
      }
    }
    sign(r, ['POD ZIEMIĄ', 'KTO ZJEŻDŻA — WIESZA ZNACZEK'], 5, 0.8, wx + 0.08, 4.05, 4, Math.PI / 2);
    // ── lampownia
    const lx = r.c.w / 2 - 1.1;
    for (const y of [0.6, 1.3, 2.0]) {
      k.box(m.steel, 0.7, 0.05, 11, lx, y, -7);
      for (let i = 0; i < 18; i++) {
        k.cyl(m.brass, 0.07, 0.09, 0.2, lx, y + 0.15, -12 + i * 0.6, { seg: 9 });
        k.ball(i % 5 === 0 ? m.bulbRed : m.bulbGreen, 0.03, lx - 0.1, y + 0.3, -12 + i * 0.6);
      }
    }
    for (const z of [-12.4, -7, -1.6]) k.box(m.iron, 0.7, 2.3, 0.08, lx, 0, z);
    r.block(lx, -7, 0.9, 11.2);
    sign(r, ['LAMPOWNIA'], 3, 0.6, r.c.w / 2 - 0.5, 3, -7, -Math.PI / 2);
    // ── biurko sztygara, ławki, plan
    table(r, -13.2, -6, 1.1, 2.4);
    k.box(m.black, 0.3, 0.14, 0.24, -13.2, 0.8, -5.2);
    k.box(m.paper, 0.34, 0.02, 0.46, -13.1, 0.8, -6.2, { ry: 0.2 });
    for (const [x, z] of [[-9, 13], [-14, 13], [7, 15]] as const) {
      k.box(m.woodH, 3, 0.07, 0.42, x, 0.46, z);
      for (const s of [-1.2, 1.2]) k.box(m.wood, 0.08, 0.46, 0.38, x + s, 0, z);
      r.block(x, z, 3, 0.5);
    }
    siding(r, 7.2, -20, 3, [-17, -14.2, -9]);
    saltHeap(r, 13, -18, 3);
    saltHeap(r, -19, -18, 2.6);
    crates(r, -18.5, 17, 3, 3, 3, null);
    crates(r, 18.8, 18.6, 3, 2, 2, null);
    wallMap(r, false, 4.4, -13.5, 3.6, -r.c.d / 2 + 0.55, 0);
    sign(r, ['S-47 · 26 KM CHODNIKÓW', 'SÓL ZOSTAJE. CZŁOWIEK WRACA.'], 7, 1.2, 14, 4.6, -r.c.d / 2 + 0.5, 0, { bg: '#6e1d14' });
  },

  dispatch(r) {
    const { k, m } = r;
    wainscot(r, m.concrete, 2.2);
    // pulpit w podkowie, naprzeciw świetlna tablica
    for (const [z, ry] of [[-7.4, 0.5], [-4, 0], [-0.6, -0.5]] as const) {
      const x = -10.6 + Math.abs(ry) * 1.1;
      k.box(m.green, 1.2, 0.8, 3.2, x, 0, z, { ry });
      k.box(m.steel, 1.1, 0.1, 3.1, x - 0.1, 0.86, z, { ry, rz: 0.28 });
      for (let i = 0; i < 9; i++) {
        const lamp = i % 4 === 0 ? m.bulbRed : i % 3 === 0 ? m.bulb : m.bulbGreen;
        k.ball(lamp, 0.045, x + 0.12 - Math.sin(ry) * (i - 4) * -0.3, 1.03, z + (i - 4) * 0.3 * Math.cos(ry));
      }
    }
    r.block(-10.4, -4, 2.2, 10);
    wallMap(r, false, 5, -r.c.w / 2 + 0.6, 4, -4, Math.PI / 2);
    sign(r, ['TOR 14 — USTERKA'], 2.6, 0.5, -r.c.w / 2 + 0.6, 6.9, -4, Math.PI / 2, { bg: '#5e130c', glow: 0.9 });
    // telegraf
    table(r, 11.6, 4, 1.4, 2.6);
    k.box(m.woodH, 0.5, 0.08, 0.7, 11.4, 0.8, 4);
    k.cyl(m.brass, 0.05, 0.05, 0.05, 11.2, 0.95, 4);
    k.box(m.brass, 0.4, 0.025, 0.05, 11.4, 0.92, 4);
    k.cyl(m.brass, 0.16, 0.16, 0.14, 11.7, 0.95, 4.8, { rx: Math.PI / 2, seg: 20 });
    k.box(m.black, 0.36, 0.3, 0.4, 11.7, 0.8, 3.1);
    // szafy przekaźnikowe
    for (let i = 0; i < 6; i++) {
      k.box(m.steel, 0.9, 2.3, 1.3, 15.6, 0, -13.6 + i * 1.42);
      k.box(m.iron, 0.04, 1.9, 1.0, 15.13, 0.2, -13.6 + i * 1.42);
      for (let j = 0; j < 5; j++) k.ball((i + j) % 3 ? m.bulbGreen : m.bulbRed, 0.028, 15.1, 0.6 + j * 0.3, -13.9 + i * 1.42);
    }
    r.block(15.6, -10, 1.1, 8.8);
    // zegar kontrolny — stoi na 3:12
    k.cyl(m.white, 0.7, 0.7, 0.1, 9.5, 4.6, -r.c.d / 2 + 0.55, { rx: Math.PI / 2, seg: 32 });
    k.ring(m.iron, 0.72, 0.06, 9.5, 4.6, -r.c.d / 2 + 0.6);
    k.box(m.black, 0.07, 0.4, 0.02, 9.68, 4.52, -r.c.d / 2 + 0.62, { rz: -1.68 });
    k.box(m.black, 0.045, 0.6, 0.02, 9.78, 4.38, -r.c.d / 2 + 0.63, { rz: -1.26 });
  },

  dynamite(r) {
    const { k, m } = r;
    const label = r.signs.of(['DYNAMIT 5G', 'OSTROŻNIE'], 2.3, { bg: '#a8782f', fg: '#2a0d06', border: '#7a1f12', glow: 0.1 });
    crates(r, -11, 11, 4, 5, 4, label);
    crates(r, -11, -9.5, 4, 6, 5, label);
    crates(r, 10.5, 11, 5, 4, 3, label);
    for (let i = 0; i < 9; i++) k.cyl(m.red, 0.035, 0.035, 0.36, -7.8 + (i % 3) * 0.085, 0.84 + Math.floor(i / 3) * 0.07, 6 , { rx: Math.PI / 2, seg: 8 });
    table(r, -7.8, 5, 1.2, 2.6);
    k.box(m.paper, 0.4, 0.05, 0.55, -7.6, 0.8, 4.6, { ry: 0.12 });
    // zapalarka z rączką
    k.box(m.woodH, 0.36, 0.34, 0.3, -8.0, 0.8, 5.4);
    k.cyl(m.steel, 0.02, 0.02, 0.24, -8.0, 1.24, 5.4);
    k.cyl(m.wood, 0.025, 0.025, 0.3, -8.0, 1.36, 5.4, { rz: Math.PI / 2 });
    safe(r, 10, -9.2, m.red);
    sign(r, ['ZAKAZ OGNIA', 'JEDNA ISKRA — JEDEN POGRZEB'], 6, 1.3, 0, 4.4, r.c.d / 2 - 0.5, Math.PI, { bg: '#7d1a10', fg: '#fff0cc', glow: 0.6 });
    sign(r, ['STRZELANIE: 2.40'], 3, 0.7, -r.c.w / 2 + 0.5, 3.6, 0, Math.PI / 2);
    // zwoje lontu
    for (const z of [-3, -1.6]) for (let i = 0; i < 4; i++) k.ring(m.black, 0.42, 0.045, -13.6, 0.05 + i * 0.09, z, { rx: Math.PI / 2 });
    r.block(-13.6, -2.3, 1, 2.4);
  },

  pumps(r) {
    const { k, m } = r;
    const pump = (x: number, z: number, dead: boolean): void => {
      k.box(m.concrete, 6, 0.4, 3.8, x, 0, z);
      k.cyl(m.green, 1.25, 1.25, 1.1, x + 1.5, 1.75, z, { rx: Math.PI / 2, seg: 30 });
      k.ring(m.iron, 1.27, 0.1, x + 1.5, 1.75, z + 0.56);
      k.cyl(m.steel, 0.28, 0.28, 1.4, x + 1.5, 1.75, z + 0.2, { rx: Math.PI / 2 });
      k.cyl(m.blue, 0.85, 0.85, 2.4, x - 1.5, 1.45, z, { rz: Math.PI / 2, seg: 24 });
      for (let i = 0; i < 8; i++) k.ring(m.blue, 0.87, 0.045, x - 2.5 + i * 0.28, 1.45, z, { ry: Math.PI / 2 });
      k.cyl(m.steel, 0.12, 0.12, 1, x - 0.1, 1.5, z, { rz: Math.PI / 2 });
      k.cyl(m.rust, 0.42, 0.42, r.c.height - 2.6, x + 1.5, 2.6 + (r.c.height - 2.6) / 2, z, { seg: 18 });
      for (const y of [3.4, 6]) k.cyl(m.iron, 0.6, 0.6, 0.14, x + 1.5, y, z, { seg: 18 });
      k.ring(m.red, 0.42, 0.045, x + 1.5, 4.4, z + 0.75);
      k.cyl(m.white, 0.16, 0.16, 0.06, x - 0.2, 2.3, z + 0.5, { rx: Math.PI / 2 });
      k.ball(dead ? m.bulbRed : m.bulbGreen, 0.07, x - 1.5, 2.4, z);
      r.block(x, z, 6, 3.8);
      if (dead) return;
      const shaft = new THREE.Mesh(merge([new THREE.CylinderGeometry(0.5, 0.5, 0.14, 20), new THREE.BoxGeometry(0.9, 0.18, 0.12), new THREE.BoxGeometry(0.12, 0.18, 0.9)]).rotateX(Math.PI / 2), m.brass);
      shaft.position.set(x + 1.5, 1.75, z + 0.95);
      k.group.add(shaft);
      r.tick((t) => {
        shaft.rotation.z = t * 6;
      });
    };
    pump(10, 11, false);
    pump(10, -11.4, true);
    pump(-11, 11.4, false);
    // rozerwana strona po drugim ładunku
    rubble(r, 15, 0, 5.6, 9, 3);
    for (const [y, z] of [[3.6, -2], [5.2, 1.4]] as const) k.cyl(m.rust, 0.32, 0.32, 3.4, 16.5, y, z, { rz: Math.PI / 2 - 0.3 });
    k.box(m.tile, 4.6, 0.02, 7, 8, 0.004, 0); // wypłukany prostokąt
    // kratka kanału Kazimierza
    k.box(m.void, 1.6, 1.1, 0.06, 4, 0.5, r.c.d / 2 - 0.42);
    for (let i = 0; i < 7; i++) k.box(m.iron, 0.05, 1.1, 0.08, 3.3 + i * 0.23, 0.5, r.c.d / 2 - 0.47);
    k.box(m.iron, 1.9, 0.1, 0.1, 4, 1.6, r.c.d / 2 - 0.47);
    sign(r, ['HALA POMP · STANOWISKO 2 NIECZYNNE'], 6.4, 0.8, -3, 5.4, r.c.d / 2 - 0.5, Math.PI);
  },

  shaft(r) {
    const { k, m } = r;
    const px = 10.5;
    // otwór z kratą
    k.cyl(m.concrete, 4.3, 4.3, 0.1, px, 0.02, 0, { seg: 40 });
    k.cyl(m.void, 3.8, 3.8, 0.02, px, 0.08, 0, { seg: 40 });
    for (let i = -9; i <= 9; i++) {
      const half = Math.sqrt(Math.max(0, 3.8 * 3.8 - (i * 0.4) ** 2));
      if (half < 0.2) continue;
      k.box(m.iron, 0.06, 0.06, half * 2, px + i * 0.4, 0.1, 0);
      if (i % 3 === 0) k.box(m.iron, half * 2, 0.05, 0.08, px, 0.13, i * 0.4);
    }
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2;
      k.cyl(m.yellow, 0.035, 0.035, 1.1, px + Math.cos(a) * 4.25, 0.55, Math.sin(a) * 4.25, { seg: 6 });
    }
    for (const y of [0.6, 1.1]) k.ring(m.yellow, 4.25, 0.035, px, y, 0, { rx: Math.PI / 2 });
    r.block(px, 0, 8.6, 8.6);
    // czeluść ku górze i drabina
    const top = r.c.height;
    k.cyl(m.concrete, 4.4, 4.4, 1.4, px, top - 0.6, 0, { seg: 40, open: true });
    k.cyl(m.void, 4.3, 4.3, 0.1, px, top - 0.95, 0, { seg: 40 });
    k.cyl(m.bulbCold, 0.7, 0.7, 0.03, px, top - 1.02, 0, { seg: 24 });
    for (const s of [-0.28, 0.28]) k.box(m.rust, 0.06, top - 1, 0.06, px + 4.05, 0, s);
    for (let y = 0.4; y < top - 1; y += 0.4) k.box(m.rust, 0.05, 0.05, 0.6, px + 4.05, y, 0);
    r.light(px, top - 2.4, 0, 0xbfdcec, 210, 34);
    // wentylator główny w ścianie zachodniej
    const fx = -r.c.w / 2 + 0.7;
    k.box(m.concrete, 1, 9.6, 9.6, fx - 0.2, 0, 0);
    k.cyl(m.void, 3.7, 3.7, 0.06, fx + 0.34, 4.8, 0, { rz: Math.PI / 2, seg: 40 });
    k.ring(m.yellow, 3.75, 0.2, fx + 0.42, 4.8, 0, { ry: Math.PI / 2 });
    for (let i = -4; i <= 4; i++) {
      const half = Math.sqrt(3.7 * 3.7 - (i * 0.8) ** 2);
      k.box(m.iron, 0.05, half * 2, 0.05, fx + 1.05, 4.8 - half, i * 0.8);
    }
    r.block(fx, 0, 2.4, 9.8);
    const blades: THREE.BufferGeometry[] = [new THREE.CylinderGeometry(0.6, 0.7, 0.6, 18).rotateZ(Math.PI / 2)];
    for (let i = 0; i < 6; i++) blades.push(new THREE.BoxGeometry(0.1, 2.8, 1).rotateY(0.6).translate(0, 2, 0).rotateX((i * Math.PI) / 3));
    const fan = new THREE.Mesh(merge(blades), m.steel);
    fan.position.set(fx + 0.7, 4.8, 0);
    k.group.add(fan);
    r.tick((t) => {
      fan.rotation.x = t * 1.7;
    });
    // milicyjne odgrodzenie
    for (const [x, z] of [[5.2, -5.6], [5.2, 5.6]] as const) {
      k.box(m.woodH, 0.1, 0.9, 0.1, x, 0, z);
      k.box(m.red, 0.05, 0.12, 0.6, x, 0.8, z);
      r.block(x, z, 0.3, 0.6);
    }
    sign(r, ['SZYB WENTYLACYJNY NR 4', 'MIEJSCE WYPADKU — NIE WCHODZIĆ'], 5.6, 1.2, r.c.w / 2 - 0.5, 4.4, -12, -Math.PI / 2, { bg: '#5e130c', glow: 0.6 });
  },

  infirmary(r) {
    const { k, m } = r;
    wainscot(r, m.tile, 2.5);
    for (const z of [-10, -6.4, 6.4, 10]) {
      const x = -11.6;
      for (const s of [-1, 1]) {
        for (const e of [-0.42, 0.42]) k.cyl(m.white, 0.03, 0.03, s < 0 ? 1.2 : 0.9, x + s * 1.05, s < 0 ? 0.6 : 0.45, z + e, { seg: 8 });
        k.cyl(m.white, 0.03, 0.03, 0.84, x + s * 1.05, s < 0 ? 1.2 : 0.9, z, { rx: Math.PI / 2, seg: 8 });
      }
      k.box(m.linen, 2.1, 0.22, 0.88, x, 0.42, z);
      k.box(m.linen, 0.42, 0.12, 0.7, x - 0.75, 0.64, z);
      k.box(m.cloth, 1.2, 0.05, 0.94, x + 0.4, 0.63, z);
      r.block(x, z, 2.4, 1);
    }
    table(r, 7.5, 7, 1.2, 2.6, 0, m.white);
    k.box(m.paper, 0.32, 0.02, 0.44, 7.3, 0.8, 6.8, { ry: -0.15 });
    k.cyl(m.brass, 0.1, 0.12, 0.03, 7.8, 0.82, 8, { seg: 14 });
    k.cyl(m.brass, 0.014, 0.014, 0.4, 7.8, 1, 8, { seg: 6 });
    k.cyl(m.green, 0.05, 0.17, 0.14, 7.8, 1.24, 8, { seg: 16, open: true });
    k.ball(m.bulb, 0.06, 7.8, 1.2, 8);
    // szafka z lekami
    k.box(m.white, 3, 2.1, 0.6, -4, 0, r.c.d / 2 - 0.9);
    k.box(m.glass, 2.8, 1.1, 0.04, -4, 0.9, r.c.d / 2 - 1.22);
    for (let i = 0; i < 12; i++) k.cyl(i % 3 ? m.rust : m.blue, 0.06, 0.06, 0.22, -5.2 + i * 0.22, 1.3 + (i % 2) * 0.4, r.c.d / 2 - 1.1, { seg: 8 });
    r.block(-4, r.c.d / 2 - 0.9, 3, 0.8);
    // okno, którego nie ma: namalowane na ścianie
    const view = r.signs.lit(
      'infirmary-window',
      canvas(256, 200, (ctx) => {
        const g = ctx.createLinearGradient(0, 0, 0, 200);
        g.addColorStop(0, '#8fb7c9');
        g.addColorStop(0.6, '#d9d2ae');
        g.addColorStop(0.61, '#5f7a4b');
        g.addColorStop(1, '#3d5636');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, 256, 200);
        ctx.fillStyle = '#3f3026';
        for (const x of [40, 190]) ctx.fillRect(x, 70, 6, 60);
        ctx.fillStyle = '#55703f';
        for (const x of [43, 193]) {
          ctx.beginPath();
          ctx.arc(x, 62, 28, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.strokeStyle = '#efe9d8';
        ctx.lineWidth = 12;
        ctx.strokeRect(6, 6, 244, 188);
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.moveTo(128, 6);
        ctx.lineTo(128, 194);
        ctx.moveTo(6, 90);
        ctx.lineTo(250, 90);
        ctx.stroke();
      }),
      0.5,
    );
    k.plane(view, 2.4, 1.9, 6, 2.6, r.c.d / 2 - 0.41, { ry: Math.PI });
    // parawan i kozetka
    for (const s of [-1, 0, 1]) k.box(m.linen, 0.95, 1.7, 0.04, -7.4 + s * 0.9, 0.15, 3.6, { ry: s * 0.35 });
    r.block(-7.4, 3.6, 2.9, 0.4);
    k.box(m.white, 1.2, 0.36, 0.03, 0, 4.7, r.c.d / 2 - 0.4);
    k.box(m.red, 0.5, 1.6, 0.05, 0, 3.6, r.c.d / 2 - 0.42);
    k.box(m.red, 1.6, 0.5, 0.05, 0, 4.15, r.c.d / 2 - 0.42);
  },

  canteen(r) {
    const { k, m } = r;
    wainscot(r, m.woodH, 1.5);
    for (const x of [-12, -6, 6, 12]) {
      for (const z of [4.6, 8.4, 12]) {
        k.box(m.woodH, 3.4, 0.06, 0.85, x, 0.74, z);
        for (const s of [-1.4, 1.4]) k.box(m.wood, 0.08, 0.74, 0.7, x + s, 0, z);
        for (const s of [-0.75, 0.75]) {
          k.box(m.woodH, 3.3, 0.05, 0.3, x, 0.44, z + s);
          for (const e of [-1.3, 1.3]) k.box(m.wood, 0.07, 0.44, 0.26, x + e, 0, z + s);
        }
        for (let i = 0; i < 4; i++) {
          k.cyl(m.white, 0.12, 0.08, 0.04, x - 1.2 + i * 0.8, 0.82, z + (i % 2 ? 0.2 : -0.2), { seg: 14 });
          k.cyl(m.steel, 0.04, 0.035, 0.1, x - 0.95 + i * 0.8, 0.85, z + (i % 2 ? 0.25 : -0.25), { seg: 10 });
        }
        r.block(x, z, 3.5, 1.8);
      }
    }
    // lada wydawcza i kuchnia
    k.box(m.tile, 9, 0.95, 0.9, 10, 0, -8.2);
    k.box(m.steel, 9.2, 0.05, 1.05, 10, 0.95, -8.2);
    for (let i = 0; i < 4; i++) {
      k.cyl(m.steel, 0.36, 0.34, 0.6, 7 + i * 1.7, 1.2, -12.6, { seg: 18 });
      k.cyl(m.steel, 0.38, 0.38, 0.04, 7 + i * 1.7, 1.52, -12.6, { seg: 18 });
    }
    k.box(m.white, 8, 0.88, 1.1, 10, 0, -12.6);
    k.box(m.steel, 0.5, 0.02, 0.36, 8.5, 1, -8.1);
    r.block(10, -8.2, 9.2, 1.05);
    r.block(10, -12.6, 8, 1.2);
    r.light(10, 1.8, -11.4, 0xff9a4a, 14, 9);
    // tablica jadłospisu
    for (const s of [-1.1, 1.1]) k.box(m.wood, 0.08, 2.1, 0.08, -9 + s, 0, -9);
    sign(r, ['PONIEDZIAŁEK 9 XI', 'ZUPA OGÓRKOWA', 'KASZA, SOS', 'KOMPOT Z SUSZU'], 2.1, 1.3, -9, 1.45, -8.94, 0, { bg: '#16231d', fg: '#e8e6da', border: '#6d4b2a', glow: 0.25 });
    r.block(-9, -9, 2.4, 0.3);
    sign(r, ['STOŁÓWKA', 'NIE ROZMAWIAJ O WODZIE'], 5, 1.1, 0, 4.4, r.c.d / 2 - 0.5, Math.PI, { bg: '#6a2a1a' });
  },

  hub(r) {
    const { k, m } = r;
    // żelazna gwiazda z nazwami stacji
    const star = new THREE.Shape();
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const rad = i % 2 ? 0.75 : i % 4 === 0 ? 2.5 : 1.5;
      if (i === 0) star.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
      else star.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
    }
    k.geo(m.brass, new THREE.ExtrudeGeometry(star, { depth: 0.18, bevelEnabled: false }).rotateX(-Math.PI / 2), mat4(0, 6.6, 0));
    k.cyl(m.iron, 0.07, 0.07, 4.2, 0, 8.8, 0);
    k.ball(m.bulb, 0.34, 0, 6.5, 0);
    r.light(0, 5.8, 0, SODIUM, 120, 34);
    // nastawnia na słupach
    const [tx, tz] = [14, -14];
    for (const a of [-1.8, 1.8]) for (const b of [-1.8, 1.8]) k.box(m.rust, 0.24, 3.4, 0.24, tx + a, 0, tz + b);
    k.box(m.woodH, 4.8, 0.2, 4.8, tx, 3.4, tz);
    k.box(m.wood, 4.4, 1, 4.4, tx, 3.6, tz);
    k.box(m.glass, 4.3, 1.1, 4.3, tx, 4.6, tz);
    k.box(m.iron, 5, 0.16, 5, tx, 5.7, tz);
    k.ball(m.bulb, 0.16, tx, 5.3, tz);
    for (let i = 0; i < 10; i++) k.box(m.woodH, 0.9, 0.06, 0.3, tx - 2.9 - i * 0.02, 0.34 * (i + 1), tz + 3.4 - i * 0.36);
    r.block(tx - 0.4, tz + 0.4, 5.6, 5.8);
    r.light(tx, 4.8, tz + 3, 0xffc880, 26, 14);
    // semafory
    for (const [x, z, on] of [[-8, -8, 1], [8, 8, 0], [-8, 8, 1], [9, -7, 0]] as const) {
      k.cyl(m.iron, 0.08, 0.1, 4.4, x, 2.2, z, { seg: 10 });
      k.box(m.black, 0.44, 1, 0.3, x, 3.7, z);
      k.ball(on ? m.bulbGreen : m.iron, 0.11, x, 3.95, z + 0.16);
      k.ball(on ? m.iron : m.bulbRed, 0.11, x, 4.4, z + 0.16);
      r.block(x, z, 0.5, 0.5);
    }
    // rząd dźwigni
    for (let i = 0; i < 8; i++) {
      k.box(m.steel, 0.06, 1.2, 0.05, -14 + i * 0.42, 0.2, 13, { rx: i % 3 === 0 ? 0.4 : -0.3 });
      k.ball(i % 2 ? m.red : m.blue, 0.06, -14 + i * 0.42, 1.42, 13 + (i % 3 === 0 ? 0.24 : -0.18));
    }
    k.box(m.iron, 3.8, 0.3, 0.7, -12.5, 0, 13);
    r.block(-12.5, 13, 3.9, 1);
    crates(r, -15, -15, 3, 4, 3, null);
    siding(r, -19, 7, 20, [10, 13, 16.5]);
    saltHeap(r, 20, 8.5, 2.6);
    saltHeap(r, 6.8, 19.5, 2.4);
    saltHeap(r, -7.5, -20, 2.3);
    for (const [x, z] of [[15, 14], [16, 15], [15.2, 15.4]] as const) {
      k.geo(m.blue, barrelGeometry(), mat4(x, 0, z));
      r.block(x, z, 0.7, 0.7);
    }
  },

  brine(r) {
    const { k, m } = r;
    const [x0, x1, hz] = [-18.5, -3.4, 12];
    const cx = (x0 + x1) / 2;
    // cembrowina, tafla, głębia
    k.box(m.concrete, x1 - x0, 0.7, 0.5, cx, 0, hz);
    k.box(m.concrete, x1 - x0, 0.7, 0.5, cx, 0, -hz);
    k.box(m.concrete, 0.5, 0.7, hz * 2 + 0.5, x0, 0, 0);
    k.box(m.concrete, 0.5, 0.7, hz * 2 + 0.5, x1, 0, 0);
    const water = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0 - 0.5, hz * 2 - 0.5, 30, 46).rotateX(-Math.PI / 2), m.brine);
    water.position.set(cx, 0.5, 0);
    k.group.add(water);
    const p = water.geometry.attributes.position as THREE.BufferAttribute;
    r.tick((t) => {
      for (let i = 0; i < p.count; i++) p.setY(i, Math.sin(p.getX(i) * 1.1 + t * 0.9) * 0.018 + Math.sin(p.getZ(i) * 0.8 - t * 0.7) * 0.022);
      p.needsUpdate = true;
      water.geometry.computeVertexNormals();
    });
    r.block(cx, 0, x1 - x0 + 0.5, hz * 2 + 0.5);
    r.light(cx, 1.9, 5, 0x6fd6bd, 46, 20);
    for (let i = 0; i < 26; i++) {
      const a = r.rnd();
      const s = 0.25 + r.rnd() * 0.5;
      const edge = i % 2 ? hz - 0.6 : -hz + 0.6;
      k.geo(m.crystal, crystalGeometry(), mat4(x0 + 0.6 + a * (x1 - x0 - 1.2), 0.45, edge, r.rnd() * 6, s * 0.3, s * 1.5, s * 0.3, (r.rnd() - 0.5) * 0.7, (r.rnd() - 0.5) * 0.7));
    }
    // wodowskaz: stara kreska z 1962 i dzisiejsza
    k.box(m.white, 0.3, 3, 0.06, -4.2, 0.4, -9);
    for (let i = 0; i < 14; i++) k.box(i === 11 ? m.red : m.black, i % 5 ? 0.12 : 0.26, 0.03, 0.02, -4.2, 0.6 + i * 0.2, -8.95);
    // panwie warzelnicze i beczki
    for (const z of [-13, 12.5]) {
      k.box(m.rust, 6, 0.5, 3, 12, 0.5, z);
      k.box(m.linen, 5.7, 0.06, 2.7, 12, 0.97, z);
      for (const s of [-2.6, 2.6]) k.box(m.concrete, 0.5, 0.5, 2.8, 12 + s, 0, z);
      r.block(12, z, 6.1, 3.1);
    }
    for (const [x, z] of [[6.2, 15.5], [7, 16.2], [6.9, 15.1], [18, -8]] as const) {
      k.geo(m.blue, barrelGeometry(), mat4(x, 0, z));
      r.block(x, z, 0.7, 0.7);
    }
    for (const z of [-15.5, 15.5]) k.cyl(m.rust, 0.3, 0.3, r.c.w - 2, 0, 6, z, { rz: Math.PI / 2 });
    sign(r, ['UBYTEK 14 IV 1962: 800 m³', 'PRZYCZYNA: PAROWANIE'], 5.4, 1.2, -11, 4.4, -r.c.d / 2 + 0.5, 0, { bg: '#1c3a35' });
  },

  workshop(r) {
    const { k, m } = r;
    // ── wagonik nr 14 na kozłach: bez lampy, z zaschniętą krwią
    const [cx, cz] = [8, -7.2];
    const cart = cartBody(false);
    cart.group.position.set(cx, 0.42, cz);
    cart.group.rotation.y = Math.PI / 2;
    k.group.add(cart.group);
    for (const s of [-0.75, 0.75]) {
      k.box(m.woodH, 0.2, 0.18, 1.5, cx + s, 0.42, cz);
      for (const e of [-0.6, 0.6]) k.box(m.wood, 0.14, 0.44, 0.14, cx + s, 0, cz + e);
    }
    // zacieki pod rzędem nitów i plama, której nie domyto z posadzki
    const stain = (n: number, rough: number): THREE.ShapeGeometry => {
      const pts: THREE.Vector2[] = [];
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const d = 0.5 * (1 - r.rnd() * rough);
        pts.push(new THREE.Vector2(Math.cos(a) * d, Math.sin(a) * d));
      }
      return new THREE.ShapeGeometry(new THREE.Shape().setFromPoints(pts));
    };
    for (const [dx, y, w, h] of [[-0.5, 1.62, 0.44, 0.13], [-0.36, 1.46, 0.045, 0.42], [-0.46, 1.5, 0.03, 0.3], [-0.6, 1.53, 0.035, 0.22], [-0.2, 1.63, 0.16, 0.08]] as const) {
      k.geo(m.blood, stain(16, 0.45), mat4(cx + dx, y, cz + 0.655, 0, w, h, 1, -0.1));
    }
    k.geo(m.blood, stain(30, 0.4).rotateX(-Math.PI / 2), mat4(cx - 0.4, 0.012, cz + 0.8, 0.4, 0.8, 1, 0.45));
    for (let i = 0; i < 7; i++) k.geo(m.blood, stain(9, 0.4).rotateX(-Math.PI / 2), mat4(cx - 1.1 + r.rnd() * 1.3, 0.012, cz + 0.8 + r.rnd() * 0.7, i, 0.09, 1, 0.07));
    sign(r, ['NR 14', 'DO KASACJI'], 0.8, 0.4, cx + 0.45, 1.36, cz + 0.68, 0, { bg: '#d6c79a', fg: '#7a1510', border: '#7a1510', glow: 0.2 });
    r.block(cx, cz, 2.7, 1.6);
    r.light(cx, 4.2, cz + 1.5, SODIUM, 40, 14);
    // ── kuźnia
    const [fx, fz] = [16, 11];
    k.box(m.concrete, 4, 1, 2.6, fx, 0, fz);
    k.box(m.ember, 2, 0.06, 1.3, fx, 1, fz);
    for (let i = 0; i < 24; i++) k.geo(i % 3 ? m.black : m.ember, new THREE.DodecahedronGeometry(0.09 + r.rnd() * 0.09, 0), mat4(fx + (r.rnd() - 0.5) * 2.2, 1.06, fz + (r.rnd() - 0.5) * 1.4));
    k.cyl(m.iron, 0.5, 1.6, 1.5, fx, 3.4, fz, { seg: 4, ry: Math.PI / 4 });
    k.cyl(m.iron, 0.4, 0.4, r.c.height - 4, fx, 4 + (r.c.height - 4) / 2, fz);
    r.block(fx, fz, 4.1, 2.7);
    r.light(fx - 0.6, 1.9, fz - 1.4, 0xff6a24, 40, 15);
    k.cyl(m.wood, 0.42, 0.46, 0.6, 12, 0.3, 9.6, { seg: 12 });
    k.box(m.iron, 0.9, 0.2, 0.3, 12, 0.72, 9.6);
    k.box(m.iron, 0.4, 0.14, 0.24, 12, 0.6, 9.6);
    k.cyl(m.iron, 0.02, 0.14, 0.4, 12.6, 0.82, 9.6, { rz: -Math.PI / 2, seg: 10 });
    r.block(12.1, 9.6, 1.4, 1);
    // ── stół warsztatowy, tokarka, koła
    table(r, -9, r.c.d / 2 - 1.5, 9, 1.2);
    for (let i = 0; i < 16; i++) k.box(i % 2 ? m.steel : m.iron, 0.06, 0.3 + (i % 4) * 0.12, 0.04, -13 + i * 0.55, 1.7, r.c.d / 2 - 0.42);
    k.box(m.woodH, 9.4, 1.4, 0.06, -9, 1.5, r.c.d / 2 - 0.38);
    k.box(m.green, 3.6, 0.9, 0.9, -10, 0, -13);
    k.cyl(m.steel, 0.3, 0.3, 0.7, -11.2, 1.2, -13, { rz: Math.PI / 2 });
    k.cyl(m.steel, 0.06, 0.06, 2.2, -9.8, 1.2, -13, { rz: Math.PI / 2 });
    k.box(m.green, 0.5, 0.6, 0.6, -8.6, 0.9, -13);
    r.block(-10, -13, 3.8, 1.1);
    for (let i = 0; i < 9; i++) k.geo(m.iron, wheelGeometry(1), mat4(-3.5 + i * 0.16, 0.24, -15.5, 0));
    r.block(-2.9, -15.5, 1.8, 0.6);
    for (const x of [2, 5]) for (const s of [-GAUGE, GAUGE]) k.box(m.rail, 2.6, 0.1, 0.07, x, 0.06, 15 + s);
    sign(r, ['WARSZTAT WAGONIKÓW', 'KTO PSUJE, TEN PCHA'], 5.6, 1.2, r.c.w / 2 - 0.5, 4.6, 0, -Math.PI / 2);
  },

  seal_1962(r) {
    const { k, m } = r;
    const x = -r.c.w / 2 + 0.7;
    // betonowa gródź z odciskami szalunku
    k.box(m.concrete, 1.5, 7.4, 14, x, 0, 0);
    for (let i = 0; i < 8; i++) k.box(m.concrete, 1.56, 0.05, 14.04, x, 0.9 * (i + 1), 0);
    for (let i = 0; i < 7; i++) k.cyl(m.rust, 0.03, 0.03, 0.7, x + 0.95, 1.2 + (i % 3) * 2.1, -6.4 + i * 2.1, { rz: Math.PI / 2 - 0.3, seg: 6 });
    const slab = canvas(512, 640, (ctx) => {
      ctx.fillStyle = '#8b877c';
      ctx.fillRect(0, 0, 512, 640);
      const rr = makeRng(1962);
      for (let i = 0; i < 900; i++) {
        ctx.fillStyle = `rgba(${rr() > 0.5 ? '255,255,245' : '20,16,10'},${0.03 + rr() * 0.08})`;
        ctx.fillRect(rr() * 512, rr() * 640, 1 + rr() * 9, 1 + rr() * 5);
      }
      const carve = (text: string, y: number, size: number): void => {
        ctx.font = `700 ${size}px Georgia, serif`;
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(255,250,235,0.55)';
        ctx.fillText(text, 257.5, y + 1.8);
        ctx.fillStyle = '#26211a';
        ctx.fillText(text, 256, y);
      };
      carve('14 KWIETNIA 1962', 62, 36);
      MINE_1962_NAMES.forEach((name, i) => carve(name, 124 + i * 42, 30));
      carve('ZAWAŁ. SIŁA WYŻSZA.', 612, 22);
      // ktoś przekreślił dwa ostatnie słowa gwoździem
      ctx.strokeStyle = '#d8d2c2';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(128, 608);
      ctx.lineTo(388, 598);
      ctx.stroke();
    });
    k.plane(r.signs.lit('seal-1962', slab, 0.26), 4.4, 5.5, x + 0.8, 3.7, 0, { ry: Math.PI / 2 });
    r.block(x, 0, 1.7, 14.2);
    // znicze i wieniec dyrektora
    for (let i = 0; i < 11; i++) {
      const z = -2.6 + i * 0.52;
      k.cyl(i % 2 ? m.red : m.yellow, 0.07, 0.06, 0.2, x + 1.35, 0.1, z, { seg: 10 });
      k.ball(m.bulb, 0.035, x + 1.35, 0.24, z, 1.7);
    }
    r.light(x + 2.2, 0.9, 0, 0xff9b45, 22, 12);
    k.ring(m.green, 0.5, 0.11, x + 1.0, 0.62, 4, { ry: Math.PI / 2, rx: -0.2 });
    k.box(m.red, 0.03, 0.12, 0.9, x + 1.12, 0.3, 4);
    // odkuty narożnik i ślady roboty
    k.box(m.void, 0.06, 1.5, 1.3, x + 0.78, 0, 6);
    rubble(r, x + 2.4, 8.6, 3, 3.2, 1.1);
    rubble(r, 11, 11, 7, 6, 2.4);
    rubble(r, 12, -11, 5, 6, 2);
    for (let i = 0; i < 4; i++) k.box(m.wood, 0.24, 5.4, 0.24, 8 + i * 0.5, 0.2, 9 - i, { rz: 0.5 - i * 0.12, ry: i });
    sign(r, ['PRZEJŚCIE WZBRONIONE', 'ZAWAŁ 1962 — GROZI ŚMIERCIĄ'], 5.4, 1.2, -9, 5, -r.c.d / 2 + 0.5, 0, { bg: '#7d1a10', glow: 0.55 });
  },

  old_workings(r) {
    const { k, m } = r;
    // dziesięć lamp w równym rzędzie
    k.box(m.woodH, 0.7, 0.12, 9.4, -10.8, 0.5, -4);
    for (const z of [-8, -4, 0]) k.box(m.wood, 0.5, 0.5, 0.2, -10.8, 0, z);
    for (let i = 0; i < 10; i++) {
      const z = -8.2 + i * 0.93;
      k.cyl(m.brass, 0.09, 0.11, 0.2, -10.8, 0.72, z, { seg: 12 });
      k.cyl(m.brass, 0.05, 0.08, 0.1, -10.8, 0.87, z, { seg: 12 });
      k.cyl(m.steel, 0.12, 0.04, 0.06, -10.7, 0.88, z, { rz: -Math.PI / 2, seg: 14 });
      k.ring(m.iron, 0.09, 0.01, -10.8, 1.02, z);
      if (i === 5) k.ball(m.bulb, 0.03, -10.65, 0.88, z);
    }
    r.block(-10.8, -4, 0.9, 9.6);
    r.light(-9.6, 1.4, -4, 0xffb866, 20, 12);
    // hełmy i kilofy na ścianie zachodniej
    for (let i = 0; i < 10; i++) k.geo(m.rust, new THREE.SphereGeometry(0.16, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), mat4(-19.2, 1.7, -8.2 + i * 0.93, 0, 1, 0.9, 1.2, 0, -1.2));
    // legowisko Kazimierza
    k.box(m.woodH, 2.2, 0.3, 1.1, 8, 0.1, 11.4);
    k.box(m.cloth, 2.1, 0.16, 1.05, 8, 0.4, 11.4);
    k.box(m.linen, 0.5, 0.14, 0.7, 7.1, 0.54, 11.4);
    r.block(8, 11.4, 2.3, 1.3);
    k.cyl(m.iron, 0.34, 0.34, 0.7, 10.4, 0.45, 9.6);
    k.cyl(m.iron, 0.08, 0.08, 4.4, 10.4, 2.9, 9.6, { seg: 10 });
    k.box(m.ember, 0.3, 0.16, 0.03, 10.4, 0.34, 9.25);
    r.block(10.4, 9.6, 0.8, 0.8);
    r.light(9.8, 1, 8.4, 0xff8a3c, 20, 11);
    crates(r, 12.6, 12.4, 2, 2, 2, null);
    // wyszlifowane kryształy, zapłata za smalec
    for (let i = 0; i < 14; i++) k.geo(m.crystal, crystalGeometry(), mat4(5.6 + (i % 7) * 0.26, 0.02, 13.4 + Math.floor(i / 7) * 0.3, i, 0.05, 0.22 + (i % 3) * 0.05, 0.05));
    // połamana obudowa i zawały po kątach
    for (const [x, z, a] of [[-14, 9, 0.6], [-9, 14, -0.4], [6, -13, 0.5], [13, -9, -0.7], [-15, -13, 0.3]] as const) {
      k.cyl(m.wood, 0.16, 0.18, 6, x, 2.4, z, { rz: a, rx: a * 0.5, seg: 9 });
      r.block(x, z, 1.1, 1.1);
    }
    rubble(r, -15.5, 14.5, 7, 7, 3);
    rubble(r, 14.5, -14.5, 8, 7, 3.2);
    rubble(r, -15, -15.5, 6, 5, 2);
    // kreski dni na ścianie
    for (let i = 0; i < 75; i++) k.box(m.linen, 0.025, i % 5 === 4 ? 0.03 : 0.34, 0.02, -7 + (i % 25) * 0.17 + Math.floor((i % 25) / 5) * 0.12, 2.6 - Math.floor(i / 25) * 0.55, r.c.d / 2 - 0.36);
    k.box(m.woodH, 5.6, 1.9, 0.05, -4.6, 1.2, r.c.d / 2 - 0.4);
  },

  pipeline(r) {
    const { k, m } = r;
    const reach = r.c.d / 2;
    for (const [z0, z1] of [[-reach + 0.5, -4.4], [6.4, reach - 0.5]] as const) {
      const mid = (z0 + z1) / 2;
      const len = z1 - z0;
      k.cyl(m.rust, 1.05, 1.05, len, 13.4, 1.6, mid, { rx: Math.PI / 2, seg: 26 });
      k.cyl(m.green, 0.7, 0.7, len, 15.2, 3.6, mid, { rx: Math.PI / 2, seg: 22 });
      for (let z = z0 + 1; z < z1; z += 2.6) {
        k.cyl(m.iron, 1.25, 1.25, 0.18, 13.4, 1.6, z, { rx: Math.PI / 2, seg: 26 });
        k.cyl(m.iron, 0.86, 0.86, 0.14, 15.2, 3.6, z, { rx: Math.PI / 2, seg: 22 });
        k.box(m.concrete, 2, 0.6, 0.5, 13.4, 0, z + 1.2);
      }
      r.block(14.4, mid, 4.6, len);
    }
    // pancerne drzwi
    const dx = r.c.w / 2 - 0.7;
    k.box(m.concrete, 1.1, 7, 8.4, dx, 0, 1);
    k.cyl(m.steel, 2.6, 2.6, 0.5, dx - 0.7, 3, 1, { rz: Math.PI / 2, seg: 36 });
    k.ring(m.yellow, 2.65, 0.12, dx - 0.86, 3, 1, { ry: Math.PI / 2 });
    k.ring(m.steel, 0.8, 0.07, dx - 1.2, 3, 1, { ry: Math.PI / 2 });
    for (let i = 0; i < 4; i++) k.cyl(m.steel, 0.045, 0.045, 1.6, dx - 1.2, 3, 1, { rx: (i * Math.PI) / 4, seg: 8 });
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      k.cyl(m.iron, 0.1, 0.1, 0.16, dx - 1, 3 + Math.cos(a) * 2.2, 1 + Math.sin(a) * 2.2, { rz: Math.PI / 2, seg: 6 });
    }
    sign(r, ['04'], 1.7, 0.9, dx - 1, 6.3, 1, -Math.PI / 2, { bg: '#e2dcc4', fg: '#16140f', border: '#16140f', glow: 0.6 });
    r.block(dx - 0.4, 1, 2.2, 8.4);
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 9), m.bulbRed);
    beacon.position.set(dx - 0.7, 6.4, 3.4);
    k.group.add(beacon);
    r.tick((t) => {
      beacon.visible = t % 1.6 < 0.8;
    });
    r.light(dx - 2, 6, 1, 0xff5a3c, 26, 14);
    // zawór bez numeru
    k.cyl(m.rust, 0.34, 0.34, 1.3, 10.6, 0.65, 4.4);
    k.cyl(m.iron, 0.5, 0.5, 0.12, 10.6, 1.34, 4.4);
    k.ring(m.red, 0.5, 0.05, 10.6, 1.62, 4.4, { rx: Math.PI / 2 });
    for (let i = 0; i < 3; i++) k.box(m.red, 0.98, 0.05, 0.05, 10.6, 1.6, 4.4, { ry: (i * Math.PI) / 3 });
    k.cyl(m.rust, 0.24, 0.24, 2.2, 11.8, 0.5, 5.4, { rz: Math.PI / 2, ry: 0.6 });
    r.block(10.6, 4.4, 1.1, 1.1);
    crates(r, -10.5, 10.5, 3, 3, 3, r.signs.of(['RDZENIE', 'ODB. O-04'], 2.3, { bg: '#b8a77c', fg: '#1c1a14', border: '#1c1a14', glow: 0.1 }));
    crates(r, -10.5, -10.5, 4, 2, 2, r.signs.of(['RDZENIE', 'ODB. O-04'], 2.3, { bg: '#b8a77c', fg: '#1c1a14', border: '#1c1a14', glow: 0.1 }));
  },

  lab(r) {
    const { k, m } = r;
    wainscot(r, m.tile, 2.2);
    // regały z rdzeniami: poziome walce soli
    const cores = (x: number, y: number, z: number): void => {
      for (let i = 0; i < 24; i++) {
        const rad = 0.09;
        k.cyl(r.rnd() > 0.35 ? m.linen : r.rnd() > 0.5 ? m.crystal : m.rust, rad, rad, 0.62, x - 4.6 + i * 0.4, y + rad, z, { rx: Math.PI / 2, seg: 9 });
        if (i % 3) k.cyl(m.linen, rad, rad, 0.62, x - 4.4 + i * 0.4, y + rad * 2.75, z, { rx: Math.PI / 2, seg: 9 });
      }
    };
    for (const z of [7.6, 11, 14.4, -8, -11.4, -14.8]) shelf(r, -10, z, 9.8, cores);
    // stół badawczy z głowicą „odsłuchu soli”
    table(r, 7, 8.7, 4.4, 1.4, 0, m.white);
    k.box(m.steel, 0.9, 0.36, 0.6, 6, 0.8, 8.8);
    k.cyl(m.crystal, 0.1, 0.1, 0.7, 7.3, 0.96, 8.8, { rz: Math.PI / 2, seg: 14 });
    for (const s of [-0.3, 0.3]) k.box(m.iron, 0.06, 0.2, 0.3, 7.3 + s, 0.8, 8.8);
    k.box(m.brass, 0.05, 0.32, 0.05, 7.3, 1.06, 8.8);
    recorder(r, 8.5, 0.8, 8.7);
    k.box(m.black, 0.5, 0.34, 0.03, 6, 1.25, 8.6, { rx: -0.2 });
    // telefon
    table(r, 6, -10.6, 1.6, 0.9);
    k.box(m.black, 0.26, 0.12, 0.22, 6, 0.8, -10.6);
    k.cyl(m.black, 0.04, 0.04, 0.26, 6, 0.97, -10.6, { rz: Math.PI / 2, seg: 8 });
    safe(r, 12, -11.2, m.white);
    // dygestorium
    k.box(m.white, 1.1, 0.9, 6, 17.4, 0, 6);
    k.box(m.glass, 1, 1.4, 5.8, 17.4, 0.9, 6);
    k.box(m.white, 1.2, 0.5, 6.1, 17.4, 2.3, 6);
    for (let i = 0; i < 7; i++) k.cyl(i % 2 ? m.brine : m.glass, 0.03, 0.12, 0.3, 17.2, 1.05, 3.6 + i * 0.75, { seg: 12 });
    r.block(17.4, 6, 1.3, 6.2);
    sign(r, ['PRÓBKI SPECJALNE', 'NIE ODTWARZAĆ'], 3.2, 0.8, 12, 3.2, -r.c.d / 2 + 0.45, 0, { bg: '#d9d3bc', fg: '#8a1a10', border: '#8a1a10', glow: 0.35 });
  },

  cavern(r) {
    const { k, m } = r;
    // wielkie kryształy: gniazda po kątach, wszystkie z dala od toru
    const nest = (x: number, z: number, n: number, big: number): void => {
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + r.rnd();
        const lean = i === 0 ? 0.08 : 0.32 + r.rnd() * 0.42;
        const h = i === 0 ? big : big * (0.35 + r.rnd() * 0.45);
        const rad = i === 0 ? big * 0.1 : big * (0.035 + r.rnd() * 0.04);
        const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(Math.sin(a), 0, -Math.cos(a)), -lean);
        const base = new THREE.Vector3(x + Math.cos(a) * (i === 0 ? 0 : 1.1), -0.25, z + Math.sin(a) * (i === 0 ? 0 : 1.1));
        k.geo(m.crystal, crystalGeometry(), new THREE.Matrix4().compose(base, q, new THREE.Vector3(rad, h, rad)));
      }
      r.block(x, z, 4.4, 4.4);
    };
    nest(-14, -12, 11, 14.5);
    nest(15, -13, 10, 12.5);
    nest(16, 11, 11, 14);
    nest(-15, 12, 9, 11);
    nest(-22.5, 0, 7, 7.5);
    nest(22.5, -1, 7, 8);
    nest(-8.5, -20.5, 6, 6);
    nest(9.5, 20.5, 6, 6.5);
    // stropowe
    for (let i = 0; i < 26; i++) {
      const x = (r.rnd() - 0.5) * 46;
      const z = (r.rnd() - 0.5) * 42;
      const h = 1.4 + r.rnd() * 3.4;
      k.geo(m.crystal, crystalGeometry(), mat4(x, r.c.height + 0.1, z, r.rnd() * 6, h * 0.11, h, h * 0.11, Math.PI + (r.rnd() - 0.5) * 0.5));
    }
    r.light(-14, 3.2, -7.5, 0xa9e4dc, 90, 30);
    r.light(15.5, 3.4, 6, 0xffc27a, 110, 32);
    r.light(14, 4, -8, 0xa9e4dc, 80, 28);
    r.light(-14, 3, 7.6, 0xffb868, 90, 30);
    // obóz Wandy po ocaleniu: koc, manierka, bandaże
    k.box(m.cloth, 2, 0.06, 1.1, 8, 0.01, -16, { ry: 0.3 });
    k.cyl(m.steel, 0.09, 0.09, 0.24, 9.2, 0.12, -15.6);
    k.cyl(m.linen, 0.06, 0.06, 0.1, 8.8, 0.05, -15.1, { rx: Math.PI / 2 });
    // wylot kanału wentylacyjnego
    k.box(m.void, 1.7, 1.2, 0.06, 12, 0.6, -r.c.d / 2 + 0.42);
    for (const s of [-0.95, 0.95]) k.box(m.wood, 0.2, 1.5, 0.2, 12 + s, 0.4, -r.c.d / 2 + 0.5);
    k.box(m.woodH, 2.2, 0.2, 0.22, 12, 1.85, -r.c.d / 2 + 0.5);
    sign(r, ['POZIOM -120 m', 'DALEJ TYLKO SÓL'], 5, 1.2, -13, 4.6, r.c.d / 2 - 0.5, Math.PI);
  },

  vault(r) {
    const { k, m } = r;
    wainscot(r, m.woodH, 1.2);
    // biurko z magnetofonem
    k.box(m.woodH, 3.8, 0.1, 1.7, 0, 0.72, -8);
    for (const s of [-1.35, 1.35]) k.box(m.wood, 0.9, 0.72, 1.5, s, 0, -8);
    recorder(r, 0, 0.82, -7.9);
    k.box(m.paper, 0.5, 0.02, 0.36, -1, 0.82, -7.7, { ry: 0.25 });
    k.box(m.paper, 0.5, 0.03, 0.36, -1.2, 0.84, -8.1, { ry: -0.12 });
    k.cyl(m.white, 0.05, 0.045, 0.12, 0.9, 0.88, -7.6);
    k.cyl(m.brass, 0.04, 0.13, 0.05, 1.5, 0.84, -8.2);
    k.cyl(m.brass, 0.015, 0.015, 0.46, 1.5, 1.08, -8.2, { seg: 6 });
    k.cyl(m.green, 0.05, 0.2, 0.16, 1.36, 1.34, -8.1, { rz: 0.35 });
    k.ball(m.bulb, 0.07, 1.33, 1.27, -8.08);
    r.light(1.1, 1.75, -7.4, 0xffcf86, 20, 11);
    r.block(0, -8, 3.9, 1.8);
    k.box(m.woodH, 0.56, 0.06, 0.54, 0.2, 0.46, -10.1);
    k.box(m.woodH, 0.56, 0.6, 0.06, 0.2, 0.5, -10.4);
    for (const a of [-0.22, 0.22]) for (const b of [-0.22, 0.22]) k.box(m.wood, 0.05, 0.46, 0.05, 0.2 + a, 0, -10.1 + b);
    r.block(0.2, -10.2, 0.7, 0.8);
    safe(r, 10, -11.2, m.green);
    // prawdziwy plan z komorą, której nie ma w urzędzie
    wallMap(r, true, 5.4, 0, 3.8, -r.c.d / 2 + 0.6, 0);
    // regały z mapami w tubach
    const tubes = (x: number, y: number, z: number): void => {
      for (let i = 0; i < 20; i++) k.cyl(i % 4 ? m.paper : m.linen, 0.07, 0.07, 0.66, x - 3.6 + i * 0.38, y + 0.08 + (i % 2) * 0.13, z, { rx: Math.PI / 2, seg: 8 });
    };
    for (const z of [-13, -6, 6, 13]) shelf(r, -13.4, z, 7.8, tubes);
    for (const z of [6, 13]) shelf(r, 13.4, z, 7.8, tubes);
    // teodolit na trójnogu
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      k.cyl(m.woodH, 0.025, 0.03, 1.5, 7 + Math.cos(a) * 0.32, 0.7, 5 + Math.sin(a) * 0.32, { rz: Math.cos(a) * 0.42, rx: -Math.sin(a) * 0.42, seg: 6 });
    }
    k.cyl(m.brass, 0.1, 0.12, 0.12, 7, 1.44, 5);
    k.cyl(m.brass, 0.05, 0.065, 0.42, 7, 1.62, 5, { rx: Math.PI / 2 - 0.12 });
    k.ring(m.brass, 0.13, 0.015, 7, 1.6, 5, { ry: Math.PI / 2 });
    r.block(7, 5, 1, 1);
    // geofony w skrzynkach i kabel z Hali Pomp
    crates(r, 14.5, -5.5, 2, 3, 2, r.signs.of(['GEOFON', 'HALA POMP'], 2.3, { bg: '#b8a77c', fg: '#1c1a14', border: '#1c1a14', glow: 0.1 }));
    sign(r, ['KM 5,3 · KONIEC TORU', 'PROSZĘ PUKAĆ'], 5, 1.1, r.c.w / 2 - 0.5, 4.6, 0, -Math.PI / 2);
  },
};

// ─────────────────────────────────────────────────────────────────────────────
//  Kopalnia
// ─────────────────────────────────────────────────────────────────────────────

export function buildGiantMine(def: InteriorDef): GiantMineHandle {
  const group = new THREE.Group();
  group.name = 'interior-kopalnia-s47';
  group.userData.live = true;
  const m = makeMaterials();
  const signs = new Signs();
  const rnd = makeRng(19870911);
  const sectors = new Sectors();
  const colliders: InteriorCollider[] = [];
  const points: LightPoint[] = [];
  const zones: Zone[] = [];
  const rects = layoutRects();
  const rails = railInfo();
  const block = (minX: number, maxX: number, minZ: number, maxZ: number): void => {
    colliders.push({ minX, maxX, minZ, maxZ });
  };

  // ── 1. Ściany i nadproża ───────────────────────────────────────────────────
  for (const w of layoutWalls(rects)) {
    const len = w.to - w.from;
    const n = Math.max(1, Math.round(len / MODULE));
    const step = len / n;
    const h = w.y1 - w.y0;
    const ry = w.alongX ? (w.inward === 1 ? 0 : Math.PI) : (w.inward * Math.PI) / 2;
    for (let i = 0; i < n; i++) {
      const at = w.from + step * (i + 0.5);
      const flip = rnd() > 0.5; // ten sam płat do góry nogami daje inną skałę
      sectors.add('wall', mat4(w.alongX ? at : w.at, flip ? w.y1 : w.y0, w.alongX ? w.at : at, ry, step, h, 0.75 + rnd() * 0.45, 0, flip ? Math.PI : 0));
    }
    if (w.y0 > 0) continue;
    const a = w.inward === 1 ? w.at - WALL_THICK : w.at - WALL_INSET;
    const b = w.inward === 1 ? w.at + WALL_INSET : w.at + WALL_THICK;
    if (w.alongX) block(w.from, w.to, a, b);
    else block(a, b, w.from, w.to);
  }

  // ── 2. Podłogi i stropy ────────────────────────────────────────────────────
  const slab = (x0: number, x1: number, z0: number, z1: number, h: number): void => {
    const nx = Math.max(1, Math.round((x1 - x0) / MODULE));
    const nz = Math.max(1, Math.round((z1 - z0) / MODULE));
    const sx = (x1 - x0) / nx;
    const sz = (z1 - z0) / nz;
    for (let i = 0; i < nx; i++) {
      for (let j = 0; j < nz; j++) {
        const x = x0 + sx * (i + 0.5);
        const z = z0 + sz * (j + 0.5);
        sectors.add('floor', mat4(x, 0, z, 0, sx, 1, sz));
        // płat leży lokalnie w XY z wypukłością +Z; po obrocie o +90° wokół X patrzy w dół
        const flip = rnd() > 0.5;
        sectors.add('ceil', mat4(x, h, flip ? z + sz / 2 : z - sz / 2, flip ? Math.PI : 0, sx, sz, 1.1 + rnd() * 0.5, Math.PI / 2));
      }
    }
  };
  for (const r of rects) {
    if (r.chamber) {
      slab(r.minX, r.maxX, r.minZ, r.maxZ, r.h);
      continue;
    }
    for (const [a, b] of clearSpans(r, rects, 0, true)) {
      if (r.alongX) slab(a, b, r.minZ, r.maxZ, r.h);
      else slab(r.minX, r.maxX, a, b, r.h);
    }
  }

  // ── 3. Obudowa, instalacje i lampy chodników ──────────────────────────────
  const lampAt = (x: number, y: number, z: number): void => {
    sectors.add('lamp', mat4(x, y, z));
    sectors.add('bulb', mat4(x, y - 0.06, z));
  };
  for (const r of rects) {
    if (r.chamber) continue;
    const mid = r.alongX ? (r.minZ + r.maxZ) / 2 : (r.minX + r.maxX) / 2;
    const hw = (r.alongX ? r.maxZ - r.minZ : r.maxX - r.minX) / 2;
    const ry = r.alongX ? 0 : Math.PI / 2;
    /** Punkt chodnika: `s` wzdłuż osi, `o` w bok od osi. */
    const at = (s: number, y: number, o: number, turn = 0, sx = 1, sy = 1, sz = 1, rx = 0, rz = 0): THREE.Matrix4 =>
      mat4(r.alongX ? s : mid + o, y, r.alongX ? mid + o : s, ry + turn, sx, sy, sz, rx, rz);
    for (const [a, b] of clearSpans(r, rects, 0.8, false)) {
      const len = b - a;
      const n = Math.max(1, Math.round(len / MODULE));
      const step = len / n;
      for (let i = 0; i <= n; i++) {
        const s = a + step * i;
        for (const e of [-1, 1]) {
          sectors.add('post', at(s, 0, e * (hw - 0.17), rnd() * 6, 1, r.h - 0.42, 1));
          // zastrzał pod belką
          sectors.add('brace', at(s, r.h - 0.86, e * (hw - 0.62), Math.PI / 2, 1, 1, 1, 0, (r.alongX ? 1 : -1) * e * -0.79));
        }
        sectors.add('beam', at(s, r.h - 0.42, 0, Math.PI / 2, hw * 2 - 0.02, 1, 1));
        if (i === n) break;
        sectors.add('cable', at(s + step / 2, 3.62, hw - 0.36, 0, step));
        sectors.add('cable', at(s + step / 2, 3.5, hw - 0.36, 0, step));
        sectors.add('pipe', at(s + step / 2, 3.3, -(hw - 0.42), 0, step));
        // kryształy przy spągu
        if (rnd() < 0.55) {
          const side = rnd() > 0.5 ? 1 : -1;
          const u = s + step * (0.2 + rnd() * 0.6);
          for (let c = 0; c < 3; c++) {
            const h = 0.3 + rnd() * 0.75;
            sectors.add('crystal', at(u + (c - 1) * 0.24, -0.05, side * (hw - 0.12 - rnd() * 0.1), rnd() * 6, h * 0.16, h, h * 0.16, (rnd() - 0.5) * 0.8, (rnd() - 0.5) * 0.8));
          }
        }
      }
      // lampy: równy rytm, co druga oprawa wygaszona
      const lamps = Math.max(1, Math.round(len / LAMP_STEP));
      const gap = len / lamps;
      for (let i = 0; i < lamps; i++) {
        const s = a + gap * (i + 0.5);
        const x = r.alongX ? s : mid;
        const z = r.alongX ? mid : s;
        lampAt(x, r.h - 1.1, z);
        if (i > 0) sectors.add('lamp', at(s - gap / 2, r.h - 1.1, 0));
        points.push({ x, y: r.h - 1.35, z, color: SODIUM, power: 62, range: 32, fault: rnd() < 0.12 ? 0.2 + rnd() : 0 });
        // co kilka lamp: skrzynie albo beczki porzucone pod ścianą
        if (i % 3 === 1) {
          const side = rnd() > 0.5 ? 1 : -1;
          const u = s + 3 + rnd() * 5;
          if (u > b - 4) continue;
          const o = side * (hw - 0.95);
          if (rnd() > 0.5) {
            sectors.add('crate', at(u, 0, o, (rnd() - 0.5) * 0.2));
            sectors.add('crate', at(u + 0.1, 0.63, o, (rnd() - 0.5) * 0.3));
            sectors.add('crate', at(u + 1.3, 0, o, (rnd() - 0.5) * 0.2));
          } else {
            sectors.add('barrel', at(u, 0, o));
            sectors.add('barrel', at(u + 0.72, 0, o + side * 0.1));
            sectors.add('barrel', at(u + 1.5, 0.3, o, 0, 1, 1, 1, Math.PI / 2));
          }
          if (r.alongX) block(u - 0.6, u + 1.9, mid + o - 0.4, mid + o + 0.4);
          else block(mid + o - 0.4, mid + o + 0.4, u - 0.6, u + 1.9);
        }
      }
    }
  }

  // ── 4. Tory ────────────────────────────────────────────────────────────────
  for (const e of MINE_RAIL_EDGES) {
    const a = rails.get(e.from)!;
    const b = rails.get(e.to)!;
    const d = DIRS[dirOf(a.node, b.node)];
    const total = Math.abs(b.node.x - a.node.x) + Math.abs(b.node.z - a.node.z);
    const from = a.turn ? TURN_R - 0.02 : 0;
    const to = total - (b.turn ? TURN_R - 0.02 : 0);
    const ry = d.x !== 0 ? 0 : Math.PI / 2;
    const n = Math.max(1, Math.ceil((to - from) / 30));
    const step = (to - from) / n;
    for (let i = 0; i < n; i++) {
      const s = from + step * (i + 0.5);
      for (const o of [-GAUGE, GAUGE]) sectors.add('rail', mat4(a.node.x + d.x * s + (d.z ? o : 0), 0, a.node.z + d.z * s + (d.x ? o : 0), ry, step));
    }
    for (let s = from + 0.35; s < to; s += 0.95) sectors.add('sleeper', mat4(a.node.x + d.x * s, 0, a.node.z + d.z * s, ry + (rnd() - 0.5) * 0.05));
  }
  for (const { node, exits, turn } of rails.values()) {
    if (turn) {
      sectors.add('plate', mat4(node.x, 0, node.z));
      if (exits.has('n') || exits.has('s')) for (const o of [-GAUGE, GAUGE]) sectors.add('rail', mat4(node.x + o, 0.005, node.z, Math.PI / 2, TURN_R * 2));
      if (exits.has('e') || exits.has('w')) for (const o of [-GAUGE, GAUGE]) sectors.add('rail', mat4(node.x, 0, node.z + o, 0, TURN_R * 2));
    }
  }

  // ── 5. Skrzyżowania w chodnikach: lampa i drogowskazy ─────────────────────
  const updaters: Array<{ zone: Zone; fn: (t: number) => void }> = [];
  const FACE: Record<Dir, number> = { n: 0, s: Math.PI, e: -Math.PI / 2, w: Math.PI / 2 };
  const board = (k: Kit, lines: string[], x: number, y: number, z: number, ry: number, back: string, w = 3.8, h = 0.78): void => {
    k.plane(signs.of(lines, w / h), w, h, x, y, z, { ry });
    k.plane(signs.of([back], w / h, { bg: '#c9962a', fg: '#1a1610', border: '#1a1610', glow: 0.3 }), w, h, x - Math.sin(ry) * 0.08, y, z - Math.cos(ry) * 0.08, { ry: ry + Math.PI });
    k.box(m.iron, w + 0.1, h + 0.1, 0.05, x - Math.sin(ry) * 0.04, y - h / 2 - 0.05, z - Math.cos(ry) * 0.04, { ry });
  };
  const course = (from: RailNode, via: RailNode): string[] | null => {
    const to = destination(rails, from, via);
    return to ? [to.chamber.label.split(' — ')[0].toUpperCase(), `${to.chamber.sector.split(' — ')[0]} · ${to.dist} m`] : null;
  };
  const zoneOf = (g: THREE.Group, x: number, z: number, rx: number, rz: number): Zone => {
    g.position.set(x, 0, z);
    group.add(g);
    const zone = { group: g, minX: x - rx, maxX: x + rx, minZ: z - rz, maxZ: z + rz };
    zones.push(zone);
    return zone;
  };
  for (const { node, exits } of rails.values()) {
    if (node.id.startsWith('ch_') || exits.size < 2 || !rails.get(node.id)!.turn) continue;
    lampAt(node.x, 4.1, node.z);
    points.push({ x: node.x, y: 3.85, z: node.z, color: SODIUM, power: 78, range: 34, fault: 0 });
    const k = new Kit();
    for (const [dir, via] of exits) {
      const lines = course(node, via);
      if (lines) board(k, lines, DIRS[dir].x * 5.6, 4.2, DIRS[dir].z * 5.6, FACE[dir], 'ROZJAZD — ZWOLNIJ');
    }
    zoneOf(k.finish(), node.x, node.z, 8, 8);
  }
  // słupki kilometrowe Przekopu Głównego
  {
    const free = clearSpans(rects.find((r) => !r.chamber && !r.alongX && r.minX < 0 && r.maxX > 0)!, rects, 3, false);
    for (let km = 250; km < 5300; km += 250) {
      if (!free.some(([a, b]) => -km > a && -km < b)) continue;
      const k = new Kit();
      const mat = signs.of([`KM ${(km / 1000).toFixed(2).replace('.', ',')}`], 2.6, { bg: '#d8d1b6', fg: '#1b1914', border: '#1b1914', glow: 0.3 });
      k.plane(mat, 1.3, 0.5, 4.52, 2.1, 0, { ry: -Math.PI / 2 });
      zoneOf(k.finish(), 0, -km, 6, 2);
    }
  }

  // ── 6. Komory ─────────────────────────────────────────────────────────────
  for (const c of MINE_CHAMBERS) {
    const k = new Kit();
    const info = rails.get(c.id)!;
    const exits = new Set(info.exits.keys());
    const ticks: Array<(t: number) => void> = [];
    const cold = c.kind === 'infirmary' || c.kind === 'lab';
    const room: Room = {
      c, k, m, signs, rnd, exits, def,
      block: (x, z, w, d) => block(c.x + x - w / 2, c.x + x + w / 2, c.z + z - d / 2, c.z + z + d / 2),
      lamp: (x, z, o = {}) => {
        const y = o.y ?? Math.min(c.height - 1.3, 6.4);
        k.cyl(m.green, 0.14, 0.52, 0.3, x, y, z, { seg: 18, open: true });
        k.cyl(m.green, 0.14, 0.14, 0.18, x, y + 0.22, z, { seg: 12 });
        k.cyl(m.black, 0.02, 0.02, Math.max(0.1, c.height - y - 0.3), x, (c.height + y + 0.3) / 2, z, { seg: 5 });
        k.ball(o.bulb ?? m.bulb, 0.2, x, y - 0.08, z);
        points.push({ x: c.x + x, y: y - 0.35, z: c.z + z, color: o.color ?? SODIUM, power: o.power ?? 120, range: Math.max(26, c.w * 0.8), fault: 0 });
      },
      light: (x, y, z, color, power, range) => points.push({ x: c.x + x, y, z: c.z + z, color, power, range, fault: 0 }),
      tick: (fn) => ticks.push(fn),
    };

    // stropnice i słupy przy ścianach
    for (const s of [-0.27, 0.27]) {
      k.box(m.woodH, c.w - 0.6, 0.42, 0.42, 0, c.height - 0.75, s * c.d);
      for (const e of [-1, 1]) k.cyl(m.wood, 0.2, 0.23, c.height - 0.7, e * (c.w / 2 - 0.34), (c.height - 0.7) / 2, s * c.d, { seg: 10 });
    }

    // lampy
    const style = cold ? { color: 0xffe6c4, bulb: m.bulbCold } : {};
    const dim = c.kind === 'old_workings' || c.kind === 'seal_1962' ? 0.55 : 1;
    const [qx, qz] = [c.w / 4, c.d / 4];
    if (c.kind !== 'cavern') {
      for (const [x, z] of [[-qx, -qz], [qx, -qz], [-qx, qz], [qx, qz]] as const) room.lamp(x, z, { ...style, power: (c.height > 9 ? 165 : 120) * dim });
    }

    FURNISH[c.kind](room);

    // wykwity soli przy ścianach (glazura i boazeria ich nie mają)
    if (!cold && c.kind !== 'canteen' && c.kind !== 'dispatch' && c.kind !== 'vault') {
      for (let i = 0; i < 26; i++) {
        const dir = (['n', 's', 'e', 'w'] as const)[i % 4];
        const v = DIRS[dir];
        const u = (rnd() - 0.5) * 0.94 * (v.x ? c.d : c.w);
        if (exits.has(dir) && Math.abs(u) < 6.5) continue;
        for (let j = 0; j < 4; j++) {
          const h = 0.4 + rnd() * 1.1;
          const e = 0.15 + rnd() * 0.22;
          const [x, z] = v.x ? [v.x * (c.w / 2 - e), u + (j - 1.5) * 0.3] : [u + (j - 1.5) * 0.3, v.z * (c.d / 2 - e)];
          sectors.add('crystal', mat4(c.x + x, -0.05, c.z + z, rnd() * 6, h * 0.17, h, h * 0.17, (rnd() - 0.5) * 0.7, (rnd() - 0.5) * 0.7));
        }
      }
    }

    // kozioł oporowy na końcu ślepego toru
    if (exits.size === 1) {
      const d = DIRS[[...exits][0]];
      const [bx, bz] = [-d.x * 2.4, -d.z * 2.4];
      const ry = d.x ? Math.PI / 2 : 0;
      k.box(m.woodH, 1.7, 0.34, 0.34, bx, 0.62, bz, { ry });
      for (const s of [-0.5, 0.5]) k.box(m.wood, 0.22, 0.95, 0.26, bx + (d.x ? 0 : s), 0, bz + (d.x ? s : 0), { ry });
      k.box(m.red, 1.74, 0.14, 0.36, bx, 0.72, bz, { ry });
      room.block(bx, bz, d.x ? 0.4 : 1.7, d.x ? 1.7 : 0.4);
    }

    // nazwa komory: z chodnika nad każdym wlotem i na nadprożu od środka, z kierunkiem jazdy
    for (const [dir, via] of info.exits) {
      const v = DIRS[dir];
      const edge = v.x ? c.w / 2 : c.d / 2;
      board(k, [c.label.toUpperCase(), c.sector.toUpperCase()], v.x * (edge + 2.4), 4.15, v.z * (edge + 2.4), FACE[dir] + Math.PI, 'SZCZĘŚĆ BOŻE', 4.6, 0.92);
      const lines = course(info.node, via);
      if (lines) board(k, lines, v.x * (edge - 0.5), 5.2 + Math.min(0.75, (c.height - 5.2) / 2), v.z * (edge - 0.5), FACE[dir], '', 4.6, 0.92);
    }

    const g = k.finish();
    g.name = `mine-${c.id}`;
    const zone = zoneOf(g, c.x, c.z, c.w / 2 + 3, c.d / 2 + 3);
    for (const fn of ticks) updaters.push({ zone, fn });
  }

  // ── 7. Składanie i pętla ──────────────────────────────────────────────────
  zones.push(...sectors.build(moduleSet(m), group));
  // bryły stoją w miejscu; ruchome części mają własne macierze lokalne
  for (const z of zones) {
    z.group.updateMatrix();
    z.group.matrixAutoUpdate = false;
  }
  const pool = new LightPool(points, group);
  let lastX = Infinity;
  let lastZ = Infinity;

  const update = (t: number, playerX?: number, playerZ?: number): void => {
    const known = playerX !== undefined && playerZ !== undefined;
    const px = playerX ?? def.spawnX;
    const pz = playerZ ?? def.spawnZ;
    if (Math.hypot(px - lastX, pz - lastZ) > 0.4) {
      lastX = px;
      lastZ = pz;
      pool.assign(px, pz);
      for (const z of zones) {
        const dx = Math.max(z.minX - px, 0, px - z.maxX);
        const dz = Math.max(z.minZ - pz, 0, pz - z.maxZ);
        z.group.visible = !known || dx * dx + dz * dz < VIEW * VIEW;
      }
    }
    pool.flicker(t);
    for (const u of updaters) if (known ? u.zone.group.visible : u.zone.minZ > -40) u.fn(t);
  };
  update(0, def.spawnX, def.spawnZ);

  return { group, colliders, bounds: MINE_BOUNDS, update };
}
