/**
 * Fizyka auta gracza: model jednośladowy (bez THREE, bez alokacji w kroku).
 * Układ auta: `u` — do przodu, `v` — w lewo, `r` — obrót (dodatni = w lewo), `delta` — kąt kół
 * przednich (dodatni = w lewo). Silnik gry sam trzyma pozycję i kierunek (kolizje), tu są prędkości.
 */
import type { VehicleId } from '../types/game';

/** Najdłuższy podkrok symulacji [s]; `stepCar` wołać porcjami nie większymi niż to. */
export const CAR_SUBSTEP = 1 / 120;

export type SurfaceId = 'asphalt' | 'cobble' | 'gravel' | 'grass' | 'sand' | 'snow' | 'rock' | 'mud';

/** grip: mnożnik przyczepności; roll: dodatkowy opór [m/s²]; wet: mnożnik w deszczu */
export const SURFACES: Record<SurfaceId, { grip: number; roll: number; wet: number; rumble: number }> = {
  asphalt: { grip: 1, roll: 0, wet: 0.74, rumble: 0 },
  cobble: { grip: 0.88, roll: 0.25, wet: 0.7, rumble: 0.5 },
  gravel: { grip: 0.72, roll: 0.7, wet: 0.82, rumble: 0.45 },
  grass: { grip: 0.64, roll: 1.5, wet: 0.82, rumble: 0.6 },
  sand: { grip: 0.52, roll: 3.2, wet: 1.08, rumble: 0.35 },
  snow: { grip: 0.45, roll: 1.3, wet: 0.95, rumble: 0.3 },
  rock: { grip: 0.7, roll: 1.2, wet: 0.85, rumble: 0.9 },
  mud: { grip: 0.5, roll: 3.8, wet: 0.9, rumble: 0.3 },
};

export interface CarSpec {
  /** masa [kg] — słychać ją w zderzeniach i w bezwładności obrotu */
  mass: number;
  wheelbase: number;
  /** udział masy na przedniej osi */
  front: number;
  drive: 'front' | 'rear';
  /** przyczepność opon na suchym asfalcie (zręcznościowa, >1) */
  mu: number;
  /** przyspieszenie z miejsca [m/s²] */
  power: number;
  /** bezwładność obrotu (1 = neutralnie, więcej = ociężale) */
  inertia: number;
  /** miękkość zawieszenia (przechyły) */
  soft: number;
  /** maksymalny skręt kół [rad] */
  lock: number;
  /** przyczepność tyłu względem przodu (<1 = tył ucieka) */
  rear: number;
  gears: 4 | 5;
  moto?: boolean;
}

export const CAR_SPECS: Record<VehicleId, CarSpec> = {
  maluch: { mass: 620, wheelbase: 1.84, front: 0.41, drive: 'rear', mu: 1.55, power: 10.5, inertia: 0.85, soft: 1.0, lock: 0.62, rear: 1.04, gears: 4 },
  fiat125p: { mass: 1030, wheelbase: 2.5, front: 0.53, drive: 'rear', mu: 1.55, power: 10.5, inertia: 1.05, soft: 1.1, lock: 0.6, rear: 1.02, gears: 4 },
  polonez: { mass: 1180, wheelbase: 2.51, front: 0.55, drive: 'rear', mu: 1.55, power: 10, inertia: 1.3, soft: 1.25, lock: 0.56, rear: 1.03, gears: 5 },
  wolga: { mass: 1450, wheelbase: 2.8, front: 0.53, drive: 'rear', mu: 1.5, power: 10, inertia: 1.35, soft: 1.6, lock: 0.56, rear: 1.04, gears: 4 },
  wsk125: { mass: 190, wheelbase: 1.3, front: 0.48, drive: 'rear', mu: 1.65, power: 13, inertia: 0.8, soft: 0.6, lock: 0.6, rear: 1.18, gears: 4, moto: true },
  syrena_sport: { mass: 710, wheelbase: 2.3, front: 0.6, drive: 'front', mu: 1.72, power: 11.5, inertia: 0.85, soft: 0.8, lock: 0.62, rear: 1.03, gears: 4 },
  stratopolonez: { mass: 1100, wheelbase: 2.4, front: 0.47, drive: 'rear', mu: 1.9, power: 18, inertia: 0.9, soft: 0.55, lock: 0.6, rear: 1.0, gears: 5 },
  warszawa_210: { mass: 1380, wheelbase: 2.7, front: 0.54, drive: 'rear', mu: 1.45, power: 9, inertia: 1.35, soft: 1.5, lock: 0.55, rear: 1.04, gears: 4 },
  mercedes_w123: { mass: 1450, wheelbase: 2.8, front: 0.53, drive: 'rear', mu: 1.65, power: 12, inertia: 1.1, soft: 0.95, lock: 0.64, rear: 1.05, gears: 5 },
  porsche_911_pewex: { mass: 1160, wheelbase: 2.27, front: 0.39, drive: 'rear', mu: 1.85, power: 16, inertia: 0.8, soft: 0.55, lock: 0.6, rear: 0.95, gears: 5 },
};

