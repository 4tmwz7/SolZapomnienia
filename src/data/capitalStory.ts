import { HILL_SHOPS, hillAt } from './hillShops';
import type {
  ArtifactDef,
  DialogueChoice,
  DialogueNode,
  EchoDef,
  InteriorId,
  NpcDef,
  PoiDef,
  RegionId,
  SideQuestDef,
  TestimonyDef,
} from '../types/game';
import type { ContemplationSpotDef } from './monologues';

/**
 * Historia nr 3: „Solnogród: Wybory w Cieniu”. Listopad 1987.
 *
 * Kanon wątku (dla osób rozwijających scenariusz, zawiera wszystkie rozwiązania):
 *  - Pod Solnogrodem biegnie ta sama żyła soli co pod doliną i Kopalnią S-47. Biała sól pamięta (echa,
 *    podsłuchy, taśma, której nie da się skasować), czarna zabiera pamięć. Rzeka z Historii I brała imiona,
 *    sanatorium „Brzezina” płukało pamięć solanką, dyrektor S-47 z Historii II sprzedawał rdzenie Obiektowi 04.
 *    Spółka „Halit” to cywilny szyld Obiektu 04. Grunty z 1981 r. nie były pod drogę, tylko nad żyłę.
 *  - Lato 1987: Kowal znajduje księgę wodociągowo-solną z 1911 r. i rozumie plan. W noc wyborczą „Halit” wleje
 *    do wodociągów „klarówkę”, destylat czarnej soli, a miasto zapomni 1981 rok i podpisze koncesję
 *    na 99 lat. Dlatego Kowal wezwał hydrologa i dlatego jest podsłuchiwany.
 *  - 14 XII 1981: Kowal, wtedy geodeta wojewódzki, podpisuje dekret 47/81 i załącznik z nazwiskami
 *    właścicieli, którzy nie chcą sprzedać gruntów pod obwodnicę. Internowano 31 osób. Pozycję 32,
 *    Helenę Morawską, wykreślił zielonym atramentem i nigdy jej o tym nie powiedział.
 *  - Pozycja 17 to Stanisław Zieliński, zecer, ojciec Mai. Rękawice dał mu w śnieżnej nocy Radecki.
 *  - Noc z 7 na 8 XI 1984: Nina Kowal znajduje kopię dekretu i jedzie z Heleną służbową wołgą. Na 14.
 *    kilometrze uderza w nich solarka spółki „Halit” z ładunkiem czarnej solanki. Sowa trzyma ciszę
 *    w eterze przez 11 minut, potem łamie rozkaz i zabiera Ninę. Jej prawa dłoń jest zdrowa, ale zapomniała, jak grać. Helena myśli, że Nina zginęła, i fałszuje kartkę pożegnalną.
 *  - 1987: Sowa fotografuje Kowala dla Niny. Helena kupuje odbitki w zakładzie Foto-Długa, kreśli na nich
 *    czerwone linie i odsyła Kowalowi, żeby ze strachu wycofał się, zanim „Halit” go zabije.
 *
 * Czas akcji: ostatni tydzień kampanii, wybory w niedzielę 22 XI 1987.
 */

// ─────────────────────────────────────────────────────────────────────────────
//  Identyfikatory i typy
// ─────────────────────────────────────────────────────────────────────────────

/** Jedyne miejsce z ID regionu stolicy. Zmień tutaj, jeśli w `types/game.ts` nazwa będzie inna. */
export const CAPITAL_REGION = 'solnogrod' as unknown as RegionId;

export type CapitalInteriorId =
  | 'capital_ratusz'
  | 'capital_kawiarnia'
  | 'capital_redakcja'
  | 'capital_podsluchownia'
  | 'capital_warsztat';

const inside = (id: CapitalInteriorId): InteriorId => id as unknown as InteriorId;

export type CapitalCharacterId = 'kowal' | 'maja' | 'helena' | 'sowa' | 'radecki' | 'bogdan';

export type CapitalDistrictId =
  | 'srodmiescie'
  | 'park_miejski'
  | 'wzgorze_lacznosci'
  | 'warsztaty_kolejowe'
  | 'magazyny_halit'
  | 'osiedle_geodetow'
  | 'lasy';

export type CapitalEndingId =
  | 'cap_end_lista'
  | 'cap_end_zywy_wstyd'
  | 'cap_end_kasztany'
  | 'cap_end_mozaika';

/** Ton wypowiedzi gracza, do ikonki albo koloru przy opcji dialogowej. */
export type DialogueTone = 'empatia' | 'szczerosc' | 'humor' | 'milczenie' | 'nacisk';

/**
 * Wybór dialogowy z warunkami opartymi na flagach. Pola z `DialogueChoice` działają w obecnym silniku
 * bez zmian. Dodatkowe pola ocenia `evaluateCapitalChoice`.
 */
export interface CapitalDialogueChoice extends DialogueChoice {
  tone?: DialogueTone;
  requiresFlag?: string;
  /** Opcja znika, gdy flaga jest ustawiona (rozegrana scena, nieaktualny temat). */
  hiddenIfFlag?: string;
  requiresBond?: Partial<Record<CapitalCharacterId, number>>;
  /** Nie pokazuj opcji, dopóki jest zablokowana (zamiast wyszarzenia). */
  hideWhenLocked?: boolean;
  lockedHint?: string;
  triggersCapitalEnding?: CapitalEndingId;
}

export interface CapitalDialogueNode extends Omit<DialogueNode, 'choices'> {
  choices: CapitalDialogueChoice[];
}

export interface BondStage {
  id: string;
  /** Kolejny etap więzi, od 1. */
  stage: 1 | 2 | 3 | 4;
  title: string;
  placeLabel: string;
  interiorId?: InteriorId;
  x: number;
  z: number;
  /** Zeznanie potrzebne do otwarcia sceny (poza poprzednim etapem więzi). */
  requiresTestimony?: string;
  requiresFlag?: string;
  /** Flaga ustawiana, gdy rozmowa zbliży bohaterów. Zły ton jej nie ustawia, scenę można powtórzyć. */
  bondFlag: string;
  startNodeId: string;
  unlocks: string;
  nodes: Record<string, CapitalDialogueNode>;
}

export interface CapitalCharacter {
  id: CapitalCharacterId;
  name: string;
  role: string;
  age: number;
  district: CapitalDistrictId;
  region: RegionId;
  interiorId?: InteriorId;
  x: number;
  z: number;
  accessibleAtWater: 3;
  coatColor: string;
  accentColor: string;
  biography: string;
  motivation: string;
  fear: string;
  scar: string;
  voiceNote: string;
  favouritePlace: string;
  bondStages: BondStage[];
  /** Powitania zależne od więzi, od najwyższego progu. */
  greetingByBond: Array<{ minBond: number; nodeId: string }>;
  defaultStartNode: string;
  /** Komplet węzłów: rozmowy śledcze oraz wszystkie sceny więzi. */
  nodes: Record<string, CapitalDialogueNode>;
}

export type CapitalFlags = Readonly<Record<string, boolean | undefined>>;

export const MAX_BOND = 5;

/**
 * Poziom więzi 0–5: liczba ustawionych flag `bond_<id>_1..5`.
 * Etapy 1–4 pochodzą ze scen, piąty punkt z osobistego zadania postaci.
 */
export function getBondLevel(id: CapitalCharacterId, flags: CapitalFlags): number {
  let level = 0;
  for (let i = 1; i <= MAX_BOND; i++) if (flags[`bond_${id}_${i}`]) level++;
  return level;
}

export interface CapitalChoiceState {
  visible: boolean;
  ok: boolean;
  reason?: string;
}

/**
 * Ocenia dodatkowe warunki wyboru. Zeznania czyta z flag `testimony_<id>`, które ustawia GameStore.
 * `requiresClue` i `requiresWaterMax` nadal sprawdza HUD.
 */
export function evaluateCapitalChoice(choice: CapitalDialogueChoice, flags: CapitalFlags): CapitalChoiceState {
  if (choice.hiddenIfFlag && flags[choice.hiddenIfFlag]) return { visible: false, ok: false };
  let reason: string | undefined;
  if (choice.requiresTestimony && !flags[`testimony_${choice.requiresTestimony}`]) reason = 'Brakuje zeznania';
  else if (choice.requiresFlag && !flags[choice.requiresFlag]) reason = 'Jeszcze nie teraz';
  else if (choice.requiresBond) {
    for (const [id, min] of Object.entries(choice.requiresBond) as Array<[CapitalCharacterId, number]>) {
      if (getBondLevel(id, flags) < min) {
        reason = 'Za słaba więź';
        break;
      }
    }
  }
  if (!reason) return { visible: true, ok: true };
  return { visible: !choice.hideWhenLocked, ok: false, reason: choice.lockedHint ?? reason };
}

/** Węzeł powitania dopasowany do aktualnej więzi. */
export function getCapitalGreetingNode(character: CapitalCharacter, flags: CapitalFlags): string {
  const level = getBondLevel(character.id, flags);
  return character.greetingByBond.find((g) => level >= g.minBond)?.nodeId ?? character.defaultStartNode;
}

type ChoiceExtra = Omit<CapitalDialogueChoice, 'text' | 'nextNodeId'>;

const opt = (text: string, nextNodeId: string | null, extra: ChoiceExtra = {}): CapitalDialogueChoice => ({
  text,
  nextNodeId,
  ...extra,
});

const say = (
  id: string,
  speaker: string,
  text: string,
  choices: CapitalDialogueChoice[],
): CapitalDialogueNode => ({ id, speaker, text, choices });

const graph = (...list: CapitalDialogueNode[]): Record<string, CapitalDialogueNode> =>
  Object.fromEntries(list.map((n) => [n.id, n]));

const done = (testimonyId: string): string => `testimony_${testimonyId}`;

/** Temat śledczy: widoczny po zeznaniu `from`, znika po zeznaniu `until`. */
const topic = (text: string, next: string, from?: string, until?: string): CapitalDialogueChoice =>
  opt(text, next, {
    ...(from ? { requiresTestimony: from, hideWhenLocked: true } : {}),
    ...(until ? { hiddenIfFlag: done(until) } : {}),
  });

/** Wejście do sceny więzi: widoczne od poprzedniego etapu, znika po udanej rozmowie. */
const invite = (
  text: string,
  next: string,
  who: CapitalCharacterId,
  stage: number,
  requiresTestimony?: string,
): CapitalDialogueChoice =>
  opt(text, next, {
    tone: 'empatia',
    hiddenIfFlag: `bond_${who}_${stage}`,
    hideWhenLocked: true,
    ...(stage > 1 ? { requiresFlag: `bond_${who}_${stage - 1}` } : {}),
    ...(requiresTestimony ? { requiresTestimony } : {}),
  });

const mergeStages = (
  base: Record<string, CapitalDialogueNode>,
  stages: BondStage[],
): Record<string, CapitalDialogueNode> => Object.assign({}, base, ...stages.map((s) => s.nodes));

// ─────────────────────────────────────────────────────────────────────────────
//  Miasto: dzielnice i wnętrza
// ─────────────────────────────────────────────────────────────────────────────

export interface CapitalDistrict {
  id: CapitalDistrictId;
  name: string;
  x: number;
  z: number;
  radius: number;
  description: string;
}

export const CAPITAL_BOUNDS = { minX: 1500, maxX: 11500, minZ: -7500, maxZ: 2500 } as const;
export const CAPITAL_REGION_BOUNDS = { minX: -15000, maxX: 15000, minZ: -15000, maxZ: 15000 } as const;

export const CAPITAL_DISTRICTS: CapitalDistrict[] = [
  {
    id: 'srodmiescie',
    name: 'Śródmieście i Plac Wyborczy',
    x: 6500,
    z: -2575,
    radius: 750,
    description:
      'Ratusz z zegarem, który spieszy się o cztery minuty, bo tak kazał pierwszy powojenny prezydent. Na słupach dwaj kandydaci patrzą na siebie z naprzeciwka, dzień i noc, i żaden jeszcze nie mrugnął.',
  },
  {
    id: 'park_miejski',
    name: 'Park Miejski i Aleja Kasztanowa',
    x: 7250,
    z: -1500,
    radius: 360,
    description:
      'Zaprojektowany na jednym arkuszu, w pociągu z Wiednia. Fontanna jest solankowa i nie zamarza nawet w styczniu, więc zimą to jedyne miejsce w mieście, gdzie słychać wodę.',
  },
  {
    id: 'wzgorze_lacznosci',
    name: 'Wzgórze Łączności',
    x: 5100,
    z: -4200,
    radius: 300,
    description:
      'Anteny, płot i piwnica, o której mieszkańcy mówią „magazyn kabli”, ściszając głos dokładnie na słowie „kabli”.',
  },
  {
    id: 'warsztaty_kolejowe',
    name: 'Warsztaty przy Strefie Handlowej',
    x: 4200,
    z: -1650,
    radius: 900,
    description:
      'Ceglane hale, bruk śliski od oleju i jedyna ulica w mieście, na której nieznajomemu najpierw podaje się klucz trzynastkę, a dopiero potem rękę.',
  },
  {
    id: 'magazyny_halit',
    name: 'Huta Solna „Halit” i Stacja Wodociągowa',
    x: 5600,
    z: -4380,
    radius: 260,
    description:
      'Pięć zbiorników solanki stoi o rzut kamieniem od ujęcia wody dla całego miasta. Nikomu to nie przeszkadza, bo na planie zagospodarowania dzieli je bardzo gruba kreska.',
  },
  {
    id: 'osiedle_geodetow',
    name: 'Osiedle Słoneczne, dawniej Geodetów',
    x: 3000,
    z: -3250,
    radius: 1000,
    description:
      'Bloki ustawione tak, żeby zimą każda kuchnia dostała godzinę światła. Policzył to Andrzej Kowal, kiedy jeszcze liczył tylko słońce.',
  },
];

export interface CapitalInteriorAnchor {
  id: CapitalInteriorId;
  name: string;
  subtitle: string;
  exteriorX: number;
  exteriorZ: number;
  /** Zakładany rozmiar wnętrza. Wszystkie pozycje lokalne w tym pliku mieszczą się w tym obrysie wokół (0, 0). */
  width: number;
  depth: number;
  ambientNote: string;
}

export const CAPITAL_INTERIORS: CapitalInteriorAnchor[] = [
  {
    id: 'capital_ratusz',
    name: 'Ratusz Wojewódzki',
    subtitle: 'Gabinet burmistrza, sztab i sala ślubów',
    exteriorX: 6500,
    exteriorZ: -2560,
    width: 20,
    depth: 16,
    ambientNote: 'Gdzieś w głębi korytarza ktoś zostawił odkręconą wodę. Zrobił to celowo.',
  },
  {
    id: 'capital_kawiarnia',
    name: 'Kawiarnia „Mozaika”',
    subtitle: 'Stolik pod oknem, zawsze zarezerwowany',
    exteriorX: 6320,
    exteriorZ: -2420,
    width: 16,
    depth: 14,
    ambientNote:
      'Na ścianie mozaika z potłuczonych talerzy, które przetrwały wojnę po kawałku. Pani Lodzia zna z niej każdy talerz.',
  },
  {
    id: 'capital_redakcja',
    name: 'Redakcja „Kuriera Solnogrodzkiego”',
    subtitle: 'Zecernia, archiwum i jedna sprawna lampa',
    exteriorX: 6720,
    exteriorZ: -2380,
    width: 18,
    depth: 14,
    ambientNote: 'Farba drukarska, zimna kawa i dalekopis, który od rana pisze samo „TEST TEST TEST”.',
  },
  {
    id: 'capital_podsluchownia',
    name: 'Tajna Podsłuchownia',
    subtitle: 'Piwnica Wieży Łączności, dwanaście zegarów',
    exteriorX: 5100,
    exteriorZ: -4200,
    width: 16,
    depth: 16,
    ambientNote: 'Dwanaście zegarów tyka nierówno. Po chwili słychać, że robią to specjalnie.',
  },
  {
    id: 'capital_warsztat',
    name: 'Warsztat „Mistrz Bogdan”',
    subtitle: 'Renowacja klasyków i herbata z puszki po smarze',
    exteriorX: 4200,
    exteriorZ: -1800,
    width: 24,
    depth: 18,
    ambientNote: 'Pod plandeką w kącie stoi coś długiego i czarnego. Nikt o tym nie mówi, więc widać to od progu.',
  },
];

// ─────────────────────────────────────────────────────────────────────────────
//  ANDRZEJ KOWAL
// ─────────────────────────────────────────────────────────────────────────────

const KOWAL_STAGES: BondStage[] = [
  {
    id: 'bond_stage_kowal_1',
    stage: 1,
    title: 'Trzy odkręcone krany',
    placeLabel: 'Łazienka na drugim piętrze Ratusza',
    interiorId: inside('capital_ratusz'),
    x: -7,
    z: -4,
    requiresTestimony: 'cap_test_1',
    bondFlag: 'bond_kowal_1',
    startNodeId: 'kowal_b1_a',
    unlocks: 'Kowal przestaje żartować na powitanie i zaprasza Cię na czwartkową ławkę.',
    nodes: graph(
      say(
        'kowal_b1_a',
        'Narrator',
        'Łazienka na drugim piętrze. Trzy krany odkręcone naraz, lustro zaparowane po ramę. Burmistrz stolicy województwa siedzi na brzegu wanny, której obecności w Ratuszu nikt nigdy nie wyjaśnił, i obiera mandarynkę.',
        [opt('[Usiądź na taborecie.]', 'kowal_b1_b')],
      ),
      say(
        'kowal_b1_b',
        'Kowal',
        'Jedyne miejsce w tym mieście, gdzie mówię pełnymi zdaniami. Proszę, połówka. Pestki do kieszeni, sprzątaczka donosi. Żartuję. Chyba żartuję. Od września wszystko, co powiem, brzmi mi jak zeznanie.',
        [
          opt('Na podjeździe zostawił pan lusterko. Ogląda pan nim podwozie?', 'kowal_b1_lusterko', { tone: 'szczerosc' }),
          opt('To może ja panu powiem, czego się boję.', 'kowal_b1_lek', { tone: 'empatia' }),
          opt('Niech się pan weźmie w garść. Wybory za tydzień.', 'kowal_b1_zimno', { tone: 'nacisk', setsFlag: 'cold_kowal_1' }),
        ],
      ),
      say(
        'kowal_b1_lusterko',
        'Kowal',
        'Zauważył pan. To z toaletki żony. Klękam co rano na podjeździe, jak do pacierza, i oglądam rury w lustrze, w którym Basia malowała usta. Umarła w siedemdziesiątym dziewiątym. O lusterko byłaby wściekła. O resztę też, ale najpierw o lusterko.',
        [opt('Co by panu dzisiaj powiedziała?', 'kowal_b1_basia')],
      ),
      say(
        'kowal_b1_lek',
        'Kowal',
        'Pańska matka po śmierci wróciła do spisu ludności? U nas raczej wypisują w drugą stronę. I boi się pan, że zapuka, a pan jej nie pozna po głosie… Dziękuję. Od miesiąca wszyscy mnie uspokajają. Pan pierwszy przyszedł się bać razem ze mną.',
        [opt('A pan ma kogoś, komu chciałby otworzyć?', 'kowal_b1_basia')],
      ),
      say(
        'kowal_b1_basia',
        'Kowal',
        'Basia mawiała: „Jędrek, idź spać albo idź do ludzi, ale nie stój w przedpokoju”. No więc stoję w przedpokoju. Szósty rok, w płaszczu.',
        [
          opt('Szósty rok. A listy dostaje pan od września.', 'kowal_b1_szesc', { tone: 'szczerosc', setsFlag: 'bond_kowal_1' }),
          opt('To chodźmy do ludzi. Pójdę z panem.', 'kowal_b1_ludzie', { tone: 'empatia', setsFlag: 'bond_kowal_1' }),
        ],
      ),
      say(
        'kowal_b1_szesc',
        'Kowal',
        'Pan słucha. Bardzo niewygodna cecha u gościa. Zakręćmy wodę, bo zalejemy Wydział Kultury, a oni i tak mają mało. O tych sześciu latach porozmawiamy, kiedy będzie mi pana trudniej stracić.',
        [opt('Mam czas.', null)],
      ),
      say(
        'kowal_b1_ludzie',
        'Kowal',
        'Tak po prostu? Bez szofera, bez ochrony, z hydrologiem? Helena dostanie apopleksji. …Wie pan, że od wiosny nie byłem w sklepie? Kupmy bułki. Chcę postać w kolejce i żeby ktoś na mnie nakrzyczał o autobusy.',
        [opt('Nakrzyczą. Są porządnie spóźnione.', null)],
      ),
      say(
        'kowal_b1_zimno',
        'Kowal',
        'Tak. W garść. Oczywiście. Wie pan, ile razy to dziś słyszałem? Cztery, i pan był najuprzejmiejszy. Proszę zakręcić ten środkowy, wychodząc. Cieknie.',
        [opt('[Wyjdź.]', null)],
      ),
    ),
  },
  {
    id: 'bond_stage_kowal_2',
    stage: 2,
    title: 'Czwartek, szesnasta',
    placeLabel: 'Ławka przy fontannie w Parku Miejskim',
    x: 7106,
    z: -1626,
    requiresTestimony: 'cap_test_3',
    bondFlag: 'bond_kowal_2',
    startNodeId: 'kowal_b2_a',
    unlocks: 'Dowiadujesz się o kartce na maszynie „Nie szukaj mnie, tato”.',
    nodes: graph(
      say(
        'kowal_b2_a',
        'Narrator',
        'Park, czwartek, za dwie czwarta. Kowal przychodzi sam, w czapce naciągniętej na uszy, i kładzie na ławce torebkę gorących kasztanów. Siada obok. Nie pośrodku: zostawia miejsca na jedną osobę i obie strony tego miejsca omiata rękawem ze śniegu.',
        [opt('[Stań z boku, żeby nie zająć wolnego miejsca.]', 'kowal_b2_b')],
      ),
      say(
        'kowal_b2_b',
        'Kowal',
        'Nina miała dziewiętnaście lat i umówiła się ze mną jak z urzędem. „Tato, czwartek, szesnasta, ławka przy fontannie. Musimy porozmawiać”. Kupiłem kasztany, żeby mieć co robić z rękami.',
        [opt('Nie przyszła.', 'kowal_b2_c'), opt('Wiedział pan, o co chce zapytać?', 'kowal_b2_wiedzial')],
      ),
      say(
        'kowal_b2_wiedzial',
        'Kowal',
        'Nie. Tak. Proszę wybrać, ja przez trzy lata nie umiałem. Ojciec zawsze wie, o co dziecko zapyta. Dlatego pierwszy zaczyna mówić o pogodzie.',
        [opt('I nie przyszła.', 'kowal_b2_c')],
      ),
      say(
        'kowal_b2_c',
        'Kowal',
        'Siedziałem do dziewiątej. W domu czekała kartka, na maszynie: „Nie szukaj mnie, tato”. Szukałem osiem miesięcy. W końcu Helena powiedziała: „Andrzeju, ona umie pisać. Napisała, czego chce”. Więc przestałem szukać. Ale o czwartkach w tej kartce nic nie było.',
        [
          opt('[Weź kasztana. Nic nie mów.]', 'kowal_b2_kasztan', { tone: 'milczenie', setsFlag: 'bond_kowal_2' }),
          opt('Dlatego zostawia pan jej miejsce.', 'kowal_b2_miejsce', { tone: 'empatia', setsFlag: 'bond_kowal_2' }),
          opt('Trzy lata, panie burmistrzu. Może czas odpuścić.', 'kowal_b2_zimno', { tone: 'nacisk', setsFlag: 'cold_kowal_2' }),
        ],
      ),
      say(
        'kowal_b2_kasztan',
        'Kowal',
        'Parzą, prawda? Trzeba przerzucać z ręki do ręki. Ona robiła to do rytmu, trzy na cztery, i śmiała się, że gram gorzej od kasztana. Do Filharmonii jest stąd osiemset dwanaście metrów. Zmierzyłem, jak zdała. Taki prezent. Inni ojcowie kupują zegarek.',
        [opt('To dobry prezent.', 'kowal_b2_d')],
      ),
      say(
        'kowal_b2_miejsce',
        'Kowal',
        'Czterdzieści pięć centymetrów. Norma na osobę siedzącą. Z torbą na nuty sześćdziesiąt, więc zostawiam sześćdziesiąt. Pan się nie śmieje. Dobrze. Szofer raz się zaśmiał i od tej pory chodzę sam.',
        [opt('[Posłuchaj razem z nim fontanny.]', 'kowal_b2_d')],
      ),
      say(
        'kowal_b2_d',
        'Kowal',
        'Wie pan, czego najbardziej nie mogę znieść w tych zdjęciach z parku? Nie kreski na szyi. Na jednym mam taką twarz, jakby zaraz ktoś miał przyjść. Nie wiedziałem, że to po mnie widać.',
        [opt('Widać. To nie jest zła twarz.', null)],
      ),
      say(
        'kowal_b2_zimno',
        'Kowal',
        'Może i czas. Lekarz tak mówi. Helena tak mówi. Wszyscy macie rację, a ja mam kasztany. Do widzenia panu.',
        [opt('[Odejdź alejką.]', null)],
      ),
    ),
  },
  {
    id: 'bond_stage_kowal_3',
    stage: 3,
    title: 'Mapa z kostek cukru',
    placeLabel: 'Kawiarnia „Mozaika”, po zamknięciu',
    interiorId: inside('capital_kawiarnia'),
    x: -4,
    z: 2,
    requiresTestimony: 'cap_test_6',
    bondFlag: 'bond_kowal_3',
    startNodeId: 'kowal_b3_a',
    unlocks: 'Kowal wymienia z pamięci wszystkie nazwiska. Mylą mu się rachunki o jedno.',
    nodes: graph(
      say(
        'kowal_b3_a',
        'Narrator',
        '„Mozaika” po zamknięciu. Kowal układa na blacie mapę z kostek cukru. Rząd to obwodnica, cztery na sztorc to magazyny. Przesuwa jedną o centymetr i cofa rękę, jakby się sparzył.',
        [opt('Proszę opowiedzieć mi o tym podpisie.', 'kowal_b3_b')],
      ),
      say(
        'kowal_b3_b',
        'Kowal',
        'Czternasty grudnia osiemdziesiątego pierwszego. Na placu wozy, w słuchawkach głucho. Przychodzi mecenas Lenc, w kaloszach. Kulturalny, śnieg otrzepuje na wycieraczkę. Mówi: droga i magazyny soli. Nie zapytałem, po co drodze tyle studni. Kładzie dekret i załącznik: kto nie chce sprzedać. „Pan tylko potwierdza granice działek, panie inżynierze”.',
        [opt('I potwierdził pan.', 'kowal_b3_c'), opt('Co panu dali w zamian?', 'kowal_b3_zamian')],
      ),
      say(
        'kowal_b3_zamian',
        'Kowal',
        'Krzesło. Gabinet z widokiem na plac. Tak będzie pan pisał w raporcie i proszę tak napisać. Lepiej wyglądam jako karierowicz niż… Niech będzie krzesło.',
        [opt('Niż jako kto?', 'kowal_b3_c')],
      ),
      say(
        'kowal_b3_c',
        'Kowal',
        'Podpisałem. Zielonym atramentem, geodeci tak mają. Do rana opróżnili trzydzieści jeden łóżek. Większość wróciła latem. Dwóch nie wróciło, a jeden wrócił tylko po to, żeby umrzeć u siebie. „Nikogo nie zabiłem”. Mówię to sobie co wieczór, od sześciu lat, i jeszcze ani razu nie zasnąłem.',
        [
          opt('Pamięta pan ich nazwiska?', 'kowal_b3_d', { tone: 'szczerosc' }),
          opt('Takie były czasy.', 'kowal_b3_zimno', { tone: 'nacisk', setsFlag: 'cold_kowal_3' }),
        ],
      ),
      say(
        'kowal_b3_d',
        'Narrator',
        'Recytuje je alfabetycznie, bez zająknienia, jak dziecko pacierz. Andrzejewska, Bąk, Bielawski, Cichoń. Przy każdym odkłada kostkę cukru. Tokarz, Wilk, Zaremba, Zieliński. „Trzydzieści dwa” – mówi i nieruchomieje. „Trzydzieści jeden. Przejęzyczyłem się”.',
        [
          opt('W pięści trzyma pan jeszcze jedną kostkę.', 'kowal_b3_kostka', { tone: 'szczerosc', setsFlag: 'bond_kowal_3' }),
          opt('Zieliński. Jak Maja Zielińska?', 'kowal_b3_zielinski', { tone: 'empatia', setsFlag: 'bond_kowal_3' }),
        ],
      ),
      say(
        'kowal_b3_kostka',
        'Kowal',
        'Trzymam. Zjem ją, jeśli pan pozwoli, i nie odpowiem. Są rzeczy, które zrobiłem źle z dobrego powodu. Wstydzę się ich bardziej niż tych, które zrobiłem po prostu źle, bo o tamtych przynajmniej wiem, co myśleć.',
        [opt('[Podaj mu szklankę wody.]', null)],
      ),
      say(
        'kowal_b3_zielinski',
        'Kowal',
        'Stanisław. Zecer. Ona nie wie. Przy każdym wywiadzie podaje mi rękę, a ja liczę sekundy, żeby nie cofnąć za wcześnie. Niech jej pan powie, zanim stchórzę drugi raz. Albo niech mi pan da jeden dzień. Nie. Proszę mi nie dawać dnia.',
        [opt('Powiem jej. Ale rękę proszę dalej podawać.', null)],
      ),
      say(
        'kowal_b3_zimno',
        'Kowal',
        'Nie, niech mi pan tego nie daje. Wszyscy mi to przynoszą, jak ciasto po pogrzebie. Czasy nie mają charakteru pisma, proszę pana. Ja mam.',
        [opt('[Zostaw go z cukrem.]', null)],
      ),
    ),
  },
  {
    id: 'bond_stage_kowal_4',
    stage: 4,
    title: 'Siódma wersja przemówienia',
    placeLabel: 'Stolik pod oknem w „Mozaice”, sobota przed wyborami',
    interiorId: inside('capital_kawiarnia'),
    x: -4,
    z: 2,
    requiresTestimony: 'cap_test_8',
    bondFlag: 'bond_kowal_4',
    startNodeId: 'kowal_b4_a',
    unlocks: 'Kowal zdobywa się na publiczne odczytanie listy. Możesz mu powiedzieć o Ninie.',
    nodes: graph(
      say(
        'kowal_b4_a',
        'Kowal',
        'Mam siedem wersji, wszystkie na serwetkach. Pierwsza: „Drodzy mieszkańcy”. Siódma: „Nazywam się Andrzej Kowal i zrobiłem coś, czego się nie odrobi”. Helena skreśliłaby „drodzy”. Twierdzi, że w tym mieście droga jest tylko obwodnica.',
        [
          opt('Proszę mi przeczytać siódmą. Na głos.', 'kowal_b4_czyta', { tone: 'szczerosc' }),
          opt('Zanim pan zacznie. Chodzi o Ninę.', 'kowal_b4_nina', {
            tone: 'empatia',
            requiresFlag: 'met_nina',
            hideWhenLocked: true,
          }),
          opt('A po co to komu? Ludzie chcą autobusów.', 'kowal_b4_zimno', { tone: 'nacisk', setsFlag: 'cold_kowal_4' }),
        ],
      ),
      say(
        'kowal_b4_nina',
        'Kowal',
        'Proszę nie zaczynać tego zdania, jeżeli nie umie go pan skończyć.',
        [
          opt('Nina żyje.', 'kowal_b4_zyje', { tone: 'szczerosc', setsFlag: 'kowal_knows_nina' }),
          opt('W najbliższy czwartek niech pan kupi dwie torebki.', 'kowal_b4_torebki', {
            tone: 'empatia',
            setsFlag: 'kowal_has_hope',
          }),
          opt('Ktoś ją dobrze wspomina. Tylko tyle.', 'kowal_b4_tylko', { tone: 'milczenie' }),
        ],
      ),
      say(
        'kowal_b4_zyje',
        'Narrator',
        'Kowal zdejmuje okulary, składa je, rozkłada i wkłada z powrotem. Kiedy się odzywa, pyta o coś, o co nie zapytałby żaden burmistrz: „Ma buty na zimę?”.',
        [opt('Ma. I gra. Jedną ręką, ale gra.', 'kowal_b4_reka')],
      ),
      say(
        'kowal_b4_reka',
        'Kowal',
        'Jedną. …To jest cała ręka, prawda? To jest bardzo dużo. Niech mi pan nie mówi, gdzie ona jest. Gdybym wiedział, już bym biegł, w kapciach, a za mną oni. Boże, i całe życie mierzyłem odległości, a nie zapytam o tę jedną.',
        [opt('Zapyta pan po niedzieli.', 'kowal_b4_czyta')],
      ),
      say(
        'kowal_b4_torebki',
        'Kowal',
        'Dwie. …Duże czy małe? Nie, proszę nie odpowiadać, wezmę duże. Rozumie pan, że muszę teraz dożyć czwartku? To bardzo nie w porę. Już się prawie pogodziłem, że nie muszę.',
        [opt('Musi pan. Kasztany stygną.', 'kowal_b4_czyta')],
      ),
      say(
        'kowal_b4_tylko',
        'Kowal',
        'Dobrze. Więcej nie zapytam. Patrzy pan w filiżankę, kiedy to mówi, a ja przez trzydzieści lat czytałem z teodolitu i wiem, kiedy ktoś odwraca lunetę. Dziękuję, że odwrócił ją pan delikatnie.',
        [opt('Proszę przeczytać siódmą.', 'kowal_b4_czyta')],
      ),
      say(
        'kowal_b4_czyta',
        'Narrator',
        'Czyta. W połowie drugiego zdania głos mu się rwie, więc zaczyna je od nowa, wolniej. Pani Lodzia odkłada ścierkę. Kiedy kończy, w kawiarni długo nie słychać nikogo, a na serwetce zostaje zielony odcisk kciuka.',
        [
          opt('Właśnie tak. Bez „drodzy”.', 'kowal_b4_koniec', { tone: 'szczerosc', setsFlag: 'bond_kowal_4' }),
          opt('[Złóż serwetkę i włóż mu do kieszeni na piersi.]', 'kowal_b4_koniec', { tone: 'milczenie', setsFlag: 'bond_kowal_4' }),
        ],
      ),
      say(
        'kowal_b4_koniec',
        'Kowal',
        'Jeżeli jutro zapomnę słów, proszę odkręcić gdzieś wodę. Przy szumie zawsze mówiłem prawdę, choć podsłuchiwała mnie połowa rur.',
        [opt('Będę stał z przodu.', null)],
      ),
      say(
        'kowal_b4_zimno',
        'Kowal',
        'Autobusów, tak. Trzydzieści jeden osób też chciało gdzieś dojechać. Zostawię sobie tę serwetkę na później. Mam pełną szufladę takich „na później”.',
        [opt('[Dopij kawę w ciszy.]', null)],
      ),
    ),
  },
];

