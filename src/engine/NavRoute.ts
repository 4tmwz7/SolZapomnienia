/**
 * NavRoute.ts — nawigacja po drogach (bez THREE): trasa od auta do celu GPS, najbliższy zakręt i to,
 * ile zostało. Jeden egzemplarz (`navRoute`) prowadzi silnik; minimapa i mapa [M] tylko czytają.
 */
import { villageStreets } from '../data/villages';
import { AIRPORT_MAP } from '../data/airport';
import { CITY_STREETS } from '../data/cityStreets';
import { WILD_ROADS } from '../data/wildlands';
import { CAPITAL_LINK_ROADS, TRAILHEAD_PATH } from '../data/linkRoads';
import { CAPITAL_FARM_FIELDS, CAPITAL_RING, PROVINCE_VILLAGES } from './CapitalWorldBuilder';
import { HIGHWAY_X, HIGHWAY_Z_END, HIGHWAY_Z_START } from './HighwayZoneBuilder';
import { MOUNTAIN_ROAD } from './MountainZoneBuilder';
import { PathFinder, RoadGraph, roadSources, type Nearest, type RoadSource } from './RoadGraph';
import { SEA_ROAD } from './SeaBuilder';
import { TOWN_STREETS } from './SeasidePlan';
import { TERRAIN_CORRIDORS } from './Terrain';
import { roadAxis } from './wildTerrain';
import { FARM_BRIDGES, farmTrack } from './landTerrain';

/** Drogi spoza danych miasta i dzikich terenów — wspólne dla ruchu ulicznego i nawigacji. */
export function extraRoads(): RoadSource[] {
  const road = (id: string, pts: RoadSource['pts'], width: number, lane: number): RoadSource => ({ id, pts, width, lane, lanes: 1, limit: 16, prio: 3, city: false, walk: 0, snap: 30 });
  return [
    ...CAPITAL_LINK_ROADS.map((pts, i) => road(`lacznik_${i}`, pts, 12, 3)),
    road('nadmorska', SEA_ROAD, 10, 2.6),
    ...TOWN_STREETS.map((s) => ({ ...road(`slone_piaski_${s.id}`, [[s.x0, s.z0], [s.x1, s.z1]], s.width, 1.25), limit: 11 })),
    road('lotniskowa', AIRPORT_MAP.road, 9, 2.4),
  ];
}

export type TurnKind = 'left' | 'right' | 'rondo' | 'back' | 'goal';
export interface NavTurn {
  /** odległość od początku trasy [m] */
  s: number;
  kind: TurnKind;
  /** ulica, w którą się wjeżdża ('' = bez nazwy) */
  name: string;
}

const LONG = 1500;
const PATH_MAX = 4096;
const near = (): Nearest => ({ x: 0, z: 0, tx: 0, tz: 0, edge: -1, s: 0, dist: 0 });

class NavRoute {
  /** łamana trasy: x, z i odległość od początku */
  readonly xs: number[] = [];
  readonly zs: number[] = [];
  readonly cum: number[] = [];
  readonly turns: NavTurn[] = [];
  active = false;
  /** przejechane [m] i odcinek, na którym jest auto */
  at = 0;
  seg = 1;
  /** odległość auta od trasy [m] */
  off = 0;
  /** rośnie przy każdej nowej trasie */
  version = 0;
  private graph: RoadGraph | null = null;
  private finder: PathFinder | null = null;
  private tx = NaN;
  private tz = NaN;
  private retry = 0;
  private readonly from = near();
  private readonly goal = near();
  private readonly codes = new Int32Array(PATH_MAX);
  private readonly names = new Map<string, string>();

  get length(): number {
    return this.cum.length ? this.cum[this.cum.length - 1] : 0;
  }

  get left(): number {
    return Math.max(0, this.length - this.at);
  }

  clear(): void {
    if (this.active) this.version++;
    this.active = false;
    this.tx = NaN;
  }

