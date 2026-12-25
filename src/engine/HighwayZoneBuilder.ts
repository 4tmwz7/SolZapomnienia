/**
 * HighwayZoneBuilder.ts — Autostrada Solna A-47, Osada Szyb-7 i Kopalnia Soli S-47.
 *
 * Samodzielna strefa na północ od Korony Zapory 47. Wysokość gruntu daje
 * `getHighwayZoneHeight` (null = poza strefą, rządzi teren doliny), kolizje trafiają
 * do wspólnego `CollisionWorld`. Statyczne bryły są scalane per materiał i pas 320 m,
 * powtarzalne elementy trasy idą przez `InstancedMesh`.
 */

import * as THREE from 'three';
import { tread, treadRect } from './footprints';
import { patchLanes } from './paving';
import { furnishSzyb, YARD_SLABS, yardGap, yardTrees } from './szybYard';
import { CAPITAL_LINK_ROADS, TRAILHEAD_PATH } from '../data/linkRoads';
import { weatherMaterial } from './weathering';
import { Kit } from './wildKit';
import { twoFaced } from './twoFaced';
import { mottleGround } from './weathering';
import { valleyHeight } from './Terrain';
import { treeKit, type TreeItem } from './landTrees';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GROUND, type CollisionWorld } from './Collision';
import { applyAtmosphere } from './Shaders';
import { buildDetailedVehicle, createDefaultVehicleMaterials } from './models/Vehicles';

export const HIGHWAY_X = 10;
export const HIGHWAY_Z_START = -555;
export const HIGHWAY_Z_END = -2430;
export const VILLAGE_CENTER = { x: 10, z: -2495 } as const;
export const MINE_ENTRANCE = { x: 92, z: -2505 } as const;
export const HIGHWAY_BASE_Y = 11.2;

const Y = HIGHWAY_BASE_Y;
/** Droga na koronie zapory (z ≈ -552) zostaje brukiem doliny; asfalt zaczyna się tuż za nią. */
const ZONE_SOUTH = -560;
const ZONE_NORTH = -2640;
export const ZONE_HALF = 250;
/** Do tego z strefa to tylko grobla drogi: obok biegną stare drogi i korona zapory. */
export const CAUSEWAY_END = -660;
const CAUSEWAY_HALF = 18;

// ─────────────────────────────────────────────────────────────────────────────
//  Wysokość terenu i granice
// ─────────────────────────────────────────────────────────────────────────────

function smooth01(v: number): number {
  const t = v < 0 ? 0 : v > 1 ? 1 : v;
  return t * t * (3 - 2 * t);
}

function rectDistance(x: number, z: number, x0: number, x1: number, z0: number, z1: number): number {
  return Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1));
}

/** Odległość od płaskich części strefy: pas drogi, płaskowyż osady, plac MOP. */
function flatDistance(x: number, z: number): number {
  return Math.min(
    rectDistance(x, z, HIGHWAY_X - 16, HIGHWAY_X + 16, HIGHWAY_Z_END, ZONE_SOUTH),
    rectDistance(x, z, HIGHWAY_X - 175, HIGHWAY_X + 175, -2620, -2415),
    rectDistance(x, z, -24, HIGHWAY_X, -1530, -1470),
  );
}

const inZone = (x: number, z: number): boolean => {
  const dx = Math.abs(x - HIGHWAY_X);
  return z <= ZONE_SOUTH && z >= ZONE_NORTH && dx <= ZONE_HALF && (z <= CAUSEWAY_END || dx <= CAUSEWAY_HALF);
};

/** Odległość od łączników do Solnogrodu. */
function linkGap(x: number, z: number): number {
  let best = Infinity;
  if (x < HIGHWAY_X + 16 || z > -1300) return best;
  for (const road of CAPITAL_LINK_ROADS) {
    for (let i = 1; i < road.length && road[i - 1][0] < 400; i++) {
      const [ax, az] = road[i - 1], dx = road[i][0] - ax, dz = road[i][1] - az;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
      best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
    }
  }
  return best;
}

/** Kształt zbocza, z którego powstaje siatka gruntu. */
function profile(x: number, z: number): number {
  const d = flatDistance(x, z);
  if (d <= 0) return Y;
  // przy granicy zostaje tylko długa fala: na drobnej rozjeżdżały się siatki o oczkach 12 m i 20 m
  const fine = smooth01((ZONE_HALF - Math.abs(x - HIGHWAY_X)) / 70);
  const ridge = Math.sin(x * 0.031 + z * 0.013) * 0.5 + (Math.sin(z * 0.047 - x * 0.022) * 0.3 + Math.sin(x * 0.09 + z * 0.071) * 0.2) * fine;
  let rise = smooth01(d / 100) * (28 + ridge * 11) * smooth01((-z + CAUSEWAY_END) / 240);
  // łącznik do miasta wspina się równym wykopem, a nie wprost na skarpę
  const gap = linkGap(x, z);
  if (gap < 100) {
    // z osady jest tylko 75 m do granicy strefy, więc tam wykop wychodzi niżej
    const ramp = z > -2000 ? 23 * smooth01(d / 234) : 9 * smooth01(d / 75);
    rise = ramp + (rise - ramp) * smooth01((gap - 22) / 78);
  }
  // przy zaporze zbocza dopiero wynurzają się z wody, żeby nie stała tam ściana
  const shore = smooth01((-z + CAUSEWAY_END) / 120);
  // na samej koronie zapory grobla łączy się z placem na równo, bez rowu w poprzek drogi
  const apron = smooth01((-z - 572) / 28);
  const h = (Y + rise) * (1 - smooth01(d / 14) * (1 - shore) * apron);
  // brzeg doliny wchodzi w strefę łagodnie, zamiast urywać się na jej granicy ścianą
  if (z > CAUSEWAY_END || z < CAUSEWAY_END - 50 || Math.abs(x - HIGHWAY_X) <= CAUSEWAY_HALF) return h;
  const bank = valleyHeight(x, CAUSEWAY_END + 0.5);
  return Math.max(h, bank + (h - bank) * smooth01((CAUSEWAY_END - z) / 50));
}

/** Linie siatki gruntu: odsunięcia od osi szosy i rzędy z południa na północ. */
let lattice: { cols: number[]; rows: number[]; h: Float32Array } | null = null;
const CAUSEWAY_COLS = [-34, -18, -16, -8, 0, 8, 16, 18, 34];

function groundLattice(): NonNullable<typeof lattice> {
  if (lattice) return lattice;
  const half = [0, 8, 16, 18, 22, 28, 34, 46, 58, 72, 88, 104, 115, 125, 150, 175, 190, 210, 230, 250];
  const cols = [...half.slice(1).map((v) => -v).reverse(), ...half];
  const set = new Set<number>([ZONE_SOUTH, -1540, CAUSEWAY_END, -1470, -1530, -2415, HIGHWAY_Z_END, -2620, ZONE_NORTH]);
  for (let z = ZONE_SOUTH; z > ZONE_NORTH; z -= 12) set.add(z);
  const rows = [...set].sort((a, b) => b - a);
  const h = new Float32Array(rows.length * cols.length);
  rows.forEach((z, j) => cols.forEach((dx, i) => {
    const x = HIGHWAY_X + dx;
    // poza groblą skarpa schodzi w wodę (tylko bryła, wysokości gry tam nie ma)
    h[j * cols.length + i] = inZone(x, z) ? profile(x, z) : -1;
  }));
  return (lattice = { cols, rows, h });
}

/** Wysokość na trójkącie widocznej siatki, więc nic nie lewituje i nie tonie na stoku. */
export function getHighwayZoneHeight(x: number, z: number): number | null {
  return inZone(x, z) ? latticeHeight(x, z) : null;
}

/** Skarpa grobli obok korony zapory: jej siatka wychodzi poza strefę i leży na gruncie doliny. */
export function causewaySlope(x: number, z: number): number | null {
  const dx = Math.abs(x - HIGHWAY_X);
  return z <= ZONE_SOUTH && z > CAUSEWAY_END && dx > CAUSEWAY_HALF && dx < 34 ? latticeHeight(x, z) : null;
}

function latticeHeight(x: number, z: number): number {
  const { cols, rows, h } = groundLattice();
  const dx = x - HIGHWAY_X;
  const W = cols.length;
  let lo = 0, hi = rows.length - 2;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (z > rows[m + 1]) hi = m; else lo = m + 1;
  }
  const line = rows[lo] > CAUSEWAY_END ? CAUSEWAY_COLS : cols;
  let c = 0;
  while (c < line.length - 2 && dx > line[c + 1]) c++;
  const x0 = line[c], x1 = line[c + 1];
  const i0 = line === cols ? c : cols.indexOf(x0), i1 = line === cols ? c + 1 : cols.indexOf(x1);
  const u = (dx - x0) / (x1 - x0), v = (rows[lo] - z) / (rows[lo] - rows[lo + 1]);
  const a = h[lo * W + i0], b = h[lo * W + i1], d = h[(lo + 1) * W + i0], e = h[(lo + 1) * W + i1];
  return u + v <= 1 ? a + (b - a) * u + (d - a) * v : e + (d - e) * (1 - u) + (b - e) * (1 - v);
}

