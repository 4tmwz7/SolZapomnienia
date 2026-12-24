/**
 * MinecartSystem — fizyka i sterowanie podziemnymi wagonikami po ponad 60-kilometrowej
 * sieci torów w Kopalni Soli S-47 (`kopalnia_s47`).
 *
 * Sterowanie w wagoniku:
 *   W / S — gaz / hamulec i wsteczny (do 50 m/s)
 *   A / D — wybór zwrotnicy na najbliższym rozjeździe (-1 lewo, 0 prosto, +1 prawo)
 *   L     — reflektor przedni wagonika
 *   H     — mosiężny dzwonek ostrzegawczy
 *   E     — wsiadanie / wysiadanie obok toru
 */

import * as THREE from 'three';
import {
  MINE_CART_SPAWNS,
  MINE_CHAMBERS,
  MINE_HALLS,
  MINE_RAIL_EDGES,
  MINE_RAIL_NODES,
  type RailNode,
} from '../data/mineData';
import { buildMinecartMesh } from './MineBuilder';
import { railPoint } from './mineLevels';
import type { MinecartState } from '../types/game';

interface CartInstance {
  id: string;
  mesh: ReturnType<typeof buildMinecartMesh>;
  fromId: string;
  toId: string;
  t: number; // 0..1 wzdłuż odcinka fromId -> toId
  x: number;
  y: number;
  z: number;
  yaw: number;
  grade: number;
  headlamp: boolean;
}

const MAX_CART_SPEED = 100; // m/s (2× szybciej — 360 km/h na 5-km prostych kopalni!)
const ACCEL = 52;
const BRAKE_DECEL = 84;
const COAST_DRAG = 0.35;

export class MinecartSystem {
  readonly root = new THREE.Group();
  private readonly nodes = new Map<string, RailNode>();
  private readonly adj = new Map<string, string[]>();
  private readonly carts: CartInstance[] = [];
  private activeCart: CartInstance | null = null;
  private speed = 0;
  private switchDir: -1 | 0 | 1 = 0;
  private clackDist = 0;

  constructor() {
    this.root.name = 'kopalnia-s47-minecarts';
    for (const n of MINE_RAIL_NODES) {
      this.nodes.set(n.id, n);
      this.adj.set(n.id, []);
    }
    for (const e of MINE_RAIL_EDGES) {
      if (this.nodes.has(e.from) && this.nodes.has(e.to)) {
        this.adj.get(e.from)!.push(e.to);
        this.adj.get(e.to)!.push(e.from);
      }
    }

    // Jeden aktywny wagonik w kopalni (zamiast 6 porozrzucanych) — gracz może go przywołać [V] na najbliższy tor w każdej komorze!
    const sp = MINE_CART_SPAWNS[0];
    if (sp) {
      const mesh = buildMinecartMesh();
      mesh.headlamp.intensity = 0;
      mesh.headlamp.visible = false;
      mesh.lampGlow.visible = false;

      const neighbors = this.adj.get(sp.nodeId) ?? [];
      const fromId = sp.nodeId;
      const nFrom = this.nodes.get(fromId);
      const wantX = Math.sin(sp.yaw);
      const wantZ = Math.cos(sp.yaw);
      let toId = neighbors[0] ?? sp.nodeId;
      if (nFrom && neighbors.length > 1) {
        let bestDot = -Infinity;
        for (const nb of neighbors) {
          const nNb = this.nodes.get(nb);
          if (!nNb) continue;
          const dx = nNb.x - nFrom.x;
          const dz = nNb.z - nFrom.z;
          const len = Math.hypot(dx, dz) || 1;
          const dot = (dx / len) * wantX + (dz / len) * wantZ;
          if (dot > bestDot) {
            bestDot = dot;
            toId = nb;
          }
        }
      }
      mesh.group.rotation.order = 'YXZ';
      this.root.add(mesh.group);

      this.carts.push({
        id: sp.id,
        mesh,
        fromId,
        toId,
        t: 0,
        x: sp.x,
        y: 0,
        z: sp.z,
        yaw: sp.yaw,
        grade: 0,
        headlamp: true,
      });
      this.settle(this.carts[0]);
    }
  }

