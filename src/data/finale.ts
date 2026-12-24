/**
 * Noc Obecności: wspólny finał po ukończeniu trzech historii.
 * 0-4-4-7 dzwoni w całym województwie i pyta „Kogo brakuje?”. Gracz zbiera trzy taśmy (Józef, Jadwiga,
 * Maja) i głosy ze wsi, a potem wchodzi na antenę z masztu RTCN. Treść zależy od tego, jak skończyły
 * się historie i kogo nagrano po drodze.
 */
import type { DialogueNode, GameSnapshot } from '../types/game';
import type { StoryEnding } from './storyEndings';
import { isCapitalFinished, isCase2Finished } from './objectives';
import { VILLAGES, villageFlag, type VillageId } from './villages';

type Flags = Readonly<Record<string, boolean>>;
type Snap = Pick<GameSnapshot, 'flags' | 'endingReached'>;

export type FinaleEnd = 'imiona' | 'mikrofon' | 'cisza' | 'centrala';
export const FINALE_ENDS: readonly FinaleEnd[] = ['imiona', 'mikrofon', 'cisza', 'centrala'];
export const FINALE_START = 'final_start';
/** Tyle głosów ze wsi otwiera wyjście „Oddaj mikrofon”. */
export const VOICES_NEEDED = 5;
/** Wejście do budynku nadajnika pod masztem RTCN, na północ od Solnogrodu. */
export const MAST = { x: 7029, z: -12199.6 } as const;

export const allStoriesFinished = (s: Snap): boolean => s.endingReached !== null && isCase2Finished(s.flags) && isCapitalFinished(s.flags);
export const finaleEnd = (flags: Flags): FinaleEnd | null => FINALE_ENDS.find((e) => flags[`final_end_${e}`]) ?? null;
export const voiceCount = (flags: Flags): number => VILLAGES.filter((v) => flags[villageFlag(v.id, 'glos')]).length;

const mineEnd = (f: Flags): 'arrest' | 'press' | 'mercy' => (f.case2_ending_press ? 'press' : f.case2_ending_mercy ? 'mercy' : 'arrest');
const cityEnd = (f: Flags): 'lista' | 'wstyd' | 'kasztany' | 'mozaika' =>
  f.capital_ending_mozaika ? 'mozaika' : f.capital_ending_kasztany ? 'kasztany' : f.capital_ending_wstyd ? 'wstyd' : 'lista';

// ── telefon ──

const say = (id: string, speaker: string, text: string, ...choices: Array<[text: string, to: string | null, flag?: string]>): DialogueNode => ({
  id, speaker, text, choices: choices.map(([t, to, setsFlag]) => ({ text: t, nextNodeId: to, setsFlag })),
});
const table = (...list: DialogueNode[]): Record<string, DialogueNode> => Object.fromEntries(list.map((n) => [n.id, n]));

const SOWA = 'Kamil „Sowa” Brzeziński';
export const FINALE_CALL = {
  name: SOWA,
  role: 'Na linii, z bardzo daleka',
  coatColor: '#2f3a4a',
  accentColor: '#c9a04a',
  start: 'a',
  nodes: table(
    say('a', SOWA, '[W słuchawce najpierw trzask, potem oddech. Dopiero potem głos.]\n\nTo ja, Sowa. Nie odkładaj. Słyszysz? Dzwonią wszystkie. W Ratuszu, na Szybie, w budce przy grobli. Nawet ten w remizie w Lipowcu, co nigdy nie miał kabla.',
      ['Kto dzwoni?', 'b'], ['Skąd wiedziałeś, że tu jestem?', 'n']),
    say('n', SOWA, 'Nie wiedziałem. Wykręciłem cokolwiek. Dzisiaj zawsze odbiera ten, kto trzeba. Dwanaście zegarów mi stanęło i wszystkie na innej godzinie, więc chociaż one się nie dogadały.', ['Kto dzwoni?', 'b']),
    say('b', SOWA, 'Zero, cztery, cztery, siedem. Ćwierć wieku tylko słuchał, a teraz pyta. Podnosisz słuchawkę i taki spokojny głos mówi: „Kogo brakuje?”. Ludzie odkładają. A on dzwoni od nowa, bo nie dostał odpowiedzi.',
      ['Więc trzeba mu odpowiedzieć.', 'c'], ['Można przeciąć kabel.', 'k']),
    say('k', SOWA, 'Można. Trzymam nożyce od godziny. Tylko że kabel ciągnie się przez całe województwo i na każdym końcu ktoś stoi z telefonem przy uchu. Najpierw bym mu odpowiedział. Potem przetniemy, jak będzie trzeba.', ['Jak się odpowiada takiemu numerowi?', 'c']),
    say('c', SOWA, 'Przez antenę. W słuchawce mieści się jeden głos naraz, a on pyta o wszystkich. Jego sygnał wychodzi z masztu RTCN, na północ od Solnogrodu. Stoi w ramówce między hymnem a obrazem kontrolnym i nikt nie wie, kto go tam wpisał. Wejdziemy na tę częstotliwość i usłyszy nas całe województwo. On też.',
      ['Co mam przynieść?', 'd']),
    say('d', SOWA, 'Trzy taśmy. Rzeka, kopalnia, miasto. Zamykałeś to jako trzy sprawy, a to był jeden telefon. Jedź do Józefa, do Jadwigi i do Mai. Niech każde powie, kogo brakuje.\n\nA jeśli po drodze ktoś ze wsi zechce mówić, nagrywaj. Im więcej głosów, tym trudniej będzie mu odłożyć słuchawkę.',
      ['Nagram ich.', null, FINALE_START]),
  ),
};

