import type {
  ArtifactDef,
  EchoDef,
  MinigameStationDef,
  NpcDef,
  PoiDef,
  SideQuestDef,
  TestimonyDef,
} from '../types/game';
import type { ContemplationSpotDef } from './monologues';

/**
 * Kopalnia Soli S-47 — „Sprawa Szybu Siódmego”.
 *
 * Plan podziemi (16 komór, osiowe chodniki, graf torów) oraz cała druga historia:
 * śledztwo w sprawie śmierci mierniczego Wiktora Krawczyka, listopad 1987.
 *
 * Układ współrzędnych wnętrza: x rośnie na wschód, z maleje w głąb kopalni.
 */

// ─────────────────────────────────────────────────────────────────────────────
//  Typy planu kopalni
// ─────────────────────────────────────────────────────────────────────────────

export interface MineChamber {
  id: string;
  x: number;
  z: number;
  w: number;
  d: number;
  height: number;
  label: string;
  sector: string;
  kind:
    | 'depot'
    | 'dispatch'
    | 'dynamite'
    | 'pumps'
    | 'shaft'
    | 'infirmary'
    | 'canteen'
    | 'hub'
    | 'brine'
    | 'workshop'
    | 'seal_1962'
    | 'old_workings'
    | 'pipeline'
    | 'lab'
    | 'cavern'
    | 'vault';
}

export interface MineTunnel {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  width: number;
  height: number;
  hasRail: boolean;
  label?: string;
  /** Poziom Głęboki: nie ma go na planach z 1987 roku wiszących w kopalni. */
  deep?: boolean;
}

export interface RailNode {
  id: string;
  x: number;
  z: number;
  label?: string;
}

export interface RailEdge {
  from: string;
  to: string;
}

export interface MineCartSpawn {
  id: string;
  nodeId: string;
  x: number;
  z: number;
  /** Zwrot wagonika: 0 = +Z (ku wyjściu), π = −Z (w głąb kopalni). */
  yaw: number;
}

export const MINE_BOUNDS = { minX: -4460, maxX: 5060, minZ: -10320, maxZ: 60 } as const;

// ─────────────────────────────────────────────────────────────────────────────
//  16 komór
// ─────────────────────────────────────────────────────────────────────────────

export const MINE_CHAMBERS: MineChamber[] = [
  { id: 'ch_depot', x: 0, z: 0, w: 46, d: 46, height: 10, label: 'Zajezdnia i Nadszybie S-47', sector: 'Sektor 0 — Wejście', kind: 'depot' },
  { id: 'ch_dispatch', x: 0, z: -600, w: 34, d: 34, height: 7.6, label: 'Główna Dyspozytornia Podziemna', sector: 'Sektor I — Ruch', kind: 'dispatch' },
  { id: 'ch_dynamite', x: -860, z: -1200, w: 32, d: 32, height: 7.2, label: 'Komora Dynamitowa', sector: 'Sektor II — Zachód', kind: 'dynamite' },
  { id: 'ch_pumps', x: 1420, z: -1200, w: 36, d: 36, height: 9, label: 'Hala Pomp Głównych', sector: 'Sektor II — Wschód', kind: 'pumps' },
  { id: 'ch_shaft4', x: 0, z: -1800, w: 38, d: 38, height: 14, label: 'Szyb Wentylacyjny nr 4', sector: 'Sektor II — Oś', kind: 'shaft' },
  { id: 'ch_infirmary', x: -2060, z: -2050, w: 30, d: 30, height: 6.8, label: 'Podziemny Punkt Opatrunkowy', sector: 'Sektor III — Zachód', kind: 'infirmary' },
  { id: 'ch_canteen', x: 2260, z: -2420, w: 34, d: 30, height: 7, label: 'Podziemna Stołówka Górnicza', sector: 'Sektor III — Wschód', kind: 'canteen' },
  { id: 'ch_hub', x: 0, z: -2800, w: 48, d: 48, height: 11, label: 'Węzeł Kolejowy „Gwiazda”', sector: 'Sektor III — Oś', kind: 'hub' },
  { id: 'ch_brine', x: -3180, z: -2800, w: 42, d: 40, height: 9, label: 'Komora Solankowa Zachód', sector: 'Sektor IV — Zachód', kind: 'brine' },
  { id: 'ch_workshop', x: 2860, z: -2800, w: 42, d: 38, height: 8.4, label: 'Warsztat Wagoników i Kuźnia', sector: 'Sektor IV — Wschód', kind: 'workshop' },
  { id: 'ch_seal62', x: -1400, z: -3700, w: 34, d: 32, height: 8.2, label: 'Brama Zawału 1962', sector: 'Sektor V — Zachód', kind: 'seal_1962' },
  { id: 'ch_old62', x: -2540, z: -4300, w: 40, d: 40, height: 7.4, label: 'Stare Zroby 1962', sector: 'Sektor VI — Wykreślony', kind: 'old_workings' },
  { id: 'ch_pipeline', x: 1760, z: -3700, w: 34, d: 34, height: 8.2, label: 'Rurociąg do Obiektu 04', sector: 'Sektor V — Wschód', kind: 'pipeline' },
  { id: 'ch_lab', x: 2980, z: -4720, w: 38, d: 36, height: 7.4, label: 'Laboratorium Rdzeni Solnych', sector: 'Sektor VI — Wschód', kind: 'lab' },
  { id: 'ch_cavern', x: 0, z: -4600, w: 230, d: 210, height: 70, label: 'Komora Przebicia — Poziom -120 m', sector: 'Sektor VI — Oś', kind: 'cavern' },
  { id: 'ch_vault', x: 0, z: -5350, w: 40, d: 40, height: 8, label: 'Skarbiec Mierniczego', sector: 'Sektor VII — Koniec toru', kind: 'vault' },
];

// ─────────────────────────────────────────────────────────────────────────────
//  Wielkie groty: opis dla planu, drogowskazów i teleportu. Kształt i wysokości są w `mineLevels.ts`.
// ─────────────────────────────────────────────────────────────────────────────

export interface MineHall {
  id: string;
  /** Środek groty i wymiary obrysu. */
  x: number;
  z: number;
  w: number;
  d: number;
  /** Punkt na torze, w którym stoi stacja. */
  trackX: number;
  trackZ: number;
  label: string;
  sector: string;
  /** Poziom torów (m). */
  level: number;
}

const hall = (id: string, x: number, z: number, w: number, d: number, level: number, label: string, sector: string, trackX = x, trackZ = z): MineHall => ({ id, x, z, w, d, trackX, trackZ, label, sector, level });

export const MINE_HALLS: MineHall[] = [
  hall('cv_barbara', 0, -300, 300, 260, -8, 'Wielkie Wyrobisko „Barbara”', 'Sektor I — Wydobycie'),
  hall('cv_oko', 0, -2300, 240, 220, -45, 'Jezioro „Solne Oko”', 'Sektor III — Wody'),
  hall('cv_kaplica', 45, -3250, 124, 100, -70, 'Kaplica Świętej Barbary', 'Sektor V — Oś', 0, -3250),
  hall('cv_krysztal', -1400, -3250, 156, 144, -69, 'Kryształowa Grota', 'Sektor V — Zachód'),
  hall('cv_filary', -1400, -5450, 230, 210, -150, 'Las Filarów', 'Poziom Głęboki — Zachód'),
  hall('cv_sortownia', 1760, -6050, 230, 210, -150, 'Sortownia „Dniówka”', 'Poziom Głęboki — Wschód'),
  hall('cv_otchlan', 300, -7400, 430, 390, -262, 'Otchłań „Trzysta Pięćdziesiąt”', 'Poziom Głęboki — Oś'),
  hall('cv_osada', -2900, -6700, 250, 220, -232, 'Osada Solna', 'Poziom Głęboki — Zachód'),
  hall('cv_komory', 3300, -7400, 250, 220, -258, 'Komory Wybierkowe', 'Poziom Głęboki — Wschód'),
  hall('cv_lodowa', -4300, -8050, 200, 190, -280, 'Lodowa Sala', 'Poziom Najniższy — Zachód'),
  hall('cv_przodek', 4900, -8900, 220, 200, -298, 'Przodek Dziewiąty', 'Poziom Najniższy — Wschód'),
  hall('cv_morze', 300, -10100, 400, 340, -326, 'Morze Zerowe', 'Poziom -350 m'),
];

// ─────────────────────────────────────────────────────────────────────────────
//  Chodniki — osie proste, każda oś to jeden odcinek (skrzyżowania wycina MineBuilder)
// ─────────────────────────────────────────────────────────────────────────────

const H = 5.2;

export const MINE_TUNNELS: MineTunnel[] = [
  { x0: 0, z0: 0, x1: 0, z1: -5350, width: 10, height: H, hasRail: true, label: 'Przekop Główny' },
  { x0: -860, z0: -1200, x1: 1420, z1: -1200, width: 9, height: H, hasRail: true, label: 'Przecznica Pierwsza' },
  { x0: -860, z0: -1200, x1: -860, z1: -2800, width: 9, height: H, hasRail: true, label: 'Chodnik Strzałowych' },
  { x0: 1420, z0: -1200, x1: 1420, z1: -2800, width: 9, height: H, hasRail: true, label: 'Chodnik Odwadniający' },
  { x0: -2060, z0: -2050, x1: -860, z1: -2050, width: 9, height: H, hasRail: true, label: 'Dojście do Opatrunkowego' },
  { x0: 1420, z0: -2420, x1: 2260, z1: -2420, width: 9, height: H, hasRail: true, label: 'Dojście do Stołówki' },
  { x0: -2060, z0: -2050, x1: -2060, z1: -2800, width: 9, height: H, hasRail: true, label: 'Upadowa Zachodnia' },
  { x0: 2260, z0: -2420, x1: 2260, z1: -2800, width: 9, height: H, hasRail: true, label: 'Upadowa Wschodnia' },
  { x0: -3180, z0: -2800, x1: 2860, z1: -2800, width: 10, height: H, hasRail: true, label: 'Magistrala „Gwiazda”' },
  { x0: -1400, z0: -2800, x1: -1400, z1: -4300, width: 9, height: H, hasRail: true, label: 'Chodnik Jedenastu' },
  { x0: 1760, z0: -2800, x1: 1760, z1: -4720, width: 9, height: H, hasRail: true, label: 'Chodnik Rurowy' },
  { x0: -1400, z0: -3700, x1: 1760, z1: -3700, width: 9, height: H, hasRail: true, label: 'Przecznica Trzecia' },
  { x0: -2540, z0: -4300, x1: -1400, z1: -4300, width: 9, height: H, hasRail: true, label: 'Stary Chodnik 1962' },
  { x0: 1760, z0: -4720, x1: 2980, z1: -4720, width: 9, height: H, hasRail: true, label: 'Chodnik Rdzeniowy' },
  // Poziom Głęboki i Najniższy
  { x0: -1400, z0: -4300, x1: -1400, z1: -7400, width: 10, height: H, hasRail: true, label: 'Upadowa Głęboka Zachodnia', deep: true },
  { x0: 1760, z0: -4720, x1: 1760, z1: -7400, width: 10, height: H, hasRail: true, label: 'Upadowa Głęboka Wschodnia', deep: true },
  { x0: -4300, z0: -6700, x1: -1400, z1: -6700, width: 10, height: H, hasRail: true, label: 'Chodnik Osadników', deep: true },
  { x0: -1400, z0: -7400, x1: 4900, z1: -7400, width: 10, height: H, hasRail: true, label: 'Magistrala Głęboka', deep: true },
  { x0: -4300, z0: -6700, x1: -4300, z1: -9300, width: 10, height: H, hasRail: true, label: 'Lodowa Sztolnia', deep: true },
  { x0: -4300, z0: -9300, x1: 300, z1: -9300, width: 10, height: H, hasRail: true, label: 'Najdłuższy Chodnik', deep: true },
  { x0: 300, z0: -7400, x1: 300, z1: -10100, width: 10, height: H, hasRail: true, label: 'Zjazd do Morza', deep: true },
  { x0: 4900, z0: -7400, x1: 4900, z1: -10100, width: 10, height: H, hasRail: true, label: 'Obwodowa Wschodnia', deep: true },
  { x0: 300, z0: -10100, x1: 4900, z1: -10100, width: 10, height: H, hasRail: true, label: 'Chodnik Dziewiąty', deep: true },
];

/** Łączna długość osi chodników w metrach. */
export function computeMineLength(): number {
  return MINE_TUNNELS.reduce((sum, t) => sum + Math.abs(t.x1 - t.x0) + Math.abs(t.z1 - t.z0), 0);
}

// ─────────────────────────────────────────────────────────────────────────────
//  Graf torów wąskich
// ─────────────────────────────────────────────────────────────────────────────

export const MINE_RAIL_NODES: RailNode[] = [
  // komory (id węzła = id komory)
  ...MINE_CHAMBERS.map((c) => ({ id: c.id, x: c.x, z: c.z, label: c.label })),
  // zajezdnia i rozjazdy w chodnikach
  { id: 'n_zajezdnia', x: 0, z: -14, label: 'Zajezdnia — tor odstawczy' },
  { id: 'n_os_1200', x: 0, z: -1200, label: 'Rozjazd „Pierwszy”' },
  { id: 'n_zach_2200', x: -860, z: -2050, label: 'Rozjazd „Opatrunkowy”' },
  { id: 'n_wsch_2200', x: 1420, z: -2420, label: 'Rozjazd „Stołówka”' },
  { id: 'n_zach_1100', x: -860, z: -2800, label: 'Rozjazd „Strzałowy”' },
  { id: 'n_zach_1400', x: -1400, z: -2800, label: 'Rozjazd „Brama 1962”' },
  { id: 'n_zach_1800', x: -2060, z: -2800, label: 'Rozjazd „Upadowa Zachodnia”' },
  { id: 'n_wsch_1100', x: 1420, z: -2800, label: 'Rozjazd „Odwadniający”' },
  { id: 'n_wsch_1400', x: 1760, z: -2800, label: 'Rozjazd „Rurociąg”' },
  { id: 'n_wsch_1800', x: 2260, z: -2800, label: 'Rozjazd „Upadowa Wschodnia”' },
  { id: 'n_os_3700', x: 0, z: -3700, label: 'Rozjazd „Trzeci”' },
  { id: 'n_zach_4400', x: -1400, z: -4300, label: 'Zakręt „Stare Zroby”' },
  { id: 'n_wsch_4400', x: 1760, z: -4720, label: 'Zakręt „Rdzeniowy”' },
  // wielkie groty
  ...MINE_HALLS.map((h) => ({ id: h.id, x: h.trackX, z: h.trackZ, label: h.label })),
  { id: 'n_zach_6700', x: -1400, z: -6700, label: 'Rozjazd „Osada”' },
  { id: 'n_zach_7400', x: -1400, z: -7400, label: 'Zakręt „Głęboki”' },
  { id: 'n_wsch_7400', x: 1760, z: -7400, label: 'Rozjazd „Głęboki Wschodni”' },
  { id: 'n_rog_zach', x: -4300, z: -6700, label: 'Zakręt „Lodowa Sztolnia”' },
  { id: 'n_rog_wsch', x: 4900, z: -7400, label: 'Zakręt „Obwodowa Wschodnia”' },
  { id: 'n_dno_zach', x: -4300, z: -9300, label: 'Zakręt „Najdłuższy Chodnik”' },
  { id: 'n_zjazd', x: 300, z: -9300, label: 'Rozjazd „Zjazd do Morza”' },
  { id: 'n_dno_wsch', x: 4900, z: -10100, label: 'Zakręt „Dziewiąty”' },
];

