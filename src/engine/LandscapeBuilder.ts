/**
 * LandscapeBuilder.ts — zieleń i woda województwa: drzewa w trzech poziomach szczegółów
 * (kafle 500 m, budowane po kawałku), łany i łąka wokół gracza, rzeka, strumienie, stawy,
 * mosty, pomosty, kapliczki, osiedle i ogródki przy lotnisku oraz drobiazgi na płycie.
 */

import { inCity } from '../data/cityStreets';
import * as THREE from 'three';
import { arrival, rushNow } from './arrival';
import { freshPrints, trodden } from './footprints';
import { path } from './placeProps';
import { weatherMaterial } from './weathering';
import { GROUND, type CollisionWorld, type LiveBox, type Shape } from './Collision';
import { ATMOSPHERE, applyAtmosphere } from './Shaders';
import { getTerrainHeight } from './Terrain';
import { massifCover } from './massifTerrain';
import { mountainCover } from './MountainZoneBuilder';
import { highwayCover } from './HighwayZoneBuilder';
import { makeLog, makeRock, makeTuft, valleyTurf } from './SceneBuilder';
import { makeGrassTuft, makeReeds, makeTwigs } from './ProceduralTextures';
import { Kit, blob, merge, paint, textPlane, type Sign } from './wildKit';
import { Skin } from './weathering';
import { RIVER_LINE, ROAD_HALF, ROAD_LINES, clamp, heathAt, lakeLevelOf, pointInPoly, hash2, inWildForest, lerp, nearPond, noise, smooth, streamDistance, wildReserved } from './wildTerrain';
import {
  LAND_ALLOTMENTS, LAND_AVENUES, LAND_DITCHES, LAND_HOUSES, LAND_SHRINES, type WoodKind,
} from '../data/landscape';
import { WILD_LAKES, WILD_PLACES } from '../data/wildlands';
import { AIRPORT_Y, airportReserved, inAirport } from '../data/airport';
import {
  DECK_END, DECK_RAMP, FARM_BRIDGES, FARM_TRACK_HALF, farmTrack, PONDS, WATERS, WATER_HALF, approachZone, landDeck, landMask, nearFlow, nearKeep, plotAt, pondDist, prepareLand, riverDist, roadEdge, standingCrop, waterEdge, woodAt, urbanGap } from './landTerrain';
import { coastX, seaTownGap } from './SeaBuilder';
import { cityLawn } from './cityLawn';
import { cityY } from './uplands';
import { flowGeometry, inlandWater, lakeGeometry } from './InlandWater';
import { townPaved } from './SeasidePlan';
import { villageStreetDist } from '../data/villages';
import { PROVINCE_VILLAGES, provinceHills } from './CapitalWorldBuilder';
import { BUSH_TINT, FAR_TINT, GROUP, GROUPS, LEAF_TINT, TRUNK, V, leafMaterial, treeKit, ranged, underwood, type Quality, type Range } from './landTrees';

/** Strefy ręczne (masyw, góra Szyb-7, autostrada): 0 poza nimi, −1 miejsce zajęte, 1 las, 2 hala. */
const zoneCover = (x: number, z: number, y: number): number => massifCover(x, z, y) || mountainCover(x, z, y) || highwayCover(x, z);

const CELL = 500;
const CELL_RADIUS = 2;
const HALF = 15000;
/** klucz kafla runa i trawy */
const ckey = (i: number, j: number): number => (i + 2000) * 5000 + (j + 2000);
/** Trawniki wsi: cała wieś poza drogą i placem przy studni. */
const villageLawn = (x: number, z: number): boolean => PROVINCE_VILLAGES.some((v) => (x - v.x) ** 2 + (z - v.z) ** 2 < 125 ** 2 && villageStreetDist(v, x - v.x, z - v.z) > 3.9);
/** Miejsca, w których między budynkami rośnie zwykła trawa (reszta to baseny, pasy i wyrobiska). */
const GRASSY = WILD_PLACES.filter((p) => !['poligon', 'kamieniolom'].includes(p.kind));
const placeLawn = (x: number, z: number): boolean => GRASSY.some((p) => (x - p.x) ** 2 + (z - p.z) ** 2 < (p.r + 90) ** 2);
/** Dokąd sięga gęsta trawa z geometrii. */
const bladeReach = (q: Quality): number => (q.dense >= 1 ? 27 : q.dense >= 0.8 ? 20 : 14);
/** Cały kwadrat (x0, z0, bok) leży w zabudowie miasta. */
const urbanSquare = (x0: number, z0: number, side: number): boolean => {
  for (let i = 0; i <= 5; i++) for (let j = 0; j <= 5; j++) if (urbanGap(x0 + (i * side) / 5, z0 + (j * side) / 5) > 0) return false;
  return true;
};


/** Kępka kilkunastu wygiętych źdźbeł na kole o średnicy ok. 0,9 m; u nasady ciemne, na czubku jasne. */
function makeBlades(): THREE.BufferGeometry {
  const pos: number[] = [], col: number[] = [], nor: number[] = [], uv: number[] = [], sway: number[] = [];
  let s = 77;
  const r = (): number => ((s = (s * 48271) % 2147483647) - 1) / 2147483646;
  const tones = [[0.15, 0.20, 0.05], [0.19, 0.225, 0.065], [0.12, 0.17, 0.045], [0.30, 0.27, 0.11]];
  for (let i = 0; i < 17; i++) {
    const a = r() * 6.283, d = Math.sqrt(r()) * 0.46;
    const x = Math.cos(a) * d, z = Math.sin(a) * d;
    const f = r() * 6.283, w = 0.013 + r() * 0.012, h = 0.17 + r() * 0.23, bend = 0.04 + r() * 0.13;
    const sx = Math.cos(f) * w, sz = Math.sin(f) * w;
    const bx = -Math.sin(f) * bend, bz = Math.cos(f) * bend;
    const t = tones[Math.floor(r() * 3.35)];
    const at = (k: number, side: number): [number, number, number] => [x + bx * k * k + sx * side, h * k * (1 - 0.12 * k), z + bz * k * k + sz * side];
    const quad = [at(0, -1), at(0, 1), at(0.55, 0.8), at(0, -1), at(0.55, 0.8), at(0.55, -0.8), at(0.55, -0.8), at(0.55, 0.8), at(1, 0)];
    const ks = [0, 0, 0.55, 0, 0.55, 0.55, 0.55, 0.55, 1];
    quad.forEach((p, n) => {
      pos.push(...p);
      nor.push(bx * 1.5, 1, bz * 1.5);
      uv.push(0.5, ks[n]);
      sway.push(ks[n] * ks[n]);
      const l = 0.62 + ks[n] * 0.62;
      col.push(t[0] * l, t[1] * l, t[2] * l);
    });
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aSway', new THREE.Float32BufferAttribute(sway, 1));
  g.normalizeNormals();
  return g;
}

// ── tekstury runa i upraw ──

function plantTexture(seed: number, draw: (g: CanvasRenderingContext2D, r: () => number) => void, matte: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  let s = seed;
  const r = (): number => ((s = (s * 48271) % 2147483647) - 1) / 2147483646;
  g.lineCap = 'round';
  draw(g, r);
  // tło w kolorze liści (alfa prawie zero), żeby mipmapy nie ciemniały
  g.globalCompositeOperation = 'destination-over';
  g.globalAlpha = 0.02;
  g.fillStyle = matte;
  g.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

const stroke = (g: CanvasRenderingContext2D, w: number, col: string, x0: number, y0: number, mx: number, my: number, x1: number, y1: number): void => {
  g.strokeStyle = col;
  g.lineWidth = w;
  g.beginPath();
  g.moveTo(x0, y0);
  g.quadraticCurveTo(mx, my, x1, y1);
  g.stroke();
};
const dot = (g: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, col: string, a = 0): void => {
  g.fillStyle = col;
  g.beginPath();
  g.ellipse(x, y, rx, ry, a, 0, Math.PI * 2);
  g.fill();
};

const wheatTex = (): THREE.CanvasTexture => plantTexture(11, (g, r) => {
  for (let i = 0; i < 70; i++) {
    const x = 14 + r() * 228, top = 30 + r() * 70, lean = (r() - 0.5) * 46;
    const col = ['#c9a94c', '#dcc06a', '#b3943f', '#a9a054'][i % 4];
    stroke(g, 3, col, x, 256, x + lean * 0.2, 150, x + lean, top);
    for (let k = 0; k < 6; k++) dot(g, x + lean * (1 - k * 0.02) + (k % 2 ? 3 : -3), top + k * 7, 3.4, 7, col, (k % 2 ? 0.5 : -0.5) + lean * 0.01);
  }
}, '#c2a24a');
const rapeTex = (): THREE.CanvasTexture => plantTexture(23, (g, r) => {
  for (let i = 0; i < 34; i++) {
    const x = 20 + r() * 216, top = 40 + r() * 90, lean = (r() - 0.5) * 50;
    stroke(g, 4, '#5f7a2c', x, 256, x, 170, x + lean, top);
    for (let k = 0; k < 3; k++) stroke(g, 3, '#6c8830', x + lean * 0.5, 160 - k * 26, x + lean * 0.6 + (k % 2 ? 18 : -18), 140 - k * 26, x + lean * 0.7 + (k % 2 ? 30 : -30), 122 - k * 26);
    for (let k = 0; k < 22; k++) dot(g, x + lean + (r() - 0.5) * 42, top + (r() - 0.4) * 46, 4.6, 3.8, r() < 0.5 ? '#e8d22c' : '#f2e55a');
  }
}, '#c4b52e');
const cornTex = (): THREE.CanvasTexture => plantTexture(31, (g, r) => {
  for (let i = 0; i < 7; i++) {
    const x = 34 + i * 31 + (r() - 0.5) * 12, top = 16 + r() * 36;
    stroke(g, 7, '#7b8a38', x, 256, x + 3, 140, x, top);
    for (let k = 0; k < 6; k++) {
      const y = 222 - k * 33 + r() * 12, s = k % 2 ? 1 : -1;
      stroke(g, 8 - k * 0.6, k % 3 ? '#6f8432' : '#98964a', x, y, x + s * 30, y - 44, x + s * (44 + r() * 22), y - 4 + r() * 18);
    }
    if (i % 2) dot(g, x + 9, 120 + r() * 30, 7, 20, '#c8a84a', 0.25);
    for (let k = 0; k < 5; k++) stroke(g, 2, '#c6b06c', x, top, x + (k - 2) * 6, top - 8, x + (k - 2) * 11, top - 12);
  }
}, '#6f8432');
const beetTex = (): THREE.CanvasTexture => plantTexture(41, (g, r) => {
  for (let i = 0; i < 46; i++) {
    const x = 20 + r() * 216, a = (r() - 0.5) * 1.5, len = 60 + r() * 120;
    const ex = x + Math.sin(a) * len, ey = 256 - Math.cos(a) * len;
    stroke(g, 4, '#8a6a48', x, 256, x, (256 + ey) / 2, ex, ey);
    dot(g, ex, ey, 13 + r() * 9, 24 + r() * 12, ['#3f6436', '#4f7a3c', '#365a30'][i % 3], a);
  }
}, '#3f6436');
const flowerTex = (): THREE.CanvasTexture => plantTexture(53, (g, r) => {
  for (let i = 0; i < 40; i++) {
    const x = 24 + r() * 208, top = 60 + r() * 130, lean = (r() - 0.5) * 60;
    stroke(g, 2.6, '#667c34', x, 256, x, (256 + top) / 2, x + lean, top);
    stroke(g, 5, '#5a7430', x, 256, x + lean * 0.4, 226, x + lean * 0.8 + 16, 200 + r() * 36);
    const col = ['#f1ecd8', '#f1ecd8', '#e0b83a', '#b8452e', '#8a6fae', '#5a78b8'][i % 6];
    for (let k = 0; k < 6; k++) dot(g, x + lean + Math.cos(k * 1.05) * 6, top + Math.sin(k * 1.05) * 4.4, 5, 3.2, col, k * 1.05);
    dot(g, x + lean, top, 3, 2.6, '#8a6a20');
  }
}, '#6a7a38');
const fernTex = (): THREE.CanvasTexture => plantTexture(61, (g, r) => {
  for (let i = 0; i < 9; i++) {
    const a = (i - 4) * 0.3 + (r() - 0.5) * 0.2, len = 150 + r() * 80;
    const col = ['#4f6c2c', '#678032', '#8a7a34', '#57742e'][i % 4];
    const px = (t: number): number => 128 + Math.sin(a * (0.4 + t)) * len * t;
    const py = (t: number): number => 256 - Math.cos(a * (0.4 + t * 0.8)) * len * t * (1 - t * 0.22);
    for (let k = 1; k < 16; k++) {
      const t = k / 16;
      stroke(g, 3, col, px(t - 0.07), py(t - 0.07), px(t), py(t), px(t), py(t));
      for (const s of [-1, 1]) dot(g, px(t) + s * 11 * (1 - t), py(t) + 2, 12 * (1 - t) + 2, 3.6, col, s * 0.4 + a);
    }
  }
}, '#57742e');

/** Jagodziny: gęste, niskie gałązki z drobnymi liśćmi, tu i ówdzie przebarwione. */
const berryTex = (): THREE.CanvasTexture => plantTexture(67, (g, r) => {
  for (let i = 0; i < 30; i++) {
    const x = 20 + r() * 216, a = (r() - 0.5) * 1.1, len = 90 + r() * 140;
    const ex = x + Math.sin(a) * len * 0.6, ey = 256 - Math.cos(a) * len;
    stroke(g, 2.4, '#5a4a2c', x, 256, x, (256 + ey) / 2, ex, ey);
    const col = ['#486428', '#56732e', '#3d5724', '#8a5a2c', '#64803a'][i % 5];
    for (let k = 3; k < 13; k++) {
      const t = k / 12, px = x + (ex - x) * t * t, py = 256 + (ey - 256) * t;
      for (const s of [-1, 1]) dot(g, px + s * 7, py - 2, 7.5, 4.6, col, s * -0.5 + a);
    }
    if (r() < 0.4) dot(g, ex - 6, ey + 24, 4, 4, '#2b2f4c');
  }
}, '#486428');

/** Wrzos: krzewinka z wielu cienkich pędów, od połowy obsypanych drobnymi dzwonkami. */
const heatherTex = (): THREE.CanvasTexture => plantTexture(73, (g, r) => {
  for (let i = 0; i < 46; i++) {
    const x = 26 + r() * 204, a = (r() - 0.5) * 0.9 + (x - 128) / 300, len = 90 + r() * 140;
    const ex = x + Math.sin(a) * len * 0.6, ey = 256 - Math.cos(a) * len;
    stroke(g, 2.6, i % 3 ? '#4c4a2a' : '#5c4a32', x, 256, x, (256 + ey) / 2, ex, ey);
    const bloom = r() < 0.72, tone = ['#83587a', '#97688a', '#6e4a68', '#a87c92'][i % 4];
    for (let k = 2; k < 18; k++) {
      const t = k / 17, px = x + (ex - x) * t * t, py = 256 + (ey - 256) * t;
      const col = bloom && t > 0.45 ? tone : i % 2 ? '#56622e' : '#6a6a34';
      // dzwonki siedzą na pędzie nierówno: równe pary dawały rysunek rybiej ości
      for (const s of [-1, 1]) if (r() < 0.86) dot(g, px + s * (2 + r() * 3.6), py + (r() - 0.5) * 9, 2.6 + r() * 1.8, 2.4 + r() * 1.4, col, r() * 3);
    }
  }
}, '#5c4c46');

function mushrooms(hex: number, dotted: boolean): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, c: number): void => void parts.push(paint(g.index ? g.toNonIndexed() : g, c, 0.12));
  for (const [x, z, s, lean] of [[0, 0, 1, 0.08], [0.17, 0.09, 0.66, -0.2], [-0.1, 0.16, 0.48, 0.25]]) {
    const cap = new THREE.SphereGeometry(0.085 * s, 9, 5, 0, 6.2832, 0, 1.65).scale(1, 0.72, 1);
    add(cap.rotateZ(lean).translate(x + lean * -0.13 * s, 0.13 * s, z), hex);
    add(new THREE.CylinderGeometry(0.026 * s, 0.04 * s, 0.16 * s, 7).rotateZ(lean).translate(x, 0.07 * s, z), 0xd8ccb0);
    if (dotted) for (let i = 0; i < 7; i++) {
      const a = i * 2.4, r = Math.sqrt((i + 0.4) / 7) * 0.075 * s;
      add(new THREE.SphereGeometry(0.011 * s, 4, 3).translate(x + lean * -0.13 * s + Math.cos(a) * r, 0.13 * s + Math.sqrt(Math.max(0, (0.085 * s) ** 2 - r * r)) * 0.74, z + Math.sin(a) * r), 0xefe8d8);
    }
  }
  return merge(parts);
}