  /** Ustawia wagonik na torze: położenie, zwrot i pochylenie w miejscu `t` bieżącego odcinka. */
  private settle(cart: CartInstance): void {
    const a = this.nodes.get(cart.fromId), b = this.nodes.get(cart.toId);
    if (a && b && a !== b) {
      const p = railPoint(a.x, a.z, b.x, b.z, cart.t);
      cart.x = p.x;
      cart.y = p.y;
      cart.z = p.z;
      cart.yaw = p.yaw;
      cart.grade = p.grade;
    }
    cart.mesh.group.position.set(cart.x, cart.y, cart.z);
    cart.mesh.group.rotation.set(-Math.atan(cart.grade), cart.yaw, 0);
  }

  get isBoarded(): boolean {
    return this.activeCart !== null;
  }

  get currentPos(): { x: number; y: number; z: number; yaw: number } | null {
    if (!this.activeCart) return null;
    return { x: this.activeCart.x, y: this.activeCart.y, z: this.activeCart.z, yaw: this.activeCart.yaw };
  }

  findNearestCart(px: number, pz: number, maxDist = 4.6): { id: string; x: number; z: number; dist: number } | null {
    let best: { id: string; x: number; z: number; dist: number } | null = null;
    for (const c of this.carts) {
      const d = Math.hypot(c.x - px, c.z - pz);
      if (d <= maxDist && (!best || d < best.dist)) {
        best = { id: c.id, x: c.x, z: c.z, dist: d };
      }
    }
    return best;
  }

  board(cartId: string): boolean {
    const cart = this.carts.find((c) => c.id === cartId);
    if (!cart) return false;
    this.activeCart = cart;
    this.speed = 0;
    this.switchDir = 0;
    this.clackDist = 0;
    this.applyHeadlamp(cart, cart.headlamp);
    return true;
  }

  disembark(): { x: number; z: number } | null {
    const cart = this.activeCart;
    if (!cart) return null;
    this.speed = 0;
    this.applyHeadlamp(cart, false);
    this.activeCart = null;
    // Wysiadka 2.2 m w bok od osi toru
    const rx = Math.cos(cart.yaw);
    const rz = -Math.sin(cart.yaw);
    return { x: cart.x + rx * 2.2, z: cart.z + rz * 2.2 };
  }

  toggleHeadlamp(): boolean {
    const cart = this.activeCart;
    if (!cart) return false;
    cart.headlamp = !cart.headlamp;
    this.applyHeadlamp(cart, cart.headlamp);
    return cart.headlamp;
  }

  setSwitchDir(dir: -1 | 0 | 1): void {
    this.switchDir = dir;
  }

  /** Zawraca aktywny wagonik o 180° na bieżącym odcinku toru. */
  reverseHeading(): { yaw: number } | null {
    const cart = this.activeCart;
    if (!cart) return null;
    const prevFrom = cart.fromId;
    cart.fromId = cart.toId;
    cart.toId = prevFrom;
    cart.t = 1 - cart.t;
    this.speed = 0;
    this.settle(cart);
    return { yaw: cart.yaw };
  }

