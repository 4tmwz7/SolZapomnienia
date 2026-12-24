/**
 * Zarobki w Solnogrodzie: stan zapisu (`SaveData.jobs`) i dane dodatkowe do
 * treści z capitalStory (klasyki, chatki, zdjęcia, przewozy).
 */
import {
  BARN_FIND_CARS,
  CAPITAL_CARGO_RUNS,
  CAPITAL_PHOTO_CONTRACTS,
  CAPITAL_SALT_EXCHANGE,
  FOREST_CABINS,
  getAntiqueBuybackZloty,
  type BarnFindCarId,
  type ForestCabin,
} from './capitalStory';
import { HILL_SHOPS, hillAt } from './hillShops';
import { CAPITAL_FOREST_CABINS, CAPITAL_SERVICE_SPOTS } from '../engine/CapitalWorldBuilder';

export type JobCarStatus = 'restoring' | 'ready' | 'kept' | 'sold';

export interface JobCar {
  status: JobCarStatus;
  /** indeksy kupionych części */
  parts: number[];
  /** premia za pokaz na Placu Wyborczym już wypłacona */
  premium: boolean;
}

export type PhotoJobState = 'active' | 'shot' | 'done';

export interface CargoJobState {
  id: string;
  phase: 'pickup' | 'deliver';
  elapsed: number;
  bumps: number;
}

export interface JobsState {
  cars: Partial<Record<BarnFindCarId, JobCar>>;
  /** chatki, z których zabrano znalezisko */
  cabins: string[];
  /** chatki, których antyk poszedł już do kantoru */
  soldAntiques: string[];
  photos: Record<string, { state: PhotoJobState; bonus: boolean }>;
  cargoDone: string[];
  cargo: CargoJobState | null;
  saltEarned: number;
  saltSpent: number;
}

export function createDefaultJobs(): JobsState {
  return { cars: {}, cabins: [], soldAntiques: [], photos: {}, cargoDone: [], cargo: null, saltEarned: 0, saltSpent: 0 };
}

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);
const ids = (v: unknown, known: readonly { id: string }[]): string[] =>
  Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string' && known.some((k) => k.id === x)))] : [];

export const carSpot = (id: BarnFindCarId) => CAPITAL_SERVICE_SPOTS.find((s) => s.carId === id);

/** Naprawia dowolny zapis; `flags` pozwalają przejąć wraki odkryte w starszej wersji. */
export function normalizeJobs(raw: unknown, flags?: Record<string, boolean>): JobsState {
  const r = obj(raw);
  const out = createDefaultJobs();
  const rawCars = obj(r.cars);
  for (const car of BARN_FIND_CARS) {
    const c = obj(rawCars[car.id]);
    const status = c.status;
    if (status === 'restoring' || status === 'ready' || status === 'kept' || status === 'sold') {
      const parts = Array.isArray(c.parts) ? [...new Set(c.parts.filter((i): i is number => Number.isInteger(i) && i >= 0 && i < car.parts.length))] : [];
      out.cars[car.id] = { status, parts, premium: c.premium === true };
    } else if (flags?.[`garage_found_${carSpot(car.id)?.id}`]) {
      out.cars[car.id] = { status: 'restoring', parts: [], premium: false };
    }
  }
  out.cabins = ids(r.cabins, FOREST_CABINS);
  out.soldAntiques = ids(r.soldAntiques, FOREST_CABINS).filter((id) => out.cabins.includes(id));
  const rawPhotos = obj(r.photos);
  for (const c of CAPITAL_PHOTO_CONTRACTS) {
    const p = obj(rawPhotos[c.id]);
    if (p.state === 'active' || p.state === 'shot' || p.state === 'done') out.photos[c.id] = { state: p.state, bonus: p.bonus === true };
  }
  out.cargoDone = ids(r.cargoDone, CAPITAL_CARGO_RUNS);
  const cg = obj(r.cargo);
  if (CAPITAL_CARGO_RUNS.some((c) => c.id === cg.id)) {
    out.cargo = { id: cg.id as string, phase: cg.phase === 'deliver' ? 'deliver' : 'pickup', elapsed: num(cg.elapsed), bumps: Math.floor(num(cg.bumps)) };
  }
  out.saltEarned = Math.floor(num(r.saltEarned));
  out.saltSpent = Math.floor(num(r.saltSpent));
  return out;
}

export function cloneJobs(j: JobsState): JobsState {
  const cars: JobsState['cars'] = {};
  for (const [k, v] of Object.entries(j.cars)) cars[k as BarnFindCarId] = { ...v, parts: [...v.parts] };
  const photos: JobsState['photos'] = {};
  for (const [k, v] of Object.entries(j.photos)) photos[k] = { ...v };
  return {
    cars,
    cabins: [...j.cabins],
    soldAntiques: [...j.soldAntiques],
    photos,
    cargoDone: [...j.cargoDone],
    cargo: j.cargo ? { ...j.cargo } : null,
    saltEarned: j.saltEarned,
    saltSpent: j.saltSpent,
  };
}

