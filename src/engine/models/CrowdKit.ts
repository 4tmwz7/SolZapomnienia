/**
 * CrowdKit.ts — lekcy, instancjonowani przechodnie i plażowicze.
 *
 * Jedna geometria na płeć (ok. 1,9 tys. trójkątów), a powyżej `FAR_AT` metrów uproszczona (ok. 330);
 * najwyżej cztery draw calle na tłum + cień pod stopami.
 * Chód, siedzenie, leżenie, pływanie i machanie liczy vertex shader: stawy (biodra, kolana,
 * barki, łokcie) obracają się według numeru części zapisanego w wierzchołku. Kolory skóry,
 * ubrania, włosów i nakrycia głowy są atrybutami instancji.
 */

import * as THREE from 'three';
import { cullInstances, instancesChanged } from '../InstanceCulling';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { applyAtmosphere } from '../Shaders';

export const CROWD_STAND = 0;
export const CROWD_WALK = 1;
export const CROWD_RUN = 2;
export const CROWD_SIT = 3;
export const CROWD_LIE = 4;
export const CROWD_SWIM = 5;
export const CROWD_PLAY = 6;
export const CROWD_WAVE = 7;
export const CROWD_SIT_GROUND = 8;
export const CROWD_PADDLE = 9;
export const CROWD_PICK = 10;
export const CROWD_DRILL = 11;
export const CROWD_PUSH = 12;
export const CROWD_SHOVEL = 13;
export const CROWD_POINT = 14;
export const CROWD_KNEEL = 15;

export interface CrowdLook {
  female: boolean;
  skin: number;
  top: number;
  bottom: number;
  hair: number;
  hat: number;
  /** 0 = gołe ramiona, 1 = krótki rękaw, 2 = długi. */
  sleeves: number;
  /** 0 = gołe nogi (kąpielówki), 1 = szorty, 2 = długie spodnie, 3 = spódnica. */
  legs: number;
  hasHat: boolean;
  /** Bose stopy. */
  barefoot: boolean;
}

export interface Crowd {
  group: THREE.Group;
  /** Ustawia wygląd i animację postaci `i`. */
  dress(i: number, look: CrowdLook, mode: number, phase: number, speed?: number): void;
  setMode(i: number, mode: number, speed?: number): void;
  place(i: number, x: number, y: number, z: number, ry: number, scale?: number): void;
  hide(i: number): void;
  /** Wysyła zmienione macierze do GPU. */
  commit(): void;
  /** Czas animacji (wspólny dla wszystkich tłumów). */
  tick(t: number): void;
  setBounds(x: number, y: number, z: number, r: number): void;
  dispose(): void;
}

const SKINS = [0xd8a888, 0xc9936f, 0xe2b79a, 0xb98260, 0xcf9d7c];
const HAIRS = [0x2a1d15, 0x4a3220, 0x6e4c2a, 0x9a7a45, 0x17130f, 0x8a8782, 0x5a2d1a];
const COATS = [0x4a5a72, 0x7a3f36, 0x56644a, 0x8a7a62, 0x3c3c44, 0xa88a4a, 0x6b4a5e, 0x3f6470];
const SUMMER = [0xc0463a, 0x2f6b8c, 0xd9a83b, 0x4d8a5a, 0xe6e0cf, 0x8a4a7a, 0x2d4a6e, 0xd97a4a, 0x5aa0a0];
const DARK = [0x25262c, 0x3b3f4a, 0x4a3f34, 0x2f3b55, 0x5a5046];

const pick = <T>(list: readonly T[], r: number): T => list[Math.min(list.length - 1, Math.floor(r * list.length))];

/** Wygląd mieszkańca miasta (kurtki, długie spodnie, spódnice). */
export function cityLook(rnd: () => number): CrowdLook {
  const female = rnd() < 0.48;
  return {
    female,
    skin: pick(SKINS, rnd()),
    top: pick(COATS, rnd()),
    bottom: pick(DARK, rnd()),
    hair: pick(HAIRS, rnd()),
    hat: pick([0x2f2f35, 0x5a4632, 0x6e2f2a, 0x3d4a3a], rnd()),
    sleeves: 2,
    legs: female && rnd() < 0.7 ? 3 : 2,
    hasHat: rnd() < 0.24,
    barefoot: false,
  };
}

const DRILL_CLOTH = [0x5b6470, 0x6d5b41, 0x4f5a4a, 0x71685a, 0x44505f];
const HELMETS = [0xd9a32c, 0xc9c2ae, 0xb8582a, 0xd9a32c, 0x6f7f86];

/** Górnik: zakurzony drelich, długie spodnie, kask z lampką. */
export function minerLook(rnd: () => number): CrowdLook {
  const cloth = pick(DRILL_CLOTH, rnd());
  return {
    female: false,
    skin: pick([0xb08a6c, 0xa27c60, 0xbd977c, 0x94705a], rnd()),
    top: rnd() < 0.24 ? 0xb9b2a0 : cloth,
    bottom: rnd() < 0.6 ? cloth : pick(DARK, rnd()),
    hair: pick(HAIRS, rnd()),
    hat: pick(HELMETS, rnd()),
    sleeves: rnd() < 0.32 ? 1 : 2,
    legs: 2,
    hasHat: true,
    barefoot: false,
  };
}

/** Kostium kąpielowy: jednoczęściowy albo kąpielówki. */
export function swimLook(rnd: () => number): CrowdLook {
  const female = rnd() < 0.5;
  const suit = pick(SUMMER, rnd());
  const skin = pick(SKINS, rnd());
  return {
    female,
    skin,
    top: female ? suit : skin,
    bottom: suit,
    hair: pick(HAIRS, rnd()),
    hat: pick([0xe8e0c8, 0xc0463a, 0x2f6b8c, 0xd9b75a], rnd()),
    sleeves: 0,
    legs: 0,
    hasHat: rnd() < 0.18,
    barefoot: true,
  };
}

/** Letni spacerowicz: koszulka, szorty albo sukienka. */
export function summerLook(rnd: () => number): CrowdLook {
  const female = rnd() < 0.5;
  const top = pick(SUMMER, rnd());
  return {
    female,
    skin: pick(SKINS, rnd()),
    top,
    bottom: female && rnd() < 0.6 ? top : pick([0xd8d0b8, 0x5a6a80, 0x6b5a44, 0x3b3f4a], rnd()),
    hair: pick(HAIRS, rnd()),
    hat: pick([0xe8e0c8, 0xd9b75a, 0x2f6b8c], rnd()),
    sleeves: rnd() < 0.8 ? 1 : 0,
    legs: female ? 3 : rnd() < 0.55 ? 1 : 2,
    hasHat: rnd() < 0.3,
    barefoot: false,
  };
}