/** Miejsce na trawę: 0 poza strefą, −1 na jezdni i placach, 1 zbocze. */
export function highwayCover(x: number, z: number): number {
  if (getHighwayZoneHeight(x, z) === null) return 0;
  if (z < -2417 && z > -2618) return yardGap(x, z) < 0.8 ? -1 : 1;
  return flatDistance(x, z) < 1.5 ? -1 : 1;
}

export function isInsideHighwayBounds(x: number, z: number): boolean {
  const dx = Math.abs(x - HIGHWAY_X);
  if (z >= HIGHWAY_Z_END && z <= -540 && dx <= 26) return true;
  return z >= -2590 && z <= -2410 && dx <= 165;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Tekstury i materiały
// ─────────────────────────────────────────────────────────────────────────────

function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, repeat = false): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Jasny szum do mnożenia z kolorem materiału. */
function speckle(seed: number, base: number, amp: number, dots: number): THREE.CanvasTexture {
  return canvasTexture(256, 256, (g) => {
    const rnd = makeRng(seed);
    g.fillStyle = `rgb(${base},${base},${base})`;
    g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < dots; i++) {
      const v = Math.round(base + (rnd() - 0.5) * amp);
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.fillRect(rnd() * 256, rnd() * 256, 1 + rnd() * 4, 1 + rnd() * 3);
    }
  }, true);
}

function brickTexture(): THREE.CanvasTexture {
  return canvasTexture(256, 256, (g) => {
    const rnd = makeRng(1931);
    g.fillStyle = '#b9ad9c';
    g.fillRect(0, 0, 256, 256);
    for (let row = 0; row < 16; row++) {
      for (let col = -1; col < 8; col++) {
        const v = 170 + Math.floor(rnd() * 70);
        g.fillStyle = `rgb(${v},${Math.round(v * 0.62)},${Math.round(v * 0.5)})`;
        g.fillRect(col * 32 + (row % 2) * 16 + 1, row * 16 + 1, 30, 14);
      }
    }
  }, true);
}

function corrugatedTexture(): THREE.CanvasTexture {
  return canvasTexture(256, 256, (g) => {
    const rnd = makeRng(47);
    for (let x = 0; x < 256; x += 4) {
      const v = 180 + Math.round(Math.sin((x / 16) * Math.PI * 2) * 55);
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.fillRect(x, 0, 4, 256);
    }
    for (let i = 0; i < 60; i++) {
      g.fillStyle = `rgba(120,70,40,${0.08 + rnd() * 0.18})`;
      g.fillRect(rnd() * 256, rnd() * 256, 3 + rnd() * 18, 6 + rnd() * 40);
    }
  }, true);
}

interface SignOpts {
  w?: number;
  h?: number;
  bg?: string;
  fg?: string;
  border?: string;
}

function signTexture(lines: string[], o: SignOpts = {}): THREE.CanvasTexture {
  const w = o.w ?? 768;
  const h = o.h ?? 192;
  return canvasTexture(w, h, (g) => {
    g.fillStyle = o.bg ?? '#1d5a3a';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = o.border ?? '#e9e6da';
    g.lineWidth = Math.max(4, h * 0.035);
    g.strokeRect(g.lineWidth * 1.4, g.lineWidth * 1.4, w - g.lineWidth * 2.8, h - g.lineWidth * 2.8);
    g.fillStyle = o.fg ?? '#f1efe4';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const size = Math.min((h * 0.72) / lines.length, (w * 1.55) / Math.max(...lines.map((l) => l.length)));
    g.font = `bold ${size}px "Arial Narrow", "DejaVu Sans Condensed", Arial, sans-serif`;
    lines.forEach((line, i) => g.fillText(line, w / 2, h / 2 + (i - (lines.length - 1) / 2) * size * 1.14, w * 0.9));
    const rnd = makeRng(w + h + lines[0].length);
    for (let i = 0; i < 22; i++) {
      g.fillStyle = `rgba(60,40,20,${0.05 + rnd() * 0.12})`;
      g.fillRect(rnd() * w, rnd() * h, 3 + rnd() * 26, 2 + rnd() * 10);
    }
  });
}

function glowTexture(): THREE.CanvasTexture {
  return canvasTexture(64, 64, (g) => {
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.25, 'rgba(255,255,255,0.45)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
  });
}

function makeMaterials() {
  const std = (color: number, o: THREE.MeshStandardMaterialParameters = {}, tile = 4): THREE.MeshStandardMaterial => {
    const m = new THREE.MeshStandardMaterial({ color, roughness: 0.9, metalness: 0, ...o });
    m.userData.tile = tile;
    return applyAtmosphere(m);
  };
  const glow = (color: number): THREE.MeshBasicMaterial => {
    const m = new THREE.MeshBasicMaterial({ color });
    m.userData.tile = 1;
    return applyAtmosphere(m);
  };
  const grain = speckle(7, 225, 90, 4200);
  const asphaltMap = speckle(11, 210, 130, 6000);
  const brickMap = brickTexture();
  const tinMap = corrugatedTexture();
  const paint = { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 };
  return {
    ground: mottleGround(std(0xffffff, { map: grain, vertexColors: true, roughness: 1 }, 7), 'min(240.0 - abs(p.x - 10.0), p.y + 2620.0) + smoothstep(-1540.0, -1550.0, p.y) * smoothstep(-90.0, -100.0, p.x) * 999.0'),
    // jezdnia A-47, dalej dojazd do Szybu-7; place obok nie mają osi
    asphalt: patchLanes(std(0x55534f, { map: asphaltMap, roughness: 0.82, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }, 6), `(vLaneXZ.y > -2415.0 && abs(vLaneXZ.x - ${HIGHWAY_X.toFixed(1)}) < ${ROAD_HALF.toFixed(1)}
      ? vec4(vLaneXZ.y, vLaneXZ.x - ${HIGHWAY_X.toFixed(1)}, ${ROAD_HALF.toFixed(1)}, 6.0) : vec4(vLaneXZ.yx, 1000.0, 6.0))`),
    gravel: std(0x7b705c, { map: asphaltMap, ...paint }, 3),
    lane: std(0xd9d5c6, { emissive: 0x2a2924, ...paint, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }),
    steel: std(0x9a9d98, { metalness: 0.45, roughness: 0.6 }),
    iron: std(0x45484a, { metalness: 0.55, roughness: 0.65 }),
    rust: std(0x7c4a33, { metalness: 0.35, roughness: 0.75 }),
    concrete: std(0xa9a498, { map: grain }, 3),
    brick: std(0xc9a58c, { map: brickMap }, 2.4),
    plasterA: std(0xd8c49a, { map: grain }, 3),
    plasterB: std(0xb9bfa4, { map: grain }, 3),
    plasterC: std(0xc99e86, { map: grain }, 3),
    plasterD: std(0xcfcabb, { map: grain }, 3),
    wood: std(0x6b5138, { map: grain }, 1.5),
    door: std(0x3f5a4d),
    roofTin: std(0x8d8f8a, { map: tinMap, metalness: 0.4, roughness: 0.65, side: THREE.DoubleSide }, 2),
    roofRed: std(0x8a4a38, { map: tinMap, side: THREE.DoubleSide }, 2),
    salt: std(0xd9d6ca, { map: grain, emissive: 0x141612, flatShading: true }, 2),
    rock: std(0x77716a, { map: grain, flatShading: true }, 3),
    white: std(0xe6e2d5),
    red: std(0x9c2f26),
    blue: std(0x35587a),
    frame: std(0xe4ddca),
    dark: std(0x17171a),
    window: glow(0xffc070),
    windowDim: glow(0x8a6234),
    sodium: glow(0xffb04a),
    lamp: glow(0xfff0c8),
  };
}

type Materials = ReturnType<typeof makeMaterials>;

// ─────────────────────────────────────────────────────────────────────────────
//  Scalanie statycznych brył
// ─────────────────────────────────────────────────────────────────────────────

const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
const CHUNK = 320;

class Batch {
  private parts = new Map<string, { mat: THREE.Material; cast: boolean; geos: THREE.BufferGeometry[] }>();
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler();

