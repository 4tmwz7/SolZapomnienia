/**
 * HelpCard — karta pomocy [F1]: o co chodzi w grze i ściąga klawiszy.
 * Klawisze odpowiadają obsłudze w Engine, HudController, ExtrasController i main.
 */

import { IS_MOBILE } from '../mobile/device';

type Row = readonly [readonly string[], string];

const TOUCH_BASICS: readonly string[] = [
  'Zbieraj tropy: przedmioty i echa. Echa odsłania Latarnia, także wewnątrz budynków i w tunelach.',
  'W Kodeksie, w zakładce „Zeznania”, połącz dwa pasujące tropy w zeznanie. W zakładce „Kronika” przypniesz dowolne zadanie poboczne.',
  'Zeznania otwierają śluzy (po 5, 10 i 15). Każda śluza odsłania nowy akt historii, kolejne lokacje i podziemne labirynty.',
  'Przy punktach zadumy zatrzymaj się i posłuchaj przemyśleń bohatera. Po 18 zeznaniach idź do Monolitu Paktu.',
];

const TOUCH_GROUPS: ReadonlyArray<{ title: string; rows: readonly Row[] }> = [
  {
    title: 'Pieszo',
    rows: [
      [['Lewy kciuk'], 'ruch; do oporu bieg'],
      [['Prawy kciuk'], 'przeciągnij, żeby się rozejrzeć'],
      [['Dwa palce'], 'przybliżenie'],
      [['Latarnia'], 'odsłania echa; pierścień pokazuje, jak blisko'],
      [['Atak', 'Unik'], 'walka, celowanie pomaga samo'],
      [['Broń'], 'dotknij, żeby zmienić na następną'],
      [['Minimapa'], 'otwiera mapę i szybką podróż'],
      [['Menu'], 'kodeks, postać, handel, radio, opcje'],
    ],
  },
  {
    title: 'Pojazdy',
    rows: [
      [['Gałka'], 'w aucie skręt, w łodzi i drezynie także gaz'],
      [['Gaz', 'Hamulec'], 'hamulec po zatrzymaniu to wsteczny'],
      [['Ręczny'], 'poślizg w zakręcie'],
      [['Taxi', 'Kurier'], 'zarabianie za kierownicą'],
      [['Samolot'], 'suwak gazu do góry, przy 100 km/h gałka do siebie'],
      [['Wysiądź'], 'dopiero gdy zwolnisz'],
    ],
  },
];

const BASICS: readonly string[] = [
  'Zbieraj tropy: przedmioty i echa. Echa odsłania sonar [Spacja], także wewnątrz budynków i w tunelach.',
  'W Kodeksie [J], w zakładce „Zeznania”, połącz dwa pasujące tropy w zeznanie. W zakładce „Kronika” przypniesz dowolne zadanie poboczne.',
  'Zeznania otwierają śluzy (po 5, 10 i 15). Każda śluza odsłania nowy akt historii, kolejne lokacje i podziemne labirynty.',
  'Przy punktach zadumy wciśnij [E], by zatrzymać się i posłuchać przemyśleń bohatera. Po 18 zeznaniach idź do Monolitu Paktu.',
];

