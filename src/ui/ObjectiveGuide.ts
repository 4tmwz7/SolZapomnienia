/**
 * ObjectiveGuide — znacznik celu na ekranie, odległość w karcie „CEL”,
 * linia w świecie i toast „Nowy cel”.
 */

import { getCurrentObjective, objectiveMemory, type Objective } from '../data/objectives';
import type { GameEngine } from '../engine/Engine';
import { IS_MOBILE } from '../mobile/device';
import type { GameSnapshot } from '../types/game';
import type { HudController } from './HudController';

const RECOMPUTE_MS = 250;
const HIDE_DISTANCE = 6;
/** Elementy HUD-u, których znacznik nie powinien przykrywać ani pod którymi nie powinien znikać. */
const OBSTACLES = [
  '.hud-card',
  '.compass',
  '.scope',
  '.combat-hud',
  '.szx-bar',
  '.szx-map',
  '.toast',
  '.coach:not([hidden])',
  '.interaction-prompt',
  '.boat-status:not([hidden])',
  '.space-hint',
  '.mui-left',
  '.mui-pad .mui-btn',
  '.mui-use:not([hidden])',
  '.mui-stick',
].join(',');

interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export class ObjectiveGuide {
  private readonly el: HTMLDivElement;
  private readonly arrowEl: HTMLElement;
  private readonly distEl: HTMLElement;
  private objective: Objective | null = null;
  private announced: string | null = null;
  private lastCompute = 0;
  private obstacles: Box[] = [];
  private transit = false;

  constructor(
    private readonly engine: GameEngine,
    private readonly hud: HudController,
    private readonly isBlocked: () => boolean,
  ) {
    this.el = document.createElement('div');
    this.el.className = 'goal-marker';
    this.el.hidden = true;
    this.el.innerHTML =
      '<span class="goal-marker__pin"><i class="goal-marker__arrow">▲</i></span><b class="goal-marker__dist"></b>';
    document.body.appendChild(this.el);
    this.arrowEl = this.el.querySelector<HTMLElement>('.goal-marker__arrow')!;
    this.distEl = this.el.querySelector<HTMLElement>('.goal-marker__dist')!;
  }

  /** Bieżący krok, także dla interfejsu telefonu. */
  get current(): Objective | null {
    return this.objective;
  }

  /** Po nowej grze / wczytaniu: pierwszy cel przyjmujemy po cichu. */
  reset(): void {
    this.announced = null;
    this.objective = null;
    this.lastCompute = 0;
    objectiveMemory.testimonyId = undefined;
    this.el.hidden = true;
    this.engine.setObjectiveMarker(null);
  }

  update(snapshot: GameSnapshot): void {
    if (snapshot.exploration) {
      this.objective = null;
      this.announced = null;
      this.el.hidden = true;
      this.engine.setObjectiveMarker(null);
      this.hud.setObjective(null);
      const card = document.querySelector<HTMLElement>('.hud-card .goal__live');
      if (card) card.hidden = true;
      return;
    }
    const now = performance.now();
    const enabled = snapshot.settings.objectiveGuide !== false;
    if (!this.objective || now - this.lastCompute >= RECOMPUTE_MS) {
      this.lastCompute = now;
      this.refresh(snapshot, enabled);
    }

    const target = this.objective?.target;
    const card = document.querySelector<HTMLElement>('.hud-card .goal__live');
    if (!target) {
      if (card) card.hidden = true;
      this.el.hidden = true;
      return;
    }

    const dx = target.x - snapshot.playerX;
    const dz = target.z - snapshot.playerZ;
    const dist = Math.hypot(dx, dz);
    const label = `${Math.round(dist)} m`;

    if (card) {
      const yaw = this.engine.cameraYaw;
      const forward = -Math.sin(yaw) * dx - Math.cos(yaw) * dz;
      const right = Math.cos(yaw) * dx - Math.sin(yaw) * dz;
      card.hidden = false;
      const arrow = card.firstElementChild as HTMLElement;
      arrow.style.transform = `rotate(${Math.atan2(right, forward).toFixed(2)}rad)`;
      const text = card.lastElementChild as HTMLElement;
      if (text.textContent !== label) text.textContent = label;
    }

    if (!enabled || dist < HIDE_DISTANCE || this.transit || this.isBlocked() || this.isPhotoMode()) {
      this.el.hidden = true;
      return;
    }
    this.place(target, label);
  }

  private isPhotoMode(): boolean {
    return document.getElementById('ui-root')?.dataset.photo === 'on';
  }

  private refresh(snapshot: GameSnapshot, enabled: boolean): void {
    const objective = getCurrentObjective(snapshot, objectiveMemory.testimonyId);
    objectiveMemory.testimonyId = objective.testimonyId;
    this.objective = objective;
    this.hud.setObjective(objective);
    this.engine.setObjectiveMarker(
      enabled && !snapshot.currentInterior && objective.target ? objective.target : null,
    );
    // nakładka PKS / metra nie ma klasy — rozpoznajemy ją po warstwie
    this.transit = Array.from(document.body.children).some((c) => (c as HTMLElement).style.zIndex === '9400');
    this.obstacles = Array.from(document.querySelectorAll<HTMLElement>(OBSTACLES))
      .map((node) => node.getBoundingClientRect())
      .filter((r) => r.width > 0 && r.height > 0);

    if (this.isBlocked()) return;
    if (this.announced === null) {
      this.announced = objective.id;
    } else if (this.announced !== objective.id) {
      this.announced = objective.id;
      this.hud.showToast({ kicker: 'Nowy cel', text: objective.title, variant: 'testimony', duration: 3200 });
    }
  }

  private place(target: NonNullable<Objective['target']>, label: string): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const p = this.engine.projectToScreen(target.x, target.z, target.interiorId ? 2.2 : 3.4);
    const pad = 44;
    // niski ekran telefonu: zostaje pas między górną belką a dolną krawędzią
    const top = IS_MOBILE ? 84 : 120;
    const bottom = h - (IS_MOBILE ? 70 : 130);
    let x = p.x;
    let y = p.y;
    const off = p.behind || x < pad || x > w - pad || y < top || y > bottom;
    if (off) {
      const cx = w / 2;
      const cy = h / 2;
      let vx = x - cx;
      let vy = y - cy;
      // cel dokładnie za plecami: wskaż dół ekranu
      if (p.behind && Math.abs(vx) < 1) vy = Math.abs(vy) + h;
      if (p.behind) vy = Math.abs(vy);
      const k = Math.min(
        vx === 0 ? Infinity : (cx - pad) / Math.abs(vx),
        vy === 0 ? Infinity : (vy > 0 ? bottom - cy : cy - top) / Math.abs(vy),
      );
      x = cx + vx * k;
      y = cy + vy * k;
      this.arrowEl.style.transform = `rotate(${(Math.atan2(vx, -vy)).toFixed(2)}rad)`;
    } else {
      this.arrowEl.style.transform = 'rotate(3.14rad)';
    }

    // Odsuń od paneli HUD-u: wybierz najkrótsze przesunięcie, które uwalnia znacznik.
    const hw = 34;
    const hh = 30;
    const free = (px: number, py: number): boolean =>
      !this.obstacles.some(
        (r) => px + hw > r.left && px - hw < r.right && py + hh > r.top && py - hh < r.bottom,
      );
    if (!free(x, y)) {
      // miejsca tuż przy krawędziach paneli; bierzemy najbliższe całkiem wolne
      const moves = this.obstacles
        .flatMap((r) => [
          { x: r.left - hw - 2, y },
          { x: r.right + hw + 2, y },
          { x, y: r.top - hh - 2 },
          { x, y: r.bottom + hh + 2 },
        ])
        .filter((m) => m.x > hw && m.x < w - hw && m.y > hh && m.y < h - hh && free(m.x, m.y));
      moves.sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y));
      if (moves[0]) ({ x, y } = moves[0]);
    }

    this.el.hidden = false;
    this.el.classList.toggle('is-edge', off);
    // w pobliżu środka ekranu znacznik blednie, żeby nie zasłaniać widoku
    this.el.classList.toggle('is-central', Math.hypot(x - w / 2, y - h / 2) < 70);
    this.el.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0) translate(-50%, -50%)`;
    if (this.distEl.textContent !== label) this.distEl.textContent = label;
  }
}