const KOWAL_HUB: CapitalDialogueChoice[] = [
  topic('Kto panu grozi?', 'kowal_kto', undefined, 'cap_test_1'),
  topic('Podsłuch siedział w popielniczce.', 'kowal_t1', 'cap_test_1', 'cap_test_2'),
  topic('Radeckiego też ktoś podsłuchuje.', 'kowal_t2', 'cap_test_2', 'cap_test_3'),
  topic('Wiem, kto robi panu zdjęcia w parku.', 'kowal_t3', 'cap_test_3', 'cap_test_6'),
  topic('Dekret 47/81. Znalazłem pański egzemplarz.', 'kowal_t6', 'cap_test_6', 'cap_test_7'),
  topic('„Halit” płaci za pańskie plakaty. Za plakaty Radeckiego też.', 'kowal_t7', 'cap_test_7', 'cap_test_10'),
  topic('W noc wyborczą na obwodnicę wyjedzie solarka.', 'kowal_t10', 'cap_test_10'),
  invite('Porozmawiajmy przy wodzie. Bez protokołu.', 'kowal_b1_a', 'kowal', 1, 'cap_test_1'),
  invite('Jest czwartek. Mogę iść z panem?', 'kowal_b2_a', 'kowal', 2, 'cap_test_3'),
  invite('Zostańmy po zamknięciu. Chcę zrozumieć ten grudzień.', 'kowal_b3_a', 'kowal', 3, 'cap_test_6'),
  invite('Słyszałem, że pisze pan na serwetkach.', 'kowal_b4_a', 'kowal', 4, 'cap_test_8'),
  opt('Na mnie już czas.', null),
];

const KOWAL_BASE = graph(
  say(
    'kowal_start',
    'Kowal',
    'Zanim pan cokolwiek powie, proszę odkręcić kran. Do końca, ma szumieć. O, dziękuję. Andrzej Kowal, burmistrz, jeszcze przez sześć dni. Krówkę? Wyborcza, z moim nazwiskiem na papierku. Ciągnie się gorzej niż sesja rady.',
    [
      opt('Boi się pan własnego gabinetu?', 'kowal_boi'),
      opt('Po co burmistrzowi hydrolog?', 'kowal_hydrolog'),
      ...KOWAL_HUB,
    ],
  ),
  say(
    'kowal_start_znajomy',
    'Kowal',
    'A, to pan. Proszę siadać na tym krześle, to nie skrzypi, sprawdziłem wszystkie. Kran sam odkręcę. Jadł pan coś dzisiaj? Nie pytam jako burmistrz.',
    KOWAL_HUB,
  ),
  say(
    'kowal_start_bliski',
    'Kowal',
    'Niech pan patrzy: zakręcony. Rano postanowiłem, że będę mówił w suchym pokoju. Trochę mi się ręce trzęsą, ale herbata trzęsie się razem ze mną, więc z daleka wygląda to na pogodę.',
    KOWAL_HUB,
  ),
  say(
    'kowal_hydrolog',
    'Kowal',
    'Bo detektyw powie mi, kto kłamie, a ja muszę wiedzieć, co płynie. W sierpniu, w piwnicy wodociągów, znalazłem księgę z 1911 roku. Pod nami biegnie żyła, ta sama co u was w dolinie. Biała sól pamięta. Czarna zabiera. Dziadkowie zaznaczali na planie studnie, z których nie wolno pić, jeśli się kogoś kocha.',
    [opt('A miesiąc później przyszły listy.', 'kowal_hydrolog2'), opt('Moja dolina zapłaciła rzece imionami.', 'kowal_hydrolog3')],
  ),
  say(
    'kowal_hydrolog2',
    'Kowal',
    'Dwudziesty dzień września. Zdążyłem powiedzieć o księdze trzem osobom i ścianie. Ściany nie podejrzewam. Księgi już tu nie ma, przeniosłem ją z powrotem między rury, bo papier najlepiej chować tam, gdzie wszystkim kapie na głowę.',
    [opt('Kto był wśród tych trzech?', 'kowal_kto')],
  ),
  say(
    'kowal_hydrolog3',
    'Kowal',
    'Wiem. Czytałem pański raport, ten, którego gmina nie przyjęła. „Woda pobiera opłatę w imionach własnych”. Naczelnik dopisał na marginesie „urlop zdrowotny”, a ja dopisałem „sprowadzić natychmiast”.',
    [opt('Kto o tym wie poza panem?', 'kowal_hydrolog2')],
  ),
  say(
    'kowal_boi',
    'Kowal',
    'Gabinetu nie. We wtorek powiedziałem tu do pustych ścian, że zjadłbym szczawiową. W środę przyszedł list bez znaczka, a w nim jedno słowo: „Smacznego”. Wie pan, jak po czymś takim smakuje szczawiowa?',
    [opt('Co jeszcze przyszło?', 'kowal_listy'), opt('Kto na tym korzysta?', 'kowal_kto')],
  ),
  say(
    'kowal_listy',
    'Kowal',
    'Zdjęcia. Ja na ławce, ja w oknie, ja zawiązuję but. Na każdym czerwona kreska przez szyję, ołówkiem, przy linijce. Trzydzieści lat byłem geodetą i powiem panu tyle: kreśliła dobra ręka. Taka, której nie wolno się pomylić.',
    [opt('Kto na tym korzysta?', 'kowal_kto')],
  ),
  say(
    'kowal_kto',
    'Kowal',
    'Wszyscy mówią, że Radecki. Ma motyw, ludzi i odpowiednią twarz. Tyle że my z Wiktorem od jedenastu lat gramy w szachy listownie. Ani razu nie wygrałem i ani razu mi nie zagroził. Niech pan przeszuka ten pokój, a potem zajrzy do „Mozaiki”, do redaktor Zielińskiej. Ona wierzy tylko w to, co da się położyć na stole.',
    [opt('Zacznę od tego pokoju.', null), opt('Jeszcze jedno.', 'kowal_start_znajomy')],
  ),
  say(
    'kowal_t1',
    'Kowal',
    'Na krysztale białej soli? Czyli on słucha wody. A ja przez dwa miesiące odkręcałem krany, żeby go zagłuszyć… Równie dobrze mogłem mu śpiewać do ucha. Popielniczka to prezent od Heleny, z otwarcia teatru. Niech pan nie robi takiej miny. Prędzej uwierzę, że podsłuchuje mnie sama z siebie.',
    [opt('Ktoś musiał wiedzieć, że nigdy jej pan nie wyrzuci.', 'kowal_t1b'), opt('Sprawdzę sztab Radeckiego.', null)],
  ),
  say(
    'kowal_t1b',
    'Kowal',
    'To pół miasta. Ja nie umiem wyrzucać rzeczy. W tamtej szafie leży parasol człowieka, który był u mnie na skardze w siedemdziesiątym szóstym.',
    [opt('Wracajmy do reszty.', 'kowal_start_znajomy'), opt('Do zobaczenia.', null)],
  ),
  say(
    'kowal_t2',
    'Kowal',
    'Wiktora też? …Głupia rzecz, bo mi ulżyło. Siedzi człowiek w pojedynczej celi i nagle słyszy, że za ścianą ktoś kaszle. Proszę mu przekazać, że ruszam gońcem na f4. I żeby zajrzał do żyrandola.',
    [opt('Przekażę.', null), opt('Jeszcze jedno.', 'kowal_start_znajomy')],
  ),
  say(
    'kowal_t3',
    'Kowal',
    'Nie chcę nazwiska. Chcę wiedzieć jedno. Czy on robił te zdjęcia z nienawiści? To zawsze widać w kadrze. Nienawiść podchodzi za blisko.',
    [
      opt('Stał zawsze w tej samej odległości. Jakby nie chciał pana spłoszyć.', 'kowal_t3b'),
      opt('Jeszcze tego nie wiem.', null),
    ],
  ),
  say(
    'kowal_t3b',
    'Kowal',
    'Spłoszyć. Mnie. …To kto rysuje kreski? Bo to są dwie różne ręce, prawda? Jedna robi zdjęcie, druga robi z niego wyrok.',
    [opt('Dwie. Szukam tej drugiej.', null)],
  ),
  say(
    'kowal_t6',
    'Kowal',
    'Pod słupkiem osnowy, na osiedlu, tak? Zakopałem go tam, bo geodeta zawsze wróci do punktu. No to pan już wie, z kim rozmawia. Rozumiem, jeśli odda mi pan krówkę.',
    [
      opt('Zatrzymam ją. I chcę usłyszeć resztę od pana.', 'kowal_t6b'),
      opt('Ma pan na sumieniu trzydzieści jeden osób.', 'kowal_t6c'),
    ],
  ),
  say(
    'kowal_t6b',
    'Kowal',
    'To nie tutaj. Tutaj wisi portret, na którym jestem uczciwy. Niech pan przyjdzie do „Mozaiki”, po zamknięciu. Lodzia da nam cukier.',
    [opt('Przyjdę.', null)],
  ),
  say(
    'kowal_t6c',
    'Kowal',
    'Tak. Niech pan to powie jeszcze raz, spokojnie, normalnym głosem. Od sześciu lat czekam, żeby ktoś powiedział to głośno, a oni wszyscy pytają mnie o autobusy.',
    [opt('Trzydzieści jeden.', null)],
  ),
  say(
    'kowal_t7',
    'Kowal',
    'Czyli na niedzielnym plakacie uśmiecham się za ich pieniądze. Wygram ja: mają mój podpis. Wygra Wiktor: mają jego rachunki. A w noc wyborczą wleją nam do rur klarówkę z czarnej soli i w poniedziałek całe miasto podpisze koncesję, bo nikt nie będzie pamiętał, czemu miałby nie podpisać. Odwołam ten dekret. Pierwszego dnia, przed śniadaniem.',
    [opt('Wtedy pana zabiją.', 'kowal_t7b')],
  ),
  say(
    'kowal_t7b',
    'Kowal',
    'Helena mówi to samo, słowo w słowo. A ja jej odpowiadam, że kiedyś trzeba zapłacić. Niech pan tak nie patrzy. Mówię to bardzo spokojnie i to mnie samego niepokoi.',
    [opt('Mnie też.', null)],
  ),
  say(
    'kowal_t10',
    'Kowal',
    'Dwie solarki. Jedna po mnie, druga pod wodociągi. Wie pan, że sam podpisywałem na nie przetarg? Pomarańczowe, żeby było je widać z daleka. Mnie niech pan zostawi na koniec, najpierw woda. …Niech pan idzie na taras, do Heleny. Cokolwiek postanowicie, przyjdę i stanę tam, gdzie mi każecie. Raz w życiu niech ktoś inny wytyczy linię.',
    [opt('Proszę nie wsiadać do żadnego samochodu.', null)],
  ),
);

// ─────────────────────────────────────────────────────────────────────────────
//  MAJA ZIELIŃSKA
// ─────────────────────────────────────────────────────────────────────────────

const MAJA_STAGES: BondStage[] = [
  {
    id: 'bond_stage_maja_1',
    stage: 1,
    title: 'Pół filiżanki',
    placeLabel: 'Kawiarnia „Mozaika”, stolik pod oknem',
    interiorId: inside('capital_kawiarnia'),
    x: 4,
    z: 2,
    bondFlag: 'bond_maja_1',
    startNodeId: 'maja_b1_a',
    unlocks: 'Maja zaczyna dzielić się tropami, zanim je sprawdzi. U niej to szczyt zaufania.',
    nodes: graph(
      say(
        'maja_b1_a',
        'Narrator',
        'Dziewiąta wieczorem. Pani Lodzia wyciera tę samą szklankę od kwadransa i udaje, że nie słucha. Maja obraca na spodku filiżankę wypitą dokładnie do połowy. Obok stoją trzy takie same.',
        [opt('[Przysiądź się.]', 'maja_b1_b')],
      ),
      say(
        'maja_b1_b',
        'Maja',
        'No co. Patrzysz na te filiżanki jak na wodowskaz. Powiedz coś zawodowego, to mnie uspokoi.',
        [
          opt('Stan średni, tendencja stała. Od lat nikt nie dopija.', 'maja_b1_zart', { tone: 'humor' }),
          opt('Dlaczego zawsze zostawiasz połowę?', 'maja_b1_polowa', { tone: 'szczerosc' }),
          opt('Wróćmy do sprawy.', 'maja_b1_zimno', { tone: 'nacisk', setsFlag: 'cold_maja_1' }),
        ],
      ),
      say(
        'maja_b1_zart',
        'Maja',
        '„Od lat nikt nie dopija”. Kradnę. Pójdzie w niedzielnym, bez nazwiska, honorarium w ciastkach. …No dobrze. Trafiłeś przypadkiem, a ja nie umiem udawać, że nie trafiłeś.',
        [opt('Trafiłem w co?', 'maja_b1_polowa')],
      ),
      say(
        'maja_b1_polowa',
        'Maja',
        'Ojciec dzwonił z drukarni zawsze, kiedy byłam w połowie kawy. „Majka, spóźnię się, siądź beze mnie”. Dopijałam i siadałam. Potem przestał dzwonić, a ja jak idiotka do dziś zostawiam mu na to czas. Nie notuj.',
        [
          opt('Moja matka zostawiła kubek na środku stołu. Do dziś go nie ruszam.', 'maja_b1_kubek', { tone: 'szczerosc', setsFlag: 'bond_maja_1' }),
          opt('[Zamów kawę. Wypij swoją do połowy i odstaw obok jej.]', 'maja_b1_kawa', { tone: 'milczenie', setsFlag: 'bond_maja_1' }),
          opt('Powinnaś z kimś o tym porozmawiać.', 'maja_b1_ktos', { tone: 'nacisk', setsFlag: 'cold_maja_1' }),
        ],
      ),
      say(
        'maja_b1_kubek',
        'Maja',
        'Czyli jest nas dwoje durniów pilnujących naczyń. …Jak miała na imię? Zofia. Ładnie. Powiedz jeszcze raz, tylko głośniej, bo mówisz to tak, jakby ci zaraz miał ktoś to imię zabrać.',
        [opt('Zofia.', 'maja_b1_koniec')],
      ),
      say(
        'maja_b1_kawa',
        'Maja',
        'Hydro. To była pierwsza prawdziwa kawa w tym miesiącu, ta spod lady, i ty jej właśnie nie dopiłeś. Lodzia ci nigdy nie wybaczy. …Ja ci zapamiętam. To gorsze.',
        [opt('Wytrzymam.', 'maja_b1_koniec')],
      ),
      say(
        'maja_b1_koniec',
        'Maja',
        'Dobra, dość. Tytuł na jutro: „Redaktorka wzrusza się w lokalu gastronomicznym”. Idź już, zanim powiem coś jeszcze. Jutro o tej samej porze? Pytam służbowo.',
        [opt('Służbowo przyjdę.', null)],
      ),
      say(
        'maja_b1_ktos',
        'Maja',
        'Z kimś. Genialne. Lodziu, jest tu ktoś? Nie ma nikogo. Do jutra, Hydro.',
        [opt('[Zapłać za jej kawy i wyjdź.]', null)],
      ),
      say(
        'maja_b1_zimno',
        'Maja',
        'Jasne. Sprawa. Czterdzieści znaków w wierszu, żadnych przymiotników. Wiesz, że sprawa nie ucieknie? To ludzie uciekają.',
        [opt('[Otwórz notatnik.]', 'maja_start')],
      ),
    ),
  },
  {
    id: 'bond_stage_maja_2',
    stage: 2,
    title: 'Koperty bez nadawcy',
    placeLabel: 'Kawiarnia „Mozaika”, wieczór bez prądu',
    interiorId: inside('capital_kawiarnia'),
    x: 4,
    z: 2,
    requiresTestimony: 'cap_test_2',
    bondFlag: 'bond_maja_2',
    startNodeId: 'maja_b2_a',
    unlocks: 'Maja oddaje koperty ze zdjęciami z parku. Bez nich nie znajdziesz Sowy.',
    nodes: graph(
      say(
        'maja_b2_a',
        'Narrator',
        'Stopień zasilania dwudziesty, czyli ciemno. Krzesła stoją na stolikach nogami do góry, deszcz bębni w markizę. Maja zapala świecę wetkniętą w butelkę po syropie i przestawia ją trzy razy, chociaż za pierwszym stała dobrze.',
        [opt('Mów.', 'maja_b2_b')],
      ),
      say(
        'maja_b2_b',
        'Maja',
        'Będzie mi łatwiej, jak będziesz trochę mniej miły niż zwykle. Od września dostaję koperty. Bez nadawcy. W środku Kowal na ławce, Kowal w oknie, czerwona kreska. Kiedy siadłeś tu pierwszy raz i zapytałeś, czy coś mam, one leżały w tej torbie. Powiedziałam, że nie.',
        [
          opt('Jestem zły. I chcę usłyszeć dlaczego.', 'maja_b2_c', { tone: 'szczerosc' }),
          opt('Nic się nie stało.', 'maja_b2_nic', { tone: 'empatia' }),
          opt('Dziennikarka. Czego się spodziewałem.', 'maja_b2_zimno', { tone: 'nacisk', setsFlag: 'cold_maja_2' }),
        ],
      ),
      say(
        'maja_b2_nic',
        'Maja',
        'Stało się. Nie zabieraj mi tego, dobrze? Jak ktoś mówi „nic się nie stało”, to znaczy, że zapisał sobie z tyłu głowy. Zapisz z przodu.',
        [opt('Dobrze. Zabolało. Dlaczego?', 'maja_b2_c')],
      ),
      say(
        'maja_b2_c',
        'Maja',
        'Bo kiedy ostatnio zaufałam komuś ze źródłem, źródło wyleciało z pracy, a ja dostałam nagrodę kwartału. Długopis z grawerem. Piszę nim listy zakupów. I bo… cholera. Bo polubiłam, jak pytasz. Bałam się, że przestaniesz.',
        [
          opt('Nie przestanę. Ale od dziś wszystko kładziemy na stół.', 'maja_b2_d', { tone: 'szczerosc', setsFlag: 'bond_maja_2' }),
          opt('[Wyjmij z kieszeni pluskwę i połóż obok świecy.] Twoja kolej.', 'maja_b2_d', { tone: 'milczenie', setsFlag: 'bond_maja_2' }),
        ],
      ),
      say(
        'maja_b2_d',
        'Maja',
        'No to na stół. Odwróć je. Stempel zakładu Foto-Długa, a pod nim daty. Same czwartki. Kto śledzi człowieka wyłącznie w czwartki, Hydro? Mordercy mają elastyczny grafik.',
        [opt('Ktoś, kto na coś czeka. Tak jak Kowal.', 'maja_b2_e')],
      ),
      say(
        'maja_b2_e',
        'Maja',
        'Zimno mi się od tego zdania zrobiło, a mam dwa swetry. Zostaw świecę. Posiedźmy, aż włączą prąd. Możemy nic nie mówić, tylko proszę, nie rób tego troskliwie.',
        [opt('[Siedź najmniej troskliwie, jak umiesz.]', null)],
      ),
      say(
        'maja_b2_zimno',
        'Maja',
        'O. Jednak umiesz. Prosiłam, żebyś był mniej miły, i mam. Koperty leżą na stole, weź je. Ja pójdę sprawdzić, czy nie pada w środku.',
        [opt('[Weź koperty.]', null)],
      ),
    ),
  },
  {
    id: 'bond_stage_maja_3',
    stage: 3,
    title: 'Rękawice o trzy numery za duże',
    placeLabel: 'Staw w Parku Miejskim, szósta rano',
    x: 7170,
    z: -1700,
    requiresTestimony: 'cap_test_4',
    bondFlag: 'bond_maja_3',
    startNodeId: 'maja_b3_a',
    unlocks: 'Maja prosi Cię o obietnicę. Będzie z niej rozliczać.',
    nodes: graph(
      say(
        'maja_b3_a',
        'Narrator',
        'Szósta rano, staw paruje. Maja stoi nad wodą w skórzanych rękawicach o trzy numery za dużych i karmi kaczki bułką, która miała być waszym śniadaniem.',
        [opt('Zostało coś dla ludzi?', 'maja_b3_b')],
      ),
      say(
        'maja_b3_b',
        'Maja',
        'Dupka. Masz. …Nina Kowal żyje. Wiesz, co zrobiłam, jak mi powiedziałeś? Poszłam do budki i zadzwoniłam do mieszkania ojca. Od czterech lat mieszka tam hydraulik. Mówię: „Przepraszam, pomyłka”. A on: „Nic nie szkodzi. Pani dzwoni co roku”.',
        [
          opt('[Stań tak blisko, żeby wasze rękawy się stykały.]', 'maja_b3_c', { tone: 'milczenie' }),
          opt('Czyje to rękawice?', 'maja_b3_c', { tone: 'szczerosc' }),
        ],
      ),
      say(
        'maja_b3_c',
        'Maja',
        'Ojciec wrócił w nich z internowania. Nie jego, w środku jest wytłoczony numer, służbowy. Pytałam. Machnął ręką: „Jeden człowiek pożyczył”. W lutym osiemdziesiątego trzeciego umarł, na płuca. Od tamtej pory szukam faceta od rękawic i nie wiem, czy chcę mu podziękować, czy dać w zęby.',
        [opt('Znajdziemy go. Wtedy zdecydujesz.', 'maja_b3_d')],
      ),
      say(
        'maja_b3_d',
        'Maja',
        'Hydro. Dłubiesz w papierach z osiemdziesiątego pierwszego. Jeżeli trafisz tam na mojego ojca, na coś, od czego mi się wszystko przestawi… powiesz mi czy będziesz mnie chronił?',
        [
          opt('Powiem. Tobie pierwszej i patrząc na ciebie.', 'maja_b3_e', { tone: 'szczerosc', setsFlag: 'bond_maja_3' }),
          opt('Powiem. A potem nigdzie nie pójdę.', 'maja_b3_f', { tone: 'empatia', setsFlag: 'bond_maja_3' }),
          opt('Zależy, co znajdę.', 'maja_b3_zimno', { tone: 'nacisk', setsFlag: 'cold_maja_3' }),
        ],
      ),
      say(
        'maja_b3_e',
        'Maja',
        'Dobrze. To była poprawna odpowiedź, a zadałam ją już trzem mężczyznom. Jeden powiedział „oczywiście, kochanie”. Kaczki go nie lubiły.',
        [opt('Mnie lubią?', 'maja_b3_g')],
      ),
      say(
        'maja_b3_f',
        'Maja',
        '…Ej. O szóstej rano nie mówi się takich rzeczy. Człowiek nie ma jeszcze założonej twarzy.',
        [opt('Masz szron na rzęsach. Maskuje.', 'maja_b3_g')],
      ),
      say(
        'maja_b3_g',
        'Maja',
        'Jedna rękawica dla ciebie, druga dla mnie. Nie, nie dyskutuj, masz sine palce, a ja potrzebuję cię z palcami, do przewracania akt. Oddasz, jak będzie ciepło.',
        [opt('Czyli w kwietniu.', null)],
      ),
      say(
        'maja_b3_zimno',
        'Maja',
        'Uczciwie. Nie tego chciałam, ale uczciwie. Bułka się skończyła, kaczki idą do domu. My też.',
        [opt('[Odprowadź ją w milczeniu do alei.]', null)],
      ),
    ),
  },
  {
    id: 'bond_stage_maja_4',
    stage: 4,
    title: 'Pozycja siedemnasta',
    placeLabel: 'Zecernia „Kuriera”, druga w nocy',
    interiorId: inside('capital_redakcja'),
    x: -5,
    z: -3,
    requiresTestimony: 'cap_test_8',
    bondFlag: 'bond_maja_4',
    startNodeId: 'maja_b4_a',
    unlocks: 'Maja składa nazwiska ojcowską czcionką. Otwiera się droga do wspólnego finału „Mozaika”.',
    nodes: graph(
      say(
        'maja_b4_a',
        'Maja',
        'Nie siadasz. Zawsze siadasz, zanim zdejmiesz czapkę, a teraz stoisz jak listonosz. Co znalazłeś?',
        [
          opt('Usiądź, proszę. Twój ojciec jest na liście. Pozycja siedemnasta.', 'maja_b4_b', { tone: 'szczerosc', setsFlag: 'maja_told_father' }),
          opt('Nic pewnego. Idź spać.', 'maja_b4_klamstwo', { tone: 'nacisk', setsFlag: 'maja_hid_father' }),
        ],
      ),
      say(
        'maja_b4_b',
        'Maja',
        'Siedemnasta. No jasne. Za ulotki. Nosił je w pudełku po butach, myślał, że nie wiem.',
        [opt('Nie za ulotki. Za trzy hektary przy czternastym kilometrze. Odmówił sprzedaży.', 'maja_b4_c')],
      ),
      say(
        'maja_b4_c',
        'Maja',
        'Za pole. …Tam nic nie było, Hydro. Pokrzywy, studnia ze słoną wodą i jedna jabłoń. Ja o nim sześć tekstów napisałam. „Zecer wolności”. A jego zamknęli, bo nie chciał oddać jabłoni. Wiesz, co jest głupie? Teraz lubię go jeszcze bardziej.',
        [opt('Oni nie chcieli jabłoni. Pod tą studnią biegnie czarna żyła.', 'maja_b4_studnia')],
      ),
      say(
        'maja_b4_studnia',
        'Maja',
        'Nie dawał mi z niej pić. Myślałam, że brudna. Mówił: „Majka, kto się z tego napije, ten zapomni drogę do domu”. Dziecku się tak mówi, żeby nie wpadło. A on mi po prostu powiedział prawdę, a ja się obraziłam o oranżadę.',
        [opt('[Poczekaj.]', 'maja_b4_d')],
      ),
      say(
        'maja_b4_d',
        'Narrator',
        'Maja wstaje i podchodzi do kaszty. Wybiera czcionki po jednej, bez patrzenia, jak ktoś, kto chodzi po ciemku we własnym domu. Z. I. E. L. Litera „ń” leży w osobnym pudełku po zapałkach. Ojciec chował ją oddzielnie, żeby się nie zgubiła.',
        [
          opt('[Podawaj jej odstępy. O nic nie pytaj.]', 'maja_b4_e', { tone: 'milczenie', setsFlag: 'bond_maja_4' }),
          opt('Nie musisz tego drukować. Nikt cię z tego nie rozliczy.', 'maja_b4_f', { tone: 'empatia', setsFlag: 'bond_maja_4' }),
        ],
      ),
      say(
        'maja_b4_e',
        'Maja',
        'Kowal podpisał. Wiem. Od lat przy powitaniu liczy pod nosem, myślałam, że to nerwica. Jutro będę wściekła, zawodowo, na trzy szpalty. Dzisiaj potrzymaj wierszownik, bo mi drżą ręce i robią się literówki. On by mi literówek nie darował.',
        [opt('Trzymam.', 'maja_b4_g')],
      ),
      say(
        'maja_b4_f',
        'Maja',
        'Wiem, że nie muszę. On też nie musiał. Podpisałby, zjadłby kolację i dzisiaj by narzekał na moją kawę. Trzy hektary pokrzyw, Hydro. Najdroższe „nie” w tym województwie. Wydrukuję mu je największym stopniem, jaki mamy.',
        [opt('Pomogę ci składać.', 'maja_b4_g')],
      ),
      say(
        'maja_b4_g',
        'Narrator',
        'Kiedy za oknem przejeżdża pierwszy tramwaj, na płycie stoi trzydzieści jeden nazwisk, a wy macie farbę na dłoniach, na mankietach i, niewyjaśnionym sposobem, na uszach. Maja opiera się o kasztę i patrzy na Ciebie o chwilę dłużej, niż wymaga tego korekta.',
        [
          opt('[Weź ją za rękę. Farba i tak nie zejdzie do środy.]', 'maja_b4_reka', { tone: 'empatia', setsFlag: 'maja_close' }),
          opt('Dobrze mieć w tym mieście przyjaciela.', 'maja_b4_przyjaciel', { tone: 'szczerosc', setsFlag: 'maja_friend' }),
        ],
      ),
      say(
        'maja_b4_reka',
        'Maja',
        'Tytułu nie będzie. …Popatrz na stół. Dopiłam. Całą. Nawet nie zauważyłam kiedy.',
        [opt('[Nic nie mów. Zostań.]', null)],
      ),
      say(
        'maja_b4_przyjaciel',
        'Maja',
        'Dobrze. I nie waż się tego odwoływać, mam to na piśmie, odbite na twoim czole. …Popatrz na stół. Dopiłam kawę. Całą. Zadzwoń kiedyś w połowie następnej, dobrze? Żeby nie było pusto.',
        [opt('Zadzwonię. Spóźnię się, siądź beze mnie.', null)],
      ),
      say(
        'maja_b4_klamstwo',
        'Maja',
        'Trzymasz rękę na kieszeni, jakby ci ta kartka miała uciec. Obiecałeś mi coś nad stawem. …Dobrze. Pójdę spać. Jak kieszeń zrobi się za ciężka, wiesz, gdzie jestem.',
        [
          opt('Zaczekaj. Skłamałem. Pozycja siedemnasta to twój ojciec.', 'maja_b4_b', { tone: 'szczerosc', setsFlag: 'maja_told_father' }),
          opt('[Pozwól jej wyjść.]', null),
        ],
      ),
    ),
  },
];

const MAJA_HUB: CapitalDialogueChoice[] = [
  topic('Kto szpieguje Kowala?', 'maja_t0', undefined, 'cap_test_1'),
  topic('Znalazłem pluskwę. Na kryształku soli.', 'maja_t1', 'cap_test_1', 'cap_test_2'),
  topic('Ktoś podsłuchuje obu kandydatów naraz.', 'maja_t2', 'cap_test_2', 'cap_test_3'),
  topic('Człowiek z parku to Kamil Brzeziński.', 'maja_t3', 'cap_test_3', 'cap_test_4'),
  topic('Nina Kowal żyje.', 'maja_t4', 'cap_test_4', 'cap_test_6'),
  topic('Co wiesz o spółce „Halit”?', 'maja_t6', 'cap_test_6', 'cap_test_7'),
  topic('W niedzielę chcą zatruć wodociągi niepamięcią.', 'maja_t7', 'cap_test_7', 'cap_test_9'),
  topic('Kreski rysowała Helena Morawska.', 'maja_t9', 'cap_test_9'),
  invite('Skończmy na dziś ze sprawą. Kawa?', 'maja_b1_a', 'maja', 1),
  invite('Miałaś mi coś powiedzieć.', 'maja_b2_a', 'maja', 2, 'cap_test_2'),
  invite('Przejdźmy się nad staw.', 'maja_b3_a', 'maja', 3, 'cap_test_4'),
  invite('Musimy porozmawiać. Nie tutaj, w zecerni.', 'maja_b4_a', 'maja', 4, 'cap_test_8'),
  opt('Do jutra.', null),
];

