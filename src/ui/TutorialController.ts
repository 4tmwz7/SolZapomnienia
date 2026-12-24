/**
 * TutorialController — samouczek po intro (jedno zadanie naraz, zaliczane działaniem)
 * oraz jednorazowe podpowiedzi kontekstowe. Karta siedzi w dolnej warstwie HUD-u,
 * nad monitem interakcji, więc nie zasłania gry i znika razem z HUD-em.
 */

import { getCurrentObjective, findClue } from '../data/objectives';
import { TESTIMONIES } from '../data/narrative';
import { SLUICES } from '../data/world';
import { WADE_DEPTH, getTerrainHeight } from '../engine/Terrain';
import { gameStore } from '../systems/GameStore';
import { WATER_HEIGHTS, type GameSnapshot } from '../types/game';
import { IS_MOBILE } from '../mobile/device';

type StepId = 'move' | 'camera' | 'run' | 'sonar' | 'talk' | 'codex' | 'map' | 'car';

export type TutorialEvent = 'sonar' | 'talk' | 'codex' | 'map' | 'car';

interface Step {
  id: StepId;
  title: string;
  text: string;
  pad: string;
  optional?: boolean;
}

const STEPS: readonly Step[] = [
  {
    id: 'move',
    title: 'Przejdź kilka metrów',
    text: 'Chodzisz klawiszami <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd>.',
    pad: 'Chodzisz <kbd>lewą gałką</kbd>.',
  },
  {
    id: 'camera',
    title: 'Rozejrzyj się',
    text: 'Przytrzymaj przycisk myszy i przeciągnij albo użyj <kbd>strzałek</kbd>.',
    pad: 'Kamerę obraca <kbd>prawa gałka</kbd>.',
  },
  {
    id: 'run',
    title: 'Pobiegnij',
    text: 'Przytrzymaj <kbd>Shift</kbd> podczas marszu.',
    pad: 'Przytrzymaj <kbd>LB</kbd> podczas marszu.',
  },
  {
    id: 'sonar',
    title: 'Puść sonar',
    text: '<kbd>Spacja</kbd>: fala światła odsłania echa i ukryte przedmioty. Oscyloskop w rogu pokazuje, czy coś jest blisko.',
    pad: '<kbd>Y</kbd>: fala światła odsłania echa i ukryte przedmioty. Oscyloskop w rogu pokazuje, czy coś jest blisko.',
  },
  {
    id: 'talk',
    title: 'Dojdź do celu i porozmawiaj',
    text: 'Idź za pomarańczową linią i znacznikiem, a na miejscu wciśnij <kbd>E</kbd>.',
    pad: 'Idź za pomarańczową linią i znacznikiem, a na miejscu wciśnij <kbd>A</kbd>.',
  },
  {
    id: 'codex',
    title: 'Otwórz Kodeks',
    text: '<kbd>J</kbd>: tu łączysz dwa tropy w zeznanie. Zeznania otwierają śluzy, woda opada i odsłania nową część doliny.',
    pad: '<kbd>D-Pad ←</kbd>: tu łączysz dwa tropy w zeznanie. Zeznania otwierają śluzy, woda opada i odsłania nową część doliny.',
  },
  {
    id: 'map',
    title: 'Otwórz mapę',
    text: '<kbd>M</kbd>: kliknij przystanek, by tam pojechać, albo dowolny punkt, by wytyczyć trasę.',
    pad: '<kbd>Select</kbd>: z mapy pojedziesz na przystanek lub wytyczysz trasę.',
  },
  {
    id: 'car',
    title: 'Wsiądź do auta',
    text: 'Maluch stoi przy (18, −304). Podejdź i wciśnij <kbd>E</kbd>. Ten krok możesz pominąć.',
    pad: 'Maluch stoi przy (18, −304). Podejdź i wciśnij <kbd>A</kbd>. Ten krok możesz pominąć.',
    optional: true,
  },
];

type HintId = 'interior' | 'boat' | 'enemy' | 'water' | 'sluice' | 'pair';

