/**
 * SeasideTown.ts — zabudowa miasteczka „Słone Piaski” wokół dawnego kurortu: ulice, hotele,
 * pensjonaty, kamienice ze sklepami, domki, dom zdrojowy, muszla koncertowa, rynek z kościołem,
 * wesołe miasteczko z diabelskim młynem i port rybacki.
 *
 * Plan (działki, ulice, place) leży w SeasidePlan.ts. Każdy kwartał to jedna scalona siatka na wspólnym
 * materiale, więc całe miasteczko to kilkadziesiąt wywołań rysowania, a z dala od brzegu znika.
 */
import * as THREE from 'three';
import { rushNow, sliceEnd } from './arrival';
import { GROUND, type CollisionWorld } from './Collision';
import { FIAT, bodyPaint, carDistance, carModel, type CarShape } from './parkedCars';
import { bench, box, cyl, hull, lampPost, merged, paint, quad, rod, roof, tris, umbrella } from './ResortBuilder';
import { RESORT_Y, SEA_Y } from './SeaBuilder';
import { BANDSHELL, FUNFAIR, MARKET, PORT, SIDEWALK, SPA, TOWN_STREETS, townLots, type TownLot } from './SeasidePlan';
import { paneMaterial } from './shopDisplay';
import { patchLanes, paved, SURF } from './paving';
import { applyAtmosphere } from './Shaders';
import { V, treeKit, underwood, type TreeItem } from './landTrees';

export interface SeasideTown {
  group: THREE.Group;
  update(t: number, night: number, playerX: number, playerZ: number): void;
}

type Geo = THREE.BufferGeometry;
const Y = RESORT_Y;
const WHITE = 0xf0ead8;
const WALLS = [0xe9dcc0, 0xd9b98a, 0xc9d0c2, 0xe3c9b4, 0xb9c8cf, 0xe8d79c, 0xd6a68c, 0xdedad0, 0xa9bda6];
const TILES = [0x9a4030, 0x8a3f30, 0x7a4636, 0x54606a, 0xa85638, 0x5f6b52];
const TRIM = [0x2f6b8c, 0xc0463a, 0x3f7a58, 0xd9a83b, 0x6a4a7a];

/** Zbiera geometrię kwartału: ściany, okna, światła i szyldy. */
class Block {
  solid: Geo[] = [];
  /** nawierzchnie: przyjmują cień, ale go nie rzucają */
  flat: Geo[] = [];
  /** ramy, parapety, balustrady: rysowane tylko z bliska */
  detail: Geo[] = [];
  glass: Geo[] = [];
  lights: Geo[] = [];
  signs: Geo[] = [];
}

/** Narożniki szyby (dwa trójkąty) w połówkach szerokości i wysokości. */
const PANE = [-1, 1, -1, -1, 1, 1, -1, -1, 1, -1, 1, 1];

let cube: { pos: ArrayLike<number>; nor: ArrayLike<number> } | null = null;
const tone = new THREE.Color();

/**
 * Prostopadłościany jednego koloru w jednej siatce: po sześć liczb (w, h, d, x, y dołu, z) na sztukę,
 * całość obrócona o `ry` i przesunięta. Okna i ściany to tysiące sztuk, więc bez obiektów pośrednich.
 */
function boxes(list: number[], hex: number, ry = 0, ox = 0, oy = 0, oz = 0): Geo {
  if (!cube) {
    const g = new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
    cube = { pos: g.getAttribute('position').array, nor: g.getAttribute('normal').array };
  }
  const c = Math.cos(ry), s = Math.sin(ry), n = list.length / 6;
  const pos = new Float32Array(n * 108), nor = new Float32Array(n * 108), rgb = new Float32Array(n * 108);
  tone.set(hex);
  let o = 0;
  for (let b = 0; b < list.length; b += 6) {
    const w = list[b], h = list[b + 1], d = list[b + 2], x = list[b + 3], y = list[b + 4] + h / 2, z = list[b + 5];
    for (let i = 0; i < 108; i += 3, o += 3) {
      const px = cube.pos[i] * w + x, pz = cube.pos[i + 2] * d + z, nx = cube.nor[i], nz = cube.nor[i + 2];
      pos[o] = px * c + pz * s + ox;
      pos[o + 1] = cube.pos[i + 1] * h + y + oy;
      pos[o + 2] = -px * s + pz * c + oz;
      nor[o] = nx * c + nz * s;
      nor[o + 1] = cube.nor[i + 1];
      nor[o + 2] = -nx * s + nz * c;
      rgb[o] = tone.r;
      rgb[o + 1] = tone.g;
      rgb[o + 2] = tone.b;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
  return g;
}

/** Budynek liczony w układzie działki: front ku +z, środek w (0, 0), grunt na 0. */
class Local {
  readonly parts: Geo[] = [];
  readonly detail: Geo[] = [];
  readonly glass: Geo[] = [];
  readonly lights: Geo[] = [];
  readonly signs: Geo[] = [];
  /** x, z, skala, los */
  readonly shrubs: number[][] = [];
  private trade: number | null = null;
  constructor(private seed: number) {}
  rnd(): number {
    this.seed = (Math.imul(this.seed ^ 0x9e3779b9, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }
  pick<T>(list: readonly T[]): T {
    return list[Math.floor(this.rnd() * list.length) % list.length];
  }
  add(...g: Geo[]): void {
    this.parts.push(...g);
  }
  box(w: number, h: number, d: number, x: number, y: number, z: number, hex: number): void {
    this.parts.push(boxes([w, h, d, x, y, z], hex));
  }
  /** okno z ramą i parapetem na ścianie o normalnej `side` (0 przód, 1 tył, 2 lewa, 3 prawa) */
  window(w: number, h: number, u: number, y: number, side: number, at: number, frame = WHITE): void {
    // ciemna rama to witryna; sąsiednie szyby jednego sklepu mają ten sam los, więc ten sam towar
    const shop = frame !== WHITE && h > 2 && w > 2, luck = this.rnd();
    this.trade ??= Math.floor(luck * 256) / 256;
    const ry = [0, Math.PI, -Math.PI / 2, Math.PI / 2][side];
    const x = side === 0 ? u : side === 1 ? -u : side === 2 ? -at : at;
    const z = side === 0 ? at : side === 1 ? -at : u;
    this.detail.push(boxes([
      w + 0.22, 0.11, 0.1, 0, h / 2, 0,
      w + 0.34, 0.09, 0.24, 0, -h / 2 - 0.09, 0.06,
      0.11, h, 0.1, -w / 2 - 0.05, -h / 2, 0,
      0.11, h, 0.1, w / 2 + 0.05, -h / 2, 0,
      0.06, h, 0.07, 0, -h / 2, 0.02,
    ], frame, ry, x, y, z));
    // szyba: dwa trójkąty 3 cm przed ścianą
    const c = Math.cos(ry), s = Math.sin(ry);
    const pos = new Float32Array(18), nor = new Float32Array(18), pane = new Float32Array(24), half = new Float32Array(12);
    const ware = shop ? (this.trade + Math.floor(u / 7) * 0.37 + 9) % 1 : luck, kind = shop ? 2 : luck < 0.55 ? 1 : 0;
    for (let i = 0; i < 6; i++) {
      const px = (PANE[i * 2] * w) / 2, py = (PANE[i * 2 + 1] * h) / 2;
      pos[i * 3] = px * c + 0.03 * s + x;
      pos[i * 3 + 1] = py + y;
      pos[i * 3 + 2] = -px * s + 0.03 * c + z;
      nor[i * 3] = s;
      nor[i * 3 + 2] = c;
      pane[i * 4] = px;
      pane[i * 4 + 1] = py;
      pane[i * 4 + 2] = ware;
      pane[i * 4 + 3] = kind;
      half[i * 2] = w / 2;
      half[i * 2 + 1] = h / 2;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)).setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('aPane', new THREE.BufferAttribute(pane, 4)).setAttribute('aHalf', new THREE.BufferAttribute(half, 2));
    this.glass.push(g);
  }
  sign(text: string, w: number, x: number, y: number, z: number): void {
    this.signs.push(signQuad(text, w).translate(x, y, z));
  }
  /** daszek w pasy nad witryną */
  awning(w: number, x: number, y: number, z: number, color: number): void {
    const n = Math.max(2, Math.round(w / 0.7));
    for (let i = 0; i < n; i++) {
      const a = x - w / 2 + (i / n) * w, b = x - w / 2 + ((i + 1) / n) * w;
      const c = i % 2 ? WHITE : color;
      this.parts.push(quad([a, y - 0.55, z + 1.5], [b, y - 0.55, z + 1.5], [b, y, z], [a, y, z], c), quad([a, y - 0.8, z + 1.5], [b, y - 0.8, z + 1.5], [b, y - 0.55, z + 1.5], [a, y - 0.55, z + 1.5], c));
    }
  }
  place(into: Block, x: number, y: number, z: number, ry: number): void {
    const m = new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z);
    for (const [from, to] of [[this.parts, into.solid], [this.detail, into.detail], [this.glass, into.glass], [this.lights, into.lights], [this.signs, into.signs]] as const) {
      for (const g of from) to.push(g.applyMatrix4(m));
    }
  }
}

// ── szyldy: jedna tekstura na wszystkie napisy ───────────────────────────────

const ROWS = 32;
const COLS = 2;
let atlas: { canvas: HTMLCanvasElement; slots: Map<string, number> } | null = null;

function signQuad(text: string, w: number): Geo {
  atlas ??= { canvas: Object.assign(document.createElement('canvas'), { width: 1024, height: 2048 }), slots: new Map() };
  let slot = atlas.slots.get(text);
  if (slot === undefined) {
    slot = atlas.slots.size % (ROWS * COLS);
    atlas.slots.set(text, slot);
    const g = atlas.canvas.getContext('2d')!;
    const x = (slot % COLS) * 512, y = Math.floor(slot / COLS) * 64;
    const [bg, fg] = [['#1f3f5c', '#fbf4dc'], ['#8a3f30', '#fbf4dc'], ['#efe6cc', '#6a2a22'], ['#2f5a44', '#f4ecd0'], ['#d9a83b', '#2a2018']][slot % 5];
    g.fillStyle = bg;
    g.fillRect(x, y, 512, 64);
    g.strokeStyle = fg;
    g.lineWidth = 3;
    g.strokeRect(x + 5, y + 5, 502, 54);
    g.fillStyle = fg;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = 'bold 38px "Arial Narrow", "DejaVu Sans Condensed", Arial, sans-serif';
    g.fillText(text, x + 256, y + 34, 476);
  }
  const quadGeo = new THREE.PlaneGeometry(w, w / 8).toNonIndexed();
  const uv = quadGeo.getAttribute('uv');
  const u0 = (slot % COLS) / COLS, v1 = 1 - Math.floor(slot / COLS) / ROWS;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) / COLS, v1 - (1 - uv.getY(i)) / ROWS);
  return quadGeo;
}

