/**
 * Zieleń i mała architektura między budynkami Solnogrodu (bez budynków — te robi CityArchitecture,
 * a grunt maluje CityGround). Drzewa z landTrees (bliskie pełne, dalej uproszczone), auta do 700 m,
 * ścieżki i drobiazgi do 350 m. Wszystko instancjonowane, układ kwartału jest deterministyczny i liczony raz.
 */
import * as THREE from 'three';
import { arrival, rushNow, sliceEnd } from './arrival';
import { leafySkin } from './weathering';
import { cullInstances, instancesChanged } from './InstanceCulling';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CITY_PLAZA } from './CapitalWorldBuilder';
import { CITY_STREETS, CITY_WALK, cityAreaAt, inCity, nearestStreet } from '../data/cityStreets';
import { CITY_CELLS, cityKeepPoints, planBlock } from './CityPlan';
import { cityY, slopeAt } from './uplands';
import { parkingLot } from './CityGround';
import { cityOpen, offStreet } from './cityLawn';
import { tread, treadRect } from './footprints';
import { FAR_TINT, GROUP, LEAF_TINT, TRUNK, V, treeKit, type TreeKit } from './landTrees';
import { pushFromBox, pushFromCircle, type Point } from './Collision';
import { mulberry32 } from './models/MeshKit';
import { applyAtmosphere } from './Shaders';
import { standingFigure } from './models/CrowdKit';
import { PROPS, type BakedVehicle } from './WorldLifeModels';

const BLOCK = 250;
const PARKED = [0, 1, 2, 3, 4, 5, 6, 7];
interface Item { x: number; z: number; yaw: number; sx: number; sz: number; color: number; v: number }
type Kind = 'path' | 'bin' | 'bed' | 'sandbox' | 'plot' | 'hedge' | 'trzepak' | 'bench' | 'laundry' | 'stall' | 'column' | 'booth';
type Block = { x: number; z: number; tree: Item[]; car: Item[] } & Record<Kind, Item[]>;
const KINDS: Kind[] = ['path', 'bin', 'bed', 'sandbox', 'plot', 'hedge', 'trzepak', 'bench', 'laundry', 'stall', 'column', 'booth'];
const CAP: Record<Kind, number> = { path: 9000, bin: 700, bed: 700, sandbox: 220, plot: 600, hedge: 1600, trzepak: 300, bench: 900, laundry: 300, stall: 420, column: 200, booth: 200 };
/** półwymiary kolizji drobiazgów */
const SOLID: Partial<Record<Kind, readonly [number, number]>> = { bin: [1.8, 0.7], hedge: [1.9, 0.4], trzepak: [1.35, 0.15], bench: [0.95, 0.35], stall: [1.4, 0.8], column: [0.55, 0.55], booth: [1.15, 1] };
const TREE_VARIANTS = [V.Lime, V.Birch, V.Oak, V.Apple] as const;

const C = new THREE.Color();
const D = new THREE.Color();

function colored(g: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  const n = g.index ? g.toNonIndexed() : g;
  if (n !== g) g.dispose();
  n.deleteAttribute('uv');
  const count = n.getAttribute('position').count;
  const col = new Float32Array(count * 3);
  C.setHex(hex);
  for (let i = 0; i < count; i++) col.set([C.r, C.g, C.b], i * 3);
  n.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return n;
}
function join(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const g = mergeGeometries(parts, false)!;
  for (const p of parts) p.dispose();
  return g;
}
const box = (w: number, h: number, d: number, x: number, y: number, z: number, hex: number): THREE.BufferGeometry => colored(new THREE.BoxGeometry(w, h, d).translate(x, y, z), hex);
const ball = (r: number, x: number, y: number, z: number, hex: number, detail = 0): THREE.BufferGeometry => colored(new THREE.IcosahedronGeometry(r, detail).translate(x, y, z), hex);

