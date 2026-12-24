/**
 * Klasyki PRL z podwórek GS: historyjki z gumy balonowej, butelki na skup, wyścig kapsli,
 * flipper. Stan siedzi w `SaveData.prl`.
 */
import { CAPITAL_FOREST_CABINS, CAPITAL_SERVICE_SPOTS } from '../engine/CapitalWorldBuilder';
import { HILL_LAYOUT, HILL_SHOPS, hillAt } from './hillShops';

export interface PrlState {
  /** historyjka → ile sztuk */
  gum: Record<string, number>;
  gumPrize: boolean;
  /** podniesione butelki */
  bottles: string[];
  /** ile z nich oddano na skupie */
  sold: number;
  /** wygrane etapy wyścigu kapsli */
  stages: string[];
  flipper: number;
  /** wypłacone progi flippera */
  flipperPaid: number;
  /** trudność kapsli i flippera: indeks w FUN_LEVELS */
  level: number;
}

/**
 * Trudność kapsli i flippera. `shake` to drżenie ręki rywali, `pay` mnoży nagrody za etapy,
 * `points` punkty flippera; na trudnym gracz pstryka ostatni; na łatwym kulka stracona zaraz po starcie wraca (`save` sekund).
 */
export interface FunLevel { name: string; shake: number; pay: number; gravity: number; balls: number; save: number; points: number }
export const FUN_LEVELS: readonly FunLevel[] = [
  { name: 'Łatwy', shake: 2.8, pay: 0.6, gravity: 430, balls: 5, save: 7, points: 0.5 },
  { name: 'Zwykły', shake: 1.5, pay: 1, gravity: 640, balls: 3, save: 0, points: 1 },
  { name: 'Trudny', shake: 1.2, pay: 2, gravity: 800, balls: 3, save: 0, points: 2 },
];

export const GUM_PRICE = 40;
export const GUM_PRIZE = 5000;
export const BOTTLE_PRICE = 150;
/** Dopłata za pełną skrzynkę dwudziestu butelek. */
export const CRATE_SIZE = 20;
export const CRATE_BONUS = 1500;
export const FLIPPER_PRICE = 20;
export const FLIPPER_GOALS: ReadonlyArray<{ score: number; zloty: number }> = [
  { score: 5000, zloty: 400 },
  { score: 15000, zloty: 900 },
  { score: 40000, zloty: 2500 },
];
export const STAGE_PRIZE = 1200;
export const STAGE_REPEAT = 150;

export type StripHero = 'kropek' | 'solniczka' | 'oboje';
export type StripProp =
  | 'maluch' | 'parasol' | 'kran' | 'kolejka' | 'telewizor' | 'ryba' | 'ksiezyc' | 'klucz' | 'duch' | 'tort' | 'syrenka' | 'lustro'
  | 'namiot' | 'papier' | 'guzik' | 'brak';

export interface GumStrip {
  id: string;
  title: string;
  frames: ReadonlyArray<{ who: StripHero; prop: StripProp; text: string }>;
}