// ── geometria ────────────────────────────────────────────────────────────────
// części: 0 tułów/głowa, 1 udo L, 2 goleń L, 3 udo P, 4 goleń P, 5 ramię L, 6 przedramię L, 7 ramię P, 8 przedramię P
// strefy: 0 skóra, 1 góra, 2 dół, 3 włosy, 4 but, 5 oczy/usta, 6 kapelusz, 7 rękaw, 8 mankiet, 9 nogawka, 10 goleń, 11 spódnica,
// 12 usta, 13 białko oka, 14 ciemniejsze szczegóły góry, 15 poła kurtki, 16 wstążka kapelusza;
// tylko górnicy: 17 lampka na kasku, 20/21 drewno i stal kilofa, 22/23 łopaty, 24/25 wiertarka, 26 świder

function tag(g: THREE.BufferGeometry, part: number, zone: number): THREE.BufferGeometry {
  const n = g.index ? g.toNonIndexed() : g;
  if (n !== g) g.dispose();
  n.deleteAttribute('uv');
  const count = n.getAttribute('position').count;
  const info = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    info[i * 2] = part;
    info[i * 2 + 1] = zone;
  }
  n.setAttribute('aInfo', new THREE.BufferAttribute(info, 2));
  return n;
}

/** Bryła obrotowa z profilu [promień, y], spłaszczona w osi Z. */
function lathe(profile: ReadonlyArray<readonly [number, number]>, seg: number, flat: number): THREE.BufferGeometry {
  const g = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), seg);
  g.scale(1, 1, flat);
  g.computeVertexNormals();
  return g;
}

const ball = (r: number, sx: number, sy: number, sz: number, x: number, y: number, z: number, w = 10, h = 8): THREE.BufferGeometry =>
  new THREE.SphereGeometry(r, w, h).scale(sx, sy, sz).translate(x, y, z);

