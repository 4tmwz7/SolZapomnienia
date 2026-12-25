/**
 * TrafficSim.ts — auta NPC na grafie dróg (bez rysowania): trasa do celu (A*), prawy pas po łuku,
 * odstęp jak w modelu IDM, rezerwacje skrzyżowań z pierwszeństwem, omijanie stojącej przeszkody
 * i rozwiązywanie zakleszczeń bez przenikania. Pula stała, bez alokacji w klatce.
 */
import { boxesOverlap } from './Collision';
import { PathFinder, type RoadEdge, type RoadGraph, type Sample } from './RoadGraph';

export const CAR_MAX = 44;
const ROUTE = 96;
const SAMPLES = 22;
const HASH = 40;

/** 0 = ulica miejska, 1 = obwodnica, 2 = droga poza miastem. */
export type CarKind = 0 | 1 | 2;

export interface Car {
  readonly id: number;
  on: boolean;
  kind: CarKind;
  /** numer modelu we flocie */
  model: number;
  hx: number;
  hz: number;
  bus: boolean;
  x: number; y: number; z: number; yaw: number;
  v: number;
  vmax: number;
  accel: number;
  edge: number;
  back: number;
  /** droga przejechana po odcinku w kierunku jazdy */
  s: number;
  lane: number;
  /** przesunięcie w bok (omijanie) i jego cel */
  lat: number;
  latT: number;
  passing: number;
  turning: boolean;
  u: number;
  /** łuk przez skrzyżowanie: P0, P1, P2 */
  readonly c: Float64Array;
  clen: number;
  cv: number;
  next: number;
  nextBack: number;
  side: number;
  readonly route: Int32Array;
  ri: number;
  rn: number;
  queued: boolean;
  avoid: number;
  held: number;
  heldIn: number;
  heldOut: number;
  readonly h: Float64Array;
  want: number;
  waitT: number;
  stopped: number;
  blocker: number;
  playerT: number;
  creep: number;
  /** cofanie, żeby rozplątać zator, i przerwa przed ponownym wjazdem */
  reverse: number;
  cool: number;
  /** jak długo nie ruszył do przodu (cofanie nie zeruje) */
  jam: number;
  pause: number;
  served: unknown;
  blink: number;
  braking: boolean;
  skip: number;
}

export interface TrafficWorld {
  /** wysokość poza miastem */
  height(x: number, z: number): number;
  /** czy zmiana w (x,z) jest poza wzrokiem gracza */
  unseen(x: number, z: number): boolean;
  honk?(x: number, z: number): void;
  /** odległość do przystanku przed autobusem albo −1 */
  stopAhead?(car: Car): number;
  serve?(car: Car): void;
  random(): number;
}

export interface Fleet {
  hx: ArrayLike<number>;
  hz: ArrayLike<number>;
  cars: readonly number[];
  heavy: readonly number[];
  bus: number;
  truck: readonly number[];
  tractor: number;
}

/** Przeszkody spoza ruchu: gracz, jego auto, piesi. */
export class Obstacles {
  static readonly MAX = 180;
  n = 0;
  readonly x = new Float32Array(Obstacles.MAX);
  readonly z = new Float32Array(Obstacles.MAX);
  readonly r = new Float32Array(Obstacles.MAX);
  readonly speed = new Float32Array(Obstacles.MAX);
  /** 0 = pieszy, 1 = gracz, 2 = auto gracza */
  readonly kind = new Uint8Array(Obstacles.MAX);
  add(x: number, z: number, r: number, speed: number, kind: number): void {
    if (this.n >= Obstacles.MAX) return;
    const i = this.n++;
    this.x[i] = x;
    this.z[i] = z;
    this.r[i] = r;
    this.speed[i] = speed;
    this.kind[i] = kind;
  }
}

interface NodeState { hold: number[]; want: number[] }

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);

export class TrafficSim {
  readonly cars: Car[] = [];
  readonly obstacles = new Obstacles();
  private readonly finder: PathFinder;
  private readonly queue: number[] = [];
  private searching = -1;
  private readonly nodes = new Map<number, NodeState>();
  private readonly near = new Int32Array(600);
  private nearN = 0;
  private nearT = 0;
  private readonly head = new Int32Array(256);
  private readonly link = new Int32Array(CAR_MAX);
  private readonly around = new Int32Array(CAR_MAX);
  private aroundN = 0;
  private readonly sx = new Float32Array(SAMPLES);
  private readonly sz = new Float32Array(SAMPLES);
  private readonly stx = new Float32Array(SAMPLES);
  private readonly stz = new Float32Array(SAMPLES);
  private readonly sd = new Float32Array(SAMPLES);
  private sn = 0;
  private readonly tmp: Sample = { x: 0, z: 0, tx: 0, tz: 1 };
  private readonly at: Sample = { x: 0, z: 0, tx: 0, tz: 1 };
  private gap = 0;
  private lead = 0;
  private hit = -1;
  private hitStatic = false;
  private honkAt = 0;
  private time = 0;
  private frame = 0;
  private px = 0;
  private pz = 0;
  /** diagnostyka */
  dropped = 0;
  crept = 0;

  constructor(readonly graph: RoadGraph, private readonly fleet: Fleet, private readonly world: TrafficWorld) {
    this.finder = new PathFinder(graph);
    for (let id = 0; id < CAR_MAX; id++) {
      this.cars.push({
        id, on: false, kind: 0, model: 0, hx: 1, hz: 2, bus: false, x: 0, y: 0, z: 0, yaw: 0, v: 0, vmax: 10, accel: 2,
        edge: 0, back: 0, s: 0, lane: 0, lat: 0, latT: 0, passing: 0, turning: false, u: 0, c: new Float64Array(6), clen: 0, cv: 20,
        next: -1, nextBack: 0, side: 0, route: new Int32Array(ROUTE), ri: 0, rn: 0, queued: false, avoid: -1,
        held: -1, heldIn: -1, heldOut: -1, h: new Float64Array(6), want: -1, waitT: 0, stopped: 0, blocker: -1, playerT: 0, creep: 0, reverse: 0, cool: 0, jam: 0, pause: 0,
        served: null, blink: 0, braking: false, skip: 0,
      });
    }
  }

