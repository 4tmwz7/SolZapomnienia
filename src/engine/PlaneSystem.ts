/**
 * PlaneSystem.ts — własna awionetka PZL-104: zakup w aeroklubie, wsiadanie, wybaczający model lotu,
 * kamera, przyrządy i daleka panorama świata widziana z powietrza.
 */

import * as THREE from 'three';
import '../styles/plane.css';
import { GROUND, type CollisionWorld } from './Collision';
import { AERO_DESK, AIRPORT_Y, PLANE_HOME, PLANE_PRICE, PLANE_STATE } from '../data/airport';
import { gameStore } from '../systems/GameStore';
import { audioEngine } from '../systems/AudioEngine';
import { EngineVoice } from './AirportBuilder';
import { makeWilga, spinProp } from './airportModels';
import { buildFarView, type FarView } from './FarView';
import { PROVINCE_LAKES } from './CapitalWorldBuilder';
import { getTerrainHeight } from './Terrain';
import { insideCityBuilding } from './CityPlan';

const STALL = 24;
const EDGE = 13800;
const CEILING = 2600;
const PASS = new Set(['Escape', 'KeyM', 'Tab']);

export interface PlaneCandidate { kind: 'airport'; id: string; label: string; sublabel: string; x: number; z: number; dist: number }

const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
const damp = (a: number, b: number, k: number, dt: number): number => a + (b - a) * (1 - Math.exp(-k * dt));
const money = (v: number): string => `${Math.floor(v).toLocaleString('pl-PL')} zł`;

export class PlaneSystem {
  flying = false;
  x: number = PLANE_HOME.x;
  y: number = AIRPORT_Y;
  z: number = PLANE_HOME.z;
  yaw: number = PLANE_HOME.yaw;
  pitch = 0;
  bank = 0;
  speed = 0;
  private vy = 0;
  private throttle = 0;
  private grounded = true;
  private cockpit = false;
  /** wysokość nad terenem */
  agl = 0;

