/**
 * Pięć klasyków z Warsztatu Bogdana. Bryły z tych samych klocków co reszta aut
 * (loft nadwozia, kabina, koła), więc liczba draw calli zostaje jak u Poloneza.
 * Przód = +Z, środek w (0,0), koła na y = 0.
 */
import * as THREE from 'three';
import {
  MultiChannelBuilder,
  addBumper,
  addCarInterior,
  addPanelDetails,
  addPlate,
  addRoundHeadlight,
  addSedanGreenhouse,
  addTextDecal,
  attachWheels,
  buildLowLodVehicle,
  loftBodyHull,
  makeCarPaintTint,
  type BodyStation,
  type CachedVehiclePart,
  type VehicleBuildOptions,
  type VehicleMaterials,
  type VehicleResourceCache,
} from './Vehicles';
import { TWO_PI, shadeHex } from './MeshKit';

export type ClassicKind = 'syrena_sport' | 'stratopolonez' | 'warszawa_210' | 'mercedes_w123' | 'porsche_911_pewex';

export const CLASSIC_PAINT: Record<ClassicKind, number> = {
  syrena_sport: 0xa82c22,
  stratopolonez: 0xc8452b,
  warszawa_210: 0x35587a,
  mercedes_w123: 0x1b1b1e,
  porsche_911_pewex: 0xd8d2c2,
};

export function isClassicKind(kind: string): kind is ClassicKind {
  return kind in CLASSIC_PAINT;
}

interface Wheels {
  r: number;
  w: number;
  x: number;
  zs: [number, number];
  cap: number;
  rim: number;
}

const WHEELS: Record<ClassicKind, Wheels> = {
  syrena_sport: { r: 0.3, w: 0.16, x: 0.67, zs: [-1.2, 1.24], cap: 0xd2d6d8, rim: 0xd9d2bd },
  stratopolonez: { r: 0.32, w: 0.27, x: 0.78, zs: [-1.08, 1.2], cap: 0x2a2c2e, rim: 0xd8b25a },
  warszawa_210: { r: 0.33, w: 0.18, x: 0.74, zs: [-1.42, 1.42], cap: 0xd2d6d8, rim: 0x35587a },
  mercedes_w123: { r: 0.32, w: 0.2, x: 0.74, zs: [-1.4, 1.4], cap: 0xc6cacc, rim: 0x24262a },
  porsche_911_pewex: { r: 0.32, w: 0.24, x: 0.73, zs: [-1.14, 1.14], cap: 0x202224, rim: 0xc4c8cc },
};

export function classicWheelBaseHalf(kind: ClassicKind): number {
  const [a, b] = WHEELS[kind].zs;
  return (b - a) / 2;
}

const CHROME = 0xd2d6d8;
const BLACK = 0x161719;
const TRIM = 0x26282a;
const AMBER = 0xd67c22;
const CREAM = 0xeee4c8;

type Row = [z: number, xSill: number, xMid: number, xBelt: number, xDeck: number, ySill: number, yMid: number, yBelt: number, yCenter: number];

function stations(rows: Row[]): BodyStation[] {
  return rows.map(([z, xSill, xMid, xBelt, xDeck, ySill, yMid, yBelt, yCenter]) => ({ z, xSill, xMid, xBelt, xDeck, ySill, yMid, yBelt, yCenter }));
}

interface Shell {
  m: MultiChannelBuilder;
  mt: ReturnType<MultiChannelBuilder['on']>;
  ch: ReturnType<MultiChannelBuilder['on']>;
  paint: ReturnType<MultiChannelBuilder['on']>;
  tint: ReturnType<typeof makeCarPaintTint>;
}

function shell(kind: ClassicKind, color: number, wear: number, rows: Row[], archR: number): Shell {
  const m = new MultiChannelBuilder();
  const w = WHEELS[kind];
  const tint = makeCarPaintTint(0.24, w.zs, w.r, wear, kind.length * 97);
  loftBodyHull(m.on('paint'), stations(rows), w.zs, w.r, archR, color, tint, true);
  const front = rows[rows.length - 1][0];
  m.on('matte').box(1.14, 0.4, front - rows[0][0] - 0.3, 0x0f1011, 0, 0.45, (front + rows[0][0]) / 2);
  return { m, mt: m.on('matte'), ch: m.on('chrome'), paint: m.on('paint'), tint };
}