// ── typy budynków ────────────────────────────────────────────────────────────

/** Dom wczasowy: płyta z lat siedemdziesiątych, balkony na całym froncie, taras i neon na dachu. */
function hotel(b: Local, l: TownLot): void {
  const { w, d, floors } = l;
  const fh = 3.1, base = 3.9, H = base + floors * fh;
  const wall = b.pick([0xe9dcc0, 0xdedad0, 0xd9cdb4, 0xc9d0c2]);
  const a = b.pick(TRIM), a2 = b.pick(TRIM);
  b.box(w, H, d, 0, 0, 0, wall);
  b.box(w + 0.1, 0.7, d + 0.1, 0, 0, 0, 0x7f7466);
  b.box(w + 0.8, 0.45, d + 0.8, 0, H, 0, 0x6d665c);
  // ściany szczytowe z pionowym pasem koloru
  for (const s of [-1, 1]) b.box(0.12, H - base, d * 0.34, (s * w) / 2 + s * 0.03, base, 0, a);
  const bays = Math.floor((w - 2) / 3.6);
  for (let f = 0; f < floors; f++) {
    const y = base + f * fh;
    for (let i = 0; i < bays; i++) {
      const x = ((i + 0.5) / bays - 0.5) * (w - 1.6);
      b.window(1.9, 1.75, x, y + 1.35, 0, d / 2);
      b.box(3.1, 0.16, 1.35, x, y - 0.1, d / 2 + 0.66, 0xcfc6b2);
      b.box(3.0, 0.82, 0.07, x, y + 0.12, d / 2 + 1.3, (i + f) % 3 ? a : a2);
      b.box(3.1, 0.07, 0.1, x, y + 1.0, d / 2 + 1.3, 0x55595c);
      b.box(0.09, 2.5, 1.2, x - 1.62, y, d / 2 + 0.62, 0xe2dac6);
      if (i % 2 === 0) b.window(1.4, 1.3, x, y + 1.35, 1, d / 2);
    }
    b.window(1.2, 1.3, d * 0.33, y + 1.35, 2, w / 2);
    b.window(1.2, 1.3, d * 0.33, y + 1.35, 3, w / 2);
  }
  // parter: przeszklona jadalnia, wejście z zadaszeniem
  for (let i = 0; i < bays; i++) {
    const x = ((i + 0.5) / bays - 0.5) * (w - 1.6);
    if (Math.abs(x) > 3.2) b.window(2.9, 2.3, x, 1.95, 0, d / 2, 0x4a4f52);
  }
  b.box(3.4, 2.7, 0.2, 0, 0.1, d / 2 + 0.02, 0x3a2f28);
  b.box(8, 0.35, 4.6, 0, 3.05, d / 2 + 2.3, a);
  for (const s of [-1, 1]) b.add(cyl(0.13, 0.13, 3.05, s * 3.5, 0, d / 2 + 4.2, 0xd8d4c6, 8));
  b.lights.push(box(5, 0.08, 0.5, 0, 2.95, d / 2 + 2.6, 0xffffff));
  b.box(9, 0.14, 6, 0, 0, d / 2 + 3, 0xa99c86);
  // taras ze stolikami
  for (const s of [-1, 1]) {
    const x = s * (w / 2 - 7);
    b.box(11, 0.12, 6.4, x, 0, d / 2 + 3.6, 0xb0855a);
    for (const k of [-3, 1.4]) {
      b.add(cyl(0.5, 0.5, 0.05, x + k, 0.8, d / 2 + 4, WHITE, 12), cyl(0.04, 0.04, 0.8, x + k, 0, d / 2 + 4, 0x55595c, 6), umbrella(a, WHITE, 1.5).translate(x + k, 0.15, d / 2 + 4));
      for (const e of [-1, 1]) b.box(0.45, 0.5, 0.45, x + k + e * 0.95, 0.1, d / 2 + 4, 0x8a5a30);
    }
  }
  // dach: maszynownia, anteny, napis
  b.box(7, 2.6, 5, w * 0.18, H + 0.4, -d * 0.12, 0xb8ae9c);
  for (const s of [-0.3, 0.05]) {
    b.add(rod(w * s, H + 0.4, -2, w * s, H + 4.6, -2, 0.05, 0x55595c));
    for (let k = 0; k < 3; k++) b.add(rod(w * s - 0.9 + k * 0.15, H + 3 + k * 0.5, -2, w * s + 0.9 - k * 0.15, H + 3 + k * 0.5, -2, 0.03, 0x55595c));
  }
  if (l.sign) {
    const sw = Math.min(w * 0.62, 24);
    for (const s of [-0.4, 0, 0.4]) b.box(0.16, 1.2, 0.16, sw * s, H + 0.4, d / 2 - 0.5, 0x55595c);
    b.box(sw + 0.4, sw / 8 + 0.4, 0.2, 0, H + 1.3, d / 2 - 0.5, 0x26303a);
    b.sign(l.sign, sw, 0, H + 1.5 + sw / 16, d / 2 - 0.36);
  }
}

/** Pensjonat: willa z werandą, stromym dachem, lukarnami i drewnianym szczytem. */
function pension(b: Local, l: TownLot): void {
  const { w, d, floors } = l;
  const fh = 2.95, H = 0.7 + floors * fh;
  const wall = b.pick(WALLS), tile = b.pick(TILES), trim = b.pick([0x6a4a30, 0x7a5a3c, WHITE, 0x3f5a4a]);
  b.box(w, H, d, 0, 0, 0, wall);
  b.box(w + 0.16, 0.7, d + 0.16, 0, 0, 0, 0x857a6a);
  for (let f = 1; f < floors; f++) b.box(w + 0.1, 0.16, d + 0.1, 0, 0.7 + f * fh - 0.1, 0, trim);
  b.add(...roof(w + 1.4, d * 0.42, d + 1.4, H, tile, trim));
  const bays = Math.max(2, Math.round(w / 4));
  for (let f = 0; f < floors; f++) {
    const y = 0.7 + f * fh + 1.5;
    for (let i = 0; i < bays; i++) {
      const x = ((i + 0.5) / bays - 0.5) * (w - 1);
      if (f > 0 || Math.abs(x) > 1.8) b.window(1.15, 1.45, x, y, 0, d / 2);
      b.window(1.1, 1.3, x, y, 1, d / 2);
    }
    for (const u of [-d / 4, d / 4]) for (const s of [2, 3]) b.window(1.0, 1.35, u, y, s, w / 2);
  }
  // lukarna z balkonem nad wejściem
  const gy = H - 0.2;
  b.box(4.2, 2.6, d * 0.4, 0, gy, d * 0.3 + 0.2, wall);
  b.add(...roof(d * 0.44, 1.7, 5.2, 0, tile, trim).map((g) => g.rotateY(Math.PI / 2).translate(0, gy + 2.55, d * 0.3 + 0.2)));
  b.window(1.5, 1.6, 0, gy + 1.35, 0, d / 2 + 0.2);
  b.box(4.4, 0.14, 1.5, 0, gy - 0.1, d / 2 + 0.9, trim);
  for (let k = -4; k <= 4; k++) b.box(0.07, 0.85, 0.07, k * 0.52, gy, d / 2 + 1.55, trim);
  b.box(4.4, 0.08, 0.1, 0, gy + 0.85, d / 2 + 1.55, trim);
  // weranda
  const vw = Math.min(w - 2, 8);
  b.box(vw, 0.5, 2.8, 0, 0, d / 2 + 1.4, 0x9a8a70);
  b.box(vw + 0.5, 0.16, 3.2, 0, 3.2, d / 2 + 1.5, tile);
  for (let k = 0; k <= 4; k++) {
    const x = -vw / 2 + 0.2 + (k / 4) * (vw - 0.4);
    b.box(0.14, 2.75, 0.14, x, 0.5, d / 2 + 2.65, trim);
    if (k < 4 && k !== 1 && k !== 2) b.box((vw - 0.4) / 4, 0.75, 0.06, x + (vw - 0.4) / 8, 0.55, d / 2 + 2.65, trim);
  }
  b.box(1.3, 2.2, 0.16, 0, 0.5, d / 2 + 0.02, 0x4a3224);
  b.box(2.2, 0.25, 0.9, 0, 0, d / 2 + 3.2, 0x9a8a70);
  b.box(1.7, 0.05, 3, 0, 0, d / 2 + 4.6, 0xa99c86);
  for (const e of [-1, 1]) bush(b, e * (w / 2 - 0.8), d / 2 + 1.6, 0.8);
  b.lights.push(box(0.3, 0.26, 0.3, 0.95, 2.6, d / 2 + 0.25, 0xffffff));
  b.box(0.8, 2.2, 0.8, w * 0.28, H + d * 0.28, -d * 0.12, 0x8a5040);
  if (b.rnd() < 0.4) {
    // wieżyczka narożna z hełmem
    const tx = -w / 2 + 0.6, tz = d / 2 - 0.6;
    b.add(cyl(1.9, 1.9, H + 2.6, tx, 0, tz, wall, 10), paint(new THREE.ConeGeometry(2.5, 3.8, 10).translate(tx, H + 4.5, tz), tile), cyl(0.05, 0.05, 1, tx, H + 6.2, tz, 0x55595c, 5));
  }
  if (l.sign) b.sign(l.sign, Math.min(5, vw * 0.8), 0, 3.75, d / 2 + 3.05);
}

