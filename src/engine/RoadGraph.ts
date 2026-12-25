/**
 * RoadGraph.ts — jeden graf dróg dla ruchu i pieszych (bez THREE).
 * Węzły to prawdziwe przecięcia i końce polilinii z danych, odcinki niosą szerokość,
 * pasy, klasę i limit prędkości. Ronda są jednokierunkowymi pierścieniami.
 */
import { CITY_SQUARES, CITY_STREETS } from '../data/cityStreets';
import { MASSIF_ROADS } from '../data/massif';
import { WILD_ROADS } from '../data/wildlands';
import { massifRoadXZ } from './massifTerrain';
import { roadAxis, thin } from './wildTerrain';

type Pts = ReadonlyArray<readonly [number, number]>;

export interface RoadSource {
  id: string;
  pts: Pts;
  width: number;
  /** odstęp osi pierwszego pasa od osi jezdni i liczba pasów w jedną stronę */
  lane: number;
  lanes: number;
  /** limit prędkości [m/s] */
  limit: number;
  /** waga pierwszeństwa: większa = droga ważniejsza */
  prio: number;
  oneway?: boolean;
  /** płaska jezdnia miejska */
  city: boolean;
  /** obwodnica */
  ring?: boolean;
  /** szerokość chodnika (0 = brak) */
  walk: number;
  /** jak daleko koniec drogi może być od drugiej, by się z nią łączył */
  snap: number;
}

export interface RoadNode {
  x: number;
  z: number;
  /** numery odcinków wychodzących */
  edges: number[];
  /** promień skrzyżowania: tyle przed węzłem kończy się jazda po prostym */
  r: number;
}

export interface RoadEdge {
  id: number;
  a: number;
  b: number;
  xs: Float64Array;
  zs: Float64Array;
  cum: Float64Array;
  /** bezpieczna prędkość w wierzchołku (z krzywizny) */
  vlim: Float32Array;
  len: number;
  width: number;
  lane: number;
  lanes: number;
  limit: number;
  prio: number;
  /** ile przed węzłem `a` i `b` kończy się jazda po prostym (przy ostrym kącie dalej niż `RoadNode.r`) */
  ra: number;
  rb: number;
  oneway: boolean;
  city: boolean;
  ring: boolean;
  rondo: boolean;
  walk: number;
  src: string;
}

export interface Sample { x: number; z: number; tx: number; tz: number }
export interface Nearest extends Sample { edge: number; s: number; dist: number }

/** Jak w CityStreetsMesh. */
const WALK = { aleja: 4.2, ulica: 2.6, uliczka: 1.4, bulwar: 3 } as const;

/** Drogi, które wynikają z samych danych; łączniki i drogę nadmorską dokłada wywołujący. */
export function roadSources(extra: ReadonlyArray<RoadSource> = []): RoadSource[] {
  const out: RoadSource[] = [];
  for (const s of CITY_STREETS) {
    const ring = s.id === 'obwodnica';
    const wide = s.width >= 12;
    out.push({
      id: s.id, pts: s.pts, width: s.width, city: true, ring, snap: 6,
      lane: wide ? s.width / 8 - 0.15 : s.width >= 8 ? s.width / 4 - 0.3 : Math.max(1.2, s.width / 4 + 0.15), lanes: wide ? 2 : 1,
      limit: ring ? 17 : s.kind === 'aleja' ? 14 : s.kind === 'uliczka' ? 7 : 11,
      prio: ring ? 5 : s.kind === 'aleja' ? 4 : s.kind === 'uliczka' ? 1 : 2,
      walk: ring ? 2.2 : WALK[s.kind],
    });
  }
  for (const r of WILD_ROADS) {
    if (r.kind === 'szosa') out.push({ id: `w_${r.id}`, pts: roadAxis(r.id), width: 9, lane: 1.8, lanes: 1, limit: 16, prio: 3, city: false, walk: 0, snap: 30 });
  }
  for (const r of MASSIF_ROADS) out.push({ id: `m_${r.id}`, pts: thin(massifRoadXZ(r.pts)), width: 7.2, lane: 1.8, lanes: 1, limit: 10, prio: 2, city: false, walk: 0, snap: 30 });
  for (const e of extra) out.push(e);
  return out;
}