export const GEO: Record<Kind, () => THREE.BufferGeometry> = {
  // wydeptana ścieżka: pas o nierównych brzegach (długość 1 wzdłuż z)
  path: () => {
    const g = new THREE.PlaneGeometry(1, 1, 1, 16).rotateX(-Math.PI / 2);
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) * (0.75 + 0.5 * Math.abs(Math.sin(i * 12.9898))) + 0.14 * Math.sin(p.getZ(i) * 17));
    return colored(g, 0xffffff);
  },
  bin: () => {
    const p: THREE.BufferGeometry[] = [box(3.6, 0.08, 1.4, 0, 0.04, 0, 0x8a867c), box(3.6, 1.3, 0.1, 0, 0.7, -0.7, 0x7a7266)];
    for (let i = 0; i < 3; i++) p.push(colored(new THREE.CylinderGeometry(0.36, 0.32, 0.95, 9).translate(-1.1 + i * 1.1, 0.55, 0), 0x5a6468), colored(new THREE.CylinderGeometry(0.4, 0.4, 0.08, 9).translate(-1.1 + i * 1.1, 1.07, 0), 0x3f474a));
    return join(p);
  },
  bed: () => {
    const p: THREE.BufferGeometry[] = [box(2.8, 0.32, 1.1, 0, 0.16, 0, 0xa39c8e), box(2.9, 0.07, 1.2, 0, 0.32, 0, 0xb4ad9e), box(2.6, 0.06, 0.9, 0, 0.35, 0, 0x4a3220)];
    for (let i = 0; i < 33; i++) {
      const x = -1.2 + (i % 11) * 0.24 + Math.sin(i * 5.1) * 0.04, z = -0.32 + Math.floor(i / 11) * 0.32 + Math.cos(i * 3.7) * 0.04, h = 0.2 + (i * 7 % 5) * 0.03;
      // liście, płatki zwrócone lekko w bok i środek kwiatu
      p.push(colored(new THREE.ConeGeometry(0.085, h * 1.1, 5, 1, true).translate(x, 0.37 + h / 2, z), i % 2 ? 0x3f6a2c : 0x4f7a34));
      const tilt = Math.sin(i * 2.3) * 0.5, turn = i * 1.9;
      p.push(colored(new THREE.ConeGeometry(0.1, 0.05, 7, 1, true).rotateX(Math.PI + tilt).rotateY(turn).translate(x, 0.4 + h, z), [0xd8403a, 0xf0c838, 0xe8e6ee, 0xc05aa8, 0xe07a2c][(i * 3 + Math.floor(i / 11)) % 5]));
      p.push(colored(new THREE.OctahedronGeometry(0.03).translate(x, 0.405 + h, z), 0xe0b030));
    }
    return join(p);
  },
  sandbox: () => {
    const p: THREE.BufferGeometry[] = [box(3.2, 0.06, 3.2, 0, 0.06, 0, 0xd8c48a)];
    for (const s of [-1, 1]) p.push(box(3.4, 0.24, 0.2, 0, 0.12, s * 1.6, 0x8a5a32), box(0.2, 0.24, 3.4, s * 1.6, 0.12, 0, 0x8a5a32));
    p.push(colored(new THREE.ConeGeometry(0.45, 0.3, 8).translate(0.6, 0.2, -0.4), 0xc8b074), box(0.22, 0.2, 0.22, -0.7, 0.19, 0.5, 0xc0463a), box(0.3, 0.12, 0.16, -0.2, 0.15, 0.8, 0x2f6b8c));
    return join(p);
  },
  plot: () => {
    // ogródek: grządki, płotek, beczka
    const p: THREE.BufferGeometry[] = [];
    for (let row = 0; row < 4; row++) {
      p.push(box(5.4, 0.14, 0.6, 0, 0.07, -1.8 + row * 1.1, 0x55381f));
      for (let i = 0; i < 9; i++) p.push(ball(0.14 + ((i + row) % 3) * 0.03, -2.4 + i * 0.6, 0.26, -1.8 + row * 1.1, row % 2 ? 0x5a8a30 : 0x3f6a34));
      p.push(box(0.05, 0.9, 0.05, -2.6 + row * 1.7, 0.45, 2.3, 0x8a6a44));
    }
    for (let x = -3; x <= 3.01; x += 0.5) p.push(box(0.1, 0.75, 0.04, x, 0.38, -2.6, 0x8a7a5a), box(0.1, 0.75, 0.04, x, 0.38, 2.6, 0x8a7a5a));
    for (const s of [-1, 1]) p.push(box(6.1, 0.07, 0.05, 0, 0.55, s * 2.6, 0x6a5a40), box(0.05, 0.07, 5.2, s * 3, 0.55, 0, 0x6a5a40));
    p.push(colored(new THREE.CylinderGeometry(0.34, 0.34, 0.85, 10).translate(3.4, 0.43, -1.8), 0x3a5a7a));
    return join(p);
  },
  // strzyżony żywopłot: zaokrąglony wał z listowiem wystającym z powierzchni
  hedge: () => {
    const g = new THREE.BoxGeometry(3.86, 1, 0.92, 14, 4, 3).toNonIndexed();
    const at = g.getAttribute('position'), nor = g.getAttribute('normal'), n = at.count, col = new Float32Array(n * 3);
    const lump = (x: number, y: number, z: number): number => Math.sin(x * 5.3 + y * 3.1) * Math.sin(z * 6.7 + x * 2.2) * 0.5 + Math.sin(x * 11.9 + z * 9.1 + y * 8.3) * 0.5;
    for (let i = 0; i < n; i++) {
      let x = at.getX(i), y = at.getY(i) + 0.5, z = at.getZ(i);
      const round = 1 - 0.34 * Math.max(0, y - 0.62) ** 1.2, l = lump(x, y, z);
      const nx = Math.max(0, Math.abs(x) - 1.75) * Math.sign(x) * 5, ny = Math.max(0, y - 0.55) * 2.4 + 0.1, nz = z * 2.1, nl = Math.hypot(nx, ny, nz);
      x += l * 0.05;
      z = z * round + (nz / nl) * l * 0.075;
      y = y * (0.98 + 0.07 * Math.sin(x * 2.6)) + (y > 0.5 ? l * 0.05 : 0);
      at.setXYZ(i, x, y, z);
      nor.setXYZ(i, nx / nl + l * 0.25, ny / nl, nz / nl + l * 0.2);
      C.setHex(0x40602a).lerp(D.setHex(0x587a34), 0.5 + 0.5 * lump(x * 3.1, y * 2.7, z * 3.3)).multiplyScalar(0.62 + 0.42 * Math.min(1, y * 1.15));
      col.set([C.r, C.g, C.b], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.deleteAttribute('uv');
    const p: THREE.BufferGeometry[] = [g];
    for (let i = 0; i < 74; i++) {
      const u = (i * 0.618034) % 1, k = i % 3, x = -1.88 + u * 3.76, top = k === 0, y = top ? 1.0 : 0.16 + ((i * 0.37) % 1) * 0.78, side = k === 1 ? 1 : -1;
      const z = top ? (((i * 0.71) % 1) - 0.5) * 0.7 : side * 0.45 * (1 - 0.3 * Math.max(0, y - 0.62));
      const s = 0.09 + ((i * 0.29) % 1) * 0.07;
      const leaf = new THREE.BufferGeometry();
      leaf.setAttribute('position', new THREE.Float32BufferAttribute([-s * 0.7, 0, 0, s * 0.7, 0, 0, 0, s * 1.5, s * 0.5], 3));
      leaf.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0.8, 0.6, 0, 0.8, 0.6, 0, 0.8, 0.6], 3));
      if (top) leaf.rotateY(i * 2.4);
      else leaf.rotateX(0.7).rotateY(side > 0 ? Math.sin(i) * 0.5 : Math.PI + Math.sin(i) * 0.5);
      p.push(colored(leaf.translate(x, y, z), i % 4 ? 0x56782f : 0x6f8c3e));
    }
    return join(p);
  },
  // trzepak z przewieszonym dywanem
  trzepak: () => join([
    box(0.09, 1.7, 0.09, -1.25, 0.85, 0, 0x55606a), box(0.09, 1.7, 0.09, 1.25, 0.85, 0, 0x55606a),
    box(2.6, 0.08, 0.08, 0, 1.68, 0, 0x55606a), box(2.6, 0.07, 0.07, 0, 0.9, 0, 0x55606a),
    box(1.3, 1.05, 0.12, -0.35, 1.18, 0, 0x8c2f2a), box(1.0, 0.18, 0.14, -0.35, 1.05, 0, 0xd9b45a),
  ]),
  bench: () => {
    // listwy na żeliwnych nogach
    const p: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 4; i++) p.push(box(1.8, 0.04, 0.1, 0, 0.45, -0.17 + i * 0.118, i % 2 ? 0x8a5a32 : 0x7e5230));
    for (let i = 0; i < 3; i++) p.push(box(1.8, 0.1, 0.035, 0, 0.62 + i * 0.13, -0.26 - i * 0.03, i % 2 ? 0x7e5230 : 0x8a5a32));
    for (const s of [-0.72, 0.72]) p.push(box(0.05, 0.44, 0.06, s, 0.22, 0.17, 0x303234), box(0.05, 0.96, 0.06, s, 0.48, -0.24, 0x303234), box(0.05, 0.05, 0.46, s, 0.41, -0.03, 0x303234), box(0.05, 0.04, 0.4, s, 0.66, -0.02, 0x303234));
    return join(p);
  },
  // suszarka z praniem
  laundry: () => {
    const p: THREE.BufferGeometry[] = [];
    for (const s of [-2.4, 2.4]) p.push(box(0.1, 2, 0.1, s, 1, 0, 0x6a6e70), box(0.08, 0.08, 1.2, s, 1.98, 0, 0x6a6e70));
    for (const z of [-0.5, 0.5]) {
      p.push(box(4.8, 0.02, 0.02, 0, 1.96, z, 0x9a9a94));
      for (let i = 0; i < 4; i++) p.push(box(0.75 - (i % 2) * 0.2, 0.7 + (i % 3) * 0.18, 0.03, -1.7 + i * 1.12 + z * 0.3, 1.55 - (i % 3) * 0.09, z, [0xf0eee4, 0x8fb0c8, 0xd8c070, 0xc4685a][(i + (z > 0 ? 1 : 0)) % 4]));
    }
    return join(p);
  },
  // stragan z markizą w pasy, skrzynkami i kolejką
  stall: () => {
    const p = [box(2.8, 0.9, 1.2, 0, 0.45, 0, 0x8a6a44)];
    for (const x of [-1.35, 1.35]) for (const z of [-0.55, 0.55]) p.push(box(0.08, 2.3, 0.08, x, 1.15, z, 0x4a4038));
    for (let i = 0; i < 6; i++) p.push(box(0.5, 0.08, 1.8, -1.25 + i * 0.5, 2.34, 0.15, i % 2 ? 0xe8e2d2 : 0xa8382c));
    for (let i = 0; i < 12; i++) p.push(ball(0.17, -1.1 + (i % 6) * 0.44, 1.02, -0.2 + Math.floor(i / 6) * 0.42, [0xc4502c, 0x6a8a30, 0xd8a030, 0x8a3050][(i * 3) % 4]));
    for (let k = 0; k < 4; k++) {
      const x = 0.3 + Math.sin(k * 2.1) * 0.18, z = 1.15 + k * 0.66, coat = [0x3d4a5c, 0x6e3b34, 0x55603c, 0x7a6e5c][k];
      const f = standingFigure(k % 2 === 1, { skin: 0xd8a888, top: coat, bottom: [0x2c2e33, 0x3a2a26, 0x30343c, 0x2a2c30][k], hair: [0x4a3220, 0x6e4c2a, 0x8a8782, 0x2a1d15][k], hat: 0x3a2e24, hasHat: k !== 1 });
      p.push(f.rotateY(Math.PI + Math.sin(k * 3.3) * 0.35).translate(x, 0, z));
    }
    return join(p);
  },
  // słup ogłoszeniowy z plakatami
  column: () => {
    const p = [colored(new THREE.CylinderGeometry(0.55, 0.55, 2.8, 12).translate(0, 1.4, 0), 0x8f8a7c), colored(new THREE.ConeGeometry(0.72, 0.5, 12).translate(0, 3.05, 0), 0x3f5a48)];
    for (let i = 0; i < 9; i++) p.push(colored(new THREE.BoxGeometry(0.42, 0.55, 0.03).translate(0, 0, 0.56).rotateY(i * 2.4).translate(0, 0.8 + (i % 3) * 0.66, 0), [0xd8cdb0, 0xa8382c, 0x3f6a8a, 0xd8a030][i % 4]));
    return join(p);
  },
  // budka (warzywa, totolotek)
  booth: () => {
    const g = PROPS.kiosk();
    g.deleteAttribute('aRig');
    return g;
  },
};

