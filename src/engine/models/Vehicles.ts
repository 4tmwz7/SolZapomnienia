/**
 * Realistyczne proceduralne modele pojazdów PRL (1987) — „Sól Zapomnienia”.
 *
 * - Prawdziwe wymiary (m): Maluch 3,05×1,38×1,34; Fiat 125p 4,23×1,61×1,44; Polonez 4,27×1,65×1,38;
 *   Wołga GAZ-24 4,74×1,80×1,49; Żuk 4,48×1,76×2,10; Nysa MO 4,51×1,79×1,99;
 *   Autosan H9-21 10,0×2,50×2,90; Star 266 6,80×2,50×2,64; Jelcz; Ursus; WSK-125 1,98 m; łódź rybacka.
 * - Obłe nadwozia loftowane z wielu przekrojów z wygładzonymi normalnymi i ostrymi przetłoczeniami.
 * - Realne wnęki nadkoli, szczeliny drzwi/maski, zderzaki, atrapy, reflektory (odbłyśnik + klosz),
 *   klamki, lusterka, wycieraczki, tablice, uszczelki.
 * - Półprzezroczyste szyby z widocznym wnętrzem (fotele, deska, kierownica, sylwetka kierowcy).
 * - Lakier z clearcoat, brud przy progach/nadkolach i rdza w kolorach wierzchołków.
 * - Scalanie po materiałach (≤ 8 draw calli + koła, ≤ 25 tys. trójkątów), współdzielone geometrie,
 *   prosty LOD powyżej 60 m. Przód = +Z, środek w (0,0), koła na y = 0.
 */

import * as THREE from 'three';
import {
  MeshAccumulator,
  TWO_PI,
  mixHex,
  mulberry32,
  shadeHex,
  smoothNoise3,
  type V2,
  type V3,
  type VertexTintFn,
} from './MeshKit';
import { CLASSIC_PAINT, addClassicExtras, buildClassicData, classicWheelBaseHalf, isClassicKind, type ClassicKind } from './ClassicCars';

export type VehicleChannel = 'paint' | 'chrome' | 'matte' | 'glass' | 'head' | 'tail' | 'lantern' | 'blue';

export interface VehicleMaterials {
  paint: THREE.Material;
  chrome: THREE.Material;
  matte: THREE.Material;
  glass: THREE.Material;
  head: THREE.Material;
  tail: THREE.Material;
  lantern: THREE.Material;
  blue: THREE.Material;
}

export interface BuiltVehicle {
  root: THREE.Group;
  lodHigh: THREE.Group;
  lodLow: THREE.Mesh;
  wheels: THREE.Object3D[];
  frontPivots: THREE.Object3D[];
  wheelRadius: number;
  wheelBaseHalf: number;
  isFar: boolean;
}

export interface VehicleBuildOptions {
  /** Główny kolor lakieru. */
  color?: number;
  /** Drugi kolor (pas PKS, dach TAXI itp.). */
  stripe?: number;
  /** Czy w środku siedzi prosta sylwetka kierowcy (auta w ruchu). */
  hasDriver?: boolean;
  /** Czy to taksówka gracza (kogut TAXI / szachownica). */
  taxi?: boolean;
  /** Tekst na tablicy kierunkowej autobusu lub kogucie TAXI. */
  label?: string;
  /** Nysa MO na postoju (wygaszony kogut). */
  parked?: boolean;
  /** Star 266 z pasami na plandece. */
  bundled?: boolean;
  /** Intensywność rdzy/brudu (0..1, domyślnie ~0.55). */
  wear?: number;
}

export type VehicleModelKind =
  | 'autosan'
  | 'fiat125p'
  | 'maluch'
  | 'polonez'
  | 'wolga'
  | 'zuk'
  | 'nysa'
  | 'star266'
  | 'jelcz'
  | 'ursus'
  | 'wsk125'
  | 'boat'
  | ClassicKind;

export interface CachedVehiclePart {
  channels: Array<readonly [VehicleChannel, THREE.BufferGeometry]>;
  low: THREE.BufferGeometry;
}

export interface VehicleResourceCache {
  models: Map<string, CachedVehiclePart>;
  wheels: Map<string, Array<readonly [VehicleChannel, THREE.BufferGeometry]>>;
  decals: Map<string, { mat: THREE.Material; tex: THREE.Texture }>;
  planes: Map<string, THREE.BufferGeometry>;
}

export function createVehicleCache(): VehicleResourceCache {
  return {
    models: new Map(),
    wheels: new Map(),
    decals: new Map(),
    planes: new Map(),
  };
}

export function disposeVehicleCache(cache: VehicleResourceCache): void {
  for (const part of cache.models.values()) {
    for (const [, g] of part.channels) g.dispose();
    part.low.dispose();
  }
  cache.models.clear();
  for (const wParts of cache.wheels.values()) {
    for (const [, g] of wParts) g.dispose();
  }
  cache.wheels.clear();
  for (const d of cache.decals.values()) {
    d.mat.dispose();
    d.tex.dispose();
  }
  cache.decals.clear();
  for (const g of cache.planes.values()) g.dispose();
  cache.planes.clear();
}

/** Domyślny zestaw materiałów dla pojazdów: lakier clearcoat, chrom, mat, półprzezroczyste szyby i światła. */
export function createDefaultVehicleMaterials(overrides: Partial<VehicleMaterials> = {}): VehicleMaterials {
  const head =
    overrides.head ??
    (() => {
      const m = new THREE.MeshBasicMaterial({ color: 0xfff0c4 });
      m.toneMapped = false;
      return m;
    })();
  const tail =
    overrides.tail ??
    (() => {
      const m = new THREE.MeshBasicMaterial({ color: 0xd42a1e });
      m.toneMapped = false;
      return m;
    })();
  const lantern =
    overrides.lantern ??
    (() => {
      const m = new THREE.MeshBasicMaterial({ color: 0xffb347 });
      m.toneMapped = false;
      return m;
    })();
  const blue =
    overrides.blue ??
    (() => {
      const m = new THREE.MeshBasicMaterial({ color: 0x5a86ff });
      m.toneMapped = false;
      return m;
    })();

  return {
    paint:
      overrides.paint ??
      new THREE.MeshPhysicalMaterial({
        vertexColors: true,
        roughness: 0.36,
        metalness: 0.22,
        clearcoat: 0.62,
        clearcoatRoughness: 0.24,
      }),
    chrome:
      overrides.chrome ??
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.20,
        metalness: 0.86,
      }),
    matte:
      overrides.matte ??
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.88,
        metalness: 0.06,
      }),
    glass:
      overrides.glass ??
      new THREE.MeshPhysicalMaterial({
        color: 0x263c46,
        roughness: 0.06,
        metalness: 0.24,
        clearcoat: 1.0,
        clearcoatRoughness: 0.06,
        transparent: true,
        opacity: 0.54,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    head,
    tail,
    lantern,
    blue,
  };
}

// ── Paleta i narzędzia weathering ───────────────────────────────────────────

const CHROME = 0xd2d6d8;
const DARK_CHROME = 0x9aa0a4;
const BLACK = 0x161719;
const RUBBER = 0x1c1d1f;
const TRIM_DARK = 0x26282a;
const AMBER = 0xd67c22;
const BRASS = 0xb98f45;
const BONE = 0xc9bea2;
const GLASS_TINT = 0xffffff;

const _mudCol = new THREE.Color(0x3f362a);
const _rustCol = new THREE.Color(0x6e351c);
const _aoCol = new THREE.Color(0x141312);

/**
 * Kolorowanie wierzchołków lakieru: brud przy progach i nadkolach, delikatne ogniska rdzy
 * oraz naturalne przyciemnienie dolnych krawędzi (AO).
 */
export function makeCarPaintTint(sillY: number, wheelZs: readonly number[], wheelR: number, wear = 0.55, seed = 17): VertexTintFn {
  return (p, n, base, out) => {
    // subtelny gradient oświetlenia góra/dół (wzmacnia obłość dachu i przetłoczeń)
    const shade = 0.90 + 0.12 * Math.max(-0.5, n.y);
    out.copy(base).multiplyScalar(Math.max(0.65, Math.min(1.10, shade)));

    if (wear <= 0.01) return;
    // brud od drogi wzdłuż progów
    const hAboveSill = p.y - sillY;
    if (hAboveSill < 0.42) {
      const t = Math.max(0, 1 - Math.max(0, hAboveSill) / 0.42);
      const grime = t * t * wear * (0.34 + 0.35 * smoothNoise3(p.x, p.y, p.z, 3.8, seed));
      out.lerp(_mudCol, Math.min(0.55, grime));
    }
    // rozbryzg błota i rdzy wokół nadkoli
    for (let i = 0; i < wheelZs.length; i++) {
      const d = Math.hypot(p.z - wheelZs[i], p.y - wheelR);
      if (d < wheelR + 0.24 && Math.abs(p.x) > 0.4) {
        const arc = Math.max(0, 1 - Math.abs(d - wheelR * 1.15) / 0.22);
        const rNoise = smoothNoise3(p.x, p.y, p.z, 6.2, seed + 23);
        out.lerp(_mudCol, Math.min(0.45, arc * wear * 0.38));
        if (rNoise > 0.62) {
          out.lerp(_rustCol, Math.min(0.55, arc * (rNoise - 0.62) * 2.1 * wear));
        }
      }
    }
    // punktowa rdza przy dolnych krawędziach i narożnikach
    if (hAboveSill < 0.22 && hAboveSill > -0.05) {
      const rn = smoothNoise3(p.x, p.y, p.z, 5.5, seed + 51);
      if (rn > 0.70) {
        out.lerp(_rustCol, Math.min(0.5, (rn - 0.70) * 2.2 * wear));
      }
    }
    // przyciemnienie pod spodem
    if (n.y < -0.5) out.lerp(_aoCol, 0.35);
  };
}

export class MultiChannelBuilder {
  private readonly channels = new Map<VehicleChannel, MeshAccumulator>();

  on(ch: VehicleChannel): MeshAccumulator {
    let acc = this.channels.get(ch);
    if (!acc) {
      acc = new MeshAccumulator();
      this.channels.set(ch, acc);
    }
    return acc;
  }

  finish(): Array<readonly [VehicleChannel, THREE.BufferGeometry]> {
    const out: Array<readonly [VehicleChannel, THREE.BufferGeometry]> = [];
    for (const [ch, acc] of this.channels) {
      if (!acc.isEmpty) out.push([ch, acc.build(false)] as const);
    }
    return out;
  }
}

// ── Wspólne komponenty pojazdów ─────────────────────────────────────────────

/**
 * Stacja przekroju dolnej bryły nadwozia (od podwozia po linię okien/maski).
 * Nadkola są wycinane w locie na zadanych pozycjach `wheelZs`.
 */
export interface BodyStation {
  z: number;
  /** Połowa szerokości na progu (dół). */
  xSill: number;
  /** Połowa szerokości w najszerszym punkcie boku. */
  xMid: number;
  /** Połowa szerokości na linii przetłoczenia (belt). */
  xBelt: number;
  /** Połowa szerokości krawędzi maski/klapy. */
  xDeck: number;
  ySill: number;
  yMid: number;
  yBelt: number;
  /** Wysokość środka maski/bagażnika (x = 0). */
  yCenter: number;
}

/**
 * Generuje gładko loftowane, obłe nadwozie z wyciętymi nadkolami i opcjonalną ostrą linią przetłoczenia.
 */
export function loftBodyHull(
  acc: MeshAccumulator,
  stations: readonly BodyStation[],
  wheelZs: readonly number[],
  wheelR: number,
  archR: number,
  color: number,
  tint: VertexTintFn,
  creaseBelt = true,
): void {
  // Wstawiamy dodatkowe gęste stacje w pobliżu nadkoli, by wycięcie łuku było gładkie i okrągłe.
  const zSet = new Set<number>();
  const zMin = stations[0].z;
  const zMax = stations[stations.length - 1].z;
  for (const s of stations) zSet.add(Number(s.z.toFixed(4)));
  for (const wz of wheelZs) {
    for (const f of [-1.02, -0.92, -0.72, -0.42, 0, 0.42, 0.72, 0.92, 1.02]) {
      const z = wz + f * archR;
      if (z > zMin + 0.03 && z < zMax - 0.03) zSet.add(Number(z.toFixed(4)));
    }
  }
  const zs = [...zSet].sort((a, b) => a - b);

  const sampleStation = (z: number): BodyStation => {
    if (z <= stations[0].z) return stations[0];
    const last = stations[stations.length - 1];
    if (z >= last.z) return last;
    let i = 0;
    while (i + 1 < stations.length - 1 && stations[i + 1].z < z) i++;
    const a = stations[i];
    const b = stations[i + 1];
    const t = (z - a.z) / Math.max(1e-5, b.z - a.z);
    const lerp = (u: number, v: number): number => u + (v - u) * t;
    return {
      z,
      xSill: lerp(a.xSill, b.xSill),
      xMid: lerp(a.xMid, b.xMid),
      xBelt: lerp(a.xBelt, b.xBelt),
      xDeck: lerp(a.xDeck, b.xDeck),
      ySill: lerp(a.ySill, b.ySill),
      yMid: lerp(a.yMid, b.yMid),
      yBelt: lerp(a.yBelt, b.yBelt),
      yCenter: lerp(a.yCenter, b.yCenter),
    };
  };

  const rings: V3[][] = [];
  for (const z of zs) {
    const st = sampleStation(z);
    // Wyliczenie podniesienia progu nad nadkolem
    let archY = st.ySill;
    let archFlare = 0;
    for (const wz of wheelZs) {
      const dz = Math.abs(z - wz);
      if (dz < archR) {
        const yCut = wheelR + Math.sqrt(Math.max(0, archR * archR - dz * dz));
        if (yCut > archY) archY = yCut;
      }
      if (dz < archR * 1.12) {
        const fl = Math.cos((dz / (archR * 1.12)) * (Math.PI / 2));
        archFlare = Math.max(archFlare, fl * 0.018);
      }
    }
    const yBottom = Math.min(archY, st.yBelt - 0.06);
    const yMidAdj = Math.max(st.yMid, yBottom + (st.yBelt - yBottom) * 0.48);

    // 10-punktowy zamknięty pierścień: 0=dół środka -> +X bok -> góra środka -> -X bok
    const half: V2[] = [
      [0, st.ySill],
      [st.xSill * 0.86, st.ySill],
      [st.xSill + archFlare * 0.5, yBottom],
      [st.xMid + archFlare, yMidAdj],
      [st.xBelt + archFlare * 0.35, st.yBelt],
      [st.xDeck, st.yBelt + (st.yCenter - st.yBelt) * 0.72],
      [0, st.yCenter],
    ];
    // Złożenie pełnego pierścienia (12 punktów)
    const ring: V3[] = [];
    for (let k = 0; k < half.length; k++) ring.push([half[k][0], half[k][1], z]);
    for (let k = half.length - 2; k >= 1; k--) ring.push([-half[k][0], half[k][1], z]);
    rings.push(ring);
  }

  // Kolumny 4 i 8 to lewa i prawa linia przetłoczenia (beltline)
  acc.loftClosed(rings, color, {
    capStart: true,
    capEnd: true,
    creaseCols: creaseBelt ? [2, 4, 8, 10] : [2, 10],
    tint,
  });
}

/**
 * Okrągły reflektor z chromowaną ramką, wgłębionym parabolicznym odbłyśnikiem (zorientowanym do +Z) i wypukłym kloszem.
 */
export function addRoundHeadlight(
  m: MultiChannelBuilder,
  x: number,
  y: number,
  z: number,
  r: number,
  bezelCol = CHROME,
  bezelToMatte = false,
): void {
  const bezelAcc = bezelToMatte ? m.on('matte') : m.on('chrome');
  // zewnętrzna obwódka / pierścień reflektora
  bezelAcc.torus(r * 1.06, r * 0.14, bezelCol, x, y, z + 0.008, 0, 0, 0, TWO_PI, 16, 6);
  bezelAcc.cyl(r * 1.15, r * 1.18, 0.045, 16, bezelCol, x, y, z - 0.015, Math.PI / 2);
  // wewnętrzny srebrny odbłyśnik (miska obrócona o 90° wokół X, by patrzyła w +Z)
  const dish = new THREE.LatheGeometry(
    [
      new THREE.Vector2(r * 0.15, -0.026),
      new THREE.Vector2(r * 0.56, -0.020),
      new THREE.Vector2(r * 0.90, 0.002),
      new THREE.Vector2(r * 0.96, 0.008),
    ],
    14,
  );
  m.on('chrome').push(dish, 0xe8ecee, x, y, z, Math.PI / 2, 0, 0);
  // świecący wkład / żarówka z lekko wypukłym szkłem
  m.on('head').ball(r * 0.84, 0xffffff, x, y, z + 0.004, 1, 1, 0.24, 0, 0, 0, 12, 8);
  m.on('glass').ball(r * 0.94, GLASS_TINT, x, y, z + 0.010, 1, 1, 0.28, 0, 0, 0, 12, 8);
}

/** 4-listwowa gumowa uszczelka wokół szyby (nie zasłania wnętrza kabiny!). */
function addWindowFrame(
  mt: MeshAccumulator,
  w: number,
  h: number,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  bar = 0.036,
  sideAxis = false,
): void {
  const g = new MeshAccumulator();
  if (sideAxis) {
    // okno w płaszczyźnie YZ (boki pojazdu): w = długość w Z, h = wysokość w Y
    g.box(0.032, bar, w, BLACK, 0, h * 0.5 - bar * 0.5, 0);
    g.box(0.032, bar, w, BLACK, 0, -h * 0.5 + bar * 0.5, 0);
    g.box(0.032, h, bar, BLACK, 0, 0, w * 0.5 - bar * 0.5);
    g.box(0.032, h, bar, BLACK, 0, 0, -w * 0.5 + bar * 0.5);
  } else {
    // okno w płaszczyźnie XY (przód/tył): w = szerokość w X, h = wysokość w Y
    g.box(w, bar, 0.032, BLACK, 0, h * 0.5 - bar * 0.5, 0);
    g.box(w, bar, 0.032, BLACK, 0, -h * 0.5 + bar * 0.5, 0);
    g.box(bar, h, 0.032, BLACK, w * 0.5 - bar * 0.5, 0, 0);
    g.box(bar, h, 0.032, BLACK, -w * 0.5 + bar * 0.5, 0, 0);
  }
  mt.push(g.build(false), 0xffffff, x, y, z, rx, ry, 0);
}

/** Czarna tablica rejestracyjna PRL z wyraźnymi białymi znakami (np. „SOL 472”). */
export function addPlate(m: MultiChannelBuilder, x: number, y: number, z: number, w = 0.44, h = 0.11, facingBack = false): void {
  const mt = m.on('matte');
  const dz = facingBack ? -0.004 : 0.004;
  mt.box(w + 0.014, h + 0.014, 0.014, 0x262829, x, y, z);
  mt.box(w, h, 0.016, 0x0e0f10, x, y, z + dz * 0.5);
  for (let i = 0; i < 6; i++) {
    const ox = (i - 2.5) * w * 0.145 + (i >= 3 ? 0.012 : -0.012);
    mt.box(w * 0.078, h * 0.58, 0.018, 0xe2dfd4, x + ox, y, z + dz);
  }
}

/**
 * Proste wnętrze kabiny widoczne przez półprzezroczyste szyby:
 * fotele z zagłówkami, deska rozdzielcza, kolumna i kierownica (po lewej = +X)
 * oraz opcjonalna sylwetka kierowcy.
 */