  /** Despawnuje stary wagonik i ustawia go na najbliższym węźle toru przy graczu. */
  summonNear(px: number, pz: number): { x: number; z: number; label: string } | null {
    const cart = this.carts[0];
    if (!cart) return null;
    if (this.activeCart === cart) {
      this.activeCart = null;
      this.applyHeadlamp(cart, false);
    }
    // najbliższy punkt toru, nie węzeł: chodniki mają po kilka kilometrów
    let best: { from: string; to: string; t: number; d: number } | null = null;
    for (const [from, list] of this.adj) {
      const a = this.nodes.get(from);
      if (!a) continue;
      for (const to of list) {
        const b = this.nodes.get(to);
        if (!b || from > to) continue;
        const dx = b.x - a.x, dz = b.z - a.z;
        const t = Math.max(0, Math.min(1, ((px - a.x) * dx + (pz - a.z) * dz) / (dx * dx + dz * dz || 1)));
        const p = railPoint(a.x, a.z, b.x, b.z, t);
        const d = Math.hypot(p.x - px, p.z - pz);
        if (!best || d < best.d) best = { from, to, t, d };
      }
    }
    if (!best) return null;
    cart.fromId = best.from;
    cart.toId = best.to;
    cart.t = best.t;
    this.speed = 0;
    this.switchDir = 0;
    this.settle(cart);
    const near = this.nodes.get(best.t < 0.5 ? best.from : best.to);
    return { x: cart.x, z: cart.z, label: near?.label ?? 'Najbliższy tor' };
  }

  private applyHeadlamp(cart: CartInstance, on: boolean): void {
    cart.mesh.headlamp.visible = on;
    cart.mesh.headlamp.intensity = on ? 65 : 0;
    cart.mesh.lampGlow.visible = on;
  }

  private edgeLength(fromId: string, toId: string): number {
    const a = this.nodes.get(fromId);
    const b = this.nodes.get(toId);
    if (!a || !b) return 1;
    return Math.max(0.1, Math.hypot(b.x - a.x, b.z - a.z));
  }

  /** Wylicza dostępne gałęzie z węzła `nodeId` przy przyjeździe z `prevId`, posortowane na lewo / prosto / prawo. */
  private branchesAt(nodeId: string, prevId: string): Array<{ dir: -1 | 0 | 1; nextId: string; label: string }> {
    const cur = this.nodes.get(nodeId);
    const prev = this.nodes.get(prevId);
    if (!cur || !prev) return [];
    const inDx = cur.x - prev.x;
    const inDz = cur.z - prev.z;
    const inLen = Math.hypot(inDx, inDz) || 1;
    const fx = inDx / inLen;
    const fz = inDz / inLen;

    const candidates = (this.adj.get(nodeId) ?? []).filter((id) => id !== prevId);
    const out: Array<{ dir: -1 | 0 | 1; nextId: string; label: string }> = [];
    for (const nextId of candidates) {
      const n = this.nodes.get(nextId);
      if (!n) continue;
      const dx = n.x - cur.x;
      const dz = n.z - cur.z;
      const len = Math.hypot(dx, dz) || 1;
      const ux = dx / len;
      const uz = dz / len;
      const dot = fx * ux + fz * uz;
      // W układzie (X prawo, Z przód): iloczyn wektorowy fx*uz - fz*ux > 0 to skręt w lewo lub prawo
      const cross = fx * uz - fz * ux;
      let dir: -1 | 0 | 1 = 0;
      if (dot < 0.72) {
        dir = cross > 0 ? 1 : -1;
      }
      out.push({ dir, nextId, label: this.findDestinationLabel(nodeId, nextId) });
    }
    return out.sort((a, b) => a.dir - b.dir);
  }

  /** Szuka nazwy najbliższej komory w kierunku `firstNextId`. */
  private findDestinationLabel(startId: string, firstNextId: string): string {
    const first = this.nodes.get(firstNextId);
    if (first?.label) return first.label;
    const visited = new Set<string>([startId, firstNextId]);
    const queue = [firstNextId];
    while (queue.length > 0) {
      const id = queue.shift()!;
      const n = this.nodes.get(id);
      if (n?.label) return n.label;
      for (const nb of this.adj.get(id) ?? []) {
        if (!visited.has(nb)) {
          visited.add(nb);
          queue.push(nb);
        }
      }
    }
    return 'Korytarz';
  }