// ── taśmy ──

export type TapeId = 'rzeka' | 'kopalnia' | 'miasto';
export interface Tape { id: TapeId; npc: string; label: string; where: string; text(s: Snap): string }
export const tapeFlag = (id: TapeId): string => `final_tasma_${id}`;

const RIVER: Record<string, string> = {
  przerwanie_paktu: 'Nikogo już nie brakuje, panie Wójcik, i to też trzeba nagrać. On pyta, a ja mówię: Zofia Wójcik, obecna. I dalej, po kolei, czterdzieści siedem razy. Dopiero przy ostatnim zauważyłem, że siebie nie wyczytałem.\n\n[Długa chwila. Skrzypi dulka.]\n\nJózef. Przewoźnik. Obecny.',
  uwolnienie_matki: 'Czterdziestu sześciu. Wójcikowa wróciła, a czterdzieści sześć wiader dalej stoi w sieniach. Imion nie znam. Znam, jak kto wsiadał. Kulawy najpierw lewą. Ta z koszem zawsze tyłem. Niech Wójcik nagra wiosło, one poznają po wiośle.',
  zamiana_imion: 'Jednego. Takiego, co siadał na środku. Nazwisko miał jak wszyscy, a imię oddał za matkę. Ona pyta, kto jej odgarnia śnieg sprzed progu. Ja wiem kto, tylko nie wiem, jak on się nazywa.\n\nNiech Wójcik powie coś do mikrofonu. Cokolwiek. Głos przecież został.',
  wieczna_cisza: 'Wszystkich brakuje. Nawet jak stoją obok.\n\n[Dalej na taśmie jest tylko woda. Józef nie zatrzymuje jej, sprawdza palcem, czy się kręci.]\n\nNagrało się? To dobrze. Bo to jest cała odpowiedź, Wójcik. Lepszej nikt mu tu nie dał.',
  pociag_widmo: 'Tych, co pojechali. Wójcik wrócił, reszta nie. Nikt nie przysłał kartki. Ja rozumiem, że tam ładnie i śliwki dają. Ale kartkę można.\n\nNiech Wójcik nagra: grobla sucha, łódź uszczelniona, przeprawa czynna. Jakby kto wracał.',
  prawda_obiektu_04: 'Brakuje tego, co słuchał. Tyle lat siedział na drugim końcu i ani razu nie kaszlnął. Proszę nagrać: Józef, przewoźnik, jestem, dzień dobry. A teraz niech on się przedstawi. Grzecznie proszę. Pierwszy i ostatni raz.',
};
const MINE: Record<string, string> = {
  arrest: 'Jedenastu i jednego świadka z krzesła. Sąd wyczytał wszystkich, tylko na to krzesło nikt nie miał nazwiska.\n\n[Przekłada wtyczkę. Suchy, równy trzask.]\n\nNagrało się? Tak brzmi zwolniona linia. Tym się mówi: proszę, słucham. Niech usłyszy z drugiej strony, jak to jest.',
  press: 'Tamtej nocy słyszałam, jak cała dolina podnosi słuchawki. I jedną więcej, spod numeru, którego nie było. Nie odłożył. Niech mu pan puści ode mnie jedno zdanie.\n\n[Prostuje się, jakby wchodził kierownik.]\n\nWiktor Krawczyk, trzecia dwanaście, rozmowa oczekuje na połączenie.',
  mercy: 'Nikogo. Borowski wyczytał, a oni odpowiedzieli. Byłam przy tym i nie będę tego maszynie tłumaczyć. Proszę położyć zegarek Wiktora przy mikrofonie. No, położyć.\n\n[Tyka. Raz na jakiś czas gubi sekundę.]\n\nSpóźnia się o tyle, ile trwa zjazd na dół. Kto ma wiedzieć, ten zrozumie.',
};
const CITY: Record<string, string> = {
  lista: 'Trzydziestu jeden z listy. Siedemnasta pozycja to mój ojciec, więc czytam ją takim samym głosem jak resztę.\n\n[Czyta. Przy siedemnastej głos nie drży, robi się tylko bardzo wyraźny.]\n\nMasz. To nie jest materiał do druku. To jest lista obecności.',
  wstyd: 'W tym mieście wszyscy żyją i wszyscy się siebie wstydzą. Brakuje kogoś, kto powie to pierwszy. Dobrze, niech będę ja.\n\nMaja Zielińska. Znałam nazwisko i napisałam „szereg osób”. Koniec cytatu. Nie przewijaj, bo się rozmyślę.',
  kasztany: 'Lista leży w twojej kieszeni i oboje o tym wiemy. Nikt jej nie przeczytał, bo jeden człowiek wolał pojechać do córki. I wiesz co? Napisałabym to samo co on.\n\n[Odsuwa filiżankę od mikrofonu.]\n\nBrakuje trzydziestu jeden osób. Odczytam teraz, skoro on nie zdążył.',
  mozaika: 'Już raz mówiliśmy wszyscy na jednej antenie i nic do siebie nie pasowało. Najlepsza audycja w moim życiu. Mam ją tu całą, razem z jedenastoma sekundami ciszy.\n\nBrakuje tych, którzy wtedy słuchali i nie zadzwonili. Do nich to puść.',
};
export const TAPES: readonly Tape[] = [
  { id: 'rzeka', npc: 'jozef', label: 'Taśma pierwsza: rzeka', where: 'Józef przy grobli w Starym Przypławie. Połóż magnetofon i zapytaj, kogo brakuje.', text: (s) => RIVER[s.endingReached ?? 'wieczna_cisza'] ?? RIVER.wieczna_cisza },
  { id: 'kopalnia', npc: 'jadwiga', label: 'Taśma druga: kopalnia', where: 'Jadwiga przy centralce w Osadzie Szyb-7. Połóż magnetofon i zapytaj, kogo brakuje.', text: (s) => MINE[mineEnd(s.flags)] },
  { id: 'miasto', npc: 'maja', label: 'Taśma trzecia: miasto', where: 'Maja w kawiarni „Mozaika” w Solnogrodzie. Połóż magnetofon i zapytaj, kogo brakuje.', text: (s) => CITY[cityEnd(s.flags)] },
];