const MAJA_BASE = graph(
  say(
    'maja_start',
    'Maja',
    'Siadaj, to miejsce jest zajęte, ale przez ciebie. Maja Zielińska, „Kurier”, dział: zobaczymy, co puści cenzor. Delegacja z doliny, sól na butach, pyta o burmistrza. W tym mieście nawet gołębie składają meldunki. Masz jedno zdanie, żeby mnie zainteresować. Jak będzie w nim imiesłów, stawiasz ciastko.',
    MAJA_HUB,
  ),
  say(
    'maja_start_znajoma',
    'Maja',
    'Hydro! Lodzia, dla niego to samo, tylko cieplejsze. Zajęłam ci krzesło torbą, płaszczem i groźbą. Co przyniosłeś? Widzę po minie, że coś, od czego nie będę spała.',
    MAJA_HUB,
  ),
  say(
    'maja_start_bliska',
    'Maja',
    'Jesteś. …Nie, nic, tak tylko mówię. Jakoś łatwiej się pisze, kiedy wiem, że zaraz trzaśniesz drzwiami i Lodzia na ciebie nakrzyczy.',
    MAJA_HUB,
  ),
  say(
    'maja_t0',
    'Maja',
    'Tytuł roboczy: „Komisarz i jego uszy”. Radecki ma furgonetkę, ludzi i charakter. Wszystko się zgadza. A ja nie cierpię, kiedy wszystko się zgadza, bo to znaczy, że ktoś to przede mną redagował. Zacznij od gabinetu. I od popielniczek. Faceci chowają rzeczy tam, gdzie sami strzepują.',
    [opt('A kobiety?', 'maja_t0b'), opt('Sprawdzę popielniczki.', null)],
  ),
  say(
    'maja_t0b',
    'Maja',
    'Kobiety chowają na widoku i pytają, czy nie widziałeś. Zapamiętaj to, przyda ci się w życiu.',
    [opt('Zapamiętam.', 'maja_start_znajoma')],
  ),
  say(
    'maja_t1',
    'Maja',
    'Sól? Taka od was, z doliny? U nas na wsi babcia sypała ją na próg, żeby dom pamiętał, kto do niego należy. Myślałam, że to folklor. A to jest, kurczę, elektronika. Idź z tym do Radeckiego, zanim zdąży się przygotować. I nie głaszcz psa. Pies jest po to, żebyś go pogłaskał i stracił czujność.',
    [opt('Pójdę prosto do niego.', null), opt('Jeszcze chwila.', 'maja_start_znajoma')],
  ),
  say(
    'maja_t2',
    'Maja',
    'Obu? Czyli mój piękny tytuł idzie do kosza. „Kessler, Wien”… Zachodnie części kosztują tyle co mieszkanie. To nie jest partia ani milicja, ich by nie było stać na porządny lut. To ktoś, kto chce wiedzieć wszystko i nie chce, żeby któryś wygrał. …Hydro? Wpadnij wieczorem. Muszę ci się do czegoś przyznać.',
    [opt('Wpadnę.', null), opt('Teraz też mam chwilę.', 'maja_start_znajoma')],
  ),
  say(
    'maja_t3',
    'Maja',
    'Sowa. Znam go. To znaczy, znałam: przynosił mi pączki, jak robiłam reportaż o nocnych zmianach. Nie wierzę, że sprzedaje człowieka na zdjęciach, on przepraszał telefon, kiedy odkładał za głośno. Nie strasz go. Usiądź i zamknij buzię. Wiem, że to rada od osoby, która sama nigdy tego nie zrobiła.',
    [opt('Usiądę i zamknę buzię.', null)],
  ),
  say(
    'maja_t4',
    'Maja',
    'Żyje. I ma zdjęcia. Czyli to były… Boże, czyli on tam siedział z tymi kasztanami, a ona na niego patrzyła, tylko o tydzień później. To jest najlepszy tekst mojego życia i nie napiszę ani słowa. Sprawdź, czy mam gorączkę.',
    [opt('Masz tylko serce.', 'maja_t4b'), opt('Kto wjechał w tamtą wołgę?', 'maja_t4c')],
  ),
  say(
    'maja_t4b',
    'Maja',
    'Proszę tego nie rozgłaszać. Mam reputację, pracowałam na nią przy obiedzie w stołówce komitetu.',
    [opt('Twoja tajemnica jest bezpieczna.', 'maja_start_znajoma')],
  ),
  say(
    'maja_t4c',
    'Maja',
    'Wrak musiał gdzieś trafić. Służbowych wołg się nie złomuje, służbowe wołgi się „remontuje”. A w tym mieście remontuje jeden człowiek i rozmawia przy tym z żoną. Idź do Bogdana.',
    [opt('Idę.', null)],
  ),
  say(
    'maja_t6',
    'Maja',
    'Firma polonijna, siedziba w Vaduz, prezes o nazwisku, którego nikt nie widział na żywej osobie. Sypią nam drogi i fundują przedszkolom kredki. Trzy razy o nich pisałam i trzy razy zecernia „zgubiła” skład. Aha, i mają stary adres telegraficzny. „Obiekt 04”. Mówi ci to coś? …Rany, zbladłeś.',
    [opt('Oni płukali mojemu bratu pamięć.', 'maja_t6b')],
  ),
  say(
    'maja_t6b',
    'Maja',
    'To już nie jest tylko mój temat. Dobra. Szukaj w Hucie Solnej, przy samych wodociągach. Zawsze mnie dziwiło, że stoją tak blisko. Ja przetrząsnę nasze archiwum, dwie szuflady, których się bałam. Hydro? Jak miał na imię twój brat?',
    [opt('Tomasz.', 'maja_t6c')],
  ),
  say(
    'maja_t6c',
    'Maja',
    'Tomasz. Zapisane. Teraz pamięta go o jedną osobę więcej, niech się wypchają tą swoją solą.',
    [opt('[Skiń głową.]', null)],
  ),
  say(
    'maja_t7',
    'Maja',
    'Czekaj. W niedzielę o jedenastej wieczorem ludzie zrobią sobie herbatę do wyników i rano nie będą pamiętać, na co głosowali. Ani kto zniknął w osiemdziesiątym pierwszym. Ani, że dzwonią co roku do hydraulika. …Wiesz, że przez sekundę pomyślałam, że to by była ulga? Jedną sekundę. Nie mów nikomu.',
    [opt('Też to pomyślałem. O matce.', 'maja_t7b')],
  ),
  say(
    'maja_t7b',
    'Maja',
    'No to mamy ich. Bo skoro my dwoje, z takim bagażem, wolimy pamiętać, to całe miasto też może się przemęczyć. Zapisz to, bo ja jestem za bardzo przejęta.',
    [opt('Zapisałem.', null)],
  ),
  say(
    'maja_t9',
    'Maja',
    'Helena. Ta Helena, która mi w osiemdziesiątym trzecim przysłała na pogrzeb wieniec bez szarfy, żebym nie musiała nikomu dziękować. …To koperty były od niej. Chciała, żebym to ja go zniszczyła. Wybrała mnie, bo jestem dobra. Nie wiem, czy mam się popłakać, czy dopisać to do życiorysu.',
    [opt('Idę do niej. Chcesz być przy tym?', 'maja_t9b')],
  ),
  say(
    'maja_t9b',
    'Maja',
    'Nie. Ja jej wykrzyczę, a ty ją wysłuchasz. To drugie jest potrzebniejsze. Potem mi opowiesz, a ja wykrzyczę tobie.',
    [opt('Umowa stoi.', null)],
  ),
);

// ─────────────────────────────────────────────────────────────────────────────
//  DR HELENA MORAWSKA
// ─────────────────────────────────────────────────────────────────────────────

const HELENA_STAGES: BondStage[] = [
  {
    id: 'bond_stage_helena_1',
    stage: 1,
    title: 'Czwarta filiżanka',
    placeLabel: 'Taras Ratusza',
    x: 6526,
    z: -2553,
    requiresTestimony: 'cap_test_1',
    bondFlag: 'bond_helena_1',
    startNodeId: 'helena_b1_a',
    unlocks: 'Helena zaczyna parzyć Ci herbatę bez pytania. Taką, jaką lubisz.',
    nodes: graph(
      say(
        'helena_b1_a',
        'Narrator',
        'Taras Ratusza, wiatr od torów. Helena Morawska rozstawia na balustradzie cztery filiżanki, co do milimetra w jednej linii. Jesteście tu we dwoje.',
        [opt('[Podejdź.]', 'helena_b1_b')],
      ),
      say(
        'helena_b1_b',
        'Helena',
        'Pierwsza pańska. Druga moja. Trzecia Andrzeja, on przychodzi, kiedy wystygnie, bo lubi tylko taką. O czwartą pan nie zapyta, bo jest pan dobrze wychowany, a potem będzie pan o niej myślał do wieczora.',
        [
          opt('[Nie pytaj. Nalej także do czwartej.]', 'helena_b1_nalej', { tone: 'milczenie', setsFlag: 'bond_helena_1' }),
          opt('Dla kogo jest czwarta?', 'helena_b1_dlakogo', { tone: 'szczerosc' }),
          opt('Nie mam czasu na zagadki.', 'helena_b1_zimno', { tone: 'nacisk', setsFlag: 'cold_helena_1' }),
        ],
      ),
      say(
        'helena_b1_nalej',
        'Helena',
        'Do dwóch trzecich. Ona nie znosiła pełnych. …Skąd pan wiedział?',
        [opt('Nie wiedziałem. Lałem tak, żeby wiatr nie rozlał.', 'helena_b1_rozsadek')],
      ),
      say(
        'helena_b1_rozsadek',
        'Helena',
        'Rozsądny powód. Większość czułości to są po prostu rozsądne powody. Proszę pić, dopóki ciepłe, i nie zauważać, że mam mokre oczy. To wiatr. Punkt drugi: naprawdę wieje.',
        [opt('Wieje.', null)],
      ),
      say(
        'helena_b1_dlakogo',
        'Helena',
        'Dla chrześniaczki, która się spóźnia. Trzy lata to jest jeszcze spóźnienie. Po siedmiu sąd używa innego słowa. Zostały mi cztery i nie zamierzam ich zmarnować na puste nakrycie.',
        [
          opt('Poczekam z panią, aż wystygnie.', 'helena_b1_poczekam', { tone: 'empatia', setsFlag: 'bond_helena_1' }),
          opt('Dlaczego przestaliście szukać?', 'helena_b1_szukac', { tone: 'nacisk', setsFlag: 'cold_helena_1' }),
        ],
      ),
      say(
        'helena_b1_poczekam',
        'Helena',
        'To potrwa jedenaście minut przy tym wietrze. Zmierzyłam. Proszę stanąć od północnej strony, wtedy trzynaście.',
        [opt('[Stań od północnej strony.]', null)],
      ),
      say(
        'helena_b1_szukac',
        'Helena',
        'Bo tak napisała. Czarno na białym, na maszynie. Dolać panu? Nie? W takim razie to wszystko na dziś.',
        [opt('[Odstaw filiżankę.]', null)],
      ),
      say(
        'helena_b1_zimno',
        'Helena',
        'Naturalnie. Czas to jedyna rzecz, której w tym budynku nikt nie kradnie, bo nikt nie wie, gdzie leży. Drzwi są za panem.',
        [opt('[Wyjdź z tarasu.]', null)],
      ),
    ),
  },
  {
    id: 'bond_stage_helena_2',
    stage: 2,
    title: 'Jedna para kaloszy',
    placeLabel: 'Kawiarnia „Mozaika”, stolik przy mozaice',
    interiorId: inside('capital_kawiarnia'),
    x: 0,
    z: -4,
    requiresTestimony: 'cap_test_2',
    bondFlag: 'bond_helena_2',
    startNodeId: 'helena_b2_a',
    unlocks: 'Helena zadaje Ci pytanie o lód. Będzie pamiętać Twoją odpowiedź w noc wyborczą.',
    nodes: graph(
      say(
        'helena_b2_a',
        'Helena',
        'Ta niebieska skorupa w rogu to mój talerz. Rok pięćdziesiąty pierwszy, plac w gruzach po kolana. Mieliśmy z Andrzejem jedną parę kaloszy. Jego rozmiar. On nosił cegły do południa, ja od południa. Kto nie miał kaloszy, siedział na skrzyni i czytał drugiemu na głos. Tak przeczytaliśmy „Lalkę”.',
        [
          opt('Kochała go pani?', 'helena_b2_kochala', { tone: 'szczerosc' }),
          opt('A kto doczytał „Lalkę” do końca?', 'helena_b2_lalka', { tone: 'humor' }),
          opt('To urocze. Co z podsłuchem?', 'helena_b2_zimno', { tone: 'nacisk', setsFlag: 'cold_helena_2' }),
        ],
      ),
      say(
        'helena_b2_kochala',
        'Helena',
        'Jakie niedbałe pytanie. …Kochałam to miasto w jego kaloszach. Proszę to sobie rozebrać w domu, na spokojnie, na części pierwsze.',
        [opt('Rozbiorę.', 'helena_b2_lod')],
      ),
      say(
        'helena_b2_lalka',
        'Helena',
        'On. I zdradził mi zakończenie, na rusztowaniu, z ustami pełnymi chleba. Nie odzywałam się tydzień. Do dziś sądzi, że miałam anginę.',
        [opt('Nigdy mu pani nie powiedziała?', 'helena_b2_lod')],
      ),
      say(
        'helena_b2_lod',
        'Helena',
        'Są rzeczy, które się nosi za kogoś. Teraz ja zapytam. Ktoś bliski idzie po lodzie. Pan słyszy, że lód pracuje, on nie. Krzyknie pan? Stanie wtedy w miejscu i się obejrzy, a stać w miejscu na takim lodzie nie wolno. Co pan robi?',
        [
          opt('Wchodzę na lód za nim.', 'helena_b2_wejde', { tone: 'empatia', setsFlag: 'bond_helena_2' }),
          opt('Mówię mu, co słyszę. Niech sam wybierze.', 'helena_b2_powiem', { tone: 'szczerosc', setsFlag: 'bond_helena_2' }),
          opt('Rozbijam lód przy brzegu, żeby zawrócił.', 'helena_b2_rozbije', { tone: 'nacisk', setsFlag: 'bond_helena_2' }),
        ],
      ),
      say(
        'helena_b2_wejde',
        'Helena',
        'To utoną dwie osoby. Ale jedna z nich nie będzie sama. Andrzej odpowiedziałby słowo w słowo tak samo. Dlatego, proszę pana, ktoś zawsze musi zostać na brzegu i być niesympatyczny.',
        [opt('Na brzegu też bywa zimno.', null)],
      ),
      say(
        'helena_b2_powiem',
        'Helena',
        'Ufa pan ludziom. To miłe. Ja też im ufam, tylko wolę wcześniej zmierzyć grubość lodu, a potem i tak nie śpię.',
        [opt('Kiedy pani ostatnio spała?', null)],
      ),
      say(
        'helena_b2_rozbije',
        'Narrator',
        'Helena odstawia filiżankę tak cicho, że to cisza zwraca uwagę. „To byłoby bardzo okrutne” – mówi po chwili. „Zimna woda po kolana, wstyd przed całym miastem i żywy człowiek na brzegu. Proszę tej odpowiedzi nikomu nie powtarzać”.',
        [opt('[Zapamiętaj jej twarz.]', null)],
      ),
      say(
        'helena_b2_zimno',
        'Helena',
        'Słusznie. Punkt pierwszy: pluskwa jest zachodnia. Punkt drugi: skończyłam. Kiedy pan zmarnuje czterdzieści lat na jedno miasto, opowie mi pan o tym, a ja też spojrzę na zegarek.',
        [opt('[Zapłać za obie herbaty.]', null)],
      ),
    ),
  },
  {
    id: 'bond_stage_helena_3',
    stage: 3,
    title: 'Wiedeń, peron drugi',
    placeLabel: 'Ławka w Alei Kasztanowej, zmierzch',
    x: 7127,
    z: -1710,
    requiresTestimony: 'cap_test_6',
    bondFlag: 'bond_helena_3',
    startNodeId: 'helena_b3_a',
    unlocks: 'Helena przyznaje, że raz skłamała. Dowiadujesz się o Emilu, który naprawiał radia.',
    nodes: graph(
      say(
        'helena_b3_a',
        'Narrator',
        'Helena schodzi po trzech stopniach alei, przed każdym zatrzymując się na ułamek sekundy, jakby lewa noga pytała, co to jest schodek. „Reumatyzm” – mówi, zanim zdążysz spojrzeć. Siada i wygładza rękawiczki na kolanie.',
        [opt('Pani zaprojektowała ten park?', 'helena_b3_b')],
      ),
      say(
        'helena_b3_b',
        'Helena',
        'W pociągu z Wiednia. W siedemdziesiątym czwartym miałam tam stypendium. Był też ktoś, kto naprawiał radia i grał na altówce, w tej kolejności ważności. Emil. Prosił, żebym została. A ja miałam powrotny bilet i walizkę planów, na których jeszcze nie było drzew.',
        [
          opt('Żałuje pani?', 'helena_b3_zaluje', { tone: 'empatia' }),
          opt('Park wygrał z altówką?', 'helena_b3_park', { tone: 'humor' }),
        ],
      ),
      say(
        'helena_b3_zaluje',
        'Helena',
        'Codziennie. Od siódmej do siódmej piętnaście. Potem mam pracę. Emil dalej naprawia radia, przysyła mi czasem jakiś drobiazg. Zwykle użyteczny.',
        [opt('[Poczekaj, aż powie więcej.]', 'helena_b3_c')],
      ),
      say(
        'helena_b3_park',
        'Helena',
        'Altówkę przynajmniej można nastroić. Park rośnie, jak chce, i jeszcze dzieci na nim wydrapują serca. Policzyłam: czterysta sześć. O dwóch wiem, że się nie sprawdziły.',
        [opt('[Poczekaj, aż powie więcej.]', 'helena_b3_c')],
      ),
      say(
        'helena_b3_c',
        'Helena',
        'Powiem panu coś, czego nie zaprotokołowałam. Skłamałam raz w życiu komuś, kogo nie wolno mi było okłamać. Z troski. Od tamtego dnia muszę być doskonała we wszystkim innym. Gdybym pomyliła się w drobiazgu, on zacząłby sprawdzać resztę.',
        [
          opt('Może chciałby sprawdzić. Może na to czeka.', 'helena_b3_czeka', { tone: 'szczerosc', setsFlag: 'bond_helena_3' }),
          opt('[Podaj jej ramię. Do Ratusza jest pod górę.]', 'helena_b3_ramie', { tone: 'milczenie', setsFlag: 'bond_helena_3' }),
          opt('Komu pani skłamała? Potrzebuję nazwiska.', 'helena_b3_zimno', { tone: 'nacisk', setsFlag: 'cold_helena_3' }),
        ],
      ),
      say(
        'helena_b3_czeka',
        'Helena',
        'Widzi pan, tego się obawiam najbardziej. Że on od trzech lat wie i z grzeczności nie pyta. My, w tym pokoleniu, potrafiliśmy się z grzeczności pozabijać.',
        [opt('Proszę mu dać szansę być niegrzecznym.', null)],
      ),
      say(
        'helena_b3_ramie',
        'Helena',
        'Tylko proszę nie zwalniać. Litość poznaję po tempie. …Tak. Tak jest w porządku. Ostatni raz ktoś mnie tędy prowadził, gdy jeszcze nie było latarni, i też udawał, że to jemu jest ślisko.',
        [opt('Mnie naprawdę jest ślisko.', null)],
      ),
      say(
        'helena_b3_zimno',
        'Helena',
        'Punkt pierwszy: to było zwierzenie, nie przesłuchanie. Punktu drugiego nie będzie. Trafię sama.',
        [opt('[Patrz, jak odlicza stopnie.]', null)],
      ),
    ),
  },
  {
    id: 'bond_stage_helena_4',
    stage: 4,
    title: 'Nokturn na samą lewą rękę',
    placeLabel: 'Sala ślubów w Ratuszu, stary fortepian',
    interiorId: inside('capital_ratusz'),
    x: 6,
    z: 4,
    requiresTestimony: 'cap_test_9',
    bondFlag: 'bond_helena_4',
    startNodeId: 'helena_b4_a',
    unlocks: 'Helena gotowa jest szukać wyjścia innego niż zniszczenie Kowala.',
    nodes: graph(
      say(
        'helena_b4_a',
        'Helena',
        'Nie przyszedł pan mnie zatrzymać, bo nie zapukał pan jak do winnej. Proszę usiąść. Uczyłam ją na tym fortepianie. Miała jedenaście lat i dłonie jak dwa wróble. Nie znosiła jednego utworu, przywiozłam go z Wiednia. Nokturn na samą lewą rękę. „Ciociu, po co komu muzyka dla połowy pianisty?”.',
        [
          opt('Nina żyje.', 'helena_b4_zyje', {
            tone: 'szczerosc',
            requiresFlag: 'met_nina',
            hideWhenLocked: true,
            setsFlag: 'helena_knows_nina',
          }),
          opt('Trzy lata nosi to pani sama.', 'helena_b4_sama', { tone: 'empatia' }),
          opt('Prokurator zapyta mniej uprzejmie.', 'helena_b4_zimno', { tone: 'nacisk', setsFlag: 'cold_helena_4' }),
        ],
      ),
      say(
        'helena_b4_zyje',
        'Narrator',
        'Helena siada na samym brzegu stołka, jak ktoś, kto zapomniał, że ma ciało. Przez całą minutę niczego nie numeruje. Potem unosi klapę, dotyka jednego klawisza, ale go nie naciska.',
        [opt('Te zdjęcia z parku robiono dla niej.', 'helena_b4_zdjecia')],
      ),
      say(
        'helena_b4_zdjecia',
        'Helena',
        'Kupowałam odbitki w zakładzie na Długiej. Płaciłam za dwie. Rysowałam na nich kreski, przy linijce, żeby się bał. …Groziłam mu jego własną córką. Proszę mi powiedzieć, że to nieprawda. Nie. Proszę nic nie mówić, pan bardzo źle kłamie.',
        [
          opt('Gra. Na samą lewą rękę.', 'helena_b4_gra', { tone: 'szczerosc', setsFlag: 'bond_helena_4' }),
          opt('[Połóż dłoń na klapie, obok jej dłoni.]', 'helena_b4_dlon', { tone: 'milczenie', setsFlag: 'bond_helena_4' }),
        ],
      ),
      say(
        'helena_b4_gra',
        'Helena',
        'Na samą… Ten nokturn? Oczywiście, że ten. Nienawidziła go z całego serca. Boże jedyny. Jak ona musi go teraz pięknie grać.',
        [opt('Myli się zawsze w tym samym miejscu.', 'helena_b4_takt')],
      ),
      say(
        'helena_b4_takt',
        'Helena',
        'Takt dwudziesty trzeci. Zawsze za wcześnie odpuszczała pedał. Proszę jej… Nie. Sama jej powiem. Mam teraz bardzo pilny powód, żeby ta niedziela skończyła się inaczej, niż ją zaplanowałam.',
        [opt('Zaplanujmy ją razem.', null)],
      ),
      say(
        'helena_b4_dlon',
        'Helena',
        'Fotel był jeszcze ciepły. Kiedy się ocknęłam, jej fotel był ciepły, drzwi otwarte, a na śniegu czarna sól. Trzy lata sądziłam, że zabrało ją to coś z ładowni. A zabrał ją chłopiec na motocyklu. …Nie umiem się cieszyć, zapomniałam, od czego się zaczyna.',
        [opt('Od herbaty. Do dwóch trzecich.', null)],
      ),
      say(
        'helena_b4_sama',
        'Helena',
        'Nosiło się cegły, nosi się i to. Tylko cegły człowiek w końcu gdzieś kładzie. …Zapytał mnie pan kiedyś o tę czwartą filiżankę? Nie pamiętam już, kto pytał. Wszyscy powinni.',
        [
          opt('To proszę to położyć tutaj, na godzinę.', 'helena_b4_godzina', { tone: 'empatia', setsFlag: 'bond_helena_4' }),
          opt('[Zagraj jednym palcem to, co pamiętasz z domu.]', 'helena_b4_palec', { tone: 'milczenie', setsFlag: 'bond_helena_4' }),
        ],
      ),
      say(
        'helena_b4_godzina',
        'Helena',
        'Na godzinę. Dobrze. Proszę patrzeć na zegar, bo ja nie będę. …Wie pan, że nikt mi tego jeszcze nie zaproponował z określeniem terminu? Dzięki temu da się przyjąć.',
        [opt('[Patrz na zegar.]', null)],
      ),
      say(
        'helena_b4_palec',
        'Helena',
        'Fałszuje pan przy każdym czarnym klawiszu. To przez wilgoć i przez pana. Proszę nie przestawać. W tej sali od trzech lat gra się wyłącznie Mendelssohna.',
        [opt('[Nie przestawaj.]', null)],
      ),
      say(
        'helena_b4_zimno',
        'Helena',
        'Prokurator będzie miał przede mną tę przewagę, że mu nie zależy. Zamknę fortepian. Kurz szkodzi strunom.',
        [opt('[Wyjdź na palcach.]', null)],
      ),
    ),
  },
];

const HELENA_HUB: CapitalDialogueChoice[] = [
  topic('Kto chciałby zniszczyć Kowala?', 'helena_t0', undefined, 'cap_test_1'),
  topic('Podsłuch był w popielniczce od pani.', 'helena_t1', 'cap_test_1', 'cap_test_2'),
  topic('Ktoś słucha obu sztabów.', 'helena_t2', 'cap_test_2', 'cap_test_5'),
  topic('Tamtej nocy w wołdze była druga kobieta.', 'helena_t5', 'cap_test_5', 'cap_test_7'),
  topic('„Halit” chce wpuścić klarówkę do wodociągów.', 'helena_t7', 'cap_test_7', 'cap_test_9'),
  topic('Popielniczka, Kessler, czerwony ołówek. To pani.', 'helena_t9', 'cap_test_9', 'cap_test_10'),
  topic('[NOC WYBORCZA] Jestem na tarasie. Czas zdecydować.', 'final_start', 'cap_test_10'),
  invite('Napiłbym się herbaty na tarasie.', 'helena_b1_a', 'helena', 1, 'cap_test_1'),
  invite('Proszę mi opowiedzieć, jak odbudowaliście to miasto.', 'helena_b2_a', 'helena', 2, 'cap_test_2'),
  invite('Przejdziemy się aleją?', 'helena_b3_a', 'helena', 3, 'cap_test_6'),
  invite('Nie przyszedłem jako śledczy. Mogę usiąść?', 'helena_b4_a', 'helena', 4, 'cap_test_9'),
  // Dla graczy, którzy domknęli więź z Heleną, zanim poznali Ninę: bez tego w finale zabrakłoby czwartej filiżanki.
  opt('Jest coś, o czym pani nie wie. Nina żyje.', 'helena_b4_zyje', {
    tone: 'szczerosc',
    requiresFlag: 'met_nina',
    requiresBond: { helena: 4 },
    hiddenIfFlag: 'helena_knows_nina',
    hideWhenLocked: true,
    setsFlag: 'helena_knows_nina',
  }),
  opt('Nie zabieram pani więcej czasu.', null),
];

const HELENA_BASE = graph(
  say(
    'helena_start',
    'Helena',
    'Czternasta zero dwie. Spóźnił się pan dwie minuty, a więc jest pan człowiekiem. Morawska, szefowa sztabu. Trzy sprawy: herbata, burmistrz, pan. W tej kolejności, bo tylko herbata stygnie.',
    HELENA_HUB,
  ),
  say(
    'helena_start_znajoma',
    'Helena',
    'Pańska stoi na parapecie. Bez cukru, jedna łyżeczka stuknięta o brzeg, bo zauważyłam, że pan tak robi, kiedy myśli. Proszę mówić. Mam dla pana dziewięć minut, a gdyby ktoś pytał, to trzy.',
    HELENA_HUB,
  ),
  say(
    'helena_start_bliska',
    'Helena',
    'Dobrze, że pan jest. Widzi pan? Zdanie bez numeru. Uczę się.',
    HELENA_HUB,
  ),
  say(
    'helena_t0',
    'Helena',
    'Punkt pierwszy: Radecki, z przekonania. Punkt drugi: połowa rady, z nudów. Punkt trzeci: on sam, z przyzwyczajenia. Proszę skupić się na pierwszym, jest najlepiej umundurowany.',
    [opt('A punkt trzeci?', 'helena_t0b'), opt('Zacznę od Radeckiego.', null)],
  ),
  say(
    'helena_t0b',
    'Helena',
    'Punktem trzecim zajmuję się osobiście. Od czterdziestu lat pilnuję, żeby jadł, spał i nie mówił dziennikarzom prawdy przed południem. Jeszcze herbaty?',
    [opt('Poproszę.', 'helena_start')],
  ),
  say(
    'helena_t1',
    'Helena',
    'W popielniczce z teatru. …Zabawne. Kupiłam ją, bo była brzydka i miałam pewność, że nikt mu jej nie ukradnie. Kto by przypuszczał, że ktoś znajdzie dla niej zastosowanie. Proszę ją zostawić na biurku. Andrzej lubi, jak wszystko stoi na swoim miejscu.',
    [opt('Nie dziwi się pani za bardzo.', 'helena_t1b'), opt('Zostawię.', null)],
  ),
  say(
    'helena_t1b',
    'Helena',
    'Pracuję w administracji. Zdziwienie wykorzystałam w sześćdziesiątym ósmym.',
    [opt('Wracam do Radeckiego.', null)],
  ),
  say(
    'helena_t2',
    'Helena',
    'Oba? W takim razie proszę przestać pytać, kto nienawidzi Andrzeja. Nienawiść jest głośna, a to ktoś cichy i cierpliwy. Proszę zapytać, kto się o coś śmiertelnie boi. Bezpłatna rada, nie będę jej powtarzać.',
    [opt('A pani? Boi się pani?', 'helena_t2b'), opt('Zapamiętam.', null)],
  ),
  say(
    'helena_t2b',
    'Helena',
    'Ja? Ja układam porządek dzienny. To jest to samo, tylko z numeracją.',
    [opt('[Skiń głową.]', null)],
  ),
  say(
    'helena_t5',
    'Narrator',
    'Helena nalewa herbatę. Pierwsza filiżanka, druga, trzecia. Czwarta napełnia się do dwóch trzecich, potem po brzeg, potem herbata płynie po obrusie i kapie na posadzkę. „Ma pan sól na mankiecie” – mówi Helena, nie patrząc. „Proszę strzepnąć”.',
    [opt('[Podaj jej serwetkę.]', 'helena_t5b')],
  ),
  say(
    'helena_t5b',
    'Helena',
    'Dziękuję. Punkt pierwszy… Punkt pierwszy. Przepraszam, zgubiłam. Proszę przyjść jutro, dobrze? Jutro będę wiedziała, od czego zacząć.',
    [opt('Przyjdę jutro.', null)],
  ),
  say(
    'helena_t7',
    'Helena',
    'Wiem o klarówce od miesiąca. Proszę nie pytać skąd. Trzysta dwadzieścia tysięcy ludzi obudzi się w poniedziałek z głową lżejszą o sześć lat. Wie pan, co jest w tym najobrzydliwsze? Połowa by podziękowała. Dlatego pamięci nie wolno zostawiać wyłącznie tym, którzy chcą pamiętać.',
    [opt('Skąd pani o tym wie?', 'helena_t7b'), opt('Pomoże mi pani to zatrzymać?', 'helena_t7c')],
  ),
  say(
    'helena_t7b',
    'Helena',
    'Prosiłam, żeby nie pytać. Jest pan już bardzo blisko i nawet pan nie wie, czego. To dobrze o panu świadczy. Jeszcze przez jeden dzień.',
    [opt('[Zapamiętaj to zdanie.]', null)],
  ),
  say(
    'helena_t7c',
    'Helena',
    'Od dwóch miesięcy nic innego nie robię.',
    [opt('[Zapamiętaj to zdanie.]', null)],
  ),
  say(
    'helena_t9',
    'Helena',
    'Tym razem ja się spóźniłam. Sądziłam, że przyjdzie pan wczoraj. Proszę zamknąć drzwi i nie odkręcać wody, woda niesie najlepiej. Zresztą w tym pokoju słucham tylko ja, a ja już wszystko wiem.',
    [
      opt('Groziła mu pani śmiercią.', 'helena_t9b', { tone: 'nacisk' }),
      opt('Dlaczego, pani Heleno?', 'helena_t9b', { tone: 'empatia' }),
    ],
  ),
  say(
    'helena_t9b',
    'Helena',
    'Groziłam mu wstydem i bezsennością. Śmiercią grozi mecenas Lenc, uprzejmie, raz w miesiącu, przez telefon. W dniu, w którym Andrzej wygra i odwoła dekret, na obwodnicę wyjedzie solarka. Słyszałam datę. Słyszałam, jak targują się o stawkę dla kierowcy. Osiemset złotych, proszę pana. Z premią.',
    [opt('Mogła mu pani powiedzieć.', 'helena_t9c')],
  ),
  say(
    'helena_t9c',
    'Helena',
    'Powiedziałam. We wrześniu. Uśmiechnął się i odparł: „Helu, kiedyś trzeba zapłacić”. On się tej solarki nie boi. On na nią czeka. Zostało mi więc jedno. Pomnik ma ładną twarz i leży w ziemi, a ja wolę człowieka, któremu nikt nie podaje ręki, ale który oddycha. Żywy wstyd da się przeżyć. Sprawdziłam na sobie.',
    [
      opt('Bo to pani prowadziła wtedy wołgę.', 'helena_t9d', { tone: 'szczerosc' }),
      opt('Zabiera mu pani wybór.', 'helena_t9e', { tone: 'nacisk' }),
    ],
  ),
  say(
    'helena_t9d',
    'Helena',
    'Prowadziłam. Nina przyszła do mnie z kopią dekretu i cała się trzęsła. Powiedziałam: pojedziemy na daczę, prześpisz się, a jutro o szesnastej pójdę na tę ławkę z tobą. Czternasty kilometr. Pomarańczowy przód, bez świateł. Kartkę napisałam o świcie, prawą ręką, bo lewą miałam w temblaku. Gdyby poznał prawdę, poszedłby do Lenca z gołymi rękami.',
    [opt('I dlatego trzy lata czeka na ławce.', 'helena_t9f')],
  ),
  say(
    'helena_t9e',
    'Helena',
    'Tak. Zabieram. Matki zabierają dzieciom zapałki i nikt nie robi im o to procesu. Wiem, co pan powie: że on nie jest dzieckiem. Mam to napisane na lusterku.',
    [opt('To pani prowadziła wtedy wołgę?', 'helena_t9d')],
  ),
  say(
    'helena_t9f',
    'Helena',
    'Tak. Co czwartek o szesnastej podchodzę do okna i patrzę, jak idzie przez plac z tą torebką. To moja kara i nikt mi jej nie wymierzył, więc pilnuję, żebym jej nie opuściła. W niedzielę o jedenastej radio przeczyta to, co mam w teczce. Chyba że do tego czasu znajdzie pan coś, czego ja nie znalazłam.',
    [opt('Znajdę.', null)],
  ),
  // Finał
  say(
    'final_start',
    'Narrator',
    'Niedziela, 22 listopada, dwudziesta druga czterdzieści. Pod tarasem stoi całe miasto: termosy, czapki, dzieci na ramionach. Kowal prowadzi o dziewięćset głosów. Przy bocznym wejściu mruczy służbowa wołga. Na obwodnicy pali się o jedną parę świateł za mało, a w dole, przy wodociągach, stoi coś pomarańczowego.',
    [opt('[Podejdź do Heleny.]', 'final_helena')],
  ),
  say(
    'final_helena',
    'Helena',
    'Mam w teczce jego podpis, zdjęcia i rachunki. Jedno skinienie i o jedenastej słyszy to całe województwo. Andrzej straci wszystko prócz tętna. Proszę mi powiedzieć, że jest inne wyjście. Szukałam go dwa miesiące i jestem już bardzo zmęczona.',
    [
      opt('Proszę przeczytać oryginał listy. Pozycję trzydziestą drugą.', 'final_32', {
        tone: 'szczerosc',
        setsFlag: 'helena_read_32',
      }),
    ],
  ),
  say(
    'final_32',
    'Helena',
    '„Morawska Helena, doktor, działka przy torach”. Skreślone. Zielonym… To jest jego atrament. …W tamtym grudniu miałam spakowaną torbę. Stała w przedpokoju do marca. Szczoteczka, wełniane pończochy, „Lalka”. Nie mogłam zrozumieć, dlaczego nikt po mnie nie przychodzi. Było mi prawie przykro.',
    [opt('[Odsuń się. Kowal stoi w drzwiach.]', 'final_kowal')],
  ),
  say(
    'final_kowal',
    'Kowal',
    'Helu. Miałaś tego nigdy nie zobaczyć. Lenc powiedział: jedno nazwisko może pan zatrzymać, w dowód uznania. Trzydzieści jeden razy podpisałem ich i raz skreśliłem ciebie. Od sześciu lat próbuję to policzyć tak, żeby wyszło. Nie wychodzi. I wiesz, co jest najgorsze? Że zrobiłbym to jeszcze raz.',
    [opt('[Pozwól jej odpowiedzieć.]', 'final_hela')],
  ),
  say(
    'final_hela',
    'Helena',
    'Uratowałeś mnie i nie zapytałeś, czy chcę. Ja ratuję ciebie i nie zapytałam, czy chcesz. Czterdzieści lat, Andrzeju, dwoje inteligentnych ludzi. …Niech ktoś trzeci coś wreszcie powie, bo my się znowu dogadamy.',
    [opt('[Zabierz głos.]', 'final_wybor')],
  ),
  say(
    'final_wybor',
    'Narrator',
    'Zegar na wieży dochodzi do jedenastej. Kowal patrzy na Ciebie, Helena na niego, a na dole ktoś zaczyna klaskać, żeby się rozgrzać. W całym mieście odkręcają się krany: ludzie nastawiają herbatę.',
    [
      opt('Nikt tu nie będzie decydował sam. Wchodzimy na antenę wszyscy.', 'final_mozaika', {
        tone: 'empatia',
        requiresBond: { maja: 2, helena: 2, sowa: 2, kowal: 2 },
        lockedHint: 'Za mało wspólnych rozmów z Mają, Heleną, Sową i Kowalem',
      }),
      opt('Panie Andrzeju, proszę przeczytać listę. Teraz, z tarasu.', 'final_lista', { tone: 'szczerosc' }),
      opt('Pani Heleno, proszę otworzyć teczkę.', 'final_wstyd', { tone: 'nacisk' }),
      opt('Panie Andrzeju, ktoś czeka na pana od trzech lat. Ja poprowadzę.', 'final_kasztany', {
        tone: 'empatia',
        requiresFlag: 'met_nina',
        hideWhenLocked: true,
      }),
      opt('[Potrzebuję chwili. Zejdź na plac.]', null, { tone: 'milczenie' }),
    ],
  ),
  say(
    'final_lista',
    'Kowal',
    'Trzydzieści jeden nazwisk. Trzydziestego drugiego nie przeczytam, Helu, tego ci nie zrobię. …Kartkę noszę w marynarce od sześciu lat. Do pralni i z powrotem, pani w okienku zawsze mi ją oddawała z paragonem. Proszę mi potrzymać kasztany. Tego się nie robi z torebką w ręce.',
    [
      opt('[Weź torebkę i otwórz mu drzwi na taras.]', null, {
        setsFlag: 'capital_ending_lista',
        triggersCapitalEnding: 'cap_end_lista',
      }),
      opt('Chwileczkę. Zastanówmy się jeszcze raz.', 'final_wybor'),
    ],
  ),
  say(
    'final_wstyd',
    'Helena',
    'Po pierwsze… Nie ma po drugie. Andrzeju, za dziewięć minut nikt w tym mieście nie poda ci ręki. Ja podam. To jedyna rzecz, jaką mogę obiecać, więc ją obiecuję. Kapelusz masz na wieszaku. Nie zapomnij, wieje.',
    [
      opt('[Daj znak do radia.]', null, {
        setsFlag: 'capital_ending_wstyd',
        triggersCapitalEnding: 'cap_end_zywy_wstyd',
      }),
      opt('Chwileczkę. Zastanówmy się jeszcze raz.', 'final_wybor'),
    ],
  ),
  say(
    'final_kasztany',
    'Narrator',
    'Kowal nie pyta, dokąd. Patrzy na Helenę, a ona po raz pierwszy nie wie, co jest w punkcie drugim. „A wybory?” – odzywa się ktoś z tyłu. „Ja już raz wybrałem – odpowiada Kowal. – Źle”. Na placu, przy budce, każe się na moment zatrzymać. Wraca z dwiema torebkami i trzyma je pod płaszczem, żeby nie wystygły.',
    [
      opt('[Zapuść silnik.]', null, {
        setsFlag: 'capital_ending_kasztany',
        triggersCapitalEnding: 'cap_end_kasztany',
      }),
      opt('Chwileczkę. Zastanówmy się jeszcze raz.', 'final_wybor'),
    ],
  ),
  say(
    'final_mozaika',
    'Narrator',
    'Sowa przepina kabel. Maja przykłada do mikrofonu wilgotną jeszcze szpaltę. Radecki zdejmuje czapkę. Helena odsuwa teczkę i po raz pierwszy od trzech lat staje obok Andrzeja, a nie pół kroku za nim. Na dwunastu zegarach w piwnicy wieży jest różna godzina, ale to wystarczy.',
    [
      opt('[Wejdźcie na antenę.]', null, {
        setsFlag: 'capital_ending_mozaika',
        triggersCapitalEnding: 'cap_end_mozaika',
      }),
    ],
  ),
);