  /** Dokłada kopię geometrii w podanym miejscu; UV liczone z pozycji w świecie. */
  add(mat: THREE.Material, src: THREE.BufferGeometry, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, ry = 0, rx = 0, rz = 0, cast = true): void {
    const geo = src.index ? src.toNonIndexed() : src.clone();
    this.e.set(rx, ry, rz, 'YXZ');
    this.q.setFromEuler(this.e);
    this.m.compose(new THREE.Vector3(x, y, z), this.q, new THREE.Vector3(sx, sy, sz));
    geo.applyMatrix4(this.m);
    const pos = geo.getAttribute('position');
    const nor = geo.getAttribute('normal');
    const tile = (mat.userData.tile as number) || 1;
    const uv = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      const ax = Math.abs(nor.getX(i));
      const ay = Math.abs(nor.getY(i));
      const az = Math.abs(nor.getZ(i));
      const top = ay >= ax && ay >= az;
      uv[i * 2] = (top || az >= ax ? pos.getX(i) : pos.getZ(i)) / tile;
      uv[i * 2 + 1] = (top ? pos.getZ(i) : pos.getY(i)) / tile;
    }
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    const key = `${mat.uuid}:${Math.floor(z / CHUNK)}:${cast ? 1 : 0}`;
    let part = this.parts.get(key);
    if (!part) this.parts.set(key, (part = { mat, cast, geos: [] }));
    part.geos.push(geo);
  }

  box(mat: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number, ry = 0, rx = 0, rz = 0, cast = true): void {
    this.add(mat, UNIT_BOX, x, y, z, w, h, d, ry, rx, rz, cast);
  }

  cyl(mat: THREE.Material, x: number, y: number, z: number, rTop: number, rBot: number, h: number, seg = 10, rx = 0, rz = 0, cast = true): void {
    const g = new THREE.CylinderGeometry(rTop, rBot, h, seg);
    this.add(mat, g, x, y, z, 1, 1, 1, 0, rx, rz, cast);
    g.dispose();
  }

  /** Belka o przekroju `t`×`t` między dwoma punktami. */
  beam(mat: THREE.Material, a: THREE.Vector3, b: THREE.Vector3, t: number): void {
    const dir = b.clone().sub(a);
    const len = dir.length();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    const g = new THREE.BoxGeometry(t, len, t);
    g.applyQuaternion(q);
    this.add(mat, g, (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    g.dispose();
  }

  flush(into: THREE.Group): void {
    for (const part of this.parts.values()) {
      const merged = mergeGeometries(part.geos, false);
      for (const g of part.geos) g.dispose();
      if (!merged) continue;
      merged.computeBoundingSphere();
      const mesh = new THREE.Mesh(merged, part.mat);
      mesh.castShadow = part.cast;
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      into.add(mesh);
    }
    this.parts.clear();
  }
}

/** InstancedMesh pocięty na pasy wzdłuż z, żeby frustum culling odrzucał dalekie odcinki. */
function addInstanced(into: THREE.Group, geo: THREE.BufferGeometry, mat: THREE.Material, list: THREE.Matrix4[], cast: boolean): void {
  const cells = new Map<number, THREE.Matrix4[]>();
  for (const m of list) {
    const key = Math.floor(m.elements[14] / CHUNK);
    const cell = cells.get(key);
    if (cell) cell.push(m);
    else cells.set(key, [m]);
  }
  for (const cell of cells.values()) {
    const im = new THREE.InstancedMesh(geo, mat, cell.length);
    cell.forEach((m, i) => im.setMatrixAt(i, m));
    im.computeBoundingSphere();
    im.castShadow = cast;
    im.receiveShadow = true;
    im.matrixAutoUpdate = false;
    into.add(im);
  }
}

function matrixAt(x: number, y: number, z: number, ry = 0, s = 1, sy = s): THREE.Matrix4 {
  return new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)),
    new THREE.Vector3(s, sy, s),
  );
}

function glowPoints(map: THREE.Texture, color: number, size: number, pts: number[], opacity = 0.85): THREE.Points {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  geo.computeBoundingSphere();
  const mat = new THREE.PointsMaterial({ map, color, size, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const p = new THREE.Points(geo, mat);
  p.renderOrder = 3;
  return p;
}

interface Ctx {
  group: THREE.Group;
  batch: Batch;
  mats: Materials;
  collision: CollisionWorld;
  /** światła sodowe i ciepłe (halo bez PointLight) */
  sodium: number[];
  warm: number[];
  chimneys: THREE.Vector3[];
}

function solid(c: Ctx, minX: number, maxX: number, minZ: number, maxZ: number): void {
  c.collision.addAabb(minX, maxX, minZ, maxZ, GROUND);
}

function signBoard(c: Ctx, lines: string[], x: number, y: number, z: number, w: number, h: number, ry: number, o: SignOpts = {}): void {
  const tex = signTexture(lines, { h: Math.round((768 * h) / w), ...o });
  const mat = applyAtmosphere(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.75, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.22 }));
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  m.position.set(x, y, z);
  m.rotation.y = ry;
  c.group.add(m);
  c.batch.box(c.mats.iron, x - Math.sin(ry) * 0.07, y, z - Math.cos(ry) * 0.07, w + 0.1, h + 0.1, 0.1, ry);
}

/** Płaski pas nawierzchni. */
function slab(c: Ctx, mat: THREE.Material, x0: number, x1: number, z0: number, z1: number, lift: number): void {
  const step = CHUNK / 2;
  for (let a = z0; a < z1 - 1e-6; a += step) {
    const b = Math.min(z1, a + step);
    const g = new THREE.PlaneGeometry(x1 - x0, b - a);
    g.rotateX(-Math.PI / 2);
    c.batch.add(mat, g, (x0 + x1) / 2, Y + lift, (a + b) / 2, 1, 1, 1, 0, 0, 0, false);
    g.dispose();
  }
}

// ─────────────────────────────────────────────────────────────────────────────
//  Grunt
// ─────────────────────────────────────────────────────────────────────────────

