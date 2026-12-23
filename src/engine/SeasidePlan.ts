/**
 * SeasidePlan.ts — plan miasteczka „Słone Piaski” (bez THREE): ulice, działki i miejsca publiczne.
 * Korzystają z niego zabudowa, kolizje, trawa, nawierzchnia pod kołami, nawigacja i mapy.
 *
 * Oś miasta to deptak wzdłuż plaży (x ≈ -10612). Na wschód od niego biegną trzy ulice równoległe
 * do brzegu i przecznice; w środku zostaje stary kurort (molo, dom wczasowy, domki, parking).
 */

export interface TownStreet {
  id: string;
  name: string;
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  /** szerokość jezdni [m]; chodniki leżą po obu stronach */
  width: number;
}

export type LotKind = 'hotel' | 'pensjonat' | 'pawilon' | 'domek' | 'kamienica';

export interface TownLot {
  kind: LotKind;
  x: number;
  z: number;
  /** dokąd zwrócony jest front: -1 = ku morzu (zachód), 1 = na wschód */
  face: -1 | 1;
  /** szerokość frontu (wzdłuż Z) i głębokość (wzdłuż X) [m] */
  w: number;
  d: number;
  floors: number;
  seed: number;
  sign?: string;
}

/** Deptak: od wydm na północy do południowego krańca plaży. */
export const PROMENADE = { x: -10612, half: 7, z0: 1580, z1: 3220 } as const;
export const SIDEWALK = 2.4;

const NS: ReadonlyArray<readonly [string, string, number]> = [
  ['mieszka', 'ulica Rybacka', -10486],
  ['zdrojowa', 'ulica Zdrojowa', -10364],
  ['lesna', 'ulica Sosnowa', -10236],
];
const EW: ReadonlyArray<readonly [string, number]> = [
  ['ulica Portowa', 1600], ['ulica Bursztynowa', 1760], ['ulica Żeglarska', 1920], ['ulica Kościelna', 2080], ['ulica Kapitańska', 2240],
  ['ulica Słoneczna', 2600], ['ulica Latarników', 2760], ['ulica Wydmowa', 2920], ['ulica Piaskowa', 3080], ['ulica Mewia', 3200],
];

export const TOWN_STREETS: readonly TownStreet[] = [
  ...NS.map(([id, name, x]) => ({ id, name, x0: x, z0: 1600, x1: x, z1: 3200, width: 8 })),
  ...EW.map(([name, z], i) => ({ id: `przecznica_${i}`, name, x0: -10596, z0: z, x1: -10236, z1: z, width: 7 })),
  { id: 'glowna', name: 'ulica Główna', x0: -10486, z0: 2430, x1: -10392, z1: 2430, width: 8 },
];

/** Miejsca publiczne: prostokąty wolne od działek. */
export const FUNFAIR = { x0: -10594, x1: -10494, z0: 2608, z1: 2752 } as const;
export const SPA = { x0: -10594, x1: -10494, z0: 2088, z1: 2232 } as const;
export const BANDSHELL = { x0: -10594, x1: -10494, z0: 1928, z1: 2072 } as const;
export const MARKET = { x0: -10478, x1: -10372, z0: 2088, z1: 2232 } as const;
export const PORT = { x0: -10694, x1: -10626, z0: 1590, z1: 1700 } as const;
const PLACES = [FUNFAIR, SPA, BANDSHELL, MARKET];

const hash = (n: number): number => {
  const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
};

const HOTELS = ['HOTEL „NEPTUN”', 'DW „BURSZTYN”', 'DW „ALBATROS”', 'HOTEL „FALA”', 'DW „GÓRNIK”', 'DW „HUTNIK”', 'DW „PERŁA”', 'HOTEL „MORSKI”', 'DW „KOLEJARZ”', 'DW „SYRENKA”'];
const SHOPS = ['PAMIĄTKI', 'BAR MLECZNY', 'SPOŻYWCZY', 'KAWIARNIA', 'RYBY', 'POCZTA', 'KSIĄŻKI', 'FOTO', 'DANCING', 'APTEKA', 'CUKIERNIA', 'PEWEX', 'FRYZJER', 'KWIATY'];
const VILLAS = ['WILLA „ZOFIA”', 'POKOJE', 'WILLA „MARZENIE”', 'NOCLEGI', 'WILLA „JANTAR”', 'POKOJE Z WIDOKIEM', 'WILLA „HALINA”', 'WOLNE POKOJE'];