const bell = (d: number, w: number): number => Math.exp(-(d / w) * (d / w));
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Siatka z wierszy punktów; `wrap` zamyka wiersze w pierścień. */
function sheet(rows: number[][][], wrap: boolean): THREE.BufferGeometry {
  const n = rows[0].length, pos: number[] = [], idx: number[] = [];
  for (const row of rows) for (const p of row) pos.push(p[0], p[1], p[2]);
  for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < (wrap ? n : n - 1); j++) {
    const a = i * n + j, b = i * n + ((j + 1) % n);
    idx.push(a, b, a + n, b, b + n, a + n);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Głowa o tych samych proporcjach co u postaci z bliska, ale w kilkuset trójkątach. */
function crowdHead(female: boolean, add: (g: THREE.BufferGeometry, part: number, zone: number) => void): void {
  const jaw = female ? 0.9 : 1.02;
  // [y, półszerokość, przód, tył, środek z]
  const prof = [
    [1.534, 0.018, 0.03, 0.02, 0.03], [1.545, 0.04 * jaw, 0.06, 0.046, 0.02], [1.565, 0.057 * jaw, 0.079, 0.068, 0.009],
    [1.59, 0.067 * jaw, 0.084, 0.083, 0.004], [1.62, 0.0725, 0.0866, 0.092, 0], [1.66, 0.0758, 0.0888, 0.097, -0.003],
    [1.69, 0.0762, 0.0895, 0.0975, -0.004], [1.722, 0.0697, 0.0818, 0.089, -0.004], [1.75, 0.0496, 0.058, 0.0634, -0.004], [1.768, 0.01, 0.012, 0.012, -0.004],
  ];
  const at = (y: number): number[] => {
    let i = 0;
    while (i < prof.length - 2 && prof[i + 1][0] < y) i++;
    const t = Math.max(0, Math.min(1, (y - prof[i][0]) / (prof[i + 1][0] - prof[i][0])));
    return prof[i].map((v, k) => lerp(v, prof[i + 1][k], t));
  };
  const relief = (x: number, y: number): number => {
    const ax = Math.abs(x);
    const up = Math.max(0, Math.min(1, (1.665 - y) / 0.05));
    let d = (female ? 0.002 : 0.005) * bell(y - 1.667, 0.009) * bell(ax - 0.026, 0.024) - 0.008 * bell(ax - 0.032, 0.018) * bell(y - 1.646, 0.012);
    if (y > 1.603 && y < 1.668) d += (0.004 + 0.018 * up * (female ? 0.85 : 1)) * bell(ax, 0.0115);
    d += 0.0035 * bell(ax - 0.044, 0.018) * bell(y - 1.624, 0.014) + 0.0055 * bell(y - 1.588, 0.009) * bell(ax, 0.021);
    return d - 0.003 * bell(y - 1.5735, 0.006) * bell(ax, 0.017) + 0.005 * bell(y - 1.555, 0.009) * bell(ax, 0.016);
  };
  const skin = (a: number, y: number, off = 0): number[] => {
    const [, hw, df, db, zc] = at(y);
    const s = Math.sin(a), c = Math.cos(a), x = s * hw;
    return [x + s * off, y, zc + c * ((c > 0 ? df : db) + off) + (c > 0.1 ? relief(x, y) * Math.min(1, (c - 0.1) * 4) : 0)];
  };
  const angleOf = (x: number, y: number): number => Math.asin(x / at(y)[1]);
  const cols = 22;
  const turn = (j: number, n: number): number => { const u = (j / n) * 2 - 1; return Math.sign(u) * Math.pow(Math.abs(u), 1.5) * Math.PI; };
  const rows = [1.534, 1.545, 1.557, 1.573, 1.582, 1.592, 1.603, 1.612, 1.624, 1.638, 1.65, 1.662, 1.675, 1.7, 1.722, 1.75, 1.768];
  add(sheet(rows.map((y) => Array.from({ length: cols }, (_, j) => skin(turn(j, cols), y))), true), 0, 0);
  for (const s of [-1, 1]) {
    const e = skin(angleOf(s * 0.0315, 1.6465), 1.6465);
    add(ball(0.0118, 1.05, 0.62, 0.5, e[0], 1.6465, e[2] - 0.001, 8, 6), 0, 13);
    add(ball(0.0056, 1, 1.1, 0.6, e[0], 1.6462, e[2] + 0.0036, 7, 5), 0, 5);
    // brew i górna powieka jako paski na skórze
    const strip = (y0: number, y1: number, x0: number, x1: number, off: number, zone: number): void => {
      const line = (k: number): number[][] => [0, 0.33, 0.66, 1].map((t) => { const x = lerp(x0, x1, t), y = lerp(y0, y1, k) + Math.sin(t * Math.PI) * 0.003 - t * 0.0015; return skin(angleOf(s * x, y), y, off); });
      add(sheet([line(0), line(1)], false), 0, zone);
    };
    strip(1.6625, female ? 1.6655 : 1.6685, 0.013, 0.047, 0.0022, 3);
    strip(1.6515, 1.654, 0.019, 0.044, 0.0062, 5);
    add(ball(0.0215, 0.36, 1.15, 0.72, s * 0.0765, 1.641, -0.008, 7, 6), 0, 0);
  }
  const lip = (y: number, w: number, off: number): number[][] => [-1, -0.5, 0, 0.5, 1].map((t) => { const yy = y - t * t * 0.0012; return skin(angleOf(t * w, yy), yy, off); });
  add(sheet([lip(1.58, 0.016, 0.0006), lip(1.5845, 0.021, 0.0026), lip(1.5882, 0.0235, 0.0008), lip(1.5915, 0.02, 0.0024), lip(1.5955, 0.015, 0.0006)], false), 0, 12);

  // włosy: skorupa od linii włosów po czubek
  const hairline = (a: number): number => {
    const k = Math.abs(a);
    if (female) return k < 0.62 ? 1.712 - k * 0.012 : k < 1.15 ? lerp(1.704, 1.545, (k - 0.62) / 0.53) : 1.535;
    return k < 0.7 ? 1.71 + Math.cos(k * 4) * 0.004 : k < 1.35 ? lerp(1.705, 1.634, (k - 0.7) / 0.65) : k < 1.75 ? lerp(1.634, 1.612, (k - 1.35) / 0.4) : lerp(1.612, 1.566, Math.min(1, (k - 1.75) / 0.8));
  };
  const strands = 24, layers = [0, 0.03, 0.3, 0.55, 0.75, 0.9, 1];
  add(sheet(layers.map((t, i) => Array.from({ length: strands }, (_, j) => {
    const a = ((j / strands) * 2 - 1) * Math.PI, low = hairline(a), y = lerp(low, 1.766, t);
    const body = female ? 0.011 + 0.012 * Math.min(1, Math.max(0, (Math.abs(a) - 0.7) * 1.6)) : 0.009;
    const p = skin(a, Math.max(y, 1.6), i === 0 ? -0.002 : body + Math.sin(a * 11) * 0.0014);
    return [p[0], y + (i ? 0.011 * t : 0), Math.abs(a) > 0.6 ? p[2] : skin(a, Math.max(y, 1.7), i === 0 ? -0.001 : body)[2]];
  })), true), 0, 3);

  // kapelusz: główka z wgnieceniem i wygięte rondo
  const hat = lathe([[0.001, 1.79], [0.05, 1.797], [0.078, 1.803], [0.087, 1.785], [0.0925, 1.725], [0.093, 1.719]], 14, 1.2);
  add(hat.translate(0, 0, -0.006), 0, 6);
  const brim = lathe([[0.09, 1.722], [0.13, 1.717], [0.158, 1.727], [0.16, 1.722], [0.13, 1.711], [0.088, 1.714]], 18, 1.12);
  add(brim.translate(0, 0, -0.004), 0, 6);
  add(lathe([[0.0955, 1.722], [0.0945, 1.742]], 14, 1.19).translate(0, 0, -0.006), 0, 16);
}

/** Kask z daszkiem i lampką zamiast kapelusza. */
function helmet(add: (g: THREE.BufferGeometry, part: number, zone: number) => void, seg: number): void {
  add(lathe([[0.001, 1.806], [0.045, 1.8], [0.082, 1.775], [0.1, 1.735], [0.106, 1.7], [0.132, 1.692], [0.13, 1.686], [0.1, 1.69]], seg, 1.16).translate(0, 0, -0.004), 0, 6);
  add(new THREE.BoxGeometry(0.022, 0.018, 0.2).translate(0, 1.798, -0.01), 0, 6);
  add(new THREE.CylinderGeometry(0.03, 0.026, 0.045, 10).rotateX(Math.PI / 2).translate(0, 1.745, 0.128), 0, 16);
  add(new THREE.CircleGeometry(0.027, 10).translate(0, 1.745, 0.152), 0, 17);
}

/** Narzędzia w prawej dłoni (część 8). Pokazuje się tylko to, które pasuje do ruchu. */
function tools(add: (g: THREE.BufferGeometry, part: number, zone: number) => void, x: number): void {
  const Y = 0.8;
  // kilof: stylisko w przedłużeniu ręki, grot poprzecznie do niego
  add(new THREE.CylinderGeometry(0.017, 0.021, 0.95, 7).translate(0, -0.3, 0).rotateX(-0.22).translate(x, Y, 0), 8, 20);
  const head = new THREE.TorusGeometry(0.42, 0.024, 6, 12, 1.5).rotateZ(Math.PI / 2 - 0.75).rotateY(Math.PI / 2).scale(1, 1, 1);
  add(head.translate(0, -1.13, 0).rotateX(-0.22).translate(x, Y, 0), 8, 21);
  // łopata: trzonek, uchwyt i szufla
  add(new THREE.CylinderGeometry(0.016, 0.018, 1.2, 7).translate(0, -0.25, 0).rotateX(0.35).translate(x, Y, 0), 8, 22);
  add(new THREE.CylinderGeometry(0.115, 0.13, 0.3, 9, 1, true, -1.1, 2.2).translate(0, -0.98, -0.1).rotateX(0.35).translate(x, Y, 0), 8, 23);
  // wiertarka: korpus, uchwyty, długi świder
  add(new THREE.CylinderGeometry(0.075, 0.06, 0.5, 10).translate(-0.12, -0.18, 0.02).translate(x, Y, 0), 8, 24);
  add(new THREE.CylinderGeometry(0.018, 0.018, 0.4, 6).rotateZ(Math.PI / 2).translate(-0.14, 0, 0.02).translate(x, Y, 0), 8, 25);
  add(new THREE.CylinderGeometry(0.016, 0.012, 1.1, 7).translate(-0.12, -0.95, 0.02).translate(x, Y, 0), 8, 26);
}

function figure(female: boolean, miner = false): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, part: number, zone: number): void => {
    parts.push(tag(g, part, zone));
  };
  const sh = female ? 0.165 : 0.195;
  const hipW = female ? 0.165 : 0.145;
  // biodra
  add(lathe([[0.001, 0.8], [hipW * 0.8, 0.83], [hipW, 0.91], [hipW * 0.9, 0.99], [female ? 0.115 : 0.128, 1.06]], 14, 0.68), 0, 2);
  // tułów: talia → klatka → barki
  const chest: Array<[number, number]> = [[female ? 0.115 : 0.128, 1.05], [female ? 0.127 : 0.14, 1.14], [female ? 0.15 : 0.166, 1.24], [sh * 0.94, 1.33], [sh, 1.385], [sh * 0.86, 1.432], [0.092, 1.468], [0.056, 1.492]];
  const FLAT = 0.66;
  add(lathe(chest, 14, FLAT), 0, 1);
  if (female) for (const s of [-1, 1]) add(ball(0.052, 1.05, 0.95, 0.78, s * 0.06, 1.285, 0.062, 9, 7), 0, 1);
  const front = (x: number, y: number, off: number): number[] => {
    let i = 0;
    while (i < chest.length - 2 && chest[i + 1][1] < y) i++;
    const r = lerp(chest[i][0], chest[i + 1][0], Math.max(0, Math.min(1, (y - chest[i][1]) / (chest[i + 1][1] - chest[i][1]))));
    return [x, y, Math.sqrt(Math.max(0, r * r - x * x)) * FLAT + off];
  };
  // poła kurtki poniżej pasa, plisa, klapy i kieszenie: tylko przy ubraniu z rękawami
  add(lathe(female ? [[0.206, 0.85], [0.202, 0.91], [0.18, 0.98], [0.126, 1.062]] : [[0.163, 0.845], [0.166, 0.9], [0.149, 0.98], [0.133, 1.055]], 16, 0.76), 0, 15);
  const plug = (y: number, off: number): number[][] => [-0.009, 0.009].map((x) => front(x, y, off));
  add(sheet([1.06, 1.14, 1.24, 1.33, 1.385].map((y) => plug(y, female && y > 1.22 && y < 1.35 ? 0.006 : 0.004)), false), 0, 14);
  for (const s of [-1, 1]) {
    add(sheet([[0.012, 1.3], [0.05, 1.375], [0.056, 1.42], [0.05, 1.462]].map(([x, y]) => [front(s * x * 0.3, y, 0.012), front(s * (x + 0.018), y, 0.009)]), false), 0, 14);
    add(sheet([1.262, 1.29].map((y) => [front(s * 0.062, y, female ? 0.02 : 0.005), front(s * 0.112, y, 0.006)]), false), 0, 14);
  }
  add(lathe([[0.074, 1.462], [0.075, 1.483], [0.065, 1.495], [0.057, 1.482]], 10, 0.94), 0, 14);
  // szyja i głowa
  add(lathe([[0.062, 1.462], [0.05, 1.5], [0.046, 1.53], [0.05, 1.572]], 10, 1).translate(0, 0, -0.008), 0, 0);
  crowdHead(female, miner ? (g, part, zone) => { if (zone === 6 || zone === 16) g.dispose(); else add(g, part, zone); } : add);
  if (miner) { helmet(add, 14); tools(add, sh + 0.025); }
  // nogi (pivot biodro y=0.9, kolano y=0.49)
  for (const [s, thigh, shin] of [[-1, 1, 2], [1, 3, 4]] as const) {
    const x = s * 0.082;
    add(lathe([[0.001, 0.45], [0.056, 0.47], [0.064, 0.62], [0.083, 0.82], [0.08, 0.9], [0.001, 0.95]], 9, 1).translate(x, 0, 0), thigh, 9);
    add(lathe([[0.001, 0.05], [0.04, 0.075], [0.048, 0.2], [0.061, 0.36], [0.056, 0.49], [0.001, 0.525]], 9, 1).translate(x, 0, 0), shin, 10);
    // but: pięta, śródstopie i nosek
    const sole = (z: number, w: number, h: number): number[][] => Array.from({ length: 8 }, (_, j) => { const a = (j / 8) * Math.PI * 2; return [x + Math.cos(a) * w, Math.max(0.004, h * (0.5 + Math.sin(a) * 0.5)), z]; });
    add(sheet([sole(-0.062, 0.002, 0.04), sole(-0.056, 0.03, 0.09), sole(-0.01, 0.038, 0.098), sole(0.04, 0.041, 0.074), sole(0.1, 0.046, 0.054), sole(0.142, 0.034, 0.042), sole(0.156, 0.004, 0.022)], true), shin, 4);
  }
  // ręce (pivot bark y=1.39, łokieć y=1.11)
  for (const [s, up, fore] of [[-1, 5, 6], [1, 7, 8]] as const) {
    const x = s * (sh + 0.025);
    add(lathe([[0.001, 1.08], [0.037, 1.1], [0.043, 1.22], [0.054, 1.34], [0.05, 1.395], [0.03, 1.43], [0.001, 1.44]], 9, 1).translate(x, 0, 0), up, 7);
    add(lathe([[0.001, 0.858], [0.027, 0.868], [0.031, 0.93], [0.04, 1.04], [0.037, 1.11], [0.001, 1.135]], 8, 1).translate(x, 0, 0), fore, 8);
    // dłoń: śródręcze zwężone do palców i kciuk z przodu
    add(ball(0.036, 0.42, 1.2, 0.95, x, 0.832, 0.002, 8, 6), fore, 0);
    add(ball(0.03, 0.42, 1.25, 0.9, x - s * 0.006, 0.785, 0.008, 8, 5), fore, 0);
    add(ball(0.011, 1, 2.6, 1, 0, 0, 0, 5, 4).rotateX(-0.5).translate(x - s * 0.006, 0.822, 0.036), fore, 0);
  }
  // spódnica (zwinięta, gdy strój jej nie przewiduje)
  add(lathe([[0.215, 0.55], [0.19, 0.72], [hipW + 0.012, 0.93], [female ? 0.12 : 0.132, 1.07]], 16, 0.74), 0, 11);
  const g = mergeGeometries(parts, false)!;
  for (const p of parts) p.dispose();
  g.computeBoundingSphere();
  return g;
}