export function addCarInterior(
  m: MultiChannelBuilder,
  opts: {
    width: number;
    floorY: number;
    beltY: number;
    dashZ: number;
    frontSeatZ: number;
    rearSeatZ?: number;
    hasDriver: boolean;
    driverX?: number;
    seatColor?: number;
  },
): void {
  const mt = m.on('matte');
  const w = opts.width;
  const seatCol = opts.seatColor ?? 0x3b312a;
  const dashCol = 0x1d1e20;
  const driverX = opts.driverX ?? w * 0.25;

  // ciemna wanna podłogi i deska rozdzielcza
  mt.box(w * 0.96, 0.06, Math.abs(opts.dashZ - (opts.rearSeatZ ?? opts.frontSeatZ)) + 0.9, 0x141415, 0, opts.floorY, (opts.dashZ + (opts.rearSeatZ ?? opts.frontSeatZ)) * 0.5);
  mt.box(w * 0.94, 0.22, 0.34, dashCol, 0, opts.beltY - 0.12, opts.dashZ);
  // daszek zegarów po stronie kierowcy (+X)
  mt.box(0.36, 0.09, 0.24, 0x141516, driverX, opts.beltY - 0.01, opts.dashZ - 0.02);
  // lusterko wsteczne u góry szyby
  mt.box(0.18, 0.05, 0.03, 0x1a1b1d, 0, opts.beltY + 0.30, opts.dashZ - 0.18);

  // kierownica i kolumna
  const wheelZ = opts.dashZ - 0.28;
  const wheelY = opts.beltY - 0.02;
  mt.rod([driverX, opts.beltY - 0.16, opts.dashZ + 0.04], [driverX, wheelY, wheelZ], 0.022, 0.018, 0x262728, 6);
  mt.torus(0.165, 0.015, 0x161718, driverX, wheelY, wheelZ, 0.35, 0, 0, TWO_PI, 14, 5);
  mt.box(0.28, 0.022, 0.022, 0x242526, driverX, wheelY, wheelZ, 0.35);

  // przednie fotele (siedzisko, oparcie, zagłówek)
  for (const s of [-1, 1]) {
    const sx = s * Math.abs(driverX);
    mt.box(0.42, 0.12, 0.44, seatCol, sx, opts.floorY + 0.18, opts.frontSeatZ + 0.06);
    mt.box(0.42, 0.50, 0.10, shadeHex(seatCol, 0.92), sx, opts.floorY + 0.44, opts.frontSeatZ - 0.15, -0.18);
    mt.box(0.20, 0.14, 0.08, shadeHex(seatCol, 0.85), sx, opts.floorY + 0.74, opts.frontSeatZ - 0.20);
  }
  // tylna kanapa
  if (opts.rearSeatZ !== undefined) {
    mt.box(w * 0.88, 0.14, 0.44, seatCol, 0, opts.floorY + 0.20, opts.rearSeatZ + 0.08);
    mt.box(w * 0.88, 0.48, 0.11, shadeHex(seatCol, 0.92), 0, opts.floorY + 0.46, opts.rearSeatZ - 0.14, -0.16);
  }

  // prosta sylwetka kierowcy (tułów, głowa, ramiona na kierownicy)
  if (opts.hasDriver) {
    const dy = opts.floorY + 0.42;
    const dz = opts.frontSeatZ - 0.03;
    mt.box(0.34, 0.40, 0.18, 0x36342f, driverX, dy + 0.06, dz, -0.12);
    mt.ball(0.082, 0xb68f6d, driverX, dy + 0.36, dz + 0.01, 0.92, 1.12, 1.0, 0, 0, 0, 9, 7);
    mt.ball(0.088, 0x332b24, driverX, dy + 0.40, dz - 0.01, 0.98, 0.65, 1.08, 0.1, 0, 0, 8, 6);
    for (const s of [-1, 1]) {
      mt.rod([driverX + s * 0.15, dy + 0.20, dz + 0.04], [driverX + s * 0.13, wheelY + 0.03, wheelZ + 0.02], 0.038, 0.030, 0x36342f, 6);
    }
  }
}

/**
 * Wyprofilowane koło scalone w JEDNĄ geometrię (= 1 draw call na koło):
 * zaokrąglona opona (lathe), wgłębiona felga stalowa z 8 otworami wentylacyjnymi,
 * śruby i wypukły dekiel (albo szprychowe koło motocyklowe dla WSK).
 */
function buildWheelParts(
  r: number,
  w: number,
  capColor: number,
  rimColor: number,
  heavyLug = false,
  moto = false,
): Array<readonly [VehicleChannel, THREE.BufferGeometry]> {
  const b = new MeshAccumulator();
  const innerRim = moto ? 0.72 : 0.56;

  // Profilowana opona z zaokrąglonym barkiem
  const tireProf: V2[] = [
    [r * innerRim, -w * 0.46],
    [r * (innerRim + (1 - innerRim) * 0.5), -w * 0.50],
    [r * 0.93, -w * 0.47],
    [r * 1.00, -w * 0.32],
    [r * 1.00, w * 0.32],
    [r * 0.93, w * 0.47],
    [r * (innerRim + (1 - innerRim) * 0.5), w * 0.50],
    [r * innerRim, w * 0.46],
    [r * innerRim, -w * 0.46],
  ];
  b.lathe(tireProf, RUBBER, 0, 0, 0, 1, 1, Math.PI / 2, 24);

  if (moto) {
    // Obręcz chromowana, piasta z bębnem i 12 szprych (WSK-125)
    b.torus(r * 0.72, w * 0.26, CHROME, 0, 0, 0, 0, Math.PI / 2, 0, TWO_PI, 20, 6);
    b.cyl(r * 0.24, r * 0.24, w * 0.86, 14, 0x9aa0a4, 0, 0, 0, 0, 0, Math.PI / 2);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TWO_PI;
      const sy = Math.cos(a) * r * 0.70;
      const sz = Math.sin(a) * r * 0.70;
      const side = i % 2 === 0 ? 1 : -1;
      b.rod([side * w * 0.32, Math.cos(a) * r * 0.18, Math.sin(a) * r * 0.18], [0, sy, sz], 0.0045, 0.0045, CHROME, 4);
    }
    return [['paint', b.build(false)] as const];
  }

  if (heavyLug) {
    // klocki bieżnika terenowego (Star 266 / Ursus)
    const lugs = r > 0.65 ? 18 : 14;
    for (let i = 0; i < lugs; i++) {
      for (const s of [-1, 1]) {
        const a = ((i + (s > 0 ? 0.5 : 0)) / lugs) * TWO_PI;
        const lug = new THREE.BoxGeometry(w * 0.52, r * 0.065, r * 0.088);
        lug.rotateY(s * 0.52);
        lug.translate(s * w * 0.22, r * 0.995, 0);
        lug.rotateX(a);
        b.push(lug, 0x222425);
      }
    }
  }

  // Wgłębiona felga stalowa (rant + misa)
  b.lathe(
    [
      [r * 0.58, -w * 0.42],
      [r * 0.58, -w * 0.36],
      [r * 0.50, -w * 0.22],
      [r * 0.20, -w * 0.22],
      [r * 0.20, w * 0.22],
      [r * 0.50, w * 0.22],
      [r * 0.58, w * 0.36],
      [r * 0.58, w * 0.42],
    ],
    rimColor,
    0,
    0,
    0,
    1,
    1,
    Math.PI / 2,
    20,
  );
  b.cyl(r * 0.54, r * 0.54, w * 0.42, 18, rimColor, 0, 0, 0, 0, 0, Math.PI / 2);

  // 8 otworów wentylacyjnych + 5 śrub + wypukły dekiel po obu stronach
  for (const s of [-1, 1]) {
    const faceX = s * w * 0.225;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TWO_PI;
      b.box(0.014, r * 0.115, r * 0.095, 0x0f1011, faceX, Math.cos(a) * r * 0.42, Math.sin(a) * r * 0.42, a);
    }
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TWO_PI;
      b.cyl(r * 0.032, r * 0.032, 0.022, 6, DARK_CHROME, s * w * 0.24, Math.cos(a) * r * 0.22, Math.sin(a) * r * 0.22, 0, 0, Math.PI / 2);
    }
    b.ball(r * 0.31, capColor, s * w * 0.23, 0, 0, 0.36, 1, 1, 0, 0, 0, 12, 8);
    b.torus(r * 0.30, r * 0.022, capColor, s * w * 0.25, 0, 0, 0, Math.PI / 2, 0, TWO_PI, 14, 5);
  }

  return [['paint', b.build(false)] as const];
}

export function attachWheels(
  parent: THREE.Group,
  wheelsOut: THREE.Object3D[],
  frontPivotsOut: THREE.Object3D[],
  mats: VehicleMaterials,
  cache: VehicleResourceCache | undefined,
  r: number,
  w: number,
  xs: readonly number[],
  zs: readonly number[],
  capColor = CHROME,
  rimColor = 0x8e9390,
  heavyLug = false,
  spinMul = 1,
): void {
  const key = `w:${r.toFixed(3)}:${w.toFixed(3)}:${capColor}:${rimColor}:${heavyLug ? 1 : 0}`;
  let parts = cache?.wheels.get(key);
  if (!parts) {
    parts = buildWheelParts(r, w, capColor, rimColor, heavyLug);
    cache?.wheels.set(key, parts);
  }
  const frontZ = Math.max(...zs);
  for (const z of zs) {
    const isFront = Math.abs(z - frontZ) < 0.05 && zs.length > 1;
    for (const x of xs) {
      const steerPivot = new THREE.Group();
      steerPivot.position.set(x, r, z);
      const wheelSpin = new THREE.Group();
      if (spinMul !== 1) wheelSpin.userData.spin = spinMul;
      for (const [ch, geo] of parts) {
        const mesh = new THREE.Mesh(geo, mats[ch]);
        mesh.castShadow = false;
        mesh.receiveShadow = false;
        wheelSpin.add(mesh);
      }
      steerPivot.add(wheelSpin);
      parent.add(steerPivot);
      wheelsOut.push(wheelSpin);
      if (isFront) frontPivotsOut.push(steerPivot);
    }
  }
}

/** Dodaje obustronną (lewo + prawo) naklejkę jako JEDNĄ geometrię (= 1 draw call zamiast 2). */
function addPairedSideDecal(
  parent: THREE.Group,
  cache: VehicleResourceCache | undefined,
  text: string,
  bg: string,
  fg: string,
  w: number,
  h: number,
  absX: number,
  y: number,
  z: number,
  emissive = 0.15,
): void {
  const key = `d:${text}:${bg}:${fg}:${emissive}`;
  let entry = cache?.decals.get(key);
  if (!entry) {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = Math.max(48, Math.round((512 * h) / w));
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.fillStyle = fg;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `bold ${Math.round(c.height * 0.72)}px "DejaVu Sans Condensed", "Arial Narrow", Arial, sans-serif`;
    ctx.fillText(text, c.width / 2, c.height * 0.54, c.width * 0.92);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    const mat = new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: emissive, roughness: 0.65 });
    entry = { mat, tex };
    cache?.decals.set(key, entry);
  }
  const pKey = `pair:${w.toFixed(3)}:${h.toFixed(3)}:${absX.toFixed(3)}:${y.toFixed(3)}:${z.toFixed(3)}`;
  let geo = cache?.planes.get(pKey);
  if (!geo) {
    const p1 = new THREE.PlaneGeometry(w, h);
    p1.rotateY(Math.PI / 2);
    p1.translate(absX, y, z);
    const p2 = new THREE.PlaneGeometry(w, h);
    p2.rotateY(-Math.PI / 2);
    p2.translate(-absX, y, z);
    const g1 = p1.toNonIndexed();
    const g2 = p2.toNonIndexed();
    p1.dispose();
    p2.dispose();
    const pos = new Float32Array((g1.attributes.position.count + g2.attributes.position.count) * 3);
    const nor = new Float32Array(pos.length);
    const uv = new Float32Array((g1.attributes.uv.count + g2.attributes.uv.count) * 2);
    pos.set(g1.attributes.position.array as Float32Array, 0);
    pos.set(g2.attributes.position.array as Float32Array, g1.attributes.position.count * 3);
    nor.set(g1.attributes.normal.array as Float32Array, 0);
    nor.set(g2.attributes.normal.array as Float32Array, g1.attributes.normal.count * 3);
    uv.set(g1.attributes.uv.array as Float32Array, 0);
    uv.set(g2.attributes.uv.array as Float32Array, g1.attributes.uv.count * 2);
    g1.dispose();
    g2.dispose();
    geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    cache?.planes.set(pKey, geo);
  }
  parent.add(new THREE.Mesh(geo, entry.mat));
}

/** Dodaje teksturę napisu (PKS, MILICJA, tablica kierunkowa, kogut TAXI). */
export function addTextDecal(
  parent: THREE.Group,
  cache: VehicleResourceCache | undefined,
  text: string,
  bg: string,
  fg: string,
  w: number,
  h: number,
  x: number,
  y: number,
  z: number,
  ry = 0,
  emissive = 0.25,
): void {
  const key = `d:${text}:${bg}:${fg}:${emissive}`;
  let entry = cache?.decals.get(key);
  if (!entry) {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = Math.max(48, Math.round((512 * h) / w));
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.fillStyle = fg;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `bold ${Math.round(c.height * 0.72)}px "DejaVu Sans Condensed", "Arial Narrow", Arial, sans-serif`;
    ctx.fillText(text, c.width / 2, c.height * 0.54, c.width * 0.92);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    const mat =
      emissive >= 0.85
        ? new THREE.MeshBasicMaterial({ map: tex, toneMapped: false })
        : new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: emissive, roughness: 0.65 });
    entry = { mat, tex };
    cache?.decals.set(key, entry);
  }
  const pKey = `p:${w.toFixed(3)}:${h.toFixed(3)}`;
  let geo = cache?.planes.get(pKey);
  if (!geo) {
    geo = new THREE.PlaneGeometry(w, h);
    cache?.planes.set(pKey, geo);
  }
  const mesh = new THREE.Mesh(geo, entry.mat);
  mesh.position.set(x, y, z);
  mesh.rotation.y = ry;
  parent.add(mesh);
}

/**
 * Buduje kabinę osobową (słupki A/B/C, wyprofilowany dach, półprzezroczyste szyby z uszczelkami,
 * wycieraczki i lusterka) z realnym zwężeniem ku górze (tumblehome).
 */
export function addSedanGreenhouse(
  m: MultiChannelBuilder,
  opts: {
    color: number;
    roofColor?: number;
    paintTint: VertexTintFn;
    beltW: number;
    roofW: number;
    beltY: number;
    roofY: number;
    a0: number;
    a1: number;
    b: number;
    c1: number;
    c0: number;
    cPillarW: number;
    chromeTrim?: boolean;
  },
): void {
  const p = m.on('paint');
  const ch = m.on('chrome');
  const mt = m.on('matte');
  const gl = m.on('glass');
  const bw = opts.beltW * 0.5;
  const rw = opts.roofW * 0.5;
  const { beltY, roofY, a0, a1, b, c1, c0, cPillarW } = opts;
  const roofCol = opts.roofColor ?? opts.color;

  // 1. Obły dach z lekką wypukłością w obu osiach (loft z 6 stacji wzdłuż Z)
  const rZs = [c1 - 0.05, c1 + 0.08, (c1 + a1) * 0.5, a1 - 0.08, a1 + 0.05];
  const roofRings: V3[][] = [];
  for (let i = 0; i < rZs.length; i++) {
    const z = rZs[i];
    const endK = i === 0 || i === rZs.length - 1 ? 0.94 : 1.0;
    const crown = i === 2 ? 0.052 : i === 1 || i === 3 ? 0.044 : 0.012;
    const yEdge = i === 0 || i === rZs.length - 1 ? roofY - 0.014 : roofY;
    const xOut = rw * endK;
    roofRings.push([
      [0, yEdge - 0.016, z],
      [xOut * 0.92, yEdge - 0.014, z],
      [xOut, yEdge + 0.008, z],
      [xOut * 0.78, yEdge + crown * 0.78, z],
      [0, yEdge + crown, z],
      [-xOut * 0.78, yEdge + crown * 0.78, z],
      [-xOut, yEdge + 0.008, z],
      [-xOut * 0.92, yEdge - 0.014, z],
    ]);
  }
  p.loftClosed(roofRings, roofCol, { capStart: true, capEnd: true, tint: opts.paintTint });

  // 2. Przednia i tylna szyba (lekko zakrzywione, półprzezroczyste) + czarne uszczelki
  const makeCurvedGlass = (zBot: number, zTop: number, bow: number, isBack: boolean): void => {
    const rows: V3[][] = [];
    for (let i = 0; i <= 3; i++) {
      const t = i / 3;
      const y = beltY + (roofY - beltY) * t;
      const zBase = zBot + (zTop - zBot) * t;
      const hw = (bw - 0.035) * (1 - t) + (rw - 0.035) * t;
      const row: V3[] = [];
      for (let j = 0; j <= 6; j++) {
        const u = (j / 6) * 2 - 1; // -1..+1
        const curve = (1 - u * u) * bow;
        row.push([u * hw, y, zBase + curve]);
      }
      rows.push(row);
    }
    gl.loftOpen(rows, GLASS_TINT, { flip: isBack });
  };
  makeCurvedGlass(a0 - 0.01, a1 + 0.01, 0.045, false);
  makeCurvedGlass(c0 + 0.01, c1 - 0.01, -0.04, true);

  // 3. Szyby boczne (pochylone ku górze) + słupki A, B, C + ramki i uszczelki
  for (const s of [-1, 1]) {
    const xBot = s * (bw - 0.025);
    const xTop = s * (rw - 0.025);
    // boczna tafla szkła między słupkiem A i C
    const sideGlass: V3[][] = [
      [
        [xBot, beltY - 0.01, c0 + cPillarW * 0.55],
        [xBot, beltY - 0.01, b],
        [xBot, beltY - 0.01, a0 - 0.03],
      ],
      [
        [xTop, roofY - 0.01, c1 + cPillarW * 0.25],
        [xTop, roofY - 0.01, b],
        [xTop, roofY - 0.01, a1 - 0.03],
      ],
    ];
    // flip: s > 0 gwarantuje normalne na zewnątrz (+X po lewej, -X po prawej), by szyby boczne łapały odbicia!
    gl.loftOpen(sideGlass, GLASS_TINT, { flip: s > 0 });

    // Słupek A (smukły, pochylony zgodnie z przednią szybą)
    p.tint = opts.paintTint;
    p.rod([s * (bw - 0.02), beltY - 0.02, a0], [s * (rw - 0.02), roofY, a1], 0.032, 0.028, roofCol, 6);
    // Słupek B (między drzwiami przednimi i tylnymi)
    p.rod([s * (bw - 0.018), beltY - 0.02, b], [s * (rw - 0.018), roofY, b], 0.032, 0.030, roofCol, 6);
    // Słupek C (szeroki, wyprofilowany w łuk nadwozia)
    const cRows: V3[][] = [
      [
        [s * (bw - 0.004), beltY - 0.02, c0],
        [s * (bw - 0.004), beltY - 0.02, c0 + cPillarW],
        [s * (bw - 0.055), beltY - 0.02, c0 + cPillarW],
        [s * (bw - 0.055), beltY - 0.02, c0],
      ],
      [
        [s * (rw - 0.004), roofY, c1],
        [s * (rw - 0.004), roofY, c1 + cPillarW * 0.62],
        [s * (rw - 0.055), roofY, c1 + cPillarW * 0.62],
        [s * (rw - 0.055), roofY, c1],
      ],
    ];
    p.loftClosed(cRows, roofCol, { capStart: false, capEnd: false, flip: s < 0, tint: opts.paintTint });

    // Gumowe uszczelki okien i opcjonalna chromowana rynienka dachowa
    mt.rod([s * (bw - 0.01), beltY + 0.005, c0 + 0.04], [s * (bw - 0.01), beltY + 0.005, a0 - 0.02], 0.011, 0.011, BLACK, 5);
    if (opts.chromeTrim !== false) {
      ch.rod([s * (rw + 0.006), roofY + 0.006, c1 + 0.02], [s * (rw + 0.006), roofY + 0.006, a1 - 0.02], 0.011, 0.011, CHROME, 5);
      ch.rod([s * (bw + 0.004), beltY + 0.004, c0 + 0.06], [s * (bw + 0.004), beltY + 0.004, a0 - 0.02], 0.009, 0.009, CHROME, 5);
    }

    // Lusterka boczne na cienkiej nóżce
    const mz = a0 - 0.16;
    const mx = s * (bw + 0.01);
    const mAcc = opts.chromeTrim !== false ? ch : mt;
    const mCol = opts.chromeTrim !== false ? CHROME : BLACK;
    mAcc.rod([mx, beltY + 0.01, mz], [mx + s * 0.10, beltY + 0.06, mz - 0.01], 0.009, 0.008, mCol, 5);
    mAcc.box(0.11, 0.075, 0.036, mCol, mx + s * 0.13, beltY + 0.07, mz - 0.015);
    gl.box(0.095, 0.062, 0.006, GLASS_TINT, mx + s * 0.13, beltY + 0.07, mz - 0.036);
  }
  p.tint = null;

  // Uszczelki przedniej i tylnej szyby (góra/dół) + dwie wycieraczki
  mt.box(bw * 1.88, 0.024, 0.026, BLACK, 0, beltY + 0.004, a0 + 0.02);
  mt.box(rw * 1.86, 0.024, 0.026, BLACK, 0, roofY - 0.006, a1 + 0.02);
  mt.box(bw * 1.88, 0.024, 0.026, BLACK, 0, beltY + 0.004, c0 - 0.02);
  mt.box(rw * 1.86, 0.024, 0.026, BLACK, 0, roofY - 0.006, c1 - 0.02);
  for (const wx of [-0.34, 0.08]) {
    mt.rod([wx, beltY + 0.012, a0 + 0.035], [wx + 0.34, beltY + 0.125, a0 - 0.10], 0.006, 0.005, BLACK, 4);
  }
}