function buildGround(c: Ctx): void {
  const { cols: offsets, rows: zs, h: heights } = groundLattice();

  const soil = new THREE.Color(0x66603f);
  const yard = new THREE.Color(0x6e624c);
  const turf = new THREE.Color(0x5b6636);
  const forest = new THREE.Color(0x566039);
  const rockC = new THREE.Color(0x7a7369);
  const mud = new THREE.Color(0x4c4636);
  const slope = new THREE.Color(0x4c5a35);
  const tmp = new THREE.Color();

  const vertex = (dx: number, j: number): [number, number, number] => [HIGHWAY_X + dx, heights[j * offsets.length + offsets.indexOf(dx)] - 0.03, zs[j]];
  const colorAt = (x: number, h: number, z: number): THREE.Color => {
    if (h < 5) tmp.copy(mud);
    else if (h < Y + 0.4) {
      // w osadzie klepisko zostaje przy ulicach, dalej zarasta
      if (z < -2415 && Math.abs(x - HIGHWAY_X) < 100) tmp.copy(yard).lerp(turf, smooth01((yardGap(x, z) - 1) / 7) * 0.85);
      else tmp.copy(soil);
    }
    else tmp.copy(soil).lerp(forest, smooth01((h - Y) / 6)).lerp(rockC, smooth01((h - 30) / 14));
    // przy Górze Solnej (x < -105, z < -1540) skarpa przechodzi w jej las, bez szarej krawędzi na styku siatek
    if (h > Y + 0.4) tmp.lerp(slope, 1 - smooth01((Math.hypot(Math.max(x + 105, 0), Math.max(z + 1540, 0)) - 6) / 44));
    const n = 0.9 + 0.18 * (0.5 + 0.5 * Math.sin(x * 0.17 + z * 0.11) * Math.sin(z * 0.053 - x * 0.071));
    return tmp.multiplyScalar(n);
  };

  for (let start = 0; start < zs.length - 1; start += 24) {
    const pos: number[] = [];
    const col: number[] = [];
    const uv: number[] = [];
    const push = (p: [number, number, number]): void => {
      pos.push(...p);
      const k = colorAt(p[0], p[1] + 0.03, p[2]);
      col.push(k.r, k.g, k.b);
      uv.push(p[0] / 7, p[2] / 7);
    };
    for (let j = start; j < Math.min(start + 24, zs.length - 1); j++) {
      const za = zs[j];
      const narrow = za > CAUSEWAY_END;
      const cols = narrow ? CAUSEWAY_COLS : offsets;
      for (let i = 0; i < cols.length - 1; i++) {
        // dalej na zachód leży już siatka góry: dwa zbocza naraz przenikałyby się płatami
        if (HIGHWAY_X + cols[i + 1] <= -105 && za <= -1540) continue;
        const a = vertex(cols[i], j);
        const b = vertex(cols[i + 1], j);
        const d = vertex(cols[i], j + 1);
        const e = vertex(cols[i + 1], j + 1);
        push(a); push(b); push(d);
        push(b); push(e); push(d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, c.mats.ground);
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    c.group.add(mesh);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
//  Autostrada
// ─────────────────────────────────────────────────────────────────────────────

const ROAD_HALF = 7;
const RAIL_OFFSET = 8.2;
const MOP = { x: -12, z: -1500 } as const;

function buildRoad(c: Ctx, glowMap: THREE.Texture): void {
  const { batch, mats, collision } = c;
  const X = HIGHWAY_X;
  slab(c, mats.gravel, X - 9.6, X + 9.6, HIGHWAY_Z_END, -562, 0.01);
  slab(c, mats.asphalt, X - ROAD_HALF, X + ROAD_HALF, HIGHWAY_Z_END, HIGHWAY_Z_START, 0.04);
  for (const s of [-1, 1]) slab(c, mats.lane, X + s * 6.55 - 0.09, X + s * 6.55 + 0.09, HIGHWAY_Z_END, -562, 0.05);

  const dashes: THREE.Matrix4[] = [];
  for (let z = -566; z > HIGHWAY_Z_END + 4; z -= 9) dashes.push(matrixAt(X, Y + 0.05, z));
  addInstanced(c.group, new THREE.PlaneGeometry(0.18, 4).rotateX(-Math.PI / 2), mats.lane, dashes, false);

  // bariery energochłonne (przerwa po zachodniej stronie przy MOP)
  const posts: THREE.Matrix4[] = [];
  const RAIL_SOUTH = -575;
  const RAIL_NORTH = -2418;
  for (const s of [-1, 1]) {
    const x = X + s * RAIL_OFFSET;
    const spans: Array<[number, number]> = s < 0 ? [[RAIL_SOUTH, MOP.z + 30], [MOP.z - 30, RAIL_NORTH]] : [[RAIL_SOUTH, RAIL_NORTH]];
    for (const [from, to] of spans) {
      for (let a = from; a > to; a -= 36) {
        const b = Math.max(to, a - 36);
        batch.box(mats.steel, x - s * 0.08, Y + 0.68, (a + b) / 2, 0.09, 0.34, a - b);
        collision.addBox(x, (a + b) / 2, 1, 0, 0.18, (a - b) / 2, GROUND);
      }
      for (let z = from; z >= to; z -= 12) posts.push(matrixAt(x, Y + 0.42, z));
    }
  }
  addInstanced(c.group, new THREE.BoxGeometry(0.12, 0.86, 0.16), mats.iron, posts, false);

  // latarnie sodowe co 70 m po wschodniej stronie
  const poles: THREE.Matrix4[] = [];
  const heads: THREE.Matrix4[] = [];
  const poleX = X + 9.4;
  for (let z = -610; z > HIGHWAY_Z_END; z -= 70) {
    poles.push(matrixAt(poleX, Y, z));
    heads.push(matrixAt(poleX - 2.5, Y + 8.72, z));
    c.sodium.push(poleX - 2.5, Y + 8.6, z);
    collision.addCircle(poleX, z, 0.22, GROUND);
  }
  const mast = new THREE.CylinderGeometry(0.09, 0.17, 9, 8).translate(0, 4.5, 0);
  const arm = new THREE.BoxGeometry(2.6, 0.1, 0.1).translate(-1.25, 8.95, 0);
  const hood = new THREE.BoxGeometry(0.75, 0.2, 0.4).translate(-2.5, 8.88, 0);
  addInstanced(c.group, mergeGeometries([mast, arm, hood])!, mats.iron, poles, true);
  addInstanced(c.group, new THREE.BoxGeometry(0.55, 0.08, 0.3), mats.sodium, heads, false);
  c.group.add(glowPoints(glowMap, 0xffa640, 4.2, c.sodium));

  buildKmPosts(c);

  // tablice drogowskazowe zwrócone ku jadącym na północ
  const sign = (lines: string[], z: number, w = 6.4, h = 1.6): void => {
    const x = X + 12.4;
    signBoard(c, lines, x, Y + 3.6, z, w, h, 0);
    for (const s of [-1, 1]) {
      batch.cyl(mats.steel, x + s * w * 0.38, Y + 1.5, z - 0.16, 0.08, 0.08, 3.2, 8);
      collision.addCircle(x + s * w * 0.38, z - 0.16, 0.14, GROUND);
    }
  };
  sign(['↑ OSADA SZYB-7 · 2 km'], -592);
  sign(['← MOP PRZEŁĘCZ'], -1415, 5.4);
  sign(['↑ KOPALNIA SOLI S-47 · 1 km'], -1575);
  sign(['OSADA SZYB-7'], -2402, 5.2, 1.7);

  buildMop(c);
}

function buildKmPosts(c: Ctx): void {
  const x = HIGHWAY_X + 9.1;
  const posts: THREE.Matrix4[] = [];
  const caps: THREE.Matrix4[] = [];
  const plates: THREE.BufferGeometry[] = [];
  const count = 9;
  const atlas = canvasTexture(128 * count, 64, (g) => {
    g.fillStyle = '#ecE8da';
    g.fillRect(0, 0, 128 * count, 64);
    g.fillStyle = '#17171a';
    g.font = 'bold 34px Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (let i = 0; i < count; i++) g.fillText(`A47 · ${((i + 1) / 5).toFixed(1)}`, i * 128 + 64, 34, 116);
  });
  for (let i = 0; i < count; i++) {
    const z = HIGHWAY_Z_START - (i + 1) * 200;
    posts.push(matrixAt(x, Y + 0.45, z));
    caps.push(matrixAt(x, Y + 0.96, z));
    const plate = new THREE.PlaneGeometry(0.8, 0.4);
    const uv = plate.getAttribute('uv');
    for (let k = 0; k < uv.count; k++) uv.setX(k, (uv.getX(k) + i) / count);
    plates.push(twoFaced(plate).translate(x, Y + 1.25, z));
  }
  addInstanced(c.group, new THREE.BoxGeometry(0.26, 0.9, 0.18), c.mats.white, posts, false);
  addInstanced(c.group, new THREE.BoxGeometry(0.28, 0.14, 0.2), c.mats.red, caps, false);
  const mesh = new THREE.Mesh(mergeGeometries(plates)!, applyAtmosphere(new THREE.MeshStandardMaterial({ map: atlas, roughness: 0.8 })));
  c.group.add(mesh);
}

function buildMop(c: Ctx): void {
  const { batch, mats, collision } = c;
  const { x, z } = MOP;
  slab(c, mats.asphalt, -16, HIGHWAY_X - ROAD_HALF, z - 26, z + 26, 0.03);
  for (let k = -2; k <= 2; k++) slab(c, mats.lane, -10, -4, z + k * 7 - 0.07, z + k * 7 + 0.07, 0.045);
  // barierka od strony przepaści
  batch.box(mats.steel, -19, Y + 0.68, z, 0.09, 0.34, 60);
  for (let k = -30; k <= 30; k += 6) batch.box(mats.iron, -19.1, Y + 0.42, z + k, 0.12, 0.86, 0.16);
  collision.addBox(-19, z, 1, 0, 0.18, 30, GROUND);

  // wiata ze stołem
  const wz = z + 12;
  for (const dx of [-1.6, 1.6]) {
    for (const dz of [-2.4, 2.4]) {
      batch.box(mats.wood, x - 3 + dx, Y + 1.35, wz + dz, 0.18, 2.7, 0.18);
      collision.addBox(x - 3 + dx, wz + dz, 1, 0, 0.12, 0.12, GROUND);
    }
  }
  batch.box(mats.roofRed, x - 3, Y + 2.85, wz, 4.4, 0.14, 6, 0, 0, 0.07);
  batch.box(mats.wood, x - 3, Y + 0.78, wz, 1.1, 0.09, 2.6);
  batch.box(mats.iron, x - 3, Y + 0.38, wz, 0.14, 0.76, 1.8);
  for (const s of [-1, 1]) batch.box(mats.wood, x - 3 + s * 0.95, Y + 0.46, wz, 0.4, 0.08, 2.6);
  collision.addBox(x - 3, wz, 1, 0, 1.15, 1.35, GROUND);

  // budka telefoniczna
  const bz = z - 4;
  batch.box(mats.blue, x - 2.5, Y + 2.42, bz, 1.2, 0.3, 1.2);
  batch.box(mats.blue, x - 2.5, Y + 0.5, bz, 1.06, 1.0, 1.06);
  for (const dx of [-0.52, 0.52]) for (const dz of [-0.52, 0.52]) batch.box(mats.blue, x - 2.5 + dx, Y + 1.35, bz + dz, 0.1, 2.0, 0.1);
  batch.box(mats.windowDim, x - 2.5, Y + 1.6, bz, 0.9, 1.1, 0.9);
  signBoard(c, ['TELEFON'], x - 1.88, Y + 2.42, bz, 1.1, 0.26, Math.PI / 2, { bg: '#24415e' });
  collision.addBox(x - 2.5, bz, 1, 0, 0.62, 0.62, GROUND);

  signBoard(c, ['MOP PRZEŁĘCZ'], x - 4, Y + 2.6, z - 20, 4, 0.9, Math.PI / 2);
  batch.cyl(mats.steel, x - 4.1, Y + 1.1, z - 20, 0.07, 0.07, 2.2, 8);

  // zaparkowany furgon
  const van = buildDetailedVehicle('zuk', createDefaultVehicleMaterials(), { color: 0x6b7355, wear: 0.75 });
  van.root.position.set(x + 2.5, Y + 0.05, z - 14);
  van.root.rotation.y = Math.PI;
  c.group.add(van.root);
  collision.addBox(x + 2.5, z - 14, 1, 0, 1.0, 2.4, GROUND);
  c.warm.push(x - 2.5, Y + 2.0, bz);
}

// ─────────────────────────────────────────────────────────────────────────────
//  Sosny i głazy
// ─────────────────────────────────────────────────────────────────────────────

function polylineGap(x: number, z: number, pts: ReadonlyArray<readonly [number, number]>): number {
  let best = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], dx = pts[i][0] - ax, dz = pts[i][1] - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return best;
}

function buildNature(c: Ctx): void {
  const rnd = makeRng(2430);
  const trees: TreeItem[] = [];
  const plant = (x: number, z: number): void => {
    const y = getHighwayZoneHeight(x, z);
    if (y === null || (x < -180 && z < -1540)) return;
    // łączniki do obwodnicy przecinają las
    if (CAPITAL_LINK_ROADS.some((pts) => polylineGap(x, z, pts) < 10)) return;
    // dojazd do serpentyny i żwirowy postój z ławkami
    if (polylineGap(x, z, TRAILHEAD_PATH) < 6.5 || (Math.abs(x + 126) < 12 && Math.abs(z + 2495) < 11)) return;
    const s = 0.75 + rnd() * 0.7;
    trees.push({ x, y, z, s, kind: rnd() < 0.62 ? 'sosna' : rnd() < 0.5 ? 'swierk' : 'brzoza' });
    c.collision.addCircle(x, z, 0.28 * s, GROUND);
  };
  // zagajniki po obu stronach trasy: gęsto na zboczach, luźno przy poboczu
  for (let i = 0; i < 1300; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const z = -720 - ((i + rnd()) / 1300) * 1670;
    // co kilkadziesiąt metrów las ustępuje łące
    const gap = Math.sin(z * 0.021 + side) + Math.sin(z * 0.0083 + side * 2);
    if (gap < -0.7 && i % 5) continue;
    let dx = 14 + Math.pow(rnd(), i % 4 ? 0.75 : 1.6) * (ZONE_HALF - 20);
    // omijamy MOP i tablice
    if (side < 0 && Math.abs(z - MOP.z) < 40) dx += 22;
    if (side > 0 && dx < 22 && [-1415, -1575].some((s) => z < s + 45 && z > s - 6)) dx += 12;
    plant(HIGHWAY_X + side * dx, z);
  }
  // las wokół osady
  for (let i = 0; i < 190; i++) {
    const back = i % 3 === 0;
    const x = back ? HIGHWAY_X - 150 + rnd() * 300 : HIGHWAY_X + (i % 2 ? 1 : -1) * ((i % 2 ? 160 : 100) + rnd() * 55);
    const z = back ? -2572 - rnd() * 55 : -2420 - rnd() * 165;
    plant(x, z);
  }
  for (const t of yardTrees()) {
    trees.push({ ...t, y: Y });
    c.collision.addCircle(t.x, t.z, 0.3 * t.s, GROUND);
    tread(t.x, t.z, t.x, t.z, 0.4);
  }
  // kafle po 400 m, żeby odcinanie kadrem działało
  const tiles = new Map<number, TreeItem[]>();
  for (const t of trees) {
    const k = Math.floor(t.z / 400);
    (tiles.get(k) ?? tiles.set(k, []).get(k)!).push(t);
  }
  for (const list of tiles.values()) c.group.add(treeKit().wood(list).group);

  const rocks: THREE.Matrix4[] = [];
  for (let i = 0; i < 110; i++) {
    const x = HIGHWAY_X + (rnd() < 0.5 ? -1 : 1) * (27 + rnd() * 95);
    const z = -760 - rnd() * 1620;
    const y = getHighwayZoneHeight(x, z);
    if (y === null) continue;
    const s = 0.6 + Math.pow(rnd(), 2) * 2.6;
    rocks.push(matrixAt(x, y + s * 0.15, z, rnd() * Math.PI * 2, s, s * (0.55 + rnd() * 0.5)));
    c.collision.addCircle(x, z, s * 0.8, GROUND);
  }
  addInstanced(c.group, new THREE.DodecahedronGeometry(1, 0), c.mats.rock, rocks, true);
}

// ─────────────────────────────────────────────────────────────────────────────
//  Osada Szyb-7
// ─────────────────────────────────────────────────────────────────────────────

type Side = '+x' | '-x' | '+z' | '-z';
const SIDE_DIR: Record<Side, [number, number]> = { '+x': [1, 0], '-x': [-1, 0], '+z': [0, 1], '-z': [0, -1] };

interface HouseOpts {
  x: number;
  z: number;
  /** wymiar wzdłuż X i Z */
  w: number;
  d: number;
  h: number;
  front: Side;
  wall: THREE.Material;
  roof: THREE.Material;
}

/** Dach dwuspadowy: kalenica wzdłuż osi X, podstawa 1×1, wysokość 1. */
function gableGeometry(): THREE.BufferGeometry {
  const A = [-0.5, 0, -0.5], B = [0.5, 0, -0.5], C = [0.5, 0, 0.5], D = [-0.5, 0, 0.5], E = [-0.5, 1, 0], F = [0.5, 1, 0];
  const tris = [A, E, F, A, F, B, C, F, E, C, E, D, A, D, E, B, F, C];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(tris.flat(), 3));
  g.computeVertexNormals();
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((tris.length) * 2), 2));
  return g;
}