/** Ta sama postać z daleka: ok. 330 trójkątów, te same stawy i strefy koloru. */
function farFigure(female: boolean, miner = false): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, part: number, zone: number): void => {
    parts.push(tag(g, part, zone));
  };
  const sh = female ? 0.165 : 0.195, hipW = female ? 0.165 : 0.145;
  add(lathe([[0.001, 0.8], [hipW, 0.9], [female ? 0.115 : 0.128, 1.06]], 8, 0.68), 0, 2);
  add(lathe([[female ? 0.115 : 0.128, 1.05], [sh, 1.37], [0.056, 1.49]], 8, 0.66), 0, 1);
  add(lathe(female ? [[0.206, 0.85], [0.126, 1.062]] : [[0.163, 0.845], [0.133, 1.055]], 8, 0.76), 0, 15);
  add(new THREE.CylinderGeometry(0.046, 0.055, 0.11, 5, 1, true).translate(0, 1.52, -0.006), 0, 0);
  add(new THREE.SphereGeometry(1, 8, 6).scale(0.074, 0.115, 0.089).translate(0, 1.65, 0.002), 0, 0);
  add(new THREE.SphereGeometry(1, 8, 5, 0, Math.PI * 2, 0, Math.PI * 0.56).scale(0.086, female ? 0.14 : 0.118, 0.104).rotateX(-0.5).translate(0, 1.66, -0.01), 0, 3);
  if (female) add(new THREE.CylinderGeometry(0.086, 0.094, 0.13, 8, 1, true, Math.PI * 0.42, Math.PI * 1.16).translate(0, 1.6, -0.004), 0, 3);
  if (miner) { helmet(add, 8); tools(add, sh + 0.025); }
  else add(lathe([[0.001, 1.8], [0.086, 1.795], [0.093, 1.722], [0.16, 1.72]], 9, 1.15), 0, 6);
  for (const [s, thigh, shin] of [[-1, 1, 2], [1, 3, 4]] as const) {
    const x = s * 0.082;
    add(lathe([[0.056, 0.47], [0.08, 0.82], [0.06, 0.93]], 6, 1).translate(x, 0, 0), thigh, 9);
    add(lathe([[0.042, 0.07], [0.06, 0.36], [0.056, 0.5]], 6, 1).translate(x, 0, 0), shin, 10);
    add(new THREE.BoxGeometry(0.078, 0.075, 0.2).translate(x, 0.04, 0.045), shin, 4);
  }
  for (const [s, up, fore] of [[-1, 5, 6], [1, 7, 8]] as const) {
    const x = s * (sh + 0.025);
    add(lathe([[0.037, 1.09], [0.052, 1.33], [0.046, 1.41], [0.001, 1.43]], 6, 1).translate(x, 0, 0), up, 7);
    add(lathe([[0.027, 0.865], [0.037, 1.12]], 6, 1).translate(x, 0, 0), fore, 8);
    add(new THREE.BoxGeometry(0.03, 0.12, 0.062).translate(x, 0.81, 0.004), fore, 0);
  }
  add(lathe([[0.215, 0.55], [hipW + 0.012, 0.93], [female ? 0.12 : 0.132, 1.07]], 8, 0.74), 0, 11);
  const g = mergeGeometries(parts, false)!;
  for (const p of parts) p.dispose();
  g.computeBoundingSphere();
  return g;
}