  // zwykły materiał: atmosferyczny „przezroczy” rzeczy między kamerą a graczem, czyli własny ogon
  private readonly model = makeWilga(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.15 }));
  private readonly voice = new EngineVoice();
  private far: FarView | null = null;
  private readonly keys = new Set<string>();
  private drag: { y: number; id: number } | null = null;
  private stick = 0;

  private readonly hud = document.createElement('div');
  private readonly card = document.createElement('div');
  private readonly note = document.createElement('div');
  private readonly cells: HTMLElement[] = [];
  private bar!: HTMLElement;
  private hints!: HTMLElement;
  private noteTimer = 0;
  /** Drążek dotykowy (telefon), -1..1. */
  touchRoll = 0;
  touchPull = 0;
  private hintTimer = 0;
  private hudTimer = 0;
  private cardOpen = false;
  private crashTimer = 0;
  private landedSpeedWarned = false;

  private readonly camPos = new THREE.Vector3();
  private readonly camAim = new THREE.Vector3();
  private readonly v = new THREE.Vector3();
  private camYaw = 0;
  private camSnap = true;

  constructor(
    private readonly parent: THREE.Object3D,
    private readonly collision: CollisionWorld,
    /** czy gra przyjmuje teraz sterowanie (bez pauzy i nakładek) */
    private readonly active: () => boolean,
    /** wysadzenie pilota na ziemię */
    private readonly leave: (x: number, z: number, yaw: number) => void,
  ) {
    parent.add(this.model.root);
    this.buildDom();
    this.place();
    window.addEventListener('keydown', this.onKeyDown, true);
    window.addEventListener('keyup', this.onKeyUp, true);
    window.addEventListener('pointerdown', this.onPointerDown, true);
    window.addEventListener('pointermove', this.onPointerMove, true);
    window.addEventListener('pointerup', this.onPointerUp, true);
    window.addEventListener('blur', this.onBlur);
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown, true);
    window.removeEventListener('keyup', this.onKeyUp, true);
    window.removeEventListener('pointerdown', this.onPointerDown, true);
    window.removeEventListener('pointermove', this.onPointerMove, true);
    window.removeEventListener('pointerup', this.onPointerUp, true);
    window.removeEventListener('blur', this.onBlur);
    this.hud.remove();
    this.card.remove();
    this.note.remove();
    this.voice.dispose();
    this.far?.dispose();
    this.model.root.removeFromParent();
    this.model.root.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    PLANE_STATE.flying = false;
  }

  // ── DOM ──

  private buildDom(): void {
    // poza #ui-root: HUD gry przebudowuje jego zawartość
    const host = document.body;
    this.hud.className = 'plane-hud';
    for (const [label, unit] of [['Prędkość', 'km/h'], ['Wysokość', 'm'], ['Wznoszenie', 'm/s'], ['Kurs', '°'], ['Gaz', '%']]) {
      const cell = document.createElement('div');
      cell.className = 'plane-hud__cell';
      cell.innerHTML = `<span>${label}</span><b>0</b><i>${unit}</i>`;
      this.cells.push(cell.querySelector('b')!);
      this.hud.append(cell);
    }
    this.bar = document.createElement('div');
    this.bar.className = 'plane-hud__bar';
    this.hud.lastElementChild!.append(this.bar);
    this.hints = document.createElement('div');
    this.hints.className = 'plane-hud__hints';
    this.hints.innerHTML =
      '<span><kbd>W</kbd><kbd>S</kbd> gaz</span><span><kbd>↓</kbd> drążek do siebie (w górę) · <kbd>↑</kbd> w dół · albo przeciąganie myszą</span>' +
      '<span><kbd>A</kbd><kbd>D</kbd> przechył i zakręt</span><span><kbd>Q</kbd><kbd>E</kbd> ster kierunku</span><span><kbd>B</kbd> hamulec</span>' +
      '<span><kbd>V</kbd> widok z kabiny</span><span><kbd>H</kbd> pomoc</span><span><kbd>E</kbd> wysiądź (po zatrzymaniu)</span>' +
      '<span>Start: pełny gaz, przy 100 km/h przyciągnij drążek. Lądowanie: mały gaz, ok. 100 km/h, łagodnie.</span>';
    this.hud.append(this.hints);
    this.card.className = 'plane-card';
    this.note.className = 'plane-note';
    host.append(this.hud, this.card, this.note);
  }

  private say(text: string, seconds = 4): void {
    this.note.textContent = text;
    this.note.classList.add('is-on');
    this.noteTimer = seconds;
  }

  private openCard(): void {
    const cash = gameStore.cashZloty;
    this.cardOpen = true;
    this.card.innerHTML =
      '<h3>Aeroklub Solnogrodzki</h3><p><b>PZL-104 „Wilga”</b>, znaki SP-WSL. Przegląd ważny, śmigło proste, fotele po kapitalnym remoncie.</p>' +
      `<dl><dt>Cena</dt><dd>${money(PLANE_PRICE)}</dd><dt>W portfelu</dt><dd>${money(cash)}</dd></dl>` +
      '<div class="plane-card__actions"><button type="button" data-buy><kbd>E</kbd> Kupuję</button><button type="button" data-no><kbd>Esc</kbd> Może później</button></div>';
    this.card.querySelector<HTMLButtonElement>('[data-buy]')!.onclick = () => this.buy();
    this.card.querySelector<HTMLButtonElement>('[data-no]')!.onclick = () => this.closeCard();
    this.card.classList.add('is-on');
  }

  private closeCard(): void {
    this.cardOpen = false;
    this.card.classList.remove('is-on');
  }

  private buy(): void {
    if (gameStore.buyPlane()) {
      audioEngine.playCashRegister();
      this.closeCard();
      this.say('Wilga jest twoja. Stoi przed hangarem — podejdź i naciśnij E.', 7);
    } else {
      audioEngine.playUiClick();
      this.say(`Brakuje ${money(PLANE_PRICE - gameStore.cashZloty)}. Aeroklub nie daje na raty.`, 5);
    }
  }

  // ── interakcje ──

  candidate(px: number, pz: number): PlaneCandidate | null {
    if (this.flying || Math.abs(px - 3900) > 15000) return null;
    const owned = gameStore.ownsPlane;
    if (owned) {
      const d = Math.hypot(px - this.x, pz - this.z);
      if (d < 7) return { kind: 'airport', id: 'plane_board', label: 'Wsiądź do Wilgi', sublabel: 'PZL-104 · SP-WSL', x: this.x, z: this.z, dist: d };
    }
    const d = Math.hypot(px - AERO_DESK.x, pz - AERO_DESK.z);
    if (d > 5) return null;
    if (!owned) return { kind: 'airport', id: 'plane_buy', label: 'Kup własną awionetkę', sublabel: `Aeroklub · ${money(PLANE_PRICE)}`, x: AERO_DESK.x, z: AERO_DESK.z, dist: d };
    const away = Math.hypot(this.x - PLANE_HOME.x, this.z - PLANE_HOME.z) > 8;
    return { kind: 'airport', id: 'plane_fetch', label: away ? 'Sprowadź Wilgę pod hangar' : 'Kasa aeroklubu', sublabel: away ? 'Mechanik przyholuje samolot' : 'Twoja Wilga stoi przed hangarem', x: AERO_DESK.x, z: AERO_DESK.z, dist: d };
  }

  interact(id: string): void {
    if (id === 'plane_buy') this.openCard();
    else if (id === 'plane_board') this.board();
    else if (id === 'plane_fetch') {
      this.reset();
      this.say('Wilga czeka przed hangarem.');
    }
  }

  private board(): void {
    if (this.flying) return;
    this.closeCard();
    this.flying = PLANE_STATE.flying = true;
    this.keys.clear();
    this.stick = 0;
    this.camSnap = true;
    this.cockpit = false;
    this.throttle = 0;
    this.speed = 0;
    this.far ??= buildFarView(this.parent);
    this.hud.classList.add('is-on');
    document.body.classList.add('is-flying');
    const first = !gameStore.getSnapshot().flags.hint_plane;
    this.hints.classList.toggle('is-on', first);
    this.hintTimer = first ? 40 : 0;
    if (first) gameStore.setFlag('hint_plane', true);
  }

  /** Koniec sterowania (wysiadka, kraksa, szybka podróż). */
  private unboard(): void {
    this.flying = PLANE_STATE.flying = false;
    this.crashTimer = 0;
    document.body.classList.remove('plane-crash');
    this.keys.clear();
    this.drag = null;
    this.cockpit = false;
    this.model.shell.visible = this.model.prop.root.visible = true;
    this.model.cockpit.visible = false;
    this.throttle = this.speed = this.vy = this.bank = this.pitch = 0;
    this.grounded = true;
    this.hud.classList.remove('is-on');
    document.body.classList.remove('is-flying');
    if (this.far) this.far.group.visible = false;
  }

  /** Szybka podróż w locie: awionetka wraca do hangaru. */
  abort(): void {
    this.closeCard();
    if (!this.flying) return;
    this.unboard();
    this.reset();
  }

  private reset(): void {
    this.x = PLANE_HOME.x;
    this.z = PLANE_HOME.z;
    this.y = AIRPORT_Y;
    this.yaw = PLANE_HOME.yaw;
    this.pitch = this.bank = this.speed = this.vy = this.throttle = 0;
    this.grounded = true;
    this.place();
  }

  private exit(): void {
    // po kraksie samolot i pilot wracają na lotnisko; wysiadka w tej chwili zostawiała na ekranie efekt zderzenia
    if (this.crashTimer > 0) return;
    if (!this.grounded || this.speed > 2) {
      this.say('Najpierw wyląduj i zatrzymaj samolot.');
      return;
    }
    const x = this.x + Math.cos(this.yaw) * 2.8;
    const z = this.z - Math.sin(this.yaw) * 2.8;
    PLANE_STATE.saveX = x;
    PLANE_STATE.saveZ = z;
    this.unboard();
    this.place();
    this.leave(x, z, this.yaw);
  }

  private crash(text: string): void {
    this.say(text, 7);
    audioEngine.playCollision(1);
    this.crashTimer = 1.4;
    this.speed = this.vy = this.throttle = 0;
    document.body.classList.add('plane-crash');
  }

  // ── wejście ──

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (!this.active() || e.ctrlKey || e.metaKey || e.altKey) return;
    const code = e.code;
    if (this.cardOpen) {
      if (code !== 'KeyE' && code !== 'Enter' && code !== 'Escape') return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.repeat) return;
      if (code === 'Escape') this.closeCard();
      else this.buy();
      return;
    }
    if (!this.flying || PASS.has(code) || /^F\d+$/.test(code)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    this.keys.add(code);
    if (e.repeat) return;
    if (code === 'KeyE') {
      // na ziemi i w bezruchu E wysiada, w ruchu to ster kierunku
      if (this.grounded && this.speed < 2) this.exit();
    } else if (code === 'KeyV') {
      this.cockpit = !this.cockpit;
      this.camSnap = true;
    } else if (code === 'KeyH') {
      this.hintTimer = 0;
      this.hints.classList.toggle('is-on');
    }
  };

  private readonly onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private readonly onBlur = (): void => {
    this.keys.clear();
    this.drag = null;
  };

  private readonly onPointerDown = (e: PointerEvent): void => {
    if (this.flying && this.active() && (e.target as HTMLElement).tagName === 'CANVAS') this.drag = { y: e.clientY, id: e.pointerId };
  };

  private readonly onPointerMove = (e: PointerEvent): void => {
    if (this.drag?.id === e.pointerId) this.stick = clamp((e.clientY - this.drag.y) / 160, -1, 1);
  };

  private readonly onPointerUp = (e: PointerEvent): void => {
    if (this.drag?.id !== e.pointerId) return;
    this.drag = null;
    this.stick = 0;
  };

  // ── symulacja ──

  /** Dźwignia gazu przesuwana palcem (0..1). */
  setThrottle(value: number): void {
    if (this.flying && this.active()) this.throttle = clamp(value, 0, 1);
  }

  /** Stan dla przycisków dotykowych. */
  get status(): { throttle: number; canExit: boolean } {
    return { throttle: this.throttle, canExit: this.grounded && this.speed < 2 };
  }

  /** Co klatkę na zewnątrz: napisy, karta zakupu, widoczność i dźwięk postoju. */
  frame(dt: number, px: number, pz: number): void {
    const owned = gameStore.ownsPlane;
    PLANE_STATE.owned = owned;
    PLANE_STATE.x = this.x;
    PLANE_STATE.z = this.z;
    PLANE_STATE.yaw = this.yaw;
    if (this.noteTimer > 0 && (this.noteTimer -= dt) <= 0) this.note.classList.remove('is-on');
    if (this.hintTimer > 0 && (this.hintTimer -= dt) <= 0) this.hints.classList.remove('is-on');
    if (this.cardOpen && Math.hypot(px - AERO_DESK.x, pz - AERO_DESK.z) > 7) this.closeCard();
    this.model.root.visible = owned && (this.flying || Math.hypot(px - this.x, pz - this.z) < 2500);
  }

  step(dt: number): void {
    if (this.crashTimer > 0) {
      this.crashTimer -= dt;
      if (this.crashTimer <= 0) {
        document.body.classList.remove('plane-crash');
        this.unboard();
        this.reset();
        const x = PLANE_HOME.x + 3;
        const z = PLANE_HOME.z + 4;
        this.leave(x, z, PLANE_HOME.yaw);
      }
      return;
    }
    const k = this.active() ? this.keys : new Set<string>();
    const held = (a: string, b?: string): number => (k.has(a) || (b !== undefined && k.has(b)) ? 1 : 0);
    this.throttle = clamp(this.throttle + (held('KeyW') - held('KeyS')) * 0.55 * dt, 0, 1);
    const pull = clamp(held('ArrowDown') - held('ArrowUp') + this.stick + this.touchPull, -1, 1);
    const roll = clamp(held('KeyD', 'ArrowRight') - held('KeyA', 'ArrowLeft') + this.touchRoll, -1, 1);
    const rudder = held('KeyE') - held('KeyQ');
    const brake = held('KeyB', 'Space');

    const prevX = this.x;
    const prevZ = this.z;
    // prawoskrętnie = malejący kurs sceny (przód to +z)
    if (this.grounded) {
      this.speed += (this.throttle * 6.5 - 0.0017 * this.speed * this.speed - (this.speed > 0.05 ? 0.55 : 0) - brake * 9) * dt;
      this.speed = Math.max(0, this.speed);
      const steer = clamp(roll + rudder, -1, 1);
      this.yaw -= steer * Math.min(1, this.speed / 5) * (this.speed > 22 ? 0.22 : 0.75) * dt;
      this.bank = damp(this.bank, 0, 6, dt);
      this.pitch = damp(this.pitch, this.speed > 18 ? pull * 0.14 : 0, 3, dt);
      this.vy = 0;
      if (this.speed > STALL + 2 && (pull > 0.2 || this.speed > 38)) {
        this.grounded = false;
        this.pitch = Math.max(this.pitch, 0.1);
        this.vy = 2;
        this.landedSpeedWarned = false;
      }
    } else {
      this.speed += (this.throttle * 6.5 - 0.0017 * this.speed * this.speed - Math.sin(this.pitch) * 7 - brake * 1.2) * dt;
      this.speed = clamp(this.speed, 12, 72);
      this.bank = damp(this.bank, roll * 0.72, roll ? 2.2 : 1.8, dt);
      this.pitch = clamp(this.pitch + pull * 0.55 * dt, -0.42, 0.36);
      // bez drążka samolot sam się wyrównuje
      if (Math.abs(pull) < 0.05) this.pitch = damp(this.pitch, 0, 0.7, dt);
      const stalled = Math.max(0, STALL - this.speed);
      if (stalled > 0 && this.agl > 6) this.pitch = damp(this.pitch, -0.18, stalled * 0.3, dt);
      this.yaw -= ((9.8 * Math.tan(this.bank)) / Math.max(24, this.speed) + rudder * 0.32) * dt;
      const climb = Math.sin(this.pitch) * this.speed - stalled * 0.7;
      this.vy = damp(this.vy, climb, 3, dt);
      if (this.y > CEILING && this.vy > 0) this.vy = 0;
      // miękkie zawracanie na granicy świata
      if (Math.abs(this.x) > EDGE || Math.abs(this.z) > EDGE) {
        const home = Math.atan2(-this.x, -this.z);
        const d = Math.atan2(Math.sin(home - this.yaw), Math.cos(home - this.yaw));
        this.yaw += clamp(d, -0.5, 0.5) * dt;
        this.bank = damp(this.bank, -Math.sign(d) * 0.5, 3, dt);
        if (this.noteTimer <= 0) this.say('Kontrola obszaru: kończy się mapa. Zawracamy.');
      }
    }
    const horizontal = this.speed * (this.grounded ? 1 : Math.cos(this.pitch)) * dt;
    this.x = clamp(this.x + Math.sin(this.yaw) * horizontal, -14900, 14900);
    this.z = clamp(this.z + Math.cos(this.yaw) * horizontal, -14900, 14900);
    const ground = getTerrainHeight(this.x, this.z);

    if (this.grounded) {
      const fx = Math.sin(this.yaw) * 3;
      const fz = Math.cos(this.yaw) * 3;
      const slope = Math.abs(getTerrainHeight(this.x + fx, this.z + fz) - getTerrainHeight(this.x - fx, this.z - fz)) / 6;
      this.y = ground;
      if (this.wet(this.x, this.z, ground)) this.crash('Chlup. Aeroklub wyłowił Wilgę i odholował na lotnisko.');
      else if (this.speed > 0.2 && this.collision.overlaps(this.x + fx * 0.7, this.z + fz * 0.7, 1.4, GROUND, true)) {
        if (this.speed > 14) this.crash('Wjechałeś w przeszkodę. Awionetka odholowana na lotnisko.');
        else {
          this.x = prevX;
          this.z = prevZ;
          this.speed = 0;
        }
      } else if (slope > 0.22 && this.speed > 9) this.crash('Zbyt stromy stok. Awionetka odholowana na lotnisko.');
    } else {
      this.y += this.vy * dt;
      if (this.y <= ground) this.touchDown(ground);
      else if ((this.y - ground < 14 && this.blocked()) || (this.y - ground < 320 && insideCityBuilding(this.x, this.y - ground, this.z, 2.5))) this.crash('Zderzenie z przeszkodą. Awionetka odholowana na lotnisko.');
    }
    this.agl = Math.max(0, this.y - getTerrainHeight(this.x, this.z));
    this.place();
    spinProp(this.model.prop, 6 + this.throttle * 38, dt);
    this.voice.set(0.05 + this.throttle * 0.08, 38 + this.throttle * 52 + this.speed * 0.25, 500 + this.throttle * 900);
    if ((this.hudTimer -= dt) <= 0) {
      this.hudTimer = 0.1;
      this.drawHud();
    }
  }

  private wet(x: number, z: number, ground: number): boolean {
    if (Math.abs(x) < 1400 && Math.abs(z) < 1400 && ground < 0) return true;
    for (const l of PROVINCE_LAKES) if ((x - l.x) ** 2 + (z - l.z) ** 2 < l.r * l.r) return true;
    return false;
  }

  /** Budynek (nie słupek ani drzewo) pod samolotem tuż nad ziemią. */
  private blocked(): boolean {
    for (const b of this.collision.live) {
      if (b.maxX - b.minX < 6 || b.maxZ - b.minZ < 6) continue;
      if (this.x > b.minX - 2 && this.x < b.maxX + 2 && this.z > b.minZ - 2 && this.z < b.maxZ + 2) return true;
    }
    return false;
  }

  private touchDown(ground: number): void {
    this.y = ground;
    const sink = -this.vy;
    if (this.wet(this.x, this.z, ground)) this.crash('Wodowanie bez pływaków. Awionetka odholowana na lotnisko.');
    else if (sink > 8 || this.pitch < -0.28 || Math.abs(this.bank) > 0.6) this.crash('Twarde lądowanie! Awionetka odholowana na lotnisko, tobie nic się nie stało.');
    else if (sink > 4.2) {
      // odbicie: ostrzeżenie zamiast kary
      this.vy = sink * 0.35;
      this.pitch = 0.04;
      this.bank *= 0.3;
      this.y = ground + 0.05;
      audioEngine.playCollision(0.4);
      this.say('Kangur! Za ostro — przyciągnij delikatnie drążek.', 3);
    } else {
      this.grounded = true;
      this.vy = 0;
      this.pitch = 0;
      if (!this.landedSpeedWarned) {
        this.landedSpeedWarned = true;
        this.say('Przyziemienie. Zdejmij gaz (S) i hamuj (B).', 4);
      }
    }
  }

  private place(): void {
    const root = this.model.root;
    root.position.set(this.x, this.y + 0.06, this.z);
    root.rotation.set(-this.pitch, this.yaw, this.bank);
    root.updateMatrixWorld();
  }

  private drawHud(): void {
    this.cells[0].textContent = String(Math.round(this.speed * 3.6));
    this.cells[1].textContent = String(Math.round(this.agl));
    this.cells[2].textContent = (this.vy > 0.05 ? '+' : '') + this.vy.toFixed(1);
    const course = Math.round(((Math.PI - this.yaw) * 180) / Math.PI);
    this.cells[3].textContent = String(((course % 360) + 360) % 360).padStart(3, '0');
    this.cells[4].textContent = String(Math.round(this.throttle * 100));
    this.bar.style.setProperty('--gas', String(this.throttle));
    this.hud.classList.toggle('is-stall', !this.grounded && this.speed < STALL + 3 && this.agl > 4);
  }

  updateCamera(camera: THREE.PerspectiveCamera, dt: number): void {
    const root = this.model.root;
    this.model.shell.visible = !this.cockpit;
    this.model.cockpit.visible = this.cockpit;
    this.model.prop.root.visible = !this.cockpit;
    if (this.cockpit) {
      camera.position.set(0.2, 2.15, 0.22).applyMatrix4(root.matrixWorld);
      this.camAim.set(0.2, 1.7, 12).applyMatrix4(root.matrixWorld);
      camera.up.set(0, 1, 0).applyQuaternion(root.quaternion);
      camera.lookAt(this.camAim);
      camera.up.set(0, 1, 0);
      return;
    }
    if (this.camSnap) this.camYaw = this.yaw;
    const d = Math.atan2(Math.sin(this.yaw - this.camYaw), Math.cos(this.yaw - this.camYaw));
    this.camYaw += d * (1 - Math.exp(-4 * dt));
    this.v.set(this.x - Math.sin(this.camYaw) * 15, this.y + 5.2 - this.pitch * 7, this.z - Math.cos(this.camYaw) * 15);
    this.v.y = Math.max(this.v.y, getTerrainHeight(this.v.x, this.v.z) + 1.2);
    // pozycja względna do samolotu — kamera nie zostaje w tyle przy dużej prędkości
    this.camPos.set(this.v.x, this.camSnap ? this.v.y : damp(this.camPos.y, this.v.y, 6, dt), this.v.z);
    this.camSnap = false;
    camera.position.copy(this.camPos);
    camera.lookAt(this.x + Math.sin(this.yaw) * 4, this.y + 2 + this.pitch * 5, this.z + Math.cos(this.yaw) * 4);
  }

  /** Panorama: widoczna w locie, z dziurą w miejscu szczegółowych kafli świata. */
  updateFar(): void {
    this.far?.update(this.x, this.z, this.agl);
  }

  /** Ta sama panorama dla pieszego i kierowcy wysoko na Górze Solnej. */
  updateFarFromGround(x: number, z: number, above: number): void {
    if (above > 0) (this.far ??= buildFarView(this.parent)).update(x, z, above);
    else if (this.far) this.far.group.visible = false;
  }
}