export const MINE_RAIL_EDGES: RailEdge[] = [
  // Przekop Główny
  { from: 'ch_depot', to: 'n_zajezdnia' },
  { from: 'n_zajezdnia', to: 'cv_barbara' },
  { from: 'cv_barbara', to: 'ch_dispatch' },
  { from: 'ch_dispatch', to: 'n_os_1200' },
  { from: 'n_os_1200', to: 'ch_shaft4' },
  { from: 'ch_shaft4', to: 'cv_oko' },
  { from: 'cv_oko', to: 'ch_hub' },
  { from: 'ch_hub', to: 'cv_kaplica' },
  { from: 'cv_kaplica', to: 'n_os_3700' },
  { from: 'n_os_3700', to: 'ch_cavern' },
  { from: 'ch_cavern', to: 'ch_vault' },
  // Przecznica Pierwsza
  { from: 'ch_dynamite', to: 'n_os_1200' },
  { from: 'n_os_1200', to: 'ch_pumps' },
  // Pętla zachodnia
  { from: 'ch_dynamite', to: 'n_zach_2200' },
  { from: 'n_zach_2200', to: 'n_zach_1100' },
  { from: 'n_zach_2200', to: 'ch_infirmary' },
  { from: 'ch_infirmary', to: 'n_zach_1800' },
  // Pętla wschodnia
  { from: 'ch_pumps', to: 'n_wsch_2200' },
  { from: 'n_wsch_2200', to: 'n_wsch_1100' },
  { from: 'n_wsch_2200', to: 'ch_canteen' },
  { from: 'ch_canteen', to: 'n_wsch_1800' },
  // Magistrala „Gwiazda”
  { from: 'ch_brine', to: 'n_zach_1800' },
  { from: 'n_zach_1800', to: 'n_zach_1400' },
  { from: 'n_zach_1400', to: 'n_zach_1100' },
  { from: 'n_zach_1100', to: 'ch_hub' },
  { from: 'ch_hub', to: 'n_wsch_1100' },
  { from: 'n_wsch_1100', to: 'n_wsch_1400' },
  { from: 'n_wsch_1400', to: 'n_wsch_1800' },
  { from: 'n_wsch_1800', to: 'ch_workshop' },
  // Przecznica Trzecia
  { from: 'ch_seal62', to: 'n_os_3700' },
  { from: 'n_os_3700', to: 'ch_pipeline' },
  // Chodnik Jedenastu i Stare Zroby
  { from: 'n_zach_1400', to: 'cv_krysztal' },
  { from: 'cv_krysztal', to: 'ch_seal62' },
  { from: 'ch_seal62', to: 'n_zach_4400' },
  { from: 'n_zach_4400', to: 'ch_old62' },
  // Chodnik Rurowy i Laboratorium
  { from: 'n_wsch_1400', to: 'ch_pipeline' },
  { from: 'ch_pipeline', to: 'n_wsch_4400' },
  { from: 'n_wsch_4400', to: 'ch_lab' },
  // Poziom Głęboki i Najniższy
  { from: 'n_zach_4400', to: 'cv_filary' },
  { from: 'cv_filary', to: 'n_zach_6700' },
  { from: 'n_zach_6700', to: 'n_zach_7400' },
  { from: 'n_zach_6700', to: 'cv_osada' },
  { from: 'cv_osada', to: 'n_rog_zach' },
  { from: 'n_wsch_4400', to: 'cv_sortownia' },
  { from: 'cv_sortownia', to: 'n_wsch_7400' },
  { from: 'n_zach_7400', to: 'cv_otchlan' },
  { from: 'cv_otchlan', to: 'n_wsch_7400' },
  { from: 'n_wsch_7400', to: 'cv_komory' },
  { from: 'cv_komory', to: 'n_rog_wsch' },
  { from: 'n_rog_zach', to: 'cv_lodowa' },
  { from: 'cv_lodowa', to: 'n_dno_zach' },
  { from: 'n_dno_zach', to: 'n_zjazd' },
  { from: 'cv_otchlan', to: 'n_zjazd' },
  { from: 'n_zjazd', to: 'cv_morze' },
  { from: 'n_rog_wsch', to: 'cv_przodek' },
  { from: 'cv_przodek', to: 'n_dno_wsch' },
  { from: 'n_dno_wsch', to: 'cv_morze' },
];

export const MINE_CART_SPAWNS: MineCartSpawn[] = [
  { id: 'cart_zajezdnia', nodeId: 'n_zajezdnia', x: 0, z: -14, yaw: Math.PI },
  { id: 'cart_dyspozytornia', nodeId: 'ch_dispatch', x: 0, z: -600, yaw: Math.PI },
  { id: 'cart_szyb4', nodeId: 'ch_shaft4', x: 0, z: -1800, yaw: Math.PI },
  { id: 'cart_gwiazda', nodeId: 'ch_hub', x: 0, z: -2800, yaw: Math.PI },
  { id: 'cart_brama62', nodeId: 'ch_seal62', x: -1400, z: -3700, yaw: Math.PI },
  { id: 'cart_przebicie', nodeId: 'ch_cavern', x: 0, z: -4600, yaw: Math.PI },
];

/** Jedenaście nazwisk z grodzi 1962 — „same ptaki i jeden lis”. */
export const MINE_1962_NAMES = [
  'Tadeusz Czyż',
  'Bolesław Drozd',
  'Roman Dudek',
  'Stefan Gołąb',
  'Henryk Jastrząb',
  'Edward Kania',
  'Antoni Lis',
  'Jan Mazurek',
  'Piotr Sikora',
  'Franciszek Szpak',
  'Kazimierz Wrona',
] as const;

// ─────────────────────────────────────────────────────────────────────────────
//  Postacie
// ─────────────────────────────────────────────────────────────────────────────

