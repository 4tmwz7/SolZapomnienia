/**
 * VillageController — osiem wsi województwa: rozmowy z mieszkańcami, zabawy przy miejscach wartych
 * postoju i głosy nagrane na taśmę. Cały postęp siedzi we flagach zapisu (`wies_*`).
 */
import { BAUBLES, VILLAGES, villageById, villageFlag, type VillageId, type VillagePerson, type VillagePlan } from '../data/villages';
import type { JobSpot } from '../engine/Engine';
import { villageScene } from '../engine/villageSpots';
import type { DialogueNode } from '../types/game';
import { GAME_H, GAME_W, villageGame, type GameHost, type VillageGame } from './prl/villageGames';

export interface VillageCallbacks extends Omit<GameHost, 'pay'> {
  flags(): Readonly<Record<string, boolean>>;
  setFlag(key: string): void;
  spendCash(amount: number): boolean;
  setSpots(spots: JobSpot[]): void;
  talk(who: { name: string; role: string; coatColor: string; accentColor: string; nodes: Record<string, DialogueNode>; start: string }): void;
  toast(kicker: string, title: string, text: string): void;
  onOverlayChange(): void;
}

/** Ile głosów ze wsi jest już na taśmie. */
export const villageVoices = (flags: Readonly<Record<string, boolean>>): VillagePlan[] => VILLAGES.filter((v) => flags[villageFlag(v.id, 'glos')]);

const baubleFlag = (i: number): string => `wies_jodlow_b${i}`;

/** Węzeł, od którego mieszkaniec zaczyna: ostatni, którego flaga jest ustawiona. */
export function villageStart(p: VillagePerson, flags: Readonly<Record<string, boolean>>): string {
  let at = p.start[0][1];
  for (const [flag, node] of p.start) if (!flag || flags[flag]) at = node;
  return at;
}

export class VillageController {
  private readonly overlay: HTMLDivElement;
  private open: VillagePlan | null = null;
  private game: VillageGame | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private raf = 0;
  private last = 0;
  private lastButtons = '';
  private settled = false;
  private signature = '';
  private voices = -1;
  /** klawisze wciśnięte w grze: powtórzenia z klawiatury nie liczą się jako nowe */
  private readonly heldKeys = new Set<string>();

  constructor(private readonly cb: VillageCallbacks) {
    this.overlay = document.createElement('div');
    this.overlay.className = 'prl-overlay sz-fun';
    this.overlay.setAttribute('role', 'dialog');
    this.overlay.setAttribute('aria-modal', 'true');
    this.overlay.hidden = true;
    this.overlay.addEventListener('click', this.onClick);
    document.body.appendChild(this.overlay);
    window.addEventListener('keydown', this.onKeyDown, true);
    window.addEventListener('keyup', this.onKeyUp, true);
    window.addEventListener('blur', this.onBlur);
  }

  isOpen(): boolean { return this.open !== null; }

  reload(): void {
    this.close();
    this.voices = -1;
    this.signature = '';
    this.sync();
  }

  close(): void {
    if (!this.open) return;
    cancelAnimationFrame(this.raf);
    this.game?.release();
    this.open = this.game = this.canvas = null;
    this.overlay.hidden = true;
    this.overlay.innerHTML = '';
    this.cb.onOverlayChange();
  }

  dispose(): void {
    this.close();
    window.removeEventListener('keydown', this.onKeyDown, true);
    window.removeEventListener('keyup', this.onKeyUp, true);
    window.removeEventListener('blur', this.onBlur);
    this.overlay.remove();
  }

