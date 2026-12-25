/**
 * WildlandsBuilder.ts — północ i zachód województwa w scenie: miejsca (budowane, gdy gracz
 * się zbliża), drogi i rzeka (odcinkami), mosty, gęsty las (komórki 250 m) i daleki plan
 * widoczny z Góry Solnej i z samolotu.
 */

import * as THREE from 'three';
import { TileLoader, arrival, rushNow } from './arrival';
import { weatherMaterial } from './weathering';
import { WILD_DAM, WILD_FORESTS, WILD_PLACES, WILD_PONDS } from '../data/wildlands';
import { GROUND, type CollisionWorld, type LiveBox, type Shape } from './Collision';
import { applyAtmosphere, roundLights } from './Shaders';
import { getTerrainHeight } from './Terrain';
import { flowGeometry, inlandWater, lakeGeometry } from './InlandWater';
import { Kit, deadTree, lowPlants, merge, textPlane, type Sign } from './wildKit';
import { BUSH_TINT, V, treeKit, underwood, type TreeItem, type TreeKind } from './landTrees';
import { PLACE_BUILDERS, placeMarkers, type Spin } from './wildPlaces';
import { seaRoadDistance } from './SeaBuilder';
import { BRIDGES, RIVER_LINE, ROAD_HALF, ROAD_LINES, STREAM_HALF, STREAM_LINES, clamp, hash2, meshHeight, nearLine, nearPond, pondLevels, wildMask, nearRoadDistance, noise, pointInPoly, wildDeck, wildReserved, type Line } from './wildTerrain';

const CELL = 200;
const TREE_RADIUS = 3;
const SEGMENT = 24;
const MAST_H = 300;

export interface Wildlands {
  group: THREE.Group;
  update(t: number, playerX: number, playerZ: number): void;
  dispose(): void;
}

interface TreeCell { group: THREE.Group; boxes: LiveBox[]; meshes: THREE.InstancedMesh[]; woods: ReturnType<ReturnType<typeof treeKit>['cluster']> | null }
interface Strip { line: Line; from: number; to: number; x: number; z: number; group: THREE.Group | null }

/** Drogowskazy: punkt przy skrzyżowaniu i kierunki. */
const SIGNPOSTS: Array<[number, number, string[]]> = [
  [1640, -6785, ['← TĘŻNIE 9 km', '← Kamieniołom · Puszcza']],
  [-3290, -5030, ['Kamieniołom „Turkus” 1', 'Puszcza Solna 5 →', 'Tężnie 4 ↙']],
  [-4620, -4320, ['Zapora · Kamionka ↓', 'Tężnie ←  ·  Solnogród →']],
  [-6880, -3505, ['Kamionka · wiatraki ↓', 'Morze ←  ·  zapora →']],
  [-6740, -2170, ['Kamionka →', 'Wiatraki ↓ · Tężnie ↑']],
  [-7990, -3450, ['Klasztor · Solny Dół ↑', 'Warzelnie ←  Tężnie →']],
  [-10005, -3165, ['Kurort „Słone Piaski” ↓', 'Tężnie →']],
  [-9790, 2400, ['Warzelnie · Tężnie ↑', 'Kurort ←']],
  [-6170, 2385, ['Wiatraki · Tężnie ↑', 'Brzozówka ↓']],
  [-8175, 2430, ['Borki ↓']],
  [-3890, -5425, ['Puszcza Solna ↑', 'Turkus ← · Solnogród →']],
  [-4800, -9580, ['Leśniczówka · wieża →', 'Radioteleskop ← · Turkus ↓']],
  [-7700, -11670, ['Kurhany →', 'Solny Dół ↙ · Tartak ↘']],
  [-1180, -11460, ['Lipowiec →', 'Kurhany ← · Tartak ↙']],
  [2500, -10420, ['Puszcza Solna ←', 'Solnogród ↓']],
  [2760, -10480, ['Jezioro Północne →', 'Ośrodek „Hutnik” 3 km']],
  [5830, -11075, ['Ruiny zamku ↑', 'Maszt · skansen →']],
  [7520, -10770, ['↑ RTCN · Skansen · PGR', 'Góry →  ·  Jezioro ←']],
  [2310, -11520, ['↑ PGR „Przodownik”']],
  [9520, -7340, ['Poligon · Zarzecze →', 'Solnogród ↓']],
  [2530, -7345, ['Lipowiec · Puszcza ↑']],
  [11360, -530, ['Podgórze →']],
];