const CUT_CELL = 64;
/** Skrzyżowania bliżej siebie [m] są dla ruchu jednym: między nimi nie zmieści się autobus. */
const MERGE = 30;
const key = (i: number, j: number): number => (i + 4096) * 8192 + (j + 4096);

function segNear(x: number, z: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax, dz = bz - az;
  return Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
}

/** Wycina z dróg koła rond i dokłada pierścienie (ruch przeciwny do zegara na mapie). */
function roundabouts(sources: RoadSource[]): RoadSource[] {
  let list = sources;
  for (const q of CITY_SQUARES) {
    if (q.kind !== 'rondo') continue;
    const R = q.r * 0.72;
    const next: RoadSource[] = [];
    let used = 0;
    for (const s of list) {
      let run: Array<[number, number]> = [];
      let cut = false;
      const pieces: Array<Array<[number, number]>> = [];
      const inside = (p: readonly [number, number]): boolean => Math.hypot(p[0] - q.x, p[1] - q.z) < R;
      for (let i = 0; i < s.pts.length; i++) {
        const p = s.pts[i];
        if (i > 0) {
          // przecięcia odcinka z okręgiem
          const a = s.pts[i - 1];
          const dx = p[0] - a[0], dz = p[1] - a[1], fx = a[0] - q.x, fz = a[1] - q.z;
          const A = dx * dx + dz * dz, B = 2 * (fx * dx + fz * dz), C = fx * fx + fz * fz - R * R;
          const D = B * B - 4 * A * C;
          if (D > 0 && A > 0) {
            for (const t of [(-B - Math.sqrt(D)) / (2 * A), (-B + Math.sqrt(D)) / (2 * A)]) {
              if (t <= 0 || t >= 1) continue;
              const hit: [number, number] = [a[0] + dx * t, a[1] + dz * t];
              cut = true;
              if (run.length) {
                run.push(hit);
                pieces.push(run);
                run = [];
              } else run.push(hit);
            }
          }
        }
        if (!inside(p)) run.push([p[0], p[1]]);
        else cut = true;
      }
      if (!cut) {
        next.push(s);
        continue;
      }
      used++;
      if (run.length > 1) pieces.push(run);
      pieces.forEach((pts, k) => {
        if (pts.length > 1) next.push({ ...s, id: `${s.id}~${k}`, pts });
      });
    }
    if (used) {
      const pts: Array<[number, number]> = [];
      for (let i = 0; i <= 32; i++) {
        const a = -(i % 32) * (Math.PI / 16);
        pts.push([q.x + Math.cos(a) * R, q.z + Math.sin(a) * R]);
      }
      next.push({ id: `rondo:${q.id}`, pts, width: 7, lane: 0, lanes: 1, limit: 7, prio: 9, oneway: true, city: true, walk: 2.5, snap: 4 });
    }
    list = next;
  }
  return list;
}

export class RoadGraph {
  readonly nodes: RoadNode[] = [];
  readonly edges: RoadEdge[] = [];
  private readonly grid = new Map<number, number[]>();
  private readonly seen: Int32Array;
  private stamp = 0;
  /** CSR dla A*: wyjścia z węzłów (kod = odcinek*2 + kierunek wstecz) */
  readonly nx: Float64Array;
  readonly nz: Float64Array;
  readonly first: Int32Array;
  readonly to: Int32Array;
  readonly cost: Float32Array;
  readonly via: Int32Array;