function house(c: Ctx, o: HouseOpts): void {
  const { batch, mats } = c;
  const { x, z, w, d, h } = o;
  batch.box(mats.concrete, x, Y + 0.2, z, w + 0.16, 0.4, d + 0.16);
  batch.box(o.wall, x, Y + 0.4 + (h - 0.4) / 2, z, w, h - 0.4, d);
  const alongX = w >= d;
  const len = (alongX ? w : d) + 0.8;
  const span = (alongX ? d : w) + 1.0;
  const rise = span * 0.3;
  batch.add(o.roof, gableGeometry(), x, Y + h, z, len, rise, span, alongX ? 0 : Math.PI / 2);

  const chx = x + (alongX ? w * 0.28 : 0);
  const chz = z + (alongX ? 0 : d * 0.28);
  batch.box(mats.brick, chx, Y + h + rise * 0.75 + 0.45, chz, 0.62, rise * 0.9 + 0.5, 0.62);
  batch.box(mats.dark, chx, Y + h + rise * 1.2 + 0.78, chz, 0.72, 0.14, 0.72);
  c.chimneys.push(new THREE.Vector3(chx, Y + h + rise * 1.2 + 1.0, chz));

  const rnd = makeRng(Math.floor(Math.abs(x * 37 + z * 11)));
  for (const side of Object.keys(SIDE_DIR) as Side[]) {
    const [nx, nz] = SIDE_DIR[side];
    const width = nx !== 0 ? d : w;
    const out = (nx !== 0 ? w : d) / 2;
    const ry = nx !== 0 ? Math.PI / 2 : 0;
    const at = (u: number, off: number): [number, number] => [x + nx * (out + off) + (nx === 0 ? u : 0), z + nz * (out + off) + (nz === 0 ? u : 0)];
    const n = Math.max(1, Math.floor(width / 3.1));
    for (let i = 0; i < n; i++) {
      const u = -width / 2 + ((i + 0.5) / n) * width;
      if (side === o.front && Math.abs(u) < 1.6) continue;
      const [fx, fz] = at(u, 0.02);
      const [px, pz] = at(u, 0.05);
      const lit = side === o.front || rnd() < 0.65;
      batch.box(mats.frame, fx, Y + 1.75, fz, 1.2, 1.25, 0.08, ry);
      batch.box(lit ? (rnd() < 0.6 ? mats.window : mats.windowDim) : mats.dark, px, Y + 1.75, pz, 1.0, 1.05, 0.06, ry);
      const [mx, mz] = at(u, 0.09);
      batch.box(mats.frame, mx, Y + 1.75, mz, 0.07, 1.05, 0.03, ry);
      batch.box(mats.frame, mx, Y + 1.9, mz, 1.0, 0.07, 0.03, ry);
    }
    if (side === o.front) {
      const [dx, dz] = at(0, 0.04);
      batch.box(mats.door, dx, Y + 1.25, dz, 1.15, 2.3, 0.1, ry);
      const [sx, sz] = at(0, 0.5);
      batch.box(mats.concrete, sx, Y + 0.08, sz, 1.8, 0.16, 1.0, ry);
      const [rx, rz] = at(0, 0.45);
      batch.box(o.roof, rx, Y + 2.72, rz, 2.0, 0.1, 1.0, ry);
      const [lx, lz] = at(0.85, 0.14);
      batch.box(mats.lamp, lx, Y + 2.35, lz, 0.2, 0.26, 0.2);
      c.warm.push(lx, Y + 2.35, lz);
    }
  }
  solid(c, x - w / 2 - 0.1, x + w / 2 + 0.1, z - d / 2 - 0.1, z + d / 2 + 0.1);
  treadRect(x, z, w / 2 + 0.4, d / 2 + 0.4, 0);
}