  /** Najbliższy manewr przed autem. */
  nextTurn(): NavTurn | null {
    for (const t of this.turns) if (t.s > this.at + 4) return t;
    return null;
  }

  /** Punkt trasy `d` metrów przed autem (kończy się na celu); false poza trasą. */
  ahead(d: number, out: { x: number; z: number; tx: number; tz: number }): boolean {
    const s = this.at + d;
    if (!this.active || s > this.length) return false;
    let k = this.seg;
    while (k < this.cum.length - 1 && this.cum[k] < s) k++;
    const len = this.cum[k] - this.cum[k - 1] || 1;
    const t = (s - this.cum[k - 1]) / len;
    out.tx = (this.xs[k] - this.xs[k - 1]) / len;
    out.tz = (this.zs[k] - this.zs[k - 1]) / len;
    out.x = this.xs[k - 1] + (this.xs[k] - this.xs[k - 1]) * t;
    out.z = this.zs[k - 1] + (this.zs[k] - this.zs[k - 1]) * t;
    return true;
  }

  /** Raz na klatkę za kierownicą. `now` w sekundach; `yaw` auta decyduje, w którą stronę ruszyć. */
  update(x: number, z: number, yaw: number, tx: number, tz: number, now: number): void {
    const moved = !(Math.hypot(tx - this.tx, tz - this.tz) < 6);
    if (!moved) {
      if (this.active) {
        this.track(x, z);
        if (this.off <= 45) return;
      }
      if (now < this.retry) return;
    }
    this.tx = tx;
    this.tz = tz;
    // po zjeździe z trasy liczymy od nowa, ale nie częściej niż co 1,5 s
    this.retry = now + (this.plan(x, z, yaw, tx, tz) ? 1.5 : 4);
  }

  /** Przesuwa auto po trasie: szuka rzutu na kilkuset najbliższych metrach. */
  private track(x: number, z: number): void {
    let best = Infinity;
    const { xs, zs, cum } = this;
    const start = Math.max(1, this.seg - 2);
    const limit = this.at + 260;
    for (let k = start; k < xs.length && cum[k - 1] < limit; k++) {
      const dx = xs[k] - xs[k - 1], dz = zs[k] - zs[k - 1];
      const t = Math.max(0, Math.min(1, ((x - xs[k - 1]) * dx + (z - zs[k - 1]) * dz) / (dx * dx + dz * dz || 1)));
      const d = Math.hypot(x - xs[k - 1] - dx * t, z - zs[k - 1] - dz * t);
      // dalsze pętle trasy muszą być wyraźnie bliżej, żeby auto na nie „przeskoczyło”
      if (d < best - (k > this.seg + 1 ? 1.5 : 0)) {
        best = d;
        this.seg = k;
        this.at = cum[k - 1] + (cum[k] - cum[k - 1]) * t;
      }
    }
    this.off = best;
  }

