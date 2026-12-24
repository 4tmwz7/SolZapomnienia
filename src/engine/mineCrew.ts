/**
 * mineCrew.ts — ludzie Kopalni S-47: jeden tłum górników i jeden mieszkańców dla całej kopalni.
 *
 * Miejsca pracy (groty i wnęki) zgłaszają swoje załogi, gdy gracz jest blisko, i oddają je, gdy odejdzie.
 * Stojący przy robocie ruszają się w shaderze; co klatkę liczymy tylko tych, którzy gdzieś idą.
 */

import * as THREE from 'three';
import {
  cityLook, createCrowd, minerLook,
  CROWD_DRILL, CROWD_KNEEL, CROWD_PICK, CROWD_POINT, CROWD_PUSH, CROWD_SHOVEL, CROWD_SIT, CROWD_STAND, CROWD_WALK,
  type Crowd,
} from './models/CrowdKit';
import type { MinerAct } from './mineCaverns';
import { floodlit, makeRng, type Mats } from './mineKit';
import { along, slopeAt, type Tunnel } from './mineLevels';
import { wagonGeometry } from './mineWorks';

/** Pracownik we współrzędnych świata. */
export interface Worker {
  x: number; y: number; z: number; ry: number;
  act: MinerAct;
  civil?: boolean;
  female?: boolean;
  /** Trasa tam i z powrotem po prostej; `ground` daje wysokość pod nogami. */
  to?: readonly [number, number];
  ground?: (x: number, z: number) => number;
  /** Trasa wzdłuż krzywego chodnika: od–do i odległość od osi. */
  along?: { t: Tunnel; a: number; b: number; lat: number };
}

const MODE: Record<MinerAct, number> = { pick: CROWD_PICK, drill: CROWD_DRILL, shovel: CROWD_SHOVEL, push: CROWD_PUSH, walk: CROWD_WALK, stand: CROWD_STAND, sit: CROWD_SIT, point: CROWD_POINT, kneel: CROWD_KNEEL };
/** Tempo ruchu: kilof uderza co ok. 2,3 s, łopata nabiera co ok. 3 s. */
const PACE: Partial<Record<MinerAct, number>> = { pick: 2.75, shovel: 2.1, push: 4.1, walk: 4.6 };

const MINERS = 260, CIVILS = 96, CARTS = 24;
/** Górnik pcha wózek z tej odległości od jego środka. */
const REACH = 1.62;
const TURN_TIME = 4;

interface Mover { w: Worker; crowd: Crowd; slot: number; cart: number; len: number; speed: number; phase: number; mode: number }
interface Squad { slots: Array<[Crowd, number]>; movers: Mover[]; carts: number[] }

export class Workforce {
  private readonly miners: Crowd;
  private readonly civils: Crowd;
  private readonly freeMiners = Array.from({ length: MINERS }, (_, i) => MINERS - 1 - i);
  /** Mieszkańcy: parzyste miejsca kobiety, nieparzyste mężczyźni (płeć wybiera siatkę na stałe). */
  private readonly freeCivils = [0, 1].map((s) => Array.from({ length: CIVILS / 2 }, (_, i) => i * 2 + s));
  private readonly freeCarts = Array.from({ length: CARTS }, (_, i) => i);
  private readonly squads = new Map<string, Squad>();
  private readonly tub: THREE.InstancedMesh;
  private readonly load: THREE.InstancedMesh;
  private readonly rnd = makeRng(4711);
  private readonly M = new THREE.Matrix4();
  private readonly E = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly Q = new THREE.Quaternion();
  private readonly P = new THREE.Vector3();
  private readonly S = new THREE.Vector3(1, 1, 1);

  constructor(m: Mats, parent: THREE.Group) {
    this.miners = createCrowd(MINERS, { miners: true, indoor: floodlit });
    this.civils = createCrowd(CIVILS, { indoor: floodlit });
    const g = wagonGeometry();
    this.tub = new THREE.InstancedMesh(g.tub, m.iron, CARTS);
    this.load = new THREE.InstancedMesh(g.load, m.rock, CARTS);
    this.M.makeScale(0, 0, 0);
    for (const mesh of [this.tub, this.load]) {
      mesh.frustumCulled = false;
      for (let i = 0; i < CARTS; i++) mesh.setMatrixAt(i, this.M);
    }
    parent.add(this.miners.group, this.civils.group, this.tub, this.load);
  }

  has(key: string): boolean {
    return this.squads.has(key);
  }

