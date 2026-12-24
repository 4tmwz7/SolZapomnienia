import type {
  DialogueNode,
  EndingDef,
  EndingId,
  NpcDef,
  SideQuestDef,
  TestimonyDef,
} from '../types/game';
import { MINE_NPCS, MINE_SIDE_QUESTS, MINE_TESTIMONIES } from './mineData';
import { CAPITAL_NPCS, CAPITAL_SIDE_QUESTS, CAPITAL_TESTIMONIES } from './capitalStory';

/**
 * Narracja: „Sól Zapomnienia — Kronika Zalanych”.
 * Zasady: polszczyzna 1987, niedopowiedzenie, konkret zmysłowy,
 * krótkie repliki (maks. 2–3 zdania na węzeł).
 */

/* ------------------------------------------------------------------ */
/* NPC-e                                                               */
/* ------------------------------------------------------------------ */

export const NPCS: NpcDef[] = [
  {
    id: 'jozef',
    name: 'Przewoźnik Józef',
    role: 'Przewoźnik na zalanej grobli',
    region: 'stary_przyplaw',
    x: 18,
    z: -280,
    accessibleAtWater: 3,
    coatColor: '#4a4238',
    accentColor: '#b5793a',
    greetingNodeByWater: {
      3: 'jozef_start',
      2: 'jozef_lowwater',
      1: 'jozef_lowwater',
      0: 'jozef_dry',
    },
    defaultStartNode: 'jozef_start',
    nodes: {
      jozef_start: {
        id: 'jozef_start',
        speaker: 'Józef',
        text: 'Wójcik wsiada. Reszta niech stoi na grobli, bo dno miękkie.',
        choices: [
          { text: 'Dokąd dziś płyniesz?', nextNodeId: 'jozef_route' },
          { text: 'Pamiętasz Wójcikową?', nextNodeId: 'jozef_mother' },
          { text: 'Dlaczego mówisz tylko nazwiskami?', nextNodeId: 'jozef_names' },
          { text: 'Zejdę z grobli.', nextNodeId: null },
        ],
      },
      jozef_route: {
        id: 'jozef_route',
        speaker: 'Józef',
        text: 'Do kapliczek. Do stacji, jak woda pozwala. PKS nie jeździ od osiemdziesiątego pierwszego, to ja mam rozkład.',
        choices: [
          { text: 'Co wożą inni?', nextNodeId: 'jozef_cargo' },
          { text: 'A co wozisz dla rzeki?', nextNodeId: 'jozef_water' },
          { text: 'Wracam na groblę.', nextNodeId: 'jozef_start' },
        ],
      },
      jozef_cargo: {
        id: 'jozef_cargo',
        speaker: 'Józef',
        text: 'Chleb. Mąkę. Trumnę czasem. Nowakowa ostatnio chciała tylko węgiel i spokój. Dałem węgiel.',
        choices: [
          { text: 'Znałeś moją matkę?', nextNodeId: 'jozef_mother' },
          { text: 'Wracam na groblę.', nextNodeId: 'jozef_start' },
        ],
      },
      jozef_names: {
        id: 'jozef_names',
        speaker: 'Józef',
        text: 'Imiona oddaje się rzece. Nazwisko zostaje w rejestrze łodzi, bo rzeka nie umie czytać. I dobrze.',
        choices: [
          { text: 'Moja matka oddała swoje imię.', nextNodeId: 'jozef_water', setsFlag: 'jozef_knows_mother' },
          { text: 'A ty swoje oddałeś?', nextNodeId: 'jozef_self' },
          { text: 'W czterdziestym siódmym rzeka wypuściła jedno dziecko. Wiozłeś je?', nextNodeId: 'jozef_kosz', requiresTestimony: 'test_15', hideWhenLocked: true },
        ],
      },
      jozef_kosz: {
        id: 'jozef_kosz',
        speaker: 'Józef',
        text: 'Kosz na bieliznę, sztuk jeden. Bez nazwiska. Złapałem go bosakiem pod wierzbą, już koło Nowego Brzegu. Myślałem, że ktoś zgubił pranie. A pranie otworzyło oczy.',
        choices: [
          { text: 'I co zrobiłeś?', nextNodeId: 'jozef_kosz_powrot' },
        ],
      },
      jozef_kosz_powrot: {
        id: 'jozef_kosz_powrot',
        speaker: 'Józef',
        text: 'Zawiozłem pod prąd. Stała po pas w wodzie i trzymała sam sznur, już bez niczego na końcu. Nie krzyknęła. Zajrzała do kosza i powiedziała: „Przemókł, trzeba przebrać”. …Czterdzieści lat mówię na ciebie Wójcik i czekam, aż zapytasz.',
        choices: [
          { text: 'Dziękuję, że zawróciłeś.', nextNodeId: 'jozef_start', setsFlag: 'jozef_kosz' },
        ],
      },
      jozef_self: {
        id: 'jozef_self',
        speaker: 'Józef',
        text: 'Ja tylko wywożę. Jak przestanę mówić nazwiskami, łódź zacznie wracać pusta. Już raz tak było, w siedemdziesiątym ósmym.',
        choices: [
          { text: 'Wracam na groblę.', nextNodeId: 'jozef_start' },
        ],
      },
      jozef_mother: {
        id: 'jozef_mother',
        speaker: 'Józef',
        text: 'Wójcikowa płaciła mąką. Bez imienia stała na rufie, jakby czekała na przystanku, którego nie ma. Kubek zostawiła u Tomasza w sieni.',
        choices: [
          {
            text: 'Widziałeś kubek matki w sieni Tomasza?',
            nextNodeId: 'jozef_mother_cup',
            requiresClue: 'art_kubek_matki',
          },
          { text: 'Kiedy odchodziła?', nextNodeId: 'jozef_when' },
          { text: 'Wracam na groblę.', nextNodeId: 'jozef_start' },
        ],
      },
      jozef_mother_cup: {
        id: 'jozef_mother_cup',
        speaker: 'Józef',
        text: 'Ten z niebieskim paskiem. Jak się go postawi na stole, to woda w środku zawsze stoi w miejscu. Nawet w łódce.',
        choices: [
          { text: 'Płynę do Tomasza.', nextNodeId: 'jozef_start', setsFlag: 'jozef_cup_seen' },
        ],
      },
      jozef_when: {
        id: 'jozef_when',
        speaker: 'Józef',
        text: 'Nie odeszła. Tylko przestała odpowiadać na imię. Siedziała potem przy studni i słuchała, jak ktoś woła ją z dna.',
        choices: [
          { text: 'Wracam na groblę.', nextNodeId: 'jozef_start' },
        ],
      },
      jozef_water: {
        id: 'jozef_water',
        speaker: 'Józef',
        text: 'Woda bierze imiona co siedem lat. W czterdziestym siódmym wzięła więcej, bo ludzie podpisali umowę w zakrystii. Marek ma to w kronice.',
        choices: [
          {
            text: 'Słyszałem echo przy wodzie. Co to było?',
            nextNodeId: 'jozef_echo',
            requiresClue: 'echo_pakt_nad_woda',
          },
          { text: 'Zejdę z grobli.', nextNodeId: null },
        ],
      },
      jozef_echo: {
        id: 'jozef_echo',
        speaker: 'Józef',
        text: 'To nie echo. Rzeka oddaje czasem cudze zdanie, jak łódź oddaje przepaloną żarówkę. Trzeba słuchać, co stoi między zdaniem a ciszą.',
        choices: [
          { text: 'Wracam na groblę.', nextNodeId: 'jozef_start' },
        ],
      },
      jozef_lowwater: {
        id: 'jozef_lowwater',
        speaker: 'Józef',
        text: 'Widzi pan? Dno wyszło. Stare rolety, rower bez łańcucha, Kowalska skrzynka na listy. Woda nie lubi, jak się jej zagląda pod spód.',
        choices: [
          { text: 'Dokąd teraz płyniesz?', nextNodeId: 'jozef_route' },
          { text: 'Zejdę z grobli.', nextNodeId: null },
        ],
      },
      jozef_dry: {
        id: 'jozef_dry',
        speaker: 'Józef',
        text: 'Łódź stoi na piachu. Niech stoi. Jak zechce popłynąć sama, to i tak nikt jej nie zatrzyma.',
        choices: [
          { text: 'Pogadajmy jeszcze chwilę.', nextNodeId: 'jozef_start' },
          { text: 'Zejdę z grobli.', nextNodeId: null },
        ],
      },
    },
  },

  {
    id: 'tomasz',
    name: 'Brat Tomasz',
    role: 'Mieszkaniec domu Wójcików w sieni z solą',
    region: 'stary_przyplaw',
    interiorId: 'dom_matki',
    x: 3,
    z: -2,
    accessibleAtWater: 3,
    coatColor: '#5a3d2b',
    accentColor: '#c9a86a',
    greetingNodeByWater: {
      3: 'tomasz_start',
      2: 'tomasz_lowwater',
      1: 'tomasz_lowwater',
      0: 'tomasz_dry',
    },
    defaultStartNode: 'tomasz_start',
    nodes: {
      tomasz_start: {
        id: 'tomasz_start',
        speaker: 'Tomasz',
        text: 'Nie zamykaj sieni na haczyk. Matka przychodzi po trzeciej z wiadrem i potem cała podłoga jest słona.',
        choices: [
          { text: 'Skąd wiesz, że to ona?', nextNodeId: 'tomasz_mother' },
          { text: 'Pokaż mi dom.', nextNodeId: 'tomasz_house' },
          { text: 'Musimy znaleźć jej imię.', nextNodeId: 'tomasz_name' },
        ],
      },
      tomasz_mother: {
        id: 'tomasz_mother',
        speaker: 'Tomasz',
        text: 'Stawia wiadro pod ławką. Zawsze tak samo, prawą ręką. Potem siada przy oknie i wystukuje paznokciem rytm. Ten ze ściennego zegara.',
        choices: [
          {
            text: 'Mam jej kubek z niebieskim paskiem.',
            nextNodeId: 'tomasz_cup',
            requiresClue: 'art_kubek_matki',
          },
          { text: 'Domyślasz się, czego chce?', nextNodeId: 'tomasz_want' },
          { text: 'Wracam do sieni.', nextNodeId: 'tomasz_start' },
        ],
      },
      tomasz_cup: {
        id: 'tomasz_cup',
        speaker: 'Tomasz',
        text: 'Postaw go przy wiadrze. Tylko nie na środku stołu. Ona potem chodzi dokoła i jakby szukała miejsca na kciuk.',
        choices: [
          {
            text: 'Słyszałem ją w echu przy domu.',
            nextNodeId: 'tomasz_echo',
            requiresClue: 'echo_matka_sien',
          },
          { text: 'Wracam do sieni.', nextNodeId: 'tomasz_start' },
        ],
      },
      tomasz_echo: {
        id: 'tomasz_echo',
        speaker: 'Tomasz',
        text: 'No to już słyszałeś. Nie pytaj mnie, co mówiła, bo ja słyszę tylko wiadro. I to, że podłoga znowu będzie słona.',
        choices: [
          { text: 'Wracam do sieni.', nextNodeId: 'tomasz_start', setsFlag: 'tomasz_heard_mother' },
        ],
      },
      tomasz_house: {
        id: 'tomasz_house',
        speaker: 'Tomasz',
        text: 'Sól jest na progach, na framudze, w zeszycie w kratkę. Na cudzym zdjęciu też. Zdejmij buty, bo potem wszystko nosisz po domu.',
        choices: [
          { text: 'Co zostało po ojcu?', nextNodeId: 'tomasz_father' },
          { text: 'Gdzie trzymasz metryki?', nextNodeId: 'tomasz_docs' },
        ],
      },
      tomasz_father: {
        id: 'tomasz_father',
        speaker: 'Tomasz',
        text: 'Narzędzia, klucze od śluzy, zapach oleju. Klucz do komórki zawsze chował pod wycieraczką. Nawet jak wycieraczka była mokra.',
        choices: [
          {
            text: 'Klucz od śluzy pasuje do wyrobisk?',
            nextNodeId: 'tomasz_key',
            requiresClue: 'art_klucz_sluzy',
          },
          { text: 'Wracam do sieni.', nextNodeId: 'tomasz_start' },
        ],
      },
      tomasz_key: {
        id: 'tomasz_key',
        speaker: 'Tomasz',
        text: 'Tak, tym od komórki. Górnicy solni mylą go z dyżurnym codziennie. Słyszałem ich na stacji, jak mówili o węglu i soli.',
        choices: [
          { text: 'Wracam do sieni.', nextNodeId: 'tomasz_start' },
        ],
      },
      tomasz_docs: {
        id: 'tomasz_docs',
        speaker: 'Tomasz',
        text: 'W puszce po herbacie. Matka zawsze kładła metrykę pod spodem, tam gdzie dzieci nie sięgają. Jakby wiedziała, że kiedyś trzeba będzie ją wyjąć.',
        choices: [
          {
            text: 'Mam metrykę Zofii.',
            nextNodeId: 'tomasz_metric',
            requiresClue: 'art_metryka_zofii',
          },
          { text: 'Wracam do sieni.', nextNodeId: 'tomasz_start' },
        ],
      },
      tomasz_metric: {
        id: 'tomasz_metric',
        speaker: 'Tomasz',
        text: 'To połóż ją na stole równo, w kratkę. Ona nie lubi, jak papier jest krzywo. Nawet jak już nie ma imienia.',
        choices: [
          { text: 'Wracam do sieni.', nextNodeId: 'tomasz_start', setsFlag: 'tomasz_saw_metric' },
        ],
      },
      tomasz_name: {
        id: 'tomasz_name',
        speaker: 'Tomasz',
        text: 'Imię jest w metryce, ale ona nie odpowiada na nie z wody. Trzeba je złożyć z kubkiem i echem, inaczej będzie tylko papier.',
        choices: [
          {
            text: 'Złożyłem zeznanie o kubku i echu z sieni.',
            nextNodeId: 'tomasz_testimony',
            requiresTestimony: 'test_2',
          },
          { text: 'Wracam do sieni.', nextNodeId: 'tomasz_start' },
        ],
      },
      tomasz_testimony: {
        id: 'tomasz_testimony',
        speaker: 'Tomasz',
        text: 'No widzisz. Teraz podłoga śmierdzi herbatą, nie solą. To dobry znak. Idź dalej, ja zostanę przy wiadrze.',
        choices: [
          { text: 'Wracam do sieni.', nextNodeId: 'tomasz_start' },
        ],
      },
      tomasz_want: {
        id: 'tomasz_want',
        speaker: 'Tomasz',
        text: 'Chce, żeby ktoś ją zawołał po ludzku. Nie mam odwagi. Za każdym razem, jak wołam, woda za oknem robi się wyższa o palec.',
        choices: [
          { text: 'Wracam do sieni.', nextNodeId: 'tomasz_start' },
        ],
      },
      tomasz_lowwater: {
        id: 'tomasz_lowwater',
        speaker: 'Tomasz',
        text: 'Woda opadła i w sieni widać ślady. Małe, bose, od okna do ławki. Nie chodź po nich w butach.',
        choices: [
          { text: 'Idę za śladami.', nextNodeId: 'tomasz_start', setsFlag: 'tomasz_tracks_seen' },
          { text: 'Wracam do sieni.', nextNodeId: 'tomasz_start' },
        ],
      },
      tomasz_dry: {
        id: 'tomasz_dry',
        speaker: 'Tomasz',
        text: 'Suche dno. Wiadro stoi puste. Pierwszy raz od lat nie muszę po trzeciej wstawać. I nie wiem, czy to dobrze.',
        choices: [
          { text: 'Wracam do sieni.', nextNodeId: 'tomasz_start' },
        ],
      },
    },
  },

  {
    id: 'marek',
    name: 'Ksiądz Marek',
    role: 'Proboszcz archipelagu kapliczek, kronikarz paktu',
    region: 'archipelag_kapliczek',
    interiorId: 'zakrystia',
    x: 0,
    z: -4,
    accessibleAtWater: 3,
    coatColor: '#2e2a26',
    accentColor: '#8a7a5c',
    greetingNodeByWater: {
      3: 'marek_start',
      2: 'marek_lowwater',
      1: 'marek_lowwater',
      0: 'marek_dry',
    },
    defaultStartNode: 'marek_start',
    nodes: {
      marek_start: {
        id: 'marek_start',
        speaker: 'Ks. Marek',
        text: 'Podpisaliśmy w zakrystii. Piąty wers w kronice sam się rozmazuje.',
        choices: [
          { text: 'Co podpisaliście w 1947 roku?', nextNodeId: 'marek_pact' },
          { text: 'Pokaż mi kronikę.', nextNodeId: 'marek_chronicle' },
          { text: 'Dlaczego wers się rozmazuje?', nextNodeId: 'marek_verse' },
        ],
      },
      marek_pact: {
        id: 'marek_pact',
        speaker: 'Ks. Marek',
        text: 'Umowę z rzeką. Wieś oddaje imiona w zamian za to, że woda nie zabiera domów. Brzmi uczciwie tylko na papierze.',
        choices: [
          {
            text: 'Mam spis mieszkańców i echo z zakrystii.',
            nextNodeId: 'marek_testimony1',
            requiresTestimony: 'test_1',
          },
          { text: 'Kto podpisał pierwszy?', nextNodeId: 'marek_signers' },
          { text: 'Wracam do zakrystii.', nextNodeId: 'marek_start' },
        ],
      },
      marek_testimony1: {
        id: 'marek_testimony1',
        speaker: 'Ks. Marek',
        text: 'Tak podpisują urzędnicy lokalu: najpierw spis, potem echo. Teraz piąty wers przestanie się rozmywać. Przynajmniej na chwilę.',
        choices: [
          { text: 'Wracam do zakrystii.', nextNodeId: 'marek_start', setsFlag: 'marek_read_test1' },
        ],
      },
      marek_signers: {
        id: 'marek_signers',
        speaker: 'Ks. Marek',
        text: 'Sołtys, nauczyciel, mój poprzednik. I kobiety, które wytypowały imiona. Matka twoja była ostatnia. Miała wtedy twój wiek.',
        choices: [
          { text: 'Wracam do zakrystii.', nextNodeId: 'marek_start' },
        ],
      },
      marek_chronicle: {
        id: 'marek_chronicle',
        speaker: 'Ks. Marek',
        text: 'Leży w dzwonnicy, w pudle po butach. Nie wolno jej otwierać mokrymi rękami. Sól papier zjada szybciej niż ogień.',
        choices: [
          {
            text: 'Mam spis mieszkańców z archiwum.',
            nextNodeId: 'marek_list',
            requiresClue: 'art_spis_mieszkancow',
          },
          { text: 'Wracam do zakrystii.', nextNodeId: 'marek_start' },
        ],
      },
      marek_list: {
        id: 'marek_list',
        speaker: 'Ks. Marek',
        text: 'Spis z czterdziestego siódmego. Brakuje tylko jednego imienia i pół zdania. To połóż obok kroniki, wierszem do rynny.',
        choices: [
          { text: 'Wracam do zakrystii.', nextNodeId: 'marek_start' },
        ],
      },
      marek_verse: {
        id: 'marek_verse',
        speaker: 'Ks. Marek',
        text: 'Bo piąty wers pamięta imię, którego miało nie być. Pismo się rozjeżdża, jak woda podnosi się o centymetr.',
        choices: [
          {
            text: 'Słyszałem pakt nad wodą.',
            nextNodeId: 'marek_echo',
            requiresClue: 'echo_pakt_nad_woda',
          },
          { text: 'Wracam do zakrystii.', nextNodeId: 'marek_start' },
        ],
      },
      marek_echo: {
        id: 'marek_echo',
        speaker: 'Ks. Marek',
        text: 'To znaczy, że rzeka czyta głośniej niż my. Nie odpowiadaj jej. Najpierw złóż metrykę z echem, potem idź nad wodę.',
        choices: [
          {
            text: 'Mam złożone zeznanie o pakcie.',
            nextNodeId: 'marek_final',
            requiresTestimony: 'test_9',
          },
          { text: 'Wracam do zakrystii.', nextNodeId: 'marek_start' },
        ],
      },
      marek_final: {
        id: 'marek_final',
        speaker: 'Ks. Marek',
        text: 'Idź do Monolitu na dnie. Tam nie ma kazania, tylko decyzja. Weź metrykę, kubek i odwagę. Reszty nauczy cię matka.',
        choices: [
          { text: 'Wracam do zakrystii.', nextNodeId: 'marek_start', setsFlag: 'marek_sent_to_monolith' },
        ],
      },
      marek_lowwater: {
        id: 'marek_lowwater',
        speaker: 'Ks. Marek',
        text: 'Kapliczki wyszły z wody. Na każdej inna sól, na każdej inny rok. Policz je sam, ja już swoje policzyłem.',
        choices: [
          { text: 'Wracam do zakrystii.', nextNodeId: 'marek_start' },
        ],
      },
      marek_dry: {
        id: 'marek_dry',
        speaker: 'Ks. Marek',
        text: 'Dno jest suche. Kronika przestała się rozmywać. Pierwszy raz od czterdziestego siódmego czytam ją w całości.',
        choices: [
          { text: 'Wracam do zakrystii.', nextNodeId: 'marek_start' },
        ],
      },
    },
  },

  {
    id: 'irena',
    name: 'Kinooperatorka Irena',
    role: 'Kinooperatorka w Kinie „Bałtyk” w Nowym Brzegu',
    region: 'nowy_brzeg',
    interiorId: 'kino_baltyk',
    x: -4,
    z: -8,
    accessibleAtWater: 3,
    coatColor: '#3a3330',
    accentColor: '#c46a3a',
    greetingNodeByWater: {
      3: 'irena_start',
      2: 'irena_lowwater',
      1: 'irena_lowwater',
      0: 'irena_dry',
    },
    defaultStartNode: 'irena_start',
    nodes: {
      irena_start: {
        id: 'irena_start',
        speaker: 'Irena',
        text: 'Ciszej. Szpula się kończy, a ja nie mam trzeciej kopii. Usiądź na końcu rzędu, tam nie widać łączeń.',
        choices: [
          { text: 'Co puszczasz w kółko?', nextNodeId: 'irena_film' },
          { text: 'Skąd masz taśmę z czterdziestego siódmego?', nextNodeId: 'irena_tape' },
          { text: 'Widziałaś kobietę bez imienia?', nextNodeId: 'irena_woman' },
        ],
      },
      irena_film: {
        id: 'irena_film',
        speaker: 'Irena',
        text: 'Kronikę z czterdziestego siódmego. Podpisanie w zakrystii, potem cięcie w wodę. Zawsze to samo cięcie, bo ktoś wyciął resztę nożyczkami.',
        choices: [
          {
            text: 'Mam taśmę z seansu.',
            nextNodeId: 'irena_tape_seen',
            requiresClue: 'art_tasma_kina',
          },
          { text: 'Wracam do budki.', nextNodeId: 'irena_start' },
        ],
      },
      irena_tape_seen: {
        id: 'irena_tape_seen',
        speaker: 'Irena',
        text: 'Odtwórz ją na stole, nie na projektorze. Taśma pamięta dłonie. Jak ją przewiniesz za szybko, numer ewidencji zniknie.',
        choices: [
          {
            text: 'Słyszałem ewidencję z osiemdziesiątego siódmego.',
            nextNodeId: 'irena_echo',
            requiresClue: 'echo_ewidencja_1987',
          },
          { text: 'Wracam do budki.', nextNodeId: 'irena_start' },
        ],
      },
      irena_echo: {
        id: 'irena_echo',
        speaker: 'Irena',
        text: 'Numer się zgadza z planem sali. Kamera stoi przy drzwiach, ale filmu nie ma. To znaczy, że ktoś montował miasto bez ludzi.',
        choices: [
          {
            text: 'Taśma i ewidencja dają zeznanie.',
            nextNodeId: 'irena_testimony',
            requiresTestimony: 'test_3',
          },
          { text: 'Wracam do budki.', nextNodeId: 'irena_start' },
        ],
      },
      irena_testimony: {
        id: 'irena_testimony',
        speaker: 'Irena',
        text: 'Cięcie domknięte. Teraz puszczam dalej, bo pętla bez końca jest gorsza niż przerwa w taśmie. Idź do drugiej śluzy.',
        choices: [
          { text: 'Wracam do budki.', nextNodeId: 'irena_start', setsFlag: 'irena_test3_read' },
        ],
      },
      irena_tape: {
        id: 'irena_tape',
        speaker: 'Irena',
        text: 'Przysłali ją z archiwum miejskiego w sześćdziesiątym ósmym. Na pudełku: Nr 14, nie wyświetlać. Wyświetlam od osiemdziesiątego trzeciego.',
        choices: [
          { text: 'Wracam do budki.', nextNodeId: 'irena_start' },
        ],
      },
      irena_woman: {
        id: 'irena_woman',
        speaker: 'Irena',
        text: 'Wchodzi na ostatnią klatkę, zawsze o tym samym metrze. Nie zatrzymuje się. Kadr ją łapie, ale twarzy nie zostawia.',
        choices: [
          { text: 'Wracam do budki.', nextNodeId: 'irena_start' },
        ],
      },
      irena_lowwater: {
        id: 'irena_lowwater',
        speaker: 'Irena',
        text: 'Woda opadła, a projektor dalej idzie. W Nowym Brzegu słychać ulicę przez ścianę. To pierwszy seans, który nie musi udawać suchej sali.',
        choices: [
          { text: 'Wracam do budki.', nextNodeId: 'irena_start' },
        ],
      },
      irena_dry: {
        id: 'irena_dry',
        speaker: 'Irena',
        text: 'Koniec szpuli. Ostatnia klatka stoi w miejscu. Kobieta przy oknie znika razem z napisem końcowym.',
        choices: [
          { text: 'Wracam do budki.', nextNodeId: 'irena_start' },
        ],
      },
    },
  },

  {
    id: 'kowalczyk',
    name: 'Sierżant Kowalczyk',
    role: 'Dyżurny posterunku MO w Nowym Brzegu, strażnik kartotek',
    region: 'nowy_brzeg',
    interiorId: 'posterunek_mo',
    x: -3,
    z: -4,
    accessibleAtWater: 3,
    coatColor: '#35402e',
    accentColor: '#a8a04a',
    greetingNodeByWater: {
      3: 'kowalczyk_start',
      2: 'kowalczyk_lowwater',
      1: 'kowalczyk_lowwater',
      0: 'kowalczyk_dry',
    },
    defaultStartNode: 'kowalczyk_start',
    nodes: {
      kowalczyk_start: {
        id: 'kowalczyk_start',
        speaker: 'Sierżant Kowalczyk',
        text: 'Stanowisko: posterunek. Stan osobowy: jeden. Proszę podać imię i nazwisko do protokołu. Aha. U nas nazwiska znikają szybciej niż meldunki.',
        choices: [
          { text: 'Po co trzymasz kartoteki zaginionych?', nextNodeId: 'kowalczyk_files' },
          { text: 'Dlaczego nie wychodzisz po zmroku?', nextNodeId: 'kowalczyk_night' },
          { text: 'Szukam zaginionej Zofii Wójcik.', nextNodeId: 'kowalczyk_zofia' },
        ],
      },
      kowalczyk_files: {
        id: 'kowalczyk_files',
        speaker: 'Sierżant Kowalczyk',
        text: 'Kartoteka A: zmarli. Kartoteka B: wyjechali. Kartoteka C: bez nazwiska, tylko rok i ulica. Wójcikowa jest we wszystkich trzech naraz.',
        choices: [
          {
            text: 'Mam teczkę z posterunku.',
            nextNodeId: 'kowalczyk_folder',
            requiresClue: 'art_teczka_mo',
          },
          { text: 'Wracam do dyżurki.', nextNodeId: 'kowalczyk_start' },
        ],
      },
      kowalczyk_folder: {
        id: 'kowalczyk_folder',
        speaker: 'Sierżant Kowalczyk',
        text: 'Teczka: spis mieszkańców, radiogram numer jeden, dopisek ołówkiem. Położy ją pan na stole równo. Krzywo — to protokół odrzuci.',
        choices: [
          {
            text: 'Słyszałem radiostację MO.',
            nextNodeId: 'kowalczyk_radio',
            requiresClue: 'echo_radiostacja_mo',
          },
          { text: 'Wracam do dyżurki.', nextNodeId: 'kowalczyk_start' },
        ],
      },
      kowalczyk_radio: {
        id: 'kowalczyk_radio',
        speaker: 'Sierżant Kowalczyk',
        text: 'Odbiór potwierdzony. W radiogramie wołają kobietę bez imienia i proszą o potwierdzenie odbioru. Potwierdzenie w Kodeksie będzie wystarczające.',
        choices: [
          {
            text: 'Teczka i radiostacja dają zeznanie.',
            nextNodeId: 'kowalczyk_testimony',
            requiresTestimony: 'test_10',
          },
          { text: 'Wracam do dyżurki.', nextNodeId: 'kowalczyk_start' },
        ],
      },
      kowalczyk_testimony: {
        id: 'kowalczyk_testimony',
        speaker: 'Sierżant Kowalczyk',
        text: 'Zeznanie nr 10 przyjęte. Spis z posterunku podpisuję własnoręcznie. Po raz pierwszy od czterdziestego siódmego ktoś to robi zwykłym długopisem.',
        choices: [
          { text: 'Wracam do dyżurki.', nextNodeId: 'kowalczyk_start', setsFlag: 'kowalczyk_test10_read' },
        ],
      },
      kowalczyk_night: {
        id: 'kowalczyk_night',
        speaker: 'Sierżant Kowalczyk',
        text: 'Po zmroku rynek należy do tych bez nazwisk. Idę wtedy tylko do okna. Z okna widzę więcej niż z nocnego patrolu.',
        choices: [
          { text: 'Wracam do dyżurki.', nextNodeId: 'kowalczyk_start' },
        ],
      },
      kowalczyk_zofia: {
        id: 'kowalczyk_zofia',
        speaker: 'Sierżant Kowalczyk',
        text: 'Wójcikowa, Zofia, urodzona przed wojną, zameldowana wszędzie i nigdzie. Raport zamykam z uwagą: zgon niepotwierdzony.',
        choices: [
          { text: 'Wracam do dyżurki.', nextNodeId: 'kowalczyk_start' },
        ],
      },
      kowalczyk_lowwater: {
        id: 'kowalczyk_lowwater',
        speaker: 'Sierżant Kowalczyk',
        text: 'Poziom wody niższy. Kartoteki suche. Po zmroku wyjdę tylko do drzwi. Ale wyjdę. To postęp służbowy.',
        choices: [
          { text: 'Wracam do dyżurki.', nextNodeId: 'kowalczyk_start' },
        ],
      },
      kowalczyk_dry: {
        id: 'kowalczyk_dry',
        speaker: 'Sierżant Kowalczyk',
        text: 'Posterunek suchy, radiostacja milczy. Raport końcowy napiszę rano. Dziś tylko odetchnę przy otwartych drzwiach.',
        choices: [
          { text: 'Wracam do dyżurki.', nextNodeId: 'kowalczyk_start' },
        ],
      },
    },
  },

  {
    id: 'stanislawa',
    name: 'Aptekarka Stanisława',
    role: 'Aptekarka przy rynku Nowego Brzegu, pamięć nocy z 1947 roku',
    region: 'nowy_brzeg',
    x: 245,
    z: -258.6,
    accessibleAtWater: 3,
    coatColor: '#5c4a3a',
    accentColor: '#b8c49a',
    greetingNodeByWater: {
      3: 'stanislawa_start',
      2: 'stanislawa_lowwater',
      1: 'stanislawa_lowwater',
      0: 'stanislawa_dry',
    },
    defaultStartNode: 'stanislawa_start',
    nodes: {
      stanislawa_start: {
        id: 'stanislawa_start',
        speaker: 'Stanisława',
        text: 'Cicho, tylko nie stukaj łyżeczką po szkle. Mieszam sól z melisą na bezsenność. Na tamto, co nie śpi od czterdziestego siódmego.',
        choices: [
          { text: 'Kto przychodził po środki uspokajające w 1947 roku?', nextNodeId: 'stanislawa_visitors' },
          { text: 'Co mieszasz do soli?', nextNodeId: 'stanislawa_herbs' },
          { text: 'Pamiętasz Zofię Wójcik?', nextNodeId: 'stanislawa_zofia' },
        ],
      },
      stanislawa_visitors: {
        id: 'stanislawa_visitors',
        speaker: 'Stanisława',
        text: 'Trzy kobiety i ksiądz. Brali waleriany i pół butelki spirytusu na podpisy. Wrócili przed świtem i nikt nie pytał o imiona.',
        choices: [
          {
            text: 'Mam spis mieszkańców wsi.',
            nextNodeId: 'stanislawa_list',
            requiresClue: 'art_spis_mieszkancow',
          },
          { text: 'Wracam za ladę.', nextNodeId: 'stanislawa_start' },
        ],
      },
      stanislawa_list: {
        id: 'stanislawa_list',
        speaker: 'Stanisława',
        text: 'Porównam ze swoimi receptami. Numery domów się zgadzają. Przy jednym brak nazwiska, jest tylko krzyżyk ołówkiem.',
        choices: [
          {
            text: 'Mam kubek Zofii z niebieskim paskiem.',
            nextNodeId: 'stanislawa_cup',
            requiresClue: 'art_kubek_matki',
          },
          { text: 'Wracam za ladę.', nextNodeId: 'stanislawa_start' },
        ],
      },
      stanislawa_cup: {
        id: 'stanislawa_cup',
        speaker: 'Stanisława',
        text: 'Ten kubek nosiła po wodę. Zofia zawsze płaciła mąką i prosiła o melisę bez soli. Sól zostawiała rzeka w jej sieni.',
        choices: [
          { text: 'Wracam za ladę.', nextNodeId: 'stanislawa_start', setsFlag: 'stanislawa_quest_apteka' },
        ],
      },
      stanislawa_herbs: {
        id: 'stanislawa_herbs',
        speaker: 'Stanisława',
        text: 'Melisa, rumianek, odrobinę soli na ciśnienie. Synku, sól leczy rany, a bezsenność leczy cisza. Obie rzeczy mylę w aptece codziennie.',
        choices: [
          { text: 'Wracam za ladę.', nextNodeId: 'stanislawa_start' },
        ],
      },
      stanislawa_zofia: {
        id: 'stanislawa_zofia',
        speaker: 'Stanisława',
        text: 'Zofia brała melisę i nie brała nic na sen. Mówiła, że kto nie śpi, ten pamięta. Ostatni raz stała tu w noc paktu.',
        choices: [
          {
            text: 'Złożyłem zeznanie o pakcie nad wodą.',
            nextNodeId: 'stanislawa_pact',
            requiresTestimony: 'test_9',
          },
          { text: 'Wracam za ladę.', nextNodeId: 'stanislawa_start' },
        ],
      },
      stanislawa_pact: {
        id: 'stanislawa_pact',
        speaker: 'Stanisława',
        text: 'To teraz idź do niej z receptą bez soli. Imię na czysto, herbata ciepła, dom suchy. Resztę dopisze rzeka sama.',
        choices: [
          { text: 'Wracam za ladę.', nextNodeId: 'stanislawa_start' },
        ],
      },
      stanislawa_lowwater: {
        id: 'stanislawa_lowwater',
        speaker: 'Stanisława',
        text: 'Rynek suchy po kolana. Sól na progu apteki zaczęła znikać. Ludzie śpią dłużej, choć budzą się przy dzwonku z siódmego roku.',
        choices: [
          { text: 'Wracam za ladę.', nextNodeId: 'stanislawa_start' },
        ],
      },
      stanislawa_dry: {
        id: 'stanislawa_dry',
        speaker: 'Stanisława',
        text: 'Apteka sucha, melisa w słoiku, sól na miejscu. Pierwsza noc od wojny, kiedy nie muszę mieszać niczyjego snu.',
        choices: [
          { text: 'Wracam za ladę.', nextNodeId: 'stanislawa_start' },
        ],
      },
    },
  },

  {
    id: 'halina',
    name: 'Nauczycielka Halina',
    role: 'Nauczycielka w zatopionej stacji, szkoła dla dzieci pamiętających przyszłość',
    region: 'zatopiona_stacja',
    x: 232,
    z: 34,
    accessibleAtWater: 2,
    coatColor: '#6b4a3a',
    accentColor: '#d9b26a',
    greetingNodeByWater: {
      3: 'halina_start',
      2: 'halina_start',
      1: 'halina_lowwater',
      0: 'halina_dry',
    },
    defaultStartNode: 'halina_start',
    nodes: {
      halina_start: {
        id: 'halina_start',
        speaker: 'Halina',
        text: 'Zuzia, przepisz równo. O pożarze z dziewięćdziesiątego drugiego porozmawiamy po dzwonku.',
        choices: [
          { text: 'Dzieci pamiętają przyszłość?', nextNodeId: 'halina_children' },
          { text: 'Co robiłaś na stacji?', nextNodeId: 'halina_station' },
          { text: 'Pokaż mi zeszyt.', nextNodeId: 'halina_notebook' },
        ],
      },
      halina_children: {
        id: 'halina_children',
        speaker: 'Halina',
        text: 'Piszą o tym, co będzie, ładnym pismem. Potem palą to w piecu. Nie pytaj, po co się uczą, skoro i tak zapomną.',
        choices: [
          {
            text: 'Mam zeszyt z klasą.',
            nextNodeId: 'halina_notebook_seen',
            requiresClue: 'art_zeszyt_haliny',
          },
          { text: 'Wracam do klasy.', nextNodeId: 'halina_start' },
        ],
      },
      halina_notebook_seen: {
        id: 'halina_notebook_seen',
        speaker: 'Halina',
        text: 'Przepisz go w kratkę, bez błędów. Dzieci liczą linijki, a nie litery. Jak policzysz dobrze, usłyszysz dzwonek.',
        choices: [
          {
            text: 'Słyszałem dzwonek szkolny.',
            nextNodeId: 'halina_bell',
            requiresClue: 'echo_dzwonek_szkolny',
          },
          { text: 'Wracam do klasy.', nextNodeId: 'halina_start' },
        ],
      },
      halina_bell: {
        id: 'halina_bell',
        speaker: 'Halina',
        text: 'To nie szkoła dzwoni. To czas, którego nie domknięto. Po dzwonku zawsze jest lekcja o ciszy. Usiądź.',
        choices: [
          {
            text: 'Zeszyt i dzwonek dają zeznanie.',
            nextNodeId: 'halina_testimony',
            requiresTestimony: 'test_5',
          },
          { text: 'Wracam do klasy.', nextNodeId: 'halina_start' },
        ],
      },
      halina_testimony: {
        id: 'halina_testimony',
        speaker: 'Halina',
        text: 'Dobrze. Teraz dzieci po raz pierwszy zapisały przeszłość. To niebezpieczne, ale bez tego twoja matka nie usłyszy lekcji.',
        choices: [
          { text: 'Wracam do klasy.', nextNodeId: 'halina_start', setsFlag: 'halina_test5_read' },
        ],
      },
      halina_station: {
        id: 'halina_station',
        speaker: 'Halina',
        text: 'Dyżurny wołał pociągi, których nie było. Miał bilet na peron i zeszyt w kratkę. Potem nauczyłam dzieci, jak słuchać dyżurnego.',
        choices: [
          {
            text: 'Mam bilet z peronu.',
            nextNodeId: 'halina_ticket',
            requiresClue: 'art_bilet_peron',
          },
          { text: 'Wracam do klasy.', nextNodeId: 'halina_start' },
        ],
      },
      halina_ticket: {
        id: 'halina_ticket',
        speaker: 'Halina',
        text: 'Dyżurny zawsze dziurkuje bilet trzy razy. Przeczytaj stemple na głos. Wtedy usłyszysz, o której pociągu już nie ma.',
        choices: [
          {
            text: 'Słyszałem dyżurnego stacji.',
            nextNodeId: 'halina_dispatcher',
            requiresClue: 'echo_dyzurny_stacji',
          },
          { text: 'Wracam do klasy.', nextNodeId: 'halina_start' },
        ],
      },
      halina_dispatcher: {
        id: 'halina_dispatcher',
        speaker: 'Halina',
        text: 'Dyżurny wciąż woła. Dzieci odpowiadają mu chórem, ale tylko w dniu, kiedy woda jest niska. Posłuchaj przy peronie.',
        choices: [
          {
            text: 'Bilet i dyżurny dają zeznanie.',
            nextNodeId: 'halina_station_testimony',
            requiresTestimony: 'test_4',
          },
          { text: 'Wracam do klasy.', nextNodeId: 'halina_start' },
        ],
      },
      halina_station_testimony: {
        id: 'halina_station_testimony',
        speaker: 'Halina',
        text: 'Trzy stemple, jedno wołanie. Peron pamięta godzinę odjazdu lepiej niż zegar. Teraz dzieci mogą iść do domu suchą drogą.',
        choices: [
          { text: 'Wracam do klasy.', nextNodeId: 'halina_start', setsFlag: 'halina_test4_read' },
        ],
      },
      halina_notebook: {
        id: 'halina_notebook',
        speaker: 'Halina',
        text: 'Zeszyt leży na ławce przy oknie. Dzieci piszą w nim wszystko, nawet to, czego nie powinny pamiętać. Nie zaglądaj na ostatnią stronę.',
        choices: [
          { text: 'Wracam do klasy.', nextNodeId: 'halina_start' },
        ],
      },
      halina_lowwater: {
        id: 'halina_lowwater',
        speaker: 'Halina',
        text: 'Peron wyszedł spod wody. Dzieci piszą teraz na deskach kredą o „suchym dnie”. To pierwszy rok, kiedy nie pytają o deszcz.',
        choices: [
          { text: 'Wracam do klasy.', nextNodeId: 'halina_start' },
        ],
      },
      halina_dry: {
        id: 'halina_dry',
        speaker: 'Halina',
        text: 'Szkoła jest sucha i pusta. Zeszyt został, dzwonek zamilkł. Możemy w końcu skończyć lekcję.',
        choices: [
          { text: 'Wracam do klasy.', nextNodeId: 'halina_start' },
        ],
      },
    },
  },

  {
    id: 'boleslaw',
    name: 'Maszynista Bolesław',
    role: 'Kolejarz przy dźwigniach zwrotnic w nastawni stacji',
    region: 'zatopiona_stacja',
    interiorId: 'nastawnia_stacji',
    x: 4,
    z: -3,
    accessibleAtWater: 2,
    coatColor: '#33302a',
    accentColor: '#b07a3a',
    greetingNodeByWater: {
      2: 'boleslaw_start',
      1: 'boleslaw_lowwater',
      0: 'boleslaw_lowwater',
    },
    defaultStartNode: 'boleslaw_start',
    nodes: {
      boleslaw_start: {
        id: 'boleslaw_start',
        speaker: 'Bolesław',
        text: 'Uwaga przy dźwigni. Zwrotnica puści cię tylko suchą ręką. Czekam tu na pociąg numer czterdzieści siedem od listopada czterdziestego siódmego.',
        choices: [
          { text: 'Pociąg numer 47 naprawdę istnieje?', nextNodeId: 'boleslaw_wait47' },
          { text: 'Znasz rytm telegrafu?', nextNodeId: 'boleslaw_telegraph' },
          { text: 'Co z dyżurnym stacji?', nextNodeId: 'boleslaw_telegraph' },
        ],
      },
      boleslaw_wait47: {
        id: 'boleslaw_wait47',
        speaker: 'Bolesław',
        text: 'Istnieje w rozkładzie. Przyjedzie, kiedy ktoś odczyta go na głos i nie pomyli roku. Inny pociąg może jechać pusty, ten nie.',
        choices: [
          {
            text: 'Mam rozkład z czterdziestego siódmego.',
            nextNodeId: 'boleslaw_timetable',
            requiresClue: 'art_rozklad_47',
          },
          { text: 'Wracam do dźwigni.', nextNodeId: 'boleslaw_start' },
        ],
      },
      boleslaw_timetable: {
        id: 'boleslaw_timetable',
        speaker: 'Bolesław',
        text: 'Linia czternasta, godzina trzecia osiem. Czytaj powoli, bo telegraf słucha lepiej niż my. Zwrotnica sama się przekłada.',
        choices: [
          {
            text: 'Słyszałem pociąg numer 47.',
            nextNodeId: 'boleslaw_echo',
            requiresClue: 'echo_pociag_47',
          },
          { text: 'Wracam do dźwigni.', nextNodeId: 'boleslaw_start' },
        ],
      },
      boleslaw_echo: {
        id: 'boleslaw_echo',
        speaker: 'Bolesław',
        text: 'To on. Wagony puste, światła zimne, nikt nie wysiada. Nie wsiadaj. U nas wsiada się tylko nazwiskiem przez Józefa.',
        choices: [
          {
            text: 'Rozkład i echo dają zeznanie.',
            nextNodeId: 'boleslaw_testimony',
            requiresTestimony: 'test_11',
          },
          { text: 'Wracam do dźwigni.', nextNodeId: 'boleslaw_start' },
        ],
      },
      boleslaw_testimony: {
        id: 'boleslaw_testimony',
        speaker: 'Bolesław',
        text: 'Pociąg numer 47 odjechał wreszcie ze stacji, której nie ma. Dźwignia lekka jak nigdy. Możesz iść dalej suchą ręką.',
        choices: [
          { text: 'Wracam do dźwigni.', nextNodeId: 'boleslaw_start', setsFlag: 'boleslaw_test11_read' },
        ],
      },
      boleslaw_telegraph: {
        id: 'boleslaw_telegraph',
        speaker: 'Bolesław',
        text: 'Krótka. Długa przerwa. Krótka. Tak stukałem do dyżurnego w noc paktu. Rzeka odpowiadała tym samym rytmem o trzy sekundy później.',
        choices: [
          {
            text: 'Słyszałem dyżurnego stacji.',
            nextNodeId: 'boleslaw_dispatcher_echo',
            requiresClue: 'echo_dyzurny_stacji',
          },
          { text: 'Wracam do dźwigni.', nextNodeId: 'boleslaw_start' },
        ],
      },
      boleslaw_dispatcher_echo: {
        id: 'boleslaw_dispatcher_echo',
        speaker: 'Bolesław',
        text: 'Dyżurny wołał pusty pociąg, ja przestawiałem zwrotnicę. Między nami zawsze był jeden tor za mało. Teraz rozumiesz kolej.',
        choices: [
          {
            text: 'Bilet i dyżurny dają zeznanie stacji.',
            nextNodeId: 'boleslaw_station_testimony',
            requiresTestimony: 'test_4',
          },
          { text: 'Wracam do dźwigni.', nextNodeId: 'boleslaw_start' },
        ],
      },
      boleslaw_station_testimony: {
        id: 'boleslaw_station_testimony',
        speaker: 'Bolesław',
        text: 'Zeznanie domknięte. Peron pamięta rozkład, dźwignia pamięta rękę. Halina ma dzieci, ja mam tor. Każdy pilnuje swojego.',
        choices: [
          { text: 'Wracam do dźwigni.', nextNodeId: 'boleslaw_start' },
        ],
      },
      boleslaw_lowwater: {
        id: 'boleslaw_lowwater',
        speaker: 'Bolesław',
        text: 'Tor suchy. Zwrotnica chodzi lekko. Pociąg numer 47 nie wraca, bo rozkład przeczytano do końca.',
        choices: [
          { text: 'Wracam do dźwigni.', nextNodeId: 'boleslaw_start' },
        ],
      },
    },
  },

  {
    id: 'wladyslaw',
    name: 'Strażnik Władysław',
    role: 'Emerytowany strażnik ZK „Solnik”, pilnujący pustych cel',
    region: 'wiezienie_solne',
    interiorId: 'wiezienie_blok',
    x: -6,
    z: 2,
    accessibleAtWater: 2,
    coatColor: '#37422f',
    accentColor: '#9aa06a',
    greetingNodeByWater: {
      2: 'wladyslaw_start',
      1: 'wladyslaw_lowwater',
      0: 'wladyslaw_dry',
    },
    defaultStartNode: 'wladyslaw_start',
    nodes: {
      wladyslaw_start: {
        id: 'wladyslaw_start',
        speaker: 'Władysław',
        text: 'Raport: obiekt pusty, cele puste, stan osobowy zgodny z ewidencją z osiemdziesiątego siódmego. Proszę nie dotykać krat.',
        choices: [
          { text: 'Za co siedzieli ludzie w tych celach?', nextNodeId: 'wladyslaw_cells' },
          { text: 'Co to znaczy: pusty człowiek?', nextNodeId: 'wladyslaw_names' },
          { text: 'Pokaż mi celę czternastą.', nextNodeId: 'wladyslaw_cell14' },
        ],
      },
      wladyslaw_cells: {
        id: 'wladyslaw_cells',
        speaker: 'Władysław',
        text: 'Za wymawianie. Zakazane imiona wpisywało się do protokołu ołówkiem. Potem ołówek znikał, a zostawał numer celi.',
        choices: [
          {
            text: 'Mam akta celi czternastej.',
            nextNodeId: 'wladyslaw_files',
            requiresClue: 'art_akta_celi_14',
          },
          { text: 'Wracam na korytarz.', nextNodeId: 'wladyslaw_start' },
        ],
      },
      wladyslaw_files: {
        id: 'wladyslaw_files',
        speaker: 'Władysław',
        text: 'Akta trzymać równo, stroną do światła. Nazwisko przepisane trzykrotnie znaczy, że człowiek mówił je na głos. Trzeci raz już nie sam.',
        choices: [
          {
            text: 'Słyszałem więzienie bez imienia.',
            nextNodeId: 'wladyslaw_echo',
            requiresClue: 'echo_wiezien_bez_imienia',
          },
          { text: 'Wracam na korytarz.', nextNodeId: 'wladyslaw_start' },
        ],
      },
      wladyslaw_echo: {
        id: 'wladyslaw_echo',
        speaker: 'Echo celi',
        text: 'Numer czternaście. Cisza po nazwisku. Klucz przekręca się sam.',
        choices: [
          {
            text: 'Akta i echo dają zeznanie.',
            nextNodeId: 'wladyslaw_testimony',
            requiresTestimony: 'test_6',
          },
          { text: 'Wracam na korytarz.', nextNodeId: 'wladyslaw_start' },
        ],
      },
      wladyslaw_testimony: {
        id: 'wladyslaw_testimony',
        speaker: 'Władysław',
        text: 'Zeznanie przyjęte do wiadomości. Cela czternasta nie jest już ani pusta, ani pełna. Ma numer i koniec zdania.',
        choices: [
          { text: 'Wracam na korytarz.', nextNodeId: 'wladyslaw_start', setsFlag: 'wladyslaw_test6_read' },
        ],
      },
      wladyslaw_names: {
        id: 'wladyslaw_names',
        speaker: 'Władysław',
        text: 'Pusty znaczy bez własnego nazwiska do wołania w nocy. Wołasz numer, odpowiada cela. Po latach numer zaczyna odpowiadać sam.',
        choices: [
          { text: 'Wracam na korytarz.', nextNodeId: 'wladyslaw_start' },
        ],
      },
      wladyslaw_cell14: {
        id: 'wladyslaw_cell14',
        speaker: 'Władysław',
        text: 'Cela czternasta: łóżko, kubek, kreska na ścianie na każdy rok bez imienia. Kresek nikt nie kasuje. Pamięć służbowa.',
        choices: [
          { text: 'Wracam na korytarz.', nextNodeId: 'wladyslaw_start' },
        ],
      },
      wladyslaw_lowwater: {
        id: 'wladyslaw_lowwater',
        speaker: 'Władysław',
        text: 'Dziedziniec suchy. Na betonie ślady soli jak numery cel. Proszę chodzić po wyznaczonej linii. Linia prosta, bo inaczej raport się nie zgadza.',
        choices: [
          { text: 'Wracam na korytarz.', nextNodeId: 'wladyslaw_start' },
        ],
      },
      wladyslaw_dry: {
        id: 'wladyslaw_dry',
        speaker: 'Władysław',
        text: 'Blok suchy. Oddaję klucze do ewidencji. Po raz pierwszy nic nie muszę wpisywać ołówkiem.',
        choices: [
          { text: 'Wracam na korytarz.', nextNodeId: 'wladyslaw_start' },
        ],
      },
    },
  },

  {
    id: 'leon',
    name: 'Szyper Leon',
    role: 'Stary szyper i latarnik na Cmentarzysku Barek',
    region: 'cmentarzysko_barek',
    x: 262,
    z: 240,
    accessibleAtWater: 1,
    coatColor: '#3d3a2f',
    accentColor: '#7d8b74',
    greetingNodeByWater: {
      1: 'leon_start',
      0: 'leon_dry',
    },
    defaultStartNode: 'leon_start',
    nodes: {
      leon_start: {
        id: 'leon_start',
        speaker: 'Leon',
        text: 'Nie gwizdaj przy barkach. Mgła to słyszy i odpowiada cudzym głosem. Ja tu pilnuję latarni, bo ktoś musi mówić do wody po ludzku.',
        choices: [
          { text: 'Co woziły tu barki przed zalaniem?', nextNodeId: 'leon_barges' },
          { text: 'Pokaż mi dziennik barki.', nextNodeId: 'leon_diary' },
          { text: 'Dlaczego barki leżą na brzegu?', nextNodeId: 'leon_wrecks' },
        ],
      },
      leon_barges: {
        id: 'leon_barges',
        speaker: 'Leon',
        text: 'Sól. Tylko sól, worki po sto kilo, mokre liny. Płynęliśmy kursem przed światłem, bo rzeka wtedy jeszcze płynęła w dobrą stronę.',
        choices: [
          {
            text: 'Mam dziennik barki z ładunkiem.',
            nextNodeId: 'leon_diary_seen',
            requiresClue: 'art_dziennik_barki',
          },
          { text: 'Wracam do latarni.', nextNodeId: 'leon_start' },
        ],
      },
      leon_diary_seen: {
        id: 'leon_diary_seen',
        speaker: 'Leon',
        text: 'Czytaj daty od końca. Ostatni zapis jest mokry od środka. Jak przeczytasz na głos, latarnia odpowie tym samym pytaniem.',
        choices: [
          {
            text: 'Słyszałem latarnika we mgle.',
            nextNodeId: 'leon_echo',
            requiresClue: 'echo_latarnik_mgla',
          },
          { text: 'Wracam do latarni.', nextNodeId: 'leon_start' },
        ],
      },
      leon_echo: {
        id: 'leon_echo',
        speaker: 'Leon',
        text: 'To ona, moja poprzedniczka. Świeciła dyżury, kiedy rzeka brała imię i oddawała mgłę. Nie odpowiadaj jej imieniem. Odpowiadaj kursem.',
        choices: [
          {
            text: 'Dziennik i echo dają zeznanie.',
            nextNodeId: 'leon_testimony',
            requiresTestimony: 'test_8',
          },
          { text: 'Wracam do latarni.', nextNodeId: 'leon_start' },
        ],
      },
      leon_testimony: {
        id: 'leon_testimony',
        speaker: 'Leon',
        text: 'Dobre zeznanie. Teraz barki mają port. Choćby tylko w kronice. Mgła nie będzie udawała, że ma moje nazwisko.',
        choices: [
          {
            text: 'Mam dziennik latarni z wnętrza wieży.',
            nextNodeId: 'leon_lantern_quest',
            requiresClue: 'art_dziennik_latarni',
          },
          { text: 'Wracam do latarni.', nextNodeId: 'leon_start', setsFlag: 'leon_test8_read' },
        ],
      },
      leon_lantern_quest: {
        id: 'leon_lantern_quest',
        speaker: 'Leon',
        text: 'Dziennik latarni i dziennik barki razem trzymaj. Światło nie świeci dla mgły, tylko dla tych, co wracają bez imienia. Świeć dalej.',
        choices: [
          { text: 'Wracam do latarni.', nextNodeId: 'leon_start', setsFlag: 'leon_quest_latarnia' },
        ],
      },
      leon_diary: {
        id: 'leon_diary',
        speaker: 'Leon',
        text: 'Dziennik leży w budce przy latarni, pod kamieniem. Kamień ma zostać, bo bez niego woda go uniesie. Przeczytaj, potem połóż na miejsce.',
        choices: [
          { text: 'Wracam do latarni.', nextNodeId: 'leon_start' },
        ],
      },
      leon_wrecks: {
        id: 'leon_wrecks',
        speaker: 'Leon',
        text: 'Bo rzeka wyrzuciła je, kiedy sama przestała płynąć prosto. Barka na brzegu to jak człowiek bez imienia. Leży. Nie narzeka. Czeka.',
        choices: [
          { text: 'Wracam do latarni.', nextNodeId: 'leon_start' },
        ],
      },
      leon_dry: {
        id: 'leon_dry',
        speaker: 'Leon',
        text: 'Suche dno. Latarnia świeci na piach. Pierwszy raz od wojny mówię do rzeki i słyszę własny głos, nie jej powtórkę.',
        choices: [
          { text: 'Wracam do latarni.', nextNodeId: 'leon_start' },
        ],
      },
    },
  },

  {
    id: 'zofia',
    name: 'Echo Matki — Zofia',
    role: 'Echo matki przy Monolicie Paktu',
    region: 'dno_rzeki',
    x: 14,
    z: 122,
    accessibleAtWater: 0,
    coatColor: '#7a7264',
    accentColor: '#e8dcc0',
    greetingNodeByWater: {
      0: 'zofia_start',
    },
    defaultStartNode: 'zofia_start',
    nodes: {
      zofia_start: {
        id: 'zofia_start',
        speaker: 'Zofia',
        text: 'Sól. Tatarak. Mokre skarpety na sznurze. Kubek po lewej.',
        choices: [
          { text: 'Mamo, to ty?', nextNodeId: 'zofia_name' },
          { text: 'Czego chcesz?', nextNodeId: 'zofia_want' },
          { text: 'Mam twoją metrykę.', nextNodeId: 'zofia_metric' },
        ],
      },
      zofia_name: {
        id: 'zofia_name',
        speaker: 'Zofia',
        text: 'Imię. Papier. Deski pod oknem. Ręka na framudze.',
        choices: [
          {
            text: 'Zofia. Wołam cię po imieniu.',
            nextNodeId: 'zofia_called',
            requiresClue: 'art_metryka_zofii',
          },
          { text: 'Czego chcesz?', nextNodeId: 'zofia_want' },
        ],
      },
      zofia_called: {
        id: 'zofia_called',
        speaker: 'Zofia',
        text: 'Głos. Ciepły kciuk. Herbata bez cukru. Sól na języku znika.',
        choices: [
          { text: 'Pokażę ci Monolit.', nextNodeId: 'zofia_monolith' },
        ],
      },
      zofia_want: {
        id: 'zofia_want',
        speaker: 'Zofia',
        text: 'Wiadro. Próg. Dno sieni. Cisza po trzeciej.',
        choices: [
          {
            text: 'Mam kubek i echo z sieni.',
            nextNodeId: 'zofia_cup',
            requiresTestimony: 'test_2',
          },
          { text: 'Pokażę ci Monolit.', nextNodeId: 'zofia_monolith' },
        ],
      },
      zofia_cup: {
        id: 'zofia_cup',
        speaker: 'Zofia',
        text: 'Herbata. Pasek niebieski. Para na szybie. Dłoń na kubku.',
        choices: [
          { text: 'Pokażę ci Monolit.', nextNodeId: 'zofia_monolith' },
        ],
      },
      zofia_metric: {
        id: 'zofia_metric',
        speaker: 'Zofia',
        text: 'Druk. Pieczątka. Kratka w zeszycie. Moje imię równo.',
        choices: [
          {
            text: 'Złożę metrykę z echem nad wodą.',
            nextNodeId: 'zofia_pact_echo',
            requiresClue: 'echo_pakt_nad_woda',
          },
          { text: 'Pokażę ci Monolit.', nextNodeId: 'zofia_monolith' },
        ],
      },
      zofia_pact_echo: {
        id: 'zofia_pact_echo',
        speaker: 'Zofia',
        text: 'Zakrystia. Pióro. Rzeka czyta. Podpis bez głosu.',
        choices: [
          {
            text: 'Mam zeznanie o pakcie.',
            nextNodeId: 'zofia_final_hint',
            requiresTestimony: 'test_9',
          },
          { text: 'Pokażę ci Monolit.', nextNodeId: 'zofia_monolith' },
        ],
      },
      zofia_final_hint: {
        id: 'zofia_final_hint',
        speaker: 'Zofia',
        text: 'Monolit. Kamień. Sól pod paznokciem. Wybierz, synu.',
        choices: [
          { text: 'Idę do Monolitu.', nextNodeId: 'zofia_monolith', setsFlag: 'zofia_ready' },
        ],
      },
      zofia_monolith: {
        id: 'zofia_monolith',
        speaker: 'Zofia',
        text: 'Kamień. Woda cofa się. Światło na dnie. Dotknij.',
        choices: [
          { text: 'Dotykam Monolitu.', nextNodeId: null, setsFlag: 'monolith_touched' },
        ],
      },
    },
  },
  {
    id: 'henryk',
    name: 'Inżynier Zapory Henryk',
    role: 'Emerytowany hydrotechnik Zapory 47',
    region: 'elektrownia_wodna',
    x: 12,
    z: -545,
    accessibleAtWater: 3,
    coatColor: '#3f4f5c',
    accentColor: '#c9a24b',
    defaultStartNode: 'henryk_start',
    nodes: {
      henryk_start: {
        id: 'henryk_start',
        speaker: 'Henryk',
        text: 'W 1947 roku przeliczyłem rzędne przelewu dwa razy. Beton był dobry, tylko ziemia pod nim przyjęła więcej wody niż w projekcie.',
        choices: [
          { text: 'Kto podpisał odbiór zapory?', nextNodeId: 'henryk_odbior' },
          { text: 'Co słychać w turbinach?', nextNodeId: 'henryk_turbiny' },
          { text: 'Mam dziennik awaryjnego zrzutu. Godzina 02:14.', nextNodeId: 'henryk_dziennik', requiresClue: 'art_dziennik_zrzutu_zapora47' },
          { text: 'Muszę iść dalej w górę doliny.', nextNodeId: null },
        ],
      },
      henryk_dziennik: {
        id: 'henryk_dziennik',
        speaker: 'Henryk',
        text: 'Proszę nie czytać tego na głos. …To ja odebrałem ten telefon. Miałem dwadzieścia dziewięć lat i czyste mankiety. Powiedziałem „przyjąłem”, bo tak się mówi. Od tamtej pory, kiedy ktoś mnie o coś prosi, odpowiadam „zobaczymy”.',
        choices: [
          { text: 'Kto dzwonił?', nextNodeId: 'henryk_telefon' },
          { text: 'Dyspozytor prosił o syreny.', nextNodeId: 'henryk_syreny' },
        ],
      },
      henryk_telefon: {
        id: 'henryk_telefon',
        speaker: 'Henryk',
        text: 'Nie przedstawił się. Słyszałem za nim zegar i to, że ktoś je jabłko. Przez czterdzieści lat nie wziąłem jabłka do ust. A przecież to nie jabłko wydało rozkaz.',
        choices: [
          { text: 'Dyspozytor prosił o syreny.', nextNodeId: 'henryk_syreny' },
        ],
      },
      henryk_syreny: {
        id: 'henryk_syreny',
        speaker: 'Henryk',
        text: 'Prosił mnie. Trzy razy. Dźwignia syreny była bliżej niż telefon, na wyciągnięcie ręki, z czerwoną gałką. Wie pan, ile jest warta moja dokładność? Dwa razy przeliczyłem rzędne przelewu i ani razu nie policzyłem lamp na grobli.',
        choices: [
          { text: 'Ta dźwignia jeszcze tam jest.', nextNodeId: 'henryk_dzwignia' },
        ],
      },
      henryk_dzwignia: {
        id: 'henryk_dzwignia',
        speaker: 'Henryk',
        text: 'Jest. Co rano przecieram ją szmatką i nie dotykam skórą. …Dzisiaj dotknę. Niech będzie spóźniona. Jak pan usłyszy, to proszę się nie bać, nic się nie dzieje. Właśnie o to chodzi, że już nic się nie dzieje.',
        choices: [
          { text: 'Będę nasłuchiwał.', nextNodeId: null, setsFlag: 'henryk_syrena' },
        ],
      },
      henryk_odbior: {
        id: 'henryk_odbior',
        speaker: 'Henryk',
        text: 'Komisja z województwa i sołtys w jednej osobie. W protokole zostawili pustą rubrykę na straty ludności — dopisali ją dopiero później ołówkiem.',
        choices: [
          { text: 'A co z Zofią Wójcik?', nextNodeId: 'henryk_zofia' },
          { text: 'Wróćmy do turbin.', nextNodeId: 'henryk_turbiny' },
        ],
      },
      henryk_turbiny: {
        id: 'henryk_turbiny',
        speaker: 'Henryk',
        text: 'Łopatki stoją od osiemdziesiątego pierwszego, ale wał wciąż drży co pełną godzinę. Jakby woda biła w niego z drugiej strony koryta.',
        choices: [
          { text: 'Zapamiętam to. Dzięki, panie inżynierze.', nextNodeId: null, setsFlag: 'talked_henryk_dam' },
        ],
      },
      henryk_zofia: {
        id: 'henryk_zofia',
        speaker: 'Henryk',
        text: 'Przynosiła nam herbatę w termosie na koronę zapory. Kiedy spuszczaliśmy próbny zrzut, stała przy barierce i liczyła sekundy razem ze stoperem.',
        choices: [
          { text: 'Dziękuję. Znajdę resztę dokumentów.', nextNodeId: null, setsFlag: 'talked_henryk_zofia' },
        ],
      },
    },
  },
  {
    id: 'ryszard',
    name: 'Kapral Ryszard',
    role: 'Radiotelegrafista Bazy Nasłuchowej R-47',
    region: 'wyspa_radarowa',
    x: 515,
    z: -432,
    accessibleAtWater: 3,
    coatColor: '#434b3c',
    accentColor: '#98a66b',
    defaultStartNode: 'ryszard_start',
    nodes: {
      ryszard_start: {
        id: 'ryszard_start',
        speaker: 'Ryszard',
        text: 'Obywatelu, cisza w eterze obowiązuje od 1947 roku. Przynajmniej tak mówi instrukcja, bo słuchawki i tak łapią głos spod lodu.',
        choices: [
          { text: 'Co dokładnie nadaje spod wody?', nextNodeId: 'ryszard_sygnal' },
          { text: 'Dlaczego nie opuściliście bazy R-47?', nextNodeId: 'ryszard_rozkaz' },
          { text: 'Mam rozkaz, którego nie spaliliście. Kazano panu zagłuszać.', nextNodeId: 'ryszard_zagluszanie', requiresClue: 'art_rozkaz_tajny_r47' },
          { text: 'Zostawiam cię przy radiostacji.', nextNodeId: null },
        ],
      },
      ryszard_zagluszanie: {
        id: 'ryszard_zagluszanie',
        speaker: 'Ryszard',
        text: 'Kazano. Trzy krótkie, trzy długie, trzy krótkie, a ja na to szum. Dobry szum, równy, dostałem za niego pochwałę przed frontem kompanii. Wie obywatel, co jest najgorsze? Po tygodniu zaczęli nadawać w przerwach między moim szumem. Żeby mi nie przeszkadzać.',
        choices: [
          { text: 'Może pan teraz odpowiedzieć.', nextNodeId: 'ryszard_odpowiedz' },
        ],
      },
      ryszard_odpowiedz: {
        id: 'ryszard_odpowiedz',
        speaker: 'Ryszard',
        text: 'Po czterdziestu latach? …Co się nadaje po czterdziestu latach? „Odbiór” brzmi głupio.',
        choices: [
          { text: 'Proszę nadać: „Jestem”.', nextNodeId: 'ryszard_jestem' },
          { text: 'Proszę nadać: „Przepraszam”.', nextNodeId: 'ryszard_przepraszam' },
        ],
      },
      ryszard_jestem: {
        id: 'ryszard_jestem',
        speaker: 'Ryszard',
        text: 'Nadałem. …Cisza. Nie, czeka obywatel. Odbierają. Wolno, bo palce pewnie zgrabiałe. Pytają… Obywatelu, oni pytają, czy ja nie zmarzłem.',
        choices: [
          { text: '[Zostaw go przy kluczu.]', nextNodeId: null, setsFlag: 'ryszard_odpowiedzial' },
        ],
      },
      ryszard_przepraszam: {
        id: 'ryszard_przepraszam',
        speaker: 'Ryszard',
        text: 'Długie słowo. Dwa razy mi ręka stanęła przy „r”. …Jest odpowiedź. Krótka. „Powtórz, był szum”. No, dowcipni byli zawsze. Powtarzam.',
        choices: [
          { text: '[Zostaw go przy kluczu.]', nextNodeId: null, setsFlag: 'ryszard_odpowiedzial' },
        ],
      },
      ryszard_sygnal: {
        id: 'ryszard_sygnal',
        speaker: 'Ryszard',
        text: 'Co noc o trzeciej osiem leci ciąg cyfr i jedno słowo morsa: „SÓL”. Potem stuka maszyna, jak na dworcu kolejowym przed odjazdem.',
        choices: [
          { text: 'To częstotliwość tunelu kolejowego.', nextNodeId: 'ryszard_tunel' },
          { text: 'Przyjąłem. Uważaj na antenę.', nextNodeId: null, setsFlag: 'talked_ryszard_signal' },
        ],
      },
      ryszard_rozkaz: {
        id: 'ryszard_rozkaz',
        speaker: 'Ryszard',
        text: 'Rozkaz zdjęcia warty nigdy nie przyszedł na czystym blankiecie. Tylko jeden telegram z pieczątką Przypław-Północ, ale bez daty.',
        choices: [
          { text: 'Sprawdzę Tunel Kolejowy.', nextNodeId: null, setsFlag: 'talked_ryszard_tunnel' },
        ],
      },
      ryszard_tunel: {
        id: 'ryszard_tunel',
        speaker: 'Ryszard',
        text: 'W tunelu stoi wagon pocztowy z tamtej nocy. Jak znajdziesz rozkład i dotrzesz na tory, pociąg nr 47 jeszcze raz otworzy drzwi.',
        choices: [
          { text: 'Zapisuję namiar. Dziękuję, kapralu.', nextNodeId: null, setsFlag: 'talked_ryszard_tunnel' },
        ],
      },
    },
  },

  {
    id: 'archiwista',
    name: 'Doktor Krystyna',
    role: 'Główny Archiwista Obiektu 04, badaczka Instytutu Hydrologii',
    region: 'bunkier_hydrologii',
    interiorId: 'archiwum_obiektu_04',
    x: 0,
    z: -5,
    accessibleAtWater: 3,
    coatColor: '#3b3f3a',
    accentColor: '#b8c4b0',
    greetingNodeByWater: {
      3: 'archiwista_start',
      2: 'archiwista_lowwater',
      1: 'archiwista_lowwater',
      0: 'archiwista_dry',
    },
    defaultStartNode: 'archiwista_start',
    nodes: {
      archiwista_start: {
        id: 'archiwista_start',
        speaker: 'Doktor Krystyna',
        text: 'Proszę nie dotykać teczek gołą ręką. Sól z doliny zjada papier szybciej niż czas. Jestem Krystyna. Prowadzę archiwum od 1987 roku — choć akta mówią, że prowadzę je dłużej.',
        choices: [
          { text: 'Co to jest Obiekt 04?', nextNodeId: 'archiwista_obiekt' },
          { text: 'Dlaczego Stary Przypław wygląda jak wieś z 1947 roku?', nextNodeId: 'archiwista_makieta' },
          { text: 'Znałaś mojego brata Tomasza?', nextNodeId: 'archiwista_tomasz' },
          { text: 'A co z dzieckiem z 1947 roku?', nextNodeId: 'archiwista_child' },
        ],
      },
      archiwista_obiekt: {
        id: 'archiwista_obiekt',
        speaker: 'Doktor Krystyna',
        text: 'Obiekt 04 to tajny bunkier Instytutu Hydrologii. Tu mierzono wodę, tu planowano makietę, tu dyżurował dyrektor w listopadzie 1979 roku. Na zewnątrz: kopuła i wentylator. W środku: prawda, której nikt nie meldował.',
        choices: [
          { text: 'Wracam do szaf.', nextNodeId: 'archiwista_start' },
        ],
      },
      archiwista_makieta: {
        id: 'archiwista_makieta',
        speaker: 'Doktor Krystyna',
        text: 'Bo jest makietą. Stary Przypław postawiono dom w dom według kalki z tego bunkra, żeby udawać oryginał. Prawdziwa wieś z 1947 roku to Lustrzane Miasto — kilometr dalej, pod pierwszą falą.',
        choices: [
          {
            text: 'Mam teczkę „OBIEKT 04” z planem makiety.',
            nextNodeId: 'archiwista_akta_seen',
            requiresClue: 'art_akta_obiektu_04',
          },
          { text: 'Wracam do szaf.', nextNodeId: 'archiwista_start' },
        ],
      },
      archiwista_akta_seen: {
        id: 'archiwista_akta_seen',
        speaker: 'Doktor Krystyna',
        text: 'Tu jest kosztorys. Tu sprawozdanie: zalewamy kopię, żeby woda nauczyła się adresu. Instytut nie kłamał we wnioskach. Kłamał tylko w nazwach miejscowości.',
        choices: [
          {
            text: 'Słyszałem głos z Lustrzanego Miasta.',
            nextNodeId: 'archiwista_lustro',
            requiresClue: 'echo_lustrzane_miasto',
          },
          { text: 'Wracam do szaf.', nextNodeId: 'archiwista_start' },
        ],
      },
      archiwista_lustro: {
        id: 'archiwista_lustro',
        speaker: 'Doktor Krystyna',
        text: 'Nauczycielka pamięta dwadzieścia trzy nazwiska. W kopii Halina ma jedną klasę. Różnica klas to różnica między oryginałem a planem. Tak, wiem, jak to brzmi.',
        choices: [
          {
            text: 'Akta i głos dają zeznanie o makiecie.',
            nextNodeId: 'archiwista_test13',
            requiresTestimony: 'test_13',
          },
          { text: 'Wracam do szaf.', nextNodeId: 'archiwista_start' },
        ],
      },
      archiwista_test13: {
        id: 'archiwista_test13',
        speaker: 'Doktor Krystyna',
        text: 'Zeznanie trzynaście przyjęte. Makieta przestaje być wsią w dokumentach. Zostaje tylko kopią bez podpisu. Teraz porozmawiajmy o Tomaszu.',
        choices: [
          { text: 'Wracam do szaf.', nextNodeId: 'archiwista_start', setsFlag: 'archiwista_test13_read' },
        ],
      },
      archiwista_tomasz: {
        id: 'archiwista_tomasz',
        speaker: 'Doktor Krystyna',
        text: 'Tomasz Wójcik był przesłuchiwany w tym bunkrze w 1979 roku. Powiedział: „Utonę za tydzień. W domu matki będę się odzywał tylko w sieni”. Dyrektor osobiście odebrał zgon.',
        choices: [
          {
            text: 'Mam taśmę z przesłuchania Tomasza.',
            nextNodeId: 'archiwista_tasma_seen',
            requiresClue: 'art_tasma_tomasza_1979',
          },
          { text: 'Wracam do szaf.', nextNodeId: 'archiwista_start' },
        ],
      },
      archiwista_tasma_seen: {
        id: 'archiwista_tasma_seen',
        speaker: 'Doktor Krystyna',
        text: 'Odsłuchaj go do końca. Na ostatniej minucie mówi twoje imię. Po raz pierwszy. Wcześniej mówił tylko: matka, wiadro, kubek. Echo nauczyło się reszty od ciebie.',
        choices: [
          {
            text: 'Słyszałem dyrektora Obiektu 04.',
            nextNodeId: 'archiwista_dyrektor',
            requiresClue: 'echo_dyrektor_obiektu_04',
          },
          { text: 'Wracam do szaf.', nextNodeId: 'archiwista_start' },
        ],
      },
      archiwista_dyrektor: {
        id: 'archiwista_dyrektor',
        speaker: 'Doktor Krystyna',
        text: 'Dyrektor zapisał: „Matka go nie rozpozna. Rozpozna tylko wiadro”. Miał rację. W domu matki nie rozmawiasz z bratem. Rozmawiasz z solnym echem, które bunkier wypuścił w 1979 roku.',
        choices: [
          {
            text: 'Taśma i dyrektor dają zeznanie o 1979 roku.',
            nextNodeId: 'archiwista_test14',
            requiresTestimony: 'test_14',
          },
          { text: 'Wracam do szaf.', nextNodeId: 'archiwista_start' },
        ],
      },
      archiwista_test14: {
        id: 'archiwista_test14',
        speaker: 'Doktor Krystyna',
        text: 'Zeznanie czternaste domyka rok 1979. Tomasz zmarł, echo zostało. Teraz ostatnia kartka: dziecko z czterdziestego siódmego. Przeor trzyma jego imię w krypcie.',
        choices: [
          { text: 'Wracam do szaf.', nextNodeId: 'archiwista_start', setsFlag: 'archiwista_test14_read' },
        ],
      },
      archiwista_child: {
        id: 'archiwista_child',
        speaker: 'Doktor Krystyna',
        text: 'W rejestrze urodzeń Lustrzanego Miasta dziecko bez urny figuruje pod numerem. Numer jest twój. Urny nie wystawiono, bo rzeka cię wypuściła. Jesteś ocalałym dzieckiem z 1947 roku.',
        choices: [
          {
            text: 'Złożyłem zeznanie o imieniu dziecka.',
            nextNodeId: 'archiwista_test15_hint',
            requiresTestimony: 'test_15',
          },
          { text: 'Wracam do szaf.', nextNodeId: 'archiwista_start' },
        ],
      },
      archiwista_test15_hint: {
        id: 'archiwista_test15_hint',
        speaker: 'Doktor Krystyna',
        text: 'To idź do Monolitu z prawdą Obiektu 04. Nie z paktem matki — z własnym imieniem. Resztę dopowie kamień.',
        choices: [
          { text: 'Wracam do szaf.', nextNodeId: 'archiwista_start', setsFlag: 'archiwista_knows_child' },
        ],
      },
      archiwista_lowwater: {
        id: 'archiwista_lowwater',
        speaker: 'Doktor Krystyna',
        text: 'Poziom wody niższy. Archiwum suche. Po raz pierwszy od objęcia posady mogę czytać teczki bez śladu wilgoci na marginesie.',
        choices: [
          { text: 'Wracam do szaf.', nextNodeId: 'archiwista_start' },
        ],
      },
      archiwista_dry: {
        id: 'archiwista_dry',
        speaker: 'Doktor Krystyna',
        text: 'Bunkier suchy, wentylator milczy. Zostawiam ci klucze do szaf numer jeden do cztery. Piątki nie ma. Nigdy nie było.',
        choices: [
          { text: 'Wracam do szaf.', nextNodeId: 'archiwista_start' },
        ],
      },
    },
  },

  {
    id: 'przeor',
    name: 'Brat Ignacy',
    role: 'Strażnik Krypty Katedry Solnej, kustosz urn imion',
    region: 'zatopiona_katedra',
    interiorId: 'krypta_katedry',
    x: 0,
    z: -7,
    accessibleAtWater: 1,
    coatColor: '#2e2a24',
    accentColor: '#a89a72',
    greetingNodeByWater: {
      1: 'przeor_start',
      0: 'przeor_dry',
      2: 'przeor_start',
      3: 'przeor_start',
    },
    defaultStartNode: 'przeor_start',
    nodes: {
      przeor_start: {
        id: 'przeor_start',
        speaker: 'Brat Ignacy',
        text: 'Cicho przy niszach. Urny nie lubią głośnych kroków. Jestem Ignacy, ostatni kustosz tej krypty. Pilnuję imion, których rzeka jeszcze nie oddała.',
        choices: [
          { text: 'Co przechowujecie w tych urnach?', nextNodeId: 'przeor_urny' },
          { text: 'Znasz prawdziwą cenę paktu?', nextNodeId: 'przeor_cena' },
          { text: 'Co kryje Biała Pustynia?', nextNodeId: 'przeor_pustynia' },
        ],
      },
      przeor_urny: {
        id: 'przeor_urny',
        speaker: 'Brat Ignacy',
        text: 'Nie zmarłych. Imiona oddane w 1947 roku. Każda urna: kartka, data, pieczątka parafii. Wieś płaciła rzeką imionami, bo rzeka nie brała domów. Dziś wiemy, że brała i tak.',
        choices: [
          {
            text: 'Mam urnę Zofii Wójcik z krypty.',
            nextNodeId: 'przeor_urna_seen',
            requiresClue: 'art_urna_zofii',
          },
          { text: 'Wracam do nisz.', nextNodeId: 'przeor_start' },
        ],
      },
      przeor_urna_seen: {
        id: 'przeor_urna_seen',
        speaker: 'Brat Ignacy',
        text: 'Zofia stoi wyżej, bo wyniesiono ją przed zalaniem. Kartka w środku jest czysta. Imię na niej jeszcze nie wyblakło. Połóż ją równo. Krzywo — to protokół odrzuci.',
        choices: [
          {
            text: 'Słyszałem szept z krypty urn.',
            nextNodeId: 'przeor_echo',
            requiresClue: 'echo_krypta_imion',
          },
          { text: 'Wracam do nisz.', nextNodeId: 'przeor_start' },
        ],
      },
      przeor_echo: {
        id: 'przeor_echo',
        speaker: 'Brat Ignacy',
        text: 'Szept mówi prawdę: dziecko z czterdziestego siódmego nie ma urny. Ma medalik w katedrze i pustą skrzynkę na pustyni. Rzeka je wypuściła. Reszta imion została.',
        choices: [
          {
            text: 'Urna i szept dają zeznanie o imieniu dziecka.',
            nextNodeId: 'przeor_test15',
            requiresTestimony: 'test_15',
          },
          { text: 'Wracam do nisz.', nextNodeId: 'przeor_start' },
        ],
      },
      przeor_test15: {
        id: 'przeor_test15',
        speaker: 'Brat Ignacy',
        text: 'Zeznanie piętnaste: imię wraca do żywego właściciela. Nie do urny. Nie do rzeki. Do ciebie. Idź do Monolitu — kamień czeka na to od 1947 roku.',
        choices: [
          { text: 'Wracam do nisz.', nextNodeId: 'przeor_start', setsFlag: 'przeor_test15_read' },
        ],
      },
      przeor_cena: {
        id: 'przeor_cena',
        speaker: 'Brat Ignacy',
        text: 'Pakt kosztował nie tylko imiona. Kosztował prawdę o adresie: oryginał zalano, kopię postawiono. Od 1947 roku wieś modli się w makiecie, a prawdziwi zmarli leżą w Lustrzanym Mieście.',
        choices: [
          {
            text: 'Złożyłem zeznanie o makiecie Starego Przypławia.',
            nextNodeId: 'przeor_test13_hint',
            requiresTestimony: 'test_13',
          },
          { text: 'Wracam do nisz.', nextNodeId: 'przeor_start' },
        ],
      },
      przeor_test13_hint: {
        id: 'przeor_test13_hint',
        speaker: 'Brat Ignacy',
        text: 'Doktor Krystyna powie ci resztę. Archiwum pamięta taniej niż krypta. U nas cena jest w glinie, u niej w papierze.',
        choices: [
          { text: 'Wracam do nisz.', nextNodeId: 'przeor_start' },
        ],
      },
      przeor_pustynia: {
        id: 'przeor_pustynia',
        speaker: 'Brat Ignacy',
        text: 'Pustynia to jedyne miejsce, gdzie pakt nigdy nie obowiązywał. Rzeka tam nie doszła, więc imię dziecka pochowano bez urny — w suchej skrzynce pod krzyżem. Sól nie pamięta. Dlatego tam jest bezpiecznie.',
        choices: [
          { text: 'Wracam do nisz.', nextNodeId: 'przeor_start', setsFlag: 'przeor_knows_desert' },
        ],
      },
      przeor_dry: {
        id: 'przeor_dry',
        speaker: 'Brat Ignacy',
        text: 'Krypta sucha po raz pierwszy od wojny. Urny stoją równo. Mogę wreszcie policzyć imiona do końca — i odkryłem, że jednej brakuje. Twojej.',
        choices: [
          { text: 'Wracam do nisz.', nextNodeId: 'przeor_start' },
        ],
      },
    },
  },
  ...MINE_NPCS,
  ...CAPITAL_NPCS,
];

