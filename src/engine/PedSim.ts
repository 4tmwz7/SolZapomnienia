/**
 * PedSim.ts — przechodnie Solnogrodu (bez rysowania): graf chodników po obu stronach ulic
 * z przejściami przy skrzyżowaniach, trasy do celów (A*), omijanie ludzi i przeszkód,
 * rozglądanie się przed jezdnią i uskok przed autem. Pula stała, bez alokacji w klatce.
 */
import { CITY_SQUARES } from '../data/cityStreets';
import { cityFootprints } from './CityPlan';
import { lineFree, newSteer, steerTo, type FreeFn, type Steer } from './LocalSteer';
import { PathFinder, type PathGraph, type RoadGraph, type Sample } from './RoadGraph';

export interface WalkEdge {
  a: number;
  b: number;
  xs: Float64Array;
  zs: Float64Array;
  cum: Float64Array;
  len: number;
  cross: boolean;
  /** 0 nie sprawdzony, 1 przejezdny, 2 wchodzi w budynek */
  state: number;
}

/** Czy punkt leży w obrysie budynku (z zapasem `pad`), także obróconego. */
export function citySolid(x: number, z: number, pad = 0.3): boolean {
  for (const r of cityFootprints(Math.floor(x / 250), Math.floor(z / 250))) {
    if (x <= r.x0 - pad || x >= r.x1 + pad || z <= r.z0 - pad || z >= r.z1 + pad) continue;
    if (r.ux === undefined) return true;
    const dx = x - (r.x0 + r.x1) / 2, dz = z - (r.z0 + r.z1) / 2;
    if (Math.abs(dx * r.ux + dz * r.uz!) < r.hx! + pad && Math.abs(-dx * r.uz! + dz * r.ux) < r.hz! + pad) return true;
  }
  return false;
}

const RONDA = CITY_SQUARES.filter((q) => q.kind === 'rondo');
/** Tarcza ronda to jezdnia: punkt chodnika wypycha się na jej brzeg. */
function offRondo(x: number, z: number): readonly [number, number] {
  for (const q of RONDA) {
    const d = Math.hypot(x - q.x, z - q.z);
    if (d < q.r + 1.3 && d > 0.1) return [q.x + ((x - q.x) / d) * (q.r + 1.3), q.z + ((z - q.z) / d) * (q.r + 1.3)];
  }
  return [x, z];
}

interface Corner { edge: number; end: number; ang: number; dx: number; dz: number; o: number }

export class SidewalkGraph implements PathGraph {
  readonly edges: WalkEdge[] = [];
  readonly nx: Float64Array;
  readonly nz: Float64Array;
  readonly first: Int32Array;
  readonly to: Int32Array;
  readonly cost: Float32Array;
  readonly via: Int32Array;
  private readonly grid = new Map<number, number[]>();