/** punkty co 4 m wzdłuż ulic, pogrupowane po kwartałach: [x, z, obrót wzdłuż ulicy, szerokość jezdni, szerokość chodnika] */
type Verge = readonly [number, number, number, number, number];
let verges: Map<number, Verge[]> | null = null;
function streetVerges(): Map<number, Verge[]> {
  if (verges) return verges;
  verges = new Map();
  for (const s of CITY_STREETS) {
    let run = 6;
    for (let i = 1; i < s.pts.length; i++) {
      const [ax, az] = s.pts[i - 1], [bx, bz] = s.pts[i];
      const len = Math.hypot(bx - ax, bz - az);
      for (; run < len; run += 4) {
        const x = ax + ((bx - ax) * run) / len, z = az + ((bz - az) * run) / len;
        const k = Math.floor(x / BLOCK) * 10000 + Math.floor(z / BLOCK);
        let list = verges.get(k);
        if (!list) verges.set(k, (list = []));
        list.push([x, z, Math.atan2(-(bz - az), bx - ax), s.width, CITY_WALK[s.kind]]);
      }
      run -= len;
    }
  }
  return verges;
}

/** Pod ścieżkami, grządkami i meblami podwórek trawa nie rośnie. */
function markTreads(b: Block): void {
  for (const p of b.path) treadRect(p.x, p.z, p.sx / 2, p.sz / 2, p.yaw);
  for (const p of b.plot) treadRect(p.x, p.z, 3.2, 2.7, p.yaw);
  for (const p of b.sandbox) treadRect(p.x, p.z, 1.9, 1.9, p.yaw);
  for (const p of b.bed) treadRect(p.x, p.z, 1.6, 0.8, p.yaw);
  for (const p of b.car) treadRect(p.x, p.z, 1, 2.2, p.yaw);
  for (const [list, r] of [[b.bin, 1.5], [b.stall, 1.7], [b.column, 0.8], [b.booth, 1.3], [b.bench, 0.6]] as const) for (const p of list) tread(p.x, p.z, p.x, p.z, r);
}