// ── płytka próbkowania wysokości zgodna z siatką terenu ──

const HN = CELL / 20;

interface Cell {
  cx: number;
  cz: number;
  group: THREE.Group;
  /** x, y, z, skala, wariant, jasność */
  trees: number[];
  bushes: number[];
  /** podrost świerkowy: x, y, z, skala, los */
  young: number[];
  boxes: LiveBox[];
  lod1: THREE.InstancedMesh[];
  lod2: THREE.InstancedMesh | null;
  detail: THREE.InstancedMesh[];
}

/** Aleje rozpisane na kafle: x, z, wariant, skala. */
function avenuePoints(): Map<string, number[]> {
  const out = new Map<string, number[]>();
  const add = (x: number, z: number, v: number, s: number): void => {
    const k = `${Math.floor(x / CELL)}:${Math.floor(z / CELL)}`;
    let l = out.get(k);
    if (!l) out.set(k, (l = []));
    l.push(x, z, v, s);
  };
  let n = 0;
  for (const a of LAND_AVENUES) {
    for (let i = 1; i < a.pts.length; i++) {
      const [ax, az] = a.pts[i - 1];
      const [bx, bz] = a.pts[i];
      const len = Math.hypot(bx - ax, bz - az);
      const nx = -(bz - az) / len, nz = (bx - ax) / len;
      for (let d = 4; d < len; d += a.step) {
        for (const side of a.off ? [-1, 1] : [1]) {
          const h = hash2(n++, i, 471);
          // drzewo czasem wypadło
          if (h < 0.06) continue;
          const x = lerp(ax, bx, d / len) + nx * a.off * side;
          const z = lerp(az, bz, d / len) + nz * a.off * side;
          // obwodnica: drzewa tylko po zewnętrznej stronie
          if (a.outer && inCity(x, z)) continue;
          if (roadEdge(x, z) < 2.5 || waterEdge(x, z) < 2 || nearKeep(x, z, 2)) continue;
          const v = a.kind === 'topole' ? V.Poplar : a.kind === 'lipy' ? V.Lime : a.kind === 'brzozy' ? (h > 0.5 ? V.Birch : V.Birch2) : V.Pollard;
          add(x, z, v, (a.kind === 'topole' ? 1.25 : a.kind === 'brzozy' ? 1 : 0.95) * (0.86 + h * 0.3));
        }
      }
    }
  }
  return out;
}

/** Wierzby głowiaste, olchy i płaczące wierzby wzdłuż wody oraz rowów. */
function bankPoints(out: Map<string, number[]>, reeds: Map<string, number[]>): void {
  const put = (m: Map<string, number[]>, x: number, z: number, ...rest: number[]): void => {
    const k = `${Math.floor(x / CELL)}:${Math.floor(z / CELL)}`;
    let l = m.get(k);
    if (!l) m.set(k, (l = []));
    l.push(x, z, ...rest);
  };
  const tree = (x: number, z: number, h: number): void => {
    if (roadEdge(x, z) < 6 || waterEdge(x, z) < 1 || nearKeep(x, z, 4) || landMask(x, z) < 0.3) return;
    const v = h > 0.62 ? V.Pollard : h > 0.45 ? V.Weeping : h > 0.2 ? V.Birch : V.Oak;
    put(out, x, z, v, 0.75 + hash2(Math.round(x), Math.round(z), 473) * 0.45);
  };
  const reed = (x: number, z: number, level: number): void => {
    if (roadEdge(x, z) < 3) return;
    put(reeds, x, z, level, 0.6 + hash2(Math.round(x * 3), Math.round(z * 3), 474) * 0.8);
  };
  for (const w of WATERS) {
    const river = w.kind === 'river';
    for (let i = 0; i < w.y.length - 1; i++) {
      const ax = w.xz[i * 2], az = w.xz[i * 2 + 1], dx = w.xz[i * 2 + 2] - ax, dz = w.xz[i * 2 + 3] - az;
      const l = Math.hypot(dx, dz) || 1;
      for (const side of [-1, 1]) {
        const at = (off: number, t: number): [number, number] => [ax + dx * t - (dz / l) * off * side, az + dz * t + (dx / l) * off * side];
        const h = hash2(i, side + 3, river ? 475 : 476);
        if (h < 0.55) tree(...at((river ? 37 : 24) + h * 18, hash2(i, side, 477)), hash2(side, i, 478));
        for (let k = 0; k < 4; k++) {
          const [x, z] = at((river ? 29.5 : 17.5) + hash2(i * 4 + k, side, 479) * 4, (k + 0.3) / 4);
          if (noise(x / 37, z / 37, 480) > 0.52) reed(x, z, w.y[i]);
        }
      }
    }
  }
  for (const p of PONDS) {
    for (let i = 0; i < p.poly.length; i++) {
      const [ax, az] = p.poly[i];
      const [bx, bz] = p.poly[(i + 1) % p.poly.length];
      const len = Math.hypot(bx - ax, bz - az);
      for (let d = 0; d < len; d += 1.7) {
        const h = hash2(Math.round(ax + d * 7), Math.round(az), 481);
        const x = lerp(ax, bx, d / len), z = lerp(az, bz, d / len);
        const out2 = 0.6 + h * 4;
        const rl = Math.hypot(x - p.x, z - p.z) || 1;
        if (noise(x / 24, z / 24, 482) > 0.42) reed(x + ((x - p.x) / rl) * (out2 - 2), z + ((z - p.z) / rl) * (out2 - 2), p.level);
      }
      const h = hash2(i, Math.round(p.x), 483);
      if (h < 0.5) {
        const rl = Math.hypot(ax - p.x, az - p.z) || 1;
        const far = 12 + h * 26;
        tree(ax + ((ax - p.x) / rl) * far, az + ((az - p.z) / rl) * far, hash2(i, Math.round(p.z), 484));
      }
    }
  }
  // jeziora: trzcinowiska zatokami, między nimi otwarty brzeg
  for (const l of WILD_LAKES) {
    if (l.id === 'turkus') continue;
    const zalew = l.id === 'zalew';
    const level = lakeLevelOf(l, provinceHills(l.x, l.z)) + 0.12;
    for (let i = 0; i < l.poly.length; i++) {
      const [ax, az] = l.poly[i];
      const [bx, bz] = l.poly[(i + 1) % l.poly.length];
      const len = Math.hypot(bx - ax, bz - az) || 1;
      const out3 = pointInPoly((ax + bx) / 2 - ((bz - az) / len) * 3, (az + bz) / 2 + ((bx - ax) / len) * 3, l.poly) ? 1 : -1;
      for (let d = 0; d < len; d += 1.6) {
        const x = lerp(ax, bx, d / len), z = lerp(az, bz, d / len);
        if (zalew && x < -4600) continue;
        const belt = noise(x / 46, z / 46, 487);
        if (belt < 0.5) continue;
        const h = hash2(Math.round(x * 3), Math.round(z * 3), 488);
        // zalew ma strome skarpy: linia wody leży dalej od obrysu
        const off = (zalew ? 17 : -1.5) + (h - 0.5) * (4 + (belt - 0.5) * 22);
        reed(x + ((bz - az) / len) * out3 * off, z - ((bx - ax) / len) * out3 * off, level);
      }
    }
  }
  // Solanka
  for (let i = 0; i < RIVER_LINE.n - 1; i++) {
    const ax = RIVER_LINE.xz[i * 2], az = RIVER_LINE.xz[i * 2 + 1], dx = RIVER_LINE.xz[i * 2 + 2] - ax, dz = RIVER_LINE.xz[i * 2 + 3] - az;
    if (ax > -4700 && ax < -3850) continue;
    const l = Math.hypot(dx, dz) || 1;
    for (const side of [-1, 1]) for (let k = 0; k < 6; k++) {
      const h = hash2(i * 6 + k, side, 489);
      const off = (26.5 + h * 4) * side, t = (k + 0.4) / 6;
      const x = ax + dx * t - (dz / l) * off, z = az + dz * t + (dx / l) * off;
      if (noise(x / 40, z / 40, 480) > 0.5) reed(x, z, RIVER_LINE.y[i] + 0.05);
    }
  }
  for (const d of LAND_DITCHES) {
    for (let i = 1; i < d.length; i++) {
      const [ax, az] = d[i - 1];
      const [bx, bz] = d[i];
      const len = Math.hypot(bx - ax, bz - az);
      for (let s = 0; s < len; s += 3.5) {
        const x = lerp(ax, bx, s / len), z = lerp(az, bz, s / len);
        const h = hash2(Math.round(x), Math.round(z), 485);
        if (h < 0.035) tree(x + 5, z + 4, 0.7);
        if (h > 0.55 && noise(x / 60, z / 60, 486) > 0.5) reed(x + (h - 0.77) * 8, z + (0.77 - h) * 6, -1);
      }
    }
  }
}

/** Czy w tym miejscu cokolwiek może rosnąć (drogi, woda, lotnisko, miejsca ręczne). */
export function plantable(x: number, z: number, r: number): boolean {
  if (Math.abs(x) > HALF - 8 || Math.abs(z) > HALF - 8) return false;
  if (x > 8300 && z < -8900) return false;
  if (urbanGap(x, z) < 6 + r) return false;
  if (Math.abs(x) < 1420 && Math.abs(z) < 1420) return false;
  if (z >= -2630 && z <= -535 && Math.abs(x - 10) < 250) return false;
  if (x >= -2270 && x <= -85 && z >= -3570 && z <= -1530) return false;
  if (x < -9500 && x - coastX(z) < 130) return false;
  if (seaTownGap(x, z) < 10 + r) return false;
  if (roadEdge(x, z) < 3 + r || waterEdge(x, z) < 1.5 + r * 0.5 || nearKeep(x, z, r)) return false;
  if (airportReserved(x, z, r) || approachZone(x, z) > 0.35) return false;
  if (inWildForest(x, z) || wildReserved(x, z, r + 1)) return false;
  if (x > 8400 - r && z < -9200 + r) return false; // masyw północno-wschodni
  return true;
}

/** Nurt dzikich strumieni i stawów (waterEdge zna tylko wody z planu krajobrazu). */
const inBrook = (x: number, z: number): boolean => streamDistance(x, z, 9) < 4.2 || nearPond(x, z).d < 0.4;

function pickVariant(kind: WoodKind | null, x: number, z: number, h: number): number {
  const patch = noise(x / 120, z / 120, 441);
  const two = (a: number, b: number): number => (hash2(Math.round(x), Math.round(z), 442) > 0.5 ? a : b);
  switch (kind) {
    case 'bor': return h < 0.1 ? two(V.Birch, V.Birch2) : patch > 0.52 ? two(V.Spruce, V.Spruce2) : two(V.Pine, V.Pine2);
    case 'mieszany': return h < 0.18 ? two(V.Birch, V.Birch2) : patch > 0.57 ? two(V.Spruce, V.Spruce2) : patch < 0.4 ? two(V.Pine, V.Pine2) : two(V.Lime, V.Oak);
    case 'brzezina': return h < 0.12 ? two(V.Pine, V.Pine2) : h < 0.18 ? V.Oak : two(V.Birch, V.Birch2);
    case 'olszyna': return h < 0.5 ? V.Lime : h < 0.68 ? V.Pollard : h < 0.76 ? V.Weeping : two(V.Birch, V.Birch2);
    case 'zagajnik': return h < 0.34 ? two(V.Birch, V.Birch2) : h < 0.72 ? two(V.Lime, V.Oak) : h < 0.9 ? two(V.Pine, V.Pine2) : V.Poplar;
    case 'sad': return V.Apple;
    default: return h < 0.34 ? two(V.Birch, V.Birch2) : h < 0.62 ? two(V.Pine, V.Pine2) : h < 0.9 ? two(V.Lime, V.Oak) : two(V.Spruce, V.Spruce2);
  }
}

const inCutLine = (kind: WoodKind | null): number => (kind === 'bor' ? 1 : kind === 'sad' ? 0.8 : 1.08);