  add(key: string, workers: readonly Worker[]): void {
    if (this.squads.has(key)) return;
    const { rnd } = this;
    const squad: Squad = { slots: [], movers: [], carts: [] };
    for (const w of workers) {
      const crowd = w.civil ? this.civils : this.miners;
      const slot = (w.civil ? this.freeCivils[w.female ? 0 : 1] : this.freeMiners).pop();
      if (slot === undefined) continue;
      squad.slots.push([crowd, slot]);
      let look = w.civil ? cityLook(rnd) : minerLook(rnd);
      if (w.civil) while (look.female !== !!w.female) look = cityLook(rnd);
      const mode = MODE[w.act];
      const pace = PACE[w.act];
      crowd.dress(slot, look, mode, rnd() * 6.28, pace && pace * (0.88 + rnd() * 0.24));
      const size = (w.civil && w.female ? 0.94 : 0.98) + rnd() * 0.07;
      crowd.place(slot, w.x, w.y, w.z, w.ry, size);
      if (!w.to && !w.along) continue;
      const len = w.along ? Math.abs(w.along.b - w.along.a) : Math.hypot(w.to![0] - w.x, w.to![1] - w.z);
      let cart = -1;
      if (w.act === 'push') {
        cart = this.freeCarts.pop() ?? -1;
        if (cart >= 0) squad.carts.push(cart);
      }
      squad.movers.push({ w, crowd, slot, cart, len, speed: w.act === 'push' ? 0.95 : 1.05 + rnd() * 0.3, phase: rnd() * 200, mode });
    }
    this.squads.set(key, squad);
    this.miners.commit();
    this.civils.commit();
  }

  remove(key: string): void {
    const s = this.squads.get(key);
    if (!s) return;
    for (const [crowd, slot] of s.slots) {
      crowd.hide(slot);
      if (crowd === this.miners) this.freeMiners.push(slot);
      else this.freeCivils[slot % 2].push(slot);
    }
    this.M.makeScale(0, 0, 0);
    for (const c of s.carts) {
      this.tub.setMatrixAt(c, this.M);
      this.load.setMatrixAt(c, this.M);
      this.freeCarts.push(c);
    }
    this.tub.instanceMatrix.needsUpdate = this.load.instanceMatrix.needsUpdate = true;
    this.squads.delete(key);
  }

  update(t: number): void {
    this.miners.tick(t);
    let carts = false;
    for (const s of this.squads.values()) for (const m of s.movers) {
      this.step(m, t);
      carts ||= m.cart >= 0;
    }
    if (carts) this.tub.instanceMatrix.needsUpdate = this.load.instanceMatrix.needsUpdate = true;
    this.miners.commit();
    this.civils.commit();
  }

  /** Punkt trasy w odległości `d` od jej początku. */
  private at(w: Worker, d: number, len: number): { x: number; y: number; z: number; ry: number; grade: number } {
    if (w.along) {
      const { t, a, b, lat } = w.along;
      const s = a + Math.sign(b - a) * d, side = t.at + along(t, t.off, s) + lat;
      const bend = slopeAt(t, t.off, s), dir = Math.sign(b - a), grade = slopeAt(t, t.y, s) * dir, y = along(t, t.y, s);
      return t.alongX ? { x: s, y, z: side, ry: Math.atan2(dir, bend * dir), grade } : { x: side, y, z: s, ry: Math.atan2(bend * dir, dir), grade };
    }
    const [tx, tz] = w.to!;
    const f = d / len, x = w.x + (tx - w.x) * f, z = w.z + (tz - w.z) * f;
    return { x, y: w.ground ? w.ground(x, z) : w.y, z, ry: Math.atan2(tx - w.x, tz - w.z), grade: 0 };
  }

  private step(m: Mover, t: number): void {
    const { w, len, speed } = m;
    // tam, obrót, z powrotem, obrót
    const leg = len / speed, period = 2 * (leg + TURN_TIME);
    const u = (t + m.phase) % period, back = u >= leg + TURN_TIME, v = back ? u - leg - TURN_TIME : u;
    const moving = v < leg;
    const d = moving ? v * speed : len;
    const p = this.at(w, back ? len - d : d, len);
    const turn = moving ? 0 : (v - leg) / TURN_TIME;
    const ry = p.ry + (back ? Math.PI : 0) + turn * Math.PI;
    let { x, y, z } = p;
    if (m.cart >= 0) {
      // wózek stoi, a człowiek obchodzi go i pcha z drugiej strony
      this.E.set(p.grade ? -Math.atan(p.grade) : 0, p.ry, 0);
      this.M.compose(this.P.set(x, y + 0.08, z), this.Q.setFromEuler(this.E), this.S);
      this.tub.setMatrixAt(m.cart, this.M);
      this.load.setMatrixAt(m.cart, this.M);
      x -= Math.sin(ry) * REACH;
      z -= Math.cos(ry) * REACH;
      if (w.ground) y = w.ground(x, z);
    }
    m.crowd.place(m.slot, x, y, z, m.cart >= 0 && !moving ? ry + Math.PI / 2 : ry);
    const mode = moving ? MODE[w.act] : m.cart >= 0 || (turn > 0.15 && turn < 0.85) ? CROWD_WALK : CROWD_STAND;
    if (mode !== m.mode) {
      m.mode = mode;
      m.crowd.setMode(m.slot, mode);
    }
  }
}