  private network(): RoadGraph {
    if (this.graph) return this.graph;
    const more: RoadSource[] = extraRoads();
    const track = (id: string, pts: RoadSource['pts'], limit: number): void => {
      more.push({ id, pts, width: 6, lane: 1.5, lanes: 1, limit, prio: 1, city: false, walk: 0, snap: 40 });
    };
    more.push({ id: 'a47', pts: [[HIGHWAY_X, HIGHWAY_Z_START], [HIGHWAY_X, HIGHWAY_Z_END]], width: 14, lane: 3.5, lanes: 1, limit: 17, prio: 4, city: false, walk: 0, snap: 60 });
    track('plac_szybu', [[HIGHWAY_X, HIGHWAY_Z_END], [12, -2455], [17, -2466], [24, -2468.5], [34, -2468]], 7);
    track('postoj_dojazd', [[HIGHWAY_X, HIGHWAY_Z_END], [5, -2465], [1.5, -2472], [-3, -2480], [-12, -2482], ...TRAILHEAD_PATH.slice(0, 5)], 6);
    track('serpentyna', MOUNTAIN_ROAD.map((p) => [p.x, p.z] as const), 8);
    for (const r of WILD_ROADS) if (r.kind === 'polna') track(`p_${r.id}`, roadAxis(r.id), 9);
    // ulice wsi; główna spina drogi polne, które kończą się na jej dwóch końcach
    for (const v of PROVINCE_VILLAGES) villageStreets(v).forEach((s, i) => track(`wies_${v.id}_${i}`, s.map(([x, z]) => [v.x + x, v.z + z] as const), 8));
    // Jodłów: jedyny dojazd to polne drogi z siatki `wilderness()` w CapitalWorldBuilder (te same wzory),
    // skrajem pól „Złotego Kłosa”, bo na samych polach ta siatka nie jest rysowana
    const alongX = (k: number, z: number): [number, number] => [k * 1000 + 300 + 70 * Math.sin(z / 310 + k), z];
    const alongZ = (k: number, x: number): [number, number] => [x, k * 1500 + 700 + 80 * Math.sin(x / 410 + k)];
    const rim: Record<'zachod' | 'skraj' | 'poludnie', Array<[number, number]>> = { zachod: [], skraj: [], poludnie: [] };
    for (let x = -6170; x <= -4600; x += 30) rim.zachod.push(alongZ(3, x));
    for (let z = 5100; z <= 14320; z += 30) rim.skraj.push(alongX(-5, z));
    for (let x = -4800; x <= 7640; x += 30) rim.poludnie.push(alongZ(9, x));
    for (const [id, pts] of Object.entries(rim)) track(`polna_${id}`, pts, 9);
    // siatka dróg „Złotego Kłosa”: bez niej z miasta do Jodłowa GPS prowadził czterdzieści kilometrów dookoła pól
    const F = CAPITAL_FARM_FIELDS, line = (x0: number, z0: number, x1: number, z1: number): Array<[number, number]> => {
      const n = Math.max(1, Math.round(Math.hypot(x1 - x0, z1 - z0) / 100));
      return Array.from({ length: n + 1 }, (_, i) => [x0 + ((x1 - x0) * i) / n, z0 + ((z1 - z0) * i) / n]);
    };
    for (let n = FARM_BRIDGES.first; n <= FARM_BRIDGES.last; n++) {
      const x = farmTrack(n);
      const pts = line(x, x === 6120 ? CAPITAL_RING.maxZ : F.minZ + 10, x, F.maxZ);
      // za południową miedzą droga idzie dalej lasem, o niecałe 200 m w bok
      if (n >= -4 && n <= 7) pts.push(...line(x, F.maxZ, alongX(n, F.maxZ)[0], F.maxZ).slice(1), ...Array.from({ length: 12 }, (_, i) => alongX(n, F.maxZ + (i + 1) * 110)));
      track(`pola_ns_${n}`, pts, 9);
    }
    // wzdłuż rzeki (z = 4000) drogi nie ma
    for (let z = Math.ceil(F.minZ / 1000) * 1000; z <= F.maxZ; z += 1000) if (z !== 4000) track(`pola_ew_${z}`, line(F.minX + 5, z, F.maxX - 100, z), 9);
    track('pola_zachod', [alongZ(3, -4600), alongZ(3, -4570), alongZ(3, -4540), alongZ(3, -4510), [F.minX + 5, 5150], [F.minX + 5, 5000]], 9);
    // szosy doliny: bez nich trasa szła prostą kreską od wsi do zapory, przez murki i drzewa
    for (const c of TERRAIN_CORRIDORS) {
      if (c.kind !== 'road') continue;
      let pts = c.nodes.map((p) => [p.x, p.z] as [number, number]);
      // na placach nasyp biegnie tuż pod ścianami domów i przez fontannę; trasa idzie środkiem jezdni
      if (c.id === 'road_stary_nowy_brzeg') pts = [[-10, -324], [4, -316], [14, -311.5], ...pts.filter((p) => p[0] > 14 && p[0] < 200), [218, -271.5], [240, -267], [262, -265.5], [278, -268], [284, -278]];
      track(c.id, pts, 10);
    }
    track('rynek_przyplawia', [[-13, -300], [-11.5, -312], [-10, -324]], 7);
    this.graph = new RoadGraph(roadSources(more));
    this.finder = new PathFinder(this.graph);
    for (const s of CITY_STREETS) this.names.set(s.id, s.name ?? '');
    for (const s of TOWN_STREETS) this.names.set(`slone_piaski_${s.id}`, s.name);
    this.names.set('a47', 'A-47');
    this.names.set('nadmorska', 'Szosa Nadmorska');
    this.names.set('lotniskowa', 'dojazd na lotnisko');
    return this.graph;
  }