/** FSO Syrena Sport 1960: niski, obły roadster ze zdejmowanym dachem, lampy w błotnikach. */
function syrena(color: number, wear: number): CachedVehiclePart {
  const s = shell('syrena_sport', color, wear, [
    [-2.04, 0.52, 0.6, 0.58, 0.5, 0.36, 0.5, 0.66, 0.68],
    [-1.8, 0.66, 0.73, 0.71, 0.6, 0.28, 0.52, 0.78, 0.77],
    [-1.15, 0.72, 0.79, 0.75, 0.58, 0.24, 0.54, 0.86, 0.79],
    [-0.45, 0.71, 0.76, 0.73, 0.64, 0.24, 0.52, 0.8, 0.82],
    [0.45, 0.71, 0.76, 0.73, 0.64, 0.24, 0.52, 0.79, 0.83],
    [1.25, 0.72, 0.79, 0.75, 0.52, 0.24, 0.54, 0.84, 0.73],
    [1.78, 0.68, 0.74, 0.7, 0.45, 0.27, 0.51, 0.74, 0.65],
    [2.08, 0.46, 0.55, 0.52, 0.36, 0.34, 0.46, 0.58, 0.55],
  ], 0.37);
  const { m, mt, ch } = s;
  addSedanGreenhouse(m, {
    color,
    roofColor: CREAM,
    paintTint: s.tint,
    beltW: 1.4,
    roofW: 1.02,
    beltY: 0.8,
    roofY: 1.2,
    a0: 0.46,
    a1: 0.02,
    b: -0.56,
    c1: -0.66,
    c0: -1.14,
    cPillarW: 0.2,
    chromeTrim: true,
  });
  addCarInterior(m, { width: 1.26, floorY: 0.3, beltY: 0.79, dashZ: 0.3, frontSeatZ: -0.4, hasDriver: false, seatColor: 0xb98f62 });
  addPanelDetails(m, { halfW: 0.765, doorZs: [-0.6, 0.45], y0: 0.3, y1: 0.76, handleY: 0.7, trimY: 0.52, trimZ0: -1.6, trimZ1: 1.65, trimColor: CHROME, trimChrome: true, hoodSeam: [0.42, 0.55, 0.845, 1.72, 0.7, 0.71] });
  // wloty: owalna paszcza z chromowaną obwódką
  mt.ball(0.2, 0x0b0c0d, 0, 0.46, 2.04, 1.75, 0.62, 0.5);
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * TWO_PI;
    const c = ((i + 1) / 20) * TWO_PI;
    ch.rod([0.35 * Math.cos(a), 0.46 + 0.124 * Math.sin(a), 2.12], [0.35 * Math.cos(c), 0.46 + 0.124 * Math.sin(c), 2.12], 0.014, 0.014, CHROME, 6);
  }
  for (let i = -3; i <= 3; i++) ch.box(0.008, 0.248 * Math.sqrt(1 - (i * 0.085 / 0.35) ** 2), 0.012, CHROME, i * 0.085, 0.46, 2.132);
  for (const side of [-1, 1]) {
    // obłe grzbiety błotników z kloszami reflektorów
    s.paint.tint = s.tint;
    s.paint.ball(0.17, color, side * 0.55, 0.73, 1.6, 0.92, 0.82, 2.2);
    s.paint.ball(0.17, color, side * 0.57, 0.78, -1.6, 0.8, 0.7, 2.3);
    s.paint.tint = null;
    addRoundHeadlight(m, side * 0.55, 0.72, 1.96, 0.1);
    m.on('tail').ball(0.06, 0xffffff, side * 0.55, 0.68, -2.04, 1, 1.6, 0.6);
    ch.torus(0.064, 0.012, CHROME, side * 0.55, 0.68, -2.035, 0, 0, 0, TWO_PI, 12, 5);
    m.on('paint').box(0.11, 0.04, 0.03, AMBER, side * 0.42, 0.55, 2.06);
    ch.rod([side * 0.3, 0.45, 2.14], [side * 0.68, 0.46, 1.94], 0.022, 0.022, CHROME, 6);
    ch.rod([side * 0.3, 0.45, -2.1], [side * 0.62, 0.46, -1.92], 0.022, 0.022, CHROME, 6);
  }
  ch.ball(0.035, 0x9c2c24, 0, 0.66, 2.0, 1, 1, 0.5);
  addPlate(m, 0, 0.3, 2.04, 0.4, 0.09, false);
  addPlate(m, 0, 0.5, -2.07, 0.4, 0.09, true);
  ch.cyl(0.025, 0.025, 0.22, 8, 0x626564, -0.42, 0.26, -2.0, Math.PI / 2);
  return { channels: m.finish(), low: buildLowLodVehicle(4.15, 1.56, 1.22, color, 0.3, [-1.2, 1.24], 1.4, -0.4, 0.4, 0.24) };
}

