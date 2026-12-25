/**
 * Aktualizacje na ekranie tytułowym. Samo szukanie, pobieranie i podmianę robi powłoka
 * (`desktop/updater.cjs`, `Updater.java`), a stan przysyła przez `window.solUpdate`.
 * W przeglądarce mostu nie ma, więc nic się nie pokazuje.
 */
import { IS_MOBILE } from '../mobile/device';

interface UpdateBridge {
  version(): string;
  check(): void;
  download(): void;
  install(): void;
}

export interface UpdateState {
  phase: 'idle' | 'checking' | 'current' | 'available' | 'downloading' | 'ready' | 'manual' | 'error';
  version?: string;
  size?: number;
  percent?: number;
  notes?: string;
  page?: string;
  step?: 'check' | 'download';
}

const AUTO_KEY = 'sol_aktualizacje';

/** Najważniejsze punkty opisu wydania; GitHub dokleja do nich listę zmian z odnośnikami, której nie chcemy. */
export function releaseNotes(body: string): string[] {
  return body
    .split(/\r?\n/)
    .filter((line) => /^[-*] /.test(line) && !line.includes('http'))
    .map((line) => line.slice(2).replace(/[*_`]/g, '').trim())
    .slice(0, 8);
}

export class UpdateController {
  private readonly bridge = (window as unknown as { SolUpdate?: UpdateBridge }).SolUpdate;
  private readonly version = this.bridge?.version() ?? '';
  private state: UpdateState = { phase: 'idle' };
  /** Gracz sam kliknął: dopiero wtedy mówimy o braku sieci albo o braku nowości. */
  private asked = false;
  private notesOpen = false;
  private slot: HTMLElement | null = null;

  constructor() {
    if (!this.bridge) return;
    (window as unknown as { solUpdate: (s: UpdateState) => void }).solUpdate = (s) => this.receive(s);
    this.bridge.check();
  }

  /** Ekran tytułowy rysuje się od nowa przez innerHTML, więc miejsce trzeba podać za każdym razem. */
  mount(slot: HTMLElement | null): void {
    this.slot = slot;
    if (!slot || !this.bridge) return;
    slot.addEventListener('click', (e) => this.click(e));
    slot.addEventListener('change', (e) => this.toggleAuto((e.target as HTMLInputElement).checked));
    slot.addEventListener('toggle', (e) => (this.notesOpen = (e.target as HTMLDetailsElement).open), true);
    this.render();
  }

  private get auto(): boolean {
    try {
      return localStorage.getItem(AUTO_KEY) !== 'reczne';
    } catch {
      return true;
    }
  }

  private toggleAuto(on: boolean): void {
    try {
      localStorage.setItem(AUTO_KEY, on ? 'auto' : 'reczne');
    } catch {
      /* bez pamięci wybór działa do zamknięcia */
    }
    if (on && this.state.phase === 'available') this.bridge?.download();
  }

  private receive(state: UpdateState): void {
    this.state = state;
    if (state.phase === 'available' && this.auto) this.bridge?.download();
    this.render();
  }

  private click(e: Event): void {
    const act = (e.target as HTMLElement).closest<HTMLElement>('[data-upd]')?.dataset.upd;
    if (act === 'check') {
      this.asked = true;
      this.bridge?.check();
    } else if (act === 'download') this.bridge?.download();
    else if (act === 'install') this.bridge?.install();
  }

  private render(): void {
    if (!this.slot || !this.bridge) return;
    const s = this.state;
    const mb = Math.max(1, Math.round((s.size ?? 0) / 1e6));
    const news = `Nowa wersja ${s.version}`;
    let text = `Wersja ${this.version}`;
    let button = ['check', 'Sprawdź aktualizacje'];
    switch (s.phase) {
      case 'checking':
        text = `Wersja ${this.version}, szukam nowszej…`;
        button = [];
        break;
      case 'current':
        if (this.asked) text = `Wersja ${this.version} jest najnowsza`;
        break;
      case 'available':
        text = news;
        button = ['download', `Pobierz (${mb} MB)`];
        break;
      case 'downloading':
        text = `${news}: pobieram, ${s.percent ?? 0}%`;
        button = [];
        break;
      case 'ready':
        text = IS_MOBILE ? `${news} jest pobrana` : `${news} włączy się przy następnym uruchomieniu`;
        button = ['install', IS_MOBILE ? 'Zainstaluj' : 'Uruchom ponownie teraz'];
        break;
      case 'manual':
        text = `${news}. Pobierz ją ze strony, bo gra nie może podmienić swojego pliku`;
        button = [];
        break;
      case 'error':
        if (s.step === 'download') {
          text = `${news}: pobieranie się nie udało`;
          button = ['download', 'Spróbuj ponownie'];
        } else if (this.asked) {
          text = `Wersja ${this.version}. Nie udało się sprawdzić aktualizacji. Zobacz, czy jest internet, albo spróbuj później`;
          button = ['check', 'Spróbuj ponownie'];
        }
        break;
    }

    // sam postęp: bez przebudowy, żeby nie zwijać listy zmian pod palcem
    const fresh = s.version !== undefined;
    const line = this.slot.querySelector<HTMLElement>('.upd__text');
    if (s.phase === 'downloading' && line && this.slot.dataset.phase === 'downloading') {
      line.textContent = text;
      this.slot.style.setProperty('--upd', `${s.percent ?? 0}%`);
      return;
    }

    const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, label = ''): HTMLElementTagNameMap[K] => {
      const node = document.createElement(tag);
      if (cls) node.className = cls;
      node.textContent = label;
      return node;
    };
    const row = el('div', 'upd__row');
    row.append(el('span', 'upd__text', text));
    if (button.length) {
      const b = el('button', 'upd__btn', button[1]);
      b.type = 'button';
      b.dataset.upd = button[0];
      row.append(b);
    }
    if (s.phase === 'manual') {
      const a = el('a', 'upd__btn', 'Otwórz stronę');
      a.href = s.page ?? '';
      a.target = '_blank';
      a.rel = 'noopener';
      row.append(a);
    }
    const parts: HTMLElement[] = [row];
    const notes = fresh ? releaseNotes(s.notes ?? '') : [];
    if (notes.length) {
      const more = el('details', 'upd__notes');
      more.open = this.notesOpen;
      const list = el('ul', '');
      for (const n of notes) list.append(el('li', '', n));
      more.append(el('summary', '', 'Co nowego'), list);
      parts.push(more);
    }
    if (fresh && s.phase !== 'manual') {
      const label = el('label', 'upd__auto');
      const box = el('input', '');
      box.type = 'checkbox';
      box.checked = this.auto;
      label.append(box, ' Pobieraj automatycznie');
      parts.push(label);
    }
    this.slot.dataset.phase = s.phase;
    this.slot.classList.toggle('upd--fresh', fresh);
    this.slot.style.setProperty('--upd', `${s.percent ?? 0}%`);
    this.slot.replaceChildren(...parts);
    this.slot.hidden = false;
  }
}