/** Dopina nagranie do powitania Józefa, Jadwigi i Mai, gdy trwa zbieranie taśm. */
export function addFinaleTape(nodes: Record<string, DialogueNode>, npcId: string, speaker: string, startId: string, s: Snap): void {
  const tape = TAPES.find((t) => t.npc === npcId), start = nodes[startId];
  if (!tape || !start || !s.flags[FINALE_START] || s.flags[tapeFlag(tape.id)] || finaleEnd(s.flags)) return;
  nodes.final_tasma = say('final_tasma', speaker, tape.text(s), ['[Zatrzymaj taśmę.]', null, tapeFlag(tape.id)]);
  nodes[startId] = { ...start, choices: [{ text: '[Połóż magnetofon] Kogo brakuje?', nextNodeId: 'final_tasma' }, ...(start.choices ?? [])] };
}

// ── maszt ──

export const DUTY = { name: 'Łucja Pietrzak', role: 'Dyżurna emisji RTCN', coatColor: '#4a5a6a', accentColor: '#d8c08a' };

export function mastDialogue(s: Snap): { start: string; nodes: Record<string, DialogueNode> } {
  const f = s.flags, left = TAPES.filter((t) => !f[tapeFlag(t.id)]), n = voiceCount(f), L = DUTY.name;
  const later = say('wroc', L, 'To dobrze, że pan wrócił. Herbata wystygła, zrobiłam drugą. On dalej pyta.', ['Wchodzimy.', 'studio'], ['[Jeszcze nie teraz.]', null]);
  const nodes = table(
    say('stop', L, `Obcym wstęp wzbroniony. Pan Kamil dzwonił, że ktoś przyjdzie z taśmami. Trzy miały być, a brakuje: ${left.map((t) => ({ rzeka: 'rzeki', kopalnia: 'kopalni', miasto: 'miasta' })[t.id]).join(' i ')}. Ja poczekam. Ten sygnał też czeka, od dwudziestu pięciu lat, zawsze o dwudziestej drugiej.`, ['Wrócę z resztą.', null]),
    say('a', L, 'Dyżurna Pietrzak. Dobry wieczór. Proszę wytrzeć buty, tu jest wysokie napięcie i świeżo umyte.\n\nPokażę panu coś. [Obraca monitor.] Hymn. Teraz powinien być śnieg. A jest to: czarny ekran i oddech. Dwadzieścia lat wpisuję w dziennik „zakłócenia własne”. Własne, proszę pana. Czyje własne?',
      ['Już wiem czyje. Przyniosłem odpowiedź.', 'b'], ['I nigdy nie zapytała pani, kto tam jest?', 'q']),
    say('q', L, 'Raz. W sześćdziesiątym ósmym, w Wigilię. Włączyłam mikrofon i powiedziałam: „Dobranoc”. Oddech na chwilę ustał. Potem przez rok bałam się, że odpowie, a przez następne, że nie odpowie. Nie wpisałam tego do dziennika.', ['Dziś odpowiemy razem.', 'b']),
    say('b', L, `Trzy taśmy na trzech talerzach. Rzeka, kopalnia, miasto. ${n === 0 ? 'Czwarty talerz stoi pusty, szkoda.' : n >= VOICES_NEEDED ? `A na czwartym wsie. ${n === 8 ? 'Osiem głosów, wszystkie. Ja jestem z Borek, wie pan? Poznałam ten dzwonek.' : 'Tylu ludzi to ja w tym budynku nie miałam nigdy.'}` : 'A na czwartym wsie, parę głosów. Dobre i to.'}\n\nMam jedno wolne okno, trzy minuty. Potem trzeba zwolnić nadajnik. Więc niech pan się zastanowi, co on ma usłyszeć.`, ['[Załóż słuchawki.]', 'studio']),
    later,
    {
      id: 'studio', speaker: 'Zero, cztery, cztery, siedem',
      text: '[Czerwona lampka. W słuchawkach oddech, ten sam co zawsze: spokojny, cierpliwy, trochę zmęczony. Potem pytanie.]\n\nKogo brakuje?',
      choices: [
        { text: '[Imiona] Puść trzy taśmy i przeczytaj wszystkich, po kolei.', nextNodeId: 'k_imiona' },
        { text: '[Mikrofon] Oddaj antenę ludziom ze wsi. Niech mówią sami.', nextNodeId: 'k_mikrofon', requiresFlag: n >= VOICES_NEEDED ? undefined : 'final_za_malo_glosow', lockedHint: `Potrzeba ${VOICES_NEEDED} głosów ze wsi, masz ${n}` },
        { text: '[Cisza] Nie mów nic. Niech przez trzy minuty słucha, jak słuchamy my.', nextNodeId: 'k_cisza' },
        { text: '[Centrala] „Nikogo ci nie powiem”. Wyłącz 0-4-4-7 na zawsze.', nextNodeId: 'k_centrala' },
        { text: '[Zdejmij słuchawki. Jeszcze nie teraz.]', nextNodeId: null },
      ],
    },
    say('k_imiona', L, 'To się nie zmieści w trzech minutach. [Patrzy na zegar, wstaje i wyjmuje z niego baterię.] Mieści się. Proszę czytać powoli.', ['Zaczynam.', null, 'final_end_imiona'], ['[Zastanów się jeszcze.]', 'studio']),
    say('k_mikrofon', L, 'Bez zapowiedzi, bez hymnu? [Przesuwa suwak czwartego talerza do końca.] Za to się traci pracę. Miałam iść na emeryturę w grudniu. Mogę iść dzisiaj.', ['Proszę puszczać.', null, 'final_end_mikrofon'], ['[Zastanów się jeszcze.]', 'studio']),
    say('k_cisza', L, 'Trzy minuty ciszy na antenie to jest awaria. Musiałabym to zgłosić. [Odkłada słuchawkę telefonu na bok.] Nie mam jak. Proszę.', ['[Zamknij drzwi studia.]', null, 'final_end_cisza'], ['[Zastanów się jeszcze.]', 'studio']),
    say('k_centrala', L, 'Ten bezpiecznik? Zaplombowany. Plomba z sześćdziesiątego drugiego, nikt nie wie, czyja. [Podaje obcęgi, trzonkiem do przodu.] Ja się odwrócę, żeby nie widzieć. Albo nie. Popatrzę.', ['[Wyrwij bezpiecznik.]', null, 'final_end_centrala'], ['[Zastanów się jeszcze.]', 'studio']),
  );
  return { start: left.length ? 'stop' : f.final_rozmowa ? 'wroc' : 'a', nodes };
}