  reset(): void {
    for (const c of this.cars) {
      c.on = false;
      c.held = c.want = -1;
      c.queued = false;
    }
    for (const s of this.nodes.values()) s.hold.length = s.want.length = 0;
    this.queue.length = 0;
    this.searching = -1;
    this.nearT = 0;
  }

  drop(c: Car): void {
    this.release(c);
    this.unwant(c);
    c.on = false;
  }

  // ── geometria toru ─────────────────────────────────────────────────────────

  private offset(e: RoadEdge, lane: number): number {
    return e.lane * (1 + 2 * Math.min(lane, e.lanes - 1));
  }

  /** Punkt pasa: `s` w kierunku jazdy, `lat` dodatkowe przesunięcie w prawo. */
  private lanePoint(edge: number, back: number, s: number, lane: number, lat: number, out: Sample): void {
    const e = this.graph.edges[edge];
    this.graph.sample(e, back ? e.len - s : s, out);
    if (back) {
      out.tx = -out.tx;
      out.tz = -out.tz;
    }
    const off = this.offset(e, lane) + lat;
    out.x -= out.tz * off;
    out.z += out.tx * off;
  }

  private trimStart(e: RoadEdge, back: number): number {
    return back ? e.rb : e.ra;
  }

  private trimEnd(e: RoadEdge, back: number): number {
    return back ? e.ra : e.rb;
  }

  private endNode(c: Car): number {
    const e = this.graph.edges[c.edge];
    return c.back ? e.a : e.b;
  }

  private bezier(c: Float64Array, k: number, out: Sample): void {
    const m = 1 - k;
    out.x = m * m * c[0] + 2 * m * k * c[2] + k * k * c[4];
    out.z = m * m * c[1] + 2 * m * k * c[3] + k * k * c[5];
    const dx = m * (c[2] - c[0]) + k * (c[4] - c[2]), dz = m * (c[3] - c[1]) + k * (c[5] - c[3]);
    const l = Math.hypot(dx, dz) || 1;
    out.tx = dx / l;
    out.tz = dz / l;
  }

  /** Punkt toru `d` metrów przed środkiem auta. */
  private pathAt(c: Car, d: number, out: Sample): void {
    const G = this.graph;
    const e = G.edges[c.edge];
    const lat = c.lat + (c.latT - c.lat) * Math.min(1, d / 6);
    let u = d;
    if (c.turning) {
      if (c.u + u <= c.clen) return this.bezier(c.c, (c.u + u) / c.clen, out);
      u -= c.clen - c.u;
    } else {
      const end = e.len - this.trimEnd(e, c.back);
      if (c.next < 0 || c.s + u <= end) return this.lanePoint(c.edge, c.back, Math.min(e.len, c.s + u), c.lane, lat, out);
      u -= Math.max(0, end - c.s);
      if (u <= c.clen) return this.bezier(c.c, u / c.clen, out);
      u -= c.clen;
    }
    const n = G.edges[c.next];
    this.lanePoint(c.next, c.nextBack, Math.min(n.len, this.trimStart(n, c.nextBack) + u), c.lane, lat, out);
  }

  /** Dalszy odcinek: z trasy, a bez niej — najprostszy. */
  private chooseNext(c: Car): void {
    const G = this.graph;
    const node = this.endNode(c);
    const list = G.nodes[node].edges;
    if (c.ri < c.rn) {
      const code = c.route[c.ri];
      const id = code >> 1, back = code & 1;
      const e = G.edges[id];
      if ((back ? e.b : e.a) === node) {
        c.next = id;
        c.nextBack = back;
        return;
      }
      c.rn = c.ri = 0;
    }
    this.lanePoint(c.edge, c.back, G.edges[c.edge].len, 0, 0, this.tmp);
    const hx = this.tmp.tx, hz = this.tmp.tz;
    let best = -Infinity;
    c.next = -1;
    for (let i = 0; i < list.length; i++) {
      const id = list[i];
      if (id === c.edge && list.length > 1) continue;
      const e = G.edges[id];
      const back = e.a === node ? 0 : 1;
      if (back && e.oneway) continue;
      this.lanePoint(id, back, Math.min(e.len, 14), 0, 0, this.tmp);
      const score = this.tmp.tx * hx + this.tmp.tz * hz + this.world.random() * 0.9 + e.prio * 0.02 - (c.hz > 2.8 && e.width < 8 ? 3 : 0);
      if (score > best) {
        best = score;
        c.next = id;
        c.nextBack = back;
      }
    }
    // koniec drogi: zawracamy
    if (c.next < 0 || (c.next === c.edge && !G.edges[c.edge].oneway)) {
      c.next = c.edge;
      c.nextBack = c.back ^ 1;
    }
  }

  /** Pasy przy bryłach sprawdzamy tylko blisko gracza: dalej obrysy nie są jeszcze zaplanowane. */
  private lanes(e: RoadEdge): void {
    const at = this.graph.nodes[e.a];
    if (Math.abs(at.x - this.px) < 420 && Math.abs(at.z - this.pz) < 420) this.graph.checkLanes(e);
  }