  /** `solid` (obrysy budynków): gdy wewnętrzny pas szerokiej jezdni w coś wchodzi, zostaje zewnętrzny. */
  /** `merge`: skrzyżowania co kilkanaście metrów są jednym (dla ruchu; chodniki i trasy potrzebują prawdziwych). */
  constructor(sources: ReadonlyArray<RoadSource>, private readonly solid?: (x: number, z: number) => boolean, private readonly merge = false) {
    this.build(roundabouts([...sources]));
    for (const e of this.edges) {
      for (let k = 1; k < e.xs.length; k++) {
        const i0 = Math.floor(Math.min(e.xs[k - 1], e.xs[k]) / CUT_CELL), i1 = Math.floor(Math.max(e.xs[k - 1], e.xs[k]) / CUT_CELL);
        const j0 = Math.floor(Math.min(e.zs[k - 1], e.zs[k]) / CUT_CELL), j1 = Math.floor(Math.max(e.zs[k - 1], e.zs[k]) / CUT_CELL);
        for (let i = i0; i <= i1; i++) {
          for (let j = j0; j <= j1; j++) {
            const list = this.grid.get(key(i, j));
            if (list) list.push(e.id, k);
            else this.grid.set(key(i, j), [e.id, k]);
          }
        }
      }
    }
    this.seen = new Int32Array(this.edges.length);
    const n = this.nodes.length;
    this.nx = new Float64Array(n);
    this.nz = new Float64Array(n);
    this.first = new Int32Array(n + 1);
    const to: number[] = [], cost: number[] = [], via: number[] = [];
    this.nodes.forEach((node, i) => {
      this.nx[i] = node.x;
      this.nz[i] = node.z;
      this.first[i] = to.length;
      for (const id of node.edges) {
        const e = this.edges[id];
        for (const back of [0, 1]) {
          if ((back ? e.b : e.a) !== i || (back && e.oneway)) continue;
          const code = id * 2 + back;
          if (via.includes(code, this.first[i])) continue;
          to.push(back ? e.a : e.b);
          // boczne uliczki „dłuższe”, żeby trasy trzymały się głównych dróg
          cost.push((e.len / e.limit) * (e.prio <= 1 ? 1.35 : 1));
          via.push(code);
        }
      }
    });
    this.first[n] = to.length;
    this.to = Int32Array.from(to);
    this.cost = Float32Array.from(cost);
    this.via = Int32Array.from(via);
  }

  private readonly checked = new Set<number>();

  /** Sprawdzane przy pierwszym wjeździe na odcinek (obrysy budynków planują się leniwie). */
  checkLanes(e: RoadEdge): void {
    const solid = this.solid;
    if (!solid || !e.city || e.lanes < 2 || this.checked.has(e.id)) return;
    this.checked.add(e.id);
    for (let k = 1; k < e.xs.length; k++) {
      const dx = e.xs[k] - e.xs[k - 1], dz = e.zs[k] - e.zs[k - 1];
      const len = Math.hypot(dx, dz) || 1;
      const tx = dx / len, tz = dz / len;
      for (let d = 0; d <= len; d += 2) {
        for (const off of [-e.lane - 0.9, -e.lane, e.lane, e.lane + 0.9]) {
          if (!solid(e.xs[k - 1] + tx * d - tz * off, e.zs[k - 1] + tz * d + tx * off)) continue;
          e.lane *= 3;
          e.lanes = 1;
          return;
        }
      }
    }
  }

