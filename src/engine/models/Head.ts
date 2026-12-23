/**
 * Head.ts — głowa postaci jako jedna rzeźbiona siatka.
 *
 * Twarz jest polem wysokości na owalu czaszki: nos, wargi, oczodoły i podbródek są
 * wypchnięte z tej samej powierzchni, więc nic nie jest doklejone. Powieki, brwi, zarost
 * i włosy kładą się na niej z odczytanym odstępem.
 */

import * as THREE from 'three';
import { hashNoise3, mixHex, mulberry32, shadeHex, smoothNoise3, type MeshAccumulator, type SkinWeightFn, type V3, type VertexTintFn } from './MeshKit';

const TWO_PI = Math.PI * 2;
const bell = (d: number, w: number): number => Math.exp(-(d / w) * (d / w));
const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (a: number, b: number, v: number): number => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

export interface HeadLook {
  fem: boolean;
  age: 'young' | 'middle' | 'older';
  build: string;
  skinHex: number;
  hairHex: number;
  mustache: boolean;
  beard: boolean;
  glasses: boolean;
  /** włosy schowane pod nakryciem: cieńsze i bez objętości na czubku */
  covered: boolean;
  /** chusta: widać tylko pasmo nad czołem */
  kerchief: boolean;
  bun: boolean;
  bald: boolean;
}

/** Wysokość, na której owal przechodzi w sklepienie, i promień sklepienia w pionie. */
const CROWN = 1.69, DOME = 0.079;