  /** `solid` — czy punkt leży w budynku (statyczne obrysy). */
  constructor(roads: RoadGraph, private readonly solid: (x: number, z: number) => boolean) {
    const xs: number[] = [], zs: number[] = [];
    const node = (px: number, pz: number): number => {
      const [x, z] = offRondo(px, pz);
      xs.push(x);
      zs.push(z);
      return xs.length - 1;
    };
    /** narożniki: [odcinek*2+koniec] → węzeł po prawej i po lewej (patrząc od tego końca) */
    const right = new Int32Array(roads.edges.length * 2).fill(-1);
    const left = new Int32Array(roads.edges.length * 2).fill(-1);
    const add = (a: number, b: number, pts: number[], cross: boolean): void => {
      const n = pts.length / 2;
      const ex = new Float64Array(n), ez = new Float64Array(n), cum = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        ex[i] = pts[i * 2];
        ez[i] = pts[i * 2 + 1];
        if (i) cum[i] = cum[i - 1] + Math.hypot(ex[i] - ex[i - 1], ez[i] - ez[i - 1]);
      }
      this.edges.push({ a, b, xs: ex, zs: ez, cum, len: cum[n - 1], cross, state: 0 });
    };
    const at: Sample = { x: 0, z: 0, tx: 0, tz: 1 };
    for (const [ni, n] of roads.nodes.entries()) {
      const list: Corner[] = [];
      for (const id of new Set(n.edges)) {
        const e = roads.edges[id];
        if (!e.walk) continue;
        for (const end of [0, 1]) {
          if ((end ? e.b : e.a) !== ni) continue;
          const s = Math.min(9, e.len);
          roads.sample(e, end ? e.len - s : s, at);
          const l = Math.hypot(at.x - n.x, at.z - n.z) || 1;
          const dx = (at.x - n.x) / l, dz = (at.z - n.z) / l;
          list.push({ edge: id, end, ang: Math.atan2(dz, dx), dx, dz, o: e.width / 2 + e.walk * 0.5 });
        }
      }
      if (!list.length) continue;
      list.sort((p, q) => p.ang - q.ang);
      const m = list.length;
      const corners: number[] = [];
      if (m === 1) {
        const c = list[0];
        corners.push(node(n.x - c.dz * c.o, n.z + c.dx * c.o), node(n.x + c.dz * c.o, n.z - c.dx * c.o));
        right[c.edge * 2 + c.end] = corners[0];
        left[c.edge * 2 + c.end] = corners[1];
        add(corners[0], corners[1], [xs[corners[0]], zs[corners[0]], xs[corners[1]], zs[corners[1]]], true);
        continue;
      }
      for (let i = 0; i < m; i++) {
        const p = list[i], q = list[(i + 1) % m];
        // prawa krawężnica p i lewa q
        const ax = n.x - p.dz * p.o, az = n.z + p.dx * p.o;
        const bx = n.x + q.dz * q.o, bz = n.z - q.dx * q.o;
        const den = p.dx * q.dz - p.dz * q.dx;
        let x = (ax + bx) / 2, z = (az + bz) / 2;
        if (Math.abs(den) > 0.2) {
          const t = ((bx - ax) * q.dz - (bz - az) * q.dx) / den;
          if (t > -(p.o + q.o) && t < 34) {
            x = ax + p.dx * t;
            z = az + p.dz * t;
          }
        }
        const c = node(x, z);
        corners.push(c);
        right[p.edge * 2 + p.end] = c;
        left[q.edge * 2 + q.end] = c;
      }
      // przejścia w poprzek każdej ulicy
      for (let i = 0; i < m; i++) {
        const c = list[i];
        if (roads.edges[c.edge].rondo) continue;
        const a = left[c.edge * 2 + c.end], b = right[c.edge * 2 + c.end];
        if (a === b || (m === 2 && i === 1)) continue;
        add(a, b, [xs[a], zs[a], xs[b], zs[b]], true);
      }
    }
    for (const e of roads.edges) {
      if (!e.walk) continue;
      // strona 1 = po prawej w kierunku a→b
      for (const side of [1, -1]) {
        if (side < 0 && e.rondo) continue;
        const a = side > 0 ? right[e.id * 2] : left[e.id * 2];
        const b = side > 0 ? left[e.id * 2 + 1] : right[e.id * 2 + 1];
        if (a < 0 || b < 0) continue;
        const off = (e.width / 2 + e.walk * 0.5) * side;
        const ta = Math.max(1, Math.hypot(xs[a] - e.xs[0], zs[a] - e.zs[0]));
        const last = e.xs.length - 1;
        const tb = e.len - Math.max(1, Math.hypot(xs[b] - e.xs[last], zs[b] - e.zs[last]));
        const pts = [xs[a], zs[a]];
        for (let i = 1; i < last; i++) {
          if (e.cum[i] <= ta || e.cum[i] >= tb) continue;
          const dx = e.xs[i + 1] - e.xs[i - 1], dz = e.zs[i + 1] - e.zs[i - 1];
          const l = Math.hypot(dx, dz) || 1;
          pts.push(...offRondo(e.xs[i] - (dz / l) * off, e.zs[i] + (dx / l) * off));
        }
        pts.push(xs[b], zs[b]);
        add(a, b, pts, false);
      }
    }

