/**
 * FinaleController — Noc Obecności: telefon od Sowy, rozmowa pod masztem RTCN, przerywnik z ujęciami
 * z całego województwa i karta końcowa. Stan siedzi we flagach `final_*`.
 */
import { DUTY, FINALE_CALL, FINALE_ENDS, FINALE_START, MAST, allStoriesFinished, finaleEnd, mastDialogue, type FinaleEnd } from '../data/finale';
import { getTerrainHeight } from '../engine/Terrain';
import type { FlightPath, JobSpot } from '../engine/Engine';
import type { GameSnapshot } from '../types/game';
import type { CutsceneId } from './CutscenePlayer';
import type { HudController } from './HudController';

export interface FinaleCallbacks {
  snapshot(): GameSnapshot;
  setFlag(key: string): void;
  talk: HudController['openCustomDialogue'];
  /** gracz stoi na zewnątrz i nic nie zasłania gry */
  free(): boolean;
  ring(): void;
  setSpots(spots: JobSpot[]): void;
  play(id: CutsceneId): void;
  fly(path: FlightPath, seconds: number): void;
  showEnding(): void;
}

/** Ujęcia finału: maszt, potańcówka w Lipowcu, rynek stolicy, dolina. Wysokości liczone od ziemi. */
const SHOTS: readonly FlightPath[] = [
  { hour: 22, weather: 'stillness', pos: [[7024, 5, -12170], [7004, 14, -12150], [6960, 40, -12126]], look: [[7027, 3, -12204], [7016, 12, -12204], [6998, 60, -12202]] },
  { hour: 22.1, weather: 'stillness', pos: [[2659, 9, -10503], [2654, 6, -10506], [2648, 3.4, -10508]], look: [[2633, 3, -10509], [2633, 2.4, -10511], [2632, 2, -10512]] },
  { hour: 22.3, weather: 'stillness', pos: [[6458, 34, -2436], [6520, 58, -2370], [6590, 96, -2290]], look: [[6480, 20, -2560], [6500, 20, -2560], [6500, 14, -2560]] },
  { hour: 22.6, weather: 'stillness', pos: [[48, 14, -300], [-10, 24, -250], [-90, 48, -190]], look: [[10, 5, -360], [-10, 5, -340], [-30, 4, -330]] },
];
const onGround = (s: FlightPath): FlightPath => {
  const up = (pts: FlightPath['pos']): FlightPath['pos'] => pts.map(([x, y, z]) => [x, y + getTerrainHeight(x, z), z]) as unknown as FlightPath['pos'];
  return { ...s, pos: up(s.pos), look: up(s.look) };
};
const DELAY = 9;

export class FinaleController {
  private wait = DELAY;
  private rang = 0;
  private shot = 0;
  private signature = '';

  constructor(private readonly cb: FinaleCallbacks) {}

  /** Po każdej zmianie zapisu: punkt pod masztem i start emisji po wyborze. */
  sync(): void {
    const s = this.cb.snapshot(), end = finaleEnd(s.flags);
    const sig = `${!!s.flags[FINALE_START]}|${end}|${allStoriesFinished(s)}`;
    if (sig === this.signature) return;
    this.signature = sig;
    const on = s.flags[FINALE_START] && !end && allStoriesFinished(s);
    this.cb.setSpots(on ? [{ id: 'final:maszt', x: MAST.x, z: MAST.z, radius: 3, interiorId: null, label: `Porozmawiaj: ${DUTY.name}`, sublabel: DUTY.role }] : []);
  }

  reload(): void {
    this.signature = '';
    this.wait = DELAY;
    this.sync();
  }

  /** Raz na klatkę gry: telefon dzwoni, gdy gracz ma chwilę. */
  tick(dt: number): void {
    const s = this.cb.snapshot();
    if (s.exploration || !allStoriesFinished(s)) return;
    const end = finaleEnd(s.flags);
    if (end) {
      // wybór zapadł, a emisji jeszcze nie było (także po wczytaniu zapisu z tej chwili)
      if (!s.flags.final_emisja && this.cb.free()) {
        this.cb.setFlag('final_emisja');
        this.cb.setFlag(`seen_final_end_${end}`);
        this.shot = 0;
        this.cb.play(`final_${end}`);
      }
      return;
    }
    if (s.flags[FINALE_START] || !this.cb.free()) { this.rang = 0; return; }
    this.wait -= dt;
    if (this.wait > 0) return;
    // dwa dzwonki, potem słuchawka
    this.rang++;
    this.wait = 1.7;
    if (this.rang <= 2) return this.cb.ring();
    this.rang = 0;
    this.wait = 25;
    this.cb.talk(FINALE_CALL);
  }

  interact(): void {
    const talk = mastDialogue(this.cb.snapshot());
    if (talk.start === 'a') this.cb.setFlag('final_rozmowa');
    this.cb.talk({ ...DUTY, ...talk });
  }

  isFinale(id: CutsceneId): boolean {
    return FINALE_ENDS.some((e: FinaleEnd) => id === `final_${e}`);
  }

  begin(duration: number): void {
    this.shot = 0;
    this.cb.fly(onGround(SHOTS[0]), duration / SHOTS.length);
  }

  /** Czas w bieżącym ujęciu; na granicy ustawia następne. */
  shotTime(elapsed: number, duration: number): number {
    const len = duration / SHOTS.length, now = Math.min(SHOTS.length - 1, Math.floor(elapsed / len));
    if (now !== this.shot) {
      this.shot = now;
      this.cb.fly(onGround(SHOTS[now]), len);
    }
    return elapsed - now * len;
  }

  end(): void {
    this.cb.showEnding();
  }
}
