/**
 * AgriEstateController — firma rolnicza, nieruchomości i Kantor Soli „Salina” (1987).
 * Styl paneli .szx (bazę wstrzykuje ExtrasController; poniższy <style> uzupełnia ją
 * i zawiera minimum potrzebne do samodzielnego działania). Esc zamyka.
 *
 * Kontroler nie nalicza dochodu: co sekundę robi to gra przez `accrueAgriIncome`,
 * panel tylko odświeża widok, póki jest otwarty.
 */

import {
  AGRI_FIELD_HECTARES,
  AGRI_FOUND_COST,
  AGRI_MACHINES,
  AGRI_MANAGERS,
  AGRI_WORKERS,
  REAL_ESTATE_LIST,
  SALT_EXCHANGE_PRICE_BASE,
  SALT_PRICE_MAX,
  SALT_PRICE_MIN,
  computeAgriIncomePerMin,
  getAgriUnitCost,
  getSaltMarketPrice,
  type AgriState,
  type RealEstateDef,
} from '../data/agriBusiness';
import { formatZloty } from '../data/combat';
import type { DayPhase } from '../types/game';

export interface AgriEstateCallbacks {
  getState: () => AgriState;
  getMoney: () => number;
  getSaltCrystals: () => number;
  /** zwróć `false`, żeby odrzucić zakup */
  onSpendMoney: (amount: number) => boolean | void;
  onAddMoney: (amount: number) => void;
  /** zabiera `count` kryształów i dopisuje `totalZl`; `false` odrzuca transakcję */
  onSellSalt: (count: number, totalZl: number) => boolean | void;
  /** znaleziska z leśnych chatek czekające na sprzedaż */
  getAntiques?: () => ReadonlyArray<{ id: string; name: string; cabin: string; price: number }>;
  /** zwraca wypłaconą kwotę; 0 = nie ma czego sprzedać */
  onSellAntique?: (id: string) => number;
  onStateChange: (nextState: AgriState) => void;
  onFastTravelHome: (prop: RealEstateDef) => void;
  onOpen: () => void;
  onClose: () => void;
  /** godzina albo pora dnia dla kursu soli; bez tego kurs stoi na bazowym */
  getTimeOfDay?: () => DayPhase | number;
}

export type AgriEstateTab = 'firm' | 'estate' | 'salt';

type StaffKind = 'workers' | 'managers' | 'machines';

const STYLE_ID = 'sz-agri-styles';

const AGRI_STYLES = `
.sz-agri{--p:#e6dec8;--s:#2b2620;--a:#24354a;--m:#8f6f3e;--r:#9c4e2e;--mono:'IBM Plex Mono','Courier New',monospace;color:var(--s)}
.sz-agri .szx-overlay{position:fixed;inset:0;z-index:1100;display:flex;align-items:center;justify-content:center;pointer-events:auto;background:rgba(14,11,8,.74)}
.sz-agri [hidden]{display:none!important}
.sz-agri .szx-sheet{width:min(980px,95vw);max-height:92vh;overflow:auto;background-color:var(--p)}
.sz-agri-tabs{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px}
.sz-agri button.is-on{background:var(--a);border-color:var(--a);color:#f4eedd}
.sz-agri button.is-on:hover{background:#2d425c}
.sz-agri-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:8px;margin:8px 0}
.sz-agri-card{display:flex;flex-direction:column;gap:4px;padding:9px 11px;background:#f4eedd;border:1px solid var(--m)}
.sz-agri-card.is-owned{border-left:4px solid #6e8f63}
.sz-agri-card h4{margin:0;display:flex;justify-content:space-between;gap:8px;font:700 13px/1.3 var(--mono);color:var(--a)}
.sz-agri-card p{margin:0;font:12px/1.4 var(--mono)}
.sz-agri-card .sz-agri-gain{font-weight:700;color:#3f6236}
.sz-agri-card .sz-agri-salt{font-size:11px;color:var(--r)}
.sz-agri-card button{margin-top:auto}
.sz-agri-stats{display:flex;flex-wrap:wrap;gap:8px 18px;margin:0 0 6px;font:600 13px var(--mono)}
.sz-agri-stats b{color:var(--a)}
.sz-agri-note{margin:6px 0;font:12px/1.45 var(--mono)}
.sz-agri-rate{font:700 30px var(--mono);color:var(--a);margin:4px 0}
.sz-agri-pills{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0}
`;

