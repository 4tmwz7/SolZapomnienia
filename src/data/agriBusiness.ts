/**
 * agriBusiness — ekonomia firmy rolniczej, rynek nieruchomości i kantor soli (PRL, 1987).
 * Czyste dane i funkcje bez zależności od DOM ani od stanu gry.
 */

import type { DayPhase } from '../types/game';

/* ------------------------------------------------------------------ stan */

export interface AgriState {
  founded: boolean;
  companyName: string;
  workers: Record<string, number>;
  managers: Record<string, number>;
  machines: Record<string, number>;
  ownedProperties: string[];
  /** wszystko, co firma i czynsze kiedykolwiek naliczyły (zł) */
  totalEarned: number;
  /** zysk czekający w kasie na wypłatę (zł, może być ułamkowy) */
  pendingPayout: number;
  /** liczba sprzedanych kryształów soli */
  saltSold: number;
}

export const AGRI_DEFAULT_COMPANY_NAME = 'Kombinat Rolno-Solny „Solnogród”';

export function createDefaultAgriState(): AgriState {
  return {
    founded: false,
    companyName: AGRI_DEFAULT_COMPANY_NAME,
    workers: {},
    managers: {},
    machines: {},
    ownedProperties: [],
    totalEarned: 0,
    pendingPayout: 0,
    saltSold: 0,
  };
}

/** Uzupełnia braki w stanie wczytanym z zapisu (starszy albo uszkodzony save). */
export function normalizeAgriState(raw: unknown): AgriState {
  const base = createDefaultAgriState();
  if (!raw || typeof raw !== 'object') return base;
  const src = raw as Partial<AgriState>;
  const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);
  const counts = (v: unknown): Record<string, number> => {
    const out: Record<string, number> = {};
    if (v && typeof v === 'object') {
      for (const [id, n] of Object.entries(v)) out[id] = Math.floor(num(n));
    }
    return out;
  };
  return {
    founded: src.founded === true,
    companyName: typeof src.companyName === 'string' && src.companyName ? src.companyName : base.companyName,
    workers: counts(src.workers),
    managers: counts(src.managers),
    machines: counts(src.machines),
    ownedProperties: Array.isArray(src.ownedProperties)
      ? src.ownedProperties.filter((id): id is string => typeof id === 'string')
      : [],
    totalEarned: num(src.totalEarned),
    pendingPayout: num(src.pendingPayout),
    saltSold: Math.floor(num(src.saltSold)),
  };
}

/* ------------------------------------------------------------------ firma */

export const AGRI_FOUND_COST = 15000;
export const AGRI_FIELD_HECTARES = 500;

export interface AgriWorkerDef {
  id: string;
  name: string;
  description: string;
  baseCost: number;
  costGrowth: number;
  incomePerMin: number;
}

export interface AgriManagerDef {
  id: string;
  name: string;
  description: string;
  baseCost: number;
  costGrowth: number;
  /** dodatek do mnożnika przychodu firmy za każdą sztukę (0.2 = +20%) */
  multiplierBonus: number;
}

export interface AgriMachineDef {
  id: string;
  name: string;
  description: string;
  baseCost: number;
  costGrowth: number;
  incomePerMin: number;
  saltBonusText: string;
}

export const AGRI_WORKERS: readonly AgriWorkerDef[] = [
  {
    id: 'worker_traktorzysta',
    name: 'Traktorzysta',
    description: 'Orze solne mady pod Solnogrodem od świtu, z termosem kawy zbożowej w kabinie.',
    baseCost: 2000,
    costGrowth: 1.28,
    incomePerMin: 180,
  },
  {
    id: 'worker_magazynier',
    name: 'Magazynier Soli i Zboża',
    description: 'Pilnuje worków, sól paszową od zboża oddziela i zapisuje wszystko w zeszycie w kratkę.',
    baseCost: 3500,
    costGrowth: 1.28,
    incomePerMin: 300,
  },
  {
    id: 'worker_kierowca',
    name: 'Kierowca Transportowy',
    description: 'Wozi płody rolne do GS-u i na rampę kolejową. Zna każdy objazd i każdy posterunek.',
    baseCost: 5000,
    costGrowth: 1.28,
    incomePerMin: 440,
  },
  {
    id: 'worker_mechanik',
    name: 'Mechanik Maszyn',
    description: 'Sól zjada blachy, więc spawa, smaruje i dorabia części, których nie ma w przydziale.',
    baseCost: 7000,
    costGrowth: 1.28,
    incomePerMin: 620,
  },
  {
    id: 'worker_kombajnista',
    name: 'Kombajnista',
    description: 'W żniwa nie schodzi z pomostu. Twierdzi, że w szumie młocarni słyszy zapomniane imiona.',
    baseCost: 10000,
    costGrowth: 1.28,
    incomePerMin: 920,
  },
];