export const MINE_NPCS: NpcDef[] = [
  {
    id: 'jadwiga',
    name: 'Jadwiga Krawczyk',
    role: 'Telefonistka kopalnianej centralki, wdowa po mierniczym',
    region: 'osada_szyb_7',
    x: -24,
    z: -2468,
    accessibleAtWater: 3,
    coatColor: '#33363f',
    accentColor: '#b9a27a',
    defaultStartNode: 'jadwiga_start',
    nodes: {
      jadwiga_start: {
        id: 'jadwiga_start',
        speaker: 'Jadwiga',
        text: 'Pan z hydrologii? Jadwiga Krawczyk, centralka. Od pogrzebu obsługuję linię, na której wisiał telefon mojego męża. Nikt jej nie odłączył, więc brzęczy. Niech pan siada, krzesło Wiktora jest wolne.',
        choices: [
          { text: 'Jak zginął pani mąż?', nextNodeId: 'jadwiga_wypadek' },
          { text: 'Nad czym ostatnio pracował?', nextNodeId: 'jadwiga_praca' },
          { text: 'Kto telefonował tamtej nocy?', nextNodeId: 'jadwiga_centralka' },
          { text: 'Wiem już, jak było naprawdę.', nextNodeId: 'jadwiga_prawda', requiresTestimony: 'mine_test_6' },
          { text: 'Zajrzę później.', nextNodeId: null },
        ],
      },
      jadwiga_wypadek: {
        id: 'jadwiga_wypadek',
        speaker: 'Jadwiga',
        text: 'Milicja napisała, że wpadł do Szybu numer cztery, bo się zagapił. Wiktor, który przed wejściem do wanny sprawdzał stopą głębokość. Oddali mi obrączkę, scyzoryk i kwit na trumnę. Zegarka nie oddali.',
        choices: [
          { text: 'Znalazłem ten zegarek. Stanął o 03:12.', nextNodeId: 'jadwiga_zegarek', requiresClue: 'art_mine_zegarek' },
          { text: 'Kto podpisał protokół?', nextNodeId: 'jadwiga_protokol' },
          { text: 'Pomówmy o czym innym.', nextNodeId: 'jadwiga_start' },
        ],
      },
      jadwiga_protokol: {
        id: 'jadwiga_protokol',
        speaker: 'Jadwiga',
        text: 'Podpisali go przy moim stole, na mojej ceracie. Dyrektor Borowski dyktował, a kapral pisał i pytał, czy „obsunięcie” przez „ą”. Odbitka leży na ławce przed domem. Nie chciałam jej trzymać pod dachem.',
        choices: [
          { text: 'Przeczytam tę odbitkę.', nextNodeId: 'jadwiga_start' },
        ],
      },
      jadwiga_zegarek: {
        id: 'jadwiga_zegarek',
        speaker: 'Jadwiga',
        text: 'Trzecia dwanaście… Zmianę miał od piątej z minutami. W niedzielę po obiedzie wziął lornetkę i plecak, powiedział, że idzie na Górę Solną policzyć światła i że wróci spać. Do niczego się nie śpieszył przez całe życie. Tamtej nocy pierwszy raz gdzieś zbiegał.',
        choices: [
          { text: 'Byłem w schronisku. Mam księgę meldunkową.', nextNodeId: 'jadwiga_schronisko', requiresClue: 'art_mine_ksiega_schroniska' },
          { text: 'Dowiem się, do kogo.', nextNodeId: 'jadwiga_start', setsFlag: 'mine_jadwiga_zegarek' },
        ],
      },
      jadwiga_schronisko: {
        id: 'jadwiga_schronisko',
        speaker: 'Jadwiga',
        text: '„Jan Morski z osobą towarzyszącą”. Morski… Nawet skłamać nie potrafił daleko od morza. Niech pan nie robi takiej miny, wiem, kto to jest W.L. Doktor Lis przyszła do mnie po pogrzebie i nie umiała zdjąć rękawiczek. Do kochanki nie zabiera się teodolitu.',
        choices: [
          { text: 'Zabrał go, żeby zmierzyć wyciek.', nextNodeId: 'jadwiga_start', setsFlag: 'mine_jadwiga_schronisko' },
        ],
      },
      jadwiga_praca: {
        id: 'jadwiga_praca',
        speaker: 'Jadwiga',
        text: 'Mierzył stare chodniki, których nie ma na planach. Wracał biały po łokcie i mówił, że kopalnia jest o jedną komorę za duża. Notatnik nosił na sznurku na szyi. Znaleźli przy nim same okładki.',
        choices: [
          { text: 'Mam wyrwane strony z notatnika.', nextNodeId: 'jadwiga_strony', requiresClue: 'art_mine_strony' },
          { text: 'Komu o tym mówił?', nextNodeId: 'jadwiga_zaufani' },
          { text: 'Pomówmy o czym innym.', nextNodeId: 'jadwiga_start' },
        ],
      },
      jadwiga_zaufani: {
        id: 'jadwiga_zaufani',
        speaker: 'Jadwiga',
        text: 'Sztygarowi Ziębie, bo razem chodzili na ryby i razem milczeli. Teraz ludzie powtarzają, że to Zięba, bo znaleźli jego klucz we krwi. Walenty płakał na cmentarzu jak dziecko, ale w oczy mi nie spojrzał.',
        choices: [
          { text: 'Porozmawiam z nim na dole.', nextNodeId: 'jadwiga_start' },
        ],
      },
      jadwiga_strony: {
        id: 'jadwiga_strony',
        speaker: 'Jadwiga',
        text: 'To jego siódemki, zawsze z kreską. A tu, na odwrocie: „Jadziu, jak wrócę, pojedziemy do Kołobrzegu”. Obiecywał mi to morze od ślubu… Niech pan weźmie resztę. Tę jedną kartkę zostawię sobie.',
        choices: [
          { text: 'Należy do pani.', nextNodeId: 'jadwiga_start', setsFlag: 'mine_jadwiga_strony' },
        ],
      },
      jadwiga_centralka: {
        id: 'jadwiga_centralka',
        speaker: 'Jadwiga',
        text: 'Po północy zapaliły się dwie klapki. Najpierw punkt opatrunkowy prosił gabinet dyrektora. Potem gabinet prosił numer spoza spisu, czterocyfrowy, z zerem na początku. Takie numery łączy się bez pytania i bez wpisu.',
        choices: [
          { text: 'A jednak pani to zapamiętała.', nextNodeId: 'jadwiga_numer' },
          { text: 'Pomówmy o czym innym.', nextNodeId: 'jadwiga_start' },
        ],
      },
      jadwiga_numer: {
        id: 'jadwiga_numer',
        speaker: 'Jadwiga',
        text: 'Zapisałam na bibułce od papierosa. 0-4-4-7. Pod tym numerem nikt się nie przedstawia, tylko oddycha i czeka. Wiktor kiedyś poprosił mnie o to samo połączenie. Odłożył słuchawkę, zanim ktoś się odezwał.',
        choices: [
          { text: 'To numer Obiektu 04.', nextNodeId: 'jadwiga_start', setsFlag: 'mine_jadwiga_numer' },
        ],
      },
      jadwiga_prawda: {
        id: 'jadwiga_prawda',
        speaker: 'Jadwiga',
        text: 'Więc zbiegł z góry, bo zobaczył światła na szosie i pomyślał, że komuś trzeba pomóc. Cały Wiktor. Niech pan idzie do dyrektora, póki świeci się u niego lampa. A ja dziś odłączę tę linię. Niech wreszcie przestanie brzęczeć.',
        choices: [
          { text: 'Idę do Borowskiego.', nextNodeId: null, setsFlag: 'mine_jadwiga_prawda' },
        ],
      },
    },
  },
  {
    id: 'zieba',
    name: 'Walenty Zięba',
    role: 'Sztygar zmianowy, podejrzany w sprawie śmierci mierniczego',
    region: 'osada_szyb_7',
    interiorId: 'kopalnia_s47',
    x: -10,
    z: -6,
    accessibleAtWater: 3,
    coatColor: '#4a4334',
    accentColor: '#d8a43c',
    defaultStartNode: 'zieba_start',
    nodes: {
      zieba_start: {
        id: 'zieba_start',
        speaker: 'Zięba',
        text: 'Hełm na głowę, znaczek na tablicę, łapy z dala od szyn. Zięba, sztygar. Jeśli pan przyszedł popatrzeć na mordercę, to proszę, oglądanie nic nie kosztuje. Od tygodnia nikt nie siada ze mną do śniadania.',
        choices: [
          { text: 'Znaleziono pański klucz we krwi.', nextNodeId: 'zieba_klucz' },
          { text: 'Jak poruszać się po kopalni?', nextNodeId: 'zieba_droga' },
          { text: 'Co pan wie o roku 1962?', nextNodeId: 'zieba_1962' },
          { text: 'Złożyłem zeznanie o pańskim kluczu.', nextNodeId: 'zieba_oczyszczony', requiresTestimony: 'mine_test_3' },
          { text: 'Zjeżdżam na dół.', nextNodeId: null },
        ],
      },
      zieba_droga: {
        id: 'zieba_droga',
        speaker: 'Zięba',
        text: 'Na piechotę pan do wiosny nie wróci. Wagonik stoi za mną, tor idzie prosto na północ. Sześćset metrów do Dyspozytorni, potem pierwszy rozjazd: w lewo dynamit, w prawo pompy. Czwórka jest na wprost, na osiemnastej setce.',
        choices: [
          { text: 'A najdalszy punkt?', nextNodeId: 'zieba_skarbiec' },
          { text: 'Dziękuję.', nextNodeId: 'zieba_start' },
        ],
      },
      zieba_skarbiec: {
        id: 'zieba_skarbiec',
        speaker: 'Zięba',
        text: 'Skarbiec Mierniczego, pięć kilometrów i trzysta metrów od tego miejsca. Wiktor trzymał tam mapy, bo tam nie zaglądał nikt, komu szkoda butów. Jak pan dojedzie, proszę zapukać. Z przyzwyczajenia.',
        choices: [
          { text: 'Zapukam.', nextNodeId: 'zieba_start' },
        ],
      },
      zieba_klucz: {
        id: 'zieba_klucz',
        speaker: 'Zięba',
        text: 'Mój klucz. Krew też jest na nim ludzka. Więcej ode mnie nie usłyszał ani kapral, ani dyrektor, i pan też nie usłyszy. Dałem komuś słowo, a ten ktoś już mnie z niego nie zwolni.',
        choices: [
          { text: 'Mam ten klucz. To pańska krew, grupa zero.', nextNodeId: 'zieba_krew', requiresClue: 'art_mine_klucz' },
          { text: 'Zostawmy to na razie.', nextNodeId: 'zieba_start' },
        ],
      },
      zieba_krew: {
        id: 'zieba_krew',
        speaker: 'Zięba',
        text: 'Lekarka panu powiedziała… Trzy dni przed śmiercią Wiktora kuliśmy razem beton. Klucz ześlizgnął się z kotwy i rozharatał mi dłoń do kości. Klucz zostawiłem w szafce. Do Hali Pomp zaniósł go ktoś, kto ma zapasowe klucze do wszystkich szafek.',
        choices: [
          { text: 'Jaki beton kuliście?', nextNodeId: 'zieba_beton' },
          { text: 'Na razie wystarczy.', nextNodeId: 'zieba_start' },
        ],
      },
      zieba_beton: {
        id: 'zieba_beton',
        speaker: 'Zięba',
        text: 'Gródź na Chodniku Jedenastu. Dokument mówi, że za nią jest zawał. A Wiktor przyłożył do niej stetoskop pożyczony od doktor Lis i pobladł. Powiedział: „Walek, zawał nie kaszle”.',
        choices: [
          { text: 'Pojadę tam.', nextNodeId: 'zieba_start', setsFlag: 'mine_zieba_beton' },
        ],
      },
      zieba_1962: {
        id: 'zieba_1962',
        speaker: 'Zięba',
        text: 'Miałem dwadzieścia trzy lata i bilet na zabawę w remizie. Zamieniłem się na szychtę z Romkiem Dudkiem. W sobotę rano powiedzieli, że był zawał i że nie ma czego szukać. Romek ma nazwisko na betonie, a ja mam emeryturę za trzy lata.',
        choices: [
          { text: 'Mam rozkaz zamknięcia grodzi z 1962 roku.', nextNodeId: 'zieba_rozkaz', requiresClue: 'art_mine_rozkaz_1962' },
          { text: 'To nie pańska wina.', nextNodeId: 'zieba_start' },
        ],
      },
      zieba_rozkaz: {
        id: 'zieba_rozkaz',
        speaker: 'Zięba',
        text: '„Betonować bez względu na sygnały”… Znaczy, były sygnały. Pukali. A Borowski stał z tej strony, patrzył na zegarek i liczył worki cementu. Dwadzieścia pięć lat mówię temu człowiekowi „szczęść Boże”.',
        choices: [
          { text: 'Niech pan to powtórzy przed prokuratorem.', nextNodeId: 'zieba_start', setsFlag: 'mine_zieba_swiadek' },
        ],
      },
      zieba_oczyszczony: {
        id: 'zieba_oczyszczony',
        speaker: 'Zięba',
        text: 'Trzymałem język za zębami, bo Wiktor prosił: dopóki nie zmierzymy wszystkiego, ani słowa. Myślałem, że jak będą się gapić na mnie, nikt nie pójdzie do Starych Zrobów. Dziękuję panu. Dziś zjem śniadanie w stołówce, przy środkowym stole.',
        choices: [
          { text: 'Smacznego, panie sztygarze.', nextNodeId: 'zieba_start', setsFlag: 'mine_zieba_oczyszczony' },
        ],
      },
    },
  },
  {
    id: 'kret',
    name: 'Alojzy Kret',
    role: 'Strzałowy, opiekun Komory Dynamitowej',
    region: 'osada_szyb_7',
    interiorId: 'kopalnia_s47',
    x: -860,
    z: -1194,
    accessibleAtWater: 3,
    coatColor: '#5b2f24',
    accentColor: '#e2b04a',
    defaultStartNode: 'kret_start',
    nodes: {
      kret_start: {
        id: 'kret_start',
        speaker: 'Kret',
        text: 'Papierosa pan zgasił? To dobrze, bo nie mielibyśmy kiedy się poznać. Alojzy Kret, strzałowy. Osiemnaście lat przy materiale i dziesięć palców, może pan policzyć. Najgłośniejszy człowiek w kopalni, a mówię najciszej.',
        choices: [
          { text: 'Ile razy strzelano nocą dziewiątego listopada?', nextNodeId: 'kret_strzal' },
          { text: 'Czego się pan boi?', nextNodeId: 'kret_strach' },
          { text: 'Znał pan Krawczyka?', nextNodeId: 'kret_wiktor' },
          { text: 'Wiem, kto odpalił drugi ładunek.', nextNodeId: 'kret_koniec', requiresTestimony: 'mine_test_6' },
          { text: 'Nie przeszkadzam.', nextNodeId: null },
        ],
      },
      kret_strzal: {
        id: 'kret_strzal',
        speaker: 'Kret',
        text: 'Raz. Druga czterdzieści, przodek zachodni, plan, podpis, pieczątka. Tak stoi w książce i ja się pod tym podpisałem… Drugi raz mogło komuś zagrzmieć w uszach. Echo tu chodzi po chodnikach jak listonosz.',
        choices: [
          { text: 'W książce strzałowej brakuje ładunku.', nextNodeId: 'kret_ksiazka', requiresClue: 'art_mine_ksiega' },
          { text: 'Echo po półgodzinie?', nextNodeId: 'kret_echo' },
          { text: 'Zostawmy to.', nextNodeId: 'kret_start' },
        ],
      },
      kret_echo: {
        id: 'kret_echo',
        speaker: 'Kret',
        text: 'Pan jest inżynier, to pan wie, jak szybko chodzi dźwięk. Ja jestem prosty człowiek i wiem tylko, że o trzeciej dwanaście z półki spadła mi menażka. Zwykle spada od strzału z odległości dwóch kilometrów. Od wschodu.',
        choices: [
          { text: 'Na wschodzie są pompy.', nextNodeId: 'kret_start', setsFlag: 'mine_kret_wschod' },
        ],
      },
      kret_ksiazka: {
        id: 'kret_ksiazka',
        speaker: 'Kret',
        text: 'Wydałem jeden, wróciło pudełko lżejsze o dwa. Rano przyszedł dyrektor, sam, bez krawata. Położył pióro i powiedział: „Alojzy, popraw rachunek, bo się pomyliłeś”. Pan by się nie pomylił, gdyby miał troje dzieci i mieszkanie zakładowe?',
        choices: [
          { text: 'Kto prócz pana ma klucz do tej komory?', nextNodeId: 'kret_klucz' },
          { text: 'Rozumiem.', nextNodeId: 'kret_start' },
        ],
      },
      kret_klucz: {
        id: 'kret_klucz',
        speaker: 'Kret',
        text: 'Ja, dyspozytor w zalakowanej kopercie i gabinet dyrektora. Lak na kopercie był cały, sprawdziłem. Niech pan tego nie zapisuje przy mnie. Zapisać pan może za zakrętem.',
        choices: [
          { text: 'Zapiszę za zakrętem.', nextNodeId: 'kret_start', setsFlag: 'mine_kret_klucz' },
        ],
      },
      kret_strach: {
        id: 'kret_strach',
        speaker: 'Kret',
        text: 'Dynamitu nie. Dynamit jest uczciwy: albo milczy, albo mówi wszystko naraz. Boję się ciszy za grodzią i tego, że czasem zostawiam przy starym kanale kromkę ze smalcem, a rano na jej miejscu leży kryształ. Zawsze ładny. Szczur tak nie płaci.',
        choices: [
          { text: 'Ktoś mieszka w kanałach?', nextNodeId: 'kret_kanaly' },
          { text: 'Dziwna to kopalnia.', nextNodeId: 'kret_start' },
        ],
      },
      kret_kanaly: {
        id: 'kret_kanaly',
        speaker: 'Kret',
        text: 'Nic takiego nie powiedziałem. Powiedziałem, że lubi smalec. Kanały wentylacyjne z sześćdziesiątego drugiego idą aż do Starych Zrobów, a stamtąd na sam poziom sto dwadzieścia. Człowiek chudy i cierpliwy przeszedłby wszędzie.',
        choices: [
          { text: 'Zapamiętam.', nextNodeId: 'kret_start', setsFlag: 'mine_kret_kanaly' },
        ],
      },
      kret_wiktor: {
        id: 'kret_wiktor',
        speaker: 'Kret',
        text: 'Mierniczy pukał, zanim wszedł, nawet do magazynu z trotylem. Prosił, żebym strzelał o równej porze, bo jego geofony wtedy lepiej śpią. Miał jeden zakopany przy pompach, a kabel ciągnął od niego bóg wie dokąd.',
        choices: [
          { text: 'Może aż do Skarbca.', nextNodeId: 'kret_start' },
        ],
      },
      kret_koniec: {
        id: 'kret_koniec',
        speaker: 'Kret',
        text: 'Czyli to moim ładunkiem. Poznałbym go po dźwięku, tylko bałem się przyznać, że poznałem… Niech pan da tę książkę. Dopiszę drugi strzał własną ręką, z godziną. Osiemnaście lat bez wypadku, a tu wypadnie zacząć liczyć od nowa.',
        choices: [
          { text: 'To odważny wpis.', nextNodeId: 'kret_start', setsFlag: 'mine_kret_swiadek' },
        ],
      },
    },
  },
  {
    id: 'wanda',
    name: 'Dr Wanda Lis',
    role: 'Lekarka Podziemnego Punktu Opatrunkowego',
    region: 'osada_szyb_7',
    interiorId: 'kopalnia_s47',
    x: -2060,
    z: -2044,
    accessibleAtWater: 3,
    coatColor: '#d7d3c6',
    accentColor: '#8e2f2b',
    defaultStartNode: 'wanda_start',
    nodes: {
      wanda_start: {
        id: 'wanda_start',
        speaker: 'Wanda',
        text: 'Proszę stanąć z prawej, na lewe ucho słabiej słyszę. Doktor Lis. Mam jod, bandaż i dwanaście minut, zanim przywiozą kogoś z przytrzaśniętym palcem. Co panu dolega oprócz ciekawości?',
        choices: [
          { text: 'To pani oglądała ciało Krawczyka?', nextNodeId: 'wanda_ogledziny' },
          { text: 'Co się stało z pani uchem?', nextNodeId: 'wanda_ucho' },
          { text: 'Dlaczego pracuje pani pod ziemią?', nextNodeId: 'wanda_praca' },
          { text: 'Jest pani córką Antoniego Lisa.', nextNodeId: 'wanda_corka', requiresTestimony: 'mine_test_5' },
          { text: 'Nic mi nie dolega.', nextNodeId: null },
        ],
      },
      wanda_ogledziny: {
        id: 'wanda_ogledziny',
        speaker: 'Wanda',
        text: 'Oglądałam, opisałam i złożyłam w trzech egzemplarzach. Milicja przyjęła dwa, w których nie było niczego ciekawego. Trzeci leży na biurku i nie mam pojęcia, jak to się stało, że pan zaraz przy nim stanie.',
        choices: [
          { text: 'Czytałem. W płucach nie było pyłu.', nextNodeId: 'wanda_pluca', requiresClue: 'art_mine_karta' },
          { text: 'Rozejrzę się przy biurku.', nextNodeId: 'wanda_start' },
        ],
      },
      wanda_pluca: {
        id: 'wanda_pluca',
        speaker: 'Wanda',
        text: 'W Szybie numer cztery sól wisi w powietrzu jak mąka. Kto tam spada i choć raz krzyknie, ma ją aż w oskrzelach. Wiktor miał płuca czyste, za to pęknięte bębenki i mokre ubranie. Do szybu trafił jako ładunek, a nie jako człowiek.',
        choices: [
          { text: 'Skąd mokre ubranie?', nextNodeId: 'wanda_mokre' },
          { text: 'Dziękuję za szczerość.', nextNodeId: 'wanda_start' },
        ],
      },
      wanda_mokre: {
        id: 'wanda_mokre',
        speaker: 'Wanda',
        text: 'Z solanki technicznej, trzy razy rzadszej niż w zachodniej komorze. Taka płynie tylko przez Halę Pomp. Pan pyta, a ja odpowiadam, choć powinnam milczeć. Widać za długo ćwiczyłam to zdanie do lustra.',
        choices: [
          { text: 'Pojadę do Hali Pomp.', nextNodeId: 'wanda_start', setsFlag: 'mine_wanda_pompy' },
        ],
      },
      wanda_ucho: {
        id: 'wanda_ucho',
        speaker: 'Wanda',
        text: 'Zapalenie. Przewlekłe… Dziwnie pan na mnie patrzy. Skoro już pan musi wiedzieć: bębenek pęka od infekcji, od nurkowania albo od huku. Niech pan sobie wybierze to, co ładniej wygląda w notesie.',
        choices: [
          { text: 'Krawczyk też miał pęknięte bębenki.', nextNodeId: 'wanda_start', requiresClue: 'art_mine_karta', setsFlag: 'mine_wanda_ucho' },
          { text: 'Zapiszę zapalenie.', nextNodeId: 'wanda_start' },
        ],
      },
      wanda_praca: {
        id: 'wanda_praca',
        speaker: 'Wanda',
        text: 'Po dyplomie miałam miejsce w klinice w Krakowie, z oknem na Planty. Poprosiłam o kopalnię bez okien. W kadrach uznali, że to ideowość. Nikt nie spytał, a ja nie prostowałam. Nazwisko mam pospolite.',
        choices: [
          { text: 'Na grodzi z 1962 roku jest nazwisko Lis.', nextNodeId: 'wanda_grodz', requiresClue: 'echo_mine_grodz' },
          { text: 'Rozumiem.', nextNodeId: 'wanda_start' },
        ],
      },
      wanda_grodz: {
        id: 'wanda_grodz',
        speaker: 'Wanda',
        text: 'Siódme od góry. Lisów w książce telefonicznej jest pół strony… Proszę zostawić mi ten bandaż i przyjść, kiedy będzie pan miał coś więcej niż alfabet.',
        choices: [
          { text: 'Wrócę.', nextNodeId: 'wanda_start' },
        ],
      },
      wanda_corka: {
        id: 'wanda_corka',
        speaker: 'Wanda',
        text: 'Miałam sześć lat. Mama przez miesiąc stawiała na stole trzeci talerz. Tak, to ja przepisałam grafik nocnej zmiany. Dałam znać Borowskiemu, że mam kwity Obiektu 04, i że oddam je w Hali Pomp, o trzeciej, bez świadków. Chciałam tylko usłyszeć, jak mówi „kazałem”.',
        choices: [
          { text: 'A Wiktor?', nextNodeId: 'wanda_wiktor' },
        ],
      },
      wanda_wiktor: {
        id: 'wanda_wiktor',
        speaker: 'Wanda',
        text: 'Wieczorem siedzieliśmy w schronisku nad jego szkicem. Pożegnałam się przed północą i ani słowem nie zdradziłam, dokąd idę. Resztę zobaczył z wieży. Pamiętam jego głos w drzwiach, światło, wodę, a potem czyjeś chude ręce pod pachami. On się nie obudził, bo ja poprawiłam w grafiku jedną kratkę.',
        choices: [
          { text: 'Czyje to były ręce?', nextNodeId: 'wanda_rece' },
          { text: 'Ładunek odpalił Borowski, a nie pani.', nextNodeId: 'wanda_start', setsFlag: 'mine_wanda_wyznanie' },
        ],
      },
      wanda_rece: {
        id: 'wanda_rece',
        speaker: 'Wanda',
        text: 'Nie przedstawił się. Pachniał solą i smalcem, a na odchodnym powiedział: „Antek mówił, że masz jego nos”. Sprawdzałam na wszystkich listach. Nikt, kto mógłby to wiedzieć, nie żyje od dwudziestu pięciu lat.',
        choices: [
          { text: 'Spróbuję go odnaleźć.', nextNodeId: 'wanda_start', setsFlag: 'mine_wanda_rece' },
        ],
      },
    },
  },
  {
    id: 'kazimierz',
    name: 'Kazimierz Wrona',
    role: 'Stary Górnik, jedenaste nazwisko z grodzi',
    region: 'osada_szyb_7',
    interiorId: 'kopalnia_s47',
    x: -2540,
    z: -4294,
    accessibleAtWater: 3,
    coatColor: '#6d675a',
    accentColor: '#cfd8d2',
    defaultStartNode: 'kazimierz_start',
    nodes: {
      kazimierz_start: {
        id: 'kazimierz_start',
        speaker: 'Kazimierz',
        text: 'Przykręć lampę, synu, oczy mi odwykły. O, i nie mów za głośno, chłopaki śpią. Wrona jestem, Kazimierz. Na betonie wypisali mnie na samym końcu, bo według alfabetu. Długo czekałem, aż ktoś doczyta.',
        choices: [
          { text: 'Pan nie żyje od 1962 roku.', nextNodeId: 'kazimierz_zycie' },
          { text: 'Co się tu wtedy stało?', nextNodeId: 'kazimierz_1962' },
          { text: 'Był pan w Hali Pomp tamtej nocy?', nextNodeId: 'kazimierz_noc' },
          { text: 'Wyjdzie pan ze mną na górę?', nextNodeId: 'kazimierz_wyjscie', requiresTestimony: 'mine_test_4' },
          { text: 'Zostawiam pana z kolegami.', nextNodeId: null },
        ],
      },
      kazimierz_zycie: {
        id: 'kazimierz_zycie',
        speaker: 'Kazimierz',
        text: 'Tak mówią papiery, a z papierami się nie dyskutuje. Wentylacja przewiewa trzy kieszenie za Zrobami, woda kapie ze stropu słodka, a ludzie zostawiają po szychcie więcej chleba, niż myślą. Sól konserwuje. Śledzia i człowieka.',
        choices: [
          { text: 'Dlaczego nigdy pan nie wyszedł?', nextNodeId: 'kazimierz_dlaczego' },
          { text: 'Pomówmy o czym innym.', nextNodeId: 'kazimierz_start' },
        ],
      },
      kazimierz_dlaczego: {
        id: 'kazimierz_dlaczego',
        speaker: 'Kazimierz',
        text: 'Raz wyszedłem, w sześćdziesiątym trzecim, nocą. Zobaczyłem w oknie żonę z drugim i dzieciaka przy stole. Śmiali się. Komu miałem to zepsuć? A na dyrektorskim ganku stał Borowski i palił. Wróciłem, bo tu przynajmniej wiedziałem, kto jest kim.',
        choices: [
          { text: 'Rozumiem.', nextNodeId: 'kazimierz_start' },
        ],
      },
      kazimierz_1962: {
        id: 'kazimierz_1962',
        speaker: 'Kazimierz',
        text: 'Solanka przerwała ścianę i poszła w dolinę, do studni. Pobiegliśmy tamować. Jedenastu: same ptaki i jeden lis, śmialiśmy się z tego przy fajrancie. Zatamowaliśmy przed północą. A potem usłyszeliśmy z tamtej strony betoniarkę.',
        choices: [
          { text: 'Pukaliście?', nextNodeId: 'kazimierz_pukanie' },
          { text: 'Znalazłem lampę Antoniego Lisa.', nextNodeId: 'kazimierz_lampa', requiresClue: 'art_mine_lampa' },
          { text: 'Pomówmy o czym innym.', nextNodeId: 'kazimierz_start' },
        ],
      },
      kazimierz_pukanie: {
        id: 'kazimierz_pukanie',
        speaker: 'Kazimierz',
        text: 'Trzy dni, na zmiany, jak uczyli: pięć uderzeń, przerwa, pięć uderzeń. Pierwszego dnia ktoś z tamtej strony odpukał dwa razy. Potem słychać było krzyk i już nikt nie odpukiwał. Gdyby policzyli nas żywych, musieliby się przyznać do solanki.',
        choices: [
          { text: 'Kto krzyczał?', nextNodeId: 'kazimierz_borowski' },
        ],
      },
      kazimierz_borowski: {
        id: 'kazimierz_borowski',
        speaker: 'Kazimierz',
        text: 'Młody inżynier, pełniący obowiązki. „Lać, do cholery, to osiada strop!” Miał głos jak kreda po tablicy. Ten sam głos usłyszałem w kanale dziewiątego listopada, więc podszedłem bliżej. Człowiek ma swoje przyzwyczajenia.',
        choices: [
          { text: 'Co pan wtedy zobaczył?', nextNodeId: 'kazimierz_noc' },
        ],
      },
      kazimierz_lampa: {
        id: 'kazimierz_lampa',
        speaker: 'Kazimierz',
        text: 'Antek oddał mi swój karbid, bo miałem najmłodsze płuca i miałem szukać przejścia. Kreski na blasze to dni. Ostatnia jest krzywa, bo stawiałem ją już ja. Daj tę lampę dziewczynie. Tylko umyj, żeby nie widziała, jak drżała ręka.',
        choices: [
          { text: 'Oddam ją Wandzie.', nextNodeId: 'kazimierz_start', setsFlag: 'mine_kazimierz_lampa' },
        ],
      },
      kazimierz_noc: {
        id: 'kazimierz_noc',
        speaker: 'Kazimierz',
        text: 'Byłem za kratką. Dziewczyna Antka stała przy pompie, Borowski przy drzwiach z zapalarką. Mierniczy wszedł między nich z podniesionymi rękami, jakby rozdzielał psy. Dziewczynę zdążyłem wciągnąć w kanał. Jego przykryło powietrze, wiesz, samo powietrze.',
        choices: [
          { text: 'I co było potem?', nextNodeId: 'kazimierz_tasma' },
        ],
      },
      kazimierz_tasma: {
        id: 'kazimierz_tasma',
        speaker: 'Kazimierz',
        text: 'Dyrektor załadował go na czternastkę, odkręcił lampę i pojechał po ciemku. A ja wziąłem magnetofon mierniczego, bo szpule wciąż się kręciły. Zaniosłem do Skarbca, na jego biurko. Pomyślałem: kto tam dojedzie, ten będzie chciał słuchać.',
        choices: [
          { text: 'Dojadę.', nextNodeId: 'kazimierz_start', setsFlag: 'mine_kazimierz_tasma' },
        ],
      },
      kazimierz_wyjscie: {
        id: 'kazimierz_wyjscie',
        speaker: 'Kazimierz',
        text: 'Na górę… A jest jeszcze ta ławka przed remizą? Wyjdę, jak przeczytają nas głośno, wszystkich, po kolei. Jeżeli ktoś odpowie „obecny”, niech się nie przestraszą. Dziesięć razy będzie cicho, a za jedenastym ja.',
        choices: [
          { text: 'Dopilnuję, żeby przeczytali.', nextNodeId: 'kazimierz_start', setsFlag: 'mine_kazimierz_apel' },
        ],
      },
    },
  },
  {
    id: 'borowski',
    name: 'Dyrektor Zenon Borowski',
    role: 'Dyrektor Kopalni Soli S-47',
    region: 'osada_szyb_7',
    x: 34,
    z: -2485,
    accessibleAtWater: 3,
    coatColor: '#1f2226',
    accentColor: '#a83a2c',
    defaultStartNode: 'borowski_start',
    nodes: {
      borowski_start: {
        id: 'borowski_start',
        speaker: 'Borowski',
        text: 'Borowski, dyrektor. Telefonowano do mnie w pańskiej sprawie z Instytutu, więc wiem, że interesuje pana woda. Woda jest za płotem. Tutaj mamy sól, plan kwartalny i żałobę, a wszystkie trzy proszę uszanować.',
        choices: [
          { text: 'Jak zginął inżynier Krawczyk?', nextNodeId: 'borowski_krawczyk' },
          { text: 'Co się wydarzyło w 1962 roku?', nextNodeId: 'borowski_1962' },
          { text: 'Co łączy kopalnię z Obiektem 04?', nextNodeId: 'borowski_obiekt' },
          { text: 'Krawczyk nie zginął w Szybie nr 4. [KONFRONTACJA]', nextNodeId: 'borowski_k1', requiresTestimony: 'mine_test_1' },
          { text: 'Do widzenia, panie dyrektorze.', nextNodeId: null },
        ],
      },
      borowski_krawczyk: {
        id: 'borowski_krawczyk',
        speaker: 'Borowski',
        text: 'Nieszczęśliwy wypadek. Zdolny człowiek, ale roztargniony, chodził po obiekcie poza grafikiem. Rodzina dostała odprawę i węgiel na zimę. Sztygarem Ziębą zajmą się organy, jeżeli uznają, że jest czym się zajmować.',
        choices: [
          { text: 'Rozumiem.', nextNodeId: 'borowski_start' },
        ],
      },
      borowski_1962: {
        id: 'borowski_1962',
        speaker: 'Borowski',
        text: 'Zawał, siła wyższa. Byłem wtedy młodym inżynierem i to ja nosiłem wdowom kwiaty, własnoręcznie, jedenaście bukietów. Co roku w kwietniu składam pod grodzią wieniec. Czego jeszcze pan ode mnie oczekuje?',
        choices: [
          { text: 'Niczego. Na razie.', nextNodeId: 'borowski_start' },
        ],
      },
      borowski_obiekt: {
        id: 'borowski_obiekt',
        speaker: 'Borowski',
        text: 'Pierwsze słyszę. Mamy umowę na dostawy próbek dla nauki polskiej, rozliczaną w tonach i w ciszy. Jeżeli znalazł pan jakiś kwit, to proszę go odłożyć tam, gdzie leżał. Papier w tej dolinie łatwo zamaka.',
        choices: [
          { text: 'Ten akurat jest suchy.', nextNodeId: 'borowski_start', requiresClue: 'art_mine_kwit' },
          { text: 'Zapamiętam radę.', nextNodeId: 'borowski_start' },
        ],
      },
      borowski_k1: {
        id: 'borowski_k1',
        speaker: 'Borowski',
        text: 'Zegarek? Zegarki stają, kiedy im się podoba. Trzecia dwanaście, piąta, szósta, cóż to za różnica dla nieboszczyka. Proszę nie robić z siebie śledczego. Od tego są ludzie z legitymacją.',
        choices: [
          { text: 'Zginął w Hali Pomp. Do szybu przywiózł go wagonik nr 14, bez lampy.', nextNodeId: 'borowski_k2', requiresTestimony: 'mine_test_2' },
          { text: 'Wrócę z resztą dowodów.', nextNodeId: null },
        ],
      },
      borowski_k2: {
        id: 'borowski_k2',
        speaker: 'Borowski',
        text: 'A więc zabójstwo. Winszuję, sam to podejrzewałem. W Hali Pomp leżał klucz sztygara Zięby, cały we krwi. Widzi pan, jak ładnie wszystko się układa? Napijmy się kawy i zadzwonimy na posterunek razem.',
        choices: [
          { text: 'To krew samego Zięby. Skaleczył się, gdy z Wiktorem otwierali Stare Zroby.', nextNodeId: 'borowski_k3', requiresTestimony: 'mine_test_3' },
          { text: 'Wrócę z resztą dowodów.', nextNodeId: null },
        ],
      },
      borowski_k3: {
        id: 'borowski_k3',
        speaker: 'Borowski',
        text: '…Otwierali. Mieli zakaz. Tam jest strop na słowo honoru i metan, i… Pan nie ma pojęcia, co to znaczy odpowiadać za kopalnię. Za tą ścianą nie ma nic, co by jeszcze kogokolwiek obchodziło.',
        choices: [
          { text: 'Jest tam jedenastu ludzi, których kazał pan zabetonować żywcem.', nextNodeId: 'borowski_k4', requiresTestimony: 'mine_test_4' },
          { text: 'Wrócę z resztą dowodów.', nextNodeId: null },
        ],
      },
      borowski_k4: {
        id: 'borowski_k4',
        speaker: 'Borowski',
        text: 'Solanka szła na studnie! Czterysta domów, zakład, dolina! Miałem dwadzieścia osiem lat i pół godziny. Gdybym otworzył, wyszłoby jedenastu ludzi i wszystko, co mieli do powiedzenia. Kazałem lać. Pan by otworzył? Każdy tak mówi, kiedy nie słyszy wody.',
        choices: [
          { text: 'Usłyszała to córka jednego z nich. I pański kupiec z Obiektu 04.', nextNodeId: 'borowski_k5', requiresTestimony: 'mine_test_5' },
          { text: 'Wrócę z resztą dowodów.', nextNodeId: null },
        ],
      },
      borowski_k5: {
        id: 'borowski_k5',
        speaker: 'Borowski',
        text: 'Lis… Bandażowała mi rękę w sierpniu. Patrzyła na tę rękę o sekundę za długo. A Obiekt? Obiekt płacił dewizami i nie pytał, skąd rdzeń. Mówili, że ta sól zapamiętuje dźwięk. Śmiałem się z nich, dopóki nie puścili mi próbki z Chodnika Jedenastu. Pukało.',
        choices: [
          { text: 'Pański wóz widziano ze szczytu. Druga czterdzieści, kurs na bramę.', nextNodeId: 'borowski_szczyt', requiresTestimony: 'mine_test_7' },
          { text: 'Wrócę z resztą dowodów.', nextNodeId: null },
        ],
      },
      borowski_szczyt: {
        id: 'borowski_szczyt',
        speaker: 'Borowski',
        text: 'Zgasiłem światła na drugim kilometrze… Widać o kilometr za późno. Całe życie pilnowałem, co ludzie widzą pod ziemią, i nie przyszło mi do głowy, że ktoś usiądzie z lornetką na tysiącu metrów. No dobrze. Byłem na dole. Być na dole to jeszcze nie zbrodnia.',
        choices: [
          { text: 'Posłuchajmy razem nagrania. Hala Pomp, trzecia zero pięć.', nextNodeId: 'borowski_k6', requiresTestimony: 'mine_test_6' },
          { text: 'Wrócę z resztą dowodów.', nextNodeId: null },
        ],
      },
      borowski_k6: {
        id: 'borowski_k6',
        speaker: 'Borowski',
        text: 'Proszę to wyłączyć. Proszę… To mój głos, tak. Przyszedłem po kwity i wziąłem ładunek, żeby zasypać dojście, nic więcej. A potem wszedł Krawczyk i powiedział: „Zenek, połóż to, wracamy do domu”. Nikt nie mówił do mnie „Zenek” od dwudziestu pięciu lat.',
        choices: [
          { text: 'A pan nacisnął.', nextNodeId: 'borowski_final' },
        ],
      },
      borowski_final: {
        id: 'borowski_final',
        speaker: 'Borowski',
        text: 'Nacisnąłem. Potem było bardzo cicho i kapało z rur. No, ma mnie pan. Ma pan taśmę, książkę, rozkaz i nieboszczyka, który chodzi po moich chodnikach. Niech pan powie, co dalej. Pierwszy raz od dawna ja nie wiem.',
        choices: [
          {
            text: 'Zjedzie pan ze mną na dół i przeczyta jedenaście nazwisk. Przy ludziach.',
            nextNodeId: 'borowski_end_a',
          },
          {
            text: 'Wezwiemy prokuratora. Z województwa, nie stąd. Zięba będzie zeznawał.',
            nextNodeId: 'borowski_sad_a',
            requiresFlag: 'mine_zieba_swiadek',
            lockedHint: 'Brakuje świadka: pokaż Ziębie rozkaz z 1962 roku',
          },
          {
            text: 'Tę taśmę usłyszy cała dolina. Dzisiaj, o trzeciej dwanaście.',
            nextNodeId: 'borowski_tel_a',
            requiresFlag: 'mine_jadwiga_prawda',
            lockedHint: 'Najpierw powiedz Jadwidze, jak było naprawdę',
          },
          { text: 'Muszę to przemyśleć. Niech pan nie wychodzi.', nextNodeId: null },
        ],
      },
      borowski_sad_a: {
        id: 'borowski_sad_a',
        speaker: 'Borowski',
        text: 'Sąd… Będzie pan miał sztygara z pylicą, strzałowego, który boi się własnego podpisu, i nieboszczyka. Wiceminister jadał u mnie sarninę. …Ale niech będzie. Wie pan, że ja ten protokół z sześćdziesiątego drugiego znam na pamięć? Nikt mnie z niego nigdy nie odpytał.',
        choices: [
          { text: 'To pana odpytają.', nextNodeId: 'borowski_sad_b' },
          { text: 'Zaczekajmy jeszcze chwilę.', nextNodeId: 'borowski_final' },
        ],
      },
      borowski_sad_b: {
        id: 'borowski_sad_b',
        speaker: 'Narrator',
        text: 'Przesłuchanie odbywa się w stołówce, przy środkowym stole, bo w dyrekcji nikt nie miał odwagi dać sali. Zięba mówi pierwszy i nie zdejmuje hełmu. Kret kładzie na ceracie książkę strzałową i własny długopis. Doktor Lis odkłada rękawiczki. Protokolantka pyta o następnego świadka. W drzwiach stoi chudy człowiek w za dużym ubraniu i mruży oczy od jarzeniówki.',
        choices: [{ text: '„Nazwisko i imię?”', nextNodeId: 'borowski_sad_c' }],
      },
      borowski_sad_c: {
        id: 'borowski_sad_c',
        speaker: 'Kazimierz',
        text: 'Wrona Kazimierz. Nieobecny od czternastego kwietnia sześćdziesiątego drugiego, usprawiedliwiony. …Czy mogę usiąść? U nas na dole krzesła nie było, tylko o krześle się rozmawiało.',
        choices: [{ text: '[Podsuń mu krzesło i podpisz protokół jako świadek.]', nextNodeId: null, setsFlag: 'case2_ending_arrest' }],
      },
      borowski_tel_a: {
        id: 'borowski_tel_a',
        speaker: 'Borowski',
        text: 'W eter? Cenzura zdejmie to, zanim pan przewinie szpulę. …Ach. Nie przez radio. Pani Jadwiga panu pomoże, prawda? Łączyła mnie z całym światem i ani razu się nie pomyliła. Nigdy nie zapytałem, czy słucha.',
        choices: [
          { text: 'Słuchała.', nextNodeId: 'borowski_tel_b' },
          { text: 'Zaczekajmy jeszcze chwilę.', nextNodeId: 'borowski_final' },
        ],
      },
      borowski_tel_b: {
        id: 'borowski_tel_b',
        speaker: 'Narrator',
        text: 'Centralka ma sześćdziesiąt klapek. Jadwiga wpina kable po kolei, bez pośpiechu, jakby nakrywała do stołu. Szpula Wiktora leży na talerzu magnetofonu. Zegar pokazuje trzecią jedenaście. „Niech pan usiądzie – mówi. – To trwa cztery minuty. Ja już raz słuchałam”.',
        choices: [{ text: '[Poczekaj, aż wskazówka przeskoczy.]', nextNodeId: 'borowski_tel_c' }],
      },
      borowski_tel_c: {
        id: 'borowski_tel_c',
        speaker: 'Narrator',
        text: 'Dzwonią wszystkie telefony w dolinie. Na posterunku, w aptece, na zaporze, u wdów, w dyrekcji. Ludzie podnoszą słuchawki, zaspani, i słyszą, jak ktoś mówi: „Zenek, połóż to, wracamy do domu”. Nikt się nie odzywa. Słychać tylko, że nikt też nie odkłada.',
        choices: [{ text: '[Wyciągnij ostatni kabel.]', nextNodeId: null, setsFlag: 'case2_ending_press' }],
      },
      borowski_end_a: {
        id: 'borowski_end_a',
        speaker: 'Borowski',
        text: 'Ja nie zjeżdżałem od sześćdziesiątego drugiego. Mówiłem, że to kręgosłup. …Ma pan te nazwiska? Bo ja mam. W portfelu, za zdjęciem córki. Nigdy nie umiałem zdecydować, co z nich wyjąć.',
        choices: [{ text: 'Szola czeka. Wszyscy już są na dole.', nextNodeId: 'borowski_end_b' }],
      },
      borowski_end_b: {
        id: 'borowski_end_b',
        speaker: 'Narrator',
        text: 'Przed grodzią stoi pół osady. Wdowy w chustkach, chłopcy z pierwszej zmiany, Zięba z zabandażowaną dłonią, Kret z czapką w zębach, bo w rękach trzyma lampy. Jest ich jedenaście i żadna się nie pali. Jadwiga stoi pierwsza. Przepuszcza Borowskiego i ani na chwilę nie odwraca wzroku.',
        choices: [{ text: '[Podaj mu lampę.]', nextNodeId: 'borowski_end_c' }],
      },
      borowski_end_c: {
        id: 'borowski_end_c',
        speaker: 'Borowski',
        text: 'Czyż Tadeusz. …Drozd Bolesław. …Przepraszam, zacznę jeszcze raz, bo za cicho. Oni tam mieli gorzej słychać niż wy.',
        choices: [{ text: '[Zapalaj lampy, jedną po drugiej.]', nextNodeId: 'borowski_end_d' }],
      },
      borowski_end_d: {
        id: 'borowski_end_d',
        speaker: 'Narrator',
        text: 'Dziesięć nazwisk, dziesięć lamp. Jedno przeskoczył. Wszyscy to słyszeli i nikt nie pomaga. „Lis Antoni”, mówi w końcu doktor Lis, i to jest głos dziewczynki, która czeka przy bramie. Robi się cicho, słychać tylko, jak kapie z rur. I wtedy zza betonu, z chodnika, w którym od dwudziestu pięciu lat nie ma nikogo, ktoś odpowiada zwyczajnie, jak na odprawie: „Obecny”.',
        choices: [{ text: '[Zapal ostatnią lampę.]', nextNodeId: null, setsFlag: 'case2_ending_mercy' }],
      },
    },
  },
];