/** Stratopolonez: klin Poloneza na rozstawie rajdówki, poszerzone błotniki, skrzydło i halogeny. */
function strato(color: number, wear: number): CachedVehiclePart {
  const s = shell('stratopolonez', color, wear, [
    [-1.84, 0.8, 0.87, 0.85, 0.74, 0.34, 0.62, 0.97, 0.98],
    [-1.55, 0.84, 0.93, 0.9, 0.76, 0.26, 0.6, 0.99, 0.99],
    [-0.95, 0.82, 0.9, 0.86, 0.74, 0.22, 0.56, 0.94, 0.96],
    [0.3, 0.76, 0.81, 0.79, 0.7, 0.22, 0.52, 0.86, 0.89],
    [1.2, 0.82, 0.9, 0.86, 0.68, 0.22, 0.52, 0.81, 0.79],
    [1.72, 0.78, 0.84, 0.81, 0.68, 0.24, 0.46, 0.68, 0.69],
    [2.04, 0.72, 0.78, 0.74, 0.66, 0.27, 0.42, 0.58, 0.6],
  ], 0.41);
  const { m, mt, ch } = s;
  addSedanGreenhouse(m, {
    color,
    roofColor: CREAM,
    paintTint: s.tint,
    beltW: 1.56,
    roofW: 1.22,
    beltY: 0.88,
    roofY: 1.27,
    a0: 0.86,
    a1: 0.24,
    b: -0.38,
    c1: -0.58,
    c0: -1.16,
    cPillarW: 0.36,
    chromeTrim: false,
  });
  addCarInterior(m, { width: 1.38, floorY: 0.32, beltY: 0.86, dashZ: 0.66, frontSeatZ: -0.1, hasDriver: false, seatColor: 0x2c2e33 });
  addPanelDetails(m, { halfW: 0.825, doorZs: [-0.55, 0.66], y0: 0.3, y1: 0.84, handleY: 0.78, trimY: 0.4, trimZ0: -0.62, trimZ1: 0.7, trimColor: TRIM, trimH: 0.12, hoodSeam: [0.6, 0.9, 0.89, 1.95, 0.64, 0.66] });
  for (const side of [-1, 1]) {
    // poszerzenia nadkoli i biało-granatowe pasy rajdowe
    for (const z of [-1.08, 1.2]) mt.torus(0.44, 0.045, TRIM, side * 0.9, 0.32, z, 0, side * (Math.PI / 2), 0, Math.PI, 20, 6);
    mt.box(0.012, 0.075, 1.22, 0xf0ede0, side * 0.832, 0.7, 0.04);
    mt.box(0.012, 0.045, 1.22, 0x1f3560, side * 0.833, 0.62, 0.04);
    s.paint.box(0.14, 0.012, 0.95, 0xf0ede0, side * 0.2, 0.855, 1.36, 0.19);
    // reflektory w czarnym pasie
    addRoundHeadlight(m, side * 0.52, 0.5, 2.05, 0.075, BLACK, true);
    m.on('paint').box(0.13, 0.05, 0.03, AMBER, side * 0.68, 0.48, 2.055);
    // zapasowe halogeny rajdowe na masce
    mt.rod([side * 0.19, 0.55, 2.08], [side * 0.19, 0.66, 2.09], 0.016, 0.016, BLACK, 5);
    addRoundHeadlight(m, side * 0.19, 0.72, 2.1, 0.095, BLACK, true);
    // boczne wloty chłodzenia silnika
    for (let i = 0; i < 4; i++) mt.box(0.016, 0.02, 0.34, 0x0d0e0f, side * (0.9 - i * 0.006), 0.66 + i * 0.05, -0.76);
    m.on('tail').cyl(0.075, 0.075, 0.03, 14, 0xffffff, side * 0.52, 0.78, -1.855, Math.PI / 2);
    m.on('tail').cyl(0.075, 0.075, 0.03, 14, 0xffffff, side * 0.7, 0.78, -1.855, Math.PI / 2);
    // słupki skrzydła
    mt.box(0.05, 0.34, 0.14, BLACK, side * 0.66, 1.12, -1.66, -0.2);
    mt.box(0.026, 0.14, 0.36, BLACK, side * 0.86, 1.28, -1.74);
    mt.box(0.14, 0.015, 0.3, 0x101112, side * 0.3, 0.985, -1.0);
  }
  s.paint.box(1.68, 0.05, 0.3, 0xf0ede0, 0, 1.28, -1.74, 0.16);
  // żaluzje nad silnikiem V6
  for (let i = 0; i < 6; i++) mt.box(1.0 - i * 0.02, 0.028, 0.07, 0x121314, 0, 1.075 - i * 0.012, -1.02 - i * 0.1, 0.35);
  // lotka na krawędzi dachu
  s.paint.box(1.16, 0.03, 0.18, color, 0, 1.33, -0.62, 0.22);
  mt.box(1.4, 0.13, 0.05, 0x101112, 0, 0.5, 2.035);
  mt.box(1.62, 0.09, 0.18, TRIM, 0, 0.3, 2.04);
  mt.box(1.6, 0.2, 0.04, 0x101112, 0, 0.78, -1.84);
  mt.box(1.66, 0.14, 0.14, TRIM, 0, 0.42, -1.86);
  addPlate(m, 0, 0.3, 2.14, 0.42, 0.09, false);
  addPlate(m, 0, 0.6, -1.86, 0.42, 0.1, true);
  for (const x of [-0.2, 0.2]) ch.cyl(0.05, 0.055, 0.2, 10, 0x77797a, x, 0.34, -1.9, Math.PI / 2);
  return { channels: m.finish(), low: buildLowLodVehicle(3.95, 1.8, 1.28, color, 0.32, [-1.08, 1.2], 1.6, -0.2, 0.4, 0.22) };
}