/** Pawilon handlowy: szkło, płaski dach, markizy i stragan przed wejściem. */
function pavilion(b: Local, l: TownLot): void {
  const { w, d } = l;
  const c = b.pick(TRIM);
  b.box(w, 3.9, d, 0, 0, 0, b.pick([0xdedad0, 0xe9dcc0, 0xc9d0c2]));
  b.box(w + 1.2, 0.5, d + 2, 0, 3.9, 0.4, 0x6d665c);
  b.box(w + 1.25, 0.24, 0.1, 0, 4.02, d / 2 + 1.42, c);
  const n = Math.max(3, Math.round(w / 3.4));
  for (let i = 0; i < n; i++) {
    const x = ((i + 0.5) / n - 0.5) * (w - 0.8);
    if (i === n >> 1) {
      b.box(1.8, 2.5, 0.14, x, 0.05, d / 2 + 0.02, 0x3a4a52);
      b.lights.push(box(1.6, 0.1, 0.3, x, 2.85, d / 2 + 0.3, 0xffffff));
    } else b.window(w / n - 0.7, 2.2, x, 1.75, 0, d / 2, 0x55595c);
    if (i % 2 === 0) b.window(1.2, 0.8, x, 2.6, 1, d / 2);
  }
  b.awning(w - 1, 0, 3.55, d / 2 + 0.05, c);
  b.box(w, 0.1, 4, 0, 0, d / 2 + 2, 0xa99c86);
  for (let i = 0; i < 3; i++) {
    const x = (b.rnd() - 0.5) * (w - 3);
    b.box(1.3, 0.7, 0.8, x, 0.1, d / 2 + 2.9, 0x8a5a30);
    for (let k = 0; k < 5; k++) b.add(paint(new THREE.SphereGeometry(0.15, 6, 5).translate(x - 0.5 + k * 0.25, 0.87, d / 2 + 2.8 + (k % 2) * 0.22), b.pick([0xd8702f, 0xc0463a, 0xd9a83b, 0x4d8a5a])));
  }
  if (l.sign) {
    b.box(Math.min(w - 2, 10) + 0.3, Math.min(w - 2, 10) / 8 + 0.3, 0.16, 0, 4.4, d / 2 + 1.1, 0x26303a);
    b.sign(l.sign, Math.min(w - 2, 10), 0, 4.55 + Math.min(w - 2, 10) / 16, d / 2 + 1.22);
  }
}

/** Kamienica: sklep w parterze, gzymsy, wysoki dach z oknami. */
function tenement(b: Local, l: TownLot): void {
  const { w, d, floors } = l;
  const fh = 3.2, H = 4.1 + (floors - 1) * fh;
  const wall = b.pick(WALLS), tile = b.pick(TILES), c = b.pick(TRIM);
  b.box(w, H, d, 0, 0, 0, wall);
  b.box(w + 0.06, 3.8, 0.14, 0, 0, d / 2 + 0.03, b.pick([0x8a7a66, 0xb8a88c, 0x7a6a5c]));
  b.box(w + 0.2, 0.24, 0.5, 0, 3.8, d / 2 + 0.1, WHITE);
  b.box(w + 0.3, 0.4, d + 0.7, 0, H, 0, WHITE);
  b.add(...roof(w + 0.3, 3.6, d + 0.9, H + 0.4, tile, wall));
  const bays = Math.max(3, Math.round(w / 3.4));
  for (let f = 1; f < floors; f++) {
    const y = 4.1 + (f - 1) * fh + 1.6;
    for (let i = 0; i < bays; i++) {
      const x = ((i + 0.5) / bays - 0.5) * (w - 0.8);
      b.window(1.1, 1.75, x, y, 0, d / 2);
      b.box(1.6, 0.16, 0.22, x, y + 1.02, d / 2 + 0.1, WHITE);
      if (i % 2 === f % 2) b.window(1.0, 1.4, x, y, 1, d / 2);
      if (i === bays >> 1 && f % 2) {
        b.box(2.6, 0.18, 1.1, x, y - 1.35, d / 2 + 0.55, 0xcfc6b2);
        for (let k = 0; k <= 8; k++) b.box(0.04, 0.9, 0.04, x - 1.2 + k * 0.3, y - 1.17, d / 2 + 1.05, 0x2b3438);
        b.box(2.6, 0.06, 0.07, x, y - 0.27, d / 2 + 1.05, 0x2b3438);
      }
    }
  }
  for (const s of [-0.28, 0.28]) b.window(w * 0.34, 2.2, w * s, 1.75, 0, d / 2 + 0.1, 0x3a4246);
  b.box(1.4, 2.6, 0.12, 0, 0, d / 2 + 0.12, 0x4a3224);
  b.awning(w * 0.4, -w * 0.28, 3.45, d / 2 + 0.1, c);
  b.awning(w * 0.4, w * 0.28, 3.45, d / 2 + 0.1, c);
  for (const s of [-0.25, 0.25]) {
    b.box(1.5, 1.5, 1.8, w * s, H + 1, d * 0.28, wall);
    b.box(1.8, 0.14, 2.1, w * s, H + 2.5, d * 0.28, tile);
    b.window(0.9, 0.9, w * s, H + 1.8, 0, d * 0.28 + 0.9);
  }
  b.box(0.9, 1.8, 0.7, w * 0.3, H + 3, -d * 0.1, 0x8a5040);
}

/** Domek letniskowy z ogródkiem i płotem. */
function cottage(b: Local, l: TownLot): void {
  const { w, d } = l;
  const wall = b.pick(WALLS), tile = b.pick(TILES), trim = b.pick([WHITE, 0x7a5a3c, 0x3f5a4a]);
  b.box(w, 3.1, d, 0, 0, 0, wall);
  b.box(w + 0.12, 0.4, d + 0.12, 0, 0, 0, 0x857a6a);
  b.add(...roof(w + 1.2, 3.1, d + 1.2, 3.1, tile, trim));
  for (const s of [-0.28, 0.28]) {
    b.window(1.2, 1.2, w * s, 1.8, 0, d / 2);
    b.window(1.0, 1.1, w * s, 1.8, 1, d / 2);
    for (const k of [-0.95, 0.95]) b.box(0.4, 1.25, 0.06, w * s + k, 1.17, d / 2 + 0.05, tile);
  }
  for (const s of [2, 3]) {
    b.window(1.0, 1.1, 0, 1.8, s, w / 2);
    b.window(0.9, 0.9, 0, 4.2, s, w / 2 - 0.2);
  }
  b.box(1.0, 2.1, 0.12, 0, 0.3, d / 2 + 0.03, 0x5a3f28);
  b.box(2, 0.3, 1.4, 0, 0, d / 2 + 0.7, 0x9a8a70);
  b.box(2.2, 0.1, 1.5, 0, 2.55, d / 2 + 0.7, tile);
  for (const s of [-1, 1]) b.box(0.1, 2.3, 0.1, s, 0.3, d / 2 + 1.35, trim);
  b.box(0.6, 1.5, 0.6, w * 0.24, 4.6, -d * 0.1, 0x8a5040);
  // płot od ulicy
  const fz = d / 2 + 6.2;
  for (let x = -w / 2 - 1.5; x <= w / 2 + 1.5; x += 0.42) if (Math.abs(x) > 0.9) b.box(0.13, 0.85 + (Math.round(x / 0.42) % 2) * 0.08, 0.05, x, 0.08, fz, trim);
  for (const s of [-1, 1]) for (const y of [0.3, 0.68]) b.box(w / 2 + 0.6, 0.07, 0.05, s * (w / 4 + 1.2), y, fz - 0.05, trim);
  b.box(1.2, 0.05, 6, 0, 0, d / 2 + 4, 0xa99c86);
  bush(b, -w / 2 - 0.4, d / 2 + 3.4, 0.9);
  bush(b, w / 2 + 0.2, d / 2 + 2.6, 1.1);
}

