import type { InteriorId } from '../types/game';

export interface TunnelSegment {
  /** Oś korytarza: pozioma (X) lub pionowa (Z) — proste, czyste połączenia bez dziur w kolizjach. */
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  width: number;  // szerokość korytarza (np. 3.8–6.0 m)
  height: number; // wysokość sklepienia/stropu (np. 3.6–5.5 m)
  label?: string; // opcjonalna nazwa sektora na mapie
}

export interface TunnelChamber {
  x: number; // środek komory
  z: number;
  w: number; // rozmiar X
  d: number; // rozmiar Z
  height: number;
  label: string;
  kind:
    | 'junction'
    | 'generator'
    | 'flooded'
    | 'salt_cavern'
    | 'isolation'
    | 'metro_node'
    | 'ossuary'
    | 'crystal_vault';
}

export interface TunnelSign {
  x: number;
  z: number;
  ry: number;
  lines: string[];
}

export interface InteriorBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface LabyrinthSpec {
  interiorId: InteriorId;
  /** Pozycja portalu w północnej ścianie oryginalnej hali (z = -def.depth/2). */
  portalX: number;
  portalZ: number;
  portalWidth: number;
  portalLabel: string;
  theme: 'metro' | 'mine' | 'crypt' | 'bunker';
  segments: TunnelSegment[];
  chambers: TunnelChamber[];
  signs: TunnelSign[];
  /** Pełne granice ruchu gracza (obejmujące oryginalną halę + cały labirynt). */
  bounds: InteriorBounds;
}

/** Zwraca łączną długość osi wszystkich korytarzy w danym labiryncie (w metrach). */
export function computeLabyrinthLength(spec: LabyrinthSpec): number {
  let total = 0;
  for (const s of spec.segments) {
    total += Math.hypot(s.x1 - s.x0, s.z1 - s.z0);
  }
  return Math.round(total);
}