    const n = xs.length;
    this.nx = Float64Array.from(xs);
    this.nz = Float64Array.from(zs);
    const out: number[][] = Array.from({ length: n }, () => []);
    this.edges.forEach((e, i) => {
      out[e.a].push(i * 2);
      out[e.b].push(i * 2 + 1);
    });
    this.first = new Int32Array(n + 1);
    const to: number[] = [], cost: number[] = [], via: number[] = [];
    out.forEach((list, k) => {
      this.first[k] = to.length;
      for (const code of list) {
        const e = this.edges[code >> 1];
        to.push(code & 1 ? e.a : e.b);
        // przejście przez jezdnię „kosztuje” trochę więcej
        cost.push(e.len + (e.cross ? 9 : 0));
        via.push(code);
      }
      const gi = Math.floor(xs[k] / 80) * 100003 + Math.floor(zs[k] / 80);
      const g = this.grid.get(gi);
      if (g) g.push(k);
      else this.grid.set(gi, [k]);
    });
    this.first[n] = to.length;
    this.to = Int32Array.from(to);
    this.cost = Float32Array.from(cost);
    this.via = Int32Array.from(via);
  }

  /** Czy odcinek chodnika jest wolny od budynków (liczone przy pierwszym pytaniu). */
  /** Obrysy liczą się leniwie i drogo, więc sprawdzamy tylko chodniki w pobliżu gracza. */
  focusX = 0;
  focusZ = 0;
  reach = Infinity;
  private budget = 0;

  /** Na początku kroku: ile nowych odcinków wolno sprawdzić w tej klatce. */
  frame(x: number, z: number, budget: number): void {
    this.focusX = x;
    this.focusZ = z;
    this.reach = 280;
    this.budget = budget;
  }

  open(id: number): boolean {
    const e = this.edges[id];
    if (!e.state) {
      if (Math.abs(e.xs[0] - this.focusX) > this.reach || Math.abs(e.zs[0] - this.focusZ) > this.reach || (this.reach < Infinity && this.budget-- <= 0)) return true;
      e.state = 1;
      for (let i = 1; i < e.xs.length && e.state === 1; i++) {
        const len = e.cum[i] - e.cum[i - 1];
        const n = Math.max(1, Math.ceil(len / 1.5));
        for (let k = 0; k <= n; k++) {
          if (!this.solid(e.xs[i - 1] + ((e.xs[i] - e.xs[i - 1]) * k) / n, e.zs[i - 1] + ((e.zs[i] - e.zs[i - 1]) * k) / n)) continue;
          e.state = 2;
          break;
        }
      }
    }
    return e.state === 1;
  }

  /** Punkt chodnika `s` metrów od początku w kierunku jazdy `back`. */
  sample(id: number, back: number, s: number, out: Sample): Sample {
    const e = this.edges[id];
    const at = Math.max(0, Math.min(e.len, back ? e.len - s : s));
    let i = 1;
    while (i < e.cum.length - 1 && e.cum[i] < at) i++;
    const len = e.cum[i] - e.cum[i - 1] || 1;
    const k = (at - e.cum[i - 1]) / len;
    const dx = e.xs[i] - e.xs[i - 1], dz = e.zs[i] - e.zs[i - 1];
    out.x = e.xs[i - 1] + dx * k;
    out.z = e.zs[i - 1] + dz * k;
    out.tx = ((back ? -1 : 1) * dx) / len;
    out.tz = ((back ? -1 : 1) * dz) / len;
    return out;
  }

  nearestNode(x: number, z: number): number {
    let best = -1, bd = Infinity;
    const ci = Math.floor(x / 80), cj = Math.floor(z / 80);
    for (let i = ci - 1; i <= ci + 1; i++) {
      for (let j = cj - 1; j <= cj + 1; j++) {
        const list = this.grid.get(i * 100003 + j);
        if (!list) continue;
        for (const k of list) {
          const d = (this.nx[k] - x) ** 2 + (this.nz[k] - z) ** 2;
          if (d < bd) {
            bd = d;
            best = k;
          }
        }
      }
    }
    return best;
  }

  /** Węzły w kwadracie o boku 2r; zwraca liczbę. */
  nodesNear(x: number, z: number, r: number, into: Int32Array): number {
    let n = 0;
    for (let i = Math.floor((x - r) / 80); i <= Math.floor((x + r) / 80); i++) {
      for (let j = Math.floor((z - r) / 80); j <= Math.floor((z + r) / 80); j++) {
        const list = this.grid.get(i * 100003 + j);
        if (!list) continue;
        for (let k = 0; k < list.length && n < into.length; k++) into[n++] = list[k];
      }
    }
    return n;
  }
}