function villageLamp(c: Ctx, x: number, z: number): void {
  c.batch.cyl(c.mats.concrete, x, Y + 2.4, z, 0.09, 0.14, 4.8, 8);
  c.batch.box(c.mats.iron, x, Y + 4.9, z, 0.6, 0.18, 0.6);
  c.batch.box(c.mats.sodium, x, Y + 4.74, z, 0.36, 0.16, 0.36);
  c.sodium.push(x, Y + 4.7, z);
  c.collision.addCircle(x, z, 0.16, GROUND);
}

function buildVillage(c: Ctx): void {
  const { batch, mats, collision } = c;

  // nawierzchnie: wjazd, rondko, uliczki
  slab(c, mats.asphalt, 3, 17, -2463.5, HIGHWAY_Z_END, 0.04);
  const ring = new THREE.RingGeometry(4, 12, 48, 1).rotateX(-Math.PI / 2);
  batch.add(mats.asphalt, ring, 10, Y + 0.05, -2475, 1, 1, 1, 0, 0, 0, false);
  // wlot na rondo rozchyla się łukami
  const mouth = new THREE.Shape([new THREE.Vector2(-7, 2463.4), new THREE.Vector2(7, 2463.4)]);
  mouth.quadraticCurveTo(7.6, 2466.6, 10.6, 2469.6);
  mouth.lineTo(8, 2473);
  mouth.lineTo(-8, 2473);
  mouth.lineTo(-10.6, 2469.6);
  mouth.quadraticCurveTo(-7.6, 2466.6, -7, 2463.4);
  batch.add(mats.asphalt, new THREE.ShapeGeometry(mouth, 8).rotateX(-Math.PI / 2), 10, Y + 0.035, 0, 1, 1, 1, 0, 0, 0, false);
  for (const [x0, x1, z0, z1, lift] of YARD_SLABS) slab(c, mats.gravel, x0, x1, z0, z1, lift);

  // wyspa ronda z masztem
  batch.cyl(mats.concrete, 10, Y + 0.18, -2475, 4, 4.2, 0.36, 28);
  batch.cyl(mats.gravel, 10, Y + 0.37, -2475, 3.6, 3.6, 0.04, 28);
  batch.cyl(mats.steel, 10, Y + 4.6, -2475, 0.07, 0.11, 8.4, 8);
  batch.box(mats.white, 11.05, Y + 8.4, -2475, 2.0, 0.55, 0.05);
  batch.box(mats.red, 11.05, Y + 7.85, -2475, 2.0, 0.55, 0.05);
  collision.addCircle(10, -2475, 4.2, GROUND);

  house(c, { x: -36, z: -2468, w: 10, d: 8, h: 3.3, front: '+x', wall: mats.plasterB, roof: mats.roofRed });
  house(c, { x: 46, z: -2485, w: 14, d: 14, h: 5.2, front: '-x', wall: mats.plasterD, roof: mats.roofTin });
  house(c, { x: -48, z: -2520, w: 18, d: 11, h: 4.4, front: '+x', wall: mats.plasterA, roof: mats.roofTin });
  house(c, { x: -62, z: -2450, w: 9, d: 8, h: 3.1, front: '+x', wall: mats.plasterC, roof: mats.roofTin });
  house(c, { x: -66, z: -2486, w: 9, d: 8, h: 3.1, front: '+x', wall: mats.brick, roof: mats.roofRed });
  house(c, { x: -26, z: -2545, w: 11, d: 8, h: 3.2, front: '+z', wall: mats.plasterA, roof: mats.roofRed });
  house(c, { x: 40, z: -2544, w: 22, d: 8, h: 3.0, front: '+z', wall: mats.wood, roof: mats.roofTin });
  house(c, { x: 52, z: -2450, w: 18, d: 8, h: 3.0, front: '-x', wall: mats.wood, roof: mats.roofTin });

  // Dyrekcja: piętro okien, szyld nad wejściem, czerwona flaga
  for (const dz of [-4.5, -1.5, 1.5, 4.5]) {
    batch.box(mats.frame, 38.97, Y + 4.3, -2485 + dz, 0.08, 1.1, 1.3);
    batch.box(mats.window, 38.93, Y + 4.3, -2485 + dz, 0.06, 0.92, 1.1);
  }
  signBoard(c, ['DYREKCJA KOPALNI S-47'], 38.4, Y + 3.22, -2485, 7, 0.75, -Math.PI / 2, { bg: '#6e1f1b', border: '#d9c79a' });
  batch.cyl(mats.steel, 38.3, Y + 4.6, -2490.5, 0.04, 0.04, 2.4, 6, 0, 0.7);
  batch.box(mats.red, 36.9, Y + 4.9, -2490.5, 1.3, 0.8, 0.05);

  signBoard(c, ['ŚWIETLICA GÓRNICZA'], -38.82, Y + 3.55, -2520, 7, 0.9, Math.PI / 2, { bg: '#2f3f56' });
  signBoard(c, ['SZCZĘŚĆ BOŻE', 'NORMA 1987: 112%'], -38.9, Y + 1.9, -2518.15, 1.5, 1.0, Math.PI / 2, { bg: '#d8cfb4', fg: '#6e1f1b', border: '#6e1f1b' });

  // przystanek PKS (otwarty na wschód, ku drodze)
  const px = -6.4, pz = -2448;
  batch.box(mats.concrete, px - 1.0, Y + 1.25, pz, 0.14, 2.5, 4.6);
  for (const s of [-1, 1]) batch.box(mats.concrete, px - 0.35, Y + 1.25, pz + s * 2.3, 1.4, 2.5, 0.12);
  batch.box(mats.roofRed, px - 0.15, Y + 2.62, pz, 2.3, 0.14, 5.2);
  batch.box(mats.wood, px - 0.65, Y + 0.5, pz, 0.5, 0.09, 3.6);
  signBoard(c, ['PKS', 'Osada Szyb-7'], px + 1.02, Y + 2.95, pz, 2.4, 0.85, Math.PI / 2, { bg: '#20456b' });
  solid(c, px - 1.1, px - 0.4, pz - 2.4, pz + 2.4);
  for (const s of [-1, 1]) solid(c, px - 1.05, px + 0.35, pz + s * 2.3 - 0.08, pz + s * 2.3 + 0.08);

  // pomnik zmiany 1962
  const mx = 10, mz = -2512;
  batch.box(mats.concrete, mx, Y + 0.2, mz, 4.2, 0.4, 3.0);
  batch.box(mats.rock, mx, Y + 1.7, mz, 2.2, 2.7, 0.9);
  batch.box(mats.salt, mx, Y + 3.35, mz, 1.0, 0.7, 0.7, 0.5);
  signBoard(c, ['ZMIANA 1962', 'PAMIĘCI GÓRNIKÓW', 'KTÓRZY NIE WYJECHALI'], mx, Y + 1.8, mz + 0.53, 1.9, 1.35, 0, { bg: '#2f2a24', fg: '#d9c79a', border: '#8a6a35' });
  for (const s of [-1, 1]) {
    batch.cyl(mats.red, mx + s * 1.3, Y + 0.55, mz + 1.1, 0.09, 0.07, 0.24, 8);
    c.warm.push(mx + s * 1.3, Y + 0.75, mz + 1.1);
  }
  solid(c, mx - 2.1, mx + 2.1, mz - 1.5, mz + 1.5);

  // ławki i hałdy opału
  for (const [bx, bz, ry] of [[1, -2512, Math.PI / 2], [19, -2512, -Math.PI / 2], [-30, -2477, 0]] as const) {
    batch.box(mats.wood, bx, Y + 0.48, bz, 1.8, 0.09, 0.5, ry);
    batch.box(mats.iron, bx, Y + 0.23, bz, 1.5, 0.46, 0.12, ry);
    collision.addBox(bx, bz, Math.cos(ry), -Math.sin(ry), 0.9, 0.3, GROUND);
  }
  for (const [hx, hz] of [[-42, -2461], [-70, -2478], [62, -2496]] as const) {
    batch.add(mats.dark, new THREE.ConeGeometry(1.5, 1.2, 8), hx, Y + 0.6, hz);
    collision.addCircle(hx, hz, 1.2, GROUND);
  }

  for (const [lx, lz] of [[-3, -2462], [23, -2462], [-3, -2491], [23, -2496], [-32, -2486], [48, -2499], [70, -2511], [-34, -2510]] as const) villageLamp(c, lx, lz);
}