/** Tryb Eksploracji: wszystkie klasyki odrestaurowane i w garażu. */
export function explorationJobs(): JobsState {
  const out = createDefaultJobs();
  for (const car of BARN_FIND_CARS) out.cars[car.id] = { status: 'kept', parts: car.parts.map((_, i) => i), premium: false };
  return out;
}

/** Próg chatki — z danych budowniczego świata, więc przesunięta chatka zabiera znalezisko ze sobą. */
export function cabinPos(cabin: ForestCabin): { x: number; z: number } {
  return CAPITAL_FOREST_CABINS.find((c) => c.id === cabin.id) ?? cabin;
}

export function ownedAntiques(j: JobsState): Array<{ id: string; name: string; cabin: string; price: number }> {
  return FOREST_CABINS.filter((c) => j.cabins.includes(c.id) && !j.soldAntiques.includes(c.id)).map((c) => ({
    id: c.id,
    name: c.find.name,
    cabin: c.name,
    price: getAntiqueBuybackZloty(c.find),
  }));
}

/** Co ma być w kadrze (punkt, w który celuje aparat). `CAPITAL_PHOTO_CONTRACTS.x/z` to miejsce, gdzie się stoi. */
export const PHOTO_SUBJECTS: Record<string, { x: number; z: number; where: string }> = {
  photo_cap_dwoch: { x: 6474, z: -2546, where: 'słup przed Ratuszem, zachodnia strona placu' },
  photo_cap_fontanna: { x: 7125, z: -1625, where: 'fontanna w Parku Miejskim' },
  photo_cap_solarki: { x: 5600, z: -4380, where: 'zbiorniki Huty Solnej, patrzeć z południa' },
  photo_cap_krysztal: { x: 6500, z: -2470, where: 'pomnik z kryształem na Placu Wyborczym' },
  photo_cap_jablon: { x: 1724, z: -7072, where: 'jabłoń przy północno-zachodnim narożniku obwodnicy' },
  photo_hill_maszt: { x: 6978, z: -12172, where: 'maszt na północ od podwórka „Pod Masztem”' },
  photo_hill_ogorek: { ...hillAt(HILL_SHOPS[2], 17.5, 9.5), where: 'autobus przy przystanku PKS, prawa strona podwórka' },
  photo_hill_kreta: { x: -1250, z: -2550, where: 'góra na horyzoncie, za barierką tarasu' },
  photo_cap_wiec: { x: 6500, z: -2580, where: 'Ratusz, stojąc przy placu' },
};

/** Plac, na którym odbywa się pokaz odrestaurowanego auta. */
export const SHOW_SPOT = { x: 6500, z: -2500, radius: 34 } as const;

export interface JobMapPoint {
  id: string;
  kind: 'wrak' | 'chatka' | 'zdjecie' | 'zaladunek' | 'rozladunek' | 'warsztat' | 'redakcja' | 'terminal' | 'kantor';
  label: string;
  x: number;
  z: number;
}

/** Punkty dla mapy prowincji (statyczne; stan „zrobione” jest w `SaveData.jobs`). */
export const jobMapPoints = (): JobMapPoint[] => [
  ...BARN_FIND_CARS.map((c) => ({ id: c.id, kind: 'wrak' as const, label: c.garageLabel, x: carSpot(c.id)?.x ?? c.garageX, z: carSpot(c.id)?.z ?? c.garageZ })),
  ...FOREST_CABINS.map((c) => ({ id: c.id, kind: 'chatka' as const, label: c.name, ...cabinPos(c) })),
  ...CAPITAL_PHOTO_CONTRACTS.map((c) => ({ id: c.id, kind: 'zdjecie' as const, label: c.title, x: c.x, z: c.z })),
  ...CAPITAL_CARGO_RUNS.flatMap((c) => [
    { id: `${c.id}:od`, kind: 'zaladunek' as const, label: c.fromName, x: c.fromX, z: c.fromZ },
    { id: `${c.id}:do`, kind: 'rozladunek' as const, label: c.toName, x: c.toX, z: c.toZ },
  ]),
  { id: 'workshop_bogdan', kind: 'warsztat', label: 'Warsztat „Mistrz Bogdan”', x: 4200, z: -1800 },
  { id: 'press_kurier', kind: 'redakcja', label: 'Redakcja „Kuriera”', x: 6720, z: -2380 },
  { id: 'cargo_terminal', kind: 'terminal', label: 'Terminal Solanki', x: 1880, z: -2380 },
  { id: 'salt_exchange_salina', kind: 'kantor', label: CAPITAL_SALT_EXCHANGE.name, x: CAPITAL_SALT_EXCHANGE.x, z: CAPITAL_SALT_EXCHANGE.z },
];