// ─────────────────────────────────────────────────────────────────────────────
//  13 dowodów
// ─────────────────────────────────────────────────────────────────────────────

export const MINE_ARTIFACTS: ArtifactDef[] = [
  {
    id: 'art_mine_protokol',
    title: 'Odbitka protokołu MO',
    region: 'osada_szyb_7',
    x: -20.5,
    z: -2464,
    accessibleAtWater: 3,
    year: '1987',
    shortDesc: 'Druga kopia spod kalki, z tłustym kółkiem po szklance. Przyczyna zgonu: „obsunięcie się do szybu”.',
    loreText:
      'Rubryka „godzina zdarzenia” została pusta, a obok ktoś postawił ołówkiem znak zapytania i zaraz go wytarł. W punkcie „przedmioty przy zwłokach” wymieniono obrączkę, scyzoryk i okładki notatnika „bez zawartości”. O zegarku nie ma ani słowa. Protokół podpisał kapral, a pod spodem, dla pewności, dyrektor kopalni.',
    clueTag: 'mine-protokol',
    visualType: 'document',
  },
  {
    id: 'art_mine_kwit',
    title: 'Kwit przewozowy nr 0447',
    region: 'osada_szyb_7',
    x: 30.5,
    z: -2481,
    accessibleAtWater: 3,
    year: '1987',
    shortDesc: 'Przebitka z bloczka: „rdzenie solne, skrzyń 6, odbiorca O-04, kierowca bez wpisu”.',
    loreText:
      'Kwit przydeptano obcasem pod samym gankiem dyrekcji. Wystawiono go na sobotę, kiedy bocznica oficjalnie nie pracuje, a w rubryce „wartość” zamiast złotówek wpisano trzy cyfry i literę D. Na odwrocie znajoma ręka zanotowała: „Dyr. B. odbiera osobiście. Od marca czternasta dostawa”. Siódemki mają kreski w połowie.',
    clueTag: 'mine-kwit',
    visualType: 'document',
  },
  {
    id: 'art_mine_ksiega_schroniska',
    title: 'Księga meldunkowa Schroniska (8 XI 1987)',
    region: 'osada_szyb_7',
    x: -1236,
    z: -2548,
    accessibleAtWater: 3,
    year: '1987',
    shortDesc: 'Wpis z 22:15: „Jan Morski, Kołobrzeg, z osobą towarzyszącą W.L., dwie herbaty, nocleg niewykorzystany”.',
    loreText:
      'Nazwisko jest zmyślone, ale siódemki w dacie mają kreskę w połowie, jak wszystkie siódemki Wiktora Krawczyka. Inicjały dopisała druga ręka, drobna i równa jak na recepcie. Między kartkami leży szkic triangulacyjny: trzy wizury ze szczytu, studnie Osady i Przypławia, a między nimi niebieska kreska podpisana „solanka, od 1962, wciąż płynie”. Na dole ołówkiem: „W. prosi, żebym nie szedł z nią do B. O co chodzi?”.',
    clueTag: 'mine-ksiega-schroniska',
    visualType: 'document',
  },
  {
    id: 'art_mine_grafik',
    title: 'Poprawiony grafik nocnej zmiany',
    region: 'osada_szyb_7',
    interiorId: 'kopalnia_s47',
    x: -7,
    z: -604,
    accessibleAtWater: 3,
    year: '1987',
    shortDesc: 'Arkusz z 8 na 9 listopada. W kratce „Hala Pomp” wyskrobano żyletką dwa nazwiska.',
    loreText:
      'Po wyskrobaniu papier jest cienki jak bibuła i pod światło widać dawny zapis: dwóch pompiarzy, zmiana do szóstej. Na wierzchu stoi „przerwa konserwacyjna, obsada zbędna”. Poprawkę zrobiono równym, drobnym pismem, z tuszem rozcieńczonym odrobiną spirytusu. Tak piszą ludzie nawykli do wypełniania recept.',
    clueTag: 'mine-grafik',
    visualType: 'document',
  },
  {
    id: 'art_mine_ksiega',
    title: 'Książka strzałowa Kreta',
    region: 'osada_szyb_7',
    interiorId: 'kopalnia_s47',
    x: -866,
    z: -1195,
    accessibleAtWater: 3,
    year: '1987',
    shortDesc: 'Rachunek materiału wybuchowego. Pod datą 9 listopada wydano jeden ładunek, a ubyły dwa.',
    loreText:
      'Kolumny zgadzają się co do grama od osiemnastu lat, aż do tej jednej strony. Liczbę „2” przerobiono na „1”, a parafka Kreta drży, jakby pisał na jadącym wagoniku. Na marginesie został odcisk mokrego kciuka i ledwie widoczne ołówkowe „3:12, wschód”, którego strzałowy nie zdobył się wymazać.',
    clueTag: 'mine-ksiega',
    visualType: 'document',
  },
  {
    id: 'art_mine_klucz',
    title: 'Zakrwawiony klucz sztygara',
    region: 'osada_szyb_7',
    interiorId: 'kopalnia_s47',
    x: 1415,
    z: -1194,
    accessibleAtWater: 3,
    year: '1987',
    shortDesc: 'Klucz francuski z wybitymi inicjałami „W.Z.” i zaschniętą krwią na szczęce.',
    loreText:
      'Leży na środku posadzki, w miejscu, którego nie da się przeoczyć, choć wszystko dookoła wypłukano do czysta wężem. Krew zaschła na nim dawno, pod spodem tkwi beton, a nie sól. Ktoś z punktu opatrunkowego dowiązał karteczkę: „Grupa 0. Denat miał A”. Milicja karteczki nie zauważyła albo zauważyła i wyszła.',
    clueTag: 'mine-klucz',
    visualType: 'key',
  },
  {
    id: 'art_mine_zegarek',
    title: 'Zegarek Wiktora — 03:12',
    region: 'osada_szyb_7',
    interiorId: 'kopalnia_s47',
    x: 4.4,
    z: -1807.5,
    accessibleAtWater: 3,
    year: '1987',
    shortDesc: 'Radziecka „Rakieta” z pękniętym szkłem. Wskazówki stoją na trzeciej dwanaście.',
    loreText:
      'Wpadł między pręty kraty i zaczepił się paskiem, dlatego nikt go nie wpisał do protokołu. Szkiełko nie jest stłuczone od upadku, lecz wgniecione równo do środka, jak wieczko słoika po wekowaniu. W kopercie, zamiast białego pyłu z szybu, stoi kropla wody. Na deklu wygrawerowano: „Wiktorowi — J. — żebyś wracał o czasie”.',
    clueTag: 'mine-zegarek',
    visualType: 'relic',
  },
  {
    id: 'art_mine_karta',
    title: 'Trzeci egzemplarz karty oględzin',
    region: 'osada_szyb_7',
    interiorId: 'kopalnia_s47',
    x: -2054.5,
    z: -2043,
    accessibleAtWater: 3,
    year: '1987',
    shortDesc: 'Pismo dr Lis: „drogi oddechowe wolne od pyłu solnego, obustronne pęknięcie błon bębenkowych”.',
    loreText:
      'Dwa pierwsze egzemplarze trafiły do akt bez strony drugiej. Na stronie drugiej stoi, że ubranie denata było nasiąknięte solanką techniczną, a plamy opadowe wskazują, że po śmierci leżał skulony w ciasnym, metalowym naczyniu, nie krócej niż pół godziny. Na dole dopisano: „Takiego naczynia w szybie nie ma. Jest na szynach”.',
    clueTag: 'mine-karta',
    visualType: 'document',
  },
  {
    id: 'art_mine_strony',
    title: 'Wyrwane strony z notatnika',
    region: 'osada_szyb_7',
    interiorId: 'kopalnia_s47',
    x: 2268.5,
    z: -2426,
    accessibleAtWater: 3,
    year: '1987',
    shortDesc: 'Pięć kartek w kratkę, złożonych w ósemkę i wsuniętych pod blaszaną tacę.',
    loreText:
      'Wiktor wyrwał je sam, równo, wzdłuż linijki, dzień przed śmiercią. Są tu pomiary Starych Zrobów, szkic trzech kieszeni wentylacyjnych i zdanie podkreślone dwa razy: „Lamp jest dziesięć, nazwisk jedenaście. Ktoś stąd wyszedł albo ktoś tu wciąż jest”. Na odwrocie ostatniej kartki zaczyna się list do żony.',
    clueTag: 'mine-strony',
    visualType: 'document',
  },
  {
    id: 'art_mine_rozkaz_1962',
    title: 'Rozkaz zamknięcia chodnika, 1962',
    region: 'osada_szyb_7',
    interiorId: 'kopalnia_s47',
    x: -1410,
    z: -3694,
    accessibleAtWater: 3,
    year: '1962',
    shortDesc: 'Maszynopis z 14 kwietnia 1962 roku: „Gródź betonować niezwłocznie, bez względu na sygnały”.',
    loreText:
      'Rozkaz zalano w betonie razem z prętem zbrojenia i wyszedł na światło dopiero wtedy, gdy Wiktor z Ziębą odkuli narożnik. W uzasadnieniu mowa o wycieku solanki do studni w dolinie, „którego nie należy łączyć z ruchem zakładu”. Podpisał: inż. Z. Borowski, p.o. kierownika ruchu. Pod podpisem widnieje liczba: 11.',
    clueTag: 'mine-rozkaz',
    visualType: 'document',
  },
  {
    id: 'art_mine_lampa',
    title: 'Karbidówka Antoniego Lisa',
    region: 'osada_szyb_7',
    interiorId: 'kopalnia_s47',
    x: -2549,
    z: -4303,
    accessibleAtWater: 3,
    year: '1962',
    shortDesc: 'Lampa numer 7 z wydrapanym „A. Lis”. Na zbiorniku dziewięć pionowych kresek, dziesiąta krzywa.',
    loreText:
      'Stoi w równym rzędzie razem z dziewięcioma innymi, wyczyszczona, jakby jutro miała iść na szychtę. Pod reflektorem ktoś wcisnął zwitek papieru śniadaniowego: „Wandziu, nie bój się ciemnego. Ciemne jest tylko niezapalone. Tata”. Papier jest miękki od wielokrotnego rozwijania.',
    clueTag: 'mine-lampa',
    visualType: 'lantern',
  },
  {
    id: 'art_mine_rejestr',
    title: 'Rejestr rdzeni dla Obiektu 04',
    region: 'osada_szyb_7',
    interiorId: 'kopalnia_s47',
    x: 2985,
    z: -4713,
    accessibleAtWater: 3,
    year: '1984–1987',
    shortDesc: 'Czarny brulion z numerami próbek, głębokością i rubryką „treść akustyczna”.',
    loreText:
      'Obok zwykłych pomiarów wpisano rzeczy, których laboratorium geologiczne nie ma prawa mierzyć: „szept męski, 4 s”, „kroki”, „pukanie, pięć i przerwa”. Próbki z Chodnika Jedenastu wyceniono dziesięć razy drożej od pozostałych. Każdą stronę parafował Z.B., a odbiór każdej skrzyni kwitowała pieczęć Obiektu 04.',
    clueTag: 'mine-rejestr',
    visualType: 'box',
  },
  {
    id: 'art_mine_tasma',
    title: 'Taśma z Hali Pomp, 9 XI, 03:05',
    region: 'osada_szyb_7',
    interiorId: 'kopalnia_s47',
    x: 0,
    z: -5355.8,
    accessibleAtWater: 3,
    year: '1987',
    shortDesc: 'Szpula z magnetofonu Wiktora. Trzy głosy, siedem minut i huk, po którym słychać tylko wodę.',
    loreText:
      'Mierniczy nagrywał nocami pracę górotworu i nie wyłączył aparatu, wchodząc między ludzi. Słychać, jak Wanda żąda jednego zdania o 1962 roku, jak Borowski liczy na głos skrzynie dla Obiektu 04 i jak Wiktor prosi oboje, żeby wrócili do domu. O 03:12 następuje wybuch. Potem ktoś trzeci, zachrypnięty, mówi blisko mikrofonu: „Oddychaj, córko Antka, oddychaj”.',
    clueTag: 'mine-tasma',
    visualType: 'tape',
  },
];