function buildBlock(i: number, j: number): Block {
  const X = i * BLOCK, Z = j * BLOCK;
  const b: Block = { x: X, z: Z, tree: [], car: [], path: [], bin: [], bed: [], sandbox: [], plot: [], hedge: [], trzepak: [], bench: [], laundry: [], stall: [], column: [], booth: [] };
  const mx = X + 125, mz = Z + 125;
  if (i < CITY_CELLS.i0 || i > CITY_CELLS.i1 || j < CITY_CELLS.j0 || j > CITY_CELLS.j1) return b;
  const rnd = mulberry32((Math.imul(i, 83492791) ^ Math.imul(j, 2971215073) ^ 0x77) >>> 0);
  const style = cityAreaAt(mx, mz)?.style ?? 'green';
  const wild = style === 'park' || style === 'green';
  const item = (x: number, z: number, yaw = 0, sx = 1, sz = 1, color = 0xffffff, v = 0): Item => ({ x, z, yaw, sx, sz, color, v });
  const inPlaza = (x: number, z: number, pad: number): boolean => x > CITY_PLAZA.x0 - pad && x < CITY_PLAZA.x1 + pad && z > CITY_PLAZA.z0 - pad && z < CITY_PLAZA.z1 + pad;
  const keeps = cityKeepPoints().filter((k) => Math.abs(k.x - mx) < 160 + k.r && Math.abs(k.z - mz) < 160 + k.r);
  const taken: Array<[number, number, number]> = [];
  const free = (x: number, z: number, r: number): boolean => {
    for (let i = 0; i < taken.length; i++) {
      const t = taken[i], reach = r + t[2];
      if (Math.abs(x - t[0]) < reach && Math.abs(z - t[1]) < reach) return false;
    }
    for (let i = 0; i < keeps.length; i++) if (Math.abs(x - keeps[i].x) < r + 4 && Math.abs(z - keeps[i].z) < r + 4) return false;
    return inCity(x, z) && cityOpen(x, z, r) && !inPlaza(x, z, r);
  };
  const put = (list: Item[], x: number, z: number, r: number, it: Item): boolean => {
    if (!free(x, z, r) || !offStreet(x, z, r)) return false;
    taken.push([x, z, r]);
    list.push(it);
    return true;
  };

  /** kierunek najbliższej ulicy — auta, grządki i kosze stoją do niej równo */
  const facing = (x: number, z: number): number => {
    const n = nearestStreet(x, z, 160);
    return n ? Math.atan2(n.tx, n.tz) : 0;
  };
  const spot = (): [number, number] => [X + 10 + rnd() * 230, Z + 10 + rnd() * 230];
  /** próbuje postawić do `n` sztuk w wolnych miejscach kwartału */
  const scatter = (list: Item[], n: number, r: number, turn = 0): void => {
    let left = n;
    for (let k = 0; k < n * 4 && left > 0; k++) {
      const [x, z] = spot();
      const it = item(x, z);
      if (!put(list, x, z, r, it)) continue;
      it.yaw = facing(x, z) + turn;
      left--;
    }
  };
  const tree = (x: number, z: number, v: number, s: number): boolean => put(b.tree, x, z, 2, item(x, z, rnd() * 6, s, s, 0xffffff, v));

  // wydeptane ścieżki od budynków do chodnika
  if (style === 'blocks' || style === 'suburb' || style === 'industry') {
    for (const c of planBlock(i, j).items) {
      if (c.top < 6 || rnd() < 0.2) continue;
      const n = nearestStreet(c.x, c.z, 130);
      if (!n) continue;
      const edge = n.street.width / 2 + 2.4;
      if (n.dist < edge + 8 || n.dist > 120) continue;
      const k = 1 - edge / n.dist;
      const dx = (n.x - c.x) * k, dz = (n.z - c.z) * k;
      const len = Math.hypot(dx, dz);
      // odcinki do 10 m, żeby ścieżka szła po ziemi, a nie przez wzgórze
      const parts = Math.ceil(len / 10);
      for (let u = 0; u < parts; u++) {
        const f = (u + 0.5) / parts;
        b.path.push(item(c.x + dx * f, c.z + dz * f, Math.atan2(dx, dz), style === 'blocks' ? 1.6 : 1.1, len / parts, style === 'industry' ? 0x4a4038 : 0x8a7452));
      }
    }
  }

  // zieleń przy ulicach: szpalery i żywopłoty
  if (!wild) {
    let k = 0;
    for (const [sx, sz, yaw, width, walk] of streetVerges().get(i * 10000 + j) ?? []) {
      k++;
      for (const side of [-1, 1]) {
        const at = (off: number): [number, number] => [sx + Math.sin(yaw) * off * side, sz + Math.cos(yaw) * off * side];
        if (style === 'suburb' || style === 'allotments' || style === 'blocks') {
          // żywopłot tuż za chodnikiem, z przerwami na wejścia
          const [x, z] = at(width / 2 + walk + 0.65);
          if (k % 7 <= (style === 'blocks' ? 2 : 4) && offStreet(x, z, 0.3) && free(x, z, 0.5)) b.hedge.push(item(x, z, yaw));
        }
        if (k % 4 === (side > 0 ? 0 : 2) && width >= 8 && style !== 'oldtown' && style !== 'industry') {
          const [x, z] = at(width / 2 + walk + 2.6);
          tree(x, z, rnd() < 0.7 ? V.Lime : V.Birch, 0.55 + rnd() * 0.25);
        }
      }
    }
  }

  if (!wild) {
    // auta na miejscach w głębi kwartału, równolegle do siebie
    const rows = style === 'commerce' || style === 'center' ? 5 : style === 'blocks' ? 4 : 2;
    for (let k = 0; k < rows; k++) {
      const x0 = X + 30 + rnd() * 160, z0 = Z + 30 + rnd() * 180;
      const yaw = facing(x0, z0);
      const n = 3 + Math.floor(rnd() * 6);
      for (let c = 0; c < n; c++) {
        if (rnd() < 0.2) continue;
        const x = x0 + Math.cos(yaw) * c * 3.1, z = z0 - Math.sin(yaw) * c * 3.1;
        put(b.car, x, z, 2.3, item(x, z, yaw + (rnd() < 0.5 ? 0 : Math.PI) + (rnd() - 0.5) * 0.08, 1, 1, 0xffffff, PARKED[Math.floor(rnd() * PARKED.length)]));
      }
    }
    if (style === 'commerce' || style === 'center') {
      // auta na parkingach wymalowanych w gruncie
      for (let lx = Math.floor(X / 34); lx * 34 < X + BLOCK; lx++) {
        for (let lz = Math.floor(Z / 24); lz * 24 < Z + BLOCK; lz++) {
          if (!parkingLot(lx, lz)) continue;
          for (let k = 1; k <= 9; k++) {
            for (const row of [6.5, 17.5]) {
              const x = lx * 34 + 3 + 2.8 * k, z = lz * 24 + row;
              if (rnd() < 0.55 && x >= X && x < X + BLOCK && z >= Z && z < Z + BLOCK) put(b.car, x, z, 1.35, item(x, z, rnd() < 0.5 ? 0 : Math.PI, 1, 1, 0xffffff, PARKED[Math.floor(rnd() * PARKED.length)]));
            }
          }
        }
      }
    }
    if (style === 'blocks') {
      // kąciki przy blokach: ławki, trzepak, pranie i piaskownica w zasięgu wzroku od klatek
      for (const c of planBlock(i, j).items) {
        if (c.top < 12) continue;
        for (const [list, n, r] of [[b.bench, 4, 1.2], [b.trzepak, 1, 1.8], [b.laundry, 1, 2.8], [b.bed, 2, 1.6], [b.sandbox, 1, 2.2], [b.bin, 1, 2.2]] as const) {
          let left: number = n;
          for (let k = 0; k < n * 5 && left > 0; k++) {
            const a = rnd() * 6.283, d = 16 + rnd() * 26;
            const x = c.x + Math.cos(a) * d, z = c.z + Math.sin(a) * d;
            if (x >= X && x < X + BLOCK && z >= Z && z < Z + BLOCK) {
              const it = item(x, z);
              if (!put(list, x, z, r, it)) continue;
              it.yaw = facing(x, z);
              left--;
            }
          }
        }
      }
      scatter(b.trzepak, 7, 1.8);
      scatter(b.laundry, 6, 2.8);
      scatter(b.sandbox, 4, 2.2);
      scatter(b.bench, 26, 1.2);
      scatter(b.bin, 9, 2.2);
      scatter(b.bed, 14, 1.6, 1.5708);
      scatter(b.column, 2, 1);
      scatter(b.booth, 2, 1.8);
      scatter(b.stall, 1, 3);
    } else if (style === 'suburb' || style === 'allotments') {
      // ogródki: kilka grządek obok siebie, przy nich jabłonie
      for (let g = 0; g < 6; g++) {
        const [ax, az] = spot();
        const yaw = facing(ax, az);
        for (let k = 0; k < 4; k++) {
          const x = ax + Math.cos(yaw) * (k % 2) * 7.4 + Math.sin(yaw) * Math.floor(k / 2) * 6.4;
          const z = az - Math.sin(yaw) * (k % 2) * 7.4 + Math.cos(yaw) * Math.floor(k / 2) * 6.4;
          put(b.plot, x, z, 3.2, item(x, z, yaw));
        }
        for (let k = 0; k < 6; k++) tree(ax - 9 + rnd() * 26, az - 9 + rnd() * 26, V.Apple, 0.55 + rnd() * 0.3);
      }
      scatter(b.laundry, 4, 2.8);
      scatter(b.bench, 8, 1.2);
      scatter(b.bin, 3, 2.2);
      scatter(b.trzepak, 2, 1.8);
    } else if (style === 'industry') {
      scatter(b.bin, 7, 2.2);
      scatter(b.booth, 1, 1.8);
      scatter(b.bench, 3, 1.2);
    } else {
      // starówka, centrum, handel: stragany po kilka, ławki, słupy, budki
      const old = style === 'oldtown';
      for (let g = 0; g < (old ? 4 : 11); g++) {
        const [ax, az] = spot();
        const yaw = facing(ax, az);
        for (let k = 0; k < 3; k++) {
          const x = ax + Math.sin(yaw) * k * 5.2, z = az + Math.cos(yaw) * k * 5.2;
          put(b.stall, x, z, 1.7, item(x, z, yaw + 1.5708));
        }
      }
      scatter(b.column, old ? 3 : 4, 1);
      scatter(b.booth, 3, 1.8);
      scatter(b.bench, old ? 14 : 34, 1.2);
      scatter(b.bed, 12, 1.6, 1.5708);
      scatter(b.bin, 4, 2.2);
    }
  }

  // kępy drzew na podwórkach (parki i zagajniki sadzi CapitalWorldBuilder)
  const groves = wild ? 0 : style === 'industry' ? 4 : style === 'oldtown' ? 4 : style === 'blocks' ? 22 : 8;
  for (let k = 0; k < groves; k++) {
    const [gx, gz] = spot();
    const count = 2 + Math.floor(rnd() * 4);
    const v = style === 'industry' ? V.Birch : TREE_VARIANTS[Math.floor(rnd() * 3)];
    for (let c = 0; c < count; c++) tree(gx + (rnd() - 0.5) * 16, gz + (rnd() - 0.5) * 16, v, 0.55 + rnd() * 0.45);
  }

  // plac: kwietniki i szpaler po obwodzie
  if (inPlaza(mx, mz, 125)) {
    const P = CITY_PLAZA;
    for (let x = P.x0 + 6; x < P.x1 - 4; x += 16) {
      for (const z of [P.z0 + 6, P.z1 - 6, P.z0 + 120, P.z1 - 70]) {
        if (x < X || x >= X + BLOCK || z < Z || z >= Z + BLOCK || !cityOpen(x, z, 1.6)) continue;
        b.bed.push(item(x, z, 0));
        if (cityOpen(x + 8, z, 2)) b.tree.push(item(x + 8, z, x, 0.6, 0.6, 0xffffff, V.Lime));
      }
    }
  }
  markTreads(b);
  return b;
}