/** Warszawa 210 Ghia 1964: długi, trzybryłowy sedan z dużą szklarnią i chromem. */
function warszawa(color: number, wear: number): CachedVehiclePart {
  const s = shell('warszawa_210', color, wear, [
    [-2.36, 0.72, 0.79, 0.78, 0.66, 0.34, 0.6, 0.96, 0.94],
    [-2.14, 0.77, 0.85, 0.84, 0.69, 0.27, 0.6, 1.0, 0.97],
    [-1.35, 0.79, 0.86, 0.83, 0.72, 0.26, 0.6, 0.98, 1.0],
    [0.95, 0.79, 0.86, 0.83, 0.72, 0.26, 0.6, 0.97, 1.0],
    [1.8, 0.78, 0.85, 0.83, 0.66, 0.27, 0.6, 0.96, 0.93],
    [2.26, 0.74, 0.82, 0.81, 0.62, 0.3, 0.58, 0.91, 0.86],
    [2.36, 0.7, 0.78, 0.77, 0.6, 0.33, 0.56, 0.86, 0.83],
  ], 0.39);
  const { m, mt, ch } = s;
  addSedanGreenhouse(m, {
    color,
    roofColor: CREAM,
    paintTint: s.tint,
    beltW: 1.64,
    roofW: 1.36,
    beltY: 0.99,
    roofY: 1.52,
    a0: 1.02,
    a1: 0.6,
    b: -0.14,
    c1: -1.02,
    c0: -1.36,
    cPillarW: 0.19,
    chromeTrim: true,
  });
  addCarInterior(m, { width: 1.46, floorY: 0.38, beltY: 0.98, dashZ: 0.84, frontSeatZ: 0.14, rearSeatZ: -0.86, hasDriver: false, seatColor: 0xd8ccae });
  addPanelDetails(m, { halfW: 0.86, doorZs: [-1.06, -0.14, 0.9], y0: 0.32, y1: 0.96, handleY: 0.88, trimY: 0.72, trimZ0: -2.2, trimZ1: 2.2, trimColor: CHROME, trimH: 0.034, trimChrome: true, hoodSeam: [0.66, 1.06, 1.0, 2.2, 0.9, 0.9], trunkSeam: [0.66, -1.42, 1.0, -2.18, 0.98, 0.98] });
  // szeroka, niska atrapa włoskiego kroju
  mt.box(1.1, 0.24, 0.04, 0x0e0f10, 0, 0.66, 2.36);
  for (let i = 0; i < 5; i++) ch.box(1.1, 0.012, 0.03, CHROME, 0, 0.57 + i * 0.045, 2.385);
  ch.box(1.16, 0.022, 0.05, CHROME, 0, 0.79, 2.37);
  ch.cyl(0.075, 0.075, 0.025, 16, 0xe8e2cc, 0, 0.66, 2.4, Math.PI / 2);
  for (const side of [-1, 1]) {
    addRoundHeadlight(m, side * 0.68, 0.71, 2.37, 0.095);
    m.on('paint').box(0.16, 0.07, 0.03, AMBER, side * 0.66, 0.54, 2.365);
    // płetwy tylne z pionowymi lampami
    s.paint.tint = s.tint;
    s.paint.box(0.07, 0.09, 0.9, color, side * 0.75, 1.02, -1.92, -0.06);
    s.paint.tint = null;
    ch.box(0.09, 0.4, 0.05, CHROME, side * 0.73, 0.82, -2.37);
    m.on('tail').box(0.055, 0.34, 0.055, 0xffffff, side * 0.73, 0.82, -2.38);
    ch.box(0.014, 0.014, 4.3, CHROME, side * 0.865, 0.42, 0);
  }
  ch.box(0.7, 0.05, 0.02, CHROME, 0, 0.86, -2.365);
  addBumper(m, 1.74, 0.44, 2.38, 1, { chrome: true, height: 0.12, depth: 0.09, guards: true });
  addBumper(m, 1.74, 0.44, -2.38, -1, { chrome: true, height: 0.12, depth: 0.09, guards: true });
  addPlate(m, 0, 0.33, 2.38, 0.44, 0.1, false);
  addPlate(m, 0, 0.66, -2.375, 0.44, 0.1, true);
  ch.cyl(0.024, 0.024, 0.22, 8, 0x626564, -0.5, 0.27, -2.34, Math.PI / 2);
  return { channels: m.finish(), low: buildLowLodVehicle(4.8, 1.73, 1.52, color, 0.33, [-1.42, 1.42], 2.3, -0.3, 0.52, 0.26) };
}