// ─────────────────────────────────────────────────────────────────────────────
//  9 ech
// ─────────────────────────────────────────────────────────────────────────────

export const MINE_ECHOES: EchoDef[] = [
  {
    id: 'echo_mine_wieza_0240',
    title: 'Nocna obserwacja z Wieży (02:40)',
    speaker: 'Wiktor Krawczyk',
    year: '1987',
    region: 'osada_szyb_7',
    x: -1264,
    z: -2552,
    accessibleAtWater: 3,
    transcript:
      'Druga czterdzieści. Z Czwórki poszedł dym, czyli Kret odstrzelił swoje, punktualny jak zawsze. Na A-47 światła… Czarna wołga, wóz Borowskiego. O tej porze? Zgasił. Jedzie po ciemku do bramy. Mój Boże, Wanda. „Mam dyżur”, powiedziała. Szybikiem ratunkowym będę przy pompach za dwadzieścia minut. Nie wyłączam aparatu.',
    clueTag: 'mine-wieza-0240',
    frequencyHz: 392,
  },
  {
    id: 'echo_mine_dyspozytornia',
    title: 'Lampka, która się nie zapaliła',
    speaker: 'Nocny dyspozytor',
    year: '1987',
    region: 'osada_szyb_7',
    interiorId: 'kopalnia_s47',
    x: 7,
    z: -609,
    accessibleAtWater: 3,
    transcript:
      'Rozjazd Pierwszy, zgłoś się… Coś mi tam stuknęło na złączach, a na tablicy ciemno. Czternastka powinna stać w Hali Pomp. Pusty tor sam nie stuka. Wpiszę „usterka”, bo jak wpiszę „wagonik bez lampy”, to każą mi iść i zobaczyć.',
    clueTag: 'mine-dyspozytornia',
    frequencyHz: 262,
  },
  {
    id: 'echo_mine_szyb4',
    title: 'Ciężar nad kratą',
    speaker: 'Szyb Wentylacyjny nr 4',
    year: '1987',
    region: 'osada_szyb_7',
    interiorId: 'kopalnia_s47',
    x: 5,
    z: -1791,
    accessibleAtWater: 3,
    transcript:
      'Pisk hamulca. Długo nic. Jeden człowiek oddycha ciężko, przez nos, i liczy pod wiatr: „raz… dwa…”. Zgrzyt odsuwanej kraty, szelest mokrego płótna. Żadnego krzyku. Na końcu ten sam głos mówi do siebie: „O szóstej go znajdą”.',
    clueTag: 'mine-szyb4',
    frequencyHz: 147,
  },
  {
    id: 'echo_mine_pompy',
    title: 'Woda z węża',
    speaker: 'Hala Pomp',
    year: '1987',
    region: 'osada_szyb_7',
    interiorId: 'kopalnia_s47',
    x: 1425,
    z: -1206,
    accessibleAtWater: 3,
    transcript:
      'Kapie z rozerwanej rury. Ktoś ciągnie po posadzce coś ciężkiego, przystaje, ciągnie dalej. Blacha dudni: koleba. Potem krótki brzęk odkręcanej lampy i szum węża, bardzo długi, jakby ktoś chciał spłukać całą noc. Koła ruszają. Trzeci zestaw stuka, bo ma płaskie miejsce. Tak stuka tylko czternastka.',
    clueTag: 'mine-pompy',
    frequencyHz: 196,
  },
  {
    id: 'echo_mine_solanka',
    title: 'Studnie w dolinie',
    speaker: 'Laborant z 1962 roku',
    year: '1962',
    region: 'osada_szyb_7',
    interiorId: 'kopalnia_s47',
    x: -3177,
    z: -2790,
    accessibleAtWater: 3,
    transcript:
      'Poziom opada, czyli ucieka nie do nas, tylko od nas. W Osadzie krowa padła przy korycie, w Przypławiu dzieci wymiotują po herbacie. Inżynier Borowski kazał wpisać „parowanie”. Osiemset metrów sześciennych paruje mi, proszę państwa, w jedną noc.',
    clueTag: 'mine-solanka',
    frequencyHz: 220,
  },
  {
    id: 'echo_mine_grodz',
    title: 'Pięć i przerwa',
    speaker: 'Głosy zza grodzi',
    year: '1962',
    region: 'osada_szyb_7',
    interiorId: 'kopalnia_s47',
    x: -1410,
    z: -3706,
    accessibleAtWater: 3,
    transcript:
      'Pięć uderzeń, przerwa. Pięć uderzeń, przerwa. Z tej strony dwa krótkie, w odpowiedzi. Szum betoniarki cichnie i młody, ostry głos krzyczy: „Kto pukał? Lać, to osiada strop!”. Zza ściany ktoś wymienia nazwiska, spokojnie, jak na apelu: Czyż, Drozd, Dudek, Gołąb… Przy Lisie ktoś dodaje: „Powiedzcie małej, że się spóźnię”.',
    clueTag: 'mine-grodz',
    frequencyHz: 110,
  },
  {
    id: 'echo_mine_wylom',
    title: 'Zawał nie kaszle',
    speaker: 'Wiktor Krawczyk i Walenty Zięba',
    year: '1987',
    region: 'osada_szyb_7',
    interiorId: 'kopalnia_s47',
    x: -2545,
    z: -4290,
    accessibleAtWater: 3,
    transcript:
      '— Pokaż rękę. Walek, to do kości! — Daj spokój, klucz mi zjechał z kotwy. Liczyłeś lampy? — Dziesięć. — A nazwisk? — Jedenaście. Słuchaj: do poniedziałku ani słowa nikomu. Jak spytają o krew, to się skaleczyłeś przy goleniu. — Kluczem francuskim? — Masz zarost jak drut.',
    clueTag: 'mine-wylom',
    frequencyHz: 294,
  },
  {
    id: 'echo_mine_lab',
    title: 'Rozmowa z numerem 0447',
    speaker: 'Dyrektor Borowski',
    year: '1987',
    region: 'osada_szyb_7',
    interiorId: 'kopalnia_s47',
    x: 2984,
    z: -4729,
    accessibleAtWater: 3,
    transcript:
      'Skrzynie będą w sobotę… Nie, próbki z Jedenastu podrożały. Mam drobny kłopot: lekarka znalazła kwity i chce mówić ze mną w cztery oczy, w nocy, przy pompach. Lis, Wanda Lis. Tak, sprawdziłem w kadrach. Imię ojca: Antoni… Rozumiem. Wezmę ze sobą coś, co zamyka chodniki.',
    clueTag: 'mine-lab',
    frequencyHz: 330,
  },
  {
    id: 'echo_mine_przebicie',
    title: 'Chude ręce',
    speaker: 'Kazimierz Wrona i Wanda Lis',
    year: '1987',
    region: 'osada_szyb_7',
    interiorId: 'kopalnia_s47',
    x: 7,
    z: -4612,
    accessibleAtWater: 3,
    transcript:
      '— Nie wstawaj, tu już nie sięgnie. — Tam został Wiktor… — Wiem, dziecko. Zamknąłem mu oczy. — Kim pan jest? — Antek mówił, że masz jego nos. Pij, to woda ze stropu, słodka. I posłuchaj: tamten myśli, że nie żyjesz. Wracaj do swoich bandaży i patrz, jak na ciebie patrzy.',
    clueTag: 'mine-przebicie',
    frequencyHz: 175,
  },
];