const HINTS: Record<HintId, { title: string; text: string; pad: string }> = {
  interior: {
    title: 'W budynku',
    text: 'Sonar <kbd>Spacja</kbd> działa też w środku. Wychodzisz drzwiami: <kbd>E</kbd>.',
    pad: 'Sonar <kbd>Y</kbd> działa też w środku. Wychodzisz drzwiami: <kbd>A</kbd>.',
  },
  boat: {
    title: 'Łódź',
    text: '<kbd>W</kbd><kbd>S</kbd> wiosło, <kbd>A</kbd><kbd>D</kbd> ster, <kbd>Shift</kbd> szybciej. Przy brzegu <kbd>E</kbd>, żeby wysiąść.',
    pad: 'Płyniesz <kbd>lewą gałką</kbd>, <kbd>LB</kbd> przyspiesza. Przy brzegu <kbd>A</kbd>, żeby wysiąść.',
  },
  enemy: {
    title: 'Zagrożenie',
    text: 'Atak: klik lub <kbd>G</kbd>. Unik: <kbd>C</kbd>. Leczenie ziołami: <kbd>H</kbd>.',
    pad: 'Atak: <kbd>X</kbd>. Unik: <kbd>B</kbd>. Leczenie ziołami: <kbd>D-Pad ↑</kbd>.',
  },
  water: {
    title: 'Za głęboko',
    text: 'Pieszo tędy nie przejdziesz. Obejdź brzegiem albo weź łódź Józefa przy (22, −264).',
    pad: 'Pieszo tędy nie przejdziesz. Obejdź brzegiem albo weź łódź Józefa przy (22, −264).',
  },
  sluice: {
    title: 'Śluza gotowa',
    text: 'Masz dość zeznań. Idź do śluzy i zakręć korbą <kbd>E</kbd>: woda opadnie.',
    pad: 'Masz dość zeznań. Idź do śluzy i zakręć korbą <kbd>A</kbd>: woda opadnie.',
  },
  pair: {
    title: 'Dwa tropy pasują',
    text: 'Otwórz Kodeks <kbd>J</kbd>, zakładkę „Zeznania”, i połącz je.',
    pad: 'Otwórz Kodeks <kbd>D-Pad ←</kbd>, zakładkę „Zeznania”, i połącz je.',
  },
};

/** Wersja na telefon: te same kroki, ale o przyciskach na ekranie. */
const TOUCH: Record<StepId | HintId, string> = {
  move: 'Połóż lewy kciuk na dole ekranu i przesuń.',
  camera: 'Przeciągnij palcem po prawej stronie ekranu. Dwa palce przybliżają.',
  run: 'Odchyl gałkę do oporu.',
  sonar: 'Przycisk <b>Latarnia</b>: fala światła odsłania echa i ukryte przedmioty. Im pełniejszy pierścień wokół niego, tym bliżej.',
  talk: 'Idź za pomarańczową linią i znacznikiem. Na miejscu pojawi się przycisk z nazwą czynności.',
  codex: 'Menu w rogu, potem <b>Kodeks</b>: tu łączysz dwa tropy w zeznanie. Zeznania otwierają śluzy i woda opada.',
  map: 'Dotknij minimapy. Na mapie wybierzesz przystanek albo wytyczysz trasę.',
  car: 'Maluch stoi przy (18, −304). Podejdź i dotknij przycisku z jego nazwą. Ten krok możesz pominąć.',
  interior: '<b>Latarnia</b> działa też w środku. Wychodzisz drzwiami.',
  boat: 'Gałka w górę i w dół to wiosło, w boki ster. Do oporu płyniesz szybciej. Wysiądziesz przy brzegu.',
  enemy: 'Pod prawym kciukiem masz <b>Atak</b>, <b>Unik</b> i <b>Zioła</b>. Celowanie pomaga samo.',
  water: 'Pieszo tędy nie przejdziesz. Obejdź brzegiem albo weź łódź Józefa przy (22, −264).',
  sluice: 'Masz dość zeznań. Idź do śluzy i zakręć korbą: woda opadnie.',
  pair: 'Otwórz <b>Kodeks</b> z menu, zakładkę „Zeznania”, i połącz je.',
};

const HINT_MS = 11000;
const DONE_MS = 1300;

const padConnected = (): boolean =>
  typeof navigator.getGamepads === 'function' && Array.from(navigator.getGamepads()).some(Boolean);