/** Krzew ozdobny: miejsce trafia na listę domu, a rysują go wspólne instancje z liści. */
function bush(b: Local, x: number, z: number, r: number): void {
  for (let i = 0; i < 2; i++) b.shrubs.push([x + (b.rnd() - 0.5) * r, z + (b.rnd() - 0.5) * r, r * (0.62 + b.rnd() * 0.3), b.rnd()]);
}

const MAKERS = { hotel, pensjonat: pension, pawilon: pavilion, kamienica: tenement, domek: cottage } as const;

// ── budowa ───────────────────────────────────────────────────────────────────

type TownUpdate = SeasideTown['update'];

/**
 * Miasteczko powstaje dopiero, gdy ktoś się do niego zbliża: po kawałku na klatkę, a po
 * teleporcie od razu. Z doliny i stolicy nie widać go, a budowa trwa i zajmuje pamięć.
 */
export function buildSeasideTown(collision: CollisionWorld): SeasideTown {
  const group = new THREE.Group();
  group.name = 'slone-piaski';
  let job: Generator<void, TownUpdate, void> | null = null;
  let live: TownUpdate | null = null;
  return {
    group,
    update(t, night, px, pz) {
      if (!live) {
        const d = Math.hypot(px + 10400, pz - 2400);
        if (d > 6000) return;
        job ??= assemble(collision, group);
        const until = sliceEnd(4);
        do {
          const step = job.next();
          if (step.done) {
            live = step.value;
            job = null;
            break;
          }
        } while (d < 1300 ? rushNow() : performance.now() < until);
      }
      live?.(t, night, px, pz);
    },
  };
}