/** Działki wyliczane raz, przy pierwszym użyciu. */
let lots: TownLot[] | null = null;
export function townLots(): readonly TownLot[] {
  if (lots) return lots;
  const out: TownLot[] = [];
  let hotels = 0, shops = 0, villas = 0;
  const cross = [1600, 1760, 1920, 2080, 2240, 2430, 2600, 2760, 2920, 3080, 3200];
  /** pierzeja: budynki w jednej linii wzdłuż ulicy `x`, odsunięte na wschód albo zachód */
  const row = (x: number, side: -1 | 1, face: -1 | 1, z0: number, z1: number, mix: (n: number) => LotKind, setback: number): void => {
    const top = z1 - 7.5;
    let z = z0 + 7.5;
    for (let n = 0; z < top - 9 && n < 20; n++) {
      const seed = Math.round(x * 3 + z * 7 + n * 13);
      const r = hash(seed);
      const kind = mix(n);
      let w = kind === 'hotel' ? 40 + Math.round(r * 3) * 4 : kind === 'pawilon' ? 18 + Math.round(r * 3) * 4 : kind === 'pensjonat' ? 14 + Math.round(r * 4) : kind === 'kamienica' ? 16 + Math.round(r * 6) : 9 + Math.round(r * 2);
      if (z + w > top) w = Math.floor(top - z);
      if (w < 9) break;
      const small = w < 26 && kind === 'hotel';
      const k = small ? 'pawilon' : kind;
      const d = k === 'hotel' ? 14 : k === 'pawilon' ? 10 : k === 'pensjonat' ? 12 : k === 'kamienica' ? 12 : 9;
      const floors = k === 'hotel' ? 5 + Math.floor(hash(seed + 5) * 6) : k === 'pawilon' ? 1 : k === 'pensjonat' ? 2 + Math.floor(hash(seed + 5) * 2) : k === 'kamienica' ? 3 + Math.floor(hash(seed + 5) * 2) : 1;
      const cx = x + side * (setback + d / 2);
      const cz = z + w / 2;
      const pad = 3;
      if (!PLACES.some((p) => cx + d / 2 > p.x0 - pad && cx - d / 2 < p.x1 + pad && cz + w / 2 > p.z0 - pad && cz - w / 2 < p.z1 + pad)) {
        const sign = k === 'hotel' ? HOTELS[hotels++ % HOTELS.length] : k === 'pawilon' ? SHOPS[shops++ % SHOPS.length] : k === 'pensjonat' && hash(seed + 9) > 0.35 ? VILLAS[villas++ % VILLAS.length] : undefined;
        out.push({ kind: k, x: cx, z: cz, face, w, d, floors, seed, sign });
      }
      z += w + (k === 'kamienica' ? 0.6 : k === 'pawilon' ? 4 : k === 'hotel' ? 16 : 8) + hash(seed + 3) * (k === 'kamienica' ? 0 : 5);
    }
  };
  for (let i = 1; i < cross.length; i++) {
    const a = cross[i - 1], b = cross[i];
    const core = a >= 2240 && b <= 2600;
    // pierwsza linia: hotele i pawilony od deptaku, pensjonaty od ulicy Rybackiej
    if (!core) {
      row(-10602, 1, -1, a, b, (n) => ((n + i) % 2 ? 'hotel' : 'pawilon'), 12);
      row(-10486, -1, 1, a, b, (n) => ((n + i) % 3 === 0 ? 'kamienica' : 'pensjonat'), 9);
    }
    // środek miasta: kamienice ze sklepami i pensjonaty
    const mid = (n: number): LotKind => ((n + i) % 4 === 3 ? 'pawilon' : a >= 1920 && b <= 2760 ? 'kamienica' : 'pensjonat');
    // przy starym kurorcie zostaje miejsce na parking i domki kempingowe
    if (a === 2240) row(-10486, -1, 1, a, 2424, mid, 9);
    row(-10486, 1, -1, a === 2430 ? 2464 : a, a === 2240 ? 2394 : b, mid, 9);
    row(-10364, -1, 1, a === 2430 ? 2466 : a, b, (n) => mid(n + 1), 9);
    row(-10364, 1, -1, a, b, (n) => ((n + i) % 3 === 1 ? 'domek' : 'pensjonat'), 11);
    row(-10236, -1, 1, a, b, () => 'domek', 11);
    row(-10236, 1, -1, a, b, (n) => (n % 4 === 2 ? 'pensjonat' : 'domek'), 12);
  }
  return (lots = out);
}

/** Odległość od krawędzi najbliższej jezdni miasteczka [m]; ujemna = na jezdni. */
export function townStreetEdge(x: number, z: number): number {
  if (x < -10610 || x > -10220 || z < 1580 || z > 3220) return 1e3;
  let best = 1e3;
  for (const s of TOWN_STREETS) {
    const dx = Math.max(s.x0 - x, 0, x - s.x1), dz = Math.max(s.z0 - z, 0, z - s.z1);
    const e = Math.hypot(dx, dz) - s.width / 2;
    if (e < best) best = e;
  }
  return best;
}

/** Czy tu nie może rosnąć trawa: ulica z chodnikiem, deptak, budynek albo plac. */
export function townPaved(x: number, z: number): boolean {
  if (x > -10160 || x < -10700 || z < 1560 || z > 3240) return false;
  if (x < -10594 || townStreetEdge(x, z) < SIDEWALK + 0.3) return true;
  if (x < -10380 && z > 2246 && z < 2594) return true;
  for (const p of PLACES) if (x > p.x0 && x < p.x1 && z > p.z0 && z < p.z1) return true;
  for (const l of townLots()) if (Math.abs(x - l.x) < l.d / 2 + 3.4 && Math.abs(z - l.z) < l.w / 2 + 0.8) return true;
  return false;
}
