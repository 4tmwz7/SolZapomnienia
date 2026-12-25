/**
 * CityTypes.ts — katalog brył Solnogrodu (PRL 1987) jako czyste dane, bez THREE.
 * Układ lokalny: środek budynku w (0, 0), grunt y = 0, front od strony +z.
 * Z tych samych części powstaje geometria (CityArchitecture) i kolizje (CityPlan).
 */

export type V2 = [number, number];

/** Styl ściany rozumiany przez shader elewacji. */
export const S = {
  BLANK: 0, PANEL: 1, TENEMENT: 2, CURTAIN: 3, RIBBON: 4, FINS: 5, INDUSTRIAL: 6, SHOP: 7, ROUND: 8,
  ROOF: 9, TILE: 10, METAL: 11, NEON: 12, PLAIN: 13, HOUSE: 14, GALLERY: 15, GARAGE: 16, DECK: 17, CRYSTAL: 18, MURAL: 19, TEXT: 20,
} as const;

export interface Opts {
  /** 0 = detal tylko z bliska, 1 = bryła widoczna także z daleka (domyślnie 1) */
  lod?: 0 | 1;
  /** kolor i styl górnej pokrywy */
  cap?: number;
  capS?: number;
  /** skala i przesunięcie górnego obrysu: [sx, sz, dx, dz] */
  top?: [number, number, number?, number?];
  /** wymuszenie kolizji (domyślnie: gdy bryła sięga gruntu) */
  solid?: boolean;
}

export type Part =
  | { k: 'p'; pts: V2[]; y0: number; y1: number; c: number; s: number; o: Opts }
  | { k: 'l'; x: number; z: number; prof: V2[]; seg: number; c: number; s: number; o: Opts }
  | { k: 'h'; f: (u: number, v: number) => [number, number, number]; nu: number; nv: number; c: number; s: number; o: Opts }
  | { k: 'b'; a: [number, number, number]; b: [number, number, number]; t: number; c: number; s: number; o: Opts }
  | { k: 't'; word: string; x: number; y: number; z: number; h: number; yaw: number; c: number; vertical: boolean; o: Opts };

export class B {
  parts: Part[] = [];
  constructor(readonly rnd: () => number) {}

  pick<T>(list: readonly T[]): T {
    return list[Math.floor(this.rnd() * list.length)];
  }
  int(a: number, b: number): number {
    return a + Math.floor(this.rnd() * (b - a + 1));
  }

  poly(pts: V2[], y0: number, h: number, c: number, s: number, o: Opts = {}): void {
    this.parts.push({ k: 'p', pts, y0, y1: y0 + h, c, s, o });
  }
  box(x: number, z: number, w: number, d: number, y0: number, h: number, c: number, s: number, o: Opts = {}): void {
    this.poly([[x - w / 2, z - d / 2], [x + w / 2, z - d / 2], [x + w / 2, z + d / 2], [x - w / 2, z + d / 2]], y0, h, c, s, o);
  }
  /** detal z bliska bez kolizji */
  deco(x: number, z: number, w: number, d: number, y0: number, h: number, c: number, s: number = S.PLAIN): void {
    this.box(x, z, w, d, y0, h, c, s, { lod: 0, solid: false });
  }
  ngon(x: number, z: number, r: number, n: number, y0: number, h: number, c: number, s: number, o: Opts = {}, rot = 0, rz = r): void {
    const pts: V2[] = [];
    for (let i = 0; i < n; i++) {
      const a = rot + (i / n) * Math.PI * 2;
      pts.push([x + Math.cos(a) * r, z + Math.sin(a) * rz]);
    }
    this.poly(pts, y0, h, c, s, o);
  }
  /** bryła obrotowa o profilu [promień, y] */
  lathe(x: number, z: number, prof: V2[], seg: number, c: number, s: number, o: Opts = {}): void {
    this.parts.push({ k: 'l', x, z, prof, seg, c, s, o });
  }
  sheet(f: (u: number, v: number) => [number, number, number], nu: number, nv: number, c: number, s: number, o: Opts = {}): void {
    this.parts.push({ k: 'h', f, nu, nv, c, s, o });
  }
  beam(a: [number, number, number], b: [number, number, number], t: number, c: number, o: Opts = {}, s: number = S.PLAIN): void {
    this.parts.push({ k: 'b', a, b, t, c, s, o });
  }
  sign(word: string, x: number, y: number, z: number, h: number, c: number, yaw = 0, vertical = false, lod: 0 | 1 = 0): void {
    this.parts.push({ k: 't', word, x, y, z, h, yaw, c, vertical, o: { lod } });
  }

  // ── detale ──

  /** zamknięte drzwi z ościeżą, daszkiem i stopniem — na ścianie zwróconej ku +z */
  door(x: number, z: number, c = 0x4a3527, w = 1.6): void {
    this.deco(x, z + 0.06, w + 0.4, 0.14, 0, 2.7, 0xbdb4a2);
    this.deco(x, z + 0.14, w, 0.08, 0, 2.45, c);
    this.deco(x, z + 0.2, 0.06, 0.05, 0.2, 2.1, 0x2a2420);
    this.deco(x + w * 0.28, z + 0.21, 0.08, 0.06, 1.05, 0.14, 0xd8c070);
    this.deco(x, z + 0.55, w + 1.2, 1.1, 2.75, 0.14, 0x6a655c);
    this.deco(x, z + 0.4, w + 0.6, 0.6, 0, 0.14, 0x8a857c);
  }
  /** pas balkonów na ścianie frontowej */
  balconies(x: number, z: number, w: number, y0: number, floors: number, fh: number, colors: number[], dir = 1): void {
    for (let f = 0; f < floors; f++) {
      const c = colors[f % colors.length];
      this.deco(x, z + dir * 0.55, w, 1.1, y0 + f * fh - 0.12, 0.14, 0xb8b2a4);
      this.deco(x, z + dir * 1.07, w, 0.08, y0 + f * fh, 1.0, c);
      for (const sx of [-1, 1]) this.deco(x + (sx * w) / 2, z + dir * 0.55, 0.08, 1.1, y0 + f * fh, 1.0, c);
    }
  }
  /** sterczyny na płaskim dachu: nadbudówki, anteny, suszarnie */
  roofJunk(x: number, z: number, w: number, d: number, y: number): void {
    const n = Math.max(1, Math.floor(w / 16));
    for (let i = 0; i < n; i++) {
      const px = x - w / 2 + ((i + 0.5) / n) * w + (this.rnd() - 0.5) * 4;
      this.box(px, z, 3.4, Math.min(4, d * 0.6), y, 2.4, 0x8a857c, S.BLANK, { cap: 0x3c3a36 });
      this.deco(px + 2.6, z - d * 0.2, 1.2, 1.2, y, 0.9, 0x6e7478);
      const ax = px - 3 - this.rnd() * 2;
      this.beam([ax, y, z], [ax, y + 4 + this.rnd() * 3, z], 0.07, 0x55595c, { lod: 0 });
      for (let k = 0; k < 3; k++) this.beam([ax - 0.7 + k * 0.1, y + 3 + k * 0.45, z], [ax + 0.7 - k * 0.1, y + 3 + k * 0.45, z], 0.05, 0x55595c, { lod: 0 });
    }
    // attyka
    for (const s of [-1, 1]) {
      this.deco(x, z + (s * d) / 2, w, 0.24, y, 0.55, 0x9a948a);
      this.deco(x + (s * w) / 2, z, 0.24, d, y, 0.55, 0x9a948a);
    }
  }
  /** maszt z linkami i praniem */
  washlines(x: number, z: number, w: number, y: number): void {
    for (const s of [-1, 1]) this.beam([x + (s * w) / 2, y, z], [x + (s * w) / 2, y + 2, z], 0.1, 0x55595c, { lod: 0 });
    this.beam([x - w / 2, y + 1.9, z], [x + w / 2, y + 1.9, z], 0.03, 0x33363a, { lod: 0 });
    for (let u = -w / 2 + 0.8; u < w / 2 - 0.6; u += 1.3) this.deco(x + u, z, 0.9, 0.04, y + 0.9 + this.rnd() * 0.3, 0.9, this.pick([0xe6e2d5, 0x9cb4c4, 0xc46a5a, 0xd9c27a]));
  }
}

// ─────────────────────────────────────────────────────────────────────────────
//  Palety
// ─────────────────────────────────────────────────────────────────────────────

const SAND = [0xd9c9a4, 0xcdbb95, 0xe0d2b0, 0xc4ae88];
const CONCRETE = [0xb4ada0, 0xa39d92, 0xc2bcae, 0x969187];
const OCHRE = [0xd9a95c, 0xc98a5a, 0xd8bd7a, 0xc9785e];
const COOL = [0xb9c8d0, 0xd9ddd8, 0x8fa8b8, 0xc7d0c4];
const GREEN = [0xaebc94, 0xd6d8c4, 0x8ea687, 0xc9c6a4];
const BRICK = [0x9a5a42, 0x8a4a36, 0xa86a4c, 0x7c4636];
const TENE = [0xc9a06a, 0xb8735a, 0xd2b98c, 0x8f9a86, 0xbfa3a0, 0xa9906c, 0xcfc4a8];
const TILES = [0x8a3f30, 0x6f3a32, 0x4d5256, 0x93503a];
const NEONC = [0xff4a5c, 0x5ad8ff, 0xffd23c, 0x6dff8a, 0xff6ad0, 0xff8a30, 0xbfefff];
const SHOPS = ['APTEKA', 'BAR MLECZNY', 'SPOŁEM', 'PEWEX', 'DOM KSIĄŻKI', 'CEPELIA', 'JUBILER', 'KAWIARNIA', 'PIEKARNIA', 'FRYZJER', 'DELIKATESY', 'MODA POLSKA', 'WARZYWA', 'ORBIS', 'PKO', 'RTV'];

export const PAL = { SAND, CONCRETE, OCHRE, COOL, GREEN, BRICK, TENE, TILES, NEONC, SHOPS };

export interface P {
  w?: number;
  d?: number;
  n?: number; // liczba pięter
  c?: number;
  word?: string;
  /** odcinki estakady: słupy (lokalne x), które trzeba pominąć */
  skip?: number[];
}

export type TypeFn = (b: B, p: P) => void;

/** parter usługowy z witrynami i szyldem od frontu */
function shopBase(b: B, w: number, d: number, c: number, sign = true): void {
  b.box(0, 0, w, d, 0, 4, c, S.SHOP, { cap: 0x6a655c });
  b.deco(0, d / 2 + 0.6, w, 1.2, 3.5, 0.18, 0x5d5850);
  if (sign) {
    for (let x = -w / 2 + 6; x < w / 2 - 4; x += 13) if (b.rnd() < 0.7) b.sign(b.pick(SHOPS), x, 4.55, d / 2 + 0.12, 0.85, b.pick(NEONC));
  }
}

function pitched(b: B, x: number, z: number, w: number, d: number, y: number, h: number, c: number, wall: number, alongX = true): void {
  b.box(x, z, w + 0.5, d + 0.5, y, h, wall, S.BLANK, { top: alongX ? [1, 0.03] : [0.03, 1], cap: c, capS: S.TILE });
  // połacie: pokrycie nieco nad szczytami
  const hw = w / 2 + 0.55, hd = d / 2 + 0.55;
  for (const s of [-1, 1]) {
    if (alongX) b.sheet((u, v) => [x - hw + u * hw * 2, y + v * h + 0.12, z + s * hd * (1 - v)], 1, 1, c, S.TILE);
    else b.sheet((u, v) => [x + s * hw * (1 - v), y + v * h + 0.12, z - hd + u * hd * 2], 1, 1, c, S.TILE);
  }
}

function chimneys(b: B, w: number, y: number, n = 3): void {
  for (let i = 0; i < n; i++) b.box(-w / 2 + ((i + 0.5) / n) * w + (b.rnd() - 0.5) * 2, -0.8 + b.rnd() * 1.6, 0.9, 0.7, y, 2.6, 0x8a5240, S.PLAIN, { lod: 0, solid: false });
}

function fence(b: B, x0: number, z0: number, x1: number, z1: number, c: number): void {
  const len = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(len / 1.1));
  for (let i = 0; i <= n; i++) b.beam([x0 + ((x1 - x0) * i) / n, 0, z0 + ((z1 - z0) * i) / n], [x0 + ((x1 - x0) * i) / n, 1.05, z0 + ((z1 - z0) * i) / n], 0.09, c, { lod: 0, solid: false });
  for (const y of [0.45, 0.88]) b.beam([x0, y, z0], [x1, y, z1], 0.06, c, { lod: 0, solid: false });
}