export class TutorialController {
  private readonly el: HTMLDivElement;
  private html = '';
  private active = false;
  private doneStep: Step | null = null;
  private doneLeft = 0;
  private hint: HintId | null = null;
  private hintLeft = 0;
  private moved = 0;
  private turned = 0;
  private ran = 0;
  private last: { x: number; z: number; yaw: number } | null = null;

  constructor(private readonly isBlocked: () => boolean) {
    this.el = document.createElement('div');
    this.el.className = 'coach';
    this.el.hidden = true;
    this.el.setAttribute('aria-live', 'polite');
    const prompt = document.querySelector('.bottom-layer [data-ref="prompt"]');
    prompt?.parentElement?.insertBefore(this.el, prompt);
    this.el.addEventListener('click', (ev) => {
      const action = (ev.target as HTMLElement).closest<HTMLElement>('[data-coach]')?.dataset.coach;
      if (!action) return;
      (ev.target as HTMLElement).closest('button')?.blur();
      if (action === 'skip') this.skip();
      else if (action === 'skip-step') this.complete('car');
      else this.hint = null;
      this.render();
    });
    window.addEventListener('keydown', this.onKeyDown);
  }

  /** Nowa gra (po intro) albo powtórka z opcji. */
  start(): void {
    if (gameStore.exploration) {
      this.active = false;
      this.hint = null;
      this.doneStep = null;
      this.render();
      return;
    }
    for (const step of STEPS) gameStore.setFlag(`tut_${step.id}`, false);
    gameStore.setFlag('tutorial_done', false);
    gameStore.setFlag('tutorial_active', true);
    this.resume();
  }

  /** Wczytanie zapisu: dokończ samouczek, jeśli był w trakcie. */
  resume(): void {
    if (gameStore.exploration) {
      this.active = false;
      this.hint = null;
      this.doneStep = null;
      this.last = null;
      this.render();
      return;
    }
    const flags = gameStore.getSaveData().flags;
    this.active = !!flags.tutorial_active && !flags.tutorial_done;
    this.hint = null;
    this.doneStep = null;
    this.last = null;
    this.moved = this.turned = this.ran = 0;
    this.render();
  }

  isActive(): boolean {
    return this.active;
  }

  skip(): void {
    this.active = false;
    this.doneStep = null;
    gameStore.setFlag('tutorial_done', true);
    this.render();
  }

  notify(event: TutorialEvent): void {
    this.complete(event);
  }

  update(snapshot: GameSnapshot, cameraYaw: number, dt: number): void {
    if (snapshot.exploration) {
      if (this.active || this.hint || this.doneStep) {
        this.active = false;
        this.doneStep = null;
        this.hint = null;
        this.render();
      }
      return;
    }
    const prev = this.last;
    this.last = { x: snapshot.playerX, z: snapshot.playerZ, yaw: cameraYaw };
    if (this.isBlocked()) return;

    if (this.doneStep) {
      this.doneLeft -= dt * 1000;
      if (this.doneLeft <= 0) this.doneStep = null;
    }
    if (this.hint) {
      this.hintLeft -= dt * 1000;
      if (this.hintLeft <= 0) this.hint = null;
    }

    // ruch, kamerę i bieg liczymy zawsze — gracz nie musi ich powtarzać „na komendę”
    if (this.active && prev) {
      const moved = Math.hypot(snapshot.playerX - prev.x, snapshot.playerZ - prev.z);
      // duży skok to teleport albo drzwi, nie marsz
      if (moved < 3) {
        this.moved += moved;
        const threshold = snapshot.currentInterior ? 8 : 13;
        if (dt > 0 && moved / dt > threshold) this.ran += dt;
      }
      const turn = Math.abs(Math.atan2(Math.sin(cameraYaw - prev.yaw), Math.cos(cameraYaw - prev.yaw)));
      if (turn < 0.6) this.turned += turn;
      // najpierw bieżące zadanie dostaje swoją animację, potem kolejne
      if (!this.doneStep) {
        if (this.moved >= 6) this.complete('move');
        if (this.turned >= 0.8) this.complete('camera');
        if (this.ran >= 0.6) this.complete('run');
      }
    }

    if (!this.hint) this.pickHint(snapshot);
    this.render();
  }

  private current(): Step | null {
    if (!this.active) return null;
    const flags = gameStore.getSaveData().flags;
    return STEPS.find((s) => !flags[`tut_${s.id}`]) ?? null;
  }