/** Nieruchoma postać z kolorami w wierzchołkach (kolejka przy straganie); przód to +Z. */
export function standingFigure(female: boolean, o: { skin: number; top: number; bottom: number; hair: number; hat: number; hasHat: boolean }): THREE.BufferGeometry {
  const g = farFigure(female), info = g.getAttribute('aInfo'), pos = g.getAttribute('position'), col = new Float32Array(pos.count * 3);
  const tint = [o.skin, o.top, o.bottom, o.hair, 0x241e1a, 0x241e1a, o.hat, o.top, o.top, o.bottom, female ? o.skin : o.bottom, o.bottom, 0, 0, 0, o.top];
  for (let i = 0; i < pos.count; i++) {
    const zone = info.getY(i);
    if (zone === 6 && !o.hasHat) pos.setXYZ(i, 0, 1.6, 0);
    if (zone === 11 && !female) pos.setXYZ(i, 0, 0.95, 0);
    if (zone === 7 || zone === 8 || (zone === 0 && info.getX(i) > 4)) pos.setX(i, pos.getX(i) * (1 + 0.16 * (1.42 - pos.getY(i))));
    C.setHex(tint[zone]);
    col.set([C.r, C.g, C.b], i * 3);
  }
  g.deleteAttribute('aInfo');
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

/** Od tej odległości (m) przechodnia rysuje model uproszczony. */
const FAR_AT = 24;

let cache: { male: THREE.BufferGeometry; female: THREE.BufferGeometry; farMale: THREE.BufferGeometry; farFemale: THREE.BufferGeometry; blob: THREE.BufferGeometry; material: THREE.MeshStandardMaterial; blobMat: THREE.Material } | null = null;
const uTime = { value: 0 };

const VERTEX_HEAD = /* glsl */ `
attribute vec2 aInfo;
attribute vec3 iSkin;
attribute vec3 iTop;
attribute vec3 iBot;
attribute vec3 iHair;
attribute vec3 iHat;
attribute vec4 iStyle;
attribute vec3 iAnim;
uniform float uCrowdTime;
varying vec3 vCrowd;

vec3 crowdRotX(vec3 p, float a, float py, float pz) {
  float c = cos(a), s = sin(a);
  p.y -= py; p.z -= pz;
  return vec3(p.x, c * p.y - s * p.z + py, s * p.y + c * p.z + pz);
}
vec3 crowdRotZ(vec3 p, float a, float px, float py) {
  float c = cos(a), s = sin(a);
  p.x -= px; p.y -= py;
  return vec3(c * p.x - s * p.y + px, s * p.x + c * p.y + py, p.z);
}

// dodatni kąt wokół X przenosi stopę/dłoń do tyłu (-Z), ujemny do przodu
void crowdPose(inout vec3 p, inout vec3 n) {
  float part = floor(aInfo.x + 0.5);
  float zone = floor(aInfo.y + 0.5);
  float mode = floor(iAnim.x + 0.5);
  float ph = iAnim.y;
  float t = uCrowdTime;
  float w = t * iAnim.z + ph;

  if ((zone == 6.0 || zone == 16.0) && iStyle.z < 0.5) p = vec3(0.0, 1.6, 0.0);
  if (zone == 11.0 && abs(iStyle.y - 3.0) > 0.5) p = vec3(0.0, 0.95, 0.0);

  // narzędzie innego ruchu chowa się w dłoni
  if (zone >= 20.0) {
    float want = zone < 22.0 ? 10.0 : zone < 24.0 ? 13.0 : 11.0;
    if (abs(mode - want) > 0.5) p = vec3(0.22, 0.8, 0.0);
    else if (zone == 26.0) p.xz += vec2(sin(t * 47.0), cos(t * 53.0)) * 0.006;
  }

  if (zone == 14.0 && iStyle.x < 0.5) p = vec3(0.0, 1.3, 0.0);
  if (zone == 15.0 && iStyle.x < 1.5) p = vec3(0.0, 1.0, 0.0);

  float isLeg = step(0.5, part) * step(part, 4.5);
  float isArm = step(4.5, part);
  float side = (part == 1.0 || part == 2.0 || part == 5.0 || part == 6.0) ? -1.0 : 1.0;
  bool lower = part == 2.0 || part == 4.0 || part == 6.0 || part == 8.0;

  float hip = 0.0, knee = 0.0, arm = 0.0, elbow = 0.0, spread = 0.07;
  float bob = 0.0;
  float lean = 0.0;

  if (mode == 1.0 || mode == 2.0) {
    float run = mode == 2.0 ? 1.0 : 0.0;
    float s = sin(w) * side;
    hip = -s * mix(0.48, 0.85, run);
    knee = max(0.0, sin(w * 1.0 + (side > 0.0 ? 0.0 : 3.14159) + 1.6)) * mix(0.75, 1.35, run) + 0.05;
    arm = s * mix(0.4, 0.75, run);
    elbow = -mix(0.22, 1.35, run) - max(0.0, -s) * 0.25;
    bob = abs(cos(w)) * mix(0.028, 0.07, run) - 0.02;
    lean = run * 0.16;
  } else if (mode == 3.0 || mode == 9.0) {
    hip = -1.45;
    knee = mode == 9.0 ? 0.35 : 1.35;
    arm = -0.35; elbow = -0.75;
    if (mode == 9.0) { arm = -0.95 + sin(w + side * 1.57) * 0.45; elbow = -0.55 + cos(w + side * 1.57) * 0.3; }
    else { arm += sin(t * 0.7 + ph + side) * 0.06; }
  } else if (mode == 8.0) {
    hip = -1.75 + side * 0.12;
    knee = 2.15;
    arm = -0.85 + sin(t * 2.3 + ph + side * 1.9) * 0.3;
    elbow = -0.6 + cos(t * 2.3 + ph + side) * 0.25;
    lean = 0.34;
  } else if (mode == 4.0) {
    hip = side * 0.015;
    knee = side > 0.0 && fract(ph) > 0.5 ? 0.0 : 0.02;
    spread = 0.16;
    arm = 0.02;
  } else if (mode == 5.0) {
    hip = sin(w * 2.0 + side * 1.57) * 0.28;
    knee = 0.25;
    // kraul: cała ręka zatacza koło
    arm = -mod(w + (side > 0.0 ? 3.14159 : 0.0), 6.28318);
    elbow = -0.35;
    spread = 0.14;
  } else if (mode == 6.0) {
    float jump = max(0.0, sin(w));
    bob = jump * 0.34;
    hip = -0.28 * (1.0 - jump) + side * 0.05;
    knee = 0.55 * (1.0 - jump);
    arm = -2.45 - sin(w * 1.0 + side) * 0.35;
    elbow = -0.45;
    spread = 0.22;
  } else if (mode == 10.0) {
    // kilof: powolny zamach nad głowę, szybkie uderzenie, chwila w bezruchu
    float s = fract(w / 6.28318);
    float up = smoothstep(0.02, 0.5, s) * (1.0 - smoothstep(0.58, 0.68, s));
    float hit = smoothstep(0.62, 0.68, s) * (1.0 - smoothstep(0.7, 0.95, s));
    arm = mix(-1.16, -2.45, up);
    elbow = mix(-0.34, -1.0, up);
    spread = mix(-0.27, 0.24, up); // nad głową ten sam kąt rozchylałby dłonie
    lean = mix(0.36, -0.1, up) + hit * 0.05;
    hip = side * 0.26 - lean * 0.2; knee = 0.18 + (side < 0.0 ? 0.12 : 0.0) * (1.0 - up);
    bob = -0.05 - 0.035 * (1.0 - up);
  } else if (mode == 11.0) {
    // wiertarka oparta na ramionach, całe ciało drży
    float shake = sin(t * 61.0 + ph) * 0.012;
    arm = -1.0 + sin(t * 0.8 + ph) * 0.07 + shake;
    elbow = -0.52;
    spread = side > 0.0 ? -0.1 : -0.42;
    lean = 0.2 + shake * 0.5;
    hip = side * 0.32 - 0.08; knee = side < 0.0 ? 0.42 : 0.1;
    bob = -0.07 + shake * 0.3;
  } else if (mode == 12.0) {
    // pchanie wózka: marsz w pochyleniu, ręce wyprostowane przed siebie
    float s = sin(w) * side;
    hip = -s * 0.55 - 0.12;
    knee = max(0.0, sin(w + (side > 0.0 ? 0.0 : 3.14159) + 1.6)) * 0.8 + 0.12;
    arm = -1.62; elbow = -0.16; spread = -0.02;
    lean = 0.42;
    bob = abs(cos(w)) * 0.03 - 0.06;
  } else if (mode == 13.0) {
    // łopata: nabranie nisko, wyrzut w bok i w górę
    float s = fract(w / 6.28318);
    float lift = smoothstep(0.3, 0.55, s) * (1.0 - smoothstep(0.66, 0.95, s));
    arm = mix(-0.5, -1.2, lift) - smoothstep(0.1, 0.28, s) * (1.0 - smoothstep(0.3, 0.5, s)) * 0.25;
    elbow = mix(-0.25, -0.8, lift);
    spread = side > 0.0 ? mix(-0.2, 0.12, lift) : mix(-0.3, -0.5, lift);
    lean = mix(0.62, 0.12, lift);
    hip = side * 0.24 - lean * 0.35; knee = mix(0.55, 0.2, lift);
    bob = mix(-0.11, -0.03, lift);
  } else if (mode == 14.0) {
    arm = side > 0.0 ? -1.45 + sin(t * 0.9 + ph) * 0.12 : 0.1;
    elbow = side > 0.0 ? -0.12 : -1.1;
    spread = side > 0.0 ? 0.12 : 0.25;
  } else if (mode == 15.0) {
    hip = -0.12; knee = 1.75;
    arm = -0.75; elbow = -1.35; spread = -0.3;
    lean = 0.12 + sin(t * 0.5 + ph) * 0.03;
  } else {
    // postój i machanie: oddech, przenoszenie ciężaru
    arm = sin(t * 1.1 + ph) * 0.035;
    elbow = -0.12;
    bob = sin(t * 1.6 + ph) * 0.004;
  }

  if (isArm > 0.5) {
    float px = side * 0.2;
    float wave = mode == 7.0 && side > 0.0 ? 1.0 : 0.0;
    if (lower) {
      float eb = wave > 0.5 ? -0.5 : elbow;
      p = crowdRotX(p, eb, 1.11, 0.0); n = crowdRotX(n, eb, 0.0, 0.0);
      if (wave > 0.5) { float z = sin(t * 6.0 + ph) * 0.45; p = crowdRotZ(p, z, px, 1.11); n = crowdRotZ(n, z, 0.0, 0.0); }
    }
    float a = wave > 0.5 ? -0.25 : arm;
    float sp = wave > 0.5 ? 2.35 : spread;
    p = crowdRotX(p, a, 1.39, 0.0); n = crowdRotX(n, a, 0.0, 0.0);
    p = crowdRotZ(p, side * sp, side * 0.2, 1.39); n = crowdRotZ(n, side * sp, 0.0, 0.0);
  }
  if (isLeg > 0.5) {
    if (lower) { p = crowdRotX(p, knee, 0.49, 0.0); n = crowdRotX(n, knee, 0.0, 0.0); }
    p = crowdRotX(p, hip, 0.9, 0.0); n = crowdRotX(n, hip, 0.0, 0.0);
    if (mode == 4.0) { p = crowdRotZ(p, side * 0.05, side * 0.08, 0.9); }
  }
  if (zone == 11.0 && (mode == 3.0 || mode == 8.0 || mode == 9.0)) {
    // spódnica układa się na udach
    p = crowdRotX(p, -1.25, 0.95, 0.0); n = crowdRotX(n, -1.25, 0.0, 0.0);
  }
  if (isLeg < 0.5 && lean != 0.0) { p = crowdRotX(p, lean, 0.92, 0.0); n = crowdRotX(n, lean, 0.0, 0.0); }
  p.y += bob;

  // całe ciało: siad obniża biodra, leżenie i pływanie kładzie postać
  if (mode == 3.0) p.y -= 0.42;
  if (mode == 8.0 || mode == 9.0) p.y -= 0.79;
  if (mode == 15.0) p.y -= 0.44;
  if (mode == 4.0) {
    p = crowdRotX(p, -1.5708, 0.0, 0.0); n = crowdRotX(n, -1.5708, 0.0, 0.0);
    p.y += 0.12; p.z += 0.9;
  }
  if (mode == 5.0) {
    // głowa uniesiona nad wodę, nogi tuż pod powierzchnią
    if (part == 0.0 && p.y > 1.5) { p = crowdRotX(p, -0.9, 1.52, 0.0); n = crowdRotX(n, -0.9, 0.0, 0.0); }
    float roll = sin(w) * 0.18;
    p = crowdRotX(p, 1.36, 1.2, 0.0); n = crowdRotX(n, 1.36, 0.0, 0.0);
    p.y -= 1.2; p = crowdRotZ(p, roll, 0.0, 0.0); n = crowdRotZ(n, roll, 0.0, 0.0);
    p.y += sin(t * 1.7 + ph) * 0.05 - 0.04;
  }

  vec3 c = iSkin;
  if (zone == 1.0) c = iTop;
  else if (zone == 2.0) c = iBot;
  else if (zone == 3.0) c = iHair;
  else if (zone == 4.0) c = iStyle.w > 0.5 ? iSkin : vec3(0.035, 0.028, 0.024);
  else if (zone == 5.0) c = vec3(0.045, 0.032, 0.026);
  else if (zone == 6.0) c = iHat;
  else if (zone == 7.0) c = iStyle.x > 0.5 ? iTop : iSkin;
  else if (zone == 8.0) c = iStyle.x > 1.5 ? iTop : iSkin;
  else if (zone == 9.0) c = iStyle.y > 0.5 && iStyle.y < 2.5 ? iBot : iSkin;
  else if (zone == 10.0) c = abs(iStyle.y - 2.0) < 0.5 ? iBot : iSkin;
  else if (zone == 11.0) c = iBot;
  else if (zone == 12.0) c = iSkin * vec3(0.86, 0.5, 0.47);
  else if (zone == 13.0) c = vec3(0.78, 0.76, 0.72);
  else if (zone == 14.0) c = iTop * 0.62;
  else if (zone == 15.0) c = iTop * 0.94;
  else if (zone == 16.0) c = iHat * 0.35;
  else if (zone == 17.0) c = vec3(26.0, 21.0, 13.0);
  else if (zone == 20.0 || zone == 22.0) c = vec3(0.23, 0.14, 0.07);
  else if (zone == 24.0) c = vec3(0.4, 0.23, 0.04);
  else if (zone >= 20.0) c = vec3(0.2, 0.21, 0.22);
  vCrowd = c;
}
`;

/** Dokłada do materiału pozy i kolory tłumu. */
function posed(material: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  const base = material.onBeforeCompile.bind(material);
  const baseKey = material.customProgramCacheKey.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    base(shader, renderer);
    shader.uniforms.uCrowdTime = uTime;
    shader.vertexShader = VERTEX_HEAD + shader.vertexShader
      .replace('#include <beginnormal_vertex>', 'vec3 crowdP = position;\n vec3 objectNormal = vec3(normal);\n crowdPose(crowdP, objectNormal);')
      .replace('#include <begin_vertex>', 'vec3 transformed = crowdP;');
    shader.fragmentShader = 'varying vec3 vCrowd;\n' + shader.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb *= vCrowd;');
  };
  material.customProgramCacheKey = () => `${baseKey()}|crowd`;
  return material;
}

