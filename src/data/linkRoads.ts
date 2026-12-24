/**
 * Łączniki obwodnicy Solnogrodu z Autostradą A-47 (osie jezdni, [x, z]).
 * Osobny plik bez importów: używa ich teren autostrady, województwa i plan miasta, które importują się w kółko.
 */
export const CAPITAL_LINK_ROADS: ReadonlyArray<ReadonlyArray<readonly [number, number]>> = [
  [[15, -1500], [28, -1498], [74, -1470], [130, -1485], [250, -1516], [500, -1545], [800, -1525], [1100, -1500], [1700, -1500]],
  [[21, -2472], [34, -2468], [175, -2468], [200, -2465], [250, -2457], [340, -2440], [700, -2440], [1000, -2475], [1700, -2475]],
];