// ─────────────────────────────────────────────────────────────────────────────
//  KAMIL „SOWA” BRZEZIŃSKI
// ─────────────────────────────────────────────────────────────────────────────

const SOWA_STAGES: BondStage[] = [
  {
    id: 'bond_stage_sowa_1',
    stage: 1,
    title: 'Minuta ciszy w eterze',
    placeLabel: 'Podsłuchownia, dwanaście zegarów',
    interiorId: inside('capital_podsluchownia'),
    x: 0,
    z: -3,
    requiresTestimony: 'cap_test_3',
    bondFlag: 'bond_sowa_1',
    startNodeId: 'sowa_b1_a',
    unlocks: 'Sowa przechodzi z Tobą na drugi kanał. Bez „odbiór” na końcu.',
    nodes: graph(
      say(
        'sowa_b1_a',
        'Narrator',
        'Na ścianie dwanaście zegarów. Każdy chodzi o kilka sekund inaczej, więc tykanie nie układa się w rytm, tylko w deszcz. Kamil Brzeziński siedzi tyłem do ściany i przodem do drzwi. Jedyne krzesło podsuwa Tobie, a sam siada na skrzynce po akumulatorach.',
        [opt('[Usiądź.]', 'sowa_b1_b')],
      ),
      say(
        'sowa_b1_b',
        'Sowa',
        'Próba techniczna. Minuta bez słowa. Ja patrzę na wskaźnik, ty na co chcesz. Start.',
        [
          opt('[Siedź. Słuchaj zegarów.]', 'sowa_b1_c', { tone: 'milczenie' }),
          opt('To jakaś metoda przesłuchań?', 'sowa_b1_zimno', { tone: 'nacisk', setsFlag: 'cold_sowa_1' }),
        ],
      ),
      say(
        'sowa_b1_c',
        'Sowa',
        'Sześćdziesiąt. …Siedemdziesiąt. Możesz już mówić, wiesz? Nikt jeszcze nie dociągnął do siedemdziesięciu. Maja pękła przy jedenastu, ale ona ma taki zawód.',
        [opt('Po co ci tyle zegarów?', 'sowa_b1_d')],
      ),
      say(
        'sowa_b1_d',
        'Sowa',
        'Żeby żaden nie miał ostatniego słowa. Jak masz jeden zegar, to wiesz dokładnie, ile się spóźniłeś.',
        [
          opt('W domu mojej matki też nikt nie nakręcał zegara.', 'sowa_b1_e', { tone: 'szczerosc', setsFlag: 'bond_sowa_1' }),
          opt('Nie zapytam, na co się spóźniłeś.', 'sowa_b1_f', { tone: 'empatia', setsFlag: 'bond_sowa_1' }),
        ],
      ),
      say(
        'sowa_b1_e',
        'Sowa',
        'Na której stanął? …Na trzeciej. To ładna godzina. O trzeciej nadają już tylko latarnie morskie i ludzie, którzy nie mają do kogo. Zostawię dla ciebie wolną częstotliwość. Na wypadek trzeciej.',
        [opt('Mogę skorzystać.', null)],
      ),
      say(
        'sowa_b1_f',
        'Sowa',
        'Dzięki. …Kiedyś ci powiem. Teraz się tylko rozgrzewam. Lampy też tak mają, najpierw długo nic, a potem nagle muzyka.',
        [opt('Poczekam na muzykę.', null)],
      ),
      say(
        'sowa_b1_zimno',
        'Sowa',
        'Cztery sekundy. Dziękuję, to wszystko. Spróbuj jutro. Odbiór.',
        [opt('[Wyjdź. Zegary tykają dalej.]', null)],
      ),
    ),
  },
  {
    id: 'bond_stage_sowa_2',
    stage: 2,
    title: 'Dipol i jedno zdjęcie',
    placeLabel: 'Dach stacji łączności, między antenami',
    x: 5108,
    z: -4194,
    requiresTestimony: 'cap_test_4',
    bondFlag: 'bond_sowa_2',
    startNodeId: 'sowa_b2_a',
    unlocks: 'Sowa pozwala Ci wybrać zdjęcie, które pojedzie do Niny.',
    nodes: graph(
      say(
        'sowa_b2_a',
        'Narrator',
        'Na dachu, w skrzynce po wzmacniaczu, siedzi puszczyk ze skrzydłem w łupkach z anteny teleskopowej. Patrzy na Ciebie, jakbyś przyszedł bez zapowiedzi, i ma rację.',
        [opt('Kto to?', 'sowa_b2_b')],
      ),
      say(
        'sowa_b2_b',
        'Sowa',
        'Dipol. Wpadł w odciągi. Nie będzie już latał, ale nie mówię mu, niech sam dojdzie. Słuchaj. Jutro jadę do niej i mogę zawieźć jedno zdjęcie. Zawsze wybieram sam i zawsze źle. Wybierz ty.',
        [
          opt('To, na którym odśnieża puste miejsce obok siebie.', 'sowa_b2_miejsce', { tone: 'empatia', setsFlag: 'bond_sowa_2' }),
          opt('To, na którym kłóci się z gołębiem.', 'sowa_b2_golab', { tone: 'humor', setsFlag: 'bond_sowa_2' }),
          opt('To, na którym ogląda się przez ramię.', 'sowa_b2_strach', { tone: 'szczerosc' }),
          opt('Nie mam czasu na albumy.', 'sowa_b2_zimno', { tone: 'nacisk', setsFlag: 'cold_sowa_2' }),
        ],
      ),
      say(
        'sowa_b2_miejsce',
        'Sowa',
        'Zrobiłem je i nie zauważyłem. Trzy lata myślałem, że fotografuję faceta na ławce. A to są zdjęcia ławki. …Pojedzie to. Napiszę z tyłu, że wybierał ktoś, kto umie patrzeć.',
        [opt('Napisz tylko datę. Ona zrozumie.', null)],
      ),
      say(
        'sowa_b2_golab',
        'Sowa',
        'Ona się przy nim roześmieje. Śmieje się tak, jakby się potknęła. Nie słyszałem tego od lutego. …Dobra. Zawiozę gołębia. Dipol, ty się nie obrażaj.',
        [opt('Dipol się obraził.', null)],
      ),
      say(
        'sowa_b2_strach',
        'Sowa',
        'Nie. Tego jej nie zawiozę. Trzy lata temu też się tak oglądał? Myślałem, że za gołębiami. Czego on się boi w parku, w biały dzień?',
        [
          opt('Trzasku twojej migawki, Kamil.', 'sowa_b2_migawka', { tone: 'szczerosc', setsFlag: 'bond_sowa_2' }),
          opt('Nieważne. Weź to z gołębiem.', 'sowa_b2_golab', { tone: 'empatia', setsFlag: 'bond_sowa_2' }),
        ],
      ),
      say(
        'sowa_b2_migawka',
        'Sowa',
        'Mojej. …Aha. Dobrze, że powiedziałeś. Nie, naprawdę dobrze, tylko muszę chwilę postać. Wytłumię ją filcem. I stanę dwa kroki dalej. Dwa wystarczą? Nie wiem, ile kroków potrzebuje człowiek, żeby się nie bać.',
        [opt('Dwa na początek.', null)],
      ),
      say(
        'sowa_b2_zimno',
        'Sowa',
        'Jasne. Zajęty kanał. Dipol też nie lubi albumów, on woli myszy. Drabina jest śliska, schodź tyłem.',
        [opt('[Zejdź tyłem.]', null)],
      ),
    ),
  },
  {
    id: 'bond_stage_sowa_3',
    stage: 3,
    title: 'Jedenaście minut',
    placeLabel: 'Podsłuchownia, przy szpuli z listopada 1984',
    interiorId: inside('capital_podsluchownia'),
    x: -4,
    z: 3,
    requiresTestimony: 'cap_test_5',
    bondFlag: 'bond_sowa_3',
    startNodeId: 'sowa_b3_a',
    unlocks: 'W noc wyborczą Sowa nie będzie czekał na pozwolenie.',
    nodes: graph(
      say(
        'sowa_b3_a',
        'Sowa',
        'Dwudziesta trzecia czterdzieści jeden. Zgłasza się wołga, czternasty kilometr. Ranna, proszę o karetkę. Sięgam po słuchawkę. I wtedy dzwoni drugi telefon, czerwony. „Brzeziński, utrzymać ciszę w eterze do odwołania”. No to utrzymałem. Zawsze miałem piątkę z procedur.',
        [opt('Mów dalej.', 'sowa_b3_b')],
      ),
      say(
        'sowa_b3_b',
        'Sowa',
        'Czterdzieści jeden do pięćdziesiąt dwa. Potem zdjąłem słuchawki i pobiegłem do motocykla. Ona leżała w czarnej solance, z cysterny się lało. Dłoń miała w kałuży. Kości całe, ani zadrapania. Tylko ta sól zabiera, co jej dasz, a ona jej dała prawą rękę na jedenaście minut. W pierwszej by się spłukało wodą z manierki.',
        [
          opt('To nie twoja wina. Dostałeś rozkaz.', 'sowa_b3_zimno', { tone: 'nacisk', setsFlag: 'cold_sowa_3' }),
          opt('Jedenaście minut to długo. A w dwunastej wyszedłeś.', 'sowa_b3_c', { tone: 'szczerosc', setsFlag: 'bond_sowa_3' }),
          opt('[Wstań i zatrzymaj najbliższy zegar.]', 'sowa_b3_d', { tone: 'milczenie', setsFlag: 'bond_sowa_3' }),
        ],
      ),
      say(
        'sowa_b3_c',
        'Sowa',
        'Długo. …Nikt mi tak nie powiedział. Wszyscy mówią, że krótko, że nic byś nie zrobił, że chłopie. A to jest długo. Spróbuj kiedyś wstrzymać oddech. Dzięki. Teraz przynajmniej mam to komu powiedzieć w prawdziwym rozmiarze.',
        [opt('W dwunastej wyszedłeś. To też jest prawdziwy rozmiar.', null)],
      ),
      say(
        'sowa_b3_d',
        'Narrator',
        'W deszczu tykania robi się dziura. Kamil patrzy na nieruchomą wskazówkę, wstaje, zatrzymuje drugi zegar, trzeci, czwarty. Przy ostatnim waha się tak długo, że zdąży wybić pełną godzinę. „Ten niech idzie” – mówi. „Ktoś musi wiedzieć, kiedy do niej jechać”.',
        [opt('Niech idzie.', null)],
      ),
      say(
        'sowa_b3_zimno',
        'Sowa',
        'Nie rób mi tego. Wszyscy mi to robią. Jak mówisz, że nie moja, to ja z nią zostaję sam, bo przecież ktoś ją musi wziąć. …Kanał wolny jutro. Podejdziesz drugi raz.',
        [opt('Podejdę.', null)],
      ),
    ),
  },
  {
    id: 'bond_stage_sowa_4',
    stage: 4,
    title: 'Dobry wieczór, tu Nina',
    placeLabel: 'Leśna chatka nad Jeziorem Północnym',
    x: 1802,
    z: -12196,
    requiresTestimony: 'cap_test_7',
    bondFlag: 'bond_sowa_4',
    startNodeId: 'sowa_b4_a',
    unlocks: 'Poznajesz Ninę. Możesz odtąd powiedzieć o niej Kowalowi i Helenie. Otwiera się finał „Dwie torebki kasztanów”.',
    nodes: graph(
      say(
        'sowa_b4_a',
        'Narrator',
        'Pół kilometra przed chatką Kamil gasi motocykl. Dalej pcha się go w ciszy. W oknie stoi lampa naftowa. Ktoś gra na rozstrojonym pianinie, samymi niskimi dźwiękami, i myli się zawsze w tym samym miejscu.',
        [opt('[Wejdź za Kamilem.]', 'sowa_b4_b')],
      ),
      say(
        'sowa_b4_b',
        'Nina',
        'Kamil, nie skradaj się, słyszałam cię od mostku. A pan to ten od wody. Nina. Podałabym prawą, ale ona zapomniała, od czego jest. Umie jeszcze przytrzymać drzwi. Bardzo się przy tym stara.',
        [
          opt('Twój ojciec zostawia ci miejsce na ławce.', 'sowa_b4_c', { tone: 'empatia' }),
          opt('Co chciałabyś o nim wiedzieć?', 'sowa_b4_c', { tone: 'szczerosc' }),
        ],
      ),
      say(
        'sowa_b4_c',
        'Nina',
        'Mam sto czterdzieści osiem zdjęć. Szukałam na nich człowieka, który wysłał po mnie tę ciężarówkę. Naprawdę się przykładałam. A tam jest facet, który co tydzień kupuje kasztany i nie zjada ani jednego. Morderca by zjadł.',
        [opt('Tak długo wierzyłaś, że to on?', 'sowa_b4_d')],
      ),
      say(
        'sowa_b4_d',
        'Nina',
        'W środę znalazłam jego podpis. W środę w nocy wjechała w nas solarka. Miałam dziewiętnaście lat i dwa punkty, więc narysowałam prostą. On mnie tak uczył. …Niech mi pan powie jedno. Wie, że ktoś go fotografuje? Cieszy się chociaż, że ktoś na niego patrzy?',
        [
          opt('Boi się tych zdjęć. Ktoś kreśli na nich czerwone linie i mu odsyła.', 'sowa_b4_e', { tone: 'szczerosc' }),
          opt('Cieszy się.', 'sowa_b4_klamstwo', { tone: 'nacisk', setsFlag: 'cold_sowa_4' }),
        ],
      ),
      say(
        'sowa_b4_klamstwo',
        'Nina',
        'Kamil też marszczy nos, kiedy kłamie. Wy się tego gdzieś uczycie razem? Niech pan spróbuje jeszcze raz. Mnie już naprawdę niewiele można zepsuć.',
        [opt('Boi się. Ktoś kreśli na nich czerwone linie.', 'sowa_b4_e', { tone: 'szczerosc' })],
      ),
      say(
        'sowa_b4_e',
        'Narrator',
        'Nina odkłada zdjęcie obrazem do dołu. Potem następne. Robi to lewą ręką, równo, jak ktoś, kto układa pasjansa, który nie wyszedł. „Czyli przez trzy lata” – mówi – „patrzyłam, jak mój tata boi się mnie”.',
        [opt('Możesz go od tego uwolnić.', 'sowa_b4_f')],
      ),
      say(
        'sowa_b4_f',
        'Nina',
        'Jeszcze nie. Jak się dowie, rzuci wszystko i przybiegnie tu w jednym bucie, a za nim oni. Niech mu pan nie mówi. Chyba że zobaczy pan, że on się z kimś żegna. On to robi bardzo uprzejmie, łatwo przeoczyć. Wtedy niech pan powie.',
        [opt('Obiecuję.', 'sowa_b4_g', { tone: 'empatia', setsFlag: 'met_nina' })],
      ),
      say(
        'sowa_b4_g',
        'Sowa',
        'Słyszałeś? „Mój tata”. Trzy lata mówiła „on”. …Stójmy tu chwilę. Zaraz znowu zacznie od początku i pomyli się w tym samym takcie. To jest moje ulubione miejsce w całym utworze.',
        [
          opt('Kochasz ją.', 'sowa_b4_h', { tone: 'szczerosc', setsFlag: 'bond_sowa_4' }),
          opt('[Stój i słuchaj.]', 'sowa_b4_i', { tone: 'milczenie', setsFlag: 'bond_sowa_4' }),
        ],
      ),
      say(
        'sowa_b4_h',
        'Sowa',
        'Kanał zajęty. …Naprawiam jej radio. Od trzech lat to samo radio. Ona wie, że działa. Ja wiem, że ona wie. Bez odbioru.',
        [opt('Bez odbioru.', null)],
      ),
      say(
        'sowa_b4_i',
        'Narrator',
        'Myli się w dwudziestym trzecim takcie. Kamil uśmiecha się w ciemność, a wskazówka na jego nadgarstku stoi. Zdaje się, że zdjął baterię jeszcze w lesie.',
        [opt('[Wróćcie dopiero, kiedy skończy.]', null)],
      ),
    ),
  },
];

const SOWA_HUB: CapitalDialogueChoice[] = [
  topic('W czwartki o szesnastej robisz zdjęcia w Parku Miejskim.', 'sowa_t3', 'cap_test_3', 'cap_test_4'),
  topic('Byłem w chatce. Robisz to dla Niny.', 'sowa_t4', 'cap_test_4', 'cap_test_5'),
  topic('Na taśmie wołała kobieta. Nie Nina.', 'sowa_t5', 'cap_test_5', 'cap_test_9'),
  topic('To Helena wzywała pomocy.', 'sowa_t9', 'cap_test_9', 'cap_test_10'),
  topic('W niedzielę będę potrzebował twojej anteny.', 'sowa_t10', 'cap_test_10'),
  invite('[Usiądź i nic nie mów.]', 'sowa_b1_a', 'sowa', 1, 'cap_test_3'),
  invite('Pokaż mi, jak wygląda miasto z dachu.', 'sowa_b2_a', 'sowa', 2, 'cap_test_4'),
  invite('Opowiedz mi o tamtej nocy. Całej.', 'sowa_b3_a', 'sowa', 3, 'cap_test_5'),
  invite('Zabierz mnie do niej.', 'sowa_b4_a', 'sowa', 4, 'cap_test_7'),
  opt('Bez odbioru.', null),
];

const SOWA_BASE = graph(
  say(
    'sowa_start',
    'Sowa',
    'Łączność nieczynna. Zepsuta. Ja też. Odbiór.',
    [opt('Mówią na ciebie Sowa?', 'sowa_ksywa', { hiddenIfFlag: done('cap_test_3') }), ...SOWA_HUB],
  ),
  say(
    'sowa_start_znajomy',
    'Sowa',
    'To ty. Poznałem po krokach, lewy but ci skrzypi na szóstym stopniu. Krzesło jest wolne. Herbata jest z termosu, więc nie pytaj, z kiedy.',
    SOWA_HUB,
  ),
  say(
    'sowa_start_bliski',
    'Sowa',
    'Wchodź. Naprawiłem szósty stopień, żeby się nikt oprócz mnie nie zorientował, że przychodzisz. …No i Dipol cię szukał. Obracał głowę.',
    SOWA_HUB,
  ),
  say(
    'sowa_ksywa',
    'Sowa',
    'Bo siedzę po nocy i obracam głowę. Nie zapraszam. Mam tu jedno krzesło i ono nie lubi obcych.',
    [opt('Wrócę, kiedy krzesło zmieni zdanie.', null)],
  ),
  say(
    'sowa_t3',
    'Sowa',
    'Dziewięć sekund. Tyle trwa, zanim człowiek zdecyduje, czy uciekać. Zmierzyłem właśnie na sobie. Zostaję. Zamknij drzwi, bo przeciąg rozstraja mi cewki. Tak, to ja. Nie dla Radeckiego. Nie dla pieniędzy. Nie ja rysuję te kreski, o kreskach dowiedziałem się od ciebie. W tej chwili.',
    [opt('To dla kogo?', 'sowa_t3b')],
  ),
  say(
    'sowa_t3b',
    'Sowa',
    'Dla kogoś, kto musi wiedzieć, czy on tam jeszcze przychodzi. Więcej na pierwszym kanale nie powiem. Północ, za jeziorem, komin bez dymu. Jak pójdziesz, to idź sam i idź w dzień. I nie pukaj w okno od wschodu, bo ona tam śpi.',
    [opt('Pójdę sam.', null)],
  ),
  say(
    'sowa_t4',
    'Sowa',
    'Nikogo za sobą nie przyprowadziłeś. Sprawdzałem. …Bierze te zdjęcia dwoma palcami, za rogi, jak gorącą blachę. Potem trzy dni nie gra, a potem gra całą noc. Nie mogłem jej zawieźć ojca, to wożę to, co się zmieści w kopercie.',
    [opt('Dlaczego nie wróci do niego sama?', 'sowa_t4b')],
  ),
  say(
    'sowa_t4b',
    'Sowa',
    'Bo w jej głowie to on wysłał tamten samochód. A w mojej jest rozkaz, żeby milczeć. Mam taśmę z tej nocy. Trzy razy kazali mi ją skasować i trzy razy skasowałem. Dalej tam jest. Szpulę natarła sól i nagrało się na amen. Posłuchaj. Ja wyjdę.',
    [opt('Zostań. Posłuchamy razem.', 'sowa_t4c'), opt('Posłucham.', null)],
  ),
  say(
    'sowa_t4c',
    'Sowa',
    'Razem. Tego nie próbowałem. …Najpierw posłuchaj sam, dobrze? A jak wrócisz i dalej będziesz mówił do mnie po imieniu, to wtedy razem.',
    [opt('Wrócę, Kamil.', null)],
  ),
  say(
    'sowa_t5',
    'Sowa',
    'Słuchałem tego ze cztery tysiące razy. Zawsze ciszy po niej. Jej samej nigdy. Kto to jest? Mówi tak równo. Ranna, na mrozie, a mówi, jakby dyktowała protokół. „Po pierwsze, dziecko nie oddycha. Po drugie”. I koniec. Nie dowiedziałem się, co po drugie.',
    [opt('Ja też kogoś takiego znam.', 'sowa_t5b')],
  ),
  say(
    'sowa_t5b',
    'Sowa',
    'Wróciłem po nią. Tego nie ma w papierach. Zawiozłem Ninę do lekarki w Lipowcu i wróciłem, a w śniegu był tylko ślad. Jedna noga szła, druga się wlekła. Pomyślałem, że dobrze, bo żyje. A potem przez trzy lata nikomu o tym nie powiedziałem, i to już nie jest dobrze.',
    [opt('Znajdę ją.', null)],
  ),
  say(
    'sowa_t9',
    'Sowa',
    'Czyli to ona. Trzymałem ją na linii jedenaście minut i nie poznałem. Ona mówiła „dziecko nie oddycha”, a ja mówiłem „proszę zwolnić częstotliwość”. Grzecznie. Mam to na taśmie, jaki byłem grzeczny. …I ona myśli, że Nina nie żyje. Powiedz jej. Albo nie. Albo powiedz.',
    [opt('Powiem, kiedy Nina się zgodzi.', null)],
  ),
  say(
    'sowa_t10',
    'Sowa',
    'Antena jest twoja. Wejdę wam na wszystkie głośniki na placu, w hucie, na dworcu i w windzie szpitala, bo tam też kiedyś założyłem, nie pytaj. Czerwony telefon odciąłem rano kombinerkami. Jakoś tak zrobiło się cicho i nic złego się nie stało.',
    [opt('Będę na siódmym kanale.', null)],
  ),
);

// ─────────────────────────────────────────────────────────────────────────────
//  WIKTOR RADECKI
// ─────────────────────────────────────────────────────────────────────────────

const RADECKI_STAGES: BondStage[] = [
  {
    id: 'bond_stage_radecki_1',
    stage: 1,
    title: 'Pies nazywa się Paragraf',
    placeLabel: 'Plac Wyborczy, za słupem ogłoszeniowym',
    x: 6575,
    z: -2480,
    requiresTestimony: 'cap_test_2',
    bondFlag: 'bond_radecki_1',
    startNodeId: 'radecki_b1_a',
    unlocks: 'Radecki przestaje pytać o dokumenty.',
    nodes: graph(
      say(
        'radecki_b1_a',
        'Narrator',
        'Komisarz Radecki stoi za słupem z własnym plakatem i karmi starego owczarka kiełbasą krojoną w równą kostkę. Zauważa Cię o sekundę za późno. Chowa scyzoryk, ale kiełbasy już nie zdąży.',
        [
          opt('Regulamin pozwala dokarmiać na służbie?', 'radecki_b1_b', { tone: 'humor' }),
          opt('Ile ma lat?', 'radecki_b1_c', { tone: 'empatia' }),
          opt('Nie przyszedłem rozmawiać o psie.', 'radecki_b1_zimno', { tone: 'nacisk', setsFlag: 'cold_radecki_1' }),
        ],
      ),
      say(
        'radecki_b1_b',
        'Radecki',
        'Regulamin sam napisałem. Paragraf siódmy, ustęp drugi: „psu, który odszedł na emeryturę, przysługuje”. Nie dopisałem, co przysługuje. Zostawiłem lukę. Jedyną w całym dokumencie.',
        [opt('Dobra luka.', 'radecki_b1_c')],
      ),
      say(
        'radecki_b1_c',
        'Radecki',
        'Czternaście. Nie słyszy, nie widzi na lewe i od roku uważa, że poduszka w sypialni to podejrzany. Weterynarz mówi, że powinienem podjąć decyzję. Całe życie podejmowałem decyzje w trzy sekundy. Z tą zwlekam od maja.',
        [
          opt('[Uklęknij i daj się psu obwąchać.]', 'radecki_b1_d', { tone: 'milczenie', setsFlag: 'bond_radecki_1' }),
          opt('Może nie wszystko trzeba rozstrzygać.', 'radecki_b1_e', { tone: 'szczerosc', setsFlag: 'bond_radecki_1' }),
        ],
      ),
      say(
        'radecki_b1_d',
        'Radecki',
        'Merda. Na nikogo nie merda od Wielkanocy. …Niech pan nie robi z tego sprawy. Pies jest stary, mógł się pomylić.',
        [opt('Mógł.', null)],
      ),
      say(
        'radecki_b1_e',
        'Radecki',
        'Tego zdania nie ma w żadnym moim podręczniku. Zapiszę je. Ołówkiem.',
        [opt('Ołówkiem wystarczy.', null)],
      ),
      say(
        'radecki_b1_zimno',
        'Radecki',
        'Słusznie. Paragraf, do nogi. Pan ma pytania, my mamy procedury.',
        [opt('[Odejdź.]', null)],
      ),
    ),
  },
  {
    id: 'bond_stage_radecki_2',
    stage: 2,
    title: 'Brak w umundurowaniu',
    placeLabel: 'Ławka na Placu Wyborczym, po zmroku',
    x: 6538,
    z: -2494,
    requiresTestimony: 'cap_test_8',
    bondFlag: 'bond_radecki_2',
    startNodeId: 'radecki_b2_a',
    unlocks: 'Radecki stanie w noc wyborczą przy wodociągach. Z psem.',
    nodes: graph(
      say(
        'radecki_b2_a',
        'Radecki',
        'Miałem rozkaz na trzydzieści dwa nazwiska, a na liście trzydzieści jeden i jedno skreślone. Zapytałem o rozbieżność. Kazali mi nie pytać, więc schowałem oryginał. Człowiek, który nie może zapytać, może przynajmniej zachować papier. Leży w domku myśliwskim, na północy, pod trofeum. To nie moje trofeum. Ja tam jeżdżę spać.',
        [opt('Pamięta pan Zielińskiego? Zecera.', 'radecki_b2_b')],
      ),
      say(
        'radecki_b2_b',
        'Radecki',
        'Minus dziewiętnaście. Stał w śniegu z gołymi rękami i chował je pod pachy, a ja miałem jeszcze jedenaście adresów. Powiedział: „Panie oficerze, ja tymi rękami składam gazetę”. Dałem mu swoje rękawice. Nie oddał. W protokole mam do dziś brak w umundurowaniu, potrącili mi z żołdu. To jedyna rzecz z tamtej nocy, którą mogę powiedzieć na głos.',
        [
          opt('Jego córka nosi je do dziś. Szuka pana od czterech lat.', 'radecki_b2_c', { tone: 'szczerosc', setsFlag: 'bond_radecki_2' }),
          opt('Rękawice nie zmieniają tego, że pan go zabrał.', 'radecki_b2_d', { tone: 'nacisk', setsFlag: 'bond_radecki_2' }),
          opt('Najwyraźniej miał pan jednak serce.', 'radecki_b2_zimno', { tone: 'empatia', setsFlag: 'cold_radecki_2' }),
        ],
      ),
      say(
        'radecki_b2_c',
        'Radecki',
        'Zielińska? Ta, co mnie co tydzień opisuje jako „szafę w mundurze”? …Czyta się ją dobrze. Proszę jej powiedzieć numer: siedem, cztery, zero, dwa, dziewięć. Będzie wiedziała. I że nie chcę ich z powrotem.',
        [opt('Powie to panu pewnie na trzy szpalty.', null)],
      ),
      say(
        'radecki_b2_d',
        'Radecki',
        'Nie zmieniają. Dziękuję. Pan pierwszy nie próbował mi tego policzyć na plus. Jedno i drugie zapisano mi w tym samym protokole i jedno drugiego nie skreśla. W niedzielę będę tam, gdzie każe mi pan stanąć.',
        [opt('Przy wodociągach. Z psem.', null)],
      ),
      say(
        'radecki_b2_zimno',
        'Radecki',
        'Niech pan tego nie robi. Dałem człowiekowi rękawice, a potem zamknąłem za nim drzwi od budy. Nie robi się z tego laurki. Paragraf, idziemy.',
        [opt('[Zostań na ławce.]', null)],
      ),
    ),
  },
];

const RADECKI_HUB: CapitalDialogueChoice[] = [
  topic('Podsłuch w Ratuszu to pana robota?', 'radecki_t1', 'cap_test_1', 'cap_test_2'),
  topic('Kowal pozdrawia. Goniec na f4 i proszę sprawdzić żyrandol.', 'radecki_t2', 'cap_test_2', 'cap_test_7'),
  topic('„Halit” opłaca pańską kampanię.', 'radecki_t7', 'cap_test_7', 'cap_test_10'),
  topic('W niedzielę o jedenastej poleją się wodociągi.', 'radecki_t10', 'cap_test_10'),
  invite('Ładny pies.', 'radecki_b1_a', 'radecki', 1, 'cap_test_2'),
  invite('Porozmawiajmy o trzynastym grudnia. Na ławce, nie na posterunku.', 'radecki_b2_a', 'radecki', 2, 'cap_test_8'),
  opt('To wszystko.', null),
];