export function buildLandscape(collision: CollisionWorld): { group: THREE.Group; update(t: number, px: number, pz: number): void; dispose(): void } {
  prepareLand();
  const group = new THREE.Group();
  group.name = 'landscape';
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];
  const geos: THREE.BufferGeometry[] = [];
  const shapes: Shape[] = [];
  let quality: Quality;

  const track = <T extends THREE.Texture>(t: T): T => {
    textures.push(t);
    return t;
  };
  const geo = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };

  const kit = treeKit();
  quality = kit.quality;
  const rCover: Range = { value: new THREE.Vector2(0, quality.grass) };
  const leafMat = (map: THREE.Texture, sway: number, range: Range, shrink = false, color = 0xffffff): THREE.MeshStandardMaterial => {
    const m = leafMaterial(map, sway, range, shrink, color);
    materials.push(m);
    return m;
  };
  const twig = leafMat(track(makeTwigs()), 0.12, { value: new THREE.Vector2(0, 200) });
  const reedMat = leafMat(track(makeReeds()), 0.14, { value: new THREE.Vector2(0, 340) });
  const logMat = applyAtmosphere(new THREE.MeshStandardMaterial({ color: 0x6b5238, roughness: 1, vertexColors: true }), { moss: 0.7 });
  const rockMat = applyAtmosphere(new THREE.MeshStandardMaterial({ color: 0x8b877d, roughness: 0.95, flatShading: true }), { moss: 0.55 });
  const strawMat = applyAtmosphere(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
  materials.push(logMat, rockMat, strawMat);

  const under = underwood();

  // ── pule bliskich drzew i krzewów ──
  const WHITE = new THREE.Color(1, 1, 1);
  const pool = (g: THREE.BufferGeometry, m: THREE.Material, cap: number, shadow: boolean): THREE.InstancedMesh => {
    const im = new THREE.InstancedMesh(g, m, cap);
    im.setColorAt(0, WHITE);
    im.count = 0;
    im.frustumCulled = false;
    im.castShadow = shadow;
    im.receiveShadow = true;
    im.matrixAutoUpdate = false;
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    group.add(im);
    return im;
  };
  const TREE_CAP = 420;
  const near = kit.full.map((f) => ({
    wood: pool(f.wood, f.woodMat, TREE_CAP, true),
    leaves: pool(f.leaves, f.leafMat, TREE_CAP, true),
  }));
  const BUSH_CAP = 1100;
  const nearBush = under.thicket.map((g) => pool(g, twig, BUSH_CAP, false));
  const nearYoung = pool(under.sapling, kit.full[V.Spruce].leafMat, 900, false);

  // ── runo i łany ──
  interface Cover { tex: THREE.Texture; w: number; h: number; cards: number; cap: number; tint: number }
  const COVERS: Cover[] = [
    { tex: track(makeGrassTuft()), w: 1.1, h: 0.5, cards: 3, cap: 6000, tint: 0xc4d090 }, // trawa
    { tex: track(flowerTex()), w: 0.9, h: 0.55, cards: 3, cap: 1400, tint: 0xffffff }, // kwiaty
    { tex: track(fernTex()), w: 1.3, h: 0.8, cards: 4, cap: 1600, tint: 0xffffff }, // paprocie
    { tex: track(wheatTex()), w: 1.9, h: 0.95, cards: 3, cap: 5200, tint: 0xffffff },
    { tex: track(rapeTex()), w: 1.9, h: 1.1, cards: 3, cap: 5200, tint: 0xe2d690 },
    { tex: track(cornTex()), w: 1.6, h: 2.1, cards: 3, cap: 4200, tint: 0xffffff },
    { tex: track(beetTex()), w: 1, h: 0.45, cards: 4, cap: 5200, tint: 0xffffff },
    { tex: track(berryTex()), w: 1.15, h: 0.42, cards: 4, cap: 3200, tint: 0xffffff }, // jagodziny
    { tex: track(heatherTex()), w: 1.5, h: 0.52, cards: 4, cap: 3600, tint: 0xffffff }, // wrzos
  ];
  const coverPools = COVERS.map((c) => pool(geo(makeTuft(c.cards, c.w, c.h, 0.5, 71)), leafMat(c.tex, 0.07, rCover, true, c.tint), c.cap, false));

  // grzyby: borowiki i muchomory z geometrii, po trzy w kępce
  coverPools.push(...[0x7a4a26, 0xb3301f].map((hex, i) => pool(geo(mushrooms(hex, i === 1)), ranged(applyAtmosphere(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 })), rCover, true), 160, false)));

  // ── gęsta trawa tuż przy graczu: same źdźbła z geometrii, bez przezroczystości ──
  const rBlade: Range = { value: new THREE.Vector2(0, bladeReach(quality)) };
  const bladeMat = ranged(applyAtmosphere(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.95, vertexColors: true }), { foliage: true, sway: 0.05 }), rBlade, true);
  materials.push(bladeMat);
  const blades = pool(geo(makeBlades()), bladeMat, 7000, false);
  const BC = 12;
  const bladeCells = new Map<number, Float32Array>();
  let bladeX = Infinity, bladeZ = Infinity, bladeWater = 0;
  const bladeCell = (i: number, j: number): Float32Array => {
    const x0 = i * BC, z0 = j * BC;
    const list: number[] = [];
    const dale = Math.abs(x0 + 6) < 1394 && Math.abs(z0 + 6) < 1394;
    if (!dale && Math.abs(x0 + 6) < 1406 && Math.abs(z0 + 6) < 1406) return new Float32Array(0);
    const brook = streamDistance(x0 + BC / 2, z0 + BC / 2, 30) < 20 || nearPond(x0 + BC / 2, z0 + BC / 2).d < 12;
    const lawn = !dale && urbanGap(x0 + BC / 2, z0 + BC / 2) < BC && inCity(x0 + BC / 2, z0 + BC / 2) ? cityLawn(x0, z0, BC) : null;
    if (!dale && !lawn && urbanSquare(x0, z0, BC)) return new Float32Array(0);
    const hs: number[] = [];
    for (let b = 0; b <= 4; b++) for (let a = 0; a <= 4; a++) hs.push(getTerrainHeight(x0 + a * 3, z0 + b * 3));
    // dolina ma własny grunt: udział trawy z siatki 3 m, tak samo jak wysokość
    const turf: number[] = [];
    if (dale) {
      for (let b = 0; b <= 4; b++) for (let a = 0; a <= 4; a++) {
        const at = b * 5 + a, near = Math.max(Math.abs(hs[at] - hs[a < 4 ? at + 1 : at - 1]), Math.abs(hs[at] - hs[b < 4 ? at + 5 : at - 5])) / 3;
        turf.push(valleyTurf(x0 + a * 3, z0 + b * 3, near));
      }
      if (Math.max(...turf) < 0.05) return new Float32Array(0);
    }
    const step = 0.62 / Math.sqrt(quality.dense);
    const n = Math.floor(BC / step);
    for (let a = 0; a < n; a++) {
      for (let b = 0; b < n; b++) {
        const gx = i * 23 + a, gz = j * 23 + b;
        const h = hash2(gx, gz, 521);
        const x = x0 + (a + hash2(gx, gz, 522)) * step, z = z0 + (b + hash2(gx, gz, 523)) * step;
        const lush = noise(x / 11, z / 11, 524);
        if (h > 0.62 + lush * 0.7) continue;
        if (lawn) {
          // koszony trawnik: krótszy i równiejszy niż łąka
          const tall = inCity(x, z) ? lawn(x, z) : 0;
          if (tall > 0 && !trodden(x, z)) list.push(x, cityY(x, z), z, tall * (0.75 + lush * 0.5 + h * 0.2), h);
          continue;
        }
        const u = clamp((x - x0) / 3, 0, 3.999), v = clamp((z - z0) / 3, 0, 3.999);
        const p = u | 0, q = v | 0, fu = u - p, fv = v - q, at = q * 5 + p;
        const y = lerp(lerp(hs[at], hs[at + 1], fu), lerp(hs[at + 5], hs[at + 6], fu), fv);
        // wysoko w górach i na plaży trawy już nie ma
        const zone = zoneCover(x, z, y);
        if (dale && !zone) {
          const t = lerp(lerp(turf[at], turf[at + 1], fu), lerp(turf[at + 5], turf[at + 6], fu), fv);
          if (h > t * (0.55 + lush * 0.6) || y < 0.5 || trodden(x, z) || collision.resolveCircle(x, z, 0.12, GROUND)) continue;
          list.push(x, y, z, (0.5 + lush * 0.7 + h * 0.3) * (0.55 + 0.45 * t), h);
          continue;
        }
        if (zone < 0 || (zone === 1 && h > 0.45) || (zone && Math.hypot(hs[at + 1] - hs[at], hs[at + 5] - hs[at]) > 2.9)) continue;
        if ((!zone && y > 900) || urbanGap(x, z) < 1.5 || roadEdge(x, z) < 0.7 || waterEdge(x, z) < 0.4) continue;
        const crop = standingCrop(x, z);
        if (crop >= 0 && crop !== 5) continue;
        if ((x < -9500 && (x - coastX(z) < 90 || townPaved(x, z))) || (nearKeep(x, z, -8) && !villageLawn(x, z) && !placeLawn(x, z)) || trodden(x, z) || inAirport(x, z, 6)) continue;
        if (brook && inBrook(x, z)) continue;
        const w = woodAt(x, z);
        if (w.kind && w.d > 6 && h > 0.3) continue;
        if (h > 0.16 && h > 1 - heathAt(x, z) * 1.6) continue;
        list.push(x, y, z, 0.62 + lush * 0.75 + h * 0.3, h);
      }
    }
    return Float32Array.from(list);
  };
  const refreshBlades = (px: number, pz: number, budget: number): boolean => {
    const R = rBlade.value.y;
    const i0 = Math.floor((px - R) / BC), i1 = Math.floor((px + R) / BC), j0 = Math.floor((pz - R) / BC), j1 = Math.floor((pz + R) / BC);
    let complete = true;
    for (let i = i0; i <= i1; i++) {
      for (let j = j0; j <= j1; j++) {
        const k = ckey(i, j);
        if (bladeCells.has(k)) continue;
        if (budget-- > 0) bladeCells.set(k, bladeCell(i, j));
        else complete = false;
      }
    }
    blades.count = 0;
    for (let i = i0; i <= i1; i++) {
      for (let j = j0; j <= j1; j++) {
        const list = bladeCells.get(ckey(i, j));
        if (!list) continue;
        const dale = Math.abs(i * BC + 6) < 1394 && Math.abs(j * BC + 6) < 1394;
        for (let n = 0; n < list.length; n += 5) {
          const dx = list[n] - px, dz = list[n + 2] - pz;
          if (dx * dx + dz * dz > (R + 5) * (R + 5)) continue;
          // pod wodą rozlewiska trawy nie widać, a pływałaby na wierzchu
          if (dale && list[n + 1] < ATMOSPHERE.uAtWater.value - 0.15) continue;
          const s = list[n + 3], h = list[n + 4];
          tint.setRGB(0.86 + ((h * 29) % 1) * 0.3, 0.9 + ((h * 13) % 1) * 0.2, 0.82 + ((h * 7) % 1) * 0.2);
          if (dale) {
            // w dolinie trwa późna jesień: połacie wyschniętych źdźbeł między zielonymi
            const dry = clamp((noise(list[n] / 17, list[n + 2] / 17, 527) - 0.3) * 2.2 + (h - 0.3) * 0.5, 0, 1);
            tint.r *= 1 + 1.15 * dry;
            tint.g *= 0.96 + 0.42 * dry;
            tint.b *= 1.1 + 0.5 * dry;
          }
          put(blades, list[n], list[n + 1] - 0.02, list[n + 2], s, s * (0.75 + ((h * 17) % 1) * 0.55), h * 47, tint);
        }
      }
    }
    flush(blades);
    blades.visible = blades.count > 0;
    if (bladeCells.size > 220) {
      for (const k of bladeCells.keys()) {
        const i = Math.floor(k / 5000) - 2000, j = (k % 5000) - 2000;
        if (Math.abs(i * BC - px) > R + 40 || Math.abs(j * BC - pz) > R + 40) bladeCells.delete(k);
      }
    }
    return complete;
  };

  const GC = 24;
  const coverCells = new Map<number, number[][]>();
  const coverCell = (i: number, j: number): number[][] => {
    const out: number[][] = coverPools.map(() => []);
    const x0 = i * GC, z0 = j * GC;
    const mx = x0 + GC / 2, mz = z0 + GC / 2;
    if (urbanSquare(x0, z0, GC)) return out;
    const hs: number[] = [];
    for (let b = 0; b <= 4; b++) for (let a = 0; a <= 4; a++) hs.push(getTerrainHeight(x0 + a * 6, z0 + b * 6));
    const steep = zoneCover(mx, mz, hs[12]) !== 0 || Math.max(...hs) - Math.min(...hs) > 6;
    const height = (x: number, z: number): number => {
      const u = clamp((x - x0) / 6, 0, 3.999), v = clamp((z - z0) / 6, 0, 3.999);
      const a = u | 0, b = v | 0, fu = u - a, fv = v - b, at = b * 5 + a;
      return lerp(lerp(hs[at], hs[at + 1], fu), lerp(hs[at + 5], hs[at + 6], fu), fv);
    };
    const paved = (x: number, z: number): boolean => inAirport(x, z, 6) && !(z < -9690 || (z < -9536 && z > -9560) || z > -9290);
    const put = (k: number, x: number, z: number, s: number, h: number): void => {
      // na stromych zboczach gór siatka co 6 m zawieszałaby kępy w powietrzu
      out[k].push(x, (steep ? getTerrainHeight(x, z) : height(x, z)) - 0.05, z, s, h);
    };
    const STEP = 2.2 / Math.sqrt(quality.dense);
    const n = Math.floor(GC / STEP);
    for (let a = 0; a < n; a++) {
      for (let b = 0; b < n; b++) {
        const gx = Math.round(x0 / GC) * 17 + a, gz = Math.round(z0 / GC) * 17 + b;
        const x = x0 + (a + hash2(gx, gz, 491)) * STEP, z = z0 + (b + hash2(gx, gz, 492)) * STEP;
        const h = hash2(gx, gz, 493);
        if (urbanGap(x, z) < 6) continue;
        const crop = standingCrop(x, z);
        if (crop >= 0 && crop < 4) {
          put(3 + crop, x, z, 0.85 + h * 0.3, h);
          continue;
        }
        if (crop === 4) continue;
        if (crop === 5) {
          if (h < 0.3) put(0, x, z, 0.5, 0.95);
          continue;
        }
        if (x < -9500 && (x - coastX(z) < 200 || townPaved(x, z))) continue;
        if (roadEdge(x, z) < 1 || waterEdge(x, z) < 0.5 || paved(x, z) || trodden(x, z) || (nearKeep(x, z, -8) && !placeLawn(x, z) && heathAt(x, z) < 0.12)) continue;
        if (Math.abs(x) < 1420 && Math.abs(z) < 1420) continue;
        if (inBrook(x, z)) continue;
        const meadow = noise(x / 34, z / 34, 494);
        const y = height(x, z);
        const zone = zoneCover(x, z, y);
        if (zone) {
          const a = clamp((x - x0) / 6, 0, 3) | 0, b = clamp((z - z0) / 6, 0, 3) | 0, at = b * 5 + a;
          // na ścianach nic się nie trzyma
          if (zone < 0 || Math.hypot(hs[at + 1] - hs[at], hs[at + 5] - hs[at]) > 5.4) continue;
          if (zone === 1 && noise(x / 26, z / 26, 495) > 0.5 && h < 0.5) put(2, x, z, 0.6 + h, h);
          else if (zone === 2 && meadow > 0.7 && h < 0.4) put(1, x, z, 0.7 + h * 0.5, h);
          else if (h < (zone === 2 ? 0.75 : 0.42)) put(0, x, z, 0.7 + meadow * 0.7 * (0.6 + h * 0.6), h);
          continue;
        }
        const w = woodAt(x, z), heath = heathAt(x, z);
        if (heath > 0.12 && !(w.kind && w.d > 6)) {
          // kępy zrośnięte w dywany, między nimi prześwity z trawą
          const bush = noise(x / 13, z / 13, 497);
          if (h < heath * 1.9 * (0.35 + bush)) put(8, x, z, 0.75 + bush * 0.5 + h * 0.35, h);
          else if (h > 0.86) put(0, x, z, 0.8 + meadow * 0.5, h);
          continue;
        }
        if (w.kind && w.kind !== 'sad' && w.d > 6) {
          const bed = noise(x / 26, z / 26, 495);
          if (h > 0.988) put(h > 0.9955 ? 10 : 9, x, z, 0.8 + hash2(gz, gx, 496) * 0.6, h);
          else if (bed > 0.55 && h < 0.6) put(2, x, z, 0.6 + h, h);
          else if (bed < 0.47 && h < 0.85) put(7, x, z, 0.75 + h * 0.6, h);
          else if (h < 0.3) put(0, x, z, 0.6 + h, h);
        } else if (meadow > 0.66 && h < 0.55) put(1, x, z, 0.8 + h * 0.5, h);
        else if (h < 0.28 + meadow * 0.6) put(0, x, z, 0.6 + meadow * 0.9 * (0.6 + h * 0.6), h);
      }
    }
    return out;
  };

  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const vp = new THREE.Vector3();
  const vs = new THREE.Vector3();
  const tint = new THREE.Color();
  const leafTint = LEAF_TINT.map((h) => new THREE.Color(h));
  const farTint = FAR_TINT.map((h) => new THREE.Color(h));
  const bushTint = BUSH_TINT.map((h) => new THREE.Color(h));

  const put = (im: THREE.InstancedMesh, x: number, y: number, z: number, sx: number, sy: number, rot: number, color: THREE.Color): void => {
    if (im.count >= im.instanceMatrix.count) return;
    m4.compose(vp.set(x, y, z), q.setFromAxisAngle(up, rot), vs.set(sx, sy, sx));
    im.setMatrixAt(im.count, m4);
    im.setColorAt(im.count, color);
    im.count++;
  };
  const flush = (im: THREE.InstancedMesh): void => {
    im.instanceMatrix.clearUpdateRanges();
    im.instanceMatrix.addUpdateRange(0, im.count * 16);
    im.instanceMatrix.needsUpdate = true;
    im.instanceColor!.clearUpdateRanges();
    im.instanceColor!.addUpdateRange(0, im.count * 3);
    im.instanceColor!.needsUpdate = true;
  };

  // ── kafle drzew ──
  const avenues = avenuePoints();
  const reedPts = new Map<string, number[]>();
  const bankTrees = new Map<string, number[]>();
  bankPoints(bankTrees, reedPts);
  const rockGeo = [geo(makeRock(31)), geo(makeRock(32))];
  const logGeo = geo(makeLog(35));
  const reedGeo = [geo(makeTuft(5, 1.3, 1.9, 0.42, 51)), geo(makeTuft(4, 1.1, 1.5, 0.55, 52))];
  const stackGeo = geo(merge([
    paint(new THREE.LatheGeometry([[0.01, 0], [2.1, 0], [2.35, 1], [2.1, 2], [1.4, 2.9], [0.5, 3.6], [0.01, 3.9]].map(([r, y]) => new THREE.Vector2(r, y)), 13), 0xc4a356, 0.35),
    paint(new THREE.CylinderGeometry(0.07, 0.09, 1.4, 5).translate(0, 4.2, 0), 0x5a4630),
  ]));
  const stumpGeo = geo(merge([
    paint(new THREE.LatheGeometry([[0.52, 0], [0.36, 0.14], [0.31, 0.34], [0.3, 0.46], [0.27, 0.48]].map(([r, y]) => new THREE.Vector2(r, y)), 10), 0x56432e, 0.4),
    paint(new THREE.CircleGeometry(0.28, 10).rotateX(-Math.PI / 2).translate(0, 0.478, 0), 0xa88a5a, 0.2),
    paint(new THREE.CircleGeometry(0.13, 8).rotateX(-Math.PI / 2).translate(0.02, 0.484, 0.01), 0x86683e, 0.2),
  ]));
  const antGeo = geo(merge([paint(new THREE.LatheGeometry([[0.75, 0], [0.6, 0.25], [0.38, 0.55], [0.01, 0.72]].map(([r, y]) => new THREE.Vector2(r, y)), 11), 0x6a4a28, 0.5)]));

  const cells = new Map<string, Cell>();

  function* buildCell(cx: number, cz: number): Generator<void, void, void> {
    const x0 = cx * CELL, z0 = cz * CELL;
    const key = `${cx}:${cz}`;
    const cell: Cell = { cx, cz, group: new THREE.Group(), trees: [], bushes: [], young: [], boxes: [], lod1: [], lod2: null, detail: [] };
    cell.group.name = `land-${key}`;
    const inside = urbanSquare(x0, z0, CELL);
    if (inside || x0 >= HALF || z0 >= HALF || x0 + CELL <= -HALF || z0 + CELL <= -HALF) {
      cells.set(key, cell);
      return;
    }
    const hs = new Float32Array((HN + 1) * (HN + 1));
    for (let j = 0; j <= HN; j++) {
      for (let i = 0; i <= HN; i++) hs[j * (HN + 1) + i] = getTerrainHeight(clamp(x0 + i * 20, -HALF + 1, HALF - 1), clamp(z0 + j * 20, -HALF + 1, HALF - 1));
      if (j % 9 === 8) yield;
    }
    /** wysokość z tych samych trójkątów, z których powstaje siatka terenu */
    const height = (x: number, z: number): number => {
      const u = clamp((x - x0) / 20, 0, HN - 0.001), v = clamp((z - z0) / 20, 0, HN - 0.001);
      const i = u | 0, j = v | 0, fu = u - i, fv = v - j, a = j * (HN + 1) + i;
      const b = hs[a + 1], d = hs[a + HN + 1];
      return fu + fv <= 1 ? hs[a] + (b - hs[a]) * fu + (d - hs[a]) * fv : hs[a + HN + 2] + (d - hs[a + HN + 2]) * (1 - fu) + (b - hs[a + HN + 2]) * (1 - fv);
    };
    /** Dokładna wysokość pod obiektem: siatka co 20 m myli się na pofałdowanym stoku nawet o metr. */
    const ground = (x: number, z: number): number => getTerrainHeight(clamp(x, -HALF + 1, HALF - 1), clamp(z, -HALF + 1, HALF - 1));
    /** Głaz siedzi w stoku: liczy się najniższy punkt pod jego obrysem, inaczej dolna krawędź wisi w powietrzu. */
    const rockY = (x: number, z: number, s: number): number => {
      const r = s * 0.34;
      return Math.min(ground(x, z), ground(x - r, z), ground(x + r, z), ground(x, z - r), ground(x, z + r)) + s * 0.08;
    };
    const rocks: number[] = [], logs: number[] = [], stumps: number[] = [], stacks: number[] = [], ants: number[] = [];
    const tree = (x: number, z: number, v: number, s: number): void => {
      const h = hash2(Math.round(x * 2), Math.round(z * 2), 443);
      const y = ground(x, z) - 0.25;
      cell.trees.push(x, y, z, s, v, h);
      const r = TRUNK[v] * s;
      cell.boxes.push({ minX: x - r, maxX: x + r, minZ: z - r, maxZ: z + r });
    };
    const bush = (x: number, z: number, s: number): void => {
      cell.bushes.push(x, ground(x, z) - 0.12, z, s, hash2(Math.round(x * 2), Math.round(z * 2), 444));
    };

    for (const [list, check] of [[avenues.get(key), false], [bankTrees.get(key), true]] as const) {
      if (!list) continue;
      for (let i = 0; i < list.length; i += 4) {
        if (check && !plantable(list[i], list[i + 1], 0.5)) continue;
        tree(list[i], list[i + 1], list[i + 2], list[i + 3]);
      }
    }
    for (const [x, z, a] of LAND_SHRINES) {
      if (x < x0 || x >= x0 + CELL || z < z0 || z >= z0 + CELL) continue;
      for (const s of [-1, 1]) tree(x + Math.cos(a) * s * 4.2, z - Math.sin(a) * s * 4.2, V.Lime, 0.9);
    }

    const STEP = 8.5 / Math.sqrt(quality.dense);
    const n = Math.floor(CELL / STEP);
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        const gx = cx * 97 + i, gz = cz * 97 + j;
        const x = x0 + (i + 0.12 + hash2(gx, gz, 445) * 0.76) * STEP;
        const z = z0 + (j + 0.12 + hash2(gx, gz, 446) * 0.76) * STEP;
        const h = hash2(gx, gz, 447);
        const w = woodAt(x, z);
        const kind = w.kind;
        const depth = w.d;
        if (kind) {
          if (kind === 'sad') {
            const sx = Math.round(x / 9) * 9, sz = Math.round(z / 9) * 9;
            if (h < 0.55 && plantable(sx, sz, 1.5) && hash2(sx, sz, 448) > 0.08) tree(sx, sz, V.Apple, 0.42 + hash2(sx, sz, 449) * 0.1);
            continue;
          }
          const glade = noise(x / 75, z / 75, 450) > 0.77;
          if (glade || !plantable(x, z, 1.2)) continue;
          // podszyt między pniami: kępy młodych świerków albo krzewów
          const lush = noise(x / 38, z / 38, 471);
          for (let m = 0; m < 3; m++) {
            const u = hash2(gx, gz, 484 + m);
            if (u > lush * 1.05) continue;
            const ux = x + (hash2(gx, gz, 474 + m) - 0.5) * 8, uz = z + (hash2(gx, gz, 476 + m) - 0.5) * 8;
            if (roadEdge(ux, uz) < 3 || waterEdge(ux, uz) < 2 || nearKeep(ux, uz, 1)) continue;
            if (kind !== 'olszyna' && noise(ux / 55, uz / 55, 478) > 0.5) cell.young.push(ux, ground(ux, uz) - 0.08, uz, 0.6 + hash2(gx, gz, 479 + m) ** 2 * 1.5, hash2(gx, gz, 481 + m));
            else bush(ux, uz, 0.45 + u * 0.9);
          }
          if (depth < 13) {
            // poszarpany skraj: młodniki i krzaki
            if (h < 0.34) tree(x, z, pickVariant(kind, x, z, hash2(gz, gx, 451)), 0.5 + h);
            else if (h < 0.8) bush(x, z, 1.2 + h * 1.4);
          } else if (h < 0.9) {
            const s = (0.82 + hash2(gz, gx, 452) * hash2(gx, gz, 453) * 0.75) * inCutLine(kind);
            tree(x, z, pickVariant(kind, x, z, hash2(gz, gx, 451)), s);
          } else if (h < 0.955) bush(x, z, 0.9 + (h - 0.9) * 12);
          else if (h < 0.968) logs.push(x, ground(x, z), z, 0.8 + h - 0.95, hash2(gz, gx, 454));
          else if (h < 0.982) stumps.push(x, ground(x, z) - 0.08, z, 0.7 + hash2(gz, gx, 456) * 0.6, h * 731);
          else if (h < 0.987) ants.push(x, ground(x, z) - 0.05, z, 0.8 + hash2(gz, gx, 455), h);
          continue;
        }
        const F = plotAt(x, z);
        if (F.inside) {
          // zadrzewienia: pasy drzew wokół co czwartej działki i kępy śródpolne
          const belt = hash2(F.u, F.v, 462) < 0.26 && F.edge < 7;
          const copse = noise(x / 85, z / 85, 463) > 0.76;
          if ((belt && h < 0.6) || (copse && h < 0.55)) {
            if (plantable(x, z, 1.5)) {
              if (h < 0.1) bush(x, z, 1 + h * 8);
              else tree(x, z, belt && hash2(F.u, F.v, 464) < 0.45 ? V.Poplar : pickVariant(null, x, z, hash2(gz, gx, 451)), 0.8 + hash2(gx, gz, 452) * 0.5);
            }
          } else if (F.edge < 3.2) {
            // miedza: tarnina, dzika róża, samotne drzewo
            const hedge = noise(x / 130, z / 130, 456);
            if ((hedge > 0.52 ? h < 0.8 : h < 0.12) && plantable(x, z, 1)) bush(x, z, 0.8 + h);
            else if (h > 0.975 && plantable(x, z, 2)) tree(x, z, hash2(gz, gx, 457) > 0.5 ? V.Lime : hedge > 0.5 ? V.Pollard : V.Birch, 0.8 + hash2(gx, gz, 458) * 0.5);
          } else if (F.crop === 5 && h < 0.006 && plantable(x, z, 3)) stacks.push(x, ground(x, z) - 0.15, z, 0.85 + h * 40, h * 900);
          else if (h < 0.0012 && plantable(x, z, 3)) tree(x, z, V.Oak, 1.15);
          continue;
        }
        // otwarty kraj: kępy, pojedyncze drzewa, zarośla
        // skarpa: rumosz, głazy i tarnina zamiast gładkiego zbocza
        const steep = Math.hypot(height(x + 9, z) - height(x - 9, z), height(x, z + 9) - height(x, z - 9)) / 18;
        if (steep > 0.25 && h < 0.05 + 0.22 * smooth((steep - 0.25) / 0.25)) {
          if (!plantable(x, z, 1)) continue;
          const roll = hash2(gx, gz, 465);
          if (roll < 0.62) {
            // wychodnia: duży głaz i kilka odłamków niżej; promień bryły to pół skali
            const big = 1.4 + hash2(gz, gx, 466) ** 2 * 6.5 * smooth((noise(x / 60, z / 60, 467) - 0.3) / 0.35);
            for (let q = 0; q < 4; q++) {
              const s = q ? big * (0.18 + 0.3 * hash2(gx, q, gz + 468)) : big;
              const a = hash2(gz, q, gx + 469) * 6.283, off = q ? big * (0.55 + 0.5 * hash2(q, gx, gz + 470)) : 0;
              const rx = x + Math.cos(a) * off, rz = z + Math.sin(a) * off;
              rocks.push(rx, rockY(rx, rz, s), rz, s, (h * 977 + q * 0.37) % 1);
              const r = s * 0.42;
              if (s > 1.2) cell.boxes.push({ minX: rx - r, maxX: rx + r, minZ: rz - r, maxZ: rz + r });
            }
          } else if (roll < 0.85) bush(x, z, 0.8 + roll * 1.2);
          else tree(x, z, roll < 0.93 ? V.Birch : pickVariant('bor', x, z, hash2(gz, gx, 451)), 0.55 + hash2(gx, gz, 452) * 0.5);
          continue;
        }
        // zagajniki o zwartym środku i krzaczastym skraju, między nimi pastwiska
        const m = noise(x / 190, z / 190, 51) * 0.8 + noise(x / 62, z / 62, 52) * 0.2;
        const p = smooth((m - 0.44) / 0.2) * 0.72;
        if (h < p) {
          if (!plantable(x, z, 1.2)) continue;
          if (p < 0.24 || h > p * 0.8) bush(x, z, 0.9 + h * 2);
          else tree(x, z, pickVariant(null, x, z, hash2(gz, gx, 451)), 0.75 + hash2(gx, gz, 452) * 0.65);
        } else if (h > 0.985) {
          if (!plantable(x, z, 1)) continue;
          if (h > 0.998) tree(x, z, pickVariant(null, x, z, hash2(gz, gx, 451)), 0.9 + hash2(gx, gz, 452) * 0.5);
          else if (h > 0.9966) {
            const s = 0.7 + hash2(gx, gz, 459) * hash2(gz, gx, 460) * 3.2;
            rocks.push(x, rockY(x, z, s), z, s, h * 977);
            cell.boxes.push({ minX: x - s * 0.9, maxX: x + s * 0.9, minZ: z - s * 0.9, maxZ: z + s * 0.9 });
          } else bush(x, z, 0.8 + hash2(gz, gx, 461) * 1.3);
        }
      }
      if (i % 9 === 8) yield;
    }

    // ── siatki kafla ──
    const sphere = new THREE.Sphere(new THREE.Vector3(x0 + CELL / 2, 30, z0 + CELL / 2), CELL * 0.85);
    const inst = (g: THREE.BufferGeometry, m: THREE.Material, count: number): THREE.InstancedMesh => {
      const im = new THREE.InstancedMesh(g, m, count);
      im.count = 0;
      im.matrixAutoUpdate = false;
      im.receiveShadow = true;
      im.boundingSphere = sphere;
      cell.group.add(im);
      return im;
    };
    const counts = new Array<number>(GROUPS).fill(0);
    for (let k = 4; k < cell.trees.length; k += 6) counts[GROUP[cell.trees[k]]]++;
    const meshes = counts.map((c, g) => (c ? inst(kit.mid[g], kit.midMat, c) : null));
    const T = cell.trees;
    for (let k = 0; k < T.length; k += 6) {
      const h = T[k + 5];
      const s = T[k + 3] * (T[k + 4] === V.Apple ? 0.95 : 1);
      put(meshes[GROUP[T[k + 4]]]!, T[k], T[k + 1], T[k + 2], s, s * (0.9 + h * 0.25), h * 6.283, tint.setScalar(0.82 + h * 0.32));
    }
    cell.lod1 = meshes.filter((m): m is THREE.InstancedMesh => m !== null);
    const clumps = Math.ceil(T.length / 6 / 2.6);
    if (clumps) {
      const im = inst(kit.clump, kit.farMat, clumps + 4);
      let acc = 0;
      for (let k = 0; k < T.length; k += 6) {
        acc += 1;
        if (acc < 2.6) continue;
        acc -= 2.6;
        const h = T[k + 5];
        const s = T[k + 3] * (0.8 + h * 0.35);
        put(im, T[k], T[k + 1] - 0.6, T[k + 2], s, s, h * 6.283, tint.copy(farTint[GROUP[T[k + 4]]]).multiplyScalar(0.85 + h * 0.3));
      }
      cell.lod2 = im;
    }
    const reeds = reedPts.get(key);
    if (reeds) {
      for (let v = 0; v < 2; v++) {
        const im = inst(reedGeo[v], reedMat, reeds.length / 4);
        for (let k = v * 4; k < reeds.length; k += 8) {
          const x = reeds[k], z = reeds[k + 1], L = reeds[k + 2], s = reeds[k + 3];
          const ground = height(x, z);
          if (L > 0 && (ground > L + 1.6 || ground < L - 1.7)) continue;
          put(im, x, L > 0 ? Math.max(ground, L - 0.55) - 0.1 : ground - 0.1, z, s, s, s * 9, tint.setScalar(0.85 + (s - 0.6) * 0.3));
        }
        cell.detail.push(im);
      }
    }
    const scatter = (list: number[], g: THREE.BufferGeometry, m: THREE.Material, squash: number, col: number, shadow: boolean): void => {
      if (!list.length) return;
      const im = inst(g, m, list.length / 5);
      for (let k = 0; k < list.length; k += 5) put(im, list[k], list[k + 1], list[k + 2], list[k + 3], list[k + 3] * squash, list[k + 4] * 6.283, tint.set(col).multiplyScalar(0.85 + ((list[k + 4] * 7) % 1) * 0.3));
      im.castShadow = shadow;
      cell.detail.push(im);
    };
    scatter(rocks, rockGeo[Math.abs(cx + cz) % 2], rockMat, 0.75, 0xffffff, true);
    scatter(logs, logGeo, logMat, 1, 0xffffff, false);
    scatter(stumps, stumpGeo, strawMat, 1, 0xffffff, false);
    scatter(stacks, stackGeo, strawMat, 1, 0xffffff, true);
    scatter(ants, antGeo, strawMat, 1, 0xffffff, false);
    group.add(cell.group);
    cells.set(key, cell);
  }

  const dropCell = (c: Cell): void => {
    group.remove(c.group);
    for (const o of c.group.children) (o as THREE.InstancedMesh).dispose();
  };

  // ── stałe: woda, mosty, budynki, płyta lotniska ──
  const statics = buildStatics(collision, shapes, materials, textures, geos);
  group.add(statics.group);

  // ── pętla ──
  const owned = new Set<LiveBox>();
  let queue: Array<[number, number]> = [];
  let job: Generator<void, void, void> | null = null;
  let centerKey = '';
  let rush = false;
  let jobKey = '';
  let nearX = Infinity, nearZ = Infinity;
  let coverX = Infinity, coverZ = Infinity;
  let boxX = Infinity, boxZ = Infinity;
  let lastQ = 0;
  let coverDirty = false;

  const refreshNear = (px: number, pz: number): void => {
    for (const p of near) p.wood.count = p.leaves.count = 0;
    for (const b of nearBush) b.count = 0;
    nearYoung.count = 0;
    const R = quality.near + 26;
    const R2 = R * R;
    for (const c of cells.values()) {
      const x0 = c.cx * CELL, z0 = c.cz * CELL;
      if (Math.hypot(Math.max(x0 - px, 0, px - x0 - CELL), Math.max(z0 - pz, 0, pz - z0 - CELL)) > R) continue;
      const T = c.trees;
      for (let k = 0; k < T.length; k += 6) {
        const dx = T[k] - px, dz = T[k + 2] - pz;
        if (dx * dx + dz * dz > R2) continue;
        const v = T[k + 4], h = T[k + 5], s = T[k + 3];
        const sy = s * (0.9 + h * 0.25);
        const p = near[v];
        put(p.wood, T[k], T[k + 1], T[k + 2], s, sy, h * 6.283, tint.setScalar(0.8 + h * 0.3));
        put(p.leaves, T[k], T[k + 1], T[k + 2], s, sy, h * 6.283, tint.copy(leafTint[v]).multiplyScalar(0.86 + ((h * 5) % 1) * 0.28));
      }
      const B = c.bushes;
      for (let k = 0; k < B.length; k += 5) {
        const dx = B[k] - px, dz = B[k + 2] - pz;
        if (dx * dx + dz * dz > R2) continue;
        const h = B[k + 4];
        put(nearBush[h > 0.5 ? 1 : 0], B[k], B[k + 1], B[k + 2], B[k + 3] * 1.05, B[k + 3] * (0.8 + h * 0.45), h * 6.283, tint.copy(bushTint[Math.floor(h * 37) % 4]).multiplyScalar(0.8 + h * 0.3));
      }
      const Y = c.young;
      for (let k = 0; k < Y.length; k += 5) {
        const dx = Y[k] - px, dz = Y[k + 2] - pz;
        if (dx * dx + dz * dz > R2) continue;
        const h = Y[k + 4];
        put(nearYoung, Y[k], Y[k + 1], Y[k + 2], Y[k + 3], Y[k + 3] * (0.85 + h * 0.4), h * 6.283, tint.setRGB(0.8 + h * 0.3, 0.86 + h * 0.2, 0.7 + ((h * 7) % 1) * 0.3));
      }
    }
    for (const p of near) {
      flush(p.wood);
      flush(p.leaves);
      p.wood.visible = p.leaves.visible = p.wood.count > 0;
    }
    for (const b of [...nearBush, nearYoung]) {
      flush(b);
      b.visible = b.count > 0;
    }
  };

  /** Zwraca false, dopóki brakuje którejś płytki runa. */
  const refreshCover = (px: number, pz: number, budget: number): boolean => {
    const R = quality.grass;
    let complete = true;
    for (let i = Math.floor((px - R) / GC); i <= Math.floor((px + R) / GC); i++) {
      for (let j = Math.floor((pz - R) / GC); j <= Math.floor((pz + R) / GC); j++) {
        const k = ckey(i, j);
        if (coverCells.has(k)) continue;
        if (budget-- > 0) coverCells.set(k, coverCell(i, j));
        else complete = false;
      }
    }
    if (!complete) return false;
    for (const p of coverPools) p.count = 0;
    for (let i = Math.floor((px - R) / GC); i <= Math.floor((px + R) / GC); i++) {
      for (let j = Math.floor((pz - R) / GC); j <= Math.floor((pz + R) / GC); j++) {
        const cell = coverCells.get(ckey(i, j))!;
        cell.forEach((list, kind) => {
          const im = coverPools[kind];
          for (let n = 0; n < list.length; n += 5) {
            const dx = list[n] - px, dz = list[n + 2] - pz;
            if (dx * dx + dz * dz > R * R * 1.15) continue;
            const s = list[n + 3], h = list[n + 4];
            put(im, list[n], list[n + 1], list[n + 2], s, s * (0.85 + h * 0.3), h * 31, tint.setScalar(0.84 + ((h * 13) % 1) * 0.3));
          }
        });
      }
    }
    for (const p of coverPools) {
      flush(p);
      p.visible = p.count > 0;
    }
    if (coverCells.size > 260) {
      for (const k of coverCells.keys()) {
        const i = Math.floor(k / 5000) - 2000, j = (k % 5000) - 2000;
        if (Math.abs(i * GC - px) > R + 80 || Math.abs(j * GC - pz) > R + 80) coverCells.delete(k);
      }
    }
    return true;
  };

  const update = (t: number, px: number, pz: number): void => {
    if (t - lastQ > 2 || t < lastQ) {
      lastQ = t;
      kit.refresh();
      if (kit.quality !== quality) {
        quality = kit.quality;
        rCover.value.y = quality.grass;
        rBlade.value.y = bladeReach(quality);
        coverCells.clear();
        bladeCells.clear();
        coverX = nearX = bladeX = Infinity;
      }
    }
    const pcx = Math.floor(px / CELL), pcz = Math.floor(pz / CELL);
    const key = `${pcx}:${pcz}`;
    let changed = false;
    if (key !== centerKey) {
      centerKey = key;
      for (const [k, c] of cells) {
        if (Math.max(Math.abs(c.cx - pcx), Math.abs(c.cz - pcz)) <= CELL_RADIUS) continue;
        dropCell(c);
        cells.delete(k);
        changed = true;
      }
      if (job) {
        // rozpoczęty kafel, od którego gracz uciekł (teleport), nie może blokować pilnych
        const [jx, jz] = jobKey.split(':').map(Number);
        if (Math.max(Math.abs(jx - pcx), Math.abs(jz - pcz)) > CELL_RADIUS) {
          job = null;
          jobKey = '';
        }
      }
      queue = [];
      for (let dx = -CELL_RADIUS; dx <= CELL_RADIUS; dx++) {
        for (let dz = -CELL_RADIUS; dz <= CELL_RADIUS; dz++) {
          const k = `${pcx + dx}:${pcz + dz}`;
          if (!cells.has(k) && k !== jobKey) queue.push([pcx + dx, pcz + dz]);
        }
      }
      queue.sort((a, b) => (a[0] - pcx) ** 2 + (a[1] - pcz) ** 2 - ((b[0] - pcx) ** 2 + (b[1] - pcz) ** 2));
    }
    // po starcie i teleporcie najbliższe kafle od razu, potem po kawałku na klatkę
    const jumped = Math.abs(px - nearX) > 250 || Math.abs(pz - nearZ) > 250;
    rush = jumped || (rush && arrival.on);
    const urgent = (cx: number, cz: number): boolean => {
      const x0 = cx * CELL, z0 = cz * CELL;
      return rush && Math.hypot(Math.max(x0 - px, 0, px - x0 - CELL), Math.max(z0 - pz, 0, pz - z0 - CELL)) < quality.near + 40;
    };
    for (let guard = 0; guard < 4000; guard++) {
      if (!job) {
        const next = queue.shift();
        if (!next) break;
        jobKey = `${next[0]}:${next[1]}`;
        job = buildCell(next[0], next[1]);
      }
      const [jx, jz] = jobKey.split(':').map(Number);
      const now = urgent(jx, jz);
      if (job.next().done) {
        job = null;
        jobKey = '';
        changed = true;
      }
      if (!now) {
        rush = false;
        break;
      }
      if (!rushNow()) break;
    }

    if (changed || Math.abs(px - nearX) > 18 || Math.abs(pz - nearZ) > 18) {
      nearX = px;
      nearZ = pz;
      refreshNear(px, pz);
      for (const c of cells.values()) {
        const x0 = c.cx * CELL, z0 = c.cz * CELL;
        const d0 = Math.hypot(Math.max(x0 - px, 0, px - x0 - CELL), Math.max(z0 - pz, 0, pz - z0 - CELL));
        const d1 = Math.hypot(Math.max(px - x0, x0 + CELL - px), Math.max(pz - z0, z0 + CELL - pz));
        for (const m of c.lod1) m.visible = d0 < quality.mid * 1.08 + 30 && d1 > quality.near * 0.9 - 30;
        if (c.lod2) c.lod2.visible = d1 > quality.mid * 0.9 - 30;
        for (const m of c.detail) m.visible = d0 < 450;
      }
    }
    let stale = false;
    while (freshPrints.length) {
      const [ax, az, bx, bz, r] = freshPrints.pop()!;
      const x0 = Math.min(ax, bx) - r, x1 = Math.max(ax, bx) + r, z0 = Math.min(az, bz) - r, z1 = Math.max(az, bz) + r;
      if (px < x0 - 90 || px > x1 + 90 || pz < z0 - 90 || pz > z1 + 90) continue;
      for (const [cells, size] of [[bladeCells, BC], [coverCells, GC]] as const) {
        for (let i = Math.floor(x0 / size); i <= Math.floor(x1 / size); i++) for (let j = Math.floor(z0 / size); j <= Math.floor(z1 / size); j++) if (cells.delete(ckey(i, j))) stale = true;
      }
    }
    // odświeżenie w zwykłym budżecie klatki: po teleporcie (wartość nieskończona) liczy się wszystko naraz
    if (stale && bladeX < 1e6) bladeX = px + 10;
    if (stale) coverDirty = true;
    if (coverDirty || Math.abs(px - coverX) > 7 || Math.abs(pz - coverZ) > 7) {
      const far = Math.abs(px - coverX) > 120 || Math.abs(pz - coverZ) > 120;
      coverDirty = !refreshCover(px, pz, far ? (arrival.on ? 12 : 60) : 2);
      if (coverDirty && far) arrival.pending = true;
      if (!coverDirty) {
        coverX = px;
        coverZ = pz;
      }
    }
    // fabuła opuszcza i podnosi wodę także wtedy, gdy gracz stoi w miejscu
    if (Math.abs(ATMOSPHERE.uAtWater.value - bladeWater) > 0.25 && Math.abs(px) < 1430 && Math.abs(pz) < 1430) {
      bladeWater = ATMOSPHERE.uAtWater.value;
      if (bladeX < 1e6) bladeX = px + 10;
    }
    if (Math.abs(px - bladeX) > 3.5 || Math.abs(pz - bladeZ) > 3.5) {
      if (refreshBlades(px, pz, Math.abs(px - bladeX) > 60 || Math.abs(pz - bladeZ) > 60 ? (arrival.on ? 10 : 40) : 3)) {
        bladeX = px;
        bladeZ = pz;
      } else if (Math.abs(px - bladeX) > 60 || Math.abs(pz - bladeZ) > 60) arrival.pending = true;
    }
    if (changed || Math.abs(px - boxX) > 15 || Math.abs(pz - boxZ) > 15) {
      boxX = px;
      boxZ = pz;
      const others = collision.live.filter((b) => !owned.has(b));
      owned.clear();
      for (const c of cells.values()) {
        for (const b of c.boxes) {
          if (b.minX > px + 90 || b.maxX < px - 90 || b.minZ > pz + 90 || b.maxZ < pz - 90) continue;
          owned.add(b);
          others.push(b);
        }
      }
      collision.live = others;
    }
    statics.update(px, pz);
  };

  const dispose = (): void => {
    for (const c of cells.values()) dropCell(c);
    cells.clear();
    coverCells.clear();
    bladeCells.clear();
    blades.dispose();
    collision.live = collision.live.filter((b) => !owned.has(b));
    owned.clear();
    for (const s of shapes) s.mask = 0;
    for (const g of geos) g.dispose();
    for (const m of materials) m.dispose();
    for (const tx of textures) tx.dispose();
    for (const p of near) {
      p.wood.dispose();
      p.leaves.dispose();
    }
    for (const p of [...nearBush, ...coverPools]) p.dispose();
    group.clear();
    group.removeFromParent();
  };

  return { group, update, dispose };
}