/** Szczeliny drzwi, pochylone szczeliny maski i bagażnika (przylegające do powierzchni!), klamki i listwa boczna. */
export function addPanelDetails(
  m: MultiChannelBuilder,
  opts: {
    halfW: number;
    doorZs: readonly number[];
    y0: number;
    y1: number;
    handleY: number;
    trimY: number;
    trimZ0: number;
    trimZ1: number;
    trimColor: number;
    trimH?: number;
    trimChrome?: boolean;
    /** [halfW, z0, y0, z1, y1, yFrontCenter] — linia szczeliny przylegająca dokładnie do pochyłej maski/klapy */
    hoodSeam?: [number, number, number, number, number, number];
    trunkSeam?: [number, number, number, number, number, number];
  },
): void {
  const mt = m.on('matte');
  const ch = m.on('chrome');
  const trimAcc = opts.trimChrome ? ch : mt;
  for (const s of [-1, 1]) {
    const x = s * (opts.halfW + 0.004);
    for (const z of opts.doorZs) {
      mt.box(0.008, opts.y1 - opts.y0, 0.011, 0x161617, x, (opts.y0 + opts.y1) * 0.5, z);
    }
    for (let i = 0; i < opts.doorZs.length - 1; i++) {
      const hz = opts.doorZs[i] + 0.13;
      ch.box(0.028, 0.022, 0.115, CHROME, x + s * 0.006, opts.handleY, hz);
      mt.box(0.012, 0.032, 0.13, 0x1c1c1e, x, opts.handleY, hz);
    }
    trimAcc.box(0.022, opts.trimH ?? 0.026, opts.trimZ1 - opts.trimZ0, opts.trimColor, x + s * 0.003, opts.trimY, (opts.trimZ0 + opts.trimZ1) * 0.5);
  }
  const drawSeam = (seam: [number, number, number, number, number, number]): void => {
    const [hw, z0, y0, z1, y1, yMid] = seam;
    for (const s of [-1, 1]) {
      mt.rod([s * hw, y0, z0], [s * hw, y1, z1], 0.0045, 0.0045, 0x151516, 4);
    }
    // poprzeczna krawędź z lekkim łukiem po krzywiźnie maski/klapy
    mt.rod([-hw, y1, z1], [0, yMid, z1], 0.0045, 0.0045, 0x151516, 4);
    mt.rod([0, yMid, z1], [hw, y1, z1], 0.0045, 0.0045, 0x151516, 4);
  };
  if (opts.hoodSeam) drawSeam(opts.hoodSeam);
  if (opts.trunkSeam) drawSeam(opts.trunkSeam);
}

/** Zderzak z zawiniętymi narożnikami, opcjonalną gumową listwą i kłami. */
export function addBumper(
  m: MultiChannelBuilder,
  w: number,
  y: number,
  z: number,
  dir: 1 | -1,
  opts: { chrome?: boolean; height?: number; depth?: number; guards?: boolean; color?: number } = {},
): void {
  const isChrome = opts.chrome !== false;
  const acc = isChrome ? m.on('chrome') : m.on('matte');
  const col = opts.color ?? (isChrome ? CHROME : TRIM_DARK);
  const h = opts.height ?? 0.11;
  const d = opts.depth ?? 0.085;
  acc.box(w, h, d, col, 0, y, z);
  for (const s of [-1, 1]) {
    acc.box(0.08, h, 0.34, col, s * (w * 0.5 - 0.02), y, z - dir * 0.14);
    if (opts.guards) {
      acc.box(0.055, h * 1.75, 0.075, col, s * (w * 0.27), y + 0.01, z + dir * (d * 0.5 + 0.025));
      m.on('matte').box(0.045, h * 1.4, 0.025, RUBBER, s * (w * 0.27), y + 0.01, z + dir * (d * 0.5 + 0.06));
    }
  }
  if (isChrome) {
    m.on('matte').box(w - 0.04, h * 0.28, d + 0.014, RUBBER, 0, y, z + dir * 0.006);
  } else {
    m.on('chrome').box(w - 0.04, 0.020, d + 0.012, CHROME, 0, y + h * 0.18, z + dir * 0.005);
  }
}

/** Prosty kogut TAXI na dach (1 draw call z tablicą przód+tył na jednej geometrii z multi-materialem). */
function addTaxiRoofSign(parent: THREE.Group, cache: VehicleResourceCache | undefined, text: string, y: number, z: number, w = 0.62, h = 0.20, d = 0.18): void {
  const key = `taxiSign:${text}`;
  let entry = cache?.decals.get(key);
  if (!entry) {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 96;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#ffc33a';
    ctx.fillRect(0, 0, 256, 96);
    ctx.fillStyle = '#16120a';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 54px "DejaVu Sans Condensed", Arial, sans-serif';
    ctx.fillText(text, 128, 52, 238);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
    entry = { mat, tex };
    cache?.decals.set(key, entry);
  }
  const sideKey = 'taxiSignSide';
  let sideEntry = cache?.decals.get(sideKey);
  if (!sideEntry) {
    const tex = new THREE.DataTexture(new Uint8Array([255, 195, 58, 255]), 1, 1);
    tex.needsUpdate = true;
    sideEntry = { mat: new THREE.MeshBasicMaterial({ color: 0xffb82c, toneMapped: false }), tex };
    cache?.decals.set(sideKey, sideEntry);
  }
  const pKey = `taxiBox:${w.toFixed(2)}:${h.toFixed(2)}:${d.toFixed(2)}`;
  let geo = cache?.planes.get(pKey);
  if (!geo) {
    geo = new THREE.BoxGeometry(w, h, d);
    cache?.planes.set(pKey, geo);
  }
  const matsArr = [sideEntry.mat, sideEntry.mat, sideEntry.mat, sideEntry.mat, entry.mat, entry.mat];
  const mesh = new THREE.Mesh(geo, matsArr);
  mesh.position.set(0, y, z);
  parent.add(mesh);
}

/** Prosta sylwetka LOD (> 60 m, 1 draw call, ~200–350 trójkątów z kołami w jednej bryle). */
export function buildLowLodVehicle(
  len: number,
  w: number,
  h: number,
  bodyColor: number,
  wheelR: number,
  wheelZs: readonly number[],
  cabinLen: number,
  cabinZ: number,
  cabinH: number,
  sillY = 0.28,
): THREE.BufferGeometry {
  const acc = new MeshAccumulator();
  const bodyH = Math.max(0.35, h - cabinH - sillY);
  acc.box(w * 0.98, bodyH, len * 0.98, bodyColor, 0, sillY + bodyH * 0.5, 0);
  if (cabinH > 0.1) {
    acc.box(w * 0.84, cabinH, cabinLen, shadeHex(bodyColor, 0.85), 0, sillY + bodyH + cabinH * 0.45, cabinZ);
    acc.box(w * 0.85, cabinH * 0.65, cabinLen * 0.86, 0x203038, 0, sillY + bodyH + cabinH * 0.44, cabinZ);
  }
  for (const z of wheelZs) {
    for (const s of [-1, 1]) {
      acc.cyl(wheelR, wheelR, 0.22, 8, RUBBER, s * (w * 0.44), wheelR, z, 0, 0, Math.PI / 2);
    }
  }
  return acc.build(false);
}

// ═════════════════════════════════════════════════════════════════════════════
//  1. FIAT 125p — 4,23 × 1,61 × 1,44 m
// ═════════════════════════════════════════════════════════════════════════════

function buildFiat125pData(color: number, opts: VehicleBuildOptions): CachedVehiclePart {
  const m = new MultiChannelBuilder();
  const wear = opts.wear ?? (opts.taxi ? 0.35 : 0.58);
  const wz = [-1.26, 1.25]; // rozstaw osi 2,505 m
  const wheelR = 0.31;
  const paintTint = makeCarPaintTint(0.24, wz, wheelR, wear, 125);
  const hw = 0.805; // szerokość 1,61 m

  const stations: BodyStation[] = [
    { z: -2.09, xSill: 0.68, xMid: 0.74, xBelt: 0.72, xDeck: 0.65, ySill: 0.28, yMid: 0.54, yBelt: 0.84, yCenter: 0.86 },
    { z: -1.96, xSill: 0.74, xMid: 0.79, xBelt: 0.77, xDeck: 0.69, ySill: 0.25, yMid: 0.56, yBelt: 0.89, yCenter: 0.92 },
    { z: -1.30, xSill: 0.76, xMid: hw, xBelt: 0.785, xDeck: 0.72, ySill: 0.24, yMid: 0.56, yBelt: 0.93, yCenter: 0.96 },
    { z: 0.78, xSill: 0.76, xMid: hw, xBelt: 0.785, xDeck: 0.72, ySill: 0.24, yMid: 0.56, yBelt: 0.935, yCenter: 0.965 },
    { z: 1.48, xSill: 0.75, xMid: 0.795, xBelt: 0.775, xDeck: 0.69, ySill: 0.25, yMid: 0.56, yBelt: 0.91, yCenter: 0.945 },
    { z: 1.98, xSill: 0.72, xMid: 0.78, xBelt: 0.755, xDeck: 0.66, ySill: 0.27, yMid: 0.55, yBelt: 0.87, yCenter: 0.90 },
    { z: 2.09, xSill: 0.66, xMid: 0.73, xBelt: 0.71, xDeck: 0.62, ySill: 0.30, yMid: 0.54, yBelt: 0.83, yCenter: 0.85 },
  ];

  loftBodyHull(m.on('paint'), stations, wz, wheelR, 0.37, color, paintTint, true);
  // Ciemne podwozie i wnęki nadkoli
  m.on('matte').box(1.18, 0.44, 3.85, 0x0f1011, 0, 0.46, 0);

  // Charakterystyczne podłużne przetłoczenia maski
  m.on('paint').tint = paintTint;
  for (const s of [-1, 1]) {
    m.on('paint').box(0.025, 0.016, 1.15, shadeHex(color, 0.92), s * 0.40, 0.945, 1.40, 0.042);
  }
  m.on('paint').tint = null;

  // Kabina (całkowita wysokość z dachem = 1,44 m)
  addSedanGreenhouse(m, {
    color,
    roofColor: opts.taxi ? opts.stripe ?? 0xefe3bd : color,
    paintTint,
    beltW: 1.54,
    roofW: 1.24,
    beltY: 0.94,
    roofY: 1.39,
    a0: 0.82,
    a1: 0.32,
    b: -0.24,
    c1: -0.88,
    c0: -1.28,
    cPillarW: 0.24,
    chromeTrim: true,
  });

  // Wnętrze + kierowca
  addCarInterior(m, {
    width: 1.36,
    floorY: 0.36,
    beltY: 0.93,
    dashZ: 0.66,
    frontSeatZ: -0.02,
    rearSeatZ: -0.82,
    hasDriver: !!opts.hasDriver,
  });

  // Szczeliny drzwi, klamki, listwa chromowana, szczeliny maski/bagażnika
  addPanelDetails(m, {
    halfW: hw,
    doorZs: [-1.06, -0.24, 0.70],
    y0: 0.30,
    y1: 0.92,
    handleY: 0.84,
    trimY: 0.58,
    trimZ0: -1.94,
    trimZ1: 1.94,
    trimColor: CHROME,
    trimH: 0.026,
    trimChrome: true,
    hoodSeam: [0.64, 0.84, 0.955, 1.96, 0.892, 0.904],
    trunkSeam: [0.64, -1.32, 0.950, -1.96, 0.912, 0.922],
  });

  // Szachownica TAXI po bokach (tylko strefa drzwi między nadkolami — bez kolizji z przetłoczeniem błotnika)
  if (opts.taxi) {
    for (const s of [-1, 1]) {
      for (let i = 0; i < 11; i++) {
        for (let row = 0; row < 2; row++) {
          const isBlack = (i + row) % 2 === 0;
          const acc = isBlack ? m.on('matte') : m.on('paint');
          acc.box(0.012, 0.072, 0.155, isBlack ? BLACK : 0xf2ebd4, s * (hw + 0.004), 0.78 - row * 0.072, -0.82 + i * 0.158);
        }
      }
    }
  }

  // Przód: czarna atrapa chłodnicy z poziomymi żeberkami i 4 okrągłe reflektory w chromowanych ramkach
  const mt = m.on('matte');
  const ch = m.on('chrome');
  mt.box(1.42, 0.22, 0.04, 0x0e0f10, 0, 0.72, 2.085);
  for (const y of [0.61, 0.83]) ch.box(1.46, 0.018, 0.048, CHROME, 0, y, 2.09);
  for (let i = 0; i < 4; i++) ch.box(0.62, 0.008, 0.044, 0x777b7c, 0, 0.655 + i * 0.042, 2.09);
  ch.box(0.11, 0.065, 0.052, 0x9c2c24, 0, 0.72, 2.094); // znaczek FSO/Polski Fiat
  for (const s of [-1, 1]) {
    addRoundHeadlight(m, s * 0.59, 0.72, 2.095, 0.078);
    addRoundHeadlight(m, s * 0.41, 0.72, 2.095, 0.068);
    m.on('paint').box(0.17, 0.045, 0.028, AMBER, s * 0.58, 0.55, 2.085);
    // Pionowe lampy tylne z chromowaną ramką
    ch.box(0.15, 0.28, 0.032, CHROME, s * 0.64, 0.71, -2.085);
    m.on('tail').box(0.115, 0.19, 0.040, 0xffffff, s * 0.64, 0.68, -2.094);
    m.on('paint').box(0.115, 0.065, 0.042, AMBER, s * 0.64, 0.805, -2.094);
  }
  ch.box(0.52, 0.042, 0.025, CHROME, 0, 0.82, -2.09);

  // Chromowane zderzaki z kłami (całkowita długość = 4,23 m)
  addBumper(m, 1.62, 0.43, 2.115, 1, { chrome: true, height: 0.105, depth: 0.075, guards: true });
  addBumper(m, 1.62, 0.43, -2.115, -1, { chrome: true, height: 0.105, depth: 0.075, guards: true });
  addPlate(m, 0, 0.33, 2.11, 0.44, 0.10, false);
  addPlate(m, 0, 0.64, -2.10, 0.44, 0.10, true);
  // wydech i antena
  ch.cyl(0.022, 0.022, 0.22, 8, 0x626564, -0.46, 0.25, -2.06, Math.PI / 2);
  ch.rod([0.68, 0.93, 0.94], [0.70, 1.56, 0.72], 0.004, 0.0025, CHROME, 4);

  return {
    channels: m.finish(),
    low: buildLowLodVehicle(4.23, 1.61, 1.44, color, wheelR, wz, 2.05, -0.22, 0.48, 0.25),
  };
}

// ═════════════════════════════════════════════════════════════════════════════
//  2. FIAT 126p „MALUCH” — 3,05 × 1,38 × 1,34 m
// ═════════════════════════════════════════════════════════════════════════════

function buildMaluchData(color: number, opts: VehicleBuildOptions): CachedVehiclePart {
  const m = new MultiChannelBuilder();
  const wear = opts.wear ?? (opts.taxi ? 0.35 : 0.6);
  const wz = [-0.88, 0.94]; // rozstaw osi 1,82 m, krótki tył za tylną osią (prawdziwy 126p)
  const wheelR = 0.255;
  const paintTint = makeCarPaintTint(0.22, wz, wheelR, wear, 126);
  const hw = 0.69; // szerokość 1,38 m

  // Prawdziwa proporcja Fiata 126p: 3,05 m dł., krótki ścięty tył nad silnikiem, wysokość całkowita 1,34 m
  const stations: BodyStation[] = [
    { z: -1.48, xSill: 0.58, xMid: 0.63, xBelt: 0.60, xDeck: 0.53, ySill: 0.26, yMid: 0.45, yBelt: 0.66, yCenter: 0.68 },
    { z: -1.36, xSill: 0.62, xMid: 0.67, xBelt: 0.64, xDeck: 0.57, ySill: 0.23, yMid: 0.49, yBelt: 0.78, yCenter: 0.81 },
    { z: -1.16, xSill: 0.64, xMid: hw, xBelt: 0.665, xDeck: 0.60, ySill: 0.22, yMid: 0.51, yBelt: 0.86, yCenter: 0.885 },
    { z: 0.62, xSill: 0.64, xMid: hw, xBelt: 0.665, xDeck: 0.60, ySill: 0.22, yMid: 0.51, yBelt: 0.86, yCenter: 0.885 },
    { z: 0.94, xSill: 0.64, xMid: hw, xBelt: 0.66, xDeck: 0.58, ySill: 0.22, yMid: 0.50, yBelt: 0.82, yCenter: 0.85 },
    { z: 1.24, xSill: 0.62, xMid: 0.675, xBelt: 0.645, xDeck: 0.56, ySill: 0.23, yMid: 0.49, yBelt: 0.76, yCenter: 0.79 },
    { z: 1.44, xSill: 0.60, xMid: 0.65, xBelt: 0.62, xDeck: 0.54, ySill: 0.25, yMid: 0.47, yBelt: 0.70, yCenter: 0.725 },
    { z: 1.50, xSill: 0.56, xMid: 0.61, xBelt: 0.59, xDeck: 0.50, ySill: 0.27, yMid: 0.45, yBelt: 0.65, yCenter: 0.67 },
  ];
  loftBodyHull(m.on('paint'), stations, wz, wheelR, 0.31, color, paintTint, true);
  m.on('matte').box(1.00, 0.36, 2.72, 0x0f1011, 0, 0.40, 0);

  // Kabina 2-drzwiowa: szerokie przednie drzwi + małe tylne okienko + stromo ścięty tył (wys. całkowita = 1,34 m!)
  addSedanGreenhouse(m, {
    color,
    roofColor: opts.taxi ? opts.stripe ?? 0xf0e5c2 : color,
    paintTint,
    beltW: 1.31,
    roofW: 1.05,
    beltY: 0.86,
    roofY: 1.288,
    a0: 0.62,
    a1: 0.18,
    b: -0.38,
    c1: -0.96,
    c0: -1.30,
    cPillarW: 0.22,
    chromeTrim: false,
  });

  addCarInterior(m, {
    width: 1.14,
    floorY: 0.32,
    beltY: 0.85,
    dashZ: 0.48,
    frontSeatZ: -0.10,
    rearSeatZ: -0.78,
    hasDriver: !!opts.hasDriver,
  });

  // Wyłącznie 2 drzwi (1 para klamek, brak tylnej szczeliny drzwi!) + przylegająca pochyła szczelina przedniej maski
  addPanelDetails(m, {
    halfW: hw,
    doorZs: [-0.38, 0.54],
    y0: 0.28,
    y1: 0.84,
    handleY: 0.75,
    trimY: 0.54,
    trimZ0: -0.90,
    trimZ1: 0.82,
    trimColor: BLACK,
    trimH: 0.030,
    hoodSeam: [0.54, 0.64, 0.865, 1.40, 0.728, 0.742],
  });

  const mt = m.on('matte');
  const ch = m.on('chrome');
  // Charakterystyczne kwadratowo-zaokrąglone reflektory i przetłoczenie wlotu na masce
  for (const s of [-1, 1]) {
    addRoundHeadlight(m, s * 0.47, 0.62, 1.49, 0.078, CHROME);
    m.on('paint').box(0.12, 0.042, 0.025, AMBER, s * 0.47, 0.50, 1.495);
    // Tylne pionowe lampki
    m.on('tail').box(0.095, 0.16, 0.038, 0xffffff, s * 0.54, 0.58, -1.485, 0.12);
    m.on('paint').box(0.095, 0.055, 0.042, AMBER, s * 0.54, 0.68, -1.468, 0.22);
    // Boczne skrzela wlotu powietrza do silnika za drzwiami
    for (let i = 0; i < 3; i++) mt.box(0.012, 0.014, 0.17, 0x111112, s * (hw + 0.002), 0.78 - i * 0.028, -1.06);
  }
  ch.box(0.18, 0.032, 0.022, CHROME, 0, 0.64, 1.505);
  // Żeberka chłodzenia silnika na tylnej klapie
  mt.box(0.80, 0.18, 0.022, 0x101112, 0, 0.74, -1.425, 0.44);
  for (let i = 0; i < 6; i++) {
    m.on('paint').box(0.78, 0.011, 0.030, shadeHex(color, 0.9), 0, 0.675 + i * 0.025, -1.462 + i * 0.012, 0.12);
  }
  // Zderzaki (długość całkowita = 3,05 m)
  addBumper(m, 1.39, 0.38, 1.525, 1, { chrome: !opts.taxi, height: 0.09, depth: 0.065, color: 0x2c2e30 });
  addBumper(m, 1.39, 0.38, -1.525, -1, { chrome: !opts.taxi, height: 0.09, depth: 0.065, color: 0x2c2e30 });
  addPlate(m, 0, 0.29, 1.52, 0.38, 0.095, false);
  addPlate(m, 0, 0.49, -1.505, 0.38, 0.095, true);
  ch.cyl(0.018, 0.018, 0.15, 7, 0x5c5f5e, 0.38, 0.24, -1.46, Math.PI / 2);

  return {
    channels: m.finish(),
    low: buildLowLodVehicle(3.05, 1.38, 1.34, color, wheelR, wz, 1.55, -0.24, 0.44, 0.22),
  };
}

