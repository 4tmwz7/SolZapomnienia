/**
 * Rzeźbiarnia: gładkie bryły organiczne ze zlepionych prymitywów (pole odległości → „surface nets”)
 * i drapowane tkaniny. Używają jej modele przeciwników. Geometrie są zapamiętywane po nazwie,
 * więc kolejne sztuki tego samego przeciwnika niczego nie liczą.
 */
import * as THREE from 'three';
import { smoothNoise3 } from './MeshKit';

/** Kapsuła od `a` do `b` o promieniach `ra`, `rb`; `flat` spłaszcza ją w osi Z, `cut` odejmuje. */
export interface Lump {
  a: readonly [number, number, number];
  b?: readonly [number, number, number];
  ra: number;
  rb?: number;
  flat?: number;
  /** prostopadłościan zamiast kapsuły: półwymiary (środek w `a`) */
  box?: readonly [number, number, number];
  cut?: boolean;
  /** kolor bryły; sąsiednie płynnie się mieszają */
  hex: number;
}

export interface SculptOptions {
  /** bok komórki siatki w metrach */
  cell: number;
  /** promień zlewania brył */
  blend: number;
  /** amplituda i skala nierówności */
  bump?: number;
  bumpScale?: number;
  /** nalot (sól, mech) na powierzchniach skierowanych ku górze */
  crust?: number;
  crustAmount?: number;
  /** ściemnienie zagłębień 0..1 */
  cavity?: number;
  flat?: boolean;
  seed?: number;
}

const cache = new Map<string, THREE.BufferGeometry>();

/** Zwraca geometrię o danej nazwie, licząc ją tylko za pierwszym razem. */
export function sculpted(name: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = cache.get(name);
  if (!g) cache.set(name, (g = make()));
  return g;
}

function lumpDistance(l: Lump, x: number, y: number, z: number): number {
  const [ax, ay, az] = l.a;
  if (l.box) {
    const r = l.ra;
    const qx = Math.abs(x - ax) - l.box[0] + r, qy = Math.abs(y - ay) - l.box[1] + r, qz = Math.abs(z - az) - l.box[2] + r;
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - r;
  }
  const [bx, by, bz] = l.b ?? l.a;
  const f = l.flat ?? 1;
  const dx = bx - ax, dy = by - ay, dz = (bz - az) / f;
  const px = x - ax, py = y - ay, pz = (z - az) / f;
  const len = dx * dx + dy * dy + dz * dz;
  const t = len > 0 ? Math.max(0, Math.min(1, (px * dx + py * dy + pz * dz) / len)) : 0;
  return (Math.hypot(px - dx * t, py - dy * t, pz - dz * t) - (l.ra + ((l.rb ?? l.ra) - l.ra) * t)) * Math.min(1, f + 0.15);
}