export const AGRI_MANAGERS: readonly AgriManagerDef[] = [
  {
    id: 'mgr_brygadzista',
    name: 'Brygadzista Polowy',
    description: 'Rozdziela robotę na odprawie o szóstej i nie wierzy w zwolnienia lekarskie.',
    baseCost: 20000,
    costGrowth: 1.75,
    multiplierBonus: 0.2,
  },
  {
    id: 'mgr_agronom',
    name: 'Główny Agronom Solny',
    description: 'Wie, które zboże przyjmie się na zasolonej ziemi i ile kryształów zostawić w bruździe.',
    baseCost: 55000,
    costGrowth: 1.75,
    multiplierBonus: 0.35,
  },
  {
    id: 'mgr_flota',
    name: 'Kierownik Floty i Logistyki',
    description: 'Załatwia talony na paliwo i opony, zanim inni dowiedzą się, że je rzucili.',
    baseCost: 120000,
    costGrowth: 1.75,
    multiplierBonus: 0.55,
  },
  {
    id: 'mgr_dyrektor',
    name: 'Dyrektor Naczelny Kombinatu',
    description: 'Ma wejścia w województwie, czarną wołgę na telefon i plan wykonany w 130%.',
    baseCost: 350000,
    costGrowth: 1.75,
    multiplierBonus: 1.0,
  },
];

export const AGRI_MACHINES: readonly AgriMachineDef[] = [
  {
    id: 'mach_c330',
    name: 'Ursus C-330',
    description: 'Poczciwa „trzydziestka”. Odpali nawet po przymrozku, jeśli ładnie poprosić.',
    baseCost: 4000,
    costGrowth: 1.22,
    incomePerMin: 400,
    saltBonusText: 'Płytka orka wydobywa na wierzch żyzną, solną madę.',
  },
  {
    id: 'mach_c360',
    name: 'Ursus C-360 3P',
    description: 'Trzycylindrowy koń roboczy z kabiną i radiem nastawionym na Lato z Radiem.',
    baseCost: 9000,
    costGrowth: 1.22,
    incomePerMin: 900,
    saltBonusText: 'Ciągnie rozsiewacz soli paszowej i dwie przyczepy naraz.',
  },
  {
    id: 'mach_star200',
    name: 'Ciężarówka Star 200 Zbożowy',
    description: 'Wywrotka z nadstawkami. Zbiór jedzie prosto do skupu, zanim zmoknie.',
    baseCost: 22000,
    costGrowth: 1.24,
    incomePerMin: 2300,
    saltBonusText: 'Uszczelniona skrzynia: ani ziarnko soli nie ginie po drodze.',
  },
  {
    id: 'mach_bizon',
    name: 'Kombajn Bizon Z056',
    description: 'Duma płockiej fabryki. Kosi pas po pasie aż po sam horyzont mad.',
    baseCost: 38000,
    costGrowth: 1.24,
    incomePerMin: 4200,
    saltBonusText: 'Sita odsiewają z ziarna drobne kryształy soli.',
  },
  {
    id: 'mach_silos',
    name: 'Silos Solno-Zbożowy',
    description: 'Blaszana wieża z komorą na zboże i osobnym zasiekiem na sól i kryształy.',
    baseCost: 60000,
    costGrowth: 1.26,
    incomePerMin: 6500,
    saltBonusText: 'Magazyn soli paszowej i kryształów: sprzedaż, gdy kurs sprzyja.',
  },
  {
    id: 'mach_nawadniarka',
    name: 'Nawadniarka Solankowa',
    description: 'Deszczownia zasilana solanką z dawnych wyrobisk. Zboże rośnie tu nocą.',
    baseCost: 90000,
    costGrowth: 1.26,
    incomePerMin: 10000,
    saltBonusText: 'Solanka z głębin podwaja połysk kłosów i plon z hektara.',
  },
];

/** Cena kolejnej sztuki przy `ownedCount` już posiadanych. */
export function getAgriUnitCost(baseCost: number, growth: number, ownedCount: number): number {
  return Math.round(baseCost * Math.pow(growth, Math.max(0, ownedCount)));
}

export interface AgriIncome {
  /** pracownicy + maszyny, przed mnożnikiem (zł/min) */
  basePerMin: number;
  /** 1 + suma premii kadry */
  managerMult: number;
  /** czynsze z nieruchomości, bez mnożnika (zł/min) */
  rentPerMin: number;
  /** basePerMin * managerMult + rentPerMin */
  totalPerMin: number;
}

export function computeAgriIncomePerMin(state: AgriState): AgriIncome {
  let basePerMin = 0;
  let managerMult = 1;
  if (state.founded) {
    for (const w of AGRI_WORKERS) basePerMin += w.incomePerMin * (state.workers[w.id] ?? 0);
    for (const m of AGRI_MACHINES) basePerMin += m.incomePerMin * (state.machines[m.id] ?? 0);
    for (const m of AGRI_MANAGERS) managerMult += m.multiplierBonus * (state.managers[m.id] ?? 0);
  }
  let rentPerMin = 0;
  for (const p of REAL_ESTATE_LIST) {
    if (state.ownedProperties.includes(p.id)) rentPerMin += p.passiveIncomePerMin;
  }
  return { basePerMin, managerMult, rentPerMin, totalPerMin: basePerMin * managerMult + rentPerMin };
}