// ═════════════════════════════════════════════════════════════════════════════
//  3. FSO POLONEZ 1500 — 4,27 × 1,65 × 1,38 m
// ═════════════════════════════════════════════════════════════════════════════

function buildPolonezData(color: number, opts: VehicleBuildOptions): CachedVehiclePart {
  const m = new MultiChannelBuilder();
  const wear = opts.wear ?? (opts.taxi ? 0.35 : 0.55);
  const wz = [-1.26, 1.25];
  const wheelR = 0.305;
  const paintTint = makeCarPaintTint(0.24, wz, wheelR, wear, 1500);
  const hw = 0.825; // szerokość 1,65 m

  // Charakterystyczna klinowa sylwetka Giugiaro: niski opadający przód, wyższy tył fastback
  const stations: BodyStation[] = [
    { z: -2.10, xSill: 0.72, xMid: 0.77, xBelt: 0.75, xDeck: 0.68, ySill: 0.29, yMid: 0.56, yBelt: 0.90, yCenter: 0.92 },
    { z: -1.94, xSill: 0.76, xMid: 0.81, xBelt: 0.79, xDeck: 0.72, ySill: 0.25, yMid: 0.57, yBelt: 0.93, yCenter: 0.955 },
    { z: -1.10, xSill: 0.78, xMid: hw, xBelt: 0.805, xDeck: 0.74, ySill: 0.24, yMid: 0.57, yBelt: 0.93, yCenter: 0.955 },
    { z: 0.90, xSill: 0.78, xMid: hw, xBelt: 0.80, xDeck: 0.73, ySill: 0.24, yMid: 0.56, yBelt: 0.915, yCenter: 0.945 },
    { z: 1.58, xSill: 0.76, xMid: 0.81, xBelt: 0.78, xDeck: 0.70, ySill: 0.25, yMid: 0.54, yBelt: 0.84, yCenter: 0.87 },
    { z: 2.04, xSill: 0.72, xMid: 0.78, xBelt: 0.745, xDeck: 0.66, ySill: 0.27, yMid: 0.51, yBelt: 0.75, yCenter: 0.775 },
    { z: 2.12, xSill: 0.68, xMid: 0.74, xBelt: 0.71, xDeck: 0.63, ySill: 0.30, yMid: 0.50, yBelt: 0.72, yCenter: 0.74 },
  ];
  loftBodyHull(m.on('paint'), stations, wz, wheelR, 0.37, color, paintTint, true);
  m.on('matte').box(1.22, 0.44, 3.92, 0x0f1011, 0, 0.46, 0);

  // Klinowa kabina fastback (wysokość całkowita = 1,38 m)
  addSedanGreenhouse(m, {
    color,
    paintTint,
    beltW: 1.58,
    roofW: 1.24,
    beltY: 0.92,
    roofY: 1.33,
    a0: 0.98,
    a1: 0.38,
    b: -0.22,
    c1: -0.76,
    c0: -1.78,
    cPillarW: 0.34,
    chromeTrim: false,
  });

  addCarInterior(m, {
    width: 1.40,
    floorY: 0.35,
    beltY: 0.91,
    dashZ: 0.78,
    frontSeatZ: 0.04,
    rearSeatZ: -0.80,
    hasDriver: !!opts.hasDriver,
  });

  addPanelDetails(m, {
    halfW: hw,
    doorZs: [-1.08, -0.22, 0.76],
    y0: 0.30,
    y1: 0.90,
    handleY: 0.82,
    trimY: 0.54,
    trimZ0: -1.96,
    trimZ1: 1.98,
    trimColor: opts.taxi ? 0xdca83a : TRIM_DARK,
    trimH: opts.taxi ? 0.045 : 0.075,
    trimChrome: false,
    hoodSeam: [0.65, 0.96, 0.935, 2.02, 0.772, 0.785],
  });

  const mt = m.on('matte');
  const ch = m.on('chrome');
  // Czarny pas przedni z 4 reflektorami
  mt.box(1.50, 0.19, 0.045, 0x101112, 0, 0.635, 2.115);
  for (let i = 0; i < 3; i++) mt.box(0.60, 0.009, 0.052, 0x45484a, 0, 0.585 + i * 0.048, 2.12);
  ch.box(0.12, 0.046, 0.055, CHROME, 0, 0.635, 2.122);
  for (const s of [-1, 1]) {
    addRoundHeadlight(m, s * 0.62, 0.635, 2.122, 0.074, CHROME, false);
    addRoundHeadlight(m, s * 0.44, 0.635, 2.122, 0.066, CHROME, false);
    m.on('paint').box(0.18, 0.045, 0.032, AMBER, s * 0.60, 0.495, 2.16);
    // Charakterystyczne kratki wlotowe na słupku C
    for (let i = 0; i < 3; i++) mt.box(0.014, 0.016, 0.16, 0x121314, s * (hw - 0.055), 0.99 + i * 0.036, -1.36 + i * 0.06);
    // Szerokie poziome tylne lampy
    m.on('tail').box(0.36, 0.135, 0.040, 0xffffff, s * 0.54, 0.74, -2.108);
    m.on('paint').box(0.11, 0.135, 0.044, AMBER, s * 0.67, 0.74, -2.108);
  }
  // Czarna blenda między tylnymi lampami i gumowy spojlerek na tylnej klapie
  mt.box(1.50, 0.19, 0.035, 0x101112, 0, 0.74, -2.10);
  mt.box(1.34, 0.036, 0.12, 0x161718, 0, 0.945, -1.96, 0.18);

  // Grube plastikowe zderzaki z lat 80. (długość = 4,27 m)
  addBumper(m, 1.66, 0.42, 2.135, 1, { chrome: false, height: 0.165, depth: 0.125 });
  addBumper(m, 1.66, 0.42, -2.135, -1, { chrome: false, height: 0.165, depth: 0.125 });
  addPlate(m, 0, 0.34, 2.20, 0.44, 0.10, false);
  addPlate(m, 0, 0.58, -2.115, 0.44, 0.10, true);
  ch.cyl(0.022, 0.022, 0.20, 7, 0x5d605f, 0.48, 0.25, -2.08, Math.PI / 2);

  return {
    channels: m.finish(),
    low: buildLowLodVehicle(4.27, 1.65, 1.38, color, wheelR, wz, 2.25, -0.35, 0.44, 0.24),
  };
}

// ═════════════════════════════════════════════════════════════════════════════
//  4. WOŁGA GAZ-24 — 4,74 × 1,80 × 1,49 m (czarna limuzyna VIP TAXI)
// ═════════════════════════════════════════════════════════════════════════════

function buildWolgaData(color: number, opts: VehicleBuildOptions): CachedVehiclePart {
  const m = new MultiChannelBuilder();
  const wear = opts.wear ?? 0.22;
  const wz = [-1.42, 1.38]; // rozstaw osi 2,80 m
  const wheelR = 0.34;
  const paintTint = makeCarPaintTint(0.25, wz, wheelR, wear, 24);
  const hw = 0.90; // szerokość 1,80 m

  const stations: BodyStation[] = [
    { z: -2.33, xSill: 0.78, xMid: 0.84, xBelt: 0.82, xDeck: 0.74, ySill: 0.29, yMid: 0.58, yBelt: 0.91, yCenter: 0.94 },
    { z: -2.12, xSill: 0.83, xMid: 0.89, xBelt: 0.87, xDeck: 0.78, ySill: 0.26, yMid: 0.60, yBelt: 0.96, yCenter: 0.99 },
    { z: -1.40, xSill: 0.85, xMid: hw, xBelt: 0.88, xDeck: 0.80, ySill: 0.25, yMid: 0.60, yBelt: 0.98, yCenter: 1.015 },
    { z: 0.96, xSill: 0.85, xMid: hw, xBelt: 0.88, xDeck: 0.80, ySill: 0.25, yMid: 0.60, yBelt: 0.99, yCenter: 1.025 },
    { z: 1.78, xSill: 0.84, xMid: 0.89, xBelt: 0.865, xDeck: 0.77, ySill: 0.26, yMid: 0.60, yBelt: 0.96, yCenter: 1.00 },
    { z: 2.24, xSill: 0.80, xMid: 0.86, xBelt: 0.83, xDeck: 0.73, ySill: 0.28, yMid: 0.58, yBelt: 0.91, yCenter: 0.94 },
    { z: 2.33, xSill: 0.74, xMid: 0.80, xBelt: 0.77, xDeck: 0.68, ySill: 0.31, yMid: 0.57, yBelt: 0.87, yCenter: 0.89 },
  ];
  loftBodyHull(m.on('paint'), stations, wz, wheelR, 0.41, color, paintTint, true);
  m.on('matte').box(1.36, 0.46, 4.35, 0x0e0f10, 0, 0.48, 0);

  // Centralne przetłoczenie długiej maski GAZ-24
  m.on('paint').tint = paintTint;
  m.on('paint').box(0.08, 0.022, 1.25, shadeHex(color, 1.1), 0, 1.005, 1.56, 0.045);
  m.on('paint').tint = null;

  // Kabina (całkowita wysokość = 1,49 m)
  addSedanGreenhouse(m, {
    color,
    paintTint,
    beltW: 1.72,
    roofW: 1.38,
    beltY: 0.99,
    roofY: 1.44,
    a0: 0.94,
    a1: 0.40,
    b: -0.22,
    c1: -0.96,
    c0: -1.40,
    cPillarW: 0.30,
    chromeTrim: true,
  });

  addCarInterior(m, {
    width: 1.54,
    floorY: 0.38,
    beltY: 0.98,
    dashZ: 0.78,
    frontSeatZ: 0.04,
    rearSeatZ: -0.88,
    hasDriver: !!opts.hasDriver,
    seatColor: 0x4b2420,
  });

  addPanelDetails(m, {
    halfW: hw,
    doorZs: [-1.18, -0.22, 0.82],
    y0: 0.32,
    y1: 0.97,
    handleY: 0.88,
    trimY: 0.62,
    trimZ0: -2.20,
    trimZ1: 2.20,
    trimColor: CHROME,
    trimH: 0.036,
    trimChrome: true,
    hoodSeam: [0.71, 0.96, 1.012, 2.22, 0.932, 0.948],
    trunkSeam: [0.71, -1.42, 1.005, -2.14, 0.978, 0.990],
  });
  // Złoty pasek VIP wzdłuż przetłoczenia (jeśli TAXI)
  if (opts.taxi) {
    for (const s of [-1, 1]) m.on('chrome').box(0.016, 0.022, 4.32, 0xe5b93a, s * (hw + 0.005), 0.92, 0);
  }

  // Imponujący chromowany grill GAZ-24 z pionowymi żebrami i 2 dużymi okrągłymi reflektorami
  const mt = m.on('matte');
  const ch = m.on('chrome');
  mt.box(1.56, 0.28, 0.05, 0x0e0f10, 0, 0.74, 2.325);
  for (const y of [0.60, 0.88]) ch.box(1.60, 0.026, 0.06, CHROME, 0, y, 2.332);
  for (let i = -8; i <= 8; i++) ch.box(0.018, 0.26, 0.058, CHROME, i * 0.065, 0.74, 2.332);
  for (const s of [-1, 1]) {
    addRoundHeadlight(m, s * 0.68, 0.75, 2.335, 0.102, CHROME);
    m.on('paint').box(0.18, 0.048, 0.032, AMBER, s * 0.66, 0.56, 2.33);
    // Pionowe chromowane lampy tylne z pionowym podziałem
    ch.box(0.16, 0.34, 0.036, CHROME, s * 0.74, 0.74, -2.328);
    m.on('tail').box(0.12, 0.24, 0.044, 0xffffff, s * 0.74, 0.71, -2.336);
    m.on('paint').box(0.12, 0.065, 0.046, AMBER, s * 0.74, 0.86, -2.336);
    // ozdobna chromowana kratka na słupku C
    ch.box(0.016, 0.14, 0.06, CHROME, s * (hw - 0.06), 1.16, -1.16);
  }
  addBumper(m, 1.82, 0.44, 2.37, 1, { chrome: true, height: 0.13, depth: 0.095, guards: true });
  addBumper(m, 1.82, 0.44, -2.37, -1, { chrome: true, height: 0.13, depth: 0.095, guards: true });
  addPlate(m, 0, 0.32, 2.37, 0.44, 0.10, false);
  addPlate(m, 0, 0.66, -2.34, 0.44, 0.10, true);
  ch.cyl(0.025, 0.025, 0.24, 8, 0x6c706e, -0.56, 0.26, -2.30, Math.PI / 2);

  return {
    channels: m.finish(),
    low: buildLowLodVehicle(4.74, 1.80, 1.49, color, wheelR, wz, 2.20, -0.22, 0.48, 0.26),
  };
}

// ═════════════════════════════════════════════════════════════════════════════
//  5. ŻUK A-06 (4,48 × 1,76 × 2,10 m) i NYSA 522 MO (4,51 × 1,79 × 1,99 m)
// ═════════════════════════════════════════════════════════════════════════════