function* assemble(collision: CollisionWorld, group: THREE.Group): Generator<void, TownUpdate, void> {
  const std = applyAtmosphere(new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.86, metalness: 0, side: THREE.DoubleSide }));
  weathered(std);
  const plain = applyAtmosphere(new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.6, metalness: 0.1, side: THREE.DoubleSide }));
  const dusk = { value: 0 };
  const glassMat = paneMaterial(dusk);
  const lampMat = applyAtmosphere(new THREE.MeshBasicMaterial({ color: 0x55504a }));
  const solid = (x: number, z: number, w: number, d: number): void => collision.addBox(x, z, 1, 0, w / 2, d / 2, GROUND);
  const glowAt: number[] = [];

  const blocks = new Map<string, Block>();
  const blockAt = (x: number, z: number): Block => {
    const key = `${x < -10486 ? 0 : x < -10364 ? 1 : x < -10236 ? 2 : 3}:${Math.floor((z - 1600) / 160)}`;
    let b = blocks.get(key);
    if (!b) blocks.set(key, (b = new Block()));
    return b;
  };

  // ── działki ──
  const shrubs: number[][] = [];
  for (const l of townLots()) {
    const b = new Local(l.seed);
    MAKERS[l.kind](b, l);
    b.place(blockAt(l.x, l.z), l.x, Y, l.z, l.face < 0 ? -Math.PI / 2 : Math.PI / 2);
    const turn = l.face < 0 ? -1 : 1;
    for (const [sx, sz, r, h] of b.shrubs) shrubs.push([l.x + turn * sz, l.z - turn * sx, h * 6.283, r]);
    solid(l.x, l.z, l.d, l.w);
    if (l.kind === 'hotel') glowAt.push(l.x + l.face * (l.d / 2 + 2.6), Y + 2.9, l.z);
    yield;
  }

  // ── ulice i place: jedna siatka na całe miasteczko ──
  const paving: Geo[] = [];
  const square = (x0: number, z0: number, x1: number, z1: number, y: number, hex: number, kind: number, half = 1000): void => {
    paving.push(paved(x0, z0, x1, z1, Y + y, hex, kind, half, (x, z) => [z - z0, x - (x0 + x1) / 2]));
  };
  for (const s of TOWN_STREETS) {
    const ns = s.x0 === s.x1;
    const len = ns ? s.z1 - s.z0 : s.x1 - s.x0;
    const h = s.width / 2;
    const strip = (a0: number, a1: number, u0: number, u1: number, y: number, hex: number, kind: number): void => {
      const [x0, x1, z0, z1] = ns ? [s.x0 + u0, s.x0 + u1, s.z0 + a0, s.z0 + a1] : [s.x0 + a0, s.x0 + a1, s.z0 + u0, s.z0 + u1];
      paving.push(paved(x0, z0, x1, z1, Y + y, hex, kind, h, (x, z) => (ns ? [z - s.z0, x - s.x0] : [x - s.x0, z - s.z0])));
    };
    const lift = ns ? 0.062 : 0.056;
    const from = ns ? -h : 0, to = len + (ns ? h : 0);
    for (const e of [-1, 1]) strip(from, to, e < 0 ? -h - SIDEWALK : h, e < 0 ? -h : h + SIDEWALK, lift - 0.02, 0xa19888, SURF.SLABS);
    strip(from, to, -h, h, lift, 0x4d4b48, SURF.ASPHALT);
    for (let a = 6; a < len - 6; a += 7) strip(a, a + 3, -0.07, 0.07, lift + 0.012, 0xcfc9b8, SURF.PLAIN);
  }

  // ── drzewa, latarnie, ławki i auta przy ulicach ──
  const trees: number[][] = [], lamps: number[][] = [], benches: number[][] = [], cars: number[][] = [];
  const crossing = (z: number): boolean => TOWN_STREETS.some((q) => q.x0 !== q.x1 && Math.abs(z - q.z0) < 11) || Math.abs(z - 2430) < 14;
  for (const s of TOWN_STREETS) {
    if (s.x0 !== s.x1) {
      for (let x = s.x0 + 16; x < s.x1 - 8; x += 26) {
        if (Math.abs(x + 10486) < 9 || Math.abs(x + 10364) < 9) continue;
        lamps.push([x, s.z0 - s.width / 2 - 0.6, 0]);
      }
      continue;
    }
    for (let z = s.z0 + 16, n = 0; z < s.z1 - 8; z += 9, n++) {
      if (crossing(z)) continue;
      const e = n % 2 ? 1 : -1;
      const x = s.x0 + e * (s.width / 2 + SIDEWALK + 1);
      if (n % 3 === 0) lamps.push([s.x0 + e * (s.width / 2 + 0.5), z, 0]);
      else if (n % 3 === 1 && !(s.id === 'mieszka' && e > 0 && z > 2390 && z < 2470)) trees.push([x, z, n * 1.7]);
      else if (n % 2) benches.push([s.x0 + e * (s.width / 2 + SIDEWALK - 0.4), z, e > 0 ? -Math.PI / 2 : Math.PI / 2]);
      if ((n * 7) % 11 === 3) cars.push([s.x0 - e * (s.width / 2 - 1), z, e > 0 ? Math.PI : 0]);
    }
  }
  // skwery między ulicami a zabudową oraz plac z muszlą
  for (let i = 0; i < 26; i++) trees.push([BANDSHELL.x0 + 8 + ((i * 37) % 84), (i % 2 ? BANDSHELL.z0 + 5 : BANDSHELL.z1 - 5) + ((i * 13) % 7) - 3, i]);
  for (let i = 0; i < 14; i++) trees.push([SPA.x0 + 6 + (i % 7) * 14, i < 7 ? SPA.z0 + 5 : SPA.z1 - 5, i * 2]);
  for (const x of [-10180, -10170, -10158]) for (let z = 1610; z < 3200; z += 23) trees.push([x + ((z * 7) % 11), z + ((x * 3) % 9), z]);

  const instanced = (geo: Geo, at: number[][], mat: THREE.Material, y = Y, colors?: number[], scale?: (i: number) => number, car?: CarShape): void => {
    // kępami po 400 m: odcinanie kadrem działa także na powtórki
    const cells = new Map<number, number[][]>();
    for (const p of at) {
      const k = Math.floor(p[1] / 400);
      (cells.get(k) ?? cells.set(k, []).get(k)!).push(p);
    }
    for (const list of cells.values()) {
      const im = new THREE.InstancedMesh(geo, mat, list.length);
      const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), k = new THREE.Vector3(), c = new THREE.Color();
      list.forEach(([x, z, ry, size], i) => {
        im.setMatrixAt(i, m.compose(v.set(x, y, z), q.setFromAxisAngle(up, ry), k.setScalar(size ?? (scale ? scale(i) : 1))));
        if (colors) im.setColorAt(i, c.setHex(colors[(i * 7) % colors.length]));
      });
      im.computeBoundingSphere();
      im.receiveShadow = im.castShadow = true;
      im.matrixAutoUpdate = false;
      group.add(im);
      if (car) group.add(carDistance(im, car));
    }
  };
  const woods: Array<ReturnType<ReturnType<typeof treeKit>['cluster']>> = [];
  const groves = new Map<number, TreeItem[]>();
  trees.forEach(([x, z], i) => {
    const kind = x > -10200 ? (i % 3 ? 'sosna' : 'brzoza') : i % 5 === 4 ? 'brzoza' : 'lipa';
    const cell = Math.floor((z - 1600) / 270) * 2 + (x > -10425 ? 1 : 0);
    (groves.get(cell) ?? groves.set(cell, []).get(cell)!).push({ x, y: Y, z, s: 0.72 + ((i * 7) % 5) * 0.07, kind });
  });
  for (const items of groves.values()) {
    const wood = treeKit().cluster(items);
    woods.push(wood);
    group.add(wood.group);
    yield;
  }
  instanced(lampPost(), lamps, plain);
  instanced(new THREE.CylinderGeometry(0.2, 0.13, 0.42, 8).translate(0, 4.04, 0), lamps, lampMat);
  instanced(bench(), benches, plain);
  instanced(underwood().thicket[1], shrubs, treeKit().full[V.Apple].leafMat, Y - 0.05, [0xa6c078, 0x94b46c, 0xb8b870]);
  const lacquer = bodyPaint(applyAtmosphere(new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.45, metalness: 0.2 })));
  instanced(carModel(FIAT), cars, lacquer, Y + 0.06, [0xb8473a, 0x3f6a86, 0xd8c8a0, 0x5a7a52, 0xd98a3a, 0xe8e4da, 0x6a4a3a], undefined, FIAT);
  for (const [x, z] of trees) collision.addCircle(x, z, 0.3, GROUND);
  for (const [x, z] of lamps) {
    solid(x, z, 0.3, 0.3);
    glowAt.push(x, Y + 4.05, z);
  }
  for (const [x, z] of benches) solid(x, z, 0.6, 1.9);
  for (const [x, z] of cars) solid(x, z, 1.7, 3.3);

  {
    const sx = (SPA.x0 + SPA.x1) / 2 - 14, sz = (SPA.z0 + SPA.z1) / 2, bz = (BANDSHELL.z0 + BANDSHELL.z1) / 2;
    square(sx - 20, sz - 30, sx + 20, sz + 30, 0.05, 0xb3a78f, SURF.CHEQUER);
    square(-10562, bz - 23, -10518, bz + 23, 0.05, 0xb3a78f, SURF.GRAVEL);
    square(FUNFAIR.x0, FUNFAIR.z0, FUNFAIR.x1, FUNFAIR.z1, 0.05, 0xb09a72, SURF.GRAVEL);
    const mx = (MARKET.x0 + MARKET.x1) / 2, mz = (MARKET.z0 + MARKET.z1) / 2;
    square(MARKET.x0, MARKET.z0, MARKET.x1, MARKET.z1, 0.05, 0x988b76, SURF.CHEQUER);
    square(mx - 4, MARKET.z0, mx + 4, MARKET.z1, 0.062, 0xb0a289, SURF.COBBLE);
    square(MARKET.x0, mz - 4, MARKET.x1, mz + 4, 0.066, 0xb0a289, SURF.COBBLE);
  }
  spa(new Local(5), blockAt, solid);
  yield;
  bandshell(new Local(6), blockAt, solid);
  yield;
  market(new Local(7), blockAt, solid, collision);
  yield;
  const fair = funfair(new Local(8), blockAt, solid, plain, lampMat, group, glowAt);
  port(new Local(9), blockAt, solid);
  yield;

  // ── scalone kwartały ──
  atlas ??= { canvas: document.createElement('canvas'), slots: new Map() };
  const signTex = new THREE.CanvasTexture(atlas.canvas);
  signTex.colorSpace = THREE.SRGBColorSpace;
  signTex.anisotropy = 4;
  const signMat = applyAtmosphere(new THREE.MeshStandardMaterial({ map: signTex, emissive: 0xffffff, emissiveMap: signTex, emissiveIntensity: 0.22, roughness: 0.8 }));
  // materiał nie ma tekstur, więc UV są zbędne, a kolor mieści się w bajtach
  const compact = (list: Geo[]): Geo => {
    const g = merged(list);
    g.deleteAttribute('uv');
    const c = g.getAttribute('color');
    if (c) {
      const bytes = new Uint8Array(c.count * 4);
      for (let i = 0; i < c.count; i++) {
        bytes[i * 4] = Math.round(c.getX(i) * 255);
        bytes[i * 4 + 1] = Math.round(c.getY(i) * 255);
        bytes[i * 4 + 2] = Math.round(c.getZ(i) * 255);
        bytes[i * 4 + 3] = 255;
      }
      g.setAttribute('color', new THREE.BufferAttribute(bytes, 4, true));
    }
    return g;
  };
  const details: THREE.Mesh[] = [];
  const bare = (g: Geo): Geo => {
    const n = g.index ? g.toNonIndexed() : g;
    for (const name of Object.keys(n.attributes)) if (name !== 'position' && name !== 'normal' && name !== 'aPane' && name !== 'aHalf') n.deleteAttribute(name);
    return n;
  };
  for (const b of blocks.values()) {
    for (const [list, mat, shadow] of [[b.solid, std, true], [b.flat, std, false], [b.detail, std, false], [b.glass.map(bare), glassMat, false], [b.lights.map(bare), lampMat, false], [b.signs, signMat, false]] as const) {
      if (!list.length) continue;
      const m = new THREE.Mesh(mat === std ? compact(list as Geo[]) : merged(list as Geo[]), mat);
      if (list === b.detail) {
        m.geometry.computeBoundingSphere();
        details.push(m);
      }
      m.matrixAutoUpdate = false;
      m.castShadow = shadow;
      m.receiveShadow = mat === std;
      group.add(m);
      yield;
    }
  }

  const pave = new THREE.Mesh(merged(paving), patchLanes(applyAtmosphere(new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.92, metalness: 0 }))));
  pave.name = 'miasteczko-nawierzchnie';
  pave.matrixAutoUpdate = false;
  pave.receiveShadow = true;
  group.add(pave);
  yield;

  // ── poświata latarń ──
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g2 = c.getContext('2d')!;
  const grad = g2.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.3, 'rgba(255,255,255,0.35)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g2.fillStyle = grad;
  g2.fillRect(0, 0, 64, 64);
  const glowGeo = new THREE.BufferGeometry();
  glowGeo.setAttribute('position', new THREE.Float32BufferAttribute(glowAt, 3));
  const glowMat = new THREE.PointsMaterial({ map: new THREE.CanvasTexture(c), color: 0xffb050, size: 3.4, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  // plama światła na chodniku: bez dodatkowych świateł w scenie
  const poolMat = new THREE.MeshBasicMaterial({ map: glowMat.map, color: 0xff9a3c, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const pools = new THREE.InstancedMesh(new THREE.PlaneGeometry(15, 15).rotateX(-Math.PI / 2), poolMat, lamps.length);
  const poolAt = new THREE.Matrix4();
  lamps.forEach(([x, z], i) => pools.setMatrixAt(i, poolAt.makeTranslation(x, Y + 0.09, z)));
  pools.computeBoundingSphere();
  pools.renderOrder = 2;
  group.add(pools);
  const glow = new THREE.Points(glowGeo, glowMat);
  glow.renderOrder = 3;
  group.add(glow);

  const lampDay = new THREE.Color(0x8f8a7a), lampNight = new THREE.Color(0xffd590);
  return (t, night, px, pz) => {
    // za mgłą i tak nic nie widać: z dala od brzegu miasteczko nie kosztuje nic
    group.visible = Math.hypot(px + 10400, pz - 2400) < 4200;
    if (!group.visible) return;
    lampMat.color.copy(lampDay).lerp(lampNight, night);
    dusk.value = night;
    glowMat.opacity = night * 0.85;
    poolMat.opacity = night * 0.42;
    glow.visible = pools.visible = night > 0.02;
    fair(t);
    for (const w of woods) w.update(px, pz);
    for (const m of details) {
      const c = m.geometry.boundingSphere!;
      m.visible = Math.hypot(c.center.x - px, c.center.z - pz) < c.radius + 170;
    }
  };
}

/** Tynk z plamami i zaciekami, dachówka w rzędach: szczegół liczony w pikselu, bez tekstur. */
function weathered(mat: THREE.MeshStandardMaterial): void {
  const base = mat.onBeforeCompile;
  const key = mat.customProgramCacheKey.call(mat);
  mat.onBeforeCompile = (shader, renderer) => {
    base.call(mat, shader, renderer);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', /* glsl */ `#include <common>
float twHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float twNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(twHash(i), twHash(i + vec2(1.0, 0.0)), f.x), mix(twHash(i + vec2(0.0, 1.0)), twHash(i + vec2(1.0, 1.0)), f.x), f.y); }`)
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
  {
    vec3 tn = abs(inverseTransformDirection(normalize(vNormal), viewMatrix));
    float along = tn.x > tn.z ? vAtPos.z : vAtPos.x;
    float h = vAtPos.y - ${Y.toFixed(2)};
    float near = 1.0 - smoothstep(40.0, 140.0, length(vAtPos - cameraPosition));
    if (tn.y < 0.25) {
      // tynk: duże wyblakłe pola, zacieki od gzymsu, ciemniej przy ziemi
      float big = twNoise(vec2(along, h) * 0.33), fine = twNoise(vec2(along, h) * 5.0), run = twNoise(vec2(along * 2.6, h * 0.16));
      diffuseColor.rgb *= 0.90 + 0.14 * big + (0.08 * (fine - 0.5) - 0.12 * smoothstep(0.62, 0.9, run)) * near;
      diffuseColor.rgb *= mix(0.80, 1.0, smoothstep(0.0, 1.3, h));
    } else if (tn.y < 0.96 && h > 2.4) {
      // dachówka w rzędach, co któraś ciemniejsza
      float row = h * 3.4, w = fwidth(row);
      float tile = twHash(vec2(floor(row), floor(along * 3.2 + mod(floor(row), 2.0) * 0.5)));
      diffuseColor.rgb *= 1.0 + (smoothstep(0.0, 0.35, fract(row)) * 0.26 - 0.18 + (tile - 0.5) * 0.22) * (1.0 - smoothstep(0.35, 0.9, w));
    } else if (h < 0.3) {
      // jezdnie i chodniki
      vec2 p = vAtPos.xz;
      diffuseColor.rgb *= 0.88 + 0.16 * twNoise(p * 0.4) + 0.14 * (twNoise(p * 6.0) - 0.5) * near;
    }
  }`);
  };
  mat.customProgramCacheKey = () => key + '|miasteczko';
}