// ── przerywnik i karta końcowa ──

export const FINALE_LINES: Record<FinaleEnd, { title: string; texts: string[] }> = {
  imiona: { title: 'LISTA OBECNOŚCI', texts: [
    'Zacząłem od rzeki. Po pierwszym nazwisku w słuchawkach coś skrobnęło, jakby ktoś po drugiej stronie wziął ołówek.',
    'W Kamionce kamieniarz odłożył dłuto. W Lipowcu ściszono harmonię. Przy każdym imieniu w którymś domu ktoś mówił „jest” i zapalał lampę, żeby było widać.',
    'Czytałem do rana. Nikt nie przełączył. Na drugim programie i tak był tylko śnieg.',
    'Kiedy skończyłem, oddech ustał. Potem ten sam głos, cicho i bardzo starannie, powtórzył wszystkich od początku. Niczego nie pomylił.',
  ] },
  mikrofon: { title: 'WOLNE OKNO', texts: [
    'Najpierw stuknęło dłuto o granit. Potem ktoś zagrał oberka od miejsca, w którym przerwał, a pod nim odezwał się dzwonek wyjęty z wody.',
    'Nikt się nie przedstawiał jak w radiu. Mówili „to ja” i było wiadomo kto. Ktoś się pokłócił o miedzę. Ktoś kazał Staszkowi wracać na kolację.',
    'Po dziesięciu minutach zaczęli dzwonić inni. Łucja przełączała ich na antenę jak leciało. Numer 0-4-4-7 był zajęty przez całą noc.',
    'Nad ranem ktoś zapytał w eterze: „A ty, ten co oddychasz, ty masz kogoś?”. Długo nic. A potem: „Nie wiem. Zapomniałem zapytać o siebie”.',
  ] },
  cisza: { title: 'TRZY MINUTY', texts: [
    'Przez pierwszą minutę ludzie myśleli, że padł nadajnik. W całym województwie stukano w obudowy.',
    'W drugiej przestali. Usłyszeli zegar w kuchni, wodę w rurach, kogoś, kto oddycha obok. Niektórzy pierwszy raz od dawna popatrzyli kto.',
    'Zapalały się okna. Nikt nic nie mówił, a jednak w tej ciszy było coraz ciaśniej.',
    'W trzeciej minucie po drugiej stronie ktoś odłożył słuchawkę. Delikatnie, żeby nie przeszkadzać.',
  ] },
  centrala: { title: 'ABONENT CZASOWO NIEOBECNY', texts: [
    'Bezpiecznik wyszedł za drugim razem. Plomba spadła na podłogę i potoczyła się pod szafę. Tam została.',
    'Wszystkie telefony w województwie umilkły w pół dzwonka. Ludzie stali jeszcze chwilę z rękami nad słuchawką.',
    'Potem zaczęli dzwonić do siebie. Najpierw sprawdzić, czy działa. Później już bez powodu.',
    'Nikt mu nie odpowiedział. Kogo brakuje, tego nie będziemy podawać przez telefon. To wiemy sami.',
  ] },
};