  private build(sources: RoadSource[]): void {
    sources.sort((a, b) => b.prio - a.prio);
    const S: Array<{ src: number; ax: number; az: number; bx: number; bz: number; s0: number; len: number }> = [];
    const cums: number[][] = [];
    const grid = new Map<number, number[]>();
    sources.forEach((src, si) => {
      const cum = [0];
      for (let k = 1; k < src.pts.length; k++) {
        const [ax, az] = src.pts[k - 1], [bx, bz] = src.pts[k];
        const len = Math.hypot(bx - ax, bz - az);
        cum.push(cum[k - 1] + len);
        const id = S.length;
        S.push({ src: si, ax, az, bx, bz, s0: cum[k - 1], len });
        for (let i = Math.floor(Math.min(ax, bx) / CUT_CELL); i <= Math.floor(Math.max(ax, bx) / CUT_CELL); i++) {
          for (let j = Math.floor(Math.min(az, bz) / CUT_CELL); j <= Math.floor(Math.max(az, bz) / CUT_CELL); j++) {
            const list = grid.get(key(i, j));
            if (list) list.push(id);
            else grid.set(key(i, j), [id]);
          }
        }
      }
      cums.push(cum);
    });

    // punkty cięcia: (droga, odległość, punkt)
    const cuts: Array<{ src: number; s: number; x: number; z: number }> = [];
    const cut = (src: number, s: number, x: number, z: number): void => {
      cuts.push({ src, s, x, z });
    };
    const done = new Set<number>();
    for (const list of grid.values()) {
      for (let m = 0; m < list.length; m++) {
        for (let n = m + 1; n < list.length; n++) {
          const i = list[m], j = list[n];
          const p = S[i], q = S[j];
          if (p.src === q.src) continue;
          const pair = i * 65536 + j;
          if (done.has(pair)) continue;
          done.add(pair);
          const rx = p.bx - p.ax, rz = p.bz - p.az, sx = q.bx - q.ax, sz = q.bz - q.az;
          const den = rx * sz - rz * sx;
          if (Math.abs(den) < 1e-9) continue;
          const t = ((q.ax - p.ax) * sz - (q.az - p.az) * sx) / den;
          const u = ((q.ax - p.ax) * rz - (q.az - p.az) * rx) / den;
          if (t < 0 || t > 1 || u < 0 || u > 1) continue;
          const x = p.ax + rx * t, z = p.az + rz * t;
          cut(p.src, p.s0 + p.len * t, x, z);
          cut(q.src, q.s0 + q.len * u, x, z);
        }
      }
    }
    sources.forEach((src, si) => {
      const total = cums[si][cums[si].length - 1];
      for (const end of [0, 1]) {
        const [x, z] = src.pts[end ? src.pts.length - 1 : 0];
        cut(si, end ? total : 0, x, z);
        let best = src.snap, hit = -1, ht = 0;
        const reach = Math.ceil(src.snap / CUT_CELL);
        const ci = Math.floor(x / CUT_CELL), cj = Math.floor(z / CUT_CELL);
        for (let i = ci - reach; i <= ci + reach; i++) {
          for (let j = cj - reach; j <= cj + reach; j++) {
            for (const id of grid.get(key(i, j)) ?? []) {
              const q = S[id];
              if (q.src === si) continue;
              const t = segNear(x, z, q.ax, q.az, q.bx, q.bz);
              const d = Math.hypot(x - q.ax - (q.bx - q.ax) * t, z - q.az - (q.bz - q.az) * t);
              if (d <= best) {
                best = d;
                hit = id;
                ht = t;
              }
            }
          }
        }
        if (hit >= 0) {
          const q = S[hit];
          // przyciągnięcie: oba punkty w jednym miejscu, więc wylądują w jednym węźle
          const px = q.ax + (q.bx - q.ax) * ht, pz = q.az + (q.bz - q.az) * ht;
          cut(q.src, q.s0 + q.len * ht, px, pz);
          cuts.push({ src: si, s: end ? total : 0, x: px, z: pz });
        }
      }
    });

    // sklejanie bliskich punktów w węzły
    const parent = cuts.map((_, i) => i);
    const find = (i: number): number => {
      while (parent[i] !== i) i = parent[i] = parent[parent[i]];
      return i;
    };
    const near = new Map<number, number[]>();
    const MERGE = 11;
    cuts.forEach((c, i) => {
      const ci = Math.floor(c.x / MERGE), cj = Math.floor(c.z / MERGE);
      for (let a = ci - 1; a <= ci + 1; a++) {
        for (let b = cj - 1; b <= cj + 1; b++) {
          for (const j of near.get(key(a, b)) ?? []) {
            const d = Math.hypot(cuts[j].x - c.x, cuts[j].z - c.z);
            if (d < MERGE || (c.src === cuts[j].src && Math.abs(c.s - cuts[j].s) < 0.01)) parent[find(i)] = find(j);
          }
        }
      }
      const k = key(ci, cj);
      const list = near.get(k);
      if (list) list.push(i);
      else near.set(k, [i]);
    });
    // końce drogi przyciągnięte na odległość: ten sam (droga, s) w jednym węźle
    const same = new Map<string, number>();
    cuts.forEach((c, i) => {
      const k = `${c.src}:${c.s.toFixed(2)}`;
      const j = same.get(k);
      if (j === undefined) same.set(k, i);
      else parent[find(i)] = find(j);
    });

    const nodeOf = new Map<number, number>();
    const sum: Array<[number, number, number]> = [];
    const perSrc: Array<Array<{ s: number; node: number }>> = sources.map(() => []);
    cuts.forEach((c, i) => {
      const root = find(i);
      let n = nodeOf.get(root);
      if (n === undefined) {
        nodeOf.set(root, (n = sum.length));
        sum.push([0, 0, 0]);
      }
      sum[n][0] += c.x;
      sum[n][1] += c.z;
      sum[n][2]++;
      perSrc[c.src].push({ s: c.s, node: n });
    });
    const nx = sum.map((v) => v[0] / v[2]), nz = sum.map((v) => v[1] / v[2]);

    interface Raw { a: number; b: number; pts: Array<[number, number]>; len: number; src: RoadSource; dead?: boolean }
    const raw: Raw[] = [];
    const pairs = new Map<number, Raw[]>();
    sources.forEach((src, si) => {
      const list = perSrc[si].sort((p, q) => p.s - q.s);
      const cum = cums[si];
      for (let k = 1; k < list.length; k++) {
        const from = list[k - 1], to = list[k];
        const a = from.node, b = to.node;
        const pts: Array<[number, number]> = [[nx[a], nz[a]]];
        const take = (x: number, z: number): void => {
          if (Math.hypot(x - nx[a], z - nz[a]) > 5 && Math.hypot(x - nx[b], z - nz[b]) > 5) pts.push([x, z]);
        };
        // węzeł bywa odsunięty od osi: kotwice 14 m za nim trzymają resztę odcinka na jezdni
        const room = to.s - from.s > 50;
        const lead = from.s + 14, trail = to.s - 14;
        const at = (i: number, s: number): void => {
          const t = (s - cum[i - 1]) / (cum[i] - cum[i - 1] || 1);
          take(src.pts[i - 1][0] + (src.pts[i][0] - src.pts[i - 1][0]) * t, src.pts[i - 1][1] + (src.pts[i][1] - src.pts[i - 1][1]) * t);
        };
        for (let i = 0; i < src.pts.length; i++) {
          if (room && i > 0) for (const s of [lead, trail]) if (cum[i - 1] < s - 1 && cum[i] > s + 1) at(i, s);
          if (cum[i] <= from.s + 0.5 || cum[i] >= to.s - 0.5) continue;
          take(src.pts[i][0], src.pts[i][1]);
        }
        pts.push([nx[b], nz[b]]);
        let len = 0;
        for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
        if (len < 0.5 || (a === b && len < 60)) continue;
        const pk = Math.min(a, b) * 65536 + Math.max(a, b);
        const twins = pairs.get(pk) ?? [];
        if (twins.some((t) => Math.abs(t.len - len) < 12 + len * 0.04)) continue;
        const e: Raw = { a, b, pts, len, src };
        twins.push(e);
        pairs.set(pk, twins);
        raw.push(e);
      }
    });
    // krótkie kikuty za skrzyżowaniem
    for (let pass = 0; pass < 3; pass++) {
      const deg = new Int32Array(sum.length);
      for (const e of raw) if (!e.dead) {
        deg[e.a]++;
        deg[e.b]++;
      }
      for (const e of raw) {
        if (!e.dead && !e.src.oneway && e.len < 30 && e.src.city && (deg[e.a] === 1 || deg[e.b] === 1)) e.dead = true;
      }
    }

    const map = new Map<number, number>();
    const node = (n: number): number => {
      let i = map.get(n);
      if (i === undefined) {
        map.set(n, (i = this.nodes.length));
        this.nodes.push({ x: nx[n], z: nz[n], edges: [], r: 0 });
      }
      return i;
    };
    for (const e of raw) {
      if (e.dead) continue;
      const n = e.pts.length;
      const xs = new Float64Array(n), zs = new Float64Array(n), cum = new Float64Array(n), vlim = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        xs[i] = e.pts[i][0];
        zs[i] = e.pts[i][1];
        if (i) cum[i] = cum[i - 1] + Math.hypot(xs[i] - xs[i - 1], zs[i] - zs[i - 1]);
        vlim[i] = e.src.limit;
      }
      for (let i = 1; i < n - 1; i++) {
        const ax = xs[i] - xs[i - 1], az = zs[i] - zs[i - 1], bx = xs[i + 1] - xs[i], bz = zs[i + 1] - zs[i];
        const turn = Math.abs(Math.atan2(ax * bz - az * bx, ax * bx + az * bz));
        if (turn > 0.12) vlim[i] = Math.max(3.2, Math.min(e.src.limit, Math.sqrt((2.4 * Math.max(6, Math.min(Math.hypot(ax, az), Math.hypot(bx, bz)))) / turn)));
      }
      const id = this.edges.length;
      const s = e.src;
      const a = node(e.a), b = node(e.b);
      this.edges.push({
        id, a, b, xs, zs, cum, vlim, len: cum[n - 1], width: s.width, lane: s.lane, lanes: s.lanes, limit: s.limit, prio: s.prio, ra: 0, rb: 0,
        oneway: !!s.oneway, city: s.city, ring: !!s.ring, rondo: s.id.startsWith('rondo:'), walk: s.walk, src: s.id,
      });
      this.nodes[a].edges.push(id);
      this.nodes[b].edges.push(id);
    }
    if (this.merge) this.mergeNodes();
    for (const n of this.nodes) {
      let half = 0;
      for (const id of n.edges) half = Math.max(half, this.edges[id].width / 2);
      const rondo = n.edges.some((id) => this.edges[id].rondo);
      n.r = rondo ? 5 : n.edges.length >= 3 ? half + 2.5 : n.edges.length === 2 ? 5 : 6;
    }
    this.nodes.forEach((n, i) => {
      for (const id of n.edges) {
        const e = this.edges[id];
        const r = this.setback(n, i, e);
        if (e.a === i) e.ra = r;
        if (e.b === i) e.rb = r;
      }
    });
    for (const e of this.edges) {
      const room = (e.len * 0.85) / (e.ra + e.rb);
      if (room < 1) {
        e.ra *= room;
        e.rb *= room;
      }
    }
  }

  /** Skleja skrzyżowania, między którymi nie zmieści się auto. */
  private mergeNodes(): void {
    const group = this.nodes.map((_, i) => [i]);
    const of = this.nodes.map((_, i) => i);
    const plain = (i: number): boolean => this.nodes[i].edges.length >= 3 && !this.nodes[i].edges.some((k) => this.edges[k].rondo);
    const short = this.edges.filter((e) => e.len < MERGE && e.a !== e.b && plain(e.a) && plain(e.b)).sort((p, q) => p.len - q.len);
    for (const e of short) {
      const a = of[e.a], b = of[e.b];
      if (a === b) continue;
      const all = [...group[a], ...group[b]];
      if (all.some((i) => all.some((j) => Math.hypot(this.nodes[i].x - this.nodes[j].x, this.nodes[i].z - this.nodes[j].z) > MERGE + 4))) continue;
      if (this.edges.some((o) => o.len > 60 && all.includes(o.a) && all.includes(o.b))) continue;
      group[a] = all;
      for (const i of group[b]) of[i] = a;
    }
    const edges = this.edges.filter((e) => of[e.a] !== of[e.b] || e.a === e.b);
    const nodes: RoadNode[] = [];
    const id = new Map<number, number>();
    const at = (n: number): number => {
      const g = of[n];
      let i = id.get(g);
      if (i === undefined) {
        id.set(g, (i = nodes.length));
        const l = group[g];
        nodes.push({ x: l.reduce((s, k) => s + this.nodes[k].x, 0) / l.length, z: l.reduce((s, k) => s + this.nodes[k].z, 0) / l.length, edges: [], r: 0 });
      }
      return i;
    };
    this.edges.length = 0;
    edges.forEach((e, i) => {
      e.id = i;
      e.a = at(e.a);
      e.b = at(e.b);
      nodes[e.a].edges.push(i);
      nodes[e.b].edges.push(i);
      this.edges.push(e);
    });
    this.nodes.length = 0;
    this.nodes.push(...nodes);
  }

  /** Kierunek odcinka wychodzącego z węzła `i`. */
  private heading(e: RoadEdge, i: number): number {
    const n = e.xs.length;
    return e.a === i ? Math.atan2(e.xs[1] - e.xs[0], e.zs[1] - e.zs[0]) : Math.atan2(e.xs[n - 2] - e.xs[n - 1], e.zs[n - 2] - e.zs[n - 1]);
  }

  /** Jak daleko przed węzłem staje się na `e`, by nie stać na pasie drogi dochodzącej pod ostrym kątem. */
  private setback(n: RoadNode, i: number, e: RoadEdge): number {
    if (n.edges.length < 3 || e.rondo) return n.r;
    const h = this.heading(e, i);
    const apart = (a: number, b: number): number => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
    let r = n.r;
    for (const k of n.edges) {
      const o = this.edges[k];
      if (k === e.id || o.rondo || apart(this.heading(o, i), h) > 1.1) continue;
      const out = { x: 0, z: 0, tx: 0, tz: 0 };
      for (let s = r; s < 48 && s < e.len; s++) {
        this.sample(e, e.a === i ? s : e.len - s, out);
        // pasy, którymi dojeżdża się do węzła (po prawej)
        let near = Infinity;
        for (let l = 0; l < e.lanes; l++) {
          const f = (e.a === i ? 1 : -1) * e.lane * (1 + 2 * l);
          const x = out.x + out.tz * f, z = out.z - out.tx * f;
          for (let q = 1; q < o.xs.length; q++) {
            const t = segNear(x, z, o.xs[q - 1], o.zs[q - 1], o.xs[q], o.zs[q]);
            near = Math.min(near, Math.hypot(o.xs[q - 1] + (o.xs[q] - o.xs[q - 1]) * t - x, o.zs[q - 1] + (o.zs[q] - o.zs[q - 1]) * t - z));
          }
        }
        r = s;
        if (near > o.width / 2 + 1.2) break;
      }
    }
    return r;
  }

  /** Punkt i styczna w odległości `s` od początku odcinka. */
  sample(e: RoadEdge, s: number, out: Sample): Sample {
    const cum = e.cum;
    let lo = 0, hi = cum.length - 1;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (cum[mid] <= s) lo = mid;
      else hi = mid;
    }
    const len = cum[hi] - cum[lo] || 1;
    const k = Math.max(0, Math.min(1, (s - cum[lo]) / len));
    const dx = e.xs[hi] - e.xs[lo], dz = e.zs[hi] - e.zs[lo];
    out.x = e.xs[lo] + dx * k;
    out.z = e.zs[lo] + dz * k;
    out.tx = dx / len;
    out.tz = dz / len;
    return out;
  }

  /** Odcinki przechodzące w promieniu `r` (kwadratowo, po komórkach); wynik w `into`, zwraca liczbę. */
  edgesNear(x: number, z: number, r: number, into: Int32Array): number {
    const stamp = ++this.stamp;
    let n = 0;
    for (let i = Math.floor((x - r) / CUT_CELL); i <= Math.floor((x + r) / CUT_CELL); i++) {
      for (let j = Math.floor((z - r) / CUT_CELL); j <= Math.floor((z + r) / CUT_CELL); j++) {
        const list = this.grid.get(key(i, j));
        if (!list) continue;
        for (let k = 0; k < list.length; k += 2) {
          const id = list[k];
          if (this.seen[id] === stamp || n >= into.length) continue;
          this.seen[id] = stamp;
          into[n++] = id;
        }
      }
    }
    return n;
  }

  /** Najbliższy punkt sieci w promieniu `max`; false, gdy nic nie ma. */
  nearest(x: number, z: number, max: number, out: Nearest): boolean {
    out.dist = max;
    out.edge = -1;
    for (let i = Math.floor((x - max) / CUT_CELL); i <= Math.floor((x + max) / CUT_CELL); i++) {
      for (let j = Math.floor((z - max) / CUT_CELL); j <= Math.floor((z + max) / CUT_CELL); j++) {
        const list = this.grid.get(key(i, j));
        if (!list) continue;
        for (let m = 0; m < list.length; m += 2) {
          const e = this.edges[list[m]], k = list[m + 1];
          const ax = e.xs[k - 1], az = e.zs[k - 1], bx = e.xs[k], bz = e.zs[k];
          const t = segNear(x, z, ax, az, bx, bz);
          const px = ax + (bx - ax) * t, pz = az + (bz - az) * t;
          const d = Math.hypot(x - px, z - pz);
          if (d > out.dist) continue;
          const len = e.cum[k] - e.cum[k - 1] || 1;
          out.dist = d;
          out.edge = e.id;
          out.s = e.cum[k - 1] + len * t;
          out.x = px;
          out.z = pz;
          out.tx = (bx - ax) / len;
          out.tz = (bz - az) / len;
        }
      }
    }
    return out.edge >= 0;
  }

  /** Numer spójnej składowej każdego węzła (kierunki pomijane). */
  components(): { of: Int32Array; sizes: number[] } {
    const of = new Int32Array(this.nodes.length).fill(-1);
    const sizes: number[] = [];
    for (let i = 0; i < this.nodes.length; i++) {
      if (of[i] >= 0) continue;
      const c = sizes.length;
      const stack = [i];
      of[i] = c;
      let n = 0;
      while (stack.length) {
        const k = stack.pop()!;
        n++;
        for (const id of this.nodes[k].edges) {
          const e = this.edges[id];
          const o = e.a === k ? e.b : e.a;
          if (of[o] < 0) {
            of[o] = c;
            stack.push(o);
          }
        }
      }
      sizes.push(n);
    }
    return { of, sizes };
  }
}