// ─────────────────────────────────────────────────────────────────────────────
//  Kopalnia S-47
// ─────────────────────────────────────────────────────────────────────────────

const TOWER = { x: 112, z: -2505 } as const;

function sheaveGeometry(r: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [
    new THREE.TorusGeometry(r, 0.17, 8, 32),
    new THREE.TorusGeometry(r * 0.86, 0.07, 6, 32),
    new THREE.CylinderGeometry(0.42, 0.42, 0.55, 12).rotateX(Math.PI / 2),
  ];
  for (let i = 0; i < 4; i++) parts.push(new THREE.BoxGeometry(r * 2, 0.13, 0.11).rotateZ((i * Math.PI) / 4));
  return mergeGeometries(parts)!;
}

function buildMine(c: Ctx): THREE.Object3D[] {
  const { batch, mats, collision } = c;
  const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
  const tx = TOWER.x, tz = TOWER.z;

  // ── wieża wyciągowa 38 m ──
  const H = 33;
  const leg = (sx: number, sz: number, y: number): THREE.Vector3 => {
    const half = 5 - (y / H) * 2.2;
    return V(tx + sx * half, Y + y, tz + sz * half);
  };
  const corners: Array<[number, number]> = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  for (const [sx, sz] of corners) {
    batch.beam(mats.rust, leg(sx, sz, 0), leg(sx, sz, H), 0.55);
    batch.box(mats.concrete, tx + sx * 5, Y + 0.3, tz + sz * 5, 1.4, 0.6, 1.4);
    collision.addBox(tx + sx * 5, tz + sz * 5, 1, 0, 0.7, 0.7, GROUND);
  }
  const levels = 6;
  for (let l = 0; l < levels; l++) {
    const y0 = (l / levels) * H;
    const y1 = ((l + 1) / levels) * H;
    for (let i = 0; i < 4; i++) {
      const a = corners[i];
      const b = corners[(i + 1) % 4];
      batch.beam(mats.rust, leg(a[0], a[1], y1), leg(b[0], b[1], y1), 0.26);
      batch.beam(mats.iron, leg(a[0], a[1], y0), leg(b[0], b[1], y1), 0.14);
      batch.beam(mats.iron, leg(b[0], b[1], y0), leg(a[0], a[1], y1), 0.14);
    }
  }
  // zastrzały od strony maszyny wyciągowej
  for (const s of [-1, 1]) {
    batch.beam(mats.rust, V(tx + 2.8, Y + H, tz + s * 2.8), V(tx + 17, Y, tz + s * 5.5), 0.6);
    batch.beam(mats.iron, V(tx + 9.9, Y + H / 2, tz + s * 4.15), V(tx + 4, Y + H / 2, tz + s * 3.9), 0.2);
    batch.box(mats.concrete, tx + 17, Y + 0.3, tz + s * 5.5, 1.8, 0.6, 1.6);
    collision.addBox(tx + 17, tz + s * 5.5, 1, 0, 0.9, 0.8, GROUND);
  }
  // pomost, barierki, osie kół
  batch.box(mats.iron, tx, Y + H + 0.2, tz, 7.6, 0.3, 7.6);
  for (const s of [-1, 1]) {
    batch.box(mats.rust, tx, Y + H + 1.35, tz + s * 3.75, 7.6, 0.1, 0.1);
    batch.box(mats.rust, tx + s * 3.75, Y + H + 1.35, tz, 0.1, 0.1, 7.6);
    for (const k of [-3.75, 0, 3.75]) batch.box(mats.rust, tx + k, Y + H + 0.85, tz + s * 3.75, 0.09, 1.0, 0.09);
  }
  const wheelY = Y + 35.4;
  for (const dz of [-1.5, 1.5]) {
    for (const s of [-0.55, 0.55]) batch.beam(mats.rust, V(tx - 1.6, Y + H + 0.3, tz + dz + s), V(tx, wheelY, tz + dz + s), 0.2);
    for (const s of [-0.55, 0.55]) batch.beam(mats.rust, V(tx + 1.6, Y + H + 0.3, tz + dz + s), V(tx, wheelY, tz + dz + s), 0.2);
    batch.box(mats.iron, tx, wheelY, tz + dz, 0.3, 0.3, 1.4);
    // liny: pion do szybu i ukos do maszynowni
    batch.beam(mats.dark, V(tx - 2.55, wheelY, tz + dz), V(tx - 2.55, Y + 9, tz + dz), 0.09);
    batch.beam(mats.dark, V(tx + 1.4, wheelY + 2.15, tz + dz), V(tx + 22, Y + 6.5, tz + dz), 0.09);
  }
  batch.cyl(mats.iron, tx, Y + H + 3.6, tz, 0.06, 0.06, 2.8, 6);
  batch.box(mats.red, tx, Y + H + 5.05, tz, 0.3, 0.3, 0.3);

  const wheels: THREE.Object3D[] = [];
  const wheelGeo = sheaveGeometry(2.55);
  for (const dz of [-1.5, 1.5]) {
    const w = new THREE.Mesh(wheelGeo, mats.steel);
    w.position.set(tx, wheelY, tz + dz);
    w.castShadow = true;
    c.group.add(w);
    wheels.push(w);
  }

  // ── nadszybie: ceglany budynek z niszą bramy od strony osady ──
  const gx = MINE_ENTRANCE.x, gz = MINE_ENTRANCE.z;
  const H1 = 10;
  batch.box(mats.brick, 100.5, Y + H1 / 2, gz, 11, H1, 26);
  for (const s of [-1, 1]) batch.box(mats.brick, gx + 1.5, Y + H1 / 2, gz + s * 7.75, 3, H1, 10.5);
  batch.box(mats.brick, gx + 1.5, Y + (H1 + 4.4) / 2, gz, 3, H1 - 4.4, 5);
  batch.box(mats.concrete, 99, Y + H1 + 0.2, gz, 14.8, 0.45, 26.8);
  batch.add(mats.roofTin, gableGeometry(), 99, Y + H1 + 0.4, gz, 26, 2.6, 13.4, Math.PI / 2);
  // szyb pod wieżą
  batch.box(mats.brick, 109, Y + 4.4, gz, 6, 8.8, 9);
  batch.box(mats.concrete, 109, Y + 8.95, gz, 6.4, 0.3, 9.4);
  solid(c, 95, 106, gz - 13, gz + 13);
  solid(c, gx, 95, gz - 13, gz - 2.5);
  solid(c, gx, 95, gz + 2.5, gz + 13);
  solid(c, 106, 112, gz - 4.5, gz + 4.5);

  // brama: rama, stalowe wrota w głębi, pasy ostrzegawcze
  batch.box(mats.concrete, gx + 1.5, Y + 0.03, gz, 3, 0.06, 5);
  for (const s of [-1, 1]) {
    batch.box(mats.concrete, gx - 0.1, Y + 2.3, gz + s * 2.72, 0.35, 4.6, 0.45);
    batch.box(mats.iron, gx + 2.9, Y + 2.1, gz + s * 1.22, 0.14, 4.2, 2.36);
    for (let k = 0; k < 6; k++) batch.box(k % 2 ? mats.dark : mats.sodium, gx - 0.3, Y + 0.3 + k * 0.45, gz + s * 2.72, 0.04, 0.42, 0.46);
    batch.box(mats.windowDim, gx + 2.8, Y + 3.1, gz + s * 1.2, 0.04, 0.7, 0.9);
  }
  batch.box(mats.concrete, gx - 0.1, Y + 4.65, gz, 0.35, 0.45, 5.9);
  signBoard(c, ['KOPALNIA SOLI S-47 · SZYB GŁÓWNY'], gx - 0.16, Y + 6.3, gz, 13, 1.35, -Math.PI / 2, { bg: '#2f2a24', fg: '#e6d3a4', border: '#b08a45' });
  // reflektor nad drzwiami
  batch.box(mats.iron, gx - 0.5, Y + 5.35, gz, 1.0, 0.12, 0.12);
  batch.box(mats.iron, gx - 1.0, Y + 5.2, gz, 0.45, 0.35, 0.6, 0, 0, 0.5);
  batch.box(mats.lamp, gx - 1.08, Y + 5.02, gz, 0.3, 0.06, 0.45, 0, 0, 0.5);
  c.warm.push(gx - 1.15, Y + 4.95, gz);

  // okna łukowe nadszybia
  for (const dz of [-10.5, -6.5, 6.5, 10.5]) {
    for (const [wy, wh] of [[2.6, 2.4], [7.2, 2.2]] as const) {
      batch.box(mats.frame, gx - 0.02, Y + wy, gz + dz, 0.08, wh + 0.2, 1.7);
      batch.box(wy > 5 ? mats.window : mats.windowDim, gx - 0.06, Y + wy, gz + dz, 0.06, wh, 1.5);
      batch.box(mats.iron, gx - 0.1, Y + wy, gz + dz, 0.04, wh, 0.07);
      batch.box(mats.iron, gx - 0.1, Y + wy, gz + dz, 0.04, 0.07, 1.5);
    }
  }
  for (let dx = 95; dx <= 104; dx += 4.5) {
    for (const s of [-1, 1]) {
      batch.box(mats.frame, dx, Y + 5.2, gz + s * 13.02, 1.7, 3.2, 0.08);
      batch.box(mats.windowDim, dx, Y + 5.2, gz + s * 13.06, 1.5, 3.0, 0.06);
    }
  }

  // ── maszynownia ──
  batch.box(mats.brick, 140, Y + 3.8, gz, 11, 7.6, 12);
  batch.add(mats.roofRed, gableGeometry(), 140, Y + 7.6, gz, 13, 2.4, 12.2, Math.PI / 2);
  for (const dz of [-3.5, 0, 3.5]) batch.box(mats.window, 134.46, Y + 3.4, gz + dz, 0.06, 2.2, 1.3);
  batch.cyl(mats.brick, 143, Y + 11, gz - 8, 0.7, 1.1, 22, 12);
  c.chimneys.push(V(143, Y + 22.6, gz - 8));
  solid(c, 134.5, 145.5, gz - 6, gz + 6);
  collision.addCircle(143, gz - 8, 1.1, GROUND);

  // ── zasobniki soli ──
  for (const [sx, sz] of [[125, -2528], [125, -2539]] as const) {
    batch.cyl(mats.concrete, sx, Y + 9, sz, 4.2, 4.2, 11, 18);
    batch.cyl(mats.rust, sx, Y + 15.6, sz, 0.5, 4.4, 2.2, 18);
    batch.cyl(mats.iron, sx, Y + 2.8, sz, 4.0, 1.2, 1.6, 18);
    for (const [ax, az] of corners) batch.box(mats.iron, sx + ax * 2.9, Y + 1.8, sz + az * 2.9, 0.4, 3.6, 0.4);
    collision.addCircle(sx, sz, 4.3, GROUND);
  }

  // ── taśmociągi: z szybu na zasobnik i z zasobnika na hałdę ──
  const conveyor = (a: THREE.Vector3, b: THREE.Vector3): void => {
    const mid = a.clone().add(b).multiplyScalar(0.5);
    const d = b.clone().sub(a);
    const run = Math.hypot(d.x, d.z);
    batch.box(mats.roofTin, mid.x, mid.y, mid.z, 1.8, 1.3, d.length(), Math.atan2(d.x, d.z), -Math.atan2(d.y, run));
    for (const t of [0.35, 0.7]) {
      const p = a.clone().lerp(b, t);
      batch.box(mats.iron, p.x, (Y + p.y) / 2, p.z, 0.3, p.y - Y, 0.3);
      collision.addCircle(p.x, p.z, 0.3, GROUND);
    }
  };
  conveyor(V(110, Y + 7, gz - 5), V(125, Y + 17, -2528));
  conveyor(V(128, Y + 16, -2539), V(150, Y + 13, -2528));

  // ── hałda solno-kamienna ──
  const heap = (x: number, z: number, r: number, h: number, mat: THREE.Material, seed: number): void => {
    const g = new THREE.ConeGeometry(r, h, 18, 5);
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      if (y > h / 2 - 0.01 || y < -h / 2 + 0.01) continue;
      const k = 1 + 0.16 * Math.sin(p.getX(i) * 1.7 + seed) * Math.sin(p.getZ(i) * 1.3 + y * 0.9);
      p.setXYZ(i, p.getX(i) * k, y, p.getZ(i) * k);
    }
    g.computeVertexNormals();
    batch.add(mat, g, x, Y + h / 2 - 0.15, z);
    g.dispose();
    collision.addCircle(x, z, r * 0.9, GROUND);
  };
  heap(152, -2525, 13, 12, mats.salt, 1);
  heap(158, -2540, 9, 8, mats.rock, 4);
  heap(147, -2543, 7, 5.5, mats.salt, 9);

  // wózki kopalniane i skrzynie przy placu
  for (const [wx, wz] of [[86, -2520], [89, -2520.5], [87, -2490]] as const) {
    batch.box(mats.rust, wx, Y + 0.8, wz, 1.8, 0.9, 1.2);
    batch.add(mats.salt, new THREE.DodecahedronGeometry(0.62, 0), wx, Y + 1.3, wz, 1.3, 0.6, 0.9);
    for (const s of [-0.6, 0.6]) batch.cyl(mats.iron, wx + s, Y + 0.25, wz, 0.25, 0.25, 1.35, 10, Math.PI / 2);
    collision.addBox(wx, wz, 1, 0, 0.95, 0.65, GROUND);
  }
  return wheels;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Dym z kominów