  private connect(c: Car): void {
    const G = this.graph;
    this.chooseNext(c);
    const e = G.edges[c.edge], n = G.edges[c.next];
    this.lanes(n);
    this.lanePoint(c.edge, c.back, e.len - this.trimEnd(e, c.back), c.lane, 0, this.tmp);
    const x0 = this.tmp.x, z0 = this.tmp.z, ax = this.tmp.tx, az = this.tmp.tz;
    this.lanePoint(c.next, c.nextBack, this.trimStart(n, c.nextBack), c.lane, 0, this.tmp);
    const x2 = this.tmp.x, z2 = this.tmp.z, bx = this.tmp.tx, bz = this.tmp.tz;
    let x1 = (x0 + x2) / 2, z1 = (z0 + z2) / 2;
    const dot = ax * bx + az * bz;
    const den = ax * bz - az * bx;
    if (dot < -0.75) {
      // zawracanie: wybrzuszenie do przodu
      const reach = Math.min(9, G.nodes[this.endNode(c)].r + 3);
      x1 += ax * reach;
      z1 += az * reach;
    } else if (Math.abs(den) > 0.12) {
      const t = ((x2 - x0) * bz - (z2 - z0) * bx) / den;
      const u = ((x2 - x0) * az - (z2 - z0) * ax) / den;
      if (t > 0 && t < 60 && u < 0 && u > -60) {
        x1 = x0 + ax * t;
        z1 = z0 + az * t;
      }
    }
    c.c[0] = x0; c.c[1] = z0; c.c[2] = x1; c.c[3] = z1; c.c[4] = x2; c.c[5] = z2;
    const chord = Math.hypot(x2 - x0, z2 - z0);
    c.clen = Math.max(1, (2 * chord + Math.hypot(x1 - x0, z1 - z0) + Math.hypot(x2 - x1, z2 - z1)) / 3);
    const turn = Math.acos(clamp(dot, -1, 1));
    const limit = Math.min(e.limit, n.limit);
    c.cv = turn < 0.25 ? limit : clamp(Math.sqrt((2.2 * c.clen) / turn), 3, limit);
    // kierunkowskaz: +1 w prawo
    const right = -az * bx + ax * bz;
    c.side = turn < 0.5 ? 0 : right > 0 ? 1 : -1;
  }

  // ── trasy ──────────────────────────────────────────────────────────────────

  private need(c: Car): void {
    if (c.queued) return;
    c.queued = true;
    this.queue.push(c.id);
  }

  private readonly ban = (via: number): boolean => via >> 1 !== this.banned && (!this.bulky || this.graph.edges[via >> 1].width >= 8);
  private banned = -1;
  /** autobus i ciężarówka nie skracają drogi uliczkami, na których nie miną się z drugą */
  private bulky = false;

  private routes(): void {
    if (this.searching < 0) {
      const id = this.queue.shift();
      if (id === undefined) return;
      const c = this.cars[id];
      c.queued = false;
      if (!c.on || !this.nearN) return;
      const G = this.graph;
      const from = this.endNode(c);
      for (let tries = 0; tries < 8; tries++) {
        const e = G.edges[this.near[(this.world.random() * this.nearN) | 0]];
        const goal = this.world.random() < 0.5 ? e.a : e.b;
        if (Math.hypot(G.nodes[goal].x - G.nodes[from].x, G.nodes[goal].z - G.nodes[from].z) < 160) continue;
        this.banned = c.avoid;
        this.bulky = c.hz > 2.8;
        this.finder.allow = c.avoid >= 0 || this.bulky ? this.ban : null;
        this.finder.begin(from, goal, c.edge, 1 / 17);
        this.searching = id;
        return;
      }
      return;
    }
    const done = this.finder.step(300);
    if (!done) return;
    const c = this.cars[this.searching];
    this.searching = -1;
    c.avoid = -1;
    if (done < 0 || !c.on) return;
    c.rn = this.finder.path(c.route);
    c.ri = 0;
    // auto mogło już minąć węzeł startowy; łuk liczymy od nowa, jeśli jeszcze przed nim
    if (!c.turning && c.held < 0 && c.next >= 0 && this.distToTurn(c) > 16) {
      this.unwant(c);
      c.next = -1;
    }
  }

  private distToTurn(c: Car): number {
    const e = this.graph.edges[c.edge];
    return e.len - this.trimEnd(e, c.back) - c.s;
  }

  // ── skrzyżowania ───────────────────────────────────────────────────────────

  private state(node: number): NodeState {
    let s = this.nodes.get(node);
    if (!s) this.nodes.set(node, (s = { hold: [], want: [] }));
    return s;
  }

  private release(c: Car): void {
    if (c.held < 0) return;
    const hold = this.state(c.held).hold;
    const i = hold.indexOf(c.id);
    if (i >= 0) hold.splice(i, 1);
    c.held = -1;
  }

  private unwant(c: Car): void {
    if (c.want < 0) return;
    const want = this.state(c.want).want;
    const i = want.indexOf(c.id);
    if (i >= 0) want.splice(i, 1);
    c.want = -1;
    c.waitT = 0;
  }

  private readonly cx = new Float32Array(41);
  private readonly cz = new Float32Array(41);
  private steps(c: Float64Array): number {
    return clamp(Math.ceil((Math.hypot(c[2] - c[0], c[3] - c[1]) + Math.hypot(c[4] - c[2], c[5] - c[3])) / 2), 6, 40);
  }