export const PED_MAX = 80;
const ROUTE = 64;

export const PED_WALK = 0;
export const PED_STAND = 1;
export const PED_WAIT = 2;

export interface Ped {
  readonly id: number;
  on: boolean;
  x: number; z: number; yaw: number;
  /** tempo marszu i faktyczna prędkość w ostatnim kroku */
  speed: number;
  moved: number;
  state: number;
  timer: number;
  /** czeka na stojąco po dojściu: cel */
  errand: number;
  edge: number;
  back: number;
  s: number;
  off: number;
  offT: number;
  readonly route: Int32Array;
  ri: number;
  rn: number;
  stuck: number;
  jx: number; jz: number; jump: number;
  readonly steer: Steer;
}

/** Cel spaceru: przystanek, sklep, ławka. */
export interface Poi { x: number; z: number }

export interface PedWorld {
  free: FreeFn;
  unseen(x: number, z: number): boolean;
  /** czy przez jezdnię w (x,z) można teraz przejść */
  crossingClear(x: number, z: number): boolean;
  random(): number;
}

export interface Threat {
  foot: boolean;
  x: number; z: number;
  car: boolean;
  cx: number; cz: number;
  vx: number; vz: number;
  hx: number; hz: number;
}

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

export class PedSim {
  readonly peds: Ped[] = [];
  readonly pois: Poi[] = [];
  private readonly finder: PathFinder;
  private readonly queue: number[] = [];
  private searching = -1;
  private readonly near = new Int32Array(500);
  private nearN = 0;
  private nearT = 0;
  private readonly head = new Int32Array(256);
  private readonly link = new Int32Array(PED_MAX);
  private readonly tmp: Sample = { x: 0, z: 0, tx: 0, tz: 1 };
  private time = 0;
  private frame = 0;
  private px = 0;
  private pz = 0;

  constructor(readonly walks: SidewalkGraph, private readonly world: PedWorld) {
    this.finder = new PathFinder(walks);
    this.finder.allow = (via) => walks.open(via >> 1);
    for (let id = 0; id < PED_MAX; id++) {
      this.peds.push({ id, on: false, x: 0, z: 0, yaw: 0, speed: 1.2, moved: 0, state: PED_WALK, timer: 0, errand: 0, edge: 0, back: 0, s: 0, off: 0, offT: 0, route: new Int32Array(ROUTE), ri: 0, rn: 0, stuck: 0, jx: 0, jz: 0, jump: 0, steer: newSteer() });
    }
  }

  reset(): void {
    for (const p of this.peds) p.on = false;
    this.queue.length = 0;
    this.searching = -1;
    this.nearT = 0;
  }

  private endNode(p: Ped): number {
    const e = this.walks.edges[p.edge];
    return p.back ? e.a : e.b;
  }