export interface PathGraph {
  readonly nx: Float64Array;
  readonly nz: Float64Array;
  readonly first: Int32Array;
  readonly to: Int32Array;
  readonly cost: Float32Array;
  readonly via: Int32Array;
}

/** A* na kopcu w tablicach typowanych; liczy się porcjami (`step`). */
export class PathFinder {
  private readonly g: Float32Array;
  private readonly from: Int32Array;
  private readonly came: Int32Array;
  private readonly mark: Int32Array;
  private readonly shut: Int32Array;
  private readonly heap: Int32Array;
  private readonly prio: Float32Array;
  private n = 0;
  private stamp = 0;
  private start = 0;
  private goal = 0;
  private ban = -1;
  private h = 0;
  /** dozwolone połączenie (np. chodnik nie wchodzi w ścianę) */
  allow: ((via: number) => boolean) | null = null;

  constructor(private readonly graph: PathGraph) {
    const nodes = graph.nx.length;
    this.g = new Float32Array(nodes);
    this.from = new Int32Array(nodes);
    this.came = new Int32Array(nodes);
    this.mark = new Int32Array(nodes);
    this.shut = new Int32Array(nodes);
    this.heap = new Int32Array(graph.to.length + 2);
    this.prio = new Float32Array(graph.to.length + 2);
  }