export const INTERIOR_LABYRINTHS: Partial<Record<InteriorId, LabyrinthSpec>> = {
  // ───────────────────────────────────────────────────────────────────────────
  // 1. PODZIEMNE MIASTO „SOLNIK-BIS” / METRO M-47 (~1038 m korytarzy)
  //    Istniejąca hala: 120×110 m, ściana północna z = -55
  // ───────────────────────────────────────────────────────────────────────────
  podziemne_miasto: {
    interiorId: 'podziemne_miasto',
    portalX: 0,
    portalZ: -55,
    portalWidth: 6.0,
    portalLabel: 'TUNEL PÓŁNOCNY · SEKTORY A / B / C',
    theme: 'metro',
    bounds: { minX: -128, maxX: 128, minZ: -222, maxZ: 54 },
    chambers: [
      {
        x: 0,
        z: -95,
        w: 14,
        d: 14,
        height: 6.2,
        label: 'Węzeł M-47',
        kind: 'metro_node',
      },
      {
        x: 0,
        z: -148,
        w: 16,
        d: 14,
        height: 6.8,
        label: 'Galeria nad Szybem',
        kind: 'junction',
      },
      {
        x: 0,
        z: -205,
        w: 24,
        d: 24,
        height: 8.6,
        label: 'Głęboki Krąg Solny',
        kind: 'salt_cavern',
      },
      {
        x: -88,
        z: -135,
        w: 16,
        d: 14,
        height: 5.8,
        label: 'Sektor A — Zbiornik Odwadniający 1947',
        kind: 'flooded',
      },
      {
        x: -95,
        z: -190,
        w: 12,
        d: 12,
        height: 5.4,
        label: 'Sektor A — Komora Zasuwy Północnej',
        kind: 'flooded',
      },
      {
        x: 88,
        z: -145,
        w: 16,
        d: 14,
        height: 6.4,
        label: 'Sektor B — Agregatownia M-47',
        kind: 'generator',
      },
      {
        x: 95,
        z: -190,
        w: 12,
        d: 12,
        height: 5.4,
        label: 'Sektor B — Stacja Transformatorowa',
        kind: 'generator',
      },
    ],
    segments: [
      // Główna arteria północna (Sektor C)
      { x0: 0, z0: -55, x1: 0, z1: -95, width: 6.0, height: 5.0, label: 'Arteria M-47 Południe' },
      { x0: 0, z0: -95, x1: 0, z1: -148, width: 5.4, height: 4.8, label: 'Arteria M-47 Środek' },
      { x0: 0, z0: -148, x1: 0, z1: -205, width: 5.4, height: 5.2, label: 'Zejście do Kręgu Solnego' },

      // Łącznik północny między sektorami A, C i B (z = -180)
      { x0: -95, z0: -180, x1: 95, z1: -180, width: 4.4, height: 4.2, label: 'Łącznik Północny A–C–B' },

      // Sektor A — Kanały Odwadniające 1947 (Zachód)
      { x0: 0, z0: -95, x1: -88, z1: -95, width: 4.6, height: 4.4, label: 'Sektor A — Kolektor 1947' },
      { x0: -88, z0: -95, x1: -88, z1: -135, width: 4.4, height: 4.2, label: 'Kanał Zbiorczy A-1' },
      { x0: -44, z0: -95, x1: -44, z1: -148, width: 4.2, height: 4.0, label: 'Korytarz Rewizyjny A-2' },
      { x0: -44, z0: -148, x1: 0, z1: -148, width: 4.4, height: 4.2, label: 'Przejście Galeryjne Zach.' },
      { x0: -88, z0: -135, x1: -88, z1: -180, width: 4.2, height: 4.0, label: 'Kanał Północny A-3' },
      { x0: -95, z0: -180, x1: -95, z1: -190, width: 4.2, height: 4.0, label: 'Dojście do Zasuwy Półn.' },
      { x0: -88, z0: -135, x1: -114, z1: -135, width: 4.0, height: 3.9, label: 'Zawalony Wylot Drenażu' },
      { x0: -44, z0: -95, x1: -44, z1: -74, width: 3.8, height: 3.8, label: 'Stary Szyb Pomiarowy' },

      // Sektor B — Korytarze Techniczne M-47 (Wschód)
      { x0: 0, z0: -95, x1: 88, z1: -95, width: 4.6, height: 4.4, label: 'Sektor B — Trakt Techniczny' },
      { x0: 88, z0: -95, x1: 88, z1: -145, width: 4.4, height: 4.2, label: 'Dojście do Agregatowni B-1' },
      { x0: 44, z0: -95, x1: 44, z1: -148, width: 4.2, height: 4.0, label: 'Kanał Kablowy B-2' },
      { x0: 0, z0: -148, x1: 88, z1: -148, width: 4.4, height: 4.2, label: 'Przekop Zasilania B-3' },
      { x0: 88, z0: -145, x1: 88, z1: -180, width: 4.2, height: 4.0, label: 'Korytarz Chłodzenia B-4' },
      { x0: 95, z0: -180, x1: 95, z1: -190, width: 4.2, height: 4.0, label: 'Wejście do Transformatorni' },
      { x0: 88, z0: -145, x1: 114, z1: -145, width: 4.0, height: 3.9, label: 'Czerpnia Powietrza B-5' },
      { x0: 44, z0: -95, x1: 44, z1: -74, width: 3.8, height: 3.8, label: 'Rozdzielnia Awaryjna' },
    ],
    signs: [
      { x: 0, z: -60, ry: 0, lines: ['TUNEL PÓŁNOCNY M-47', '▲ WĘZEŁ M-47 · SEKTORY A / B / C'] },
      { x: 0, z: -60, ry: Math.PI, lines: ['▼ WYJŚCIE M-47', 'STACJA SOLNIK-CENTRALNA'] },
      { x: 0, z: -88.4, ry: 0, lines: ['WĘZEŁ M-47', '◄ SEKTOR A   ▲ GALERIA   SEKTOR B ►'] },
      { x: 0, z: -101.6, ry: Math.PI, lines: ['▼ POWRÓT DO METRA M-47', 'HALA DYSPOZYTORNI'] },
      { x: -10, z: -95, ry: Math.PI / 2, lines: ['◄ SEKTOR A', 'KANAŁY ODWADNIAJĄCE 1947'] },
      { x: 10, z: -95, ry: -Math.PI / 2, lines: ['SEKTOR B ►', 'KORYTARZE TECHNICZNE · AGREGATOWNIA'] },
      { x: -44, z: -95, ry: 0, lines: ['SKRZYŻOWANIE A-2', '◄ ZBIORNIK 1947   ▲ GALERIA'] },
      { x: 44, z: -95, ry: 0, lines: ['SKRZYŻOWANIE B-2', '▲ GALERIA   AGREGATOWNIA ►'] },
      { x: 0, z: -141.4, ry: 0, lines: ['GALERIA NAD SZYBEM', '▲ GŁĘBOKI KRĄG SOLNY'] },
      { x: 0, z: -154.6, ry: Math.PI, lines: ['▼ WĘZEŁ M-47 · WYJŚCIE', '◄ SEKTOR B   SEKTOR A ►'] },
      { x: 0, z: -177.5, ry: 0, lines: ['ŁĄCZNIK PÓŁNOCNY A–C–B', '▲ GŁĘBOKI KRĄG SOLNY (25 m)'] },
      { x: -88, z: -127.6, ry: 0, lines: ['ZBIORNIK ODWADNIAJĄCY 1947', 'UWAGA: PŁYTKA SOLANKA'] },
      { x: -95, z: -183.6, ry: 0, lines: ['KOMORA ZASUWY PÓŁNOCNEJ', 'SEKTOR A · POZIOM -38 m'] },
      { x: 88, z: -137.6, ry: 0, lines: ['AGREGATOWNIA M-47', 'ZASILANIE AWARYJNE 380V'] },
      { x: 95, z: -183.6, ry: 0, lines: ['STACJA TRANSFORMATOROWA B-3', 'WYSOKIE NAPIĘCIE'] },
      { x: 0, z: -192.6, ry: 0, lines: ['GŁĘBOKI KRĄG SOLNY', 'STREFA CISZY · POZIOM -47 m'] },
    ],
  },

  // ───────────────────────────────────────────────────────────────────────────
  // 2. SZACHT SOLNY (~470 m chodników górniczych)
  //    Istniejąca hala: 24×24 m, ściana północna z = -12
  // ───────────────────────────────────────────────────────────────────────────
  szacht_solny: {
    interiorId: 'szacht_solny',
    portalX: 0,
    portalZ: -12,
    portalWidth: 4.2,
    portalLabel: 'CHODNIK WYDOBYWCZY · POZIOM -40 m',
    theme: 'mine',
    bounds: { minX: -70, maxX: 70, minZ: -120, maxZ: 11.2 },
    chambers: [
      {
        x: 0,
        z: -40,
        w: 10,
        d: 10,
        height: 4.8,
        label: 'Rozjazd Szybowy',
        kind: 'junction',
      },
      {
        x: -56,
        z: -68,
        w: 12,
        d: 12,
        height: 4.8,
        label: 'Przodek Zachodni 1947',
        kind: 'salt_cavern',
      },
      {
        x: 56,
        z: -68,
        w: 12,
        d: 12,
        height: 5.2,
        label: 'Szyb Wentylacyjny Wschodni',
        kind: 'junction',
      },
      {
        x: 0,
        z: -108,
        w: 18,
        d: 16,
        height: 7.4,
        label: 'Komora Wielkich Kryształów (-40 m)',
        kind: 'crystal_vault',
      },
    ],
    segments: [
      // Chodnik wejściowy do rozjazdu
      { x0: 0, z0: -12, x1: 0, z1: -40, width: 4.2, height: 4.0, label: 'Chodnik Główny' },

      // Pętla zachodnia do Przodka (-56, -68)
      { x0: 0, z0: -40, x1: -56, z1: -40, width: 4.0, height: 3.8, label: 'Chodnik Zachodni I' },
      { x0: -56, z0: -40, x1: -56, z1: -68, width: 4.0, height: 3.8, label: 'Podejście do Przodka' },
      { x0: -28, z0: -40, x1: -28, z1: -68, width: 3.8, height: 3.8, label: 'Przekop Solny Zach.' },
      { x0: -56, z0: -68, x1: -28, z1: -68, width: 3.8, height: 3.8, label: 'Chodnik Powrotny Zach.' },
      { x0: -56, z0: -68, x1: -56, z1: -92, width: 3.8, height: 3.8, label: 'Ślepy Przodek Północny' },

      // Pętla wschodnia do Szybu Wentylacyjnego (56, -68)
      { x0: 0, z0: -40, x1: 56, z1: -40, width: 4.0, height: 3.8, label: 'Chodnik Wschodni I' },
      { x0: 56, z0: -40, x1: 56, z1: -68, width: 4.0, height: 3.8, label: 'Chodnik Wentylacyjny' },
      { x0: 28, z0: -40, x1: 28, z1: -68, width: 3.8, height: 3.8, label: 'Przekop Solny Wsch.' },
      { x0: 28, z0: -68, x1: 56, z1: -68, width: 3.8, height: 3.8, label: 'Chodnik Powrotny Wsch.' },
      { x0: 56, z0: -68, x1: 56, z1: -92, width: 3.8, height: 3.8, label: 'Zawalony Chodnik Wsch.' },

      // Kręte podejście północne do Komory Wielkich Kryształów (0, -108)
      { x0: -28, z0: -68, x1: -28, z1: -86, width: 4.0, height: 4.0, label: 'Korytarz Kryształowy Zach.' },
      { x0: 28, z0: -68, x1: 28, z1: -86, width: 4.0, height: 4.0, label: 'Korytarz Kryształowy Wsch.' },
      { x0: -28, z0: -86, x1: 28, z1: -86, width: 4.0, height: 4.0, label: 'Galeria Żyły Solnej' },
      { x0: 0, z0: -86, x1: 0, z1: -108, width: 4.4, height: 4.6, label: 'Wejście do Komory Kryształów' },
    ],
    signs: [
      { x: 0, z: -17, ry: 0, lines: ['POZIOM -40 m · WYROBISKA', '▲ ROZJAZD SZYBOWY'] },
      { x: 0, z: -17, ry: Math.PI, lines: ['▼ KLATKA SZYBOWA · WYJŚCIE'] },
      { x: 0, z: -35.4, ry: 0, lines: ['ROZJAZD SZYBOWY', '◄ PRZODEK ZACH.   WENTYLACJA ►'] },
      { x: -28, z: -40, ry: 0, lines: ['PRZEKOP ZACHODNI', '▲ KOMORA KRYSZTAŁÓW (-40 m)'] },
      { x: 28, z: -40, ry: 0, lines: ['PRZEKOP WSCHODNI', '▲ KOMORA KRYSZTAŁÓW (-40 m)'] },
      { x: -56, z: -61.6, ry: 0, lines: ['PRZODEK ZACHODNI 1947', 'UWAGA: LUŹNA SKAŁA'] },
      { x: 56, z: -61.6, ry: 0, lines: ['SZYB WENTYLACYJNY WSCH.', 'CIĄG POWIETRZA +4 m/s'] },
      { x: 0, z: -84, ry: 0, lines: ['GALERIA ŻYŁY SOLNEJ', '▲ KOMORA WIELKICH KRYSZTAŁÓW'] },
      { x: 0, z: -99.6, ry: 0, lines: ['KOMORA WIELKICH KRYSZTAŁÓW', 'POZIOM -40 m · STARY POKŁAD'] },
    ],
  },

  // ───────────────────────────────────────────────────────────────────────────
  // 3. KRYPTA KATEDRY SOLNEJ (~398 m katakumb)
  //    Istniejąca krypta: 24×26 m, ściana północna z = -13
  // ───────────────────────────────────────────────────────────────────────────
  krypta_katedry: {
    interiorId: 'krypta_katedry',
    portalX: 0,
    portalZ: -13,
    portalWidth: 3.8,
    portalLabel: 'KATAKUMBY IMION · 1947',
    theme: 'crypt',
    bounds: { minX: -60, maxX: 60, minZ: -106, maxZ: 12.2 },
    chambers: [
      {
        x: 0,
        z: -35,
        w: 10,
        d: 10,
        height: 5.2,
        label: 'Skrzyżowanie Transeptu',
        kind: 'junction',
      },
      {
        x: -48,
        z: -55,
        w: 12,
        d: 12,
        height: 5.4,
        label: 'Kaplica Zachodnia — Urny Nienazwane',
        kind: 'ossuary',
      },
      {
        x: 48,
        z: -55,
        w: 12,
        d: 12,
        height: 5.4,
        label: 'Kaplica Wschodnia — Księga Zatopionych',
        kind: 'ossuary',
      },
      {
        x: 0,
        z: -96,
        w: 16,
        d: 14,
        height: 6.8,
        label: 'Kaplica Pustej Urny (1947)',
        kind: 'ossuary',
      },
    ],
    segments: [
      { x0: 0, z0: -13, x1: 0, z1: -35, width: 3.8, height: 4.0, label: 'Korytarz Katakumb' },
      { x0: -48, z0: -35, x1: 48, z1: -35, width: 3.8, height: 4.0, label: 'Transept Południowy' },
      { x0: -48, z0: -35, x1: -48, z1: -55, width: 3.8, height: 4.0, label: 'Nawa Zachodnia' },
      { x0: 48, z0: -35, x1: 48, z1: -55, width: 3.8, height: 4.0, label: 'Nawa Wschodnia' },
      { x0: -24, z0: -35, x1: -24, z1: -76, width: 3.8, height: 4.0, label: 'Obejście Zachodnie' },
      { x0: 24, z0: -35, x1: 24, z1: -76, width: 3.8, height: 4.0, label: 'Obejście Wschodnie' },
      { x0: -48, z0: -55, x1: -24, z1: -55, width: 3.8, height: 4.0, label: 'Przejście Kaplicy Zach.' },
      { x0: 24, z0: -55, x1: 48, z1: -55, width: 3.8, height: 4.0, label: 'Przejście Kaplicy Wsch.' },
      { x0: -24, z0: -76, x1: 24, z1: -76, width: 3.8, height: 4.0, label: 'Transept Północny' },
      { x0: 0, z0: -76, x1: 0, z1: -96, width: 4.2, height: 4.6, label: 'Nawa Pustej Urny' },
      { x0: -48, z0: -55, x1: -48, z1: -76, width: 3.8, height: 3.8, label: 'Zamurowana Nisza Zach.' },
      { x0: 48, z0: -55, x1: 48, z1: -76, width: 3.8, height: 3.8, label: 'Zamurowana Nisza Wsch.' },
    ],
    signs: [
      { x: 0, z: -18, ry: 0, lines: ['KATAKUMBY KATEDRY SOLNEJ', 'NISZE IMION · 1947'] },
      { x: 0, z: -18, ry: Math.PI, lines: ['▼ POWRÓT DO KRYPTY GŁÓWNEJ'] },
      { x: 0, z: -30.4, ry: 0, lines: ['TRANSEPT POŁUDNIOWY', '◄ KAPLICA ZACH.   KAPLICA WSCH. ►'] },
      { x: -48, z: -48.6, ry: 0, lines: ['KAPLICA ZACHODNIA', 'URNY NIENAZWANE'] },
      { x: 48, z: -48.6, ry: 0, lines: ['KAPLICA WSCHODNIA', 'KSIĘGA ZATOPIONYCH'] },
      { x: 0, z: -74, ry: 0, lines: ['TRANSEPT PÓŁNOCNY', '▲ KAPLICA PUSTEJ URNY (1947)'] },
      { x: 0, z: -88.6, ry: 0, lines: ['KAPLICA PUSTEJ URNY', '14 XI 1947 · IMIONA ZAMIAST CIAŁ'] },
    ],
  },

  // ───────────────────────────────────────────────────────────────────────────
  // 4. ARCHIWUM „OBIEKTU 04” (~385 m korytarzy bunkra PRL)
  //    Istniejąca sala: 26×22 m, ściana północna z = -11
  // ───────────────────────────────────────────────────────────────────────────
  archiwum_obiektu_04: {
    interiorId: 'archiwum_obiektu_04',
    portalX: 0,
    portalZ: -11,
    portalWidth: 3.8,
    portalLabel: 'SEKTOR SPECJALNY 04 · ŚLUZA',
    theme: 'bunker',
    bounds: { minX: -58, maxX: 58, minZ: -96, maxZ: 10.2 },
    chambers: [
      {
        x: 0,
        z: -30,
        w: 10,
        d: 10,
        height: 4.2,
        label: 'Śluza Dekontaminacyjna',
        kind: 'junction',
      },
      {
        x: -46,
        z: -54,
        w: 14,
        d: 12,
        height: 4.4,
        label: 'Sala Obserwacyjna Makiety',
        kind: 'isolation',
      },
      {
        x: 46,
        z: -54,
        w: 14,
        d: 12,
        height: 4.4,
        label: 'Serwerownia Taśm 1979',
        kind: 'generator',
      },
      {
        x: 0,
        z: -86,
        w: 16,
        d: 14,
        height: 4.8,
        label: 'Izolatka 1979 / Komora Odsłuchu',
        kind: 'isolation',
      },
    ],
    segments: [
      { x0: 0, z0: -11, x1: 0, z1: -30, width: 3.8, height: 3.6, label: 'Korytarz Śluzy 04' },
      { x0: -46, z0: -30, x1: 46, z1: -30, width: 3.8, height: 3.6, label: 'Korytarz Rozdzielczy Połud.' },
      { x0: -46, z0: -30, x1: -46, z1: -54, width: 3.8, height: 3.6, label: 'Skrzydło Zachodnie — Makieta' },
      { x0: 46, z0: -30, x1: 46, z1: -54, width: 3.8, height: 3.6, label: 'Skrzydło Wschodnie — Taśmy' },
      { x0: -24, z0: -30, x1: -24, z1: -68, width: 3.8, height: 3.6, label: 'Korytarz Kontrolny Zach.' },
      { x0: 24, z0: -30, x1: 24, z1: -68, width: 3.8, height: 3.6, label: 'Korytarz Kontrolny Wsch.' },
      { x0: -46, z0: -54, x1: -24, z1: -54, width: 3.8, height: 3.6, label: 'Przejście Obserwacyjne' },
      { x0: 24, z0: -54, x1: 46, z1: -54, width: 3.8, height: 3.6, label: 'Przejście Serwerowni' },
      { x0: -24, z0: -68, x1: 24, z1: -68, width: 3.8, height: 3.6, label: 'Korytarz Izolacji 1979' },
      { x0: 0, z0: -68, x1: 0, z1: -86, width: 4.0, height: 4.0, label: 'Wejście do Izolatki 1979' },
      { x0: -46, z0: -54, x1: -46, z1: -74, width: 3.8, height: 3.6, label: 'Ślepy Korytarz Archiwum B' },
      { x0: 46, z0: -54, x1: 46, z1: -74, width: 3.8, height: 3.6, label: 'Zablokowana Śluza Ewakuacyjna' },
    ],
    signs: [
      { x: 0, z: -16, ry: 0, lines: ['OBIEKT 04 · SEKTOR SPECJALNY', '▲ ŚLUZA DEKONTAMINACYJNA'] },
      { x: 0, z: -16, ry: Math.PI, lines: ['▼ ARCHIWUM GŁÓWNE · WYJŚCIE'] },
      { x: 0, z: -25.4, ry: 0, lines: ['ŚLUZA DEKONTAMINACYJNA', '◄ SALA MAKIETY   SERWEROWNIA TAŚM ►'] },
      { x: -46, z: -47.6, ry: 0, lines: ['SALA OBSERWACYJNA MAKIETY', 'INSTYTUT HYDROLOGII · 1:1'] },
      { x: 46, z: -47.6, ry: 0, lines: ['SERWEROWNIA TAŚM 1979', 'ARCHIWUM MAGNETYCZNE'] },
      { x: 0, z: -66, ry: 0, lines: ['STREFA ŚCISŁEJ IZOLACJI', '▲ IZOLATKA 1979 / KOMORA ODSŁUCHU'] },
      { x: 0, z: -78.6, ry: 0, lines: ['IZOLATKA 1979', 'KOMORA ODSŁUCHU · TAJNE SPEC. ZNACZ.'] },
    ],
  },
};