const M = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const E = new THREE.Euler();
const P = new THREE.Vector3();
const S = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

/** Drzewa w trzech progach szczegółu (materiały landTrees same przenikają je z odległością). */
class Trees {
  private readonly kit: TreeKit = treeKit();
  private readonly near = new Map<number, [THREE.InstancedMesh, THREE.InstancedMesh]>();
  private readonly mid = new Map<number, THREE.InstancedMesh>();
  private readonly clump: THREE.InstancedMesh;
  private seen = 0;

  constructor(group: THREE.Group) {
    const make = (geo: THREE.BufferGeometry, mat: THREE.Material, cap: number, shadow = false): THREE.InstancedMesh => {
      const m = new THREE.InstancedMesh(geo, mat, cap);
      m.count = 0;
      m.frustumCulled = false;
      m.receiveShadow = true;
      m.castShadow = shadow;
      m.setColorAt(0, C.setHex(0xffffff));
      group.add(m);
      cullInstances(m);
      return m;
    };
    for (const v of TREE_VARIANTS) {
      const f = this.kit.full[v];
      this.near.set(v, [make(f.wood, f.woodMat, 260, true), make(f.leaves, f.leafMat, 260, true)]);
      if (!this.mid.has(GROUP[v])) this.mid.set(GROUP[v], make(this.kit.mid[GROUP[v]], this.kit.midMat, 4000));
    }
    this.clump = make(this.kit.clump, this.kit.farMat, 4000);
  }