/** Bohaterowie własni: Kropek (kropla) i Solniczka. */
export const GUM_STRIPS: readonly GumStrip[] = [
  { id: 'kolejka', title: 'Za czym kolejka ta stoi', frames: [
    { who: 'kropek', prop: 'kolejka', text: 'Co dają?' },
    { who: 'solniczka', prop: 'kolejka', text: 'Nie wiem. Stoję od wtorku.' },
    { who: 'oboje', prop: 'kolejka', text: 'Dali krzesła. Teraz przynajmniej siedzimy.' }] },
  { id: 'maluch', title: 'Całą rodziną nad morze', frames: [
    { who: 'kropek', prop: 'maluch', text: 'Zmieścimy się?' },
    { who: 'solniczka', prop: 'maluch', text: 'Dach mamy na bagaż.' },
    { who: 'oboje', prop: 'maluch', text: 'A gdzie babcia? Babcia prowadzi.' }] },
  { id: 'papier', title: 'Naszyjnik', frames: [
    { who: 'solniczka', prop: 'papier', text: 'Piękny naszyjnik!' },
    { who: 'kropek', prop: 'papier', text: 'Dziesięć rolek. Prosto z rzutu.' },
    { who: 'oboje', prop: 'papier', text: 'Sąsiedzi pękną z zazdrości.' }] },
  { id: 'telewizor', title: 'Obraz kontrolny', frames: [
    { who: 'kropek', prop: 'telewizor', text: 'Nudny ten film.' },
    { who: 'solniczka', prop: 'telewizor', text: 'Ale jaki kolorowy!' },
    { who: 'oboje', prop: 'telewizor', text: 'Ciii. Zaraz będzie zegar.' }] },
  { id: 'kran', title: 'Ciepła woda', frames: [
    { who: 'solniczka', prop: 'kran', text: 'Jest ciepła woda!' },
    { who: 'kropek', prop: 'kran', text: 'Lecę! To moja ciocia!' },
    { who: 'oboje', prop: 'kran', text: 'Ciocia już ostygła.' }] },
  { id: 'parasol', title: 'Prognoza', frames: [
    { who: 'solniczka', prop: 'parasol', text: 'Pada, a ty bez parasola.' },
    { who: 'kropek', prop: 'parasol', text: 'To nie deszcz. To zjazd rodzinny.' },
    { who: 'oboje', prop: 'parasol', text: 'Dzień dobry, wujku. Dzień dobry, wujku.' }] },
  { id: 'ryba', title: 'Karp w wannie', frames: [
    { who: 'kropek', prop: 'ryba', text: 'Kiedy się wreszcie wykąpię?' },
    { who: 'solniczka', prop: 'ryba', text: 'Po świętach. Karp ma teraz wannę.' },
    { who: 'oboje', prop: 'ryba', text: 'Karp prosi o ręcznik.' }] },
  { id: 'ksiezyc', title: 'Pierwszy Polak na Księżycu', frames: [
    { who: 'kropek', prop: 'ksiezyc', text: 'Doleciałem! Co tu mają?' },
    { who: 'solniczka', prop: 'ksiezyc', text: 'Kratery i ocet.' },
    { who: 'oboje', prop: 'ksiezyc', text: 'Czyli jak w domu.' }] },
  { id: 'klucz', title: 'Klucz na szyi', frames: [
    { who: 'kropek', prop: 'klucz', text: 'Mam klucz na sznurku.' },
    { who: 'solniczka', prop: 'klucz', text: 'A drzwi gdzie?' },
    { who: 'oboje', prop: 'klucz', text: 'Drzwi będą w następnej pięciolatce.' }] },
  { id: 'duch', title: 'Nocna zmiana', frames: [
    { who: 'solniczka', prop: 'duch', text: 'W kopalni straszy.' },
    { who: 'kropek', prop: 'duch', text: 'Dzień dobry. Pan z której zmiany?' },
    { who: 'oboje', prop: 'duch', text: 'Z czterdziestej siódmej.' }] },
  { id: 'tort', title: 'Imieniny Solniczki', frames: [
    { who: 'kropek', prop: 'tort', text: 'Upiekłem ci tort bez cukru.' },
    { who: 'solniczka', prop: 'tort', text: 'A co dałeś zamiast?' },
    { who: 'oboje', prop: 'tort', text: 'Ciebie.' }] },
  { id: 'syrenka', title: 'Talon na samochód', frames: [
    { who: 'solniczka', prop: 'syrenka', text: 'Mam talon! Odbiór za dwanaście lat.' },
    { who: 'kropek', prop: 'syrenka', text: 'Rano czy po południu?' },
    { who: 'oboje', prop: 'syrenka', text: 'Bo rano ma przyjść hydraulik.' }] },
  { id: 'lustro', title: 'Zapominalscy', frames: [
    { who: 'kropek', prop: 'lustro', text: 'Kto to jest?' },
    { who: 'solniczka', prop: 'lustro', text: 'To ty. Pytałeś wczoraj.' },
    { who: 'oboje', prop: 'lustro', text: 'Miły. Zapraszam go na obiad.' }] },
  { id: 'namiot', title: 'Wczasy pod gruszą', frames: [
    { who: 'kropek', prop: 'namiot', text: 'Namiot stoi! Został tylko jeden śledź.' },
    { who: 'solniczka', prop: 'namiot', text: 'To co trzyma namiot?' },
    { who: 'oboje', prop: 'namiot', text: 'Śledź był w oleju.' }] },
  { id: 'guzik', title: 'Majsterkowanie', frames: [
    { who: 'solniczka', prop: 'guzik', text: 'Pstryczek nie działa.' },
    { who: 'kropek', prop: 'guzik', text: 'Bo to guzik od palta.' },
    { who: 'oboje', prop: 'guzik', text: 'To dlaczego świeci?' }] },
  { id: 'koniec', title: 'Ostatnia guma', frames: [
    { who: 'kropek', prop: 'brak', text: 'To już ostatnia historyjka?' },
    { who: 'solniczka', prop: 'brak', text: 'Nie. Ostatnia jest zawsze u kolegi.' },
    { who: 'oboje', prop: 'brak', text: 'Zamienisz się?' }] },
];