const RADECKI_BASE = graph(
  say(
    'radecki_start',
    'Radecki',
    'Nazwisko. …Hydrolog. Dobrze. Woda przynajmniej płynie w jedną stronę. Radecki. Pies nazywa się Paragraf, na służbie nie głaskać. Po służbie wedle uznania psa.',
    RADECKI_HUB,
  ),
  say(
    'radecki_start_znajomy',
    'Radecki',
    'A, pan. Spocznij. To było do psa. Pan niech robi, co chce, i tak pan nie słucha.',
    RADECKI_HUB,
  ),
  say(
    'radecki_t1',
    'Radecki',
    'Nie moja. Gdybym słuchał Kowala, wygrałbym z nim kiedyś w debacie. Mój program ma jedno słowo: „Porządek”. Przeciwko komuś takiemu nie zakłada się podsłuchu, przeciwko komuś takiemu się prasuje koszulę. Sztab stoi otworem, w namiocie. Proszę szukać. I mnie, z łaski swojej, też powiedzieć, co pan znajdzie.',
    [opt('Boi się pan, że coś znajdę?', 'radecki_t1b'), opt('Poszukam.', null)],
  ),
  say(
    'radecki_t1b',
    'Radecki',
    'Od trzech tygodni ktoś zna moje przemówienia, zanim je wygłoszę. Nie zgłosiłem. Człowiek, który ma w herbie słowo „Porządek”, nie zgłasza, że mu ktoś chodzi po kieszeniach.',
    [opt('Właśnie pan zgłosił.', null)],
  ),
  say(
    'radecki_t2',
    'Radecki',
    'Goniec na f4. Czyli traci wieżę za trzy ruchy, a ja się będę musiał martwić, że to podstęp. Nigdy nie jest podstęp. Kowal po prostu nie lubi wież. …Kto chce wysłuchać obu stron, ten nie chce, żeby którakolwiek wygrała. Proszę szukać kogoś, kto kocha remisy.',
    [opt('Albo kogoś, kto kocha gracza.', 'radecki_t2b'), opt('Dziękuję.', null)],
  ),
  say(
    'radecki_t2b',
    'Radecki',
    'Tej wersji nie rozważałem. Nie jestem w niej kompetentny.',
    [opt('[Skiń głową.]', null)],
  ),
  say(
    'radecki_t7',
    'Radecki',
    'Moje plakaty. Mój „Porządek”. Za ich pieniądze. …Miałem szefa kampanii, który mówił: „druk się załatwi”. Nie zapytałem, czym się załatwi. Wie pan, ilu ludzi przesłuchałem za takie zdanie? Zwolnię go. Potem zwolnię siebie. W tej kolejności, bo kolejność jest ważna.',
    [opt('Niech pan nie rezygnuje. Jeszcze się pan przyda.', 'radecki_t7b')],
  ),
  say(
    'radecki_t7b',
    'Radecki',
    'Przydatność. To mi pan powiedział najmilszą rzecz od lat i nawet pan nie zauważył. Proszę nie zauważać dalej.',
    [opt('Czego?', null)],
  ),
  say(
    'radecki_t10',
    'Radecki',
    'Czyli dwie solarki. Jedna na człowieka, druga na miasto. Do tej pory pilnowałem, żeby ludzie nie mówili o tamtym grudniu. Nikt mi nie powiedział, że docelowo mają go nie pamiętać. To jest różnica. Cienka, ale stoję na niej całym ciężarem.',
    [
      opt('Stanie pan przy zaworach?', 'radecki_t10b', { requiresBond: { radecki: 2 }, lockedHint: 'Radecki musi Ci ufać' }),
      opt('Proszę to przemyśleć.', null),
    ],
  ),
  say(
    'radecki_t10b',
    'Radecki',
    'Paragraf już poszedł. Nie słyszy, ale kierunek wyczuł. Proszę przekazać Kowalowi, że oddaję partię. Miałem mata w czterech, tylko mi się znudziło wygrywać.',
    [opt('Przekażę.', null)],
  ),
);

// ─────────────────────────────────────────────────────────────────────────────
//  MISTRZ BOGDAN
// ─────────────────────────────────────────────────────────────────────────────

const BOGDAN_STAGES: BondStage[] = [
  {
    id: 'bond_stage_bogdan_1',
    stage: 1,
    title: 'Lusia mówi, żebyś zdjął buty',
    placeLabel: 'Kantorek w warsztacie, dwa kubki',
    interiorId: inside('capital_warsztat'),
    x: 8,
    z: -5,
    bondFlag: 'bond_bogdan_1',
    startNodeId: 'bogdan_b1_a',
    unlocks: 'Bogdan zdradza położenie pierwszego porzuconego auta i liczy Ci taniej za robociznę.',
    nodes: graph(
      say(
        'bogdan_b1_a',
        'Narrator',
        'Kantorek za kotarą z koca. Dwa kubki, dwa krzesła, na jednym poduszka wydziergana w kształt kierownicy. Bogdan nalewa herbatę do obu kubków i ten przy poduszce słodzi dwa razy.',
        [opt('[Stań w progu.]', 'bogdan_b1_b')],
      ),
      say(
        'bogdan_b1_b',
        'Bogdan',
        'No wchodź, tylko Lusia mówi, żebyś zdjął buty. Świeżo zamiatane. Ona siedzi tutaj, ty bierz taboret.',
        [
          opt('[Zdejmij buty. Powiedz „dzień dobry” w stronę poduszki.]', 'bogdan_b1_c', { tone: 'empatia', setsFlag: 'bond_bogdan_1' }),
          opt('Od dawna jej nie ma, panie Bogdanie?', 'bogdan_b1_d', { tone: 'szczerosc', setsFlag: 'bond_bogdan_1' }),
          opt('Tu nikogo nie ma.', 'bogdan_b1_zimno', { tone: 'nacisk', setsFlag: 'cold_bogdan_1' }),
        ],
      ),
      say(
        'bogdan_b1_c',
        'Bogdan',
        'Widzisz, Luśka? Dobrze wychowany, a mówiłaś, że z delegacji to same gbury. …Chłopie. Ja wiem, że jej nie ma. Cztery lata wiem, codziennie od szóstej rano. Ale jak się silnik wyłączy z dnia na dzień, to się zatrze. Trzeba go schładzać powoli.',
        [opt('Dobra herbata, pani Lusiu.', null)],
      ),
      say(
        'bogdan_b1_d',
        'Bogdan',
        'W osiemdziesiątym trzecim, na jesieni. Wszyscy mi mówią: Bogdan, przestań do niej gadać, bo zwariujesz. A ty zapytałeś, od kiedy. To siadaj, opowiem ci, jak ją poznałem. Podjechała do mnie z zatartym sprzęgłem i powiedziała, że to moja wina.',
        [opt('A była?', 'bogdan_b1_e')],
      ),
      say(
        'bogdan_b1_e',
        'Bogdan',
        'Od tamtego dnia wszystko było. Dwadzieścia sześć lat. Nigdy nie miałem lepszej posady.',
        [opt('[Dopij herbatę.]', null)],
      ),
      say(
        'bogdan_b1_zimno',
        'Bogdan',
        'No nie ma. Zauważyłeś. Oczy masz zdrowe, reszta do przeglądu. Buty możesz zostawić na nogach, i tak wychodzisz.',
        [opt('[Wyjdź.]', null)],
      ),
    ),
  },
  {
    id: 'bond_stage_bogdan_2',
    stage: 2,
    title: 'Co leży pod plandeką',
    placeLabel: 'Tył hali, wołga WKA 0081',
    interiorId: inside('capital_warsztat'),
    x: -8,
    z: -5,
    requiresTestimony: 'cap_test_5',
    bondFlag: 'bond_bogdan_2',
    startNodeId: 'bogdan_b2_a',
    unlocks: 'Bogdan wskazuje, kogo zapytać o „reumatyzm”. Tak dotrzesz do kierowcy wołgi.',
    nodes: graph(
      say(
        'bogdan_b2_a',
        'Bogdan',
        'Trzy lata nikt nie podniósł tej plandeki. Znalazłem ją o piątej rano, w rowie, z włączonym radiem. Grali Chopina, uwierzysz? Oficjalnie „remont zapłonu”. Zapłonu! Ona ma cały przód w kieszeni. Dałem komuś słowo, że nie powiem, kto siedział za kierownicą. I nie powiem.',
        [
          opt('Nie proszę, żeby je pan złamał.', 'bogdan_b2_b', { tone: 'empatia', setsFlag: 'bond_bogdan_2' }),
          opt('Czasem słowo chroni nie tę osobę, co trzeba.', 'bogdan_b2_c', { tone: 'szczerosc', setsFlag: 'bond_bogdan_2' }),
          opt('Utrudnia pan śledztwo.', 'bogdan_b2_zimno', { tone: 'nacisk', setsFlag: 'cold_bogdan_2' }),
        ],
      ),
      say(
        'bogdan_b2_b',
        'Bogdan',
        'No i dlatego ci coś powiem, bo nie prosisz. O samochodzie mogę, o samochodzie nie przysięgałem. Pedał sprzęgła jest obsypany czarną solą. Lewa noga. Jak kogoś spotkasz, kto udaje, że go strzyka w lewym kolanie na schodach, a na płaskim chodzi jak baletnica… zapytaj, od kiedy ten reumatyzm.',
        [opt('Zapytam grzecznie.', null)],
      ),
      say(
        'bogdan_b2_c',
        'Bogdan',
        'Lusia mówi to samo. Od roku. …Dobra. Nazwiska nie dam. Dam ci pedał sprzęgła, widzisz? Czarna sól. Noga, która na nim stała, nie pamięta schodów. Resztę sobie dojeżdżaj sam, byle ostrożnie, bo to jest porządny człowiek i pęknięty dokładnie w tym samym miejscu, co ta maska.',
        [opt('Będę jechał ostrożnie.', null)],
      ),
      say(
        'bogdan_b2_zimno',
        'Bogdan',
        'Śledztwo. To niech pan śledztwo sobie zaparkuje na zewnątrz. Tu się naprawia, a nie przesłuchuje.',
        [opt('[Opuść plandekę.]', null)],
      ),
    ),
  },
];

const BOGDAN_HUB: CapitalDialogueChoice[] = [
  opt('Szukam porzuconych klasyków.', 'bogdan_auta'),
  opt('Po co panu sól przy renowacji?', 'bogdan_sol'),
  topic('Co stoi pod tą plandeką?', 'bogdan_t4', 'cap_test_4', 'cap_test_5'),
  topic('W wołgę uderzyła solarka „Halitu”.', 'bogdan_t5', 'cap_test_5', 'cap_test_10'),
  topic('W niedzielę solarka wyjedzie znowu.', 'bogdan_t10', 'cap_test_10'),
  invite('Zostanę na herbatę, jeśli można.', 'bogdan_b1_a', 'bogdan', 1),
  invite('Pokaże mi pan tę wołgę?', 'bogdan_b2_a', 'bogdan', 2, 'cap_test_5'),
  opt('Szerokiej drogi.', null),
];

const BOGDAN_BASE = graph(
  say(
    'bogdan_start',
    'Bogdan',
    'Zamykaj drzwi, bo ciepło ucieka, a ciepło jest na kartki. Bogdan. „Mistrz” to na szyldzie, malarzowi zostało farby. Ty mi wyglądasz na Fiata 125: uczciwy, od spodu trochę koroduje i nie odpala, jak się na niego krzyczy.',
    BOGDAN_HUB,
  ),
  say(
    'bogdan_start_znajomy',
    'Bogdan',
    'O, sto dwudziesty piąty! Lusia właśnie pytała, czy jadłeś. Powiedziałem, że nie wiem, to mnie zrugała. Jadłeś?',
    BOGDAN_HUB,
  ),
  say(
    'bogdan_auta',
    'Bogdan',
    'Jest ich pięć. Pięć sztuk, których nie ma. Fabryka mówi, że pocięte, ministerstwo, że nigdy nie były, a ja ci mówię, że żaden mechanik nie potnie czegoś, co kocha. Zawozi do lasu i kłamie w papierach. Znajdź, przywieź, dołóż części i trochę soli, a zrobię tak, że się popłaczesz przy odpalaniu. Kobiety płaczą, celnicy płaczą. Ja też, ale ja mówię, że to opary.',
    [opt('Od którego zacząć?', 'bogdan_auta2'), opt('Pojadę szukać.', null)],
  ),
  say(
    'bogdan_auta2',
    'Bogdan',
    'Północny Bór, stodoła zarośnięta bluszczem. Nic nie powiem, tylko jedź wolno i weź czapkę do zdjęcia. W sześćdziesiątym robiłem na Żeraniu, w prototypowni, i nosiłem do niej śrubki. W kieszeni, żeby były ciepłe.',
    [opt('Wezmę czapkę.', null)],
  ),
  say(
    'bogdan_sol',
    'Bogdan',
    'Biała, z waszej doliny. Przecierasz nią gniazda zapłonowe i silnik sobie przypomina, jak chodził nowy. Śmiej się, śmiej. Fabryka dawała smar, a sól daje pamięć. Tylko czarnej mi tu nie przynoś. Raz jeden cwaniak przyniósł, to mi trabant zapomniał, że ma wsteczny.',
    [opt('Trabant ma wsteczny?', 'bogdan_sol2'), opt('Zapamiętam: tylko biała.', null)],
  ),
  say(
    'bogdan_sol2',
    'Bogdan',
    'No właśnie już nie.',
    [opt('[Pokiwaj głową ze współczuciem.]', null)],
  ),
  say(
    'bogdan_t4',
    'Bogdan',
    'Zapłon. Remont zapłonu. Tak stoi w papierach, z pieczątką, od listopada osiemdziesiątego czwartego. …Nie podnoś. Albo podnieś, tylko ja w tym czasie pójdę po herbatę i nic nie widziałem. Spójrz na zderzak. Czarne wozy nie rdzewieją na pomarańczowo.',
    [opt('Niech pan idzie po herbatę.', null)],
  ),
  say(
    'bogdan_t5',
    'Bogdan',
    'Od dawna wiem. Malowałem im te solarki, w kwietniu osiemdziesiątego czwartego, osiem sztuk. RAL dwa tysiące. W listopadzie przyprowadzili jedną do poprawki. „Kot wbiegł”. Kot! Wgniecenie na metr dwadzieścia. Wziąłem pieniądze, zamalowałem i przez trzy lata nie wziąłem do ust kanapki, żeby mi nie zapachniało tym lakierem.',
    [opt('Powie to pan głośno?', 'bogdan_t5b')],
  ),
  say(
    'bogdan_t5b',
    'Bogdan',
    'Lusia mówi, że powiem. To powiem. Jeszcze się jej nigdy nie udało mieć racji tylko raz.',
    [opt('Dziękuję wam obojgu.', null)],
  ),
  say(
    'bogdan_t10',
    'Bogdan',
    'A niech wyjeżdża. Stoją u mnie na zimowym przeglądzie, dwie sztuki, odbiór w niedzielę po południu. Hamulce sprawne, światła sprawne. Tylko dziwna rzecz, bo jak się je rozpędzi, to zaczynają trąbić i nie mogą przestać. Fabryczna wada. Od dzisiaj.',
    [opt('Mistrz to jednak nie tylko na szyldzie.', null)],
  ),
);

// ─────────────────────────────────────────────────────────────────────────────
//  Sześć postaci
// ─────────────────────────────────────────────────────────────────────────────

export const CAPITAL_CHARACTERS: CapitalCharacter[] = [
  {
    id: 'kowal',
    name: 'Andrzej Kowal',
    role: 'Burmistrz Solnogrodu, kandydat na drugą kadencję',
    age: 58,
    district: 'srodmiescie',
    region: CAPITAL_REGION,
    interiorId: inside('capital_ratusz'),
    x: 0,
    z: -4,
    accessibleAtWater: 3,
    coatColor: '#4d4a45',
    accentColor: '#5f8f5a',
    biography:
      'Geodeta, wdowiec, ojciec Niny. Po wojnie nosił cegły na Plac Wyborczy, potem wytyczał osiedla tak, żeby w kuchniach było słońce. 14 grudnia 1981 roku podpisał dekret 47/81 i załącznik z nazwiskami. Tydzień później dostał gabinet. Latem 1987 roku znalazł w piwnicy wodociągów księgę solną i zrozumiał, co naprawdę sprzedał.',
    motivation:
      'Chce odwołać dekret i zatrzymać „klarówkę”, zanim dostanie się do kranów. Chciałby też, choć nikomu tego nie mówi, żeby ktoś go wreszcie ukarał.',
    fear: 'Że Nina odeszła, bo przeczytała jego podpis. Ma rację co do podpisu.',
    scar: 'Zielona plama z atramentu na palcu serdecznym. Mógłby ją zmyć, ale nie próbuje.',
    voiceNote:
      'Ciepły, autoironiczny, częstuje jedzeniem, kiedy się boi. Mierzy uczucia w metrach. Najważniejsze rzeczy mówi w zdaniach podrzędnych.',
    favouritePlace: 'Ławka przy fontannie w Parku Miejskim, w czwartki o szesnastej.',
    bondStages: KOWAL_STAGES,
    greetingByBond: [
      { minBond: 4, nodeId: 'kowal_start_bliski' },
      { minBond: 1, nodeId: 'kowal_start_znajomy' },
    ],
    defaultStartNode: 'kowal_start',
    nodes: mergeStages(KOWAL_BASE, KOWAL_STAGES),
  },
  {
    id: 'maja',
    name: 'Maja Zielińska',
    role: 'Dziennikarka śledcza „Kuriera Solnogrodzkiego”',
    age: 31,
    district: 'srodmiescie',
    region: CAPITAL_REGION,
    interiorId: inside('capital_kawiarnia'),
    x: 4,
    z: 2,
    accessibleAtWater: 3,
    coatColor: '#7a3b34',
    accentColor: '#d9a441',
    biography:
      'Córka zecera Stanisława Zielińskiego, wychowana między kasztami a kałamarzem. Pisze szybciej, niż cenzor skreśla. Trzy jej teksty o „Halicie” zaginęły w drodze do druku. Prowadzi stolik w „Mozaice” jak redakcję, a redakcję omija jak dentystę.',
    motivation:
      'Szuka prawdy o burmistrzu, bo to jest praca. Szuka właściciela rękawic, w których jej ojciec wrócił z internowania, bo to jest życie.',
    fear: 'Że prawda o ojcu będzie mniejsza niż teksty, które o nim napisała.',
    scar: 'Cztery filiżanki wypite do połowy. Zostawia czas na telefon, który już nie zadzwoni.',
    voiceNote:
      'Szybka, złośliwa, mówi tytułami i liczbą znaków w wierszu. Kiedy jest wzruszona, wydaje polecenia. Bohatera nazywa Hydro.',
    favouritePlace: 'Stolik pod oknem w „Mozaice”, a o świcie staw w Parku Miejskim.',
    bondStages: MAJA_STAGES,
    greetingByBond: [
      { minBond: 4, nodeId: 'maja_start_bliska' },
      { minBond: 1, nodeId: 'maja_start_znajoma' },
    ],
    defaultStartNode: 'maja_start',
    nodes: mergeStages(MAJA_BASE, MAJA_STAGES),
  },
  {
    id: 'helena',
    name: 'dr Helena Morawska',
    role: 'Szefowa sztabu Andrzeja Kowala, urbanistka',
    age: 57,
    district: 'srodmiescie',
    region: CAPITAL_REGION,
    interiorId: inside('capital_ratusz'),
    x: 5,
    z: -2,
    accessibleAtWater: 3,
    coatColor: '#33415c',
    accentColor: '#b8433a',
    biography:
      'Zaprojektowała połowę miasta i nauczyła Ninę Kowal grać. W 1974 roku wróciła z Wiednia, chociaż ktoś prosił, żeby została. W listopadzie 1984 roku prowadziła wołgę, w której Nina zniknęła. Napisała za nią kartkę pożegnalną i od tamtej pory nalewa herbatę do czterech filiżanek.',
    motivation:
      'Od września podsłuchuje obu kandydatów i straszy Kowala jego własnymi zdjęciami, żeby się wycofał. Woli przyjaciela zhańbionego niż martwego.',
    fear: 'Że Andrzej od dawna wie o wszystkim i milczy z grzeczności.',
    scar: 'Lewa noga, która po czarnej soli nie pamięta schodów. Mówi, że to reumatyzm.',
    voiceNote:
      'Precyzyjna, numeruje myśli, poprawia cudze zdania. Czułość ukrywa w rozsądnych powodach. Kiedy gubi numerację, jest naprawdę źle.',
    favouritePlace: 'Taras Ratusza i Aleja Kasztanowa, którą sama narysowała.',
    bondStages: HELENA_STAGES,
    greetingByBond: [
      { minBond: 4, nodeId: 'helena_start_bliska' },
      { minBond: 1, nodeId: 'helena_start_znajoma' },
    ],
    defaultStartNode: 'helena_start',
    nodes: mergeStages(HELENA_BASE, HELENA_STAGES),
  },
  {
    id: 'sowa',
    name: 'Kamil „Sowa” Brzeziński',
    role: 'Były technik łączności, fotograf z parku',
    age: 34,
    district: 'wzgorze_lacznosci',
    region: CAPITAL_REGION,
    interiorId: inside('capital_podsluchownia'),
    x: 0,
    z: -3,
    accessibleAtWater: 3,
    coatColor: '#3f4a3c',
    accentColor: '#8fa6b8',
    biography:
      'Najlepszy operator, jakiego miało województwo, dopóki nie wykonał jednego rozkazu za długo. W nocy z 7 na 8 listopada 1984 roku trzymał ciszę w eterze przez jedenaście minut, potem wsiadł na motocykl i wywiózł Ninę z miejsca wypadku. Zwolniono go „za porzucenie stanowiska”.',
    motivation: 'W każdy czwartek fotografuje Kowala dla córki, która chce wiedzieć, czy ojciec jeszcze przychodzi.',
    fear: 'Cisza po czyimś wezwaniu.',
    scar: 'Dwanaście zegarów, z których żaden nie może pokazywać tej samej godziny.',
    voiceNote:
      'Oszczędny, mówi jak przez radio, żartuje tak sucho, że trzeba chwili. Liczy sekundy. „Bez odbioru” to u niego najczulsze pożegnanie.',
    favouritePlace: 'Dach stacji łączności, obok skrzynki, w której mieszka puszczyk Dipol.',
    bondStages: SOWA_STAGES,
    greetingByBond: [
      { minBond: 3, nodeId: 'sowa_start_bliski' },
      { minBond: 1, nodeId: 'sowa_start_znajomy' },
    ],
    defaultStartNode: 'sowa_start',
    nodes: mergeStages(SOWA_BASE, SOWA_STAGES),
  },
  {
    id: 'radecki',
    name: 'Wiktor Radecki',
    role: 'Komisarz, kontrkandydat pod hasłem „Porządek”',
    age: 56,
    district: 'srodmiescie',
    region: CAPITAL_REGION,
    x: 6575,
    z: -2480,
    accessibleAtWater: 3,
    coatColor: '#5a5d4a',
    accentColor: '#8a2f2a',
    biography:
      'W grudniu 1981 roku dowodził nocą, w której zabrano trzydzieści jeden osób. Rozkaz mówił o trzydziestu dwóch, więc zachował oryginał listy. Jednemu z zatrzymanych oddał rękawice i do dziś ma to w aktach jako brak w umundurowaniu.',
    motivation: 'Naprawdę wierzy w porządek. Dowiaduje się dopiero od Ciebie, kto za ten porządek zapłacił.',
    fear: 'Decyzji, którą powinien podjąć w sprawie starego psa.',
    scar: 'Odmrożone dłonie. Nie kupił sobie nowych rękawic.',
    voiceNote: 'Krótkie zdania, język regulaminu, humor kamienny i prawdopodobnie zamierzony. Nie znosi rozgrzeszeń.',
    favouritePlace: 'Za słupem ogłoszeniowym na Placu Wyborczym, tam gdzie nikt nie widzi, że dokarmia Paragrafa.',
    bondStages: RADECKI_STAGES,
    greetingByBond: [{ minBond: 1, nodeId: 'radecki_start_znajomy' }],
    defaultStartNode: 'radecki_start',
    nodes: mergeStages(RADECKI_BASE, RADECKI_STAGES),
  },
  {
    id: 'bogdan',
    name: 'Mistrz Bogdan Wieczorek',
    role: 'Renowator klasyków, mówi „my z Lusią”',
    age: 52,
    district: 'warsztaty_kolejowe',
    region: CAPITAL_REGION,
    interiorId: inside('capital_warsztat'),
    x: 3,
    z: -2,
    accessibleAtWater: 3,
    coatColor: '#35506b',
    accentColor: '#c9702f',
    biography:
      'W 1960 roku, jako młody ślusarz prototypowni na Żeraniu, nosił w kieszeni śrubki do Syreny Sport, żeby były ciepłe. Później prowadził garaż Ratusza. O świcie 8 listopada 1984 roku wyciągnął z rowu rozbitą wołgę i odwiózł do domu kobietę, której obiecał milczenie. Żona Lusia zmarła rok wcześniej, ale nadal ma w warsztacie decydujący głos.',
    motivation: 'Chce odnaleźć pięć aut, które „nie istnieją”, i zawieźć Lusię na spacer tym pierwszym.',
    fear: 'Że pewnego dnia przestanie słyszeć, co Lusia by powiedziała.',
    scar: 'Puszka pomarańczowego lakieru, której nie umie wyrzucić.',
    voiceNote: 'Gaduła, ludzi porównuje do samochodów, żonę cytuje w czasie teraźniejszym. Milknie tylko przy plandece.',
    favouritePlace: 'Kantorek za kocem, dwa kubki, jedna poduszka w kształcie kierownicy.',
    bondStages: BOGDAN_STAGES,
    greetingByBond: [{ minBond: 1, nodeId: 'bogdan_start_znajomy' }],
    defaultStartNode: 'bogdan_start',
    nodes: mergeStages(BOGDAN_BASE, BOGDAN_STAGES),
  },
];

/** Te same postacie w kształcie, którego oczekuje silnik dialogów (`NpcDef`). */
export const CAPITAL_NPCS: NpcDef[] = CAPITAL_CHARACTERS as unknown as NpcDef[];

export const CAPITAL_BOND_STAGES: Array<BondStage & { characterId: CapitalCharacterId }> = CAPITAL_CHARACTERS.flatMap((c) =>
  c.bondStages.map((stage) => ({ ...stage, characterId: c.id })),
);

// ─────────────────────────────────────────────────────────────────────────────
//  16 dowodów i osobistych pamiątek
// ─────────────────────────────────────────────────────────────────────────────

type DistrictTagged<T> = T & { district: CapitalDistrictId };

export const CAPITAL_ARTIFACTS: Array<DistrictTagged<ArtifactDef>> = [
  {
    id: 'art_cap_pluskwa',
    title: 'Pluskwa z popielniczki',
    region: CAPITAL_REGION,
    district: 'srodmiescie',
    interiorId: inside('capital_ratusz'),
    x: -2.4,
    z: -5,
    accessibleAtWater: 3,
    year: '1987',
    shortDesc: 'Mikrofon wielkości guzika, osadzony na kryształku białej soli.',
    loreText:
      'Nie ma baterii. Zasila go drganie kryształu, takiego samego jak te ze ścian Kopalni S-47. Najlepiej łapie szum wody w rurach. Od spodu wygrawerowano drobno: „E. Kessler, Wien”. Ktoś, kto go lutował, robił to z zamiłowania, bo zawinął końcówkę drutu w maleńki klucz wiolinowy.',
    clueTag: 'pluskwa-ratusz',
    visualType: 'relic',
  },
  {
    id: 'art_cap_zyrandol',
    title: 'Guzik z namiotu sztabowego',
    region: CAPITAL_REGION,
    district: 'srodmiescie',
    x: 6584,
    z: -2489,
    accessibleAtWater: 3,
    year: '1987',
    shortDesc: 'Druga pluskwa. Siedziała w lampie nad stołem komisarza Radeckiego.',
    loreText:
      'Ten sam Kessler, ten sam kryształ, ten sam klucz wiolinowy z drutu. Kto zakłada podsłuch rywalowi, nie zakłada go przy okazji samemu sobie. Ktoś słucha dwóch kandydatów jednym uchem i żadnego nie lubi mniej.',
    clueTag: 'pluskwa-sztab',
    visualType: 'relic',
  },
  {
    id: 'art_cap_koperty',
    title: 'Koperty z samych czwartków',
    region: CAPITAL_REGION,
    district: 'srodmiescie',
    interiorId: inside('capital_kawiarnia'),
    x: 5.2,
    z: 3,
    accessibleAtWater: 3,
    year: '1987',
    shortDesc: 'Jedenaście fotografii Kowala w parku. Na każdej czerwona kreska przez szyję.',
    loreText:
      'Fotografował ktoś, kto zawsze stoi czternaście kroków od ławki i czeka, aż wiatr ucichnie. Kreskę dodał ktoś inny: twardy ołówek, linijka, zero wahania. Na odwrocie stempel zakładu Foto-Długa i dopisek laboranta: „odb. x2”. Odbitki zawsze robiono podwójnie.',
    clueTag: 'koperty-czwartki',
    visualType: 'document',
  },
  {
    id: 'art_cap_szalik',
    title: 'Szalik z nutą na metce',
    region: CAPITAL_REGION,
    district: 'lasy',
    x: 1802.6,
    z: -12196.4,
    accessibleAtWater: 3,
    year: '1984',
    shortDesc: 'Zielona wełna, ślad czarnej soli na frędzlach, metka „N. Kowal, I rok”.',
    loreText:
      'Wisi na ganku, wyprany i zacerowany, więc ktoś o niego dba. Obok na sznurku schnie rząd zdjęć przypiętych klamerkami: ta sama ławka zimą, wiosną, latem. Na jednym ktoś obrysował palcem puste miejsce obok siedzącego mężczyzny, tyle razy, że zeszła emulsja.',
    clueTag: 'szalik-niny',
    visualType: 'relic',
  },
  {
    id: 'art_cap_lakier',
    title: 'Pomarańczowa rysa na wołdze',
    region: CAPITAL_REGION,
    district: 'warsztaty_kolejowe',
    interiorId: inside('capital_warsztat'),
    x: -8.6,
    z: -3.4,
    accessibleAtWater: 3,
    year: '1984',
    shortDesc: 'Wrak z tablicą WKA 0081. W zderzaku obcy lakier, na pedale sprzęgła czarna sól.',
    loreText:
      'Uderzyło w nią coś wysokiego, ciężkiego i pomarańczowego, z boku, bez śladów hamowania. Karta naprawy mówi „remont zapłonu”. Fotel pasażera jest odsunięty dla kogoś z długimi nogami, a fotel kierowcy przysunięty prawie do kierownicy. Prowadził ktoś niewysoki.',
    clueTag: 'lakier-solarki',
    visualType: 'relic',
  },
  {
    id: 'art_cap_dekret',
    title: 'Dekret 47/81, egzemplarz geodety',
    region: CAPITAL_REGION,
    district: 'osiedle_geodetow',
    x: 3012,
    z: -3185,
    accessibleAtWater: 3,
    hiddenUntilSonar: true,
    year: '1981',
    shortDesc: 'Zakopany pod słupkiem osnowy w słoiku po krówkach. Data: 14 grudnia 1981.',
    loreText:
      'Grunty pod „obwodnicę oraz magazyny soli drogowej” przechodzą na spółkę „Halit”, Vaduz. Działki nie układają się w drogę, tylko w kręty pas, dokładnie nad żyłą, którą każdy hydrolog narysowałby z zamkniętymi oczami. Podpis zielonym atramentem. Na odwrocie ołówkiem, innego dnia, ta sama ręka: „Co ja zrobiłem”. Bez znaku zapytania.',
    clueTag: 'dekret-47-81',
    visualType: 'document',
  },
  {
    id: 'art_cap_ksiega_solna',
    title: 'Księga wodociągowo-solna z 1911 roku',
    region: CAPITAL_REGION,
    district: 'magazyny_halit',
    x: 5601,
    z: -4310,
    accessibleAtWater: 3,
    year: '1911',
    shortDesc: 'Plan studni z adnotacją „białą pić, czarnej nie pić, zwłaszcza w żałobie”.',
    loreText:
      'Kowal schował ją między rurami stacji. Stare strony opisują jedną żyłę, która wychodzi spod doliny, mija S-47 i kończy się pod Placem Wyborczym. Na nowszych ktoś z „Halitu” liczył ołówkiem dawki: 320 000 mieszkańców, 0,4 litra herbaty na głowę, 22 listopada, godzina 23:00. Wynik podkreślono dwa razy: „sześć lat wstecz. Wystarczy”.',
    clueTag: 'ksiega-solna-1911',
    visualType: 'document',
  },
  {
    id: 'art_cap_lista_odpis',
    title: 'Odpis załącznika z archiwum „Kuriera”',
    region: CAPITAL_REGION,
    district: 'srodmiescie',
    interiorId: inside('capital_redakcja'),
    x: -6,
    z: -4,
    accessibleAtWater: 3,
    year: '1981',
    shortDesc: 'Trzydzieści jeden nazwisk, przy każdym numer działki. Pozycja 17: Zieliński Stanisław, zecer.',
    loreText:
      'Leżał w szufladzie, którą Maja podpisała „NIE TERAZ”. Trzy hektary na czternastym kilometrze, studnia słona, jedna jabłoń. W rubryce „powód odmowy” ktoś zapisał jego słowa dosłownie: „Bo córka będzie chciała kiedyś gdzieś usiąść”.',
    clueTag: 'lista-odpis',
    visualType: 'document',
  },
  {
    id: 'art_cap_kalka',
    title: 'Kalka spod maszyny Heleny Morawskiej',
    region: CAPITAL_REGION,
    district: 'srodmiescie',
    interiorId: inside('capital_ratusz'),
    x: 6.5,
    z: -3,
    accessibleAtWater: 3,
    year: '1984–1987',
    shortDesc: 'Jedna kalka, wiele listów. Litera „ł” ma wszędzie przerwaną kreskę.',
    loreText:
      'Pod światło widać je wszystkie, jeden na drugim. „Smacznego”. „Wycofaj się”. „Ładne zdjęcie, Andrzeju”. Na samym dnie, najbledszy, sprzed trzech lat: „Nie szukaj mnie, tato. Byłam tu i już mnie nie ma”. Ten sam przerwany znaczek. Osoba, która groziła Kowalowi, pożegnała się z nim kiedyś w imieniu jego córki. Obok leży czerwony ołówek, twardość 4H, i linijka.',
    clueTag: 'kalka-heleny',
    visualType: 'document',
  },
  {
    id: 'art_cap_lista_oryginal',
    title: 'Oryginał listy. Pozycja 32',
    region: CAPITAL_REGION,
    district: 'lasy',
    x: 7203,
    z: -10396,
    accessibleAtWater: 3,
    year: '1981',
    shortDesc: 'Trzydzieści dwa nazwiska. Ostatnie skreślone zielonym atramentem.',
    loreText:
      '„32. Morawska Helena, dr, działka przy torach”. Przez środek biegnie zielona kreska, a na marginesie, tym samym pismem co podpis pod dekretem: „Za tę jedną ręczę osobiście. A. Kowal”. Radecki trzymał ten papier sześć lat pod wypchanym głuszcem i nie wiedział, że trzyma jedyną rzecz, która może powstrzymać Helenę.',
    clueTag: 'lista-oryginal',
    visualType: 'document',
  },
  {
    id: 'art_cap_kasztany',
    title: 'Torebka po kasztanach',
    region: CAPITAL_REGION,
    district: 'park_miejski',
    x: 7107,
    z: -1626.4,
    accessibleAtWater: 3,
    year: '1987',
    shortDesc: 'Pełna, zimna, nietknięta. Na papierze zapisano ołówkiem liczbę 157.',
    loreText:
      'Sto pięćdziesiąty siódmy czwartek. Kowal numeruje torebki tak, jak numerował słupki graniczne, żeby ktoś po nim mógł odtworzyć linię. Kasztany są wystygłe, ale wszystkie nacięto starannie na krzyż, żeby nie pękały w palcach pianistki.',
    clueTag: 'kasztany-157',
    visualType: 'relic',
  },
  {
    id: 'art_cap_poste_restante',
    title: 'Listy na poste restante',
    region: CAPITAL_REGION,
    district: 'osiedle_geodetow',
    x: 3012,
    z: -3062,
    accessibleAtWater: 3,
    year: '1984–1987',
    shortDesc: 'Trzydzieści sześć kopert do Niny Kowal. Żadnej nie odebrano.',
    loreText:
      'Po jednej na miesiąc. Ojciec nie pisze, że tęskni. Pisze, że w kuchni cieknie kran, że w Filharmonii wymienili fotele, że kupił jej zimowe buty i trzyma je w pudełku z paragonem, bo może noga urosła. W ostatnim jest jedno zdanie: „Dowiedziałem się, co podpisałem. Miałaś rację, zanim zdążyłaś zapytać”.',
    clueTag: 'poste-restante',
    visualType: 'document',
  },
  {
    id: 'art_cap_wierszownik',
    title: 'Wierszownik Stanisława Zielińskiego',
    region: CAPITAL_REGION,
    district: 'lasy',
    x: -5597,
    z: 2804,
    accessibleAtWater: 3,
    year: '1981',
    shortDesc: 'Zecerska ramka, w której wciąż stoi jeden złożony, niewydrukowany wiersz.',
    loreText:
      'W chatce pod podłogą działała kiedyś drukarnia. Ostatni wiersz złożono lustrzanie, jak trzeba, i zalano rozpuszczoną białą solą, żeby się nie rozsypał: „MAJKA SPÓŹNIĘ SIĘ SIĄDŹ BEZE MNIE”. Czcionka jest ciepła. Kiedy przyłożysz ją do ucha, słychać kogoś, kto gwiżdże przy pracy.',
    clueTag: 'wierszownik-ojca',
    visualType: 'relic',
  },
  {
    id: 'art_cap_nuty',
    title: 'Nokturn na lewą rękę',
    region: CAPITAL_REGION,
    district: 'lasy',
    x: 12903,
    z: -6396,
    accessibleAtWater: 3,
    year: '1974',
    shortDesc: 'Wiedeńskie wydanie z dedykacją i dziecięcym protestem na marginesie.',
    loreText:
      'Na daczy Heleny nic nie ruszano od listopada 1984 roku. Pościel zmieniona dla gościa, dwa kubki, nuty na stoliku. Na okładce dedykacja: „Dla Niny, na zapas. H.”. Pod dwudziestym trzecim taktem dziecięce pismo: „CIOCIU TO JEST NIEMOŻLIWE”, a niżej, eleganckim drukiem: „Możliwe. Tylko jeszcze nie dziś”.',
    clueTag: 'nokturn-lewa-reka',
    visualType: 'document',
  },
  {
    id: 'art_cap_obroza',
    title: 'Obroża Paragrafa',
    region: CAPITAL_REGION,
    district: 'magazyny_halit',
    x: 5563,
    z: -4311,
    accessibleAtWater: 3,
    year: '1973',
    shortDesc: 'Służbowa, z numerem i ręcznie dorobioną blaszką „w razie zgubienia: przepraszam”.',
    loreText:
      'Stary pies przeszedł nocą pół miasta i usiadł przy bramie wodociągów, bo wyczuł czarną sól. W dolinie mówią, że zwierzęta omijają ją szerokim łukiem. Ten nie ominął. Pilnował do rana, aż się obroża wytarła, i nikt z ludzi nie zapytał, czego pilnuje.',
    clueTag: 'obroza-paragrafa',
    visualType: 'relic',
  },
  {
    id: 'art_cap_szkic_syreny',
    title: 'Śrubka M6 i szkic z prototypowni',
    region: CAPITAL_REGION,
    district: 'warsztaty_kolejowe',
    interiorId: inside('capital_warsztat'),
    x: 9,
    z: -4,
    accessibleAtWater: 3,
    year: '1960',
    shortDesc: 'Linia nadwozia narysowana na papierze śniadaniowym, z tłustą plamą po maśle.',
    loreText:
      'Na odwrocie młody Bogdan zapisał: „Jak skończą, zawiozę nią Lusię nad morze”. Śrubkę wykręcił na pamiątkę w dniu, w którym kazano pociąć prototyp. Nikt nie zauważył braku. To znaczy, że ostatnią śrubkę ktoś musiał już dokręcać gdzie indziej, po tym, jak auto oficjalnie przestało istnieć.',
    clueTag: 'szkic-syreny-sport',
    visualType: 'document',
  },
];