// ─────────────────────────────────────────────────────────────────────────────
//  6 miejsc do obejrzenia
// ─────────────────────────────────────────────────────────────────────────────

export const MINE_POIS: PoiDef[] = [
  {
    id: 'poi_mine_znaczki',
    title: 'Tablica znaczków',
    region: 'osada_szyb_7',
    interiorId: 'kopalnia_s47',
    x: -19,
    z: 4,
    accessibleAtWater: 3,
    category: 'memory',
    inspectionText:
      'Kto zjeżdża, wiesza mosiężny znaczek z numerem, a kto wyjeżdża, zdejmuje. Numer 212, inżyniera Krawczyka, wciąż wisi po stronie „POD ZIEMIĄ”. W najniższym rzędzie, za listwą, jest jedenaście znaczków starszego wzoru, zaśniedziałych na zielono. Dziesięć pokrywa równy kurz. Jedenasty ktoś poleruje.',
  },
  {
    id: 'poi_mine_posadzka',
    title: 'Wypłukana posadzka w Hali Pomp',
    region: 'osada_szyb_7',
    interiorId: 'kopalnia_s47',
    x: 1428,
    z: -1200,
    accessibleAtWater: 3,
    category: 'ruin',
    inspectionText:
      'Cała hala jest szara od smaru, a tu bieli się czysty prostokąt, wielki jak dwa łóżka. Rumowisko pod wschodnią ścianą ma świeże, ostre krawędzie i pachnie saletrą. W kratce ściekowej został guzik od marynarki, jakiej nie nosi żaden pompiarz.',
  },
  {
    id: 'poi_mine_gwiazda',
    title: 'Drogowskaz „Gwiazdy”',
    region: 'osada_szyb_7',
    interiorId: 'kopalnia_s47',
    x: 6,
    z: -2794,
    accessibleAtWater: 3,
    category: 'sign',
    inspectionText:
      'Cztery tory schodzą się na obrotnicy, a nad nimi wisi żelazna gwiazda z nazwami stacji. Ramię wskazujące Stare Zroby spiłowano i zamalowano olejną. Ktoś dopisał gwoździem w farbie strzałkę i jedno słowo: „żyją”. Ostatnie dwie litery są świeższe od pozostałych.',
  },
  {
    id: 'poi_mine_tablica_menu',
    title: 'Jadłospis z listopada',
    region: 'osada_szyb_7',
    interiorId: 'kopalnia_s47',
    x: 2251,
    z: -2427,
    accessibleAtWater: 3,
    category: 'memory',
    inspectionText:
      'Kredą, starannie: „Poniedziałek 9 XI — zupa ogórkowa, kasza, kompot z suszu”. Pod spodem lista zapisów na obiad, a na niej „Krawczyk W. — jedna porcja”, wpisane w niedzielę wieczorem. Kucharka nie starła tej tablicy. Mówi, że skończyła się gąbka.',
  },
  {
    id: 'poi_mine_wagonik14',
    title: 'Wagonik nr 14',
    region: 'osada_szyb_7',
    interiorId: 'kopalnia_s47',
    x: 2868,
    z: -2804.2,
    accessibleAtWater: 3,
    category: 'ruin',
    inspectionText:
      'Stoi na kozłach z kartką „do kasacji”, choć koła ma nowe, poza trzecim zestawem ze spłaszczoną obręczą. Uchwyt lampy jest pusty, a gwinty świecą świeżym metalem. Kolebę wymyto, lecz pod rzędem nitów, gdzie nie sięga szczotka, zaschło coś brunatnego. Do dna przywarła nitka granatowej wełny.',
  },
  {
    id: 'poi_mine_rurociag',
    title: 'Zawór bez numeru',
    region: 'osada_szyb_7',
    interiorId: 'kopalnia_s47',
    x: 1768.5,
    z: -3696,
    accessibleAtWater: 3,
    category: 'sign',
    inspectionText:
      'Na planach rurociąg kończy się na tej ścianie, a w rzeczywistości biegnie dalej, za pancerne drzwi z cyframi 04. Rura jest ciepła i drży równym, powolnym taktem. Gdy przyłożyć do niej ucho, słychać nie wodę, lecz wiele głosów naraz, jak w poczekalni dworca tuż przed zapowiedzią.',
  },
];