/* ------------------------------------------------------------------ */
/* Finał przy Monolicie Paktu (Słone Źródło, 32, 78)                   */
/* ------------------------------------------------------------------ */

export const MONOLITH_START_NODE = 'monolith_start';

export const MONOLITH_DIALOGUE: Record<string, DialogueNode> = {
  monolith_start: {
    id: 'monolith_start',
    speaker: 'Zofia',
    text: 'Dobrze, że masz czapkę. Tu zawsze wieje, nawet na dnie. …Czterdzieści lat stałam tyłem do tego kamienia, żeby nie widzieć, że brakuje w nim jednego wersu.',
    choices: [
      { text: 'Mamo. Przyjechałem sprawdzić spis mieszkańców.', nextNodeId: 'monolith_spis' },
      { text: 'Jesteś tu naprawdę?', nextNodeId: 'monolith_naprawde' },
    ],
  },
  monolith_naprawde: {
    id: 'monolith_naprawde',
    speaker: 'Zofia',
    text: 'Tyle, ile herbata w kubku, zanim wystygnie. Nie marnujmy tego na „naprawdę”.',
    choices: [
      { text: 'Wiem, co stało się w zakrystii.', nextNodeId: 'monolith_spis' },
    ],
  },
  monolith_spis: {
    id: 'monolith_spis',
    speaker: 'Zofia',
    text: 'W czterdziestym siódmym rzeka chciała imion za to, że zostawi nam domy. Mężczyźni spierali się do rana, czyje. A ja miałam dziecko, którego jeszcze nikt nie zdążył zapisać. Rozumiesz? Mogli je wziąć i nikt by nawet nie zauważył w papierach.',
    choices: [
      { text: 'To dziecko z krypty. Bez urny.', nextNodeId: 'monolith_dziecko' },
    ],
  },
  monolith_dziecko: {
    id: 'monolith_dziecko',
    speaker: 'Zofia',
    text: 'Podałam swoje, a ciebie wypuściłam w koszu na bieliznę, z prądem, do ludzi z Nowego Brzegu. Rzeka cię oddała. Jedyne, co kiedykolwiek oddała. Potem ci z Obiektu 04 postawili drugą wieś, a kiedy utonął Tomasz, wpuścili do sieni drugiego Tomasza, żeby sprawdzić, czy da się żyć bez tych, których brakuje. Nie da się. Dlatego ktoś co roku wpisywał mnie z powrotem.',
    choices: [
      { text: 'Józef?', nextNodeId: 'monolith_jozef' },
      { text: 'Tomasz? Przecież on nie żyje.', nextNodeId: 'monolith_tomasz' },
    ],
  },
  monolith_jozef: {
    id: 'monolith_jozef',
    speaker: 'Zofia',
    text: 'Józef wiosłuje i milczy, to jego sposób na płacz. Wpisywał mnie ten z sieni. Lewą ręką, bo odbicie zawsze pisze lewą. Co roku w listopadzie, między krową a kopami siana. Nikt mu nie kazał.',
    choices: [
      { text: '[Połóż dłoń na kamieniu.]', nextNodeId: 'monolith_kamien' },
    ],
  },
  monolith_tomasz: {
    id: 'monolith_tomasz',
    speaker: 'Zofia',
    text: 'Nie żyje. A ten z sieni i tak co listopad brał pióro, lewą ręką, bo odbicie zawsze pisze lewą, i wpisywał mnie między krowę a kopy siana. Tego mu w bunkrze nie nagrali. Upierać się nauczył się sam. Mój Tomasz też był w tym najlepszy we wsi.',
    choices: [
      { text: '[Połóż dłoń na kamieniu.]', nextNodeId: 'monolith_kamien' },
    ],
  },
  monolith_kamien: {
    id: 'monolith_kamien',
    speaker: 'Narrator',
    text: 'Kamień jest ciepły od spodu, jak chleb. Pod palcami czujesz litery, a w piątym wersie gładkie miejsce, wytarte przez wszystkich, którzy sprawdzali przed Tobą. Woda stoi dookoła i czeka jak urzędnik: grzecznie i z piórem w ręce.',
    choices: [
      { text: 'Ta umowa nie ma podpisu. Nikt nigdy nie przeczytał jej na głos.', nextNodeId: 'monolith_glos' },
    ],
  },
  monolith_glos: {
    id: 'monolith_glos',
    speaker: 'Zofia',
    text: '…To prawda. Wstydzili się. Umawialiśmy się szeptem. Czytaj więc, synku. Wszystkich. I nie śpiesz się przy tych, których nie znasz, bo ich nikt od dawna nie wołał.',
    choices: [
      { text: '[Czytaj imiona. Wszystkie.]', nextNodeId: 'monolith_imiona' },
      { text: '[Zawahaj się.]', nextNodeId: 'monolith_waham' },
    ],
  },
  monolith_waham: {
    id: 'monolith_waham',
    speaker: 'Narrator',
    text: 'Masz po kieszeniach pół doliny: metrykę, akta, bilet z peronu, własne imię. Każdą z tych rzeczy można położyć na kamieniu i każda coś kosztuje. Zofia nie pogania. Dmucha na herbatę.',
    choices: [
      { text: '[Wróć do listy. Czytaj wszystkie imiona.]', nextNodeId: 'monolith_imiona' },
      { text: 'A gdybym przeczytał tylko twoje?', nextNodeId: 'monolith_tylko' },
      { text: '[Połóż na kamieniu własne imię.] Weź moje zamiast jej.', nextNodeId: 'monolith_zamiana', requiresTestimony: 'test_15' },
      { text: '[Połóż dziennik zapory.] Najpierw przeczytam rozkaz z 02:14.', nextNodeId: 'monolith_rozkaz', requiresTestimony: 'test_17' },
      { text: '[Połóż bilet z peronu.] Czterdziestka siódemka wciąż czeka.', nextNodeId: 'monolith_pociag', requiresTestimony: 'test_11' },
      { text: '[Cofnij rękę.]', nextNodeId: 'monolith_cofnij' },
    ],
  },
  monolith_tylko: {
    id: 'monolith_tylko',
    speaker: 'Zofia',
    text: 'Tylko mnie? …Byłoby mi ciepło, nie powiem. Ale ja z nimi stałam w tej zakrystii, synku. Nowakowa trzymała mi szal. Jak wyjdę sama, to oni zostaną na dnie i będą wiedzieli, że ktoś wybierał.',
    choices: [
      { text: 'Wiem. I tak wybieram ciebie.', nextNodeId: null, triggersEnding: 'uwolnienie_matki' },
      { text: '[Wróć do listy. Czytaj wszystkie imiona.]', nextNodeId: 'monolith_imiona' },
    ],
  },
  monolith_zamiana: {
    id: 'monolith_zamiana',
    speaker: 'Zofia',
    text: 'Nie po to cię kładłam do kosza. …Wiesz, co rzeka robi z imieniem? To nie boli. Po prostu ktoś pyta, kto idzie, a ty otwierasz usta i jest w nich tylko woda. Ja umiem tak żyć, mam wprawę. Ty nie masz.',
    choices: [
      { text: 'Nauczę się. Usiądź przy stole, mamo.', nextNodeId: null, triggersEnding: 'zamiana_imion' },
      { text: '[Schowaj swoje imię. Czytaj wszystkie.]', nextNodeId: 'monolith_imiona' },
    ],
  },
  monolith_rozkaz: {
    id: 'monolith_rozkaz',
    speaker: 'Zofia',
    text: 'Czterdzieści lat myślałam, że to rzeka jest chciwa. A to był ktoś z zegarkiem. …Czytaj, jeśli chcesz, głośno, żeby usłyszeli w bunkrze. Tylko zrozum: jak powiesz, że umowy z rzeką nigdy nie było, to nie ma też komu nas oddać. Nie wrócimy. Będziemy policzeni i tyle.',
    choices: [
      { text: 'Wolę was policzonych niż wymyślonych.', nextNodeId: null, triggersEnding: 'prawda_obiektu_04' },
      { text: '[Odłóż rozkaz. Najpierw imiona.]', nextNodeId: 'monolith_imiona' },
    ],
  },
  monolith_pociag: {
    id: 'monolith_pociag',
    speaker: 'Zofia',
    text: 'Bolesław wreszcie go wpuścił? Zawsze chciałam zobaczyć, dokąd on jedzie. …Tylko to jest pociąg w jedną stronę, synku. Nikogo nie oddaje. Zabiera wszystkich, którzy mają bilet. A ty masz.',
    choices: [
      { text: 'Więc pojedźmy razem.', nextNodeId: null, triggersEnding: 'pociag_widmo' },
      { text: 'Niech się raczej zatrzyma i niech wysiądą. Czytam.', nextNodeId: 'monolith_imiona' },
    ],
  },
  monolith_cofnij: {
    id: 'monolith_cofnij',
    speaker: 'Narrator',
    text: 'Odrywasz dłoń. Na kamieniu zostaje po niej ślad, jaśniejszy niż reszta, i od razu zaczyna się rozpływać. Zofia nic nie mówi. Poprawia Ci kołnierz, jakbyś wychodził do szkoły.',
    choices: [
      { text: '[Odejdź od kamienia.]', nextNodeId: null, triggersEnding: 'wieczna_cisza' },
      { text: '[Połóż dłoń z powrotem.]', nextNodeId: 'monolith_glos' },
    ],
  },
  monolith_imiona: {
    id: 'monolith_imiona',
    speaker: 'Narrator',
    text: 'Czytasz. Przy trzecim imieniu na grobli zapala się lampa. Przy dziewiątym druga, w Nowym Brzegu. Ktoś w sanatorium otwiera okno. Józef wstaje w łodzi i zdejmuje czapkę. Przy czterdziestym słychać gwizd z tunelu: Pociąg numer 47 wjeżdża na suchy peron, czterdzieści lat po czasie, i pierwszy raz ktoś z niego wysiada.',
    choices: [
      { text: '[Przeczytaj ostatnie imię.] Zofia Wójcik.', nextNodeId: 'monolith_zofia' },
    ],
  },
  monolith_zofia: {
    id: 'monolith_zofia',
    speaker: 'Zofia',
    text: 'Jestem. …Boże, jak to dobrze powiedzieć. Jestem. Słuchaj, w sieni na haku wisi twój sweter. Za mały, ale nie wyrzucaj. I powiedz temu w sieni, że może już spać. Tomasz by się nie obraził.',
    choices: [
      { text: 'Zostań jeszcze chwilę.', nextNodeId: 'monolith_chwila' },
    ],
  },
  monolith_chwila: {
    id: 'monolith_chwila',
    speaker: 'Zofia',
    text: 'Zostanę dokładnie tyle, ile ludzie zostają. W kubku, w swetrze, w tym, jak trzymasz ołówek. To jest dużo, wiesz? Rzeka chciała nam wmówić, że mało. No, pakt paktem, a herbata stygnie. Dokończ.',
    choices: [
      { text: 'Podpis bez głosu nie obowiązuje. Przerywam pakt.', nextNodeId: null, triggersEnding: 'przerwanie_paktu' },
    ],
  },
};