// ─────────────────────────────────────────────────────────────────────────────
//  Woda, mosty, pomosty, kapliczki, osiedle, ogródki i płyta lotniska
// ─────────────────────────────────────────────────────────────────────────────

function ribbonGeometry(xz: number[], y: number[] | ((x: number, z: number) => number), from: number, to: number, half: number, lift: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const idx: number[] = [];
  const n = xz.length / 2;
  for (let i = from; i <= to; i++) {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
    const dx = xz[b * 2] - xz[a * 2], dz = xz[b * 2 + 1] - xz[a * 2 + 1];
    const l = Math.hypot(dx, dz) || 1;
    for (const s of [-1, 1]) {
      const x = xz[i * 2] - (dz / l) * half * s, z = xz[i * 2 + 1] + (dx / l) * half * s;
      pos.push(x, (Array.isArray(y) ? y[i] : y(x, z)) + lift, z);
    }
  }
  for (let i = 0; i < to - from; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  // zwrot nawinięcia: normalne muszą patrzeć w górę
  if (g.getAttribute('normal').getY(0) < 0) {
    idx.reverse();
    g.setIndex(idx);
    g.computeVertexNormals();
  }
  g.computeBoundingSphere();
  return g;
}

function buildStatics(collision: CollisionWorld, shapes: Shape[], materials: THREE.Material[], textures: THREE.Texture[], geos: THREE.BufferGeometry[]): { group: THREE.Group; update(px: number, pz: number): void } {
  const group = new THREE.Group();
  group.name = 'landscape-static';
  const std = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };
  const solidMat = std(weatherMaterial(applyAtmosphere(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88 }))));
  const glowMat = std(applyAtmosphere(new THREE.MeshBasicMaterial({ vertexColors: true })));
  const water = std(applyAtmosphere(new THREE.MeshStandardMaterial({ color: 0x35565a, roughness: 0.1, metalness: 0.4 })));
  const ditchMat = std(applyAtmosphere(new THREE.MeshStandardMaterial({ color: 0x2c3b34, roughness: 0.15, metalness: 0.3, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 })));

  const zones: Array<{ o: THREE.Object3D; x: number; z: number; r: number; far: number }> = [];
  const waters: Array<{ zone: (typeof zones)[number]; near: () => THREE.BufferGeometry; fine: THREE.Mesh | null }> = [];
  const addZone = (o: THREE.Object3D, x: number, z: number, r: number, far: number): void => {
    o.visible = false;
    group.add(o);
    zones.push({ o, x, z, r, far });
  };
  const sheet = (g: THREE.BufferGeometry, m: THREE.Material, far: number): void => {
    geos.push(g);
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, m);
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    const s = g.boundingSphere!;
    addZone(mesh, s.center.x, s.center.z, s.radius, far);
  };
  const block = (x: number, z: number, ux: number, uz: number, hx: number, hz: number): void => {
    collision.addBox(x, z, ux, uz, hx, hz, GROUND);
    shapes.push(collision.shapes[collision.shapes.length - 1]);
  };

  // ── woda płynąca ──
  /** Tafla w dwóch dokładnościach: daleka od razu, bliska (z linią brzegu) dopiero, gdy ktoś podejdzie. */
  const duo = (far: THREE.BufferGeometry, near: () => THREE.BufferGeometry, reach: number): void => {
    sheet(far, inlandWater(), reach);
    waters.push({ zone: zones[zones.length - 1], near, fine: null });
  };
  const rivers = WATERS.filter((w) => w.kind === 'river');
  /** Najbliższy punkt osi rzeki: [odległość, x, z, lustro]. */
  const toRiver = (x: number, z: number): [number, number, number, number] => {
    let best: [number, number, number, number] = [Infinity, 0, 0, 0];
    for (const v of rivers) for (let i = 0; i + 1 < v.y.length; i++) {
      const ax = v.xz[i * 2], az = v.xz[i * 2 + 1];
      if (Math.abs(ax - x) > 120 || Math.abs(az - z) > 120) continue;
      const dx = v.xz[i * 2 + 2] - ax, dz = v.xz[i * 2 + 3] - az;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
      const d = Math.hypot(x - ax - dx * t, z - az - dz * t);
      if (d < best[0]) best = [d, ax + dx * t, az + dz * t, v.y[i] + (v.y[i + 1] - v.y[i]) * t];
    }
    return best;
  };
  for (const line of WATERS) {
    const river = line.kind === 'river';
    let w: { xz: ArrayLike<number>; y: ArrayLike<number> } = line;
    if (!river) {
      // ujście: strumień dochodzi do osi rzeki, a znika dopiero pod jej taflą
      const last = line.y.length - 1, [d, x, z, y] = toRiver(line.xz[last * 2], line.xz[last * 2 + 1]);
      if (d < 70) {
        const steps = Math.max(1, Math.round(d / 20)), xz = Array.from(line.xz), ys = Array.from(line.y);
        for (let k = 1; k <= steps; k++) {
          const t = k / steps;
          xz.push(line.xz[last * 2] + (x - line.xz[last * 2]) * t, line.xz[last * 2 + 1] + (z - line.xz[last * 2 + 1]) * t);
          ys.push(line.y[last] + (y - line.y[last]) * t);
        }
        w = { xz, y: ys };
      }
    }
    const n = w.y.length;
    const opts = {
      y: w.y, half: WATER_HALF[line.kind], bed: river ? 18 : 9, speed: river ? 0.8 : 1.2,
      // tylko tam, gdzie tafla rzeki na pewno jest widoczna: na płyciźnie jej brzeg cofa się i zostałaby goła mielizna
      covered: river ? undefined : (x: number, z: number): boolean => {
        const [d, , , y] = toRiver(x, z);
        return d < WATER_HALF.river - 8 && y - getTerrainHeight(x, z) > 1.05;
      },
    };
    for (let from = 0; from < n - 1; from += 24) {
      const to = Math.min(n - 1, from + 24);
      duo(flowGeometry(w.xz, from, to, { ...opts, along: 1, across: 2 }), () => flowGeometry(w.xz, from, to, { ...opts, along: 3, across: river ? 14 : 10 }), 2600);
    }
    if (!river) continue;
    // w rzekę się nie wchodzi; przy mostach zostaje przejazd
    for (let i = 0; i < n - 1; i++) {
      const ax = w.xz[i * 2], az = w.xz[i * 2 + 1], dx = w.xz[i * 2 + 2] - ax, dz = w.xz[i * 2 + 3] - az;
      const l = Math.hypot(dx, dz) || 1;
      const mx = ax + dx / 2, mz = az + dz / 2;
      let road = false;
      for (let off = -28; off <= 28 && !road; off += 4) for (const u of [-l / 2 - 2, 0, l / 2 + 2]) {
        if (roadEdge(mx + (dx / l) * u - (dz / l) * off, mz + (dz / l) * u + (dx / l) * off) < 1.5) road = true;
      }
      if (!road) block(mx, mz, dx / l, dz / l, l / 2 + 1, 24);
      else {
        // przy moście blokujemy tylko wodę obok pokładu
        for (let off = -24; off <= 24; off += 4) {
          const x = mx - (dz / l) * off, z = mz + (dx / l) * off;
          for (let u = -l / 2; u < l / 2; u += 4) {
            const bx = x + (dx / l) * (u + 2), bz = z + (dz / l) * (u + 2);
            if (roadEdge(bx, bz) > 3.4) block(bx, bz, 1, 0, 2, 2);
          }
        }
      }
    }
  }
  // ── stawy ──
  for (const p of PONDS) {
    duo(lakeGeometry(p.poly, p.level, Math.max(12, p.r / 5), 24), () => lakeGeometry(p.poly, p.level, 6, 24), 2200);
    const zsP = p.poly.map((q) => q[1]);
    for (let z = Math.min(...zsP) + 4; z < Math.max(...zsP); z += 6) {
      const cross: number[] = [];
      for (let i = 0, j = p.poly.length - 1; i < p.poly.length; j = i++) {
        const [ax, az] = p.poly[j];
        const [ex, ez] = p.poly[i];
        if (az > z !== ez > z) cross.push(ax + ((ex - ax) * (z - az)) / (ez - az));
      }
      cross.sort((a, b) => a - b);
      for (let i = 0; i + 1 < cross.length; i += 2) if (cross[i + 1] - cross[i] > 6) block((cross[i] + cross[i + 1]) / 2, z, 1, 0, (cross[i + 1] - cross[i]) / 2 - 2, 3);
    }
  }
  // ── rowy ──
  for (const d of LAND_DITCHES) {
    const xz: number[] = [];
    for (let i = 1; i < d.length; i++) {
      const [ax, az] = d[i - 1];
      const [bx, bz] = d[i];
      const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 8);
      for (let k = i === 1 ? 0 : 1; k <= n; k++) xz.push(lerp(ax, bx, k / n), lerp(az, bz, k / n));
    }
    const n = xz.length / 2;
    let from = 0;
    for (let i = 0; i < n; i++) {
      const stop = i === n - 1 || roadEdge(xz[i * 2], xz[i * 2 + 1]) < 2 || waterEdge(xz[i * 2], xz[i * 2 + 1]) < 8;
      if (!stop && i - from < 30) continue;
      if (i - from > 1) sheet(ribbonGeometry(xz, getTerrainHeight, from, stop && i < n - 1 ? i - 1 : i, 1.7, 0.1), ditchMat, 900);
      from = stop ? i + 1 : i;
    }
  }

  const finish = (kit: Kit, x: number, z: number, r: number, far: number, extra: THREE.Object3D[] = []): void => {
    const g = kit.finish({ solid: solidMat, glow: glowMat, water }, true);
    for (const c of g.children) geos.push((c as THREE.Mesh).geometry);
    for (const e of extra) g.add(e);
    addZone(g, x, z, r, far);
  };
  const sign = (lines: string[], w: number, h: number, x: number, y: number, z: number, ry: number, bg: string, fg: string): THREE.Mesh => {
    const s: Sign = textPlane(lines, w, h, bg, fg);
    s.mat.side = THREE.DoubleSide;
    materials.push(s.mat);
    textures.push(s.tex);
    geos.push(s.geo);
    const m = new THREE.Mesh(s.geo, s.mat);
    m.position.set(x, y, z);
    m.rotation.y = ry;
    m.updateMatrix();
    m.matrixAutoUpdate = false;
    return m;
  };

  // ── mosty nad Kłosówką ──
  {
    const lines: Array<{ pts: number[]; half: number }> = ROAD_LINES.map((l) => ({ pts: Array.from(l.xz), half: ROAD_HALF[l.kind] }));
    // polne drogi co kilometr na zachód od pól też przechodzą przez rzekę (`landDeck` liczy tam pokład)
    for (let k = -10; k <= -5; k++) {
      const pts: number[] = [];
      for (let z = 4000; z <= 5100; z += 10) pts.push(k * 1000 + 300 + 70 * Math.sin(z / 310 + k), z);
      lines.push({ pts, half: 2.3 });
    }
    for (let n = FARM_BRIDGES.first; n <= FARM_BRIDGES.last; n++) lines.push({ pts: [farmTrack(n), FARM_BRIDGES.minZ, farmTrack(n), FARM_BRIDGES.maxZ], half: FARM_TRACK_HALF });
    for (const line of lines) {
      // drobne próbki wzdłuż drogi; ciągły odcinek nad doliną to jeden most
      const run: number[] = [];
      let piers = new Kit(collision, shapes);
      let pier: [number, number] | null = null;
      const endPier = (): void => {
        if (!pier) return;
        finish(piers, pier[0], pier[1], 90, 1200);
        piers = new Kit(collision, shapes);
        pier = null;
      };
      const close = (): void => {
        if (run.length >= 6) {
          const kit = new Kit(collision, shapes);
          for (let i = 2; i < run.length; i += 2) {
            const ax = run[i - 2], az = run[i - 1], bx = run[i], bz = run[i + 1];
            const ay = landDeck(ax, az) ?? getTerrainHeight(ax, az), by = landDeck(bx, bz) ?? getTerrainHeight(bx, bz);
            const l = Math.hypot(bx - ax, bz - az) || 1;
            const nx = -(bz - az) / l, nz = (bx - ax) / l;
            const w = line.half + 1;
            kit.beam(ax, ay - 0.42, az, bx, by - 0.42, bz, 0.34, 0x8d877b);
            for (const s of [-1, 1]) {
              kit.beam(ax + nx * w * s, ay - 0.2, az + nz * w * s, bx + nx * w * s, by - 0.2, bz + nz * w * s, 0.22, 0xa9a498);
              kit.beam(ax + nx * w * s, ay + 1.02, az + nz * w * s, bx + nx * w * s, by + 1.02, bz + nz * w * s, 0.07, 0x5a6a70);
              kit.beam(ax + nx * w * s, ay + 0.55, az + nz * w * s, bx + nx * w * s, by + 0.55, bz + nz * w * s, 0.04, 0x5a6a70);
              kit.beam(ax + nx * w * s, ay - 0.1, az + nz * w * s, ax + nx * w * s, ay + 1.05, az + nz * w * s, 0.07, 0x44525a);
            }
            // płyta pokładu
            const slab = new THREE.BoxGeometry(line.half * 2 + 1.6, 0.3, l + 0.2);
            slab.rotateX(-Math.atan2(by - ay, l));
            kit.add(slab, 0x57534c, (ax + bx) / 2, (ay + by) / 2 - 0.2, (az + bz) / 2, Math.atan2(bx - ax, bz - az), 0.04);
            if (i % 8 === 4) {
              const y = getTerrainHeight(ax, az);
              if (ay - y > 1) for (const s of [-0.6, 0.6]) kit.cyl(0.45, 0.6, ay - y - 0.4, ax + nx * line.half * s, y - 0.3, az + nz * line.half * s, 0x8d877b, 10);
            }
          }
          const mid = (run.length >> 2) * 2;
          finish(kit, run[mid], run[mid + 1], 80, 1600);
        }
        run.length = 0;
      };
      for (let i = 1; i < line.pts.length / 2; i++) {
        const ax = line.pts[i * 2 - 2], az = line.pts[i * 2 - 1], bx = line.pts[i * 2], bz = line.pts[i * 2 + 1];
        const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 5);
        for (let k = 0; k < n; k++) {
          const x = lerp(ax, bx, k / n), z = lerp(az, bz, k / n);
          const d = riverDist(x, z);
          if (d < 49) run.push(x, z);
          else close();
          // przyczółek: kamienny mur pod najazdem, chowa się w ziemi tam, gdzie grunt dochodzi do jezdni
          if (d >= 46 && d < DECK_END + DECK_RAMP) {
            const ex = lerp(ax, bx, (k + 1) / n), ez = lerp(az, bz, (k + 1) / n);
            const y0 = getTerrainHeight(x, z), y1 = getTerrainHeight(ex, ez), l = Math.hypot(ex - x, ez - z) || 1;
            const wall = new THREE.BoxGeometry(line.half * 2 + 1.7, 2.6, l + 0.3);
            wall.rotateX(-Math.atan2(y1 - y0, l));
            piers.add(wall, 0x837c6d, (x + ex) / 2, (y0 + y1) / 2 - 1.46, (z + ez) / 2, Math.atan2(ex - x, ez - z), 0.04);
            pier = [x, z];
          } else endPier();
        }
      }
      close();
      endPier();
    }
  }

  // ── przepusty: tam, gdzie strumień chowa się pod nasypem drogi, stoi murek z rurami ──
  for (const w of WATERS) {
    if (w.kind === 'river') continue;
    let was: boolean | null = null;
    for (let i = 0; i < w.y.length - 1; i++) {
      const ax = w.xz[i * 2], az = w.xz[i * 2 + 1], dx = w.xz[i * 2 + 2] - ax, dz = w.xz[i * 2 + 3] - az;
      const l = Math.hypot(dx, dz) || 1, n = Math.ceil(l);
      for (let k = 0; k < n; k++) {
        const x = ax + (dx * k) / n, z = az + (dz * k) / n, y = lerp(w.y[i], w.y[i + 1], k / n);
        const under = getTerrainHeight(x, z) > y + 0.25;
        if (was !== null && under !== was && roadEdge(x, z) < 26) {
          // murek stoi wzdłuż skarpy nasypu, rury patrzą w dół stoku na wodę
          const gx = getTerrainHeight(x - 3, z) - getTerrainHeight(x + 3, z), gz = getTerrainHeight(x, z - 3) - getTerrainHeight(x, z + 3), g = Math.hypot(gx, gz) || 1;
          const ux = gx / g, uz = gz / g, ry = Math.atan2(ux, uz);
          const kit = new Kit(collision, shapes);
          kit.as(Skin.Brick, () => kit.box(9, 2.3, 0.9, x + ux * 0.8, y - 1.3, z + uz * 0.8, 0x8f897c, ry));
          kit.box(9.4, 0.16, 1.15, x + ux * 0.8, y + 1, z + uz * 0.8, 0xa8a294, ry);
          for (const o of [-2.6, 0, 2.6]) {
            const px = x + uz * o, pz = z - ux * o;
            kit.beam(px + ux * 0.9, y + 0.12, pz + uz * 0.9, px + ux * 1.5, y + 0.12, pz + uz * 1.5, 0.72, 0x9a958a, 14);
            kit.beam(px + ux * 1.4, y + 0.12, pz + uz * 1.4, px + ux * 1.52, y + 0.12, pz + uz * 1.52, 0.58, 0x14181a, 14);
          }
          collision.addBox(x + ux * 0.8, z + uz * 0.8, uz, -ux, 4.6, 0.5, GROUND);
          shapes.push(collision.shapes[collision.shapes.length - 1]);
          finish(kit, x, z, 8, 500);
        }
        was = under;
      }
    }
  }

  // ── pomosty i kacze budki ──
  for (const p of PONDS) {
    const kit = new Kit(collision, shapes);
    const L = p.level;
    if (p.jetty !== undefined) {
      const c = Math.cos(p.jetty), s = Math.sin(p.jetty);
      // brzeg w kierunku jetty, pomost biegnie ku środkowi
      let r = p.r * 1.5;
      while (r > 4 && pondDist(p.x + c * r, p.z + s * r) > 2) r -= 1;
      const len = 11;
      for (let d = -2; d < len; d += 0.55) {
        const x = p.x + c * (r - d), z = p.z + s * (r - d);
        kit.box(0.48, 0.09, 1.7, x, L + 0.42 + hash2(Math.round(d * 9), Math.round(p.x), 7) * 0.03, z, 0x7a5c3c, -p.jetty);
      }
      for (let d = 0; d < len; d += 2.6) {
        for (const side of [-0.75, 0.75]) {
          const x = p.x + c * (r - d) - s * side, z = p.z + s * (r - d) + c * side;
          kit.cyl(0.09, 0.11, 2.2, x, L - 1.6, z, 0x4a3826, 8);
        }
      }
      // wiadro, wędka i ławka
      const ex = p.x + c * (r - len + 1), ez = p.z + s * (r - len + 1);
      kit.cyl(0.17, 0.13, 0.3, ex, L + 0.52, ez, 0x6a7478, 10);
      kit.beam(ex - s * 0.5, L + 0.52, ez + c * 0.5, ex - c * 2.4 - s * 0.8, L + 1.7, ez - s * 2.4 + c * 0.8, 0.018, 0x8a6a3c);
    }
    // kacza budka na palu i kaczki
    const a = p.x * 0.7 + p.z;
    const bx = p.x + Math.cos(a) * p.r * 0.25, bz = p.z + Math.sin(a) * p.r * 0.25;
    kit.cyl(0.08, 0.1, 2.4, bx, L - 1.5, bz, 0x4a3826, 8);
    kit.box(0.9, 0.55, 0.7, bx, L + 0.85, bz, 0x86623c, a);
    kit.roof(1.1, 0.4, 0.95, bx, L + 1.4, bz, 0x5e4630, a);
    kit.cyl(0.13, 0.13, 0.06, bx + Math.sin(a) * 0.36, L + 1.02, bz + Math.cos(a) * 0.36, 0x1c1610, 10);
    for (let i = 0; i < 4; i++) {
      const u = a + i * 1.9;
      const dx = p.x + Math.cos(u) * p.r * (0.32 + i * 0.07), dz = p.z + Math.sin(u) * p.r * (0.24 + i * 0.05);
      const dark = i % 2 ? 0x6b5136 : 0x55564e;
      kit.add(blob(0.24, 1, 0.1, i).scale(1.5, 0.75, 1), dark, dx, L + 0.1, dz, u);
      kit.add(blob(0.12, 1, 0.05, i + 9), i % 2 ? 0x6b5136 : 0x2c4a32, dx + Math.cos(u) * 0.3, L + 0.34, dz - Math.sin(u) * 0.3);
      kit.box(0.12, 0.04, 0.06, dx + Math.cos(u) * 0.44, L + 0.3, dz - Math.sin(u) * 0.44, 0xd09a2c, u);
    }
    finish(kit, p.x, p.z, p.r + 20, 650);
  }

  // ── kapliczki na rozstajach ──
  for (const [x, z, ry] of LAND_SHRINES) {
    const kit = new Kit(collision, shapes);
    const y = getTerrainHeight(x, z) - 0.05;
    kit.round(1.7, 0.45, 1.7, x, y, z, 0x8f897c, ry);
    kit.round(1.05, 1.5, 1.05, x, y + 0.45, z, 0xe9e2cf, ry, 0.06);
    kit.box(0.66, 0.8, 0.12, x + Math.sin(ry) * 0.5, y + 0.95, z + Math.cos(ry) * 0.5, 0x3d5a78, ry);
    kit.glow(0.12, 0.2, 0.12, x + Math.sin(ry) * 0.6, y + 1.02, z + Math.cos(ry) * 0.6, 0xffb860, ry);
    kit.roof(1.5, 0.75, 1.5, x, y + 1.95, z, 0x8a3b2c, ry);
    kit.gables(0.95, 0.72, 1.45, x, y + 1.95, z, 0xe9e2cf, ry);
    kit.box(0.09, 0.75, 0.09, x, y + 2.65, z, 0x33302a, ry);
    kit.box(0.44, 0.09, 0.09, x, y + 3.08, z, 0x33302a, ry);
    for (let i = 0; i < 9; i++) {
      const u = -0.6 + i * 0.15;
      const c = Math.cos(ry), s = Math.sin(ry);
      kit.add(blob(0.09, 0, 0.3, i), [0xc23a2a, 0xe0c040, 0x8a6fae][i % 3], x + c * u + s * 1.02, y + 0.12, z - s * u + c * 1.02);
    }
    kit.block(x, z, 0.9, 0.9, ry);
    finish(kit, x, z, 8, 700);
  }

  // ── osiedle przy lotnisku ──
  {
    const kit = new Kit(collision, shapes);
    const walls = [0xd8cdb0, 0xbfc7b4, 0xcdb49a, 0xc9c4b8, 0xb9c4c8];
    const roofs = [0x8a3b2c, 0x6d4a38, 0x55606a];
    LAND_HOUSES.forEach(([x, z, ry], i) => {
      kit.house(x, z, 9.5, 3.1 + (i % 3) * 0.15, 6.8, walls[i % 5], roofs[i % 3], ry, 0.3);
      const y = getTerrainHeight(x, z);
      const c = Math.cos(ry), s = Math.sin(ry);
      // płotek od ulicy i szopka za domem
      for (let u = -6; u <= 6; u += 0.6) if (Math.abs(u) > 1) kit.box(0.09, 0.95, 0.05, x + c * u + s * 7, y - 0.05, z - s * u + c * 7, 0xd9d2bc, ry);
      for (const v of [0.35, 0.72]) for (const half of [-3.5, 3.5]) kit.box(5, 0.07, 0.04, x + c * half + s * 7, y + v, z - s * half + c * 7, 0xc9c2ac, ry);
      if (i % 2) {
        kit.box(2.6, 2.1, 2, x + c * 3 - s * 7, y - 0.1, z - s * 3 - c * 7, 0x7a5c40, ry);
        kit.roof(3, 0.6, 2.4, x + c * 3 - s * 7, y + 2, z - s * 3 - c * 7, 0x4c4238, ry);
      }
    });
    // uliczka osiedlowa
    path(kit, [[4562, -9083], [4562, -8892]], 6, 0x6a6458);
    finish(kit, 4580, -8990, 120, 1300);
  }

  // ── ogródki działkowe ──
  {
    const A = LAND_ALLOTMENTS;
    const kit = new Kit(collision, shapes);
    const veg = [0x3f6a30, 0x5a7a34, 0x8a7a30, 0x44602c];
    let n = 0;
    for (let x = A.x0; x + A.w <= A.x1 + 1; x += A.w) {
      for (let z = A.z0; z + A.d <= A.z1 + 1; z += A.d) {
        n++;
        const cx = x + A.w / 2;
        // altanka
        const ax = x + 7, az = z + 8;
        const ay = getTerrainHeight(ax, az) - 0.05;
        const wall = [0x6f8a7a, 0xb08a58, 0x7a8ca8, 0xa86a4c, 0xc9bc98][n % 5];
        kit.round(3.6, 2.3, 3, ax, ay, az, wall, 0, 0.05);
        kit.gables(3.5, 0.9, 3, ax, ay + 2.3, az, wall);
        kit.roof(4.2, 1, 3.8, ax, ay + 2.24, az, n % 2 ? 0x55606a : 0x8a3b2c);
        kit.box(0.9, 1.8, 0.08, ax + 0.6, ay, az + 1.52, 0x3c2e22);
        kit.box(0.8, 0.7, 0.08, ax - 0.9, ay + 0.9, az + 1.52, 0x8fb0b4);
        kit.block(ax, az, 1.9, 1.6);
        // beczka na deszczówkę
        kit.cyl(0.4, 0.4, 0.95, ax + 2.4, ay, az, 0x35587a, 12);
        // grządki
        for (let r = 0; r < 5; r++) {
          const gz = z + 16 + r * 3.6;
          const gy = getTerrainHeight(cx, gz);
          kit.box(A.w - 9, 0.14, 1.5, cx + 1, gy - 0.02, gz, 0x4a3624);
          for (let u = x + 6; u < x + A.w - 3; u += 1.1) {
            const h = hash2(Math.round(u * 3), Math.round(gz), 8);
            if ((r + n) % 4 === 3) {
              kit.cyl(0.02, 0.02, 1.4, u, gy, gz, 0x8a6a3c, 5);
              kit.add(blob(0.26, 0, 0.6, r), 0x4f7a30, u, gy + 0.8, gz);
              if (h > 0.5) kit.add(blob(0.07, 0, 0.1, r), 0xc23a2a, u + 0.2, gy + 0.75, gz + 0.1);
            } else kit.add(blob(0.2 + h * 0.18, 0, 0.6, (r + n) % 7).scale(1, 0.7, 1), veg[(r + n) % 4], u, gy + 0.2, gz + (h - 0.5) * 0.5);
          }
        }
        // płotek z żerdzi
        for (let u = x + 1.5; u < x + A.w - 1; u += 2.5) for (const pz of [z + 1.5, z + A.d - 2]) {
          if (Math.abs(u - cx) < 2.5) continue;
          const py = getTerrainHeight(u, pz);
          kit.box(0.12, 1.1, 0.12, u, py - 0.05, pz, 0x6b5238);
          kit.box(2.5, 0.08, 0.06, u + 1.2, py + 0.75, pz, 0x7a6044);
        }
        // drzewko owocowe
        const tx = x + A.w - 7;
        const ty = getTerrainHeight(tx, z + 7);
        kit.cyl(0.11, 0.17, 1.6, tx, ty - 0.1, z + 7, 0x5a4632, 8);
        kit.add(blob(1.5, 1, 0.35, n), 0x4f7030, tx, ty + 2.4, z + 7);
        for (let i = 0; i < 8; i++) kit.add(blob(0.08, 0, 0.1, i), 0xc8462c, tx + Math.cos(i * 2.3) * 1.35, ty + 2.2 + (i % 3) * 0.3, z + 7 + Math.sin(i * 2.3) * 1.35);
        kit.round_block(tx, z + 7, 0.2);
      }
    }
    const gx = (A.x0 + A.x1) / 2;
    const gy = getTerrainHeight(gx, A.z1 + 5);
    for (const s of [-3, 3]) kit.cyl(0.14, 0.14, 3.4, gx + s, gy - 0.1, A.z1 + 5, 0x3c4a3a, 10);
    finish(kit, gx, (A.z0 + A.z1) / 2, 200, 1100, [sign(['ROD „ŚMIGŁO”', 'obcym i kozom wstęp wzbroniony'], 6.4, 1.3, gx, gy + 3.5, A.z1 + 5, 0, '#2f5a3a', '#f1ead2')]);
  }

  // ── płyta lotniska: łaty, zacieki, kałuże, oznaczenia i sprzęt ──
  {
    const Y = AIRPORT_Y;
    const kit = new Kit(collision, shapes);
    const c = document.createElement('canvas');
    c.width = 2048;
    c.height = 256;
    const g = c.getContext('2d')!;
    const W = 720, D = 95, X0 = 3840, Z0 = -9515;
    const sx = c.width / W, sz = c.height / D;
    let s = 7;
    const r = (): number => ((s = (s * 48271) % 2147483647) - 1) / 2147483646;
    const spot = (x: number, z: number, rx: number, rz: number, col: string, a = 0): void => {
      g.fillStyle = col;
      g.beginPath();
      g.ellipse((x - X0) * sx, (z - Z0) * sz, rx * sx, rz * sz, a, 0, Math.PI * 2);
      g.fill();
    };
    // łaty z nowszego i starszego betonu, spoiny zalane smołą
    for (let i = 0; i < 90; i++) {
      const w = 6 + r() * 26, d = 4 + r() * 14;
      const x = r() * (W - w), z = r() * (D - d);
      g.fillStyle = ['rgba(60,58,52,0.22)', 'rgba(190,184,166,0.2)', 'rgba(46,44,42,0.3)', 'rgba(150,140,118,0.2)'][i % 4];
      g.fillRect(Math.round(x / 5) * 5 * sx, Math.round(z / 5) * 5 * sz, Math.round(w / 5 + 1) * 5 * sx * (i % 3 ? 0.5 : 1), d * sz);
    }
    for (let i = 0; i < 1600; i++) spot(X0 + r() * W, Z0 + r() * D, 0.2 + r() * 1.6, 0.2 + r() * 1.1, `rgba(${40 + r() * 40},${38 + r() * 36},${34 + r() * 30},${0.06 + r() * 0.16})`, r() * 3);
    // olej i nafta przy stanowiskach, ślady kół
    for (const x of [4150, 4300, 4450]) {
      for (let i = 0; i < 46; i++) spot(x + (r() - 0.5) * 16, -9466 + (r() - 0.5) * 18, 0.3 + r() * 2.4, 0.3 + r() * 1.6, `rgba(22,20,18,${0.14 + r() * 0.3})`, r() * 3);
      g.strokeStyle = 'rgba(30,28,26,0.28)';
      g.lineWidth = 0.6 * sx;
      for (const off of [-3.4, 3.4]) {
        g.beginPath();
        g.moveTo((x + off - X0) * sx, 0);
        g.bezierCurveTo((x + off - X0) * sx, 30 * sz, (x + off * 1.3 - X0) * sx, 40 * sz, (x + off * 0.7 - X0) * sx, 62 * sz);
        g.stroke();
      }
    }
    g.strokeStyle = 'rgba(30,28,26,0.4)';
    g.lineWidth = 1.2;
    for (let i = 0; i < 60; i++) {
      let x = r() * c.width, z = r() * c.height;
      g.beginPath();
      g.moveTo(x, z);
      for (let k = 0; k < 7; k++) g.lineTo((x += (r() - 0.5) * 46), (z += (r() - 0.3) * 18));
      g.stroke();
    }
    // numery stanowisk i linie obsługi
    g.fillStyle = 'rgba(226,200,90,0.85)';
    g.font = `bold ${5 * sz}px "DejaVu Sans Condensed", Arial, sans-serif`;
    g.textAlign = 'center';
    [4150, 4300, 4450].forEach((x, i) => g.fillText(String(i + 1), (x - 8 - X0) * sx, (-9444 - Z0) * sz));
    g.strokeStyle = 'rgba(196,60,44,0.7)';
    g.lineWidth = 0.35 * sz;
    g.setLineDash([4 * sx, 2 * sx]);
    g.strokeRect((3848 - X0) * sx, (-9438 - Z0) * sz, 704 * sx, 15 * sz);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    textures.push(tex);
    const decal = std(applyAtmosphere(new THREE.MeshStandardMaterial({ map: tex, transparent: true, depthWrite: false, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 })));
    const plane = new THREE.PlaneGeometry(W, D).rotateX(-Math.PI / 2).translate(X0 + W / 2, Y + 0.058, Z0 + D / 2);
    geos.push(plane);
    const extras: THREE.Object3D[] = [new THREE.Mesh(plane, decal)];
    // kałuże
    const puddle = std(applyAtmosphere(new THREE.MeshStandardMaterial({ color: 0x3c4648, roughness: 0.04, metalness: 0.5, transparent: true, opacity: 0.8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 })));
    const pud: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 26; i++) {
      const x = 3860 + r() * 680, z = -9512 + r() * 86;
      const pts: THREE.Vector2[] = [];
      const rr = 0.8 + r() * 2.6;
      for (let k = 0; k < 14; k++) {
        const a = (k / 14) * Math.PI * 2;
        const q = rr * (0.6 + r() * 0.7);
        pts.push(new THREE.Vector2(Math.cos(a) * q * 1.5, Math.sin(a) * q));
      }
      pud.push(new THREE.ShapeGeometry(new THREE.Shape(pts)).rotateX(-Math.PI / 2).translate(x, Y + 0.062, z));
    }
    const puds = merge(pud);
    geos.push(puds);
    extras.push(new THREE.Mesh(puds, puddle));

    // skrzynie, beczki, pachołki, wózki, cysterna
    const solidBox = (x: number, z: number, w: number, d: number): void => kit.block(x, z, w / 2, d / 2);
    const crates = (x: number, z: number, seed: number): void => {
      for (let i = 0; i < 6; i++) {
        const h = hash2(seed, i, 9);
        const size = 0.9 + h * 0.5;
        const cx = x + (i % 3) * 1.6, cz = z + (i > 2 ? 0.2 : 0);
        const cy = Y + (i > 2 ? 1.05 : 0);
        kit.round(size, i > 2 ? 0.8 : 1.05, size, cx, cy, cz, [0x9a7648, 0x86653c, 0x6d7452][i % 3], h - 0.5, 0.05);
        for (const k of [0.2, 0.75]) kit.box(size + 0.04, 0.08, size + 0.04, cx, cy + k, cz, 0x5a4428, h - 0.5);
      }
      solidBox(x + 1.6, z, 4.6, 1.6);
    };
    crates(3848, -9436, 1);
    crates(3962, -9424, 2);
    crates(4520, -9426, 3);
    crates(4546, -9470, 4);
    for (const [x, z] of [[3975, -9423], [3976.1, -9423.4], [3975.4, -9422.2], [4512, -9424], [4513, -9424.3], [4550, -9490], [4550, -9491.2]] as const) {
      kit.cyl(0.42, 0.42, 1.05, x, Y, z, hash2(Math.round(x), Math.round(z), 3) > 0.5 ? 0x35587a : 0xa83a2c, 14);
      for (const k of [0.25, 0.75]) kit.cyl(0.45, 0.45, 0.07, x, Y + k, z, 0x33373a, 14);
      kit.round_block(x, z, 0.45);
    }
    for (const x of [4150, 4300, 4450]) {
      for (const [dx, dz] of [[-22, -8], [22, -8], [-22, 18], [22, 18]] as const) {
        kit.box(0.5, 0.07, 0.5, x + dx, Y + 0.04, -9466 + dz, 0x222222);
        kit.cyl(0.04, 0.2, 0.62, x + dx, Y + 0.1, -9466 + dz, 0xd85a20, 10);
        kit.cyl(0.11, 0.13, 0.12, x + dx, Y + 0.34, -9466 + dz, 0xf1ece0, 10);
      }
    }
    // platformy bagażowe i schodki
    for (const [x, z] of [[4105, -9424], [4111, -9424], [4372, -9423], [4378.5, -9423.6]] as const) {
      kit.round(3.4, 0.16, 1.7, x, Y + 0.55, z, 0x55646a);
      for (const dx of [-1.3, 1.3]) for (const dz of [-0.85, 0.85]) kit.add(new THREE.CylinderGeometry(0.26, 0.26, 0.18, 12).rotateX(Math.PI / 2), 0x1d1d1f, x + dx, Y + 0.26, z + dz);
      for (const dx of [-1.6, 1.6]) for (const dz of [-0.75, 0.75]) kit.box(0.07, 0.8, 0.07, x + dx, Y + 0.7, z + dz, 0x44504e);
      for (let i = 0; i < 5; i++) kit.round(0.6, 0.42, 0.9, x - 1.2 + i * 0.6, Y + 0.71, z + (hash2(i, Math.round(x), 4) - 0.5) * 0.4, [0x7a3f36, 0x4a5a72, 0x6b5a3a, 0x3c3c44][i % 4], 0, 0.09);
      solidBox(x, z, 3.5, 2);
    }
    // cysterna AN przy hangarze technicznym
    {
      const x = 3990, z = -9432;
      kit.box(7.4, 0.3, 2, x, Y + 0.8, z, 0x3a3d3f);
      kit.add(new THREE.CylinderGeometry(1.12, 1.12, 5, 22).rotateZ(Math.PI / 2), 0x8a9a6a, x + 0.7, Y + 2.1, z);
      for (const dx of [-1.8, 3.2]) kit.add(new THREE.SphereGeometry(1.12, 18, 10).scale(0.35, 1, 1), 0x7a8a5c, x + dx, Y + 2.1, z);
      kit.round(2, 1.9, 2.3, x - 3, Y + 0.9, z, 0x6d8a5e, 0, 0.3);
      kit.box(0.08, 0.7, 1.9, x - 4.02, Y + 1.85, z, 0x26303a);
      for (const dx of [-3, 1, 2.6]) for (const dz of [-1.05, 1.05]) kit.add(new THREE.CylinderGeometry(0.55, 0.55, 0.36, 16).rotateX(Math.PI / 2), 0x1d1d1f, x + dx, Y + 0.55, z + dz);
      extras.push(sign(['NAFTA LOTNICZA · PALENIE ZABRONIONE'], 4.6, 0.55, x + 0.7, Y + 2.1, z + 1.15, 0, '#d8cfb4', '#8a2a22'));
      solidBox(x - 0.3, z, 8, 2.6);
    }
    // donice i żywopłot przed terminalem
    for (let x = 4286; x <= 4378; x += 2.2) {
      if (Math.abs(x - 4330) < 10) continue;
      kit.round(1.8, 0.5, 1.1, x, Y, -9361, 0x8f897c, 0, 0.12);
      kit.add(blob(0.62, 1, 0.45, Math.round(x) % 9).scale(1.4, 0.85, 0.85), Math.round(x) % 3 ? 0x3f5c2a : 0x55702c, x, Y + 0.88, -9361);
      solidBox(x, -9361, 2, 1.2);
    }
    for (const x of [4315, 4345]) {
      kit.round(3.4, 0.45, 3.4, x, Y, -9358, 0x8f897c, 0, 0.2);
      for (let i = 0; i < 18; i++) kit.add(blob(0.22, 0, 0.4, i), [0xc23a2a, 0xe0c040, 0x4f7030, 0x4f7030][i % 4], x + Math.cos(i * 2.4) * (i / 18) * 1.4, Y + 0.6, -9358 + Math.sin(i * 2.4) * (i / 18) * 1.4);
      solidBox(x, -9358, 3.4, 3.4);
    }
    finish(kit, 4200, -9440, 420, 1400, extras);
  }

  // staw przeciwpożarowy: tablica i drabinka
  {
    const p = PONDS.find((q) => q.id === 'ppoz')!;
    const x = p.x - p.r - 6, z = p.z;
    const y = getTerrainHeight(x, z);
    const kit = new Kit(collision, shapes);
    kit.cyl(0.07, 0.07, 1.9, x, y - 0.1, z, 0x8a8f8c, 8);
    kit.round_block(x, z, 0.2);
    for (let i = 0; i < 3; i++) {
      kit.round(0.5, 0.45, 0.5, x + 0.2, y - 0.02, z + 1.4 + i * 0.7, 0xb03a2c);
      kit.box(0.54, 0.06, 0.54, x + 0.2, y + 0.43, z + 1.4 + i * 0.7, 0x6d2018);
    }
    finish(kit, x, z, 10, 500, [sign(['ZBIORNIK PPOŻ.', 'Kąpiel karana potrójnie'], 2.2, 0.9, x, y + 2.1, z, Math.PI / 2, '#8a2a22', '#f4efe0')]);
  }

  const update = (px: number, pz: number): void => {
    for (const z of zones) {
      const dx = px - z.x, dz = pz - z.z, r = z.far + z.r;
      z.o.visible = dx * dx + dz * dz < r * r;
    }
    let budget = 1;
    for (const w of waters) {
      const { zone } = w;
      if (!zone.o.visible) {
        if (w.fine) w.fine.visible = false;
        continue;
      }
      const near = Math.hypot(px - zone.x, pz - zone.z) < zone.r + 380;
      if (near && !w.fine && budget-- > 0) {
        w.fine = new THREE.Mesh(w.near(), inlandWater());
        w.fine.matrixAutoUpdate = false;
        geos.push(w.fine.geometry);
        group.add(w.fine);
      }
      const fine = near && w.fine !== null;
      if (w.fine) w.fine.visible = fine;
      zone.o.visible = !fine;
    }
  };
  return { group, update };
}