function buildVanData(kind: 'zuk' | 'nysa', color: number, opts: VehicleBuildOptions): CachedVehiclePart {
  const m = new MultiChannelBuilder();
  const isZuk = kind === 'zuk';
  const wear = opts.wear ?? (isZuk ? 0.72 : 0.38);
  const wz = [-1.35, 1.35]; // rozstaw osi 2,70 m
  const wheelR = 0.35;
  const hw = isZuk ? 0.88 : 0.895; // 1,76 m / 1,79 m
  const roofH = isZuk ? 2.08 : 1.98;
  const halfLen = isZuk ? 2.21 : 2.23;
  const paintTint = makeCarPaintTint(0.32, wz, wheelR, wear, isZuk ? 606 : 522);

  // Dolna część furgonu (od progu do linii okien y ~ 1,28) z obłym przodem i wyciętymi nadkolami
  const stations: BodyStation[] = isZuk
    ? [
        { z: -halfLen, xSill: 0.80, xMid: 0.85, xBelt: 0.84, xDeck: 0.78, ySill: 0.36, yMid: 0.78, yBelt: 1.28, yCenter: 1.30 },
        { z: -2.06, xSill: 0.84, xMid: hw, xBelt: hw - 0.01, xDeck: 0.82, ySill: 0.33, yMid: 0.80, yBelt: 1.30, yCenter: 1.31 },
        { z: 1.56, xSill: 0.84, xMid: hw, xBelt: hw - 0.01, xDeck: 0.82, ySill: 0.33, yMid: 0.80, yBelt: 1.30, yCenter: 1.31 },
        { z: 1.96, xSill: 0.82, xMid: 0.86, xBelt: 0.83, xDeck: 0.74, ySill: 0.35, yMid: 0.78, yBelt: 1.24, yCenter: 1.28 },
        { z: 2.15, xSill: 0.76, xMid: 0.82, xBelt: 0.78, xDeck: 0.68, ySill: 0.38, yMid: 0.76, yBelt: 1.12, yCenter: 1.18 },
        { z: halfLen, xSill: 0.68, xMid: 0.75, xBelt: 0.72, xDeck: 0.62, ySill: 0.42, yMid: 0.74, yBelt: 1.02, yCenter: 1.08 },
      ]
    : [
        { z: -halfLen, xSill: 0.80, xMid: 0.85, xBelt: 0.83, xDeck: 0.76, ySill: 0.35, yMid: 0.76, yBelt: 1.25, yCenter: 1.27 },
        { z: -2.06, xSill: 0.84, xMid: hw, xBelt: hw - 0.01, xDeck: 0.82, ySill: 0.32, yMid: 0.78, yBelt: 1.27, yCenter: 1.29 },
        { z: 1.68, xSill: 0.84, xMid: hw, xBelt: hw - 0.01, xDeck: 0.82, ySill: 0.32, yMid: 0.78, yBelt: 1.27, yCenter: 1.29 },
        { z: 2.02, xSill: 0.81, xMid: 0.86, xBelt: 0.82, xDeck: 0.73, ySill: 0.34, yMid: 0.76, yBelt: 1.20, yCenter: 1.25 },
        { z: 2.18, xSill: 0.74, xMid: 0.81, xBelt: 0.76, xDeck: 0.66, ySill: 0.38, yMid: 0.74, yBelt: 1.08, yCenter: 1.14 },
        { z: halfLen, xSill: 0.66, xMid: 0.73, xBelt: 0.69, xDeck: 0.58, ySill: 0.42, yMid: 0.72, yBelt: 0.98, yCenter: 1.04 },
      ];
  loftBodyHull(m.on('paint'), stations, wz, wheelR, 0.42, color, paintTint, false);
  m.on('matte').box(1.32, 0.50, 4.10, 0x0f1011, 0, 0.58, 0);

  // Górna nadbudowa i zaokrąglony dach (loftowany od pasa okien do dachu)
  const p = m.on('paint');
  const gl = m.on('glass');
  const mt = m.on('matte');
  const ch = m.on('chrome');

  const beltY = isZuk ? 1.29 : 1.26;
  const frontTopZ = isZuk ? 1.38 : 1.56;
  const frontBotZ = isZuk ? 1.78 : 1.94;
  const rearTopZ = isZuk ? -2.08 : -2.06;
  const rearBotZ = -halfLen + 0.02;

  // Dach furgonu (styka się szczelnie z górnym pasem ścian na całej długości od rearBotZ do frontTopZ!)
  const roofEdgeY = roofH - 0.08;
  const roofSts: Array<[number, number, number, number]> = [
    [rearBotZ + 0.02, 0.77, roofEdgeY - 0.04, roofH - 0.04],
    [rearTopZ + 0.10, 0.815, roofEdgeY, roofH + 0.015],
    [0, 0.82, roofEdgeY, roofH + 0.025],
    [frontTopZ - 0.06, 0.815, roofEdgeY, roofH + 0.015],
    [frontTopZ + 0.09, 0.77, roofEdgeY - 0.04, roofH - 0.045],
  ];
  const rRings: V3[][] = [];
  for (const [z, xw, ye, yc] of roofSts) {
    rRings.push([
      [0, ye - 0.02, z],
      [xw, ye - 0.01, z],
      [xw * 0.97, ye + (yc - ye) * 0.52, z],
      [xw * 0.65, yc - 0.01, z],
      [0, yc, z],
      [-xw * 0.65, yc - 0.01, z],
      [-xw * 0.97, ye + (yc - ye) * 0.52, z],
      [-xw, ye - 0.01, z],
    ]);
  }
  p.loftClosed(rRings, color, { capStart: true, capEnd: true, creaseCols: [1, 7], tint: paintTint });

  // Górne blaszane ściany dla Żuka (z ostrymi krawędziami u dołu i góry boku = idealne normalne, zero czarnego pasa!) vs okna Nysy
  if (isZuk) {
    const cargoRings: V3[][] = [];
    for (const [z, xw, xt] of [
      [-halfLen + 0.01, 0.84, 0.79],
      [-2.04, hw - 0.006, 0.812],
      [0.64, hw - 0.006, 0.812],
    ] as const) {
      const xm = (xw + xt) * 0.5 + 0.008;
      const ym = (beltY + roofEdgeY) * 0.5;
      cargoRings.push([
        [0, beltY - 0.02, z],
        [xw, beltY - 0.02, z], // kol 1: ostra krawędź progu górnej burty
        [xm, ym, z],
        [xt, roofEdgeY, z],    // kol 3: ostra krawędź okapu dachu
        [0, roofEdgeY + 0.01, z],
        [-xt, roofEdgeY, z],   // kol 5
        [-xm, ym, z],
        [-xw, beltY - 0.02, z], // kol 7
      ]);
    }
    p.loftClosed(cargoRings, color, { capStart: true, capEnd: true, creaseCols: [1, 3, 5, 7], tint: paintTint });
    // Przetłoczenia faliste burt Żuka
    p.tint = paintTint;
    for (const s of [-1, 1]) {
      for (let i = 0; i < 6; i++) {
        const yRib = 0.95 + i * 0.145;
        const tH = Math.max(0, (yRib - beltY) / Math.max(0.1, roofEdgeY - beltY));
        const xRib = yRib > beltY ? (hw - 0.006) * (1 - tH) + 0.812 * tH + 0.008 : hw + 0.002;
        p.box(0.018, 0.030, 2.52, shadeHex(color, i % 2 ? 0.92 : 1.06), s * xRib, yRib, -0.78);
      }
    }
    p.tint = null;
  } else {
    // Nysa 522 MO: równoległe pionowe słupki okien, pełny górny wieniec stykający się z dachem i widoczne szyby boczne!
    const midPosts = [-1.22, -0.34, 0.54, 1.48];
    const xPostBot = hw - 0.014;
    const xPostTop = 0.812;
    const tiltX = Math.atan2(xPostBot - xPostTop, roofEdgeY - beltY);
    const pLen = Math.hypot(xPostBot - xPostTop, roofEdgeY - beltY) + 0.04;
    const pMidX = (xPostBot + xPostTop) * 0.5;
    const pMidY = (beltY + roofEdgeY) * 0.5;

    for (const s of [-1, 1]) {
      // Szyby boczne z normalnymi na zewnątrz (flip: s > 0) — wyraźnie przyciemnione i z odbiciem!
      gl.loftOpen(
        [
          [
            [s * (hw - 0.028), beltY, rearBotZ + 0.12],
            [s * (hw - 0.028), beltY, frontBotZ - 0.14],
          ],
          [
            [s * 0.798, roofEdgeY - 0.01, rearBotZ + 0.12],
            [s * 0.798, roofEdgeY - 0.01, frontTopZ + 0.02],
          ],
        ],
        GLASS_TINT,
        { flip: s > 0 },
      );
      p.tint = paintTint;
      // Równoległe słupki międzyokienne (identyczny kąt dla wszystkich!)
      for (const pz of midPosts) {
        p.box(0.046, pLen, 0.072, color, s * pMidX, pMidY, pz, 0, 0, s * tiltX);
        mt.box(0.052, pLen - 0.06, 0.018, BLACK, s * pMidX, pMidY, pz, 0, 0, s * tiltX);
      }
      // Ciągły górny pas (wieniec) nad oknami — łączy bez szczeliny ściany boczne z dachem!
      p.box(0.062, 0.085, frontTopZ - rearBotZ, color, s * (xPostTop - 0.01), roofEdgeY - 0.02, (frontTopZ + rearBotZ) * 0.5);
      // Gumowa uszczelka wzdłuż dolnej i górnej linii szyb bocznych
      mt.box(0.036, 0.028, frontBotZ - rearBotZ - 0.24, BLACK, s * (hw - 0.016), beltY + 0.008, (frontBotZ + rearBotZ - 0.04) * 0.5);
      mt.box(0.036, 0.026, frontTopZ - rearBotZ - 0.12, BLACK, s * (xPostTop - 0.005), roofEdgeY - 0.055, (frontTopZ + rearBotZ) * 0.5);
      // Pełny narożnik tylny łączący ścianę boczną, tył i dach
      p.box(0.085, pLen, 0.22, color, s * (pMidX - 0.01), pMidY, rearBotZ + 0.11, 0, 0, s * tiltX);
      // Ostry, czysty niebieski pas MILICJI
      if (opts.stripe !== undefined) {
        p.box(0.022, 0.26, 4.14, opts.stripe, s * (hw + 0.010), 1.07, -0.02);
      }
      p.tint = null;
    }
    if (opts.stripe !== undefined) {
      p.box(1.58, 0.26, 0.024, opts.stripe, 0, 1.07, -halfLen - 0.008);
    }
    // Górna belka i słupek środkowy tylnej ściany (łączące się bezpośrednio z dachem)
    p.box(1.64, 0.18, 0.08, color, 0, roofEdgeY - 0.06, rearBotZ + 0.04);
    p.box(0.14, roofEdgeY - beltY + 0.04, 0.08, color, 0, pMidY, rearBotZ + 0.04);
  }

  // Drzwi kabiny, przednie słupki A i dzielona szyba czołowa
  const tilt = Math.atan2(frontTopZ - frontBotZ, roofEdgeY - beltY);
  const wLen = Math.hypot(frontTopZ - frontBotZ, roofEdgeY - beltY);
  const wMidY = (beltY + roofEdgeY) * 0.5;
  const wMidZ = (frontBotZ + frontTopZ) * 0.5;
  for (const s of [-1, 1]) {
    // słupek A łączący dokładnie bok z przednim narożnikiem dachu
    p.rod([s * (hw - 0.02), beltY - 0.02, frontBotZ - 0.02], [s * 0.805, roofEdgeY, frontTopZ + 0.02], 0.040, 0.036, color, 6);
    if (isZuk) {
      // okno drzwi kierowcy / pasażera Żuka (normalne na zewnątrz: flip: s > 0)
      gl.loftOpen(
        [
          [
            [s * (hw - 0.025), beltY, 0.64],
            [s * (hw - 0.025), beltY, 1.66],
          ],
          [
            [s * 0.805, roofEdgeY, 0.64],
            [s * 0.805, roofEdgeY, frontTopZ + 0.02],
          ],
        ],
        GLASS_TINT,
        { flip: s > 0 },
      );
      p.box(0.055, 0.075, frontTopZ - 0.60, color, s * 0.805, roofEdgeY - 0.02, (frontTopZ + 0.64) * 0.5);
      mt.rod([s * (hw - 0.02), beltY, 0.64], [s * (hw - 0.02), beltY, 1.66], 0.014, 0.014, BLACK, 4);
    }
    // dzielona przednia szyba w 4-listwowej gumowej ramce (przezroczysta!)
    addWindowFrame(mt, 0.76, wLen, s * 0.39, wMidY, wMidZ, tilt, 0, 0.038, false);
    gl.box(0.70, wLen - 0.06, 0.016, GLASS_TINT, s * 0.39, wMidY, wMidZ + 0.004, tilt);
    mt.rod([s * 0.28, beltY + 0.04, frontBotZ + 0.04], [s * 0.52, beltY + 0.34, frontBotZ - 0.14], 0.007, 0.005, BLACK, 4);

    // lusterka boczne na wysięgnikach
    const mz = isZuk ? 1.44 : 1.56;
    mt.rod([s * hw, 1.48, mz], [s * (hw + 0.18), 1.54, mz + 0.08], 0.010, 0.010, BLACK, 5);
    mt.box(0.11, 0.19, 0.028, BLACK, s * (hw + 0.19), 1.58, mz + 0.08);

    // klamka drzwi i szczeliny
    const dz0 = isZuk ? 0.64 : 0.74;
    const dz1 = isZuk ? 1.52 : 1.62;
    for (const dz of [dz0, dz1]) mt.box(0.008, 1.02, 0.012, 0x161617, s * (hw + 0.003), 1.04, dz);
    ch.box(0.032, 0.024, 0.12, CHROME, s * (hw + 0.01), 1.20, dz0 + 0.14);

    // reflektory, kierunkowskazy, tylne lampy
    addRoundHeadlight(m, s * 0.62, 0.84, halfLen - 0.01, 0.098, CHROME);
    m.on('paint').ball(0.040, AMBER, s * 0.62, 0.65, halfLen - 0.01, 1, 1, 0.45, 0, 0, 0, 8);
    m.on('tail').box(0.095, 0.19, 0.038, 0xffffff, s * 0.76, 0.82, -halfLen - 0.005);
    m.on('paint').box(0.095, 0.065, 0.042, AMBER, s * 0.76, 0.95, -halfLen - 0.005);
  }
  // Środkowy słupek szyby przedniej
  p.rod([0, beltY - 0.01, frontBotZ + 0.01], [0, roofH - 0.08, frontTopZ + 0.01], 0.028, 0.026, color, 6);

  // Charakterystyczny przód: Żuk ma żebrowany pysk i garb maski; Nysa ma wąs chromowany
  if (isZuk) {
    mt.box(0.84, 0.34, 0.032, 0x101112, 0, 0.85, halfLen - 0.005);
    for (let i = 0; i < 5; i++) ch.box(0.82, 0.022, 0.048, CHROME, 0, 0.72 + i * 0.065, halfLen + 0.004);
    p.ball(0.46, color, 0, 1.16, 1.84, 0.80, 0.28, 0.62, 0.34, 0, 0, 14);
  } else {
    for (const y of [0.74, 0.82, 0.90]) mt.box(0.72, 0.028, 0.03, 0x101112, 0, y, halfLen - 0.005);
    ch.box(0.96, 0.038, 0.035, CHROME, 0, 1.04, halfLen - 0.015, -0.32);
    p.ball(0.48, color, 0, 1.11, 1.94, 0.96, 0.34, 0.60, 0.28, 0, 0, 14);
  }

  // Tylne drzwi dwuskrzydłowe z przejrzystymi okienkami w gumowych uszczelkach
  mt.box(0.014, 1.32, 0.016, 0x151516, 0, 1.20, -halfLen - 0.004);
  for (const s of [-1, 1]) {
    addWindowFrame(mt, 0.56, 0.38, s * 0.34, 1.54, -halfLen + 0.004, 0, 0, 0.032, false);
    gl.box(0.49, 0.31, 0.016, GLASS_TINT, s * 0.34, 1.54, -halfLen);
  }
  ch.box(0.028, 0.14, 0.038, CHROME, 0.065, 1.10, -halfLen - 0.008);

  // Wnętrze kabiny + ławki pasażerów w Nysie + kierowca
  addCarInterior(m, {
    width: 1.52,
    floorY: 0.64,
    beltY: beltY - 0.04,
    dashZ: 1.58,
    frontSeatZ: 0.96,
    rearSeatZ: isZuk ? undefined : -0.45,
    hasDriver: !!opts.hasDriver,
    driverX: 0.44,
  });

  // Zderzaki i tablice
  addBumper(m, hw * 2 + 0.04, 0.48, halfLen + 0.055, 1, { chrome: true, height: 0.125, depth: 0.07 });
  addBumper(m, hw * 2 + 0.04, 0.48, -halfLen - 0.055, -1, { chrome: true, height: 0.125, depth: 0.07 });
  addPlate(m, 0, 0.62, halfLen + 0.006, 0.44, 0.10, false);
  addPlate(m, 0, 0.70, -halfLen - 0.014, 0.44, 0.10, true);

  // Kogut milicyjny i głośnik na dachu Nysy MO
  if (!isZuk) {
    const by = roofH + 0.03;
    mt.box(0.48, 0.036, 0.28, 0x45484a, 0, by + 0.015, 0.52);
    ch.cyl(0.135, 0.155, 0.055, 16, CHROME, 0, by + 0.055, 0.52);
    ch.torus(0.125, 0.011, CHROME, 0, by + 0.088, 0.52, Math.PI / 2, 0, 0, TWO_PI, 14, 5);
    const lens = opts.parked ? m.on('paint') : m.on('blue');
    lens.cyl(0.108, 0.122, 0.155, 16, 0x2a457c, 0, by + 0.165, 0.52);
    lens.dome(0.108, Math.PI / 2, 0x2a457c, 0, by + 0.240, 0.52, 0, 1, 0.62, 1, 14);
    ch.cyl(0.045, 0.102, 0.18, 12, 0x9aa0a2, 0.38, by + 0.07, 0.62, Math.PI / 2);
  }

  return {
    channels: m.finish(),
    low: buildLowLodVehicle(isZuk ? 4.48 : 4.51, hw * 2, roofH, color, wheelR, wz, 3.6, -0.25, roofH - beltY, 0.32),
  };
}

// ═════════════════════════════════════════════════════════════════════════════
//  6. AUTOSAN H9-21 (PKS) — 10,00 × 2,50 × 2,90 m
// ═════════════════════════════════════════════════════════════════════════════

function buildAutosanData(bodyColor: number, stripeColor: number, opts: VehicleBuildOptions): CachedVehiclePart {
  const m = new MultiChannelBuilder();
  const wear = opts.wear ?? 0.52;
  const wz = [-2.95, 2.85]; // rozstaw osi 5,80 m (realnie 4,70-5,80 m w H9)
  const wheelR = 0.50;
  const hw = 1.25; // szerokość 2,50 m
  const halfLen = 4.96; // długość całkowita ze zderzakami = 10,00 m
  const paintTint = makeCarPaintTint(0.46, wz, wheelR, wear, 921);

  // Dolne poszycie autobusu od progu (0.46) do dolnej krawędzi okien (1.44) z wyciętymi nadkolami
  const lowerSts: BodyStation[] = [
    { z: -halfLen, xSill: 1.12, xMid: 1.18, xBelt: 1.17, xDeck: 1.10, ySill: 0.50, yMid: 0.96, yBelt: 1.44, yCenter: 1.44 },
    { z: -4.74, xSill: 1.20, xMid: hw, xBelt: hw, xDeck: 1.20, ySill: 0.46, yMid: 0.96, yBelt: 1.44, yCenter: 1.44 },
    { z: 4.74, xSill: 1.20, xMid: hw, xBelt: hw, xDeck: 1.20, ySill: 0.46, yMid: 0.96, yBelt: 1.44, yCenter: 1.44 },
    { z: halfLen, xSill: 1.12, xMid: 1.18, xBelt: 1.17, xDeck: 1.10, ySill: 0.50, yMid: 0.96, yBelt: 1.44, yCenter: 1.44 },
  ];
  loftBodyHull(m.on('paint'), lowerSts, wz, wheelR, 0.59, bodyColor, paintTint, false);
  m.on('matte').box(2.08, 0.42, 9.20, 0x0f1011, 0, 0.64, 0);

  const p = m.on('paint');
  const gl = m.on('glass');
  const mt = m.on('matte');
  const ch = m.on('chrome');

  // Zaokrąglony dach (wysokość 2,90 m, z miękkim przejściem w boki i zaokrąglonymi narożnikami)
  const roofZs = [-halfLen + 0.04, -4.72, 0, 4.72, halfLen - 0.04];
  const roofRings: V3[][] = [];
  for (let i = 0; i < roofZs.length; i++) {
    const z = roofZs[i];
    const k = i === 0 || i === roofZs.length - 1 ? 0.92 : 1.0;
    const drop = i === 0 || i === roofZs.length - 1 ? 0.07 : 0;
    roofRings.push([
      [0, 2.38, z],
      [1.18 * k, 2.38, z],
      [1.21 * k, 2.52 - drop * 0.4, z],
      [1.12 * k, 2.74 - drop * 0.7, z],
      [0.84 * k, 2.86 - drop, z],
      [0, 2.90 - drop, z],
      [-0.84 * k, 2.86 - drop, z],
      [-1.12 * k, 2.74 - drop * 0.7, z],
      [-1.21 * k, 2.52 - drop * 0.4, z],
      [-1.18 * k, 2.38, z],
    ]);
  }
  p.loftClosed(roofRings, bodyColor, { capStart: true, capEnd: true, tint: paintTint });

  // Wnętrze autobusu widoczne przez półprzezroczyste okna: fotele pasażerskie, poręcze, kokpit i kierowca
  mt.box(2.26, 0.08, 9.3, 0x202122, 0, 1.05, 0);
  mt.box(2.20, 0.35, 0.55, 0x1a1c1e, 0, 1.32, 4.45); // deska rozdzielcza
  mt.torus(0.24, 0.02, 0x141516, 0.72, 1.56, 4.22, 0.5, 0, 0, TWO_PI, 14, 5);
  for (let row = 0; row < 8; row++) {
    const rz = 3.1 - row * 0.92;
    for (const sx of [-0.74, 0.74]) {
      mt.box(0.84, 0.12, 0.42, 0x5c2e24, sx, 1.42, rz);
      mt.box(0.84, 0.56, 0.09, 0x4b241c, sx, 1.72, rz - 0.18, -0.12);
    }
  }
  if (opts.hasDriver) {
    mt.box(0.38, 0.44, 0.20, 0x2f3a46, 0.72, 1.72, 3.88);
    mt.ball(0.088, 0xb68f6d, 0.72, 2.04, 3.90, 0.92, 1.12, 1.0, 0, 0, 0, 8, 6);
    mt.ball(0.094, 0x2b3644, 0.72, 2.08, 3.90, 1.02, 0.55, 1.08, 0, 0, 0, 8, 5);
  }

  // Boki: pasy malowania PKS, chromowane listwy, półprzezroczyste okna z lufcikami i słupkami
  for (const s of [-1, 1]) {
    const x = s * (hw + 0.004);
    p.tint = paintTint;
    p.box(0.022, 0.36, 9.50, stripeColor, x, 1.08, 0);
    p.box(0.022, 0.065, 9.50, stripeColor, x, 1.39, 0);
    p.tint = null;
    ch.box(0.028, 0.032, 9.50, CHROME, x + s * 0.004, 1.30, 0);
    ch.box(0.024, 0.028, 9.40, CHROME, s * 1.19, 2.52, 0); // rynienka dachowa
    mt.box(0.024, 0.12, 9.20, BLACK, s * (hw - 0.004), 0.54, 0);

    // Szyba boczna ciągła z normalnymi na zewnątrz (flip: s > 0) + słupki międzyokienne i lufciki
    const zFrontWin = s < 0 ? 3.25 : 4.65;
    gl.loftOpen(
      [
        [
          [s * (hw - 0.025), 1.45, -4.55],
          [s * (hw - 0.025), 1.45, zFrontWin],
        ],
        [
          [s * (hw - 0.055), 2.38, -4.55],
          [s * (hw - 0.055), 2.38, zFrontWin],
        ],
      ],
      GLASS_TINT,
      { flip: s > 0 },
    );
    // Gumowe ramy i słupki co ~1,3 m
    const postZs = s < 0 ? [-4.62, -3.50, -2.18, -0.86, 0.46, 1.78, 3.20, 4.66] : [-4.62, -3.50, -2.18, -0.86, 0.46, 1.78, 3.20, 4.66];
    for (const pz of postZs) {
      p.box(0.055, 0.96, 0.11, bodyColor, s * (hw - 0.02), 1.92, pz);
      mt.box(0.062, 0.96, 0.03, BLACK, s * (hw - 0.015), 1.92, pz);
    }
    // Pozioma poprzeczka lufcików
    ch.box(0.034, 0.024, zFrontWin + 4.55, CHROME, s * (hw - 0.02), 2.16, (zFrontWin - 4.55) * 0.5);
    mt.box(0.036, 0.032, zFrontWin + 4.55, BLACK, s * (hw - 0.02), 1.46, (zFrontWin - 4.55) * 0.5);
    mt.box(0.036, 0.032, zFrontWin + 4.55, BLACK, s * (hw - 0.02), 2.37, (zFrontWin - 4.55) * 0.5);

    // Lusterka autobusowe na wysokich wysięgnikach
    mt.rod([s * 1.18, 2.42, 4.72], [s * 1.45, 2.36, 5.02], 0.016, 0.016, BLACK, 5);
    mt.rod([s * 1.45, 2.36, 5.02], [s * 1.45, 2.02, 5.02], 0.014, 0.014, BLACK, 5);
    mt.box(0.15, 0.34, 0.045, BLACK, s * 1.46, 1.96, 5.02);
    gl.box(0.12, 0.30, 0.01, GLASS_TINT, s * 1.46, 1.96, 4.99);

    // Światła czołowe i tylne
    addRoundHeadlight(m, s * 0.88, 0.94, halfLen, 0.125, CHROME);
    m.on('paint').ball(0.050, AMBER, s * 1.08, 1.16, halfLen - 0.01, 1, 1, 0.4, 0, 0, 0, 8);
    m.on('tail').box(0.14, 0.30, 0.04, 0xffffff, s * 1.00, 1.02, -halfLen - 0.005);
    m.on('paint').box(0.14, 0.10, 0.045, AMBER, s * 1.00, 1.24, -halfLen - 0.005);
  }

  // Drzwi harmonijkowe z przodu po prawej (-X)
  mt.box(0.04, 1.88, 1.08, BLACK, -hw + 0.01, 1.50, 3.96);
  for (const dz of [3.72, 4.20]) {
    p.box(0.036, 1.80, 0.44, bodyColor, -hw - 0.005, 1.50, dz);
    gl.box(0.042, 1.18, 0.30, GLASS_TINT, -hw - 0.008, 1.72, dz);
  }

  // Czoło: dzielona lekko pochylona szyba w gumowej ramce (przezroczysta!), kaseta kierunkowa, emblemat
  p.box(2.26, 0.44, 0.03, stripeColor, 0, 1.10, halfLen - 0.01);
  for (const s of [-1, 1]) {
    addWindowFrame(mt, 1.12, 0.96, s * 0.57, 1.96, halfLen - 0.02, -0.06, s * 0.04, 0.042, false);
    gl.box(1.04, 0.88, 0.018, GLASS_TINT, s * 0.57, 1.96, halfLen - 0.014, -0.06, s * 0.04);
    mt.rod([s * 0.18, 1.50, halfLen + 0.02], [s * 0.62, 1.86, halfLen - 0.01], 0.011, 0.008, BLACK, 4);
  }
  p.box(0.065, 0.96, 0.055, bodyColor, 0, 1.96, halfLen - 0.008, -0.06);
  mt.box(1.62, 0.30, 0.055, BLACK, 0, 2.58, halfLen - 0.07);
  // Skrzydlaty chromowany emblemat Autosan i atrapa
  ch.box(1.06, 0.045, 0.032, CHROME, 0, 1.22, halfLen + 0.006);
  ch.torus(0.072, 0.014, CHROME, 0, 1.22, halfLen + 0.012, 0, 0, 0, TWO_PI, 14, 5);
  mt.box(1.18, 0.24, 0.03, 0x141516, 0, 0.94, halfLen - 0.005);
  for (let i = 0; i < 4; i++) ch.box(1.14, 0.014, 0.038, CHROME, 0, 0.86 + i * 0.052, halfLen + 0.002);

  // Tył: przejrzysta szyba tylna w ramce i żaluzje komory silnika
  addWindowFrame(mt, 1.96, 0.72, 0, 2.02, -halfLen + 0.01, 0, 0, 0.042, false);
  gl.box(1.88, 0.64, 0.018, GLASS_TINT, 0, 2.02, -halfLen + 0.006);
  mt.box(1.52, 0.56, 0.03, BLACK, 0, 1.14, -halfLen + 0.004);
  for (let i = 0; i < 6; i++) p.box(1.48, 0.028, 0.042, bodyColor, 0, 0.92 + i * 0.088, -halfLen - 0.008, 0.45);

  // Zderzaki, tablice i wywietrzniki dachowe
  addBumper(m, 2.48, 0.58, halfLen + 0.04, 1, { chrome: true, height: 0.19, depth: 0.12 });
  addBumper(m, 2.48, 0.58, -halfLen - 0.04, -1, { chrome: true, height: 0.19, depth: 0.12 });
  addPlate(m, 0, 0.78, halfLen + 0.01, 0.50, 0.11, false);
  addPlate(m, 0, 0.76, -halfLen - 0.012, 0.50, 0.11, true);
  for (const z of [-3.2, -0.3, 2.5]) {
    p.box(0.84, 0.09, 0.74, shadeHex(bodyColor, 0.86), 0, 2.93, z);
    mt.box(0.72, 0.036, 0.03, BLACK, 0, 2.94, z + 0.37);
  }
  for (const z of [-1.8, 1.1]) ch.cyl(0.15, 0.19, 0.10, 12, 0x8e9290, 0, 2.94, z);

  return {
    channels: m.finish(),
    low: buildLowLodVehicle(10.0, 2.50, 2.90, bodyColor, wheelR, wz, 9.6, 0, 1.35, 0.46),
  };
}