const CHOICE: Record<FinaleEnd, { subtitle: string; quote: string; first: string; last: string }> = {
  imiona: {
    subtitle: 'Wszyscy wyczytani, nikt nie skreślony',
    quote: '„Kogo brakuje?” „Już nikogo. Proszę zapisać.”',
    first: 'Rano pod masztem stały trzy ciężarówki bez numerów i nikt z nich nie wysiadł. Kierowcy słuchali radia. Łucja wyniosła im herbatę i zapytała o nazwiska. Podali.',
    last: 'W dzienniku emisji pod datą tej nocy jest jeden wpis, ręką dyżurnej: „22:00 do 5:40, odczytanie obecności. Zakłóceń własnych brak”.',
  },
  mikrofon: {
    subtitle: 'Częstotliwość, której nikt nie prowadzi',
    quote: '„To ja. Wiesz kto.”',
    first: 'Okna nie udało się już zamknąć. Co wieczór po hymnie zamiast śniegu są ludzie: przepis na kwas, zaginiony pies, przeprosiny sprzed trzydziestu lat. Instytut trzy razy przysyłał pismo z zakazem. Za trzecim razem ktoś je przeczytał na antenie, z podziałem na role.',
    last: 'Łucja przeszła na emeryturę w grudniu. Codziennie o dwudziestej drugiej dzwoni do siebie do studia, żeby sprawdzić, czy ktoś odbierze.',
  },
  cisza: {
    subtitle: 'Odpowiedź, której nie dało się zapisać',
    quote: '„[Trzy minuty.]”',
    first: 'Komisja przesłuchała taśmę jedenaście razy i nie znalazła na niej niczego. W protokole ktoś dopisał ołówkiem: „Słychać, że ktoś tam jest”. Nie ustalono, po której stronie.',
    last: 'Od tamtej pory w wielu domach raz dziennie wyłącza się radio. Nie na pamiątkę. Tak po prostu dobrze się wtedy siedzi.',
  },
  centrala: {
    subtitle: 'Numer 0-4-4-7 nie istnieje',
    quote: '„Tego przez telefon nie podajemy.”',
    first: 'W Obiekcie 04 zadzwonił dyżurny telefon i nikt nie odebrał, bo dyżurny był w domu. Pierwszy raz od dwudziestu pięciu lat zdążył na kolację. Żona zapytała, co robił w pracy. Powiedział jej.',
    last: 'Bezpiecznik masz w szufladzie, zawinięty w bilet PKS. Czasem jest ciepły. Nie sprawdzasz częściej, niż trzeba.',
  },
};
const E_RIVER: Record<string, string> = {
  przerwanie_paktu: 'W Starym Przypławie czterdzieści siedem osób słuchało własnych imion, na wszelki wypadek na stojąco. Matka powiedziała, że czytasz za szybko. Potem poprosiła, żeby jeszcze raz.',
  uwolnienie_matki: 'W czterdziestu sześciu sieniach stuknęły o trzeciej wiadra. Zofia wstała, nałożyła płaszcz i poszła od domu do domu, pukać. „Obudź się” – mówiła przez drzwi. – „Dziś można”. W czterech miejscach ktoś otworzył.',
  zamiana_imion: 'Zofia Wójcik siedziała przy odbiorniku do końca. Kiedy odezwał się głos z masztu, wstała tak nagle, że przewróciła krzesło. Nie wiedziała, jak go zawołać. Zawołała: „Synku”. Rzeka nie miała na to żadnego kwitu.',
  wieczna_cisza: 'W Przypławiu wiadro przestało milczeć. Stuknęło raz, około północy. Rano wziąłeś spis, gumkę do papieru wyrzuciłeś za okno i w rubryce „syn” wpisałeś siebie, atramentem.',
  pociag_widmo: 'O trzeciej osiem na suchym peronie zatrzymał się skład. Nikt nie wsiadł. Wysiadła jedna osoba, starszy pan z kotem w koszyku, i zapytał Bolesława, czy to stąd nadają. Pocztówki od reszty miał w kieszeni.',
  prawda_obiektu_04: 'Makieta w Obiekcie 04 zapaliła się o dwudziestej drugiej, dom po domu. Potem zaczęła się rozjeżdżać z oryginałem: tam, gdzie w dolinie ktoś wyszedł przed dom, w makiecie nie miał kto wyjść. Do rana była nieaktualna.',
};
const E_MINE: Record<string, string> = {
  arrest: 'W sądzie w Solnogrodzie sprzątaczka znalazła krzesło dla świadka odsunięte od stołu, jakby ktoś wstał i wyszedł. Na siedzeniu leżała legitymacja Instytutu. Puste miejsce na nazwisko wypełniono drukowanymi literami.',
  press: 'Na Szybie Siódmym jedenaście słuchawek podniosło się naraz. O trzeciej dwanaście Jadwiga połączyła rozmowę, na którą czekała od sześćdziesiątego drugiego roku. Trwała czterdzieści sekund. Nie zapisała treści, choć regulamin każe.',
  mercy: 'Pod ziemią, przy rozebranej grodzi, stało dotąd jedenaście par butów. Rano zostały po nich tylko suche ślady, wszystkie w stronę klatki. Kret mówi, że wreszcie skończyli szychtę.',
};
const E_CITY: Record<string, string> = {
  lista: 'W Solnogrodzie wyczytano listę drugi raz i tym razem nikt nie musiał się domyślać, po co są przerwy. „Jestem” mówiono z balkonów. Zielińska wydrukowała numer bez tytułu. Pod spodem było dość miejsca.',
  wstyd: 'Na tarasie Ratusza rozstawiono tej nocy cztery filiżanki. Przyszły trzy osoby. Kowal i Helena siedzieli na dwóch końcach stołu i nie rozmawiali. Ale podał jej cukier.',
  kasztany: 'W chatce nad jeziorem radio działało, choć Nina twierdziła, że znów się psuje. Kowal słuchał listy, którą nosił w kieszeni, i przy każdym nazwisku odkładał na parapet jeden kasztan. Zostało trzydzieści jeden. Potem się ubrał i pojechał do miasta przeczytać ją sam.',
  mozaika: 'W „Mozaice” słuchali przy jednym stoliku: Helena, Maja, Kowal i Sowa. Kiedy z głośnika poszło pianino, nikt nie zapytał, skąd. Lewa ręka, a po chwili prawa. Trochę się spóźniała, ale doszła.',
};
const VILLAGE_LINE: Record<VillageId, string> = {
  kamionka: 'w Kamionce na granicie stanęło pełne nazwisko',
  lipowiec: 'w Lipowcu dograno oberka do końca',
  borki: 'z Borek słychać było dzwonek, który przestał być sekretem',
  zarzecze: 'w Zarzeczu Ten z Ławki odezwał się na własne imię',
  brzozowka: 'w Brzozówce sędzia odgwizdał koniec meczu',
  jodlow: 'w Jodłowie zgaszono choinkę i nikt nie musiał robić tego sam',
  solny_dol: 'w Solnym Dole dosypano soli do zupy i przypomniano sobie, gdzie są klucze',
  podgorze: 'z Podgórza ktoś wykręcił numer do miasta i miał co powiedzieć',
};

