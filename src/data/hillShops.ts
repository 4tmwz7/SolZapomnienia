/**
 * Sklepy GS na wzgórzach: miejsca i układ podwórka. Plik niczego nie importuje,
 * bo sięgają do niego dane liczone przy ładowaniu modułów (punkty usług, zlecenia).
 */

export type HillPlay = 'kapsle' | 'skup' | 'salon' | 'kino';

export interface HillShop {
  id: string;
  name: string;
  /** Napis nad drzwiami. */
  sign: string;
  /** Próg sklepu. */
  x: number;
  z: number;
  /** Obrót: lokalne +z patrzy na drogę. */
  ry: number;
  /** Odległość progu od osi drogi. */
  road: number;
  /** Droga kończy się na podwórku, zamiast biec obok. */
  end?: boolean;
  /** Gdzie wzdłuż podwórka są wjazdy z drogi. */
  lanes: readonly number[];
  play: HillPlay;
  /** Co stoi obok do picia. */
  drink?: 'saturator' | 'kwas';
  wall: number;
  trim: number;
}

export const HILL_SHOPS: readonly HillShop[] = [
  { id: 'shop_gs_nadmorska', name: 'Sklep GS „Pod Wydmą” · Szosa Nadmorska', sign: 'GS „POD WYDMĄ”', x: -3600, z: 2414, ry: 0, road: 26, lanes: [-9, 1], play: 'kapsle', drink: 'saturator', wall: 0xd9cfae, trim: 0x2f6b8c },
  { id: 'shop_gs_brzozowka', name: 'Sklep GS „Samopomoc Chłopska” · Brzozówka', sign: 'GS „SAMOPOMOC CHŁOPSKA”', x: -4474, z: 5702, ry: Math.atan2(-0.9965, -0.083), road: 26, end: true, lanes: [0], play: 'skup', drink: 'kwas', wall: 0xe0d7c4, trim: 0x3f7a4a },
  { id: 'shop_gs_zdrojowa', name: 'Sklep GS „Zdrojanka” · Szosa Zdrojowa', sign: 'GS „ZDROJANKA”', x: -4612, z: -4373, ry: Math.atan2(0.47, 0.88), road: 26, lanes: [-8, 8], play: 'salon', wall: 0xd6c7a4, trim: 0xa8402f },
  { id: 'shop_gs_masztowa', name: 'Sklep GS „Pod Masztem” · Szosa Masztowa', sign: 'GS „POD MASZTEM”', x: 7151, z: -11599, ry: Math.atan2(-0.967, 0.254), road: 26, lanes: [-8, 8], play: 'kino', drink: 'saturator', wall: 0xcfd2c6, trim: 0xb8791f },
];

/** Punkt podwórka w układzie sklepu (+z ku drodze) przeliczony na świat. */
export function hillAt(s: HillShop, lx: number, lz: number): { x: number; z: number } {
  const c = Math.cos(s.ry), n = Math.sin(s.ry);
  return { x: s.x + lx * c + lz * n, z: s.z - lx * n + lz * c };
}

/** Układ lokalny podwórka, wspólny dla brył i dla podpowiedzi [E]. */
export const HILL_LAYOUT = {
  board: [10.4, 1.4],
  sweets: [-4.7, 0.2],
  drink: [-10.8, 2.4],
  play: [-17, 3.2],
  bottles: [[8.6, -3.6], [-9.2, -8.4]],
  /** Tu się zatrzymuje autem przy kursach. */
  yard: [0, 9],
} as const;