// ═════════════════════════════════════════════════════════════════════════════
//  7. STAR 266 (6×6) — 6,80 × 2,50 × 2,64 m (z plandeką ~2,84 m)
// ═════════════════════════════════════════════════════════════════════════════

function addTruckChassis(m: MultiChannelBuilder, frontZ: number, rearZ: number, wheelZs: readonly number[], color: number): void {
  const mt = m.on('matte');
  const p = m.on('paint');
  for (const s of [-1, 1]) {
    mt.box(0.14, 0.24, frontZ - rearZ, BLACK, s * 0.44, 0.88, (frontZ + rearZ) * 0.5);
    const lastZ = Math.min(...wheelZs);
    mt.box(0.42, 0.44, 0.025, 0x101112, s * 0.98, 0.50, lastZ - 0.66, 0.08);
    mt.box(0.32, 0.05, 0.03, 0xd5d1c4, s * 0.98, 0.38, lastZ - 0.672, 0.08);
    m.on('tail').box(0.20, 0.12, 0.045, 0xffffff, s * 0.86, 0.96, rearZ - 0.04);
    p.box(0.09, 0.12, 0.05, AMBER, s * 1.02, 0.96, rearZ - 0.04);
  }
  for (const z of wheelZs) mt.cyl(0.095, 0.095, 1.78, 8, 0x252729, 0, 0.52, z, 0, 0, Math.PI / 2);
  p.box(2.24, 0.16, 0.12, color, 0, 0.82, rearZ - 0.01);
  p.cyl(0.24, 0.24, 0.86, 12, shadeHex(color, 0.72), 0.88, 0.84, 0.48, Math.PI / 2);
  mt.box(0.50, 0.42, 0.56, BLACK, -0.88, 0.84, 0.48);
}

function buildStar266Data(opts: VehicleBuildOptions): CachedVehiclePart {
  const m = new MultiChannelBuilder();
  const OL = 0x565d40;
  const OLD = 0x414732;
  const wz = [2.10, -1.26, -2.46];
  const wheelR = 0.52;
  const wear = opts.wear ?? 0.68;
  const paintTint = makeCarPaintTint(0.86, wz, wheelR, wear, 266);

  addTruckChassis(m, 3.0, -3.32, wz, OLD);

  const p = m.on('paint');
  const gl = m.on('glass');
  const mt = m.on('matte');

  // Kabina wagonowa Star 266 (szerokość 2,36 m, wysokość 2,64 m)
  const cabSts: BodyStation[] = [
    { z: 1.38, xSill: 1.12, xMid: 1.18, xBelt: 1.16, xDeck: 1.06, ySill: 0.92, yMid: 1.38, yBelt: 1.76, yCenter: 1.78 },
    { z: 2.92, xSill: 1.12, xMid: 1.18, xBelt: 1.16, xDeck: 1.06, ySill: 0.92, yMid: 1.38, yBelt: 1.76, yCenter: 1.78 },
    { z: 3.24, xSill: 1.06, xMid: 1.14, xBelt: 1.10, xDeck: 0.98, ySill: 0.96, yMid: 1.38, yBelt: 1.72, yCenter: 1.74 },
  ];
  loftBodyHull(p, cabSts, [2.10], wheelR, 0.66, OL, paintTint, true);
  // Dach kabiny Star 266 (zamknięta bryła) + tylna ściana + tylne słupki
  const starRoofRings: V3[][] = [
    [
      [0, 2.48, 1.40],
      [1.14, 2.48, 1.40],
      [1.04, 2.61, 1.40],
      [0, 2.64, 1.40],
      [-1.04, 2.61, 1.40],
      [-1.14, 2.48, 1.40],
    ],
    [
      [0, 2.46, 3.04],
      [1.08, 2.46, 3.04],
      [0.98, 2.59, 3.00],
      [0, 2.63, 2.98],
      [-0.98, 2.59, 3.00],
      [-1.08, 2.46, 3.04],
    ],
  ];
  p.loftClosed(starRoofRings, OL, { capStart: true, capEnd: true, tint: paintTint });
  p.box(2.28, 0.78, 0.08, OL, 0, 2.12, 1.44);
  p.cyl(0.30, 0.30, 0.055, 14, OLD, 0.50, 2.65, 2.15);

  // Wnętrze kabiny i kierowca
  addCarInterior(m, {
    width: 1.98,
    floorY: 1.34,
    beltY: 1.84,
    dashZ: 2.86,
    frontSeatZ: 2.10,
    hasDriver: !!opts.hasDriver,
    driverX: 0.56,
  });

  const tilt = Math.atan2(-0.18, 0.74);
  for (const s of [-1, 1]) {
    p.rod([s * 1.12, 1.72, 3.16], [s * 1.07, 2.50, 3.00], 0.048, 0.044, OL, 6);
    p.box(0.08, 0.78, 0.24, OL, s * 1.13, 2.12, 1.62); // słupek tylny drzwi
    addWindowFrame(mt, 0.98, 0.70, s * 0.52, 2.14, 3.11, tilt, 0, 0.042, false);
    gl.box(0.90, 0.62, 0.018, GLASS_TINT, s * 0.52, 2.14, 3.115, tilt);
    mt.rod([s * 0.34, 1.80, 3.18], [s * 0.62, 2.14, 3.12], 0.010, 0.008, BLACK, 4);

    // Przejrzysta szyba drzwi w gumowej ramce
    addWindowFrame(mt, 0.92, 0.66, s * 1.14, 2.12, 2.28, 0, 0, 0.038, true);
    gl.box(0.018, 0.58, 0.84, GLASS_TINT, s * 1.145, 2.12, 2.28);
    for (const dz of [1.66, 2.74]) mt.box(0.014, 1.15, 0.016, 0x1e2018, s * 1.182, 1.82, dz);
    mt.box(0.038, 0.03, 0.14, 0x262822, s * 1.19, 1.62, 1.82);
    mt.box(0.24, 0.05, 0.48, BLACK, s * 1.16, 0.88, 2.98);
    mt.rod([s * 1.14, 2.38, 2.84], [s * 1.38, 2.38, 3.04], 0.014, 0.014, BLACK, 5);
    mt.box(0.15, 0.30, 0.04, BLACK, s * 1.40, 2.24, 3.05);

    // Reflektory z kratkami ochronnymi i kierunkowskazy
    addRoundHeadlight(m, s * 0.84, 1.28, 3.24, 0.115, OLD, true);
    for (const ox of [-0.06, 0.06]) mt.box(0.012, 0.28, 0.02, OLD, s * 0.84 + ox, 1.28, 3.31);
    p.box(0.14, 0.065, 0.04, AMBER, s * 0.84, 1.50, 3.23);
  }
  p.rod([0, 1.74, 3.18], [0, 2.52, 3.01], 0.04, 0.036, OL, 6);

  // Przetłoczona atrapa, ciężki zderzak z szeklami (długość całkowita = 6,80 m)
  mt.box(1.18, 0.44, 0.035, 0x14160e, 0, 1.32, 3.23);
  for (let i = 0; i < 7; i++) p.box(0.048, 0.42, 0.05, OLD, -0.51 + i * 0.17, 1.32, 3.24);
  p.box(2.38, 0.26, 0.16, OLD, 0, 0.92, 3.32);
  for (const s of [-1, 1]) mt.torus(0.068, 0.020, 0x2a2c26, s * 0.72, 0.92, 3.41, 0, Math.PI / 2, 0, TWO_PI, 10, 5);
  addPlate(m, 0, 0.92, 3.405, 0.48, 0.11, false);

  // Skrzynia ładunkowa (szerokość 2,48 m) + łukowa plandeka z ugięciem między pałąkami!
  p.box(2.44, 0.14, 4.30, OLD, 0, 1.24, -1.24);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) p.box(0.065, 0.185, 4.30, i % 2 ? shadeHex(OL, 0.9) : OL, s * 1.20, 1.40 + i * 0.195, -1.24);
    for (let i = 0; i < 5; i++) p.box(0.055, 0.64, 0.075, OLD, s * 1.24, 1.60, 0.78 - i * 1.00);
  }
  for (const z of [0.88, -3.36]) {
    for (let i = 0; i < 3; i++) p.box(2.38, 0.185, 0.065, i % 2 ? shadeHex(OL, 0.9) : OL, 0, 1.40 + i * 0.195, z);
  }

  // Loftowana plandeka — rosnące Z (od -3.34 do +0.86) gwarantuje normalne na zewnątrz!
  const tarpRings: V3[][] = [];
  const bowZs = [-3.34, -2.26, -1.22, -0.18, 0.86];
  const tarpZs: number[] = [];
  for (let i = 0; i < bowZs.length; i++) {
    tarpZs.push(bowZs[i]);
    if (i + 1 < bowZs.length) {
      tarpZs.push(bowZs[i] * 0.66 + bowZs[i + 1] * 0.34);
      tarpZs.push(bowZs[i] * 0.34 + bowZs[i + 1] * 0.66);
    }
  }
  for (const z of tarpZs) {
    let minD = 10;
    for (const bz of bowZs) minD = Math.min(minD, Math.abs(z - bz));
    const sag = Math.min(1, minD / 0.45) * 0.045;
    const xw = 1.21 - sag * 0.35;
    const ring: V3[] = [[0, 1.88, z], [xw, 1.88, z], [xw, 2.38, z]];
    for (let k = 1; k < 8; k++) {
      const a = (k / 8) * Math.PI;
      ring.push([Math.cos(a) * xw, 2.38 + Math.sin(a) * (0.48 - sag), z]);
    }
    ring.push([-xw, 2.38, z], [-xw, 1.88, z]);
    tarpRings.push(ring);
  }
  mt.loftClosed(tarpRings, 0x575d3f, { capStart: true, capEnd: true });
  // Linki mocujące plandekę i koło zapasowe za kabiną
  for (const s of [-1, 1]) {
    for (let i = 0; i < 9; i++) mt.rod([s * 1.21, 1.92, 0.65 - i * 0.48], [s * 1.24, 1.74, 0.52 - i * 0.48], 0.007, 0.007, 0xb5a985, 3);
  }
  if (opts.bundled) {
    // Wyprofilowane pasy mocujące przylegające dokładnie do łuku plandeki
    for (const z of [0.18, -1.86]) {
      const sPts: V3[] = [];
      for (let k = 0; k <= 10; k++) {
        const a = (k / 10) * Math.PI;
        sPts.push([Math.cos(a) * 1.22, 2.38 + Math.sin(a) * 0.495, z]);
      }
      for (let k = 0; k < sPts.length - 1; k++) {
        mt.rod(sPts[k], sPts[k + 1], 0.018, 0.018, 0x22241b, 5);
      }
    }
  }
  mt.cyl(0.49, 0.49, 0.28, 16, RUBBER, 0, 1.76, 1.14, Math.PI / 2);
  p.cyl(0.28, 0.28, 0.30, 12, OLD, 0, 1.76, 1.14, Math.PI / 2);
  mt.cyl(0.055, 0.055, 1.55, 8, 0x363836, -0.96, 1.92, 1.18);

  return {
    channels: m.finish(),
    low: buildLowLodVehicle(6.80, 2.50, 2.84, OL, wheelR, wz, 1.80, 2.25, 0.90, 0.90),
  };
}

// ═════════════════════════════════════════════════════════════════════════════
//  8. JELCZ 315/325 z workami soli — ~7,40 × 2,50 × 2,86 m
// ═════════════════════════════════════════════════════════════════════════════