const GROUPS: ReadonlyArray<{ title: string; rows: readonly Row[] }> = [
  {
    title: 'Poruszanie i kamera',
    rows: [
      [['W', 'A', 'S', 'D'], 'ruch'],
      [['Shift'], 'bieg'],
      [['mysz + przycisk'], 'obrót kamery (też strzałki)'],
      [['kółko'], 'przybliżenie'],
      [['F2'], 'widok z 1. / 3. osoby w budynkach'],
      [['P'], 'ukryj interfejs (pocztówka)'],
    ],
  },
  {
    title: 'Badanie świata',
    rows: [
      [['E'], 'rozmowa, podniesienie, drzwi, wsiadanie, chwila zadumy'],
      [['Spacja', 'R'], 'sonar (puls latarni)'],
      [['J', 'Tab'], 'Kodeks (zakładki 1–5)'],
      [['M'], 'mapa, szybka podróż, znacznik trasy'],
      [['B'], 'tablica śledcza'],
      [['1–9'], 'odpowiedź w rozmowie'],
      [['Esc'], 'zamknij okno'],
    ],
  },
  {
    title: 'Walka',
    rows: [
      [['klik', 'G'], 'atak'],
      [['C'], 'unik'],
      [['H'], 'zioła (leczenie)'],
      [['1–4'], 'wybór broni'],
      [['K'], 'postać, umiejętności, warsztat'],
    ],
  },
  {
    title: 'Auto, łódź, drezyna, wagonik',
    rows: [
      [['W', 'S'], 'gaz, hamulec, a po zatrzymaniu wsteczny'],
      [['A', 'D'], 'skręt / zwrotnica w kopalni'],
      [['Spacja'], 'w aucie hamulec ręczny (poślizg), w wagoniku hamulec'],
      [['H'], 'klakson / dzwonek wagonika'],
      [['G', 'Y'], 'w aucie: kurs taxi, zlecenie kurierskie'],
      [['L'], 'długie światła / reflektor wagonika'],
      [['Shift'], 'w łodzi: szybszy silnik'],
      [['E'], 'wysiądź'],
    ],
  },
  {
    title: 'Reszta',
    rows: [
      [['F'], 'radio (strojenie [ ] )'],
      [['N'], 'Radmor: K4 podpowiada cel'],
      [['X'], 'aparat Zenit (Spacja: zdjęcie)'],
      [['U'], 'handel i garaż'],
      [['Z'], 'gazeta'],
      [['T', 'V'], 'pora dnia, pogoda'],
      [['O'], 'opcje'],
      [['F4'], 'Firma Rolnicza, Domy i Kantor Soli'],
      [['I'], 'Panel Eksploracji (w Trybie Eksploracji)'],
      [['F1'], 'ta karta'],
      [['F3'], 'licznik klatek'],
      [['F8'], 'oscyloskop i jego buczenie: włącz / wyłącz'],
    ],
  },
];

const PAD =
  'Pad: lewa gałka ruch · prawa kamera · LB bieg · A interakcja · Y sonar · X / RT atak · B unik · D-Pad ↑ zioła, ← Kodeks, ↓ radio, → tablica · Select mapa · Start opcje.';

export class HelpCard {
  private readonly el: HTMLDivElement;

  constructor(private readonly onToggle: () => void) {
    this.el = document.createElement('div');
    this.el.className = 'help-overlay';
    this.el.hidden = true;
    this.el.setAttribute('role', 'dialog');
    this.el.setAttribute('aria-modal', 'true');
    this.el.setAttribute('aria-label', 'Pomoc');
    const keys = (list: readonly string[]): string => list.map((k) => `<kbd>${k}</kbd>`).join('');
    this.el.innerHTML = `
      <div class="help-card">
        <header class="help-card__head">
          <h2>O co chodzi w grze</h2>
          <button type="button" class="help-card__close">Zamknij <kbd>Esc</kbd></button>
        </header>
        <ol class="help-card__basics">${(IS_MOBILE ? TOUCH_BASICS : BASICS).map((t) => `<li>${t}</li>`).join('')}</ol>
        <div class="help-card__groups">
          ${(IS_MOBILE ? TOUCH_GROUPS : GROUPS).map(
            (g) => `<section><h3>${g.title}</h3><dl>${g.rows
              .map(([k, label]) => `<div><dt>${keys(k)}</dt><dd>${label}</dd></div>`)
              .join('')}</dl></section>`,
          ).join('')}
        </div>
        ${IS_MOBILE ? '' : `<p class="help-card__pad">${PAD}</p>`}
      </div>`;
    document.body.appendChild(this.el);
    this.el.addEventListener('click', (ev) => {
      const t = ev.target as HTMLElement;
      if (t === this.el || t.closest('.help-card__close')) this.close();
    });
    // rejestrowane przed HUD-em, więc otwarta karta zatrzymuje skróty gry
    window.addEventListener('keydown', this.onKeyDown, true);
  }

  isOpen(): boolean {
    return !this.el.hidden;
  }

  open(): void {
    if (this.isOpen()) return;
    this.el.hidden = false;
    this.el.querySelector<HTMLButtonElement>('.help-card__close')?.focus();
    this.onToggle();
  }

  close(): void {
    if (!this.isOpen()) return;
    this.el.hidden = true;
    this.onToggle();
  }

  private readonly onKeyDown = (ev: KeyboardEvent): void => {
    if (ev.key === 'F1') {
      ev.preventDefault();
      ev.stopImmediatePropagation();
      if (ev.repeat || document.body.dataset.cutscene === '1') return;
      if (this.isOpen()) this.close();
      else this.open();
      return;
    }
    if (!this.isOpen()) return;
    ev.stopImmediatePropagation();
    if (ev.key === 'Escape') {
      ev.preventDefault();
      this.close();
    }
  };
}