  /** Po każdej zmianie zapisu; przelicza podpowiedzi tylko wtedy, gdy zmieniła się flaga którejś wsi. */
  sync(): void {
    const flags = this.cb.flags();
    let sig = '';
    for (const v of VILLAGES) for (const w of ['sprawa', 'gotowe', 'glos'] as const) sig += flags[villageFlag(v.id, w)] ? '1' : '0';
    let baubles = 0;
    for (let i = 0; i < BAUBLES.length; i++) if (flags[baubleFlag(i)]) baubles |= 1 << i;
    sig += baubles;
    if (sig === this.signature) return;
    this.signature = sig;
    villageScene.flags = flags;
    villageScene.baubles = baubles;

    const spots: JobSpot[] = [];
    for (const v of VILLAGES) {
      for (const p of v.people) {
        spots.push({ id: `wies:${v.id}:${p.id}`, x: v.x + p.at[0], z: v.z + p.at[1], radius: 1.9, interiorId: null, label: `Porozmawiaj: ${p.name}`, sublabel: p.role });
      }
      const on = flags[villageFlag(v.id, 'sprawa')], done = flags[villageFlag(v.id, 'gotowe')];
      if (v.id === 'jodlow' && done) continue;
      const sub = done ? 'Jeszcze raz, już dla samej zabawy' : on ? v.funSub : `Najpierw porozmawiaj: ${v.people[0].name}`;
      spots.push({ id: `wies:${v.id}:gra`, x: v.x + v.fun[0], z: v.z + v.fun[1], radius: 2.4, interiorId: null, label: v.funLabel, sublabel: sub });
      if (v.id === 'jodlow' && on) {
        BAUBLES.forEach(([x, z], i) => {
          if (!(baubles & (1 << i))) spots.push({ id: `wies:jodlow:bombka${i}`, x: v.x + x, z: v.z + z, radius: 2.3, interiorId: null, label: 'Szklana bombka', sublabel: 'Podnieś ostrożnie' });
        });
      }
    }
    this.cb.setSpots(spots);

    const n = villageVoices(flags).length;
    if (this.voices >= 0 && n > this.voices) {
      this.cb.sound('win');
      this.cb.toast('Taśma nagrana', `Głosy województwa: ${n}/${VILLAGES.length}`, n === VILLAGES.length ? 'Cała szpula. Komuś trzeba to puścić.' : 'Trzymaj ją w suchym. Jeszcze się przyda.');
    }
    this.voices = n;
  }

  interact(id: string): void {
    const [, place, what] = id.split(':'), v = villageById(place as VillageId);
    if (!v) return;
    const bauble = /^bombka(\d)$/.exec(what);
    if (bauble) return this.takeBauble(Number(bauble[1]));
    if (what === 'gra') return this.play(v);
    const p = v.people.find((q) => q.id === what);
    if (!p) return;
    const nodes: Record<string, DialogueNode> = {};
    for (const [key, node] of Object.entries(p.nodes)) {
      nodes[key] = {
        id: key, speaker: p.name, text: node.text,
        choices: node.choices.map((c) => ({ text: c.text, nextNodeId: c.to, setsFlag: c.set, requiresFlag: c.need, hiddenIfFlag: c.not, hideWhenLocked: true })),
      };
    }
    this.cb.talk({ name: p.name, role: `${p.role} · ${v.name}`, coatColor: p.coat, accentColor: p.accent, nodes, start: villageStart(p, this.cb.flags()) });
  }

  private takeBauble(i: number): void {
    const flags = this.cb.flags();
    if (flags[baubleFlag(i)]) return;
    this.cb.setFlag(baubleFlag(i));
    this.sync();
    const n = BAUBLES.reduce((s, _, k) => s + (this.cb.flags()[baubleFlag(k)] ? 1 : 0), 0);
    this.cb.note(1200 + n * 110, 0.8, 'dzwon');
    this.cb.toast('Bombki z Jodłowa', `W kieszeni: ${n}/${BAUBLES.length}`, n === BAUBLES.length ? 'Komplet. Czas pod choinkę.' : 'Cienkie szkło, w środku odbija się cała wieś.');
  }

  private play(v: VillagePlan): void {
    const flags = this.cb.flags();
    if (!flags[villageFlag(v.id, 'sprawa')]) {
      this.cb.toast(v.name, v.funLabel, `Zapytaj najpierw, o co tu chodzi. ${v.people[0].name}: ${v.people[0].role.toLowerCase()}.`);
      return;
    }
    if (v.id === 'jodlow') {
      const n = BAUBLES.reduce((s, _, i) => s + (flags[baubleFlag(i)] ? 1 : 0), 0);
      if (n < BAUBLES.length) this.cb.toast('Choinka w Jodłowie', `Bombki: ${n}/${BAUBLES.length}`, 'Reszta leży gdzieś we wsi: pod płotami, przy studni, na skraju lasu.');
      else this.finish(v);
      return;
    }
    this.open = v;
    this.overlay.hidden = false;
    this.start(v);
    this.cb.onOverlayChange();
  }

  private finish(v: VillagePlan): void {
    const flag = villageFlag(v.id, 'gotowe');
    this.cb.sound('win');
    if (this.cb.flags()[flag]) return;
    this.cb.setFlag(flag);
    this.sync();
    this.cb.toast(v.name, v.id === 'jodlow' ? 'Choinka świeci' : 'Zrobione', `Wróć do rozmowy: ${v.people[0].name}.`);
  }