function buildJelczData(opts: VehicleBuildOptions): CachedVehiclePart {
  const m = new MultiChannelBuilder();
  const RED = 0x8a3d2c;
  const CREAM = 0xc9be9f;
  const BED = 0x5c644e;
  const wz = [2.34, -1.30, -2.55];
  const wheelR = 0.50;
  const wear = opts.wear ?? 0.62;
  const paintTint = makeCarPaintTint(0.82, wz, wheelR, wear, 315);

  addTruckChassis(m, 3.12, -3.62, wz, BED);

  const p = m.on('paint');
  const ch = m.on('chrome');
  const gl = m.on('glass');
  const mt = m.on('matte');

  // Dwubarwna obła kabina Jelcza (czerwony dół, kremowa góra, chromowana listwa rozdzielająca)
  const cabSts: BodyStation[] = [
    { z: 1.44, xSill: 1.14, xMid: 1.22, xBelt: 1.20, xDeck: 1.12, ySill: 0.86, yMid: 1.36, yBelt: 1.82, yCenter: 1.84 },
    { z: 3.12, xSill: 1.14, xMid: 1.22, xBelt: 1.20, xDeck: 1.12, ySill: 0.86, yMid: 1.36, yBelt: 1.82, yCenter: 1.84 },
    { z: 3.36, xSill: 1.06, xMid: 1.16, xBelt: 1.13, xDeck: 1.02, ySill: 0.92, yMid: 1.36, yBelt: 1.78, yCenter: 1.80 },
  ];
  loftBodyHull(p, cabSts, [2.34], wheelR, 0.64, RED, paintTint, false);
  ch.box(2.44, 0.048, 1.92, CHROME, 0, 1.82, 2.42);

  // Kremowy dach (zamknięta bryła) i tylna ściana kabiny Jelcza
  const jelczRoofRings: V3[][] = [
    [
      [0, 2.62, 1.46],
      [1.19, 2.62, 1.46],
      [1.06, 2.81, 1.46],
      [0, 2.88, 1.46],
      [-1.06, 2.81, 1.46],
      [-1.19, 2.62, 1.46],
    ],
    [
      [0, 2.58, 3.18],
      [1.12, 2.58, 3.18],
      [0.98, 2.78, 3.10],
      [0, 2.86, 3.06],
      [-0.98, 2.78, 3.10],
      [-1.12, 2.58, 3.18],
    ],
  ];
  p.loftClosed(jelczRoofRings, CREAM, { capStart: true, capEnd: true, tint: paintTint });
  p.box(2.38, 0.88, 0.08, CREAM, 0, 2.24, 1.50);

  addCarInterior(m, {
    width: 2.08,
    floorY: 1.38,
    beltY: 1.88,
    dashZ: 3.02,
    frontSeatZ: 2.26,
    hasDriver: !!opts.hasDriver,
    driverX: 0.58,
  });

  const tilt = Math.atan2(-0.14, 0.80);
  for (const s of [-1, 1]) {
    p.rod([s * 1.18, 1.80, 3.30], [s * 1.11, 2.62, 3.16], 0.052, 0.046, CREAM, 6);
    p.box(0.08, 0.86, 0.36, CREAM, s * 1.17, 2.24, 1.72); // tylny słupek drzwi
    addWindowFrame(mt, 1.06, 0.78, s * 0.55, 2.24, 3.25, tilt, 0, 0.044, false);
    gl.box(0.98, 0.70, 0.018, GLASS_TINT, s * 0.55, 2.24, 3.255, tilt);
    mt.rod([s * 0.30, 1.88, 3.32], [s * 0.60, 2.24, 3.27], 0.010, 0.008, BLACK, 4);

    addWindowFrame(mt, 0.96, 0.70, s * 1.18, 2.26, 2.52, 0, 0, 0.040, true);
    gl.box(0.018, 0.62, 0.88, GLASS_TINT, s * 1.185, 2.26, 2.52);
    for (const dz of [1.96, 3.04]) mt.box(0.014, 1.40, 0.016, 0x2a1712, s * 1.222, 1.88, dz);
    ch.box(0.04, 0.03, 0.15, CHROME, s * 1.23, 1.68, 2.12);
    mt.box(0.24, 0.05, 0.46, BLACK, s * 1.18, 0.78, 3.00);
    mt.rod([s * 1.18, 2.60, 3.10], [s * 1.44, 2.60, 3.28], 0.015, 0.015, BLACK, 5);
    mt.box(0.16, 0.36, 0.045, BLACK, s * 1.46, 2.42, 3.29);

    addRoundHeadlight(m, s * 0.88, 1.20, 3.35, 0.125, CHROME);
    p.box(0.15, 0.068, 0.04, AMBER, s * 0.88, 1.42, 3.35);
  }
  p.rod([0, 1.82, 3.32], [0, 2.64, 3.17], 0.045, 0.040, CREAM, 6);

  // Chromowana atrapa Jelcza i zderzak
  mt.box(1.30, 0.52, 0.035, 0x111213, 0, 1.38, 3.345);
  for (let i = 0; i < 5; i++) ch.box(1.28, 0.028, 0.05, CHROME, 0, 1.18 + i * 0.10, 3.355);
  ch.torus(0.10, 0.018, CHROME, 0, 1.38, 3.385, 0, 0, 0, TWO_PI, 14, 5);
  p.box(2.44, 0.25, 0.16, 0xb2ac9a, 0, 0.88, 3.42);
  addPlate(m, 0, 0.88, 3.505, 0.50, 0.11, false);

  // Skrzynia i stos naturalnie ułożonych worków soli (zróżnicowane obłe worki z niebieskim stemplem)
  p.box(2.44, 0.14, 4.96, shadeHex(BED, 0.8), 0, 1.24, -1.18);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) p.box(0.065, 0.20, 4.96, i % 2 ? shadeHex(BED, 0.88) : BED, s * 1.21, 1.42 + i * 0.212, -1.18);
    for (let i = 0; i < 6; i++) p.box(0.06, 0.66, 0.08, shadeHex(BED, 0.62), s * 1.245, 1.62, 1.20 - i * 0.95);
  }
  for (let i = 0; i < 3; i++) p.box(2.40, 0.20, 0.065, i % 2 ? shadeHex(BED, 0.88) : BED, 0, 1.42 + i * 0.212, -3.62);
  for (let i = 0; i < 5; i++) p.box(2.40, 0.20, 0.065, i % 2 ? shadeHex(BED, 0.88) : BED, 0, 1.42 + i * 0.212, 1.27);

  const rng = mulberry32(1987);
  const addSack = (x: number, y: number, z: number): void => {
    const c = [0xd6d3c8, 0xc6c2b4, 0xdedbd2][Math.floor(rng() * 3)];
    const ry = (rng() - 0.5) * 0.34;
    mt.ball(0.46, c, x, y, z, 1.05, 0.36, 0.68, (rng() - 0.5) * 0.12, ry, (rng() - 0.5) * 0.12, 10, 7);
    mt.box(0.28, 0.012, 0.18, 0x46607a, x, y + 0.165, z, 0, ry);
  };
  for (let i = 0; i < 7; i++) for (const sx of [-0.56, 0.56]) addSack(sx + (rng() - 0.5) * 0.08, 1.46, 0.86 - i * 0.68);
  for (let i = 0; i < 6; i++) for (const sx of [-0.50, 0.50]) addSack(sx + (rng() - 0.5) * 0.12, 1.76, 0.50 - i * 0.68);
  for (let i = 0; i < 4; i++) addSack((rng() - 0.5) * 0.55, 2.04, 0.10 - i * 0.72);

  mt.cyl(0.42, 0.42, 0.26, 14, RUBBER, -1.04, 0.78, -0.12, 0, 0, Math.PI / 2);

  return {
    channels: m.finish(),
    low: buildLowLodVehicle(7.40, 2.50, 2.86, RED, wheelR, wz, 1.90, 2.38, 1.04, 0.86),
  };
}

// ═════════════════════════════════════════════════════════════════════════════
//  9. URSUS C-360 — ~3,57 × 1,80 × 2,50 m
// ═════════════════════════════════════════════════════════════════════════════

function buildUrsusData(opts: VehicleBuildOptions): CachedVehiclePart {
  const m = new MultiChannelBuilder();
  const RED = 0x9c3a25;
  const GREY = 0x5c605e;
  const p = m.on('paint');
  const ch = m.on('chrome');
  const mt = m.on('matte');
  const gl = m.on('glass');
  const wear = opts.wear ?? 0.68;
  const paintTint = makeCarPaintTint(0.85, [-0.68, 1.42], 0.65, wear, 360);

  // Żeliwny blok silnika, skrzynia, tylny most, przednia oś ze zwrotnicami
  mt.box(0.42, 0.48, 1.48, GREY, 0, 0.90, 0.92);
  mt.box(0.52, 0.50, 1.18, GREY, 0, 0.88, -0.32);
  for (let i = 0; i < 4; i++) mt.cyl(0.072, 0.072, 0.12, 8, 0x3b3e3d, 0.25, 1.08, 0.42 + i * 0.26, 0, 0, Math.PI / 2);
  mt.cyl(0.165, 0.165, 1.44, 12, GREY, 0, 0.85, -0.68, 0, 0, Math.PI / 2);
  mt.box(1.36, 0.11, 0.14, 0x2a2c2c, 0, 0.48, 1.42);
  mt.box(0.16, 0.36, 0.19, 0x2a2c2c, 0, 0.68, 1.42);

  // Zaokrąglona, loftowana maska Ursusa (z przetłoczeniami bocznymi i wyobloną krawędzią czołową)
  const hoodSts: BodyStation[] = [
    { z: 0.18, xSill: 0.30, xMid: 0.32, xBelt: 0.31, xDeck: 0.24, ySill: 1.12, yMid: 1.38, yBelt: 1.66, yCenter: 1.74 },
    { z: 1.82, xSill: 0.28, xMid: 0.30, xBelt: 0.29, xDeck: 0.22, ySill: 1.12, yMid: 1.36, yBelt: 1.60, yCenter: 1.67 },
    { z: 1.98, xSill: 0.25, xMid: 0.27, xBelt: 0.25, xDeck: 0.18, ySill: 1.14, yMid: 1.34, yBelt: 1.54, yCenter: 1.59 },
  ];
  loftBodyHull(p, hoodSts, [], 0, 0, RED, paintTint, false);

  for (const s of [-1, 1]) {
    mt.box(0.02, 0.22, 0.88, 0x141414, s * 0.312, 1.36, 1.06);
    for (let i = 0; i < 7; i++) p.box(0.03, 0.22, 0.028, shadeHex(RED, 0.82), s * 0.316, 1.36, 0.68 + i * 0.13);
    ch.box(0.02, 0.032, 1.64, CHROME, s * 0.314, 1.54, 1.04);
    addRoundHeadlight(m, s * 0.42, 1.40, 1.82, 0.095, CHROME);
    mt.box(0.14, 0.028, 0.048, GREY, s * 0.35, 1.40, 1.78);
  }
  mt.box(0.46, 0.38, 0.03, 0x121212, 0, 1.36, 1.98);
  for (let i = 0; i < 6; i++) ch.box(0.44, 0.018, 0.04, 0x8b8f8c, 0, 1.20 + i * 0.062, 1.985);
  mt.box(0.60, 0.12, 0.14, GREY, 0, 0.99, 2.00);

  // Wysoki tłumik z klapką i filtr powietrza
  mt.cyl(0.072, 0.072, 0.48, 10, 0x383330, 0.20, 1.96, 1.32);
  mt.cyl(0.035, 0.035, 0.72, 8, 0x46403c, 0.20, 2.50, 1.32);
  mt.cyl(0.048, 0.048, 0.014, 8, 0x46403c, 0.20, 2.87, 1.29, 0.6);
  mt.cyl(0.056, 0.056, 0.24, 9, BLACK, -0.18, 1.84, 1.18);
  mt.dome(0.085, Math.PI / 2, BLACK, -0.18, 1.96, 1.18);

  // Łukowe gładko loftowane błotniki tylne
  for (const s of [-1, 1]) {
    const fRows: V3[][] = [];
    for (let i = 0; i <= 10; i++) {
      const a = -0.22 + (i / 10) * 2.48;
      const y = 0.85 + Math.sin(a) * 0.97;
      const z = -0.68 + Math.cos(a) * 0.97;
      fRows.push([
        [s * 0.62, y, z],
        [s * 1.08, y, z],
      ]);
    }
    p.loftOpen(fRows, RED, { doubleSided: true, tint: paintTint });
    m.on('tail').box(0.10, 0.10, 0.04, 0xffffff, s * 0.88, 1.34, -1.62);
    for (const z of [0.12, -1.20]) p.box(0.058, 1.08, 0.058, RED, s * 0.59, 1.96, z);
    gl.box(0.02, 0.62, 1.22, GLASS_TINT, s * 0.59, 2.14, -0.54);
    mt.box(0.38, 0.04, 0.38, BLACK, s * 0.48, 0.64, 0.10);
  }
  gl.box(1.12, 0.64, 0.02, GLASS_TINT, 0, 2.14, 0.13);
  gl.box(1.12, 0.48, 0.02, GLASS_TINT, 0, 2.22, -1.21);
  p.box(1.20, 0.05, 0.06, RED, 0, 1.78, 0.12);
  p.side(
    [
      [-1.42, 2.46],
      [0.36, 2.46],
      [0.40, 2.51],
      [0.30, 2.58],
      [-1.34, 2.60],
      [-1.44, 2.54],
    ],
    1.40,
    0xc4b590,
    0.02,
  );
  p.ball(0.058, AMBER, -0.48, 2.66, -1.18);

  // Fotel, kierownica i kierowca w kabinie
  mt.box(0.44, 0.10, 0.40, BLACK, 0, 1.40, -0.74);
  mt.box(0.44, 0.38, 0.08, BLACK, 0, 1.62, -0.96, -0.15);
  mt.rod([0, 1.28, 0.04], [0, 1.70, -0.20], 0.02, 0.02, 0x3a3c3b, 6);
  mt.torus(0.18, 0.016, BLACK, 0, 1.71, -0.20, 1.05, 0, 0, TWO_PI, 14, 5);
  if (opts.hasDriver) {
    mt.box(0.36, 0.42, 0.18, 0x454a3a, 0, 1.74, -0.68);
    mt.ball(0.084, 0xb68f6d, 0, 2.06, -0.66, 0.92, 1.12, 1.0, 0, 0, 0, 8, 6);
    mt.ball(0.090, 0x3a3026, 0, 2.11, -0.65, 1.0, 0.45, 1.12, 0.12, 0, 0, 8, 5);
    for (const s of [-1, 1]) mt.rod([s * 0.16, 1.88, -0.64], [s * 0.15, 1.72, -0.20], 0.036, 0.028, 0x454a3a, 6);
  }
  mt.box(0.10, 0.10, 0.48, 0x2a2c2c, 0, 0.62, -1.28);
  addPlate(m, 0, 1.18, -1.34, 0.38, 0.10, true);

  return {
    channels: m.finish(),
    low: buildLowLodVehicle(3.55, 1.80, 2.55, RED, 0.82, [-0.68], 1.35, -0.55, 0.95, 0.85),
  };
}

// ═════════════════════════════════════════════════════════════════════════════
//  10. MOTOCYKL WSK-125 — długość 1,98 m (pojazd gracza)
// ═════════════════════════════════════════════════════════════════════════════

function buildWsk125Body(): { body: CachedVehiclePart; fork: Array<readonly [VehicleChannel, THREE.BufferGeometry]> } {
  const m = new MultiChannelBuilder();
  const p = m.on('paint');
  const ch = m.on('chrome');
  const mt = m.on('matte');
  const BLACK_PAINT = 0x17181c;
  const CRIMSON = 0xa8221c;
  const SEAT = 0x2c231d;
  const paintTint = makeCarPaintTint(0.35, [-0.66, 0.66], 0.32, 0.25, 1250);

  // Podwójna rama rurowa + główka ramy + wahacz tylny
  mt.rod([0, 0.78, 0.56], [0, 0.66, -0.14], 0.024, 0.022, BLACK_PAINT, 8); // górna rura
  mt.rod([0, 0.78, 0.56], [0, 0.38, 0.28], 0.022, 0.022, BLACK_PAINT, 8); // dolna rura
  mt.rod([0, 0.38, 0.28], [0, 0.36, -0.14], 0.022, 0.020, BLACK_PAINT, 8);
  mt.rod([0, 0.66, -0.14], [0, 0.36, -0.14], 0.020, 0.020, BLACK_PAINT, 8);
  mt.cyl(0.032, 0.032, 0.18, 10, BLACK_PAINT, 0, 0.78, 0.56, -0.34); // główka ramy
  for (const s of [-1, 1]) {
    mt.rod([s * 0.09, 0.36, -0.16], [s * 0.11, 0.32, -0.66], 0.018, 0.016, BLACK_PAINT, 6); // wahacz
    // tylne amortyzatory ze sprężyną
    ch.rod([s * 0.11, 0.33, -0.64], [s * 0.10, 0.68, -0.44], 0.014, 0.014, CHROME, 7);
    mt.rod([s * 0.11, 0.42, -0.59], [s * 0.103, 0.61, -0.48], 0.024, 0.024, 0x282a2e, 8);
    // podnóżki kierowcy
    mt.rod([s * 0.08, 0.36, 0.02], [s * 0.24, 0.36, 0.02], 0.012, 0.015, RUBBER, 6);
  }

  // Rzeźbiony bak w kształcie łzy (loft 7 pierścieni) z czerwonym paskiem PRL i chromowanym korkiem
  const tankSts: Array<[number, number, number, number]> = [
    [-0.08, 0.06, 0.68, 0.77],
    [0.02, 0.13, 0.69, 0.84],
    [0.16, 0.175, 0.70, 0.90],
    [0.32, 0.185, 0.72, 0.93],
    [0.44, 0.16, 0.74, 0.91],
    [0.52, 0.08, 0.77, 0.85],
  ];
  const tankRings: V3[][] = [];
  for (const [z, hw, yb, yt] of tankSts) {
    const ym = (yb + yt) * 0.5;
    tankRings.push([
      [0, yb, z],
      [hw * 0.88, yb + (ym - yb) * 0.4, z],
      [hw, ym, z],
      [hw * 0.75, yt - 0.015, z],
      [0, yt, z],
      [-hw * 0.75, yt - 0.015, z],
      [-hw, ym, z],
      [-hw * 0.88, yb + (ym - yb) * 0.4, z],
    ]);
  }
  const crimsonCol = new THREE.Color(CRIMSON);
  const tankTint: VertexTintFn = (pos, n, base, out) => {
    paintTint(pos, n, base, out);
    // czerwony pas PRL wzdłuż obłego boku baku (malowany w wierzchołkach — brak wystających klocków)
    if (Math.abs(pos.x) > 0.10 && pos.y > 0.77 && pos.y < 0.85 && pos.z > 0.02 && pos.z < 0.44) {
      out.copy(crimsonCol).multiplyScalar(0.92 + 0.1 * n.y);
    }
  };
  p.loftClosed(tankRings, BLACK_PAINT, { capStart: true, capEnd: true, tint: tankTint });
  ch.cyl(0.036, 0.036, 0.022, 12, CHROME, 0, 0.935, 0.30);

  // Kanapa dwuosobowa (miękko wyprofilowana)
  const seatRings: V3[][] = [];
  for (const [z, hw, yb, yt] of [
    [-0.78, 0.10, 0.69, 0.79],
    [-0.64, 0.135, 0.68, 0.80],
    [-0.32, 0.14, 0.67, 0.78],
    [-0.08, 0.115, 0.68, 0.77],
  ] as const) {
    seatRings.push([
      [0, yb, z],
      [hw, yb + 0.02, z],
      [hw * 0.92, yt - 0.015, z],
      [0, yt, z],
      [-hw * 0.92, yt - 0.015, z],
      [-hw, yb + 0.02, z],
    ]);
  }
  mt.loftClosed(seatRings, SEAT, { capStart: true, capEnd: true });
  // Schowki boczne pod kanapą
  p.box(0.24, 0.20, 0.26, BLACK_PAINT, 0, 0.56, -0.26);

  // Silnik dwusuwowy 125 cm³ z żebrami chłodzenia, gaźnikiem i wydechem typu cygaro
  mt.ball(0.11, 0x868a8d, 0, 0.44, 0.04, 1.15, 0.95, 1.35, 0, 0, 0, 10, 8); // karter
  for (let i = 0; i < 6; i++) {
    ch.cyl(0.088, 0.088, 0.012, 12, 0xa8acaf, 0, 0.53 + i * 0.024, 0.12, 0.18);
  }
  ch.cyl(0.055, 0.055, 0.16, 10, 0x767a7d, 0, 0.59, 0.12, 0.18);
  // Zakrzywione kolanko i chromowany tłumik po prawej (-X)
  ch.rod([-0.04, 0.58, 0.19], [-0.15, 0.36, 0.14], 0.022, 0.022, CHROME, 8);
  ch.rod([-0.15, 0.36, 0.14], [-0.16, 0.34, -0.18], 0.022, 0.028, CHROME, 8);
  ch.cyl(0.044, 0.036, 0.72, 12, CHROME, -0.16, 0.35, -0.52, Math.PI / 2 - 0.04);

  // Tylny łukowy błotnik + lampka tylna + mała tablica
  const rfRows: V3[][] = [];
  for (let i = 0; i <= 10; i++) {
    const a = -0.35 + (i / 10) * 2.15;
    const y = 0.32 + Math.sin(a) * 0.38;
    const z = -0.66 - Math.cos(a) * 0.38;
    rfRows.push([
      [-0.08, y - 0.015, z],
      [0, y, z],
      [0.08, y - 0.015, z],
    ]);
  }
  p.loftOpen(rfRows, BLACK_PAINT, { doubleSided: true, tint: paintTint });
  m.on('tail').box(0.075, 0.09, 0.055, 0xffffff, 0, 0.65, -0.96);
  addPlate(m, 0, 0.52, -0.98, 0.18, 0.13, true);

  // Przedni widelec (skręcany razem z przednim kołem i kierownicą — w układzie osi skrętu w [0, 0.32, 0.66])
  const fm = new MultiChannelBuilder();
  const fp = fm.on('paint');
  const fch = fm.on('chrome');
  const fmt = fm.on('matte');
  for (const s of [-1, 1]) {
    // lagi teleskopowe
    fch.rod([s * 0.10, 0.0, 0.0], [s * 0.10, 0.52, -0.16], 0.020, 0.020, CHROME, 8);
    fmt.rod([s * 0.10, 0.14, -0.04], [s * 0.10, 0.34, -0.10], 0.025, 0.025, RUBBER, 8); // gumy harmonijkowe
  }
  // półki widelca
  fmt.box(0.24, 0.032, 0.08, BLACK_PAINT, 0, 0.50, -0.15, -0.30);
  fmt.box(0.24, 0.032, 0.08, BLACK_PAINT, 0, 0.32, -0.09, -0.30);
  // kierownica z wygięciem, manetkami i klamkami
  fch.rod([0, 0.53, -0.16], [0.24, 0.62, -0.22], 0.014, 0.013, CHROME, 7);
  fch.rod([0, 0.53, -0.16], [-0.24, 0.62, -0.22], 0.014, 0.013, CHROME, 7);
  for (const s of [-1, 1]) {
    fmt.rod([s * 0.24, 0.62, -0.22], [s * 0.38, 0.62, -0.27], 0.019, 0.019, RUBBER, 8);
    fch.rod([s * 0.24, 0.60, -0.18], [s * 0.35, 0.59, -0.22], 0.005, 0.004, CHROME, 4);
  }
  // przedni błotnik nad kołem
  const ffRows: V3[][] = [];
  for (let i = 0; i <= 8; i++) {
    const a = 0.45 + (i / 8) * 1.95;
    const y = Math.sin(a) * 0.37;
    const z = Math.cos(a) * 0.37;
    ffRows.push([
      [-0.075, y - 0.012, z],
      [0, y, z],
      [0.075, y - 0.012, z],
    ]);
  }
  fp.loftOpen(ffRows, BLACK_PAINT, { doubleSided: true });
  // okrągła lampa przednia z chromowaną ramką i licznikiem
  fp.ball(0.11, BLACK_PAINT, 0, 0.46, -0.05, 1, 1, 1.15, 0, 0, 0, 12, 9);
  addRoundHeadlight(fm, 0, 0.46, 0.055, 0.092, CHROME);

  return {
    body: {
      channels: m.finish(),
      low: buildLowLodVehicle(1.98, 0.72, 1.05, BLACK_PAINT, 0.32, [-0.66, 0.66], 0, 0, 0, 0.35),
    },
    fork: fm.finish(),
  };
}