// ─────────────────────────────────────────────────────────────────────────────
//  4 minigry
// ─────────────────────────────────────────────────────────────────────────────

export const MINE_MINIGAMES: MinigameStationDef[] = [
  {
    id: 'mg_mine_telegraf',
    kind: 'morse',
    title: 'Telegraf dyspozytorski',
    subtitle: 'Klucz alarmowy linii podziemnej S-47',
    region: 'osada_szyb_7',
    interiorId: 'kopalnia_s47',
    x: 9.4,
    z: -596,
    accessibleAtWater: 3,
    morseCode: 'SZYB',
    clueText:
      'Na pulpicie leży instrukcja z 1958 roku: „W razie wątpliwości nadać miejsce zdarzenia, jednym słowem”. Obok ktoś dopisał: „Czwórka to nie miejsce, tylko kłamstwo. Nadaj samo słowo”.',
    rewardXp: 190,
    rewardSalt: 55,
    rewardAmmo: 5,
    rewardTitle: 'Taśma z rejestratora ruchu',
    rewardLore:
      'Aparat odstukał potwierdzenie i wypluł pasek papieru z zapisem zwrotnic. O 03:29 ktoś przestawił Rozjazd Pierwszy z Hali Pomp na Szyb nr 4, ręcznie, dźwignią. Pod wałkiem leżały flary, odłożone tu na czarną godzinę.',
  },
  {
    id: 'mg_mine_sejf_dynamit',
    kind: 'safe_dial',
    title: 'Kasa na zapalniki',
    subtitle: 'Pancerna szafka strzałowego',
    region: 'osada_szyb_7',
    interiorId: 'kopalnia_s47',
    x: -850,
    z: -1207.4,
    accessibleAtWater: 3,
    safeCombination: [9, 11, 87],
    clueText:
      'Kret zmienił szyfr nazajutrz po śmierci mierniczego, żeby pamiętać. Dzień, miesiąc i dwie ostatnie cyfry roku z protokołu.',
    rewardXp: 200,
    rewardSalt: 60,
    rewardAmmo: 8,
    rewardTitle: 'Zapas strzałowego',
    rewardLore:
      'W kasie, obok równo ułożonych zapalników, leżała papierowa torebka z jedną pustą przegródką. Kret opisał ją czerwonym ołówkiem: „Nie ja”. Resztę szuflady zajmowały flary i woreczek Pyłu Solnego.',
  },
  {
    id: 'mg_mine_sejf_lab',
    kind: 'safe_dial',
    title: 'Chłodnia próbek specjalnych',
    subtitle: 'Zamek szyfrowy Laboratorium Rdzeni',
    region: 'osada_szyb_7',
    interiorId: 'kopalnia_s47',
    x: 2992,
    z: -4729.4,
    accessibleAtWater: 3,
    safeCombination: [4, 62, 11],
    clueText:
      'Laborant nie ufał pamięci i zostawił na drzwiczkach trzy słowa: „Odbiorca. Rok. Ilu”. Numer obiektu, rok zamknięcia grodzi, liczba nazwisk na betonie.',
    rewardXp: 220,
    rewardSalt: 75,
    rewardAmmo: 6,
    rewardTitle: 'Rdzeń z Chodnika Jedenastu',
    rewardLore:
      'Na wacie leży mleczny walec soli, opisany „J-11/62, nie odtwarzać”. Kiedy wziąłem go do ręki, poczułem w palcach pięć drgnień i przerwę. Pod spodem laboranci ukryli odważony Pył Solny, pewnie na sprzedaż.',
  },
  {
    id: 'mg_mine_sejf_skarbiec',
    kind: 'safe_dial',
    title: 'Sejf Mierniczego',
    subtitle: 'Prywatna kasa Wiktora Krawczyka, km 5,3',
    region: 'osada_szyb_7',
    interiorId: 'kopalnia_s47',
    x: 10,
    z: -5359.4,
    accessibleAtWater: 3,
    safeCombination: [3, 5, 12],
    clueText:
      'Kartka na drzwiczkach jest świeża, pisana drżącą ręką starego człowieka: „Godzina. Minuta, kiedy zaczęli mówić. Minuta, kiedy przestali”. Pierwsze dwie są na pudełku taśmy, trzecia na zegarku.',
    rewardXp: 260,
    rewardSalt: 90,
    rewardAmmo: 8,
    rewardTitle: 'Prawdziwy plan S-47',
    rewardLore:
      'W sejfie leżał plan całej kopalni, z komorą, której nie ma w żadnym urzędzie, i dwoma biletami kolejowymi do Kołobrzegu na dwudziestego listopada. Bilety odłożyłem na wierzch. Trzeba je będzie zawieźć Jadwidze.',
  },
];

// ─────────────────────────────────────────────────────────────────────────────
//  7 zeznań
// ─────────────────────────────────────────────────────────────────────────────

