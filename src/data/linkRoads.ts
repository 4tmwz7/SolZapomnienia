/**
 * Łączniki obwodnicy Solnogrodu z Autostradą A-47 (osie jezdni, [x, z]).
 * Osobny plik bez importów: używa ich teren autostrady, województwa i plan miasta, które importują się w kółko.
 */
export const CAPITAL_LINK_ROADS: ReadonlyArray<ReadonlyArray<readonly [number, number]>> = [
  [[15, -1500], [28, -1498], [74, -1470], [130, -1485], [250, -1516], [500, -1545], [800, -1525], [1100, -1500], [1700, -1500]],
  [[21, -2472], [34, -2468], [175, -2468], [200, -2465], [250, -2457], [340, -2440], [700, -2440], [1000, -2475], [1700, -2475]],
];

/** Ścieżka od placu w Szybie na postój pod Górą Solną i pierwszy odcinek serpentyny: tędy się jeździ, więc las ją omija. */
export const TRAILHEAD_PATH: ReadonlyArray<readonly [number, number]> = [[-55, -2481], [-61, -2473], [-90, -2477], [-118, -2492], [-125, -2495], [-140, -2497], [-152, -2506], [-161, -2524], [-167, -2560], [-171, -2610]];