type At = (x: number, z: number) => Block;
type Solid = (x: number, z: number, w: number, d: number) => void;

/** Dom zdrojowy: kolumnada, kopuła, fontanna i klomby. */
function spa(b: Local, at: At, solid: Solid): void {
  const w = 52, d = 18;
  b.box(w, 8, d, 0, 0, 0, 0xece3cd);
  b.box(w + 0.2, 0.9, d + 0.2, 0, 0, 0, 0x9a8f7e);
  b.box(w + 1.4, 0.7, d + 1.4, 0, 8, 0, WHITE);
  b.add(...roof(w + 1, 3.2, d + 1, 8.7, 0x54706a, WHITE));
  for (let i = 0; i < 9; i++) {
    const x = -10.4 + i * 2.6;
    b.add(cyl(0.42, 0.48, 7, x, 0.8, d / 2 + 4, WHITE, 14), cyl(0.62, 0.62, 0.3, x, 7.6, d / 2 + 4, WHITE, 14), cyl(0.66, 0.7, 0.4, x, 0.6, d / 2 + 4, WHITE, 14));
  }
  b.box(24, 1.1, 5.4, 0, 7.9, d / 2 + 2.4, WHITE);
  b.add(tris([[-12, 9, d / 2 + 5], [12, 9, d / 2 + 5], [0, 12.6, d / 2 + 5]], 0xe3d8be), quad([-12.3, 9, d / 2 + 5.1], [0, 12.8, d / 2 + 5.1], [0, 12.8, 0], [-12.3, 9, 0], 0x54706a), quad([12.3, 9, d / 2 + 5.1], [0, 12.8, d / 2 + 5.1], [0, 12.8, 0], [12.3, 9, 0], 0x54706a));
  for (let i = 0; i < 4; i++) b.box(24 + i, 0.2, 1, 0, 0.6 - i * 0.2, d / 2 + 5.2 + i * 0.6, 0xc9bfa8);
  b.add(cyl(4.6, 4.6, 3, 0, 10.6, -1, 0xece3cd, 24), paint(new THREE.SphereGeometry(4.9, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 13.5, -1), 0x54706a), cyl(0.6, 0.8, 1.6, 0, 18.2, -1, WHITE, 10), cyl(0.05, 0.05, 2.4, 0, 19.7, -1, 0xc9a24a, 5));
  for (let i = 0; i < 12; i++) {
    const x = -23.4 + i * 4.25;
    if (Math.abs(x) > 12.5) {
      b.window(1.6, 2.6, x, 2.9, 0, d / 2);
      b.window(1.6, 1.4, x, 6.2, 0, d / 2);
    }
    b.window(1.5, 2.2, x, 3.2, 1, d / 2);
  }
  for (const x of [-7.8, -2.6, 2.6, 7.8]) b.window(1.7, 4.2, x, 3.4, 0, d / 2);
  b.lights.push(box(18, 0.1, 0.5, 0, 7.4, d / 2 + 2.2, 0xffffff));
  b.sign('DOM ZDROJOWY', 12, 0, 8.45, d / 2 + 5.14);
  const cx = (SPA.x0 + SPA.x1) / 2 + 18, cz = (SPA.z0 + SPA.z1) / 2;
  // fontanna i klomby przed kolumnadą (oś z = w stronę morza)
  const fz = d / 2 + 26;
  b.add(cyl(6, 6.2, 0.7, 0, 0, fz, 0xc9bfa8, 32), cyl(5.5, 5.5, 0.05, 0, 0.62, fz, 0x5f9aa8, 32), cyl(0.5, 0.8, 2, 0, 0.6, fz, 0xc9bfa8, 12), cyl(1.9, 0.6, 0.4, 0, 2.4, fz, 0xc9bfa8, 20), cyl(0.2, 0.3, 1.1, 0, 2.7, fz, 0xc9bfa8, 10));
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    for (let k = 0; k < 4; k++) {
      const u = k / 4, v = (k + 1) / 4, h = (s: number): number => 3.7 + 3.2 * s - 6.2 * s * s;
      b.add(rod(Math.cos(a) * 4.3 * u, h(u), fz + Math.sin(a) * 4.3 * u, Math.cos(a) * 4.3 * v, h(v), fz + Math.sin(a) * 4.3 * v, 0.045, 0xd6e8ec));
    }
  }
  for (const s of [-1, 1]) for (const k of [0, 1]) {
    const x = s * 17, z = d / 2 + 15 + k * 19;
    b.box(14, 0.35, 8, x, 0, z, 0x7f7568);
    b.box(13.4, 0.42, 7.4, x, 0, z, 0x4a6a34);
    for (let i = 0; i < 40; i++) b.add(paint(new THREE.IcosahedronGeometry(0.24, 0).translate(x - 6 + (i % 10) * 1.33, 0.56, z - 2.7 + Math.floor(i / 10) * 1.8), [0xc0463a, 0xd9a83b, WHITE, 0xc0463a][Math.floor(i / 10)]));
  }
  b.place(at(cx, cz), cx, Y, cz, -Math.PI / 2);
  solid(cx, cz, d, w);
  solid(cx - fz, cz, 12, 12);
  for (const s of [-1, 1]) for (const k of [0, 1]) solid(cx - (d / 2 + 15 + k * 19), cz + s * 17, 8, 14);
  for (let i = 0; i < 9; i++) solid(cx - (d / 2 + 4), cz - 10.4 + i * 2.6, 1, 1);
}

/** Muszla koncertowa z ławkami. */
function bandshell(b: Local, at: At, solid: Solid): void {
  b.box(18, 1.1, 11, 0, 0, 0, 0x9a8a70);
  const N = 14, M = 6;
  for (let i = 0; i < N; i++) for (let k = 0; k < M; k++) {
    const p = (u: number, v: number): number[] => {
      const a = Math.PI * u, r = 9 * Math.cos(v * Math.PI * 0.42);
      return [Math.cos(a) * r, 1.1 + Math.sin(a) * r * 1.02, 4.5 - Math.sin(v * Math.PI * 0.42) * 10.5];
    };
    b.add(quad(p(i / N, k / M), p((i + 1) / N, k / M), p((i + 1) / N, (k + 1) / M), p(i / N, (k + 1) / M), i % 2 ? 0xe9e2cc : 0xd6cdb4));
  }
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI, c = ((i + 1) / N) * Math.PI;
    b.add(rod(Math.cos(a) * 9.1, 1.1 + Math.sin(a) * 9.3, 4.6, Math.cos(c) * 9.1, 1.1 + Math.sin(c) * 9.3, 4.6, 0.3, 0x2f6b8c));
  }
  b.lights.push(box(12, 0.12, 0.3, 0, 1.12, 5.2, 0xffffff));
  b.sign('MUSZLA KONCERTOWA', 9, 0, 0.55, 5.52);
  const cx = -10512, cz = (BANDSHELL.z0 + BANDSHELL.z1) / 2;
  for (let r = 0; r < 9; r++) for (const s of [-1, 1]) {
    const z = 15 + r * 3.4;
    b.box(14, 0.08, 0.45, s * 9, 0.45, z, 0x8a5a30);
    b.box(14, 0.4, 0.07, s * 9, 0.6, z + 0.26, 0x8a5a30);
    for (const k of [-6, 0, 6]) b.box(0.1, 0.45, 0.4, s * 9 + k, 0, z, 0x2f3437);
    solid(cx - z, cz + s * 9, 0.7, 14);
  }
  b.place(at(cx, cz), cx, Y, cz, -Math.PI / 2);
  solid(cx, cz, 11, 18);
}

