/**
 * footprints.ts — gdzie grunt jest zajęty: ścieżki, domy, ławki i inne bryły ustawione z `Kit`.
 * Trawa i runo pytają o to przed wyrośnięciem.
 */

/** odcinek ax, az, bx, bz i połowa szerokości */
type Print = readonly [number, number, number, number, number];

const CELL = 24;
const grid = new Map<number, Print[]>();
const key = (i: number, j: number): number => (i + 2000) * 5000 + (j + 2000);
/** Świeże ślady: krajobraz kasuje pod nimi trawę, która zdążyła już wyrosnąć. */
export const freshPrints: Print[] = [];

export function tread(ax: number, az: number, bx: number, bz: number, half: number): void {
  const p: Print = [ax, az, bx, bz, half];
  // przebudowany kafel świata zgłasza te same bryły jeszcze raz
  if (grid.get(key(Math.floor(ax / CELL), Math.floor(az / CELL)))?.some((q) => q.every((v, i) => v === p[i]))) return;
  freshPrints.push(p);
  const pad = half + 0.5;
  for (let i = Math.floor((Math.min(ax, bx) - pad) / CELL); i <= Math.floor((Math.max(ax, bx) + pad) / CELL); i++) {
    for (let j = Math.floor((Math.min(az, bz) - pad) / CELL); j <= Math.floor((Math.max(az, bz) + pad) / CELL); j++) {
      const k = key(i, j);
      const list = grid.get(k);
      if (list) list.push(p);
      else grid.set(k, [p]);
    }
  }
}

/** Prostokąt o połówkach hx, hz obrócony o `ry` (hx wzdłuż lokalnej osi X). */
export function treadRect(x: number, z: number, hx: number, hz: number, ry: number): void {
  const long = hx >= hz, reach = Math.abs(hx - hz), a = long ? ry : ry - Math.PI / 2;
  const dx = Math.cos(a) * reach, dz = -Math.sin(a) * reach;
  tread(x - dx, z - dz, x + dx, z + dz, Math.min(hx, hz) + 0.15);
}

export function trodden(x: number, z: number): boolean {
  const list = grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL)));
  if (!list) return false;
  for (const [ax, az, bx, bz, half] of list) {
    const dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz;
    const t = l ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l)) : 0;
    if ((x - ax - dx * t) ** 2 + (z - az - dz * t) ** 2 < half * half) return true;
  }
  return false;
}