  private conflict(inA: number, outA: number, a: Float64Array, inB: number, outB: number, b: Float64Array, room: number): boolean {
    if (inA === inB && Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) < 1) return false;
    if (outA === outB && Math.abs(a[4] - b[4]) + Math.abs(a[5] - b[5]) < 1) return true;
    // co ok. 2 m, żeby na długim łuku nie przeskoczyć przecięcia
    const na = this.steps(a), nb = this.steps(b);
    for (let j = 0; j <= nb; j++) {
      this.bezier(b, j / nb, this.tmp);
      this.cx[j] = this.tmp.x;
      this.cz[j] = this.tmp.z;
    }
    for (let i = 0; i <= na; i++) {
      this.bezier(a, i / na, this.tmp);
      for (let j = 0; j <= nb; j++) if ((this.cx[j] - this.tmp.x) ** 2 + (this.cz[j] - this.tmp.z) ** 2 < room * room) return true;
    }
    return false;
  }

  /** Wjazd na rondo: tylko gdy na pierścieniu jest luz i nikt nie nadjeżdża do miejsca włączenia. */
  private enterRondo(c: Car, ring: string): boolean {
    let inside = 0;
    for (let j = 0; j < this.cars.length; j++) {
      const o = this.cars[j];
      if (o === c || !o.on) continue;
      const e = this.graph.edges[o.edge];
      const on = e.src === ring;
      if (!on && !(o.turning && this.graph.edges[o.next].src === ring)) continue;
      if (++inside >= 3) return false;
      const dx = c.c[4] - o.x, dz = c.c[5] - o.z;
      const d = Math.hypot(dx, dz);
      if (d < 9 || (d < 26 && dx * Math.sin(o.yaw) + dz * Math.cos(o.yaw) > 0)) return false;
    }
    return true;
  }

  /** Odstęp torów, przy którym dwa auta się miną; długie zarzucają na łuku przodem i tyłem. */
  private berth(a: Car, b: Car): number {
    return a.hx + b.hx + 0.4 + (a.side ? a.hz * a.hz * 0.05 : 0) + (b.side ? b.hz * b.hz * 0.05 : 0);
  }

  /** Czy `c` na swoim łuku zahaczyłby o stojące `o`. */
  private sweeps(c: Car, o: Car): boolean {
    const fx = Math.sin(o.yaw), fz = Math.cos(o.yaw), half = o.hz - o.hx;
    const room = c.hx + o.hx + 0.1 + (c.side ? c.hz * c.hz * 0.05 : 0);
    const n = this.steps(c.c);
    for (let i = 1; i <= n; i++) {
      this.bezier(c.c, i / n, this.tmp);
      for (let p = -1; p <= 1; p++) if ((o.x + fx * half * p - this.tmp.x) ** 2 + (o.z + fz * half * p - this.tmp.z) ** 2 < room * room) return true;
    }
    return false;
  }

  private grant(c: Car, node: number): boolean {
    const st = this.state(node);
    const inC = c.edge * 2 + c.back, outC = c.next * 2 + c.nextBack;
    for (let i = 0; i < st.hold.length; i++) {
      const o = this.cars[st.hold[i]];
      if (o === c || !this.conflict(inC, outC, c.c, o.heldIn, o.heldOut, o.h, this.berth(c, o))) continue;
      // kto utknął na środku, po dłuższej chwili przestaje blokować, o ile da się go minąć
      if (c.waitT > 25 && o.stopped > 15 && !this.sweeps(c, o)) continue;
      return false;
    }
    // ani po kimś, kto czeka tuż obok naszego łuku
    if (c.waitT < 40) {
      for (let k = 0; k < this.aroundN; k++) {
        const o = this.cars[this.around[k]];
        if (o !== c && o.v < 1 && o.held !== node && (o.edge * 2 + o.back !== inC || o.lane !== c.lane) && this.sweeps(c, o)) return false;
      }
    }
    // nie wjeżdżamy, jeśli za skrzyżowaniem nie ma miejsca
    for (let j = 0; j < this.cars.length; j++) {
      const o = this.cars[j];
      if (o === c || !o.on || o.v > 1 || o.held === node || Math.abs(o.x - c.c[4]) > 16 || Math.abs(o.z - c.c[5]) > 16) continue;
      this.lanePoint(c.next, c.nextBack, this.trimStart(this.graph.edges[c.next], c.nextBack), c.lane, 0, this.tmp);
      const along = (o.x - this.tmp.x) * this.tmp.tx + (o.z - this.tmp.z) * this.tmp.tz;
      const side = Math.abs((o.x - this.tmp.x) * this.tmp.tz - (o.z - this.tmp.z) * this.tmp.tx);
      if (along > -1 && along < c.hz * 2 + o.hz + 1 && side < 2) return false;
    }
    const mine = this.graph.edges[c.edge].prio;
    this.bezier(c.c, 0, this.at);
    const ax = this.at.tx, az = this.at.tz;
    for (let i = 0; i < st.want.length; i++) {
      const w = this.cars[st.want[i]];
      if (w === c || !this.conflict(inC, outC, c.c, w.edge * 2 + w.back, w.next * 2 + w.nextBack, w.c, this.berth(c, w))) continue;
      if (c.waitT > 5) {
        // długo stoimy: kto dłużej czeka, ten jedzie
        if (w.waitT > c.waitT + 0.3 && w.stopped < 12) return false;
        continue;
      }
      // z podporządkowanej ktoś czeka już długo: wpuszczamy go między siebie
      if (w.waitT > 18 && w.waitT % 36 > 18) return false;
      const theirs = this.graph.edges[w.edge].prio;
      let first = theirs > mine;
      if (theirs === mine) {
        this.bezier(w.c, 0, this.tmp);
        // nadjeżdża z prawej: porusza się w naszą lewą stronę
        first = this.tmp.tx * -az + this.tmp.tz * ax < -0.5;
      }
      if (!first) continue;
      const eta = w.v > 0.6 ? Math.max(0, this.distToTurn(w) - w.hz) / w.v : w.waitT > 0 && w.stopped < 6 ? 0 : 99;
      if (eta < 3.2) return false;
    }
    this.unwant(c);
    st.hold.push(c.id);
    c.held = node;
    c.heldIn = inC;
    c.heldOut = outC;
    c.h.set(c.c);
    return true;
  }

  // ── przeszkody przed autem ─────────────────────────────────────────────────

  private gather(x: number, z: number): void {
    this.aroundN = 0;
    const ci = Math.floor(x / HASH), cj = Math.floor(z / HASH);
    for (let i = ci - 1; i <= ci + 1; i++) {
      for (let j = cj - 1; j <= cj + 1; j++) {
        for (let k = this.head[((i * 31 + j) & 255)]; k >= 0; k = this.link[k]) {
          const o = this.cars[k];
          if (o.on && Math.floor(o.x / HASH) === i && Math.floor(o.z / HASH) === j && this.aroundN < CAR_MAX) this.around[this.aroundN++] = k;
        }
      }
    }
  }

  /** Czy koło w (ox,oz) leży na torze auta bliżej niż dotychczasowa przeszkoda. */
  private probe(c: Car, fx: number, fz: number, ox: number, oz: number, r: number, speed: number, vx: number, vz: number, id: number, still: boolean): void {
    const dx = ox - c.x, dz = oz - c.z;
    if (dx * fx + dz * fz < c.hz * 0.35) return;
    const room = c.hx + r + 0.12;
    for (let i = 1; i < this.sn; i++) {
      if ((this.sx[i] - ox) ** 2 + (this.sz[i] - oz) ** 2 >= room * room) continue;
      const gap = this.sd[i] - c.hz + c.hx;
      if (gap < this.gap) {
        this.gap = gap;
        this.lead = speed * (vx * this.stx[i] + vz * this.stz[i]);
        this.hit = id;
        this.hitStatic = still;
      }
      return;
    }
  }

  private scan(c: Car): void {
    const look = clamp(9 + c.v * c.v * 0.2 + c.v, 12, 44);
    const step = look / (SAMPLES - 1);
    for (let i = 0; i < SAMPLES; i++) {
      this.pathAt(c, i * step, this.tmp);
      this.sx[i] = this.tmp.x;
      this.sz[i] = this.tmp.z;
      this.stx[i] = this.tmp.tx;
      this.stz[i] = this.tmp.tz;
      this.sd[i] = i * step;
    }
    this.sn = SAMPLES;
    this.gap = Infinity;
    this.hit = -1;
    this.lead = 0;
    this.hitStatic = false;
    const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw);
    for (let k = 0; k < this.aroundN; k++) {
      const o = this.cars[this.around[k]];
      if (o === c || !o.on) continue;
      // wzajemne blokowanie: niższy numer rusza
      if (o.blocker === c.id && c.blocker === o.id && c.id < o.id && c.stopped > 2) continue;
      const os = Math.sin(o.yaw), oc = Math.cos(o.yaw);
      const half = o.hz - o.hx;
      const still = o.stopped > 5 && o.blocker < 0 && o.want < 0;
      for (let p = -1; p <= 1; p++) this.probe(c, fx, fz, o.x + os * half * p, o.z + oc * half * p, o.hx, o.v, os, oc, o.id, still);
    }
    const O = this.obstacles;
    for (let i = 0; i < O.n; i++) {
      const dx = O.x[i] - c.x, dz = O.z[i] - c.z;
      if (dx * dx + dz * dz > (look + 4) ** 2) continue;
      // pieszym i graczowi zostawiamy więcej miejsca
      this.probe(c, fx, fz, O.x[i], O.z[i], O.r[i] + 0.35, 0, 0, 0, -2 - i, O.kind[i] !== 0 && O.speed[i] < 0.5);
    }
  }

  /** Czy poza (x,z,yaw) wchodzi w kogoś (zbliżając się do niego). */
  private collides(c: Car, x: number, z: number, yaw: number): number {
    const ux = Math.cos(yaw), uz = -Math.sin(yaw);
    for (let k = 0; k < this.aroundN; k++) {
      const o = this.cars[this.around[k]];
      if (o === c || !o.on) continue;
      const d = (o.x - x) ** 2 + (o.z - z) ** 2;
      if (d > (c.hz + o.hz + 1) ** 2) continue;
      const vx = Math.cos(o.yaw), vz = -Math.sin(o.yaw);
      if (!boxesOverlap(x, z, ux, uz, c.hx, c.hz, o.x, o.z, vx, vz, o.hx, o.hz)) continue;
      // już zachodzące (np. po zmianie pory) mogą się tylko rozjeżdżać
      if (d >= (o.x - c.x) ** 2 + (o.z - c.z) ** 2 + 1e-6 && boxesOverlap(c.x, c.z, Math.cos(c.yaw), -Math.sin(c.yaw), c.hx, c.hz, o.x, o.z, vx, vz, o.hx, o.hz)) continue;
      return o.id;
    }
    const O = this.obstacles;
    for (let i = 0; i < O.n; i++) {
      const dx = O.x[i] - x, dz = O.z[i] - z;
      if (dx * dx + dz * dz > (c.hz + O.r[i] + 1) ** 2 || dx * dx + dz * dz >= (O.x[i] - c.x) ** 2 + (O.z[i] - c.z) ** 2) continue;
      const across = dx * ux + dz * uz, along = dx * -uz + dz * ux;
      const qx = Math.max(0, Math.abs(across) - c.hx), qz = Math.max(0, Math.abs(along) - c.hz);
      if (qx * qx + qz * qz < O.r[i] * O.r[i]) return -2 - i;
    }
    return -1;
  }

  /** Objazd stojącej przeszkody przeciwnym (albo sąsiednim) pasem, gdy jest wolny. */
  private tryPass(c: Car): void {
    const e = this.graph.edges[c.edge];
    if (c.turning || e.rondo || c.latT !== 0 || this.distToTurn(c) < 22) return;
    const off = this.offset(e, c.lane);
    const shift = e.lanes > 1 ? (c.lane > 0 ? -2 * e.lane : 2 * e.lane) : -2 * off;
    this.lanePoint(c.edge, c.back, c.s, c.lane, shift, this.tmp);
    const x = this.tmp.x, z = this.tmp.z, tx = this.tmp.tx, tz = this.tmp.tz;
    for (let j = 0; j < this.cars.length; j++) {
      const o = this.cars[j];
      if (o === c || !o.on) continue;
      const dx = o.x - x, dz = o.z - z;
      const along = dx * tx + dz * tz, side = Math.abs(dx * tz - dz * tx);
      const oncoming = Math.sin(o.yaw) * tx + Math.cos(o.yaw) * tz < -0.3 && o.v > 0.5;
      if (side < c.hx + o.hx + 0.5 && along > -c.hz - o.hz - 4 && along < (oncoming ? 75 : this.gap + 16)) return;
    }
    const O = this.obstacles;
    for (let i = 0; i < O.n; i++) {
      const dx = O.x[i] - x, dz = O.z[i] - z;
      const along = dx * tx + dz * tz;
      if (along > 0 && along < this.gap + 14 && Math.abs(dx * tz - dz * tx) < c.hx + O.r[i] + 0.2) return;
    }
    c.latT = shift;
    c.passing = this.gap + c.hz * 2 + 9;
  }

  /** Przed skrętem zjeżdża na właściwy pas: w prawo z zewnętrznego, w lewo z wewnętrznego. */
  private pickLane(c: Car, e: RoadEdge): void {
    const lane = c.side > 0 ? e.lanes - 1 : 0;
    const left = this.distToTurn(c);
    if (c.lane === lane || left > 60 || left < 26) return;
    const shift = this.offset(e, lane) - this.offset(e, c.lane);
    const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw);
    for (let k = 0; k < this.aroundN; k++) {
      const o = this.cars[this.around[k]];
      if (o === c || !o.on) continue;
      const dx = o.x - c.x, dz = o.z - c.z;
      if (Math.abs(dx * fx + dz * fz) < c.hz + o.hz + 5 && Math.abs(dz * fx - dx * fz - shift) < c.hx + o.hx + 0.4) return;
    }
    this.unwant(c);
    c.lane = lane;
    c.lat = -shift;
    c.next = -1;
    this.connect(c);
  }

  private cycle(c: Car): boolean {
    let j = c.blocker;
    let low = c.id;
    for (let n = 0; n < 12 && j >= 0; n++) {
      if (j === c.id) return low === c.id;
      low = Math.min(low, j);
      j = this.cars[j].blocker;
    }
    return false;
  }

  // ── krok ───────────────────────────────────────────────────────────────────

  private drive(c: Car, dt: number): void {
    const G = this.graph;
    let e = G.edges[c.edge];
    if (!c.turning && c.next < 0 && this.distToTurn(c) < 70) this.connect(c);
    this.gather(c.x, c.z);
    if (e.lanes > 1 && c.side && !c.turning && c.next >= 0 && c.lat === 0 && c.latT === 0 && c.held < 0 && c.v > 3) this.pickLane(c, e);
    if (c.cool > 0) c.cool -= dt;
    if (c.reverse > 0) return this.backUp(c, dt);

    let want = Math.min(c.vmax, e.limit);
    // zakręty samej drogi w zasięgu kilkudziesięciu metrów
    const here = c.back ? e.len - c.s : c.s;
    for (let i = 1; i < e.cum.length - 1; i++) {
      const ahead = c.back ? here - e.cum[i] : e.cum[i] - here;
      if (ahead > -3 && ahead < 45) want = Math.min(want, Math.sqrt(e.vlim[i] * e.vlim[i] + 5 * Math.max(0, ahead)));
    }
    if (c.turning) want = Math.min(want, c.cv);
    else if (c.next >= 0) want = Math.min(want, Math.sqrt(c.cv * c.cv + 4.4 * Math.max(0, this.distToTurn(c))));

    this.scan(c);
    let gap = this.gap, lead = this.lead, hit = this.hit;
    const creeping = c.creep > 0;
    if (creeping) {
      c.creep -= dt;
      gap = Infinity;
      hit = -1;
      want = Math.min(want, 2);
    }
    let s0 = hit >= 0 ? 1.8 : this.hitStatic ? 4.6 : 2.4;

    // skrzyżowanie
    if (!c.turning && c.next >= 0) {
      const node = this.endNode(c);
      // na pierścieniu się nie czeka: pierwszeństwo ma ten, kto już jedzie dookoła
      if (e.rondo) {
        this.release(c);
        // komu przyznano wjazd, tego przepuszczamy, póki jeszcze jest przed węzłem
        const line = this.distToTurn(c) - c.hz * 0.95;
        const hold = this.nodes.get(node)?.hold;
        if (hold?.length && line > 0.8 && line < gap) {
          for (let i = 0; i < hold.length; i++) {
            const o = this.cars[hold[i]];
            if (o === c || o.stopped > 4 || !this.conflict(c.edge * 2 + c.back, c.next * 2 + c.nextBack, c.c, o.heldIn, o.heldOut, o.h, c.hx + o.hx + 0.4)) continue;
            gap = line;
            lead = 0;
            hit = -1;
            s0 = 0.4;
          }
        }
      }
      else if (c.held !== node && G.nodes[node].edges.length >= 3) {
        // z wąskiej ulicy staje się dalej: skręcający w nią autobus ścina róg
        const line = this.distToTurn(c) - c.hz * 0.95 - (e.lane < 2 && e.len > 40 ? 2.5 : 0);
        if (line < Math.max(12, c.v * c.v * 0.22 + 7)) {
          this.release(c);
          if (c.want !== node) {
            this.unwant(c);
            c.want = node;
            this.state(node).want.push(c.id);
          }
          if (line < 2.5) c.waitT += dt;
          // decyzja dopiero blisko linii, żeby nie rezerwować z daleka
          const ring = G.edges[c.next];
          const may = c.cool <= 0 && line < 4 + c.v * 1.4 && (ring.rondo ? this.enterRondo(c, ring.src) : true) && this.grant(c, node);
          if ((c.cool > 0 || !may) && line < gap) {
            gap = line;
            lead = 0;
            hit = -1;
            s0 = 0.4;
          }
        }
      }
    }

    // przystanek
    if (c.bus && c.kind === 0 && this.world.stopAhead) {
      if (c.pause > 0) {
        c.pause -= dt;
        want = 0;
      } else {
        const d = this.world.stopAhead(c);
        if (d >= 0) {
          want = Math.min(want, Math.sqrt(4 * Math.max(0, d - 1)) + 0.4);
          if (d < 2.5) {
            c.pause = 7;
            this.world.serve?.(c);
          }
        }
      }
    }

    // model kierowcy (IDM)
    let a = want > 0.1 ? c.accel * (1 - Math.pow(c.v / want, 4)) : -3;
    if (gap < Infinity) {
      const star = s0 + Math.max(0, c.v * 1.1 + (c.v * (c.v - lead)) / (2 * Math.sqrt(c.accel * 3)));
      const q = star / Math.max(0.1, gap);
      a = Math.min(a, c.accel * (1 - q * q));
    }
    a = Math.max(-9, a);
    c.v = Math.max(0, c.v + a * dt);
    if (gap < 0.35 || (c.v < 0.25 && gap < s0 + 0.3)) c.v = 0;
    c.braking = a < -1.1 || c.v < 0.3;

    // przesunięcie przy omijaniu
    const ds = c.v * dt;
    if (c.lat !== c.latT) {
      const step = ds * 0.42;
      c.lat += clamp(c.latT - c.lat, -step, step);
    }
    if (c.passing > 0) {
      c.passing -= ds;
      if (c.passing <= 0) c.latT = 0;
    }

    if (ds > 1e-4) {
      let s = c.s, u = c.u, turning = c.turning;
      let enter = false, leave = false;
      if (turning) {
        u += ds;
        if (u >= c.clen) leave = true;
      } else {
        s += ds;
        if (c.next >= 0) {
          const end = e.len - this.trimEnd(e, c.back);
          if (s >= end) {
            enter = true;
            u = s - end;
            s = end;
            turning = true;
          }
        } else s = Math.min(e.len, s);
      }
      if (leave) {
        const n = G.edges[c.next];
        this.lanePoint(c.next, c.nextBack, this.trimStart(n, c.nextBack) + (u - c.clen), c.lane, c.lat, this.at);
      } else if (turning) this.bezier(c.c, Math.min(1, u / c.clen), this.at);
      else this.lanePoint(c.edge, c.back, s, c.lane, c.lat, this.at);
      let yaw = Math.atan2(this.at.tx, this.at.tz);
      if (c.lat !== c.latT) yaw -= Math.sign(c.latT - c.lat) * 0.3;
      yaw = c.yaw + wrap(yaw - c.yaw) * Math.min(1, dt * 12);
      const x = this.at.x, z = this.at.z;
      const block = this.collides(c, x, z, yaw);
      if (block === -1) {
        c.x = x;
        c.z = z;
        c.yaw = yaw;
        if (leave) {
          c.s = this.trimStart(G.edges[c.next], c.nextBack) + (u - c.clen);
          c.edge = c.next;
          c.back = c.nextBack;
          c.next = -1;
          c.turning = false;
          c.lane = Math.min(c.lane, G.edges[c.edge].lanes - 1);
          if (c.ri < c.rn && c.route[c.ri] === c.edge * 2 + c.back) c.ri++;
          else c.rn = c.ri = 0;
          if (c.ri >= c.rn) this.need(c);
          e = G.edges[c.edge];
        } else {
          c.s = s;
          c.u = u;
          c.turning = turning;
          if (enter) {
            this.unwant(c);
            c.latT = c.lat = 0;
          }
        }
      } else {
        c.v = 0;
        hit = block;
      }
    }
    if (c.held >= 0 && !c.turning && c.s > this.trimStart(e, c.back) + c.hz && (c.back ? e.b : e.a) === c.held) this.release(c);
    c.blink = c.latT < c.lat ? -1 : c.latT > c.lat ? 1 : c.side && (c.turning || (c.next >= 0 && this.distToTurn(c) < 35)) ? c.side : 0;
    c.y = this.world.height(c.x, c.z) + (e.city ? (e.ring ? 0.1 : 0.07) : 0.3);

    // ── stoimy
    c.blocker = c.v < 0.5 && hit >= 0 ? hit : -1;
    if (c.v > 0.35 || c.pause > 0) {
      c.stopped = c.playerT = c.jam = 0;
      return;
    }
    c.stopped += dt;
    c.jam += dt;
    const person = hit <= -2;
    if (person) {
      c.playerT += dt;
      if (c.playerT > 3 && this.obstacles.kind[-2 - hit] !== 0 && this.time > this.honkAt) {
        this.honkAt = this.time + 7;
        c.playerT = 0;
        this.world.honk?.(c.x, c.z);
      }
    } else c.playerT = 0;
    if (c.stopped > 1.6 && hit !== -1 && (this.hitStatic || (hit >= 0 && this.cars[hit].pause > 0))) this.tryPass(c);
    if (c.stopped > 2.5 && c.latT !== 0 && hit !== -1) {
      // w połowie omijania ktoś wyjechał z przeciwka: cofamy i wracamy na swój pas
      c.latT = c.passing = c.stopped = 0;
      c.reverse = 4.5;
      return;
    }
    if (c.stopped > 14 && c.stopped - dt <= 14 && c.next >= 0 && !c.turning) {
      // inna droga: omijamy odcinek, na którym się korkuje
      c.avoid = c.next;
      c.rn = c.ri = 0;
      this.need(c);
    }
    const other = hit >= 0 ? this.cars[hit] : null;
    if (c.stopped > 4 && other && other.blocker === c.id && other.stopped > 3 && other.reverse <= 0 && this.yields(c, other)) {
      c.reverse = 2.6;
      c.stopped = 0;
    } else if (c.stopped > 6 && creeping === false && hit >= 0 && this.cycle(c)) {
      c.creep = 2.5;
      if (c.stopped > 9) c.reverse = 2.6;
      this.crept++;
    } else if (c.stopped > 11 && creeping === false && hit === -1) {
      c.creep = 1.5;
      this.crept++;
    }
    // długi zator znika tylko poza wzrokiem gracza
    if (c.jam > (person ? 60 : 24) && this.world.unseen(c.x, c.z)) {
      this.dropped++;
      this.drop(c);
    }
  }

  /** Z dwóch blokujących się nawzajem cofa ten, kto wjeżdża (a nie jest na pierścieniu). */
  private yields(c: Car, o: Car): boolean {
    const mine = c.turning && !this.graph.edges[c.edge].rondo, theirs = o.turning && !this.graph.edges[o.edge].rondo;
    return mine === theirs ? c.id > o.id : mine;
  }

  private backUp(c: Car, dt: number): void {
    c.reverse -= dt;
    c.jam += dt;
    c.v = 0;
    c.braking = false;
    const e = this.graph.edges[c.edge];
    const u = c.u - 1.6 * dt, s = c.s - 1.6 * dt;
    const lat = c.lat;
    if (c.latT === 0) c.lat -= clamp(c.lat, -0.8 * dt, 0.8 * dt);
    if (c.turning) {
      if (u > 0) this.bezier(c.c, u / c.clen, this.at);
      else this.lanePoint(c.edge, c.back, c.s + u, c.lane, c.lat, this.at);
    } else if (s > this.trimStart(e, c.back)) this.lanePoint(c.edge, c.back, s, c.lane, c.lat, this.at);
    else return;
    const yaw = c.yaw + wrap(Math.atan2(this.at.tx, this.at.tz) - c.yaw) * Math.min(1, dt * 12);
    // za autem ma być pusto
    if (this.collides(c, this.at.x, this.at.z, yaw) !== -1) {
      c.lat = lat;
      c.reverse = 0;
      return;
    }
    c.x = this.at.x;
    c.z = this.at.z;
    c.yaw = yaw;
    if (!c.turning) c.s = s;
    else if (u > 0) c.u = u;
    else {
      c.turning = false;
      c.s += u;
      this.release(c);
      c.cool = 4;
    }
    // cofa się aż za linię zatrzymania, żeby nie wystawał na skrzyżowanie
    if (c.reverse <= 0 && !c.turning && c.held < 0 && c.next >= 0 && this.distToTurn(c) < c.hz * 0.9 && c.s - 0.5 > this.trimStart(e, c.back)) c.reverse = 0.1;
    if (c.reverse <= 0) c.cool = Math.max(c.cool, 2);
  }

  // ── pojawianie się ─────────────────────────────────────────────────────────

  private spawn(c: Car, kind: CarKind, force: boolean): boolean {
    const G = this.graph;
    const rnd = this.world.random;
    for (let tries = 0; tries < (force ? 40 : 6); tries++) {
      const e = G.edges[this.near[(rnd() * this.nearN) | 0]];
      if ((e.ring ? 1 : e.city ? 0 : 2) !== kind || e.rondo || e.len < 24 || e.width < 5) continue;
      this.lanes(e);
      const back = e.oneway ? 0 : rnd() < 0.5 ? 1 : 0;
      const a = this.trimStart(e, back), b = e.len - this.trimEnd(e, back);
      const s = a + rnd() * Math.max(0, b - a - 8);
      const lane = (rnd() * e.lanes) | 0;
      this.lanePoint(e.id, back, s, lane, 0, this.tmp);
      const x = this.tmp.x, z = this.tmp.z;
      const d = Math.hypot(x - this.px, z - this.pz);
      if (d > 520 || d < 18 || (!force && !(d > 280 || this.world.unseen(x, z)))) continue;
      let free = true;
      for (let j = 0; j < this.cars.length && free; j++) {
        const o = this.cars[j];
        if (o.on && Math.abs(o.x - x) < 14 && Math.abs(o.z - z) < 14) free = false;
      }
      if (!free) continue;
      const F = this.fleet;
      let model: number;
      if (kind === 1) model = F.heavy[(rnd() * F.heavy.length) | 0];
      else {
        model = F.cars[(rnd() * F.cars.length) | 0];
        if (kind === 0 && e.prio >= 2 && rnd() < 0.16) model = rnd() < 0.55 ? F.bus : F.truck[(rnd() * F.truck.length) | 0];
        if (model === F.tractor && e.prio < 2 && e.city) model = F.cars[0];
      }
      c.kind = kind;
      c.model = model;
      c.hx = F.hx[model];
      c.hz = F.hz[model];
      c.bus = model === F.bus;
      c.edge = e.id;
      c.back = back;
      c.s = s;
      c.lane = lane;
      c.x = x;
      c.z = z;
      c.yaw = Math.atan2(this.tmp.tx, this.tmp.tz);
      c.y = this.world.height(x, z) + (e.city ? 0.07 : 0.3);
      c.vmax = model === F.tractor ? 5 : (kind === 1 ? 13 : kind === 2 ? 12 : 9) + rnd() * 5;
      c.accel = c.hz > 2.8 ? 1.4 : 2.3;
      c.v = Math.min(c.vmax, e.limit) * 0.5;
      c.lat = c.latT = c.passing = c.waitT = c.stopped = c.playerT = c.creep = c.pause = c.reverse = c.cool = c.jam = 0;
      c.turning = false;
      c.next = -1;
      c.rn = c.ri = c.side = c.blink = 0;
      c.held = c.want = c.avoid = c.blocker = -1;
      c.served = null;
      c.on = true;
      this.need(c);
      return true;
    }
    return false;
  }

  private populate(force: boolean, want: ArrayLike<number>): void {
    if (!this.nearN) return;
    for (let kind = 0; kind < 3; kind++) {
      let have = 0;
      for (let i = 0; i < this.cars.length; i++) if (this.cars[i].on && this.cars[i].kind === kind) have++;
      for (let i = 0; i < this.cars.length && have < want[kind]; i++) {
        const c = this.cars[i];
        if (c.on) continue;
        if (!this.spawn(c, kind as CarKind, force)) break;
        have++;
      }
    }
  }

  /**
   * Krok ruchu. `want` = docelowa liczba aut każdego rodzaju wokół (px,pz);
   * `force` po teleporcie zapełnia od razu. Przeszkody trzeba wpisać przed wywołaniem.
   */
  update(dt: number, px: number, pz: number, want: ArrayLike<number>, force: boolean): void {
    this.time += dt;
    this.frame++;
    this.px = px;
    this.pz = pz;
    if (force || this.time >= this.nearT) {
      this.nearT = this.time + 0.6;
      this.nearN = this.graph.edgesNear(px, pz, 520, this.near);
      this.populate(force, want);
    }
    this.head.fill(-1);
    for (let i = 0; i < this.cars.length; i++) {
      const c = this.cars[i];
      if (!c.on) continue;
      const k = (Math.floor(c.x / HASH) * 31 + Math.floor(c.z / HASH)) & 255;
      this.link[i] = this.head[k];
      this.head[k] = i;
    }
    this.routes();
    for (let i = 0; i < this.cars.length; i++) {
      const c = this.cars[i];
      if (!c.on) continue;
      const d = (c.x - px) ** 2 + (c.z - pz) ** 2;
      if (d > 660 * 660) {
        this.drop(c);
        continue;
      }
      // daleko: krok co trzecią klatkę z nazbieranym czasem
      c.skip += dt;
      if (d > 220 * 220 && (this.frame + i) % 3) continue;
      let left = Math.min(0.3, c.skip);
      c.skip = 0;
      while (left > 0.001 && c.on) {
        const step = Math.min(0.1, left);
        this.drive(c, step);
        left -= step;
      }
    }
  }
}