/** Tworzy głowę (bez nakrycia); zwraca mnożnik szerokości czaszki dla czapek. */
export function buildHead(acc: MeshAccumulator, o: HeadLook, seed: number, headSkin: SkinWeightFn, faceTint: VertexTintFn): number {
  const rng = mulberry32(seed + 31);
  const vary = (k: number): number => 1 + (rng() - 0.5) * 2 * k;
  const { fem, skinHex, hairHex } = o;
  const old = o.age === 'older' ? 1 : o.age === 'middle' ? 0.4 : 0;
  const full = o.build === 'broad' ? 1.05 : o.build === 'slim' ? 0.965 : 1;
  const wK = (fem ? 0.965 : 1.005) * full * vary(0.02);
  const jaw = (fem ? 0.9 : 1.03) * full * vary(0.05);
  const chinW = (fem ? 0.82 : 1.02) * vary(0.09);
  const noseL = (fem ? 0.84 : 1.04) * vary(0.13), noseW = (fem ? 0.84 : 1.03) * vary(0.12), noseTip = (rng() - 0.45) * 0.004;
  const lipK = (fem ? 1.22 : 0.86) * vary(0.14), mouthW = (fem ? 0.0225 : 0.0245) * vary(0.08);
  const eyeX = 0.0312 * vary(0.03), eyeY = 1.6465, eyeK = (fem ? 1.08 : 0.98) * vary(0.05);
  const cheek = (fem ? 1.1 : 0.9) * vary(0.25);
  const browUp = (fem ? 0.0025 : 0) + (rng() - 0.5) * 0.002;

  // [y, półszerokość, głębokość z przodu, głębokość z tyłu, środek z]
  const prof: Array<[number, number, number, number, number]> = [
    [1.535, 0.022 * chinW, 0.036, 0.024, 0.03],
    [1.5415, 0.035 * chinW, 0.055, 0.04, 0.022],
    [1.552, 0.0465 * jaw, 0.0705, 0.055, 0.015],
    [1.568, 0.0585 * jaw, 0.0795, 0.07, 0.0085],
    [1.588, 0.0665 * jaw, 0.084, 0.082, 0.004],
    [1.61, 0.0712 * mix(1, jaw, 0.4), 0.0862, 0.0895, 0.001],
    [1.635, 0.0742 * wK, 0.087, 0.0945, -0.001],
    [1.66, 0.0758 * wK, 0.0888, 0.097, -0.003],
    [CROWN, 0.0762 * wK, 0.0895, 0.0975, -0.004],
  ];
  const at = (y: number): [number, number, number, number] => {
    if (y >= CROWN) {
      const k = Math.sqrt(Math.max(0, 1 - ((y - CROWN) / DOME) ** 2));
      const p = prof[prof.length - 1];
      return [p[1] * k, p[2] * k, p[3] * k, p[4]];
    }
    let i = 0;
    while (i < prof.length - 2 && prof[i + 1][0] < y) i++;
    const a = prof[i], b = prof[i + 1];
    const t = clamp01((y - a[0]) / (b[0] - a[0]));
    // gładkie przejście przez węzły (Catmull-Rom)
    const p = prof[Math.max(0, i - 1)], n = prof[Math.min(prof.length - 1, i + 2)];
    const c = (k: 1 | 2 | 3 | 4): number => {
      const m0 = ((b[k] - p[k]) / (b[0] - p[0])) * (b[0] - a[0]), m1 = ((n[k] - a[k]) / (n[0] - a[0])) * (b[0] - a[0]);
      const t2 = t * t, t3 = t2 * t;
      return (2 * t3 - 3 * t2 + 1) * a[k] + (t3 - 2 * t2 + t) * m0 + (-2 * t3 + 3 * t2) * b[k] + (t3 - t2) * m1;
    };
    return [c(1), c(2), c(3), c(4)];
  };

  /** O ile twarz wystaje z owalu w punkcie (x, y). */
  const relief = (x: number, y: number): number => {
    const ax = Math.abs(x);
    let d = 0;
    // łuki brwiowe i zagłębienie między nimi
    d += (fem ? 0.0022 : 0.0052 + old * 0.001) * bell(y - (1.6645 + browUp), 0.0075) * bell(ax - 0.026, 0.021);
    d -= 0.0012 * bell(y - 1.668, 0.008) * bell(x, 0.007);
    // oczodoły
    d -= (0.0098 - (fem ? 0.0016 : 0)) * bell((ax - eyeX) / 0.0195, 1) * bell((y - eyeY) / 0.0125, 1);
    d -= old * 0.0016 * bell((ax - eyeX) / 0.016, 1) * bell((y - 1.6325) / 0.005, 1);
    // nos: grzbiet narasta ku czubkowi, potem ostro się podcina
    const up = clamp01((1.6625 - y) / (1.6625 - 1.6135));
    const under = smooth(1.6025, 1.6105, y);
    if (y > 1.6 && y < 1.6665) {
      const h = (0.0045 + 0.0165 * Math.pow(up, 1.35) * noseL + noseTip * bell(y - 1.616, 0.01)) * under * smooth(1.6665, 1.655, y);
      const w = mix(0.0062, 0.0088, up * up) * noseW;
      d += h * Math.exp(-Math.pow(ax / w, 2.4));
      // skrzydełka
      d += 0.0088 * bell((ax - 0.0112 * noseW) / 0.0052, 1) * bell((y - 1.6125) / 0.0052, 1);
    }
    // policzki i bruzdy nosowo-wargowe
    d += 0.0042 * cheek * bell((ax - 0.0445) / 0.017, 1) * bell((y - 1.624) / 0.0135, 1);
    d -= (0.0008 + 0.0024 * old) * bell(ax - (0.0175 + (1.612 - y) * 0.55), 0.0036) * smooth(1.577, 1.587, y) * smooth(1.614, 1.606, y);
    d -= old * 0.0034 * bell((ax - 0.045) / 0.015, 1) * bell((y - 1.598) / 0.013, 1);
    // rynienka, wargi, dołek pod wargą, podbródek
    d += 0.0034 * bell(x / 0.026, 1) * bell((y - 1.588) / 0.0145, 1);
    d -= 0.0011 * bell(x, 0.0032) * bell(y - 1.601, 0.0045);
    const wide = smooth(mouthW, mouthW * 0.55, ax);
    d += 0.0031 * lipK * bell(y - (1.5925 - 0.4 * ax * 0.12), 0.0031) * wide;
    d += 0.0036 * lipK * bell(y - 1.5828, 0.0037) * smooth(mouthW * 0.95, mouthW * 0.4, ax);
    d -= 0.0024 * bell(y - (1.5878 + ax * ax * (fem ? 1.6 : 0.4)), 0.0016) * smooth(mouthW * 1.12, mouthW * 0.8, ax);
    d -= 0.0028 * bell(y - 1.5735, 0.0045) * bell(x, 0.017);
    d += (fem ? 0.0042 : 0.0058) * bell(y - 1.5545, 0.0088) * bell(x, 0.0145 * chinW);
    return d;
  };

  /** Punkt skóry pod kątem `a` (0 = przód) na wysokości `y`, odsunięty o `off`. */
  const skin = (a: number, y: number, off = 0): V3 => {
    const [hw, df, db, zc] = at(y);
    const s = Math.sin(a), c = Math.cos(a);
    // przód twarzy jest bardziej płaski niż elipsa, boki żuchwy pełniejsze
    const flat = c > 0 ? 1 - 0.035 * Math.pow(Math.abs(s), 3) * smooth(1.7, 1.66, y) : 1;
    const x = s * hw;
    const f = c > 0 ? relief(x, y) * smooth(0.02, 0.34, c) : 0;
    return [x + s * off, y, zc + (c > 0 ? c * df * flat : c * db) + f + (c > 0 ? c : c) * off];
  };
  /** Kąt, pod którym na wysokości `y` leży dane `x`. */
  const angleOf = (x: number, y: number): number => Math.asin(Math.max(-1, Math.min(1, x / at(y)[0])));

  // ── czaszka: kolumny gęste przy nosie, wiersze gęste między ustami a brwiami ──
  const COLS = 38;
  const angles: number[] = [];
  for (let j = 0; j < COLS; j++) {
    const u = (j / COLS) * 2 - 1;
    angles.push(Math.sign(u) * Math.pow(Math.abs(u), 1.62) * Math.PI);
  }
  const ys = [1.535, 1.5385, 1.545, 1.5535, 1.563, 1.572, 1.5785, 1.5825, 1.5858, 1.588, 1.5905, 1.5938, 1.598, 1.6022, 1.6058, 1.6092, 1.613, 1.6175, 1.623, 1.629, 1.6355, 1.6435, 1.6515, 1.6585, 1.665, 1.674, 1.69, 1.714, 1.738, 1.757, 1.767];
  acc.loftClosed(ys.map((y) => angles.map((a) => skin(a, y))), skinHex, { capStart: true, capEnd: true, skin: headSkin, tint: faceTint });

  /** Pasek na skórze: po `nx` punktach w poprzek, trzy wiersze (dół, wypukły środek, góra). */
  const strip = (nx: number, x0: number, x1: number, edge: (t: number) => [number, number], bulge: number, hex: number, tint: VertexTintFn | null, lift = 0.0004, rows = 3): void => {
    const out: V3[][] = [];
    for (let r = 0; r < rows; r++) {
      const v = r / (rows - 1), row: V3[] = [];
      for (let i = 0; i <= nx; i++) {
        const t = i / nx, x = mix(x0, x1, t), [lo, hi] = edge(t);
        const y = mix(lo, hi, v);
        row.push(skin(angleOf(x, y), y, lift + bulge * Math.sin(v * Math.PI) * Math.sqrt(Math.sin(Math.max(0.03, Math.min(0.97, t)) * Math.PI))));
      }
      out.push(row);
    }
    acc.loftOpen(out, hex, { skin: headSkin, tint });
  };

  // ── wargi ──
  const upper = mixHex(skinHex, fem ? 0x9c3f40 : 0x80443a, fem ? 0.6 : 0.46);
  const lower = mixHex(skinHex, fem ? 0xb0504e : 0x905046, fem ? 0.56 : 0.44);
  const lineY = (x: number): number => 1.5878 + x * x * (fem ? 1.6 : 0.4);
  strip(12, -mouthW, mouthW, (t) => {
    const x = mix(-mouthW, mouthW, t), k = Math.abs(t * 2 - 1);
    return [lineY(x) - 0.0002, lineY(x) + (0.0062 * lipK * (1 - k * k * 0.9) - 0.0011 * bell(k, 0.16)) + 0.0002];
  }, 0.0007, upper, null, 0.0003);
  strip(12, -mouthW * 0.95, mouthW * 0.95, (t) => {
    const x = mix(-mouthW, mouthW, t) * 0.95, k = Math.abs(t * 2 - 1);
    return [lineY(x) - 0.0078 * lipK * Math.sqrt(1 - Math.min(0.98, k * k)), lineY(x)];
  }, 0.0009, lower, null, 0.0003);
  strip(12, -mouthW * 1.02, mouthW * 1.02, (t) => {
    const x = mix(-mouthW, mouthW, t) * 1.02, k = 1 - Math.abs(t * 2 - 1) ** 3;
    return [lineY(x) - 0.0006 * k - 0.0001, lineY(x) + 0.0006 * k + 0.0001];
  }, 0, mixHex(skinHex, 0x351612, 0.8), null, 0.0012, 2);

  // nozdrza
  for (const s of [-1, 1]) {
    const [nx, ny, nz] = skin(angleOf(s * 0.0072 * noseW, 1.6085), 1.6085);
    acc.ball(0.0034, shadeHex(skinHex, 0.3), nx, ny - 0.0008, nz - 0.0012, 1.05, 0.5, 1.1, 0.3, s * 0.3, 0, 7, 5);
  }

  // ── oczy: gałka, tęczówka i powieki jako wycinki kuli wokół gałki ──
  const iris = [0x46606f, 0x5a4029, 0x4a6248, 0x39424c, 0x6c4a2a, 0x3f5f78][seed % 6];
  const R = 0.0124 * eyeK;
  const lidUp = (fem ? 0.36 : 0.27) - old * 0.09, lidLow = -0.33;
  for (const s of [-1, 1]) {
    const ex = s * eyeX;
    const front = skin(angleOf(ex, eyeY), eyeY)[2];
    const ez = front - R * 0.62;
    acc.push(new THREE.SphereGeometry(R, 14, 5, 0, TWO_PI, 0, 1.35), 0xd8d2c8, ex, eyeY, ez, Math.PI / 2);
    // spojrzenie lekko zbieżne; źrenica i odblask na tej samej kuli
    const gaze = -s * 0.015;
    const on = (r: number, da = 0, de = 0): V3 => [ex + Math.sin(gaze + da) * r, eyeY + Math.sin(de) * r, ez + Math.cos(gaze + da) * Math.cos(de) * r];
    /** współśrodkowa czasza na gałce: tęczówka leży na oku, a nie przed nim */
    const cap = (rad: number, hex: number, lift: number, rings: number): void =>
      acc.push(new THREE.SphereGeometry(R + lift, 14, rings, 0, TWO_PI, 0, Math.asin(rad / R)), hex, ex, eyeY - 0.0004, ez, Math.PI / 2, gaze, 0);
    cap(0.0063 * eyeK, shadeHex(iris, 0.4), 0.0002, 3);
    cap(0.0054 * eyeK, iris, 0.0004, 2);
    cap(0.0026 * eyeK, 0x0a0908, 0.0006, 1);
    const [gx, gy, gz] = on(R + 0.0003, 0.17, 0.16);
    acc.ball(0.0011, 0xffffff, gx, gy, gz, 1, 1, 0.6, 0, 0, 0, 6, 4);
    /** wycinek powieki: krawędź szpary po łuku migdała, dalej ku oczodołowi */
    const lid = (dir: 1 | -1, open: number, r: number, reach: number, hex: number, tint: VertexTintFn | null, n: number): void => {
      const rows: V3[][] = [];
      for (let k = 0; k <= n; k++) {
        const row: V3[] = [];
        for (let i = 0; i <= 10; i++) {
          const t = i / 10, az = mix(-1.32, 1.32, t);
          // szpara zwęża się do kącików; zewnętrzny kącik nieco wyżej
          const e0 = open * Math.pow(Math.max(0, Math.cos(az * 1.12)), 0.75) + s * az * 0.05;
          const e = mix(e0, e0 + dir * reach, k / n);
          row.push([ex + Math.sin(az) * Math.cos(e) * r, eyeY + Math.sin(e) * r, ez + Math.cos(az) * Math.cos(e) * r]);
        }
        rows.push(row);
      }
      if (dir < 0) rows.reverse();
      acc.loftOpen(rows, hex, { skin: headSkin, tint, doubleSided: n === 1 });
    };
    lid(1, lidUp, R + 0.0011, 1.05, shadeHex(skinHex, 0.93), faceTint, 4);
    lid(-1, lidLow, R + 0.0008, 0.95, shadeHex(skinHex, 0.96), faceTint, 3);
    lid(1, lidUp - 0.05, R + 0.0015, fem ? 0.13 : 0.075, fem ? 0x1c1512 : 0x3a2a22, null, 1);

    // ── brew: wypukły pasek włosków po łuku nad okiem ──
    const browHex = mixHex(shadeHex(hairHex, 0.72), skinHex, fem ? 0.14 : 0.06);
    const bh = (fem ? 0.0034 : 0.0062) * (1 + old * 0.15);
    const inX = s * 0.0118, outX = s * (0.0118 + (fem ? 0.0345 : 0.0365));
    const [xa, xb] = s > 0 ? [inX, outX] : [outX, inX];
    strip(8, xa, xb, (t) => {
      const u = s > 0 ? t : 1 - t;
      const mid = 1.6625 + browUp + Math.sin(Math.min(1, u * 1.18) * Math.PI * 0.62) * (fem ? 0.0062 : 0.0036) - u * u * 0.0034;
      const h = bh * (0.72 + 0.4 * Math.sin(u * 2.2)) * (1 - Math.pow(u, 3) * 0.86);
      return [mid - h * 0.5, mid + h * 0.5];
    }, fem ? 0.0008 : 0.0019, browHex, null, 0.0003);

    // ── ucho ──
    const ear = at(1.636)[0];
    acc.ball(0.0165, shadeHex(skinHex, 0.95), s * (ear + 0.0035), 1.6365, -0.011, 0.34, 1.26, 0.78, -0.12, s * -0.34, s * -0.1, 12, 9);
    acc.ball(0.0112, shadeHex(skinHex, 0.68), s * (ear + 0.0072), 1.6385, -0.0085, 0.26, 1.25, 0.72, -0.12, s * -0.34, s * -0.1, 10, 7);
    acc.ball(0.0066, shadeHex(skinHex, 0.95), s * (ear + 0.0008), 1.6205, -0.0045, 0.6, 1.1, 0.9, 0, 0, 0, 8, 6);
  }

  // ── włosy ──
  const strand = (freq: number): VertexTintFn => (p, n, base, out) => {
    const a = Math.atan2(p.x, p.z);
    const k = 0.7 + 0.42 * hashNoise3(Math.round(a * freq), 3, 7, seed) + 0.16 * smoothNoise3(p.x, p.y, p.z, 45, seed) + 0.14 * Math.max(0, n.y);
    out.copy(base).multiplyScalar(k * (o.age === 'older' ? 1.08 : 1));
  };
  const part = rng() < 0.5 ? -1 : 1;
  /** Linia włosów (wysokość) dla kąta: czoło, skroń, bak, za uchem, kark. */
  const bob = fem && !o.bun && !o.covered && !o.kerchief;
  const long = fem && !o.bun && !o.kerchief;
  const hairline = (a: number): number => {
    const d = Math.abs(a) * (180 / Math.PI);
    const recede = fem ? 0 : old * 0.012 + (o.age === 'middle' ? 0.003 : 0);
    const brow = (fem ? 1.7085 : 1.7105) + recede;
    const temple = brow - 0.004 + recede * 0.9;
    const burn = fem ? 1.63 : 1.622, back = long ? 1.545 : fem ? 1.585 : 1.568;
    if (d < 34) return mix(brow, temple, smooth(8, 34, d)) - 0.004 * bell(a - part * 0.2, 0.2);
    if (d < 74) return mix(temple, long ? 1.566 : burn, smooth(40, 74, d));
    if (long) return mix(1.566, back, smooth(74, 110, d));
    if (d < 90) return burn;
    if (d < 118) return mix(burn, 1.65, smooth(90, 97, d)) - 0.055 * smooth(102, 118, d);
    return mix(1.595, back, smooth(118, 150, d));
  };
  const HC = 34, HR = 9;
  const thickTop = o.covered || o.kerchief ? 0.003 : (fem ? 0.0165 : 0.0125) * vary(0.2);
  if (!o.bald) {
    const rows: V3[][] = [];
    for (let r = 0; r <= HR; r++) {
      const row: V3[] = [];
      for (let j = 0; j < HC; j++) {
        const a = (j / HC) * TWO_PI - Math.PI;
        const y0 = hairline(a), c = Math.cos(a), sn = Math.sin(a);
        const t = r / HR;
        // południk: od linii włosów w górę, na sklepieniu równymi krokami kąta
        const len0 = CROWN - y0, arc = (DOME * Math.PI) / 2, total = Math.max(0, len0) + arc * (y0 > CROWN ? 1 - Math.asin((y0 - CROWN) / DOME) / (Math.PI / 2) : 1);
        const walk = t * total;
        const phi = y0 > CROWN ? Math.asin((y0 - CROWN) / DOME) + walk / DOME : (walk - len0) / DOME;
        const y = phi > 0 ? CROWN + DOME * Math.sin(Math.min(Math.PI / 2 - 0.02, phi)) : y0 + walk;
        const side = Math.abs(sn);
        let th = thickTop * smooth(0, 0.2, t) * (0.62 + 0.38 * smooth(1.66, 1.75, y)) + 0.0012;
        // grzywka zaczesana na bok, objętość z przodu
        if (!o.covered && !o.kerchief) th += (fem ? 0.004 : 0.0085) * smooth(0.3, 0.95, c) * smooth(0.04, 0.24, t) * smooth(0.75, 0.3, t) * (1 + 0.5 * Math.sin(a * 2.3 * part));
        if (long) th += (o.covered ? 0.006 : 0.013) * smooth(1.66, 1.6, y) * smooth(0.25, 0.8, side + (c < 0 ? 0.6 : 0));
        // pasma
        const lock = Math.sin(a * 13 + Math.sin(a * 5 + seed) * 1.6 + t * 2.4 * part);
        th *= 1 + lock * 0.13;
        if (o.covered) th = mix(Math.max(th, 0.0042), 0.004, smooth(1.69, 1.725, y));
        const yy = Math.max(y, 1.6);
        const p = skin(a, bob || long ? Math.min(CROWN + DOME, Math.max(y, long ? 1.625 : y)) : y);
        const base = long && y < 1.625 ? skin(a, 1.625) : p;
        const lean = long && y < 1.6 ? (1.6 - yy) : 0;
        // przód twarzy bez wypukłości rysów
        const z = base[2] - (c > 0 ? relief(base[0], Math.max(y, 1.625)) * smooth(0.02, 0.34, c) : 0);
        const tilt = phi > 0 ? Math.sin(phi) : 0;
        row.push([base[0] + sn * th * (1 - tilt * 0.7), y + tilt * th + lean, z + c * th * (1 - tilt * 0.7)]);
      }
      rows.push(row);
    }
    acc.loftClosed(rows, hairHex, { capEnd: true, skin: headSkin, tint: strand(22) });
    // brzeg: cienki spód włosów, żeby nie było widać pustki pod grzywką i na karku
    if (long) acc.loftOpen(rows.slice(0, 6).map((r) => [...r, r[0]]), shadeHex(hairHex, 0.5), { flip: true, skin: headSkin, tint: null });
    else acc.loftClosed([rows[0].map(([x, y, z]) => [x * 0.93, y + 0.006, z * 0.93] as V3), rows[0]], shadeHex(hairHex, 0.55), { skin: headSkin, tint: null });
    if (fem && o.bun) {
      acc.ball(0.036, hairHex, 0, 1.668, -0.115, 1.08, 0.95, 0.82, 0, 0, 0, 14, 10, );
      acc.torus(0.021, 0.0075, shadeHex(hairHex, 0.78), 0, 1.67, -0.134, 0.12, 0, 0, TWO_PI, 14, 6);
    }
  } else {
    const rows: V3[][] = [];
    for (let r = 0; r <= 5; r++) {
      const row: V3[] = [];
      for (let j = 0; j <= 26; j++) {
        const a = mix(0.44, 1.56, j / 26) * Math.PI;
        const d = Math.abs(a > Math.PI ? a - TWO_PI : a);
        const lo = hairline(a > Math.PI ? a - TWO_PI : a), hi = 1.693 - 0.02 * smooth(1.9, 1.4, d);
        row.push(skin(a, mix(lo, hi, r / 5), 0.0008 + 0.0065 * Math.sin((r / 5) * Math.PI) * (1 + 0.15 * Math.sin(a * 26))));
      }
      rows.push(row);
    }
    acc.loftOpen(rows, hairHex, { doubleSided: true, skin: headSkin, tint: strand(26) });
  }

  // ── zarost ──
  const beardHex = shadeHex(hairHex, 0.78);
  if (o.beard) {
    const rows: V3[][] = [];
    const BC = 28;
    for (let r = 0; r <= 8; r++) {
      const v = r / 8, row: V3[] = [];
      for (let j = 0; j <= BC; j++) {
        const u = (j / BC) * 2 - 1, a = u * 1.5, k = Math.abs(u);
        const x = Math.abs(Math.sin(a)) * 0.066;
        // górna krawędź: pod dolną wargą, obok kącika ust, dalej ku bakom
        const top = mix(1.5755, 1.603, smooth(0.014, 0.03, x)) + 0.026 * smooth(0.62, 1, k);
        const y = mix(1.5365, top, v);
        const th = 0.0008 + 0.0105 * Math.pow(Math.sin(Math.min(1, v * 1.02 + 0.12) * Math.PI), 0.7) * (1 - 0.55 * smooth(0.55, 1, k)) * (1 + 0.16 * Math.sin(a * 21 + v * 5));
        const p = skin(a, y, th);
        row.push([p[0], p[1] - 0.011 * (1 - v) * (1 - k * 0.7), p[2]]);
      }
      rows.push(row);
    }
    acc.loftOpen(rows, beardHex, { doubleSided: true, skin: headSkin, tint: strand(30) });
  }
  if (o.mustache || o.beard) {
    const w = o.mustache ? 0.031 : 0.028;
    strip(16, -w, w, (t) => {
      const k = Math.abs(t * 2 - 1);
      const mid = 1.6006 - k * k * (o.mustache ? 0.0085 : 0.011);
      const h = 0.0082 * (1 - Math.pow(k, 2.4) * 0.72) * (1 - 0.22 * bell(k, 0.1));
      return [mid - h * 0.55, mid + h * 0.45];
    }, 0.0056, beardHex, strand(40), 0.0002, 5);
  }

  if (o.glasses) {
    const frame = 0x2c2520, z = skin(0, 1.65)[2] + 0.0065;
    for (const s of [-1, 1]) {
      acc.torus(0.0195, 0.0017, frame, s * 0.0318, 1.647, z - 0.0035, 0, s * 0.14, 0, TWO_PI, 20, 5);
      acc.rod([s * 0.051, 1.65, z - 0.0065], [s * (at(1.65)[0] + 0.004), 1.648, -0.006], 0.0016, 0.0014, frame, 5);
    }
    acc.rod([-0.0125, 1.6505, z - 0.001], [0.0125, 1.6505, z - 0.001], 0.0016, 0.0016, frame, 5);
  }
  return wK;
}