export interface BottleSpot { id: string; x: number; z: number }

/** Butelki leżą przy sklepach, stacjach, chatkach i na podwórkach GS. Funkcja, bo moduły importują się w kółko. */
let bottleList: BottleSpot[] | null = null;
export function bottleSpots(): readonly BottleSpot[] {
  return (bottleList ??= [
    ...HILL_SHOPS.flatMap((s) => HILL_LAYOUT.bottles.map(([lx, lz], i) => ({ id: `${s.id}:${i}`, ...hillAt(s, lx, lz) }))),
    ...CAPITAL_SERVICE_SPOTS.filter((s) => s.kind === 'cpn').map((s) => ({ id: s.id, x: s.x + 7.4, z: s.z - 4.2 })),
    ...CAPITAL_SERVICE_SPOTS.filter((s) => s.kind === 'shop' && !s.id.startsWith('shop_gs_')).map((s) => ({ id: s.id, x: s.x - 5.6, z: s.z + 1.2 })),
    ...CAPITAL_FOREST_CABINS.map((c) => ({ id: c.id, x: c.x + 5.4, z: c.z + 2.2 })),
  ]);
}

export function createDefaultPrl(): PrlState {
  return { gum: {}, gumPrize: false, bottles: [], sold: 0, stages: [], flipper: 0, flipperPaid: 0, level: 1 };
}

export const clonePrl = (p: PrlState): PrlState => ({ ...p, gum: { ...p.gum }, bottles: [...p.bottles], stages: [...p.stages] });

const count = (v: unknown, max = 1e9): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.min(max, Math.floor(v)) : 0);

export function normalizePrl(raw: unknown): PrlState {
  const r = (raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>;
  const out = createDefaultPrl();
  const gum = (r.gum && typeof r.gum === 'object' ? r.gum : {}) as Record<string, unknown>;
  for (const s of GUM_STRIPS) {
    const n = count(gum[s.id], 999);
    if (n) out.gum[s.id] = n;
  }
  out.gumPrize = r.gumPrize === true;
  const known = new Set(bottleSpots().map((b) => b.id));
  if (Array.isArray(r.bottles)) out.bottles = [...new Set(r.bottles.filter((b): b is string => typeof b === 'string' && known.has(b)))];
  out.sold = count(r.sold, out.bottles.length);
  if (Array.isArray(r.stages)) out.stages = [...new Set(r.stages.filter((s): s is string => typeof s === 'string'))].slice(0, 12);
  out.flipper = count(r.flipper);
  out.flipperPaid = count(r.flipperPaid, FLIPPER_GOALS.length);
  out.level = r.level === 0 || r.level === 2 ? r.level : 1;
  return out;
}

/** Losuje historyjkę; trochę częściej taką, której jeszcze nie ma. */
export function drawStrip(p: PrlState, rnd = Math.random): GumStrip {
  const missing = GUM_STRIPS.filter((s) => !p.gum[s.id]);
  const pool = missing.length && rnd() < 0.45 ? missing : GUM_STRIPS;
  return pool[Math.floor(rnd() * pool.length)];
}

/** Ile jest nadmiarowych sztuk na wymianę. */
export const spareStrips = (p: PrlState): number => Object.values(p.gum).reduce((n, c) => n + Math.max(0, c - 1), 0);