// ─────────────────────────────────────────────────────────────────────────────

const PUFFS = 7;

function buildSmoke(chimneys: THREE.Vector3[], map: THREE.Texture): { points: THREE.Points; update(t: number): void } {
  const pos = new Float32Array(chimneys.length * PUFFS * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({ map, color: 0x8d8a86, size: 2.4, transparent: true, opacity: 0.2, depthWrite: false, fog: true });
  const points = new THREE.Points(geo, mat);
  const update = (t: number): void => {
    chimneys.forEach((c, i) => {
      for (let k = 0; k < PUFFS; k++) {
        const age = (t * 0.11 + k / PUFFS + i * 0.137) % 1;
        const j = (i * PUFFS + k) * 3;
        pos[j] = c.x + age * age * 3.2 + Math.sin(t * 0.7 + k * 1.9) * age * 0.5;
        pos[j + 1] = c.y + age * 5.5;
        pos[j + 2] = c.z + Math.cos(t * 0.5 + k * 2.3 + i) * age * 0.7;
      }
    });
    geo.attributes.position.needsUpdate = true;
  };
  update(0);
  geo.computeBoundingSphere();
  if (geo.boundingSphere) geo.boundingSphere.radius += 8;
  return { points, update };
}

// ─────────────────────────────────────────────────────────────────────────────
//  Całość
// ─────────────────────────────────────────────────────────────────────────────

export function buildHighwayZone(collision: CollisionWorld): { group: THREE.Group; update(t: number): void } {
  const group = new THREE.Group();
  group.name = 'highway-zone';
  const c: Ctx = { group, batch: new Batch(), mats: makeMaterials(), collision, sodium: [], warm: [], chimneys: [] };
  const glowMap = glowTexture();

  buildGround(c);
  // droga dopisuje do `sodium` tylko latarnie trasy, zanim osada doda swoje
  buildRoad(c, glowMap);
  const roadLamps = c.sodium.length;
  buildNature(c);
  buildVillage(c);
  const wheels = buildMine(c);
  c.batch.flush(group);
  const kit = new Kit(collision, []);
  furnishSzyb(kit, collision);
  const plain = applyAtmosphere(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88 }));
  group.add(kit.finish({ solid: weatherMaterial(plain), glow: plain, water: plain }));

  group.add(glowPoints(glowMap, 0xffa640, 2.8, c.sodium.slice(roadLamps)));
  group.add(glowPoints(glowMap, 0xffc880, 1.5, c.warm, 0.75));
  const beacon = glowPoints(glowMap, 0xff3020, 5, [TOWER.x, Y + 38.05, TOWER.z]);
  group.add(beacon);

  const smoke = buildSmoke(c.chimneys, glowMap);
  group.add(smoke.points);

  // jedyne prawdziwe światła strefy
  const light = (color: number, intensity: number, distance: number, x: number, y: number, z: number): void => {
    const l = new THREE.PointLight(color, intensity, distance, 2);
    l.position.set(x, y, z);
    group.add(l);
  };
  light(0xffb066, 90, 36, 10, Y + 7, -2466);
  light(0xffb066, 60, 30, -28, Y + 4.5, -2474);
  light(0xffd9a0, 75, 28, MINE_ENTRANCE.x - 2.2, Y + 4.8, MINE_ENTRANCE.z);

  const update = (t: number): void => {
    wheels[0].rotation.z = t * 1.35;
    wheels[1].rotation.z = -t * 1.35;
    (beacon.material as THREE.PointsMaterial).opacity = Math.sin(t * 2.6) > 0.2 ? 0.95 : 0.18;
    smoke.update(t);
  };
  return { group, update };
}