  private routes(): void {
    if (this.searching < 0) {
      const id = this.queue.shift();
      if (id === undefined) return;
      const p = this.peds[id];
      if (!p.on || !this.nearN) return;
      const W = this.walks;
      const from = this.endNode(p);
      let goal = -1;
      for (let tries = 0; tries < 6 && goal < 0; tries++) {
        if (this.pois.length && this.world.random() < 0.6) {
          const q = this.pois[(this.world.random() * this.pois.length) | 0];
          if (Math.hypot(q.x - p.x, q.z - p.z) < 260) goal = W.nearestNode(q.x, q.z);
        } else {
          const k = this.near[(this.world.random() * this.nearN) | 0];
          if (Math.hypot(W.nx[k] - p.x, W.nz[k] - p.z) > 30) goal = k;
        }
        if (goal === from) goal = -1;
      }
      if (goal < 0) return;
      this.finder.begin(from, goal, -1, 1);
      this.searching = id;
      return;
    }
    const done = this.finder.step(500);
    if (!done) return;
    const p = this.peds[this.searching];
    this.searching = -1;
    if (done < 0 || !p.on) return;
    p.rn = this.finder.path(p.route);
    p.ri = 0;
  }

  /** Następny odcinek z trasy; bez trasy — dowolny otwarty, najlepiej nie ten sam. */
  private advance(p: Ped): void {
    const W = this.walks;
    const node = this.endNode(p);
    if (p.ri < p.rn) {
      const code = p.route[p.ri];
      const e = W.edges[code >> 1];
      if ((code & 1 ? e.b : e.a) === node) {
        p.ri++;
        this.enter(p, code >> 1, code & 1);
        return;
      }
      p.rn = p.ri = 0;
    }
    if (p.rn && p.ri >= p.rn) {
      // doszedł do celu
      p.rn = p.ri = 0;
      p.state = PED_STAND;
      p.timer = 4 + this.world.random() * 22;
      return;
    }
    let pick = -1, count = 0;
    for (let i = W.first[node]; i < W.first[node + 1]; i++) {
      const code = W.via[i];
      if (code >> 1 === p.edge || !W.open(code >> 1) || W.edges[code >> 1].cross) continue;
      if (this.world.random() * ++count < 1) pick = code;
    }
    if (pick >= 0) this.enter(p, pick >> 1, pick & 1);
    else {
      p.back ^= 1;
      p.s = 0;
    }
    this.queue.push(p.id);
  }

  private enter(p: Ped, edge: number, back: number): void {
    p.edge = edge;
    p.back = back;
    p.s = 0;
    if (this.walks.edges[edge].cross) {
      p.state = PED_WAIT;
      p.timer = 0.6;
      p.off = p.offT = 0;
    }
  }

  private spawn(p: Ped, force: boolean): boolean {
    const W = this.walks;
    const rnd = this.world.random;
    for (let tries = 0; tries < 8; tries++) {
      const k = this.near[(rnd() * this.nearN) | 0];
      const n = W.first[k + 1] - W.first[k];
      if (!n) continue;
      const code = W.via[W.first[k] + ((rnd() * n) | 0)];
      const e = W.edges[code >> 1];
      if (e.cross || !W.open(code >> 1)) continue;
      const s = rnd() * e.len;
      W.sample(code >> 1, code & 1, s, this.tmp);
      const x = this.tmp.x, z = this.tmp.z;
      const d = Math.hypot(x - this.px, z - this.pz);
      if (d > (force ? 130 : 170) || d < 6 || (!force && !this.world.unseen(x, z)) || !this.world.free(x, z)) continue;
      p.on = true;
      p.x = x;
      p.z = z;
      p.yaw = Math.atan2(this.tmp.tx, this.tmp.tz);
      p.edge = code >> 1;
      p.back = code & 1;
      p.s = s;
      p.speed = 1.05 + rnd() * 0.45;
      p.state = PED_WALK;
      p.off = p.offT = (rnd() - 0.5) * 0.8;
      p.rn = p.ri = 0;
      p.stuck = p.jump = p.moved = p.timer = 0;
      p.steer.t = 0;
      this.queue.push(p.id);
      return true;
    }
    return false;
  }