function assets(): NonNullable<typeof cache> {
  if (cache) return cache;
  const material = posed(applyAtmosphere(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82, metalness: 0, side: THREE.DoubleSide }), { rim: 0.12 }));

  const blob = new THREE.CircleGeometry(0.34, 12).rotateX(-Math.PI / 2).translate(0, 0.03, 0);
  const blobMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.22, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 });
  minerCache = null;
  cache = { male: figure(false), female: figure(true), farMale: farFigure(false), farFemale: farFigure(true), blob, material, blobMat };
  return cache;
}

let indoorMaterial: THREE.MeshStandardMaterial | null = null;
let minerCache: { near: THREE.BufferGeometry; far: THREE.BufferGeometry } | null = null;

const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
const M = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const P = new THREE.Vector3();
const S = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const C = new THREE.Color();

export interface CrowdOptions {
  /** Mężczyźni w kaskach, z narzędziami. */
  miners?: boolean;
  /** Pod ziemią: materiał bez perspektywy powietrznej, `indoor` może dołożyć własne światło. */
  indoor?: (m: THREE.MeshStandardMaterial) => THREE.MeshStandardMaterial;
}

/** Tłum o stałej pojemności. Wygląd ustawia się raz (`dress`), położenie dowolnie często. */
export function createCrowd(capacity: number, options: CrowdOptions = {}): Crowd {
  const shared = assets();
  if (options.miners) minerCache ??= { near: figure(false, true), far: farFigure(false, true) };
  const a = {
    ...shared,
    male: options.miners ? minerCache!.near : shared.male,
    farMale: options.miners ? minerCache!.far : shared.farMale,
    material: options.indoor ? (indoorMaterial ??= options.indoor(posed(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86, metalness: 0, side: THREE.DoubleSide })))) : shared.material,
  };
  const group = new THREE.Group();
  group.name = 'crowd';
  const make = (src: THREE.BufferGeometry) => {
    const geo = new THREE.BufferGeometry();
    for (const name of ['position', 'normal', 'aInfo']) geo.setAttribute(name, src.getAttribute(name));
    const attr = (name: string, size: number): THREE.InstancedBufferAttribute => {
      const at = new THREE.InstancedBufferAttribute(new Float32Array(capacity * size), size);
      geo.setAttribute(name, at);
      return at;
    };
    const mesh = new THREE.InstancedMesh(geo, a.material, capacity);
    mesh.count = 0;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.matrixAutoUpdate = false;
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    group.add(mesh);
    return {
      mesh, geo,
      skin: attr('iSkin', 3), top: attr('iTop', 3), bot: attr('iBot', 3), hair: attr('iHair', 3), hat: attr('iHat', 3),
      style: attr('iStyle', 4), anim: attr('iAnim', 3),
    };
  };
  const bodies = [make(a.male), make(a.female)];
  const far = [make(a.farMale), make(a.farFemale)];
  const blobs = new THREE.InstancedMesh(a.blob, a.blobMat, capacity);
  blobs.matrixAutoUpdate = false;
  blobs.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
  for (let i = 0; i < capacity; i++) blobs.setMatrixAt(i, ZERO);
  group.add(blobs);

  // odcinanie egzemplarzy przestawia je w buforze, więc trzeba pamiętać, kto gdzie siedzi
  const used = [0, 0];
  const owner = [new Int32Array(capacity), new Int32Array(capacity)];
  bodies.forEach((b, s) => cullInstances(b.mesh, {
    far: { mesh: far[s].mesh, dist: FAR_AT },
    onSwap(p, q) {
      const o = owner[s];
      const i = o[p];
      const j = o[q];
      o[p] = j;
      o[q] = i;
      slot[i] = q;
      slot[j] = p;
    },
  }));

  const slot = new Int32Array(capacity).fill(-1);
  const sex = new Uint8Array(capacity);
  const modes = new Uint8Array(capacity);
  let dirty = false;

  const rgb = (at: THREE.InstancedBufferAttribute, i: number, hex: number): void => {
    C.setHex(hex);
    at.setXYZ(i, C.r, C.g, C.b);
  };

  const setMode = (i: number, mode: number, speed?: number): void => {
    const k = slot[i];
    if (k < 0) return;
    const b = bodies[sex[i]];
    modes[i] = mode;
    b.anim.setX(k, mode);
    if (speed !== undefined) b.anim.setZ(k, speed);
    instancesChanged(b.mesh, used[sex[i]]);
  };

  return {
    group,
    dress(i, look, mode, phase, speed) {
      if (slot[i] < 0) {
        sex[i] = look.female ? 1 : 0;
        slot[i] = used[sex[i]]++;
        owner[sex[i]][slot[i]] = i;
        bodies[sex[i]].mesh.setMatrixAt(slot[i], ZERO);
      }
      const b = bodies[sex[i]];
      const k = slot[i];
      rgb(b.skin, k, look.skin);
      rgb(b.top, k, look.top);
      rgb(b.bot, k, look.bottom);
      rgb(b.hair, k, look.hair);
      rgb(b.hat, k, look.hat);
      b.style.setXYZW(k, look.sleeves, look.legs, look.hasHat ? 1 : 0, look.barefoot ? 1 : 0);
      b.anim.setXYZ(k, mode, phase, speed ?? (mode === CROWD_WALK ? 4.6 : mode === CROWD_RUN ? 9 : 3));
      modes[i] = mode;
      instancesChanged(b.mesh, used[sex[i]]);
    },
    setMode,
    place(i, x, y, z, ry, scale = 1) {
      const k = slot[i];
      if (k < 0) return;
      M.compose(P.set(x, y, z), Q.setFromAxisAngle(UP, ry), S.setScalar(scale));
      const mesh = bodies[sex[i]].mesh;
      mesh.setMatrixAt(k, M);
      instancesChanged(mesh, used[sex[i]]);
      const mode = modes[i];
      blobs.setMatrixAt(i, mode === CROWD_SWIM || mode === CROWD_LIE || mode === CROWD_PADDLE ? ZERO : M);
      dirty = true;
    },
    hide(i) {
      const k = slot[i];
      if (k < 0) return;
      const mesh = bodies[sex[i]].mesh;
      mesh.setMatrixAt(k, ZERO);
      instancesChanged(mesh, used[sex[i]]);
      blobs.setMatrixAt(i, ZERO);
      dirty = true;
    },
    commit() {
      if (!dirty) return;
      dirty = false;
      blobs.instanceMatrix.needsUpdate = true;
    },
    tick(t) {
      uTime.value = t;
    },
    setBounds(x, y, z, r) {
      for (const b of [...bodies, ...far]) b.mesh.boundingSphere!.set(P.set(x, y, z), r);
      blobs.boundingSphere!.set(P.set(x, y, z), r);
    },
    dispose() {
      // geometria bazowa i materiał są wspólne — zwalniamy tylko bufory instancji
      for (const b of [...bodies, ...far]) {
        b.mesh.dispose();
        b.geo.dispose();
      }
      blobs.dispose();
      group.removeFromParent();
    },
  };
}