/** Mercedes W123 „Beczka”: pionowa chromowana atrapa, szerokie klosze, żebrowane lampy. */
function beczka(color: number, wear: number): CachedVehiclePart {
  const s = shell('mercedes_w123', color, wear, [
    [-2.34, 0.76, 0.82, 0.8, 0.72, 0.34, 0.58, 0.9, 0.92],
    [-2.18, 0.81, 0.88, 0.86, 0.76, 0.27, 0.6, 0.97, 0.99],
    [-1.3, 0.82, 0.89, 0.865, 0.77, 0.26, 0.6, 0.97, 1.0],
    [1.0, 0.82, 0.89, 0.865, 0.77, 0.26, 0.6, 0.96, 0.99],
    [1.95, 0.8, 0.87, 0.85, 0.74, 0.27, 0.58, 0.9, 0.93],
    [2.3, 0.76, 0.84, 0.82, 0.72, 0.3, 0.57, 0.86, 0.88],
  ], 0.385);
  const { m, mt, ch } = s;
  addSedanGreenhouse(m, {
    color,
    paintTint: s.tint,
    beltW: 1.68,
    roofW: 1.36,
    beltY: 0.97,
    roofY: 1.44,
    a0: 0.98,
    a1: 0.46,
    b: -0.18,
    c1: -0.98,
    c0: -1.42,
    cPillarW: 0.3,
    chromeTrim: true,
  });
  addCarInterior(m, { width: 1.5, floorY: 0.37, beltY: 0.96, dashZ: 0.8, frontSeatZ: 0.08, rearSeatZ: -0.86, hasDriver: false, seatColor: 0x8a6c4c });
  addPanelDetails(m, { halfW: 0.89, doorZs: [-1.08, -0.18, 0.86], y0: 0.31, y1: 0.94, handleY: 0.86, trimY: 0.6, trimZ0: -2.2, trimZ1: 2.16, trimColor: TRIM, trimH: 0.07, hoodSeam: [0.7, 1.02, 0.99, 2.18, 0.9, 0.92], trunkSeam: [0.72, -1.48, 1.0, -2.2, 0.985, 1.0] });
  // atrapa: chromowana rama, pionowa listwa i gwiazda na masce
  ch.box(0.6, 0.29, 0.05, CHROME, 0, 0.7, 2.31);
  mt.box(0.54, 0.23, 0.03, 0x121315, 0, 0.7, 2.335);
  for (let i = 0; i < 6; i++) ch.box(0.54, 0.008, 0.012, 0x9aa0a4, 0, 0.61 + i * 0.036, 2.352);
  ch.box(0.028, 0.23, 0.014, CHROME, 0, 0.7, 2.355);
  ch.rod([0, 0.9, 2.27], [0, 0.955, 2.27], 0.008, 0.008, CHROME, 5);
  ch.torus(0.045, 0.007, CHROME, 0, 1.0, 2.27, 0, 0, 0, TWO_PI, 18, 5);
  for (const a of [0, (Math.PI * 2) / 3, (Math.PI * 4) / 3]) ch.rod([0, 1.0, 2.27], [Math.sin(a) * 0.043, 1.0 + Math.cos(a) * 0.043, 2.27], 0.007, 0.002, CHROME, 4);
  for (const side of [-1, 1]) {
    // prostokątny klosz z dwiema lampami i zawinięty kierunkowskaz
    ch.box(0.4, 0.21, 0.03, CHROME, side * 0.55, 0.7, 2.305);
    mt.box(0.37, 0.18, 0.03, 0x1a1c1e, side * 0.55, 0.7, 2.315);
    addRoundHeadlight(m, side * 0.63, 0.7, 2.325, 0.072);
    addRoundHeadlight(m, side * 0.46, 0.7, 2.325, 0.058);
    m.on('paint').box(0.11, 0.19, 0.12, AMBER, side * 0.79, 0.7, 2.26);
    // żebrowane lampy tylne — brud ich się nie ima
    ch.box(0.46, 0.22, 0.02, CHROME, side * 0.55, 0.72, -2.34);
    m.on('tail').box(0.3, 0.19, 0.03, 0xffffff, side * 0.49, 0.72, -2.352);
    m.on('paint').box(0.12, 0.19, 0.032, AMBER, side * 0.71, 0.72, -2.352);
    for (let i = 0; i < 4; i++) mt.box(0.44, 0.012, 0.012, 0x3a1512, side * 0.55, 0.65 + i * 0.047, -2.37);
  }
  addBumper(m, 1.8, 0.44, 2.33, 1, { chrome: true, height: 0.14, depth: 0.1 });
  addBumper(m, 1.8, 0.44, -2.37, -1, { chrome: true, height: 0.14, depth: 0.1 });
  addPlate(m, 0, 0.32, 2.34, 0.48, 0.1, false);
  addPlate(m, 0, 0.72, -2.345, 0.46, 0.11, true);
  for (const x of [-0.56, -0.44]) ch.cyl(0.028, 0.028, 0.22, 8, 0x8a8d8e, x, 0.27, -2.32, Math.PI / 2);
  return { channels: m.finish(), low: buildLowLodVehicle(4.73, 1.79, 1.45, color, 0.32, [-1.4, 1.4], 2.25, -0.3, 0.48, 0.26) };
}

