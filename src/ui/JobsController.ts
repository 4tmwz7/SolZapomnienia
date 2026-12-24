/**
 * JobsController — zarobki w Solnogrodzie: renowacja klasyków u Bogdana, znaleziska
 * z leśnych chatek, zlecenia zdjęciowe „Kuriera” i przewozy z Terminalu Solanki.
 * Styl paneli jak w AgriEstateController (.szx + .sz-agri). Esc zamyka.
 */
import {
  BARN_FIND_CARS,
  CAPITAL_CARGO_RUNS,
  CAPITAL_PHOTO_CONTRACTS,
  FOREST_CABINS,
  getAntiqueBuybackZloty,
  type BarnFindCar,
  type BarnFindCarId,
  type CapitalCargoRun,
  type CapitalPhotoContract,
  type ForestCabin,
} from '../data/capitalStory';
import { PHOTO_SUBJECTS, SHOW_SPOT, cabinPos, carSpot, ownedAntiques, type JobsState } from '../data/jobs';
import { formatZloty } from '../data/combat';
import type { JobSpot } from '../engine/Engine';
import type { InteriorId, VehicleId } from '../types/game';

export interface JobsCallbacks {
  getJobs: () => JobsState;
  setJobs: (next: JobsState) => void;
  getCash: () => number;
  spendCash: (amount: number) => boolean;
  addCash: (amount: number) => void;
  /** kryształy białej soli, które gracz ma w tej chwili */
  getSalt: () => number;
  setFlag: (key: string) => boolean;
  grantVehicle: (id: VehicleId) => void;
  driveOut: (id: VehicleId) => void;
  driving: () => { boarded: boolean; x: number; z: number; speed: number; bumps: number; vehicle: VehicleId };
  cameraAim: () => { x: number; z: number; fx: number; fz: number; interior: InteriorId | null };
  getHour: () => number;
  setMarker: (target: { x: number; z: number } | null) => void;
  setGps: (x: number, z: number, label: string) => void;
  setSpots: (spots: JobSpot[]) => void;
  /** po każdej zmianie stanu (rekwizyty w świecie) */
  onState: (state: JobsState) => void;
  toast: (kicker: string, title: string, text: string) => void;
  sound: (kind: 'click' | 'cash') => void;
  onOpen: () => void;
  onClose: () => void;
}

type View = 'workshop' | 'press' | 'cargo' | 'paper';

const WRECK_ADVANCE = 18000;
const CARGO_RADIUS = 22;
/** powtórny kurs tą samą trasą: połowa stawki i połowa soli */
const REPEAT_MULT = 0.5;
const PHOTO_BONUS = 1.25;
const PHOTO_COS = Math.cos((35 * Math.PI) / 180);

const STYLE_ID = 'sz-jobs-styles';
const STYLES = `
.sz-jobs .sz-agri-grid{grid-template-columns:repeat(auto-fill,minmax(290px,1fr))}
.sz-jobs .sz-agri-card button{margin-top:4px}
.sz-jobs .sz-agri-card .sz-jobs-actions{display:flex;flex-wrap:wrap;gap:6px;margin-top:auto;padding-top:4px}
.sz-jobs .sz-jobs-swatch{display:inline-block;width:12px;height:12px;border:1px solid #2b2620;margin-right:6px}
.sz-jobs .sz-jobs-parts{margin:2px 0;padding:0;list-style:none}
.sz-jobs .sz-jobs-parts li{display:flex;justify-content:space-between;gap:8px;align-items:center;font:12px/1.4 var(--mono);padding:3px 0;border-bottom:1px dotted var(--m)}
.sz-jobs .sz-jobs-parts li.is-done{color:#3f6236}
.sz-jobs .sz-jobs-stamp{display:inline-block;align-self:flex-start;border:2px solid var(--r);color:var(--r);padding:1px 6px;font:700 11px var(--mono);transform:rotate(-2deg)}
.sz-jobs.is-paper .szx-sheet{width:min(620px,94vw)}
.sz-jobs-letter{font:15px/1.65 'IBM Plex Serif',Georgia,serif;margin:8px 0}
.sz-jobs-track{position:fixed;left:18px;top:44%;z-index:40;max-width:310px;pointer-events:none;background:#e6dec8;color:#2b2620;border:1px solid #8f6f3e;border-left:4px solid #3f6236;padding:7px 11px;font:600 12px/1.5 'IBM Plex Mono','Courier New',monospace;white-space:pre-line}
.sz-jobs-track[hidden]{display:none}
#ui-root[data-photo='on'] ~ .sz-jobs-track{display:none}
`;