// ─────────────────────────────────────────────────────────────────────────────
//  10 ech i nagrań podsłuchowych
// ─────────────────────────────────────────────────────────────────────────────

export const CAPITAL_ECHOES: Array<DistrictTagged<EchoDef>> = [
  {
    id: 'echo_cap_gabinet',
    title: 'Szum trzech kranów',
    speaker: 'Andrzej Kowal',
    year: '1987',
    region: CAPITAL_REGION,
    district: 'srodmiescie',
    interiorId: inside('capital_ratusz'),
    x: -7,
    z: -2,
    accessibleAtWater: 3,
    transcript:
      '(woda leje się do trzech umywalek) Nikogo nie ma. Dobrze. „Drodzy mieszkańcy”… nie. „Szanowni”… nie. (cisza, woda) Nina, jeżeli to kiedyś… Nie. Zupa. Zjadłbym szczawiową. (daleko, za ścianą rur, ktoś bardzo cicho odkłada ołówek na szkło)',
    clueTag: 'echo-gabinet',
    frequencyHz: 412,
  },
  {
    id: 'echo_cap_radecki',
    title: 'Przemówienie do psa',
    speaker: 'Wiktor Radecki',
    year: '1987',
    region: CAPITAL_REGION,
    district: 'srodmiescie',
    x: 6568,
    z: -2470,
    accessibleAtWater: 3,
    transcript:
      '„Obywatele. Porządek”. Za krótko? Paragraf, za krótko? (pies ziewa) „Obywatele. Porządek i praca”. (szelest, trzask, ten sam co w gabinecie Kowala, i oddech kogoś, kto słucha i chyba się uśmiecha) Teraz za długo. Wracamy do „Porządek”.',
    clueTag: 'echo-sztab-radeckiego',
    frequencyHz: 388,
  },
  {
    id: 'echo_cap_migawka',
    title: 'Czternaście kroków',
    speaker: 'Fotograf z parku',
    year: '1987',
    region: CAPITAL_REGION,
    district: 'park_miejski',
    x: 7098,
    z: -1612,
    accessibleAtWater: 3,
    transcript:
      '(śnieg, buty, liczenie szeptem) …dwanaście, trzynaście, czternaście. Dobry wieczór, panie Andrzeju. Pan nie słyszy, to dobrze. (fontanna) Siedem tysięcy dwieście sekund, tyle pan zwykle czeka. Ja też czekam. (migawka) Odbiór. Bez odbioru.',
    clueTag: 'echo-migawka',
    frequencyHz: 516,
  },
  {
    id: 'echo_cap_nina',
    title: 'Dwudziesty trzeci takt',
    speaker: 'Nina',
    year: '1987',
    region: CAPITAL_REGION,
    district: 'lasy',
    x: 1797,
    z: -12195,
    accessibleAtWater: 3,
    transcript:
      '(pianino, sama lewa ręka, pomyłka) Jeszcze raz. (pomyłka) Ciociu, to jest niemożliwe. (pauza, śmiech bez wesołości) Kamil, które dzisiaj przywiozłeś? …Schudł. Znowu nie zjadł. Kto kupuje kasztany i ich nie je? (długo nic) Postaw przy oknie. Tam, gdzie widać miejsce obok.',
    clueTag: 'echo-nina',
    frequencyHz: 440,
  },
  {
    id: 'echo_cap_11_minut',
    title: 'Taśma, której nie da się skasować',
    speaker: 'Wołga 0081 i dyżurny Brzeziński',
    year: '1984',
    region: CAPITAL_REGION,
    district: 'wzgorze_lacznosci',
    interiorId: inside('capital_podsluchownia'),
    x: -4,
    z: 4,
    accessibleAtWater: 3,
    transcript:
      '23:41. „Tu wołga zero-osiem-jeden. Czternasty kilometr. Po pierwsze, dziecko nie oddycha. Po drugie…” (płyn leje się na asfalt) „Proszę zwolnić częstotliwość”. „Po pierwsze, dziecko…” „Proszę zwolnić częstotliwość”. 23:47. Oddech. 23:50. Oddech. 23:52. (trzask rzuconych słuchawek, buty na schodach, coraz szybciej)',
    clueTag: 'echo-11-minut',
    frequencyHz: 233,
  },
  {
    id: 'echo_cap_narada_1981',
    title: 'Kalosze na wycieraczce',
    speaker: 'Mecenas Lenc i Andrzej Kowal',
    year: '1981',
    region: CAPITAL_REGION,
    district: 'srodmiescie',
    x: 6482,
    z: -2552,
    accessibleAtWater: 3,
    transcript:
      '„Pan pozwoli, że zdejmę kalosze, szkoda parkietu. Droga, magazyny, sól na zimę. Pan potwierdza granice”. „Po co drodze tyle studni?”. „Żeby nikt z nich nie pił, panie inżynierze. Dbamy o ludzi”. (stalówka) „Pięknie. Jedno nazwisko może pan sobie zatrzymać. W dowód uznania. Które?”. (bardzo długa cisza)',
    clueTag: 'echo-narada-1981',
    frequencyHz: 181,
  },
  {
    id: 'echo_cap_dwa_kwity',
    title: 'Dwa kwity, jeden mecenas',
    speaker: 'Mecenas Lenc',
    year: '1987',
    region: CAPITAL_REGION,
    district: 'magazyny_halit',
    x: 5580,
    z: -4308,
    accessibleAtWater: 3,
    transcript:
      '„Plakaty Kowala, czterdzieści tysięcy. Plakaty Radeckiego, czterdzieści tysięcy. Proszę wpisać: kultura”. „A jeśli wygra ten niewłaściwy?”. „Nie ma niewłaściwego. W poniedziałek i tak podpisze koncesję ten, kto nie będzie pamiętał, dlaczego miałby nie podpisać. Czarna z S-47, biała spod Placu, dziewięćdziesiąt dziewięć lat. Obiekt się ucieszy. Herbaty?”. „Dziękuję, przyniosłem swoją”.',
    clueTag: 'echo-dwa-kwity',
    frequencyHz: 297,
  },
  {
    id: 'echo_cap_zielinski',
    title: 'Pozycja siedemnasta odmawia',
    speaker: 'Stanisław Zieliński',
    year: '1981',
    region: CAPITAL_REGION,
    district: 'srodmiescie',
    interiorId: inside('capital_redakcja'),
    x: 3,
    z: -4,
    accessibleAtWater: 3,
    transcript:
      '(maszyny, ktoś przekrzykuje) „Trzy hektary pokrzyw, panie Zieliński! Za to mieszkanie z balkonem!”. „Ja wiem, że pokrzywy”. „To o co panu chodzi?”. „Tam jest studnia, przy której człowiek zapomina drogę do domu. A pan mi mówi, żebym ją sprzedał komuś, kto będzie to rozlewał do butelek”. (telefon, wykręcanie numeru) „Majka? Spóźnię się. Siądź beze mnie”.',
    clueTag: 'echo-zielinski',
    frequencyHz: 349,
  },
  {
    id: 'echo_cap_wieden',
    title: 'Rozmowa zamiejscowa z Wiedniem',
    speaker: 'Kobieta w budce telefonicznej',
    year: '1987',
    region: CAPITAL_REGION,
    district: 'osiedle_geodetow',
    x: 3012,
    z: -3074,
    accessibleAtWater: 3,
    transcript:
      '„Emil? Po pierwsze, dziękuję za guziki, działają. Po drugie, potrzebuję jeszcze jednego”. (trzaski) „Nie, nie jestem szczęśliwa, jestem skuteczna”. (cisza) „Grasz jeszcze? …To zagraj. Mam monet na cztery minuty”. (daleko, przez pół Europy, altówka) „Fałszujesz w górze. Nie przerywaj”.',
    clueTag: 'echo-wieden',
    frequencyHz: 466,
  },
  {
    id: 'echo_cap_przymrozek',
    title: 'Zapowiadają przymrozek',
    speaker: 'Mecenas Lenc i dyspozytor „Halitu”',
    year: '1987',
    region: CAPITAL_REGION,
    district: 'wzgorze_lacznosci',
    x: 5116,
    z: -4191,
    accessibleAtWater: 3,
    transcript:
      '„Na niedzielę zapowiadają przymrozek. Proszę wysłać dwie solarki”. „Przecież ma być plus pięć, panie mecenasie”. „Zapowiadają przymrozek. Pierwsza na obwodnicę, po wołgę. Druga pod zawory, dwudziesta trzecia, wtedy wszyscy nastawiają wodę”. „A stawka?”. „Osiemset. Z premią, gdyby było ślisko”.',
    clueTag: 'echo-przymrozek',
    frequencyHz: 205,
  },
];

// ─────────────────────────────────────────────────────────────────────────────
//  8 miejsc
// ─────────────────────────────────────────────────────────────────────────────

export const CAPITAL_POIS: Array<DistrictTagged<PoiDef>> = [
  {
    id: 'poi_cap_slup',
    title: 'Słup ogłoszeniowy na Placu Wyborczym',
    region: CAPITAL_REGION,
    district: 'srodmiescie',
    x: 6474,
    z: -2542,
    accessibleAtWater: 3,
    category: 'sign',
    inspectionText:
      'Kowal z lewej, Radecki z prawej. Ktoś odkleił róg i widać starsze warstwy: cyrk, szczepienia, pożyczka narodowa, na samym dole obwieszczenie z grudnia 1981 roku. Klej był na soli, więc papier nie wyblakł. Miasto wszystko tu ma, wystarczy zdrapać.',
  },
  {
    id: 'poi_cap_krysztal',
    title: 'Pomnik „Sól Tej Ziemi”',
    region: CAPITAL_REGION,
    district: 'srodmiescie',
    x: 6500,
    z: -2460,
    accessibleAtWater: 3,
    category: 'memory',
    inspectionText:
      'Kryształ przywieziono z S-47 na dziesięciolecie. Dzieci przykładają do niego ucho i mówią, że słychać tupanie. Dorośli mówią, że to tramwaj. W tej części miasta tramwaj nie jeździ.',
  },
  {
    id: 'poi_cap_fontanna',
    title: 'Fontanna solankowa',
    region: CAPITAL_REGION,
    district: 'park_miejski',
    x: 7125,
    z: -1615,
    accessibleAtWater: 3,
    category: 'memory',
    inspectionText:
      'Biała sól osiada na brzegu i dzieci zlizują ją z palców. Jeżeli stanąć w czwartek po szesnastej i dobrze posłuchać, w plusku powtarza się chrzęst torebki i chrząknięcie kogoś, kto zaraz ma wstać, ale nie wstaje.',
  },
  {
    id: 'poi_cap_foto_dluga',
    title: 'Witryna zakładu Foto-Długa',
    region: CAPITAL_REGION,
    district: 'osiedle_geodetow',
    x: 3012,
    z: -3120,
    accessibleAtWater: 3,
    category: 'sign',
    inspectionText:
      'Komunie, śluby, legitymacje. W rogu wisi cennik, a na nim ołówkiem: „odbitka druga, dla pani doktor, na jej koszt, nie pytać”. Laborant nie zapytał. Za to zapisał, jak wszyscy tutaj, kiedy się boją.',
  },
  {
    id: 'poi_cap_wodowskaz',
    title: 'Wodowskaz stacji wodociągowej',
    region: CAPITAL_REGION,
    district: 'magazyny_halit',
    x: 5622,
    z: -4310,
    accessibleAtWater: 3,
    category: 'ruin',
    inspectionText:
      'Znasz ten model, wisiał na wszystkich posterunkach w dolinie. Na łacie, poniżej stanu wody, zostały czarne pierścienie, w równych odstępach. Próby. Robiono je od lata, po trochu, nocą. Pewnie dlatego kioskarka z rynku trzeci raz pytała dziś, jak masz na imię.',
  },
  {
    id: 'poi_cap_kilometr_14',
    title: 'Czternasty kilometr obwodnicy',
    region: CAPITAL_REGION,
    district: 'lasy',
    x: 1724,
    z: -7060,
    accessibleAtWater: 3,
    category: 'shrine',
    inspectionText:
      'Pobocze, studnia zabita deskami i jabłoń, która w listopadzie ma jeszcze jedno jabłko. W asfalcie czarna plama wielkości dłoni i nic na niej nie rośnie ani nie leży, nawet śnieg. Ktoś przywiązał do barierki skórzany futerał od słuchawek radiowych.',
  },
  {
    id: 'poi_cap_przystanek',
    title: 'Pusty przystanek PKS „Lipowiec”',
    region: CAPITAL_REGION,
    district: 'lasy',
    x: 2600,
    z: -10494,
    accessibleAtWater: 3,
    category: 'memory',
    inspectionText:
      'Na rozkładzie ktoś dopisał kredą: „poniedziałek, 6:10, do taty”. Potem starł. Potem dopisał jeszcze raz. Kreda ma na sobie warstwę szronu, więc od ostatniego razu minęła co najmniej jedna noc.',
  },
  {
    id: 'poi_cap_ujecie_lesne',
    title: 'Leśne ujęcie „Trójka”',
    region: CAPITAL_REGION,
    district: 'lasy',
    x: -3792,
    z: -4588,
    accessibleAtWater: 3,
    category: 'ruin',
    inspectionText:
      'Betonowy krąg i pompa z 1911 roku. Woda jest słodka, a na dnie leży biała sól, jeszcze czysta. Napiłeś się i przez chwilę wyraźnie słyszałeś, jak matka mówi: „Zdejm te buty”. Nikt nie mówił do Ciebie tym tonem od dwudziestu lat.',
  },
];

// ─────────────────────────────────────────────────────────────────────────────
//  10 zeznań
// ─────────────────────────────────────────────────────────────────────────────

export interface CapitalTestimonyDef extends TestimonyDef {
  chapter: number;
  chapterTitle: string;
  /** Pytanie, z którym gracz zostaje po rozdziale. */
  nextQuestion: string;
  /** Numer zwrotu fabularnego, jeśli rozdział go zawiera. */
  twist?: 1 | 2 | 3 | 4;
}

export const CAPITAL_TESTIMONIES: CapitalTestimonyDef[] = [
  {
    id: 'cap_test_1',
    chapter: 1,
    chapterTitle: 'Proszę odkręcić wodę',
    title: 'Popielniczka, która słucha',
    personName: 'Andrzej Kowal',
    year: '1987',
    cluePair: ['art_cap_pluskwa', 'echo_cap_gabinet'],
    summary:
      'W gabinecie burmistrza siedzi podsłuch na krysztale białej soli. Kowal odkręcał krany, żeby go zagłuszyć, a kryształ słuchał właśnie wody.',
    fullText:
      'Pluskwa nie ma baterii, tylko okruch soli takiej jak w S-47. Echo: trzy krany, zupa szczawiowa i odłożony ołówek. Każde słowo, które Kowal powierzył szumowi, szło rurami prosto do kogoś, kto notował. Miasto wskazuje palcem na Radeckiego, bo do niego najbardziej pasuje.',
    hint: 'Popielniczka na biurku burmistrza i to, co pamiętają umywalki na drugim piętrze Ratusza.',
    nextQuestion: 'Czy podsłuch założył komisarz Radecki?',
  },
  {
    id: 'cap_test_2',
    chapter: 2,
    chapterTitle: 'Zimny trop',
    title: 'Ucho dla obu stron',
    personName: 'Wiktor Radecki',
    year: '1987',
    cluePair: ['art_cap_zyrandol', 'echo_cap_radecki'],
    summary:
      'Radecki też jest podsłuchiwany, tym samym wiedeńskim sprzętem na dolinnej soli. Ktoś słucha obu kandydatów i nie chce zwycięstwa żadnego z nich.',
    fullText:
      'Dwa identyczne guziki z grawerem „E. Kessler, Wien” i kluczem wiolinowym z drutu. Echo: komisarz próbuje przemówienia na psie, a po drugiej stronie ktoś oddycha i prawie się śmieje. Wróg by się nie uśmiechnął. Główny podejrzany właśnie został drugą ofiarą.',
    hint: 'Lampa w namiocie sztabowym Radeckiego i echo na placu, tuż obok.',
    nextQuestion: 'Kto słucha obu? I kto przysyła Mai koperty z parku?',
    twist: 1,
  },
  {
    id: 'cap_test_3',
    chapter: 3,
    chapterTitle: 'Same czwartki',
    title: 'Człowiek, który stawał czternaście kroków dalej',
    personName: 'Kamil „Sowa” Brzeziński',
    year: '1987',
    cluePair: ['art_cap_koperty', 'echo_cap_migawka'],
    summary:
      'Zdjęcia robi Kamil Brzeziński, były technik łączności. Fotografuje wyłącznie w czwartki i mówi do Kowala „dobry wieczór”. Czerwone kreski dodaje ktoś inny.',
    fullText:
      'Koperty: jedenaście czwartków, ta sama odległość, stempel „odb. x2”. Echo: liczone kroki, „panie Andrzeju”, a na końcu „bez odbioru”. Tak mówi zawodowiec od radia i ktoś, kto się wstydzi. Jedną odbitkę zabiera on. Drugą kupuje ręka z ołówkiem i linijką.',
    hint: 'Koperty, które Maja trzymała w torbie, i echo przy fontannie w Parku Miejskim.',
    nextQuestion: 'Dla kogo Sowa robi te zdjęcia?',
  },
  {
    id: 'cap_test_4',
    chapter: 4,
    chapterTitle: 'Puste miejsce na ławce',
    title: 'Zdjęcia dla Niny',
    personName: 'Nina Kowal',
    year: '1987',
    cluePair: ['art_cap_szalik', 'echo_cap_nina'],
    summary:
      'Nina Kowal żyje w chatce nad Jeziorem Północnym. Fotografie, których jej ojciec śmiertelnie się boi, są jedynym sposobem, w jaki córka umie za nim tęsknić.',
    fullText:
      'Szalik wyprany, zacerowany, z czarną solą na frędzlach. Rząd zdjęć ławki o każdej porze roku. Echo: lewa ręka na klawiszach i pytanie, kto kupuje kasztany i ich nie je. Burmistrz sprawdza podwozie lusterkiem, bo ktoś go śledzi. Śledzi go własne dziecko i martwi się, że schudł.',
    hint: 'Ganek chatki na północ od jeziora, za wsią Lipowiec. Idź sam i w dzień.',
    nextQuestion: 'Co się stało na czternastym kilometrze?',
    twist: 2,
  },
  {
    id: 'cap_test_5',
    chapter: 5,
    chapterTitle: 'Czternasty kilometr',
    title: 'Jedenaście minut ciszy',
    personName: 'Załoga wołgi WKA 0081',
    year: '1984',
    cluePair: ['art_cap_lakier', 'echo_cap_11_minut'],
    summary:
      'W listopadzie 1984 roku w służbową wołgę wjechała solarka „Halitu” z czarną solanką. Za kierownicą siedziała kobieta, która wzywała pomocy, numerując zdania. Nie ma jej w żadnych aktach.',
    fullText:
      'Wrak: pomarańczowy lakier, fotel kierowcy przysunięty dla osoby niewysokiej, sól na pedale sprzęgła. Taśma: „Po pierwsze, dziecko nie oddycha. Po drugie…”. Dyżurny jedenaście minut odpowiadał regulaminem, a czarna sól brała sobie z prawej dłoni Niny wszystkie nuty, których się nauczyła. Potem rzucił słuchawki i pobiegł.',
    hint: 'To, co stoi pod plandeką u Bogdana, i szpula w podsłuchowni, trzy razy skasowana i ani razu skutecznie.',
    nextQuestion: 'Dlaczego ktoś chciał zatrzymać Ninę? Co znalazła w biurku ojca?',
  },
  {
    id: 'cap_test_6',
    chapter: 6,
    chapterTitle: 'Zielony atrament',
    title: 'Dekret 47/81',
    personName: 'Andrzej Kowal i mecenas Lenc',
    year: '1981',
    cluePair: ['art_cap_dekret', 'echo_cap_narada_1981'],
    summary:
      'Dzień po wprowadzeniu stanu wojennego Kowal oddał „Halitowi” grunty pod obwodnicę. Pod gruntami biegnie żyła soli pamięci. Upartych właścicieli zabrano z domów tej samej nocy.',
    fullText:
      'Działki układają się w żyłę, a nie w drogę. Echo: kalosze na wycieraczce, pytanie o studnie, stalówka. I propozycja, żeby Kowal zatrzymał sobie jedno nazwisko, a potem cisza, za długa jak na odmowę. Kowal nie boi się przegranej. Boi się, że ktoś przeczyta załącznik na głos, i trochę na to liczy.',
    hint: 'Słupek osnowy na Osiedlu Słonecznym (użyj sonaru) i echo przed portykiem Ratusza.',
    nextQuestion: 'Po co „Halitowi” żyła pod miastem właśnie teraz, przed wyborami?',
    twist: 3,
  },
  {
    id: 'cap_test_7',
    chapter: 7,
    chapterTitle: 'Miasto na jednej żyle',
    title: 'Klarówka',
    personName: 'Spółka „Halit”, dawniej Obiekt 04',
    year: '1987',
    cluePair: ['art_cap_ksiega_solna', 'echo_cap_dwa_kwity'],
    summary:
      '„Halit” to cywilny szyld Obiektu 04 i opłaca obie kampanie. W noc wyborczą wleje do wodociągów destylat czarnej soli. Miasto zapomni ostatnie sześć lat i odda złoże na dziewięćdziesiąt dziewięć.',
    fullText:
      'Rzeka w dolinie brała imiona pojedynczo. Sanatorium brało ludzi na sale. Dyrektor S-47 sprzedawał rdzenie na sztuki. Tu policzono to hurtem: 0,4 litra herbaty na głowę, godzina 23:00. Dwa kwity w rubryce „kultura”, bo jest obojętne, kto wygra, skoro w poniedziałek nikt nie będzie pamiętał, przeciwko czemu głosował.',
    hint: 'Księga ukryta między rurami stacji wodociągowej i echo pod zbiornikami Huty Solnej.',
    nextQuestion: 'Czyje nazwiska miały zniknąć z pamięci miasta?',
    twist: 3,
  },
  {
    id: 'cap_test_8',
    chapter: 8,
    chapterTitle: 'Trzy hektary pokrzyw',
    title: 'Pozycja siedemnasta',
    personName: 'Stanisław Zieliński, ojciec Mai',
    year: '1981',
    cluePair: ['art_cap_lista_odpis', 'echo_cap_zielinski'],
    summary:
      'Na liście z 1981 roku jest ojciec Mai. Nie zabrano go za ulotki, tylko za studnię, której nie chciał sprzedać. Teraz musisz zdecydować, czy i jak jej o tym powiesz.',
    fullText:
      'Odpis: „Bo córka będzie chciała kiedyś gdzieś usiąść”. Echo: zecer przekrzykuje maszyny i tłumaczy urzędnikowi, dlaczego nie sprzedaje się studni, przy której człowiek zapomina drogę do domu. Potem dzwoni do córki, że się spóźni. To był ten telefon.',
    hint: 'Szuflada „NIE TERAZ” w archiwum „Kuriera” i echo między maszynami zecerni.',
    nextQuestion: 'Kto rysuje czerwone kreski i pisze na maszynie z przerwanym „ł”?',
  },
  {
    id: 'cap_test_9',
    chapter: 9,
    chapterTitle: 'Czwarta filiżanka',
    title: 'Ta, która słuchała z miłości',
    personName: 'dr Helena Morawska',
    year: '1987',
    cluePair: ['art_cap_kalka', 'echo_cap_wieden'],
    summary:
      'Podsłuchy, koperty i groźby to dzieło Heleny, najstarszej przyjaciółki Kowala. Chce go zhańbić, żeby „Halit” nie miał po co go zabijać. Trzy lata temu to ona prowadziła wołgę.',
    fullText:
      'Kalka: pod groźbami, najgłębiej, kartka pożegnalna Niny, napisana tą samą maszyną. Echo: „Po pierwsze, dziękuję za guziki”. Ta sama numeracja co na taśmie z czternastego kilometra. Helena sądzi, że Nina nie żyje, i nie wie, że kreśliła czerwone linie na zdjęciach robionych dla niej. Nikt w tej sprawie nie kłamał ze złości.',
    hint: 'Biurko szefowej sztabu w Ratuszu i budka telefoniczna na Osiedlu Słonecznym.',
    nextQuestion: 'Czy istnieje coś, co mogłoby ją zatrzymać?',
    twist: 4,
  },
  {
    id: 'cap_test_10',
    chapter: 10,
    chapterTitle: 'Noc wyborcza',
    title: 'Pozycja trzydziesta druga',
    personName: 'Andrzej Kowal i Helena Morawska',
    year: '1981 / 1987',
    cluePair: ['art_cap_lista_oryginal', 'echo_cap_przymrozek'],
    summary:
      'Kowal podpisał trzydzieści jeden nazwisk, żeby skreślić trzydzieste drugie: Heleny. Dziś w nocy wyjadą dwie solarki, jedna po niego, druga pod zawory. Czas iść na taras.',
    fullText:
      'Oryginał: zielona kreska i „za tę jedną ręczę osobiście”. On ocalił ją i nie powiedział, ona ratuje jego i nie mówi. Echo: „zapowiadają przymrozek”, plus pięć stopni, osiemset złotych. O dwudziestej trzeciej całe miasto nastawi wodę na herbatę. Masz w kieszeni jedyny papier, który może to wszystko odwrócić, i dwoje ludzi, którzy od czterdziestu lat boją się ze sobą porozmawiać.',
    hint: 'Domek myśliwski na północy, pod głuszcem, i echo przed stacją łączności.',
    nextQuestion: 'Komu zaufasz? I kto zdążył zaufać Tobie?',
    twist: 4,
  },
];

// ─────────────────────────────────────────────────────────────────────────────
//  6 zadań osobistych
// ─────────────────────────────────────────────────────────────────────────────

export interface CapitalSideQuestDef extends Omit<SideQuestDef, 'giverNpc'> {
  giverNpc: SideQuestDef['giverNpc'];
  characterId: CapitalCharacterId;
  /** Minimalna więź, przy której postać poprosi o pomoc. */
  requiredBond: number;
  /** Flaga ustawiana po ukończeniu: ostatni punkt więzi z tą postacią. */
  completionFlag: string;
  rewardZloty: number;
  rewardSalt: number;
  rewardXp: number;
  /** Dodatkowo wymagane odnalezione auto z `BARN_FIND_CARS`. */
  requiredCarId?: BarnFindCarId;
}

const giver = (id: CapitalCharacterId): SideQuestDef['giverNpc'] => id as unknown as SideQuestDef['giverNpc'];