/** Porsche 911 Carrera: „żabie” błotniki, opadający dach do ogona, „płetwa wieloryba”. */
function porsche(color: number, wear: number): CachedVehiclePart {
  const s = shell('porsche_911_pewex', color, wear, [
    [-2.1, 0.74, 0.82, 0.78, 0.6, 0.36, 0.56, 0.82, 0.84],
    [-1.85, 0.82, 0.9, 0.85, 0.64, 0.27, 0.56, 0.9, 0.93],
    [-1.14, 0.82, 0.91, 0.84, 0.64, 0.22, 0.56, 0.94, 0.95],
    [-0.4, 0.74, 0.8, 0.77, 0.66, 0.22, 0.52, 0.86, 0.9],
    [0.65, 0.73, 0.79, 0.76, 0.6, 0.22, 0.52, 0.84, 0.87],
    [1.14, 0.76, 0.84, 0.78, 0.46, 0.22, 0.54, 0.86, 0.77],
    [1.72, 0.72, 0.8, 0.74, 0.44, 0.24, 0.48, 0.73, 0.65],
    [2.08, 0.62, 0.72, 0.66, 0.42, 0.3, 0.42, 0.52, 0.52],
  ], 0.39);
  const { m, mt, ch } = s;
  addSedanGreenhouse(m, {
    color,
    paintTint: s.tint,
    beltW: 1.5,
    roofW: 1.14,
    beltY: 0.87,
    roofY: 1.3,
    a0: 0.66,
    a1: 0.14,
    b: -0.52,
    c1: -0.6,
    c0: -1.52,
    cPillarW: 0.34,
    chromeTrim: false,
  });
  addCarInterior(m, { width: 1.34, floorY: 0.3, beltY: 0.85, dashZ: 0.48, frontSeatZ: -0.28, hasDriver: false, seatColor: 0x7c2a24 });
  addPanelDetails(m, { halfW: 0.79, doorZs: [-0.5, 0.6], y0: 0.3, y1: 0.83, handleY: 0.77, trimY: 0.46, trimZ0: -0.68, trimZ1: 0.68, trimColor: TRIM, trimH: 0.08, hoodSeam: [0.44, 0.74, 0.885, 1.9, 0.63, 0.63] });
  for (const side of [-1, 1]) {
    // długie przednie błotniki zakończone skośnymi reflektorami
    s.paint.tint = s.tint;
    s.paint.ball(0.17, color, side * 0.56, 0.72, 1.55, 0.95, 0.85, 2.55);
    s.paint.ball(0.2, color, side * 0.62, 0.76, -1.2, 1.25, 1.0, 2.0);
    s.paint.tint = null;
    addRoundHeadlight(m, side * 0.56, 0.7, 1.97, 0.11, color, false);
    m.on('paint').box(0.2, 0.06, 0.04, AMBER, side * 0.55, 0.47, 2.11);
    for (const z of [-1.14, 1.14]) mt.torus(0.41, 0.022, TRIM, side * 0.86, 0.32, z, 0, side * (Math.PI / 2), 0, Math.PI, 20, 5);
  }
  // „płetwa wieloryba”
  s.paint.box(1.22, 0.07, 0.52, color, 0, 1.02, -1.84, 0.07);
  mt.box(1.3, 0.055, 0.56, 0x121314, 0, 1.075, -1.86, 0.07);
  mt.box(1.3, 0.05, 0.06, 0x121314, 0, 1.105, -2.12, 0.07);
  mt.box(1.0, 0.1, 0.34, 0x141516, 0, 0.965, -1.8);
  for (let i = 0; i < 5; i++) mt.box(0.8, 0.012, 0.035, 0x2d2f31, 0, 1.108 - i * 0.004, -1.68 - i * 0.065, 0.07);
  // pas świateł przez całą szerokość
  m.on('tail').box(1.38, 0.11, 0.03, 0xffffff, 0, 0.68, -2.108);
  mt.box(0.62, 0.075, 0.015, 0x35100e, 0, 0.68, -2.13);
  addBumper(m, 1.52, 0.42, 2.09, 1, { chrome: false, height: 0.15, depth: 0.11 });
  addBumper(m, 1.62, 0.44, -2.12, -1, { chrome: false, height: 0.17, depth: 0.12 });
  addPlate(m, 0, 0.3, 2.14, 0.44, 0.09, false);
  addPlate(m, 0, 0.55, -2.115, 0.44, 0.1, true);
  ch.cyl(0.045, 0.048, 0.2, 10, 0x8a8d8e, -0.56, 0.3, -2.1, Math.PI / 2);
  ch.rod([0.62, 0.86, 0.78], [0.66, 1.34, 0.5], 0.004, 0.0025, CHROME, 4);
  return { channels: m.finish(), low: buildLowLodVehicle(4.3, 1.75, 1.3, color, 0.32, [-1.14, 1.14], 1.8, -0.35, 0.42, 0.22) };
}

