/**
 * arrival.ts — wspólny budżet czasu na budowanie świata.
 *
 * Kafle, domy i rośliny powstają w porcjach (generatory). Ten moduł pilnuje, żeby w jednej klatce
 * nie pracowało naraz kilku budowniczych, a po przeniesieniu gracza (`arrival.on`, ekran zasłania
 * plansza) dzieli budowę najbliższej okolicy na krótkie klatki zamiast jednej długiej.
 */
export const arrival = {
  /** trwają przenosiny: plansza zasłania świat, najbliższa okolica jest w budowie */
  on: false,
  /** ktoś w tej klatce nie zdążył z pilną częścią okolicy */
  pending: false,
  /** koniec porcji pracy w bieżącej klatce (performance.now) */
  end: 0,
  begin: 0,
};

/** Porcja pracy na klatkę: pod planszą i w zwykłej grze (razem na wszystkich budowniczych). */
const VEILED_MS = 20;
const SHARED_MS = 7;

/** Początek klatki — woła Engine przed symulacją. */
export function beginFrameBudget(): void {
  arrival.begin = performance.now();
  arrival.end = arrival.begin + (arrival.on ? VEILED_MS : SHARED_MS);
  arrival.pending = false;
}

/**
 * Czy pilną budowę (tuż wokół gracza) można ciągnąć dalej w tej klatce. Poza przenosinami
 * zawsze tak: przy starcie gry świat ma być gotowy od razu.
 */
export function rushNow(): boolean {
  if (!arrival.on || performance.now() < arrival.end) return true;
  arrival.pending = true;
  return false;
}

/** Do kiedy wolno pracować nad niepilną częścią: najwyżej `ms`, ale w ramach wspólnego budżetu klatki. */
export function sliceEnd(ms: number): number {
  const now = performance.now();
  // przed pierwszą klatką (start, testy) wspólny budżet jeszcze nie biegnie
  return now - arrival.begin > 250 ? now + ms : Math.min(now + ms, Math.max(now, arrival.end));
}

/** Kafle świata budowane w porcjach, od najbliższego; ma je stolica z okolicą i bezdroża. */
export class TileLoader<T> {
  private queue: Array<[number, number]> = [];
  private job: { cx: number; cz: number; steps: Generator<void, T, void> } | null = null;
  private rush = false;

  constructor(
    private readonly make: (cx: number, cz: number) => Generator<void, T, void>,
    private readonly done: (cx: number, cz: number, tile: T) => void,
  ) {}

  /** Nowy środek: kolejka brakujących kafli w promieniu `radius`; rozpoczęty kafel spoza zasięgu przepada. */
  retarget(pcx: number, pcz: number, radius: number, has: (key: string) => boolean): void {
    const j = this.job;
    if (j && Math.max(Math.abs(j.cx - pcx), Math.abs(j.cz - pcz)) > radius) this.job = null;
    this.queue = [];
    for (let dx = -radius; dx <= radius; dx++) {
      for (let dz = -radius; dz <= radius; dz++) {
        const cx = pcx + dx, cz = pcz + dz;
        if (!has(`${cx}:${cz}`) && !(this.job && this.job.cx === cx && this.job.cz === cz)) this.queue.push([cx, cz]);
      }
    }
    this.queue.sort((p, q) => (p[0] - pcx) ** 2 + (p[1] - pcz) ** 2 - ((q[0] - pcx) ** 2 + (q[1] - pcz) ** 2));
  }

  /** Porcja pracy; po teleporcie (`jumped`) kafle 3 × 3 wokół gracza są pilne. */
  run(pcx: number, pcz: number, jumped: boolean, ms: number): void {
    this.rush = jumped || (this.rush && arrival.on);
    const end = sliceEnd(ms);
    for (;;) {
      if (!this.job) {
        const next = this.queue.shift();
        if (!next) {
          this.rush = false;
          return;
        }
        this.job = { cx: next[0], cz: next[1], steps: this.make(next[0], next[1]) };
      }
      const { cx, cz, steps } = this.job;
      if (Math.max(Math.abs(cx - pcx), Math.abs(cz - pcz)) > 1) this.rush = false;
      const step = steps.next();
      if (step.done) {
        this.job = null;
        this.done(cx, cz, step.value);
      }
      if (this.rush ? !rushNow() : performance.now() >= end) return;
    }
  }

  clear(): void {
    this.queue = [];
    this.job = null;
    this.rush = false;
  }
}