export const MINE_TESTIMONIES: TestimonyDef[] = [
  {
    id: 'mine_test_1',
    title: 'Dwie godziny przed zmianą',
    personName: 'inż. Wiktor Krawczyk',
    year: '1987',
    cluePair: ['art_mine_zegarek', 'echo_mine_szyb4'],
    summary:
      'Zegarek stanął o 03:12, a w Szybie nr 4 słychać tylko jednego żywego człowieka. Wiktor trafił nad kratę już martwy.',
    fullText:
      'Zegarek: woda w kopercie, szkło wgniecione do środka, trzecia dwanaście. Echo szybu: hamulec, zgrzyt kraty, szelest mokrego płótna i ani jednego krzyku. Człowiek, który spada, krzyczy. Człowiek, którego się zrzuca, milczy, a „o szóstej go znajdą” mówi ten, kto wraca na górę.',
    hint: 'Zegarek zaczepiony o kratę i echo z Szybu Wentylacyjnego nr 4.',
  },
  {
    id: 'mine_test_2',
    title: 'Wagonik nr 14 jedzie bez lampy',
    personName: 'dr Wanda Lis i nocny dyspozytor',
    year: '1987',
    cluePair: ['art_mine_karta', 'echo_mine_pompy'],
    summary:
      'Czyste płuca, mokre ubranie i stukot płaskiego koła prowadzą do Hali Pomp. Tam zginął Wiktor i stamtąd wywiozła go czternastka ze zdjętą lampą.',
    fullText:
      'Karta oględzin: ani ziarnka pyłu w oskrzelach, solanka techniczna w ubraniu, plamy opadowe człowieka skulonego w metalowym naczyniu. Echo pomp: ciężar wleczony po posadzce, brzęk odkręcanej lampy, wąż i trzeci zestaw kół z płaskim miejscem. Morderca zgasił światło, żeby dyspozytor zobaczył na tablicy pusty tor.',
    hint: 'Trzeci egzemplarz karty z Punktu Opatrunkowego i echo Hali Pomp Głównych.',
  },
  {
    id: 'mine_test_3',
    title: 'Krew sztygara',
    personName: 'Walenty Zięba',
    year: '1987',
    cluePair: ['art_mine_klucz', 'echo_mine_wylom'],
    summary:
      'Krew na kluczu należy do samego Zięby. Skaleczył się trzy dni wcześniej, gdy z Wiktorem otwierali Stare Zroby, i milczał, bo dał przyjacielowi słowo.',
    fullText:
      'Klucz: grupa zero, pod krwią beton, a posadzka dookoła wypłukana tak, żeby rzucał się w oczy. Echo wyłomu: „Pokaż rękę, Walek” i żart o goleniu. Ktoś podrzucił narzędzie z zamkniętej szafki. Zięba wolał uchodzić za mordercę, niż zdradzić, że za grodzią jest dziesięć lamp i jedenaście nazwisk.',
    hint: 'Klucz podrzucony w Hali Pomp i echo dwóch przyjaciół w Starych Zrobach 1962.',
  },
  {
    id: 'mine_test_4',
    title: 'Jedenaście nazwisk',
    personName: 'Załoga Chodnika Jedenastu',
    year: '1962',
    cluePair: ['art_mine_rozkaz_1962', 'echo_mine_grodz'],
    summary:
      'W 1962 roku nie było zawału. Borowski kazał zabetonować jedenastu żywych górników, żeby nikt nie opowiedział o solance w studniach doliny.',
    fullText:
      'Rozkaz: „betonować niezwłocznie, bez względu na sygnały”, podpis i liczba 11. Echo grodzi: pięć uderzeń, przerwa i dwa krótkie w odpowiedzi, zanim ktoś kazał lać dalej. Wdowom zaniesiono bukiety, a gazecie notatkę o sile wyższej. Beton miał osiem godzin, żeby stwardnieć, a dyrektor dwadzieścia pięć lat.',
    hint: 'Maszynopis odkuty z Bramy Zawału 1962 i pukanie, które wciąż w niej słychać.',
  },
  {
    id: 'mine_test_5',
    title: 'Córka lisa, kupiec soli',
    personName: 'dr Wanda Lis i dyrektor Zenon Borowski',
    year: '1987',
    cluePair: ['art_mine_grafik', 'echo_mine_lab'],
    summary:
      'Lekarka jest córką Antoniego Lisa z Chodnika Jedenastu. Sfałszowała grafik, żeby zwabić Borowskiego pod ziemię, bo znalazła kwity na rdzenie sprzedawane Obiektowi 04.',
    fullText:
      'Grafik: dwa nazwiska wyskrobane żyletką, a na ich miejscu równe pismo recepty. Echo laboratorium: skrzynie na sobotę, numer 0447, „imię ojca Antoni” i „coś, co zamyka chodniki”. Ona szła po jedno słowo prawdy, on po kwity z ładunkiem pod płaszczem. Każde z nich myślało, że to ono zastawia pułapkę.',
    hint: 'Poprawiony grafik z Dyspozytorni i rozmowa telefoniczna w Laboratorium Rdzeni.',
  },
  {
    id: 'mine_test_6',
    title: 'Trzecia zero pięć',
    personName: 'Wiktor Krawczyk, Wanda Lis, Zenon Borowski, Kazimierz Wrona',
    year: '1987',
    cluePair: ['art_mine_tasma', 'echo_mine_przebicie'],
    summary:
      'Borowski odpalił drugi ładunek, żeby zasypać Wandę i Wiktora. Wiktor zginął od fali uderzeniowej, a Wandę wyniósł kanałem Kazimierz Wrona, jedenasty z zamurowanych.',
    fullText:
      'Taśma: trzy głosy w Hali Pomp, prośba „wracamy do domu” i huk o 03:12. Echo Przebicia: chude ręce, słodka woda ze stropu, „Antek mówił, że masz jego nos”. Lamp było dziesięć, bo jedenasta świeciła po kanałach przez dwadzieścia pięć lat. To Kazimierz zaniósł magnetofon do Skarbca i czekał, aż ktoś dojedzie do końca toru.',
    hint: 'Szpula z biurka w Skarbcu Mierniczego i echo z Komory Przebicia na poziomie -120 m.',
  },
  {
    id: 'mine_test_7',
    title: 'Świadek ze szczytu 1015 m',
    personName: 'inż. Wiktor Krawczyk i dr Wanda Lis',
    year: '1987',
    cluePair: ['art_mine_ksiega_schroniska', 'echo_mine_wieza_0240'],
    summary:
      'Pięć godzin przed śmiercią Wiktor spotkał się z Wandą w schronisku na Górze Solnej. O 02:40 zobaczył z wieży wołgę Borowskiego bez świateł i zbiegł do kopalni, żeby ostrzec lekarkę.',
    fullText:
      'Księga: Jan Morski i W.L., dwie herbaty, szkic wycieku, który trwa od 1962 roku. Echo wieży: dym z Szybu nr 4, czarny wóz na A-47, zgaszone reflektory i jedno imię wypowiedziane głośno. Wanda i Borowski umówili się w tajemnicy przed całym światem, a świat siedział tysiąc metrów wyżej z lornetką. Wiktor nie trafił do Hali Pomp przypadkiem. Zszedł tam szybikiem ratunkowym, świadomie, po człowieka.',
    hint: 'Księga meldunkowa w Schronisku PTTK „Pod Solnym Szczytem” i echo przy Wieży Obserwacyjnej na Górze Solnej.',
  },
];

// ─────────────────────────────────────────────────────────────────────────────
//  4 zadania poboczne
// ─────────────────────────────────────────────────────────────────────────────

export const MINE_SIDE_QUESTS: SideQuestDef[] = [
  {
    id: 'quest_mine_kolobrzeg',
    title: 'Dwa bilety do Kołobrzegu',
    giverNpc: 'jadwiga',
    region: 'osada_szyb_7',
    description:
      'Jadwiga Krawczyk dostała po mężu obrączkę, scyzoryk i puste okładki. Odszukaj zegarek, którego nie wpisano do protokołu, i strony, które Wiktor wyrwał z notatnika i ukrył w Stołówce Górniczej.',
    requiredClues: ['art_mine_zegarek', 'art_mine_strony'],
    completionText:
      'Jadwiga położyła zegarek tarczą do dołu, a list przeczytała na stojąco, przy oknie. Potem spytała, czy w listopadzie nad morzem bardzo wieje. Pojedzie sama i weźmie dla niego miejsce przy oknie.',
  },
  {
    id: 'quest_mine_dwa_ladunki',
    title: 'Rachunek strzałowego',
    giverNpc: 'kret',
    region: 'osada_szyb_7',
    description:
      'Alojzy Kret przez osiemnaście lat nie pomylił się o gram, a teraz ma w książce o jeden ładunek za mało. Porównaj jego zapis z tym, co zapamiętała Hala Pomp Głównych.',
    requiredClues: ['art_mine_ksiega', 'echo_mine_pompy'],
    completionText:
      'Kret wysłuchał opisu do końca, zdjął hełm i postawił go na skrzyni. W książce, pod starą parafką, stoi teraz drugi wpis: „3:12, Hala Pomp, strzelał kto inny”. Ręka mu nie zadrżała.',
  },
  {
    id: 'quest_mine_studnie',
    title: 'Co paruje w jedną noc',
    giverNpc: 'zieba',
    region: 'osada_szyb_7',
    description:
      'Zięba chce wiedzieć, dlaczego naprawdę zginął Romek Dudek, z którym zamienił się na szychtę. Odsłuchaj laboranta w Komorze Solankowej Zachód i znajdź rejestr, w którym sól z Chodnika Jedenastu ma swoją cenę.',
    requiredClues: ['echo_mine_solanka', 'art_mine_rejestr'],
    completionText:
      'Sztygar dwa razy przeczytał cenę przy próbce „pukanie, pięć i przerwa”. Powiedział, że to najdroższa szychta, z jaką się kiedykolwiek zamienił, i poszedł do remizy zapalić świeczkę Romkowi.',
  },
  {
    id: 'quest_mine_lampa',
    title: 'Ciemne jest tylko niezapalone',
    giverNpc: 'kazimierz',
    region: 'osada_szyb_7',
    description:
      'Kazimierz Wrona pilnuje dziesięciu lamp i nie chce, żeby zostały w ciemności. Weź karbidówkę Antoniego Lisa ze Starych Zrobów i wysłuchaj przy Bramie 1962, co Antoni kazał powtórzyć małej.',
    requiredClues: ['art_mine_lampa', 'echo_mine_grodz'],
    completionText:
      'Wanda napełniła lampę karbidem jak zawodowy górnik, choć nikt jej tego nie uczył. Płomień zaskoczył za drugim razem. Postawiła go w oknie ambulatorium, w którym nie ma okna, tylko namalowana na ścianie rama.',
  },
];

// ─────────────────────────────────────────────────────────────────────────────
//  Monologi
// ─────────────────────────────────────────────────────────────────────────────

export const MINE_MONOLOGUES: Record<string, string> = {
  autostrada_solna:
    'Dwupasmówka z betonowych płyt, równa jak stół, a na niej ani jednego drogowskazu. Taką drogę buduje się dla czołgów albo dla czegoś, co wozi się nocą. Opony grają na spojeniach w stałym rytmie: pięć stuknięć i przerwa.',
  osada_szyb_7:
    'Osada Szyb-7 ma remizę, sklep i kopalniany komin, za to na żadnej mapie hydrologicznej nie ma jej wcale. Sól leży na parapetach jak pierwszy śnieg. Ludzie zdejmują przede mną czapki i patrzą na buty, żeby sprawdzić, czy jestem od dyrektora.',
  kopalnia_s47:
    'Klatka stanęła i zgasł szum świata. Przede mną tor, który według tablicy ciągnie się ponad pięć kilometrów prosto na północ, i powietrze tak suche, że słychać mrugnięcie. Gdzieś w tej bieli Wiktor Krawczyk umarł dwie godziny przed swoją zmianą.',
  mine_test_1:
    'Trzecia dwanaście. O tej porze szyb wentylacyjny odwiedzają tylko przeciąg i ktoś, kto ma coś do ukrycia. Krawczyk nie spadł, bo martwi nie spadają. Martwych się przywozi.',
  mine_test_2:
    'Wagonik ze zgaszoną lampą, tysiąc siedemset metrów po ciemku, z człowiekiem skulonym jak dziecko. Ten, kto prowadził, znał każdy rozjazd na pamięć. I wiedział, że dyspozytor uwierzy tablicy, a nie własnym uszom.',
  mine_test_3:
    'Szukałem zabójcy, a znalazłem przyjaciela, który przez tydzień pozwalał nazywać się mordercą. Zięba krył umarłego. W tej dolinie wierność ma zwykle takie właśnie zabandażowane ręce.',
  mine_test_4:
    'Dotknąłem betonu i cofnąłem dłoń, bo był ciepły. Jedenaście nazwisk, same ptaki i jeden lis, wymurowane w ścianie, żeby nie wyfrunęły. Przypomniała mi się urna matki: tu też ktoś policzył ludzi i zaokrąglił do zera.',
  mine_test_5:
    'Myślałem, że doktor Lis pomaga mi z odwagi. Pomagała mi z poczucia winy, od której nie ma maści. A na drugim końcu drutu znowu odzywa się Obiekt 04, spokojny i cierpliwy, jakby kupował u nas milczenie na tony.',
  mine_test_6:
    'Taśma się skończyła, a ja wciąż słyszę, jak woda kapie z rur. Wiktor wszedł między dwoje ludzi z podniesionymi rękami i poprosił, żeby wrócili do domu. Jedenasty z umarłych zaniósł jego głos na koniec toru. Teraz moja kolej, żeby odwieźć go na górę.',
  mine_test_7:
    'Stąd widać wszystko: szosę, bramę, dym nad Czwórką. Krawczyk mógł zostać przy piecu, dopić herbatę i rano być świadkiem. Zamiast tego policzył minuty i pobiegł w dół. Dwie szklanki w schronisku wciąż stoją niedomyte, jedna obok drugiej.',
};

// ─────────────────────────────────────────────────────────────────────────────
//  5 punktów zadumy
// ─────────────────────────────────────────────────────────────────────────────

export const MINE_CONTEMPLATION_SPOTS: ContemplationSpotDef[] = [
  {
    id: 'zaduma_mine_szczyt',
    title: 'Szczyt Góry Solnej, 1015 m n.p.m.',
    subtitle: 'Cała dolina, dwa kilometry autostrady i komin S-47',
    region: 'osada_szyb_7',
    x: -1250,
    z: -2530,
    accessibleAtWater: 3,
    placeReflection:
      'Z tysiąca metrów dolina mieści się w dłoni: rozlewisko jak wylany atrament, dwa kilometry autostrady jak kreska od linijki i kopalniany komin, mniejszy od zapałki. Ludzi stąd nie widać, widać tylko ich światła. Pod tą bielą, głębiej niż sięga cień góry, biegną chodniki S-47, a ja pierwszy raz widzę z góry to, co przez tyle lat oglądano wyłącznie od spodu.',
  },
  {
    id: 'zaduma_mine_osada',
    title: 'Ławka przed remizą Osady Szyb-7',
    subtitle: 'Widok na wieżę szybową i ostatnie domy przed bielą',
    region: 'osada_szyb_7',
    x: -6,
    z: -2435,
    accessibleAtWater: 3,
    placeReflection:
      'Koło na wieży szybowej obraca się powoli, choć nikt teraz nie zjeżdża. W oknach zapalają się lampy, jedna po drugiej, i w każdej kuchni ktoś odsuwa krzesło, liczy talerze i sprawdza, czy zgadza się liczba.',
  },
  {
    id: 'zaduma_mine_stolowka',
    title: 'Środek Stołówki Górniczej',
    subtitle: 'Czterdzieści pustych miejsc i jeden kompot',
    region: 'osada_szyb_7',
    interiorId: 'kopalnia_s47',
    x: 2260,
    z: -2420,
    accessibleAtWater: 3,
    placeReflection:
      'Aluminiowe łyżki leżą równo, trzonkami do siebie, jak ludzie śpiący w baraku. Pachnie kaszą i mokrym drelichem. Ktoś przykrył spodkiem szklankę kompotu, bo kolega miał zaraz wrócić, i nikt nie ma odwagi zdjąć tego spodka.',
  },
  {
    id: 'zaduma_mine_zroby',
    title: 'Dziesięć lamp w Starych Zrobach',
    subtitle: 'Miejsce, w którym Kazimierz siada wieczorem',
    region: 'osada_szyb_7',
    interiorId: 'kopalnia_s47',
    x: -2540,
    z: -4308,
    accessibleAtWater: 3,
    placeReflection:
      'Dziesięć karbidówek stoi pod ścianą, wypucowanych na niedzielę. Siadam w odcisku, który przez dwadzieścia pięć lat zrobił w soli jeden człowiek. Można by pomyśleć, że czekał na ratunek, ale on po prostu dotrzymywał kolegom towarzystwa.',
  },
  {
    id: 'zaduma_mine_przebicie',
    title: 'Kryształy na poziomie -120 m',
    subtitle: 'Najgłębsza cisza w dolinie',
    region: 'osada_szyb_7',
    interiorId: 'kopalnia_s47',
    x: 0,
    z: -4590,
    accessibleAtWater: 3,
    placeReflection:
      'Kryształy wyższe od domów rosną tu po milimetrze na stulecie, więc cała nasza sprawa, z paktem, zaporą i dwoma zamurowanymi pokoleniami, nie zdążyła ich pogrubić nawet o włos. Gaszę lampę. Światło zostaje w soli jeszcze przez jeden oddech.',
  },
];