  /** `ban` = odcinek, którym nie wolno ruszyć (zawracanie); `h` = koszt na metr w linii prostej. */
  begin(start: number, goal: number, ban: number, h: number): void {
    this.stamp++;
    this.start = start;
    this.goal = goal;
    this.ban = ban;
    this.h = h;
    this.n = 0;
    this.g[start] = 0;
    this.mark[start] = this.stamp;
    this.push(start, 0);
  }

  private push(node: number, p: number): void {
    let i = this.n++;
    while (i > 0) {
      const up = (i - 1) >> 1;
      if (this.prio[up] <= p) break;
      this.heap[i] = this.heap[up];
      this.prio[i] = this.prio[up];
      i = up;
    }
    this.heap[i] = node;
    this.prio[i] = p;
  }

  private pop(): number {
    const top = this.heap[0];
    const node = this.heap[--this.n], p = this.prio[this.n];
    let i = 0;
    for (;;) {
      let c = i * 2 + 1;
      if (c >= this.n) break;
      if (c + 1 < this.n && this.prio[c + 1] < this.prio[c]) c++;
      if (this.prio[c] >= p) break;
      this.heap[i] = this.heap[c];
      this.prio[i] = this.prio[c];
      i = c;
    }
    this.heap[i] = node;
    this.prio[i] = p;
    return top;
  }