  private complete(id: StepId): void {
    if (!this.active) return;
    const flags = gameStore.getSaveData().flags;
    if (flags[`tut_${id}`]) return;
    const shown = this.current();
    gameStore.setFlag(`tut_${id}`, true);
    // zadania zrobione „z wyprzedzeniem” też się liczą, ale animujemy tylko widoczne
    if (shown?.id === id) {
      this.doneStep = shown;
      this.doneLeft = DONE_MS;
    }
    if (!this.current()) {
      this.active = false;
      gameStore.setFlag('tutorial_done', true);
    }
    this.render();
  }

  private pickHint(s: GameSnapshot): void {
    const flags = gameStore.getSaveData().flags;
    const fresh = (id: HintId): boolean => !flags[`hint_${id}`];
    const show = (id: HintId): void => {
      gameStore.setFlag(`hint_${id}`, true);
      this.hint = id;
      this.hintLeft = HINT_MS;
    };
    if (fresh('enemy') && (s.combat.inCombat || (s.combat.nearestEnemyDist > 0 && s.combat.nearestEnemyDist < 18))) {
      return show('enemy');
    }
    if (fresh('boat') && s.boat.boarded) return show('boat');
    if (fresh('interior') && s.currentInterior) return show('interior');
    if (fresh('water') && this.facingDeepWater(s)) return show('water');
    if (fresh('pair')) {
      const have = new Set([...s.collectedArtifacts, ...s.heardEchoes]);
      const pair = TESTIMONIES.some(
        (t) => !s.solvedTestimonies.includes(t.id) && t.cluePair.every((c) => have.has(c) && findClue(c)),
      );
      if (pair) return show('pair');
    }
    if (fresh('sluice') && SLUICES.some((x) => !s.activatedSluices.includes(x.id) && x.targetWaterLevel < s.waterLevel)) {
      if (getCurrentObjective(s).id.startsWith('sluice:')) return show('sluice');
    }
  }

  private facingDeepWater(s: GameSnapshot): boolean {
    if (s.currentInterior || s.boat.boarded || s.taxi?.boarded || s.waterLevel === 0) return false;
    const heading = gameStore.getPlayerHeading();
    const x = s.playerX + Math.sin(heading) * 2.5;
    const z = s.playerZ + Math.cos(heading) * 2.5;
    return WATER_HEIGHTS[s.waterLevel] - getTerrainHeight(x, z) > WADE_DEPTH + 0.15;
  }

  private render(): void {
    const pad = padConnected();
    let html = '';
    if (this.hint) {
      const h = HINTS[this.hint];
      html = `<p class="coach__kicker">Podpowiedź</p>
        <p class="coach__title">${h.title}</p>
        <p class="coach__text">${IS_MOBILE ? TOUCH[this.hint] : pad ? h.pad : h.text}</p>
        <div class="coach__actions"><button type="button" data-coach="ok">Rozumiem</button></div>`;
    } else {
      const done = !!this.doneStep;
      const step = this.doneStep ?? this.current();
      if (step) {
        const n = STEPS.indexOf(step) + 1;
        html = `<p class="coach__kicker">Samouczek ${n}/${STEPS.length}</p>
          <p class="coach__title${done ? ' is-done' : ''}">${done ? '<i aria-hidden="true">✓</i>' : ''}<span>${step.title}</span></p>
          <p class="coach__text">${IS_MOBILE ? TOUCH[step.id] : pad ? step.pad : step.text}</p>
          <div class="coach__actions">
            ${step.optional ? '<button type="button" data-coach="skip-step">Pomiń ten krok</button>' : ''}
            <button type="button" data-coach="skip">Pomiń${IS_MOBILE ? '' : ' samouczek '}${IS_MOBILE ? '' : pad ? '(Start → opcje)' : '<kbd>Backspace</kbd>'}</button>
          </div>`;
      }
    }
    if (html === this.html) return;
    this.html = html;
    this.el.innerHTML = html;
    this.el.hidden = !html;
  }

  private readonly onKeyDown = (ev: KeyboardEvent): void => {
    if (ev.code !== 'Backspace' || ev.repeat || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (!this.active || this.isBlocked()) return;
    const t = ev.target as HTMLElement | null;
    if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
    ev.preventDefault();
    this.skip();
  };
}