  private plan(x: number, z: number, yaw: number, tx: number, tz: number): boolean {
    const g = this.network();
    const { from, goal } = this;
    this.active = false;
    this.version++;
    if (Math.hypot(tx - x, tz - z) < 90) return false;
    const reach = (px: number, pz: number, out: Nearest): boolean => g.nearest(px, pz, 120, out) || g.nearest(px, pz, LONG, out);
    if (!reach(x, z, from) || !reach(tx, tz, goal)) return false;
    // dojazd do drogi dłuższy niż sama droga do celu: nie ma o czym mówić
    if (from.dist + goal.dist > Math.hypot(tx - x, tz - z)) return false;

    const A = g.edges[from.edge], B = g.edges[goal.edge];
    const fwd = from.tx * Math.sin(yaw) + from.tz * Math.cos(yaw);
    let bestCost = Infinity;
    let bestA = 0, bestB = 0, count = -1;
    let direct = false;
    if (A === B && (!A.oneway || goal.s >= from.s)) {
      direct = true;
      bestCost = Math.abs(goal.s - from.s) / A.limit;
    }
    const finder = this.finder!;
    for (const ea of [0, 1]) {
      if (ea === 0 && A.oneway) continue;
      const start = ea ? A.b : A.a;
      const sa = (ea ? A.len - from.s : from.s) / A.limit;
      // zawracanie na środku drogi kosztuje
      const uturn = (ea ? -fwd : fwd) > 0.5 ? 9 : 0;
      for (const eb of [0, 1]) {
        if (eb === 1 && B.oneway) continue;
        const end = eb ? B.b : B.a;
        const sb = (eb ? B.len - goal.s : goal.s) / B.limit;
        let cost = sa + sb + uturn;
        let n = 0;
        if (cost >= bestCost) continue;
        if (start !== end) {
          finder.begin(start, end, -1, 1 / 17);
          if (finder.step(1e6) !== 1) continue;
          n = finder.path(this.codes);
          for (let i = 0; i < n; i++) {
            const e = g.edges[this.codes[i] >> 1];
            cost += (e.len / e.limit) * (e.prio <= 1 ? 1.35 : 1);
          }
        }
        if (cost >= bestCost) continue;
        bestCost = cost;
        direct = false;
        bestA = ea;
        bestB = eb;
        count = n;
      }
    }
    if (!Number.isFinite(bestCost)) return false;
    // ostatnie liczenie mogło być gorsze: odtwórz zwycięską trasę
    if (!direct && count > 0) {
      finder.begin(bestA ? A.b : A.a, bestB ? B.b : B.a, -1, 1 / 17);
      finder.step(1e6);
      count = finder.path(this.codes);
    }

    this.xs.length = this.zs.length = this.cum.length = this.turns.length = 0;
    const add = (px: number, pz: number): void => {
      const n = this.xs.length;
      const d = n ? Math.hypot(px - this.xs[n - 1], pz - this.zs[n - 1]) : 0;
      if (n && d < 0.5) return;
      this.xs.push(px);
      this.zs.push(pz);
      this.cum.push(n ? this.cum[n - 1] + d : 0);
    };
    /** odcinek od s0 do s1 (może iść wstecz) */
    const walk = (id: number, s0: number, s1: number): void => {
      const e = g.edges[id];
      const back = s1 < s0;
      const at = (s: number): void => {
        let k = 1;
        while (k < e.cum.length - 1 && e.cum[k] < s) k++;
        const t = Math.max(0, Math.min(1, (s - e.cum[k - 1]) / (e.cum[k] - e.cum[k - 1] || 1)));
        add(e.xs[k - 1] + (e.xs[k] - e.xs[k - 1]) * t, e.zs[k - 1] + (e.zs[k] - e.zs[k - 1]) * t);
      };
      at(s0);
      for (let i = 0; i < e.cum.length; i++) {
        const k = back ? e.cum.length - 1 - i : i;
        const s = e.cum[k];
        if (back ? s < s0 && s > s1 : s > s0 && s < s1) add(e.xs[k], e.zs[k]);
      }
      at(s1);
    };
    const joints: Array<{ s: number; src: string; rondo: boolean }> = [];
    const mark = (id: number): void => {
      const e = g.edges[id];
      joints.push({ s: this.length, src: e.src.split('~')[0], rondo: e.rondo });
    };
    add(x, z);
    if (direct) walk(from.edge, from.s, goal.s);
    else {
      mark(from.edge);
      walk(from.edge, from.s, bestA ? A.len : 0);
      for (let i = 0; i < count; i++) {
        const id = this.codes[i] >> 1, back = this.codes[i] & 1;
        mark(id);
        walk(id, back ? g.edges[id].len : 0, back ? 0 : g.edges[id].len);
      }
      mark(goal.edge);
      walk(goal.edge, bestB ? B.len : 0, goal.s);
    }
    if (goal.dist > 3) add(tx, tz);
    if (this.xs.length < 2) return false;
    this.findTurns(joints);
    this.active = true;
    this.at = 0;
    this.seg = 1;
    this.track(x, z);
    return true;
  }