  /** 0 = liczy dalej, 1 = znaleziono, −1 = brak drogi. */
  step(budget: number): number {
    const G = this.graph;
    while (budget-- > 0) {
      if (!this.n) return -1;
      const k = this.pop();
      if (k === this.goal) return 1;
      if (this.shut[k] === this.stamp) continue;
      this.shut[k] = this.stamp;
      for (let i = G.first[k]; i < G.first[k + 1]; i++) {
        const via = G.via[i];
        if ((k === this.start && via >> 1 === this.ban) || (this.allow && !this.allow(via))) continue;
        const to = G.to[i];
        const g = this.g[k] + G.cost[i];
        if (this.mark[to] === this.stamp && g >= this.g[to]) continue;
        this.mark[to] = this.stamp;
        this.g[to] = g;
        this.from[to] = k;
        this.came[to] = via;
        this.push(to, g + Math.hypot(G.nx[to] - G.nx[this.goal], G.nz[to] - G.nz[this.goal]) * this.h);
      }
    }
    return 0;
  }

  /** Trasa po udanym `step`: kody odcinków od startu; zwraca ile zapisano (obcięte do pojemności). */
  path(into: Int32Array): number {
    let len = 0;
    for (let k = this.goal; k !== this.start; k = this.from[k]) len++;
    let i = len;
    for (let k = this.goal; k !== this.start; k = this.from[k]) {
      if (--i < into.length) into[i] = this.came[k];
    }
    return Math.min(len, into.length);
  }
}