/** Górne granice biegów jako ułamek prędkości maksymalnej. */
const GEARS: Record<4 | 5, readonly number[]> = { 4: [0.27, 0.47, 0.7, 1], 5: [0.22, 0.38, 0.55, 0.76, 1] };
const PULL: Record<4 | 5, readonly number[]> = { 4: [1.12, 1.04, 0.97, 0.92], 5: [1.15, 1.07, 1, 0.95, 0.9] };
const G = 9.81;
const SHIFT_TIME = 0.16;

export interface CarState {
  u: number;
  v: number;
  r: number;
  delta: number;
  /** wychylenie kierownicy −1…1 po wygładzeniu */
  steer: number;
  gear: number;
  shift: number;
  /** obroty 0…1 */
  rpm: number;
  /** przyspieszenia do przechyłów nadwozia i przenoszenia masy [m/s²] */
  ax: number;
  ay: number;
  /** poślizg tylnych opon 0…1 (ślady, dym) */
  slip: number;
  /** buksowanie kół napędowych przy ruszaniu 0…1 */
  spin: number;
  /** jak mocno tył jest jeszcze „puszczony” po ręcznym (1 → 0) */
  loose: number;
  /** czas stania z wciśniętym przeciwnym pedałem, zanim wskoczy drugi kierunek */
  hold: number;
  braking: boolean;
  reversing: boolean;
}

export interface CarInput {
  /** −1 (S) … 1 (W) */
  throttle: number;
  /** −1 (prawo) … 1 (lewo) */
  steer: number;
  handbrake: boolean;
  /** gałka pada: bez narastania jak na klawiaturze */
  analog: boolean;
}

export interface CarEnv {
  vmax: number;
  /** mnożniki z ulepszeń i pojazdu */
  grip: number;
  accel: number;
  surface: SurfaceId;
  wet: boolean;
  /** nachylenie wzdłuż auta (przyrost wysokości na metr, dodatnie = pod górę) */
  grade: number;
  /** nachylenie w poprzek (dodatnie = lewa strona wyżej) */
  bank: number;
  /** docisk kół: 1 na płaskim, mniej na szczycie górki, więcej w dołku */
  load: number;
  air: boolean;
}

export function createCarState(): CarState {
  return { u: 0, v: 0, r: 0, delta: 0, steer: 0, gear: 1, shift: 0, rpm: 0.12, ax: 0, ay: 0, slip: 0, spin: 0, loose: 0, hold: 0, braking: false, reversing: false };
}

export function resetCar(s: CarState): void {
  s.u = s.v = s.r = s.delta = s.steer = s.ax = s.ay = s.slip = s.spin = s.loose = s.hold = s.shift = 0;
  s.gear = 1;
  s.rpm = 0.12;
  s.braking = s.reversing = false;
}

const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
const toward = (v: number, to: number, step: number): number => (v < to ? Math.min(to, v + step) : Math.max(to, v - step));

