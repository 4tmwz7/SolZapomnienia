/**
 * cityLawn.ts — co w mieście jest wolnym trawnikiem: bez domów, ulic, rzeki i miejsc zarezerwowanych.
 * Osobny moduł, bo pytają o to i podwórka, i krajobraz.
 */
import { cityAreaAt, CITY_RIVER, CITY_WALK, nearestStreet, onRail, onRondo, pavedNear } from '../data/cityStreets';
import { CAPITAL_SERVICE_SPOTS, CITY_PLAZA } from './CapitalWorldBuilder';
import { cityTurf } from './CityGround';
import { cityFootprints, onRoadway, type CityRect } from './CityPlan';

const BLOCK = 250;
/** Miejsca, które CapitalWorldBuilder rezerwuje pod swoje obiekty: [x, z, promień]. */
let landmarkList: ReadonlyArray<readonly [number, number, number]> | null = null;
// liczone przy pierwszym użyciu: moduły importują się w kółko
const landmarks = (): ReadonlyArray<readonly [number, number, number]> => (landmarkList ??= [
  [6500, -2590, 72], [6320, -2432, 26], [6720, -2394, 28], [5100, -4215, 57], [6440, -2420, 16], [5600, -4380, 82],
  ...CAPITAL_SERVICE_SPOTS.map((s) => [s.x, s.z, s.kind === 'garage_find' ? 22 : s.kind === 'farm_hq' ? 44 : 30] as const),
]);

function riverNear(x: number, z: number, d: number): boolean {
  const p = CITY_RIVER.pts;
  for (let i = 1; i < p.length; i++) {
    const ax = p[i - 1][0], az = p[i - 1][1];
    if (Math.abs(x - ax) > 90 || Math.abs(z - az) > 90) continue;
    const dx = p[i][0] - ax, dz = p[i][1] - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    if (Math.hypot(x - ax - dx * t, z - az - dz * t) < d) return true;
  }
  return false;
}

/** Czy koło o promieniu `r` nie zahacza o jezdnię ani chodnik. */
export function offStreet(x: number, z: number, r: number): boolean {
  // łączniki do A-47 i szosy nie są ulicami miasta, a też przez nie biegną
  if (onRoadway(x, z, r) || onRondo(x, z, 2.8 + r) || onRail(x, z, 3.2 + r)) return false;
  const n = nearestStreet(x, z, 24 + r);
  if (!n) return true;
  const clear = (s: NonNullable<typeof n>): boolean => s.dist > s.street.width / 2 + CITY_WALK[s.street.kind] + r;
  // przy skrzyżowaniu bliższa bywa wąska uliczka, a punkt leży już na chodniku alei
  const m = nearestStreet(x, z, 14 + r, n.street.id);
  return clear(n) && (!m || clear(m));
}

/** Czy punkt w mieście jest wolny od budynków i obiektów specjalnych. */
export function cityOpen(x: number, z: number, pad: number): boolean {
  if (riverNear(x, z, CITY_RIVER.width / 2 + 4 + pad) || onRail(x, z, 2.4 + pad)) return false;
  const i = Math.floor(x / BLOCK), j = Math.floor(z / BLOCK);
  for (const r of cityFootprints(i, j)) if (x > r.x0 - pad && x < r.x1 + pad && z > r.z0 - pad && z < r.z1 + pad) return false;
  for (const [lx, lz, lr] of landmarks()) if (Math.abs(x - lx) < lr + pad && Math.abs(z - lz) < lr + pad && Math.hypot(x - lx, z - lz) < lr + pad) return false;
  return true;
}

/**
 * Trawnik miejski w kwadracie (x0, z0, bok): zwraca wysokość źdźbeł w punkcie (0 = nie rośnie).
 * Domy, ulice i place są najpierw odsiane dla całego kwadratu, żeby punkt kosztował jak najmniej.
 */
export function cityLawn(x0: number, z0: number, side: number): ((x: number, z: number) => number) | null {
  const cx = x0 + side / 2, cz = z0 + side / 2, r = side * 0.71;
  if (cx > CITY_PLAZA.x0 - r && cx < CITY_PLAZA.x1 + r && cz > CITY_PLAZA.z0 - r && cz < CITY_PLAZA.z1 + r) return null;
  const style = cityAreaAt(cx, cz)?.style ?? 'green';
  const tall = style === 'park' ? 0.62 : style === 'green' ? 0.8 : style === 'blocks' ? 0.5 : 0.55;
  const walks = pavedNear(cx, cz, r);
  const pad = 0.7, homes = new Set<CityRect>();
  for (const x of [x0, x0 + side]) for (const z of [z0, z0 + side]) for (const q of cityFootprints(Math.floor(x / BLOCK), Math.floor(z / BLOCK))) {
    if (q.x1 > x0 - pad && q.x0 < x0 + side + pad && q.z1 > z0 - pad && q.z0 < z0 + side + pad) homes.add(q);
  }
  const spots = landmarks().filter(([lx, lz, lr]) => Math.hypot(cx - lx, cz - lz) < lr + r + pad);
  const river = riverNear(cx, cz, CITY_RIVER.width / 2 + 5 + r);
  return (x, z) => {
    if (!cityTurf(x, z)) return 0;
    for (const q of homes) if (x > q.x0 - pad && x < q.x1 + pad && z > q.z0 - pad && z < q.z1 + pad) return 0;
    for (const [ax, az, bx, bz, half] of walks) {
      const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
      if ((x - ax - dx * t) ** 2 + (z - az - dz * t) ** 2 < (half + 0.2) ** 2) return 0;
    }
    for (const [lx, lz, lr] of spots) if (Math.hypot(x - lx, z - lz) < lr + pad) return 0;
    return river && riverNear(x, z, CITY_RIVER.width / 2 + 5) ? 0 : tall;
  };
}