/* ------------------------------------------------------------------ */
/* Zeznania Kodeksu Zalanych                                           */
/* ------------------------------------------------------------------ */

export const TESTIMONIES: TestimonyDef[] = [
  {
    id: 'test_1',
    title: 'Zakrystia, 1947',
    personName: 'Ks. Marek i sołtys',
    year: '1947',
    cluePair: ['art_spis_mieszkancow', 'echo_zakrystia_1947'],
    summary: 'Spis mieszkańców z 1947 r. i echo zakrystii układają pakt w chronologię: kto podpisał, kto wytypował imiona.',
    fullText:
      'Spis: nikt nie dopisał się sam. Echo zakrystii: pióro skrzypi, woda za oknem stoi. Piąty wers kroniki wraca do czytelności — to tam jest luka po imieniu Zofii.',
    hint: 'Spis z archiwum i echo z archipelagu kapliczek.',
  },
  {
    id: 'test_2',
    title: 'Kubek w sieni',
    personName: 'Zofia Wójcik',
    year: '1987',
    cluePair: ['art_kubek_matki', 'echo_matka_sien'],
    summary: 'Kubek z niebieskim paskiem i echo z sieni potwierdzają, że matka wraca do domu, choć nie ma imienia.',
    fullText:
      'Kubek stawia się przy wiadrze, nie na środku stołu. Echo: kroki o trzeciej, wiadro pod ławką, rytm paznokciem. Podłoga przestaje pachnieć solą, zaczyna pachnieć herbatą.',
    hint: 'Kubek z domu Wójcików i echo sieni po trzeciej.',
  },
  {
    id: 'test_3',
    title: 'Taśma z „Bałtyku”',
    personName: 'Irena, kinooperatorka',
    year: '1947 / 1987',
    cluePair: ['art_tasma_kina', 'echo_ewidencja_1987'],
    summary: 'Taśma z kroniką 1947 r. i echo ewidencji pokazują kino jako maszynę pętli, w której miasto montowano bez ludzi.',
    fullText:
      'Taśma: zakrystia, podpis, cięcie w wodę na tym samym metrze. Echo ewidencji: numer sali zgodny z planem, kamery przy drzwiach bez filmu. Nowy Brzeg pamięta seans, którego nie było.',
    hint: 'Taśma z budki kinowej i echo ewidencji w Nowym Brzegu.',
  },
  {
    id: 'test_4',
    title: 'Bilet dyżurnego',
    personName: 'Dyżurny stacji',
    year: '1987',
    cluePair: ['art_bilet_peron', 'echo_dyzurny_stacji'],
    summary: 'Bilet z peronu i echo dyżurnego pokazują kolej jako porządek czasu, który przestał odjeżdżać.',
    fullText:
      'Bilet ma trzy stemple. Echo: dyżurny woła pociąg, którego nie ma, dzieci odpowiadają chórem. Peron pamięta rozkład lepiej niż rzeka.',
    hint: 'Bilet na peronie i echo dyżurnego przy stacji.',
  },
  {
    id: 'test_5',
    title: 'Dzwonek po lekcji',
    personName: 'Halina i klasa',
    year: '1987',
    cluePair: ['art_zeszyt_haliny', 'echo_dzwonek_szkolny'],
    summary: 'Zeszyt w kratkę i echo dzwonka zapisują przyszłość dzieci jako dowód, że czas da się domknąć.',
    fullText:
      'Zeszyt: linijki policzone, ostatnia strona zamknięta. Echo: dzwonek po lekcji o ciszy. Dzieci po raz pierwszy zapisały przeszłość.',
    hint: 'Zeszyt z klasy i echo szkolnego dzwonka.',
  },
  {
    id: 'test_6',
    title: 'Cela czternasta',
    personName: 'Władysław, strażnik',
    year: '1987',
    cluePair: ['art_akta_celi_14', 'echo_wiezien_bez_imienia'],
    summary: 'Akta celi 14 i echo więzienia bez imienia dowodzą, że Solnik trzymał ludzi za wymawianie zakazanych imion.',
    fullText:
      'Akta: nazwisko przepisane trzykrotnie, ołówkiem, przy świetle. Echo: numer czternaście, cisza po nazwisku, klucz przekręcający się sam. Cela pamięta człowieka, którego nie wolno było wołać.',
    hint: 'Akta celi 14 i echo pustych cel w bloku więzienia.',
  },
  {
    id: 'test_7',
    title: 'Klucz do śluzy',
    personName: 'Górnicy solni',
    year: '1987',
    cluePair: ['art_klucz_sluzy', 'echo_gornicy_solni'],
    summary: 'Klucz od komórki i echo górników łączą dom z wyrobiskami soli przez śluzę.',
    fullText:
      'Klucz pod wycieraczką, zawsze tam, gdzie mokro. Echo: górnicy mówią jednocześnie o węglu i soli. Śluza otwiera się dopiero, gdy dom i wyrobiska mówią tym samym głosem.',
    hint: 'Klucz od śluzy i echo górników w wyrobiskach.',
  },
  {
    id: 'test_8',
    title: 'Dziennik przy latarni',
    personName: 'Leon, latarnik',
    year: '1987',
    cluePair: ['art_dziennik_barki', 'echo_latarnik_mgla'],
    summary: 'Dziennik barki i echo latarnika we mgle oddają barkom port w kronice i wodę, która przestała udawać głos.',
    fullText:
      'Dziennik: sól, worki po sto kilo, ostatnia data mokra od środka. Echo: poprzedniczka Leona świeci dyżury we mgle i odpowiada kursem, nie imieniem. Mgła przestaje nosić cudze nazwisko.',
    hint: 'Dziennik przy latarni i echo latarnika na Cmentarzysku Barek.',
  },
  {
    id: 'test_9',
    title: 'Pakt nad wodą',
    personName: 'Zofia Wójcik',
    year: '1947 / 1987',
    cluePair: ['art_metryka_zofii', 'echo_pakt_nad_woda'],
    summary: 'Metryka Zofii i echo paktu składają imię matki w całość zdolną rozstrzygnąć los wsi.',
    fullText:
      'Metryka: druk, pieczątka, imię równo w kratkę. Echo: rzeka czyta umowę na głos, podpis bez głosu. Teraz Monolit ma co oddać — i komu.',
    hint: 'Metryka z puszki po herbacie i echo paktu nad wodą.',
  },
  {
    id: 'test_10',
    title: 'Akta z Posterunku MO',
    personName: 'Sierżant Kowalczyk',
    year: '1987',
    cluePair: ['art_teczka_mo', 'echo_radiostacja_mo'],
    summary: 'Teczka z posterunku MO i echo radiostacji pokazują, że milicja spisywała zaginionych bez nazwisk, a Zofia była w trzech kartotekach naraz.',
    fullText:
      'Teczka: spis mieszkańców, radiogram numer jeden, dopisek ołówkiem. Echo radiostacji: wołanie kobiety bez imienia o potwierdzenie odbioru. Kowalczyk podpisuje raport zwykłym długopisem.',
    hint: 'Teczka na posterunku MO i echo radiostacji w Nowym Brzegu.',
  },
  {
    id: 'test_11',
    title: 'Pociąg numer 47',
    personName: 'Maszynista Bolesław',
    year: '1947',
    cluePair: ['art_rozklad_47', 'echo_pociag_47'],
    summary: 'Rozkład z 1947 r. i echo pociągu 47 dowodzą, że kolej miała odwieźć podpisaną umowę w noc paktu i już nigdy nie nadjechała.',
    fullText:
      'Rozkład: linia czternasta, godzina trzecia osiem, wagon pusty w rubryce osobowej. Echo: pociąg ze zimnymi światłami, nikt nie wysiada. Bolesław wreszcie przestawia zwrotnicę do końca.',
    hint: 'Rozkład przy nastawni i echo pociągu numer 47 przy stacji.',
  },
  {
    id: 'test_12',
    title: 'Księga z Zatopionej Nawy',
    personName: 'Leon, latarnik',
    year: '1947',
    cluePair: ['art_dziennik_latarni', 'echo_nawa_1947'],
    summary: 'Dziennik latarni i echo nawy z 1947 r. łączą światło rzeczne z podpisaniem paktu w zatopionym kościele.',
    fullText:
      'Dziennik latarni: dyżury bez snu, kreski na każdy dzień bez imion. Echo nawy: chór w wodzie po kolana, podpis bez głosu. Światło nie świeci dla mgły, tylko dla wracających.',
    hint: 'Dziennik latarni przy wieży i echo nawy w zatopionym kościele.',
  },
  {
    id: 'test_13',
    title: 'Makieta Starego Przypławia',
    personName: 'Doktor Krystyna, Archiwista Obiektu 04',
    year: '1947 / 1987',
    cluePair: ['art_akta_obiektu_04', 'echo_lustrzane_miasto'],
    summary: 'Akta Obiektu 04 i głos z Lustrzanego Miasta dowodzą, że Stary Przypław był kopią zbudowaną według kalki, a prawdziwa wieś z 1947 roku zalana została kilometr dalej.',
    fullText:
      'Akta: „MAKIETA — skala 1:1, do zalania próbnego”, kosztorys i sprawozdanie Instytutu. Echo: „My jesteśmy prawdziwi. Nas zalano pierwszą falą, ich zbudowano drugą”. Kopia przestaje udawać oryginał w dokumentach.',
    hint: 'Teczka „OBIEKT 04” w archiwum bunkra i głos z rynku Lustrzanego Miasta.',
  },
  {
    id: 'test_14',
    title: 'Rok 1979: Echo Tomasza',
    personName: 'Doktor Krystyna i Dyrektor Obiektu 04',
    year: '1979',
    cluePair: ['art_tasma_tomasza_1979', 'echo_dyrektor_obiektu_04'],
    summary: 'Taśma z 1979 roku i zapis dyrektora dowodzą, że Tomasz Wójcik zmarł w 1979 roku, a głos w domu matki jest solnym echem nagranym i wypuszczonym przez bunkier.',
    fullText:
      'Taśma: Tomasz mówi o utonięciu za tydzień, na pudełku dopisek „zgon potw. 14 XI 1979”. Dyrektor: „echo w sieni działa bez zarzutu. Matka go nie rozpozna. Rozpozna tylko wiadro”. Brat z sieni nie żyje od ośmiu lat.',
    hint: 'Szpula z głosem Tomasza w archiwum i echo dyrektora Obiektu 04 w bunkrze.',
  },
  {
    id: 'test_15',
    title: 'Prawdziwe Imię Dziecka z 1947',
    personName: 'Brat Ignacy, Strażnik Krypty',
    year: '1947',
    cluePair: ['art_urna_zofii', 'echo_krypta_imion'],
    summary: 'Urna Zofii i szept z krypty dowodzą, że dziecko z 1947 roku — ocalały, bez własnej urny — to gracz. Jego imię nigdy nie zostało oddane rzece.',
    fullText:
      'Urna Zofii: kartka czysta, imię nie wyblakłe, naczynie wyniesione wyżej przed zalaniem. Szept: „Dziecko z czterdziestego siódmego nie ma urny — ma pustą skrzynkę na pustyni”. Rzeka je wypuściła. Jedno imię wraca do żywego właściciela.',
    hint: 'Urna Zofii na półce w krypcie katedry i szept chóru z krypty urn.',
  },
  {
    id: 'test_16',
    title: 'Sala 1979 w Brzezinie',
    personName: 'Tomasz Wójcik (pacjent)',
    year: '1979',
    cluePair: ['art_karta_pacjenta_tomasza', 'echo_sanatorium_sala_1979'],
    summary: 'Karta kliniczna i szept zza drzwi dowodzą, że Sanatorium „Brzezina” nie leczyło płuc, lecz płukało pamięć świadków po nieudanym otwarciu śluzy w 1979 roku.',
    fullText:
      'Karta pacjenta: „utrata pamięci epizodycznej po kontakcie z wodą, nie dopuszczać rodziny”. Echo z Sali 1979: Tomasz błaga, by nie podawać mu solanki, bo zabiera obraz bramy sprzed zalania. Instytut zamknął tu każdego, kto pamiętał za dużo.',
    hint: 'Karta pacjenta Tomasza i echo z Sali 1979 w holu Sanatorium „Brzezina”.',
  },
  {
    id: 'test_17',
    title: 'Rozkaz z godziny 02:14',
    personName: 'Dyspozytor „Zapory 47”',
    year: '1947 / 1979',
    cluePair: ['art_dziennik_zrzutu_zapora47', 'echo_turbinownia_zrzut_47'],
    summary: 'Dziennik awaryjnego zrzutu i ostatni meldunek ze sterowni dowodzą, że zalanie doliny w 1947 — i powtórne zamknięcie w 1979 — wykonano celowo bez syren na rozkaz Obiektu 04.',
    fullText:
      'Dziennik ze sterowni: „Godz. 02:14 — zamknąć zasuwy nr 1–3, syreny nie włączać”. Echo dyspozytora: na grobli paliły się jeszcze lampy, gdy przyszła komenda z Instytutu. Powódź nie była wypadkiem — była eksperymentem.',
    hint: 'Dziennik awaryjnego zrzutu i ostatni meldunek dyspozytora w Turbinowni „Zapory 47”.',
  },
  {
    id: 'test_18',
    title: 'Strefa Ciszy Bazy R-47',
    personName: 'Szyfrant R-47',
    year: '1947 / 1979',
    cluePair: ['art_rozkaz_tajny_r47', 'echo_radar_nocny_meldunek'],
    summary: 'Tajny rozkaz i nocny meldunek z Wyspy Radarowej dowodzą, że Baza R-47 nie śledziła nieba, lecz zagłuszała wołania o pomoc z zatapianej doliny.',
    fullText:
      'Bibułka szyfrowa: „utrzymywać strefę ciszy i zagłuszać częstotliwość starej nastawni”. Echo szyfranta z 1979 r.: przy pustym niebie sygnał wraca spod tafli wody jak w czterdziestym siódmym. Dolina wołała o ratunek przez czterdzieści lat.',
    hint: 'Rozkaz tajny i nocny meldunek w Centrum Bazy Radarowej R-47.',
  },
  {
    id: 'test_19',
    title: 'Pusta skrzynka na Pustyni Solnej',
    personName: 'Ocalały z 1947',
    year: '1947',
    cluePair: ['art_krzyz_z_pustyni', 'echo_granica_pustyni'],
    summary: 'Krzyż na białej skorupie i echo granicy potwierdzają, gdzie kończy się władza paktu — tam, gdzie pochowano pustą skrzynkę dziecka, którego rzeka nigdy nie dostała.',
    fullText:
      'Krzyż bez tabliczki, a pod nim sucha od czterdziestu lat pusta skrzynka. Echo granicy: „Dziecko pochowano bez miary — dlatego sól przykryła ją tak równo”. To jedyny skrawek doliny, nad którym Monolit nie ma żadnej władzy.',
    hint: 'Krzyż wbity w skorupę soli (odsłoń sonarem) i echo granicy na Białej Pustyni Solnej.',
  },
  {
    id: 'test_20',
    title: 'Głęboki Krąg Solnika-Bis',
    personName: 'Konstruktor Metra M-47',
    year: '1947',
    cluePair: ['art_pieczec_kregu_m47', 'echo_gleboki_krag_solny'],
    summary: 'Pieczęć z najgłębszej komory labiryntu i głos z Agregatowni M-47 ujawniają, że Podziemne Miasto było komorą akustyczną magazynującą skradzione imiona doliny.',
    fullText:
      'Pieczęć: „SOLNIK-BIS · REZERWUAR PAMIĘCI · NIE ZALEWAĆ”. Echo konstruktora z głębi tuneli: prąd z generatora trzymał pamięć w solance pod całym dnem rzeki. Teraz, gdy poznałeś serce labiryntu, wiesz już wszystko, by stanąć przed Monolitem.',
    hint: 'Pieczęć w Głębokim Kręgu Solnym i echo w Agregatowni głęboko w labiryncie Podziemnego Miasta.',
  },
  ...MINE_TESTIMONIES,
  ...CAPITAL_TESTIMONIES,
];