  begin(): void {
    this.kit.refresh();
    this.seen = 0;
  }

  private static put(m: THREE.InstancedMesh, color: THREE.Color): void {
    if (m.count >= m.instanceMatrix.count) return;
    m.setMatrixAt(m.count, M);
    m.setColorAt(m.count++, color);
  }

  add(t: Item, px: number, pz: number): void {
    const d = Math.hypot(t.x - px, t.z - pz);
    const h = Math.abs(Math.sin(t.x * 12.9898 + t.z * 78.233) * 43758.5453) % 1;
    M.compose(P.set(t.x, cityY(t.x, t.z) - 0.2, t.z), Q.setFromAxisAngle(UP, h * 6.283), S.set(t.sx, t.sx * (0.9 + h * 0.25), t.sx));
    const { near, mid } = this.kit.quality;
    // zapas na drogę gracza między kolejnymi przebudowami
    if (d < near + 45) {
      const [wood, leaves] = this.near.get(t.v)!;
      Trees.put(wood, C.setScalar(0.8 + h * 0.3));
      Trees.put(leaves, C.setHex(LEAF_TINT[t.v]).multiplyScalar(0.86 + h * 0.28));
    }
    if (d > near - 45 && d < mid + 45) Trees.put(this.mid.get(GROUP[t.v])!, C.setScalar(0.82 + h * 0.32));
    if (d > mid - 45 && this.seen++ % 3 === 0) Trees.put(this.clump, C.setHex(FAR_TINT[GROUP[t.v]]).multiplyScalar(0.85 + h * 0.3));
  }
}