  private start(v: VillagePlan): void {
    cancelAnimationFrame(this.raf);
    this.settled = false;
    this.lastButtons = '';
    this.game = villageGame(v.id, {
      sound: (k) => this.cb.sound(k),
      note: (f, s, voice) => this.cb.note(f, s, voice),
      pay: (n) => this.cb.flags()[villageFlag(v.id, 'gotowe')] || this.cb.spendCash(n),
    });
    if (!this.game) return this.close();
    this.overlay.setAttribute('aria-label', v.funLabel);
    this.overlay.innerHTML = `<div class="fun-card"><header class="fun-head"><h2>${v.funLabel}</h2><button type="button" data-fun="close">Zamknij [Esc]</button></header>
      <div class="fun-track"><canvas width="${GAME_W * 1.5}" height="${GAME_H * 1.5}" aria-label="${v.funLabel}"></canvas></div>
      <p class="fun-msg" data-msg role="status"></p><p>${this.game.help}</p><div class="fun-row" data-buttons></div></div>`;
    const c = this.canvas = this.overlay.querySelector('canvas')!;
    for (const t of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'] as const) c.addEventListener(t, this.onPointer);
    this.last = performance.now();
    this.loop(this.last);
  }

  private readonly loop = (now: number): void => {
    const game = this.game, v = this.open, g = this.canvas?.getContext('2d');
    if (!game || !v || !g) return;
    const dt = clampDt((now - this.last) / 1000);
    this.last = now;
    game.step(dt);
    g.setTransform(1.5, 0, 0, 1.5, 0, 0);
    game.draw(g);
    const msg = this.overlay.querySelector('[data-msg]')!;
    if (msg.textContent !== game.message) msg.textContent = game.message;
    if (game.result && !this.settled) {
      this.settled = true;
      game.release();
      if (game.result === 'win') this.finish(v);
      else this.cb.sound('hit');
    }
    this.renderButtons(game);
    this.raf = requestAnimationFrame(this.loop);
  };

  private renderButtons(game: VillageGame): void {
    const list = game.result ? [{ id: ':znowu', label: 'Jeszcze raz' }, { id: ':koniec', label: game.result === 'win' ? 'Gotowe' : 'Odejdź' }] : game.buttons();
    const html = list.map((b) => `<button type="button" data-fun="act" data-val="${b.id}">${b.label}</button>`).join('');
    if (html === this.lastButtons) return;
    this.lastButtons = html;
    this.overlay.querySelector('[data-buttons]')!.innerHTML = html;
  }

  private readonly onClick = (ev: MouseEvent): void => {
    const btn = (ev.target as HTMLElement).closest<HTMLButtonElement>('[data-fun]');
    if (!btn || !this.open) return;
    const val = btn.dataset.val;
    if (btn.dataset.fun === 'close' || val === ':koniec') this.close();
    else if (val === ':znowu') this.start(this.open);
    else if (val) this.game?.act(val);
  };

  private readonly onKeyDown = (ev: KeyboardEvent): void => {
    if (!this.open || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (ev.key === 'Escape') {
      ev.preventDefault();
      ev.stopImmediatePropagation();
      if (!ev.repeat) this.close();
      return;
    }
    // po końcu gry spacja i Enter należą do przycisków
    if (this.game && !this.game.result && (ev.repeat ? this.heldKeys.has(ev.code) : this.game.key(ev.code, true))) {
      this.heldKeys.add(ev.code);
      ev.preventDefault();
      ev.stopImmediatePropagation();
      return;
    }
    if (ev.key !== 'Tab' && ev.key !== 'Enter' && ev.code !== 'Space') ev.stopImmediatePropagation();
  };

  private readonly onKeyUp = (ev: KeyboardEvent): void => {
    this.heldKeys.delete(ev.code);
    if (this.open && this.game?.key(ev.code, false) && !this.game.result) ev.preventDefault();
  };

  private readonly onBlur = (): void => this.game?.release();

  private readonly onPointer = (ev: PointerEvent): void => {
    const c = this.canvas, game = this.game;
    if (!c || !game || game.result) return;
    const r = c.getBoundingClientRect(), x = ((ev.clientX - r.left) / r.width) * GAME_W, y = ((ev.clientY - r.top) / r.height) * GAME_H;
    if (ev.type === 'pointerdown') { c.setPointerCapture(ev.pointerId); game.pointer('down', x, y); }
    else if (ev.type === 'pointermove') game.pointer('move', x, y);
    else if (ev.type === 'pointerup') game.pointer('up', x, y);
    else game.release();
    ev.preventDefault();
  };
}

const clampDt = (s: number): number => Math.min(0.05, Math.max(0, s));