export const CAPITAL_SIDE_QUESTS: CapitalSideQuestDef[] = [
  {
    id: 'quest_cap_maja',
    title: 'Ostatni wiersz w składzie',
    giverNpc: giver('maja'),
    characterId: 'maja',
    region: CAPITAL_REGION,
    requiredBond: 2,
    description:
      'Ojciec Mai miał drugą drukarnię, gdzieś w chatce na Puszczy. Odszukaj jego wierszownik i posłuchaj w zecerni, co powiedział tamtego wieczoru. Maja twierdzi, że potrzebuje tego do artykułu. Nie patrzy Ci przy tym w oczy.',
    requiredClues: ['art_cap_wierszownik', 'echo_cap_zielinski'],
    completionText:
      'Maja odbiła wiersz na odwrocie serwetki i długo trzymała ją pod światło. „Spóźnił się” – powiedziała. – „Prawie sześć lat. Ale dojechał”. Serwetka wisi teraz w „Mozaice”, oprawiona, między koncesją a cennikiem lodów.',
    completionFlag: 'bond_maja_5',
    rewardZloty: 6500,
    rewardSalt: 45,
    rewardXp: 180,
  },
  {
    id: 'quest_cap_sowa',
    title: 'Dwunasta minuta',
    giverNpc: giver('sowa'),
    characterId: 'sowa',
    region: CAPITAL_REGION,
    requiredBond: 2,
    description:
      'Kamil chce dograć na taśmie ciąg dalszy. Jedenaście minut ciszy już tam jest, brakuje tego, co było potem. Posłuchaj z nim szpuli z 1984 roku i zanieś mu szalik, w który zawinął Ninę, zanim odpalił motocykl.',
    requiredClues: ['echo_cap_11_minut', 'art_cap_szalik'],
    completionText:
      'Nagrał to jednym tchem: buty na schodach, śnieg, wełna, silnik. Na końcu powiedział do mikrofonu: „Dwunasta minuta. Zgłaszam się”. Biała sól wzięła to za pierwszym razem i nie da się już tego skasować.',
    completionFlag: 'bond_sowa_5',
    rewardZloty: 5000,
    rewardSalt: 60,
    rewardXp: 180,
  },
  {
    id: 'quest_cap_helena',
    title: 'Możliwe, tylko jeszcze nie dziś',
    giverNpc: giver('helena'),
    characterId: 'helena',
    region: CAPITAL_REGION,
    requiredBond: 3,
    description:
      'Na daczy na Wzgórzach Wschodnich od trzech lat leżą nuty. Helena nie umie po nie pojechać, bo ganek ma schodki. Przywieź je i sprawdź przy leśnej chatce, czy ktoś wciąż myli się w dwudziestym trzecim takcie.',
    requiredClues: ['art_cap_nuty', 'echo_cap_nina'],
    completionText:
      'Helena dopisała ołówkiem palcowanie do dwudziestego trzeciego taktu i oddała Ci nuty bez słowa komentarza. Dopiero w drzwiach powiedziała: „Proszę jej przekazać, że to jest to «dziś»”. Tydzień później w tym takcie nikt się już nie pomylił.',
    completionFlag: 'bond_helena_5',
    rewardZloty: 7000,
    rewardSalt: 50,
    rewardXp: 200,
  },
  {
    id: 'quest_cap_kowal',
    title: 'Trzydzieści sześć listów',
    giverNpc: giver('kowal'),
    characterId: 'kowal',
    region: CAPITAL_REGION,
    requiredBond: 2,
    description:
      'Poczta na Osiedlu Słonecznym wyrzuca przesyłki nieodebrane przez trzy lata. Kowal wstydzi się po nie pójść, bo pani z okienka przestała już mówić „może jutro”. Odbierz listy i zajrzyj na ławkę, czy została torebka.',
    requiredClues: ['art_cap_poste_restante', 'art_cap_kasztany'],
    completionText:
      'Kowal przeliczył koperty i odłożył jedną, najgrubszą. „W tej są buty. To znaczy paragon”. Resztę przewiązał taśmą mierniczą i poprosił, żebyś przechował je u siebie. „Pan prędzej ją spotka. Ja mam za krótką taśmę”.',
    completionFlag: 'bond_kowal_5',
    rewardZloty: 8000,
    rewardSalt: 40,
    rewardXp: 180,
  },
  {
    id: 'quest_cap_radecki',
    title: 'Samowolne oddalenie Paragrafa',
    giverNpc: giver('radecki'),
    characterId: 'radecki',
    region: CAPITAL_REGION,
    requiredBond: 1,
    description:
      'Paragraf zniknął w nocy. Radecki ogłosił to jako „samowolne oddalenie funkcjonariusza” i od rana chodzi po mieście z kiełbasą w kieszeni munduru. Znajdź obrożę i sprawdź, co pies pilnował przy wodociągach.',
    requiredClues: ['art_cap_obroza', 'echo_cap_dwa_kwity'],
    completionText:
      'Pies spał pod zaworem numer trzy i nie dał nikomu podejść oprócz Ciebie. Radecki kucnął, zapiął mu obrożę i długo nie wstawał. „Wniosek o odznaczenie” – powiedział w końcu. – „I o przywrócenie do służby. Bezterminowo”.',
    completionFlag: 'bond_radecki_3',
    rewardZloty: 5500,
    rewardSalt: 40,
    rewardXp: 150,
  },
  {
    id: 'quest_cap_bogdan',
    title: 'Zawiozę Lusię nad morze',
    giverNpc: giver('bogdan'),
    characterId: 'bogdan',
    region: CAPITAL_REGION,
    requiredBond: 1,
    description:
      'Bogdan ma szkic, jedną śrubkę M6 i dwadzieścia siedem lat opóźnienia. Odnajdź w Północnym Borze Syrenę Sport i przywieź mu ślad pomarańczowego lakieru, bo mówi, że nie wsiądzie do takiego auta z nieczystym sumieniem.',
    requiredClues: ['art_cap_szkic_syreny', 'art_cap_lakier'],
    requiredCarId: 'syrena_sport',
    completionText:
      'Śrubka weszła na swoje miejsce bez jednego zgrzytu. Bogdan otworzył drzwi od strony pasażera, poczekał dokładnie tyle, ile trzeba, żeby ktoś zebrał sukienkę, i zamknął je delikatnie. „Lusia mówi, że ciasno” – zameldował. – „To dobrze. Będzie bliżej”.',
    completionFlag: 'bond_bogdan_3',
    rewardZloty: 9000,
    rewardSalt: 30,
    rewardXp: 220,
  },
];

// ─────────────────────────────────────────────────────────────────────────────
//  5 porzuconych klasyków
// ─────────────────────────────────────────────────────────────────────────────

export type BarnFindCarId =
  | 'syrena_sport'
  | 'stratopolonez'
  | 'warszawa_210'
  | 'mercedes_w123'
  | 'porsche_911_pewex';

export interface BarnFindPart {
  name: string;
  costZloty: number;
}

export interface BarnFindCar {
  id: BarnFindCarId;
  name: string;
  year: number;
  /** Wartość kolekcjonerska po renowacji. */
  valueZloty: number;
  /** m/s, w tej samej skali co `VehicleDef.maxSpeed`. */
  maxSpeed: number;
  garageX: number;
  garageZ: number;
  garageLabel: string;
  /** Łączny koszt części i robocizny, równy sumie `parts`. */
  restoreCostZloty: number;
  /** Biała sól do przywrócenia „pamięci” silnika. */
  restoreCostSalt: number;
  parts: BarnFindPart[];
  /** Jednorazowa nagroda za pokaz na Placu Wyborczym. Auto zostaje u gracza. */
  showPremiumZloty: number;
  /** Cena przy sprzedaży kolekcjonerowi. Auto przepada. */
  collectorOfferZloty: number;
  storyNote: string;
  bogdanLine: string;
  colorHex: string;
}

export const BARN_FIND_CARS: BarnFindCar[] = [
  {
    id: 'syrena_sport',
    name: 'FSO Syrena Sport 1960 (Jedyny Ocalały Prototyp)',
    year: 1960,
    valueZloty: 450000,
    maxSpeed: 36,
    garageX: 3200,
    garageZ: -8900,
    garageLabel: 'Zarośnięta stodoła w Północnym Borze',
    restoreCostZloty: 52000,
    restoreCostSalt: 90,
    parts: [
      { name: 'Laminat na przednie nadkola', costZloty: 21000 },
      { name: 'Dwa cylindry boksera z Żerania', costZloty: 19000 },
      { name: 'Chromowana listwa progowa', costZloty: 12000 },
    ],
    showPremiumZloty: 95000,
    collectorOfferZloty: 450000,
    storyNote:
      'Oficjalnie pocięto ją na oczach komisji. Komisja podpisała protokół w stołówce, a trzech ślusarzy wywiozło „złom” na lawecie przykrytej sianem. Przez dwadzieścia siedem lat ktoś co wiosnę wymieniał siano na świeże. Na siedzeniu pasażera leży zasuszony bukiecik i kartka: „Poczekaj na nas”.',
    bogdanLine: 'Nie dotykaj jeszcze. Daj jej najpierw popatrzeć, kto przyszedł.',
    colorHex: '#b03a30',
  },
  {
    id: 'stratopolonez',
    name: 'FSO Stratopolonez 2.4 V6 (Lancia Stratos Rally)',
    year: 1978,
    valueZloty: 390000,
    maxSpeed: 48,
    garageX: -4200,
    garageZ: -6800,
    garageLabel: 'Stara leśna szopa w Puszczy Zachodniej',
    restoreCostZloty: 65000,
    restoreCostSalt: 110,
    parts: [
      { name: 'Uszczelki głowicy V6 z rozbitego Stratosa', costZloty: 31000 },
      { name: 'Skrzynia pięciobiegowa', costZloty: 22000 },
      { name: 'Pokrywa silnika z wlotami powietrza', costZloty: 12000 },
    ],
    showPremiumZloty: 85000,
    collectorOfferZloty: 390000,
    storyNote:
      'Z zewnątrz Polonez po ciężkich przejściach. Za fotelami silnik z włoskiej rajdówki. Kierowca testowy zjechał nim z odcinka specjalnego w sam las, zatrzymał się w szopie, żeby przeczekać deszcz, i nigdy nie przyznał, gdzie. Powiedział tylko, że przez cztery minuty był najszybszym człowiekiem w kraju i chciałby, żeby tak zostało.',
    bogdanLine: 'To jest Polonez, który uwierzył w siebie. Ostrożnie z gazem, on ci uwierzy też.',
    colorHex: '#c8452b',
  },
  {
    id: 'warszawa_210',
    name: 'FSO Warszawa 210 Ghia Prototyp',
    year: 1964,
    valueZloty: 320000,
    maxSpeed: 34,
    garageX: 10800,
    garageZ: -5400,
    garageLabel: 'Opuszczony garaż na północno-wschodnim skraju miasta',
    restoreCostZloty: 44000,
    restoreCostSalt: 70,
    parts: [
      { name: 'Szyba przednia, gięta na zamówienie w hucie', costZloty: 18000 },
      { name: 'Komplet tapicerki w kolorze kości słoniowej', costZloty: 14000 },
      { name: 'Chłodnica i przewody', costZloty: 12000 },
    ],
    showPremiumZloty: 70000,
    collectorOfferZloty: 320000,
    storyNote:
      'Tak miała wyglądać przyszłość: sześć osób, dużo szkła i bagażnik na całą rodzinę z psem. Program zamknięto jednym telefonem. Dyrektor, który go odebrał, zabrał auto zamiast odprawy i jeździł nim w kółko po garażu, w niedziele, w kapeluszu. Na liczniku jest czterdzieści jeden kilometrów. Same zakręty.',
    bogdanLine: 'Przyszłość, proszę ciebie. Stoi, kurzy się, a wystarczyło nie odbierać telefonu.',
    colorHex: '#35587a',
  },
  {
    id: 'mercedes_w123',
    name: 'Mercedes-Benz W123 280E „Beczka” Dyplomatyczny',
    year: 1981,
    valueZloty: 180000,
    maxSpeed: 41,
    garageX: 9600,
    garageZ: 1900,
    garageLabel: 'Garaż przy zapomnianej willi, południowy wschód',
    restoreCostZloty: 32000,
    restoreCostSalt: 45,
    parts: [
      { name: 'Wtrysk mechaniczny z Pewexu', costZloty: 15000 },
      { name: 'Opony, komplet zachodni', costZloty: 9000 },
      { name: 'Zamek schowka (stary trzeba rozwiercić)', costZloty: 8000 },
    ],
    showPremiumZloty: 42000,
    collectorOfferZloty: 180000,
    storyNote:
      'Należał do attaché, który 12 grudnia 1981 roku pojechał „na dwa dni w góry”. Wrócił piechotą i poprosił o inne nazwisko. W zamkniętym schowku jest wizytówka mecenasa Lenca, mapa z żyłą zaznaczoną na biało i niewysłana depesza: „Tu nie chodzi o politykę. Tu chodzi o wodę”.',
    bogdanLine: 'Milion kilometrów wytrzyma. Jego właściciel nie wytrzymał jednego weekendu.',
    colorHex: '#1b1b1e',
  },
  {
    id: 'porsche_911_pewex',
    name: 'Porsche 911 Carrera 3.2 „Pewex 1986”',
    year: 1986,
    valueZloty: 420000,
    maxSpeed: 47,
    garageX: 4800,
    garageZ: 5200,
    garageLabel: 'Ukryta stodoła na skraju południowych pól',
    restoreCostZloty: 60000,
    restoreCostSalt: 80,
    parts: [
      { name: 'Sprzęgło i linki, przesyłka z Wiednia', costZloty: 26000 },
      { name: 'Reflektory, para', costZloty: 16000 },
      { name: 'Lakierowanie, pięć warstw', costZloty: 18000 },
    ],
    showPremiumZloty: 90000,
    collectorOfferZloty: 420000,
    storyNote:
      'Główna wygrana w loterii Pewexu z 1986 roku. Wygrała ją woźna z podstawówki numer cztery, pani Krystyna. Nie miała prawa jazdy ani komu powiedzieć. W każdą sobotę przychodziła tu z drożdżówką, siadała za kierownicą i słuchała radia. W popielniczce leżą okruchy i spis miejsc, do których kiedyś pojedzie. Pierwsze: „morze, ale w lutym, bo pusto”.',
    bogdanLine: 'Pani Krysia dalej sprząta w czwórce. Jak skończymy, podjedź po nią. Nie po szkołę. Po nią.',
    colorHex: '#d8d2c2',
  },
];

// ─────────────────────────────────────────────────────────────────────────────
//  12 chatek w lasach (pozycje zgodne z CAPITAL_FOREST_CABINS w CapitalWorldBuilder.ts)
// ─────────────────────────────────────────────────────────────────────────────

export type AntiqueKind = 'szklo' | 'metal' | 'papier' | 'radio' | 'solny_relikt';

export interface ForestCabinFind {
  id: string;
  name: string;
  kind: AntiqueKind;
  /** Kryształy białej soli znalezione razem z przedmiotem. */
  saltCrystals: number;
  /** Bazowa cena skupu w kantorze „Salina”. */
  sellZloty: number;
}

export interface ForestCabin {
  id: string;
  name: string;
  x: number;
  z: number;
  description: string;
  secretTitle: string;
  secretText: string;
  find: ForestCabinFind;
  linkedCharacter?: CapitalCharacterId | 'nina';
}

export const FOREST_CABINS: ForestCabin[] = [
  {
    id: 'cabin_01',
    name: 'Chata Pompiarza',
    x: -3800,
    z: -4600,
    description: 'Stoi nad starym ujęciem wody. Klamka jest ciepła, chociaż nikt tu nie mieszka od wojny.',
    secretTitle: 'Dyżur bez końca',
    secretText:
      'W zeszycie dyżurów ostatni pompiarz pisał co noc: „biała czysta”. 3 czerwca tego roku ktoś innym pismem dopisał: „próba czarnej, 5 litrów”, a pod spodem pompiarz, który nie żyje od 1949 roku, odnotował: „nie pić”.',
    find: { id: 'find_cabin_01', name: 'Mosiężny wodomierz z 1911 roku', kind: 'metal', saltCrystals: 6, sellZloty: 3200 },
  },
  {
    id: 'cabin_02',
    name: 'Domek Dwóch Kapitanów',
    x: -6900,
    z: -1200,
    description: 'Dwa fotele, jedna szachownica, partia przerwana w połowie. Kurz leży wszędzie oprócz figur.',
    secretTitle: 'Remis z 1939 roku',
    secretText:
      'Dwaj oficerowie grali tu w ostatni weekend sierpnia. Kto przegra, ten zostaje i pilnuje domu. Zaproponowali sobie remis jednocześnie, na dwóch kartkach, i żaden nie zdążył przeczytać drugiej.',
    find: { id: 'find_cabin_02', name: 'Czarny goniec z kości', kind: 'solny_relikt', saltCrystals: 4, sellZloty: 4100 },
    linkedCharacter: 'radecki',
  },
  {
    id: 'cabin_03',
    name: 'Chatka Zecera',
    x: -5600,
    z: 2800,
    description: 'Pachnie farbą drukarską. Trzecia deska od pieca ugina się inaczej niż reszta.',
    secretTitle: 'Drukarnia pod podłogą',
    secretText:
      'Stanisław Zieliński drukował tu po nocach książeczkę dla dzieci: „O dziewczynce, która zawsze czekała z kolacją”. Nakład: jeden egzemplarz. Na okładce Maja, lat sześć, z wielką kokardą i miną redaktorki naczelnej.',
    find: { id: 'find_cabin_03', name: 'Garść ołowianych czcionek „ń”', kind: 'metal', saltCrystals: 5, sellZloty: 2800 },
    linkedCharacter: 'maja',
  },
  {
    id: 'cabin_04',
    name: 'Szałas Radiowców',
    x: -9200,
    z: -5200,
    description: 'Antena zrobiona z ramy rowerowej celuje dokładnie w nic.',
    secretTitle: 'Stacja „Dobranoc”',
    secretText:
      'Trzech nastolatków nadawało stąd zimą 1982 roku bajki dla dzieci internowanych. Kto miał dyżur na nasłuchu i powinien był ich namierzyć, w raporcie wpisywał „zakłócenia atmosferyczne”. Trzydzieści cztery wieczory zakłóceń. Podpis: K. Brzeziński.',
    find: { id: 'find_cabin_04', name: 'Lampa nadawcza GU-50', kind: 'radio', saltCrystals: 5, sellZloty: 5200 },
    linkedCharacter: 'sowa',
  },
  {
    id: 'cabin_05',
    name: 'Zielna Izba',
    x: -2400,
    z: -9600,
    description: 'Pęki ziół pod sufitem, każdy podpisany. Pięć z nich leczy to samo, a szósty „żal”.',
    secretTitle: 'Przepis na pamiętanie',
    secretText:
      'Zielarka przyjmowała wdowy z całego powiatu. Szczypta białej soli pod język i mąż odzywał się raz, na pożegnanie. W zeszycie ma dopisane: „drugi raz nie dawać. Drugi raz to już nie on, tylko ty”.',
    find: { id: 'find_cabin_05', name: 'Słój białej soli z lipcem w środku', kind: 'szklo', saltCrystals: 12, sellZloty: 3600 },
  },
  {
    id: 'cabin_06',
    name: 'Chatka Niny',
    x: 1800,
    z: -12200,
    description: 'Jedyny komin w okolicy, który nie dymi za dnia. Na ganku ślad opony motocykla, starannie zamieciony.',
    secretTitle: 'Rozkład jazdy do domu',
    secretText:
      'Pod pianinem leży walizka spakowana na jedną osobę. Na wieku kredą dopisywano daty, trzy lata poniedziałków, i każdy skreślono. Ostatni nie jest skreślony. To jutrzejszy tydzień.',
    find: { id: 'find_cabin_06', name: 'Kamerton A440 obrośnięty solą', kind: 'solny_relikt', saltCrystals: 8, sellZloty: 4400 },
    linkedCharacter: 'nina',
  },
  {
    id: 'cabin_07',
    name: 'Domek Myśliwski „Pod Głuszcem”',
    x: 7200,
    z: -10400,
    description: 'Trofea na ścianach mają poodwracane łby. Kto tu nocuje, nie lubi, jak się na niego patrzy.',
    secretTitle: 'Komisarz, który nie strzela',
    secretText:
      'Książka polowań Wiktora Radeckiego, dwanaście sezonów. W rubryce „zdobycz” za każdym razem: „brak”. W rubryce „uwagi”: „sarna, młoda, przyszła blisko. Paragraf nie szczekał. Dobry dzień”.',
    find: { id: 'find_cabin_07', name: 'Srebrna piersiówka z grawerem „Odmaszerować”', kind: 'metal', saltCrystals: 4, sellZloty: 4800 },
    linkedCharacter: 'radecki',
  },
  {
    id: 'cabin_08',
    name: 'Dacza Doktor Morawskiej',
    x: 12900,
    z: -6400,
    description: 'Biały ganek, trzy schodki. Na pierwszym leżą zeschłe liście, na drugim i trzecim nikt nie stanął od lat.',
    secretTitle: 'Łóżko dla gościa',
    secretText:
      'Pościel zmieniona w listopadzie 1984 roku i nigdy nieużyta. Na poduszce karteczka: „Ninko, rano zrobię naleśniki i pójdziemy do niego razem. Śpij”. Obok drugi, starszy bilet: Wiedeń, jedna osoba, bez powrotu, niewykorzystany.',
    find: { id: 'find_cabin_08', name: 'Metronom Wittner, Wiedeń', kind: 'szklo', saltCrystals: 6, sellZloty: 5600 },
    linkedCharacter: 'helena',
  },
  {
    id: 'cabin_09',
    name: 'Ostatni Przystanek Przemytnika',
    x: -10400,
    z: 10200,
    description: 'Na drzwiach dzwonek z tramwaju. Pod łóżkiem trzy pary butów w różnych rozmiarach, wszystkie na lewą nogę.',
    secretTitle: 'Kawa dla położnej',
    secretText:
      'Przemytnik woził tędy kawę, dżinsy i insulinę. W rachunkach kawa ma cenę, dżinsy mają cenę, a przy insulinie zawsze stoi: „oddadzą, jak będą mogli”. Siedemdziesiąt dwa nazwiska. Nikt nie oddał, on nie upominał.',
    find: { id: 'find_cabin_09', name: 'Puszka kawy z 1979 roku, nieotwarta', kind: 'szklo', saltCrystals: 3, sellZloty: 3900 },
  },
  {
    id: 'cabin_10',
    name: 'Leśniczówka Solnych Jeleni',
    x: -7600,
    z: 12800,
    description: 'Przed domem lizawka z białej bryły. Zwierzęta przychodzą tu o zmierzchu i stoją, jakby słuchały kazania.',
    secretTitle: 'Stado, które pamięta',
    secretText:
      'Leśniczy zauważył, że jelenie omijają polanę, na której w 1945 roku stał obóz. Żadne z tych zwierząt nie żyło w 1945 roku. „Liżą sól i wiedzą” – zapisał. – „A my mamy archiwa i nie wiemy”.',
    find: { id: 'find_cabin_10', name: 'Poroże z kryształem w rozwidleniu', kind: 'solny_relikt', saltCrystals: 15, sellZloty: 6200 },
  },
  {
    id: 'cabin_11',
    name: 'Dom Budowniczego Placów Zabaw',
    x: -6400,
    z: 8400,
    description: 'Na podwórku karuzela na cztery osoby. Skrzypi, kiedy nie ma wiatru.',
    secretTitle: 'Plan osiedla dla trzydziestu jeden',
    secretText:
      'Rysunki młodego Kowala z 1955 roku: osiedle, w którym każda kuchnia widzi piaskownicę. Na odwrocie, znacznie później, zieloną kreską narysował trzydzieści jeden małych domków i przy żadnym nie postawił płotu.',
    find: { id: 'find_cabin_11', name: 'Teodolit Freiberg w skrzynce', kind: 'metal', saltCrystals: 5, sellZloty: 6800 },
    linkedCharacter: 'kowal',
  },
  {
    id: 'cabin_12',
    name: 'Chata na Krańcu Mapy',
    x: -9800,
    z: 4200,
    description: 'Dalej jest już tylko mgła. Na stole nakryto dla Ciebie, z imienia.',
    secretTitle: 'List z doliny',
    secretText:
      'Kubek stoi na środku stołu, tak jak w domu matki. Pod nim kartka pismem Zofii: „Synku, sól prowadzi wszędzie tam, gdzie ktoś kogoś zostawił. Jak zmęczy cię cudza pamięć, wracaj do swojej. Herbata jest dla ciebie”. Jest gorąca.',
    find: { id: 'find_cabin_12', name: 'Kubek z uszkiem sklejonym na sól', kind: 'solny_relikt', saltCrystals: 20, sellZloty: 7500 },
  },
];

// ─────────────────────────────────────────────────────────────────────────────
//  Zarobek w Solnogrodzie: zdjęcia, kantor, przewozy
// ─────────────────────────────────────────────────────────────────────────────

export interface CapitalPhotoContract {
  id: string;
  title: string;
  clientLine: string;
  brief: string;
  x: number;
  z: number;
  /** Jak blisko punktu trzeba stać, żeby zdjęcie zaliczyć. */
  radius: number;
  /** Zalecana godzina (0–24). Zdjęcie w tym oknie daje premię. */
  bestHours?: [from: number, to: number];
  rewardZloty: number;
  /** Premia w kryształach, gdy w kadrze widać sól. */
  saltBonus: number;
  saltBonusHint: string;
  publishedCaption: string;
}

export const CAPITAL_PHOTO_CONTRACTS: CapitalPhotoContract[] = [
  {
    id: 'photo_cap_dwoch',
    title: 'Dwóch panów, jeden słup',
    clientLine: 'Maja: „Chcę obu na jednej klatce. Niech wreszcie wyglądają, jakby się znali”.',
    brief: 'Sfotografuj słup ogłoszeniowy na Placu Wyborczym tak, żeby plakaty Kowala i Radeckiego patrzyły na siebie.',
    x: 6474,
    z: -2540,
    radius: 14,
    bestHours: [7, 10],
    rewardZloty: 2400,
    saltBonus: 4,
    saltBonusHint: 'Solny nalot na starych warstwach papieru.',
    publishedCaption: 'Fot. Hydro. „Kandydaci w trakcie debaty”. Najcichszej w tej kampanii.',
  },
  {
    id: 'photo_cap_fontanna',
    title: 'Kto się nie boi zimy',
    clientLine: 'Maja: „Coś ładnego. Redaktor naczelny twierdzi, że umiem robić tylko smutne”.',
    brief: 'Solankowa fontanna w Parku Miejskim o zmierzchu, z parą nad wodą. Bez człowieka na ławce. On ma już dość zdjęć.',
    x: 7125,
    z: -1610,
    radius: 22,
    bestHours: [16, 19],
    rewardZloty: 2800,
    saltBonus: 6,
    saltBonusHint: 'Kryształy na brzegu misy.',
    publishedCaption: 'Fot. Hydro. „Fontanna pracuje także w dni wolne”.',
  },
  {
    id: 'photo_cap_solarki',
    title: 'Pomarańczowe w szeregu',
    clientLine: 'Maja: „Tego oficjalnie nie zamawiałam. Zapłacę jako za «krajobraz przemysłowy»”.',
    brief: 'Zbiorniki Huty Solnej „Halit” w jednym kadrze ze stacją wodociągową. Ma być widać, jak blisko siebie stoją.',
    x: 5600,
    z: -4296,
    radius: 26,
    bestHours: [21, 24],
    rewardZloty: 5200,
    saltBonus: 12,
    saltBonusHint: 'Czarny zaciek pod zaworem numer trzy.',
    publishedCaption: 'Fot. Hydro. Podpis zdjęła cenzura. Zdjęcia zapomniała.',
  },
  {
    id: 'photo_cap_krysztal',
    title: 'Ucho przy pomniku',
    clientLine: 'Maja: „Dzieci słuchają kryształu. Dorośli udają, że nie. Złap jedno i drugie”.',
    brief: 'Kryształ „Sól Tej Ziemi” na Placu Wyborczym od południowej strony, kiedy przechodzi przez niego światło.',
    x: 6500,
    z: -2455,
    radius: 18,
    bestHours: [11, 14],
    rewardZloty: 2600,
    saltBonus: 8,
    saltBonusHint: 'Tęcza w wierzchołku kryształu.',
    publishedCaption: 'Fot. Hydro. „Słychać tramwaj” – zapewnia rzecznik prasowy. Tramwaj nie kursuje.',
  },
  {
    id: 'photo_cap_jablon',
    title: 'Ostatnie jabłko listopada',
    clientLine: 'Maja, patrząc w okno: „Podobno przy obwodnicy rośnie jabłoń. Chciałabym wiedzieć, jak wygląda”.',
    brief: 'Jabłoń i zabita deskami studnia na czternastym kilometrze obwodnicy, pole Zielińskich.',
    x: 1724,
    z: -7060,
    radius: 24,
    bestHours: [6, 9],
    rewardZloty: 4500,
    saltBonus: 10,
    saltBonusHint: 'Biały szron, który nie topnieje. To sól.',
    publishedCaption: 'Fot. Hydro. Nie publikowano. Wisi nad biurkiem red. Zielińskiej.',
  },
  {
    id: 'photo_cap_wiec',
    title: 'Okna Ratusza po północy',
    clientLine: 'Maja: „Jedno okno świeci się zawsze. Sprawdź, które. I nie mów mi, jeśli to będzie smutne”.',
    brief: 'Fasada Ratusza nocą, z jednym zapalonym oknem. Stań przy pomniku, wtedy zmieści się wieża z kryształem.',
    x: 6500,
    z: -2500,
    radius: 30,
    bestHours: [23, 24],
    rewardZloty: 3600,
    saltBonus: 5,
    saltBonusHint: 'Kryształ na szczycie wieży zegarowej.',
    publishedCaption: 'Fot. Hydro. „Władza czuwa”. W oknie widać cztery filiżanki.',
  },
  {
    id: 'photo_hill_maszt',
    title: 'Trzysta metrów w pionie',
    clientLine: 'Maja: „Telewizja robi reportaż o nas, my zrobimy o telewizji. Będzie krótszy”.',
    brief: 'Maszt RTCN z odciągami, z podwórka sklepu „Pod Masztem”. Najlepiej o zmierzchu, kiedy zapalają światła dla samolotów.',
    ...hillAt(HILL_SHOPS[3], -12, 9),
    radius: 24,
    bestHours: [16, 19],
    rewardZloty: 4200,
    saltBonus: 6,
    saltBonusHint: 'Biały nalot na odciągach. W tej okolicy sól bierze się nawet z anteny.',
    publishedCaption: 'Fot. Hydro. „Odbiór dobry”. Pod spodem list czytelnika, że wcale nie.',
  },
  {
    id: 'photo_hill_ogorek',
    title: 'Kurs według uznania',
    clientLine: 'Maja: „Podobno jeszcze jeździ. Sfotografuj, zanim ktoś go umyje”.',
    brief: 'Autobus „ogórek” na przystanku przy Szosie Zdrojowej, z walizkami na dachu. Rano, zanim kierowca skończy śniadanie.',
    ...hillAt(HILL_SHOPS[2], 6, 11),
    radius: 14,
    bestHours: [6, 9],
    rewardZloty: 3400,
    saltBonus: 5,
    saltBonusHint: 'Sól na progach. Zdrojowa posypywana od 1962 roku, latem też.',
    publishedCaption: 'Fot. Hydro. „Punktualnie, czyli kiedyś”. Kierowca wyciął i powiesił nad lusterkiem.',
  },
  {
    id: 'photo_hill_kreta',
    title: 'Góra z tarasu',
    clientLine: 'Maja: „Zrób mi pocztówkę. Taką, żeby ciocia uwierzyła, że tu się wypoczywa”.',
    brief: 'Góra na horyzoncie z tarasu widokowego sklepu „Pod Wydmą”. Barierka może zostać w kadrze, ciocia lubi barierki.',
    ...hillAt(HILL_SHOPS[0], 18.5, -4.5),
    radius: 14,
    bestHours: [15, 18],
    rewardZloty: 3000,
    saltBonus: 4,
    saltBonusHint: 'Szczyt pobielony solą. Na pocztówce będzie śniegiem.',
    publishedCaption: 'Fot. Hydro. „Pozdrowienia ze wzgórz”. Nakład pocztówki rozszedł się w kioskach w jeden dzień.',
  },
];

export const CAPITAL_SALT_EXCHANGE = {
  id: 'salt_exchange_salina',
  name: 'Kantor Soli i Antyków „Salina”',
  owner: 'pan Eustachy Halicki',
  x: 6370,
  z: -2310,
  greeting:
    'Kłaniam się. Biała, szara, niebieska? Czarnej nie skupuję, czarną się u mnie zostawia i wychodzi, a potem nie pamięta, po co się przyszło. Proszę położyć na sukno i powiedzieć, po kim to.',
} as const;

export type SaltGradeId = 'sol_szara' | 'sol_biala' | 'sol_niebieska' | 'sol_czarna';

export interface SaltExchangeRate {
  id: SaltGradeId;
  name: string;
  origin: string;
  /**
   * Mnożnik kursu bieżącego. Kurs podstawowy (650–1250 zł za kryształ) liczy `getSaltMarketPrice`
   * z `agriBusiness.ts`, więc oba systemy mówią o tej samej cenie.
   */
  rateMult: number;
  /** Cena orientacyjna przy kursie bazowym 850 zł. */
  baseZlotyPerCrystal: number;
  description: string;
}

export const SALT_EXCHANGE_RATES: SaltExchangeRate[] = [
  {
    id: 'sol_szara',
    name: 'Sól szara, uliczna',
    origin: 'Pobocza obwodnicy i podwórka Huty Solnej',
    rateMult: 0.6,
    baseZlotyPerCrystal: 510,
    description: 'Pamięta głównie opony. Pan Halicki sprzedaje ją taksówkarzom, żeby nie gubili drogi.',
  },
  {
    id: 'sol_biala',
    name: 'Sól biała, pamiętająca',
    origin: 'Dolina, leśne chatki, fontanna w Parku Miejskim',
    rateMult: 1,
    baseZlotyPerCrystal: 850,
    description: 'Zwykły kurs. W środku zazwyczaj czyjś śmiech, stukot naczyń, trzask furtki.',
  },
  {
    id: 'sol_niebieska',
    name: 'Sól niebieska, głosowa',
    origin: 'Rdzenie z Chodnika Jedenastu w S-47',
    rateMult: 1.6,
    baseZlotyPerCrystal: 1360,
    description: 'Mówi pełnymi zdaniami. Zanim ją sprzedasz, posłuchaj, czy nie mówi do Ciebie.',
  },
  {
    id: 'sol_czarna',
    name: 'Sól czarna, zabierająca',
    origin: 'Dolna żyła pod Solnogrodem i partie „Halitu”',
    rateMult: 0,
    baseZlotyPerCrystal: 0,
    description:
      'Kantor przyjmuje ją do zniszczenia i nie płaci ani grosza. Każdy oddany kryształ to jedna szklanka klarówki mniej w niedzielę.',
  },
];

/** Mnożniki skupu znalezisk z leśnych chatek (`ForestCabinFind.sellZloty`). */
export const ANTIQUE_BUYBACK_MULT: Record<AntiqueKind, number> = {
  papier: 0.9,
  szklo: 1,
  metal: 1.05,
  radio: 1.2,
  solny_relikt: 1.35,
};

export function getAntiqueBuybackZloty(find: ForestCabinFind): number {
  return Math.round((find.sellZloty * ANTIQUE_BUYBACK_MULT[find.kind]) / 50) * 50;
}

export interface CapitalCargoRun {
  id: string;
  title: string;
  cargo: string;
  fromName: string;
  fromX: number;
  fromZ: number;
  toName: string;
  toX: number;
  toZ: number;
  timeLimitSec: number;
  rewardZloty: number;
  saltBonus: number;
  /** Łagodna jazda: ile stłuczek wytrzyma ładunek. */
  maxBumps: number;
  dispatcherLine: string;
  completionLine: string;
}

const hillFrom = (i: number): { fromX: number; fromZ: number } => {
  const p = hillAt(HILL_SHOPS[i], 0, 9);
  return { fromX: p.x, fromZ: p.z };
};
const hillTo = (i: number): { toX: number; toZ: number } => {
  const p = hillAt(HILL_SHOPS[i], 0, 9);
  return { toX: p.x, toZ: p.z };
};