  /** Kierunek trasy w punkcie `s`, liczony na odcinku `span` (ze znakiem: przed albo za). */
  private heading(s: number, span: number): number {
    const p = { x: 0, z: 0 }, q = { x: 0, z: 0 };
    for (const [o, v] of [[p, Math.min(s, s + span)], [q, Math.max(s, s + span)]] as const) {
      const t = Math.max(0, Math.min(this.length, v));
      let k = 1;
      while (k < this.cum.length - 1 && this.cum[k] < t) k++;
      const f = (t - this.cum[k - 1]) / (this.cum[k] - this.cum[k - 1] || 1);
      o.x = this.xs[k - 1] + (this.xs[k] - this.xs[k - 1]) * f;
      o.z = this.zs[k - 1] + (this.zs[k] - this.zs[k - 1]) * f;
    }
    return Math.atan2(q.x - p.x, q.z - p.z);
  }

  private findTurns(joints: ReadonlyArray<{ s: number; src: string; rondo: boolean }>): void {
    for (let i = 1; i < joints.length; i++) {
      const j = joints[i];
      if (j.rondo) {
        if (joints[i - 1].rondo) continue;
        let k = i;
        while (k < joints.length && joints[k].rondo) k++;
        this.turns.push({ s: j.s, kind: 'rondo', name: k < joints.length ? this.names.get(joints[k].src) ?? '' : '' });
        continue;
      }
      if (joints[i - 1].rondo) continue;
      const d = this.heading(j.s, 22) - this.heading(j.s, -22);
      const turn = Math.atan2(Math.sin(d), Math.cos(d));
      const big = Math.abs(turn);
      const last = this.turns[this.turns.length - 1];
      if (big < 0.6 || (last && j.s - last.s < 14)) continue;
      this.turns.push({ s: j.s, kind: big > 2.6 ? 'back' : turn > 0 ? 'left' : 'right', name: this.names.get(j.src) ?? '' });
    }
    this.turns.push({ s: this.length, kind: 'goal', name: '' });
  }
}

export const navRoute = new NavRoute();