function villageParagraph(flags: Flags): string {
  const list = VILLAGES.filter((v) => flags[villageFlag(v.id, 'glos')]).map((v) => VILLAGE_LINE[v.id]);
  if (!list.length) return 'Ze wsi nie nadszedł żaden głos. Paliły się tam światła, ale nikt nie miał jak powiedzieć, czyje. Osiem kropek na mapie i przy każdej ktoś, kto by chętnie opowiedział, gdyby go zapytać.';
  if (list.length === 1) return `Ze wsi doszedł jeden głos: ${list[0]}. Pozostałe siedem milczało grzecznie, jak ludzie, których nikt nie poprosił.`;
  const last = list.pop()!;
  return `Odezwały się wsie: ${list.join(', ')}, a ${last}.${list.length === 7 ? ' Osiem na osiem. Na mapie w Instytucie trzeba było dorysować legendę.' : ''}`;
}

export function resolveFinale(s: Snap): StoryEnding | null {
  const end = finaleEnd(s.flags);
  if (!end) return null;
  const c = CHOICE[end];
  return {
    kicker: 'Noc Obecności · finał trzech historii',
    place: 'Województwo',
    series: 'Noc Obecności',
    testimonyPrefix: '',
    title: { imiona: 'Lista obecności', mikrofon: 'Wolne okno', cisza: 'Trzy minuty', centrala: 'Abonent nieobecny' }[end],
    subtitle: c.subtitle,
    quote: c.quote,
    epilogue: [c.first, E_RIVER[s.endingReached ?? ''] ?? E_RIVER.wieczna_cisza, E_MINE[mineEnd(s.flags)], E_CITY[cityEnd(s.flags)], villageParagraph(s.flags), c.last],
  };
}