const BUILDERS: Record<ClassicKind, (color: number, wear: number) => CachedVehiclePart> = {
  syrena_sport: syrena,
  stratopolonez: strato,
  warszawa_210: warszawa,
  mercedes_w123: beczka,
  porsche_911_pewex: porsche,
};

export function buildClassicData(kind: ClassicKind, color: number, opts: VehicleBuildOptions): CachedVehiclePart {
  return BUILDERS[kind](color, opts.wear ?? 0.14);
}

/** Koła i napisy: części, które nie są scalone z nadwoziem. */
export function addClassicExtras(
  kind: ClassicKind,
  lodHigh: THREE.Group,
  wheels: THREE.Object3D[],
  frontPivots: THREE.Object3D[],
  mats: VehicleMaterials,
  cache: VehicleResourceCache | undefined,
): number {
  const w = WHEELS[kind];
  attachWheels(lodHigh, wheels, frontPivots, mats, cache, w.r, w.w, [-w.x, w.x], w.zs, w.cap, w.rim);
  if (kind === 'warszawa_210') {
    // białe boki opon
    const key = 'classic:whitewall';
    let parts = cache?.wheels.get(key);
    if (!parts) {
      const a = new THREE.RingGeometry(w.r * 0.64, w.r * 0.8, 24).rotateY(Math.PI / 2).translate(w.w * 0.515, 0, 0);
      const b = new THREE.RingGeometry(w.r * 0.64, w.r * 0.8, 24).rotateY(-Math.PI / 2).translate(-w.w * 0.515, 0, 0);
      parts = [['chrome', a], ['chrome', b]];
      cache?.wheels.set(key, parts);
    }
    for (const wheel of wheels) for (const [ch, geo] of parts) wheel.add(new THREE.Mesh(geo, mats[ch]));
  }
  for (const side of [-1, 1]) {
    const ry = side * (Math.PI / 2);
    if (kind === 'stratopolonez') addTextDecal(lodHigh, cache, '47', '#f0ede0', '#141414', 0.36, 0.28, side * 0.845, 0.68, 0.36, ry, 0.12);
    if (kind === 'porsche_911_pewex') addTextDecal(lodHigh, cache, 'CARRERA', '#1b1d20', '#e8e2d0', 0.9, 0.11, side * 0.81, 0.4, 0.02, ry, 0.08);
  }
  return w.r;
}

/** Barwa zakurzonego wraka z oryginalnego lakieru. */
export function wreckPaint(kind: ClassicKind): number {
  const c = new THREE.Color(CLASSIC_PAINT[kind]).lerp(new THREE.Color(0x8d8474), 0.45);
  return shadeHex(c.getHex(), 0.92);
}