const TABS: ReadonlyArray<{ id: AgriEstateTab; label: string }> = [
  { id: 'firm', label: 'Firma Rolnicza' },
  { id: 'estate', label: 'Nieruchomości' },
  { id: 'salt', label: 'Kantor Soli „Salina”' },
];

function esc(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Aktualizuje drzewo w miejscu. Panel odświeża się co sekundę, a podmiana
 * innerHTML gubiłaby fokus, przewinięcie i kliknięcia w trakcie wciśnięcia.
 */
function patchChildren(target: Node, source: Node): void {
  const next = Array.from(source.childNodes);
  next.forEach((node, i) => {
    const cur = target.childNodes[i];
    if (!cur) {
      target.appendChild(node);
      return;
    }
    if (cur.nodeName !== node.nodeName) {
      target.replaceChild(node, cur);
      return;
    }
    if (cur instanceof Element && node instanceof Element) {
      for (const attr of Array.from(cur.attributes)) {
        if (!node.hasAttribute(attr.name)) cur.removeAttribute(attr.name);
      }
      for (const attr of Array.from(node.attributes)) {
        if (cur.getAttribute(attr.name) !== attr.value) cur.setAttribute(attr.name, attr.value);
      }
      patchChildren(cur, node);
    } else if (cur.nodeValue !== node.nodeValue) {
      cur.nodeValue = node.nodeValue;
    }
  });
  while (target.childNodes.length > next.length) target.removeChild(target.lastChild!);
}

export class AgriEstateController {
  private readonly callbacks: AgriEstateCallbacks;
  private readonly root: HTMLDivElement;
  private readonly overlay: HTMLDivElement;
  private openState = false;
  private tab: AgriEstateTab = 'firm';
  private message = '';
  private timer: number | null = null;

  constructor(callbacks: AgriEstateCallbacks) {
    this.callbacks = callbacks;
    if (!document.getElementById(STYLE_ID)) {
      const style = document.createElement('style');
      style.id = STYLE_ID;
      style.textContent = AGRI_STYLES;
      document.head.appendChild(style);
    }
    this.root = document.createElement('div');
    this.root.className = 'szx sz-agri';
    this.overlay = document.createElement('div');
    this.overlay.className = 'szx-overlay';
    this.overlay.setAttribute('role', 'dialog');
    this.overlay.setAttribute('aria-modal', 'true');
    this.overlay.setAttribute('aria-label', 'Gospodarstwo, nieruchomości i kantor soli');
    this.overlay.hidden = true;
    this.root.appendChild(this.overlay);
    document.body.appendChild(this.root);

    this.overlay.addEventListener('click', this.onClick);
    window.addEventListener('keydown', this.onKeyDown, true);
  }

  isOpen(): boolean {
    return this.openState;
  }

  open(tab?: AgriEstateTab): void {
    if (tab) this.tab = tab;
    this.message = '';
    if (this.openState) {
      this.refresh();
      return;
    }
    this.openState = true;
    this.overlay.hidden = false;
    this.refresh();
    this.timer = window.setInterval(() => this.refresh(), 1000);
    this.callbacks.onOpen();
    this.overlay.querySelector<HTMLElement>('[data-ag="tab"].is-on')?.focus();
  }

  close(): void {
    if (!this.openState) return;
    this.openState = false;
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
    this.overlay.hidden = true;
    this.overlay.replaceChildren();
    this.callbacks.onClose();
  }

  toggle(): void {
    if (this.openState) this.close();
    else this.open();
  }

  dispose(): void {
    this.close();
    window.removeEventListener('keydown', this.onKeyDown, true);
    this.overlay.removeEventListener('click', this.onClick);
    this.root.remove();
  }

  refresh(): void {
    if (!this.openState) return;
    const tpl = document.createElement('template');
    tpl.innerHTML = this.buildSheet().trim();
    patchChildren(this.overlay, tpl.content);
  }

  /* -------------------------------------------------------------- widok */

  private buildSheet(): string {
    const state = this.callbacks.getState();
    const tabs = TABS.map((t) => {
      const on = this.tab === t.id;
      return `<button type="button" role="tab" class="${on ? 'is-on' : ''}" data-ag="tab" data-val="${t.id}" aria-selected="${on}">${esc(t.label)}</button>`;
    }).join('');
    const body =
      this.tab === 'firm' ? this.buildFirm(state) : this.tab === 'estate' ? this.buildEstate(state) : this.buildSalt(state);

    return `
      <div class="szx-sheet">
        <header class="szx-head">
          <div>
            <h2>Gospodarka Solnogrodu</h2>
            <p>Rok 1987 · pola, klucze do mieszkań i sól na wagę złota</p>
          </div>
          <div>
            <b>W portfelu: ${esc(formatZloty(this.callbacks.getMoney()))}</b>
            <button type="button" data-ag="close">Zamknij [Esc]</button>
          </div>
        </header>
        <nav class="sz-agri-tabs" role="tablist">${tabs}</nav>
        ${body}
        <p class="szx-msg" role="status">${esc(this.message)}</p>
      </div>
    `;
  }

  private buildPayout(state: AgriState): string {
    const amount = Math.floor(state.pendingPayout);
    if (amount < 1) return '';
    return `<div class="sz-agri-pills">
      <button type="button" data-ag="payout">Wypłać zysk z kasy · ${esc(formatZloty(amount))}</button>
    </div>`;
  }

  private buildBuyButton(action: string, id: string, label: string, cost: number): string {
    const short = this.callbacks.getMoney() < cost;
    return `<button type="button" data-ag="${action}" data-val="${esc(id)}"${short ? ' disabled' : ''}>${esc(label)} · ${esc(formatZloty(cost))}</button>`;
  }

  private buildFirm(state: AgriState): string {
    if (!state.founded) {
      return `<section class="szx-group">
        <h3>Załóż firmę rolniczą</h3>
        <p class="sz-agri-note">Naczelnik gminy odda w dzierżawę ${AGRI_FIELD_HECTARES} ha żyznych solnych mad pod Solnogrodem, razem z magazynem na sól paszową i kryształy. Potrzebne są: pieczątka, podanie w trzech egzemplarzach i gotówka.</p>
        <div class="sz-agri-pills">${this.buildBuyButton('found', 'firm', 'Załóż firmę', AGRI_FOUND_COST)}</div>
        ${this.buildPayout(state)}
      </section>`;
    }

    const income = computeAgriIncomePerMin(state);
    const card = (
      kind: StaffKind,
      def: { id: string; name: string; description: string; baseCost: number; costGrowth: number },
      gain: string,
      verb: string,
      extra = '',
    ): string => {
      const owned = state[kind][def.id] ?? 0;
      const cost = getAgriUnitCost(def.baseCost, def.costGrowth, owned);
      return `<article class="sz-agri-card${owned ? ' is-owned' : ''}">
        <h4><span>${esc(def.name)}</span><span>×${owned}</span></h4>
        <p>${esc(def.description)}</p>
        <p class="sz-agri-gain">${esc(gain)}</p>
        ${extra}
        ${this.buildBuyButton(kind, def.id, verb, cost)}
      </article>`;
    };

    const workers = AGRI_WORKERS.map((w) =>
      card('workers', w, `+${formatZloty(w.incomePerMin)}/min`, 'Zatrudnij'),
    ).join('');
    const managers = AGRI_MANAGERS.map((m) =>
      card('managers', m, `+${Math.round(m.multiplierBonus * 100)}% przychodu firmy`, 'Zatrudnij'),
    ).join('');
    const machines = AGRI_MACHINES.map((m) =>
      card('machines', m, `+${formatZloty(m.incomePerMin)}/min`, 'Kup', `<p class="sz-agri-salt">${esc(m.saltBonusText)}</p>`),
    ).join('');

    return `
      <section class="szx-group">
        <h3>${esc(state.companyName)}</h3>
        <p class="sz-agri-stats">
          <span>Przychód: <b>${esc(formatZloty(income.totalPerMin))}/min</b></span>
          <span>Mnożnik kadry: <b>×${income.managerMult.toFixed(2)}</b></span>
          <span>W tym czynsze: <b>${esc(formatZloty(income.rentPerMin))}/min</b></span>
          <span>W kasie: <b>${esc(formatZloty(state.pendingPayout))}</b></span>
          <span>Zarobiono łącznie: <b>${esc(formatZloty(state.totalEarned))}</b></span>
        </p>
        ${this.buildPayout(state)}
        <p class="sz-agri-note">Dochód nalicza się sam, co sekundę gry, i czeka w kasie firmy na wypłatę.</p>
      </section>
      <section class="szx-group"><h3>Pracownicy</h3><div class="sz-agri-grid">${workers}</div></section>
      <section class="szx-group"><h3>Menedżerowie</h3><div class="sz-agri-grid">${managers}</div></section>
      <section class="szx-group"><h3>Maszyny rolnicze PRL</h3><div class="sz-agri-grid">${machines}</div></section>
    `;
  }

  private buildEstate(state: AgriState): string {
    const cards = REAL_ESTATE_LIST.map((p) => {
      const owned = state.ownedProperties.includes(p.id);
      return `<article class="sz-agri-card${owned ? ' is-owned' : ''}">
        <h4><span>${esc(p.name)}</span></h4>
        <p><b>${esc(p.district)}</b> · ${esc(formatZloty(p.price))}${owned ? ' · TWOJE' : ''}</p>
        <p>${esc(p.description)}</p>
        <p class="sz-agri-gain">Czynsz i prestiż: +${esc(formatZloty(p.passiveIncomePerMin))}/min</p>
        ${
          owned
            ? `<button type="button" data-ag="travel" data-val="${esc(p.id)}">Jedź do domu</button>`
            : this.buildBuyButton('property', p.id, 'Kup na własność', p.price)
        }
      </article>`;
    }).join('');

    return `<section class="szx-group">
      <h3>Mieszkania i domy (${state.ownedProperties.length}/${REAL_ESTATE_LIST.length})</h3>
      ${this.buildPayout(state)}
      <div class="sz-agri-grid">${cards}</div>
      <p class="sz-agri-note">Na własność, bez przydziału ze spółdzielni. Czynsze wpadają do tej samej kasy co zysk z pól.</p>
    </section>`;
  }

  private saltPrice(): number {
    const time = this.callbacks.getTimeOfDay?.();
    return time === undefined ? SALT_EXCHANGE_PRICE_BASE : getSaltMarketPrice(time);
  }

  private buildSalt(state: AgriState): string {
    const price = this.saltPrice();
    const have = Math.max(0, Math.floor(this.callbacks.getSaltCrystals()));
    const delta = Math.round((price / SALT_EXCHANGE_PRICE_BASE - 1) * 100);
    const sell = (count: number, label: string, enabled: boolean): string =>
      `<button type="button" data-ag="sell" data-val="${label}"${enabled ? '' : ' disabled'}>Sprzedaj ${label} · ${esc(formatZloty(count * price))}</button>`;

    return `<section class="szx-group">
      <h3>Kantor Soli „Salina” · Solnogród</h3>
      <p class="sz-agri-note">Kurs kryształu soli w tej chwili:</p>
      <p class="sz-agri-rate">${esc(formatZloty(price))}</p>
      <p class="sz-agri-note">${delta >= 0 ? '+' : ''}${delta}% względem kursu bazowego (${esc(formatZloty(SALT_EXCHANGE_PRICE_BASE))}). Waha się w ciągu doby od ${esc(formatZloty(SALT_PRICE_MIN))} do ${esc(formatZloty(SALT_PRICE_MAX))}; nocą płacą najlepiej.</p>
      <p class="sz-agri-stats">
        <span>Masz kryształów: <b>${have}</b></span>
        <span>Sprzedano dotąd: <b>${state.saltSold}</b></span>
      </p>
      <div class="sz-agri-pills">
        ${sell(1, '1', have >= 1)}
        ${sell(5, '5', have >= 5)}
        ${sell(have, 'wszystkie', have >= 1)}
      </div>
    </section>${this.buildAntiques()}`;
  }

  private buildAntiques(): string {
    const items = this.callbacks.getAntiques?.() ?? [];
    const cards = items
      .map(
        (a) => `<article class="sz-agri-card">
        <h4><span>${esc(a.name)}</span></h4>
        <p>${esc(a.cabin)}</p>
        <button type="button" data-ag="antique" data-val="${esc(a.id)}">Sprzedaj · ${esc(formatZloty(a.price))}</button>
      </article>`,
      )
      .join('');
    return `<section class="szx-group">
      <h3>Skup antyków</h3>
      ${cards ? `<div class="sz-agri-grid">${cards}</div>` : '<p class="sz-agri-note">Pan Halicki rozkłada ręce: nie ma czego wyceniać. Proszę zajrzeć do chatek w lasach.</p>'}
    </section>`;
  }

  /* -------------------------------------------------------------- akcje */

  private spend(cost: number): boolean {
    if (this.callbacks.getMoney() < cost || this.callbacks.onSpendMoney(cost) === false) {
      this.message = 'Za mało gotówki.';
      return false;
    }
    return true;
  }

  private buyStaff(kind: StaffKind, id: string): void {
    const state = this.callbacks.getState();
    if (!state.founded) return;
    const list = kind === 'workers' ? AGRI_WORKERS : kind === 'managers' ? AGRI_MANAGERS : AGRI_MACHINES;
    const def = list.find((d) => d.id === id);
    if (!def) return;
    const owned = state[kind][id] ?? 0;
    if (!this.spend(getAgriUnitCost(def.baseCost, def.costGrowth, owned))) return;
    // stan czytany ponownie: callback zapłaty mógł go podmienić
    const now = this.callbacks.getState();
    this.callbacks.onStateChange({ ...now, [kind]: { ...now[kind], [id]: owned + 1 } });
    this.message = `${kind === 'machines' ? 'Kupiono' : 'Zatrudniono'}: ${def.name}.`;
  }

  private sellSalt(choice: string): void {
    const have = Math.max(0, Math.floor(this.callbacks.getSaltCrystals()));
    const count = choice === 'wszystkie' ? have : Number(choice);
    if (!Number.isInteger(count) || count < 1 || count > have) return;
    const total = count * this.saltPrice();
    if (this.callbacks.onSellSalt(count, total) === false) {
      this.message = 'Kantor odmówił transakcji.';
      return;
    }
    const state = this.callbacks.getState();
    this.callbacks.onStateChange({ ...state, saltSold: state.saltSold + count });
    this.message = `Sprzedano kryształy: ${count}, za ${formatZloty(total)}.`;
  }

  private readonly onClick = (ev: Event): void => {
    const target = ev.target as HTMLElement | null;
    if (!target) return;
    if (target === this.overlay) {
      this.close();
      return;
    }
    const btn = target.closest<HTMLElement>('[data-ag]');
    if (!btn) return;
    const act = btn.dataset.ag;
    const val = btn.dataset.val ?? '';
    this.message = '';

    switch (act) {
      case 'close':
        this.close();
        return;
      case 'tab':
        this.tab = val as AgriEstateTab;
        this.refresh();
        this.overlay.querySelector('.szx-sheet')?.scrollTo(0, 0);
        return;
      case 'found': {
        if (this.callbacks.getState().founded || !this.spend(AGRI_FOUND_COST)) break;
        this.callbacks.onStateChange({ ...this.callbacks.getState(), founded: true });
        this.message = 'Firma zarejestrowana. Pola czekają na ludzi i maszyny.';
        break;
      }
      case 'workers':
      case 'managers':
      case 'machines':
        this.buyStaff(act, val);
        break;
      case 'payout': {
        const state = this.callbacks.getState();
        const amount = Math.floor(state.pendingPayout);
        if (amount < 1) break;
        this.callbacks.onStateChange({ ...state, pendingPayout: state.pendingPayout - amount });
        this.callbacks.onAddMoney(amount);
        this.message = `Wypłacono z kasy ${formatZloty(amount)}.`;
        break;
      }
      case 'property': {
        const prop = REAL_ESTATE_LIST.find((p) => p.id === val);
        if (!prop || this.callbacks.getState().ownedProperties.includes(val) || !this.spend(prop.price)) break;
        const state = this.callbacks.getState();
        this.callbacks.onStateChange({ ...state, ownedProperties: [...state.ownedProperties, val] });
        this.message = `Klucze są Twoje: ${prop.name}.`;
        break;
      }
      case 'travel': {
        const prop = REAL_ESTATE_LIST.find((p) => p.id === val);
        if (!prop || !this.callbacks.getState().ownedProperties.includes(val)) break;
        this.close();
        this.callbacks.onFastTravelHome(prop);
        return;
      }
      case 'sell':
        this.sellSalt(val);
        break;
      case 'antique': {
        const paid = this.callbacks.onSellAntique?.(val) ?? 0;
        if (paid > 0) this.message = `Pan Halicki odlicza ${formatZloty(paid)}.`;
        break;
      }
    }
    this.refresh();
  };

  private readonly onKeyDown = (ev: KeyboardEvent): void => {
    if (!this.openState || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (ev.key === 'Escape') {
      ev.preventDefault();
      ev.stopImmediatePropagation();
      if (!ev.repeat) this.close();
      return;
    }
    // przy otwartym panelu klawisze gry nie przechodzą dalej (Tab, Enter i spacja dla fokusu)
    if (ev.key !== 'Tab' && ev.key !== 'Enter' && ev.code !== 'Space') {
      ev.stopImmediatePropagation();
    }
  };
}