/**
 * Nalicza pasywny dochód za `seconds` sekund gry. Zwraca nowy stan
 * (albo ten sam obiekt, gdy nie ma czego naliczyć).
 */
export function accrueAgriIncome(state: AgriState, seconds: number): AgriState {
  const gain = (computeAgriIncomePerMin(state).totalPerMin * seconds) / 60;
  if (!(gain > 0)) return state;
  return {
    ...state,
    pendingPayout: state.pendingPayout + gain,
    totalEarned: state.totalEarned + gain,
  };
}

/* ------------------------------------------------------------------ nieruchomości */

export interface RealEstateDef {
  id: string;
  name: string;
  district: string;
  description: string;
  x: number;
  z: number;
  price: number;
  passiveIncomePerMin: number;
}

export const REAL_ESTATE_LIST: readonly RealEstateDef[] = [
  {
    id: 'prop_kawalerka_sloneczne',
    name: 'Kawalerka na Osiedlu Słonecznym',
    district: 'Solnogród · Osiedle Słoneczne',
    description: 'M-2 w wielkiej płycie: meblościanka, Rubin w kącie i okno na plac zabaw.',
    x: 6900,
    z: -2100,
    price: 45000,
    passiveIncomePerMin: 150,
  },
  {
    id: 'prop_chata_szyb7',
    name: 'Dom Górniczy w Osadzie Szyb-7',
    district: 'Osada Szyb-7',
    description: 'Ceglany familok z piecem kaflowym. Ściany pocą się solą przed każdą odwilżą.',
    x: 68,
    z: -2465,
    price: 75000,
    passiveIncomePerMin: 280,
  },
  {
    id: 'prop_domek_bory',
    name: 'Drewniana Leśniczówka w Borach Solnych',
    district: 'Bory Solne',
    description: 'Bale, ganek i cisza. Sarny przychodzą lizać sól spod studni.',
    x: 3200,
    z: -6400,
    price: 120000,
    passiveIncomePerMin: 500,
  },
  {
    id: 'prop_kamienica_stare',
    name: 'Apartament w Kamienicy na Starym Mieście',
    district: 'Solnogród · Stare Miasto',
    description: 'Wysokie sufity, sztukateria i telefon z prawdziwą linią, bez czekania dwunastu lat.',
    x: 6420,
    z: -2650,
    price: 240000,
    passiveIncomePerMin: 1100,
  },
  {
    id: 'prop_willa_zapora',
    name: 'Willa z Tarasem nad Zaporą 47',
    district: 'Zapora 47',
    description: 'Dawna willa dyrektorska. Z tarasu widać całe lustro wody i to, co spod niego wystaje.',
    x: 240,
    z: -560,
    price: 420000,
    passiveIncomePerMin: 2200,
  },
  {
    id: 'prop_penthouse_solnogrod',
    name: 'Dwupoziomowy Penthouse w Centrum',
    district: 'Solnogród · Centrum',
    description: 'Dwa piętra nad neonami, boazeria z przydziału specjalnego i magnetowid z Pewexu.',
    x: 6510,
    z: -2420,
    price: 850000,
    passiveIncomePerMin: 5000,
  },
];

/* ------------------------------------------------------------------ kantor soli */

export const SALT_EXCHANGE_PRICE_BASE = 850;
export const SALT_PRICE_MIN = 650;
export const SALT_PRICE_MAX = 1250;

const PHASE_PRICES: Record<DayPhase, number> = { dawn: 950, day: 720, dusk: 920, night: 1190 };

/** Punkty kursu w ciągu doby: [godzina, zł]. */
const HOUR_PRICES: ReadonlyArray<readonly [number, number]> = [
  [0, 1120],
  [2.5, 1250],
  [6.5, 930],
  [10, 720],
  [13, 650],
  [17.5, 920],
  [21, 1080],
  [24, 1120],
];

/** Kurs kryształu soli (zł) dla pory dnia albo godziny zegarowej. */
export function getSaltMarketPrice(dayPhaseOrHour: DayPhase | number): number {
  if (typeof dayPhaseOrHour !== 'number') {
    return PHASE_PRICES[dayPhaseOrHour] ?? SALT_EXCHANGE_PRICE_BASE;
  }
  if (!Number.isFinite(dayPhaseOrHour)) return SALT_EXCHANGE_PRICE_BASE;
  const hour = ((dayPhaseOrHour % 24) + 24) % 24;
  for (let i = 1; i < HOUR_PRICES.length; i++) {
    const [h1, p1] = HOUR_PRICES[i]!;
    if (hour <= h1) {
      const [h0, p0] = HOUR_PRICES[i - 1]!;
      const price = p0 + ((p1 - p0) * (hour - h0)) / (h1 - h0);
      return Math.min(SALT_PRICE_MAX, Math.max(SALT_PRICE_MIN, Math.round(price / 5) * 5));
    }
  }
  return SALT_EXCHANGE_PRICE_BASE;
}