// ═════════════════════════════════════════════════════════════════════════════
//  11. ŁÓDŹ RYBACKA — ~5,10 × 1,72 m (klepkowy kadłub z wręgami i latarnią)
// ═════════════════════════════════════════════════════════════════════════════

function buildBoatData(): CachedVehiclePart {
  const m = new MultiChannelBuilder();
  const mt = m.on('matte');
  const p = m.on('paint');
  const ch = m.on('chrome');
  const PLANK = 0x85643f;
  const HULL_OUT = 0x453120;
  const HULL_IN = 0x735636;
  const DARK = 0x342417;

  const beam = (z: number): number => {
    const t = (z + 2.15) / 5.05;
    return Math.max(
      0.03,
      0.86 * (t < 0.45 ? 0.8 + 0.2 * Math.sin((t / 0.45) * (Math.PI / 2)) : Math.cos(((t - 0.45) / 0.55) * (Math.PI / 2)) ** 0.72),
    );
  };
  const rail = (z: number): number => {
    const t = (z + 2.15) / 5.05;
    return 0.66 + 0.42 * Math.max(0, t - 0.45) ** 1.6 * 2.2 + 0.05 * (1 - t);
  };

  // Poszycie zewnętrzne (klepkowe — delikatne schodki zakładkowe) i wewnętrzne
  const buildHull = (inner: boolean): void => {
    const N = 16;
    const k = inner ? 0.045 : 0;
    const rows: V3[][] = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const z = -2.15 + t * 5.05 - (inner ? (t - 0.5) * 0.10 : 0);
      const b = Math.max(0.025, beam(z) - k);
      const rY = rail(z);
      const keel = -0.20 + 0.62 * Math.max(0, t - 0.72) ** 1.5 * 4 + k;
      const row: V3[] = [];
      for (const [bx, by] of [
        [-1, 1],
        [-0.96, 0.74],
        [-0.88, 0.46],
        [-0.72, 0.22],
        [-0.42, 0.06],
        [0, 0],
        [0.42, 0.06],
        [0.72, 0.22],
        [0.88, 0.46],
        [0.96, 0.74],
        [1, 1],
      ] as const) {
        row.push([bx * b, keel + (rY - keel) * by, z]);
      }
      rows.push(row);
    }
    const hullTint: VertexTintFn = (pos, _n, base, out) => {
      // ciemniejszy pas zanurzenia (linia wodna)
      out.copy(base);
      if (!inner && pos.y < 0.16) out.multiplyScalar(0.68);
    };
    mt.loftOpen(rows, inner ? HULL_IN : HULL_OUT, { flip: inner, tint: hullTint });
    // Pawęż rufowa (pełne domknięcie od dna do górnej listwy)
    const r0 = rows[0];
    const transom: V3[][] = [
      r0,
      r0.map(([, y, z]) => [0, Math.min(0.68, Math.max(0.05, y * 0.55 + 0.30)), z]),
    ];
    mt.loftOpen(transom, inner ? HULL_IN : DARK, { flip: !inner });
  };
  buildHull(false);
  buildHull(true);

  for (const s of [-1, 1]) {
    for (let i = 0; i < 16; i++) {
      const z0 = -2.15 + (i / 16) * 5.05;
      const z1 = -2.15 + ((i + 1) / 16) * 5.05;
      mt.rod([s * beam(z0), rail(z0) + 0.01, z0], [s * beam(z1), rail(z1) + 0.01, z1], 0.042, 0.042, DARK, 6);
      p.rod([s * (beam(z0) * 0.985 + 0.012), rail(z0) - 0.15, z0], [s * (beam(z1) * 0.985 + 0.012), rail(z1) - 0.15, z1], 0.022, 0.022, 0x8a3b2a, 5);
      p.rod([s * (beam(z0) * 0.955 + 0.014), rail(z0) - 0.30, z0], [s * (beam(z1) * 0.955 + 0.014), rail(z1) - 0.30, z1], 0.014, 0.014, BONE, 4);
    }
    // Wręgi wewnętrzne (schowane głęboko w poszyciu — zero przebijania na zewnątrz)
    for (const z of [-1.7, -1.15, -0.6, -0.05, 0.5, 1.05, 1.6]) {
      mt.rod([s * (beam(z) - 0.09), rail(z) - 0.04, z], [s * (beam(z) * 0.58 - 0.06), 0.18, z], 0.022, 0.024, DARK, 5);
      mt.rod([s * (beam(z) * 0.58 - 0.06), 0.18, z], [0, 0.10, z], 0.024, 0.024, DARK, 5);
    }
    // Dulki i wiosła
    ch.torus(0.048, 0.012, BRASS, s * beam(-0.1), rail(-0.1) + 0.09, -0.1, 0, Math.PI / 2, 0, TWO_PI, 10, 5);
    mt.rod([s * 0.5, 0.50, -1.70], [s * 0.42, 0.62, 1.00], 0.022, 0.019, 0xa5834f, 6);
    mt.box(0.15, 0.024, 0.55, 0xa5834f, s * 0.40, 0.635, 1.24, -0.04);
  }
  // Gretingi, ławki, stewa, ster, sieć, skrzynka, lina
  for (let i = 0; i < 5; i++) mt.box(0.18, 0.028, 3.40, shadeHex(PLANK, 0.8 + (i % 2) * 0.16), -0.42 + i * 0.21, 0.17, -0.30);
  for (const z of [-1.55, -0.30, 1.00]) {
    mt.box(beam(z) * 1.66, 0.048, 0.30, PLANK, 0, 0.47, z);
    for (const s of [-1, 1]) mt.box(0.05, 0.28, 0.20, DARK, s * 0.34, 0.31, z);
  }
  mt.rod([0, 0.15, 2.72], [0, 1.20, 2.94], 0.058, 0.048, DARK, 7);
  mt.box(1.30, 0.09, 0.09, DARK, 0, 0.73, -2.15);
  mt.box(0.05, 0.75, 0.30, PLANK, 0, 0.42, -2.30, 0.10);
  mt.rod([0, 0.84, -2.26], [0.12, 0.92, -1.60], 0.022, 0.018, DARK, 6);
  mt.ball(0.34, 0x5c6850, -0.25, 0.27, -0.95, 1.1, 0.48, 0.80, 0, 0.4, 0, 9, 7);
  for (let i = 0; i < 6; i++) mt.ball(0.048, 0xb5702f, -0.25 + Math.cos(i * 1.05) * 0.28, 0.40, -0.95 + Math.sin(i * 1.05) * 0.20, 1, 1, 1, 0, 0, 0, 6);
  mt.box(0.50, 0.20, 0.38, 0x8f7a55, 0.16, 0.29, 0.42);
  for (let i = 0; i < 5; i++) p.ball(0.046, 0x9db0b5, 0.0 + i * 0.08, 0.41, 0.42 + (i % 2) * 0.08, 0.6, 0.6, 2.2, 0, i * 0.5, 0, 6);
  for (let i = 0; i < 3; i++) mt.torus(0.14 - i * 0.012, 0.022, 0xb7a47a, 0, 0.60 + i * 0.035, 1.75, Math.PI / 2, 0, 0, TWO_PI, 12, 5);
  mt.box(0.82, 0.04, 0.72, PLANK, 0, 0.56, 1.75);

  // Mosiężna latarnia na dziobie
  ch.rod([0, 1.10, 2.90], [0, 2.00, 2.72], 0.028, 0.022, BRASS, 7);
  ch.rod([0, 2.00, 2.72], [0, 2.04, 3.02], 0.018, 0.014, BRASS, 6);
  ch.torus(0.04, 0.008, BRASS, 0, 1.99, 3.02, 0, 0, 0, TWO_PI, 10, 4);
  ch.lathe([[0.02, 0.10], [0.05, 0.07], [0.12, 0], [0.10, -0.02]], BRASS, 0, 1.86, 3.02, 1, 1, 0, 12);
  ch.cyl(0.11, 0.12, 0.06, 12, BRASS, 0, 1.56, 3.02);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TWO_PI;
    ch.cyl(0.008, 0.008, 0.26, 4, BRASS, Math.sin(a) * 0.098, 1.72, 3.02 + Math.cos(a) * 0.098);
  }
  m.on('lantern').cyl(0.062, 0.074, 0.22, 10, 0xffffff, 0, 1.71, 3.02);

  return {
    channels: m.finish(),
    low: buildLowLodVehicle(5.05, 1.68, 0.85, HULL_OUT, 0, [], 0, 0, 0, -0.15),
  };
}

// ═════════════════════════════════════════════════════════════════════════════
//  Główny punkt wejścia: budowa pojazdu z cache'em, kołami, naklejkami i LOD
// ═════════════════════════════════════════════════════════════════════════════

export function buildDetailedVehicle(
  kind: VehicleModelKind,
  mats: VehicleMaterials,
  opts: VehicleBuildOptions = {},
  cache?: VehicleResourceCache,
): BuiltVehicle {
  const color =
    opts.color ??
    (isClassicKind(kind)
      ? CLASSIC_PAINT[kind]
      : kind === 'autosan'
      ? 0xd6d9d4
      : kind === 'fiat125p'
        ? 0xc9c0a6
        : kind === 'maluch'
          ? 0x7d97a8
          : kind === 'polonez'
            ? 0x5a2420
            : kind === 'wolga'
              ? 0x131518
              : kind === 'zuk'
                ? 0x5b6147
                : kind === 'nysa'
                  ? 0xd4d6d0
                  : 0x565d40);
  const stripe = opts.stripe ?? (kind === 'nysa' ? 0x2f5a94 : kind === 'autosan' ? 0x3f5f86 : undefined);
  const key = `veh:${kind}:${color}:${stripe ?? -1}:${opts.hasDriver ? 1 : 0}:${opts.taxi ? 1 : 0}:${opts.parked ? 1 : 0}:${opts.bundled ? 1 : 0}:${opts.wear ?? -1}`;

  const root = new THREE.Group();
  root.name = `vehicle-${kind}`;
  const lodHigh = new THREE.Group();
  root.add(lodHigh);

  const wheels: THREE.Object3D[] = [];
  const frontPivots: THREE.Object3D[] = [];
  let wheelRadius = 0.31;
  let wheelBaseHalf = 1.25;

  if (kind === 'wsk125') {
    wheelRadius = 0.32;
    wheelBaseHalf = 0.66;
    const wskData = buildWsk125Body();
    for (const [ch, geo] of wskData.body.channels) {
      const mesh = new THREE.Mesh(geo, mats[ch]);
      lodHigh.add(mesh);
    }
    // Skrętny widelec z przednim kołem
    const forkPivot = new THREE.Group();
    forkPivot.position.set(0, wheelRadius, wheelBaseHalf);
    for (const [ch, geo] of wskData.fork) {
      forkPivot.add(new THREE.Mesh(geo, mats[ch]));
    }
    const frontWheelParts = buildWheelParts(wheelRadius, 0.095, CHROME, CHROME, false, true);
    const fWheel = new THREE.Group();
    for (const [ch, geo] of frontWheelParts) fWheel.add(new THREE.Mesh(geo, mats[ch]));
    forkPivot.add(fWheel);
    lodHigh.add(forkPivot);
    wheels.push(fWheel);
    frontPivots.push(forkPivot);

    // Tylne koło
    const rWheel = new THREE.Group();
    rWheel.position.set(0, wheelRadius, -wheelBaseHalf);
    for (const [ch, geo] of frontWheelParts) rWheel.add(new THREE.Mesh(geo, mats[ch]));
    lodHigh.add(rWheel);
    wheels.push(rWheel);

    const lodLow = new THREE.Mesh(wskData.body.low, mats.matte);
    lodLow.visible = false;
    root.add(lodLow);
    return { root, lodHigh, lodLow, wheels, frontPivots, wheelRadius, wheelBaseHalf, isFar: false };
  }

  let data = cache?.models.get(key);
  if (!data) {
    switch (kind) {
      case 'fiat125p':
        data = buildFiat125pData(color, { ...opts, stripe });
        break;
      case 'maluch':
        data = buildMaluchData(color, { ...opts, stripe });
        break;
      case 'polonez':
        data = buildPolonezData(color, { ...opts, stripe });
        break;
      case 'wolga':
        data = buildWolgaData(color, { ...opts, stripe });
        break;
      case 'zuk':
        data = buildVanData('zuk', color, opts);
        break;
      case 'nysa':
        data = buildVanData('nysa', color, { ...opts, stripe: stripe ?? 0x2f5a94 });
        break;
      case 'autosan':
        data = buildAutosanData(color, stripe ?? 0x3f5f86, opts);
        break;
      case 'star266':
        data = buildStar266Data(opts);
        break;
      case 'jelcz':
        data = buildJelczData(opts);
        break;
      case 'ursus':
        data = buildUrsusData(opts);
        break;
      case 'boat':
        data = buildBoatData();
        break;
      default:
        data = buildClassicData(kind, color, opts);
    }
    cache?.models.set(key, data);
  }

  for (const [ch, geo] of data.channels) {
    const mesh = new THREE.Mesh(geo, mats[ch]);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    lodHigh.add(mesh);
  }

  // Koła, napisy i dodatki wg typu pojazdu
  switch (kind) {
    case 'fiat125p':
      wheelRadius = 0.31;
      wheelBaseHalf = 1.255;
      attachWheels(lodHigh, wheels, frontPivots, mats, cache, wheelRadius, 0.18, [-0.69, 0.69], [-1.26, 1.25], CHROME, 0x8e9390);
      if (opts.taxi) addTaxiRoofSign(lodHigh, cache, opts.label ?? 'TAXI', 1.54, -0.14, 0.64, 0.21, 0.19);
      break;
    case 'maluch':
      wheelRadius = 0.255;
      wheelBaseHalf = 0.91;
      attachWheels(lodHigh, wheels, frontPivots, mats, cache, wheelRadius, 0.14, [-0.58, 0.58], [-0.88, 0.94], CHROME, 0x8a8f8c);
      if (opts.taxi) addTaxiRoofSign(lodHigh, cache, opts.label ?? 'TAXI', 1.425, -0.26, 0.52, 0.17, 0.16);
      break;
    case 'polonez':
      wheelRadius = 0.305;
      wheelBaseHalf = 1.255;
      attachWheels(lodHigh, wheels, frontPivots, mats, cache, wheelRadius, 0.19, [-0.71, 0.71], [-1.26, 1.25], 0x26282a, 0x909492);
      if (opts.taxi) addTaxiRoofSign(lodHigh, cache, opts.label ?? 'TAXI', 1.48, -0.08, 0.64, 0.21, 0.19);
      break;
    case 'wolga':
      wheelRadius = 0.34;
      wheelBaseHalf = 1.40;
      attachWheels(lodHigh, wheels, frontPivots, mats, cache, wheelRadius, 0.21, [-0.77, 0.77], [-1.42, 1.38], CHROME, 0x26282b);
      if (opts.taxi) addTaxiRoofSign(lodHigh, cache, opts.label ?? 'VIP TAXI', 1.59, -0.12, 0.74, 0.22, 0.20);
      break;
    case 'zuk':
      wheelRadius = 0.35;
      wheelBaseHalf = 1.35;
      attachWheels(lodHigh, wheels, frontPivots, mats, cache, wheelRadius, 0.21, [-0.75, 0.75], [-1.35, 1.35], CHROME, 0x7a7e76);
      break;
    case 'nysa':
      wheelRadius = 0.35;
      wheelBaseHalf = 1.35;
      attachWheels(lodHigh, wheels, frontPivots, mats, cache, wheelRadius, 0.21, [-0.76, 0.76], [-1.35, 1.35], CHROME, 0x8a8e8c);
      addPairedSideDecal(lodHigh, cache, 'MILICJA', '#2f5a94', '#f0eee4', 1.08, 0.24, 0.922, 1.07, -0.68, 0.15);
      break;
    case 'autosan':
      wheelRadius = 0.50;
      wheelBaseHalf = 2.90;
      attachWheels(lodHigh, wheels, frontPivots, mats, cache, wheelRadius, 0.34, [-1.06, 1.06], [-2.95, 2.85], 0x5d615e, 0x7a7e7b);
      addTextDecal(lodHigh, cache, opts.label ?? 'PRZYPŁAW – ZAPORA 47', '#1c1913', '#ffd17a', 1.50, 0.24, 0, 2.58, 4.925, 0, 0.45);
      addPairedSideDecal(lodHigh, cache, 'PKS', '#e6dfc8', '#8a2f24', 0.62, 0.24, 1.272, 1.08, 0.20, 0.12);
      break;
    case 'star266':
      wheelRadius = 0.52;
      wheelBaseHalf = 2.10;
      attachWheels(lodHigh, wheels, frontPivots, mats, cache, wheelRadius, 0.34, [-0.98, 0.98], [-2.46, -1.26, 2.10], 0x454a36, 0x4b513a, true);
      break;
    case 'jelcz':
      wheelRadius = 0.50;
      wheelBaseHalf = 2.34;
      attachWheels(lodHigh, wheels, frontPivots, mats, cache, wheelRadius, 0.34, [-1.02, 1.02], [-2.55, -1.30, 2.34], 0x9e9a8c, 0x8b8779, false);
      break;
    case 'ursus':
      wheelRadius = 0.85;
      wheelBaseHalf = 1.42;
      attachWheels(lodHigh, wheels, frontPivots, mats, cache, 0.85, 0.40, [-0.84, 0.84], [-0.68], 0x9b7a2c, 0xc9a34a, true, 1);
      attachWheels(lodHigh, wheels, frontPivots, mats, cache, 0.45, 0.22, [-0.76, 0.76], [1.42], 0x9b7a2c, 0xc9a34a, true, 0.85 / 0.45);
      break;
    case 'boat':
      wheelRadius = 0;
      wheelBaseHalf = 0;
      break;
    default:
      wheelRadius = addClassicExtras(kind, lodHigh, wheels, frontPivots, mats, cache);
      wheelBaseHalf = classicWheelBaseHalf(kind);
  }

  const lodLow = new THREE.Mesh(data.low, mats.paint);
  lodLow.name = `vehicle-${kind}:lod`;
  lodLow.visible = false;
  lodLow.castShadow = false;
  lodLow.receiveShadow = false;
  root.add(lodLow);

  return { root, lodHigh, lodLow, wheels, frontPivots, wheelRadius, wheelBaseHalf, isFar: false };
}

/** Przełącza szczegółowy model pojazdu na lekki 1-draw-call LOD powyżej ~60 m (z histerezą). */
export function updateVehicleLod(v: { lodHigh?: THREE.Object3D; lodLow?: THREE.Object3D; isFar?: boolean }, distSq: number): void {
  if (!v.lodHigh || !v.lodLow) return;
  const wantFar = v.isFar ? distSq > 56 * 56 : distSq > 64 * 64;
  if (wantFar !== v.isFar) {
    v.isFar = wantFar;
    v.lodHigh.visible = !wantFar;
    v.lodLow.visible = wantFar;
  }
}

/** Włącza rzucanie/odbieranie cieni na nieprzezroczystych częściach pojazdu (dla aut gracza). */
export function setVehicleShadows(v: BuiltVehicle, cast: boolean, receive: boolean): void {
  v.lodHigh.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const mat = m.material as THREE.Material;
    if (mat && mat.transparent) return;
    m.castShadow = cast;
    m.receiveShadow = receive;
  });
}