function esc(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const distText = (d: number): string => (d >= 1000 ? `${(d / 1000).toFixed(1).replace('.', ',')} km` : `${Math.round(d / 10) * 10} m`);
const clock = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const crystals = (n: number): string => `${n} kryszt.`;

export function cargoPayout(run: CapitalCargoRun, elapsed: number, bumps: number, repeat: boolean): { zloty: number; salt: number; note: string } {
  const spare = (run.timeLimitSec - elapsed) / run.timeLimitSec;
  // przed czasem do +25%, po czasie stawka spada do 30%
  const time = spare >= 0 ? 1 + 0.25 * spare : Math.max(0.3, 1 + spare);
  const broken = bumps > run.maxBumps;
  const damage = broken ? 0.35 : 1 - 0.08 * bumps;
  const mult = repeat ? REPEAT_MULT : 1;
  const zloty = Math.round((run.rewardZloty * time * damage * mult) / 100) * 100;
  const salt = broken ? 0 : Math.round(run.saltBonus * mult);
  const note = `${spare >= 0 ? 'Przed czasem' : 'Spóźnienie'} ${clock(Math.abs(run.timeLimitSec - elapsed))} · stłuczki ${bumps}/${run.maxBumps}${broken ? ' (ładunek uszkodzony)' : ''}`;
  return { zloty, salt, note };
}

export class JobsController {
  private readonly cb: JobsCallbacks;
  private readonly root: HTMLDivElement;
  private readonly overlay: HTMLDivElement;
  private readonly track: HTMLDivElement;
  private view: View | null = null;
  private paper: ForestCabin | null = null;
  private message = '';
  private state: JobsState;
  private lastBumps = 0;
  private trackAccum = 0;
  private saveAccum = 0;

  constructor(callbacks: JobsCallbacks) {
    this.cb = callbacks;
    if (!document.getElementById(STYLE_ID)) {
      const style = document.createElement('style');
      style.id = STYLE_ID;
      style.textContent = STYLES;
      document.head.appendChild(style);
    }
    this.root = document.createElement('div');
    this.root.className = 'szx sz-agri sz-jobs';
    this.overlay = document.createElement('div');
    this.overlay.className = 'szx-overlay';
    this.overlay.setAttribute('role', 'dialog');
    this.overlay.setAttribute('aria-modal', 'true');
    this.overlay.hidden = true;
    this.root.appendChild(this.overlay);
    document.body.appendChild(this.root);
    this.track = document.createElement('div');
    this.track.className = 'sz-jobs-track';
    this.track.hidden = true;
    document.body.appendChild(this.track);
    this.overlay.addEventListener('click', this.onClick);
    window.addEventListener('keydown', this.onKeyDown, true);
    this.state = callbacks.getJobs();
    this.reload();
  }

  isOpen(): boolean {
    return this.view !== null;
  }

  /** Po wczytaniu innego zapisu (nowa wyprawa, eksploracja, powrót). */
  reload(): void {
    this.close();
    this.state = this.cb.getJobs();
    this.lastBumps = this.cb.driving().bumps;
    this.track.hidden = true;
    this.apply();
  }

  interact(id: string): void {
    const [, kind, arg] = id.split(':');
    if (kind === 'workshop') this.open('workshop');
    else if (kind === 'press') this.open('press');
    else if (kind === 'board') this.open('cargo');
    else if (kind === 'cabin') this.searchCabin(arg);
  }

  openCargo(): void {
    this.open('cargo');
  }

  /** Wrak w stodole: trafia do warsztatu raz na zawsze. */
  collectWreck(carId: string): void {
    const car = BARN_FIND_CARS.find((c) => c.id === carId);
    if (!car) return;
    this.state = this.cb.getJobs();
    if (this.state.cars[car.id]) {
      this.cb.toast('Opuszczony garaż', car.name, 'Stodoła pusta. Ten klasyk jest już wpisany do księgi Warsztatu Bogdana.');
      return;
    }
    const spot = carSpot(car.id);
    const first = this.cb.setFlag(`garage_found_${spot?.id}`);
    this.state.cars[car.id] = { status: 'restoring', parts: [], premium: false };
    this.commit();
    if (first) this.cb.addCash(WRECK_ADVANCE);
    this.cb.sound('cash');
    this.cb.toast(
      'Wrak jedzie do Warsztatu Bogdana',
      `${car.name}`,
      `${car.storyNote}${first ? ` Zaliczka od kolekcjonerów: +${formatZloty(WRECK_ADVANCE)}.` : ''}`,
    );
  }

  /** Wywoływane po naciśnięciu migawki Zenita. */
  onPhoto(): void {
    this.state = this.cb.getJobs();
    const aim = this.cb.cameraAim();
    if (aim.interior !== null) return;
    const hour = this.cb.getHour();
    for (const c of CAPITAL_PHOTO_CONTRACTS) {
      if (this.state.photos[c.id]?.state !== 'active') continue;
      if (Math.hypot(c.x - aim.x, c.z - aim.z) > c.radius) continue;
      const s = PHOTO_SUBJECTS[c.id];
      const dx = s.x - aim.x;
      const dz = s.z - aim.z;
      const len = Math.hypot(dx, dz);
      if (len > 3 && (dx * aim.fx + dz * aim.fz) / len < PHOTO_COS) {
        this.cb.toast('Kurier · nie ten kadr', c.title, `Jesteś na miejscu, ale obiektyw patrzy gdzie indziej. W kadrze ma być: ${s.where}.`);
        continue;
      }
      const bonus = !c.bestHours || (hour >= c.bestHours[0] && hour < c.bestHours[1]);
      this.state.photos[c.id] = { state: 'shot', bonus };
      this.commit();
      this.cb.toast(
        'Kurier · odbitka gotowa',
        c.title,
        `${bonus ? 'Światło jak zamówione — będzie premia.' : 'Światło nie to, ale ujęcie się nada.'} Zanieś klatkę do Redakcji „Kuriera”.`,
      );
    }
  }

  /** Raz na klatkę gry (nie w czasie otwartych paneli). */
  tick(dt: number, visible: boolean): void {
    const s = this.state;
    if (!visible) {
      this.track.hidden = true;
      return;
    }
    const d = this.cb.driving();
    const run = s.cargo ? CAPITAL_CARGO_RUNS.find((r) => r.id === s.cargo!.id) : undefined;
    if (s.cargo && run) {
      const deliver = s.cargo.phase === 'deliver';
      const gx = deliver ? run.toX : run.fromX;
      const gz = deliver ? run.toZ : run.fromZ;
      if (deliver) {
        s.cargo.elapsed += dt;
        s.cargo.bumps += Math.max(0, d.bumps - this.lastBumps);
        this.saveAccum += dt;
      }
      this.lastBumps = d.bumps;
      const near = d.boarded && Math.abs(d.x - gx) < CARGO_RADIUS && Math.abs(d.z - gz) < CARGO_RADIUS;
      if (near && d.speed < 5) {
        if (deliver) this.finishRun(run);
        else this.loadRun(run);
      } else if (deliver && s.cargo.elapsed > run.timeLimitSec * 2) {
        this.state.cargo = null;
        this.commit();
        this.cb.toast('Terminal · kurs przepadł', run.title, 'Odbiorca przestał czekać. Zlecenie można wziąć od nowa.');
      } else if (this.saveAccum >= 5) {
        this.saveAccum = 0;
        this.cb.setJobs(s);
      }
    }
    if (d.boarded) this.checkShow(d.x, d.z, d.vehicle);
    this.trackAccum += dt;
    if (this.trackAccum < 0.25) return;
    this.trackAccum = 0;
    this.renderTrack(d);
  }

  /* -------------------------------------------------------------- logika */

  private commit(): void {
    this.cb.setJobs(this.state);
    this.apply();
  }

  private apply(): void {
    const s = this.state;
    const spots: JobSpot[] = [
      { id: 'job:workshop', x: -2.6, z: 5.8, radius: 2.6, interiorId: 'capital_warsztat' as InteriorId, label: 'Stanowisko renowacji', sublabel: 'Klasyki: części, montaż, sprzedaż' },
      { id: 'job:press', x: -4.2, z: 3.2, radius: 2.4, interiorId: 'capital_redakcja' as InteriorId, label: 'Biurko fotoedytora', sublabel: 'Zlecenia dla Zenita i odbitki' },
    ];
    for (const cabin of FOREST_CABINS) {
      const p = cabinPos(cabin);
      const taken = s.cabins.includes(cabin.id);
      spots.push({
        id: `job:cabin:${cabin.id}`,
        x: p.x,
        z: p.z - 0.4,
        radius: 3.4,
        interiorId: null,
        label: cabin.name,
        sublabel: taken ? 'Przeczytaj jeszcze raz' : 'Zawiniątko na ganku · przeszukaj',
      });
    }
    this.cb.setSpots(spots);
    const run = s.cargo ? CAPITAL_CARGO_RUNS.find((r) => r.id === s.cargo!.id) : undefined;
    if (run && s.cargo) this.cb.setMarker(s.cargo.phase === 'deliver' ? { x: run.toX, z: run.toZ } : { x: run.fromX, z: run.fromZ });
    else this.cb.setMarker(null);
    this.cb.onState(s);
  }

  private searchCabin(id: string): void {
    const cabin = FOREST_CABINS.find((c) => c.id === id);
    if (!cabin) return;
    this.state = this.cb.getJobs();
    let note = '';
    if (!this.state.cabins.includes(id)) {
      this.state.cabins.push(id);
      this.state.saltEarned += cabin.find.saltCrystals;
      this.commit();
      this.cb.sound('cash');
      note = `Zabrano: ${cabin.find.name} i ${crystals(cabin.find.saltCrystals)} białej soli.`;
    }
    this.paper = cabin;
    this.open('paper');
    this.message = note;
    this.refresh();
  }

  private loadRun(run: CapitalCargoRun): void {
    const c = this.state.cargo!;
    c.phase = 'deliver';
    c.elapsed = 0;
    c.bumps = 0;
    this.commit();
    this.cb.sound('click');
    this.cb.toast('Załadowano · czas płynie', run.cargo, `${run.dispatcherLine} Cel: ${run.toName}.`);
  }

  private finishRun(run: CapitalCargoRun): void {
    const c = this.state.cargo!;
    const repeat = this.state.cargoDone.includes(run.id);
    const pay = cargoPayout(run, c.elapsed, c.bumps, repeat);
    this.state.cargo = null;
    if (!repeat) this.state.cargoDone.push(run.id);
    this.state.saltEarned += pay.salt;
    this.commit();
    this.cb.addCash(pay.zloty);
    this.cb.sound('cash');
    this.cb.toast(
      `Dostarczono · +${formatZloty(pay.zloty)}${pay.salt ? ` · +${crystals(pay.salt)}` : ''}`,
      run.title,
      `${pay.note}. ${run.completionLine}`,
    );
  }

  private checkShow(x: number, z: number, vehicle: VehicleId): void {
    const car = this.state.cars[vehicle as BarnFindCarId];
    if (!car || car.status !== 'kept' || car.premium) return;
    if (Math.abs(x - SHOW_SPOT.x) > SHOW_SPOT.radius || Math.abs(z - SHOW_SPOT.z) > SHOW_SPOT.radius) return;
    const def = BARN_FIND_CARS.find((c) => c.id === vehicle)!;
    car.premium = true;
    this.commit();
    this.cb.addCash(def.showPremiumZloty);
    this.cb.sound('cash');
    this.cb.toast(`Pokaz na Placu Wyborczym · +${formatZloty(def.showPremiumZloty)}`, def.name, 'Ludzie przystają, ktoś zdejmuje czapkę. Komitet wypłaca nagrodę i pyta, skąd pan to ma.');
  }

  private renderTrack(d: { x: number; z: number; boarded: boolean }): void {
    const s = this.state;
    const lines: string[] = [];
    const aim = this.cb.cameraAim();
    if (aim.interior !== null) {
      this.track.hidden = true;
      return;
    }
    const px = d.boarded ? d.x : aim.x;
    const pz = d.boarded ? d.z : aim.z;
    const run = s.cargo ? CAPITAL_CARGO_RUNS.find((r) => r.id === s.cargo!.id) : undefined;
    if (run && s.cargo) {
      if (s.cargo.phase === 'pickup') {
        lines.push(`PRZEWÓZ · ${run.title}`, `Załadunek: ${run.fromName}`, `${distText(Math.hypot(run.fromX - px, run.fromZ - pz))}${d.boarded ? ' · zatrzymaj się na miejscu' : ' · potrzebne auto'}`);
      } else {
        const left = run.timeLimitSec - s.cargo.elapsed;
        lines.push(
          `PRZEWÓZ · ${run.title}`,
          `Cel: ${run.toName}`,
          `${distText(Math.hypot(run.toX - px, run.toZ - pz))} · ${left >= 0 ? `zostało ${clock(left)}` : `po czasie ${clock(-left)}`} · stłuczki ${s.cargo.bumps}/${run.maxBumps}`,
        );
      }
    }
    for (const c of CAPITAL_PHOTO_CONTRACTS) {
      if (s.photos[c.id]?.state !== 'active') continue;
      const dist = Math.hypot(c.x - px, c.z - pz);
      if (dist < 250) lines.push(`ZDJĘCIE · ${c.title}`, dist <= c.radius ? `W zasięgu — [X] Zenit, w kadrze: ${PHOTO_SUBJECTS[c.id].where}` : `${distText(dist)} do miejsca`);
    }
    const text = lines.join('\n');
    this.track.hidden = !text;
    if (this.track.textContent !== text) this.track.textContent = text;
  }

  /* -------------------------------------------------------------- panel */

  private open(view: View): void {
    const was = this.view;
    this.state = this.cb.getJobs();
    this.view = view;
    this.message = '';
    this.root.classList.toggle('is-paper', view === 'paper');
    this.overlay.hidden = false;
    this.track.hidden = true;
    this.refresh();
    this.overlay.querySelector('.szx-sheet')?.scrollTo(0, 0);
    if (was === null) this.cb.onOpen();
    this.overlay.querySelector<HTMLElement>('[data-job="close"]')?.focus();
  }

  close(): void {
    if (this.view === null) return;
    this.view = null;
    this.overlay.hidden = true;
    this.overlay.replaceChildren();
    this.cb.onClose();
  }

  private refresh(): void {
    if (this.view === null) return;
    const scroll = this.overlay.querySelector('.szx-sheet')?.scrollTop ?? 0;
    const [title, sub, body] =
      this.view === 'workshop' ? this.viewWorkshop() : this.view === 'press' ? this.viewPress() : this.view === 'cargo' ? this.viewCargo() : this.viewPaper();
    this.overlay.setAttribute('aria-label', title);
    this.overlay.innerHTML = `<div class="szx-sheet">
      <header class="szx-head">
        <div><h2>${esc(title)}</h2><p>${esc(sub)}</p></div>
        <div><b>W portfelu: ${esc(formatZloty(this.cb.getCash()))}</b><button type="button" data-job="close">Zamknij [Esc]</button></div>
      </header>
      ${body}
      <p class="szx-msg" role="status">${esc(this.message)}</p>
    </div>`;
    const sheet = this.overlay.querySelector('.szx-sheet');
    if (sheet) sheet.scrollTop = scroll;
  }

  private btn(action: string, val: string, label: string, enabled = true): string {
    return `<button type="button" data-job="${action}" data-val="${esc(val)}"${enabled ? '' : ' disabled'}>${esc(label)}</button>`;
  }

  private carCard(car: BarnFindCar): string {
    const st = this.state.cars[car.id];
    const head = `<h4><span><i class="sz-jobs-swatch" style="background:${esc(car.colorHex)}"></i>${esc(car.name)}</span><span>${car.year}</span></h4>`;
    if (!st) {
      return `<article class="sz-agri-card">${head}
        <span class="sz-jobs-stamp">NIE ODNALEZIONE</span>
        <p>${esc(car.garageLabel)}.</p>
        <p>U kolekcjonera po renowacji: ${esc(formatZloty(car.collectorOfferZloty))}.</p>
        <div class="sz-jobs-actions">${this.btn('gps', car.id, 'Zaznacz na drodze')}</div>
      </article>`;
    }
    if (st.status === 'sold') {
      return `<article class="sz-agri-card">${head}<span class="sz-jobs-stamp">SPRZEDANE</span><p>Pojechało do kolekcjonera za ${esc(formatZloty(car.collectorOfferZloty))}.</p></article>`;
    }
    if (st.status === 'kept') {
      return `<article class="sz-agri-card is-owned">${head}
        <span class="sz-jobs-stamp">W TWOIM GARAŻU</span>
        <p>${esc(car.storyNote)}</p>
        <p class="sz-agri-gain">${st.premium ? 'Pokaz na Placu Wyborczym: nagroda odebrana.' : `Zajedź nim na Plac Wyborczy przed Ratusz — pokaz wart ${esc(formatZloty(car.showPremiumZloty))}.`}</p>
        <div class="sz-jobs-actions">${this.btn('drive', car.id, 'Wyprowadź przed warsztat')}</div>
      </article>`;
    }
    if (st.status === 'ready') {
      return `<article class="sz-agri-card is-owned">${head}
        <span class="sz-jobs-stamp">GOTOWE</span>
        <p>${esc(car.bogdanLine)}</p>
        <p class="sz-agri-gain">Zatrzymane: auto do jazdy i ${esc(formatZloty(car.showPremiumZloty))} za pokaz na placu. Sprzedane: ${esc(formatZloty(car.collectorOfferZloty))} od ręki, auto przepada.</p>
        <div class="sz-jobs-actions">
          ${this.btn('keep', car.id, 'Zatrzymaj i jedź')}
          ${this.btn('sell', car.id, `Sprzedaj · ${formatZloty(car.collectorOfferZloty)}`)}
        </div>
      </article>`;
    }
    const cash = this.cb.getCash();
    const salt = this.cb.getSalt();
    const all = st.parts.length === car.parts.length;
    const parts = car.parts
      .map((p, i) =>
        st.parts.includes(i)
          ? `<li class="is-done"><span>✓ ${esc(p.name)}</span><span>zamontowane</span></li>`
          : `<li><span>${esc(p.name)}</span>${this.btn('part', `${car.id}/${i}`, formatZloty(p.costZloty), cash >= p.costZloty)}</li>`,
      )
      .join('');
    return `<article class="sz-agri-card">${head}
      <p>${esc(car.bogdanLine)}</p>
      <ul class="sz-jobs-parts">${parts}</ul>
      <p class="sz-agri-salt">Części ${st.parts.length}/${car.parts.length} · na koniec ${crystals(car.restoreCostSalt)} białej soli (masz ${salt}).</p>
      <div class="sz-jobs-actions">${this.btn('assemble', car.id, 'Złóż i obudź silnik', all && salt >= car.restoreCostSalt)}</div>
    </article>`;
  }

  private viewWorkshop(): [string, string, string] {
    return [
      'Warsztat „Mistrz Bogdan”',
      `Renowacja klasyków · biała sól w słoiku: ${this.cb.getSalt()}`,
      `<section class="szx-group"><div class="sz-agri-grid">${BARN_FIND_CARS.map((c) => this.carCard(c)).join('')}</div>
      <p class="sz-agri-note">Części kupuje się przez znajomości Bogdana. Białą sól przynosisz sam: z leśnych chatek, kursów dla Terminalu i dobrych zdjęć.</p></section>`,
    ];
  }

  private photoCard(c: CapitalPhotoContract): string {
    const st = this.state.photos[c.id];
    const hours = c.bestHours ? `Najlepsze światło ${c.bestHours[0]}:00–${c.bestHours[1]}:00 (+25% i sól).` : '';
    let foot = '';
    if (!st) foot = this.btn('accept', c.id, 'Przyjmij zlecenie');
    else if (st.state === 'active') foot = this.btn('photoGps', c.id, 'Zaznacz na drodze');
    else if (st.state === 'shot') foot = this.btn('deliver', c.id, `Oddaj odbitkę · ${formatZloty(c.rewardZloty * (st.bonus ? PHOTO_BONUS : 1))}`);
    const stamp = st ? (st.state === 'active' ? 'W REALIZACJI' : st.state === 'shot' ? 'ODBITKA GOTOWA' : 'WYDRUKOWANE') : '';
    return `<article class="sz-agri-card${st?.state === 'shot' ? ' is-owned' : ''}">
      <h4><span>${esc(c.title)}</span><span>${esc(formatZloty(c.rewardZloty))}</span></h4>
      ${stamp ? `<span class="sz-jobs-stamp">${stamp}</span>` : ''}
      ${
        st?.state === 'done'
          ? `<p>${esc(c.publishedCaption)}</p>`
          : `<p>${esc(c.clientLine)}</p><p>${esc(c.brief)}</p><p class="sz-agri-salt">Gdzie: ${esc(PHOTO_SUBJECTS[c.id].where)}. ${esc(hours)} ${esc(c.saltBonusHint)}</p>`
      }
      <div class="sz-jobs-actions">${foot}</div>
    </article>`;
  }

  private viewPress(): [string, string, string] {
    return [
      'Redakcja „Kuriera Solnogrodzkiego”',
      'Zlecenia fotograficzne · aparat Zenit pod klawiszem [X]',
      `<section class="szx-group"><div class="sz-agri-grid">${CAPITAL_PHOTO_CONTRACTS.map((c) => this.photoCard(c)).join('')}</div>
      <p class="sz-agri-note">Stań we wskazanym miejscu, skieruj aparat na motyw i naciśnij migawkę. Potem wróć z odbitką do biurka.</p></section>`,
    ];
  }

  private viewCargo(): [string, string, string] {
    const active = this.state.cargo;
    const cards = CAPITAL_CARGO_RUNS.map((r) => {
      const done = this.state.cargoDone.includes(r.id);
      const mine = active?.id === r.id;
      const mult = done ? REPEAT_MULT : 1;
      return `<article class="sz-agri-card${mine ? ' is-owned' : ''}">
        <h4><span>${esc(r.title)}</span><span>${esc(formatZloty(r.rewardZloty * mult))}</span></h4>
        ${done ? '<span class="sz-jobs-stamp">KURS POWTÓRNY · PÓŁ STAWKI</span>' : ''}
        <p><b>${esc(r.cargo)}</b></p>
        <p>${esc(r.fromName)} → ${esc(r.toName)}</p>
        <p>${esc(r.dispatcherLine)}</p>
        <p class="sz-agri-salt">Czas ${clock(r.timeLimitSec)} · najwyżej stłuczek: ${r.maxBumps}${r.saltBonus ? ` · sól ${Math.round(r.saltBonus * mult)}` : ''}</p>
        <div class="sz-jobs-actions">${mine ? this.btn('abandon', r.id, 'Zrezygnuj z kursu') : this.btn('run', r.id, 'Biorę kurs', !active)}</div>
      </article>`;
    }).join('');
    return [
      'Zlecenia przewozowe',
      'Kurs autem na czas · strzałki na drodze poprowadzą',
      `<section class="szx-group"><div class="sz-agri-grid">${cards}</div>
      <p class="sz-agri-note">Podjedź na załadunek i zatrzymaj się — wtedy rusza zegar. Szybciej znaczy drożej, każda stłuczka kosztuje.</p></section>`,
    ];
  }

  private viewPaper(): [string, string, string] {
    const c = this.paper!;
    const sold = this.state.soldAntiques.includes(c.id);
    return [
      c.secretTitle,
      c.name,
      `<section class="szx-group">
        <p class="sz-agri-note">${esc(c.description)}</p>
        <p class="sz-jobs-letter">${esc(c.secretText)}</p>
        <p class="sz-agri-gain">${esc(c.find.name)} — ${sold ? 'sprzedane w Kantorze.' : `w Kantorze „Salina” dadzą ${esc(formatZloty(getAntiqueBuybackZloty(c.find)))}.`}</p>
        <p class="sz-agri-note">Znaleziska z chatek: ${this.state.cabins.length}/${FOREST_CABINS.length} · niesprzedane antyki: ${ownedAntiques(this.state).length}.</p>
      </section>`,
    ];
  }

  private readonly onClick = (ev: Event): void => {
    const target = ev.target as HTMLElement | null;
    if (!target) return;
    if (target === this.overlay) {
      this.close();
      return;
    }
    const btn = target.closest<HTMLElement>('[data-job]');
    if (!btn) return;
    const val = btn.dataset.val ?? '';
    this.message = '';
    this.state = this.cb.getJobs();
    switch (btn.dataset.job) {
      case 'close':
        this.close();
        return;
      case 'part': {
        const [id, index] = val.split('/');
        const car = BARN_FIND_CARS.find((c) => c.id === id);
        const st = car && this.state.cars[car.id];
        const i = Number(index);
        if (!car || st?.status !== 'restoring' || st.parts.includes(i) || !car.parts[i]) break;
        if (!this.cb.spendCash(car.parts[i].costZloty)) {
          this.message = 'Za mało gotówki.';
          break;
        }
        st.parts.push(i);
        this.commit();
        this.cb.sound('cash');
        this.message = `Zamontowano: ${car.parts[i].name}.`;
        break;
      }
      case 'assemble': {
        const car = BARN_FIND_CARS.find((c) => c.id === val);
        const st = car && this.state.cars[car.id];
        if (!car || st?.status !== 'restoring' || st.parts.length < car.parts.length || this.cb.getSalt() < car.restoreCostSalt) break;
        st.status = 'ready';
        this.state.saltSpent += car.restoreCostSalt;
        this.commit();
        this.cb.sound('cash');
        this.message = `${car.name}: silnik pamięta. Auto gotowe.`;
        break;
      }
      case 'keep':
      case 'sell': {
        const car = BARN_FIND_CARS.find((c) => c.id === val);
        const st = car && this.state.cars[car.id];
        if (!car || st?.status !== 'ready') break;
        const keep = btn.dataset.job === 'keep';
        st.status = keep ? 'kept' : 'sold';
        this.commit();
        if (keep) {
          this.cb.grantVehicle(car.id);
          this.message = `Kluczyki są Twoje. „Wyprowadź przed warsztat” i w drogę.`;
        } else {
          this.cb.addCash(car.collectorOfferZloty);
          this.message = `Sprzedane za ${formatZloty(car.collectorOfferZloty)}.`;
        }
        this.cb.sound('cash');
        break;
      }
      case 'drive': {
        if (this.state.cars[val as BarnFindCarId]?.status !== 'kept') break;
        this.close();
        this.cb.driveOut(val as VehicleId);
        return;
      }
      case 'gps': {
        const car = BARN_FIND_CARS.find((c) => c.id === val);
        const spot = car && carSpot(car.id);
        if (!car || !spot) break;
        this.cb.setGps(spot.x, spot.z, car.garageLabel);
        this.message = `Zaznaczono: ${car.garageLabel}.`;
        break;
      }
      case 'accept': {
        if (this.state.photos[val] || !PHOTO_SUBJECTS[val]) break;
        this.state.photos[val] = { state: 'active', bonus: false };
        this.commit();
        this.cb.sound('click');
        this.message = 'Zlecenie przyjęte. Zaznacz miejsce i jedź z Zenitem.';
        break;
      }
      case 'photoGps': {
        const c = CAPITAL_PHOTO_CONTRACTS.find((p) => p.id === val);
        if (!c) break;
        this.cb.setGps(c.x, c.z, c.title);
        this.message = `Zaznaczono miejsce zdjęcia: ${c.title}.`;
        break;
      }
      case 'deliver': {
        const c = CAPITAL_PHOTO_CONTRACTS.find((p) => p.id === val);
        const st = c && this.state.photos[c.id];
        if (!c || st?.state !== 'shot') break;
        const zloty = c.rewardZloty * (st.bonus ? PHOTO_BONUS : 1);
        st.state = 'done';
        if (st.bonus) this.state.saltEarned += c.saltBonus;
        this.commit();
        this.cb.addCash(zloty);
        this.cb.sound('cash');
        this.message = `Honorarium: ${formatZloty(zloty)}${st.bonus ? ` i ${crystals(c.saltBonus)} soli` : ''}.`;
        break;
      }
      case 'run': {
        if (this.state.cargo || !CAPITAL_CARGO_RUNS.some((r) => r.id === val)) break;
        this.state.cargo = { id: val, phase: 'pickup', elapsed: 0, bumps: 0 };
        this.lastBumps = this.cb.driving().bumps;
        this.commit();
        this.cb.sound('click');
        this.close();
        return;
      }
      case 'abandon': {
        if (this.state.cargo?.id !== val) break;
        this.state.cargo = null;
        this.commit();
        this.message = 'Kurs oddany innemu kierowcy.';
        break;
      }
    }
    this.refresh();
  };

  private readonly onKeyDown = (ev: KeyboardEvent): void => {
    if (this.view === null || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (ev.key === 'Escape') {
      ev.preventDefault();
      ev.stopImmediatePropagation();
      if (!ev.repeat) this.close();
      return;
    }
    // przy otwartym panelu klawisze gry nie przechodzą dalej (Tab, Enter i spacja dla fokusu)
    if (ev.key !== 'Tab' && ev.key !== 'Enter' && ev.code !== 'Space') ev.stopImmediatePropagation();
  };
}