  private step(p: Ped, dt: number, threat: Threat, detailed: boolean): void {
    const W = this.walks;
    p.moved = 0;
    // uskok przed nadjeżdżającym autem gracza
    if (detailed && threat.car) {
      const speed = Math.hypot(threat.vx, threat.vz);
      if (speed > 2) {
        const rx = p.x - threat.cx, rz = p.z - threat.cz;
        const ahead = (rx * threat.vx + rz * threat.vz) / speed;
        const lat = (-rx * threat.vz + rz * threat.vx) / speed;
        if (ahead > 0 && (ahead - threat.hz) / speed < 1.2 && Math.abs(lat) < threat.hx + 0.9) {
          const side = lat >= 0 ? 1 : -1;
          p.jx = (-threat.vz / speed) * side;
          p.jz = (threat.vx / speed) * side;
          p.jump = 0.45;
        }
      }
    }
    if (p.jump > 0) {
      p.jump -= dt;
      const x = p.x + p.jx * 4.2 * dt, z = p.z + p.jz * 4.2 * dt;
      if (this.world.free(x, z)) {
        p.x = x;
        p.z = z;
        p.moved = 4.2;
      }
      p.yaw = Math.atan2(p.jx, p.jz);
      if (p.jump <= 0) p.steer.t = 0;
      return;
    }
    if (p.state === PED_STAND) {
      p.timer -= dt;
      if (p.timer <= 0) {
        p.state = PED_WALK;
        this.queue.push(p.id);
      }
      return;
    }
    const e = W.edges[p.edge];
    if (p.state === PED_WAIT) {
      p.timer -= dt;
      W.sample(p.edge, p.back, 0, this.tmp);
      // rozgląda się w lewo i w prawo
      const look = Math.atan2(this.tmp.tx, this.tmp.tz) + (p.timer > 0.35 ? 1.1 : p.timer > 0.05 ? -1.1 : 0);
      p.yaw += wrap(look - p.yaw) * Math.min(1, dt * 7);
      if (p.timer <= 0) {
        W.sample(p.edge, p.back, e.len / 2, this.tmp);
        if (this.world.crossingClear(this.tmp.x, this.tmp.z)) p.state = PED_WALK;
        else p.timer = 0.6;
      }
      return;
    }

    // punkt prowadzący na chodniku, kawałek przed sobą
    W.sample(p.edge, p.back, p.s + 0.9, this.tmp);
    const tx = this.tmp.tx, tz = this.tmp.tz;
    let goalX = this.tmp.x - tz * p.off, goalZ = this.tmp.z + tx * p.off;
    let want = e.cross ? p.speed * 1.15 : p.speed;

    if (detailed) {
      let push = 0;
      if (threat.foot) {
        const dx = threat.x - p.x, dz = threat.z - p.z;
        const along = dx * tx + dz * tz, lat = -dx * tz + dz * tx;
        if (along > -0.3 && along < 2.4 && Math.abs(lat) < 0.9) push = lat > 0 ? -1.1 : 1.1;
      }
      // inni piesi: mijamy po prawej i nie nachodzimy na siebie
      const ci = Math.floor(p.x / 4), cj = Math.floor(p.z / 4);
      for (let i = ci - 1; i <= ci + 1; i++) {
        for (let j = cj - 1; j <= cj + 1; j++) {
          for (let k = this.head[(i * 31 + j) & 255]; k >= 0; k = this.link[k]) {
            const o = this.peds[k];
            if (o === p || !o.on || Math.floor(o.x / 4) !== i || Math.floor(o.z / 4) !== j) continue;
            const dx = o.x - p.x, dz = o.z - p.z;
            const along = dx * tx + dz * tz, lat = -dx * tz + dz * tx;
            if (along > 0 && along < 2.2 && Math.abs(lat) < 0.6) push = 0.7;
            const d = Math.hypot(dx, dz);
            if (d < 0.55 && d > 1e-3) {
              const nx = p.x - (dx / d) * (0.55 - d) * 0.5, nz = p.z - (dz / d) * (0.55 - d) * 0.5;
              if (this.world.free(nx, nz)) {
                p.x = nx;
                p.z = nz;
              }
            }
          }
        }
      }
      if (push) p.offT = push;
      else if (Math.abs(p.offT) > 0.5) p.offT *= 1 - Math.min(1, dt * 0.6);
      p.off += Math.max(-1.2 * dt, Math.min(1.2 * dt, p.offT - p.off));
      // coś stoi na drodze (latarnia, kiosk): obejście po siatce
      if (p.steer.t > 0 || !lineFree(this.world.free, p.x, p.z, goalX, goalZ, 2)) {
        W.sample(p.edge, p.back, p.s + 4.5, this.tmp);
        const s = steerTo(this.world.free, p.x, p.z, this.tmp.x, this.tmp.z, p.steer, dt, 4.5);
        goalX = s.x;
        goalZ = s.z;
      }
      if (threat.foot && (threat.x - p.x) ** 2 + (threat.z - p.z) ** 2 < 0.9 && (threat.x - p.x) * tx + (threat.z - p.z) * tz > 0 && !e.cross) want = 0;
    }

    const dx = goalX - p.x, dz = goalZ - p.z;
    const d = Math.hypot(dx, dz);
    const ox = p.x, oz = p.z;
    if (d > 0.02 && want > 0) {
      // płynny skręt: idziemy tam, gdzie patrzymy
      p.yaw += wrap(Math.atan2(dx, dz) - p.yaw) * Math.min(1, dt * 9);
      const step = want * dt;
      const x = p.x + Math.sin(p.yaw) * step, z = p.z + Math.cos(p.yaw) * step;
      if (!detailed || this.world.free(x, z)) {
        p.x = x;
        p.z = z;
      } else {
        const sx = p.x + (dx / d) * step, sz = p.z + (dz / d) * step;
        if (this.world.free(sx, sz)) {
          p.x = sx;
          p.z = sz;
        }
      }
    }
    p.moved = Math.hypot(p.x - ox, p.z - oz) / dt;
    // postęp po chodniku: rzut na styczną, więc na zakrętach nie zostajemy w tyle
    W.sample(p.edge, p.back, p.s, this.tmp);
    const along = (p.x - this.tmp.x) * this.tmp.tx + (p.z - this.tmp.z) * this.tmp.tz;
    if (along > 0) p.s += Math.min(along, want * dt * 2);
    if (p.s >= e.len - 0.4) this.advance(p);

    p.stuck = p.moved < p.speed * 0.3 ? p.stuck + dt : 0;
    if (p.stuck > 3) {
      // nie przejdzie: wraca i wybiera inną drogę
      p.stuck = 0;
      p.back ^= 1;
      p.s = Math.max(0, W.edges[p.edge].len - p.s);
      p.rn = p.ri = 0;
      p.steer.t = 0;
      this.queue.push(p.id);
    }
  }