/** Jeden podkrok (h ≤ CAR_SUBSTEP). Zmienia prędkości w `s`; pozycją zajmuje się wołający. */
export function stepCar(s: CarState, spec: CarSpec, env: CarEnv, inp: CarInput, h: number): void {
  const surf = SURFACES[env.surface];
  const mu = spec.mu * env.grip * surf.grip * (env.wet ? surf.wet : 1) * env.load;
  const u = s.u;
  const au = Math.abs(u);
  const L = spec.wheelbase;
  const a = L * (1 - spec.front);
  const b = L * spec.front;

  // ── kierownica: narastanie i szybki powrót na klawiaturze, pad wprost ──
  const target = clamp(inp.steer, -1, 1);
  if (inp.analog) s.steer += (target - s.steer) * Math.min(1, 14 * h);
  else {
    // na parkingu kierownica kręci się żwawo, przy setce tylko tyle, ile trzeba do zmiany pasa
    const calm = clamp((au - 6) / 26, 0, 1);
    s.steer = toward(s.steer, target, (target === 0 || target * s.steer < 0 ? 8 - 2 * calm : 4.6 - 2.2 * calm) * h);
  }
  const handbrake = inp.handbrake && !env.air;
  // skręt maleje z prędkością tak, żeby pełne wychylenie dawało mniej więcej granicę przyczepności
  const gripSteer = Math.atan((L * mu * G * 0.95) / Math.max(u * u, 1)) + 0.13;
  let maxSteer = Math.min(spec.lock, gripSteer);
  if (handbrake || s.loose > 0.05) maxSteer = Math.max(maxSteer, Math.min(spec.lock, 0.32));
  // lekkie samoczynne kontrowanie: koła ciągną w stronę, w którą naprawdę jedzie auto
  const beta = au > 3 ? Math.atan2(s.v, au) : 0;
  const assist = u > 0 ? clamp(beta, -0.6, 0.6) * (handbrake ? 0.25 : 0.7) : 0;
  const own = s.steer * maxSteer;
  // gdy gracz sam kontruje, pomoc się z nim nie sumuje (inaczej przestrzela w drugą stronę)
  const wheel = own * assist > 0 ? Math.sign(own) * Math.max(Math.abs(own), Math.abs(assist)) : own + assist;
  s.delta = clamp(wheel, -spec.lock, spec.lock);

  // ── pedały ──
  let gas = 0;
  let brake = 0;
  const th = clamp(inp.throttle, -1, 1);
  if (s.reversing) {
    if (th < 0) gas = th;
    else if (th > 0) {
      if (u < -0.4) brake = th;
      else {
        s.hold += h;
        brake = th;
        if (s.hold > 0.12) s.reversing = false;
      }
    }
  } else if (th > 0) gas = th;
  else if (th < 0) {
    if (u > 0.4) brake = -th;
    else {
      // wsteczny dopiero po zatrzymaniu (chwila stania na hamulcu)
      s.hold += h;
      brake = -th;
      if (s.hold > 0.22) s.reversing = true;
    }
  }
  if (th === 0 || (brake === 0 && gas !== 0)) s.hold = 0;
  if (!s.reversing && u < -1.5 && th > 0) {
    gas = 0;
    brake = th;
  }
  s.braking = brake > 0.05 && au > 0.3;

  // ── skrzynia ──
  const tops = GEARS[spec.gears];
  const frac = au / Math.max(1, env.vmax);
  if (s.shift > 0) s.shift -= h;
  if (s.reversing) s.gear = 1;
  else if (s.shift <= 0) {
    if (s.gear < tops.length && frac > tops[s.gear - 1] * 0.94) {
      s.gear++;
      s.shift = SHIFT_TIME;
    } else if (s.gear > 1 && frac < tops[s.gear - 2] * 0.74) {
      s.gear--;
      s.shift = SHIFT_TIME * 0.5;
    }
  }
  const gearTop = s.reversing ? 0.34 : tops[s.gear - 1];
  const wheelRpm = clamp(frac / gearTop, 0, 1.05);
  const rpmTo = env.air && gas !== 0 ? 1 : Math.max(0.12 + 0.2 * Math.abs(gas) * (s.gear === 1 ? 1 : 0), Math.min(1, wheelRpm + 0.4 * s.spin));
  s.rpm += (rpmTo - s.rpm) * Math.min(1, 16 * h);

  // ── siły wzdłużne (na jednostkę masy) ──
  const drag = 0.0022 * u * u * Math.sqrt(1000 / spec.mass);
  const rolling = 0.45 + surf.roll;
  let drive = 0;
  if (gas !== 0 && s.shift <= 0 && !env.air) {
    const vmax = env.vmax * (gas < 0 ? 0.35 : 1);
    const room = clamp(1 - (au / vmax) * (au / vmax), 0, 1);
    // silnik sam pokrywa opory asfaltu, więc na płaskim dochodzi się do vmax z tabeli pojazdów
    const pull = spec.power * env.accel * PULL[spec.gears][s.reversing ? 0 : s.gear - 1];
    drive = gas * (pull * Math.min(1, room * 1.6) + (au < vmax ? 0.45 + drag : 0));
  }
  // przenoszenie masy: hamowanie dociąża przód, gaz tył
  const shiftW = clamp((s.ax * 0.5) / (G * L), -0.12, 0.12);
  const wf = clamp(spec.front - shiftW, 0.25, 0.75);
  const wr = 1 - wf;
  const gripF = mu * G * wf;
  const gripR = mu * G * wr * spec.rear;
  // napęd ogranicza przyczepność osi napędzanej
  const driveAxle = spec.drive === 'front' ? gripF : gripR;
  // buksowanie: moc ponad przyczepność kręci kołami zamiast pchać auto
  const over = Math.abs(drive) / Math.max(0.5, driveAxle) - 1.05;
  const spinTo = over > 0 && !env.air ? clamp(over * 1.6, 0, 1) * clamp(1.25 - au / 12, 0, 1) : 0;
  s.spin += (spinTo - s.spin) * Math.min(1, 10 * h);
  drive = clamp(drive, -driveAxle * 1.5, driveAxle * 1.5) * (1 - 0.22 * s.spin);

  const dir = u > 0.02 ? 1 : u < -0.02 ? -1 : 0;
  const brakeF = brake * (8 + 7 * Math.min(1, mu / 1.5)) * Math.min(1, mu / 1.1);
  const handF = handbrake ? gripR * 0.55 : 0;
  const engineBrake = gas === 0 && brake === 0 && !env.air ? 0.5 + 1.6 * s.rpm : 0;
  let resist = drag + (env.air ? 0 : rolling + brakeF + handF + engineBrake);
  if (au < 0.3 && gas === 0) resist += 4;

  // ── siły boczne opon ──
  const den = Math.max(au, 3);
  const slipF = -(s.v + a * s.r - u * s.delta) / den;
  const slipR = -(s.v - b * s.r) / den;
  if (handbrake && au > 4 && !spec.moto) s.loose = 1;
  else s.loose = Math.max(0, s.loose - h * (inp.throttle > 0 ? 2.6 : 3.4));
  const looseMul = 1 - s.loose * (spec.moto ? 0.15 : handbrake ? 0.6 : 0.42);
  // zużycie przyczepności przez napęd/hamulec (koło tarcia, łagodnie)
  const useR = clamp(Math.abs((spec.drive === 'rear' ? drive : 0) - dir * brakeF * 0.35) / Math.max(1, gripR), 0, 1);
  const useF = clamp(Math.abs((spec.drive === 'front' ? drive : 0) - dir * brakeF * 0.6) / Math.max(1, gripF), 0, 1);
  const maxF = gripF * Math.sqrt(1 - 0.45 * useF * useF);
  const maxR = gripR * Math.sqrt(1 - (spec.moto ? 0.2 : 0.4) * useR * useR) * looseMul;
  // sztywność opon: liniowo przy małych kątach, potem nasycenie
  const fyF = env.air ? 0 : maxF * Math.tanh((8.5 * slipF) / Math.max(0.35, mu * 0.75));
  const fyR = env.air ? 0 : maxR * Math.tanh((10.5 * slipR) / Math.max(0.35, mu * 0.75));

  // ── ruch ──
  // pod górę auto naprawdę ciężko się wspina, z góry samo się rozpędza (biegiem da się je przytrzymać)
  const slope = env.air ? 0 : G * clamp(env.grade, -0.5, 0.5) * 0.8;
  let du = drive - slope + s.v * s.r;
  let nu = u + du * h;
  // opory tylko hamują, nigdy nie cofają
  if (nu > 0) nu = Math.max(0, nu - resist * h);
  else if (nu < 0) nu = Math.min(0, nu + resist * h);
  // przechył w poprzek stoku: opony trzymają łagodne zbocze, a w poślizgu i na stromym znosi w dół
  const side = env.air ? 0 : -G * clamp(env.bank, -0.6, 0.6) * 0.8;
  const hold = mu * G * 0.42 * (1 - 0.8 * s.slip);
  const pullDown = Math.sign(side) * Math.max(Math.abs(side) - hold, Math.abs(side) * 0.12);
  const nv = s.v + (fyF + fyR - u * s.r + pullDown) * h;
  // bezwładność: m·a·b·k, siły liczone na jednostkę masy
  const iz = a * b * spec.inertia;
  let nr = s.r + ((a * fyF - b * fyR) / iz) * h;
  // stabilizacja: prosta jazda nie pływa, a poślizg nie kończy się bączkiem
  if (!env.air) {
    if (target === 0 && !handbrake) nr -= nr * Math.min(1, 2.2 * h);
    const big = Math.abs(beta) - 0.42;
    if (big > 0 && nr * s.v < 0) nr -= nr * Math.min(1, big * 16 * h);
    // kontrola toru: bez ręcznego auto nie obraca się dużo szybciej, niż pozwalają opony
    if (!handbrake) {
      const limit = (mu * G * 1.15) / Math.max(au, 6) + 0.25;
      const over = Math.abs(nr) - limit;
      if (over > 0) nr -= Math.sign(nr) * over * Math.min(1, 9 * h);
    }
    nr = clamp(nr, -2.9, 2.9);
  }
  du = (nu - u) / h;
  s.ax += (du - s.v * s.r - s.ax) * Math.min(1, 8 * h);
  s.ay += ((env.air ? 0 : fyF + fyR) - s.ay) * Math.min(1, 8 * h);
  s.u = clamp(nu, -env.vmax * 0.5, env.vmax * 1.35);
  s.v = env.air ? s.v : nv;
  s.r = env.air ? s.r * (1 - 0.5 * h) : nr;

  // postój: auto nie pełza i nie zsuwa się z łagodnych zboczy
  if (gas === 0 && Math.abs(s.u) < 0.35 && (handbrake || Math.abs(env.grade) < 0.3)) {
    s.u = 0;
    if (Math.abs(s.v) < 0.4) s.v = s.r = 0;
  }
  // przy pełzaniu auto toczy się po łuku kół — nie obraca się w miejscu ani nie sunie bokiem
  if (!env.air && Math.abs(s.u) < 2.5 && s.loose <= 0) {
    const k = Math.min(1, (1 - Math.abs(s.u) / 2.5) * 20 * h);
    const rKin = (s.u * Math.tan(s.delta)) / L;
    s.r += (rKin - s.r) * k;
    s.v += (rKin * b - s.v) * k;
  }

  const sideways = au > 4 ? Math.abs(Math.atan2(s.v - b * s.r, au)) : 0;
  let slip = clamp((sideways - 0.09) / 0.25, 0, 1);
  if (handbrake && au > 3) slip = Math.max(slip, 0.6);
  else if (s.braking && brake > 0.6 && au > 9) slip = Math.max(slip, 0.3);
  if (s.spin > 0.2) slip = Math.max(slip, 0.25 + 0.6 * s.spin);
  s.slip = env.air || (spec.moto && !handbrake) ? 0 : slip;
}