export function sculpt(lumps: readonly Lump[], o: SculptOptions): THREE.BufferGeometry {
  const { cell, blend, bump = 0, bumpScale = 5, seed = 1 } = o;
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const l of lumps) {
    if (l.cut) continue;
    for (const p of [l.a, l.b ?? l.a]) for (let k = 0; k < 3; k++) {
      const r = (l.box ? l.box[k] : Math.max(l.ra, l.rb ?? 0) * (k === 2 ? Math.max(1, l.flat ?? 1) : 1)) + bump + cell * 2;
      min[k] = Math.min(min[k], p[k] - r);
      max[k] = Math.max(max[k], p[k] + r);
    }
  }
  const nx = Math.ceil((max[0] - min[0]) / cell) + 1, ny = Math.ceil((max[1] - min[1]) / cell) + 1, nz = Math.ceil((max[2] - min[2]) / cell) + 1;
  const field = (x: number, y: number, z: number): number => {
    let d = 1e3;
    for (const l of lumps) {
      const e = lumpDistance(l, x, y, z);
      if (l.cut) {
        const k = Math.max(0, blend * 0.4 - Math.abs(-e - d)) / (blend * 0.4);
        d = Math.max(-e, d) + k * k * blend * 0.1;
      } else {
        const k = Math.max(0, blend - Math.abs(e - d)) / blend;
        d = Math.min(e, d) - k * k * blend * 0.25;
      }
    }
    if (bump && Math.abs(d) < bump * 2 + cell * 2) {
      d += (smoothNoise3(x * bumpScale, y * bumpScale, z * bumpScale, 1, seed) - 0.5) * 2 * bump
        + (smoothNoise3(x * bumpScale * 2.7, y * bumpScale * 2.7, z * bumpScale * 2.7, 1, seed + 9) - 0.5) * bump * 0.9;
    }
    return d;
  };
  const f = new Float32Array(nx * ny * nz);
  const id = (i: number, j: number, k: number): number => i + nx * (j + ny * k);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) f[id(i, j, k)] = field(min[0] + i * cell, min[1] + j * cell, min[2] + k * cell);
  const vert = new Int32Array(nx * ny * nz).fill(-1);
  const pos: number[] = [];
  const corner: number[] = [];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let mask = 0;
    for (let c = 0; c < 8; c++) if ((corner[c] = f[id(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2))]) < 0) mask |= 1 << c;
    if (mask === 0 || mask === 255) continue;
    let sx = 0, sy = 0, sz = 0, n = 0;
    for (let c = 0; c < 8; c++) for (const b of [1, 2, 4]) {
      if (c & b) continue;
      const e = c | b;
      if (((mask >> c) & 1) === ((mask >> e) & 1)) continue;
      const t = corner[c] / (corner[c] - corner[e]);
      sx += (c & 1) + (b === 1 ? t : 0);
      sy += ((c >> 1) & 1) + (b === 2 ? t : 0);
      sz += (c >> 2) + (b === 4 ? t : 0);
      n++;
    }
    vert[id(i, j, k)] = pos.length / 3;
    pos.push(min[0] + (i + sx / n) * cell, min[1] + (j + sy / n) * cell, min[2] + (k + sz / n) * cell);
  }
  const index: number[] = [];
  const quad = (a: number, b: number, c: number, d: number, flip: boolean): void => {
    if (flip) index.push(a, c, b, a, d, c);
    else index.push(a, b, c, a, c, d);
  };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const s = f[id(i, j, k)] < 0;
    if (s !== f[id(i + 1, j, k)] < 0) quad(vert[id(i, j - 1, k - 1)], vert[id(i, j, k - 1)], vert[id(i, j, k)], vert[id(i, j - 1, k)], !s);
    if (s !== f[id(i, j + 1, k)] < 0) quad(vert[id(i - 1, j, k - 1)], vert[id(i - 1, j, k)], vert[id(i, j, k)], vert[id(i, j, k - 1)], !s);
    if (s !== f[id(i, j, k + 1)] < 0) quad(vert[id(i - 1, j - 1, k)], vert[id(i, j - 1, k)], vert[id(i, j, k)], vert[id(i - 1, j, k)], !s);
  }
  let g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  if (o.flat) g = g.toNonIndexed();
  g.computeVertexNormals();
  // kolor: waga odwrotna do odległości od bryły, zagłębienia ciemniejsze, nalot od góry
  const p = g.getAttribute('position'), nor = g.getAttribute('normal');
  const col = new Float32Array(p.count * 3);
  const base = new THREE.Color(), out = new THREE.Color(), crust = new THREE.Color(o.crust ?? 0xffffff);
  const solid = lumps.filter((l) => !l.cut);
  const tints = solid.map((l) => new THREE.Color(l.hex));
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    out.setRGB(0, 0, 0);
    let w = 0;
    solid.forEach((l, n) => {
      const q = 1 / (0.02 + Math.max(0, lumpDistance(l, x, y, z)) ** 1.5 * 6);
      w += q;
      out.r += tints[n].r * q;
      out.g += tints[n].g * q;
      out.b += tints[n].b * q;
    });
    out.multiplyScalar(1 / w);
    const nx1 = nor.getX(i), ny1 = nor.getY(i), nz1 = nor.getZ(i);
    if (o.crust !== undefined) {
      const speck = smoothNoise3(x * 8, y * 8, z * 8, 1, seed + 31) * 0.65 + smoothNoise3(x * 21, y * 21, z * 21, 1, seed + 37) * 0.35;
      const k = Math.max(0, Math.min(1, (ny1 * 0.6 + speck * 1.5 - 1.42 + (o.crustAmount ?? 0.3)) * 2.2));
      out.lerp(crust, k * 0.72);
    }
    // próbka pola nad powierzchnią: w szczelinie sąsiednia ściana jest blisko
    const open = field(x + nx1 * 0.09, y + ny1 * 0.09, z + nz1 * 0.09) / 0.09;
    const shade = 1 - (o.cavity ?? 0.5) * Math.max(0, Math.min(1, 1 - open)) - (1 - ny1) * 0.08;
    base.copy(out).multiplyScalar(shade * (0.86 + smoothNoise3(x * 9, y * 9, z * 9, 1, seed + 5) * 0.28));
    col.set([base.r, base.g, base.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

/** Warstwica szaty: wysokość, półosie i głębokość fałd. */
export type DrapeRing = readonly [y: number, rx: number, rz: number, fold: number];

/** Szata z fałdami pogłębiającymi się ku dołowi, z poszarpanym brzegiem i rozcięciem z przodu. */
export function drape(rings: readonly DrapeRing[], o: { folds: number; hex: number; hem: number; ragged?: number; slit?: number; seed?: number; lean?: number }): THREE.BufferGeometry {
  const seg = 72, rows = 26, seed = o.seed ?? 1;
  const pos: number[] = [], col: number[] = [], index: number[] = [];
  const a = new THREE.Color(o.hex), b = new THREE.Color(o.hem), c = new THREE.Color();
  for (let j = 0; j <= rows; j++) {
    const t = (j / rows) * (rings.length - 1);
    const n = Math.min(rings.length - 2, Math.floor(t)), f = t - n;
    const e = f * f * (3 - 2 * f) * 0.5 + f * 0.5;
    const at = (k: number): number => rings[n][k] + (rings[n + 1][k] - rings[n][k]) * e;
    const down = j / rows;
    for (let i = 0; i <= seg; i++) {
      const an = (i / seg) * Math.PI * 2;
      const wave = Math.sin(an * o.folds + Math.sin(an * 3 + seed) * 1.3 + down * 0.8) * 0.6 + Math.sin(an * o.folds * 1.9 + seed * 2.1) * 0.4;
      const sharp = Math.sign(wave) * Math.pow(Math.abs(wave), 0.7);
      let k = 1 + sharp * at(3);
      const front = Math.exp(-((Math.cos(an) - 1) ** 2) * 180) * Math.max(0, down - 0.35);
      k -= front * (o.slit ?? 0);
      const tear = j === rows ? (smoothNoise3(Math.cos(an) * 5, Math.sin(an) * 5, seed, 1, seed) - 0.35) * (o.ragged ?? 0) : 0;
      pos.push(Math.sin(an) * at(1) * k, at(0) + tear, Math.cos(an) * at(2) * k + (o.lean ?? 0) * down);
      c.copy(a).lerp(b, Math.pow(down, 2.2)).multiplyScalar((0.8 + sharp * 0.3 - front * 0.8) * (0.9 + smoothNoise3(Math.cos(an) * 6, down * 14, Math.sin(an) * 6, 1, seed) * 0.2));
      col.push(c.r, c.g, c.b);
    }
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) {
    const p = j * (seg + 1) + i, q = p + seg + 1;
    index.push(p, q, p + 1, p + 1, q, q + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** Zwisające pasmo (wodorost, strzęp): wąska, skręcona wstęga od (0,0,0) w dół. */
export function strand(len: number, w: number, hex: number, seed: number): THREE.BufferGeometry {
  const pos: number[] = [], col: number[] = [], index: number[] = [];
  const c = new THREE.Color();
  const n = 9;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const x = Math.sin(t * 5 + seed) * 0.05 * t, z = Math.cos(t * 4 + seed * 1.7) * 0.06 * t;
    const tw = t * 2.2 + seed, ww = w * (1 - t * 0.75) * (0.8 + 0.4 * Math.sin(i * 2.4 + seed));
    for (const s of [-1, 1]) {
      pos.push(x + Math.cos(tw) * ww * s, -len * t, z + Math.sin(tw) * ww * s);
      c.setHex(hex).multiplyScalar(1.1 - t * 0.55 + s * 0.08);
      col.push(c.r, c.g, c.b);
    }
    if (i < n) index.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** Druza: kilka graniastych kryształów rosnących z jednego punktu (oś +Y). */
export function crystalCluster(size: number, count: number, seed: number): THREE.BufferGeometry {
  const pos: number[] = [], col: number[] = [];
  const c = new THREE.Color();
  const up = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3(), q = new THREE.Quaternion(), v = new THREE.Vector3(), o = new THREE.Vector3();
  for (let n = 0; n < count; n++) {
    const r = (k: number): number => Math.abs(Math.sin(seed * 37.7 + n * 12.9898 + k * 78.233) * 43758.5453) % 1;
    const h = size * (n === 0 ? 1 : 0.35 + r(1) * 0.5), w = size * (0.1 + r(2) * 0.07) * (n === 0 ? 1.2 : 1);
    const an = r(3) * 6.283, tilt = n === 0 ? r(4) * 0.15 : 0.25 + r(4) * 0.6;
    dir.set(Math.cos(an) * Math.sin(tilt), Math.cos(tilt), Math.sin(an) * Math.sin(tilt));
    q.setFromUnitVectors(up, dir);
    o.set(Math.cos(an) * size * 0.12, 0, Math.sin(an) * size * 0.12);
    const at = (i: number, y: number, k: number): THREE.Vector3 => v.set(Math.cos((i / 6) * 6.283 + r(5)) * w * k, y, Math.sin((i / 6) * 6.283 + r(5)) * w * k).applyQuaternion(q).add(o).clone();
    const tip = at(0, h, 0);
    for (let i = 0; i < 6; i++) {
      const a = at(i, -size * 0.1, 0.8), b = at(i + 1, -size * 0.1, 0.8), e = at(i, h * 0.72, 1), f = at(i + 1, h * 0.72, 1);
      const tris: Array<[THREE.Vector3, number]> = [[a, 0.45], [e, 0.95], [b, 0.45], [b, 0.45], [e, 0.95], [f, 0.95], [e, 0.95], [tip, 1.2], [f, 0.95]];
      const face = 0.85 + r(10 + i) * 0.3;
      for (const [p, l] of tris) {
        pos.push(p.x, p.y, p.z);
        c.setRGB(0.93, 0.98, 0.95).multiplyScalar(l * face);
        col.push(c.r, c.g, c.b);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}
