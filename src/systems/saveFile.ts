/**
 * Zapis postępu do pliku .json i wczytywanie go z powrotem.
 *
 * Plik zawiera cały `SaveData` oraz drobne postępy trzymane osobno (Radmor, rekord w „Wilku”, kupione gazety).
 * W przeglądarkach z File System Access (Chrome, Edge, Brave) można wskazać plik, do którego gra dopisuje się sama.
 */
import { STORY_TITLES } from '../data/storyEndings';
import { androidBridge } from '../mobile/device';
import type { SaveData } from '../types/game';

const FORMAT = 'sol-zapomnienia-zapis';
/** Klucze localStorage spoza `SaveData`, które też należą do postępu. */
const EXTRA_KEYS = ['sz_radmor_progress_v1', 'sz_wilk_highscore_v1', 'sz_glos_solnika_owned_v1'] as const;
/** Zapis waży kilkadziesiąt kB; większy plik na pewno nie jest nasz. */
const MAX_BYTES = 5_000_000;

interface SaveFile {
  format: typeof FORMAT;
  wersja: 1;
  zapisano: string;
  opis: { historia: string; czasGry: string; zeznania: number };
  zapis: unknown;
  dodatki: Record<string, string>;
}

export type ParsedSave = { ok: true; save: string; extras: Record<string, string>; label: string } | { ok: false; error: string };

const playTime = (sec: number): string => `${Math.floor(sec / 3600)} godz. ${Math.floor((sec % 3600) / 60)} min`;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Czy obiekt naprawdę wygląda na postęp z tej gry (a nie na dowolny plik JSON). */
function looksLikeSave(v: unknown): v is Record<string, unknown> {
  return isObject(v)
    && typeof v.playerX === 'number' && typeof v.playerZ === 'number'
    && Array.isArray(v.collectedArtifacts) && Array.isArray(v.solvedTestimonies) && isObject(v.flags) && isObject(v.progression);
}

function describe(save: { activeStoryline?: unknown; playTimeSec?: unknown; solvedTestimonies?: unknown }): SaveFile['opis'] {
  const id = save.activeStoryline;
  const story = id === 'case2' || id === 'capital' ? id : 'main';
  return {
    historia: STORY_TITLES[story],
    czasGry: playTime(typeof save.playTimeSec === 'number' && Number.isFinite(save.playTimeSec) ? Math.max(0, save.playTimeSec) : 0),
    zeznania: Array.isArray(save.solvedTestimonies) ? save.solvedTestimonies.length : 0,
  };
}

export function buildSaveFile(save: SaveData): string {
  const dodatki: Record<string, string> = {};
  try {
    for (const key of EXTRA_KEYS) {
      const v = localStorage.getItem(key);
      if (v !== null) dodatki[key] = v;
    }
  } catch { /* pamięć przeglądarki niedostępna: plik i tak ma cały główny postęp */ }
  const file: SaveFile = { format: FORMAT, wersja: 1, zapisano: new Date().toISOString(), opis: describe(save), zapis: save, dodatki };
  return JSON.stringify(file, null, 2);
}

/** Sprawdza plik. Przyjmuje też stary eksport z Opcji, czyli samo `SaveData`. */
export function parseSaveFile(text: string): ParsedSave {
  if (!text.trim()) return { ok: false, error: 'Ten plik jest pusty.' };
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: 'Ten plik jest uszkodzony albo nie jest plikiem .json.' };
  }
  const wrapped = isObject(raw) && raw.format === FORMAT;
  if (wrapped && (raw as Record<string, unknown>).wersja !== 1) return { ok: false, error: 'Ten zapis pochodzi z nowszej wersji gry.' };
  const save = wrapped ? (raw as Record<string, unknown>).zapis : raw;
  if (!looksLikeSave(save)) return { ok: false, error: 'To nie jest zapis z „Soli Zapomnienia”.' };
  const extras: Record<string, string> = {};
  const box = wrapped ? (raw as Record<string, unknown>).dodatki : null;
  if (isObject(box)) for (const key of EXTRA_KEYS) if (typeof box[key] === 'string') extras[key] = box[key];
  const d = describe(save);
  return { ok: true, save: JSON.stringify(save), extras, label: `${d.historia} · ${d.czasGry}` };
}

/** Postępy spoza `SaveData`. Czego nie ma w pliku, to znika: plik oddaje stan z chwili zapisu. */
export function restoreExtras(extras: Record<string, string>): void {
  try {
    for (const key of EXTRA_KEYS) {
      if (key in extras) localStorage.setItem(key, extras[key]);
      else localStorage.removeItem(key);
    }
  } catch { /* jak wyżej */ }
}

const pad = (n: number): string => String(n).padStart(2, '0');

export function saveFileName(now = new Date()): string {
  return `sol-zapomnienia_${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(now.getHours())}-${pad(now.getMinutes())}.json`;
}

export function downloadSave(json: string): string {
  const name = saveFileName();
  // WebView nie pobiera plików z linku blob: aplikacja sama pyta, gdzie zapisać
  const bridge = androidBridge();
  if (bridge) {
    bridge.saveFile(name, json);
    return name;
  }
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return name;
}

/** Okno wyboru pliku. `null`, gdy gracz się rozmyślił. */
export function pickSaveText(): Promise<string | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.style.display = 'none';
    const done = (text: string | null): void => {
      input.remove();
      resolve(text);
    };
    input.addEventListener('change', () => {
      const file = input.files?.[0];
      if (!file) done(null);
      else if (file.size > MAX_BYTES) done('');
      else file.text().then(done, () => done(''));
    });
    input.addEventListener('cancel', () => done(null));
    document.body.append(input);
    input.click();
  });
}

// ── Autozapis do wskazanego pliku ───────────────────────────────────────────

interface FileHandle {
  name: string;
  createWritable(): Promise<{ write(data: string): Promise<void>; close(): Promise<void> }>;
}
type SavePicker = (options: { suggestedName: string; types: Array<{ description: string; accept: Record<string, string[]> }> }) => Promise<FileHandle>;

const picker = (): SavePicker | undefined => (window as unknown as { showSaveFilePicker?: SavePicker }).showSaveFilePicker;

export const canAutosave = (): boolean => typeof picker() === 'function';

let handle: FileHandle | null = null;
let busy = false;
let last = '';

export const autosaveFile = (): string | null => handle?.name ?? null;

export function stopAutosave(): void {
  handle = null;
  last = '';
}

/** Gracz wskazuje plik. `null`, gdy się rozmyślił. */
export async function startAutosave(json: string): Promise<string | null> {
  const open = picker();
  if (!open) return null;
  try {
    handle = await open({ suggestedName: 'sol-zapomnienia-autozapis.json', types: [{ description: 'Zapis gry', accept: { 'application/json': ['.json'] } }] });
  } catch {
    return null;
  }
  last = '';
  return (await writeAutosave(json)) ? handle?.name ?? null : null;
}

/** Zapis do wskazanego pliku. `false` tylko przy błędzie; plik zostaje wtedy odłączony. */
export async function writeAutosave(json: string): Promise<boolean> {
  if (!handle || busy) return true;
  // sama data zapisu nie jest zmianą
  const body = json.replace(/"zapisano": "[^"]*"/, '');
  if (body === last) return true;
  busy = true;
  try {
    const stream = await handle.createWritable();
    await stream.write(json);
    await stream.close();
    last = body;
    return true;
  } catch {
    stopAutosave();
    return false;
  } finally {
    busy = false;
  }
}