/* ------------------------------------------------------------------ */
/* Wątki poboczne                                                      */
/* ------------------------------------------------------------------ */

export const SIDE_QUESTS: SideQuestDef[] = [
  {
    id: 'quest_posterunek',
    title: 'Spis z Posterunku MO',
    giverNpc: 'kowalczyk',
    region: 'nowy_brzeg',
    description:
      'Sierżant Kowalczyk trzyma kartoteki zaginionych i boi się wyjść po zmroku. Zbierz teczkę z posterunku i odbierz echo radiostacji, by zamknąć spis bez nazwisk.',
    requiredClues: ['art_teczka_mo', 'echo_radiostacja_mo'],
    completionText:
      'Raport nr 10 przyjęty. Kowalczyk podpisuje spis zwykłym długopisem i po raz pierwszy wychodzi po zmroku tylko do drzwi posterunku.',
  },
  {
    id: 'quest_pociag_47',
    title: 'Pociąg numer 47',
    giverNpc: 'boleslaw',
    region: 'zatopiona_stacja',
    description:
      'Maszynista Bolesław wciąż czeka w nastawni na pociąg numer 47 z listopada 1947 roku. Przynieś rozkład i nasłuchaj echa pociągu, by zwrotnica przestała czekać.',
    requiredClues: ['art_rozklad_47', 'echo_pociag_47'],
    completionText:
      'Pociąg numer 47 odjechał ze stacji, której nie ma. Dźwignia zwrotnicy chodzi lekko, a Bolesław może wreszcie odstawić wartę.',
  },
  {
    id: 'quest_latarnia',
    title: 'Światło Latarni Leona',
    giverNpc: 'leon',
    region: 'cmentarzysko_barek',
    description:
      'Leon pilnuje Latarni Rzecznej i dziennika barki, która woziła sól przed zalaniem. Połącz dziennik barki z dziennikiem latarni, by światło świeciło dla wracających, nie dla mgły.',
    requiredClues: ['art_dziennik_barki', 'art_dziennik_latarni'],
    completionText:
      'Dzienniki przy latarni trzymają się razem, a mgła nie udaje już głosu Leona ani nazwiska poprzedniczki. Barki mają wreszcie port w kronice.',
  },
  {
    id: 'quest_apteka',
    title: 'Recepty z czterdziestego siódmego',
    giverNpc: 'stanislawa',
    region: 'nowy_brzeg',
    description:
      'Aptekarka Stanisława pamięta, kto w noc paktu przyszedł po środki uspokajające. Porównaj spis mieszkańców z receptami i kubkiem Zofii, by krzyżyk ołówkiem dostał swoje imię.',
    requiredClues: ['art_spis_mieszkancow', 'art_kubek_matki'],
    completionText:
      'Recepty z czterdziestego siódmego zgadzają się ze spisem i kubkiem. Stanisława miesza melisę bez soli i mówi, że noc wreszcie śpi.',
  },
  {
    id: 'quest_usc_1979',
    title: 'Wykreślony rok w USC',
    giverNpc: 'irena',
    region: 'nowy_brzeg',
    description:
      'Irena z kina słyszała przy kolejce do okienka, że w Archiwum USC cały rozdział z jesieni 1979 roku przekreślono czerwonym ołówkiem, a przy każdym nazwisku dopisano przesiedlenie do Obiektu 04. Zdobądź księgę zgonów i akt zamiany nazwisk, żeby zobaczyć, które zgony urzędnik zamienił na wyjazdy, a które miejscowości podmienił jedną linijką gumki.',
    requiredClues: ['art_ksiega_zgonow_usc_1979', 'art_akt_zamiany_nazwisk_usc'],
    completionText:
      'Księga i akt zgadzają się co do jednej rzeczy: w 1979 roku nikt w Nowym Brzegu nie umarł na papierze, wszyscy tylko zostali przesiedleni w rubryce, której nie było. Ostatni wpis jest na młodego mężczyznę bez imienia ojca, a notatka urzędnika każe wydać każdemu pytającemu duplikat z nową datą, jakby metryka rodziny miała się urodzić jeszcze raz.',
  },
  {
    id: 'quest_sanatorium_tomasz',
    title: 'Karta pacjenta z siedemdziesiątego dziewiątego',
    giverNpc: 'tomasz',
    region: 'sanatorium_brzezina',
    description:
      'Brat Tomasz z sieni prosi, żeby nie wierzyć tylko wodzie w wiadrze, bo w 1979 roku leżał za zamkniętymi drzwiami Sali w Brzezinie i słyszał pod ziemią dzwon, którego nikt w domu nie słyszał. Odszukaj jego kartę pacjenta po nieudanym otwarciu śluzy i posłuchaj szeptu zza drzwi Sali 1979, gdzie bał się pić solankę, bo zabierała mu obraz bramy sprzed zalania.',
    requiredClues: ['art_karta_pacjenta_tomasza', 'echo_sanatorium_sala_1979'],
    completionText:
      'Karta mówi wprost, że pacjent słyszał dzwon pod ziemią i że rodziny nie wolno było dopuszczać z Nowego Brzegu, więc sanatorium leczyło nie płuca brata, tylko jego pamięć po kontakcie z wodą. Echo zza drzwi pamięta dokładniej niż karta, bo Tomasz na taśmie zza ściany wciąż powtarza, że w czterdziestym siódmym ktoś pukał jeszcze od środka, tylko nikt mu wtedy nie otworzył.',
  },
  {
    id: 'quest_zapora_zrzut',
    title: 'Awaryjny zrzut Zapory 47',
    giverNpc: 'henryk',
    region: 'elektrownia_wodna',
    description:
      'Inżynier Henryk przeliczał rzędne przelewu w 1947 roku i do dziś słyszy w turbinach wodę bijącą z drugiej strony koryta, choć łopatki stoją od dawna. Znajdź w sterowni dziennik awaryjnego zrzutu poplamiony olejem i posłuchaj ostatniego meldunku dyspozytora, który błagał o syreny, gdy na grobli paliły się jeszcze lampy.',
    requiredClues: ['art_dziennik_zrzutu_zapora47', 'echo_turbinownia_zrzut_47'],
    completionText:
      'Dziennik nie broni Henryka ani zapory, bo o godzinie 02:14 przyszedł rozkaz z Obiektu 04 zamknąć zasuwy od pierwszej do trzeciej niezależnie od stanu starego koryta i nie włączać syren. Najgorsze dopisano inną ręką w 1979 roku na tej samej stronie, że zrzut wstrzymano powtórnie i woda przykryła wszystko, jakby dolina miała dwa razy tę samą noc otwarcia śluz.',
  },
  {
    id: 'quest_baza_r47',
    title: 'Nocny meldunek R-47',
    giverNpc: 'ryszard',
    region: 'wyspa_radarowa',
    description:
      'Kapral Ryszard czuwa przy radiostacji R-47, choć instrukcja każe trzymać ciszę w eterze od 1947 roku, a słuchawki i tak łapią głos spod wody o godzinie trzeciej osiem. Odszukaj w Kabinie Szyfrantów rozkaz tajny do spalenia po odczycie i odbierz nocny meldunek, w którym echo wraca z głębi doliny przy pustym niebie.',
    requiredClues: ['art_rozkaz_tajny_r47', 'echo_radar_nocny_meldunek'],
    completionText:
      'Rozkaz nakazywał nie nasłuchiwać samolotów, tylko utrzymywać strefę ciszy nad doliną i zagłuszać każde wezwanie ze starej nastawni, a ktoś szczęśliwie nie spalił bibułki, tylko wsunął ją za tablicę rozdzielczą. Ryszard po raz pierwszy nie włącza zagłuszania, gdy szyfrant melduje trzy krótkie sygnały jak w czterdziestym siódmym, bo odpowiedź z wody przychodzi i tak, tylko już bez pytania o zgodę bazy.',
  },
  {
    id: 'quest_obiekt_04',
    title: 'Akta Obiektu 04',
    giverNpc: 'archiwista',
    region: 'bunkier_hydrologii',
    description:
      'Doktor Krystyna prowadzi archiwum Obiektu 04 od 1987 roku i pozwala dotykać teczek tylko w rękawiczkach, bo sól zjada papier szybciej niż czas. Przynieś jej teczkę z planem makiety w skali jeden do jednego i taśmę z przesłuchania Tomasza z 1979 roku, na której spokojny głos zapowiada własne utonięcie za tydzień.',
    requiredClues: ['art_akta_obiektu_04', 'art_tasma_tomasza_1979'],
    completionText:
      'Akta przyznają, że Stary Przypław zbudowano jako kopię do próbnego zalania, a prawdziwa wieś zeszła pod wodę kilometr dalej bez jednego zdjęcia, więc Instytut kłamał nie we wnioskach, tylko w nazwach miejscowości. Taśma dokłada gorszą puentę, bo brat z sieni nie żyje od 14 listopada 1979 roku, a na ostatniej minucie po raz pierwszy mówi twoje imię, którego echo wcześniej nauczyło się dopiero od ciebie.',
  },
  {
    id: 'quest_krypta_imion',
    title: 'Urny pod Katedrą',
    giverNpc: 'przeor',
    region: 'zatopiona_katedra',
    description:
      'Brat Ignacy, kustosz krypty pod Zatopioną Katedrą, pilnuje glinianych urn bez popiołu, w których parafia przechowała imiona oddane rzece w 1947 roku. Znajdź wyniesioną wyżej urnę Zofii z czystą kartką w środku i posłuchaj szeptu chóru z krypty, który twierdzi, że jedno dziecko z tamtej nocy urny nigdy nie dostało.',
    requiredClues: ['art_urna_zofii', 'echo_krypta_imion'],
    completionText:
      'Urna Zofii dowodzi, że jej imię nie wyblakło jak reszta kartek, bo ktoś zdjął ją z półki przed zalaniem i zapomniał albo nie chciał oddać jej rzece do końca. Szept z krypty liczy urny głośniej niż Ignacy i przy ostatniej niszy milknie, bo pustej skrzynki na pustyni ani medalika w katedrze nie da się przeliczyć na zmarłych, tylko na żyjącego właściciela, którego imię rzeka wypuściła.',
  },
  {
    id: 'quest_tunel_47',
    title: 'Wagon pocztowy w Tunelu Północnym',
    giverNpc: 'boleslaw',
    region: 'tunel_kolejowy',
    description:
      'Bolesław pamięta, że w noc zalania do Tunelu Kolejowego Przypław-Północ wtoczono samotny wagon pocztowy nr 47 z workami niedoręczonych listów. Odszukaj worek pocztowy z 1947 roku i odsłuchaj gwizd uwięziony w tunelu.',
    requiredClues: ['art_worek_pocztowy_47', 'echo_gwizd_tunel'],
    completionText:
      'Worek pocztowy wciąż pachnie lakiem z listopada 1947 roku — nikt nie wysłał listów z prośbą o pomoc, bo zwrotnicę zablokowano przed świtem. Tunel cichnie, gdy ostatnia pieczęć wraca na światło dzienne.',
  },
  {
    id: 'quest_las_utopionych',
    title: 'Ostatni spław Odwróconego Lasu',
    giverNpc: 'jozef',
    region: 'las_utopionych',
    description:
      'Józef omija łodzią korzenie Odwróconego Lasu, bo w 1947 roku flisacy zostawili tam ostatni spław i kwit z wyrębu w zakorkowanej butelce. Zbadaj skraj lasu, odnajdź kwit drwala i nasłuchaj echa spławu między białymi pniami.',
    requiredClues: ['art_list_drwala', 'echo_las_splaw'],
    completionText:
      'Kwit z wyrębu potwierdza, że drzewa ścięto pod paliwo dla pomp, których nigdy nie uruchomiono. Józef kiwa głową — Odwrócony Las nie trzyma już żalu do przewoźników.',
  },
  {
    id: 'quest_most_krakus',
    title: 'Noc wysadzenia Mostu „Krakus”',
    giverNpc: 'henryk',
    region: 'wielki_most',
    description:
      'Inżynier Henryk wspomina, że przęsło Wielkiego Mostu „Krakus” wysadzono tej samej nocy, gdy zamknięto zaporę, odcinając mieszkańcom drogę ucieczki. Zdobądź linę przeprawy z 1947 roku (użyj sonaru między filarami) i odsłuchaj nocne echo na moście.',
    requiredClues: ['art_lina_przeprawy_47', 'echo_krakus_noc'],
    completionText:
      'Węzły na linie robiono w ciemności co metr, by kobiety i dzieci mogły przejść nad wodą po wysadzeniu przęsła. Historia Mostu „Krakus” zostaje zapisana w kronice bez przemilczeń.',
  },
  {
    id: 'quest_labirynt_solnik',
    title: 'Kanały pod Solnikiem-Bis',
    giverNpc: 'archiwista',
    region: 'nowy_brzeg',
    description:
      'Doktor Krystyna podejrzewa, że oficjalne plany Podziemnego Miasta urywają się na stacji M-47 celowo — dalej ciągną się setki metrów kanałów odwadniających z 1947 roku. Zejdź do Podziemnego Miasta, przejdź przez północną bramę tuneli i znajdź schemat Sektoru A oraz echo z głębokiej Agregatowni.',
    requiredClues: ['art_schemat_kanalow_1947', 'echo_gleboki_krag_solny'],
    completionText:
      'Schemat kanałów i zapis z Agregatowni domykają mapę podziemi: wszystkie trzy śluzy doliny zasilają podziemny rezerwuar pod Starym Przypławiem. Nikt już nie powie, że „Solnik-Bis” był tylko legendą.',
  },
  ...MINE_SIDE_QUESTS,
  ...(CAPITAL_SIDE_QUESTS as unknown as SideQuestDef[]),
];

