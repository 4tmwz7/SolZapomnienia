import * as THREE from 'three';
import type { InteriorDef } from '../types/game';
import {
  INTERIOR_LABYRINTHS,
  type InteriorBounds,
  type LabyrinthSpec,
  type TunnelChamber,
  type TunnelSegment,
} from '../data/labyrinths';
import { createTextureLibrary, type SurfaceMaps, type TextureLibrary } from './ProceduralTextures';
import { buildGiantMine } from './MineBuilder';
import { buildCapitalInterior } from './CapitalInteriors';

export interface InteriorCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface InteriorSceneHandle {
  group: THREE.Group;
  update: (elapsed: number, playerX?: number, playerZ?: number, playerY?: number) => void;
  colliders: InteriorCollider[];
  bounds?: InteriorBounds;
  /** Gęstość mgły w miejscu gracza (domyślnie stała). */
  fogDensity?: () => number;
  /** Mnożnik latarni gracza w jasno oświetlonych pokojach (domyślnie 1). */
  lantern?: number;
}

/* -------------------------------------------------------------------------- */
/*  Helpers: RNG, canvas textures, palettes                                   */
/* -------------------------------------------------------------------------- */

type Rng = () => number;

export function makeRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function canvasTexture(
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  rx = 1,
  ry = 1,
): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext('2d');
  if (!ctx) throw new Error('InteriorBuilder: 2D canvas context unavailable');
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(rx, ry);
  tex.anisotropy = 4;
  return tex;
}

export function glowMaterial(color: number | string, opacity = 1, additive = false): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({
    color,
    transparent: opacity < 1 || additive,
    opacity,
    depthWrite: opacity >= 1 && !additive,
  });
  if (additive) m.blending = THREE.AdditiveBlending;
  m.toneMapped = false;
  return m;
}

function paintMaterial(tex: THREE.Texture, transparent = true): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide, transparent });
  m.toneMapped = false;
  return m;
}

interface SignLine {
  text: string;
  size?: number;
  color?: string;
  weight?: string;
  italic?: boolean;
}

interface SignOpts {
  w?: number;
  h?: number;
  bg?: string;
  color?: string;
  border?: string;
  borderWidth?: number;
  font?: string;
  padding?: number;
  noise?: boolean;
  lines?: SignLine[];
  strike?: boolean;
}

/** Renders centred text onto a canvas texture (signs, plaques, posters). */
export function signTexture(lines: Array<string | SignLine>, o: SignOpts = {}): THREE.CanvasTexture {
  const W = o.w ?? 512;
  const H = o.h ?? 128;
  const pad = o.padding ?? 16;
  const font = o.font ?? 'Georgia, "Times New Roman", serif';
  return canvasTexture(W, H, (ctx) => {
    ctx.fillStyle = o.bg ?? '#d9c7a1';
    ctx.fillRect(0, 0, W, H);
    if (o.noise !== false) {
      const r = makeRng(W * 7 + H * 13);
      for (let i = 0; i < 160; i++) {
        ctx.fillStyle = `rgba(40,28,12,${0.015 + r() * 0.035})`;
        const bw = 2 + r() * 26;
        const bh = 1 + r() * 5;
        ctx.fillRect(r() * W, r() * H, bw, bh);
      }
    }
    if (o.border) {
      ctx.strokeStyle = o.border;
      ctx.lineWidth = o.borderWidth ?? 6;
      const b = Math.max(4, (o.borderWidth ?? 6) * 0.9);
      ctx.strokeRect(b, b, W - b * 2, H - b * 2);
    }
    const norm: SignLine[] = lines.map((l) => (typeof l === 'string' ? { text: l } : l));
    const measure = (ln: SignLine, size: number, weight: string, italic: boolean): number => {
      ctx.font = `${italic ? 'italic ' : ''}${weight} ${size}px ${font}`;
      return ctx.measureText(ln.text).width;
    };
    const sizes = norm.map((ln) => {
      let size = ln.size ?? (norm.length === 1 ? H * 0.46 : H / (norm.length * 1.55));
      let guard = 0;
      while (measure(ln, size, ln.weight ?? '700', ln.italic ?? false) > W - pad * 2 && guard < 40) {
        size *= 0.93;
        guard++;
      }
      return size;
    });
    const gap = H * 0.035;
    const total = sizes.reduce((acc, s) => acc + s * 1.12, 0) + gap * (norm.length - 1);
    let y = (H - total) / 2;
    norm.forEach((ln, i) => {
      const size = sizes[i];
      const weight = ln.weight ?? '700';
      const italic = ln.italic ?? false;
      ctx.font = `${italic ? 'italic ' : ''}${weight} ${size}px ${font}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillStyle = ln.color ?? o.color ?? '#2e2116';
      ctx.fillText(ln.text, W / 2, y);
      if (o.strike) {
        const tw = ctx.measureText(ln.text).width;
        ctx.strokeStyle = '#8a2a1c';
        ctx.lineWidth = Math.max(3, size * 0.09);
        ctx.beginPath();
        ctx.moveTo(W / 2 - tw / 2 - 8, y + size * 0.6);
        ctx.lineTo(W / 2 + tw / 2 + 8, y + size * 0.55);
        ctx.stroke();
      }
      y += size * 1.12 + gap;
    });
  });
}

/* ------------------------------ procedural textures ----------------------- */

const WOOD_TONES: Record<string, string[]> = {
  warm: ['#70492a', '#7c5432', '#654024', '#875d38', '#5c3a1f'],
  dark: ['#3a2818', '#432f1d', '#322214', '#4b3520', '#2c1c10'],
  mid: ['#7a5533', '#86603a', '#704b2c', '#8f6a42', '#74502f'],
  pale: ['#b08a5a', '#a67e50', '#bb9563', '#9d7647'],
  red: ['#5a2f22', '#663629', '#4e281d', '#6f3d2c'],
};

export function woodPlanksTexture(
  rnd: Rng,
  tone: keyof typeof WOOD_TONES | string,
  boards: number,
  vertical: boolean,
  rx: number,
  ry: number,
  w = 512,
  h = 512,
): THREE.CanvasTexture {
  const palette = WOOD_TONES[tone] ?? WOOD_TONES.warm;
  return canvasTexture(
    w,
    h,
    (ctx) => {
      ctx.fillStyle = '#1b1109';
      ctx.fillRect(0, 0, w, h);
      const gap = 3;
      for (let i = 0; i < boards; i++) {
        const span = (vertical ? w : h) / boards;
        const p0 = i * span;
        ctx.fillStyle = palette[Math.floor(rnd() * palette.length)];
        if (vertical) ctx.fillRect(p0 + gap, 0, span - gap, h);
        else ctx.fillRect(0, p0 + gap, w, span - gap);
        for (let g = 0; g < 22; g++) {
          ctx.strokeStyle = `rgba(0,0,0,${0.05 + rnd() * 0.1})`;
          ctx.lineWidth = 0.6 + rnd() * 1.5;
          ctx.beginPath();
          if (vertical) {
            const x = p0 + rnd() * span;
            ctx.moveTo(x, 0);
            ctx.bezierCurveTo(x + (rnd() - 0.5) * 9, h * 0.33, x + (rnd() - 0.5) * 9, h * 0.66, x + (rnd() - 0.5) * 5, h);
          } else {
            const y = p0 + rnd() * span;
            ctx.moveTo(0, y);
            ctx.bezierCurveTo(w * 0.33, y + (rnd() - 0.5) * 9, w * 0.66, y + (rnd() - 0.5) * 9, w, y + (rnd() - 0.5) * 5);
          }
          ctx.stroke();
        }
        // warm highlight streak along each board
        ctx.fillStyle = 'rgba(255,220,170,0.04)';
        if (vertical) ctx.fillRect(p0 + gap + 2, 0, 3, h);
        else ctx.fillRect(0, p0 + gap + 2, w, 3);
        // butt joints
        const joints = 1 + Math.floor(rnd() * 2);
        for (let j = 0; j < joints; j++) {
          ctx.fillStyle = 'rgba(15,8,4,0.65)';
          if (vertical) ctx.fillRect(p0 + gap, rnd() * h, span - gap, 2);
          else ctx.fillRect(rnd() * w, p0 + gap, 2, span - gap);
        }
      }
    },
    rx,
    ry,
  );
}

export function plasterTexture(rnd: Rng, base: string, rx: number, ry: number, w = 384, h = 384, damp = true): THREE.CanvasTexture {
  return canvasTexture(
    w,
    h,
    (ctx) => {
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 70; i++) {
        const x = rnd() * w;
        const y = rnd() * h;
        const r = 14 + rnd() * 60;
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        const dark = rnd() > 0.45;
        g.addColorStop(0, dark ? 'rgba(55,38,20,0.09)' : 'rgba(255,240,210,0.07)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x - r, y - r, r * 2, r * 2);
      }
      if (damp) {
        for (let i = 0; i < 14; i++) {
          const x = rnd() * w;
          const len = 30 + rnd() * 110;
          const g = ctx.createLinearGradient(x, 0, x, len);
          g.addColorStop(0, 'rgba(70,50,25,0.12)');
          g.addColorStop(1, 'rgba(70,50,25,0)');
          ctx.fillStyle = g;
          ctx.fillRect(x, 0, 6 + rnd() * 18, len);
        }
      }
      for (let i = 0; i < 500; i++) {
        ctx.fillStyle = `rgba(30,20,10,${0.02 + rnd() * 0.05})`;
        ctx.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 3, 1 + rnd() * 3);
      }
    },
    rx,
    ry,
  );
}

export function stoneFloorTexture(
  rnd: Rng,
  colors: string[],
  cols: number,
  rows: number,
  rx: number,
  ry: number,
  joint = '#2a2723',
): THREE.CanvasTexture {
  const w = 512;
  const h = 512;
  return canvasTexture(
    w,
    h,
    (ctx) => {
      ctx.fillStyle = joint;
      ctx.fillRect(0, 0, w, h);
      const cw = w / cols;
      const ch = h / rows;
      const g = 4;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const off = r % 2 === 0 ? 0 : cw / 2;
          const x = ((c * cw + off) % w);
          ctx.fillStyle = colors[Math.floor(rnd() * colors.length)];
          ctx.fillRect(x + g, r * ch + g, Math.min(cw, w - x) - g, ch - g);
          // druga połowa płyty przechodzącej przez szew tekstury (inaczej zostaje czarna dziura)
          if (x + cw > w + 1) ctx.fillRect(0, r * ch + g, x + cw - w, ch - g);
          // speckles
          for (let s = 0; s < 40; s++) {
            ctx.fillStyle = rnd() > 0.5 ? `rgba(255,250,235,${0.03 + rnd() * 0.05})` : `rgba(20,15,10,${0.04 + rnd() * 0.08})`;
            const sw = 1 + rnd() * 4;
            ctx.fillRect(x + rnd() * Math.min(cw, w - x), r * ch + rnd() * ch, sw, sw);
          }
        }
      }
      // cracks
      for (let i = 0; i < 8; i++) {
        ctx.strokeStyle = 'rgba(15,12,10,0.35)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        let cx = rnd() * w;
        let cy = rnd() * h;
        ctx.moveTo(cx, cy);
        for (let k = 0; k < 5; k++) {
          cx += (rnd() - 0.5) * 60;
          cy += (rnd() - 0.5) * 60;
          ctx.lineTo(cx, cy);
        }
        ctx.stroke();
      }
    },
    rx,
    ry,
  );
}

export function concreteTexture(rnd: Rng, tone = '#76736c', rx: number, ry: number, w = 512, h = 512): THREE.CanvasTexture {
  return canvasTexture(
    w,
    h,
    (ctx) => {
      ctx.fillStyle = tone;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 90; i++) {
        const x = rnd() * w;
        const y = rnd() * h;
        const r = 20 + rnd() * 90;
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        const dark = rnd() > 0.4;
        g.addColorStop(0, dark ? 'rgba(20,18,15,0.14)' : 'rgba(220,210,190,0.08)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x - r, y - r, r * 2, r * 2);
      }
      // formwork seams
      ctx.strokeStyle = 'rgba(20,18,15,0.35)';
      ctx.lineWidth = 2;
      for (let i = 1; i < 4; i++) {
        ctx.beginPath();
        ctx.moveTo(0, (i * h) / 4);
        ctx.lineTo(w, (i * h) / 4 + (rnd() - 0.5) * 6);
        ctx.stroke();
      }
      // tie holes
      for (let i = 0; i < 8; i++) {
        ctx.fillStyle = 'rgba(20,18,15,0.4)';
        ctx.beginPath();
        ctx.arc((rnd() * w) % w, (rnd() * h) % h, 3 + rnd() * 2, 0, Math.PI * 2);
        ctx.fill();
      }
      // drip stains
      for (let i = 0; i < 14; i++) {
        const x = rnd() * w;
        const len = 30 + rnd() * 150;
        const g = ctx.createLinearGradient(x, 0, x, len);
        g.addColorStop(0, 'rgba(30,26,20,0.16)');
        g.addColorStop(1, 'rgba(30,26,20,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x, 0, 4 + rnd() * 16, len);
      }
    },
    rx,
    ry,
  );
}

export function tileTexture(rnd: Rng, cols: number, rows: number, colors: string[], grout: string, rx = 1, ry = 1, w = 256, h = 256): THREE.CanvasTexture {
  return canvasTexture(
    w,
    h,
    (ctx) => {
      ctx.fillStyle = grout;
      ctx.fillRect(0, 0, w, h);
      const cw = w / cols;
      const ch = h / rows;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          ctx.fillStyle = colors[Math.floor(rnd() * colors.length)];
          ctx.fillRect(c * cw + 2, r * ch + 2, cw - 4, ch - 4);
          ctx.fillStyle = 'rgba(255,255,255,0.08)';
          ctx.fillRect(c * cw + 3, r * ch + 3, cw - 6, 2);
        }
      }
      for (let i = 0; i < 60; i++) {
        ctx.fillStyle = `rgba(30,22,12,${0.03 + rnd() * 0.06})`;
        ctx.fillRect(rnd() * w, rnd() * h, 2 + rnd() * 8, 2 + rnd() * 4);
      }
    },
    rx,
    ry,
  );
}

/* -------------------------------------------------------------------------- */
/*  Builder + geometry helpers                                                */
/* -------------------------------------------------------------------------- */

/* -------------------------------------------------------------------------- */
/*  Powierzchnie PBR: te same kafle co na zewnątrz (ProceduralTextures)       */
/* -------------------------------------------------------------------------- */

type SurfaceKind = 'plaster' | 'plasterDamp' | 'brick' | 'concrete' | 'stone' | 'wood' | 'metal' | 'salt' | 'cloth';

interface SurfaceDetail {
  /** Kolor kafla sprowadzony do średniej `DETAIL_MEAN`, żeby dało się go mnożyć przez barwę z palety. */
  map: THREE.Texture;
  /** R = wysokość, G = szorstkość, B = metaliczność. */
  orm: THREE.Texture;
  meanRough: number;
}

const DETAIL_MEAN = 0.55;
const SURFACE_BUMP: Record<SurfaceKind, number> = {
  plaster: 2.6,
  plasterDamp: 3,
  brick: 4,
  concrete: 3,
  stone: 4.5,
  wood: 2.2,
  metal: 0.9,
  salt: 3,
  cloth: 1.2,
};
/** Kanał UV w metrach: 1 = pionowo wzdłuż ściany, 2 = słoje wzdłuż najdłuższego boku. */
const UV_WORLD = 1;
const UV_GRAIN = 2;

let sharedLibrary: TextureLibrary | null = null;
const detailCache = new Map<SurfaceKind, SurfaceDetail>();

/** Scena zewnętrzna oddaje tu swoją bibliotekę, żeby wnętrza nie malowały kafli drugi raz. */
export function shareTextureLibrary(lib: TextureLibrary): void {
  sharedLibrary = lib;
  detailCache.clear();
}

function surfaceDetail(kind: SurfaceKind): SurfaceDetail {
  const cached = detailCache.get(kind);
  if (cached) return cached;
  sharedLibrary ??= createTextureLibrary();
  const src: SurfaceMaps = sharedLibrary[kind];
  const pixels = (tex: THREE.Texture): ImageData => {
    const cv = tex.image as HTMLCanvasElement;
    return cv.getContext('2d')!.getImageData(0, 0, cv.width, cv.height);
  };

  const col = pixels(src.map);
  const lin = new Float32Array(256);
  for (let i = 0; i < 256; i++) lin[i] = Math.pow(i / 255, 2.2);
  const enc = new Uint8ClampedArray(1025);
  for (let i = 0; i <= 1024; i++) enc[i] = Math.pow(i / 1024, 1 / 2.2) * 255;
  const n = col.width * col.height;
  const mean = [0, 0, 0];
  for (let i = 0; i < n * 4; i += 4) for (let c = 0; c < 3; c++) mean[c] += lin[col.data[i + c]];
  for (let i = 0; i < n * 4; i += 4) {
    for (let c = 0; c < 3; c++) {
      const v = (lin[col.data[i + c]] / (mean[c] / n)) * DETAIL_MEAN;
      col.data[i + c] = enc[Math.round(clamp(v, 0.05, 1) * 1024)];
    }
  }
  const map = canvasTexture(col.width, col.height, (ctx) => ctx.putImageData(col, 0, 0), 1 / src.tile, 1 / src.tile);

  const surf = pixels(src.orm);
  let rough = 0;
  for (let i = 1; i < n * 4; i += 4) rough += surf.data[i];
  const orm = src.orm.clone();
  orm.repeat.set(1 / src.tile, 1 / src.tile);
  orm.needsUpdate = true;
  map.channel = orm.channel = kind === 'wood' ? UV_GRAIN : UV_WORLD;

  const detail: SurfaceDetail = { map, orm, meanRough: rough / n / 255 };
  detailCache.set(kind, detail);
  return detail;
}

/** Gładki materiał z palety → pełna powierzchnia: barwa × kafel, wypukłość i szorstkość. `tint` = false: bez plam rdzy (mosiądz, miedź). */
export function dress(mat: THREE.MeshStandardMaterial, kind: SurfaceKind, bump = 1, tint = true): THREE.MeshStandardMaterial {
  const d = surfaceDetail(kind);
  if (tint) {
    mat.map = d.map;
    mat.color.multiplyScalar(1 / DETAIL_MEAN);
  }
  mat.bumpMap = d.orm;
  mat.bumpScale = SURFACE_BUMP[kind] * bump;
  mat.roughnessMap = d.orm;
  mat.roughness /= d.meanRough;
  return mat;
}

/** Mapa wysokości z namalowanej tekstury (fugi i szpary między deskami są ciemne, więc niskie). */
function heightFromPaint(tex: THREE.Texture): THREE.Texture {
  const cv = tex.image as HTMLCanvasElement;
  const img = cv.getContext('2d')!.getImageData(0, 0, cv.width, cv.height);
  const px = img.data;
  const hist = new Uint32Array(256);
  for (let i = 0; i < px.length; i += 4) {
    const l = Math.round(px[i] * 0.3 + px[i + 1] * 0.59 + px[i + 2] * 0.11);
    px[i] = l;
    hist[l]++;
  }
  const at = (part: number): number => {
    let left = (px.length / 4) * part;
    let i = 0;
    while (i < 255 && left > hist[i]) left -= hist[i++];
    return i;
  };
  const lo = at(0.01);
  const span = Math.max(24, at(0.97) - lo);
  for (let i = 0; i < px.length; i += 4) px[i] = px[i + 1] = px[i + 2] = clamp((px[i] - lo) / span, 0, 1) * 255;
  const out = canvasTexture(cv.width, cv.height, (ctx) => ctx.putImageData(img, 0, 0), tex.repeat.x, tex.repeat.y);
  out.colorSpace = THREE.NoColorSpace;
  return out;
}

/**
 * Materiał z własną, namalowaną teksturą (kanał 0). Dokłada kafel PBR w skali świata; `joints` > 0
 * bierze wypukłość z samego malunku, żeby fugi i szpary desek zgadzały się z rysunkiem.
 */
export function dressPainted(mat: THREE.MeshStandardMaterial, kind: SurfaceKind, joints = 0): THREE.MeshStandardMaterial {
  const d = surfaceDetail(kind);
  mat.roughnessMap = d.orm;
  mat.roughness /= d.meanRough;
  if (joints > 0 && mat.map) {
    mat.bumpMap = heightFromPaint(mat.map);
    mat.bumpScale = joints;
  } else {
    mat.bumpMap = d.orm;
    mat.bumpScale = SURFACE_BUMP[kind];
  }
  const strength = joints > 0 ? 0.45 : 0.9;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.detailMap = { value: d.map };
    shader.uniforms.detailStrength = { value: strength };
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D detailMap;\nuniform float detailStrength;')
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
  diffuseColor.rgb *= mix(vec3(1.0), texture2D(detailMap, vRoughnessMapUv).rgb * ${(1 / DETAIL_MEAN).toFixed(4)}, detailStrength);`,
      );
  };
  mat.customProgramCacheKey = () => 'interior-detail';
  return mat;
}

/** Dopisuje siatce współrzędne w metrach dla kafli PBR (geometrie są współdzielone — liczone raz). */
function addMetricUvs(geo: THREE.BufferGeometry): void {
  if (geo.attributes.uv1) return;
  const pos = geo.attributes.position;
  const nor = geo.attributes.normal;
  const uv = geo.attributes.uv;
  const world = new Float32Array(pos.count * 2);
  const grain = new Float32Array(pos.count * 2);
  geo.computeBoundingBox();
  const s = geo.boundingBox!.getSize(new THREE.Vector3());
  const size = [s.x, s.y, s.z];
  const long = size.indexOf(Math.max(...size));
  // przesunięcie zależne od wymiarów: sąsiednie meble nie dostają tego samego wycinka kafla
  const off = (s.x * 7.31 + s.y * 3.17 + s.z * 5.93) % 1.9;
  const round = (geo as THREE.BufferGeometry & { parameters?: Record<string, number> }).parameters;
  const isCyl = geo.type === 'CylinderGeometry';
  const isSphere = geo.type === 'SphereGeometry';
  for (let i = 0; i < pos.count; i++) {
    const p = [pos.getX(i), pos.getY(i), pos.getZ(i)];
    const n = nor ? [Math.abs(nor.getX(i)), Math.abs(nor.getY(i)), Math.abs(nor.getZ(i))] : [0, 0, 1];
    let u: number;
    let v: number;
    let gu: number;
    let gv: number;
    if (isCyl && round && uv && n[1] < 0.95) {
      const arc = Math.max(round.radiusTop, round.radiusBottom) * round.thetaLength;
      u = gu = uv.getX(i) * arc;
      v = gv = uv.getY(i) * round.height;
    } else if (isSphere && round && uv) {
      u = gu = uv.getX(i) * round.radius * Math.PI * 2;
      v = gv = uv.getY(i) * round.radius * Math.PI;
    } else {
      const face = n[1] >= n[0] && n[1] >= n[2] ? 1 : n[0] >= n[2] ? 0 : 2;
      u = face === 0 ? p[2] : p[0];
      v = face === 1 ? p[2] : p[1];
      // słoje biegną wzdłuż najdłuższego boku; na czole deski zostaje układ ściany
      const along = face === long ? (face === 1 ? 2 : 1) : long;
      const across = 3 - face - along;
      gu = p[across];
      gv = p[along];
    }
    world[i * 2] = u + off;
    world[i * 2 + 1] = v + off;
    grain[i * 2] = gu + off;
    grain[i * 2 + 1] = gv + off * 1.7;
  }
  geo.setAttribute('uv1', new THREE.BufferAttribute(world, 2));
  geo.setAttribute('uv2', new THREE.BufferAttribute(grain, 2));
}

function finishSurfaces(root: THREE.Object3D): void {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    if (mats.some((m) => (m as THREE.MeshStandardMaterial).roughnessMap)) addMetricUvs(mesh.geometry);
  });
}

interface PlaceOpts {
  rx?: number;
  ry?: number;
  rz?: number;
  parent?: THREE.Object3D;
}

export class Builder {
  readonly group = new THREE.Group();
  readonly colliders: InteriorCollider[] = [];
  readonly updaters: Array<(t: number) => void> = [];
  readonly rnd: Rng;
  private readonly geoCache = new Map<string, THREE.BufferGeometry>();

  constructor(seed: number) {
    this.rnd = makeRng(seed);
    this.group.name = 'interior';
  }

  collider(minX: number, maxX: number, minZ: number, maxZ: number): void {
    this.colliders.push({ minX, maxX, minZ, maxZ });
  }

  colliderAt(cx: number, cz: number, w: number, d: number): void {
    this.colliders.push({ minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2 });
  }

  boxGeo(w: number, h: number, d: number): THREE.BoxGeometry {
    const key = `b:${w}:${h}:${d}`;
    let g = this.geoCache.get(key) as THREE.BoxGeometry | undefined;
    if (!g) {
      g = new THREE.BoxGeometry(w, h, d);
      this.geoCache.set(key, g);
    }
    return g;
  }

  cylGeo(rt: number, rb: number, h: number, seg: number, open: boolean): THREE.CylinderGeometry {
    const key = `c:${rt}:${rb}:${h}:${seg}:${open ? 1 : 0}`;
    let g = this.geoCache.get(key) as THREE.CylinderGeometry | undefined;
    if (!g) {
      g = new THREE.CylinderGeometry(rt, rb, h, seg, 1, open);
      this.geoCache.set(key, g);
    }
    return g;
  }

  sphereGeo(r: number, seg = 14): THREE.SphereGeometry {
    const key = `s:${r}:${seg}`;
    let g = this.geoCache.get(key) as THREE.SphereGeometry | undefined;
    if (!g) {
      g = new THREE.SphereGeometry(r, seg, Math.max(8, Math.floor(seg * 0.7)));
      this.geoCache.set(key, g);
    }
    return g;
  }

  planeGeo(w: number, h: number): THREE.PlaneGeometry {
    const key = `p:${w}:${h}`;
    let g = this.geoCache.get(key) as THREE.PlaneGeometry | undefined;
    if (!g) {
      g = new THREE.PlaneGeometry(w, h);
      this.geoCache.set(key, g);
    }
    return g;
  }

  add<T extends THREE.Object3D>(o: T): T {
    this.group.add(o);
    return o;
  }
}

export function meshAt(b: Builder, geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, o: PlaceOpts = {}): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.set(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0);
  (o.parent ?? b.group).add(m);
  return m;
}

/** Box positioned by its bottom-centre (y = base height). */
export function box(b: Builder, mat: THREE.Material, w: number, h: number, d: number, x: number, yBase: number, z: number, o: PlaceOpts = {}): THREE.Mesh {
  return meshAt(b, b.boxGeo(w, h, d), mat, x, yBase + h / 2, z, o);
}

/** Cylinder positioned by its bottom-centre. */
export function cyl(
  b: Builder,
  mat: THREE.Material,
  rt: number,
  rb: number,
  h: number,
  x: number,
  yBase: number,
  z: number,
  o: PlaceOpts & { seg?: number; open?: boolean } = {},
): THREE.Mesh {
  return meshAt(b, b.cylGeo(rt, rb, h, o.seg ?? 16, o.open ?? false), mat, x, yBase + h / 2, z, o);
}

export function sphere(
  b: Builder,
  mat: THREE.Material,
  r: number,
  x: number,
  y: number,
  z: number,
  sx = 1,
  sy = 1,
  sz = 1,
  o: PlaceOpts & { seg?: number } = {},
): THREE.Mesh {
  const m = meshAt(b, b.sphereGeo(r, o.seg ?? 14), mat, x, y, z, o);
  m.scale.set(sx, sy, sz);
  return m;
}

export function planeMesh(b: Builder, mat: THREE.Material, w: number, h: number, x: number, y: number, z: number, o: PlaceOpts = {}): THREE.Mesh {
  return meshAt(b, b.planeGeo(w, h), mat, x, y, z, o);
}

/** Canvas-painted sign plane. `ry` rotates around Y; texture reads correctly from the +z side. */
export function paintSign(
  b: Builder,
  tex: THREE.Texture,
  w: number,
  h: number,
  x: number,
  y: number,
  z: number,
  ry = 0,
  parent?: THREE.Object3D,
  rx = 0,
): THREE.Mesh {
  const mat = paintMaterial(tex);
  return planeMesh(b, mat, w, h, x, y, z, { ry, rx, parent });
}

export function pointLight(b: Builder, color: number, intensity: number, distance: number, x: number, y: number, z: number, decay = 2): THREE.PointLight {
  const l = new THREE.PointLight(color, intensity, distance, decay);
  l.position.set(x, y, z);
  b.add(l);
  return l;
}

export function makePalette() {
  const std = (color: number, roughness = 0.85, metalness = 0) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness });
  return {
    woodDark: dress(std(0x3a2616, 0.82), 'wood'),
    wood: dress(std(0x63421f, 0.82), 'wood'),
    woodMid: dress(std(0x7a5430, 0.8), 'wood'),
    woodLight: dress(std(0x9a7042, 0.78), 'wood'),
    woodPale: dress(std(0xb58c58, 0.8), 'wood'),
    plaster: dress(std(0xbfae8e, 0.96), 'plaster'),
    plasterOld: dress(std(0xa59677, 0.97), 'plasterDamp'),
    stone: dress(std(0x8d887c, 0.98), 'stone'),
    stoneDark: dress(std(0x66625a, 0.98), 'stone'),
    salt: dress(std(0xece6d6, 0.95), 'salt'),
    paper: std(0xe6dcc3, 0.95),
    paperOld: std(0xcbb98f, 0.96),
    sepia: std(0x8a6e48, 0.95),
    tinBlue: dress(std(0x4f6f79, 0.6, 0.25), 'metal'),
    tinBlueLight: dress(std(0x7896a0, 0.55, 0.25), 'metal'),
    tinBlueDark: dress(std(0x2e4a54, 0.62, 0.25), 'metal'),
    rust: dress(std(0x8a4a28, 0.9, 0.15), 'metal'),
    rustDark: dress(std(0x5e321b, 0.92, 0.1), 'metal'),
    brass: dress(std(0xb8933f, 0.32, 0.85), 'metal', 1, false),
    brassDark: dress(std(0x7a6128, 0.42, 0.8), 'metal', 1, false),
    bronze: dress(std(0x6f5a2c, 0.45, 0.8), 'metal', 1, false),
    iron: dress(std(0x25282c, 0.55, 0.7), 'metal'),
    ironDark: dress(std(0x141619, 0.6, 0.6), 'metal'),
    steel: dress(std(0x5d6569, 0.5, 0.65), 'metal'),
    steelLight: dress(std(0x8b9598, 0.45, 0.6), 'metal', 1, false),
    chrome: std(0xc8c8c0, 0.25, 0.9),
    copper: dress(std(0xa85f32, 0.4, 0.8), 'metal', 1, false),
    concrete: dress(std(0x76736c, 0.98), 'concrete'),
    concreteDark: dress(std(0x55534d, 0.98), 'concrete'),
    ceramic: std(0xdcd5c3, 0.4),
    ceramicGreen: std(0x5f7d63, 0.45),
    enamelWhite: std(0xe2dccd, 0.45),
    black: std(0x141312, 0.7),
    velvetRed: dress(std(0x6f211d, 0.92), 'cloth'),
    velvetDark: dress(std(0x451512, 0.94), 'cloth'),
    fabric: dress(std(0x8f7c5a, 0.95), 'cloth'),
    fabricBlue: dress(std(0x3d5663, 0.95), 'cloth'),
    straw: dress(std(0xb59a5c, 0.95), 'cloth'),
    glass: new THREE.MeshStandardMaterial({ color: 0xa9c6cc, roughness: 0.12, metalness: 0.1, transparent: true, opacity: 0.3, depthWrite: false }),
    glassDark: new THREE.MeshStandardMaterial({ color: 0x31434a, roughness: 0.15, metalness: 0.2, transparent: true, opacity: 0.55 }),
  };
}
export type Palette = ReturnType<typeof makePalette>;

/* -------------------------------------------------------------------------- */
/*  Shell (floor, walls with exit doorway, ceiling, beams)                    */
/* -------------------------------------------------------------------------- */

interface ShellOpts {
  floorMat: THREE.Material;
  wallMat: THREE.Material;
  ceilMat?: THREE.Material;
  wallT?: number;
  doorW?: number;
  doorH?: number;
  /** Otwarty portal w północnej ścianie (z = -hd, środek x = 0) prowadzący do labiryntu tuneli. */
  northPortalW?: number;
  northPortalH?: number;
  wainscotMat?: THREE.Material;
  wainscotH?: number;
  beam?: { mat: THREE.Material; along: 'x' | 'z'; spacing: number; w: number; h: number };
}

interface ShellInfo {
  w: number;
  d: number;
  H: number;
  hw: number;
  hd: number;
  t: number;
  exitAxis: 'x' | 'z';
  exitSide: 1 | -1;
  exitPos: number;
  gap0: number;
  gap1: number;
  doorH: number;
}

function computeExit(def: InteriorDef, w: number, d: number): { axis: 'x' | 'z'; side: 1 | -1; pos: number } {
  const hw = w / 2;
  const hd = d / 2;
  const cands = [
    { axis: 'z' as const, side: 1 as const, dist: Math.abs(def.exitZ - hd) },
    { axis: 'z' as const, side: -1 as const, dist: Math.abs(def.exitZ + hd) },
    { axis: 'x' as const, side: 1 as const, dist: Math.abs(def.exitX - hw) },
    { axis: 'x' as const, side: -1 as const, dist: Math.abs(def.exitX + hw) },
  ];
  cands.sort((a, b) => a.dist - b.dist);
  const c = cands[0];
  const pos = c.axis === 'z' ? clamp(def.exitX, -hw + 1.7, hw - 1.7) : clamp(def.exitZ, -hd + 1.7, hd - 1.7);
  return { axis: c.axis, side: c.side, pos };
}

export function buildShell(b: Builder, def: InteriorDef, o: ShellOpts): ShellInfo {
  const w = def.width;
  const d = def.depth;
  const H = def.height;
  const hw = w / 2;
  const hd = d / 2;
  const t = o.wallT ?? 0.4;
  const doorW = o.doorW ?? 2.2;
  const doorH = o.doorH ?? Math.min(2.6, H - 0.9);
  const ex = computeExit(def, w, d);
  const gap0 = ex.pos - doorW / 2;
  const gap1 = ex.pos + doorW / 2;

  // floor
  const floor = planeMesh(b, o.floorMat, w, d, 0, 0, 0, { rx: -Math.PI / 2 });
  floor.name = 'floor';
  // ceiling
  if (o.ceilMat) {
    const ceil = new THREE.Mesh(b.planeGeo(w + 2 * t, d + 2 * t), o.ceilMat);
    ceil.rotation.x = Math.PI / 2;
    ceil.position.set(0, H, 0);
    b.add(ceil);
  }

  const wallZ = (side: 1 | -1, x0: number, x1: number, y0: number, y1: number): void => {
    box(b, o.wallMat, x1 - x0, y1 - y0, t, (x0 + x1) / 2, y0, side * (hd + t / 2));
  };
  const wallX = (side: 1 | -1, z0: number, z1: number, y0: number, y1: number): void => {
    box(b, o.wallMat, t, y1 - y0, z1 - z0, side * (hw + t / 2), y0, (z0 + z1) / 2);
  };

  const nPortalW = o.northPortalW ?? 0;
  const nPortal0 = -nPortalW / 2;
  const nPortal1 = nPortalW / 2;
  const nPortalH = o.northPortalH ?? Math.min(4.2, H - 0.6);

  for (const side of [1, -1] as const) {
    const isExit = ex.axis === 'z' && ex.side === side;
    const isNorthPortal = side === -1 && !isExit && nPortalW > 0;
    const zA = Math.min(side * hd, side * (hd + t));
    const zB = Math.max(side * hd, side * (hd + t));
    if (isExit) {
      wallZ(side, -hw - t, gap0, 0, H);
      wallZ(side, gap1, hw + t, 0, H);
      wallZ(side, gap0, gap1, doorH, H);
      b.collider(-hw - t, gap0, zA, zB);
      b.collider(gap1, hw + t, zA, zB);
    } else if (isNorthPortal) {
      wallZ(side, -hw - t, nPortal0, 0, H);
      wallZ(side, nPortal1, hw + t, 0, H);
      if (nPortalH < H) wallZ(side, nPortal0, nPortal1, nPortalH, H);
      b.collider(-hw - t, nPortal0, zA, zB);
      b.collider(nPortal1, hw + t, zA, zB);
    } else {
      wallZ(side, -hw - t, hw + t, 0, H);
      b.collider(-hw - t, hw + t, zA, zB);
    }
  }
  for (const side of [1, -1] as const) {
    const isExit = ex.axis === 'x' && ex.side === side;
    const xA = Math.min(side * hw, side * (hw + t));
    const xB = Math.max(side * hw, side * (hw + t));
    if (isExit) {
      wallX(side, -hd - t, gap0, 0, H);
      wallX(side, gap1, hd + t, 0, H);
      wallX(side, gap0, gap1, doorH, H);
      b.collider(xA, xB, -hd - t, gap0);
      b.collider(xA, xB, gap1, hd + t);
    } else {
      wallX(side, -hd - t, hd + t, 0, H);
      b.collider(xA, xB, -hd - t, hd + t);
    }
  }

  // wainscot / panelling
  if (o.wainscotMat) {
    const wh = o.wainscotH ?? 1.2;
    const wt = 0.05;
    for (const side of [1, -1] as const) {
      const isExit = ex.axis === 'z' && ex.side === side;
      const isNorthPortal = side === -1 && !isExit && nPortalW > 0;
      const zc = side * (hd - wt / 2);
      if (isExit) {
        box(b, o.wainscotMat, gap0 + hw, wh, wt, (-hw + gap0) / 2, 0, zc);
        box(b, o.wainscotMat, hw - gap1, wh, wt, (hw + gap1) / 2, 0, zc);
        box(b, o.wainscotMat, gap0 + hw, 0.08, wt + 0.05, (-hw + gap0) / 2, wh - 0.02, zc);
        box(b, o.wainscotMat, hw - gap1, 0.08, wt + 0.05, (hw + gap1) / 2, wh - 0.02, zc);
      } else if (isNorthPortal) {
        box(b, o.wainscotMat, nPortal0 + hw, wh, wt, (-hw + nPortal0) / 2, 0, zc);
        box(b, o.wainscotMat, hw - nPortal1, wh, wt, (hw + nPortal1) / 2, 0, zc);
        box(b, o.wainscotMat, nPortal0 + hw, 0.08, wt + 0.05, (-hw + nPortal0) / 2, wh - 0.02, zc);
        box(b, o.wainscotMat, hw - nPortal1, 0.08, wt + 0.05, (hw + nPortal1) / 2, wh - 0.02, zc);
      } else {
        box(b, o.wainscotMat, w, wh, wt, 0, 0, zc);
        box(b, o.wainscotMat, w, 0.08, wt + 0.05, 0, wh - 0.02, zc);
      }
    }
    for (const side of [1, -1] as const) {
      const isExit = ex.axis === 'x' && ex.side === side;
      const xc = side * (hw - wt / 2);
      if (!isExit) {
        box(b, o.wainscotMat, wt, wh, d, xc, 0, 0);
        box(b, o.wainscotMat, wt + 0.05, 0.08, d, xc, wh - 0.02, 0);
      } else {
        box(b, o.wainscotMat, wt, wh, gap0 + hd, xc, 0, (-hd + gap0) / 2);
        box(b, o.wainscotMat, wt, wh, hd - gap1, xc, 0, (hd + gap1) / 2);
      }
    }
  }

  // ceiling beams
  if (o.beam) {
    const bm = o.beam;
    if (bm.along === 'x') {
      const count = Math.max(2, Math.round(d / bm.spacing));
      for (let i = 0; i < count; i++) {
        const z = -hd + ((i + 0.5) * d) / count;
        box(b, bm.mat, w, bm.h, bm.w, 0, H - bm.h, z);
      }
    } else {
      const count = Math.max(2, Math.round(w / bm.spacing));
      for (let i = 0; i < count; i++) {
        const x = -hw + ((i + 0.5) * w) / count;
        box(b, bm.mat, bm.w, bm.h, d, x, H - bm.h, 0);
      }
    }
  }

  return {
    w,
    d,
    H,
    hw,
    hd,
    t,
    exitAxis: ex.axis,
    exitSide: ex.side,
    exitPos: ex.pos,
    gap0,
    gap1,
    doorH,
  };
}

function radialGlowTexture(color: string): THREE.Texture {
  return canvasTexture(128, 128, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2);
    g.addColorStop(0, color);
    g.addColorStop(0.55, 'rgba(255,190,90,0.35)');
    g.addColorStop(1, 'rgba(255,150,50,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
}

/** Warm doorway glow, frame, light pool and label at the exit. */
export function buildExit(
  b: Builder,
  sh: ShellInfo,
  o: {
    label?: string;
    frameMat: THREE.Material;
    glowColor?: number;
    lightColor?: number;
    intensity?: number;
    labelBg?: string;
    labelFg?: string;
    labelW?: number;
  },
): void {
  const { hw, hd, t, exitAxis, exitSide, exitPos, gap0, gap1, doorH } = sh;
  const glow = glowMaterial(o.glowColor ?? 0xffc46a);
  const outside = t + 0.06;
  const pw = gap1 - gap0;
  const inward = exitSide * -1;
  // ościeże wystaje w światło drzwi, żeby nie leżało w płaszczyźnie wycięcia w murze
  const lip = 0.015;

  if (exitAxis === 'z') {
    planeMesh(b, glow, pw, doorH, exitPos, doorH / 2, exitSide * (hd + outside), { ry: exitSide === 1 ? Math.PI : 0 });
    box(b, o.frameMat, 0.2, doorH + 0.14, t + 0.24, gap0 - 0.1 + lip, 0, exitSide * (hd + t / 2));
    box(b, o.frameMat, 0.2, doorH + 0.14, t + 0.24, gap1 + 0.1 - lip, 0, exitSide * (hd + t / 2));
    box(b, o.frameMat, pw + 0.4, 0.22, t + 0.28, exitPos, doorH - lip, exitSide * (hd + t / 2));
    // light pool on floor inside
    const poolMat = new THREE.MeshBasicMaterial({ map: radialGlowTexture('rgba(255,196,110,0.55)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    poolMat.toneMapped = false;
    planeMesh(b, poolMat, pw + 2.6, 3.4, exitPos, 0.02, exitSide * (hd - 1.5), { rx: -Math.PI / 2 });
    pointLight(b, o.lightColor ?? 0xffb45c, o.intensity ?? 22, 10, exitPos, doorH * 0.55, exitSide * (hd - 0.8), 2);
    if (o.label) {
      const tex = signTexture([o.label], { w: 384, h: 96, bg: o.labelBg ?? '#2c261d', color: o.labelFg ?? '#ffd27a', border: '#b08d3c', font: 'Georgia, serif', noise: false });
      paintSign(b, tex, o.labelW ?? 1.7, 0.42, exitPos, doorH + 0.46, exitSide * (hd - 0.04), exitSide === 1 ? Math.PI : 0);
    }
  } else {
    planeMesh(b, glow, pw, doorH, exitSide * (hw + outside), doorH / 2, exitPos, { ry: exitSide === 1 ? -Math.PI / 2 : Math.PI / 2 });
    box(b, o.frameMat, t + 0.24, doorH + 0.14, 0.2, exitSide * (hw + t / 2), 0, gap0 - 0.1 + lip);
    box(b, o.frameMat, t + 0.24, doorH + 0.14, 0.2, exitSide * (hw + t / 2), 0, gap1 + 0.1 - lip);
    box(b, o.frameMat, t + 0.28, 0.22, pw + 0.4, exitSide * (hw + t / 2), doorH - lip, exitPos);
    const poolMat = new THREE.MeshBasicMaterial({ map: radialGlowTexture('rgba(255,196,110,0.55)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    poolMat.toneMapped = false;
    planeMesh(b, poolMat, 3.4, pw + 2.6, exitSide * (hw - 1.5), 0.02, exitPos, { rx: -Math.PI / 2 });
    pointLight(b, o.lightColor ?? 0xffb45c, o.intensity ?? 22, 10, exitSide * (hw - 0.8), doorH * 0.55, exitPos, 2);
    if (o.label) {
      const tex = signTexture([o.label], { w: 384, h: 96, bg: o.labelBg ?? '#2c261d', color: o.labelFg ?? '#ffd27a', border: '#b08d3c', noise: false });
      paintSign(b, tex, o.labelW ?? 1.7, 0.42, exitSide * (hw - 0.04), doorH + 0.46, exitPos, exitSide === 1 ? -Math.PI / 2 : Math.PI / 2);
    }
  }
  void inward;
}

/* -------------------------------------------------------------------------- */
/*  Generic furniture helpers                                                 */
/* -------------------------------------------------------------------------- */

export function addChair(b: Builder, pal: Palette, x: number, z: number, ry: number, seatMat: THREE.Material = pal.woodMid): void {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = ry;
  b.add(g);
  const p = { parent: g };
  for (const lx of [-0.2, 0.2]) for (const lz of [-0.2, 0.2]) box(b, pal.woodDark, 0.055, 0.43, 0.055, lx, 0, lz, p);
  box(b, pal.woodDark, 0.46, 0.05, 0.46, 0, 0.42, 0, p);
  box(b, seatMat, 0.42, 0.06, 0.42, 0, 0.47, 0, p);
  box(b, pal.woodDark, 0.055, 0.62, 0.055, -0.2, 0.47, 0.2, p);
  box(b, pal.woodDark, 0.055, 0.62, 0.055, 0.2, 0.47, 0.2, p);
  box(b, seatMat, 0.4, 0.24, 0.045, 0, 0.72, 0.2, p);
  box(b, pal.wood, 0.44, 0.07, 0.06, 0, 0.99, 0.2, p);
  b.colliderAt(x, z, 0.62, 0.62);
}

function addTable(
  b: Builder,
  pal: Palette,
  x: number,
  z: number,
  w: number,
  d: number,
  h: number,
  topMat: THREE.Material,
  legMat: THREE.Material,
  o: { thick?: number; leg?: number; apron?: boolean; collide?: boolean } = {},
): THREE.Group {
  const thick = o.thick ?? 0.07;
  const leg = o.leg ?? 0.09;
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  b.add(g);
  const p = { parent: g };
  box(b, topMat, w, thick, d, 0, h, 0, p);
  const lx = w / 2 - leg;
  const lz = d / 2 - leg;
  for (const sx of [-lx, lx]) for (const sz of [-lz, lz]) box(b, legMat, leg, h, leg, sx, 0, sz, p);
  if (o.apron !== false) {
    box(b, legMat, w - leg * 2, 0.1, 0.035, 0, h - 0.1, lz, p);
    box(b, legMat, w - leg * 2, 0.1, 0.035, 0, h - 0.1, -lz, p);
    box(b, legMat, 0.035, 0.1, d - leg * 2, lx, h - 0.1, 0, p);
    box(b, legMat, 0.035, 0.1, d - leg * 2, -lx, h - 0.1, 0, p);
  }
  if (o.collide !== false) b.colliderAt(x, z, w + 0.06, d + 0.06);
  return g;
}

function addBench(
  b: Builder,
  mat: THREE.Material,
  x: number,
  z: number,
  len: number,
  ry: number,
  o: { depth?: number; seatH?: number; backH?: number; cushionMat?: THREE.Material; armrests?: boolean; collide?: boolean } = {},
): THREE.Group {
  const depth = o.depth ?? 0.48;
  const seatH = o.seatH ?? 0.45;
  const backH = o.backH ?? 0.9;
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = ry;
  b.add(g);
  const p = { parent: g };
  for (const sx of [-len / 2 + 0.09, len / 2 - 0.09]) {
    for (const sz of [-depth / 2 + 0.06, depth / 2 - 0.06]) box(b, mat, 0.075, seatH, 0.075, sx, 0, sz, p);
    // end panel
    box(b, mat, 0.06, backH - 0.05, depth, sx, 0.2, -0.02, p);
  }
  for (let i = 0; i < 3; i++) box(b, mat, len, 0.045, depth / 3 - 0.02, 0, seatH, -depth / 2 + depth / 6 + (i * depth) / 3, p);
  // back posts + slats
  const posts = Math.max(2, Math.round(len / 0.9) + 1);
  for (let i = 0; i < posts; i++) {
    const sx = -len / 2 + 0.07 + (i * (len - 0.14)) / (posts - 1);
    box(b, mat, 0.07, backH, 0.06, sx, seatH, -depth / 2 + 0.03, p);
  }
  box(b, mat, len, 0.11, 0.055, 0, seatH + backH - 0.04, -depth / 2 + 0.03, p);
  box(b, mat, len, 0.09, 0.05, 0, seatH + backH * 0.46, -depth / 2 + 0.03, p);
  if (o.armrests) {
    for (const sx of [-len / 2 + 0.09, len / 2 - 0.09]) {
      box(b, mat, 0.07, 0.05, depth, sx, seatH + 0.24, 0, p);
      box(b, mat, 0.06, 0.24, 0.06, sx, seatH, depth / 2 - 0.06, p);
    }
  }
  if (o.cushionMat) box(b, o.cushionMat, len - 0.14, 0.06, depth - 0.08, 0, seatH + 0.045, 0.01, p);
  if (o.collide !== false) {
    const alongX = Math.abs(Math.cos(ry)) > 0.5;
    b.colliderAt(x, z, alongX ? len : depth + 0.06, alongX ? depth + 0.06 : len);
  }
  return g;
}

interface BulbOpts {
  sway?: number;
  intensity?: number;
  color?: number;
  distance?: number;
  flicker?: number;
  shadeR?: number;
  shadeMat?: THREE.Material | null;
  seed?: number;
  cordMat?: THREE.Material;
  glowColor?: number;
}

export function addHangingBulb(b: Builder, pal: Palette, x: number, z: number, ceilY: number, cordLen: number, o: BulbOpts = {}): { pivot: THREE.Group; light: THREE.PointLight; bulbMat: THREE.MeshBasicMaterial } {
  const pivot = new THREE.Group();
  pivot.position.set(x, ceilY, z);
  b.add(pivot);
  const p = { parent: pivot };
  const cordMat = o.cordMat ?? pal.ironDark;
  meshAt(b, b.cylGeo(0.016, 0.016, cordLen, 6, false), cordMat, 0, -cordLen / 2, 0, p);
  // ceiling rose
  meshAt(b, b.cylGeo(0.07, 0.09, 0.06, 10, false), pal.ironDark, 0, -0.03, 0, p);
  // socket
  meshAt(b, b.cylGeo(0.045, 0.05, 0.1, 8, false), pal.brassDark, 0, -cordLen + 0.02, 0, p);
  // shade
  if (o.shadeMat !== null) {
    const sm = o.shadeMat ?? pal.tinBlueDark;
    const sr = o.shadeR ?? 0.3;
    const shadeGeo = b.cylGeo(0.055, sr, 0.2, 16, true);
    const shade = meshAt(b, shadeGeo, sm, 0, -cordLen - 0.04, 0, p);
    shade.material = (sm as THREE.MeshStandardMaterial).clone();
    (shade.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
    meshAt(b, b.cylGeo(sr + 0.012, sr + 0.012, 0.03, 16, true), pal.tinBlueDark, 0, -cordLen - 0.14, 0, p);
  }
  const bulbMat = glowMaterial(o.glowColor ?? 0xffd58a);
  sphere(b, bulbMat, 0.075, 0, -cordLen - 0.16, 0, 1, 1.25, 1, p);
  const light = pointLight(b, o.color ?? 0xffb866, o.intensity ?? 24, o.distance ?? 13, 0, -cordLen - 0.22, 0);
  (p.parent as THREE.Group).add(light);
  light.position.set(0, -cordLen - 0.22, 0);
  const base = o.intensity ?? 24;
  const flick = o.flicker ?? 0.07;
  const amp = o.sway ?? 0;
  const seed = o.seed ?? b.rnd() * 20;
  const speed = 1.15 + (seed % 1) * 0.5;
  const phase = seed * 2.3;
  b.updaters.push((t) => {
    if (amp > 0) {
      pivot.rotation.z = Math.sin(t * speed + phase) * amp;
      pivot.rotation.x = Math.cos(t * speed * 0.77 + phase * 0.5) * amp * 0.55;
    }
    light.intensity = base * (1 - flick + flick * (0.55 * Math.sin(t * 11.3 + seed) + 0.3 * Math.sin(t * 23.1 + seed * 2) + 0.35 * Math.sin(t * 3.1 + seed)));
  });
  return { pivot, light, bulbMat };
}

/** Flat, wall-mounted window: glow pane + frame + mullions in a rotated group. */
function addWindow(
  b: Builder,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  ry: number,
  o: { frameMat: THREE.Material; paneMat?: THREE.Material; paneColor?: number; cross?: boolean; curtainMat?: THREE.Material; arch?: boolean; bars?: boolean },
): void {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = ry;
  b.add(g);
  const p = { parent: g };
  const pane = o.paneMat ?? glowMaterial(o.paneColor ?? 0x587a94);
  planeMesh(b, pane, w, h, 0, 0, 0.02, p);
  if (o.arch) {
    // round stone arch cap above the pane
    const arcGeo = b.cylGeo(w / 2, w / 2, 0.02, 20, false);
    const arc = meshAt(b, arcGeo, o.frameMat, 0, h / 2 + 0.02, 0.015, { ...p, rx: Math.PI / 2 });
    arc.scale.set(1, 1, 1);
    // half-disc fill
    const halfGeo = new THREE.CircleGeometry(w / 2 - 0.04, 20, 0, Math.PI);
    meshAt(b, halfGeo, pane, 0, h / 2, 0.03, p);
  }
  const fm = o.frameMat;
  box(b, fm, w + 0.22, 0.12, 0.1, 0, -h / 2 - 0.12, 0.03, p);
  if (!o.arch) box(b, fm, w + 0.22, 0.12, 0.1, 0, h / 2, 0.03, p);
  box(b, fm, 0.12, h + (o.arch ? 0.05 : 0.22), 0.1, -w / 2 - 0.06, -h / 2 - 0.12, 0.03, p);
  box(b, fm, 0.12, h + (o.arch ? 0.05 : 0.22), 0.1, w / 2 + 0.06, -h / 2 - 0.12, 0.03, p);
  if (o.cross !== false) {
    box(b, fm, 0.05, h, 0.07, 0, -h / 2, 0.05, p);
    box(b, fm, w, 0.05, 0.07, 0, 0.05, 0.05, p);
  }
  if (o.bars) {
    for (let i = -2; i <= 2; i++) box(b, pal_ironBar(), 0.035, h, 0.035, (i * w) / 6, -h / 2, 0.08, p);
    box(b, pal_ironBar(), w, 0.035, 0.04, 0, -h / 2 + h * 0.33, 0.08, p);
    box(b, pal_ironBar(), w, 0.035, 0.04, 0, -h / 2 + h * 0.66, 0.08, p);
  }
  if (o.curtainMat) {
    box(b, o.curtainMat, 0.34, h + 0.5, 0.06, -w / 2 - 0.14, -h / 2 - 0.25, 0.1, p);
    box(b, o.curtainMat, 0.34, h + 0.5, 0.06, w / 2 + 0.14, -h / 2 - 0.25, 0.1, p);
    box(b, o.curtainMat, w + 0.8, 0.16, 0.12, 0, h / 2 + 0.12, 0.1, p);
  }
}

let _ironBarMat: THREE.MeshStandardMaterial | null = null;
function pal_ironBar(): THREE.Material {
  if (!_ironBarMat) _ironBarMat = dress(new THREE.MeshStandardMaterial({ color: 0x1d2023, roughness: 0.55, metalness: 0.7 }), 'metal');
  return _ironBarMat;
}

/** White salt drifts in corners. */
function saltDrift(b: Builder, mat: THREE.Material, x: number, z: number, r: number): void {
  sphere(b, mat, r, x, 0.02, z, 1.3, 0.18, 1.0, { seg: 10 });
  sphere(b, mat, r * 0.55, x + r * 0.7, 0.015, z + r * 0.35, 1.1, 0.22, 1.2, { seg: 8 });
}

function footprintsTexture(): THREE.CanvasTexture {
  const tex = canvasTexture(64, 128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#f4efe0';
    ctx.beginPath();
    ctx.ellipse(w / 2, 42, 19, 30, 0.05, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(w / 2, 102, 14, 20, -0.03, 0, Math.PI * 2);
    ctx.fill();
    // salt grain erode
    const r = makeRng(77);
    ctx.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 90; i++) {
      ctx.fillStyle = `rgba(0,0,0,${0.2 + r() * 0.5})`;
      ctx.beginPath();
      ctx.arc(r() * w, r() * h, 1 + r() * 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
    // toes
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.beginPath();
      ctx.arc(14 + i * 9, 14 + Math.abs(i - 1.5) * 2, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
  });
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/** Alternating left/right white salt footprints following a polyline. */
function addFootprints(b: Builder, points: Array<[number, number]>, y = 0.022, fadeStart = 0.92): void {
  const mat = new THREE.MeshBasicMaterial({ map: footprintsTexture(), transparent: true, depthWrite: false, opacity: 0.86 });
  mat.toneMapped = false;
  const geo = b.planeGeo(0.15, 0.32);
  // resample polyline
  interface Seg {
    x: number;
    z: number;
    a: number;
    d0: number;
    d1: number;
  }
  const segs: Seg[] = [];
  let total = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const [x0, z0] = points[i];
    const [x1, z1] = points[i + 1];
    const len = Math.hypot(x1 - x0, z1 - z0);
    segs.push({ x: x0, z: z0, a: Math.atan2(z1 - z0, x1 - x0), d0: total, d1: total + len });
    total += len;
  }
  const segAt = (s: number): Seg => {
    for (const sg of segs) if (s >= sg.d0 && s <= sg.d1) return sg;
    return segs[segs.length - 1];
  };
  const step = 0.43;
  let side = 1;
  let count = 0;
  for (let s = 0.1; s < total; s += step) {
    const seg = segAt(s);
    const local = s - seg.d0;
    const cx = seg.x + Math.cos(seg.a) * local;
    const cz = seg.z + Math.sin(seg.a) * local;
    // alternate feet, slight toe-out
    const off = side * 0.13;
    const px = cx + Math.cos(seg.a + Math.PI / 2) * off;
    const pz = cz + Math.sin(seg.a + Math.PI / 2) * off;
    const m = new THREE.Mesh(geo, mat);
    m.position.set(px, y + count * 0.0004, pz);
    m.rotation.set(-Math.PI / 2, 0, -Math.PI / 2 - seg.a - side * 0.12);
    b.add(m);
    side *= -1;
    count++;
    if (count > 70) break;
  }
  // a few bare salt smears — miękkie plamy, nie prostokąty
  const smear = new THREE.MeshBasicMaterial({
    map: canvasTexture(64, 64, (ctx, w, h) => {
      const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.45, 'rgba(255,255,255,0.55)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }),
    color: 0xf1ecdc,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
  });
  smear.toneMapped = false;
  for (let i = 0; i < 10; i++) {
    const t = 0.3 + b.rnd() * (total - 0.6);
    const seg = segAt(t);
    const local = t - seg.d0;
    planeMesh(b, smear, 0.5 + b.rnd() * 0.8, 0.26 + b.rnd() * 0.2, seg.x + Math.cos(seg.a) * local, 0.016, seg.z + Math.sin(seg.a) * local, {
      rx: -Math.PI / 2,
      rz: b.rnd() * Math.PI,
    });
  }
  void fadeStart;
}

/* -------------------------------------------------------------------------- */
/*  1. HOUSE — Dom Rodzinny Matki                                             */
/* -------------------------------------------------------------------------- */

function buildHouse(def: InteriorDef): InteriorSceneHandle {
  const b = new Builder(1101);
  const pal = makePalette();
  const rnd = b.rnd;
  const w = def.width || 18;
  const d = def.depth || 14;
  const H = def.height || 5;
  const hw = w / 2;
  const hd = d / 2;

  const floorMat = dressPainted(new THREE.MeshStandardMaterial({ map: woodPlanksTexture(rnd, 'warm', 9, false, 4, 3), roughness: 0.8 }), 'salt', 3);
  const wallMat = dressPainted(new THREE.MeshStandardMaterial({ map: plasterTexture(rnd, '#bfa987', 3, 2), roughness: 0.96 }), 'plaster');
  const ceilMat = dressPainted(new THREE.MeshStandardMaterial({ map: woodPlanksTexture(rnd, 'dark', 8, false, 3, 2.4), roughness: 0.9 }), 'salt', 3);
  const wainsMat = dressPainted(new THREE.MeshStandardMaterial({ map: woodPlanksTexture(rnd, 'mid', 5, true, 6, 1), roughness: 0.8 }), 'salt', 3);
  const sh = buildShell(b, def, {
    floorMat,
    wallMat,
    ceilMat,
    wainscotMat: wainsMat,
    wainscotH: 1.2,
    wallT: 0.4,
    doorW: 2.2,
    doorH: 2.5,
    beam: { mat: pal.woodDark, along: 'x', spacing: 2.8, w: 0.2, h: 0.26 },
  });
  const ex = sh.exitPos;
  const exitOnZ = sh.exitAxis === 'z';
  const exitOnPosZ = exitOnZ && sh.exitSide === 1;
  const startX = exitOnPosZ ? ex : 0;

  buildExit(b, sh, { label: 'WYJŚCIE', frameMat: pal.woodDark });

  // ambient base
  b.add(new THREE.HemisphereLight(0xd8c4a0, 0x3a2c1c, 0.95));

  // --- salt footprints from the entry hall to the kitchen stove
  addFootprints(b, [
    [startX, hd - 0.9],
    [startX + 0.2, hd - 2.6],
    [-0.1, 3.4],
    [-0.6, 1.6],
    [-1.8, 0.0],
    [-3.8, -1.6],
    [-5.1, -3.1],
  ]);
  // fainter branch of footprints turning toward the kitchen table
  addFootprints(
    b,
    [
      [-0.9, 2.3],
      [0.4, 0.8],
      [1.3, -1.0],
      [2.0, -2.4],
      [2.6, -3.1],
    ],
    0.018,
  );

  // --- entry rug
  const rugTex = canvasTexture(256, 160, (ctx, cw, ch) => {
    ctx.fillStyle = '#6b3a26';
    ctx.fillRect(0, 0, cw, ch);
    ctx.strokeStyle = '#c9a66b';
    ctx.lineWidth = 8;
    ctx.strokeRect(12, 12, cw - 24, ch - 24);
    ctx.strokeStyle = '#3d2a1c';
    ctx.lineWidth = 3;
    ctx.strokeRect(24, 24, cw - 48, ch - 48);
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = i % 2 ? '#8a4a2c' : '#c9a66b';
      const x = 50 + i * 34;
      ctx.beginPath();
      ctx.moveTo(x, ch / 2);
      ctx.lineTo(x + 16, ch / 2 - 18);
      ctx.lineTo(x + 32, ch / 2);
      ctx.lineTo(x + 16, ch / 2 + 18);
      ctx.closePath();
      ctx.fill();
    }
  });
  const rugMat = dressPainted(new THREE.MeshStandardMaterial({ map: rugTex, roughness: 0.95 }), 'cloth');
  planeMesh(b, rugMat, 2.3, 1.45, startX, 0.012, hd - 2.0, { rx: -Math.PI / 2 });

  // --- wooden table with chairs (by the back wall, leaving the aisle at (3,-2) open)
  const tableX = 3.6;
  const tableZ = -4.3;
  const tbl = addTable(b, pal, tableX, tableZ, 2.4, 1.2, 0.78, pal.woodLight, pal.woodDark);
  void tbl;
  const TX = (ox: number): number => tableX + ox;
  const TZ = (oz: number): number => tableZ + oz;
  // table runner
  box(b, pal.paperOld, 0.62, 0.014, 1.34, tableX, 0.851, tableZ);
  box(b, pal.rust, 0.64, 0.016, 0.06, tableX, 0.852, tableZ - 0.5);
  box(b, pal.rust, 0.64, 0.016, 0.06, tableX, 0.852, tableZ + 0.5);
  const top = 0.865;
  // plates, mugs, bread, teapot, salt shaker
  for (const [ox, oz] of [
    [-0.65, 0.3],
    [0.5, -0.35],
    [-0.35, -0.32],
    [0.65, 0.35],
  ] as const) {
    cyl(b, pal.ceramic, 0.15, 0.12, 0.024, TX(ox), top, TZ(oz), { seg: 18 });
    cyl(b, pal.rustDark, 0.1, 0.1, 0.005, TX(ox), top + 0.026, TZ(oz), { seg: 16 });
  }
  cyl(b, pal.ceramic, 0.05, 0.045, 0.1, TX(-0.58), top + 0.02, TZ(-0.28), { seg: 12 });
  cyl(b, pal.tinBlue, 0.055, 0.05, 0.1, TX(0.6), top + 0.02, TZ(-0.05), { seg: 12 });
  // bread loaf on board
  box(b, pal.woodDark, 0.5, 0.03, 0.3, TX(0.02), top, TZ(0.04));
  sphere(b, pal.woodPale, 0.2, TX(0.02), top + 0.12, TZ(0.04), 1.3, 0.62, 0.76);
  // salt shaker
  cyl(b, pal.salt, 0.035, 0.04, 0.09, TX(0.25), top, TZ(-0.05), { seg: 10 });
  cyl(b, pal.brass, 0.036, 0.036, 0.025, TX(0.25), top + 0.09, TZ(-0.05), { seg: 10 });
  // teapot
  sphere(b, pal.ceramic, 0.13, TX(-0.05), top + 0.13, TZ(0.48), 1, 0.9, 1);
  cyl(b, pal.ceramic, 0.045, 0.06, 0.05, TX(-0.05), top + 0.24, TZ(0.48), { seg: 10 });
  sphere(b, pal.ceramic, 0.03, TX(-0.04), top + 0.3, TZ(0.48), 1, 0.8, 1);
  box(b, pal.ceramic, 0.14, 0.035, 0.04, TX(0.1), top + 0.15, TZ(0.48), { rz: -0.5 });
  // candle stub in a saucer
  cyl(b, pal.tinBlueDark, 0.07, 0.08, 0.02, TX(0.75), top, TZ(-0.42), { seg: 12 });
  cyl(b, pal.ceramic, 0.022, 0.025, 0.11, TX(0.75), top + 0.02, TZ(-0.42), { seg: 8 });

  addChair(b, pal, TX(-0.65), TZ(1.2), 0, pal.woodMid);
  addChair(b, pal, TX(0.65), TZ(1.2), 0, pal.woodMid);
  addChair(b, pal, TX(-0.65), TZ(-1.2), Math.PI, pal.woodMid);
  addChair(b, pal, TX(0.65), TZ(-1.2), Math.PI, pal.woodMid);
  addChair(b, pal, TX(-1.58), tableZ, -Math.PI / 2, pal.woodMid);
  addChair(b, pal, TX(1.58), tableZ, Math.PI / 2, pal.woodMid);

  // --- swaying bulb over the table
  addHangingBulb(b, pal, tableX, tableZ, H, 2.15, {
    sway: 0.085,
    intensity: 30,
    distance: 14,
    shadeR: 0.34,
    shadeMat: pal.tinBlueDark,
    seed: 3.3,
    flicker: 0.06,
  });

  // --- fixed entry bulb
  addHangingBulb(b, pal, startX, 4.7, H, 1.05, {
    sway: 0.012,
    intensity: 17,
    distance: 10,
    shadeR: 0.26,
    shadeMat: pal.tinBlue,
    seed: 8.1,
    flicker: 0.05,
  });

  // --- piec kaflowy (tiled stove)
  const stoveX = -6.5;
  const stoveZ = -5.25;
  const stoveTileTex = tileTexture(rnd, 6, 8, ['#d8cfb8', '#cfc4a8', '#5f7d63', '#d8cfb8', '#6a8a6f'], '#4a4034', 2, 2);
  const stoveMat = dressPainted(new THREE.MeshStandardMaterial({ map: stoveTileTex, roughness: 0.55 }), 'salt', 1.6);
  box(b, pal.concreteDark, 2.05, 0.24, 1.5, stoveX, 0, stoveZ);
  box(b, stoveMat, 1.9, 2.25, 1.36, stoveX, 0.24, stoveZ);
  // cornice + upper section
  box(b, pal.ceramicGreen, 2.02, 0.12, 1.48, stoveX, 2.49, stoveZ);
  box(b, stoveMat, 1.5, 1.0, 1.04, stoveX, 2.61, stoveZ - 0.12);
  box(b, pal.ceramicGreen, 1.64, 0.12, 1.18, stoveX, 3.61, stoveZ - 0.12);
  box(b, pal.ceramic, 1.3, 0.14, 0.9, stoveX, 3.73, stoveZ - 0.12);
  // flue pipe to ceiling
  cyl(b, pal.iron, 0.16, 0.16, H - 3.8, stoveX, 3.8, stoveZ - 0.32, { seg: 14 });
  cyl(b, pal.brassDark, 0.19, 0.19, 0.08, stoveX, 4.2, stoveZ - 0.32, { seg: 14 });
  // firebox opening on the +x face
  const fx = stoveX + 0.955;
  box(b, pal.iron, 0.06, 0.6, 0.72, fx, 0.62, stoveZ);
  const fireMat = glowMaterial(0xff8a2e);
  planeMesh(b, fireMat, 0.52, 0.4, fx + 0.035, 0.95, stoveZ, { ry: Math.PI / 2 });
  // firebox door, slightly ajar
  box(b, pal.ironDark, 0.04, 0.4, 0.5, fx + 0.07, 0.74, stoveZ - 0.08, { ry: 0.35 });
  // hearth ledge
  box(b, pal.ceramic, 0.42, 0.07, 1.2, fx + 0.2, 0.3, stoveZ);
  b.collider(stoveX - 1.05, stoveX + 1.05, stoveZ - 0.78, stoveZ + 0.78);
  const fireLight = pointLight(b, 0xff8438, 11, 6, fx + 0.35, 1.0, stoveZ, 2);
  b.updaters.push((t) => {
    const k = 0.72 + 0.2 * Math.sin(t * 9.1) + 0.12 * Math.sin(t * 17.7 + 1.3) + 0.08 * Math.sin(t * 31.0);
    fireLight.intensity = 11 * k;
    fireMat.color.setRGB(1, 0.42 + 0.16 * k, 0.12 + 0.08 * k);
  });

  // --- kredens (cupboard with glass hutch) by the left wall
  {
    const g = new THREE.Group();
    g.position.set(-hw + 0.34, 0, 1.2);
    b.add(g);
    const p = { parent: g };
    // base
    box(b, pal.woodDark, 0.64, 0.08, 2.36, 0, 0, 0, p);
    box(b, pal.woodMid, 0.6, 0.92, 2.3, 0, 0.08, 0, p);
    for (const dz of [-0.58, 0.58]) {
      box(b, pal.woodDark, 0.03, 0.7, 0.98, 0.305, 0.2, dz, p);
      box(b, pal.brass, 0.04, 0.04, 0.04, 0.33, 0.62, dz + (dz < 0 ? 0.36 : -0.36), p);
      box(b, pal.brass, 0.04, 0.04, 0.04, 0.33, 0.42, dz + (dz < 0 ? 0.36 : -0.36), p);
    }
    box(b, pal.woodDark, 0.7, 0.07, 2.42, 0, 1.0, 0, p);
    // hutch
    box(b, pal.woodMid, 0.08, 1.42, 2.3, -0.27, 1.07, 0, p);
    box(b, pal.woodMid, 0.5, 0.1, 2.3, -0.05, 1.07, 0, p);
    box(b, pal.woodMid, 0.52, 0.1, 2.3, -0.05, 2.39, 0, p);
    box(b, pal.woodDark, 0.58, 0.09, 2.42, -0.03, 2.49, 0, p);
    box(b, pal.woodMid, 0.56, 0.04, 2.3, -0.05, 1.5, 0, p);
    box(b, pal.woodMid, 0.56, 0.04, 2.3, -0.05, 1.94, 0, p);
    // carved crown
    box(b, pal.woodDark, 0.4, 0.14, 0.14, -0.2, 2.58, -1.05, p);
    box(b, pal.woodDark, 0.4, 0.14, 0.14, -0.2, 2.58, 1.05, p);
    // glass doors
    box(b, pal.glass, 0.02, 1.24, 1.08, 0.2, 1.14, -0.56, p);
    box(b, pal.glass, 0.02, 1.24, 1.08, 0.2, 1.14, 0.56, p);
    box(b, pal.woodMid, 0.04, 1.28, 0.06, 0.2, 1.12, 0, p);
    box(b, pal.woodMid, 0.04, 0.06, 2.26, 0.2, 1.1, 0, p);
    // dishes inside
    for (let i = 0; i < 6; i++) {
      const zz = -0.85 + i * 0.34;
      cyl(b, i % 2 ? pal.ceramic : pal.tinBlueLight, 0.125, 0.125, 0.022, -0.12, 1.66, zz, { seg: 16, rz: Math.PI / 2 - 0.2, parent: g });
    }
    for (let i = 0; i < 4; i++) {
      cyl(b, pal.ceramic, 0.05, 0.045, 0.14, 0.0, 1.98, -0.8 + i * 0.5, { seg: 10, parent: g });
    }
    sphere(b, pal.tinBlueLight, 0.12, 0.0, 2.2, 0.3, 1, 0.85, 1, p);
  }
  b.collider(-hw, -hw + 0.7, 0.0, 2.4);

  // --- old radio on a cabinet by the right wall
  {
    const g = new THREE.Group();
    g.position.set(hw - 0.48, 0, 3.3);
    g.rotation.y = -Math.PI / 2;
    b.add(g);
    const p = { parent: g };
    // cabinet
    box(b, pal.woodMid, 1.0, 0.7, 0.5, 0, 0.04, 0, p);
    for (const sx of [-0.42, 0.42]) for (const sz of [-0.18, 0.18]) box(b, pal.woodDark, 0.07, 0.1, 0.07, sx, 0, sz, p);
    box(b, pal.woodDark, 1.06, 0.05, 0.56, 0, 0.72, 0, p);
    // lace doily
    box(b, pal.paper, 0.5, 0.008, 0.36, 0, 0.77, 0.01, p);
    // radio case
    const rx = 0;
    box(b, pal.woodDark, 0.66, 0.38, 0.3, rx, 0.78, 0.0, p);
    box(b, pal.wood, 0.62, 0.34, 0.03, rx, 0.8, 0.155, p);
    // glowing amber dial
    const dialTex = canvasTexture(256, 96, (ctx, cw, ch) => {
      const grd = ctx.createLinearGradient(0, 0, 0, ch);
      grd.addColorStop(0, '#ffcc66');
      grd.addColorStop(0.5, '#ffb347');
      grd.addColorStop(1, '#c9782a');
      ctx.fillStyle = grd;
      ctx.fillRect(0, 0, cw, ch);
      ctx.strokeStyle = '#3a2410';
      ctx.lineWidth = 2;
      for (let i = 0; i < 31; i++) {
        const x = 14 + i * 7.6;
        ctx.beginPath();
        ctx.moveTo(x, 10);
        ctx.lineTo(x, i % 5 === 0 ? 40 : 26);
        ctx.stroke();
      }
      ctx.fillStyle = '#3a2410';
      ctx.font = 'bold 22px Georgia, serif';
      ctx.textAlign = 'center';
      for (let i = 0; i < 6; i++) ctx.fillText(String(200 + i * 60), 30 + i * 40, 70);
      ctx.fillStyle = '#7a2a16';
      ctx.fillRect(118, 8, 3, 80);
    });
    const dialMat = paintMaterial(dialTex, false);
    planeMesh(b, dialMat, 0.28, 0.11, -0.12, 1.01, 0.172, p);
    // speaker grille
    box(b, pal.woodDark, 0.24, 0.26, 0.02, 0.16, 0.85, 0.165, p);
    for (let i = 0; i < 5; i++) box(b, pal.brassDark, 0.2, 0.014, 0.03, 0.16, 0.885 + i * 0.045, 0.18, p);
    // knobs
    for (const kx of [-0.24, -0.07, 0.04]) {
      cyl(b, pal.brass, 0.026, 0.03, 0.035, kx, 0.845, 0.17, { seg: 10, rx: Math.PI / 2, parent: g });
    }
    // antenna wire + feet
    for (const fx2 of [-0.28, 0.28]) for (const fz of [-0.1, 0.1]) box(b, pal.ironDark, 0.04, 0.03, 0.04, fx2, 0.755, fz, p);
    b.updaters.push((t) => {
      const k = 0.86 + 0.09 * Math.sin(t * 6.3) + 0.05 * Math.sin(t * 15.1 + 0.7);
      dialMat.color.setRGB(k, k, k);
    });
  }
  b.collider(hw - 0.8, hw, 2.76, 3.84);
  pointLight(b, 0xffb04a, 3.2, 3.2, hw - 0.95, 1.05, 3.3, 2);

  // --- closed door to mother's room on the back wall
  {
    const dx = 5.6;
    const dz = -hd + 0.05;
    const g = new THREE.Group();
    g.position.set(dx, 0, dz);
    b.add(g);
    const p = { parent: g };
    // frame
    box(b, pal.woodDark, 0.16, 2.3, 0.16, -0.58, 0, 0.04, p);
    box(b, pal.woodDark, 0.16, 2.3, 0.16, 0.58, 0, 0.04, p);
    box(b, pal.woodDark, 1.32, 0.18, 0.18, 0, 2.28, 0.04, p);
    // leaf
    box(b, pal.woodMid, 1.04, 2.14, 0.07, 0, 0.02, 0.02, p);
    box(b, pal.wood, 0.38, 0.78, 0.03, -0.24, 1.16, 0.065, p);
    box(b, pal.wood, 0.38, 0.78, 0.03, 0.24, 1.16, 0.065, p);
    box(b, pal.wood, 0.38, 0.62, 0.03, -0.24, 0.3, 0.065, p);
    box(b, pal.wood, 0.38, 0.62, 0.03, 0.24, 0.3, 0.065, p);
    sphere(b, pal.brass, 0.045, 0.4, 1.05, 0.09, 1, 1, 0.7, { parent: g });
    box(b, pal.brassDark, 0.12, 0.03, 0.04, 0.36, 1.035, 0.09, p);
    // light leaking underneath
    planeMesh(b, glowMaterial(0xffb347, 0.85), 0.94, 0.035, 0, 0.02, 0.075, p);
    // plaque
    const plaque = signTexture(['POKÓJ MATKI'], { w: 384, h: 92, bg: '#3a2a1a', color: '#e6cf9a', border: '#b08d3c', noise: false });
    paintSign(b, plaque, 1.3, 0.32, 0, 2.68, 0.07, 0, g);
    // slippers outside
    box(b, pal.sepia, 0.11, 0.06, 0.27, 0.28, 0, 0.48, p);
    box(b, pal.sepia, 0.11, 0.06, 0.27, 0.44, 0, 0.52, p);
  }
  pointLight(b, 0xff9c40, 4.5, 3.6, 5.6, 0.35, -hd + 0.6, 2);

  // --- windows on the right wall
  if (!(sh.exitAxis === 'x' && sh.exitSide === 1)) {
    addWindow(b, hw - 0.03, 2.95, -2.5, 1.6, 1.65, -Math.PI / 2, { frameMat: pal.woodDark, paneColor: 0x5b7d99, curtainMat: pal.sepia });
    addWindow(b, hw - 0.03, 2.95, 1.0, 1.6, 1.65, -Math.PI / 2, { frameMat: pal.woodDark, paneColor: 0x55758f, curtainMat: pal.sepia });
    pointLight(b, 0x7ea3c4, 7, 8, hw - 1.0, 2.9, -1.0, 2);
  }

  // --- entry bench + coat rack
  addBench(b, pal.woodMid, hw - 0.32, 5.1, 1.85, -Math.PI / 2, { depth: 0.46, cushionMat: pal.fabric });
  {
    // coat rack board on the exit wall, right of the doorway
    const px = ex + 2.9;
    if (px < hw - 0.9) {
      const g = new THREE.Group();
      g.position.set(px, 1.65, hd - 0.07);
      g.rotation.y = Math.PI;
      b.add(g);
      const p = { parent: g };
      box(b, pal.woodDark, 1.2, 0.16, 0.05, 0, 0, 0, p);
      for (const hx of [-0.45, -0.15, 0.15, 0.45]) cyl(b, pal.brass, 0.025, 0.025, 0.12, hx, -0.03, 0.09, { seg: 8, rx: Math.PI / 2, parent: g });
      // hanging coat
      box(b, pal.sepia, 0.42, 0.95, 0.14, -0.33, -0.85, 0.12, p);
      box(b, pal.sepia, 0.12, 0.75, 0.12, -0.56, -0.65, 0.12, p);
      box(b, pal.sepia, 0.12, 0.75, 0.12, -0.1, -0.65, 0.12, p);
      // dark shawl
      box(b, pal.fabricBlue, 0.36, 0.8, 0.1, 0.18, -0.75, 0.11, p);
      // straw hat on peg
      cyl(b, pal.straw, 0.2, 0.2, 0.025, 0.45, 0.02, 0.14, { seg: 14, rx: Math.PI / 2, parent: g });
      cyl(b, pal.straw, 0.11, 0.13, 0.11, 0.45, -0.02, 0.2, { seg: 12, rx: Math.PI / 2, parent: g });
    }
    // umbrella stand left of the door
    const ux = ex - 2.7;
    if (ux > -hw + 0.7) {
      cyl(b, pal.tinBlue, 0.15, 0.17, 0.5, ux, 0, hd - 0.5, { seg: 14 });
      cyl(b, pal.ironDark, 0.04, 0.04, 0.9, ux - 0.03, 0.3, hd - 0.48, { seg: 8, rz: 0.12 });
      sphere(b, pal.woodDark, 0.05, ux - 0.1, 1.22, hd - 0.48);
      b.colliderAt(ux, hd - 0.5, 0.42, 0.42);
    }
  }
  // shoes by the bench
  box(b, pal.woodDark, 0.12, 0.09, 0.28, hw - 0.85, 0, 4.3, { ry: 0.3 });
  box(b, pal.woodDark, 0.12, 0.09, 0.28, hw - 0.72, 0, 4.36, { ry: -0.1 });

  // --- wall clock on the back wall
  {
    const g = new THREE.Group();
    g.position.set(1.4, 3.25, -hd + 0.06);
    b.add(g);
    const p = { parent: g };
    cyl(b, pal.woodDark, 0.3, 0.3, 0.06, 0, 0, 0, { seg: 24, rx: Math.PI / 2, parent: g });
    cyl(b, pal.paper, 0.25, 0.25, 0.065, 0, 0, -0.005, { seg: 24, rx: Math.PI / 2, parent: g });
    const hourH = new THREE.Group();
    hourH.position.set(0, 0.045, 0);
    g.add(hourH);
    box(b, pal.woodDark, 0.03, 0.14, 0.02, 0, 0, 0, { parent: hourH, rz: -1.1 });
    const minH = new THREE.Group();
    minH.position.set(0, 0.04, 0);
    g.add(minH);
    box(b, pal.woodDark, 0.02, 0.21, 0.02, 0, 0, 0, { parent: minH });
    b.updaters.push((t) => {
      minH.rotation.z = -t * 0.09;
      hourH.rotation.z = -t * 0.09 / 12 - 0.9;
    });
    void p;
  }

  // framed family photographs
  const photoTex = (label: string): THREE.Texture =>
    canvasTexture(128, 160, (ctx, cw, ch) => {
      ctx.fillStyle = '#3a2a1a';
      ctx.fillRect(0, 0, cw, ch);
      const g2 = ctx.createLinearGradient(0, 0, 0, ch);
      g2.addColorStop(0, '#c7ac7c');
      g2.addColorStop(1, '#8a6a44');
      ctx.fillStyle = g2;
      ctx.fillRect(10, 10, cw - 20, ch - 20);
      ctx.fillStyle = '#4b3520';
      // two silhouettes
      ctx.beginPath();
      ctx.arc(48, 70, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(30, 86, 36, 54);
      ctx.beginPath();
      ctx.arc(84, 78, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(70, 92, 28, 46);
      ctx.fillStyle = '#e6d3a8';
      ctx.font = 'italic 13px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText(label, cw / 2, ch - 16);
    });
  const addFrame = (tex: THREE.Texture, fw: number, fh: number, x: number, y: number, z: number, ry: number): void => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = ry;
    b.add(g);
    box(b, pal.woodDark, fw + 0.12, fh + 0.12, 0.05, 0, -fh / 2 - 0.06, 0, { parent: g });
    paintSign(b, tex, fw, fh, 0, 0, 0.035, 0, g);
  };
  addFrame(photoTex('Nowy Brzeg 1939'), 0.55, 0.7, -hw + 0.07, 3.05, 1.2, Math.PI / 2);
  addFrame(photoTex('Matka, 1945'), 0.55, 0.7, -hw + 0.07, 3.05, -0.6, Math.PI / 2);
  addFrame(photoTex('Ojciec na Soli'), 0.6, 0.75, 2.9, 3.3, -hd + 0.07, 0);

  // shelf with jars on the back wall
  {
    const sx = 0.2;
    box(b, pal.woodMid, 1.5, 0.05, 0.28, sx, 2.55, -hd + 0.19);
    box(b, pal.woodDark, 0.06, 0.22, 0.24, sx - 0.6, 2.33, -hd + 0.18);
    box(b, pal.woodDark, 0.06, 0.22, 0.24, sx + 0.6, 2.33, -hd + 0.18);
    for (let i = 0; i < 5; i++) {
      const jx = sx - 0.56 + i * 0.28;
      const jh = 0.16 + (i % 3) * 0.04;
      cyl(b, i % 2 ? pal.salt : pal.glass, 0.07, 0.075, jh, jx, 2.6, -hd + 0.2, { seg: 12 });
      cyl(b, pal.brassDark, 0.05, 0.05, 0.025, jx, 2.6 + jh, -hd + 0.2, { seg: 12 });
    }
  }
  // small icon/cross above the shelf
  paintSign(
    b,
    canvasTexture(128, 160, (ctx, cw, ch) => {
      ctx.fillStyle = '#b08d3c';
      ctx.fillRect(0, 0, cw, ch);
      ctx.fillStyle = '#e8d8ae';
      ctx.fillRect(8, 8, cw - 16, ch - 16);
      ctx.fillStyle = '#5a3a1c';
      ctx.fillRect(cw / 2 - 9, 28, 18, 104);
      ctx.fillRect(28, 62, cw - 56, 16);
    }),
    0.36,
    0.45,
    0.2,
    3.55,
    -hd + 0.07,
  );

  // salt drifts in corners
  saltDrift(b, pal.salt, -hw + 0.6, hd - 0.6, 0.55);
  saltDrift(b, pal.salt, hw - 0.7, -hd + 0.7, 0.6);
  saltDrift(b, pal.salt, -hw + 0.5, 4.6, 0.45);

  // corner lamp for the far kitchen corner so it is readable
  pointLight(b, 0xffc27a, 10, 9, -1.2, 3.4, -4.6, 2);

  return {
    group: b.group,
    colliders: b.colliders,
    update: (t: number) => {
      for (const fn of b.updaters) fn(t);
    },
  };
}

/* -------------------------------------------------------------------------- */
/*  2. CHURCH — Zakrystia i Dzwonnica                                         */
/* -------------------------------------------------------------------------- */

function stainedGlassTexture(rnd: Rng, warmBias: boolean): THREE.CanvasTexture {
  const tex = canvasTexture(192, 384, (ctx, cw, ch) => {
    ctx.fillStyle = '#15120f';
    ctx.fillRect(0, 0, cw, ch);
    const cols = 4;
    const rows = 8;
    const palette = warmBias
      ? ['#d8992e', '#b8482a', '#e0b24a', '#3a6a8a', '#8a3a2a', '#c9812f', '#5a7a9a']
      : ['#3a6a9a', '#2f5a86', '#5a8ab0', '#d8a13a', '#7a3a2a', '#3a7a6a', '#c9b06a'];
    const cw2 = cw / cols;
    const ch2 = ch / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const col = palette[Math.floor(rnd() * palette.length)];
        ctx.fillStyle = col;
        ctx.globalAlpha = 0.65 + rnd() * 0.3;
        ctx.fillRect(c * cw2 + 4, r * ch2 + 4, cw2 - 8, ch2 - 8);
        ctx.globalAlpha = 1;
      }
    }
    // central medallion
    const g = ctx.createRadialGradient(cw / 2, ch * 0.36, 4, cw / 2, ch * 0.36, 52);
    g.addColorStop(0, '#fff0b8');
    g.addColorStop(0.5, '#e8a23a');
    g.addColorStop(1, 'rgba(120,60,20,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cw / 2, ch * 0.36, 52, 0, Math.PI * 2);
    ctx.fill();
    // leading
    ctx.strokeStyle = '#120f0c';
    ctx.lineWidth = 5;
    for (let c = 1; c < cols; c++) {
      ctx.beginPath();
      ctx.moveTo(c * cw2, 0);
      ctx.lineTo(c * cw2, ch);
      ctx.stroke();
    }
    for (let r = 1; r < rows; r++) {
      ctx.beginPath();
      ctx.moveTo(0, r * ch2);
      ctx.lineTo(cw, r * ch2);
      ctx.stroke();
    }
    ctx.lineWidth = 9;
    ctx.strokeRect(4, 4, cw - 8, ch - 8);
  });
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function addCandle(b: Builder, pal: Palette, x: number, yBase: number, z: number, h: number, r = 0.035, parent?: THREE.Object3D): { flame: THREE.Mesh; mat: THREE.MeshBasicMaterial } {
  const p: PlaceOpts = parent ? { parent } : {};
  cyl(b, pal.ceramic, r * 0.88, r, h, x, yBase, z, { seg: 10, ...p });
  cyl(b, pal.ironDark, r * 0.14, r * 0.14, 0.03, x, yBase + h, z, { seg: 5, ...p });
  const mat = glowMaterial(0xffcf6a);
  const flame = sphere(b, mat, 0.036, x, yBase + h + 0.06, z, 0.8, 1.75, 0.8, { seg: 8, ...p });
  return { flame, mat };
}

function bookPageTexture(side: 'left' | 'right'): THREE.CanvasTexture {
  const left = [
    'Księga Parafialna',
    'Parafii w Starym Przypławiu',
    'Rok Pański 1947',
    '',
    'Chrzty:',
    '12 I  — Jan Kowalski',
    '3 III — Halina Nowak',
    '17 V  — Marek Zieliński',
    '2 VIII — Zofia Lis',
    '29 IX — Tomasz Wrona',
    '',
    'Zapowiedzi:',
    'Irena Duda i Stefan Wilk',
    'Leon Sowa i Anna Bąk',
  ];
  const right = [
    'Śluby:',
    '19 II  — Ewa Mazur / Piotr Sęk',
    '30 VI — Maria Rybak / Józef Dąb',
    '',
    'Zgony:',
    '4 I   — Wojciech Lis, lat 71',
    '22 IV — Katarzyna Wrona, lat 58',
    '11 XI — nieznany z wody',
    '',
    'Dnia 14 listopada 1947 r.',
    'zapisano imię: ...........',
    'Bóg jeden wie, czyje.',
    '',
    'Kto odczyta — niech pamięta.',
  ];
  const lines = side === 'left' ? left : right;
  const tex = canvasTexture(256, 340, (ctx, cw, ch) => {
    const g = ctx.createLinearGradient(0, 0, cw, ch);
    g.addColorStop(0, '#e9dcbc');
    g.addColorStop(0.5, '#dfd0aa');
    g.addColorStop(1, '#cdb98d');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, cw, ch);
    // ruled lines
    ctx.strokeStyle = 'rgba(90,60,30,0.22)';
    ctx.lineWidth = 1;
    for (let y = 26; y < ch - 10; y += 15) {
      ctx.beginPath();
      ctx.moveTo(12, y + 6);
      ctx.lineTo(cw - 12, y + 6);
      ctx.stroke();
    }
    ctx.fillStyle = '#3a2412';
    ctx.textAlign = 'center';
    lines.forEach((ln, i) => {
      if (!ln) return;
      const header = i <= 2 || ln.endsWith(':');
      ctx.font = `${i === 0 ? 'bold 20px' : header ? 'bold 12px' : 'italic 12.5px'} Georgia, serif`;
      ctx.fillStyle = i === 0 ? '#2a180a' : header ? '#4a2a14' : '#3d2a1b';
      ctx.fillText(ln, cw / 2, 30 + i * 15.6);
    });
    // page edge darkening
    const eg = ctx.createLinearGradient(side === 'left' ? cw : 0, 0, side === 'left' ? cw - 18 : 18, 0);
    eg.addColorStop(0, 'rgba(50,30,12,0.35)');
    eg.addColorStop(1, 'rgba(50,30,12,0)');
    ctx.fillStyle = eg;
    ctx.fillRect(0, 0, cw, ch);
    // foxing spots
    const fr = makeRng(side === 'left' ? 41 : 97);
    for (let i = 0; i < 18; i++) {
      ctx.fillStyle = `rgba(110,70,30,${0.05 + fr() * 0.08})`;
      ctx.beginPath();
      ctx.arc(fr() * cw, fr() * ch, 1 + fr() * 4, 0, Math.PI * 2);
      ctx.fill();
    }
  });
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function buildChurch(def: InteriorDef): InteriorSceneHandle {
  const b = new Builder(2202);
  const pal = makePalette();
  const rnd = b.rnd;
  const w = def.width || 16;
  const d = def.depth || 18;
  const H = def.height || 7;
  const hw = w / 2;
  const hd = d / 2;

  const floorMat = dressPainted(new THREE.MeshStandardMaterial({
    map: stoneFloorTexture(rnd, ['#8b8579', '#807a6e', '#938d80', '#777267', '#89827a'], 4, 4, 4, 4.5),
    roughness: 0.94,
  }), 'salt', 4);
  const wallMat = dressPainted(new THREE.MeshStandardMaterial({ map: plasterTexture(rnd, '#9a9282', 4, 3, 384, 384, true), roughness: 0.97 }), 'plasterDamp');
  const ceilMat = dressPainted(new THREE.MeshStandardMaterial({ map: woodPlanksTexture(rnd, 'dark', 7, true, 4, 2.5), roughness: 0.9 }), 'salt', 3);
  const sh = buildShell(b, def, {
    floorMat,
    wallMat,
    ceilMat,
    wallT: 0.5,
    doorW: 2.5,
    doorH: 3.0,
    beam: { mat: pal.woodDark, along: 'x', spacing: 3.1, w: 0.26, h: 0.32 },
  });
  void hw;
  void hd;

  buildExit(b, sh, { label: 'WYJŚCIE', frameMat: pal.woodDark, intensity: 26 });
  b.add(new THREE.HemisphereLight(0xb9c2d2, 0x3a3226, 0.8));

  // --- stone aisle runner
  const runnerTex = canvasTexture(256, 384, (ctx, cw, ch) => {
    ctx.fillStyle = '#5a1f1a';
    ctx.fillRect(0, 0, cw, ch);
    for (let i = 0; i < 40; i++) {
      ctx.fillStyle = `rgba(30,10,8,${0.05 + rnd() * 0.1})`;
      ctx.fillRect(rnd() * cw, rnd() * ch, 4 + rnd() * 24, 2 + rnd() * 6);
    }
    ctx.strokeStyle = '#b08d3c';
    ctx.lineWidth = 7;
    ctx.strokeRect(12, 0, cw - 24, ch);
    ctx.strokeStyle = '#7a2a20';
    ctx.lineWidth = 3;
    ctx.strokeRect(24, 0, cw - 48, ch);
    // diamond motifs
    ctx.fillStyle = '#b08d3c';
    for (let y = 40; y < ch; y += 96) {
      ctx.save();
      ctx.translate(cw / 2, y);
      ctx.rotate(Math.PI / 4);
      ctx.fillRect(-17, -17, 34, 34);
      ctx.fillStyle = '#5a1f1a';
      ctx.fillRect(-10, -10, 20, 20);
      ctx.fillStyle = '#b08d3c';
      ctx.fillRect(-5, -5, 10, 10);
      ctx.restore();
    }
  });
  const runnerMat = dressPainted(new THREE.MeshStandardMaterial({ map: runnerTex, roughness: 0.96 }), 'cloth');
  planeMesh(b, runnerMat, 2.3, 11.6, 0, 0.012, 2.9, { rx: -Math.PI / 2 });

  // --- columns and arch ribs
  const colZ = [4.6, 0.2, -4.2];
  for (const z of colZ) {
    for (const sx of [-1, 1] as const) {
      const cx = sx * 7.0;
      box(b, pal.stoneDark, 0.9, 0.42, 0.9, cx, 0, z);
      cyl(b, pal.stone, 0.44, 0.48, 0.24, cx, 0.42, z, { seg: 18 });
      cyl(b, pal.stone, 0.3, 0.34, 4.2, cx, 0.66, z, { seg: 18 });
      cyl(b, pal.stoneDark, 0.37, 0.37, 0.1, cx, 3.3, z, { seg: 18 });
      cyl(b, pal.stone, 0.34, 0.3, 0.24, cx, 4.86, z, { seg: 18 });
      box(b, pal.stoneDark, 0.82, 0.24, 0.82, cx, 5.1, z);
      b.colliderAt(cx, z, 0.92, 0.92);
    }
    // arch rib (flattened semi-circular torus across the nave)
    const archGeo = new THREE.TorusGeometry(7.0, 0.18, 8, 30, Math.PI);
    const arch = new THREE.Mesh(archGeo, pal.stoneDark);
    arch.position.set(0, 5.34, z);
    arch.scale.set(1, 0.24, 1);
    b.add(arch);
    box(b, pal.stone, 0.42, 0.42, 0.5, 0, 6.72, z);
  }

  // --- stained glass windows on both side walls (with alternating bias)
  let winIdx = 0;
  for (const sx of [-1, 1] as const) {
    for (const z of colZ) {
      const tex = stainedGlassTexture(rnd, (winIdx + (sx > 0 ? 1 : 0)) % 2 === 0);
      addWindow(b, sx * (hw - 0.05), 3.85, z, 1.3, 2.5, sx > 0 ? -Math.PI / 2 : Math.PI / 2, {
        frameMat: pal.stoneDark,
        paneMat: paintMaterial(tex, false),
        arch: true,
        cross: false,
      });
      winIdx++;
    }
  }
  pointLight(b, 0x86a9d6, 11, 13, -5.4, 3.8, 0.2, 2);
  pointLight(b, 0x86a9d6, 11, 13, 5.4, 3.8, 0.2, 2);

  // rose window above the altar
  {
    const roseTex = canvasTexture(256, 256, (ctx, cw, ch) => {
      ctx.fillStyle = '#0f0c0a';
      ctx.fillRect(0, 0, cw, ch);
      const cols = ['#3a6a9a', '#2f5a86', '#5a8ab0', '#d8a13a', '#c9812f', '#7a3a2a', '#e8c46a', '#3a7a6a'];
      for (let ring = 0; ring < 4; ring++) {
        const r0 = 20 + ring * 26;
        const r1 = r0 + 26;
        const n = 8 + ring * 6;
        for (let i = 0; i < n; i++) {
          const a0 = (i / n) * Math.PI * 2;
          const a1 = ((i + 0.86) / n) * Math.PI * 2;
          ctx.beginPath();
          ctx.arc(cw / 2, ch / 2, r1, a0, a1);
          ctx.arc(cw / 2, ch / 2, r0, a1, a0, true);
          ctx.closePath();
          ctx.fillStyle = cols[(i + ring * 3) % cols.length];
          ctx.fill();
          ctx.strokeStyle = '#100d0a';
          ctx.lineWidth = 3;
          ctx.stroke();
        }
      }
      const g = ctx.createRadialGradient(cw / 2, ch / 2, 2, cw / 2, ch / 2, 26);
      g.addColorStop(0, '#fff3c4');
      g.addColorStop(0.6, '#e6a03a');
      g.addColorStop(1, '#7a3a1a');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cw / 2, ch / 2, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#100d0a';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(cw / 2, ch / 2, 122, 0, Math.PI * 2);
      ctx.stroke();
    });
    const circleGeo = new THREE.CircleGeometry(0.95, 32);
    const roseMat = paintMaterial(roseTex, false);
    const rose = new THREE.Mesh(circleGeo, roseMat);
    rose.position.set(0, 5.72, -hd + 0.07);
    b.add(rose);
    const ringGeo = new THREE.TorusGeometry(0.98, 0.1, 8, 32);
    const ring = new THREE.Mesh(ringGeo, pal.stoneDark);
    ring.position.set(0, 5.72, -hd + 0.09);
    b.add(ring);
    pointLight(b, 0x8fa8cc, 7, 9, 0, 5.3, -hd + 1.2, 2);
  }

  // --- pews (4 rows on each side of the aisle)
  for (const z of [5.7, 3.8, 1.9, 0.0]) {
    for (const sx of [-1, 1] as const) {
      addBench(b, pal.woodMid, sx * 4.1, z, 2.7, Math.PI, { depth: 0.5, seatH: 0.46, backH: 1.05, armrests: true });
      // kneeler
      box(b, pal.woodDark, 2.5, 0.07, 0.22, sx * 4.1, 0.1, z + 0.52);
      // carved end finial
      for (const ex2 of [-1, 1] as const) {
        box(b, pal.woodDark, 0.1, 1.3, 0.1, sx * 4.1 + ex2 * 1.31, 0, z - 0.2);
        sphere(b, pal.wood, 0.075, sx * 4.1 + ex2 * 1.31, 1.37, z - 0.2, 1, 1.3, 1);
      }
    }
  }

  // --- altar platform + heavy oak table
  box(b, pal.stoneDark, 4.6, 0.14, 1.9, 0, 0, -6.1);
  b.collider(-2.3, 2.3, -7.05, -5.15);
  const altarZ = -5.85;
  addTable(b, pal, 0, altarZ, 3.4, 1.25, 0.9, pal.woodMid, pal.woodDark, { thick: 0.12, leg: 0.14, collide: false, apron: false });
  // carved front panel
  box(b, pal.woodDark, 2.9, 0.72, 0.07, 0, 0.14, altarZ + 0.56);
  for (const px of [-0.9, -0.3, 0.3, 0.9]) {
    box(b, pal.woodMid, 0.3, 0.5, 0.03, px, 0.25, altarZ + 0.6);
    // gilded cross
    box(b, pal.brass, 0.035, 0.24, 0.03, px, 0.38, altarZ + 0.615);
    box(b, pal.brass, 0.14, 0.035, 0.03, px, 0.48, altarZ + 0.615);
  }
  // brass corner caps on the table
  for (const sx of [-1, 1] as const) for (const sz of [-1, 1] as const) {
    box(b, pal.brassDark, 0.16, 0.14, 0.16, sx * 1.63, 0.9, altarZ + sz * 0.55);
  }
  const altarTop = 1.045;
  // white altar cloth with embroidered drop
  box(b, pal.paper, 3.46, 0.012, 1.3, 0, altarTop, altarZ);
  box(b, pal.paper, 3.46, 0.42, 0.016, 0, 0.62, altarZ + 0.66);
  for (let i = -6; i <= 6; i++) box(b, pal.brass, 0.03, 0.42, 0.02, i * 0.26, 0.62, altarZ + 0.672);
  box(b, pal.brass, 3.46, 0.03, 0.022, 0, 0.62, altarZ + 0.674);
  box(b, pal.brass, 3.46, 0.03, 0.022, 0, 1.01, altarZ + 0.674);

  // open parish register (1947)
  {
    const bookY = altarTop + 0.02;
    const bookZ = altarZ + 0.05;
    box(b, pal.woodDark, 1.36, 0.05, 0.95, 0, bookY, bookZ);
    box(b, pal.paperOld, 0.66, 0.055, 0.88, -0.33, bookY + 0.05, bookZ, { rz: 0.05 });
    box(b, pal.paperOld, 0.66, 0.055, 0.88, 0.33, bookY + 0.05, bookZ, { rz: -0.05 });
    // page surfaces (top-facing)
    const lp = paintMaterial(bookPageTexture('left'), false);
    const rp = paintMaterial(bookPageTexture('right'), false);
    planeMesh(b, lp, 0.62, 0.84, -0.33, bookY + 0.118, bookZ, { rx: -Math.PI / 2, rz: 0.05 });
    planeMesh(b, rp, 0.62, 0.84, 0.33, bookY + 0.118, bookZ, { rx: -Math.PI / 2, rz: -0.05 });
    // spine shadow + ribbon
    box(b, pal.woodDark, 0.07, 0.02, 0.9, 0, bookY + 0.1, bookZ);
    box(b, pal.velvetRed, 0.035, 0.012, 0.55, 0.02, bookY + 0.125, bookZ + 0.32, { rx: 0.28 });
    // small brass page-corners
    for (const sx of [-1, 1] as const) {
      box(b, pal.brass, 0.06, 0.02, 0.06, sx * 0.65, bookY + 0.02, bookZ - 0.46);
      box(b, pal.brass, 0.06, 0.02, 0.06, sx * 0.65, bookY + 0.02, bookZ + 0.46);
    }
  }
  // altar candlesticks + bell + inkwell
  const altarFlames: Array<{ mat: THREE.MeshBasicMaterial; flame: THREE.Mesh }> = [];
  for (const sx of [-1, 1] as const) {
    const cx = sx * 1.28;
    const cz = altarZ + 0.05;
    cyl(b, pal.brass, 0.1, 0.15, 0.05, cx, altarTop, cz, { seg: 14 });
    cyl(b, pal.brass, 0.03, 0.045, 0.16, cx, altarTop + 0.05, cz, { seg: 10 });
    sphere(b, pal.brass, 0.055, cx, altarTop + 0.24, cz, 1, 0.8, 1);
    cyl(b, pal.brass, 0.025, 0.035, 0.2, cx, altarTop + 0.3, cz, { seg: 10 });
    cyl(b, pal.brass, 0.1, 0.065, 0.035, cx, altarTop + 0.5, cz, { seg: 14 });
    const c = addCandle(b, pal, cx, altarTop + 0.535, cz, 0.36, 0.034);
    altarFlames.push({ mat: c.mat, flame: c.flame });
  }
  // small hand bell
  cyl(b, pal.brass, 0.03, 0.09, 0.12, -0.72, altarTop + 0.012, altarZ + 0.35, { seg: 12 });
  sphere(b, pal.brass, 0.035, -0.72, altarTop + 0.155, altarZ + 0.35);
  cyl(b, pal.woodDark, 0.018, 0.018, 0.12, -0.72, altarTop + 0.16, altarZ + 0.35, { seg: 8 });
  // inkwell + quill
  cyl(b, pal.tinBlueDark, 0.045, 0.055, 0.06, 0.78, altarTop + 0.012, altarZ + 0.36, { seg: 10 });
  box(b, pal.paper, 0.025, 0.34, 0.05, 0.82, altarTop + 0.06, altarZ + 0.37, { rz: -0.5, ry: 0.4 });
  const altarLight = pointLight(b, 0xffb45a, 13, 8, 0, altarTop + 0.95, altarZ + 0.2, 2);

  // --- standing candelabra flanking the sanctuary
  const candFlames: Array<{ mat: THREE.MeshBasicMaterial; flame: THREE.Mesh; seed: number }> = [];
  const addCandelabra = (x: number, z: number): void => {
    cyl(b, pal.ironDark, 0.28, 0.34, 0.06, x, 0, z, { seg: 8 });
    cyl(b, pal.ironDark, 0.035, 0.055, 1.34, x, 0.06, z, { seg: 8 });
    box(b, pal.ironDark, 0.66, 0.04, 0.04, x, 1.37, z);
    cyl(b, pal.ironDark, 0.022, 0.03, 0.18, x, 1.4, z, { seg: 8 });
    for (const [ox, oy, h] of [
      [-0.3, 1.38, 0.1],
      [0.3, 1.38, 0.1],
      [0, 1.58, 0.0],
    ] as const) {
      if (ox !== 0) box(b, pal.ironDark, Math.abs(ox), 0.035, 0.035, x + ox / 2, oy - 0.06, z);
      cyl(b, pal.brassDark, 0.085, 0.05, 0.035, x + ox, oy, z, { seg: 12 });
      const ch = ox === 0 ? 0.34 : 0.27;
      const c = addCandle(b, pal, x + ox, oy + 0.035, z, ch + h, 0.032);
      candFlames.push({ mat: c.mat, flame: c.flame, seed: rnd() * 20 });
    }
    b.colliderAt(x, z, 0.45, 0.45);
    pointLight(b, 0xffb055, 12, 8, x, 2.0, z, 2);
  };
  addCandelabra(-2.55, -4.55);
  addCandelabra(2.55, -4.55);

  // --- vestment wardrobe (szafa na ornaty) in the back-left corner
  {
    const g = new THREE.Group();
    g.position.set(-7.3, 0, -7.25);
    g.rotation.y = Math.PI / 2;
    b.add(g);
    const p = { parent: g };
    // plinth & lower cabinet
    box(b, pal.woodDark, 2.34, 0.12, 0.98, 0, 0, 0, p);
    box(b, pal.woodDark, 2.24, 0.86, 0.9, 0, 0.12, 0, p);
    for (const dx of [-0.52, 0.52]) {
      box(b, pal.woodMid, 0.95, 0.68, 0.03, dx, 0.2, 0.46, p);
      box(b, pal.brass, 0.05, 0.05, 0.04, dx + (dx < 0 ? 0.38 : -0.38), 0.55, 0.49, p);
    }
    box(b, pal.woodDark, 2.4, 0.09, 1.02, 0, 0.98, 0, p);
    // back and sides of hutch
    box(b, pal.woodDark, 2.24, 1.72, 0.07, 0, 1.07, -0.42, p);
    box(b, pal.woodDark, 0.09, 1.72, 0.9, -1.1, 1.07, 0, p);
    box(b, pal.woodDark, 0.09, 1.72, 0.9, 1.1, 1.07, 0, p);
    box(b, pal.woodDark, 2.44, 0.12, 1.04, 0, 2.78, 0, p);
    // carved cornice + cross
    box(b, pal.woodMid, 2.6, 0.13, 1.12, 0, 2.9, 0, p);
    box(b, pal.brass, 0.07, 0.42, 0.05, 0, 3.05, 0.5, p);
    box(b, pal.brass, 0.28, 0.07, 0.05, 0, 3.22, 0.5, p);
    // rail + vestments
    cyl(b, pal.brassDark, 0.025, 0.025, 2.1, 0, 2.55 - 1.05, 0, { seg: 8, rz: Math.PI / 2, parent: g });
    const robes: Array<[number, THREE.Material, number]> = [
      [-0.78, dress(new THREE.MeshStandardMaterial({ color: 0x4a2c3c, roughness: 0.9 }), 'cloth'), 1.28],
      [-0.3, dress(new THREE.MeshStandardMaterial({ color: 0xa67c2e, roughness: 0.85 }), 'cloth'), 1.36],
      [0.18, dress(new THREE.MeshStandardMaterial({ color: 0xd8ccb0, roughness: 0.9 }), 'cloth'), 1.24],
      [0.64, dress(new THREE.MeshStandardMaterial({ color: 0x2f4a3c, roughness: 0.9 }), 'cloth'), 1.3],
      [0.98, dress(new THREE.MeshStandardMaterial({ color: 0x7a2a22, roughness: 0.9 }), 'cloth'), 1.18],
    ];
    for (const [rx, rm, rh] of robes) {
      box(b, rm, 0.4, rh, 0.14, rx, 2.52 - rh, 0.02, p);
      // shoulders / sleeves
      box(b, rm, rh > 1.3 ? 0.62 : 0.54, 0.16, 0.16, rx, 2.52 - 0.2, 0.02, p);
      // gold orphrey trim
      box(b, pal.brass, 0.075, rh - 0.06, 0.03, rx, 2.5 - rh, 0.1, p);
      box(b, pal.brass, 0.075, 0.075, 0.03, rx - 0.13, 2.52 - 0.2 - 0.12, 0.11, p);
      box(b, pal.brass, 0.075, 0.075, 0.03, rx + 0.13, 2.52 - 0.2 - 0.12, 0.11, p);
      // hanger
      box(b, pal.wood, 0.045, 0.2, 0.045, rx, 2.5, 0.02, p);
    }
    // open doors with crosses
    for (const sx of [-1, 1] as const) {
      const door = new THREE.Group();
      door.position.set(sx * 1.12, 1.08, 0.44);
      door.rotation.y = sx * -1.15;
      g.add(door);
      const dp = { parent: door };
      box(b, pal.woodMid, 1.06, 1.66, 0.05, -sx * 0.53, 0, 0, dp);
      box(b, pal.woodDark, 0.7, 1.2, 0.02, -sx * 0.53, 0.22, 0.035, dp);
      box(b, pal.brass, 0.045, 0.3, 0.03, -sx * 0.53, 0.6, 0.055, dp);
      box(b, pal.brass, 0.18, 0.045, 0.03, -sx * 0.53, 0.78, 0.055, dp);
      sphere(b, pal.brass, 0.04, -sx * 0.97, 0.85, 0.06, 1, 1, 0.7, dp);
    }
  }
  b.collider(-7.95, -6.75, -8.5, -6.1);

  // --- spiral staircase up to the bell (back-right corner)
  {
    const cx = 6.15;
    const cz = -6.15;
    cyl(b, pal.woodDark, 0.11, 0.13, H, cx, 0, cz, { seg: 12 });
    const steps = 16;
    const handPoints: THREE.Vector3[] = [];
    for (let i = 0; i < steps; i++) {
      const a = -0.6 + i * 0.56;
      const y = 0.12 + i * 0.37;
      const r = 0.68;
      const sx = cx + Math.cos(a) * r;
      const sz = cz + Math.sin(a) * r;
      box(b, i % 2 ? pal.woodMid : pal.wood, 1.22, 0.075, 0.42, sx, y, sz, { ry: -a });
      // outer baluster
      const bx = cx + Math.cos(a) * 1.24;
      const bz = cz + Math.sin(a) * 1.24;
      cyl(b, pal.ironDark, 0.022, 0.026, 0.86, bx, y + 0.04, bz, { seg: 6 });
      handPoints.push(new THREE.Vector3(bx, y + 0.92, bz));
    }
    // climbing handrail
    const railCurve = new THREE.CatmullRomCurve3(handPoints);
    const tubeGeo = new THREE.TubeGeometry(railCurve, 80, 0.045, 6, false);
    b.add(new THREE.Mesh(tubeGeo, pal.woodDark));
    // top landing
    box(b, pal.woodDark, 1.0, 0.09, 1.0, 7.1, 5.95, -7.0);
    b.collider(cx - 1.32, cx + 1.35, cz - 1.32, cz + 1.35);

    // bell + yoke hanging in the ceiling opening
    const bellMat = dress(new THREE.MeshStandardMaterial({ color: 0x8a6a2a, roughness: 0.42, metalness: 0.82, side: THREE.DoubleSide }), 'metal');
    const bell = meshAt(b, b.cylGeo(0.24, 0.52, 0.66, 20, true), bellMat, cx - 0.75, 6.2, cz + 0.35);
    bell.scale.set(1, 1, 1);
    // bell lip ring
    const lip = new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.035, 6, 22), pal.brassDark);
    lip.position.set(cx - 0.75, 5.87, cz + 0.35);
    lip.rotation.x = Math.PI / 2;
    b.add(lip);
    box(b, pal.woodDark, 1.2, 0.16, 0.2, cx - 0.75, 6.86, cz + 0.35);
    box(b, pal.woodDark, 0.14, 0.3, 0.24, cx - 0.75, 6.6, cz + 0.35);
    sphere(b, pal.iron, 0.1, cx - 0.75, 5.95, cz + 0.35);
    cyl(b, pal.iron, 0.03, 0.03, 0.3, cx - 0.75, 5.68, cz + 0.35, { seg: 6 });
    // dark belfry shaft fading upward
    const shaftMat = new THREE.MeshBasicMaterial({ color: 0x14110e, side: THREE.BackSide });
    meshAt(b, b.cylGeo(0.95, 0.95, H - 6.0, 16, true), shaftMat, cx - 0.75, 6.0 + (H - 6.0) / 2, cz + 0.35);
  }

  // --- hanging bell rope
  {
    const px = 4.25;
    const pz = -4.45;
    const pivot = new THREE.Group();
    pivot.position.set(px, H - 0.05, pz);
    b.add(pivot);
    const ropeMat = dress(new THREE.MeshStandardMaterial({ color: 0xb49a68, roughness: 0.95 }), 'cloth');
    const rope = meshAt(b, b.cylGeo(0.042, 0.042, 5.45, 8, false), ropeMat, 0, -2.72, 0, { parent: pivot });
    // twisted strands suggestion: thin darker rings
    for (let i = 0; i < 14; i++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.046, 0.012, 5, 10), pal.sepia);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(0, -0.35 - i * 0.36, 0);
      pivot.add(ring);
    }
    // handle + knot
    sphere(b, ropeMat, 0.09, 0, -5.42, 0, 1, 1.25, 1, { parent: pivot });
    cyl(b, pal.woodDark, 0.05, 0.06, 0.36, 0, -5.68, 0, { seg: 10, parent: pivot });
    sphere(b, pal.brassDark, 0.065, 0, -5.72, 0, 1, 1, 1, { parent: pivot });
    b.updaters.push((t) => {
      pivot.rotation.z = Math.sin(t * 0.85) * 0.035;
      pivot.rotation.x = Math.cos(t * 0.62 + 0.4) * 0.025;
      rope.scale.y = 1 + Math.sin(t * 0.85 + 1.2) * 0.002;
    });
  }

  // --- holy water font & votive candle stand near the entrance
  {
    const fx = 3.25;
    const fz = hd - 1.25;
    cyl(b, pal.stoneDark, 0.34, 0.4, 0.1, fx, 0, fz, { seg: 18 });
    cyl(b, pal.stone, 0.15, 0.2, 0.68, fx, 0.1, fz, { seg: 16 });
    cyl(b, pal.stone, 0.32, 0.18, 0.22, fx, 0.78, fz, { seg: 18 });
    cyl(b, pal.glassDark, 0.26, 0.26, 0.03, fx, 0.97, fz, { seg: 18 });
    b.colliderAt(fx, fz, 0.62, 0.62);

    const vx = -3.4;
    const vz = hd - 1.0;
    box(b, pal.ironDark, 0.82, 0.06, 0.4, vx, 0.62, vz);
    for (const ox of [-0.32, 0.32]) for (const oz of [-0.14, 0.14]) box(b, pal.ironDark, 0.045, 0.62, 0.045, vx + ox, 0, vz + oz);
    box(b, pal.ironDark, 0.82, 0.08, 0.05, vx, 0.95, vz - 0.18);
    for (const ox of [-0.385, 0.385]) box(b, pal.ironDark, 0.045, 0.28, 0.045, vx + ox, 0.68, vz - 0.18);
    const standFlames: Array<{ mat: THREE.MeshBasicMaterial; flame: THREE.Mesh; seed: number }> = [];
    for (let i = 0; i < 5; i++) {
      const cx = vx - 0.3 + i * 0.15;
      cyl(b, pal.brassDark, 0.055, 0.065, 0.03, cx, 0.68, vz + 0.02, { seg: 10 });
      const h = 0.12 + (i % 3) * 0.05;
      const c = addCandle(b, pal, cx, 0.71, vz + 0.02, h, 0.026);
      standFlames.push({ mat: c.mat, flame: c.flame, seed: rnd() * 20 });
    }
    b.colliderAt(vx, vz, 0.9, 0.5);
    pointLight(b, 0xffb055, 8, 6, vx, 1.25, vz, 2);
  }

  // wall plaque above exit inside
  {
    const tex = signTexture(['ZAKRYSTIA', 'i Dzwonnica'], { w: 512, h: 180, bg: '#3a2c1c', color: '#e6cf9a', border: '#b08d3c' });
    paintSign(b, tex, 1.9, 0.68, 0, 3.65, -hd + 0.07);
  }

  // salt drifts in corners
  saltDrift(b, pal.salt, -hw + 0.55, hd - 0.55, 0.5);
  saltDrift(b, pal.salt, hw - 0.6, hd - 0.7, 0.42);
  saltDrift(b, pal.salt, -hw + 0.6, -hd + 0.5, 0.4);

  // flicker updater for all altar/votive candles
  b.updaters.push((t) => {
    for (const f of candFlames) {
      const k = 0.75 + 0.22 * Math.sin(t * 8.6 + f.seed) + 0.12 * Math.sin(t * 19.3 + f.seed * 1.7);
      f.flame.scale.y = 1.75 * (0.82 + 0.25 * k);
      f.flame.scale.x = 0.8 * (1 - 0.12 * k);
      f.mat.color.setRGB(1, 0.68 + 0.18 * k, 0.28 + 0.14 * k);
    }
    for (const f of altarFlames) {
      const k = 0.8 + 0.2 * Math.sin(t * 10.2 + 1.1);
      f.flame.scale.y = 1.75 * (0.85 + 0.2 * k);
      f.mat.color.setRGB(1, 0.72 + 0.12 * k, 0.34 + 0.1 * k);
    }
    altarLight.intensity = 13 * (0.86 + 0.1 * Math.sin(t * 7.7) + 0.06 * Math.sin(t * 18.2));
  });

  return {
    group: b.group,
    colliders: b.colliders,
    update: (t: number) => {
      for (const fn of b.updaters) fn(t);
    },
  };
}

/* -------------------------------------------------------------------------- */
/*  3. CINEMA — Kino „Bałtyk” i Ewidencja Ludności                            */
/* -------------------------------------------------------------------------- */

function filmFrameTexture(): THREE.CanvasTexture {
  const r = makeRng(4711);
  const tex = canvasTexture(768, 336, (ctx, cw, ch) => {
    // sepia sky
    const sky = ctx.createLinearGradient(0, 0, 0, ch);
    sky.addColorStop(0, '#3d2c1c');
    sky.addColorStop(0.35, '#8a6434');
    sky.addColorStop(0.62, '#d2a55f');
    sky.addColorStop(0.66, '#b98a4a');
    sky.addColorStop(1, '#4a3320');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, cw, ch);
    const horizon = ch * 0.64;
    // sun / moon
    const mg = ctx.createRadialGradient(cw * 0.3, ch * 0.34, 4, cw * 0.3, ch * 0.34, 78);
    mg.addColorStop(0, '#fff0c8');
    mg.addColorStop(0.35, '#e8b866');
    mg.addColorStop(1, 'rgba(180,120,50,0)');
    ctx.fillStyle = mg;
    ctx.fillRect(0, 0, cw, horizon);
    // sea
    ctx.fillStyle = '#3a2a1c';
    ctx.fillRect(0, horizon, cw, ch - horizon);
    for (let i = 0; i < 70; i++) {
      ctx.fillStyle = `rgba(240,200,130,${0.06 + r() * 0.22})`;
      const y = horizon + 4 + r() * (ch - horizon - 8);
      const ww = 20 + r() * 120;
      const x = cw * 0.3 - ww / 2 + (r() - 0.5) * 180 * (1 - (y - horizon) / (ch - horizon));
      ctx.fillRect(x, y, ww, 2);
    }
    // lighthouse on the right
    const lx = cw * 0.8;
    ctx.fillStyle = '#1b130c';
    ctx.beginPath();
    ctx.moveTo(lx - 26, horizon + 4);
    ctx.lineTo(lx - 14, horizon - 150);
    ctx.lineTo(lx + 14, horizon - 150);
    ctx.lineTo(lx + 26, horizon + 4);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#c9a25a';
    ctx.fillRect(lx - 18, horizon - 168, 36, 16);
    ctx.fillStyle = '#1b130c';
    ctx.beginPath();
    ctx.moveTo(lx - 22, horizon - 168);
    ctx.lineTo(lx, horizon - 190);
    ctx.lineTo(lx + 22, horizon - 168);
    ctx.closePath();
    ctx.fill();
    // lighthouse beam
    const bg = ctx.createLinearGradient(lx, horizon - 160, lx - 420, horizon - 90);
    bg.addColorStop(0, 'rgba(255,225,150,0.75)');
    bg.addColorStop(1, 'rgba(255,225,150,0)');
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.moveTo(lx - 10, horizon - 164);
    ctx.lineTo(lx - 460, horizon - 150);
    ctx.lineTo(lx - 460, horizon - 30);
    ctx.closePath();
    ctx.fill();
    // glow lamp
    ctx.fillStyle = '#ffe9a8';
    ctx.beginPath();
    ctx.arc(lx, horizon - 160, 9, 0, Math.PI * 2);
    ctx.fill();
    // little boat
    ctx.fillStyle = '#140e08';
    ctx.beginPath();
    ctx.moveTo(cw * 0.46, horizon + 26);
    ctx.lineTo(cw * 0.56, horizon + 26);
    ctx.lineTo(cw * 0.535, horizon + 40);
    ctx.lineTo(cw * 0.485, horizon + 40);
    ctx.closePath();
    ctx.fill();
    ctx.fillRect(cw * 0.508, horizon - 14, 4, 42);
    ctx.beginPath();
    ctx.moveTo(cw * 0.512, horizon - 14);
    ctx.lineTo(cw * 0.512, horizon + 20);
    ctx.lineTo(cw * 0.552, horizon + 20);
    ctx.closePath();
    ctx.fill();
    // film title card
    ctx.fillStyle = '#f1e3c0';
    ctx.font = 'italic 24px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('„Światło na mieliźnie”', cw / 2, 34);
    ctx.font = '15px Georgia, serif';
    ctx.fillStyle = 'rgba(241,227,192,0.8)';
    ctx.fillText('Kino Bałtyk — kronika tygodnia 1947', cw / 2, 56);
    // film grain + scratches
    for (let i = 0; i < 900; i++) {
      ctx.fillStyle = r() > 0.5 ? `rgba(255,240,210,${r() * 0.1})` : `rgba(0,0,0,${r() * 0.16})`;
      ctx.fillRect(r() * cw, r() * ch, 1 + r() * 2, 1 + r() * 2);
    }
    for (let i = 0; i < 9; i++) {
      const x = r() * cw;
      ctx.fillStyle = `rgba(250,235,200,${0.06 + r() * 0.12})`;
      ctx.fillRect(x, 0, 1 + r() * 2, ch);
    }
    // frame vignette
    const vg = ctx.createRadialGradient(cw / 2, ch / 2, ch * 0.3, cw / 2, ch / 2, cw * 0.66);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(10,6,3,0.72)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, cw, ch);
    ctx.strokeStyle = '#120c07';
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, cw - 10, ch - 10);
  });
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function posterTexture(title: string, sub: string, c1: string, c2: string, motif: 'sea' | 'light' | 'salt', seed: number): THREE.CanvasTexture {
  const r = makeRng(seed);
  const tex = canvasTexture(256, 360, (ctx, cw, ch) => {
    const g = ctx.createLinearGradient(0, 0, 0, ch);
    g.addColorStop(0, c1);
    g.addColorStop(1, c2);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, cw, ch);
    // paper grain
    for (let i = 0; i < 260; i++) {
      ctx.fillStyle = r() > 0.5 ? 'rgba(255,240,210,0.04)' : 'rgba(20,12,6,0.06)';
      ctx.fillRect(r() * cw, r() * ch, 2 + r() * 8, 2 + r() * 2);
    }
    ctx.fillStyle = 'rgba(18,12,8,0.86)';
    if (motif === 'sea') {
      ctx.fillRect(0, ch * 0.62, cw, ch * 0.38);
      for (let i = 0; i < 9; i++) ctx.fillRect(20 + r() * 180, ch * 0.64 + r() * 110, 30 + r() * 60, 3);
      ctx.beginPath();
      ctx.moveTo(70, ch * 0.7);
      ctx.lineTo(190, ch * 0.7);
      ctx.lineTo(170, ch * 0.78);
      ctx.lineTo(90, ch * 0.78);
      ctx.fill();
      ctx.fillRect(128, ch * 0.52, 5, 68);
      ctx.beginPath();
      ctx.moveTo(132, ch * 0.52);
      ctx.lineTo(132, ch * 0.68);
      ctx.lineTo(182, ch * 0.68);
      ctx.fill();
    } else if (motif === 'light') {
      ctx.fillRect(cw * 0.42, ch * 0.24, cw * 0.16, ch * 0.46);
      ctx.beginPath();
      ctx.moveTo(cw * 0.36, ch * 0.66);
      ctx.lineTo(cw * 0.5, ch * 0.2);
      ctx.lineTo(cw * 0.64, ch * 0.66);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,230,160,0.55)';
      ctx.beginPath();
      ctx.moveTo(cw * 0.44, ch * 0.2);
      ctx.lineTo(0, ch * 0.1);
      ctx.lineTo(0, ch * 0.42);
      ctx.fill();
      ctx.fillStyle = 'rgba(18,12,8,0.86)';
      ctx.fillRect(0, ch * 0.7, cw, ch * 0.3);
    } else {
      for (let i = 0; i < 7; i++) {
        ctx.beginPath();
        ctx.moveTo(r() * cw, ch * 0.78);
        ctx.lineTo(40 + r() * 60, ch * 0.36 + r() * 90);
        ctx.lineTo(-20 + r() * 60, ch * 0.82);
        ctx.fill();
      }
      ctx.fillRect(0, ch * 0.8, cw, ch * 0.2);
    }
    ctx.fillStyle = '#f4e6c2';
    ctx.textAlign = 'center';
    ctx.font = 'bold 30px Georgia, serif';
    const words = title.split(' ');
    words.forEach((wd, i) => ctx.fillText(wd, cw / 2, 48 + i * 34));
    ctx.font = 'italic 16px Georgia, serif';
    ctx.fillStyle = '#e8cf96';
    ctx.fillText(sub, cw / 2, ch - 26);
    ctx.strokeStyle = '#e0c384';
    ctx.lineWidth = 5;
    ctx.strokeRect(8, 8, cw - 16, ch - 16);
  });
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function checkerTexture(rnd: Rng, rx: number, ry: number): THREE.CanvasTexture {
  const cols = ['#c9b590', '#8a6a44', '#b9a27c', '#5a4630', '#c9b590', '#4f6f79'];
  return canvasTexture(
    512,
    512,
    (ctx, cw, ch) => {
      const n = 8;
      const c = cw / n;
      for (let y = 0; y < n; y++) {
        for (let x = 0; x < n; x++) {
          const even = (x + y) % 2 === 0;
          ctx.fillStyle = even ? (x % 4 === 0 && y % 4 === 0 ? cols[5] : '#c4b08a') : (x % 3 === 0 ? cols[2] : '#7c5c38');
          ctx.fillRect(x * c, y * c, c, c);
          if ((x + y) % 2 === 0) {
            ctx.fillStyle = 'rgba(60,40,20,0.25)';
            ctx.fillRect(x * c + c * 0.3, y * c + c * 0.3, c * 0.4, c * 0.4);
          }
        }
      }
      for (let i = 0; i < 300; i++) {
        ctx.fillStyle = `rgba(30,20,10,${0.02 + rnd() * 0.05})`;
        ctx.fillRect(rnd() * cw, rnd() * ch, 2 + rnd() * 10, 2 + rnd() * 4);
      }
    },
    rx,
    ry,
  );
}

export function addDeskLamp(b: Builder, pal: Palette, x: number, y: number, z: number, ry = 0, intensity = 9, color = 0xffc27a): THREE.PointLight {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = ry;
  b.add(g);
  const p = { parent: g };
  cyl(b, pal.brassDark, 0.1, 0.12, 0.035, 0, 0, 0, { seg: 14, ...p });
  cyl(b, pal.brass, 0.018, 0.022, 0.36, 0, 0.035, 0, { seg: 8, ...p });
  // bent arm
  box(b, pal.brass, 0.03, 0.03, 0.32, 0, 0.38, 0.1, { rx: 0.5, ...p });
  // green enamel shade
  const shadeDef = new THREE.MeshStandardMaterial({ color: 0x2f5a45, roughness: 0.35, metalness: 0.2, side: THREE.DoubleSide });
  meshAt(b, b.cylGeo(0.045, 0.17, 0.13, 16, true), shadeDef, 0, 0.4, 0.25, p);
  sphere(b, glowMaterial(0xffd58a), 0.05, 0, 0.4, 0.25, 1, 0.8, 1, p);
  const light = pointLight(b, color, intensity, 5.5, 0, 0.34, 0.3);
  g.add(light);
  light.position.set(0, 0.34, 0.3);
  return light;
}

export function addTypewriter(b: Builder, pal: Palette, x: number, y: number, z: number, ry = 0): void {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = ry;
  b.add(g);
  const p = { parent: g };
  box(b, pal.ironDark, 0.42, 0.09, 0.36, 0, 0.02, 0, p);
  // sloped keyboard
  box(b, pal.black, 0.4, 0.05, 0.2, 0, 0.1, 0.09, { rx: 0.32, ...p });
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 8; c++) {
      cyl(b, pal.enamelWhite, 0.015, 0.015, 0.015, -0.16 + c * 0.045 + r * 0.01, 0.125 + r * 0.025, 0.12 - r * 0.04, { seg: 8, ...p });
    }
  }
  // carriage + roller + paper
  box(b, pal.steel, 0.5, 0.05, 0.07, 0, 0.19, -0.12, p);
  cyl(b, pal.black, 0.035, 0.035, 0.52, 0, 0.23 - 0.26, -0.12, { seg: 10, rz: Math.PI / 2, parent: g });
  box(b, pal.paper, 0.21, 0.26, 0.006, 0, 0.24, -0.16, { rx: -0.16, ...p });
  box(b, pal.brass, 0.03, 0.06, 0.03, 0.23, 0.2, -0.12, p);
  box(b, pal.brass, 0.03, 0.06, 0.03, -0.23, 0.2, -0.12, p);
}

function addFilingCabinet(
  b: Builder,
  pal: Palette,
  x: number,
  z: number,
  ry: number,
  o: { bodyMat?: THREE.Material; drawers?: number; openDrawer?: number; h?: number } = {},
): void {
  const bodyMat = o.bodyMat ?? pal.tinBlue;
  const drawers = o.drawers ?? 4;
  const H = o.h ?? 1.9;
  const W = 0.72;
  const D = 0.64;
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = ry;
  b.add(g);
  const p = { parent: g };
  box(b, pal.ironDark, W - 0.04, 0.06, D - 0.04, 0, 0, 0, p);
  box(b, bodyMat, W, H, D, 0, 0.06, 0, p);
  box(b, pal.tinBlueDark, W + 0.04, 0.05, D + 0.04, 0, 0.06 + H, 0, p);
  const dh = (H - 0.16) / drawers;
  for (let i = 0; i < drawers; i++) {
    const y = 0.12 + i * dh;
    const isOpen = o.openDrawer === i;
    const pull = isOpen ? 0.34 : 0;
    box(b, i % 2 ? pal.tinBlueDark : pal.tinBlue, W - 0.1, dh - 0.07, 0.035, 0, y + 0.02, D / 2 + 0.01 + pull, p);
    // label holder
    box(b, pal.brass, 0.16, 0.055, 0.02, 0, y + dh * 0.55, D / 2 + 0.04 + pull, p);
    box(b, pal.steelLight, 0.13, 0.04, 0.025, 0, y + dh * 0.55 + 0.008, D / 2 + 0.045 + pull, p);
    // handle
    box(b, pal.steelLight, 0.2, 0.035, 0.04, 0, y + dh * 0.28, D / 2 + 0.06 + pull, p);
    if (isOpen) {
      box(b, pal.tinBlueDark, W - 0.14, dh - 0.14, pull + 0.1, 0, y + 0.05, D / 2 + pull / 2, p);
      // folders inside open drawer
      for (let f = 0; f < 4; f++) {
        box(b, f % 2 ? pal.paperOld : pal.paper, 0.5, 0.18, 0.022, -0.04 + f * 0.03, y + dh - 0.02, D / 2 + 0.06 + f * 0.06, { rz: 0.04 - f * 0.02, ...p });
      }
    }
  }
  const alongX = Math.abs(Math.cos(ry)) > 0.5;
  b.colliderAt(x, z, alongX ? W + 0.1 : D + 0.1 + (o.openDrawer !== undefined ? 0.0 : 0), alongX ? D + 0.1 : W + 0.1);
}

function buildCinema(def: InteriorDef): InteriorSceneHandle {
  const b = new Builder(3303);
  const pal = makePalette();
  const rnd = b.rnd;
  const w = def.width || 26;
  const d = def.depth || 30;
  const H = def.height || 8;
  const hw = w / 2;
  const hd = d / 2;

  const floorMat = dressPainted(new THREE.MeshStandardMaterial({ map: woodPlanksTexture(rnd, 'dark', 8, true, 5, 6), roughness: 0.86 }), 'salt', 3);
  const wallMat = dressPainted(new THREE.MeshStandardMaterial({ map: plasterTexture(rnd, '#a8987e', 5, 2.2), roughness: 0.96 }), 'plaster');
  const ceilMat = dressPainted(new THREE.MeshStandardMaterial({ map: plasterTexture(rnd, '#3e342c', 4, 4, 256, 256, false), roughness: 0.98 }), 'plaster');
  const wainsMat = dressPainted(new THREE.MeshStandardMaterial({ map: woodPlanksTexture(rnd, 'mid', 5, true, 9, 1), roughness: 0.8 }), 'salt', 3);
  const sh = buildShell(b, def, {
    floorMat,
    wallMat,
    ceilMat,
    wainscotMat: wainsMat,
    wainscotH: 1.25,
    wallT: 0.5,
    doorW: 2.5,
    doorH: 2.75,
    beam: { mat: pal.woodDark, along: 'x', spacing: 3.2, w: 0.24, h: 0.3 },
  });
  const ex = sh.exitPos;
  const exitOnPosZ = sh.exitAxis === 'z' && sh.exitSide === 1;

  buildExit(b, sh, { label: 'WYJŚCIE', frameMat: pal.woodDark, intensity: 28 });
  b.add(new THREE.HemisphereLight(0xcbbba2, 0x2a2018, 0.62));

  // ---------------- floor zones: auditorium carpet + foyer checker
  const carpetTex = canvasTexture(
    256,
    256,
    (ctx, cw, ch) => {
      ctx.fillStyle = '#4c1b17';
      ctx.fillRect(0, 0, cw, ch);
      ctx.strokeStyle = 'rgba(190,140,70,0.35)';
      ctx.lineWidth = 3;
      for (let i = 0; i < 6; i++) {
        ctx.beginPath();
        ctx.moveTo(0, i * 43 + 20);
        ctx.lineTo(cw, i * 43 + 20);
        ctx.stroke();
      }
      for (let y = 0; y < 4; y++) {
        for (let x = 0; x < 4; x++) {
          const cx = x * 64 + (y % 2 ? 32 : 0);
          const cy = y * 64 + 30;
          ctx.fillStyle = 'rgba(160,100,50,0.22)';
          ctx.beginPath();
          ctx.moveTo(cx, cy - 12);
          ctx.lineTo(cx + 14, cy);
          ctx.lineTo(cx, cy + 12);
          ctx.lineTo(cx - 14, cy);
          ctx.closePath();
          ctx.fill();
        }
      }
      for (let i = 0; i < 400; i++) {
        ctx.fillStyle = `rgba(0,0,0,${0.03 + rnd() * 0.08})`;
        ctx.fillRect(rnd() * cw, rnd() * ch, 2 + rnd() * 8, 1 + rnd() * 3);
      }
    },
    9,
    6,
  );
  const carpetMat = dressPainted(new THREE.MeshStandardMaterial({ map: carpetTex, roughness: 0.97 }), 'cloth');
  planeMesh(b, carpetMat, sh.w - 0.36, 17.55, 0, 0.012, 2.5 - 17.55 / 2, { rx: -Math.PI / 2 });
  const checkMat = dressPainted(new THREE.MeshStandardMaterial({ map: checkerTexture(rnd, 4, 2), roughness: 0.72 }), 'salt', 0.8);
  planeMesh(b, checkMat, sh.w - 0.36, hd - 2.5 - 0.2, 0, 0.014, (2.5 + hd) / 2, { rx: -Math.PI / 2 });

  // ============================ AUDITORIUM =================================
  // velvet wall panels + pilasters
  for (const sx of [-1, 1] as const) {
    box(b, pal.velvetRed, 0.07, 5.3, 17.3, sx * (hw - 0.05), 1.3, -6.25);
    for (let i = 0; i < 5; i++) {
      box(b, pal.woodDark, 0.2, 5.5, 0.34, sx * (hw - 0.12), 1.25, 2.2 - i * 4.3);
      box(b, pal.brass, 0.06, 0.5, 0.36, sx * (hw - 0.24), 2.2, 2.2 - i * 4.3);
    }
    // gold trim line on top
    box(b, pal.brassDark, 0.08, 0.08, 17.3, sx * (hw - 0.1), 6.58, -6.25);
  }
  // auditorium ceiling dark soffit
  planeMesh(b, dress(new THREE.MeshStandardMaterial({ color: 0x2c211a, roughness: 0.98, side: THREE.DoubleSide }), 'plaster'), sh.w - 0.2, 17.6, 0, H - 0.02, -6.25, { rx: Math.PI / 2 });

  // --- screen
  const screenTex = filmFrameTexture();
  const screenMat = new THREE.MeshBasicMaterial({ map: screenTex });
  screenMat.toneMapped = false;
  const screenZ = -hd + 0.2;
  const screenMesh = planeMesh(b, screenMat, 13.2, 5.6, 0, 4.0, screenZ, { ry: 0 });
  // frame
  box(b, pal.woodDark, 14.1, 0.32, 0.34, 0, 6.8, screenZ - 0.04);
  box(b, pal.woodDark, 14.1, 0.3, 0.34, 0, 0.86, screenZ - 0.04);
  box(b, pal.woodDark, 0.36, 6.3, 0.34, -6.78, 0.82, screenZ - 0.04);
  box(b, pal.woodDark, 0.36, 6.3, 0.34, 6.78, 0.82, screenZ - 0.04);
  for (const sx of [-1, 1] as const) for (const sy of [-1, 1] as const) {
    box(b, pal.brass, 0.5, 0.5, 0.38, sx * 6.6, 4.0 + sy * 2.55 - 0.25, screenZ - 0.03);
  }
  // velvet drapes at the screen sides + valance
  for (const sx of [-1, 1] as const) {
    for (let i = 0; i < 3; i++) {
      box(b, i % 2 ? pal.velvetDark : pal.velvetRed, 0.34, 5.9, 0.22, sx * (7.05 + i * 0.3), 1.0, screenZ + 0.2 + (i ? 0.06 : 0));
    }
    box(b, pal.brassDark, 0.1, 6.0, 0.12, sx * 7.55, 1.0, screenZ + 0.32);
  }
  const valanceW = 14.6 / 5;
  for (let i = 0; i < 5; i++) {
    box(b, i % 2 ? pal.velvetDark : pal.velvetRed, valanceW, 0.5, 0.24, (i - 2) * valanceW, 6.72, screenZ + 0.3 + (i % 2) * 0.06);
  }
  // stage
  box(b, pal.woodDark, 15.4, 0.28, 2.0, 0, 0, -14.0);
  box(b, pal.woodMid, 15.4, 0.06, 0.12, 0, 0.24, -13.04);
  b.collider(-7.7, 7.7, -15, -12.98);
  for (const sx of [-1, 1] as const) {
    box(b, pal.woodDark, 0.5, 0.2, 0.5, sx * 6.0, 0.28, -13.7);
  }

  // --- seats (InstancedMesh)
  // 8 rows in pairs, with two cross-aisles (around z = -8 and z = -4) so every corner is walkable
  const rowZ: number[] = [-10.9, -9.5, -6.9, -5.5, -2.9, -1.5, -0.1, 1.3];
  const rows = rowZ.length;
  const seatsPerBlock = 6;
  const spacing = 0.95;
  const seatXs: number[] = [];
  for (const bc of [-5.7, 5.7]) for (let s = 0; s < seatsPerBlock; s++) seatXs.push(bc + (s - (seatsPerBlock - 1) / 2) * spacing);
  const total = rows * seatXs.length;
  const cushionMat = dress(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.94 }), 'cloth');
  const backMat = dress(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.94 }), 'cloth');
  const cushionIM = new THREE.InstancedMesh(b.boxGeo(0.62, 0.13, 0.52), cushionMat, total);
  const backIM = new THREE.InstancedMesh(b.boxGeo(0.62, 0.74, 0.12), backMat, total);
  const armIM = new THREE.InstancedMesh(b.boxGeo(0.075, 0.54, 0.52), pal.woodDark, total * 2);
  const baseIM = new THREE.InstancedMesh(b.boxGeo(0.56, 0.32, 0.44), pal.woodDark, total);
  const dummy = new THREE.Object3D();
  const cTmp = new THREE.Color();
  let si = 0;
  let ai = 0;
  for (const rz of rowZ) {
    for (const sx of seatXs) {
      dummy.position.set(sx, 0.495, rz);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      cushionIM.setMatrixAt(si, dummy.matrix);
      // worn colour variation
      const k = 0.72 + rnd() * 0.45;
      cTmp.setRGB(0.43 * k, 0.13 * k, 0.11 * k);
      cushionIM.setColorAt(si, cTmp);
      dummy.position.set(sx, 0.82, rz + 0.25);
      dummy.rotation.set(-0.14, 0, 0);
      dummy.updateMatrix();
      backIM.setMatrixAt(si, dummy.matrix);
      cTmp.setRGB(0.4 * k, 0.12 * k, 0.1 * k);
      backIM.setColorAt(si, cTmp);
      dummy.rotation.set(0, 0, 0);
      dummy.position.set(sx - 0.34, 0.42, rz + 0.02);
      dummy.updateMatrix();
      armIM.setMatrixAt(ai++, dummy.matrix);
      dummy.position.set(sx + 0.34, 0.42, rz + 0.02);
      dummy.updateMatrix();
      armIM.setMatrixAt(ai++, dummy.matrix);
      dummy.position.set(sx, 0.03, rz + 0.02);
      dummy.updateMatrix();
      baseIM.setMatrixAt(si, dummy.matrix);
      si++;
    }
    b.collider(-8.48, -2.92, rz - 0.36, rz + 0.36);
    b.collider(2.92, 8.48, rz - 0.36, rz + 0.36);
  }
  for (const im of [cushionIM, backIM, armIM, baseIM]) {
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    b.add(im);
  }
  // old projector & film reels crate on the foyer side (where "Budka operatora" is inspected)
  {
    const cx = -10.0;
    const cz = 6.35;
    box(b, pal.woodMid, 0.74, 0.56, 0.62, cx, 0, cz, { ry: 0.18 });
    box(b, pal.woodDark, 0.78, 0.05, 0.66, cx, 0.56, cz, { ry: 0.18 });
    for (const ox of [-0.24, 0.24]) box(b, pal.woodDark, 0.07, 0.57, 0.64, cx + ox, 0, cz, { ry: 0.18 });
    // projector body + lens + reels on the crate
    box(b, pal.ironDark, 0.46, 0.26, 0.34, cx + 0.02, 0.61, cz - 0.02, { ry: 0.18 });
    meshAt(b, b.cylGeo(0.07, 0.09, 0.22, 10, false), pal.brass, cx - 0.28, 0.78, cz + 0.02, { rz: Math.PI / 2, ry: 0.18 });
    for (const [ox, oy] of [
      [-0.08, 0.95],
      [0.2, 0.93],
    ] as const) {
      meshAt(b, b.cylGeo(0.17, 0.17, 0.04, 16, false), pal.steel, cx + ox, oy, cz + 0.04, { rx: Math.PI / 2 });
      meshAt(b, b.cylGeo(0.055, 0.055, 0.06, 10, false), pal.brass, cx + ox, oy, cz + 0.04, { rx: Math.PI / 2 });
    }
    const crateSign = signTexture(['BUDKA', 'OPERATORA'], { w: 256, h: 150, bg: '#d6c49a', color: '#2c2118', border: '#6a4a26', borderWidth: 6 });
    paintSign(b, crateSign, 0.46, 0.26, cx, 0.3, cz + 0.33, 0.18);
    b.colliderAt(cx, cz, 0.86, 0.76);
  }
  // scattered debris/paper in aisles
  for (let i = 0; i < 26; i++) {
    const side = rnd() > 0.5 ? 1 : -1;
    const px = side * (0.6 + rnd() * 8.2);
    const pz = -11.5 + rnd() * 12;
    if (Math.abs(px) < 2.8) continue;
    box(b, rnd() > 0.5 ? pal.paperOld : pal.paper, 0.22, 0.012, 0.3, px, 0.02 + rnd() * 0.01, pz, { ry: rnd() * Math.PI });
  }
  // brass aisle footlights
  for (let i = 0; i < 8; i++) {
    for (const sx of [-1, 1] as const) {
      sphere(b, glowMaterial(0xffb85a, 0.85), 0.05, sx * 2.62, 0.05, rowZ[i], 1, 0.7, 1, { seg: 8 });
      cyl(b, pal.brassDark, 0.075, 0.09, 0.03, sx * 2.62, 0.01, rowZ[i], { seg: 10 });
    }
  }

  // --- projector booth (rear wall, elevated)
  // Budka jest płaską fasadą przy tylnej ścianie: kamera po wejściu stoi tuż przed nią
  // (z = hd - 0.4, y ≈ 5.8), więc nic tu nie może wystawać dalej niż 0.36 m od muru.
  {
    const bBot = 4.7;
    const bTop = 7.45;
    const bW = 5.2;
    const zc = hd - 0.17;
    const fz = hd - 0.3;
    box(b, pal.woodDark, bW, 0.18, 0.34, 0, bBot, zc);
    box(b, pal.woodDark, bW, 0.14, 0.34, 0, bTop, zc);
    for (const sx of [-1, 1] as const) {
      box(b, pal.tinBlueDark, 0.14, bTop - bBot + 0.14, 0.34, sx * (bW / 2 - 0.07), bBot, zc);
    }
    // front wall around the window opening (x -1.0..1.0, y 5.8..6.62)
    const fw = 0.1;
    box(b, pal.tinBlueDark, 1.6, 0.78, fw, -1.8, 5.02, fz);
    box(b, pal.tinBlueDark, 1.6, 0.78, fw, 1.8, 5.02, fz);
    box(b, pal.woodDark, 1.6, 1.65, fw, -1.8, 5.8, fz);
    box(b, pal.woodDark, 1.6, 1.65, fw, 1.8, 5.8, fz);
    box(b, pal.tinBlueDark, 2.0, 0.78, fw, 0, 5.02, fz);
    box(b, pal.woodDark, 2.0, 0.83, fw, 0, 6.62, fz);
    box(b, pal.wood, 2.2, 0.09, fw + 0.04, 0, 5.78, fz);
    // open dark interior behind window
    const boothInterior = new THREE.MeshBasicMaterial({ color: 0x241a12, side: THREE.DoubleSide });
    planeMesh(b, boothInterior, 2.0, 0.86, 0, 6.2, hd - 0.02);
    // projector machine silhouette inside
    box(b, pal.ironDark, 0.9, 0.34, 0.2, 0, 5.84, hd - 0.13);
    box(b, pal.iron, 0.7, 0.22, 0.16, 0, 6.18, hd - 0.11);
    cyl(b, pal.ironDark, 0.11, 0.13, 0.16, 0, 6.06, hd - 0.3, { seg: 16, rx: Math.PI / 2 });
    cyl(b, glowMaterial(0xffe2a8), 0.09, 0.09, 0.02, 0, 6.13, hd - 0.385, { seg: 14, rx: Math.PI / 2 });
    // film reels mounted on the facade, either side of the window
    const reels: THREE.Group[] = [];
    for (const rx of [-1.7, 1.7]) {
      const pivotG = new THREE.Group();
      pivotG.position.set(rx, 6.4, fz - 0.07);
      pivotG.userData.live = true;
      b.add(pivotG);
      const reel = new THREE.Mesh(b.cylGeo(0.42, 0.42, 0.04, 24, false), pal.steel);
      reel.rotation.x = Math.PI / 2;
      pivotG.add(reel);
      const hub = new THREE.Mesh(b.cylGeo(0.1, 0.1, 0.06, 12, false), pal.brass);
      hub.rotation.x = Math.PI / 2;
      pivotG.add(hub);
      // reel holes
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2;
        const hole = new THREE.Mesh(b.cylGeo(0.085, 0.085, 0.05, 12, false), pal.ironDark);
        hole.rotation.x = Math.PI / 2;
        hole.position.set(Math.cos(a) * 0.26, Math.sin(a) * 0.26, 0);
        pivotG.add(hole);
      }
      reels.push(pivotG);
    }
    // warm booth glow
    const boothWindowGlow = pointLight(b, 0xffd9a0, 6, 6, 0, 6.2, hd - 0.9, 2);

    // projector light cone (frustum from lens to the screen)
    const nearZ = hd - 0.38;
    const near = { x: 0, y: 6.14, hw: 0.16, hh: 0.11, z: nearZ };
    const far = { x: 0, y: 4.0, hw: 6.35, hh: 2.72, z: screenZ + 0.05 };
    const nv = [
      new THREE.Vector3(near.x - near.hw, near.y - near.hh, near.z),
      new THREE.Vector3(near.x + near.hw, near.y - near.hh, near.z),
      new THREE.Vector3(near.x + near.hw, near.y + near.hh, near.z),
      new THREE.Vector3(near.x - near.hw, near.y + near.hh, near.z),
    ];
    const fv = [
      new THREE.Vector3(far.x - far.hw, far.y - far.hh, far.z),
      new THREE.Vector3(far.x + far.hw, far.y - far.hh, far.z),
      new THREE.Vector3(far.x + far.hw, far.y + far.hh, far.z),
      new THREE.Vector3(far.x - far.hw, far.y + far.hh, far.z),
    ];
    const pos: number[] = [];
    for (let i = 0; i < 4; i++) {
      const a = nv[i];
      const b2 = nv[(i + 1) % 4];
      const c = fv[(i + 1) % 4];
      const dd = fv[i];
      pos.push(a.x, a.y, a.z, b2.x, b2.y, b2.z, c.x, c.y, c.z, a.x, a.y, a.z, c.x, c.y, c.z, dd.x, dd.y, dd.z);
    }
    const beamGeo = new THREE.BufferGeometry();
    beamGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const beamMat = new THREE.MeshBasicMaterial({ color: 0xffecc2, transparent: true, opacity: 0.085, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    beamMat.toneMapped = false;
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.frustumCulled = false;
    b.add(beam);

    // spotlight from the booth
    const spot = new THREE.SpotLight(0xffe2ae, 120, 52, 0.5, 0.75, 1.2);
    spot.position.set(0, 6.14, hd - 0.45);
    spot.target.position.set(0, 4.0, screenZ);
    b.add(spot);
    b.add(spot.target);

    // flicker updates
    b.updaters.push((t) => {
      for (const reel of reels) reel.rotation.z = t * 2.6;
      const flick = 0.84 + 0.1 * Math.sin(t * 17.3) + 0.06 * Math.sin(t * 43.1 + 0.7) + 0.05 * Math.sin(t * 5.1);
      const drop = Math.sin(t * 0.9) > 0.985 ? 0.5 : 1; // occasional film slip
      const brightness = flick * drop;
      screenMat.color.setScalar(1.18 * brightness);
      screenMesh.position.x = Math.sin(t * 29.0) > 0.6 ? 0.02 : 0;
      beamMat.opacity = 0.085 * brightness + 0.008 * Math.sin(t * 8.3);
      spot.intensity = 120 * brightness;
      boothWindowGlow.intensity = 5 * (0.85 + 0.15 * brightness);
    });
  }

  // auditorium fill + sconces
  pointLight(b, 0xffb070, 20, 24, 0, 6.2, -4.6, 2);
  pointLight(b, 0xffb070, 10, 16, 0, 3.6, 1.6, 2);
  for (const sx of [-1, 1] as const) {
    for (const zz of [-8.2, -2.0]) {
      box(b, pal.brassDark, 0.14, 0.26, 0.2, sx * (hw - 0.16), 2.9, zz);
      sphere(b, glowMaterial(0xffc27a), 0.11, sx * (hw - 0.3), 3.1, zz, 0.7, 1.1, 0.7);
      pointLight(b, 0xffb56a, 7, 8, sx * (hw - 0.7), 3.2, zz, 2);
    }
  }

  // ============================ FOYER ======================================
  // hanging cinema sign at the auditorium entrance
  {
    const tex = signTexture(['KINO „BAŁTYK”'], { w: 768, h: 150, bg: '#421c16', color: '#f0d28a', border: '#b8933f', borderWidth: 8 });
    const mat = paintMaterial(tex, false);
    planeMesh(b, mat, 4.8, 0.94, 0, 5.55, 2.55);
    planeMesh(b, mat, 4.8, 0.94, 0, 5.55, 2.6, { ry: Math.PI });
    box(b, pal.woodDark, 4.96, 1.08, 0.08, 0, 5.01, 2.575);
    for (const sx of [-2.1, 2.1]) {
      cyl(b, pal.ironDark, 0.02, 0.02, H - 6.08, sx, 6.08, 2.575, { seg: 6 });
    }
  }
  // big office sign on the rear wall
  {
    const tex = signTexture(['URZĄD EWIDENCJI LUDNOŚCI'], { w: 1024, h: 128, bg: '#37301f', color: '#e8d6a8', border: '#b8933f', borderWidth: 8 });
    paintSign(b, tex, 11.0, 0.95, 0, 3.72, hd - 0.07, Math.PI);
    const tex2 = signTexture(['Kino „Bałtyk”  ·  Referat Kartotek  ·  Rok 1947'], { w: 768, h: 64, bg: '#2c261d', color: '#cdb887', noise: false });
    paintSign(b, tex2, 7.2, 0.42, 0, 4.32, hd - 0.07, Math.PI);
  }

  // foyer pendants
  addHangingBulb(b, pal, -6.3, 10.6, H, 1.7, { sway: 0.012, intensity: 30, distance: 16, shadeR: 0.4, shadeMat: pal.tinBlueDark, seed: 2.2, flicker: 0.05 });
  addHangingBulb(b, pal, 6.3, 10.6, H, 1.7, { sway: 0.016, intensity: 30, distance: 16, shadeR: 0.4, shadeMat: pal.tinBlueDark, seed: 5.7, flicker: 0.09 });
  pointLight(b, 0xffc27a, 12, 12, 0, 4.2, 6.0, 2);

  // posters on foyer walls (above filing cabinets)
  const addPoster = (title: string, sub: string, c1: string, c2: string, motif: 'sea' | 'light' | 'salt', x: number, y: number, z: number, ry: number, seed: number, pw = 1.5, ph = 2.1): void => {
    const tex = posterTexture(title, sub, c1, c2, motif, seed);
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = ry;
    b.add(g);
    box(b, pal.woodDark, pw + 0.14, ph + 0.14, 0.05, 0, -ph / 2 - 0.07, -0.02, { parent: g });
    paintSign(b, tex, pw, ph, 0, 0, 0.015, 0, g);
  };
  addPoster('Morze Nasze', 'Kronika 1947', '#2e4a54', '#16262c', 'sea', -hw + 0.1, 3.35, 8.9, Math.PI / 2, 11);
  addPoster('Ostatni Rejs', 'Nowy Brzeg', '#6b3a22', '#2c1810', 'light', -hw + 0.1, 3.35, 11.0, Math.PI / 2, 23);
  addPoster('Sól i Cisza', 'Film dokumentalny', '#5a5a3a', '#2a2a18', 'salt', hw - 0.1, 3.35, 8.9, -Math.PI / 2, 37);
  addPoster('Latarnia', 'Stary Przypław', '#7a2a1c', '#2a120c', 'light', hw - 0.1, 3.35, 11.0, -Math.PI / 2, 49);
  addPoster('Bal Bałtycki', 'Wieczór 31 XII', '#3a3a5a', '#1c1c30', 'sea', -9.8, 3.35, hd - 0.12, Math.PI, 53, 1.3, 1.8);
  addPoster('Kronika Tygodnia', 'Kino Bałtyk', '#5a3a1c', '#241408', 'light', 9.8, 3.35, hd - 0.12, Math.PI, 61, 1.3, 1.8);

  // --- office desks with typewriters, folders and lamps
  const addOfficeDesk = (cx: number, cz: number): void => {
    const g = new THREE.Group();
    g.position.set(cx, 0, cz);
    b.add(g);
    const p = { parent: g };
    // metal body + wooden top
    box(b, pal.tinBlue, 2.3, 0.5, 0.8, 0, 0.2, 0, p);
    box(b, pal.woodMid, 2.5, 0.07, 0.96, 0, 0.78, 0, p);
    box(b, pal.tinBlueDark, 2.54, 0.05, 1.0, 0, 0.74, 0, p);
    for (const sx of [-0.92, 0.92]) {
      box(b, pal.tinBlueDark, 0.52, 0.62, 0.84, sx, 0.12, 0, p);
      for (let d = 0; d < 3; d++) {
        box(b, pal.tinBlueLight, 0.44, 0.16, 0.03, sx, 0.16 + d * 0.19, 0.43, p);
        box(b, pal.brass, 0.12, 0.03, 0.025, sx, 0.23 + d * 0.19, 0.45, p);
        box(b, pal.steelLight, 0.16, 0.025, 0.035, sx, 0.18 + d * 0.19, 0.46, p);
      }
    }
    for (const sx of [-1.12, 1.12]) for (const sz of [-0.36, 0.36]) box(b, pal.ironDark, 0.05, 0.12, 0.05, sx, 0, sz, p);
    b.collider(cx - 1.3, cx + 1.3, cz - 0.53, cz + 0.53);
    const top = 0.852;
    // typewriter + paper stack
    addTypewriter(b, pal, cx - 0.55, top, cz - 0.02, 0.06);
    for (let s = 0; s < 3; s++) {
      const colors = [pal.paper, pal.paperOld, pal.sepia, pal.rust];
      for (let k = 0; k < 4; k++) {
        box(b, colors[(k + s) % 4], 0.34, 0.028, 0.25, 0.52, top + k * 0.03, 0.14, { ry: -0.2 + k * 0.07 + s * 0.02, parent: g });
      }
    }
    // loose sheet + stamp + ink pad + pencil cup
    planeMesh(b, paintMaterial(signTexture(['WNIOSEK', 'o wymianę', 'dowodu osobistego'], { w: 256, h: 180, bg: '#e6dcc3', color: '#3a2a1a', font: 'Courier New, monospace' }), false), 0.3, 0.22, 0.18, top + 0.006, -0.24, { rx: -Math.PI / 2, rz: 0.18, parent: g });
    box(b, pal.woodDark, 0.08, 0.035, 0.035, 0.05, top, -0.05, p);
    box(b, pal.tinBlueDark, 0.13, 0.025, 0.09, -0.02, top, 0.2, p);
    cyl(b, pal.tinBlue, 0.05, 0.055, 0.12, 0.98, top, -0.25, { seg: 12, parent: g });
    for (let i = 0; i < 4; i++) cyl(b, pal.brassDark, 0.008, 0.008, 0.2, 0.95 + (i % 2) * 0.05, top + 0.04, -0.27 + (i % 3) * 0.025, { seg: 5, rz: 0.1 * (i - 1.5), parent: g });
    // desk lamp
    addDeskLamp(b, pal, cx + 0.82, top, cz - 0.28, -0.6, 8);
    // nameplate facing the auditorium
    const plate = signTexture(['REFERAT EWIDENCJI', 'pok. 2'], { w: 320, h: 110, bg: '#3a2c1c', color: '#e6cf9a', border: '#b8933f', noise: false });
    const plateMat = paintMaterial(plate, false);
    const pm = planeMesh(b, plateMat, 0.5, 0.18, -0.18, top + 0.1, 0.38, { parent: g, rx: -0.35 });
    void pm;
    box(b, pal.woodDark, 0.54, 0.2, 0.02, -0.18, top, 0.36, { rx: -0.35, parent: g });
    // chair behind the desk
    addChair(b, pal, cx + 0.1, cz + 1.12, 0, pal.sepia);
  };
  addOfficeDesk(-6.6, 8.6);
  addOfficeDesk(6.6, 8.6);

  // --- steel card-index cabinets (kartoteka) flanking the exit wall
  const addCardCabinet = (cx: number, cz: number, openIdx: number): void => {
    const g = new THREE.Group();
    g.position.set(cx, 0, cz);
    g.rotation.y = Math.PI;
    b.add(g);
    const p = { parent: g };
    box(b, pal.ironDark, 2.2, 0.08, 0.6, 0, 0, 0, p);
    box(b, pal.tinBlueDark, 2.34, 1.5, 0.62, 0, 0.08, 0, p);
    box(b, pal.tinBlue, 2.42, 0.06, 0.68, 0, 1.58, 0, p);
    const cols = 5;
    const rowsN = 5;
    let idx = 0;
    for (let r = 0; r < rowsN; r++) {
      for (let c = 0; c < cols; c++) {
        const dx = -0.92 + c * 0.46;
        const dy = 0.18 + r * 0.275;
        const open = idx === openIdx;
        const pull = open ? 0.3 : 0;
        box(b, idx % 3 === 0 ? pal.tinBlue : pal.tinBlueDark, 0.4, 0.235, 0.035, dx, dy, 0.325 + pull, p);
        box(b, pal.brass, 0.13, 0.05, 0.02, dx, dy + 0.13, 0.345 + pull, p);
        box(b, pal.paper, 0.1, 0.035, 0.022, dx, dy + 0.138, 0.35 + pull, p);
        sphere(b, pal.brass, 0.022, dx, dy + 0.05, 0.355 + pull, 1, 1, 1, { parent: g });
        if (open) {
          box(b, pal.tinBlueDark, 0.36, 0.19, pull + 0.04, dx, dy + 0.02, 0.33 + pull / 2, p);
          for (let k = 0; k < 5; k++) {
            box(b, k % 2 ? pal.paper : pal.paperOld, 0.3, 0.16, 0.02, dx + (k - 2) * 0.012, dy + 0.24, 0.35 + pull * 0.6 + k * 0.035, { rz: 0.06 - k * 0.03, parent: g });
          }
        }
        idx++;
      }
    }
    b.colliderAt(cx, cz, 2.46, 0.72);
  };
  addCardCabinet(-5.2, hd - 0.42, 17);
  addCardCabinet(5.2, hd - 0.42, 7);

  // --- steel filing cabinets along walls
  const cabColors = [pal.tinBlue, pal.tinBlueDark, pal.steel, pal.tinBlue];
  let ci = 0;
  for (const zz of [3.7, 4.55, 5.4, 6.25, 7.1]) {
    addFilingCabinet(b, pal, -hw + 0.45, zz, Math.PI / 2, { bodyMat: cabColors[ci % 4], openDrawer: ci === 2 ? 1 : undefined });
    addFilingCabinet(b, pal, hw - 0.45, zz, -Math.PI / 2, { bodyMat: cabColors[(ci + 1) % 4], openDrawer: ci === 3 ? 2 : undefined });
    ci++;
  }
  addFilingCabinet(b, pal, -10.4, hd - 0.45, Math.PI, { bodyMat: pal.tinBlueDark, openDrawer: 0 });
  addFilingCabinet(b, pal, -9.55, hd - 0.45, Math.PI, { bodyMat: pal.tinBlue });
  addFilingCabinet(b, pal, 9.55, hd - 0.45, Math.PI, { bodyMat: pal.steel });
  addFilingCabinet(b, pal, 10.4, hd - 0.45, Math.PI, { bodyMat: pal.tinBlueDark });

  // velvet rope stanchions at the auditorium entrance
  for (const sx of [-3.5, 3.5]) {
    cyl(b, pal.brass, 0.035, 0.04, 0.95, sx, 0.02, 2.62, { seg: 10 });
    cyl(b, pal.brassDark, 0.19, 0.22, 0.045, sx, 0, 2.62, { seg: 14 });
    sphere(b, pal.brass, 0.06, sx, 1.0, 2.62);
    b.colliderAt(sx, 2.62, 0.44, 0.44);
  }
  // sagging red rope between the stanchions (two segments meeting in the middle)
  for (const [x0, x1] of [
    [-3.5, 0],
    [0, 3.5],
  ] as const) {
    const midX = (x0 + x1) / 2;
    box(b, pal.velvetRed, Math.abs(x1 - x0) / 2, 0.055, 0.055, (x0 + midX) / 2, 0.8, 2.62, { rz: -0.16 });
    box(b, pal.velvetRed, Math.abs(x1 - x0) / 2, 0.055, 0.055, (midX + x1) / 2, 0.8, 2.62, { rz: 0.16 });
    const tassel = new THREE.Mesh(b.cylGeo(0.05, 0.07, 0.16, 8, false), pal.velvetRed);
    tassel.position.set(midX, 0.74, 2.62);
    b.add(tassel);
  }

  // --- scattered folders & papers on the foyer floor (teczki)
  const folderColors = [pal.paperOld, pal.paper, pal.sepia, pal.rust, pal.fabricBlue, pal.tinBlueLight, pal.straw];
  const folderZones: Array<[number, number, number, number, number]> = [
    [-10.5, -2.4, 5.6, 13.4, 20],
    [2.4, 10.5, 5.6, 13.4, 20],
  ];
  let fi = 0;
  for (const [x0, x1, z0, z1, n] of folderZones) {
    for (let i = 0; i < n; i++) {
      const fx = x0 + rnd() * (x1 - x0);
      const fz = z0 + rnd() * (z1 - z0);
      const ry = rnd() * Math.PI;
      const y = 0.02 + fi * 0.0006;
      const stack = rnd() > 0.72 ? 2 : 1;
      for (let s = 0; s < stack; s++) {
        box(b, folderColors[Math.floor(rnd() * folderColors.length)], 0.34, 0.03, 0.25, fx + s * 0.02, y + s * 0.032, fz + s * 0.02, { ry: ry + s * 0.12 });
        box(b, pal.paper, 0.1, 0.032, 0.06, fx + s * 0.02, y + s * 0.032, fz + s * 0.02, { ry: ry + s * 0.12 });
      }
      fi++;
    }
  }
  // a few loose sheets
  for (let i = 0; i < 26; i++) {
    const left = rnd() > 0.5;
    const px = (left ? -1 : 1) * (2.3 + rnd() * 8.5);
    const pz = 5.0 + rnd() * 9.0;
    box(b, rnd() > 0.4 ? pal.paper : pal.paperOld, 0.22, 0.008, 0.3, px, 0.018 + i * 0.0004, pz, { ry: rnd() * Math.PI });
  }
  // paper stacks on some cabinets
  for (let i = 0; i < 5; i++) {
    box(b, folderColors[i % folderColors.length], 0.33, 0.035, 0.25, -hw + 0.45, 2.0 + i * 0.01, 3.9 + i * 0.62, { ry: 0.2 * (i - 2) });
  }
  // extra floor lamp glow near the card cabinets
  pointLight(b, 0xffc27a, 10, 10, -5.2, 2.6, 13.1, 2);
  pointLight(b, 0xffc27a, 8, 10, 5.2, 2.6, 13.1, 2);

  // salt drifts in corners
  saltDrift(b, pal.salt, -hw + 0.7, 3.9, 0.5);
  saltDrift(b, pal.salt, hw - 0.75, 8.7, 0.45);
  saltDrift(b, pal.salt, -hw + 0.6, -hd + 0.6, 0.6);
  saltDrift(b, pal.salt, hw - 0.6, -hd + 0.6, 0.55);

  void ex;
  void exitOnPosZ;

  return {
    group: b.group,
    colliders: b.colliders,
    update: (t: number) => {
      for (const fn of b.updaters) fn(t);
    },
  };
}

/* -------------------------------------------------------------------------- */
/*  4. PRISON — Blok Cel i Archiwum ZK „Solnik”                               */
/* -------------------------------------------------------------------------- */

function scratchesTexture(lines: string[], bright: boolean, seed: number): THREE.CanvasTexture {
  const r = makeRng(seed);
  const tex = canvasTexture(640, 400, (ctx, cw, ch) => {
    // transparent overlay: only the scratches are painted onto the wall
    ctx.clearRect(0, 0, cw, ch);
    // faint chalk smears
    for (let i = 0; i < 22; i++) {
      ctx.fillStyle = `rgba(225,220,205,${bright ? 0.05 : 0.025})`;
      ctx.fillRect(r() * cw, r() * ch, 10 + r() * 50, 3 + r() * 8);
    }
    ctx.strokeStyle = bright ? 'rgba(20,18,15,0.5)' : 'rgba(15,13,11,0.3)';
    ctx.lineWidth = 1.5;
    for (let k = 0; k < 3; k++) {
      ctx.beginPath();
      let x = r() * cw;
      let y = r() * ch;
      ctx.moveTo(x, y);
      for (let j = 0; j < 4; j++) {
        x += (r() - 0.5) * 70;
        y += (r() - 0.5) * 50;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    // scratched names
    const n = lines.length;
    lines.forEach((ln, i) => {
      const col = i / Math.max(1, n - 1);
      const y = 46 + col * (ch - 92);
      const size = 18 + r() * 12;
      ctx.font = `bold ${size}px Georgia, "Times New Roman", serif`;
      const tw = ctx.measureText(ln).width;
      const wanted = 44 + r() * Math.max(10, cw * 0.42 - tw * 0.5) + (i % 2) * cw * 0.16;
      const x = clamp(wanted, 30, Math.max(30, cw - 56 - tw));
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate((r() - 0.5) * 0.12);
      ctx.font = `bold ${size}px Georgia, "Times New Roman", serif`;
      ctx.textAlign = 'left';
      ctx.lineJoin = 'round';
      if (bright) {
        ctx.strokeStyle = 'rgba(28,26,22,0.7)';
        ctx.lineWidth = 4;
        ctx.strokeText(ln, 0, 0);
        ctx.fillStyle = `rgba(250,246,232,${0.9 + r() * 0.1})`;
        ctx.fillText(ln, 0, 0);
      } else {
        ctx.strokeStyle = 'rgba(25,23,20,0.35)';
        ctx.lineWidth = 2;
        ctx.strokeText(ln, 0, 0);
        ctx.fillStyle = `rgba(204,198,184,${0.5 + r() * 0.2})`;
        ctx.fillText(ln, 0, 0);
      }
      ctx.restore();
    });
    // tally marks
    for (let k = 0; k < (bright ? 9 : 4); k++) {
      const tx = 60 + r() * (cw - 140);
      const ty = 40 + r() * (ch - 80);
      ctx.strokeStyle = bright ? 'rgba(246,242,230,0.85)' : 'rgba(196,190,176,0.45)';
      ctx.lineWidth = 3;
      const grp = 4 + Math.floor(r() * 4);
      for (let g = 0; g < grp; g++) {
        ctx.beginPath();
        ctx.moveTo(tx + g * 9, ty);
        ctx.lineTo(tx + g * 9 + 2, ty + 26);
        ctx.stroke();
      }
    }
  });
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function addArchiveShelf(b: Builder, pal: Palette, x: number, z: number, len: number, ry: number, seed: number): void {
  const r = makeRng(seed);
  const D = 0.46;
  const H = 2.95;
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = ry;
  b.add(g);
  const p = { parent: g };
  // uprights
  const posts = Math.max(2, Math.round(len / 1.3) + 1);
  for (let i = 0; i < posts; i++) {
    const px = -len / 2 + 0.04 + (i * (len - 0.08)) / (posts - 1);
    for (const pz of [-D / 2 + 0.03, D / 2 - 0.03]) box(b, pal.iron, 0.06, H, 0.06, px, 0, pz, p);
  }
  // diagonal braces at the back
  for (let i = 0; i < posts - 1; i++) {
    const x0 = -len / 2 + 0.04 + (i * (len - 0.08)) / (posts - 1);
    const x1 = -len / 2 + 0.04 + ((i + 1) * (len - 0.08)) / (posts - 1);
    const mid = (x0 + x1) / 2;
    const dl = Math.hypot(x1 - x0, 2.7);
    box(b, pal.iron, dl, 0.035, 0.035, mid, 0.1 + 1.35, -D / 2 + 0.03, { rz: Math.atan2(2.7, x1 - x0), ...p });
  }
  const shelfY = [0.28, 0.96, 1.64, 2.32, 2.9];
  const boxCols = [pal.sepia, pal.paperOld, pal.rustDark, pal.rust, pal.fabricBlue, pal.straw, pal.tinBlue, pal.paper];
  for (let s = 0; s < shelfY.length; s++) {
    box(b, pal.iron, len, 0.04, D, 0, shelfY[s], 0, p);
    if (s === shelfY.length - 1) continue;
    // binders + document boxes on the shelf
    let bx = -len / 2 + 0.1;
    while (bx < len / 2 - 0.25) {
      const bw = 0.09 + r() * 0.1;
      if (r() > 0.22) {
        const bh = 0.3 + r() * 0.16;
        const bd = 0.3 + r() * 0.08;
        const mat = boxCols[Math.floor(r() * boxCols.length)];
        box(b, mat, bw, bh, bd, bx + bw / 2, shelfY[s] + 0.04, 0.02, { ...p });
        box(b, pal.paper, Math.min(0.07, bw * 0.6), 0.04, bd + 0.01, bx + bw / 2, shelfY[s] + 0.04 + bh * 0.62, 0.02, { ...p });
        if (r() > 0.8) box(b, mat, bw + 0.005, bh * 0.3, bd + 0.005, bx + bw / 2, shelfY[s] + 0.04 + bh * 0.12, 0.02, { ...p });
      }
      bx += bw + 0.018 + r() * 0.03;
    }
  }
  const alongX = Math.abs(Math.cos(ry)) > 0.5;
  b.colliderAt(x, z, alongX ? len + 0.08 : D + 0.12, alongX ? D + 0.12 : len + 0.08);
}

function buildPrison(def: InteriorDef): InteriorSceneHandle {
  const b = new Builder(4404);
  const pal = makePalette();
  const rnd = b.rnd;
  const w = def.width || 32;
  const d = def.depth || 22;
  const H = def.height || 6;
  const hw = w / 2;
  const hd = d / 2;

  const floorMat = dressPainted(new THREE.MeshStandardMaterial({ map: concreteTexture(rnd, '#6a6760', 7, 5), roughness: 0.96 }), 'concrete');
  const wallMat = dressPainted(new THREE.MeshStandardMaterial({ map: concreteTexture(rnd, '#73706a', 6, 2.2), roughness: 0.97 }), 'concrete');
  const ceilMat = dressPainted(new THREE.MeshStandardMaterial({ map: concreteTexture(rnd, '#494641', 6, 4.4), roughness: 0.98 }), 'concrete');
  const cellWallMat = dressPainted(new THREE.MeshStandardMaterial({ map: concreteTexture(rnd, '#64615b', 2, 2, 256, 256), roughness: 0.98 }), 'concrete');
  const sh = buildShell(b, def, { floorMat, wallMat, ceilMat, wallT: 0.5, doorW: 2.4, doorH: 2.7 });
  const exitPos = sh.exitAxis === 'z' ? sh.exitPos : 0;
  const pcx = sh.exitAxis === 'z' && sh.exitSide === 1 ? clamp(exitPos, -0.6, 0.6) : 0;
  void hw;

  buildExit(b, sh, { label: 'WYJŚCIE', frameMat: pal.ironDark, intensity: 26, glowColor: 0xffc878 });
  b.add(new THREE.HemisphereLight(0x8d97a2, 0x221d18, 0.72));

  // corridor parameters
  const corrHalf = 2.4;
  const barZ = 2.36;
  const rowX0 = -14.8;
  const rowX1 = 10.2;

  // worn corridor floor runner + drain channel
  const corrTex = concreteTexture(rnd, '#57544e', 8, 1.3, 512, 128);
  const corrMat = dressPainted(new THREE.MeshStandardMaterial({ map: corrTex, roughness: 0.9 }), 'concrete');
  planeMesh(b, corrMat, 30.8, 4.7, (rowX0 + hw) / 2 + 0.1, 0.008, 0, { rx: -Math.PI / 2 });
  box(b, pal.ironDark, 30.6, 0.018, 0.28, 0.05, 0.008, 0);
  for (let i = 0; i < 60; i++) box(b, pal.steel, 0.12, 0.022, 0.22, -15.0 + i * 0.5, 0.012, 0);

  // end office floor
  const officeTex = concreteTexture(rnd, '#5f5c56', 2, 8, 256, 512);
  const officeMat = dressPainted(new THREE.MeshStandardMaterial({ map: officeTex, roughness: 0.94 }), 'concrete');
  planeMesh(b, officeMat, 5.4, 21.8, 13.2, 0.006, 0, { rx: -Math.PI / 2 });

  // ---------------- cells
  interface Cell {
    num: number;
    x0: number;
    x1: number;
    dir: 1 | -1;
    open: boolean;
  }
  const cells: Cell[] = [];
  const topW = (rowX1 - rowX0) / 6;
  // top row left→right: 14, 13, 12, 11, 10, 9 — cell 14 (open, names on the wall) is top-left
  const topNums = [14, 13, 12, 11, 10, 9];
  const topOpen = new Set([14, 13, 11]);
  for (let i = 0; i < 6; i++) {
    const num = topNums[i];
    cells.push({ num, x0: rowX0 + i * topW, x1: rowX0 + (i + 1) * topW, dir: -1, open: topOpen.has(num) });
  }
  const botLeftX0 = rowX0;
  const botLeftX1 = pcx - 1.85;
  const botRightX0 = pcx + 1.85;
  const botRightX1 = rowX1;
  const lw = (botLeftX1 - botLeftX0) / 3;
  const bottomLeftNums = [8, 7, 6];
  for (let i = 0; i < 3; i++) {
    const num = bottomLeftNums[i];
    cells.push({ num, x0: botLeftX0 + i * lw, x1: botLeftX0 + (i + 1) * lw, dir: 1, open: num === 7 });
  }
  const rw = (botRightX1 - botRightX0) / 3;
  const bottomRightNums = [5, 4, 3];
  for (let i = 0; i < 3; i++) {
    const num = bottomRightNums[i];
    cells.push({ num, x0: botRightX0 + i * rw, x1: botRightX0 + (i + 1) * rw, dir: 1, open: false });
  }
  const openCell = cells.find((c) => c.num === 14) ?? cells[0];
  const gateW = 1.45;

  // ---------------- partitions
  const addPartition = (x: number, z0: number, z1: number): void => {
    box(b, cellWallMat, 0.3, H, Math.abs(z1 - z0), x, 0, (z0 + z1) / 2);
    b.collider(x - 0.15, x + 0.15, Math.min(z0, z1), Math.max(z0, z1));
  };
  // top row boundaries
  for (let i = 0; i <= 6; i++) addPartition(rowX0 + i * topW, -hd, -barZ);
  // bottom-left boundaries
  for (let i = 0; i <= 3; i++) addPartition(botLeftX0 + i * lw, barZ, hd);
  // bottom-right boundaries
  for (let i = 0; i <= 3; i++) addPartition(botRightX0 + i * rw, barZ, hd);
  // wall between cells and office end room
  addPartition(rowX1, -hd, -corrHalf);
  addPartition(rowX1, corrHalf, hd);

  // ---------------- cell fronts: lintels, bars, gates
  const barPositions: Array<[number, number]> = [];
  const addLintel = (x0: number, x1: number, dir: 1 | -1): void => {
    box(b, wallMat, x1 - x0, H - 4.45, 0.34, (x0 + x1) / 2, 4.45, dir * barZ);
  };
  addLintel(rowX0, rowX1, -1);
  addLintel(botLeftX0, botLeftX1, 1);
  addLintel(botRightX0, botRightX1, 1);

  const addBars = (x0: number, x1: number, dir: 1 | -1): void => {
    if (x1 - x0 < 0.15) return;
    const z = dir * barZ;
    const n = Math.max(2, Math.round((x1 - x0) / 0.19));
    for (let i = 0; i < n; i++) {
      const x = x0 + ((i + 0.5) * (x1 - x0)) / n;
      barPositions.push([x, z]);
    }
    // horizontal rails
    box(b, pal.iron, x1 - x0 + 0.06, 0.09, 0.09, (x0 + x1) / 2, 0.08, z);
    box(b, pal.iron, x1 - x0 + 0.06, 0.08, 0.09, (x0 + x1) / 2, 1.22, z);
    box(b, pal.iron, x1 - x0 + 0.06, 0.09, 0.1, (x0 + x1) / 2, 4.32, z);
  };
  // frame posts at every boundary along the fronts
  for (let i = 0; i <= 6; i++) {
    box(b, pal.ironDark, 0.13, 4.45, 0.15, rowX0 + i * topW, 0, -barZ);
  }
  for (let i = 0; i <= 3; i++) {
    box(b, pal.ironDark, 0.13, 4.45, 0.15, botLeftX0 + i * lw, 0, barZ);
    box(b, pal.ironDark, 0.13, 4.45, 0.15, botRightX0 + i * rw, 0, barZ);
  }

  const numberPlateMat = (n: number): THREE.MeshBasicMaterial =>
    paintMaterial(signTexture([String(n)], { w: 128, h: 128, bg: '#d6c9a4', color: '#221a12', border: '#3a2f22', borderWidth: 8, noise: true }), false);

  for (const cell of cells) {
    const z = cell.dir * barZ;
    const x0 = cell.x0 + 0.07;
    const x1 = cell.x1 - 0.07;
    if (cell.open) {
      // fixed bars right of the doorway, open gate on the left
      const hingeX = cell.x0 + 0.2;
      addBars(hingeX + gateW + 0.06, x1, cell.dir);
      b.collider(hingeX + gateW, cell.x1, cell.dir > 0 ? barZ - 0.08 : -barZ - 0.08, cell.dir > 0 ? barZ + 0.08 : -barZ + 0.08);
    } else {
      addBars(x0, x1, cell.dir);
      b.collider(cell.x0, cell.x1, cell.dir > 0 ? barZ - 0.08 : -barZ - 0.08, cell.dir > 0 ? barZ + 0.08 : -barZ + 0.08);
    }
    // cell number plate on the lintel, facing the corridor
    const plate = planeMesh(b, numberPlateMat(cell.num), 0.56, 0.56, (cell.x0 + cell.x1) / 2, 4.78, cell.dir * (barZ - 0.19), { ry: cell.dir > 0 ? Math.PI : 0 });
    plate.name = `cell-plate-${cell.num}`;
  }

  // open gates (swung inward, lying almost flat along each cell's left partition)
  for (const cell of cells) {
    if (!cell.open) continue;
    const hingeX = cell.x0 + 0.2;
    const g = new THREE.Group();
    g.position.set(hingeX, 0, cell.dir * (barZ - 0.02));
    g.rotation.y = cell.dir > 0 ? -1.5 : 1.5;
    b.add(g);
    const p = { parent: g };
    // gate frame
    box(b, pal.ironDark, gateW, 0.09, 0.08, gateW / 2, 0.08, 0, p);
    box(b, pal.ironDark, gateW, 0.08, 0.08, gateW / 2, 1.22, 0, p);
    box(b, pal.ironDark, gateW, 0.09, 0.08, gateW / 2, 4.32, 0, p);
    box(b, pal.ironDark, 0.09, 4.45, 0.08, 0.03, 0, 0, p);
    box(b, pal.ironDark, 0.09, 4.45, 0.08, gateW - 0.03, 0, 0, p);
    for (let i = 1; i <= 8; i++) {
      const gx = (i * gateW) / 9;
      meshAt(b, b.cylGeo(0.032, 0.032, 4.28, 8, false), pal.iron, gx, 2.22, 0, p);
    }
    // lock plate + bolt
    box(b, pal.brassDark, 0.2, 0.26, 0.05, gateW - 0.14, 1.6, 0.05, p);
    box(b, pal.steel, 0.16, 0.05, 0.1, gateW - 0.14, 1.95, 0.06, p);
    // collision: the open leaf stands just off the left partition inside the cell
    if (cell.dir > 0) b.collider(hingeX - 0.1, hingeX + 0.24, barZ - 0.08, barZ + 1.52);
    else b.collider(hingeX - 0.1, hingeX + 0.24, -barZ - 1.52, -barZ + 0.08);
  }

  // instanced vertical bars
  {
    const barGeo = b.cylGeo(0.033, 0.033, 4.3, 8, false);
    const barIM = new THREE.InstancedMesh(barGeo, pal.iron, barPositions.length);
    const dummy = new THREE.Object3D();
    barPositions.forEach(([x, z], i) => {
      dummy.position.set(x, 2.2, z);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      barIM.setMatrixAt(i, dummy.matrix);
    });
    barIM.instanceMatrix.needsUpdate = true;
    b.add(barIM);
  }

  // ---------------- cell interiors
  const names14 = ['JAN KOWALSKI 1947', 'MAREK ZIELIŃSKI', 'HALINA', 'STEFAN W. 14', 'ZOFIA', 'TOMASZ', 'IRENA', 'LEON', '14'];
  const scratchSets: string[][] = [
    ['JAN K.', '1946', 'MAREK', '14', 'PAMIĘTAĆ'],
    ['S. WILK', 'TU BYŁEM', 'IX 1947', 'HALINA'],
    ['BÓG WIDZI', 'ZOFIA', 'L. 47', 'NIKT NIE WYJDZIE'],
    ['TOMASZ', 'IRENA', '1947', '14', 'CISZA'],
  ];
  const scratchMatsDim = scratchSets.map((s, i) => paintMaterial(scratchesTexture(s, false, 300 + i), true));
  const namesMat = paintMaterial(scratchesTexture(names14, true, 777), true);
  const slashMat = paintMaterial(scratchesTexture(names14.slice(0, 6), true, 778), true);

  cells.forEach((cell, idx) => {
    const cx = (cell.x0 + cell.x1) / 2;
    const cw = cell.x1 - cell.x0;
    const dir = cell.dir;
    const sideSign = cell.open ? 1 : idx % 2 === 0 ? 1 : -1;
    const zBack = dir * hd;
    // bunk along one side wall
    const bunkX = sideSign > 0 ? cell.x1 - 0.5 : cell.x0 + 0.5;
    const bunkZ = dir * 8.4;
    for (const lz of [-0.9, 0.9]) for (const lx of [-0.34, 0.34]) {
      box(b, pal.ironDark, 0.055, 0.38, 0.055, bunkX + lx, 0, bunkZ + lz);
    }
    box(b, pal.woodDark, 0.86, 0.08, 2.1, bunkX, 0.38, bunkZ);
    box(b, pal.straw, 0.78, 0.12, 1.98, bunkX, 0.46, bunkZ);
    const blanketMats = [pal.rustDark, pal.sepia, pal.fabricBlue, pal.rust];
    box(b, blanketMats[idx % 4], 0.8, 0.05, 0.95, bunkX, 0.58, bunkZ + dir * 0.45);
    box(b, pal.paperOld, 0.6, 0.1, 0.34, bunkX, 0.58, bunkZ - dir * 0.78);
    // bucket in the opposite corner (back corner in open cells so the gate swing stays clear)
    const bkx = sideSign > 0 ? cell.x0 + 0.36 : cell.x1 - 0.36;
    const bkz = cell.open ? dir * (hd - 0.55) : dir * (barZ + 0.5);
    cyl(b, pal.tinBlueDark, 0.13, 0.1, 0.3, bkx, 0.005, bkz, { seg: 12 });
    cyl(b, pal.ironDark, 0.14, 0.14, 0.025, bkx, 0.3, bkz, { seg: 12 });
    // shelf plank with a tin plate and cup
    if (idx % 3 === 0 || cell.open) {
      const shelfZ = zBack - dir * 0.125;
      box(b, pal.woodDark, 0.6, 0.04, 0.26, sideSign > 0 ? cell.x0 + 0.55 : cell.x1 - 0.55, 1.25, shelfZ);
      cyl(b, pal.tinBlueDark, 0.11, 0.11, 0.025, sideSign > 0 ? cell.x0 + 0.5 : cell.x1 - 0.5, 1.29, shelfZ, { seg: 10 });
      cyl(b, pal.enamelWhite, 0.04, 0.04, 0.09, sideSign > 0 ? cell.x0 + 0.7 : cell.x1 - 0.7, 1.29, shelfZ, { seg: 8 });
    }
    // small stool
    if (idx % 2 === 1) {
      cyl(b, pal.woodDark, 0.18, 0.18, 0.05, cx + sideSign * 0.2, 0.36, dir * 5.6, { seg: 10 });
      for (const [ox, oz] of [
        [-0.12, -0.12],
        [0.12, -0.12],
        [-0.12, 0.12],
        [0.12, 0.12],
      ] as const) box(b, pal.woodDark, 0.04, 0.36, 0.04, cx + sideSign * 0.2 + ox, 0, dir * 5.6 + oz);
    }
    // barred window slit high on the back wall
    const wz = zBack - dir * 0.06;
    const wry = dir > 0 ? Math.PI : 0;
    planeMesh(b, glowMaterial(0x6f8ea8), Math.min(0.9, cw - 1.0), 0.46, cx, 4.55, wz, { ry: wry });
    box(b, pal.concreteDark, Math.min(1.08, cw - 0.8), 0.1, 0.12, cx, 4.28, wz + dir * 0.02);
    box(b, pal.concreteDark, Math.min(1.08, cw - 0.8), 0.1, 0.12, cx, 4.8, wz + dir * 0.02);
    for (const ox of [-0.28, 0, 0.28]) {
      cyl(b, pal.ironDark, 0.022, 0.022, 0.5, cx + ox, 4.3, wz + dir * 0.08, { seg: 6 });
    }
    box(b, pal.ironDark, 0.05, 0.05, 0.07, cx, 4.55, wz + dir * 0.08);
    // scratches
    if (cell.num === 14) {
      // bright names scratched on the left partition, visible from corridor & inside
      planeMesh(b, namesMat, 2.35, 1.48, cell.x0 + 0.17, 1.78, dir * (barZ + 2.6), { ry: Math.PI / 2 });
      planeMesh(b, slashMat, 1.45, 0.95, cell.x1 - 0.17, 1.95, dir * (barZ + 2.75), { ry: -Math.PI / 2 });
    } else if (cell.open) {
      const sm = scratchMatsDim[idx % scratchMatsDim.length];
      planeMesh(b, sm, Math.min(1.45, cw - 1.1), 0.92, cell.x0 + 0.17, 1.85, dir * (barZ + 2.7), { ry: Math.PI / 2 });
    } else {
      const sm = scratchMatsDim[idx % scratchMatsDim.length];
      planeMesh(b, sm, Math.min(1.5, cw - 1.1), 0.95, cx - sideSign * 0.2, 1.85, zBack - dir * 0.055, { ry: wry });
    }
  });
  // light inside open cell 14 for the glowing names
  pointLight(b, 0xfff0d2, 8, 7, openCell.x0 + 1.6, 2.4, -(barZ + 2.6), 2);
  // faint cool light spilling in through cell windows (corridor ambience)
  pointLight(b, 0x7e9cbc, 7, 9, -8.5, 4.4, -5.6, 2);
  pointLight(b, 0x7e9cbc, 7, 9, 4.0, 4.4, 6.0, 2);

  // ---------------- corridor ceiling pipes + cage lamps
  for (const [pz, mat, r] of [
    [-1.45, pal.rust, 0.085],
    [-1.15, pal.iron, 0.055],
    [1.5, pal.rustDark, 0.075],
  ] as const) {
    meshAt(b, b.cylGeo(r, r, 30.6, 10, false), mat, 0.05, 5.58, pz, { rz: Math.PI / 2 });
    for (let i = 0; i < 9; i++) box(b, pal.ironDark, 0.08, H - 5.42, 0.08, -14 + i * 3.6, 5.42, pz);
  }
  const lampXs = [-11.6, -5.7, 0.3, 6.3];
  const cageLights: Array<{ l: THREE.PointLight; base: number; seed: number; mat: THREE.MeshBasicMaterial }> = [];
  for (const lx of lampXs) {
    const pivot = new THREE.Group();
    pivot.position.set(lx, H, 0);
    b.add(pivot);
    const p = { parent: pivot };
    meshAt(b, b.cylGeo(0.02, 0.02, 0.5, 6, false), pal.ironDark, 0, -0.25, 0, p);
    meshAt(b, b.cylGeo(0.08, 0.3, 0.2, 14, true), pal.tinBlueDark, 0, -0.56, 0, p);
    meshAt(b, b.cylGeo(0.012, 0.012, 0.3, 5, false), pal.ironDark, 0, -0.78, 0, p);
    const bm = glowMaterial(0xffc37a);
    sphere(b, bm, 0.085, 0, -0.74, 0, 1, 1.25, 1, p);
    // wire cage
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      meshAt(b, b.cylGeo(0.012, 0.012, 0.36, 5, false), pal.ironDark, Math.cos(a) * 0.14, -0.76, Math.sin(a) * 0.14, { ...p, rz: Math.cos(a) * 0.25, rx: Math.sin(a) * 0.25 });
    }
    const light = pointLight(b, 0xffb25e, 1, 13, lx, 5.1, 0, 2);
    light.position.set(lx, 5.1, 0);
    b.group.add(light);
    light.intensity = 26;
    cageLights.push({ l: light, base: 26, seed: rnd() * 15, mat: bm });
  }
  b.updaters.push((t) => {
    for (const c of cageLights) {
      const flick = 0.86 + 0.1 * Math.sin(t * 9.7 + c.seed) + 0.06 * Math.sin(t * 21.3 + c.seed * 2.1);
      c.l.intensity = c.base * flick;
      c.mat.color.setRGB(1, 0.7 + 0.15 * flick, 0.34 + 0.1 * flick);
    }
  });

  // corridor regulation board at the left end + signs
  {
    const reg = signTexture(
      [
        { text: 'ZAKŁAD KARNY „SOLNIK”', size: 34 },
        { text: 'REGULAMIN BLOKU CELNEGO', size: 26 },
        { text: '1. Cisza obowiązuje od 21:00 do 6:00.', size: 19, weight: '400' },
        { text: '2. Na korytarzu poruszać się tylko na wezwanie.', size: 19, weight: '400' },
        { text: '3. Zabrania się pisania na ścianach cel.', size: 19, weight: '400' },
        { text: '4. Imion nie wymazuje się. Imiona się pamięta.', size: 19, weight: '600', italic: true },
      ],
      { w: 640, h: 420, bg: '#d3c49f', color: '#2c2118', border: '#6a4a26', borderWidth: 8 },
    );
    box(b, pal.woodDark, 1.96, 1.36, 0.06, -hw + 0.09, 2.65, 0, { ry: Math.PI / 2 });
    paintSign(b, reg, 1.8, 1.2, -hw + 0.13, 3.34, 0, Math.PI / 2);
    // stripes painted on corridor lintels
    box(b, pal.tinBlueDark, 25.0, 0.12, 0.02, (rowX0 + rowX1) / 2, 4.5, -barZ + 0.18);
    for (const [x0, x1] of [
      [botLeftX0, botLeftX1],
      [botRightX0, botRightX1],
    ] as const) {
      box(b, pal.tinBlueDark, x1 - x0, 0.12, 0.02, (x0 + x1) / 2, 4.5, barZ - 0.18);
    }
  }
  // warm lamp in the entrance passage so the exit corridor reads well
  {
    box(b, pal.ironDark, 0.16, 0.06, 0.16, pcx + 1.6, 3.5, 7.2);
    meshAt(b, b.cylGeo(0.16, 0.06, 0.14, 12, true), pal.tinBlueDark, pcx + 1.6, 3.4, 7.2);
    const bm = glowMaterial(0xffc37a);
    sphere(b, bm, 0.07, pcx + 1.6, 3.34, 7.2, 1, 1.2, 1);
    pointLight(b, 0xffb45e, 12, 9, pcx + 1.4, 3.25, 7.2, 2);
  }
  // sign over the office opening
  {
    const tex = signTexture(['DYWŻURKA  ·  ARCHIWUM'], { w: 768, h: 110, bg: '#2f332f', color: '#e6d6a8', border: '#8a7638', borderWidth: 6 });
    paintSign(b, tex, 4.2, 0.56, rowX1 - 0.19, 3.75, 0, -Math.PI / 2);
    const texDir = signTexture(['← CELE 1–14'], { w: 512, h: 96, bg: '#3a3323', color: '#e6cf9a', border: '#8a7638' });
    paintSign(b, texDir, 2.2, 0.42, rowX1 + 0.19, 3.75, 0, Math.PI / 2);
  }

  // ---------------- END ROOM: guard desk, archive, interrogation table
  // guard's desk along the right wall
  {
    const dx = 14.42;
    const dz = -4.4;
    addTable(b, pal, dx, dz, 1.05, 2.6, 0.78, pal.woodMid, pal.ironDark, { thick: 0.07, leg: 0.1 });
    // drawers in the desk
    box(b, pal.tinBlueDark, 0.9, 0.5, 0.56, dx, 0.24, dz - 0.62);
    box(b, pal.tinBlueDark, 0.9, 0.5, 0.56, dx, 0.24, dz + 0.62);
    for (const dzz of [-0.76, -0.48, 0.48, 0.76]) {
      box(b, pal.tinBlue, 0.03, 0.18, 0.24, dx - 0.462, 0.5, dz + dzz);
      box(b, pal.brass, 0.025, 0.035, 0.12, dx - 0.482, 0.58, dz + dzz);
    }
    const top = 0.85;
    // ledger
    box(b, pal.woodDark, 0.52, 0.035, 0.7, dx - 0.1, top, dz - 0.55);
    paintSign(b, signTexture(['KSIĘGA WPISÓW', 'Blok C  —  1947', 'wpis 14: imię nieznane'], { w: 320, h: 420, bg: '#e2d4b0', color: '#33241a', border: '#8a6a3a' }), 0.42, 0.58, dx - 0.1, top + 0.04, dz - 0.55, 0, undefined, -Math.PI / 2);
    // mug, keys, whistle, truncheon, folders
    cyl(b, pal.enamelWhite, 0.055, 0.05, 0.1, dx - 0.28, top, dz + 0.05, { seg: 12 });
    cyl(b, pal.enamelWhite, 0.05, 0.055, 0.015, dx - 0.28, top + 0.1, dz + 0.05, { seg: 12 });
    for (let k = 0; k < 4; k++) {
      box(b, pal.brass, 0.02, 0.012, 0.1, dx + 0.05 + k * 0.035, top, dz - 0.05 + k * 0.02, { ry: 0.3 + k * 0.25 });
      cyl(b, pal.brass, 0.028, 0.028, 0.014, dx + 0.04 + k * 0.035, top, dz - 0.1 + k * 0.02, { seg: 8 });
    }
    meshAt(b, b.cylGeo(0.035, 0.035, 0.014, 10, false), pal.steel, dx - 0.25, top + 0.025, dz + 0.28);
    meshAt(b, b.cylGeo(0.024, 0.024, 0.5, 8, false), pal.woodDark, dx + 0.12, top + 0.03, dz + 0.42, { rx: Math.PI / 2 });
    for (let s = 0; s < 3; s++) {
      box(b, s % 2 ? pal.paperOld : pal.paper, 0.3, 0.025, 0.23, dx + 0.1, top + s * 0.027, dz + 0.95, { ry: 0.15 * (s - 1) });
    }
    addDeskLamp(b, pal, dx - 0.02, top, dz - 0.95, -Math.PI / 2, 11, 0xffd09a);
    // guard's chair
    addChair(b, pal, 12.95, dz, -Math.PI / 2, pal.sepia);
  }

  // archive shelves along walls
  addArchiveShelf(b, pal, 15.52, -8.2, 3.6, -Math.PI / 2, 51);
  addArchiveShelf(b, pal, 15.52, 7.6, 4.6, -Math.PI / 2, 52);
  addArchiveShelf(b, pal, 10.8, -8.3, 4.0, Math.PI / 2, 53);
  addArchiveShelf(b, pal, 10.8, 8.2, 4.4, Math.PI / 2, 54);
  // steel filing cabinets near the desk
  addFilingCabinet(b, pal, 15.52, -1.95, -Math.PI / 2, { bodyMat: pal.tinBlueDark, openDrawer: 1 });
  addFilingCabinet(b, pal, 15.52, -1.05, -Math.PI / 2, { bodyMat: pal.steel });
  addFilingCabinet(b, pal, 15.52, 1.5, -Math.PI / 2, { bodyMat: pal.tinBlue });
  addFilingCabinet(b, pal, 11.4, -10.45, 0, { bodyMat: pal.tinBlueDark, openDrawer: 2 });
  addFilingCabinet(b, pal, 12.25, -10.45, 0, { bodyMat: pal.tinBlue });

  // interrogation table with reel-to-reel recorder + sharp lamp
  {
    const tx = 13.15;
    const tz = 2.72;
    addTable(b, pal, tx, tz, 2.1, 1.05, 0.76, pal.woodDark, pal.ironDark, { thick: 0.07, leg: 0.08 });
    const top = 0.83;
    // tape recorder body
    const rg = new THREE.Group();
    rg.position.set(tx - 0.18, top, tz - 0.06);
    rg.rotation.y = 0.08;
    b.add(rg);
    const rp = { parent: rg };
    const bodyMat = dress(new THREE.MeshStandardMaterial({ color: 0x3c4642, roughness: 0.55, metalness: 0.35 }), 'metal');
    box(b, bodyMat, 0.58, 0.13, 0.42, 0, 0, 0, rp);
    box(b, pal.ironDark, 0.56, 0.03, 0.4, 0, 0.13, 0, rp);
    // front strip: buttons, VU meter
    box(b, pal.steelLight, 0.56, 0.07, 0.02, 0, 0.03, 0.215, rp);
    const vu = glowMaterial(0xffb347);
    planeMesh(b, vu, 0.1, 0.045, 0.18, 0.065, 0.228, rp);
    for (let k = 0; k < 4; k++) box(b, k === 1 ? pal.brass : pal.ironDark, 0.045, 0.03, 0.03, -0.22 + k * 0.06, 0.035, 0.232, rp);
    for (const kx of [-0.25, 0.27]) cyl(b, pal.ironDark, 0.022, 0.022, 0.03, kx, 0.05, 0.22, { seg: 8, rx: Math.PI / 2, parent: rg });
    // reels
    const reelGroups: THREE.Group[] = [];
    for (const rx of [-0.16, 0.16]) {
      const rgp = new THREE.Group();
      rgp.position.set(rx, 0.2, -0.03);
      rg.add(rgp);
      const tape = new THREE.Mesh(b.cylGeo(0.125, 0.125, 0.03, 20, false), pal.steel);
      tape.rotation.x = Math.PI / 2;
      rgp.add(tape);
      const tapeCore = new THREE.Mesh(b.cylGeo(0.095, 0.095, 0.034, 20, false), pal.ironDark);
      tapeCore.rotation.x = Math.PI / 2;
      rgp.add(tapeCore);
      const hub = new THREE.Mesh(b.cylGeo(0.038, 0.038, 0.05, 12, false), pal.brass);
      hub.rotation.x = Math.PI / 2;
      rgp.add(hub);
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * Math.PI * 2;
        const spoke = new THREE.Mesh(b.boxGeo(0.1, 0.014, 0.04), pal.steelLight);
        spoke.position.set(Math.cos(a) * 0.062, Math.sin(a) * 0.062, 0);
        spoke.rotation.z = a;
        rgp.add(spoke);
      }
      reelGroups.push(rgp);
    }
    // tape head + tone arm
    box(b, pal.brass, 0.03, 0.02, 0.16, 0, 0.18, 0.1, rp);
    // microphone lying on the table
    cyl(b, pal.steel, 0.035, 0.035, 0.14, tx - 0.6, top + 0.045 - 0.07, tz + 0.12, { seg: 10, rz: Math.PI / 2 });
    sphere(b, pal.steelLight, 0.05, tx - 0.68, top + 0.045, tz + 0.12, 1.4, 1, 1);
    // ashtray, folder, glass, protocol sheet
    cyl(b, pal.steelLight, 0.1, 0.08, 0.03, tx + 0.45, top, tz + 0.34, { seg: 14 });
    cyl(b, pal.ironDark, 0.08, 0.07, 0.012, tx + 0.45, top + 0.03, tz + 0.34, { seg: 14 });
    box(b, pal.sepia, 0.34, 0.03, 0.26, tx + 0.55, top, tz - 0.25, { ry: 0.2 });
    box(b, pal.paper, 0.31, 0.012, 0.23, tx + 0.55, top + 0.032, tz - 0.25, { ry: 0.26 });
    cyl(b, pal.glass, 0.045, 0.04, 0.11, tx - 0.75, top, tz - 0.28, { seg: 10 });
    // sharp lamp
    addDeskLamp(b, pal, tx + 0.78, top, tz + 0.22, -2.45, 15, 0xffe4ba);
    // chairs
    addChair(b, pal, tx - 1.58, tz, -Math.PI / 2, pal.woodDark);
    addChair(b, pal, tx + 1.62, tz, Math.PI / 2, pal.woodDark);
    // bare hanging bulb above the table
    addHangingBulb(b, pal, tx, tz, H, 3.0, { sway: 0.03, intensity: 11, distance: 8, shadeMat: null, seed: 6.6, flicker: 0.1 });
    pointLight(b, 0xffd9a8, 7, 7, tx, 2.6, tz, 2);

    b.updaters.push((t) => {
      reelGroups[0].rotation.z = t * 2.2;
      reelGroups[1].rotation.z = -t * 2.2;
      const k = 0.9 + 0.08 * Math.sin(t * 24.0) + 0.04 * Math.sin(t * 9.3);
      vu.color.setRGB(k, 0.68 * k, 0.28 * k);
    });
  }
  // office cage lamp
  addHangingBulb(b, pal, 13.2, -7.4, H, 0.55, { sway: 0.008, intensity: 17, distance: 11, shadeR: 0.3, shadeMat: pal.tinBlueDark, seed: 9.4, flicker: 0.07 });

  // salt drifts
  saltDrift(b, pal.salt, -hw + 0.6, hd - 0.6, 0.55);
  saltDrift(b, pal.salt, -hw + 0.6, -hd + 0.6, 0.6);
  saltDrift(b, pal.salt, hw - 0.6, hd - 0.6, 0.5);
  saltDrift(b, pal.salt, pcx - 1.4, hd - 0.5, 0.45);
  saltDrift(b, pal.salt, pcx + 1.3, hd - 0.6, 0.4);

  // passage from exit toward the corridor: poster on the wall
  {
    const tx = signTexture(['BLOK CELNY', 'Cela nr 14 — wstęp wzbroniony'], { w: 512, h: 200, bg: '#d0c09a', color: '#2c2118', border: '#6a4a26' });
    const side = pcx - 1.85 - 0.16;
    paintSign(b, tx, 1.3, 0.52, side, 3.2, (barZ + hd) / 2, Math.PI / 2);
    const tx2 = signTexture(['CISZA'], { w: 384, h: 128, bg: '#3a3222', color: '#e6cf9a', border: '#8a7638' });
    paintSign(b, tx2, 1.3, 0.44, pcx + 1.85 + 0.16, 3.2, (barZ + hd) / 2, -Math.PI / 2);
  }

  return {
    group: b.group,
    colliders: b.colliders,
    update: (t: number) => {
      for (const fn of b.updaters) fn(t);
    },
  };
}

/* -------------------------------------------------------------------------- */
/*  5. STATION — Poczekalnia i Nastawnia Kolejowa                             */
/* -------------------------------------------------------------------------- */

function timetableTexture(): THREE.CanvasTexture {
  const tex = canvasTexture(768, 460, (ctx, cw, ch) => {
    const g = ctx.createLinearGradient(0, 0, cw, ch);
    g.addColorStop(0, '#dccca4');
    g.addColorStop(0.5, '#d2bf94');
    g.addColorStop(1, '#c2ac7e');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, cw, ch);
    // aged spots
    const r = makeRng(1947);
    for (let i = 0; i < 70; i++) {
      ctx.fillStyle = `rgba(90,60,25,${0.03 + r() * 0.07})`;
      ctx.beginPath();
      ctx.arc(r() * cw, r() * ch, 2 + r() * 22, 0, Math.PI * 2);
      ctx.fill();
    }
    // header
    ctx.fillStyle = '#3a2c1c';
    ctx.fillRect(22, 20, cw - 44, 66);
    ctx.fillStyle = '#f0deb0';
    ctx.textAlign = 'center';
    ctx.font = 'bold 30px Georgia, serif';
    ctx.fillText('ROZKŁAD JAZDY POCIĄGÓW', cw / 2, 54);
    ctx.font = 'bold 17px Georgia, serif';
    ctx.fillStyle = '#d8bd82';
    ctx.fillText('STACJA STARY PRZYPŁAW  ·  ROK 1947', cw / 2, 78);
    // column headers
    const cols = [70, 190, 330, 600, 700];
    ctx.fillStyle = '#2c2118';
    ctx.font = 'bold 17px Georgia, serif';
    ctx.textAlign = 'left';
    ctx.fillText('Odjazd', cols[0] - 26, 114);
    ctx.fillText('Przyjazd', cols[1] - 30, 114);
    ctx.fillText('Kierunek', cols[2] - 28, 114);
    ctx.fillText('Peron', cols[3] - 22, 114);
    ctx.fillText('Uwagi', cols[4] - 26, 114);
    ctx.strokeStyle = '#3a2c1c';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(26, 122);
    ctx.lineTo(cw - 26, 122);
    ctx.stroke();
    const rows: Array<[string, string, string, string, string]> = [
      ['05:40', '—', 'Stary Przypław', '1', 'odjeżdża'],
      ['07:15', '07:02', 'Nowy Brzeg', '2', 'codziennie'],
      ['09:50', '09:31', 'Archipelag Kapliczek', '1', 'prom rzeczny'],
      ['12:30', '12:05', 'Solne Wyrobiska', '3', 'towarowy'],
      ['15:05', '14:52', 'Więzienie Solne', '2', 'konwojowy'],
      ['18:45', '—', 'Zatopiona Stacja', '2', 'odwołany'],
      ['22:10', '—', 'Dno Rzeki', '—', 'nie kursuje'],
    ];
    rows.forEach((row, i) => {
      const y = 152 + i * 38;
      if (i === 5 || i === 6) {
        ctx.fillStyle = 'rgba(60,40,20,0.12)';
        ctx.fillRect(26, y - 22, cw - 52, 34);
      }
      ctx.fillStyle = '#2c2118';
      ctx.font = `${i >= 5 ? 'italic ' : ''}${i < 2 ? 'bold ' : ''}21px "Courier New", monospace`;
      ctx.textAlign = 'left';
      ctx.fillText(row[0], cols[0] - 26, y);
      ctx.fillText(row[1], cols[1] - 30, y);
      ctx.font = `${i >= 5 ? 'italic ' : ''}22px Georgia, serif`;
      ctx.fillText(row[2], cols[2] - 28, y);
      ctx.font = 'bold 20px "Courier New", monospace';
      ctx.fillText(row[3], cols[3] - 16, y);
      ctx.font = 'italic 17px Georgia, serif';
      ctx.fillText(row[4], cols[4] - 26, y);
      ctx.strokeStyle = 'rgba(60,42,24,0.3)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(26, y + 12);
      ctx.lineTo(cw - 26, y + 12);
      ctx.stroke();
    });
    // red stamp
    ctx.save();
    ctx.translate(cw - 150, 338);
    ctx.rotate(-0.2);
    ctx.strokeStyle = 'rgba(150,40,25,0.75)';
    ctx.lineWidth = 4;
    ctx.strokeRect(-86, -26, 172, 50);
    ctx.fillStyle = 'rgba(150,40,25,0.8)';
    ctx.font = 'bold 25px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('ODWOŁANY', 0, 8);
    ctx.restore();
    // border + pins
    ctx.strokeStyle = '#4a3620';
    ctx.lineWidth = 7;
    ctx.strokeRect(6, 6, cw - 12, ch - 12);
    for (const px of [40, cw - 40]) {
      ctx.fillStyle = '#b8933f';
      ctx.beginPath();
      ctx.arc(px, 10, 5, 0, Math.PI * 2);
      ctx.fill();
    }
    // small footnote
    ctx.fillStyle = '#3a2c1c';
    ctx.font = 'italic 15px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('„Kto spóźni się na ostatni pociąg, ten zostaje na zawsze.”', cw / 2, ch - 20);
  });
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function buildStation(def: InteriorDef): InteriorSceneHandle {
  const b = new Builder(5505);
  const pal = makePalette();
  const rnd = b.rnd;
  const w = def.width || 20;
  const d = def.depth || 14;
  const H = def.height || 5;
  const hw = w / 2;
  const hd = d / 2;

  const floorMat = dressPainted(new THREE.MeshStandardMaterial({ map: woodPlanksTexture(rnd, 'warm', 8, false, 5, 3.5), roughness: 0.8 }), 'salt', 3);
  const wallMat = dressPainted(new THREE.MeshStandardMaterial({ map: plasterTexture(rnd, '#b7a886', 4, 2), roughness: 0.96 }), 'plaster');
  const ceilMat = dressPainted(new THREE.MeshStandardMaterial({ map: woodPlanksTexture(rnd, 'dark', 7, false, 3, 2), roughness: 0.9 }), 'salt', 3);
  const wainsMat = dressPainted(new THREE.MeshStandardMaterial({ map: woodPlanksTexture(rnd, 'mid', 5, true, 8, 1), roughness: 0.8 }), 'salt', 3);
  const sh = buildShell(b, def, {
    floorMat,
    wallMat,
    ceilMat,
    wainscotMat: wainsMat,
    wainscotH: 1.45,
    wallT: 0.4,
    doorW: 2.2,
    doorH: 2.45,
    beam: { mat: pal.woodDark, along: 'x', spacing: 2.4, w: 0.18, h: 0.22 },
  });
  const ex = sh.exitPos;

  buildExit(b, sh, { label: 'WYJŚCIE', frameMat: pal.woodDark, intensity: 24 });
  b.add(new THREE.HemisphereLight(0xd6c6a8, 0x2e2318, 0.82));

  // nastawnia floor overlay
  const nasFloor = dressPainted(new THREE.MeshStandardMaterial({ map: woodPlanksTexture(rnd, 'red', 7, true, 3, 3.4, 256, 512), roughness: 0.84 }), 'salt', 3);
  planeMesh(b, nasFloor, hw - 3.34, d - 0.06, (3.34 + hw) / 2, 0.008, 0, { rx: -Math.PI / 2 });

  // ---------------- partition wall with ticket window + doorway
  const px = 3.2;
  const pt = 0.25;
  const winZ0 = -3.4;
  const winZ1 = -2.0;
  const doorZ0 = 1.9;
  const doorZ1 = 3.5;
  const winSill = 1.05;
  const winTop = 2.2;
  const doorTop = 2.45;
  const addPart = (z0: number, z1: number, y0: number, y1: number): void => {
    box(b, wallMat, pt, y1 - y0, z1 - z0, px, y0, (z0 + z1) / 2);
  };
  addPart(-hd, winZ0, 0, H);
  b.collider(px - pt / 2, px + pt / 2, -hd, winZ0);
  addPart(winZ1, doorZ0, 0, H);
  b.collider(px - pt / 2, px + pt / 2, winZ1, doorZ0);
  addPart(doorZ1, hd, 0, H);
  b.collider(px - pt / 2, px + pt / 2, doorZ1, hd);
  addPart(winZ0, winZ1, 0, winSill);
  addPart(winZ0, winZ1, winTop, H);
  b.collider(px - pt / 2, px + pt / 2, winZ0, winZ1);
  addPart(doorZ0, doorZ1, doorTop, H);
  // partition wainscot on waiting side
  for (const [z0, z1] of [
    [-hd + 0.05, winZ0],
    [winZ1, doorZ0],
    [doorZ1, hd - 0.05],
  ] as const) {
    box(b, wainsMat, 0.05, 1.45, z1 - z0, px - pt / 2 - 0.025, 0, (z0 + z1) / 2);
  }
  // doorway frame
  box(b, pal.woodDark, pt + 0.12, doorTop + 0.08, 0.14, px, 0, doorZ0 - 0.07);
  box(b, pal.woodDark, pt + 0.12, doorTop + 0.08, 0.14, px, 0, doorZ1 + 0.07);
  box(b, pal.woodDark, pt + 0.14, 0.18, doorZ1 - doorZ0 + 0.42, px, doorTop, (doorZ0 + doorZ1) / 2);

  // ticket window: frame, glass, brass grille, counter shelf
  {
    box(b, pal.woodDark, pt + 0.1, 0.1, winZ1 - winZ0 + 0.2, px, winSill - 0.02, (winZ0 + winZ1) / 2);
    box(b, pal.woodDark, pt + 0.1, 0.1, winZ1 - winZ0 + 0.2, px, winTop - 0.06, (winZ0 + winZ1) / 2);
    for (const zz of [winZ0 - 0.04, winZ1 + 0.04]) box(b, pal.woodDark, pt + 0.1, winTop - winSill, 0.09, px, winSill, zz);
    box(b, pal.glass, 0.025, winTop - winSill - 0.08, winZ1 - winZ0 - 0.06, px, winSill + 0.04, (winZ0 + winZ1) / 2);
    // counter shelf
    box(b, pal.woodMid, 0.62, 0.07, winZ1 - winZ0 + 0.28, px, winSill - 0.02, (winZ0 + winZ1) / 2);
    box(b, pal.brassDark, 0.66, 0.025, winZ1 - winZ0 + 0.32, px, winSill + 0.05, (winZ0 + winZ1) / 2);
    // brass grille
    const zc = (winZ0 + winZ1) / 2;
    for (let i = 0; i < 9; i++) {
      cyl(b, pal.brassDark, 0.017, 0.017, winTop - winSill - 0.1, px - 0.045, winSill + 0.05, winZ0 + 0.1 + i * 0.15, { seg: 6 });
    }
    for (const gy of [1.52, 1.85]) {
      box(b, pal.brassDark, 0.035, 0.035, winZ1 - winZ0 - 0.08, px - 0.062, gy, zc);
    }
    // KASA sign facing waiting room
    const kasaTex = signTexture(['KASA'], { w: 384, h: 128, bg: '#372f20', color: '#f0d48a', border: '#b8933f', borderWidth: 8 });
    paintSign(b, kasaTex, 1.25, 0.42, px - pt / 2 - 0.035, 2.62, zc, -Math.PI / 2);
    const kasaTex2 = signTexture(['KASA  ·  BILETY'], { w: 420, h: 100, bg: '#372f20', color: '#f0d48a', border: '#b8933f', borderWidth: 6 });
    paintSign(b, kasaTex2, 1.3, 0.32, px + pt / 2 + 0.035, 2.58, zc, Math.PI / 2);
    // little brass service bell on waiting-room counter
    cyl(b, pal.woodDark, 0.07, 0.08, 0.025, px - 0.34, winSill + 0.05, -2.25, { seg: 12 });
    sphere(b, pal.brass, 0.055, px - 0.34, winSill + 0.1, -2.25, 1, 0.85, 1);
    sphere(b, pal.brassDark, 0.018, px - 0.34, winSill + 0.155, -2.25);
  }

  // ---------------- WAITING ROOM -------------------------------------------
  // benches along left wall
  for (const bz of [-3.2, -0.1, 3.0]) {
    addBench(b, pal.woodMid, -hw + 0.44, bz, 2.7, Math.PI / 2, { depth: 0.5, seatH: 0.45, backH: 0.95, armrests: true, cushionMat: pal.sepia });
  }
  // benches along the back wall
  for (const bx of [-5.8, -1.6]) {
    addBench(b, pal.woodMid, bx, -hd + 0.44, 2.7, 0, { depth: 0.5, seatH: 0.45, backH: 0.95, armrests: true, cushionMat: pal.sepia });
  }
  // luggage: wicker trunk in the back-left corner
  {
    const tx = -9.0;
    const tz = -5.85;
    box(b, pal.sepia, 1.0, 0.5, 0.58, tx, 0.04, tz);
    box(b, pal.woodDark, 1.02, 0.07, 0.6, tx, 0.54, tz);
    for (const ox of [-0.32, 0.32]) box(b, pal.brassDark, 0.05, 0.52, 0.6, tx + ox, 0.04, tz);
    for (const oy of [0.03, 0.6]) {
      box(b, pal.woodDark, 1.04, 0.05, 0.62, tx, oy, tz);
    }
    box(b, pal.brass, 0.1, 0.1, 0.04, tx, 0.38, tz + 0.3);
    b.colliderAt(tx, tz, 1.1, 0.7);
    // hat box on top
    cyl(b, pal.tinBlueLight, 0.24, 0.24, 0.22, tx + 0.15, 0.65, tz, { seg: 16 });
    cyl(b, pal.paper, 0.25, 0.25, 0.04, tx + 0.15, 0.87, tz, { seg: 16 });
    // suitcase beside
    box(b, pal.rustDark, 0.72, 0.2, 0.46, -8.95, 0, -4.85, { ry: 0.12 });
    box(b, pal.woodDark, 0.24, 0.035, 0.1, -8.95, 0.2, -4.85, { ry: 0.12 });
    for (const ox of [-0.22, 0.22]) box(b, pal.brassDark, 0.05, 0.205, 0.47, -8.95 + ox, 0, -4.85, { ry: 0.12 });
    b.colliderAt(-8.95, -5.42, 1.1, 1.55);
  }
  // suitcase near the exit-side bench
  {
    box(b, pal.sepia, 0.7, 0.22, 0.46, -3.3, 0, 5.65, { ry: -0.25 });
    box(b, pal.woodDark, 0.24, 0.035, 0.1, -3.3, 0.22, 5.65, { ry: -0.25 });
    box(b, pal.rust, 0.34, 0.12, 0.2, -3.15, 0.22, 5.62, { ry: 0.15 });
    b.colliderAt(-3.3, 5.65, 0.8, 0.56);
  }
  // second suitcase near back bench
  {
    box(b, pal.fabricBlue, 0.64, 0.2, 0.44, 0.9, 0, -6.35, { ry: 0.3 });
    box(b, pal.woodDark, 0.2, 0.03, 0.09, 0.9, 0.2, -6.35, { ry: 0.3 });
    b.colliderAt(0.9, -6.35, 0.74, 0.54);
  }

  // cylindrical tin stove near the entrance, left corner
  {
    const sx = -8.55;
    const sz = 5.65;
    cyl(b, pal.ironDark, 0.5, 0.54, 0.08, sx, 0, sz, { seg: 20 });
    cyl(b, pal.tinBlueDark, 0.4, 0.42, 1.1, sx, 0.08, sz, { seg: 20 });
    cyl(b, pal.iron, 0.44, 0.44, 0.06, sx, 1.18, sz, { seg: 20 });
    cyl(b, pal.tinBlueDark, 0.26, 0.42, 0.3, sx, 1.24, sz, { seg: 20 });
    cyl(b, pal.iron, 0.12, 0.12, H - 1.54, sx, 1.54, sz, { seg: 14 });
    cyl(b, pal.brassDark, 0.15, 0.15, 0.07, sx, 2.2, sz, { seg: 14 });
    // fire door facing the room (+x)
    box(b, pal.ironDark, 0.06, 0.44, 0.46, sx + 0.4, 0.34, sz);
    const fireMat = glowMaterial(0xff8a2e);
    planeMesh(b, fireMat, 0.28, 0.28, sx + 0.435, 0.58, sz, { ry: Math.PI / 2 });
    const fl = pointLight(b, 0xff8a3a, 8, 6, sx + 0.75, 0.7, sz, 2);
    b.updaters.push((t) => {
      const k = 0.74 + 0.18 * Math.sin(t * 8.3) + 0.1 * Math.sin(t * 19.1 + 1.1);
      fl.intensity = 8 * k;
      fireMat.color.setRGB(1, 0.45 + 0.15 * k, 0.12 + 0.08 * k);
    });
    b.colliderAt(sx, sz, 1.06, 1.06);
  }

  // hanging timetable 1947 (double sided)
  {
    const tx = -2.5;
    const tz = -2.1;
    const ty = 3.15;
    const tw = 3.9;
    const th = 2.3;
    box(b, pal.woodDark, tw + 0.14, th + 0.14, 0.06, tx, ty - th / 2 - 0.07, tz);
    const mat = paintMaterial(timetableTexture(), false);
    planeMesh(b, mat, tw, th, tx, ty, tz + 0.035);
    planeMesh(b, mat, tw, th, tx, ty, tz - 0.035, { ry: Math.PI });
    // brass corners
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      box(b, pal.brass, 0.18, 0.18, 0.075, tx + sx * (tw / 2 + 0.03), ty + sy * (th / 2 + 0.03) - 0.09, tz);
    }
    // hanger rods to ceiling
    for (const sx of [-1.3, 1.3]) {
      cyl(b, pal.ironDark, 0.02, 0.02, H - (ty + th / 2 + 0.05), tx + sx, ty + th / 2 + 0.05, tz, { seg: 6 });
    }
    // slight sway
    const grp = new THREE.Group();
    void grp;
    b.updaters.push((t) => {
      mat.color.setScalar(0.92 + 0.05 * Math.sin(t * 1.7));
    });
  }

  // station clock on the partition facing the waiting room
  {
    const g = new THREE.Group();
    g.position.set(px - pt / 2 - 0.05, 3.62, 0.15);
    g.rotation.y = -Math.PI / 2;
    b.add(g);
    cyl(b, pal.woodDark, 0.4, 0.4, 0.08, 0, -0.04, 0, { seg: 26, rx: Math.PI / 2, parent: g });
    cyl(b, pal.brassDark, 0.36, 0.36, 0.085, 0, -0.0425, 0, { seg: 26, rx: Math.PI / 2, parent: g });
    cyl(b, pal.paper, 0.32, 0.32, 0.095, 0, -0.0475, 0, { seg: 26, rx: Math.PI / 2, parent: g });
    // tick marks
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const r0 = i % 3 === 0 ? 0.25 : 0.275;
      meshAt(b, b.boxGeo(0.022, 0.06, 0.012), pal.woodDark, Math.sin(a) * (r0 + 0.02), Math.cos(a) * (r0 + 0.02), 0.055, { rz: -a, parent: g });
    }
    const minH = new THREE.Group();
    minH.position.set(0, 0, 0.065);
    g.add(minH);
    box(b, pal.woodDark, 0.03, 0.26, 0.016, 0, 0, 0, { parent: minH });
    const hourH = new THREE.Group();
    hourH.position.set(0, 0, 0.07);
    g.add(hourH);
    box(b, pal.woodDark, 0.045, 0.18, 0.016, 0, 0, 0, { parent: hourH });
    b.updaters.push((t) => {
      minH.rotation.z = -t * 0.12;
      hourH.rotation.z = -t * 0.12 / 12 - 0.65;
    });
  }

  // signs & posters in the waiting room
  {
    const pocz = signTexture(['POCZEKALNIA'], { w: 768, h: 128, bg: '#3a2e1e', color: '#ecd49c', border: '#b8933f', borderWidth: 8 });
    paintSign(b, pocz, 4.6, 0.8, -4.6, 3.85, -hd + 0.07);
    const tar = signTexture(
      [
        { text: 'TARYFA OPŁAT', size: 28 },
        { text: 'Bilet do Nowego Brzegu — 30 zł', size: 17, weight: '400' },
        { text: 'Bilet do Archipelagu — 50 zł', size: 17, weight: '400' },
        { text: 'Bagaż ponad miarę — 15 zł', size: 17, weight: '400' },
        { text: 'Psy i ptactwo — wzbronione', size: 17, weight: '600', italic: true },
      ],
      { w: 512, h: 320, bg: '#d5c49c', color: '#2c2118', border: '#6a4a26' },
    );
    box(b, pal.woodDark, 1.52, 0.96, 0.05, -0.5, 2.6, -hd + 0.09);
    paintSign(b, tar, 1.42, 0.86, -0.5, 3.08, -hd + 0.12);
    const uwaga = signTexture(
      [
        { text: 'UWAGA!', size: 34, color: '#8a2a1a' },
        { text: 'Pociąg do Zatopionej Stacji', size: 20 },
        { text: 'odwołany do odwołania.', size: 20, italic: true },
      ],
      { w: 512, h: 240, bg: '#dccda6', color: '#2c2118', border: '#8a2a1a' },
    );
    box(b, pal.woodDark, 1.42, 0.7, 0.05, 1.75, 2.72, -hd + 0.09);
    paintSign(b, uwaga, 1.32, 0.6, 1.75, 3.07, -hd + 0.12);
    // framed photo of the station on the left wall above the benches
    const photo = canvasTexture(256, 170, (ctx, cw, ch) => {
      const g = ctx.createLinearGradient(0, 0, 0, ch);
      g.addColorStop(0, '#c8ad7e');
      g.addColorStop(0.55, '#a5885c');
      g.addColorStop(0.57, '#5c4a32');
      g.addColorStop(1, '#3a2e20');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, cw, ch);
      // station building
      ctx.fillStyle = '#3c2c1c';
      ctx.fillRect(50, ch * 0.3, 110, ch * 0.28);
      ctx.beginPath();
      ctx.moveTo(40, ch * 0.3);
      ctx.lineTo(105, ch * 0.14);
      ctx.lineTo(170, ch * 0.3);
      ctx.fill();
      ctx.fillStyle = '#d8b56a';
      for (let i = 0; i < 3; i++) ctx.fillRect(62 + i * 32, ch * 0.36, 14, 18);
      ctx.fillStyle = '#2a1e12';
      ctx.fillRect(190, ch * 0.1, 7, ch * 0.52);
      ctx.fillRect(197, ch * 0.12, 42, 14);
      ctx.fillRect(0, ch * 0.58, cw, 4);
      ctx.fillStyle = '#f0e2c0';
      ctx.font = 'italic 15px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText('Stary Przypław, 1938', cw / 2, ch - 12);
    });
    const g = new THREE.Group();
    g.position.set(-hw + 0.09, 3.25, 0.9);
    g.rotation.y = Math.PI / 2;
    b.add(g);
    box(b, pal.woodDark, 2.0, 1.4, 0.05, 0, -0.7, -0.01, { parent: g });
    paintSign(b, photo, 1.86, 1.26, 0, 0, 0.02, 0, g);
  }

  // waiting room hanging lamps
  addHangingBulb(b, pal, -6.2, 0.0, H, 1.35, { sway: 0.012, intensity: 26, distance: 15, shadeR: 0.38, shadeMat: pal.tinBlueDark, seed: 1.7, flicker: 0.05 });
  addHangingBulb(b, pal, -0.8, 4.4, H, 1.25, { sway: 0.02, intensity: 24, distance: 14, shadeR: 0.36, shadeMat: pal.tinBlue, seed: 4.4, flicker: 0.07 });

  // ---------------- NASTAWNIA ----------------------------------------------
  // sign over the doorway on the nastawnia side
  {
    const tex = signTexture(['NASTAWNIA'], { w: 512, h: 112, bg: '#2f3a3c', color: '#ecd9a8', border: '#b8933f', borderWidth: 8 });
    paintSign(b, tex, 1.8, 0.44, px + pt / 2 + 0.035, 2.82, 2.7, Math.PI / 2);
    const tex2 = signTexture(['POCZEKALNIA  →'], { w: 512, h: 96, bg: '#2f3a3c', color: '#ecd9a8', border: '#b8933f', borderWidth: 6 });
    paintSign(b, tex2, 1.8, 0.36, px + pt / 2 + 0.035, 3.45, 2.7, Math.PI / 2);
  }

  // lever frame along the right wall
  {
    const lx = 9.56;
    const z0 = -5.85;
    const z1 = -1.35;
    const zc = (z0 + z1) / 2;
    const len = z1 - z0;
    // base cabinet
    box(b, pal.woodDark, 0.64, 0.88, len, lx, 0.04, zc);
    box(b, pal.ironDark, 0.68, 0.08, len + 0.1, lx, 0, zc);
    box(b, pal.woodMid, 0.76, 0.07, len + 0.14, lx, 0.92, zc);
    // raised back board against the wall
    box(b, pal.woodDark, 0.12, 0.62, len + 0.2, lx + 0.34, 0.98, zc);
    // quadrant beam (iron) where levers rest
    box(b, pal.iron, 0.34, 0.1, len - 0.1, lx - 0.02, 1.3, zc);
    box(b, pal.brassDark, 0.04, 0.03, len - 0.2, lx - 0.18, 1.4, zc);
    // drawer fronts on the base
    for (let i = 0; i < 5; i++) {
      const dz = z0 + 0.43 + i * 0.86;
      box(b, pal.woodMid, 0.03, 0.5, 0.72, lx - 0.325, 0.22, dz);
      box(b, pal.brass, 0.03, 0.04, 0.14, lx - 0.345, 0.47, dz);
      box(b, pal.paper, 0.02, 0.07, 0.12, lx - 0.348, 0.3, dz);
    }
    // levers
    const redMat = dress(new THREE.MeshStandardMaterial({ color: 0xb02a20, roughness: 0.5, metalness: 0.2 }), 'metal');
    const blueMat = dress(new THREE.MeshStandardMaterial({ color: 0x274f92, roughness: 0.5, metalness: 0.2 }), 'metal');
    const pulled = new Set([1, 4, 7]);
    for (let i = 0; i < 10; i++) {
      const lz = z0 + 0.27 + i * ((len - 0.54) / 9);
      const grp = new THREE.Group();
      grp.position.set(lx - 0.02, 1.3, lz);
      grp.rotation.z = pulled.has(i) ? -0.24 : 0.32;
      b.add(grp);
      const p = { parent: grp };
      meshAt(b, b.cylGeo(0.026, 0.032, 1.02, 8, false), pal.steel, 0, 0.51, 0, p);
      // quadrant plate arc
      box(b, pal.ironDark, 0.05, 0.44, 0.03, 0.12, 0.14, 0.06, p);
      // collar + grip
      cyl(b, pal.brass, 0.04, 0.04, 0.05, 0, 0.9, 0, { seg: 10, ...p });
      cyl(b, i % 2 === 0 ? redMat : blueMat, 0.048, 0.056, 0.24, 0, 1.0, 0, { seg: 12, ...p });
      sphere(b, i % 2 === 0 ? redMat : blueMat, 0.062, 0, 1.27, 0, 1, 0.85, 1, { ...p });
      // number plate on the beam
      box(b, pal.brass, 0.03, 0.09, 0.16, lx - 0.19, 1.3, lz);
      box(b, pal.ironDark, 0.012, 0.05, 0.1, lx - 0.21, 1.323, lz);
    }
    b.collider(9.12, 10, z0 - 0.08, z1 + 0.08);
  }
  // signal indicator board on the right wall above the levers
  {
    const tex = canvasTexture(768, 256, (ctx, cw, ch) => {
      ctx.fillStyle = '#1d1a16';
      ctx.fillRect(0, 0, cw, ch);
      ctx.strokeStyle = '#b8933f';
      ctx.lineWidth = 10;
      ctx.strokeRect(8, 8, cw - 16, ch - 16);
      ctx.fillStyle = '#e8d19c';
      ctx.font = 'bold 26px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText('NASTAWNIA „STARY PRZYPŁAW” — SYGNAŁY', cw / 2, 44);
      const rows = [
        ['1', 'Wolna droga', true],
        ['2', 'Wyjazd wstrzymany', false],
        ['3', 'Tor zalany', false],
      ] as Array<[string, string, boolean]>;
      rows.forEach(([n, label, ok], i) => {
        const y = 86 + i * 54;
        ctx.fillStyle = '#2c2822';
        ctx.fillRect(40, y, cw - 80, 42);
        ctx.fillStyle = '#d9c592';
        ctx.font = 'bold 22px Georgia, serif';
        ctx.textAlign = 'left';
        ctx.fillText(`${n}.  ${label}`, 60, y + 29);
        // semaphore arm
        ctx.save();
        ctx.translate(cw - 190, y + 21);
        ctx.rotate(ok ? 0.55 : -0.2);
        ctx.fillStyle = '#b02a20';
        ctx.fillRect(0, -6, 70, 12);
        ctx.fillStyle = '#f0e2c0';
        ctx.fillRect(48, -6, 10, 12);
        ctx.restore();
        ctx.fillStyle = '#6a5a44';
        ctx.fillRect(cw - 196, y + 6, 6, 30);
        // lamp
        ctx.fillStyle = ok ? '#ffd27a' : '#ff4a30';
        ctx.beginPath();
        ctx.arc(cw - 230, y + 21, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#1d1a16';
        ctx.beginPath();
        ctx.arc(cw - 230, y + 21, 5, 0, Math.PI * 2);
        ctx.fill();
      });
    });
    box(b, pal.woodDark, 0.08, 1.2, 3.8, hw - 0.12, 2.65, -3.5);
    paintSign(b, tex, 3.6, 1.08, hw - 0.165, 3.25, -3.5, -Math.PI / 2);
  }

  // telegraph desk along the back wall with brass Morse telegraph
  {
    const dx = 6.75;
    const dz = -hd + 0.5;
    addTable(b, pal, dx, dz, 2.6, 0.9, 0.78, pal.woodLight, pal.woodDark, { thick: 0.07 });
    const top = 0.85;
    const rg = new THREE.Group();
    rg.position.set(dx - 0.25, top, dz - 0.02);
    rg.rotation.y = 0.06;
    b.add(rg);
    const p = { parent: rg };
    // walnut base
    box(b, pal.woodDark, 0.62, 0.055, 0.3, 0, 0, 0, p);
    // brass rail + lever
    for (const bx of [-0.16, 0.16]) {
      box(b, pal.brassDark, 0.035, 0.1, 0.08, bx, 0.055, 0, p);
    }
    box(b, pal.brass, 0.56, 0.022, 0.036, 0.02, 0.15, 0, { rz: 0.13, ...p });
    // knob
    cyl(b, pal.black, 0.05, 0.055, 0.035, 0.3, 0.18, 0, { seg: 12, ...p });
    sphere(b, pal.black, 0.05, 0.3, 0.24, 0, 1, 0.8, 1, p);
    // contact posts under the lever
    box(b, pal.brassDark, 0.04, 0.05, 0.06, 0.14, 0.055, 0, p);
    box(b, pal.brass, 0.05, 0.02, 0.08, 0.14, 0.1, 0, p);
    // twin coils
    for (const cz of [-0.075, 0.075]) {
      meshAt(b, b.cylGeo(0.045, 0.045, 0.2, 12, false), pal.copper, -0.1, 0.15, cz, { rz: Math.PI / 2, parent: rg });
      meshAt(b, b.cylGeo(0.022, 0.022, 0.24, 8, false), pal.brassDark, -0.1, 0.15, cz, { rz: Math.PI / 2, parent: rg });
      box(b, pal.brass, 0.02, 0.09, 0.06, -0.2, 0.07, cz, p);
      box(b, pal.brass, 0.02, 0.09, 0.06, 0.0, 0.07, cz, p);
    }
    // binding posts + wires to sounder
    for (const wx of [-0.26, -0.2]) {
      cyl(b, pal.brass, 0.018, 0.022, 0.05, wx, 0.055, -0.1, { seg: 8, ...p });
    }
    meshAt(b, b.cylGeo(0.01, 0.01, 0.5, 5, false), pal.rustDark, -0.42, 0.075, 0.04, { rz: Math.PI / 2, ry: 0.5, parent: rg });
    // sounder box to the right
    const sg = new THREE.Group();
    sg.position.set(0.44, 0, 0.02);
    rg.add(sg);
    const sp = { parent: sg };
    box(b, pal.woodMid, 0.26, 0.07, 0.2, 0, 0, 0, sp);
    box(b, pal.woodDark, 0.27, 0.03, 0.21, 0, 0.07, 0, sp);
    for (const sz2 of [-0.045, 0.045]) {
      cyl(b, pal.copper, 0.03, 0.03, 0.1, -0.04, 0.13, sz2, { seg: 10, rx: Math.PI / 2, parent: sg });
    }
    box(b, pal.brass, 0.2, 0.02, 0.03, 0.0, 0.19, 0, sp);
    box(b, pal.brassDark, 0.03, 0.12, 0.05, 0.04, 0.1, 0, sp);
    sphere(b, pal.brass, 0.03, 0.04, 0.23, 0, 1, 0.8, 1, sp);
    // Morse tape with dots and dashes
    const tapeTex = canvasTexture(512, 48, (ctx, cw, ch) => {
      ctx.fillStyle = '#e4d6b2';
      ctx.fillRect(0, 0, cw, ch);
      ctx.fillStyle = '#2c2118';
      const seq = [1, 2, 2, 1, 2, 1, 1, 2, 2, 2, 1, 2, 1, 2, 2, 1, 1, 1, 2, 2, 1, 2];
      let x = 14;
      for (const s of seq) {
        if (s === 1) {
          ctx.beginPath();
          ctx.arc(x + 5, ch / 2, 5, 0, Math.PI * 2);
          ctx.fill();
          x += 18;
        } else {
          ctx.fillRect(x, ch / 2 - 4, 28, 8);
          x += 40;
        }
        if (x > cw - 44) break;
      }
    });
    const tapeMat = paintMaterial(tapeTex, false);
    planeMesh(b, tapeMat, 1.0, 0.07, dx - 0.72, top + 0.008, dz + 0.27, { rx: -Math.PI / 2, rz: 0.08 });
    // logbook + pencil + brass oil lamp
    box(b, pal.woodDark, 0.36, 0.03, 0.5, dx + 0.55, top, dz + 0.05, { ry: -0.14 });
    paintSign(b, signTexture(['DZIENNIK DYŻURNY', 'Nastawnia 1947', '...cisza w eterze'], { w: 256, h: 360, bg: '#e2d4b0', color: '#33241a' }), 0.3, 0.42, dx + 0.55, top + 0.035, dz + 0.05, 0, undefined, -Math.PI / 2);
    meshAt(b, b.cylGeo(0.012, 0.012, 0.24, 5, false), pal.woodDark, dx + 0.88, top + 0.02, dz + 0.28, { rz: Math.PI / 2, ry: 0.5 });
    cyl(b, pal.brass, 0.09, 0.12, 0.04, dx + 1.02, top, dz - 0.12, { seg: 14 });
    cyl(b, pal.brass, 0.022, 0.03, 0.3, dx + 1.02, top + 0.04, dz - 0.12, { seg: 10 });
    sphere(b, pal.brass, 0.105, dx + 1.02, top + 0.38, dz - 0.12, 1, 0.85, 1);
    const chimneyMat = new THREE.MeshStandardMaterial({ color: 0x5f8a70, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.45, depthWrite: false, side: THREE.DoubleSide });
    meshAt(b, b.cylGeo(0.055, 0.095, 0.28, 14, true), chimneyMat, dx + 1.02, top + 0.55, dz - 0.12);
    sphere(b, glowMaterial(0xffcf6a), 0.045, dx + 1.02, top + 0.5, dz - 0.12, 0.85, 1.6, 0.85);
    const lampLight = pointLight(b, 0xffc27a, 11, 9, dx + 1.02, top + 0.68, dz - 0.12, 2);
    b.updaters.push((t) => {
      lampLight.intensity = 11 * (0.88 + 0.1 * Math.sin(t * 8.9) + 0.06 * Math.sin(t * 17.3));
    });
    // chair
    addChair(b, pal, dx, dz + 1.1, 0, pal.sepia);
    // shelf above the desk with battery jars and brass bell
    box(b, pal.woodMid, 2.3, 0.055, 0.3, dx, 2.15, -hd + 0.22);
    for (const ox of [-0.95, 0.95]) box(b, pal.woodDark, 0.07, 0.24, 0.26, dx + ox, 1.91, -hd + 0.2);
    for (let i = 0; i < 4; i++) {
      const jx = dx - 0.8 + i * 0.32;
      cyl(b, pal.glassDark, 0.085, 0.095, 0.24, jx, 2.205, -hd + 0.24, { seg: 12 });
      cyl(b, pal.brassDark, 0.05, 0.06, 0.035, jx, 2.445, -hd + 0.24, { seg: 10 });
      cyl(b, pal.copper, 0.02, 0.02, 0.06, jx, 2.48, -hd + 0.24, { seg: 8 });
    }
    // brass station bell on a bracket on the back wall
    box(b, pal.woodDark, 0.1, 0.14, 0.36, dx + 1.7, 2.75, -hd + 0.18);
    cyl(b, pal.brass, 0.03, 0.11, 0.16, dx + 1.7, 2.58, -hd + 0.36, { seg: 14 });
    sphere(b, pal.brassDark, 0.035, dx + 1.7, 2.55, -hd + 0.36);
  }

  // cashier's desk under the ticket window (nastawnia side)
  {
    // kept clear of (4,-2) where the ticket "Bilet na pociąg" rests
    const dx = 4.74;
    const dz = -3.15;
    addTable(b, pal, dx, dz, 0.95, 1.4, 0.9, pal.woodMid, pal.woodDark, { thick: 0.07 });
    const top = 0.97;
    // cash register facing the cashier (+x)
    const rg = new THREE.Group();
    rg.position.set(dx - 0.2, top, dz - 0.28);
    rg.rotation.y = Math.PI / 2;
    b.add(rg);
    const p = { parent: rg };
    box(b, pal.tinBlueDark, 0.46, 0.28, 0.4, 0, 0, 0, p);
    box(b, pal.brassDark, 0.48, 0.03, 0.42, 0, 0.28, 0, p);
    // slanted key plate
    box(b, pal.ironDark, 0.42, 0.05, 0.32, 0, 0.3, 0.02, { rx: -0.5, ...p });
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 4; c++) {
        cyl(b, pal.brass, 0.018, 0.018, 0.025, -0.135 + c * 0.09, 0.33 + r * 0.035, 0.13 - r * 0.075, { seg: 8, rx: -0.5, parent: rg });
      }
    }
    // display window
    box(b, pal.brass, 0.3, 0.11, 0.03, 0, 0.26, -0.21, p);
    const disp = signTexture(['0 zł'], { w: 200, h: 72, bg: '#f0e4c2', color: '#2a1c10', border: '#5a4020', borderWidth: 5, noise: false, font: '"Courier New", monospace' });
    paintSign(b, disp, 0.24, 0.08, 0, 0.315, -0.228, Math.PI, rg);
    // crank
    cyl(b, pal.brass, 0.022, 0.022, 0.08, 0.25, 0.14, 0.06, { seg: 8, rz: Math.PI / 2, parent: rg });
    box(b, pal.brassDark, 0.04, 0.13, 0.04, 0.3, 0.12, 0.06, p);
    sphere(b, pal.woodDark, 0.035, 0.3, 0.27, 0.06, 1, 1, 1, p);
    // money drawer
    box(b, pal.brassDark, 0.4, 0.025, 0.045, 0, 0.17, 0.21, p);
    // "KASA" plate
    box(b, pal.brass, 0.2, 0.05, 0.02, 0, 0.06, 0.21, p);
    // ticket strips, stamps, ink pad
    const ticketCols = [pal.paper, pal.tinBlueLight, pal.rust, pal.straw];
    for (let s = 0; s < 4; s++) {
      for (let k = 0; k < 6; k++) {
        box(b, ticketCols[s], 0.12, 0.006, 0.05, dx + 0.16 + s * 0.02, top + k * 0.007, dz + 0.08 + s * 0.03, { ry: 0.15 * (k % 3) });
      }
    }
    box(b, pal.woodDark, 0.07, 0.06, 0.07, dx + 0.22, top, dz + 0.4);
    box(b, pal.tinBlueDark, 0.12, 0.025, 0.09, dx + 0.2, top, dz + 0.54, { ry: 0.2 });
    // cashier's chair
    addChair(b, pal, dx + 0.84, dz, Math.PI / 2, pal.sepia);
  }

  // nastawnia hanging lamp
  addHangingBulb(b, pal, 6.9, 1.3, H, 1.1, { sway: 0.016, intensity: 26, distance: 15, shadeR: 0.36, shadeMat: pal.tinBlueDark, seed: 7.3, flicker: 0.06 });

  // scattered ticket stubs in the waiting room
  for (let i = 0; i < 18; i++) {
    const tx = -8.5 + rnd() * 10.5;
    const tz = -5.5 + rnd() * 11.5;
    if (Math.abs(tx - ex) < 1.6 && tz > 3.4) continue;
    box(b, i % 3 === 0 ? pal.tinBlueLight : i % 3 === 1 ? pal.straw : pal.paper, 0.13, 0.006, 0.055, tx, 0.014 + i * 0.0004, tz, { ry: rnd() * Math.PI });
  }

  // salt drifts in corners
  saltDrift(b, pal.salt, -hw + 0.6, hd - 0.6, 0.5);
  saltDrift(b, pal.salt, -hw + 0.55, -hd + 0.55, 0.55);
  saltDrift(b, pal.salt, hw - 0.55, hd - 0.6, 0.5);
  saltDrift(b, pal.salt, hw - 0.6, -hd + 0.6, 0.55);

  return {
    group: b.group,
    colliders: b.colliders,
    update: (t: number) => {
      for (const fn of b.updaters) fn(t);
    },
  };
}

/* -------------------------------------------------------------------------- */
/*  6. POLICE — Posterunek MO                                                 */
/* -------------------------------------------------------------------------- */

function corkboardTexture(): THREE.CanvasTexture {
  const r = makeRng(6411);
  const tex = canvasTexture(1024, 480, (ctx, cw, ch) => {
    // korek
    ctx.fillStyle = '#8a6338';
    ctx.fillRect(0, 0, cw, ch);
    for (let i = 0; i < 2600; i++) {
      ctx.fillStyle = r() > 0.5 ? `rgba(60,35,15,${0.05 + r() * 0.18})` : `rgba(210,160,95,${0.04 + r() * 0.14})`;
      ctx.fillRect(r() * cw, r() * ch, 1 + r() * 3.5, 1 + r() * 2.5);
    }
    const pins: Array<[number, number]> = [];
    const photos: Array<[number, number, number, number, string, number]> = [
      [70, 62, 150, 178, 'WÓJCIKOWA', -0.03],
      [250, 44, 140, 166, 'KOWALSKI', 0.025],
      [420, 70, 150, 174, 'NOWAK', -0.015],
      [596, 48, 138, 162, 'ZIELIŃSKI', 0.035],
      [764, 66, 150, 176, 'LIS', -0.03],
      [128, 272, 136, 158, 'WRONA', 0.04],
      [318, 286, 150, 160, 'DUDA', -0.03],
      [560, 268, 140, 162, 'SOWA', 0.02],
      [822, 276, 130, 156, 'WILK', -0.035],
    ];
    for (const [px, py, pw, ph, name, rot] of photos) {
      ctx.save();
      ctx.translate(px + pw / 2, py + ph / 2);
      ctx.rotate(rot);
      // cień + ramka zdjęcia
      ctx.fillStyle = 'rgba(20,12,6,0.4)';
      ctx.fillRect(-pw / 2 + 5, -ph / 2 + 6, pw, ph);
      ctx.fillStyle = '#d9cfb4';
      ctx.fillRect(-pw / 2, -ph / 2, pw, ph);
      // sepia portret
      const g = ctx.createLinearGradient(0, -ph / 2, 0, ph / 2);
      g.addColorStop(0, '#b39a74');
      g.addColorStop(1, '#6e5a40');
      ctx.fillStyle = g;
      ctx.fillRect(-pw / 2 + 8, -ph / 2 + 8, pw - 16, ph - 48);
      // sylwetka
      ctx.fillStyle = '#3d2e1e';
      ctx.beginPath();
      ctx.arc(0, -ph / 2 + 56, pw * 0.16, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-pw * 0.3, ph / 2 - 52);
      ctx.quadraticCurveTo(-pw * 0.28, -ph / 2 + 78, 0, -ph / 2 + 74);
      ctx.quadraticCurveTo(pw * 0.28, -ph / 2 + 78, pw * 0.3, ph / 2 - 52);
      ctx.closePath();
      ctx.fill();
      // twarz-blizna
      ctx.fillStyle = 'rgba(220,200,165,0.35)';
      ctx.fillRect(-pw * 0.06, -ph / 2 + 48, pw * 0.12, 4);
      // podpis
      ctx.fillStyle = '#2a1d12';
      ctx.font = 'bold 15px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText('ZAGINIONY', -pw / 2 + pw / 2, ph / 2 - 24);
      ctx.font = 'bold 16px Georgia, serif';
      ctx.fillText(name, 0, ph / 2 - 8);
      ctx.restore();
      pins.push([px + pw / 2, py + 10]);
    }
    // karteczki i wycinki
    const notes: Array<[number, number, number, string, string]> = [
      [752, 270, 0.06, 'NIE WIDZIANY', 'od 11 XI'],
      [36, 40, -0.08, 'SPRAWA', 'bez numeru'],
      [598, 232, 0.12, 'RZEKA', '14 XI 1947'],
    ];
    for (const [nx, ny, rot, l1, l2] of notes) {
      ctx.save();
      ctx.translate(nx + 70, ny + 44);
      ctx.rotate(rot);
      ctx.fillStyle = '#e2d3a8';
      ctx.fillRect(-66, -42, 132, 84);
      ctx.fillStyle = '#3a2a1a';
      ctx.font = 'bold 15px "Courier New", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(l1, 0, -6);
      ctx.font = 'italic 14px Georgia, serif';
      ctx.fillText(l2, 0, 16);
      ctx.restore();
    }
    // czerwone nitki między pinezkami
    const links: Array<[number, number]> = [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
      [1, 6],
      [6, 7],
      [7, 8],
      [6, 5],
      [5, 0],
      [2, 7],
      [0, 5],
      [4, 8],
    ];
    ctx.lineCap = 'round';
    for (const [a, b2] of links) {
      const p0 = pins[a];
      const p1 = pins[b2];
      ctx.strokeStyle = 'rgba(20,8,5,0.35)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(p0[0] + 2, p0[1] + 3);
      ctx.lineTo(p1[0] + 2, p1[1] + 3);
      ctx.stroke();
      ctx.strokeStyle = '#b52a20';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(p0[0], p0[1]);
      ctx.lineTo(p1[0], p1[1]);
      ctx.stroke();
    }
    // pinezki
    for (const [px, py] of pins) {
      ctx.fillStyle = '#d8b25e';
      ctx.beginPath();
      ctx.arc(px, py, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#7a2a1c';
      ctx.beginPath();
      ctx.arc(px, py, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  });
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function districtMapTexture(): THREE.CanvasTexture {
  const r = makeRng(6422);
  const tex = canvasTexture(900, 470, (ctx, cw, ch) => {
    const g = ctx.createLinearGradient(0, 0, cw, ch);
    g.addColorStop(0, '#d8c8a2');
    g.addColorStop(0.5, '#cdbb92');
    g.addColorStop(1, '#bfa97e');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, cw, ch);
    // siatka
    ctx.strokeStyle = 'rgba(70,50,25,0.2)';
    ctx.lineWidth = 1;
    for (let x = 0; x < cw; x += 45) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, ch);
      ctx.stroke();
    }
    for (let y = 0; y < ch; y += 45) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(cw, y);
      ctx.stroke();
    }
    // rzeka
    ctx.strokeStyle = '#4f6f79';
    ctx.lineWidth = 26;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(40, 90);
    ctx.bezierCurveTo(200, 40, 240, 180, 380, 200);
    ctx.bezierCurveTo(520, 220, 520, 360, 700, 380);
    ctx.bezierCurveTo(790, 390, 830, 340, 880, 350);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(220,235,235,0.45)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(40, 90);
    ctx.bezierCurveTo(200, 40, 240, 180, 380, 200);
    ctx.bezierCurveTo(520, 220, 520, 360, 700, 380);
    ctx.bezierCurveTo(790, 390, 830, 340, 880, 350);
    ctx.stroke();
    // dopływy
    ctx.strokeStyle = '#5f7f88';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(250, 20);
    ctx.bezierCurveTo(280, 110, 300, 140, 340, 190);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(620, 460);
    ctx.bezierCurveTo(600, 380, 600, 320, 560, 270);
    ctx.stroke();
    // drogi
    ctx.setLineDash([10, 8]);
    ctx.strokeStyle = '#6a4a26';
    ctx.lineWidth = 3;
    const roads: Array<Array<[number, number]>> = [
      [
        [80, 140],
        [200, 110],
        [340, 140],
        [470, 250],
        [640, 260],
        [820, 210],
      ],
      [
        [340, 140],
        [360, 280],
        [460, 380],
        [620, 400],
      ],
      [
        [470, 250],
        [500, 120],
        [690, 90],
      ],
    ];
    for (const rd of roads) {
      ctx.beginPath();
      rd.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
      ctx.stroke();
    }
    ctx.setLineDash([]);
    // miejscowości
    const towns: Array<[number, number, string]> = [
      [88, 150, 'Stary Przypław'],
      [470, 250, 'Nowy Brzeg'],
      [360, 286, 'Posterunek MO'],
      [640, 268, 'Kino Bałtyk'],
      [250, 110, 'Kapliczki'],
      [700, 420, 'Solnik'],
      [830, 210, 'Zatopiona Stacja'],
      [760, 95, 'Solne Wyrobiska'],
      [140, 380, 'Cmentarzysko Barek'],
      [540, 60, 'Latarnia'],
      [460, 390, 'Dno Rzeki'],
    ];
    for (const [tx, ty, name] of towns) {
      ctx.fillStyle = '#7a2a1c';
      ctx.beginPath();
      ctx.arc(tx, ty, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#2c2118';
      ctx.font = `${name === 'Posterunek MO' ? 'bold ' : ''}15px Georgia, serif`;
      ctx.textAlign = 'left';
      ctx.fillText(name, tx + 10, ty + 5);
    }
    // lasy / bagna
    for (let i = 0; i < 60; i++) {
      const x = 60 + r() * (cw - 120);
      const y = 40 + r() * (ch - 80);
      ctx.strokeStyle = 'rgba(60,80,55,0.35)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x, y + 6);
      ctx.lineTo(x, y - 6);
      ctx.moveTo(x - 3, y + 1);
      ctx.lineTo(x, y - 5);
      ctx.lineTo(x + 3, y + 1);
      ctx.stroke();
    }
    // czerwone sznurki / pinezki na mapie
    const pinPts: Array<[number, number]> = [
      [360, 286],
      [470, 250],
      [540, 60],
      [140, 380],
      [460, 390],
    ];
    ctx.strokeStyle = '#b52a20';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(pinPts[0][0], pinPts[0][1]);
    pinPts.slice(1).forEach(([x, y]) => ctx.lineTo(x, y));
    ctx.stroke();
    for (const [x, y] of pinPts) {
      ctx.fillStyle = '#d8b25e';
      ctx.beginPath();
      ctx.arc(x, y, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#8a2a1c';
      ctx.beginPath();
      ctx.arc(x, y, 3, 0, Math.PI * 2);
      ctx.fill();
    }
    // róża wiatrów
    ctx.save();
    ctx.translate(cw - 80, 84);
    ctx.strokeStyle = '#3a2a1a';
    ctx.fillStyle = '#3a2a1a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 34, 0, Math.PI * 2);
    ctx.stroke();
    for (let k = 0; k < 8; k++) {
      ctx.save();
      ctx.rotate((k * Math.PI) / 4);
      ctx.beginPath();
      ctx.moveTo(0, -34);
      ctx.lineTo(6, -6);
      ctx.lineTo(0, 0);
      ctx.lineTo(-6, -6);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.font = 'bold 14px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('N', 0, -40);
    ctx.restore();
    // nagłówek i pieczątki
    ctx.fillStyle = '#2c2118';
    ctx.font = 'bold 26px Georgia, serif';
    ctx.textAlign = 'left';
    ctx.fillText('POWIAT SOLNICKI', 34, 46);
    ctx.font = 'italic 16px Georgia, serif';
    ctx.fillText('Mapa służbowa MO · 1987', 34, 68);
    ctx.save();
    ctx.translate(cw - 170, ch - 54);
    ctx.rotate(-0.14);
    ctx.strokeStyle = 'rgba(150,40,25,0.75)';
    ctx.lineWidth = 4;
    ctx.strokeRect(-80, -24, 160, 46);
    ctx.fillStyle = 'rgba(150,40,25,0.8)';
    ctx.font = 'bold 24px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('POUFNE', 0, 9);
    ctx.restore();
    ctx.strokeStyle = '#4a3622';
    ctx.lineWidth = 8;
    ctx.strokeRect(8, 8, cw - 16, ch - 16);
  });
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function buildPolice(def: InteriorDef): InteriorSceneHandle {
  const b = new Builder(6606);
  const pal = makePalette();
  const rnd = b.rnd;
  const w = def.width || 20;
  const d = def.depth || 16;
  const H = def.height || 5;
  const hw = w / 2;
  const hd = d / 2;

  const floorMat = dressPainted(new THREE.MeshStandardMaterial({ map: woodPlanksTexture(rnd, 'mid', 8, false, 5, 4), roughness: 0.82 }), 'salt', 3);
  const wallMat = dressPainted(new THREE.MeshStandardMaterial({ map: plasterTexture(rnd, '#9f9c8b', 4.2, 2.2), roughness: 0.96 }), 'plaster');
  const ceilMat = dressPainted(new THREE.MeshStandardMaterial({ map: plasterTexture(rnd, '#3d3831', 5, 4, 256, 256, false), roughness: 0.98 }), 'plaster');
  const wainsMat = dressPainted(new THREE.MeshStandardMaterial({ map: woodPlanksTexture(rnd, 'dark', 5, true, 8, 1), roughness: 0.82 }), 'salt', 3);
  const sh = buildShell(b, def, {
    floorMat,
    wallMat,
    ceilMat,
    wainscotMat: wainsMat,
    wainscotH: 1.35,
    wallT: 0.4,
    doorW: 2.4,
    doorH: 2.7,
    beam: { mat: pal.woodDark, along: 'x', spacing: 2.7, w: 0.2, h: 0.24 },
  });
  buildExit(b, sh, { label: 'WYJŚCIE', frameMat: pal.woodDark, intensity: 24 });
  b.add(new THREE.HemisphereLight(0xcfc8b8, 0x2a251f, 0.82));

  // ---------------- ARESZT (cela z kratami) w lewym tylnym rogu
  {
    const partX = -4.6; // ściana działowa celi
    const frontZ = -2.75;
    const cellX0 = -9.9;
    // ściana działowa
    box(b, wallMat, 0.26, H, 5.4, partX, 0, -5.35);
    b.collider(partX - 0.13, partX + 0.13, -8.05, -2.62);
    // nadproże nad kratami
    box(b, wallMat, 5.3, H - 4.15, 0.3, -7.3, 4.15, frontZ);
    // stalowe słupki
    for (const px of [cellX0 + 0.08, -6.95, -5.42, partX - 0.13]) {
      box(b, pal.ironDark, 0.13, 4.15, 0.16, px, 0, frontZ);
    }
    // stałe kraty: lewa sekcja (-9.82..-7.05) i prawa (-5.5..-4.72)
    const barGeo = b.cylGeo(0.032, 0.032, 4.1, 8, false);
    const addBarRun = (x0: number, x1: number): void => {
      const n = Math.max(2, Math.round((x1 - x0) / 0.2));
      for (let i = 0; i < n; i++) {
        const x = x0 + ((i + 0.5) * (x1 - x0)) / n;
        meshAt(b, barGeo, pal.iron, x, 2.06, frontZ);
      }
      box(b, pal.iron, x1 - x0 + 0.05, 0.08, 0.09, (x0 + x1) / 2, 0.08, frontZ);
      box(b, pal.iron, x1 - x0 + 0.05, 0.07, 0.08, (x0 + x1) / 2, 1.2, frontZ);
      box(b, pal.iron, x1 - x0 + 0.05, 0.08, 0.09, (x0 + x1) / 2, 4.06, frontZ);
    };
    addBarRun(-9.82, -7.0);
    addBarRun(-5.36, -4.76);
    b.collider(-9.95, -6.95, frontZ - 0.09, frontZ + 0.09);
    b.collider(-5.5, -4.6, frontZ - 0.09, frontZ + 0.09);

    // otwarte skrzydło furtki (zawias przy -6.95, otwarte do wnętrza celi)
    const gateW = 1.55;
    const g = new THREE.Group();
    g.position.set(-6.95, 0, frontZ + 0.02);
    g.rotation.y = 1.5;
    b.add(g);
    const gp = { parent: g };
    box(b, pal.ironDark, gateW, 0.085, 0.08, gateW / 2, 0.08, 0, gp);
    box(b, pal.ironDark, gateW, 0.075, 0.08, gateW / 2, 1.2, 0, gp);
    box(b, pal.ironDark, gateW, 0.085, 0.08, gateW / 2, 4.06, 0, gp);
    box(b, pal.ironDark, 0.09, 4.15, 0.08, 0.03, 0, 0, gp);
    box(b, pal.ironDark, 0.09, 4.15, 0.08, gateW - 0.03, 0, 0, gp);
    for (let i = 1; i <= 7; i++) {
      meshAt(b, b.cylGeo(0.03, 0.03, 4.0, 8, false), pal.iron, (i * gateW) / 8, 2.06, 0, gp);
    }
    box(b, pal.brassDark, 0.2, 0.24, 0.05, gateW - 0.16, 1.75, 0.05, gp);
    box(b, pal.steel, 0.2, 0.055, 0.1, gateW - 0.16, 2.1, 0.06, gp);
    // kolizja otwartego skrzydła (leży przy lewej części krat)
    b.collider(-7.05, -6.73, frontZ - 1.75, frontZ + 0.1);

    // tabliczka ARESZT na nadprożu
    const arrestSign = signTexture(['ARESZT'], { w: 384, h: 108, bg: '#2f3a3c', color: '#e8d6a8', border: '#b8933f', borderWidth: 7 });
    paintSign(b, arrestSign, 1.3, 0.38, -7.3, 4.62, frontZ + 0.2);

    // prycza wzdłuż lewej ściany
    const bx = -9.35;
    const bz = -6.35;
    for (const lz of [-0.9, 0.9]) for (const lx of [-0.34, 0.34]) box(b, pal.ironDark, 0.055, 0.38, 0.055, bx + lx, 0, bz + lz);
    box(b, pal.woodDark, 0.88, 0.08, 2.1, bx, 0.38, bz);
    box(b, pal.straw, 0.8, 0.12, 1.96, bx, 0.46, bz);
    box(b, pal.rustDark, 0.82, 0.05, 0.95, bx, 0.58, bz + 0.4);
    box(b, pal.paperOld, 0.6, 0.1, 0.34, bx, 0.58, bz - 0.78);
    b.collider(-9.92, -8.82, -7.5, -5.25);
    // wiadro
    cyl(b, pal.tinBlueDark, 0.13, 0.1, 0.3, -9.5, 0.005, -3.5, { seg: 12 });
    // okienko z kratą na lewej ścianie
    {
      const g2 = new THREE.Group();
      g2.position.set(-(hw - 0.06), 3.55, -5.4);
      g2.rotation.y = Math.PI / 2;
      b.add(g2);
      const p = { parent: g2 };
      planeMesh(b, glowMaterial(0x6f8ea8), 0.9, 0.5, 0, 0, 0.02, p);
      box(b, pal.concreteDark, 1.12, 0.1, 0.14, 0, -0.32, 0.04, p);
      box(b, pal.concreteDark, 1.12, 0.1, 0.14, 0, 0.28, 0.04, p);
      box(b, pal.concreteDark, 0.1, 0.62, 0.14, -0.52, -0.32, 0.04, p);
      box(b, pal.concreteDark, 0.1, 0.62, 0.14, 0.52, -0.32, 0.04, p);
      for (const ox of [-0.28, 0, 0.28]) box(b, pal.ironDark, 0.035, 0.56, 0.05, ox, -0.28, 0.09, p);
    }
    // ryski na tylnej ścianie celi
    planeMesh(b, paintMaterial(scratchesTexture(['NIKT NIE PYTA', 'JÓZEF K.', '1947', 'CISZA'], false, 611), true), 1.5, 0.92, -7.3, 1.9, -hd + 0.06);
    pointLight(b, 0x7e9cbc, 5, 7, -7.2, 3.3, -5.6, 2);
  }

  // ---------------- tablica korkowa ze zdjęciami zaginionych i nitkami
  {
    const cx = -2.0;
    const cy = 2.62;
    const bw = 4.4;
    const bh = 2.05;
    box(b, pal.woodDark, bw + 0.18, bh + 0.18, 0.07, cx, cy - bh / 2 - 0.09, -hd + 0.05);
    paintSign(b, corkboardTexture(), bw, bh, cx, cy, -hd + 0.1);
    // pinezka-szpilka w rogu + mała lampka nad tablicą
    box(b, pal.brassDark, 0.64, 0.06, 0.14, cx, cy + bh / 2 + 0.16, -hd + 0.12);
    const pinLight = pointLight(b, 0xffc27a, 7, 6, cx, cy + 0.35, -hd + 0.7, 2);
    pinLight.intensity = 7;
  }

  // ---------------- radiostacja milicyjna na stole pod tylną ścianą
  {
    const tx = 2.3;
    const tz = -7.3;
    addTable(b, pal, tx, tz, 2.5, 0.9, 0.8, pal.woodLight, pal.woodDark, { thick: 0.07 });
    const top = 0.87;
    const rg = new THREE.Group();
    rg.position.set(tx, top, tz);
    b.add(rg);
    const rp = { parent: rg };
    const caseMat = dress(new THREE.MeshStandardMaterial({ color: 0x3d4b48, roughness: 0.5, metalness: 0.4 }), 'metal');
    // korpus radiostacji
    box(b, caseMat, 1.15, 0.42, 0.46, -0.2, 0, 0.02, rp);
    box(b, pal.ironDark, 1.19, 0.05, 0.5, -0.2, 0.42, 0.02, rp);
    // panel przedni (w stronę pokoju +z)
    box(b, pal.steel, 1.06, 0.34, 0.025, -0.2, 0.045, 0.26, rp);
    // skala dostrajania (bursztynowa)
    const dialTex = canvasTexture(256, 80, (ctx, cw, ch) => {
      const g = ctx.createLinearGradient(0, 0, cw, 0);
      g.addColorStop(0, '#6a3a16');
      g.addColorStop(0.5, '#ffc76a');
      g.addColorStop(1, '#6a3a16');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, cw, ch);
      ctx.strokeStyle = '#2a1a0c';
      ctx.lineWidth = 2;
      for (let i = 0; i < 26; i++) {
        const x = 10 + i * 9.4;
        ctx.beginPath();
        ctx.moveTo(x, 8);
        ctx.lineTo(x, i % 4 === 0 ? 34 : 22);
        ctx.stroke();
      }
      ctx.fillStyle = '#2a1a0c';
      ctx.font = 'bold 15px "Courier New", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('415 kHz', cw / 2, 62);
    });
    const dialMat = paintMaterial(dialTex, false);
    planeMesh(b, dialMat, 0.36, 0.11, -0.44, 0.25, 0.276, rp);
    // głośnik (szczeliny)
    box(b, pal.ironDark, 0.3, 0.26, 0.02, -0.02, 0.1, 0.276, rp);
    for (let i = 0; i < 5; i++) box(b, pal.steelLight, 0.26, 0.02, 0.025, -0.02, 0.14 + i * 0.045, 0.285, rp);
    // gałki
    for (const kx of [0.2, 0.3, 0.4]) {
      cyl(b, pal.brass, 0.028, 0.032, 0.035, kx, 0.17, 0.265, { seg: 10, rx: Math.PI / 2, parent: rg });
    }
    for (const kx of [0.2, 0.3, 0.4]) {
      cyl(b, pal.black, 0.02, 0.022, 0.04, kx, 0.08, 0.265, { seg: 8, rx: Math.PI / 2, parent: rg });
    }
    // włącznik + przełączniki
    for (const kx of [-0.14, -0.06]) {
      box(b, pal.brassDark, 0.03, 0.06, 0.04, kx, 0.07, 0.275, rp);
    }
    // migająca dioda nadawania
    const diodeMat = glowMaterial(0xff5a3a);
    sphere(b, diodeMat, 0.032, 0.42, 0.36, 0.285, 1, 1, 0.7, rp);
    cyl(b, pal.brassDark, 0.04, 0.04, 0.025, 0.42, 0.36, 0.265, { seg: 10, rx: Math.PI / 2, parent: rg });
    // druga dioda (stała, bursztynowa)
    sphere(b, glowMaterial(0xffc46a), 0.022, 0.34, 0.37, 0.285, 1, 1, 0.7, rp);
    const diodeLight = pointLight(b, 0xff5a3a, 2.6, 3.6, tx + 0.42, top + 0.4, tz + 0.55, 2);
    // antena + cewka
    cyl(b, pal.brassDark, 0.035, 0.05, 0.1, 0.12, 0.47, -0.12, { seg: 10, parent: rg });
    cyl(b, pal.steelLight, 0.008, 0.014, 1.5, 0.12, 0.57, -0.12, { seg: 6, parent: rg });
    sphere(b, pal.brass, 0.03, 0.12, 2.08, -0.12, 1, 1, 1, rp);
    // słuchawki na stole + klucz telegraficzny + mikrofon
    const hp = new THREE.Group();
    hp.position.set(tx - 0.88, top + 0.03, tz + 0.2);
    hp.rotation.y = 0.4;
    b.add(hp);
    const hpp = { parent: hp };
    meshAt(b, new THREE.TorusGeometry(0.13, 0.022, 6, 16, Math.PI), pal.ironDark, 0, 0.02, 0, { rx: -Math.PI / 2, parent: hp });
    for (const hx of [-0.13, 0.13]) {
      cyl(b, pal.black, 0.07, 0.075, 0.05, hx, 0.0, 0, { seg: 12, rz: Math.PI / 2, parent: hp });
    }
    void hpp;
    box(b, pal.woodDark, 0.2, 0.04, 0.1, tx + 0.82, top, tz - 0.18);
    box(b, pal.brass, 0.16, 0.02, 0.025, tx + 0.82, top + 0.07, tz - 0.18, { rz: 0.12 });
    sphere(b, pal.black, 0.028, tx + 0.9, top + 0.09, tz - 0.18);
    // mikrofon sztabowy
    cyl(b, pal.ironDark, 0.09, 0.11, 0.03, tx + 0.86, top, tz + 0.18, { seg: 12 });
    cyl(b, pal.steel, 0.016, 0.02, 0.3, tx + 0.86, top + 0.03, tz + 0.18, { seg: 8 });
    box(b, pal.ironDark, 0.1, 0.16, 0.08, tx + 0.86, top + 0.32, tz + 0.18, { rx: 0.25 });
    // kartka z nasłuchem
    planeMesh(
      b,
      paintMaterial(signTexture(['NASŁUCH 415 kHz', '14 XI 1947 — cisza', 'potem ktoś oddychał'], { w: 320, h: 200, bg: '#e2d4b0', color: '#33241a', font: '"Courier New", monospace' }), false),
      0.3,
      0.2,
      tx - 0.45,
      top + 0.012,
      tz + 0.28,
      { rx: -Math.PI / 2, rz: 0.1 },
    );
    b.updaters.push((t) => {
      // dioda nadawania: rytmiczne mruganie (jak klucz Morse'a)
      const beat = Math.sin(t * 5.4 + Math.sin(t * 0.9) * 2.5);
      const on = beat > 0.15 ? 1 : 0.08;
      diodeMat.color.setRGB(on, 0.22 * on + 0.04, 0.12 * on + 0.02);
      diodeLight.intensity = 2.6 * on;
      const dk = 0.9 + 0.08 * Math.sin(t * 8.2);
      dialMat.color.setRGB(dk, dk, dk);
    });
  }

  // ---------------- biurko komendanta z maszyną do pisania i lampką
  {
    const dx = 7.2;
    const dz = -5.0;
    addTable(b, pal, dx, dz, 2.5, 1.05, 0.8, pal.woodLight, pal.woodDark, { thick: 0.07 });
    const top = 0.88;
    addTypewriter(b, pal, dx - 0.2, top, dz - 0.05, 0.08);
    addDeskLamp(b, pal, dx + 1.02, top, dz - 0.28, -2.35, 11, 0xffd09a);
    // teczki, papiery, pieczątka, kałamarz, popielniczka, czapka służbowa
    const fCols = [pal.sepia, pal.paperOld, pal.paper, pal.fabricBlue, pal.rust];
    for (let s = 0; s < 3; s++) {
      for (let k = 0; k < 4; k++) {
        box(b, fCols[(k + s) % 5], 0.34, 0.028, 0.25, dx + 0.6, top + k * 0.03, dz + 0.25, { ry: -0.18 + k * 0.06 + s * 0.05 });
      }
    }
    planeMesh(
      b,
      paintMaterial(signTexture(['ZGŁOSZENIE', 'o zaginięciu', 'osoby — 1987'], { w: 256, h: 190, bg: '#e6dcc3', color: '#3a2a1a', font: '"Courier New", monospace' }), false),
      0.32,
      0.24,
      dx + 0.05,
      top + 0.008,
      dz + 0.28,
      { rx: -Math.PI / 2, rz: 0.14 },
    );
    box(b, pal.woodDark, 0.08, 0.035, 0.035, dx + 0.25, top, dz + 0.1);
    box(b, pal.tinBlueDark, 0.13, 0.025, 0.09, dx + 0.34, top, dz + 0.02);
    cyl(b, pal.tinBlueDark, 0.05, 0.055, 0.06, dx - 0.95, top, dz + 0.3, { seg: 10 });
    cyl(b, pal.steelLight, 0.1, 0.08, 0.03, dx - 0.72, top, dz + 0.3, { seg: 14 });
    cyl(b, pal.enamelWhite, 0.055, 0.05, 0.1, dx + 0.12, top, dz - 0.36, { seg: 12 });
    // czapka służbowa (kepi)
    cyl(b, pal.tinBlueDark, 0.2, 0.21, 0.1, dx - 0.95, top, dz - 0.3, { seg: 16, rx: 0.12 });
    box(b, pal.black, 0.32, 0.025, 0.16, dx - 0.95, top + 0.005, dz - 0.14, { ry: 0.02 });
    sphere(b, pal.brass, 0.035, dx - 0.95, top + 0.11, dz - 0.32, 1, 1, 0.6);
    // tabliczka na froncie biurka
    paintSign(
      b,
      signTexture(['KOMENDANT POSTERUNKU MO'], { w: 512, h: 84, bg: '#33291c', color: '#e8d19c', border: '#b8933f', borderWidth: 5, noise: false }),
      0.9,
      0.15,
      dx,
      top - 0.12,
      dz + 0.535,
    );
    addChair(b, pal, dx, dz - 1.18, 0, pal.sepia);
    // kosz na śmieci z papierami
    cyl(b, pal.tinBlueDark, 0.2, 0.16, 0.36, dx - 1.45, 0, dz - 0.6, { seg: 12 });
    for (let i = 0; i < 3; i++) sphere(b, pal.paperOld, 0.09, dx - 1.45 + (i - 1) * 0.08, 0.38 + (i === 1 ? 0.05 : 0), dz - 0.6 + (i === 0 ? 0 : 0.05), 1, 0.8, 1);
  }

  // ---------------- stalowe szafy akt
  addFilingCabinet(b, pal, hw - 0.45, -7.15, -Math.PI / 2, { bodyMat: pal.tinBlueDark, openDrawer: 1 });
  addFilingCabinet(b, pal, hw - 0.45, -6.25, -Math.PI / 2, { bodyMat: pal.tinBlue });
  addFilingCabinet(b, pal, hw - 0.45, -5.35, -Math.PI / 2, { bodyMat: pal.steel, openDrawer: 2 });
  addFilingCabinet(b, pal, hw - 0.45, 4.6, -Math.PI / 2, { bodyMat: pal.tinBlue });
  addFilingCabinet(b, pal, hw - 0.45, 5.5, -Math.PI / 2, { bodyMat: pal.tinBlueDark });

  // ---------------- mapa powiatu na prawej ścianie
  {
    const mz = 0.9;
    const my = 2.9;
    const g = new THREE.Group();
    g.position.set(hw - 0.07, my, mz);
    g.rotation.y = -Math.PI / 2;
    b.add(g);
    const p = { parent: g };
    box(b, pal.woodDark, 4.5, 2.36, 0.06, 0, -1.18, -0.02, p);
    paintSign(b, districtMapTexture(), 4.3, 2.16, 0, 0, 0.02, 0, g);
    // szpilki w narożnikach
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      sphere(b, pal.brass, 0.04, sx * 2.12, sy * 1.05, 0.05, 1, 1, 0.7, p);
    }
  }

  // ---------------- tablica meldunkowa na prawej ścianie
  {
    const g = new THREE.Group();
    g.position.set(hw - 0.07, 2.35, -3.9);
    g.rotation.y = -Math.PI / 2;
    b.add(g);
    const p = { parent: g };
    box(b, pal.woodDark, 1.5, 1.9, 0.06, 0, -0.95, -0.02, p);
    const meldTex = canvasTexture(384, 480, (ctx, cw, ch) => {
      ctx.fillStyle = '#d6c7a3';
      ctx.fillRect(0, 0, cw, ch);
      ctx.fillStyle = '#3a2c1c';
      ctx.fillRect(0, 0, cw, 54);
      ctx.fillStyle = '#f0deb0';
      ctx.font = 'bold 26px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText('TABLICA MELDUNKOWA', cw / 2, 37);
      const names = ['WÓJCIKOWA', 'KOWALSKI', 'NOWAK', 'ZIELIŃSKI', 'LIS', 'WRONA', 'DUDA', 'SOWA', 'WILK', 'RYBAK', 'MAZUR', 'DĄB', 'SĘK', 'BĄK', 'KOWALCZYK', 'WRONA'];
      const cols = 2;
      for (let i = 0; i < 16; i++) {
        const cx2 = 22 + (i % cols) * 176;
        const cy2 = 70 + Math.floor(i / cols) * 50;
        ctx.fillStyle = '#e9dcbc';
        ctx.fillRect(cx2, cy2, 164, 42);
        ctx.strokeStyle = '#5a4630';
        ctx.lineWidth = 2;
        ctx.strokeRect(cx2, cy2, 164, 42);
        ctx.fillStyle = '#2c2118';
        ctx.font = 'bold 15px Georgia, serif';
        ctx.textAlign = 'left';
        ctx.fillText(names[i], cx2 + 8, cy2 + 19);
        ctx.font = 'italic 12px Georgia, serif';
        ctx.fillStyle = i % 5 === 0 ? '#8a2a1c' : '#4a3a28';
        ctx.fillText(i % 5 === 0 ? 'nieobecny' : 'zameldowany', cx2 + 8, cy2 + 35);
        if (i % 7 === 0) {
          ctx.strokeStyle = '#8a2a1c';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(cx2 + 110, cy2 + 10);
          ctx.lineTo(cx2 + 152, cy2 + 32);
          ctx.moveTo(cx2 + 152, cy2 + 10);
          ctx.lineTo(cx2 + 110, cy2 + 32);
          ctx.stroke();
        }
      }
    });
    paintSign(b, meldTex, 1.4, 1.78, 0, 0, 0.02, 0, g);
    // półka pod tablicą z teczkami
    box(b, pal.woodMid, 1.5, 0.05, 0.32, hw - 0.22, 1.32, -3.9);
    for (let i = 0; i < 4; i++) box(b, i % 2 ? pal.sepia : pal.paperOld, 0.07, 0.3, 0.24, hw - 0.24, 1.37, -4.4 + i * 0.1);
  }

  // ---------------- ławka dla interesantów, wieszak, godło
  addBench(b, pal.woodMid, -hw + 0.42, 2.1, 3.0, Math.PI / 2, { depth: 0.48, seatH: 0.45, backH: 0.92, armrests: true, cushionMat: pal.sepia });
  {
    // wieszak na lewej ścianie przy wyjściu
    const g = new THREE.Group();
    g.position.set(-hw + 0.08, 1.72, 6.0);
    g.rotation.y = Math.PI / 2;
    b.add(g);
    const p = { parent: g };
    box(b, pal.woodDark, 1.2, 0.16, 0.05, 0, -0.08, 0, p);
    for (const hx of [-0.45, -0.15, 0.15, 0.45]) cyl(b, pal.brass, 0.025, 0.025, 0.12, hx, -0.05, 0.09, { seg: 8, rx: Math.PI / 2, parent: g });
    box(b, pal.tinBlueDark, 0.4, 0.95, 0.14, -0.32, -0.88, 0.12, p);
    box(b, pal.sepia, 0.38, 0.85, 0.12, 0.2, -0.8, 0.11, p);
    cyl(b, pal.tinBlueDark, 0.19, 0.2, 0.11, 0.45, 0.05, 0.13, { seg: 12, rx: 0.3, parent: g });
  }
  // godło / orzełek na tylnej ścianie nad radiostacją
  {
    const eagleTex = canvasTexture(256, 300, (ctx, cw, ch) => {
      ctx.fillStyle = '#8a2a1f';
      ctx.beginPath();
      ctx.moveTo(10, 12);
      ctx.lineTo(cw - 10, 12);
      ctx.lineTo(cw - 10, ch - 60);
      ctx.quadraticCurveTo(cw - 20, ch - 16, cw / 2, ch - 8);
      ctx.quadraticCurveTo(20, ch - 16, 10, ch - 60);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#d8b25e';
      ctx.lineWidth = 8;
      ctx.stroke();
      ctx.fillStyle = '#e8e0cc';
      // stylizowany orzeł
      ctx.beginPath();
      ctx.moveTo(cw / 2, 70);
      ctx.lineTo(cw / 2 + 16, 104);
      ctx.lineTo(cw - 42, 132);
      ctx.lineTo(cw - 58, 168);
      ctx.lineTo(cw / 2 + 18, 152);
      ctx.lineTo(cw - 52, 206);
      ctx.lineTo(cw / 2 + 16, 196);
      ctx.lineTo(cw / 2 + 10, 236);
      ctx.lineTo(cw / 2 - 10, 236);
      ctx.lineTo(cw / 2 - 16, 196);
      ctx.lineTo(52, 206);
      ctx.lineTo(cw / 2 - 18, 152);
      ctx.lineTo(58, 168);
      ctx.lineTo(42, 132);
      ctx.lineTo(cw / 2 - 16, 104);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#d8b25e';
      ctx.beginPath();
      ctx.arc(cw / 2, 64, 17, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(cw / 2 - 5, 46, 10, 16);
    });
    box(b, pal.woodDark, 1.14, 1.36, 0.05, 2.3, 3.42, -hd + 0.08);
    paintSign(b, eagleTex, 1.02, 1.22, 2.3, 4.1, -hd + 0.11);
  }

  // ---------------- oświetlenie i szyldy
  addHangingBulb(b, pal, 0.6, 1.4, H, 1.15, { sway: 0.014, intensity: 27, distance: 16, shadeR: 0.38, shadeMat: pal.tinBlueDark, seed: 2.9, flicker: 0.05 });
  addHangingBulb(b, pal, 5.5, 2.4, H, 1.1, { sway: 0.02, intensity: 22, distance: 13, shadeR: 0.36, shadeMat: pal.tinBlue, seed: 6.1, flicker: 0.08 });
  {
    const s1 = signTexture(['POSTERUNEK MILICJI OBYWATELSKIEJ'], { w: 1024, h: 112, bg: '#2f3a3c', color: '#ecd9a8', border: '#b8933f', borderWidth: 7 });
    paintSign(b, s1, 6.6, 0.62, 0, 3.72, hd - 0.07, Math.PI);
    const s2 = signTexture(['Nowy Brzeg  ·  Referat Kryminalny  ·  1987'], { w: 768, h: 70, bg: '#2a251d', color: '#cdb887', noise: false });
    paintSign(b, s2, 4.8, 0.4, 0, 4.24, hd - 0.07, Math.PI);
  }
  // czerwona wykładzina przy wejściu
  planeMesh(b, glowMaterial(0x5a2a22, 0.55), 2.2, 1.5, 0, 0.012, 5.7, { rx: -Math.PI / 2 });

  // rozrzucone papiery i teczki (delikatnie, bez kolizji)
  for (let i = 0; i < 10; i++) {
    const fx = -6.5 + rnd() * 12.5;
    const fz = -1.5 + rnd() * 7.2;
    if (Math.abs(fx) < 1.7 && fz > 3.6) continue;
    box(b, i % 3 === 0 ? pal.sepia : i % 3 === 1 ? pal.paperOld : pal.fabricBlue, 0.33, 0.028, 0.24, fx, 0.018 + i * 0.0005, fz, { ry: rnd() * Math.PI });
  }

  // sole w narożnikach
  saltDrift(b, pal.salt, -hw + 0.6, -hd + 0.55, 0.5);
  saltDrift(b, pal.salt, hw - 0.6, hd - 0.55, 0.5);
  saltDrift(b, pal.salt, -hw + 0.55, hd - 0.6, 0.45);

  // przygaszone światło w głębi sali
  pointLight(b, 0xffc27a, 9, 10, -0.6, 3.4, 3.8, 2);

  return {
    group: b.group,
    colliders: b.colliders,
    update: (t: number) => {
      for (const fn of b.updaters) fn(t);
    },
  };
}

/* -------------------------------------------------------------------------- */
/*  7. LIGHTHOUSE — Wnętrze Latarni Rzecznej                                  */
/* -------------------------------------------------------------------------- */

function towerStoneTexture(rnd: Rng, rx: number, ry: number): THREE.CanvasTexture {
  return canvasTexture(
    512,
    512,
    (ctx, cw, ch) => {
      ctx.fillStyle = '#2b2925';
      ctx.fillRect(0, 0, cw, ch);
      const rows = 8;
      const rh = ch / rows;
      const cols = ['#716d63', '#7b766b', '#66625a', '#827d71', '#6d6960', '#77736a'];
      for (let r = 0; r < rows; r++) {
        let x = r % 2 === 0 ? -30 : -70;
        while (x < cw) {
          const bw = 60 + rnd() * 70;
          ctx.fillStyle = cols[Math.floor(rnd() * cols.length)];
          ctx.fillRect(x + 2, r * rh + 2, bw - 4, rh - 4);
          x += bw;
        }
      }
      // sól: białe zacieki i wykwity
      for (let i = 0; i < 26; i++) {
        const x = rnd() * cw;
        const len = 40 + rnd() * 200;
        const g = ctx.createLinearGradient(x, 0, x, len);
        g.addColorStop(0, `rgba(238,234,220,${0.18 + rnd() * 0.25})`);
        g.addColorStop(1, 'rgba(238,234,220,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x, rnd() * ch * 0.4, 5 + rnd() * 16, len);
      }
      for (let i = 0; i < 40; i++) {
        const x = rnd() * cw;
        const y = rnd() * ch;
        const rr = 4 + rnd() * 16;
        const g = ctx.createRadialGradient(x, y, 0, x, y, rr);
        g.addColorStop(0, `rgba(236,232,218,${0.15 + rnd() * 0.25})`);
        g.addColorStop(1, 'rgba(236,232,218,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x - rr, y - rr, rr * 2, rr * 2);
      }
      for (let i = 0; i < 500; i++) {
        ctx.fillStyle = `rgba(20,18,15,${0.03 + rnd() * 0.08})`;
        ctx.fillRect(rnd() * cw, rnd() * ch, 1 + rnd() * 4, 1 + rnd() * 4);
      }
    },
    rx,
    ry,
  );
}

function riverMapTexture(): THREE.CanvasTexture {
  const r = makeRng(7331);
  const tex = canvasTexture(900, 460, (ctx, cw, ch) => {
    const g = ctx.createLinearGradient(0, 0, cw, ch);
    g.addColorStop(0, '#d9c9a3');
    g.addColorStop(0.5, '#cdb98f');
    g.addColorStop(1, '#b9a37a');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, cw, ch);
    // linie siatki morskiej
    ctx.strokeStyle = 'rgba(70,50,25,0.22)';
    ctx.lineWidth = 1;
    for (let x = 0; x < cw; x += 40) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, ch);
      ctx.stroke();
    }
    for (let y = 0; y < ch; y += 40) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(cw, y);
      ctx.stroke();
    }
    // główne koryto rzeki
    const riverPts: Array<[number, number]> = [
      [40, 250],
      [150, 190],
      [260, 250],
      [360, 330],
      [470, 280],
      [560, 170],
      [680, 130],
      [790, 200],
      [870, 170],
    ];
    ctx.strokeStyle = 'rgba(60,90,100,0.55)';
    ctx.lineWidth = 54;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    riverPts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.stroke();
    ctx.strokeStyle = '#52717b';
    ctx.lineWidth = 42;
    ctx.beginPath();
    riverPts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.stroke();
    ctx.strokeStyle = 'rgba(220,235,232,0.35)';
    ctx.lineWidth = 3;
    ctx.setLineDash([14, 12]);
    ctx.beginPath();
    riverPts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.stroke();
    ctx.setLineDash([]);
    // mielizny i wyspy
    const shallows: Array<[number, number, number, number]> = [
      [180, 300, 74, 40],
      [640, 300, 96, 46],
      [770, 90, 60, 30],
      [330, 150, 58, 34],
      [520, 380, 84, 34],
    ];
    for (const [sx, sy, rx, ry2] of shallows) {
      ctx.fillStyle = 'rgba(180,150,95,0.55)';
      ctx.beginPath();
      ctx.ellipse(sx, sy, rx, ry2, 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(90,65,30,0.5)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    // sondy głębokości
    ctx.fillStyle = 'rgba(40,30,18,0.75)';
    ctx.font = 'italic 11px Georgia, serif';
    ctx.textAlign = 'center';
    for (let i = 0; i < 46; i++) {
      const x = 60 + r() * (cw - 120);
      const y = 60 + r() * (ch - 120);
      ctx.fillText((0.4 + r() * 4.2).toFixed(1).replace('.', ','), x, y);
    }
    // punkty charakterystyczne
    const marks: Array<[number, number, string]> = [
      [90, 150, 'Przystań Józefa'],
      [300, 120, 'Latarnia'],
      [560, 250, 'Zatopiona Stacja'],
      [760, 260, 'Kino Bałtyk'],
      [420, 380, 'Zatopiony Kościół'],
      [690, 90, 'Solnik'],
      [150, 380, 'Barki'],
      [820, 130, 'Wyrobiska'],
    ];
    for (const [mx, my, name] of marks) {
      ctx.fillStyle = '#8a2a1c';
      ctx.beginPath();
      ctx.arc(mx, my, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#2c2118';
      ctx.font = 'bold 14px Georgia, serif';
      ctx.textAlign = 'left';
      ctx.fillText(name, mx + 9, my + 5);
    }
    // róża wiatrów
    ctx.save();
    ctx.translate(cw - 90, 92);
    ctx.strokeStyle = '#3a2a1a';
    ctx.fillStyle = '#3a2a1a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 36, 0, Math.PI * 2);
    ctx.stroke();
    for (let k = 0; k < 8; k++) {
      ctx.save();
      ctx.rotate((k * Math.PI) / 4);
      ctx.beginPath();
      ctx.moveTo(0, -36);
      ctx.lineTo(6, -6);
      ctx.lineTo(0, 0);
      ctx.lineTo(-6, -6);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.font = 'bold 15px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('N', 0, -42);
    ctx.restore();
    // nagłówek
    ctx.fillStyle = '#2c2118';
    ctx.font = 'bold 25px Georgia, serif';
    ctx.textAlign = 'left';
    ctx.fillText('RZEKA STARA — MAPA ŻEGLUGOWA', 30, 44);
    ctx.font = 'italic 15px Georgia, serif';
    ctx.fillText('Latarnia Rzeczna · służba 1947', 30, 66);
    // pieczątka
    ctx.save();
    ctx.translate(cw - 160, ch - 52);
    ctx.rotate(-0.12);
    ctx.strokeStyle = 'rgba(150,40,25,0.75)';
    ctx.lineWidth = 4;
    ctx.strokeRect(-86, -24, 172, 46);
    ctx.fillStyle = 'rgba(150,40,25,0.8)';
    ctx.font = 'bold 22px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('STAN WODY: WYSOKI', 0, 8);
    ctx.restore();
    ctx.strokeStyle = '#4a3622';
    ctx.lineWidth = 8;
    ctx.strokeRect(8, 8, cw - 16, ch - 16);
  });
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function buildLighthouse(def: InteriorDef): InteriorSceneHandle {
  const b = new Builder(7707);
  const pal = makePalette();
  const rnd = b.rnd;
  const w = def.width || 16;
  const d = def.depth || 16;
  const H = def.height || 11;
  const hw = w / 2;
  const hd = d / 2;
  const R = 7.2; // promień kamiennej wieży
  const gapHalf = 0.17;

  const floorMat = dressPainted(new THREE.MeshStandardMaterial({
    map: stoneFloorTexture(rnd, ['#7f7b70', '#726e64', '#898478', '#69655c', '#7a766c'], 4, 4, 4.5, 4.5, '#22211f'),
    roughness: 0.94,
  }), 'salt', 4);
  const shellWallMat = dressPainted(new THREE.MeshStandardMaterial({ map: towerStoneTexture(rnd, 2, 2), roughness: 0.97 }), 'salt', 4);
  const ceilMat = dressPainted(new THREE.MeshStandardMaterial({ map: woodPlanksTexture(rnd, 'dark', 8, false, 3, 3), roughness: 0.9 }), 'salt', 3);
  const sh = buildShell(b, def, { floorMat, wallMat: shellWallMat, ceilMat, wallT: 0.5, doorW: 2.6, doorH: 3.0 });
  buildExit(b, sh, { label: 'WYJŚCIE', frameMat: pal.woodDark, intensity: 26, glowColor: 0xffc878 });
  b.add(new THREE.HemisphereLight(0xa9b6c6, 0x2a2520, 0.62));

  // ---------------- kamienny drum wieży z otworem na wejście (+z)
  {
    const drumMat = dressPainted(new THREE.MeshStandardMaterial({ map: towerStoneTexture(rnd, 4, 2), roughness: 0.96, side: THREE.BackSide }), 'salt', 4);
    const geo = new THREE.CylinderGeometry(R, R, H, 40, 1, true, gapHalf, Math.PI * 2 - gapHalf * 2);
    const drum = new THREE.Mesh(geo, drumMat);
    drum.position.set(0, H / 2, 0);
    b.add(drum);
    // przedsionek do drzwi wyjściowych (niski nadprożowy pas, żeby nie zasłaniać kamery przy wejściu)
    const chordZ = R * Math.cos(gapHalf);
    const chordX = R * Math.sin(gapHalf);
    box(b, shellWallMat, 2.7, 0.35, 0.3, 0, 3.05, chordZ);
    box(b, shellWallMat, chordX * 2 + 0.5, 0.2, 1.35, 0, 3.0, 7.42);
    for (const sx of [-1, 1] as const) {
      box(b, shellWallMat, 0.22, 3.05, 1.4, sx * (chordX + 0.13), 0, 7.4);
      b.collider(sx * (chordX + 0.13) - 0.11, sx * (chordX + 0.13) + 0.11, 6.68, 8.1);
      box(b, pal.ironDark, 0.26, 3.1, 0.26, sx * chordX, 0, chordZ);
    }
    // kołnierze z żelaza na obwodzie
    for (const ry of [0.15, 3.4, 6.7]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(R - 0.06, 0.06, 6, 44, Math.PI * 2 - gapHalf * 2), pal.ironDark);
      ring.rotation.x = Math.PI / 2;
      ring.rotation.z = gapHalf + Math.PI / 2;
      ring.position.y = ry;
      b.add(ring);
    }
    // kołnierze kolizji wzdłuż obwodu (poza otworem wejścia)
    for (let k = 0; k < 24; k++) {
      const th = (k / 24) * Math.PI * 2;
      if (Math.cos(th) > 0.93) continue;
      const cx = Math.sin(th) * 7.45;
      const cz = Math.cos(th) * 7.45;
      b.collider(cx - 0.55, cx + 0.55, cz - 0.55, cz + 0.55);
    }
  }

  // ---------------- wąskie okna strzelnicze w dolnym pierścieniu
  {
    const wins: Array<[number, boolean]> = [
      [1.95, true],
      [3.55, true],
      [5.25, false],
    ];
    for (const [th, light] of wins) {
      const wx = Math.sin(th) * 7.1;
      const wz = Math.cos(th) * 7.1;
      const g = new THREE.Group();
      g.position.set(wx, 4.2, wz);
      g.rotation.y = th + Math.PI;
      b.add(g);
      const p = { parent: g };
      planeMesh(b, glowMaterial(0x6486a2), 1.0, 2.3, 0, 0, 0.03, p);
      box(b, pal.stoneDark, 1.32, 0.16, 0.22, 0, -1.27, 0.02, p);
      box(b, pal.stoneDark, 1.32, 0.16, 0.22, 0, 1.11, 0.02, p);
      box(b, pal.stoneDark, 0.16, 2.54, 0.22, -0.58, -1.27, 0.02, p);
      box(b, pal.stoneDark, 0.16, 2.54, 0.22, 0.58, -1.27, 0.02, p);
      box(b, pal.ironDark, 0.05, 2.3, 0.08, 0, -1.15, 0.07, p);
      box(b, pal.ironDark, 1.0, 0.05, 0.08, 0, 0.0, 0.07, p);
      // głęboki parapet
      box(b, pal.stone, 1.3, 0.12, 0.5, 0, -1.38, 0.24, p);
      if (light) pointLight(b, 0x6f90b4, 6, 9, Math.sin(th) * 5.9, 4.4, Math.cos(th) * 5.9, 2);
    }
  }

  // ---------------- spiralne żelazne schody na górę
  {
    const cx = 5.1;
    const cz = 0.5;
    cyl(b, pal.ironDark, 0.11, 0.13, 7.5, cx, 0, cz, { seg: 12 });
    cyl(b, pal.ironDark, 0.28, 0.34, 0.1, cx, 0, cz, { seg: 14 });
    const steps = 22;
    const handPoints: THREE.Vector3[] = [];
    for (let i = 0; i < steps; i++) {
      const a = 0.6 + i * 0.52;
      const y = 0.2 + i * 0.33;
      const sx = cx + Math.cos(a) * 0.72;
      const sz = cz + Math.sin(a) * 0.72;
      // żelazny stopień + drewniana nakładka
      box(b, pal.ironDark, 1.38, 0.05, 0.42, sx, y, sz, { ry: -a });
      box(b, i % 2 ? pal.woodMid : pal.wood, 1.28, 0.035, 0.36, sx, y + 0.05, sz, { ry: -a });
      // wspornik przy słupie
      box(b, pal.iron, 0.5, 0.04, 0.06, cx + Math.cos(a) * 0.3, y - 0.04, cz + Math.sin(a) * 0.3, { ry: -a });
      // tralka
      const bx = cx + Math.cos(a) * 1.33;
      const bz = cz + Math.sin(a) * 1.33;
      cyl(b, pal.iron, 0.02, 0.025, 0.88, bx, y + 0.05, bz, { seg: 6 });
      handPoints.push(new THREE.Vector3(bx, y + 0.94, bz));
    }
    const railCurve = new THREE.CatmullRomCurve3(handPoints);
    const rail = new THREE.Mesh(new THREE.TubeGeometry(railCurve, 90, 0.045, 6, false), pal.iron);
    b.add(rail);
    b.collider(cx - 1.55, cx + 1.55, cz - 1.55, cz + 1.55);
  }

  // ---------------- galeryjka pod latarnią + żelazna balustrada
  {
    const galMat = dressPainted(new THREE.MeshStandardMaterial({ map: stoneFloorTexture(rnd, ['#6f6b61', '#7a766b'], 3, 3, 2, 2), roughness: 0.95, side: THREE.DoubleSide }), 'salt', 4);
    const gal = new THREE.Mesh(new THREE.RingGeometry(5.15, R - 0.02, 48, 1), galMat);
    gal.rotation.x = -Math.PI / 2;
    gal.position.y = 7.3;
    b.add(gal);
    // wsporniki galerii
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      box(b, pal.ironDark, 0.08, 0.08, 0.7, Math.sin(a) * 5.0, 7.16, Math.cos(a) * 5.0, { ry: a });
      cyl(b, pal.iron, 0.035, 0.04, 0.95, Math.sin(a) * 5.18, 7.3, Math.cos(a) * 5.18, { seg: 6 });
    }
    const rail = new THREE.Mesh(new THREE.TorusGeometry(5.18, 0.045, 6, 56), pal.iron);
    rail.rotation.x = Math.PI / 2;
    rail.position.y = 8.25;
    b.add(rail);
    const rail2 = new THREE.Mesh(new THREE.TorusGeometry(5.18, 0.028, 6, 56), pal.iron);
    rail2.rotation.x = Math.PI / 2;
    rail2.position.y = 7.78;
    b.add(rail2);
  }

  // ---------------- górna latarnia: świecące szyby i żelazne słupki
  {
    const r = makeRng(7711);
    const paneTex = canvasTexture(256, 192, (ctx, cw, ch) => {
      const g = ctx.createLinearGradient(0, 0, 0, ch);
      g.addColorStop(0, '#ffe7b4');
      g.addColorStop(0.5, '#e8b96a');
      g.addColorStop(1, '#a8763a');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, cw, ch);
      for (let i = 0; i < 70; i++) {
        ctx.fillStyle = `rgba(60,40,20,${0.03 + r() * 0.08})`;
        ctx.fillRect(r() * cw, r() * ch, 2 + r() * 16, 2 + r() * 6);
      }
      for (let i = 0; i < 10; i++) {
        ctx.fillStyle = `rgba(255,245,220,${0.05 + r() * 0.1})`;
        ctx.fillRect(r() * cw, 0, 2 + r() * 6, ch);
      }
      ctx.strokeStyle = '#2a2520';
      ctx.lineWidth = 10;
      ctx.strokeRect(4, 4, cw - 8, ch - 8);
    });
    paneTex.wrapS = THREE.ClampToEdgeWrapping;
    paneTex.wrapT = THREE.ClampToEdgeWrapping;
    const paneMat = new THREE.MeshBasicMaterial({ map: paneTex, side: THREE.DoubleSide });
    paneMat.toneMapped = false;
    paneMat.color.setScalar(0.78);
    const pw = 2 * Math.sin(Math.PI / 12) * 7.0 * 0.92;
    for (let k = 0; k < 12; k++) {
      const th = ((k + 0.5) / 12) * Math.PI * 2;
      const px = Math.sin(th) * 7.0;
      const pz = Math.cos(th) * 7.0;
      planeMesh(b, paneMat, pw, 2.45, px, 9.55, pz, { ry: th + Math.PI });
      // słupek między szybami
      const th2 = (k / 12) * Math.PI * 2;
      cyl(b, pal.ironDark, 0.06, 0.06, 2.6, Math.sin(th2) * 7.02, 8.25, Math.cos(th2) * 7.02, { seg: 6 });
    }
    for (const ry of [8.25, 9.55, 10.82]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(7.02, ry === 9.55 ? 0.035 : 0.07, 6, 52), pal.ironDark);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = ry;
      b.add(ring);
    }
    // promieniste belki stropu
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI;
      box(b, pal.woodDark, 15.7, 0.26, 0.26, 0, H - 0.28, 0, { ry: a });
    }
  }

  // ---------------- soczewka Fresnela (obraca się w update)
  const lensLight = pointLight(b, 0xffd28a, 27, 34, 0, 8.75, 0, 2);
  {
    // statyczny postument pod soczewką
    cyl(b, pal.ironDark, 0.34, 0.5, 0.9, 0, 7.3, 0, { seg: 14 });
    cyl(b, pal.brassDark, 0.46, 0.46, 0.08, 0, 8.2, 0, { seg: 16 });
    const lens = new THREE.Group();
    lens.position.set(0, 8.72, 0);
    b.add(lens);
    const lp = { parent: lens };

    // szklane pierścienie soczewki (bursztynowe, świecące)
    const glassMat = new THREE.MeshBasicMaterial({ color: 0xffd48a, transparent: true, opacity: 0.34, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    glassMat.toneMapped = false;
    const rings: Array<[number, number, number]> = [
      [0.5, 0.62, -0.56],
      [0.62, 0.8, -0.34],
      [0.8, 0.88, -0.12],
      [0.88, 0.8, 0.1],
      [0.8, 0.62, 0.32],
      [0.62, 0.5, 0.54],
    ];
    for (const [rb, rt, y] of rings) {
      meshAt(b, b.cylGeo(rt, rb, 0.22, 18, true), glassMat, 0, y, 0, lp);
    }
    // rdzeń
    const coreMat = glowMaterial(0xffe6b4);
    cyl(b, coreMat, 0.22, 0.22, 1.3, 0, -0.65, 0, { seg: 12, parent: lens });
    // mosiężne obręcze i żebra
    for (const ry of [-0.67, 0.67]) {
      meshAt(b, new THREE.TorusGeometry(0.5, 0.055, 8, 24), pal.brass, 0, ry, 0, { rx: Math.PI / 2, parent: lens });
    }
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      box(b, pal.brass, 0.04, 1.42, 0.04, Math.cos(a) * 0.9, -0.71, Math.sin(a) * 0.9, lp);
    }
    meshAt(b, new THREE.TorusGeometry(0.9, 0.03, 6, 28), pal.brassDark, 0, 0, 0, { rx: Math.PI / 2, parent: lens });
    sphere(b, pal.brass, 0.1, 0, 0.74, 0, 1, 1.2, 1, lp);
    cyl(b, pal.brassDark, 0.03, 0.05, 0.24, 0, 0.84, 0, { seg: 8, parent: lens });

    // ciepłe snopy światła w dwie strony
    const beamMat = new THREE.MeshBasicMaterial({ color: 0xffd38e, transparent: true, opacity: 0.075, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    beamMat.toneMapped = false;
    const beamMat2 = new THREE.MeshBasicMaterial({ color: 0xffe2ae, transparent: true, opacity: 0.13, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    beamMat2.toneMapped = false;
    for (const dir of [1, -1] as const) {
      const outer = meshAt(b, b.cylGeo(0.34, 2.8, 7.0, 14, true), beamMat, dir * 3.95, 0, 0, { parent: lens });
      outer.rotation.z = dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      const inner = meshAt(b, b.cylGeo(0.16, 1.15, 6.4, 12, true), beamMat2, dir * 3.7, 0, 0, { parent: lens });
      inner.rotation.z = dir > 0 ? Math.PI / 2 : -Math.PI / 2;
    }
    b.updaters.push((t) => {
      lens.rotation.y = t * 0.34;
      const k = 0.93 + 0.05 * Math.sin(t * 2.3) + 0.02 * Math.sin(t * 7.1);
      lensLight.intensity = 27 * k;
      beamMat.opacity = 0.075 * (0.9 + 0.1 * Math.sin(t * 3.1));
      beamMat2.opacity = 0.13 * (0.9 + 0.1 * Math.cos(t * 2.7));
      coreMat.color.setRGB(1, 0.88 + 0.06 * k, 0.68 + 0.08 * k);
    });
  }

  // ---------------- koja latarnika (lewa strona)
  {
    const bx = -6.45;
    const bz = 4.15;
    for (const lz of [-0.92, 0.92]) for (const lx of [-0.4, 0.4]) box(b, pal.ironDark, 0.06, 0.36, 0.06, bx + lx, 0, bz + lz);
    box(b, pal.woodDark, 1.0, 0.09, 2.12, bx, 0.36, bz);
    box(b, pal.straw, 0.9, 0.13, 1.98, bx, 0.45, bz);
    box(b, pal.fabricBlue, 0.92, 0.06, 1.0, bx, 0.58, bz + 0.42);
    box(b, pal.sepia, 0.92, 0.05, 0.35, bx, 0.58, bz - 0.44);
    box(b, pal.paperOld, 0.62, 0.11, 0.34, bx, 0.58, bz - 0.8);
    for (const lz of [-1.06, 1.06]) box(b, pal.ironDark, 1.0, 0.85, 0.07, bx, 0.34, bz + lz);
    // półka nad koją: książki, lampa naftowa, dzbanek
    box(b, pal.woodMid, 0.34, 0.05, 1.9, -6.95, 1.95, bz);
    for (let i = 0; i < 5; i++) {
      const cols = [pal.sepia, pal.rust, pal.fabricBlue, pal.paperOld, pal.woodMid];
      box(b, cols[i % 5], 0.2, 0.26 + (i % 2) * 0.05, 0.07, -6.95, 2.0, bz - 0.6 + i * 0.1, { rx: 0.02 });
    }
    cyl(b, pal.brass, 0.07, 0.1, 0.05, -6.93, 2.0, bz + 0.42, { seg: 12 });
    sphere(b, pal.brassDark, 0.09, -6.93, 2.12, bz + 0.42, 1, 0.85, 1);
    const chimneyMat = new THREE.MeshStandardMaterial({ color: 0xcfd6cf, roughness: 0.2, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide });
    meshAt(b, b.cylGeo(0.045, 0.075, 0.22, 12, true), chimneyMat, -6.93, 2.36, bz + 0.42);
    sphere(b, glowMaterial(0xffcf6a), 0.035, -6.93, 2.3, bz + 0.42, 0.85, 1.6, 0.85);
    b.collider(bx - 0.55, bx + 0.55, bz - 1.1, bz + 1.1);
    // kufer marynarski przy kojach
    box(b, pal.woodDark, 0.72, 0.42, 0.86, -6.35, 0, 2.15);
    box(b, pal.woodMid, 0.76, 0.08, 0.9, -6.35, 0.42, 2.15, { rx: 0.05 });
    for (const oz of [-0.24, 0.24]) box(b, pal.brassDark, 0.78, 0.44, 0.05, -6.35, 0, 2.15 + oz);
    box(b, pal.brass, 0.06, 0.09, 0.05, -5.97, 0.32, 2.15);
    b.collider(-6.75, -5.95, 1.7, 2.6);
  }

  // ---------------- stół nawigacyjny z mapą rzeki
  {
    const tx = 0;
    const tz = -4.7;
    addTable(b, pal, tx, tz, 2.8, 1.35, 0.82, pal.woodLight, pal.woodDark, { thick: 0.08 });
    const top = 0.9;
    // mapa rzeki
    const mapMat = paintMaterial(riverMapTexture(), false);
    mapMat.color.setScalar(0.92);
    planeMesh(b, mapMat, 2.06, 1.06, tx, top + 0.012, tz + 0.02, { rx: -Math.PI / 2, rz: 0.03 });
    // obciążniki mosiężne
    for (const [ox, oz] of [
      [-0.98, -0.48],
      [0.98, -0.48],
      [-0.98, 0.52],
      [0.98, 0.52],
    ] as const) {
      cyl(b, pal.brass, 0.055, 0.06, 0.04, tx + ox, top, tz + oz, { seg: 12 });
    }
    // cyrkiel, kompas, sekstant, dziennik, kubek
    box(b, pal.brass, 0.26, 0.018, 0.025, tx - 0.35, top + 0.02, tz + 0.3, { ry: 0.6 });
    box(b, pal.brass, 0.26, 0.018, 0.025, tx - 0.35, top + 0.04, tz + 0.3, { ry: 0.25 });
    cyl(b, pal.brassDark, 0.11, 0.12, 0.04, tx + 0.55, top, tz - 0.32, { seg: 18 });
    cyl(b, pal.paper, 0.09, 0.09, 0.045, tx + 0.55, top + 0.002, tz - 0.32, { seg: 18 });
    box(b, pal.ironDark, 0.02, 0.012, 0.085, tx + 0.55, top + 0.052, tz - 0.34, { ry: 0.4 });
    // sekstant (mosiężny łuk)
    meshAt(b, new THREE.TorusGeometry(0.16, 0.02, 6, 16, Math.PI * 0.7), pal.brass, tx - 1.05, top + 0.08, tz - 0.2, { rx: -Math.PI / 2 + 0.3, rz: 0.2 });
    box(b, pal.woodDark, 0.2, 0.04, 0.05, tx - 1.05, top + 0.03, tz - 0.2, { ry: 0.5 });
    // dziennik
    box(b, pal.woodDark, 0.44, 0.035, 0.32, tx + 0.98, top, tz + 0.28, { ry: -0.2 });
    paintSign(
      b,
      signTexture(['DZIENNIK LATARNI', '14 XI 1947', 'światło — od 18:40', 'rzeka oddała imię'], { w: 320, h: 230, bg: '#e2d4b0', color: '#33241a' }),
      0.34,
      0.24,
      tx + 0.98,
      top + 0.04,
      tz + 0.28,
      -0.2,
      undefined,
      -Math.PI / 2,
    );
    cyl(b, pal.enamelWhite, 0.05, 0.045, 0.1, tx + 1.18, top, tz - 0.05, { seg: 12 });
    // świeca w butelce
    cyl(b, pal.glassDark, 0.045, 0.055, 0.2, tx - 1.22, top, tz + 0.34, { seg: 10 });
    cyl(b, pal.ceramic, 0.022, 0.025, 0.12, tx - 1.22, top + 0.2, tz + 0.34, { seg: 8 });
    const cFl = sphere(b, glowMaterial(0xffcf6a), 0.035, tx - 1.22, top + 0.38, tz + 0.34, 0.8, 1.7, 0.8, { seg: 8 });
    const cMat = cFl.material as THREE.MeshBasicMaterial;
    const cLight = pointLight(b, 0xffb45c, 8, 7, tx - 1.0, top + 0.5, tz + 0.3, 2);
    b.updaters.push((t) => {
      const k = 0.78 + 0.2 * Math.sin(t * 9.4) + 0.12 * Math.sin(t * 18.7 + 1.2);
      cFl.scale.y = 1.7 * (0.82 + 0.22 * k);
      cMat.color.setRGB(1, 0.68 + 0.18 * k, 0.28 + 0.12 * k);
      cLight.intensity = 8 * k;
    });
  }

  // ---------------- beczka, skrzynia, liny, chodnik
  {
    // beczka
    const bx = -4.25;
    const bz = 1.95;
    cyl(b, pal.woodMid, 0.36, 0.4, 0.85, bx, 0, bz, { seg: 16 });
    cyl(b, pal.woodDark, 0.33, 0.33, 0.06, bx, 0.0, bz, { seg: 16 });
    for (const hy of [0.14, 0.4, 0.66]) cyl(b, pal.ironDark, 0.385, 0.395, 0.05, bx, hy, bz, { seg: 16 });
    b.colliderAt(bx, bz, 0.86, 0.86);
    // skrzynia przy wejściu (na prawo)
    box(b, pal.woodMid, 0.72, 0.5, 0.62, 2.5, 0, 5.55, { ry: -0.2 });
    box(b, pal.woodDark, 0.76, 0.05, 0.66, 2.5, 0.5, 5.55, { ry: -0.2 });
    for (const ox of [-0.27, 0.27]) box(b, pal.woodDark, 0.07, 0.52, 0.65, 2.5 + ox, 0, 5.55, { ry: -0.2 });
    b.colliderAt(2.5, 5.55, 0.86, 0.78);
    // zwinięta lina
    for (let i = 0; i < 4; i++) {
      meshAt(b, new THREE.TorusGeometry(0.3 - i * 0.035, 0.045, 7, 20), pal.straw, -1.6, 0.05 + i * 0.075, 6.2, { rx: Math.PI / 2 });
    }
    // okrągły chodnik przed schodami
    const rugTex = canvasTexture(256, 256, (ctx, cw, ch) => {
      ctx.clearRect(0, 0, cw, ch);
      ctx.fillStyle = '#4f2a20';
      ctx.beginPath();
      ctx.arc(cw / 2, ch / 2, 122, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#c9a25a';
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.arc(cw / 2, ch / 2, 108, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#2f4a54';
      ctx.lineWidth = 12;
      ctx.beginPath();
      ctx.arc(cw / 2, ch / 2, 82, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#c9a25a';
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(cw / 2 + Math.cos(a) * 52, ch / 2 + Math.sin(a) * 52, 7, 0, Math.PI * 2);
        ctx.fill();
      }
    });
    const rugMat = new THREE.MeshStandardMaterial({ map: rugTex, transparent: true, roughness: 0.95 });
    planeMesh(b, rugMat, 3.2, 3.2, 0, 0.014, 0.9, { rx: -Math.PI / 2 });
  }

  // ---------------- szyld i oświetlenie ogólne
  {
    const s = signTexture(['LATARNIA RZECZNA', 'rok 1889'], { w: 512, h: 150, bg: '#2f3438', color: '#ecd9a8', border: '#b8933f', borderWidth: 8 });
    paintSign(b, s, 2.1, 0.62, 0, 3.55, 6.86, Math.PI);
  }
  pointLight(b, 0xffb45c, 20, 16, 0.2, 3.6, 1.2, 2);
  pointLight(b, 0xffc27a, 9, 9, 0.6, 2.1, 5.4, 2);
  pointLight(b, 0xffb45c, 10, 9, -5.1, 2.5, 4.1, 2);

  // sole
  saltDrift(b, pal.salt, -5.6, -5.4, 0.6);
  saltDrift(b, pal.salt, 1.4, 6.4, 0.45);
  saltDrift(b, pal.salt, 5.9, 5.0, 0.55);
  saltDrift(b, pal.salt, -6.2, -0.9, 0.5);

  return {
    group: b.group,
    colliders: b.colliders,
    update: (t: number) => {
      for (const fn of b.updaters) fn(t);
    },
  };
}

/* -------------------------------------------------------------------------- */
/*  8. SUNKEN CHURCH — Nawa Zatopionego Kościoła                              */
/* -------------------------------------------------------------------------- */

function brokenGlassTexture(rnd: Rng, variant: number): THREE.CanvasTexture {
  const tex = canvasTexture(192, 420, (ctx, cw, ch) => {
    ctx.fillStyle = '#0a0f15';
    ctx.fillRect(0, 0, cw, ch);
    const cols = 4;
    const rows = 10;
    const palette = ['#3b6c96', '#2f5a86', '#5a8ab0', '#7fb0c8', '#3a7a8a', '#274b6e', '#6a9cc0', '#4a7e9e'];
    const cw2 = cw / cols;
    const ch2 = ch / rows;
    const holeX = cw * (0.38 + (variant % 3) * 0.12);
    const holeY = ch * (0.42 + (variant % 2) * 0.12);
    const holeR = 64 + (variant % 3) * 14;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cx = c * cw2 + cw2 / 2;
        const cy = r * ch2 + ch2 / 2;
        const dist = Math.hypot(cx - holeX, cy - holeY);
        const missing = dist < holeR || rnd() < 0.2;
        if (missing) continue;
        // przy dziurze zostają tylko odłamki
        ctx.fillStyle = palette[Math.floor(rnd() * palette.length)];
        ctx.globalAlpha = 0.55 + rnd() * 0.35;
        if (dist < holeR + 55 && rnd() < 0.5) {
          const jag = 6 + rnd() * 10;
          ctx.beginPath();
          ctx.moveTo(c * cw2 + 5, r * ch2 + 5);
          ctx.lineTo((c + 1) * cw2 - 5, r * ch2 + 5 + jag);
          ctx.lineTo((c + 1) * cw2 - 5 - jag, (r + 1) * ch2 - 5);
          ctx.lineTo(c * cw2 + 5 + jag, (r + 1) * ch2 - 5);
          ctx.closePath();
          ctx.fill();
        } else {
          ctx.fillRect(c * cw2 + 5, r * ch2 + 5, cw2 - 10, ch2 - 10);
        }
        ctx.globalAlpha = 1;
      }
    }
    // ciemna czeluść dziury
    const hg = ctx.createRadialGradient(holeX, holeY, 6, holeX, holeY, holeR + 10);
    hg.addColorStop(0, 'rgba(4,8,12,0.98)');
    hg.addColorStop(0.75, 'rgba(6,10,15,0.9)');
    hg.addColorStop(1, 'rgba(6,10,15,0)');
    ctx.fillStyle = hg;
    ctx.beginPath();
    ctx.arc(holeX, holeY, holeR + 12, 0, Math.PI * 2);
    ctx.fill();
    // ołowiana siatka
    ctx.strokeStyle = '#080c10';
    ctx.lineWidth = 5;
    for (let c = 1; c < cols; c++) {
      ctx.beginPath();
      ctx.moveTo(c * cw2, 0);
      ctx.lineTo(c * cw2, ch);
      ctx.stroke();
    }
    for (let r = 1; r < rows; r++) {
      ctx.beginPath();
      ctx.moveTo(0, r * ch2);
      ctx.lineTo(cw, r * ch2);
      ctx.stroke();
    }
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, cw - 10, ch - 10);
    // zimna poświata
    ctx.fillStyle = 'rgba(160,205,235,0.07)';
    ctx.fillRect(0, 0, cw, ch);
  });
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function tatterTexture(rnd: Rng, tone: string): THREE.CanvasTexture {
  const tex = canvasTexture(96, 384, (ctx, cw, ch) => {
    ctx.clearRect(0, 0, cw, ch);
    // strzęp tkaniny zwisający z góry
    ctx.fillStyle = tone;
    ctx.beginPath();
    ctx.moveTo(14, 0);
    ctx.lineTo(cw - 14, 0);
    ctx.lineTo(cw - 10 - rnd() * 8, ch * 0.5);
    ctx.lineTo(cw - 22 - rnd() * 14, ch * 0.72);
    ctx.lineTo(cw - 28 + rnd() * 12, ch * 0.88);
    ctx.lineTo(cw * 0.55, ch - 6 - rnd() * 20);
    ctx.lineTo(cw * 0.4, ch * 0.8);
    ctx.lineTo(cw * 0.3, ch - 10 - rnd() * 26);
    ctx.lineTo(cw * 0.24, ch * 0.75);
    ctx.lineTo(12 + rnd() * 8, ch * 0.56);
    ctx.lineTo(18, ch * 0.28);
    ctx.closePath();
    ctx.fill();
    // cienie fałd
    for (let i = 0; i < 10; i++) {
      const x = 18 + rnd() * (cw - 36);
      const g = ctx.createLinearGradient(x, 0, x + 10, 0);
      g.addColorStop(0, 'rgba(0,0,0,0.22)');
      g.addColorStop(0.5, 'rgba(255,255,255,0.06)');
      g.addColorStop(1, 'rgba(0,0,0,0.18)');
      ctx.fillStyle = g;
      ctx.fillRect(x, 0, 8 + rnd() * 10, ch);
    }
    // dziury i przetarcia
    ctx.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 22; i++) {
      ctx.fillStyle = `rgba(0,0,0,${0.4 + rnd() * 0.5})`;
      ctx.beginPath();
      ctx.arc(20 + rnd() * (cw - 40), 20 + rnd() * (ch - 40), 2 + rnd() * 7, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
  });
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function netTexture(rnd: Rng): THREE.CanvasTexture {
  const tex = canvasTexture(256, 320, (ctx, cw, ch) => {
    ctx.clearRect(0, 0, cw, ch);
    ctx.strokeStyle = 'rgba(122,112,92,0.95)';
    ctx.lineWidth = 2.6;
    const step = 26;
    // ukośna siatka
    for (let k = -ch; k < cw + ch; k += step) {
      ctx.beginPath();
      ctx.moveTo(k, 0);
      ctx.lineTo(k + ch, ch);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(k, 0);
      ctx.lineTo(k - ch, ch);
      ctx.stroke();
    }
    // węzły
    ctx.fillStyle = 'rgba(100,92,76,0.95)';
    for (let y = 0; y <= ch; y += step / 2) {
      for (let x = 0; x <= cw; x += step / 2) {
        if ((x / (step / 2) + y / (step / 2)) % 2 === 0) {
          ctx.beginPath();
          ctx.arc(x, y, 2.6, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    // rozdarcia siatki
    ctx.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 7; i++) {
      const hx = 30 + rnd() * (cw - 60);
      const hy = 40 + rnd() * (ch - 80);
      const hr = 16 + rnd() * 34;
      const g = ctx.createRadialGradient(hx, hy, 2, hx, hy, hr);
      g.addColorStop(0, 'rgba(0,0,0,0.95)');
      g.addColorStop(0.6, 'rgba(0,0,0,0.7)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(hx, hy, hr, hr * 0.7, rnd() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
  });
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function namesSteleTexture(): THREE.CanvasTexture {
  const r = makeRng(8448);
  const tex = canvasTexture(1024, 560, (ctx, cw, ch) => {
    const g = ctx.createLinearGradient(0, 0, 0, ch);
    g.addColorStop(0, '#ddd7c6');
    g.addColorStop(0.45, '#cdc6b2');
    g.addColorStop(1, '#b3aa94');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, cw, ch);
    // faktura soli
    for (let i = 0; i < 160; i++) {
      const x = r() * cw;
      const y = r() * ch;
      const rr = 6 + r() * 36;
      const ng = ctx.createRadialGradient(x, y, 0, x, y, rr);
      ng.addColorStop(0, r() > 0.5 ? 'rgba(255,252,240,0.16)' : 'rgba(80,72,58,0.1)');
      ng.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = ng;
      ctx.fillRect(x - rr, y - rr, rr * 2, rr * 2);
    }
    // pęknięcia
    ctx.strokeStyle = 'rgba(60,52,40,0.45)';
    ctx.lineWidth = 2;
    for (let k = 0; k < 6; k++) {
      let x = r() * cw;
      let y = r() * ch;
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let j = 0; j < 5; j++) {
        x += (r() - 0.5) * 90;
        y += (r() - 0.5) * 60;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    // nagłówek
    const carve = (text: string, x: number, y: number, size: number, align: CanvasTextAlign, weight = 'bold', font = 'Georgia, serif'): void => {
      ctx.font = `${weight} ${size}px ${font}`;
      ctx.textAlign = align;
      ctx.fillStyle = 'rgba(250,246,232,0.65)';
      ctx.fillText(text, x + 2, y + 2);
      ctx.fillStyle = '#3a342a';
      ctx.fillText(text, x, y);
    };
    carve('IMIONA ZABRANYCH', cw / 2, 62, 46, 'center');
    carve('· 1947 ·', cw / 2, 104, 28, 'center', 'italic');
    ctx.strokeStyle = '#4a4336';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(70, 124);
    ctx.lineTo(cw - 70, 124);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cw / 2, 138);
    ctx.lineTo(cw / 2, ch - 92);
    ctx.stroke();
    const left = ['ANNA WÓJCIKOWA', 'JAN KOWALSKI', 'HALINA NOWAK', 'MAREK ZIELIŃSKI', 'ZOFIA LIS', 'TOMASZ WRONA', 'STEFAN WILK', 'IRENA DUDA', 'LEON SOWA'];
    const right = ['JÓZEF DĄB', 'MARIA RYBAK', 'PIOTR SĘK', 'EWA MAZUR', 'KATARZYNA WRONA', 'WOJCIECH LIS', 'JÓZEF KOWALCZYK', 'STANISŁAWA BĄK', 'BOLESŁAW SOWA'];
    left.forEach((nm, i) => carve(nm, 60, 170 + i * 38, 27, 'left'));
    right.forEach((nm, i) => carve(nm, cw / 2 + 46, 170 + i * 38, 27, 'left'));
    carve('I CI, KTÓRYCH NIKT NIE ZAPISAŁ', cw / 2, ch - 44, 26, 'center', 'italic');
    // wykruszenia przy krawędziach
    ctx.fillStyle = 'rgba(40,34,26,0.4)';
    for (let i = 0; i < 26; i++) {
      const edge = r() > 0.5;
      const ex = edge ? (r() > 0.5 ? 27 + r() * 14 : cw - 27 - r() * 14) : 27 + r() * (cw - 54);
      const ey = edge ? 27 + r() * (ch - 54) : r() > 0.5 ? 27 + r() * 12 : ch - 27 - r() * 12;
      ctx.beginPath();
      ctx.arc(ex, ey, 2 + r() * 6, 0, Math.PI * 2);
      ctx.fill();
    }
  });
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function buildSunkenChurch(def: InteriorDef): InteriorSceneHandle {
  const b = new Builder(8808);
  const pal = makePalette();
  const rnd = b.rnd;
  const w = def.width || 22;
  const d = def.depth || 28;
  const H = def.height || 10;
  const hw = w / 2;
  const hd = d / 2;

  const floorMat = dressPainted(new THREE.MeshStandardMaterial({
    map: stoneFloorTexture(rnd, ['#77766e', '#6b6a63', '#807e75', '#62615b', '#71716b', '#7a7a74'], 4, 5, 4.5, 5.6, '#1e1e1d'),
    roughness: 0.93,
  }), 'salt', 4);
  const wallMat = dressPainted(new THREE.MeshStandardMaterial({ map: concreteTexture(rnd, '#74736c', 5, 2.4), roughness: 0.97 }), 'concrete');
  const ceilMat = dressPainted(new THREE.MeshStandardMaterial({ map: woodPlanksTexture(rnd, 'dark', 9, false, 4, 5), roughness: 0.92 }), 'salt', 3);
  const sh = buildShell(b, def, {
    floorMat,
    wallMat,
    ceilMat,
    wallT: 0.55,
    doorW: 2.6,
    doorH: 3.2,
    beam: { mat: pal.woodDark, along: 'x', spacing: 3.6, w: 0.3, h: 0.34 },
  });
  buildExit(b, sh, { label: 'WYJŚCIE', frameMat: pal.woodDark, intensity: 26, glowColor: 0xffc878 });
  b.add(new THREE.HemisphereLight(0x9fb8d2, 0x221f1a, 0.86));

  // ---------------- kałuże na posadzce (zatopiona nawa)
  {
    const puddleTex = canvasTexture(128, 128, (ctx, cw, ch) => {
      const g = ctx.createRadialGradient(cw / 2, ch / 2, 4, cw / 2, ch / 2, cw / 2);
      g.addColorStop(0, 'rgba(96,140,150,0.55)');
      g.addColorStop(0.6, 'rgba(70,110,124,0.32)');
      g.addColorStop(1, 'rgba(60,95,110,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, cw, ch);
    });
    puddleTex.wrapS = THREE.ClampToEdgeWrapping;
    puddleTex.wrapT = THREE.ClampToEdgeWrapping;
    const pMat = new THREE.MeshBasicMaterial({ map: puddleTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    pMat.toneMapped = false;
    const puddles: Array<[number, number, number, number]> = [
      [-3.2, 8.4, 3.4, 2.2],
      [4.3, 4.0, 2.8, 1.9],
      [-6.9, -3.4, 3.0, 2.0],
      [2.6, -7.6, 3.6, 2.3],
      [7.4, 9.2, 2.6, 1.7],
      [1.2, 0.4, 2.4, 1.5],
    ];
    for (const [px, pz, pw, pd] of puddles) {
      planeMesh(b, pMat, pw, pd, px, 0.017, pz, { rx: -Math.PI / 2, rz: rnd() * Math.PI });
    }
  }

  // ---------------- kolumny i łuki oblepione solą
  const bayZ = [7.2, 2.6, -2.0, -6.6];
  for (const z of bayZ) {
    for (const sx of [-1, 1] as const) {
      const cx = sx * 8.4;
      box(b, pal.stoneDark, 1.2, 0.52, 1.2, cx, 0, z);
      cyl(b, pal.stone, 0.62, 0.66, 0.28, cx, 0.52, z, { seg: 18 });
      cyl(b, pal.stone, 0.46, 0.5, 5.3, cx, 0.8, z, { seg: 18 });
      // pierścienie kolumny
      cyl(b, pal.stoneDark, 0.52, 0.52, 0.12, cx, 3.3, z, { seg: 18 });
      cyl(b, pal.stone, 0.5, 0.46, 0.26, cx, 6.1, z, { seg: 18 });
      box(b, pal.stoneDark, 1.05, 0.32, 1.05, cx, 6.36, z);
      // sól na bazie i kapitelu
      sphere(b, pal.salt, 0.55, cx - sx * 0.45, 0.16, z + 0.35, 1.2, 0.4, 1.0, { seg: 10 });
      sphere(b, pal.salt, 0.42, cx + sx * 0.4, 0.14, z - 0.3, 1.1, 0.35, 0.9, { seg: 10 });
      sphere(b, pal.salt, 0.5, cx - sx * 0.25, 6.62, z + 0.2, 1.25, 0.42, 1.0, { seg: 10 });
      sphere(b, pal.salt, 0.36, cx + sx * 0.3, 6.45, z - 0.28, 1.1, 0.5, 1.0, { seg: 8 });
      // smukłe zacieki soli na trzonie
      sphere(b, pal.salt, 0.2, cx - sx * 0.43, 2.3 + (z % 1.3), z + 0.1, 0.36, 2.6, 0.4, { seg: 8 });
      sphere(b, pal.salt, 0.16, cx + sx * 0.44, 4.1 - (z % 1.1), z - 0.14, 0.34, 2.2, 0.4, { seg: 8 });
      b.colliderAt(cx, z, 1.3, 1.3);
    }
    // łuk poprzeczny (spłaszczony torus) + sól
    const archGeo = new THREE.TorusGeometry(8.4, 0.26, 8, 30, Math.PI);
    const arch = new THREE.Mesh(archGeo, pal.stoneDark);
    arch.position.set(0, 6.72, z);
    arch.scale.set(1, 0.3, 1);
    b.add(arch);
    // solne narośla na łuku
    for (const a of [0.35, 0.72, 1.57, 2.42, 2.79]) {
      const ax = Math.cos(a) * 8.4;
      const ay = 6.72 + Math.sin(a) * 8.4 * 0.3;
      sphere(b, pal.salt, 0.36, ax, ay + 0.12, z, 1.3, 0.55, 0.9, { seg: 8 });
    }
    box(b, pal.salt, 0.56, 0.5, 0.62, 0, 9.16, z, { rx: 0 });
  }

  // ---------------- rozbite wysokie okna witrażowe (chłodny błękit)
  {
    let wi = 0;
    for (const sx of [-1, 1] as const) {
      for (const z of bayZ) {
        addWindow(b, sx * (hw - 0.06), 5.2, z, 1.9, 4.4, sx > 0 ? -Math.PI / 2 : Math.PI / 2, {
          frameMat: pal.stoneDark,
          paneMat: paintMaterial(brokenGlassTexture(rnd, wi), false),
          arch: true,
          cross: false,
        });
        // kamienny gzyms pod oknem + solny nalot
        box(b, pal.stone, 0.3, 0.16, 2.5, sx * (hw - 0.2), 2.86, z);
        sphere(b, pal.salt, 0.34, sx * (hw - 0.32), 3.02, z - 0.6, 0.7, 0.4, 1.5, { seg: 8 });
        wi++;
      }
    }
    pointLight(b, 0x86b0e0, 16, 19, -7.4, 5.2, 2.6, 2);
    pointLight(b, 0x86b0e0, 16, 19, 7.4, 5.2, -2.0, 2);
    pointLight(b, 0x86b0e0, 11, 16, -6.2, 5.0, 7.2, 2);
    pointLight(b, 0x86b0e0, 11, 16, 6.2, 5.0, -6.6, 2);
  }

  // ---------------- rozeta nad ołtarzem
  {
    const roseTex = canvasTexture(256, 256, (ctx, cw, ch) => {
      ctx.fillStyle = '#0a0e13';
      ctx.fillRect(0, 0, cw, ch);
      const cols = ['#3b6c96', '#2f5a86', '#5a8ab0', '#7fb0c8', '#3a7a8a', '#274b6e', '#6a9cc0'];
      for (let ring = 0; ring < 4; ring++) {
        const r0 = 20 + ring * 26;
        const r1 = r0 + 26;
        const n = 8 + ring * 6;
        for (let i = 0; i < n; i++) {
          if ((i + ring) % 4 === 0) continue; // wybite szkło
          const a0 = (i / n) * Math.PI * 2;
          const a1 = ((i + 0.86) / n) * Math.PI * 2;
          ctx.beginPath();
          ctx.arc(cw / 2, ch / 2, r1, a0, a1);
          ctx.arc(cw / 2, ch / 2, r0, a1, a0, true);
          ctx.closePath();
          ctx.fillStyle = cols[(i + ring * 3) % cols.length];
          ctx.fill();
          ctx.strokeStyle = '#0a0d10';
          ctx.lineWidth = 3;
          ctx.stroke();
        }
      }
      const g = ctx.createRadialGradient(cw / 2, ch / 2, 2, cw / 2, ch / 2, 26);
      g.addColorStop(0, '#d8ecf6');
      g.addColorStop(0.6, '#6a9cc0');
      g.addColorStop(1, '#1c3248');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cw / 2, ch / 2, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0a0d10';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(cw / 2, ch / 2, 122, 0, Math.PI * 2);
      ctx.stroke();
    });
    const roseMat = paintMaterial(roseTex, false);
    const rose = new THREE.Mesh(new THREE.CircleGeometry(1.35, 32), roseMat);
    rose.position.set(0, 8.0, -hd + 0.08);
    b.add(rose);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.4, 0.12, 8, 32), pal.stoneDark);
    ring.position.set(0, 8.0, -hd + 0.1);
    b.add(ring);
    pointLight(b, 0x86b0e0, 12, 12, 0, 7.4, -hd + 1.4, 2);
  }

  // ---------------- ołtarz: solny stół, ściana imion, świece
  const candleFlames: Array<{ mat: THREE.MeshBasicMaterial; flame: THREE.Mesh; seed: number }> = [];
  {
    // podest
    box(b, pal.stoneDark, 5.8, 0.28, 2.9, 0, 0, -12.55);
    box(b, pal.stone, 5.2, 0.14, 0.5, 0, 0.28, -11.3);
    b.collider(-2.9, 2.9, -14, -11.08);

    // stół ołtarzowy z soli
    const ax = 0;
    const az = -12.15;
    addTable(b, pal, ax, az, 4.2, 1.5, 0.96, pal.salt, pal.stoneDark, { thick: 0.15, leg: 0.2, collide: false, apron: false });
    // płyciny z wykutymi krzyżami
    box(b, pal.stoneDark, 3.5, 0.72, 0.08, ax, 0.22, az + 0.66);
    for (const px of [-1.2, -0.4, 0.4, 1.2]) {
      box(b, pal.salt, 0.34, 0.52, 0.035, px, 0.32, az + 0.705);
      box(b, pal.stoneDark, 0.05, 0.28, 0.03, px, 0.44, az + 0.728);
      box(b, pal.stoneDark, 0.17, 0.05, 0.03, px, 0.55, az + 0.728);
    }
    // obrus: strzęp tkaniny przewieszony przez krawędź
    box(b, pal.paperOld, 3.8, 0.02, 1.4, ax, 1.12, az + 0.02);
    box(b, pal.paperOld, 1.1, 0.52, 0.025, ax - 1.1, 0.62, az + 0.77);
    box(b, pal.paperOld, 0.5, 0.28, 0.025, ax + 0.75, 0.86, az + 0.77);
    // stojąca ściana z imionami (kamienna stele) — płyta z napisami przed ramą
    box(b, pal.stoneDark, 6.9, 3.86, 0.44, ax, 1.12, -13.72);
    box(b, pal.salt, 6.5, 3.5, 0.3, ax, 1.3, -13.62);
    const steleMat = paintMaterial(namesSteleTexture(), false);
    steleMat.color.setScalar(0.9);
    planeMesh(b, steleMat, 6.3, 3.34, ax, 3.05, -13.45);
    planeMesh(b, steleMat, 6.3, 3.34, ax, 3.05, -13.92, { ry: Math.PI });
    // solne narośla u stóp stele
    for (const [ox, h, r] of [
      [-2.6, 1.0, 0.34],
      [-1.9, 0.55, 0.26],
      [2.5, 1.25, 0.38],
      [1.7, 0.5, 0.24],
      [0.2, 0.34, 0.18],
    ] as const) {
      cyl(b, pal.salt, 0.03, r, h, ax + ox, 0.28, -13.25 + (ox % 0.3), { seg: 9 });
    }
    // cyborium / pusty tabernakulum
    box(b, pal.woodDark, 0.66, 0.52, 0.46, ax, 1.12, az - 0.4);
    box(b, pal.brassDark, 0.5, 0.4, 0.04, ax - 0.02, 1.18, az - 0.15, { ry: 0.5 });
    box(b, pal.brass, 0.04, 0.2, 0.03, ax - 0.3, 1.3, az - 0.17, { ry: 0.5 });
    box(b, pal.brass, 0.12, 0.04, 0.03, ax - 0.26, 1.38, az - 0.17, { ry: 0.5 });

    // świece (stopione, nierówne) na solnych lichtarzach
    for (const [ox, oz, h, r] of [
      [-1.65, 0.28, 0.34, 0.04],
      [-1.3, 0.18, 0.2, 0.045],
      [1.6, 0.3, 0.3, 0.038],
      [1.28, 0.2, 0.16, 0.045],
      [-0.35, 0.5, 0.24, 0.035],
    ] as const) {
      cyl(b, pal.salt, 0.09, 0.11, 0.08, ax + ox, 1.14, az + oz, { seg: 10 });
      const c = addCandle(b, pal, ax + ox, 1.22, az + oz, h, r);
      candleFlames.push({ mat: c.mat, flame: c.flame, seed: rnd() * 20 });
    }
    const altarLight = pointLight(b, 0xffb45c, 15, 11, ax, 2.3, az + 0.6, 2);
    b.updaters.push((t) => {
      for (const f of candleFlames) {
        const k = 0.76 + 0.2 * Math.sin(t * 8.4 + f.seed) + 0.12 * Math.sin(t * 19.1 + f.seed * 1.7);
        f.flame.scale.y = 1.7 * (0.82 + 0.24 * k);
        f.mat.color.setRGB(1, 0.68 + 0.18 * k, 0.28 + 0.12 * k);
      }
      altarLight.intensity = 15 * (0.86 + 0.1 * Math.sin(t * 7.3) + 0.06 * Math.sin(t * 17.9));
    });
  }

  // ---------------- chrzcielnica (prawa strona, przy wejściu)
  {
    const fx = 6;
    const fz = 6;
    cyl(b, pal.stoneDark, 0.62, 0.7, 0.18, fx, 0, fz, { seg: 8 });
    cyl(b, pal.stone, 0.34, 0.44, 0.72, fx, 0.18, fz, { seg: 8 });
    cyl(b, pal.stone, 0.82, 0.56, 0.5, fx, 0.9, fz, { seg: 8 });
    cyl(b, pal.salt, 0.87, 0.83, 0.09, fx, 1.4, fz, { seg: 8 });
    cyl(b, pal.glassDark, 0.68, 0.68, 0.02, fx, 1.34, fz, { seg: 16 });
    // solny krzyż na krawędzi
    box(b, pal.salt, 0.07, 0.34, 0.07, fx - 0.55, 1.49, fz - 0.55);
    box(b, pal.salt, 0.22, 0.07, 0.07, fx - 0.55, 1.65, fz - 0.55);
    sphere(b, pal.salt, 0.3, fx + 0.6, 0.08, fz + 0.55, 1.2, 0.35, 1.0, { seg: 8 });
    b.collider(fx - 0.64, fx + 0.64, fz - 0.64, fz + 0.64);
  }

  // ---------------- powalone drewniane ławki
  const addFallenPew = (x: number, z: number, ry: number, tilt: number, len: number, cMinX: number, cMaxX: number, cMinZ: number, cMaxZ: number): void => {
    const g = new THREE.Group();
    g.position.set(x, 0.42, z);
    g.rotation.order = 'YXZ';
    g.rotation.set(tilt, ry, 0.05);
    b.add(g);
    const p = { parent: g };
    for (let i = 0; i < 3; i++) box(b, i % 2 ? pal.woodDark : pal.woodMid, len, 0.06, 0.17, 0, -0.03, -0.19 + i * 0.19, p);
    for (const sx of [-1, 1] as const) {
      box(b, pal.woodDark, 0.1, 0.96, 0.56, sx * (len / 2 - 0.07), -0.5, 0, p);
      sphere(b, pal.wood, 0.08, sx * (len / 2 - 0.07), 0.46, 0, 1, 1.2, 1, p);
    }
    box(b, pal.woodMid, len, 0.44, 0.06, 0, 0.12, 0.3, { rx: -0.17, ...p });
    box(b, pal.woodDark, len, 0.1, 0.075, 0, 0.5, 0.37, p);
    // wyrwane deski / szczeliny
    box(b, pal.black, len * 0.4, 0.065, 0.03, len * 0.12, 0.0, 0.0, p);
    // mech / sól
    sphere(b, pal.salt, 0.2, 0.2, 0.02, -0.05, 1.2, 0.4, 0.8, { seg: 8 });
    b.collider(cMinX, cMaxX, cMinZ, cMaxZ);
  };
  addFallenPew(-6.3, 5.6, 0.35, 1.28, 2.6, -7.75, -4.85, 4.85, 6.35);
  addFallenPew(-6.2, 0.8, Math.PI / 2 + 0.06, 1.3, 2.6, -6.78, -5.62, -0.65, 2.25);
  addFallenPew(5.4, -1.2, Math.PI / 2 - 0.08, -1.3, 2.6, 4.82, 5.98, -2.65, 0.25);
  addFallenPew(-4.8, -6.4, 0.12, 1.32, 2.6, -6.25, -3.35, -6.98, -5.82);
  addFallenPew(5.2, -8.6, Math.PI + 0.08, 1.24, 2.6, 3.8, 6.6, -9.2, -8.0);
  addFallenPew(-3.8, 8.9, 0.2, -1.3, 2.4, -5.15, -2.45, 8.3, 9.5);
  addFallenPew(3.5, 7.3, 0.5, 1.4, 1.7, 2.55, 4.45, 6.7, 7.95);
  // pojedyncze deski i połamane elementy
  for (const [px, pz, ry, len] of [
    [-1.9, 4.4, 0.6, 1.8],
    [2.3, 2.4, -0.4, 1.4],
    [-3.0, -3.6, 0.9, 1.6],
    [6.9, -6.2, 0.2, 1.5],
    [7.9, 3.0, 1.1, 1.3],
    [-7.4, -8.6, 0.3, 1.7],
  ] as const) {
    box(b, pal.woodDark, len, 0.06, 0.2, px, 0.03, pz, { ry });
    box(b, pal.woodMid, len * 0.5, 0.06, 0.16, px + 0.3, 0.09, pz + 0.25, { ry: ry + 0.5 });
  }
  // zwalona belka z dachu
  meshAt(b, b.boxGeo(0.3, 0.3, 5.6), pal.woodDark, 9.2, 2.9, 5.0, { rx: -0.62, ry: -0.1 });

  // ---------------- wiszące sieci i strzępy tkanin
  {
    const netMat = new THREE.MeshStandardMaterial({ map: netTexture(rnd), transparent: true, side: THREE.DoubleSide, roughness: 0.95, depthWrite: false, alphaTest: 0.06 });
    netMat.color.setHex(0x8f8c80);
    const nets: Array<[number, number, number, number, number, number]> = [
      [-6.6, 7.0, 2.2, 3.4, 3.8, 0.25],
      [6.4, 7.4, 0.4, 3.0, 3.4, -0.35],
      [0.2, 8.1, -5.0, 3.6, 3.6, 0.15],
      [-5.6, 8.3, -7.6, 2.8, 3.0, -0.2],
    ];
    const swayers: Array<{ obj: THREE.Object3D; phase: number; amp: number }> = [];
    for (const [nx, ny, nz, nw, nh, ry] of nets) {
      const m = planeMesh(b, netMat, nw, nh, nx, ny, nz, { ry, rx: -Math.PI / 2 });
      void m;
      // płaszczyzna pozioma? nie — sieć wisi pionowo; obróć do pionu
      m.rotation.set(0.08 * Math.sin(rnd() * 6), ry, 0);
      swayers.push({ obj: m, phase: rnd() * 6, amp: 0.05 });
    }
    const tatterTones = ['#6f7f8a', '#8a7f6a', '#56666f', '#9a8f78', '#7a6a58'];
    const tatters: Array<[number, number, number, number, number, number]> = [
      [-8.9, 4.6, 0.6, 0.75, 3.8, 0],
      [8.8, 5.4, 0.7, 0.65, 3.2, 0],
      [-2.6, 8.2, 0.55, 0.6, 2.6, 0],
      [2.9, 8.4, 0.6, 0.55, 3.0, 0],
      [-7.4, 9.6, 0.6, 0.62, 2.9, 0],
      [7.3, -0.8, 0.6, 0.58, 3.4, 0],
      [4.1, 9.4, 0.55, 0.6, 2.4, 0],
      [-4.6, -9.8, 0.6, 0.55, 2.8, 0],
      [0.9, -11.6, 0.62, 0.6, 2.4, 0],
    ];
    let ti = 0;
    for (const [tx, tz, top, ww, hh, _r] of tatters) {
      const tone = tatterTones[ti % tatterTones.length];
      const tmat = new THREE.MeshStandardMaterial({ map: tatterTexture(rnd, tone), transparent: true, side: THREE.DoubleSide, roughness: 0.95, depthWrite: false, alphaTest: 0.05 });
      const m = planeMesh(b, tmat, ww, hh, tx, top - hh / 2, tz, { ry: rnd() * 1.4 });
      swayers.push({ obj: m, phase: rnd() * 6, amp: 0.07 });
      ti++;
      void _r;
    }
    // wisząca lampka sanktuarium na łańcuchu
    const sz = -9.7;
    const chainMat = pal.ironDark;
    cyl(b, chainMat, 0.02, 0.02, H - 6.4, 0, 6.4, sz, { seg: 6 });
    cyl(b, pal.brassDark, 0.04, 0.2, 0.2, 0, 6.22, sz, { seg: 12 });
    sphere(b, glowMaterial(0xffb45c), 0.07, 0, 6.2, sz, 1, 1.2, 1);
    const santLight = pointLight(b, 0xffb45c, 10, 10, 0, 6.1, sz + 0.2, 2);
    swayers.push({ obj: b.group.children[b.group.children.length - 2], phase: 0.4, amp: 0.01 });
    b.updaters.push((t) => {
      for (const s of swayers) {
        s.obj.rotation.z = Math.sin(t * 0.62 + s.phase) * s.amp;
        s.obj.rotation.x = Math.cos(t * 0.47 + s.phase * 1.3) * s.amp * 0.6 + (s.amp > 0.03 ? 0.04 : 0);
      }
      santLight.intensity = 10 * (0.86 + 0.1 * Math.sin(t * 6.9) + 0.06 * Math.sin(t * 15.7));
    });
  }

  // ---------------- gruz, sól, głaz
  const debris: Array<[number, number, number, number, number]> = [
    [-9.6, 9.8, 0.6, 0.5, 0.8],
    [9.5, -11.0, 0.7, 0.45, 1.1],
    [-9.7, -4.6, 0.5, 0.4, 0.6],
    [9.6, 1.2, 0.55, 0.4, 0.9],
    [1.9, -9.4, 0.45, 0.35, 0.5],
    [-2.2, -9.6, 0.4, 0.3, 0.6],
    [7.8, 11.2, 0.55, 0.4, 0.7],
    [-7.6, 11.6, 0.5, 0.45, 0.8],
    [9.8, 8.6, 0.6, 0.5, 0.5],
    [-1.6, 11.9, 0.4, 0.3, 0.45],
    [2.4, 10.0, 0.35, 0.28, 0.5],
    [-9.4, 0.2, 0.5, 0.4, 0.6],
  ];
  for (const [dx, dz, dw, dh, dd] of debris) {
    box(b, pal.stoneDark, dw, dh, dd, dx, 0, dz, { ry: rnd() * 1.5, rx: (rnd() - 0.5) * 0.2 });
    sphere(b, pal.salt, dw * 0.4, dx + 0.2, dh * 0.25, dz - 0.15, 1.2, 0.4, 1.0, { seg: 8 });
  }
  // solne stalagmity
  for (const [sx, sz, sr, sh2] of [
    [-9.3, 4.5, 0.3, 1.0],
    [9.2, 10.2, 0.34, 1.2],
    [-9.2, -10.2, 0.26, 0.85],
    [9.3, -3.6, 0.22, 0.7],
    [-1.2, 12.6, 0.2, 0.55],
  ] as const) {
    cyl(b, pal.salt, 0.025, sr, sh2, sx, 0, sz, { seg: 9 });
    sphere(b, pal.salt, sr * 1.5, sx, 0.03, sz, 1.2, 0.3, 1.1, { seg: 8 });
  }
  // duże zaspy solne
  saltDrift(b, pal.salt, -hw + 0.8, -hd + 0.8, 0.8);
  saltDrift(b, pal.salt, hw - 0.8, -hd + 0.8, 0.85);
  saltDrift(b, pal.salt, -hw + 0.8, hd - 0.9, 0.7);
  saltDrift(b, pal.salt, hw - 0.8, hd - 0.9, 0.75);
  saltDrift(b, pal.salt, -hw + 1.0, 2.4, 0.6);
  saltDrift(b, pal.salt, hw - 1.0, -3.0, 0.65);
  saltDrift(b, pal.salt, -2.8, -10.4, 0.5);
  saltDrift(b, pal.salt, 2.6, -10.3, 0.5);

  // ---------------- tablica przy wejściu
  {
    const s = signTexture(['NAWA ZATOPIONEGO KOŚCIOŁA', 'parafia 1947 · pamięć imion'], { w: 768, h: 180, bg: '#2f3438', color: '#d8d2bc', border: '#8a7a58', borderWidth: 7 });
    paintSign(b, s, 3.4, 0.8, 0, 4.05, hd - 0.07, Math.PI);
  }

  // przygaszone światło w głębi nawy
  pointLight(b, 0x86a8d8, 8, 16, 0, 4.4, 4.2, 2);

  return {
    group: b.group,
    colliders: b.colliders,
    update: (t: number) => {
      for (const fn of b.updaters) fn(t);
    },
  };
}

/* -------------------------------------------------------------------------- */
/*  Pharmacy ("Apteka Pod Solą") — 18 x 15 x 5                                */
/* -------------------------------------------------------------------------- */

function buildPharmacy(def: InteriorDef): InteriorSceneHandle {
  const b = new Builder(9104);
  const pal = makePalette();
  const rnd = b.rnd;
  const w = def.width || 18;
  const d = def.depth || 15;
  const H = def.height || 5;
  const hw = w / 2;
  const hd = d / 2;

  const floorTex = checkerTexture(rnd, 6, 5);
  const floorMat = dressPainted(new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.78 }), 'salt', 0.8);
  const wallMat = dressPainted(new THREE.MeshStandardMaterial({ map: plasterTexture(rnd, '#c8baa0', 4, 2, 384, 384, true), roughness: 0.94 }), 'plasterDamp');
  const ceilMat = dressPainted(new THREE.MeshStandardMaterial({ map: woodPlanksTexture(rnd, 'mid', 8, false, 3, 3), roughness: 0.9 }), 'salt', 3);
  const wainscotMat = dressPainted(new THREE.MeshStandardMaterial({ map: woodPlanksTexture(rnd, 'dark', 12, true, 4, 1), roughness: 0.8 }), 'salt', 3);

  const sh = buildShell(b, def, {
    floorMat,
    wallMat,
    ceilMat,
    wainscotMat,
    wainscotH: 1.15,
    wallT: 0.4,
    doorW: 2.3,
    doorH: 2.6,
    beam: { mat: pal.woodDark, along: 'x', spacing: 3.4, w: 0.22, h: 0.24 },
  });
  buildExit(b, sh, {
    label: 'WYJŚCIE',
    frameMat: pal.woodDark,
    intensity: 18,
    glowColor: 0xffc878,
    labelBg: '#2e241b',
    labelFg: '#e8d8b6',
  });
  b.add(new THREE.HemisphereLight(0xd9c7a4, 0x2b2218, 0.72));

  // Materiały słojów, fiolek i ziół
  const amberGlass = new THREE.MeshStandardMaterial({ color: 0xb96a22, roughness: 0.16, metalness: 0.08, transparent: true, opacity: 0.72 });
  const greenGlass = new THREE.MeshStandardMaterial({ color: 0x3b6e52, roughness: 0.18, metalness: 0.06, transparent: true, opacity: 0.72 });
  const cobaltGlass = new THREE.MeshStandardMaterial({ color: 0x355c82, roughness: 0.16, metalness: 0.08, transparent: true, opacity: 0.72 });
  const clearGlass = pal.glass;
  const herbMat = new THREE.MeshStandardMaterial({ color: 0x5c6e3b, roughness: 0.92 });
  const herbDryMat = new THREE.MeshStandardMaterial({ color: 0x7c6238, roughness: 0.95 });
  const jarMats = [amberGlass, greenGlass, clearGlass, cobaltGlass, amberGlass];
  const labelMat = pal.paperOld;

  // Pomocnik: wysoki regał apteczny z szufladkami na dole i słojami na półkach
  const addApothecaryShelf = (cx: number, cz: number, len: number, ry: number, seed: number): void => {
    const g = new THREE.Group();
    g.position.set(cx, 0, cz);
    g.rotation.y = ry;
    b.add(g);
    const p = { parent: g };
    const r = makeRng(seed);
    const depth = 0.52;
    const height = 3.55;

    // plecy i boki
    box(b, pal.woodDark, len, height, 0.05, 0, 0, -depth / 2 + 0.025, p);
    for (const sx of [-1, 1] as const) {
      box(b, pal.woodDark, 0.08, height, depth, sx * (len / 2 - 0.04), 0, 0, p);
    }
    // cokół i gzyms
    box(b, pal.woodDark, len + 0.08, 0.14, depth + 0.06, 0, 0, 0.02, p);
    box(b, pal.woodDark, len + 0.18, 0.16, depth + 0.14, 0, height, 0.04, p);

    // dolna część: szufladki na zioła i proszki
    box(b, pal.wood, len - 0.14, 1.05, depth - 0.04, 0, 0.14, 0.01, p);
    const dCols = Math.max(3, Math.floor((len - 0.3) / 0.42));
    const dw = (len - 0.24) / dCols;
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < dCols; col++) {
        const dx = -len / 2 + 0.12 + dw * (col + 0.5);
        const dy = 0.2 + row * 0.32;
        box(b, pal.woodMid, dw - 0.04, 0.26, 0.03, dx, dy, depth / 2 + 0.005, p);
        // mosiężna etykieta i uchwyt
        box(b, pal.brass, Math.min(0.16, dw * 0.45), 0.06, 0.015, dx, dy + 0.13, depth / 2 + 0.022, p);
        box(b, pal.brassDark, 0.04, 0.03, 0.035, dx, dy + 0.06, depth / 2 + 0.026, p);
      }
    }

    // górne półki z rzędami szklanych słojów
    const shelfYs = [1.22, 1.72, 2.22, 2.72, 3.16];
    for (const sy of shelfYs) {
      box(b, pal.woodMid, len - 0.12, 0.05, depth - 0.06, 0, sy, 0.01, p);
      const count = Math.floor((len - 0.3) / 0.28);
      for (let i = 0; i < count; i++) {
        if (r() < 0.08) continue;
        const jx = -len / 2 + 0.24 + i * ((len - 0.48) / Math.max(1, count - 1)) + (r() - 0.5) * 0.03;
        const jz = 0.03 + (r() - 0.5) * 0.08;
        const jr = 0.055 + r() * 0.025;
        const jh = 0.16 + r() * 0.14;
        const jm = jarMats[Math.floor(r() * jarMats.length)];
        // zawartość słoja (kryształy soli lub suszone zioła)
        if (jm === clearGlass) {
          cyl(b, r() > 0.45 ? pal.salt : herbMat, jr * 0.78, jr * 0.8, jh * (0.45 + r() * 0.35), jx, sy + 0.05, jz, { seg: 8, parent: g });
        } else if (r() > 0.5) {
          cyl(b, herbDryMat, jr * 0.7, jr * 0.72, jh * 0.55, jx, sy + 0.05, jz, { seg: 8, parent: g });
        }
        cyl(b, jm, jr, jr, jh, jx, sy + 0.05, jz, { seg: 10, parent: g });
        // korek / pokrywka
        cyl(b, r() > 0.5 ? pal.woodDark : pal.brassDark, jr * 0.65, jr * 0.68, 0.045, jx, sy + 0.05 + jh, jz, { seg: 8, parent: g });
        // papierowa etykieta
        if (r() > 0.25) {
          box(b, labelMat, jr * 1.15, jh * 0.28, 0.01, jx, sy + 0.05 + jh * 0.36, jz + jr * 0.92, p);
        }
      }
    }
  };

  // Regały wzdłuż lewej, prawej i tylnej ściany
  addApothecaryShelf(-hw + 0.34, -2.5, 4.4, Math.PI / 2, 101);
  addApothecaryShelf(-hw + 0.34, 2.4, 3.8, Math.PI / 2, 102);
  b.collider(-hw, -hw + 0.72, -4.8, 4.4);

  addApothecaryShelf(hw - 0.34, -2.5, 4.4, -Math.PI / 2, 103);
  addApothecaryShelf(hw - 0.34, 2.4, 3.8, -Math.PI / 2, 104);
  b.collider(hw - 0.72, hw, -4.8, 4.4);

  addApothecaryShelf(-3.6, -hd + 0.34, 4.8, 0, 105);
  addApothecaryShelf(3.6, -hd + 0.34, 4.8, 0, 106);
  b.collider(-6.2, 6.2, -hd, -hd + 0.72);

  // Szyld apteki na tylnej ścianie
  const pharmSign = signTexture(['APTEKA „POD SOLĄ”', 'Mikstury · Zioła · Sole Lecznicze · zał. 1928'], {
    w: 768,
    h: 170,
    bg: '#2c2218',
    color: '#e6cf98',
    border: '#b8933f',
    borderWidth: 8,
  });
  box(b, pal.woodDark, 3.5, 0.86, 0.05, 0, 3.12, -hd + 0.74);
  paintSign(b, pharmSign, 3.4, 0.76, 0, 3.55, -hd + 0.77, 0);

  // Tabliczka apteczna przy wejściu
  const doorSign = signTexture(['RECEPTURA · CZYSTE SOLE'], {
    w: 512,
    h: 110,
    bg: '#d9c7a1',
    color: '#2d2115',
    border: '#5c4324',
    borderWidth: 6,
  });
  paintSign(b, doorSign, 2.2, 0.48, 0, 3.15, hd - 0.06, Math.PI);

  // Lada apteczna na środku (przejście po bokach i czyste dojście do (0, 6.7))
  {
    const cz = 0.7;
    const clen = 6.2;
    const cd = 0.92;
    const ch = 1.02;
    box(b, pal.woodDark, clen, ch, cd, 0, 0, cz);
    // płyciny frontowe
    for (const px of [-2.1, -0.7, 0.7, 2.1]) {
      box(b, pal.woodMid, 1.15, 0.72, 0.04, px, 0.16, cz + cd / 2 + 0.015);
      box(b, pal.brassDark, 0.98, 0.56, 0.015, px, 0.24, cz + cd / 2 + 0.032);
    }
    // blat
    box(b, pal.woodLight, clen + 0.18, 0.07, cd + 0.16, 0, ch, cz);
    b.collider(-clen / 2 - 0.12, clen / 2 + 0.12, cz - cd / 2 - 0.12, cz + cd / 2 + 0.12);

    // Mosiężna waga szalkowa na ladzie
    const sx = -0.9;
    const sz = cz + 0.04;
    const sy = ch + 0.07;
    box(b, pal.woodDark, 0.46, 0.06, 0.26, sx, sy, sz);
    cyl(b, pal.brass, 0.032, 0.048, 0.52, sx, sy + 0.06, sz, { seg: 10 });
    box(b, pal.brass, 0.58, 0.025, 0.025, sx, sy + 0.54, sz);
    for (const side of [-1, 1] as const) {
      cyl(b, pal.brassDark, 0.006, 0.006, 0.26, sx + side * 0.27, sy + 0.28, sz, { seg: 6 });
      cyl(b, pal.brass, 0.11, 0.09, 0.022, sx + side * 0.27, sy + 0.26, sz, { seg: 14 });
    }
    // mały kryształ soli na jednej szalce
    sphere(b, pal.salt, 0.04, sx + 0.27, sy + 0.3, sz, 1.1, 0.8, 0.9, { seg: 8 });

    // Moździerz z tłuczkiem
    const mx = 0.75;
    const mz = cz + 0.08;
    cyl(b, pal.ceramic, 0.14, 0.1, 0.17, mx, sy, mz, { seg: 14 });
    cyl(b, pal.ceramic, 0.11, 0.09, 0.03, mx, sy + 0.16, mz, { seg: 12 });
    cyl(b, pal.ceramic, 0.022, 0.03, 0.26, mx + 0.03, sy + 0.11, mz - 0.01, { seg: 8, rz: -0.45 });

    // Buteleczki i księga recept na ladzie
    box(b, pal.velvetDark, 0.36, 0.05, 0.26, 2.05, sy, cz + 0.02, { ry: 0.14 });
    box(b, pal.paperOld, 0.32, 0.042, 0.22, 2.05, sy + 0.05, cz + 0.02, { ry: 0.14 });
    for (const [bx, bz, bh, bm] of [
      [-2.1, 0.05, 0.22, amberGlass],
      [-1.92, -0.1, 0.18, greenGlass],
      [-1.78, 0.08, 0.25, clearGlass],
      [1.35, -0.12, 0.2, cobaltGlass],
      [1.52, 0.04, 0.16, amberGlass],
    ] as const) {
      cyl(b, bm, 0.045, 0.048, bh, bx, sy, cz + bz, { seg: 10 });
      cyl(b, pal.woodDark, 0.025, 0.028, 0.04, bx, sy + bh, cz + bz, { seg: 8 });
    }
  }

  // Zaplecze: biurko aptekarza z lampką i zielnikiem (lewy tył)
  {
    const dx = -3.9;
    const dz = -4.2;
    addTable(b, pal, dx, dz, 2.2, 1.05, 0.78, pal.woodMid, pal.woodDark, { thick: 0.07, collide: true });
    addChair(b, pal, dx, dz - 0.9, 0.12, pal.woodDark);
    const deskLight = addDeskLamp(b, pal, dx - 0.72, 0.85, dz - 0.2, 0.35, 11, 0xffc87e);
    void deskLight;
    // Otwarty zielnik
    box(b, pal.paperOld, 0.62, 0.035, 0.42, dx + 0.15, 0.85, dz + 0.05, { ry: -0.08 });
    box(b, herbMat, 0.16, 0.015, 0.24, dx + 0.02, 0.885, dz + 0.05, { ry: 0.25 });
    box(b, herbDryMat, 0.14, 0.015, 0.2, dx + 0.28, 0.885, dz + 0.04, { ry: -0.3 });
    // Szklany słój z solą
    cyl(b, pal.salt, 0.07, 0.072, 0.13, dx + 0.78, 0.85, dz - 0.18, { seg: 8 });
    cyl(b, clearGlass, 0.09, 0.09, 0.22, dx + 0.78, 0.85, dz - 0.18, { seg: 10 });
  }

  // Zaplecze: stół warsztatowy / recepturowy (prawy tył)
  {
    const wx = 3.8;
    const wz = -4.1;
    addTable(b, pal, wx, wz, 2.5, 1.0, 0.86, pal.woodLight, pal.woodDark, { thick: 0.08, collide: true });
    // Pęk suszonych ziół i drobne naczynia laboratoryjne
    cyl(b, amberGlass, 0.08, 0.08, 0.26, wx - 0.8, 0.94, wz - 0.15, { seg: 10 });
    cyl(b, greenGlass, 0.06, 0.1, 0.22, wx - 0.45, 0.94, wz + 0.08, { seg: 10 });
    cyl(b, clearGlass, 0.11, 0.12, 0.28, wx + 0.05, 0.94, wz - 0.1, { seg: 12 });
    cyl(b, pal.copper, 0.09, 0.09, 0.16, wx + 0.55, 0.94, wz + 0.12, { seg: 10 });
    // mała tacka z kryształami soli
    box(b, pal.steel, 0.46, 0.03, 0.32, wx + 0.85, 0.94, wz - 0.1);
    sphere(b, pal.salt, 0.07, wx + 0.78, 0.99, wz - 0.1, 1.1, 0.7, 0.9, { seg: 8 });
    sphere(b, pal.salt, 0.05, wx + 0.94, 0.98, wz - 0.06, 1.0, 0.8, 1.1, { seg: 8 });
  }

  // Wiszące lampy z ciepłym bursztynowym światłem
  const bulbs = [
    addHangingBulb(b, pal, -3.2, 2.2, H, 1.45, { color: 0xffc67c, intensity: 14, distance: 11 }),
    addHangingBulb(b, pal, 3.2, 2.2, H, 1.45, { color: 0xffc67c, intensity: 14, distance: 11 }),
    addHangingBulb(b, pal, 0, -2.1, H, 1.35, { color: 0xffbe6d, intensity: 16, distance: 12 }),
  ];
  b.updaters.push((t) => {
    bulbs.forEach((bl, i) => {
      bl.pivot.rotation.z = Math.sin(t * 0.7 + i * 1.9) * 0.018;
      bl.light.intensity = (i === 2 ? 16 : 14) * (0.94 + 0.06 * Math.sin(t * 5.2 + i * 2.1));
    });
  });

  // Okna na bocznych ścianach (przy frontowej części)
  addWindow(b, -hw + 0.05, 2.65, 5.1, 1.5, 1.9, Math.PI / 2, { frameMat: pal.woodDark, paneMat: pal.glassDark });
  addWindow(b, hw - 0.05, 2.65, 5.1, 1.5, 1.9, -Math.PI / 2, { frameMat: pal.woodDark, paneMat: pal.glassDark });

  // Zaspy soli w narożnikach i skrzynia przy ścianie
  saltDrift(b, pal.salt, -hw + 1.0, -hd + 1.0, 0.52);
  saltDrift(b, pal.salt, hw - 1.0, -hd + 1.0, 0.48);
  saltDrift(b, pal.salt, -hw + 0.9, hd - 0.9, 0.42);
  saltDrift(b, pal.salt, hw - 0.9, hd - 0.9, 0.44);

  return {
    group: b.group,
    colliders: b.colliders,
    update: (t: number) => {
      for (const fn of b.updaters) fn(t);
    },
  };
}

/* -------------------------------------------------------------------------- */
/*  Salt Mine ("Podziemna Komora Szybu Solnego") — 24 x 24 x 7                */
/* -------------------------------------------------------------------------- */

function buildSaltMine(def: InteriorDef): InteriorSceneHandle {
  const b = new Builder(9407);
  const pal = makePalette();
  const rnd = b.rnd;
  const w = def.width || 24;
  const d = def.depth || 24;
  const H = def.height || 7;
  const hw = w / 2;
  const hd = d / 2;

  const floorMat = dressPainted(new THREE.MeshStandardMaterial({
    map: stoneFloorTexture(rnd, ['#3e3c38', '#48453f', '#34322e', '#524e47', '#3a3834'], 6, 6, 6, 6, '#1a1917'),
    roughness: 0.95,
  }), 'salt', 4);
  const wallMat = dressPainted(new THREE.MeshStandardMaterial({
    map: concreteTexture(rnd, '#47433d', 6, 3),
    roughness: 0.98,
  }), 'salt');
  const ceilMat = dressPainted(new THREE.MeshStandardMaterial({
    map: concreteTexture(rnd, '#2c2925', 5, 5),
    roughness: 0.99,
  }), 'salt');
  const lab = INTERIOR_LABYRINTHS.szacht_solny;
  const sh = buildShell(b, def, {
    floorMat,
    wallMat,
    ceilMat,
    wallT: 0.6,
    doorW: 2.8,
    doorH: 3.1,
    northPortalW: lab?.portalWidth,
    northPortalH: 4.0,
  });
  buildExit(b, sh, {
    label: 'WYJŚCIE',
    frameMat: pal.woodDark,
    intensity: 20,
    glowColor: 0xffb860,
    labelBg: '#221c16',
    labelFg: '#e8d8b2',
  });
  b.add(new THREE.HemisphereLight(0x8899ab, 0x1d1812, 0.5));

  // Lśniący kryształ soli
  const saltCrystalMat = dress(new THREE.MeshStandardMaterial({
    color: 0xeaf0f2,
    emissive: 0x2f4654,
    emissiveIntensity: 0.35,
    roughness: 0.22,
    metalness: 0.08,
  }), 'salt');
  const saltBlockMat = dress(new THREE.MeshStandardMaterial({
    color: 0xd8dce0,
    emissive: 0x1c2a34,
    emissiveIntensity: 0.2,
    roughness: 0.35,
    metalness: 0.05,
  }), 'salt');

  // Solidne drewniane stemple i belki górnicze wzdłuż komory
  const beamZs = [7.6, 2.8, -2.0, -6.8];
  for (const z of beamZs) {
    for (const sx of [-1, 1] as const) {
      const px = sx * 7.6;
      // pionowy stempel + zastrzał
      box(b, pal.woodDark, 0.42, H - 0.35, 0.42, px, 0, z);
      box(b, pal.woodDark, 2.0, 0.34, 0.34, px - sx * 0.72, H - 1.55, z, { rz: -sx * 0.72 });
      // żelazna obejma
      box(b, pal.iron, 0.46, 0.14, 0.46, px, 1.4, z);
      b.colliderAt(px, z, 0.58, 0.58);
    }
    // górna belka stropowa poprzeczna
    box(b, pal.woodDark, 15.8, 0.46, 0.42, 0, H - 0.75, z);
    // boczne podłużnice stropowe
    box(b, pal.woodDark, 0.32, 0.32, 4.9, -7.6, H - 0.72, z + 2.4);
    box(b, pal.woodDark, 0.32, 0.32, 4.9, 7.6, H - 0.72, z + 2.4);
  }

  // Wielkie bloki i skupiska kryształów soli przy ścianach
  const crystalClusters: Array<[number, number, number]> = [
    [-10.4, 8.2, 1.25],
    [-10.5, 4.1, 1.65],
    [-10.2, -0.8, 1.35],
    [-10.4, -5.6, 1.85],
    [-9.8, -9.6, 1.5],
    [10.4, 7.9, 1.3],
    [10.5, 3.6, 1.55],
    [10.3, -1.2, 1.75],
    [10.4, -6.0, 1.45],
    [9.9, -9.8, 1.6],
  ];
  for (const [cx, cz, scale] of crystalClusters) {
    for (let i = 0; i < 4; i++) {
      const ox = (rnd() - 0.5) * 1.1;
      const oz = (rnd() - 0.5) * 1.3;
      const ch = (1.1 + rnd() * 2.1) * scale;
      const cr = (0.28 + rnd() * 0.34) * scale;
      const tiltX = (rnd() - 0.5) * 0.36;
      const tiltZ = (rnd() - 0.5) * 0.36;
      cyl(b, i % 2 === 0 ? saltCrystalMat : saltBlockMat, cr * 0.25, cr, ch, cx + ox, -0.1, cz + oz, {
        seg: 6,
        rx: tiltX,
        rz: tiltZ,
      });
    }
    b.colliderAt(cx, cz, 1.5 * scale, 1.5 * scale);
  }

  // Naciekowe stalaktyty soli zwisające ze stropu
  for (let i = 0; i < 24; i++) {
    const sx = (rnd() - 0.5) * (w - 4);
    const sz = (rnd() - 0.5) * (d - 4);
    const len = 0.7 + rnd() * 1.65;
    const rad = 0.12 + rnd() * 0.18;
    const m = cyl(b, saltCrystalMat, rad, 0.02, len, sx, H - len, sz, { seg: 6 });
    m.rotation.set(0, rnd() * Math.PI, 0);
  }

  // Wąskotorowe szyny i podkłady prowadzące z głębi szybu (zostawiają czyste przejście do wyjścia (0, 10.8))
  {
    const railX = -2.2;
    const railZStart = -7.2;
    const railZEnd = 6.2;
    const railLen = railZEnd - railZStart;
    const railCenterZ = (railZStart + railZEnd) / 2;
    const gauge = 0.88;
    // podkłady drewniane
    const ties = 16;
    for (let i = 0; i < ties; i++) {
      const tz = railZStart + 0.3 + (i * (railLen - 0.6)) / (ties - 1);
      box(b, pal.woodDark, 1.38, 0.08, 0.16, railX, 0, tz);
    }
    // szyny stalowe z lekką rdzą
    for (const side of [-1, 1] as const) {
      box(b, pal.rust, 0.09, 0.11, railLen, railX + side * (gauge / 2), 0.07, railCenterZ);
    }

    // Rdzewiejący wagonik urobkowy z bryłami soli
    const cartZ = -1.6;
    const cartG = new THREE.Group();
    cartG.position.set(railX, 0.18, cartZ);
    b.add(cartG);
    const cp = { parent: cartG };
    // podwozie i koła
    box(b, pal.iron, 1.05, 0.1, 1.95, 0, 0.22, 0, cp);
    for (const sx of [-1, 1] as const) {
      for (const sz of [-0.62, 0.62] as const) {
        cyl(b, pal.ironDark, 0.22, 0.22, 0.1, sx * 0.48, 0, sz, { seg: 14, rz: Math.PI / 2, parent: cartG });
      }
    }
    // skrzynia wagonika
    box(b, pal.rustDark, 1.18, 0.82, 1.88, 0, 0.32, 0, cp);
    box(b, pal.rust, 1.24, 0.08, 1.96, 0, 1.1, 0, cp);
    // ładunek: bryły surowej soli
    for (const [ox, oy, oz, rr] of [
      [-0.25, 1.12, -0.45, 0.28],
      [0.2, 1.16, -0.1, 0.34],
      [-0.18, 1.15, 0.42, 0.26],
      [0.24, 1.1, 0.48, 0.24],
    ] as const) {
      sphere(b, saltBlockMat, rr, ox, oy, oz, 1.2, 0.85, 1.05, { seg: 8, parent: cartG });
    }
    b.colliderAt(railX, cartZ, 1.45, 2.2);
  }

  // Skrzynie górnicze i kilof oparty o stempel po prawej stronie
  {
    box(b, pal.wood, 1.2, 0.72, 0.9, 5.1, 0, 2.9, { ry: 0.2 });
    box(b, pal.woodMid, 0.88, 0.56, 0.74, 5.8, 0, 1.7, { ry: -0.35 });
    box(b, pal.ironDark, 0.1, 0.1, 0.95, 5.1, 0.72, 2.9, { ry: 0.5 });
    b.colliderAt(5.4, 2.4, 1.9, 2.3);
  }

  // Solny ołtarzyk górników z 1947 r. wykuty obok wejścia do chodnika północnego
  const candleFlames: Array<{ mat: THREE.MeshBasicMaterial; flame: THREE.Mesh; seed: number }> = [];
  {
    const ax = 5.0;
    const az = -9.9;
    // kamienno-solny cokół
    box(b, pal.stoneDark, 3.6, 0.35, 2.4, ax, 0, az);
    box(b, saltBlockMat, 2.8, 1.05, 1.25, ax, 0.35, az - 0.1);
    b.collider(ax - 1.85, ax + 1.85, az - 1.25, az + 1.25);

    // tablica inskrypcyjna górników
    box(b, pal.stoneDark, 3.1, 1.9, 0.26, ax, 1.4, -hd + 0.55);
    const shrineTex = signTexture(
      ['ŚW. KINGA · 1947', '„Górnikom szybu solnego — pamięć nie tonie”'],
      { w: 768, h: 240, bg: '#2e3133', color: '#e6e2d4', border: '#a3894c', borderWidth: 8 },
    );
    paintSign(b, shrineTex, 2.9, 0.94, ax, 2.35, -hd + 0.7, 0);

    // mały solny krzyż na ołtarzyku
    box(b, saltCrystalMat, 0.14, 0.82, 0.14, ax, 1.4, az - 0.45);
    box(b, saltCrystalMat, 0.48, 0.14, 0.14, ax, 1.88, az - 0.45);

    // świece górnicze
    for (const [ox, oz, ch] of [
      [-1.0, 0.2, 0.28],
      [-0.72, 0.26, 0.18],
      [0.74, 0.24, 0.22],
      [1.04, 0.18, 0.3],
    ] as const) {
      const c = addCandle(b, pal, ax + ox, 1.4, az + oz, ch, 0.04);
      c.flame.userData.live = true;
      candleFlames.push({ mat: c.mat, flame: c.flame, seed: rnd() * 14 });
    }
    const shrineLight = pointLight(b, 0xffb35c, 16, 12, ax, 2.25, az + 0.7, 2);
    b.updaters.push((t) => {
      for (const f of candleFlames) {
        const k = 0.78 + 0.2 * Math.sin(t * 7.8 + f.seed) + 0.1 * Math.sin(t * 17.5 + f.seed * 1.4);
        f.flame.scale.y = 1.65 * (0.82 + 0.24 * k);
        f.mat.color.setRGB(1, 0.68 + 0.18 * k, 0.28 + 0.12 * k);
      }
      shrineLight.intensity = 16 * (0.88 + 0.1 * Math.sin(t * 6.5));
    });
  }

  // Wiszące ciepłe lampy górnicze
  const lamps = [
    addHangingBulb(b, pal, -4.4, 5.2, H, 1.85, { color: 0xffb866, intensity: 16, distance: 14 }),
    addHangingBulb(b, pal, 4.4, 5.2, H, 1.85, { color: 0xffb866, intensity: 16, distance: 14 }),
    addHangingBulb(b, pal, -4.4, -1.8, H, 1.75, { color: 0xffb25e, intensity: 18, distance: 15 }),
    addHangingBulb(b, pal, 4.4, -1.8, H, 1.75, { color: 0xffb25e, intensity: 18, distance: 15 }),
    addHangingBulb(b, pal, 0, -6.4, H, 1.75, { color: 0xffbc70, intensity: 18, distance: 15 }),
  ];
  for (const lp of lamps) lp.pivot.userData.live = true;
  b.updaters.push((t) => {
    lamps.forEach((lp, i) => {
      lp.pivot.rotation.z = Math.sin(t * 0.55 + i * 1.4) * 0.025;
      lp.light.intensity = (i >= 2 ? 18 : 16) * (0.9 + 0.1 * Math.sin(t * 4.8 + i * 1.7));
    });
  });

  // Subtelna chłodna poświata na kryształach soli
  pointLight(b, 0x7cb0c9, 10, 14, -9.2, 2.4, -2.0, 2);
  pointLight(b, 0x7cb0c9, 10, 14, 9.2, 2.4, 2.0, 2);

  // Zaspy soli przy ścianach i w narożnikach
  saltDrift(b, pal.salt, -hw + 1.4, -hd + 1.4, 1.0);
  saltDrift(b, pal.salt, hw - 1.4, -hd + 1.4, 1.0);
  saltDrift(b, pal.salt, -hw + 1.4, hd - 1.4, 0.9);
  saltDrift(b, pal.salt, hw - 1.4, hd - 1.4, 0.9);

  if (lab) appendTunnelLabyrinth(b, pal, lab);
  mergeStatic(b);

  return {
    group: b.group,
    colliders: b.colliders,
    bounds: lab?.bounds,
    update: (t: number) => {
      for (const fn of b.updaters) fn(t);
    },
  };
}

/* -------------------------------------------------------------------------- */
/*  11. MAIL WAGON — Wagon pocztowy Pociągu nr 47 (1947)                       */
/* -------------------------------------------------------------------------- */

const WAGON_NAMES = [
  'A. Wrona', 'J. Solak', 'M. Kłos', 'Z. Brzeska', 'S. Halny', 'H. Wójcik', 'T. Lipa', 'E. Mróz',
  'W. Zawada', 'K. Rybak', 'I. Sowa', 'F. Gajda', 'L. Bielik', 'R. Topola', 'B. Czajka', 'O. Wilk',
];
const WAGON_PLACES = ['PRZYPŁAW', 'NOWY BRZEG', 'SOLNIK', 'OSADA', 'BRZEZINA', 'STACJA WSCH.', 'WYROBISKA', 'KAPLICZKI'];

/** Atlas 4×4 pożółkłych kopert: imię, ulica, znaczek, stempel 14 XI 1947, czasem lakowa pieczęć. */
function envelopeAtlas(rnd: Rng): THREE.CanvasTexture {
  const tex = canvasTexture(1024, 1024, (ctx) => {
    for (let i = 0; i < 16; i++) {
      ctx.save();
      ctx.translate((i % 4) * 256, Math.floor(i / 4) * 256);
      ctx.beginPath();
      ctx.rect(0, 0, 256, 256);
      ctx.clip();
      const tone = 196 + rnd() * 34;
      ctx.fillStyle = `rgb(${tone},${tone * 0.89},${tone * 0.67})`;
      ctx.fillRect(0, 0, 256, 256);
      for (let k = 0; k < 9; k++) {
        ctx.fillStyle = `rgba(112,74,30,${0.03 + rnd() * 0.08})`;
        ctx.beginPath();
        ctx.ellipse(rnd() * 256, rnd() * 256, 14 + rnd() * 60, 10 + rnd() * 40, rnd() * 3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = 'rgba(84,56,24,0.55)';
      ctx.lineWidth = 5;
      ctx.strokeRect(2, 2, 252, 252);
      if (i % 4 === 3) {
        // odwrót koperty: klapka i pieczęć z laku
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(4, 4);
        ctx.lineTo(128, 150);
        ctx.lineTo(252, 4);
        ctx.stroke();
        ctx.fillStyle = '#7d1c16';
        ctx.beginPath();
        ctx.ellipse(128, 146, 30, 40, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#a63a2c';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.ellipse(128, 146, 18, 25, 0, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.fillStyle = '#2b2a3c';
        ctx.textAlign = 'left';
        ctx.font = 'italic 700 40px Georgia, serif';
        ctx.fillText(WAGON_NAMES[i], 22, 150, 214);
        ctx.font = 'italic 27px Georgia, serif';
        ctx.fillText(`ul. Rzeczna ${3 + Math.floor(rnd() * 40)}`, 30, 190, 200);
        ctx.fillText(WAGON_PLACES[i % 8].toLowerCase().replace(/^./, (c) => c.toUpperCase()), 30, 226, 200);
        ctx.fillStyle = ['#8c3b2c', '#3e5f73', '#5b7046'][i % 3];
        ctx.fillRect(190, 18, 48, 68);
        ctx.fillStyle = 'rgba(240,228,196,0.85)';
        ctx.fillRect(198, 28, 32, 40);
        ctx.strokeStyle = 'rgba(28,24,30,0.7)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(160, 56, 34, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = 'rgba(28,24,30,0.75)';
        ctx.textAlign = 'center';
        ctx.font = '700 15px Georgia, serif';
        ctx.fillText('14 XI', 160, 54);
        ctx.fillText('1947', 160, 71);
      }
      ctx.restore();
    }
  });
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/** Widok z okna: obmurowany tunel, kable, solne zacieki i daleka czerwona lampa sygnału. */
function tunnelViewTexture(rnd: Rng): THREE.CanvasTexture {
  return canvasTexture(512, 320, (ctx, w, h) => {
    ctx.fillStyle = '#0b0d0f';
    ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < 16; y++) {
      for (let x = -1; x < 13; x++) {
        const near = 1 - Math.abs(y / 15 - 0.45) * 1.5;
        const v = Math.max(4, (15 + rnd() * 15) * near);
        ctx.fillStyle = `rgb(${v * 1.05},${v},${v * 0.92})`;
        ctx.fillRect(x * 42 + (y % 2) * 21 + 2, y * 20 + 2, 38, 16);
      }
    }
    for (let i = 0; i < 16; i++) {
      const x = rnd() * w;
      const len = 50 + rnd() * 190;
      const g = ctx.createLinearGradient(0, 0, 0, len);
      g.addColorStop(0, `rgba(196,206,206,${0.1 + rnd() * 0.2})`);
      g.addColorStop(1, 'rgba(196,206,206,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x, 0, 3 + rnd() * 12, len);
    }
    for (let i = 0; i < 3; i++) {
      ctx.strokeStyle = '#050607';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(0, 96 + i * 15);
      ctx.quadraticCurveTo(w / 2, 122 + i * 17, w, 94 + i * 15);
      ctx.stroke();
    }
    const lamp = ctx.createRadialGradient(404, 172, 2, 404, 172, 96);
    lamp.addColorStop(0, 'rgba(255,96,58,0.95)');
    lamp.addColorStop(0.1, 'rgba(214,44,26,0.6)');
    lamp.addColorStop(1, 'rgba(120,14,10,0)');
    ctx.fillStyle = lamp;
    ctx.fillRect(300, 70, 210, 210);
    const dark = ctx.createLinearGradient(0, h * 0.55, 0, h);
    dark.addColorStop(0, 'rgba(0,0,0,0)');
    dark.addColorStop(1, 'rgba(0,0,0,0.9)');
    ctx.fillStyle = dark;
    ctx.fillRect(0, 0, w, h);
  });
}

function buildMailWagon(def: InteriorDef): InteriorSceneHandle {
  const b = new Builder(4747);
  const pal = makePalette();
  const rnd = b.rnd;

  const olive = dress(new THREE.MeshStandardMaterial({ color: 0x5b6040, roughness: 0.62, metalness: 0.1 }), 'metal');
  const oliveDark = dress(new THREE.MeshStandardMaterial({ color: 0x343a28, roughness: 0.6, metalness: 0.15 }), 'metal');
  const roofMat = dress(new THREE.MeshStandardMaterial({ color: 0xa89d7c, roughness: 0.85, side: THREE.BackSide }), 'metal', 1.6);
  const canvasMat = dress(new THREE.MeshStandardMaterial({ color: 0x8d8158, roughness: 0.96 }), 'cloth', 1.6);
  const canvasOld = dress(new THREE.MeshStandardMaterial({ color: 0x6e6748, roughness: 0.97 }), 'cloth', 1.6);
  const navy = dress(new THREE.MeshStandardMaterial({ color: 0x24365a, roughness: 0.4, metalness: 0.2 }), 'metal', 0.6);
  const redPaint = dress(new THREE.MeshStandardMaterial({ color: 0x96271d, roughness: 0.5, metalness: 0.25 }), 'metal');
  const waxMat = new THREE.MeshStandardMaterial({ color: 0x8a1f17, roughness: 0.35 });
  const floorMat = dressPainted(new THREE.MeshStandardMaterial({ map: woodPlanksTexture(rnd, 'mid', 8, false, 5, 2.2), roughness: 0.86 }), 'salt', 3.2);
  const wainsMat = dressPainted(new THREE.MeshStandardMaterial({ map: woodPlanksTexture(rnd, 'warm', 6, true, 9, 1), roughness: 0.72 }), 'salt', 3);

  // kamera gry sięga def.height − 0,35 także tuż przy ścianie, więc okap musi leżeć nad nią
  const eave = 4.2;
  const sh = buildShell(b, { ...def, height: eave + 0.86 }, { floorMat, wallMat: olive, ceilMat: oliveDark, wallT: 0.22, doorW: 2.2, doorH: 2.5, wainscotMat: wainsMat, wainscotH: 1.15 });
  const { hw, hd, H } = sh;
  buildExit(b, sh, { label: 'WYJŚCIE — TUNEL', frameMat: pal.ironDark, glowColor: 0x26323b, lightColor: 0xa9c0cf, intensity: 9, labelBg: '#1d2a44', labelFg: '#f0ead8', labelW: 1.9 });
  b.add(new THREE.HemisphereLight(0xb6b39a, 0x2c2417, 0.42));

  // ---------------- pudło wagonu: beczkowy dach, stalowe wręgi, nity
  const rise = H - 0.06 - eave;
  const R = (hd * hd + rise * rise) / (2 * rise);
  const half = Math.asin(hd / R);
  const roofY = eave + rise - R;
  {
    const roof = new THREE.Mesh(new THREE.CylinderGeometry(R, R, hw * 2, 36, 1, true, Math.PI / 2 - half, half * 2), roofMat);
    roof.rotation.z = Math.PI / 2;
    roof.position.y = roofY;
    b.add(roof);
    const ribGeo = new THREE.TorusGeometry(R - 0.03, 0.05, 6, 30, half * 2).rotateZ(Math.PI / 2 - half);
    const rivets: THREE.Matrix4[] = [];
    for (let i = 0; i <= 10; i++) {
      const x = -hw + 0.1 + (i * (hw * 2 - 0.2)) / 10;
      meshAt(b, ribGeo, oliveDark, x, roofY, 0, { ry: Math.PI / 2 });
      for (const side of [-1, 1]) {
        if (side === 1 && Math.abs(x) < 1.35) continue;
        box(b, oliveDark, 0.11, eave - 1.1, 0.1, x, 1.13, side * (hd - 0.05));
        for (let k = 0; k < 11; k++) rivets.push(new THREE.Matrix4().makeTranslation(x, 1.3 + k * 0.25, side * (hd - 0.105)));
      }
    }
    const rivetIM = new THREE.InstancedMesh(b.sphereGeo(0.017, 6), oliveDark, rivets.length);
    rivets.forEach((m, i) => rivetIM.setMatrixAt(i, m));
    b.add(rivetIM);
    for (const side of [-1, 1]) {
      box(b, pal.woodDark, hw * 2, 0.14, 0.12, 0, eave - 0.08, side * (hd - 0.06));
      // siatkowa półka bagażowa pod dachem
      if (side === 1) {
        for (const [x0, x1] of [[-11.6, -1.7], [1.7, 11.6]] as const) {
          cyl(b, pal.brassDark, 0.018, 0.018, x1 - x0, (x0 + x1) / 2, 2.72 - (x1 - x0) / 2, hd - 0.5, { seg: 8, rz: Math.PI / 2 });
          for (let x = x0 + 0.3; x < x1; x += 1.55) box(b, pal.brassDark, 0.025, 0.025, 0.5, x, 2.7, hd - 0.27);
        }
      }
    }
    box(b, oliveDark, hw * 2, 0.07, 0.34, 0, H - 0.16, 0);
  }

  // ---------------- listy: jeden zestaw kopert na całe wnętrze
  const envPos: number[] = [];
  const envNor: number[] = [];
  const envUv: number[] = [];
  const envIdx: number[] = [];
  const v = new THREE.Vector3();
  const e = new THREE.Euler();
  /** Koperta 23×16 cm; rx = −90° leży adresem do góry. */
  const letter = (x: number, y: number, z: number, rx: number, ry: number, rz: number, k = 1): void => {
    const base = envPos.length / 3;
    const cell = Math.floor(rnd() * 16);
    const cu = (cell % 4) / 4;
    const cv = 1 - Math.floor(cell / 4) / 4;
    e.set(rx, ry, rz, 'YXZ');
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      v.set(sx * 0.115 * k, sy * 0.08 * k, 0).applyEuler(e);
      envPos.push(x + v.x, y + v.y, z + v.z);
      v.set(0, 0, 1).applyEuler(e);
      envNor.push(v.x, v.y, v.z);
      envUv.push(cu + (sx > 0 ? 0.249 : 0.001), cv - (sy > 0 ? 0.001 : 0.249));
    }
    envIdx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  const spill = (x: number, z: number, y: number, w: number, d: number, count: number): void => {
    for (let i = 0; i < count; i++) {
      letter(x + (rnd() - 0.5) * w, y + 0.004 + i * 0.0012, z + (rnd() - 0.5) * d, -Math.PI / 2, 0, (rnd() - 0.5) * 2.6);
    }
  };

  // ---------------- regały sortownicze wzdłuż ściany −z
  const bundles: Array<{ m: THREE.Matrix4; c: THREE.Color }> = [];
  const paperTones = [0xdccb9c, 0xcdb987, 0xe6d9b4, 0xbca672, 0xd6c08c];
  const euler = new THREE.Euler();
  const quat = new THREE.Quaternion();
  const labelTex = canvasTexture(1024, 512, (ctx, w, h) => {
    ctx.fillStyle = '#e9e0c6';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#1b2440';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let row = 0; row < 8; row++) {
      for (let c = 0; c < 8; c++) {
        const text = row % 2 ? WAGON_NAMES[(row * 5 + c) % 16] : WAGON_PLACES[(row * 3 + c) % 8];
        ctx.font = `700 ${row % 2 ? 30 : 23}px Georgia, serif`;
        ctx.fillText(text, c * 128 + 64, row * 64 + 34, 112);
        ctx.fillRect(c * 128, row * 64, 3, 64);
      }
    }
  });
  const labelMat = new THREE.MeshStandardMaterial({ map: labelTex, roughness: 0.4 });
  const rack = (x0: number, cols: number): void => {
    const cw = 0.44;
    const w = cols * cw;
    const x1 = x0 + w;
    const cx = (x0 + x1) / 2;
    const zBack = -hd + 0.06;
    const depth = 0.44;
    const y0 = 1.12;
    const rh = 0.335;
    const rows = 6;
    box(b, pal.woodDark, w, rows * rh, 0.03, cx, y0, zBack + 0.02);
    for (let r = 0; r <= rows; r++) box(b, pal.wood, w + 0.04, 0.026, depth, cx, y0 + r * rh, zBack + depth / 2);
    for (let c = 0; c <= cols; c++) box(b, pal.wood, 0.024, rows * rh, depth, x0 + c * cw, y0, zBack + depth / 2);
    box(b, pal.woodDark, w + 0.12, 0.09, depth + 0.1, cx, y0 + rows * rh + 0.02, zBack + depth / 2 + 0.03);
    // pochyły blat sortowniczy z szafkami pod spodem
    box(b, pal.woodMid, w + 0.08, 0.05, 0.66, cx, 0.98, zBack + 0.74, { rx: 0.06 });
    box(b, pal.woodDark, w, 0.98, 0.62, cx, 0, zBack + 0.33);
    box(b, pal.woodDark, w + 0.08, 0.05, 0.04, cx, 0.98, zBack + 1.08);
    const doors = Math.round(w / 0.88);
    for (let i = 0; i < doors; i++) {
      const dx = x0 + ((i + 0.5) * w) / doors;
      box(b, pal.woodMid, w / doors - 0.08, 0.78, 0.03, dx, 0.12, zBack + 0.65);
      cyl(b, pal.brass, 0.02, 0.02, 0.04, dx + w / doors / 2 - 0.12, 0.5, zBack + 0.68, { seg: 8, rx: Math.PI / 2 });
    }
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const sx = x0 + c * cw;
        const sy = y0 + r * rh + 0.026;
        // mosiężna ramka z nazwiskiem albo miejscowością
        const strip = new THREE.PlaneGeometry(cw * 0.7, 0.062);
        const uvs = strip.attributes.uv;
        const lc = Math.floor(rnd() * 8);
        const lr = Math.floor(rnd() * 8);
        for (let i = 0; i < 4; i++) uvs.setXY(i, (lc + 0.03 + uvs.getX(i) * 0.94) / 8, 1 - (lr + 1 - uvs.getY(i) * 0.94 - 0.03) / 8);
        meshAt(b, strip, labelMat, sx + cw / 2, sy + 0.004, zBack + depth + 0.006);
        if (rnd() < 0.1) continue;
        // pęk listów postawionych na sztorc
        const fill = 0.35 + rnd() * 0.6;
        let px = sx + 0.03;
        const end = sx + 0.03 + (cw - 0.07) * fill;
        while (px < end) {
          const t = 0.006 + rnd() * 0.016;
          const hgt = 0.17 + rnd() * 0.09;
          const lean = px > end - 0.06 ? 0.2 : rnd() * 0.06;
          bundles.push({
            m: new THREE.Matrix4().compose(
              new THREE.Vector3(px + t / 2 + lean * 0.1, sy + hgt / 2, zBack + depth - 0.17 - rnd() * 0.06),
              quat.setFromEuler(euler.set(0, 0, lean)).clone(),
              new THREE.Vector3(t, hgt, 0.24),
            ),
            c: new THREE.Color(paperTones[Math.floor(rnd() * 5)]).multiplyScalar(0.72 + rnd() * 0.35),
          });
          px += t + 0.004 + rnd() * 0.012;
        }
        if (rnd() < 0.45) letter(sx + cw * (0.35 + rnd() * 0.3), sy + 0.085, zBack + depth - 0.02 - rnd() * 0.05, -0.16, (rnd() - 0.5) * 0.5, (rnd() - 0.5) * 0.2);
      }
    }
    spill(cx, zBack + 0.78, 1.02, w - 0.4, 0.34, cols * 3);
    b.collider(x0 - 0.06, x1 + 0.06, -hd, zBack + 1.1);
  };
  rack(-11.55, 9);
  rack(-5.6, 8);
  rack(2.0, 7);

  // ---------------- półka na worki i emaliowana tablica „PRZYPŁAW — PÓŁNOC”
  const sack = (x: number, z: number, k: number, ry: number, o: { mat?: THREE.Material; lie?: boolean; y?: number } = {}): void => {
    const g = new THREE.Group();
    g.position.set(x, o.y ?? 0, z);
    g.rotation.y = ry;
    if (o.lie) {
      g.rotation.z = Math.PI / 2 - 0.12;
      g.position.y += 0.27 * k;
    }
    g.scale.setScalar(k);
    b.add(g);
    const prof: Array<[number, number]> = [[0, 0], [0.25, 0], [0.33, 0.08], [0.36, 0.28], [0.33, 0.55], [0.24, 0.78], [0.1, 0.9], [0.07, 0.95], [0.13, 1.06], [0.15, 1.1]];
    const geo = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 18);
    const p = geo.attributes.position;
    const seed = rnd() * 6;
    for (let i = 0; i < p.count; i++) {
      const a = Math.atan2(p.getZ(i), p.getX(i));
      const y = p.getY(i);
      const fold = 1 + 0.07 * Math.sin(a * 3 + seed + y * 4) + 0.045 * Math.sin(a * 7 + seed * 2) * Math.min(1, y * 1.6);
      p.setXYZ(i, p.getX(i) * fold, y, p.getZ(i) * fold);
    }
    geo.computeVertexNormals();
    meshAt(b, geo, o.mat ?? canvasMat, 0, 0, 0, { parent: g });
    cyl(b, pal.straw, 0.085, 0.085, 0.045, 0, 0.9, 0, { seg: 10, parent: g });
    cyl(b, waxMat, 0.045, 0.045, 0.02, 0.08, 0.88, 0.05, { seg: 12, rx: Math.PI / 2 - 0.3, ry: 0.4, parent: g });
  };
  const sackLabel = signTexture(['POCZTA', { text: 'PRZYPŁAW-PÓŁNOC', size: 34 }, { text: '47', size: 64 }], { w: 384, h: 256, bg: 'rgba(0,0,0,0)', color: '#2a2417', noise: false });
  {
    // nisza x ∈ [−2, 2] między regałami: drewniana półka na worki, nad nią tablica
    box(b, pal.woodDark, 3.7, 0.1, 0.92, 0, 0.42, -hd + 0.52);
    box(b, pal.woodDark, 3.7, 0.08, 0.8, 0, 1.5, -hd + 0.46);
    for (const x of [-1.82, 0, 1.82]) box(b, pal.woodDark, 0.1, 1.55, 0.8, x, 0, -hd + 0.46);
    for (const [x, k] of [[-1.35, 0.82], [-0.62, 0.9], [0.55, 0.86], [1.25, 0.92]] as const) sack(x, -hd + 0.55, k, rnd() * 6, { y: 0.52, mat: rnd() < 0.5 ? canvasOld : canvasMat });
    b.collider(-1.95, 1.95, -hd, -hd + 1.0);
    const plate = signTexture([{ text: 'PRZYPŁAW — PÓŁNOC', color: '#f4f1e4' }], { w: 1024, h: 256, bg: '#1d2f57', border: '#f4f1e4', borderWidth: 10, font: 'Arial, sans-serif', noise: false });
    box(b, navy, 3.0, 0.76, 0.03, 0, 1.96, -hd + 0.12, { rx: 0.05 });
    const signMat = dressPainted(new THREE.MeshStandardMaterial({ map: plate, roughness: 0.32, metalness: 0.1 }), 'metal');
    planeMesh(b, signMat, 2.92, 0.69, 0, 2.335, -hd + 0.139, { rx: 0.05 });
    const chalk = signTexture([{ text: 'Odjazd 03:08', italic: true, weight: '400' }], { w: 512, h: 128, bg: 'rgba(0,0,0,0)', color: 'rgba(246,246,240,0.96)', font: '"Comic Sans MS", "Segoe Print", cursive', noise: false });
    const chalkMat = new THREE.MeshStandardMaterial({ map: chalk, transparent: true, roughness: 1, depthWrite: false });
    planeMesh(b, chalkMat, 1.7, 0.4, 0.62, 1.8, -hd + 0.13, { rz: 0.05 });
    // emaliowana lampka nad tablicą
    cyl(b, pal.enamelWhite, 0.05, 0.16, 0.12, 0, 2.86, -hd + 0.32, { seg: 14, open: true, rx: 0.4 });
    box(b, pal.brassDark, 0.03, 0.03, 0.3, 0, 2.98, -hd + 0.16);
    const l = pointLight(b, 0xffd9a0, 5, 4.2, 0, 2.72, -hd + 0.62);
    b.updaters.push((t) => {
      l.intensity = 5 * (Math.sin(t * 1.9) + Math.sin(t * 7.3) > 1.86 ? 0.35 : 1);
    });
  }

  // ---------------- worek pocztowy nr 47 (−7.5, −1.6) i sterta worków
  sack(-7.5, -1.95, 1.12, 0.3);
  meshAt(b, b.planeGeo(0.52, 0.35), new THREE.MeshStandardMaterial({ map: sackLabel, transparent: true, roughness: 1, depthWrite: false }), -7.5, 0.5, -1.51);
  sack(-8.35, -2.2, 0.95, 2.1, { mat: canvasOld });
  sack(-6.75, -2.3, 0.88, 4.4);
  spill(-7.4, -1.35, 0, 1.7, 0.7, 14);
  b.colliderAt(-7.55, -2.1, 2.2, 0.72);

  sack(-10.9, 2.75, 1.05, 0.7, { mat: canvasOld });
  sack(-10.1, 3.1, 1.12, 1.9);
  sack(-9.35, 2.95, 0.98, 3.1, { mat: canvasOld });
  sack(-10.55, 1.95, 0.9, 0.2, { lie: true });
  sack(-10.0, 2.95, 0.85, 5, { lie: true, y: 0.92, mat: canvasOld });
  b.collider(-hw, -8.95, 1.55, hd);

  // ---------------- stół sortowniczy na środku: waga, sznurek, sterty listów
  {
    const tx = -4.6;
    const tz = 1.75;
    addTable(b, pal, tx, tz, 3.4, 1.05, 0.88, pal.woodMid, pal.woodDark, { thick: 0.06, leg: 0.1 });
    box(b, pal.woodDark, 3.3, 0.03, 0.95, tx, 0.24, tz);
    for (let i = 0; i < 9; i++) {
      const lx = tx - 1.45 + (i % 5) * 0.3 + rnd() * 0.05;
      const lz = tz - 0.26 + Math.floor(i / 5) * 0.4;
      const hgt = 0.05 + rnd() * 0.12;
      box(b, i % 2 ? pal.paperOld : pal.paper, 0.23, hgt, 0.16, lx, 0.94, lz, { ry: (rnd() - 0.5) * 0.4 });
      box(b, pal.straw, 0.012, hgt + 0.006, 0.166, lx, 0.94, lz, { ry: 0 });
      letter(lx, 0.945 + hgt, lz, -Math.PI / 2, 0, (rnd() - 0.5) * 0.4);
    }
    spill(tx + 0.2, tz + 0.1, 0.945, 2.6, 0.75, 26);
    spill(tx, tz - 0.9, 0, 3.6, 0.7, 16);
    // waga listowa
    const wx = tx + 1.2;
    box(b, pal.ironDark, 0.34, 0.05, 0.22, wx, 0.94, tz - 0.12);
    cyl(b, pal.brass, 0.018, 0.026, 0.3, wx, 0.99, tz - 0.12, { seg: 10 });
    box(b, pal.brass, 0.46, 0.02, 0.025, wx, 1.27, tz - 0.12, { rz: 0.13 });
    for (const [s, y] of [[-1, 1.13], [1, 1.19]] as const) {
      cyl(b, pal.brass, 0.1, 0.07, 0.022, wx + s * 0.21, y - 0.03, tz - 0.12, { seg: 16 });
      cyl(b, pal.brassDark, 0.004, 0.004, 0.12, wx + s * 0.21, y, tz - 0.12, { seg: 4 });
    }
    cyl(b, pal.straw, 0.075, 0.075, 0.14, wx, 0.94, tz + 0.28, { seg: 14 });
    // taboret listonosza
    cyl(b, pal.woodMid, 0.2, 0.2, 0.05, tx - 0.4, 0.56, tz + 1.05, { seg: 16 });
    for (let i = 0; i < 3; i++) cyl(b, pal.woodDark, 0.022, 0.028, 0.57, tx - 0.4 + Math.cos(i * 2.1) * 0.14, 0, tz + 1.05 + Math.sin(i * 2.1) * 0.14, { seg: 6 });
    b.colliderAt(tx - 0.4, tz + 1.05, 0.44, 0.44);
  }

  // ---------------- okna na ciemny tunel (ściana +z)
  {
    const view = tunnelViewTexture(rnd);
    const paneMat = new THREE.MeshBasicMaterial({ map: view });
    const glass = new THREE.MeshStandardMaterial({ color: 0x8fa3a8, roughness: 0.08, metalness: 0.3, transparent: true, opacity: 0.13, depthWrite: false });
    for (const [x, w] of [[-8.33, 1.6], [-5.95, 1.6], [-3.57, 1.6], [5.95, 1.6], [8.33, 1.6]] as const) {
      addWindow(b, x, 1.95, hd - 0.01, w, 1.05, Math.PI, { frameMat: pal.brassDark, paneMat, bars: x > 0 });
      planeMesh(b, glass, w, 1.05, x, 1.95, hd - 0.05, { ry: Math.PI });
      box(b, pal.woodDark, w + 0.4, 0.05, 0.2, x, 1.27, hd - 0.1);
      // skórzany pas do opuszczania szyby
      box(b, pal.woodDark, 0.06, 0.42, 0.015, x, 0.9, hd - 0.12);
    }
    // co kilkanaście sekund czerwone światło sygnału przesuwa się za szybą
    const sig = pointLight(b, 0xff4a2a, 0, 5, -5.95, 1.9, hd - 0.35);
    b.updaters.push((t) => {
      const k = Math.max(0, Math.sin(t * 0.42));
      sig.intensity = 2.6 * k * k;
      paneMat.color.setScalar(0.75 + 0.5 * k * k);
    });
  }

  // ---------------- żeliwna „koza” z rurą
  {
    const sx = 3.6;
    const sz = 3.05;
    box(b, pal.rustDark, 1.15, 0.03, 1.15, sx, 0, sz);
    for (const a of [0.8, 2.3, 3.9, 5.5]) box(b, pal.ironDark, 0.06, 0.2, 0.06, sx + Math.cos(a) * 0.24, 0.03, sz + Math.sin(a) * 0.24);
    cyl(b, pal.iron, 0.34, 0.3, 0.14, sx, 0.2, sz, { seg: 20 });
    cyl(b, pal.iron, 0.3, 0.34, 0.62, sx, 0.34, sz, { seg: 20 });
    for (const y of [0.34, 0.62, 0.94]) cyl(b, pal.ironDark, 0.355, 0.355, 0.035, sx, y, sz, { seg: 20 });
    cyl(b, pal.ironDark, 0.37, 0.37, 0.04, sx, 0.98, sz, { seg: 20 });
    cyl(b, pal.iron, 0.09, 0.09, 0.02, sx, 1.02, sz, { seg: 14 });
    cyl(b, pal.ironDark, 0.075, 0.075, 3.5, sx, 1.0, sz + 0.2, { seg: 12 });
    for (const y of [1.7, 2.5, 3.3]) cyl(b, pal.rust, 0.086, 0.086, 0.05, sx, y, sz + 0.2, { seg: 12 });
    // drzwiczki z żarem w szczelinach
    box(b, pal.ironDark, 0.3, 0.3, 0.04, sx, 0.42, sz - 0.335);
    const ember = glowMaterial(0xff7a2a);
    for (let i = 0; i < 4; i++) box(b, ember, 0.2, 0.018, 0.02, sx, 0.47 + i * 0.055, sz - 0.352);
    cyl(b, pal.brass, 0.014, 0.014, 0.12, sx + 0.12, 0.5, sz - 0.38, { seg: 6 });
    const fire = pointLight(b, 0xff7d33, 7, 5.5, sx, 0.62, sz - 0.72);
    b.updaters.push((t) => {
      const f = 0.82 + 0.12 * Math.sin(t * 9.1) + 0.08 * Math.sin(t * 17.7 + 1.3);
      fire.intensity = 7 * f;
      ember.color.setRGB(1.0 * f + 0.1, 0.42 * f, 0.13 * f);
    });
    // czajnik i wiadro na węgiel
    cyl(b, pal.enamelWhite, 0.1, 0.13, 0.15, sx - 0.12, 1.02, sz - 0.12, { seg: 14 });
    sphere(b, pal.black, 0.022, sx - 0.12, 1.19, sz - 0.12);
    cyl(b, pal.steel, 0.17, 0.12, 0.3, sx + 0.72, 0, sz + 0.35, { seg: 14, open: true });
    for (let i = 0; i < 7; i++) sphere(b, pal.black, 0.06, sx + 0.72 + (rnd() - 0.5) * 0.16, 0.24 + rnd() * 0.05, sz + 0.35 + (rnd() - 0.5) * 0.16, 1, 0.8, 1.1, { seg: 6 });
    b.colliderAt(sx, sz + 0.1, 0.95, 1.0);
    b.colliderAt(sx + 0.72, sz + 0.35, 0.36, 0.36);
  }

  // ---------------- pulpit konduktora z datownikiem (6.8, −1.2)
  {
    const dx = 6.8;
    const dz = -1.72;
    addTable(b, pal, dx, dz, 1.7, 0.86, 0.8, pal.woodMid, pal.woodDark, { thick: 0.06 });
    box(b, pal.woodDark, 0.5, 0.46, 0.7, dx - 0.55, 0.32, dz);
    box(b, pal.fabricBlue, 0.72, 0.012, 0.5, dx + 0.05, 0.86, dz + 0.06);
    // mosiężny datownik: kółka z cyframi, rączka
    const st = new THREE.Group();
    st.position.set(dx, 0.872, dz + 0.3);
    st.rotation.y = 0.35;
    b.add(st);
    const p = { parent: st };
    box(b, pal.brassDark, 0.13, 0.025, 0.1, 0, 0, 0, p);
    for (let i = 0; i < 5; i++) cyl(b, i % 2 ? pal.brass : pal.steelLight, 0.034, 0.034, 0.015, -0.04 + i * 0.02, 0.052, 0, { seg: 14, rz: Math.PI / 2, ...p });
    box(b, pal.brass, 0.012, 0.1, 0.05, -0.06, 0.02, 0, p);
    box(b, pal.brass, 0.012, 0.1, 0.05, 0.06, 0.02, 0, p);
    box(b, pal.brass, 0.13, 0.016, 0.05, 0, 0.11, 0, p);
    cyl(b, pal.woodDark, 0.022, 0.028, 0.12, 0, 0.125, 0, { seg: 12, ...p });
    // tusznik, kwitariusz, kałamarz
    box(b, pal.ironDark, 0.15, 0.022, 0.1, dx + 0.32, 0.86, dz + 0.22, { ry: -0.2 });
    box(b, pal.velvetDark, 0.13, 0.008, 0.08, dx + 0.32, 0.882, dz + 0.22, { ry: -0.2 });
    box(b, pal.paper, 0.3, 0.02, 0.42, dx - 0.36, 0.86, dz + 0.02, { ry: 0.12 });
    letter(dx - 0.36, 0.883, dz + 0.04, -Math.PI / 2, 0, 0.12);
    addDeskLamp(b, pal, dx + 0.62, 0.86, dz - 0.2, -0.7, 5);
    addChair(b, pal, dx - 0.1, dz - 0.78, Math.PI);
  }

  // ---------------- mosiężna kasa pancerna
  {
    const safeBody = dress(new THREE.MeshStandardMaterial({ color: 0x8f6c28, roughness: 0.5, metalness: 0.35 }), 'metal', 1, false);
    const safeTrim = dress(new THREE.MeshStandardMaterial({ color: 0xc79a40, roughness: 0.36, metalness: 0.4 }), 'metal', 1, false);
    const kx = 10.75;
    const kz = -2.95;
    box(b, pal.ironDark, 1.3, 0.12, 1.2, kx, 0, kz);
    box(b, safeBody, 1.22, 1.42, 1.1, kx, 0.12, kz);
    for (const s of [-1, 1]) for (const f of [0.12, 1.45]) box(b, safeTrim, 1.28, 0.09, 0.08, kx, f, kz + s * 0.54);
    for (const s of [-1, 1]) box(b, safeTrim, 0.09, 1.42, 0.08, kx + s * 0.6, 0.12, kz + 0.54);
    box(b, safeTrim, 0.98, 1.12, 0.06, kx, 0.27, kz + 0.57);
    box(b, safeBody, 0.8, 0.94, 0.03, kx, 0.36, kz + 0.605);
    for (const x of [-0.42, 0.42]) for (let i = 0; i < 5; i++) sphere(b, safeTrim, 0.02, kx + x, 0.36 + i * 0.235, kz + 0.61, 1, 1, 0.6, { seg: 8 });
    // pokrętło szyfrowe i koło rygla
    cyl(b, pal.steelLight, 0.09, 0.09, 0.05, kx - 0.16, 1.0, kz + 0.64, { seg: 20, rx: Math.PI / 2 });
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.016, 8, 24), pal.steelLight);
    wheel.position.set(kx + 0.18, 0.76, kz + 0.69);
    b.add(wheel);
    for (let i = 0; i < 3; i++) box(b, pal.steelLight, 0.26, 0.018, 0.018, kx + 0.18, 0.751, kz + 0.69, { rz: (i * Math.PI) / 3 });
    paintSign(b, signTexture(['KASA P.P.T.T.'], { w: 384, h: 96, bg: '#b8933f', color: '#2a1e0a', border: '#5c4716', noise: false }), 0.44, 0.11, kx, 1.22, kz + 0.628);
    sack(kx - 0.1, kz + 0.05, 0.5, 1.2, { y: 1.55 });
    b.colliderAt(kx, kz, 1.36, 1.28);
  }

  // ---------------- przedział konduktora: ścianka z matową szybą, schowek (8.2, 1.0), prycza
  {
    const pz = 1.98;
    box(b, wainsMat, 3.4, 1.15, 0.07, 8.3, 0, pz);
    box(b, pal.woodDark, 3.44, 0.08, 0.12, 8.3, 1.13, pz);
    box(b, pal.woodDark, 3.44, 0.1, 0.12, 8.3, 2.4, pz);
    for (const x of [6.62, 7.74, 8.86, 9.98]) box(b, pal.woodDark, 0.09, 2.42, 0.11, x, 0, pz);
    const frosted = new THREE.MeshStandardMaterial({ color: 0xaab39c, roughness: 0.75, transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false });
    for (const x of [7.18, 8.3, 9.42]) planeMesh(b, frosted, 1.03, 1.2, x, 1.8, pz);
    paintSign(b, signTexture(['KONDUKTOR'], { w: 384, h: 96, bg: '#1d2f57', color: '#f4f1e4', border: '#f4f1e4', font: 'Arial, sans-serif', noise: false }), 0.72, 0.18, 8.3, 2.1, pz - 0.02, Math.PI);
    b.collider(6.58, 10.02, pz - 0.06, pz + 0.06);
    // komoda konduktora z wysuniętą szufladą
    const cx = 8.2;
    const cz = 1.62;
    box(b, pal.woodDark, 1.2, 0.92, 0.56, cx, 0.06, cz);
    box(b, pal.woodMid, 1.3, 0.05, 0.64, cx, 0.98, cz);
    for (let r = 0; r < 3; r++) {
      const pull = r === 2 ? 0.26 : 0;
      box(b, pal.woodMid, 1.08, 0.25, 0.03, cx, 0.1 + r * 0.29, cz - 0.29 - pull);
      for (const s of [-0.3, 0.3]) sphere(b, pal.brass, 0.024, cx + s, 0.23 + r * 0.29, cz - 0.32 - pull, 1, 1, 1, { seg: 8 });
      if (pull) {
        for (const s of [-1, 1]) box(b, pal.woodPale, 0.02, 0.2, pull, cx + s * 0.52, 0.7, cz - 0.28 - pull / 2);
        box(b, pal.woodPale, 1.04, 0.02, pull, cx, 0.7, cz - 0.28 - pull / 2);
        spill(cx, cz - 0.4, 0.74, 0.7, 0.06, 5);
        for (let i = 0; i < 3; i++) cyl(b, redPaint, 0.022, 0.022, 0.2, cx + 0.2 + i * 0.07, 0.66, cz - 0.4, { seg: 8, rx: Math.PI / 2 });
      }
    }
    b.colliderAt(cx, cz + 0.02, 1.32, 0.68);
    // ręczna latarka kolejowa i służbowa czapka
    cyl(b, redPaint, 0.075, 0.085, 0.17, cx - 0.42, 1.03, cz + 0.02, { seg: 12 });
    cyl(b, pal.brass, 0.03, 0.07, 0.06, cx - 0.42, 1.2, cz + 0.02, { seg: 12 });
    cyl(b, navy, 0.15, 0.12, 0.08, cx + 0.32, 1.03, cz + 0.02, { seg: 18 });
    cyl(b, pal.black, 0.15, 0.15, 0.012, cx + 0.32, 1.035, cz - 0.05, { seg: 18 });
    sphere(b, pal.brass, 0.02, cx + 0.32, 1.075, cz - 0.11);
    // prycza za ścianką
    box(b, pal.woodDark, 2.1, 0.32, 0.86, 8.0, 0, hd - 0.52);
    box(b, canvasOld, 2.04, 0.14, 0.82, 8.0, 0.32, hd - 0.52);
    box(b, pal.fabricBlue, 1.3, 0.05, 0.86, 8.32, 0.45, hd - 0.52);
    box(b, pal.paper, 0.42, 0.11, 0.6, 7.2, 0.45, hd - 0.52, { rz: 0.06 });
    b.colliderAt(8.0, hd - 0.52, 2.16, 0.9);
  }

  // ---------------- ściany szczytowe: drzwi przejściowe, hamulec ręczny, zegar 03:08, mapa
  for (const s of [-1, 1] as const) {
    const x = s * (hw - 0.05);
    const ry = -s * (Math.PI / 2);
    box(b, pal.woodDark, 0.07, 2.35, 1.15, x, 0, 0);
    box(b, pal.woodMid, 0.05, 0.85, 0.85, x - s * 0.03, 0.18, 0);
    planeMesh(b, glowMaterial(0x10161a), 0.7, 0.85, x - s * 0.045, 1.68, 0, { ry });
    for (const z of [-0.4, 0.4]) box(b, pal.brassDark, 0.06, 0.95, 0.06, x - s * 0.02, 1.2, z);
    for (const y of [1.2, 2.1]) box(b, pal.brassDark, 0.06, 0.06, 0.84, x - s * 0.02, y, 0);
    cyl(b, pal.brass, 0.018, 0.018, 0.16, x - s * 0.08, 1.0, 0.48, { seg: 8 });
  }
  {
    // hamulec ręczny
    const bx = -hw + 0.3;
    cyl(b, pal.ironDark, 0.04, 0.05, 1.05, bx, 0, -1.45, { seg: 10 });
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.024, 8, 28), redPaint);
    wheel.rotation.x = Math.PI / 2;
    wheel.position.set(bx, 1.06, -1.45);
    b.add(wheel);
    for (let i = 0; i < 2; i++) box(b, redPaint, 0.52, 0.026, 0.03, bx, 1.047, -1.45, { ry: (i * Math.PI) / 2 });
    b.colliderAt(bx, -1.45, 0.55, 0.55);
    paintSign(b, signTexture(['HAMULEC RĘCZNY'], { w: 384, h: 96, bg: '#e8e0ca', color: '#8e1f17', border: '#8e1f17', font: 'Arial, sans-serif', noise: false }), 0.6, 0.15, -hw + 0.025, 1.75, -1.45, Math.PI / 2);

    // zegar zatrzymany o 03:08
    const clock = canvasTexture(256, 256, (ctx) => {
      ctx.fillStyle = '#e9dfc4';
      ctx.fillRect(0, 0, 256, 256);
      ctx.translate(128, 128);
      ctx.strokeStyle = ctx.fillStyle = '#1c1812';
      for (let i = 0; i < 60; i++) {
        ctx.save();
        ctx.rotate((i * Math.PI) / 30);
        ctx.fillRect(-2, -112, i % 5 ? 2 : 6, i % 5 ? 7 : 20);
        ctx.restore();
      }
      const hand = (a: number, len: number, wd: number): void => {
        ctx.save();
        ctx.rotate(a);
        ctx.fillRect(-wd / 2, -len, wd, len + 14);
        ctx.restore();
      };
      hand(((3 + 8 / 60) * Math.PI) / 6, 58, 10);
      hand((8 * Math.PI) / 30, 92, 6);
      ctx.font = '700 20px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText('P.K.P.', 0, 52);
    });
    cyl(b, pal.brass, 0.27, 0.27, 0.07, hw - 0.04, 2.55, 0, { seg: 28, rz: Math.PI / 2 });
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.235, 32), paintMaterial(clock));
    face.rotation.y = -Math.PI / 2;
    face.position.set(hw - 0.08, 2.585, 0);
    b.add(face);

    // schemat linii Przypław — Północ
    const map = canvasTexture(512, 384, (ctx, w, h) => {
      ctx.fillStyle = '#d9caa0';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 60; i++) {
        ctx.fillStyle = `rgba(110,78,36,${0.02 + rnd() * 0.06})`;
        ctx.fillRect(rnd() * w, rnd() * h, 10 + rnd() * 90, 4 + rnd() * 40);
      }
      ctx.fillStyle = '#2a2417';
      ctx.font = '700 30px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText('SCHEMAT LINII POCZTOWEJ 47', w / 2, 44, w - 40);
      const stops: Array<[number, number, string]> = [[60, 320, 'Solnik'], [160, 250, 'Przypław-Wschód'], [270, 210, 'Nowy Brzeg'], [370, 140, 'Tunel'], [460, 90, 'Północ']];
      ctx.strokeStyle = '#7c2219';
      ctx.lineWidth = 6;
      ctx.beginPath();
      stops.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.stroke();
      ctx.font = 'italic 20px Georgia, serif';
      for (const [x, y, name] of stops) {
        ctx.fillStyle = '#2a2417';
        ctx.beginPath();
        ctx.arc(x, y, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillText(name, clamp(x, 70, 430), y + 34);
      }
      ctx.strokeStyle = '#1b2440';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(370, 140, 24, 0, Math.PI * 2);
      ctx.stroke();
    });
    box(b, pal.woodDark, 0.04, 1.0, 1.3, hw - 0.03, 1.5, 2.6);
    paintSign(b, map, 1.2, 0.9, hw - 0.056, 2.0, 2.6, -Math.PI / 2);
  }

  // ---------------- lampy naftowe: jedno łagodne kołysanie, jakby skład wciąż jechał
  const oilLamp = (x: number, z: number, phase: number): void => {
    const top = H - 0.1;
    const pivot = new THREE.Group();
    pivot.position.set(x, top, z);
    b.add(pivot);
    const p = { parent: pivot };
    const drop = -1.75;
    cyl(b, pal.brassDark, 0.012, 0.012, 1.2, 0, -1.22, 0, { seg: 6, ...p });
    cyl(b, pal.brassDark, 0.07, 0.09, 0.05, 0, -0.05, 0, { seg: 12, ...p });
    cyl(b, pal.brass, 0.05, 0.27, 0.13, 0, drop + 0.4, 0, { seg: 22, open: true, ...p });
    cyl(b, pal.brassDark, 0.275, 0.275, 0.02, 0, drop + 0.39, 0, { seg: 22, open: true, ...p });
    cyl(b, pal.glass, 0.05, 0.075, 0.27, 0, drop + 0.13, 0, { seg: 14, open: true, ...p });
    cyl(b, pal.brass, 0.05, 0.06, 0.05, 0, drop + 0.08, 0, { seg: 14, ...p });
    cyl(b, pal.brass, 0.12, 0.08, 0.13, 0, drop - 0.05, 0, { seg: 18, ...p });
    for (const s of [-1, 1]) cyl(b, pal.brassDark, 0.007, 0.007, 0.52, s * 0.15, drop, 0, { seg: 5, rz: s * 0.09, ...p });
    const flame = glowMaterial(0xffc46a);
    const fl = sphere(b, flame, 0.03, 0, drop + 0.19, 0, 0.8, 1.9, 0.8, { seg: 10, ...p });
    const light = new THREE.PointLight(0xffb060, 17, 10.5, 2);
    light.position.set(0, drop + 0.2, 0);
    pivot.add(light);
    b.updaters.push((t) => {
      pivot.rotation.x = Math.sin(t * 1.55 + phase) * 0.075 + Math.sin(t * 0.61 + phase) * 0.03;
      pivot.rotation.z = Math.sin(t * 0.93 + phase * 1.7) * 0.028;
      const f = 0.9 + 0.06 * Math.sin(t * 8.7 + phase * 5) + 0.05 * Math.sin(t * 19.3 + phase * 9);
      light.intensity = 17 * f;
      fl.scale.y = 1.9 * f;
    });
  };
  oilLamp(-8.6, 0.1, 0);
  oilLamp(-3.0, 0.1, 0.35);
  oilLamp(3.4, 0.1, 0.7);
  oilLamp(9.0, 0.1, 1.05);

  // ---------------- podłoga: rozsypane listy, sól z tunelu
  spill(-1.6, -0.6, 0, 5, 1.6, 12);
  spill(4.4, -0.2, 0, 3.4, 1.4, 9);
  spill(-10.2, -0.3, 0, 2, 2.2, 8);
  saltDrift(b, pal.salt, -11.5, -2.5, 0.35);
  saltDrift(b, pal.salt, 11.5, 3.6, 0.45);
  saltDrift(b, pal.salt, 1.45, 3.75, 0.25);

  {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(envPos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(envNor, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(envUv, 2));
    geo.setIndex(envIdx);
    b.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: envelopeAtlas(rnd), roughness: 0.94, side: THREE.DoubleSide })));
    const im = new THREE.InstancedMesh(b.boxGeo(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.96 }), bundles.length);
    bundles.forEach((x, i) => {
      im.setMatrixAt(i, x.m);
      im.setColorAt(i, x.c);
    });
    b.add(im);
  }

  return {
    group: b.group,
    colliders: b.colliders,
    update: (t: number) => {
      for (const fn of b.updaters) fn(t);
    },
  };
}

/* -------------------------------------------------------------------------- */
/*  Wspólne dla krypty i archiwum: scalanie brył, łuki, ekrany                */
/* -------------------------------------------------------------------------- */

/** Skleja nieruchome siatki o tym samym materiale; grupy z `userData.live` (animacje) zostają osobno. */
function mergeStatic(b: Builder): void {
  b.group.updateMatrixWorld(true);
  const byMat = new Map<THREE.Material, THREE.Mesh[]>();
  const visit = (o: THREE.Object3D): void => {
    if (o.userData.live) return;
    const m = o as THREE.Mesh;
    if (m.isMesh && !(m as THREE.InstancedMesh).isInstancedMesh && !Array.isArray(m.material)) {
      const list = byMat.get(m.material);
      if (list) list.push(m);
      else byMat.set(m.material, [m]);
    }
    for (const c of o.children) visit(c);
  };
  visit(b.group);
  const v = new THREE.Vector3();
  const nm = new THREE.Matrix3();
  for (const [mat, meshes] of byMat) {
    if (meshes.length < 2) continue;
    const metric = !!(mat as THREE.MeshStandardMaterial).roughnessMap;
    const names = metric ? ['uv', 'uv1', 'uv2'] : ['uv'];
    const out: Record<string, number[]> = { position: [], normal: [], uv: [], uv1: [], uv2: [] };
    const index: number[] = [];
    for (const m of meshes) {
      const g = m.geometry;
      if (metric) addMetricUvs(g);
      const first = out.position.length / 3;
      const { position, normal } = g.attributes;
      nm.getNormalMatrix(m.matrixWorld);
      for (let i = 0; i < position.count; i++) {
        v.fromBufferAttribute(position as THREE.BufferAttribute, i).applyMatrix4(m.matrixWorld);
        out.position.push(v.x, v.y, v.z);
        v.fromBufferAttribute(normal as THREE.BufferAttribute, i).applyMatrix3(nm).normalize();
        out.normal.push(v.x, v.y, v.z);
        for (const k of names) out[k].push(g.attributes[k].getX(i), g.attributes[k].getY(i));
      }
      if (g.index) for (let i = 0; i < g.index.count; i++) index.push(first + g.index.getX(i));
      else for (let i = 0; i < position.count; i++) index.push(first + i);
      m.removeFromParent();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(out.position, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(out.normal, 3));
    for (const k of names) geo.setAttribute(k, new THREE.Float32BufferAttribute(out[k], 2));
    geo.setIndex(index);
    const merged = new THREE.Mesh(geo, mat);
    merged.renderOrder = meshes[0].renderOrder;
    // kolizje liczą się z pojedynczych brył, nie z zlepka
    merged.userData.pieces = meshes.map((m) => [m.geometry, m.matrixWorld.clone()]);
    b.add(merged);
  }
}

/** Instancje z listy macierzy; kolory opcjonalne. */
function instanced(b: Builder, geo: THREE.BufferGeometry, mat: THREE.Material, list: THREE.Matrix4[], colors?: THREE.Color[]): THREE.InstancedMesh {
  const im = new THREE.InstancedMesh(geo, mat, list.length);
  list.forEach((m, i) => {
    im.setMatrixAt(i, m);
    if (colors) im.setColorAt(i, colors[i]);
  });
  b.add(im);
  return im;
}

function matrixAt(x: number, y: number, z: number, ry = 0, sx = 1, sy = sx, sz = sx, rx = 0, rz = 0): THREE.Matrix4 {
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(sx, sy, sz));
}

/** Wysokość ostrołuku o strzałce `rise` nad punktem odległym o `x` od osi (rozpiętość 2·a). */
function ogiveY(x: number, a: number, rise: number): number {
  const k = (rise * rise - a * a) / (2 * a);
  return Math.sqrt(Math.max(0, (a + k) ** 2 - (Math.min(Math.abs(x), a) + k) ** 2));
}

/** Opaska ostrołuku w płaszczyźnie XY, od posadzki po klucz. */
function ogiveFrame(w: number, spring: number, rise: number, band: number, depth: number, n = 8): THREE.ExtrudeGeometry {
  const side = (a: number, r: number): Array<[number, number]> => Array.from({ length: n + 1 }, (_, i) => {
    const x = a * (1 - i / n);
    return [x, spring + ogiveY(x, a, r)];
  });
  const o = side(w / 2 + band, rise + band * 1.2);
  const i = side(w / 2, rise);
  const s = new THREE.Shape();
  s.moveTo(w / 2 + band, 0);
  for (const [x, y] of o) s.lineTo(x, y);
  for (const [x, y] of [...o].reverse()) s.lineTo(-x, y);
  s.lineTo(-w / 2 - band, 0);
  s.lineTo(-w / 2, 0);
  for (const [x, y] of i) s.lineTo(-x, y);
  for (const [x, y] of [...i].reverse()) s.lineTo(x, y);
  s.lineTo(w / 2, 0);
  s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false });
}

/* -------------------------------------------------------------------------- */
/*  12. KRYPTA KATEDRY SOLNEJ                                                 */
/* -------------------------------------------------------------------------- */

const URN_NAMES = [
  'Zofia Wójcik', 'Jan Mazur', 'Helena Krawiec', 'Józef Sołtys', 'Maria Rybak', 'Stanisław Bednarz', 'Anna Wierzba', 'Franciszek Kos',
  'Wanda Solarz', 'Piotr Czajka', 'Katarzyna Bród', 'Antoni Flis', 'Rozalia Młyn', 'Walenty Pławny', 'Aniela Sitko', 'Michał Zator',
  'Bronisława Kra', 'Tadeusz Wicher', 'Genowefa Stąg', 'Ignacy Brzeg', 'Stefania Lipka', 'Wincenty Rak', 'Marianna Żuraw', 'Leon Promny',
  'Barbara Olcha', 'Feliks Nurt', 'Weronika Sól', 'Kazimierz Drew', 'Agnieszka Toń', 'Ludwik Jaz', 'Cecylia Rosa', 'Adam Kępa',
  'Eleonora Śluza', 'Roman Grobla', 'Julia Perć', 'Szczepan Łódka', 'Teresa Mgła', 'Wojciech Sum', 'Honorata Głaz', 'Błażej Wir',
  'Urszula Trzcina', 'Karol Przewóz', 'Pelagia Dno', 'Edmund Latarnik', 'Łucja Szuwar', 'Zygmunt Klepka', 'Emilia Rosnowska', 'bez imienia',
];

/** Osiem kolumn × sześć rzędów tabliczek z wykutymi imionami. */
function urnPlateAtlas(rnd: Rng): THREE.CanvasTexture {
  const tex = canvasTexture(1024, 384, (ctx) => {
    URN_NAMES.forEach((name, i) => {
      const x = (i % 8) * 128;
      const y = Math.floor(i / 8) * 64;
      const v = 150 + rnd() * 26;
      ctx.fillStyle = `rgb(${v},${v * 0.93},${v * 0.8})`;
      ctx.fillRect(x, y, 128, 64);
      for (let k = 0; k < 40; k++) {
        ctx.fillStyle = rnd() < 0.5 ? 'rgba(40,28,16,0.08)' : 'rgba(255,248,230,0.09)';
        ctx.fillRect(x + rnd() * 122, y + rnd() * 60, 2 + rnd() * 12, 1 + rnd() * 4);
      }
      ctx.strokeStyle = 'rgba(48,34,20,0.85)';
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 4, y + 4, 120, 56);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const words = name.toUpperCase().split(' ');
      const line = (text: string, ty: number, size: number): void => {
        let s = size;
        do ctx.font = `700 ${s--}px Georgia, serif`;
        while (ctx.measureText(text).width > 108);
        ctx.fillStyle = 'rgba(255,246,222,0.55)';
        ctx.fillText(text, x + 65, ty + 1.2);
        ctx.fillStyle = '#2a1c10';
        ctx.fillText(text, x + 64, ty);
      };
      line(words[0], y + 17, 17);
      line(words[1] ?? '', y + 33, 17);
      line('† 14 XI 1947', y + 50, 12);
    });
  });
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/** Słona woda w korycie: ciemna toń, świecące grzbiety i odbicia płomyków. */
function brineMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: /* glsl */ `
varying vec3 vP;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vP = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`,
    fragmentShader: /* glsl */ `
uniform float uTime;
varying vec3 vP;
float h(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float n(vec2 p) { vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h(i), h(i + vec2(1.0, 0.0)), f.x), mix(h(i + vec2(0.0, 1.0)), h(i + vec2(1.0, 1.0)), f.x), f.y); }
void main() {
  vec2 p = vP.xz;
  float t = uTime;
  vec2 warp = vec2(n(p * 1.3 + t * 0.22), n(p * 1.3 - t * 0.19 + 7.0));
  float a = 1.0 - abs(n(p * 2.6 + warp * 1.8 + vec2(0.0, t * 0.35)) * 2.0 - 1.0);
  float b = 1.0 - abs(n(p.yx * 3.4 - warp * 1.6 - vec2(t * 0.28, 0.0)) * 2.0 - 1.0);
  float web = pow(a, 9.0) + pow(b, 9.0) * 0.8;
  vec3 V = normalize(cameraPosition - vP);
  float fr = pow(1.0 - clamp(V.y, 0.0, 1.0), 3.0);
  vec3 col = mix(vec3(0.002, 0.012, 0.015), vec3(0.006, 0.048, 0.050), n(p * 0.7 + t * 0.05));
  col += vec3(0.05, 0.34, 0.30) * web * 0.6;
  // odbite plomyki urn: pionowe smugi drgajace na fali
  float lamp = smoothstep(0.80, 0.98, n(vec2(p.x * 2.2 + p.y * 2.2 + warp.x * 0.8, (p.x - p.y) * 0.45 + t * 0.12)));
  col += vec3(1.0, 0.56, 0.20) * lamp * (0.05 + fr * 0.6);
  col += vec3(0.09, 0.062, 0.035) * fr;
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  });
}

function buildCathedralCrypt(def: InteriorDef): InteriorSceneHandle {
  const b = new Builder(1947);
  const pal = makePalette();
  const rnd = b.rnd;
  const H = def.height;
  const floorMat = dressPainted(new THREE.MeshStandardMaterial({ map: stoneFloorTexture(rnd, ['#6f695e', '#7d776a', '#625d54', '#867f70', '#74695a'], 4, 4, 5, 5.4, '#1c1916'), roughness: 0.62 }), 'stone', 4);
  const wallMat = dress(new THREE.MeshStandardMaterial({ color: 0x8b8170, roughness: 0.96 }), 'stone', 1.5);
  const vaultMat = dress(new THREE.MeshStandardMaterial({ color: 0x776e60, roughness: 0.98, side: THREE.DoubleSide }), 'plasterDamp', 1.2);
  const ribMat = dress(new THREE.MeshStandardMaterial({ color: 0xb9ae98, roughness: 0.92 }), 'stone', 0.8);
  const lab = INTERIOR_LABYRINTHS.krypta_katedry;
  const sh = buildShell(b, def, { floorMat, wallMat, wallT: 0.7, doorW: 2.4, doorH: 2.9, northPortalW: lab?.portalWidth, northPortalH: 4.0 });
  const { hw, hd } = sh;
  buildExit(b, sh, { label: 'KU ŚWIATŁU', frameMat: pal.stone, glowColor: 0xffd596, intensity: 20, labelBg: '#231d16', labelFg: '#f1d49a' });
  b.add(new THREE.HemisphereLight(0xc7a987, 0x3a332e, 0.8));

  // ---------------- sklepienie krzyżowo-żebrowe na dwóch rzędach filarów
  const SPRING = 2.5;
  const RISE = H - SPRING - 0.12;
  const CX = 5.2;
  const zLines = [hd, 8.2, 3.6, -1, -5.6, -10.2, -hd];
  const xLines = [-hw, -CX, CX, hw];
  {
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    const ribs: Array<{ pts: THREE.Vector3[]; r: number }> = [];
    const N = 14;
    for (let bx = 0; bx < 3; bx++) for (let bz = 0; bz < zLines.length - 1; bz++) {
      const x0 = xLines[bx];
      const x1 = xLines[bx + 1];
      const z0 = zLines[bz + 1];
      const z1 = zLines[bz];
      const ax = (x1 - x0) / 2;
      const az = (z1 - z0) / 2;
      const cx = (x0 + x1) / 2;
      const cz = (z0 + z1) / 2;
      const yAt = (u: number, v: number): number => SPRING + Math.max(ogiveY(u * ax, ax, RISE), ogiveY(v * az, az, RISE));
      const first = pos.length / 3;
      for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) {
        // zagęszczenie przy podporach, gdzie łuk jest najbardziej stromy
        const u = Math.sin((i / N - 0.5) * Math.PI);
        const v = Math.sin((j / N - 0.5) * Math.PI);
        pos.push(cx + u * ax, yAt(u, v) + 0.05, cz + v * az);
        uv.push((cx + u * ax) / 3, (cz + v * az) / 3);
      }
      for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
        const a = first + i * (N + 1) + j;
        idx.push(a, a + N + 1, a + 1, a + 1, a + N + 1, a + N + 2);
      }
      const line = (f: (t: number) => [number, number], r: number, n = 18): void => {
        ribs.push({ r, pts: Array.from({ length: n + 1 }, (_, i) => {
          const [u, v] = f(Math.sin((i / n - 0.5) * Math.PI));
          return new THREE.Vector3(cx + u * ax, yAt(u, v) - r * 0.35, cz + v * az);
        }) });
      };
      line((t) => [t, t], 0.12);
      line((t) => [t, -t], 0.12);
      if (bz < zLines.length - 2) ribs.push({ r: 0.2, pts: Array.from({ length: 19 }, (_, i) => {
        const u = Math.sin((i / 18 - 0.5) * Math.PI);
        return new THREE.Vector3(cx + u * ax, SPRING + ogiveY(u * ax, ax, RISE) - 0.06, z0);
      }) });
      if (bx < 2) ribs.push({ r: 0.2, pts: Array.from({ length: 17 }, (_, i) => {
        const v = Math.sin((i / 16 - 0.5) * Math.PI);
        return new THREE.Vector3(x1, SPRING + ogiveY(v * az, az, RISE) - 0.06, cz + v * az);
      }) });
      // zwornik z solną różą
      cyl(b, pal.salt, 0.34, 0.2, 0.32, cx, H - 0.5, cz, { seg: 10 });
    }
    const vault = new THREE.BufferGeometry();
    vault.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    vault.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    vault.setIndex(idx);
    vault.computeVertexNormals();
    meshAt(b, vault, vaultMat, 0, 0, 0);
    for (const r of ribs) meshAt(b, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(r.pts), r.pts.length - 1, r.r, 7), ribMat, 0, 0, 0);
  }
  for (const z of zLines.slice(1, -1)) for (const s of [-1, 1]) {
    const x = s * CX;
    cyl(b, pal.stoneDark, 0.78, 0.86, 0.3, x, 0, z, { seg: 8 });
    cyl(b, ribMat, 0.62, 0.72, 0.22, x, 0.3, z, { seg: 20 });
    cyl(b, wallMat, 0.44, 0.48, 1.62, x, 0.5, z, { seg: 20 });
    for (let i = 0; i < 4; i++) cyl(b, ribMat, 0.12, 0.12, 1.62, x + Math.cos(i * 1.571 + 0.785) * 0.48, 0.5, z + Math.sin(i * 1.571 + 0.785) * 0.48, { seg: 10 });
    cyl(b, ribMat, 0.78, 0.52, 0.42, x, 2.08, z, { seg: 20 });
    box(b, ribMat, 1.36, 0.14, 1.36, x, 2.48, z);
    sphere(b, pal.salt, 0.5, x - s * 0.4, 0.12, z + 0.35, 1.3, 0.45, 1, { seg: 10 });
    sphere(b, pal.salt, 0.38, x + s * 0.42, 0.1, z - 0.4, 1.1, 0.5, 1, { seg: 10 });
    b.colliderAt(x, z, 1.25, 1.25);
    // półkolumna przy ścianie
    cyl(b, wallMat, 0.34, 0.38, 2.2, s * (hw - 0.02), 0, z, { seg: 14 });
    cyl(b, ribMat, 0.55, 0.38, 0.34, s * (hw - 0.02), 2.2, z, { seg: 14 });
  }

  // ---------------- nisze z urnami: trzy piętra wzdłuż ścian
  const urns: Array<{ x: number; y: number; z: number; ry: number; name: number; s: number }> = [];
  {
    const frames: THREE.Matrix4[] = [];
    const backs: THREE.Matrix4[] = [];
    let k = 0;
    const niche = (x: number, y: number, z: number, ry: number): void => {
      frames.push(matrixAt(x, y, z, ry));
      backs.push(matrixAt(x, y + 0.52, z, ry));
      const empty = ry > 0 && ry < 3 && Math.abs(z + 6.35) < 0.4 && Math.abs(y - 1.42) < 0.1; // jedna nisza jest pusta i czysta
      const nx = Math.sin(ry);
      const nz = Math.cos(ry);
      if (!empty) urns.push({ x: x + nx * 0.2, y: y + 0.07, z: z + nz * 0.2, ry, name: 1 + (k * 11) % 47, s: 0.9 + rnd() * 0.18 });
      k++;
    };
    const rows = [0.42, 1.42, 2.42];
    for (const s of [-1, 1]) {
      const ry = (-s * Math.PI) / 2;
      for (let bay = 0; bay < 6; bay++) {
        const z1 = zLines[bay] - (bay === 0 ? 0.25 : 0.55);
        const z0 = zLines[bay + 1] + (bay === 5 ? 0.25 : 0.55);
        const n = Math.floor((z1 - z0) / 0.94);
        for (let i = 0; i < n; i++) for (const y of rows) niche(s * (hw - 0.02), y, z0 + ((i + 0.5) / n) * (z1 - z0), ry);
        box(b, ribMat, 0.42, 0.1, z1 - z0, s * (hw - 0.12), 0.05, (z0 + z1) / 2);
        box(b, ribMat, 0.3, 0.08, z1 - z0, s * (hw - 0.1), 3.5, (z0 + z1) / 2);
      }
    }
    for (const s of [1]) for (let i = 0; i < 5; i++) for (const y of rows) if (!(s > 0 && i < 1)) niche(s * (5.9 + i * 1.06), y, -hd + 0.02, 0);
    const frameGeo = ogiveFrame(0.6, 0.46, 0.38, 0.13, 0.24);
    instanced(b, frameGeo, ribMat, frames);
    addMetricUvs(frameGeo);
    const backMat = new THREE.MeshBasicMaterial({ map: canvasTexture(64, 96, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      const g = ctx.createRadialGradient(w / 2, h * 0.62, 3, w / 2, h * 0.55, 56);
      g.addColorStop(0, '#b0641f');
      g.addColorStop(0.45, '#4a2510');
      g.addColorStop(1, '#0d0805');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(0, h);
      ctx.lineTo(0, h * 0.5);
      ctx.quadraticCurveTo(2, h * 0.18, w / 2, 0);
      ctx.quadraticCurveTo(w - 2, h * 0.18, w, h * 0.5);
      ctx.lineTo(w, h);
      ctx.fill();
    }), transparent: true, alphaTest: 0.5 });
    instanced(b, new THREE.PlaneGeometry(0.64, 0.92).translate(0, -0.06, 0.012), backMat, backs);
  }

  // szafa przy ścianie: nisza Zofii i drewniana półka z urną stojącą wyżej niż inne
  {
    box(b, wallMat, 2.6, 2.62, 1.1, 4.3, 0, -hd + 0.55);
    box(b, ribMat, 2.8, 0.16, 1.24, 4.3, 0, -hd + 0.58);
    box(b, ribMat, 2.8, 0.14, 1.24, 4.3, 2.58, -hd + 0.58);
    const g = ogiveFrame(0.9, 0.7, 0.6, 0.16, 0.16);
    meshAt(b, g, pal.salt, 4.3, 0.62, -hd + 1.08);
    const hollow = new THREE.Shape([[-0.47, 0], [0.47, 0], [0.47, 0.7], [0.36, 0.98], [0.2, 1.18], [0, 1.32], [-0.2, 1.18], [-0.36, 0.98], [-0.47, 0.7]].map(([x, y]) => new THREE.Vector2(x, y)));
    meshAt(b, new THREE.ShapeGeometry(hollow), new THREE.MeshBasicMaterial({ color: 0x24130a }), 4.3, 0.62, -hd + 1.115);
    for (const [x, h] of [[4.08, 0.3], [4.24, 0.18], [4.5, 0.24]]) addCandle(b, pal, x, 0.62, -hd + 1.2, h, 0.03);
    box(b, ribMat, 1.0, 0.08, 0.24, 4.3, 0.54, -hd + 1.18);
    for (const s of [-0.95, 0.95]) box(b, pal.woodDark, 0.09, 0.42, 0.5, 4.3 + s, 2.72, -hd + 0.8);
    box(b, pal.wood, 2.5, 0.07, 0.62, 4.3, 3.12, -hd + 0.82);
    urns.push({ x: 4.3, y: 3.19, z: -hd + 0.84, ry: 0, name: 0, s: 1.45 });
    b.collider(2.95, 5.65, -hd, -hd + 1.2);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: radialGlowTexture('rgba(255,214,140,0.9)'), color: 0xffc27a, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false }));
    halo.position.set(4.3, 3.6, -hd + 1.15);
    halo.scale.set(2.6, 2.6, 1);
    b.add(halo);
    const l = pointLight(b, 0xffc27a, 7, 8, 4.0, 4.3, -hd + 2.5);
    b.updaters.push((t) => {
      const k = 1 + 0.12 * Math.sin(t * 1.3) + 0.05 * Math.sin(t * 7.1);
      l.intensity = 7 * k;
      halo.material.opacity = 0.3 * k;
    });
  }
  {
    const clay = dress(new THREE.MeshStandardMaterial({ color: 0xa06b45, roughness: 0.8 }), 'plaster', 0.6);
    const urnGeo = new THREE.LatheGeometry([[0.001, 0], [0.11, 0], [0.12, 0.03], [0.185, 0.17], [0.2, 0.28], [0.165, 0.4], [0.1, 0.46], [0.115, 0.5], [0.06, 0.55], [0.035, 0.58], [0.04, 0.62], [0.001, 0.645]].map(([x, y]) => new THREE.Vector2(x, y)), 18);
    addMetricUvs(urnGeo);
    instanced(b, urnGeo, clay, urns.map((u) => matrixAt(u.x, u.y, u.z, rnd() * 6, u.s)), urns.map(() => new THREE.Color().setHSL(0.06 + rnd() * 0.03, 0.2 + rnd() * 0.25, 0.62 + rnd() * 0.25)));
    // żar pod pokrywką: obrączka światła, której faza biegnie wzdłuż ścian jak oddech
    const glow = instanced(b, new THREE.TorusGeometry(0.108, 0.013, 6, 18).rotateX(Math.PI / 2), glowMaterial(0xffffff), urns.map((u) => matrixAt(u.x, u.y + 0.475 * u.s, u.z, 0, u.s)), urns.map(() => new THREE.Color(1, 0.6, 0.2)));
    const spill = new THREE.MeshBasicMaterial({ map: radialGlowTexture('rgba(255,196,110,0.8)'), transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending });
    const spillIM = instanced(b, new THREE.PlaneGeometry(0.95, 0.95), spill, urns.map((u) => matrixAt(u.x + Math.sin(u.ry) * 0.24, u.y + 0.4 * u.s, u.z + Math.cos(u.ry) * 0.24, u.ry, u.s)), urns.map(() => new THREE.Color(1, 0.6, 0.2)));
    spillIM.renderOrder = 2;
    const c = new THREE.Color();
    b.updaters.push((t) => {
      urns.forEach((u, i) => {
        const wave = 0.5 + 0.5 * Math.sin(t * 0.9 - u.z * 0.42 + Math.sign(u.x) * 0.8);
        const k = 0.35 + wave * wave * 0.95 + (u.name === 0 ? 0.8 : 0);
        glow.setColorAt(i, c.setRGB(1.35 * k, 0.6 * k, 0.17 * k));
        spillIM.setColorAt(i, c.setRGB(0.95 * k, 0.5 * k, 0.17 * k));
      });
      glow.instanceColor!.needsUpdate = true;
      spillIM.instanceColor!.needsUpdate = true;
    });
    // tabliczki
    const pos: number[] = [];
    const uv: number[] = [];
    const nor: number[] = [];
    const idx: number[] = [];
    for (const u of urns) {
      const nx = Math.sin(u.ry);
      const nz = Math.cos(u.ry);
      const w = 0.31 * (u.name === 0 ? 1.5 : 1);
      const h = 0.155 * (u.name === 0 ? 1.5 : 1);
      const y = u.y - (u.name === 0 ? -0.12 : 0.16);
      const first = pos.length / 3;
      for (const [a, e] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        pos.push(u.x + nx * (u.name === 0 ? 0.33 : 0.09) + nz * a * w, y + e * h * 0.9, u.z + nz * (u.name === 0 ? 0.33 : 0.09) - nx * a * w);
        nor.push(nx, 0, nz);
        uv.push(((u.name % 8) + (a + 1) / 2) / 8, 1 - (Math.floor(u.name / 8) + (1 - e) / 2) / 6);
      }
      idx.push(first, first + 1, first + 2, first, first + 2, first + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    const atlas = urnPlateAtlas(rnd);
    meshAt(b, g, new THREE.MeshStandardMaterial({ map: atlas, roughness: 0.8, emissive: 0xffffff, emissiveMap: atlas, emissiveIntensity: 0.1 }), 0, 0, 0);
  }

  // ---------------- kanał słonej wody: dwa ramiona i poprzeczka z kamiennymi kładkami
  {
    const brine = brineMaterial();
    const channel = (x0: number, x1: number, z0: number, z1: number): void => {
      const w = x1 - x0;
      const d = z1 - z0;
      planeMesh(b, brine, w, d, (x0 + x1) / 2, 0.035, (z0 + z1) / 2, { rx: -Math.PI / 2 });
    };
    const E = 2.55;
    const W = 1.05;
    channel(-E - W, -E, -9.2, 10.8);
    channel(E, E + W, -9.2, 10.8);
    channel(-E, E, 1.0, 2.05);
    channel(-E, E, -9.2, -8.75);
    const kerb = (w: number, d: number, x: number, z: number): void => void box(b, ribMat, w, 0.09, d, x, 0, z);
    for (const s of [-1, 1]) {
      kerb(0.16, 20.2, s * (E + W + 0.08), 0.8);
      kerb(0.16, 8.95, s * (E - 0.08), 6.4);
      kerb(0.16, 9.75, s * (E - 0.08), -3.88);
      kerb(W + 0.3, 0.16, s * (E + W / 2), 10.88);
      kerb(W + 0.3, 0.16, s * (E + W / 2), -9.28);
      for (const z of [6, -3.4]) {
        box(b, wallMat, W + 0.5, 0.13, 1.7, s * (E + W / 2), 0.02, z);
        for (const e of [-0.6, 0, 0.6]) box(b, pal.stoneDark, W + 0.52, 0.02, 0.03, s * (E + W / 2), 0.14, z + e);
      }
      for (let i = 0; i < 16; i++) sphere(b, pal.salt, 0.1 + rnd() * 0.14, s * (E + (rnd() < 0.5 ? -0.02 : W + 0.02)), 0.07, -9 + rnd() * 19.6, 1.4, 0.6, 1.2, { seg: 7 });
    }
    kerb(E * 2, 0.16, 0, 0.92);
    kerb(E * 2, 0.16, 0, 2.13);
    box(b, wallMat, 2.2, 0.13, 1.5, 0, 0.02, 1.52);
    b.updaters.push((t) => void (brine.uniforms.uTime.value = t));
    const teal = pointLight(b, 0x4fd0c0, 7, 9, -3.1, 0.7, -4);
    const teal2 = pointLight(b, 0x4fd0c0, 7, 9, 3.1, 0.7, 4.6);
    b.updaters.push((t) => {
      teal.intensity = 6.5 + Math.sin(t * 1.7) * 1.2;
      teal2.intensity = 6.5 + Math.sin(t * 1.4 + 2) * 1.2;
    });
    // świece-łódki płynące kanałem
    const boats: Array<{ g: THREE.Group; s: number; o: number }> = [];
    for (let i = 0; i < 6; i++) {
      const g = new THREE.Group();
      g.userData.live = true;
      b.add(g);
      cyl(b, pal.woodPale, 0.13, 0.08, 0.05, 0, 0, 0, { seg: 10, parent: g });
      addCandle(b, pal, 0, 0.05, 0, 0.1, 0.03, g);
      boats.push({ g, s: i % 2 ? 1 : -1, o: i * 3.4 });
    }
    b.updaters.push((t) => {
      for (const q of boats) {
        const k = (t * 0.16 + q.o) % 19.4;
        q.g.position.set(q.s * (E + W / 2 + Math.sin(t * 0.4 + q.o) * 0.22), 0.05 + Math.sin(t * 1.6 + q.o) * 0.008, q.s > 0 ? 10.4 - k : -9 + k);
        // pod kładką płomyk gaśnie
        q.g.visible = ![6, -3.4].some((z) => Math.abs(q.g.position.z - z) < 0.95);
      }
    });
  }

  // ---------------- ołtarz Brata Ignacego (przesunięty do nawy północno-zachodniej, by otworzyć portal katakumb)
  {
    const AX = -8.5;
    const Z = -11.5;
    for (let i = 0; i < 3; i++) box(b, i % 2 ? ribMat : wallMat, 4.8 - i * 0.6, 0.15, 3.0 - i * 0.55, AX, i * 0.15, Z - 0.1 - i * 0.25);
    box(b, pal.salt, 2.8, 0.92, 0.95, AX, 0.45, Z - 0.35);
    box(b, ribMat, 3.2, 0.13, 1.2, AX, 1.37, Z - 0.35);
    for (const x of [-0.94, 0, 0.94]) meshAt(b, ogiveFrame(0.5, 0.36, 0.3, 0.07, 0.05), ribMat, AX + x, 0.52, Z + 0.12);
    box(b, pal.velvetDark, 0.9, 0.02, 1.24, AX, 1.5, Z - 0.35);
    box(b, pal.velvetDark, 0.9, 0.55, 0.02, AX, 0.96, Z + 0.27);
    // tablica paktu
    meshAt(b, ogiveFrame(3.0, 2.2, 1.8, 0.28, 0.36), pal.salt, AX, 1.0, -hd + 0.02);
    const pact = signTexture(
      [{ text: 'ODDANO RZECE', size: 58 }, { text: '14 XI 1947', size: 72, color: '#f0c97e' }, { text: 'imiona zamiast ciał', size: 34, italic: true, weight: '400' }, { text: 'żeby woda pamiętała', size: 34, italic: true, weight: '400' }, { text: 'a my zapomnieli', size: 34, italic: true, weight: '400' }],
      { w: 768, h: 512, bg: '#2a241d', color: '#cbbd9d' },
    );
    paintSign(b, pact, 2.5, 1.66, AX, 3.56, -hd + 0.1);
    for (let i = 0; i < 15; i++) {
      const a = (i / 14) * Math.PI;
      const h = 0.7 + rnd() * 1.2;
      cyl(b, pal.salt, 0.02, 0.11 + rnd() * 0.09, h, AX + Math.cos(a) * (1.85 + h * 0.34), 3.3 + Math.sin(a) * (1.85 + h * 0.34) - h * 0.5, -hd + 0.3, { seg: 6, rz: -Math.cos(a) * 1.15, rx: 0.25 });
    }
    // krzyż z belek zatopionej nawy
    box(b, pal.woodDark, 0.14, 1.12, 0.12, AX, 1.5, Z - 0.65);
    box(b, pal.woodDark, 0.72, 0.13, 0.12, AX, 2.2, Z - 0.65);
    // księga imion
    for (const s of [-1, 1]) planeMesh(b, paintMaterial(bookPageTexture(s < 0 ? 'left' : 'right'), false), 0.36, 0.48, AX + s * 0.18, 1.64, Z + 0.02, { rx: -1.15, ry: 0 });
    box(b, pal.velvetRed, 0.8, 0.06, 0.52, AX, 1.52, Z + 0.02, { rx: 0.42 });
    const flames: Array<{ m: THREE.Mesh; s: number }> = [];
    const spots: Array<[number, number, number]> = [];
    for (let i = 0; i < 12; i++) spots.push([AX + (i < 6 ? -1.4 + i * 0.16 : 0.6 + (i - 6) * 0.16), 1.5, Z - 0.1 - (i % 3) * 0.24]);
    for (const s of [-1, 1]) for (let i = 0; i < 9; i++) spots.push([AX + s * (1.95 + (i % 3) * 0.18), i < 5 ? 0.15 : 0, -10.05 + (i % 5) * 0.2 - (i < 5 ? 0.5 : 0)]);
    for (const [x, y, z] of spots) flames.push({ m: addCandle(b, pal, x, y, z, 0.14 + rnd() * 0.34, 0.032).flame, s: rnd() * 20 });
    for (const f of flames) f.m.userData.live = true;
    const altar = pointLight(b, 0xffb35e, 26, 13, AX, 2.6, Z + 1.3);
    b.updaters.push((t) => {
      for (const f of flames) f.m.scale.set(0.8 + Math.sin(t * 9 + f.s) * 0.06, 1.75 + Math.sin(t * 11.3 + f.s) * 0.2 + Math.sin(t * 5.1 + f.s * 2) * 0.14, 0.8);
      altar.intensity = 26 * (0.94 + 0.06 * Math.sin(t * 9.7) + 0.04 * Math.sin(t * 4.3 + 1));
    });
    b.collider(AX - 2.45, AX + 2.45, -hd, -10.0);
  }

  // kadzielnica pod sklepieniem i ciepłe światło naw bocznych
  {
    const g = new THREE.Group();
    g.position.set(0, H - 0.3, 5.9);
    g.userData.live = true;
    b.add(g);
    for (let i = 0; i < 3; i++) cyl(b, pal.brassDark, 0.012, 0.012, 3.6, Math.cos(i * 2.094) * 0.1, -3.6, Math.sin(i * 2.094) * 0.1, { seg: 5, parent: g });
    cyl(b, pal.brass, 0.1, 0.24, 0.2, 0, -3.72, 0, { seg: 14, parent: g });
    cyl(b, pal.brass, 0.26, 0.14, 0.24, 0, -3.98, 0, { seg: 14, parent: g });
    sphere(b, glowMaterial(0xff9a48), 0.11, 0, -3.74, 0, 1.5, 0.6, 1.5, { seg: 10, parent: g });
    const l = pointLight(b, 0xffa858, 13, 11, 0, -3.7, 0);
    g.add(l);
    b.updaters.push((t) => {
      g.rotation.z = Math.sin(t * 0.95) * 0.16;
      g.rotation.x = Math.cos(t * 0.95 * 0.7) * 0.05;
    });
    for (const [x, z] of [[-9.6, 6.4], [9.6, 5.2], [-9.6, -5.2], [9.4, -4.6]]) pointLight(b, 0xff9c4c, 15, 11, x, 2.6, z);
  }
  // kamienne ławy, posągi płaczek, sople soli
  for (const [x, z] of [[-8.4, 1.3], [8.4, 1.3], [-8.4, 10.4], [8.4, 10.4]]) {
    box(b, wallMat, 2.2, 0.12, 0.6, x, 0.42, z);
    for (const e of [-0.8, 0.8]) box(b, pal.stoneDark, 0.26, 0.42, 0.5, x + e, 0, z);
    b.colliderAt(x, z, 2.2, 0.6);
  }
  const robe = new THREE.LatheGeometry([[0.42, 0], [0.38, 0.15], [0.27, 0.65], [0.23, 1.0], [0.28, 1.26], [0.19, 1.46], [0.11, 1.53], [0.15, 1.66], [0.11, 1.82], [0.001, 1.9]].map(([r, y]) => new THREE.Vector2(r, y)), 16);
  for (const s of [-1, 1]) {
    box(b, wallMat, 0.95, 0.6, 0.95, s * 4.3, 0, 11.6);
    meshAt(b, robe, pal.salt, s * 4.3, 0.6, 11.6);
    for (const e of [-1, 1]) box(b, pal.salt, 0.11, 0.5, 0.13, s * 4.3 + e * 0.13, 1.3, 11.6 - 0.23, { rx: 0.7, rz: e * -0.3 });
    sphere(b, pal.stoneDark, 0.09, s * 4.3, 2.27, 11.51, 1, 1.25, 1);
    b.colliderAt(s * 4.3, 11.6, 0.95, 0.95);
  }
  for (let i = 0; i < 34; i++) {
    const x = (rnd() * 2 - 1) * (hw - 0.8);
    const z = (rnd() * 2 - 1) * (hd - 0.8);
    const h = 0.3 + rnd() * 0.9;
    cyl(b, pal.salt, 0.07 + rnd() * 0.05, 0.004, h, x, H - 1.1 - h - rnd(), z, { seg: 6 });
  }
  for (const [x, z, r] of [[-11, 11.6, 1.2], [11, -11.4, 1.0], [-11.1, -11.5, 1.3], [11.1, 11.9, 0.9]]) saltDrift(b, pal.salt, x, z, r);
  if (lab) appendTunnelLabyrinth(b, pal, lab);
  mergeStatic(b);
  return { group: b.group, colliders: b.colliders, bounds: lab?.bounds, update: (t) => b.updaters.forEach((fn) => fn(t)) };
}

/* -------------------------------------------------------------------------- */
/*  13. ARCHIWUM OBIEKTU 04 — centrum nagrań z 1987 r.                         */
/* -------------------------------------------------------------------------- */

/** Bursztynowe kineskopy: przebieg, widmo, tekst dalekopisu lub obraz sonaru, zależnie od `aKind`. */
function crtMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: /* glsl */ `
attribute vec2 aKind;
varying vec2 vUv;
varying vec2 vKind;
void main() {
  vUv = uv;
  vKind = aKind;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0);
}`,
    fragmentShader: /* glsl */ `
uniform float uTime;
varying vec2 vUv;
varying vec2 vKind;
float h(float n) { return fract(sin(n * 91.7) * 4358.5); }
float h2(vec2 p) { return h(p.x + p.y * 57.31); }
void main() {
  // wypukly luminofor
  vec2 p = vUv * 2.0 - 1.0;
  p *= 1.0 + dot(p, p) * 0.06;
  float mask = smoothstep(1.02, 0.94, max(abs(p.x), abs(p.y)));
  float t = uTime + vKind.y * 37.0;
  float v = 0.0;
  if (vKind.x < 0.5) {
    float env = 0.35 + 0.35 * sin(t * 0.7) * sin(t * 1.9 + 1.0);
    float y = sin(p.x * 9.0 + t * 5.0) * sin(p.x * 23.0 - t * 7.0) * env * (1.0 - p.x * p.x);
    v = 0.016 / (abs(p.y - y) + 0.012) + 0.22 * step(0.97, abs(fract(p.x * 4.0 + 0.5) * 2.0 - 1.0)) + 0.22 * step(0.97, abs(fract(p.y * 3.0 + 0.5) * 2.0 - 1.0));
  } else if (vKind.x < 1.5) {
    float c = floor((p.x * 0.5 + 0.5) * 18.0);
    float lvl = 0.25 + 0.65 * abs(sin(t * (0.8 + h(c)) + c * 1.7) * h(c + floor(t * 3.0) * 0.13));
    float y = p.y * 0.5 + 0.5;
    v = step(y, lvl) * step(0.22, fract((p.x * 0.5 + 0.5) * 18.0)) * step(0.3, fract(y * 16.0)) * 0.9;
  } else if (vKind.x < 2.5) {
    vec2 g = vec2((p.x * 0.5 + 0.5) * 30.0, (p.y * 0.5 + 0.5) * 13.0 - floor(t * 1.4));
    vec2 c = floor(g);
    vec2 f = fract(g);
    float used = step(c.x, 4.0 + h(c.y) * 25.0) * step(0.18, h2(c * 1.31));
    float px = step(0.45, h2(floor(f * vec2(4.0, 5.0)) + c * 7.0));
    v = used * px * step(0.12, f.x) * step(f.x, 0.88) * step(0.2, f.y) * step(f.y, 0.86) * 0.85;
  } else {
    float r = length(p);
    float a = atan(p.y, p.x);
    float sweep = fract((a - t * 1.1) / 6.2832);
    v = exp(-sweep * 7.0) * step(r, 0.92) * 0.55 + 0.35 * smoothstep(0.02, 0.0, abs(fract(r * 3.4) - 0.5) / 3.4) + 0.6 * smoothstep(0.02, 0.0, abs(r - 0.92));
    v += smoothstep(0.07, 0.0, distance(p, vec2(0.34, 0.28))) * exp(-fract((0.69 - t * 1.1) / 6.2832) * 3.0) * 1.6;
  }
  v = min(v, 1.7) * (0.80 + 0.20 * sin(vUv.y * 420.0)) + 0.055;
  v *= 0.93 + 0.07 * sin(t * 47.0);
  float band = (fract(vUv.y + t * 0.13) - 0.5) * 9.0;
  v += 0.10 * exp(-band * band);
  gl_FragColor = vec4(vec3(1.35, 0.62, 0.11) * v * mask + vec3(0.02, 0.012, 0.004), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  });
}

/** Czoło stojaka magnetofonowego: głowice, wskaźniki VU, klawisze, etykiety. */
function recorderFace(rnd: Rng): THREE.CanvasTexture {
  const t = canvasTexture(512, 1024, (ctx, w, h) => {
    ctx.fillStyle = '#6b7270';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 1400; i++) {
      ctx.fillStyle = rnd() < 0.5 ? 'rgba(20,24,22,0.06)' : 'rgba(235,240,230,0.05)';
      ctx.fillRect(rnd() * w, rnd() * h, 2 + rnd() * 30, 1 + rnd() * 2);
    }
    const panel = (y: number, ph: number, c: string): void => {
      ctx.fillStyle = '#23282a';
      ctx.fillRect(14, y, w - 28, ph);
      ctx.fillStyle = c;
      ctx.fillRect(20, y + 6, w - 40, ph - 12);
      ctx.fillStyle = '#c9c6b4';
      for (const [x, yy] of [[30, y + 16], [w - 30, y + 16], [30, y + ph - 16], [w - 30, y + ph - 16]]) ctx.fillRect(x - 4, yy - 4, 8, 8);
    };
    panel(14, 430, '#8b928d');
    panel(456, 210, '#4b5250');
    panel(678, 332, '#5c6461');
    // mostek głowic
    ctx.fillStyle = '#2b2f30';
    ctx.fillRect(150, 330, 212, 84);
    ctx.fillStyle = '#c0c4bd';
    for (let i = 0; i < 4; i++) ctx.fillRect(168 + i * 48, 346, 32, 52);
    // wskaźniki VU
    for (let i = 0; i < 2; i++) {
      const x = 50 + i * 222;
      ctx.fillStyle = '#f0d9a0';
      ctx.fillRect(x, 480, 190, 104);
      ctx.strokeStyle = '#2b1c10';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(x + 95, 590, 82, Math.PI * 1.2, Math.PI * 1.8);
      ctx.stroke();
      ctx.strokeStyle = '#a8341f';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(x + 95, 590, 82, Math.PI * 1.66, Math.PI * 1.8);
      ctx.stroke();
      ctx.fillStyle = '#2b1c10';
      ctx.font = '700 24px Arial';
      ctx.fillText('VU', x + 80, 572);
    }
    ['#a8341f', '#c9c6b4', '#c9c6b4', '#c9c6b4', '#4d6a4a'].forEach((c, i) => {
      ctx.fillStyle = c;
      ctx.fillRect(56 + i * 82, 606, 64, 38);
    });
    for (let r = 0; r < 4; r++) for (let i = 0; i < 9; i++) {
      ctx.fillStyle = '#1d2021';
      ctx.beginPath();
      ctx.arc(70 + i * 46, 740 + r * 62, 13, 0, 7);
      ctx.fill();
      ctx.strokeStyle = '#c9c6b4';
      ctx.lineWidth = 3;
      const a = rnd() * 6;
      ctx.beginPath();
      ctx.moveTo(70 + i * 46, 740 + r * 62);
      ctx.lineTo(70 + i * 46 + Math.cos(a) * 12, 740 + r * 62 + Math.sin(a) * 12);
      ctx.stroke();
    }
    ctx.fillStyle = '#e4dcc0';
    ctx.fillRect(140, 956, 232, 34);
    ctx.fillStyle = '#1d2021';
    ctx.font = '700 22px "Courier New", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('ZAPIS CIĄGŁY 1947–', w / 2, 980);
  });
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

/** Szpula o promieniu 1 w płaszczyźnie XY: aluminiowa tarcza z trzema oknami. */
function reelGeometry(): { disc: THREE.BufferGeometry; tape: THREE.BufferGeometry } {
  const s = new THREE.Shape();
  s.absarc(0, 0, 1, 0, Math.PI * 2, false);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const hole = new THREE.Path();
    hole.absarc(0, 0, 0.86, a + 0.24, a + 1.72, false);
    hole.absarc(0, 0, 0.34, a + 1.5, a + 0.46, true);
    hole.closePath();
    s.holes.push(hole);
  }
  const pin = new THREE.Path();
  pin.absarc(0, 0, 0.09, 0, Math.PI * 2, true);
  s.holes.push(pin);
  return {
    disc: new THREE.ExtrudeGeometry(s, { depth: 0.035, bevelEnabled: false, curveSegments: 24 }).translate(0, 0, 0.12),
    tape: new THREE.CylinderGeometry(1, 1, 0.11, 32).rotateX(Math.PI / 2).translate(0, 0, 0.06),
  };
}

function buildBunkerArchive(def: InteriorDef): InteriorSceneHandle {
  const b = new Builder(1987);
  const pal = makePalette();
  const rnd = b.rnd;
  const H = def.height;
  const floorMat = dressPainted(new THREE.MeshStandardMaterial({ map: tileTexture(rnd, 8, 8, ['#4d5a50', '#556258', '#48544b', '#5b675b', '#505c56'], '#23291f', 3.4, 2.9, 512, 512), roughness: 0.42 }), 'concrete', 0.8);
  const wallMat = dressPainted(new THREE.MeshStandardMaterial({ map: concreteTexture(rnd, '#8b897e', 4, 1.4), roughness: 0.96 }), 'concrete');
  const ceilMat = dressPainted(new THREE.MeshStandardMaterial({ map: concreteTexture(rnd, '#5d5c56', 4, 3.4), roughness: 0.98 }), 'concrete');
  const olive = dress(new THREE.MeshStandardMaterial({ color: 0x566050, roughness: 0.6 }), 'plaster', 0.5);
  const cabinet = dress(new THREE.MeshStandardMaterial({ color: 0x59625f, roughness: 0.5, metalness: 0.35 }), 'metal', 0.7);
  const cable = new THREE.MeshStandardMaterial({ color: 0x17191a, roughness: 0.65 });
  const lab = INTERIOR_LABYRINTHS.archiwum_obiektu_04;
  const sh = buildShell(b, def, { floorMat, wallMat, ceilMat, wallT: 0.6, doorW: 2.6, doorH: 2.9, northPortalW: lab?.portalWidth, northPortalH: 3.6, beam: { mat: pal.concreteDark, along: 'x', spacing: 4.4, w: 0.5, h: 0.42 } });
  const { hw, hd } = sh;
  buildExit(b, sh, { label: 'ŚLUZA — WYJŚCIE', frameMat: pal.rustDark, glowColor: 0xffc987, intensity: 16, labelBg: '#4a1712', labelFg: '#f4e6c4', labelW: 2.2 });
  b.add(new THREE.HemisphereLight(0xc3cfc5, 0x4a4336, 1.0));

  // lamperia z oliwnej farby olejnej i żółty pas bezpieczeństwa (z przerwą na portal północny)
  const npHalf = (lab?.portalWidth ?? 0) / 2;
  for (const s of [-1, 1]) {
    box(b, olive, 0.04, 1.5, hd * 2, s * (hw - 0.02), 0, 0);
    box(b, pal.brassDark, 0.05, 0.05, hd * 2, s * (hw - 0.025), 1.5, 0);
    box(b, olive, hw - 1.4, 1.5, 0.04, s * (hw / 2 + 0.7), 0, hd - 0.02);
    if (npHalf > 0) {
      box(b, olive, hw - npHalf, 1.5, 0.04, s * ((hw + npHalf) / 2), 0, -hd + 0.02);
    }
  }
  if (npHalf <= 0) box(b, olive, hw * 2, 1.5, 0.04, 0, 0, -hd + 0.02);
  const stripe = new THREE.MeshStandardMaterial({ color: 0xc79a2c, roughness: 0.7 });
  for (const s of [-1, 1]) box(b, stripe, 0.09, 0.006, 14.5, s * 3.6, 0.002, 0.6);
  box(b, stripe, 7.29, 0.006, 0.09, 0, 0.002, -6.65);

  // ---------------- szpule: wspólne instancje dla wszystkich magnetofonów
  interface Reel { x: number; y: number; z: number; ry: number; r: number; tape: number; speed: number; phase: number }
  const reels: Reel[] = [];
  const reel = (x: number, y: number, z: number, ry: number, r: number, tape: number, speed: number): void => void reels.push({ x, y, z, ry, r, tape, speed, phase: rnd() * 6 });
  const leds: Array<{ m: THREE.Matrix4; c: THREE.Color; s: number }> = [];
  const led = (x: number, y: number, z: number, c: number): void => void leds.push({ m: matrixAt(x, y, z), c: new THREE.Color(c), s: rnd() * 10 });

  // ---------------- ściany magnetofonów szpulowych
  const face = recorderFace(rnd);
  const faceMat = new THREE.MeshStandardMaterial({ map: face, roughness: 0.55, metalness: 0.25, emissive: 0xffffff, emissiveMap: face, emissiveIntensity: 0.07 });
  const rack = (x: number, z: number, ry: number): void => {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = ry;
    b.add(g);
    const p = { parent: g };
    box(b, pal.ironDark, 1.16, 0.12, 0.72, 0, 0, 0, p);
    box(b, cabinet, 1.2, 2.32, 0.76, 0, 0.12, 0, p);
    box(b, pal.steel, 1.24, 0.07, 0.8, 0, 2.44, 0, p);
    planeMesh(b, faceMat, 1.12, 2.24, 0, 1.24, 0.386, p);
    for (const e of [-1, 1]) {
      box(b, pal.steelLight, 0.03, 0.5, 0.06, e * 0.54, 0.7, 0.42, p);
      const c = Math.cos(ry);
      const s = Math.sin(ry);
      const lx = e * 0.275;
      reel(x + lx * c + 0.4 * s, 2.0, z - lx * s + 0.4 * c, ry, 0.25, e < 0 ? 0.55 + rnd() * 0.35 : 0.45 + rnd() * 0.4, 1.3 + rnd() * 1.1);
    }
    const c = Math.cos(ry);
    const s = Math.sin(ry);
    for (let i = 0; i < 4; i++) {
      const lx = -0.36 + i * 0.09;
      led(x + lx * c + 0.4 * s, 1.52, z - lx * s + 0.4 * c, i === 0 ? 0xff3a20 : i === 3 ? 0x6fe06a : 0xffb02e);
    }
  };
  for (let i = 0; i < 9; i++) rack(hw - 0.42, -9.6 + i * 1.3, -Math.PI / 2);
  for (let i = 0; i < 6; i++) rack(4.7 + i * 1.3, -hd + 0.42, 0);
  b.collider(hw - 0.86, hw, -hd, 1.5);
  b.collider(4.05, hw, -hd, -hd + 0.86);
  // wolnostojący rząd w głębi sali
  for (let i = 0; i < 4; i++) {
    rack(6.0 + i * 1.3, -4.62, 0);
    rack(6.0 + i * 1.3, -5.38, Math.PI);
  }
  b.collider(5.36, 10.54, -5.8, -4.2);

  // ---------------- Centralny Magnetofon 1947 (przesunięty na zachód od portalu sektora 04)
  {
    const MX = -6.2;
    const Z = -hd + 0.6;
    box(b, pal.ironDark, 6.6, 0.2, 1.2, MX, 0, Z);
    box(b, cabinet, 6.4, 4.5, 0.95, MX, 0.2, Z - 0.05);
    for (const s of [-1, 1]) {
      box(b, pal.brassDark, 0.16, 4.5, 1.05, MX + s * 3.2, 0.2, Z);
      cyl(b, pal.ironDark, 1.38, 1.38, 0.08, MX + s * 1.62, 3.05, Z + 0.4, { seg: 40, rx: Math.PI / 2 });
      meshAt(b, new THREE.TorusGeometry(1.38, 0.05, 8, 44), pal.brass, MX + s * 1.62, 3.09, Z + 0.45);
      reel(MX + s * 1.62, 3.09, Z + 0.47, 0, 1.22, s < 0 ? 0.86 : 0.6, 0.55);
    }
    for (const y of [0.24, 1.62, 4.6]) box(b, pal.brass, 6.5, 0.07, 1.06, MX, y, Z);
    // głowica, rolki i biegnąca taśma
    box(b, pal.steel, 0.9, 0.5, 0.3, MX, 1.78, Z + 0.52);
    const tapeMat = new THREE.MeshStandardMaterial({ color: 0x4a2a1a, roughness: 0.3, metalness: 0.2 });
    for (const s of [-1, 1]) {
      cyl(b, pal.chrome, 0.1, 0.1, 0.22, MX + s * 0.78, 1.83, Z + 0.6, { seg: 16, rx: Math.PI / 2 });
      const dx = s * 0.95 - s * 2.5;
      box(b, tapeMat, Math.hypot(1.6, 0.4), 0.012, 0.12, MX + s * 1.6, 1.92, Z + 0.62, { rz: Math.atan2(-0.42 * s, dx) });
    }
    box(b, tapeMat, 1.6, 0.012, 0.12, MX, 1.84, Z + 0.72);
    paintSign(b, signTexture(['CENTRALNY MAGNETOFON', { text: '1947', color: '#f0c97e' }], { w: 768, h: 200, bg: '#1c1f1e', color: '#d8cba4', border: '#b08d3c', font: 'Arial, sans-serif' }), 3.4, 0.82, MX, 5.12, Z + 0.3);
    for (const s of [-1, 1]) box(b, pal.brassDark, 0.08, 0.95, 0.08, MX + s * 1.5, 4.6, Z + 0.22);
    // lampy elektronowe za kratką
    const tube = glowMaterial(0xff9a3c);
    for (let i = 0; i < 11; i++) {
      const x = MX - 2.6 + i * 0.52;
      cyl(b, pal.ironDark, 0.09, 0.1, 0.1, x, 0.5, Z + 0.52, { seg: 12 });
      cyl(b, pal.glass, 0.08, 0.08, 0.34, x, 0.6, Z + 0.52, { seg: 12 });
      cyl(b, tube, 0.022, 0.022, 0.22, x, 0.64, Z + 0.52, { seg: 6 });
      sphere(b, pal.glass, 0.08, x, 0.94, Z + 0.52, 1, 0.8, 1, { seg: 10 });
    }
    box(b, pal.brassDark, 6.0, 0.05, 0.42, MX, 0.44, Z + 0.5);
    // zegary i przełączniki
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
      const x = MX + s * (0.82 + i * 0.76);
      cyl(b, pal.brass, 0.17, 0.17, 0.05, x, 1.24, Z + 0.45, { seg: 20, rx: Math.PI / 2 });
      cyl(b, glowMaterial(0xf2d9a0, 0.92), 0.14, 0.14, 0.06, x, 1.24, Z + 0.45, { seg: 20, rx: Math.PI / 2 });
      box(b, pal.ironDark, 0.015, 0.11, 0.01, x + 0.02, 1.28, Z + 0.49, { rz: 0.6 - i * 0.5 });
    }
    b.collider(MX - 3.35, MX + 3.35, -hd, Z + 0.72);
    const heart = pointLight(b, 0xffa04a, 15, 9, MX, 1.4, Z + 1.5);
    b.updaters.push((t) => {
      const beat = Math.pow(Math.max(0, Math.sin(t * 2.2)), 6);
      heart.intensity = 13 + beat * 7;
      tube.color.setRGB(1.2 + beat * 0.9, 0.55 + beat * 0.4, 0.2);
    });
  }

  // ---------------- ściana i pulpity bursztynowych monitorów
  const screens: THREE.Matrix4[] = [];
  const kinds: number[] = [];
  const screen = (x: number, y: number, z: number, ry: number, w: number, h: number, kind: number, rx = 0): void => {
    screens.push(matrixAt(x, y, z, ry, w, h, 1, rx));
    kinds.push(kind, rnd());
  };
  const monitor = (x: number, y: number, z: number, ry: number, kind: number, s = 1): void => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = ry;
    b.add(g);
    const p = { parent: g };
    box(b, cabinet, 0.86 * s, 0.7 * s, 0.42 * s, 0, 0, 0, p);
    box(b, pal.black, 0.56 * s, 0.5 * s, 0.3 * s, 0, 0.1 * s, -0.32 * s, p);
    box(b, pal.black, 0.72 * s, 0.56 * s, 0.03, 0, 0.09 * s, 0.205 * s, p);
    for (let i = 0; i < 3; i++) cyl(b, pal.steelLight, 0.022 * s, 0.022 * s, 0.03, (0.18 + i * 0.09) * s, 0.02 * s, 0.215 * s, { seg: 8, rx: Math.PI / 2, ...p });
    const n = 0.225 * s;
    screen(x + Math.sin(ry) * n, y + 0.37 * s, z + Math.cos(ry) * n, ry, 0.66 * s, 0.5 * s, kind);
  };
  {
    const x = -hw + 0.55;
    box(b, pal.steel, 0.7, 0.1, 5.6, x, 0.9, 6.4);
    box(b, cabinet, 0.6, 0.9, 5.5, x, 0, 6.4);
    for (let r = 0; r < 3; r++) for (let c = 0; c < 5; c++) monitor(x - 0.12, 1.0 + r * 0.76, 4.2 + c * 1.1, Math.PI / 2, (r * 2 + c) % 4, 1.06);
    box(b, pal.steel, 0.7, 0.08, 5.7, x - 0.1, 3.3, 6.4);
    paintSign(b, signTexture(['NASŁUCH KORYTA — 15 KANAŁÓW'], { w: 768, h: 90, bg: '#22302b', color: '#e6d6a4', font: 'Arial, sans-serif', noise: false }), 3.4, 0.4, -hw + 0.1, 3.72, 6.4, Math.PI / 2);
    b.collider(-hw, x + 0.42, 3.55, 9.25);
    // pulpit operatora
    const px = -9.4;
    box(b, pal.steel, 0.95, 0.07, 3.6, px, 0.78, 6.4);
    box(b, cabinet, 0.75, 0.78, 3.4, px, 0, 6.4);
    box(b, cabinet, 0.5, 0.16, 3.4, px - 0.12, 0.85, 6.4, { rz: -0.28 });
    for (let i = 0; i < 46; i++) cyl(b, i % 5 ? pal.ceramic : pal.rust, 0.024, 0.024, 0.05, px + 0.2 - (i % 4) * 0.12, 0.88 + (i % 4) * 0.035, 4.85 + Math.floor(i / 4) * 0.28, { seg: 8 });
    for (let i = 0; i < 9; i++) led(px + 0.34, 0.9, 4.95 + i * 0.36, i % 3 ? 0xffb02e : 0x6fe06a);
    b.colliderAt(px, 6.4, 1.0, 3.6);
    for (const z of [5.4, 7.4]) addChair(b, pal, px + 1.05, z, -Math.PI / 2, pal.fabric);
    pointLight(b, 0xffa437, 17, 9, -10.6, 2.1, 6.4);
  }

  // ---------------- szafy akt i regały
  for (let i = 0; i < 7; i++) addFilingCabinet(b, pal, -hw + 0.4, -9.9 + i * 0.86, Math.PI / 2, { openDrawer: i === 3 ? 3 : undefined, drawers: 5, h: 2.1 });
  for (let i = 0; i < 2; i++) addFilingCabinet(b, pal, -11.4 + i * 0.86, -hd + 0.4, 0, { drawers: 5, h: 2.1 });
  for (let i = 0; i < 9; i++) box(b, i % 3 ? pal.sepia : pal.paperOld, 0.5, 0.2 + rnd() * 0.24, 0.42, i < 7 ? -hw + 0.4 : -11.4 + (i - 7) * 0.86, 2.22, i < 7 ? -9.9 + i * 0.86 : -hd + 0.4, { ry: rnd() * 0.4 });
  addArchiveShelf(b, pal, -8.2, -1.7, 5.2, 0, 4041);
  addArchiveShelf(b, pal, -8.2, -2.25, 5.2, Math.PI, 4042);
  addArchiveShelf(b, pal, -8.2, 1.35, 5.2, Math.PI, 4043);
  paintSign(b, signTexture(['TOM IV — W UŻYCIU'], { w: 512, h: 96, bg: '#d9cfae', color: '#6e1f16', border: '#6e1f16', font: '"Courier New", monospace' }), 1.4, 0.26, -8.2, 3.2, -2.52, Math.PI);

  // ---------------- stół doktor Krystyny
  {
    const z = -1.9;
    addTable(b, pal, 0, z, 2.8, 1.25, 0.73, pal.woodMid, pal.woodDark, { collide: false });
    addDeskLamp(b, pal, -1.05, 0.8, z - 0.3, 0.6, 11);
    box(b, pal.velvetRed, 0.92, 0.03, 0.62, 0.05, 0.81, z + 0.05, { ry: 0.06 });
    const page = (title: string, rows: string[]): THREE.CanvasTexture => signTexture(
      [{ text: title, size: 42, color: '#6e1f16' }, ...rows.map((text) => ({ text, size: 30, weight: '400' }))],
      { w: 480, h: 640, bg: '#ddd2b0', color: '#2b2118', font: '"Courier New", monospace' },
    );
    const pages = [
      page('REJESTR NAGRAŃ', ['14 XI 1947  szpula 1', 'głosy: cała wieś', '14 XI 1979  szpula 2', 'głos: T. Wójcik', '14 XI 1987  szpula 3', 'głos: ______']),
      page('UWAGI', ['wieś: makieta 1:1', 'rzeka: prawdziwa', 'zapis: ciągły', 'odsłuch: zakazany', '', 'dr K.']),
    ];
    pages.forEach((tex, i) => planeMesh(b, paintMaterial(tex, false), 0.42, 0.56, 0.05 + (i * 2 - 1) * 0.215, 0.855, z + 0.05, { rx: -Math.PI / 2, rz: 0.06 }));
    cyl(b, pal.brass, 0.012, 0.012, 0.24, 0.62, 0.875 - 0.12, z + 0.18, { seg: 6, rz: 1.4, ry: 0.6 });
    for (let i = 0; i < 5; i++) box(b, i % 2 ? pal.sepia : pal.paperOld, 0.34, 0.045, 0.46, 1.02 + rnd() * 0.05, 0.8 + i * 0.047, z - 0.25, { ry: rnd() * 0.3 - 0.15 });
    cyl(b, pal.ceramic, 0.055, 0.045, 0.1, -0.62, 0.8, z + 0.3, { seg: 14 });
    cyl(b, new THREE.MeshStandardMaterial({ color: 0x5c2c10, roughness: 0.2 }), 0.048, 0.048, 0.01, -0.62, 0.885, z + 0.3, { seg: 14 });
    const steam = new THREE.Sprite(new THREE.SpriteMaterial({ map: radialGlowTexture('rgba(255,255,255,0.7)'), color: 0xd8d0c0, transparent: true, opacity: 0.16, depthWrite: false }));
    b.add(steam);
    b.updaters.push((t) => {
      const k = (t * 0.35) % 1;
      steam.position.set(-0.62 + Math.sin(t * 1.1) * 0.02, 0.95 + k * 0.3, z + 0.3);
      steam.scale.set(0.09 + k * 0.1, 0.2 + k * 0.2, 1);
      steam.material.opacity = 0.2 * Math.sin(k * Math.PI);
    });
    addChair(b, pal, 0.1, z - 1.05, 0, pal.fabric);
    b.colliderAt(0, z, 2.85, 1.3);
    const lamp = addHangingBulb(b, pal, 0, z, H - 0.42, 2.3, { intensity: 20, distance: 11, color: 0xffc98a, shadeR: 0.42, sway: 0.012 });
    lamp.pivot.userData.live = true;
  }

  // ---------------- magnetofon Szmaragd 1979 na biurku dyrektora
  {
    const x = 8.2;
    const z = 3.95;
    addTable(b, pal, x, z, 2.5, 0.95, 0.71, pal.wood, pal.woodDark, { collide: false });
    const emerald = dress(new THREE.MeshStandardMaterial({ color: 0x1f6b4e, roughness: 0.35, metalness: 0.15 }), 'metal', 0.4);
    box(b, emerald, 1.25, 0.24, 0.62, x, 0.78, z, {});
    box(b, pal.steelLight, 1.18, 0.02, 0.56, x, 1.02, z);
    const flat: Array<[THREE.Group, number]> = [];
    const rg = reelGeometry();
    for (const s of [-1, 1]) {
      const g = new THREE.Group();
      g.position.set(x + s * 0.31, 1.04, z - 0.05);
      g.rotation.order = 'YXZ';
      g.rotation.x = -Math.PI / 2;
      g.userData.live = true;
      b.add(g);
      const inner = new THREE.Group();
      inner.scale.set(0.24, 0.24, 0.35);
      g.add(inner);
      meshAt(b, rg.disc, pal.chrome, 0, 0, 0, { parent: inner });
      const tape = meshAt(b, rg.tape, pal.rustDark, 0, 0, 0, { parent: inner });
      tape.scale.set(s < 0 ? 0.8 : 0.45, s < 0 ? 0.8 : 0.45, 1);
      flat.push([inner, 1.7]);
    }
    b.updaters.push((t) => flat.forEach(([g, v]) => void (g.rotation.z = -t * v)));
    paintSign(b, signTexture([{ text: 'SZMARAGD · 1979', color: '#e9d9a4' }], { w: 384, h: 64, bg: '#123a2c', noise: false }), 0.62, 0.1, x, 0.9, z - 0.316, Math.PI);
    paintSign(b, signTexture(['T. WÓJCIK — 14 XI 1979', 'licznik: 0000'], { w: 384, h: 110, bg: '#ded3b2', color: '#3a2416', font: '"Courier New", monospace' }), 0.5, 0.15, x + 0.94, 0.802, z - 0.1, 0, undefined, -Math.PI / 2);
    addDeskLamp(b, pal, x - 1.0, 0.78, z + 0.1, 2.4, 9);
    b.colliderAt(x, z, 2.55, 1.0);
  }

  // ---------------- szklana budka obserwacyjna
  {
    const x0 = 5.6;
    const z0 = 6.1;
    const xm = (x0 + hw) / 2;
    const zm = (z0 + hd) / 2;
    const wx = hw - x0;
    const wz = hd - z0;
    box(b, pal.concreteDark, wx, 0.95, 0.18, xm, 0, z0);
    box(b, pal.concreteDark, 0.18, 0.95, wz, x0, 0, zm);
    box(b, pal.steel, wx + 0.1, 0.1, 0.26, xm, 0.95, z0);
    box(b, pal.steel, 0.26, 0.1, wz + 0.1, x0, 0.95, zm);
    box(b, pal.steel, wx + 0.3, 0.2, 0.3, xm, 3.1, z0);
    box(b, pal.steel, 0.3, 0.2, wz + 0.3, x0, 3.1, zm);
    box(b, pal.concreteDark, wx + 0.2, 0.12, wz + 0.2, xm, 3.3, zm);
    for (let i = 0; i <= 5; i++) box(b, pal.steel, 0.08, 2.1, 0.12, x0 + (i / 5) * wx, 1.0, z0);
    for (let i = 0; i <= 3; i++) box(b, pal.steel, 0.12, 2.1, 0.08, x0, 1.0, z0 + (i / 3) * wz);
    const pane = new THREE.MeshStandardMaterial({ color: 0xffc98a, roughness: 0.06, metalness: 0.2, transparent: true, opacity: 0.13, depthWrite: false, side: THREE.DoubleSide });
    planeMesh(b, pane, wx, 2.1, xm, 2.05, z0);
    planeMesh(b, pane, wz, 2.1, x0, 2.05, zm, { ry: Math.PI / 2 });
    // wnętrze: konsoleta, mikrofon, zastygły dyżur
    box(b, cabinet, wx - 1.2, 0.8, 0.6, xm + 0.1, 0, z0 + 0.75);
    box(b, pal.steel, wx - 1.1, 0.06, 0.75, xm + 0.1, 0.8, z0 + 0.75);
    for (const [i, k] of [[0, 3], [1, 0], [2, 1], [3, 2]]) monitor(x0 + 1.5 + i * 1.4, 0.86, z0 + 0.78, 0, k, 0.8);
    for (const [i, k] of [[0, 1], [1, 3], [2, 0]]) monitor(x0 + 1.8 + i * 1.7, 1.5, hd - 0.4, Math.PI, k, 1.25);
    cyl(b, pal.ironDark, 0.09, 0.11, 0.04, x0 + 0.95, 0.86, z0 + 0.7, { seg: 14 });
    cyl(b, pal.chrome, 0.012, 0.012, 0.4, x0 + 0.95, 0.9, z0 + 0.7, { seg: 6, rx: -0.25 });
    sphere(b, pal.steelLight, 0.05, x0 + 0.95, 1.3, z0 + 0.6, 1, 1.3, 1);
    addChair(b, pal, xm, z0 + 1.7, Math.PI, pal.velvetRed);
    b.collider(x0 - 0.15, hw, z0 - 0.15, hd);
    pointLight(b, 0xffa437, 18, 8.5, xm, 2.5, z0 + 1.6);
    // tablica ZAPIS TRWA
    const onAir = glowMaterial(0xff3a20);
    box(b, pal.ironDark, 1.9, 0.46, 0.14, xm - 1, 3.5, z0 - 0.02);
    const air = signTexture([{ text: 'ZAPIS TRWA', color: '#ffffff' }], { w: 384, h: 96, bg: '#5a0f08', noise: false, font: 'Arial, sans-serif' });
    onAir.map = air;
    planeMesh(b, onAir, 1.8, 0.38, xm - 1, 3.73, z0 - 0.095, { ry: Math.PI });
    b.updaters.push((t) => void onAir.color.setScalar(t % 2.4 < 1.5 ? 1.7 : 0.3));
  }

  // ---------------- sufit: jarzeniówki, koryta kablowe, wentylacja
  {
    const tubeOn = glowMaterial(0xdfeee2);
    const tubeBad = glowMaterial(0xdfeee2);
    for (const [x, z, bad] of [[-8.2, -6.2, 0], [-8.2, 3.6, 1], [0, 4.4, 0], [7.8, -2.2, 0], [7.8, -7.8, 0], [0, -6.6, 0]]) {
      box(b, pal.enamelWhite, 2.5, 0.08, 0.34, x, H - 0.98, z);
      for (const e of [-0.08, 0.08]) cyl(b, bad ? tubeBad : tubeOn, 0.026, 0.026, 2.3, x, H - 1.02 - 1.15, z + e, { seg: 8, rz: Math.PI / 2 });
      for (const e of [-1, 1]) cyl(b, pal.ironDark, 0.01, 0.01, 0.9, x + e, H - 0.9, z, { seg: 5 });
    }
    const cool = [pointLight(b, 0xd3e6da, 34, 15, -7.6, H - 1.5, -5.2), pointLight(b, 0xd3e6da, 38, 15, 6.2, H - 1.5, -2), pointLight(b, 0xd3e6da, 28, 14, -0.4, H - 1.5, 4.4)];
    b.updaters.push((t) => {
      const f = Math.sin(t * 31) > 0.2 && Math.sin(t * 1.7) > 0.55 ? 0.25 : 1;
      tubeBad.color.setRGB(0.87 * f, 0.93 * f, 0.88 * f);
      cool[2].intensity = 28 * (0.97 + 0.03 * Math.sin(t * 50));
    });
    for (const x of [-4.2, 4.2]) {
      box(b, pal.steel, 0.6, 0.05, hd * 2, x, H - 0.72, 0);
      for (const e of [-0.3, 0.3]) box(b, pal.steel, 0.03, 0.12, hd * 2, x + e, H - 0.72, 0);
      for (let i = 0; i < 6; i++) cyl(b, i === 2 ? pal.rust : cable, 0.035, 0.035, hd * 2, x - 0.2 + i * 0.08, H - 0.65 - hd, 0, { seg: 7, rx: Math.PI / 2 });
    }
    cyl(b, pal.steelLight, 0.38, 0.38, hw * 2, 0, H - 1.02 - hw, 0.8, { seg: 18, rz: Math.PI / 2 });
    for (let i = 0; i < 9; i++) cyl(b, pal.steel, 0.41, 0.41, 0.06, -12 + i * 3, H - 1.05, 0.8, { seg: 18, rz: Math.PI / 2 });
    // kable opadające do szaf i wijące się po podłodze
    for (let i = 0; i < 12; i++) {
      const s = i % 2 ? 1 : -1;
      const z = -9 + i * 0.85;
      const a = new THREE.Vector3(s * 4.2, H - 0.7, z);
      const e = s > 0 ? new THREE.Vector3(hw - 0.6, 2.5, z) : new THREE.Vector3(-hw + 0.5, 2.3, z);
      const mid = a.clone().lerp(e, 0.5);
      mid.y -= 0.5 + rnd() * 0.5;
      meshAt(b, new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, mid, e), 12, 0.025, 5), cable, 0, 0, 0);
    }
    for (let i = 0; i < 5; i++) {
      const pts = [new THREE.Vector3(3.2, 0.03, -9.4 + i * 0.1), new THREE.Vector3(4 + i * 0.1, 0.03, -7.6), new THREE.Vector3(4.4 - i * 0.12, 0.03, -3 + i * 0.3), new THREE.Vector3(5.2, 0.03, 0.4 + i * 0.12), new THREE.Vector3(7.4, 0.03, 2.6), new THREE.Vector3(8 + i * 0.1, 0.03, 3.6)];
      meshAt(b, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.022, 5), cable, 0, 0, 0);
    }
  }
  // napisy, mapa doliny, zegar bez obsługi
  paintSign(b, signTexture(['MAKIETA 1:1 — DOLINA PRZYPŁAWIA', { text: 'STAN ZALANIA: ZGODNY Z PLANEM', size: 44, color: '#8a2a1c' }], { w: 1024, h: 200, bg: '#cfc6a8', color: '#2c3a30', border: '#2c3a30', font: 'Arial, sans-serif' }), 4.2, 0.82, 7.8, 3.55, -hd + 0.06);
  paintSign(b, signTexture([{ text: '04', size: 230 }], { w: 256, h: 256, bg: 'rgba(0,0,0,0)', color: '#b0402a', font: 'Arial, sans-serif', noise: false }), 1.9, 1.9, 4.6, 3.6, hd - 0.06, Math.PI);
  paintSign(b, riverPlanTexture(), 3.6, 2.4, -5.6, 3.0, hd - 0.06, Math.PI);
  {
    cyl(b, pal.ironDark, 0.42, 0.42, 0.1, -2.6, 3.55 - 0.05, hd - 0.08, { seg: 28, rx: Math.PI / 2 });
    cyl(b, glowMaterial(0xe8dfc6, 0.96), 0.37, 0.37, 0.12, -2.6, 3.55 - 0.06, hd - 0.09, { seg: 28, rx: Math.PI / 2 });
    const hand = (len: number, w: number, turn: number, speed: number): void => {
      const g = new THREE.Group();
      g.position.set(-2.6, 3.55, hd - 0.16);
      g.userData.live = true;
      b.add(g);
      box(b, pal.ironDark, w, len, 0.01, 0, -0.03, 0, { parent: g });
      b.updaters.push((t) => void (g.rotation.z = turn + Math.floor(t) * speed));
    };
    hand(0.2, 0.03, 1.64, 0);
    hand(0.3, 0.02, 0.838, 0);
    hand(0.32, 0.008, 0, Math.PI / 30);
  }

  // ---------------- instancje: szpule, ekrany, diody
  {
    const rg = reelGeometry();
    const alu = new THREE.MeshStandardMaterial({ color: 0xb9beb8, roughness: 0.28, metalness: 0.75 });
    const tapeMat = new THREE.MeshStandardMaterial({ color: 0x3b2216, roughness: 0.35, metalness: 0.15 });
    const disc = instanced(b, rg.disc, alu, reels.map(() => new THREE.Matrix4()));
    instanced(b, rg.tape, tapeMat, reels.map((r) => matrixAt(r.x, r.y, r.z, r.ry, r.r * r.tape, r.r * r.tape, Math.min(r.r, 0.6))));
    const spin = new THREE.Matrix4();
    const bases = reels.map((r) => matrixAt(r.x, r.y, r.z, r.ry, r.r, r.r, Math.min(r.r, 0.6)));
    const m = new THREE.Matrix4();
    b.updaters.push((t) => {
      reels.forEach((r, i) => disc.setMatrixAt(i, m.multiplyMatrices(bases[i], spin.makeRotationZ(-(t * r.speed + r.phase)))));
      disc.instanceMatrix.needsUpdate = true;
    });
    const crt = crtMaterial();
    const g = new THREE.PlaneGeometry(1, 1);
    g.setAttribute('aKind', new THREE.InstancedBufferAttribute(new Float32Array(kinds), 2));
    instanced(b, g, crt, screens);
    b.updaters.push((t) => void (crt.uniforms.uTime.value = t));
    const dots = instanced(b, new THREE.SphereGeometry(0.018, 8, 6), glowMaterial(0xffffff), leds.map((l) => l.m), leds.map((l) => l.c));
    const c = new THREE.Color();
    b.updaters.push((t) => {
      leds.forEach((l, i) => dots.setColorAt(i, c.copy(l.c).multiplyScalar(Math.sin(t * (1.5 + (l.s % 3)) + l.s * 5) > -0.2 ? 1.5 : 0.18)));
      dots.instanceColor!.needsUpdate = true;
    });
  }
  if (lab) appendTunnelLabyrinth(b, pal, lab);
  mergeStatic(b);
  return { group: b.group, colliders: b.colliders, bounds: lab?.bounds, update: (t) => b.updaters.forEach((fn) => fn(t)) };
}

/** Plan doliny z zaznaczoną makietą i prawdziwą wsią po drugiej stronie rzeki. */
function riverPlanTexture(): THREE.CanvasTexture {
  return canvasTexture(768, 512, (ctx, w, h) => {
    ctx.fillStyle = '#1f3d4c';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(190,220,225,0.16)';
    ctx.lineWidth = 1;
    for (let x = 0; x < w; x += 32) ctx.strokeRect(x, -2, 32, h + 4);
    for (let y = 0; y < h; y += 32) ctx.strokeRect(-2, y, w + 4, 32);
    ctx.strokeStyle = 'rgba(210,232,232,0.5)';
    ctx.lineWidth = 1.6;
    for (let k = 0; k < 7; k++) for (const s of [-1, 1]) {
      ctx.beginPath();
      for (let x = 0; x <= w; x += 12) ctx.lineTo(x, 256 + Math.sin(x * 0.011) * 74 + s * (34 + k * 26 + Math.sin(x * 0.02 + k) * 9));
      ctx.stroke();
    }
    ctx.strokeStyle = '#8fd0d4';
    ctx.lineWidth = 26;
    ctx.beginPath();
    for (let x = 0; x <= w; x += 12) ctx.lineTo(x, 256 + Math.sin(x * 0.011) * 74);
    ctx.stroke();
    ctx.font = '700 21px "Courier New", monospace';
    const mark = (x: number, y: number, text: string, c: string): void => {
      ctx.strokeStyle = ctx.fillStyle = c;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(x, y, 19, 0, 7);
      ctx.moveTo(x - 9, y - 9);
      ctx.lineTo(x + 9, y + 9);
      ctx.moveTo(x + 9, y - 9);
      ctx.lineTo(x - 9, y + 9);
      ctx.stroke();
      ctx.fillText(text, x + 28, y + 7);
    };
    mark(196, 150, 'STARY PRZYPŁAW (MAKIETA)', '#f0c97e');
    mark(496, 116, 'STARY BRZEG', '#ff7a5a');
    mark(150, 432, 'OBIEKT 04', '#e4efe8');
    mark(520, 420, 'KATEDRA', '#e4efe8');
    ctx.fillStyle = '#e4efe8';
    ctx.fillText('INSTYTUT HYDROLOGII · 1947 · SKALA 1:1', 24, 494);
  });
}

/* -------------------------------------------------------------------------- */
/*  Wspólne elementy wnętrz urzędowych / przemysłowych                        */
/* -------------------------------------------------------------------------- */

interface PartitionOpts {
  /** 'x' = ścianka biegnie wzdłuż osi X w z = at; 'z' = wzdłuż Z w x = at. */
  axis: 'x' | 'z';
  at: number;
  from: number;
  to: number;
  door?: { c: number; w: number; leaf?: 1 | -1 };
  lowMat: THREE.Material;
  frameMat: THREE.Material;
  glassMat: THREE.Material;
  /** Niższa dla ścianek w poprzek kamery, żeby listwa nie przecinała widoku. */
  h?: number;
  lowH?: number;
}

function partitionGlass(color = 0xbfd8d4, opacity = 0.14): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.08, metalness: 0.15, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide });
}

/** Przeszklona ścianka działowa: niski pełny cokół, szyby, słupki i otwarte drzwi. Kamera widzi przez nią gracza. */
function addPartition(b: Builder, o: PartitionOpts): void {
  const h = o.h ?? 3;
  const lowH = o.lowH ?? 1.05;
  const alongX = o.axis === 'x';
  const piece = (mat: THREE.Material, along: number, len: number, y: number, ph: number, thick: number, across = 0): void => {
    if (alongX) box(b, mat, len, ph, thick, along, y, o.at + across);
    else box(b, mat, thick, ph, len, o.at + across, y, along);
  };
  const pane = (along: number, len: number, y0: number, y1: number): void => {
    planeMesh(b, o.glassMat, len, y1 - y0, alongX ? along : o.at, (y0 + y1) / 2, alongX ? o.at : along, { ry: alongX ? 0 : Math.PI / 2 });
  };
  const d0 = o.door ? o.door.c - o.door.w / 2 : o.to;
  const d1 = o.door ? o.door.c + o.door.w / 2 : o.to;
  const segs: Array<[number, number]> = o.door ? [[o.from, d0], [d1, o.to]] : [[o.from, o.to]];
  for (const [a, c] of segs) {
    const len = c - a;
    if (len <= 0.02) continue;
    const mid = (a + c) / 2;
    piece(o.lowMat, mid, len, 0, lowH, 0.16);
    piece(o.frameMat, mid, len, 0, 0.12, 0.2);
    piece(o.frameMat, mid, len, lowH, 0.07, 0.22);
    if (h > 2.6) piece(o.frameMat, mid, len, 2.3, 0.05, 0.08);
    piece(o.frameMat, mid, len, h - 0.12, 0.12, 0.14);
    pane(mid, len, lowH, h - 0.12);
    const n = Math.max(1, Math.round(len / 1.5));
    for (let i = 0; i <= n; i++) piece(o.frameMat, a + (len * i) / n, 0.08, lowH, h - lowH, 0.12);
    // wypełnienie cokołu: płyciny
    for (let i = 0; i < n; i++) piece(o.frameMat, a + (len * (i + 0.5)) / n, (len / n) * 0.7, 0.3, lowH - 0.45, 0.19);
    if (alongX) b.collider(a, c, o.at - 0.12, o.at + 0.12);
    else b.collider(o.at - 0.12, o.at + 0.12, a, c);
  }
  if (o.door) {
    const { c, w } = o.door;
    for (const e of [d0, d1]) piece(o.frameMat, e, 0.14, 0, h, 0.26);
    const head = Math.min(2.62, h - 0.14);
    piece(o.frameMat, c, w, head, 0.14, 0.24);
    if (h > 2.9) {
      piece(o.frameMat, c, w, h - 0.12, 0.12, 0.14);
      pane(c, w, head + 0.14, h - 0.12);
    }
    piece(o.frameMat, c, w, 0, 0.012, 0.3);
    if (o.door.leaf) {
      // skrzydło otwarte na oścież, przyłożone płasko do ścianki — nie zwęża przejścia
      const s = o.door.leaf;
      const lw = w - 0.1;
      const lc = d1 + 0.08 + lw / 2;
      piece(o.lowMat, lc, lw, 0.02, lowH, 0.06, s * 0.17);
      const lh = head - 0.19;
      for (const e of [-lw / 2 + 0.07, lw / 2 - 0.07]) piece(o.frameMat, lc + e, 0.14, 0.02, lh + 0.12, 0.07, s * 0.17);
      piece(o.frameMat, lc, lw, lh, 0.14, 0.07, s * 0.17);
      piece(o.frameMat, lc, lw, lowH, 0.14, 0.07, s * 0.17);
      piece(o.glassMat, lc, lw - 0.28, lowH + 0.14, lh - lowH - 0.14, 0.012, s * 0.17);
      piece(o.frameMat, lc - lw / 2 + 0.18, 0.14, lowH - 0.12, 0.04, 0.14, s * 0.17);
    }
  }
}

/** Tabliczka nad drzwiami ścianki, czytelna z obu stron. */
function addDoorPlate(b: Builder, pal: Palette, tex: THREE.Texture, axis: 'x' | 'z', at: number, along: number, w: number, h: number): void {
  const y = 3.28;
  if (axis === 'x') {
    box(b, pal.woodDark, w + 0.1, h + 0.08, 0.1, along, y - h / 2 - 0.04, at);
    paintSign(b, tex, w, h, along, y, at + 0.056);
    paintSign(b, tex, w, h, along, y, at - 0.056, Math.PI);
  } else {
    box(b, pal.woodDark, 0.1, h + 0.08, w + 0.1, at, y - h / 2 - 0.04, along);
    paintSign(b, tex, w, h, at + 0.056, y, along, Math.PI / 2);
    paintSign(b, tex, w, h, at - 0.056, y, along, -Math.PI / 2);
  }
}

/** Paprotka w donicy na kwietniku. */
function addFern(b: Builder, pal: Palette, leaf: THREE.Material, x: number, z: number, stand = 0.6): void {
  if (stand > 0) {
    cyl(b, pal.woodDark, 0.19, 0.19, 0.04, x, stand - 0.04, z, { seg: 12 });
    cyl(b, pal.woodDark, 0.035, 0.05, stand - 0.04, x, 0, z, { seg: 8 });
    cyl(b, pal.woodDark, 0.2, 0.22, 0.04, x, 0, z, { seg: 12 });
  }
  cyl(b, pal.rust, 0.2, 0.13, 0.27, x, stand, z, { seg: 14 });
  cyl(b, pal.black, 0.18, 0.18, 0.02, x, stand + 0.25, z, { seg: 14 });
  const n = 16;
  for (let i = 0; i < n; i++) {
    const g = new THREE.Group();
    g.position.set(x, stand + 0.27, z);
    g.rotation.y = (i / n) * Math.PI * 2 + b.rnd() * 0.3;
    b.add(g);
    const lift = 0.35 + b.rnd() * 0.75;
    const l = 0.28 + b.rnd() * 0.16;
    // dwa odcinki liścia: w górę, potem przewieszony
    box(b, leaf, 0.09, 0.012, l, 0, Math.sin(lift) * l * 0.5, Math.cos(lift) * l * 0.5, { rx: -lift, parent: g });
    const y1 = Math.sin(lift) * l;
    const z1 = Math.cos(lift) * l;
    box(b, leaf, 0.065, 0.01, l * 0.85, 0, y1 - 0.08, z1 + l * 0.3, { rx: 0.7, parent: g });
  }
  b.colliderAt(x, z, 0.44, 0.44);
}

/** Lampka biurkowa bez własnego światła (tanie dopełnienie). */
function addLampProp(b: Builder, pal: Palette, shade: THREE.Material, x: number, y: number, z: number): void {
  cyl(b, pal.brassDark, 0.09, 0.11, 0.03, x, y, z, { seg: 12 });
  cyl(b, pal.brass, 0.016, 0.02, 0.32, x, y + 0.03, z, { seg: 8 });
  cyl(b, shade, 0.06, 0.15, 0.12, x, y + 0.33, z, { seg: 16 });
  cyl(b, glowMaterial(0xffd58a), 0.11, 0.11, 0.01, x, y + 0.322, z, { seg: 14 });
}

/** Zegar ścienny z chodzącym sekundnikiem. `ry` jak w paintSign. */
function addWallClock(b: Builder, pal: Palette, x: number, y: number, z: number, ry: number, r: number, hour: number, minute: number): void {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = ry;
  b.add(g);
  cyl(b, pal.woodDark, r + 0.07, r + 0.07, 0.09, 0, -0.045, 0.045, { seg: 28, rx: Math.PI / 2, parent: g });
  const face = canvasTexture(256, 256, (ctx) => {
    ctx.fillStyle = '#e9e1c8';
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = '#211a12';
    ctx.font = '700 28px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 1; i <= 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      ctx.fillText(String(i), 128 + Math.sin(a) * 96, 128 - Math.cos(a) * 96);
    }
  });
  meshAt(b, new THREE.CircleGeometry(r, 32), paintMaterial(face, false), 0, 0, 0.096, { parent: g });
  const hand = (len: number, w: number, turn: number, speed: number): void => {
    const p = new THREE.Group();
    p.position.set(0, 0, 0.105 + speed * 0.01);
    p.userData.live = true;
    g.add(p);
    box(b, pal.black, w, len, 0.006, 0, -0.03, 0, { parent: p });
    b.updaters.push((t) => void (p.rotation.z = turn - Math.floor(t) * speed));
  };
  hand(r * 0.6, r * 0.09, -((hour % 12) + minute / 60) * (Math.PI / 6), 0);
  hand(r * 0.85, r * 0.06, -minute * (Math.PI / 30), 0);
  hand(r * 0.9, r * 0.025, 0, Math.PI / 30);
}

/** Godło PRL: biały orzeł bez korony na czerwonej tarczy. */
function eagleTexture(): THREE.CanvasTexture {
  return canvasTexture(256, 300, (ctx) => {
    ctx.clearRect(0, 0, 256, 300);
    ctx.fillStyle = '#9c1f1a';
    ctx.beginPath();
    ctx.moveTo(8, 8);
    ctx.lineTo(248, 8);
    ctx.lineTo(248, 190);
    ctx.quadraticCurveTo(232, 260, 128, 294);
    ctx.quadraticCurveTo(24, 260, 8, 190);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#d9c079';
    ctx.lineWidth = 7;
    ctx.stroke();
    ctx.fillStyle = '#f1ece0';
    const half = (s: number): void => {
      ctx.beginPath();
      const pts: Array<[number, number]> = [[8, 100], [36, 78], [62, 54], [106, 34], [98, 58], [110, 66], [94, 80], [106, 92], [88, 102], [96, 116], [68, 118], [44, 134], [24, 138], [18, 160], [38, 200], [20, 204], [40, 214], [38, 236], [12, 220], [0, 250]];
      ctx.moveTo(128, 96);
      for (const [x, y] of pts) ctx.lineTo(128 + s * x, y);
      ctx.closePath();
      ctx.fill();
    };
    half(1);
    half(-1);
    ctx.beginPath();
    ctx.ellipse(128, 76, 17, 24, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#d9a93c';
    ctx.beginPath();
    ctx.moveTo(140, 70);
    ctx.lineTo(166, 80);
    ctx.lineTo(140, 86);
    ctx.fill();
    ctx.fillStyle = '#231a10';
    ctx.beginPath();
    ctx.arc(134, 68, 3.5, 0, Math.PI * 2);
    ctx.fill();
  });
}

function addEmblem(b: Builder, pal: Palette, x: number, y: number, z: number, ry: number, size: number): void {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = ry;
  b.add(g);
  box(b, pal.woodDark, size + 0.18, size * 1.17 + 0.18, 0.05, 0, -(size * 1.17 + 0.18) / 2, 0.025, { parent: g });
  paintSign(b, eagleTexture(), size, size * 1.17, 0, 0, 0.06, 0, g);
}

function runnerTexture(base: string, edge: string, rx: number, ry: number): THREE.CanvasTexture {
  return canvasTexture(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, w, h);
      const r = makeRng(311);
      for (let i = 0; i < 1400; i++) {
        ctx.fillStyle = r() > 0.5 ? 'rgba(0,0,0,0.13)' : 'rgba(255,210,170,0.07)';
        ctx.fillRect(r() * w, r() * h, 2, 2);
      }
      ctx.fillStyle = edge;
      ctx.fillRect(14, 0, 9, h);
      ctx.fillRect(w - 23, 0, 9, h);
      ctx.fillRect(30, 0, 3, h);
      ctx.fillRect(w - 33, 0, 3, h);
    },
    rx,
    ry,
  );
}

/** Płaska wykładzina / dywan / strefa posadzki. */
function floorPatch(b: Builder, mat: THREE.Material, x0: number, x1: number, z0: number, z1: number, y = 0.008): void {
  planeMesh(b, mat, x1 - x0, z1 - z0, (x0 + x1) / 2, y, (z0 + z1) / 2, { rx: -Math.PI / 2 });
}

/** Kartka / dokument leżący na blacie. */
function addPaper(b: Builder, tex: THREE.Texture, w: number, h: number, x: number, y: number, z: number, rz = 0): void {
  planeMesh(b, paintMaterial(tex, false), w, h, x, y, z, { rx: -Math.PI / 2, rz });
}

export function finishRoom(b: Builder): InteriorSceneHandle {
  mergeStatic(b);
  return { group: b.group, colliders: b.colliders, update: (t) => b.updaters.forEach((fn) => fn(t)) };
}

/* -------------------------------------------------------------------------- */
/*  14. URZĄD MIEJSKI I USC w Nowym Brzegu                                    */
/* -------------------------------------------------------------------------- */

/** Wysoki regał z księgami metrykalnymi w skórzanych oprawach. */
function addLedgerShelf(b: Builder, pal: Palette, leathers: THREE.Material[], x: number, z: number, len: number, ry: number, H: number): void {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = ry;
  b.add(g);
  const p = { parent: g };
  const D = 0.5;
  const bays = Math.max(1, Math.round(len / 1.3));
  for (let i = 0; i <= bays; i++) box(b, pal.woodDark, 0.08, H, D, -len / 2 + (i * len) / bays, 0, 0, p);
  box(b, pal.woodDark, len, H, 0.04, 0, 0, -D / 2 + 0.02, p);
  box(b, pal.wood, len + 0.16, 0.09, D + 0.08, 0, H, 0, p);
  const rows = Math.floor((H - 0.15) / 0.56);
  for (let r = 0; r <= rows; r++) box(b, pal.wood, len, 0.05, D, 0, 0.1 + r * 0.56, 0, p);
  for (let r = 0; r < rows; r++) {
    const y = 0.15 + r * 0.56;
    let bx = -len / 2 + 0.07;
    while (bx < len / 2 - 0.2) {
      const bw = 0.1 + b.rnd() * 0.09;
      if (b.rnd() > 0.13) {
        const bh = 0.36 + b.rnd() * 0.11;
        const lean = b.rnd() > 0.93 ? 0.16 : 0;
        const mat = leathers[Math.floor(b.rnd() * leathers.length)];
        box(b, mat, bw, bh, 0.38, bx + bw / 2, y, 0.04, { rz: lean, ...p });
        if (!lean) {
          for (const fy of [0.18, 0.76]) box(b, pal.brassDark, bw * 0.82, 0.022, 0.006, bx + bw / 2, y + bh * fy, 0.233, p);
          box(b, pal.paperOld, bw * 0.62, 0.1, 0.006, bx + bw / 2, y + bh * 0.4, 0.233, p);
        }
      }
      bx += bw + 0.012;
    }
  }
  const alongX = Math.abs(Math.cos(ry)) > 0.5;
  b.colliderAt(x, z, alongX ? len + 0.12 : D + 0.08, alongX ? D + 0.08 : len + 0.12);
}

/** Rozłożona księga z wymazanymi wierszami. */
function erasedLedgerTexture(): THREE.CanvasTexture {
  return canvasTexture(768, 512, (ctx, w, h) => {
    ctx.fillStyle = '#dfd2ac';
    ctx.fillRect(0, 0, w, h);
    const r = makeRng(1947);
    ctx.fillStyle = 'rgba(60,40,20,0.25)';
    ctx.fillRect(w / 2 - 3, 0, 6, h);
    ctx.fillStyle = '#3a2a1a';
    ctx.font = 'italic 700 26px Georgia, serif';
    ctx.fillText('Księga urodzeń — 1947', 30, 40);
    ctx.fillText('Stary Przypław', w / 2 + 30, 40);
    const names = ['Józef Sołtys', 'Zofia Wójcik', 'Jan Mazur', 'Helena Krawiec', 'Maria Rybak', 'Anna Wierzba', 'Piotr Czajka', 'Wanda Solarz', 'Antoni Flis', 'Aniela Sitko'];
    for (const [ox, from] of [[30, 0], [w / 2 + 28, 5]]) {
      for (let i = 0; i < 11; i++) {
        const y = 78 + i * 38;
        ctx.strokeStyle = 'rgba(80,100,130,0.45)';
        ctx.beginPath();
        ctx.moveTo(ox, y + 9);
        ctx.lineTo(ox + 326, y + 9);
        ctx.stroke();
        ctx.font = 'italic 22px Georgia, serif';
        ctx.fillStyle = '#2e2014';
        ctx.fillText(`${from * 2 + i + 1}. ${names[(from + i) % names.length]}`, ox + 4, y);
        if (i % 3 !== 0) {
          // wytarte żyletką: jasna smuga i włókna papieru
          ctx.fillStyle = 'rgba(240,232,206,0.94)';
          ctx.fillRect(ox + 34, y - 19, 220 + r() * 70, 27);
          for (let k = 0; k < 40; k++) {
            ctx.fillStyle = `rgba(120,95,60,${0.1 + r() * 0.25})`;
            ctx.fillRect(ox + 36 + r() * 260, y - 17 + r() * 22, 1 + r() * 7, 1);
          }
        }
      }
    }
  });
}

function addChandelier(b: Builder, pal: Palette, x: number, z: number, ceilY: number, drop: number, intensity: number, distance: number): void {
  const y = ceilY - drop;
  cyl(b, pal.ironDark, 0.018, 0.018, drop, x, y, z, { seg: 6 });
  meshAt(b, new THREE.TorusGeometry(0.62, 0.035, 8, 32), pal.brassDark, x, y, z, { rx: Math.PI / 2 });
  const glow = glowMaterial(0xffdca0);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const px = x + Math.cos(a) * 0.62;
    const pz = z + Math.sin(a) * 0.62;
    cyl(b, pal.enamelWhite, 0.028, 0.028, 0.14, px, y + 0.02, pz, { seg: 8 });
    sphere(b, glow, 0.05, px, y + 0.21, pz, 1, 1.4, 1, { seg: 8 });
    if (i % 4 === 0) box(b, pal.brassDark, 1.24, 0.025, 0.025, x, y - 0.01, z, { ry: a });
  }
  pointLight(b, 0xffc884, intensity, distance, x, y - 0.1, z);
}

function buildTownHall(def: InteriorDef): InteriorSceneHandle {
  const b = new Builder(1414);
  const pal = makePalette();
  const rnd = b.rnd;
  const floorMat = dressPainted(new THREE.MeshStandardMaterial({ map: stoneFloorTexture(rnd, ['#8a8273', '#7d7568', '#968d7c', '#6f685d'], 4, 4, 5, 4, '#2c2822'), roughness: 0.55 }), 'stone', 3);
  const wallMat = dressPainted(new THREE.MeshStandardMaterial({ map: plasterTexture(rnd, '#c3b28f', 5, 2), roughness: 0.96 }), 'plaster');
  const ceilMat = dressPainted(new THREE.MeshStandardMaterial({ map: plasterTexture(rnd, '#8d8069', 4, 4, 256, 256, false), roughness: 0.98 }), 'plaster');
  const wainsMat = dressPainted(new THREE.MeshStandardMaterial({ map: woodPlanksTexture(rnd, 'mid', 6, true, 6, 1), roughness: 0.75 }), 'salt', 3);
  const sh = buildShell(b, def, { floorMat, wallMat, ceilMat, wainscotMat: wainsMat, wainscotH: 1.3, wallT: 0.4, doorW: 2.6, doorH: 2.9, beam: { mat: pal.woodDark, along: 'x', spacing: 4, w: 0.24, h: 0.18 } });
  const { hw, hd, H } = sh;
  buildExit(b, sh, { label: 'WYJŚCIE NA RYNEK', frameMat: pal.woodDark, labelW: 2.3 });
  b.add(new THREE.HemisphereLight(0xe0d2b4, 0x3c2e20, 0.95));

  const glass = partitionGlass();
  const leathers = [0x5a2a1c, 0x2f3b2a, 0x3a2412, 0x23303c, 0x6b4a24].map((c) => dress(new THREE.MeshStandardMaterial({ color: c, roughness: 0.68 }), 'cloth', 0.6));
  const green = dress(new THREE.MeshStandardMaterial({ color: 0x2c5a3a, roughness: 0.95 }), 'cloth');
  const leaf = new THREE.MeshStandardMaterial({ color: 0x3e6a34, roughness: 0.8 });
  const redFlag = dress(new THREE.MeshStandardMaterial({ color: 0x9c2420, roughness: 0.9 }), 'cloth');
  const marble = dress(new THREE.MeshStandardMaterial({ color: 0xbdb4a2, roughness: 0.35 }), 'stone', 0.4);

  // ---------------- ścianki działowe: hol | sala ślubów | archiwum
  const wx = 4.6;
  const doorZ = 1.8;
  for (const [s, label] of [[-1, 'SALA ŚLUBÓW I ZGONÓW'], [1, 'ARCHIWUM METRYKALNE 1947']] as const) {
    addPartition(b, { axis: 'z', at: s * wx, from: -hd, to: hd, door: { c: doorZ, w: 2.4, leaf: s }, lowMat: pal.wood, frameMat: pal.woodDark, glassMat: glass });
    addDoorPlate(b, pal, signTexture([label], { w: 768, h: 110, bg: '#2c261d', color: '#e8d6a8', border: '#b8933f' }), 'z', s * wx, doorZ, 2.5, 0.36);
  }

  // ---------------- hol: kolumny, czerwony chodnik, okienko USC
  for (const x of [-3.3, 3.3]) {
    for (const z of [4.9, -0.6, -4.8]) {
      box(b, marble, 0.82, 0.24, 0.82, x, 0, z);
      cyl(b, marble, 0.27, 0.32, H - 0.64, x, 0.24, z, { seg: 20 });
      cyl(b, pal.brassDark, 0.34, 0.34, 0.07, x, 0.3, z, { seg: 20 });
      cyl(b, marble, 0.4, 0.28, 0.2, x, H - 0.4, z, { seg: 20 });
      box(b, marble, 0.84, 0.2, 0.84, x, H - 0.2, z);
      b.colliderAt(x, z, 0.72, 0.72);
    }
  }
  const runner = dressPainted(new THREE.MeshStandardMaterial({ map: runnerTexture('#7c1f1b', '#c49a4c', 1, 7), roughness: 0.97 }), 'cloth');
  floorPatch(b, runner, -1.15, 1.15, -6.1, hd - 0.15, 0.012);
  // lada Urzędu Stanu Cywilnego
  box(b, pal.wood, 4.2, 1.05, 0.6, 0, 0, -6.8);
  box(b, marble, 4.4, 0.08, 0.74, 0, 1.05, -6.8);
  for (let i = 0; i < 5; i++) box(b, pal.woodDark, 0.62, 0.7, 0.03, -1.6 + i * 0.8, 0.16, -6.49);
  for (const x of [-2.05, -0.7, 0.7, 2.05]) box(b, pal.brassDark, 0.05, 0.95, 0.05, x, 1.13, -6.8);
  box(b, pal.brassDark, 4.15, 0.06, 0.06, 0, 2.06, -6.8);
  paintSign(b, signTexture(['URZĄD STANU CYWILNEGO'], { w: 768, h: 96, bg: '#37301f', color: '#f0d28a', border: '#b8933f' }), 3.4, 0.4, 0, 2.32, -6.77);
  b.collider(-2.2, 2.2, -7.17, -6.43);
  addLampProp(b, pal, green, -1.4, 1.13, -6.85);
  addTypewriter(b, pal, 1.3, 1.13, -6.85, Math.PI);
  for (let i = 0; i < 4; i++) box(b, i % 2 ? pal.paper : pal.paperOld, 0.34, 0.04, 0.26, 0.2, 1.13 + i * 0.042, -6.82, { ry: i * 0.09 });
  addChair(b, pal, 0, -7.9, Math.PI, pal.velvetDark);
  addEmblem(b, pal, 0, 4.2, -hd + 0.02, 0, 1.3);
  paintSign(b, signTexture([{ text: 'URZĄD MIEJSKI W NOWYM BRZEGU' }, { text: 'Rada Narodowa · 1987', size: 40 }], { w: 1024, h: 180, bg: '#3c2f1f', color: '#e8d6a8', border: '#b8933f' }), 5.4, 0.95, 0, 5.2, -hd + 0.04);
  addWallClock(b, pal, 2.7, 3.6, -hd + 0.02, 0, 0.42, 11, 47);
  paintSign(b, signTexture([{ text: 'OGŁOSZENIA', size: 46 }, { text: 'Wymiana dowodów: pok. 2', size: 30, weight: '400' }, { text: 'Akty sprzed 1947 r. — niedostępne', size: 30, weight: '400', color: '#7a2318' }, { text: 'Zgony wodne zgłaszać do 24 h', size: 30, weight: '400' }], { w: 512, h: 360, bg: '#cdbd94', border: '#5a3d22', borderWidth: 14 }), 1.6, 1.12, -2.8, 2.25, -hd + 0.06);
  for (const x of [-3.9, 3.9]) {
    cyl(b, pal.brassDark, 0.16, 0.2, 0.05, x, 0, -hd + 0.6, { seg: 12 });
    cyl(b, pal.brass, 0.025, 0.025, 2.9, x, 0, -hd + 0.6, { seg: 8 });
    box(b, pal.enamelWhite, 0.72, 0.32, 0.04, x + 0.38 * -Math.sign(x), 2.55, -hd + 0.6);
    box(b, redFlag, 0.72, 0.32, 0.04, x + 0.38 * -Math.sign(x), 2.23, -hd + 0.6);
    b.colliderAt(x, -hd + 0.6, 0.4, 0.4);
  }
  for (const s of [-1, 1]) {
    addBench(b, pal.wood, s * 4.14, 6.9, 2.0, -s * Math.PI / 2, { armrests: true });
    addBench(b, pal.wood, s * 4.14, -2.7, 2.0, -s * Math.PI / 2, { armrests: true });
    addFern(b, pal, leaf, s * 4.05, 8.9, 0.7);
    addFern(b, pal, leaf, s * 2.9, -7.6, 0.85);
  }
  addChandelier(b, pal, 0, 2.2, H, 1.3, 26, 13);
  addChandelier(b, pal, 0, -4.2, H, 1.3, 24, 13);

  // ================= SALA ŚLUBÓW I ZGONÓW (lewa) =================
  const cx = -(hw + wx) / 2;
  const parquet = dressPainted(new THREE.MeshStandardMaterial({ map: woodPlanksTexture(rnd, 'warm', 8, true, 3, 6), roughness: 0.6 }), 'salt', 3);
  floorPatch(b, parquet, -hw + 0.06, -wx - 0.09, -hd + 0.06, hd - 0.06);
  floorPatch(b, runner, cx - 0.55, cx + 0.55, -5.7, 8.2, 0.014);
  floorPatch(b, green, cx - 3.0, cx + 3.0, -9.6, -6.1, 0.016);
  // stół prezydialny z zielonym suknem
  addTable(b, pal, cx, -7.3, 4.4, 1.05, 0.76, pal.woodDark, pal.woodDark, { apron: false, collide: false, thick: 0.09 });
  box(b, green, 4.46, 0.025, 1.11, cx, 0.85, -7.3);
  box(b, green, 4.46, 0.56, 0.03, cx, 0.3, -6.74);
  for (let i = 0; i < 12; i++) box(b, pal.brass, 0.05, 0.05, 0.015, cx - 2.02 + i * 0.367, 0.33, -6.72);
  b.collider(cx - 2.26, cx + 2.26, -7.86, -6.72);
  for (const dx of [-1.4, 0, 1.4]) {
    addChair(b, pal, cx + dx, -8.45, Math.PI, pal.velvetRed);
    box(b, pal.velvetRed, 0.46, 0.55, 0.06, cx + dx, 1.05, -8.67);
  }
  addPaper(b, erasedLedgerTexture(), 0.82, 0.55, cx, 0.879, -7.3);
  addLampProp(b, pal, green, cx - 1.7, 0.875, -7.45);
  cyl(b, pal.glass, 0.09, 0.12, 0.3, cx + 1.3, 0.875, -7.3, { seg: 14 });
  for (const dx of [0.6, 0.85]) cyl(b, pal.glass, 0.04, 0.035, 0.11, cx + dx, 0.875, -7.15, { seg: 10 });
  cyl(b, pal.woodMid, 0.045, 0.045, 0.14, cx - 0.7, 0.92 - 0.07, -7.05, { seg: 8, rz: Math.PI / 2 });
  addEmblem(b, pal, cx, 3.95, -hd + 0.02, 0, 1.2);
  paintSign(b, signTexture(['„CO URZĄD ZŁĄCZYŁ, RZEKA NIE ROZŁĄCZY”'], { w: 1024, h: 100, bg: '#7a1f1a', color: '#f4e3b0', border: '#c49a4c' }), 5.2, 0.5, cx, 2.5, -hd + 0.06);
  for (const s of [-1, 1]) {
    cyl(b, pal.brass, 0.022, 0.022, 3.0, cx + s * 2.9, 0, -9.55, { seg: 8 });
    box(b, pal.enamelWhite, 0.6, 0.55, 0.05, cx + s * 2.6, 2.4, -9.55);
    box(b, redFlag, 0.6, 0.85, 0.05, cx + s * 2.6, 1.55, -9.55);
  }
  // mównica
  {
    const x = -5.75;
    const z = -5.3;
    box(b, pal.wood, 0.72, 1.12, 0.5, x, 0, z);
    box(b, pal.woodDark, 0.86, 0.06, 0.66, x, 1.14, z, { rx: 0.25 });
    box(b, pal.woodDark, 0.8, 0.1, 0.56, x, 0, z);
    addEmblem(b, pal, x, 0.75, z + 0.26, 0, 0.28);
    cyl(b, pal.ironDark, 0.012, 0.012, 0.34, x + 0.22, 1.17, z - 0.1, { seg: 6, rx: 0.3 });
    sphere(b, pal.steelLight, 0.04, x + 0.22, 1.5, z, 1, 1.2, 1);
    b.colliderAt(x, z, 0.84, 0.66);
  }
  // rzędy krzeseł z przejściem pośrodku (przed i za drzwiami)
  for (const z of [-4.2, -2.6, -1.0, 4.6, 6.2]) {
    // w pierwszym rzędzie po prawej leży księga zgonów, więc krzeseł tam brak
    for (const dx of z === -4.2 ? [-2.3, -1.55] : [-2.3, -1.55, 1.25, 2.0]) addChair(b, pal, cx + dx, z, (rnd() - 0.5) * 0.12, pal.velvetDark);
  }
  // gablota ogłoszeń z 1979 r.
  {
    const x = -6.0;
    const z = 3.2;
    addTable(b, pal, x, z, 1.1, 0.6, 0.78, pal.woodDark, pal.woodDark, { collide: false });
    addPaper(b, signTexture(['OBWIESZCZENIE', { text: 'o planowej regulacji', size: 30, weight: '400' }, { text: 'poziomu wód w powiecie', size: 30, weight: '400' }, { text: '— 1979 —', size: 34 }], { w: 512, h: 260, bg: '#d8cca6', color: '#2c2016' }), 0.9, 0.46, x, 0.856, z);
    box(b, glass, 1.08, 0.2, 0.58, x, 0.85, z);
    for (const sx of [-0.54, 0.54]) for (const sz of [-0.29, 0.29]) box(b, pal.brassDark, 0.03, 0.22, 0.03, x + sx, 0.85, z + sz);
    b.colliderAt(x, z, 1.16, 0.66);
  }
  // kącik aktów zgonu: stolik z gromnicami i wieniec z czarną wstęgą
  addTable(b, pal, -hw + 0.75, 8.6, 1.0, 1.4, 0.74, pal.woodDark, pal.woodDark);
  box(b, pal.black, 1.02, 0.02, 1.42, -hw + 0.75, 0.81, 8.6);
  for (const dz of [-0.45, 0.45]) addCandle(b, pal, -hw + 0.65, 0.83, 8.6 + dz, 0.34);
  addPaper(b, signTexture(['AKTY ZGONU', 'data: ______', 'przyczyna: woda'], { w: 256, h: 320, bg: '#e0d6b8', color: '#241a10', font: '"Courier New", monospace' }), 0.4, 0.5, -hw + 0.8, 0.832, 8.6, Math.PI / 2);
  meshAt(b, new THREE.TorusGeometry(0.5, 0.13, 10, 28), leaf, -hw + 0.18, 2.1, 8.6, { ry: Math.PI / 2 });
  for (const dz of [-0.22, 0.22]) box(b, pal.black, 0.03, 0.85, 0.14, -hw + 0.33, 1.1, 8.6 + dz, { rx: dz * 0.8 });
  for (const z of [-4.5, 0, 4.5]) addWindow(b, -hw + 0.02, 3.0, z, 1.3, 2.1, Math.PI / 2, { frameMat: pal.woodDark, paneColor: 0x6d8ea6, curtainMat: pal.velvetRed });
  addBench(b, pal.wood, cx, hd - 0.4, 3.0, Math.PI, {});
  addChandelier(b, pal, cx, -5.6, H, 1.5, 24, 11);
  addChandelier(b, pal, cx, 3.6, H, 1.5, 18, 11);

  // ================= ARCHIWUM KSIĄG (prawa) =================
  const ax = (hw + wx) / 2;
  const lino = dressPainted(new THREE.MeshStandardMaterial({ map: woodPlanksTexture(rnd, 'dark', 9, false, 3, 6), roughness: 0.75 }), 'salt', 3);
  floorPatch(b, lino, wx + 0.09, hw - 0.06, -hd + 0.06, hd - 0.06);
  // wysokie regały pod ścianami
  for (const z of [-7.4, -3.7, 0, 3.7]) addLedgerShelf(b, pal, leathers, hw - 0.3, z, 3.5, -Math.PI / 2, 4.1);
  addLedgerShelf(b, pal, leathers, ax - 0.35, -hd + 0.3, 5.8, 0, 4.1);
  // wyspa regałów ustawiona wzdłuż wejścia (dwa przejścia po bokach)
  for (const s of [-1, 1]) addLedgerShelf(b, pal, leathers, 8.2 + s * 0.27, -4.2, 5.2, (s * Math.PI) / 2, 2.35);
  for (let i = 0; i < 6; i++) box(b, leathers[i % leathers.length], 0.4, 0.11, 0.52, 8.2, 2.46, -6.2 + i * 0.75, { ry: rnd() * 0.7 - 0.35 });
  // drabinka biblioteczna
  for (const dz of [-0.24, 0.24]) box(b, pal.woodMid, 0.06, 3.3, 0.06, hw - 0.82, 0, -1.85 + dz, { rz: -0.14 });
  for (let i = 1; i < 10; i++) box(b, pal.woodMid, 0.06, 0.04, 0.48, hw - 1.04 + i * 0.045, i * 0.32, -1.85);
  b.colliderAt(hw - 0.85, -1.85, 0.6, 0.6);
  // biurko urzędnika z lampką i otwartą księgą
  {
    const x = 7.6;
    const z = 4.6;
    addTable(b, pal, x, z, 2.2, 1.05, 0.76, pal.wood, pal.woodDark);
    box(b, green, 1.5, 0.012, 0.85, x, 0.83, z);
    box(b, leathers[0], 1.14, 0.05, 0.76, x - 0.05, 0.842, z);
    addPaper(b, erasedLedgerTexture(), 1.06, 0.7, x - 0.05, 0.896, z);
    addDeskLamp(b, pal, x - 0.9, 0.83, z - 0.25, 0.8, 8);
    cyl(b, pal.black, 0.05, 0.06, 0.08, x + 0.75, 0.83, z - 0.25, { seg: 10 });
    cyl(b, pal.woodLight, 0.006, 0.006, 0.28, x + 0.62, 0.845 - 0.14, z + 0.2, { seg: 6, rz: Math.PI / 2, ry: 0.5 });
    box(b, pal.woodDark, 0.09, 0.09, 0.06, x + 0.85, 0.83, z + 0.2);
    addChair(b, pal, x, z + 1.05, 0, pal.velvetDark);
    for (let i = 0; i < 5; i++) box(b, leathers[i % leathers.length], 0.46 - i * 0.02, 0.1, 0.6, x + 1.6, i * 0.102, z - 0.3, { ry: rnd() * 0.4 - 0.2 });
    b.colliderAt(x + 1.6, z - 0.3, 0.56, 0.68);
  }
  for (let i = 0; i < 4; i++) addFilingCabinet(b, pal, 6.2 + i * 0.82, hd - 0.4, Math.PI, { bodyMat: i % 2 ? pal.tinBlueDark : pal.tinBlue, openDrawer: i === 2 ? 1 : undefined, h: 1.7 });
  paintSign(b, signTexture(['ROCZNIKI 1888–1947', 'NIE WYNOSIĆ · NIE DOPISYWAĆ'], { w: 768, h: 180, bg: '#d9cfae', color: '#6e1f16', border: '#6e1f16', font: '"Courier New", monospace' }), 3.2, 0.75, ax - 0.35, 4.75, -hd + 0.06);
  for (let i = 0; i < 16; i++) box(b, i % 3 ? pal.paper : pal.paperOld, 0.24, 0.008, 0.32, wx + 0.5 + rnd() * 2.6, 0.02 + i * 0.0004, -8 + rnd() * 15, { ry: rnd() * 3 });
  addHangingBulb(b, pal, 6.6, -4.6, H, 2.2, { intensity: 22, distance: 11, sway: 0.014, seed: 2.6 }).pivot.userData.live = true;
  addHangingBulb(b, pal, 9.6, 1.8, H, 2.2, { intensity: 18, distance: 10, sway: 0.01, seed: 4.1 }).pivot.userData.live = true;
  saltDrift(b, pal.salt, hw - 0.6, hd - 0.6, 0.45);

  return finishRoom(b);
}

/* -------------------------------------------------------------------------- */
/*  15. SANATORIUM „BRZEZINA” — hol i sale zabiegowe                          */
/* -------------------------------------------------------------------------- */

function addBathtub(b: Builder, pal: Palette, water: THREE.Material, x: number, z: number): void {
  // wanna wzdłuż osi X, głowa przy zachodniej ścianie
  const L = 2.2;
  const W = 1.05;
  box(b, pal.enamelWhite, L - 0.1, 0.16, W - 0.1, x, 0.16, z);
  for (const s of [-1, 1]) {
    box(b, pal.enamelWhite, L, 0.5, 0.1, x, 0.24, z + s * (W / 2 - 0.05));
    cyl(b, pal.enamelWhite, 0.07, 0.07, L, x, 0.74 - L / 2, z + s * (W / 2 - 0.05), { seg: 10, rz: Math.PI / 2 });
    box(b, pal.enamelWhite, 0.1, 0.5, W - 0.2, x + s * (L / 2 - 0.05), 0.24, z);
    cyl(b, pal.enamelWhite, 0.07, 0.07, W, x + s * (L / 2 - 0.05), 0.74 - W / 2, z, { seg: 10, rx: Math.PI / 2 });
    for (const sz of [-0.36, 0.36]) sphere(b, pal.brassDark, 0.09, x + s * 0.9, 0.09, z + sz);
  }
  floorPatch(b, water, x - L / 2 + 0.1, x + L / 2 - 0.1, z - W / 2 + 0.1, z + W / 2 - 0.1, 0.6);
  b.colliderAt(x, z, L + 0.1, W + 0.1);
}

function addFoldingScreen(b: Builder, pal: Palette, cloth: THREE.Material, x: number, z: number, len: number): void {
  const n = 3;
  const lw = len / n;
  for (let i = 0; i < n; i++) {
    const px = x - len / 2 + lw * (i + 0.5);
    const g = new THREE.Group();
    g.position.set(px, 0, z + (i % 2 ? 0.1 : -0.1));
    g.rotation.y = i % 2 ? 0.22 : -0.22;
    b.add(g);
    for (const s of [-1, 1]) box(b, pal.steelLight, 0.04, 1.75, 0.04, s * (lw / 2 - 0.02), 0, 0, { parent: g });
    for (const y of [0.3, 1.71]) box(b, pal.steelLight, lw - 0.04, 0.04, 0.04, 0, y, 0, { parent: g });
    box(b, cloth, lw - 0.08, 1.36, 0.012, 0, 0.34, 0, { parent: g });
  }
  b.collider(x - len / 2, x + len / 2, z - 0.18, z + 0.18);
}

/** Metalowe łóżko szpitalne, wezgłowie przy ścianie +X. */
function addHospitalBed(b: Builder, pal: Palette, blanket: THREE.Material, x: number, z: number, made: boolean): void {
  const L = 2.1;
  const W = 0.98;
  for (const [ex, h] of [[L / 2, 1.2], [-L / 2, 0.92]]) {
    for (const s of [-1, 1]) cyl(b, pal.enamelWhite, 0.03, 0.03, h, x + ex, 0, z + (s * W) / 2, { seg: 8 });
    for (const y of [h - 0.02, h - 0.34]) cyl(b, pal.enamelWhite, 0.022, 0.022, W, x + ex, y - W / 2, z, { seg: 8, rx: Math.PI / 2 });
    for (let i = 1; i < 6; i++) cyl(b, pal.enamelWhite, 0.011, 0.011, 0.34, x + ex, h - 0.36, z - W / 2 + (i * W) / 6, { seg: 6 });
  }
  for (const s of [-1, 1]) box(b, pal.enamelWhite, L, 0.07, 0.04, x, 0.42, z + (s * W) / 2);
  box(b, pal.paper, L - 0.1, 0.18, W - 0.06, x, 0.48, z);
  box(b, pal.enamelWhite, 0.42, 0.13, 0.66, x + 0.72, 0.66, z, { rz: 0.06 });
  if (made) {
    box(b, blanket, 1.34, 0.05, W, x - 0.34, 0.66, z);
    for (const s of [-1, 1]) box(b, blanket, 1.34, 0.2, 0.02, x - 0.34, 0.49, z + s * (W / 2 + 0.005));
    box(b, pal.enamelWhite, 0.2, 0.055, W + 0.01, x + 0.34, 0.662, z);
  } else {
    box(b, blanket, 0.85, 0.09, W - 0.1, x - 0.55, 0.66, z + 0.04, { ry: 0.14 });
    box(b, blanket, 0.5, 0.14, 0.5, x - 0.2, 0.67, z - 0.15, { ry: -0.5, rz: 0.08 });
  }
  b.colliderAt(x, z, L + 0.08, W + 0.08);
}

function addDripStand(b: Builder, pal: Palette, x: number, z: number): void {
  for (let i = 0; i < 3; i++) box(b, pal.steelLight, 0.5, 0.03, 0.04, x, 0.02, z, { ry: (i / 3) * Math.PI });
  cyl(b, pal.chrome, 0.016, 0.016, 1.85, x, 0, z, { seg: 8 });
  box(b, pal.chrome, 0.36, 0.02, 0.02, x, 1.85, z);
  cyl(b, pal.glass, 0.065, 0.065, 0.22, x + 0.16, 1.58, z, { seg: 12 });
  cyl(b, pal.ceramicGreen, 0.052, 0.052, 0.1, x + 0.16, 1.59, z, { seg: 12 });
  cyl(b, pal.paperOld, 0.005, 0.005, 0.7, x + 0.16, 0.88, z, { seg: 4 });
  b.colliderAt(x, z, 0.3, 0.3);
}

function buildSanatorium(def: InteriorDef): InteriorSceneHandle {
  const b = new Builder(1979);
  const pal = makePalette();
  const rnd = b.rnd;
  const floorMat = dressPainted(new THREE.MeshStandardMaterial({ map: tileTexture(rnd, 8, 8, ['#a59c87', '#968d79', '#b0a791', '#6f6a5c'], '#4a453a', 6, 5, 512, 512), roughness: 0.45 }), 'stone', 1.5);
  const wallMat = dressPainted(new THREE.MeshStandardMaterial({ map: plasterTexture(rnd, '#c8c2a6', 5, 2), roughness: 0.96 }), 'plaster');
  const ceilMat = dressPainted(new THREE.MeshStandardMaterial({ map: plasterTexture(rnd, '#9b988a', 4, 4, 256, 256, false), roughness: 0.98 }), 'plaster');
  const wainsMat = dressPainted(new THREE.MeshStandardMaterial({ map: plasterTexture(rnd, '#6f8a76', 6, 1, 384, 192), roughness: 0.55 }), 'plaster');
  const sh = buildShell(b, def, { floorMat, wallMat, ceilMat, wainscotMat: wainsMat, wainscotH: 1.45, wallT: 0.4, doorW: 2.6, doorH: 2.9, beam: { mat: pal.enamelWhite, along: 'x', spacing: 4.4, w: 0.3, h: 0.16 } });
  const { hw, hd, H } = sh;
  buildExit(b, sh, { label: 'WYJŚCIE DO PARKU', frameMat: pal.woodPale, glowColor: 0xdfe8c8, labelW: 2.3 });
  b.add(new THREE.HemisphereLight(0xdce6da, 0x39403a, 0.95));

  const glass = partitionGlass(0xcde8de, 0.15);
  const mintTile = dressPainted(new THREE.MeshStandardMaterial({ map: tileTexture(rnd, 8, 8, ['#8fb3a3', '#9fc0b0', '#86a598', '#a9b5ae'], '#d6d8cf', 4, 9, 512, 512), roughness: 0.28 }), 'stone', 1);
  const mintWall = dressPainted(new THREE.MeshStandardMaterial({ map: tileTexture(rnd, 10, 8, ['#a8c6b8', '#b4cec1', '#9ab8ab'], '#e2e2d8', 10, 1.2, 512, 512), roughness: 0.3 }), 'plaster');
  const water = new THREE.MeshStandardMaterial({ color: 0x4f8f88, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.8 });
  const white = dress(new THREE.MeshStandardMaterial({ color: 0xd9d6c8, roughness: 0.95 }), 'cloth');
  const blanket = dress(new THREE.MeshStandardMaterial({ color: 0x6d7f8a, roughness: 0.96 }), 'cloth');
  const leaf = new THREE.MeshStandardMaterial({ color: 0x3f7038, roughness: 0.75 });
  const green = dress(new THREE.MeshStandardMaterial({ color: 0x2c5a3a, roughness: 0.6 }), 'metal', 0.4);

  const wx = 4.8;
  const doorZ = 1.6;
  for (const [s, label] of [[-1, 'HYDROTERAPIA'], [1, 'SALA PACJENTÓW · 1979']] as const) {
    addPartition(b, { axis: 'z', at: s * wx, from: -hd, to: hd, door: { c: doorZ, w: 2.4, leaf: s }, lowMat: pal.enamelWhite, frameMat: pal.woodPale, glassMat: glass });
    addDoorPlate(b, pal, signTexture([label], { w: 768, h: 110, bg: '#e2e0d0', color: '#27483a', border: '#4c7a60', font: 'Arial, sans-serif' }), 'z', s * wx, doorZ, 2.4, 0.36);
  }

  // ---------------- hol kuracyjny
  const runner = dressPainted(new THREE.MeshStandardMaterial({ map: runnerTexture('#3f5f4c', '#c9bd8c', 1, 7), roughness: 0.97 }), 'cloth');
  floorPatch(b, runner, -1.2, 1.2, -5.6, hd - 0.15, 0.012);
  // lada recepcji
  box(b, pal.woodPale, 4.4, 1.04, 0.7, 0, 0, -6.4);
  box(b, pal.woodDark, 4.56, 0.08, 0.84, 0, 1.04, -6.4);
  for (let i = 0; i < 6; i++) box(b, pal.woodMid, 0.5, 0.72, 0.03, -1.75 + i * 0.7, 0.16, -6.04);
  b.collider(-2.28, 2.28, -6.82, -5.98);
  paintSign(b, signTexture(['RECEPCJA KURACYJNA'], { w: 640, h: 90, bg: '#27483a', color: '#efe9cf', border: '#c9bd8c' }), 2.6, 0.36, 0, 0.62, -5.99);
  addDeskLamp(b, pal, -1.6, 1.12, -6.55, 0.3, 8);
  addPaper(b, signTexture(['KSIĘGA', 'MELDUNKOWA', 'turnus XI 1979'], { w: 256, h: 180, bg: '#ded4b4', font: '"Courier New", monospace' }), 0.5, 0.36, -0.4, 1.123, -6.35, 0.1);
  cyl(b, pal.brass, 0.09, 0.11, 0.06, 0.7, 1.12, -6.25, { seg: 16 });
  sphere(b, pal.brass, 0.035, 0.7, 1.21, -6.25);
  box(b, pal.black, 0.3, 0.1, 0.24, 1.6, 1.12, -6.4);
  cyl(b, pal.black, 0.04, 0.04, 0.34, 1.6, 1.08, -6.4, { seg: 8, rz: Math.PI / 2 });
  addChair(b, pal, 0.3, -7.6, Math.PI, pal.fabric);
  // tablica kluczy i przegródki za recepcją
  box(b, pal.woodDark, 3.4, 1.7, 0.16, 0, 1.55, -hd + 0.1);
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 9; c++) {
      box(b, pal.black, 0.3, 0.3, 0.02, -1.48 + c * 0.37, 1.67 + r * 0.39, -hd + 0.19);
      if (rnd() > 0.45) box(b, pal.brass, 0.035, 0.14, 0.02, -1.48 + c * 0.37, 1.72 + r * 0.39, -hd + 0.21);
      else if (rnd() > 0.5) box(b, pal.paperOld, 0.2, 0.14, 0.03, -1.48 + c * 0.37, 1.69 + r * 0.39, -hd + 0.2, { rz: rnd() * 0.3 - 0.15 });
    }
  }
  addWallClock(b, pal, 0, 4.25, -hd + 0.02, 0, 0.55, 3, 14);
  paintSign(b, signTexture([{ text: 'SANATORIUM „BRZEZINA”' }, { text: 'Zdrowie ludu — dobrem narodu', size: 38, italic: true }], { w: 1024, h: 180, bg: '#dcd8c2', color: '#27483a', border: '#4c7a60' }), 5.0, 0.88, 0, 5.3, -hd + 0.04);
  paintSign(b, signTexture([{ text: 'ROZKŁAD DNIA', size: 46 }, { text: '7:00  pomiar temperatury', size: 30, weight: '400' }, { text: '10:00 kąpiel solankowa', size: 30, weight: '400' }, { text: '14:00 cisza leżakowa', size: 30, weight: '400' }, { text: '21:00 nie patrzeć na wodę', size: 30, weight: '400', color: '#8a2a1c' }], { w: 512, h: 420, bg: '#e4ddc2', border: '#4c7a60', borderWidth: 12 }), 1.35, 1.1, -3.4, 2.3, -hd + 0.06);
  for (const s of [-1, 1]) {
    for (const z of [6.0, -2.6]) addBench(b, pal.woodPale, s * 4.33, z, 2.2, -s * Math.PI / 2, { armrests: true });
    addFern(b, pal, leaf, s * 4.3, 8.6, 0.8);
    addFern(b, pal, leaf, s * 4.3, -0.55, 0.95);
    addFern(b, pal, leaf, s * 3.0, -hd + 0.7, 0.7);
    addFern(b, pal, leaf, s * 2.6, -6.4, 0);
  }
  addTable(b, pal, 3.0, 3.6, 0.8, 0.8, 0.5, pal.woodDark, pal.woodDark);
  for (let i = 0; i < 3; i++) box(b, i % 2 ? pal.paper : pal.paperOld, 0.32, 0.012, 0.44, 3.0, 0.571 + i * 0.013, 3.6, { ry: 0.4 + i * 0.35 });
  addChandelier(b, pal, 0, 2.4, H, 1.2, 24, 13);
  addChandelier(b, pal, 0, -4.0, H, 1.2, 22, 12);

  // ================= HYDROTERAPIA (lewa) =================
  floorPatch(b, mintTile, -hw + 0.06, -wx - 0.09, -hd + 0.06, hd - 0.06);
  box(b, mintWall, 0.05, 2.4, sh.d - 0.1, -hw + 0.03, 0, 0);
  box(b, mintWall, hw - wx - 0.1, 2.4, 0.05, -(hw + wx) / 2, 0, -hd + 0.03);
  const tubs = [-7.4, -3.1, 6.2];
  for (const z of tubs) {
    addBathtub(b, pal, water, -hw + 1.55, z);
    // rury i krany
    for (const [dz, mat] of [[-0.22, pal.copper], [0.22, pal.steelLight]] as const) {
      cyl(b, mat, 0.045, 0.045, 3.1, -hw + 0.14, 0, z + dz, { seg: 8 });
      cyl(b, mat, 0.04, 0.04, 0.38, -hw + 0.33, 0.93 - 0.19, z + dz, { seg: 8, rz: Math.PI / 2 });
      cyl(b, mat, 0.035, 0.035, 0.14, -hw + 0.5, 0.78, z + dz, { seg: 8 });
      meshAt(b, new THREE.TorusGeometry(0.09, 0.018, 8, 16), pal.rust, -hw + 0.24, 1.45, z + dz, { ry: Math.PI / 2 });
    }
    box(b, pal.enamelWhite, 0.36, 0.05, 0.36, -hw + 3.0, 0.44, z + 0.55);
    for (const lx of [-0.13, 0.13]) for (const lz of [-0.13, 0.13]) cyl(b, pal.steelLight, 0.015, 0.015, 0.44, -hw + 3.0 + lx, 0, z + 0.55 + lz, { seg: 6 });
    box(b, white, 0.34, 0.09, 0.3, -hw + 3.0, 0.49, z + 0.55);
    b.colliderAt(-hw + 3.0, z + 0.55, 0.42, 0.42);
  }
  cyl(b, pal.copper, 0.07, 0.07, sh.d - 0.4, -hw + 0.14, 3.1 - (sh.d - 0.4) / 2, 0, { seg: 10, rx: Math.PI / 2 });
  for (const z of [-5.25, -0.95, 8.4]) addFoldingScreen(b, pal, white, -hw + 1.9, z, 3.0);
  // stół do masażu i wózek z solanką
  addTable(b, pal, -6.9, -6.3, 0.85, 2.0, 0.72, pal.enamelWhite, pal.steelLight);
  box(b, white, 0.78, 0.09, 1.92, -6.9, 0.79, -6.3);
  addTable(b, pal, -6.6, 7.4, 1.0, 0.6, 0.78, pal.steelLight, pal.steelLight);
  for (let i = 0; i < 6; i++) cyl(b, i % 2 ? pal.ceramicGreen : pal.glass, 0.055, 0.055, 0.18 + (i % 3) * 0.05, -6.95 + i * 0.14, 0.85, 7.4 + (i % 2) * 0.1, { seg: 10 });
  for (let i = 0; i < 4; i++) {
    box(b, pal.steelLight, 0.04, 0.04, 0.5, -wx - 0.5 - i * 0.5, 1.7, -hd + 0.14);
    box(b, i % 2 ? white : blanket, 0.34, 0.7, 0.05, -wx - 0.5 - i * 0.5, 1.02, -hd + 0.18);
  }
  paintSign(b, signTexture(['KĄPIEL SOLANKOWA', 'max 20 minut · nie zanurzać głowy'], { w: 768, h: 180, bg: '#e2e0d0', color: '#27483a', border: '#4c7a60' }), 3.0, 0.7, -(hw + wx) / 2, 3.0, -hd + 0.1);
  for (const z of [-5.2, 2.0, 8.4]) addWindow(b, -hw + 0.07, 3.6, z, 1.5, 1.5, Math.PI / 2, { frameMat: pal.enamelWhite, paneColor: 0x87a8a4 });
  addHangingBulb(b, pal, -8.6, -4.6, H, 1.6, { intensity: 24, distance: 12, color: 0xdff0e4, glowColor: 0xeaf6ee, shadeMat: pal.enamelWhite, seed: 3.3, flicker: 0.04 });
  addHangingBulb(b, pal, -8.6, 4.8, H, 1.6, { intensity: 18, distance: 11, color: 0xdff0e4, glowColor: 0xeaf6ee, shadeMat: pal.enamelWhite, seed: 6.1, flicker: 0.12 });

  // ================= SALA PACJENTÓW 1979 (prawa) =================
  const lino = dressPainted(new THREE.MeshStandardMaterial({ map: tileTexture(rnd, 4, 4, ['#8d7a5c', '#98855f', '#837152'], '#5a4c36', 3.5, 9), roughness: 0.6 }), 'concrete', 0.6);
  floorPatch(b, lino, wx + 0.09, hw - 0.06, -hd + 0.06, hd - 0.06);
  [-7.8, -3.9, 0.0, 3.9].forEach((z, i) => {
    addHospitalBed(b, pal, blanket, hw - 1.25, z, i % 2 === 0);
    // szafka nocna
    box(b, pal.enamelWhite, 0.5, 0.72, 0.48, hw - 0.4, 0, z + 0.95);
    box(b, pal.steelLight, 0.02, 0.03, 0.2, hw - 0.66, 0.5, z + 0.95);
    box(b, pal.woodPale, 0.54, 0.03, 0.52, hw - 0.4, 0.72, z + 0.95);
    cyl(b, pal.glass, 0.035, 0.03, 0.11, hw - 0.45, 0.75, z + 0.85, { seg: 10 });
    for (let k = 0; k < 2; k++) cyl(b, k ? pal.rust : pal.ceramicGreen, 0.025, 0.025, 0.07, hw - 0.35 + k * 0.07, 0.75, z + 1.05, { seg: 8 });
    b.colliderAt(hw - 0.4, z + 0.95, 0.56, 0.54);
    addDripStand(b, pal, hw - 2.0, z - 0.85);
    paintSign(b, signTexture([`ŁÓŻKO ${i + 1}`, i === 2 ? '______' : 'turnus XI 1979'], { w: 256, h: 140, bg: '#e2e0d0', color: '#27322a' }), 0.55, 0.3, hw - 0.07, 1.75, z, -Math.PI / 2);
    if (i < 3) addWindow(b, hw - 0.02, 3.1, z + 1.95, 1.3, 1.7, -Math.PI / 2, { frameMat: pal.enamelWhite, paneColor: 0x6f8c8f, curtainMat: white });
  });
  // korkowa tablica zabiegów na stojaku, tyłem do przeszklonej ścianki
  {
    for (const z of [3.45, 4.55]) box(b, pal.woodDark, 0.07, 2.0, 0.07, 5.12, 0, z);
    box(b, pal.woodPale, 0.06, 1.0, 1.3, 5.12, 0.95, 4.0);
    paintSign(b, signTexture([{ text: 'ZABIEGI', size: 56 }, { text: '█████  kąpiel 10:00', size: 32, weight: '400' }, { text: '█████  kąpiel 10:20', size: 32, weight: '400' }, { text: '█████  inhalacje', size: 32, weight: '400' }, { text: '█████  kąpiel 2:14', size: 32, weight: '400', color: '#8a2a1c' }], { w: 512, h: 384, bg: '#b58c58', color: '#2c2016', border: '#5a3d22' }), 1.18, 0.89, 5.156, 1.45, 4.0, Math.PI / 2);
    b.collider(4.9, 5.2, 3.4, 4.6);
  }
  // parawan między łóżkami a przejściem
  addFoldingScreen(b, pal, white, 9.4, -5.85, 2.2);
  // stolik lekarza z teczką z 1979 r.
  {
    const x = 7.5;
    const z = 6.6;
    addTable(b, pal, x, z, 1.8, 0.95, 0.75, pal.woodMid, pal.woodDark);
    addDeskLamp(b, pal, x - 0.7, 0.82, z - 0.2, 0.7, 8);
    box(b, pal.rustDark, 0.52, 0.045, 0.68, x, 0.82, z, { ry: 0.12 });
    addPaper(b, signTexture(['TECZKA 1979', { text: 'Sanatorium Brzezina', size: 30 }, { text: 'NIE WYPISYWAĆ', size: 40, color: '#8a2a1c' }], { w: 320, h: 420, bg: '#c9a96e', border: '#6a4a26' }), 0.46, 0.62, x, 0.869, z, 0.12);
    for (let i = 0; i < 3; i++) box(b, i % 2 ? pal.paper : pal.paperOld, 0.3, 0.012, 0.42, x + 0.55, 0.822 + i * 0.013, z + 0.05, { ry: -0.3 + i * 0.2 });
    addChair(b, pal, x, z + 1.0, 0, pal.fabric);
  }
  for (let i = 0; i < 3; i++) addFilingCabinet(b, pal, 6.6 + i * 0.82, -hd + 0.4, 0, { bodyMat: i % 2 ? green : pal.tinBlue, h: 1.6, openDrawer: i === 1 ? 2 : undefined });
  paintSign(b, signTexture([{ text: 'LISTOPAD 1979', size: 52, color: '#8a2a1c' }, { text: '14', size: 160 }, { text: 'środa', size: 36 }], { w: 320, h: 360, bg: '#ece5cc', border: '#8a2a1c' }), 0.7, 0.8, 10.4, 2.4, -hd + 0.06);
  addHangingBulb(b, pal, 8.4, -4.4, H, 1.7, { intensity: 22, distance: 12, sway: 0.008, seed: 1.4 }).pivot.userData.live = true;
  addHangingBulb(b, pal, 8.4, 4.2, H, 1.7, { intensity: 18, distance: 11, seed: 5.2 });
  saltDrift(b, pal.salt, -hw + 0.6, hd - 0.6, 0.45);
  saltDrift(b, pal.salt, hw - 0.6, hd - 0.7, 0.4);

  return finishRoom(b);
}

/* -------------------------------------------------------------------------- */
/*  16. HALA TURBIN ELEKTROWNI „ZAPORA 47”                                    */
/* -------------------------------------------------------------------------- */

function hazardTexture(rx: number, ry: number): THREE.CanvasTexture {
  return canvasTexture(
    128,
    128,
    (ctx) => {
      ctx.fillStyle = '#d3a21f';
      ctx.fillRect(0, 0, 128, 128);
      ctx.fillStyle = '#1a1712';
      for (let i = -128; i < 256; i += 64) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i + 32, 0);
        ctx.lineTo(i - 96, 128);
        ctx.lineTo(i - 128, 128);
        ctx.fill();
      }
    },
    rx,
    ry,
  );
}

function gaugeTexture(label: string, unit: string): THREE.CanvasTexture {
  return canvasTexture(256, 256, (ctx) => {
    ctx.fillStyle = '#e6dfc4';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#1d1a14';
    ctx.lineWidth = 3;
    for (let i = 0; i <= 20; i++) {
      const a = Math.PI * (1.17 - (i / 20) * 1.34);
      const r0 = i % 5 === 0 ? 84 : 94;
      ctx.beginPath();
      ctx.moveTo(128 + Math.cos(a) * r0, 140 - Math.sin(a) * r0);
      ctx.lineTo(128 + Math.cos(a) * 106, 140 - Math.sin(a) * 106);
      ctx.stroke();
    }
    ctx.strokeStyle = '#a32a1a';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.arc(128, 140, 112, Math.PI * 1.67, Math.PI * 1.89);
    ctx.stroke();
    ctx.fillStyle = '#1d1a14';
    ctx.textAlign = 'center';
    ctx.font = '700 28px Arial, sans-serif';
    ctx.fillText(label, 128, 190);
    ctx.font = '22px Arial, sans-serif';
    ctx.fillText(unit, 128, 220);
  });
}

/** Zegar wskaźnikowy z drgającą wskazówką, zwrócony w +Z. */
function addGauge(b: Builder, pal: Palette, tex: THREE.Texture, x: number, y: number, z: number, r: number, base: number, seed: number): void {
  cyl(b, pal.brassDark, r + 0.035, r + 0.035, 0.06, x, y - 0.03, z, { seg: 22, rx: Math.PI / 2 });
  meshAt(b, new THREE.CircleGeometry(r, 26), paintMaterial(tex, false), x, y, z + 0.033);
  const g = new THREE.Group();
  g.position.set(x, y - r * 0.09, z + 0.042);
  g.userData.live = true;
  b.add(g);
  box(b, pal.black, r * 0.06, r * 0.82, 0.006, 0, 0, 0, { parent: g });
  b.updaters.push((t) => void (g.rotation.z = base + Math.sin(t * 1.3 + seed) * 0.12 + Math.sin(t * 7.1 + seed * 3) * 0.025));
}

/** Rząd migających kontrolek (instancje). */
function addBlinkers(b: Builder, spots: Array<[number, number, number]>, radius = 0.032): void {
  if (!spots.length) return;
  const palette = [0xff4a2a, 0xffb02e, 0x6fe06a, 0x8fd8ff];
  const cols = spots.map((_, i) => new THREE.Color(palette[(i * 7 + 3) % palette.length]));
  const seeds = spots.map(() => b.rnd() * 20);
  const dots = instanced(b, new THREE.SphereGeometry(radius, 8, 6), glowMaterial(0xffffff), spots.map(([x, y, z]) => matrixAt(x, y, z)), cols);
  const c = new THREE.Color();
  b.updaters.push((t) => {
    cols.forEach((col, i) => dots.setColorAt(i, c.copy(col).multiplyScalar(Math.sin(t * (1.3 + (seeds[i] % 3)) + seeds[i] * 5) > -0.25 ? 1.5 : 0.16)));
    dots.instanceColor!.needsUpdate = true;
  });
}

interface TurbineMats {
  body: THREE.Material;
  dark: THREE.Material;
  hazard: THREE.Material;
}

/** Hydrozespół o pionowej osi: spirala w posadzce, wirujący wirnik generatora na górze. */
function addTurbine(b: Builder, pal: Palette, m: TurbineMats, x: number, z: number, n: number, tall: boolean, phase: number): void {
  floorPatch(b, m.hazard, x - 2.45, x + 2.45, z - 2.45, z + 2.45, 0.008);
  cyl(b, pal.concreteDark, 2.2, 2.3, 0.24, x, 0, z, { seg: 40 });
  // spirala dopływowa
  meshAt(b, new THREE.TorusGeometry(1.72, 0.42, 14, 48), m.body, x, 0.66, z, { rx: Math.PI / 2 });
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    meshAt(b, new THREE.TorusGeometry(0.44, 0.035, 6, 18), pal.steel, x + Math.cos(a) * 1.72, 0.66, z + Math.sin(a) * 1.72, { ry: -a });
    cyl(b, pal.steelLight, 0.04, 0.04, 0.5, x + Math.cos(a) * 1.3, 0.95, z + Math.sin(a) * 1.3, { seg: 6 });
  }
  cyl(b, m.body, 1.3, 1.45, 1.0, x, 0.24, z, { seg: 36 });
  cyl(b, pal.steel, 1.46, 1.46, 0.1, x, 1.24, z, { seg: 36 });
  // wirnik
  const rotor = new THREE.Group();
  rotor.position.set(x, 1.34, z);
  rotor.userData.live = true;
  b.add(rotor);
  const p = { parent: rotor };
  cyl(b, m.dark, 1.02, 1.02, 0.72, 0, 0, 0, { seg: 32, ...p });
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    box(b, i % 3 ? pal.copper : m.hazard, 0.1, 0.66, 0.26, Math.cos(a) * 1.08, 0.03, Math.sin(a) * 1.08, { ry: -a, ...p });
  }
  cyl(b, pal.steel, 1.22, 1.22, 0.09, 0, 0.72, 0, { seg: 32, ...p });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    box(b, i === 0 ? m.hazard : pal.steelLight, 1.02, 0.09, 0.17, Math.cos(a) * 0.62, 0.81, Math.sin(a) * 0.62, { ry: -a, ...p });
    sphere(b, pal.brass, 0.065, Math.cos(a) * 1.08, 0.92, Math.sin(a) * 1.08, 1, 0.7, 1, p);
  }
  cyl(b, pal.chrome, 0.28, 0.34, 0.34, 0, 0.81, 0, { seg: 20, ...p });
  b.updaters.push((t) => void (rotor.rotation.y = t * 1.9 + phase));
  if (tall) {
    // wzbudnica na kolumnie
    cyl(b, pal.steel, 0.13, 0.13, 1.0, x, 2.45, z, { seg: 12 });
    cyl(b, m.body, 0.66, 0.72, 0.62, x, 3.4, z, { seg: 24 });
    cyl(b, pal.brass, 0.68, 0.68, 0.08, x, 4.02, z, { seg: 24 });
    sphere(b, m.body, 0.6, x, 4.08, z, 1, 0.5, 1, { seg: 18 });
    sphere(b, glowMaterial(n === 3 ? 0xff5030 : 0x78e878), 0.09, x, 4.42, z);
  }
  paintSign(b, signTexture([`HYDROZESPÓŁ ${n}`, '47 MW · 1954'], { w: 384, h: 140, bg: '#20231f', color: '#e8d79a', border: '#c79a2c', font: 'Arial, sans-serif' }), 1.1, 0.4, x, 0.72, z + 2.2);
  // barierka z trzech stron + z tyłu rurociąg
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    cyl(b, m.hazard, 0.03, 0.03, 1.0, x + Math.cos(a) * 2.28, 0, z + Math.sin(a) * 2.28, { seg: 6 });
  }
  meshAt(b, new THREE.TorusGeometry(2.28, 0.032, 6, 48), m.hazard, x, 1.0, z, { rx: Math.PI / 2 });
  // zderzak ośmiokątny (dwa prostokąty)
  b.colliderAt(x, z, 4.6, 2.8);
  b.colliderAt(x, z, 2.8, 4.6);
  b.colliderAt(x, z, 3.7, 3.7);
}

function buildPowerPlant(def: InteriorDef): InteriorSceneHandle {
  const b = new Builder(4747);
  const pal = makePalette();
  const rnd = b.rnd;
  const floorMat = dressPainted(new THREE.MeshStandardMaterial({ map: tileTexture(rnd, 4, 4, ['#6a685f', '#716f66', '#63615a', '#6e6b60'], '#3a382f', 5, 4, 512, 512), roughness: 0.6 }), 'concrete');
  const wallMat = dressPainted(new THREE.MeshStandardMaterial({ map: concreteTexture(rnd, '#8a887c', 5, 2), roughness: 0.96 }), 'concrete');
  const ceilMat = dressPainted(new THREE.MeshStandardMaterial({ map: concreteTexture(rnd, '#4f4e48', 5, 4), roughness: 0.98 }), 'concrete');
  const tileWall = dressPainted(new THREE.MeshStandardMaterial({ map: tileTexture(rnd, 8, 6, ['#4f6e68', '#587872', '#48655f'], '#b9bfb4', 14, 1.6), roughness: 0.4 }), 'plaster');
  const sh = buildShell(b, def, { floorMat, wallMat, ceilMat, wainscotMat: tileWall, wainscotH: 1.8, wallT: 0.6, doorW: 3.0, doorH: 3.2, beam: { mat: pal.ironDark, along: 'x', spacing: 3.6, w: 0.28, h: 0.18 } });
  const { hw, hd, H } = sh;
  buildExit(b, sh, { label: 'WYJŚCIE NA KORONĘ ZAPORY', frameMat: pal.rustDark, intensity: 26, labelW: 3.0, labelBg: '#20231f', labelFg: '#e8d79a' });
  b.add(new THREE.HemisphereLight(0xd0dcd6, 0x3a3428, 1.0));

  const hazard = new THREE.MeshStandardMaterial({ map: hazardTexture(4, 4), roughness: 0.65 });
  const yellow = new THREE.MeshStandardMaterial({ map: hazardTexture(14, 1), roughness: 0.55 });
  const body = dress(new THREE.MeshStandardMaterial({ color: 0x3f6a62, roughness: 0.42, metalness: 0.45 }), 'metal', 0.6);
  const dark = dress(new THREE.MeshStandardMaterial({ color: 0x23302f, roughness: 0.5, metalness: 0.55 }), 'metal', 0.6);
  const pipe = dress(new THREE.MeshStandardMaterial({ color: 0x6c4a33, roughness: 0.55, metalness: 0.4 }), 'metal');
  const cream = dress(new THREE.MeshStandardMaterial({ color: 0x9c9a82, roughness: 0.5, metalness: 0.2 }), 'metal', 0.5);
  const glass = partitionGlass(0xc4dcd8, 0.13);

  // ---------------- hydrozespoły
  const tz = 1.6;
  [-8.9, 0, 8.9].forEach((x, i) => addTurbine(b, pal, { body, dark, hazard }, x, tz, i + 1, i !== 1, i * 1.3));

  // wodowskaz kontrolny na słupku
  cyl(b, pipe, 0.06, 0.08, 1.05, -6.8, 0, 3.6, { seg: 10 });
  addGauge(b, pal, gaugeTexture('WODOWSKAZ', '1947'), -6.8, 1.3, 3.6, 0.26, -0.55, 4.7);
  b.colliderAt(-6.8, 3.6, 0.3, 0.3);

  // ---------------- rurociągi
  const run = (mat: THREE.Material, r: number, x: number, y: number, z: number, len: number, axis: 'x' | 'z'): void => {
    if (axis === 'x') cyl(b, mat, r, r, len, x, y - len / 2, z, { seg: 20, rz: Math.PI / 2 });
    else cyl(b, mat, r, r, len, x, y - len / 2, z, { seg: 20, rx: Math.PI / 2 });
  };
  for (const s of [-1, 1]) {
    run(pipe, 0.55, s * (hw - 0.75), 4.4, 0.25, sh.d - 0.7, 'z');
    run(body, 0.24, s * (hw - 0.45), 3.15, 0.25, sh.d - 0.7, 'z');
    for (let z = -8; z <= 8; z += 4) {
      run(pal.steel, 0.62, s * (hw - 0.75), 4.4, z, 0.14, 'z');
      box(b, pal.ironDark, 0.8, 0.12, 0.24, s * (hw - 0.4), 3.72, z);
    }
    // pion spustowy z zaworem
    cyl(b, pipe, 0.38, 0.38, 4.4, s * (hw - 0.75), 0, 6.4, { seg: 18 });
    sphere(b, pipe, 0.56, s * (hw - 0.75), 4.4, 6.4);
    meshAt(b, new THREE.TorusGeometry(0.42, 0.045, 8, 24), pal.velvetRed, s * (hw - 1.25), 1.5, 6.4, { ry: Math.PI / 2 });
    for (const a of [0, Math.PI / 3, -Math.PI / 3]) box(b, pal.velvetRed, 0.04, 0.82, 0.05, s * (hw - 1.25), 1.09, 6.4, { rx: a });
    b.colliderAt(s * (hw - 0.75), 6.4, 1.4, 1.1);
  }
  run(pipe, 0.42, 0, 6.6, tz - 2.9, sh.w - 0.3, 'x');
  for (const x of [-8.9, 0, 8.9]) {
    // zasilanie spirali: kolano w dół z kolektora pod stropem
    cyl(b, pipe, 0.3, 0.3, 5.9, x + 1.55, 0.7, tz - 2.9, { seg: 16 });
    sphere(b, pipe, 0.42, x + 1.55, 6.6, tz - 2.9);
    sphere(b, pipe, 0.38, x + 1.55, 0.7, tz - 2.9);
    run(pipe, 0.3, x + 1.55, 0.7, tz - 2.2, 1.4, 'z');
    for (const y of [1.8, 3.6, 5.4]) cyl(b, pal.steel, 0.36, 0.36, 0.1, x + 1.55, y, tz - 2.9, { seg: 16 });
    b.colliderAt(x + 1.55, tz - 2.75, 0.75, 1.1);
  }

  // ---------------- suwnica bramowa
  for (const s of [-1, 1]) {
    box(b, pal.iron, 0.22, 0.28, sh.d - 0.2, s * (hw - 0.14), 5.55, 0);
    for (let z = -8; z <= 8; z += 4) box(b, pal.concreteDark, 0.3, 5.55, 0.5, s * (hw - 0.15), 0, z);
  }
  const cz = -3.5;
  for (const dz of [-0.42, 0.42]) {
    box(b, yellow, sh.w - 0.5, 0.42, 0.2, 0, 5.1, cz + dz);
    box(b, pal.iron, sh.w - 0.5, 0.06, 0.3, 0, 5.07, cz + dz);
  }
  for (const s of [-1, 1]) {
    box(b, yellow, 0.5, 0.3, 1.3, s * (hw - 0.45), 5.8, cz);
    for (const dz of [-0.42, 0.42]) box(b, pal.iron, 0.14, 0.4, 0.14, s * (hw - 0.45), 5.45, cz + dz);
  }
  const trolley = new THREE.Group();
  trolley.position.set(3, 0, cz);
  trolley.userData.live = true;
  b.add(trolley);
  box(b, dark, 1.1, 0.42, 1.2, 0, 5.53, 0, { parent: trolley });
  box(b, yellow, 1.14, 0.1, 1.24, 0, 5.95, 0, { parent: trolley });
  for (const s of [-0.12, 0.12]) cyl(b, pal.ironDark, 0.014, 0.014, 1.7, s, 3.85, 0, { seg: 5, parent: trolley });
  box(b, yellow, 0.42, 0.26, 0.26, 0, 3.61, 0, { parent: trolley });
  meshAt(b, new THREE.TorusGeometry(0.16, 0.035, 8, 18, Math.PI * 1.5), pal.iron, 0, 3.43, 0, { parent: trolley });
  b.updaters.push((t) => void (trolley.position.x = Math.sin(t * 0.13) * 7.5));

  // ---------------- agregaty i narzędziownia po bokach
  for (const s of [-1, 1]) {
    for (const z of [-7.2, -9.3]) {
      box(b, cream, 2.2, 2.0, 1.4, s * 11.4, 0, z);
      for (let i = 0; i < 9; i++) box(b, pal.ironDark, 0.06, 1.5, 0.06, s * 11.4 - 0.9 + i * 0.22, 0.25, z + 0.72);
      for (let i = 0; i < 3; i++) cyl(b, pal.ceramic, 0.09, 0.12, 0.42, s * 11.4 - 0.6 + i * 0.6, 2.0, z, { seg: 10 });
      b.colliderAt(s * 11.4, z, 2.3, 1.5);
    }
    paintSign(b, signTexture(['WYSOKIE NAPIĘCIE', '⚡ 15 kV ⚡'], { w: 384, h: 140, bg: '#e0b52a', color: '#1a1712', border: '#1a1712', font: 'Arial, sans-serif' }), 1.3, 0.48, s * 11.4, 1.3, -6.42);
  }
  addTable(b, pal, -11.6, 9.3, 2.6, 0.8, 0.86, pal.steel, pal.ironDark);
  for (let i = 0; i < 5; i++) box(b, i % 2 ? pal.rust : pal.chrome, 0.07, 0.04, 0.42, -12.5 + i * 0.3, 0.93, 9.3, { ry: i * 0.35 - 0.6 });
  box(b, pal.velvetRed, 0.62, 0.24, 0.3, -10.8, 0.93, 9.3);
  for (let i = 0; i < 4; i++) {
    cyl(b, i % 2 ? dark : pal.rust, 0.36, 0.36, 0.95, 10.6 + (i % 3) * 0.8, 0, 9.3 - (i > 2 ? 0.8 : 0), { seg: 16 });
    b.colliderAt(10.6 + (i % 3) * 0.8, 9.3 - (i > 2 ? 0.8 : 0), 0.76, 0.76);
  }
  for (const x of [-4.2, 4.2]) {
    cyl(b, pal.velvetRed, 0.11, 0.11, 0.62, x, 0.7, hd - 0.16, { seg: 12 });
    box(b, pal.black, 0.06, 0.12, 0.06, x, 1.32, hd - 0.16);
  }
  paintSign(b, signTexture([{ text: 'ELEKTROWNIA WODNA „ZAPORA 47”' }, { text: 'PRĄD DLA WSZYSTKICH — WODA NAD WSZYSTKIM', size: 36 }], { w: 1024, h: 180, bg: '#7a1f1a', color: '#f4e3b0', border: '#c49a4c', font: 'Arial, sans-serif' }), 7.4, 1.3, -hw + 0.04, 6.3, -1.0, Math.PI / 2);
  paintSign(b, signTexture(['DNI BEZ WYPADKU:', { text: '0', size: 90, color: '#8a2a1c' }], { w: 512, h: 200, bg: '#dcd4b4', border: '#27322a' }), 2.0, 0.8, hw - 0.04, 2.8, 2.6, -Math.PI / 2);
  for (let z = -8; z <= 8; z += 4) for (const s of [-1, 1]) addWindow(b, s * (hw - 0.02), 6.5, z + 1.9, 1.2, 1.5, -s * Math.PI / 2, { frameMat: pal.ironDark, paneColor: 0x6b8798 });

  // lampy hali (klosze bez własnych świateł + 4 mocne źródła)
  const lampGlow = glowMaterial(0xfff0c8);
  for (const x of [-9.5, -3.2, 3.2, 9.5]) {
    for (const z of [-2.8, 6.6]) {
      cyl(b, pal.ironDark, 0.012, 0.012, 0.9, x, H - 0.9, z, { seg: 5 });
      cyl(b, pal.tinBlueDark, 0.12, 0.42, 0.28, x, H - 1.18, z, { seg: 18 });
      cyl(b, lampGlow, 0.34, 0.34, 0.02, x, H - 1.2, z, { seg: 18 });
    }
  }
  for (const [x, z] of [[-7, -1.5], [7, -1.5], [-6, 6.5], [6, 6.5]]) pointLight(b, 0xffe0b0, 40, 16, x, 5.2, z);

  // ================= STEROWNIA =================
  const zw = -5.4;
  const sx = 8.2;
  const vinyl = dressPainted(new THREE.MeshStandardMaterial({ map: tileTexture(rnd, 6, 6, ['#7b6a4c', '#86754f', '#6f5f43'], '#4a3f2c', 7, 3), roughness: 0.55 }), 'concrete', 0.6);
  floorPatch(b, vinyl, -sx, sx, -hd + 0.05, zw, 0.01);
  addPartition(b, { axis: 'x', at: zw, from: -sx, to: sx, door: { c: 0, w: 2.6, leaf: 1 }, lowMat: cream, frameMat: pal.iron, glassMat: glass, h: 2.1, lowH: 0.95 });
  for (const s of [-1, 1]) addPartition(b, { axis: 'z', at: s * sx, from: -hd, to: zw, lowMat: cream, frameMat: pal.iron, glassMat: glass, h: 2.1, lowH: 0.95 });
  // szyld na tylnej ścianie — tabliczka nad drzwiami wisiałaby tuż przed kamerą
  paintSign(b, signTexture(['STEROWNIA'], { w: 512, h: 100, bg: '#20231f', color: '#e8d79a', border: '#c79a2c', font: 'Arial, sans-serif' }), 2.6, 0.5, 0, 4.3, -hd + 0.04);
  // pulpit pod ścianą północną
  const panelZ = -hd + 0.55;
  box(b, cream, 8.6, 0.86, 0.8, 0, 0, panelZ);
  box(b, dark, 8.7, 0.1, 0.62, 0, 0.9, panelZ + 0.2, { rx: 0.22 });
  box(b, cream, 8.6, 1.35, 0.26, 0, 0.86, panelZ - 0.27);
  box(b, pal.iron, 8.7, 0.07, 0.32, 0, 2.21, panelZ - 0.27);
  b.collider(-4.4, 4.4, -hd, panelZ + 0.55);
  const gauges = [gaugeTexture('NAPIĘCIE', 'kV'), gaugeTexture('OBROTY', 'obr/min'), gaugeTexture('CIŚNIENIE', 'atm'), gaugeTexture('CZĘSTOTL.', 'Hz')];
  for (let i = 0; i < 9; i++) addGauge(b, pal, gauges[i % 4], -3.72 + i * 0.93, 1.72, panelZ - 0.11, 0.3, 0.7 - (i % 5) * 0.34, i * 1.7);
  const lamps: Array<[number, number, number]> = [];
  for (let i = 0; i < 36; i++) lamps.push([-4.1 + i * 0.234, 1.2, panelZ - 0.12]);
  for (let i = 0; i < 24; i++) lamps.push([-3.9 + i * 0.34, 0.99, panelZ + 0.2]);
  addBlinkers(b, lamps);
  for (let i = 0; i < 18; i++) {
    box(b, pal.black, 0.09, 0.03, 0.09, -3.9 + i * 0.46, 0.93, panelZ + 0.36, { rx: 0.22 });
    cyl(b, i % 4 ? pal.chrome : pal.velvetRed, 0.012, 0.018, 0.09, -3.9 + i * 0.46, 0.94, panelZ + 0.36, { seg: 6, rx: (i % 3) * 0.35 - 0.35 });
  }
  // tablica poziomu rzeki
  const river = canvasTexture(512, 640, (ctx, w) => {
    ctx.fillStyle = '#10262f';
    ctx.fillRect(0, 0, w, 640);
    ctx.fillStyle = '#e8dfc0';
    ctx.textAlign = 'center';
    ctx.font = '700 40px Arial, sans-serif';
    ctx.fillText('POZIOM RZEKI', w / 2, 54);
    ctx.strokeStyle = '#9fc8cc';
    ctx.lineWidth = 4;
    ctx.strokeRect(70, 90, 110, 500);
    ctx.fillStyle = '#2f7f8c';
    ctx.fillRect(74, 130, 102, 456);
    ctx.textAlign = 'left';
    ctx.font = '700 34px "Courier New", monospace';
    [['+4,8 m', 'WYSOKA', 130], ['+2,3 m', 'ODPŁYW I', 250], ['+0,2 m', 'PROGI', 370], ['−2,4 m', 'DNO', 520]].forEach(([m, name, y], i) => {
      ctx.strokeStyle = i ? '#e8dfc0' : '#ff6a4a';
      ctx.beginPath();
      ctx.moveTo(180, y as number);
      ctx.lineTo(226, y as number);
      ctx.stroke();
      ctx.fillStyle = i ? '#e8dfc0' : '#ff6a4a';
      ctx.fillText(m as string, 240, (y as number) + 11);
      ctx.font = '26px Arial, sans-serif';
      ctx.fillText(name as string, 240, (y as number) + 45);
      ctx.font = '700 34px "Courier New", monospace';
    });
  });
  box(b, pal.iron, 2.0, 2.45, 0.08, 5.9, 1.05, -hd + 0.05);
  paintSign(b, river, 1.85, 2.3, 5.9, 2.27, -hd + 0.1);
  addBlinkers(b, [[5.12, 2.92, -hd + 0.13]], 0.06);
  // schemat zapory
  paintSign(b, riverPlanTexture(), 2.7, 1.8, -5.9, 2.15, -hd + 0.06);
  // szafy przekaźnikowe
  for (const s of [-1, 1]) {
    for (const z of [-9.6, -8.6]) {
      box(b, cream, 0.6, 2.2, 0.92, s * (sx - 0.45), 0, z);
      box(b, pal.ironDark, 0.02, 1.9, 0.02, s * (sx - 0.76), 0.15, z);
      b.colliderAt(s * (sx - 0.45), z, 0.66, 0.98);
    }
    addBlinkers(b, Array.from({ length: 12 }, (_, i): [number, number, number] => [s * (sx - 0.77), 1.95 - Math.floor(i / 4) * 0.18, -9.85 + (i % 4) * 0.16 + (i > 7 ? 1 : 0)]), 0.025);
  }
  // biurko inżyniera Henryka
  {
    const x = -5.3;
    const z = -7.3;
    addTable(b, pal, x, z, 1.9, 0.95, 0.75, pal.woodMid, pal.woodDark);
    addDeskLamp(b, pal, x - 0.75, 0.82, z - 0.2, 0.7, 9);
    addPaper(b, signTexture(['DZIENNIK ZMIANY', 'inż. Henryk', 'woda rośnie bez deszczu'], { w: 384, h: 260, bg: '#ded4b4', font: '"Courier New", monospace' }), 0.6, 0.4, x, 0.823, z + 0.1, 0.08);
    cyl(b, pal.ceramicGreen, 0.055, 0.05, 0.11, x + 0.6, 0.82, z + 0.25, { seg: 12 });
    box(b, pal.woodDark, 0.26, 0.2, 0.03, x + 0.55, 0.82, z - 0.3, { rx: -0.2, ry: -0.3 });
    for (let i = 0; i < 3; i++) box(b, i % 2 ? pal.fabricBlue : pal.sepia, 0.26, 0.05, 0.36, x + 0.72, 0.82 + i * 0.052, z - 0.05, { ry: i * 0.2 - 0.2 });
    addChair(b, pal, x, z + 1.0, 0, pal.fabricBlue);
  }
  addTable(b, pal, 5.4, -7.3, 1.5, 0.85, 0.75, pal.steel, pal.ironDark);
  addTypewriter(b, pal, 5.3, 0.82, -7.3, 0.2);
  addChair(b, pal, 5.4, -6.4, 0, pal.fabric);
  addChair(b, pal, 1.8, -8.6, 0.15, pal.velvetDark);
  addWallClock(b, pal, 0, 3.4, -hd + 0.02, 0, 0.45, 4, 47);
  pointLight(b, 0xffd9a0, 22, 11, 0, 3.6, -8.2);
  saltDrift(b, pal.salt, -hw + 0.7, 3.4, 0.55);

  return finishRoom(b);
}

/* -------------------------------------------------------------------------- */
/*  17. CENTRUM NASŁUCHU WOJSKOWEGO BAZY R-47                                 */
/* -------------------------------------------------------------------------- */

function tacticalMapTexture(): THREE.CanvasTexture {
  return canvasTexture(1024, 700, (ctx, w, h) => {
    ctx.fillStyle = '#163a35';
    ctx.fillRect(0, 0, w, h);
    const r = makeRng(47);
    ctx.lineWidth = 1.5;
    for (let k = 0; k < 14; k++) {
      const cx = r() * w;
      const cy = r() * h;
      ctx.strokeStyle = 'rgba(150,215,170,0.3)';
      for (let ring = 1; ring < 6; ring++) {
        ctx.beginPath();
        ctx.ellipse(cx, cy, ring * 22 + r() * 8, ring * 15 + r() * 8, r() * 0.4, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.strokeStyle = 'rgba(190,240,220,0.22)';
    for (let x = 0; x <= w; x += 64) ctx.strokeRect(x, -2, 64, h + 4);
    for (let y = 0; y <= h; y += 64) ctx.strokeRect(-2, y, w + 4, 64);
    ctx.strokeStyle = '#59b7c9';
    ctx.lineWidth = 30;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(470, 0);
    ctx.bezierCurveTo(360, 180, 640, 300, 500, 440);
    ctx.bezierCurveTo(420, 530, 560, 620, 520, 700);
    ctx.stroke();
    ctx.font = '700 22px "Courier New", monospace';
    const mark = (x: number, y: number, t: string, c: string): void => {
      ctx.strokeStyle = ctx.fillStyle = c;
      ctx.lineWidth = 3;
      ctx.strokeRect(x - 9, y - 9, 18, 18);
      ctx.fillText(t, x + 18, y + 7);
    };
    mark(360, 210, 'ST. PRZYPŁAW', '#ffd27a');
    mark(640, 150, 'NOWY BRZEG', '#ffd27a');
    mark(500, 90, 'ZAPORA 47', '#ff7a5a');
    mark(800, 130, 'R-47', '#ff7a5a');
    mark(150, 130, 'SANATORIUM', '#c8e8d0');
    mark(210, 480, 'SOLNIK', '#c8e8d0');
    mark(560, 600, 'KATEDRA ?', '#c8e8d0');
    ctx.strokeStyle = 'rgba(255,120,90,0.75)';
    ctx.setLineDash([12, 9]);
    for (const rad of [90, 190, 300]) {
      ctx.beginPath();
      ctx.arc(800, 130, rad, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.fillStyle = '#e4efe8';
    ctx.fillText('SZTAB · DOLINA PRZYPŁAWIA · ŚCIŚLE TAJNE', 24, h - 20);
  });
}

function teletypeTapeTexture(): THREE.CanvasTexture {
  return canvasTexture(256, 512, (ctx, w, h) => {
    ctx.fillStyle = '#e4dabb';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#2a2318';
    ctx.font = '700 20px "Courier New", monospace';
    const lines = ['ZCZC R47 1947', 'DO SZTABU OKR.', 'SYGNAL Z DNA', '147,0 KHZ STOP', 'GLOSY LICZA', 'IMIONA STOP', 'WIES ZALANA', 'ALE ODPOWIADA', 'NIE ODPISYWAC', 'NNNN', '', '5 3 9 1 7 0 4', '8 8 2 6 0 1 1'];
    for (let i = 0; i < 16; i++) ctx.fillText(lines[i % lines.length], 14, 28 + i * 32);
  });
}

function buildRadarOps(def: InteriorDef): InteriorSceneHandle {
  const b = new Builder(4701);
  const pal = makePalette();
  const rnd = b.rnd;
  const floorMat = dressPainted(new THREE.MeshStandardMaterial({ map: tileTexture(rnd, 8, 8, ['#474b44', '#50544b', '#3f443d'], '#23251f', 4, 3.4, 512, 512), roughness: 0.55 }), 'concrete', 0.8);
  const wallMat = dressPainted(new THREE.MeshStandardMaterial({ map: concreteTexture(rnd, '#76766a', 5, 1.4), roughness: 0.97 }), 'concrete');
  const ceilMat = dressPainted(new THREE.MeshStandardMaterial({ map: concreteTexture(rnd, '#4a4a44', 4, 3.4), roughness: 0.98 }), 'concrete');
  const olive = dress(new THREE.MeshStandardMaterial({ color: 0x4d5940, roughness: 0.6, metalness: 0.2 }), 'metal', 0.6);
  const cabinet = dress(new THREE.MeshStandardMaterial({ color: 0x596263, roughness: 0.45, metalness: 0.45 }), 'metal', 0.7);
  const cable = new THREE.MeshStandardMaterial({ color: 0x17191a, roughness: 0.65 });
  const sh = buildShell(b, def, { floorMat, wallMat, ceilMat, wainscotMat: olive, wainscotH: 1.4, wallT: 0.7, doorW: 2.4, doorH: 2.7, beam: { mat: pal.concreteDark, along: 'x', spacing: 3.8, w: 0.5, h: 0.18 } });
  const { hw, hd, H } = sh;
  buildExit(b, sh, { label: 'ŚLUZA — WYJŚCIE', frameMat: pal.rustDark, intensity: 18, labelBg: '#4a1712', labelFg: '#f4e6c4', labelW: 2.2 });
  b.add(new THREE.HemisphereLight(0xc0d0c4, 0x3c382c, 0.95));
  const glass = partitionGlass(0xb8d6c4, 0.14);

  // ---------------- stół taktyczny
  const tz = -1.0;
  const mapMat = new THREE.MeshBasicMaterial({ map: tacticalMapTexture() });
  mapMat.toneMapped = false;
  box(b, olive, 3.8, 0.74, 2.4, 0, 0.1, tz);
  box(b, pal.ironDark, 3.4, 0.1, 2.0, 0, 0, tz);
  box(b, pal.woodDark, 4.4, 0.1, 3.0, 0, 0.84, tz);
  planeMesh(b, mapMat, 4.1, 2.75, 0, 0.945, tz, { rx: -Math.PI / 2 });
  for (const s of [-1, 1]) {
    box(b, pal.brassDark, 4.44, 0.05, 0.08, 0, 0.94, tz + s * 1.46);
    box(b, pal.brassDark, 0.08, 0.05, 3.0, s * 2.16, 0.94, tz);
  }
  b.colliderAt(0, tz, 4.5, 3.1);
  b.updaters.push((t) => void mapMat.color.setScalar(1.05 + Math.sin(t * 2.1) * 0.06 + Math.sin(t * 17) * 0.015));
  // obrotowy promień z anteny R-47 i znaczniki
  const sweep = new THREE.Group();
  sweep.position.set(1.15, 0.952, tz - 0.86);
  sweep.userData.live = true;
  b.add(sweep);
  box(b, glowMaterial(0x9dffb0, 0.6, true), 0.9, 0.004, 0.018, 0.45, 0, 0, { parent: sweep });
  b.updaters.push((t) => void (sweep.rotation.y = -t * 1.4));
  for (const [x, z, c] of [[-0.6, -0.6, 0xd8a840], [0.5, -0.85, 0xc03428], [-1.2, 0.6, 0x3a6ab0], [0.3, 0.9, 0xc03428], [-0.1, 0.1, 0xd8a840]] as const) {
    const mat = dress(new THREE.MeshStandardMaterial({ color: c, roughness: 0.4 }), 'metal', 0.3, false);
    cyl(b, mat, 0.02, 0.08, 0.16, x, 0.95, tz + z, { seg: 10 });
    sphere(b, mat, 0.04, x, 1.14, tz + z);
  }
  cyl(b, pal.woodLight, 0.012, 0.012, 1.5, -1.1, 0.19, tz + 1.1, { seg: 6, rz: Math.PI / 2, ry: 0.35 });
  addBlinkers(b, Array.from({ length: 16 }, (_, i): [number, number, number] => [-1.65 + i * 0.22, 0.7, tz + 1.22]), 0.025);
  // lampa nad stołem (poza torem kamery z wejścia)
  box(b, olive, 2.4, 0.18, 0.9, 0, 3.85, tz);
  planeMesh(b, glowMaterial(0xd8f4dc, 0.9), 2.2, 0.75, 0, 3.845, tz, { rx: Math.PI / 2 });
  for (const s of [-1, 1]) cyl(b, pal.ironDark, 0.012, 0.012, H - 4.03, s, 4.03, tz, { seg: 5 });
  pointLight(b, 0xc4ecd0, 22, 10, 0, 3.4, tz);
  for (const [x, z, ry] of [[-2.9, -0.2, -Math.PI / 2], [-1.1, -3.2, Math.PI], [1.2, -3.2, Math.PI]] as const) addChair(b, pal, x, z, ry, pal.fabric);

  // ---------------- ściana oscyloskopów (północ)
  const screens: THREE.Matrix4[] = [];
  const kinds: number[] = [];
  const screen = (x: number, y: number, z: number, ry: number, s: number, kind: number): void => {
    screens.push(matrixAt(x, y, z, ry, s, s * 0.82));
    kinds.push(kind, rnd());
  };
  const leds: Array<[number, number, number]> = [];
  for (let i = 0; i < 12; i++) {
    const x = -8.25 + i * 1.5;
    const z = -hd + 0.4;
    box(b, i % 2 ? olive : cabinet, 1.4, 2.9, 0.75, x, 0, z);
    box(b, pal.ironDark, 1.3, 0.06, 0.3, x, 0.88, z + 0.5);
    for (const [y, s, k] of [[2.35, 0.7, [0, 0, 3, 1][i % 4]], [1.5, 0.55, [1, 0, 0, 2][i % 4]]]) {
      box(b, pal.black, s + 0.14, s * 0.82 + 0.14, 0.05, x, y - (s * 0.82 + 0.14) / 2, z + 0.385);
      screen(x, y, z + 0.414, 0, s, k);
    }
    for (let k = 0; k < 4; k++) {
      cyl(b, pal.chrome, 0.045, 0.045, 0.06, x - 0.45 + k * 0.3, 0.55, z + 0.4, { seg: 10, rx: Math.PI / 2 });
      leds.push([x - 0.45 + k * 0.3, 0.86, z + 0.4]);
    }
    for (let k = 0; k < 5; k++) box(b, pal.ironDark, 1.0, 0.025, 0.02, x, 0.14 + k * 0.07, z + 0.385);
  }
  b.collider(-9.0, 9.0, -hd, -hd + 1.08);
  addBlinkers(b, leds);
  paintSign(b, signTexture([{ text: 'CENTRUM NASŁUCHU · R-47' }, { text: 'WRÓG SŁUCHA — WODA TAKŻE', size: 40, color: '#f0a080' }], { w: 1024, h: 180, bg: '#232a1e', color: '#e4dcb4', border: '#8a7a40', font: 'Arial, sans-serif' }), 6.4, 1.12, 0, 3.95, -hd + 0.04);
  addWallClock(b, pal, -5.2, 3.9, -hd + 0.02, 0, 0.45, 1, 47);
  paintSign(b, riverPlanTexture(), 2.7, 1.8, 6.0, 4.0, -hd + 0.06);

  // ---------------- dalekopisy (zachód)
  const tape = teletypeTapeTexture();
  const tapeMat = new THREE.MeshBasicMaterial({ map: tape, side: THREE.DoubleSide, color: 0xbfbfbf });
  b.updaters.push((t) => void (tape.offset.y = Math.floor(t * 4) / 64));
  const ttyLeds: Array<[number, number, number]> = [];
  for (const z of [-5.8, -2.9, 0.0, 2.9]) {
    const x = -hw + 0.65;
    addTable(b, pal, x, z, 0.95, 1.7, 0.74, olive, pal.ironDark);
    box(b, cabinet, 0.66, 0.36, 0.82, x - 0.08, 0.81, z);
    box(b, pal.black, 0.3, 0.07, 0.68, x + 0.3, 0.81, z, { rz: -0.22 });
    for (let r = 0; r < 3; r++) for (let c = 0; c < 9; c++) cyl(b, pal.enamelWhite, 0.018, 0.018, 0.03, x + 0.4 - r * 0.09, 0.855 + r * 0.02, z - 0.28 + c * 0.07, { seg: 7 });
    cyl(b, pal.ironDark, 0.07, 0.07, 0.72, x - 0.2, 1.22 - 0.36, z, { seg: 12, rx: Math.PI / 2 });
    planeMesh(b, tapeMat, 0.5, 0.75, x - 0.19, 1.58, z, { ry: Math.PI / 2 });
    planeMesh(b, tapeMat, 0.26, 0.9, x + 0.6, 0.012, z + 0.3, { rx: -Math.PI / 2, rz: 0.5 });
    ttyLeds.push([x + 0.27, 1.1, z - 0.3], [x + 0.27, 1.1, z - 0.18]);
    addChair(b, pal, x + 1.15, z, Math.PI / 2, pal.fabric);
  }
  addBlinkers(b, ttyLeds, 0.028);
  // druga linia oscyloskopów nad dalekopisami
  for (let i = 0; i < 6; i++) {
    const z = -6.2 + i * 2.1;
    box(b, olive, 0.3, 0.86, 1.0, -hw + 0.15, 2.05, z);
    screen(-hw + 0.31, 2.48, z, Math.PI / 2, 0.66, i % 3 ? 0 : 3);
  }
  paintSign(b, signTexture(['DALEKOPISY — LINIA SPECJALNA'], { w: 768, h: 90, bg: '#232a1e', color: '#e4dcb4', border: '#8a7a40', font: 'Arial, sans-serif' }), 3.8, 0.45, -hw + 0.04, 3.55, -1.4, Math.PI / 2);
  {
    const crt = crtMaterial();
    const g = new THREE.PlaneGeometry(1, 1);
    g.setAttribute('aKind', new THREE.InstancedBufferAttribute(new Float32Array(kinds), 2));
    instanced(b, g, crt, screens);
    b.updaters.push((t) => void (crt.uniforms.uTime.value = t));
  }

  // ---------------- kabina szyfrantów (wschód)
  const bx = 5.6;
  const z0 = -4.4;
  const z1 = 4.6;
  const planks = dressPainted(new THREE.MeshStandardMaterial({ map: woodPlanksTexture(rnd, 'dark', 8, false, 2, 3), roughness: 0.75 }), 'salt', 3);
  floorPatch(b, planks, bx, hw - 0.05, z0, z1, 0.01);
  addPartition(b, { axis: 'z', at: bx, from: z0, to: z1, door: { c: 0.6, w: 2.2, leaf: 1 }, lowMat: olive, frameMat: pal.iron, glassMat: glass });
  addPartition(b, { axis: 'x', at: z0, from: bx, to: hw, lowMat: olive, frameMat: pal.iron, glassMat: glass, h: 2.2 });
  // ściana od strony wejścia stoi między kamerą a graczem — tylko niska przegroda
  addPartition(b, { axis: 'x', at: z1, from: bx, to: hw, lowMat: olive, frameMat: pal.iron, glassMat: glass, h: 1.5 });
  addDoorPlate(b, pal, signTexture(['KABINA SZYFRANTÓW'], { w: 640, h: 100, bg: '#4a1712', color: '#f4e6c4', border: '#8a7a40', font: 'Arial, sans-serif' }), 'z', bx, 0.6, 2.2, 0.34);
  const cipher = (x: number, z: number): void => {
    addTable(b, pal, x, z, 1.7, 0.9, 0.75, pal.woodMid, pal.ironDark);
    box(b, pal.woodDark, 0.6, 0.18, 0.54, x, 0.82, z);
    box(b, pal.ironDark, 0.54, 0.05, 0.3, x, 1.0, z + 0.1, { rx: 0.2 });
    for (let r = 0; r < 3; r++) for (let c = 0; c < 9; c++) cyl(b, pal.enamelWhite, 0.018, 0.018, 0.03, x - 0.22 + c * 0.055 + r * 0.008, 1.045 - r * 0.012 + (2 - r) * 0.008, z + r * 0.075 + 0.02, { seg: 7 });
    for (let k = 0; k < 4; k++) {
      cyl(b, pal.brass, 0.085, 0.085, 0.05, x - 0.18 + k * 0.12, 1.08 - 0.025, z - 0.15, { seg: 16, rz: Math.PI / 2 });
      cyl(b, pal.chrome, 0.092, 0.092, 0.012, x - 0.15 + k * 0.12, 1.08 - 0.006, z - 0.15, { seg: 16, rz: Math.PI / 2 });
    }
    addLampProp(b, pal, olive, x - 0.65, 0.82, z - 0.15);
    addPaper(b, signTexture(['39170 48826 01147', '55029 17630 90471', 'KLUCZ: PRZYPŁAW', '71103 26948 30582'], { w: 384, h: 280, bg: '#ddd2ae', font: '"Courier New", monospace' }), 0.42, 0.3, x + 0.55, 0.823, z + 0.12, -0.15);
    addChair(b, pal, x, z + 0.95, 0, pal.sepia);
  };
  cipher(8.2, -2.6);
  cipher(8.2, 2.4);
  // stalowe szafy z taśmami z 1947 r.
  const rg = reelGeometry();
  const reelShelf = (z: number): void => {
    const x = hw - 0.36;
    box(b, cabinet, 0.06, 2.5, 1.2, hw - 0.04, 0, z);
    for (const s of [-1, 1]) box(b, cabinet, 0.6, 2.5, 0.05, x, 0, z + s * 0.6);
    for (let r = 0; r < 4; r++) {
      box(b, cabinet, 0.6, 0.04, 1.2, x, 0.06 + r * 0.62, z);
      for (let k = 0; k < 2; k++) {
        const g = new THREE.Group();
        g.position.set(x - 0.14 + rnd() * 0.04, 0.36 + r * 0.62, z - 0.28 + k * 0.56);
        g.rotation.y = -Math.PI / 2;
        g.scale.set(0.25, 0.25, 0.4);
        b.add(g);
        meshAt(b, rg.disc, pal.chrome, 0, 0, 0, { parent: g });
        const t = meshAt(b, rg.tape, pal.rustDark, 0, 0, 0, { parent: g });
        const full = 0.45 + rnd() * 0.45;
        t.scale.set(full, full, 1);
      }
    }
    box(b, cabinet, 0.64, 0.06, 1.26, x, 2.5, z);
    box(b, pal.paperOld, 0.02, 0.09, 0.42, x - 0.31, 2.36, z);
    b.colliderAt(x, z, 0.72, 1.28);
  };
  for (const z of [-3.6, -2.3, -1.0, 0.3, 1.6, 2.9]) reelShelf(z);
  paintSign(b, signTexture(['TAŚMY 1947 · NIE ODTWARZAĆ'], { w: 768, h: 90, bg: '#ded3b2', color: '#6e1f16', border: '#6e1f16', font: '"Courier New", monospace' }), 3.0, 0.35, hw - 0.04, 2.95, -0.4, -Math.PI / 2);
  pointLight(b, 0xffbf70, 18, 9, 8.4, 3.0, 0.2);

  // szafa lampowa z czerwoną kontrolką, od strony sali przy ściance kabiny
  {
    box(b, cabinet, 0.55, 0.92, 1.2, bx - 0.4, 0, 3.5);
    for (let k = 0; k < 5; k++) box(b, pal.ironDark, 0.02, 0.035, 0.95, bx - 0.685, 0.18 + k * 0.08, 3.5);
    for (let i = 0; i < 6; i++) {
      const z = 3.03 + i * 0.188;
      cyl(b, pal.glass, 0.05, 0.05, 0.19, bx - 0.45, 0.92, z, { seg: 10 });
      cyl(b, glowMaterial(i === 4 ? 0xffa040 : 0x3a2418), 0.014, 0.014, 0.11, bx - 0.45, 0.94, z, { seg: 6 });
    }
    sphere(b, glowMaterial(0xff3020), 0.045, bx - 0.69, 0.72, 3.5);
    b.colliderAt(bx - 0.4, 3.5, 0.6, 1.25);
    addBlinkers(b, [[bx - 0.69, 0.72, 3.15]], 0.025);
  }

  // ---------------- reszta: magnetofony, skrzynie, prycza dyżurnego
  for (const z of [-7.6, -6.4]) {
    addFilingCabinet(b, pal, hw - 0.4, z, -Math.PI / 2, { bodyMat: olive, h: 2.0 });
  }
  for (const [x, z, s] of [[10.6, 8.6, 1.0], [9.4, 8.9, 0.8], [10.7, 7.4, 0.7]] as const) {
    box(b, olive, s, s * 0.7, s * 0.8, x, 0, z, { ry: (x - 10) * 0.2 });
    box(b, pal.woodDark, s + 0.04, 0.06, s * 0.8 + 0.04, x, s * 0.35, z, { ry: (x - 10) * 0.2 });
    b.colliderAt(x, z, s + 0.1, s);
  }
  addHospitalBed(b, pal, dress(new THREE.MeshStandardMaterial({ color: 0x55603f, roughness: 0.96 }), 'cloth'), hw - 1.3, -5.4 + 11.4, false);
  addTable(b, pal, -10.2, 8.6, 1.8, 0.9, 0.75, pal.woodMid, pal.ironDark);
  addDeskLamp(b, pal, -10.8, 0.82, 8.45, 0.6, 9);
  cyl(b, pal.ceramicGreen, 0.055, 0.05, 0.11, -9.7, 0.82, 8.7, { seg: 12 });
  addPaper(b, signTexture(['DZIENNIK DYŻURÓW', '14 XI 1987', 'nasłuch: ktoś liczy'], { w: 384, h: 260, bg: '#ded4b4', font: '"Courier New", monospace' }), 0.55, 0.37, -10.2, 0.823, 8.6, 0.12);
  addChair(b, pal, -10.2, 7.6, Math.PI, pal.fabric);

  // ---------------- kable
  for (const s of [-1, 1]) {
    box(b, pal.steel, 0.5, 0.05, sh.d - 0.2, s * 4.4, H - 0.34, 0);
    for (let i = 0; i < 5; i++) cyl(b, i === 2 ? pal.rust : cable, 0.03, 0.03, sh.d - 0.2, s * 4.4 - 0.16 + i * 0.08, H - 0.28 - (sh.d - 0.2) / 2, 0, { seg: 6, rx: Math.PI / 2 });
  }
  for (let i = 0; i < 4; i++) {
    const pts = [new THREE.Vector3(-0.6 + i * 0.12, 0.03, tz - 1.5), new THREE.Vector3(-1.6 + i * 0.2, 0.03, -5.2), new THREE.Vector3(-3.4 + i * 0.1, 0.03, -7.2), new THREE.Vector3(-3.6 + i * 0.15, 0.03, -hd + 1.0)];
    meshAt(b, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 32, 0.024, 5), cable, 0, 0, 0);
  }
  for (const [x, z] of [[-6.5, -5.5], [6.0, -6.4], [-6.5, 3.5]]) {
    box(b, pal.enamelWhite, 2.0, 0.08, 0.3, x, H - 0.45, z);
    for (const e of [-0.07, 0.07]) cyl(b, glowMaterial(0xdfeee2), 0.024, 0.024, 1.85, x, H - 0.48 - 0.925, z + e, { seg: 8, rz: Math.PI / 2 });
  }
  pointLight(b, 0xd3e6da, 26, 13, -6.5, H - 1.2, -3.5);
  pointLight(b, 0xd3e6da, 20, 13, 5.5, H - 1.2, -6.4);
  pointLight(b, 0xffd0a0, 14, 11, -6.5, H - 1.2, 5.0);
  saltDrift(b, pal.salt, -hw + 0.6, -hd + 0.6, 0.5);

  return finishRoom(b);
}

/* -------------------------------------------------------------------------- */
/*  18. PODZIEMNE MIASTO „SOLNIK-BIS” I STACJA METRA TECHNICZNEGO M-47        */
/* -------------------------------------------------------------------------- */

const METRO_CYCLE = 28;
const METRO_HALF = 25.6;
const METRO_TRACK_Z = 18.2;

/** Położenie środka składu: wjazd z hamowaniem (11 s), postój (6 s), odjazd z przyspieszeniem (10 s). */
function metroTrainX(t: number): number {
  const p = ((t % METRO_CYCLE) + METRO_CYCLE) % METRO_CYCLE;
  if (p < 11) return -130 * (1 - p / 11) ** 2;
  if (p < 17) return 0;
  if (p < 27) return 1.3 * (p - 17) ** 2;
  return 150;
}

/** Namalowany kafel (kanał 0) przełożony na współrzędne w metrach: `size` = bok kafla w metrach. */
function metricPaint(tex: THREE.Texture, size: number, kind: SurfaceKind, roughness: number, joints = 0): THREE.MeshStandardMaterial {
  tex.repeat.set(1 / size, 1 / size);
  const mat = dressPainted(new THREE.MeshStandardMaterial({ map: tex, roughness }), kind, joints);
  tex.channel = UV_WORLD;
  if (joints > 0 && mat.bumpMap) mat.bumpMap.channel = UV_WORLD;
  return mat;
}

interface ArchOpening {
  c: number;
  w: number;
  spring: number;
  rise: number;
}

/** Ściana w płaszczyźnie XY z eliptycznymi arkadami do posadzki, wyciągnięta w +Z o `depth`. */
function archedWallGeo(x0: number, x1: number, top: number, openings: ArchOpening[], depth: number): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  s.moveTo(x0, 0);
  for (const o of openings) {
    s.lineTo(o.c - o.w / 2, 0);
    for (let i = 0; i <= 14; i++) {
      const a = Math.PI * (1 - i / 14);
      s.lineTo(o.c + (Math.cos(a) * o.w) / 2, o.spring + Math.sin(a) * o.rise);
    }
    s.lineTo(o.c + o.w / 2, 0);
  }
  s.lineTo(x1, 0);
  s.lineTo(x1, top);
  s.lineTo(x0, top);
  s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false });
}

/** Eliptyczna opaska łuku od posadzki, szeroka na `band`, wyciągnięta w +Z o `depth`. */
function archBandGeo(w: number, spring: number, rise: number, band: number, depth: number): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  const half = (a: number, r: number): Array<[number, number]> => Array.from({ length: 15 }, (_, i) => {
    const t = Math.PI * (1 - i / 14);
    return [Math.cos(t) * a, spring + Math.sin(t) * r];
  });
  s.moveTo(-w / 2 - band, 0);
  for (const [x, y] of half(w / 2 + band, rise + band)) s.lineTo(x, y);
  s.lineTo(w / 2 + band, 0);
  s.lineTo(w / 2, 0);
  for (const [x, y] of half(w / 2, rise).reverse()) s.lineTo(x, y);
  s.lineTo(-w / 2, 0);
  s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false });
}

/** Powłoka: profil [z, y] przeciągnięty wzdłuż X (sklepienie stacji, rura tunelu). Materiał dwustronny. */
function sweepXGeo(profile: Array<[number, number]>, x0: number, x1: number, steps: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const row = steps + 1;
  profile.forEach(([z, y], i) => {
    const [za, ya] = profile[Math.max(0, i - 1)];
    const [zb, yb] = profile[Math.min(profile.length - 1, i + 1)];
    const l = Math.hypot(zb - za, yb - ya) || 1;
    for (let k = 0; k <= steps; k++) {
      pos.push(x0 + ((x1 - x0) * k) / steps, y, z);
      nor.push(0, -(zb - za) / l, (yb - ya) / l);
      uv.push(k / steps, i / (profile.length - 1));
      if (i && k) {
        const a = (i - 1) * row + k - 1;
        idx.push(a, a + 1, a + row, a + 1, a + row + 1, a + row);
      }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/** Schemat linii M-47: papierowy plan (hala) albo świecąca tablica dyspozytorska. */
function metroMapTexture(dark: boolean): THREE.CanvasTexture {
  return canvasTexture(2048, 960, (ctx, W, H) => {
    const ink = dark ? '#ffd9a0' : '#2a2118';
    ctx.fillStyle = dark ? '#0b1a1c' : '#e8dfc6';
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = dark ? 'rgba(90,190,180,0.16)' : 'rgba(60,45,25,0.1)';
    ctx.lineWidth = 2;
    for (let x = 0; x < W; x += 64) ctx.strokeRect(x, 0, 64, H);
    for (let y = 0; y < H; y += 64) ctx.strokeRect(0, y, W, 64);
    const line = (color: string, w: number, pts: Array<[number, number]>, dash: number[] = []): void => {
      ctx.setLineDash(dash);
      ctx.lineJoin = ctx.lineCap = 'round';
      ctx.strokeStyle = color;
      ctx.lineWidth = w;
      ctx.beginPath();
      pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.stroke();
      ctx.setLineDash([]);
    };
    // rzeka
    line(dark ? 'rgba(50,140,170,0.45)' : 'rgba(90,140,150,0.45)', 70, [[0, 330], [380, 380], [760, 290], [1200, 340], [1600, 250], [2048, 300]]);
    const red = dark ? '#ff5a3a' : '#b02a1c';
    const blue = dark ? '#59c8ff' : '#2a5a86';
    const green = dark ? '#7dff9a' : '#3f7a48';
    line(blue, 14, [[420, 860], [420, 640], [760, 520], [1024, 520], [1300, 660], [1300, 860]]);
    line(green, 12, [[1024, 520], [1024, 760], [1560, 760], [1780, 600]], [30, 22]);
    line(red, 26, [[120, 660], [340, 520], [1500, 520], [1700, 380], [1930, 380]]);
    const stop = (x: number, y: number, name: string, up = true, big = false): void => {
      ctx.beginPath();
      ctx.arc(x, y, big ? 32 : 19, 0, Math.PI * 2);
      ctx.fillStyle = dark ? '#fff2c8' : '#fbf6e6';
      ctx.fill();
      ctx.lineWidth = big ? 12 : 8;
      ctx.strokeStyle = ink;
      ctx.stroke();
      ctx.fillStyle = ink;
      ctx.textAlign = 'center';
      ctx.font = `700 ${big ? 46 : 31}px Arial, sans-serif`;
      ctx.fillText(name, x, y + (up ? (big ? -54 : -40) : big ? 84 : 62));
    };
    stop(150, 636, 'PRZYPŁAW', false);
    stop(420, 520, 'NOWY BRZEG');
    stop(700, 520, 'ZK SOLNIK', false);
    stop(1024, 520, 'SOLNIK-CENTRALNA', true, true);
    stop(1340, 520, 'WYROBISKA', false);
    stop(1700, 380, 'ZAPORA 47');
    stop(1910, 380, 'RADAR R-47', false);
    stop(420, 850, 'KAPLICZKI');
    stop(1300, 850, 'KATEDRA', true);
    stop(1024, 760, 'SOLNIK-BIS', false, true);
    stop(1760, 612, 'WĘZEŁ HYDRO', false);
    ctx.textAlign = 'left';
    ctx.fillStyle = red;
    ctx.font = '900 84px Arial, sans-serif';
    ctx.fillText('M-47', 60, 118);
    ctx.fillStyle = ink;
    ctx.font = '700 42px Arial, sans-serif';
    ctx.fillText(dark ? 'SCHEMAT RUCHU I POZIOMU SOLANKI' : 'METRO TECHNICZNE — PLAN LINII', 300, 108);
    ctx.font = '28px Arial, sans-serif';
    ctx.fillText(dark ? 'ODCINKI: ● ZAJĘTY  ● WOLNY  ● ZALANY' : 'Linia nie istnieje na mapach miasta. Prosimy nie pytać.', 60, 172);
    if (dark) {
      for (let i = 0; i < 52; i++) {
        ctx.fillStyle = i % 7 === 0 ? '#ff5a3a' : i % 5 === 0 ? '#ffc04a' : '#7dff9a';
        ctx.fillRect(450 + i * 22, 922, 12, 12);
      }
    }
  });
}

/** Okno kamienicy: firanki, szprosy, czasem sylwetka albo paprotka. */
function cityWindowTexture(v: number): THREE.CanvasTexture {
  return canvasTexture(128, 160, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    const tones = [['#ffdf9a', '#d9832f'], ['#f7b75c', '#a3521c'], ['#c9863e', '#5c2f14'], ['#1d211f', '#0e1110']][v % 4];
    g.addColorStop(0, tones[0]);
    g.addColorStop(1, tones[1]);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    if (v % 4 !== 3) {
      ctx.fillStyle = 'rgba(255,245,215,0.34)';
      for (const s of [0, 1]) {
        ctx.beginPath();
        ctx.moveTo(s ? w : 0, 0);
        ctx.lineTo(s ? w * 0.52 : w * 0.48, 0);
        ctx.quadraticCurveTo(s ? w * 0.72 : w * 0.28, h * 0.45, s ? w * 0.84 : w * 0.16, h);
        ctx.lineTo(s ? w : 0, h);
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(30,14,6,0.82)';
      if (v % 4 === 0) {
        ctx.beginPath();
        ctx.arc(74, 82, 14, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillRect(52, 98, 44, 62);
      } else if (v % 4 === 1) {
        for (let i = 0; i < 9; i++) ctx.fillRect(48 + i * 4, 112 - (i % 3) * 9, 3, 34);
        ctx.fillRect(52, 138, 28, 22);
      }
    }
    ctx.strokeStyle = '#2a1c10';
    ctx.lineWidth = 7;
    ctx.strokeRect(2, 2, w - 4, h - 4);
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(w / 2, 0);
    ctx.lineTo(w / 2, h);
    ctx.moveTo(0, h * 0.32);
    ctx.lineTo(w, h * 0.32);
    ctx.stroke();
  });
}

/** Okna wagonu z pasażerami; tło to rozświetlone wnętrze. */
function trainWindowTexture(seed: number): THREE.CanvasTexture {
  return canvasTexture(384, 128, (ctx, w, h) => {
    const r = makeRng(seed);
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#fff3cf');
    g.addColorStop(1, '#d99a4a');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#8a4a28';
    ctx.fillRect(0, h - 22, w, 22);
    for (let i = 0; i < 5; i++) {
      if (r() < 0.25) continue;
      const x = 40 + i * 76 + r() * 16;
      const y = 58 + r() * 14;
      ctx.fillStyle = ['#2c2018', '#3a2a22', '#26303a', '#43281e'][Math.floor(r() * 4)];
      ctx.beginPath();
      ctx.arc(x, y, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(x, y + 48, 27, 34, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = '#191512';
    ctx.lineWidth = 10;
    ctx.strokeRect(0, 0, w, h);
    ctx.lineWidth = 7;
    for (const x of [w / 3, (w * 2) / 3]) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
  });
}

/** Solne zacieki na przezroczystym tle. */
function saltStreakTexture(rnd: Rng): THREE.CanvasTexture {
  return canvasTexture(256, 512, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    for (let i = 0; i < 46; i++) {
      const x = 18 + rnd() * (w - 36);
      const len = h * (0.2 + rnd() * 0.78);
      const g = ctx.createLinearGradient(0, 0, 0, len);
      g.addColorStop(0, `rgba(240,234,218,${0.25 + rnd() * 0.45})`);
      g.addColorStop(1, 'rgba(240,234,218,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x, 0, 2 + rnd() * 13, len);
    }
  });
}

/** Snop światła pod lampą / reflektorem: jasny u góry, gasnący w dół. */
function beamMaterial(color: string, strength: number): THREE.MeshBasicMaterial {
  const tex = canvasTexture(4, 128, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, color);
    g.addColorStop(1, '#000000');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
  tex.wrapT = THREE.ClampToEdgeWrapping;
  const m = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: strength, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
  m.toneMapped = false;
  return m;
}

/** Skład serii 81 / EN-87: trzy wagony scalone do kilku siatek i rozsuwane drzwi (instancje). */
function buildMetroTrain(pal: Palette): { group: THREE.Group; setDoors: (open: number) => void } {
  const b = new Builder(8187);
  const std = (color: number, roughness: number, metalness = 0.25): THREE.MeshStandardMaterial => dress(new THREE.MeshStandardMaterial({ color, roughness, metalness }), 'metal', 0.3, false);
  const navy = std(0x24507c, 0.42, 0.15);
  const cream = std(0xe0d2a4, 0.45, 0.1);
  const roof = std(0x5a5f60, 0.7);
  const stripe = std(0xc47a22, 0.45, 0.1);
  const windows = [11, 23, 37].map((s) => paintMaterial(trainWindowTexture(s), false));
  // wnętrze widoczne w otwartych drzwiach: poręcz, siedzenia, lampa, ktoś stoi
  const cabin = paintMaterial(canvasTexture(136, 210, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#fff0c6');
    g.addColorStop(0.75, '#c98f48');
    g.addColorStop(1, '#4a3320');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#ffe9b4';
    ctx.fillRect(18, 44, 100, 58);
    ctx.fillStyle = '#23303a';
    ctx.fillRect(24, 50, 88, 46);
    ctx.fillStyle = '#7a2c20';
    ctx.fillRect(8, 122, 120, 26);
    ctx.fillRect(8, 152, 120, 16);
    ctx.fillStyle = '#2e2018';
    ctx.beginPath();
    ctx.arc(98, 74, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(98, 130, 21, 46, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(86, 160, 24, 40);
    ctx.fillStyle = '#d8b050';
    ctx.fillRect(48, 0, 6, h);
  }), false);
  const screen = new THREE.MeshStandardMaterial({ color: 0x101a20, roughness: 0.12, metalness: 0.6, emissive: 0x2a1d0c });
  const lampW = glowMaterial(0xfff6da);
  const lampR = glowMaterial(0xff2a18);
  const LEN = 15.6;

  // nadwozie: przekrój wyciągnięty wzdłuż wagonu
  const upper = new THREE.Shape();
  upper.moveTo(-1.35, 0.95);
  upper.lineTo(-1.35, 2.2);
  upper.quadraticCurveTo(-1.3, 2.72, -0.72, 2.84);
  upper.lineTo(0.72, 2.84);
  upper.quadraticCurveTo(1.3, 2.72, 1.35, 2.2);
  upper.lineTo(1.35, 0.95);
  const upperGeo = new THREE.ExtrudeGeometry(upper, { depth: LEN, bevelEnabled: false, curveSegments: 6 });
  // czoło: zaokrąglony rzut z góry
  const noseGeo = (len: number, half: number, h: number): THREE.ExtrudeGeometry => {
    const s = new THREE.Shape();
    s.moveTo(-0.02, -half);
    for (let i = 0; i <= 16; i++) {
      const a = -Math.PI / 2 + (Math.PI * i) / 16;
      s.lineTo(len * Math.max(0, Math.cos(a)) ** 0.62, half * Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** 0.7);
    }
    s.lineTo(-0.02, half);
    s.closePath();
    return new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false });
  };
  const noses: Array<[THREE.BufferGeometry, THREE.Material, number]> = [
    [noseGeo(1.6, 1.35, 1.35), navy, -0.4],
    [noseGeo(1.63, 1.37, 0.12), stripe, 0.95],
    [noseGeo(1.5, 1.32, 1.1), screen, 1.07],
    [noseGeo(1.56, 1.35, 0.3), cream, 2.17],
    [noseGeo(1.35, 1.12, 0.36), roof, 2.47],
  ];

  const doorXs: number[] = [];
  [-16.2, 0, 16.2].forEach((cx, wi) => {
    box(b, navy, LEN, 1.4, 2.7, cx, -0.4, 0);
    meshAt(b, upperGeo, cream, cx - LEN / 2, 0, 0, { ry: Math.PI / 2 });
    box(b, stripe, LEN + 0.01, 0.12, 2.74, cx, 0.95, 0);
    box(b, roof, LEN - 0.4, 0.1, 1.5, cx, 2.82, 0);
    for (const dx of [-4.5, 0, 4.5]) box(b, roof, 1.9, 0.2, 1.1, cx + dx, 2.9, 0);
    for (const s of [-1, 1]) {
      const ry = s > 0 ? 0 : Math.PI;
      [-2.5, 2.5].forEach((dx, i) => planeMesh(b, windows[(wi + i) % 3], 3.3, 0.95, cx + dx, 1.68, s * 1.366, { ry }));
      for (const dx of [-6.72, 6.72]) planeMesh(b, windows[(wi + 1) % 3], 1.6, 0.95, cx + dx, 1.68, s * 1.366, { ry });
      for (const dx of [-5, 0, 5]) {
        planeMesh(b, cabin, 1.36, 2.1, cx + dx, 1.12, s * 1.362, { ry });
        box(b, pal.black, 1.5, 0.08, 0.05, cx + dx, 2.18, s * 1.37);
        if (s > 0) doorXs.push(cx + dx);
      }
    }
    // wózki i koła
    for (const dx of [-5.2, 5.2]) {
      box(b, pal.ironDark, 3.0, 0.34, 2.0, cx + dx, -0.72, 0);
      for (const wx of [-0.95, 0.95]) for (const s of [-0.75, 0.75]) cyl(b, pal.steel, 0.36, 0.36, 0.13, cx + dx + wx, -0.64, s, { seg: 16, rx: Math.PI / 2 });
    }
    box(b, pal.ironDark, 5.4, 0.42, 2.1, cx, -0.8, 0);
    if (wi < 2) box(b, pal.black, 0.7, 2.6, 2.1, cx + 8.1, -0.1, 0);
  });
  const number = signTexture(['81-047'], { w: 256, h: 64, bg: '#1f3f63', color: '#f1e3b8', noise: false, font: 'Arial, sans-serif' });
  for (const s of [-1, 1]) for (const x of [-9.2, 9.2]) paintSign(b, number, 1.1, 0.27, x, 0.55, s * 1.368, s > 0 ? 0 : Math.PI);
  // czoła: przód na +x (białe), tył na -x (czerwone)
  for (const s of [1, -1]) {
    const g = new THREE.Group();
    g.position.x = s * 24;
    g.rotation.y = s > 0 ? 0 : Math.PI;
    b.add(g);
    for (const [geo, mat, y] of noses) meshAt(b, geo, mat, 0, y, 0, { rx: -Math.PI / 2, parent: g });
    for (const z of [-0.84, 0.84]) {
      cyl(b, pal.chrome, 0.23, 0.23, 0.3, 1.3, 0.35, z, { seg: 18, rz: Math.PI / 2, parent: g });
      cyl(b, s > 0 ? lampW : lampR, 0.18, 0.18, 0.31, 1.31, 0.345, z, { seg: 18, rz: Math.PI / 2, parent: g });
    }
    box(b, pal.ironDark, 0.5, 0.24, 0.4, 1.65, -0.35, 0, { parent: g });
    const dest = signTexture([s > 0 ? 'M-47  RADAR' : 'M-47  PRZYPŁAW'], { w: 384, h: 80, bg: '#15110a', color: '#ffb53a', noise: false, font: 'Arial, sans-serif' });
    paintSign(b, dest, 1.5, 0.27, 1.56, 2.32, 0, Math.PI / 2, g);
  }
  // reflektory: aureole i snopy
  const halo = new THREE.MeshBasicMaterial({ map: radialGlowTexture('rgba(255,244,214,0.95)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide });
  halo.toneMapped = false;
  const haloR = halo.clone();
  haloR.color.set(0xff3420);
  const beam = beamMaterial('#ffe9b8', 0.2);
  for (const z of [-0.84, 0.84]) {
    planeMesh(b, halo, 2.3, 2.3, 25.66, 0.5, z, { ry: Math.PI / 2 });
    planeMesh(b, haloR, 1.3, 1.3, -25.66, 0.5, z, { ry: -Math.PI / 2 });
    meshAt(b, new THREE.CylinderGeometry(0.16, 1.5, 11, 18, 1, true), beam, 31, 0.35, z, { rz: Math.PI / 2 });
  }
  mergeStatic(b);

  const leafGeo = new THREE.BoxGeometry(0.69, 2.12, 0.05);
  const glassGeo = new THREE.BoxGeometry(0.4, 0.95, 0.06);
  const spots = doorXs.flatMap((x) => [-1, 1].flatMap((side) => [-1, 1].map((leaf) => ({ x, side, leaf }))));
  const zero = spots.map(() => new THREE.Matrix4());
  const leaves = instanced(b, leafGeo, stripe, zero);
  const panes = instanced(b, glassGeo, glowMaterial(0xffdf9c), zero);
  leaves.frustumCulled = panes.frustumCulled = false;
  const m = new THREE.Matrix4();
  let last = -1;
  const setDoors = (open: number): void => {
    if (open === last) return;
    last = open;
    spots.forEach((s, i) => {
      const x = s.x + s.leaf * (0.35 + open * 0.62);
      leaves.setMatrixAt(i, m.makeTranslation(x, 1.12, s.side * 1.39));
      panes.setMatrixAt(i, m.makeTranslation(x, 1.62, s.side * 1.392));
    });
    leaves.instanceMatrix.needsUpdate = panes.instanceMatrix.needsUpdate = true;
  };
  setDoors(0);
  b.group.userData.live = true;
  return { group: b.group, setDoors };
}

interface Folk {
  x: number;
  z: number;
  ry: number;
  sit?: boolean;
  /** Bez własnej kolizji (za ladą, na ławce). */
  ghost?: boolean;
}

/** Mieszkańcy i pasażerowie: kilka wspólnych brył w instancjach, lekko kołyszących się w `update`. */
function addFolk(b: Builder, folk: Folk[]): void {
  const cloth = dress(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 }), 'cloth');
  const skin = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 });
  const kinds = {
    coat: { geo: new THREE.CylinderGeometry(0.17, 0.27, 0.8, 12), mat: cloth },
    ball: { geo: new THREE.SphereGeometry(0.12, 14, 10), mat: cloth },
    head: { geo: new THREE.SphereGeometry(0.11, 14, 10), mat: skin },
    limb: { geo: new THREE.CylinderGeometry(0.058, 0.064, 0.6, 8), mat: cloth },
    cap: { geo: new THREE.CylinderGeometry(0.125, 0.135, 0.07, 14), mat: cloth },
    bag: { geo: new THREE.BoxGeometry(0.34, 0.26, 0.13), mat: cloth },
  };
  type Kind = keyof typeof kinds;
  const parts: Record<Kind, Array<{ who: number; local: THREE.Matrix4; color: THREE.Color }>> = { coat: [], ball: [], head: [], limb: [], cap: [], bag: [] };
  const coats = [0x4b3b2c, 0x2f3d49, 0x5a2b26, 0x3e4a36, 0x6b5a40, 0x33302c, 0x5b4a63];
  const scarves = [0x9a3a2a, 0xb08d3c, 0xc9bda0, 0x4f6f79];
  folk.forEach((f, who) => {
    const coat = coats[who % coats.length];
    const put = (k: Kind, color: number, x: number, y: number, z: number, o: { sx?: number; sy?: number; sz?: number; rx?: number; rz?: number } = {}): void => {
      parts[k].push({ who, color: new THREE.Color(color), local: matrixAt(x, y, z, 0, o.sx ?? 1, o.sy ?? 1, o.sz ?? 1, o.rx ?? 0, o.rz ?? 0) });
    };
    for (const s of [-1, 1]) {
      if (f.sit) {
        put('limb', 0x26221f, s * 0.1, 0.52, 0.24, { rx: Math.PI / 2, sy: 0.8, sx: 1.2 });
        put('limb', 0x26221f, s * 0.1, 0.26, 0.46, { sy: 0.85 });
        put('limb', coat, s * 0.24, 0.92, 0.12, { rx: -0.75, sy: 0.85 });
      } else {
        put('limb', 0x26221f, s * 0.1, 0.3, 0, { sx: 1.15 });
        put('limb', coat, s * 0.25, 1.06, 0.02, { rz: s * 0.13 });
      }
      put('ball', 0x17130f, s * 0.1, 0.06, f.sit ? 0.52 : 0.06, { sx: 0.6, sy: 0.5, sz: 1.2 });
      put('head', 0xc99f7c, s * (f.sit ? 0.18 : 0.29), f.sit ? 0.72 : 0.75, f.sit ? 0.34 : 0.03, { sx: 0.4, sy: 0.55, sz: 0.45 });
    }
    put('coat', coat, 0, f.sit ? 0.84 : 0.88, 0, { sy: f.sit ? 0.9 : 1 });
    put('ball', coat, 0, 1.29, 0, { sx: 2.05, sy: 0.95, sz: 1.3 });
    put('ball', scarves[who % 4], 0, 1.4, 0.01, { sx: 0.95, sy: 0.5, sz: 0.95 });
    put('head', [0xd3aa86, 0xc4967a, 0xb98c6c][who % 3], 0, 1.56, 0.01, { sy: 1.18 });
    if (who % 3 === 0) put('ball', scarves[(who + 1) % 4], 0, 1.59, -0.025, { sx: 1.03, sy: 1.12, sz: 0.98 });
    else {
      put('cap', who % 3 === 1 ? 0x2a2724 : 0x54493a, 0, 1.67, 0);
      put('cap', who % 3 === 1 ? 0x2a2724 : 0x54493a, 0, 1.64, 0.06, { sx: 1.05, sy: 0.25, sz: 1.2 });
    }
    if (!f.sit && who % 2 === 0) put('bag', [0x5b3a22, 0x3d2b1c, 0x6d6246][who % 3], 0.33, 0.58, 0.04);
    if (!f.ghost) b.colliderAt(f.x, f.z, 0.5, 0.5);
  });
  const meshes = (Object.keys(parts) as Kind[]).filter((k) => parts[k].length).map((k) => {
    const im = instanced(b, kinds[k].geo, kinds[k].mat, parts[k].map((p) => matrixAt(folk[p.who].x, 0, folk[p.who].z).multiply(p.local)), parts[k].map((p) => p.color));
    return { im, list: parts[k] };
  });
  const base = folk.map(() => new THREE.Matrix4());
  const m = new THREE.Matrix4();
  const e = new THREE.Euler();
  const q = new THREE.Quaternion();
  const pos = new THREE.Vector3();
  const one = new THREE.Vector3(1, 1, 1);
  b.updaters.push((t) => {
    folk.forEach((f, i) => {
      const s = i * 1.73;
      const k = f.sit ? 0.4 : 1;
      e.set(Math.sin(t * 0.7 + s) * 0.018 * k, f.ry + Math.sin(t * 0.31 + s * 2) * 0.16 * k, Math.sin(t * 0.9 + s) * 0.022 * k, 'YXZ');
      base[i].compose(pos.set(f.x, 0, f.z), q.setFromEuler(e), one);
    });
    for (const { im, list } of meshes) {
      list.forEach((p, i) => im.setMatrixAt(i, m.multiplyMatrices(base[p.who], p.local)));
      im.instanceMatrix.needsUpdate = true;
    }
  });
}

function buildUndergroundCity(def: InteriorDef): InteriorSceneHandle {
  const b = new Builder(1947);
  const pal = makePalette();
  const rnd = b.rnd;
  const H = def.height;
  const hw = def.width / 2;
  const hd = def.depth / 2;
  const sans = 'Arial, sans-serif';

  // ================= MATERIAŁY =================
  const conc = dress(new THREE.MeshStandardMaterial({ color: 0x8f908c, roughness: 0.97 }), 'concrete');
  const concWarm = dress(new THREE.MeshStandardMaterial({ color: 0xa8a294, roughness: 0.96 }), 'concrete');
  const vaultMat = dress(new THREE.MeshStandardMaterial({ color: 0x9a9d9a, roughness: 0.98, side: THREE.DoubleSide }), 'concrete', 0.35);
  const tunnelMat = dress(new THREE.MeshStandardMaterial({ color: 0x4a4740, roughness: 0.98, side: THREE.DoubleSide }), 'concrete');
  const ballast = dress(new THREE.MeshStandardMaterial({ color: 0x3e3a34, roughness: 1 }), 'stone', 1.6);
  const tileCream = metricPaint(tileTexture(rnd, 8, 8, ['#cfc3a0', '#c8bb96', '#d6caaa', '#bfb28e'], '#6d6350', 1, 1, 512, 512), 1.6, 'plaster', 0.38, 1.2);
  const tileGreen = metricPaint(tileTexture(rnd, 8, 8, ['#3f6a5e', '#477468', '#386055', '#4d7a6c'], '#a9ab98', 1, 1, 512, 512), 1.6, 'plaster', 0.34, 1.2);
  const tileRed = metricPaint(tileTexture(rnd, 8, 8, ['#7a3328', '#84392c', '#6e2c23'], '#a08f78', 1, 1, 512, 512), 1.6, 'plaster', 0.36, 1.2);
  const platformMat = metricPaint(tileTexture(rnd, 4, 4, ['#77736a', '#807b70', '#6d695f', '#867f70'], '#38352e', 1, 1, 512, 512), 3.2, 'stone', 0.5, 0.8);
  const hallMat = metricPaint(tileTexture(rnd, 4, 4, ['#8d8470', '#5b4a3a', '#968c76', '#52443a'], '#2d271f', 1, 1, 512, 512), 2.4, 'stone', 0.42, 0.8);
  const cityMat = metricPaint(stoneFloorTexture(rnd, ['#6f675a', '#7b7263', '#635c50', '#857b69', '#8d8676'], 8, 10, 1, 1), 4, 'stone', 0.82, 2);
  const steelGreen = dress(new THREE.MeshStandardMaterial({ color: 0x3f5a50, roughness: 0.5, metalness: 0.4 }), 'metal', 0.6);
  const greyBox = dress(new THREE.MeshStandardMaterial({ color: 0x7f8272, roughness: 0.5, metalness: 0.3 }), 'metal', 0.5);
  const pipe = dress(new THREE.MeshStandardMaterial({ color: 0x7c4a2c, roughness: 0.55, metalness: 0.45 }), 'metal');
  const duct = dress(new THREE.MeshStandardMaterial({ color: 0x70767a, roughness: 0.5, metalness: 0.55 }), 'metal');
  const yellowPaint = new THREE.MeshStandardMaterial({ color: 0xd0a020, roughness: 0.6 });
  const hazardTex = hazardTexture(1, 1);
  hazardTex.repeat.set(1 / 0.7, 1 / 0.7);
  hazardTex.channel = UV_WORLD;
  const hazard = dressPainted(new THREE.MeshStandardMaterial({ map: hazardTex, roughness: 0.6 }), 'metal');
  const glass = partitionGlass(0xcfe2d8, 0.16);
  const lampWarm = glowMaterial(0xffe2ac);
  const lampSodium = glowMaterial(0xffa63c);
  const lampFlicker = glowMaterial(0xffa63c);
  const lampCold = glowMaterial(0xdff2ea);
  const cone = beamMaterial('#ff9a38', 0.1);
  const poolMat = new THREE.MeshBasicMaterial({ map: radialGlowTexture('rgba(255,176,84,0.5)'), transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  poolMat.toneMapped = false;
  const streaks = new THREE.MeshStandardMaterial({ map: saltStreakTexture(rnd), transparent: true, depthWrite: false, roughness: 0.9 });

  const sign = (lines: Array<string | SignLine>, w: number, h: number, x: number, y: number, z: number, ry: number, o: SignOpts = {}, dim = 1): void => {
    const tw = 1024;
    const tex = signTexture(lines, { w: tw, h: Math.round((tw * h) / w), bg: '#16211f', color: '#ffd98a', border: '#c79a3c', borderWidth: 10, font: sans, noise: false, ...o });
    paintSign(b, tex, w, h, x, y, z, ry).material = Object.assign(paintMaterial(tex, false), { color: new THREE.Color(dim, dim, dim) });
  };
  /** Podwieszony, dwustronny kaseton; czytelny z +Z i -Z. */
  const hangSign = (lines: Array<string | SignLine>, back: Array<string | SignLine>, w: number, h: number, x: number, y: number, z: number, top: number, o: SignOpts = {}): void => {
    box(b, pal.ironDark, w + 0.14, h + 0.14, 0.16, x, y - h / 2 - 0.07, z);
    sign(lines, w, h, x, y, z + 0.09, 0, o);
    sign(back, w, h, x, y, z - 0.09, Math.PI, o);
    for (const s of [-1, 1]) cyl(b, pal.ironDark, 0.02, 0.02, top - y - h / 2, x + s * w * 0.42, y + h / 2, z, { seg: 6 });
  };
  const rail = (x0: number, x1: number, z0: number, z1: number, y: number, h: number, mat: THREE.Material, parent?: THREE.Object3D): void => {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const ry = -Math.atan2(z1 - z0, x1 - x0);
    const n = Math.max(1, Math.round(len / 1.6));
    for (let i = 0; i <= n; i++) box(b, pal.ironDark, 0.06, h, 0.06, x0 + ((x1 - x0) * i) / n, y, z0 + ((z1 - z0) * i) / n, { parent });
    for (const f of [0.38, 0.68]) box(b, pal.steel, len, 0.035, 0.035, (x0 + x1) / 2, y + h * f, (z0 + z1) / 2, { ry, parent });
    box(b, mat, len, 0.07, 0.09, (x0 + x1) / 2, y + h, (z0 + z1) / 2, { ry, parent });
  };
  const runX = (mat: THREE.Material, r: number, x0: number, x1: number, y: number, z: number, seg = 16): void => {
    cyl(b, mat, r, r, x1 - x0, (x0 + x1) / 2, y - (x1 - x0) / 2, z, { seg, rz: Math.PI / 2 });
  };
  const runZ = (mat: THREE.Material, r: number, z0: number, z1: number, x: number, y: number, seg = 16): void => {
    cyl(b, mat, r, r, z1 - z0, x, y - (z1 - z0) / 2, (z0 + z1) / 2, { seg, rx: Math.PI / 2 });
  };

  b.add(new THREE.HemisphereLight(0xe6d2b0, 0x4a3a2a, 0.95));

  // strefy (z rosnące ku wyjściu)
  const Z_CITY = -4; // arkada peron północny / miasto
  const PIT0 = 10;
  const PIT1 = 20;
  const Z_HALL = 33; // ściana stacja / hala biletowa
  const HALL_X = 24;
  const PIT_Y = -1.15;
  const CROSS = [-38, 38];
  const CW = 4; // połowa szerokości przejścia

  // ================= SKORUPA =================
  const lab = INTERIOR_LABYRINTHS.podziemne_miasto;
  const nPortHalf = (lab?.portalWidth ?? 0) / 2;
  const nPortH = 5.0;
  floorPatch(b, cityMat, -hw, hw, -hd, Z_CITY, 0);
  floorPatch(b, platformMat, -hw, hw, Z_CITY, PIT0, 0);
  floorPatch(b, platformMat, -hw, hw, PIT1, Z_HALL + 1, 0);
  floorPatch(b, hallMat, -HALL_X, HALL_X, Z_HALL + 1, hd + 1, 0);
  planeMesh(b, vaultMat, def.width + 2, hd + Z_CITY + 1, 0, H, (-hd + Z_CITY) / 2, { rx: Math.PI / 2 });
  if (nPortHalf > 0) {
    const leftW = hw + 1 - nPortHalf;
    box(b, conc, leftW, H, 1, (-hw - 1 - nPortHalf) / 2, 0, -hd - 0.5);
    box(b, conc, leftW, H, 1, (hw + 1 + nPortHalf) / 2, 0, -hd - 0.5);
    box(b, conc, nPortHalf * 2, H - nPortH, 1, 0, nPortH, -hd - 0.5);
    b.collider(-hw - 1, -nPortHalf, -hd - 1, -hd);
    b.collider(nPortHalf, hw + 1, -hd - 1, -hd);
  } else {
    box(b, conc, def.width + 2, H, 1, 0, 0, -hd - 0.5);
    b.collider(-hw - 1, hw + 1, -hd - 1, -hd);
  }
  // ściany czołowe z portalami tuneli
  const portal: ArchOpening = { c: 15.15, w: 9.5, spring: 3.0, rise: 2.7 };
  const endWall = archedWallGeo(-hd - 1, hd + 1, H, [portal], 1);
  for (const s of [-1, 1]) {
    meshAt(b, endWall, conc, s < 0 ? -hw : hw + 1, 0, 0, { ry: -Math.PI / 2 });
    b.collider(Math.min(s * hw, s * (hw + 1)), Math.max(s * hw, s * (hw + 1)), -hd - 1, hd + 1);
  }
  // arkada między stacją a miastem: filary na x = ±4, ±12, … ±52
  const arcade: ArchOpening[] = [];
  for (let c = -56; c <= 56; c += 8) arcade.push({ c, w: 6.4, spring: 3.3, rise: 2.1 });
  meshAt(b, archedWallGeo(-hw, hw, H, arcade, 1.2), concWarm, 0, 0, Z_CITY - 0.6);
  for (let x = -60; x <= 60; x += 8) {
    b.collider(x - 0.8, x + 0.8, Z_CITY - 0.6, Z_CITY + 0.6);
    box(b, tileGreen, 1.72, 1.5, 1.34, x, 0, Z_CITY);
    box(b, pal.brassDark, 1.76, 0.07, 1.38, x, 1.5, Z_CITY);
  }
  // ściana stacja / hala
  const hallDoors: ArchOpening[] = [{ c: -16, w: 5.5, spring: 2.8, rise: 1.5 }, { c: 0, w: 12, spring: 3.1, rise: 2.3 }, { c: 16, w: 5.5, spring: 2.8, rise: 1.5 }];
  meshAt(b, archedWallGeo(-hw, hw, H, hallDoors, 1), concWarm, 0, 0, Z_HALL);
  for (const [x0, x1] of [[-hw, -18.75], [-13.25, -6], [6, 13.25], [18.75, hw]]) {
    b.collider(x0, x1, Z_HALL, Z_HALL + 1);
    box(b, tileCream, x1 - x0, 2.9, 0.06, (x0 + x1) / 2, 0, Z_HALL - 0.03);
    box(b, tileRed, x1 - x0, 0.42, 0.08, (x0 + x1) / 2, 0, Z_HALL - 0.04);
    box(b, tileRed, x1 - x0, 0.3, 0.08, (x0 + x1) / 2, 2.9, Z_HALL - 0.04);
  }

  // ================= HALA BILETOWA =================
  const HH = 7.4;
  for (const s of [-1, 1]) {
    box(b, concWarm, 1, HH, hd - Z_HALL, s * (HALL_X + 0.5), 0, (Z_HALL + 1 + hd + 1) / 2);
    box(b, tileCream, 0.06, 2.6, hd - Z_HALL - 1, s * (HALL_X - 0.03), 0, (Z_HALL + 1 + hd) / 2);
    box(b, tileGreen, 0.09, 0.34, hd - Z_HALL - 1, s * (HALL_X - 0.04), 2.6, (Z_HALL + 1 + hd) / 2);
    b.collider(Math.min(s * HALL_X, s * hw), Math.max(s * HALL_X, s * hw), Z_HALL + 1, hd + 1);
  }
  planeMesh(b, vaultMat, HALL_X * 2 + 1, hd - Z_HALL + 1, 0, HH, (Z_HALL + hd) / 2 + 0.5, { rx: Math.PI / 2 });
  for (let x = -20; x <= 20; x += 8) box(b, conc, 0.5, 0.6, hd - Z_HALL, x, HH - 0.6, (Z_HALL + hd) / 2 + 0.5);
  for (const z of [38, 43, 48]) box(b, conc, HALL_X * 2, 0.45, 0.4, 0, HH - 0.45, z);
  // kolumny w płytkach
  for (const x of [-10, 10, -20, 20]) for (const z of [38, 50]) {
    if (z === 50 && x === 20) continue;
    box(b, tileCream, 1.1, 5.2, 1.1, x, 0.4, z);
    box(b, tileRed, 1.24, 0.4, 1.24, x, 0, z);
    box(b, pal.brassDark, 1.16, 0.08, 1.16, x, 2.6, z);
    cyl(b, conc, 1.35, 0.72, HH - 5.6, x, 5.6, z, { seg: 4, ry: Math.PI / 4 });
    b.colliderAt(x, z, 1.24, 1.24);
  }
  // klatka schodowa ku powierzchni: stopnie zaczynają się tuż za strefą wyjścia (0, 51)
  const SW = 7;
  const S0 = 52.6;
  const steps = 40;
  for (let i = 0; i < steps; i++) {
    box(b, i % 2 ? conc : concWarm, SW * 2, 0.17, 0.4, 0, i * 0.17, S0 + 0.2 + i * 0.36);
    box(b, pal.brassDark, SW * 2, 0.025, 0.05, 0, i * 0.17 + 0.16, S0 + 0.02 + i * 0.36);
  }
  const sEnd = S0 + steps * 0.36;
  const sTop = steps * 0.17;
  box(b, conc, SW * 2, 0.3, Math.hypot(sEnd - S0, sTop), 0, sTop / 2 - 0.45, (S0 + sEnd) / 2 + 0.1, { rx: -Math.atan2(sTop, sEnd - S0) });
  for (const s of [-1, 1]) {
    box(b, tileCream, 0.5, 13, sEnd - S0 + 3, s * (SW + 0.25), 0, (S0 + sEnd) / 2 + 1.5);
    box(b, concWarm, HALL_X - SW, HH, 1, (s * (HALL_X + SW)) / 2, 0, hd + 0.5);
    b.collider(Math.min(s * SW, s * (HALL_X + 1)), Math.max(s * SW, s * (HALL_X + 1)), hd - 0.02, hd + 1);
    b.collider(Math.min(s * SW, s * (SW + 0.5)), Math.max(s * SW, s * (SW + 0.5)), S0, hd + 1);
  }
  b.collider(-SW, SW, S0 + 0.25, hd + 1);
  box(b, concWarm, SW * 2, HH - 5.4 + 0.4, 0.6, 0, 5.4, hd + 0.3);
  box(b, vaultMat, SW * 2, 0.3, 14, 0, 9.0, hd + 6.6, { rx: -Math.atan2(sTop, sEnd - S0) });
  // chłodne światło dnia u szczytu schodów
  planeMesh(b, glowMaterial(0xcfe0e6), SW * 2, 6.4, 0, sTop + 3.2, sEnd + 0.5, { ry: Math.PI });
  for (let x = -SW; x <= SW; x += 2) box(b, pal.ironDark, 0.1, 6.4, 0.1, x, sTop, sEnd + 0.4);
  for (const x of [-SW + 0.25, -2.3, 2.3, SW - 0.25]) {
    const len = Math.hypot(sEnd - S0, sTop);
    box(b, pal.brass, 0.08, 0.08, len, x, sTop / 2 + 0.95, (S0 + sEnd) / 2, { rx: -Math.atan2(sTop, sEnd - S0) });
    for (let i = 0; i < steps; i += 5) box(b, pal.brassDark, 0.05, 0.95, 0.05, x, i * 0.17 + 0.15, S0 + 0.2 + i * 0.36);
    cyl(b, pal.brassDark, 0.07, 0.1, 1.5, x, 0, S0 + 0.1, { seg: 10 });
    sphere(b, lampWarm, 0.17, x, 1.65, S0 + 0.1);
  }
  sign([{ text: '▲  WYJŚCIE NA POWIERZCHNIĘ  ▲' }], 8.4, 0.85, 0, 6.1, hd - 0.04, Math.PI, { bg: '#1f4a33', color: '#f4ecd0', border: '#f4ecd0' });

  // bramki biletowe: środek (|x| < 1.6) otwarty
  const GZ = 42.5;
  for (const s of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      const x = s * (1.8 + i * 1.35);
      box(b, conc, 0.4, 0.92, 1.7, x, 0, GZ);
      box(b, pal.brass, 0.46, 0.09, 1.78, x, 0.92, GZ);
      box(b, pal.brassDark, 0.3, 0.26, 0.3, x, 1.0, GZ + 0.6, { rx: 0.3 });
      box(b, i === 0 ? glowMaterial(0x7dff9a) : glowMaterial(0xff5038), 0.16, 0.1, 0.03, x, 1.12, GZ + 0.79);
      if (i > 0) for (const a of [0, 1, 2]) {
        cyl(b, pal.chrome, 0.022, 0.022, 0.95, x - s * 0.67, 0.35, GZ + (a - 1) * 0.12, { seg: 8, rz: Math.PI / 2, rx: (a * Math.PI) / 3 });
      }
    }
    b.collider(Math.min(s * 1.6, s * 8.8), Math.max(s * 1.6, s * 8.8), GZ - 0.87, GZ + 0.87);
    // ściana działowa do ścian hali
    box(b, tileGreen, HALL_X - 8.8, 1.0, 0.3, (s * (HALL_X + 8.8)) / 2, 0, GZ);
    box(b, pal.brassDark, HALL_X - 8.8, 0.08, 0.38, (s * (HALL_X + 8.8)) / 2, 1.0, GZ);
    b.collider(Math.min(s * 8.8, s * HALL_X), Math.max(s * 8.8, s * HALL_X), GZ - 0.2, GZ + 0.2);
  }
  hangSign(['DO POCIĄGÓW  ▲  M-47'], ['▲  WYJŚCIE DO MIASTA'], 6.2, 0.75, 0, 4.3, 39.5, HH - 0.05);
  // mapa linii na stelażu przy bramkach (czytelna od strony wejścia)
  const mapTex = metroMapTexture(false);
  box(b, pal.brassDark, 6.7, 3.3, 0.16, -14.6, 1.06, GZ);
  paintSign(b, mapTex, 6.4, 3.0, -14.6, 2.7, GZ + 0.1);
  paintSign(b, mapTex, 6.4, 3.0, -14.6, 2.7, GZ - 0.1, Math.PI);
  box(b, lampWarm, 6.0, 0.06, 0.12, -14.6, 4.42, GZ + 0.28);
  box(b, lampWarm, 6.0, 0.06, 0.12, -14.6, 4.42, GZ - 0.28);
  sign([{ text: 'REGULAMIN METRA', color: '#8a2a1c' }, '1. Nie wsiadać do ostatniego wagonu.', '2. Nie odpowiadać na głos z tunelu.', '3. Sól wnosić wyłącznie w workach.', '4. Zagubionych nie szukamy.'], 3.0, 2.0, 14.6, 2.15, GZ + 0.17, 0, { bg: '#e2d8ba', color: '#2a2118', border: '#6d5a34' }, 0.8);
  box(b, pal.brassDark, 3.2, 2.2, 0.12, 14.6, 1.05, GZ + 0.09);
  // kasa biletowa
  {
    const kx = 19;
    const kz = 48;
    box(b, tileGreen, 5, 1.05, 4.4, kx, 0, kz);
    box(b, pal.woodDark, 5.1, 0.08, 4.5, kx, 1.05, kz);
    for (const x of [-2.4, 0, 2.4]) for (const z of [-2.1, 2.1]) box(b, pal.brassDark, 0.12, 1.75, 0.12, kx + x, 1.1, kz + z);
    box(b, glass, 0.04, 1.7, 4.2, kx - 2.45, 1.13, kz);
    for (const z of [-2.15, 2.15]) box(b, glass, 4.8, 1.7, 0.04, kx, 1.13, kz + z);
    box(b, tileCream, 0.1, 1.72, 4.3, kx + 2.4, 1.1, kz);
    box(b, pal.woodDark, 5.5, 0.24, 4.9, kx, 2.82, kz);
    box(b, lampWarm, 3.4, 0.05, 1.2, kx, 2.77, kz);
    box(b, pal.brass, 0.5, 0.05, 1.0, kx - 2.55, 1.13, kz);
    for (let i = 0; i < 5; i++) box(b, i % 2 ? pal.paperOld : pal.velvetRed, 0.22, 0.08 + (i % 3) * 0.05, 0.16, kx - 1.9, 1.13, kz - 1.5 + i * 0.32);
    addLampProp(b, pal, pal.ceramicGreen, kx - 1.8, 1.13, kz + 1.4);
    sign(['KASA BILETOWA'], 3.6, 0.55, kx - 2.78, 3.35, kz, -Math.PI / 2, { bg: '#5a1f18' });
    sign(['BILET W JEDNĄ STRONĘ — 15 ZŁ', 'BILET POWROTNY — WYCOFANO'], 2.6, 0.5, kx - 2.5, 2.52, kz, -Math.PI / 2, { bg: '#e2d8ba', color: '#2a2118', border: '#6d5a34' }, 0.85);
    b.collider(kx - 2.6, kx + 2.6, kz - 2.3, kz + 2.3);
  }
  addBench(b, pal.woodMid, -22.9, 47, 3.2, Math.PI / 2);
  addBench(b, pal.woodMid, -22.9, 38.4, 3.2, Math.PI / 2);
  addBench(b, pal.woodMid, 22.9, 38.4, 3.2, -Math.PI / 2);
  addWallClock(b, pal, 0, 6.2, Z_HALL + 1.03, 0, 0.55, 3, 47);
  // lampy sufitowe hali
  for (const x of [-16, -8, 0, 8, 16]) for (const z of [40.5, 45.5]) {
    cyl(b, pal.brassDark, 0.03, 0.03, 0.9, x, HH - 0.9, z, { seg: 6 });
    cyl(b, pal.brassDark, 0.2, 0.62, 0.22, x, HH - 1.1, z, { seg: 20 });
    sphere(b, lampWarm, 0.5, x, HH - 1.14, z, 1, 0.5, 1);
    planeMesh(b, poolMat, 6, 6, x, 0.014, z, { rx: -Math.PI / 2 });
  }

  // ================= STACJA =================
  const vz = (Z_CITY + Z_HALL) / 2;
  const va = (Z_HALL - Z_CITY) / 2;
  const arc = (a: number, y0: number, rise: number, n: number): Array<[number, number]> =>
    Array.from({ length: n + 1 }, (_, i) => {
      const t = Math.PI * (1 - i / n);
      return [vz + Math.cos(t) * a, y0 + Math.sin(t) * rise];
    });
  meshAt(b, sweepXGeo(arc(va, 5.7, 6.1, 36), -hw, hw, 30), vaultMat, 0, 0, 0);
  // żebra łukowe od posadzki po klucz + ściągi podłużne (kasetony)
  {
    const s = new THREE.Shape();
    const out = arc(va - 0.02, 5.7, 6.05, 32);
    const inn = arc(va - 1.0, 5.4, 5.55, 32).reverse();
    s.moveTo(out[0][0], 0);
    for (const [z, y] of out) s.lineTo(z, y);
    s.lineTo(out[out.length - 1][0], 0);
    s.lineTo(inn[0][0], 0);
    for (const [z, y] of inn) s.lineTo(z, y);
    s.lineTo(inn[inn.length - 1][0], 0);
    s.closePath();
    const rib = new THREE.ExtrudeGeometry(s, { depth: 0.9, bevelEnabled: false });
    for (let x = -52; x <= 52; x += 8) {
      meshAt(b, rib, concWarm, x + 0.45, 0, 0, { ry: -Math.PI / 2 });
      for (const z of [Z_CITY + 0.5, Z_HALL - 0.5]) {
        box(b, tileRed, 1.0, 1.5, 1.04, x, 0, z);
        box(b, pal.brassDark, 1.06, 0.07, 1.08, x, 1.5, z);
      }
      b.colliderAt(x, Z_HALL - 0.52, 1.02, 1.06);
      b.colliderAt(x, Z_CITY + 0.5, 1.02, 1.06);
      // kinkiety na żebrach
      for (const [z, d] of [[Z_CITY + 1.1, 1], [Z_HALL - 1.1, -1]]) {
        cyl(b, pal.brassDark, 0.05, 0.12, 0.2, x, 2.75, z, { seg: 10 });
        sphere(b, lampWarm, 0.2, x, 3.1, z + d * 0.04);
      }
    }
    for (const k of [4, 7, 10, 13, 16, 19, 22, 25, 28]) {
      const [z, y] = arc(va - 0.25, 5.7, 5.85, 32)[k];
      box(b, conc, def.width, 0.35, 0.35, 0, y - 0.17, z, { rx: Math.atan2(z - vz, y - 2) });
    }
  }
  // liniowe oświetlenie nad krawędziami peronów
  for (const z of [6, 24]) {
    box(b, pal.ironDark, 112, 0.14, 0.5, 0, 6.1, z);
    for (let x = -52; x <= 52; x += 8) {
      box(b, lampCold, 5.2, 0.06, 0.3, x + 4, 6.05, z);
      cyl(b, pal.ironDark, 0.025, 0.025, 4.4, x, 6.2, z, { seg: 6 });
    }
  }
  // nazwa stacji
  for (const x of [-36, 36, -9.6, 9.6]) sign(['SOLNIK-CENTRALNA'], Math.abs(x) < 20 ? 5.6 : 10, Math.abs(x) < 20 ? 0.62 : 1.1, x, 3.95, Z_HALL - 0.05, Math.PI, { bg: '#173a5a', color: '#f4ecd0', border: '#f4ecd0' });
  for (const x of [-24, 0, 24]) sign(['SOLNIK-CENTRALNA'], 6.6, 0.8, x, 6.15, Z_CITY + 0.64, 0, { bg: '#173a5a', color: '#f4ecd0', border: '#f4ecd0' });
  sign([{ text: 'MIASTO PODZIEMNE' }, { text: '„SOLNIK-BIS”', size: 190 }, { text: 'ZAŁOŻONE 1947 — NIEZAZNACZONE', size: 54 }], 11, 4.2, 0, 8.4, Z_CITY - 0.65, Math.PI, { bg: '#3a1712' }, 0.85);
  // plakaty na ścianie peronu
  ([['KAPIEL SOLANKOWA', 'zdrowie w każdej kropli', '#1d3f49', '#c9a35a', 'sea'], ['LATARNIA CZEKA', 'wracaj przed przypływem', '#3a2618', '#e0a040', 'light'], ['SÓL TO PAMIĘĆ', 'oddaj swoją', '#5a2018', '#e6d8b0', 'salt']] as const).forEach(([t, s, c1, c2, m], i) => {
    const tex = posterTexture(t, s, c1, c2, m, 40 + i);
    for (const x of [-48 + i * 8, 24 + i * 8]) {
      box(b, pal.brassDark, 1.76, 2.4, 0.06, x, 0.6, Z_HALL - 0.1);
      paintSign(b, tex, 1.6, 2.24, x, 1.8, Z_HALL - 0.14, Math.PI);
    }
  });
  for (const x of [-48, -32, -24, 24, 32, 48]) addBench(b, pal.woodMid, x, Z_HALL - 1.0, 3.6, Math.PI);
  for (const x of [-28, -12, 12, 28]) addBench(b, pal.woodMid, x, Z_CITY + 1.6, 3.4, 0);
  hangSign(['◄  DO MIASTA PODZIEMNEGO SOLNIK-BIS  ►'], ['▲  HALA BILETOWA — WYJŚCIE'], 8.6, 0.8, 0, 4.4, 28, 10.8, { bg: '#1f4a33', color: '#f4ecd0', border: '#f4ecd0' });
  for (const s of [-1, 1]) {
    hangSign(s < 0 ? ['◄  PRZEJŚCIE NA PERON PÓŁNOCNY'] : ['PRZEJŚCIE NA PERON PÓŁNOCNY  ►'], ['HALA BILETOWA'], 6.4, 0.7, s * 20, 4.3, 26, 11, { bg: '#1f4a33', color: '#f4ecd0', border: '#f4ecd0' });
    hangSign([{ text: 'DO MIASTA PODZIEMNEGO SOLNIK-BIS' }, { text: '▲  PRZEJŚCIE PRZEZ TOROWISKO  ▲' }], [{ text: 'PRZEJŚCIE NA PERON POŁUDNIOWY' }, { text: '▲  HALA BILETOWA — WYJŚCIE  ▲' }], 7.4, 1.3, s * 38, 4.3, 21.4, 11, { bg: '#1f4a33', color: '#f4ecd0', border: '#f4ecd0' });
    hangSign(['MIASTO PODZIEMNE  ▲  RYNEK'], ['PERONY  M-47  ▲'], 6.0, 0.8, s * 40, 5.0, Z_CITY + 2.2, 9, { bg: '#5a1f18' });
  }
  // kiosk RUCH
  {
    const kx = -27;
    const kz = 26.4;
    box(b, steelGreen, 3.6, 1.0, 2.2, kx, 0, kz);
    box(b, pal.enamelWhite, 3.4, 1.3, 1.9, kx, 1.0, kz);
    box(b, steelGreen, 4.2, 0.18, 2.9, kx, 2.35, kz);
    paintSign(b, cityWindowTexture(0), 2.6, 1.05, kx, 1.6, kz + 0.97);
    paintSign(b, cityWindowTexture(1), 2.6, 1.05, kx, 1.6, kz - 0.97, Math.PI);
    sign(['RUCH'], 2.2, 0.55, kx, 2.85, kz + 0.5, 0, { bg: '#b02a1c', color: '#fff3d0' });
    sign(['RUCH'], 2.2, 0.55, kx, 2.85, kz + 0.46, Math.PI, { bg: '#b02a1c', color: '#fff3d0' });
    for (let i = 0; i < 6; i++) box(b, i % 2 ? pal.paper : pal.paperOld, 0.4, 0.05 + i * 0.012, 0.3, kx - 1.3 + i * 0.5, 1.0, kz + 1.08);
    b.colliderAt(kx, kz, 3.7, 2.5);
  }
  // bagaże i skrzynie pocztowe
  for (const [x, z, s] of [[27, 27, 1], [28.1, 26.7, 0.8], [27.3, 25.8, 0.7], [-46, 26, 0.9], [-45, 26.6, 0.7], [22, 2.4, 0.9], [23, 2.2, 0.7]]) {
    box(b, pal.wood, s, s * 0.7, s * 0.8, x, 0, z);
    box(b, pal.ironDark, s + 0.03, 0.05, s * 0.8 + 0.03, x, s * 0.45, z);
    b.colliderAt(x, z, s + 0.05, s * 0.8 + 0.05);
  }

  // ---------------- torowisko
  const TX = 108;
  floorPatch(b, ballast, -TX, TX, PIT0, PIT1, PIT_Y);
  for (const [z, d] of [[PIT0, 1], [PIT1, -1]]) {
    box(b, conc, def.width, -PIT_Y, 0.4, 0, PIT_Y, z - d * 0.21);
    box(b, yellowPaint, def.width, 0.02, 0.45, 0, 0.001, z - d * 0.62);
    box(b, pal.stoneDark, def.width, 0.12, 0.4, 0, -0.112, z - d * 0.16);
    for (let i = 0; i < 4; i++) runX(i === 2 ? pal.rust : pal.black, 0.035, -hw, hw, -0.3 - i * 0.12, z + d * 0.06, 6);
  }
  instanced(b, new THREE.BoxGeometry(0.26, 0.14, 2.5), pal.woodDark, Array.from({ length: 2 * 240 }, (_, i) => matrixAt(-TX + 0.45 + (i >> 1) * 0.9, PIT_Y + 0.05, i % 2 ? 12.1 : METRO_TRACK_Z)));
  for (const tz of [12.1, METRO_TRACK_Z]) {
    for (const s of [-0.75, 0.75]) {
      box(b, pal.rustDark, TX * 2, 0.1, 0.14, 0, PIT_Y + 0.1, tz + s);
      box(b, pal.chrome, TX * 2, 0.04, 0.07, 0, PIT_Y + 0.2, tz + s);
    }
    const third = tz < 15 ? tz + 1.45 : tz - 1.45;
    box(b, pal.steel, TX * 2, 0.1, 0.1, 0, PIT_Y + 0.28, third);
    box(b, yellowPaint, TX * 2, 0.04, 0.22, 0, PIT_Y + 0.42, third);
  }
  // rury tuneli z pierścieniami, kablami i lampkami
  const tube: Array<[number, number]> = [[portal.c - portal.w / 2, PIT_Y]];
  for (let i = 0; i <= 14; i++) {
    const a = Math.PI * (1 - i / 14);
    tube.push([portal.c + (Math.cos(a) * portal.w) / 2, portal.spring + Math.sin(a) * portal.rise]);
  }
  tube.push([portal.c + portal.w / 2, PIT_Y]);
  const black = new THREE.MeshBasicMaterial({ color: 0x020202 });
  const ringGeo = archBandGeo(portal.w - 0.5, portal.spring, portal.rise - 0.25, 0.3, 0.5);
  for (const s of [-1, 1]) {
    meshAt(b, sweepXGeo(tube, Math.min(s * hw, s * TX), Math.max(s * hw, s * TX), 12), tunnelMat, 0, 0, 0);
    planeMesh(b, black, portal.w, 8, s * (TX - 0.1), 2.6, portal.c, { ry: -s * Math.PI / 2 });
    for (let x = 66; x < TX; x += 6) {
      meshAt(b, ringGeo, conc, s * x, 0, portal.c, { ry: -Math.PI / 2 });
      box(b, x % 12 === 0 ? lampFlicker : lampSodium, 0.34, 0.14, 0.1, s * (x + 3), 2.7, portal.c - portal.w / 2 + 0.1);
    }
    for (let i = 0; i < 4; i++) runX(i === 1 ? pal.rust : pal.black, 0.05, Math.min(s * hw, s * TX), Math.max(s * hw, s * TX), 1.2 + i * 0.2, portal.c - portal.w / 2 + 0.08, 6);
    // obramienie portalu
    const frame = archBandGeo(portal.w + 0.04, portal.spring, portal.rise + 0.02, 0.7, 0.5);
    meshAt(b, frame, tileRed, s < 0 ? -hw + 0.5 : hw, 0, portal.c, { ry: -Math.PI / 2 });
    box(b, hazard, 0.12, 0.5, portal.w + 1.6, s * (hw - 0.56), 6.5, portal.c);
    sign([s < 0 ? 'TUNEL ZACHODNI → PRZYPŁAW' : 'TUNEL WSCHODNI → RADAR R-47', { text: 'OBCYM WSTĘP WZBRONIONY', color: '#ff6a4a' }], 5.6, 1.0, s * (hw - 0.06), 7.7, portal.c, -s * Math.PI / 2);
  }
  // semafory
  const sigRed = glowMaterial(0xff2a18);
  const sigAmber = glowMaterial(0xffa21e);
  const sigGreen = glowMaterial(0x4aff7a);
  for (const s of [-1, 1]) {
    cyl(b, pal.ironDark, 0.07, 0.09, 4.0, s * 57.4, PIT_Y, 15.3, { seg: 10 });
    box(b, pal.black, 0.24, 1.25, 0.46, s * 57.4, 2.5, 15.3);
    [sigRed, sigAmber, sigGreen].forEach((m, i) => sphere(b, m, 0.13, s * 57.26, 3.5 - i * 0.37, 15.3, 0.5, 1, 1));
    const red = new THREE.MeshBasicMaterial({ map: radialGlowTexture('rgba(255,60,30,0.9)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, color: 0xff6a50 });
    red.toneMapped = false;
    planeMesh(b, red, 1.7, 1.7, s * 57.1, 3.4, 15.3, { ry: -s * Math.PI / 2 });
  }
  // drezyna techniczna odstawiona na torze północnym: platforma na kołach, poręcz do pchania,
  // skrzynia silnika, bęben kablowy i łopaty
  {
    const x = -9;
    const z = 12.1;
    box(b, yellowPaint, 3.4, 0.16, 1.7, x, -0.52, z);
    for (const s of [-1, 1]) {
      box(b, pal.steel, 3.55, 0.18, 0.1, x, -0.56, z + s * 0.86);
      for (const dx of [-1.15, 1.15]) {
        cyl(b, pal.steel, 0.3, 0.3, 0.12, x + dx, -0.68, z + s * 0.74, { seg: 16, rx: Math.PI / 2 });
        cyl(b, yellowPaint, 0.09, 0.09, 0.18, x + dx, -0.71, z + s * 0.76, { seg: 8, rx: Math.PI / 2 });
      }
      // poręcze: tylna do pchania i niskie burty
      box(b, pal.steel, 0.07, 1.05, 0.07, x + 1.62, -0.36, z + s * 0.74);
      box(b, pal.steel, 0.06, 0.4, 0.06, x + 0.62, -0.36, z + s * 0.78);
      box(b, pal.steel, 1.06, 0.06, 0.06, x + 1.12, 0.0, z + s * 0.78);
    }
    box(b, pal.steel, 0.09, 0.09, 1.56, x + 1.62, 0.66, z);
    box(b, hazard, 0.06, 0.26, 1.7, x + 1.72, -0.58, z);
    // skrzynia silnika z wiekiem i żaluzjami
    box(b, steelGreen, 0.9, 0.55, 1.1, x - 1.05, -0.36, z);
    box(b, pal.steel, 1.0, 0.07, 1.2, x - 1.05, 0.19, z);
    for (let i = 0; i < 3; i++) box(b, pal.steel, 0.06, 0.34, 1.14, x - 1.3 + i * 0.24, -0.27, z);
    cyl(b, pal.steel, 0.06, 0.06, 0.5, x - 1.35, 0.26, z - 0.3, { seg: 8 });
    // bęben z kablem
    cyl(b, pal.straw, 0.27, 0.27, 0.8, x + 0.05, -0.49, z, { seg: 14, rx: Math.PI / 2 });
    for (const s of [-1, 1]) cyl(b, pal.woodDark, 0.4, 0.4, 0.06, x + 0.05, -0.12, z + s * 0.42, { seg: 16, rx: Math.PI / 2 });
    // łopaty oparte w poprzek burty
    for (const dz of [-0.56, 0.56]) {
      box(b, pal.woodDark, 1.35, 0.05, 0.05, x + 0.9, -0.33, z + dz);
      box(b, pal.steel, 0.3, 0.04, 0.22, x + 0.16, -0.34, z + dz);
    }
  }

  // ---------------- ogrodzenie torowiska i przejścia
  for (const [x0, x1] of [[-hw, CROSS[0] - CW], [CROSS[0] + CW, CROSS[1] - CW], [CROSS[1] + CW, hw]]) {
    b.collider(x0, x1, PIT0 - 0.35, PIT1 + 0.35);
    for (const z of [PIT0 - 0.25, PIT1 + 0.25]) {
      rail(x0, x1, z, z, 0, 1.05, yellowPaint);
      for (let x = x0 + 2.7; x < x1 - 1; x += 5.4) box(b, hazard, 1.3, 0.55, 0.05, x, 0.3, z);
    }
  }
  const LEAF0 = 16.6;
  const gates: Array<{ x: number; k: number; leaf: THREE.Group; arms: THREE.Group[]; bars: InteriorCollider[]; idle: Array<[number, number]> }> = [];
  const alarm = glowMaterial(0xff2a18);
  for (const cx of CROSS) {
    // stały pomost techniczny nad torem północnym i międzytorzem
    box(b, pal.steel, CW * 2, 0.12, LEAF0 - PIT0, cx, -0.115, (PIT0 + LEAF0) / 2);
    for (const s of [-1, 1]) {
      box(b, hazard, 0.5, 0.02, PIT1 - PIT0 - (PIT1 - LEAF0), cx + s * (CW - 0.25), 0.004, (PIT0 + LEAF0) / 2);
      rail(cx + s * CW, cx + s * CW, PIT0 - 0.2, LEAF0 - 0.1, 0, 1.05, yellowPaint);
      box(b, conc, 0.5, 1.0, 0.5, cx + s * (CW - 1.4), PIT_Y, 15.2);
    }
    for (const z of [PIT0 - 0.55, PIT1 + 0.55]) box(b, hazard, CW * 2, 0.022, 0.5, cx, 0.003, z);
    planeMesh(b, poolMat, 9, 11, cx, 0.02, 14.6, { rx: -Math.PI / 2 });
    // opuszczana klapa nad torem czynnym
    const leaf = new THREE.Group();
    leaf.position.set(cx, 0, 0);
    leaf.userData.live = true;
    b.add(leaf);
    box(b, pal.steel, CW * 2 - 0.06, 0.1, PIT1 - LEAF0 - 0.04, 0, -0.1, (LEAF0 + PIT1) / 2, { parent: leaf });
    for (const z of [LEAF0 + 0.25, PIT1 - 0.25]) box(b, hazard, CW * 2 - 0.06, 0.02, 0.4, 0, 0.002, z, { parent: leaf });
    // rogatki z sygnalizacją, na obu krawędziach toru czynnego
    const arms: THREE.Group[] = [];
    for (const z of [LEAF0 - 0.35, PIT1 + 0.4]) for (const s of [-1, 1]) {
      const px = cx + s * (CW + (z > PIT1 ? 0.18 : -0.12));
      cyl(b, pal.ironDark, 0.09, 0.11, 2.3, px, 0, z, { seg: 10 });
      box(b, pal.black, 0.5, 0.26, 0.14, px, 2.1, z);
      for (const e of [-0.13, 0.13]) sphere(b, alarm, 0.075, px + e, 2.23, z, 1, 1, 1.4);
      const arm = new THREE.Group();
      arm.position.set(px, 1.0, z);
      arm.userData.live = true;
      b.add(arm);
      box(b, hazard, 3.7, 0.12, 0.06, -s * 1.85, -0.06, 0, { parent: arm });
      arms.push(arm);
    }
    // Kolizja klapy: spoczywa w ogrodzonym wykopie obok przejścia, a przy pociągu zakrywa tor.
    // Siatka kolizji silnika (komórka 10 m) indeksuje pozycję początkową, stąd po jednej na komórkę.
    const idle: Array<[number, number]> = [[cx - 7, cx - 5], [cx + 5, cx + 7]];
    const bars = idle.map(([minX, maxX]) => ({ minX, maxX, minZ: LEAF0, maxZ: PIT1 - 0.02 }));
    b.colliders.push(...bars);
    gates.push({ x: cx, k: 0, leaf, arms, bars, idle });
  }

  // ---------------- pociąg i tablica odjazdów
  const train = buildMetroTrain(pal);
  train.group.userData.live = true; // jedzie torem za rogatkami; bez stałej kolizji
  train.group.position.z = METRO_TRACK_Z;
  b.add(train.group);
  const headlight = new THREE.PointLight(0xffe2ac, 130, 34, 2);
  headlight.position.set(METRO_HALF + 3, 1.4, 0);
  train.group.add(headlight);
  const board = canvasTexture(768, 160, () => undefined);
  const boardCtx = (board.image as HTMLCanvasElement).getContext('2d')!;
  const boardMat = paintMaterial(board, false);
  for (const x of [-14, 14]) {
    box(b, pal.black, 4.4, 1.05, 0.2, x, 3.9, 22.4);
    planeMesh(b, boardMat, 4.2, 0.875, x, 4.43, 22.51);
    planeMesh(b, boardMat, 4.2, 0.875, x, 4.43, 22.29, { ry: Math.PI });
    for (const s of [-1.8, 1.8]) cyl(b, pal.ironDark, 0.025, 0.025, 6, x + s, 4.95, 22.4, { seg: 6 });
  }
  let shown = '';
  let lastT = 0;
  b.updaters.push((t) => {
    const dt = clamp(t - lastT, 0, 0.1);
    lastT = t;
    const p = ((t % METRO_CYCLE) + METRO_CYCLE) % METRO_CYCLE;
    const x = metroTrainX(t);
    train.group.position.x = x;
    train.group.visible = Math.abs(x) < 134;
    train.setDoors(THREE.MathUtils.smoothstep(p, 11.5, 12.4) * (1 - THREE.MathUtils.smoothstep(p, 15.4, 16.4)));
    const soon = metroTrainX(t + 2.6);
    let busy = false;
    for (const g of gates) {
      const closed = soon + METRO_HALF > g.x - CW - 1 && x - METRO_HALF < g.x + CW + 1 && x < 140;
      busy ||= closed;
      g.k += ((closed ? 1 : 0) - g.k) * (1 - Math.exp(-dt * 5));
      if (dt === 0) g.k = closed ? 1 : 0;
      g.leaf.position.y = -g.k * 0.98;
      g.arms.forEach((a, i) => void (a.rotation.z = (i % 2 ? -1 : 1) * (1 - g.k) * 1.45));
      const block = closed || g.k > 0.25;
      g.bars.forEach((c, i) => {
        c.minX = block ? g.x - 7 : g.idle[i][0];
        c.maxX = block ? g.x + 7 : g.idle[i][1];
      });
    }
    alarm.color.setHex(0xff2a18).multiplyScalar(busy && Math.sin(t * 9) > 0 ? 1.6 : 0.14);
    const free = x === 0 && p > 15.4;
    sigRed.color.setHex(0xff2a18).multiplyScalar(free ? 0.12 : 1.4);
    sigAmber.color.setHex(0xffa21e).multiplyScalar(p < 11 || p > 26 ? (Math.sin(t * 6) > 0 ? 1.4 : 0.2) : 0.14);
    sigGreen.color.setHex(0x4aff7a).multiplyScalar(free ? 1.4 : 0.1);
    const msg = p < 3 || p >= 27 ? 'NADJEŻDŻA' : p < 11 ? 'WJAZD NA PERON' : p < 15.4 ? 'PROSIMY WSIADAĆ' : p < 17.5 ? 'ODJAZD!' : `ZA ${Math.ceil(METRO_CYCLE - p)} s`;
    if (msg !== shown) {
      shown = msg;
      boardCtx.fillStyle = '#120d06';
      boardCtx.fillRect(0, 0, 768, 160);
      boardCtx.fillStyle = '#ffb02e';
      boardCtx.textBaseline = 'middle';
      boardCtx.textAlign = 'left';
      boardCtx.font = `700 46px ${sans}`;
      boardCtx.fillText('M-47  RADAR R-47', 28, 46);
      boardCtx.font = `700 60px ${sans}`;
      boardCtx.fillText(msg, 28, 114);
      board.needsUpdate = true;
    }
  });

  // ================= PODZIEMNE MIASTO =================
  for (let z = -52; z <= -8; z += 6.4) box(b, conc, def.width, 0.7, 0.6, 0, H - 0.7, z);
  // monumentalne filary betonowo-solne
  const PILLARS: Array<[number, number]> = [];
  for (const s of [-1, 1]) for (const z of [-9.5, -18, -30, -40]) PILLARS.push([s * 26, z]);
  for (const s of [-1, 1]) PILLARS.push([s * 10, -8.6], [s * 10, -36.4]);
  const crystals: THREE.Matrix4[] = [];
  for (const [x, z] of PILLARS) {
    box(b, conc, 2.4, 0.5, 2.4, x, 0, z);
    box(b, tileGreen, 2.0, 1.3, 2.0, x, 0.5, z);
    box(b, pal.brassDark, 2.08, 0.08, 2.08, x, 1.8, z);
    cyl(b, concWarm, 0.95, 1.05, 6.8, x, 1.8, z, { seg: 8, ry: Math.PI / 8 });
    cyl(b, concWarm, 2.5, 0.95, 2.6, x, 8.6, z, { seg: 8, ry: Math.PI / 8 });
    box(b, conc, 3.8, 0.35, 3.8, x, 11.2, z);
    // kryształy soli: kępy u podstawy, pod kapitelem i na trzonie
    for (let i = 0; i < 34; i++) {
      const low = i < 20;
      const a = (low ? Math.floor(rnd() * 4) * 1.57 + 0.78 : rnd() * 6.28) + (rnd() - 0.5) * 0.7;
      const k = (low ? 0.16 : 0.12) + rnd() * 0.2;
      const d = low ? 1.35 + rnd() * 0.3 : 0.95;
      crystals.push(matrixAt(x + Math.sin(a) * d, low ? 0.45 + rnd() * 0.25 : 7.6 - rnd() ** 2 * 4.6, z + Math.cos(a) * d, a, k * 0.55, k * 1.9, k * 0.55, 0.35 + rnd() * 0.6, (rnd() - 0.5) * 0.8));
    }
    saltDrift(b, pal.salt, x + 1.0, z + 1.0, 0.6);
    b.colliderAt(x, z, 2.4, 2.4);
  }
  const crystalMat = dress(new THREE.MeshStandardMaterial({ color: 0xefe9da, roughness: 0.5, flatShading: true }), 'salt', 0.5);
  instanced(b, new THREE.OctahedronGeometry(1, 0), crystalMat, crystals);
  // solne stalaktyty
  instanced(b, new THREE.ConeGeometry(0.16, 1.5, 7), pal.salt, Array.from({ length: 130 }, () => {
    const s = 0.5 + rnd() * 1.1;
    return matrixAt(-56 + rnd() * 112, H - 0.75 * s, -52 + rnd() * 46, 0, s, s, s, Math.PI);
  }));
  // rurociągi i wentylacja pod stropem
  for (const s of [-1, 1]) {
    runZ(pipe, 0.55, -54, -5, s * 29.6, 10.3, 18);
    runZ(duct, 0.4, -54, -5, s * 22.6, 10.6, 14);
    runZ(pal.copper, 0.16, -54, -5, s * 23.4, 10.0, 10);
    for (let z = -50; z <= -8; z += 6) {
      runZ(pal.steel, 0.63, z - 0.08, z + 0.08, s * 29.6, 10.3, 18);
      box(b, pal.ironDark, 0.08, 1.2, 0.08, s * 29.6, 10.8, z);
    }
  }
  runX(pipe, 0.4, -46, 46, 9.6, -35, 16);
  box(b, duct, 92, 0.9, 1.2, 0, 10.2, -11.6);
  for (let x = -44; x <= 44; x += 4) box(b, pal.ironDark, 0.08, 0.98, 1.28, x, 10.16, -11.6);

  // wiszące lampy sodowe
  const lamps: Array<[number, number, number]> = [];
  for (const x of [-16, 0, 16]) for (const z of [-15, -23.5, -32]) lamps.push([x, 7.2, z]);
  for (const s of [-1, 1]) for (const z of [-10, -20, -30, -40, -48]) lamps.push([s * 40, 7.6, z]);
  lamps.push([-22, 7.2, -45], [22, 7.2, -45]);
  lamps.forEach(([x, y, z], i) => {
    cyl(b, pal.ironDark, 0.03, 0.03, H - y - 0.5, x, y + 0.5, z, { seg: 6 });
    cyl(b, steelGreen, 0.16, 0.78, 0.5, x, y, z, { seg: 20, open: false });
    cyl(b, i % 6 === 4 ? lampFlicker : lampSodium, 0.68, 0.68, 0.04, x, y - 0.03, z, { seg: 20 });
    meshAt(b, b.cylGeo(0.7, 3.4, y - 0.3, 22, true), cone, x, (y - 0.3) / 2 + 0.25, z);
    planeMesh(b, poolMat, 8.6, 8.6, x, 0.016, z, { rx: -Math.PI / 2 });
  });
  b.updaters.push((t) => {
    const f = Math.sin(t * 17) * Math.sin(t * 5.3) * Math.sin(t * 2.1) > 0.22 ? 0.25 : 1;
    lampFlicker.color.setHex(0xffa63c).multiplyScalar(f);
  });

  // ---------------- kamienice i baraki
  const winMats = [0, 1, 2, 3].map((v) => paintMaterial(cityWindowTexture(v), false));
  const plasters = [0x9d8258, 0x8a6a50, 0x7e8268, 0x8f8878, 0x9a5f48].map((c) => dress(new THREE.MeshStandardMaterial({ color: c, roughness: 0.96 }), 'plasterDamp'));
  const FH = 3.25;
  /** Budynek w grupie obróconej o `ry`; fasada w lokalnym z = 0, patrzy na +Z. */
  const tenement = (x: number, z: number, ry: number, w: number, depth: number, floors: number, seed: number, label?: string): void => {
    const r = makeRng(seed * 977 + 5);
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = ry;
    b.add(g);
    const p = { parent: g };
    const wall = plasters[seed % plasters.length];
    const top = floors * FH + 0.35;
    box(b, wall, w, top, depth, 0, 0, -depth / 2, p);
    box(b, conc, w + 0.04, 0.9, 0.1, 0, 0, 0.03, p);
    box(b, conc, w + 0.1, 0.34, 0.5, 0, top, 0.05 - 0.1, p);
    for (const s of [-1, 1]) box(b, concWarm, 0.45, top, 0.18, s * (w / 2 - 0.22), 0, 0.06, p);
    const n = Math.max(2, Math.round(w / 2.5));
    const doorAt = Math.floor(r() * n);
    for (let f = 0; f < floors; f++) {
      const y = f * FH;
      if (f) box(b, conc, w, 0.2, 0.22, 0, y - 0.02, 0.08, p);
      for (let i = 0; i < n; i++) {
        const wx = -w / 2 + ((i + 0.5) * w) / n;
        if (f === 0 && i === doorAt) {
          box(b, pal.woodDark, 1.3, 2.45, 0.16, wx, 0, 0.03, p);
          box(b, seed % 2 ? steelGreen : pal.wood, 1.06, 2.25, 0.1, wx, 0, 0.09, p);
          sphere(b, pal.brass, 0.05, wx + 0.4, 1.05, 0.17, 1, 1, 1, p);
          box(b, pal.ironDark, 1.8, 0.07, 0.8, wx, 2.62, 0.42, p);
          sphere(b, lampWarm, 0.13, wx, 2.46, 0.42, 1, 1, 1, p);
          box(b, conc, 1.6, 0.1, 0.5, wx, 0, 0.25, p);
          continue;
        }
        const lit = r();
        planeMesh(b, winMats[lit < 0.34 ? 0 : lit < 0.6 ? 1 : lit < 0.82 ? 2 : 3], 1.15, 1.45, wx, y + 1.78, 0.03, p);
        box(b, pal.stone, 1.45, 0.1, 0.26, wx, y + 0.96, 0.08, p);
        box(b, pal.stone, 1.4, 0.14, 0.14, wx, y + 2.52, 0.05, p);
        for (const s of [-1, 1]) box(b, pal.woodDark, 0.1, 1.5, 0.1, wx + s * 0.62, y + 1.03, 0.04, p);
        if (r() < 0.3) box(b, pal.rust, 0.9, 0.18, 0.18, wx, y + 1.06, 0.14, p);
      }
      // galeryjka
      if (f) {
        box(b, pal.steel, w - 0.3, 0.07, 1.15, 0, y - 0.02, 0.62, p);
        rail(-w / 2 + 0.2, w / 2 - 0.2, 1.15, 1.15, y + 0.05, 0.95, pal.rust, g);
        for (let i = 0; i <= n; i++) box(b, pal.ironDark, 0.07, 0.07, 1.25, -w / 2 + 0.25 + (i * (w - 0.5)) / n, y - 0.36, 0.55, { rx: -0.55, parent: g });
      }
    }
    // drabina między galeryjkami i rura spustowa
    if (floors > 1) {
      const lx = w / 2 - 0.75;
      const lh = (floors - 1) * FH + 0.9;
      for (const s of [-0.22, 0.22]) box(b, pal.rustDark, 0.05, lh, 0.05, lx + s, 0, 1.28, p);
      for (let y = 0.3; y < lh; y += 0.34) box(b, pal.rustDark, 0.44, 0.035, 0.035, lx, y, 1.28, p);
    }
    cyl(b, pal.tinBlueDark, 0.07, 0.07, top, -w / 2 + 0.55, 0, 0.14, { seg: 8, parent: g });
    for (let i = 0; i < 3; i++) planeMesh(b, streaks, 1.2 + r() * 1.6, 2.6 + r() * 2.4, (r() - 0.5) * (w - 2), top - 1.7 - r() * 1.4, 0.022 + i * 0.002, p);
    for (let i = 0; i < 3; i++) saltDrift(b, pal.salt, x + (r() - 0.5) * 0.2 + Math.cos(ry) * (r() - 0.5) * w * 0.8 + Math.sin(ry) * 0.15, z - Math.sin(ry) * (r() - 0.5) * w * 0.8 + Math.cos(ry) * 0.15, 0.3 + r() * 0.3);
    if (label) {
      const tex = signTexture([label], { w: 512, h: 84, bg: '#1e2f45', color: '#f0e6c8', border: '#f0e6c8', borderWidth: 5, font: sans, noise: false });
      paintSign(b, tex, 1.9, 0.31, (doorAt < n / 2 ? 1 : -1) * w * 0.2, 2.86, 0.12, 0, g);
    }
    const [sx, sz] = [Math.sin(ry), Math.cos(ry)];
    const cx = x - (sx * depth) / 2;
    const cz = z - (sz * depth) / 2;
    const alongX = Math.abs(sz) > 0.5;
    b.colliderAt(cx, cz, alongX ? w : depth, alongX ? depth : w);
    if (floors > 1) {
      const lx = w / 2 - 0.75;
      b.colliderAt(x + Math.cos(ry) * lx + sx * 1.28, z - Math.sin(ry) * lx + sz * 1.28, 0.5, 0.5);
    }
  };
  const streets = [['ul. Solna 1', 'ul. Solna 3', 'ul. Solna 5', 'ul. Solna 7'], ['ul. Zatopionych 2', 'ul. Zatopionych 4', 'ul. Zatopionych 6', 'ul. Zatopionych 8']];
  [-1, 1].forEach((s, si) => {
    // pierzeja zewnętrzna: od x = 47 po ścianę hali
    [[-13.2, 10.2, 3], [-24, 11, 2], [-34.7, 10, 3], [-45.2, 10.6, 3]].forEach(([z, w, f], i) => tenement(s * 47.5, z, -s * Math.PI / 2, w, hw - 47.5, f, i + si * 4 + 1, streets[si][i]));
    // pierzeja wewnętrzna: dwustronna, z przejściem na rynek przy z = -24
    tenement(s * 32.4, -40, s * Math.PI / 2, 17, 1.9, 2, 11 + si);
    tenement(s * 28.6, -40, -s * Math.PI / 2, 17, 1.9, 2, 13 + si);
    tenement(s * 32.4, -13.6, s * Math.PI / 2, 8, 1.9, 2, 15 + si);
    tenement(s * 28.6, -13.6, -s * Math.PI / 2, 8, 1.9, 2, 17 + si);
    for (const [z, w] of [[-40, 17], [-13.6, 8]]) {
      box(b, pal.rustDark, 4.4, 0.16, w + 0.5, s * 30.5, 2 * FH + 0.68, z);
      for (const e of [-1, 1]) {
        const ez = z + e * (w / 2 + 0.06);
        const ry = e > 0 ? 0 : Math.PI;
        box(b, plasters[si ? 1 : 3], 3.84, 2 * FH + 0.3, 0.14, s * 30.5, 0, ez);
        box(b, conc, 3.9, 0.95, 0.2, s * 30.5, 0, ez);
        for (const [wx, wy, v] of [[-0.95, 1.95, 2], [0.95, 1.95, 0], [-0.95, 5.1, 1], [0.95, 5.1, 3]]) {
          planeMesh(b, winMats[v], 1.0, 1.35, s * 30.5 + wx, wy, ez + e * 0.085, { ry });
          box(b, pal.stone, 1.25, 0.1, 0.22, s * 30.5 + wx, wy - 0.78, ez + e * 0.1);
          box(b, pal.stone, 1.2, 0.12, 0.14, s * 30.5 + wx, wy + 0.68, ez + e * 0.1);
        }
        planeMesh(b, streaks, 3.2, 3.6, s * 30.5, 4.7, ez + e * 0.079, { ry });
        sign([si ? 'ul. Zatopionych' : 'ul. Solna'], 1.9, 0.34, s * 30.5, 3.35, ez + e * 0.09, ry, { bg: '#1e2f45', color: '#f0e6c8', border: '#f0e6c8' });
      }
    }
    for (const z of [-32, -20]) hangSign([si ? 'DZIELNICA WSCHODNIA' : 'DZIELNICA ZACHODNIA'], ['RYNEK PODZIEMNY'], 3.4, 0.5, s * 40, 5.6, z - 1, H - 0.7, { bg: '#1e2f45', color: '#f0e6c8', border: '#f0e6c8' });
    // skrzynie i beczki w uliczce
    for (const [x, z, k] of [[45.4, -20, 0], [45.2, -36.2, 1], [34.6, -34, 0], [34.4, -12, 1], [45.6, -8.2, 0]]) {
      if (k) cyl(b, pal.rust, 0.34, 0.34, 0.95, s * x, 0, z, { seg: 14 });
      else {
        box(b, pal.wood, 0.9, 0.7, 0.9, s * x, 0, z);
        box(b, pal.woodPale, 0.6, 0.45, 0.6, s * x, 0.7, z + 0.05, { ry: 0.4 });
      }
      b.colliderAt(s * x, z, 0.9, 0.9);
    }
    addBench(b, pal.wood, s * 34.2, -46, 2.2, s * Math.PI / 2);
  });
  // sznury z praniem i kable w poprzek ulic
  const wash: Array<{ x: number; y: number; z: number; s: number; w: number }> = [];
  const washCol: THREE.Color[] = [];
  for (const s of [-1, 1]) for (const [z, y] of [[-12.5, 5.6], [-17.2, 6.4], [-29, 7.4], [-36, 5.4], [-43.4, 6.7]]) {
    runX(pal.straw, 0.014, Math.min(s * 32.4, s * 47.5), Math.max(s * 32.4, s * 47.5), y, z, 5);
    for (let i = 0; i < 9; i++) if (rnd() > 0.22) {
      wash.push({ x: s * (34.4 + i * 1.35), y, z, s: rnd() * 9, w: 0.6 + rnd() * 0.75 });
      washCol.push(new THREE.Color([0xcfc6ae, 0x8a3b30, 0x4f6f79, 0xb59a5c, 0xd9d2c0, 0x5f6b4c][Math.floor(rnd() * 6)]));
    }
  }
  const washGeo = new THREE.BoxGeometry(1, 1, 0.025);
  washGeo.translate(0, -0.5, 0);
  const washMesh = instanced(b, washGeo, dress(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 }), 'cloth'), wash.map((c) => matrixAt(c.x, c.y, c.z, 0, c.w, 1.1, 1)), washCol);
  const wq = new THREE.Quaternion();
  const we = new THREE.Euler();
  const wm = new THREE.Matrix4();
  const wp = new THREE.Vector3();
  const ws = new THREE.Vector3();
  b.updaters.push((t) => {
    wash.forEach((c, i) => washMesh.setMatrixAt(i, wm.compose(wp.set(c.x, c.y, c.z), wq.setFromEuler(we.set(Math.sin(t * 0.8 + c.s) * 0.1, 0, 0)), ws.set(c.w, 0.8 + (c.s % 0.5), 1))));
    washMesh.instanceMatrix.needsUpdate = true;
  });

  // ---------------- rynek: pawilony ze szyldami
  const pavilion = (x: number, z: number, ry: number, w: number, d: number, title: string, sub: string, bg: string, wall: THREE.Material, h = 3.3): void => {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = ry;
    b.add(g);
    const p = { parent: g };
    box(b, wall, w, h, d, 0, 0, -d / 2, p);
    box(b, tileCream, w + 0.02, 1.0, 0.1, 0, 0, 0.02, p);
    box(b, pal.rustDark, w + 0.7, 0.16, d + 1.6, 0, h, -d / 2 + 0.4, p);
    for (const s of [-1, 1]) {
      box(b, pal.ironDark, 0.1, h, 0.1, s * (w / 2 + 0.2), 0, 1.0, p);
      planeMesh(b, winMats[s < 0 ? 0 : 1], w * 0.24, 1.35, s * w * 0.3, 1.75, 0.04, p);
      planeMesh(b, winMats[s < 0 ? 2 : 0], 1.2, 1.3, s * w * 0.27, 1.8, -d - 0.02, { ry: Math.PI, parent: g });
      box(b, pal.woodDark, 1.4, 0.1, 0.18, s * w * 0.27, 1.07, -d - 0.05, p);
      box(b, pal.woodDark, w * 0.27, 0.1, 0.4, s * w * 0.3, 1.0, 0.16, p);
      box(b, pal.woodDark, w * 0.27, 0.12, 0.12, s * w * 0.3, 2.44, 0.06, p);
    }
    box(b, pal.woodDark, 1.5, 2.4, 0.1, 0, 0, 0.03, p);
    planeMesh(b, winMats[0], 1.0, 1.2, 0, 1.6, 0.09, p);
    const tex = signTexture([{ text: title }, { text: sub, size: 40 }], { w: 1024, h: 200, bg, color: '#ffe2a0', border: '#e0b04a', borderWidth: 12, font: sans, noise: false });
    box(b, pal.ironDark, w * 0.92 + 0.16, w * 0.18 + 0.16, 0.16, 0, h + 0.16, 1.1, p);
    paintSign(b, tex, w * 0.92, w * 0.18, 0, h + 0.24 + w * 0.09, 1.19, 0, g);
    for (let i = 0; i < 9; i++) sphere(b, lampWarm, 0.055, -w * 0.46 + (i * w * 0.92) / 8, h - 0.06, 1.16, 1, 1, 1, p);
    const [sx, sz] = [Math.sin(ry), Math.cos(ry)];
    const alongX = Math.abs(sz) > 0.5;
    b.colliderAt(x - (sx * d) / 2, z - (sz * d) / 2, alongX ? w : d, alongX ? d : w);
    for (const s of [-1, 1]) b.colliderAt(x + sz * s * (w / 2 + 0.2) + sx, z - sx * s * (w / 2 + 0.2) + sz, 0.16, 0.16);
  };
  pavilion(-17.5, -29.4, 0, 9.5, 4, 'BAR MLECZNY POD ZIEMIĄ', 'ZUPA SOLNA • PIEROGI • KOMPOT Z NICZEGO', '#1d4a5c', plasters[3]);
  pavilion(17.5, -29.4, 0, 9.5, 4, 'SZPITAL POLOWY 1947', 'PRZYJĘCIA CAŁĄ DOBĘ — WYPISÓW BRAK', '#7a1f1a', pal.enamelWhite);
  pavilion(-19.6, -15.6, Math.PI / 2, 7.4, 3.4, 'KANTOR SOLI', 'KUPNO • SPRZEDAŻ • WSPOMNIENIA', '#5a4312', plasters[0]);
  pavilion(19.6, -15.6, -Math.PI / 2, 7.4, 3.4, 'NAPRAWA RADIA', 'SŁYCHAĆ ICH TEŻ PO NAPRAWIE', '#2f3a1e', plasters[2]);
  // czerwony krzyż i nosze przed szpitalem
  for (const [w, h] of [[0.9, 0.28], [0.28, 0.9]]) box(b, glowMaterial(0xe23a26), w, h, 0.05, 22.0, 2.5 - h / 2 + 0.2, -29.32);
  addHospitalBed(b, pal, pal.fabric, 21.4, -26.9, false);
  // stragany
  const awnings = [['#8a2f24', '#d8cba8'], ['#2f5a56', '#d8cba8'], ['#a87424', '#e2d6b4'], ['#3f4a6a', '#d8cba8']].map(([a, c]) => {
    const tex = canvasTexture(256, 32, (ctx) => {
      for (let i = 0; i < 8; i++) {
        ctx.fillStyle = i % 2 ? a : c;
        ctx.fillRect(i * 32, 0, 32, 32);
      }
    });
    return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.92, side: THREE.DoubleSide });
  });
  const goods = [pal.salt, pal.straw, pal.rust, pal.ceramicGreen, pal.brassDark, pal.velvetRed, pal.enamelWhite];
  const stall = (x: number, z: number, ry: number, k: number, name: string): void => {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = ry;
    b.add(g);
    const p = { parent: g };
    box(b, pal.wood, 3.2, 0.86, 0.9, 0, 0, 0.45, p);
    box(b, pal.woodPale, 3.4, 0.07, 1.1, 0, 0.86, 0.45, p);
    for (const s of [-1.6, 1.6]) for (const pz of [-0.9, 1.0]) box(b, pal.woodDark, 0.09, pz > 0 ? 2.35 : 2.75, 0.09, s, 0, pz, p);
    planeMesh(b, awnings[k % 4], 3.7, 2.5, 0, 2.6, 0.1, { rx: -Math.PI / 2 + 0.2, parent: g });
    planeMesh(b, awnings[k % 4], 3.7, 0.3, 0, 2.2, 1.32, p);
    for (let i = 0; i < 4; i++) {
      const cx = -1.2 + i * 0.8;
      box(b, pal.woodMid, 0.68, 0.2, 0.62, cx, 0.95, 0.52, { rx: 0.16, parent: g });
      for (let j = 0; j < 5; j++) sphere(b, goods[(k + i) % goods.length], 0.1 + rnd() * 0.05, cx - 0.2 + (j % 3) * 0.2, 1.18 + (j > 2 ? 0.07 : 0), 0.42 + (j > 2 ? 0.2 : 0), 1, 0.8, 1, { parent: g, seg: 8 });
    }
    box(b, pal.woodMid, 0.8, 0.6, 0.6, -1.1, 0, -0.6, p);
    box(b, pal.wood, 0.6, 0.5, 0.6, 1.2, 0, -0.65, p);
    cyl(b, pal.ironDark, 0.01, 0.01, 0.5, 0.9, 1.95, 0.5, { seg: 4, parent: g });
    sphere(b, lampWarm, 0.12, 0.9, 1.9, 0.5, 1, 1.3, 1, p);
    const tex = signTexture([name], { w: 512, h: 96, bg: '#2a1c10', color: '#ffd98a', border: '#a87a34', noise: false });
    paintSign(b, tex, 2.2, 0.41, 0, 0.45, 0.92, 0, g);
    const alongX = Math.abs(Math.cos(ry)) > 0.5;
    b.colliderAt(x, z, alongX ? 3.5 : 2.2, alongX ? 2.2 : 3.5);
  };
  stall(-7, -13.6, 0, 0, 'SÓL Z KAPLICZEK');
  stall(7, -13.6, 0, 1, 'ŚWIECE I NAFTA');
  stall(-7.6, -18.8, Math.PI / 2, 2, 'KLUCZE DO DOMÓW');
  stall(7.6, -18.8, -Math.PI / 2, 3, 'OWOCE CIEMNOŚCI');
  stall(-13.4, -20.8, 0, 3, 'BUTY UŻYWANE');
  stall(13.4, -20.8, 0, 2, 'KSIĄŻKI SUCHE');
  stall(-7.6, -27.2, Math.PI / 2, 1, 'RYBY BEZ OCZU');
  stall(7.6, -27.2, -Math.PI / 2, 0, 'ZEGARKI STOJĄCE');
  // beczki z żarem
  const ember = glowMaterial(0xff7a24);
  const fires: THREE.PointLight[] = [];
  for (const [x, z] of [[-4.4, -23.2], [4.4, -23.2], [-24.8, -24], [24.8, -24]]) {
    cyl(b, pal.rustDark, 0.36, 0.33, 0.9, x, 0, z, { seg: 16 });
    for (const y of [0.25, 0.6]) cyl(b, pal.ironDark, 0.375, 0.375, 0.05, x, y, z, { seg: 16 });
    cyl(b, ember, 0.31, 0.31, 0.03, x, 0.88, z, { seg: 16 });
    planeMesh(b, poolMat, 5, 5, x, 0.018, z, { rx: -Math.PI / 2 });
    b.colliderAt(x, z, 0.76, 0.76);
    if (Math.abs(x) < 10) fires.push(pointLight(b, 0xff8a3a, 26, 11, x, 1.5, z));
  }
  const flames = instanced(b, new THREE.ConeGeometry(0.13, 0.55, 7), glowMaterial(0xffa040, 0.85, true), Array.from({ length: 16 }, () => new THREE.Matrix4()));
  flames.frustumCulled = false;
  const fireAt = [[-4.4, -23.2], [4.4, -23.2], [-24.8, -24], [24.8, -24]];
  const fm = new THREE.Matrix4();
  b.updaters.push((t) => {
    for (let i = 0; i < 16; i++) {
      const [x, z] = fireAt[i >> 2];
      const h = 0.75 + 0.45 * Math.sin(t * (7 + (i % 4)) + i * 2.1);
      fm.makeScale(1, h, 1).setPosition(x + Math.cos(i * 1.7) * 0.15, 0.9 + h * 0.26, z + Math.sin(i * 1.7) * 0.15);
      flames.setMatrixAt(i, fm);
    }
    flames.instanceMatrix.needsUpdate = true;
    ember.color.setHex(0xff7a24).multiplyScalar(0.85 + 0.2 * Math.sin(t * 5.1));
    fires.forEach((l, i) => void (l.intensity = 26 * (0.85 + 0.12 * Math.sin(t * 9 + i * 2) + 0.08 * Math.sin(t * 21 + i))));
  });
  addBench(b, pal.wood, -13.2, -25.2, 2.4, 0);
  addBench(b, pal.wood, 13.2, -25.2, 2.4, 0);
  hangSign(['RYNEK PODZIEMNY'], ['PERONY  M-47'], 3.7, 0.46, 0, 4.4, Z_CITY - 1.0, 5.7, { bg: '#5a1f18' });

  // ---------------- dyspozytornia i węzeł hydrologiczny (z otwartym portalem na osi do tuneli północnych)
  const DZ = -52;
  const DP = Math.max(3.1, nPortHalf);
  box(b, conc, 18.5 - DP, 9.6, 1.0, (-18.5 - DP) / 2, 0, DZ - 0.5);
  box(b, conc, 18.5 - DP, 9.6, 1.0, (18.5 + DP) / 2, 0, DZ - 0.5);
  box(b, conc, DP * 2, 9.6 - nPortH, 1.0, 0, nPortH, DZ - 0.5);
  // ściany boczne i strop przelotki między dyspozytornią (z=-52) a portalem północnym (z=-55)
  for (const s of [-1, 1]) {
    box(b, concWarm, 0.5, nPortH, 3.0, s * (DP + 0.25), 0, -53.5);
  }
  planeMesh(b, vaultMat, DP * 2, 3.2, 0, nPortH, -53.5, { rx: Math.PI / 2 });
  b.collider(-18.5, -DP, -hd, DZ);
  b.collider(DP, 18.5, -hd, DZ);
  box(b, greyBox, 21, 5.0, 0.3, 0, 5.1, DZ + 0.12);
  paintSign(b, metroMapTexture(true), 15.2, 4.6, 0, 7.6, DZ + 0.3);
  for (const s of [-1, 1]) {
    box(b, concWarm, 1.4, 10.6, 1.8, s * 11.4, 0, DZ + 0.4);
    b.colliderAt(s * 11.4, DZ + 0.4, 1.4, 1.8);
    sign(s < 0 ? [{ text: 'STAN SOLANKI' }, { text: '−47 cm', size: 260, color: '#7dffe0' }, 'TENDENCJA: PAMIĘTA'] : [{ text: 'RUCH M-47' }, { text: '1 / 1', size: 260, color: '#7dff9a' }, 'POCIĄG WIDMO: W NORMIE'], 4.8, 3.0, s * 15.2, 6.6, DZ + 0.04, 0, { bg: '#0b1a1c', color: '#ffd9a0', border: '#4a6a64' });
  }
  sign(['DYSPOZYTORNIA METRA  •  WĘZEŁ HYDROLOGICZNY'], 14, 0.75, 0, 10.35, DZ + 0.34, 0, { bg: '#3a1712' });
  // szafy sterownicze z kontrolkami (omijają portal centralny |x| < 4.5)
  const blink: Array<[number, number, number]> = [];
  for (let i = 0; i < 14; i++) {
    const x = -16.9 + i * 2.6;
    if (Math.abs(Math.abs(x) - 11.4) < 1.6 || Math.abs(x) < 4.5) continue;
    box(b, i % 3 ? greyBox : steelGreen, 2.4, 2.1, 0.9, x, 0, DZ + 0.75);
    box(b, pal.black, 2.0, 0.7, 0.04, x, 1.2, DZ + 1.2);
    for (let k = 0; k < 14; k++) blink.push([x - 0.85 + (k % 7) * 0.28, 1.4 + Math.floor(k / 7) * 0.28, DZ + 1.23]);
    for (let k = 0; k < 6; k++) box(b, pal.ironDark, 0.06, 0.6, 0.03, x - 0.8 + k * 0.32, 0.4, DZ + 1.21);
    b.colliderAt(x, DZ + 0.75, 2.42, 0.92);
  }
  // dwa boczne skrzydła pulpitu (otwarte przejście na osi x = 0 do tunelu północnego)
  for (const [x, ry] of [[-6.8, 0.36], [6.8, -0.36]]) {
    const g = new THREE.Group();
    g.position.set(x, 0, -46.9);
    g.rotation.y = ry;
    b.add(g);
    const p = { parent: g };
    box(b, steelGreen, 4.4, 0.8, 1.0, 0, 0, 0, p);
    box(b, greyBox, 4.5, 0.1, 1.2, 0, 0.84, 0, { rx: 0.2, parent: g });
    box(b, greyBox, 4.4, 0.6, 0.3, 0, 0.85, -0.45, p);
    for (let i = 0; i < 3; i++) planeMesh(b, glowMaterial([0x4fd8b0, 0xffb84a, 0x59c8ff][i]), 0.9, 0.36, -1.4 + i * 1.4, 1.2, -0.29, p);
    g.updateMatrixWorld(true);
    for (let i = 0; i < 16; i++) {
      const v = new THREE.Vector3(-1.95 + (i % 8) * 0.55, 0.99 - Math.floor(i / 8) * 0.05, 0.02 + Math.floor(i / 8) * 0.28).applyMatrix4(g.matrixWorld);
      blink.push([v.x, v.y, v.z]);
    }
    b.colliderAt(x, -46.9, 4.5, 2.4);
  }
  addBlinkers(b, blink, 0.035);
  addChair(b, pal, -6.2, -44.9, -0.3, pal.velvetDark);
  addChair(b, pal, 6.2, -44.9, 0.3, pal.velvetDark);
  // zbiorniki solanki
  const brine = new THREE.MeshStandardMaterial({ color: 0x3fb8a0, emissive: 0x1f8a78, emissiveIntensity: 1.1, roughness: 0.2, transparent: true, opacity: 0.78 });
  for (const s of [-1, 1]) for (const z of [-41, -45.4]) {
    cyl(b, pal.brassDark, 1.05, 1.15, 0.7, s * 14.8, 0, z, { seg: 24 });
    cyl(b, brine, 0.86, 0.86, 3.2, s * 14.8, 0.7, z, { seg: 24 });
    cyl(b, pal.glass, 0.95, 0.95, 4.2, s * 14.8, 0.7, z, { seg: 24, open: true });
    cyl(b, pal.brassDark, 1.05, 0.98, 0.5, s * 14.8, 4.9, z, { seg: 24 });
    cyl(b, pipe, 0.26, 0.26, H - 5.4, s * 14.8, 5.4, z, { seg: 14 });
    for (let y = 1.2; y < 4.8; y += 0.6) cyl(b, pal.brassDark, 0.97, 0.97, 0.04, s * 14.8, y, z, { seg: 24, open: true });
    addGauge(b, pal, gaugeTexture('SOLANKA', 'bar'), s * 14.8, 1.55, z + 1.0, 0.24, -0.5 + s * 0.3, z);
    b.colliderAt(s * 14.8, z, 2.3, 2.3);
  }
  b.updaters.push((t) => void (brine.emissiveIntensity = 1.05 + 0.25 * Math.sin(t * 0.9)));
  // niska przegroda z szerokim przejściem na osi
  for (const s of [-1, 1]) {
    box(b, tileGreen, 6.4, 1.0, 0.24, s * 14.8, 0, -38.2);
    box(b, glass, 6.4, 1.3, 0.05, s * 14.8, 1.0, -38.2);
    for (const x of [11.6, 14.8, 18]) box(b, pal.brassDark, 0.1, 2.35, 0.14, s * x, 0, -38.2);
    box(b, pal.brassDark, 6.4, 0.09, 0.16, s * 14.8, 2.3, -38.2);
    b.colliderAt(s * 14.8, -38.2, 6.5, 0.3);
    planeMesh(b, streaks, 6, 7, s * 21.6, 8, -hd + 0.03);
    planeMesh(b, streaks, 7, 8, s * 27, 7.6, -hd + 0.04);
    for (const [x, z, r] of [[23, -52.6, 2.2], [27.6, -52.8, 1.6], [21, -53.4, 1.4]]) {
      cyl(b, pal.salt, 0.1, r, r * 0.8, s * x, 0, z, { seg: 11 });
      b.colliderAt(s * x, z, r * 1.7, r * 1.7);
    }
  }

  // ================= LUDZIE =================
  addFolk(b, [
    // peron południowy
    { x: -18.4, z: 22.4, ry: Math.PI }, { x: -10.6, z: 22.0, ry: 2.8 }, { x: -9.8, z: 22.3, ry: -2.6 }, { x: 5.2, z: 21.9, ry: Math.PI }, { x: 12.8, z: 23.6, ry: 2.5 }, { x: 21.5, z: 22.2, ry: 3.4 },
    { x: -32.6, z: Z_HALL - 1.0, ry: Math.PI, sit: true, ghost: true }, { x: 24.7, z: Z_HALL - 1.0, ry: Math.PI, sit: true, ghost: true }, { x: 31.4, z: Z_HALL - 1.0, ry: Math.PI, sit: true, ghost: true },
    // peron północny
    { x: 12.6, z: Z_CITY + 1.6, ry: 0, sit: true, ghost: true }, { x: -11.4, z: Z_CITY + 1.6, ry: 0, sit: true, ghost: true }, { x: -20, z: 7.6, ry: 0.2 }, { x: 11, z: 7.8, ry: -0.3 },
    // hala: kasjerka
    { x: 18.2, z: 48, ry: -Math.PI / 2, ghost: true },
    // rynek: sprzedawcy za ladami i kupujący
    { x: -7, z: -14.2, ry: 0, ghost: true }, { x: 7, z: -14.2, ry: 0, ghost: true }, { x: -8.2, z: -18.8, ry: Math.PI / 2, ghost: true }, { x: 8.2, z: -18.8, ry: -Math.PI / 2, ghost: true }, { x: -13.4, z: -21.4, ry: 0, ghost: true }, { x: 13.4, z: -21.4, ry: 0, ghost: true },
    { x: -5.3, z: -22.6, ry: 1.9 }, { x: 5.4, z: -24.0, ry: -1.1 }, { x: 5.2, z: -22.3, ry: -2.2 }, { x: -8.2, z: -11.6, ry: 2.9 }, { x: 14.2, z: -18.6, ry: 3.3 }, { x: -13.6, z: -25.2, ry: 0, sit: true, ghost: true }, { x: 13.7, z: -25.2, ry: 0, sit: true, ghost: true }, { x: -17, z: -27.2, ry: 0.4 },
    // uliczki i dyspozytornia
    { x: 45.6, z: -28.6, ry: -Math.PI / 2 }, { x: -45.4, z: -31, ry: Math.PI / 2 }, { x: 34.2, z: -45.6, ry: Math.PI / 2, sit: true, ghost: true }, { x: -6.0, z: -45.6, ry: Math.PI },
  ]);

  // pył solny w powietrzu
  const dust = new Float32Array(900 * 3);
  for (let i = 0; i < 900; i++) dust.set([-56 + rnd() * 112, 0.4 + rnd() * 9, -52 + rnd() * 84], i * 3);
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dust, 3));
  const dustPts = new THREE.Points(dustGeo, new THREE.PointsMaterial({ color: 0xffdfae, size: 0.045, transparent: true, opacity: 0.55, depthWrite: false }));
  b.add(dustPts);
  b.updaters.push((t) => void dustPts.position.set(Math.sin(t * 0.09) * 1.6, Math.sin(t * 0.13) * 0.35, Math.cos(t * 0.07) * 1.2));

  // ================= ŚWIATŁA =================
  pointLight(b, 0xffcf8e, 120, 24, 0, 5.6, 43);
  pointLight(b, 0xbcd8e6, 70, 18, 0, 6.6, 57);
  for (const x of [-34, 0, 34]) pointLight(b, 0xffe6c0, 230, 36, x, 7.4, 14.5);
  pointLight(b, 0xffa040, 260, 30, 0, 7.4, -19);
  for (const s of [-1, 1]) {
    pointLight(b, 0xffa040, 190, 27, s * 40, 7, -16);
    pointLight(b, 0xffa040, 190, 27, s * 40, 7, -39);
  }
  pointLight(b, 0x9fe6d2, 110, 20, 0, 5.4, -44.5);

  if (lab) appendTunnelLabyrinth(b, pal, lab);
  const handle = finishRoom(b);
  handle.bounds = lab?.bounds;
  return handle;
}

/* -------------------------------------------------------------------------- */
/*  Podziemne labirynty tuneli (FPP): ściany cięte po otworach + detale       */
/* -------------------------------------------------------------------------- */

interface WalkRect {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  h: number;
  kind: 'portal' | 'hseg' | 'vseg' | 'chamber';
}

function subtractIntervals(a0: number, a1: number, cuts: Array<[number, number]>): Array<[number, number]> {
  const clamped: Array<[number, number]> = [];
  for (const [c0, c1] of cuts) {
    const lo = Math.max(a0, c0);
    const hi = Math.min(a1, c1);
    if (hi > lo + 1e-4) clamped.push([lo, hi]);
  }
  if (clamped.length === 0) return a1 - a0 > 0.05 ? [[a0, a1]] : [];
  clamped.sort((a, b) => a[0] - b[0]);
  const merged: Array<[number, number]> = [clamped[0]];
  for (let i = 1; i < clamped.length; i++) {
    const prev = merged[merged.length - 1];
    if (clamped[i][0] <= prev[1] + 0.02) prev[1] = Math.max(prev[1], clamped[i][1]);
    else merged.push(clamped[i]);
  }
  const out: Array<[number, number]> = [];
  let cur = a0;
  for (const [m0, m1] of merged) {
    if (m0 - cur > 0.05) out.push([cur, m0]);
    cur = Math.max(cur, m1);
  }
  if (a1 - cur > 0.05) out.push([cur, a1]);
  return out;
}

function mergeWallSpans(spans: Array<{ u0: number; u1: number; h: number }>): Array<{ u0: number; u1: number; h: number }> {
  if (spans.length === 0) return [];
  spans.sort((a, b) => a.u0 - b.u0);
  const out: Array<{ u0: number; u1: number; h: number }> = [{ ...spans[0] }];
  for (let i = 1; i < spans.length; i++) {
    const s = spans[i];
    const prev = out[out.length - 1];
    if (s.u0 <= prev.u1 + 0.04 && Math.abs(s.h - prev.h) < 0.05) {
      prev.u1 = Math.max(prev.u1, s.u1);
    } else if (s.u0 < prev.u1 - 0.02) {
      // Nachodzące odcinki o różnej wysokości: wyższy bierze część wspólną, bez dublowania kolizji
      if (s.h > prev.h) {
        if (s.u0 - prev.u0 > 0.05) prev.u1 = s.u0;
        else out.pop();
        out.push({ ...s });
      } else if (s.u1 > prev.u1 + 0.05) {
        out.push({ u0: prev.u1, u1: s.u1, h: s.h });
      }
    } else {
      out.push({ ...s });
    }
  }
  return out;
}

function appendTunnelLabyrinth(b: Builder, pal: Palette, spec: LabyrinthSpec): void {
  const rnd = b.rnd;
  const WALL_T = 0.5;
  const EPS = 0.03;

  // ---------------- materiały tematyczne
  const isMetro = spec.theme === 'metro';
  const isMine = spec.theme === 'mine';
  const isCrypt = spec.theme === 'crypt';
  const isBunker = spec.theme === 'bunker';

  const floorMat = isMetro
    ? dress(new THREE.MeshStandardMaterial({ color: 0x4b4a46, roughness: 0.92 }), 'concrete')
    : isMine
      ? dress(new THREE.MeshStandardMaterial({ color: 0x3b3833, roughness: 0.96 }), 'salt')
      : isCrypt
        ? dress(new THREE.MeshStandardMaterial({ color: 0x575248, roughness: 0.85 }), 'stone')
        : dress(new THREE.MeshStandardMaterial({ color: 0x47534a, roughness: 0.65 }), 'concrete');

  const wallMat = isMetro
    ? dress(new THREE.MeshStandardMaterial({ color: 0x676661, roughness: 0.96 }), 'concrete')
    : isMine
      ? dress(new THREE.MeshStandardMaterial({ color: 0x454039, roughness: 0.98 }), 'salt')
      : isCrypt
        ? dress(new THREE.MeshStandardMaterial({ color: 0x766e60, roughness: 0.96 }), 'stone', 1.3)
        : dress(new THREE.MeshStandardMaterial({ color: 0x7c7b72, roughness: 0.95 }), 'concrete');

  const ceilMat = isMetro
    ? dress(new THREE.MeshStandardMaterial({ color: 0x3f403e, roughness: 0.98 }), 'concrete')
    : isMine
      ? dress(new THREE.MeshStandardMaterial({ color: 0x2b2824, roughness: 0.99 }), 'salt')
      : isCrypt
        ? dress(new THREE.MeshStandardMaterial({ color: 0x514a40, roughness: 0.98 }), 'stone')
        : dress(new THREE.MeshStandardMaterial({ color: 0x4f504a, roughness: 0.98 }), 'concrete');

  const ribMat = isMine ? pal.woodDark : isCrypt ? pal.stoneDark : isBunker ? pal.steel : pal.concreteDark;
  const oliveWainscot = isBunker ? dress(new THREE.MeshStandardMaterial({ color: 0x535e4d, roughness: 0.62 }), 'plaster', 0.4) : null;
  const yellowStripe = new THREE.MeshStandardMaterial({ color: 0xc99c28, roughness: 0.65 });
  const hazardMat = dressPainted(new THREE.MeshStandardMaterial({ map: hazardTexture(1, 1), roughness: 0.62 }), 'metal');
  const saltCrystalMat = dress(
    new THREE.MeshStandardMaterial({ color: 0xe6f2f6, emissive: 0x2d4e5e, emissiveIntensity: 0.45, roughness: 0.2, metalness: 0.08, flatShading: true }),
    'salt',
    0.5,
  );
  const brineFloorMat = new THREE.MeshStandardMaterial({
    color: 0x246b68,
    emissive: 0x0d3638,
    emissiveIntensity: 0.4,
    roughness: 0.14,
    metalness: 0.15,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });
  const clayUrnMat = dress(new THREE.MeshStandardMaterial({ color: 0x9b6642, roughness: 0.82 }), 'plaster', 0.5);

  const lampColorHex = isBunker ? 0xd9f0e2 : isCrypt ? 0xffb35c : isMine ? 0xffbb66 : 0xffaa44;
  const lampGlow = glowMaterial(lampColorHex);
  const poolColorStr = isBunker
    ? 'rgba(190,235,210,0.42)'
    : isCrypt
      ? 'rgba(255,182,95,0.48)'
      : 'rgba(255,176,84,0.48)';
  const poolMat = new THREE.MeshBasicMaterial({
    map: radialGlowTexture(poolColorStr),
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  poolMat.toneMapped = false;

  // ---------------- 1. Prostokąty przechodnie (portal + segmenty + komory)
  const firstSeg = spec.segments[0];
  const portalH = firstSeg ? firstSeg.height : 4.0;
  const rects: WalkRect[] = [
    {
      x0: spec.portalX - spec.portalWidth / 2,
      x1: spec.portalX + spec.portalWidth / 2,
      z0: spec.portalZ,
      z1: spec.portalZ + 4,
      h: portalH,
      kind: 'portal',
    },
  ];
  const segRects: Array<{ seg: TunnelSegment; rect: WalkRect; horiz: boolean }> = [];
  for (const seg of spec.segments) {
    const hw = seg.width / 2;
    const horiz = Math.abs(seg.z1 - seg.z0) < 1e-4;
    let rect: WalkRect;
    if (horiz) {
      rect = {
        x0: Math.min(seg.x0, seg.x1) - hw,
        x1: Math.max(seg.x0, seg.x1) + hw,
        z0: seg.z0 - hw,
        z1: seg.z0 + hw,
        h: seg.height,
        kind: 'hseg',
      };
    } else {
      const maxZ = Math.max(seg.z0, seg.z1);
      const z1 = Math.abs(maxZ - spec.portalZ) < 0.05 ? spec.portalZ : Math.min(spec.portalZ, maxZ + hw);
      rect = {
        x0: seg.x0 - hw,
        x1: seg.x0 + hw,
        z0: Math.min(seg.z0, seg.z1) - hw,
        z1,
        h: seg.height,
        kind: 'vseg',
      };
    }
    rects.push(rect);
    segRects.push({ seg, rect, horiz });
  }
  const chamberRects: Array<{ ch: TunnelChamber; rect: WalkRect }> = [];
  for (const ch of spec.chambers) {
    const rect: WalkRect = {
      x0: ch.x - ch.w / 2,
      x1: ch.x + ch.w / 2,
      z0: ch.z - ch.d / 2,
      z1: ch.z + ch.d / 2,
      h: ch.height,
      kind: 'chamber',
    };
    rects.push(rect);
    chamberRects.push({ ch, rect });
  }

  const pointInWalkable = (x: number, z: number): boolean => {
    for (let i = 0; i < rects.length; i++) {
      const r = rects[i];
      if (x > r.x0 + 1e-4 && x < r.x1 - 1e-4 && z > r.z0 + 1e-4 && z < r.z1 - 1e-4) return true;
    }
    return false;
  };

  // ---------------- 2. Posadzki i stropy (stropy korytarzy przycinane przy wyższych komorach/korytarzach)
  for (const r of rects) {
    if (r.kind === 'portal') continue;
    const rw = r.x1 - r.x0;
    const rd = r.z1 - r.z0;
    const cx = (r.x0 + r.x1) / 2;
    const cz = (r.z0 + r.z1) / 2;
    const floorY = r.kind === 'chamber' ? 0.008 : r.kind === 'vseg' ? 0.004 : 0.0;
    planeMesh(b, floorMat, rw, rd, cx, floorY, cz, { rx: -Math.PI / 2 });

    if (r.kind === 'chamber') {
      planeMesh(b, ceilMat, rw + 0.08, rd + 0.08, cx, r.h, cz, { rx: Math.PI / 2 });
    } else if (r.kind === 'hseg') {
      const cuts: Array<[number, number]> = [];
      for (const other of rects) {
        if (other === r || other.kind === 'portal' || other.h <= r.h + 0.05) continue;
        if (other.z0 <= r.z0 + 0.05 && other.z1 >= r.z1 - 0.05) cuts.push([other.x0, other.x1]);
      }
      for (const [s0, s1] of subtractIntervals(r.x0, r.x1, cuts)) {
        planeMesh(b, ceilMat, s1 - s0 + 0.04, rd + 0.04, (s0 + s1) / 2, r.h, cz, { rx: Math.PI / 2 });
      }
    } else {
      const cuts: Array<[number, number]> = [];
      for (const other of rects) {
        if (other === r || other.kind === 'portal' || other.h <= r.h + 0.05) continue;
        if (other.x0 <= r.x0 + 0.05 && other.x1 >= r.x1 - 0.05) cuts.push([other.z0, other.z1]);
      }
      for (const [s0, s1] of subtractIntervals(r.z0, r.z1, cuts)) {
        planeMesh(b, ceilMat, rw + 0.04, s1 - s0 + 0.04, cx, r.h + 0.012, (s0 + s1) / 2, { rx: Math.PI / 2 });
      }
    }
  }

  // ---------------- 3. Ściany i kolizje wycinane z dokładnością do każdego otworu
  type WallSide = 'N' | 'S' | 'W' | 'E';
  const wallLines = new Map<string, { side: WallSide; coord: number; spans: Array<{ u0: number; u1: number; h: number }> }>();
  const addWallSpan = (side: WallSide, coord: number, u0: number, u1: number, h: number): void => {
    const key = `${side}:${Math.round(coord * 100)}`;
    let line = wallLines.get(key);
    if (!line) {
      line = { side, coord, spans: [] };
      wallLines.set(key, line);
    }
    line.spans.push({ u0, u1, h });
  };

  for (const A of rects) {
    if (A.kind === 'portal') continue;

    // Północ (z = A.z0, ściana na zewnątrz ku -Z)
    {
      const cuts: Array<[number, number]> = [];
      for (const B of rects) {
        if (B === A) continue;
        if (B.z0 < A.z0 - EPS && B.z1 >= A.z0 - EPS) {
          const ov0 = Math.max(A.x0, B.x0);
          const ov1 = Math.min(A.x1, B.x1);
          if (ov1 > ov0 + 0.04) {
            cuts.push([ov0, ov1]);
            if (A.h > B.h + 0.05) {
              box(b, wallMat, ov1 - ov0, A.h - B.h, WALL_T, (ov0 + ov1) / 2, B.h, A.z0 - WALL_T / 2);
            }
          }
        }
      }
      for (const [u0, u1] of subtractIntervals(A.x0, A.x1, cuts)) addWallSpan('N', A.z0, u0, u1, A.h);
    }

    // Południe (z = A.z1, ściana na zewnątrz ku +Z)
    {
      const cuts: Array<[number, number]> = [];
      for (const B of rects) {
        if (B === A) continue;
        if (B.z1 > A.z1 + EPS && B.z0 <= A.z1 + EPS) {
          const ov0 = Math.max(A.x0, B.x0);
          const ov1 = Math.min(A.x1, B.x1);
          if (ov1 > ov0 + 0.04) {
            cuts.push([ov0, ov1]);
            if (A.h > B.h + 0.05) {
              box(b, wallMat, ov1 - ov0, A.h - B.h, WALL_T, (ov0 + ov1) / 2, B.h, A.z1 + WALL_T / 2);
            }
          }
        }
      }
      for (const [u0, u1] of subtractIntervals(A.x0, A.x1, cuts)) addWallSpan('S', A.z1, u0, u1, A.h);
    }

    // Zachód (x = A.x0, ściana na zewnątrz ku -X)
    {
      const cuts: Array<[number, number]> = [];
      for (const B of rects) {
        if (B === A) continue;
        if (B.x0 < A.x0 - EPS && B.x1 >= A.x0 - EPS) {
          const ov0 = Math.max(A.z0, B.z0);
          const ov1 = Math.min(A.z1, B.z1);
          if (ov1 > ov0 + 0.04) {
            cuts.push([ov0, ov1]);
            if (A.h > B.h + 0.05) {
              box(b, wallMat, WALL_T, A.h - B.h, ov1 - ov0, A.x0 - WALL_T / 2, B.h, (ov0 + ov1) / 2);
            }
          }
        }
      }
      for (const [u0, u1] of subtractIntervals(A.z0, A.z1, cuts)) addWallSpan('W', A.x0, u0, u1, A.h);
    }

    // Wschód (x = A.x1, ściana na zewnątrz ku +X)
    {
      const cuts: Array<[number, number]> = [];
      for (const B of rects) {
        if (B === A) continue;
        if (B.x1 > A.x1 + EPS && B.x0 <= A.x1 + EPS) {
          const ov0 = Math.max(A.z0, B.z0);
          const ov1 = Math.min(A.z1, B.z1);
          if (ov1 > ov0 + 0.04) {
            cuts.push([ov0, ov1]);
            if (A.h > B.h + 0.05) {
              box(b, wallMat, WALL_T, A.h - B.h, ov1 - ov0, A.x1 + WALL_T / 2, B.h, (ov0 + ov1) / 2);
            }
          }
        }
      }
      for (const [u0, u1] of subtractIntervals(A.z0, A.z1, cuts)) addWallSpan('E', A.x1, u0, u1, A.h);
    }
  }

  for (const line of wallLines.values()) {
    const merged = mergeWallSpans(line.spans);
    for (const sp of merged) {
      if (line.side === 'N' || line.side === 'S') {
        const dir = line.side === 'N' ? -1 : 1;
        const ext0 = !pointInWalkable(sp.u0 - EPS, line.coord - dir * EPS) && !pointInWalkable(sp.u0 - EPS, line.coord + dir * EPS) ? WALL_T : 0;
        const ext1 = !pointInWalkable(sp.u1 + EPS, line.coord - dir * EPS) && !pointInWalkable(sp.u1 + EPS, line.coord + dir * EPS) ? WALL_T : 0;
        const x0 = sp.u0 - ext0;
        const x1 = sp.u1 + ext1;
        const z0 = Math.min(line.coord, line.coord + dir * WALL_T);
        const z1 = Math.max(line.coord, line.coord + dir * WALL_T);
        box(b, wallMat, x1 - x0, sp.h, WALL_T, (x0 + x1) / 2, 0, (z0 + z1) / 2);
        b.collider(x0, x1, z0, z1);
        if (oliveWainscot) {
          box(b, oliveWainscot, sp.u1 - sp.u0, 1.45, 0.03, (sp.u0 + sp.u1) / 2, 0, line.coord - dir * 0.02);
          box(b, yellowStripe, sp.u1 - sp.u0, 0.06, 0.035, (sp.u0 + sp.u1) / 2, 1.44, line.coord - dir * 0.022);
        }
      } else {
        const dir = line.side === 'W' ? -1 : 1;
        const z0 = sp.u0;
        const z1 = sp.u1;
        const x0 = Math.min(line.coord, line.coord + dir * WALL_T);
        const x1 = Math.max(line.coord, line.coord + dir * WALL_T);
        box(b, wallMat, WALL_T, sp.h, z1 - z0, (x0 + x1) / 2, 0, (z0 + z1) / 2);
        b.collider(x0, x1, z0, z1);
        if (oliveWainscot) {
          box(b, oliveWainscot, 0.03, 1.45, z1 - z0, line.coord - dir * 0.02, 0, (z0 + z1) / 2);
          box(b, yellowStripe, 0.035, 0.06, z1 - z0, line.coord - dir * 0.022, 1.44, (z0 + z1) / 2);
        }
      }
    }
  }

  // ---------------- 4. Obramowanie portalu wejściowego w północnej ścianie hali
  {
    const px = spec.portalX;
    const pz = spec.portalZ;
    const phw = spec.portalWidth / 2;
    const frameMat = isMine ? pal.woodDark : isCrypt ? pal.stone : isBunker ? pal.steel : pal.concreteDark;
    for (const s of [-1, 1]) {
      box(b, frameMat, 0.34, portalH + 0.15, 0.68, px + s * (phw + 0.17), 0, pz - 0.1);
    }
    box(b, frameMat, spec.portalWidth + 0.72, 0.34, 0.72, px, portalH - 0.12, pz - 0.1);
    const pTex = signTexture([spec.portalLabel], {
      w: 1024,
      h: 160,
      bg: isBunker ? '#22302b' : isCrypt ? '#261f18' : isMine ? '#221c16' : '#17362b',
      color: isBunker ? '#e8f0d8' : '#ffd88a',
      border: '#c79a3c',
      borderWidth: 8,
      font: isCrypt ? 'Georgia, serif' : 'Arial, sans-serif',
      noise: false,
    });
    paintSign(b, pTex, Math.min(spec.portalWidth + 0.6, 5.4), 0.72, px, portalH + 0.42, pz + 0.28, 0);
    planeMesh(b, poolMat, spec.portalWidth + 2.0, 4.4, px, 0.02, pz - 1.2, { rx: -Math.PI / 2 });
    pointLight(b, lampColorHex, 24, 15, px, portalH - 0.5, pz - 1.2, 2);
  }

  // ---------------- 5. Detale architektoniczne wzdłuż korytarzy (z pominięciem skrzyżowań i komór)
  const isClearCorridorPoint = (x: number, z: number, own: WalkRect): boolean => {
    const pad = 2.3;
    for (const r of rects) {
      if (r === own) continue;
      if (x >= r.x0 - pad && x <= r.x1 + pad && z >= r.z0 - pad && z <= r.z1 + pad) return false;
    }
    return true;
  };
  const isInsideChamber = (x: number, z: number): boolean => {
    for (const { rect } of chamberRects) {
      if (x >= rect.x0 - 0.4 && x <= rect.x1 + 0.4 && z >= rect.z0 - 0.4 && z <= rect.z1 + 0.4) return true;
    }
    return false;
  };

  const crystalMats: THREE.Matrix4[] = [];
  const urnMats: THREE.Matrix4[] = [];
  const ribSpacing = isMine ? 4.5 : isCrypt ? 5.0 : isBunker ? 5.5 : 6.0;

  for (const { seg, rect, horiz } of segRects) {
    const len = Math.hypot(seg.x1 - seg.x0, seg.z1 - seg.z0);
    const dx = len > 0 ? (seg.x1 - seg.x0) / len : 0;
    const dz = len > 0 ? (seg.z1 - seg.z0) / len : 0;
    const hw = seg.width / 2;
    const h = seg.height;

    // Górnicze szyny wąskotorowe po podłodze (y <= 0.12 — brak kolizji)
    if (isMine) {
      const steps = Math.max(2, Math.floor(len / 1.1));
      for (let i = 1; i < steps; i++) {
        const t = i / steps;
        const px = seg.x0 + dx * len * t;
        const pz = seg.z0 + dz * len * t;
        if (isInsideChamber(px, pz)) continue;
        if (horiz) box(b, pal.woodDark, 0.16, 0.05, 1.28, px, 0.008, pz);
        else box(b, pal.woodDark, 1.28, 0.05, 0.16, px, 0.008, pz);
      }
      for (const s of [-0.44, 0.44]) {
        if (horiz) {
          box(b, pal.rustDark, len, 0.06, 0.07, (seg.x0 + seg.x1) / 2, 0.05, seg.z0 + s);
        } else {
          box(b, pal.rustDark, 0.07, 0.06, len, seg.x0 + s, 0.05, (seg.z0 + seg.z1) / 2);
        }
      }
    }

    // Podstropowe rury i koryta kablowe (y >= h - 0.55 > 3.0 — brak kolizji)
    if (isMetro || isBunker) {
      const pipeY = h - 0.42;
      const pipeOff = hw - 0.34;
      if (horiz) {
        cyl(b, isMetro ? pal.rust : pal.steel, 0.09, 0.09, len, (seg.x0 + seg.x1) / 2, pipeY - len / 2, seg.z0 - pipeOff, { seg: 8, rz: Math.PI / 2 });
        cyl(b, isMetro ? pal.copper : pal.ironDark, 0.06, 0.06, len, (seg.x0 + seg.x1) / 2, pipeY - 0.22 - len / 2, seg.z0 + pipeOff, { seg: 6, rz: Math.PI / 2 });
      } else {
        cyl(b, isMetro ? pal.rust : pal.steel, 0.09, 0.09, len, seg.x0 - pipeOff, pipeY - len / 2, (seg.z0 + seg.z1) / 2, { seg: 8, rx: Math.PI / 2 });
        cyl(b, isMetro ? pal.copper : pal.ironDark, 0.06, 0.06, len, seg.x0 + pipeOff, pipeY - 0.22 - len / 2, (seg.z0 + seg.z1) / 2, { seg: 6, rx: Math.PI / 2 });
      }
    }

    // Powtarzalne żebra / stemple / filary + oprawy oświetleniowe
    const count = Math.floor(len / ribSpacing);
    for (let i = 1; i < count; i++) {
      const dist = i * ribSpacing;
      const px = seg.x0 + dx * dist;
      const pz = seg.z0 + dz * dist;
      if (!isClearCorridorPoint(px, pz, rect)) continue;

      const ribDepth = 0.2;
      const ribW = isMine ? 0.26 : isCrypt ? 0.32 : 0.24;
      for (const s of [-1, 1]) {
        if (horiz) {
          box(b, ribMat, ribW, h - 0.18, ribDepth, px, 0, pz + s * (hw - ribDepth / 2));
        } else {
          box(b, ribMat, ribDepth, h - 0.18, ribW, px + s * (hw - ribDepth / 2), 0, pz);
        }
      }
      // Belka stropowa
      if (horiz) box(b, ribMat, ribW + 0.04, 0.28, seg.width, px, h - 0.28, pz);
      else box(b, ribMat, seg.width, 0.28, ribW + 0.04, px, h - 0.28, pz);

      // Co drugie przęsło: lampa emisji + krąg światła na podłodze (0 dodatkowych PointLightów!)
      if (i % 2 === 1) {
        if (isBunker) {
          box(b, pal.enamelWhite, horiz ? 1.4 : 0.28, 0.07, horiz ? 0.28 : 1.4, px, h - 0.1, pz);
          box(b, lampGlow, horiz ? 1.25 : 0.16, 0.04, horiz ? 0.16 : 1.25, px, h - 0.14, pz);
        } else if (isCrypt) {
          for (const s of [-1, 1]) {
            const lx = horiz ? px : px + s * (hw - 0.16);
            const lz = horiz ? pz + s * (hw - 0.16) : pz;
            box(b, pal.ironDark, 0.14, 0.08, 0.14, lx, 2.05, lz);
            cyl(b, pal.paper, 0.035, 0.035, 0.2, lx, 2.13, lz, { seg: 8 });
            sphere(b, lampGlow, 0.06, lx, 2.38, lz, 0.8, 1.4, 0.8, { seg: 8 });
          }
        } else {
          box(b, pal.ironDark, 0.32, 0.12, 0.32, px, h - 0.34, pz);
          sphere(b, lampGlow, 0.16, px, h - 0.36, pz, 1, 0.65, 1, { seg: 10 });
        }
        planeMesh(b, poolMat, seg.width * 1.15, seg.width * 1.15, px, 0.016, pz, { rx: -Math.PI / 2 });
      }

      // Kryształy przy ścianach (mine) albo półki z urnami (crypt)
      if (isMine && i % 2 === 0) {
        const s = i % 4 === 0 ? 1 : -1;
        const cx = horiz ? px + (rnd() - 0.5) * 0.6 : px + s * (hw - 0.18);
        const cz = horiz ? pz + s * (hw - 0.18) : pz + (rnd() - 0.5) * 0.6;
        const sc = 0.38 + rnd() * 0.35;
        crystalMats.push(matrixAt(cx, sc * 0.55, cz, rnd() * 6.28, sc * 0.38, sc * 1.1, sc * 0.38, (rnd() - 0.5) * 0.3, (rnd() - 0.5) * 0.3));
      } else if (isCrypt) {
        for (const s of [-1, 1]) {
          const ux = horiz ? px + 2.2 : px + s * (hw - 0.14);
          const uz = horiz ? pz + s * (hw - 0.14) : pz + 2.2;
          if (!isClearCorridorPoint(ux, uz, rect)) continue;
          if (horiz) box(b, pal.stone, 0.72, 0.07, 0.24, ux, 1.48, uz);
          else box(b, pal.stone, 0.24, 0.07, 0.72, ux, 1.48, uz);
          urnMats.push(matrixAt(ux, 1.56, uz, rnd() * 6, 0.85));
        }
      }
    }
  }

  // ---------------- 6. Charakterystyczne komory docelowe + strategiczne PointLighty (max ~6–8)
  const bunkerBlinkers: Array<[number, number, number]> = [];
  for (const { ch } of chamberRects) {
    // Ozdobny strop i światło centralne komory
    const chLightColor =
      ch.kind === 'flooded'
        ? 0x6cd8c8
        : ch.kind === 'crystal_vault' || ch.kind === 'salt_cavern'
          ? 0x7fd4ea
          : ch.kind === 'isolation'
            ? 0xd6ecd8
            : ch.kind === 'generator'
              ? 0xffb252
              : lampColorHex;
    const chIntensity = ch.w >= 18 ? 48 : ch.w >= 14 ? 34 : 24;
    const chDist = Math.max(ch.w, ch.d) * 1.15 + 6;
    pointLight(b, chLightColor, chIntensity, chDist, ch.x, ch.height - 0.9, ch.z, 2);
    planeMesh(b, poolMat, ch.w * 0.65, ch.d * 0.65, ch.x, 0.02, ch.z, { rx: -Math.PI / 2 });

    // Belki stropowe komory
    for (const off of [-ch.d * 0.28, ch.d * 0.28]) {
      box(b, ribMat, ch.w, 0.34, 0.36, ch.x, ch.height - 0.34, ch.z + off);
    }

    // Detale zależne od rodzaju komory
    if (ch.kind === 'metro_node') {
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const px = ch.x + sx * (ch.w / 2 - 2.0);
          const pz = ch.z + sz * (ch.d / 2 - 2.0);
          box(b, pal.concreteDark, 0.9, ch.height, 0.9, px, 0, pz);
          box(b, yellowStripe, 0.94, 0.14, 0.94, px, 1.35, pz);
          b.colliderAt(px, pz, 0.95, 0.95);
        }
      }
      box(b, pal.ironDark, 3.8, 0.14, 0.8, ch.x, ch.height - 0.5, ch.z);
      box(b, lampGlow, 3.4, 0.06, 0.5, ch.x, ch.height - 0.56, ch.z);
    } else if (ch.kind === 'junction') {
      if (isMetro) {
        // Galeria nad Szybem — centralny szyb otoczony barierką BHP (szerokie obejście ze wszystkich 4 stron!)
        box(b, pal.black, 3.4, 0.06, 3.4, ch.x, 0.01, ch.z);
        box(b, hazardMat, 3.9, 0.12, 3.9, ch.x, 0.02, ch.z);
        for (const s of [-1, 1]) {
          box(b, yellowStripe, 3.8, 0.07, 0.07, ch.x, 1.02, ch.z + s * 1.9);
          box(b, yellowStripe, 0.07, 0.07, 3.8, ch.x + s * 1.9, 1.02, ch.z);
          for (const e of [-1.85, 0, 1.85]) {
            box(b, pal.ironDark, 0.08, 1.05, 0.08, ch.x + e, 0, ch.z + s * 1.9);
            box(b, pal.ironDark, 0.08, 1.05, 0.08, ch.x + s * 1.9, 0, ch.z + e);
          }
        }
        b.colliderAt(ch.x, ch.z, 3.9, 3.9);
      } else if (isMine) {
        // Rozjazd / Szyb Wentylacyjny: obrotnica wózków w posadzce + skrzynie w narożniku
        cyl(b, pal.iron, 1.7, 1.7, 0.06, ch.x, 0.01, ch.z, { seg: 20 });
        box(b, pal.wood, 1.1, 0.7, 0.9, ch.x + ch.w / 2 - 1.4, 0, ch.z + ch.d / 2 - 1.4);
        b.colliderAt(ch.x + ch.w / 2 - 1.4, ch.z + ch.d / 2 - 1.4, 1.2, 1.0);
      } else if (isCrypt) {
        // Skrzyżowanie Transeptu: kamienna rozeta + podwieszona kadzielnica
        cyl(b, pal.stoneDark, 1.9, 1.9, 0.04, ch.x, 0.01, ch.z, { seg: 24 });
        cyl(b, pal.brassDark, 0.02, 0.02, 1.8, ch.x, ch.height - 1.8, ch.z, { seg: 6 });
        cyl(b, pal.brass, 0.16, 0.24, 0.34, ch.x, ch.height - 2.1, ch.z, { seg: 12 });
        sphere(b, lampGlow, 0.1, ch.x, ch.height - 1.95, ch.z, 1.2, 0.6, 1.2, { seg: 8 });
      } else if (isBunker) {
        // Śluza Dekontaminacyjna: pasy BHP na posadzce + natryski pod stropem
        for (const s of [-1, 1]) {
          box(b, hazardMat, ch.w - 1.6, 0.012, 0.34, ch.x, 0.012, ch.z + s * (ch.d / 2 - 0.8));
          cyl(b, pal.steelLight, 0.14, 0.18, 0.14, ch.x + s * 2.2, ch.height - 0.36, ch.z, { seg: 12 });
        }
        bunkerBlinkers.push([ch.x - 4.7, 2.1, ch.z - 2.5], [ch.x + 4.7, 2.1, ch.z - 2.5]);
      }
    } else if (ch.kind === 'flooded') {
      // Sektor A: płytka solanka na całej posadzce (przechodnia!) + zawory drenażowe przy ścianie
      planeMesh(b, brineFloorMat, ch.w - 0.2, ch.d - 0.2, ch.x, 0.055, ch.z, { rx: -Math.PI / 2 });
      const wallX = ch.x + ch.w / 2 - 0.7;
      for (const oz of [-2.4, 0, 2.4]) {
        cyl(b, pal.rust, 0.22, 0.22, ch.height - 0.5, wallX, 0, ch.z + oz, { seg: 12 });
        cyl(b, pal.velvetRed, 0.34, 0.34, 0.06, wallX - 0.26, 1.35, ch.z + oz, { seg: 14, rz: Math.PI / 2 });
      }
      b.collider(wallX - 0.4, ch.x + ch.w / 2, ch.z - 3.0, ch.z + 3.0);
    } else if (ch.kind === 'generator') {
      if (isBunker) {
        // Serwerownia Taśm 1979: szafy przy wschodniej ścianie (brak korytarza na wschód) + dwie wyspy
        for (let i = 0; i < 6; i++) {
          const rz = ch.z - 4.2 + i * 1.68;
          const rx = ch.x + ch.w / 2 - 0.8;
          box(b, pal.steel, 0.9, 2.35, 1.3, rx, 0, rz);
          box(b, pal.ironDark, 0.08, 1.8, 1.05, rx - 0.45, 0.3, rz);
          bunkerBlinkers.push([rx - 0.5, 1.85, rz - 0.25], [rx - 0.5, 1.85, rz + 0.25]);
        }
        b.collider(ch.x + ch.w / 2 - 1.35, ch.x + ch.w / 2, ch.z - 5.0, ch.z + 5.0);
        for (const sz of [-2.6, 2.6]) {
          box(b, pal.steel, 2.8, 2.2, 1.1, ch.x + 1.4, 0, ch.z + sz);
          bunkerBlinkers.push([ch.x + 0.4, 1.75, ch.z + sz + 0.58], [ch.x + 2.2, 1.75, ch.z + sz - 0.58]);
          b.colliderAt(ch.x + 1.4, ch.z + sz, 2.9, 1.2);
        }
      } else {
        // Agregatownia / Transformatornia M-47: potężny agregat diesla w centrum (szerokie obejście)
        const gw = ch.w >= 14 ? 4.4 : 3.2;
        const gd = ch.d >= 14 ? 2.2 : 1.8;
        const gx = ch.x;
        const gz = ch.w >= 14 ? ch.z : ch.z - 2.2;
        box(b, pal.concreteDark, gw + 0.5, 0.26, gd + 0.5, gx, 0, gz);
        box(b, pal.tinBlueDark, gw, 1.85, gd, gx, 0.26, gz);
        box(b, pal.copper, gw * 0.42, 1.15, gd + 0.14, gx - gw * 0.2, 0.65, gz);
        cyl(b, pal.rustDark, 0.22, 0.26, ch.height - 2.1, gx + gw * 0.28, 2.1, gz, { seg: 12 });
        box(b, hazardMat, gw + 0.6, 0.02, 0.24, gx, 0.018, gz + gd / 2 + 0.45);
        box(b, hazardMat, gw + 0.6, 0.02, 0.24, gx, 0.018, gz - gd / 2 - 0.45);
        bunkerBlinkers.push([gx - gw * 0.45, 1.75, gz + gd / 2 + 0.06], [gx + gw * 0.45, 1.75, gz + gd / 2 + 0.06]);
        b.colliderAt(gx, gz, gw + 0.6, gd + 0.6);
      }
    } else if (ch.kind === 'salt_cavern') {
      if (isMetro) {
        // GŁĘBOKI KRĄG SOLNY (24×24 m): krąg 8 kolumn kryształowych + centralny obelisk solny
        const ringR = 7.8;
        for (let i = 0; i < 8; i++) {
          const a = ((i + 0.5) / 8) * Math.PI * 2;
          const px = ch.x + Math.cos(a) * ringR;
          const pz = ch.z + Math.sin(a) * ringR;
          const ph = 4.6 + (i % 3) * 1.1;
          cyl(b, saltCrystalMat, 0.42, 0.85, ph, px, 0, pz, { seg: 6 });
          b.colliderAt(px, pz, 1.5, 1.5);
        }
        // Centralny obelisk i piedestał
        cyl(b, pal.stoneDark, 2.2, 2.6, 0.42, ch.x, 0, ch.z, { seg: 8 });
        cyl(b, saltCrystalMat, 0.18, 1.15, 6.2, ch.x, 0.42, ch.z, { seg: 6 });
        b.colliderAt(ch.x, ch.z, 2.8, 2.8);
        pointLight(b, 0xffc46a, 28, 16, ch.x, 3.2, ch.z + 3.2, 2);
      } else {
        // Przodek Zachodni (szacht_solny): żyła solna i wagonik przy zachodniej ścianie (brak korytarza na zachód)
        const wx = ch.x - ch.w / 2 + 1.2;
        for (let i = 0; i < 6; i++) {
          const oz = -3.8 + i * 1.5;
          const sc = 0.9 + rnd() * 0.8;
          crystalMats.push(matrixAt(wx, sc * 0.9, ch.z + oz, rnd() * 6, sc * 0.45, sc * 1.8, sc * 0.45, 0.25, -0.35));
        }
        b.collider(ch.x - ch.w / 2, wx + 1.0, ch.z - 4.4, ch.z + 4.4);
      }
    } else if (ch.kind === 'crystal_vault') {
      // KOMORA WIELKICH KRYSZTAŁÓW (-40 m): monumentalna iglica solna w centrum + pierścień kryształów przy ścianach
      cyl(b, pal.stoneDark, 2.3, 2.7, 0.4, ch.x, 0, ch.z, { seg: 8 });
      cyl(b, saltCrystalMat, 0.24, 1.45, 6.4, ch.x, 0.4, ch.z, { seg: 6 });
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        cyl(b, saltCrystalMat, 0.12, 0.58, 3.2 + (i % 2) * 1.1, ch.x + Math.cos(a) * 1.25, 0.3, ch.z + Math.sin(a) * 1.25, {
          seg: 6,
          rx: Math.sin(a) * 0.36,
          rz: -Math.cos(a) * 0.36,
        });
      }
      b.colliderAt(ch.x, ch.z, 3.4, 3.4);
      // Dodatkowe ciepłe światło kontrastowe na kryształach
      pointLight(b, 0xffc168, 24, 16, ch.x, 3.4, ch.z + 4.0, 2);
      // Kryształy przy północnej ścianie komory
      for (let i = -3; i <= 3; i++) {
        const sc = 1.1 + Math.abs(i % 2) * 0.5;
        crystalMats.push(matrixAt(ch.x + i * 2.1, sc * 0.8, ch.z - ch.d / 2 + 0.9, i * 0.9, sc * 0.45, sc * 1.7, sc * 0.45, 0.25, 0));
      }
    } else if (ch.kind === 'ossuary') {
      if (ch.w >= 15) {
        // KAPLICA PUSTEJ URNY (1947): ołtarz z jedną wielką pustą urną przy północnej ścianie
        const az = ch.z - ch.d / 2 + 2.6;
        box(b, pal.stoneDark, 5.2, 0.22, 2.6, ch.x, 0, az);
        box(b, pal.stone, 3.2, 0.96, 1.1, ch.x, 0.22, az - 0.2);
        box(b, pal.velvetDark, 1.0, 0.04, 1.16, ch.x, 1.18, az - 0.2);
        // Wielka pusta urna (1947)
        cyl(b, clayUrnMat, 0.36, 0.22, 0.88, ch.x, 1.22, az - 0.2, { seg: 16 });
        meshAt(b, new THREE.TorusGeometry(0.32, 0.035, 8, 20), glowMaterial(0xffb85c), ch.x, 2.08, az - 0.2, { rx: Math.PI / 2 });
        const plaqueTex = signTexture(
          ['KAPLICA PUSTEJ URNY · 1947', '„Ostatnie imię nie zostało wpisane”'],
          { w: 768, h: 192, bg: '#261f18', color: '#ebd9b2', border: '#a3894c', borderWidth: 8 },
        );
        paintSign(b, plaqueTex, 3.4, 0.86, ch.x, 3.1, ch.z - ch.d / 2 + 0.14, 0);
        for (const ox of [-1.25, -0.85, 0.85, 1.25]) {
          const c = addCandle(b, pal, ch.x + ox, 1.22, az + 0.15, 0.24, 0.036);
          c.flame.userData.live = true;
        }
        b.colliderAt(ch.x, az, 5.2, 2.6);
      } else {
        // Boczne kaplice katakumb: regały z urnami przy zewnętrznej ścianie (bez korytarza)
        const side = ch.x < 0 ? -1 : 1;
        const wx = ch.x + side * (ch.w / 2 - 0.55);
        box(b, pal.stoneDark, 0.75, 2.8, 7.6, wx, 0, ch.z);
        for (let r = 0; r < 3; r++) {
          for (let i = 0; i < 7; i++) {
            urnMats.push(matrixAt(wx - side * 0.28, 0.55 + r * 0.85, ch.z - 3.0 + i * 1.0, 0, 0.9));
          }
        }
        b.colliderAt(wx, ch.z, 0.9, 7.8);
      }
    } else if (ch.kind === 'isolation') {
      if (ch.w >= 15) {
        // IZOLATKA 1979 / KOMORA ODSŁUCHU: łóżko szpitalne + stół odsłuchowy + przeszklona kabina obserwacyjna
        addHospitalBed(b, pal, pal.fabric, ch.x - 4.4, ch.z - 4.2, false);
        addTable(b, pal, ch.x, ch.z - 3.6, 2.4, 1.1, 0.75, pal.woodMid, pal.woodDark);
        addChair(b, pal, ch.x, ch.z - 2.3, Math.PI, pal.fabric);
        // Szpulowiec odsłuchowy na stole
        box(b, pal.steel, 0.9, 0.24, 0.55, ch.x, 0.82, ch.z - 3.6);
        for (const s of [-0.24, 0.24]) cyl(b, pal.chrome, 0.16, 0.16, 0.04, ch.x + s, 1.06, ch.z - 3.6, { seg: 14 });
        // Narożna kabina z szybą w NE rogu komory
        const bx = ch.x + 5.2;
        const bz = ch.z - 4.5;
        box(b, pal.concreteDark, 4.4, 0.95, 0.18, bx, 0, bz + 2.0);
        box(b, pal.concreteDark, 0.18, 0.95, 4.0, bx - 2.2, 0, bz);
        const obsGlass = partitionGlass(0xa8d4c8, 0.18);
        planeMesh(b, obsGlass, 4.4, 1.9, bx, 1.9, bz + 2.0);
        planeMesh(b, obsGlass, 4.0, 1.9, bx - 2.2, 1.9, bz, { ry: Math.PI / 2 });
        b.collider(bx - 2.3, ch.x + ch.w / 2, ch.z - ch.d / 2, bz + 2.1);
        const isoSign = signTexture(['ODSŁUCH 1979 · IZOLATKA'], { w: 512, h: 96, bg: '#5a130c', color: '#ffd8a4', font: 'Arial, sans-serif', noise: false });
        paintSign(b, isoSign, 2.4, 0.45, ch.x, 3.2, ch.z - ch.d / 2 + 0.12, 0);
        bunkerBlinkers.push([ch.x - 1.3, 3.2, ch.z - ch.d / 2 + 0.14], [ch.x + 1.3, 3.2, ch.z - ch.d / 2 + 0.14]);
      } else {
        // Sala Obserwacyjna Makiety: podświetlany stół z makietą doliny w centrum (szerokie obejście)
        addTable(b, pal, ch.x, ch.z, 3.2, 2.0, 0.82, pal.steel, pal.ironDark);
        planeMesh(b, glowMaterial(0x52c4b4, 0.85), 2.8, 1.6, ch.x, 0.905, ch.z, { rx: -Math.PI / 2 });
        box(b, pal.salt, 0.6, 0.25, 0.5, ch.x - 0.6, 0.91, ch.z - 0.2);
        box(b, pal.salt, 0.5, 0.32, 0.4, ch.x + 0.5, 0.91, ch.z + 0.2);
        bunkerBlinkers.push([ch.x - 1.4, 0.94, ch.z + 0.85], [ch.x + 1.4, 0.94, ch.z - 0.85]);
      }
    }
  }

  // Instancjonowane kryształy, urny i kontrolki bunkra
  if (crystalMats.length > 0) {
    instanced(b, new THREE.OctahedronGeometry(1, 0), saltCrystalMat, crystalMats);
  }
  if (urnMats.length > 0) {
    const urnGeo = new THREE.CylinderGeometry(0.16, 0.11, 0.44, 12);
    urnGeo.translate(0, 0.22, 0);
    instanced(b, urnGeo, clayUrnMat, urnMats);
  }
  if (bunkerBlinkers.length > 0) {
    addBlinkers(b, bunkerBlinkers, 0.04);
  }

  // ---------------- 7. Czytelne tabliczki kierunkowe (podwieszone wysoko na y = 2.65, zero kolizji!)
  const signBg = isBunker ? '#1d2d28' : isCrypt ? '#261e17' : isMine ? '#241c14' : '#142623';
  const signFg = isBunker ? '#e8f0d4' : '#ffdb8c';
  const signBorder = isBunker ? '#c99c28' : '#b88e3d';
  for (const s of spec.signs) {
    const sw = 2.6;
    const sh = s.lines.length > 1 ? 0.72 : 0.48;
    const sy = 2.68;
    const tex = signTexture(s.lines, {
      w: 768,
      h: Math.round((768 * sh) / sw),
      bg: signBg,
      color: signFg,
      border: signBorder,
      borderWidth: 8,
      font: isCrypt ? 'Georgia, serif' : 'Arial, sans-serif',
      noise: false,
    });
    const g = new THREE.Group();
    g.position.set(s.x, sy, s.z);
    g.rotation.y = s.ry;
    b.add(g);
    box(b, pal.ironDark, sw + 0.1, sh + 0.1, 0.08, 0, -(sh + 0.1) / 2, -0.05, { parent: g });
    paintSign(b, tex, sw, sh, 0, 0, 0.01, 0, g);
    // Cienkie pręty mocujące do stropu (y >= 3.0 — ponad pasmem kolizji)
    for (const ex of [-sw * 0.38, sw * 0.38]) {
      cyl(b, pal.ironDark, 0.016, 0.016, 1.1, ex, sh / 2, -0.04, { seg: 5, parent: g });
    }
  }
}

/* -------------------------------------------------------------------------- */
/*  Entry point                                                               */
/* -------------------------------------------------------------------------- */

export function buildInteriorScene(def: InteriorDef): InteriorSceneHandle {
  // pięć wnętrz stolicy ma własne sceny (CapitalInteriors.ts)
  const handle = buildCapitalInterior(def) ?? buildTheme(def);
  finishSurfaces(handle.group);
  return handle;
}

function buildTheme(def: InteriorDef): InteriorSceneHandle {
  switch (def.theme) {
    case 'house':
      return buildHouse(def);
    case 'church':
      return buildChurch(def);
    case 'cinema':
      return buildCinema(def);
    case 'prison':
      return buildPrison(def);
    case 'station':
      return buildStation(def);
    case 'police':
      return buildPolice(def);
    case 'lighthouse':
      return buildLighthouse(def);
    case 'sunken_church':
      return buildSunkenChurch(def);
    case 'pharmacy':
      return buildPharmacy(def);
    case 'salt_mine':
      return buildSaltMine(def);
    case 'mail_wagon':
      return buildMailWagon(def);
    case 'cathedral_crypt':
      return buildCathedralCrypt(def);
    case 'bunker_archive':
      return buildBunkerArchive(def);
    case 'town_hall':
      return buildTownHall(def);
    case 'sanatorium':
      return buildSanatorium(def);
    case 'power_plant':
      return buildPowerPlant(def);
    case 'radar_ops':
      return buildRadarOps(def);
    case 'underground_city':
      return buildUndergroundCity(def);
    case 'giant_mine':
      return buildGiantMine(def);
    default:
      return buildHouse(def);
  }
}