/** płot z furtką i podjazdem, żywopłot, krzaki; ogródek ma 3 m, bo dalej kończy się działka i zaczyna chodnik */
function garden(b: B, w: number, d: number): void {
  const hw = w / 2 + 2.6, front = d / 2 + 3, c = b.pick([0x8a7a5a, 0x6d6f6a, 0x4a5a48, 0xd9d4c4]);
  fence(b, -hw, front, -w * 0.05, front, c);
  fence(b, w * 0.05 + 1.3, front, hw - 3.2, front, c);
  for (const s of [-1, 1]) fence(b, s * hw, front, s * hw, -d / 2 - 2, c);
  b.deco(hw - 1.7, d / 2 + 0.5, 2.8, front * 2 - d, 0.02, 0.05, 0x8f897c);
  b.deco(w * 0.05 + 0.65, d / 2 + 1.5, 1.2, 3, 0.02, 0.06, 0xa39d92);
  for (let i = 0; i < 5; i++) {
    const x = -hw + 1 + b.rnd() * (w - 1), z = d / 2 + 1.1 + b.rnd() * 1.2;
    b.lathe(x, z, [[0.1, 0], [0.5 + b.rnd() * 0.3, 0.35], [0.45, 0.8], [0.05, 1.05]], 7, b.pick([0x4f7a3a, 0x3f6a34, 0x6a8a3a]), S.PLAIN, { lod: 0, solid: false });
  }
  for (let x = -hw; x < hw - 1; x += 1.3) b.deco(x + 0.6, -d / 2 - 2.4, 1.3, 0.8, 0, 0.9 + b.rnd() * 0.3, 0x3f6a34);
}