/** Rynek: kościół z wieżą, studnia i kramy. */
function market(b: Local, at: At, solid: Solid, collision: CollisionWorld): void {
  const cx = (MARKET.x0 + MARKET.x1) / 2, cz = (MARKET.z0 + MARKET.z1) / 2;
  // kościół z cegły, prezbiterium na wschód
  const c = new Local(71);
  const brick = 0xb8654c, stone = 0xcabfa6;
  c.box(14, 11, 28, 0, 0, 0, brick);
  c.box(14.3, 1, 28.3, 0, 0, 0, stone);
  c.add(...roof(29.4, 8.5, 15.6, 11, 0x7a3a2c, brick).map((g) => g.rotateY(Math.PI / 2)));
  c.box(7, 25, 7, 0, 0, 16, brick);
  for (const y of [11, 18.5, 24.6]) c.box(7.5, 0.5, 7.5, 0, y, 16, stone);
  c.add(paint(new THREE.ConeGeometry(5.2, 13, 4).rotateY(Math.PI / 4).translate(0, 31.6, 16), 0x54706a), rod(0, 38, 16, 0, 40.6, 16, 0.08, 0xc9a24a), rod(-0.7, 39.8, 16, 0.7, 39.8, 16, 0.08, 0xc9a24a));
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) {
    c.box(0.9, 8.5, 0.9, s * 7.3, 0, -11.5 + i * 5.6, stone);
    if (i < 4) c.window(1.3, 5, -8.7 + i * 5.6, 5.6, s < 0 ? 2 : 3, 7, stone);
  }
  for (const s of [0, 1, 2, 3]) if (s !== 1) c.window(1.4, 3, s === 0 ? 0 : 16, 21.6, s, s === 0 ? 19.5 : 3.5, stone);
  c.add(cyl(1.5, 1.5, 0.2, 0, 0, 0, 0xf0ead8, 24).rotateX(Math.PI / 2).translate(0, 14.6, 19.45), rod(0, 14.6, 19.8, 0, 15.6, 19.8, 0.06, 0x22262a), rod(0, 14.6, 19.8, 0.7, 14.6, 19.8, 0.06, 0x22262a));
  c.box(3, 4.4, 0.4, 0, 0.6, 19.5, stone);
  c.box(2.2, 3.8, 0.5, 0, 0.6, 19.55, 0x4a3224);
  for (let i = 0; i < 3; i++) c.box(5 + i, 0.2, 0.6, 0, 0.4 - i * 0.2, 20 + i * 0.6, stone);
  const kx = cx + 26;
  c.place(at(kx, cz), kx, Y, cz, -Math.PI / 2);
  solid(kx, cz, 28, 14);
  solid(kx - 16, cz, 7.2, 7.2);

  // studnia i kramy z daszkami
  const m = new Local(72);
  m.add(cyl(1.5, 1.6, 1, 0, 0, 0, stone, 16), cyl(1.2, 1.2, 0.05, 0, 0.9, 0, 0x24343a, 16));
  for (const s of [-1, 1]) m.box(0.16, 2.6, 0.16, s * 1.3, 0.9, 0, 0x6a4a30);
  m.add(...roof(3.6, 1, 2.6, 3.4, 0x8a3f30, 0x6a4a30));
  collision.addCircle(cx - 26, cz, 1.8, GROUND);
  for (let i = 0; i < 10; i++) {
    const x = -16 + (i % 5) * 9, z = i < 5 ? -46 : 46;
    const col = TRIM[i % TRIM.length];
    for (const sx of [-1.7, 1.7]) for (const sz of [-1, 1]) m.box(0.09, 2.5, 0.09, x + sx, 0, z + sz, 0x6a4a30);
    m.add(...roof(4.2, 0.8, 2.8, 2.45, col, WHITE, x, z));
    m.box(3.5, 0.9, 1.1, x, 0, z, 0x8a5a30);
    for (let k = 0; k < 12; k++) m.add(paint(new THREE.IcosahedronGeometry(0.17, 1).translate(x - 1.5 + (k % 6) * 0.6, 1.0, z - 0.25 + Math.floor(k / 6) * 0.5), m.pick([0xd8702f, 0xc0463a, 0xd9a83b, 0x4d8a5a, 0x7a3a5a])));
    solid(cx - 26 + x + 26, cz + z, 3.6, 1.6);
  }
  // kramy liczone od środka rynku, studnia przesunięta ku ulicy
  const wellParts = m.parts.splice(0, 7);
  for (const g of wellParts) m.parts.push(g.translate(-26, 0, 0));
  m.place(at(cx, cz), cx, Y, cz, 0);
}

/** Wesołe miasteczko: diabelski młyn, karuzela łańcuchowa, budki i girlandy. */
function funfair(b: Local, at: At, solid: Solid, mat: THREE.Material, lampMat: THREE.Material, group: THREE.Group, glowAt: number[]): (t: number) => void {
  const cx = (FUNFAIR.x0 + FUNFAIR.x1) / 2, cz = (FUNFAIR.z0 + FUNFAIR.z1) / 2;
  // stojak młyna: koło w płaszczyźnie YZ, więc od morza widać je w całości
  const R = 17, hub = 20.5, wx = 18, wz = -26;
  for (const s of [-1, 1]) {
    for (const k of [-1, 1]) b.add(rod(wx + s * 2.2, hub, wz, wx + s * 3.6, 0, wz + k * 10, 0.32, WHITE));
    b.add(rod(wx + s * 3, 8, wz - 6, wx + s * 3, 8, wz + 6, 0.18, WHITE));
  }
  b.box(9, 0.8, 12, wx, 0, wz, 0x7a5a3c);
  b.box(2.4, 2.6, 2.4, wx - 6.5, 0, wz + 4, 0xc0463a);
  b.sign('DIABELSKI MŁYN', 6, 0, 0, 0);
  b.signs[b.signs.length - 1].rotateY(-Math.PI / 2).translate(wx - 7.8, 3.4, wz + 4);
  // karuzela: podstawa i słup
  const kx = -22, kz = -34;
  b.add(cyl(6.5, 6.8, 0.6, kx, 0, kz, 0x7a5a3c, 28), cyl(1, 1.2, 8, kx, 0.4, kz, 0xc0463a, 16));
  // strzelnica, wata cukrowa, kasa, autodrom
  const booth = (x: number, z: number, text: string, col: number): void => {
    b.box(6, 2.8, 3.4, x, 0, z, WHITE);
    b.box(5, 1.2, 0.12, x, 1.2, z + 1.72, 0x2a3138);
    b.add(...roof(6.8, 1.2, 4.4, 2.8, col, WHITE, x, z));
    b.awning(6.4, x, 2.7, z + 1.72, col);
    b.sign(text, 5, x, 3.35, z + 2.35);
    b.lights.push(box(4.4, 0.1, 0.2, x, 2.45, z + 1.9, 0xffffff));
    solid(cx + x, cz + z, 6, 3.4);
  };
  booth(-34, 30, 'STRZELNICA', 0x3f7a58);
  booth(-22, 30, 'WATA CUKROWA', 0xd87a9a);
  booth(-10, 30, 'KASA', 0xd9a83b);
  booth(2, 30, 'LODY', 0x2f6b8c);
  // autodrom pod dachem
  const ax = 24, az = 34;
  b.box(26, 0.5, 18, ax, 0, az, 0x4a4844);
  for (const sx of [-1, 0, 1]) for (const sz of [-1, 1]) b.add(cyl(0.16, 0.16, 4.4, ax + sx * 12.4, 0.4, az + sz * 8.4, WHITE, 8));
  b.box(27, 0.4, 19, ax, 4.7, az, 0xc0463a);
  for (let i = 0; i < 14; i++) b.box(1.9, 0.7, 0.14, ax - 12.4 + i * 1.92, 4.3, az - 9.55, i % 2 ? WHITE : 0x2f6b8c);
  for (let i = 0; i < 7; i++) {
    const x = ax - 10 + ((i * 41) % 20), z = az - 6 + ((i * 23) % 12);
    b.box(1.2, 0.5, 1.9, x, 0.55, z, TRIM[i % 5]);
    b.box(1.35, 0.22, 2.1, x, 0.55, z, 0x22262a);
    b.box(0.9, 0.5, 0.3, x, 1, z + 0.5, 0x22262a);
    b.add(rod(x, 1, z + 0.8, x, 4.6, z + 0.8, 0.025, 0x55595c));
  }
  b.sign('AUTODROM', 9, 0, 0, 0);
  b.signs[b.signs.length - 1].rotateY(Math.PI).translate(ax, 5.6, az - 9.6);
  solid(cx + ax, cz + az, 26, 18);
  // girlandy żarówek na słupach
  for (let i = 0; i < 6; i++) {
    const z = -60 + i * 24;
    for (const x of [-46, -6]) {
      b.add(cyl(0.07, 0.1, 5.2, x, 0, z, 0x6a4a30, 6));
      solid(cx + x, cz + z, 0.3, 0.3);
    }
    let last: number[] | null = null;
    for (let k = 0; k <= 16; k++) {
      const u = k / 16, p = [-46 + 40 * u, 5.1 - Math.sin(u * Math.PI) * 1.1, z];
      if (last) b.add(rod(last[0], last[1], z, p[0], p[1], z, 0.018, 0x22262a));
      if (k % 2) {
        b.lights.push(new THREE.IcosahedronGeometry(0.13, 0).translate(p[0], p[1] - 0.16, z));
        if (k % 4 === 1) glowAt.push(cx + p[0], Y + p[1] - 0.16, cz + z);
      }
      last = p;
    }
  }
  b.place(at(cx, cz), cx, Y, cz, 0);
  solid(cx + wx, cz + wz, 9, 21);
  solid(cx + wx - 6.5, cz + wz + 4, 2.6, 2.6);
  solid(cx + kx, cz + kz, 13, 13);

  // ruchome koło
  const wheel = new THREE.Group();
  wheel.position.set(cx + wx, Y + hub, cz + wz);
  const parts: Geo[] = [cyl(0.7, 0.7, 5, 0, -2.5, 0, 0x55595c, 14).rotateZ(Math.PI / 2)];
  const bulbs: Geo[] = [];
  const SPOKES = 14;
  for (const s of [-1, 1]) for (let i = 0; i < SPOKES * 2; i++) {
    const a = (i / (SPOKES * 2)) * Math.PI * 2, c = ((i + 1) / (SPOKES * 2)) * Math.PI * 2;
    for (const r of [R, R * 0.62]) parts.push(rod(s * 1.5, Math.sin(a) * r, Math.cos(a) * r, s * 1.5, Math.sin(c) * r, Math.cos(c) * r, r === R ? 0.14 : 0.08, r === R ? 0xc0463a : WHITE));
    if (i % 2 === 0) parts.push(rod(s * 1.5, 0, 0, s * 1.5, Math.sin(a) * R, Math.cos(a) * R, 0.08, WHITE));
    bulbs.push(new THREE.IcosahedronGeometry(0.2, 0).translate(s * 1.75, Math.sin(a) * R, Math.cos(a) * R));
  }
  for (let i = 0; i < SPOKES; i++) {
    const a = (i / SPOKES) * Math.PI * 2;
    parts.push(rod(-1.5, Math.sin(a) * R, Math.cos(a) * R, 1.5, Math.sin(a) * R, Math.cos(a) * R, 0.09, 0x55595c));
  }
  wheel.add(new THREE.Mesh(merged(parts), mat), new THREE.Mesh(merged(bulbs.map((g) => { g.deleteAttribute('uv'); return g; })), lampMat));
  const cabin = merged([
    box(1.9, 0.9, 1.5, 0, -2.1, 0, 0xffffff), box(2, 0.12, 1.6, 0, -0.35, 0, 0xffffff), box(1.7, 0.1, 1.3, 0, -1.15, 0, 0x6a4a30),
    ...[-1, 1].flatMap((sx) => [-1, 1].map((sz) => rod(sx * 0.9, -1.3, sz * 0.7, sx * 0.9, -0.3, sz * 0.7, 0.04, WHITE))), rod(0, -0.3, 0, 0, 0, 0, 0.06, 0x55595c),
  ]);
  const cabins = new THREE.InstancedMesh(cabin, mat, SPOKES);
  cabins.frustumCulled = false;
  const col = new THREE.Color();
  for (let i = 0; i < SPOKES; i++) cabins.setColorAt(i, col.setHex(TRIM[i % TRIM.length]));
  // karuzela łańcuchowa: krzesełka odchylone na zewnątrz
  const spin = new THREE.Group();
  spin.position.set(cx + kx, Y + 8, cz + kz);
  const cp: Geo[] = [paint(new THREE.ConeGeometry(6.6, 2.4, 20).translate(0, 1.6, 0), 0xd9a83b), cyl(6.6, 6.6, 0.5, 0, 0, 0, 0xc0463a, 20), paint(new THREE.SphereGeometry(0.4, 10, 8).translate(0, 3.1, 0), WHITE)];
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2, x = Math.cos(a), z = Math.sin(a);
    cp.push(rod(x * 6, 0, z * 6, x * 8.4, -4.6, z * 8.4, 0.03, 0x55595c), box(0.7, 0.1, 0.6, x * 8.4, -4.7, z * 8.4, TRIM[i % 5]), box(0.7, 0.55, 0.08, x * 8.65, -4.65, z * 8.65, TRIM[i % 5]));
  }
  spin.add(new THREE.Mesh(merged(cp), mat));
  group.add(wheel, cabins, spin);

  const m = new THREE.Matrix4();
  return (t) => {
    const w = t * 0.11;
    wheel.rotation.x = -w;
    for (let i = 0; i < SPOKES; i++) {
      const a = (i / SPOKES) * Math.PI * 2 + w;
      cabins.setMatrixAt(i, m.makeTranslation(cx + wx, Y + hub + Math.sin(a) * R, cz + wz + Math.cos(a) * R));
    }
    cabins.instanceMatrix.needsUpdate = true;
    spin.rotation.y = t * 0.9;
  };
}