  step(
    dt: number,
    throttle: number,
    brake: boolean,
    onClack?: () => void,
  ): { x: number; y: number; z: number; yaw: number; speed: number } | null {
    const cart = this.activeCart;
    if (!cart) return null;

    if (brake) {
      this.speed *= Math.exp(-4.5 * dt);
      if (Math.abs(this.speed) < 0.3) this.speed = 0;
    } else if (throttle !== 0) {
      const reversing = this.speed * throttle < 0;
      const rate = reversing ? BRAKE_DECEL : ACCEL;
      this.speed = Math.max(-MAX_CART_SPEED * 0.6, Math.min(MAX_CART_SPEED, this.speed + throttle * rate * dt));
    } else {
      this.speed *= Math.exp(-COAST_DRAG * dt);
      if (Math.abs(this.speed) < 0.15) this.speed = 0;
    }

    let remaining = this.speed * dt;
    const movedAbs = Math.abs(remaining);

    // Przesunięcie wzdłuż grafu torów z płynnym przejściem przez węzły i zwrotnice
    let guard = 0;
    while (Math.abs(remaining) > 1e-4 && guard++ < 8) {
      const len = this.edgeLength(cart.fromId, cart.toId);
      const nextT = cart.t + remaining / len;
      if (nextT >= 0 && nextT <= 1) {
        cart.t = nextT;
        remaining = 0;
      } else if (nextT > 1) {
        remaining -= (1 - cart.t) * len;
        const branches = this.branchesAt(cart.toId, cart.fromId);
        if (branches.length === 0) {
          // Ślepy koniec toru w komorze — łagodne zatrzymanie
          cart.t = 1;
          this.speed = 0;
          remaining = 0;
        } else {
          const picked =
            branches.find((b) => b.dir === this.switchDir) ??
            branches.find((b) => b.dir === 0) ??
            branches[0];
          cart.fromId = cart.toId;
          cart.toId = picked.nextId;
          cart.t = 0;
        }
      } else {
        // Jazda wstecz przez węzeł fromId
        remaining += cart.t * len;
        const branches = this.branchesAt(cart.fromId, cart.toId);
        if (branches.length === 0) {
          cart.t = 0;
          this.speed = 0;
          remaining = 0;
        } else {
          const picked =
            branches.find((b) => b.dir === -this.switchDir) ??
            branches.find((b) => b.dir === 0) ??
            branches[0];
          cart.toId = cart.fromId;
          cart.fromId = picked.nextId;
          cart.t = 1;
        }
      }
    }

    // położenie wagonika i obrót kół (droga / 0.2)
    this.settle(cart);
    const wheelDelta = (this.speed * dt) / 0.2;
    for (const w of cart.mesh.wheels) w.rotation.x += wheelDelta;

    if (movedAbs > 0.01 && onClack) {
      this.clackDist += movedAbs;
      if (this.clackDist >= 12) {
        this.clackDist = 0;
        onClack();
      }
    }

    return { x: cart.x, y: cart.y, z: cart.z, yaw: cart.yaw, speed: this.speed };
  }

  getState(): MinecartState | undefined {
    const cart = this.activeCart;
    if (!cart) return undefined;
    const forward = this.speed >= 0;
    const aheadNodeId = forward ? cart.toId : cart.fromId;
    const behindNodeId = forward ? cart.fromId : cart.toId;
    const branches = this.branchesAt(aheadNodeId, behindNodeId);
    const aheadNode = this.nodes.get(aheadNodeId);
    let nextStation = aheadNode?.label ?? '';
    if (!nextStation) {
      let bestDist = Infinity;
      for (const ch of [...MINE_CHAMBERS, ...MINE_HALLS]) {
        const d = Math.hypot(ch.x - cart.x, ch.z - cart.z);
        if (d < bestDist) {
          bestDist = d;
          nextStation = ch.label;
        }
      }
    }
    return {
      boarded: true,
      speed: this.speed,
      headlamp: cart.headlamp,
      nextStation,
      switchDir: this.switchDir,
      upcomingBranches: branches.length > 1 ? branches.map((b) => ({ dir: b.dir, label: b.label })) : [],
      depthMeters: Math.round(-cart.y),
    };
  }
}