/** Polna droga: dwie wyjeżdżone koleiny, kępy trawy pośrodku, kamyki i brzegi ginące w poboczu. */
function dirtRoadTexture(): THREE.CanvasTexture {
  const W = 128;
  const H = 256;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext('2d')!;
  const img = ctx.createImageData(W, H);
  // szum powtarzalny wzdłuż drogi, żeby kafel nie miał szwu
  const n = (x: number, y: number, cell: number, seed: number): number => {
    const rows = H / cell;
    const u = x / cell;
    const v = y / cell;
    const i = Math.floor(u);
    const j = Math.floor(v);
    const f = (t: number): number => t * t * (3 - 2 * t);
    const h = (a: number, b: number): number => hash2(a, ((b % rows) + rows) % rows, seed);
    const top = h(i, j) + (h(i + 1, j) - h(i, j)) * f(u - i);
    const low = h(i, j + 1) + (h(i + 1, j + 1) - h(i, j + 1)) * f(u - i);
    return top + (low - top) * f(v - j);
  };
  const mix = (a: number, b: number, t: number): number => a + (b - a) * Math.max(0, Math.min(1, t));
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const broad = n(x, y, 32, 1);
      const mid = n(x, y, 8, 2);
      const fine = n(x, y, 2, 3);
      const off = Math.abs((x + 0.5) / W - 0.5 + (broad - 0.5) * 0.05) * 2;
      const rut = Math.exp(-(((off - 0.3) / 0.13) ** 2));
      const grass = Math.max(1 - off / 0.17, (off - 0.52) / 0.3) + (mid - 0.5) * 1.3;
      const g = Math.max(0, Math.min(1, grass));
      const k = 0.86 + fine * 0.2 + (mid - 0.5) * 0.16 - rut * 0.2;
      const stone = fine > 0.93 && rut < 0.7 ? 26 : 0;
      const o = (y * W + x) * 4;
      img.data[o] = mix(134, 88, g) * k + stone;
      img.data[o + 1] = mix(114, 96, g) * k + stone;
      img.data[o + 2] = mix(86, 52, g) * k + stone;
      img.data[o + 3] = 255 * Math.max(0, Math.min(1, (0.98 - off + (mid - 0.5) * 0.35) / 0.3));
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export function buildWildlands(collision: CollisionWorld): Wildlands {
  const group = new THREE.Group();
  group.name = 'wildlands';
  const shapes: Shape[] = [];
  const materials: THREE.Material[] = [];
  const std = (o: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial => {
    const m = applyAtmosphere(new THREE.MeshStandardMaterial({ roughness: 0.88, metalness: 0, vertexColors: true, ...o }));
    materials.push(m);
    return m;
  };
  const solid = weatherMaterial(std({}));
  const glow = applyAtmosphere(new THREE.MeshBasicMaterial({ vertexColors: true }));
  materials.push(glow);
  const pool = std({ roughness: 0.15, metalness: 0.3 });
  const road = std({ polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const mark = std({ polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  const mats = { solid, glow, water: pool };
  const dirtTex = dirtRoadTexture();
  const dirt = std({ map: dirtTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const signs: Sign[] = [];
  const spin: Spin[] = [];
  getTerrainHeight(-7000, -3000); // liczy niwelety i mosty przed pierwszym użyciem

  const kit3 = treeKit();
  const plants = lowPlants();
  const dead = deadTree();
  /** Krzewy i podrost znikają z daleka jak pełne drzewa, więc biorą ich materiały. */
  const under = underwood();
  const bushMat = kit3.full[V.Apple].leafMat, youngMat = kit3.full[V.Spruce].leafMat;
  /** Drzewa dopisane spoza siatki lasu (wierzby nad wodą, zieleń wokół miejsc), wg komórki. */
  const extra = new Map<string, TreeItem[]>();
  const addTree = (x: number, z: number, s: number, kind: TreeKind): void => {
    const key = `${Math.floor(x / CELL)}:${Math.floor(z / CELL)}`;
    let list = extra.get(key);
    if (!list) extra.set(key, (list = []));
    list.push({ x, y: getTerrainHeight(x, z), z, s, kind });
  };
  const bushAt = (list: number[], x: number, y: number, z: number, s: number, r: number): void => {
    list.push(x, y - 0.1, z, 1.15 * s, r - Math.floor(r));
  };
  const treeMat = std({ side: THREE.DoubleSide });
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const pos = new THREE.Vector3();
  const size = new THREE.Vector3();
  const tint = new THREE.Color();
  /** Lista piątek [x, y, z, skala, los] → InstancedMesh. */
  const instances = (geo: THREE.BufferGeometry, list: number[], parent: THREE.Group, mat: THREE.Material = treeMat, hues?: readonly number[]): THREE.InstancedMesh | null => {
    if (!list.length) return null;
    const im = new THREE.InstancedMesh(geo, mat, list.length / 5);
    for (let k = 0; k < list.length; k += 5) {
      const s = list[k + 3];
      const r = list[k + 4];
      m4.compose(pos.set(list[k], list[k + 1], list[k + 2]), q.setFromAxisAngle(up, r * 6.283), size.set(s, s * (0.85 + ((r * 7) % 1) * 0.35), s));
      im.setMatrixAt(k / 5, m4);
      const v = 0.82 + ((r * 13) % 1) * 0.3;
      if (hues) tint.set(hues[Math.floor(r * 7.99) % hues.length]).multiplyScalar(v);
      else tint.setRGB(v, v, v * 0.96);
      im.setColorAt(k / 5, tint);
    }
    im.computeBoundingSphere();
    im.receiveShadow = true;
    parent.add(im);
    return im;
  };

  /** Krzewy w dwóch pokrojach, wybieranych losem z listy. */
  const thickets = (list: number[], parent: THREE.Group): Array<THREE.InstancedMesh | null> => [0, 1].map((v) => {
    const own: number[] = [];
    for (let k = 0; k < list.length; k += 5) if ((list[k + 4] * 97) % 1 > 0.5 === (v === 1)) own.push(...list.slice(k, k + 5));
    return instances(under.thicket[v], own, parent, bushMat, BUSH_TINT);
  });

  // ── miejsca ──
  const places = new Map<string, THREE.Group>();
  const buildPlace = (i: number): void => {
    const p = WILD_PLACES[i];
    const root = new THREE.Group();
    root.name = `wild-${p.id}`;
    const kit = new Kit(collision, shapes);
    const plant = (x: number, z: number, s: number, kind: TreeKind): void => {
      addTree(x, z, s, kind);
      kit.round_block(x, z, 0.32 * s);
    };
    const ctx = { kit, p, group: root, solid, spin, signs, plant };
    PLACE_BUILDERS[p.kind](ctx);
    placeMarkers(ctx);
    root.add(kit.finish(mats));
    plantAround(i, root);
    places.set(p.id, root);
    group.add(root);
  };

  /** Zieleń wokół miejsca: tylko tam, gdzie nic nie stoi i nie biegnie droga. */
  const plantAround = (index: number, root: THREE.Group): void => {
    const p = WILD_PLACES[index];
    const park = p.kind === 'zdroj';
    const open = p.kind === 'poligon' || p.kind === 'warzelnie' || p.kind === 'zalew';
    const count = park ? 260 : open ? 40 : 130;
    const bushes: number[] = [];
    for (let i = 0; i < count; i++) {
      const a = hash2(index, i, 91) * Math.PI * 2;
      const d = Math.max(30, p.r) * (0.35 + hash2(index, i, 92) * 0.85);
      const x = p.x + Math.cos(a) * d;
      const z = p.z + Math.sin(a) * d;
      const road = nearRoadDistance(x, z);
      if (road.d < road.half + 4 || nearPond(x, z).d < 4) continue;
      if (collision.resolveCircle(x, z, park ? 3.2 : 4.5, GROUND)) continue;
      // otwarta oś widoku od południa i pośrodku placu
      if (Math.abs(x - p.x) < 16 && z > p.z) continue;
      const y = getTerrainHeight(x, z);
      if (Math.abs(getTerrainHeight(x + 4, z) - y) > 2.2 || getTerrainHeight(x, z + 4) - y < -2.2) continue;
      const roll = hash2(index, i, 93);
      if (roll < 0.25) {
        bushAt(bushes, x, y, z, 0.8 + roll * 2.4, roll * 4);
        continue;
      }
      const kind: TreeKind = park ? (roll < 0.62 ? 'brzoza' : 'lipa') : roll < 0.45 ? 'brzoza' : roll < 0.6 ? 'dab' : roll < 0.85 ? 'sosna' : 'swierk';
      const size = 0.65 + hash2(index, i, 94) * 0.45;
      addTree(x, z, size, kind);
      collision.addCircle(x, z, 0.32 * size, GROUND);
      shapes.push(collision.shapes[collision.shapes.length - 1]);
    }
    thickets(bushes, root);
  };

  // wierzby nad stawami i strumieniami
  WILD_PONDS.forEach((p, i) => {
    p.poly.forEach(([x, z], k) => {
      const roll = hash2(i, k, 97);
      if (roll <= 0.86) return;
      const d = 10 + roll * 5;
      const wx = x + ((x - p.x) / p.r) * d, wz = z + ((z - p.z) / p.r) * d;
      const road = nearRoadDistance(wx, wz);
      if (road.d < road.half + 4) return;
      addTree(wx, wz, 0.7 + (roll - 0.86) * 3, 'wierzba');
    });
  });
  STREAM_LINES.forEach((line, li) => {
    for (let i = 1; i < line.n - 1; i++) {
      const roll = hash2(li, i, 99);
      if (roll > 0.45) continue;
      const side = hash2(li, i, 100) > 0.5 ? 1 : -1;
      const dx = line.xz[i * 2 + 2] - line.xz[i * 2 - 2];
      const dz = line.xz[i * 2 + 3] - line.xz[i * 2 - 1];
      const len = Math.hypot(dx, dz) || 1;
      const off = side * (STREAM_HALF[li] + 4 + roll * 14);
      const x = line.xz[i * 2] - (dz / len) * off;
      const z = line.xz[i * 2 + 1] + (dx / len) * off;
      const r = nearRoadDistance(x, z);
      if (r.d > r.half + 5 && nearPond(x, z).d > 3) addTree(x, z, 0.7 + roll, roll < 0.34 ? 'wierzba' : 'brzoza');
    }
  });

  // ── stawy ──
  const ponds: Array<{ group: THREE.Group | null }> = WILD_PONDS.map(() => ({ group: null }));
  const buildPond = (i: number): void => {
    const p = WILD_PONDS[i];
    const root = new THREE.Group();
    ponds[i].group = root;
    group.add(root);
    const level = pondLevels[i];
    const mesh = new THREE.Mesh(lakeGeometry(p.poly, level, Math.max(4, p.r / 9), 20), inlandWater());
    mesh.matrixAutoUpdate = false;
    root.add(mesh);
    const kit = new Kit(collision, shapes);
    const reeds: number[] = [];
    const bushes: number[] = [];
    for (let k = 0; k < p.poly.length; k++) {
      const [x, z] = p.poly[k];
      const roll = hash2(i, k, 97);
      const out = (d: number): [number, number] => [x + ((x - p.x) / p.r) * d, z + ((z - p.z) / p.r) * d];
      if (roll < 0.5) {
        const [rx, rz] = out(-2 + roll * 6);
        reeds.push(rx, Math.max(level - 0.3, getTerrainHeight(rx, rz) - 0.1), rz, 0.8 + roll, roll * 9);
      } else if (roll > 0.72 && roll <= 0.86) {
        const [rx, rz] = out(8);
        bushAt(bushes, rx, getTerrainHeight(rx, rz), rz, 0.9 + roll * 0.6, roll * 7);
      }
      // woda zatrzymuje
      const [ax, az] = p.poly[k];
      const [bx, bz] = p.poly[(k + 1) % p.poly.length];
      if (k % 2 === 0) kit.block((ax + bx) / 2, (az + bz) / 2, Math.hypot(bx - ax, bz - az), 1, -Math.atan2(bz - az, bx - ax));
    }
    // pomost albo budka dla kaczek
    if (i % 3 === 0) {
      const [sx, sz] = p.poly[0];
      for (let d = -4; d < 14; d += 1.3) kit.box(1.2, 0.12, 2.2, sx - d, level + 0.35, sz, 0x8a6a48);
      for (const d of [1, 7, 12]) for (const e of [-1, 1]) kit.cyl(0.12, 0.12, 2.2, sx - d, level - 1.6, sz + e, 0x3f2e20, 7);
    } else if (i % 3 === 1) {
      kit.round(1.3, 0.2, 1.3, p.x, level, p.z, 0x6b4a30);
      kit.round(0.9, 0.7, 0.8, p.x, level + 0.2, p.z, 0x8a6238);
      kit.roof(1.2, 0.5, 1.2, p.x, level + 0.9, p.z, 0x8a4434);
      kit.box(0.3, 0.36, 0.05, p.x, level + 0.3, p.z + 0.42, 0x1b1b1c);
    }
    root.add(kit.finish(mats, false));
    instances(plants.reed, reeds, root);
    thickets(bushes, root);
  };

  // ── drogi i rzeka odcinkami ──
  const strips: Strip[] = [];
  const addStrips = (line: Line): void => {
    for (let from = 0; from < line.n - 1; from += SEGMENT) {
      const to = Math.min(line.n - 1, from + SEGMENT);
      const mid = (from + to) >> 1;
      strips.push({ line, from, to, x: line.xz[mid * 2], z: line.xz[mid * 2 + 1], group: null });
    }
  };
  for (const line of ROAD_LINES) addStrips(line);
  addStrips(RIVER_LINE);
  for (const line of STREAM_LINES) addStrips(line);

  class Ribbon {
    pos: number[] = [];
    col: number[] = [];
    uv: number[] = [];
    private readonly c = new THREE.Color();
    quad(a: number[], b: number[], c: number[], d: number[], hex: number): void {
      this.c.set(hex);
      for (const p of [a, b, c, a, c, d]) {
        this.pos.push(p[0], p[1], p[2]);
        this.col.push(this.c.r, this.c.g, this.c.b);
      }
    }
    mesh(mat: THREE.Material, parent: THREE.Group): void {
      if (!this.pos.length) return;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
      if (this.uv.length) g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
      g.computeVertexNormals();
      g.computeBoundingSphere();
      const m = new THREE.Mesh(g, mat);
      m.receiveShadow = true;
      m.matrixAutoUpdate = false;
      parent.add(m);
    }
  }

  /** Punkty odcinka zagęszczone dwukrotnie z normalnymi. */
  const walk = (line: Line, from: number, to: number): Array<{ x: number; z: number; nx: number; nz: number; y: number; s: number }> => {
    const out: Array<{ x: number; z: number; nx: number; nz: number; y: number; s: number }> = [];
    for (let k = from * 4; k <= to * 4; k++) {
      const s = k / 4;
      const i = Math.min(line.n - 2, Math.floor(s));
      const t = s - i;
      const x = line.xz[i * 2] + (line.xz[i * 2 + 2] - line.xz[i * 2]) * t;
      const z = line.xz[i * 2 + 1] + (line.xz[i * 2 + 3] - line.xz[i * 2 + 1]) * t;
      const a = Math.max(0, i - 1);
      const b = Math.min(line.n - 1, i + 2);
      const dx = line.xz[b * 2] - line.xz[a * 2];
      const dz = line.xz[b * 2 + 1] - line.xz[a * 2 + 1];
      const len = Math.hypot(dx, dz) || 1;
      out.push({ x, z, nx: -dz / len, nz: dx / len, y: line.y[i] + (line.y[i + 1] - line.y[i]) * t, s });
    }
    return out;
  };

  const buildStrip = (strip: Strip): void => {
    const root = new THREE.Group();
    strip.group = root;
    group.add(root);
    const { line } = strip;
    const pts = walk(line, strip.from, strip.to);
    const stream = STREAM_LINES.indexOf(line);
    if (stream >= 0) {
      const reeds: number[] = [];
      const kit = new Kit(collision, shapes);
      const half = STREAM_HALF[stream];
      const at = (p: (typeof pts)[number], off: number, lift: number): number[] => {
        const x = p.x + p.nx * off;
        const z = p.z + p.nz * off;
        return [x, meshHeight(x, z, getTerrainHeight) + lift, z];
      };
      const buried = (x: number, z: number): boolean => {
        const road = nearRoadDistance(x, z);
        return road.d < road.half + 3 || nearLine(RIVER_LINE, x, z, 40).d < 30 || nearPond(x, z).d < 0;
      };
      let culvert = false;
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1];
        const b = pts[i];
        if (buried(b.x, b.z)) {
          const road = nearRoadDistance(b.x, b.z);
          if (!culvert && road.d < road.half + 3) {
            // przepust: kamienne czoła po obu stronach drogi
            for (const e of [a, pts[Math.min(pts.length - 1, i + 3)]]) {
              const r = nearRoadDistance(e.x, e.z);
              if (r.d > r.half + 1) kit.round(half * 2.6, 1.1, 0.7, e.x, getTerrainHeight(e.x, e.z) - 0.4, e.z, 0x8f897c, -Math.atan2(e.nz, e.nx));
            }
          }
          culvert = true;
          continue;
        }
        culvert = false;
        const roll = hash2(Math.round(b.x), Math.round(b.z), 99);
        const side = roll > 0.5 ? 1 : -1;
        if (roll % 0.5 < 0.16) {
          const [x, y, z] = at(b, side * (half + 0.8), -0.1);
          reeds.push(x, y, z, 0.7 + (roll % 0.1) * 6, roll * 17);
        }
      }
      const brook = new THREE.Mesh(flowGeometry(line.xz, strip.from, strip.to, { half: half * 1.12, bed: 0, speed: 1.3, along: 4, across: 6, lift: 0.14, skip: buried }), inlandWater());
      brook.matrixAutoUpdate = false;
      root.add(brook);
      root.add(kit.finish(mats, false));
      instances(plants.reed, reeds, root);
      return;
    }
    if (line === RIVER_LINE) {
      const lake = (x: number): boolean => x >= WILD_DAM.x - 6 && x < -3900;
      const flow = new THREE.Mesh(flowGeometry(line.xz, strip.from, strip.to, { y: line.y.map((v) => v + 0.05), half: 33, bed: 16, speed: 0.8, along: 3, across: 12, skip: lake }), inlandWater());
      flow.matrixAutoUpdate = false;
      root.add(flow);
      return;
    }
    const half = ROAD_HALF[line.kind];
    const base = new Ribbon();
    const paintR = new Ribbon();
    const track = new Ribbon();
    // na moście nawierzchnia leży na pokładzie i mieści się między krawężnikami, zamiast zbiegać skarpą do rzeki
    const at = (p: (typeof pts)[number], off: number, lift: number): number[] => {
      const deck = wildDeck(p.x, p.z);
      const o = deck === null ? off : clamp(off, -half - 0.66, half + 0.66);
      const x = p.x + p.nx * o;
      const z = p.z + p.nz * o;
      return [x, (deck ?? getTerrainHeight(x, z)) + lift, z];
    };
    const band = (r: Ribbon, a: (typeof pts)[number], b: (typeof pts)[number], off: number, w: number, lift: number, hex: number): void =>
      r.quad(at(a, off - w, lift), at(a, off + w, lift), at(b, off + w, lift), at(b, off - w, lift), hex);
    const kit = new Kit(collision, shapes);
    /** Skrzyżowanie: przez jezdnię innej szosy nie ciągnie się linii ani nie stawia słupków. */
    const crossing = (x: number, z: number, gap: number): boolean =>
      seaRoadDistance(x, z) < 4.1 + gap || ROAD_LINES.some((q) => q !== line && q.kind === 'szosa' && nearLine(q, x, z, 12).d < ROAD_HALF.szosa + gap);
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      const tone = hash2(Math.round(a.x), Math.round(a.z)) > 0.5 ? 0 : 0x020202;
      if (line.kind === 'szosa') {
        band(base, a, b, 0, half + 1.5, 0.14, 0x7a705c - tone);
        band(base, a, b, 0, half, 0.22, 0x3b3a38 + tone);
        const clearAt = (off: number): boolean => ![a, b].some((p) => crossing(p.x + p.nx * off, p.z + p.nz * off, 0));
        for (const s of [-1, 1]) if (clearAt(s * (half - 0.35))) band(paintR, a, b, s * (half - 0.35), 0.08, 0.25, 0xd9d5c4);
        if (i % 3 === 1 && clearAt(0)) band(paintR, a, b, 0, 0.08, 0.25, 0xd9d5c4);
        if (i % 12 === 0) {
          for (const s of [-1, 1]) {
            const [x, y, z] = at(a, s * (half + 1.6), 0);
            if (crossing(x, z, 1)) continue;
            kit.round(0.16, 1, 0.16, x, y - 0.15, z, 0xe9e4d6, 0, 0.04);
            kit.box(0.17, 0.16, 0.17, x, y + 0.6, z, 0x17171a);
          }
        }
      } else if (line.kind === 'polna') {
        track.quad(at(a, -half - 1.1, 0.16), at(a, half + 1.1, 0.16), at(b, half + 1.1, 0.16), at(b, -half - 1.1, 0.16), 0xffffff);
        const v0 = (a.s * line.step) / 9;
        const v1 = (b.s * line.step) / 9;
        track.uv.push(0, v0, 1, v0, 1, v1, 0, v0, 1, v1, 0, v1);
      } else {
        // kolejka: podsypka, podkłady, dwie szyny 750 mm
        band(base, a, b, 0, 1.4, 0.16, 0x6a6458);
        for (const s of [-1, 1]) band(paintR, a, b, s * 0.42, 0.05, 0.34, 0x8a827a);
        for (let k = 0; k < 7; k++) {
          const t = k / 7;
          const x = a.x + (b.x - a.x) * t;
          const z = a.z + (b.z - a.z) * t;
          kit.box(1.5, 0.12, 0.24, x, getTerrainHeight(x, z) + 0.18, z, 0x4a3626, Math.atan2(b.x - a.x, b.z - a.z));
        }
      }
    }
    base.mesh(road, root);
    paintR.mesh(mark, root);
    track.mesh(dirt, root);
    root.add(kit.finish(mats, false));
  };

  // ── mosty i koryto ──
  const fixed = new Kit(collision, shapes);
  /** Belka przęsła idąca z niweletą: końce pionowe, więc kolejne odcinki schodzą się bez stopni. */
  const spanBox = (w: number, h: number, d: number, x: number, y: number, z: number, hex: number, ry: number, grade: number): void => {
    const g = new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0);
    const pos = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) pos.setY(i, pos.getY(i) + pos.getX(i) * grade);
    fixed.add(g, hex, x, y, z, ry);
  };
  for (const b of BRIDGES) {
    const line = ROAD_LINES[b.road];
    const half = ROAD_HALF[line.kind] + 0.9;
    const span = b.half / 20;
    const pts = walk(line, Math.max(0, Math.floor(b.s0 - span)), Math.min(line.n - 1, Math.ceil(b.s0 + span)));
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1];
      const c = pts[i];
      const mx = (a.x + c.x) / 2;
      const mz = (a.z + c.z) / 2;
      const len = Math.hypot(c.x - a.x, c.z - a.z) + 0.2;
      const ry = -Math.atan2(c.z - a.z, c.x - a.x);
      const y = (a.y + c.y) / 2;
      const grade = (c.y - a.y) / (len - 0.2);
      spanBox(len, 0.7, half * 2 + 0.4, mx, y - 0.6, mz, 0x8a857a, ry, grade);
      for (const s of [-1, 1]) {
        const ox = a.nx * s * half;
        const oz = a.nz * s * half;
        spanBox(len, 0.3, 0.45, mx + ox, y + 0.1, mz + oz, 0xb4afa2, ry, grade);
        fixed.box(0.16, 1.1, 0.16, a.x + ox, a.y + 0.3, a.z + oz, 0x3f6a70);
        spanBox(len, 0.1, 0.12, mx + ox, y + 1.35, mz + oz, 0x3f6a70, ry, grade);
        fixed.block(mx + ox, mz + oz, len / 2, 0.22, ry);
      }
      if (i % 4 === 2) {
        const under = nearLine(RIVER_LINE, mx, mz, 60);
        if (under.d < 40) {
          const bottom = under.y - 2.4;
          fixed.round(1.4, y - 0.4 - bottom, half * 1.6, mx, bottom, mz, 0x9a958a, ry, 0.4);
        }
      }
    }
  }
  // przyczółki: mur pod najazdem za pokładem, schowany w ziemi tam, gdzie grunt dochodzi do jezdni
  for (const b of BRIDGES) {
    const line = ROAD_LINES[b.road], span = b.half / 20;
    const width = (ROAD_HALF[line.kind] + 0.9) * 2 + 0.3;
    for (const [from, to] of [[Math.floor(b.s0 - span) - 2, Math.ceil(b.s0 - span)], [Math.floor(b.s0 + span), Math.ceil(b.s0 + span) + 2]]) {
      const pts = walk(line, Math.max(0, from), Math.min(line.n - 1, to));
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], c = pts[i], len = Math.hypot(c.x - a.x, c.z - a.z);
        const y0 = getTerrainHeight(a.x, a.z), y1 = getTerrainHeight(c.x, c.z);
        spanBox(len + 0.3, 2.6, width, (a.x + c.x) / 2, (y0 + y1) / 2 - 2.8, (a.z + c.z) / 2, 0x837c6d, -Math.atan2(c.z - a.z, c.x - a.x), (y1 - y0) / (len || 1));
      }
    }
  }
  // kolizje rzeki: pasami, z przerwą na mosty i koronę zapory
  for (const p of walk(RIVER_LINE, 0, RIVER_LINE.n - 1)) {
    if (p.x >= WILD_DAM.x - 30 && p.x < -3900) continue;
    let bridged = false;
    for (const b of BRIDGES) {
      const line = ROAD_LINES[b.road];
      const i = Math.round(b.s0);
      if (Math.hypot(p.x - line.xz[i * 2], p.z - line.xz[i * 2 + 1]) < 60) bridged = true;
    }
    const ry = -Math.atan2(-p.nx, p.nz);
    if (!bridged) {
      if (Math.round(p.s * 4) % 2 === 0) fixed.block(p.x, p.z, 6, 26, ry);
      continue;
    }
    for (let u = -26; u <= 26; u += 5.2) {
      const x = p.x + p.nx * u;
      const z = p.z + p.nz * u;
      const r = nearRoadDistance(x, z);
      if (r.d > r.half + 5) fixed.block(x, z, 2.7, 2.7, ry);
    }
  }
  // drogowskazy
  for (const [x, z, lines] of SIGNPOSTS) {
    // tablica zawsze poza jezdnią: odsuwamy wzdłuż X, aż zwolni się miejsce
    let px = x;
    for (let k = 0; k < 24; k++) {
      const r = nearRoadDistance(px, z);
      if (r.d > r.half + 2.4) break;
      px += k % 2 ? -(k + 1) : k + 1;
    }
    const y = getTerrainHeight(px, z);
    const s = textPlane(lines, 3.4, 0.55 * lines.length + 0.25, '#1d4a7a', '#fbf4dc');
    signs.push(s);
    const m = new THREE.Mesh(s.geo, s.mat);
    m.position.set(px, y + 2.5, z + 0.07);
    group.add(m);
    const back = m.clone();
    back.position.z = z - 0.07;
    back.rotation.y = Math.PI;
    group.add(back);
    for (const e of [-1.4, 1.4]) {
      fixed.cyl(0.07, 0.08, 2.6, px + e, y - 0.15, z, 0x9a9d98, 8);
      fixed.round_block(px + e, z, 0.12);
    }
  }
  group.add(fixed.finish(mats));

  // ── maszt 300 m: widoczny z bardzo daleka ──
  const mastP = WILD_PLACES.find((p) => p.kind === 'maszt')!;
  const mast = new THREE.Group();
  const mastMat = new THREE.MeshLambertMaterial({ vertexColors: true, fog: false });
  materials.push(mastMat);
  const beaconMat = roundLights(new THREE.PointsMaterial({ color: 0xff3020, size: 7, sizeAttenuation: false, fog: false, transparent: true, depthWrite: false }));
  materials.push(beaconMat);
  const wireMat = new THREE.LineBasicMaterial({ color: 0x55595c, fog: false });
  materials.push(wireMat);
  {
    const kit = new Kit(collision, shapes);
    const bx = mastP.x - 6;
    const bz = mastP.z;
    const by = getTerrainHeight(bx, bz);
    const legs = [0, 2.094, 4.189].map((a) => [Math.cos(a) * 1.8, Math.sin(a) * 1.8]);
    const sections = 25;
    for (let i = 0; i < sections; i++) {
      const y0 = by + 1.6 + (i * MAST_H) / sections;
      const y1 = y0 + MAST_H / sections;
      const hex = Math.floor(i / 2.5) % 2 ? 0xe6e2d8 : 0xb03a2c;
      legs.forEach(([lx, lz], j) => {
        const [ox, oz] = legs[(j + 1) % 3];
        kit.beam(bx + lx, y0, bz + lz, bx + lx, y1, bz + lz, 0.22, hex, 5);
        kit.beam(bx + lx, y0, bz + lz, bx + ox, y1, bz + oz, 0.09, hex, 4);
        kit.beam(bx + lx, y1, bz + lz, bx + ox, y1, bz + oz, 0.09, hex, 4);
      });
    }
    kit.cyl(0.25, 0.4, 14, bx, by + MAST_H + 1.6, bz, 0xb03a2c, 8);
    for (const up of [210, 250]) for (const a of [0.5, 2.6, 4.7]) kit.cyl(1.6, 1.6, 0.6, bx + Math.cos(a) * 2.4, by + up, bz + Math.sin(a) * 2.4, 0xe6e2d8, 12);
    mast.add(kit.finish({ solid: mastMat, glow, water: pool }, false));
    const wires: number[] = [];
    for (const up of [90, 180, 270]) {
      for (const a of [0.52, 2.62, 4.71]) {
        const r = up * 0.55;
        const ax = bx + Math.cos(a) * r;
        const az = bz + Math.sin(a) * r;
        wires.push(bx, by + up, bz, ax, getTerrainHeight(ax, az), az);
      }
    }
    const wg = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(wires, 3));
    mast.add(new THREE.LineSegments(wg, wireMat));
    const lights = [MAST_H + 16, MAST_H * 0.72, MAST_H * 0.48, MAST_H * 0.24].flatMap((up) => [bx, by + up, bz]);
    const lg = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(lights, 3));
    mast.add(new THREE.Points(lg, beaconMat));
  }
  group.add(mast);

  // ── gęsty las ──
  const cells = new Map<string, TreeCell>();
  const boxes = WILD_FORESTS.map((f) => ({
    minX: Math.min(...f.poly.map((p) => p[0])), maxX: Math.max(...f.poly.map((p) => p[0])),
    minZ: Math.min(...f.poly.map((p) => p[1])), maxZ: Math.max(...f.poly.map((p) => p[1])),
  }));
  const forestAt = (x: number, z: number): number => {
    for (let i = 0; i < WILD_FORESTS.length; i++) {
      const b = boxes[i];
      if (x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ && pointInPoly(x, z, WILD_FORESTS[i].poly)) return i;
    }
    return -1;
  };
  const species = (x: number, z: number, roll: number): number => {
    const n = noise(x / 160, z / 160, 301);
    const m = noise(x / 110, z / 110, 302);
    if (roll > 0.965) return 4;
    if (m > 0.66) return 2;
    if (n > 0.6) return 3;
    if (n < 0.4) return roll > 0.2 ? 0 : 1;
    return roll > 0.45 ? 1 : 0;
  };
  /** Gęstość zagajników poza Puszczą. */
  const grove = (x: number, z: number): number => noise(x / 230, z / 230, 305) * 0.8 + noise(x / 70, z / 70, 306) * 0.2;
  const POLIGON = WILD_PLACES.find((p) => p.kind === 'poligon')!;
  const KINDS: TreeKind[] = ['swierk', 'sosna', 'brzoza', 'dab'];
  /** Kafel lasu w porcjach (`yield`), żeby nie zatrzymywać klatki. */
  function* buildCell(cx: number, cz: number): Generator<void, TreeCell, void> {
    const root = new THREE.Group();
    const cell: TreeCell = { group: root, boxes: [], meshes: [], woods: null };
    const items: TreeItem[] = [];
    const snags: number[] = [];
    const bushes: number[] = [];
    const young: number[] = [];
    const trunk = (x: number, z: number, r: number): void => {
      cell.boxes.push({ minX: x - r, maxX: x + r, minZ: z - r, maxZ: z + r });
    };
    const STEP = 11.5;
    const n = Math.round(CELL / STEP);
    // węzły siatki terenu z zapasem na podszyt wystający za kafel; reszta wysokości z interpolacji
    const G = CELL / 20 + 3, gx0 = cx * CELL - 20, gz0 = cz * CELL - 20;
    const grid = new Float32Array(G * G).fill(NaN);
    const node = (i: number, j: number): number => {
      const k = j * G + i;
      return Number.isNaN(grid[k]) ? (grid[k] = getTerrainHeight(gx0 + i * 20, gz0 + j * 20)) : grid[k];
    };
    const ground = (x: number, z: number): number => {
      const u = clamp((x - gx0) / 20, 0, G - 1.001), v = clamp((z - gz0) / 20, 0, G - 1.001);
      const i = u | 0, j = v | 0, fu = u - i, fv = v - j;
      if (fu + fv <= 1) {
        const a = node(i, j);
        return a + (node(i + 1, j) - a) * fu + (node(i, j + 1) - a) * fv;
      }
      const e = node(i + 1, j + 1);
      return e + (node(i, j + 1) - e) * (1 - fu) + (node(i + 1, j) - e) * (1 - fv);
    };
    for (let i = 0; i < n; i++) {
      if (i % 3 === 2) yield;
      for (let j = 0; j < n; j++) {
        const gx = cx * n + i;
        const gz = cz * n + j;
        const x = (cx + (i + 0.1 + hash2(gx, gz, 41) * 0.8) / n) * CELL;
        const z = (cz + (j + 0.1 + hash2(gx, gz, 42) * 0.8) / n) * CELL;
        const roll = hash2(gx, gz, 43);
        const forest = forestAt(x, z) >= 0;
        const onRange = Math.abs(x - POLIGON.x) < 700 && Math.abs(z - POLIGON.z) < 600 && Math.hypot(x - POLIGON.x, z - POLIGON.z) < 650;
        // -1 nic, 0..3 gatunek, 4 martwe, 5 krzak
        let kind = -1;
        if (forest) {
          // polanki
          if (noise(x / 70, z / 70, 303) > 0.76) continue;
          kind = roll < 0.1 ? 5 : species(x, z, hash2(gx, gz, 46));
          // podszyt między pniami: młode świerki kępami i krzewy
          const lush = noise(x / 38, z / 38, 311), tight = wildReserved(x, z, 10);
          for (let m = 0; m < 3; m++) {
            const h = hash2(gx, gz, 70 + m);
            if (h > 0.25 + lush * 0.8) continue;
            const ux = x + (hash2(gx, gz, 73 + m) - 0.5) * 11, uz = z + (hash2(gx, gz, 76 + m) - 0.5) * 11;
            if (tight && wildReserved(ux, uz, 1.5)) continue;
            const uy = ground(ux, uz);
            if (noise(ux / 55, uz / 55, 312) > 0.5) young.push(ux, uy - 0.08, uz, 0.6 + hash2(gx, gz, 79 + m) ** 2 * 1.5, hash2(gx, gz, 82 + m));
            else bushAt(bushes, ux, uy, uz, 0.45 + h * 0.8, hash2(gx, gz, 85 + m));
          }
        } else if (onRange) {
          // brzozowe kępy; sam wrzos rośnie w runie (LandscapeBuilder)
          if (noise(x / 90, z / 90, 307) > 0.6 && roll > 0.5 && Math.hypot(x - POLIGON.x, z - POLIGON.z) > 130) kind = roll > 0.92 ? 1 : 2;
        } else {
          // między miejscami: zagajniki z podszytem i samotne krzaki
          const g = grove(x, z);
          if (g > 0.62) kind = g < 0.66 || roll < 0.18 ? 5 : noise(x / 210, z / 210, 304) > 0.5 ? (roll > 0.6 ? 3 : 2) : roll > 0.6 ? 0 : 1;
          else if (roll < 0.018) kind = 5;
          else if (roll > 0.9965) kind = 3;
          if (wildMask(x, z) < 0.5) continue;
        }
        if (kind < 0 || wildReserved(x, z, onRange ? 0 : kind === 5 ? 4.5 : 3)) continue;
        const s = 0.7 + hash2(gx, gz, 44) * 0.6;
        const y = ground(x, z);
        if (kind === 5) bushAt(bushes, x, y, z, s * 1.2, hash2(gx, gz, 45));
        else if (kind === 4) {
          snags.push(x, y - 0.2, z, s, hash2(gx, gz, 45));
          trunk(x, z, 0.3 * s);
        } else {
          items.push({ x, y, z, s: forest ? s : s * 0.9, kind: KINDS[kind] });
          trunk(x, z, 0.28 * s);
        }
      }
    }
    for (const it of extra.get(`${cx}:${cz}`) ?? []) {
      items.push(it);
      trunk(it.x, it.z, 0.35 * it.s);
    }
    yield;
    // dalej bez przerw: drzewa rejestrują się we wspólnym zestawie
    if (items.length) {
      cell.woods = kit3.cluster(items);
      root.add(cell.woods.group);
    }
    for (const im of [
      instances(dead, snags, root),
      ...thickets(bushes, root),
      instances(under.sapling, young, root, youngMat, [0xffffff, 0xd8e8c0, 0xf0ecb8]),
    ]) if (im) cell.meshes.push(im);
    group.add(root);
    return cell;
  }
  const dropCell = (c: TreeCell): void => {
    group.remove(c.group);
    for (const im of c.meshes) im.dispose();
    c.woods?.dispose();
  };

  // ── daleki plan: kępy lasu i nitki dróg ──
  const farCenter = { value: new THREE.Vector2(1e9, 1e9) };
  const farRadius = { value: TREE_RADIUS * CELL };
  const holed = <T extends THREE.Material>(m: T): T => {
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uFarCenter = farCenter;
      shader.uniforms.uFarRadius = farRadius;
      shader.vertexShader = 'varying vec2 vWild;\n' + shader.vertexShader.replace(
        '#include <project_vertex>',
        '#include <project_vertex>\n  vec4 wildP = vec4(transformed, 1.0);\n  #ifdef USE_INSTANCING\n    wildP = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);\n  #endif\n  vWild = (modelMatrix * wildP).xz;',
      );
      shader.fragmentShader = 'varying vec2 vWild;\nuniform vec2 uFarCenter;\nuniform float uFarRadius;\n' + shader.fragmentShader.replace(
        '#include <clipping_planes_fragment>',
        '#include <clipping_planes_fragment>\n  if (distance(vWild, uFarCenter) < uFarRadius) discard;',
      );
    };
    m.customProgramCacheKey = () => 'wild-far';
    materials.push(m);
    return m;
  };
  const farTreeMat = holed(new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }));
  const clumpGeo = (() => {
    const parts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 9; i++) {
      const a = i * 2.39996;
      const r = 26 * Math.sqrt(i / 9);
      const h = 11 + hash2(i, 51) * 6;
      const cone = new THREE.ConeGeometry(8 + hash2(i, 52) * 4, h + 4, 5, 1, true).translate(Math.cos(a) * r, h / 2 - 2, Math.sin(a) * r);
      cone.deleteAttribute('uv');
      parts.push(cone.toNonIndexed());
      cone.dispose();
    }
    return merge(parts);
  })();
  const clumps: number[] = [];
  WILD_FORESTS.forEach((f, fi) => {
    const b = boxes[fi];
    for (let x = b.minX; x < b.maxX; x += 46) {
      for (let z = b.minZ; z < b.maxZ; z += 46) {
        const px = x + (hash2(Math.round(x), Math.round(z), 53) - 0.5) * 22;
        const pz = z + (hash2(Math.round(x), Math.round(z), 54) - 0.5) * 22;
        if (!pointInPoly(px, pz, f.poly) || wildReserved(px, pz, 30)) continue;
        clumps.push(px, getTerrainHeight(px, pz), pz);
      }
    }
  });
  for (let x = -10300; x < 14800; x += 74) {
    for (let z = -14600; z < 1900; z += 74) {
      if (z > -7700 && x > -2900) continue;
      const px = x + (hash2(x, z, 57) - 0.5) * 30;
      const pz = z + (hash2(x, z, 58) - 0.5) * 30;
      if (grove(px, pz) < 0.66 || wildMask(px, pz) < 0.6 || forestAt(px, pz) >= 0 || wildReserved(px, pz, 30)) continue;
      clumps.push(px, getTerrainHeight(px, pz), pz);
    }
  }
  // kafle 2 km: karta graficzna dostaje tylko las w kadrze i w zasięgu kamery, nie z całej mapy
  const farCells = new Map<number, number[]>();
  for (let i = 0; i < clumps.length; i += 3) {
    const key = Math.floor((clumps[i] + 16000) / 2000) * 100 + Math.floor((clumps[i + 2] + 16000) / 2000);
    let cell = farCells.get(key);
    if (!cell) farCells.set(key, (cell = []));
    cell.push(i);
  }
  for (const cell of farCells.values()) {
    const farTrees = new THREE.InstancedMesh(clumpGeo, farTreeMat, cell.length);
    cell.forEach((i, k) => {
      const h = hash2(i, 55);
      m4.compose(pos.set(clumps[i], clumps[i + 1], clumps[i + 2]), q.setFromAxisAngle(up, h * 6.283), size.set(1, 0.8 + h * 0.4, 1));
      farTrees.setMatrixAt(k, m4);
      farTrees.setColorAt(k, tint.set([0x1f3022, 0x293a26, 0x34452a, 0x4a4c2a, 0x243626][Math.floor(hash2(i, 56) * 5)]));
    });
    farTrees.computeBoundingSphere();
    farTrees.matrixAutoUpdate = false;
    group.add(farTrees);
  }

  const farRoadMat = holed(new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8, side: THREE.DoubleSide }));
  {
    const r = new Ribbon();
    for (const line of [...ROAD_LINES, RIVER_LINE]) {
      const river = line === RIVER_LINE;
      const w = river ? 18 : line.kind === 'szosa' ? 6 : 3.5;
      const hex = river ? 0x2f5660 : line.kind === 'szosa' ? 0x55524c : 0x8d7a58;
      for (let i = 1; i < line.n; i++) {
        const ax = line.xz[i * 2 - 2], az = line.xz[i * 2 - 1], cx = line.xz[i * 2], cz = line.xz[i * 2 + 1];
        const len = Math.hypot(cx - ax, cz - az) || 1;
        const nx = (-(cz - az) / len) * w, nz = ((cx - ax) / len) * w;
        const lift = river ? 0.2 : 0.6;
        r.quad([ax - nx, line.y[i - 1] + lift, az - nz], [ax + nx, line.y[i - 1] + lift, az + nz], [cx + nx, line.y[i] + lift, cz + nz], [cx - nx, line.y[i] + lift, cz - nz], hex);
      }
    }
    for (let i = 0; i < WILD_PONDS.length; i++) {
      const p = WILD_PONDS[i];
      const y = pondLevels[i] + 0.3;
      for (let k = 0; k < p.poly.length; k += 6) {
        const a = p.poly[k];
        const b = p.poly[(k + 6) % p.poly.length];
        r.quad([p.x, y, p.z], [b[0], y, b[1]], [a[0], y, a[1]], [p.x, y, p.z], 0x2f5660);
      }
    }
    for (const line of STREAM_LINES) {
      for (let i = 2; i < line.n; i += 2) {
        const ax = line.xz[i * 2 - 4], az = line.xz[i * 2 - 3], cx = line.xz[i * 2], cz = line.xz[i * 2 + 1];
        const len = Math.hypot(cx - ax, cz - az) || 1;
        const nx = (-(cz - az) / len) * 9, nz = ((cx - ax) / len) * 9;
        const a = getTerrainHeight(ax, az) + 0.8, b = getTerrainHeight(cx, cz) + 0.8;
        r.quad([ax - nx, a, az - nz], [ax + nx, a, az + nz], [cx + nx, b, cz + nz], [cx - nx, b, cz - nz], 0x3a5c5a);
      }
    }
    const holder = new THREE.Group();
    r.mesh(farRoadMat, holder);
    group.add(holder);
  }

  // ── pętla ──
  const owned = new Set<LiveBox>();
  let treeKey = '';
  let lastX = Infinity;
  let lastZ = Infinity;
  let lastT = 0;
  let dirty = true;
  let stripCursor = 0;
  /** po teleporcie: pilne są drogi, stawy i miejsca tuż obok */
  let rush = false;
  const loader = new TileLoader<TreeCell>(buildCell, (cx, cz, cell) => {
    cells.set(`${cx}:${cz}`, cell);
    dirty = true;
  });

  const refreshCollision = (x: number, z: number): void => {
    const others = collision.live.filter((b) => !owned.has(b));
    owned.clear();
    for (const c of cells.values()) {
      for (const b of c.boxes) {
        if (b.minX > x + 90 || b.maxX < x - 90 || b.minZ > z + 90 || b.maxZ < z - 90) continue;
        owned.add(b);
      }
    }
    collision.live = [...others, ...owned];
  };

  const update = (t: number, playerX: number, playerZ: number): void => {
    const dt = Math.min(0.1, Math.max(0, t - lastT));
    lastT = t;
    const jumped = Math.abs(playerX - lastX) > 250 || Math.abs(playerZ - lastZ) > 250;
    rush = jumped || (rush && arrival.on);
    let left = false;

    // miejsca: jedno na klatkę (po teleporcie najbliższe od razu)
    let built = false;
    for (let i = 0; i < WILD_PLACES.length; i++) {
      const p = WILD_PLACES[i];
      const d = Math.hypot(playerX - p.x, playerZ - p.z);
      const root = places.get(p.id);
      if (root) root.visible = d < 2400;
      else if (d < (rush ? 700 : 1600)) {
        if (built || (rush && !rushNow())) {
          left ||= rush;
          continue;
        }
        buildPlace(i);
        built = true;
      }
    }

    // stawy: jeden na klatkę w zasięgu
    let pondBuilt = false;
    for (let i = 0; i < WILD_PONDS.length; i++) {
      const p = WILD_PONDS[i];
      const dx = Math.abs(playerX - p.x);
      const dz = Math.abs(playerZ - p.z);
      const g = ponds[i].group;
      if (g) g.visible = dx < 1600 && dz < 1600;
      else if (dx < 1100 && dz < 1100 && (!pondBuilt || (rush && dx < 600 && dz < 600))) {
        if (rush && !rushNow()) {
          left = true;
          continue;
        }
        buildPond(i);
        pondBuilt = true;
      }
    }

    // odcinki dróg
    for (const s of strips) {
      if (s.group) s.group.visible = Math.abs(playerX - s.x) < 2400 && Math.abs(playerZ - s.z) < 2400;
      else if (rush && Math.abs(playerX - s.x) < 700 && Math.abs(playerZ - s.z) < 700) {
        if (rushNow()) buildStrip(s);
        else left = true;
      }
    }
    if (left) arrival.pending = true;
    else rush = false;
    for (let k = 0; k < 40; k++) {
      const s = strips[(stripCursor = (stripCursor + 1) % strips.length)];
      if (!s.group && Math.abs(playerX - s.x) < 1500 && Math.abs(playerZ - s.z) < 1500) {
        buildStrip(s);
        break;
      }
    }

    // drzewa
    const pcx = Math.floor(playerX / CELL);
    const pcz = Math.floor(playerZ / CELL);
    const key = `${pcx}:${pcz}`;
    if (key !== treeKey) {
      treeKey = key;
      for (const [k, c] of cells) {
        const [x, z] = k.split(':').map(Number);
        if (Math.max(Math.abs(x - pcx), Math.abs(z - pcz)) <= TREE_RADIUS) continue;
        dropCell(c);
        cells.delete(k);
        dirty = true;
      }
      loader.retarget(pcx, pcz, TREE_RADIUS, (k) => cells.has(k));
    }
    loader.run(pcx, pcz, jumped, 3);
    farCenter.value.set(playerX, playerZ);
    kit3.refresh();
    for (const c of cells.values()) c.woods?.update(playerX, playerZ);
    // runo tylko blisko: krzaki i wrzos z dalszych komórek nic nie wnoszą
    if (dirty || jumped || Math.abs(playerX - lastX) > 15 || Math.abs(playerZ - lastZ) > 15) {
      for (const [k, c] of cells) {
        const sep = k.indexOf(':');
        const near = Math.abs(Number(k.slice(0, sep)) - pcx) <= 1 && Math.abs(Number(k.slice(sep + 1)) - pcz) <= 1;
        for (const im of c.meshes) im.visible = near;
      }
    }
    if (dirty || jumped || Math.abs(playerX - lastX) > 15 || Math.abs(playerZ - lastZ) > 15) {
      refreshCollision(playerX, playerZ);
      lastX = playerX;
      lastZ = playerZ;
      dirty = false;
    }


    for (const s of spin) {
      const p = s.obj.parent!.position;
      const o = s.obj.position;
      if (Math.abs(playerX - (p.x + o.x)) < 500 && Math.abs(playerZ - (p.z + o.z)) < 500) s.obj.rotation[s.axis] += s.speed * dt;
    }
    beaconMat.opacity = Math.sin(t * 2.2) > 0 ? 1 : 0.2;
  };

  const dispose = (): void => {
    for (const c of cells.values()) dropCell(c);
    cells.clear();
    loader.clear();
    collision.live = collision.live.filter((b) => !owned.has(b));
    owned.clear();
    for (const s of shapes) s.mask = 0;
    group.traverse((o) => {
      const mesh = o as THREE.Mesh;
      mesh.geometry?.dispose();
    });
    dead.dispose();
    for (const g of Object.values(plants)) g.dispose();
    for (const s of signs) {
      s.geo.dispose();
      s.mat.dispose();
      s.tex.dispose();
    }
    for (const m of materials) m.dispose();
    dirtTex.dispose();
    group.clear();
    group.removeFromParent();
  };

  return { group, update, dispose };
}