/* ------------------------------------------------------------------ */
/* Zakończenia                                                         */
/* ------------------------------------------------------------------ */

export const ENDINGS: Record<EndingId, EndingDef> = {
  uwolnienie_matki: {
    id: 'uwolnienie_matki',
    title: 'Uwolnienie matki',
    subtitle: 'Jedno imię wraca, reszta czeka',
    epilogue: [
      'Mówisz „Zofia Wójcik” i odkładasz listę. Kamień oddaje jedno imię, tak jak kasa oddaje resztę: dokładnie i bez uśmiechu. Woda cofa się o krok i staje.',
      'W sieni pali się światło. Matka zdejmuje mokry płaszcz, wiesza go na haku obok Twojego swetra i pyta, czy jadłeś. Wiadro odwraca dnem do góry i stawia na nim doniczkę.',
      'O trzeciej nad ranem budzi Cię stukanie. To nie ona. Ona siedzi przy oknie i też słucha. Czterdzieści sześć innych wiader w czterdziestu sześciu innych sieniach.',
      'Marek czyta piąty wers na głos, równo, w kratkę. Szósty zaczyna się rozmazywać jeszcze przed świętami. Nikt o nic nie pyta. Nowakowa oddaje szal, wyprany i złożony, i mówi tylko: „Dobrze, że chociaż jedna”.',
      'Herbata jest bez cukru, taka jak trzeba. Pijesz ją przy tym samym stole jeszcze wiele lat i ani razu nie udaje Ci się usiąść tyłem do okna.',
    ],
    quote: '„Herbata bez cukru. Para na szybie. Imię wraca na język.”',
  },
  zamiana_imion: {
    id: 'zamiana_imion',
    title: 'Zamiana imion',
    subtitle: 'Ty zostajesz przy kamieniu, matka przy stole',
    epilogue: [
      'Oddajesz imię i przez chwilę nic się nie dzieje. Potem próbujesz się przedstawić i zamiast słowa wychodzi para. Rzeka chowa kwit do kieszeni. Rachunek się zgadza, pierwszy raz od czterdziestego siódmego.',
      'W domu Wójcików ktoś znów siada przy oknie i wystukuje paznokciem rytm ściennego zegara. Zofia gotuje na dwoje. Nie pamięta dlaczego, więc drugą porcję stawia na parapecie, dla kota, którego nie ma.',
      'Józef jako jedyny wie, jak Cię wołać, bo nazwisk rzeka nie czyta. „Wójcik wsiada” – mówi co rano, wozi Cię na drugi brzeg i z powrotem i nigdy nie bierze za to pieniędzy.',
      'W Instytucie Twoja delegacja leży w teczce „zwroty”. W spisie mieszkańców na rok 1988, w rubryce „syn”, jest kreska. Obok ktoś postawił ołówkiem znak zapytania. Pismo kobiece, równe.',
      'Czasem o trzeciej nad ranem stajesz pod jej oknem z pustym wiadrem. Zofia podnosi głowę znad kubka i patrzy w ciemność tak długo, jakby miała coś na końcu języka.',
    ],
    quote: '„Weź moje imię. Ja poczekam przy kamieniu.”',
  },
  przerwanie_paktu: {
    id: 'przerwanie_paktu',
    title: 'Jestem',
    subtitle: 'Wszyscy wracają do swoich imion',
    epilogue: [
      'Kamień pękł wzdłuż piątego wersu, bez huku, jak bochenek. Woda cofnęła się do koryta przez jedną noc. Rano ludzie wyszli na progi w kaloszach i nie wiedzieli, co z nimi zrobić.',
      'Z pociągu wysiadło czterdzieści siedem osób. Bolesław odgwizdał przyjazd, wpisał opóźnienie: czterdzieści lat i osiem minut, po czym usiadł na ławce i długo wycierał okulary. Peronu nikt nie sprzątał z soli aż do niedzieli.',
      'W Obiekcie 04 zgasły lampy nad makietą. Echo w sieni wstało o trzeciej, z przyzwyczajenia. Wiadro stało puste. Postało nad nim chwilę, wytarło ręce i powiedziało „dobranoc” głosem, którego nikt go nie uczył. Rano na ławce leżał tylko ręcznik. Suchy.',
      'Halina kazała dzieciom napisać wypracowanie „Co będzie jutro”. Pierwszy raz nikt nie wiedział. Marek otworzył nową księgę i zapisał: „Zofia Wójcik, żona, matka. Była”. Drugi wers zostawił Tobie. „Tomasz Wójcik, brat. Też był”. Pisałeś lewą ręką, żeby pismo się zgadzało.',
      'Sweter jest na Ciebie za mały o jakieś trzydzieści pięć lat. Wisi teraz na oparciu krzesła. Rubrykę „syn” w spisie mieszkańców wypełniłeś sam, a w miejscu na uwagi napisałeś: obecny.',
    ],
    epilogueVariants: [
      {
        index: 2,
        flag: 'bond_done_bond_tomasz_3',
        text: 'W Obiekcie 04 zgasły lampy nad makietą. W domu Wójcików drzwi na podwórze stoją otwarte na oścież i naleciało zimna, tak jak zapowiedział. Na ławce leży kalendarz z kiosku „Ruchu”. Kartka z czternastym listopada wreszcie dała się zerwać. Pod spodem jest zwykły czwartek.',
      },
      {
        index: 1,
        flag: 'ryszard_odpowiedzial',
        text: 'Z pociągu wysiadło czterdzieści siedem osób. Na peronie czekał kapral Ryszard ze słuchawkami na szyi i nie wiedział, komu salutować. Podeszła do niego dziewczyna z tobołkiem i wystukała mu palcem na mankiecie: trzy krótkie, trzy długie, trzy krótkie. „To my” – powiedziała. – „Dziękujemy, że Pan przestał szumieć”. Bolesław wpisał opóźnienie: czterdzieści lat i osiem minut.',
      },
    ],
    quote: '„Podpis bez głosu nie obowiązuje.”',
  },
  wieczna_cisza: {
    id: 'wieczna_cisza',
    title: 'Wieczna cisza',
    subtitle: 'Omyłka pisarska',
    epilogue: [
      'Woda wróciła do koryta tej samej nocy, bez pośpiechu, jak ktoś, kto wyszedł tylko na korytarz. Stanęła w połowie progów i dalej nie idzie. Czeka. Umie.',
      'Raport dla Instytutu napisałeś w jeden wieczór: „Rozbieżność w spisie wyjaśniona. Omyłka pisarska”. Przyjęto go bez uwag. Dostałeś premię i dwa dni urlopu.',
      'Halina wciąż uczy dzieci przyszłości, a one wciąż palą zeszyty w piecu. Bolesław trzyma dłoń na zwrotnicy. Władysław wpisuje do raportu stan osobowy: zgodny.',
      'W listopadzie 1988 roku na Twoje biurko trafia nowy spis. Zofia Wójcik, między krową a kopami siana. Lewą ręką, równo, z uporem. Przykładasz gumkę do papieru i trzymasz ją tak aż do końca dnia pracy.',
      'W nocy wiadro nie stuka. Jest ciszej niż kiedykolwiek. Za cicho, żeby nazwać to spokojem.',
    ],
    epilogueVariants: [
      {
        index: 2,
        flag: 'ryszard_odpowiedzial',
        text: 'Halina wciąż uczy dzieci przyszłości, a one wciąż palą zeszyty w piecu. Bolesław trzyma dłoń na zwrotnicy. W bazie R-47 Ryszard co noc o trzeciej siada przy kluczu i nadaje jedno słowo. Potem czeka do rana. W dzienniku radiostacji pisze: „Odbiór dobry. Korespondent nie odpowiada”.',
      },
    ],
    quote: '„Dużo ciszy. Za dużo, żeby oddychać.”',
  },
  pociag_widmo: {
    id: 'pociag_widmo',
    title: 'Odjazd Pociągu nr 47',
    subtitle: 'Ostatni skład z Przypławia-Północ',
    epilogue: [
      'Skład wjeżdża na suchy peron o trzeciej osiem. Drzwi wagonu odsuwają się cicho, bez chrzęstu soli. Konduktor dziurkuje Twój bilet i mówi: „Nareszcie komplet”.',
      'Matka siada przy oknie z kubkiem w dłoni. Obok niej mieszczą się wszystkie nazwiska wykreślone z ewidencji w czterdziestym siódmym, z tobołkami, z kotem w koszyku, z pierzyną, której wtedy nie pozwolono zabrać. Ktoś częstuje śliwkami.',
      'W ostatnim przedziale jest człowiek w swetrze założonym na lewą stronę. Przesuwa się, żeby zrobić Ci miejsce, i mówi Twoje imię, zwyczajnie, jakby nie minęło osiem lat. Tym razem to nie nagranie.',
      'Bolesław podnosi zieloną lampę, semafor opada. W rozkładzie wpisuje: odjazd planowy. Potem stoi na peronie sam i patrzy, aż dwa czerwone światła zrobią się jednym.',
      'Rano dolina jest sucha i nikt nie pamięta, po co postawiono tu tyle domów. Józef znajduje na grobli delegację z Instytutu Hydrologii. Wszystko da się przeczytać, tylko rubryka „data powrotu” jest pusta.',
    ],
    quote: '„Odjazd o trzeciej osiem. Peron pozostaje pusty.”',
  },
  prawda_obiektu_04: {
    id: 'prawda_obiektu_04',
    title: 'Prawda Obiektu 04',
    subtitle: 'Rzeka nigdy nie umiała pisać',
    epilogue: [
      'Czytasz tak, jak się czyta protokół: godzina, numer zasuwy, nazwisko tego, kto przyjął rozkaz. Przy słowach „syreny nie włączać” kamień robi się zimny i zwyczajny. Rzeka nie ma nic do dodania.',
      'Po tygodniu przyjeżdżają ludzie z województwa, w za cienkich butach. Mierzą, fotografują, pieczętują bunkier. Doktor Krystyna oddaje im klucze do szaf od pierwszej do czwartej i pyta o piątą. Piąta jest. Za czwartą. W środku leży lista miejscowości z datami zalania. Połowa dat jeszcze nie nadeszła.',
      'W Lustrzanym Mieście staje tablica. Czterdzieści siedem nazwisk, a niżej jedno dopisane: Tomasz Wójcik, 1979. Na uroczystości orkiestra gra za szybko, bo pada. Inżynier Henryk stoi z tyłu i liczy coś w zeszycie, aż ktoś delikatnie zabiera mu ołówek.',
      'Echo w sieni milknie w połowie zdania. Kubek z niebieskim paskiem pęka sam, w suchej szafce. Nikt już nie przychodzi po trzeciej, bo nie ma umowy, na mocy której mógłby.',
      'Wiesz wszystko: kto, kiedy, którym telefonem. W dowodzie każesz poprawić miejsce urodzenia. Urzędniczka pyta, który to właściwie Przypław, bo na mapie są teraz dwa. „Ten pod wodą” – mówisz i podajesz jej pióro, żeby nie musiała szukać.',
    ],
    epilogueVariants: [
      {
        index: 2,
        flag: 'henryk_syrena',
        text: 'W Lustrzanym Mieście staje tablica. Czterdzieści siedem nazwisk, a niżej jedno dopisane: Tomasz Wójcik, 1979. Zamiast orkiestry gra syrena z zapory, przez pełną minutę. Obsługuje ją inżynier Henryk, w białych mankietach. Kiedy milknie, słychać, jak ktoś w tłumie gryzie jabłko. Henryk się uśmiecha.',
      },
    ],
    quote: '„Nie jesteś synem paktu. Jesteś dzieckiem, które rzeka wypuściła.”',
  },
};

export const NG_PLUS_BANNER = {
  title: 'Archiwum 1988 — Kolejna Pętla',
  text: 'Józef patrzy na Ciebie dłużej niż zwykle. „Wójcik już tu był. Łódź pamięta ten sam ciężar.”',
} as const;
