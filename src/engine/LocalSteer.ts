/**
 * LocalSteer.ts — obchodzenie przeszkód z bliska: gdy droga na wprost jest zasłonięta,
 * przeszukanie małej siatki wokół postaci. Wspólne dla przechodniów i przeciwników; bez THREE.
 */

const N = 33;
const STEP = 0.7;
const HALF = (N - 1) / 2;

const prev = new Int16Array(N * N);
const queue = new Int16Array(N * N);
const blocked = new Uint8Array(N * N);
const DI = [1, -1, 0, 0, 1, 1, -1, -1];
const DJ = [0, 0, 1, -1, 1, -1, 1, -1];

export type FreeFn = (x: number, z: number) => boolean;

export interface Steer {
  /** punkt pośredni i jak długo jeszcze obowiązuje */
  x: number;
  z: number;
  t: number;
}

export const newSteer = (): Steer => ({ x: 0, z: 0, t: 0 });

/** Czy odcinek od (x,z) w stronę (tx,tz), nie dalej niż `look` m, jest przejezdny. */
export function lineFree(free: FreeFn, x: number, z: number, tx: number, tz: number, look: number): boolean {
  const d = Math.hypot(tx - x, tz - z);
  const end = Math.min(d, look);
  // pierwsza próbka tuż przed postacią: inaczej róg muru „przechodzi” między próbkami
  for (let at = 0.1; at < end; at += at < 0.5 ? 0.15 : 0.35) {
    if (!free(x + ((tx - x) * at) / d, z + ((tz - z) * at) / d)) return false;
  }
  return true;
}

/** BFS po siatce; zapisuje w `out` punkt, do którego teraz iść. false = nie ma obejścia. */
function detour(free: FreeFn, x: number, z: number, tx: number, tz: number, out: Steer): boolean {
  blocked.fill(0);
  prev.fill(-1);
  const start = HALF * N + HALF;
  prev[start] = start;
  queue[0] = start;
  let head = 0, tail = 1;
  let best = start, bestD = Math.hypot(tx - x, tz - z);
  while (head < tail) {
    const c = queue[head++];
    const ci = c % N, cj = (c / N) | 0;
    for (let k = 0; k < 8; k++) {
      const i = ci + DI[k], j = cj + DJ[k];
      if (i < 0 || j < 0 || i >= N || j >= N) continue;
      const id = j * N + i;
      if (prev[id] >= 0 || blocked[id]) continue;
      const wx = x + (i - HALF) * STEP, wz = z + (j - HALF) * STEP;
      if (!free(wx, wz)) {
        blocked[id] = 1;
        continue;
      }
      // po skosie tylko, gdy nie ścinamy rogu
      if (k >= 4 && (!free(wx - DI[k] * STEP, wz) || !free(wx, wz - DJ[k] * STEP))) continue;
      prev[id] = c;
      queue[tail++] = id;
      const d = Math.hypot(tx - wx, tz - wz);
      if (d < bestD) {
        bestD = d;
        best = id;
      }
    }
    if (bestD < STEP) break;
  }
  if (best === start) return false;
  // pierwszy z węzłów ścieżki (od końca), do którego widać prostą drogę
  for (let c = best; c !== start; c = prev[c]) {
    const wx = x + ((c % N) - HALF) * STEP, wz = z + (((c / N) | 0) - HALF) * STEP;
    out.x = wx;
    out.z = wz;
    if (lineFree(free, x, z, wx, wz, 30)) break;
  }
  return true;
}

/**
 * Dokąd iść, żeby dotrzeć do (tx,tz): wprost, a gdy coś zasłania — przez punkt pośredni.
 * Wynik w `s.x`, `s.z`.
 */
export function steerTo(free: FreeFn, x: number, z: number, tx: number, tz: number, s: Steer, dt: number, look = 6): Steer {
  s.t -= dt;
  if (s.t > 0 && Math.hypot(s.x - x, s.z - z) > 0.3) return s;
  if (lineFree(free, x, z, tx, tz, look) || !detour(free, x, z, tx, tz, s)) {
    s.x = tx;
    s.z = tz;
    s.t = 0.25;
  } else s.t = 0.5;
  return s;
}