/** Port rybacki: kutry wyciągnięte na piasek, szopy, wędzarnia, sieci i falochron. */
function port(b: Local, at: At, solid: Solid): void {
  const cx = (PORT.x0 + PORT.x1) / 2, cz = (PORT.z0 + PORT.z1) / 2;
  const ground = (x: number): number => Math.min(RESORT_Y, SEA_Y + Math.max(0, cx + x + 10700) * (2 / 75)) - Y;
  const boat = (x: number, z: number, y: number, hex: number, tilt: number): Geo[] => [
    hull(10.5, 3.8, 1.9, hex, 0x8a6a44), box(2.6, 2.1, 2.3, -1.6, 1.3, 0, WHITE), box(3, 0.16, 2.7, -1.6, 3.4, 0, hex), box(0.06, 0.8, 1.7, -0.28, 2.2, 0, 0x2a3138),
    rod(1.2, 1, 0, 1.2, 6.4, 0, 0.09, 0x6a4a30), rod(1.2, 5.6, 0, -4.4, 2.2, 0, 0.03, 0x33383c), rod(1.2, 6.3, 0, 5, 2.1, 0, 0.03, 0x33383c), rod(1.2, 2.6, 0, 4, 4.4, 0, 0.06, 0x6a4a30),
    ...[0, 1, 2].map((i) => box(0.7, 0.4, 0.5, 2.4 + i * 0.5, 0.9 + (i % 2) * 0.35, i * 0.5 - 0.5, 0x3f7a8a)),
  ].map((g) => g.rotateX(tilt).rotateY(0.06 * (z % 5)).translate(x, y, z));
  const paints = [0x2f6b8c, 0x3f7a58, 0xc0463a, 0x2b4a6a, 0xd9a83b, 0x8a3f30];
  for (let i = 0; i < 6; i++) {
    const z = -46 + i * 17;
    b.add(...boat(-13, z, ground(-13) - 0.25, paints[i], i % 2 ? 0.12 : -0.1));
    for (const k of [-3, 1.5]) b.add(rod(-13 + k, ground(-13) + 0.02, z - 2, -13 + k, ground(-13) + 0.02, z + 2, 0.14, 0x6a4a30));
    solid(cx - 13, cz + z, 10.5, 3.6);
  }
  // szopy z numerami i wędzarnia
  for (let i = 0; i < 5; i++) {
    const z = -48 + i * 15, y = ground(18), c = [0x5a4632, 0x6a5238, 0x4d4236][i % 3];
    b.box(7, 3.1, 8, 18, y - 0.2, z, c);
    for (let k = 0; k < 8; k++) b.box(0.05, 3, 0.09, 14.47, y - 0.1, z - 3.6 + k, 0x3a2f24);
    b.add(...roof(8.4, 1.9, 9, y + 2.9, 0x3f3a36, c, 18, z));
    b.box(0.1, 2.3, 2.4, 14.44, y, z, 0x2f6b8c);
    solid(cx + 18, cz + z, 7, 8);
  }
  b.box(4, 5.4, 4, 20, ground(20), 30, 0x8a4a38);
  b.add(cyl(0.5, 0.7, 3.4, 20, ground(20) + 5.3, 30, 0x7a4032, 10));
  b.sign('WĘDZARNIA · RYBY PROSTO Z KUTRA', 7, 0, 0, 0);
  b.signs[b.signs.length - 1].rotateY(-Math.PI / 2).translate(17.94, ground(20) + 3.6, 30);
  solid(cx + 20, cz + 30, 4, 4);
  // sieci na żerdziach
  for (let r = 0; r < 3; r++) {
    const x = 2 + r * 4, y = ground(x);
    for (let k = 0; k < 4; k++) b.box(0.12, 2.3, 0.12, x, y, 38 + k * 4, 0x6a4a30);
    for (let k = 0; k < 3; k++) for (let n = 0; n < 7; n++) b.add(rod(x, y + 2.2, 38 + k * 4 + n * 0.57, x, y + 0.5 + Math.sin(n) * 0.2, 38 + k * 4 + n * 0.57 + 0.3, 0.018, 0x4a6a5a));
    b.add(rod(x, y + 2.2, 38, x, y + 2.2, 50, 0.05, 0x6a4a30));
  }
  b.place(at(cx, cz), cx, Y, cz, 0);

  // falochron z głazów i kutry na kotwicy za nim
  const s = new Local(91);
  for (let i = 0; i < 190; i++) {
    const u = i / 190, along = u * 150, bend = Math.max(0, along - 105);
    const x = -10698 - Math.min(105, along) - bend * 0.35 + (s.rnd() - 0.5) * 4.5, z = 1545 + bend * 0.95 + (s.rnd() - 0.5) * 5;
    const r = 1.1 + s.rnd() * 1.1;
    s.add(paint(new THREE.IcosahedronGeometry(r, 0).rotateY(i).rotateX(i * 1.7).scale(1.2, 0.85, 1).translate(x, SEA_Y - 0.5 + s.rnd() * 1.3, z), s.pick([0x7f7a70, 0x8f897c, 0x6f6b64])));
  }
  s.add(cyl(0.9, 1.2, 5, -10819, SEA_Y + 0.4, 1588, 0x3f7a58, 14), cyl(1.2, 1.2, 0.3, -10819, SEA_Y + 5.4, 1588, WHITE, 14), cyl(0.5, 0.5, 1, -10819, SEA_Y + 5.7, 1588, 0x2f5a44, 10));
  s.add(...boat(-10748, 1580, SEA_Y - 0.6, 0x2f6b8c, 0.02), ...boat(-10775, 1600, SEA_Y - 0.6, 0xc0463a, -0.02), ...boat(-10738, 1622, SEA_Y - 0.6, 0x3f7a58, 0.03));
  const block = at(-10700, 1600);
  block.solid.push(...s.parts);
  solid(-10751, 1545, 106, 6);
  solid(-10809, 1566, 18, 44);
}