export const TYPES = {
  // ── wysokie ──
  schodkowiec(b, p) {
    const c = p.c ?? b.pick(SAND), w = p.w ?? 34, d = p.d ?? 30, n = p.n ?? b.int(24, 32);
    shopBase(b, w, d, 0x8a8275);
    let y = 4, cw = w - 4, cd = d - 4;
    for (let i = 0; i < 4; i++) {
      const h = Math.round((n * [0.46, 0.27, 0.17, 0.1][i])) * 3.2;
      b.box(0, 0, cw, cd, y, h, c, i < 2 ? S.FINS : S.RIBBON, { cap: 0x55524a });
      b.deco(0, 0, cw + 0.8, cd + 0.8, y + h - 0.5, 0.7, 0xe0d8c4);
      y += h;
      cw *= 0.76;
      cd *= 0.76;
    }
    b.box(0, 0, 5, 5, y, 4, 0x8a857c, S.BLANK);
    b.beam([0, y + 4, 0], [0, y + 18, 0], 0.3, 0x55595c);
    b.door(0, d / 2, 0x3a2c22, 3);
  },
  trojkat(b, p) {
    const c = p.c ?? b.pick(COOL), r = (p.w ?? 34) / 2, n = p.n ?? b.int(16, 26);
    const tri = (rr: number): V2[] => [0, 1, 2].flatMap((i): V2[] => {
      const a = Math.PI / 2 + (i * Math.PI * 2) / 3;
      return [[Math.cos(a - 0.22) * rr, Math.sin(a - 0.22) * rr], [Math.cos(a + 0.22) * rr, Math.sin(a + 0.22) * rr]];
    });
    b.ngon(0, 0, r * 0.82, 6, 0, 4.4, 0x6d685e, S.SHOP);
    b.poly(tri(r), 4.4, n * 3, c, S.RIBBON, { cap: 0x55524a });
    for (let f = 1; f < n; f += 4) b.poly(tri(r + 0.35), 4.4 + f * 3, 0.3, 0xe6e2d5, S.PLAIN, { lod: 0, solid: false });
    b.ngon(0, 0, r * 0.28, 3, 4.4 + n * 3, 5, 0x8f5a44, S.FINS, {}, Math.PI / 2);
    b.sign(p.word ?? 'ORBIS', 0, 4.4 + n * 3 + 7, 0, 2.6, b.pick(NEONC), 0, false, 1);
    b.door(0, r * 0.71, 0x30343a, 2.4);
  },
  okraglak(b, p) {
    const c = p.c ?? b.pick([...SAND, ...COOL]), r = (p.w ?? 26) / 2, n = p.n ?? b.int(14, 24);
    b.ngon(0, 0, r * 0.86, 12, 0, 4, 0x77716a, S.SHOP);
    b.ngon(0, 0, r, 20, 4, n * 3, c, S.RIBBON, { cap: 0x55524a });
    for (let f = 0; f <= n; f += 1) b.lathe(0, 0, [[r + 0.02, 4 + f * 3 - 0.14], [r + 0.3, 4 + f * 3 - 0.14], [r + 0.3, 4 + f * 3 + 0.14], [r + 0.02, 4 + f * 3 + 0.14]], 20, 0xdcd5c4, S.PLAIN, { lod: 0 });
    b.ngon(0, 0, r * 0.62, 14, 4 + n * 3, 4.5, 0x6a7478, S.CURTAIN);
    b.lathe(0, 0, [[r * 0.75, 8.5 + n * 3], [r * 0.76, 9 + n * 3], [0.2, 10.5 + n * 3]], 14, 0x9c3b2e, S.METAL);
    b.door(0, r * 0.84, 0x2c3238, 2.2);
  },
  kukurydza(b, p) {
    const c = p.c ?? b.pick([0xd9d4c4, 0xcfc4a8, 0xc7d0c4]), r = (p.w ?? 24) / 2 - 1.6, n = p.n ?? b.int(15, 19);
    b.ngon(0, 0, r * 0.7, 10, 0, 7, 0x8a857c, S.BLANK);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.2;
      b.box(Math.cos(a) * r * 0.92, Math.sin(a) * r * 0.92, 0.8, 0.8, 0, 7, 0xa39d92, S.PLAIN);
    }
    b.ngon(0, 0, r, 16, 7, n * 3, c, S.PANEL, { cap: 0x55524a });
    const bc = b.pick([0xd9863a, 0x3f7a8a, 0xb84a3a, 0x6a8a4a]);
    for (let f = 0; f < n; f++) {
      const y = 7 + f * 3;
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + (Math.PI / 8) * (f % 2 ? 0.25 : -0.25);
        b.ngon(Math.cos(a) * r, Math.sin(a) * r, 1.7, 7, y - 0.1, 1.05, f % 3 ? c : bc, S.PLAIN, { solid: false, lod: f % 2 ? 0 : 1 });
      }
    }
    b.ngon(0, 0, r * 0.45, 10, 7 + n * 3, 5, 0x8a857c, S.BLANK);
    b.beam([0, 12 + n * 3, 0], [0, 20 + n * 3, 0], 0.25, 0x55595c);
    b.door(0, r * 0.7, 0x4a3527, 1.8);
  },
  superjednostka(b, p) {
    const w = p.w ?? 96, d = p.d ?? 14, n = p.n ?? 15, c = p.c ?? b.pick(CONCRETE);
    for (let x = -w / 2 + 4; x <= w / 2 - 4; x += 11) b.box(x, 0, 1.4, d - 3, 0, 6.5, 0x8f897c, S.PLAIN, { top: [1.9, 1.1] });
    for (let x = -w / 2 + 14; x < w / 2; x += 32) b.box(x, 0, 6, d - 4, 0, 6.5, 0x77716a, S.SHOP);
    b.box(0, 0, w, d, 6.5, n * 2.9, c, S.PANEL, { cap: 0x4c4a44 });
    const cols = [b.pick(OCHRE), b.pick(COOL), 0xb84a3a];
    for (let x = -w / 2 + 5, i = 0; x < w / 2 - 3; x += 8, i++) b.balconies(x, d / 2, 3.6, 6.9, n, 2.9, [cols[i % 3]]);
    for (let x = -w / 2 + 16; x < w / 2; x += 32) {
      b.box(x, -d / 2 - 1.2, 4, 2.4, 0, 6.5 + n * 2.9 + 3, 0xd8d2c2, S.FINS);
    }
    b.roofJunk(0, 0, w, d, 6.5 + n * 2.9);
  },
  falowiec(b, p) {
    const w = p.w ?? 150, d = p.d ?? 12, n = p.n ?? 11, c = p.c ?? b.pick(COOL);
    const seg = Math.round(w / 12.5), step = w / seg;
    const zAt = (x: number): number => Math.sin((x / w) * Math.PI * 5) * 6;
    const stripe = [b.pick([0xd9863a, 0x3f7a8a, 0xb84a3a]), 0xe6e2d5, b.pick([0x6a8a4a, 0x35587a, 0xd9a02a])];
    for (let i = 0; i < seg; i++) {
      const x0 = -w / 2 + i * step, x1 = x0 + step, z0 = zAt(x0), z1 = zAt(x1);
      b.poly([[x0, z0 - d / 2], [x1, z1 - d / 2], [x1, z1 + d / 2], [x0, z0 + d / 2]], 0, n * 2.9 + 2, c, S.PANEL, { cap: 0x4c4a44 });
      const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
      b.balconies(mx, mz + d / 2 + 0.3, step * 0.55, 3.1, n - 1, 2.9, [stripe[i % 3]]);
      b.box(mx, mz, 3, 4, n * 2.9 + 2, 2.2, 0x8a857c, S.BLANK);
      if (i % 3 === 1) b.door(mx, mz + d / 2, 0x3f5a4d);
    }
  },
  sedesowiec(b, p) {
    const c = p.c ?? b.pick([0xd9d4c4, 0xc9bea4, 0xb9c4a8]), w = p.w ?? 24, n = p.n ?? b.int(13, 18);
    const cut = (s: number): V2[] => {
      const h = s / 2, k = s * 0.18;
      return [[-h + k, -h], [h - k, -h], [h, -h + k], [h, h - k], [h - k, h], [-h + k, h], [-h, h - k], [-h, -h + k]];
    };
    b.poly(cut(w - 4), 0, 4.2, 0x77716a, S.SHOP);
    b.poly(cut(w), 4.2, n * 3, c, S.ROUND, { cap: 0x55524a });
    for (const s of [-1, 1]) {
      b.box(s * (w / 2 + 0.4), 0, 0.8, w * 0.3, 4.2, n * 3 + 2, 0x8f5a44, S.BLANK);
    }
    b.poly(cut(w + 1.4), 4.2 + n * 3, 0.8, 0xe6e2d5, S.PLAIN);
    b.roofJunk(0, 0, w - 4, w - 4, 5 + n * 3);
    b.door(0, (w - 4) / 2, 0x4a3527, 2);
  },
  palacSoli(b) {
    const c = 0xd8c8a2, trim = 0xefe4c8;
    // skrzydła i ryzality, wieża do 178 m z kryształową iglicą
    b.box(0, 0, 110, 70, 0, 6, 0xa59a82, S.SHOP, { cap: 0x6a655c });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      b.box(sx * 40, sz * 22, 26, 22, 6, 24, c, S.FINS, { cap: 0x6f6a60 });
      b.box(sx * 40, sz * 22, 15, 13, 30, 14, c, S.FINS);
      b.ngon(sx * 40, sz * 22, 4, 8, 44, 6, trim, S.FINS);
      b.lathe(sx * 40, sz * 22, [[4.4, 50], [0.3, 60]], 8, 0x6f8f84, S.METAL);
    }
    b.box(0, 0, 46, 40, 6, 48, c, S.FINS, { cap: 0x6f6a60 });
    b.box(0, 0, 49, 43, 54, 2, trim, S.PLAIN);
    for (let x = -20; x <= 20; x += 5) for (const z of [-20.5, 20.5]) b.box(x, z, 1, 1, 56, 4, trim, S.PLAIN, { top: [0.1, 0.1] });
    b.box(0, 0, 32, 28, 56, 36, c, S.FINS);
    b.box(0, 0, 35, 31, 92, 1.6, trim, S.PLAIN);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      b.box(sx * 14, sz * 12, 4.5, 4.5, 93.6, 9, c, S.FINS);
      b.box(sx * 14, sz * 12, 4.5, 4.5, 102.6, 7, 0x6f8f84, S.METAL, { top: [0.05, 0.05] });
    }
    b.box(0, 0, 21, 19, 93.6, 26, c, S.FINS);
    b.box(0, 0, 23, 21, 119.6, 1.4, trim, S.PLAIN);
    b.ngon(0, 0, 7.5, 8, 121, 17, c, S.FINS, {}, Math.PI / 8);
    b.ngon(0, 0, 8.5, 8, 138, 1.2, trim, S.PLAIN, {}, Math.PI / 8);
    b.lathe(0, 0, [[6.4, 139.2], [4.4, 146], [1.6, 152], [1, 162], [0.25, 172]], 8, 0x6f8f84, S.METAL);
    b.lathe(0, 0, [[0.2, 168], [3, 174], [0.1, 183]], 6, 0xeaffff, S.CRYSTAL);
    // zegary i portyk
    for (let k = -18; k <= 18; k += 6) b.ngon(k, 38, 0.9, 8, 0, 11, trim, S.PLAIN, { lod: 0 });
    b.box(0, 37, 44, 7, 11, 2.4, trim, S.PLAIN);
    b.box(0, 37, 40, 6, 13.4, 4, c, S.PLAIN, { top: [0.2, 1] });
    b.sign('DOM SOLI', 0, 12.2, 40.7, 1.7, 0xffd23c, 0, false, 1);
    b.door(0, 35, 0x3a2c22, 4);
    for (const x of [-10, 10]) b.door(x, 35, 0x3a2c22, 2.4);
  },
  naPalach(b, p) {
    const w = p.w ?? 62, d = p.d ?? 13, n = p.n ?? b.int(8, 12), c = p.c ?? b.pick([...COOL, ...GREEN]);
    for (let x = -w / 2 + 3; x <= w / 2 - 2; x += 9) for (const z of [-d / 2 + 1.5, d / 2 - 1.5]) b.ngon(x, z, 0.55, 8, 0, 4.2, 0xc2bcae, S.PLAIN);
    b.box(-w / 4, 0, 5, 7, 0, 4.2, 0x6d6a62, S.SHOP);
    b.box(w / 4, 0, 5, 7, 0, 4.2, 0x6d6a62, S.SHOP);
    b.box(0, 0, w, d, 4.2, n * 3, c, S.RIBBON, { cap: 0x4c4a44 });
    const acc = b.pick([0xb84a3a, 0x35587a, 0xd9a02a]);
    for (let x = -w / 2; x <= w / 2; x += w / 5) b.deco(x, d / 2 + 0.35, 0.5, 0.7, 4.2, n * 3, acc);
    b.box(0, 0, w + 1, d + 1, 4.2 + n * 3, 0.7, 0xe6e2d5, S.PLAIN);
    b.roofJunk(0, 0, w, d, 4.9 + n * 3);
  },
  megablok(b, p) {
    const c = p.c ?? b.pick(CONCRETE), w = p.w ?? 90, d = p.d ?? 16, n = 16;
    const H = n * 3;
    // trzy wieże klatek i przewieszone segmenty z prześwitami
    const xs = [-w / 2 + 9, 0, w / 2 - 9];
    for (const x of xs) {
      b.box(x, 0, 18, d, 0, H, c, S.PANEL, { cap: 0x4c4a44 });
      b.box(x, -d / 2 - 1.5, 4, 3, 0, H + 5, 0x8a857c, S.FINS);
      b.door(x, d / 2, 0x35587a);
      b.roofJunk(x, 0, 18, d, H);
    }
    for (const x of [-w / 4, w / 4]) {
      const gap = w / 2 - 27;
      b.box(x, 0, gap + 0.2, d - 2, 7, 12, c, S.GALLERY, { cap: 0x6a655c });
      b.box(x, 0, gap + 0.2, d - 5, 28, 12, b.pick(OCHRE), S.GALLERY, { cap: 0x6a655c });
      b.box(x, 0, gap + 0.2, d - 2, H - 2, 6, c, S.RIBBON, { cap: 0x4c4a44 });
      for (const y of [19, 40]) b.washlines(x, 0, gap * 0.7, y);
    }
    for (const y of [20, 30, 40]) b.deco(0, d / 2 + 0.7, w, 1.4, y, 0.25, 0xd8d2c2);
  },
  mrowkowiec(b, p) {
    const c = p.c ?? b.pick(BRICK), w = p.w ?? 84, d = p.d ?? 13, n = p.n ?? b.int(8, 11);
    b.box(0, 0, w, d, 0, n * 3, c, S.HOUSE, { cap: 0x4c4a44 });
    for (let f = 1; f < n; f++) {
      b.deco(0, d / 2 + 0.8, w - 4, 1.6, f * 3 - 0.12, 0.16, 0xd8d2c2);
      b.deco(0, d / 2 + 1.55, w - 4, 0.1, f * 3, 1.05, f % 3 === 0 ? 0xd9a02a : 0xc9c4b4);
    }
    for (const x of [-w / 2 + 2, -w / 6, w / 6, w / 2 - 2]) {
      b.box(x, d / 2 + 1, 4, 2, 0, n * 3 + 2.5, 0x8a857c, S.FINS);
      b.door(x, d / 2 + 2, 0x4a3527, 1.6);
    }
    b.roofJunk(0, 0, w, d, n * 3);
  },
  punktowiec(b, p) {
    const c = p.c ?? b.pick([...COOL, ...OCHRE]), a = (p.w ?? 30) / 2, n = p.n ?? b.int(12, 17);
    const c2 = b.pick([0xe6e2d5, 0xc9785e, 0x8fa8b8]);
    b.box(0, 0, a * 2, a * 0.9, 0, n * 3 + 1.5, c, S.PANEL, { cap: 0x4c4a44 });
    b.box(0, 0, a * 0.9, a * 2, 0, n * 3 + 4, c2, S.PANEL, { cap: 0x4c4a44 });
    for (const s of [-1, 1]) b.balconies(s * a * 0.72, a * 0.45, a * 0.5, 3.6, n - 1, 3, [c2, c]);
    b.box(0, 0, 6, 6, n * 3 + 4, 3, 0x8a857c, S.BLANK);
    b.door(0, a, 0x3f5a4d);
    b.roofJunk(0, 0, a * 0.9, a * 1.8, n * 3 + 4);
  },
  trojramienny(b, p) {
    const c = p.c ?? b.pick([...SAND, ...GREEN]), L = (p.w ?? 40) / 2, n = p.n ?? b.int(13, 20);
    for (let i = 0; i < 3; i++) {
      const an = -Math.PI / 2 + (i * Math.PI * 2) / 3, ux = Math.cos(an), uz = Math.sin(an), h = (n - i * 2) * 3;
      const at = (u: number, v: number): V2 => [ux * u - uz * v, uz * u + ux * v];
      b.poly([at(0, -5), at(L, -5), at(L, 5), at(0, 5)], 0, h, c, S.PANEL, { cap: 0x4c4a44 });
      b.poly([at(L, -5.4), at(L + 0.9, -5.4), at(L + 0.9, 5.4), at(L, 5.4)], 0, h + 1.4, b.pick([0xb84a3a, 0x35587a, 0x8a857c]), S.BLANK);
    }
    b.ngon(0, 0, 7, 6, 0, n * 3 + 5, 0xd8d2c2, S.FINS, { cap: 0x4c4a44 });
    b.sign(p.word ?? 'POLAM', 0, n * 3 + 7, 0, 2.4, b.pick(NEONC), 0, false, 1);
    b.door(0, 7, 0x2c3238, 2);
  },
  hotelSkos(b, p) {
    const c = p.c ?? 0xd6d0bc, n = p.n ?? 24, H = n * 3.1;
    b.box(0, 3, 54, 30, 0, 7, 0x6f6a60, S.SHOP, { cap: 0x55524a });
    b.box(-6, -2, 36, 14, 7, H, c, S.RIBBON, { top: [0.72, 1, 10, 0], cap: 0x4c4a44 });
    b.box(16, -2, 7, 16, 7, H * 0.86, 0x9a5a44, S.FINS, { top: [0.6, 1, 3, 0] });
    b.box(4, -2, 16, 12, 7 + H, 5, 0x35424e, S.CURTAIN, { cap: 0x4c4a44 });
    b.sign('HOTEL SOLNY', 4, 7 + H + 7.4, 4.2, 3.2, 0xffd23c, 0, false, 1);
    b.deco(0, 19, 18, 4, 4.4, 0.35, 0xb84a3a);
    for (const x of [-8, 8]) b.beam([x, 0, 20.6], [x, 4.4, 20.6], 0.25, 0xc9c6bb);
    b.door(0, 18, 0x2c3238, 3.4);
  },
  biurowiecSzklo(b, p) {
    const w = p.w ?? 30, d = p.d ?? 22, n = p.n ?? b.int(14, 26);
    const c = p.c ?? b.pick([0x4a6a72, 0x56604a, 0x6a5a48, 0x3f5468]);
    b.box(0, 0, w + 8, d + 6, 0, 5, 0xb9b3a4, S.SHOP, { cap: 0x6a655c });
    b.box(0, 0, w, d, 5, n * 3.3, c, S.CURTAIN, { cap: 0x3c3a36 });
    b.box(-w / 2 - 1.2, 0, 2.4, 6, 0, 5 + n * 3.3 + 4, 0xd8d2c2, S.FINS);
    b.box(0, 0, w + 0.6, d + 0.6, 5 + n * 3.3, 1.2, 0x8a857c, S.PLAIN);
    b.roofJunk(0, 0, w - 4, d - 4, 6.2 + n * 3.3);
    b.sign(p.word ?? b.pick(['UNITRA', 'PKO', 'ORBIS', 'CHEMIA', 'MOTOZBYT']), 2, 8.6 + n * 3.3, d / 2 - 1, 3, b.pick(NEONC), 0, false, 1);
    b.door(0, d / 2 + 3, 0x2c3238, 3);
  },
  budowa(b, p) {
    const w = p.w ?? 26, d = p.d ?? 18, done = b.int(9, 13);
    b.box(0, 0, w, d, 0, done * 3, 0xb4ada0, S.PANEL, { cap: 0x8a857c });
    for (let f = done; f < done + 6; f++) {
      b.box(0, 0, w, d, f * 3 + 2.7, 0.3, 0xa39d92, S.PLAIN);
      for (const x of [-w / 2 + 0.6, -w / 6, w / 6, w / 2 - 0.6]) for (const z of [-d / 2 + 0.6, d / 2 - 0.6]) b.box(x, z, 0.5, 0.5, f * 3, 2.7, 0x969187, S.PLAIN, { lod: f % 2 ? 0 : 1 });
    }
    b.box(0, 0, 6, 6, done * 3, 22, 0x8f897c, S.BLANK);
    // żuraw wieżowy
    const hx = -w / 2 - 2.6, top = done * 3 + 34;
    b.box(hx, -2, 2, 2, 0, 1, 0x55524a, S.PLAIN);
    for (const dx of [-0.8, 0.8]) for (const dz of [-0.8, 0.8]) b.beam([hx + dx, 0, -2 + dz], [hx + dx, top, -2 + dz], 0.18, 0xd9a02a);
    for (let y = 0; y < top - 2; y += 3) {
      b.beam([hx - 0.8, y, -1.2], [hx + 0.8, y + 3, -1.2], 0.1, 0xd9a02a, { lod: 0 });
      b.beam([hx + 0.8, y, -2.8], [hx - 0.8, y + 3, -2.8], 0.1, 0xd9a02a, { lod: 0 });
    }
    b.beam([hx - 9, top, -2], [hx + 34, top, -2], 0.9, 0xd9a02a);
    b.beam([hx, top, -2], [hx, top + 6, -2], 0.4, 0xd9a02a);
    b.beam([hx, top + 6, -2], [hx + 24, top + 0.4, -2], 0.08, 0x33363a);
    b.beam([hx, top + 6, -2], [hx - 8, top + 0.4, -2], 0.08, 0x33363a);
    b.box(hx - 8, -2, 3, 2, top - 2.2, 2, 0x8a857c, S.PLAIN);
    b.box(hx, -0.4, 2, 1.8, top - 2.6, 2.2, 0x35424e, S.CURTAIN, { solid: false });
    b.beam([hx + 22, top, -2], [hx + 22, top - 16, -2], 0.06, 0x33363a);
    b.box(hx + 22, -2, 4, 2, top - 17, 1, 0x969187, S.PLAIN, { solid: false });
    for (let x = -w / 2; x <= w / 2; x += 2.6) b.deco(x, d / 2 + 4, 2.4, 0.15, 0, 2, x % 5 > 2 ? 0x8a7455 : 0x7a6445);
    b.box(0, d / 2 + 4, w + 1, 0.2, 0, 2, 0x8a7455, S.PLAIN, { lod: 0 });
    b.sign('PROGRAM PARTII PROGRAMEM NARODU', 0, done * 1.8, d / 2 + 0.15, 1.3, 0xff4a5c);
  },
  tarasowiec(b, p) {
    const c = p.c ?? b.pick([...SAND, ...GREEN]), w = p.w ?? 60, d = p.d ?? 30, n = p.n ?? 8;
    for (let f = 0; f < n; f++) {
      const dd = d - f * (d - 10) / n, ww = w - f * 3;
      const z = -d / 2 + dd / 2;
      b.box(0, z, ww, dd, f * 3, 3, c, f ? S.PANEL : S.SHOP, { cap: 0x8a7a5a });
      b.deco(0, z + dd / 2 - 0.15, ww, 0.3, f * 3 + 3, 0.9, 0xd8d2c2);
      for (let x = -ww / 2 + 3; x < ww / 2 - 2; x += 7) if (b.rnd() < 0.6) b.deco(x, z + dd / 2 - 0.8, 2.6, 0.8, f * 3 + 3, 0.6 + b.rnd() * 0.5, b.pick([0x55753a, 0x6a8a44, 0xa85a4a]));
    }
    b.box(-w * 0.3, -d / 2 + 4, 6, 6, 0, n * 3 + 8, 0x8a857c, S.FINS);
    b.door(8, d / 2, 0x4a3527, 2);
  },
  krysztal(b, p) {
    const h = (p.n ?? 40) * 3.6, r = (p.w ?? 36) / 2;
    b.ngon(0, 0, r + 5, 6, 0, 6, 0x8f897c, S.SHOP);
    b.ngon(0, 0, r * 0.86, 6, 6, h * 0.55, 0x8fc4cc, S.CURTAIN, { top: [1.16, 1.16] });
    b.ngon(0, 0, r, 6, 6 + h * 0.55, h * 0.3, 0xa9d8dc, S.CURTAIN, { top: [0.62, 0.62], cap: 0x6a8a90 });
    b.ngon(0, 0, r * 0.6, 6, 6 + h * 0.85, h * 0.2, 0xd9ffff, S.CRYSTAL, { top: [0.02, 0.02] });
    for (const [a, k] of [[0.6, 0.5], [2.8, 0.38], [4.6, 0.62]]) {
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      b.ngon(x, z, r * 0.34, 6, 0, h * k, 0x9ccdd4, S.CURTAIN, { top: [0.9, 0.9] });
      b.ngon(x, z, r * 0.31, 6, h * k, h * 0.09, 0xd9ffff, S.CRYSTAL, { top: [0.02, 0.02] });
    }
    b.sign('KRYSZTAŁ', 0, 8.2, r + 4.6, 2, 0xbfefff, 0, false, 1);
    b.door(0, (r + 5) * 0.86, 0x2c3238, 3);
  },
  bliznieta(b, p) {
    const c = p.c ?? 0xc9bea4, n = p.n ?? 40;
    for (const s of [-1, 1]) {
      const h = (n - (s > 0 ? 4 : 0)) * 3.2;
      b.box(s * 24, 0, 22, 22, 0, h, c, S.RIBBON, { cap: 0x4c4a44 });
      for (const e of [-1, 1]) b.box(s * 24 + e * 11.3, 0, 1, 8, 0, h + 3, 0x9a5a44, S.FINS);
      b.box(s * 24, 0, 14, 14, h, 6, 0x35424e, S.CURTAIN, { cap: 0x4c4a44 });
      b.beam([s * 24, h + 6, 0], [s * 24, h + 22, 0], 0.35, 0xb84a3a);
      b.door(s * 24, 11, 0x2c3238, 3);
    }
    b.box(0, 0, 26.4, 9, 60, 7, 0x4a6a72, S.CURTAIN, { cap: 0x3c3a36, solid: false });
    b.box(0, 0, 26.4, 9, 92, 4, 0x4a6a72, S.CURTAIN, { cap: 0x3c3a36, solid: false });
    b.sign('SÓL TO SKARB NARODU', 0, 69, 4.7, 2.2, 0xbfefff, 0, false, 1);
  },
  deska(b, p) {
    const c = p.c ?? b.pick([...CONCRETE, ...COOL]), w = p.w ?? 46, d = p.d ?? 12, n = p.n ?? b.int(15, 22);
    b.box(0, 0, w, d, 0, n * 3, c, S.PANEL, { cap: 0x4c4a44 });
    b.box(w / 2 + 2, 0, 4, d * 0.7, 0, n * 3 + 7, b.pick([0x9a5a44, 0x6a7478]), S.FINS);
    b.box(-w / 2 - 0.15, 0, 0.3, d * 0.9, 9, n * 3 - 14, b.pick([0xd9a02a, 0x35587a, 0xb84a3a]), S.MURAL, { solid: false });
    b.roofJunk(0, 0, w, d, n * 3);
    for (let x = -w / 2 + 7; x < w / 2 - 4; x += 15) b.door(x, d / 2, 0x3f5a4d);
    for (let x = -w / 2 + 12; x < w / 2 - 6; x += 15) b.balconies(x, d / 2, 3.2, 3.2, n - 1, 3, [b.pick(OCHRE), 0xc9c6bb]);
  },
  iglicaTV(b) {
    b.box(0, 0, 40, 26, 0, 8, 0x9a948a, S.RIBBON, { cap: 0x55524a });
    b.lathe(0, 0, [[9, 0], [5, 40], [3.2, 110], [2.8, 128]], 10, 0xc2bcae, S.PLAIN);
    b.lathe(0, 0, [[3, 126], [13, 132], [13.5, 138], [10, 141], [11, 142], [8, 146], [2.5, 148]], 16, 0x8fa8b8, S.CURTAIN);
    for (let y = 148, i = 0; y < 188; y += 8, i++) b.lathe(0, 0, [[1.4 - i * 0.2, y], [1.2 - i * 0.2, y + 8]], 6, i % 2 ? 0xe6e2d5 : 0xb03a30, S.PLAIN);
    b.lathe(0, 0, [[13.6, 133], [14, 133.6], [13.6, 134.2]], 16, 0xff3020, S.NEON);
    b.door(0, 13, 0x2c3238, 2.4);
  },

  // ── kamienice i stare miasto ──
  kamienica(b, p) {
    const w = p.w ?? 17, d = p.d ?? 13, n = p.n ?? b.int(3, 5), c = p.c ?? b.pick(TENE), tile = b.pick(TILES);
    const H = 4.2 + n * 3.4;
    b.box(0, 0, w, d, 0, 4.2, 0x8f8272, S.SHOP);
    b.box(0, 0, w, d, 4.2, n * 3.4, c, S.TENEMENT);
    for (const y of [4.2, 4.2 + 3.4, H - 0.4]) b.deco(0, d / 2 + 0.18, w + 0.3, 0.36, y - 0.15, 0.35, 0xe0d6c0);
    b.box(0, 0, w + 0.9, d + 0.9, H, 0.45, 0xd8d0c0, S.PLAIN);
    pitched(b, 0, 0, w, d, H + 0.45, 3.4 + b.rnd() * 1.4, tile, c);
    chimneys(b, w, H + 2.2);
    for (const x of [-w / 2 + 1.1, w / 2 - 1.1]) {
      b.deco(x, d / 2 + 0.4, 0.08, 0.8, 3.45, 0.08, 0x2a2c2e);
      b.deco(x, d / 2 + 0.75, 0.32, 0.32, 3.05, 0.4, 0xffc270, S.NEON);
    }
    // wykusze
    for (const x of b.rnd() < 0.5 ? [0] : [-w / 3.2, w / 3.2]) {
      b.box(x, d / 2 + 0.6, 3.2, 1.2, 4.6, (n - 1) * 3.4, c, S.TENEMENT, { lod: 0, solid: false });
      b.box(x, d / 2 + 0.6, 3.6, 1.6, 4.6 + (n - 1) * 3.4, 1.8, tile, S.TILE, { lod: 0, solid: false, top: [0.1, 0.1, 0, -0.6], cap: tile });
      b.box(x, d / 2 + 0.3, 2, 0.6, 3.4, 1.2, 0xd8d0c0, S.PLAIN, { lod: 0, solid: false, top: [1.6, 2] });
    }
    for (const x of [-w / 3, w / 3]) if (b.rnd() < 0.6) b.balconies(x, d / 2, 2.6, 7.8, b.int(1, 2), 3.4, [0x33363a]);
    b.beam([w / 2 - 0.4, 0, d / 2 + 0.12], [w / 2 - 0.4, H, d / 2 + 0.12], 0.14, 0x55595c, { lod: 0 });
    b.door(b.pick([-1, 1]) * w * 0.32, d / 2, b.pick([0x4a3527, 0x33443a, 0x5a2a22]), 1.8);
    if (b.rnd() < 0.75) b.sign(p.word ?? b.pick(SHOPS), 0, 3.72, d / 2 + 0.16, 0.7, b.pick(NEONC));
    if (b.rnd() < 0.4) b.sign(b.pick(['KINO', 'HOTEL', 'APTEKA', 'BAR', 'SAM']), -w / 2 + 0.5, 12.5, d / 2 + 0.7, 1, b.pick(NEONC), 0, true);
  },
  naroznik(b, p) {
    const w = p.w ?? 18, n = p.n ?? b.int(4, 5), c = p.c ?? b.pick(TENE), H = 4.4 + n * 3.5, r = w / 2;
    // narożnik ścięty w stronę +x +z z okrągłą wieżyczką i kopułą
    const pts: V2[] = [[-r, -r], [r, -r], [r, r - 4], [r - 4, r], [-r, r]];
    b.poly(pts, 0, 4.4, 0x8f8272, S.SHOP);
    b.poly(pts, 4.4, n * 3.5, c, S.TENEMENT, { cap: 0x55504a });
    b.box(-1, -1, w - 1, w - 1, H, 3.2, b.pick(TILES), S.TILE, { top: [0.6, 0.6], cap: 0x55504a, capS: S.TILE });
    b.ngon(r - 2.6, r - 2.6, 3.3, 10, 4.4, n * 3.5 + 2.4, c, S.TENEMENT, { solid: false });
    const tip = H + 2.4;
    const dome = b.pick([0x6f8f84, 0x4d5a5e, 0x8a4a38]);
    b.lathe(r - 2.6, r - 2.6, [[3.7, tip], [3.9, tip + 0.4], [3.4, tip + 2.2], [2.2, tip + 3.8], [0.9, tip + 4.6], [0.9, tip + 5.8], [1.1, tip + 6], [0.1, tip + 9]], 12, dome, S.METAL);
    for (const y of [4.4, H - 0.3]) b.poly([[-r - 0.3, -r - 0.3], [r + 0.3, -r - 0.3], [r + 0.3, r - 3.8], [r - 3.8, r + 0.3], [-r - 0.3, r + 0.3]], y, 0.35, 0xe0d6c0, S.PLAIN, { lod: 0, solid: false });
    b.door(-r / 2, r, 0x4a3527, 1.8);
    b.sign(p.word ?? b.pick(SHOPS), -1.5, 3.8, r + 0.16, 0.75, b.pick(NEONC));
  },
  secesja(b, p) {
    const w = p.w ?? 19, d = p.d ?? 13, n = p.n ?? b.int(3, 4), c = p.c ?? b.pick([0xcfc4a8, 0x9fb0a0, 0xc9a884, 0xb9a0a0]);
    const H = 4.4 + n * 3.6;
    b.box(0, 0, w, d, 0, 4.4, 0x7d7466, S.SHOP);
    b.box(0, 0, w, d, 4.4, n * 3.6, c, S.TENEMENT, { cap: 0x55504a });
    b.box(0, 0, w + 0.8, d + 0.8, H, 0.5, 0xe6dcc4, S.PLAIN);
    b.box(0, -0.6, w - 1, d - 2, H + 0.5, 3.6, b.pick(TILES), S.TILE, { top: [0.75, 0.3] });
    // falisty szczyt nad środkiem
    b.sheet((u, v) => {
      const x = (u - 0.5) * w * 0.55, e = Math.sin(u * Math.PI);
      return [x, H + 0.5 + v * (1.2 + e * e * 3.4), d / 2 - 0.2];
    }, 10, 1, c, S.PLAIN);
    b.ngon(0, d / 2 - 0.15, 0.9, 10, H + 1.4, 1.6, 0x35424e, S.CURTAIN, { lod: 0, solid: false }, 0, 0.12);
    for (const x of [-w / 2 + 1, w / 2 - 1]) {
      b.ngon(x, d / 2 - 1, 1.2, 8, H + 0.5, 2.2, c, S.PLAIN);
      b.lathe(x, d / 2 - 1, [[1.5, H + 2.7], [1.1, H + 4], [0.1, H + 5.4]], 8, 0x6f8f84, S.METAL);
    }
    for (let x = -w / 2 + 0.4; x <= w / 2; x += (w - 0.8) / 4) b.deco(x, d / 2 + 0.15, 0.5, 0.3, 4.4, n * 3.6, 0xe6dcc4);
    b.balconies(0, d / 2 + 0.2, 4.4, 8, n - 1, 3.6, [0x2e3a34]);
    chimneys(b, w, H + 2, 2);
    b.door(-w / 4, d / 2, 0x33443a, 2);
    if (b.rnd() < 0.6) b.sign(p.word ?? b.pick(SHOPS), 2, 3.85, d / 2 + 0.16, 0.75, b.pick(NEONC));
  },
  oficyna(b, p) {
    const w = p.w ?? 16, d = p.d ?? 7, n = p.n ?? b.int(2, 3), c = p.c ?? b.pick([0x9a8a70, 0x8a7462, 0xa89c84]);
    b.box(0, 0, w, d, 0, n * 3, c, S.HOUSE, { cap: 0x45423e });
    b.sheet((u, v) => [-w / 2 - 0.3 + u * (w + 0.6), n * 3 + 0.1 + (1 - v) * 2.2, -d / 2 - 0.3 + v * (d + 0.8)], 1, 1, 0x4d4a46, S.METAL);
    b.box(0, -d / 2 + 0.2, w, 0.4, n * 3, 2.2, c, S.BLANK);
    b.door(-w / 4, d / 2, 0x4a3527, 1.3);
    // wózek, beczki, trzepak
    b.deco(w / 4, d / 2 + 0.6, 1.2, 0.8, 0, 1, 0x35587a);
    b.deco(w / 4 + 1.5, d / 2 + 0.6, 0.8, 0.8, 0, 1.1, 0x7c4a33);
    b.washlines(1, d / 2 + 2, Math.min(6, w * 0.4), 0);
  },
  bramaPrzelotowa(b, p) {
    const w = p.w ?? 20, d = p.d ?? 12, n = p.n ?? b.int(3, 4), c = p.c ?? b.pick(TENE);
    for (const s of [-1, 1]) b.box(s * (w / 4 + 1.5), 0, w / 2 - 3, d, 0, 4.4, 0x8f8272, S.SHOP);
    b.box(0, 0, w, d, 4.4, n * 3.3, c, S.TENEMENT);
    pitched(b, 0, 0, w, d, 4.4 + n * 3.3, 3.2, b.pick(TILES), c);
    // łuk bramy
    for (let i = 0; i < 6; i++) {
      const a0 = (i / 6) * Math.PI, a1 = ((i + 1) / 6) * Math.PI;
      for (const z of [-d / 2 - 0.05, d / 2 + 0.05]) b.beam([-Math.cos(a0) * 3, 3.2 + Math.sin(a0) * 1.2, z], [-Math.cos(a1) * 3, 3.2 + Math.sin(a1) * 1.2, z], 0.4, 0xd8d0c0, { lod: 0 });
    }
    b.deco(0, 0, 0.5, 0.5, 3.9, 0.3, 0xfff0c8, S.NEON);
    chimneys(b, w, 6 + n * 3.3, 2);
  },
  waska(b, p) {
    const w = p.w ?? 9, d = p.d ?? 12, n = p.n ?? b.int(2, 4), c = p.c ?? b.pick(TENE), H = 4 + n * 3.1;
    b.box(0, 0, w, d, 0, 4, 0x776c5e, S.SHOP);
    b.box(0, 0, w, d, 4, n * 3.1, c, S.TENEMENT);
    pitched(b, 0, 0, w, d, H, 4.2, b.pick(TILES), c, false);
    b.ngon(0, d / 2 + 0.3, 0.7, 8, H + 1, 1.3, 0x35424e, S.CURTAIN, { lod: 0, solid: false }, 0, 0.1);
    b.door(-w * 0.25, d / 2, 0x5a2a22, 1.2);
    b.sign(p.word ?? b.pick(['RUCH', 'SAM', 'NAPRAWA', 'FRYZJER', 'JUBILER']), 1.2, 3.55, d / 2 + 0.16, 0.6, b.pick(NEONC));
  },
  mansarda(b, p) {
    const w = p.w ?? 24, d = p.d ?? 13, n = p.n ?? b.int(3, 4), c = p.c ?? b.pick(SAND), H = 4.4 + n * 3.5, roof = b.pick([0x4d5256, 0x3f4a46]);
    b.box(0, 0, w, d, 0, 4.4, 0x8a8070, S.SHOP);
    b.box(0, 0, w, d, 4.4, n * 3.5, c, S.TENEMENT);
    b.box(0, 0, w + 0.9, d + 0.9, H, 0.45, 0xe6dcc4, S.PLAIN);
    b.box(0, 0, w, d, H + 0.45, 3, roof, S.TILE, { top: [0.93, 0.66] });
    b.box(0, 0, w * 0.93, d * 0.66, H + 3.45, 1.4, roof, S.TILE, { top: [0.9, 0.1] });
    for (let x = -w / 2 + 3; x < w / 2 - 2; x += 4.5) b.box(x, d / 2 - 1.4, 1.6, 1.6, H + 0.8, 1.9, 0xd8d0c0, S.HOUSE, { lod: 0, solid: false, cap: roof });
    chimneys(b, w, H + 3, 3);
    for (const x of [-w / 4, w / 4]) b.door(x, d / 2, 0x4a3527, 1.7);
    b.sign(p.word ?? b.pick(SHOPS), 0, 3.85, d / 2 + 0.16, 0.8, b.pick(NEONC));
  },
  pasaz(b, p) {
    const w = p.w ?? 34, d = p.d ?? 9, c = p.c ?? b.pick(SAND);
    b.box(0, -d / 2 + 2.5, w, 5, 0, 4.2, c, S.SHOP, { cap: 0x6a655c });
    for (let x = -w / 2 + 0.3; x <= w / 2; x += 4.2) b.box(x, d / 2 - 0.4, 0.5, 0.5, 0, 4.2, 0xe0d6c0, S.PLAIN);
    b.box(0, 0, w, d, 4.2, 3.4, c, S.TENEMENT, { cap: 0x55504a, solid: false });
    b.box(0, 0, w + 0.6, d + 0.6, 7.6, 0.4, 0xe6dcc4, S.PLAIN);
    b.sheet((u, v) => [-w / 2 + u * w, 8 + Math.sin(v * Math.PI) * 1.8, -d / 2 + 0.6 + v * (d - 1.2)], 1, 6, 0x6a8a90, S.CURTAIN);
    b.sign('CEPELIA', -w / 4, 5.2, d / 2 + 0.1, 0.8, b.pick(NEONC));
    b.sign('KAWIARNIA', w / 4, 5.2, d / 2 + 0.1, 0.8, b.pick(NEONC));
  },

  // ── socrealizm ──
  palacUrzedowy(b, p) {
    const w = p.w ?? 62, d = p.d ?? 18, n = p.n ?? b.int(6, 8), c = p.c ?? b.pick(SAND), H = 7 + n * 3.6;
    // arkady parteru
    b.box(0, -1.5, w, d - 3, 0, 7, 0x9a8f78, S.SHOP);
    for (let x = -w / 2 + 1; x <= w / 2; x += 5.2) b.box(x, d / 2 - 0.8, 1.3, 1.6, 0, 7, 0xd8ccae, S.PLAIN);
    b.box(0, 0, w, d, 7, n * 3.6, c, S.FINS, { cap: 0x6a645a });
    b.box(0, 0, w + 1.6, d + 1.6, 7, 0.7, 0xece2c8, S.PLAIN);
    b.box(0, 0, w + 2.4, d + 2.4, H, 1.2, 0xece2c8, S.PLAIN);
    b.box(0, 0, w * 0.34, d + 1.2, 7, n * 3.6 + 9, c, S.FINS, { cap: 0x6a645a });
    b.box(0, 0, w * 0.34 + 1.6, d + 2.8, H + 9, 1, 0xece2c8, S.PLAIN);
    b.box(0, 0, w * 0.18, d * 0.6, H + 10, 4, c, S.PLAIN, { top: [0.6, 1] });
    for (let x = -w / 2 + 2; x <= w / 2 - 1; x += 6) b.ngon(x, d / 2, 0.5, 6, H + 1.2, 2, 0xd8ccae, S.PLAIN, { lod: 0, solid: false });
    for (let x = -w * 0.14; x <= w * 0.14; x += 4) b.deco(x, d / 2 + 0.9, 0.9, 0.6, 10, 12, 0x9c2f26);
    b.door(0, d / 2 - 3, 0x3a2c22, 3);
    if (b.rnd() < 0.5) b.sign(b.pick(['ORBIS', 'PKO BP', 'CEPELIA', 'SÓL TO SKARB NARODU', 'TOTALIZATOR', 'POLAM']), -w * 0.31, H + 3.6, d / 2 - 1, 2, b.pick(NEONC), 0, false, 1);
    b.sign(p.word ?? 'DELIKATESY', -w / 3, 5.6, d / 2 + 0.1, 1.2, 0xff4a5c);
    b.sign(b.pick(['PKO', 'DOM KSIĄŻKI', 'MODA POLSKA']), w / 3, 5.6, d / 2 + 0.1, 1.2, 0xbfefff);
  },

  // ── budynki publiczne ──
  halaLupinowa(b, p) {
    const w = p.w ?? 60, d = p.d ?? 40, c = p.c ?? 0xd9d4c4;
    b.box(0, 0, w - 4, d - 6, 0, 6, 0xc9785e, S.SHOP, { cap: 0x6a655c });
    const bays = 4, bw = w / bays;
    for (let i = 0; i < bays; i++) {
      const x0 = -w / 2 + i * bw;
      b.sheet((u, v) => [x0 + u * bw, 6 + Math.sin(u * Math.PI) * 7 + Math.pow((v - 0.5) * 2, 2) * 3.5, -d / 2 + v * d], 10, 8, i % 2 ? c : 0xc2bcae, S.PLAIN);
      for (const z of [-d / 2 + 3, d / 2 - 3]) b.sheet((u, v) => [x0 + u * bw, 6 + v * (Math.sin(u * Math.PI) * 7), z], 10, 1, 0x6a8a90, S.CURTAIN);
      for (const z of [-d / 2, d / 2]) b.beam([x0, 0, z * 0.92], [x0, 9.5, z], 0.9, 0xb4ada0);
    }
    b.sign(p.word ?? 'HALA SPORTOWA', 0, 4.9, d / 2 - 2.9, 1.5, 0xffd23c);
    for (const x of [-10, 0, 10]) b.door(x, d / 2 - 3, 0x35587a, 3);
  },
  spodek(b, p) {
    const r = (p.w ?? 76) / 2;
    b.ngon(0, 0, r * 0.45, 14, 0, 8, 0x6d6a62, S.SHOP);
    b.lathe(0, 0, [[r * 0.45, 4], [r * 0.95, 14], [r, 16.5]], 28, 0xb4ada0, S.FINS);
    b.lathe(0, 0, [[r, 16.5], [r * 0.99, 19], [r * 0.8, 23], [r * 0.45, 26], [0.5, 27.5]], 28, 0x7a8a90, S.METAL);
    b.lathe(0, 0, [[r + 0.15, 16.6], [r + 0.3, 17.2], [r + 0.15, 17.8]], 28, 0xffd23c, S.NEON);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      b.beam([Math.cos(a) * r * 0.82, 0, Math.sin(a) * r * 0.82], [Math.cos(a) * r * 0.72, 10.4, Math.sin(a) * r * 0.72], 1.1, 0xc2bcae);
    }
    b.lathe(0, 0, [[5, 26.6], [4.4, 30], [0.2, 31]], 12, 0x9c3b2e, S.METAL);
    b.sign(p.word ?? 'SOLANKA', 0, 33, 0, 3.4, 0x5ad8ff, 0, false, 1);
    b.door(0, r * 0.44, 0x2c3238, 3);
  },
  domTowarowy(b, p) {
    const w = p.w ?? 58, d = p.d ?? 28, n = p.n ?? 4, c = p.c ?? b.pick([0xe6e2d5, 0xd9c9a4, 0xc7d0c4]);
    b.box(0, -0.5, w, d - 1, 0, 4.6, 0x55524c, S.SHOP);
    b.box(0, -1.2, w, d - 2.4, 4.6, n * 4, c, S.BLANK, { cap: 0x55524a });
    const acc = b.pick([0xd9863a, 0x3f7a8a, 0xb84a3a]);
    for (let f = 0; f < n; f++) {
      const y = 4.6 + f * 4;
      b.sheet((u, v) => [-w / 2 + u * w, y + 0.2 + v * 1.5, d / 2 - 0.6 + Math.sin(u * w * 0.4 + f * 0.9) * 0.9 + 0.3], Math.round(w * 0.7), 1, f % 2 ? c : acc, S.PLAIN);
      b.sheet((u, v) => [-w / 2 + u * w, y + 1.7 + v * 2.2, d / 2 - 1.1], 1, 1, 0x3f5468, S.CURTAIN);
    }
    b.box(0, 0, w + 0.6, d, 4.6 + n * 4, 0.9, c, S.PLAIN);
    b.sign(p.word ?? 'DELIKATESY', 0, 7.6 + n * 4, d / 2 - 1, 3, b.pick(NEONC), 0, false, 1);
    b.box(-w / 2 + 4, -2, 6, 6, 5.5 + n * 4, 4, 0x8a857c, S.BLANK);
    for (const x of [-w / 4, w / 4]) b.door(x, d / 2 - 1, 0x2c3238, 4);
  },
  kino(b, p) {
    const w = p.w ?? 30, d = p.d ?? 34, c = p.c ?? b.pick([0x8a3f4a, 0x3f5468, 0xc9bea4]);
    b.box(0, -3, w, d - 6, 0, 13, c, S.BLANK, { cap: 0x45423e });
    b.sheet((u, v) => [-w / 2 + u * w, 13 + Math.sin(u * Math.PI) * 3.5, -d / 2 + v * (d - 6)], 14, 1, 0x6a7478, S.METAL);
    b.box(0, d / 2 - 4, w, 8, 0, 4.6, 0x35424e, S.SHOP, { cap: 0x55524a });
    b.box(0, d / 2 - 0.5, w + 2, 3, 4.6, 0.6, 0xe6e2d5, S.PLAIN, { solid: false });
    b.box(0, d / 2 + 1.05, w + 2, 0.15, 4.7, 0.4, 0xff4a5c, S.NEON, { lod: 0, solid: false });
    b.box(0, d / 2 - 6, w - 6, 0.4, 4.6, 8, 0xd9a02a, S.MURAL, { solid: false });
    b.sign(p.word ?? 'KINO', 0, 14.6, d / 2 - 5.6, 3.4, 0xff4a5c, 0, false, 1);
    b.sign('GÓRNIK', -w / 2 + 1.6, 17, d / 2 - 5, 1.7, 0x5ad8ff, 0, true, 1);
    for (const x of [-6, -2, 2, 6]) b.door(x, d / 2, 0x6e1f1b, 1.8);
  },
  dworzec(b, p) {
    const w = p.w ?? 84, d = p.d ?? 30;
    b.box(0, -d / 2 + 6, w - 10, 12, 0, 8, 0xc9bea4, S.RIBBON, { cap: 0x55524a });
    b.box(0, 2, w - 16, d - 14, 0, 7, 0x4a6a72, S.SHOP, { cap: 0x55524a });
    // wiszący dach na pylonach
    b.sheet((u, v) => [-w / 2 + u * w, 16 - Math.sin(u * Math.PI) * 5.5 + (v - 0.5) * 1.6, -d / 2 + 6 + v * (d - 1)], 20, 2, 0xc9785e, S.METAL);
    for (const sx of [-1, 1]) for (const z of [-4, d / 2 + 2]) {
      b.box(sx * w / 2, z, 2.2, 2.2, 0, 24, 0xc2bcae, S.PLAIN, { top: [0.4, 0.4] });
      b.beam([sx * w / 2, 23.4, z], [sx * w / 5, 11.5, z], 0.2, 0x55595c);
    }
    b.box(w / 2 - 12, -d / 2 + 6, 5, 5, 0, 30, 0xd8d2c2, S.FINS);
    b.ngon(w / 2 - 12, -d / 2 + 9, 2.2, 12, 24, 4, 0xfff0c8, S.NEON, { solid: false }, 0, 0.1);
    b.sign('DWORZEC', 0, 8.6, d / 2 - 5, 2.4, 0x6dff8a, 0, false, 1);
    for (const x of [-18, -6, 6, 18]) b.door(x, d / 2 - 5, 0x35587a, 3.4);
  },
  kosciol(b, p) {
    const c = p.c ?? 0xe6e2d5, h = p.n ?? 30;
    b.ngon(0, 0, 17, 8, 0, 6, 0xc2bcae, S.BLANK, {}, Math.PI / 8);
    // żagle dachu jak kryształ soli
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2, a2 = a + Math.PI / 3, top = h * (0.55 + 0.45 * (i % 3) / 2);
      b.sheet((u, v) => {
        const aa = a + (a2 - a) * u, r = 17 * (1 - v);
        return [Math.cos(aa) * r, 6 + Math.pow(v, 1.6) * (top - 6) + Math.sin(u * Math.PI) * 3 * (1 - v), Math.sin(aa) * r];
      }, 4, 6, i % 2 ? c : 0xc9ddd8, S.PLAIN);
      b.beam([Math.cos(a) * 16.6, 6, Math.sin(a) * 16.6], [0, top + 1, 0], 0.35, 0x9a948a);
    }
    b.box(20, 0, 4, 4, 0, h + 12, 0xc2bcae, S.FINS, { top: [0.55, 0.55] });
    b.beam([20, h + 12, 0], [20, h + 19, 0], 0.3, 0x55524a);
    b.beam([18.4, h + 17, 0], [21.6, h + 17, 0], 0.3, 0x55524a);
    b.ngon(0, 15.9, 2.6, 10, 2.8, 2.8, 0x8a5ad0, S.CRYSTAL, { lod: 0, solid: false }, 0, 0.1);
    b.door(0, 15.7, 0x4a3527, 2.6);
  },
  szkola(b, p) {
    const c = p.c ?? b.pick([...OCHRE, ...GREEN]), w = p.w ?? 54;
    b.box(0, -6, w, 12, 0, 10.5, c, S.RIBBON, { cap: 0x55504a });
    for (const s of [-1, 1]) b.box(s * (w / 2 - 6), 6, 12, 12, 0, 7, c, S.RIBBON, { cap: 0x55504a });
    b.box(0, 2, 10, 4, 3.2, 0.35, 0xe6e2d5, S.PLAIN, { solid: false });
    b.box(-w / 2 + 6, 12.1, 9, 0.2, 1, 5, 0xd9863a, S.MURAL, { solid: false });
    b.beam([8, 0, 8], [8, 9, 8], 0.14, 0xc9c6bb, { lod: 0 });
    b.deco(9, 8, 2, 0.06, 7.8, 0.65, 0xf1efe4);
    b.deco(9, 8, 2, 0.06, 7.15, 0.65, 0xb03a30);
    b.roofJunk(0, -6, w, 12, 10.5);
    b.door(0, 0, 0x35587a, 3);
  },

  // ── przemysł ──
  wiezaCisnien(b, p) {
    const c = p.c ?? b.pick([0x9a5a42, 0xb4ada0]), h = p.n ?? b.int(26, 38);
    b.lathe(0, 0, [[5.6, 0], [3.8, 8], [3.4, h - 8]], 12, c, S.HOUSE);
    b.lathe(0, 0, [[3.4, h - 8], [9, h - 2], [9.4, h + 5], [7, h + 7]], 14, b.pick([0xc2bcae, 0x8a4a38, 0x6a8a90]), S.RIBBON);
    b.lathe(0, 0, [[9.8, h + 6.8], [0.3, h + 11]], 14, 0x4d5a5e, S.METAL);
    b.door(0, 5.4, 0x3f4a3a, 1.3);
  },
  komin(b, p) {
    const h = p.n ?? b.int(60, 90), r = (p.w ?? 9) / 2;
    b.box(0, 0, r * 2.6, r * 2.6, 0, 6, 0x8a4a36, S.INDUSTRIAL, { cap: 0x55524a });
    const bands = 6;
    for (let i = 0; i < bands; i++) {
      const y0 = 6 + (i * (h - 6)) / bands, y1 = 6 + ((i + 1) * (h - 6)) / bands;
      const rr = (y: number): number => r * (1 - 0.45 * (y / h));
      b.lathe(0, 0, [[rr(y0), y0], [rr(y1), y1]], 12, i >= bands - 3 && i % 2 ? 0xe6e2d5 : i >= bands - 3 ? 0xb03a30 : 0x9a5a44, S.PLAIN);
    }
    b.lathe(0, 0, [[r * 0.62, h - 1.4], [r * 0.64, h]], 12, 0x1b1a18, S.PLAIN);
    b.lathe(0, 0, [[r * 0.66, h - 0.6], [r * 0.2, h + 0.2]], 10, 0xff3020, S.NEON);
    for (let y = 8; y < h - 4; y += 1.2) b.deco(0, r * (1 - 0.45 * (y / h)) + 0.1, 0.7, 0.06, y, 0.08, 0x33363a);
    b.door(0, r * 1.3, 0x3f4f55, 1.4);
  },
  chlodnia(b, p) {
    const r = (p.w ?? 52) / 2, h = p.n ?? 80;
    const prof: V2[] = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      prof.push([r * (0.62 + 0.38 * Math.pow(Math.abs(t - 0.72) / 0.72, 1.7)), 7 + t * (h - 7)]);
    }
    b.lathe(0, 0, prof, 24, 0xc2bcae, S.PLAIN);
    b.lathe(0, 0, [[r * 0.66, h - 8], [r * 0.69, h - 5]], 24, 0xb03a30, S.PLAIN);
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      b.beam([x, 0, z], [Math.cos(a + 0.13) * r * 0.98, 7.4, Math.sin(a + 0.13) * r * 0.98], 0.7, 0x969187);
      b.beam([x, 0, z], [Math.cos(a - 0.13) * r * 0.98, 7.4, Math.sin(a - 0.13) * r * 0.98], 0.7, 0x969187);
    }
    b.ngon(0, 0, r * 1.04, 16, 0, 1.6, 0x8f897c, S.PLAIN);
  },
  silosy(b, p) {
    const n = p.n ?? b.int(3, 5), c = p.c ?? b.pick([0xc9ccc6, 0xb4ada0, 0xd9d4c4]), h = 20 + b.rnd() * 12;
    for (let i = 0; i < n; i++) {
      const x = (i - (n - 1) / 2) * 9.4;
      b.ngon(x, 0, 4.6, 14, 0, h, c, S.PLAIN, { cap: 0x8a8f8c });
      b.lathe(x, 0, [[4.8, h], [0.6, h + 3]], 14, 0x8a8f8c, S.METAL);
      for (const y of [h * 0.3, h * 0.65]) b.lathe(x, 0, [[4.7, y], [4.75, y + 0.5]], 14, 0x7c4a33, S.PLAIN, { lod: 0 });
    }
    // galeria taśmowa leży na wierzchołkach dachów i wchodzi w wieżę
    b.beam([-(n - 1) * 4.7 - 1.4, h + 3.5, 1.2], [(n - 1) * 4.7 + 6, h + 3.5, 1.2], 1.6, 0x6d6f6a);
    for (let i = 0; i < n; i++) b.box((i - (n - 1) / 2) * 9.4, 0.6, 1.4, 1.8, h + 1.6, 1.4, 0x5d5f5a, S.PLAIN, { solid: false, lod: 0 });
    b.box((n - 1) * 4.7 + 7, 0, 4, 4, 0, h + 9, 0x8a4a36, S.INDUSTRIAL);
    b.sign('SÓL', 0, h * 0.62, 4.9, 3.2, 0xbfefff, 0, false, 1);
  },
  warzelnia(b, p) {
    const w = p.w ?? 56, d = p.d ?? 24, c = p.c ?? b.pick(BRICK);
    b.box(0, 0, w, d, 0, 11, c, S.INDUSTRIAL);
    pitched(b, 0, 0, w, d, 11, 5, 0x4d5256, c);
    // latarnie parowe na kalenicy
    for (let x = -w / 2 + 8; x < w / 2 - 6; x += 12) {
      b.box(x, 0, 6, 5, 14.5, 4, 0x8a7a5a, S.GARAGE, { solid: false });
      pitched(b, x, 0, 6, 5, 18.5, 1.6, 0x4d5256, 0x8a7a5a);
    }
    for (let x = -w / 2 + 3; x <= w / 2; x += 8) b.box(x, d / 2 + 0.4, 1.2, 0.8, 0, 10, 0xc9bea4, S.PLAIN, { top: [1, 0.4, 0, -0.2] });
    b.box(w / 2 + 3, -4, 5, 5, 0, 34, c, S.INDUSTRIAL, { top: [0.7, 0.7] });
    b.ngon(-w / 2 - 4, 4, 3.5, 10, 0, 8, 0x6a8a90, S.PLAIN);
    b.beam([-w / 2 - 4, 8, 4], [-w / 2 + 1, 11, 4], 0.9, 0x7c4a33);
    b.sign(p.word ?? 'SOLANKA', 0, 9.4, d / 2 + 0.95, 1.5, 0xbfefff);
    b.door(-w / 4 + 3, d / 2, 0x3f4f55, 4);
  },
  halaSzedowa(b, p) {
    const w = p.w ?? 52, d = p.d ?? 34, c = p.c ?? b.pick([0xb6aa98, 0x9a8a70, 0x8fa0a0]);
    b.box(0, 0, w, d, 0, 8, c, S.INDUSTRIAL, { cap: 0x55524a });
    const k = 4, sw = w / k;
    for (let i = 0; i < k; i++) {
      const x0 = -w / 2 + i * sw;
      b.sheet((u, v) => [x0 + u * sw, 8 + u * 4, -d / 2 + v * d], 1, 1, 0x6d6f6a, S.METAL);
      b.sheet((u, v) => [x0 + sw - 0.05, 8 + v * 4, -d / 2 + u * d], 1, 1, 0x6a8a90, S.CURTAIN);
      for (const z of [-d / 2 + 0.02, d / 2 - 0.02]) b.sheet((u, v) => [x0 + u * sw, 8 + v * u * 4, z], 1, 1, c, S.PLAIN);
    }
    b.door(0, d / 2, 0x3f4f55, 6);
    b.door(w / 3, d / 2, 0x3f4f55, 4);
  },
  magazynSuwnica(b, p) {
    const w = p.w ?? 40, c = p.c ?? b.pick(BRICK);
    b.box(-6, 0, w - 14, 16, 0, 12, c, S.INDUSTRIAL, { cap: 0x45423e });
    b.roofJunk(-6, 0, w - 14, 16, 12);
    for (const x of [w / 2 - 10, w / 2]) for (const z of [-7, 7]) b.box(x, z, 0.8, 0.8, 0, 11, 0x3f5a4d, S.PLAIN);
    for (const z of [-7, 7]) b.beam([w / 2 - 14, 11, z], [w / 2 + 1, 11, z], 0.7, 0xd9a02a);
    b.beam([w / 2 - 5, 11.6, -7.5], [w / 2 - 5, 11.6, 7.5], 1.1, 0xd9a02a);
    b.beam([w / 2 - 5, 11, 2], [w / 2 - 5, 6, 2], 0.08, 0x33363a);
    for (let i = 0; i < 5; i++) b.box(w / 2 - 8 + (i % 3) * 3, -3 + Math.floor(i / 3) * 3, 2.4, 2.4, 0, 1.6 + b.rnd(), b.pick([0x8a6a44, 0xd9d4c4]), S.PLAIN);
    b.door(-10, 8, 0x3f4f55, 4);
  },
  rurociag(b, p) {
    const w = p.w ?? 60;
    for (let x = -w / 2; x <= w / 2; x += 10) b.box(x, 0, 0.5, 2.6, 0, 5.2, 0x6d6f6a, S.PLAIN);
    for (const [z, y, c] of [[-0.9, 5.3, 0xc9ccc6], [0, 5.6, 0x7c4a33], [0.9, 5.3, 0x3f7a58]] as const) {
      b.beam([-w / 2 - 1, y, z], [w / 2 + 1, y, z], 0.55, c);
    }
  },

  // ── handel, garaże ──
  pawilon(b, p) {
    const w = p.w ?? 22, d = p.d ?? 11, c = p.c ?? b.pick([0xe4dfd2, 0xc7d0c4, 0xd9c9a4]), acc = b.pick([0x9c3b2e, 0x35587a, 0x3f7a58, 0xd9863a]);
    b.box(0, 0, w, d, 0, 4.2, c, S.SHOP, { cap: 0x55524a });
    const roof = b.int(0, 2);
    if (roof === 0) b.box(0, 0.8, w + 2, d + 2.4, 4.2, 0.45, acc, S.PLAIN, { solid: false });
    else if (roof === 1) {
      // attyka z przodu i po bokach
      b.box(0, d / 2 - 0.2, w + 0.4, 0.5, 4.2, 1.1, acc, S.PLAIN, { solid: false });
      for (const x of [-w / 2, w / 2]) b.box(x, 0, 0.4, d, 4.2, 0.7, acc, S.PLAIN, { solid: false });
    } else b.box(0, -d * 0.1, w * 0.62, d * 0.7, 4.2, 1.5, acc, S.PLAIN, { cap: 0x55524a, solid: false });
    b.sign(p.word ?? b.pick(SHOPS), 0, 5.4 + (roof ? 0.8 : 0), d / 2 + 0.8, 1.2, b.pick(NEONC));
    if (b.rnd() < 0.7) b.deco(0, d / 2 + (roof === 0 ? 2.05 : 0.15), w, 0.08, roof === 0 ? 4.35 : 3.7, 0.14, b.pick(NEONC), S.NEON);
    b.door(w * 0.3, d / 2, 0x2c3238, 2);
  },
  rotunda(b, p) {
    const r = (p.w ?? 26) / 2, c = p.c ?? 0xd9d4c4;
    b.ngon(0, 0, r - 1, 16, 0, 5, c, S.SHOP);
    b.lathe(0, 0, [[r - 1, 5], [r + 1.4, 6.6], [r + 1.4, 7.2], [r * 0.45, 8.2], [r * 0.3, 10], [0.2, 10.6]], 20, b.pick([0x9c3b2e, 0x3f7a8a, 0xd9863a]), S.METAL);
    b.sign(p.word ?? b.pick(['SAM', 'BAR MLECZNY', 'KAWIARNIA']), 0, 6, r + 1.5, 1.3, b.pick(NEONC));
    b.door(0, r - 1.1, 0x2c3238, 2);
  },
  muszla(b) {
    // scena z tyłu działki, widownia przed nią
    b.box(0, -6, 24, 10, 0, 1.2, 0x8f897c, S.PLAIN);
    b.sheet((u, v) => {
      const a = u * Math.PI, r = 13 - v * 5;
      return [-Math.cos(a) * r, Math.sin(a) * r * 0.8 + 1.2, -2 - v * 10];
    }, 14, 5, 0xe6e2d5, S.PLAIN);
    b.box(0, -11.6, 16, 0.8, 0, 9, 0x6a8a90, S.BLANK);
    for (let k = 0; k < 4; k++) for (let x = -12; x <= 12; x += 6) b.deco(x, 3 + k * 3, 4.6, 0.5, 0.3, 0.14, 0x7a5532);
  },
  parkingowiec(b, p) {
    const w = p.w ?? 44, d = p.d ?? 28, n = p.n ?? b.int(4, 6);
    // budynek z rampą jest wyśrodkowany na działce
    for (let f = 0; f <= n; f++) {
      b.box(-6.3, 0, w, d, f * 3, 0.45, 0xb4ada0, S.PLAIN);
      for (const s of [-1, 1]) b.deco(-6.3, (s * d) / 2, w, 0.2, f * 3 + 0.45, 0.9, 0xc9785e);
      if (f < n) b.box(-6.3, 0, w - 1.2, d - 1.2, f * 3 + 0.45, 2.55, 0x8a857c, S.DECK);
    }
    // rampa ślimakowa
    const rx = w / 2 - 0.3;
    b.ngon(rx, 0, 2, 10, 0, n * 3 + 3, 0xa39d92, S.PLAIN);
    b.sheet((u, v) => {
      const a = u * n * Math.PI * 2, r = 2 + v * 4.4;
      return [rx + Math.cos(a) * r, u * n * 3 + 0.2, Math.sin(a) * r];
    }, n * 20, 1, 0x969187, S.PLAIN);
    b.sheet((u, v) => {
      const a = u * n * Math.PI * 2;
      return [rx + Math.cos(a) * 6.4, u * n * 3 + 0.2 + v * 0.9, Math.sin(a) * 6.4];
    }, n * 20, 1, 0xc9785e, S.PLAIN);
    b.ngon(rx, 0, 6.6, 12, 0, 0.4, 0x6d685e, S.PLAIN);
    b.sign('MOTOZBYT', -6.3, n * 3 + 2.6, d / 2, 2, 0x5ad8ff, 0, false, 1);
  },
  garaze(b, p) {
    const n = p.n ?? b.int(5, 9), w = n * 3.2, c = p.c ?? b.pick([0x9a948a, 0x8a7a68, 0xa89c84]);
    b.box(0, 0, w, 5.6, 0, 2.6, c, S.GARAGE, { cap: 0x3c3a36 });
    for (let i = 0; i < n; i++) b.deco(-w / 2 + 1.6 + i * 3.2, 2.85, 2.5, 0.1, 0, 2.2, b.pick([0x3f5a4d, 0x35587a, 0x8a4a38, 0x6d6f6a]));
    b.deco(0, 0, w + 0.3, 5.9, 2.6, 0.18, 0x55524a);
  },

  // ── przedmieścia ──
  willaKostka(b, p) {
    const w = p.w ?? 10, c = p.c ?? b.pick([0xd9d4c4, 0xcfc4a8, 0xd2a98e, 0xb9c4a8, 0xd8bd7a]), acc = b.pick([0x8a4a38, 0x35587a, 0x6b4a3a]);
    b.box(0, 0, w, w, 0, 1.2, 0x77716a, S.PLAIN);
    b.box(0, 0, w, w, 1.2, 6.2, c, S.HOUSE, { cap: 0x45423e });
    b.box(0, 0, w + 0.5, w + 0.5, 7.4, 0.35, acc, S.PLAIN, { cap: 0x45423e });
    b.deco(-w / 4, w / 2 + 0.7, w / 2.2, 1.4, 4, 0.18, 0xb8b2a4);
    b.deco(-w / 4, w / 2 + 1.35, w / 2.2, 0.1, 4.18, 0.9, acc);
    for (let i = 0; i < 4; i++) b.deco(w / 4, w / 2 + 1.6 - i * 0.4, 1.8, 0.4, 0, 0.3 + i * 0.3, 0x8f897c);
    b.door(w / 4, w / 2, 0x4a3527, 1.2);
    b.box(w * 0.2, -w * 0.2, 0.8, 0.8, 7.7, 1.4, 0x8a5240, S.PLAIN, { lod: 0 });
    b.beam([-2, 7.7, 0], [-2, 11, 0], 0.06, 0x55595c, { lod: 0 });
    b.beam([-2.8, 10.6, 0], [-1.2, 10.6, 0], 0.05, 0x55595c, { lod: 0 });
  },
  domSpadzisty(b, p) {
    const w = p.w ?? 11, d = p.d ?? 8, c = p.c ?? b.pick([0xe6e2d5, 0xd8c49a, 0xc9a884, 0xa9bac2]), tile = b.pick(TILES);
    b.box(0, 0, w, d, 0, 3.2, c, S.HOUSE);
    pitched(b, 0, 0, w, d, 3.2, 3.4 + b.rnd(), tile, c, b.rnd() < 0.6);
    b.box(-w / 2 - 2, -1, 4, 5, 0, 2.6, 0x9a8a70, S.GARAGE, { cap: 0x45423e });
    b.box(w * 0.25, -1, 0.7, 0.7, 4, 3, 0x7a4a38, S.PLAIN, { lod: 0 });
    b.door(w * 0.2, d / 2, 0x3f4a3a, 1.2);
  },
  szeregowka(b, p) {
    const n = p.n ?? b.int(4, 6), u = 6.4, w = n * u;
    const cols = [b.pick(OCHRE), b.pick(COOL), b.pick(SAND), b.pick(GREEN)];
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + u / 2 + i * u, z = i % 2 ? 0.9 : -0.9;
      b.box(x, z, u, 9, 0, 6, cols[i % 4], S.HOUSE);
      pitched(b, x, z, u - 0.5, 9, 6, 2.6, 0x5a3a34, cols[i % 4]);
      b.door(x - 1.4, z + 4.5, 0x4a3527, 1.1);
      b.deco(x + 1.4, z + 5.2, 2.6, 1.4, 2.8, 0.16, 0xb8b2a4);
    }
  },
  kiosk(b) {
    b.box(0, 0, 3.2, 2.4, 0, 2.5, 0x3f7a58, S.PLAIN);
    b.box(0, 0.2, 3.9, 3.1, 2.5, 0.3, 0xe6e2d5, S.PLAIN, { solid: false });
    b.deco(0, 1.22, 2.3, 0.05, 1.05, 0.85, 0xc79a5a, S.NEON);
    b.sign('RUCH', 0, 2.25, 1.27, 0.38, 0xf1efe4);
  },

  // ── drobna zabudowa osiedlowa ──
  trafostacja(b) {
    b.box(0, 0, 5, 4, 0, 3, 0x9a8a70, S.BLANK);
    pitched(b, 0, 0, 5, 4, 3, 1.2, 0x5a3a34, 0x9a8a70);
    b.door(0, 2, 0x6d6f6a, 1.4);
    b.deco(1.6, 2.06, 0.6, 0.04, 1.6, 0.5, 0xd9b32a);
    // żaluzje wentylacyjne i tablice ostrzegawcze na ślepych ścianach
    for (const e of [-1, 1]) {
      b.deco(e * 2.53, -0.7, 0.07, 1.5, 1.75, 0.8, 0x4c5054);
      for (let i = 0; i < 4; i++) b.deco(e * 2.57, -0.7, 0.08, 1.4, 1.83 + i * 0.18, 0.05, 0x8a8f92);
      b.deco(e * 2.53, 0.9, 0.05, 0.5, 1.6, 0.42, 0xd9b32a);
    }
    b.deco(0, -2.03, 2.2, 0.07, 1.75, 0.8, 0x4c5054);
    for (let i = 0; i < 4; i++) b.deco(0, -2.07, 2.1, 0.08, 1.83 + i * 0.18, 0.05, 0x8a8f92);
  },
  przedszkole(b, p) {
    const c = p.c ?? b.pick([0xe0b060, 0x8ab4c4, 0xd98a6a, 0xa8c080]);
    b.box(0, 0, 28, 10, 0, 4, c, S.HOUSE, { cap: 0x55504a });
    b.box(-8, 0, 10, 11, 4, 3, 0xe6e2d5, S.RIBBON, { cap: 0x55504a });
    for (let i = 0; i < 9; i++) b.deco(-12 + i * 3, 5.1, 1.4, 0.06, 0.3 + (i % 2) * 2.6, 0.7, b.pick([0xb84a3a, 0x35587a, 0xd9a02a, 0x3f7a58]));
    for (let x = -15; x <= 15; x += 1.5) b.deco(x, 9, 0.1, 0.1, 0, 1.1, b.pick([0xb84a3a, 0x35587a, 0xd9a02a]));
    b.box(0, 9, 30, 0.12, 0.8, 0.12, 0x55595c, S.PLAIN, { lod: 0, solid: true });
    b.door(5, 5, 0x35587a, 2);
  },
  boisko(b) {
    b.box(0, 0, 28, 17, 0.02, 0.06, 0x7a5a4a, S.PLAIN, { lod: 0, solid: false, cap: 0x8a5a48 });
    for (const [x, z, w, d] of [[0, 0, 0.15, 16], [0, 8, 27, 0.15], [0, -8, 27, 0.15], [13.5, 0, 0.15, 16], [-13.5, 0, 0.15, 16]]) b.deco(x, z, w, d, 0.08, 0.02, 0xe6e2d5);
    for (const s of [-1, 1]) {
      for (const z of [-2.5, 2.5]) b.beam([s * 13, 0, z], [s * 13, 2.2, z], 0.14, 0xe6e2d5);
      b.beam([s * 13, 2.2, -2.5], [s * 13, 2.2, 2.5], 0.14, 0xe6e2d5);
      for (let z = -8; z <= 8; z += 4) b.beam([s * 14.2, 0, z], [s * 14.2, 3.4, z], 0.14, 0x3f5a4d);
      b.beam([s * 14.2, 3.4, -8], [s * 14.2, 3.4, 8], 0.08, 0x3f5a4d, { lod: 0 });
    }
  },
  mur(b, p) {
    const w = p.w ?? 24, c = p.c ?? b.pick([0x8a4a36, 0x9a948a, 0x7a6a58]);
    b.box(0, 0, w, 0.3, 0, 2.4, c, S.INDUSTRIAL);
    for (let x = -w / 2; x <= w / 2; x += 6) b.deco(x, 0, 0.5, 0.55, 0, 2.7, 0xb4ada0);
    b.deco(0, 0, w, 0.45, 2.4, 0.18, 0x55524a);
    if (b.rnd() < 0.3) b.sign(b.pick(['SÓL', 'SOLANKA', 'CHEMIA']), 0, 1.5, 0.32, 0.9, 0xf1efe4);
  },

  // ── łączniki ──
  kladka(b, p) {
    const w = p.w ?? 20, y = p.n ?? 7;
    b.box(0, 0, w, 3, y, 3, p.c ?? 0x6a8a90, S.CURTAIN, { cap: 0x55524a, solid: false });
    b.box(0, 0, w, 3.4, y - 0.35, 0.35, 0xc2bcae, S.PLAIN, { solid: false });
  },
  estakada(b, p) {
    b.box(0, 0, 250, 9, 8, 1.1, 0xa39d92, S.PLAIN, { cap: 0x45433f, solid: false });
    for (const z of [-4.4, 4.4]) b.box(0, z, 250, 0.2, 9.1, 1, 0xc2bcae, S.PLAIN, { solid: false });
    for (const z of [-1.2, -0.2, 1, 2]) b.beam([-125, 9.2, z], [125, 9.2, z], 0.1, 0x55595c, { lod: 0 });
    for (let x = -100; x <= 100; x += 40) {
      if (p.skip?.includes(x)) continue;
      b.box(x, 0, 1.8, 3.2, 0, 6.8, 0xb4ada0, S.PLAIN);
      b.box(x, 0, 2.4, 8.4, 6.8, 1.2, 0xb4ada0, S.PLAIN, { solid: false });
      b.beam([x + 6, 9.1, -4.2], [x + 6, 14.5, -4.2], 0.18, 0x3c4042);
      b.beam([x + 6, 14.3, -4.2], [x + 6, 14.3, 2], 0.08, 0x33363a, { lod: 0 });
    }
    if (p.n) {
      for (const x of [-30, -13.5, 3]) {
        b.box(x, 0.5, 15.6, 2.4, 9.6, 1.3, 0xb03a30, S.PLAIN, { solid: false });
        b.box(x, 0.5, 15.6, 2.4, 10.9, 1.2, 0xe6e2d5, S.CURTAIN, { solid: false });
        b.box(x, 0.5, 15.8, 2.5, 12.1, 0.3, 0xd8d2c2, S.PLAIN, { solid: false });
      }
    }
  },
  // ── przedmieścia, działki, park ──
  domOgrod(b: B, p: P) {
    (TYPES.domSpadzisty as TypeFn)(b, p);
    garden(b, p.w ?? 11, p.d ?? 8);
  },
  willaOgrod(b: B, p: P) {
    (TYPES.willaKostka as TypeFn)(b, p);
    garden(b, p.w ?? 10, p.w ?? 10);
  },
  altanka(b, p) {
    const c = p.c ?? b.pick([0x7a9a6a, 0xb0865a, 0x6a8a9a, 0xc9b060, 0x9a5a42]);
    b.box(0, -1, 3.6, 3, 0, 2.3, c, S.PLAIN);
    pitched(b, 0, -1, 3.6, 3, 2.3, 1.1, b.pick(TILES), c);
    b.deco(0, 0.55, 0.9, 0.08, 0, 1.9, 0x4a3527);
    b.deco(1.2, 0.55, 0.8, 0.08, 0.9, 0.8, 0xbfd4dc);
    for (let i = 0; i < 3; i++) {
      const x = -3 + i * 2.6 + b.rnd(), z = 2.6 + b.rnd() * 1.4;
      b.deco(x, z, 1.7, 1.1, 0, 0.25, 0x5a4634);
      b.deco(x, z, 1.4, 0.8, 0.25, 0.25 + b.rnd() * 0.4, b.pick([0x4f7a3a, 0x6a8a3a, 0x8a9a4a]));
    }
    fence(b, -4.2, 4.6, 4.2, 4.6, 0x8a7a5a);
  },
  remiza(b) {
    b.box(0, 0, 18, 11, 0, 5.2, 0xc9785e, S.HOUSE);
    pitched(b, 0, 0, 18, 11, 5.2, 3, 0x6f3a32, 0xc9785e);
    for (const x of [-4.6, 1]) {
      b.deco(x, 5.56, 4.6, 0.12, 0, 3.8, 0xb03a30);
      for (let y = 0.9; y < 3.8; y += 0.9) b.deco(x, 5.64, 4.6, 0.05, y, 0.08, 0xe6e2d5);
    }
    b.box(10.8, -2, 4, 4, 0, 13, 0xc9785e, S.FINS);
    b.box(10.8, -2, 4.8, 4.8, 13, 0.4, 0xe6e2d5, S.PLAIN, { solid: false });
    b.box(10.8, -2, 4, 4, 13.4, 2.6, 0x6f3a32, S.TILE, { solid: false, top: [0.05, 0.05], cap: 0x6f3a32 });
    b.sign('OSP', -1.8, 4.55, 5.6, 0.9, 0xf1efe4);
    b.door(6.6, 5.5, 0x4a3527, 1.2);
  },
  warsztat(b, p) {
    const c = p.c ?? b.pick([0x9a8a70, 0x8fa8b8, 0xaebc94]);
    b.box(-2, -2, 12, 8, 0, 3.6, c, S.INDUSTRIAL, { cap: 0x45433f });
    b.box(-2, -2, 12.6, 8.6, 3.6, 0.2, 0x55524a, S.METAL, { solid: false });
    b.deco(-4, 2.06, 3.6, 0.12, 0, 2.8, 0x35587a);
    b.door(1.6, 2, 0x4a3527, 1.1);
    b.sign(p.word ?? b.pick(['WULKANIZACJA', 'BLACHARSTWO', 'STOLARNIA', 'ŚLUSARZ', 'RTV NAPRAWA']), -2, 3.05, 2.12, 0.55, b.pick(NEONC));
    for (let i = 0; i < 3; i++) b.lathe(6 + i * 0.3, -3 + i * 1.7, [[0.45, 0], [0.45, 0.28], [0.2, 0.28], [0.2, 0.3]], 9, 0x26262a, S.PLAIN, { lod: 0, solid: false });
    b.box(6.5, 2.4, 1.1, 1.1, 0, 1.2, 0x8a4a38, S.METAL, { lod: 0 });
    fence(b, -8.5, 4.6, -6, 4.6, 0x6d6f6a);
    fence(b, 2.8, 4.6, 8, 4.6, 0x6d6f6a);
  },
  altana(b) {
    const n = 8, r = 4.2;
    b.ngon(0, 0, r + 0.3, n, 0, 0.3, 0xb8b2a4, S.PLAIN, { solid: false });
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      b.beam([Math.cos(a) * r, 0.3, Math.sin(a) * r], [Math.cos(a) * r, 3.4, Math.sin(a) * r], 0.2, 0xe6e2d5);
    }
    b.lathe(0, 0, [[r + 0.8, 3.4], [r + 0.8, 3.6], [r * 0.55, 4.7], [0.5, 5.3], [0.15, 6.4]], 8, 0x6f8f84, S.METAL, { solid: false });
  },
} satisfies Record<string, TypeFn>;

export type TypeName = keyof typeof TYPES;