const LYING = new Set<Kind>(['path', 'bed', 'sandbox', 'plot', 'hedge']);
const lean = { pitch: 0, roll: 0 };

export class CityYards {
  readonly group = new THREE.Group();
  private readonly blocks = new Map<number, Block>();
  private readonly meshes = new Map<Kind, THREE.InstancedMesh>();
  private readonly cars: Array<{ near: THREE.InstancedMesh; far: THREE.InstancedMesh }> = [];
  private readonly trees: Trees;
  private queue: Array<[number, number]> = [];
  private lastX = Infinity;
  private lastZ = Infinity;
  private far = 1500;
  private dirty = false;

  constructor(fleet: readonly BakedVehicle[]) {
    this.group.name = 'city-yards';
    const solid = applyAtmosphere(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0 }), { rim: 0.05 });
    const leafy = leafySkin(applyAtmosphere(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 })));
    const flat = applyAtmosphere(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }));
    const make = (geo: THREE.BufferGeometry, mat: THREE.Material, cap: number): THREE.InstancedMesh => {
      const m = new THREE.InstancedMesh(geo, mat, cap);
      m.count = 0;
      m.frustumCulled = false;
      m.receiveShadow = true;
      m.setColorAt(0, C.setHex(0xffffff));
      this.group.add(m);
      cullInstances(m);
      return m;
    };
    for (const k of KINDS) this.meshes.set(k, make(GEO[k](), k === 'path' ? flat : k === 'hedge' || k === 'bed' ? leafy : solid, CAP[k]));
    // własne kopie geometrii aut (oryginały należą do ruchu ulicznego)
    for (const v of PARKED) this.cars.push({ near: make(fleet[v].body.clone(), solid, 80), far: make(fleet[v].low.clone(), solid, 260) });
    this.trees = new Trees(this.group);
  }

  setRange(far: number): void {
    this.far = far;
    this.lastX = Infinity;
  }

  /** ile najbliższych kwartałów trzeba jeszcze zbudować pilnie (po teleporcie) */
  private rush = 0;

  update(px: number, pz: number): void {
    const jumped = Math.abs(px - this.lastX) > 200 || Math.abs(pz - this.lastZ) > 200;
    if (jumped || Math.abs(px - this.lastX) > 30 || Math.abs(pz - this.lastZ) > 30) {
      this.lastX = px;
      this.lastZ = pz;
      this.dirty = true;
      this.queue.length = 0;
      const far = this.far;
      for (let i = Math.max(CITY_CELLS.i0, Math.floor((px - far) / BLOCK)); i <= Math.min(CITY_CELLS.i1, Math.floor((px + far) / BLOCK)); i++) {
        for (let j = Math.max(CITY_CELLS.j0, Math.floor((pz - far) / BLOCK)); j <= Math.min(CITY_CELLS.j1, Math.floor((pz + far) / BLOCK)); j++) {
          if (!this.blocks.has(i * 10000 + j)) this.queue.push([i, j]);
        }
      }
      this.queue.sort((a, b) => Math.hypot(a[0] * BLOCK + 125 - px, a[1] * BLOCK + 125 - pz) - Math.hypot(b[0] * BLOCK + 125 - px, b[1] * BLOCK + 125 - pz));
    }
    // po teleporcie najbliższe kwartały od razu, reszta w budżecie klatki
    const until = sliceEnd(3);
    this.rush = jumped ? 9 : arrival.on ? this.rush : 0;
    while (this.queue.length && (this.rush > 0 ? rushNow() : performance.now() < until)) {
      if (this.rush > 0) this.rush--;
      const [i, j] = this.queue.shift()!;
      this.blocks.set(i * 10000 + j, buildBlock(i, j));
      this.dirty = true;
    }
    if (this.dirty && ((jumped && !this.rush) || !this.queue.length || (this.blocks.size & 31) === 0)) this.fill(px, pz);
  }

  private fill(px: number, pz: number): void {
    this.dirty = false;
    this.trees.begin();
    const all = this.group.children as THREE.InstancedMesh[];
    for (const m of all) m.count = 0;
    const far2 = this.far * this.far;
    // najbliższe kwartały pierwsze, żeby limity instancji nie obcinały otoczenia gracza
    const list = [...this.blocks.values()]
      .map((b) => [Math.hypot(Math.max(b.x - px, 0, px - b.x - BLOCK), Math.max(b.z - pz, 0, pz - b.z - BLOCK)), b] as const)
      .filter(([d]) => d * d <= far2)
      .sort((a, b) => a[0] - b[0]);
    for (const [d, b] of list) {
      for (const k of d > 350 ? [] : KINDS) {
        const mesh = this.meshes.get(k)!;
        const path = k === 'path';
        for (const it of b[k]) {
          if (mesh.count >= CAP[k]) break;
          // płaskie i długie rzeczy leżą na stoku, stojące trzymają pion
          if (LYING.has(k)) {
            slopeAt(cityY, it.x, it.z, it.yaw, path ? it.sz / 2 : 1.5, 1.2, lean);
            Q.setFromEuler(E.set(lean.pitch, it.yaw, lean.roll, 'YXZ'));
          } else Q.setFromEuler(E.set(0, it.yaw, 0, 'YXZ'));
          // ścieżki krzyżujące się ze sobą nie mogą migotać
          M.compose(P.set(it.x, cityY(it.x, it.z) + (path ? 0.02 + (mesh.count % 7) * 0.001 : 0.02), it.z), Q, S.set(it.sx, 1, it.sz));
          mesh.setMatrixAt(mesh.count, M);
          mesh.setColorAt(mesh.count++, C.setHex(it.color));
        }
      }
      for (const it of b.tree) this.trees.add(it, px, pz);
      for (const it of b.car) {
        const c = this.cars[it.v];
        const away = Math.hypot(it.x - px, it.z - pz);
        const mesh = away < 90 ? c.near : c.far;
        // dalej niż 700 m aut i tak nie widać, a to tysiące trójkątów
        if (away > 700 || mesh.count >= mesh.instanceMatrix.count) continue;
        slopeAt(cityY, it.x, it.z, it.yaw, 1.4, 0.7, lean);
        Q.setFromEuler(E.set(lean.pitch, it.yaw, lean.roll, 'YXZ'));
        M.compose(P.set(it.x, cityY(it.x, it.z) + 0.03, it.z), Q, S.set(1, 1, 1));
        mesh.setMatrixAt(mesh.count++, M);
      }
    }
    for (const m of all) {
      instancesChanged(m, m.count);
    }
  }

  /** Kolizje z zaparkowanymi autami, pniami drzew i drobiazgami. */
  push<T extends Point & { hit: boolean }>(d: T, r: number, fleet: readonly BakedVehicle[], tmp: Point): void {
    const i = Math.floor(d.x / BLOCK), j = Math.floor(d.z / BLOCK);
    const b = this.blocks.get(i * 10000 + j);
    if (!b) return;
    const solid = (it: Item, hx: number, hz: number): void => {
      if (Math.abs(it.x - d.x) > 6 || Math.abs(it.z - d.z) > 6) return;
      if (pushFromBox(d.x, d.z, r, it.x, it.z, Math.cos(it.yaw), -Math.sin(it.yaw), hx, hz, tmp)) {
        d.x = tmp.x;
        d.z = tmp.z;
        d.hit = true;
      }
    };
    for (const c of b.car) solid(c, fleet[c.v].hx, fleet[c.v].hz);
    for (const k of KINDS) {
      const s = SOLID[k];
      if (s) for (const it of b[k]) solid(it, s[0], s[1]);
    }
    for (const t of b.tree) {
      if (Math.abs(t.x - d.x) > 2 || Math.abs(t.z - d.z) > 2) continue;
      if (pushFromCircle(d.x, d.z, r, t.x, t.z, TRUNK[t.v] * t.sx, tmp)) {
        d.x = tmp.x;
        d.z = tmp.z;
        d.hit = true;
      }
    }
  }
}
