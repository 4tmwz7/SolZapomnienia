/** Lotnisko „Solnogród-Północ” — wymiary, dane dla map i kształt terenu. */

export const AIRPORT_Y = 24;
export const AIRPORT_NAME = 'Lotnisko Solnogród-Północ';
export const PLANE_PRICE = 85000;

/** Wypłaszczony prostokąt lotniska. */
export const AIRPORT_FLAT = { x0: 3200, x1: 5600, z0: -9720, z1: -9260 } as const;
export const ROAD_X = 4500;
const ROAD_NORTH = -9260;
const ROAD_SOUTH = -7313;
const FADE = 340;

export const AIRPORT_MAP = {
  runway: { x0: 3300, z0: -9600, x1: 5500, z1: -9600, width: 45 },
  apron: { x0: 3840, z0: -9515, x1: 4560, z1: -9420 },
  road: [[4440, -9325], [ROAD_X, -9325], [ROAD_X, ROAD_SOUTH]] as Array<[number, number]>,
  label: { x: 4350, z: -9480 },
};

/** Stoisko awionetki i kasa aeroklubu. */
export const PLANE_HOME = { x: 3880, z: -9462, yaw: Math.PI } as const;
export const AERO_DESK = { x: 3893, z: -9429 } as const;

/** Bieżący stan awionetki gracza (minimapa, zapis). */
export const PLANE_STATE = {
  owned: false,
  flying: false,
  x: PLANE_HOME.x as number,
  z: PLANE_HOME.z as number,
  yaw: PLANE_HOME.yaw as number,
  /** gdzie stoi pilot w zapisie, gdy gra zapisuje się w locie */
  saveX: 3884,
  saveZ: -9440,
};

const smooth = (v: number): number => {
  const t = v < 0 ? 0 : v > 1 ? 1 : v;
  return t * t * (3 - 2 * t);
};

const STEP = 20;
let profile: Float32Array | null = null;

function roadProfile(sample: (x: number, z: number) => number): Float32Array {
  const n = Math.ceil((ROAD_SOUTH - ROAD_NORTH) / STEP) + 1;
  const p = new Float32Array(n);
  for (let i = 0; i < n; i++) p[i] = sample(ROAD_X, Math.min(ROAD_SOUTH, ROAD_NORTH + i * STEP));
  p[0] = AIRPORT_Y;
  for (let pass = 0; pass < 40; pass++) for (let i = 1; i < n - 1; i++) p[i] = (p[i - 1] + p[i] + p[i + 1]) / 3;
  return p;
}

/** Nakłada płytę lotniska i nasyp drogi dojazdowej na wysokość `h`. */
export function airportHeight(x: number, z: number, h: number, sample: (x: number, z: number) => number): number {
  if (x < AIRPORT_FLAT.x0 - FADE || x > AIRPORT_FLAT.x1 + FADE || z < AIRPORT_FLAT.z0 - FADE || z > ROAD_SOUTH) return h;
  const side = Math.abs(x - ROAD_X);
  if (side < 70 && z > ROAD_NORTH) {
    profile ??= roadProfile(sample);
    const f = (z - ROAD_NORTH) / STEP;
    const i = Math.min(profile.length - 2, Math.floor(f));
    const y = profile[i] + (profile[i + 1] - profile[i]) * Math.min(1, f - i);
    h = y + (h - y) * smooth((side - 24) / 46);
  }
  const d = Math.hypot(Math.max(AIRPORT_FLAT.x0 - x, 0, x - AIRPORT_FLAT.x1), Math.max(AIRPORT_FLAT.z0 - z, 0, z - AIRPORT_FLAT.z1));
  return d < FADE ? AIRPORT_Y + (h - AIRPORT_Y) * smooth(d / FADE) : h;
}

export function inAirport(x: number, z: number, pad = 0): boolean {
  return x > AIRPORT_FLAT.x0 - pad && x < AIRPORT_FLAT.x1 + pad && z > AIRPORT_FLAT.z0 - pad && z < AIRPORT_FLAT.z1 + pad;
}

/** Czy tu nie wolno sadzić drzew ani stawiać budynków świata. */
export function airportReserved(x: number, z: number, r: number): boolean {
  return inAirport(x, z, 40 + r) || (Math.abs(x - ROAD_X) < 14 + r && z > ROAD_NORTH - r && z < ROAD_SOUTH + r);
}