export const CAPITAL_CARGO_RUNS: CapitalCargoRun[] = [
  {
    id: 'cargo_cap_solanka_s47',
    title: 'Biała z Siódemki',
    cargo: 'Cysterna białej solanki, 800 litrów',
    fromName: 'Kopalnia Soli S-47, brama główna',
    fromX: 84,
    fromZ: -2505,
    toName: 'Terminal Solanki, Obwodnica Zachodnia',
    toX: 1880,
    toZ: -2380,
    timeLimitSec: 200,
    rewardZloty: 9500,
    saltBonus: 15,
    maxBumps: 3,
    dispatcherLine: 'Sztygar Zięba nadał osobiście. Prosił, żeby nie puszczać radia, bo solanka potem nuci.',
    completionLine: 'Nuciła. Czysto, na głosy. Dopłacam za chór.',
  },
  {
    id: 'cargo_cap_odtrutka',
    title: 'Dostawa do szpitala na osiedlu',
    cargo: 'Dwanaście baniek białej soli do inhalacji',
    fromName: 'Terminal Solanki, Obwodnica Zachodnia',
    fromX: 1880,
    fromZ: -2380,
    toName: 'Przychodnia, Osiedle Tysiąclecia',
    toX: 8620,
    toZ: -3600,
    timeLimitSec: 330,
    rewardZloty: 14500,
    saltBonus: 20,
    maxBumps: 2,
    dispatcherLine: 'Po nocnych próbach „Halitu” kilkoro starszych ludzi nie poznaje własnych drzwi. Biała pomaga. Szybko.',
    completionLine: 'Pani spod szóstki przypomniała sobie numer mieszkania i imię męża. W tej kolejności, ale zawsze.',
  },
  {
    id: 'cargo_cap_vip_delegacja',
    title: 'Pan w kaloszach',
    cargo: 'Pasażer VIP z neseserem, bez pytań',
    fromName: 'CPN Obwodnica Wschodnia II',
    fromX: 11210,
    fromZ: -525,
    toName: 'Ratusz Wojewódzki, podjazd',
    toX: 6540,
    toZ: -2540,
    timeLimitSec: 280,
    rewardZloty: 18000,
    saltBonus: 0,
    maxBumps: 1,
    dispatcherLine: 'Płaci z góry i w dewizach. Buty otrzepie na wycieraczkę. Zapamiętaj wszystko, co powie.',
    completionLine: 'Zostawił napiwek i zdanie: „Pan jeździ tak pewnie. Szkoda by było, gdyby pan zapomniał drogi”.',
  },
  {
    id: 'cargo_cap_czarna_do_utylizacji',
    title: 'Czarna w ołowiu',
    cargo: 'Skrzynia czarnej soli z leśnych prób „Halitu”',
    fromName: 'Leśne ujęcie „Trójka”, Puszcza Zachodnia',
    fromX: -3790,
    fromZ: -4584,
    toName: 'Kopalnia Soli S-47, brama główna',
    toX: 84,
    toZ: -2505,
    timeLimitSec: 640,
    rewardZloty: 24000,
    saltBonus: 35,
    maxBumps: 1,
    dispatcherLine: 'Nie otwierać. Nie siadać na niej. Jeśli zapomnisz, dokąd jedziesz, skręć w stronę komina.',
    completionLine: 'Wróciło pod ziemię, skąd przyszło. Kret zasypał szybik i zapytał, jak się nazywasz. Tak na wszelki wypadek.',
  },
  {
    id: 'cargo_hill_oranzada',
    title: 'Czterdzieści skrzynek',
    cargo: 'Oranżada w skrzynkach, 800 butelek',
    fromName: 'Terminal Solanki, Obwodnica Zachodnia',
    fromX: 1880,
    fromZ: -2380,
    toName: 'GS „Pod Wydmą”, Szosa Nadmorska',
    ...hillTo(0),
    timeLimitSec: 525,
    rewardZloty: 12500,
    saltBonus: 10,
    maxBumps: 3,
    dispatcherLine: 'Delegacja z Zarządu ma tam „przypadkiem” zwiedzać taras. Oranżada musi być przed delegacją.',
    completionLine: 'Delegacja wypiła sześć skrzynek i zapisała, że podaż odpowiada popytowi.',
  },
  {
    id: 'cargo_hill_szklo',
    title: 'Szkło wraca do rozlewni',
    cargo: 'Puste butelki, dwieście kilo i każda dzwoni',
    fromName: 'GS „Samopomoc Chłopska”, Brzozówka',
    ...hillFrom(1),
    toName: 'GS „Pod Wydmą”, przeładunek do rozlewni',
    ...hillTo(0),
    timeLimitSec: 380,
    rewardZloty: 11500,
    saltBonus: 12,
    maxBumps: 2,
    dispatcherLine: 'Pani Krysia ze skupu policzyła osobiście. Każdą. Dwa razy. Ma pan jej numer, gdyby coś brzęknęło.',
    completionLine: 'Wszystkie całe. W jednej był list. Oddałem na pocztę, niech płynie dalej.',
  },
  {
    id: 'cargo_hill_automat',
    title: 'Automat na wzgórze',
    cargo: 'Flipper „Odrzutowiec”, waga sto dziesięć kilo',
    fromName: 'GS „Pod Wydmą”, odbiór z kurortu',
    ...hillFrom(0),
    toName: 'GS „Zdrojanka”, Szosa Zdrojowa',
    ...hillTo(2),
    timeLimitSec: 560,
    rewardZloty: 17500,
    saltBonus: 14,
    maxBumps: 2,
    dispatcherLine: 'W kurorcie po sezonie, więc automat jedzie w góry. Kierownik salonu dzwonił trzy razy. Prosi nie potrząsać, bo się zapisze TILT.',
    completionLine: 'Działa. Rekord ustawił kierownik i nikomu nie da zagrać do niedzieli.',
  },
  {
    id: 'cargo_hill_szpule',
    title: 'Cztery szpule',
    cargo: 'Film w blaszanych puszkach, jeszcze ciepły',
    fromName: 'Remiza w Lipowcu, wczorajszy seans',
    fromX: 2600,
    fromZ: -10500,
    toName: 'GS „Pod Masztem”, kino objazdowe',
    ...hillTo(3),
    timeLimitSec: 310,
    rewardZloty: 10500,
    saltBonus: 18,
    maxBumps: 3,
    dispatcherLine: 'Dzieciaki siedzą na ławkach od obiadu. Oglądają prześcieradło. Mówią, że powolna akcja.',
    completionLine: 'Zdążył pan na dobranockę. Najmłodszy pytał, czy pan też jest z filmu.',
  },
];

// ─────────────────────────────────────────────────────────────────────────────
//  Monologi
// ─────────────────────────────────────────────────────────────────────────────

export const CAPITAL_MONOLOGUES: Record<string, string> = {
  solnogrod:
    'Po dolinie, w której ludzie mówią szeptem, Solnogród jest głośny jak odkręcony kran. Tramwaje, megafony, dwie twarze na każdym słupie. A jednak pod brukiem czuję ten sam chłód co na grobli. Żyła dotarła tu przede mną.',
  capital_ratusz:
    'Schody Ratusza są wydeptane pośrodku, tam gdzie ludzie szli prosić. Z łazienki na piętrze słychać wodę. Płynie za długo jak na mycie rąk.',
  capital_kawiarnia:
    'Ściana z potłuczonych talerzy, każdy z innego domu. Tak wygląda pamięć, kiedy ktoś ją posprząta z miłością: nic do siebie nie pasuje i nic nie wystaje.',
  capital_redakcja:
    'Czcionki leżą w kasztach jak ziarno w szufladach. W tym mieście prawdę składa się ręcznie, od prawej do lewej, i dopiero odbita daje się przeczytać.',
  capital_podsluchownia:
    'Dwanaście zegarów, dwanaście różnych godzin. Kto tu siedzi, nie boi się spóźnienia. Boi się dokładnej godziny.',
  capital_warsztat:
    'Dwa kubki na herbatę i jeden człowiek. Nikt tu nikogo nie oszukuje. W dolinie robimy to samo, tylko nakrywamy do stołu po trzeciej w nocy.',
  srodmiescie:
    'Kowal: „Solnogród bez strachu”. Radecki: „Porządek i praca”. Obaj mają podkrążone oczy, jakby retuszer się poddał.',
  park_miejski:
    'Ławki ustawiono twarzą do wody. Ktoś, kto to rysował, wiedział, że człowiek chętniej mówi, kiedy może patrzeć na coś, co nie odpowie.',
  wzgorze_lacznosci:
    'Anteny słuchają miasta dzień i noc. Zastanawiam się, czy choć raz ktoś zapytał je, co usłyszały.',
  warsztaty_kolejowe:
    'Pachnie smarem i ciepłym żelazem. Ulica, na której wszystko da się naprawić. Dlatego ludzie zostawiają tu na chwilę także to, czego się nie da.',
  magazyny_halit:
    'Zbiorniki solanki i ujęcie wody dzieli czterdzieści kroków. W dolinie to się nazywało „zasięg fali”. Tutaj „zaplecze techniczne”.',
  osiedle_geodetow:
    'O dwunastej słońce wchodzi do wszystkich kuchni naraz. Człowiek, który to policzył, podpisał też tamtą listę. Trudno mi trzymać obie te rzeczy w jednej ręce, a trzeba.',
  lasy:
    'Między drzewami stoją chatki, w których ktoś kiedyś zaczął zdanie i wyszedł. Sól na progach pamięta, jakie to było zdanie.',
  cap_test_1:
    'Odkręcał wodę, żeby go nie usłyszano, a to woda słuchała. Matka też mi mówiła, żebym nie zwierzał się rzece. Myślałem, że chodzi o przeziębienie.',
  cap_test_2:
    'Najwygodniejszy winny właśnie okazał się ofiarą, z psem i kiełbasą w kieszeni. Ktoś słucha ich obu i na nagraniu słychać, że się uśmiecha. Nie umiem się bać kogoś, kto się tak uśmiecha, i to mnie niepokoi.',
  cap_test_3:
    'Prześladowca, który liczy kroki, żeby nie podejść za blisko. Zbierałem dowody nienawiści, a znalazłem kogoś, kto szeptem mówi „dobry wieczór”.',
  cap_test_4:
    'Ona patrzy na ojca na zdjęciach sprzed tygodnia, on na nią przez puste miejsce na ławce. Dzieli ich dziesięć kilometrów i jeden podpis. Pomyślałem o kubku na stole w domu matki. Kto z nas na kogo właściwie czeka?',
  cap_test_5:
    'Jedenaście minut. Sprawdziłem na zegarku, stojąc na mrozie. Przy czwartej zacząłem chodzić w kółko, przy siódmej mówić do siebie. Kamil siedział i był uprzejmy.',
  cap_test_6:
    'Lenc zdjął kalosze, żeby nie zniszczyć parkietu. Najgorsze rzeczy w tym kraju załatwiano w skarpetkach.',
  cap_test_7:
    'Rzeka brała imiona, „Brzezina” brała całe zdania, a „Halit” weźmie sześć lat, hurtem, do herbaty. Obiekt 04 zmienił tylko szyld. Tomaszowi podawali to łyżką. Miastu podadzą z kranu.',
  cap_test_8:
    'Trzy hektary pokrzyw i jedna jabłoń. Trzymam tę kartkę od godziny i wiem, że po drugiej stronie miasta Maja znowu nie dopiła kawy. Obiecałem. Najtrudniejsze w obietnicach jest to, że się o nich pamięta.',
  cap_test_9:
    'Szukałem wroga, a trafiłem na czwartą filiżankę. Helena zbudowała podsłuch tak starannie, jak inni budują dom. Wszystko w nim było prawdą oprócz drzwi.',
  cap_test_10:
    'Zielona kreska, dwanaście centymetrów. Człowiek uratował przyjaciółkę i zawstydził się tak, że nie powiedział jej o tym przez sześć lat. Wchodzę na taras z ich najgorszą tajemnicą w kieszeni. To chyba pierwszy raz, kiedy ktoś komuś przynosi wybaczenie w kopercie z napisem „ściśle tajne”.',
  syrena_sport:
    'Leży pod sianem jak ktoś, kto udaje, że śpi. Zdmuchnąłem kurz z reflektora i przysiągłbym, że mrugnęła.',
  stratopolonez:
    'Najbrzydsze nadwozie i najpiękniejszy silnik, jaki widziałem. Znam ludzi, o których można powiedzieć to samo, i wszyscy mieszkają w Solnogrodzie.',
  warszawa_210:
    'Czterdzieści jeden kilometrów po garażu. Czyjaś cała podróż do przyszłości, ze ścianą co cztery metry.',
  mercedes_w123:
    'Depesza, której nikt nie nadał. „Tu chodzi o wodę”. Gdyby wyszła w osiemdziesiątym pierwszym, nie byłbym tu potrzebny.',
  porsche_911_pewex:
    'W radiu wciąż ustawiona stacja z muzyką taneczną. Wyłączyłem i od razu poczułem się, jakbym komuś przerwał.',
};

// ─────────────────────────────────────────────────────────────────────────────
//  5 punktów zadumy
// ─────────────────────────────────────────────────────────────────────────────

export const CAPITAL_CONTEMPLATION_SPOTS: ContemplationSpotDef[] = [
  {
    id: 'zaduma_cap_taras',
    title: 'Taras Ratusza',
    subtitle: 'Cztery ślady po filiżankach na kamiennej balustradzie',
    region: CAPITAL_REGION,
    x: 6524,
    z: -2556,
    accessibleAtWater: 3,
    placeReflection:
      'Kamień pamięta filiżanki: cztery jasne kółka, trzy starte i jedno wyraźne, bo tej czwartej nikt nigdy nie przesunął. Z góry plac wygląda jak szachownica, na której ktoś zapomniał rozstawić pionki. Stąd o szesnastej, w każdy czwartek, widać człowieka z papierową torebką. Idzie wolno, żeby nie być za wcześnie.',
  },
  {
    id: 'zaduma_cap_lawka',
    title: 'Ławka przy fontannie',
    subtitle: 'Sześćdziesiąt centymetrów, z miejscem na nuty',
    region: CAPITAL_REGION,
    x: 7084,
    z: -1626,
    accessibleAtWater: 3,
    placeReflection:
      'Siadam na sąsiedniej ławce, bo tamta jest zajęta, nawet kiedy stoi pusta. Fontanna mówi bez przerwy i nie oczekuje odpowiedzi. Myślę o wszystkich miejscach, które ludzie dla kogoś zostawiają: przy stole, w szafie, na nagrobku obok dat. Miasta stoją chyba właśnie na nich, a nie na fundamentach.',
  },
  {
    id: 'zaduma_cap_staw',
    title: 'Staw o szóstej rano',
    subtitle: 'Kaczki, para nad wodą i okruchy cudzego śniadania',
    region: CAPITAL_REGION,
    x: 7166,
    z: -1704,
    accessibleAtWater: 3,
    placeReflection:
      'O tej porze miasto jeszcze nie zdecydowało, kim będzie. Kaczki kłócą się o bułkę, jakby od tego zależały wybory. Mam na dłoni cudzą rękawicę, za dużą i ciepłą, z numerem wytłoczonym w środku. Ktoś ją komuś oddał w najgorszą noc swojego życia, i od sześciu lat grzeje kolejne ręce.',
  },
  {
    id: 'zaduma_cap_aleja',
    title: 'Aleja Kasztanowa, trzeci stopień',
    subtitle: 'Czterysta sześć wydrapanych serc',
    region: CAPITAL_REGION,
    x: 7127,
    z: -1512,
    accessibleAtWater: 3,
    placeReflection:
      'Drzewa sadzono parami, tak żeby po czterdziestu latach zetknęły się koronami. Zetknęły się tej jesieni. Kobieta, która to narysowała, przechodzi tędy co wieczór i nie patrzy w górę. Chciałbym jej kiedyś powiedzieć, że się udało, ale pewnie policzyła to już dawno i zaplanowała na tę godzinę coś innego.',
  },
  {
    id: 'zaduma_cap_dach',
    title: 'Pod antenami Wzgórza Łączności',
    subtitle: 'Skrzynka po wzmacniaczu i puszczyk imieniem Dipol',
    region: CAPITAL_REGION,
    x: 5088,
    z: -4190,
    accessibleAtWater: 3,
    placeReflection:
      'Stąd miasto to same światła i każde z nich jest czyjąś kuchnią. Anteny trzeszczą na wietrze i zbierają wszystko naraz: hejnał, prognozę, kłótnię o cukier, kołysankę. Puszczyk obraca głowę tam, gdzie akurat nikt nie mówi. Może to on ma rację i najważniejsze nadają na tych częstotliwościach, które bierzemy za ciszę.',
  },
];

// ─────────────────────────────────────────────────────────────────────────────
//  4 finały
// ─────────────────────────────────────────────────────────────────────────────

export interface EndingCondition {
  minBond?: Partial<Record<CapitalCharacterId, number>>;
  flag?: string;
  notFlag?: string;
}

export interface EndingBeat {
  when?: EndingCondition;
  text: string;
}

export interface CapitalEndingDef {
  id: CapitalEndingId;
  title: string;
  subtitle: string;
  quote: string;
  /** Krótki opis warunków dla kodeksu. */
  requirementsHint: string;
  /**
   * Kolejne akapity epilogu. W każdej grupie wygrywa pierwszy wariant, którego warunek jest spełniony,
   * a ostatni wariant nie ma warunku.
   */
  beats: EndingBeat[][];
}

const meets = (when: EndingCondition | undefined, flags: CapitalFlags): boolean => {
  if (!when) return true;
  if (when.flag && !flags[when.flag]) return false;
  if (when.notFlag && flags[when.notFlag]) return false;
  if (when.minBond) {
    for (const [id, min] of Object.entries(when.minBond) as Array<[CapitalCharacterId, number]>) {
      if (getBondLevel(id, flags) < min) return false;
    }
  }
  return true;
};

/** Co stało się z wodą w noc wyborczą. Wspólne dla finałów, w których nikt nie wszedł na antenę razem. */
const WATER_BEAT: EndingBeat[] = [
  {
    when: { minBond: { radecki: 2 } },
    text: 'Druga solarka nie dojechała do zaworów. Na środku drogi stał człowiek w mundurze bez rękawic, a obok niego bardzo stary pies. Kierowca trąbił. Pies nie słyszał, a człowiek udawał, że też nie. O jedenastej całe miasto nastawiło herbatę ze zwykłej wody.',
  },
  {
    when: { minBond: { sowa: 3 } },
    text: 'O dwudziestej drugiej pięćdziesiąt osiem ze wszystkich głośników, z windy szpitalnej i z budki na dworcu odezwał się spokojny głos: „Proszę nie odkręcać wody. Powtarzam. Tym razem nie będę czekał”. Zakręcono trzysta tysięcy kranów. Klarówka poszła w kanał i do dziś szczury z Huty Solnej nie wiedzą, gdzie mieszkają.',
  },
  {
    text: 'Nikt nie stanął przy zaworach. W poniedziałek rano kioskarka zapytała stałego klienta o imię, a on musiał się zastanowić. Na poczcie odebrano telefon i odłożono, bo żadna ze stron nie pamiętała, po co dzwoni. Pół miasta obudziło się lekkie i wypoczęte. Druga połowa piła tamtego wieczoru mleko i od tej pory pamięta za wszystkich.',
  },
];

export const CAPITAL_ENDINGS: Record<CapitalEndingId, CapitalEndingDef> = {
  cap_end_lista: {
    id: 'cap_end_lista',
    title: 'Trzydzieści jeden nazwisk',
    subtitle: 'Kowal czyta listę z tarasu Ratusza',
    quote: 'Czasy nie mają charakteru pisma. Ja mam.',
    requirementsHint: 'Zawsze dostępny. O tym, czy Kowal przeżyje, decyduje więź z Heleną, Sową lub Bogdanem.',
    beats: [
      [
        {
          when: { minBond: { kowal: 4 } },
          text: 'Czytał z pamięci, alfabetycznie. Przy każdym nazwisku robił przerwę dokładnie takiej długości, żeby ktoś na placu zdążył powiedzieć „jestem”. Ludzie zrozumieli przy czwartym. Przy Zielińskim odezwała się kobieta w skórzanych rękawicach o trzy numery za dużych.',
        },
        {
          text: 'Czytał z kartki, za szybko, i dwa razy musiał zacząć od nowa. Plac słuchał w milczeniu, w którym można było usłyszeć wszystko, od gniewu po ulgę. Kiedy skończył, nie wiedział, gdzie położyć ręce.',
        },
      ],
      [
        {
          when: { minBond: { helena: 3 } },
          text: 'Wołga czekała z otwartymi drzwiami. Helena zeszła po schodach, wszystkich trzynastu, bez poręczy, stanęła przed maską i powiedziała: „Po pierwsze, nie pojedziesz. Po drugie, chodź na herbatę”. Tym razem dokończyła zdanie. Solarka przejechała pustą obwodnicą i wpadła do rowu, trąbiąc.',
        },
        {
          when: { minBond: { sowa: 3 } },
          text: 'Wsiadł do wołgi, bo głupio mu było robić szoferowi kłopot. Ruszyli. Na trzecim kilometrze radio w desce rozdzielczej zatrzeszczało: „Wołga zero-osiem-dwa, zatrzymać się natychmiast. To nie jest prośba o zwolnienie częstotliwości”. Między pierwszym słowem a hamulcem minęły dwie sekundy, nie jedenaście minut.',
        },
        {
          when: { minBond: { bogdan: 2 } },
          text: 'Solarkę było słychać z odległości dwóch kilometrów. Trąbiła bez przerwy, wszystkimi klaksonami, jak wesele. Szofer Kowala zjechał na pobocze i razem patrzyli, jak pomarańczowe światła mijają ich i znikają. „Fabryczna wada” – powiedział Kowal i pierwszy raz od lat się roześmiał.',
        },
        {
          text: 'Potem ukłonił się, zszedł bocznymi schodami i wsiadł do wołgi, bo głupio mu było kazać szoferowi czekać. Znaleziono ich na czternastym kilometrze. Było plus pięć stopni. W protokole napisano „gołoledź”. W kieszeni płaszcza miał torebkę kasztanów, jeszcze ciepłych. Była niedziela, a on kupił je na czwartek.',
        },
      ],
      WATER_BEAT,
      [
        {
          when: { flag: 'maja_told_father' },
          text: 'Maja złożyła listę ojcowską czcionką i wydała numer bez zgody cenzury. Pozycję siedemnastą wydrukowano takim samym drukiem jak pozostałe, bo tak by chciał. Kiedy przyniosłeś jej egzemplarz, spojrzała na zegarek i powiedziała: „Spóźniłeś się. Siadaj. Czekałam z kawą”.',
        },
        {
          when: { flag: 'maja_hid_father' },
          text: 'Maja usłyszała nazwisko ojca z głośnika, razem z trzydziestoma tysiącami ludzi. Znalazła Cię wzrokiem w tłumie. Nie była zła, tylko zapięła płaszcz, starannie, na wszystkie guziki. W „Mozaice” do dziś stoi filiżanka wypita do połowy, Twoja.',
        },
        {
          text: 'Maja napisała o tej nocy trzy szpalty. Nazwisko Zieliński podkreśliła w rękopisie ołówkiem i obok dopisała znak zapytania. Przysłała Ci odbitkę, bez listu.',
        },
      ],
    ],
  },
  cap_end_zywy_wstyd: {
    id: 'cap_end_zywy_wstyd',
    title: 'Żywy wstyd',
    subtitle: 'Helena niszczy przyjaciela, żeby oddychał',
    quote: 'Pomnik ma ładną twarz i leży w ziemi.',
    requirementsHint: 'Zawsze dostępny. Więź z Heleną i Kowalem decyduje, czy kiedyś jeszcze usiądą przy jednym stole.',
    beats: [
      [
        {
          text: 'Radio czytało przez dziewięć minut. Kiedy skończyło, na placu nie było już oklasków ani krzyku, tylko szuranie butów. Ludzie odwracali się i odchodzili. Kowal stał na tarasie do końca i kiwał głową, jakby sprawdzał, czy niczego nie pominięto. Solarkę na obwodnicę odwołano o dwudziestej trzeciej dwadzieścia. Nie opłaca się zabijać kogoś, komu nikt nie poda ręki.',
        },
      ],
      WATER_BEAT,
      [
        {
          when: { flag: 'helena_read_32' },
          text: 'Helena poszła na komendę sama i poprosiła o maszynę do pisania. Zeznanie miało trzydzieści dwa punkty. Ostatni brzmiał: „Zostałam uratowana i nie podziękowałam. Proszę dołączyć do akt”. Dostała dwa lata. Co czwartek o szesnastej na widzenie przychodził mężczyzna z papierową torebką.',
        },
        {
          when: { minBond: { helena: 3 } },
          text: 'Helena złożyła dymisję i zaniosła Kowalowi pod drzwi całą prawdę w szarej kopercie. Nie otworzył przez miesiąc. Potem na jej parapecie pojawiła się filiżanka z herbatą, zupełnie zimna, taka, jaką lubił tylko on.',
        },
        {
          text: 'Helena wygrała. Przyjaciel żył, miasto stało, porządek dzienny wyczerpano. Na tarasie Ratusza rozstawiała odtąd jedną filiżankę. Nigdy mu nie powiedziała, że to była ona, a on nigdy nie zapytał, z grzeczności.',
        },
      ],
      [
        {
          when: { flag: 'kowal_knows_nina' },
          text: 'Były burmistrz Kowal sprzedał mieszkanie i wsiadł do autobusu do Lipowca, w brązowych butach, z damskimi pod pachą. Ktoś na przystanku splunął mu pod nogi. Przeprosił i zapytał, czy daleko do jeziora. Kto traci wszystko, ten nie ma już czym zdradzić kierunku.',
        },
        {
          when: { flag: 'kowal_has_hope' },
          text: 'W najbliższy czwartek Kowal usiadł na ławce z dwiema torebkami. Przechodnie przyspieszali kroku. O szesnastej jedenaście ktoś stanął za nim i zapytał, czy tu wolne. Nie odwrócił się od razu. Chciał jeszcze przez chwilę nie wiedzieć na pewno.',
        },
        {
          text: 'W czwartki Kowal nadal kupuje kasztany. Dzieci pokazują go sobie palcami, a on numeruje torebki dalej. Kamil robi mu zdjęcia z czternastu kroków, choć kreślić po nich nie ma już kto.',
        },
      ],
      [
        {
          when: { minBond: { maja: 4 } },
          text: 'Maja odmówiła druku. „Prawda w złych rękach to dalej są złe ręce” – powiedziała naczelnemu i wyszła, zostawiając na biurku długopis z grawerem. Jej własny tekst ukazał się pół roku później, na powielaczu. Zaczynał się od słów: „Kochali się wszyscy. Na tym polegał problem”.',
        },
        {
          text: 'Maja dostała nagrodę roku za materiał, którego nie napisała, tylko otrzymała w kopercie. Odebrała ją, podziękowała i nie dopiła szampana.',
        },
      ],
    ],
  },
  cap_end_kasztany: {
    id: 'cap_end_kasztany',
    title: 'Dwie torebki kasztanów',
    subtitle: 'Kowal wybiera ławkę zamiast fotela',
    quote: 'Ma buty na zimę?',
    requirementsHint: 'Wymaga spotkania z Niną, a więc pełnego zaufania Sowy.',
    beats: [
      [
        {
          when: { flag: 'kowal_knows_nina' },
          text: 'Przez całą drogę nie zadał ani jednego pytania, tylko liczył słupki kilometrowe, na głos, żeby silnik nie był sam. Przed chatką zdjął czapkę, przygładził włosy i zapukał, po urzędowemu, trzy razy. „Czwartek, szesnasta” – powiedział do drzwi. – „Przepraszam. Trochę się spóźniłem”.',
        },
        {
          text: 'Nie wiedział, dokąd jadą. Zrozumiał dopiero, kiedy usłyszał pianino. Stanął w śniegu po kostki i podniósł rękę, żeby wszyscy byli cicho. Wysłuchał do końca, razem z pomyłką, i dopiero wtedy ugięły się pod nim kolana.',
        },
      ],
      [
        {
          text: 'Nina otworzyła. Długo patrzyli na siebie jak ludzie, którzy znają się wyłącznie ze zdjęć. „Schudłeś” – powiedziała. „Ty urosłaś” – odpowiedział, choć to nie była prawda. Potem zapytała go o podpis, tak jak miała zapytać trzy lata wcześniej. A on odpowiedział. Trwało to do rana i nie wszystko udało się wybaczyć, ale wszystko udało się powiedzieć.',
        },
      ],
      WATER_BEAT,
      [
        {
          when: { flag: 'helena_knows_nina' },
          text: 'W poniedziałek o szóstej dziesięć do Lipowca przyjechał autobus. Wysiadła z niego kobieta w granatowym płaszczu i zatrzymała się przed trzema schodkami ganku. Nina zeszła do niej sama. „Ciociu” – powiedziała. – „To jest jednak możliwe”. Czwarta filiżanka przestała być pusta.',
        },
        {
          when: { minBond: { helena: 2 } },
          text: 'Helena stała przy oknie do rana. W południe dostała depeszę bez podpisu, trzy słowa: „Lewa ręka gra”. Usiadła na schodach Ratusza, na trzecim stopniu, i po raz pierwszy od trzech lat nie musiała się zastanawiać, jak się z niego wstaje.',
        },
        {
          text: 'Helena dowiedziała się o ucieczce z protokołu. Przeczytała go dwa razy, poprawiła jeden przecinek i odłożyła na stos „załatwione”. Nie domyśliła się, do kogo pojechał. Nikt jej nie powiedział, a ona nie zapytała.',
        },
      ],
      [
        {
          text: 'Wybory wygrał nikt: zwycięzca się nie stawił. „Halit” odłożył koncesję „do wyjaśnienia” i czeka, bo sól umie czekać. Lista została w Twojej kieszeni. A Kamil naprawił wreszcie radio, choć było sprawne. Nina włączyła, posłuchała chwilę i powiedziała: „Chyba znów się psuje. Przyjedziesz w czwartek?”.',
        },
      ],
    ],
  },
  cap_end_mozaika: {
    id: 'cap_end_mozaika',
    title: 'Mozaika',
    subtitle: 'Wszyscy na jednej antenie',
    quote: 'Nic do siebie nie pasuje i nic nie wystaje.',
    requirementsHint: 'Więź co najmniej 2 z Mają, Heleną, Sową i Kowalem.',
    beats: [
      [
        {
          text: 'Zaczęła Helena. „Po pierwsze, to ja go podsłuchiwałam. Po drugie, proszę nie odkręcać wody”. Potem Kowal czytał nazwiska, a Maja mówiła przy każdym jedno zdanie: kto lubił śledzie, kto śpiewał, kto nie oddał jabłoni. Radecki podał numery adresów, pod które przyszedł tamtej nocy, i nie poprosił o nic. Bogdan zeznał, ile kosztuje puszka pomarańczowego lakieru. Lusia go nie poprawiła.',
        },
      ],
      [
        {
          text: 'Na końcu była cisza. Kamil nie przerwał jej, bo umiał już odróżnić jedną ciszę od drugiej. Minęło jedenaście sekund. A potem z głośników, z daleka, przez trzaski, popłynęło pianino. Sama lewa ręka. W dwudziestym trzecim takcie nikt się nie pomylił. Kowal trzymał się mikrofonu jak poręczy. „To moja córka” – powiedział całemu województwu. – „To jest moja córka”.',
        },
      ],
      [
        {
          text: 'Klarówki nie nalał nikt. Obie solarki stały na środku skrzyżowania i trąbiły, dopóki kierowcy nie wysiedli i nie usiedli na krawężniku, posłuchać. Mecenas Lenc wyszedł bocznymi drzwiami Huty w samych skarpetkach. Kalosze zostały na wycieraczce. W magazynach znaleziono szyld „Obiekt 04”, a pod nim listę następnych miast, z datami.',
        },
      ],
      [
        {
          when: { flag: 'helena_read_32' },
          text: 'Wybory unieważniono. Kowal i Helena stanęli przed sądem tego samego dnia, na jednej ławie, i sędzia musiał ich dwukrotnie upominać, bo poprawiali sobie nawzajem zeznania. Do więzienia odprowadzało ich pół miasta, a drugie pół stało w oknach i nie wiedziało, czy klaskać. Zabrała „Lalkę”. On obiecał, że tym razem nie zdradzi zakończenia.',
        },
        {
          text: 'Wybory unieważniono. Kowal i Helena stanęli przed sądem tego samego dnia. Ona dopiero tam, z ust prokuratora, usłyszała o pozycji trzydziestej drugiej. Zdjęła okulary i do końca rozprawy trzymała je w ręce. W aktach zapisano: „Oskarżona prosi o przerwę. Oskarżony prosi o to samo”.',
        },
      ],
      [
        {
          when: { flag: 'maja_close' },
          text: 'W „Mozaice” wmurowano w ścianę nową skorupę: połówkę zwykłej białej filiżanki. Maja twierdzi, że stłukła się sama. Pisze teraz książkę i narzeka, że nie może znaleźć tytułu. Wieczorami siedzicie przy stoliku pod oknem, a kiedy w połowie jej kawy dzwoni telefon, to zwykle Ty, z budki po drugiej stronie ulicy. „Spóźnię się” – mówisz. Ona patrzy na Ciebie przez szybę i mówi: „Wiem. Siadam bez ciebie”. I czeka.',
        },
        {
          text: 'W „Mozaice” wmurowano w ścianę nową skorupę: połówkę zwykłej białej filiżanki. Maja twierdzi, że stłukła się sama. Pod spodem przykleiła serwetkę z trzydziestoma dwoma nazwiskami i Twoim, na samym końcu, ołówkiem. „Na wypadek, gdybyś zapomniał, że też tu mieszkasz, Hydro” – powiedziała i dopiła kawę. Całą.',
        },
      ],
      [
        {
          text: 'Wiosną puszczono wodę w fontannie i całe osiedle przyszło ją próbować. Była lekko słona. Dzieci krzywiły się i piły dalej. Pomyślałem o dolinie, o matce, o jedenastu lampach w S-47 i o tym, że sól biegnie pod nami wszystkimi jednym ciągiem i nikogo nie umie zapomnieć. Trzeba tylko, żeby ktoś od czasu do czasu odkręcił kran i posłuchał.',
        },
      ],
    ],
  },
};

/** Epilog złożony z wariantów pasujących do więzi i decyzji gracza. */
export function resolveCapitalEpilogue(id: CapitalEndingId, flags: CapitalFlags): string[] {
  return CAPITAL_ENDINGS[id].beats.flatMap((beat) => {
    const hit = beat.find((variant) => meets(variant.when, flags));
    return hit ? [hit.text] : [];
  });
}