  update(dt: number, px: number, pz: number, want: number, force: boolean, threat: Threat): void {
    this.time += dt;
    this.frame++;
    this.px = px;
    this.pz = pz;
    this.walks.frame(px, pz, force ? 600 : 24);
    if (force || this.time >= this.nearT) {
      this.nearT = this.time + 0.7;
      this.nearN = this.walks.nodesNear(px, pz, 150, this.near);
      if (this.nearN) {
        let have = 0;
        for (let i = 0; i < this.peds.length; i++) if (this.peds[i].on) have++;
        for (let i = 0; i < this.peds.length && have < want; i++) if (!this.peds[i].on && this.spawn(this.peds[i], force)) have++;
      }
    }
    this.head.fill(-1);
    for (let i = 0; i < this.peds.length; i++) {
      const p = this.peds[i];
      if (!p.on) continue;
      const k = (Math.floor(p.x / 4) * 31 + Math.floor(p.z / 4)) & 255;
      this.link[i] = this.head[k];
      this.head[k] = i;
    }
    this.routes();
    for (let i = 0; i < this.peds.length; i++) {
      const p = this.peds[i];
      if (!p.on) continue;
      const d = (p.x - px) ** 2 + (p.z - pz) ** 2;
      if (d > 230 * 230) {
        p.on = false;
        continue;
      }
      const far = d > 90 * 90;
      if (far && (this.frame + i) % 3) continue;
      this.step(p, Math.min(0.15, far ? dt * 3 : dt), threat, !far);
    }
  }
}
